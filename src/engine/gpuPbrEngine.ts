import { hexToRgb01 } from './filters';
import { runPreprocessStage, type AiDepthInput } from './pbrPipeline';
import type { GeneratedMaps, MaterialParams, MeshBakeInput } from './types';

const VERT_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_COMMON = `
precision highp float;
precision highp int;

float hash21(vec2 p, float period, float seed) {
  vec2 wp = mod(p, period);
  vec3 p3 = fract(vec3(wp.xyx) * 0.1031 + seed * 0.0173);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float fadeQuintic(float t) {
  return t * t * t * (t * (t * 6.0 - 15.0) + 10.0);
}

float gradDot(vec2 ip, vec2 d, float period, float seed) {
  float a = hash21(ip, period, seed) * 6.28318530718;
  return dot(vec2(cos(a), sin(a)), d);
}

float toroidalGradNoise(vec2 uv, float period, float seed) {
  float p = max(2.0, floor(period + 0.5));
  vec2 g = fract(uv) * p;
  vec2 i0 = floor(g);
  vec2 f = g - i0;
  vec2 i1 = mod(i0 + 1.0, p);

  float n00 = gradDot(i0, f, p, seed);
  float n10 = gradDot(vec2(i1.x, i0.y), f - vec2(1.0, 0.0), p, seed);
  float n01 = gradDot(vec2(i0.x, i1.y), f - vec2(0.0, 1.0), p, seed);
  float n11 = gradDot(i1, f - vec2(1.0, 1.0), p, seed);

  float sx = fadeQuintic(f.x);
  float sy = fadeQuintic(f.y);
  float nx0 = mix(n00, n10, sx);
  float nx1 = mix(n01, n11, sx);
  return clamp(mix(nx0, nx1, sy) * 0.70710678 + 0.5, 0.0, 1.0);
}

float toroidalFbm3(vec2 uv, float basePeriod, float seed) {
  float sum = 0.0;
  float amp = 0.5;
  float norm = 0.0;
  float p = max(2.0, floor(basePeriod + 0.5));
  for (int i = 0; i < 3; i++) {
    sum += toroidalGradNoise(uv, p, seed + float(i) * 101.0) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2.0;
  }
  return clamp(sum / norm, 0.0, 1.0);
}

float toroidalFbm2(vec2 uv, float basePeriod, float seed) {
  float n0 = toroidalGradNoise(uv, max(2.0, basePeriod), seed);
  float n1 = toroidalGradNoise(uv, max(4.0, basePeriod * 2.0), seed + 101.0);
  return clamp((n0 * 0.6667 + n1 * 0.3333), 0.0, 1.0);
}

float toroidalWarpedFbm(vec2 uv, float basePeriod, float warpStrength, float seed) {
  float wp = max(2.0, floor(basePeriod * 0.75 + 0.5));
  float wx = (toroidalGradNoise(uv, wp, seed + 17.0) - 0.5) * warpStrength;
  float wy = (toroidalGradNoise(uv, wp, seed + 53.0) - 0.5) * warpStrength;
  return toroidalFbm3(uv + vec2(wx, wy), basePeriod, seed + 101.0);
}

vec3 rgb2hsl(vec3 c) {
  float maxC = max(c.r, max(c.g, c.b));
  float minC = min(c.r, min(c.g, c.b));
  float l = (maxC + minC) * 0.5;
  if (abs(maxC - minC) < 1e-6) return vec3(0.0, 0.0, l);
  float d = maxC - minC;
  float s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
  float h = 0.0;
  if (maxC == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
  else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
  else h = (c.r - c.g) / d + 4.0;
  return vec3(h / 6.0, s, l);
}

float hue2rgb(float p, float q, float t) {
  float tt = fract(t);
  if (tt < 1.0 / 6.0) return p + (q - p) * 6.0 * tt;
  if (tt < 0.5) return q;
  if (tt < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - tt) * 6.0;
  return p;
}

vec3 hsl2rgb(vec3 hsl) {
  if (hsl.y <= 0.0) return vec3(hsl.z);
  float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
  float p = 2.0 * hsl.z - q;
  return vec3(
    hue2rgb(p, q, hsl.x + 1.0 / 3.0),
    hue2rgb(p, q, hsl.x),
    hue2rgb(p, q, hsl.x - 1.0 / 3.0)
  );
}
`;

// Pass 0: Seamless (mirror / crossfade / pass-through) + luminance extraction
const FRAG_SEAMLESS_LUM = `#version 300 es
${FRAG_COMMON}
in vec2 vUv;
uniform sampler2D uSource;
uniform int uMode; // 0 = none/pre-processed, 1 = crossfade, 2 = mirror
uniform int uAxis; // 0 = xy, 1 = y, 2 = x
uniform float uRotDeg;
uniform int uFlipX;
uniform int uFlipY;
uniform float uHelicalShear;
uniform float uBlend;
out vec4 outColor;

vec2 mapOrientedUv(vec2 uv) {
  float su = uv.x;
  float sv = fract(uv.y + su * uHelicalShear);
  if (uFlipX == 1) su = 1.0 - su;
  if (uFlipY == 1) sv = 1.0 - sv;
  if (abs(uRotDeg - 90.0) < 0.01) return vec2(sv, 1.0 - su);
  if (abs(uRotDeg - 180.0) < 0.01) return vec2(1.0 - su, 1.0 - sv);
  if (abs(uRotDeg - 270.0) < 0.01) return vec2(1.0 - sv, su);
  if (abs(uRotDeg) > 0.001 && abs(uRotDeg - 360.0) > 0.001) {
    float rad = radians(uRotDeg);
    float c = cos(rad);
    float s = sin(rad);
    vec2 d = vec2(su - 0.5, sv - 0.5);
    return fract(vec2(d.x * c + d.y * s + 0.5, -d.x * s + d.y * c + 0.5));
  }
  return vec2(su, sv);
}

void main() {
  vec3 rgb;
  if (uMode == 2) {
    vec2 m = vUv * 2.0;
    bool tx = (uAxis != 1);
    bool ty = (uAxis != 2);
    vec2 suv = vec2(
      tx ? (m.x <= 1.0 ? m.x : 2.0 - m.x) : vUv.x,
      ty ? (m.y <= 1.0 ? m.y : 2.0 - m.y) : vUv.y
    );
    rgb = texture(uSource, mapOrientedUv(clamp(suv, 0.0, 1.0))).rgb;
  } else if (uMode == 1) {
    bool tx = (uAxis != 1);
    bool ty = (uAxis != 2);
    vec2 shift = vec2(tx ? 0.5 : 0.0, ty ? 0.5 : 0.0);
    vec3 orig = texture(uSource, mapOrientedUv(vUv)).rgb;
    vec3 shifted = texture(uSource, mapOrientedUv(fract(vUv + shift))).rgb;
    float bw = clamp(uBlend, 0.05, 0.48);
    float mx = tx ? smoothstep(0.0, bw, min(vUv.x, 1.0 - vUv.x)) : 1.0;
    float my = ty ? smoothstep(0.0, bw, min(vUv.y, 1.0 - vUv.y)) : 1.0;
    rgb = mix(shifted, orig, mx * my);
  } else {
    rgb = texture(uSource, mapOrientedUv(vUv)).rgb;
  }
  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  outColor = vec4(rgb, lum);
}
`;

// Generic separable toroidal blur on selected channel mask or full RGBA
const FRAG_BLUR = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir; // (1/w, 0) or (0, 1/h)
uniform float uRadiusPx;
out vec4 outColor;

void main() {
  if (uRadiusPx < 0.5) {
    outColor = texture(uTex, vUv);
    return;
  }
  float stepSize = max(1.0, uRadiusPx / 12.0);
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  for (int i = -12; i <= 12; i++) {
    float fi = float(i);
    float d = fi * stepSize;
    if (abs(d) > uRadiusPx + 0.5) continue;
    float w = 1.0 - (abs(d) / (uRadiusPx + 1.5)) * 0.4;
    acc += texture(uTex, fract(vUv + uDir * d)) * w;
    wSum += w;
  }
  outColor = acc / max(1e-5, wSum);
}
`;

// Pass 1b: Delighting + Color Grading + Height Source Extraction
const FRAG_PREPROCESS_GRADE = `#version 300 es
${FRAG_COMMON}
in vec2 vUv;
uniform sampler2D uTiledTex;
uniform sampler2D uDelightBlurTex;
uniform float uDelightStrength;
uniform float uMeanLum;
uniform float uHueShift;
uniform float uSatMult;
uniform float uContrast;
uniform float uBrightness;
uniform vec3 uTintColor;
uniform float uTintStrength;
uniform int uHeightSource; // 0=lum, 1=r, 2=g, 3=b, 4=sat
uniform int uHeightInvert;

layout(location = 0) out vec4 outPre;    // RGB = graded albedo, A = lum
layout(location = 1) out vec4 outHeight; // RGBA = rawHeight

void main() {
  vec4 base = texture(uTiledTex, vUv);
  vec3 rgb = base.rgb;

  if (uDelightStrength > 0.001) {
    float localLum = max(0.05, texture(uDelightBlurTex, vUv).a);
    float corr = clamp(uMeanLum / localLum, 0.35, 2.5);
    rgb = clamp(rgb * mix(1.0, corr, uDelightStrength), 0.0, 1.0);
  }

  if (abs(uHueShift) > 0.001 || abs(uSatMult - 1.0) > 0.001) {
    vec3 hsl = rgb2hsl(rgb);
    hsl.x = fract(hsl.x + uHueShift);
    hsl.y = clamp(hsl.y * uSatMult, 0.0, 1.0);
    rgb = hsl2rgb(hsl);
  }

  rgb = clamp((rgb - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);

  if (uTintStrength > 0.001) {
    rgb = clamp(mix(rgb, rgb * uTintColor * 1.35, uTintStrength), 0.0, 1.0);
  }

  float maxC = max(rgb.r, max(rgb.g, rgb.b));
  float minC = min(rgb.r, min(rgb.g, rgb.b));
  float sat = maxC > 1e-5 ? (maxC - minC) / maxC : 0.0;
  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));

  float hVal = lum;
  if (uHeightSource == 1) hVal = rgb.r;
  else if (uHeightSource == 2) hVal = rgb.g;
  else if (uHeightSource == 3) hVal = rgb.b;
  else if (uHeightSource == 4) hVal = sat;

  if (uHeightInvert == 1) hVal = 1.0 - hVal;

  outPre = vec4(rgb, lum);
  outHeight = vec4(hVal, sat, lum, 1.0);
}
`;

// Pass 2a: Height Shaping + AI Depth Fusion
const FRAG_HEIGHT_SHAPE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uSmoothedHeight;
uniform sampler2D uBroadHeight;
uniform sampler2D uAiDepthTex;
uniform sampler2D uAiBroadTex;
uniform int uUseAiDepth;
uniform int uHeightInvert;
uniform float uDetailBalance;
uniform float uAiDepthBlend;
uniform float uAiDetailPreserve;
uniform float uAiFlatness;
uniform float uHeightContrast;
uniform float uHeightBrightness;
out vec4 outColor;

void main() {
  float sm = texture(uSmoothedHeight, vUv).r;
  float br = texture(uBroadHeight, vUv).r;
  float fineDetail = sm - br;
  float balanced = mix(br, sm + fineDetail * 0.45, uDetailBalance);

  if (uUseAiDepth == 1 && uAiDepthBlend > 0.001) {
    float aiVal = texture(uAiDepthTex, vUv).r;
    if (uAiFlatness > 0.001) {
      float aiBr = texture(uAiBroadTex, vUv).r;
      float leveled = clamp(0.5 + (aiVal - aiBr) * 1.45, 0.0, 1.0);
      aiVal = mix(aiVal, leveled, uAiFlatness);
    }
    if (uHeightInvert == 1) aiVal = 1.0 - aiVal;
    float aiFused = clamp(aiVal + fineDetail * uAiDetailPreserve, 0.0, 1.0);
    balanced = mix(balanced, aiFused, uAiDepthBlend);
  }

  float shaped = clamp((balanced - 0.5) * uHeightContrast + 0.5 + uHeightBrightness, 0.0, 1.0);
  float q = floor(shaped * 65535.0 + 0.5);
  float hi = floor(q / 256.0);
  float lo = q - hi * 256.0;
  outColor = vec4(shaped, hi / 255.0, lo / 255.0, 1.0);
}
`;

// Pass 2b: Geometry Stage (2D HBAO + Curvature + Anisotropic Scratches + Multi-Scale Normal)
const FRAG_GEOMETRY = `#version 300 es
${FRAG_COMMON}
in vec2 vUv;
uniform vec2 uTexel;
uniform float uMinDim;
uniform sampler2D uHeightTex;
uniform sampler2D uMedHeightTex;
uniform sampler2D uLargeHeightTex;
uniform sampler2D uCurvBlurTex;
uniform float uDetailSharpness;
uniform float uMediumWeight;
uniform float uLargeWeight;
uniform float uNormalStrength;
uniform float uYSign;
uniform float uXSign;
uniform float uAoIntensity;
uniform float uAoRadius;
uniform float uAoContrast;
uniform float uMicroStrength;
uniform float uMicroScale;
uniform float uScratchAmount;
uniform float uScratchAngleDeg;
uniform float uScratchScale;

layout(location = 0) out vec4 outGeo;    // R=height, G=ao, B=curvature, A=scratchField
layout(location = 1) out vec4 outNormal; // RGB=normal

float sampleAnisoScratch(vec2 uv) {
  if (uScratchAmount <= 0.001) return 0.5;
  float freq = max(6.0, floor(uScratchScale * 2.2 + 0.5));
  float rad = radians(uScratchAngleDeg);
  vec2 dir = vec2(cos(rad), sin(rad));
  float halfLen = max(4.0, floor(uMinDim / 36.0 + 0.5));
  float acc = 0.0;
  float cnt = 0.0;
  for (int i = -14; i <= 14; i++) {
    float fi = float(i);
    if (abs(fi) > halfLen) continue;
    vec2 suv = fract(uv + dir * fi * uTexel);
    float b = toroidalGradNoise(suv, freq, 3001.0);
    float f = toroidalGradNoise(suv, min(256.0, freq * 2.0), 3042.0);
    acc += b * 0.65 + f * 0.35;
    cnt += 1.0;
  }
  float avg = acc / max(1.0, cnt);
  return clamp((avg - 0.5) * 3.8 + 0.5, 0.0, 1.0);
}

float sampleNormalHeight(vec2 uv) {
  float wSum = max(0.001, uDetailSharpness + uMediumWeight + uLargeWeight);
  float hFine = texture(uHeightTex, uv).r;
  float hMed = texture(uMedHeightTex, uv).r;
  float hLarge = texture(uLargeHeightTex, uv).r;
  float val = (hFine * uDetailSharpness + hMed * uMediumWeight + hLarge * uLargeWeight) / wSum;
  if (uMicroStrength > 0.001) {
    float mn = toroidalFbm2(uv, max(4.0, uMicroScale), 901.0);
    val += (mn - 0.5) * uMicroStrength * 0.14;
  }
  if (uScratchAmount > 0.001) {
    float sc = sampleAnisoScratch(uv);
    float groove = clamp((0.46 - sc) * 3.2, 0.0, 1.0);
    val -= groove * uScratchAmount * 0.16;
  }
  return val;
}

void main() {
  float h0 = texture(uHeightTex, vUv).r;

  // Multi-scale Sobel Normal
  float tl = sampleNormalHeight(fract(vUv + vec2(-uTexel.x, -uTexel.y)));
  float tc = sampleNormalHeight(fract(vUv + vec2(0.0, -uTexel.y)));
  float tr = sampleNormalHeight(fract(vUv + vec2(uTexel.x, -uTexel.y)));
  float ml = sampleNormalHeight(fract(vUv + vec2(-uTexel.x, 0.0)));
  float mr = sampleNormalHeight(fract(vUv + vec2(uTexel.x, 0.0)));
  float bl = sampleNormalHeight(fract(vUv + vec2(-uTexel.x, uTexel.y)));
  float bc = sampleNormalHeight(fract(vUv + vec2(0.0, uTexel.y)));
  float br = sampleNormalHeight(fract(vUv + vec2(uTexel.x, uTexel.y)));

  float dX = (tr + 2.0 * mr + br - (tl + 2.0 * ml + bl)) * 0.25;
  float dY = (bl + 2.0 * bc + br - (tl + 2.0 * tc + tr)) * 0.25;

  vec3 n = normalize(vec3(-dX * uNormalStrength * uXSign, dY * uNormalStrength * uYSign, 1.0));
  outNormal = vec4(n * 0.5 + 0.5, 1.0);

  // 2D HBAO (8 dirs x 6 steps)
  float aoR = max(3.0, floor((uAoRadius * uMinDim) / 256.0 + 0.5));
  float aoElev = max(4.0, aoR * 1.4);
  float occSum = 0.0;
  for (int d = 0; d < 8; d++) {
    float ang = float(d) * 0.78539816339;
    vec2 dir = vec2(cos(ang), sin(ang));
    float maxSlope = 0.0;
    for (int s = 1; s <= 6; s++) {
      float dist = max(1.0, floor((float(s) / 6.0) * aoR + 0.5));
      vec2 offPx = floor(dir * dist + 0.5);
      float actualDist = max(1.0, length(offPx));
      float hS = texture(uHeightTex, fract(vUv + offPx * uTexel)).r;
      float dh = (hS - h0) * aoElev;
      if (dh > 0.0) {
        maxSlope = max(maxSlope, dh / actualDist);
      }
    }
    occSum += maxSlope / sqrt(1.0 + maxSlope * maxSlope);
  }
  float ao = clamp(1.0 - (occSum / 8.0) * uAoIntensity * 1.15, 0.0, 1.0);
  ao = clamp(pow(ao, uAoContrast), 0.0, 1.0);

  // Curvature
  float curvBlur = texture(uCurvBlurTex, vUv).r;
  float curv = clamp(0.5 + (h0 - curvBlur) * 4.5, 0.0, 1.0);

  float scratchVal = sampleAnisoScratch(vUv);
  outGeo = vec4(h0, ao, curv, scratchVal);
}
`;

// Pass 3: Surface & Smart Layers (Roughness, Metallic, Edge Wear, Cavity Dirt, Moss, Scratches, Wetness)
const FRAG_SURFACE = `#version 300 es
${FRAG_COMMON}
in vec2 vUv;
uniform sampler2D uPreTex;      // RGB=albedo, A=lum
uniform sampler2D uHeightInfo;  // G=sat
uniform sampler2D uGeoTex;      // R=height, G=ao, B=curvature, A=scratch
uniform sampler2D uLocalVarTex; // R=localVarBlur
uniform sampler2D uNormalTex;
uniform sampler2D uMeshBakeTex; // R=meshCurv, G=upMask, B=meshHeight

uniform float uRoughMin;
uniform float uRoughMax;
uniform int uRoughInvert;
uniform float uRoughContrast;
uniform float uVarianceBoost;
uniform float uCavityRoughness;

uniform int uMetalMode; // 0=uniform, 1=luminance, 2=chroma_split
uniform float uMetalBase;
uniform float uMetalThresh;
uniform float uMetalSoft;
uniform int uMetalInvert;
uniform float uRustDesat;

uniform float uEdgeWearAmt;
uniform vec3 uEdgeWearColor;
uniform float uEdgeWearMetal;
uniform float uEdgeWearRough;

uniform float uDirtAmt;
uniform vec3 uDirtColor;
uniform float uDirtRough;

uniform float uMossAmt;
uniform vec3 uMossColor;
uniform float uMossBias;

uniform float uScratchAmt;
uniform float uWetAmt;
uniform float uWetLevel;
uniform float uWetPorosity;

uniform float uMicroStrength;
uniform float uMicroScale;
uniform float uAoAlbedoBake;

uniform int uEmissiveEnabled;
uniform int uEmissiveMode; // 0=luminance, 1=color_key
uniform float uEmissiveThresh;
uniform float uEmissiveSoft;
uniform vec3 uEmissiveTarget;
uniform float uEmissiveTol;
uniform int uEmissiveUseSource;
uniform vec3 uEmissiveTint;

uniform int uUseMeshGeo;
uniform float uMeshCurvW;
uniform float uMeshUpW;
uniform float uMeshBaseW;

layout(location = 0) out vec4 outAlbedo;
layout(location = 1) out vec4 outNormal;
layout(location = 2) out vec4 outOrm;
layout(location = 3) out vec4 outEmissive;

void main() {
  vec4 pre = texture(uPreTex, vUv);
  vec3 alb = pre.rgb;
  float lum = pre.a;
  float sat = texture(uHeightInfo, vUv).g;

  vec4 geo = texture(uGeoTex, vUv);
  float hVal = geo.r;
  float aoVal = geo.g;
  float curvVal = geo.b;
  float scratchVal = geo.a;

  vec3 normalRgb = texture(uNormalTex, vUv).rgb;
  float localVarBlur = texture(uLocalVarTex, vUv).r;
  vec3 meshBake = uUseMeshGeo == 1 ? texture(uMeshBakeTex, vUv).rgb : vec3(0.5, 1.0, 0.5);

  // 1. Roughness
  float localVar = abs(hVal - localVarBlur) * 3.5 * uVarianceBoost;
  float roughBase = mix(hVal, 1.0 - lum, 0.35) + localVar;
  if (uRoughInvert == 1) roughBase = 1.0 - roughBase;
  roughBase = clamp((roughBase - 0.5) * uRoughContrast + 0.5, 0.0, 1.0);
  float rough = mix(min(uRoughMin, uRoughMax), max(uRoughMin, uRoughMax), roughBase);
  rough = clamp(rough + (1.0 - aoVal) * uCavityRoughness * 0.55, 0.0, 1.0);

  if (uMicroStrength > 0.001) {
    float grain = toroidalFbm2(vUv, max(4.0, uMicroScale), 777.0);
    rough = clamp(rough + (grain - 0.5) * uMicroStrength * 0.18, 0.0, 1.0);
  }

  // 2. Smart Metallic
  float metal = 0.0;
  if (uMetalMode == 0) {
    metal = uMetalBase;
  } else if (uMetalMode == 1) {
    float mask = smoothstep(uMetalThresh - uMetalSoft, uMetalThresh + uMetalSoft, lum);
    if (uMetalInvert == 1) mask = 1.0 - mask;
    metal = mask * uMetalBase;
  } else {
    float e0 = max(0.02, 0.55 - uRustDesat * 0.48) - uMetalSoft * 0.5;
    float e1 = max(0.06, 0.65 - uRustDesat * 0.45) + uMetalSoft * 0.5;
    float rustFactor = smoothstep(e0, max(e0 + 1e-4, e1), sat);
    float lumMask = smoothstep(uMetalThresh - uMetalSoft, uMetalThresh + uMetalSoft, lum * 0.8 + hVal * 0.2);
    float mask = (1.0 - rustFactor) * (0.35 + 0.65 * lumMask);
    if (uMetalInvert == 1) mask = 1.0 - mask;
    metal = clamp(mask * uMetalBase, 0.0, 1.0);
  }

  // 3. Edge Wear
  if (uEdgeWearAmt > 0.001) {
    float effCurv = uUseMeshGeo == 1 ? mix(curvVal, meshBake.r, uMeshCurvW) : curvVal;
    float wear = clamp((effCurv - 0.53) * 4.5 * uEdgeWearAmt, 0.0, 1.0);
    if (wear > 0.001) {
      alb = mix(alb, uEdgeWearColor, wear * 0.85);
      metal = mix(metal, uEdgeWearMetal, wear);
      rough = mix(rough, uEdgeWearRough, wear);
    }
  }

  // 4. Cavity Dirt
  if (uDirtAmt > 0.001) {
    float baseDirt = uUseMeshGeo == 1 ? (1.0 - meshBake.b) * uMeshBaseW * 1.15 : 0.0;
    float dirt = clamp(((1.0 - aoVal) * 1.55 + baseDirt) * uDirtAmt, 0.0, 1.0);
    if (dirt > 0.001) {
      alb = mix(alb, uDirtColor, dirt * 0.88);
      rough = mix(rough, uDirtRough, dirt);
      metal = metal * (1.0 - dirt * 0.9);
    }
  }

  // 5. Organic Domain-Warped Moss
  if (uMossAmt > 0.001) {
    float mn = toroidalWarpedFbm(vUv, max(3.0, floor(uMicroScale * 0.28 + 0.5)), 0.35, 404.0);
    float creviceFactor = mix(1.0 - hVal, 1.0 - aoVal, 0.55);
    float biasFactor = mix(0.5, creviceFactor, uMossBias);
    float mossMask = clamp((mn * 0.65 + biasFactor * 0.65 - (1.0 - uMossAmt) * 0.85) * 2.4, 0.0, 1.0);
    if (uUseMeshGeo == 1) {
      mossMask *= mix(1.0, meshBake.g, uMeshUpW);
    }
    if (mossMask > 0.001) {
      alb = mix(alb, uMossColor, mossMask * 0.9);
      rough = mix(rough, 0.92, mossMask);
      metal = metal * (1.0 - mossMask);
    }
  }

  // 5b. Directional Scratches
  if (uScratchAmt > 0.001) {
    float groove = clamp((0.46 - scratchVal) * 3.2, 0.0, 1.0);
    float ridge = clamp((scratchVal - 0.56) * 2.5, 0.0, 1.0);
    float sMask = max(groove, ridge * 0.5) * uScratchAmt;
    if (sMask > 0.001) {
      rough = clamp(mix(rough, 0.22 + groove * 0.45, sMask * 0.7), 0.0, 1.0);
      alb = clamp(mix(alb, alb * 1.15 + 0.04, ridge * uScratchAmt * 0.5), 0.0, 1.0);
    }
  }

  // 6. AO Bake
  if (uAoAlbedoBake > 0.001) {
    alb *= mix(1.0, aoVal, uAoAlbedoBake);
  }

  // 7. Wetness & Puddles
  if (uWetAmt > 0.001) {
    float pn = toroidalWarpedFbm(vUv, 4.0, 0.35, 811.0);
    float basePool = uUseMeshGeo == 1 ? (1.0 - meshBake.b) * uMeshBaseW * 0.45 : 0.0;
    float poolScore = (1.0 - hVal) * 0.65 + pn * 0.45 + basePool;
    float wt = 1.05 - uWetLevel * 0.75;
    float waterMask = smoothstep(wt - 0.08, wt + 0.08, poolScore) * uWetAmt;
    float dampMask = smoothstep(wt - 0.22, wt + 0.02, poolScore) * uWetAmt;
    if (dampMask > 0.001 || waterMask > 0.001) {
      float darkFactor = mix(1.0, 1.0 - 0.45 * uWetPorosity, clamp(dampMask * 0.85 + waterMask * 0.35, 0.0, 1.0));
      alb *= darkFactor;
      rough = mix(rough, rough * 0.55, dampMask * 0.65);
      rough = mix(rough, 0.04, waterMask);
      normalRgb = mix(normalRgb, vec3(0.5, 0.5, 1.0), waterMask);
    }
  }

  outAlbedo = vec4(clamp(alb, 0.0, 1.0), 1.0);
  outNormal = vec4(clamp(normalRgb, 0.0, 1.0), 1.0);
  outOrm = vec4(clamp(aoVal, 0.0, 1.0), clamp(rough, 0.0, 1.0), clamp(metal, 0.0, 1.0), 1.0);

  if (uEmissiveEnabled == 1) {
    float eMask = 0.0;
    if (uEmissiveMode == 1) {
      float dist = length(pre.rgb - uEmissiveTarget) / 1.7320508;
      float e0 = max(0.0, uEmissiveTol - uEmissiveSoft);
      float e1 = max(e0 + 1e-4, uEmissiveTol + uEmissiveSoft);
      eMask = 1.0 - smoothstep(e0, e1, dist);
    } else {
      float e0 = uEmissiveThresh - uEmissiveSoft;
      float e1 = max(e0 + 1e-4, uEmissiveThresh + uEmissiveSoft);
      eMask = smoothstep(e0, e1, lum);
    }
    vec3 baseE = uEmissiveUseSource == 1 ? pre.rgb : uEmissiveTint;
    outEmissive = vec4(clamp(baseE * eMask, 0.0, 1.0), 1.0);
  } else {
    outEmissive = vec4(0.0, 0.0, 0.0, 1.0);
  }
}
`;

interface FboTarget {
  fbo: WebGLFramebuffer;
  textures: WebGLTexture[];
}

export class GpuPbrEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;
  private vbo: WebGLBuffer;

  private progSeamless: WebGLProgram;
  private progBlur: WebGLProgram;
  private progGrade: WebGLProgram;
  private progHeightShape: WebGLProgram;
  private progGeometry: WebGLProgram;
  private progSurface: WebGLProgram;

  private sourceTex: WebGLTexture;
  private aiDepthTex: WebGLTexture;
  private meshBakeTex: WebGLTexture;
  private uploadedSourceRef: Uint8ClampedArray | null = null;
  private uploadedSourceW = 0;
  private uploadedSourceH = 0;
  private uploadedAiRef: Float32Array | null = null;
  private uploadedMeshBakeRef: Uint8ClampedArray | null = null;
  private uploadedQuiltKey = '';
  private cachedQuiltedRgba: Uint8ClampedArray | null = null;

  private fboSize = 0;
  private fboTiled!: FboTarget;
  private fboBlurA!: FboTarget;
  private fboBlurB!: FboTarget;
  private fboGrade!: FboTarget;
  private fboMed!: FboTarget;
  private fboLarge!: FboTarget;
  private fboCurv!: FboTarget;
  private fboHeightShaped!: FboTarget;
  private fboGeo!: FboTarget;
  private fboSurface!: FboTarget;

  private disposed = false;

  static isSupported(): boolean {
    if (typeof document === 'undefined') return false;
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      if (!gl) return false;
      const maxDraw = gl.getParameter(gl.MAX_DRAW_BUFFERS) as number;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return typeof maxDraw === 'number' && maxDraw >= 4;
    } catch {
      return false;
    }
  }

  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL2 context unavailable');
    }
    this.gl = gl;

    this.vao = gl.createVertexArray()!;
    this.vbo = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    this.progSeamless = this.compileProgram(VERT_SRC, FRAG_SEAMLESS_LUM);
    this.progBlur = this.compileProgram(VERT_SRC, FRAG_BLUR);
    this.progGrade = this.compileProgram(VERT_SRC, FRAG_PREPROCESS_GRADE);
    this.progHeightShape = this.compileProgram(VERT_SRC, FRAG_HEIGHT_SHAPE);
    this.progGeometry = this.compileProgram(VERT_SRC, FRAG_GEOMETRY);
    this.progSurface = this.compileProgram(VERT_SRC, FRAG_SURFACE);

    this.sourceTex = this.createTexture(1, 1, null);
    this.aiDepthTex = this.createTexture(1, 1, null);
    this.meshBakeTex = this.createTexture(1, 1, new Uint8Array([128, 255, 128, 255]));
  }

  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
      gl.deleteShader(shader);
      throw new Error(info);
    }
    return shader;
  }

  private compileProgram(vsSrc: string, fsSrc: string): WebGLProgram {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const info = gl.getProgramInfoLog(prog) || 'Unknown program link error';
      gl.deleteProgram(prog);
      throw new Error(info);
    }
    const loc = gl.getAttribLocation(prog, 'aPos');
    gl.bindVertexArray(this.vao);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    return prog;
  }

  private createTexture(
    w: number,
    h: number,
    data: Uint8Array | null
  ): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return tex;
  }

  private createFbo(w: number, h: number, attachments: number): FboTarget {
    const gl = this.gl;
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    const textures: WebGLTexture[] = [];
    const drawBuffers: number[] = [];
    for (let i = 0; i < attachments; i++) {
      const tex = this.createTexture(w, h, null);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0 + i,
        gl.TEXTURE_2D,
        tex,
        0
      );
      textures.push(tex);
      drawBuffers.push(gl.COLOR_ATTACHMENT0 + i);
    }
    gl.drawBuffers(drawBuffers);
    return { fbo, textures };
  }

  private deleteFbo(target?: FboTarget): void {
    if (!target) return;
    const gl = this.gl;
    gl.deleteFramebuffer(target.fbo);
    target.textures.forEach((t) => gl.deleteTexture(t));
  }

  private ensureFbos(size: number): void {
    if (this.fboSize === size) return;
    [
      this.fboTiled,
      this.fboBlurA,
      this.fboBlurB,
      this.fboGrade,
      this.fboMed,
      this.fboLarge,
      this.fboCurv,
      this.fboHeightShaped,
      this.fboGeo,
      this.fboSurface,
    ].forEach((f) => this.deleteFbo(f));

    this.fboSize = size;
    this.canvas.width = size;
    this.canvas.height = size;
    this.fboTiled = this.createFbo(size, size, 1);
    this.fboBlurA = this.createFbo(size, size, 1);
    this.fboBlurB = this.createFbo(size, size, 1);
    this.fboGrade = this.createFbo(size, size, 2);
    this.fboMed = this.createFbo(size, size, 1);
    this.fboLarge = this.createFbo(size, size, 1);
    this.fboCurv = this.createFbo(size, size, 1);
    this.fboHeightShaped = this.createFbo(size, size, 1);
    this.fboGeo = this.createFbo(size, size, 2);
    this.fboSurface = this.createFbo(size, size, 4);
  }

  private bindTex(unit: number, tex: WebGLTexture, uniformLoc: WebGLUniformLocation | null): void {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(uniformLoc, unit);
  }

  private drawQuad(target: FboTarget, size: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    gl.viewport(0, 0, size, size);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private runBlur(srcTex: WebGLTexture, dstTarget: FboTarget, size: number, radiusPx: number, passes = 2): void {
    const gl = this.gl;
    gl.useProgram(this.progBlur);
    const uTex = gl.getUniformLocation(this.progBlur, 'uTex');
    const uDir = gl.getUniformLocation(this.progBlur, 'uDir');
    const uRad = gl.getUniformLocation(this.progBlur, 'uRadiusPx');

    if (radiusPx < 0.5) {
      gl.uniform1f(uRad, 0);
      gl.uniform2f(uDir, 0, 0);
      this.bindTex(0, srcTex, uTex);
      this.drawQuad(dstTarget, size);
      return;
    }

    gl.uniform1f(uRad, radiusPx);
    let currentTex = srcTex;
    for (let p = 0; p < passes; p++) {
      gl.uniform2f(uDir, 1 / size, 0);
      this.bindTex(0, currentTex, uTex);
      this.drawQuad(this.fboBlurA, size);

      const finalTarget = p === passes - 1 ? dstTarget : this.fboBlurB;
      gl.uniform2f(uDir, 0, 1 / size);
      this.bindTex(0, this.fboBlurA.textures[0], uTex);
      this.drawQuad(finalTarget, size);
      currentTex = finalTarget.textures[0];
    }
  }

  generate(
    sourceRgba: Uint8ClampedArray,
    width: number,
    height: number,
    params: MaterialParams,
    aiDepth: AiDepthInput | null = null,
    meshBake: MeshBakeInput | null = null
  ): GeneratedMaps {
    if (this.disposed) {
      throw new Error('GpuPbrEngine has been disposed');
    }
    if (this.gl.isContextLost()) {
      throw new Error('WebGL2 context lost');
    }
    const gl = this.gl;
    const size = width;
    this.ensureFbos(size);

    // Handle CPU-preprocessed geometric passes (Quilting or Cylindrical Unwrap)
    const pPre = params.preprocess;
    const useQuilting = pPre.seamlessEnabled && pPre.seamlessMode === 'quilting';
    const useUnwrap = (pPre.cylindricalUnwrap ?? 0) > 0.001;
    const useCpuPre = useQuilting || useUnwrap;
    const desiredUploadKey = useCpuPre
      ? `${width}x${height}_${pPre.rotation90}_${(pPre.rotationAngle ?? 0).toFixed(2)}_${pPre.flipX}_${pPre.flipY}_${pPre.cylindricalUnwrap.toFixed(3)}_${pPre.helicalShear.toFixed(3)}_${pPre.seamlessEnabled}_${pPre.seamlessMode}_${pPre.seamlessAxis}_${pPre.seamlessBlend.toFixed(3)}`
      : 'raw';
    const needsSourceUpload =
      this.uploadedSourceRef !== sourceRgba ||
      this.uploadedSourceW !== width ||
      this.uploadedSourceH !== height ||
      this.uploadedQuiltKey !== desiredUploadKey;

    let uploadRgba = sourceRgba;
    if (useCpuPre) {
      if (needsSourceUpload || !this.cachedQuiltedRgba) {
        const preQ = runPreprocessStage(sourceRgba, width, height, {
          ...pPre,
          delightStrength: 0,
          hue: 0,
          saturation: 0,
          brightness: 0,
          contrast: 0,
          tintStrength: 0,
        });
        const packed = new Uint8ClampedArray(width * height * 4);
        for (let i = 0; i < width * height; i++) {
          const i3 = i * 3;
          const i4 = i * 4;
          packed[i4] = Math.round(preQ.rgb[i3] * 255);
          packed[i4 + 1] = Math.round(preQ.rgb[i3 + 1] * 255);
          packed[i4 + 2] = Math.round(preQ.rgb[i3 + 2] * 255);
          packed[i4 + 3] = 255;
        }
        this.cachedQuiltedRgba = packed;
      }
      uploadRgba = this.cachedQuiltedRgba;
    } else if (this.uploadedSourceRef !== sourceRgba) {
      this.cachedQuiltedRgba = null;
    }

    if (needsSourceUpload) {
      this.uploadedQuiltKey = desiredUploadKey;
      this.uploadedSourceRef = sourceRgba;
      this.uploadedSourceW = width;
      this.uploadedSourceH = height;
      gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        width,
        height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(uploadRgba.buffer, uploadRgba.byteOffset, uploadRgba.byteLength)
      );
    }

    // Upload AI Depth texture if changed
    if (aiDepth && this.uploadedAiRef !== aiDepth.data) {
      this.uploadedAiRef = aiDepth.data;
      const aiCount = aiDepth.width * aiDepth.height;
      const aiBytes = new Uint8Array(aiCount * 4);
      for (let i = 0; i < aiCount; i++) {
        const v = Math.max(0, Math.min(255, Math.round(aiDepth.data[i] * 255)));
        const i4 = i * 4;
        aiBytes[i4] = v;
        aiBytes[i4 + 1] = v;
        aiBytes[i4 + 2] = v;
        aiBytes[i4 + 3] = 255;
      }
      gl.bindTexture(gl.TEXTURE_2D, this.aiDepthTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        aiDepth.width,
        aiDepth.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        aiBytes
      );
    }

    // Upload Mesh Bake texture if changed
    if (meshBake && this.uploadedMeshBakeRef !== meshBake.data) {
      this.uploadedMeshBakeRef = meshBake.data;
      gl.bindTexture(gl.TEXTURE_2D, this.meshBakeTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA8,
        meshBake.width,
        meshBake.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array(meshBake.data.buffer, meshBake.data.byteOffset, meshBake.data.byteLength)
      );
    }

    // Mean luminance approximation for delighting (computed directly from uploadRgba)
    let meanLum = 0;
    const stepSample = Math.max(1, Math.floor((width * height) / 4096));
    let sampleCount = 0;
    for (let i = 0; i < width * height; i += stepSample) {
      const i4 = i * 4;
      meanLum +=
        (0.2126 * uploadRgba[i4] +
          0.7152 * uploadRgba[i4 + 1] +
          0.0722 * uploadRgba[i4 + 2]) /
        255;
      sampleCount++;
    }
    meanLum /= Math.max(1, sampleCount);

    // Pass 0: Orientation + Helical Shear + Seamless + Lum
    gl.useProgram(this.progSeamless);
    this.bindTex(0, this.sourceTex, gl.getUniformLocation(this.progSeamless, 'uSource'));
    let sMode = 0;
    if (pPre.seamlessEnabled && !useCpuPre) {
      sMode = pPre.seamlessMode === 'mirror' ? 2 : 1;
    }
    const axisMap = { xy: 0, y: 1, x: 2 };
    const totalDeg = ((((pPre.rotation90 ?? 0) + (pPre.rotationAngle ?? 0)) % 360) + 360) % 360;
    gl.uniform1i(gl.getUniformLocation(this.progSeamless, 'uMode'), sMode);
    gl.uniform1i(gl.getUniformLocation(this.progSeamless, 'uAxis'), axisMap[pPre.seamlessAxis ?? 'xy']);
    gl.uniform1f(gl.getUniformLocation(this.progSeamless, 'uRotDeg'), useCpuPre ? 0 : totalDeg);
    gl.uniform1i(gl.getUniformLocation(this.progSeamless, 'uFlipX'), !useCpuPre && pPre.flipX ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.progSeamless, 'uFlipY'), !useCpuPre && pPre.flipY ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.progSeamless, 'uHelicalShear'), useCpuPre ? 0 : pPre.helicalShear ?? 0);
    gl.uniform1f(gl.getUniformLocation(this.progSeamless, 'uBlend'), pPre.seamlessBlend);
    this.drawQuad(this.fboTiled, size);

    // Pass 1a: Delight blur
    const delightR =
      params.preprocess.delightStrength > 0.001
        ? Math.max(4, Math.round((params.preprocess.delightRadius * size) / 512))
        : 0;
    this.runBlur(this.fboTiled.textures[0], this.fboCurv, size, delightR, 2);

    // Pass 1b: Color Grade + Height Extraction
    gl.useProgram(this.progGrade);
    this.bindTex(0, this.fboTiled.textures[0], gl.getUniformLocation(this.progGrade, 'uTiledTex'));
    this.bindTex(1, this.fboCurv.textures[0], gl.getUniformLocation(this.progGrade, 'uDelightBlurTex'));
    gl.uniform1f(gl.getUniformLocation(this.progGrade, 'uDelightStrength'), params.preprocess.delightStrength);
    gl.uniform1f(gl.getUniformLocation(this.progGrade, 'uMeanLum'), meanLum);
    gl.uniform1f(gl.getUniformLocation(this.progGrade, 'uHueShift'), params.preprocess.hue / 360);
    gl.uniform1f(gl.getUniformLocation(this.progGrade, 'uSatMult'), 1 + params.preprocess.saturation);
    gl.uniform1f(gl.getUniformLocation(this.progGrade, 'uContrast'), 1 + params.preprocess.contrast);
    gl.uniform1f(gl.getUniformLocation(this.progGrade, 'uBrightness'), params.preprocess.brightness);
    const [tr, tg, tb] = hexToRgb01(params.preprocess.tintColor);
    gl.uniform3f(gl.getUniformLocation(this.progGrade, 'uTintColor'), tr, tg, tb);
    gl.uniform1f(gl.getUniformLocation(this.progGrade, 'uTintStrength'), params.preprocess.tintStrength);
    const hSrcMap = { luminance: 0, red: 1, green: 2, blue: 3, saturation: 4 };
    gl.uniform1i(gl.getUniformLocation(this.progGrade, 'uHeightSource'), hSrcMap[params.height.source]);
    gl.uniform1i(gl.getUniformLocation(this.progGrade, 'uHeightInvert'), params.height.invert ? 1 : 0);
    this.drawQuad(this.fboGrade, size);

    // Pass 2a: Height Blurs + Shaping + AI Depth Fusion
    const rawHeightTex = this.fboGrade.textures[1];
    const hBlurR = Math.max(0, Math.round((params.height.blur * size) / 512));
    const broadR = Math.max(4, Math.round(size / 36));
    this.runBlur(rawHeightTex, this.fboMed, size, hBlurR, 2);
    this.runBlur(rawHeightTex, this.fboLarge, size, broadR, 2);

    const aiFlatness = params.height.aiFlatness ?? 0;
    const useAiBroad = Boolean(aiDepth && aiFlatness > 0.001);
    if (useAiBroad) {
      this.runBlur(this.aiDepthTex, this.fboCurv, size, Math.max(4, Math.round(size / 10)), 2);
    }

    gl.useProgram(this.progHeightShape);
    this.bindTex(0, this.fboMed.textures[0], gl.getUniformLocation(this.progHeightShape, 'uSmoothedHeight'));
    this.bindTex(1, this.fboLarge.textures[0], gl.getUniformLocation(this.progHeightShape, 'uBroadHeight'));
    this.bindTex(2, this.aiDepthTex, gl.getUniformLocation(this.progHeightShape, 'uAiDepthTex'));
    this.bindTex(
      3,
      useAiBroad ? this.fboCurv.textures[0] : this.aiDepthTex,
      gl.getUniformLocation(this.progHeightShape, 'uAiBroadTex')
    );
    gl.uniform1i(gl.getUniformLocation(this.progHeightShape, 'uUseAiDepth'), aiDepth ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.progHeightShape, 'uHeightInvert'), params.height.invert ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.progHeightShape, 'uDetailBalance'), params.height.detailBalance);
    gl.uniform1f(gl.getUniformLocation(this.progHeightShape, 'uAiDepthBlend'), params.height.aiDepthBlend);
    gl.uniform1f(gl.getUniformLocation(this.progHeightShape, 'uAiDetailPreserve'), params.height.aiDetailPreserve);
    gl.uniform1f(gl.getUniformLocation(this.progHeightShape, 'uAiFlatness'), aiFlatness);
    gl.uniform1f(gl.getUniformLocation(this.progHeightShape, 'uHeightContrast'), params.height.contrast);
    gl.uniform1f(gl.getUniformLocation(this.progHeightShape, 'uHeightBrightness'), params.height.brightness);
    this.drawQuad(this.fboHeightShaped, size);

    // Multi-scale blurs on shaped height
    const shapedTex = this.fboHeightShaped.textures[0];
    this.runBlur(shapedTex, this.fboMed, size, Math.max(2, Math.round(size / 180)), 2);
    this.runBlur(shapedTex, this.fboLarge, size, Math.max(5, Math.round(size / 64)), 2);
    this.runBlur(shapedTex, this.fboCurv, size, Math.max(2, Math.round(size / 140)), 2);

    // Pass 2b: Geometry + 2D HBAO + Multi-Scale Normal + Scratches
    gl.useProgram(this.progGeometry);
    gl.uniform2f(gl.getUniformLocation(this.progGeometry, 'uTexel'), 1 / size, 1 / size);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uMinDim'), size);
    this.bindTex(0, shapedTex, gl.getUniformLocation(this.progGeometry, 'uHeightTex'));
    this.bindTex(1, this.fboMed.textures[0], gl.getUniformLocation(this.progGeometry, 'uMedHeightTex'));
    this.bindTex(2, this.fboLarge.textures[0], gl.getUniformLocation(this.progGeometry, 'uLargeHeightTex'));
    this.bindTex(3, this.fboCurv.textures[0], gl.getUniformLocation(this.progGeometry, 'uCurvBlurTex'));
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uDetailSharpness'), params.normal.detailSharpness);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uMediumWeight'), params.normal.mediumWeight);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uLargeWeight'), params.normal.largeWeight);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uNormalStrength'), params.normal.strength);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uYSign'), params.normal.format === 'directx' ? -1 : 1);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uXSign'), params.normal.invertX ? -1 : 1);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uAoIntensity'), params.ao.intensity);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uAoRadius'), params.ao.radius);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uAoContrast'), params.ao.contrast);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uMicroStrength'), params.smart.microDetailStrength);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uMicroScale'), params.smart.microDetailScale);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uScratchAmount'), params.smart.scratchAmount);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uScratchAngleDeg'), params.smart.scratchAngle);
    gl.uniform1f(gl.getUniformLocation(this.progGeometry, 'uScratchScale'), params.smart.scratchScale);
    this.drawQuad(this.fboGeo, size);

    // Local variance blur on shaped height (reuse fboMed)
    this.runBlur(shapedTex, this.fboMed, size, Math.max(1, Math.round(size / 170)), 1);

    // Pass 3: Surface & Smart Layers
    gl.useProgram(this.progSurface);
    this.bindTex(0, this.fboGrade.textures[0], gl.getUniformLocation(this.progSurface, 'uPreTex'));
    this.bindTex(1, this.fboGrade.textures[1], gl.getUniformLocation(this.progSurface, 'uHeightInfo'));
    this.bindTex(2, this.fboGeo.textures[0], gl.getUniformLocation(this.progSurface, 'uGeoTex'));
    this.bindTex(3, this.fboMed.textures[0], gl.getUniformLocation(this.progSurface, 'uLocalVarTex'));
    this.bindTex(4, this.fboGeo.textures[1], gl.getUniformLocation(this.progSurface, 'uNormalTex'));
    this.bindTex(5, this.meshBakeTex, gl.getUniformLocation(this.progSurface, 'uMeshBakeTex'));

    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uRoughMin'), params.roughness.baseMin);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uRoughMax'), params.roughness.baseMax);
    gl.uniform1i(gl.getUniformLocation(this.progSurface, 'uRoughInvert'), params.roughness.invert ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uRoughContrast'), params.roughness.contrast);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uVarianceBoost'), params.roughness.varianceBoost);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uCavityRoughness'), params.roughness.cavityRoughness);

    const mModeMap = { uniform: 0, luminance: 1, chroma_split: 2 };
    gl.uniform1i(gl.getUniformLocation(this.progSurface, 'uMetalMode'), mModeMap[params.metallic.mode]);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMetalBase'), params.metallic.baseValue);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMetalThresh'), params.metallic.threshold);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMetalSoft'), params.metallic.softness);
    gl.uniform1i(gl.getUniformLocation(this.progSurface, 'uMetalInvert'), params.metallic.invert ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uRustDesat'), params.metallic.rustDesaturation);

    const [wr, wg, wb] = hexToRgb01(params.smart.edgeWearColor);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uEdgeWearAmt'), params.smart.edgeWearAmount);
    gl.uniform3f(gl.getUniformLocation(this.progSurface, 'uEdgeWearColor'), wr, wg, wb);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uEdgeWearMetal'), params.smart.edgeWearMetallic);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uEdgeWearRough'), params.smart.edgeWearRoughness);

    const [dr, dg, db] = hexToRgb01(params.smart.cavityDirtColor);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uDirtAmt'), params.smart.cavityDirtAmount);
    gl.uniform3f(gl.getUniformLocation(this.progSurface, 'uDirtColor'), dr, dg, db);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uDirtRough'), params.smart.cavityDirtRoughness);

    const [mr, mg, mb] = hexToRgb01(params.smart.mossColor);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMossAmt'), params.smart.mossAmount);
    gl.uniform3f(gl.getUniformLocation(this.progSurface, 'uMossColor'), mr, mg, mb);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMossBias'), params.smart.mossHeightBias);

    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uScratchAmt'), params.smart.scratchAmount);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uWetAmt'), params.smart.wetnessAmount);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uWetLevel'), params.smart.wetnessLevel);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uWetPorosity'), params.smart.wetnessPorosity);

    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMicroStrength'), params.smart.microDetailStrength);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMicroScale'), params.smart.microDetailScale);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uAoAlbedoBake'), params.ao.albedoBake);

    const eP = params.emissive;
    const [etr, etg, etb] = hexToRgb01(eP.targetColor);
    const [eTintR, eTintG, eTintB] = hexToRgb01(eP.tintColor);
    gl.uniform1i(gl.getUniformLocation(this.progSurface, 'uEmissiveEnabled'), eP.enabled ? 1 : 0);
    gl.uniform1i(gl.getUniformLocation(this.progSurface, 'uEmissiveMode'), eP.mode === 'color_key' ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uEmissiveThresh'), eP.threshold);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uEmissiveSoft'), eP.softness);
    gl.uniform3f(gl.getUniformLocation(this.progSurface, 'uEmissiveTarget'), etr, etg, etb);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uEmissiveTol'), eP.colorTolerance);
    gl.uniform1i(gl.getUniformLocation(this.progSurface, 'uEmissiveUseSource'), eP.useSourceColor ? 1 : 0);
    gl.uniform3f(gl.getUniformLocation(this.progSurface, 'uEmissiveTint'), eTintR, eTintG, eTintB);

    const useMeshGeo = Boolean(params.smart.useMeshGeometry && meshBake);
    gl.uniform1i(gl.getUniformLocation(this.progSurface, 'uUseMeshGeo'), useMeshGeo ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMeshCurvW'), params.smart.meshCurvatureWeight ?? 0.7);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMeshUpW'), params.smart.meshUpMossWeight ?? 0.75);
    gl.uniform1f(gl.getUniformLocation(this.progSurface, 'uMeshBaseW'), params.smart.meshBaseDirtWeight ?? 0.65);

    this.drawQuad(this.fboSurface, size);

    // Readback RGBA8 targets + 16-bit packed height & unpack grayscale maps
    const byteCount = size * size * 4;
    const albedo = new Uint8ClampedArray(byteCount);
    const normal = new Uint8ClampedArray(byteCount);
    const orm = new Uint8ClampedArray(byteCount);
    const emissive = new Uint8ClampedArray(byteCount);
    const geoRaw = new Uint8ClampedArray(byteCount);
    const heightRaw = new Uint8ClampedArray(byteCount);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fboSurface.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, albedo);
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, normal);
    gl.readBuffer(gl.COLOR_ATTACHMENT2);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, orm);
    gl.readBuffer(gl.COLOR_ATTACHMENT3);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, emissive);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fboGeo.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, geoRaw);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fboHeightShaped.fbo);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, heightRaw);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    const heightMap = new Uint8ClampedArray(byteCount);
    const height16 = new Uint16Array(size * size);
    const ao = new Uint8ClampedArray(byteCount);
    const curvature = new Uint8ClampedArray(byteCount);
    const roughness = new Uint8ClampedArray(byteCount);
    const metallic = new Uint8ClampedArray(byteCount);

    const preserveSourceAlpha = !params.preprocess.seamlessEnabled;
    let hasAlpha = false;

    for (let i = 0; i < size * size; i++) {
      const i4 = i * 4;
      if (preserveSourceAlpha) {
        const aByte = sourceRgba[i4 + 3];
        albedo[i4 + 3] = aByte;
        if (aByte < 250) hasAlpha = true;
      }

      const hB = geoRaw[i4];
      height16[i] = (heightRaw[i4 + 1] << 8) | heightRaw[i4 + 2];
      const aoB = orm[i4];
      const rB = orm[i4 + 1];
      const mB = orm[i4 + 2];
      const cB = geoRaw[i4 + 2];

      heightMap[i4] = hB;
      heightMap[i4 + 1] = hB;
      heightMap[i4 + 2] = hB;
      heightMap[i4 + 3] = 255;

      ao[i4] = aoB;
      ao[i4 + 1] = aoB;
      ao[i4 + 2] = aoB;
      ao[i4 + 3] = 255;

      curvature[i4] = cB;
      curvature[i4 + 1] = cB;
      curvature[i4 + 2] = cB;
      curvature[i4 + 3] = 255;

      roughness[i4] = rB;
      roughness[i4 + 1] = rB;
      roughness[i4 + 2] = rB;
      roughness[i4 + 3] = 255;

      metallic[i4] = mB;
      metallic[i4 + 1] = mB;
      metallic[i4 + 2] = mB;
      metallic[i4 + 3] = 255;
    }

    return {
      width: size,
      height: size,
      source: sourceRgba,
      albedo,
      normal,
      heightMap,
      height16,
      roughness,
      metallic,
      ao,
      curvature,
      orm,
      emissive,
      hasAlpha,
      hasEmissive: eP.enabled,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const gl = this.gl;
    [
      this.fboTiled,
      this.fboBlurA,
      this.fboBlurB,
      this.fboGrade,
      this.fboMed,
      this.fboLarge,
      this.fboCurv,
      this.fboHeightShaped,
      this.fboGeo,
      this.fboSurface,
    ].forEach((f) => this.deleteFbo(f));
    gl.deleteTexture(this.sourceTex);
    gl.deleteTexture(this.aiDepthTex);
    gl.deleteTexture(this.meshBakeTex);
    gl.deleteProgram(this.progSeamless);
    gl.deleteProgram(this.progBlur);
    gl.deleteProgram(this.progGrade);
    gl.deleteProgram(this.progHeightShape);
    gl.deleteProgram(this.progGeometry);
    gl.deleteProgram(this.progSurface);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

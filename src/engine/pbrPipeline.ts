import {
  clamp01,
  hexToRgb01,
  hslToRgb,
  lerp,
  rgbToHsl,
  smoothstep,
  toroidalAnisotropicNoise,
  toroidalBoxBlur,
  toroidalDomainWarpedFbm,
  toroidalFbm,
  wrapIndex,
} from './filters';
import { resampleFloatField } from './aiDepthUtils';
import type {
  GeneratedMaps,
  MaterialParams,
  MeshBakeInput,
  PreprocessParams,
  HeightParams,
  NormalParams,
  AoParams,
} from './types';

export interface PreprocessStageResult {
  width: number;
  height: number;
  rgb: Float32Array; // 3 * w * h in [0, 1]
  lum: Float32Array; // w * h in [0, 1]
  sat: Float32Array; // w * h in [0, 1]
}

export interface GeometryStageResult {
  heightField: Float32Array;
  height16: Uint16Array;
  normalX: Float32Array;
  normalY: Float32Array;
  normalZ: Float32Array;
  normalRgba: Uint8ClampedArray;
  heightRgba: Uint8ClampedArray;
  aoField: Float32Array;
  aoRgba: Uint8ClampedArray;
  curvatureField: Float32Array;
  curvatureRgba: Uint8ClampedArray;
  scratchField: Float32Array | null;
}

export interface AiDepthInput {
  data: Float32Array;
  width: number;
  height: number;
}

export interface PbrPipelineCache {
  sourceRef?: Uint8ClampedArray;
  aiDepthRef?: Float32Array | null;
  width?: number;
  height?: number;
  preprocessKey?: string;
  preprocessResult?: PreprocessStageResult;
  geometryKey?: string;
  geometryResult?: GeometryStageResult;
}

function stableKey(obj: unknown): string {
  return JSON.stringify(obj);
}

function findMinErrorVerticalCut(
  rawRgb: Float32Array,
  shiftedRgb: Float32Array,
  w: number,
  h: number,
  xStart: number,
  band: number
): Int32Array {
  const dp = new Float32Array(h * band);
  const back = new Int8Array(h * band);

  const errAt = (x: number, y: number): number => {
    const i3 = (y * w + x) * 3;
    const dr = rawRgb[i3] - shiftedRgb[i3];
    const dg = rawRgb[i3 + 1] - shiftedRgb[i3 + 1];
    const db = rawRgb[i3 + 2] - shiftedRgb[i3 + 2];
    return dr * dr + dg * dg + db * db;
  };

  for (let k = 0; k < band; k++) {
    dp[k] = errAt(xStart + k, 0);
  }

  for (let y = 1; y < h; y++) {
    const prevRow = (y - 1) * band;
    const curRow = y * band;
    for (let k = 0; k < band; k++) {
      let bestCost = dp[prevRow + k];
      let bestDir = 0;
      if (k > 0 && dp[prevRow + k - 1] < bestCost) {
        bestCost = dp[prevRow + k - 1];
        bestDir = -1;
      }
      if (k + 1 < band && dp[prevRow + k + 1] < bestCost) {
        bestCost = dp[prevRow + k + 1];
        bestDir = 1;
      }
      dp[curRow + k] = bestCost + errAt(xStart + k, y);
      back[curRow + k] = bestDir;
    }
  }

  let bestK = 0;
  let minFinal = dp[(h - 1) * band];
  for (let k = 1; k < band; k++) {
    const c = dp[(h - 1) * band + k];
    if (c < minFinal) {
      minFinal = c;
      bestK = k;
    }
  }

  const cut = new Int32Array(h);
  let k = bestK;
  for (let y = h - 1; y >= 0; y--) {
    cut[y] = xStart + k;
    k += back[y * band + k];
  }
  return cut;
}

function findMinErrorHorizontalCut(
  rawRgb: Float32Array,
  shiftedRgb: Float32Array,
  w: number,
  yStart: number,
  band: number
): Int32Array {
  const dp = new Float32Array(w * band);
  const back = new Int8Array(w * band);

  const errAt = (x: number, y: number): number => {
    const i3 = (y * w + x) * 3;
    const dr = rawRgb[i3] - shiftedRgb[i3];
    const dg = rawRgb[i3 + 1] - shiftedRgb[i3 + 1];
    const db = rawRgb[i3 + 2] - shiftedRgb[i3 + 2];
    return dr * dr + dg * dg + db * db;
  };

  for (let k = 0; k < band; k++) {
    dp[k] = errAt(0, yStart + k);
  }

  for (let x = 1; x < w; x++) {
    const prevCol = (x - 1) * band;
    const curCol = x * band;
    for (let k = 0; k < band; k++) {
      let bestCost = dp[prevCol + k];
      let bestDir = 0;
      if (k > 0 && dp[prevCol + k - 1] < bestCost) {
        bestCost = dp[prevCol + k - 1];
        bestDir = -1;
      }
      if (k + 1 < band && dp[prevCol + k + 1] < bestCost) {
        bestCost = dp[prevCol + k + 1];
        bestDir = 1;
      }
      dp[curCol + k] = bestCost + errAt(x, yStart + k);
      back[curCol + k] = bestDir;
    }
  }

  let bestK = 0;
  let minFinal = dp[(w - 1) * band];
  for (let k = 1; k < band; k++) {
    const c = dp[(w - 1) * band + k];
    if (c < minFinal) {
      minFinal = c;
      bestK = k;
    }
  }

  const cut = new Int32Array(w);
  let k = bestK;
  for (let x = w - 1; x >= 0; x--) {
    cut[x] = yStart + k;
    k += back[x * band + k];
  }
  return cut;
}

/**
 * Stage 1: Seamless Tiling + Delighting + Color Grading
 */
export function runPreprocessStage(
  sourceRgba: Uint8ClampedArray,
  w: number,
  h: number,
  params: PreprocessParams
): PreprocessStageResult {
  const count = w * h;
  const rawRgb = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const idx4 = i * 4;
    const idx3 = i * 3;
    rawRgb[idx3] = sourceRgba[idx4] / 255;
    rawRgb[idx3 + 1] = sourceRgba[idx4 + 1] / 255;
    rawRgb[idx3 + 2] = sourceRgba[idx4 + 2] / 255;
  }

  // Step 1a: Pre-Normal Orientation (90° snaps + free-angle toroidal rotation), Cylindrical Unwrap & Helical Shear
  const rawDeg = (params.rotation90 ?? 0) + (params.rotationAngle ?? 0);
  const totalDeg = ((rawDeg % 360) + 360) % 360;
  const isOrtho0 = Math.abs(totalDeg) < 0.001 || Math.abs(totalDeg - 360) < 0.001;
  const isOrtho90 = Math.abs(totalDeg - 90) < 0.001;
  const isOrtho180 = Math.abs(totalDeg - 180) < 0.001;
  const isOrtho270 = Math.abs(totalDeg - 270) < 0.001;
  const isArbitraryRot = !(isOrtho0 || isOrtho90 || isOrtho180 || isOrtho270);
  const rotRad = (totalDeg * Math.PI) / 180;
  const cosA = Math.cos(rotRad);
  const sinA = Math.sin(rotRad);

  const flipX = Boolean(params.flipX);
  const flipY = Boolean(params.flipY);
  const unwrap = clamp01(params.cylindricalUnwrap ?? 0);
  const shear = params.helicalShear ?? 0;
  const needsGeoRemap =
    !isOrtho0 || flipX || flipY || unwrap > 0.001 || Math.abs(shear) > 0.001;

  let orientedRgb = rawRgb;
  if (needsGeoRemap) {
    orientedRgb = new Float32Array(count * 3);
    const maxAngle = Math.PI * 0.44;
    const sinMax = Math.sin(maxAngle);

    for (let y = 0; y < h; y++) {
      const v0 = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        let su = (x + 0.5) / w;
        if (unwrap > 0.001) {
          const uProj = 0.5 + 0.5 * (Math.sin((su - 0.5) * 2 * maxAngle) / sinMax);
          su = lerp(su, uProj, unwrap);
        }
        let sv = v0;
        if (Math.abs(shear) > 0.001) {
          sv = ((sv + su * shear) % 1 + 1) % 1;
        }
        if (flipX) su = 1 - su;
        if (flipY) sv = 1 - sv;

        let rx = su;
        let ry = sv;
        if (isOrtho90) {
          rx = sv;
          ry = 1 - su;
        } else if (isOrtho180) {
          rx = 1 - su;
          ry = 1 - sv;
        } else if (isOrtho270) {
          rx = 1 - sv;
          ry = su;
        } else if (isArbitraryRot) {
          const dx = su - 0.5;
          const dy = sv - 0.5;
          rx = (((dx * cosA + dy * sinA + 0.5) % 1) + 1) % 1;
          ry = (((-dx * sinA + dy * cosA + 0.5) % 1) + 1) % 1;
        }

        let x0: number;
        let y0: number;
        let x1: number;
        let y1: number;
        let tx: number;
        let ty: number;

        if (isArbitraryRot) {
          const fx = rx * w - 0.5;
          const fy = ry * h - 0.5;
          const fxFloor = Math.floor(fx);
          const fyFloor = Math.floor(fy);
          tx = fx - fxFloor;
          ty = fy - fyFloor;
          x0 = wrapIndex(fxFloor, w);
          y0 = wrapIndex(fyFloor, h);
          x1 = wrapIndex(fxFloor + 1, w);
          y1 = wrapIndex(fyFloor + 1, h);
        } else {
          const fx = Math.max(0, Math.min(w - 1, rx * w - 0.5));
          const fy = Math.max(0, Math.min(h - 1, ry * h - 0.5));
          x0 = Math.floor(fx);
          y0 = Math.floor(fy);
          x1 = Math.min(w - 1, x0 + 1);
          y1 = Math.min(h - 1, y0 + 1);
          tx = fx - x0;
          ty = fy - y0;
        }

        const i00 = (y0 * w + x0) * 3;
        const i10 = (y0 * w + x1) * 3;
        const i01 = (y1 * w + x0) * 3;
        const i11 = (y1 * w + x1) * 3;
        const dst = (y * w + x) * 3;

        for (let c = 0; c < 3; c++) {
          const top = lerp(rawRgb[i00 + c], rawRgb[i10 + c], tx);
          const bot = lerp(rawRgb[i01 + c], rawRgb[i11 + c], tx);
          orientedRgb[dst + c] = lerp(top, bot, ty);
        }
      }
    }

    // 1D Cross-Axis Cylindrical Delighting (removes side curvature shading)
    if (unwrap > 0.001) {
      const colLum = new Float32Array(w);
      let globalMean = 0;
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let y = 0; y < h; y++) {
          const i3 = (y * w + x) * 3;
          sum +=
            0.2126 * orientedRgb[i3] +
            0.7152 * orientedRgb[i3 + 1] +
            0.0722 * orientedRgb[i3 + 2];
        }
        colLum[x] = sum / Math.max(1, h);
        globalMean += colLum[x];
      }
      globalMean /= Math.max(1, w);
      const str = unwrap * 0.75;
      for (let x = 0; x < w; x++) {
        const corr = Math.max(0.45, Math.min(2.2, globalMean / Math.max(0.08, colLum[x])));
        const factor = lerp(1, corr, str);
        for (let y = 0; y < h; y++) {
          const i3 = (y * w + x) * 3;
          orientedRgb[i3] = clamp01(orientedRgb[i3] * factor);
          orientedRgb[i3 + 1] = clamp01(orientedRgb[i3 + 1] * factor);
          orientedRgb[i3 + 2] = clamp01(orientedRgb[i3 + 2] * factor);
        }
      }
    }
  }

  let tiledRgb = orientedRgb;
  const sAxis = params.seamlessAxis ?? 'xy';

  if (params.seamlessEnabled) {
    tiledRgb = new Float32Array(count * 3);
    if (params.seamlessMode === 'mirror') {
      const mirrorX = sAxis !== 'y';
      const mirrorY = sAxis !== 'x';
      for (let y = 0; y < h; y++) {
        const syNorm = mirrorY ? (y / h) * 2 : y / Math.max(1, h - 1);
        const sy = !mirrorY
          ? y
          : syNorm <= 1
            ? Math.min(h - 1, Math.round(syNorm * (h - 1)))
            : Math.min(h - 1, Math.round((2 - syNorm) * (h - 1)));
        for (let x = 0; x < w; x++) {
          const sxNorm = mirrorX ? (x / w) * 2 : x / Math.max(1, w - 1);
          const sx = !mirrorX
            ? x
            : sxNorm <= 1
              ? Math.min(w - 1, Math.round(sxNorm * (w - 1)))
              : Math.min(w - 1, Math.round((2 - sxNorm) * (w - 1)));
          const srcIdx = (sy * w + sx) * 3;
          const dstIdx = (y * w + x) * 3;
          tiledRgb[dstIdx] = orientedRgb[srcIdx];
          tiledRgb[dstIdx + 1] = orientedRgb[srcIdx + 1];
          tiledRgb[dstIdx + 2] = orientedRgb[srcIdx + 2];
        }
      }
    } else if (params.seamlessMode === 'quilting' && w >= 16 && h >= 16) {
      // Minimum-Error Seam Cut (Image Quilting / DP) over directional toroidal half-shift
      const tileX = sAxis !== 'y';
      const tileY = sAxis !== 'x';
      const halfW = tileX ? Math.floor(w / 2) : 0;
      const halfH = tileY ? Math.floor(h / 2) : 0;
      const shiftedRgb = new Float32Array(count * 3);
      for (let y = 0; y < h; y++) {
        const sy = (y + halfH) % h;
        for (let x = 0; x < w; x++) {
          const sx = (x + halfW) % w;
          const dstIdx = (y * w + x) * 3;
          const srcIdx = (sy * w + sx) * 3;
          shiftedRgb[dstIdx] = orientedRgb[srcIdx];
          shiftedRgb[dstIdx + 1] = orientedRgb[srcIdx + 1];
          shiftedRgb[dstIdx + 2] = orientedRgb[srcIdx + 2];
        }
      }

      const minDim = Math.min(w, h);
      const margin = Math.max(2, Math.round(minDim * 0.04));
      const maxBandW = Math.max(4, Math.floor(w / 2) - margin - 1);
      const maxBandH = Math.max(4, Math.floor(h / 2) - margin - 1);
      const targetBand = Math.max(6, Math.round(minDim * clamp01(params.seamlessBlend)));
      const bandW = Math.min(targetBand, maxBandW);
      const bandH = Math.min(targetBand, maxBandH);

      const leftCut = tileX
        ? findMinErrorVerticalCut(orientedRgb, shiftedRgb, w, h, margin, bandW)
        : null;
      const rightCut = tileX
        ? findMinErrorVerticalCut(orientedRgb, shiftedRgb, w, h, w - margin - bandW, bandW)
        : null;
      const topCut = tileY
        ? findMinErrorHorizontalCut(orientedRgb, shiftedRgb, w, margin, bandH)
        : null;
      const bottomCut = tileY
        ? findMinErrorHorizontalCut(orientedRgb, shiftedRgb, w, h - margin - bandH, bandH)
        : null;

      const mask = new Float32Array(count);
      for (let y = 0; y < h; y++) {
        const lc = leftCut ? leftCut[y] : 0;
        const rc = rightCut ? rightCut[y] : w - 1;
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const tc = topCut ? topCut[x] : 0;
          const bc = bottomCut ? bottomCut[x] : h - 1;
          mask[row + x] = x >= lc && x <= rc && y >= tc && y <= bc ? 1 : 0;
        }
      }

      const featherR = Math.max(1, Math.min(margin - 1, Math.round(minDim / 180)));
      const feathered = toroidalBoxBlur(mask, w, h, featherR, 1);

      for (let y = 0; y < h; y++) {
        const isEdgeY = tileY && (y === 0 || y === h - 1);
        for (let x = 0; x < w; x++) {
          const isEdgeX = tileX && (x === 0 || x === w - 1);
          const i = y * w + x;
          const i3 = i * 3;
          const alpha = isEdgeY || isEdgeX ? 0 : feathered[i];
          tiledRgb[i3] = lerp(shiftedRgb[i3], orientedRgb[i3], alpha);
          tiledRgb[i3 + 1] = lerp(shiftedRgb[i3 + 1], orientedRgb[i3 + 1], alpha);
          tiledRgb[i3 + 2] = lerp(shiftedRgb[i3 + 2], orientedRgb[i3 + 2], alpha);
        }
      }
    } else {
      // Toroidal Crossfade: directional shift & blend
      const tileX = sAxis !== 'y';
      const tileY = sAxis !== 'x';
      const blendWidth = Math.max(0.05, Math.min(0.48, params.seamlessBlend));
      const halfW = tileX ? Math.floor(w / 2) : 0;
      const halfH = tileY ? Math.floor(h / 2) : 0;

      const maskX = new Float32Array(w);
      const maskY = new Float32Array(h);

      for (let x = 0; x < w; x++) {
        if (!tileX) {
          maskX[x] = 1;
        } else {
          const u = x / Math.max(1, w - 1);
          const distFromEdge = Math.min(u, 1 - u);
          maskX[x] = smoothstep(0, blendWidth, distFromEdge);
        }
      }
      for (let y = 0; y < h; y++) {
        if (!tileY) {
          maskY[y] = 1;
        } else {
          const v = y / Math.max(1, h - 1);
          const distFromEdge = Math.min(v, 1 - v);
          maskY[y] = smoothstep(0, blendWidth, distFromEdge);
        }
      }

      for (let y = 0; y < h; y++) {
        const my = maskY[y];
        const shiftY = (y + halfH) % h;
        for (let x = 0; x < w; x++) {
          const wOrig = maskX[x] * my;
          const shiftX = (x + halfW) % w;
          const origIdx = (y * w + x) * 3;
          const shiftIdx = (shiftY * w + shiftX) * 3;
          tiledRgb[origIdx] = lerp(orientedRgb[shiftIdx], orientedRgb[origIdx], wOrig);
          tiledRgb[origIdx + 1] = lerp(orientedRgb[shiftIdx + 1], orientedRgb[origIdx + 1], wOrig);
          tiledRgb[origIdx + 2] = lerp(orientedRgb[shiftIdx + 2], orientedRgb[origIdx + 2], wOrig);
        }
      }
    }
  }

  // Delighting: equalize low-frequency illumination variance
  if (params.delightStrength > 0.001) {
    const lumForDelight = new Float32Array(count);
    let meanLum = 0;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const l =
        0.2126 * tiledRgb[i3] + 0.7152 * tiledRgb[i3 + 1] + 0.0722 * tiledRgb[i3 + 2];
      lumForDelight[i] = l;
      meanLum += l;
    }
    meanLum /= Math.max(1, count);

    const scaledRadius = Math.max(
      4,
      Math.round((params.delightRadius * Math.min(w, h)) / 512)
    );
    const localLum = toroidalBoxBlur(lumForDelight, w, h, scaledRadius, 2);
    const strength = clamp01(params.delightStrength);

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const safeLocal = Math.max(0.05, localLum[i]);
      const correction = Math.max(0.35, Math.min(2.5, meanLum / safeLocal));
      const factor = lerp(1, correction, strength);
      tiledRgb[i3] = clamp01(tiledRgb[i3] * factor);
      tiledRgb[i3 + 1] = clamp01(tiledRgb[i3 + 1] * factor);
      tiledRgb[i3 + 2] = clamp01(tiledRgb[i3 + 2] * factor);
    }
  }

  // Color grading: Hue, Saturation, Brightness, Contrast, Tint
  const hueShift = params.hue / 360;
  const satMult = 1 + params.saturation;
  const contrastFactor = 1 + params.contrast;
  const brightnessOffset = params.brightness;
  const [tintR, tintG, tintB] = hexToRgb01(params.tintColor);
  const tintStrength = clamp01(params.tintStrength);

  const outRgb = new Float32Array(count * 3);
  const lumOut = new Float32Array(count);
  const satOut = new Float32Array(count);

  const needHsl = Math.abs(hueShift) > 0.001 || Math.abs(params.saturation) > 0.001;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    let r = tiledRgb[i3];
    let g = tiledRgb[i3 + 1];
    let b = tiledRgb[i3 + 2];

    if (needHsl) {
      const [hVal, sVal, lVal] = rgbToHsl(r, g, b);
      let nh = (hVal + hueShift) % 1;
      if (nh < 0) nh += 1;
      const ns = clamp01(sVal * satMult);
      [r, g, b] = hslToRgb(nh, ns, lVal);
    }

    r = clamp01((r - 0.5) * contrastFactor + 0.5 + brightnessOffset);
    g = clamp01((g - 0.5) * contrastFactor + 0.5 + brightnessOffset);
    b = clamp01((b - 0.5) * contrastFactor + 0.5 + brightnessOffset);

    if (tintStrength > 0.001) {
      // Soft multiply + screen hybrid tint
      r = clamp01(lerp(r, r * tintR * 1.35, tintStrength));
      g = clamp01(lerp(g, g * tintG * 1.35, tintStrength));
      b = clamp01(lerp(b, b * tintB * 1.35, tintStrength));
    }

    outRgb[i3] = r;
    outRgb[i3 + 1] = g;
    outRgb[i3 + 2] = b;

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    satOut[i] = maxC > 1e-5 ? (maxC - minC) / maxC : 0;
    lumOut[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  return { width: w, height: h, rgb: outRgb, lum: lumOut, sat: satOut };
}

function packGrayRgba(field: Float32Array, count: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    const v = Math.round(clamp01(field[i]) * 255);
    const i4 = i * 4;
    out[i4] = v;
    out[i4 + 1] = v;
    out[i4 + 2] = v;
    out[i4 + 3] = 255;
  }
  return out;
}

/**
 * Stage 2: Height + Multi-scale Normal + 2D HBAO + Curvature + Directional Scratches
 */
export function runGeometryStage(
  pre: PreprocessStageResult,
  heightParams: HeightParams,
  normalParams: NormalParams,
  aoParams: AoParams,
  microDetailStrength: number,
  microDetailScale: number,
  scratchAmount = 0,
  scratchAngle = 15,
  scratchScale = 18,
  aiDepth: AiDepthInput | null = null
): GeometryStageResult {
  const w = pre.width;
  const h = pre.height;
  const count = w * h;
  const rawHeight = new Float32Array(count);

  // Extract height source channel
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    let v = 0;
    switch (heightParams.source) {
      case 'red':
        v = pre.rgb[i3];
        break;
      case 'green':
        v = pre.rgb[i3 + 1];
        break;
      case 'blue':
        v = pre.rgb[i3 + 2];
        break;
      case 'saturation':
        v = pre.sat[i];
        break;
      case 'luminance':
      default:
        v = pre.lum[i];
        break;
    }
    if (heightParams.invert) {
      v = 1 - v;
    }
    rawHeight[i] = v;
  }

  // Optional smoothing + detail balance (high-frequency vs macro)
  const scaledBlur = Math.max(0, Math.round((heightParams.blur * Math.min(w, h)) / 512));
  const smoothedBase =
    scaledBlur > 0 ? toroidalBoxBlur(rawHeight, w, h, scaledBlur, 2) : rawHeight;
  const broadBase = toroidalBoxBlur(
    rawHeight,
    w,
    h,
    Math.max(4, Math.round(Math.min(w, h) / 36)),
    2
  );

  const heightField = new Float32Array(count);
  const detailBalance = clamp01(heightParams.detailBalance);
  const useAiDepth = Boolean(aiDepth && heightParams.aiDepthBlend > 0.001);
  const aiResampled =
    useAiDepth && aiDepth
      ? resampleFloatField(aiDepth.data, aiDepth.width, aiDepth.height, w, h)
      : null;
  const aiFlatness = clamp01(heightParams.aiFlatness ?? 0);
  const aiBroad =
    aiResampled && aiFlatness > 0.001
      ? toroidalBoxBlur(aiResampled, w, h, Math.max(4, Math.round(Math.min(w, h) / 10)), 2)
      : null;

  for (let i = 0; i < count; i++) {
    const fineDetail = smoothedBase[i] - broadBase[i];
    let balanced = lerp(broadBase[i], smoothedBase[i] + fineDetail * 0.45, detailBalance);
    if (aiResampled) {
      let aiVal = aiResampled[i];
      if (aiBroad) {
        const leveled = clamp01(0.5 + (aiVal - aiBroad[i]) * 1.45);
        aiVal = lerp(aiVal, leveled, aiFlatness);
      }
      if (heightParams.invert) {
        aiVal = 1 - aiVal;
      }
      const aiFused = clamp01(aiVal + fineDetail * heightParams.aiDetailPreserve);
      balanced = lerp(balanced, aiFused, heightParams.aiDepthBlend);
    }
    const shaped = clamp01(
      (balanced - 0.5) * heightParams.contrast + 0.5 + heightParams.brightness
    );
    heightField[i] = shaped;
  }

  // Multi-scale Normal Map (fine + medium + large + fBm micro grain + directional scratches)
  const medR = Math.max(2, Math.round(Math.min(w, h) / 180));
  const largeR = Math.max(5, Math.round(Math.min(w, h) / 64));
  const medHeight = toroidalBoxBlur(heightField, w, h, medR, 2);
  const largeHeight = toroidalBoxBlur(heightField, w, h, largeR, 2);

  const microNoise =
    microDetailStrength > 0.001
      ? toroidalFbm(w, h, Math.max(4, Math.round(microDetailScale)), 2, 901)
      : null;

  const scratchField =
    scratchAmount > 0.001
      ? toroidalAnisotropicNoise(w, h, scratchScale, scratchAngle, 3001)
      : null;

  const normalX = new Float32Array(count);
  const normalY = new Float32Array(count);
  const normalZ = new Float32Array(count);
  const normalRgba = new Uint8ClampedArray(count * 4);

  const wFine = normalParams.detailSharpness;
  const wMed = normalParams.mediumWeight;
  const wLarge = normalParams.largeWeight;
  const weightSum = Math.max(0.001, wFine + wMed + wLarge);
  const strength = normalParams.strength;
  const ySign = normalParams.format === 'directx' ? -1 : 1;
  const xSign = normalParams.invertX ? -1 : 1;

  for (let y = 0; y < h; y++) {
    const ym1 = wrapIndex(y - 1, h);
    const yp1 = wrapIndex(y + 1, h);

    for (let x = 0; x < w; x++) {
      const xm1 = wrapIndex(x - 1, w);
      const xp1 = wrapIndex(x + 1, w);

      const idx = y * w + x;

      // Sample combined height at 3x3 Sobel neighborhood
      const sampleAt = (sx: number, sy: number): number => {
        const sIdx = sy * w + sx;
        let val =
          (heightField[sIdx] * wFine +
            medHeight[sIdx] * wMed +
            largeHeight[sIdx] * wLarge) /
          weightSum;
        if (microNoise) {
          val += (microNoise[sIdx] - 0.5) * microDetailStrength * 0.14;
        }
        if (scratchField) {
          const groove = clamp01((0.46 - scratchField[sIdx]) * 3.2);
          val -= groove * scratchAmount * 0.16;
        }
        return val;
      };

      const tl = sampleAt(xm1, ym1);
      const tc = sampleAt(x, ym1);
      const tr = sampleAt(xp1, ym1);
      const ml = sampleAt(xm1, y);
      const mr = sampleAt(xp1, y);
      const bl = sampleAt(xm1, yp1);
      const bc = sampleAt(x, yp1);
      const br = sampleAt(xp1, yp1);

      const dX = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * 0.25;
      const dY = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * 0.25;

      let nx = -dX * strength * xSign;
      let ny = dY * strength * ySign;
      let nz = 1.0;

      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      normalX[idx] = nx;
      normalY[idx] = ny;
      normalZ[idx] = nz;

      const i4 = idx * 4;
      normalRgba[i4] = Math.round(clamp01(nx * 0.5 + 0.5) * 255);
      normalRgba[i4 + 1] = Math.round(clamp01(ny * 0.5 + 0.5) * 255);
      normalRgba[i4 + 2] = Math.round(clamp01(nz * 0.5 + 0.5) * 255);
      normalRgba[i4 + 3] = 255;
    }
  }

  // 2D Horizon-Based Ambient Occlusion (8 directions x 6 steps)
  const aoField = new Float32Array(count);
  const aoR = Math.max(3, Math.round((aoParams.radius * Math.min(w, h)) / 256));
  const numDirs = 8;
  const numSteps = 6;
  const aoElevationScale = Math.max(4.0, aoR * 1.4);

  const rayOffX = new Int32Array(numDirs * numSteps);
  const rayOffY = new Int32Array(numDirs * numSteps);
  const rayInvDist = new Float32Array(numDirs * numSteps);

  for (let d = 0; d < numDirs; d++) {
    const angle = (d * Math.PI * 2) / numDirs;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    for (let s = 0; s < numSteps; s++) {
      const dist = Math.max(1, Math.round(((s + 1) / numSteps) * aoR));
      const ox = Math.round(cosA * dist);
      const oy = Math.round(sinA * dist);
      const k = d * numSteps + s;
      rayOffX[k] = ox;
      rayOffY[k] = oy;
      rayInvDist[k] = 1 / Math.max(1, Math.hypot(ox, oy));
    }
  }

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const idx = row + x;
      const h0 = heightField[idx];
      let occSum = 0;

      for (let d = 0; d < numDirs; d++) {
        let maxSlope = 0;
        const base = d * numSteps;
        for (let s = 0; s < numSteps; s++) {
          const sx = wrapIndex(x + rayOffX[base + s], w);
          const sy = wrapIndex(y + rayOffY[base + s], h);
          const dh = (heightField[sy * w + sx] - h0) * aoElevationScale;
          if (dh > 0) {
            const slope = dh * rayInvDist[base + s];
            if (slope > maxSlope) maxSlope = slope;
          }
        }
        occSum += maxSlope / Math.sqrt(1 + maxSlope * maxSlope);
      }

      const meanOcc = (occSum / numDirs) * aoParams.intensity * 1.15;
      let ao = clamp01(1 - meanOcc);
      ao = clamp01(Math.pow(ao, aoParams.contrast));
      aoField[idx] = ao;
    }
  }

  // Curvature: convex ridges (>0.5) vs concave crevices (<0.5)
  const curvRadius = Math.max(2, Math.round(Math.min(w, h) / 140));
  const curvBlur = toroidalBoxBlur(heightField, w, h, curvRadius, 2);
  const curvatureField = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const diff = (heightField[i] - curvBlur[i]) * 4.5;
    curvatureField[i] = clamp01(0.5 + diff);
  }

  const height16 = new Uint16Array(count);
  for (let i = 0; i < count; i++) {
    height16[i] = Math.round(clamp01(heightField[i]) * 65535);
  }

  return {
    heightField,
    height16,
    normalX,
    normalY,
    normalZ,
    normalRgba,
    heightRgba: packGrayRgba(heightField, count),
    aoField,
    aoRgba: packGrayRgba(aoField, count),
    curvatureField,
    curvatureRgba: packGrayRgba(curvatureField, count),
    scratchField,
  };
}

function sampleMeshBakeAt(
  bake: MeshBakeInput,
  u: number,
  v: number
): [number, number, number] {
  const bw = bake.width;
  const bh = bake.height;
  const fx = clamp01(u) * (bw - 1);
  const fy = clamp01(v) * (bh - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(bw - 1, x0 + 1);
  const y1 = Math.min(bh - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = (y0 * bw + x0) * 4;
  const i10 = (y0 * bw + x1) * 4;
  const i01 = (y1 * bw + x0) * 4;
  const i11 = (y1 * bw + x1) * 4;
  const d = bake.data;

  const r = lerp(lerp(d[i00], d[i10], tx), lerp(d[i01], d[i11], tx), ty) / 255;
  const g = lerp(lerp(d[i00 + 1], d[i10 + 1], tx), lerp(d[i01 + 1], d[i11 + 1], tx), ty) / 255;
  const b = lerp(lerp(d[i00 + 2], d[i10 + 2], tx), lerp(d[i01 + 2], d[i11 + 2], tx), ty) / 255;
  return [r, g, b];
}

/**
 * Stage 3: Roughness + Smart Metallic + Smart Weathering Layers + ORM Packing
 */
export function runSurfaceStage(
  pre: PreprocessStageResult,
  geo: GeometryStageResult,
  params: MaterialParams,
  sourceRgba?: Uint8ClampedArray,
  meshBake: MeshBakeInput | null = null
): Omit<GeneratedMaps, 'source'> {
  const w = pre.width;
  const h = pre.height;
  const count = w * h;

  const { roughness: rP, metallic: mP, emissive: eP, smart: sP, ao: aoP } = params;

  const localVarBlur = toroidalBoxBlur(
    geo.heightField,
    w,
    h,
    Math.max(1, Math.round(Math.min(w, h) / 170)),
    1
  );

  const mossNoise =
    sP.mossAmount > 0.001
      ? toroidalDomainWarpedFbm(
          w,
          h,
          Math.max(3, Math.round(sP.microDetailScale * 0.28)),
          3,
          0.35,
          404
        )
      : null;

  const puddleNoise =
    sP.wetnessAmount > 0.001 ? toroidalDomainWarpedFbm(w, h, 4, 3, 0.35, 811) : null;

  const microGrain =
    sP.microDetailStrength > 0.001
      ? toroidalFbm(w, h, Math.max(4, Math.round(sP.microDetailScale)), 2, 777)
      : null;

  const [wearR, wearG, wearB] = hexToRgb01(sP.edgeWearColor);
  const [dirtR, dirtG, dirtB] = hexToRgb01(sP.cavityDirtColor);
  const [mossR, mossG, mossB] = hexToRgb01(sP.mossColor);
  const [eTargetR, eTargetG, eTargetB] = hexToRgb01(eP.targetColor);
  const [eTintR, eTintG, eTintB] = hexToRgb01(eP.tintColor);

  const albedo = new Uint8ClampedArray(count * 4);
  const roughness = new Uint8ClampedArray(count * 4);
  const metallic = new Uint8ClampedArray(count * 4);
  const orm = new Uint8ClampedArray(count * 4);
  const emissive = new Uint8ClampedArray(count * 4);
  const normalOut =
    sP.wetnessAmount > 0.001 ? new Uint8ClampedArray(geo.normalRgba) : geo.normalRgba;

  const rMin = Math.min(rP.baseMin, rP.baseMax);
  const rMax = Math.max(rP.baseMin, rP.baseMax);
  const preserveSourceAlpha = Boolean(sourceRgba && !params.preprocess.seamlessEnabled);
  const useMeshGeo = Boolean(sP.useMeshGeometry && meshBake);
  const meshCurvW = clamp01(sP.meshCurvatureWeight ?? 0.7);
  const meshUpW = clamp01(sP.meshUpMossWeight ?? 0.75);
  const meshBaseW = clamp01(sP.meshBaseDirtWeight ?? 0.65);
  let hasAlpha = false;

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const i4 = i * 4;

    let albR = pre.rgb[i3];
    let albG = pre.rgb[i3 + 1];
    let albB = pre.rgb[i3 + 2];

    const hVal = geo.heightField[i];
    const aoVal = geo.aoField[i];
    const curvVal = geo.curvatureField[i];

    let meshCurv = 0.5;
    let meshUp = 1.0;
    let meshHeight = 0.5;
    if (useMeshGeo && meshBake) {
      const px = i % w;
      const py = Math.floor(i / w);
      [meshCurv, meshUp, meshHeight] = sampleMeshBakeAt(
        meshBake,
        (px + 0.5) / w,
        (py + 0.5) / h
      );
    }

    // 1. Roughness calculation
    const localVar = Math.abs(hVal - localVarBlur[i]) * 3.5 * rP.varianceBoost;
    let roughBase = lerp(hVal, 1 - pre.lum[i], 0.35) + localVar;
    if (rP.invert) {
      roughBase = 1 - roughBase;
    }
    roughBase = clamp01((roughBase - 0.5) * rP.contrast + 0.5);
    let rough = lerp(rMin, rMax, roughBase);
    rough = clamp01(rough + (1 - aoVal) * rP.cavityRoughness * 0.55);
    if (microGrain) {
      rough = clamp01(rough + (microGrain[i] - 0.5) * sP.microDetailStrength * 0.18);
    }

    // 2. Smart Metallic calculation
    let metal = 0;
    if (mP.mode === 'uniform') {
      metal = mP.baseValue;
    } else if (mP.mode === 'luminance') {
      let mask = smoothstep(
        mP.threshold - mP.softness,
        mP.threshold + mP.softness,
        pre.lum[i]
      );
      if (mP.invert) mask = 1 - mask;
      metal = mask * mP.baseValue;
    } else {
      // 'chroma_split': separates low-saturation bare metal from colorful rust/paint
      const sat = pre.sat[i];
      const rustFactor = smoothstep(
        Math.max(0.02, 0.55 - mP.rustDesaturation * 0.48) - mP.softness * 0.5,
        Math.max(0.06, 0.65 - mP.rustDesaturation * 0.45) + mP.softness * 0.5,
        sat
      );
      const lumMask = smoothstep(
        mP.threshold - mP.softness,
        mP.threshold + mP.softness,
        pre.lum[i] * 0.8 + hVal * 0.2
      );
      let mask = (1 - rustFactor) * (0.35 + 0.65 * lumMask);
      if (mP.invert) mask = 1 - mask;
      metal = clamp01(mask * mP.baseValue);
    }

    // 3. Smart Layer: Edge Wear
    if (sP.edgeWearAmount > 0.001) {
      const effectiveCurv = useMeshGeo ? lerp(curvVal, meshCurv, meshCurvW) : curvVal;
      const wear = clamp01((effectiveCurv - 0.53) * 4.5 * sP.edgeWearAmount);
      if (wear > 0.001) {
        albR = lerp(albR, wearR, wear * 0.85);
        albG = lerp(albG, wearG, wear * 0.85);
        albB = lerp(albB, wearB, wear * 0.85);
        metal = lerp(metal, sP.edgeWearMetallic, wear);
        rough = lerp(rough, sP.edgeWearRoughness, wear);
      }
    }

    // 4. Smart Layer: Cavity Dirt
    if (sP.cavityDirtAmount > 0.001) {
      const baseDirt = useMeshGeo ? (1 - meshHeight) * meshBaseW * 1.15 : 0;
      const dirt = clamp01(((1 - aoVal) * 1.55 + baseDirt) * sP.cavityDirtAmount);
      if (dirt > 0.001) {
        albR = lerp(albR, dirtR, dirt * 0.88);
        albG = lerp(albG, dirtG, dirt * 0.88);
        albB = lerp(albB, dirtB, dirt * 0.88);
        rough = lerp(rough, sP.cavityDirtRoughness, dirt);
        metal = metal * (1 - dirt * 0.9);
      }
    }

    // 5. Smart Layer: Organic Moss / Weathering
    if (sP.mossAmount > 0.001 && mossNoise) {
      const creviceFactor = lerp(1 - hVal, 1 - aoVal, 0.55);
      const biasFactor = lerp(0.5, creviceFactor, sP.mossHeightBias);
      let mossMask = clamp01(
        (mossNoise[i] * 0.65 + biasFactor * 0.65 - (1 - sP.mossAmount) * 0.85) * 2.4
      );
      if (useMeshGeo) {
        mossMask *= lerp(1, meshUp, meshUpW);
      }
      if (mossMask > 0.001) {
        albR = lerp(albR, mossR, mossMask * 0.9);
        albG = lerp(albG, mossG, mossMask * 0.9);
        albB = lerp(albB, mossB, mossMask * 0.9);
        rough = lerp(rough, 0.92, mossMask);
        metal = metal * (1 - mossMask);
      }
    }

    // 5b. Smart Layer: Directional Scratches surface polish/micro-roughness
    if (sP.scratchAmount > 0.001 && geo.scratchField) {
      const groove = clamp01((0.46 - geo.scratchField[i]) * 3.2);
      const ridge = clamp01((geo.scratchField[i] - 0.56) * 2.5);
      const scratchMask = Math.max(groove, ridge * 0.5) * sP.scratchAmount;
      if (scratchMask > 0.001) {
        rough = clamp01(lerp(rough, 0.22 + groove * 0.45, scratchMask * 0.7));
        albR = clamp01(lerp(albR, albR * 1.15 + 0.04, ridge * sP.scratchAmount * 0.5));
        albG = clamp01(lerp(albG, albG * 1.15 + 0.04, ridge * sP.scratchAmount * 0.5));
        albB = clamp01(lerp(albB, albB * 1.15 + 0.04, ridge * sP.scratchAmount * 0.5));
      }
    }

    // 6. Optional AO bake into Albedo
    if (aoP.albedoBake > 0.001) {
      const aoFactor = lerp(1, aoVal, aoP.albedoBake);
      albR *= aoFactor;
      albG *= aoFactor;
      albB *= aoFactor;
    }

    // 7. Smart Layer: Wetness & Puddles (applied after AO bake so puddles reflect cleanly)
    if (sP.wetnessAmount > 0.001 && puddleNoise) {
      const basePoolBoost = useMeshGeo ? (1 - meshHeight) * meshBaseW * 0.45 : 0;
      const poolScore = (1 - hVal) * 0.65 + puddleNoise[i] * 0.45 + basePoolBoost;
      const waterThresh = 1.05 - sP.wetnessLevel * 0.75;
      const waterMask =
        smoothstep(waterThresh - 0.08, waterThresh + 0.08, poolScore) * sP.wetnessAmount;
      const dampMask =
        smoothstep(waterThresh - 0.22, waterThresh + 0.02, poolScore) * sP.wetnessAmount;

      if (dampMask > 0.001 || waterMask > 0.001) {
        const darkFactor = lerp(
          1,
          1 - 0.45 * sP.wetnessPorosity,
          clamp01(dampMask * 0.85 + waterMask * 0.35)
        );
        albR *= darkFactor;
        albG *= darkFactor;
        albB *= darkFactor;

        rough = lerp(rough, rough * 0.55, dampMask * 0.65);
        rough = lerp(rough, 0.04, waterMask);

        if (waterMask > 0.001) {
          normalOut[i4] = Math.round(lerp(normalOut[i4], 128, waterMask));
          normalOut[i4 + 1] = Math.round(lerp(normalOut[i4 + 1], 128, waterMask));
          normalOut[i4 + 2] = Math.round(lerp(normalOut[i4 + 2], 255, waterMask));
        }
      }
    }

    const rByte = Math.round(clamp01(rough) * 255);
    const mByte = Math.round(clamp01(metal) * 255);
    const aoByte = Math.round(clamp01(aoVal) * 255);

    const alphaByte = preserveSourceAlpha && sourceRgba ? sourceRgba[i4 + 3] : 255;
    if (alphaByte < 250) hasAlpha = true;

    albedo[i4] = Math.round(clamp01(albR) * 255);
    albedo[i4 + 1] = Math.round(clamp01(albG) * 255);
    albedo[i4 + 2] = Math.round(clamp01(albB) * 255);
    albedo[i4 + 3] = alphaByte;

    roughness[i4] = rByte;
    roughness[i4 + 1] = rByte;
    roughness[i4 + 2] = rByte;
    roughness[i4 + 3] = 255;

    metallic[i4] = mByte;
    metallic[i4 + 1] = mByte;
    metallic[i4 + 2] = mByte;
    metallic[i4 + 3] = 255;

    // ORM: R = AO, G = Roughness, B = Metallic
    orm[i4] = aoByte;
    orm[i4 + 1] = rByte;
    orm[i4 + 2] = mByte;
    orm[i4 + 3] = 255;

    // Smart Emissive extraction
    if (eP.enabled) {
      let eMask = 0;
      if (eP.mode === 'color_key') {
        const dr = pre.rgb[i3] - eTargetR;
        const dg = pre.rgb[i3 + 1] - eTargetG;
        const db = pre.rgb[i3 + 2] - eTargetB;
        const dist = Math.sqrt(dr * dr + dg * dg + db * db) / 1.7320508;
        const edge0 = Math.max(0, eP.colorTolerance - eP.softness);
        const edge1 = Math.max(edge0 + 1e-4, eP.colorTolerance + eP.softness);
        eMask = 1 - smoothstep(edge0, edge1, dist);
      } else {
        const edge0 = eP.threshold - eP.softness;
        const edge1 = Math.max(edge0 + 1e-4, eP.threshold + eP.softness);
        eMask = smoothstep(edge0, edge1, pre.lum[i]);
      }
      const baseER = eP.useSourceColor ? pre.rgb[i3] : eTintR;
      const baseEG = eP.useSourceColor ? pre.rgb[i3 + 1] : eTintG;
      const baseEB = eP.useSourceColor ? pre.rgb[i3 + 2] : eTintB;
      emissive[i4] = Math.round(clamp01(baseER * eMask) * 255);
      emissive[i4 + 1] = Math.round(clamp01(baseEG * eMask) * 255);
      emissive[i4 + 2] = Math.round(clamp01(baseEB * eMask) * 255);
      emissive[i4 + 3] = 255;
    } else {
      emissive[i4] = 0;
      emissive[i4 + 1] = 0;
      emissive[i4 + 2] = 0;
      emissive[i4 + 3] = 255;
    }
  }

  return {
    width: w,
    height: h,
    albedo,
    normal: normalOut,
    heightMap: geo.heightRgba,
    height16: geo.height16,
    roughness,
    metallic,
    ao: geo.aoRgba,
    curvature: geo.curvatureRgba,
    orm,
    emissive,
    hasAlpha,
    hasEmissive: eP.enabled,
  };
}

/**
 * Runs the full 3-stage Smart PBR pipeline, using optional stage-level cache.
 */
export function generatePbrMaps(
  sourceRgba: Uint8ClampedArray,
  width: number,
  height: number,
  params: MaterialParams,
  cache?: PbrPipelineCache,
  aiDepth: AiDepthInput | null = null,
  meshBake: MeshBakeInput | null = null
): GeneratedMaps {
  const preKey = stableKey(params.preprocess);
  const geoKey = stableKey({
    height: params.height,
    normal: params.normal,
    ao: params.ao,
    microStrength: params.smart.microDetailStrength,
    microScale: params.smart.microDetailScale,
    scratchAmount: params.smart.scratchAmount,
    scratchAngle: params.smart.scratchAngle,
    scratchScale: params.smart.scratchScale,
  });

  const sameSource =
    cache &&
    cache.sourceRef === sourceRgba &&
    cache.width === width &&
    cache.height === height;

  const sameAiDepth = cache ? cache.aiDepthRef === (aiDepth?.data ?? null) : false;

  let preResult: PreprocessStageResult;
  let preChanged = true;

  if (sameSource && cache.preprocessKey === preKey && cache.preprocessResult) {
    preResult = cache.preprocessResult;
    preChanged = false;
  } else {
    preResult = runPreprocessStage(sourceRgba, width, height, params.preprocess);
    if (cache) {
      cache.sourceRef = sourceRgba;
      cache.width = width;
      cache.height = height;
      cache.preprocessKey = preKey;
      cache.preprocessResult = preResult;
    }
  }

  let geoResult: GeometryStageResult;
  if (
    !preChanged &&
    sameSource &&
    sameAiDepth &&
    cache.geometryKey === geoKey &&
    cache.geometryResult
  ) {
    geoResult = cache.geometryResult;
  } else {
    geoResult = runGeometryStage(
      preResult,
      params.height,
      params.normal,
      params.ao,
      params.smart.microDetailStrength,
      params.smart.microDetailScale,
      params.smart.scratchAmount,
      params.smart.scratchAngle,
      params.smart.scratchScale,
      aiDepth
    );
    if (cache) {
      cache.aiDepthRef = aiDepth?.data ?? null;
      cache.geometryKey = geoKey;
      cache.geometryResult = geoResult;
    }
  }

  const surfaceResult = runSurfaceStage(preResult, geoResult, params, sourceRgba, meshBake);

  return {
    source: sourceRgba,
    ...surfaceResult,
  };
}

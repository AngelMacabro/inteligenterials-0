import { describe, it, expect } from 'vitest';
import { inflateSync } from 'node:zlib';
import * as THREE from 'three';
import {
  toroidalAnisotropicNoise,
  toroidalDomainWarpedFbm,
  toroidalFbm,
  toroidalGradientNoise,
  toroidalWorleyNoise,
} from '../filters';
import {
  generatePbrMaps,
  runGeometryStage,
  runPreprocessStage,
} from '../pbrPipeline';
import {
  cloneParams,
  DEFAULT_PARAMS,
  parsePresetJson,
  serializePresetJson,
} from '../presets';
import {
  bakeUvTransformForGltf,
  convertNormalRgbaToOpenGl,
  generateBlenderScript,
  generateGodotRotatedShader,
  generateGodotTres,
  sanitizeMaterialName,
} from '../exporters';
import {
  buildToroidalPaddedRgba,
  detrendDepthField,
  extractCroppedNormalizedDepth,
  fuseDualPassSeamlessDepth,
  resampleFloatField,
} from '../aiDepthUtils';
import { GpuPbrEngine } from '../gpuPbrEngine';
import { PbrWorkerClient } from '../workerClient';
import { applyMaskToRgba } from '../maskProcessor';
import { analyzeBufferGeometry, bakeMeshUvMaps } from '../meshAnalyzer';
import { computeCrc32, encodeGray16Png } from '../png16';
import type { WorkerRequest, WorkerResponse } from '../pbrWorker';

function makeGradientRgba(w: number, h: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const val = Math.round((x / Math.max(1, w - 1)) * 220 + 20);
      buf[idx] = val;
      buf[idx + 1] = val;
      buf[idx + 2] = val;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

function makeBumpPatternRgba(w: number, h: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const inSquare = x > w * 0.25 && x < w * 0.75 && y > h * 0.25 && y < h * 0.75;
      const v = inSquare ? 220 : 40;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

describe('Smart PBR Processing Engine', () => {
  it('seamless crossfade and mirror reduce horizontal border discontinuity', () => {
    const w = 64;
    const h = 64;
    const raw = makeGradientRgba(w, h);

    // Without seamless: left col (x=0) vs right col (x=w-1) differ drastically
    const noTile = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
    });
    const rawSeamDiff = Math.abs(noTile.lum[0] - noTile.lum[w - 1]);
    expect(rawSeamDiff).toBeGreaterThan(0.7);

    // Crossfade seamless
    const crossfade = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: true,
      seamlessMode: 'crossfade',
      seamlessBlend: 0.25,
      delightStrength: 0,
    });
    const crossfadeSeamDiff = Math.abs(crossfade.lum[0] - crossfade.lum[w - 1]);
    expect(crossfadeSeamDiff).toBeLessThan(0.05);

    // Mirror seamless
    const mirror = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: true,
      seamlessMode: 'mirror',
      delightStrength: 0,
    });
    const mirrorSeamDiff = Math.abs(mirror.lum[0] - mirror.lum[w - 1]);
    expect(mirrorSeamDiff).toBeLessThan(0.05);

    // Quilting minimum-error cut seamless
    const quilting = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: true,
      seamlessMode: 'quilting',
      seamlessBlend: 0.25,
      delightStrength: 0,
    });
    const quiltingSeamDiff = Math.abs(quilting.lum[0] - quilting.lum[w - 1]);
    expect(quiltingSeamDiff).toBeLessThan(0.05);
  });

  it('delighting flattens synthetic illumination gradients', () => {
    const w = 64;
    const h = 64;
    const raw = makeGradientRgba(w, h);

    const noDelight = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
    });
    const delighted = runPreprocessStage(raw, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 1.0,
      delightRadius: 24,
    });

    const spreadBefore = Math.abs(noDelight.lum[w - 16] - noDelight.lum[16]);
    const spreadAfter = Math.abs(delighted.lum[w - 16] - delighted.lum[16]);
    expect(spreadAfter).toBeLessThan(spreadBefore * 0.25);
  });

  it('generates unit-length normal vectors and flips G channel between OpenGL and DirectX', () => {
    const w = 48;
    const h = 48;
    const bump = makeBumpPatternRgba(w, h);
    const pre = runPreprocessStage(bump, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
    });

    const glGeo = runGeometryStage(
      pre,
      DEFAULT_PARAMS.height,
      { ...DEFAULT_PARAMS.normal, format: 'opengl', strength: 3.0 },
      DEFAULT_PARAMS.ao,
      0,
      16
    );
    const dxGeo = runGeometryStage(
      pre,
      DEFAULT_PARAMS.height,
      { ...DEFAULT_PARAMS.normal, format: 'directx', strength: 3.0 },
      DEFAULT_PARAMS.ao,
      0,
      16
    );

    // Check unit length and Y-flip at a top edge pixel (x=24, y=12)
    const idx = 12 * w + 24;
    const len = Math.hypot(
      glGeo.normalX[idx],
      glGeo.normalY[idx],
      glGeo.normalZ[idx]
    );
    expect(len).toBeCloseTo(1.0, 4);
    expect(Math.abs(glGeo.normalY[idx])).toBeGreaterThan(0.05);
    expect(dxGeo.normalY[idx]).toBeCloseTo(-glGeo.normalY[idx], 4);
  });

  it('packs ORM channels cleanly as R=AO, G=Roughness, B=Metallic', () => {
    const w = 32;
    const h = 32;
    const bump = makeBumpPatternRgba(w, h);
    const params = cloneParams(DEFAULT_PARAMS);
    params.metallic.mode = 'uniform';
    params.metallic.baseValue = 0.75;

    const maps = generatePbrMaps(bump, w, h, params);
    expect(maps.orm.length).toBe(w * h * 4);

    for (let i = 0; i < w * h; i++) {
      const i4 = i * 4;
      expect(maps.orm[i4]).toBe(maps.ao[i4]);
      expect(maps.orm[i4 + 1]).toBe(maps.roughness[i4]);
      expect(maps.orm[i4 + 2]).toBe(maps.metallic[i4]);
      expect(maps.orm[i4 + 3]).toBe(255);
    }
  });

  it('smart edge wear & cavity dirt alter metallic/roughness/albedo in expected regions', () => {
    const w = 48;
    const h = 48;
    const bump = makeBumpPatternRgba(w, h);

    const baseParams = cloneParams(DEFAULT_PARAMS);
    baseParams.preprocess.seamlessEnabled = false;
    baseParams.preprocess.delightStrength = 0;
    baseParams.metallic.mode = 'uniform';
    baseParams.metallic.baseValue = 0;

    const smartParams = cloneParams(baseParams);
    smartParams.smart.edgeWearAmount = 1.0;
    smartParams.smart.edgeWearMetallic = 1.0;
    smartParams.smart.cavityDirtAmount = 1.0;
    smartParams.smart.cavityDirtRoughness = 0.98;

    const baseMaps = generatePbrMaps(bump, w, h, baseParams);
    const smartMaps = generatePbrMaps(bump, w, h, smartParams);

    // Check convex border inside square increases metallic via edge wear
    let maxSmartMetallic = 0;
    for (let i = 0; i < w * h; i++) {
      if (smartMaps.metallic[i * 4] > maxSmartMetallic) {
        maxSmartMetallic = smartMaps.metallic[i * 4];
      }
    }
    expect(maxSmartMetallic).toBeGreaterThan(50);

    // Verify outputs differ meaningfully
    expect(smartMaps.albedo).not.toEqual(baseMaps.albedo);
  });

  it('procedural noise suite stays normalized in [0, 1] with spatial variance', () => {
    const w = 48;
    const h = 48;
    const noises = [
      toroidalGradientNoise(w, h, 6, 101),
      toroidalFbm(w, h, 4, 3, 202),
      toroidalDomainWarpedFbm(w, h, 4, 3, 0.35, 303),
      toroidalWorleyNoise(w, h, 5, 'f1', 404),
      toroidalWorleyNoise(w, h, 5, 'edge', 404),
      toroidalAnisotropicNoise(w, h, 16, 33, 505),
    ];

    for (const buf of noises) {
      expect(buf.length).toBe(w * h);
      let minV = 2;
      let maxV = -1;
      for (let i = 0; i < buf.length; i++) {
        if (buf[i] < minV) minV = buf[i];
        if (buf[i] > maxV) maxV = buf[i];
      }
      expect(minV).toBeGreaterThanOrEqual(0);
      expect(maxV).toBeLessThanOrEqual(1);
      expect(maxV - minV).toBeGreaterThan(0.2);
    }
  });

  it('2D HBAO produces darker occlusion inside a pit than on a raised plateau', () => {
    const w = 48;
    const h = 48;
    const bump = makeBumpPatternRgba(w, h);
    const pre = runPreprocessStage(bump, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
    });

    const geo = runGeometryStage(
      pre,
      { ...DEFAULT_PARAMS.height, blur: 0 },
      DEFAULT_PARAMS.normal,
      { ...DEFAULT_PARAMS.ao, intensity: 1.2, radius: 10 },
      0,
      16
    );

    const plateauAo = geo.aoField[24 * w + 24];
    const wallCreviceAo = geo.aoField[24 * w + 12];
    expect(wallCreviceAo).toBeLessThan(plateauAo - 0.15);
  });

  it('wetness puddles lower roughness and flatten normals without mutating cached geo', () => {
    const w = 48;
    const h = 48;
    const bump = makeBumpPatternRgba(w, h);

    const cache = {};
    const dryParams = cloneParams(DEFAULT_PARAMS);
    dryParams.preprocess.seamlessEnabled = false;
    dryParams.preprocess.delightStrength = 0;
    dryParams.smart.wetnessAmount = 0;

    const wetParams = cloneParams(dryParams);
    wetParams.smart.wetnessAmount = 1.0;
    wetParams.smart.wetnessLevel = 0.85;
    wetParams.smart.wetnessPorosity = 0.9;

    const dryMaps = generatePbrMaps(bump, w, h, dryParams, cache);
    const dryNormalSnapshot = new Uint8ClampedArray(dryMaps.normal);
    const wetMaps = generatePbrMaps(bump, w, h, wetParams, cache);

    // Cached dry normal snapshot must remain untouched
    expect(dryMaps.normal).toEqual(dryNormalSnapshot);

    // Check a low-height pixel (x=4, y=4) gets smoother and darker when wet
    const lowIdx = (4 * w + 4) * 4;
    expect(wetMaps.roughness[lowIdx]).toBeLessThan(dryMaps.roughness[lowIdx]);
    expect(wetMaps.albedo[lowIdx]).toBeLessThanOrEqual(dryMaps.albedo[lowIdx]);
  });

  it('directional scratches perturb normal and roughness when enabled', () => {
    const w = 48;
    const h = 48;
    const bump = makeBumpPatternRgba(w, h);

    const baseParams = cloneParams(DEFAULT_PARAMS);
    baseParams.preprocess.seamlessEnabled = false;
    baseParams.preprocess.delightStrength = 0;
    baseParams.smart.scratchAmount = 0;

    const scratchParams = cloneParams(baseParams);
    scratchParams.smart.scratchAmount = 0.9;
    scratchParams.smart.scratchAngle = 35;
    scratchParams.smart.scratchScale = 22;

    const baseMaps = generatePbrMaps(bump, w, h, baseParams);
    const scratchMaps = generatePbrMaps(bump, w, h, scratchParams);

    expect(scratchMaps.normal).not.toEqual(baseMaps.normal);
    expect(scratchMaps.roughness).not.toEqual(baseMaps.roughness);
  });

  it('toroidal AI padding wraps borders cleanly and extractCroppedNormalizedDepth normalizes center', () => {
    const w = 32;
    const h = 32;
    const src = makeGradientRgba(w, h);
    const padded = buildToroidalPaddedRgba(src, w, h, 0.125);
    expect(padded.padX).toBe(4);
    expect(padded.padY).toBe(4);
    expect(padded.width).toBe(40);
    expect(padded.height).toBe(40);

    // Left padding pixel (x=3, y=4) must wrap to right edge of source (x=w-1, y=0)
    const padIdx = (4 * padded.width + 3) * 4;
    const srcIdx = (0 * w + (w - 1)) * 4;
    expect(padded.data[padIdx]).toBe(src[srcIdx]);

    // Build synthetic depth array over padded dimensions with bright center & dark outside
    const rawDepth = new Float32Array(padded.width * padded.height);
    for (let y = 0; y < padded.height; y++) {
      for (let x = 0; x < padded.width; x++) {
        const inside =
          x >= padded.padX + 8 &&
          x < padded.padX + 24 &&
          y >= padded.padY + 8 &&
          y < padded.padY + 24;
        rawDepth[y * padded.width + x] = inside ? 200 : 20;
      }
    }

    const normalized = extractCroppedNormalizedDepth(
      rawDepth,
      padded.width,
      padded.height,
      padded.padX,
      padded.padY,
      w,
      h,
      16,
      16
    );
    expect(normalized.length).toBe(16 * 16);
    expect(normalized[8 * 16 + 8]).toBeCloseTo(1.0, 2);
    expect(normalized[0]).toBeCloseTo(0.0, 2);

    const upscaled = resampleFloatField(normalized, 16, 16, 32, 32);
    expect(upscaled.length).toBe(32 * 32);
  });

  it('detrendDepthField removes perspective tilt/bowl while keeping local relief, and fuseDualPassSeamlessDepth closes tile borders', () => {
    const w = 32;
    const h = 32;

    // 1. Detrend removes a strong top-to-bottom + parabolic tilt ramp
    const tilted = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const v = 2 * ((y + 0.5) / h) - 1;
      for (let x = 0; x < w; x++) {
        const u = 2 * ((x + 0.5) / w) - 1;
        const bump = x >= 12 && x < 20 && y >= 12 && y < 20 ? 0.25 : 0;
        tilted[y * w + x] = 0.5 + 0.35 * v - 0.15 * (u * u + v * v) + bump;
      }
    }
    const detrended = detrendDepthField(tilted, w, h);
    // Corners at top vs bottom should now match closely around <= 0.05 spread
    expect(Math.abs(detrended[1 * w + 1] - detrended[(h - 2) * w + 1])).toBeLessThan(0.05);
    // Centered bump remains distinctly higher than surrounding background
    expect(detrended[16 * w + 16] - detrended[2 * w + 16]).toBeGreaterThan(0.18);

    // 2. Dual-pass fusion eliminates opposite tilts + affine mismatch & guarantees exact toroidal seam equality
    const trueRelief = (x: number, y: number): number =>
      Math.sin((2 * Math.PI * x) / w) * Math.cos((2 * Math.PI * y) / h);

    const passA = new Float32Array(w * h);
    const passB = new Float32Array(w * h);
    const halfW = Math.floor(w / 2);
    const halfH = Math.floor(h / 2);

    for (let y = 0; y < h; y++) {
      const v = 2 * ((y + 0.5) / h) - 1;
      for (let x = 0; x < w; x++) {
        const u = 2 * ((x + 0.5) / w) - 1;
        passA[y * w + x] = 0.4 * trueRelief(x, y) + 0.45 * v + 0.2 * u + 0.5;
        const sx = (x + halfW) % w;
        const sy = (y + halfH) % h;
        // Different scale, offset & inverted camera tilt in shifted pass B
        passB[y * w + x] = 0.7 * trueRelief(sx, sy) - 0.35 * v + 0.1 * u * u + 0.2;
      }
    }

    const fusedXy = fuseDualPassSeamlessDepth(passA, passB, w, h, 'xy');
    for (let y = 0; y < h; y++) {
      expect(Math.abs(fusedXy[y * w] - fusedXy[y * w + w - 1])).toBeLessThan(1e-4);
    }
    for (let x = 0; x < w; x++) {
      expect(Math.abs(fusedXy[x] - fusedXy[(h - 1) * w + x])).toBeLessThan(1e-4);
    }

    // 3. 1D seamlessAxis='y' closes top-bottom seam while preserving horizontal variation
    const passBY = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sy = (y + halfH) % h;
        passBY[y * w + x] = 0.5 * trueRelief(x, sy) + 0.1 * ((x + 0.5) / w);
      }
    }
    const fusedY = fuseDualPassSeamlessDepth(passA, passBY, w, h, 'y');
    for (let x = 0; x < w; x++) {
      expect(Math.abs(fusedY[x] - fusedY[(h - 1) * w + x])).toBeLessThan(1e-4);
    }
  });

  it('aiFlatness levels macro brightness ramps in AI depth while keeping local stones crisp', () => {
    const w = 48;
    const h = 48;
    const flatGray = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      flatGray[i * 4] = 128;
      flatGray[i * 4 + 1] = 128;
      flatGray[i * 4 + 2] = 128;
      flatGray[i * 4 + 3] = 255;
    }

    const aiField = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const macro = 0.45 + 0.35 * Math.sin((2 * Math.PI * y) / h);
      for (let x = 0; x < w; x++) {
        const localBump = x >= 20 && x < 28 && y >= 20 && y < 28 ? 0.18 : 0;
        aiField[y * w + x] = macro + localBump;
      }
    }

    const unflatParams = cloneParams(DEFAULT_PARAMS);
    unflatParams.preprocess.seamlessEnabled = false;
    unflatParams.preprocess.delightStrength = 0;
    unflatParams.height.aiDepthBlend = 1.0;
    unflatParams.height.aiFlatness = 0.0;
    unflatParams.height.contrast = 1.0;

    const flatParams = cloneParams(unflatParams);
    flatParams.height.aiFlatness = 0.95;

    const rawMaps = generatePbrMaps(flatGray, w, h, unflatParams, undefined, {
      data: aiField,
      width: w,
      height: h,
    });
    const leveledMaps = generatePbrMaps(flatGray, w, h, flatParams, undefined, {
      data: aiField,
      width: w,
      height: h,
    });

    const peakY = Math.round(h * 0.25);
    const troughY = Math.round(h * 0.75);
    const rawSpread = Math.abs(
      rawMaps.heightMap[(peakY * w + 4) * 4] - rawMaps.heightMap[(troughY * w + 4) * 4]
    );
    const leveledSpread = Math.abs(
      leveledMaps.heightMap[(peakY * w + 4) * 4] - leveledMaps.heightMap[(troughY * w + 4) * 4]
    );
    expect(leveledSpread).toBeLessThan(rawSpread * 0.45);
    expect(
      leveledMaps.heightMap[(24 * w + 24) * 4] - leveledMaps.heightMap[(24 * w + 10) * 4]
    ).toBeGreaterThan(20);
  });

  it('AI depth fusion in generatePbrMaps blends semantic depth and invalidates cache cleanly', () => {
    const w = 32;
    const h = 32;
    // Flat gray image where luminance alone has zero relief
    const flat = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      flat[i * 4] = 128;
      flat[i * 4 + 1] = 128;
      flat[i * 4 + 2] = 128;
      flat[i * 4 + 3] = 255;
    }

    const aiField = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        aiField[y * w + x] = x > 10 && x < 22 && y > 10 && y < 22 ? 0.95 : 0.05;
      }
    }

    const params = cloneParams(DEFAULT_PARAMS);
    params.preprocess.seamlessEnabled = false;
    params.preprocess.delightStrength = 0;
    params.height.aiDepthBlend = 1.0;

    const cache = {};
    const noAiMaps = generatePbrMaps(flat, w, h, params, cache, null);
    const withAiMaps = generatePbrMaps(
      flat,
      w,
      h,
      params,
      cache,
      { data: aiField, width: w, height: h }
    );

    const centerIdx = (16 * w + 16) * 4;
    const cornerIdx = (2 * w + 2) * 4;
    expect(withAiMaps.heightMap[centerIdx]).toBeGreaterThan(
      withAiMaps.heightMap[cornerIdx] + 150
    );
    expect(withAiMaps.heightMap).not.toEqual(noAiMaps.heightMap);
  });

  it('GpuPbrEngine.isSupported safely returns false in Node environment', () => {
    expect(GpuPbrEngine.isSupported()).toBe(false);
  });

  it('PbrWorkerClient does not deadlock when setSource interrupts an in-flight generatePreview', async () => {
    let activeSourceId = -1;
    const mockWorker = {
      onmessage: null as ((ev: MessageEvent<WorkerResponse>) => void) | null,
      onerror: null as ((ev: ErrorEvent) => void) | null,
      postMessage(msg: WorkerRequest) {
        if (msg.type === 'setSource') {
          activeSourceId = msg.sourceId;
        } else if (msg.type === 'generate') {
          queueMicrotask(() => {
            if (msg.sourceId !== activeSourceId) {
              this.onmessage?.({
                data: { type: 'cancelled', jobId: msg.jobId },
              } as MessageEvent<WorkerResponse>);
            } else {
              const buf = new Uint8ClampedArray(16).buffer;
              const h16Buf = new Uint16Array(4).buffer;
              this.onmessage?.({
                data: {
                  type: 'result',
                  jobId: msg.jobId,
                  computeTimeMs: 4,
                  maps: {
                    width: 2,
                    height: 2,
                    hasAlpha: false,
                    hasEmissive: false,
                    albedo: buf.slice(0),
                    normal: buf.slice(0),
                    heightMap: buf.slice(0),
                    height16: h16Buf,
                    roughness: buf.slice(0),
                    metallic: buf.slice(0),
                    ao: buf.slice(0),
                    curvature: buf.slice(0),
                    orm: buf.slice(0),
                    emissive: buf.slice(0),
                  },
                },
              } as MessageEvent<WorkerResponse>);
            }
          });
        }
      },
      terminate() {},
    };

    const client = new PbrWorkerClient(() => mockWorker as unknown as Worker);
    const src1 = new Uint8ClampedArray(16);
    const src2 = new Uint8ClampedArray(16);

    client.setSource(src1, 2, 2);
    const p1 = client.generatePreview(DEFAULT_PARAMS);

    // Interrupt before microtask completes by changing texture source
    client.setSource(src2, 2, 2);
    const p2 = client.generatePreview(DEFAULT_PARAMS);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBeNull();
    expect(r2).not.toBeNull();
    expect(r2?.computeTimeMs).toBe(4);
    client.dispose();
  });

  it('applyMaskToRgba supports Smart Patch Fill and Alpha Cutout with edge RGB dilation', () => {
    const w = 32;
    const h = 32;
    const rgba = new Uint8ClampedArray(w * h * 4);
    const mask = new Uint8Array(w * h);

    // Interior masked patch is bright warm red (200, 80, 50), exterior is black (0, 0, 0)
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const i4 = i * 4;
        const inMask = x >= 8 && x < 24 && y >= 8 && y < 24;
        mask[i] = inMask ? 255 : 0;
        rgba[i4] = inMask ? 200 : 0;
        rgba[i4 + 1] = inMask ? 80 : 0;
        rgba[i4 + 2] = inMask ? 50 : 0;
        rgba[i4 + 3] = 255;
      }
    }

    // 1. Fill mode: fills exterior cleanly with warm red interior & opaque alpha 255
    const filled = applyMaskToRgba(rgba, mask, w, h, 'fill', 2);
    const cornerIdx = (2 * w + 2) * 4;
    expect(filled[cornerIdx]).toBeGreaterThan(150);
    expect(filled[cornerIdx + 3]).toBe(255);

    // 2. Alpha mode: keeps 0 alpha outside and dilates warm red RGB outward (no black halo!)
    const cutout = applyMaskToRgba(rgba, mask, w, h, 'alpha', 0);
    expect(cutout[cornerIdx + 3]).toBe(0);
    expect(cutout[cornerIdx]).toBeGreaterThan(150);
    expect(cutout[(16 * w + 16) * 4 + 3]).toBe(255);

    // 3. PBR pipeline preserves alpha & sets hasAlpha when seamlessEnabled is false
    const params = cloneParams(DEFAULT_PARAMS);
    params.preprocess.seamlessEnabled = false;
    params.preprocess.delightStrength = 0;
    const maps = generatePbrMaps(cutout, w, h, params);
    expect(maps.hasAlpha).toBe(true);
    expect(maps.albedo[cornerIdx + 3]).toBe(0);
    expect(maps.albedo[(16 * w + 16) * 4 + 3]).toBe(255);
  });

  it('pre-normal rotation90, helicalShear, cylindricalUnwrap, and 1D seamlessAxis work accurately', () => {
    const w = 32;
    const h = 32;
    // Horizontal ramp (left=dark, right=bright)
    const hRamp = makeGradientRgba(w, h);

    // 1. Rotation 90° turns horizontal ramp into vertical ramp
    const rot = runPreprocessStage(hRamp, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
      rotation90: 90,
    });
    // Left vs right along middle row should now be nearly equal, while top vs bottom differ
    expect(Math.abs(rot.lum[16 * w + 2] - rot.lum[16 * w + (w - 3)])).toBeLessThan(0.05);
    expect(Math.abs(rot.lum[2 * w + 16] - rot.lum[(h - 3) * w + 16])).toBeGreaterThan(0.6);

    // 2. Cylindrical Unwrap flattens bright-center / dark-edge shading
    const cylPhoto = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w;
        const shading = Math.round(70 + 160 * Math.sin(u * Math.PI));
        const i4 = (y * w + x) * 4;
        cylPhoto[i4] = shading;
        cylPhoto[i4 + 1] = shading;
        cylPhoto[i4 + 2] = shading;
        cylPhoto[i4 + 3] = 255;
      }
    }
    const unwrapped = runPreprocessStage(cylPhoto, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
      cylindricalUnwrap: 1.0,
    });
    const diffBefore = (230 - 70) / 255;
    const diffAfter = Math.abs(unwrapped.lum[16 * w + 16] - unwrapped.lum[16 * w + 1]);
    expect(diffAfter).toBeLessThan(diffBefore * 0.35);

    // 3. 1D seamlessAxis='y' blends vertical seam while preserving horizontal gradient
    const vRamp = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i4 = (y * w + x) * 4;
        const vx = Math.round((x / (w - 1)) * 200 + 20);
        const vy = Math.round((y / (h - 1)) * 170 + 40);
        const v = Math.round((vx + vy) * 0.5);
        vRamp[i4] = v;
        vRamp[i4 + 1] = v;
        vRamp[i4 + 2] = v;
        vRamp[i4 + 3] = 255;
      }
    }
    const yTiled = runPreprocessStage(vRamp, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: true,
      seamlessMode: 'crossfade',
      seamlessAxis: 'y',
      seamlessBlend: 0.25,
      delightStrength: 0,
    });
    expect(Math.abs(yTiled.lum[16] - yTiled.lum[(h - 1) * w + 16])).toBeLessThan(0.05);
    expect(Math.abs(yTiled.lum[16 * w + 0] - yTiled.lum[16 * w + (w - 1)])).toBeGreaterThan(0.25);

    // 4. Free-angle rotationAngle=90 matches rotation90=90, and rotationAngle=45 wraps toroidally with no black corners
    const freeRot90 = runPreprocessStage(hRamp, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
      rotation90: 0,
      rotationAngle: 90,
    });
    expect(Math.abs(freeRot90.lum[2 * w + 16] - freeRot90.lum[(h - 3) * w + 16])).toBeGreaterThan(0.6);

    const freeRot45 = runPreprocessStage(hRamp, w, h, {
      ...DEFAULT_PARAMS.preprocess,
      seamlessEnabled: false,
      delightStrength: 0,
      rotationAngle: 45,
    });
    expect(freeRot45.lum[0]).toBeGreaterThan(0.05);
    expect(freeRot45.lum[(h - 1) * w + (w - 1)]).toBeGreaterThan(0.05);
  });

  it('produces >8-bit height16 precision and extracts emissive glow by luminance and color key', () => {
    // 1. 16-bit height precision (>256 unique levels on an interpolated/blurred slope)
    const w = 512;
    const h = 4;
    const wideRamp = makeGradientRgba(w, h);
    const heightParams = cloneParams(DEFAULT_PARAMS);
    heightParams.preprocess.seamlessEnabled = false;
    heightParams.preprocess.delightStrength = 0;
    heightParams.height.blur = 4;
    heightParams.height.contrast = 1.0;

    const rampMaps = generatePbrMaps(wideRamp, w, h, heightParams);
    expect(rampMaps.height16).toBeInstanceOf(Uint16Array);
    expect(rampMaps.height16?.length).toBe(w * h);
    const unique16 = new Set<number>();
    for (let x = 0; x < w; x++) {
      unique16.add(rampMaps.height16![x]);
    }
    expect(unique16.size).toBeGreaterThan(256);

    // 2. Smart Emissive extraction (Luminance + Color Key)
    const ew = 24;
    const eh = 24;
    const img = new Uint8ClampedArray(ew * eh * 4);
    for (let y = 0; y < eh; y++) {
      for (let x = 0; x < ew; x++) {
        const i4 = (y * ew + x) * 4;
        const isOrangeCenter = x >= 8 && x < 16 && y >= 8 && y < 16;
        img[i4] = isOrangeCenter ? 255 : 25;
        img[i4 + 1] = isOrangeCenter ? 106 : 30;
        img[i4 + 2] = isOrangeCenter ? 0 : 40;
        img[i4 + 3] = 255;
      }
    }

    const lumEmissiveParams = cloneParams(DEFAULT_PARAMS);
    lumEmissiveParams.preprocess.seamlessEnabled = false;
    lumEmissiveParams.preprocess.delightStrength = 0;
    lumEmissiveParams.emissive = {
      enabled: true,
      mode: 'luminance',
      threshold: 0.45,
      softness: 0.08,
      targetColor: '#ff6a00',
      colorTolerance: 0.25,
      useSourceColor: true,
      tintColor: '#00ffff',
      intensity: 2.2,
    };
    const lumMaps = generatePbrMaps(img, ew, eh, lumEmissiveParams);
    expect(lumMaps.hasEmissive).toBe(true);
    const cIdx = (12 * ew + 12) * 4;
    const oIdx = (2 * ew + 2) * 4;
    expect(lumMaps.emissive[cIdx]).toBeGreaterThan(200);
    expect(lumMaps.emissive[oIdx]).toBe(0);

    const keyParams = cloneParams(lumEmissiveParams);
    keyParams.emissive.mode = 'color_key';
    keyParams.emissive.useSourceColor = false;
    keyParams.emissive.tintColor = '#00e5ff';
    const keyMaps = generatePbrMaps(img, ew, eh, keyParams);
    expect(keyMaps.emissive[cIdx]).toBe(0);
    expect(keyMaps.emissive[cIdx + 1]).toBeGreaterThan(200);
    expect(keyMaps.emissive[cIdx + 2]).toBeGreaterThan(220);
    expect(keyMaps.emissive[oIdx + 2]).toBe(0);
  });
});

describe('16-bit PNG & Exporter Upgrades', () => {
  it('encodes valid 16-bit grayscale PNG chunks with lossless zlib payload', async () => {
    const w = 4;
    const h = 2;
    const samples = new Uint16Array([0, 257, 16384, 32768, 45000, 52341, 60000, 65535]);
    const png = await encodeGray16Png(samples, w, h);

    // PNG Magic signature
    expect(Array.from(png.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);

    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    // IHDR starts at byte 8 (4 bytes len=13, 4 bytes 'IHDR', 13 bytes data, 4 bytes CRC)
    expect(view.getUint32(8, false)).toBe(13);
    expect(String.fromCharCode(png[12], png[13], png[14], png[15])).toBe('IHDR');
    expect(view.getUint32(16, false)).toBe(w);
    expect(view.getUint32(20, false)).toBe(h);
    expect(png[24]).toBe(16); // bitDepth = 16
    expect(png[25]).toBe(0);  // colorType = 0 grayscale
    expect(view.getUint32(29, false)).toBe(computeCrc32(png, 12, 29));

    // IDAT chunk starts at byte 33
    const idatLen = view.getUint32(33, false);
    expect(String.fromCharCode(png[37], png[38], png[39], png[40])).toBe('IDAT');
    const idatPayload = png.slice(41, 41 + idatLen);
    expect(view.getUint32(41 + idatLen, false)).toBe(
      computeCrc32(png, 37, 41 + idatLen)
    );

    // Decompress with Node zlib and verify 16-bit big-endian scanlines round-trip exactly
    const inflated = inflateSync(idatPayload);
    const decoded = new Uint16Array(w * h);
    const rowBytes = 1 + w * 2;
    for (let y = 0; y < h; y++) {
      expect(inflated[y * rowBytes]).toBe(0); // filter byte 0
      for (let x = 0; x < w; x++) {
        const off = y * rowBytes + 1 + x * 2;
        decoded[y * w + x] = (inflated[off] << 8) | inflated[off + 1];
      }
    }
    expect(Array.from(decoded)).toEqual(Array.from(samples));
  });
});

describe('Exporters & Preset Serialization', () => {
  it('sanitizes material names safely', () => {
    expect(sanitizeMaterialName('  Brick Wall #01! ')).toBe('brick_wall_01');
    expect(sanitizeMaterialName('   ')).toBe('smart_pbr_material');
  });

  it('generates valid Godot 4 StandardMaterial3D .tres in ORM and separate-map modes', () => {
    const ormTres = generateGodotTres('Rusted Steel', {
      ext: 'png',
      useOrm: true,
      includeHeight: true,
    });
    expect(ormTres).toContain('[gd_resource type="StandardMaterial3D" load_steps=5 format=3]');
    expect(ormTres).toContain('rusted_steel_orm.png');
    expect(ormTres).toContain('metallic_texture_channel = 2');
    expect(ormTres).toContain('roughness_texture_channel = 1');
    expect(ormTres).toContain('ao_texture_channel = 0');
    expect(ormTres).toContain('heightmap_texture = ExtResource("6_height")');

    const sepTres = generateGodotTres('Oak Wood', {
      ext: 'webp',
      useOrm: false,
      includeHeight: false,
      includeAo: true,
    });
    expect(sepTres).toContain('[gd_resource type="StandardMaterial3D" load_steps=6 format=3]');
    expect(sepTres).toContain('oak_wood_roughness.webp');
    expect(sepTres).toContain('oak_wood_metallic.webp');
    expect(sepTres).toContain('oak_wood_ao.webp');
    expect(sepTres).not.toContain('heightmap_enabled = true');
  });

  it('generates Blender Principled BSDF script for Box, Cylindrical, and UV modes', () => {
    const boxPy = generateBlenderScript('Cobblestone', {
      ext: 'png',
      includeHeight: true,
      includeAo: true,
      projection: 'box',
      realWorldScale: 1.5,
      boxBlend: 0.25,
      macroAntiTile: true,
    });
    expect(boxPy).toContain('MATERIAL_NAME = "cobblestone"');
    expect(boxPy).toContain('PROJECTION_MODE = "box"');
    expect(boxPy).toContain('node.projection = "BOX"');
    expect(boxPy).toContain('node.projection_blend = BOX_BLEND');
    expect(boxPy).toContain('tex_coord.outputs["Object"]');
    expect(boxPy).toContain('ShaderNodeBump');
    expect(boxPy).toContain('RealWorld_Tile_Meters');
    expect(boxPy).toContain('ShaderNodeTexNoise');
    expect(boxPy).toContain('bpy.data.texts');
    expect(boxPy).toContain('space_data');
    expect(boxPy).toContain('links.new(val_rough_off.outputs[0], rough_clamp.inputs[1])');
    expect(boxPy).toContain('links.new(val_relief.outputs[0], bump_node.inputs["Strength"])');
    expect(boxPy).not.toContain('ao_node.image is not None');
    expect(boxPy).not.toContain('roughness_node.image is not None');

    const cylPy = generateBlenderScript('Oak Trunk', {
      ext: 'png',
      includeHeight: true,
      includeAo: true,
      projection: 'cylindrical',
      axis: 'Z',
      macroAntiTile: false,
    });
    expect(cylPy).toContain('PROJECTION_MODE = "cylindrical"');
    expect(cylPy).toContain('CYLINDRICAL_AXIS = "Z"');
    expect(cylPy).toContain('Inteligenterials_Cylindrical_');
    expect(cylPy).toContain('ARCTAN2');
    expect(cylPy).toContain('ShaderNodeBump');
    expect(cylPy).toContain('MACRO_ANTI_TILE = False');

    const uvPy = generateBlenderScript('Painted Crate', {
      ext: 'webp',
      includeHeight: true,
      includeAo: false,
      projection: 'uv',
      macroAntiTile: false,
    });
    expect(uvPy).toContain('PROJECTION_MODE = "uv"');
    expect(uvPy).toContain('tex_coord.outputs["UV"]');
    expect(uvPy).toContain('ShaderNodeNormalMap');
    expect(uvPy).toContain('ShaderNodeDisplacement');
    expect(uvPy).toContain('add_tex_node("albedo", "sRGB"');

    const alphaTres = generateGodotTres('Leaf Cutout', {
      ext: 'png',
      useOrm: true,
      includeHeight: false,
      hasAlpha: true,
    });
    expect(alphaTres).toContain('transparency = 2');
    expect(alphaTres).toContain('alpha_scissor_threshold = 0.5');

    const alphaPy = generateBlenderScript('Leaf Cutout', {
      ext: 'png',
      includeHeight: false,
      includeAo: true,
      hasAlpha: true,
    });
    expect(alphaPy).toContain('HAS_ALPHA = True');
    expect(alphaPy).toContain('links.new(albedo_node.outputs["Alpha"], bsdf.inputs["Alpha"])');

    const ropeTres = generateGodotTres('Hemp Rope', {
      ext: 'png',
      useOrm: true,
      includeHeight: true,
      uvScaleU: 2.0,
      uvScaleV: 8.0,
      sheen: 0.4,
    });
    expect(ropeTres).toContain('uv1_scale = Vector3(2.00, 8.00, 1)');
    expect(ropeTres).toContain('rim_enabled = true');
    expect(ropeTres).toContain('rim = 0.40');

    const ropePy = generateBlenderScript('Hemp Rope', {
      ext: 'png',
      includeHeight: true,
      includeAo: true,
      projection: 'cylindrical',
      axis: 'Z',
      uvScaleU: 2.0,
      uvScaleV: 8.0,
      helicalTwist: 1.5,
      sheen: 0.4,
    });
    expect(ropePy).toContain('UV_SCALE_U = 2.000');
    expect(ropePy).toContain('UV_SCALE_V = 8.000');
    expect(ropePy).toContain('HELICAL_TWIST = 1.500');
    expect(ropePy).toContain('MATERIAL_SHEEN = 0.400');
    expect(ropePy).toContain('Sheen Weight');
    expect(ropePy).toContain('Twist');

    const neonTres = generateGodotTres('Neon Grid', {
      ext: 'png',
      useOrm: true,
      includeHeight: true,
      includeEmissive: true,
      emissiveIntensity: 2.5,
    });
    expect(neonTres).toContain('7_emission');
    expect(neonTres).toContain('neon_grid_emissive.png');
    expect(neonTres).toContain('emission_enabled = true');
    expect(neonTres).toContain('emission_energy_multiplier = 2.50');
    expect(neonTres).toContain('emission_texture = ExtResource("7_emission")');

    const neonPy = generateBlenderScript('Neon Grid', {
      ext: 'png',
      includeHeight: true,
      includeAo: true,
      includeEmissive: true,
      emissiveIntensity: 2.5,
    });
    expect(neonPy).toContain('INCLUDE_EMISSIVE = True');
    expect(neonPy).toContain('EMISSION_STRENGTH = 2.500');
    expect(neonPy).toContain('add_tex_node("emissive", "sRGB"');
    expect(neonPy).toContain('Emission Color');
    expect(neonPy).toContain('Emission Strength');

    const meshPy = generateBlenderScript('Hero Prop', {
      ext: 'png',
      includeHeight: true,
      includeAo: true,
      projection: 'cylindrical',
      axis: 'Y',
      autoFitMesh: true,
      meshMasking: true,
    });
    expect(meshPy).toContain('AUTO_FIT_ACTIVE_MESH = True');
    expect(meshPy).toContain('MESH_GEOMETRY_MASKING = True');
    expect(meshPy).toContain('ShaderNodeNewGeometry');
    expect(meshPy).toContain('Pointiness');

    const rotPy = generateBlenderScript('Rotated Brick', {
      ext: 'png',
      includeHeight: true,
      includeAo: true,
      uvRotationDeg: 45,
    });
    expect(rotPy).toContain('UV_ROTATION_DEG = 45.00');
    expect(rotPy).toContain('UV_Rotation_Deg');
    expect(rotPy).toContain('RADIANS');
    expect(rotPy).toContain('mapping.inputs["Rotation"]');

    const rotGdShader = generateGodotRotatedShader('Rotated Brick', {
      ext: 'png',
      useOrm: true,
      includeHeight: true,
      uvScaleU: 2,
      uvScaleV: 2,
      uvRotationDeg: 45,
    });
    expect(rotGdShader).toContain('shader_type spatial;');
    expect(rotGdShader).toContain('uv_rotation_deg = 45.00');
    expect(rotGdShader).toContain('rotate_uv');
  });

  it('analyzes mesh proportions/UV density and bakes UV attributes to drive mesh-aware Smart Layers', () => {
    // 1. Tall tubular cylinder detection
    const cylGeo = new THREE.CylinderGeometry(0.15, 0.15, 2.4, 24, 1);
    const cylAnalysis = analyzeBufferGeometry(cylGeo, 'RopeSegment');
    expect(cylAnalysis.dominantAxis).toBe('Y');
    expect(cylAnalysis.isTubular).toBe(true);
    expect(cylAnalysis.recommendedProjection).toBe('cylindrical');
    expect(cylAnalysis.recommendedSeamlessAxis).toBe('y');
    cylGeo.dispose();

    // 2. Stretched rectangular plane UV aspect detection (4m x 2m over [0..1] UV)
    const planeGeo = new THREE.PlaneGeometry(4, 2, 1, 1);
    const planeAnalysis = analyzeBufferGeometry(planeGeo, 'WallPanel');
    expect(planeAnalysis.hasUvs).toBe(true);
    expect(planeAnalysis.uvAspectRatio).toBeCloseTo(2.0, 2);
    expect(planeAnalysis.recommendedUvScaleU).toBe(2);
    expect(planeAnalysis.recommendedUvScaleV).toBe(1);
    planeGeo.dispose();

    // 3. UV attribute bake on unwrapped SphereGeometry (upward poles + vertical height + convex curvature)
    const sphereGeo = new THREE.SphereGeometry(1, 24, 16);
    const bake = bakeMeshUvMaps(sphereGeo, 64);
    expect(bake).not.toBeNull();
    expect(bake!.width).toBe(64);
    expect(bake!.data.length).toBe(64 * 64 * 4);
    let maxCurv = 0;
    let maxUp = 0;
    let minUp = 255;
    let maxH = 0;
    let minH = 255;
    for (let i = 0; i < 64 * 64; i++) {
      const r = bake!.data[i * 4];
      const g = bake!.data[i * 4 + 1];
      const b = bake!.data[i * 4 + 2];
      if (r > maxCurv) maxCurv = r;
      if (g > maxUp) maxUp = g;
      if (g < minUp) minUp = g;
      if (b > maxH) maxH = b;
      if (b < minH) minH = b;
    }
    expect(maxCurv).toBeGreaterThan(140);
    expect(maxUp).toBeGreaterThan(200);
    expect(minUp).toBeLessThan(40);
    expect(maxH).toBeGreaterThan(220);
    expect(minH).toBeLessThan(35);
    sphereGeo.dispose();

    // 4. Mesh-aware Smart Layers apply curvature edge wear, upward-only moss, and base dirt
    const w = 16;
    const h = 16;
    const flatGray = new Uint8ClampedArray(w * h * 4);
    const meshBakeData = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i4 = (y * w + x) * 4;
        flatGray[i4] = 128;
        flatGray[i4 + 1] = 128;
        flatGray[i4 + 2] = 128;
        flatGray[i4 + 3] = 255;

        // Top half (y < 8): upward normal (G=255), high height (B=255), beveled left (x < 8: R=240)
        // Bottom half (y >= 8): downward normal (G=0), base bottom (B=0), flat (R=128)
        const isTop = y < h / 2;
        const isBevel = x < w / 2 && isTop;
        meshBakeData[i4] = isBevel ? 240 : 128;
        meshBakeData[i4 + 1] = isTop ? 255 : 0;
        meshBakeData[i4 + 2] = isTop ? 255 : 0;
        meshBakeData[i4 + 3] = 255;
      }
    }

    const params = cloneParams(DEFAULT_PARAMS);
    params.preprocess.seamlessEnabled = false;
    params.preprocess.delightStrength = 0;
    params.metallic.mode = 'uniform';
    params.metallic.baseValue = 0;
    params.smart.useMeshGeometry = true;
    params.smart.meshCurvatureWeight = 1.0;
    params.smart.meshUpMossWeight = 1.0;
    params.smart.meshBaseDirtWeight = 1.0;
    params.smart.edgeWearAmount = 1.0;
    params.smart.edgeWearMetallic = 1.0;
    params.smart.cavityDirtAmount = 1.0;
    params.smart.mossAmount = 0.0;

    const wearDirtMaps = generatePbrMaps(flatGray, w, h, params, undefined, null, {
      data: meshBakeData,
      width: w,
      height: h,
    });

    // Beveled pixel (x=2, y=2) gets metallic edge wear while flat top (x=12, y=2) stays non-metallic
    expect(wearDirtMaps.metallic[(2 * w + 2) * 4]).toBeGreaterThan(180);
    expect(wearDirtMaps.metallic[(2 * w + 12) * 4]).toBe(0);
    // Bottom base pixel (x=12, y=12) gets dirt darkening from base heightMask=0 while top flat stays cleaner
    expect(wearDirtMaps.albedo[(12 * w + 12) * 4]).toBeLessThan(
      wearDirtMaps.albedo[(2 * w + 12) * 4]
    );

    // Upward-only moss covers top flat (upMask=255) with green tint and leaves downward bottom (upMask=0) untouched
    const mossOnlyParams = cloneParams(params);
    mossOnlyParams.smart.edgeWearAmount = 0;
    mossOnlyParams.smart.cavityDirtAmount = 0;
    mossOnlyParams.smart.mossAmount = 0.9;
    mossOnlyParams.smart.mossColor = '#22aa22';
    const mossMaps = generatePbrMaps(flatGray, w, h, mossOnlyParams, undefined, null, {
      data: meshBakeData,
      width: w,
      height: h,
    });
    const topFlatIdx = (2 * w + 12) * 4;
    const botFlatIdx = (12 * w + 12) * 4;
    expect(mossMaps.albedo[topFlatIdx + 1]).toBeGreaterThan(mossMaps.albedo[topFlatIdx] + 20);
    expect(mossMaps.albedo[botFlatIdx]).toBe(mossMaps.albedo[botFlatIdx + 1]);
  });

  it('round-trips preset JSON serialization cleanly', () => {
    const custom = cloneParams(DEFAULT_PARAMS);
    custom.normal.strength = 4.2;
    custom.smart.mossAmount = 0.65;
    const json = serializePresetJson('Mossy Rock', custom);
    const parsed = parsePresetJson(json);
    expect(parsed.name).toBe('Mossy Rock');
    expect(parsed.params.normal.strength).toBeCloseTo(4.2, 4);
    expect(parsed.params.smart.mossAmount).toBeCloseTo(0.65, 4);
  });

  it('bakeUvTransformForGltf converts Three.js flipY+center+S*R UV transforms into native glTF UVs', () => {
    const src = new THREE.PlaneGeometry(1, 1, 1, 1);
    src.setAttribute('tangent', new THREE.BufferAttribute(new Float32Array(16), 4));
    const origUvBefore = Array.from(src.getAttribute('uv').array);

    // 1. Identity transform flips V (1 - v) for flipY=false glTF images, mirrors uv1, strips stale tangents
    const bakedIdentity = bakeUvTransformForGltf(src, { scaleU: 1, scaleV: 1, rotationDeg: 0 });
    expect(bakedIdentity.getAttribute('tangent')).toBeUndefined();
    expect(Array.from(src.getAttribute('uv').array)).toEqual(origUvBefore);

    const srcUv = src.getAttribute('uv');
    const idUv = bakedIdentity.getAttribute('uv');
    const idUv1 = bakedIdentity.getAttribute('uv1');
    for (let i = 0; i < srcUv.count; i++) {
      expect(idUv.getX(i)).toBeCloseTo(srcUv.getX(i), 5);
      expect(idUv.getY(i)).toBeCloseTo(1.0 - srcUv.getY(i), 5);
      expect(idUv1.getX(i)).toBeCloseTo(idUv.getX(i), 5);
      expect(idUv1.getY(i)).toBeCloseTo(idUv.getY(i), 5);
    }

    // 2. Anisotropic rope transform (U=1x, V=12x, Rot=91 deg) matches Matrix3.setUvTransform exactly
    const repU = 1;
    const repV = 12;
    const rotDeg = 91;
    const bakedRope = bakeUvTransformForGltf(src, {
      scaleU: repU,
      scaleV: repV,
      rotationDeg: rotDeg,
    });
    const uvMat = new THREE.Matrix3().setUvTransform(
      0,
      0,
      repU,
      repV,
      (rotDeg * Math.PI) / 180,
      0.5,
      0.5
    );
    const ropeUv = bakedRope.getAttribute('uv');
    const pt = new THREE.Vector2();
    for (let i = 0; i < srcUv.count; i++) {
      pt.set(srcUv.getX(i), srcUv.getY(i)).applyMatrix3(uvMat);
      expect(ropeUv.getX(i)).toBeCloseTo(pt.x, 5);
      expect(ropeUv.getY(i)).toBeCloseTo(1.0 - pt.y, 5);
    }

    src.dispose();
    bakedIdentity.dispose();
    bakedRope.dispose();
  });

  it('convertNormalRgbaToOpenGl keeps OpenGL as-is and flips green channel for DirectX without mutating input', () => {
    const src = new Uint8ClampedArray([128, 40, 255, 255, 100, 200, 240, 255]);
    const ogl = convertNormalRgbaToOpenGl(src, 'opengl');
    expect(ogl).toBe(src);

    const dx = convertNormalRgbaToOpenGl(src, 'directx');
    expect(dx).not.toBe(src);
    expect(dx[0]).toBe(128);
    expect(dx[1]).toBe(215);
    expect(dx[2]).toBe(255);
    expect(dx[5]).toBe(55);
    expect(src[1]).toBe(40);
  });
});

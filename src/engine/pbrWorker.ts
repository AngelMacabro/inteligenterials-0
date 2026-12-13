import { generatePbrMaps, type AiDepthInput, type PbrPipelineCache } from './pbrPipeline';
import type { MaterialParams, MeshBakeInput } from './types';

export type WorkerRequest =
  | {
      type: 'setSource';
      sourceId: number;
      width: number;
      height: number;
      buffer: ArrayBuffer;
    }
  | {
      type: 'setAiDepth';
      sourceId: number;
      width: number;
      height: number;
      buffer: ArrayBuffer | null;
    }
  | {
      type: 'setMeshBake';
      width: number;
      height: number;
      buffer: ArrayBuffer | null;
    }
  | {
      type: 'generate';
      jobId: number;
      sourceId: number;
      params: MaterialParams;
    }
  | {
      type: 'export';
      jobId: number;
      width: number;
      height: number;
      buffer: ArrayBuffer;
      aiDepthWidth?: number;
      aiDepthHeight?: number;
      aiDepthBuffer?: ArrayBuffer;
      meshBakeWidth?: number;
      meshBakeHeight?: number;
      meshBakeBuffer?: ArrayBuffer;
      params: MaterialParams;
    };

export interface TransferableMaps {
  width: number;
  height: number;
  hasAlpha: boolean;
  hasEmissive: boolean;
  albedo: ArrayBuffer;
  normal: ArrayBuffer;
  heightMap: ArrayBuffer;
  height16: ArrayBuffer;
  roughness: ArrayBuffer;
  metallic: ArrayBuffer;
  ao: ArrayBuffer;
  curvature: ArrayBuffer;
  orm: ArrayBuffer;
  emissive: ArrayBuffer;
}

export type WorkerResponse =
  | {
      type: 'result';
      jobId: number;
      computeTimeMs: number;
      maps: TransferableMaps;
    }
  | {
      type: 'cancelled';
      jobId: number;
    }
  | {
      type: 'exportResult';
      jobId: number;
      maps: TransferableMaps;
    }
  | {
      type: 'error';
      jobId: number;
      message: string;
    };

let currentSourceId = -1;
let currentSourceRgba: Uint8ClampedArray | null = null;
let currentWidth = 0;
let currentHeight = 0;
let currentAiDepth: AiDepthInput | null = null;
let currentMeshBake: MeshBakeInput | null = null;
let previewCache: PbrPipelineCache = {};

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (msg: WorkerResponse, transfer?: Transferable[]) => void;
};

ctx.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;

  try {
    if (msg.type === 'setSource') {
      currentSourceId = msg.sourceId;
      currentWidth = msg.width;
      currentHeight = msg.height;
      currentSourceRgba = new Uint8ClampedArray(msg.buffer);
      currentAiDepth = null;
      previewCache = {};
      return;
    }

    if (msg.type === 'setAiDepth') {
      if (msg.sourceId !== currentSourceId) return;
      currentAiDepth = msg.buffer
        ? {
            data: new Float32Array(msg.buffer),
            width: msg.width,
            height: msg.height,
          }
        : null;
      return;
    }

    if (msg.type === 'setMeshBake') {
      currentMeshBake = msg.buffer
        ? {
            data: new Uint8ClampedArray(msg.buffer),
            width: msg.width,
            height: msg.height,
          }
        : null;
      return;
    }

    if (msg.type === 'generate') {
      if (!currentSourceRgba || msg.sourceId !== currentSourceId) {
        ctx.postMessage({ type: 'cancelled', jobId: msg.jobId });
        return;
      }
      const t0 = performance.now();
      const out = generatePbrMaps(
        currentSourceRgba,
        currentWidth,
        currentHeight,
        msg.params,
        previewCache,
        currentAiDepth,
        currentMeshBake
      );
      const computeTimeMs = Math.round(performance.now() - t0);

      // Clone cached geometry RGBA views so transferring doesn't detach previewCache
      const cachedGeo = previewCache.geometryResult;
      const normalBuf =
        cachedGeo && out.normal === cachedGeo.normalRgba
          ? out.normal.slice().buffer
          : out.normal.buffer;
      const heightBuf = out.heightMap.slice().buffer;
      const height16Buf = (
        out.height16 ? out.height16.slice() : new Uint16Array(out.width * out.height)
      ).buffer;
      const aoBuf = out.ao.slice().buffer;
      const curvBuf = out.curvature.slice().buffer;

      const albedoBuf = out.albedo.buffer;
      const roughBuf = out.roughness.buffer;
      const metalBuf = out.metallic.buffer;
      const ormBuf = out.orm.buffer;
      const emissiveBuf = out.emissive.buffer;

      const payload: TransferableMaps = {
        width: out.width,
        height: out.height,
        hasAlpha: Boolean(out.hasAlpha),
        hasEmissive: Boolean(out.hasEmissive),
        albedo: albedoBuf as ArrayBuffer,
        normal: normalBuf as ArrayBuffer,
        heightMap: heightBuf as ArrayBuffer,
        height16: height16Buf as ArrayBuffer,
        roughness: roughBuf as ArrayBuffer,
        metallic: metalBuf as ArrayBuffer,
        ao: aoBuf as ArrayBuffer,
        curvature: curvBuf as ArrayBuffer,
        orm: ormBuf as ArrayBuffer,
        emissive: emissiveBuf as ArrayBuffer,
      };

      ctx.postMessage(
        { type: 'result', jobId: msg.jobId, computeTimeMs, maps: payload },
        [
          payload.albedo,
          payload.normal,
          payload.heightMap,
          payload.height16,
          payload.roughness,
          payload.metallic,
          payload.ao,
          payload.curvature,
          payload.orm,
          payload.emissive,
        ]
      );
      return;
    }

    if (msg.type === 'export') {
      const src = new Uint8ClampedArray(msg.buffer);
      const exportAiDepth: AiDepthInput | null =
        msg.aiDepthBuffer && msg.aiDepthWidth && msg.aiDepthHeight
          ? {
              data: new Float32Array(msg.aiDepthBuffer),
              width: msg.aiDepthWidth,
              height: msg.aiDepthHeight,
            }
          : null;
      const exportMeshBake: MeshBakeInput | null =
        msg.meshBakeBuffer && msg.meshBakeWidth && msg.meshBakeHeight
          ? {
              data: new Uint8ClampedArray(msg.meshBakeBuffer),
              width: msg.meshBakeWidth,
              height: msg.meshBakeHeight,
            }
          : null;
      const out = generatePbrMaps(
        src,
        msg.width,
        msg.height,
        msg.params,
        undefined,
        exportAiDepth,
        exportMeshBake
      );

      const height16Export = out.height16
        ? (out.height16.buffer as ArrayBuffer)
        : new Uint16Array(out.width * out.height).buffer;

      const payload: TransferableMaps = {
        width: out.width,
        height: out.height,
        hasAlpha: Boolean(out.hasAlpha),
        hasEmissive: Boolean(out.hasEmissive),
        albedo: out.albedo.buffer as ArrayBuffer,
        normal: out.normal.buffer as ArrayBuffer,
        heightMap: out.heightMap.buffer as ArrayBuffer,
        height16: height16Export,
        roughness: out.roughness.buffer as ArrayBuffer,
        metallic: out.metallic.buffer as ArrayBuffer,
        ao: out.ao.buffer as ArrayBuffer,
        curvature: out.curvature.buffer as ArrayBuffer,
        orm: out.orm.buffer as ArrayBuffer,
        emissive: out.emissive.buffer as ArrayBuffer,
      };

      ctx.postMessage({ type: 'exportResult', jobId: msg.jobId, maps: payload }, [
        payload.albedo,
        payload.normal,
        payload.heightMap,
        payload.height16,
        payload.roughness,
        payload.metallic,
        payload.ao,
        payload.curvature,
        payload.orm,
        payload.emissive,
      ]);
    }
  } catch (err) {
    const jobId = 'jobId' in msg ? msg.jobId : -1;
    ctx.postMessage({
      type: 'error',
      jobId,
      message: err instanceof Error ? err.message : 'Worker processing failed',
    });
  }
};

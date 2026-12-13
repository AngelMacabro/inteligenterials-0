import { generatePbrMaps, type AiDepthInput, type PbrPipelineCache } from './pbrPipeline';
import type { TransferableMaps, WorkerResponse } from './pbrWorker';
import type { GeneratedMaps, MaterialParams, MeshBakeInput } from './types';

function hydrateMaps(
  source: Uint8ClampedArray,
  t: TransferableMaps
): GeneratedMaps {
  return {
    width: t.width,
    height: t.height,
    hasAlpha: Boolean(t.hasAlpha),
    hasEmissive: Boolean(t.hasEmissive),
    source,
    albedo: new Uint8ClampedArray(t.albedo),
    normal: new Uint8ClampedArray(t.normal),
    heightMap: new Uint8ClampedArray(t.heightMap),
    height16: t.height16 ? new Uint16Array(t.height16) : undefined,
    roughness: new Uint8ClampedArray(t.roughness),
    metallic: new Uint8ClampedArray(t.metallic),
    ao: new Uint8ClampedArray(t.ao),
    curvature: new Uint8ClampedArray(t.curvature),
    orm: new Uint8ClampedArray(t.orm),
    emissive: new Uint8ClampedArray(t.emissive),
  };
}

export class PbrWorkerClient {
  private worker: Worker | null = null;
  private sourceId = 0;
  private currentSourceRgba: Uint8ClampedArray | null = null;
  private currentWidth = 0;
  private currentHeight = 0;
  private currentAiDepth: AiDepthInput | null = null;
  private currentMeshBake: MeshBakeInput | null = null;

  private nextJobId = 1;
  private previewInFlight = false;
  private pendingPreview: {
    params: MaterialParams;
    resolve: (res: { maps: GeneratedMaps; computeTimeMs: number } | null) => void;
  } | null = null;

  private activePreviewJob: {
    jobId: number;
    sourceRef: Uint8ClampedArray;
    resolve: (res: { maps: GeneratedMaps; computeTimeMs: number } | null) => void;
  } | null = null;

  private exportResolvers = new Map<
    number,
    {
      sourceRef: Uint8ClampedArray;
      resolve: (maps: GeneratedMaps) => void;
      reject: (err: Error) => void;
    }
  >();

  private syncCache: PbrPipelineCache = {};

  constructor(workerFactory?: () => Worker) {
    if (workerFactory) {
      this.worker = workerFactory();
    } else if (typeof Worker !== 'undefined') {
      try {
        this.worker = new Worker(new URL('./pbrWorker.ts', import.meta.url), {
          type: 'module',
        });
      } catch {
        this.worker = null;
      }
    }

    if (this.worker) {
      this.worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
        this.handleMessage(ev.data);
      };
      this.worker.onerror = (ev: ErrorEvent) => {
        const err = new Error(ev.message || 'PBR worker crashed');
        if (this.activePreviewJob) {
          this.activePreviewJob.resolve(null);
          this.activePreviewJob = null;
        }
        this.previewInFlight = false;
        this.exportResolvers.forEach(({ reject }) => reject(err));
        this.exportResolvers.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
  }

  private handleMessage(msg: WorkerResponse): void {
    if (msg.type === 'result') {
      if (this.activePreviewJob && this.activePreviewJob.jobId === msg.jobId) {
        const { sourceRef, resolve } = this.activePreviewJob;
        this.activePreviewJob = null;
        this.previewInFlight = false;
        resolve({
          maps: hydrateMaps(sourceRef, msg.maps),
          computeTimeMs: msg.computeTimeMs,
        });
      } else {
        this.previewInFlight = false;
      }
      this.flushPendingPreview();
      return;
    }

    if (msg.type === 'cancelled') {
      if (this.activePreviewJob && this.activePreviewJob.jobId === msg.jobId) {
        this.activePreviewJob.resolve(null);
        this.activePreviewJob = null;
      }
      this.previewInFlight = false;
      this.flushPendingPreview();
      return;
    }

    if (msg.type === 'exportResult') {
      const entry = this.exportResolvers.get(msg.jobId);
      if (entry) {
        this.exportResolvers.delete(msg.jobId);
        entry.resolve(hydrateMaps(entry.sourceRef, msg.maps));
      }
      return;
    }

    if (msg.type === 'error') {
      if (this.activePreviewJob && this.activePreviewJob.jobId === msg.jobId) {
        const { resolve } = this.activePreviewJob;
        this.activePreviewJob = null;
        this.previewInFlight = false;
        resolve(null);
        this.flushPendingPreview();
      }
      const exp = this.exportResolvers.get(msg.jobId);
      if (exp) {
        this.exportResolvers.delete(msg.jobId);
        exp.reject(new Error(msg.message));
      }
    }
  }

  private flushPendingPreview(): void {
    if (this.previewInFlight || !this.pendingPreview || !this.worker || !this.currentSourceRgba) {
      return;
    }
    const next = this.pendingPreview;
    this.pendingPreview = null;
    this.dispatchPreview(next.params, next.resolve);
  }

  private dispatchPreview(
    params: MaterialParams,
    resolve: (res: { maps: GeneratedMaps; computeTimeMs: number } | null) => void
  ): void {
    if (!this.worker || !this.currentSourceRgba) {
      resolve(null);
      return;
    }
    const jobId = this.nextJobId++;
    this.previewInFlight = true;
    this.activePreviewJob = {
      jobId,
      sourceRef: this.currentSourceRgba,
      resolve,
    };
    this.worker.postMessage({
      type: 'generate',
      jobId,
      sourceId: this.sourceId,
      params,
    });
  }

  setSource(sourceRgba: Uint8ClampedArray, width: number, height: number): void {
    this.sourceId++;
    this.currentSourceRgba = sourceRgba;
    this.currentWidth = width;
    this.currentHeight = height;
    this.currentAiDepth = null;
    this.syncCache = {};

    if (this.pendingPreview) {
      this.pendingPreview.resolve(null);
      this.pendingPreview = null;
    }

    if (this.activePreviewJob) {
      this.activePreviewJob.resolve(null);
      this.activePreviewJob = null;
    }

    if (this.worker) {
      const copy = sourceRgba.slice();
      this.worker.postMessage(
        {
          type: 'setSource',
          sourceId: this.sourceId,
          width,
          height,
          buffer: copy.buffer,
        },
        [copy.buffer]
      );
    }
  }

  setAiDepth(aiDepth: AiDepthInput | null): void {
    this.currentAiDepth = aiDepth;
    if (this.worker) {
      if (aiDepth) {
        const copy = aiDepth.data.slice();
        this.worker.postMessage(
          {
            type: 'setAiDepth',
            sourceId: this.sourceId,
            width: aiDepth.width,
            height: aiDepth.height,
            buffer: copy.buffer,
          },
          [copy.buffer]
        );
      } else {
        this.worker.postMessage({
          type: 'setAiDepth',
          sourceId: this.sourceId,
          width: 0,
          height: 0,
          buffer: null,
        });
      }
    }
  }

  setMeshBake(meshBake: MeshBakeInput | null): void {
    this.currentMeshBake = meshBake;
    if (this.worker) {
      if (meshBake) {
        const copy = meshBake.data.slice();
        this.worker.postMessage(
          {
            type: 'setMeshBake',
            width: meshBake.width,
            height: meshBake.height,
            buffer: copy.buffer,
          },
          [copy.buffer]
        );
      } else {
        this.worker.postMessage({
          type: 'setMeshBake',
          width: 0,
          height: 0,
          buffer: null,
        });
      }
    }
  }

  generatePreview(
    params: MaterialParams
  ): Promise<{ maps: GeneratedMaps; computeTimeMs: number } | null> {
    if (!this.currentSourceRgba) {
      return Promise.resolve(null);
    }

    if (!this.worker) {
      const t0 = performance.now();
      const maps = generatePbrMaps(
        this.currentSourceRgba,
        this.currentWidth,
        this.currentHeight,
        params,
        this.syncCache,
        this.currentAiDepth,
        this.currentMeshBake
      );
      return Promise.resolve({
        maps,
        computeTimeMs: Math.round(performance.now() - t0),
      });
    }

    return new Promise((resolve) => {
      if (this.previewInFlight) {
        if (this.pendingPreview) {
          this.pendingPreview.resolve(null);
        }
        this.pendingPreview = { params, resolve };
      } else {
        this.dispatchPreview(params, resolve);
      }
    });
  }

  generateExport(
    sourceRgba: Uint8ClampedArray,
    width: number,
    height: number,
    params: MaterialParams,
    aiDepth: AiDepthInput | null = null,
    meshBake: MeshBakeInput | null = null
  ): Promise<GeneratedMaps> {
    if (!this.worker) {
      return Promise.resolve(
        generatePbrMaps(sourceRgba, width, height, params, undefined, aiDepth, meshBake)
      );
    }

    const jobId = this.nextJobId++;
    const copy = sourceRgba.slice();
    const aiCopy = aiDepth ? aiDepth.data.slice() : null;
    const meshCopy = meshBake ? meshBake.data.slice() : null;
    const transfers: Transferable[] = [copy.buffer];
    if (aiCopy) transfers.push(aiCopy.buffer);
    if (meshCopy) transfers.push(meshCopy.buffer);

    return new Promise((resolve, reject) => {
      this.exportResolvers.set(jobId, { sourceRef: sourceRgba, resolve, reject });
      this.worker!.postMessage(
        {
          type: 'export',
          jobId,
          width,
          height,
          buffer: copy.buffer,
          aiDepthWidth: aiDepth?.width,
          aiDepthHeight: aiDepth?.height,
          aiDepthBuffer: aiCopy?.buffer,
          meshBakeWidth: meshBake?.width,
          meshBakeHeight: meshBake?.height,
          meshBakeBuffer: meshCopy?.buffer,
          params,
        },
        transfers
      );
    });
  }

  dispose(): void {
    if (this.pendingPreview) {
      this.pendingPreview.resolve(null);
      this.pendingPreview = null;
    }

    if (this.activePreviewJob) {
      this.activePreviewJob.resolve(null);
      this.activePreviewJob = null;
    }
    this.exportResolvers.forEach(({ reject }) => reject(new Error('Worker disposed')));
    this.exportResolvers.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

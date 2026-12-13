import { env, pipeline, RawImage } from '@huggingface/transformers';
import {
  buildToroidalPaddedRgba,
  detrendDepthField,
  extractCroppedNormalizedDepth,
  fuseDualPassSeamlessDepth,
  normalizeDepthField,
  shiftRgbaToroidal,
} from './aiDepthUtils';
import type { SeamlessAxis } from './types';

export interface AiDepthRequest {
  type: 'estimate';
  jobId: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  seamless: boolean;
  seamlessAxis: SeamlessAxis;
}

export type AiDepthResponse =
  | {
      type: 'progress';
      jobId: number;
      progress: number;
      message?: string;
    }
  | {
      type: 'result';
      jobId: number;
      width: number;
      height: number;
      backend: 'webgpu' | 'wasm';
      buffer: ArrayBuffer;
    }
  | {
      type: 'error';
      jobId: number;
      message: string;
    };

env.allowLocalModels = false;
env.useBrowserCache = true;

type DepthEstimator = (
  image: RawImage
) => Promise<{
  depth: {
    data: ArrayLike<number>;
    width: number;
    height: number;
  };
}>;

let estimatorPromise: Promise<{
  estimator: DepthEstimator;
  backend: 'webgpu' | 'wasm';
}> | null = null;

async function hasWebGpuAdapter(): Promise<boolean> {
  try {
    const nav = self.navigator as unknown as {
      gpu?: { requestAdapter: () => Promise<unknown | null> };
    };
    if (!nav?.gpu) return false;
    const adapter = await nav.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

function getEstimator(
  onProgress: (pct: number, msg?: string) => void
): Promise<{ estimator: DepthEstimator; backend: 'webgpu' | 'wasm' }> {
  if (estimatorPromise) return estimatorPromise;

  estimatorPromise = (async () => {
    const preferWebGpu = await hasWebGpuAdapter();
    const modelId = 'onnx-community/depth-anything-v2-small';

    const progressCallback = (info: {
      status?: string;
      progress?: number;
      file?: string;
    }) => {
      if (typeof info.progress === 'number') {
        onProgress(Math.max(0, Math.min(100, Math.round(info.progress))), info.file);
      } else if (info.status) {
        onProgress(0, info.status);
      }
    };

    if (preferWebGpu) {
      try {
        const pipe = await pipeline('depth-estimation', modelId, {
          device: 'webgpu',
          dtype: 'q8',
          progress_callback: progressCallback,
        });
        return {
          estimator: pipe as unknown as DepthEstimator,
          backend: 'webgpu' as const,
        };
      } catch {
        // Fallback smoothly to WASM if WebGPU backend fails
      }
    }

    const pipe = await pipeline('depth-estimation', modelId, {
      device: 'wasm',
      dtype: 'q8',
      progress_callback: progressCallback,
    });
    return {
      estimator: pipe as unknown as DepthEstimator,
      backend: 'wasm' as const,
    };
  })().catch((err) => {
    estimatorPromise = null;
    throw err;
  });

  return estimatorPromise;
}

const ctx = self as unknown as {
  onmessage: ((ev: MessageEvent<AiDepthRequest>) => void) | null;
  postMessage: (msg: AiDepthResponse, transfer?: Transferable[]) => void;
};

async function runSinglePass(
  estimator: DepthEstimator,
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  padRatio: number
): Promise<Float32Array> {
  const padResult =
    padRatio > 0
      ? buildToroidalPaddedRgba(rgba, w, h, padRatio)
      : { data: rgba, width: w, height: h, padX: 0, padY: 0 };

  const rawImg = new RawImage(padResult.data, padResult.width, padResult.height, 4);
  const output = await estimator(rawImg);

  return extractCroppedNormalizedDepth(
    output.depth.data,
    output.depth.width,
    output.depth.height,
    padResult.padX,
    padResult.padY,
    w,
    h,
    w,
    h
  );
}

ctx.onmessage = async (ev: MessageEvent<AiDepthRequest>) => {
  const msg = ev.data;
  if (msg.type !== 'estimate') return;

  try {
    const rgba = new Uint8ClampedArray(msg.buffer);
    const { estimator, backend } = await getEstimator((progress, message) => {
      ctx.postMessage({ type: 'progress', jobId: msg.jobId, progress, message });
    });

    let depthField: Float32Array;
    if (msg.seamless) {
      const axis: SeamlessAxis = msg.seamlessAxis ?? 'xy';
      ctx.postMessage({ type: 'progress', jobId: msg.jobId, progress: 100, message: '1/2' });
      const passA = await runSinglePass(estimator, rgba, msg.width, msg.height, 0.125);

      const shiftX = axis !== 'y' ? Math.floor(msg.width / 2) : 0;
      const shiftY = axis !== 'x' ? Math.floor(msg.height / 2) : 0;
      const shiftedRgba = shiftRgbaToroidal(rgba, msg.width, msg.height, shiftX, shiftY);

      ctx.postMessage({ type: 'progress', jobId: msg.jobId, progress: 100, message: '2/2' });
      const passB = await runSinglePass(estimator, shiftedRgba, msg.width, msg.height, 0.125);

      depthField = fuseDualPassSeamlessDepth(passA, passB, msg.width, msg.height, axis);
    } else {
      ctx.postMessage({ type: 'progress', jobId: msg.jobId, progress: 100 });
      const raw = await runSinglePass(estimator, rgba, msg.width, msg.height, 0);
      depthField = normalizeDepthField(detrendDepthField(raw, msg.width, msg.height));
    }

    const outBuffer = depthField.buffer as ArrayBuffer;
    ctx.postMessage(
      {
        type: 'result',
        jobId: msg.jobId,
        width: msg.width,
        height: msg.height,
        backend,
        buffer: outBuffer,
      },
      [outBuffer]
    );
  } catch (err) {
    ctx.postMessage({
      type: 'error',
      jobId: msg.jobId,
      message: err instanceof Error ? err.message : 'AI depth estimation failed',
    });
  }
};

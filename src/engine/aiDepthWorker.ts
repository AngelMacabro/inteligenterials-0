import { env, pipeline, RawImage } from '@huggingface/transformers';
import {
  buildToroidalPaddedRgba,
  extractCroppedNormalizedDepth,
} from './aiDepthUtils';

export interface AiDepthRequest {
  type: 'estimate';
  jobId: number;
  width: number;
  height: number;
  buffer: ArrayBuffer;
  seamless: boolean;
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

ctx.onmessage = async (ev: MessageEvent<AiDepthRequest>) => {
  const msg = ev.data;
  if (msg.type !== 'estimate') return;

  try {
    const rgba = new Uint8ClampedArray(msg.buffer);
    const { estimator, backend } = await getEstimator((progress, message) => {
      ctx.postMessage({ type: 'progress', jobId: msg.jobId, progress, message });
    });

    ctx.postMessage({ type: 'progress', jobId: msg.jobId, progress: 100 });

    const padResult = msg.seamless
      ? buildToroidalPaddedRgba(rgba, msg.width, msg.height, 0.125)
      : { data: rgba, width: msg.width, height: msg.height, padX: 0, padY: 0 };

    const rawImg = new RawImage(padResult.data, padResult.width, padResult.height, 4);
    const output = await estimator(rawImg);

    const depthField = extractCroppedNormalizedDepth(
      output.depth.data,
      output.depth.width,
      output.depth.height,
      padResult.padX,
      padResult.padY,
      msg.width,
      msg.height,
      msg.width,
      msg.height
    );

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

import type { AiDepthResponse } from './aiDepthWorker';
import type { SeamlessAxis } from './types';

export interface AiDepthResult {
  data: Float32Array;
  width: number;
  height: number;
  backend: 'webgpu' | 'wasm';
}

export class AiDepthClient {
  private worker: Worker | null = null;
  private nextJobId = 1;
  private jobs = new Map<
    number,
    {
      onProgress?: (progress: number, message?: string) => void;
      resolve: (res: AiDepthResult) => void;
      reject: (err: Error) => void;
    }
  >();

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') {
      throw new Error('Web Workers are not supported in this environment');
    }
    this.worker = new Worker(new URL('./aiDepthWorker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker.onmessage = (ev: MessageEvent<AiDepthResponse>) => {
      const msg = ev.data;
      const entry = this.jobs.get(msg.jobId);
      if (!entry) return;

      if (msg.type === 'progress') {
        entry.onProgress?.(msg.progress, msg.message);
        return;
      }

      this.jobs.delete(msg.jobId);
      if (msg.type === 'result') {
        entry.resolve({
          data: new Float32Array(msg.buffer),
          width: msg.width,
          height: msg.height,
          backend: msg.backend,
        });
      } else {
        entry.reject(new Error(msg.message));
      }
    };
    return this.worker;
  }

  estimateDepth(
    rgba: Uint8ClampedArray,
    width: number,
    height: number,
    seamless: boolean,
    seamlessAxis: SeamlessAxis = 'xy',
    onProgress?: (progress: number, message?: string) => void
  ): Promise<AiDepthResult> {
    const worker = this.ensureWorker();
    const jobId = this.nextJobId++;
    const copy = rgba.slice();

    return new Promise((resolve, reject) => {
      this.jobs.set(jobId, { onProgress, resolve, reject });
      worker.postMessage(
        {
          type: 'estimate',
          jobId,
          width,
          height,
          buffer: copy.buffer,
          seamless,
          seamlessAxis,
        },
        [copy.buffer]
      );
    });
  }

  dispose(): void {
    this.jobs.forEach(({ reject }) => reject(new Error('AI Depth client disposed')));
    this.jobs.clear();
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}

import { clamp01, wrapIndex } from './filters';

export interface ToroidalPadResult {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  padX: number;
  padY: number;
}

/**
 * Pads an RGBA image toroidally on all 4 sides so monocular AI depth models
 * produce seamlessly continuous depth maps across tile borders.
 */
export function buildToroidalPaddedRgba(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  padRatio = 0.125
): ToroidalPadResult {
  const padX = Math.max(4, Math.round(w * padRatio));
  const padY = Math.max(4, Math.round(h * padRatio));
  const pw = w + padX * 2;
  const ph = h + padY * 2;
  const out = new Uint8ClampedArray(pw * ph * 4);

  for (let y = 0; y < ph; y++) {
    const sy = wrapIndex(y - padY, h);
    const dstRow = y * pw;
    const srcRow = sy * w;
    for (let x = 0; x < pw; x++) {
      const sx = wrapIndex(x - padX, w);
      const dstIdx = (dstRow + x) * 4;
      const srcIdx = (srcRow + sx) * 4;
      out[dstIdx] = rgba[srcIdx];
      out[dstIdx + 1] = rgba[srcIdx + 1];
      out[dstIdx + 2] = rgba[srcIdx + 2];
      out[dstIdx + 3] = rgba[srcIdx + 3];
    }
  }

  return { data: out, width: pw, height: ph, padX, padY };
}

/**
 * Bilinearly resamples a normalized Float32Array field from (srcW, srcH) to (dstW, dstH).
 */
export function resampleFloatField(
  src: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Float32Array {
  if (srcW === dstW && srcH === dstH) {
    return src;
  }
  const out = new Float32Array(dstW * dstH);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y++) {
    const gy = (y + 0.5) * scaleY - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(gy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, gy - Math.floor(gy)));

    const row = y * dstW;
    const r0 = y0 * srcW;
    const r1 = y1 * srcW;

    for (let x = 0; x < dstW; x++) {
      const gx = (x + 0.5) * scaleX - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(gx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, gx - Math.floor(gx)));

      const v00 = src[r0 + x0];
      const v10 = src[r0 + x1];
      const v01 = src[r1 + x0];
      const v11 = src[r1 + x1];

      const vx0 = v00 + (v10 - v00) * fx;
      const vx1 = v01 + (v11 - v01) * fx;
      out[row + x] = vx0 + (vx1 - vx0) * fy;
    }
  }

  return out;
}

/**
 * Crops the unpadded interior region of a model depth output, normalizes it to [0, 1],
 * and bilinearly resamples to (outW, outH).
 */
export function extractCroppedNormalizedDepth(
  depthData: ArrayLike<number>,
  depthW: number,
  depthH: number,
  padX: number,
  padY: number,
  origW: number,
  origH: number,
  outW: number,
  outH: number
): Float32Array {
  const paddedW = origW + padX * 2;
  const paddedH = origH + padY * 2;
  const ratioX = depthW / Math.max(1, paddedW);
  const ratioY = depthH / Math.max(1, paddedH);

  const cropX0 = Math.max(0, Math.round(padX * ratioX));
  const cropY0 = Math.max(0, Math.round(padY * ratioY));
  const cropW = Math.max(1, Math.min(depthW - cropX0, Math.round(origW * ratioX)));
  const cropH = Math.max(1, Math.min(depthH - cropY0, Math.round(origH * ratioY)));

  const cropped = new Float32Array(cropW * cropH);
  let minVal = Infinity;
  let maxVal = -Infinity;

  for (let y = 0; y < cropH; y++) {
    const srcRow = (cropY0 + y) * depthW + cropX0;
    const dstRow = y * cropW;
    for (let x = 0; x < cropW; x++) {
      const v = Number(depthData[srcRow + x]) || 0;
      cropped[dstRow + x] = v;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
  }

  const span = maxVal - minVal;
  if (span > 1e-6) {
    const invSpan = 1 / span;
    for (let i = 0; i < cropped.length; i++) {
      cropped[i] = clamp01((cropped[i] - minVal) * invSpan);
    }
  } else {
    cropped.fill(0.5);
  }

  return resampleFloatField(cropped, cropW, cropH, outW, outH);
}

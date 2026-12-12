import { applyMaskToRgba } from './maskProcessor';
import type { CropRect, MaskOutputMode } from './types';

export function resizeImageToRgba(
  source: HTMLImageElement | HTMLCanvasElement,
  targetSize: number
): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context');
  }

  const srcW =
    source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH =
    source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  // Center-crop to square if aspect ratio differs so textures remain cleanly tileable
  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2);
  const sy = Math.floor((srcH - side) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, side, side, 0, 0, targetSize, targetSize);

  const imgData = ctx.getImageData(0, 0, targetSize, targetSize);
  return imgData.data;
}

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Extracts a cropped, optionally rotated & masked region from source into a square canvas,
 * applying either Smart Patch Fill or Alpha Cutout.
 */
export function extractMaskedRegionCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  rect: CropRect,
  rotationDeg: number,
  maskCanvas: HTMLCanvasElement | null,
  hasCustomMask: boolean,
  mode: MaskOutputMode,
  invertMask: boolean,
  featherPx: number,
  maxOutSize = 1024
): HTMLCanvasElement {
  const srcW =
    source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH =
    source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  const cropPxW = Math.max(16, rect.w * srcW);
  const cropPxH = Math.max(16, rect.h * srcH);
  const outSize = Math.max(256, Math.min(maxOutSize, Math.round(Math.max(cropPxW, cropPxH))));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outSize;
  outCanvas.height = outSize;
  const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return outCanvas;

  const cx = (rect.x + rect.w * 0.5) * srcW;
  const cy = (rect.y + rect.h * 0.5) * srcH;
  const scaleX = outSize / cropPxW;
  const scaleY = outSize / cropPxH;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(outSize * 0.5, outSize * 0.5);
  ctx.scale(scaleX, scaleY);
  if (Math.abs(rotationDeg) > 0.01) {
    ctx.rotate((rotationDeg * Math.PI) / 180);
  }
  ctx.drawImage(source, -cx, -cy, srcW, srcH);
  ctx.restore();

  if (!hasCustomMask && !invertMask) {
    return outCanvas;
  }

  // Extract resampled mask matching exact same transform/crop
  const mCanvas = document.createElement('canvas');
  mCanvas.width = outSize;
  mCanvas.height = outSize;
  const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
  if (!mCtx) return outCanvas;

  if (maskCanvas && hasCustomMask) {
    mCtx.save();
    mCtx.imageSmoothingEnabled = true;
    mCtx.translate(outSize * 0.5, outSize * 0.5);
    mCtx.scale(scaleX, scaleY);
    if (Math.abs(rotationDeg) > 0.01) {
      mCtx.rotate((rotationDeg * Math.PI) / 180);
    }
    mCtx.drawImage(maskCanvas, -cx, -cy, srcW, srcH);
    mCtx.restore();
  } else {
    mCtx.fillStyle = '#ffffff';
    mCtx.fillRect(0, 0, outSize, outSize);
  }

  const mData = mCtx.getImageData(0, 0, outSize, outSize).data;
  const maskBuf = new Uint8Array(outSize * outSize);
  for (let i = 0; i < maskBuf.length; i++) {
    const raw = mData[i * 4 + 3] > 127 ? 255 : 0;
    maskBuf[i] = invertMask ? 255 - raw : raw;
  }

  const imgData = ctx.getImageData(0, 0, outSize, outSize);
  const processed = applyMaskToRgba(imgData.data, maskBuf, outSize, outSize, mode, featherPx);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(processed), outSize, outSize), 0, 0);

  return outCanvas;
}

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
  maxOutSize = 1024,
  stripRepeat = false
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

  // Compute tile counts along X/Y when Tubular Strip Repeat is enabled on elongated crops
  const aspect = cropPxW / cropPxH;
  let tilesX = 1;
  let tilesY = 1;
  if (stripRepeat && (aspect < 0.75 || aspect > 1.33)) {
    if (aspect < 1) {
      tilesX = Math.max(2, Math.min(6, Math.round(cropPxH / cropPxW)));
    } else {
      tilesY = Math.max(2, Math.min(6, Math.round(cropPxW / cropPxH)));
    }
  }

  const tileW = outSize / tilesX;
  const tileH = outSize / tilesY;
  const scaleX = tileW / cropPxW;
  const scaleY = tileH / cropPxH;

  const drawTiles = (
    targetCtx: CanvasRenderingContext2D,
    imgEl: HTMLImageElement | HTMLCanvasElement,
    isMask: boolean
  ) => {
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        const destX = tx * tileW;
        const destY = ty * tileH;
        targetCtx.save();
        targetCtx.beginPath();
        targetCtx.rect(destX, destY, tileW + 0.5, tileH + 0.5);
        targetCtx.clip();
        targetCtx.imageSmoothingEnabled = true;
        targetCtx.imageSmoothingQuality = 'high';
        targetCtx.translate(destX + tileW * 0.5, destY + tileH * 0.5);
        // Mirror alternating lateral tiles in stripRepeat mode so adjacent edges meet smoothly
        const mirrorX = tilesX > 1 && tx % 2 === 1 ? -1 : 1;
        const mirrorY = tilesY > 1 && ty % 2 === 1 ? -1 : 1;
        targetCtx.scale(scaleX * mirrorX, scaleY * mirrorY);
        if (Math.abs(rotationDeg) > 0.01) {
          targetCtx.rotate((rotationDeg * Math.PI) / 180);
        }
        if (isMask && !hasCustomMask) {
          targetCtx.fillStyle = '#ffffff';
          targetCtx.fillRect(-cropPxW * 0.5, -cropPxH * 0.5, cropPxW, cropPxH);
        } else {
          targetCtx.drawImage(imgEl, -cx, -cy, srcW, srcH);
        }
        targetCtx.restore();
      }
    }
  };

  drawTiles(ctx, source, false);

  if (!hasCustomMask && !invertMask) {
    return outCanvas;
  }

  // Extract resampled mask matching exact same transform/crop/tiles
  const mCanvas = document.createElement('canvas');
  mCanvas.width = outSize;
  mCanvas.height = outSize;
  const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });
  if (!mCtx) return outCanvas;

  if (maskCanvas && hasCustomMask) {
    drawTiles(mCtx, maskCanvas, true);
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

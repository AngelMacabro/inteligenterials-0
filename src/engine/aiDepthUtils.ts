import { clamp01, wrapIndex } from './filters';
import type { SeamlessAxis } from './types';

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

/**
 * Solves a 6x6 symmetric/dense linear system A*x = b using Gaussian elimination with partial pivoting.
 */
export function solveLinear6x6(A: Float64Array, b: Float64Array): Float64Array {
  const n = 6;
  const mat = new Float64Array(n * n);
  mat.set(A);
  const rhs = new Float64Array(n);
  rhs.set(b);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(mat[col * n + col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(mat[r * n + col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) {
      return new Float64Array(n);
    }
    if (pivotRow !== col) {
      for (let c = col; c < n; c++) {
        const tmp = mat[col * n + c];
        mat[col * n + c] = mat[pivotRow * n + c];
        mat[pivotRow * n + c] = tmp;
      }
      const tmpB = rhs[col];
      rhs[col] = rhs[pivotRow];
      rhs[pivotRow] = tmpB;
    }

    const invPivot = 1 / mat[col * n + col];
    for (let r = col + 1; r < n; r++) {
      const factor = mat[r * n + col] * invPivot;
      if (factor === 0) continue;
      for (let c = col; c < n; c++) {
        mat[r * n + c] -= factor * mat[col * n + c];
      }
      rhs[r] -= factor * rhs[col];
    }
  }

  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sum = rhs[r];
    for (let c = r + 1; c < n; c++) {
      sum -= mat[r * n + c] * x[c];
    }
    x[r] = sum / mat[r * n + r];
  }
  return x;
}

/**
 * Fits and removes a 2D quadratic trend surface z(u,v) = c0 + c1*u + c2*v + c3*u^2 + c4*v^2 + c5*u*v
 * to eliminate monocular perspective tilt and camera dome vignette while keeping local 3D relief intact.
 */
export function detrendDepthField(field: Float32Array, w: number, h: number): Float32Array {
  const n = 6;
  const A = new Float64Array(n * n);
  const b = new Float64Array(n);
  const basis = new Float64Array(n);
  const invW = w > 0 ? 1 / w : 1;
  const invH = h > 0 ? 1 / h : 1;

  for (let y = 0; y < h; y++) {
    const v = 2 * ((y + 0.5) * invH) - 1;
    const v2 = v * v;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const u = 2 * ((x + 0.5) * invW) - 1;
      const z = field[row + x];

      basis[0] = 1;
      basis[1] = u;
      basis[2] = v;
      basis[3] = u * u;
      basis[4] = v2;
      basis[5] = u * v;

      for (let i = 0; i < n; i++) {
        const bi = basis[i];
        b[i] += bi * z;
        const aRow = i * n;
        for (let j = i; j < n; j++) {
          A[aRow + j] += bi * basis[j];
        }
      }
    }
  }

  for (let i = 1; i < n; i++) {
    for (let j = 0; j < i; j++) {
      A[i * n + j] = A[j * n + i];
    }
  }

  const coeff = solveLinear6x6(A, b);
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const v = 2 * ((y + 0.5) * invH) - 1;
    const v2 = v * v;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const u = 2 * ((x + 0.5) * invW) - 1;
      const fit =
        coeff[0] +
        coeff[1] * u +
        coeff[2] * v +
        coeff[3] * u * u +
        coeff[4] * v2 +
        coeff[5] * u * v;
      out[row + x] = field[row + x] - fit;
    }
  }

  return out;
}

/**
 * Toroidally shifts an RGBA image so out(x, y) = src((x + shiftX) % w, (y + shiftY) % h).
 */
export function shiftRgbaToroidal(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  shiftX: number,
  shiftY: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = wrapIndex(y + shiftY, h);
    const dstRow = y * w;
    const srcRow = sy * w;
    for (let x = 0; x < w; x++) {
      const sx = wrapIndex(x + shiftX, w);
      const d4 = (dstRow + x) * 4;
      const s4 = (srcRow + sx) * 4;
      out[d4] = rgba[s4];
      out[d4 + 1] = rgba[s4 + 1];
      out[d4 + 2] = rgba[s4 + 2];
      out[d4 + 3] = rgba[s4 + 3];
    }
  }
  return out;
}

/**
 * Inverse-shifts a toroidal Float32Array field so out(x, y) = field((x - shiftX) % w, (y - shiftY) % h).
 */
export function unShiftFloatField(
  field: Float32Array,
  w: number,
  h: number,
  shiftX: number,
  shiftY: number
): Float32Array {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = wrapIndex(y - shiftY, h);
    const dstRow = y * w;
    const srcRow = sy * w;
    for (let x = 0; x < w; x++) {
      const sx = wrapIndex(x - shiftX, w);
      out[dstRow + x] = field[srcRow + sx];
    }
  }
  return out;
}

/**
 * Enforces exact toroidal equality on active tile seams using a zero-slope cosine ramp
 * so edges meet cleanly without derivative kinks.
 */
export function enforceToroidalContinuity(
  field: Float32Array,
  w: number,
  h: number,
  axis: SeamlessAxis
): Float32Array {
  const out = new Float32Array(field);

  if (axis !== 'y' && w > 1) {
    const invWm1 = 1 / (w - 1);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const diffX = out[row + w - 1] - out[row];
      if (Math.abs(diffX) > 1e-7) {
        for (let x = 0; x < w; x++) {
          out[row + x] += diffX * 0.5 * Math.cos(Math.PI * x * invWm1);
        }
      }
    }
  }

  if (axis !== 'x' && h > 1) {
    const invHm1 = 1 / (h - 1);
    for (let x = 0; x < w; x++) {
      const diffY = out[(h - 1) * w + x] - out[x];
      if (Math.abs(diffY) > 1e-7) {
        for (let y = 0; y < h; y++) {
          out[y * w + x] += diffY * 0.5 * Math.cos(Math.PI * y * invHm1);
        }
      }
    }
  }

  return out;
}

/**
 * Normalizes a Float32Array field to [0, 1].
 */
export function normalizeDepthField(field: Float32Array): Float32Array {
  const out = new Float32Array(field.length);
  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let i = 0; i < field.length; i++) {
    const v = field[i];
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }
  const span = maxVal - minVal;
  if (span > 1e-6) {
    const inv = 1 / span;
    for (let i = 0; i < field.length; i++) {
      out[i] = clamp01((field[i] - minVal) * inv);
    }
  } else {
    out.fill(0.5);
  }
  return out;
}

/**
 * Fuses two monocular depth passes (unshifted + half-shifted) after quadratic perspective
 * detrending, affine matching, smooth periodic cosine weighting, and exact edge closure.
 */
export function fuseDualPassSeamlessDepth(
  passA: Float32Array,
  passBShifted: Float32Array,
  w: number,
  h: number,
  axis: SeamlessAxis
): Float32Array {
  const count = w * h;
  const shiftX = axis !== 'y' ? Math.floor(w / 2) : 0;
  const shiftY = axis !== 'x' ? Math.floor(h / 2) : 0;

  const detA = detrendDepthField(passA, w, h);
  const detBShifted = detrendDepthField(passBShifted, w, h);
  const detB = unShiftFloatField(detBShifted, w, h, shiftX, shiftY);

  // Least-squares affine alignment: match detB scale/offset to detA before blending
  let meanA = 0;
  let meanB = 0;
  for (let i = 0; i < count; i++) {
    meanA += detA[i];
    meanB += detB[i];
  }
  meanA /= Math.max(1, count);
  meanB /= Math.max(1, count);

  let cov = 0;
  let varB = 0;
  for (let i = 0; i < count; i++) {
    const da = detA[i] - meanA;
    const db = detB[i] - meanB;
    cov += da * db;
    varB += db * db;
  }
  const rawAlpha = varB > 1e-8 ? cov / varB : 1;
  const alpha = Math.max(0.25, Math.min(4.0, rawAlpha));
  const beta = meanA - alpha * meanB;

  const blended = new Float32Array(count);
  const invW = w > 0 ? 1 / w : 1;
  const invH = h > 0 ? 1 / h : 1;

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) * invH;
    const sinV2 = Math.sin(Math.PI * v) ** 2;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) * invW;
      const sinU2 = Math.sin(Math.PI * u) ** 2;
      let wA: number;
      if (axis === 'y') {
        wA = sinV2;
      } else if (axis === 'x') {
        wA = sinU2;
      } else {
        const cosU2 = Math.cos(Math.PI * u) ** 2;
        const cosV2 = Math.cos(Math.PI * v) ** 2;
        const sA = sinU2 + sinV2;
        const sB = cosU2 + cosV2;
        wA = sA / (sA + sB);
      }

      const i = row + x;
      const bVal = alpha * detB[i] + beta;
      blended[i] = detA[i] * wA + bVal * (1 - wA);
    }
  }

  const closed = enforceToroidalContinuity(blended, w, h, axis);
  return normalizeDepthField(closed);
}

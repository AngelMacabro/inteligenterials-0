import { clamp01, lerp, smoothstep } from './filters';
import type { MaskOutputMode } from './types';

interface PyramidLevel {
  w: number;
  h: number;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  weight: Float32Array;
}

/**
 * Multi-resolution O(w * h) pull-push dilation.
 * Smoothly propagates valid RGB colors (mask > 127) into all empty pixels (mask <= 127),
 * eliminating black mipmap halos in alpha-cutout mode and providing smooth fill fallbacks.
 */
export function pullPushDilate(
  rgba: Uint8ClampedArray,
  mask: Uint8Array,
  w: number,
  h: number
): Uint8ClampedArray {
  const count = w * h;
  const r0 = new Float32Array(count);
  const g0 = new Float32Array(count);
  const b0 = new Float32Array(count);
  const w0 = new Float32Array(count);

  let validCount = 0;
  for (let i = 0; i < count; i++) {
    if (mask[i] > 127) {
      const i4 = i * 4;
      r0[i] = rgba[i4];
      g0[i] = rgba[i4 + 1];
      b0[i] = rgba[i4 + 2];
      w0[i] = 1;
      validCount++;
    }
  }

  if (validCount === 0 || validCount === count) {
    return new Uint8ClampedArray(rgba);
  }

  const levels: PyramidLevel[] = [{ w, h, r: r0, g: g0, b: b0, weight: w0 }];

  // Pull phase (downsample)
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const prev = levels[levels.length - 1];
    const nw = Math.max(1, Math.ceil(prev.w / 2));
    const nh = Math.max(1, Math.ceil(prev.h / 2));
    const nCount = nw * nh;
    const nr = new Float32Array(nCount);
    const ng = new Float32Array(nCount);
    const nb = new Float32Array(nCount);
    const nwt = new Float32Array(nCount);

    for (let y = 0; y < nh; y++) {
      const sy0 = y * 2;
      const sy1 = Math.min(prev.h - 1, sy0 + 1);
      for (let x = 0; x < nw; x++) {
        const sx0 = x * 2;
        const sx1 = Math.min(prev.w - 1, sx0 + 1);

        const idxs = [
          sy0 * prev.w + sx0,
          sy0 * prev.w + sx1,
          sy1 * prev.w + sx0,
          sy1 * prev.w + sx1,
        ];

        let sr = 0;
        let sg = 0;
        let sb = 0;
        let sw = 0;
        for (let k = 0; k < 4; k++) {
          const idx = idxs[k];
          const wt = prev.weight[idx];
          if (wt > 0) {
            sr += prev.r[idx] * wt;
            sg += prev.g[idx] * wt;
            sb += prev.b[idx] * wt;
            sw += wt;
          }
        }

        const dst = y * nw + x;
        if (sw > 0) {
          nr[dst] = sr / sw;
          ng[dst] = sg / sw;
          nb[dst] = sb / sw;
          nwt[dst] = 1;
        }
      }
    }

    levels.push({ w: nw, h: nh, r: nr, g: ng, b: nb, weight: nwt });
  }

  // Push phase (upsample into empty pixels)
  for (let l = levels.length - 2; l >= 0; l--) {
    const cur = levels[l];
    const parent = levels[l + 1];

    for (let y = 0; y < cur.h; y++) {
      const py = Math.min(parent.h - 1, y >> 1);
      const row = y * cur.w;
      const pRow = py * parent.w;
      for (let x = 0; x < cur.w; x++) {
        const idx = row + x;
        if (cur.weight[idx] <= 0) {
          const px = Math.min(parent.w - 1, x >> 1);
          const pIdx = pRow + px;
          if (parent.weight[pIdx] > 0) {
            cur.r[idx] = parent.r[pIdx];
            cur.g[idx] = parent.g[pIdx];
            cur.b[idx] = parent.b[pIdx];
            cur.weight[idx] = 1;
          }
        }
      }
    }
  }

  const out = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    const i4 = i * 4;
    out[i4] = Math.round(r0[i]);
    out[i4 + 1] = Math.round(g0[i]);
    out[i4 + 2] = Math.round(b0[i]);
    out[i4 + 3] = rgba[i4 + 3];
  }
  return out;
}

/**
 * Two-pass chamfer distance transform (distance in pixels outside valid mask).
 */
export function computeChamferDistance(
  mask: Uint8Array,
  w: number,
  h: number,
  insideZero = true
): Float32Array {
  const count = w * h;
  const dist = new Float32Array(count);
  const INF = 1e6;

  for (let i = 0; i < count; i++) {
    const inMask = mask[i] > 127;
    dist[i] = (insideZero ? inMask : !inMask) ? 0 : INF;
  }

  const diag = 1.41421356;

  // Forward pass
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[i - 1] + 1);
      if (y > 0) {
        d = Math.min(d, dist[i - w] + 1);
        if (x > 0) d = Math.min(d, dist[i - w - 1] + diag);
        if (x + 1 < w) d = Math.min(d, dist[i - w + 1] + diag);
      }
      dist[i] = d;
    }
  }

  // Backward pass
  for (let y = h - 1; y >= 0; y--) {
    const row = y * w;
    for (let x = w - 1; x >= 0; x--) {
      const i = row + x;
      let d = dist[i];
      if (d === 0) continue;
      if (x + 1 < w) d = Math.min(d, dist[i + 1] + 1);
      if (y + 1 < h) {
        d = Math.min(d, dist[i + w] + 1);
        if (x + 1 < w) d = Math.min(d, dist[i + w + 1] + diag);
        if (x > 0) d = Math.min(d, dist[i + w - 1] + diag);
      }
      dist[i] = d;
    }
  }

  return dist;
}

function reflectCoord(v: number, size: number): number {
  if (size <= 1) return 0;
  const period = size * 2 - 2;
  let m = ((v % period) + period) % period;
  if (m >= size) m = period - m;
  return m;
}

/**
 * Applies a binary/grayscale mask onto RGBA pixels using either:
 * - 'fill': Smart Patch Fill (synthesizes valid interior patches into exterior regions for seamless PBR)
 * - 'alpha': Alpha Cutout (preserves exact silhouette in Alpha + edge-padded RGB to prevent dark halos)
 */
export function applyMaskToRgba(
  rgba: Uint8ClampedArray,
  mask: Uint8Array,
  w: number,
  h: number,
  mode: MaskOutputMode,
  featherPx = 2
): Uint8ClampedArray {
  const count = w * h;
  let validCount = 0;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (mask[row + x] > 127) {
        validCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (validCount === 0) {
    return new Uint8ClampedArray(rgba);
  }

  if (validCount === count) {
    const out = new Uint8ClampedArray(rgba);
    for (let i = 0; i < count; i++) {
      out[i * 4 + 3] = 255;
    }
    return out;
  }

  const dilated = pullPushDilate(rgba, mask, w, h);

  if (mode === 'alpha') {
    const out = new Uint8ClampedArray(count * 4);
    const distOut = featherPx > 0 ? computeChamferDistance(mask, w, h, true) : null;
    const distIn = featherPx > 0 ? computeChamferDistance(mask, w, h, false) : null;

    for (let i = 0; i < count; i++) {
      const i4 = i * 4;
      const inMask = mask[i] > 127;
      out[i4] = inMask ? rgba[i4] : dilated[i4];
      out[i4 + 1] = inMask ? rgba[i4 + 1] : dilated[i4 + 1];
      out[i4 + 2] = inMask ? rgba[i4 + 2] : dilated[i4 + 2];

      if (distOut && distIn && featherPx > 0) {
        const signed = distIn[i] - distOut[i];
        const a = clamp01(0.5 + signed / (featherPx * 2));
        out[i4 + 3] = Math.round(a * 255);
      } else {
        out[i4 + 3] = mask[i];
      }
    }
    return out;
  }

  // 'fill' mode: Smart Patch Fill from valid interior bounding box
  const bw = Math.max(1, maxX - minX + 1);
  const bh = Math.max(1, maxY - minY + 1);
  const distOut = computeChamferDistance(mask, w, h, true);
  const blendSpan = Math.max(2, featherPx + 2);
  const out = new Uint8ClampedArray(count * 4);

  const offsets = [
    [0, 0],
    [Math.floor(bw * 0.37), Math.floor(bh * 0.23)],
    [Math.floor(bw * 0.61), Math.floor(bh * 0.53)],
    [Math.floor(bw * 0.19), Math.floor(bh * 0.71)],
  ];

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      const i4 = i * 4;

      if (mask[i] > 127) {
        out[i4] = rgba[i4];
        out[i4 + 1] = rgba[i4 + 1];
        out[i4 + 2] = rgba[i4 + 2];
        out[i4 + 3] = 255;
        continue;
      }

      let patchIdx = -1;
      for (let p = 0; p < offsets.length; p++) {
        const sx = minX + reflectCoord(x - minX + offsets[p][0], bw);
        const sy = minY + reflectCoord(y - minY + offsets[p][1], bh);
        const cand = sy * w + sx;
        if (mask[cand] > 127) {
          patchIdx = cand;
          break;
        }
      }

      const dR = dilated[i4];
      const dG = dilated[i4 + 1];
      const dB = dilated[i4 + 2];

      if (patchIdx >= 0) {
        const p4 = patchIdx * 4;
        const t = smoothstep(0, blendSpan, distOut[i]);
        out[i4] = Math.round(lerp(dR, rgba[p4], t));
        out[i4 + 1] = Math.round(lerp(dG, rgba[p4 + 1], t));
        out[i4 + 2] = Math.round(lerp(dB, rgba[p4 + 2], t));
      } else {
        out[i4] = dR;
        out[i4 + 1] = dG;
        out[i4 + 2] = dB;
      }
      out[i4 + 3] = 255;
    }
  }

  return out;
}

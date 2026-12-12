export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = Math.abs(edge1 - edge0) < 1e-6 ? 1e-6 : edge1 - edge0;
  const t = clamp01((x - edge0) / denom);
  return t * t * (3 - 2 * t);
}

export function wrapIndex(i: number, max: number): number {
  const m = i % max;
  return m < 0 ? m + max : m;
}

export function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  } else if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r / 255, g / 255, b / 255];
    }
  }
  return [0.5, 0.5, 0.5];
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  if (max === min) {
    return [0, 0, l];
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  h /= 6;
  return [h, s, l];
}

function hue2rgb(p: number, q: number, t: number): number {
  let tt = t;
  if (tt < 0) tt += 1;
  if (tt > 1) tt -= 1;
  if (tt < 1 / 6) return p + (q - p) * 6 * tt;
  if (tt < 1 / 2) return q;
  if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
  return p;
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s <= 0) {
    return [l, l, l];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    hue2rgb(p, q, h + 1 / 3),
    hue2rgb(p, q, h),
    hue2rgb(p, q, h - 1 / 3),
  ];
}

/**
 * Fast O(w * h) separable toroidal box blur using sliding window.
 * Wraps seamlessly across borders so tiled textures never develop edge artifacts.
 */
export function toroidalBoxBlur(
  src: Float32Array,
  w: number,
  h: number,
  radius: number,
  passes = 2
): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0 || w <= 1 || h <= 1) {
    return new Float32Array(src);
  }
  const effectiveR = Math.min(r, Math.floor(Math.min(w, h) / 2) - 1);
  if (effectiveR <= 0) {
    return new Float32Array(src);
  }

  const diameter = effectiveR * 2 + 1;
  const invDiameter = 1 / diameter;

  let current = new Float32Array(src);
  const temp = new Float32Array(w * h);
  const next = new Float32Array(w * h);

  for (let pass = 0; pass < passes; pass++) {
    // Horizontal pass
    for (let y = 0; y < h; y++) {
      const rowOffset = y * w;
      let sum = 0;
      for (let kx = -effectiveR; kx <= effectiveR; kx++) {
        sum += current[rowOffset + wrapIndex(kx, w)];
      }
      temp[rowOffset] = sum * invDiameter;

      for (let x = 1; x < w; x++) {
        const addX = wrapIndex(x + effectiveR, w);
        const remX = wrapIndex(x - effectiveR - 1, w);
        sum += current[rowOffset + addX] - current[rowOffset + remX];
        temp[rowOffset + x] = sum * invDiameter;
      }
    }

    // Vertical pass
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let ky = -effectiveR; ky <= effectiveR; ky++) {
        sum += temp[wrapIndex(ky, h) * w + x];
      }
      next[x] = sum * invDiameter;

      for (let y = 1; y < h; y++) {
        const addY = wrapIndex(y + effectiveR, h);
        const remY = wrapIndex(y - effectiveR - 1, h);
        sum += temp[addY * w + x] - temp[remY * w + x];
        next[y * w + x] = sum * invDiameter;
      }
    }

    current.set(next);
  }

  return current;
}

function hash2D(ix: number, iy: number, seed: number): number {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  n = n ^ (n >>> 16);
  return (n >>> 0) / 4294967295;
}

/**
 * Generates deterministic, 100% seamlessly tileable periodic value noise in [0, 1].
 */
export function toroidalTileableNoise(
  w: number,
  h: number,
  period: number,
  seed = 1337
): Float32Array {
  const p = Math.max(2, Math.round(period));
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const gy = (y / h) * p;
    const y0 = Math.floor(gy) % p;
    const y1 = (y0 + 1) % p;
    const fy = gy - Math.floor(gy);
    const sy = fy * fy * (3 - 2 * fy);

    for (let x = 0; x < w; x++) {
      const gx = (x / w) * p;
      const x0 = Math.floor(gx) % p;
      const x1 = (x0 + 1) % p;
      const fx = gx - Math.floor(gx);
      const sx = fx * fx * (3 - 2 * fx);

      const n00 = hash2D(x0, y0, seed);
      const n10 = hash2D(x1, y0, seed);
      const n01 = hash2D(x0, y1, seed);
      const n11 = hash2D(x1, y1, seed);

      const nx0 = n00 + (n10 - n00) * sx;
      const nx1 = n01 + (n11 - n01) * sx;
      out[y * w + x] = nx0 + (nx1 - nx0) * sy;
    }
  }

  return out;
}

function fadeQuintic(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function gradDot2D(ix: number, iy: number, dx: number, dy: number, seed: number): number {
  const angle = hash2D(ix, iy, seed) * Math.PI * 2;
  return Math.cos(angle) * dx + Math.sin(angle) * dy;
}

function sampleToroidalGradient(
  u: number,
  v: number,
  px: number,
  py: number,
  seed: number
): number {
  const uu = ((u % 1) + 1) % 1;
  const vv = ((v % 1) + 1) % 1;
  const gx = uu * px;
  const gy = vv * py;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;

  const ix0 = ((x0 % px) + px) % px;
  const iy0 = ((y0 % py) + py) % py;
  const ix1 = (ix0 + 1) % px;
  const iy1 = (iy0 + 1) % py;

  const n00 = gradDot2D(ix0, iy0, fx, fy, seed);
  const n10 = gradDot2D(ix1, iy0, fx - 1, fy, seed);
  const n01 = gradDot2D(ix0, iy1, fx, fy - 1, seed);
  const n11 = gradDot2D(ix1, iy1, fx - 1, fy - 1, seed);

  const sx = fadeQuintic(fx);
  const sy = fadeQuintic(fy);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  const val = nx0 + (nx1 - nx0) * sy;

  return clamp01(val * 0.70710678 + 0.5);
}

/**
 * Generates smooth C2-continuous, 100% seamlessly tileable 2D gradient (Perlin) noise in [0, 1].
 */
export function toroidalGradientNoise(
  w: number,
  h: number,
  period: number,
  seed = 1337
): Float32Array {
  const p = Math.max(2, Math.round(period));
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      out[row + x] = sampleToroidalGradient(x / w, v, p, p, seed);
    }
  }
  return out;
}

/**
 * Generates multi-octave seamlessly tileable fractal Brownian motion (fBm) in [0, 1].
 */
export function toroidalFbm(
  w: number,
  h: number,
  basePeriod: number,
  octaves = 4,
  seed = 1337
): Float32Array {
  const baseP = Math.max(2, Math.round(basePeriod));
  const out = new Float32Array(w * h);
  let amp = 0.5;
  let norm = 0;
  let period = baseP;

  for (let o = 0; o < octaves; o++) {
    const oSeed = seed + o * 101;
    for (let y = 0; y < h; y++) {
      const v = y / h;
      const row = y * w;
      for (let x = 0; x < w; x++) {
        out[row + x] += sampleToroidalGradient(x / w, v, period, period, oSeed) * amp;
      }
    }
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }

  const invNorm = 1 / Math.max(1e-6, norm);
  for (let i = 0; i < out.length; i++) {
    out[i] = clamp01(out[i] * invNorm);
  }
  return out;
}

/**
 * Generates organically domain-warped fBm in [0, 1], ideal for puddles, moss, patina, and rust.
 */
export function toroidalDomainWarpedFbm(
  w: number,
  h: number,
  basePeriod: number,
  octaves = 3,
  warpStrength = 0.35,
  seed = 404
): Float32Array {
  const baseP = Math.max(2, Math.round(basePeriod));
  const warpP = Math.max(2, Math.round(baseP * 0.75));
  const out = new Float32Array(w * h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const wx = (sampleToroidalGradient(u, v, warpP, warpP, seed + 17) - 0.5) * warpStrength;
      const wy = (sampleToroidalGradient(u, v, warpP, warpP, seed + 53) - 0.5) * warpStrength;

      let sum = 0;
      let amp = 0.5;
      let norm = 0;
      let p = baseP;
      for (let o = 0; o < octaves; o++) {
        sum += sampleToroidalGradient(u + wx, v + wy, p, p, seed + 101 * (o + 1)) * amp;
        norm += amp;
        amp *= 0.5;
        p *= 2;
      }
      out[row + x] = clamp01(sum / norm);
    }
  }

  return out;
}

/**
 * Generates seamlessly tileable Worley/Voronoi cellular distance noise ('f1' or 'edge' F2-F1) in [0, 1].
 */
export function toroidalWorleyNoise(
  w: number,
  h: number,
  cells: number,
  mode: 'f1' | 'edge' = 'f1',
  seed = 2027
): Float32Array {
  const c = Math.max(2, Math.round(cells));
  const ptsX = new Float32Array(c * c);
  const ptsY = new Float32Array(c * c);

  for (let gy = 0; gy < c; gy++) {
    for (let gx = 0; gx < c; gx++) {
      const idx = gy * c + gx;
      ptsX[idx] = gx + 0.1 + hash2D(gx, gy, seed) * 0.8;
      ptsY[idx] = gy + 0.1 + hash2D(gx, gy, seed + 79) * 0.8;
    }
  }

  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = (y / h) * c;
    const cy = Math.floor(v);
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const u = (x / w) * c;
      const cx = Math.floor(u);

      let d1 = 999;
      let d2 = 999;

      for (let oy = -1; oy <= 1; oy++) {
        const ny = (((cy + oy) % c) + c) % c;
        const shiftY = cy + oy - ny;
        for (let ox = -1; ox <= 1; ox++) {
          const nx = (((cx + ox) % c) + c) % c;
          const shiftX = cx + ox - nx;
          const idx = ny * c + nx;
          const px = ptsX[idx] + shiftX;
          const py = ptsY[idx] + shiftY;
          const dist = Math.hypot(u - px, v - py);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }

      if (mode === 'edge') {
        out[row + x] = clamp01(1 - (d2 - d1) * 1.8);
      } else {
        out[row + x] = clamp01(d1 * 1.15);
      }
    }
  }

  return out;
}

/**
 * Generates seamlessly tileable directional brushed / scratch noise at any angle via toroidal LIC.
 */
export function toroidalAnisotropicNoise(
  w: number,
  h: number,
  scale: number,
  angleDeg: number,
  seed = 3001
): Float32Array {
  const freq = Math.max(6, Math.round(scale * 2.2));
  const baseNoise = toroidalGradientNoise(w, h, freq, seed);
  const fineNoise = toroidalTileableNoise(w, h, Math.min(256, freq * 2), seed + 41);

  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);

  const halfLen = Math.max(4, Math.round(Math.min(w, h) / 36));
  const stepCount = halfLen * 2 + 1;
  const offX = new Int32Array(stepCount);
  const offY = new Int32Array(stepCount);
  for (let i = -halfLen; i <= halfLen; i++) {
    offX[i + halfLen] = Math.round(i * dx);
    offY[i + halfLen] = Math.round(i * dy);
  }

  const out = new Float32Array(w * h);
  const invSteps = 1 / stepCount;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let s = 0; s < stepCount; s++) {
        const sx = wrapIndex(x + offX[s], w);
        const sy = wrapIndex(y + offY[s], h);
        const idx = sy * w + sx;
        acc += baseNoise[idx] * 0.65 + fineNoise[idx] * 0.35;
      }
      const avg = acc * invSteps;
      // Stretch contrast around 0.5 to turn smoothed streaks into crisp fibers/scratches
      out[row + x] = clamp01((avg - 0.5) * 3.8 + 0.5);
    }
  }

  return out;
}

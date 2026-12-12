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

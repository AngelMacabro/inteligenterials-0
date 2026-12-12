export type SampleTextureId = 'brick' | 'rusted-steel' | 'oak-wood' | 'cobblestone';

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return (s >>> 0) / 4294967296;
  };
}

function periodicNoise(x: number, y: number, period: number, seed: number): number {
  const hash = (ix: number, iy: number): number => {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    let n = (wx * 374761393 + wy * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = n ^ (n >>> 16);
    return (n >>> 0) / 4294967295;
  };

  const gx = x * period;
  const gy = y * period;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = hash(x0, y0);
  const n10 = hash(x0 + 1, y0);
  const n01 = hash(x0, y0 + 1);
  const n11 = hash(x0 + 1, y0 + 1);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmPeriodic(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += periodicNoise(u, v, period, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

export function createSampleTextureCanvas(id: SampleTextureId, size = 512): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(size, size);
  const d = img.data;

  if (id === 'brick') {
    const rows = 8;
    const cols = 4;
    const mortar = 0.08;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const rowFloat = v * rows;
      const rowIdx = Math.floor(rowFloat);
      const rowLocal = rowFloat - rowIdx;
      const stagger = rowIdx % 2 === 1 ? 0.5 : 0;

      for (let x = 0; x < size; x++) {
        const u = x / size;
        const colFloat = (u * cols + stagger) % cols;
        const colIdx = Math.floor(colFloat);
        const colLocal = colFloat - colIdx;

        const nFine = fbmPeriodic(u, v, 16, 3, 11);
        const nCoarse = fbmPeriodic(u, v, 6, 2, 29);

        const edgeDistY = Math.min(rowLocal, 1 - rowLocal);
        const edgeDistX = Math.min(colLocal, 1 - colLocal) * 2;
        const mortarEdge = mortar + (nFine - 0.5) * 0.03;
        const isMortar = edgeDistY < mortarEdge || edgeDistX < mortarEdge * 1.1;

        const brickHash = (((rowIdx * 73 + colIdx * 151) % 23) / 23 - 0.5) * 28;
        let r: number;
        let g: number;
        let b: number;

        if (isMortar) {
          const mTone = 132 + (nFine - 0.5) * 35;
          r = mTone;
          g = mTone - 4;
          b = mTone - 10;
        } else {
          const bevel = Math.min(1, (Math.min(edgeDistY, edgeDistX * 0.5) - mortarEdge) * 14);
          const shade = 0.8 + 0.2 * bevel + (nCoarse - 0.5) * 0.24 + (nFine - 0.5) * 0.16;
          r = (158 + brickHash) * shade;
          g = (72 + brickHash * 0.45) * shade;
          b = (52 + brickHash * 0.3) * shade;
        }

        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, r));
        d[idx + 1] = Math.max(0, Math.min(255, g));
        d[idx + 2] = Math.max(0, Math.min(255, b));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  } else if (id === 'rusted-steel') {
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;

        const rustMaskNoise = fbmPeriodic(u, v, 5, 4, 105);
        const brush = periodicNoise(u * 0.3, v * 6, 18, 203);
        const pit = fbmPeriodic(u, v, 24, 2, 307);

        // Panel seam cross
        const seamDist = Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5));
        const inSeam = seamDist < 0.008;

        // Rivets near panel corners
        const rx = ((u * 2) % 1) - 0.5;
        const ry = ((v * 2) % 1) - 0.5;
        const rivetDist = Math.hypot(Math.abs(rx) - 0.38, Math.abs(ry) - 0.38);
        const isRivet = rivetDist < 0.036;

        const rustAmt = Math.max(0, Math.min(1, (rustMaskNoise - 0.46) * 3.4));

        // Bare brushed steel
        let steel = 165 + (brush - 0.5) * 34 + (pit - 0.5) * 14;
        if (isRivet) {
          const dome = Math.sqrt(Math.max(0, 1 - (rivetDist / 0.036) ** 2));
          steel = 135 + dome * 75;
        }
        if (inSeam) {
          steel *= 0.42;
        }

        // Rich oxidized orange-brown rust
        const rustR = 148 + (pit - 0.5) * 45;
        const rustG = 66 + (pit - 0.5) * 28;
        const rustB = 34 + (pit - 0.5) * 16;

        const r = steel * (1 - rustAmt) + rustR * rustAmt;
        const g = steel * (1 - rustAmt) + rustG * rustAmt;
        const b = (steel + 6) * (1 - rustAmt) + rustB * rustAmt;

        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, r));
        d[idx + 1] = Math.max(0, Math.min(255, g));
        d[idx + 2] = Math.max(0, Math.min(255, b));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  } else if (id === 'oak-wood') {
    const planks = 5;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const plankFloat = v * planks;
      const plankIdx = Math.floor(plankFloat);
      const plankLocal = plankFloat - plankIdx;
      const edgeY = Math.min(plankLocal, 1 - plankLocal);

      for (let x = 0; x < size; x++) {
        const u = x / size;
        const offsetU = (u + plankIdx * 0.37) % 1;
        const grainWave = fbmPeriodic(offsetU * 0.35, v * 2.2, 8, 3, 55 + plankIdx * 13);
        const rings = Math.sin((plankLocal * 9 + grainWave * 5.2) * Math.PI * 2) * 0.5 + 0.5;
        const fineFiber = periodicNoise(offsetU, v * 8, 32, 88);

        const isGap = edgeY < 0.025;
        const plankTone = (((plankIdx * 37) % 11) / 11 - 0.5) * 22;

        let r = 152 + plankTone + rings * 28 + (fineFiber - 0.5) * 18;
        let g = 104 + plankTone * 0.7 + rings * 20 + (fineFiber - 0.5) * 14;
        let b = 64 + plankTone * 0.4 + rings * 12 + (fineFiber - 0.5) * 10;

        if (isGap) {
          r *= 0.3;
          g *= 0.3;
          b *= 0.3;
        }

        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, r));
        d[idx + 1] = Math.max(0, Math.min(255, g));
        d[idx + 2] = Math.max(0, Math.min(255, b));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  } else {
    // Cobblestone Voronoi-like cellular paving (tileable 5x5 jittered grid)
    const grid = 5;
    const rand = seededRand(2026);
    const pts: Array<{ x: number; y: number; tone: number; warm: number }> = [];
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        pts.push({
          x: gx + 0.2 + rand() * 0.6,
          y: gy + 0.2 + rand() * 0.6,
          tone: 0.78 + rand() * 0.38,
          warm: (rand() - 0.5) * 18,
        });
      }
    }

    for (let y = 0; y < size; y++) {
      const v = (y / size) * grid;
      const cy = Math.floor(v);
      for (let x = 0; x < size; x++) {
        const u = (x / size) * grid;
        const cx = Math.floor(u);

        let d1 = 999;
        let d2 = 999;
        let bestTone = 1;
        let bestWarm = 0;

        for (let oy = -1; oy <= 1; oy++) {
          for (let ox = -1; ox <= 1; ox++) {
            const nx = (((cx + ox) % grid) + grid) % grid;
            const ny = (((cy + oy) % grid) + grid) % grid;
            const p = pts[ny * grid + nx];
            const px = p.x + (cx + ox - nx);
            const py = p.y + (cy + oy - ny);
            const dist = Math.hypot(u - px, v - py);
            if (dist < d1) {
              d2 = d1;
              d1 = dist;
              bestTone = p.tone;
              bestWarm = p.warm;
            } else if (dist < d2) {
              d2 = dist;
            }
          }
        }

        const borderDist = d2 - d1;
        const nGrain = fbmPeriodic(x / size, y / size, 12, 3, 71);
        const gapEdge = 0.08 + (nGrain - 0.5) * 0.03;
        const isGap = borderDist < gapEdge;
        const dome = Math.min(1, Math.max(0, (borderDist - gapEdge) * 2.5));

        let r: number;
        let g: number;
        let b: number;
        if (isGap) {
          const gVal = 52 + nGrain * 25;
          r = gVal + 4;
          g = gVal + 2;
          b = gVal - 2;
        } else {
          const stoneBase = (108 + dome * 68 + (nGrain - 0.5) * 26) * bestTone;
          r = stoneBase + bestWarm;
          g = stoneBase + bestWarm * 0.4;
          b = stoneBase - bestWarm * 0.5;
        }

        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, r));
        d[idx + 1] = Math.max(0, Math.min(255, g));
        d[idx + 2] = Math.max(0, Math.min(255, b));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  return canvas;
}

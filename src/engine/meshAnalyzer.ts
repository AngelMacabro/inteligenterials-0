import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp01, smoothstep } from './filters';
import type {
  BlenderAxis,
  BlenderProjectionMode,
  MeshAnalysis,
  MeshBakeInput,
  SeamlessAxis,
} from './types';

function roundHalf(v: number, minVal: number, maxVal: number): number {
  const stepped = Math.round(v * 2) / 2;
  return Math.max(minVal, Math.min(maxVal, stepped));
}

function clampScale(v: number, minVal: number, maxVal: number, step = 0.05): number {
  const s = Math.round(v / step) * step;
  return Math.max(minVal, Math.min(maxVal, s));
}

/**
 * Analyzes a BufferGeometry's physical dimensions, dominant axis, slenderness,
 * and triangle-weighted UV texel density (meters per U / V unit).
 */
export function analyzeBufferGeometry(
  geometry: THREE.BufferGeometry,
  name: string
): MeshAnalysis {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    throw new Error('Mesh has no vertex positions');
  }

  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const sizeVec = new THREE.Vector3();
  box.getSize(sizeVec);

  const sx = Math.max(1e-4, sizeVec.x);
  const sy = Math.max(1e-4, sizeVec.y);
  const sz = Math.max(1e-4, sizeVec.z);

  const dims: Array<{ axis: BlenderAxis; val: number }> = (
    [
      { axis: 'X', val: sx },
      { axis: 'Y', val: sy },
      { axis: 'Z', val: sz },
    ] as Array<{ axis: BlenderAxis; val: number }>
  ).sort((a, b) => b.val - a.val);

  const dominantAxis = dims[0].axis;
  const maxDim = dims[0].val;
  const midDim = dims[1].val;
  const minDim = dims[2].val;

  const slenderness = maxDim / Math.max(1e-4, midDim);
  const crossSectionRatio = midDim / Math.max(1e-4, minDim);
  const isTubular = slenderness >= 2.2 && crossSectionRatio <= 1.85;

  const indexAttr = geometry.getIndex();
  const triangleCount = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);

  const uvAttr = geometry.getAttribute('uv');
  const hasUvs = Boolean(uvAttr && uvAttr.count >= posAttr.count);
  let uvOutOfBounds = false;
  let weightedMetersU = 0;
  let weightedMetersV = 0;
  let totalArea = 0;

  if (hasUvs && uvAttr) {
    for (let i = 0; i < uvAttr.count; i++) {
      const u = uvAttr.getX(i);
      const v = uvAttr.getY(i);
      if (u < -0.05 || u > 1.05 || v < -0.05 || v > 1.05) {
        uvOutOfBounds = true;
        break;
      }
    }

    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    const p2 = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const cross = new THREE.Vector3();
    const dPdu = new THREE.Vector3();
    const dPdv = new THREE.Vector3();

    for (let t = 0; t < triangleCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

      p0.fromBufferAttribute(posAttr, i0);
      p1.fromBufferAttribute(posAttr, i1);
      p2.fromBufferAttribute(posAttr, i2);

      e1.subVectors(p1, p0);
      e2.subVectors(p2, p0);
      cross.crossVectors(e1, e2);
      const area = cross.length() * 0.5;
      if (area <= 1e-10) continue;

      const du1 = uvAttr.getX(i1) - uvAttr.getX(i0);
      const dv1 = uvAttr.getY(i1) - uvAttr.getY(i0);
      const du2 = uvAttr.getX(i2) - uvAttr.getX(i0);
      const dv2 = uvAttr.getY(i2) - uvAttr.getY(i0);
      const det = du1 * dv2 - du2 * dv1;
      if (Math.abs(det) <= 1e-10) continue;

      const invDet = 1 / det;
      dPdu.set(
        (e1.x * dv2 - e2.x * dv1) * invDet,
        (e1.y * dv2 - e2.y * dv1) * invDet,
        (e1.z * dv2 - e2.z * dv1) * invDet
      );
      dPdv.set(
        (e2.x * du1 - e1.x * du2) * invDet,
        (e2.y * du1 - e1.y * du2) * invDet,
        (e2.z * du1 - e1.z * du2) * invDet
      );

      weightedMetersU += dPdu.length() * area;
      weightedMetersV += dPdv.length() * area;
      totalArea += area;
    }
  }

  const metersPerU = totalArea > 1e-8 ? weightedMetersU / totalArea : midDim;
  const metersPerV = totalArea > 1e-8 ? weightedMetersV / totalArea : maxDim;
  const minMeters = Math.max(1e-4, Math.min(metersPerU, metersPerV));
  const uvAspectRatio = Math.max(metersPerU, metersPerV) / minMeters;

  let recommendedUvScaleU = 1;
  let recommendedUvScaleV = 1;
  if (hasUvs && totalArea > 1e-8) {
    recommendedUvScaleU = roundHalf(metersPerU / minMeters, 0.5, 8);
    recommendedUvScaleV = roundHalf(metersPerV / minMeters, 0.5, 20);
  } else if (isTubular) {
    recommendedUvScaleU = 1;
    recommendedUvScaleV = roundHalf(slenderness / Math.PI, 1, 20);
  }

  const rawTileScale =
    hasUvs && totalArea > 1e-8 ? minMeters : isTubular ? midDim * Math.PI : Math.cbrt(sx * sy * sz);
  const recommendedRealWorldScale = clampScale(rawTileScale, 0.25, 4.0, 0.05);

  const recommendedProjection: BlenderProjectionMode = isTubular
    ? 'cylindrical'
    : hasUvs && !uvOutOfBounds
      ? 'uv'
      : 'box';

  const recommendedSeamlessAxis: SeamlessAxis = isTubular ? 'y' : 'xy';

  return {
    name,
    vertexCount: posAttr.count,
    triangleCount,
    size: { x: sx, y: sy, z: sz },
    dominantAxis,
    slenderness,
    isTubular,
    hasUvs,
    uvOutOfBounds,
    metersPerU,
    metersPerV,
    uvAspectRatio,
    recommendedProjection,
    recommendedAxis: dominantAxis,
    recommendedRealWorldScale,
    recommendedUvScaleU,
    recommendedUvScaleV,
    recommendedSeamlessAxis,
  };
}

/**
 * Bakes geometric properties from a UV-mapped mesh into a texture atlas:
 * R = discrete edge curvature (>128 convex bevels, 128 flat, <128 concave),
 * G = upward-facing normal mask (smoothstep on normal.y),
 * B = normalized vertical height from mesh bottom (0) to top (255).
 */
export function bakeMeshUvMaps(
  geometry: THREE.BufferGeometry,
  size = 256
): MeshBakeInput | null {
  const posAttr = geometry.getAttribute('position');
  const uvAttr = geometry.getAttribute('uv');
  if (!posAttr || !uvAttr || posAttr.count < 3) {
    return null;
  }

  const indexAttr = geometry.getIndex();
  const triCount = indexAttr
    ? Math.floor(indexAttr.count / 3)
    : Math.floor(posAttr.count / 3);
  if (triCount === 0) return null;

  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const minY = box.min.y;
  const spanY = Math.max(1e-4, box.max.y - box.min.y);
  const boxSize = new THREE.Vector3();
  box.getSize(boxSize);
  const rBound = Math.max(1e-4, boxSize.length() * 0.5);

  // Weld vertices spatially so UV-split corners share smooth normals & edge curvature
  const weldMap = new Map<string, number>();
  const vertToWeld = new Int32Array(posAttr.count);
  const weldX: number[] = [];
  const weldY: number[] = [];
  const weldZ: number[] = [];

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let wid = weldMap.get(key);
    if (wid === undefined) {
      wid = weldX.length;
      weldMap.set(key, wid);
      weldX.push(x);
      weldY.push(y);
      weldZ.push(z);
    }
    vertToWeld[i] = wid;
  }

  const numWeld = weldX.length;
  const smoothNx = new Float64Array(numWeld);
  const smoothNy = new Float64Array(numWeld);
  const smoothNz = new Float64Array(numWeld);
  const triUp = new Float32Array(triCount);

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const faceN = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    const w0 = vertToWeld[i0];
    const w1 = vertToWeld[i1];
    const w2 = vertToWeld[i2];

    p0.set(weldX[w0], weldY[w0], weldZ[w0]);
    p1.set(weldX[w1], weldY[w1], weldZ[w1]);
    p2.set(weldX[w2], weldY[w2], weldZ[w2]);

    e1.subVectors(p1, p0);
    e2.subVectors(p2, p0);
    faceN.crossVectors(e1, e2); // magnitude = 2 * triangle area
    const faceLen = faceN.length();
    triUp[t] = faceLen > 1e-10 ? smoothstep(0.15, 0.85, faceN.y / faceLen) : 0.5;

    smoothNx[w0] += faceN.x;
    smoothNy[w0] += faceN.y;
    smoothNz[w0] += faceN.z;
    smoothNx[w1] += faceN.x;
    smoothNy[w1] += faceN.y;
    smoothNz[w1] += faceN.z;
    smoothNx[w2] += faceN.x;
    smoothNy[w2] += faceN.y;
    smoothNz[w2] += faceN.z;
  }

  for (let w = 0; w < numWeld; w++) {
    const len = Math.hypot(smoothNx[w], smoothNy[w], smoothNz[w]);
    if (len > 1e-10) {
      const inv = 1 / len;
      smoothNx[w] *= inv;
      smoothNy[w] *= inv;
      smoothNz[w] *= inv;
    } else {
      smoothNy[w] = 1;
    }
  }

  // Discrete edge curvature per welded vertex: dot(n_b - n_a, p_b - p_a) / |p_b - p_a|^2
  const curvSum = new Float64Array(numWeld);
  const curvWeight = new Float64Array(numWeld);

  const accumEdge = (a: number, b: number) => {
    const dx = weldX[b] - weldX[a];
    const dy = weldY[b] - weldY[a];
    const dz = weldZ[b] - weldZ[a];
    const lenSq = dx * dx + dy * dy + dz * dz;
    if (lenSq <= 1e-10) return;

    const dnx = smoothNx[b] - smoothNx[a];
    const dny = smoothNy[b] - smoothNy[a];
    const dnz = smoothNz[b] - smoothNz[a];
    const k = (dnx * dx + dny * dy + dnz * dz) / lenSq;

    curvSum[a] += k;
    curvWeight[a] += 1;
    curvSum[b] += k;
    curvWeight[b] += 1;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
    const w0 = vertToWeld[i0];
    const w1 = vertToWeld[i1];
    const w2 = vertToWeld[i2];
    accumEdge(w0, w1);
    accumEdge(w1, w2);
    accumEdge(w2, w0);
  }

  const vertCurv = new Float32Array(numWeld);
  const vertHeight = new Float32Array(numWeld);

  for (let w = 0; w < numWeld; w++) {
    const avgK = curvWeight[w] > 0 ? curvSum[w] / curvWeight[w] : 0;
    vertCurv[w] = clamp01(0.5 + avgK * rBound * 0.35);
    vertHeight[w] = clamp01((weldY[w] - minY) / spanY);
  }

  // UV-space barycentric rasterization onto size x size buffer (flipY to match Canvas/PNG/DataTexture)
  const count = size * size;
  const rAcc = new Float32Array(count);
  const gAcc = new Float32Array(count);
  const bAcc = new Float32Array(count);
  const cov = new Float32Array(count);

  const edgeFn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
    (cx - ax) * (by - ay) - (cy - ay) * (bx - ax);

  for (let t = 0; t < triCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    let u0 = uvAttr.getX(i0);
    let v0 = uvAttr.getY(i0);
    let u1 = uvAttr.getX(i1);
    let v1 = uvAttr.getY(i1);
    let u2 = uvAttr.getX(i2);
    let v2 = uvAttr.getY(i2);

    // Shift triangle centroid into [0, 1) cleanly so out-of-bounds UVs map toroidally
    const meanU = (u0 + u1 + u2) / 3;
    const meanV = (v0 + v1 + v2) / 3;
    const shiftU = Math.floor(meanU);
    const shiftV = Math.floor(meanV);
    u0 -= shiftU;
    u1 -= shiftU;
    u2 -= shiftU;
    v0 -= shiftV;
    v1 -= shiftV;
    v2 -= shiftV;

    const x0 = u0 * (size - 1);
    const y0 = (1 - v0) * (size - 1);
    const x1 = u1 * (size - 1);
    const y1 = (1 - v1) * (size - 1);
    const x2 = u2 * (size - 1);
    const y2 = (1 - v2) * (size - 1);

    const area = edgeFn(x0, y0, x1, y1, x2, y2);
    if (Math.abs(area) < 1e-5) continue;

    const minPx = Math.max(-size, Math.floor(Math.min(x0, x1, x2)) - 1);
    const maxPx = Math.min(size * 2 - 1, Math.ceil(Math.max(x0, x1, x2)) + 1);
    const minPy = Math.max(-size, Math.floor(Math.min(y0, y1, y2)) - 1);
    const maxPy = Math.min(size * 2 - 1, Math.ceil(Math.max(y0, y1, y2)) + 1);

    const w0 = vertToWeld[i0];
    const w1 = vertToWeld[i1];
    const w2 = vertToWeld[i2];
    const invArea = 1 / area;

    for (let py = minPy; py <= maxPy; py++) {
      const cy = py + 0.5;
      const wy = ((py % size) + size) % size;
      const rowOff = wy * size;
      for (let px = minPx; px <= maxPx; px++) {
        const cx = px + 0.5;
        let b0 = edgeFn(x1, y1, x2, y2, cx, cy) * invArea;
        let b1 = edgeFn(x2, y2, x0, y0, cx, cy) * invArea;
        let b2 = edgeFn(x0, y0, x1, y1, cx, cy) * invArea;
        if (b0 < -0.02 || b1 < -0.02 || b2 < -0.02) continue;

        b0 = Math.max(0, b0);
        b1 = Math.max(0, b1);
        b2 = Math.max(0, b2);
        const bSum = Math.max(1e-6, b0 + b1 + b2);
        b0 /= bSum;
        b1 /= bSum;
        b2 /= bSum;

        const wx = ((px % size) + size) % size;
        const idx = rowOff + wx;
        rAcc[idx] += vertCurv[w0] * b0 + vertCurv[w1] * b1 + vertCurv[w2] * b2;
        gAcc[idx] += triUp[t];
        bAcc[idx] += vertHeight[w0] * b0 + vertHeight[w1] * b1 + vertHeight[w2] * b2;
        cov[idx] += 1;
      }
    }
  }

  for (let i = 0; i < count; i++) {
    if (cov[i] > 0) {
      rAcc[i] /= cov[i];
      gAcc[i] /= cov[i];
      bAcc[i] /= cov[i];
      cov[i] = 1;
    } else {
      rAcc[i] = 0.5;
      gAcc[i] = 0.5;
      bAcc[i] = 0.5;
    }
  }

  // Edge dilation for UV gutter pixels so seams never bleed neutral grays
  const nextR = new Float32Array(rAcc);
  const nextG = new Float32Array(gAcc);
  const nextB = new Float32Array(bAcc);
  const nextCov = new Float32Array(cov);

  for (let pass = 0; pass < 10; pass++) {
    let anyFilled = false;
    for (let y = 0; y < size; y++) {
      const ym1 = y > 0 ? y - 1 : size - 1;
      const yp1 = y + 1 < size ? y + 1 : 0;
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        if (cov[idx] > 0) continue;
        const xm1 = x > 0 ? x - 1 : size - 1;
        const xp1 = x + 1 < size ? x + 1 : 0;
        const nIdx = [y * size + xm1, y * size + xp1, ym1 * size + x, yp1 * size + x];
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (const ni of nIdx) {
          if (cov[ni] > 0) {
            sr += rAcc[ni];
            sg += gAcc[ni];
            sb += bAcc[ni];
            cnt++;
          }
        }
        if (cnt > 0) {
          nextR[idx] = sr / cnt;
          nextG[idx] = sg / cnt;
          nextB[idx] = sb / cnt;
          nextCov[idx] = 1;
          anyFilled = true;
        }
      }
    }
    if (!anyFilled) break;
    rAcc.set(nextR);
    gAcc.set(nextG);
    bAcc.set(nextB);
    cov.set(nextCov);
  }

  const data = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    const i4 = i * 4;
    data[i4] = Math.round(clamp01(rAcc[i]) * 255);
    data[i4 + 1] = Math.round(clamp01(gAcc[i]) * 255);
    data[i4 + 2] = Math.round(clamp01(bAcc[i]) * 255);
    data[i4 + 3] = 255;
  }

  return { data, width: size, height: size };
}

/**
 * Centers and uniformly scales a geometry for optimal framing in the 3D viewport,
 * while guaranteeing normals and uv1 (required for Three.js aoMap).
 */
export function prepareViewportGeometry(rawGeo: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = rawGeo.clone();
  if (!geo.getAttribute('normal')) {
    geo.computeVertexNormals();
  }
  const uv = geo.getAttribute('uv');
  if (uv) {
    geo.setAttribute('uv1', uv.clone());
  }

  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const center = new THREE.Vector3();
  box.getCenter(center);
  geo.translate(-center.x, -center.y, -center.z);

  const sphere = new THREE.Sphere();
  geo.computeBoundingSphere();
  const radius = geo.boundingSphere?.radius ?? sphere.radius ?? 1;
  if (radius > 1e-4) {
    const s = 1.15 / radius;
    geo.scale(s, s, s);
  }

  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface LoadedMeshBundle {
  rawGeometry: THREE.BufferGeometry;
  viewportGeometry: THREE.BufferGeometry;
  analysis: MeshAnalysis;
  bake: MeshBakeInput | null;
}

function collectNormalizedGeometries(root: THREE.Object3D): THREE.BufferGeometry[] {
  root.updateMatrixWorld(true);
  const rawList: THREE.BufferGeometry[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.BufferGeometry) {
      const cloned = obj.geometry.clone();
      cloned.applyMatrix4(obj.matrixWorld);
      const nonIndexed = cloned.index ? cloned.toNonIndexed() : cloned;
      if (nonIndexed !== cloned) cloned.dispose();
      if (!nonIndexed.getAttribute('normal')) {
        nonIndexed.computeVertexNormals();
      }
      rawList.push(nonIndexed);
    }
  });

  if (rawList.length === 0) {
    return [];
  }

  const allHaveUv = rawList.every((g) => Boolean(g.getAttribute('uv')));
  for (const g of rawList) {
    for (const key of Object.keys(g.attributes)) {
      if (key === 'position' || key === 'normal' || (allHaveUv && key === 'uv')) continue;
      g.deleteAttribute(key);
    }
  }
  return rawList;
}

/**
 * Loads a .glb, .gltf, or .obj mesh file in-browser, merges submeshes with world transforms,
 * analyzes geometry/UV texel density, and bakes UV-space attributes when UVs exist.
 */
export async function loadMeshFromFile(file: File): Promise<LoadedMeshBundle> {
  const lower = file.name.toLowerCase();
  let root: THREE.Object3D;

  if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
    const buf = await file.arrayBuffer();
    const loader = new GLTFLoader();
    const gltf = await loader.parseAsync(buf, '');
    root = gltf.scene;
  } else if (lower.endsWith('.obj')) {
    const text = await file.text();
    const loader = new OBJLoader();
    root = loader.parse(text);
  } else {
    throw new Error('Unsupported mesh format (expected .glb, .gltf, or .obj)');
  }

  const parts = collectNormalizedGeometries(root);
  if (parts.length === 0) {
    throw new Error('No mesh geometry found in file');
  }

  let merged: THREE.BufferGeometry;
  if (parts.length === 1) {
    merged = parts[0];
  } else {
    const m = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    if (!m) {
      throw new Error('Failed to merge submesh geometries');
    }
    merged = m;
  }

  const cleanName = file.name.replace(/\.[^.]+$/, '') || 'custom_mesh';
  const analysis = analyzeBufferGeometry(merged, cleanName);
  const viewportGeometry = prepareViewportGeometry(merged);
  const bake = bakeMeshUvMaps(merged, 256);

  return {
    rawGeometry: merged,
    viewportGeometry,
    analysis,
    bake,
  };
}

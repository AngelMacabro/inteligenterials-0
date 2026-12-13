import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { RotateCw, Focus, SunMedium, Box, Upload, Eye, EyeOff, X, Loader2, Wand2 } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import type {
  EnvironmentPreset,
  GeneratedMaps,
  MeshAnalysis,
  NormalFormat,
  PreviewMeshType,
} from '../engine/types';

interface Viewport3DProps {
  maps: GeneratedMaps | null;
  normalFormat: NormalFormat;
  emissiveIntensity: number;
  meshType: PreviewMeshType;
  customGeometry: THREE.BufferGeometry | null;
  meshAnalysis: MeshAnalysis | null;
  uvRepeatU: number;
  uvRepeatV: number;
  uvRotationDeg: number;
  onUvRepeatUChange: (u: number) => void;
  onUvRepeatVChange: (v: number) => void;
  onUvRotationDegChange: (deg: number) => void;
  onMeshTypeChange: (m: PreviewMeshType) => void;
  onTriggerMeshUpload: () => void;
  onClearCustomMesh: () => void;
  onAutoAdaptMesh: () => void;
  onNotify?: (msg: string, tone?: 'info' | 'error') => void;
}

function createPreviewGeometry(type: PreviewMeshType): THREE.BufferGeometry {
  let geo: THREE.BufferGeometry;
  switch (type) {
    case 'box':
      geo = new RoundedBoxGeometry(1.45, 1.45, 1.45, 6, 0.14);
      break;
    case 'plane':
      geo = new THREE.PlaneGeometry(2.2, 2.2, 128, 128);
      break;
    case 'cylinder':
      geo = new THREE.CylinderGeometry(0.82, 0.82, 1.7, 96, 48);
      break;
    case 'torusKnot':
      geo = new THREE.TorusKnotGeometry(0.62, 0.22, 180, 48);
      break;
    case 'rope': {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.18, -1.28, 0.08),
        new THREE.Vector3(0.18, -0.45, -0.06),
        new THREE.Vector3(-0.16, 0.42, -0.04),
        new THREE.Vector3(0.18, 1.28, 0.08),
      ]);
      geo = new THREE.TubeGeometry(curve, 180, 0.24, 36, false);
      const tubeUv = geo.getAttribute('uv');
      if (tubeUv) {
        for (let i = 0; i < tubeUv.count; i++) {
          const u = tubeUv.getX(i);
          const v = tubeUv.getY(i);
          // Swap so U = circumference, V = longitudinal length
          tubeUv.setXY(i, v, u);
        }
        tubeUv.needsUpdate = true;
      }
      break;
    }
    case 'sphere':
    default:
      geo = new THREE.SphereGeometry(1.02, 128, 64);
      break;
  }
  const uv = geo.getAttribute('uv');
  if (uv) {
    geo.setAttribute('uv1', uv.clone());
  }
  return geo;
}

function buildProceduralEnv(
  renderer: THREE.WebGLRenderer,
  preset: EnvironmentPreset
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();

  const configs: Record<
    EnvironmentPreset,
    { bg: number; key: number; keyInt: number; fill: number; fillInt: number; rim: number; rimInt: number }
  > = {
    studio: {
      bg: 0x1a1f2b,
      key: 0xffffff,
      keyInt: 7.5,
      fill: 0x9ec5ff,
      fillInt: 3.2,
      rim: 0xffe4c4,
      rimInt: 4.5,
    },
    daylight: {
      bg: 0x4b6a8e,
      key: 0xfff6e5,
      keyInt: 9.0,
      fill: 0x7ec0ff,
      fillInt: 4.5,
      rim: 0xd9ecff,
      rimInt: 3.5,
    },
    sunset: {
      bg: 0x2a1a24,
      key: 0xff924c,
      keyInt: 8.5,
      fill: 0x6b7fd7,
      fillInt: 3.2,
      rim: 0xffd166,
      rimInt: 5.0,
    },
    dramatic: {
      bg: 0x07090e,
      key: 0xe2f1ff,
      keyInt: 10.0,
      fill: 0x1d2d44,
      fillInt: 1.4,
      rim: 0x38bdf8,
      rimInt: 6.5,
    },
  };

  const c = configs[preset];
  envScene.background = new THREE.Color(c.bg);

  const addPanel = (
    color: number,
    intensity: number,
    pos: [number, number, number],
    scale: [number, number, number]
  ) => {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };

  // Softbox studio panels + floor bounce
  addPanel(c.key, c.keyInt, [5, 5, 5], [5, 5, 1]);
  addPanel(c.fill, c.fillInt, [-6, 2, 3], [6, 4, 1]);
  addPanel(c.rim, c.rimInt, [0, 5, -6], [7, 3, 1]);
  addPanel(0x222834, 1.5, [0, -6, 0], [12, 12, 1]);

  const rt = pmrem.fromScene(envScene, 0.04);

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (obj.material instanceof THREE.Material) obj.material.dispose();
    }
  });
  pmrem.dispose();

  return rt;
}

interface TextureSlots {
  width: number;
  height: number;
  albedo: THREE.DataTexture;
  normal: THREE.DataTexture;
  heightTex: THREE.DataTexture;
  roughness: THREE.DataTexture;
  metallic: THREE.DataTexture;
  ao: THREE.DataTexture;
  emissive: THREE.DataTexture;
}

function createDataTexture(
  buffer: Uint8ClampedArray,
  w: number,
  h: number,
  srgb: boolean,
  repeatU: number,
  repeatV: number,
  rotDeg: number
): THREE.DataTexture {
  const data = new Uint8Array(buffer.length);
  data.set(buffer);
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.flipY = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.center.set(0.5, 0.5);
  tex.rotation = (rotDeg * Math.PI) / 180;
  tex.repeat.set(repeatU, repeatV);
  tex.needsUpdate = true;
  return tex;
}

function updateDataTexture(
  tex: THREE.DataTexture,
  buffer: Uint8ClampedArray,
  repeatU: number,
  repeatV: number,
  rotDeg: number
): void {
  const target = tex.image.data as Uint8Array;
  target.set(buffer);
  tex.center.set(0.5, 0.5);
  tex.rotation = (rotDeg * Math.PI) / 180;
  tex.repeat.set(repeatU, repeatV);
  tex.needsUpdate = true;
}

function disposeTextureSlots(slots: TextureSlots | null): void {
  if (!slots) return;
  slots.albedo.dispose();
  slots.normal.dispose();
  slots.heightTex.dispose();
  slots.roughness.dispose();
  slots.metallic.dispose();
  slots.ao.dispose();
  slots.emissive.dispose();
}

export const Viewport3D: React.FC<Viewport3DProps> = ({
  maps,
  normalFormat,
  emissiveIntensity,
  meshType,
  customGeometry,
  meshAnalysis,
  uvRepeatU,
  uvRepeatV,
  uvRotationDeg,
  onUvRepeatUChange,
  onUvRepeatVChange,
  onUvRotationDegChange,
  onMeshTypeChange,
  onTriggerMeshUpload,
  onClearCustomMesh,
  onAutoAdaptMesh,
  onNotify,
}) => {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const hdriInputRef = useRef<HTMLInputElement>(null);

  const [envPreset, setEnvPreset] = useState<EnvironmentPreset>('studio');
  const [customHdriName, setCustomHdriName] = useState<string | null>(null);
  const [hdriLoading, setHdriLoading] = useState<boolean>(false);
  const [showHdriBg, setShowHdriBg] = useState<boolean>(false);
  const [exposure, setExposure] = useState<number>(1.05);
  const [displacementScale, setDisplacementScale] = useState<number>(0.035);
  const [lightAngle, setLightAngle] = useState<number>(35);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);

  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    mesh: THREE.Mesh;
    material: THREE.MeshStandardMaterial;
    keyLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    envRt: THREE.WebGLRenderTarget | null;
    slots: TextureSlots | null;
  } | null>(null);

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const needsRenderRef = useRef(true);
  const isInteractingRef = useRef(false);
  const latestMapsRef = useRef(maps);
  latestMapsRef.current = maps;
  const uvRepeatURef = useRef(uvRepeatU);
  uvRepeatURef.current = uvRepeatU;
  const uvRepeatVRef = useRef(uvRepeatV);
  uvRepeatVRef.current = uvRepeatV;
  const uvRotRef = useRef(uvRotationDeg);
  uvRotRef.current = uvRotationDeg;
  const normalFormatRef = useRef(normalFormat);
  normalFormatRef.current = normalFormat;
  const emissiveIntRef = useRef(emissiveIntensity);
  emissiveIntRef.current = emissiveIntensity;

  const applyMapsToScene = (
    nextMaps: GeneratedMaps,
    repU: number,
    repV: number,
    rotDeg: number,
    normFmt: NormalFormat,
    emissiveInt: number
  ) => {
    const s = sceneRef.current;
    if (!s) return;
    const { width, height } = nextMaps;

    if (!s.slots || s.slots.width !== width || s.slots.height !== height) {
      disposeTextureSlots(s.slots);
      const nextSlots: TextureSlots = {
        width,
        height,
        albedo: createDataTexture(nextMaps.albedo, width, height, true, repU, repV, rotDeg),
        normal: createDataTexture(nextMaps.normal, width, height, false, repU, repV, rotDeg),
        heightTex: createDataTexture(nextMaps.heightMap, width, height, false, repU, repV, rotDeg),
        roughness: createDataTexture(nextMaps.roughness, width, height, false, repU, repV, rotDeg),
        metallic: createDataTexture(nextMaps.metallic, width, height, false, repU, repV, rotDeg),
        ao: createDataTexture(nextMaps.ao, width, height, false, repU, repV, rotDeg),
        emissive: createDataTexture(nextMaps.emissive, width, height, true, repU, repV, rotDeg),
      };
      s.slots = nextSlots;
      s.material.map = nextSlots.albedo;
      s.material.normalMap = nextSlots.normal;
      s.material.displacementMap = nextSlots.heightTex;
      s.material.roughnessMap = nextSlots.roughness;
      s.material.metalnessMap = nextSlots.metallic;
      s.material.aoMap = nextSlots.ao;
      s.material.emissiveMap = nextSlots.emissive;
      s.material.needsUpdate = true;
    } else {
      updateDataTexture(s.slots.albedo, nextMaps.albedo, repU, repV, rotDeg);
      updateDataTexture(s.slots.normal, nextMaps.normal, repU, repV, rotDeg);
      updateDataTexture(s.slots.heightTex, nextMaps.heightMap, repU, repV, rotDeg);
      updateDataTexture(s.slots.roughness, nextMaps.roughness, repU, repV, rotDeg);
      updateDataTexture(s.slots.metallic, nextMaps.metallic, repU, repV, rotDeg);
      updateDataTexture(s.slots.ao, nextMaps.ao, repU, repV, rotDeg);
      updateDataTexture(s.slots.emissive, nextMaps.emissive, repU, repV, rotDeg);
    }

    s.material.emissive.setHex(nextMaps.hasEmissive ? 0xffffff : 0x000000);
    s.material.emissiveIntensity = nextMaps.hasEmissive ? emissiveInt : 0;

    const targetAlphaTest = nextMaps.hasAlpha ? 0.5 : 0;
    if (s.material.alphaTest !== targetAlphaTest) {
      s.material.alphaTest = targetAlphaTest;
      s.material.needsUpdate = true;
    }

    s.material.normalScale.set(1, normFmt === 'directx' ? -1 : 1);
    needsRenderRef.current = true;
  };

  // Initialize Three.js Scene
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0e14);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    camera.position.set(0, 0.35, 3.15);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.3;
    controls.maxDistance = 8.0;

    const onControlStart = () => {
      isInteractingRef.current = true;
      needsRenderRef.current = true;
    };
    const onControlEnd = () => {
      isInteractingRef.current = false;
      needsRenderRef.current = true;
    };
    const onControlChange = () => {
      needsRenderRef.current = true;
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('end', onControlEnd);
    controls.addEventListener('change', onControlChange);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(3, 4, 3);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9bd0ff, 0.9);
    rimLight.position.set(-3, 2, -3);
    scene.add(rimLight);

    const material = new THREE.MeshStandardMaterial({
      displacementScale: 0.035,
      displacementBias: -0.0175,
      roughness: 1.0,
      metalness: 1.0,
      aoMapIntensity: 1.0,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(createPreviewGeometry('sphere'), material);
    scene.add(mesh);

    const envRt = buildProceduralEnv(renderer, 'studio');
    scene.environment = envRt.texture;

    sceneRef.current = {
      renderer,
      scene,
      camera,
      controls,
      mesh,
      material,
      keyLight,
      rimLight,
      envRt,
      slots: null,
    };

    if (latestMapsRef.current) {
      applyMapsToScene(
        latestMapsRef.current,
        uvRepeatURef.current,
        uvRepeatVRef.current,
        uvRotRef.current,
        normalFormatRef.current,
        emissiveIntRef.current
      );
    }

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(1, Math.floor(entry.contentRect.width));
      const h = Math.max(1, Math.floor(entry.contentRect.height));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needsRenderRef.current = true;
    });
    resizeObserver.observe(container);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const moved = controls.update();
      if (autoRotateRef.current) {
        mesh.rotation.y += 0.004;
        needsRenderRef.current = true;
      }
      if (needsRenderRef.current || isInteractingRef.current || moved) {
        needsRenderRef.current = false;
        renderer.render(scene, camera);
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('end', onControlEnd);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      mesh.geometry.dispose();
      material.dispose();
      disposeTextureSlots(sceneRef.current?.slots ?? null);
      if (sceneRef.current?.envRt) {
        sceneRef.current.envRt.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
    };
  }, []);

  // Update Geometry when meshType or customGeometry changes
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const oldGeo = s.mesh.geometry;
    s.mesh.geometry =
      meshType === 'custom' && customGeometry
        ? customGeometry.clone()
        : createPreviewGeometry(meshType);
    s.mesh.rotation.set(meshType === 'plane' ? -0.35 : 0, 0, 0);
    oldGeo.dispose();
    if (meshType === 'rope') {
      onUvRepeatUChange(1);
      onUvRepeatVChange(6);
    }
    needsRenderRef.current = true;
  }, [meshType, customGeometry, onUvRepeatUChange, onUvRepeatVChange]);

  // Update Procedural Environment (only when not using a custom HDRI)
  useEffect(() => {
    const s = sceneRef.current;
    if (!s || customHdriName) return;
    const nextRt = buildProceduralEnv(s.renderer, envPreset);
    s.scene.environment = nextRt.texture;
    if (showHdriBg) {
      s.scene.background = nextRt.texture;
      s.scene.backgroundBlurriness = 0.08;
    }
    if (s.envRt) s.envRt.dispose();
    s.envRt = nextRt;
    needsRenderRef.current = true;
  }, [envPreset, customHdriName, showHdriBg]);

  // Toggle Environment vs Dark Studio Background + Exposure
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    if (showHdriBg && s.envRt) {
      s.scene.background = s.envRt.texture;
      s.scene.backgroundBlurriness = 0.08;
    } else {
      s.scene.background = new THREE.Color(0x0b0e14);
      s.scene.backgroundBlurriness = 0;
    }
    needsRenderRef.current = true;
  }, [showHdriBg]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.renderer.toneMappingExposure = exposure;
    needsRenderRef.current = true;
  }, [exposure]);

  const handleLoadHdriFile = async (file: File) => {
    const s = sceneRef.current;
    if (!s) return;
    const lower = file.name.toLowerCase();
    const isExr = lower.endsWith('.exr');
    const isHdr = lower.endsWith('.hdr');
    if (!isExr && !isHdr) {
      onNotify?.(t.viewport.hdriLoading ? t.toasts.hdriError : 'Invalid HDRI file', 'error');
      return;
    }

    setHdriLoading(true);
    const url = URL.createObjectURL(file);
    try {
      const rawTex = await (isExr
        ? new EXRLoader().loadAsync(url)
        : new RGBELoader().loadAsync(url));
      rawTex.mapping = THREE.EquirectangularReflectionMapping;

      const currScene = sceneRef.current;
      if (!currScene) {
        rawTex.dispose();
        return;
      }

      const pmrem = new THREE.PMREMGenerator(currScene.renderer);
      pmrem.compileEquirectangularShader();
      const rt = pmrem.fromEquirectangular(rawTex);
      rawTex.dispose();
      pmrem.dispose();

      currScene.scene.environment = rt.texture;
      if (showHdriBg) {
        currScene.scene.background = rt.texture;
        currScene.scene.backgroundBlurriness = 0.08;
      }
      if (currScene.envRt) currScene.envRt.dispose();
      currScene.envRt = rt;
      setCustomHdriName(file.name);
      needsRenderRef.current = true;
      onNotify?.(t.toasts.hdriLoaded);
    } catch (err) {
      console.error('Failed to load HDRI:', err);
      onNotify?.(t.toasts.hdriError, 'error');
    } finally {
      URL.revokeObjectURL(url);
      setHdriLoading(false);
    }
  };

  // Update Light Rotation, Displacement & Emissive Strength
  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    const rad = (lightAngle * Math.PI) / 180;
    s.keyLight.position.set(Math.cos(rad) * 4.5, 3.6, Math.sin(rad) * 4.5);
    s.rimLight.position.set(-Math.cos(rad) * 4.0, 2.0, -Math.sin(rad) * 4.0);
    needsRenderRef.current = true;
  }, [lightAngle]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.material.displacementScale = displacementScale;
    s.material.displacementBias = -displacementScale * 0.5;
    needsRenderRef.current = true;
  }, [displacementScale]);

  useEffect(() => {
    const s = sceneRef.current;
    if (!s) return;
    s.material.emissiveIntensity = maps?.hasEmissive ? emissiveIntensity : 0;
    needsRenderRef.current = true;
  }, [emissiveIntensity, maps?.hasEmissive]);

  // Upload Generated Maps directly into GPU DataTextures
  useEffect(() => {
    if (!maps) return;
    applyMapsToScene(maps, uvRepeatU, uvRepeatV, uvRotationDeg, normalFormat, emissiveIntensity);
  }, [maps, uvRepeatU, uvRepeatV, uvRotationDeg, normalFormat, emissiveIntensity]);

  const handleResetCamera = () => {
    const s = sceneRef.current;
    if (!s) return;
    s.camera.position.set(0, 0.35, 3.15);
    s.controls.target.set(0, 0, 0);
    s.mesh.rotation.set(meshType === 'plane' ? -0.35 : 0, 0, 0);
    s.controls.update();
    needsRenderRef.current = true;
  };

  const meshOptions: Array<{ id: PreviewMeshType; label: string }> = [
    { id: 'sphere', label: t.viewport.sphere },
    { id: 'box', label: t.viewport.box },
    { id: 'plane', label: t.viewport.plane },
    { id: 'cylinder', label: t.viewport.cylinder },
    { id: 'rope', label: t.viewport.rope },
    { id: 'torusKnot', label: t.viewport.torusKnot },
  ];

  const envOptions: Array<{ id: EnvironmentPreset; label: string }> = [
    { id: 'studio', label: t.viewport.envStudio },
    { id: 'daylight', label: t.viewport.envDaylight },
    { id: 'sunset', label: t.viewport.envSunset },
    { id: 'dramatic', label: t.viewport.envDramatic },
  ];

  return (
    <div className="relative flex-1 min-w-0 min-h-0 bg-[#0b0e14] overflow-hidden select-none">
      {/* WebGL Canvas Container */}
      <div ref={containerRef} className="w-full h-full" />

      {/* Top-left floating mesh & lighting bar */}
      <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 bg-[#121620]/85 backdrop-blur-md border border-[#272e40] rounded-lg p-1 shadow-lg">
          <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Box className="w-3 h-3 text-sky-400" />
          </span>
          {meshOptions.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onMeshTypeChange(m.id)}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                meshType === m.id
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-300 hover:bg-[#1e2433] border border-transparent'
              }`}
            >
              {m.label}
            </button>
          ))}

          <div className="h-3.5 w-px bg-[#272e40]" />

          {meshAnalysis ? (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => onMeshTypeChange('custom')}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer max-w-[110px] truncate ${
                  meshType === 'custom'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-emerald-200/80 hover:bg-[#1e2433] border border-transparent'
                }`}
                title={meshAnalysis.name}
              >
                {meshAnalysis.name}
              </button>
              <button
                type="button"
                onClick={onClearCustomMesh}
                title={t.viewport.clearMesh}
                className="p-1 rounded text-slate-400 hover:text-rose-300 hover:bg-[#1e2433] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onTriggerMeshUpload}
              className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-300 hover:text-emerald-200 hover:bg-[#1e2433] transition-colors cursor-pointer"
            >
              <Upload className="w-3 h-3 text-emerald-400" />
              <span>{t.viewport.loadMesh}</span>
            </button>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#121620]/85 backdrop-blur-md border border-[#272e40] rounded-lg px-2 py-1 shadow-lg">
          <SunMedium className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <select
            value={envPreset}
            onChange={(e) => {
              setCustomHdriName(null);
              setEnvPreset(e.target.value as EnvironmentPreset);
            }}
            className="bg-transparent text-xs text-slate-200 outline-none cursor-pointer pr-1"
          >
            {envOptions.map((ev) => (
              <option key={ev.id} value={ev.id} className="bg-[#151923] text-slate-200">
                {ev.label}
              </option>
            ))}
          </select>

          <div className="h-3.5 w-px bg-[#272e40]" />

          <input
            ref={hdriInputRef}
            type="file"
            accept=".hdr,.exr"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleLoadHdriFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={hdriLoading}
            onClick={() => hdriInputRef.current?.click()}
            title={t.viewport.loadHdri}
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              customHdriName
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'text-slate-300 hover:bg-[#1e2433] border border-transparent'
            }`}
          >
            {hdriLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Upload className="w-3 h-3 text-sky-400" />
            )}
            <span className="max-w-[90px] truncate">
              {hdriLoading
                ? t.viewport.hdriLoading
                : customHdriName
                  ? customHdriName
                  : t.viewport.loadHdri}
            </span>
          </button>

          {customHdriName && (
            <button
              type="button"
              onClick={() => setCustomHdriName(null)}
              title={t.viewport.clearHdri}
              className="p-0.5 rounded text-slate-400 hover:text-rose-300 hover:bg-[#1e2433] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowHdriBg((v) => !v)}
            title={t.viewport.showHdriBg}
            className={`p-1 rounded transition-colors cursor-pointer ${
              showHdriBg
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-slate-200 hover:bg-[#1e2433]'
            }`}
          >
            {showHdriBg ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Mesh Analysis & Auto-Adapt Card (shown when a custom mesh is loaded) */}
      {meshAnalysis && (
        <div className="absolute top-14 left-3 pointer-events-auto bg-[#121620]/90 backdrop-blur-md border border-[#272e40] rounded-lg px-2.5 py-2 shadow-lg max-w-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="font-semibold text-emerald-300 truncate">{meshAnalysis.name}</span>
            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
              {meshAnalysis.isTubular
                ? `${t.viewport.meshTubularTag} (${meshAnalysis.dominantAxis})`
                : t.viewport.meshVolumeTag}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] text-slate-400 font-mono">
            <span>
              {meshAnalysis.size.x.toFixed(2)}×{meshAnalysis.size.y.toFixed(2)}×{meshAnalysis.size.z.toFixed(2)}m
            </span>
            <span>
              {meshAnalysis.triangleCount.toLocaleString()} {t.viewport.meshTriangles}
            </span>
            <span className={meshAnalysis.hasUvs ? 'text-sky-300' : 'text-amber-300'}>
              {meshAnalysis.hasUvs ? t.viewport.meshStatsUvOk : t.viewport.meshStatsNoUv}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <span className="text-[10px] font-mono text-slate-400">
              UV Rec: {meshAnalysis.recommendedUvScaleU}× / {meshAnalysis.recommendedUvScaleV}×
            </span>
            <button
              type="button"
              onClick={onAutoAdaptMesh}
              className="flex items-center gap-1 px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/45 text-[10px] font-semibold text-sky-200 transition-colors cursor-pointer"
            >
              <Wand2 className="w-3 h-3" />
              <span>{t.viewport.meshAutoAdapt}</span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom floating viewport tuning bar */}
      <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-3 bg-[#121620]/85 backdrop-blur-md border border-[#272e40] rounded-lg px-3 py-1.5 shadow-lg text-xs">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-400">{t.viewport.uvRepeatU}:</span>
            {([1, 2, 3, 4] as const).map((rep) => (
              <button
                key={`u-${rep}`}
                type="button"
                onClick={() => onUvRepeatUChange(rep)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                  Math.abs(uvRepeatU - rep) < 0.01
                    ? 'bg-sky-500/25 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {rep}×
              </button>
            ))}
            {![1, 2, 3, 4].some((r) => Math.abs(uvRepeatU - r) < 0.01) && (
              <span className="px-1.5 py-0.5 rounded text-[11px] font-mono bg-sky-500/25 text-sky-300">
                {uvRepeatU.toFixed(1)}×
              </span>
            )}
          </div>

          <div className="h-3.5 w-px bg-[#272e40]" />

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-400">{t.viewport.uvRepeatV}:</span>
            {([1, 2, 4, 6, 12] as const).map((rep) => (
              <button
                key={`v-${rep}`}
                type="button"
                onClick={() => onUvRepeatVChange(rep)}
                className={`px-1.5 py-0.5 rounded text-[11px] font-mono cursor-pointer ${
                  Math.abs(uvRepeatV - rep) < 0.01
                    ? 'bg-amber-500/25 text-amber-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {rep}×
              </button>
            ))}
            {![1, 2, 4, 6, 12].some((r) => Math.abs(uvRepeatV - r) < 0.01) && (
              <span className="px-1.5 py-0.5 rounded text-[11px] font-mono bg-amber-500/25 text-amber-300">
                {uvRepeatV.toFixed(1)}×
              </span>
            )}
          </div>

          <div className="h-3.5 w-px bg-[#272e40]" />

          <label className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span>{t.viewport.uvRotation}</span>
            <input
              type="range"
              min={0}
              max={360}
              step={1}
              value={uvRotationDeg}
              onChange={(e) => onUvRotationDegChange(parseFloat(e.target.value))}
              onDoubleClick={() => onUvRotationDegChange(0)}
              className="w-16 studio-slider"
            />
            <span className="font-mono text-[10px] text-sky-300 w-7 text-right tabular-nums">
              {Math.round(uvRotationDeg)}°
            </span>
          </label>

          <div className="h-3.5 w-px bg-[#272e40]" />

          <label className="flex items-center gap-2 text-[11px] text-slate-400">
            <span>{t.viewport.displacement}</span>
            <input
              type="range"
              min={0}
              max={0.12}
              step={0.005}
              value={displacementScale}
              onChange={(e) => setDisplacementScale(parseFloat(e.target.value))}
              className="w-20 studio-slider"
            />
          </label>

          <div className="h-3.5 w-px bg-[#272e40] hidden sm:block" />

          <label className="hidden sm:flex items-center gap-2 text-[11px] text-slate-400">
            <span>{t.viewport.lightRotation}</span>
            <input
              type="range"
              min={0}
              max={360}
              step={1}
              value={lightAngle}
              onChange={(e) => setLightAngle(parseFloat(e.target.value))}
              className="w-20 studio-slider amber"
            />
          </label>

          <div className="h-3.5 w-px bg-[#272e40] hidden xl:block" />

          <label className="hidden xl:flex items-center gap-2 text-[11px] text-slate-400">
            <span>{t.viewport.exposure}</span>
            <input
              type="range"
              min={0.3}
              max={2.4}
              step={0.05}
              value={exposure}
              onChange={(e) => setExposure(parseFloat(e.target.value))}
              className="w-16 studio-slider"
            />
          </label>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#121620]/85 backdrop-blur-md border border-[#272e40] rounded-lg p-1 shadow-lg">
          <button
            type="button"
            onClick={() => setAutoRotate((a) => !a)}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              autoRotate
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t.viewport.autoRotate}</span>
          </button>
          <button
            type="button"
            onClick={handleResetCamera}
            className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-slate-300 hover:bg-[#1e2433] transition-colors cursor-pointer"
          >
            <Focus className="w-3.5 h-3.5" />
            <span className="hidden md:inline">{t.viewport.resetCamera}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LanguageProvider, useI18n } from './i18n/LanguageContext';
import { HeaderBar } from './components/HeaderBar';
import { LeftSidebar } from './components/LeftSidebar';
import { Viewport3D } from './components/Viewport3D';
import { MapInspector2D } from './components/MapInspector2D';
import { MapGrid2D } from './components/MapGrid2D';
import { RightInspector } from './components/RightInspector';
import { ExportModal } from './components/ExportModal';
import { RegionMaskModal } from './components/RegionMaskModal';
import {
  BUILTIN_PRESETS,
  cloneParams,
  DEFAULT_PARAMS,
  deleteCustomPreset,
  loadCustomPresets,
  parsePresetJson,
  saveCustomPreset,
  serializePresetJson,
} from './engine/presets';
import { PbrWorkerClient } from './engine/workerClient';
import { GpuPbrEngine } from './engine/gpuPbrEngine';
import { AiDepthClient } from './engine/aiDepthClient';
import { runPreprocessStage, type AiDepthInput } from './engine/pbrPipeline';
import { loadImageFromFile, resizeImageToRgba } from './engine/imageIO';
import { createSampleTextureCanvas, type SampleTextureId } from './engine/sampleTextures';
import { exportBundle, triggerDownload, type ExportBundleType } from './engine/exporters';
import { loadMeshFromFile, type LoadedMeshBundle } from './engine/meshAnalyzer';
import type {
  AiDepthStatus,
  ComputeEngineMode,
  ExportOptions,
  GeneratedMaps,
  MapChannel,
  MaskOutputMode,
  MaterialParams,
  MaterialPreset,
  PreviewMeshType,
  ViewMode,
  WorkResolution,
} from './engine/types';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

const StudioWorkspace: React.FC = () => {
  const { t } = useI18n();

  const initialPreset = BUILTIN_PRESETS.find((p) => p.id === 'brick') ?? BUILTIN_PRESETS[0];

  const [rawSourceElement, setRawSourceElement] = useState<
    HTMLImageElement | HTMLCanvasElement | null
  >(null);
  const [sourceElement, setSourceElement] = useState<
    HTMLImageElement | HTMLCanvasElement | null
  >(null);
  const [regionActive, setRegionActive] = useState<boolean>(false);
  const [maskModalOpen, setMaskModalOpen] = useState<boolean>(false);
  const [sourceThumbUrl, setSourceThumbUrl] = useState<string>('');
  const [sourceDimensions, setSourceDimensions] = useState<{ w: number; h: number }>({
    w: 512,
    h: 512,
  });
  const [materialBaseName, setMaterialBaseName] = useState<string>('brick_wall');

  const [workResolution, setWorkResolution] = useState<WorkResolution>(512);
  const [gpuSupported] = useState<boolean>(() => GpuPbrEngine.isSupported());
  const [computeEngine, setComputeEngine] = useState<ComputeEngineMode>(() =>
    GpuPbrEngine.isSupported() ? 'gpu' : 'cpu'
  );
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [selectedMap, setSelectedMap] = useState<MapChannel>('albedo');
  const [meshType, setMeshType] = useState<PreviewMeshType>('sphere');
  const [customMesh, setCustomMesh] = useState<LoadedMeshBundle | null>(null);
  const [uvRepeatU, setUvRepeatU] = useState<number>(1);
  const [uvRepeatV, setUvRepeatV] = useState<number>(1);
  const [uvRotationDeg, setUvRotationDeg] = useState<number>(0);

  const [aiDepth, setAiDepth] = useState<AiDepthInput | null>(null);
  const [aiPreprocessSig, setAiPreprocessSig] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<AiDepthStatus>({
    state: 'idle',
    progress: 0,
    backend: null,
  });

  const [params, setParams] = useState<MaterialParams>(() =>
    cloneParams(initialPreset.params)
  );
  const [history, setHistory] = useState<{
    past: MaterialParams[];
    future: MaterialParams[];
  }>({ past: [], future: [] });

  const [activePresetId, setActivePresetId] = useState<string | null>(initialPreset.id);
  const [customPresets, setCustomPresets] = useState<MaterialPreset[]>(() =>
    loadCustomPresets()
  );

  const [maps, setMaps] = useState<GeneratedMaps | null>(null);
  const [computeTimeMs, setComputeTimeMs] = useState<number>(0);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const meshFileInputRef = useRef<HTMLInputElement>(null);
  const customMeshRef = useRef<LoadedMeshBundle | null>(null);
  customMeshRef.current = customMesh;
  const workerRef = useRef<PbrWorkerClient | null>(null);
  const gpuRef = useRef<GpuPbrEngine | null>(null);
  const aiClientRef = useRef<AiDepthClient | null>(null);
  const lastHistoryPushRef = useRef<number>(0);
  const gpuRafIdRef = useRef<number | null>(null);
  const latestGpuReqRef = useRef<{
    sourceRgba: Uint8ClampedArray;
    resolution: WorkResolution;
    params: MaterialParams;
    aiDepth: AiDepthInput | null;
  } | null>(null);

  const showToast = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  }, []);

  const applyActiveSource = useCallback(
    (
      el: HTMLImageElement | HTMLCanvasElement,
      name: string,
      isFullReset: boolean
    ) => {
      const w = el instanceof HTMLImageElement ? el.naturalWidth || el.width : el.width;
      const h = el instanceof HTMLImageElement ? el.naturalHeight || el.height : el.height;
      if (isFullReset) {
        setRawSourceElement(el);
        setRegionActive(false);
      }
      setSourceElement(el);
      setSourceDimensions({ w, h });
      setMaterialBaseName(name);

      // Generate small thumbnail data URL
      const thumb = document.createElement('canvas');
      thumb.width = 128;
      thumb.height = 128;
      const ctx = thumb.getContext('2d');
      if (ctx) {
        const side = Math.min(w, h);
        const sx = Math.floor((w - side) / 2);
        const sy = Math.floor((h - side) / 2);
        ctx.drawImage(el, sx, sy, side, side, 0, 0, 128, 128);
        setSourceThumbUrl(thumb.toDataURL('image/png'));
      }
      setAiDepth(null);
      setAiPreprocessSig(null);
      setAiStatus({ state: 'idle', progress: 0, backend: null });
    },
    []
  );

  const applyNewSource = useCallback(
    (el: HTMLImageElement | HTMLCanvasElement, name: string) => {
      applyActiveSource(el, name, true);
    },
    [applyActiveSource]
  );

  // Load initial sample texture on first mount
  useEffect(() => {
    const sampleCanvas = createSampleTextureCanvas('brick', 512);
    applyNewSource(sampleCanvas, 'brick_wall');
  }, [applyNewSource]);

  const handleLoadSample = useCallback(
    (id: SampleTextureId) => {
      const sampleCanvas = createSampleTextureCanvas(id, 512);
      const presetMap: Record<SampleTextureId, { name: string; presetId: string }> = {
        brick: { name: 'brick_wall', presetId: 'brick' },
        'rusted-steel': { name: 'rusted_steel', presetId: 'rusted-metal' },
        'oak-wood': { name: 'oak_wood', presetId: 'wood' },
        cobblestone: { name: 'cobblestone', presetId: 'stone' },
      };
      const meta = presetMap[id];
      applyNewSource(sampleCanvas, meta.name);
      const targetPreset = BUILTIN_PRESETS.find((p) => p.id === meta.presetId);
      if (targetPreset) {
        setParams(cloneParams(targetPreset.params));
        setActivePresetId(targetPreset.id);
      }
    },
    [applyNewSource]
  );

  const handleImageFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        showToast(t.toasts.invalidImage, 'error');
        return;
      }
      try {
        const img = await loadImageFromFile(file);
        const base = file.name.replace(/\.[^.]+$/, '') || 'custom_material';
        applyNewSource(img, base);
        showToast(t.toasts.imageLoaded);
      } catch {
        showToast(t.toasts.invalidImage, 'error');
      }
    },
    [applyNewSource, showToast, t.toasts.imageLoaded, t.toasts.invalidImage]
  );

  // Global clipboard paste (Ctrl+V) for images
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            void handleImageFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleImageFile]);

  // Resize source image only when sourceElement or workResolution changes
  const sourceRgba = useMemo(() => {
    if (!sourceElement) return null;
    return resizeImageToRgba(sourceElement, workResolution);
  }, [sourceElement, workResolution]);

  // Manage background PBR Worker + GPU Engine + AI Depth Client lifecycles
  useEffect(() => {
    const client = new PbrWorkerClient();
    workerRef.current = client;

    if (gpuSupported) {
      try {
        gpuRef.current = new GpuPbrEngine();
      } catch {
        gpuRef.current = null;
        setComputeEngine('cpu');
      }
    }

    const aiClient = new AiDepthClient();
    aiClientRef.current = aiClient;

    return () => {
      if (gpuRafIdRef.current !== null) {
        cancelAnimationFrame(gpuRafIdRef.current);
        gpuRafIdRef.current = null;
      }
      client.dispose();
      workerRef.current = null;
      gpuRef.current?.dispose();
      gpuRef.current = null;
      aiClient.dispose();
      aiClientRef.current = null;
      if (customMeshRef.current) {
        customMeshRef.current.rawGeometry.dispose();
        customMeshRef.current.viewportGeometry.dispose();
      }
    };
  }, [gpuSupported]);

  // Push Mesh UV Bake to Worker when custom mesh changes
  useEffect(() => {
    workerRef.current?.setMeshBake(customMesh?.bake ?? null);
  }, [customMesh]);

  // Push new source buffer to Worker when image or resolution changes
  useEffect(() => {
    if (!sourceRgba || !workerRef.current) return;
    workerRef.current.setSource(sourceRgba, workResolution, workResolution);
  }, [sourceRgba, workResolution]);

  // Push AI depth map to Worker when estimated or cleared
  useEffect(() => {
    if (!sourceRgba || !workerRef.current) return;
    workerRef.current.setAiDepth(aiDepth);
  }, [sourceRgba, workResolution, aiDepth]);

  // Run Smart PBR pipeline via non-starving GPU RAF coalescer or background CPU Worker
  useEffect(() => {
    if (!sourceRgba) return;

    if (computeEngine === 'gpu' && gpuRef.current) {
      latestGpuReqRef.current = {
        sourceRgba,
        resolution: workResolution,
        params,
        aiDepth,
      };
      if (gpuRafIdRef.current === null) {
        gpuRafIdRef.current = requestAnimationFrame(() => {
          gpuRafIdRef.current = null;
          const req = latestGpuReqRef.current;
          if (!req || !gpuRef.current) return;
          try {
            const t0 = performance.now();
            const result = gpuRef.current.generate(
              req.sourceRgba,
              req.resolution,
              req.resolution,
              req.params,
              req.aiDepth,
              customMesh?.bake ?? null
            );
            const dt = Math.round(performance.now() - t0);
            setMaps(result);
            setComputeTimeMs(dt);
          } catch (err) {
            console.warn('GPU PBR failed, falling back to CPU Worker:', err);
            setComputeEngine('cpu');
            showToast(t.toasts.gpuFallback);
          }
        });
      }
      return;
    }

    if (gpuRafIdRef.current !== null) {
      cancelAnimationFrame(gpuRafIdRef.current);
      gpuRafIdRef.current = null;
    }

    if (!workerRef.current) return;
    let cancelled = false;
    void workerRef.current.generatePreview(params).then((res) => {
      if (!cancelled && res) {
        setMaps(res.maps);
        setComputeTimeMs(res.computeTimeMs);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [sourceRgba, workResolution, params, computeEngine, aiDepth, customMesh, showToast, t.toasts.gpuFallback]);

  const preprocessGeoSig = useMemo(() => {
    const p = params.preprocess;
    return `${p.rotation90}_${(p.rotationAngle ?? 0).toFixed(2)}_${p.flipX}_${p.flipY}_${p.cylindricalUnwrap.toFixed(3)}_${p.helicalShear.toFixed(3)}_${p.seamlessEnabled}_${p.seamlessMode}_${p.seamlessAxis}_${p.seamlessBlend.toFixed(3)}`;
  }, [params.preprocess]);

  const handleEstimateAiDepth = useCallback(async () => {
    if (!sourceElement || !aiClientRef.current) return;
    if (aiStatus.state === 'loading' || aiStatus.state === 'running') return;

    try {
      setAiStatus({ state: 'loading', progress: 5, backend: null });
      const aiSize = 512;
      const rawRgba = resizeImageToRgba(sourceElement, aiSize);
      const pre = runPreprocessStage(rawRgba, aiSize, aiSize, {
        ...params.preprocess,
        tintStrength: 0,
      });
      const preRgba = new Uint8ClampedArray(aiSize * aiSize * 4);
      for (let i = 0; i < aiSize * aiSize; i++) {
        const i3 = i * 3;
        const i4 = i * 4;
        preRgba[i4] = Math.round(pre.rgb[i3] * 255);
        preRgba[i4 + 1] = Math.round(pre.rgb[i3 + 1] * 255);
        preRgba[i4 + 2] = Math.round(pre.rgb[i3 + 2] * 255);
        preRgba[i4 + 3] = 255;
      }
      const sigAtRun = preprocessGeoSig;
      const res = await aiClientRef.current.estimateDepth(
        preRgba,
        aiSize,
        aiSize,
        params.preprocess.seamlessEnabled,
        params.preprocess.seamlessAxis,
        (progress, message) => {
          setAiStatus({
            state: progress >= 100 ? 'running' : 'loading',
            progress,
            backend: null,
            message,
          });
        }
      );
      setAiDepth({ data: res.data, width: res.width, height: res.height });
      setAiPreprocessSig(sigAtRun);
      setAiStatus({ state: 'ready', progress: 100, backend: res.backend });
      showToast(t.toasts.aiDepthDone);
    } catch (err) {
      console.error(err);
      setAiStatus({ state: 'error', progress: 0, backend: null });
      showToast(t.toasts.aiDepthError, 'error');
    }
  }, [
    aiStatus.state,
    params.preprocess,
    preprocessGeoSig,
    showToast,
    sourceElement,
    t.toasts.aiDepthDone,
    t.toasts.aiDepthError,
  ]);

  const handleClearAiDepth = useCallback(() => {
    setAiDepth(null);
    setAiPreprocessSig(null);
    setAiStatus({ state: 'idle', progress: 0, backend: null });
  }, []);

  const handleLoadMeshFile = useCallback(
    async (file: File) => {
      try {
        const bundle = await loadMeshFromFile(file);
        setCustomMesh((prev) => {
          if (prev) {
            prev.rawGeometry.dispose();
            prev.viewportGeometry.dispose();
          }
          return bundle;
        });
        setMeshType('custom');
        showToast(t.toasts.meshLoaded);
      } catch (err) {
        console.error(err);
        showToast(t.toasts.meshError, 'error');
      }
    },
    [showToast, t.toasts.meshError, t.toasts.meshLoaded]
  );

  const handleClearCustomMesh = useCallback(() => {
    setCustomMesh((prev) => {
      if (prev) {
        prev.rawGeometry.dispose();
        prev.viewportGeometry.dispose();
      }
      return null;
    });
    setMeshType((curr) => (curr === 'custom' ? 'sphere' : curr));
    setParams((p) => ({
      ...p,
      smart: { ...p.smart, useMeshGeometry: false },
    }));
  }, []);

  const handleAutoAdaptMesh = useCallback(() => {
    if (!customMesh) return;
    const { analysis } = customMesh;
    setUvRepeatU(analysis.recommendedUvScaleU);
    setUvRepeatV(analysis.recommendedUvScaleV);
    setParams((p) => ({
      ...p,
      preprocess: {
        ...p.preprocess,
        seamlessAxis: analysis.recommendedSeamlessAxis,
      },
      smart: {
        ...p.smart,
        useMeshGeometry: Boolean(customMesh.bake),
      },
    }));
    showToast(t.toasts.meshAdapted);
  }, [customMesh, showToast, t.toasts.meshAdapted]);

  const handleApplyRegion = useCallback(
    (extractedCanvas: HTMLCanvasElement, mode: MaskOutputMode) => {
      setRegionActive(true);
      applyActiveSource(extractedCanvas, materialBaseName, false);
      setParams((p) => ({
        ...p,
        preprocess: {
          ...p.preprocess,
          seamlessEnabled: mode === 'alpha' ? false : p.preprocess.seamlessEnabled,
        },
      }));
      showToast(t.toasts.regionApplied);
    },
    [applyActiveSource, materialBaseName, showToast, t.toasts.regionApplied]
  );

  const handleResetRegion = useCallback(() => {
    if (!rawSourceElement) return;
    applyActiveSource(rawSourceElement, materialBaseName, true);
    showToast(t.toasts.regionReset);
  }, [applyActiveSource, materialBaseName, rawSourceElement, showToast, t.toasts.regionReset]);

  // Update params with debounced Undo snapshot
  const updateParams = useCallback(
    (updater: (prev: MaterialParams) => MaterialParams) => {
      setActivePresetId(null);
      setParams((prev) => {
        const next = updater(prev);
        const now = Date.now();
        if (now - lastHistoryPushRef.current > 350) {
          lastHistoryPushRef.current = now;
          setHistory((h) => ({
            past: [...h.past.slice(-39), cloneParams(prev)],
            future: [],
          }));
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      setParams((curr) => {
        setHistory({
          past: h.past.slice(0, -1),
          future: [cloneParams(curr), ...h.future.slice(0, 39)],
        });
        return previous;
      });
      return h;
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      setParams((curr) => {
        setHistory({
          past: [...h.past.slice(-39), cloneParams(curr)],
          future: h.future.slice(1),
        });
        return next;
      });
      return h;
    });
  }, []);

  const handleResetAll = useCallback(() => {
    setHistory((h) => ({
      past: [...h.past.slice(-39), cloneParams(params)],
      future: [],
    }));
    setParams(cloneParams(DEFAULT_PARAMS));
    setActivePresetId('standard');
  }, [params]);

  const handleSelectPreset = useCallback(
    (preset: MaterialPreset) => {
      setHistory((h) => ({
        past: [...h.past.slice(-39), cloneParams(params)],
        future: [],
      }));
      setParams(cloneParams(preset.params));
      setActivePresetId(preset.id);
      showToast(t.toasts.presetApplied);
    },
    [params, showToast, t.toasts.presetApplied]
  );

  const handleSaveCustomPreset = useCallback(
    (name: string) => {
      const updated = saveCustomPreset(name, params);
      setCustomPresets(updated);
      if (updated[0]) setActivePresetId(updated[0].id);
      showToast(t.toasts.presetSaved);
    },
    [params, showToast, t.toasts.presetSaved]
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets(deleteCustomPreset(id));
    setActivePresetId((curr) => (curr === id ? null : curr));
  }, []);

  const handleImportPresetFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const imported = parsePresetJson(text);
        const updated = saveCustomPreset(imported.name, imported.params);
        setCustomPresets(updated);
        setParams(cloneParams(imported.params));
        if (updated[0]) setActivePresetId(updated[0].id);
        showToast(t.toasts.presetImported);
      } catch {
        showToast(t.toasts.presetImportError, 'error');
      }
    },
    [showToast, t.toasts.presetImportError, t.toasts.presetImported]
  );

  const handleExportCurrentPresetJson = useCallback(() => {
    const json = serializePresetJson(materialBaseName, params);
    const blob = new Blob([json], { type: 'application/json' });
    triggerDownload(blob, `${materialBaseName}_preset.json`);
  }, [materialBaseName, params]);

  const handleSelectMapFromSidebar = useCallback(
    (ch: MapChannel) => {
      setSelectedMap(ch);
      if (viewMode === '3d') {
        setViewMode('split');
      }
    },
    [viewMode]
  );

  const handleInspectMapFromGrid = useCallback((ch: MapChannel) => {
    setSelectedMap(ch);
    setViewMode('split');
  }, []);

  const handleExportBundle = useCallback(
    async (bundleType: ExportBundleType, options: ExportOptions) => {
      if (!sourceElement) return;
      try {
        const exportParams: MaterialParams = {
          ...params,
          normal: {
            ...params.normal,
            format: options.normalFormat,
          },
        };

        let exportMaps: GeneratedMaps | null = null;
        if (
          options.resolution === workResolution &&
          options.normalFormat === params.normal.format &&
          maps
        ) {
          exportMaps = maps;
        } else {
          const resizedRgba = resizeImageToRgba(sourceElement, options.resolution);
          if (computeEngine === 'gpu' && gpuRef.current) {
            try {
              exportMaps = gpuRef.current.generate(
                resizedRgba,
                options.resolution,
                options.resolution,
                exportParams,
                aiDepth,
                customMesh?.bake ?? null
              );
            } catch {
              exportMaps = null;
            }
          }
          if (!exportMaps && workerRef.current) {
            exportMaps = await workerRef.current.generateExport(
              resizedRgba,
              options.resolution,
              options.resolution,
              exportParams,
              aiDepth,
              customMesh?.bake ?? null
            );
          }
        }

        if (!exportMaps) return;

        await exportBundle(
          bundleType,
          exportMaps,
          exportParams,
          options,
          meshType,
          meshType === 'custom' ? customMesh?.rawGeometry ?? null : null
        );
        showToast(t.toasts.exportSuccess);
      } catch (err) {
        console.error(err);
        showToast(t.toasts.exportError, 'error');
      }
    },
    [
      maps,
      meshType,
      customMesh,
      params,
      aiDepth,
      computeEngine,
      showToast,
      sourceElement,
      t.toasts.exportError,
      t.toasts.exportSuccess,
      workResolution,
    ]
  );

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0c0e13] text-slate-100 overflow-hidden">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleImageFile(file);
          e.target.value = '';
        }}
      />
      <input
        ref={meshFileInputRef}
        type="file"
        accept=".glb,.gltf,.obj"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleLoadMeshFile(file);
          e.target.value = '';
        }}
      />

      <HeaderBar
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        workResolution={workResolution}
        onResolutionChange={setWorkResolution}
        computeEngine={computeEngine}
        gpuSupported={gpuSupported}
        onComputeEngineChange={setComputeEngine}
        computeTimeMs={computeTimeMs}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onReset={handleResetAll}
        onTriggerUpload={() => fileInputRef.current?.click()}
        onLoadSample={handleLoadSample}
        onOpenExport={() => setExportOpen(true)}
      />

      <main className="flex-1 min-h-0 flex overflow-hidden">
        <LeftSidebar
          sourceThumbUrl={sourceThumbUrl}
          sourceDimensions={sourceDimensions}
          seamlessEnabled={params.preprocess.seamlessEnabled}
          onToggleSeamless={() =>
            updateParams((p) => ({
              ...p,
              preprocess: {
                ...p.preprocess,
                seamlessEnabled: !p.preprocess.seamlessEnabled,
              },
            }))
          }
          onDropFile={(file) => void handleImageFile(file)}
          onTriggerUpload={() => fileInputRef.current?.click()}
          presets={BUILTIN_PRESETS}
          customPresets={customPresets}
          activePresetId={activePresetId}
          onSelectPreset={handleSelectPreset}
          onSaveCustomPreset={handleSaveCustomPreset}
          onDeleteCustomPreset={handleDeleteCustomPreset}
          onImportPresetFile={(file) => void handleImportPresetFile(file)}
          onExportCurrentPresetJson={handleExportCurrentPresetJson}
          maps={maps}
          selectedMap={selectedMap}
          onSelectMap={handleSelectMapFromSidebar}
          aiStatus={aiStatus}
          hasAiDepth={Boolean(aiDepth)}
          aiDepthStale={Boolean(aiDepth && aiPreprocessSig !== null && aiPreprocessSig !== preprocessGeoSig)}
          onEstimateAiDepth={() => void handleEstimateAiDepth()}
          onClearAiDepth={handleClearAiDepth}
          regionActive={regionActive}
          onOpenMaskEditor={() => setMaskModalOpen(true)}
          onResetRegion={handleResetRegion}
        />

        {/* Center Stage */}
        <section className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          {viewMode !== '2d' && (
            <div
              className={`flex-1 min-w-0 min-h-0 ${
                viewMode === 'split'
                  ? 'grid grid-cols-1 lg:grid-cols-2'
                  : 'flex'
              }`}
            >
              <Viewport3D
                maps={maps}
                normalFormat={params.normal.format}
                emissiveIntensity={params.emissive.intensity}
                meshType={meshType}
                customGeometry={customMesh?.viewportGeometry ?? null}
                meshAnalysis={customMesh?.analysis ?? null}
                uvRepeatU={uvRepeatU}
                uvRepeatV={uvRepeatV}
                uvRotationDeg={uvRotationDeg}
                onUvRepeatUChange={setUvRepeatU}
                onUvRepeatVChange={setUvRepeatV}
                onUvRotationDegChange={setUvRotationDeg}
                onMeshTypeChange={setMeshType}
                onTriggerMeshUpload={() => meshFileInputRef.current?.click()}
                onClearCustomMesh={handleClearCustomMesh}
                onAutoAdaptMesh={handleAutoAdaptMesh}
                onNotify={showToast}
              />
              {viewMode === 'split' && (
                <MapInspector2D
                  maps={maps}
                  selectedMap={selectedMap}
                  onSelectMap={setSelectedMap}
                  materialName={materialBaseName}
                />
              )}
            </div>
          )}

          {viewMode === '2d' && (
            <MapGrid2D
              maps={maps}
              materialName={materialBaseName}
              onInspectMap={handleInspectMapFromGrid}
            />
          )}
        </section>

        <RightInspector
          params={params}
          hasAiDepth={Boolean(aiDepth)}
          aiDepthBusy={aiStatus.state === 'loading' || aiStatus.state === 'running'}
          hasMeshBake={Boolean(customMesh?.bake)}
          onTriggerAiDepth={() => void handleEstimateAiDepth()}
          onTriggerMeshUpload={() => meshFileInputRef.current?.click()}
          onChange={updateParams}
        />
      </main>

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        defaultMaterialName={materialBaseName}
        defaultNormalFormat={params.normal.format}
        defaultUvScaleU={uvRepeatU}
        defaultUvScaleV={uvRepeatV}
        defaultUvRotationDeg={uvRotationDeg}
        meshAnalysis={customMesh?.analysis ?? null}
        onExport={handleExportBundle}
      />

      <RegionMaskModal
        isOpen={maskModalOpen}
        sourceElement={rawSourceElement}
        onClose={() => setMaskModalOpen(false)}
        onApply={handleApplyRegion}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-lg shadow-xl border text-xs font-medium transition-all ${
            toast.tone === 'error'
              ? 'bg-rose-950/95 border-rose-500/50 text-rose-200'
              : 'bg-[#151b28]/95 border-sky-500/40 text-sky-100'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <LanguageProvider>
      <StudioWorkspace />
    </LanguageProvider>
  );
}

export default App;

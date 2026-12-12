import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LanguageProvider, useI18n } from './i18n/LanguageContext';
import { HeaderBar } from './components/HeaderBar';
import { LeftSidebar } from './components/LeftSidebar';
import { Viewport3D } from './components/Viewport3D';
import { MapInspector2D } from './components/MapInspector2D';
import { MapGrid2D } from './components/MapGrid2D';
import { RightInspector } from './components/RightInspector';
import { ExportModal } from './components/ExportModal';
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
import { loadImageFromFile, resizeImageToRgba } from './engine/imageIO';
import { createSampleTextureCanvas, type SampleTextureId } from './engine/sampleTextures';
import { exportBundle, triggerDownload, type ExportBundleType } from './engine/exporters';
import type {
  ExportOptions,
  GeneratedMaps,
  MapChannel,
  MaterialParams,
  MaterialPreset,
  PreviewMeshType,
  ViewMode,
} from './engine/types';

interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'error';
}

const StudioWorkspace: React.FC = () => {
  const { t } = useI18n();

  const initialPreset = BUILTIN_PRESETS.find((p) => p.id === 'brick') ?? BUILTIN_PRESETS[0];

  const [sourceElement, setSourceElement] = useState<
    HTMLImageElement | HTMLCanvasElement | null
  >(null);
  const [sourceThumbUrl, setSourceThumbUrl] = useState<string>('');
  const [sourceDimensions, setSourceDimensions] = useState<{ w: number; h: number }>({
    w: 512,
    h: 512,
  });
  const [materialBaseName, setMaterialBaseName] = useState<string>('brick_wall');

  const [workResolution, setWorkResolution] = useState<256 | 512 | 1024>(512);
  const [viewMode, setViewMode] = useState<ViewMode>('split');
  const [selectedMap, setSelectedMap] = useState<MapChannel>('albedo');
  const [meshType, setMeshType] = useState<PreviewMeshType>('sphere');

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
  const workerRef = useRef<PbrWorkerClient | null>(null);
  const lastHistoryPushRef = useRef<number>(0);

  const showToast = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    const id = Date.now();
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3200);
  }, []);

  const applyNewSource = useCallback(
    (el: HTMLImageElement | HTMLCanvasElement, name: string) => {
      const w = el instanceof HTMLImageElement ? el.naturalWidth || el.width : el.width;
      const h = el instanceof HTMLImageElement ? el.naturalHeight || el.height : el.height;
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
    },
    []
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

  // Manage background PBR Worker lifecycle
  useEffect(() => {
    const client = new PbrWorkerClient();
    workerRef.current = client;
    return () => {
      client.dispose();
      workerRef.current = null;
    };
  }, []);

  // Push new source buffer to Worker when image or resolution changes
  useEffect(() => {
    if (!sourceRgba || !workerRef.current) return;
    workerRef.current.setSource(sourceRgba, workResolution, workResolution);
  }, [sourceRgba, workResolution]);

  // Run Smart PBR pipeline in background Web Worker (non-blocking)
  useEffect(() => {
    if (!sourceRgba || !workerRef.current) return;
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
  }, [sourceRgba, workResolution, params]);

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

        const exportMaps =
          options.resolution === workResolution &&
          options.normalFormat === params.normal.format &&
          maps
            ? maps
            : workerRef.current
              ? await workerRef.current.generateExport(
                  resizeImageToRgba(sourceElement, options.resolution),
                  options.resolution,
                  options.resolution,
                  exportParams
                )
              : null;

        if (!exportMaps) return;

        await exportBundle(bundleType, exportMaps, exportParams, options, meshType);
        showToast(t.toasts.exportSuccess);
      } catch (err) {
        console.error(err);
        showToast(t.toasts.exportError, 'error');
      }
    },
    [
      maps,
      meshType,
      params,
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

      <HeaderBar
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        workResolution={workResolution}
        onResolutionChange={setWorkResolution}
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
        />

        {/* Center Stage */}
        <section className="flex-1 min-w-0 min-h-0 flex overflow-hidden">
          {viewMode === '3d' && (
            <Viewport3D
              maps={maps}
              normalFormat={params.normal.format}
              meshType={meshType}
              onMeshTypeChange={setMeshType}
            />
          )}

          {viewMode === 'split' && (
            <div className="flex-1 min-w-0 min-h-0 grid grid-cols-1 lg:grid-cols-2">
              <Viewport3D
                maps={maps}
                normalFormat={params.normal.format}
                meshType={meshType}
                onMeshTypeChange={setMeshType}
              />
              <MapInspector2D
                maps={maps}
                selectedMap={selectedMap}
                onSelectMap={setSelectedMap}
                materialName={materialBaseName}
              />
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

        <RightInspector params={params} onChange={updateParams} />
      </main>

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        defaultMaterialName={materialBaseName}
        defaultNormalFormat={params.normal.format}
        onExport={handleExportBundle}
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

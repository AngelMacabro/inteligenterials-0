import React, { useEffect, useRef, useState } from 'react';
import {
  ImagePlus,
  BookmarkPlus,
  FileUp,
  FileDown,
  Trash2,
  Check,
  Grid2x2,
  Layers,
  Sparkles,
  Loader2,
  X,
  Scissors,
  RotateCcw,
} from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import type {
  AiDepthStatus,
  GeneratedMaps,
  MapChannel,
  MaterialPreset,
} from '../engine/types';

interface MiniMapThumbProps {
  label: string;
  buffer: Uint8ClampedArray;
  width: number;
  height: number;
  selected: boolean;
  onClick: () => void;
}

const MiniMapThumb: React.FC<MiniMapThumbProps> = ({
  label,
  buffer,
  width,
  height,
  selected,
  onClick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const thumbSize = 96;
    if (canvas.width !== thumbSize || canvas.height !== thumbSize) {
      canvas.width = thumbSize;
      canvas.height = thumbSize;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tmp = document.createElement('canvas');
    tmp.width = width;
    tmp.height = height;
    const tctx = tmp.getContext('2d');
    if (!tctx) return;
    tctx.putImageData(new ImageData(new Uint8ClampedArray(buffer), width, height), 0, 0);
    ctx.drawImage(tmp, 0, 0, thumbSize, thumbSize);
  }, [buffer, width, height]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative rounded-md overflow-hidden border transition-all text-left cursor-pointer ${
        selected
          ? 'border-sky-400 ring-1 ring-sky-400/50'
          : 'border-[#252b3b] hover:border-slate-500'
      }`}
    >
      <canvas ref={canvasRef} className="w-full aspect-square block bg-[#0c0e13]" />
      <div className="px-1.5 py-1 bg-[#141822]/95 border-t border-[#222836] flex items-center justify-between">
        <span className="text-[10px] font-medium text-slate-200 truncate">{label}</span>
      </div>
    </button>
  );
};

interface LeftSidebarProps {
  sourceThumbUrl: string;
  sourceDimensions: { w: number; h: number };
  seamlessEnabled: boolean;
  onToggleSeamless: () => void;
  onDropFile: (file: File) => void;
  onTriggerUpload: () => void;
  presets: MaterialPreset[];
  customPresets: MaterialPreset[];
  activePresetId: string | null;
  onSelectPreset: (preset: MaterialPreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onImportPresetFile: (file: File) => void;
  onExportCurrentPresetJson: () => void;
  maps: GeneratedMaps | null;
  selectedMap: MapChannel;
  onSelectMap: (ch: MapChannel) => void;
  aiStatus: AiDepthStatus;
  hasAiDepth: boolean;
  aiDepthStale?: boolean;
  onEstimateAiDepth: () => void;
  onClearAiDepth: () => void;
  regionActive: boolean;
  onOpenMaskEditor: () => void;
  onResetRegion: () => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  sourceThumbUrl,
  sourceDimensions,
  seamlessEnabled,
  onToggleSeamless,
  onDropFile,
  onTriggerUpload,
  presets,
  customPresets,
  activePresetId,
  onSelectPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onImportPresetFile,
  onExportCurrentPresetJson,
  maps,
  selectedMap,
  onSelectMap,
  aiStatus,
  hasAiDepth,
  aiDepthStale,
  onEstimateAiDepth,
  onClearAiDepth,
  regionActive,
  onOpenMaskEditor,
  onResetRegion,
}) => {
  const { t } = useI18n();
  const [dragging, setDragging] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const importInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(true);
  };
  const handleDragLeave = () => setDragging(false);
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onDropFile(file);
  };

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim()) return;
    onSaveCustomPreset(newPresetName.trim());
    setNewPresetName('');
    setSavingNew(false);
  };

  const mapItems: Array<{ channel: MapChannel; label: string; buf?: Uint8ClampedArray }> =
    maps
      ? [
          { channel: 'albedo', label: t.maps.albedo, buf: maps.albedo },
          { channel: 'normal', label: t.maps.normal, buf: maps.normal },
          { channel: 'height', label: t.maps.height, buf: maps.heightMap },
          { channel: 'roughness', label: t.maps.roughness, buf: maps.roughness },
          { channel: 'metallic', label: t.maps.metallic, buf: maps.metallic },
          { channel: 'ao', label: t.maps.ao, buf: maps.ao },
          { channel: 'curvature', label: t.maps.curvature, buf: maps.curvature },
          { channel: 'orm', label: 'ORM', buf: maps.orm },
          { channel: 'emissive', label: t.maps.emissive, buf: maps.emissive },
        ]
      : [];

  return (
    <aside className="w-64 xl:w-72 shrink-0 bg-[#12151d] border-r border-[#232838] flex flex-col overflow-y-auto select-none">
      {/* Source Image Card */}
      <div className="p-3 border-b border-[#232838]">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t.left.sourceImage}
          </span>
          <span className="text-[10px] font-mono text-slate-500 tabular-nums">
            {sourceDimensions.w}×{sourceDimensions.h}
          </span>
        </div>

        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={onTriggerUpload}
          className={`relative rounded-lg border-2 border-dashed p-2 transition-colors cursor-pointer flex items-center gap-2.5 ${
            dragging
              ? 'border-sky-400 bg-sky-500/10'
              : 'border-[#293042] bg-[#0e1118] hover:border-slate-500'
          }`}
        >
          {sourceThumbUrl ? (
            <img
              src={sourceThumbUrl}
              alt="Source"
              className="w-14 h-14 rounded object-cover border border-[#2a3142] shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded bg-[#171c26] flex items-center justify-center shrink-0">
              <ImagePlus className="w-5 h-5 text-slate-500" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-200 truncate">
              {t.left.dropHere}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">
              {t.left.dropHint}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleSeamless}
          className={`mt-2 w-full flex items-center justify-between px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
            seamlessEnabled
              ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
              : 'bg-[#171b24] border-[#252c3d] text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Grid2x2 className="w-3.5 h-3.5" />
            {t.left.quickSeamless}
          </span>
          <span
            className={`w-3.5 h-3.5 rounded flex items-center justify-center ${
              seamlessEnabled ? 'bg-sky-500 text-slate-950' : 'bg-[#262d3d]'
            }`}
          >
            {seamlessEnabled && <Check className="w-2.5 h-2.5 stroke-[3]" />}
          </span>
        </button>

        {/* Region / Mask Editor Action */}
        <div className="mt-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenMaskEditor}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
              regionActive
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200 hover:bg-amber-500/25'
                : 'bg-[#171b24] border-[#252c3d] text-slate-300 hover:border-slate-500'
            }`}
          >
            <Scissors className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="truncate">{t.left.cropMaskBtn}</span>
          </button>

          {regionActive && (
            <button
              type="button"
              onClick={onResetRegion}
              title={t.left.resetRegionBtn}
              className="p-1.5 rounded-md bg-[#171b24] hover:bg-[#222838] border border-[#2a3144] text-slate-300 hover:text-amber-300 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* AI Depth Estimation Card */}
        <div className="mt-2.5 pt-2.5 border-t border-[#1e2330] space-y-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1 truncate">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t.left.aiDepthTitle}</span>
            </span>
            {aiStatus.backend && hasAiDepth && (
              <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                {aiStatus.backend}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={aiStatus.state === 'loading' || aiStatus.state === 'running'}
              onClick={onEstimateAiDepth}
              className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-medium text-emerald-200 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {aiStatus.state === 'loading' || aiStatus.state === 'running' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">
                    {aiStatus.state === 'loading'
                      ? `${t.left.aiDepthLoading} ${aiStatus.progress}%`
                      : aiStatus.message
                        ? `${t.left.aiDepthRunning} (${aiStatus.message})`
                        : t.left.aiDepthRunning}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{hasAiDepth ? t.left.aiDepthRecompute : t.left.aiDepthBtn}</span>
                </>
              )}
            </button>

            {hasAiDepth && (
              <button
                type="button"
                onClick={onClearAiDepth}
                title={t.left.aiDepthClear}
                className="p-1.5 rounded-md bg-[#1a1f2b] hover:bg-rose-500/20 border border-[#2a3144] hover:border-rose-500/40 text-slate-300 hover:text-rose-200 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {(aiStatus.state === 'loading' || aiStatus.state === 'running') && (
            <div className="w-full h-1.5 rounded-full bg-[#0d1017] overflow-hidden border border-[#222837]">
              <div
                className="h-full bg-emerald-400 transition-all duration-200"
                style={{
                  width: `${aiStatus.state === 'running' ? 100 : Math.max(8, aiStatus.progress)}%`,
                }}
              />
            </div>
          )}

          <p className="text-[10px] text-slate-500 leading-snug">{t.left.aiDepthHint}</p>
          {aiDepthStale && hasAiDepth && (
            <p className="text-[10px] text-amber-300 leading-snug">{t.left.aiDepthStaleHint}</p>
          )}
        </div>
      </div>

      {/* Presets */}
      <div className="p-3 border-b border-[#232838]">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            {t.left.presetsTitle}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1 max-h-60 overflow-y-auto pr-0.5">
          {presets.map((preset) => {
            const translated = preset.translationKey
              ? t.presets[preset.translationKey]
              : { name: preset.name, desc: preset.description };
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className={`w-full text-left px-2.5 py-1.5 rounded-md border transition-all cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 border-sky-500/45 text-slate-100'
                    : 'bg-[#161a24] border-[#222837] hover:border-[#343d54] text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium truncate">{translated.name}</span>
                  <span
                    className={`text-[9px] uppercase px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                      preset.category === 'metal'
                        ? 'bg-amber-500/15 text-amber-300'
                        : preset.category === 'organic'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : preset.category === 'architectural'
                            ? 'bg-indigo-500/15 text-indigo-300'
                            : 'bg-slate-700/60 text-slate-300'
                    }`}
                  >
                    {preset.category}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 truncate mt-0.5">
                  {translated.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* Custom Presets Bar */}
        <div className="mt-3 pt-2.5 border-t border-[#1e2330]">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold text-slate-400">
              {t.left.customPresetsTitle}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSavingNew((s) => !s)}
                title={t.left.savePreset}
                className="p-1 rounded bg-[#1a1f2b] hover:bg-[#252c3d] text-slate-300 border border-[#2a3144] cursor-pointer"
              >
                <BookmarkPlus className="w-3.5 h-3.5 text-sky-400" />
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                title={t.left.importPreset}
                className="p-1 rounded bg-[#1a1f2b] hover:bg-[#252c3d] text-slate-300 border border-[#2a3144] cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onExportCurrentPresetJson}
                title={t.left.exportPreset}
                className="p-1 rounded bg-[#1a1f2b] hover:bg-[#252c3d] text-slate-300 border border-[#2a3144] cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5" />
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportPresetFile(file);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {savingNew && (
            <form onSubmit={handleSaveSubmit} className="flex gap-1 mb-2">
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder={t.left.presetNamePrompt}
                autoFocus
                className="flex-1 min-w-0 bg-[#0d1017] border border-sky-500/40 rounded px-2 py-1 text-xs text-slate-100 outline-none"
              />
              <button
                type="submit"
                className="px-2 py-1 rounded bg-sky-500 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                OK
              </button>
            </form>
          )}

          {customPresets.length === 0 ? (
            <p className="text-[10px] text-slate-500 italic">{t.left.noCustomPresets}</p>
          ) : (
            <div className="space-y-1">
              {customPresets.map((cp) => (
                <div
                  key={cp.id}
                  className={`flex items-center justify-between rounded border px-2 py-1 text-xs ${
                    activePresetId === cp.id
                      ? 'bg-sky-500/15 border-sky-500/45 text-slate-100'
                      : 'bg-[#161a24] border-[#222837] text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPreset(cp)}
                    className="flex-1 text-left truncate cursor-pointer"
                  >
                    {cp.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPreset(cp.id)}
                    className="p-0.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Generated Maps Strip */}
      <div className="p-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            {t.left.mapsTitle}
          </span>
          <span className="text-[10px] text-slate-500">{t.left.clickToInspect}</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {mapItems.map(
            (item) =>
              item.buf &&
              maps && (
                <MiniMapThumb
                  key={item.channel}
                  label={item.label}
                  buffer={item.buf}
                  width={maps.width}
                  height={maps.height}
                  selected={selectedMap === item.channel}
                  onClick={() => onSelectMap(item.channel)}
                />
              )
          )}
        </div>
      </div>
    </aside>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import {
  Upload,
  Sparkles,
  Download,
  Undo2,
  Redo2,
  RotateCcw,
  Box,
  Columns2,
  LayoutGrid,
  ChevronDown,
  Languages,
  Cpu,
  Zap,
} from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import type { ComputeEngineMode, ViewMode, WorkResolution } from '../engine/types';
import type { SampleTextureId } from '../engine/sampleTextures';

interface HeaderBarProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
  workResolution: WorkResolution;
  onResolutionChange: (res: WorkResolution) => void;
  computeEngine: ComputeEngineMode;
  gpuSupported: boolean;
  onComputeEngineChange: (mode: ComputeEngineMode) => void;
  computeTimeMs: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onTriggerUpload: () => void;
  onLoadSample: (id: SampleTextureId) => void;
  onOpenExport: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  viewMode,
  onViewModeChange,
  workResolution,
  onResolutionChange,
  computeEngine,
  gpuSupported,
  onComputeEngineChange,
  computeTimeMs,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onReset,
  onTriggerUpload,
  onLoadSample,
  onOpenExport,
}) => {
  const { t, lang, toggleLang } = useI18n();
  const [samplesOpen, setSamplesOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSamplesOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, []);

  const samples: Array<{ id: SampleTextureId; label: string; dot: string }> = [
    { id: 'brick', label: t.samples.brick, dot: 'bg-orange-500' },
    { id: 'rusted-steel', label: t.samples.rustedSteel, dot: 'bg-amber-600' },
    { id: 'oak-wood', label: t.samples.oakWood, dot: 'bg-yellow-700' },
    { id: 'cobblestone', label: t.samples.cobblestone, dot: 'bg-slate-400' },
  ];

  return (
    <header className="h-13 shrink-0 bg-[#12151d] border-b border-[#232838] px-3 flex items-center justify-between gap-2 select-none z-30">
      {/* Brand + Image Input */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 pr-2 border-r border-[#232838]">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow-sm shadow-sky-500/20">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div className="leading-tight hidden sm:block">
            <div className="text-sm font-bold tracking-tight text-slate-100">
              {t.app.name}
            </div>
            <div className="text-[10px] text-slate-400 font-medium">
              {t.app.subtitle}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onTriggerUpload}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#1b202c] hover:bg-[#232a3a] border border-[#2c3448] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5 text-sky-400" />
          <span className="hidden md:inline">{t.app.uploadImage}</span>
        </button>

        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setSamplesOpen((o) => !o)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181c26] hover:bg-[#212736] border border-[#272e40] text-xs font-medium text-slate-300 transition-colors cursor-pointer"
          >
            <span>{t.app.samples}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {samplesOpen && (
            <div className="absolute left-0 mt-1.5 w-48 rounded-lg bg-[#161a24] border border-[#2b3347] shadow-xl py-1 z-50">
              {samples.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onLoadSample(s.id);
                    setSamplesOpen(false);
                  }}
                  className="w-full px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-[#222838] flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <span className={`w-2 h-2 rounded-full ${s.dot}`} />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* View Mode + Resolution */}
      <div className="flex items-center gap-2">
        <div className="flex items-center bg-[#0d1017] p-0.5 rounded-lg border border-[#232838]">
          {(
            [
              { id: '3d', label: t.app.view3d, icon: Box },
              { id: 'split', label: t.app.viewSplit, icon: Columns2 },
              { id: '2d', label: t.app.view2d, icon: LayoutGrid },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onViewModeChange(id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden lg:inline">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden md:flex items-center gap-1 bg-[#0d1017] p-0.5 rounded-lg border border-[#232838]">
          {([256, 512, 1024, 2048] as const).map((res) => (
            <button
              key={res}
              type="button"
              onClick={() => onResolutionChange(res)}
              className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums transition-colors cursor-pointer ${
                workResolution === res
                  ? 'bg-[#212736] text-sky-300 font-semibold'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title={`${t.app.resolution}: ${res}px`}
            >
              {res === 2048 ? '2K' : res}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() =>
            gpuSupported &&
            onComputeEngineChange(computeEngine === 'gpu' ? 'cpu' : 'gpu')
          }
          disabled={!gpuSupported}
          title={t.app.engineTooltip}
          className={`hidden xl:flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] font-mono transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            computeEngine === 'gpu'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-[#0e1118] border-[#222736] text-slate-300 hover:border-slate-500'
          }`}
        >
          {computeEngine === 'gpu' ? (
            <Zap className="w-3 h-3 text-emerald-400" />
          ) : (
            <Cpu className="w-3 h-3 text-sky-400" />
          )}
          <span>{computeEngine === 'gpu' ? 'GPU' : 'CPU'}</span>
          <span className="text-slate-400 tabular-nums">{computeTimeMs} ms</span>
        </button>
      </div>

      {/* History + Language + Export */}
      <div className="flex items-center gap-1.5">
        <div className="hidden sm:flex items-center gap-1 pr-1.5 border-r border-[#232838]">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={t.app.undo}
            className="p-1.5 rounded-md text-slate-300 hover:bg-[#1e2433] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title={t.app.redo}
            className="p-1.5 rounded-md text-slate-300 hover:bg-[#1e2433] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onReset}
            title={t.app.resetAll}
            className="p-1.5 rounded-md text-slate-300 hover:bg-[#1e2433] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={toggleLang}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md bg-[#181c26] hover:bg-[#212736] border border-[#272e40] text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
          title="Español / English"
        >
          <Languages className="w-3.5 h-3.5 text-sky-400" />
          <span>{lang.toUpperCase()}</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs shadow-sm shadow-sky-500/25 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t.app.exportBtn}</span>
        </button>
      </div>
    </header>
  );
};

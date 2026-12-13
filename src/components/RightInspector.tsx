import React, { useState } from 'react';
import {
  Wand2,
  SlidersHorizontal,
  Sparkles,
  ChevronDown,
  ChevronRight,
  Box,
} from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { DEFAULT_PARAMS } from '../engine/presets';
import { SliderControl } from './SliderControl';
import type {
  EmissiveMode,
  HeightSource,
  MaterialParams,
  MetallicMode,
  NormalFormat,
  SeamlessAxis,
  SeamlessMode,
} from '../engine/types';

type InspectorTab = 'adapt' | 'pbr' | 'smart';

interface RightInspectorProps {
  params: MaterialParams;
  hasAiDepth: boolean;
  aiDepthBusy: boolean;
  hasMeshBake: boolean;
  onTriggerAiDepth: () => void;
  onTriggerMeshUpload: () => void;
  onChange: (updater: (prev: MaterialParams) => MaterialParams) => void;
}

interface SectionCardProps {
  title: string;
  defaultOpen?: boolean;
  accent?: 'sky' | 'amber';
  children: React.ReactNode;
}

const SectionCard: React.FC<SectionCardProps> = ({
  title,
  defaultOpen = true,
  accent = 'sky',
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-lg bg-[#161a24] border border-[#242a3a] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[#1c212e] transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              accent === 'amber' ? 'bg-amber-400' : 'bg-sky-400'
            }`}
          />
          {title}
        </span>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1.5 border-t border-[#1e2432] space-y-3">
          {children}
        </div>
      )}
    </div>
  );
};

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, checked, onChange }) => (
  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
    <span>{label}</span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-9 h-5 rounded-full p-0.5 transition-colors cursor-pointer ${
        checked ? 'bg-sky-500' : 'bg-[#262d3e]'
      }`}
    >
      <div
        className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </button>
  </label>
);

interface ColorRowProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

const ColorRow: React.FC<ColorRowProps> = ({ label, value, onChange }) => (
  <div className="flex items-center justify-between text-xs">
    <span className="text-slate-300 font-medium">{label}</span>
    <div className="flex items-center gap-2">
      <span className="font-mono text-[10px] text-slate-400 uppercase">{value}</span>
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-7 h-5 rounded border border-[#2d3548] bg-transparent cursor-pointer"
      />
    </div>
  </div>
);

export const RightInspector: React.FC<RightInspectorProps> = ({
  params,
  hasAiDepth,
  aiDepthBusy,
  hasMeshBake,
  onTriggerAiDepth,
  onTriggerMeshUpload,
  onChange,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<InspectorTab>('adapt');

  const updatePre = <K extends keyof MaterialParams['preprocess']>(
    key: K,
    val: MaterialParams['preprocess'][K]
  ) =>
    onChange((p) => ({
      ...p,
      preprocess: { ...p.preprocess, [key]: val },
    }));

  const updateHeight = <K extends keyof MaterialParams['height']>(
    key: K,
    val: MaterialParams['height'][K]
  ) =>
    onChange((p) => ({
      ...p,
      height: { ...p.height, [key]: val },
    }));

  const updateNormal = <K extends keyof MaterialParams['normal']>(
    key: K,
    val: MaterialParams['normal'][K]
  ) =>
    onChange((p) => ({
      ...p,
      normal: { ...p.normal, [key]: val },
    }));

  const updateAo = <K extends keyof MaterialParams['ao']>(
    key: K,
    val: MaterialParams['ao'][K]
  ) =>
    onChange((p) => ({
      ...p,
      ao: { ...p.ao, [key]: val },
    }));

  const updateRough = <K extends keyof MaterialParams['roughness']>(
    key: K,
    val: MaterialParams['roughness'][K]
  ) =>
    onChange((p) => ({
      ...p,
      roughness: { ...p.roughness, [key]: val },
    }));

  const updateMetal = <K extends keyof MaterialParams['metallic']>(
    key: K,
    val: MaterialParams['metallic'][K]
  ) =>
    onChange((p) => ({
      ...p,
      metallic: { ...p.metallic, [key]: val },
    }));

  const updateEmissive = <K extends keyof MaterialParams['emissive']>(
    key: K,
    val: MaterialParams['emissive'][K]
  ) =>
    onChange((p) => ({
      ...p,
      emissive: { ...p.emissive, [key]: val },
    }));

  const updateSmart = <K extends keyof MaterialParams['smart']>(
    key: K,
    val: MaterialParams['smart'][K]
  ) =>
    onChange((p) => ({
      ...p,
      smart: { ...p.smart, [key]: val },
    }));

  const tabs: Array<{ id: InspectorTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'adapt', label: t.tabs.adapt, icon: Wand2 },
    { id: 'pbr', label: t.tabs.pbr, icon: SlidersHorizontal },
    { id: 'smart', label: t.tabs.smart, icon: Sparkles },
  ];

  return (
    <aside className="w-72 xl:w-80 shrink-0 bg-[#12151d] border-l border-[#232838] flex flex-col select-none min-h-0">
      {/* 3-Tab Header */}
      <div className="p-2 border-b border-[#232838] grid grid-cols-3 gap-1 bg-[#10131a]">
        {tabs.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                active
                  ? id === 'smart'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Parameter Scroll Area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {tab === 'adapt' && (
          <>
            <SectionCard title={t.params.orientationSection} defaultOpen={false}>
              <div className="space-y-1">
                <span className="text-xs text-slate-300 font-medium block">
                  {t.params.rotation90}
                </span>
                <div className="grid grid-cols-4 gap-1 bg-[#0e1118] p-0.5 rounded border border-[#242a3a]">
                  {([0, 90, 180, 270] as const).map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      onClick={() =>
                        onChange((p) => ({
                          ...p,
                          preprocess: { ...p.preprocess, rotation90: deg, rotationAngle: 0 },
                        }))
                      }
                      className={`py-1 rounded text-[10px] font-mono font-medium transition-colors cursor-pointer ${
                        params.preprocess.rotation90 === deg &&
                        Math.abs(params.preprocess.rotationAngle ?? 0) < 0.5
                          ? 'bg-[#22293a] text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {deg}°
                    </button>
                  ))}
                </div>
              </div>
              <SliderControl
                label={t.params.rotationAngle}
                value={params.preprocess.rotationAngle ?? 0}
                defaultValue={DEFAULT_PARAMS.preprocess.rotationAngle}
                min={-180}
                max={180}
                step={1}
                decimals={0}
                unit="°"
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('rotationAngle', v)}
              />
              <ToggleRow
                label={t.params.flipX}
                checked={params.preprocess.flipX}
                onChange={(v) => updatePre('flipX', v)}
              />
              <ToggleRow
                label={t.params.flipY}
                checked={params.preprocess.flipY}
                onChange={(v) => updatePre('flipY', v)}
              />
              <SliderControl
                label={t.params.cylindricalUnwrap}
                value={params.preprocess.cylindricalUnwrap}
                defaultValue={DEFAULT_PARAMS.preprocess.cylindricalUnwrap}
                min={0}
                max={1}
                step={0.02}
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('cylindricalUnwrap', v)}
              />
              <SliderControl
                label={t.params.helicalShear}
                value={params.preprocess.helicalShear}
                defaultValue={DEFAULT_PARAMS.preprocess.helicalShear}
                min={-1}
                max={1}
                step={0.02}
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('helicalShear', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.seamlessSection}>
              <ToggleRow
                label={t.params.seamlessEnabled}
                checked={params.preprocess.seamlessEnabled}
                onChange={(v) => updatePre('seamlessEnabled', v)}
              />
              {params.preprocess.seamlessEnabled && (
                <>
                  <div className="space-y-1">
                    <span className="text-xs text-slate-300 font-medium block">
                      {t.params.seamlessMode}
                    </span>
                    <div className="grid grid-cols-3 gap-1 bg-[#0e1118] p-0.5 rounded border border-[#242a3a]">
                      {(
                        [
                          { id: 'quilting', label: t.params.modeQuilting },
                          { id: 'crossfade', label: t.params.modeCrossfade },
                          { id: 'mirror', label: t.params.modeMirror },
                        ] as Array<{ id: SeamlessMode; label: string }>
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updatePre('seamlessMode', m.id)}
                          className={`py-1 px-1 rounded text-[10px] font-medium transition-colors cursor-pointer truncate ${
                            params.preprocess.seamlessMode === m.id
                              ? 'bg-[#22293a] text-sky-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                          title={m.label}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {(params.preprocess.seamlessMode === 'crossfade' ||
                    params.preprocess.seamlessMode === 'quilting') && (
                    <SliderControl
                      label={t.params.seamlessBlend}
                      value={params.preprocess.seamlessBlend}
                      defaultValue={DEFAULT_PARAMS.preprocess.seamlessBlend}
                      min={0.05}
                      max={0.48}
                      step={0.01}
                      resetHint={t.params.resetHint}
                      onChange={(v) => updatePre('seamlessBlend', v)}
                    />
                  )}
                  <div className="space-y-1">
                    <span className="text-xs text-slate-300 font-medium block">
                      {t.params.seamlessAxis}
                    </span>
                    <div className="grid grid-cols-3 gap-1 bg-[#0e1118] p-0.5 rounded border border-[#242a3a]">
                      {(
                        [
                          { id: 'xy', label: t.params.axisXY },
                          { id: 'y', label: t.params.axisY },
                          { id: 'x', label: t.params.axisX },
                        ] as Array<{ id: SeamlessAxis; label: string }>
                      ).map((ax) => (
                        <button
                          key={ax.id}
                          type="button"
                          onClick={() => updatePre('seamlessAxis', ax.id)}
                          className={`py-1 px-1 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                            params.preprocess.seamlessAxis === ax.id
                              ? 'bg-[#22293a] text-sky-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {ax.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </SectionCard>

            <SectionCard title={t.params.delightSection}>
              <SliderControl
                label={t.params.delightStrength}
                value={params.preprocess.delightStrength}
                defaultValue={DEFAULT_PARAMS.preprocess.delightStrength}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('delightStrength', v)}
              />
              <SliderControl
                label={t.params.delightRadius}
                value={params.preprocess.delightRadius}
                defaultValue={DEFAULT_PARAMS.preprocess.delightRadius}
                min={8}
                max={72}
                step={1}
                decimals={0}
                unit=" px"
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('delightRadius', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.colorSection}>
              <SliderControl
                label={t.params.hue}
                value={params.preprocess.hue}
                defaultValue={DEFAULT_PARAMS.preprocess.hue}
                min={-180}
                max={180}
                step={1}
                decimals={0}
                unit="°"
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('hue', v)}
              />
              <SliderControl
                label={t.params.saturation}
                value={params.preprocess.saturation}
                defaultValue={DEFAULT_PARAMS.preprocess.saturation}
                min={-1}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('saturation', v)}
              />
              <SliderControl
                label={t.params.brightness}
                value={params.preprocess.brightness}
                defaultValue={DEFAULT_PARAMS.preprocess.brightness}
                min={-0.5}
                max={0.5}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('brightness', v)}
              />
              <SliderControl
                label={t.params.contrast}
                value={params.preprocess.contrast}
                defaultValue={DEFAULT_PARAMS.preprocess.contrast}
                min={-0.5}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('contrast', v)}
              />
              <ColorRow
                label={t.params.tintColor}
                value={params.preprocess.tintColor}
                onChange={(hex) => updatePre('tintColor', hex)}
              />
              <SliderControl
                label={t.params.tintStrength}
                value={params.preprocess.tintStrength}
                defaultValue={DEFAULT_PARAMS.preprocess.tintStrength}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updatePre('tintStrength', v)}
              />
            </SectionCard>
          </>
        )}

        {tab === 'pbr' && (
          <>
            <SectionCard title={t.params.heightSection}>
              <div className="space-y-1">
                <span className="text-xs text-slate-300 font-medium block">
                  {t.params.heightSource}
                </span>
                <select
                  value={params.height.source}
                  onChange={(e) => updateHeight('source', e.target.value as HeightSource)}
                  className="w-full bg-[#0e1118] border border-[#262d3e] rounded px-2 py-1 text-xs text-slate-200 outline-none cursor-pointer"
                >
                  <option value="luminance">{t.params.srcLuminance}</option>
                  <option value="red">{t.params.srcRed}</option>
                  <option value="green">{t.params.srcGreen}</option>
                  <option value="blue">{t.params.srcBlue}</option>
                  <option value="saturation">{t.params.srcSaturation}</option>
                </select>
              </div>
              <ToggleRow
                label={t.params.invert}
                checked={params.height.invert}
                onChange={(v) => updateHeight('invert', v)}
              />
              <SliderControl
                label={t.params.contrast}
                value={params.height.contrast}
                defaultValue={DEFAULT_PARAMS.height.contrast}
                min={0.2}
                max={3}
                step={0.05}
                resetHint={t.params.resetHint}
                onChange={(v) => updateHeight('contrast', v)}
              />
              <SliderControl
                label={t.params.brightness}
                value={params.height.brightness}
                defaultValue={DEFAULT_PARAMS.height.brightness}
                min={-0.5}
                max={0.5}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateHeight('brightness', v)}
              />
              <SliderControl
                label={t.params.blur}
                value={params.height.blur}
                defaultValue={DEFAULT_PARAMS.height.blur}
                min={0}
                max={8}
                step={0.1}
                decimals={1}
                resetHint={t.params.resetHint}
                onChange={(v) => updateHeight('blur', v)}
              />
              <SliderControl
                label={t.params.detailBalance}
                value={params.height.detailBalance}
                defaultValue={DEFAULT_PARAMS.height.detailBalance}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateHeight('detailBalance', v)}
              />

              <div className="pt-2 border-t border-[#1e2432] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-emerald-300 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    {t.left.aiDepthTitle}
                  </span>
                  {!hasAiDepth && (
                    <button
                      type="button"
                      disabled={aiDepthBusy}
                      onClick={onTriggerAiDepth}
                      className="px-2 py-0.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-[10px] font-semibold text-emerald-200 cursor-pointer disabled:opacity-50"
                    >
                      {t.left.aiDepthBtn}
                    </button>
                  )}
                </div>
                {hasAiDepth && (
                  <>
                    <SliderControl
                      label={t.params.aiDepthBlend}
                      value={params.height.aiDepthBlend}
                      defaultValue={DEFAULT_PARAMS.height.aiDepthBlend}
                      min={0}
                      max={1}
                      step={0.01}
                      resetHint={t.params.resetHint}
                      onChange={(v) => updateHeight('aiDepthBlend', v)}
                    />
                    <SliderControl
                      label={t.params.aiDetailPreserve}
                      value={params.height.aiDetailPreserve}
                      defaultValue={DEFAULT_PARAMS.height.aiDetailPreserve}
                      min={0}
                      max={1}
                      step={0.01}
                      resetHint={t.params.resetHint}
                      onChange={(v) => updateHeight('aiDetailPreserve', v)}
                    />
                    <SliderControl
                      label={t.params.aiFlatness}
                      value={params.height.aiFlatness}
                      defaultValue={DEFAULT_PARAMS.height.aiFlatness}
                      min={0}
                      max={1}
                      step={0.01}
                      resetHint={t.params.resetHint}
                      onChange={(v) => updateHeight('aiFlatness', v)}
                    />
                  </>
                )}
              </div>
            </SectionCard>

            <SectionCard title={t.params.normalSection}>
              <SliderControl
                label={t.params.strength}
                value={params.normal.strength}
                defaultValue={DEFAULT_PARAMS.normal.strength}
                min={0}
                max={6}
                step={0.05}
                resetHint={t.params.resetHint}
                onChange={(v) => updateNormal('strength', v)}
              />
              <SliderControl
                label={t.params.detailSharpness}
                value={params.normal.detailSharpness}
                defaultValue={DEFAULT_PARAMS.normal.detailSharpness}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateNormal('detailSharpness', v)}
              />
              <SliderControl
                label={t.params.mediumWeight}
                value={params.normal.mediumWeight}
                defaultValue={DEFAULT_PARAMS.normal.mediumWeight}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateNormal('mediumWeight', v)}
              />
              <SliderControl
                label={t.params.largeWeight}
                value={params.normal.largeWeight}
                defaultValue={DEFAULT_PARAMS.normal.largeWeight}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateNormal('largeWeight', v)}
              />
              <div className="space-y-1">
                <span className="text-xs text-slate-300 font-medium block">
                  {t.params.normalFormat}
                </span>
                <div className="grid grid-cols-2 gap-1 bg-[#0e1118] p-0.5 rounded border border-[#242a3a]">
                  {(
                    [
                      { id: 'opengl', label: 'OpenGL (+Y)' },
                      { id: 'directx', label: 'DirectX (-Y)' },
                    ] as Array<{ id: NormalFormat; label: string }>
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => updateNormal('format', f.id)}
                      className={`py-1 px-1.5 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                        params.normal.format === f.id
                          ? 'bg-[#22293a] text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <ToggleRow
                label={t.params.invertX}
                checked={params.normal.invertX}
                onChange={(v) => updateNormal('invertX', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.aoSection} defaultOpen={false}>
              <SliderControl
                label={t.params.intensity}
                value={params.ao.intensity}
                defaultValue={DEFAULT_PARAMS.ao.intensity}
                min={0}
                max={2}
                step={0.02}
                resetHint={t.params.resetHint}
                onChange={(v) => updateAo('intensity', v)}
              />
              <SliderControl
                label={t.params.radius}
                value={params.ao.radius}
                defaultValue={DEFAULT_PARAMS.ao.radius}
                min={2}
                max={24}
                step={1}
                decimals={0}
                unit=" px"
                resetHint={t.params.resetHint}
                onChange={(v) => updateAo('radius', v)}
              />
              <SliderControl
                label={t.params.contrast}
                value={params.ao.contrast}
                defaultValue={DEFAULT_PARAMS.ao.contrast}
                min={0.5}
                max={3}
                step={0.05}
                resetHint={t.params.resetHint}
                onChange={(v) => updateAo('contrast', v)}
              />
              <SliderControl
                label={t.params.albedoBake}
                value={params.ao.albedoBake}
                defaultValue={DEFAULT_PARAMS.ao.albedoBake}
                min={0}
                max={0.8}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateAo('albedoBake', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.roughnessSection}>
              <SliderControl
                label={t.params.baseMin}
                value={params.roughness.baseMin}
                defaultValue={DEFAULT_PARAMS.roughness.baseMin}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateRough('baseMin', v)}
              />
              <SliderControl
                label={t.params.baseMax}
                value={params.roughness.baseMax}
                defaultValue={DEFAULT_PARAMS.roughness.baseMax}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateRough('baseMax', v)}
              />
              <ToggleRow
                label={t.params.invert}
                checked={params.roughness.invert}
                onChange={(v) => updateRough('invert', v)}
              />
              <SliderControl
                label={t.params.contrast}
                value={params.roughness.contrast}
                defaultValue={DEFAULT_PARAMS.roughness.contrast}
                min={0.2}
                max={3}
                step={0.05}
                resetHint={t.params.resetHint}
                onChange={(v) => updateRough('contrast', v)}
              />
              <SliderControl
                label={t.params.varianceBoost}
                value={params.roughness.varianceBoost}
                defaultValue={DEFAULT_PARAMS.roughness.varianceBoost}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateRough('varianceBoost', v)}
              />
              <SliderControl
                label={t.params.cavityRoughness}
                value={params.roughness.cavityRoughness}
                defaultValue={DEFAULT_PARAMS.roughness.cavityRoughness}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateRough('cavityRoughness', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.metallicSection}>
              <div className="space-y-1">
                <span className="text-xs text-slate-300 font-medium block">
                  {t.params.metallicMode}
                </span>
                <select
                  value={params.metallic.mode}
                  onChange={(e) => updateMetal('mode', e.target.value as MetallicMode)}
                  className="w-full bg-[#0e1118] border border-[#262d3e] rounded px-2 py-1 text-xs text-slate-200 outline-none cursor-pointer"
                >
                  <option value="uniform">{t.params.modeUniform}</option>
                  <option value="luminance">{t.params.modeLuminance}</option>
                  <option value="chroma_split">{t.params.modeChromaSplit}</option>
                </select>
              </div>
              <SliderControl
                label={t.params.baseValue}
                value={params.metallic.baseValue}
                defaultValue={DEFAULT_PARAMS.metallic.baseValue}
                min={0}
                max={1}
                step={0.01}
                resetHint={t.params.resetHint}
                onChange={(v) => updateMetal('baseValue', v)}
              />
              {params.metallic.mode !== 'uniform' && (
                <>
                  <SliderControl
                    label={t.params.threshold}
                    value={params.metallic.threshold}
                    defaultValue={DEFAULT_PARAMS.metallic.threshold}
                    min={0}
                    max={1}
                    step={0.01}
                    resetHint={t.params.resetHint}
                    onChange={(v) => updateMetal('threshold', v)}
                  />
                  <SliderControl
                    label={t.params.softness}
                    value={params.metallic.softness}
                    defaultValue={DEFAULT_PARAMS.metallic.softness}
                    min={0.02}
                    max={0.5}
                    step={0.01}
                    resetHint={t.params.resetHint}
                    onChange={(v) => updateMetal('softness', v)}
                  />
                  <ToggleRow
                    label={t.params.invert}
                    checked={params.metallic.invert}
                    onChange={(v) => updateMetal('invert', v)}
                  />
                </>
              )}
              {params.metallic.mode === 'chroma_split' && (
                <SliderControl
                  label={t.params.rustDesaturation}
                  value={params.metallic.rustDesaturation}
                  defaultValue={DEFAULT_PARAMS.metallic.rustDesaturation}
                  min={0}
                  max={1}
                  step={0.01}
                  resetHint={t.params.resetHint}
                  onChange={(v) => updateMetal('rustDesaturation', v)}
                />
              )}
            </SectionCard>

            <SectionCard title={t.params.emissiveSection} defaultOpen={false}>
              <ToggleRow
                label={t.params.emissiveEnabled}
                checked={params.emissive.enabled}
                onChange={(v) => updateEmissive('enabled', v)}
              />
              {params.emissive.enabled && (
                <>
                  <div className="space-y-1">
                    <span className="text-xs text-slate-300 font-medium block">
                      {t.params.emissiveMode}
                    </span>
                    <div className="grid grid-cols-2 gap-1 bg-[#0e1118] p-0.5 rounded border border-[#242a3a]">
                      {(
                        [
                          { id: 'luminance', label: t.params.modeLuminance },
                          { id: 'color_key', label: t.params.modeColorKey },
                        ] as Array<{ id: EmissiveMode; label: string }>
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => updateEmissive('mode', m.id)}
                          className={`py-1 px-1.5 rounded text-[10px] font-medium transition-colors cursor-pointer truncate ${
                            params.emissive.mode === m.id
                              ? 'bg-[#22293a] text-sky-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {params.emissive.mode === 'luminance' ? (
                    <SliderControl
                      label={t.params.threshold}
                      value={params.emissive.threshold}
                      defaultValue={DEFAULT_PARAMS.emissive.threshold}
                      min={0}
                      max={1}
                      step={0.01}
                      resetHint={t.params.resetHint}
                      onChange={(v) => updateEmissive('threshold', v)}
                    />
                  ) : (
                    <>
                      <ColorRow
                        label={t.params.targetColor}
                        value={params.emissive.targetColor}
                        onChange={(hex) => updateEmissive('targetColor', hex)}
                      />
                      <SliderControl
                        label={t.params.colorTolerance}
                        value={params.emissive.colorTolerance}
                        defaultValue={DEFAULT_PARAMS.emissive.colorTolerance}
                        min={0.05}
                        max={0.8}
                        step={0.01}
                        resetHint={t.params.resetHint}
                        onChange={(v) => updateEmissive('colorTolerance', v)}
                      />
                    </>
                  )}

                  <SliderControl
                    label={t.params.softness}
                    value={params.emissive.softness}
                    defaultValue={DEFAULT_PARAMS.emissive.softness}
                    min={0.02}
                    max={0.5}
                    step={0.01}
                    resetHint={t.params.resetHint}
                    onChange={(v) => updateEmissive('softness', v)}
                  />
                  <ToggleRow
                    label={t.params.useSourceColor}
                    checked={params.emissive.useSourceColor}
                    onChange={(v) => updateEmissive('useSourceColor', v)}
                  />
                  {!params.emissive.useSourceColor && (
                    <ColorRow
                      label={t.params.emissiveTint}
                      value={params.emissive.tintColor}
                      onChange={(hex) => updateEmissive('tintColor', hex)}
                    />
                  )}
                  <SliderControl
                    label={t.params.emissiveIntensity}
                    value={params.emissive.intensity}
                    defaultValue={DEFAULT_PARAMS.emissive.intensity}
                    min={0}
                    max={5}
                    step={0.1}
                    resetHint={t.params.resetHint}
                    onChange={(v) => updateEmissive('intensity', v)}
                  />
                </>
              )}
            </SectionCard>
          </>
        )}

        {tab === 'smart' && (
          <>
            <SectionCard title={t.params.meshSmartSection} accent="amber" defaultOpen={hasMeshBake}>
              {!hasMeshBake ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-400 leading-snug">
                    {t.params.meshSmartEmptyHint}
                  </p>
                  <button
                    type="button"
                    onClick={onTriggerMeshUpload}
                    className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-medium text-emerald-200 transition-colors cursor-pointer"
                  >
                    <Box className="w-3.5 h-3.5" />
                    <span>{t.params.meshSmartLoadBtn}</span>
                  </button>
                </div>
              ) : (
                <>
                  <ToggleRow
                    label={t.params.useMeshGeometry}
                    checked={params.smart.useMeshGeometry}
                    onChange={(v) => updateSmart('useMeshGeometry', v)}
                  />
                  {params.smart.useMeshGeometry && (
                    <>
                      <SliderControl
                        label={t.params.meshCurvatureWeight}
                        value={params.smart.meshCurvatureWeight}
                        defaultValue={DEFAULT_PARAMS.smart.meshCurvatureWeight}
                        min={0}
                        max={1}
                        step={0.01}
                        accent="amber"
                        resetHint={t.params.resetHint}
                        onChange={(v) => updateSmart('meshCurvatureWeight', v)}
                      />
                      <SliderControl
                        label={t.params.meshUpMossWeight}
                        value={params.smart.meshUpMossWeight}
                        defaultValue={DEFAULT_PARAMS.smart.meshUpMossWeight}
                        min={0}
                        max={1}
                        step={0.01}
                        accent="amber"
                        resetHint={t.params.resetHint}
                        onChange={(v) => updateSmart('meshUpMossWeight', v)}
                      />
                      <SliderControl
                        label={t.params.meshBaseDirtWeight}
                        value={params.smart.meshBaseDirtWeight}
                        defaultValue={DEFAULT_PARAMS.smart.meshBaseDirtWeight}
                        min={0}
                        max={1}
                        step={0.01}
                        accent="amber"
                        resetHint={t.params.resetHint}
                        onChange={(v) => updateSmart('meshBaseDirtWeight', v)}
                      />
                    </>
                  )}
                </>
              )}
            </SectionCard>

            <SectionCard title={t.params.edgeWearSection} accent="amber">
              <SliderControl
                label={t.params.edgeWearAmount}
                value={params.smart.edgeWearAmount}
                defaultValue={DEFAULT_PARAMS.smart.edgeWearAmount}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('edgeWearAmount', v)}
              />
              <ColorRow
                label={t.params.edgeWearColor}
                value={params.smart.edgeWearColor}
                onChange={(hex) => updateSmart('edgeWearColor', hex)}
              />
              <SliderControl
                label={t.params.edgeWearMetallic}
                value={params.smart.edgeWearMetallic}
                defaultValue={DEFAULT_PARAMS.smart.edgeWearMetallic}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('edgeWearMetallic', v)}
              />
              <SliderControl
                label={t.params.edgeWearRoughness}
                value={params.smart.edgeWearRoughness}
                defaultValue={DEFAULT_PARAMS.smart.edgeWearRoughness}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('edgeWearRoughness', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.cavityDirtSection} accent="amber">
              <SliderControl
                label={t.params.cavityDirtAmount}
                value={params.smart.cavityDirtAmount}
                defaultValue={DEFAULT_PARAMS.smart.cavityDirtAmount}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('cavityDirtAmount', v)}
              />
              <ColorRow
                label={t.params.cavityDirtColor}
                value={params.smart.cavityDirtColor}
                onChange={(hex) => updateSmart('cavityDirtColor', hex)}
              />
              <SliderControl
                label={t.params.cavityDirtRoughness}
                value={params.smart.cavityDirtRoughness}
                defaultValue={DEFAULT_PARAMS.smart.cavityDirtRoughness}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('cavityDirtRoughness', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.mossSection} accent="amber" defaultOpen={false}>
              <SliderControl
                label={t.params.mossAmount}
                value={params.smart.mossAmount}
                defaultValue={DEFAULT_PARAMS.smart.mossAmount}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('mossAmount', v)}
              />
              <ColorRow
                label={t.params.mossColor}
                value={params.smart.mossColor}
                onChange={(hex) => updateSmart('mossColor', hex)}
              />
              <SliderControl
                label={t.params.mossHeightBias}
                value={params.smart.mossHeightBias}
                defaultValue={DEFAULT_PARAMS.smart.mossHeightBias}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('mossHeightBias', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.wetnessSection} accent="amber">
              <SliderControl
                label={t.params.wetnessAmount}
                value={params.smart.wetnessAmount}
                defaultValue={DEFAULT_PARAMS.smart.wetnessAmount}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('wetnessAmount', v)}
              />
              <SliderControl
                label={t.params.wetnessLevel}
                value={params.smart.wetnessLevel}
                defaultValue={DEFAULT_PARAMS.smart.wetnessLevel}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('wetnessLevel', v)}
              />
              <SliderControl
                label={t.params.wetnessPorosity}
                value={params.smart.wetnessPorosity}
                defaultValue={DEFAULT_PARAMS.smart.wetnessPorosity}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('wetnessPorosity', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.scratchSection} accent="amber" defaultOpen={false}>
              <SliderControl
                label={t.params.scratchAmount}
                value={params.smart.scratchAmount}
                defaultValue={DEFAULT_PARAMS.smart.scratchAmount}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('scratchAmount', v)}
              />
              <SliderControl
                label={t.params.scratchAngle}
                value={params.smart.scratchAngle}
                defaultValue={DEFAULT_PARAMS.smart.scratchAngle}
                min={0}
                max={180}
                step={1}
                decimals={0}
                unit="°"
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('scratchAngle', v)}
              />
              <SliderControl
                label={t.params.scratchScale}
                value={params.smart.scratchScale}
                defaultValue={DEFAULT_PARAMS.smart.scratchScale}
                min={4}
                max={48}
                step={1}
                decimals={0}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('scratchScale', v)}
              />
            </SectionCard>

            <SectionCard title={t.params.microDetailSection} accent="amber">
              <SliderControl
                label={t.params.microDetailStrength}
                value={params.smart.microDetailStrength}
                defaultValue={DEFAULT_PARAMS.smart.microDetailStrength}
                min={0}
                max={1}
                step={0.01}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('microDetailStrength', v)}
              />
              <SliderControl
                label={t.params.microDetailScale}
                value={params.smart.microDetailScale}
                defaultValue={DEFAULT_PARAMS.smart.microDetailScale}
                min={4}
                max={48}
                step={1}
                decimals={0}
                accent="amber"
                resetHint={t.params.resetHint}
                onChange={(v) => updateSmart('microDetailScale', v)}
              />
            </SectionCard>
          </>
        )}
      </div>

      {/* Footer Hint */}
      <div className="px-3 py-1.5 border-t border-[#232838] bg-[#0f1219] text-[10px] text-slate-500 text-center">
        {t.params.resetHint}
      </div>
    </aside>
  );
};

import React, { useEffect, useState } from 'react';
import {
  X,
  Package,
  Gamepad2,
  Box,
  Layers,
  FileArchive,
  Loader2,
  Check,
} from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import {
  sanitizeMaterialName,
  type ExportBundleType,
} from '../engine/exporters';
import type {
  BlenderAxis,
  BlenderProjectionMode,
  ExportMapSelection,
  ExportOptions,
  MeshAnalysis,
  NormalFormat,
} from '../engine/types';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultMaterialName: string;
  defaultNormalFormat: NormalFormat;
  defaultUvScaleU: number;
  defaultUvScaleV: number;
  defaultUvRotationDeg: number;
  meshAnalysis: MeshAnalysis | null;
  onExport: (bundleType: ExportBundleType, options: ExportOptions) => Promise<void>;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  defaultMaterialName,
  defaultNormalFormat,
  defaultUvScaleU,
  defaultUvScaleV,
  defaultUvRotationDeg,
  meshAnalysis,
  onExport,
}) => {
  const { t } = useI18n();
  const [materialName, setMaterialName] = useState(defaultMaterialName);
  const [resolution, setResolution] = useState<512 | 1024 | 2048 | 4096>(1024);
  const [format, setFormat] = useState<'png' | 'webp'>('png');
  const [height16Bit, setHeight16Bit] = useState<boolean>(true);
  const [normalFormat, setNormalFormat] = useState<NormalFormat>(defaultNormalFormat);
  const [godotUseOrm, setGodotUseOrm] = useState(true);
  const [blenderProjection, setBlenderProjection] = useState<BlenderProjectionMode>('box');
  const [blenderAxis, setBlenderAxis] = useState<BlenderAxis>('Z');
  const [blenderRealWorldScale, setBlenderRealWorldScale] = useState<number>(1.0);
  const [blenderBoxBlend, setBlenderBoxBlend] = useState<number>(0.2);
  const [blenderMacroAntiTile, setBlenderMacroAntiTile] = useState<boolean>(true);
  const [blenderAutoFitMesh, setBlenderAutoFitMesh] = useState<boolean>(false);
  const [blenderMeshMasking, setBlenderMeshMasking] = useState<boolean>(false);
  const [uvScaleU, setUvScaleU] = useState<number>(1.0);
  const [uvScaleV, setUvScaleV] = useState<number>(1.0);
  const [uvRotationDeg, setUvRotationDeg] = useState<number>(0);
  const [blenderHelicalTwist, setBlenderHelicalTwist] = useState<number>(0.0);
  const [materialSheen, setMaterialSheen] = useState<number>(0.0);
  const [includeMaps, setIncludeMaps] = useState<ExportMapSelection>({
    albedo: true,
    normal: true,
    height: true,
    roughness: true,
    metallic: true,
    ao: true,
    orm: true,
    emissive: true,
  });
  const [busyBundle, setBusyBundle] = useState<ExportBundleType | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setUvScaleU(defaultUvScaleU);
    setUvScaleV(defaultUvScaleV);
    setUvRotationDeg(defaultUvRotationDeg);
    if (meshAnalysis) {
      setBlenderProjection(meshAnalysis.recommendedProjection);
      setBlenderAxis(meshAnalysis.recommendedAxis);
      setBlenderRealWorldScale(meshAnalysis.recommendedRealWorldScale);
    }
  }, [isOpen, meshAnalysis, defaultUvScaleU, defaultUvScaleV, defaultUvRotationDeg]);

  if (!isOpen) return null;

  const safeId = sanitizeMaterialName(materialName);

  const toggleMap = (key: keyof ExportMapSelection) => {
    setIncludeMaps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleRunExport = async (bundleType: ExportBundleType) => {
    if (busyBundle) return;
    setBusyBundle(bundleType);
    try {
      await onExport(bundleType, {
        materialName,
        resolution,
        format,
        height16Bit,
        normalFormat,
        godotUseOrm,
        includeMaps,
        blenderProjection,
        blenderAxis,
        blenderRealWorldScale,
        blenderBoxBlend,
        blenderMacroAntiTile,
        uvScaleU,
        uvScaleV,
        uvRotationDeg,
        blenderHelicalTwist,
        materialSheen,
        blenderAutoFitMesh,
        blenderMeshMasking,
      });
    } finally {
      setBusyBundle(null);
    }
  };

  const bundles: Array<{
    type: ExportBundleType;
    title: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    highlight?: boolean;
  }> = [
    {
      type: 'all',
      title: t.exportModal.allTitle,
      desc: t.exportModal.allDesc,
      icon: Package,
      highlight: true,
    },
    {
      type: 'godot',
      title: t.exportModal.godotTitle,
      desc: t.exportModal.godotDesc,
      icon: Gamepad2,
    },
    {
      type: 'blender',
      title: t.exportModal.blenderTitle,
      desc: t.exportModal.blenderDesc,
      icon: Layers,
    },
            {
      type: 'glb',
      title: t.exportModal.glbTitle,
      desc: meshAnalysis ? `${t.exportModal.glbDesc} · ${t.exportModal.glbCustomMeshNote}` : t.exportModal.glbDesc,
      icon: Box,
    },
    {
      type: 'pbr',
      title: t.exportModal.pbrTitle,
      desc: t.exportModal.pbrDesc,
      icon: FileArchive,
    },
  ];

  const mapCheckboxes: Array<{ key: keyof ExportMapSelection; label: string }> = [
    { key: 'albedo', label: t.maps.albedo },
    { key: 'normal', label: t.maps.normal },
    { key: 'height', label: t.maps.height },
    { key: 'roughness', label: t.maps.roughness },
    { key: 'metallic', label: t.maps.metallic },
    { key: 'ao', label: t.maps.ao },
    { key: 'orm', label: 'ORM' },
    { key: 'emissive', label: t.maps.emissive },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-2xl rounded-2xl bg-[#131722] border border-[#283044] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#23293a] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-100">
              {t.exportModal.title}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">{t.exportModal.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1f2536] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5">
          {/* Name + Resolution + Format */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.exportModal.materialName}
              </label>
              <input
                type="text"
                value={materialName}
                onChange={(e) => setMaterialName(e.target.value)}
                className="w-full bg-[#0c0f16] border border-[#293145] focus:border-sky-500 rounded-lg px-3 py-1.5 text-sm text-slate-100 outline-none"
              />
              <div className="text-[10px] text-slate-500 mt-1 font-mono">
                {t.exportModal.sanitizedId}: <span className="text-sky-400">{safeId}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <span className="block text-xs font-medium text-slate-300 mb-1.5">
                  {t.exportModal.resolution}
                </span>
                <div className="grid grid-cols-4 gap-1 bg-[#0c0f16] p-1 rounded-lg border border-[#242b3d]">
                  {([512, 1024, 2048, 4096] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setResolution(r)}
                      className={`py-1 rounded text-xs font-mono cursor-pointer ${
                        resolution === r
                          ? 'bg-sky-500/20 text-sky-300 font-semibold'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {r === 4096 ? '4K' : r === 2048 ? '2K' : `${r}px`}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.exportModal.format}
              </span>
              <div className="grid grid-cols-2 gap-1 bg-[#0c0f16] p-1 rounded-lg border border-[#242b3d]">
                {(['png', 'webp'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`py-1 rounded text-xs font-semibold uppercase cursor-pointer ${
                      format === fmt
                        ? 'bg-[#212738] text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                {t.exportModal.normalConvention}
              </span>
              <div className="grid grid-cols-2 gap-1 bg-[#0c0f16] p-1 rounded-lg border border-[#242b3d]">
                {(
                  [
                    { id: 'opengl', label: 'OpenGL (+Y)' },
                    { id: 'directx', label: 'DirectX (-Y)' },
                  ] as Array<{ id: NormalFormat; label: string }>
                ).map((nf) => (
                  <button
                    key={nf.id}
                    type="button"
                    onClick={() => setNormalFormat(nf.id)}
                    className={`py-1 rounded text-xs font-medium cursor-pointer ${
                      normalFormat === nf.id
                        ? 'bg-[#212738] text-sky-300'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {nf.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 16-bit Heightmap PNG Toggle */}
          <div className="rounded-xl bg-[#0e121a] border border-[#242a3b] p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-200">
                {t.exportModal.height16Bit}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {format === 'png'
                  ? t.exportModal.height16BitHint
                  : t.exportModal.height16BitWebpNote}
              </div>
            </div>
            <button
              type="button"
              disabled={format !== 'png'}
              onClick={() => setHeight16Bit((v) => !v)}
              className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                height16Bit && format === 'png' ? 'bg-emerald-500' : 'bg-[#272e40]'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  height16Bit && format === 'png' ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Godot ORM Toggle */}
          <div className="rounded-xl bg-[#0e121a] border border-[#242a3b] p-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-200">
                {t.exportModal.godotUseOrm}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {t.exportModal.godotUseOrmHint}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setGodotUseOrm((v) => !v)}
              className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                godotUseOrm ? 'bg-sky-500' : 'bg-[#272e40]'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white transition-transform ${
                  godotUseOrm ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Blender Smart Mapping Section */}
          <div className="rounded-xl bg-[#0e121a] border border-[#242a3b] p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-amber-400" />
                {t.exportModal.blenderSettingsTitle}
              </span>
            </div>

            <div>
              <span className="block text-[11px] font-medium text-slate-400 mb-1.5">
                {t.exportModal.blenderProjection}
              </span>
              <div className="grid grid-cols-3 gap-1 bg-[#0a0d13] p-1 rounded-lg border border-[#232a3b]">
                {(
                  [
                    { id: 'box', label: t.exportModal.projBox },
                    { id: 'cylindrical', label: t.exportModal.projCylindrical },
                    { id: 'uv', label: t.exportModal.projUv },
                  ] as Array<{ id: BlenderProjectionMode; label: string }>
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setBlenderProjection(p.id)}
                    className={`py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                      blenderProjection === p.id
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'text-slate-400 hover:text-slate-200 border border-transparent'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 mt-1.5">
                {blenderProjection === 'box'
                  ? t.exportModal.projBoxHint
                  : blenderProjection === 'cylindrical'
                    ? t.exportModal.projCylindricalHint
                    : t.exportModal.projUvHint}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">{t.exportModal.blenderScaleMeters}</span>
                  <span className="font-mono text-amber-300 tabular-nums">
                    {blenderRealWorldScale.toFixed(2)} m
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={4.0}
                  step={0.05}
                  value={blenderRealWorldScale}
                  onChange={(e) => setBlenderRealWorldScale(parseFloat(e.target.value))}
                  className="w-full studio-slider amber"
                />
              </div>

              {blenderProjection === 'box' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300">{t.exportModal.blenderBoxBlend}</span>
                    <span className="font-mono text-sky-300 tabular-nums">
                      {blenderBoxBlend.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.5}
                    step={0.02}
                    value={blenderBoxBlend}
                    onChange={(e) => setBlenderBoxBlend(parseFloat(e.target.value))}
                    className="w-full studio-slider"
                  />
                </div>
              )}

              {blenderProjection === 'cylindrical' && (
                <>
                  <div className="space-y-1">
                    <span className="block text-[11px] text-slate-300">
                      {t.exportModal.blenderAxis}
                    </span>
                    <div className="grid grid-cols-3 gap-1 bg-[#0a0d13] p-0.5 rounded border border-[#232a3b]">
                      {(['Z', 'Y', 'X'] as const).map((ax) => (
                        <button
                          key={ax}
                          type="button"
                          onClick={() => setBlenderAxis(ax)}
                          className={`py-1 rounded text-xs font-mono font-semibold cursor-pointer ${
                            blenderAxis === ax
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {ax}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300">{t.exportModal.blenderTwist}</span>
                      <span className="font-mono text-amber-300 tabular-nums">
                        {blenderHelicalTwist.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-4}
                      max={4}
                      step={0.1}
                      value={blenderHelicalTwist}
                      onChange={(e) => setBlenderHelicalTwist(parseFloat(e.target.value))}
                      className="w-full studio-slider amber"
                    />
                  </div>
                </>
              )}

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">{t.exportModal.uvScaleU}</span>
                  <span className="font-mono text-sky-300 tabular-nums">
                    {uvScaleU.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={8}
                  step={0.5}
                  value={uvScaleU}
                  onChange={(e) => setUvScaleU(parseFloat(e.target.value))}
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">{t.exportModal.uvScaleV}</span>
                  <span className="font-mono text-sky-300 tabular-nums">
                    {uvScaleV.toFixed(1)}×
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={20}
                  step={0.5}
                  value={uvScaleV}
                  onChange={(e) => setUvScaleV(parseFloat(e.target.value))}
                  className="w-full studio-slider"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">{t.exportModal.uvRotationDeg}</span>
                  <span className="font-mono text-sky-300 tabular-nums">
                    {Math.round(uvRotationDeg)}°
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={1}
                  value={uvRotationDeg}
                  onChange={(e) => setUvRotationDeg(parseFloat(e.target.value))}
                  className="w-full studio-slider"
                />
                {Math.abs(uvRotationDeg % 360) > 0.01 && (
                  <p className="text-[10px] text-amber-300/90 leading-snug">
                    {t.exportModal.uvRotationGodotHint}
                  </p>
                )}
              </div>

              <div className="space-y-1 sm:col-span-2" title={t.exportModal.materialSheenHint}>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">{t.exportModal.materialSheen}</span>
                  <span className="font-mono text-emerald-300 tabular-nums">
                    {materialSheen.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={materialSheen}
                  onChange={(e) => setMaterialSheen(parseFloat(e.target.value))}
                  className="w-full studio-slider"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#1c2231]">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  {t.exportModal.blenderAntiTile}
                </div>
                <div className="text-[10px] text-slate-400">
                  {t.exportModal.blenderAntiTileHint}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlenderMacroAntiTile((v) => !v)}
                className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                  blenderMacroAntiTile ? 'bg-amber-500' : 'bg-[#272e40]'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    blenderMacroAntiTile ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#1c2231]">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  {t.exportModal.blenderAutoFitMesh}
                </div>
                <div className="text-[10px] text-slate-400">
                  {t.exportModal.blenderAutoFitMeshHint}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlenderAutoFitMesh((v) => !v)}
                className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                  blenderAutoFitMesh ? 'bg-amber-500' : 'bg-[#272e40]'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    blenderAutoFitMesh ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#1c2231]">
              <div>
                <div className="text-xs font-medium text-slate-200">
                  {t.exportModal.blenderMeshMasking}
                </div>
                <div className="text-[10px] text-slate-400">
                  {t.exportModal.blenderMeshMaskingHint}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlenderMeshMasking((v) => !v)}
                className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer ${
                  blenderMeshMasking ? 'bg-emerald-500' : 'bg-[#272e40]'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white transition-transform ${
                    blenderMeshMasking ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Map checkboxes */}
          <div>
            <span className="block text-xs font-medium text-slate-300 mb-2">
              {t.exportModal.includedMaps}
            </span>
            <div className="flex flex-wrap gap-2">
              {mapCheckboxes.map((mc) => {
                const active = includeMaps[mc.key];
                return (
                  <button
                    key={mc.key}
                    type="button"
                    onClick={() => toggleMap(mc.key)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-200'
                        : 'bg-[#171c27] border-[#262d3f] text-slate-400'
                    }`}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded flex items-center justify-center ${
                        active ? 'bg-sky-500 text-slate-950' : 'bg-[#262d3f]'
                      }`}
                    >
                      {active && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </span>
                    {mc.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Output Actions */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {t.exportModal.actionsTitle}
              </span>
              {busyBundle && (
                <span className="text-xs text-sky-400 flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {t.exportModal.exporting}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2">
              {bundles.map((b) => {
                const Icon = b.icon;
                const isBusy = busyBundle === b.type;
                return (
                  <button
                    key={b.type}
                    type="button"
                    disabled={busyBundle !== null}
                    onClick={() => handleRunExport(b.type)}
                    className={`w-full text-left p-3 rounded-xl border transition-all flex items-center gap-3 cursor-pointer disabled:opacity-60 ${
                      b.highlight
                        ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/45'
                        : 'bg-[#171c28] hover:bg-[#1e2434] border-[#272e40]'
                    }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                        b.highlight
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-[#212738] text-sky-400'
                      }`}
                    >
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Icon className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-100">{b.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{b.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#23293a] bg-[#0f121b] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#1d2230] hover:bg-[#262d40] text-xs font-medium text-slate-200 cursor-pointer"
          >
            {t.exportModal.close}
          </button>
        </div>
      </div>
    </div>
  );
};

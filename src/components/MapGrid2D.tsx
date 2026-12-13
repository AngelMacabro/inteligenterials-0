import React, { useEffect, useRef } from 'react';
import { Download, Maximize2 } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { rgbaToBlob, triggerDownload } from '../engine/exporters';
import { encodeGray16PngBlob } from '../engine/png16';
import type { GeneratedMaps, MapChannel } from '../engine/types';
import { getBufferForChannel } from './MapInspector2D';

interface MapCardProps {
  channel: MapChannel;
  label: string;
  subtitle?: string;
  maps: GeneratedMaps;
  materialName: string;
  onInspect: (ch: MapChannel) => void;
}

const MapGridCard: React.FC<MapCardProps> = ({
  channel,
  label,
  subtitle,
  maps,
  materialName,
  onInspect,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const buffer = getBufferForChannel(maps, channel);
    if (canvas.width !== maps.width || canvas.height !== maps.height) {
      canvas.width = maps.width;
      canvas.height = maps.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(buffer), maps.width, maps.height),
      0,
      0
    );
  }, [maps, channel]);

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const blob =
      channel === 'height' && maps.height16
        ? await encodeGray16PngBlob(maps.height16, maps.width, maps.height)
        : await rgbaToBlob(getBufferForChannel(maps, channel), maps.width, maps.height, 'png');
    const clean = materialName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'material';
    triggerDownload(blob, `${clean}_${channel}.png`);
  };

  return (
    <div
      onClick={() => onInspect(channel)}
      className="group rounded-xl bg-[#141822] border border-[#242a3a] hover:border-sky-500/50 overflow-hidden transition-all cursor-pointer shadow-lg flex flex-col"
    >
      <div className="relative aspect-square checkerboard-bg overflow-hidden">
        <canvas ref={canvasRef} className="w-full h-full object-contain block" />
        <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={handleDownload}
            className="p-1.5 rounded-md bg-[#0e1118]/90 hover:bg-sky-500 text-slate-200 hover:text-slate-950 border border-[#2b3347] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <span className="p-1.5 rounded-md bg-[#0e1118]/90 text-slate-300 border border-[#2b3347]">
            <Maximize2 className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>

      <div className="px-3 py-2 border-t border-[#212736] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-100 truncate">{label}</div>
          {subtitle && (
            <div className="text-[10px] text-slate-400 truncate">{subtitle}</div>
          )}
        </div>
        <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
          {maps.width}×{maps.height}
        </span>
      </div>
    </div>
  );
};

interface MapGrid2DProps {
  maps: GeneratedMaps | null;
  materialName: string;
  onInspectMap: (ch: MapChannel) => void;
}

export const MapGrid2D: React.FC<MapGrid2DProps> = ({
  maps,
  materialName,
  onInspectMap,
}) => {
  const { t } = useI18n();
  if (!maps) return null;

  const cards: Array<{ channel: MapChannel; label: string; subtitle?: string }> = [
    { channel: 'albedo', label: t.maps.albedo },
    { channel: 'normal', label: t.maps.normal },
    { channel: 'height', label: t.maps.height },
    { channel: 'roughness', label: t.maps.roughness },
    { channel: 'metallic', label: t.maps.metallic },
    { channel: 'ao', label: t.maps.ao },
    { channel: 'curvature', label: t.maps.curvature },
    { channel: 'orm', label: 'ORM', subtitle: t.maps.ormHint },
    { channel: 'emissive', label: t.maps.emissive },
  ];

  return (
    <div className="flex-1 min-w-0 min-h-0 overflow-y-auto bg-[#0b0e14] p-4">
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 max-w-6xl mx-auto">
        {cards.map((c) => (
          <MapGridCard
            key={c.channel}
            channel={c.channel}
            label={c.label}
            subtitle={c.subtitle}
            maps={maps}
            materialName={materialName}
            onInspect={onInspectMap}
          />
        ))}
      </div>
    </div>
  );
};

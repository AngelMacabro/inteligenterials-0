import React, { useEffect, useRef, useState } from 'react';
import { Download, Grid2x2, Crosshair } from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { rgbaToBlob, triggerDownload } from '../engine/exporters';
import { encodeGray16PngBlob } from '../engine/png16';
import type { GeneratedMaps, MapChannel } from '../engine/types';

interface MapInspector2DProps {
  maps: GeneratedMaps | null;
  selectedMap: MapChannel;
  onSelectMap: (ch: MapChannel) => void;
  materialName: string;
}

export function getBufferForChannel(
  maps: GeneratedMaps,
  channel: MapChannel
): Uint8ClampedArray {
  switch (channel) {
    case 'source':
      return maps.source;
    case 'albedo':
      return maps.albedo;
    case 'normal':
      return maps.normal;
    case 'height':
      return maps.heightMap;
    case 'roughness':
      return maps.roughness;
    case 'metallic':
      return maps.metallic;
    case 'ao':
      return maps.ao;
    case 'curvature':
      return maps.curvature;
    case 'orm':
      return maps.orm;
    case 'emissive':
      return maps.emissive;
  }
}

export const MapInspector2D: React.FC<MapInspector2DProps> = ({
  maps,
  selectedMap,
  onSelectMap,
  materialName,
}) => {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tile2x2, setTile2x2] = useState(false);
  const [showSeamGuide, setShowSeamGuide] = useState(true);
  const [zoomMode, setZoomMode] = useState<'fit' | '100' | '200'>('fit');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !maps) return;
    const buffer = getBufferForChannel(maps, selectedMap);
    const { width: w, height: h } = maps;

    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d');
    if (!tctx) return;
    tctx.putImageData(new ImageData(new Uint8ClampedArray(buffer), w, h), 0, 0);

    if (tile2x2) {
      canvas.width = w * 2;
      canvas.height = h * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(tmp, 0, 0);
      ctx.drawImage(tmp, w, 0);
      ctx.drawImage(tmp, 0, h);
      ctx.drawImage(tmp, w, h);

      if (showSeamGuide) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = Math.max(1, w / 256);
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(w, 0);
        ctx.lineTo(w, h * 2);
        ctx.moveTo(0, h);
        ctx.lineTo(w * 2, h);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(tmp, 0, 0);
    }
  }, [maps, selectedMap, tile2x2, showSeamGuide]);

  const handleDownload = async () => {
    if (!maps) return;
    const blob =
      selectedMap === 'height' && maps.height16
        ? await encodeGray16PngBlob(maps.height16, maps.width, maps.height)
        : await rgbaToBlob(getBufferForChannel(maps, selectedMap), maps.width, maps.height, 'png');
    const clean = materialName.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_') || 'material';
    triggerDownload(blob, `${clean}_${selectedMap}.png`);
  };

  const channels: Array<{ id: MapChannel; label: string }> = [
    { id: 'albedo', label: t.maps.albedo },
    { id: 'normal', label: t.maps.normal },
    { id: 'height', label: t.maps.height },
    { id: 'roughness', label: t.maps.roughness },
    { id: 'metallic', label: t.maps.metallic },
    { id: 'ao', label: t.maps.ao },
    { id: 'curvature', label: t.maps.curvature },
    { id: 'orm', label: 'ORM' },
    { id: 'emissive', label: t.maps.emissive },
    { id: 'source', label: t.maps.source },
  ];

  return (
    <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-[#0d1017] border-l border-[#232838] select-none">
      {/* Channel & Tool Header */}
      <div className="px-3 py-2 bg-[#12151d] border-b border-[#232838] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {channels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => onSelectMap(ch.id)}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                selectedMap === ch.id
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent hover:bg-[#1a1f2c]'
              }`}
            >
              {ch.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTile2x2((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
              tile2x2
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                : 'bg-[#171b24] border-[#262d3e] text-slate-300 hover:border-slate-500'
            }`}
          >
            <Grid2x2 className="w-3.5 h-3.5" />
            <span>{t.viewport.tileCheck}</span>
          </button>

          {tile2x2 && (
            <button
              type="button"
              onClick={() => setShowSeamGuide((s) => !s)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                showSeamGuide
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-[#171b24] border-[#262d3e] text-slate-400'
              }`}
              title={t.viewport.seamGuide}
            >
              <Crosshair className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="flex items-center bg-[#0b0d13] rounded border border-[#242a3a] p-0.5 text-[10px]">
            {(['fit', '100', '200'] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoomMode(z)}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  zoomMode === z ? 'bg-[#22293a] text-sky-300' : 'text-slate-400'
                }`}
              >
                {z === 'fit' ? t.viewport.zoomFit : `${z}%`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownload}
            title={t.viewport.downloadMap}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#1b202d] hover:bg-[#242b3c] border border-[#2c3448] text-[11px] font-medium text-slate-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-sky-400" />
          </button>
        </div>
      </div>

      {/* Canvas Stage */}
      <div className="flex-1 overflow-auto checkerboard-bg flex items-center justify-center p-4">
        {maps && (
          <canvas
            ref={canvasRef}
            style={
              zoomMode === 'fit'
                ? { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }
                : {
                    width: `${maps.width * (tile2x2 ? 2 : 1) * (zoomMode === '200' ? 2 : 1)}px`,
                    height: `${maps.height * (tile2x2 ? 2 : 1) * (zoomMode === '200' ? 2 : 1)}px`,
                  }
            }
            className="rounded shadow-2xl border border-[#272e40]"
          />
        )}
      </div>
    </div>
  );
};

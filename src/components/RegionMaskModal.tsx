import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  X,
  Square,
  Paintbrush,
  Eraser,
  Pentagon,
  Move,
  RotateCcw,
  FlipHorizontal2,
  Trash2,
  Check,
  Lock,
  Unlock,
  Sparkles,
  Scissors,
} from 'lucide-react';
import { useI18n } from '../i18n/LanguageContext';
import { extractMaskedRegionCanvas } from '../engine/imageIO';
import type { CropRect, MaskOutputMode } from '../engine/types';

type MaskTool = 'rect' | 'brush' | 'eraser' | 'polygon' | 'pan';
type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

interface RegionMaskModalProps {
  isOpen: boolean;
  sourceElement: HTMLImageElement | HTMLCanvasElement | null;
  onClose: () => void;
  onApply: (extractedCanvas: HTMLCanvasElement, mode: MaskOutputMode) => void;
}

function getSourceDims(el: HTMLImageElement | HTMLCanvasElement | null): {
  w: number;
  h: number;
} {
  if (!el) return { w: 512, h: 512 };
  return el instanceof HTMLImageElement
    ? { w: el.naturalWidth || el.width, h: el.naturalHeight || el.height }
    : { w: el.width, h: el.height };
}

export const RegionMaskModal: React.FC<RegionMaskModalProps> = ({
  isOpen,
  sourceElement,
  onClose,
  onApply,
}) => {
  const { t } = useI18n();

  const stageRef = useRef<HTMLDivElement>(null);
  const viewCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [tool, setTool] = useState<MaskTool>('rect');
  const [lockSquare, setLockSquare] = useState<boolean>(true);
  const [rect, setRect] = useState<CropRect>({ x: 0.05, y: 0.05, w: 0.9, h: 0.9 });
  const [rotationDeg, setRotationDeg] = useState<number>(0);
  const [brushSize, setBrushSize] = useState<number>(36);
  const [featherPx, setFeatherPx] = useState<number>(3);
  const [invertMask, setInvertMask] = useState<boolean>(false);
  const [hasCustomMask, setHasCustomMask] = useState<boolean>(false);
  const [maskVersion, setMaskVersion] = useState<number>(0);
  const [outputMode, setOutputMode] = useState<MaskOutputMode>('fill');
  const [stripRepeat, setStripRepeat] = useState<boolean>(true);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [polygonPts, setPolygonPts] = useState<Array<{ x: number; y: number }>>([]);
  const [hoverNorm, setHoverNorm] = useState<{ x: number; y: number } | null>(null);

  const dragStateRef = useRef<{
    active: boolean;
    mode: 'rect' | 'paint' | 'pan' | null;
    handle: DragHandle;
    startClientX: number;
    startClientY: number;
    startRect: CropRect;
    startPan: { x: number; y: number };
    lastNorm: { x: number; y: number } | null;
  }>({
    active: false,
    mode: null,
    handle: null,
    startClientX: 0,
    startClientY: 0,
    startRect: { x: 0.05, y: 0.05, w: 0.9, h: 0.9 },
    startPan: { x: 0, y: 0 },
    lastNorm: null,
  });

  const dims = getSourceDims(sourceElement);

  // Initialize / reset mask canvas when modal opens or source changes
  useEffect(() => {
    if (!isOpen || !sourceElement) return;
    const { w, h } = getSourceDims(sourceElement);
    const mCanvas = document.createElement('canvas');
    mCanvas.width = w;
    mCanvas.height = h;
    maskCanvasRef.current = mCanvas;

    const minNorm = Math.min(w, h);
    const initW = (minNorm / w) * 0.9;
    const initH = (minNorm / h) * 0.9;
    setRect({
      x: (1 - initW) * 0.5,
      y: (1 - initH) * 0.5,
      w: initW,
      h: initH,
    });
    setRotationDeg(0);
    setInvertMask(false);
    setHasCustomMask(false);
    setPolygonPts([]);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setMaskVersion((v) => v + 1);
  }, [isOpen, sourceElement]);

  // Compute screen layout transform for fitting source inside viewCanvas
  const getLayout = useCallback(() => {
    const canvas = viewCanvasRef.current;
    if (!canvas) {
      return { cw: 600, ch: 500, drawX: 0, drawY: 0, drawW: 500, drawH: 500 };
    }
    const cw = canvas.width;
    const ch = canvas.height;
    const pad = 28;
    const baseScale = Math.min(
      (cw - pad * 2) / Math.max(1, dims.w),
      (ch - pad * 2) / Math.max(1, dims.h)
    );
    const drawW = dims.w * baseScale * zoom;
    const drawH = dims.h * baseScale * zoom;
    const drawX = (cw - drawW) * 0.5 + pan.x;
    const drawY = (ch - drawH) * 0.5 + pan.y;
    return { cw, ch, drawX, drawY, drawW, drawH };
  }, [dims.h, dims.w, pan.x, pan.y, zoom]);

  const clientToNorm = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const canvas = viewCanvasRef.current;
      if (!canvas) return { x: 0.5, y: 0.5 };
      const bounds = canvas.getBoundingClientRect();
      const px = ((clientX - bounds.left) * canvas.width) / Math.max(1, bounds.width);
      const py = ((clientY - bounds.top) * canvas.height) / Math.max(1, bounds.height);
      const { drawX, drawY, drawW, drawH } = getLayout();
      return {
        x: (px - drawX) / Math.max(1, drawW),
        y: (py - drawY) / Math.max(1, drawH),
      };
    },
    [getLayout]
  );

  // Resize viewCanvas cleanly to match stage container
  useEffect(() => {
    if (!isOpen) return;
    const stage = stageRef.current;
    const canvas = viewCanvasRef.current;
    if (!stage || !canvas) return;

    const syncSize = () => {
      const r = stage.getBoundingClientRect();
      const w = Math.max(200, Math.floor(r.width));
      const h = Math.max(200, Math.floor(r.height));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        setMaskVersion((v) => v + 1);
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(stage);
    return () => ro.disconnect();
  }, [isOpen]);

  // Draw interactive editor canvas
  useEffect(() => {
    if (!isOpen || !sourceElement) return;
    const canvas = viewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { cw, ch, drawX, drawY, drawW, drawH } = getLayout();
    ctx.clearRect(0, 0, cw, ch);

    // Draw image
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(sourceElement, drawX, drawY, drawW, drawH);

    // Draw custom mask overlay if present
    if (hasCustomMask && maskCanvasRef.current) {
      ctx.save();
      ctx.globalAlpha = 0.42;
      ctx.drawImage(maskCanvasRef.current, drawX, drawY, drawW, drawH);
      ctx.restore();
    }

    // Dark scrim outside CropRect
    const rx = drawX + rect.x * drawW;
    const ry = drawY + rect.y * drawH;
    const rw = rect.w * drawW;
    const rh = rect.h * drawH;

    ctx.fillStyle = 'rgba(7, 10, 16, 0.62)';
    ctx.beginPath();
    ctx.rect(drawX, drawY, drawW, drawH);
    ctx.rect(rx, ry, rw, rh);
    ctx.fill('evenodd');

    // Crop border & rule-of-thirds guides
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(rx, ry, rw, rh);

    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rx + rw / 3, ry);
    ctx.lineTo(rx + rw / 3, ry + rh);
    ctx.moveTo(rx + (rw * 2) / 3, ry);
    ctx.lineTo(rx + (rw * 2) / 3, ry + rh);
    ctx.moveTo(rx, ry + rh / 3);
    ctx.lineTo(rx + rw, ry + rh / 3);
    ctx.moveTo(rx, ry + (rh * 2) / 3);
    ctx.lineTo(rx + rw, ry + (rh * 2) / 3);
    ctx.stroke();

    // Corner handles in rect mode
    if (tool === 'rect') {
      const corners = [
        [rx, ry],
        [rx + rw, ry],
        [rx, ry + rh],
        [rx + rw, ry + rh],
      ];
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0c0e13';
      ctx.lineWidth = 1.5;
      for (const [hx, hy] of corners) {
        ctx.fillRect(hx - 5, hy - 5, 10, 10);
        ctx.strokeRect(hx - 5, hy - 5, 10, 10);
      }
    }

    // Active polygon draft
    if (tool === 'polygon' && polygonPts.length > 0) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      polygonPts.forEach((pt, idx) => {
        const px = drawX + pt.x * drawW;
        const py = drawY + pt.y * drawH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (hoverNorm) {
        ctx.lineTo(drawX + hoverNorm.x * drawW, drawY + hoverNorm.y * drawH);
      }
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      for (const pt of polygonPts) {
        ctx.beginPath();
        ctx.arc(drawX + pt.x * drawW, drawY + pt.y * drawH, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Brush cursor preview
    if ((tool === 'brush' || tool === 'eraser') && hoverNorm) {
      const cx = drawX + hoverNorm.x * drawW;
      const cy = drawY + hoverNorm.y * drawH;
      const rad = ((brushSize * 0.5) / Math.max(1, dims.w)) * drawW;
      ctx.strokeStyle = tool === 'brush' ? '#34d399' : '#fb7185';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(3, rad), 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }, [
    isOpen,
    sourceElement,
    getLayout,
    rect,
    tool,
    hasCustomMask,
    maskVersion,
    polygonPts,
    hoverNorm,
    brushSize,
    dims.w,
  ]);

  // Debounced live preview of extracted region
  useEffect(() => {
    if (!isOpen || !sourceElement) return;
    const timer = setTimeout(() => {
      const preview = previewCanvasRef.current;
      if (!preview) return;
      const extracted = extractMaskedRegionCanvas(
        sourceElement,
        rect,
        rotationDeg,
        maskCanvasRef.current,
        hasCustomMask,
        outputMode,
        invertMask,
        featherPx,
        256,
        stripRepeat
      );
      preview.width = 192;
      preview.height = 192;
      const pctx = preview.getContext('2d');
      if (!pctx) return;
      pctx.clearRect(0, 0, 192, 192);
      pctx.drawImage(extracted, 0, 0, 192, 192);
    }, 65);
    return () => clearTimeout(timer);
  }, [
    isOpen,
    sourceElement,
    rect,
    rotationDeg,
    hasCustomMask,
    maskVersion,
    outputMode,
    invertMask,
    featherPx,
    stripRepeat,
  ]);

  const paintStroke = useCallback(
    (fromNorm: { x: number; y: number }, toNorm: { x: number; y: number }, erase: boolean) => {
      const mCanvas = maskCanvasRef.current;
      if (!mCanvas) return;
      const mCtx = mCanvas.getContext('2d');
      if (!mCtx) return;

      const x0 = fromNorm.x * mCanvas.width;
      const y0 = fromNorm.y * mCanvas.height;
      const x1 = toNorm.x * mCanvas.width;
      const y1 = toNorm.y * mCanvas.height;

      mCtx.save();
      mCtx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
      mCtx.strokeStyle = 'rgba(52, 211, 153, 1)';
      mCtx.fillStyle = 'rgba(52, 211, 153, 1)';
      mCtx.lineCap = 'round';
      mCtx.lineJoin = 'round';
      mCtx.lineWidth = brushSize;

      mCtx.beginPath();
      mCtx.moveTo(x0, y0);
      mCtx.lineTo(x1, y1);
      mCtx.stroke();

      mCtx.beginPath();
      mCtx.arc(x1, y1, brushSize * 0.5, 0, Math.PI * 2);
      mCtx.fill();
      mCtx.restore();

      setHasCustomMask(true);
      setMaskVersion((v) => v + 1);
    },
    [brushSize]
  );

  const commitPolygon = useCallback(() => {
    if (polygonPts.length < 3 || !maskCanvasRef.current) {
      setPolygonPts([]);
      return;
    }
    const mCanvas = maskCanvasRef.current;
    const mCtx = mCanvas.getContext('2d');
    if (!mCtx) return;

    mCtx.save();
    mCtx.globalCompositeOperation = 'source-over';
    mCtx.fillStyle = 'rgba(52, 211, 153, 1)';
    mCtx.beginPath();
    polygonPts.forEach((pt, idx) => {
      const px = pt.x * mCanvas.width;
      const py = pt.y * mCanvas.height;
      if (idx === 0) mCtx.moveTo(px, py);
      else mCtx.lineTo(px, py);
    });
    mCtx.closePath();
    mCtx.fill();
    mCtx.restore();

    setPolygonPts([]);
    setHasCustomMask(true);
    setMaskVersion((v) => v + 1);
  }, [polygonPts]);

  const handleClearMask = () => {
    const mCanvas = maskCanvasRef.current;
    if (mCanvas) {
      const mCtx = mCanvas.getContext('2d');
      mCtx?.clearRect(0, 0, mCanvas.width, mCanvas.height);
    }
    setPolygonPts([]);
    setHasCustomMask(false);
    setInvertMask(false);
    setMaskVersion((v) => v + 1);
  };

  const handleResetAll = () => {
    handleClearMask();
    const minNorm = Math.min(dims.w, dims.h);
    const wN = (minNorm / dims.w) * 0.9;
    const hN = (minNorm / dims.h) * 0.9;
    setRect({ x: (1 - wN) * 0.5, y: (1 - hN) * 0.5, w: wN, h: hN });
    setRotationDeg(0);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const hitTestRectHandle = (norm: { x: number; y: number }): DragHandle => {
    const { drawW, drawH } = getLayout();
    const tolX = 12 / Math.max(1, drawW);
    const tolY = 12 / Math.max(1, drawH);

    const nearLeft = Math.abs(norm.x - rect.x) <= tolX;
    const nearRight = Math.abs(norm.x - (rect.x + rect.w)) <= tolX;
    const nearTop = Math.abs(norm.y - rect.y) <= tolY;
    const nearBot = Math.abs(norm.y - (rect.y + rect.h)) <= tolY;

    if (nearLeft && nearTop) return 'nw';
    if (nearRight && nearTop) return 'ne';
    if (nearLeft && nearBot) return 'sw';
    if (nearRight && nearBot) return 'se';
    if (
      norm.x >= rect.x &&
      norm.x <= rect.x + rect.w &&
      norm.y >= rect.y &&
      norm.y <= rect.y + rect.h
    ) {
      return 'move';
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const norm = clientToNorm(e.clientX, e.clientY);

    if (tool === 'pan' || e.button === 1) {
      dragStateRef.current = {
        active: true,
        mode: 'pan',
        handle: null,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startRect: rect,
        startPan: pan,
        lastNorm: norm,
      };
      return;
    }

    if (tool === 'polygon') {
      if (e.detail >= 2 && polygonPts.length >= 3) {
        commitPolygon();
      } else {
        setPolygonPts((pts) => [
          ...pts,
          { x: Math.max(0, Math.min(1, norm.x)), y: Math.max(0, Math.min(1, norm.y)) },
        ]);
      }
      return;
    }

    if (tool === 'brush' || tool === 'eraser') {
      paintStroke(norm, norm, tool === 'eraser');
      dragStateRef.current = {
        active: true,
        mode: 'paint',
        handle: null,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startRect: rect,
        startPan: pan,
        lastNorm: norm,
      };
      return;
    }

    const handle = hitTestRectHandle(norm);
    if (handle) {
      dragStateRef.current = {
        active: true,
        mode: 'rect',
        handle,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startRect: rect,
        startPan: pan,
        lastNorm: norm,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const norm = clientToNorm(e.clientX, e.clientY);
    setHoverNorm(norm);

    const ds = dragStateRef.current;
    if (!ds.active) return;

    if (ds.mode === 'pan') {
      setPan({
        x: ds.startPan.x + (e.clientX - ds.startClientX),
        y: ds.startPan.y + (e.clientY - ds.startClientY),
      });
      return;
    }

    if (ds.mode === 'paint') {
      paintStroke(ds.lastNorm ?? norm, norm, tool === 'eraser');
      ds.lastNorm = norm;
      return;
    }

    if (ds.mode === 'rect' && ds.handle) {
      const dx = norm.x - (ds.lastNorm?.x ?? norm.x);
      const dy = norm.y - (ds.lastNorm?.y ?? norm.y);
      const sr = ds.startRect;
      const minSize = 0.05;

      if (ds.handle === 'move') {
        const nx = Math.max(0, Math.min(1 - sr.w, sr.x + dx));
        const ny = Math.max(0, Math.min(1 - sr.h, sr.y + dy));
        setRect({ ...sr, x: nx, y: ny });
        return;
      }

      let x1 = sr.x;
      let y1 = sr.y;
      let x2 = sr.x + sr.w;
      let y2 = sr.y + sr.h;

      if (ds.handle === 'nw' || ds.handle === 'sw') x1 = Math.min(x2 - minSize, Math.max(0, sr.x + dx));
      if (ds.handle === 'ne' || ds.handle === 'se') x2 = Math.max(x1 + minSize, Math.min(1, sr.x + sr.w + dx));
      if (ds.handle === 'nw' || ds.handle === 'ne') y1 = Math.min(y2 - minSize, Math.max(0, sr.y + dy));
      if (ds.handle === 'sw' || ds.handle === 'se') y2 = Math.max(y1 + minSize, Math.min(1, sr.y + sr.h + dy));

      let w = x2 - x1;
      let h = y2 - y1;
      if (lockSquare) {
        const pxSide = Math.max(w * dims.w, h * dims.h);
        const maxPxW =
          ds.handle === 'nw' || ds.handle === 'sw' ? x2 * dims.w : (1 - x1) * dims.w;
        const maxPxH =
          ds.handle === 'nw' || ds.handle === 'ne' ? y2 * dims.h : (1 - y1) * dims.h;
        const clampedSide = Math.max(
          minSize * Math.min(dims.w, dims.h),
          Math.min(pxSide, maxPxW, maxPxH)
        );
        w = clampedSide / dims.w;
        h = clampedSide / dims.h;
        if (ds.handle === 'nw' || ds.handle === 'sw') x1 = x2 - w;
        if (ds.handle === 'nw' || ds.handle === 'ne') y1 = y2 - h;
      }

      setRect({ x: x1, y: y1, w: Math.max(minSize, w), h: Math.max(minSize, h) });
    }
  };

  const handlePointerUp = () => {
    dragStateRef.current.active = false;
  };

  const handleApply = () => {
    if (!sourceElement) return;
    const extracted = extractMaskedRegionCanvas(
      sourceElement,
      rect,
      rotationDeg,
      maskCanvasRef.current,
      hasCustomMask,
      outputMode,
      invertMask,
      featherPx,
      2048,
      stripRepeat
    );
    onApply(extracted, outputMode);
    onClose();
  };

  if (!isOpen || !sourceElement) return null;

  const tools: Array<{
    id: MaskTool;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'rect', label: t.maskModal.toolRect, icon: Square },
    { id: 'brush', label: t.maskModal.toolBrush, icon: Paintbrush },
    { id: 'eraser', label: t.maskModal.toolEraser, icon: Eraser },
    { id: 'polygon', label: t.maskModal.toolPolygon, icon: Pentagon },
    { id: 'pan', label: t.maskModal.toolPan, icon: Move },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 select-none">
      <div className="w-full max-w-5xl h-[88vh] rounded-2xl bg-[#131722] border border-[#283044] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#23293a] flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Scissors className="w-4 h-4 text-sky-400" />
              {t.maskModal.title}
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">{t.maskModal.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-[#1f2536] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-4 py-2 bg-[#0f131c] border-b border-[#222838] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1">
            {tools.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  tool === id
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'bg-[#171c28] text-slate-300 hover:bg-[#202636] border border-[#262d3f]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}

            {tool === 'polygon' && polygonPts.length >= 3 && (
              <button
                type="button"
                onClick={commitPolygon}
                className="ml-1 px-2.5 py-1.5 rounded-md bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
              >
                {t.maskModal.closePolygon}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLockSquare((l) => !l)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] border cursor-pointer ${
                lockSquare
                  ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                  : 'bg-[#171c28] border-[#262d3f] text-slate-400'
              }`}
            >
              {lockSquare ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span>{t.maskModal.lockSquare}</span>
            </button>

            <div className="flex items-center bg-[#0b0e15] rounded border border-[#242a3a] p-0.5 text-[11px] font-mono">
              {[1, 1.5, 2].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => {
                    setZoom(z);
                    if (z === 1) setPan({ x: 0, y: 0 });
                  }}
                  className={`px-2 py-0.5 rounded cursor-pointer ${
                    zoom === z ? 'bg-[#212738] text-sky-300' : 'text-slate-400'
                  }`}
                >
                  {z === 1 ? 'Fit' : `${Math.round(z * 100)}%`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Workspace Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Interactive Canvas Stage */}
          <div
            ref={stageRef}
            className="flex-1 min-w-0 min-h-0 relative checkerboard-bg overflow-hidden"
          >
            <canvas
              ref={viewCanvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => {
                setHoverNorm(null);
                handlePointerUp();
              }}
              onWheel={(e) => {
                e.preventDefault();
                setZoom((z) => Math.max(0.75, Math.min(4, z - e.deltaY * 0.001)));
              }}
              className={`w-full h-full block ${
                tool === 'pan'
                  ? 'cursor-grab active:cursor-grabbing'
                  : tool === 'brush' || tool === 'eraser'
                    ? 'cursor-crosshair'
                    : 'cursor-default'
              }`}
            />

            {tool === 'polygon' && (
              <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded bg-[#0f131c]/90 border border-amber-500/40 text-[11px] text-amber-200 pointer-events-none">
                {t.maskModal.polygonHint}
              </div>
            )}
          </div>

          {/* Right Controls Column */}
          <div className="w-full lg:w-80 shrink-0 bg-[#11151f] border-t lg:border-t-0 lg:border-l border-[#23293a] p-4 overflow-y-auto space-y-4">
            {/* Transform & Mask Tuning */}
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">{t.maskModal.rotation}</span>
                  <button
                    type="button"
                    onDoubleClick={() => setRotationDeg(0)}
                    className="font-mono text-[11px] text-slate-400"
                  >
                    {rotationDeg}°
                  </button>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={1}
                  value={rotationDeg}
                  onChange={(e) => setRotationDeg(parseFloat(e.target.value))}
                  onDoubleClick={() => setRotationDeg(0)}
                  className="w-full studio-slider"
                />
              </div>

              {(tool === 'brush' || tool === 'eraser') && (
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300 font-medium">{t.maskModal.brushSize}</span>
                    <span className="font-mono text-[11px] text-slate-400">{brushSize} px</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={140}
                    step={2}
                    value={brushSize}
                    onChange={(e) => setBrushSize(parseInt(e.target.value, 10))}
                    className="w-full studio-slider"
                  />
                </div>
              )}

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">{t.maskModal.feather}</span>
                  <span className="font-mono text-[11px] text-slate-400">{featherPx} px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={1}
                  value={featherPx}
                  onChange={(e) => setFeatherPx(parseInt(e.target.value, 10))}
                  className="w-full studio-slider"
                />
              </div>

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setInvertMask((i) => !i)}
                  className={`flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium border cursor-pointer ${
                    invertMask
                      ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                      : 'bg-[#171c28] border-[#262d3f] text-slate-300'
                  }`}
                >
                  <FlipHorizontal2 className="w-3 h-3" />
                  <span className="truncate">{t.maskModal.invertMask}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearMask}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium bg-[#171c28] hover:bg-[#202636] border border-[#262d3f] text-slate-300 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span className="truncate">{t.maskModal.clearMask}</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="flex items-center justify-center gap-1 px-2 py-1.5 rounded text-[11px] font-medium bg-[#171c28] hover:bg-[#202636] border border-[#262d3f] text-slate-300 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="truncate">{t.maskModal.resetAll}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setStripRepeat((s) => !s)}
                className={`w-full text-left p-2 rounded-lg border transition-colors cursor-pointer ${
                  stripRepeat
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                    : 'bg-[#161a24] border-[#242a3a] text-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>{t.maskModal.stripRepeat}</span>
                  <span
                    className={`w-3.5 h-3.5 rounded flex items-center justify-center ${
                      stripRepeat ? 'bg-amber-500 text-slate-950' : 'bg-[#262d3f]'
                    }`}
                  >
                    {stripRepeat && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                  {t.maskModal.stripRepeatDesc}
                </p>
              </button>
            </div>

            {/* Output Mode */}
            <div className="pt-3 border-t border-[#202636] space-y-2">
              <span className="block text-xs font-semibold text-slate-300">
                {t.maskModal.outputModeTitle}
              </span>

              {(
                [
                  {
                    id: 'fill' as const,
                    title: t.maskModal.modeFill,
                    desc: t.maskModal.modeFillDesc,
                    icon: Sparkles,
                  },
                  {
                    id: 'alpha' as const,
                    title: t.maskModal.modeAlpha,
                    desc: t.maskModal.modeAlphaDesc,
                    icon: Scissors,
                  },
                ]
              ).map(({ id, title, desc, icon: Icon }) => {
                const active = outputMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setOutputMode(id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-500/45 text-slate-100'
                        : 'bg-[#161a24] border-[#242a3a] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Icon className={`w-3.5 h-3.5 ${active ? 'text-sky-400' : 'text-slate-400'}`} />
                      <span>{title}</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1 leading-snug">{desc}</p>
                  </button>
                );
              })}
            </div>

            {/* Live Extracted Preview */}
            <div className="pt-3 border-t border-[#202636] space-y-1.5">
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t.maskModal.previewLabel}
              </span>
              <div className="w-44 h-44 mx-auto rounded-lg checkerboard-bg border border-[#293042] overflow-hidden flex items-center justify-center">
                <canvas ref={previewCanvasRef} className="w-full h-full block" />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#23293a] bg-[#0f121b] flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[#1d2230] hover:bg-[#262d40] text-xs font-medium text-slate-200 cursor-pointer"
          >
            {t.maskModal.cancel}
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-bold text-slate-950 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>{t.maskModal.apply}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

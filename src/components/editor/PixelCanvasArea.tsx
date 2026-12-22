"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Box,
  Check,
  ClipboardPaste,
  Copy,
  Crop,
  Grid3X3,
  ImageIcon,
  Layers,
  Maximize2,
  Move,
  RotateCcw,
  RotateCw,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { SheetContourGuide, SheetUvGuideRegion } from "@/lib/sheet-guide";
import {
  DEFAULT_IMAGE_ADJUSTMENTS,
  type CanvasViewMode,
  type CropAspectMode,
  type CropRect,
  type CursorPosition,
  type EditorTool,
  type FloatingPasteMeta,
  type ImageAdjustments,
  type LayerMeta,
  type NetFaceSlot,
} from "@/types/editor";

interface SmartLayerCanvasProps {
  sourceUrl: string;
  crop: CropRect;
  smooth: boolean;
  naturalWidth: number;
  naturalHeight: number;
  areaW: number;
  areaH: number;
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  flipX?: boolean;
  flipY?: boolean;
  opacity: number;
  showFullUncropped?: boolean;
}

function SmartLayerCanvas({
  sourceUrl,
  crop,
  smooth,
  naturalWidth,
  naturalHeight,
  areaW,
  areaH,
  offsetX,
  offsetY,
  scale,
  rotation,
  flipX = false,
  flipY = false,
  opacity,
  showFullUncropped = false,
}: SmartLayerCanvasProps) {
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);

  const effCrop = showFullUncropped
    ? { x: 0, y: 0, width: naturalWidth, height: naturalHeight }
    : crop;

  useEffect(() => {
    let cancelled = false;
    const target = canvasElRef.current;
    if (!target) return;

    const img = new Image();
    img.onload = () => {
      if (cancelled || !canvasElRef.current) return;
      const sx = Math.max(0, Math.min(naturalWidth - 1, Math.round(effCrop.x)));
      const sy = Math.max(0, Math.min(naturalHeight - 1, Math.round(effCrop.y)));
      const sw = Math.max(
        1,
        Math.min(naturalWidth - sx, Math.round(effCrop.width))
      );
      const sh = Math.max(
        1,
        Math.min(naturalHeight - sy, Math.round(effCrop.height))
      );
      const maxBuf = 2048;
      const bufScale = Math.max(sw, sh) > maxBuf ? maxBuf / Math.max(sw, sh) : 1;
      const bw = Math.max(1, Math.round(sw * bufScale));
      const bh = Math.max(1, Math.round(sh * bufScale));

      target.width = bw;
      target.height = bh;
      const ctx = target.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = smooth;
      if (smooth) ctx.imageSmoothingQuality = "high";
      ctx.clearRect(0, 0, bw, bh);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, bw, bh);
    };
    img.src = sourceUrl;

    return () => {
      cancelled = true;
    };
  }, [
    effCrop.height,
    effCrop.width,
    effCrop.x,
    effCrop.y,
    naturalHeight,
    naturalWidth,
    smooth,
    sourceUrl,
  ]);

  const sw = Math.max(1, effCrop.width);
  const sh = Math.max(1, effCrop.height);
  const fitScale = Math.min(areaW / sw, areaH / sh);
  const dispW = Math.max(2, sw * fitScale * (showFullUncropped ? 1 : scale));
  const dispH = Math.max(2, sh * fitScale * (showFullUncropped ? 1 : scale));

  return (
    <canvas
      ref={canvasElRef}
      style={{
        left: showFullUncropped ? "50%" : `${50 + offsetX}%`,
        top: showFullUncropped ? "50%" : `${50 + offsetY}%`,
        width: `${dispW}px`,
        height: `${dispH}px`,
        transform: showFullUncropped
          ? "translate(-50%, -50%)"
          : `translate(-50%, -50%) rotate(${rotation}deg) scale(${
              flipX ? -1 : 1
            }, ${flipY ? -1 : 1})`,
        opacity,
        imageRendering: smooth ? "auto" : "pixelated",
      }}
      className="pointer-events-none absolute color-critical"
    />
  );
}

interface PixelCanvasAreaProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  selectedPath: string | null;
  selectedKoreanName?: string | null;
  viewMode: CanvasViewMode;
  canUseNet: boolean;
  netSlots: NetFaceSlot[];
  netFaceSize: { width: number; height: number };
  activeTool: EditorTool;
  brushSize?: number;
  cursorPos?: CursorPosition | null;
  zoom: number;
  showGrid: boolean;
  showSheetGuide?: boolean;
  sheetGuide?: {
    contourGuide: SheetContourGuide | null;
    uvRegions: SheetUvGuideRegion[];
  } | null;
  isLoadingTexture: boolean;
  canvasSize: { width: number; height: number };
  layers?: LayerMeta[];
  activeLayerId?: string | null;
  freeTransform?: ImageAdjustments | null;
  cropRect?: CropRect | null;
  selectionRect?: CropRect | null;
  floatingPaste?: FloatingPasteMeta | null;
  hasClipboard?: boolean;
  onViewModeChange: (mode: CanvasViewMode) => void;
  onZoomChange: (nextZoom: number) => void;
  onToggleGrid: () => void;
  onToggleSheetGuide?: () => void;
  onCopySelection?: () => void;
  onPastePixels?: () => void;
  onMoveFloatingPaste?: (x: number, y: number) => void;
  onCommitPaste?: (asNewLayer?: boolean) => void;
  onCancelPaste?: () => void;
  onFreeTransformChange?: (next: ImageAdjustments) => void;
  onApplyFreeTransform?: () => void;
  onCancelFreeTransform?: () => void;
  onRasterizeActiveLayer?: () => void;
  onCropRectChange?: (next: CropRect) => void;
  onApplyCrop?: (mode: "trim" | "mask") => void;
  onCancelCrop?: () => void;
  onPointerDown: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: () => void;
  onPointerLeave: () => void;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 48;

const EMPTY_NET_CORNERS: readonly { col: number; row: number }[] = [
  { col: 0, row: 0 },
  { col: 2, row: 0 },
  { col: 3, row: 0 },
  { col: 0, row: 2 },
  { col: 2, row: 2 },
  { col: 3, row: 2 },
];

export function PixelCanvasArea({
  canvasRef,
  selectedPath,
  selectedKoreanName,
  viewMode,
  canUseNet,
  netSlots,
  netFaceSize,
  activeTool,
  brushSize = 1,
  cursorPos = null,
  zoom,
  showGrid,
  showSheetGuide = false,
  sheetGuide = null,
  isLoadingTexture,
  canvasSize,
  layers = [],
  activeLayerId = null,
  freeTransform = null,
  cropRect = null,
  selectionRect = null,
  floatingPaste = null,
  hasClipboard = false,
  onViewModeChange,
  onZoomChange,
  onToggleGrid,
  onToggleSheetGuide,
  onCopySelection,
  onPastePixels,
  onMoveFloatingPaste,
  onCommitPaste,
  onCancelPaste,
  onFreeTransformChange,
  onApplyFreeTransform,
  onCancelFreeTransform,
  onRasterizeActiveLayer,
  onCropRectChange,
  onApplyCrop,
  onCancelCrop,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerLeave,
}: PixelCanvasAreaProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(zoom);
  const onZoomChangeRef = useRef(onZoomChange);
  const transformDragRef = useRef<{
    mode: "move" | "scale" | "rotate";
    startX: number;
    startY: number;
    centerX: number;
    centerY: number;
    startRadius: number;
    targetWidth: number;
    targetHeight: number;
    origin: ImageAdjustments;
  } | null>(null);
  const [cropAspect, setCropAspect] = useState<CropAspectMode>("free");
  const cropDragRef = useRef<{
    handle: "move" | "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
    startX: number;
    startY: number;
    maxW: number;
    maxH: number;
    scaleX: number;
    scaleY: number;
    origin: CropRect;
  } | null>(null);
  const pasteDragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const pendingDeltaYRef = useRef(0);
  const pendingClientPosRef = useRef<{ x: number; y: number } | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const zoomAnchorRef = useRef<{
    canvasX: number;
    canvasY: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  useEffect(() => {
    zoomRef.current = zoom;
    onZoomChangeRef.current = onZoomChange;
  }, [onZoomChange, zoom]);

  const prevFitKeyRef = useRef<string | null>(null);
  const prevSizeKeyRef = useRef<string | null>(null);

  const computeFitZoom = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport || canvasSize.width <= 0 || canvasSize.height <= 0) {
      return null;
    }
    const availW = Math.max(160, viewport.clientWidth - 96);
    const availH = Math.max(160, viewport.clientHeight - 96);
    const rawFit = Math.min(availW / canvasSize.width, availH / canvasSize.height);
    const maxDefault = viewMode === "net" ? 8 : 24;
    const clamped = Math.max(MIN_ZOOM, Math.min(maxDefault, rawFit));
    return Math.max(MIN_ZOOM, Math.floor(clamped * 100) / 100);
  }, [canvasSize.height, canvasSize.width, viewMode]);

  // HD(64~1024) 텍스처 열기 또는 해상도 변환 시 화면 밖으로 넘치지 않도록 자동 맞춤 줌
  useEffect(() => {
    if (!selectedPath) {
      prevFitKeyRef.current = null;
      prevSizeKeyRef.current = null;
      return;
    }

    const fitKey = `${selectedPath}::${viewMode}::${canvasSize.width}x${canvasSize.height}`;
    const sizeKey = `${viewMode}::${canvasSize.width}x${canvasSize.height}`;
    const sizeChanged =
      prevSizeKeyRef.current !== null && prevSizeKeyRef.current !== sizeKey;
    const contextChanged = prevFitKeyRef.current !== fitKey;

    prevFitKeyRef.current = fitKey;
    prevSizeKeyRef.current = sizeKey;

    if (!contextChanged) return;

    const rafId = window.requestAnimationFrame(() => {
      const viewport = viewportRef.current;
      if (!viewport) return;

      const currentZoom = zoomRef.current;
      const availW = Math.max(160, viewport.clientWidth - 96);
      const availH = Math.max(160, viewport.clientHeight - 96);
      const currentW = canvasSize.width * currentZoom;
      const currentH = canvasSize.height * currentZoom;
      const overflows = currentW > availW || currentH > availH;
      const tooTiny = currentW < 96 && currentH < 96;

      if (sizeChanged || overflows || tooTiny) {
        const fitZoom = computeFitZoom();
        if (fitZoom !== null && Math.abs(fitZoom - currentZoom) >= 0.05) {
          onZoomChangeRef.current(fitZoom);
        }
      }
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [canvasSize.height, canvasSize.width, computeFitZoom, selectedPath, viewMode]);

  // 줌 변경 직후 커서 아래 픽셀 위치가 튀지 않도록 스크롤 오프셋 보정
  useLayoutEffect(() => {
    const anchor = zoomAnchorRef.current;
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!anchor || !viewport || !stage) return;

    zoomAnchorRef.current = null;
    const stageRect = stage.getBoundingClientRect();
    const targetClientX = stageRect.left + anchor.canvasX * zoom;
    const targetClientY = stageRect.top + anchor.canvasY * zoom;

    viewport.scrollLeft += targetClientX - anchor.clientX;
    viewport.scrollTop += targetClientY - anchor.clientY;
  }, [zoom]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const flushZoom = () => {
      rafIdRef.current = null;
      const dy = pendingDeltaYRef.current;
      const clientPos = pendingClientPosRef.current;
      pendingDeltaYRef.current = 0;

      if (dy === 0) return;

      const currentZoom = zoomRef.current;
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, Number((currentZoom * Math.exp(-dy * 0.002)).toFixed(3)))
      );

      if (Math.abs(nextZoom - currentZoom) < 0.01) return;

      const stage = stageRef.current;
      if (stage && clientPos) {
        const rect = stage.getBoundingClientRect();
        zoomAnchorRef.current = {
          canvasX: (clientPos.x - rect.left) / currentZoom,
          canvasY: (clientPos.y - rect.top) / currentZoom,
          clientX: clientPos.x,
          clientY: clientPos.y,
        };
      }

      onZoomChangeRef.current(nextZoom);
    };

    const handleWheel = (event: WheelEvent) => {
      // Shift + 휠: 좌우 스크롤
      if (event.shiftKey) {
        event.preventDefault();
        const delta = event.deltaY !== 0 ? event.deltaY : event.deltaX;
        viewport.scrollLeft += delta;
        return;
      }

      // Ctrl(또는 Cmd) + 휠: 상하 스크롤
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        viewport.scrollTop += event.deltaY;
        return;
      }

      // 일반 세로 휠: rAF 단위로 병합된 부드러운 지수 확대/축소
      if (event.deltaY === 0) return;
      event.preventDefault();

      const scaleUnit =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1;
      const normalizedDy = Math.max(-180, Math.min(180, event.deltaY * scaleUnit));

      pendingDeltaYRef.current += normalizedDy;
      pendingClientPosRef.current = { x: event.clientX, y: event.clientY };

      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(flushZoom);
      }
    };

    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      viewport.removeEventListener("wheel", handleWheel);
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const displayWidth = canvasSize.width * zoom;
  const displayHeight = canvasSize.height * zoom;

  const isFreeTransformActive = Boolean(freeTransform && selectedPath);
  const isCropActive = Boolean(cropRect && selectedPath);

  useEffect(() => {
    if (!isFreeTransformActive && !isCropActive) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (isCropActive) {
          onCancelCrop?.();
        } else {
          onCancelFreeTransform?.();
        }
      } else if (event.key === "Enter") {
        const target = event.target as HTMLElement | null;
        if (target && target.tagName === "BUTTON") return;
        event.preventDefault();
        if (isCropActive) {
          onApplyCrop?.("trim");
        } else {
          onApplyFreeTransform?.();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isCropActive,
    isFreeTransformActive,
    onApplyCrop,
    onApplyFreeTransform,
    onCancelCrop,
    onCancelFreeTransform,
  ]);

  const transformBox = (() => {
    if (!freeTransform || !selectedPath) return null;
    if (viewMode === "net") {
      const activeSlot = netSlots.find((s) => s.path === selectedPath);
      if (!activeSlot) return null;
      return {
        left: activeSlot.col * netFaceSize.width * zoom,
        top: activeSlot.row * netFaceSize.height * zoom,
        width: Math.max(16, netFaceSize.width * zoom),
        height: Math.max(16, netFaceSize.height * zoom),
      };
    }
    return {
      left: 0,
      top: 0,
      width: Math.max(16, displayWidth),
      height: Math.max(16, displayHeight),
    };
  })();

  const startTransformDrag = (
    mode: "move" | "scale" | "rotate",
    event: React.PointerEvent<HTMLElement>
  ) => {
    if (!freeTransform || !transformBox || !stageRef.current) return;
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    const stageRect = stageRef.current.getBoundingClientRect();
    const centerX =
      stageRect.left +
      transformBox.left +
      transformBox.width / 2 +
      (freeTransform.offsetX / 100) * transformBox.width;
    const centerY =
      stageRect.top +
      transformBox.top +
      transformBox.height / 2 +
      (freeTransform.offsetY / 100) * transformBox.height;

    transformDragRef.current = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      centerX,
      centerY,
      startRadius: Math.max(
        12,
        Math.hypot(event.clientX - centerX, event.clientY - centerY)
      ),
      targetWidth: transformBox.width,
      targetHeight: transformBox.height,
      origin: { ...freeTransform },
    };
  };

  const handleTransformDragMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = transformDragRef.current;
    if (!drag || !onFreeTransformChange) return;
    event.stopPropagation();

    if (drag.mode === "move") {
      const dxPct = Math.round(
        ((event.clientX - drag.startX) / drag.targetWidth) * 100
      );
      const dyPct = Math.round(
        ((event.clientY - drag.startY) / drag.targetHeight) * 100
      );
      onFreeTransformChange({
        ...drag.origin,
        offsetX: Math.max(-100, Math.min(100, drag.origin.offsetX + dxPct)),
        offsetY: Math.max(-100, Math.min(100, drag.origin.offsetY + dyPct)),
      });
      return;
    }

    if (drag.mode === "scale") {
      const dist = Math.hypot(
        event.clientX - drag.centerX,
        event.clientY - drag.centerY
      );
      const rawScale = drag.origin.scale * (dist / drag.startRadius);
      const clampedScale = Math.max(
        0.1,
        Math.min(4, Math.round(rawScale * 100) / 100)
      );
      onFreeTransformChange({
        ...drag.origin,
        scale: clampedScale,
      });
      return;
    }

    let deg =
      (Math.atan2(event.clientY - drag.centerY, event.clientX - drag.centerX) *
        180) /
        Math.PI +
      90;
    while (deg > 180) deg -= 360;
    while (deg < -180) deg += 360;
    if (event.shiftKey) {
      deg = Math.round(deg / 15) * 15;
    } else {
      deg = Math.round(deg);
    }
    onFreeTransformChange({
      ...drag.origin,
      rotation: Math.max(-180, Math.min(180, deg)),
    });
  };

  const endTransformDrag = () => {
    transformDragRef.current = null;
  };

  const activeLayer = layers.find((l) => l.id === activeLayerId) ?? null;
  const activeSmartLayer =
    activeLayer?.kind === "smart-image" ? activeLayer : null;
  const visibleSmartLayers = layers.filter(
    (l) => l.visible && l.kind === "smart-image" && l.sourceUrl && l.transform
  );

  const cropTargetMeta = (() => {
    if (!cropRect || !selectedPath) return null;
    if (viewMode === "net") {
      const slot = netSlots.find((s) => s.path === selectedPath);
      if (!slot) return null;
      const areaPxW = netFaceSize.width * zoom;
      const areaPxH = netFaceSize.height * zoom;
      if (activeSmartLayer?.naturalWidth && activeSmartLayer.naturalHeight) {
        const natW = activeSmartLayer.naturalWidth;
        const natH = activeSmartLayer.naturalHeight;
        const fitScale = Math.min(areaPxW / natW, areaPxH / natH);
        const dispW = natW * fitScale;
        const dispH = natH * fitScale;
        return {
          isSmartCrop: true,
          offsetX:
            slot.col * netFaceSize.width * zoom + (areaPxW - dispW) / 2,
          offsetY:
            slot.row * netFaceSize.height * zoom + (areaPxH - dispH) / 2,
          maxW: natW,
          maxH: natH,
          areaPxW: dispW,
          areaPxH: dispH,
          scaleX: dispW / natW,
          scaleY: dispH / natH,
        };
      }
      return {
        isSmartCrop: false,
        offsetX: slot.col * netFaceSize.width * zoom,
        offsetY: slot.row * netFaceSize.height * zoom,
        maxW: netFaceSize.width,
        maxH: netFaceSize.height,
        areaPxW,
        areaPxH,
        scaleX: zoom,
        scaleY: zoom,
      };
    }

    if (activeSmartLayer?.naturalWidth && activeSmartLayer.naturalHeight) {
      const natW = activeSmartLayer.naturalWidth;
      const natH = activeSmartLayer.naturalHeight;
      const fitScale = Math.min(displayWidth / natW, displayHeight / natH);
      const dispW = natW * fitScale;
      const dispH = natH * fitScale;
      return {
        isSmartCrop: true,
        offsetX: (displayWidth - dispW) / 2,
        offsetY: (displayHeight - dispH) / 2,
        maxW: natW,
        maxH: natH,
        areaPxW: dispW,
        areaPxH: dispH,
        scaleX: dispW / natW,
        scaleY: dispH / natH,
      };
    }

    return {
      isSmartCrop: false,
      offsetX: 0,
      offsetY: 0,
      maxW: canvasSize.width,
      maxH: canvasSize.height,
      areaPxW: displayWidth,
      areaPxH: displayHeight,
      scaleX: zoom,
      scaleY: zoom,
    };
  })();

  const applyAspectPreset = (preset: CropAspectMode) => {
    setCropAspect(preset);
    if (!cropRect || !cropTargetMeta || !onCropRectChange) return;
    if (preset === "free") return;

    const ratio = preset === "1:1" ? 1 : 2;
    const { maxW, maxH } = cropTargetMeta;
    let nextW = cropRect.width;
    let nextH = Math.max(1, Math.round(nextW / ratio));
    if (nextH > maxH) {
      nextH = maxH;
      nextW = Math.max(1, Math.round(nextH * ratio));
    }
    if (nextW > maxW) {
      nextW = maxW;
      nextH = Math.max(1, Math.round(nextW / ratio));
    }
    const nextX = Math.max(
      0,
      Math.min(maxW - nextW, Math.round(cropRect.x + (cropRect.width - nextW) / 2))
    );
    const nextY = Math.max(
      0,
      Math.min(maxH - nextH, Math.round(cropRect.y + (cropRect.height - nextH) / 2))
    );
    onCropRectChange({ x: nextX, y: nextY, width: nextW, height: nextH });
  };

  const startCropDrag = (
    handle: "move" | "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w",
    event: React.PointerEvent<HTMLElement>
  ) => {
    if (!cropRect || !cropTargetMeta || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    cropDragRef.current = {
      handle,
      startX: event.clientX,
      startY: event.clientY,
      maxW: cropTargetMeta.maxW,
      maxH: cropTargetMeta.maxH,
      scaleX: cropTargetMeta.scaleX,
      scaleY: cropTargetMeta.scaleY,
      origin: { ...cropRect },
    };
  };

  const handleCropDragMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = cropDragRef.current;
    if (!drag || !onCropRectChange) return;
    event.stopPropagation();

    const dx = Math.round((event.clientX - drag.startX) / drag.scaleX);
    const dy = Math.round((event.clientY - drag.startY) / drag.scaleY);
    const { maxW, maxH, origin } = drag;

    if (drag.handle === "move") {
      onCropRectChange({
        ...origin,
        x: Math.max(0, Math.min(maxW - origin.width, origin.x + dx)),
        y: Math.max(0, Math.min(maxH - origin.height, origin.y + dy)),
      });
      return;
    }

    let left = origin.x;
    let top = origin.y;
    let right = origin.x + origin.width;
    let bottom = origin.y + origin.height;

    if (drag.handle.includes("w")) {
      left = Math.max(0, Math.min(right - 1, origin.x + dx));
    }
    if (drag.handle.includes("e")) {
      right = Math.min(maxW, Math.max(left + 1, origin.x + origin.width + dx));
    }
    if (drag.handle.includes("n")) {
      top = Math.max(0, Math.min(bottom - 1, origin.y + dy));
    }
    if (drag.handle.includes("s")) {
      bottom = Math.min(maxH, Math.max(top + 1, origin.y + origin.height + dy));
    }

    let nextW = Math.max(1, right - left);
    let nextH = Math.max(1, bottom - top);

    if (cropAspect !== "free") {
      const ratio = cropAspect === "1:1" ? 1 : 2;
      if (drag.handle === "n" || drag.handle === "s") {
        nextW = Math.max(1, Math.min(maxW - left, Math.round(nextH * ratio)));
        nextH = Math.max(1, Math.round(nextW / ratio));
      } else {
        nextH = Math.max(1, Math.min(maxH - top, Math.round(nextW / ratio)));
        nextW = Math.max(1, Math.round(nextH * ratio));
      }
      if (drag.handle.includes("w")) {
        left = Math.max(0, right - nextW);
      }
      if (drag.handle.includes("n")) {
        top = Math.max(0, bottom - nextH);
      }
    }

    onCropRectChange({
      x: left,
      y: top,
      width: Math.max(1, Math.min(maxW - left, nextW)),
      height: Math.max(1, Math.min(maxH - top, nextH)),
    });
  };

  const endCropDrag = () => {
    cropDragRef.current = null;
  };

  const startPasteDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!floatingPaste || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pasteDragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: floatingPaste.x,
      originY: floatingPaste.y,
    };
  };

  const handlePasteDragMove = (event: React.PointerEvent<HTMLElement>) => {
    const drag = pasteDragRef.current;
    if (!drag || !onMoveFloatingPaste) return;
    event.stopPropagation();
    const dx = Math.round((event.clientX - drag.startX) / Math.max(0.01, zoom));
    const dy = Math.round((event.clientY - drag.startY) / Math.max(0.01, zoom));
    onMoveFloatingPaste(drag.originX + dx, drag.originY + dy);
  };

  const endPasteDrag = () => {
    pasteDragRef.current = null;
  };

  return (
    <main className="flex flex-1 min-w-0 flex-col bg-[#0f1115]">
      {/* Canvas Sub-Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-[#333a45] bg-[#14171d] px-4 select-none max-lg:px-2">
        <div className="flex min-w-24 items-center gap-2">
          <span className="text-xs font-semibold text-slate-100 truncate">
            {selectedKoreanName ?? selectedPath ?? "선택된 텍스처 없음"}
          </span>
          {selectedKoreanName && selectedPath && (
            <span className="hidden xl:inline text-[11px] font-mono text-slate-400 truncate">
              {selectedPath.slice(selectedPath.lastIndexOf("/") + 1)}
            </span>
          )}
          {selectedPath && (
            <span className="shrink-0 whitespace-nowrap border border-[#333a45] bg-[#181b21] px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
              {canvasSize.width} × {canvasSize.height}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {canUseNet && (
            <div
              role="group"
              aria-label="캔버스 편집 모드"
              className="flex shrink-0 items-center border border-[#333a45] bg-[#181b21]"
            >
              <button
                type="button"
                aria-pressed={viewMode === "single"}
                onClick={() => onViewModeChange("single")}
                className={`flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs font-medium transition-colors ${
                  viewMode === "single"
                    ? "bg-[#22c55e]/20 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Square className="h-3 w-3" aria-hidden="true" />
                <span>단일 면</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "net"}
                onClick={() => onViewModeChange("net")}
                className={`flex items-center gap-1 whitespace-nowrap border-l border-[#333a45] px-2 py-1 text-xs font-medium transition-colors ${
                  viewMode === "net"
                    ? "bg-[#22c55e]/20 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Box className="h-3 w-3" aria-hidden="true" />
                <span>전개도 (6면)</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleGrid}
            aria-pressed={showGrid}
            aria-label="픽셀 격자"
            title="픽셀 격자 표시/숨김"
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e] ${
              showGrid
                ? "border-[#22c55e] bg-[#22c55e]/15 text-emerald-300"
                : "border-[#333a45] bg-[#181b21] text-slate-300 hover:bg-[#222730]"
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden 2xl:inline">픽셀 격자</span>
          </button>

          {onToggleSheetGuide && (
            <button
              type="button"
              disabled={!selectedPath}
              onClick={onToggleSheetGuide}
              aria-pressed={showSheetGuide}
              aria-label="시트 가이드"
              title="바닐라 원본 시트의 윤곽선과 UV 부위 가이드 표시/숨김"
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-2 py-1 text-xs font-medium transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38bdf8] ${
                showSheetGuide
                  ? "border-[#38bdf8] bg-[#38bdf8]/15 text-sky-300"
                  : "border-[#333a45] bg-[#181b21] text-slate-300 hover:bg-[#222730]"
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden 2xl:inline">시트 가이드</span>
            </button>
          )}

          {onCopySelection && onPastePixels && (
            <div className="flex shrink-0 items-center border border-[#333a45] bg-[#181b21]">
              <button
                type="button"
                disabled={!selectedPath}
                onClick={onCopySelection}
                title="선택 영역 또는 현재 캔버스 픽셀 복사 (Ctrl+C)"
                aria-label="픽셀 복사"
                className="flex items-center gap-1 whitespace-nowrap px-2 py-1 text-xs font-medium text-slate-300 hover:bg-[#222730] hover:text-white disabled:opacity-40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e]"
              >
                <Copy className="h-3 w-3 text-sky-300" aria-hidden="true" />
                <span className="hidden 2xl:inline">복사</span>
              </button>
              <button
                type="button"
                disabled={!selectedPath || !hasClipboard}
                onClick={onPastePixels}
                title="복사한 픽셀 붙여넣기 (Ctrl+V)"
                aria-label="픽셀 붙여넣기"
                className="flex items-center gap-1 whitespace-nowrap border-l border-[#333a45] px-2 py-1 text-xs font-medium text-slate-300 hover:bg-[#222730] hover:text-white disabled:opacity-40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e]"
              >
                <ClipboardPaste
                  className={`h-3 w-3 ${
                    hasClipboard ? "text-emerald-300" : "text-slate-500"
                  }`}
                  aria-hidden="true"
                />
                <span className="hidden 2xl:inline">붙여넣기</span>
              </button>
            </div>
          )}

          <div className="flex items-center border border-[#333a45] bg-[#181b21]">
            <button
              type="button"
              onClick={() =>
                onZoomChange(
                  Math.max(MIN_ZOOM, Math.round((zoom / 1.25) * 100) / 100)
                )
              }
              aria-label="축소"
              className="p-1.5 text-slate-300 hover:bg-[#222730] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e]"
            >
              <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <span className="min-w-14 text-center font-mono text-xs text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                onZoomChange(
                  Math.min(MAX_ZOOM, Math.round(zoom * 1.25 * 100) / 100)
                )
              }
              aria-label="확대"
              className="p-1.5 text-slate-300 hover:bg-[#222730] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e]"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={!selectedPath}
              onClick={() => {
                const fit = computeFitZoom();
                if (fit !== null) onZoomChange(fit);
              }}
              title="화면에 맞게 줌 자동 조절"
              aria-label="화면 맞춤"
              className="flex items-center gap-1 border-l border-[#333a45] px-2 py-1.5 text-[11px] text-slate-300 hover:bg-[#222730] disabled:opacity-40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e]"
            >
              <Maximize2 className="h-3 w-3" aria-hidden="true" />
              <span>맞춤</span>
            </button>
          </div>
        </div>
      </div>

      {/* Central Pixel Viewport */}
      <div ref={viewportRef} className="relative flex flex-1 overflow-auto p-8 max-lg:p-4">
        {selectedPath ? (
          <div className="m-auto flex flex-col items-center gap-3">
            <div className="relative">
              <div
                ref={stageRef}
                className={`relative overflow-hidden shadow-2xl alpha-checkerboard ${
                  viewMode === "net"
                    ? "border border-[#262b34]"
                    : "border-2 border-[#4b5563]"
                }`}
                style={{
                  width: `${displayWidth}px`,
                  height: `${displayHeight}px`,
                }}
              >
              <canvas
                ref={canvasRef}
                aria-label={`${selectedPath} 픽셀 편집 캔버스`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onPointerLeave={onPointerLeave}
                style={{
                  width: `${canvasSize.width}px`,
                  height: `${canvasSize.height}px`,
                  transform: `scale(${zoom})`,
                  transformOrigin: "top left",
                  imageRendering:
                    zoom >= 1 || canvasSize.width < 128 ? "pixelated" : "auto",
                  touchAction: "none",
                  cursor:
                    activeTool === "picker" ||
                    activeTool === "fill" ||
                    activeTool === "select"
                      ? "crosshair"
                      : activeTool === "transform" ||
                          activeTool === "crop" ||
                          activeTool === "image_import" ||
                          activeTool === "image_add"
                        ? "default"
                        : "cell",
                }}
                className="block pixelated-canvas color-critical"
              >
                {selectedPath} ({canvasSize.width}×{canvasSize.height}) 픽셀 텍스처
              </canvas>

              {/* Non-Destructive High-Res Smart Image Layers Overlay */}
              {visibleSmartLayers.length > 0 && (
                <div
                  aria-label="비파괴 원본 이미지 레이어"
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                >
                  {viewMode === "net"
                    ? (() => {
                        const slot = netSlots.find((s) => s.path === selectedPath);
                        if (!slot) return null;
                        const slotW = netFaceSize.width * zoom;
                        const slotH = netFaceSize.height * zoom;
                        return (
                          <div
                            className="absolute overflow-hidden"
                            style={{
                              left: `${slot.col * slotW}px`,
                              top: `${slot.row * slotH}px`,
                              width: `${slotW}px`,
                              height: `${slotH}px`,
                            }}
                          >
                            {visibleSmartLayers.map((layer) => (
                              <SmartLayerCanvas
                                key={layer.id}
                                sourceUrl={layer.sourceUrl!}
                                crop={layer.transform!.crop}
                                smooth={layer.transform!.smooth}
                                naturalWidth={layer.naturalWidth || 16}
                                naturalHeight={layer.naturalHeight || 16}
                                areaW={slotW}
                                areaH={slotH}
                                offsetX={layer.transform!.offsetX}
                                offsetY={layer.transform!.offsetY}
                                scale={layer.transform!.scale}
                                rotation={layer.transform!.rotation}
                                flipX={layer.transform!.flipX}
                                flipY={layer.transform!.flipY}
                                opacity={layer.opacity}
                                showFullUncropped={Boolean(
                                  cropTargetMeta?.isSmartCrop &&
                                    layer.id === activeLayerId
                                )}
                              />
                            ))}
                          </div>
                        );
                      })()
                    : visibleSmartLayers.map((layer) => (
                        <SmartLayerCanvas
                          key={layer.id}
                          sourceUrl={layer.sourceUrl!}
                          crop={layer.transform!.crop}
                          smooth={layer.transform!.smooth}
                          naturalWidth={layer.naturalWidth || 16}
                          naturalHeight={layer.naturalHeight || 16}
                          areaW={displayWidth}
                          areaH={displayHeight}
                          offsetX={layer.transform!.offsetX}
                          offsetY={layer.transform!.offsetY}
                          scale={layer.transform!.scale}
                          rotation={layer.transform!.rotation}
                          flipX={layer.transform!.flipX}
                          flipY={layer.transform!.flipY}
                          opacity={layer.opacity}
                          showFullUncropped={Boolean(
                            cropTargetMeta?.isSmartCrop &&
                              layer.id === activeLayerId
                          )}
                        />
                      ))}
                </div>
              )}

              {/* Crisp 1px Pixel Grid Overlay */}
              {showGrid && zoom >= 5 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage: `
                      linear-gradient(to right, rgba(255, 255, 255, 0.11) 1px, transparent 1px),
                      linear-gradient(to bottom, rgba(255, 255, 255, 0.11) 1px, transparent 1px)
                    `,
                    backgroundSize: `${zoom}px ${zoom}px`,
                  }}
                />
              )}

              {/* Unfolded Cube Net Masks & Face Labels */}
              {viewMode === "net" && netSlots.length > 0 && (
                <>
                  {EMPTY_NET_CORNERS.map((corner) => (
                    <div
                      key={`${corner.col}-${corner.row}`}
                      aria-hidden="true"
                      className="pointer-events-none absolute bg-[#0f1115]"
                      style={{
                        left: `${corner.col * netFaceSize.width * zoom}px`,
                        top: `${corner.row * netFaceSize.height * zoom}px`,
                        width: `${netFaceSize.width * zoom}px`,
                        height: `${netFaceSize.height * zoom}px`,
                      }}
                    />
                  ))}

                  {netSlots.map((slot) => {
                    const isPrimaryFace = slot.path === selectedPath;
                    return (
                      <div
                        key={slot.key}
                        aria-hidden="true"
                        className={`pointer-events-none absolute border ${
                          isPrimaryFace
                            ? "border-[#22c55e]"
                            : "border-slate-500/70"
                        }`}
                        style={{
                          left: `${slot.col * netFaceSize.width * zoom}px`,
                          top: `${slot.row * netFaceSize.height * zoom}px`,
                          width: `${netFaceSize.width * zoom}px`,
                          height: `${netFaceSize.height * zoom}px`,
                        }}
                      >
                        <span
                          className={`inline-block px-1 py-0.5 font-mono text-[9px] font-bold leading-none ${
                            isPrimaryFace
                              ? "bg-[#22c55e]/85 text-slate-950"
                              : "bg-black/65 text-slate-200"
                          }`}
                        >
                          {slot.label}
                        </span>
                      </div>
                    );
                  })}
                </>
              )}

              {/* Original Sheet Shape Silhouette (1px Non-Scaling Vector Outline) & UV Part Guide Overlay */}
              {showSheetGuide && sheetGuide && (
                <div
                  aria-label="원본 시트 형태 가이드"
                  className="pointer-events-none absolute inset-0"
                >
                  {viewMode === "net" ? (
                    (() => {
                      const activeSlot = netSlots.find(
                        (slot) => slot.path === selectedPath
                      );
                      if (!activeSlot || !sheetGuide.contourGuide) return null;
                      const guide = sheetGuide.contourGuide;
                      return (
                        <div
                          className="absolute overflow-hidden"
                          style={{
                            left: `${activeSlot.col * netFaceSize.width * zoom}px`,
                            top: `${activeSlot.row * netFaceSize.height * zoom}px`,
                            width: `${netFaceSize.width * zoom}px`,
                            height: `${netFaceSize.height * zoom}px`,
                          }}
                        >
                          {guide.maskUrl && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={guide.maskUrl}
                              alt=""
                              aria-hidden="true"
                              className="h-full w-full pixelated-canvas"
                            />
                          )}
                          {guide.outlinePath && (
                            <svg
                              viewBox={`0 0 ${guide.width} ${guide.height}`}
                              preserveAspectRatio="none"
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-0 h-full w-full"
                            >
                              <path
                                d={guide.outlinePath}
                                fill="none"
                                stroke="#38bdf8"
                                strokeWidth={1}
                                strokeOpacity={0.78}
                                vectorEffect="non-scaling-stroke"
                              />
                            </svg>
                          )}
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      {sheetGuide.contourGuide?.maskUrl && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={sheetGuide.contourGuide.maskUrl}
                          alt=""
                          aria-hidden="true"
                          className="h-full w-full pixelated-canvas"
                        />
                      )}
                      {sheetGuide.contourGuide?.outlinePath && (
                        <svg
                          viewBox={`0 0 ${sheetGuide.contourGuide.width} ${sheetGuide.contourGuide.height}`}
                          preserveAspectRatio="none"
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 h-full w-full"
                        >
                          <path
                            d={sheetGuide.contourGuide.outlinePath}
                            fill="none"
                            stroke="#38bdf8"
                            strokeWidth={1}
                            strokeOpacity={0.78}
                            vectorEffect="non-scaling-stroke"
                          />
                        </svg>
                      )}
                      {sheetGuide.uvRegions.map((region) => {
                        const pxW = region.w * displayWidth;
                        const pxH = region.h * displayHeight;
                        return (
                          <div
                            key={`${region.label}-${region.u}-${region.v}`}
                            style={{
                              left: `${region.u * 100}%`,
                              top: `${region.v * 100}%`,
                              width: `${region.w * 100}%`,
                              height: `${region.h * 100}%`,
                              borderColor: `${region.color}99`,
                            }}
                            className="absolute border border-dashed"
                          >
                            {pxW >= 32 && pxH >= 18 && (
                              <span
                                style={{ backgroundColor: region.color }}
                                className="inline-block px-1 py-0.5 font-mono text-[9px] font-bold leading-none text-slate-950 opacity-85"
                              >
                                {region.label}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              )}

              {/* Brush Footprint Hover Preview */}
              {(activeTool === "pen" || activeTool === "eraser") &&
                cursorPos &&
                !freeTransform &&
                !cropRect &&
                !floatingPaste &&
                (() => {
                  const size = Math.max(1, Math.round(brushSize));
                  const offset = Math.floor((size - 1) / 2);
                  return (
                    <div
                      data-testid="brush-cursor-preview"
                      aria-hidden="true"
                      className="pointer-events-none absolute border border-white/85 shadow-[0_0_0_1px_rgba(0,0,0,0.7)]"
                      style={{
                        left: `${(cursorPos.x - offset) * zoom}px`,
                        top: `${(cursorPos.y - offset) * zoom}px`,
                        width: `${Math.max(2, size * zoom)}px`,
                        height: `${Math.max(2, size * zoom)}px`,
                      }}
                    />
                  );
                })()}

              {/* Pixel Marquee Selection Box Overlay */}
              {selectionRect &&
                !freeTransform &&
                !cropRect &&
                !floatingPaste && (
                  <div
                    data-testid="pixel-selection-box"
                    aria-label="선택된 픽셀 영역"
                    className="pointer-events-none absolute z-20 border border-dashed border-white shadow-[0_0_0_1px_rgba(14,165,233,0.95)] bg-sky-400/10"
                    style={{
                      left: `${selectionRect.x * zoom}px`,
                      top: `${selectionRect.y * zoom}px`,
                      width: `${Math.max(2, selectionRect.width * zoom)}px`,
                      height: `${Math.max(2, selectionRect.height * zoom)}px`,
                    }}
                  >
                    {selectionRect.width * zoom >= 36 && (
                      <span className="pointer-events-none absolute -top-5 left-0 whitespace-nowrap border border-sky-400/70 bg-[#0f1115]/90 px-1 py-0.5 font-mono text-[9px] font-semibold text-sky-200">
                        {selectionRect.width}×{selectionRect.height}
                      </span>
                    )}
                  </div>
                )}

              {/* Floating Paste Preview Overlay (Draggable before Commit) */}
              {floatingPaste && (
                <div
                  data-testid="floating-paste-box"
                  role="region"
                  aria-label="붙여넣기 픽셀 위치 조정"
                  onPointerDown={startPasteDrag}
                  onPointerMove={handlePasteDragMove}
                  onPointerUp={endPasteDrag}
                  onPointerCancel={endPasteDrag}
                  onDoubleClick={() => onCommitPaste?.(false)}
                  title="드래그해 위치를 맞추고 Enter 또는 '여기에 붙이기 확정'을 누르세요 (더블클릭으로 즉시 적용)"
                  style={{
                    left: `${floatingPaste.x * zoom}px`,
                    top: `${floatingPaste.y * zoom}px`,
                    width: `${Math.max(2, floatingPaste.width * zoom)}px`,
                    height: `${Math.max(2, floatingPaste.height * zoom)}px`,
                    touchAction: "none",
                  }}
                  className="pointer-events-auto absolute z-30 cursor-move border-2 border-dashed border-[#22c55e] bg-[#22c55e]/10 shadow-[0_0_0_1px_rgba(0,0,0,0.85)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={floatingPaste.previewUrl}
                    alt="붙여넣기 미리보기"
                    draggable={false}
                    className="pointer-events-none h-full w-full select-none pixelated-canvas color-critical"
                  />
                  <span className="pointer-events-none absolute -top-5 left-0 whitespace-nowrap border border-[#22c55e]/80 bg-[#0f1115]/95 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
                    붙여넣기 {floatingPaste.x},{floatingPaste.y} · {floatingPaste.width}×
                    {floatingPaste.height}
                  </span>
                </div>
              )}

              {isLoadingTexture && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/55 font-mono text-xs text-slate-200">
                  텍스처 로딩 중...
                </div>
              )}
            </div>

              {/* PPT-style Free Transform Handles Overlay (positioned outside stage overflow-hidden) */}
              {freeTransform && transformBox && (
                <div
                  aria-label="이미지 위치·크기·회전 핸들"
                  onPointerDown={(event) => startTransformDrag("move", event)}
                  onPointerMove={handleTransformDragMove}
                  onPointerUp={endTransformDrag}
                  onPointerCancel={endTransformDrag}
                  style={{
                    left: `${
                      transformBox.left +
                      transformBox.width / 2 +
                      (freeTransform.offsetX / 100) * transformBox.width
                    }px`,
                    top: `${
                      transformBox.top +
                      transformBox.height / 2 +
                      (freeTransform.offsetY / 100) * transformBox.height
                    }px`,
                    width: `${Math.max(16, transformBox.width * freeTransform.scale)}px`,
                    height: `${Math.max(16, transformBox.height * freeTransform.scale)}px`,
                    transform: `translate(-50%, -50%) rotate(${freeTransform.rotation}deg)`,
                    touchAction: "none",
                  }}
                  className="absolute z-20 cursor-move border border-dashed border-[#22c55e]/90 bg-[#22c55e]/5 select-none"
                >
                  {/* Top Rotation Stem + Handle */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-7 left-1/2 h-7 w-0.5 -translate-x-1/2 bg-[#22c55e]"
                  />
                  <button
                    type="button"
                    aria-label="회전 핸들 (드래그하여 회전, Shift로 15도 스냅)"
                    title="드래그하여 회전 (Shift: 15° 스냅)"
                    onPointerDown={(event) => startTransformDrag("rotate", event)}
                    onPointerMove={handleTransformDragMove}
                    onPointerUp={endTransformDrag}
                    onPointerCancel={endTransformDrag}
                    className="absolute -top-9 left-1/2 flex h-5 w-5 -translate-x-1/2 cursor-grab items-center justify-center rounded-full border-2 border-[#0f1115] bg-[#22c55e] text-slate-950 shadow active:cursor-grabbing"
                  >
                    <RotateCw className="h-3 w-3" aria-hidden="true" />
                  </button>

                  {/* 4 Corner Scale Handles + 4 Edge Handles */}
                  {(
                    [
                      { pos: "-top-1.5 -left-1.5 cursor-nwse-resize", label: "좌상단 크기 핸들" },
                      { pos: "-top-1.5 -right-1.5 cursor-nesw-resize", label: "우상단 크기 핸들" },
                      { pos: "-bottom-1.5 -left-1.5 cursor-nesw-resize", label: "좌하단 크기 핸들" },
                      { pos: "-bottom-1.5 -right-1.5 cursor-nwse-resize", label: "우하단 크기 핸들" },
                      { pos: "-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize", label: "상단 크기 핸들" },
                      { pos: "-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize", label: "하단 크기 핸들" },
                      { pos: "top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize", label: "좌측 크기 핸들" },
                      { pos: "top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize", label: "우측 크기 핸들" },
                    ] as const
                  ).map((handle) => (
                    <span
                      key={handle.label}
                      role="slider"
                      aria-label={handle.label}
                      aria-valuemin={10}
                      aria-valuemax={400}
                      aria-valuenow={Math.round(freeTransform.scale * 100)}
                      tabIndex={-1}
                      onPointerDown={(event) => startTransformDrag("scale", event)}
                      onPointerMove={handleTransformDragMove}
                      onPointerUp={endTransformDrag}
                      onPointerCancel={endTransformDrag}
                      className={`absolute h-3 w-3 border border-[#0f1115] bg-white shadow ${handle.pos}`}
                    />
                  ))}
                </div>
              )}

              {/* Interactive Rectangular Crop Overlay */}
              {cropRect && cropTargetMeta && (
                <div
                  aria-label="사진 자르기 영역"
                  style={{
                    left: `${cropTargetMeta.offsetX}px`,
                    top: `${cropTargetMeta.offsetY}px`,
                    width: `${cropTargetMeta.areaPxW}px`,
                    height: `${cropTargetMeta.areaPxH}px`,
                  }}
                  className="pointer-events-none absolute z-20"
                >
                  {/* Dimmed areas outside crop rectangle */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 bg-black/60"
                    style={{ height: `${cropRect.y * cropTargetMeta.scaleY}px` }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 bg-black/60"
                    style={{
                      top: `${
                        (cropRect.y + cropRect.height) * cropTargetMeta.scaleY
                      }px`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute left-0 bg-black/60"
                    style={{
                      top: `${cropRect.y * cropTargetMeta.scaleY}px`,
                      height: `${cropRect.height * cropTargetMeta.scaleY}px`,
                      width: `${cropRect.x * cropTargetMeta.scaleX}px`,
                    }}
                  />
                  <div
                    aria-hidden="true"
                    className="absolute right-0 bg-black/60"
                    style={{
                      top: `${cropRect.y * cropTargetMeta.scaleY}px`,
                      height: `${cropRect.height * cropTargetMeta.scaleY}px`,
                      left: `${
                        (cropRect.x + cropRect.width) * cropTargetMeta.scaleX
                      }px`,
                    }}
                  />

                  {/* Interactive Crop Box + 8 Handles */}
                  <div
                    onPointerDown={(event) => startCropDrag("move", event)}
                    onPointerMove={handleCropDragMove}
                    onPointerUp={endCropDrag}
                    onPointerCancel={endCropDrag}
                    style={{
                      left: `${cropRect.x * cropTargetMeta.scaleX}px`,
                      top: `${cropRect.y * cropTargetMeta.scaleY}px`,
                      width: `${Math.max(4, cropRect.width * cropTargetMeta.scaleX)}px`,
                      height: `${Math.max(4, cropRect.height * cropTargetMeta.scaleY)}px`,
                      touchAction: "none",
                    }}
                    className="pointer-events-auto absolute cursor-move border border-[#38bdf8]/90 select-none"
                  >
                    {/* Rule-of-thirds guides */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-sky-300/35"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-sky-300/35"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-sky-300/35"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-sky-300/35"
                    />

                    {(
                      [
                        { id: "nw", pos: "-top-1.5 -left-1.5 cursor-nwse-resize", label: "좌상단 자르기 핸들" },
                        { id: "ne", pos: "-top-1.5 -right-1.5 cursor-nesw-resize", label: "우상단 자르기 핸들" },
                        { id: "sw", pos: "-bottom-1.5 -left-1.5 cursor-nesw-resize", label: "좌하단 자르기 핸들" },
                        { id: "se", pos: "-bottom-1.5 -right-1.5 cursor-nwse-resize", label: "우하단 자르기 핸들" },
                        { id: "n", pos: "-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize", label: "상단 자르기 핸들" },
                        { id: "s", pos: "-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize", label: "하단 자르기 핸들" },
                        { id: "w", pos: "top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize", label: "좌측 자르기 핸들" },
                        { id: "e", pos: "top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize", label: "우측 자르기 핸들" },
                      ] as const
                    ).map((h) => (
                      <span
                        key={h.id}
                        aria-label={h.label}
                        onPointerDown={(event) => startCropDrag(h.id, event)}
                        onPointerMove={handleCropDragMove}
                        onPointerUp={endCropDrag}
                        onPointerCancel={endCropDrag}
                        className={`absolute h-3 w-3 border border-[#0f1115] bg-[#38bdf8] shadow ${h.pos}`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <p className="font-mono text-[11px] text-slate-400 text-center max-lg:hidden">
              단축키: <kbd className="text-slate-200">B</kbd> 펜 ·{" "}
              <kbd className="text-slate-200">E</kbd> 지우개 ·{" "}
              <kbd className="text-slate-200">G</kbd> 채우기 ·{" "}
              <kbd className="text-slate-200">I</kbd> 스포이드 ·{" "}
              <kbd className="text-slate-200">M</kbd> 선택 ·{" "}
              <kbd className="text-slate-200">Ctrl+C/V</kbd> 복사·붙여넣기 ·{" "}
              <kbd className="text-slate-200">Ctrl+Z</kbd> 실행 취소
              <span className="mx-2 text-slate-600">|</span>
              <kbd className="text-slate-200">휠</kbd> 확대/축소 ·{" "}
              <kbd className="text-slate-200">Shift+휠</kbd> 좌우 스크롤 ·{" "}
              <kbd className="text-slate-200">Ctrl+휠</kbd> 상하 스크롤
            </p>
          </div>
        ) : (
          <div className="mc-panel m-auto flex max-w-sm flex-col items-center gap-3 p-8 text-center">
            <ImageIcon className="h-10 w-10 text-slate-400" aria-hidden="true" />
            <h2 className="text-sm font-bold text-slate-100">
              편집할 텍스처를 선택하세요
            </h2>
            <p className="text-xs leading-relaxed text-slate-400">
              왼쪽 파일 트리에서 <span className="font-mono text-emerald-400">.png</span>{" "}
              텍스처를 클릭하면 중앙 픽셀 캔버스에 표시됩니다.
            </p>
          </div>
        )}
      </div>

      {/* Main-Canvas PPT Transform Slider Bar */}
      {freeTransform && onFreeTransformChange && (
        <section
          aria-label="메인 캔버스 이미지 위치 · 크기 · 회전 조정"
          className="shrink-0 border-t-2 border-[#22c55e]/60 bg-[#14171d] px-4 py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
              <Move className="h-3.5 w-3.5" aria-hidden="true" />
              <span>위치 · 크기 · 회전 (PPT 자유 변형)</span>
              <span className="hidden xl:inline font-normal text-[11px] text-slate-400">
                · 캔버스 핸들 드래그 / Enter 적용 / Esc 취소
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-200 select-none">
                <input
                  type="checkbox"
                  checked={freeTransform.smooth}
                  onChange={(event) =>
                    onFreeTransformChange({
                      ...freeTransform,
                      smooth: event.target.checked,
                    })
                  }
                  className="h-3.5 w-3.5 accent-[#22c55e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
                />
                <span>부드럽게</span>
              </label>

              <button
                type="button"
                onClick={() =>
                  onFreeTransformChange({
                    ...freeTransform,
                    ...DEFAULT_IMAGE_ADJUSTMENTS,
                    brightness: freeTransform.brightness,
                    contrast: freeTransform.contrast,
                    saturation: freeTransform.saturation,
                    hue: freeTransform.hue,
                  })
                }
                className="mc-button flex items-center gap-1 bg-[#222730] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#2c3340]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>중앙 맞춤</span>
              </button>

              <button
                type="button"
                onClick={onCancelFreeTransform}
                className="mc-button flex items-center gap-1 bg-[#222730] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#2c3340]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                <span>취소</span>
              </button>

              <button
                type="button"
                autoFocus
                onClick={onApplyFreeTransform}
                className="mc-button flex items-center gap-1 border-[#22c55e] bg-[#16a34a] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#22c55e]"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>적용</span>
              </button>

              {activeSmartLayer && onRasterizeActiveLayer && (
                <button
                  type="button"
                  onClick={onRasterizeActiveLayer}
                  title={`현재 캔버스 크기(${canvasSize.width}×${canvasSize.height})의 도트 픽셀로 병합합니다`}
                  className="mc-button flex items-center gap-1 border-amber-400/60 bg-amber-500/20 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30"
                >
                  <span>픽셀화 적용</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="main-ft-scale" className="font-semibold text-slate-300">
                  크기
                </label>
                <span className="font-mono text-slate-200">
                  {Math.round(freeTransform.scale * 100)}%
                </span>
              </div>
              <input
                id="main-ft-scale"
                type="range"
                min={10}
                max={400}
                value={Math.round(freeTransform.scale * 100)}
                aria-valuetext={`${Math.round(freeTransform.scale * 100)}%`}
                onChange={(event) =>
                  onFreeTransformChange({
                    ...freeTransform,
                    scale: Number(event.target.value) / 100,
                  })
                }
                className="h-2 w-full cursor-pointer accent-[#22c55e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="main-ft-x" className="font-semibold text-slate-300">
                  가로 위치
                </label>
                <span className="font-mono text-slate-200">
                  {freeTransform.offsetX > 0
                    ? `+${freeTransform.offsetX}`
                    : freeTransform.offsetX}
                  %
                </span>
              </div>
              <input
                id="main-ft-x"
                type="range"
                min={-100}
                max={100}
                value={freeTransform.offsetX}
                aria-valuetext={`${freeTransform.offsetX}%`}
                onChange={(event) =>
                  onFreeTransformChange({
                    ...freeTransform,
                    offsetX: Number(event.target.value),
                  })
                }
                className="h-2 w-full cursor-pointer accent-[#22c55e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="main-ft-y" className="font-semibold text-slate-300">
                  세로 위치
                </label>
                <span className="font-mono text-slate-200">
                  {freeTransform.offsetY > 0
                    ? `+${freeTransform.offsetY}`
                    : freeTransform.offsetY}
                  %
                </span>
              </div>
              <input
                id="main-ft-y"
                type="range"
                min={-100}
                max={100}
                value={freeTransform.offsetY}
                aria-valuetext={`${freeTransform.offsetY}%`}
                onChange={(event) =>
                  onFreeTransformChange({
                    ...freeTransform,
                    offsetY: Number(event.target.value),
                  })
                }
                className="h-2 w-full cursor-pointer accent-[#22c55e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="main-ft-rot" className="font-semibold text-slate-300">
                  회전
                </label>
                <span className="font-mono text-slate-200">
                  {freeTransform.rotation > 0
                    ? `+${freeTransform.rotation}`
                    : freeTransform.rotation}
                  °
                </span>
              </div>
              <input
                id="main-ft-rot"
                type="range"
                min={-180}
                max={180}
                value={freeTransform.rotation}
                aria-valuetext={`${freeTransform.rotation}°`}
                onChange={(event) =>
                  onFreeTransformChange({
                    ...freeTransform,
                    rotation: Number(event.target.value),
                  })
                }
                className="h-2 w-full cursor-pointer accent-[#22c55e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
              />
            </div>
          </div>
        </section>
      )}

      {/* Main-Canvas Crop Action Bar */}
      {cropRect && cropTargetMeta && (
        <section
          aria-label="메인 캔버스 사진 자르기 도구"
          className="shrink-0 border-t-2 border-[#38bdf8]/60 bg-[#14171d] px-4 py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-bold text-sky-300">
                <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                <span>사진 자르기</span>
              </span>
              <span className="border border-[#333a45] bg-[#0f1115] px-2 py-0.5 font-mono text-[11px] text-slate-200">
                X:{cropRect.x} · Y:{cropRect.y} · {cropRect.width}×{cropRect.height}px
              </span>
              <div
                role="group"
                aria-label="자르기 비율 프리셋"
                className="flex items-center border border-[#333a45] bg-[#181b21]"
              >
                {(
                  [
                    { id: "free", label: "자유" },
                    { id: "1:1", label: "1:1" },
                    { id: "2:1", label: "2:1" },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={cropAspect === preset.id}
                    onClick={() => applyAspectPreset(preset.id)}
                    className={`px-2 py-0.5 text-[11px] font-medium ${
                      cropAspect === preset.id
                        ? "bg-[#38bdf8]/20 text-sky-200"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCropAspect("free");
                  onCropRectChange?.({
                    x: 0,
                    y: 0,
                    width: cropTargetMeta.maxW,
                    height: cropTargetMeta.maxH,
                  });
                }}
                className="mc-button bg-[#222730] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#2c3340]"
              >
                전체 선택
              </button>
              {!cropTargetMeta.isSmartCrop && (
                <button
                  type="button"
                  onClick={() => onApplyCrop?.("mask")}
                  title="캔버스 크기(시트 비율)는 유지하고 선택 영역 바깥만 투명으로 지웁니다"
                  className="mc-button bg-[#222730] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#2c3340]"
                >
                  영역 외 지우기
                </button>
              )}
              <button
                type="button"
                onClick={onCancelCrop}
                className="mc-button flex items-center gap-1 bg-[#222730] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#2c3340]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                <span>취소</span>
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => onApplyCrop?.("trim")}
                title={
                  cropTargetMeta.isSmartCrop
                    ? "원본 이미지 데이터를 유지한 채 표시 영역만 비파괴로 자릅니다"
                    : "선택한 사각형 크기 그대로 이미지를 자릅니다"
                }
                className="mc-button flex items-center gap-1 border-[#22c55e] bg-[#16a34a] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#22c55e]"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>{cropTargetMeta.isSmartCrop ? "비파괴 자르기" : "자르기 적용"}</span>
              </button>
            </div>
          </div>
        </section>
      )}
      {/* Main-Canvas Floating Paste Action Bar */}
      {floatingPaste && (
        <section
          aria-label="붙여넣은 픽셀 배치 및 확정"
          className="shrink-0 border-t-2 border-[#22c55e]/70 bg-[#14171d] px-4 py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="flex items-center gap-1.5 font-bold text-emerald-300">
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                <span>픽셀 붙여넣기 배치</span>
              </span>
              <span className="border border-[#333a45] bg-[#0f1115] px-2 py-0.5 font-mono text-[11px] text-slate-200">
                X:{floatingPaste.x} · Y:{floatingPaste.y} · {floatingPaste.width}×
                {floatingPaste.height}px
              </span>
              <span className="text-[11px] text-slate-400">
                드래그 또는 방향키(←↑→↓, Shift+방향키)로 이동
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onCancelPaste}
                className="mc-button flex items-center gap-1 bg-[#222730] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#2c3340]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
                <span>취소 (Esc)</span>
              </button>
              <button
                type="button"
                onClick={() => onCommitPaste?.(true)}
                className="mc-button flex items-center gap-1 bg-[#222730] px-2.5 py-1 text-[11px] font-semibold text-sky-300 hover:bg-[#2c3340]"
              >
                <Layers className="h-3 w-3" aria-hidden="true" />
                <span>새 레이어로 확정</span>
              </button>
              <button
                type="button"
                onClick={() => onCommitPaste?.(false)}
                className="mc-button flex items-center gap-1 border-[#22c55e] bg-[#16a34a] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#22c55e]"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>여기에 붙이기 확정 (Enter)</span>
              </button>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

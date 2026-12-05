"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Box, Grid3X3, ImageIcon, Square, ZoomIn, ZoomOut } from "lucide-react";
import type { CanvasViewMode, EditorTool, NetFaceSlot } from "@/types/editor";

interface PixelCanvasAreaProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  selectedPath: string | null;
  selectedKoreanName?: string | null;
  viewMode: CanvasViewMode;
  canUseNet: boolean;
  netSlots: NetFaceSlot[];
  netFaceSize: { width: number; height: number };
  activeTool: EditorTool;
  zoom: number;
  showGrid: boolean;
  isLoadingTexture: boolean;
  canvasSize: { width: number; height: number };
  onViewModeChange: (mode: CanvasViewMode) => void;
  onZoomChange: (nextZoom: number) => void;
  onToggleGrid: () => void;
  onPointerDown: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: () => void;
  onPointerLeave: () => void;
}

const MIN_ZOOM = 2;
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
  zoom,
  showGrid,
  isLoadingTexture,
  canvasSize,
  onViewModeChange,
  onZoomChange,
  onToggleGrid,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerLeave,
}: PixelCanvasAreaProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const zoomRef = useRef(zoom);
  const onZoomChangeRef = useRef(onZoomChange);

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

  return (
    <main className="flex flex-1 min-w-0 flex-col bg-[#0f1115]">
      {/* Canvas Sub-Toolbar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[#333a45] bg-[#14171d] px-4 select-none">
        <div className="flex items-center gap-2 min-w-0">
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
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border px-2 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e] ${
              showGrid
                ? "border-[#22c55e] bg-[#22c55e]/15 text-emerald-300"
                : "border-[#333a45] bg-[#181b21] text-slate-300 hover:bg-[#222730]"
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>픽셀 격자</span>
          </button>

          <div className="flex items-center border border-[#333a45] bg-[#181b21]">
            <button
              type="button"
              onClick={() =>
                onZoomChange(
                  Math.max(MIN_ZOOM, Math.round((zoom / 1.25) * 10) / 10)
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
                  Math.min(MAX_ZOOM, Math.round(zoom * 1.25 * 10) / 10)
                )
              }
              aria-label="확대"
              className="p-1.5 text-slate-300 hover:bg-[#222730] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e]"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Central Pixel Viewport */}
      <div ref={viewportRef} className="relative flex flex-1 overflow-auto p-8">
        {selectedPath ? (
          <div className="m-auto flex flex-col items-center gap-3">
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
                  imageRendering: "pixelated",
                  touchAction: "none",
                  cursor:
                    activeTool === "picker" || activeTool === "fill"
                      ? "crosshair"
                      : "cell",
                }}
                className="block pixelated-canvas color-critical"
              >
                {selectedPath} ({canvasSize.width}×{canvasSize.height}) 픽셀 텍스처
              </canvas>

              {/* Crisp 1px Pixel Grid Overlay */}
              {showGrid && zoom >= 5 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage: `
                      linear-gradient(to right, rgba(255, 255, 255, 0.14) 1px, transparent 1px),
                      linear-gradient(to bottom, rgba(255, 255, 255, 0.14) 1px, transparent 1px)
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

              {isLoadingTexture && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/55 font-mono text-xs text-slate-200">
                  텍스처 로딩 중...
                </div>
              )}
            </div>

            <p className="font-mono text-[11px] text-slate-400 text-center">
              단축키: <kbd className="text-slate-200">B</kbd> 펜 ·{" "}
              <kbd className="text-slate-200">E</kbd> 지우개 ·{" "}
              <kbd className="text-slate-200">G</kbd> 채우기 ·{" "}
              <kbd className="text-slate-200">I</kbd> 스포이드 ·{" "}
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
    </main>
  );
}

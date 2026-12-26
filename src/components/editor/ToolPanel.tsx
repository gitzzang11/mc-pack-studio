"use client";

import { memo, useMemo, useRef } from "react";
import type JSZip from "jszip";
import {
  ClipboardPaste,
  Copy,
  Crop,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  Move,
  PaintBucket,
  Pencil,
  Pipette,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  SquareDashedMousePointer,
  Trash2,
} from "lucide-react";
import { ColorWheelPicker } from "@/components/editor/ColorWheelPicker";
import { LayerPanel } from "@/components/editor/LayerPanel";
import { LivePreviewPanel } from "@/components/editor/LivePreviewPanel";
import { generateSimilarColors, MINECRAFT_PALETTE } from "@/lib/pixel-utils";
import type {
  CanvasTransformMode,
  CropRect,
  EditorTool,
  ImageImportMode,
  LayerMeta,
  PixelClipboardMeta,
} from "@/types/editor";

interface ToolPanelProps {
  isDrawerOpen: boolean;
  activeTool: EditorTool;
  brushSize: number;
  maxBrushSize: number;
  activeColor: string;
  recentColors: string[];
  livePreviewUrl: string | null;
  selectedPath: string | null;
  canvasSize: { width: number; height: number };
  zipInstance: JSZip | null;
  vanillaZipInstance?: JSZip | null;
  modifiedTextures: Map<string, Blob>;
  isSelectedModified: boolean;
  isFreeTransformActive: boolean;
  isCropActive: boolean;
  selectionRect: CropRect | null;
  clipboardInfo: PixelClipboardMeta | null;
  layers: LayerMeta[];
  activeLayerId: string | null;
  onSelectTool: (tool: EditorTool) => void;
  onSelectBrushSize: (size: number) => void;
  onPreviewColor: (hex: string) => void;
  onSelectColor: (hex: string) => void;
  onSelectTexturePath?: (path: string) => void;
  onTransformCanvas: (mode: CanvasTransformMode) => void;
  onImportImage: (file: File, mode: ImageImportMode) => void;
  onOpenImageAdjust: () => void;
  onToggleFreeTransform: () => void;
  onToggleCrop: () => void;
  onSelectAllPixels: () => void;
  onClearSelection: () => void;
  onCopySelection: () => void;
  onCutSelection: () => void;
  onPastePixels: () => void;
  onDeleteSelectionPixels: () => void;
  onSelectLayer: (id: string) => void;
  onAddLayer: () => void;
  onDeleteLayer: (id: string) => void;
  onToggleLayerVisibility: (id: string) => void;
  onMoveLayer: (id: string, direction: "up" | "down") => void;
  onReorderLayer: (fromId: string, toId: string) => void;
  onPreviewLayerOpacity: (id: string, opacity: number) => void;
  onCommitLayerOpacity: () => void;
  onRasterizeLayer: (id: string) => void;
  onMergeLayerDown: (id: string) => void;
  onResetTexture: () => void;
}

const BRUSH_SIZES = [1, 2, 4, 8] as const;

const TOOLS: {
  id: EditorTool;
  label: string;
  shortcut: string;
  description: string;
  icon: typeof Pencil;
}[] = [
  {
    id: "pen",
    label: "펜",
    shortcut: "B",
    description: "1픽셀 단위 칠하기",
    icon: Pencil,
  },
  {
    id: "eraser",
    label: "지우개",
    shortcut: "E",
    description: "투명(Alpha 0)으로 지우기",
    icon: Eraser,
  },
  {
    id: "fill",
    label: "채우기",
    shortcut: "G",
    description: "인접한 동일 색상 채우기",
    icon: PaintBucket,
  },
  {
    id: "picker",
    label: "스포이드",
    shortcut: "I",
    description: "캔버스 색상 추출하기",
    icon: Pipette,
  },
  {
    id: "select",
    label: "영역 선택 (복사·붙여넣기)",
    shortcut: "M",
    description: "드래그로 픽셀 영역을 선택해 복사(Ctrl+C) · 붙여넣기(Ctrl+V)",
    icon: SquareDashedMousePointer,
  },
  {
    id: "transform",
    label: "변형·보정",
    shortcut: "V",
    description: "반전 · 회전 · 위치·크기 조정 · 색감 보정",
    icon: Move,
  },
  {
    id: "crop",
    label: "자르기",
    shortcut: "C",
    description: "사각형 영역으로 사진/텍스처 자르기",
    icon: Crop,
  },
  {
    id: "image_import",
    label: "🖼️ 사진 픽셀화",
    shortcut: "도트",
    description: "외부 사진(JPG, PNG)을 현재 캔버스 크기에 맞춰 도트로 픽셀화",
    icon: ImagePlus,
  },
  {
    id: "image_add",
    label: "📷 사진 추가",
    shortcut: "겹침",
    description:
      "기존 텍스처를 그대로 두고 위에 사진을 비파괴 원본 레이어로 추가",
    icon: ImagePlus,
  },
];

const TOOL_OPTION_TITLES: Record<EditorTool, string> = {
  pen: "펜 도구 옵션 (B)",
  eraser: "지우개 도구 옵션 (E)",
  fill: "채우기 도구 옵션 (G)",
  picker: "스포이드 도구 옵션 (I)",
  select: "영역 선택 · 복사 · 붙여넣기 (M)",
  transform: "변형 · 보정 도구 옵션 (V)",
  crop: "자르기 도구 옵션 (C)",
  image_import: "사진 픽셀화 옵션",
  image_add: "비파괴 사진 레이어 옵션",
};

export const ToolPanel = memo(function ToolPanel({
  isDrawerOpen,
  activeTool,
  brushSize,
  maxBrushSize,
  activeColor,
  recentColors,
  livePreviewUrl,
  selectedPath,
  canvasSize,
  zipInstance,
  vanillaZipInstance = null,
  modifiedTextures,
  isSelectedModified,
  isFreeTransformActive,
  isCropActive,
  selectionRect,
  clipboardInfo,
  layers,
  activeLayerId,
  onSelectTool,
  onSelectBrushSize,
  onPreviewColor,
  onSelectColor,
  onSelectTexturePath,
  onTransformCanvas,
  onImportImage,
  onOpenImageAdjust,
  onToggleFreeTransform,
  onToggleCrop,
  onSelectAllPixels,
  onClearSelection,
  onCopySelection,
  onCutSelection,
  onPastePixels,
  onDeleteSelectionPixels,
  onSelectLayer,
  onAddLayer,
  onDeleteLayer,
  onToggleLayerVisibility,
  onMoveLayer,
  onReorderLayer,
  onPreviewLayerOpacity,
  onCommitLayerOpacity,
  onRasterizeLayer,
  onMergeLayerDown,
  onResetTexture,
}: ToolPanelProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const pendingImportModeRef = useRef<ImageImportMode>("pixelated");
  const similarColors = useMemo(
    () => generateSimilarColors(activeColor, 8),
    [activeColor]
  );
  const activeLayer = useMemo(
    () => layers.find((layer) => layer.id === activeLayerId) ?? null,
    [activeLayerId, layers]
  );

  const showSizeControls = activeTool === "pen" || activeTool === "eraser";
  const showColorControls =
    activeTool === "pen" || activeTool === "fill" || activeTool === "picker";
  const showPaletteSwatches = activeTool === "pen" || activeTool === "fill";
  const showTransformControls =
    activeTool === "transform" ||
    activeTool === "image_import" ||
    activeTool === "image_add";

  const quickBrushPresets = useMemo(() => {
    if (maxBrushSize >= 512) return [1, 16, 64, 128] as const;
    if (maxBrushSize >= 256) return [1, 8, 32, 64] as const;
    if (maxBrushSize >= 64) return [1, 4, 16, 32] as const;
    return BRUSH_SIZES;
  }, [maxBrushSize]);

  return (
    <aside
      aria-label="실시간 미리보기 및 픽셀 에디팅 도구"
      className={`flex w-72 shrink-0 flex-col gap-3.5 overflow-y-auto border-l-2 border-[#333a45] bg-[#181b21] p-3.5 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-50 ${
        isDrawerOpen ? "" : "max-lg:hidden"
      }`}
    >
      {/* Live 3D Block, Equipped, Entity & Tile Preview */}
      <LivePreviewPanel
        previewUrl={livePreviewUrl}
        selectedPath={selectedPath}
        canvasSize={canvasSize}
        zipInstance={zipInstance}
        vanillaZipInstance={vanillaZipInstance}
        modifiedTextures={modifiedTextures}
        onSelectTexturePath={onSelectTexturePath}
      />

      {/* Tools Section */}
      <section aria-labelledby="tools-heading">
        <h2
          id="tools-heading"
          className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400"
        >
          에디터 도구
        </h2>
        <div className="grid grid-cols-2 gap-1.5">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isSelected = activeTool === tool.id;
            const isImageImport =
              tool.id === "image_import" || tool.id === "image_add";
            const importMode: ImageImportMode =
              tool.id === "image_add" ? "hd" : "pixelated";
            return (
              <button
                key={tool.id}
                type="button"
                disabled={isImageImport && !selectedPath}
                title={tool.description}
                aria-pressed={isSelected}
                onClick={() => {
                  onSelectTool(tool.id);
                  if (isImageImport) {
                    pendingImportModeRef.current = importMode;
                    imageInputRef.current?.click();
                  }
                }}
                className={`mc-button flex items-center justify-between px-2 py-2 text-left transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e] ${
                  tool.id === "select" ? "col-span-2 " : ""
                }${
                  isSelected
                    ? "border-[#22c55e] bg-[#22c55e]/15 text-emerald-200"
                    : "bg-[#222730] text-slate-200 hover:bg-[#2c3340]"
                }`}
              >
                <span className="flex items-center gap-1 min-w-0">
                  {!isImageImport && (
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? "text-emerald-400" : "text-slate-300"
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span
                    className={`whitespace-nowrap font-semibold ${
                      isImageImport ? "text-[11px]" : "text-xs"
                    }`}
                  >
                    {tool.label}
                  </span>
                </span>
                <kbd className="shrink-0 border border-[#333a45] bg-[#0f1115] px-1 py-0.5 font-mono text-[10px] text-slate-300">
                  {tool.shortcut}
                </kbd>
              </button>
            );
          })}
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="불러올 외부 사진 선택"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) {
              onImportImage(file, pendingImportModeRef.current);
            }
          }}
        />
      </section>

      {/* Photoshop-style Contextual Options for Active Tool */}
      <section
        aria-label="선택된 도구 옵션"
        className="border-t border-[#333a45] pt-3"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            {TOOL_OPTION_TITLES[activeTool]}
          </h2>
          {isSelectedModified && activeTool !== "pen" && activeTool !== "fill" && (
            <button
              type="button"
              onClick={onResetTexture}
              className="flex items-center gap-1 text-[11px] text-amber-300 hover:text-amber-200"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>원본 복원</span>
            </button>
          )}
        </div>

        {/* Pen / Eraser: Flexible Brush Size (Slider + Exact Numeric Input + Resolution Presets) */}
        {showSizeControls && (
          <div className="mb-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="brush-size-input"
                className="text-[11px] font-semibold text-slate-300"
              >
                {activeTool === "eraser" ? "지우개 크기" : "브러시 크기"}
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="brush-size-input"
                  type="number"
                  min={1}
                  max={maxBrushSize}
                  value={brushSize}
                  aria-label={
                    activeTool === "eraser"
                      ? "지우개 픽셀 크기 입력"
                      : "브러시 픽셀 크기 입력"
                  }
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    if (Number.isFinite(parsed)) {
                      onSelectBrushSize(
                        Math.max(1, Math.min(maxBrushSize, parsed))
                      );
                    }
                  }}
                  className="w-16 border border-[#333a45] bg-[#0f1115] px-1.5 py-0.5 text-right font-mono text-xs text-emerald-300 focus:border-[#22c55e] focus:outline-none"
                />
                <span className="font-mono text-[11px] text-slate-400">px</span>
              </div>
            </div>

            <input
              id="brush-size-slider"
              type="range"
              min={1}
              max={maxBrushSize}
              value={Math.min(maxBrushSize, brushSize)}
              aria-label={
                activeTool === "eraser" ? "지우개 크기 슬라이더" : "브러시 크기 슬라이더"
              }
              onChange={(event) =>
                onSelectBrushSize(
                  Math.max(1, Math.min(maxBrushSize, Number(event.target.value)))
                )
              }
              title={`1px ~ ${maxBrushSize}px 자유 조절 (단축키 [ / ])`}
              className="h-1.5 w-full cursor-pointer accent-[#22c55e]"
            />

            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label={
                  activeTool === "eraser" ? "지우개 빠른 프리셋" : "브러시 빠른 프리셋"
                }
                className="grid flex-1 grid-cols-4 gap-1"
              >
                {quickBrushPresets.map((size) => {
                  const isSelected = brushSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onSelectBrushSize(size)}
                      title={`${size}×${size}px`}
                      className={`border px-1.5 py-1 font-mono text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#22c55e] ${
                        isSelected
                          ? "border-[#22c55e] bg-[#22c55e]/15 text-emerald-200"
                          : "border-[#333a45] bg-[#222730] text-slate-300 hover:bg-[#2c3340]"
                      }`}
                    >
                      {size}px
                    </button>
                  );
                })}
              </div>
              <span className="shrink-0 font-mono text-[9px] text-slate-500">
                [ / ]
              </span>
            </div>
          </div>
        )}

        {/* Eraser Tool Info */}
        {activeTool === "eraser" && (
          <div className="border border-[#333a45] bg-[#14171d] px-2.5 py-2 text-[11px] leading-relaxed text-slate-300">
            클릭하거나 드래그한 픽셀을 완전 투명(Alpha 0)으로 지웁니다.
            {activeLayer?.kind === "smart-image" && (
              <p className="mt-1 text-sky-300">
                현재 선택된 레이어는 원본 이미지입니다. 픽셀 레이어에서 지우거나{" "}
                <button
                  type="button"
                  onClick={() => onRasterizeLayer(activeLayer.id)}
                  className="font-semibold underline hover:text-sky-200"
                >
                  픽셀화 적용
                </button>{" "}
                후 지울 수 있습니다.
              </p>
            )}
          </div>
        )}

        {/* Fill Tool Hint */}
        {activeTool === "fill" && (
          <p className="mb-2.5 border border-[#333a45] bg-[#14171d] px-2.5 py-1.5 text-[11px] text-slate-300">
            연결된 같은 색상 영역을 아래에서 선택한 색으로 한 번에 채웁니다.
          </p>
        )}

        {/* Select / Copy / Cut / Paste Controls */}
        {activeTool === "select" && (
          <div className="space-y-2">
            <div className="border border-[#333a45] bg-[#14171d] px-2.5 py-2 text-[11px] leading-relaxed text-slate-300">
              {selectionRect ? (
                <div className="flex items-center justify-between font-mono text-sky-300">
                  <span>
                    선택 영역: X:{selectionRect.x}, Y:{selectionRect.y}
                  </span>
                  <span className="font-bold">
                    {selectionRect.width}×{selectionRect.height} px
                  </span>
                </div>
              ) : (
                <span>
                  캔버스를 드래그해 픽셀 영역을 선택하세요. 미선택 상태로 복사를 누르면
                  전체 면을 복사합니다.
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!selectedPath}
                onClick={onSelectAllPixels}
                className="mc-button bg-[#222730] py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-[#2c3340] disabled:opacity-40"
              >
                전체 선택 (Ctrl+A)
              </button>
              <button
                type="button"
                disabled={!selectedPath || !selectionRect}
                onClick={onClearSelection}
                className="mc-button bg-[#222730] py-1.5 text-[11px] text-slate-200 hover:bg-[#2c3340] disabled:opacity-40"
              >
                선택 해제 (Esc)
              </button>
              <button
                type="button"
                disabled={!selectedPath}
                onClick={onCopySelection}
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-[#2c3340] disabled:opacity-40"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                <span>복사 (Ctrl+C)</span>
              </button>
              <button
                type="button"
                disabled={!selectedPath}
                onClick={onCutSelection}
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] font-semibold text-amber-300 hover:bg-[#2c3340] disabled:opacity-40"
              >
                <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                <span>잘라내기 (Ctrl+X)</span>
              </button>
              <button
                type="button"
                disabled={!selectedPath || !clipboardInfo}
                onClick={onPastePixels}
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-[#2c3340] disabled:opacity-40"
              >
                <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                <span>붙여넣기 (Ctrl+V)</span>
              </button>
              <button
                type="button"
                disabled={!selectedPath || !selectionRect}
                onClick={onDeleteSelectionPixels}
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] font-semibold text-red-300 hover:bg-[#2c3340] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>영역 지우기 (Del)</span>
              </button>
            </div>

            {clipboardInfo && (
              <div className="flex items-center gap-2.5 border border-[#22c55e]/40 bg-[#111419] p-2">
                <div className="h-10 w-10 shrink-0 overflow-hidden border border-[#333a45] alpha-checkerboard flex items-center justify-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={clipboardInfo.previewUrl}
                    alt="복사된 픽셀 클립보드 미리보기"
                    className="max-h-full max-w-full pixelated-canvas color-critical"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-mono text-[10px] font-bold text-emerald-300">
                    클립보드: {clipboardInfo.width}×{clipboardInfo.height} px
                  </p>
                  <p className="truncate text-[10px] text-slate-400">
                    원본: {clipboardInfo.sourceName}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Picker Tool Quick Actions */}
        {activeTool === "picker" && (
          <div className="mb-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onSelectTool("pen")}
              className="mc-button flex flex-1 items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-[#2c3340]"
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              <span>펜(B)으로 칠하기</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTool("fill")}
              className="mc-button flex flex-1 items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-[#2c3340]"
            >
              <PaintBucket className="h-3 w-3" aria-hidden="true" />
              <span>채우기(G)로 전환</span>
            </button>
          </div>
        )}

        {/* Transform / Image Tool Controls */}
        {showTransformControls && (
          <div className="space-y-2">
            {(activeTool === "image_import" || activeTool === "image_add") && (
              <button
                type="button"
                disabled={!selectedPath}
                onClick={() => {
                  pendingImportModeRef.current =
                    activeTool === "image_add" ? "hd" : "pixelated";
                  imageInputRef.current?.click();
                }}
                className="mc-button flex w-full items-center justify-center gap-1.5 bg-[#222730] py-1.5 text-[11px] font-semibold text-sky-300 hover:bg-[#2c3340] disabled:opacity-40"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {activeTool === "image_add"
                    ? "새 비파괴 사진 불러오기"
                    : "새 사진 도트로 불러오기"}
                </span>
              </button>
            )}

            {activeLayer?.kind === "smart-image" && (
              <button
                type="button"
                disabled={!selectedPath}
                onClick={() => onRasterizeLayer(activeLayer.id)}
                className="mc-button flex w-full items-center justify-center gap-1.5 border-[#22c55e] bg-[#22c55e]/20 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-[#22c55e]/30 disabled:opacity-40"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                <span>
                  픽셀화 적용 ({canvasSize.width}×{canvasSize.height} Rasterize)
                </span>
              </button>
            )}

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={!selectedPath}
                onClick={() => onTransformCanvas("flip-h")}
                title="좌우 반전"
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] text-slate-200 hover:bg-[#2c3340] disabled:opacity-40"
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>좌우</span>
              </button>
              <button
                type="button"
                disabled={!selectedPath}
                onClick={() => onTransformCanvas("flip-v")}
                title="상하 반전"
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] text-slate-200 hover:bg-[#2c3340] disabled:opacity-40"
              >
                <FlipVertical2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>상하</span>
              </button>
              <button
                type="button"
                disabled={!selectedPath}
                onClick={() => onTransformCanvas("rotate-cw")}
                title="90도 시계방향 회전"
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] text-slate-200 hover:bg-[#2c3340] disabled:opacity-40"
              >
                <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>90°</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!selectedPath}
                onClick={onOpenImageAdjust}
                title="밝기 · 대비 · 채도 · 색조(Hue) 보정"
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-[#2c3340] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
              >
                <SlidersHorizontal
                  className="h-3.5 w-3.5 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">색감 보정</span>
              </button>

              <button
                type="button"
                disabled={!selectedPath}
                aria-pressed={isFreeTransformActive}
                onClick={onToggleFreeTransform}
                title="메인 캔버스에서 PPT처럼 위치 · 크기 · 회전 조정"
                className={`mc-button flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e] ${
                  isFreeTransformActive
                    ? "border-[#22c55e] bg-[#22c55e]/20 text-emerald-200"
                    : "bg-[#222730] text-slate-200 hover:bg-[#2c3340]"
                }`}
              >
                <Move
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isFreeTransformActive ? "text-emerald-300" : "text-emerald-400"
                  }`}
                  aria-hidden="true"
                />
                <span className="whitespace-nowrap">위치·크기·회전</span>
              </button>
            </div>

            <button
              type="button"
              disabled={!selectedPath}
              aria-pressed={isCropActive}
              onClick={onToggleCrop}
              title="메인 캔버스에서 사각형 영역으로 사진 자르기 (자유 · 1:1 · 2:1)"
              className={`mc-button flex w-full items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38bdf8] ${
                isCropActive
                  ? "border-[#38bdf8] bg-[#38bdf8]/20 text-sky-200"
                  : "bg-[#222730] text-slate-200 hover:bg-[#2c3340]"
              }`}
            >
              <Crop
                className={`h-3.5 w-3.5 shrink-0 ${
                  isCropActive ? "text-sky-300" : "text-sky-400"
                }`}
                aria-hidden="true"
              />
              <span>사진 자르기 (영역 지정)</span>
            </button>
          </div>
        )}

        {/* Crop Tool Controls */}
        {activeTool === "crop" && (
          <div className="space-y-2">
            <p className="border border-[#333a45] bg-[#14171d] px-2.5 py-2 text-[11px] leading-relaxed text-slate-300">
              {activeLayer?.kind === "smart-image"
                ? "원본 이미지 레이어를 비파괴(원본 화질 유지) 영역으로 자릅니다. 캔버스 상단 바에서 비율(자유 · 1:1 · 2:1)과 적용을 눌러주세요."
                : "선택한 사각형 영역을 잘라내거나 밖의 픽셀을 지웁니다. 캔버스 핸들을 드래그해 영역을 조절하세요."}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={!selectedPath}
                aria-pressed={isCropActive}
                onClick={onToggleCrop}
                className={`mc-button flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold ${
                  isCropActive
                    ? "border-[#38bdf8] bg-[#38bdf8]/20 text-sky-200"
                    : "bg-[#222730] text-slate-200 hover:bg-[#2c3340]"
                }`}
              >
                <Crop className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
                <span>{isCropActive ? "자르기 활성됨" : "영역 다시 열기"}</span>
              </button>
              <button
                type="button"
                disabled={!selectedPath}
                onClick={() => {
                  onSelectTool("transform");
                  onToggleFreeTransform();
                }}
                className="mc-button flex items-center justify-center gap-1 bg-[#222730] py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-[#2c3340]"
              >
                <Move className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>위치·크기 조절</span>
              </button>
            </div>
          </div>
        )}

        {/* Color Wheel, Active Color & Similar Shades (Pen / Fill / Picker) */}
        {showColorControls && (
          <div>
            {activeTool !== "picker" && (
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300">
                  색상 원판 & 선택된 색상
                </span>
                {isSelectedModified && (
                  <button
                    type="button"
                    onClick={onResetTexture}
                    className="flex items-center gap-1 text-[10px] text-amber-300 hover:text-amber-200"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>원본 복원</span>
                  </button>
                )}
              </div>
            )}

            {activeTool !== "picker" && (
              <ColorWheelPicker
                color={activeColor}
                onPreviewColor={onPreviewColor}
                onCommitColor={onSelectColor}
              />
            )}

            <div className="mc-panel mt-2 flex items-center gap-3 p-2">
              <div
                className="h-8 w-8 shrink-0 border-2 border-[#4b5563] color-critical"
                style={{ backgroundColor: activeColor }}
                title={`현재 색상: ${activeColor.toUpperCase()}`}
              />

              <div className="min-w-0 flex-1">
                <label htmlFor="hex-color-input" className="block text-[10px] text-slate-400">
                  HEX 코드
                </label>
                <input
                  id="hex-color-input"
                  type="text"
                  value={activeColor.toUpperCase()}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (/^#[0-9a-fA-F]{0,6}$/.test(value)) {
                      onSelectColor(value);
                    }
                  }}
                  maxLength={7}
                  className="mt-0.5 w-full border border-[#333a45] bg-[#0f1115] px-2 py-1 font-mono text-xs text-slate-100 focus:border-[#22c55e] focus:outline-none"
                />
              </div>
            </div>

            {/* 8 Similar Colors (Shades & Tints) */}
            <div className="mt-2.5">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-medium text-slate-300">
                  비슷한 색상 (명암·톤 8종)
                </span>
                <span className="font-mono text-[9px] text-slate-500">
                  어둡게 → 밝게
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1">
                {similarColors.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    title={hex.toUpperCase()}
                    aria-label={`비슷한 색상 ${hex} 선택`}
                    onClick={() => onSelectColor(hex)}
                    className="h-6 border border-[#333a45] transition-transform hover:scale-105 hover:border-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#22c55e] color-critical"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>

            {recentColors.length > 0 && (
              <div className="mt-2.5">
                <span className="mb-1 block text-[10px] text-slate-400">
                  최근 사용 색상
                </span>
                <div className="grid grid-cols-8 gap-1">
                  {recentColors.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      title={hex.toUpperCase()}
                      aria-label={`최근 색상 ${hex}`}
                      onClick={() => onSelectColor(hex)}
                      className="h-5 border border-[#333a45] hover:border-white color-critical"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Minecraft Palette Swatches (Pen / Fill only) */}
      {showPaletteSwatches && (
        <section aria-labelledby="palette-heading" className="border-t border-[#333a45] pt-3">
          <h2
            id="palette-heading"
            className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            마인크래프트 기본 팔레트
          </h2>

          <div className="grid grid-cols-8 gap-1">
            {MINECRAFT_PALETTE.map((hex) => {
              const isSelected = activeColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={`색상 ${hex} 선택`}
                  aria-pressed={isSelected}
                  onClick={() => onSelectColor(hex)}
                  className={`h-6 border-2 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e] color-critical ${
                    isSelected
                      ? "border-white scale-105"
                      : "border-[#333a45] hover:border-slate-300"
                  }`}
                  style={{ backgroundColor: hex }}
                />
              );
            })}
          </div>
        </section>
      )}

      {/* Photoshop-style Layer Panel */}
      <LayerPanel
        layers={layers}
        activeLayerId={activeLayerId}
        canvasSize={canvasSize}
        disabled={!selectedPath}
        onSelectLayer={onSelectLayer}
        onAddLayer={onAddLayer}
        onDeleteLayer={onDeleteLayer}
        onToggleVisibility={onToggleLayerVisibility}
        onMoveLayer={onMoveLayer}
        onReorderLayer={onReorderLayer}
        onPreviewOpacity={onPreviewLayerOpacity}
        onCommitOpacity={onCommitLayerOpacity}
        onRasterizeLayer={onRasterizeLayer}
        onMergeDown={onMergeLayerDown}
      />
    </aside>
  );
});

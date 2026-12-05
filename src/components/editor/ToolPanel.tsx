"use client";

import { memo, useMemo, useRef } from "react";
import type JSZip from "jszip";
import {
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
  SlidersHorizontal,
} from "lucide-react";
import { ColorWheelPicker } from "@/components/editor/ColorWheelPicker";
import { LayerPanel } from "@/components/editor/LayerPanel";
import { LivePreviewPanel } from "@/components/editor/LivePreviewPanel";
import { generateSimilarColors, MINECRAFT_PALETTE } from "@/lib/pixel-utils";
import type {
  CanvasTransformMode,
  EditorTool,
  ImageImportMode,
  LayerMeta,
} from "@/types/editor";

interface ToolPanelProps {
  activeTool: EditorTool;
  brushSize: number;
  activeColor: string;
  recentColors: string[];
  livePreviewUrl: string | null;
  selectedPath: string | null;
  canvasSize: { width: number; height: number };
  activeResolutionWidth: number;
  zipInstance: JSZip | null;
  modifiedTextures: Map<string, Blob>;
  isSelectedModified: boolean;
  isFreeTransformActive: boolean;
  isCropActive: boolean;
  layers: LayerMeta[];
  activeLayerId: string | null;
  onSelectTool: (tool: EditorTool) => void;
  onSelectBrushSize: (size: number) => void;
  onPreviewColor: (hex: string) => void;
  onSelectColor: (hex: string) => void;
  onSelectTexturePath?: (path: string) => void;
  onTransformCanvas: (mode: CanvasTransformMode) => void;
  onResizeTexture: (targetWidth: number) => void;
  onImportImage: (file: File, mode: ImageImportMode) => void;
  onOpenImageAdjust: () => void;
  onToggleFreeTransform: () => void;
  onToggleCrop: () => void;
  onSelectLayer: (id: string) => void;
  onAddLayer: () => void;
  onDeleteLayer: (id: string) => void;
  onToggleLayerVisibility: (id: string) => void;
  onMoveLayer: (id: string, direction: "up" | "down") => void;
  onReorderLayer: (fromId: string, toId: string) => void;
  onChangeLayerOpacity: (id: string, opacity: number) => void;
  onRasterizeLayer: (id: string) => void;
  onMergeLayerDown: (id: string) => void;
  onResetTexture: () => void;
}

const BRUSH_SIZES = [1, 2, 4, 8] as const;
const RESOLUTION_PRESETS = [16, 32, 64, 128, 256] as const;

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
      "기존 텍스처를 그대로 두고 위에 사진을 추가해 위치·크기·회전 조절",
    icon: ImagePlus,
  },
];

export const ToolPanel = memo(function ToolPanel({
  activeTool,
  brushSize,
  activeColor,
  recentColors,
  livePreviewUrl,
  selectedPath,
  canvasSize,
  activeResolutionWidth,
  zipInstance,
  modifiedTextures,
  isSelectedModified,
  isFreeTransformActive,
  isCropActive,
  layers,
  activeLayerId,
  onSelectTool,
  onSelectBrushSize,
  onPreviewColor,
  onSelectColor,
  onSelectTexturePath,
  onTransformCanvas,
  onResizeTexture,
  onImportImage,
  onOpenImageAdjust,
  onToggleFreeTransform,
  onToggleCrop,
  onSelectLayer,
  onAddLayer,
  onDeleteLayer,
  onToggleLayerVisibility,
  onMoveLayer,
  onReorderLayer,
  onChangeLayerOpacity,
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

  return (
    <aside
      aria-label="실시간 미리보기 및 픽셀 에디팅 도구"
      className="flex w-72 shrink-0 flex-col gap-3.5 overflow-y-auto border-l-2 border-[#333a45] bg-[#181b21] p-3.5"
    >
      {/* Live 3D Block, Equipped, Entity & Tile Preview */}
      <LivePreviewPanel
        previewUrl={livePreviewUrl}
        selectedPath={selectedPath}
        canvasSize={canvasSize}
        zipInstance={zipInstance}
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

        {/* Brush Size Selector (for HD 64x/128x/256x canvases) */}
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-400">
            브러시 크기
          </span>
          <div
            role="group"
            aria-label="브러시 크기"
            className="grid grid-cols-4 gap-1"
          >
            {BRUSH_SIZES.map((size) => {
              const isSelected = brushSize === size;
              const disabled = activeTool !== "pen" && activeTool !== "eraser";
              return (
                <button
                  key={size}
                  type="button"
                  disabled={disabled}
                  aria-pressed={isSelected}
                  onClick={() => onSelectBrushSize(size)}
                  title={`${size}×${size}px 브러시`}
                  className={`border px-2 py-1 font-mono text-[10px] font-semibold transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#22c55e] ${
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
        </div>
      </section>

      {/* Canvas Quick Transforms */}
      <section aria-labelledby="transform-heading" className="border-t border-[#333a45] pt-3">
        <div className="mb-2 flex items-center justify-between">
          <h2
            id="transform-heading"
            className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            텍스처 변형
          </h2>
          {isSelectedModified && (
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

        <div className="mt-1.5 grid grid-cols-2 gap-1.5">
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
          className={`mc-button mt-1.5 flex w-full items-center justify-center gap-1.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38bdf8] ${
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

        {/* Resolution Presets (Nearest-Neighbor Crisp Upscale / Downscale) */}
        <div className="mt-2.5">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400">
              해상도 (최근접 픽셀)
            </span>
            <span className="font-mono text-[10px] text-slate-300">
              {selectedPath && activeResolutionWidth > 0
                ? `${activeResolutionWidth}px 기준`
                : "-"}
            </span>
          </div>
          <div
            role="group"
            aria-label="텍스처 해상도 프리셋"
            className="grid grid-cols-5 gap-1"
          >
            {RESOLUTION_PRESETS.map((preset) => {
              const isCurrent =
                Boolean(selectedPath) && activeResolutionWidth === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={!selectedPath || isCurrent}
                  aria-pressed={isCurrent}
                  onClick={() => onResizeTexture(preset)}
                  title={`가로 ${preset}px 기준 해상도로 변환 (HD 텍스처 지원)`}
                  className={`border py-1 font-mono text-[10px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#22c55e] ${
                    isCurrent
                      ? "border-[#22c55e] bg-[#22c55e]/20 text-emerald-200"
                      : "border-[#333a45] bg-[#222730] text-slate-200 hover:bg-[#2c3340] disabled:opacity-40"
                  }`}
                >
                  {preset}×
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Color Wheel, Active Color & Similar Shades */}
      <section aria-labelledby="color-heading" className="border-t border-[#333a45] pt-3">
        <h2
          id="color-heading"
          className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400"
        >
          색상 원판 & 선택된 색상
        </h2>

        <ColorWheelPicker
          color={activeColor}
          onPreviewColor={onPreviewColor}
          onCommitColor={onSelectColor}
        />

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
      </section>

      {/* Minecraft Palette Swatches */}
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
        onChangeOpacity={onChangeLayerOpacity}
        onRasterizeLayer={onRasterizeLayer}
        onMergeDown={onMergeLayerDown}
      />
    </aside>
  );
});

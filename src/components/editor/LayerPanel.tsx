"use client";

import { memo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Grid2X2,
  Image as ImageIcon,
  Layers,
  Merge,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import type { LayerMeta } from "@/types/editor";

interface LayerPanelProps {
  layers: LayerMeta[];
  activeLayerId: string | null;
  canvasSize: { width: number; height: number };
  disabled: boolean;
  onSelectLayer: (id: string) => void;
  onAddLayer: () => void;
  onDeleteLayer: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onMoveLayer: (id: string, direction: "up" | "down") => void;
  onReorderLayer: (fromId: string, toId: string) => void;
  onPreviewOpacity: (id: string, opacity: number) => void;
  onCommitOpacity: () => void;
  onRasterizeLayer: (id: string) => void;
  onMergeDown: (id: string) => void;
}

export const LayerPanel = memo(function LayerPanel({
  layers,
  activeLayerId,
  canvasSize,
  disabled,
  onSelectLayer,
  onAddLayer,
  onDeleteLayer,
  onToggleVisibility,
  onMoveLayer,
  onReorderLayer,
  onPreviewOpacity,
  onCommitOpacity,
  onRasterizeLayer,
  onMergeDown,
}: LayerPanelProps) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const activeIndex = layers.findIndex((l) => l.id === activeLayerId);
  const activeLayer = activeIndex >= 0 ? layers[activeIndex] : null;

  // 포토샵과 동일하게 최상단 레이어가 목록 맨 위에 오도록 역순 렌더링
  const displayLayers = [...layers].reverse();

  return (
    <section
      aria-labelledby="layers-heading"
      className="border-t border-[#333a45] pt-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
          <h2
            id="layers-heading"
            className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            레이어 ({layers.length})
          </h2>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={onAddLayer}
          title="새 투명 픽셀 레이어 추가"
          className="mc-button flex items-center gap-1 bg-[#222730] px-2 py-1 text-[10px] font-semibold text-emerald-300 hover:bg-[#2c3340] disabled:opacity-40"
        >
          <Plus className="h-3 w-3" aria-hidden="true" />
          <span>레이어 추가</span>
        </button>
      </div>

      {/* Layer Stack List */}
      <div className="mc-panel flex max-h-44 flex-col divide-y divide-[#262b34] overflow-y-auto bg-[#111419]">
        {displayLayers.length === 0 ? (
          <p className="py-4 text-center text-[11px] text-slate-500">
            텍스처를 선택하면 레이어가 표시됩니다
          </p>
        ) : (
          displayLayers.map((layer) => {
            const realIndex = layers.findIndex((item) => item.id === layer.id);
            const isTop = realIndex === layers.length - 1;
            const isBottom = realIndex === 0;
            const isSelected = layer.id === activeLayerId;
            const isSmart = layer.kind === "smart-image";

            return (
              <div
                key={layer.id}
                draggable={!disabled && layers.length > 1}
                onDragStart={(event) => {
                  setDraggingId(layer.id);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", layer.id);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  if (draggingId && draggingId !== layer.id) {
                    setDragOverId(layer.id);
                  }
                }}
                onDragLeave={() => {
                  if (dragOverId === layer.id) setDragOverId(null);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const sourceId =
                    draggingId ?? event.dataTransfer.getData("text/plain");
                  setDraggingId(null);
                  setDragOverId(null);
                  if (sourceId && sourceId !== layer.id) {
                    onReorderLayer(sourceId, layer.id);
                  }
                }}
                onDragEnd={() => {
                  setDraggingId(null);
                  setDragOverId(null);
                }}
                className={`flex items-center gap-1.5 px-2 py-1.5 text-[11px] transition-colors ${
                  isSelected
                    ? "bg-[#22c55e]/15 text-emerald-100"
                    : "text-slate-300 hover:bg-[#1b2028]"
                } ${
                  dragOverId === layer.id ? "border-t-2 border-t-[#38bdf8]" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleVisibility(layer.id)}
                  aria-label={
                    layer.visible
                      ? `${layer.name} 레이어 숨기기`
                      : `${layer.name} 레이어 보이기`
                  }
                  aria-pressed={layer.visible}
                  title={layer.visible ? "숨기기" : "보이기"}
                  className="shrink-0 p-0.5 text-slate-300 hover:text-white"
                >
                  {layer.visible ? (
                    <Eye className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onSelectLayer(layer.id)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                >
                  {isSmart ? (
                    <ImageIcon
                      className="h-3.5 w-3.5 shrink-0 text-amber-300"
                      aria-hidden="true"
                    />
                  ) : (
                    <Pencil
                      className="h-3 w-3 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate font-medium">{layer.name}</span>
                  {isSmart && (
                    <span className="shrink-0 border border-amber-400/40 bg-amber-400/10 px-1 py-0.5 font-mono text-[9px] leading-none text-amber-200">
                      원본
                    </span>
                  )}
                </button>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    disabled={disabled || isTop}
                    onClick={() => onMoveLayer(layer.id, "up")}
                    aria-label={`${layer.name} 위로 이동`}
                    title="위로"
                    className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25"
                  >
                    <ArrowUp className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || isBottom}
                    onClick={() => onMoveLayer(layer.id, "down")}
                    aria-label={`${layer.name} 아래로 이동`}
                    title="아래로"
                    className="p-0.5 text-slate-400 hover:text-white disabled:opacity-25"
                  >
                    <ArrowDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || layers.length <= 1}
                    onClick={() => onDeleteLayer(layer.id)}
                    aria-label={`${layer.name} 삭제`}
                    title="레이어 삭제"
                    className="p-0.5 text-slate-400 hover:text-red-400 disabled:opacity-25"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Active Layer Controls: Opacity, Merge, Rasterize */}
      {activeLayer && (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <label
              htmlFor="active-layer-opacity"
              className="shrink-0 text-[10px] font-semibold text-slate-400"
            >
              불투명도
            </label>
            <input
              id="active-layer-opacity"
              type="range"
              min={0}
              max={100}
              value={Math.round(activeLayer.opacity * 100)}
              aria-valuetext={`${Math.round(activeLayer.opacity * 100)}%`}
              onChange={(event) =>
                onPreviewOpacity(activeLayer.id, Number(event.target.value) / 100)
              }
              onPointerUp={onCommitOpacity}
              onKeyUp={onCommitOpacity}
              onBlur={onCommitOpacity}
              className="h-1.5 flex-1 cursor-pointer accent-[#22c55e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
            />
            <span className="w-8 text-right font-mono text-[10px] text-slate-200">
              {Math.round(activeLayer.opacity * 100)}%
            </span>
          </div>

          {activeLayer.kind === "smart-image" && (
            <div className="flex flex-col gap-1.5 border border-amber-500/35 bg-amber-500/10 p-2">
              <div className="flex items-center justify-between text-[10px] text-amber-200">
                <span className="font-semibold">비파괴 이미지 레이어</span>
                <span className="font-mono">
                  {activeLayer.naturalWidth}×{activeLayer.naturalHeight} 원본
                </span>
              </div>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRasterizeLayer(activeLayer.id)}
                title={`원본 이미지를 현재 캔버스 크기(${canvasSize.width}×${canvasSize.height})의 도트 픽셀로 변환하여 병합합니다`}
                className="mc-button flex w-full items-center justify-center gap-1.5 border-[#22c55e] bg-[#16a34a] py-1.5 text-[11px] font-bold text-white hover:bg-[#22c55e] disabled:opacity-40"
              >
                <Grid2X2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  픽셀화 적용 ({canvasSize.width}×{canvasSize.height} Rasterize)
                </span>
              </button>
            </div>
          )}

          {layers.length > 1 && activeIndex > 0 && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onMergeDown(activeLayer.id)}
              title="현재 레이어를 바로 아래 레이어와 합칩니다"
              className="mc-button flex w-full items-center justify-center gap-1.5 bg-[#222730] py-1 text-[11px] text-slate-200 hover:bg-[#2c3340] disabled:opacity-40"
            >
              <Merge className="h-3.5 w-3.5" aria-hidden="true" />
              <span>아래 레이어와 병합</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
});

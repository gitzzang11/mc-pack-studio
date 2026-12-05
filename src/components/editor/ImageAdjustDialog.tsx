"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, SlidersHorizontal, X } from "lucide-react";
import { renderAdjustedImageToCanvas } from "@/lib/pixel-utils";
import {
  DEFAULT_IMAGE_ADJUSTMENTS,
  type ImageAdjustments,
} from "@/types/editor";

interface ImageAdjustDialogProps {
  sourceCanvas: HTMLCanvasElement;
  textureLabel: string;
  onClose: () => void;
  onApply: (adjustments: ImageAdjustments) => void;
}

interface SliderControlProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  formatValue?: (val: number) => string;
  onChange: (next: number) => void;
}

function SliderControl({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  formatValue,
  onChange,
}: SliderControlProps) {
  const displayText = formatValue
    ? formatValue(value)
    : `${value > 0 ? `+${value}` : value}${unit}`;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px]">
        <label htmlFor={id} className="font-semibold text-slate-300">
          {label}
        </label>
        <span className="font-mono text-slate-200">{displayText}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={displayText}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-2 w-full cursor-pointer accent-[#22c55e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
      />
    </div>
  );
}

export function ImageAdjustDialog({
  sourceCanvas,
  textureLabel,
  onClose,
  onApply,
}: ImageAdjustDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
  } | null>(null);

  const [adjustments, setAdjustments] = useState<ImageAdjustments>(
    DEFAULT_IMAGE_ADJUSTMENTS
  );

  // 모달 열기 + closedby 미지원 브라우저용 light-dismiss 폴백 (드래그 중 닫힘 방지)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      dialog.showModal();
    }

    if ("closedBy" in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (event: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      );
    };

    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutside(event);
    };
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutside(event)) {
        dialog.close();
      }
    };

    dialog.addEventListener("pointerdown", handlePointerDown);
    dialog.addEventListener("pointerup", handlePointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", handlePointerDown);
      dialog.removeEventListener("pointerup", handlePointerUp);
    };
  }, []);

  const previewMetrics = useMemo(() => {
    const srcW = Math.max(1, sourceCanvas.width);
    const srcH = Math.max(1, sourceCanvas.height);
    // 대용량 원본(1024+)에서도 슬라이더가 60fps로 반응하도록 미리보기 버퍼 상한 320px 유지
    const bufferScale = Math.max(srcW, srcH) > 320 ? 320 / Math.max(srcW, srcH) : 1;
    const bufferW = Math.max(1, Math.round(srcW * bufferScale));
    const bufferH = Math.max(1, Math.round(srcH * bufferScale));
    const displayScale = 240 / Math.max(srcW, srcH);
    return {
      srcW,
      srcH,
      bufferW,
      bufferH,
      displayW: Math.max(48, Math.round(srcW * displayScale)),
      displayH: Math.max(48, Math.round(srcH * displayScale)),
    };
  }, [sourceCanvas]);

  useEffect(() => {
    const preview = previewCanvasRef.current;
    if (!preview) return;
    if (
      preview.width !== previewMetrics.bufferW ||
      preview.height !== previewMetrics.bufferH
    ) {
      preview.width = previewMetrics.bufferW;
      preview.height = previewMetrics.bufferH;
    }
    renderAdjustedImageToCanvas(sourceCanvas, preview, adjustments);
  }, [adjustments, previewMetrics.bufferH, previewMetrics.bufferW, sourceCanvas]);

  const handlePreviewPointerDown = (
    event: React.PointerEvent<HTMLCanvasElement>
  ) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originOffsetX: adjustments.offsetX,
      originOffsetY: adjustments.offsetY,
    };
  };

  const handlePreviewPointerMove = (
    event: React.PointerEvent<HTMLCanvasElement>
  ) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dxPct = Math.round(
      ((event.clientX - drag.startX) / previewMetrics.displayW) * 100
    );
    const dyPct = Math.round(
      ((event.clientY - drag.startY) / previewMetrics.displayH) * 100
    );
    setAdjustments((prev) => ({
      ...prev,
      offsetX: Math.max(-100, Math.min(100, drag.originOffsetX + dxPct)),
      offsetY: Math.max(-100, Math.min(100, drag.originOffsetY + dyPct)),
    }));
  };

  const handlePreviewPointerUp = () => {
    dragRef.current = null;
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onApply(adjustments);
    dialogRef.current?.close();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="image-adjust-title"
      onClose={onClose}
      {...({ closedby: "any" } as Record<string, unknown>)}
      className="mc-panel m-auto w-full max-w-2xl bg-[#181b21] p-0 text-slate-100 shadow-2xl"
    >
      <form onSubmit={handleSubmit} className="flex flex-col">
        <div className="flex items-center justify-between border-b border-[#333a45] px-4 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal
              className="h-4 w-4 shrink-0 text-emerald-400"
              aria-hidden="true"
            />
            <h1
              id="image-adjust-title"
              className="truncate text-sm font-bold text-slate-100"
            >
              이미지 조정 — {textureLabel} ({previewMetrics.srcW}×
              {previewMetrics.srcH})
            </h1>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="이미지 조정 닫기"
            className="p-1 text-slate-400 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-[#22c55e]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-5 p-4 md:grid-cols-[260px_1fr]">
          {/* Live Interactive Preview */}
          <div className="flex flex-col items-center justify-center gap-2 border border-[#333a45] bg-[#0f1115] p-3">
            <div className="alpha-checkerboard flex h-[244px] w-[244px] items-center justify-center overflow-hidden border border-[#4b5563]">
              <canvas
                ref={previewCanvasRef}
                onPointerDown={handlePreviewPointerDown}
                onPointerMove={handlePreviewPointerMove}
                onPointerUp={handlePreviewPointerUp}
                onPointerCancel={handlePreviewPointerUp}
                style={{
                  width: `${previewMetrics.displayW}px`,
                  height: `${previewMetrics.displayH}px`,
                  imageRendering: adjustments.smooth ? "auto" : "pixelated",
                  touchAction: "none",
                }}
                aria-label="이미지 조정 실시간 미리보기 (드래그로 위치 이동)"
                className={`block cursor-grab active:cursor-grabbing ${
                  adjustments.smooth ? "" : "pixelated-canvas"
                } color-critical`}
              />
            </div>
            <p className="text-center font-mono text-[10px] text-slate-400">
              미리보기를 드래그하여 위치를 이동할 수 있습니다
            </p>
            <button
              type="button"
              onClick={() =>
                setAdjustments((prev) => ({
                  ...prev,
                  scale: 1,
                  offsetX: 0,
                  offsetY: 0,
                  rotation: 0,
                }))
              }
              className="mc-button bg-[#222730] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#2c3340]"
            >
              위치·크기 중앙 맞춤
            </button>
          </div>

          {/* Sliders: Color Tone & Placement/Scale */}
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2.5">
              <h2 className="border-b border-[#333a45] pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                색감 보정
              </h2>
              <SliderControl
                id="adjust-brightness"
                label="밝기"
                value={adjustments.brightness}
                min={-100}
                max={100}
                onChange={(brightness) =>
                  setAdjustments((prev) => ({ ...prev, brightness }))
                }
              />
              <SliderControl
                id="adjust-contrast"
                label="대비"
                value={adjustments.contrast}
                min={-100}
                max={100}
                onChange={(contrast) =>
                  setAdjustments((prev) => ({ ...prev, contrast }))
                }
              />
              <SliderControl
                id="adjust-saturation"
                label="채도"
                value={adjustments.saturation}
                min={-100}
                max={100}
                onChange={(saturation) =>
                  setAdjustments((prev) => ({ ...prev, saturation }))
                }
              />
              <SliderControl
                id="adjust-hue"
                label="색조 (Hue)"
                value={adjustments.hue}
                min={-180}
                max={180}
                unit="°"
                onChange={(hue) => setAdjustments((prev) => ({ ...prev, hue }))}
              />
            </div>

            <div className="flex flex-col gap-2.5">
              <h2 className="border-b border-[#333a45] pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                위치 · 크기 · 회전
              </h2>
              <SliderControl
                id="adjust-scale"
                label="확대 / 축소"
                value={Math.round(adjustments.scale * 100)}
                min={25}
                max={400}
                formatValue={(val) => `${val}%`}
                onChange={(pct) =>
                  setAdjustments((prev) => ({ ...prev, scale: pct / 100 }))
                }
              />
              <div className="grid grid-cols-2 gap-3">
                <SliderControl
                  id="adjust-offset-x"
                  label="가로 이동"
                  value={adjustments.offsetX}
                  min={-100}
                  max={100}
                  unit="%"
                  onChange={(offsetX) =>
                    setAdjustments((prev) => ({ ...prev, offsetX }))
                  }
                />
                <SliderControl
                  id="adjust-offset-y"
                  label="세로 이동"
                  value={adjustments.offsetY}
                  min={-100}
                  max={100}
                  unit="%"
                  onChange={(offsetY) =>
                    setAdjustments((prev) => ({ ...prev, offsetY }))
                  }
                />
              </div>
              <SliderControl
                id="adjust-rotation"
                label="회전"
                value={adjustments.rotation}
                min={-180}
                max={180}
                unit="°"
                onChange={(rotation) =>
                  setAdjustments((prev) => ({ ...prev, rotation }))
                }
              />

              <label className="mt-1 flex cursor-pointer items-center gap-2 text-xs text-slate-200 select-none">
                <input
                  type="checkbox"
                  checked={adjustments.smooth}
                  onChange={(event) =>
                    setAdjustments((prev) => ({
                      ...prev,
                      smooth: event.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#22c55e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
                />
                <span>부드러운 보간 사용 (끄면 도트 픽셀 유지)</span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-[#333a45] px-4 py-3">
          <button
            type="button"
            onClick={() => setAdjustments(DEFAULT_IMAGE_ADJUSTMENTS)}
            className="mc-button flex items-center gap-1.5 bg-[#222730] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#2c3340]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>전체 초기화</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="mc-button bg-[#222730] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#2c3340]"
            >
              취소
            </button>
            <button
              type="submit"
              className="mc-button border-[#22c55e] bg-[#16a34a] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#22c55e]"
            >
              적용하기
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

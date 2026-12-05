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
  onChange,
}: SliderControlProps) {
  const displayText = `${value > 0 ? `+${value}` : value}${unit}`;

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

  const [adjustments, setAdjustments] = useState<ImageAdjustments>(
    DEFAULT_IMAGE_ADJUSTMENTS
  );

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
    const bufferScale = Math.max(srcW, srcH) > 320 ? 320 / Math.max(srcW, srcH) : 1;
    const bufferW = Math.max(1, Math.round(srcW * bufferScale));
    const bufferH = Math.max(1, Math.round(srcH * bufferScale));
    const displayScale = 220 / Math.max(srcW, srcH);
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
      className="mc-panel m-auto w-full max-w-xl bg-[#181b21] p-0 text-slate-100 shadow-2xl"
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
              색감 보정 — {textureLabel} ({previewMetrics.srcW}×
              {previewMetrics.srcH})
            </h1>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="색감 보정 닫기"
            className="p-1 text-slate-400 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-[#22c55e]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid gap-5 p-4 md:grid-cols-[240px_1fr]">
          <div className="flex flex-col items-center justify-center border border-[#333a45] bg-[#0f1115] p-3">
            <div className="alpha-checkerboard flex h-[224px] w-[224px] items-center justify-center overflow-hidden border border-[#4b5563]">
              <canvas
                ref={previewCanvasRef}
                style={{
                  width: `${previewMetrics.displayW}px`,
                  height: `${previewMetrics.displayH}px`,
                  imageRendering: "pixelated",
                }}
                aria-label="색감 보정 실시간 미리보기"
                className="block pixelated-canvas color-critical"
              />
            </div>
          </div>

          <div className="flex flex-col justify-center gap-3">
            <h2 className="border-b border-[#333a45] pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              색감 슬라이더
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
        </div>

        <div className="flex items-center justify-between border-t border-[#333a45] px-4 py-3">
          <button
            type="button"
            onClick={() => setAdjustments(DEFAULT_IMAGE_ADJUSTMENTS)}
            className="mc-button flex items-center gap-1.5 bg-[#222730] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#2c3340]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>초기화</span>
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

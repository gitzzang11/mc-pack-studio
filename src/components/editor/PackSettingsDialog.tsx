"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

interface PackSettingsDialogProps {
  isOpen: boolean;
  packFormat: number;
  description: string;
  onClose: () => void;
  onSave: (nextFormat: number, nextDescription: string) => void;
}

const PACK_FORMAT_PRESETS = [
  { format: 46, label: "1.21.4 (format 46)" },
  { format: 34, label: "1.21 – 1.21.1 (format 34)" },
  { format: 22, label: "1.20.3 – 1.20.4 (format 22)" },
  { format: 15, label: "1.20 – 1.20.1 (format 15)" },
  { format: 13, label: "1.19.4 (format 13)" },
  { format: 9, label: "1.19 – 1.19.2 (format 9)" },
  { format: 8, label: "1.18 – 1.18.2 (format 8)" },
  { format: 6, label: "1.16.2 – 1.16.5 (format 6)" },
];

export function PackSettingsDialog({
  isOpen,
  packFormat,
  description,
  onClose,
  onSave,
}: PackSettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [draftFormat, setDraftFormat] = useState(packFormat);
  const [draftDescription, setDraftDescription] = useState(description);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      setDraftFormat(packFormat);
      setDraftDescription(description);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [description, isOpen, packFormat]);

  // closedby 미지원 브라우저용 light-dismiss 폴백
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || "closedBy" in HTMLDialogElement.prototype) return;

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

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    onSave(Math.max(1, Math.round(draftFormat)), draftDescription.trim());
    dialogRef.current?.close();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="pack-settings-title"
      onClose={onClose}
      {...({ closedby: "any" } as Record<string, unknown>)}
      className="mc-panel m-auto w-full max-w-md bg-[#181b21] p-0 text-slate-100 shadow-2xl"
    >
      <form onSubmit={handleSubmit} className="flex flex-col">
        <div className="flex items-center justify-between border-b border-[#333a45] px-4 py-3">
          <h1 id="pack-settings-title" className="text-sm font-bold text-slate-100">
            리소스팩 설정 (pack.mcmeta)
          </h1>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="설정 닫기"
            className="p-1 text-slate-400 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-[#22c55e]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-4">
          <div>
            <label
              htmlFor="pack-format-preset"
              className="block text-xs font-semibold text-slate-300"
            >
              마인크래프트 버전 프리셋
            </label>
            <select
              id="pack-format-preset"
              value={
                PACK_FORMAT_PRESETS.some((p) => p.format === draftFormat)
                  ? String(draftFormat)
                  : "custom"
              }
              onChange={(event) => {
                if (event.target.value !== "custom") {
                  setDraftFormat(Number(event.target.value));
                }
              }}
              className="mt-1.5 w-full border border-[#333a45] bg-[#0f1115] px-2.5 py-1.5 text-xs text-slate-100 focus:border-[#22c55e] focus:outline-none"
            >
              {PACK_FORMAT_PRESETS.map((preset) => (
                <option key={preset.format} value={preset.format}>
                  {preset.label}
                </option>
              ))}
              <option value="custom">직접 입력</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="pack-format-number"
              className="block text-xs font-semibold text-slate-300"
            >
              pack_format 번호
            </label>
            <input
              id="pack-format-number"
              type="number"
              min={1}
              max={999}
              value={draftFormat}
              onChange={(event) =>
                setDraftFormat(Number(event.target.value) || 1)
              }
              className="mt-1.5 w-full border border-[#333a45] bg-[#0f1115] px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-[#22c55e] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="pack-description"
              className="block text-xs font-semibold text-slate-300"
            >
              리소스팩 설명 (description)
            </label>
            <input
              id="pack-description"
              type="text"
              autoFocus
              value={draftDescription}
              onChange={(event) => setDraftDescription(event.target.value)}
              placeholder="예: My Custom Minecraft Resource Pack"
              className="mt-1.5 w-full border border-[#333a45] bg-[#0f1115] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#22c55e] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#333a45] bg-[#13161b] px-4 py-3">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="mc-button bg-[#222730] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2c3340]"
          >
            취소
          </button>
          <button
            type="submit"
            className="mc-button bg-[#16a34a] px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#22c55e]"
          >
            적용하기
          </button>
        </div>
      </form>
    </dialog>
  );
}

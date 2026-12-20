"use client";

import { memo } from "react";
import type { HoveredFaceInfo } from "@/hooks/usePixelEditor";
import type { CursorPosition, EditorTool } from "@/types/editor";

interface StatusBarProps {
  selectedPath: string | null;
  selectedKoreanName?: string | null;
  hoveredFaceKoreanName?: string | null;
  activeTool: EditorTool;
  zoom: number;
  cursorPos: CursorPosition | null;
  hoveredFace: HoveredFaceInfo | null;
  canvasSize: { width: number; height: number };
  modifiedCount: number;
}

const TOOL_NAMES: Record<EditorTool, string> = {
  pen: "펜 (Pen)",
  eraser: "지우개 (Eraser)",
  fill: "채우기 (Fill)",
  picker: "스포이드 (Picker)",
  select: "영역 선택 (Select)",
  transform: "변형 · 보정 (Transform)",
  crop: "자르기 (Crop)",
  image_import: "사진 픽셀화 (도트)",
  image_add: "사진 추가 (겹침)",
};

export const StatusBar = memo(function StatusBar({
  selectedPath,
  selectedKoreanName,
  hoveredFaceKoreanName,
  activeTool,
  zoom,
  cursorPos,
  hoveredFace,
  canvasSize,
  modifiedCount,
}: StatusBarProps) {
  return (
    <footer className="flex h-7 shrink-0 items-center justify-between border-t-2 border-[#333a45] bg-[#14171d] px-3 font-mono text-[11px] text-slate-300 select-none">
      <div className="flex items-center gap-4 min-w-0">
        <span className="truncate text-slate-300">
          {hoveredFace
            ? `[${hoveredFace.label}] ${
                hoveredFaceKoreanName ? `${hoveredFaceKoreanName} · ` : ""
              }${hoveredFace.path}`
            : selectedKoreanName
              ? `${selectedKoreanName} · ${selectedPath}`
              : selectedPath ?? "대기 중 (리소스팩 미로드)"}
        </span>
        <span className="hidden sm:inline shrink-0 text-slate-400">
          도구:{" "}
          <strong className="text-emerald-400 font-normal">
            {TOOL_NAMES[activeTool]}
          </strong>
        </span>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <span>
          좌표:{" "}
          {hoveredFace
            ? `${hoveredFace.localX}, ${hoveredFace.localY}`
            : cursorPos
              ? `${cursorPos.x}, ${cursorPos.y}`
              : "-, -"}
        </span>
        <span className="hidden sm:inline">
          크기: {canvasSize.width}×{canvasSize.height}
        </span>
        <span>배율: {Math.round(zoom * 100)}%</span>
        <span className="text-amber-300">수정: {modifiedCount}</span>
      </div>
    </footer>
  );
});

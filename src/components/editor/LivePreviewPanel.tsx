"use client";

import { useRef, useState } from "react";
import type JSZip from "jszip";
import { Box, Grid2X2, Leaf, RotateCcw } from "lucide-react";
import {
  Voxel3DPreview,
  type VoxelPreviewKind,
} from "@/components/editor/Voxel3DPreview";

interface LivePreviewPanelProps {
  previewUrl: string | null;
  selectedPath: string | null;
  canvasSize: { width: number; height: number };
  zipInstance: JSZip | null;
  modifiedTextures: Map<string, Blob>;
}

type PreviewMode = "3d" | "tile";

const DEFAULT_BLOCK_ROTATION = { x: 24, y: -36 };
const DEFAULT_ITEM_ROTATION = { x: 10, y: -26 };

function getDefaultKind(path: string | null): VoxelPreviewKind {
  if (!path) return "block";
  if (/\/(item|mob_effect|particle|map|painting)\//i.test(path)) {
    return "item";
  }
  return "block";
}

export function LivePreviewPanel({
  previewUrl,
  selectedPath,
  canvasSize,
  zipInstance,
  modifiedTextures,
}: LivePreviewPanelProps) {
  const [mode, setMode] = useState<PreviewMode>("3d");
  const [kindOverride, setKindOverride] = useState<{
    path: string | null;
    kind: VoxelPreviewKind;
  } | null>(null);
  const [rotationState, setRotationState] = useState<{
    path: string | null;
    value: { x: number; y: number };
  } | null>(null);
  const [modelInfo, setModelInfo] = useState<{
    modelName: string;
    hasBiomeTint: boolean;
  }>({ modelName: "cube", hasBiomeTint: false });
  const [biomeTintEnabled, setBiomeTintEnabled] = useState(true);

  const dragOriginRef = useRef<{
    x: number;
    y: number;
    rx: number;
    ry: number;
  } | null>(null);

  const activeKind: VoxelPreviewKind =
    kindOverride && kindOverride.path === selectedPath
      ? kindOverride.kind
      : getDefaultKind(selectedPath);

  const defaultRotation =
    activeKind === "item" ? DEFAULT_ITEM_ROTATION : DEFAULT_BLOCK_ROTATION;

  const rotation =
    rotationState && rotationState.path === selectedPath
      ? rotationState.value
      : defaultRotation;

  const isAnimatedStrip = canvasSize.height > canvasSize.width;

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== "3d") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragOriginRef.current = {
      x: event.clientX,
      y: event.clientY,
      rx: rotation.x,
      ry: rotation.y,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || mode !== "3d") return;
    const dx = event.clientX - origin.x;
    const dy = event.clientY - origin.y;
    setRotationState({
      path: selectedPath,
      value: {
        x: Math.max(-85, Math.min(85, origin.rx + dy * 0.65)),
        y: origin.ry + dx * 0.65,
      },
    });
  };

  const handlePointerUp = () => {
    dragOriginRef.current = null;
  };

  return (
    <section
      aria-labelledby="preview-heading"
      className="border-b border-[#333a45] pb-3.5"
    >
      <div className="mb-2 flex items-center justify-between">
        <h2
          id="preview-heading"
          className="text-[11px] font-bold uppercase tracking-wider text-slate-400"
        >
          실시간 3D 미리보기
        </h2>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={mode === "3d"}
            onClick={() => setMode("3d")}
            className={`flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-medium ${
              mode === "3d"
                ? "border-[#22c55e] bg-[#22c55e]/15 text-emerald-300"
                : "border-[#333a45] bg-[#13161b] text-slate-400 hover:text-slate-200"
            }`}
          >
            <Box className="h-3 w-3" aria-hidden="true" />
            <span>3D</span>
          </button>
          <button
            type="button"
            aria-pressed={mode === "tile"}
            onClick={() => setMode("tile")}
            className={`flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-medium ${
              mode === "tile"
                ? "border-[#22c55e] bg-[#22c55e]/15 text-emerald-300"
                : "border-[#333a45] bg-[#13161b] text-slate-400 hover:text-slate-200"
            }`}
          >
            <Grid2X2 className="h-3 w-3" aria-hidden="true" />
            <span>타일</span>
          </button>
        </div>
      </div>

      <div className="mc-panel relative flex h-36 items-center justify-center overflow-hidden bg-[#111419]">
        {!previewUrl || !selectedPath ? (
          <span className="text-[11px] text-slate-500">미리보기 없음</span>
        ) : mode === "3d" ? (
          <>
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              title="드래그하여 360° 회전"
              className="flex h-full w-full cursor-grab items-center justify-center active:cursor-grabbing select-none"
              style={{ touchAction: "none" }}
            >
              <Voxel3DPreview
                kind={activeKind}
                selectedPath={selectedPath}
                livePreviewUrl={previewUrl}
                zipInstance={zipInstance}
                modifiedTextures={modifiedTextures}
                rotation={rotation}
                biomeTintEnabled={biomeTintEnabled}
                onModelResolved={setModelInfo}
              />
            </div>

            <button
              type="button"
              onClick={() =>
                setKindOverride({
                  path: selectedPath,
                  kind: activeKind === "block" ? "item" : "block",
                })
              }
              title="블록 모델 3D / 입체 아이템 모드 전환"
              className="absolute top-1.5 left-1.5 max-w-36 truncate border border-[#333a45] bg-[#181b21]/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:border-emerald-400 hover:text-emerald-300"
            >
              {activeKind === "block"
                ? `블록 (${modelInfo.modelName})`
                : "입체 아이템"}
            </button>

            {activeKind === "block" && modelInfo.hasBiomeTint && (
              <button
                type="button"
                aria-pressed={biomeTintEnabled}
                onClick={() => setBiomeTintEnabled((prev) => !prev)}
                title="2D 원본은 회색조를 유지하고 3D 미리보기에만 인게임 바이옴 색조(초원/물)를 적용합니다"
                className={`absolute top-1.5 right-1.5 flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-medium ${
                  biomeTintEnabled
                    ? "border-[#22c55e] bg-[#22c55e]/20 text-emerald-300"
                    : "border-[#333a45] bg-[#181b21]/90 text-slate-400 hover:text-slate-200"
                }`}
              >
                <Leaf className="h-3 w-3" aria-hidden="true" />
                <span>바이옴</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setRotationState({ path: selectedPath, value: defaultRotation })
              }
              title="각도 초기화"
              aria-label="3D 각도 초기화"
              className="absolute right-1.5 bottom-1.5 border border-[#333a45] bg-[#181b21]/90 p-1 text-slate-400 hover:text-slate-100"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          </>
        ) : (
          <div
            aria-label="3x3 타일링 미리보기"
            className="alpha-checkerboard h-24 w-24 border border-[#333a45] pixelated-canvas color-critical"
            style={{
              backgroundImage: `url("${previewUrl}")`,
              backgroundSize: isAnimatedStrip ? "32px auto" : "32px 32px",
              backgroundPosition: "top left",
              backgroundRepeat: "repeat",
            }}
          />
        )}

        {/* 1:1 실제 크기 뱃지 */}
        {previewUrl && (
          <div className="pointer-events-none absolute left-1.5 bottom-1.5 flex items-center gap-1.5 border border-[#333a45] bg-[#181b21]/90 px-1.5 py-0.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt=""
              className="h-4 w-4 object-cover object-top pixelated-canvas color-critical"
            />
            <span className="font-mono text-[10px] text-slate-300">1:1</span>
          </div>
        )}
      </div>
    </section>
  );
}

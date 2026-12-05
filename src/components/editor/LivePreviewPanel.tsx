"use client";

import { useMemo, useRef, useState } from "react";
import type JSZip from "jszip";
import { Box, Grid2X2, Leaf, RotateCcw, Shirt } from "lucide-react";
import {
  Voxel3DPreview,
  type VoxelPreviewKind,
} from "@/components/editor/Voxel3DPreview";
import { resolveWearableEquipmentInfo } from "@/lib/entity-model-builder";

interface LivePreviewPanelProps {
  previewUrl: string | null;
  selectedPath: string | null;
  canvasSize: { width: number; height: number };
  zipInstance: JSZip | null;
  modifiedTextures: Map<string, Blob>;
  onSelectTexturePath?: (path: string) => void;
}

type PreviewMode = "3d" | "tile";

const DEFAULT_BLOCK_ROTATION = { x: 24, y: -36 };
const DEFAULT_ITEM_ROTATION = { x: 10, y: -26 };
const DEFAULT_CHARACTER_ROTATION = { x: 12, y: -28 };

function getDefaultKind(
  path: string | null,
  isWearable: boolean
): VoxelPreviewKind {
  if (!path) return "block";
  if (isWearable) return "equipped";
  if (/\/entity\//i.test(path)) return "entity";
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
  onSelectTexturePath,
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

  const wearableInfo = useMemo(
    () => resolveWearableEquipmentInfo(selectedPath, zipInstance, modifiedTextures),
    [modifiedTextures, selectedPath, zipInstance]
  );

  const activeKind: VoxelPreviewKind =
    kindOverride && kindOverride.path === selectedPath
      ? kindOverride.kind
      : getDefaultKind(selectedPath, Boolean(wearableInfo));

  const defaultRotation =
    activeKind === "equipped" || activeKind === "entity"
      ? DEFAULT_CHARACTER_ROTATION
      : activeKind === "item"
        ? DEFAULT_ITEM_ROTATION
        : DEFAULT_BLOCK_ROTATION;

  const rotation =
    rotationState && rotationState.path === selectedPath
      ? rotationState.value
      : defaultRotation;

  const isAnimatedStrip =
    canvasSize.width > 0 &&
    canvasSize.height >= canvasSize.width * 2 &&
    canvasSize.height % canvasSize.width === 0;
  const canToggleWearable = Boolean(wearableInfo) && /\/item\//i.test(selectedPath ?? "");
  const canEditWornSheet =
    Boolean(wearableInfo) &&
    wearableInfo?.equipmentTexturePath !== selectedPath &&
    Boolean(onSelectTexturePath);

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

  const badgeText =
    activeKind === "equipped"
      ? `착용 (${modelInfo.modelName})`
      : activeKind === "entity"
        ? `엔티티 (${modelInfo.modelName})`
        : activeKind === "block"
          ? `블록 (${modelInfo.modelName})`
          : "입체 아이템";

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

      <div className="mc-panel relative flex h-40 items-center justify-center overflow-hidden bg-[#111419]">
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
                wearableInfo={wearableInfo}
                rotation={rotation}
                biomeTintEnabled={biomeTintEnabled}
                onModelResolved={setModelInfo}
              />
            </div>

            <button
              type="button"
              onClick={() => {
                let nextKind: VoxelPreviewKind = "block";
                if (canToggleWearable) {
                  nextKind = activeKind === "equipped" ? "item" : "equipped";
                } else if (activeKind === "block") {
                  nextKind = "item";
                } else if (activeKind === "item") {
                  nextKind = /\/entity\//i.test(selectedPath) ? "entity" : "block";
                } else if (activeKind === "entity") {
                  nextKind = "item";
                }
                setKindOverride({ path: selectedPath, kind: nextKind });
              }}
              title="3D 미리보기 모드 전환"
              className="absolute top-1.5 left-1.5 max-w-36 truncate border border-[#333a45] bg-[#181b21]/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-300 hover:border-emerald-400 hover:text-emerald-300"
            >
              {badgeText}
            </button>

            {canToggleWearable && (
              <button
                type="button"
                aria-pressed={activeKind === "equipped"}
                onClick={() =>
                  setKindOverride({
                    path: selectedPath,
                    kind: activeKind === "equipped" ? "item" : "equipped",
                  })
                }
                title="착용샷 / 입체 아이템 전환"
                className={`absolute top-1.5 right-1.5 flex items-center gap-1 border px-1.5 py-0.5 text-[10px] font-medium ${
                  activeKind === "equipped"
                    ? "border-[#22c55e] bg-[#22c55e]/20 text-emerald-300"
                    : "border-[#333a45] bg-[#181b21]/90 text-slate-400 hover:text-slate-200"
                }`}
              >
                <Shirt className="h-3 w-3" aria-hidden="true" />
                <span>{activeKind === "equipped" ? "착용샷" : "아이템"}</span>
              </button>
            )}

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

      {canEditWornSheet && wearableInfo && (
        <button
          type="button"
          onClick={() => onSelectTexturePath?.(wearableInfo.equipmentTexturePath)}
          className="mt-1.5 flex w-full items-center justify-center gap-1.5 border border-[#333a45] bg-[#13161b] py-1 text-[11px] font-medium text-emerald-300 hover:border-[#22c55e] hover:bg-[#22c55e]/10"
        >
          <Shirt className="h-3 w-3" aria-hidden="true" />
          <span>실제 착용 방어구 시트 편집하기</span>
        </button>
      )}
    </section>
  );
}

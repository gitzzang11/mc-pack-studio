"use client";

import { memo } from "react";
import {
  ChevronDown,
  Download,
  FolderArchive,
  Redo2,
  Settings2,
  Undo2,
} from "lucide-react";
import { BrandLogo } from "@/components/editor/BrandLogo";
import {
  DEFAULT_PACK_FORMAT,
  MINECRAFT_PACK_VERSIONS,
} from "@/lib/pack-versions";
import type { ResourcePackMeta } from "@/types/editor";

const TEXTURE_RESOLUTION_PRESETS = [16, 32, 64, 128, 256, 512, 1024] as const;

interface HeaderBarProps {
  packMeta: ResourcePackMeta | null;
  hasLoadFailed: boolean;
  modifiedCount: number;
  isExporting: boolean;
  canUndo: boolean;
  canRedo: boolean;
  hasSelectedTexture: boolean;
  activeResolutionWidth: number;
  onUndo: () => void;
  onRedo: () => void;
  onChangePackFormat: (nextFormat: number) => void;
  onResizeTexture: (targetWidth: number) => void;
  onOpenSettings: () => void;
  onTriggerUpload: () => void;
  onExportZip: (onlyModified: boolean) => void;
}

export const HeaderBar = memo(function HeaderBar({
  packMeta,
  hasLoadFailed,
  modifiedCount,
  isExporting,
  canUndo,
  canRedo,
  hasSelectedTexture,
  activeResolutionWidth,
  onUndo,
  onRedo,
  onChangePackFormat,
  onResizeTexture,
  onOpenSettings,
  onTriggerUpload,
  onExportZip,
}: HeaderBarProps) {
  const activeFormat = packMeta?.packFormat ?? DEFAULT_PACK_FORMAT;
  const hasCustomFormat = !MINECRAFT_PACK_VERSIONS.some(
    (v) => v.format === activeFormat
  );
  const hasCustomResolution =
    hasSelectedTexture &&
    activeResolutionWidth > 0 &&
    !TEXTURE_RESOLUTION_PRESETS.some((res) => res === activeResolutionWidth);
  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-[#333a45] bg-[#181b21] px-3 py-1.5 select-none lg:flex-nowrap">
      {/* Left: Brand & Loaded Pack Info */}
      <div className="flex items-center gap-2.5 min-w-0">
        <BrandLogo className="h-9 w-9 shrink-0 drop-shadow-sm" />

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold tracking-wide text-slate-100 whitespace-nowrap truncate">
              CraftPixel Studio
            </h1>
            {packMeta?.packFormat !== undefined && (
              <span className="shrink-0 whitespace-nowrap border border-[#333a45] bg-[#0f1115] px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                format {packMeta.packFormat}
              </span>
            )}
          </div>
          <p className="hidden lg:block text-xs text-slate-400 truncate">
            {packMeta
              ? `${packMeta.fileName} · 텍스처 ${packMeta.textureCount}개${
                  packMeta.description ? ` — ${packMeta.description}` : ""
                }`
              : hasLoadFailed
                ? "기본 리소스팩을 불러오지 못했습니다"
                : "기본 리소스팩을 불러오는 중..."}
          </p>
        </div>
      </div>

      {/* Center: History Controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title="실행 취소 (Ctrl+Z)"
          aria-label="실행 취소"
          className="mc-button flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#222730] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2c3340] disabled:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
        >
          <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline">실행 취소</span>
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          title="다시 실행 (Ctrl+Y)"
          aria-label="다시 실행"
          className="mc-button flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#222730] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2c3340] disabled:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
        >
          <Redo2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline">다시 실행</span>
        </button>
      </div>

      {/* Right: Resolution, Version, Settings, Upload & Export Actions */}
      <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0 lg:flex-nowrap">
        {modifiedCount > 0 && (
          <span className="hidden 2xl:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-mono text-xs text-amber-300">
            수정됨 {modifiedCount}개
          </span>
        )}

        <div className="flex shrink-0 items-center gap-1">
          <label
            htmlFor="header-resolution"
            className="hidden xl:inline text-[11px] font-semibold text-slate-400 whitespace-nowrap"
          >
            해상도
          </label>
          <select
            id="header-resolution"
            aria-label="텍스처 해상도 선택 (최근접 픽셀)"
            disabled={!hasSelectedTexture}
            value={hasSelectedTexture && activeResolutionWidth > 0 ? activeResolutionWidth : ""}
            onChange={(event) => {
              const nextWidth = Number(event.target.value);
              if (Number.isFinite(nextWidth) && nextWidth > 0) {
                onResizeTexture(nextWidth);
              }
            }}
            title="가로 픽셀 기준 해상도 선택 (16×16 ~ 1024×1024 최근접 픽셀 변환)"
            className="mc-button bg-[#222730] px-2 py-1.5 font-mono text-xs text-sky-300 hover:bg-[#2c3340] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38bdf8]"
          >
            {!hasSelectedTexture && <option value="">해상도</option>}
            {TEXTURE_RESOLUTION_PRESETS.map((preset) => (
              <option key={preset} value={preset}>
                {preset}×{preset}
              </option>
            ))}
            {hasCustomResolution && (
              <option value={activeResolutionWidth}>
                {activeResolutionWidth}px (원본 비율)
              </option>
            )}
          </select>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <label
            htmlFor="header-mc-version"
            className="hidden xl:inline text-[11px] font-semibold text-slate-400 whitespace-nowrap"
          >
            버전
          </label>
          <select
            id="header-mc-version"
            aria-label="내보낼 마인크래프트 버전 선택 (pack.mcmeta pack_format)"
            disabled={!packMeta}
            value={activeFormat}
            onChange={(event) => onChangePackFormat(Number(event.target.value))}
            title="선택한 마인크래프트 버전에 맞춰 ZIP 내보내기 시 pack.mcmeta의 pack_format을 자동 변환합니다"
            className="mc-button max-w-[168px] bg-[#222730] px-2 py-1.5 font-mono text-xs text-emerald-300 hover:bg-[#2c3340] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
          >
            {MINECRAFT_PACK_VERSIONS.map((preset) => (
              <option key={preset.format} value={preset.format}>
                MC {preset.label}
              </option>
            ))}
            {hasCustomFormat && (
              <option value={activeFormat}>
                사용자 지정 (format {activeFormat})
              </option>
            )}
          </select>
        </div>

        <button
          type="button"
          disabled={!packMeta}
          onClick={onOpenSettings}
          title="pack.mcmeta 버전 및 설명 편집"
          aria-label="팩 설정"
          className="mc-button flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#222730] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2c3340] disabled:opacity-50"
        >
          <Settings2 className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
          <span className="hidden sm:inline">팩 설정</span>
        </button>

        <button
          type="button"
          onClick={onTriggerUpload}
          className="mc-button flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#222730] px-2.5 py-1.5 text-xs font-semibold text-slate-100 hover:bg-[#2c3340] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
        >
          <FolderArchive className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />
          <span>ZIP 열기</span>
        </button>

        <div className="flex shrink-0">
          <button
            type="button"
            onClick={() => onExportZip(false)}
            disabled={!packMeta || isExporting}
            title={
              packMeta
                ? "수정된 리소스팩 전체를 .zip으로 내보내기"
                : "먼저 리소스팩(.zip)을 열어주세요"
            }
            className="mc-button flex shrink-0 items-center gap-1.5 whitespace-nowrap bg-[#16a34a] px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#22c55e] disabled:bg-[#222730] disabled:text-slate-500 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{isExporting ? "ZIP 압축 중..." : "ZIP 내보내기"}</span>
          </button>
          <button
            type="button"
            popoverTarget="export-menu"
            disabled={!packMeta || isExporting}
            aria-label="내보내기 방식 선택"
            title="내보내기 방식 선택"
            className="mc-button -ml-0.5 bg-[#16a34a] px-1.5 text-slate-950 hover:bg-[#22c55e] disabled:bg-[#222730] disabled:text-slate-500 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
          >
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </button>
          <div
            id="export-menu"
            popover="auto"
            className="mc-panel fixed inset-auto top-14 right-3 m-0 w-72 bg-[#181b21] p-1.5 text-xs text-slate-100 shadow-2xl"
          >
            <button
              type="button"
              popoverTarget="export-menu"
              popoverTargetAction="hide"
              onClick={() => onExportZip(false)}
              className="block w-full px-2.5 py-2 text-left hover:bg-[#222730]"
            >
              <span className="block font-semibold">전체 팩 내보내기</span>
              <span className="mt-0.5 block text-[11px] text-slate-400">
                수정하지 않은 파일까지 모두 포함합니다.
              </span>
            </button>
            <button
              type="button"
              popoverTarget="export-menu"
              popoverTargetAction="hide"
              disabled={modifiedCount === 0}
              onClick={() => onExportZip(true)}
              className="block w-full px-2.5 py-2 text-left hover:bg-[#222730] disabled:opacity-50"
            >
              <span className="block font-semibold">
                수정한 파일만 내보내기 ({modifiedCount}개)
              </span>
              <span className="mt-0.5 block text-[11px] text-slate-400">
                게임 기본 텍스처 위에 얹어 쓰는 가벼운 팩입니다.
              </span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
});

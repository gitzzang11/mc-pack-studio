"use client";

import { memo } from "react";
import {
  Download,
  FolderArchive,
  Redo2,
  Settings2,
  Undo2,
} from "lucide-react";
import { BrandLogo } from "@/components/editor/BrandLogo";
import { MINECRAFT_PACK_VERSIONS } from "@/lib/pack-versions";
import type { ResourcePackMeta } from "@/types/editor";

interface HeaderBarProps {
  packMeta: ResourcePackMeta | null;
  modifiedCount: number;
  isExporting: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onChangePackFormat: (nextFormat: number) => void;
  onOpenSettings: () => void;
  onTriggerUpload: () => void;
  onExportZip: () => void;
}

export const HeaderBar = memo(function HeaderBar({
  packMeta,
  modifiedCount,
  isExporting,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onChangePackFormat,
  onOpenSettings,
  onTriggerUpload,
  onExportZip,
}: HeaderBarProps) {
  const activeFormat = packMeta?.packFormat ?? 46;
  const hasCustomFormat = !MINECRAFT_PACK_VERSIONS.some(
    (v) => v.format === activeFormat
  );
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b-2 border-[#333a45] bg-[#181b21] px-4 select-none">
      {/* Left: Brand & Loaded Pack Info */}
      <div className="flex items-center gap-3 min-w-0">
        <BrandLogo className="h-9 w-9 shrink-0 drop-shadow-sm" />

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-sm font-bold tracking-wide text-slate-100 truncate">
              CraftPixel Studio
            </h1>
            {packMeta?.packFormat !== undefined && (
              <span className="border border-[#333a45] bg-[#0f1115] px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                format {packMeta.packFormat}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 truncate">
            {packMeta
              ? `${packMeta.fileName} · 텍스처 ${packMeta.textureCount}개${
                  packMeta.description ? ` — ${packMeta.description}` : ""
                }`
              : "기본 리소스팩을 불러오는 중..."}
          </p>
        </div>
      </div>

      {/* Center: History Controls */}
      <div className="hidden md:flex items-center gap-1.5">
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title="실행 취소 (Ctrl+Z)"
          className="mc-button flex items-center gap-1.5 bg-[#222730] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2c3340] disabled:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
        >
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>실행 취소</span>
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          title="다시 실행 (Ctrl+Y)"
          className="mc-button flex items-center gap-1.5 bg-[#222730] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2c3340] disabled:text-slate-500 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
        >
          <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>다시 실행</span>
        </button>
      </div>

      {/* Right: Settings, Upload & Export Actions */}
      <div className="flex items-center gap-2">
        {modifiedCount > 0 && (
          <span className="hidden xl:inline-flex items-center gap-1.5 border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 font-mono text-xs text-amber-300">
            수정됨 {modifiedCount}개
          </span>
        )}

        <div className="flex items-center gap-1.5">
          <label
            htmlFor="header-mc-version"
            className="hidden lg:inline text-[11px] font-semibold text-slate-400 whitespace-nowrap"
          >
            대상 버전
          </label>
          <select
            id="header-mc-version"
            aria-label="내보낼 마인크래프트 버전 선택 (pack.mcmeta pack_format)"
            disabled={!packMeta}
            value={activeFormat}
            onChange={(event) => onChangePackFormat(Number(event.target.value))}
            title="선택한 마인크래프트 버전에 맞춰 ZIP 내보내기 시 pack.mcmeta의 pack_format을 자동 변환합니다"
            className="mc-button bg-[#222730] px-2 py-1.5 font-mono text-xs text-emerald-300 hover:bg-[#2c3340] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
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
          className="mc-button flex items-center gap-1.5 bg-[#222730] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2c3340] disabled:opacity-50"
        >
          <Settings2 className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          <span className="hidden sm:inline">팩 설정</span>
        </button>

        <button
          type="button"
          onClick={onTriggerUpload}
          className="mc-button flex items-center gap-2 bg-[#222730] px-3 py-1.5 text-xs font-semibold text-slate-100 hover:bg-[#2c3340] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
        >
          <FolderArchive className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <span>ZIP 열기</span>
        </button>

        <button
          type="button"
          onClick={onExportZip}
          disabled={!packMeta || isExporting}
          title={
            packMeta
              ? "수정된 리소스팩을 .zip으로 내보내기"
              : "먼저 리소스팩(.zip)을 열어주세요"
          }
          className="mc-button flex items-center gap-2 bg-[#16a34a] px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-[#22c55e] disabled:bg-[#222730] disabled:text-slate-500 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{isExporting ? "ZIP 압축 중..." : "ZIP 내보내기"}</span>
        </button>
      </div>
    </header>
  );
});

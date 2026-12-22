"use client";

import { memo, useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  File as FileIcon,
  FileImage,
  Folder,
  FolderOpen,
  FolderTree,
  LayoutGrid,
  RotateCcw,
  Search,
  Upload,
} from "lucide-react";
import {
  FOLDER_KO_LABELS,
  getSubCategoriesForFilter,
  type TextureCatalogItem,
} from "@/lib/ko-catalog";
import type { FileTreeNode, PackFilter, SidebarBrowseMode } from "@/types/editor";

interface FileTreeSidebarProps {
  isDrawerOpen: boolean;
  hasLoadFailed: boolean;
  onRetryLoad: () => void;
  tree: FileTreeNode[];
  catalogItems: TextureCatalogItem[];
  catalogMap: Map<string, TextureCatalogItem>;
  selectedPath: string | null;
  modifiedPaths: Set<string>;
  thumbnailUrls: Map<string, string>;
  searchQuery: string;
  activeFilter: PackFilter;
  activeSubCategory: string;
  browseMode: SidebarBrowseMode;
  isDefaultPack: boolean;
  vanillaVersion: string;
  availableVanillaVersions: string[];
  isLoading: boolean;
  packKey: string;
  onSearchChange: (query: string) => void;
  onFilterChange: (filter: PackFilter) => void;
  onSubCategoryChange: (subId: string) => void;
  onBrowseModeChange: (mode: SidebarBrowseMode) => void;
  onSelectFile: (node: FileTreeNode) => void;
  onSelectTexturePath: (path: string) => void;
  onRequestThumbnail: (path: string) => void;
  onFileUpload: (file: File) => void;
  onSelectVanillaVersion: (version: string) => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

const FILTER_TABS: { id: PackFilter; label: string }[] = [
  { id: "all", label: "전체" },
  { id: "block", label: "블록" },
  { id: "item", label: "아이템" },
  { id: "other", label: "기타" },
  { id: "modified", label: "수정" },
];

interface TextureRowProps {
  path: string;
  fileName: string;
  koreanName: string;
  isSelected: boolean;
  isModified: boolean;
  thumbUrl: string | undefined;
  paddingLeftPx: number;
  onSelect: () => void;
  onRequestThumbnail: (path: string) => void;
}

function TextureRow({
  path,
  fileName,
  koreanName,
  isSelected,
  isModified,
  thumbUrl,
  paddingLeftPx,
  onSelect,
  onRequestThumbnail,
}: TextureRowProps) {
  useEffect(() => {
    if (!thumbUrl) {
      onRequestThumbnail(path);
    }
  }, [onRequestThumbnail, path, thumbUrl]);

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={isSelected ? "true" : undefined}
      style={{ paddingLeft: `${paddingLeftPx}px` }}
      className={`flex w-full items-center justify-between gap-2 py-1.5 pr-2 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e] ${
        isSelected
          ? "border-l-2 border-[#22c55e] bg-[#22c55e]/20 text-emerald-100"
          : "text-slate-200 hover:bg-[#222730]"
      }`}
    >
      <span className="flex min-w-0 items-center gap-2">
        {thumbUrl ? (
          <span className="alpha-checkerboard flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden border border-[#333a45]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={thumbUrl}
              alt=""
              className="h-5 w-5 object-cover object-top pixelated-canvas color-critical"
            />
          </span>
        ) : (
          <FileImage className="h-5 w-5 shrink-0 text-emerald-400" aria-hidden="true" />
        )}

        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium leading-tight">
            {koreanName}
          </span>
          <span className="block truncate font-mono text-[10px] text-slate-400">
            {fileName}
          </span>
        </span>
      </span>

      {isModified && (
        <span
          title="수정된 파일"
          className="shrink-0 border border-amber-400/50 bg-amber-400/15 px-1 font-mono text-[10px] font-bold text-amber-300"
        >
          M
        </span>
      )}
    </button>
  );
}

function matchesItemFilters(
  item: TextureCatalogItem,
  query: string,
  filter: PackFilter,
  subCategory: string,
  modifiedPaths: Set<string>
): boolean {
  if (filter === "block" && item.topGroup !== "block") return false;
  if (filter === "item" && item.topGroup !== "item") return false;
  if (filter === "other" && item.topGroup !== "other") return false;
  if (filter === "modified" && !modifiedPaths.has(item.path)) return false;

  if (
    (filter === "block" || filter === "item" || filter === "other") &&
    subCategory !== "all" &&
    item.subCategoryId !== subCategory
  ) {
    return false;
  }

  const trimmed = query.trim().toLowerCase();
  if (trimmed && !item.searchText.includes(trimmed)) {
    return false;
  }

  return true;
}

function filterTreeNodes(
  nodes: FileTreeNode[],
  query: string,
  filter: PackFilter,
  subCategory: string,
  modifiedPaths: Set<string>,
  catalogMap: Map<string, TextureCatalogItem>
): FileTreeNode[] {
  const trimmed = query.trim().toLowerCase();
  const hasFilter =
    trimmed.length > 0 || filter !== "all" || subCategory !== "all";
  if (!hasFilter) return nodes;

  const result: FileTreeNode[] = [];

  for (const node of nodes) {
    if (node.isDirectory) {
      const filteredChildren = filterTreeNodes(
        node.children,
        query,
        filter,
        subCategory,
        modifiedPaths,
        catalogMap
      );
      if (filteredChildren.length > 0) {
        result.push({
          ...node,
          children: filteredChildren,
        });
      }
      continue;
    }

    if (node.isTexture) {
      const cat = catalogMap.get(node.path);
      if (
        cat &&
        matchesItemFilters(cat, query, filter, subCategory, modifiedPaths)
      ) {
        result.push(node);
      }
      continue;
    }

    if (
      filter === "all" &&
      subCategory === "all" &&
      (!trimmed || node.name.toLowerCase().includes(trimmed))
    ) {
      result.push(node);
    }
  }

  return result;
}

interface TreeItemProps {
  node: FileTreeNode;
  depth: number;
  selectedPath: string | null;
  modifiedPaths: Set<string>;
  thumbnailUrls: Map<string, string>;
  catalogMap: Map<string, TextureCatalogItem>;
  defaultExpandAll: boolean;
  onSelectFile: (node: FileTreeNode) => void;
  onRequestThumbnail: (path: string) => void;
}

function TreeItem({
  node,
  depth,
  selectedPath,
  modifiedPaths,
  thumbnailUrls,
  catalogMap,
  defaultExpandAll,
  onSelectFile,
  onRequestThumbnail,
}: TreeItemProps) {
  const [expanded, setExpanded] = useState(
    () =>
      defaultExpandAll ||
      depth < 3 ||
      (selectedPath ? selectedPath.startsWith(`${node.path}/`) : false)
  );

  const isSelected = selectedPath === node.path;
  const isModified = modifiedPaths.has(node.path);

  if (node.isDirectory) {
    const displayFolderName = FOLDER_KO_LABELS[node.name] ?? node.name;

    return (
      <li>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          style={{ paddingLeft: `${depth * 12 + 8}px` }}
          className="flex w-full items-center gap-1.5 py-1.5 pr-2 text-left text-xs text-slate-300 hover:bg-[#222730] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e]"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
          )}
          {expanded ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          )}
          <span className="truncate font-medium">{displayFolderName}</span>
        </button>

        {expanded && node.children.length > 0 && (
          <ul role="group">
            {node.children.map((child) => (
              <TreeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedPath={selectedPath}
                modifiedPaths={modifiedPaths}
                thumbnailUrls={thumbnailUrls}
                catalogMap={catalogMap}
                defaultExpandAll={defaultExpandAll}
                onSelectFile={onSelectFile}
                onRequestThumbnail={onRequestThumbnail}
              />
            ))}
          </ul>
        )}
      </li>
    );
  }

  if (node.isTexture) {
    const info = catalogMap.get(node.path);
    return (
      <li>
        <TextureRow
          path={node.path}
          fileName={node.name}
          koreanName={info?.koreanName ?? node.name.replace(/\.png$/i, "")}
          isSelected={isSelected}
          isModified={isModified}
          thumbUrl={thumbnailUrls.get(node.path)}
          paddingLeftPx={depth * 12 + 16}
          onSelect={() => onSelectFile(node)}
          onRequestThumbnail={onRequestThumbnail}
        />
      </li>
    );
  }

  return (
    <li>
      <button
        type="button"
        onClick={() => onSelectFile(node)}
        aria-current={isSelected ? "true" : undefined}
        style={{ paddingLeft: `${depth * 12 + 20}px` }}
        className={`flex w-full items-center justify-between gap-2 py-1 pr-2 text-left text-xs transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#22c55e] ${
          isSelected
            ? "border-l-2 border-[#22c55e] bg-[#22c55e]/20 text-emerald-200"
            : "text-slate-400 hover:bg-[#222730]/60"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <FileIcon className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <span className="truncate font-mono text-[11.5px]">{node.name}</span>
        </span>
      </button>
    </li>
  );
}

interface CategoryGroupSectionProps {
  groupId: string;
  label: string;
  items: TextureCatalogItem[];
  defaultOpen: boolean;
  selectedPath: string | null;
  modifiedPaths: Set<string>;
  thumbnailUrls: Map<string, string>;
  onSelectTexturePath: (path: string) => void;
  onRequestThumbnail: (path: string) => void;
}

function CategoryGroupSection({
  label,
  items,
  defaultOpen,
  selectedPath,
  modifiedPaths,
  thumbnailUrls,
  onSelectTexturePath,
  onRequestThumbnail,
}: CategoryGroupSectionProps) {
  const [expanded, setExpanded] = useState(defaultOpen);

  return (
    <section className="border-b border-[#252a34]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between bg-[#14171d] px-3 py-1.5 text-left text-xs font-semibold text-slate-200 hover:bg-[#1e232c]"
      >
        <span className="flex items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
          )}
          <span>{label}</span>
        </span>
        <span className="font-mono text-[10px] text-slate-400">
          {items.length}
        </span>
      </button>

      {expanded && (
        <ul className="py-0.5">
          {items.map((item) => (
            <li key={item.path}>
              <TextureRow
                path={item.path}
                fileName={item.name}
                koreanName={item.koreanName}
                isSelected={selectedPath === item.path}
                isModified={modifiedPaths.has(item.path)}
                thumbUrl={thumbnailUrls.get(item.path)}
                paddingLeftPx={12}
                onSelect={() => onSelectTexturePath(item.path)}
                onRequestThumbnail={onRequestThumbnail}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export const FileTreeSidebar = memo(function FileTreeSidebar({
  isDrawerOpen,
  hasLoadFailed,
  onRetryLoad,
  tree,
  catalogItems,
  catalogMap,
  selectedPath,
  modifiedPaths,
  thumbnailUrls,
  searchQuery,
  activeFilter,
  activeSubCategory,
  browseMode,
  isDefaultPack,
  vanillaVersion,
  availableVanillaVersions,
  isLoading,
  packKey,
  onSearchChange,
  onFilterChange,
  onSubCategoryChange,
  onBrowseModeChange,
  onSelectFile,
  onSelectTexturePath,
  onRequestThumbnail,
  onFileUpload,
  onSelectVanillaVersion,
  fileInputRef,
}: FileTreeSidebarProps) {
  const [isDragging, setIsDragging] = useState(false);

  const subCategories = useMemo(
    () => getSubCategoriesForFilter(activeFilter),
    [activeFilter]
  );

  const filteredCatalog = useMemo(() => {
    const list = catalogItems.filter((item) =>
      matchesItemFilters(
        item,
        searchQuery,
        activeFilter,
        activeSubCategory,
        modifiedPaths
      )
    );
    list.sort((a, b) => a.koreanName.localeCompare(b.koreanName, "ko"));
    return list;
  }, [activeFilter, activeSubCategory, catalogItems, modifiedPaths, searchQuery]);

  const groupedCatalog = useMemo(() => {
    const groups = new Map<string, { label: string; items: TextureCatalogItem[] }>();

    for (const item of filteredCatalog) {
      const groupKey = `${item.topGroup}:${item.subCategoryId}`;
      const prefix =
        activeFilter === "all" || activeFilter === "modified"
          ? item.topGroup === "block"
            ? "블록 · "
            : item.topGroup === "item"
              ? "아이템 · "
              : ""
          : "";
      const existing = groups.get(groupKey);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(groupKey, {
          label: `${prefix}${item.subCategoryLabel}`,
          items: [item],
        });
      }
    }

    return Array.from(groups.entries()).map(([id, value]) => ({
      id,
      ...value,
    }));
  }, [activeFilter, filteredCatalog]);

  const filteredTree = useMemo(
    () =>
      browseMode === "tree"
        ? filterTreeNodes(
            tree,
            searchQuery,
            activeFilter,
            activeSubCategory,
            modifiedPaths,
            catalogMap
          )
        : [],
    [
      activeFilter,
      activeSubCategory,
      browseMode,
      catalogMap,
      modifiedPaths,
      searchQuery,
      tree,
    ]
  );

  const isSearching = searchQuery.trim().length > 0;
  const defaultExpandAll =
    isSearching || activeFilter !== "all" || activeSubCategory !== "all";
  // 필터가 바뀌면 기본 펼침 상태로 다시 시작하고, 그 안에서는 사용자가 접은 상태를 유지
  const listKey = `${packKey}:${activeFilter}:${activeSubCategory}:${isSearching}`;

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isLoading) return;
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onFileUpload(file);
    }
  };

  return (
    <aside
      aria-label="리소스팩 텍스처 브라우저"
      className={`flex w-80 max-w-[85vw] shrink-0 flex-col border-r-2 border-[#333a45] bg-[#181b21] max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-50 ${
        isDrawerOpen ? "" : "max-lg:hidden"
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,application/zip"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            onFileUpload(file);
          }
          event.target.value = "";
        }}
      />

      {/* ZIP Dropzone Card */}
      <div className="border-b-2 border-[#333a45] p-2.5">
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center gap-1 border-2 border-dashed p-2 text-center transition-colors ${
            isDragging
              ? "border-[#22c55e] bg-[#22c55e]/10"
              : "border-[#4b5563] bg-[#13161b]"
          }`}
        >
          <div className="flex items-center gap-1.5">
            <Upload className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-200">
              {isLoading ? (
                "리소스팩 불러오는 중..."
              ) : (
                <>
                  커스텀 팩 <span className="font-mono text-emerald-400">.zip</span> 드롭
                </>
              )}
            </p>
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => fileInputRef.current?.click()}
              className="border border-[#4b5563] bg-[#222730] px-2.5 py-0.5 text-[11px] font-medium text-slate-200 hover:bg-[#2c3340] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22c55e]"
            >
              {isLoading ? "로딩 중..." : "ZIP 불러오기"}
            </button>

            {!isDefaultPack && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => onSelectVanillaVersion(vanillaVersion)}
                title="실제 마인크래프트 기본 리소스팩으로 돌아가기"
                className="flex items-center gap-1 border border-[#333a45] bg-[#181b21] px-2 py-0.5 text-[11px] text-slate-300 hover:bg-[#222730]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>바닐라 팩</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Search & Category Filter Tabs */}
      <div className="flex flex-col gap-2 border-b border-[#333a45] px-3 py-2">
        <label htmlFor="texture-search" className="sr-only">
          한글 또는 영문 텍스처 검색
        </label>
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="texture-search"
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="한글·영문 검색 (예: 다이아몬드 검, 제작대)"
            className="w-full border border-[#333a45] bg-[#0f1115] py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#22c55e] focus:outline-none"
          />
        </div>

        {/* Top Group Tabs */}
        <div className="grid grid-cols-5 gap-1" role="group" aria-label="텍스처 대분류">
          {FILTER_TABS.map((tab) => {
            const isActive = activeFilter === tab.id;
            const label =
              tab.id === "modified" && modifiedPaths.size > 0
                ? `${tab.label}(${modifiedPaths.size})`
                : tab.label;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  onFilterChange(tab.id);
                  onSubCategoryChange("all");
                }}
                className={`border py-1 text-[11px] font-medium transition-colors ${
                  isActive
                    ? "border-[#22c55e] bg-[#22c55e]/15 text-emerald-300"
                    : "border-[#333a45] bg-[#13161b] text-slate-400 hover:text-slate-200"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Sub-category Chips */}
        {subCategories.length > 0 && (
          <div
            className="flex flex-wrap gap-1"
            role="group"
            aria-label="세부 분류"
          >
            {subCategories.map((sub) => {
              const isSelected = activeSubCategory === sub.id;
              return (
                <button
                  key={sub.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSubCategoryChange(sub.id)}
                  className={`border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                    isSelected
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-[#333a45] bg-[#0f1115] text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {sub.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Section Header + Browse Mode + Vanilla Version Switcher */}
      <div className="flex items-center justify-between gap-1.5 border-b border-[#333a45] bg-[#13161b] px-2.5 py-1.5">
        <div
          role="group"
          aria-label="목록 보기 방식"
          className="flex items-center border border-[#333a45] bg-[#0f1115]"
        >
          <button
            type="button"
            aria-pressed={browseMode === "category"}
            onClick={() => onBrowseModeChange("category")}
            className={`flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium ${
              browseMode === "category"
                ? "bg-[#22c55e]/20 text-emerald-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <LayoutGrid className="h-3 w-3" aria-hidden="true" />
            <span>분류별</span>
          </button>
          <button
            type="button"
            aria-pressed={browseMode === "tree"}
            onClick={() => onBrowseModeChange("tree")}
            className={`flex items-center gap-1 border-l border-[#333a45] px-1.5 py-0.5 text-[10px] font-medium ${
              browseMode === "tree"
                ? "bg-[#22c55e]/20 text-emerald-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <FolderTree className="h-3 w-3" aria-hidden="true" />
            <span>폴더별</span>
          </button>
        </div>

        {isDefaultPack && availableVanillaVersions.length > 0 ? (
          <label className="flex items-center">
            <span className="sr-only">마인크래프트 바닐라 버전</span>
            <select
              value={vanillaVersion}
              disabled={isLoading}
              onChange={(event) => onSelectVanillaVersion(event.target.value)}
              className="border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300 focus:outline-none"
            >
              {availableVanillaVersions.map((ver) => (
                <option key={ver} value={ver} className="bg-[#181b21] text-slate-100">
                  MC {ver}
                </option>
              ))}
            </select>
          </label>
        ) : isDefaultPack ? null : (
          <span className="border border-sky-500/40 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
            커스텀 팩
          </span>
        )}
      </div>

      {/* Main List */}
      <div className="flex-1 overflow-y-auto">
        {hasLoadFailed ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-xs text-slate-300">
            <p>
              기본 리소스팩을 불러오지 못했습니다. 다시 시도하거나 가지고 있는 ZIP을
              열어 주세요.
            </p>
            <button
              type="button"
              disabled={isLoading}
              onClick={onRetryLoad}
              className="mc-button flex items-center gap-1.5 bg-[#222730] px-3 py-1.5 font-semibold text-emerald-300 hover:bg-[#2c3340] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isLoading ? "불러오는 중..." : "다시 시도"}</span>
            </button>
          </div>
        ) : isLoading && tree.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6 text-center font-mono text-xs text-slate-400">
            공식 마인크래프트 리소스팩 및 한국어 사전 로딩 중...
          </div>
        ) : browseMode === "category" ? (
          groupedCatalog.length > 0 ? (
            <div key={listKey}>
              {groupedCatalog.map((group, idx) => (
                <CategoryGroupSection
                  key={group.id}
                  groupId={group.id}
                  label={group.label}
                  items={group.items}
                  defaultOpen={
                    defaultExpandAll ||
                    idx === 0 ||
                    group.items.some((it) => it.path === selectedPath)
                  }
                  selectedPath={selectedPath}
                  modifiedPaths={modifiedPaths}
                  thumbnailUrls={thumbnailUrls}
                  onSelectTexturePath={onSelectTexturePath}
                  onRequestThumbnail={onRequestThumbnail}
                />
              ))}
            </div>
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-xs text-slate-400">
              조건에 맞는 아이템이나 블록이 없습니다.
            </div>
          )
        ) : filteredTree.length > 0 ? (
          <ul key={listKey} role="tree" aria-label="리소스팩 디렉터리 구조" className="py-1">
            {filteredTree.map((node) => (
              <TreeItem
                key={node.path}
                node={node}
                depth={0}
                selectedPath={selectedPath}
                modifiedPaths={modifiedPaths}
                thumbnailUrls={thumbnailUrls}
                catalogMap={catalogMap}
                defaultExpandAll={defaultExpandAll}
                onSelectFile={onSelectFile}
                onRequestThumbnail={onRequestThumbnail}
              />
            ))}
          </ul>
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-center text-xs text-slate-400">
            조건에 맞는 파일이 없습니다.
          </div>
        )}
      </div>
    </aside>
  );
});

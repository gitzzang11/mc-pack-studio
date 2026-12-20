"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type JSZip from "jszip";
import { FileTreeSidebar } from "@/components/editor/FileTreeSidebar";
import { HeaderBar } from "@/components/editor/HeaderBar";
import { ImageAdjustDialog } from "@/components/editor/ImageAdjustDialog";
import { PackSettingsDialog } from "@/components/editor/PackSettingsDialog";
import { PixelCanvasArea } from "@/components/editor/PixelCanvasArea";
import { StatusBar } from "@/components/editor/StatusBar";
import { ToolPanel } from "@/components/editor/ToolPanel";
import { usePixelEditor, type HoveredFaceInfo } from "@/hooks/usePixelEditor";
import { fetchRealVanillaResourcePack } from "@/lib/default-pack";
import { loadImageFromBlob } from "@/lib/pixel-utils";
import {
  buildOriginalSheetContourGuide,
  getSheetUvGuideRegions,
  type SheetContourGuide,
  type SheetUvGuideRegion,
} from "@/lib/sheet-guide";
import {
  buildTextureCatalogItem,
  type TextureCatalogItem,
} from "@/lib/ko-catalog";
import {
  buildEditedZipFileName,
  downloadZipBlob,
  exportResourcePackZip,
  parseResourcePackZip,
  updatePackMcmetaInZip,
} from "@/lib/zip-handler";
import type {
  CanvasTransformMode,
  CanvasViewMode,
  CursorPosition,
  EditorTool,
  FileTreeNode,
  PackFilter,
  ResourcePackMeta,
  SidebarBrowseMode,
} from "@/types/editor";

function collectTexturePaths(
  nodes: FileTreeNode[],
  out: string[] = []
): string[] {
  for (const node of nodes) {
    if (!node.isDirectory && node.isTexture) {
      out.push(node.path);
    } else if (node.isDirectory) {
      collectTexturePaths(node.children, out);
    }
  }
  return out;
}

function findVanillaReferenceEntry(
  vanillaZip: JSZip | null,
  selectedPath: string
): JSZip.JSZipObject | null {
  if (!vanillaZip) return null;
  const direct = vanillaZip.file(selectedPath);
  if (direct) return direct;

  // 구버전(1.8~1.12 blocks/items) 및 방어구 경로(models/armor <-> entity/equipment) 호환 매핑
  const normalizedBlockItem = selectedPath
    .replace("/textures/blocks/", "/textures/block/")
    .replace("/textures/items/", "/textures/item/");
  if (normalizedBlockItem !== selectedPath) {
    const found = vanillaZip.file(normalizedBlockItem);
    if (found) return found;
  }

  const armorMatch = selectedPath.match(
    /\/models\/armor\/([^/]+)_layer_([12])\.png$/i
  );
  if (armorMatch) {
    const rawMat = armorMatch[1].toLowerCase();
    const eqMat =
      rawMat === "golden"
        ? "gold"
        : rawMat === "turtle"
          ? "turtle_scute"
          : rawMat;
    const folder = armorMatch[2] === "2" ? "humanoid_leggings" : "humanoid";
    return vanillaZip.file(
      `assets/minecraft/textures/entity/equipment/${folder}/${eqMat}.png`
    );
  }

  return null;
}

export function ResourcePackEditor() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const thumbUrlsRef = useRef<Map<string, string>>(new Map());
  const thumbLoadingRef = useRef<Set<string>>(new Set());
  const zipRef = useRef<JSZip | null>(null);

  const [zipInstance, setZipInstance] = useState<JSZip | null>(null);
  const [vanillaZipInstance, setVanillaZipInstance] = useState<JSZip | null>(
    null
  );
  const [packMeta, setPackMeta] = useState<ResourcePackMeta | null>(null);
  const [isDefaultPack, setIsDefaultPack] = useState(true);
  const [vanillaVersion, setVanillaVersion] = useState("1.21.4");
  const [availableVanillaVersions, setAvailableVanillaVersions] = useState<
    string[]
  >([]);
  const [packKey, setPackKey] = useState("vanilla");
  const [tree, setTree] = useState<FileTreeNode[]>([]);
  const [thumbnailUrls, setThumbnailUrls] = useState<Map<string, string>>(
    () => new Map()
  );
  const [isLoadingZip, setIsLoadingZip] = useState(true);
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [adjustSource, setAdjustSource] = useState<HTMLCanvasElement | null>(
    null
  );

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [modifiedTextures, setModifiedTextures] = useState<Map<string, Blob>>(
    () => new Map()
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<PackFilter>("all");
  const [activeSubCategory, setActiveSubCategory] = useState("all");
  const [browseMode, setBrowseMode] = useState<SidebarBrowseMode>("category");
  const [koLang, setKoLang] = useState<Record<string, string>>({});
  const [activeTool, setActiveTool] = useState<EditorTool>("pen");
  const [brushSize, setBrushSize] = useState(1);
  const [activeColor, setActiveColor] = useState("#5e9e34");
  const [recentColors, setRecentColors] = useState<string[]>([
    "#5e9e34",
    "#4aeddb",
    "#facc15",
    "#c9332b",
  ]);
  const [singleZoom, setSingleZoom] = useState(24);
  const [netZoom, setNetZoom] = useState(8);
  const [preferredBlockView, setPreferredBlockView] =
    useState<CanvasViewMode>("net");
  const [showGrid, setShowGrid] = useState(true);
  const [showSheetGuide, setShowSheetGuide] = useState(false);
  const [sheetGuideState, setSheetGuideState] = useState<{
    path: string;
    contourGuide: SheetContourGuide | null;
    uvRegions: SheetUvGuideRegion[];
  } | null>(null);
  const [cursorPos, setCursorPos] = useState<CursorPosition | null>(null);
  const [hoveredFace, setHoveredFace] = useState<HoveredFaceInfo | null>(null);
  const [statusSize, setStatusSize] = useState({ width: 16, height: 16 });
  const [notice, setNotice] = useState<{
    tone: "info" | "error";
    text: string;
  } | null>(null);

  const clearThumbnailUrls = useCallback(() => {
    for (const url of thumbUrlsRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    thumbUrlsRef.current.clear();
    thumbLoadingRef.current.clear();
    setThumbnailUrls(new Map());
  }, []);

  const requestThumbnail = useCallback((path: string) => {
    if (thumbUrlsRef.current.has(path) || thumbLoadingRef.current.has(path)) {
      return;
    }
    const zip = zipRef.current;
    if (!zip) return;

    const entry = zip.file(path);
    if (!entry) return;

    thumbLoadingRef.current.add(path);
    void entry
      .async("blob")
      .then((blob) => {
        if (zipRef.current !== zip) return;
        const url = URL.createObjectURL(blob);
        thumbUrlsRef.current.set(path, url);
        setThumbnailUrls(new Map(thumbUrlsRef.current));
      })
      .finally(() => {
        thumbLoadingRef.current.delete(path);
      });
  }, []);

  const applyLoadedPack = useCallback(
    (
      zip: JSZip,
      meta: ResourcePackMeta,
      nextTree: FileTreeNode[],
      firstTexturePath: string | null,
      isDefault: boolean,
      keyPrefix: string
    ) => {
      clearThumbnailUrls();
      zipRef.current = zip;
      setZipInstance(zip);
      setPackMeta(meta);
      setIsDefaultPack(isDefault);
      setTree(nextTree);
      setModifiedTextures(new Map());
      setPackKey(`${keyPrefix}-${Date.now()}`);
      setSearchQuery("");
      setActiveFilter("all");
      setActiveSubCategory("all");
      setSelectedPath(firstTexturePath);
    },
    [clearThumbnailUrls]
  );

  const loadVanillaPack = useCallback(
    async (targetVersion?: string) => {
      setIsLoadingZip(true);
      setNotice(null);

      try {
        const [vanilla, koRes] = await Promise.all([
          fetchRealVanillaResourcePack(targetVersion),
          fetch(
            `/api/ko-lang${
              targetVersion ? `?version=${encodeURIComponent(targetVersion)}` : ""
            }`
          ).catch(() => null),
        ]);

        if (koRes && koRes.ok) {
          const koPayload = (await koRes.json()) as {
            translations?: Record<string, string>;
          };
          if (koPayload.translations) {
            setKoLang(koPayload.translations);
          }
        }

        setVanillaVersion(vanilla.version);
        setAvailableVanillaVersions(vanilla.availableVersions);
        setVanillaZipInstance(vanilla.zip);
        applyLoadedPack(
          vanilla.zip,
          vanilla.meta,
          vanilla.tree,
          vanilla.firstTexturePath,
          true,
          `vanilla-${vanilla.version}`
        );
        setNotice({
          tone: "info",
          text: `Minecraft ${vanilla.version} 공식 기본 리소스팩 로드 완료 (${
            vanilla.source === "local-minecraft"
              ? "로컬 .minecraft JAR"
              : "Mojang 공식 서버"
          } · 텍스처 ${vanilla.meta.textureCount}개).`,
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "실제 마인크래프트 기본 리소스팩을 불러오는 중 오류가 발생했습니다.";
        setNotice({ tone: "error", text: message });
      } finally {
        setIsLoadingZip(false);
      }
    },
    [applyLoadedPack]
  );

  // 최초 진입 시 실제 마인크래프트 공식 기본 리소스팩 + 공식 한국어 사전 자동 로드
  useEffect(() => {
    let cancelled = false;

    Promise.all([
      fetchRealVanillaResourcePack(),
      fetch("/api/ko-lang")
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
    ])
      .then(([vanilla, koPayload]) => {
        if (cancelled) return;
        if (
          koPayload &&
          typeof koPayload === "object" &&
          "translations" in koPayload &&
          koPayload.translations
        ) {
          setKoLang(koPayload.translations as Record<string, string>);
        }
        setVanillaVersion(vanilla.version);
        setAvailableVanillaVersions(vanilla.availableVersions);
        setVanillaZipInstance(vanilla.zip);
        applyLoadedPack(
          vanilla.zip,
          vanilla.meta,
          vanilla.tree,
          vanilla.firstTexturePath,
          true,
          `vanilla-${vanilla.version}`
        );
        setNotice({
          tone: "info",
          text: `Minecraft ${vanilla.version} 공식 기본 리소스팩 로드 완료 (${
            vanilla.source === "local-minecraft"
              ? "로컬 .minecraft JAR"
              : "Mojang 공식 서버"
          } · 텍스처 ${vanilla.meta.textureCount}개).`,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message =
          error instanceof Error
            ? error.message
            : "실제 마인크래프트 기본 리소스팩을 불러오는 중 오류가 발생했습니다.";
        setNotice({ tone: "error", text: message });
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingZip(false);
        }
      });

    return () => {
      cancelled = true;
      clearThumbnailUrls();
    };
  }, [applyLoadedPack, clearThumbnailUrls]);

  const recordRecentColor = useCallback((hex: string) => {
    const normalized = hex.toLowerCase();
    setActiveColor(normalized);
    if (!/^#[0-9a-f]{6}$/.test(normalized)) return;
    setRecentColors((prev) =>
      [normalized, ...prev.filter((item) => item !== normalized)].slice(0, 8)
    );
  }, []);

  const canUseNet = Boolean(
    selectedPath && /(^|\/)block\//i.test(selectedPath)
  );
  const activeViewMode: CanvasViewMode = canUseNet
    ? preferredBlockView
    : "single";
  const activeZoom = activeViewMode === "net" ? netZoom : singleZoom;

  const handleZoomChange = useCallback(
    (nextZoom: number) => {
      if (activeViewMode === "net") {
        setNetZoom(nextZoom);
      } else {
        setSingleZoom(nextZoom);
      }
    },
    [activeViewMode]
  );

  const handleCursorMove = useCallback(
    (pos: CursorPosition | null, face?: HoveredFaceInfo | null) => {
      setCursorPos(pos);
      setHoveredFace(face ?? null);
    },
    []
  );

  const handleCommitTextures = useCallback(
    (updates: { path: string; blob: Blob }[]) => {
      if (updates.length === 0) return;

      setModifiedTextures((prev) => {
        const next = new Map(prev);
        for (const item of updates) {
          next.set(item.path, item.blob);
        }
        return next;
      });

      for (const item of updates) {
        const prevUrl = thumbUrlsRef.current.get(item.path);
        if (prevUrl) {
          URL.revokeObjectURL(prevUrl);
        }
        thumbUrlsRef.current.set(item.path, URL.createObjectURL(item.blob));
      }
      setThumbnailUrls(new Map(thumbUrlsRef.current));
    },
    []
  );

  const handleResetSingleTexture = useCallback(
    async (path: string) => {
      setModifiedTextures((prev) => {
        const next = new Map(prev);
        next.delete(path);
        return next;
      });

      if (zipInstance) {
        const entry = zipInstance.file(path);
        if (entry) {
          const blob = await entry.async("blob");
          const prevUrl = thumbUrlsRef.current.get(path);
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          thumbUrlsRef.current.set(path, URL.createObjectURL(blob));
          setThumbnailUrls(new Map(thumbUrlsRef.current));
        }
      }
    },
    [zipInstance]
  );

  const handleEditorSuccess = useCallback((message: string) => {
    setNotice({ tone: "info", text: message });
  }, []);

  const handleEditorError = useCallback((message: string) => {
    setNotice({ tone: "error", text: message });
  }, []);

  const {
    canvasRef,
    canvasSize,
    netFaceSize,
    netSlots,
    layers,
    activeLayerId,
    isLoadingTexture,
    canUndo,
    canRedo,
    livePreviewUrl,
    freeTransform,
    cropRect,
    selectionRect,
    clipboardInfo,
    floatingPaste,
    undo,
    redo,
    applyTransform,
    resizeCurrentTexture,
    importImageToCanvas,
    captureAdjustmentSource,
    applyImageAdjustments,
    startFreeTransform,
    updateFreeTransform,
    applyFreeTransform,
    cancelFreeTransform,
    startCrop,
    updateCropRect,
    applyCrop,
    cancelCrop,
    selectAllPixels,
    clearSelection,
    copySelection,
    cutSelection,
    deleteSelectionPixels,
    pastePixels,
    moveFloatingPaste,
    nudgeFloatingPaste,
    commitPaste,
    cancelPaste,
    addLayer,
    deleteLayer,
    selectLayer,
    toggleLayerVisibility,
    moveLayer,
    reorderLayer,
    changeLayerOpacity,
    rasterizeLayer,
    mergeLayerDown,
    resetCurrentTexture,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerLeave,
  } = usePixelEditor({
    selectedPath,
    viewMode: activeViewMode,
    zipInstance,
    modifiedTextures,
    activeTool,
    activeColor,
    brushSize,
    onPickColor: recordRecentColor,
    onCursorMove: handleCursorMove,
    onCanvasSizeChange: setStatusSize,
    onCommitTextures: handleCommitTextures,
    onResetTexture: (path) => void handleResetSingleTexture(path),
    onSuccess: handleEditorSuccess,
    onError: handleEditorError,
  });

  const activeFaceResolution =
    activeViewMode === "net" ? netFaceSize.width : statusSize.width;
  const maxBrushSize = Math.max(
    32,
    Math.min(512, Math.max(16, activeFaceResolution))
  );

  // 단축키: B(펜), E(지우개), G(채우기), I(스포이드), M(선택), Ctrl+C/X/V/A, Ctrl+Z/Y
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          void redo();
        } else {
          void undo();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        void redo();
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
        if (selectedPath) {
          event.preventDefault();
          void copySelection();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "x") {
        if (selectedPath) {
          event.preventDefault();
          void cutSelection();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") {
        if (selectedPath) {
          event.preventDefault();
          void pastePixels();
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
        if (selectedPath) {
          event.preventDefault();
          setActiveTool("select");
          selectAllPixels();
        }
        return;
      }

      if (floatingPaste) {
        const step = event.shiftKey ? 8 : 1;
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          nudgeFloatingPaste(-step, 0);
          return;
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          nudgeFloatingPaste(step, 0);
          return;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          nudgeFloatingPaste(0, -step);
          return;
        }
        if (event.key === "ArrowDown") {
          event.preventDefault();
          nudgeFloatingPaste(0, step);
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          void commitPaste(false);
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          cancelPaste();
          return;
        }
      }

      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selectionRect &&
        !cropRect &&
        !freeTransform &&
        !floatingPaste
      ) {
        event.preventDefault();
        void deleteSelectionPixels();
        return;
      }

      if (event.key === "Escape" && selectionRect && !cropRect && !freeTransform) {
        event.preventDefault();
        clearSelection();
        return;
      }

      const key = event.key.toLowerCase();
      if (key === "b") setActiveTool("pen");
      if (key === "e") setActiveTool("eraser");
      if (key === "g") setActiveTool("fill");
      if (key === "i") setActiveTool("picker");
      if (key === "m") {
        setActiveTool("select");
        cancelFreeTransform();
        cancelCrop();
      }
      if (key === "v") setActiveTool("transform");
      if (key === "c") {
        setActiveTool("crop");
        cancelFreeTransform();
        cancelPaste();
        startCrop();
      }
      if (event.key === "[") {
        setBrushSize((prev) => {
          const step = prev > 64 ? 16 : prev > 16 ? 4 : 1;
          return Math.max(1, prev - step);
        });
      }
      if (event.key === "]") {
        setBrushSize((prev) => {
          const step = prev >= 64 ? 16 : prev >= 16 ? 4 : 1;
          return Math.min(maxBrushSize, prev + step);
        });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    cancelCrop,
    cancelFreeTransform,
    cancelPaste,
    clearSelection,
    commitPaste,
    copySelection,
    cropRect,
    cutSelection,
    deleteSelectionPixels,
    floatingPaste,
    freeTransform,
    maxBrushSize,
    nudgeFloatingPaste,
    pastePixels,
    redo,
    selectAllPixels,
    selectedPath,
    selectionRect,
    startCrop,
    undo,
  ]);

  const modifiedPaths = useMemo(
    () => new Set(modifiedTextures.keys()),
    [modifiedTextures]
  );

  const { catalogItems, catalogMap } = useMemo(() => {
    const paths = collectTexturePaths(tree);
    const items: TextureCatalogItem[] = [];
    const map = new Map<string, TextureCatalogItem>();

    for (const path of paths) {
      const item = buildTextureCatalogItem(path, koLang);
      items.push(item);
      map.set(path, item);
    }

    return { catalogItems: items, catalogMap: map };
  }, [koLang, tree]);

  const selectedKoreanName = selectedPath
    ? catalogMap.get(selectedPath)?.koreanName ?? null
    : null;
  const hoveredFaceKoreanName = hoveredFace
    ? catalogMap.get(hoveredFace.path)?.koreanName ?? null
    : null;

  const handleUploadZip = useCallback(
    async (file: File) => {
      setIsLoadingZip(true);
      setNotice(null);

      try {
        const parsed = await parseResourcePackZip(file);
        applyLoadedPack(
          parsed.zip,
          parsed.meta,
          parsed.tree,
          parsed.firstTexturePath,
          false,
          parsed.meta.fileName
        );

        setNotice({
          tone: "info",
          text: `"${parsed.meta.fileName}" 로드 완료 (유효 파일 ${parsed.meta.totalFiles}개, PNG 텍스처 ${parsed.meta.textureCount}개).`,
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "리소스팩 ZIP 파일을 파싱하는 중 오류가 발생했습니다.";
        setNotice({ tone: "error", text: message });
      } finally {
        setIsLoadingZip(false);
      }
    },
    [applyLoadedPack]
  );

  const handleSelectFile = useCallback((node: FileTreeNode) => {
    if (node.isDirectory) return;
    if (!node.isTexture) {
      setNotice({
        tone: "info",
        text: `${node.name} — PNG 텍스처 파일만 픽셀 캔버스에서 편집할 수 있습니다.`,
      });
      return;
    }
    setNotice(null);
    setSelectedPath(node.path);
  }, []);

  const handleChangePackFormat = useCallback(
    async (nextFormat: number) => {
      if (!zipInstance || !packMeta) return;
      const desc = packMeta.description ?? "";
      await updatePackMcmetaInZip(zipInstance, nextFormat, desc);
      setPackMeta({
        ...packMeta,
        packFormat: nextFormat,
      });
      setNotice({
        tone: "info",
        text: `대상 버전이 pack_format ${nextFormat}(으)로 변경되었습니다. 내보내기 시 pack.mcmeta에 자동 반영됩니다.`,
      });
    },
    [packMeta, zipInstance]
  );

  const handleSavePackSettings = async (
    nextFormat: number,
    nextDescription: string
  ) => {
    if (!zipInstance || !packMeta) return;
    await updatePackMcmetaInZip(zipInstance, nextFormat, nextDescription);
    setPackMeta({
      ...packMeta,
      packFormat: nextFormat,
      description: nextDescription,
    });
    setNotice({
      tone: "info",
      text: `pack.mcmeta 설정이 업데이트되었습니다 (format ${nextFormat}).`,
    });
  };

  const handleExportZip = useCallback(async () => {
    if (!zipInstance || !packMeta || isExportingZip) return;

    setIsExportingZip(true);
    setNotice(null);

    try {
      const zippedBlob = await exportResourcePackZip(
        zipInstance,
        modifiedTextures,
        {
          packFormat: packMeta.packFormat,
          description: packMeta.description,
        }
      );
      const outputName = buildEditedZipFileName(packMeta.fileName);
      downloadZipBlob(zippedBlob, outputName);

      setNotice({
        tone: "info",
        text: `"${outputName}" 패키징 완료 (수정된 텍스처 ${modifiedTextures.size}개 반영).`,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "리소스팩 ZIP 생성 중 오류가 발생했습니다.";
      setNotice({ tone: "error", text: message });
    } finally {
      setIsExportingZip(false);
    }
  }, [isExportingZip, modifiedTextures, packMeta, zipInstance]);

  const handleUndoClick = useCallback(() => {
    void undo();
  }, [undo]);

  const handleRedoClick = useCallback(() => {
    void redo();
  }, [redo]);

  const handleOpenSettings = useCallback(() => {
    setIsSettingsOpen(true);
  }, []);

  const handleTriggerUpload = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleExportClick = useCallback(() => {
    void handleExportZip();
  }, [handleExportZip]);

  const handleFileUploadSync = useCallback(
    (file: File) => {
      void handleUploadZip(file);
    },
    [handleUploadZip]
  );

  const handleSelectVanillaVersion = useCallback(
    (ver: string) => {
      void loadVanillaPack(ver);
    },
    [loadVanillaPack]
  );

  const handleToggleGrid = useCallback(() => {
    setShowGrid((prev) => !prev);
  }, []);

  const handleToggleSheetGuide = useCallback(() => {
    setShowSheetGuide((prev) => !prev);
  }, []);

  useEffect(() => {
    if (!zipInstance || !selectedPath) return;

    let cancelled = false;
    // 수정된 커스텀 팩을 불러와도 시트 가이드는 바닐라 원본 형태를 기준으로 표시 (바닐라에 없는 파일만 현재 팩 폴백)
    const entry =
      findVanillaReferenceEntry(vanillaZipInstance, selectedPath) ??
      zipInstance.file(selectedPath);
    if (!entry) return;

    void (async () => {
      try {
        const blob = await entry.async("blob");
        if (cancelled) return;
        const origImg = await loadImageFromBlob(blob);
        if (cancelled) return;
        const contourGuide = buildOriginalSheetContourGuide(origImg);
        const uvRegions = getSheetUvGuideRegions(
          selectedPath,
          origImg.naturalWidth,
          origImg.naturalHeight
        );
        if (!cancelled) {
          setSheetGuideState({
            path: selectedPath,
            contourGuide,
            uvRegions,
          });
        }
      } catch {
        if (!cancelled) {
          setSheetGuideState(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedPath, vanillaZipInstance, zipInstance]);

  const activeSheetGuide =
    sheetGuideState && sheetGuideState.path === selectedPath
      ? sheetGuideState
      : null;

  const handleTransformCanvas = useCallback(
    (mode: CanvasTransformMode) => {
      void applyTransform(mode);
    },
    [applyTransform]
  );

  const handleResetTextureClick = useCallback(() => {
    void resetCurrentTexture();
  }, [resetCurrentTexture]);

  const handleSelectTexturePath = useCallback((path: string) => {
    setNotice(null);
    setSelectedPath(path);
  }, []);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0f1115] text-slate-100">
      <HeaderBar
        packMeta={packMeta}
        modifiedCount={modifiedPaths.size}
        isExporting={isExportingZip}
        canUndo={canUndo}
        canRedo={canRedo}
        hasSelectedTexture={Boolean(selectedPath)}
        activeResolutionWidth={
          activeViewMode === "net" ? netFaceSize.width : canvasSize.width
        }
        onUndo={handleUndoClick}
        onRedo={handleRedoClick}
        onChangePackFormat={(fmt) => void handleChangePackFormat(fmt)}
        onResizeTexture={(targetWidth) => {
          void resizeCurrentTexture(targetWidth);
        }}
        onOpenSettings={handleOpenSettings}
        onTriggerUpload={handleTriggerUpload}
        onExportZip={handleExportClick}
      />

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`flex items-center justify-between border-b px-4 py-1.5 text-xs ${
            notice.tone === "error"
              ? "border-red-500/40 bg-red-950/70 text-red-200"
              : "border-sky-500/40 bg-sky-950/60 text-sky-200"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="ml-4 font-mono text-[11px] underline hover:text-white"
          >
            닫기
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <FileTreeSidebar
          tree={tree}
          catalogItems={catalogItems}
          catalogMap={catalogMap}
          selectedPath={selectedPath}
          modifiedPaths={modifiedPaths}
          thumbnailUrls={thumbnailUrls}
          searchQuery={searchQuery}
          activeFilter={activeFilter}
          activeSubCategory={activeSubCategory}
          browseMode={browseMode}
          isDefaultPack={isDefaultPack}
          vanillaVersion={vanillaVersion}
          availableVanillaVersions={availableVanillaVersions}
          isLoading={isLoadingZip}
          packKey={packKey}
          onSearchChange={setSearchQuery}
          onFilterChange={setActiveFilter}
          onSubCategoryChange={setActiveSubCategory}
          onBrowseModeChange={setBrowseMode}
          onSelectFile={handleSelectFile}
          onSelectTexturePath={handleSelectTexturePath}
          onRequestThumbnail={requestThumbnail}
          onFileUpload={handleFileUploadSync}
          onSelectVanillaVersion={handleSelectVanillaVersion}
          fileInputRef={fileInputRef}
        />

        <PixelCanvasArea
          canvasRef={canvasRef}
          selectedPath={selectedPath}
          selectedKoreanName={selectedKoreanName}
          viewMode={activeViewMode}
          canUseNet={canUseNet}
          netSlots={netSlots}
          netFaceSize={netFaceSize}
          activeTool={activeTool}
          brushSize={brushSize}
          cursorPos={cursorPos}
          zoom={activeZoom}
          showGrid={showGrid}
          showSheetGuide={showSheetGuide}
          sheetGuide={activeSheetGuide}
          isLoadingTexture={isLoadingTexture}
          canvasSize={canvasSize}
          layers={layers}
          activeLayerId={activeLayerId}
          freeTransform={freeTransform}
          cropRect={cropRect}
          selectionRect={selectionRect}
          floatingPaste={floatingPaste}
          hasClipboard={Boolean(clipboardInfo)}
          onViewModeChange={setPreferredBlockView}
          onZoomChange={handleZoomChange}
          onToggleGrid={handleToggleGrid}
          onToggleSheetGuide={handleToggleSheetGuide}
          onCopySelection={() => {
            void copySelection();
          }}
          onPastePixels={() => {
            void pastePixels();
          }}
          onMoveFloatingPaste={moveFloatingPaste}
          onCommitPaste={(asNewLayer) => {
            void commitPaste(Boolean(asNewLayer));
          }}
          onCancelPaste={cancelPaste}
          onFreeTransformChange={updateFreeTransform}
          onApplyFreeTransform={() => {
            void applyFreeTransform();
          }}
          onCancelFreeTransform={cancelFreeTransform}
          onRasterizeActiveLayer={() => {
            if (activeLayerId) {
              void rasterizeLayer(activeLayerId);
            }
          }}
          onCropRectChange={updateCropRect}
          onApplyCrop={(mode) => {
            void applyCrop(mode);
          }}
          onCancelCrop={cancelCrop}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
        />

        <ToolPanel
          activeTool={activeTool}
          brushSize={brushSize}
          maxBrushSize={maxBrushSize}
          activeColor={activeColor}
          recentColors={recentColors}
          livePreviewUrl={livePreviewUrl}
          selectedPath={selectedPath}
          canvasSize={canvasSize}
          zipInstance={zipInstance}
          modifiedTextures={modifiedTextures}
          isSelectedModified={selectedPath ? modifiedPaths.has(selectedPath) : false}
          isFreeTransformActive={Boolean(freeTransform)}
          isCropActive={Boolean(cropRect)}
          selectionRect={selectionRect}
          clipboardInfo={clipboardInfo}
          layers={layers}
          activeLayerId={activeLayerId}
          onSelectTool={(tool) => {
            setActiveTool(tool);
            if (tool === "crop") {
              cancelFreeTransform();
              cancelPaste();
              startCrop();
            } else {
              cancelCrop();
              if (tool !== "transform" && tool !== "image_add") {
                cancelFreeTransform();
              }
            }
          }}
          onSelectBrushSize={setBrushSize}
          onPreviewColor={setActiveColor}
          onSelectColor={recordRecentColor}
          onSelectTexturePath={handleSelectTexturePath}
          onTransformCanvas={handleTransformCanvas}
          onImportImage={(file, mode) => {
            void importImageToCanvas(file, mode).then((applied) => {
              if (applied) {
                setShowSheetGuide(true);
              }
            });
          }}
          onOpenImageAdjust={() => {
            cancelFreeTransform();
            cancelCrop();
            cancelPaste();
            const snapshot = captureAdjustmentSource();
            if (snapshot) {
              setAdjustSource(snapshot);
            }
          }}
          onToggleFreeTransform={() => {
            cancelCrop();
            cancelPaste();
            startFreeTransform();
          }}
          onToggleCrop={() => {
            cancelFreeTransform();
            cancelPaste();
            startCrop();
          }}
          onSelectAllPixels={selectAllPixels}
          onClearSelection={clearSelection}
          onCopySelection={() => {
            void copySelection();
          }}
          onCutSelection={() => {
            void cutSelection();
          }}
          onPastePixels={() => {
            void pastePixels();
          }}
          onDeleteSelectionPixels={() => {
            void deleteSelectionPixels();
          }}
          onSelectLayer={(id) => {
            cancelFreeTransform();
            cancelCrop();
            selectLayer(id);
          }}
          onAddLayer={addLayer}
          onDeleteLayer={deleteLayer}
          onToggleLayerVisibility={toggleLayerVisibility}
          onMoveLayer={moveLayer}
          onReorderLayer={reorderLayer}
          onChangeLayerOpacity={changeLayerOpacity}
          onRasterizeLayer={(id) => {
            void rasterizeLayer(id);
          }}
          onMergeLayerDown={(id) => {
            void mergeLayerDown(id);
          }}
          onResetTexture={handleResetTextureClick}
        />
      </div>

      <StatusBar
        selectedPath={selectedPath}
        selectedKoreanName={selectedKoreanName}
        hoveredFaceKoreanName={hoveredFaceKoreanName}
        activeTool={activeTool}
        zoom={activeZoom}
        cursorPos={cursorPos}
        hoveredFace={hoveredFace}
        canvasSize={statusSize}
        modifiedCount={modifiedPaths.size}
      />

      <PackSettingsDialog
        isOpen={isSettingsOpen}
        packFormat={packMeta?.packFormat ?? 46}
        description={packMeta?.description ?? ""}
        onClose={() => setIsSettingsOpen(false)}
        onSave={(fmt, desc) => void handleSavePackSettings(fmt, desc)}
      />

      {adjustSource && (
        <ImageAdjustDialog
          sourceCanvas={adjustSource}
          textureLabel={selectedKoreanName ?? selectedPath ?? "텍스처"}
          onClose={() => setAdjustSource(null)}
          onApply={(adjustments) => {
            void applyImageAdjustments(adjustSource, adjustments);
          }}
        />
      )}
    </div>
  );
}

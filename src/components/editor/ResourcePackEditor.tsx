"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type JSZip from "jszip";
import { PanelLeft, SlidersHorizontal } from "lucide-react";
import { FileTreeSidebar } from "@/components/editor/FileTreeSidebar";
import { HeaderBar } from "@/components/editor/HeaderBar";
import { ImageAdjustDialog } from "@/components/editor/ImageAdjustDialog";
import { PackSettingsDialog } from "@/components/editor/PackSettingsDialog";
import { PixelCanvasArea } from "@/components/editor/PixelCanvasArea";
import { StatusBar } from "@/components/editor/StatusBar";
import { ToolPanel } from "@/components/editor/ToolPanel";
import { usePixelEditor, type HoveredFaceInfo } from "@/hooks/usePixelEditor";
import { fetchRealVanillaResourcePack } from "@/lib/default-pack";
import { getShortcutKey, isKeyReservedByControl } from "@/lib/keyboard";
import type { PackMcmetaEdits } from "@/lib/pack-mcmeta";
import { DEFAULT_PACK_FORMAT } from "@/lib/pack-versions";
import { loadImageFromBlob } from "@/lib/pixel-utils";
import {
  clearSavedSession,
  loadSavedSession,
  saveSession,
  type SavedSession,
  type SessionBase,
} from "@/lib/session-store";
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
  parseResourcePackArrayBuffer,
  parseResourcePackZip,
  type ParsedResourcePack,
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

const AUTOSAVE_DELAY_MS = 800;

interface PackToApply {
  pack: ParsedResourcePack;
  base: SessionBase;
  textures?: Map<string, Blob>;
  mcmetaEdits?: PackMcmetaEdits;
}

function hasMcmetaEdits(edits: PackMcmetaEdits): boolean {
  return edits.packFormat !== undefined || edits.description !== undefined;
}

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
  const loadSeqRef = useRef(0);
  const appliedLoadSeqRef = useRef(0);
  const editVersionRef = useRef(0);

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
  const [pendingLoads, setPendingLoads] = useState(0);
  const [hasVanillaLoadFailed, setHasVanillaLoadFailed] = useState(false);
  const [mcmetaEdits, setMcmetaEdits] = useState<PackMcmetaEdits>({});
  const [sessionBase, setSessionBase] = useState<SessionBase | null>(null);
  const [hasUnexportedChanges, setHasUnexportedChanges] = useState(false);
  const [isSessionChecked, setIsSessionChecked] = useState(false);
  const [savedSession, setSavedSession] = useState<SavedSession | null>(null);
  const [openDrawer, setOpenDrawer] = useState<"browser" | "tools" | null>(null);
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

  const isLoadingZip =
    pendingLoads > 0 || (packMeta === null && !hasVanillaLoadFailed);

  // 모두 원본으로 복원했으면 잃을 작업이 없으므로 경고하지 않음
  const hasEdits = modifiedTextures.size > 0 || hasMcmetaEdits(mcmetaEdits);
  const isDirty = hasUnexportedChanges && hasEdits;

  const markDirty = useCallback(() => {
    editVersionRef.current += 1;
    setHasUnexportedChanges(true);
  }, []);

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
        if (zipRef.current !== zip || thumbUrlsRef.current.has(path)) return;
        const url = URL.createObjectURL(blob);
        thumbUrlsRef.current.set(path, url);
        setThumbnailUrls(new Map(thumbUrlsRef.current));
      })
      .finally(() => {
        thumbLoadingRef.current.delete(path);
      });
  }, []);

  const applyLoadedPack = useCallback(
    ({ pack, base, textures = new Map(), mcmetaEdits: edits = {} }: PackToApply) => {
      clearThumbnailUrls();
      for (const [path, blob] of textures) {
        thumbUrlsRef.current.set(path, URL.createObjectURL(blob));
      }
      setThumbnailUrls(new Map(thumbUrlsRef.current));
      zipRef.current = pack.zip;
      setZipInstance(pack.zip);
      setPackMeta({ ...pack.meta, ...edits });
      setMcmetaEdits(edits);
      setSessionBase(base);
      setIsDefaultPack(base.kind === "vanilla");
      setTree(pack.tree);
      setModifiedTextures(textures);
      setPackKey(base.id);
      setSearchQuery("");
      setActiveFilter("all");
      setActiveSubCategory("all");
      setSelectedPath(
        Array.from(textures.keys()).find((path) => pack.zip.file(path)) ??
          pack.firstTexturePath
      );
      editVersionRef.current += 1;
      setHasUnexportedChanges(textures.size > 0 || hasMcmetaEdits(edits));
    },
    [clearThumbnailUrls]
  );

  /**
   * 팩 로딩 공통 처리. claim()은 더 나중에 시작한 로딩이 이미 적용됐으면 false를 반환해,
   * 늦게 도착한 팩이 사용자가 연 팩을 덮어쓰지 못하게 합니다.
   */
  const runPackLoad = useCallback(
    async (
      load: (claim: () => boolean) => Promise<void>,
      fallbackMessage: string
    ): Promise<"applied" | "superseded" | "failed"> => {
      const seq = ++loadSeqRef.current;
      let applied = false;
      const claim = () => {
        if (seq < appliedLoadSeqRef.current) return false;
        appliedLoadSeqRef.current = seq;
        applied = true;
        return true;
      };
      setPendingLoads((count) => count + 1);
      setNotice(null);
      try {
        await load(claim);
        return applied ? "applied" : "superseded";
      } catch (error) {
        setNotice({
          tone: "error",
          text: error instanceof Error ? error.message : fallbackMessage,
        });
        return "failed";
      } finally {
        setPendingLoads((count) => count - 1);
      }
    },
    []
  );

  const loadVanillaPack = useCallback(
    async (
      targetVersion?: string,
      restored?: Pick<PackToApply, "textures" | "mcmetaEdits">
    ) => {
      const result = await runPackLoad(async (claim) => {
        const [vanilla, koPayload] = await Promise.all([
          fetchRealVanillaResourcePack(targetVersion),
          fetch(
            `/api/ko-lang${
              targetVersion ? `?version=${encodeURIComponent(targetVersion)}` : ""
            }`
          )
            .then((res) => (res.ok ? res.json() : null))
            .catch(() => null) as Promise<{
            translations?: Record<string, string>;
          } | null>,
        ]);

        if (koPayload?.translations) setKoLang(koPayload.translations);
        setVanillaVersion(vanilla.version);
        setAvailableVanillaVersions(vanilla.availableVersions);
        setVanillaZipInstance(vanilla.zip);
        setHasVanillaLoadFailed(false);
        if (!claim()) return;

        applyLoadedPack({
          pack: vanilla,
          base: {
            id: `vanilla-${vanilla.version}-${Date.now()}`,
            kind: "vanilla",
            version: vanilla.version,
            fileName: vanilla.meta.fileName,
          },
          ...restored,
        });
        setNotice({
          tone: "info",
          text: `Minecraft ${vanilla.version} 공식 기본 리소스팩 로드 완료 (${
            vanilla.source === "local-minecraft"
              ? "로컬 .minecraft JAR"
              : "Mojang 공식 서버"
          } · 텍스처 ${vanilla.meta.textureCount}개).`,
        });
      }, "실제 마인크래프트 기본 리소스팩을 불러오는 중 오류가 발생했습니다.");
      if (result === "failed") setHasVanillaLoadFailed(true);
      return result;
    },
    [applyLoadedPack, runPackLoad]
  );

  // 최초 진입 시 실제 마인크래프트 공식 기본 리소스팩 + 공식 한국어 사전 자동 로드
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (!cancelled) void loadVanillaPack();
    });
    return () => {
      cancelled = true;
      clearThumbnailUrls();
    };
  }, [clearThumbnailUrls, loadVanillaPack]);

  useEffect(() => {
    let cancelled = false;
    loadSavedSession()
      .then((session) => {
        if (cancelled || !session) return;
        const { textures, mcmetaEdits: edits } = session.edits;
        if (textures.size > 0 || hasMcmetaEdits(edits)) setSavedSession(session);
      })
      .catch(() => {
        // 저장소를 쓸 수 없는 환경(사생활 보호 모드 등)에서도 편집은 가능해야 함
      })
      .finally(() => {
        if (!cancelled) setIsSessionChecked(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 이전 작업을 복구할지 정하기 전에는 저장본을 덮어쓰지 않음
  const canAutosave =
    hasUnexportedChanges && isSessionChecked && savedSession === null;
  useEffect(() => {
    if (!canAutosave || !sessionBase) return;
    const timer = window.setTimeout(() => {
      if (!hasEdits) {
        clearSavedSession().catch(() => {
          // 남은 저장본은 다음 방문 때 사용자가 직접 버릴 수 있음
        });
        return;
      }
      saveSession({
        base: sessionBase,
        edits: {
          baseId: sessionBase.id,
          savedAt: Date.now(),
          textures: modifiedTextures,
          mcmetaEdits,
        },
      }).catch(() => {
        setNotice({
          tone: "error",
          text: "자동 저장에 실패했습니다. 작업을 잃지 않으려면 ZIP으로 내보내 주세요.",
        });
      });
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [canAutosave, hasEdits, mcmetaEdits, modifiedTextures, sessionBase]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const confirmDiscardEdits = useCallback(
    () =>
      !isDirty ||
      window.confirm(
        "아직 내보내지 않은 수정 사항이 있습니다. 다른 팩을 열면 현재 작업이 사라집니다. 계속할까요?"
      ),
    [isDirty]
  );

  const handleRestoreSession = useCallback(async () => {
    if (!savedSession || !confirmDiscardEdits()) return;
    const { base, edits } = savedSession;
    const restored = {
      textures: edits.textures,
      mcmetaEdits: edits.mcmetaEdits,
    };
    const result =
      base.kind === "vanilla"
        ? await loadVanillaPack(base.version, restored)
        : await runPackLoad(async (claim) => {
            const pack = await parseResourcePackArrayBuffer(
              await base.zip.arrayBuffer(),
              base.fileName
            );
            if (claim()) applyLoadedPack({ pack, base, ...restored });
          }, "이전 작업을 불러오지 못했습니다.");
    if (result !== "applied") return;
    setSavedSession(null);
    setNotice({
      tone: "info",
      text: `이전 작업(${base.fileName}, 수정 ${edits.textures.size}개)을 복구했습니다. 레이어는 하나로 합쳐진 상태입니다.`,
    });
  }, [
    applyLoadedPack,
    confirmDiscardEdits,
    loadVanillaPack,
    runPackLoad,
    savedSession,
  ]);

  const handleDiscardSession = useCallback(() => {
    setSavedSession(null);
    clearSavedSession().catch(() => {
      // 삭제에 실패해도 다음 자동 저장이 덮어씀
    });
  }, []);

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
      markDirty();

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
    [markDirty]
  );

  const handleResetSingleTexture = useCallback(
    async (path: string) => {
      markDirty();
      setModifiedTextures((prev) => {
        const next = new Map(prev);
        next.delete(path);
        return next;
      });

      if (zipInstance) {
        const entry = zipInstance.file(path);
        if (entry) {
          const blob = await entry.async("blob");
          if (zipRef.current !== zipInstance) return;
          const prevUrl = thumbUrlsRef.current.get(path);
          if (prevUrl) URL.revokeObjectURL(prevUrl);
          thumbUrlsRef.current.set(path, URL.createObjectURL(blob));
          setThumbnailUrls(new Map(thumbUrlsRef.current));
        }
      }
    },
    [markDirty, zipInstance]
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
    previewLayerOpacity,
    commitLayerOpacity,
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

  const selectTool = useCallback(
    (tool: EditorTool) => {
      setActiveTool(tool);
      if (tool === "crop") {
        cancelFreeTransform();
        cancelPaste();
        startCrop();
        return;
      }
      cancelCrop();
      if (tool !== "transform" && tool !== "image_add") {
        cancelFreeTransform();
      }
      if (
        floatingPaste &&
        (tool === "pen" || tool === "eraser" || tool === "fill" || tool === "picker")
      ) {
        void commitPaste(false);
      }
    },
    [
      cancelCrop,
      cancelFreeTransform,
      cancelPaste,
      commitPaste,
      floatingPaste,
      startCrop,
    ]
  );

  // 단축키: B(펜), E(지우개), G(채우기), I(스포이드), M(선택), Ctrl+C/X/V/A, Ctrl+Z/Y
  useEffect(() => {
    const toolShortcuts: Record<string, EditorTool> = {
      b: "pen",
      e: "eraser",
      g: "fill",
      i: "picker",
      m: "select",
      v: "transform",
      c: "crop",
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        isKeyReservedByControl(event.target, event) ||
        document.querySelector("dialog[open]")
      ) {
        return;
      }

      const key = getShortcutKey(event);

      if (event.ctrlKey || event.metaKey) {
        if (key === "z") {
          event.preventDefault();
          if (event.shiftKey) redo();
          else undo();
        } else if (key === "y") {
          event.preventDefault();
          redo();
        } else if (selectedPath && key === "c") {
          event.preventDefault();
          void copySelection();
        } else if (selectedPath && key === "x") {
          event.preventDefault();
          void cutSelection();
        } else if (selectedPath && key === "v") {
          event.preventDefault();
          void pastePixels();
        } else if (selectedPath && key === "a") {
          event.preventDefault();
          selectTool("select");
          selectAllPixels();
        }
        return;
      }

      if (floatingPaste) {
        const step = event.shiftKey ? 8 : 1;
        const nudges: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };
        const nudge = nudges[event.key];
        if (nudge) {
          event.preventDefault();
          nudgeFloatingPaste(...nudge);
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

      const tool = toolShortcuts[key];
      if (tool) selectTool(tool);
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
    selectTool,
    selectedPath,
    selectionRect,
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
      if (!confirmDiscardEdits()) return;
      await runPackLoad(async (claim) => {
        const { source, ...pack } = await parseResourcePackZip(file);
        if (!claim()) return;
        applyLoadedPack({
          pack,
          base: {
            id: `${pack.meta.fileName}-${Date.now()}`,
            kind: "custom",
            zip: source,
            fileName: pack.meta.fileName,
          },
        });
        setNotice({
          tone: "info",
          text: `"${pack.meta.fileName}" 로드 완료 (유효 파일 ${pack.meta.totalFiles}개, PNG 텍스처 ${pack.meta.textureCount}개).`,
        });
      }, "리소스팩 ZIP 파일을 파싱하는 중 오류가 발생했습니다.");
    },
    [applyLoadedPack, confirmDiscardEdits, runPackLoad]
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
    setOpenDrawer(null);
  }, []);

  const updatePackSettings = useCallback(
    (edits: PackMcmetaEdits) => {
      setMcmetaEdits((prev) => ({ ...prev, ...edits }));
      setPackMeta((prev) => prev && { ...prev, ...edits });
      markDirty();
    },
    [markDirty]
  );

  const handleChangePackFormat = useCallback(
    (nextFormat: number) => {
      updatePackSettings({ packFormat: nextFormat });
      setNotice({
        tone: "info",
        text: `대상 버전이 pack_format ${nextFormat}(으)로 변경되었습니다. 내보내기 시 pack.mcmeta에 자동 반영됩니다.`,
      });
    },
    [updatePackSettings]
  );

  const handleSavePackSettings = (nextFormat: number, nextDescription: string) => {
    if (!packMeta) return;
    const edits: PackMcmetaEdits = {};
    if (nextFormat !== packMeta.packFormat) edits.packFormat = nextFormat;
    if (nextDescription !== (packMeta.description ?? "").trim()) {
      edits.description = nextDescription;
    }
    if (!hasMcmetaEdits(edits)) return;
    updatePackSettings(edits);
    setNotice({
      tone: "info",
      text: `pack.mcmeta 설정이 업데이트되었습니다 (format ${nextFormat}).`,
    });
  };

  const handleExportZip = useCallback(
    async (onlyModified: boolean) => {
      if (!zipInstance || !packMeta || isExportingZip) return;

      setIsExportingZip(true);
      setNotice(null);
      const exportedVersion = editVersionRef.current;

      try {
        const zippedBlob = await exportResourcePackZip(
          zipInstance,
          modifiedTextures,
          {
            mcmetaEdits,
            onlyModified,
            excludeVanillaModels: isDefaultPack,
          }
        );
        const outputName = buildEditedZipFileName(packMeta.fileName, onlyModified);
        downloadZipBlob(zippedBlob, outputName);
        if (editVersionRef.current === exportedVersion) {
          setHasUnexportedChanges(false);
        }

        setNotice({
          tone: "info",
          text: `"${outputName}" 패키징 완료 (수정된 텍스처 ${modifiedTextures.size}개${
            onlyModified ? "만 포함" : " 반영"
          }).`,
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
    },
    [isDefaultPack, isExportingZip, mcmetaEdits, modifiedTextures, packMeta, zipInstance]
  );

  const handleOpenSettings = useCallback(() => {
    setIsSettingsOpen(true);
  }, []);

  const handleTriggerUpload = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleExportClick = useCallback(
    (onlyModified: boolean) => {
      void handleExportZip(onlyModified);
    },
    [handleExportZip]
  );

  const handleFileUploadSync = useCallback(
    (file: File) => {
      void handleUploadZip(file);
    },
    [handleUploadZip]
  );

  const handleSelectVanillaVersion = useCallback(
    (ver: string) => {
      if (confirmDiscardEdits()) void loadVanillaPack(ver);
    },
    [confirmDiscardEdits, loadVanillaPack]
  );

  const handleRetryVanilla = useCallback(() => {
    void loadVanillaPack();
  }, [loadVanillaPack]);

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
    setOpenDrawer(null);
  }, []);

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#0f1115] text-slate-100">
      <HeaderBar
        packMeta={packMeta}
        hasLoadFailed={hasVanillaLoadFailed}
        modifiedCount={modifiedPaths.size}
        isExporting={isExportingZip}
        canUndo={canUndo}
        canRedo={canRedo}
        hasSelectedTexture={Boolean(selectedPath)}
        activeResolutionWidth={
          activeViewMode === "net" ? netFaceSize.width : canvasSize.width
        }
        onUndo={undo}
        onRedo={redo}
        onChangePackFormat={handleChangePackFormat}
        onResizeTexture={(targetWidth) => {
          void resizeCurrentTexture(targetWidth);
        }}
        onOpenSettings={handleOpenSettings}
        onTriggerUpload={handleTriggerUpload}
        onExportZip={handleExportClick}
      />

      {savedSession && (
        <div
          role="region"
          aria-label="이전 작업 복구"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-950/60 px-4 py-1.5 text-xs text-amber-100"
        >
          <span>
            저장된 이전 작업이 있습니다: {savedSession.base.fileName} · 수정{" "}
            {savedSession.edits.textures.size}개 ·{" "}
            {new Date(savedSession.edits.savedAt).toLocaleString("ko-KR")}.
            선택하기 전에는 새 작업이 자동 저장되지 않습니다.
          </span>
          <span className="flex shrink-0 gap-2">
            <button
              type="button"
              disabled={pendingLoads > 0}
              onClick={() => void handleRestoreSession()}
              className="mc-button bg-[#16a34a] px-2.5 py-1 font-bold text-slate-950 hover:bg-[#22c55e] disabled:opacity-50"
            >
              이어서 작업
            </button>
            <button
              type="button"
              onClick={handleDiscardSession}
              className="mc-button bg-[#222730] px-2.5 py-1 text-slate-200 hover:bg-[#2c3340]"
            >
              버리기
            </button>
          </span>
        </div>
      )}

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

      <div className="flex shrink-0 gap-2 border-b border-[#333a45] bg-[#14171d] px-3 py-1.5 lg:hidden">
        <button
          type="button"
          aria-expanded={openDrawer === "browser"}
          onClick={() =>
            setOpenDrawer((prev) => (prev === "browser" ? null : "browser"))
          }
          className="mc-button flex flex-1 items-center justify-center gap-1.5 bg-[#222730] py-2 text-xs font-semibold text-slate-100"
        >
          <PanelLeft className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <span>텍스처 목록</span>
        </button>
        <button
          type="button"
          aria-expanded={openDrawer === "tools"}
          onClick={() =>
            setOpenDrawer((prev) => (prev === "tools" ? null : "tools"))
          }
          className="mc-button flex flex-1 items-center justify-center gap-1.5 bg-[#222730] py-2 text-xs font-semibold text-slate-100"
        >
          <SlidersHorizontal className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <span>도구·레이어</span>
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {openDrawer && (
          <button
            type="button"
            aria-label="패널 닫기"
            onClick={() => setOpenDrawer(null)}
            className="absolute inset-0 z-40 bg-black/60 lg:hidden"
          />
        )}
        <FileTreeSidebar
          isDrawerOpen={openDrawer === "browser"}
          hasLoadFailed={hasVanillaLoadFailed && packMeta === null}
          onRetryLoad={handleRetryVanilla}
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
          isDrawerOpen={openDrawer === "tools"}
          activeTool={activeTool}
          brushSize={brushSize}
          maxBrushSize={maxBrushSize}
          activeColor={activeColor}
          recentColors={recentColors}
          livePreviewUrl={livePreviewUrl}
          selectedPath={selectedPath}
          canvasSize={canvasSize}
          zipInstance={zipInstance}
          vanillaZipInstance={vanillaZipInstance}
          modifiedTextures={modifiedTextures}
          isSelectedModified={selectedPath ? modifiedPaths.has(selectedPath) : false}
          isFreeTransformActive={Boolean(freeTransform)}
          isCropActive={Boolean(cropRect)}
          selectionRect={selectionRect}
          clipboardInfo={clipboardInfo}
          layers={layers}
          activeLayerId={activeLayerId}
          onSelectTool={(tool) => {
            selectTool(tool);
            setOpenDrawer(null);
          }}
          onSelectBrushSize={setBrushSize}
          onPreviewColor={setActiveColor}
          onSelectColor={recordRecentColor}
          onSelectTexturePath={handleSelectTexturePath}
          onTransformCanvas={handleTransformCanvas}
          onImportImage={(file, mode) => {
            void importImageToCanvas(file, mode).then((applied) => {
              if (!applied) return;
              setShowSheetGuide(true);
              setActiveTool(mode === "hd" ? "transform" : "pen");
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
          onPreviewLayerOpacity={previewLayerOpacity}
          onCommitLayerOpacity={commitLayerOpacity}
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
        packFormat={packMeta?.packFormat ?? DEFAULT_PACK_FORMAT}
        description={packMeta?.description ?? ""}
        onClose={() => setIsSettingsOpen(false)}
        onSave={handleSavePackSettings}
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

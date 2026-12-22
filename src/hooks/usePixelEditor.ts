"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type JSZip from "jszip";
import { resolveBlockFacePaths } from "@/lib/block-face-resolver";
import { LayerHistory, type PathState } from "@/lib/layer-history";
import {
  canvasToPngBlob,
  cloneCanvas,
  compositeLayersToCanvas,
  cropCanvasPixels,
  floodFillPixels,
  getLinePixels,
  loadImageFromBlob,
  MAX_CANVAS_SIDE,
  paintBrushAtPixel,
  renderAdjustedImageToCanvas,
  renderSmartImageLayerToCtx,
  resizeCanvasPixels,
  rgbaToHex,
  transformCanvasPixels,
} from "@/lib/pixel-utils";
import {
  DEFAULT_IMAGE_ADJUSTMENTS,
  type CanvasTransformMode,
  type CanvasViewMode,
  type CropRect,
  type CursorPosition,
  type EditorLayer,
  type EditorTool,
  type FloatingPasteMeta,
  type ImageAdjustments,
  type ImageImportMode,
  type LayerMeta,
  type NetFaceSlot,
  type PixelClipboardMeta,
  type SmartImageTransform,
} from "@/types/editor";

const MAX_HISTORY_STEPS = 50;
// 1024×1024 레이어 한 장의 기록이 4MB라, 상한이 없으면 HD 편집 몇 개로 탭 메모리가 고갈됨
const MAX_HISTORY_BYTES = 256 * 1024 * 1024;

interface LayerStackEntry {
  width: number;
  height: number;
  layers: EditorLayer[];
  activeId: string;
}

interface FreeTransformSession {
  path: string;
  layerId: string;
  /** 변형 전 상태. 래스터 레이어는 픽셀, 스마트 이미지는 변형값 */
  source?: HTMLCanvasElement;
  smartOrigin?: SmartImageTransform;
}

export interface HoveredFaceInfo {
  label: string;
  path: string;
  localX: number;
  localY: number;
}

interface UsePixelEditorOptions {
  selectedPath: string | null;
  viewMode: CanvasViewMode;
  zipInstance: JSZip | null;
  modifiedTextures: Map<string, Blob>;
  activeTool: EditorTool;
  activeColor: string;
  brushSize: number;
  onPickColor: (hex: string) => void;
  onCursorMove: (pos: CursorPosition | null, face?: HoveredFaceInfo | null) => void;
  onCanvasSizeChange: (size: { width: number; height: number }) => void;
  onCommitTextures: (updates: { path: string; blob: Blob }[]) => void;
  onResetTexture?: (path: string) => void;
  onSuccess?: (message: string) => void;
  onError?: (message: string) => void;
}

function createLayerId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `layer-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function cloneEditorLayer(layer: EditorLayer): EditorLayer {
  if (layer.kind === "raster") {
    return {
      ...layer,
      canvas: layer.canvas ? cloneCanvas(layer.canvas) : undefined,
    };
  }
  return {
    ...layer,
    transform: layer.transform
      ? {
          ...layer.transform,
          crop: { ...layer.transform.crop },
        }
      : undefined,
  };
}

function cloneLayerStackEntry(entry: LayerStackEntry): LayerStackEntry {
  return {
    width: entry.width,
    height: entry.height,
    activeId: entry.activeId,
    layers: entry.layers.map(cloneEditorLayer),
  };
}

function createLayerHistory(): LayerHistory<LayerStackEntry> {
  return new LayerHistory<LayerStackEntry>({
    clone: cloneLayerStackEntry,
    sizeOf: (entry) =>
      entry.layers.reduce(
        (sum, { canvas }) => sum + (canvas ? canvas.width * canvas.height * 4 : 0),
        0
      ),
    maxSteps: MAX_HISTORY_STEPS,
    maxBytes: MAX_HISTORY_BYTES,
  });
}

function unionRect(a: CropRect | undefined, b: CropRect): CropRect {
  if (!a) return b;
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

function toLayerMetaList(layers: readonly EditorLayer[]): LayerMeta[] {
  return layers.map((layer) => ({
    id: layer.id,
    name: layer.name,
    kind: layer.kind,
    visible: layer.visible,
    opacity: layer.opacity,
    naturalWidth: layer.naturalWidth,
    naturalHeight: layer.naturalHeight,
    sourceUrl: layer.sourceUrl,
    transform: layer.transform
      ? {
          ...layer.transform,
          crop: { ...layer.transform.crop },
        }
      : undefined,
  }));
}

function createSingleLayerStackFromCanvas(
  canvas: HTMLCanvasElement,
  layerName = "배경 (시트)"
): LayerStackEntry {
  const id = createLayerId();
  return {
    width: Math.max(1, canvas.width),
    height: Math.max(1, canvas.height),
    activeId: id,
    layers: [
      {
        id,
        name: layerName,
        kind: "raster",
        visible: true,
        opacity: 1,
        canvas: cloneCanvas(canvas),
      },
    ],
  };
}

function buildNetSlots(
  selectedPath: string,
  zipInstance: JSZip | null,
  modifiedTextures: Map<string, Blob>
): NetFaceSlot[] {
  const faces = resolveBlockFacePaths(selectedPath, zipInstance, modifiedTextures);
  return [
    { key: "top", label: "TOP", col: 1, row: 0, path: faces.top },
    { key: "left", label: "LEFT", col: 0, row: 1, path: faces.left },
    { key: "front", label: "FRONT", col: 1, row: 1, path: faces.front },
    { key: "right", label: "RIGHT", col: 2, row: 1, path: faces.right },
    { key: "back", label: "BACK", col: 3, row: 1, path: faces.back },
    { key: "bottom", label: "BOTTOM", col: 1, row: 2, path: faces.bottom },
  ];
}

function isAnimatedStripDimensions(w: number, h: number): boolean {
  return w > 0 && h >= w * 2 && h % w === 0;
}

function renderFlattenedCanvasFromStack(
  stack: LayerStackEntry,
  target?: HTMLCanvasElement
): HTMLCanvasElement {
  const out = target ?? document.createElement("canvas");
  out.width = Math.max(1, stack.width);
  out.height = Math.max(1, stack.height);
  // 128px 이상(HD 리소스팩)에서는 스마트 레이어의 부드러운 고해상도 보간(transform.smooth)을 유지
  compositeLayersToCanvas(stack.layers, out, {
    includeSmart: true,
    forcePixelated: stack.width < 128,
  });
  return out;
}

export function usePixelEditor({
  selectedPath,
  viewMode,
  zipInstance,
  modifiedTextures,
  activeTool,
  activeColor,
  brushSize,
  onPickColor,
  onCursorMove,
  onCanvasSizeChange,
  onCommitTextures,
  onResetTexture,
  onSuccess,
  onError,
}: UsePixelEditorOptions) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modifiedTexturesRef = useRef(modifiedTextures);

  useEffect(() => {
    modifiedTexturesRef.current = modifiedTextures;
  }, [modifiedTextures]);

  const layerStacksRef = useRef<Map<string, LayerStackEntry>>(new Map());
  const [layerHistory] = useState(createLayerHistory);
  const smartObjectUrlsRef = useRef<Set<string>>(new Set());
  const activeZipRef = useRef<JSZip | null>(null);
  const publishSeqRef = useRef<Map<string, number>>(new Map());

  // 6면 전개도(Net) 상태 Refs
  const netSlotsRef = useRef<NetFaceSlot[]>([]);
  const netBuffersRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const netFaceSizeRef = useRef<{ width: number; height: number }>({
    width: 16,
    height: 16,
  });

  const isDrawingRef = useRef(false);
  const lastPixelRef = useRef<CursorPosition | null>(null);
  const strokePathsRef = useRef<Set<string>>(new Set());
  const pendingStrokeRef = useRef<Map<string, CropRect>>(new Map());
  const strokeFrameRef = useRef<number | null>(null);
  const flushStrokeRef = useRef<() => void>(() => {});
  const lastDragPreviewAtRef = useRef(0);
  const pendingOpacityPathRef = useRef<string | null>(null);

  const freeTransformSessionRef = useRef<FreeTransformSession | null>(null);
  const freeTransformStateRef = useRef<ImageAdjustments | null>(null);
  const cropRectRef = useRef<CropRect | null>(null);
  const previewSyncTimerRef = useRef<number | null>(null);

  const isSelectingRef = useRef(false);
  const selectStartPixelRef = useRef<CursorPosition | null>(null);
  const selectHadRectOnDownRef = useRef(false);
  const selectSlotBoundsRef = useRef<{
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    slotPath: string;
  } | null>(null);
  const selectionStateRef = useRef<{
    contextKey: string;
    rect: CropRect;
    slotPath?: string;
  } | null>(null);
  const clipboardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const floatingPasteStateRef = useRef<{
    contextKey: string;
    x: number;
    y: number;
    canvas: HTMLCanvasElement;
    previewUrl: string;
    targetPath: string;
  } | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 16, height: 16 });
  const [netFaceSize, setNetFaceSize] = useState({ width: 16, height: 16 });
  const [netSlots, setNetSlots] = useState<NetFaceSlot[]>([]);
  const [layers, setLayers] = useState<LayerMeta[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [isLoadingTexture, setIsLoadingTexture] = useState(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [livePreviewUrl, setLivePreviewUrl] = useState<string | null>(null);
  const [freeTransformState, setFreeTransformState] = useState<{
    contextKey: string;
    adjustments: ImageAdjustments;
  } | null>(null);
  const [cropState, setCropState] = useState<{
    contextKey: string;
    rect: CropRect;
  } | null>(null);
  const [selectionState, setSelectionState] = useState<{
    contextKey: string;
    rect: CropRect;
    slotPath?: string;
  } | null>(null);
  const [clipboardInfo, setClipboardInfo] = useState<PixelClipboardMeta | null>(null);
  const [floatingPasteState, setFloatingPasteState] = useState<{
    contextKey: string;
    x: number;
    y: number;
    canvas: HTMLCanvasElement;
    previewUrl: string;
    targetPath: string;
  } | null>(null);

  const currentContextKey = `${selectedPath ?? ""}::${viewMode}`;
  const freeTransform =
    freeTransformState && freeTransformState.contextKey === currentContextKey
      ? freeTransformState.adjustments
      : null;
  const cropRect =
    cropState && cropState.contextKey === currentContextKey
      ? cropState.rect
      : null;
  const selectionRect =
    selectionState && selectionState.contextKey === currentContextKey
      ? selectionState.rect
      : null;
  const floatingPaste: FloatingPasteMeta | null =
    floatingPasteState && floatingPasteState.contextKey === currentContextKey
      ? {
          x: floatingPasteState.x,
          y: floatingPasteState.y,
          width: floatingPasteState.canvas.width,
          height: floatingPasteState.canvas.height,
          previewUrl: floatingPasteState.previewUrl,
          targetPath: floatingPasteState.targetPath,
        }
      : null;

  useEffect(() => {
    freeTransformStateRef.current = freeTransform;
  }, [freeTransform]);

  useEffect(() => {
    cropRectRef.current = cropRect;
  }, [cropRect]);

  useEffect(() => {
    selectionStateRef.current =
      selectionState && selectionState.contextKey === currentContextKey
        ? selectionState
        : null;
  }, [currentContextKey, selectionState]);

  useEffect(() => {
    floatingPasteStateRef.current =
      floatingPasteState && floatingPasteState.contextKey === currentContextKey
        ? floatingPasteState
        : null;
  }, [currentContextKey, floatingPasteState]);

  /** 확정하지 않은 변형을 레이어에서 되돌리고 변형 대상 경로를 반환 */
  const revertFreeTransform = useCallback((): string | null => {
    const session = freeTransformSessionRef.current;
    if (!session) return null;
    freeTransformSessionRef.current = null;
    if (previewSyncTimerRef.current !== null) {
      window.clearTimeout(previewSyncTimerRef.current);
      previewSyncTimerRef.current = null;
    }

    const layer = layerStacksRef.current
      .get(session.path)
      ?.layers.find((l) => l.id === session.layerId);
    if (session.smartOrigin && layer?.kind === "smart-image") {
      layer.transform = session.smartOrigin;
    } else if (session.source && layer?.canvas) {
      renderAdjustedImageToCanvas(
        session.source,
        layer.canvas,
        DEFAULT_IMAGE_ADJUSTMENTS
      );
    }
    return session.path;
  }, []);

  // 다른 텍스처·보기·팩으로 넘어갈 때 확정하지 않은 변형과 자르기를 취소
  useEffect(() => {
    return () => {
      revertFreeTransform();
      setFreeTransformState(null);
      setCropState(null);
    };
  }, [revertFreeTransform, selectedPath, viewMode, zipInstance]);

  // 새 리소스팩이 로드되거나 언마운트될 때 스택/URL 정리
  useEffect(() => {
    activeZipRef.current = zipInstance;
    publishSeqRef.current.clear();
    layerStacksRef.current.clear();
    layerHistory.clear();
    for (const url of smartObjectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    smartObjectUrlsRef.current.clear();
  }, [layerHistory, zipInstance]);

  useEffect(() => {
    const urls = smartObjectUrlsRef.current;
    return () => {
      if (strokeFrameRef.current !== null) {
        window.cancelAnimationFrame(strokeFrameRef.current);
      }
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  const syncLayerUiState = useCallback(
    (path: string | null) => {
      if (!path) {
        setLayers([]);
        setActiveLayerId(null);
        return;
      }
      const entry = layerStacksRef.current.get(path);
      if (!entry) {
        setLayers([]);
        setActiveLayerId(null);
        return;
      }
      setLayers(toLayerMetaList(entry.layers));
      setActiveLayerId(entry.activeId);
    },
    []
  );

  const syncLivePreview = useCallback(() => {
    if (!selectedPath) {
      setLivePreviewUrl(null);
      return;
    }
    const stack = layerStacksRef.current.get(selectedPath);
    if (!stack || stack.width <= 0 || stack.height <= 0) {
      setLivePreviewUrl(null);
      return;
    }
    const flat = renderFlattenedCanvasFromStack(stack);
    setLivePreviewUrl(flat.toDataURL("image/png"));
  }, [selectedPath]);

  const getHistoryPaths = useCallback((): string[] => {
    if (!selectedPath) return [];
    return viewMode === "net"
      ? Array.from(new Set([selectedPath, ...netBuffersRef.current.keys()]))
      : [selectedPath];
  }, [selectedPath, viewMode]);

  const syncHistoryFlags = useCallback(() => {
    const paths = getHistoryPaths();
    setCanUndo(layerHistory.canUndo(paths));
    setCanRedo(layerHistory.canRedo(paths));
  }, [getHistoryPaths, layerHistory]);

  const updateDimensions = useCallback(
    (width: number, height: number) => {
      const next = { width, height };
      setCanvasSize(next);
      onCanvasSizeChange(next);
    },
    [onCanvasSizeChange]
  );

  const blitAllSlotsToNetCanvas = useCallback(
    (onlyPath?: string, region?: CropRect) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!ctx) return;

      const { width: fw, height: fh } = netFaceSizeRef.current;
      ctx.imageSmoothingEnabled = false;

      for (const slot of netSlotsRef.current) {
        if (onlyPath && slot.path !== onlyPath) continue;
        const buf = netBuffersRef.current.get(slot.path);
        if (!buf) continue;
        const dx = slot.col * fw;
        const dy = slot.row * fh;
        const srcW = buf.width;
        const srcH = isAnimatedStripDimensions(buf.width, buf.height)
          ? buf.width
          : buf.height;

        if (region && srcW === fw && srcH === fh) {
          const x = Math.max(0, region.x);
          const y = Math.max(0, region.y);
          const w = Math.min(fw, region.x + region.width) - x;
          const h = Math.min(fh, region.y + region.height) - y;
          if (w <= 0 || h <= 0) continue;
          ctx.clearRect(dx + x, dy + y, w, h);
          ctx.drawImage(buf, x, y, w, h, dx + x, dy + y, w, h);
          continue;
        }

        ctx.clearRect(dx, dy, fw, fh);
        ctx.drawImage(buf, 0, 0, srcW, srcH, dx, dy, fw, fh);
      }
    },
    []
  );

  /**
   * 현재 편집 뷰의 2D 캔버스(Raster만)와 전개도 버퍼(합성)를 최신 레이어 스택 기준으로 재렌더링.
   * region은 그리는 동안 바뀐 부분만 갱신할 때 사용하며, 레이어 목록 UI는 갱신하지 않음.
   */
  const renderStackToTargets = useCallback(
    (path: string, region?: CropRect) => {
      const stack = layerStacksRef.current.get(path);
      if (!stack) return;

      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(path);
        if (buf) {
          // 전개도 버퍼에는 Smart Image 제외 래스터 레이어를 먼저 채우고(고화질 스마트 레이어는 Stage 오버레이로 표시)
          if (buf.width !== stack.width || buf.height !== stack.height) {
            buf.width = stack.width;
            buf.height = stack.height;
          }
          compositeLayersToCanvas(stack.layers, buf, {
            includeSmart: false,
            region,
          });
        }
        blitAllSlotsToNetCanvas(path, region);
      } else if (path === selectedPath) {
        const canvas = canvasRef.current;
        if (canvas) {
          if (canvas.width !== stack.width || canvas.height !== stack.height) {
            canvas.width = stack.width;
            canvas.height = stack.height;
            updateDimensions(stack.width, stack.height);
          }
          compositeLayersToCanvas(stack.layers, canvas, {
            includeSmart: false,
            region,
          });
        }
      }

      if (path === selectedPath && !region) {
        syncLayerUiState(path);
      }
    },
    [blitAllSlotsToNetCanvas, selectedPath, syncLayerUiState, updateDimensions, viewMode]
  );

  /** 합성된 PNG를 만들어 부모에 전달. 팩이 바뀌었거나 더 새로운 결과가 있으면 버림 */
  const publishTextures = useCallback(
    async (paths: readonly string[]) => {
      const zip = activeZipRef.current;
      const seqs = publishSeqRef.current;
      try {
        const results = await Promise.all(
          paths.flatMap((path) => {
            const stack = layerStacksRef.current.get(path);
            if (!stack) return [];
            const seq = (seqs.get(path) ?? 0) + 1;
            seqs.set(path, seq);
            return [
              canvasToPngBlob(renderFlattenedCanvasFromStack(stack)).then(
                (blob) => ({ path, blob, seq })
              ),
            ];
          })
        );
        if (activeZipRef.current !== zip) return;
        const latest = results.filter(({ path, seq }) => seqs.get(path) === seq);
        if (latest.length > 0) onCommitTextures(latest);
      } catch (error) {
        onError?.(
          error instanceof Error ? error.message : "텍스처 저장에 실패했습니다."
        );
      }
    },
    [onCommitTextures, onError]
  );

  const commitPaths = useCallback(
    async (paths: readonly string[]) => {
      layerHistory.commit(
        paths.flatMap((path) => {
          const state = layerStacksRef.current.get(path);
          return state ? [{ path, state }] : [];
        })
      );
      syncHistoryFlags();
      syncLivePreview();
      await publishTextures(paths);
    },
    [layerHistory, publishTextures, syncHistoryFlags, syncLivePreview]
  );

  const commitCurrentChange = useCallback(
    async (touchedPath: string) => {
      // 진행 중인 변형은 이미 레이어에 그려져 있으므로 이번 작업과 함께 확정
      freeTransformSessionRef.current = null;
      setFreeTransformState(null);
      renderStackToTargets(touchedPath);
      await commitPaths([touchedPath]);
    },
    [commitPaths, renderStackToTargets]
  );

  // 선택된 텍스처 / 모드에 따라 단일 캔버스 또는 6면 전개도 캔버스 로드
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;

    if (!selectedPath || !canvas || !zipInstance) {
      setNetSlots([]);
      netSlotsRef.current = [];
      netBuffersRef.current.clear();
      setLayers([]);
      setActiveLayerId(null);
      setCanUndo(false);
      setCanRedo(false);
      setLivePreviewUrl(null);
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const loadPathStack = async (path: string): Promise<LayerStackEntry | null> => {
      const existingStack = layerStacksRef.current.get(path);
      if (existingStack) {
        return existingStack;
      }

      const editedBlob = modifiedTexturesRef.current.get(path);
      const sourceBlob = editedBlob ?? (await zipInstance.file(path)?.async("blob"));
      if (!sourceBlob || cancelled) return null;

      const img = await loadImageFromBlob(sourceBlob);
      if (cancelled) return null;

      const width = img.naturalWidth || 16;
      const height = img.naturalHeight || 16;
      const off = document.createElement("canvas");
      off.width = width;
      off.height = height;
      const oCtx = off.getContext("2d", { willReadFrequently: true });
      if (!oCtx) return null;
      oCtx.imageSmoothingEnabled = false;
      oCtx.clearRect(0, 0, width, height);
      oCtx.drawImage(img, 0, 0);

      const stack = createSingleLayerStackFromCanvas(off);
      layerStacksRef.current.set(path, stack);
      layerHistory.reset(path, stack);
      return stack;
    };

    const loadSingle = async () => {
      setIsLoadingTexture(true);
      try {
        setNetSlots([]);
        netSlotsRef.current = [];

        const stack = await loadPathStack(selectedPath);
        if (cancelled) return;
        if (!stack) {
          throw new Error(`ZIP 내부에서 파일을 찾을 수 없습니다: ${selectedPath}`);
        }

        canvas.width = stack.width;
        canvas.height = stack.height;
        compositeLayersToCanvas(stack.layers, canvas, { includeSmart: false });
        updateDimensions(stack.width, stack.height);
        syncLayerUiState(selectedPath);
        syncHistoryFlags();
        syncLivePreview();
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error
            ? error.message
            : "텍스처를 캔버스에 불러오는 중 오류가 발생했습니다.";
        onError?.(message);
      } finally {
        if (!cancelled) {
          setIsLoadingTexture(false);
        }
      }
    };

    const loadNet = async () => {
      setIsLoadingTexture(true);
      try {
        const slots = buildNetSlots(
          selectedPath,
          zipInstance,
          modifiedTexturesRef.current
        );
        const uniquePaths = Array.from(new Set(slots.map((s) => s.path)));

        const buffers = new Map<string, HTMLCanvasElement>();
        let baseW = 16;
        let baseH = 16;

        await Promise.all(
          uniquePaths.map(async (path) => {
            const stack = await loadPathStack(path);
            if (!stack || cancelled) return;

            const off = document.createElement("canvas");
            off.width = stack.width;
            off.height = stack.height;
            compositeLayersToCanvas(stack.layers, off, { includeSmart: false });
            if (path === selectedPath) {
              baseW = stack.width;
              baseH = stack.height;
            }
            buffers.set(path, off);
          })
        );

        if (cancelled) return;

        const faceW = baseW;
        const faceH = isAnimatedStripDimensions(baseW, baseH) ? baseW : baseH;

        netSlotsRef.current = slots;
        netBuffersRef.current = buffers;
        netFaceSizeRef.current = { width: faceW, height: faceH };
        setNetSlots(slots);
        setNetFaceSize({ width: faceW, height: faceH });

        const netW = faceW * 4;
        const netH = faceH * 3;
        canvas.width = netW;
        canvas.height = netH;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, netW, netH);

        for (const slot of slots) {
          const buf = buffers.get(slot.path);
          if (!buf) continue;
          const srcW = buf.width;
          const srcH = isAnimatedStripDimensions(buf.width, buf.height)
            ? buf.width
            : buf.height;
          ctx.drawImage(
            buf,
            0,
            0,
            srcW,
            srcH,
            slot.col * faceW,
            slot.row * faceH,
            faceW,
            faceH
          );
        }

        updateDimensions(netW, netH);
        syncLayerUiState(selectedPath);
        syncHistoryFlags();
        syncLivePreview();
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error
            ? error.message
            : "블록 전개도를 불러오는 중 오류가 발생했습니다.";
        onError?.(message);
      } finally {
        if (!cancelled) {
          setIsLoadingTexture(false);
        }
      }
    };

    if (viewMode === "net") {
      void loadNet();
    } else {
      void loadSingle();
    }

    return () => {
      cancelled = true;
    };
  }, [
    layerHistory,
    onError,
    selectedPath,
    syncHistoryFlags,
    syncLayerUiState,
    syncLivePreview,
    updateDimensions,
    viewMode,
    zipInstance,
  ]);

  const getPixelCoordinates = useCallback(
    (clientX: number, clientY: number): CursorPosition | null => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) return null;

      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const x = Math.floor(((clientX - rect.left) / rect.width) * canvas.width);
      const y = Math.floor(((clientY - rect.top) / rect.height) * canvas.height);

      if (x < 0 || x >= canvas.width || y < 0 || y >= canvas.height) {
        return null;
      }

      return { x, y };
    },
    []
  );

  const resolveSlotAtNetPixel = useCallback(
    (nx: number, ny: number): { slot: NetFaceSlot; localX: number; localY: number } | null => {
      const { width: fw, height: fh } = netFaceSizeRef.current;
      const col = Math.floor(nx / fw);
      const row = Math.floor(ny / fh);
      const slot = netSlotsRef.current.find((s) => s.col === col && s.row === row);
      if (!slot) return null;
      return {
        slot,
        localX: nx - col * fw,
        localY: ny - row * fh,
      };
    },
    []
  );

  const reportCursor = useCallback(
    (coords: CursorPosition | null) => {
      if (!coords) {
        onCursorMove(null, null);
        return;
      }

      if (viewMode === "net") {
        const hit = resolveSlotAtNetPixel(coords.x, coords.y);
        onCursorMove(
          coords,
          hit
            ? {
                label: hit.slot.label,
                path: hit.slot.path,
                localX: hit.localX,
                localY: hit.localY,
              }
            : null
        );
      } else {
        onCursorMove(coords, null);
      }
    },
    [onCursorMove, resolveSlotAtNetPixel, viewMode]
  );

  const resolveActiveRasterTarget = useCallback(
    (path: string): { stack: LayerStackEntry; layerCanvas: HTMLCanvasElement } | null => {
      const stack = layerStacksRef.current.get(path);
      if (!stack) return null;
      const active =
        stack.layers.find((l) => l.id === stack.activeId) ??
        stack.layers[stack.layers.length - 1];
      if (!active || active.kind !== "raster" || !active.canvas) {
        return null;
      }
      return { stack, layerCanvas: active.canvas };
    },
    []
  );

  const pickColorAtPixel = useCallback(
    (x: number, y: number) => {
      let path = selectedPath;
      let px = x;
      let py = y;
      if (viewMode === "net") {
        const hit = resolveSlotAtNetPixel(x, y);
        const stack = hit && layerStacksRef.current.get(hit.slot.path);
        if (!hit || !stack) return;
        const { width: fw, height: fh } = netFaceSizeRef.current;
        const bufH = isAnimatedStripDimensions(stack.width, stack.height)
          ? stack.width
          : stack.height;
        path = hit.slot.path;
        px = Math.min(stack.width - 1, Math.floor((hit.localX / fw) * stack.width));
        py = Math.min(bufH - 1, Math.floor((hit.localY / fh) * bufH));
      }

      const stack = path ? layerStacksRef.current.get(path) : undefined;
      if (!stack) return;
      const pixel = renderFlattenedCanvasFromStack(stack)
        .getContext("2d", { willReadFrequently: true })
        ?.getImageData(px, py, 1, 1).data;
      if (pixel && pixel[3] > 0) {
        onPickColor(rgbaToHex(pixel[0], pixel[1], pixel[2]));
      }
    },
    [onPickColor, resolveSlotAtNetPixel, selectedPath, viewMode]
  );

  const flushStroke = useCallback(() => {
    if (strokeFrameRef.current !== null) {
      window.cancelAnimationFrame(strokeFrameRef.current);
      strokeFrameRef.current = null;
    }
    for (const [path, region] of pendingStrokeRef.current) {
      renderStackToTargets(path, region);
    }
    pendingStrokeRef.current.clear();
  }, [renderStackToTargets]);

  useEffect(() => {
    flushStrokeRef.current = () => {
      flushStroke();
      const now = performance.now();
      const canvas = canvasRef.current;
      const isHd = Math.max(canvas?.width ?? 16, canvas?.height ?? 16) >= 256;
      if (!isHd || now - lastDragPreviewAtRef.current >= 90) {
        lastDragPreviewAtRef.current = now;
        syncLivePreview();
      }
    };
  }, [flushStroke, syncLivePreview]);

  const paintStrokePoints = useCallback(
    (points: CursorPosition[]) => {
      if (activeTool !== "pen" && activeTool !== "eraser") return;

      for (const pt of points) {
        let path = selectedPath;
        let { x, y } = pt;
        let size = brushSize;
        if (viewMode === "net") {
          const hit = resolveSlotAtNetPixel(pt.x, pt.y);
          const stack = hit && layerStacksRef.current.get(hit.slot.path);
          if (!hit || !stack) continue;
          const { width: fw, height: fh } = netFaceSizeRef.current;
          const bufH = isAnimatedStripDimensions(stack.width, stack.height)
            ? stack.width
            : stack.height;
          path = hit.slot.path;
          x = Math.min(stack.width - 1, Math.floor((hit.localX / fw) * stack.width));
          y = Math.min(bufH - 1, Math.floor((hit.localY / fh) * bufH));
          size = Math.max(1, Math.round(brushSize * (stack.width / fw)));
        }
        if (!path) return;
        const ctx = resolveActiveRasterTarget(path)?.layerCanvas.getContext("2d", {
          willReadFrequently: true,
        });
        if (!ctx) continue;

        paintBrushAtPixel(ctx, x, y, size, activeTool, activeColor);
        const offset = Math.floor((size - 1) / 2);
        strokePathsRef.current.add(path);
        pendingStrokeRef.current.set(
          path,
          unionRect(pendingStrokeRef.current.get(path), {
            x: x - offset,
            y: y - offset,
            width: size,
            height: size,
          })
        );
      }

      // 화면 갱신은 프레임당 한 번으로 합쳐 HD 전개도에서도 선이 밀리지 않게 함
      if (pendingStrokeRef.current.size > 0 && strokeFrameRef.current === null) {
        strokeFrameRef.current = window.requestAnimationFrame(() => {
          strokeFrameRef.current = null;
          flushStrokeRef.current();
        });
      }
    },
    [
      activeColor,
      activeTool,
      brushSize,
      resolveActiveRasterTarget,
      resolveSlotAtNetPixel,
      selectedPath,
      viewMode,
    ]
  );

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (
        event.button !== 0 ||
        isLoadingTexture ||
        freeTransformStateRef.current !== null ||
        cropRectRef.current !== null ||
        floatingPasteStateRef.current !== null
      ) {
        return;
      }
      if (
        activeTool === "transform" ||
        activeTool === "crop" ||
        activeTool === "image_import" ||
        activeTool === "image_add"
      ) {
        onSuccess?.(
          "지금 선택한 도구로는 그릴 수 없습니다. 펜(B), 지우개(E), 채우기(G) 중 하나를 선택하세요."
        );
        return;
      }

      const coords = getPixelCoordinates(event.clientX, event.clientY);
      if (!coords) return;
      reportCursor(coords);

      if (activeTool === "select") {
        let bounds: {
          minX: number;
          maxX: number;
          minY: number;
          maxY: number;
          slotPath: string;
        } | null = null;

        if (viewMode === "net") {
          const hit = resolveSlotAtNetPixel(coords.x, coords.y);
          if (!hit) return;
          const { width: fw, height: fh } = netFaceSizeRef.current;
          bounds = {
            minX: hit.slot.col * fw,
            maxX: (hit.slot.col + 1) * fw - 1,
            minY: hit.slot.row * fh,
            maxY: (hit.slot.row + 1) * fh - 1,
            slotPath: hit.slot.path,
          };
        } else {
          const canvas = canvasRef.current;
          if (!canvas || !selectedPath) return;
          bounds = {
            minX: 0,
            maxX: canvas.width - 1,
            minY: 0,
            maxY: canvas.height - 1,
            slotPath: selectedPath,
          };
        }

        selectSlotBoundsRef.current = bounds;
        selectHadRectOnDownRef.current = Boolean(selectionStateRef.current);
        selectStartPixelRef.current = coords;
        isSelectingRef.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        setSelectionState({
          contextKey: currentContextKey,
          rect: { x: coords.x, y: coords.y, width: 1, height: 1 },
          slotPath: bounds.slotPath,
        });
        return;
      }

      if (activeTool === "picker") {
        pickColorAtPixel(coords.x, coords.y);
        return;
      }

      const targetPath =
        viewMode === "net"
          ? resolveSlotAtNetPixel(coords.x, coords.y)?.slot.path ?? null
          : selectedPath;
      if (!targetPath) return;

      const rasterTarget = resolveActiveRasterTarget(targetPath);
      if (!rasterTarget) {
        onError?.(
          "원본 이미지 레이어에는 직접 그릴 수 없습니다. 픽셀 레이어를 선택하거나 '픽셀화 적용(Rasterize)' 후 그려주세요."
        );
        return;
      }

      if (activeTool === "fill") {
        const lCtx = rasterTarget.layerCanvas.getContext("2d", {
          willReadFrequently: true,
        });
        if (!lCtx) return;

        if (viewMode === "net") {
          const hit = resolveSlotAtNetPixel(coords.x, coords.y);
          if (!hit) return;
          const { width: fw, height: fh } = netFaceSizeRef.current;
          const bufH = isAnimatedStripDimensions(
            rasterTarget.stack.width,
            rasterTarget.stack.height
          )
            ? rasterTarget.stack.width
            : rasterTarget.stack.height;
          const bx = Math.min(
            rasterTarget.stack.width - 1,
            Math.floor((hit.localX / fw) * rasterTarget.stack.width)
          );
          const by = Math.min(
            bufH - 1,
            Math.floor((hit.localY / fh) * bufH)
          );
          const changed = floodFillPixels(
            lCtx,
            rasterTarget.layerCanvas.width,
            bufH,
            bx,
            by,
            activeColor
          );
          if (changed) void commitCurrentChange(targetPath);
          return;
        }

        const changed = floodFillPixels(
          lCtx,
          rasterTarget.layerCanvas.width,
          rasterTarget.layerCanvas.height,
          coords.x,
          coords.y,
          activeColor
        );
        if (changed) void commitCurrentChange(targetPath);
        return;
      }

      event.currentTarget.setPointerCapture(event.pointerId);
      isDrawingRef.current = true;
      strokePathsRef.current.clear();
      lastPixelRef.current = coords;
      paintStrokePoints([coords]);
    },
    [
      activeColor,
      activeTool,
      commitCurrentChange,
      currentContextKey,
      getPixelCoordinates,
      isLoadingTexture,
      onError,
      onSuccess,
      paintStrokePoints,
      pickColorAtPixel,
      reportCursor,
      resolveActiveRasterTarget,
      resolveSlotAtNetPixel,
      selectedPath,
      viewMode,
    ]
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (isSelectingRef.current && activeTool === "select") {
        const canvas = canvasRef.current;
        const start = selectStartPixelRef.current;
        const bounds = selectSlotBoundsRef.current;
        if (!canvas || !start || !bounds) return;

        const rect = canvas.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;

        const rawX = Math.floor(
          ((event.clientX - rect.left) / rect.width) * canvas.width
        );
        const rawY = Math.floor(
          ((event.clientY - rect.top) / rect.height) * canvas.height
        );
        const cx = Math.max(bounds.minX, Math.min(bounds.maxX, rawX));
        const cy = Math.max(bounds.minY, Math.min(bounds.maxY, rawY));
        reportCursor({ x: cx, y: cy });

        const minX = Math.min(start.x, cx);
        const maxX = Math.max(start.x, cx);
        const minY = Math.min(start.y, cy);
        const maxY = Math.max(start.y, cy);

        setSelectionState({
          contextKey: currentContextKey,
          rect: {
            x: minX,
            y: minY,
            width: maxX - minX + 1,
            height: maxY - minY + 1,
          },
          slotPath: bounds.slotPath,
        });
        return;
      }

      const coords = getPixelCoordinates(event.clientX, event.clientY);
      reportCursor(coords);

      if (
        !isDrawingRef.current ||
        !coords ||
        activeTool === "picker" ||
        activeTool === "fill" ||
        activeTool === "select"
      ) {
        return;
      }

      const prev = lastPixelRef.current ?? coords;
      const linePixels = getLinePixels(prev, coords);
      paintStrokePoints(linePixels);
      lastPixelRef.current = coords;
    },
    [
      activeTool,
      currentContextKey,
      getPixelCoordinates,
      paintStrokePoints,
      reportCursor,
    ]
  );

  const handlePointerUp = useCallback(() => {
    if (isSelectingRef.current) {
      isSelectingRef.current = false;
      const start = selectStartPixelRef.current;
      const cur = selectionStateRef.current;
      selectStartPixelRef.current = null;
      selectSlotBoundsRef.current = null;
      if (
        selectHadRectOnDownRef.current &&
        start &&
        cur &&
        cur.rect.width === 1 &&
        cur.rect.height === 1 &&
        cur.rect.x === start.x &&
        cur.rect.y === start.y
      ) {
        setSelectionState(null);
      }
      selectHadRectOnDownRef.current = false;
      return;
    }

    if (!isDrawingRef.current) return;

    isDrawingRef.current = false;
    lastPixelRef.current = null;

    flushStroke();
    const touched = Array.from(strokePathsRef.current);
    strokePathsRef.current.clear();
    if (touched.length > 0) void commitPaths(touched);
  }, [commitPaths, flushStroke]);

  const handlePointerLeave = useCallback(() => {
    if (!isDrawingRef.current && !isSelectingRef.current) {
      onCursorMove(null, null);
    }
  }, [onCursorMove]);

  // --- Layer Stack Management Operations (Part 2) ---

  const addLayer = useCallback(() => {
    if (!selectedPath || isLoadingTexture) return;
    const stack = layerStacksRef.current.get(selectedPath);
    if (!stack) return;

    const off = document.createElement("canvas");
    off.width = stack.width;
    off.height = stack.height;
    const newId = createLayerId();
    const nextLayer: EditorLayer = {
      id: newId,
      name: `레이어 ${stack.layers.length + 1}`,
      kind: "raster",
      visible: true,
      opacity: 1,
      canvas: off,
    };

    const idx = stack.layers.findIndex((l) => l.id === stack.activeId);
    const insertIdx = idx >= 0 ? idx + 1 : stack.layers.length;
    stack.layers.splice(insertIdx, 0, nextLayer);
    stack.activeId = newId;

    void commitCurrentChange(selectedPath);
  }, [commitCurrentChange, isLoadingTexture, selectedPath]);

  const deleteLayer = useCallback(
    (layerId: string) => {
      if (!selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack || stack.layers.length <= 1) return;

      const idx = stack.layers.findIndex((l) => l.id === layerId);
      if (idx < 0) return;

      stack.layers.splice(idx, 1);
      if (stack.activeId === layerId) {
        const nextIdx = Math.max(0, Math.min(stack.layers.length - 1, idx));
        stack.activeId = stack.layers[nextIdx].id;
      }

      void commitCurrentChange(selectedPath);
    },
    [commitCurrentChange, isLoadingTexture, selectedPath]
  );

  const selectLayer = useCallback(
    (layerId: string) => {
      if (!selectedPath) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack) return;
      if (!stack.layers.some((l) => l.id === layerId)) return;
      stack.activeId = layerId;
      syncLayerUiState(selectedPath);
    },
    [selectedPath, syncLayerUiState]
  );

  const toggleLayerVisibility = useCallback(
    (layerId: string) => {
      if (!selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack) return;
      const target = stack.layers.find((l) => l.id === layerId);
      if (!target) return;

      target.visible = !target.visible;
      void commitCurrentChange(selectedPath);
    },
    [commitCurrentChange, isLoadingTexture, selectedPath]
  );

  const moveLayer = useCallback(
    (layerId: string, direction: "up" | "down") => {
      if (!selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack) return;
      const idx = stack.layers.findIndex((l) => l.id === layerId);
      if (idx < 0) return;

      const swapIdx = direction === "up" ? idx + 1 : idx - 1;
      if (swapIdx < 0 || swapIdx >= stack.layers.length) return;

      const [moved] = stack.layers.splice(idx, 1);
      stack.layers.splice(swapIdx, 0, moved);
      void commitCurrentChange(selectedPath);
    },
    [commitCurrentChange, isLoadingTexture, selectedPath]
  );

  const reorderLayer = useCallback(
    (fromId: string, toId: string) => {
      if (!selectedPath || isLoadingTexture || fromId === toId) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack) return;
      const fromIdx = stack.layers.findIndex((l) => l.id === fromId);
      const toIdx = stack.layers.findIndex((l) => l.id === toId);
      if (fromIdx < 0 || toIdx < 0) return;

      const [moved] = stack.layers.splice(fromIdx, 1);
      stack.layers.splice(toIdx, 0, moved);
      void commitCurrentChange(selectedPath);
    },
    [commitCurrentChange, isLoadingTexture, selectedPath]
  );

  const schedulePreviewSync = useCallback(
    (isLarge: boolean) => {
      if (previewSyncTimerRef.current !== null) {
        window.clearTimeout(previewSyncTimerRef.current);
      }
      previewSyncTimerRef.current = window.setTimeout(
        () => {
          previewSyncTimerRef.current = null;
          syncLivePreview();
        },
        isLarge ? 70 : 16
      );
    },
    [syncLivePreview]
  );

  /** 슬라이더를 끄는 동안 화면만 갱신. 기록은 commitLayerOpacity에서 한 번만 남김 */
  const previewLayerOpacity = useCallback(
    (layerId: string, opacity: number) => {
      if (!selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      const target = stack?.layers.find((l) => l.id === layerId);
      if (!stack || !target) return;

      target.opacity = Math.max(0, Math.min(1, opacity));
      pendingOpacityPathRef.current = selectedPath;
      renderStackToTargets(selectedPath);
      schedulePreviewSync(Math.max(stack.width, stack.height) >= 512);
    },
    [isLoadingTexture, renderStackToTargets, schedulePreviewSync, selectedPath]
  );

  const commitLayerOpacity = useCallback(() => {
    const path = pendingOpacityPathRef.current;
    if (!path) return;
    pendingOpacityPathRef.current = null;
    void commitCurrentChange(path);
  }, [commitCurrentChange]);

  const rasterizeLayer = useCallback(
    async (layerId: string) => {
      if (!selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack) return;
      const idx = stack.layers.findIndex((l) => l.id === layerId);
      if (idx < 0) return;
      const target = stack.layers[idx];
      if (target.kind !== "smart-image" || !target.sourceImage || !target.transform) {
        return;
      }

      const rasterCanvas = document.createElement("canvas");
      rasterCanvas.width = stack.width;
      rasterCanvas.height = stack.height;
      const rCtx = rasterCanvas.getContext("2d", { willReadFrequently: true });
      if (!rCtx) return;

      // 16~64px은 도트 픽셀화(imageSmoothingEnabled=false), 128px 이상 HD는 레이어의 부드러운 보간 설정 유지
      const forcePixelate = stack.width < 128;
      renderSmartImageLayerToCtx(
        rCtx,
        stack.width,
        stack.height,
        target.sourceImage,
        target.transform,
        target.opacity,
        forcePixelate
      );

      stack.layers[idx] = {
        id: target.id,
        name: `${target.name} (${forcePixelate ? "픽셀화" : "병합"})`,
        kind: "raster",
        visible: target.visible,
        opacity: 1,
        canvas: rasterCanvas,
      };
      stack.activeId = target.id;
      setCropState(null);

      await commitCurrentChange(selectedPath);
      onSuccess?.(
        forcePixelate
          ? `원본 이미지 레이어가 현재 해상도(${stack.width}×${stack.height}) 도트 픽셀로 병합 적용되었습니다.`
          : `원본 이미지 레이어가 고해상도(${stack.width}×${stack.height}) 화질을 유지한 채 병합 적용되었습니다.`
      );
    },
    [commitCurrentChange, isLoadingTexture, onSuccess, selectedPath]
  );

  const mergeLayerDown = useCallback(
    async (layerId: string) => {
      if (!selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack || stack.layers.length <= 1) return;

      const idx = stack.layers.findIndex((l) => l.id === layerId);
      if (idx <= 0) return;

      const upper = stack.layers[idx];
      const lower = stack.layers[idx - 1];
      const mergedCanvas = document.createElement("canvas");
      mergedCanvas.width = stack.width;
      mergedCanvas.height = stack.height;
      compositeLayersToCanvas([lower, upper], mergedCanvas, {
        includeSmart: true,
        forcePixelated: stack.width < 128,
      });

      stack.layers.splice(idx - 1, 2, {
        id: lower.id,
        name: lower.kind === "raster" ? lower.name : `${lower.name} (병합)`,
        kind: "raster",
        visible: true,
        opacity: 1,
        canvas: mergedCanvas,
      });
      stack.activeId = lower.id;

      await commitCurrentChange(selectedPath);
      onSuccess?.("선택한 레이어를 아래 레이어와 병합했습니다.");
    },
    [commitCurrentChange, isLoadingTexture, onSuccess, selectedPath]
  );

  // --- Transforms, Resolution Scaling, Reset ---

  const applyTransform = useCallback(
    async (mode: CanvasTransformMode) => {
      if (!selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack) return;

      let nextW = stack.width;
      let nextH = stack.height;
      for (const layer of stack.layers) {
        if (layer.kind === "raster" && layer.canvas) {
          const size = transformCanvasPixels(layer.canvas, mode);
          nextW = size.width;
          nextH = size.height;
        } else if (layer.kind === "smart-image" && layer.transform) {
          const t = layer.transform;
          // 이미 회전된 이미지를 뒤집으면 회전 방향도 반대가 됨
          if (mode === "flip-h") {
            t.offsetX = -t.offsetX;
            t.rotation = -t.rotation;
            t.flipX = !t.flipX;
          } else if (mode === "flip-v") {
            t.offsetY = -t.offsetY;
            t.rotation = -t.rotation;
            t.flipY = !t.flipY;
          } else if (mode === "rotate-cw") {
            const nextOx = -t.offsetY;
            const nextOy = t.offsetX;
            t.offsetX = nextOx;
            t.offsetY = nextOy;
            let rot = t.rotation + 90;
            while (rot > 180) rot -= 360;
            t.rotation = rot;
          }
        }
      }
      stack.width = nextW;
      stack.height = nextH;

      await commitCurrentChange(selectedPath);
    },
    [commitCurrentChange, isLoadingTexture, selectedPath]
  );

  const resizeCurrentTexture = useCallback(
    async (targetWidth: number) => {
      if (!selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack) return;

      const scaleFactor = targetWidth / Math.max(1, stack.width);
      let nextW = Math.max(1, targetWidth);
      let nextH = Math.max(1, Math.round(stack.height * scaleFactor));
      if (nextH > MAX_CANVAS_SIDE) {
        onError?.(
          `${nextW}×${nextH} 크기는 브라우저에서 다룰 수 있는 최대 높이(${MAX_CANVAS_SIDE}px)를 넘습니다. 더 낮은 해상도를 선택하세요.`
        );
        return;
      }

      for (const layer of stack.layers) {
        if (layer.kind === "raster" && layer.canvas) {
          const res = resizeCanvasPixels(layer.canvas, targetWidth);
          nextW = res.width;
          nextH = res.height;
        }
      }
      stack.width = nextW;
      stack.height = nextH;

      if (viewMode === "net") {
        const mainCanvas = canvasRef.current;
        const nextFaceW = nextW;
        const nextFaceH = isAnimatedStripDimensions(nextW, nextH) ? nextW : nextH;
        netFaceSizeRef.current = { width: nextFaceW, height: nextFaceH };
        setNetFaceSize({ width: nextFaceW, height: nextFaceH });
        if (mainCanvas) {
          mainCanvas.width = nextFaceW * 4;
          mainCanvas.height = nextFaceH * 3;
          updateDimensions(mainCanvas.width, mainCanvas.height);
        }
      }

      setCropState(null);
      if (viewMode === "net") blitAllSlotsToNetCanvas();
      await commitCurrentChange(selectedPath);
      onSuccess?.(`텍스처 해상도가 ${nextW}×${nextH}(으)로 변경되었습니다.`);
    },
    [
      blitAllSlotsToNetCanvas,
      commitCurrentChange,
      isLoadingTexture,
      onError,
      onSuccess,
      selectedPath,
      updateDimensions,
      viewMode,
    ]
  );

  const resetCurrentTexture = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !selectedPath || !zipInstance) return;

    const entry = zipInstance.file(selectedPath);
    if (!entry) return;

    try {
      setIsLoadingTexture(true);
      const blob = await entry.async("blob");
      const img = await loadImageFromBlob(blob);

      const width = img.naturalWidth || 16;
      const height = img.naturalHeight || 16;
      const off = document.createElement("canvas");
      off.width = width;
      off.height = height;
      const oCtx = off.getContext("2d", { willReadFrequently: true });
      if (!oCtx) return;
      oCtx.imageSmoothingEnabled = false;
      oCtx.clearRect(0, 0, width, height);
      oCtx.drawImage(img, 0, 0);

      const freshStack = createSingleLayerStackFromCanvas(off);
      freeTransformSessionRef.current = null;
      layerStacksRef.current.set(selectedPath, freshStack);
      layerHistory.reset(selectedPath, freshStack);
      publishSeqRef.current.set(
        selectedPath,
        (publishSeqRef.current.get(selectedPath) ?? 0) + 1
      );

      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(selectedPath);
        if (buf) {
          buf.width = width;
          buf.height = height;
          buf.getContext("2d")?.drawImage(off, 0, 0);
        }
        const faceH = isAnimatedStripDimensions(width, height) ? width : height;
        netFaceSizeRef.current = { width, height: faceH };
        setNetFaceSize({ width, height: faceH });
        canvas.width = width * 4;
        canvas.height = faceH * 3;
        updateDimensions(canvas.width, canvas.height);
        blitAllSlotsToNetCanvas();
      } else {
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d")?.drawImage(off, 0, 0);
        updateDimensions(width, height);
      }

      setFreeTransformState(null);
      setCropState(null);
      setSelectionState(null);
      setFloatingPasteState(null);
      syncLayerUiState(selectedPath);
      syncHistoryFlags();
      syncLivePreview();
      onResetTexture?.(selectedPath);
    } catch (error) {
      onError?.(
        error instanceof Error ? error.message : "원본 텍스처를 복원하지 못했습니다."
      );
    } finally {
      setIsLoadingTexture(false);
    }
  }, [
    blitAllSlotsToNetCanvas,
    layerHistory,
    onError,
    onResetTexture,
    selectedPath,
    syncHistoryFlags,
    syncLayerUiState,
    syncLivePreview,
    updateDimensions,
    viewMode,
    zipInstance,
  ]);

  // --- Non-Destructive Smart Image Layer & Pixelized Import (Part 3) ---

  const importImageToCanvas = useCallback(
    async (file: File, mode: ImageImportMode = "pixelated"): Promise<boolean> => {
      if (!selectedPath || isLoadingTexture) return false;

      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const element = new Image();
          element.onload = () => resolve(element);
          element.onerror = () =>
            reject(new Error("이미지 파일을 디코딩할 수 없습니다."));
          element.src = objectUrl;
        });

        const rawW = img.naturalWidth;
        const rawH = img.naturalHeight;
        if (rawW <= 0 || rawH <= 0) {
          throw new Error("유효하지 않은 이미지 크기입니다.");
        }
        const stack = layerStacksRef.current.get(selectedPath);
        if (!stack) throw new Error("텍스처가 아직 준비되지 않았습니다.");

        const cleanName = file.name.replace(/\.[^.]+$/, "").slice(0, 18) || "이미지";

        if (mode === "hd") {
          // 비파괴 스마트 이미지 레이어로 추가 (캔버스 해상도 16x16 등은 그대로 유지하며 원본 화질 보존)
          smartObjectUrlsRef.current.add(objectUrl);
          const initialTransform: SmartImageTransform = {
            offsetX: 0,
            offsetY: 0,
            scale: 0.85,
            rotation: 0,
            crop: { x: 0, y: 0, width: rawW, height: rawH },
            smooth: true,
          };

          const newId = createLayerId();
          const smartLayer: EditorLayer = {
            id: newId,
            name: `${cleanName} (${rawW}×${rawH})`,
            kind: "smart-image",
            visible: true,
            opacity: 1,
            sourceImage: img,
            sourceUrl: objectUrl,
            naturalWidth: rawW,
            naturalHeight: rawH,
            transform: initialTransform,
          };

          stack.layers.push(smartLayer);
          stack.activeId = newId;

          const published = commitCurrentChange(selectedPath);

          // 삽입 직후 PPT 자유 변형 모드로 바로 이동/크기/회전 조절 가능
          freeTransformSessionRef.current = {
            path: selectedPath,
            layerId: newId,
            smartOrigin: {
              ...initialTransform,
              crop: { ...initialTransform.crop },
            },
          };
          setFreeTransformState({
            contextKey: `${selectedPath}::${viewMode}`,
            adjustments: {
              ...DEFAULT_IMAGE_ADJUSTMENTS,
              offsetX: initialTransform.offsetX,
              offsetY: initialTransform.offsetY,
              scale: initialTransform.scale,
              rotation: initialTransform.rotation,
              smooth: initialTransform.smooth,
            },
          });
          await published;

          onSuccess?.(
            `원본 이미지(${rawW}×${rawH})가 비파괴 레이어로 추가되었습니다. 크기·이동 후 '픽셀화 적용' 또는 'ZIP 내보내기'를 실행하세요.`
          );
          return true;
        }

        // '🖼️ 사진 픽셀화': 즉시 계단 현상(imageSmoothingEnabled=false)으로 새 래스터 레이어 생성
        URL.revokeObjectURL(objectUrl);
        const off = document.createElement("canvas");
        off.width = stack.width;
        off.height = stack.height;
        const oCtx = off.getContext("2d", { willReadFrequently: true });
        if (!oCtx) return false;

        const fitScale = Math.min(stack.width / rawW, stack.height / rawH);
        const drawW = Math.max(1, Math.round(rawW * fitScale));
        const drawH = Math.max(1, Math.round(rawH * fitScale));
        const drawX = Math.floor((stack.width - drawW) / 2);
        const drawY = Math.floor((stack.height - drawH) / 2);

        oCtx.imageSmoothingEnabled = false;
        oCtx.clearRect(0, 0, stack.width, stack.height);
        oCtx.drawImage(img, drawX, drawY, drawW, drawH);

        const newId = createLayerId();
        stack.layers.push({
          id: newId,
          name: `${cleanName} (도트)`,
          kind: "raster",
          visible: true,
          opacity: 1,
          canvas: off,
        });
        stack.activeId = newId;

        await commitCurrentChange(selectedPath);
        onSuccess?.("사진이 픽셀화되어 새 레이어로 추가되었습니다.");
        return true;
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        const message =
          error instanceof Error
            ? error.message
            : "사진을 캔버스에 불러오는 중 오류가 발생했습니다.";
        onError?.(message);
        return false;
      }
    },
    [commitCurrentChange, isLoadingTexture, onError, onSuccess, selectedPath, viewMode]
  );

  // --- Color Adjustments Dialog ---

  const captureAdjustmentSource = useCallback((): HTMLCanvasElement | null => {
    if (!selectedPath || isLoadingTexture) return null;
    const target = resolveActiveRasterTarget(selectedPath);
    if (!target) {
      onError?.(
        "원본 이미지 레이어는 '픽셀화 적용' 후 색감 보정을 적용할 수 있습니다."
      );
      return null;
    }
    return cloneCanvas(target.layerCanvas);
  }, [isLoadingTexture, onError, resolveActiveRasterTarget, selectedPath]);

  const applyImageAdjustments = useCallback(
    async (source: HTMLCanvasElement, adjustments: ImageAdjustments) => {
      if (!selectedPath || isLoadingTexture) return;

      const target = resolveActiveRasterTarget(selectedPath);
      if (!target) return;

      renderAdjustedImageToCanvas(source, target.layerCanvas, adjustments);
      await commitCurrentChange(selectedPath);
      onSuccess?.("이미지 조정이 적용되었습니다.");
    },
    [
      commitCurrentChange,
      isLoadingTexture,
      onSuccess,
      resolveActiveRasterTarget,
      selectedPath,
    ]
  );

  // --- PPT Free Transform (Supports both Smart Image Layer & Raster Layer) ---

  const cancelFreeTransform = useCallback(() => {
    const path = revertFreeTransform();
    if (!path) return;
    setFreeTransformState(null);
    renderStackToTargets(path);
    syncLivePreview();
  }, [renderStackToTargets, revertFreeTransform, syncLivePreview]);

  const startFreeTransform = useCallback(() => {
    if (!selectedPath || isLoadingTexture) return;
    if (freeTransformStateRef.current) {
      cancelFreeTransform();
      return;
    }

    const stack = layerStacksRef.current.get(selectedPath);
    if (!stack) return;
    const active = stack.layers.find((l) => l.id === stack.activeId);
    if (!active) return;

    if (active.kind === "smart-image" && active.transform) {
      freeTransformSessionRef.current = {
        path: selectedPath,
        layerId: active.id,
        smartOrigin: {
          ...active.transform,
          crop: { ...active.transform.crop },
        },
      };
      setFreeTransformState({
        contextKey: `${selectedPath}::${viewMode}`,
        adjustments: {
          ...DEFAULT_IMAGE_ADJUSTMENTS,
          offsetX: active.transform.offsetX,
          offsetY: active.transform.offsetY,
          scale: active.transform.scale,
          rotation: active.transform.rotation,
          smooth: active.transform.smooth,
        },
      });
      return;
    }

    if (active.kind === "raster" && active.canvas) {
      freeTransformSessionRef.current = {
        path: selectedPath,
        layerId: active.id,
        source: cloneCanvas(active.canvas),
      };
      setFreeTransformState({
        contextKey: `${selectedPath}::${viewMode}`,
        adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS },
      });
    }
  }, [cancelFreeTransform, isLoadingTexture, selectedPath, viewMode]);

  const updateFreeTransform = useCallback(
    (next: ImageAdjustments) => {
      const session = freeTransformSessionRef.current;
      if (!session || session.path !== selectedPath) return;
      const active = layerStacksRef.current
        .get(session.path)
        ?.layers.find((l) => l.id === session.layerId);
      if (!active) return;

      setFreeTransformState({
        contextKey: `${selectedPath}::${viewMode}`,
        adjustments: next,
      });

      if (active.kind === "smart-image" && active.transform) {
        active.transform = {
          ...active.transform,
          offsetX: next.offsetX,
          offsetY: next.offsetY,
          scale: next.scale,
          rotation: next.rotation,
          smooth: next.smooth,
        };
        syncLayerUiState(selectedPath);
        schedulePreviewSync(true);
        return;
      }

      const { source } = session;
      if (active.kind === "raster" && active.canvas && source) {
        renderAdjustedImageToCanvas(source, active.canvas, next);
        renderStackToTargets(selectedPath);
        schedulePreviewSync(Math.max(source.width, source.height) >= 512);
      }
    },
    [
      renderStackToTargets,
      schedulePreviewSync,
      selectedPath,
      syncLayerUiState,
      viewMode,
    ]
  );

  const applyFreeTransform = useCallback(async () => {
    const session = freeTransformSessionRef.current;
    if (!session || isLoadingTexture) return;
    if (previewSyncTimerRef.current !== null) {
      window.clearTimeout(previewSyncTimerRef.current);
      previewSyncTimerRef.current = null;
    }
    await commitCurrentChange(session.path);
    onSuccess?.("이미지 위치·크기·회전 조정이 적용되었습니다.");
  }, [commitCurrentChange, isLoadingTexture, onSuccess]);

  // --- Pixel Selection, Copy, Cut & Floating Paste ---

  const resolveSelectionRegion = useCallback(() => {
    if (!selectedPath) return null;

    const currentSel = selectionStateRef.current;
    if (viewMode === "net") {
      const { width: fw, height: fh } = netFaceSizeRef.current;
      const targetSlot =
        (currentSel?.slotPath &&
          netSlotsRef.current.find((s) => s.path === currentSel.slotPath)) ||
        (currentSel
          ? resolveSlotAtNetPixel(currentSel.rect.x, currentSel.rect.y)?.slot
          : undefined) ||
        netSlotsRef.current.find((s) => s.path === selectedPath) ||
        netSlotsRef.current[0];

      if (!targetSlot) return null;
      const stack = layerStacksRef.current.get(targetSlot.path);
      if (!stack) return null;

      const bufH = isAnimatedStripDimensions(stack.width, stack.height)
        ? stack.width
        : stack.height;
      const localX = currentSel
        ? currentSel.rect.x - targetSlot.col * fw
        : 0;
      const localY = currentSel
        ? currentSel.rect.y - targetSlot.row * fh
        : 0;
      const localW = currentSel ? currentSel.rect.width : fw;
      const localH = currentSel ? currentSel.rect.height : fh;

      const rx = Math.max(
        0,
        Math.min(stack.width - 1, Math.floor((localX / fw) * stack.width))
      );
      const ry = Math.max(
        0,
        Math.min(bufH - 1, Math.floor((localY / fh) * bufH))
      );
      const rw = Math.max(
        1,
        Math.min(stack.width - rx, Math.round((localW / fw) * stack.width))
      );
      const rh = Math.max(
        1,
        Math.min(bufH - ry, Math.round((localH / fh) * bufH))
      );

      return {
        targetPath: targetSlot.path,
        stack,
        rx,
        ry,
        rw,
        rh,
        hasMarquee: Boolean(currentSel),
      };
    }

    const stack = layerStacksRef.current.get(selectedPath);
    if (!stack) return null;
    const rx = currentSel
      ? Math.max(0, Math.min(stack.width - 1, currentSel.rect.x))
      : 0;
    const ry = currentSel
      ? Math.max(0, Math.min(stack.height - 1, currentSel.rect.y))
      : 0;
    const rw = currentSel
      ? Math.max(1, Math.min(stack.width - rx, currentSel.rect.width))
      : stack.width;
    const rh = currentSel
      ? Math.max(1, Math.min(stack.height - ry, currentSel.rect.height))
      : stack.height;

    return {
      targetPath: selectedPath,
      stack,
      rx,
      ry,
      rw,
      rh,
      hasMarquee: Boolean(currentSel),
    };
  }, [selectedPath, viewMode, resolveSlotAtNetPixel]);

  const selectAllPixels = useCallback(() => {
    if (!selectedPath || isLoadingTexture) return;
    if (viewMode === "net") {
      const slot =
        netSlotsRef.current.find((s) => s.path === selectedPath) ||
        netSlotsRef.current[0];
      if (!slot) return;
      const { width: fw, height: fh } = netFaceSizeRef.current;
      setSelectionState({
        contextKey: currentContextKey,
        rect: {
          x: slot.col * fw,
          y: slot.row * fh,
          width: fw,
          height: fh,
        },
        slotPath: slot.path,
      });
      onSuccess?.(`${slot.label} 전체(${fw}×${fh})를 선택했습니다.`);
      return;
    }

    const stack = layerStacksRef.current.get(selectedPath);
    if (!stack) return;
    setSelectionState({
      contextKey: currentContextKey,
      rect: { x: 0, y: 0, width: stack.width, height: stack.height },
      slotPath: selectedPath,
    });
    onSuccess?.(`캔버스 전체(${stack.width}×${stack.height})를 선택했습니다.`);
  }, [currentContextKey, isLoadingTexture, onSuccess, selectedPath, viewMode]);

  const clearSelection = useCallback(() => {
    setSelectionState(null);
  }, []);

  const copySelection = useCallback(
    async (options?: { cut?: boolean; merged?: boolean }): Promise<boolean> => {
      if (!selectedPath || isLoadingTexture) return false;
      const region = resolveSelectionRegion();
      if (!region) return false;

      const { targetPath, stack, rx, ry, rw, rh, hasMarquee } = region;
      const activeLayer = stack.layers.find((l) => l.id === stack.activeId);

      if (options?.cut && (!activeLayer || activeLayer.kind !== "raster" || !activeLayer.canvas)) {
        onError?.(
          "원본 이미지 레이어는 '픽셀화 적용' 후 잘라내기할 수 있습니다."
        );
        return false;
      }

      const clip = document.createElement("canvas");
      clip.width = rw;
      clip.height = rh;
      const cCtx = clip.getContext("2d", { willReadFrequently: true });
      if (!cCtx) return false;
      cCtx.imageSmoothingEnabled = false;
      cCtx.clearRect(0, 0, rw, rh);

      let usedCompositeFallback = false;
      if (
        !options?.merged &&
        activeLayer?.kind === "raster" &&
        activeLayer.canvas
      ) {
        cCtx.drawImage(activeLayer.canvas, rx, ry, rw, rh, 0, 0, rw, rh);
        if (!options?.cut && stack.layers.length > 1) {
          const data = cCtx.getImageData(0, 0, rw, rh).data;
          let hasOpaque = false;
          for (let i = 3; i < data.length; i += 4) {
            if (data[i] > 0) {
              hasOpaque = true;
              break;
            }
          }
          if (!hasOpaque) {
            const flat = renderFlattenedCanvasFromStack(stack);
            cCtx.clearRect(0, 0, rw, rh);
            cCtx.drawImage(flat, rx, ry, rw, rh, 0, 0, rw, rh);
            usedCompositeFallback = true;
          }
        }
      } else {
        const flat = renderFlattenedCanvasFromStack(stack);
        cCtx.drawImage(flat, rx, ry, rw, rh, 0, 0, rw, rh);
      }

      if (options?.cut && activeLayer?.kind === "raster" && activeLayer.canvas) {
        const lCtx = activeLayer.canvas.getContext("2d", {
          willReadFrequently: true,
        });
        if (!lCtx) return false;
        lCtx.clearRect(rx, ry, rw, rh);
        await commitCurrentChange(targetPath);
      }

      const previewUrl = clip.toDataURL("image/png");
      const sourceName =
        targetPath.slice(targetPath.lastIndexOf("/") + 1) || "텍스처";
      clipboardCanvasRef.current = clip;
      setClipboardInfo({
        width: rw,
        height: rh,
        previewUrl,
        sourceName,
      });

      if (options?.cut) {
        onSuccess?.(`선택 영역(${rw}×${rh} px)을 잘라냈습니다.`);
      } else if (usedCompositeFallback) {
        onSuccess?.(
          `현재 레이어가 비어 있어 보이는 화면 기준으로 ${rw}×${rh} px를 복사했습니다.`
        );
      } else {
        onSuccess?.(
          `${hasMarquee ? "선택 영역" : "현재 텍스처"}(${rw}×${rh} px)을 복사했습니다. Ctrl+V로 붙여넣으세요.`
        );
      }
      return true;
    },
    [
      commitCurrentChange,
      isLoadingTexture,
      onError,
      onSuccess,
      resolveSelectionRegion,
      selectedPath,
    ]
  );

  const cutSelection = useCallback(async (): Promise<boolean> => {
    return copySelection({ cut: true });
  }, [copySelection]);

  const deleteSelectionPixels = useCallback(async (): Promise<boolean> => {
    if (!selectedPath || isLoadingTexture || !selectionStateRef.current) {
      return false;
    }
    const region = resolveSelectionRegion();
    if (!region) return false;

    const { targetPath, stack, rx, ry, rw, rh } = region;
    const activeLayer = stack.layers.find((l) => l.id === stack.activeId);
    if (!activeLayer || activeLayer.kind !== "raster" || !activeLayer.canvas) {
      onError?.(
        "원본 이미지 레이어는 '픽셀화 적용' 후 선택 영역을 삭제할 수 있습니다."
      );
      return false;
    }

    const lCtx = activeLayer.canvas.getContext("2d", {
      willReadFrequently: true,
    });
    if (!lCtx) return false;

    lCtx.clearRect(rx, ry, rw, rh);
    await commitCurrentChange(targetPath);
    onSuccess?.(`선택 영역(${rw}×${rh} px) 픽셀을 지웠습니다.`);
    return true;
  }, [
    commitCurrentChange,
    isLoadingTexture,
    onError,
    onSuccess,
    resolveSelectionRegion,
    selectedPath,
  ]);

  const stampFloatingPasteToLayer = useCallback(
    async (
      fp: {
        x: number;
        y: number;
        canvas: HTMLCanvasElement;
        targetPath: string;
      },
      asNewLayer = false
    ) => {
      if (!selectedPath) return;

      let targetPath = fp.targetPath || selectedPath;
      let tx = Math.round(fp.x);
      let ty = Math.round(fp.y);
      let pasteW = fp.canvas.width;
      let pasteH = fp.canvas.height;

      if (viewMode === "net") {
        const { width: fw, height: fh } = netFaceSizeRef.current;
        const centerX = fp.x + fp.canvas.width / 2;
        const centerY = fp.y + fp.canvas.height / 2;
        const hitSlot =
          netSlotsRef.current.find(
            (s) =>
              centerX >= s.col * fw &&
              centerX < (s.col + 1) * fw &&
              centerY >= s.row * fh &&
              centerY < (s.row + 1) * fh
          ) ||
          netSlotsRef.current.find((s) => s.path === targetPath) ||
          netSlotsRef.current.find((s) => s.path === selectedPath);

        if (!hitSlot) return;
        targetPath = hitSlot.path;
        const stack = layerStacksRef.current.get(targetPath);
        if (!stack) return;
        const bufH = isAnimatedStripDimensions(stack.width, stack.height)
          ? stack.width
          : stack.height;
        const localX = fp.x - hitSlot.col * fw;
        const localY = fp.y - hitSlot.row * fh;
        tx = Math.round((localX / fw) * stack.width);
        ty = Math.round((localY / fh) * bufH);
        pasteW = Math.max(1, Math.round((fp.canvas.width / fw) * stack.width));
        pasteH = Math.max(1, Math.round((fp.canvas.height / fh) * bufH));
      }

      const stack = layerStacksRef.current.get(targetPath);
      if (!stack) return;

      const activeLayer = stack.layers.find((l) => l.id === stack.activeId);
      if (
        asNewLayer ||
        !activeLayer ||
        activeLayer.kind !== "raster" ||
        !activeLayer.canvas
      ) {
        const off = document.createElement("canvas");
        off.width = stack.width;
        off.height = stack.height;
        const oCtx = off.getContext("2d", { willReadFrequently: true });
        if (!oCtx) return;
        oCtx.imageSmoothingEnabled = false;
        oCtx.drawImage(fp.canvas, tx, ty, pasteW, pasteH);

        const newId = createLayerId();
        const nextLayer: EditorLayer = {
          id: newId,
          name: `붙여넣기 (${fp.canvas.width}×${fp.canvas.height})`,
          kind: "raster",
          visible: true,
          opacity: 1,
          canvas: off,
        };
        const idx = stack.layers.findIndex((l) => l.id === stack.activeId);
        const insertIdx = idx >= 0 ? idx + 1 : stack.layers.length;
        stack.layers.splice(insertIdx, 0, nextLayer);
        stack.activeId = newId;
      } else {
        const lCtx = activeLayer.canvas.getContext("2d", {
          willReadFrequently: true,
        });
        if (!lCtx) return;
        lCtx.imageSmoothingEnabled = false;
        lCtx.drawImage(fp.canvas, tx, ty, pasteW, pasteH);
      }

      await commitCurrentChange(targetPath);
    },
    [commitCurrentChange, selectedPath, viewMode]
  );

  const pastePixels = useCallback(async () => {
    if (!selectedPath || isLoadingTexture) return;
    const clip = clipboardCanvasRef.current;
    if (!clip) {
      onError?.("복사된 픽셀이 없습니다. 먼저 영역 선택(M) 또는 Ctrl+C로 복사하세요.");
      return;
    }

    if (floatingPasteStateRef.current) {
      await stampFloatingPasteToLayer(floatingPasteStateRef.current, false);
    }

    const canvas = canvasRef.current;
    const cw = canvas?.width ?? 16;
    const ch = canvas?.height ?? 16;
    const currentSel = selectionStateRef.current;

    let initX = Math.max(0, Math.floor((cw - clip.width) / 2));
    let initY = Math.max(0, Math.floor((ch - clip.height) / 2));
    let targetPath = selectedPath;

    if (viewMode === "net") {
      const { width: fw, height: fh } = netFaceSizeRef.current;
      const slot =
        (currentSel?.slotPath &&
          netSlotsRef.current.find((s) => s.path === currentSel.slotPath)) ||
        netSlotsRef.current.find((s) => s.path === selectedPath) ||
        netSlotsRef.current[0];
      if (slot) {
        targetPath = slot.path;
        initX = currentSel
          ? currentSel.rect.x
          : slot.col * fw + Math.max(0, Math.floor((fw - clip.width) / 2));
        initY = currentSel
          ? currentSel.rect.y
          : slot.row * fh + Math.max(0, Math.floor((fh - clip.height) / 2));
      }
    } else if (currentSel) {
      initX = Math.max(0, Math.min(Math.max(0, cw - clip.width), currentSel.rect.x));
      initY = Math.max(0, Math.min(Math.max(0, ch - clip.height), currentSel.rect.y));
    }

    const previewUrl = clip.toDataURL("image/png");
    setFloatingPasteState({
      contextKey: currentContextKey,
      x: initX,
      y: initY,
      canvas: clip,
      previewUrl,
      targetPath,
    });
    onSuccess?.(
      "붙여넣기 미리보기가 열렸습니다. 드래그/방향키로 위치를 맞춘 뒤 Enter 또는 '확정'을 누르세요."
    );
  }, [
    currentContextKey,
    isLoadingTexture,
    onError,
    onSuccess,
    selectedPath,
    stampFloatingPasteToLayer,
    viewMode,
  ]);

  const moveFloatingPaste = useCallback(
    (nextX: number, nextY: number) => {
      setFloatingPasteState((prev) => {
        if (!prev || prev.contextKey !== currentContextKey) return prev;
        return {
          ...prev,
          x: Math.round(nextX),
          y: Math.round(nextY),
        };
      });
    },
    [currentContextKey]
  );

  const nudgeFloatingPaste = useCallback(
    (dx: number, dy: number) => {
      setFloatingPasteState((prev) => {
        if (!prev || prev.contextKey !== currentContextKey) return prev;
        return {
          ...prev,
          x: prev.x + dx,
          y: prev.y + dy,
        };
      });
    },
    [currentContextKey]
  );

  const commitPaste = useCallback(
    async (asNewLayer = false) => {
      const current = floatingPasteStateRef.current;
      if (!current || isLoadingTexture) return;
      await stampFloatingPasteToLayer(current, asNewLayer);
      setFloatingPasteState(null);
      onSuccess?.(
        asNewLayer
          ? `붙여넣은 픽셀(${current.canvas.width}×${current.canvas.height})을 새 레이어로 확정했습니다.`
          : `붙여넣은 픽셀(${current.canvas.width}×${current.canvas.height})을 적용했습니다.`
      );
    },
    [isLoadingTexture, onSuccess, stampFloatingPasteToLayer]
  );

  const cancelPaste = useCallback(() => {
    setFloatingPasteState(null);
  }, []);

  // --- Non-Destructive Crop for Smart Image OR Raster Crop ---

  const cancelCrop = useCallback(() => {
    setCropState(null);
  }, []);

  const startCrop = useCallback(() => {
    if (!selectedPath || isLoadingTexture) return;
    if (cropRectRef.current) {
      setCropState(null);
      return;
    }

    const stack = layerStacksRef.current.get(selectedPath);
    if (!stack) return;
    const active = stack.layers.find((l) => l.id === stack.activeId);

    if (active?.kind === "smart-image" && active.transform) {
      setCropState({
        contextKey: `${selectedPath}::${viewMode}`,
        rect: { ...active.transform.crop },
      });
      return;
    }

    const baseW =
      viewMode === "net" ? netFaceSizeRef.current.width : stack.width;
    const baseH =
      viewMode === "net" ? netFaceSizeRef.current.height : stack.height;
    const marginX = Math.max(1, Math.floor(baseW * 0.1));
    const marginY = Math.max(1, Math.floor(baseH * 0.1));
    const rect: CropRect =
      baseW >= 4 && baseH >= 4
        ? {
            x: marginX,
            y: marginY,
            width: Math.max(1, baseW - marginX * 2),
            height: Math.max(1, baseH - marginY * 2),
          }
        : { x: 0, y: 0, width: baseW, height: baseH };

    setCropState({
      contextKey: `${selectedPath}::${viewMode}`,
      rect,
    });
  }, [isLoadingTexture, selectedPath, viewMode]);

  const updateCropRect = useCallback(
    (next: CropRect) => {
      if (!selectedPath) return;
      setCropState({
        contextKey: `${selectedPath}::${viewMode}`,
        rect: next,
      });
    },
    [selectedPath, viewMode]
  );

  const applyCrop = useCallback(
    async (mode: "trim" | "mask") => {
      const rect = cropRectRef.current;
      if (!rect || !selectedPath || isLoadingTexture) return;
      const stack = layerStacksRef.current.get(selectedPath);
      if (!stack) return;
      const active = stack.layers.find((l) => l.id === stack.activeId);

      // 스마트 이미지 레이어: 원본 픽셀 손실 없이 transform.crop만 갱신 (비파괴 크롭!)
      if (active?.kind === "smart-image" && active.transform) {
        const natW = Math.max(1, active.naturalWidth || rect.width);
        const natH = Math.max(1, active.naturalHeight || rect.height);
        const cx = Math.max(0, Math.min(natW - 1, Math.round(rect.x)));
        const cy = Math.max(0, Math.min(natH - 1, Math.round(rect.y)));
        const cw = Math.max(1, Math.min(natW - cx, Math.round(rect.width)));
        const ch = Math.max(1, Math.min(natH - cy, Math.round(rect.height)));
        active.transform = {
          ...active.transform,
          crop: { x: cx, y: cy, width: cw, height: ch },
        };
        setCropState(null);
        await commitCurrentChange(selectedPath);
        onSuccess?.(
          `이미지 레이어가 비파괴 영역(${cw}×${ch})으로 잘렸습니다. (원본 화질 유지)`
        );
        return;
      }

      const scaleX =
        viewMode === "net"
          ? stack.width / Math.max(1, netFaceSizeRef.current.width)
          : 1;
      const scaleY =
        viewMode === "net"
          ? (isAnimatedStripDimensions(stack.width, stack.height)
              ? stack.width
              : stack.height) / Math.max(1, netFaceSizeRef.current.height)
          : 1;

      const scaledRect: CropRect = {
        x: Math.round(rect.x * scaleX),
        y: Math.round(rect.y * scaleY),
        width: Math.max(1, Math.round(rect.width * scaleX)),
        height: Math.max(1, Math.round(rect.height * scaleY)),
      };

      if (mode === "mask") {
        if (active?.kind === "raster" && active.canvas) {
          cropCanvasPixels(active.canvas, scaledRect, "mask");
        }
        setCropState(null);
        await commitCurrentChange(selectedPath);
        onSuccess?.("선택 영역 바깥을 투명하게 정리했습니다.");
        return;
      }

      let nextW = stack.width;
      let nextH = stack.height;
      for (const layer of stack.layers) {
        if (layer.kind === "raster" && layer.canvas) {
          const size = cropCanvasPixels(layer.canvas, scaledRect, "trim");
          nextW = size.width;
          nextH = size.height;
        }
      }
      stack.width = nextW;
      stack.height = nextH;

      if (viewMode === "net") {
        const mainCanvas = canvasRef.current;
        netFaceSizeRef.current = { width: nextW, height: nextH };
        setNetFaceSize({ width: nextW, height: nextH });
        if (mainCanvas) {
          mainCanvas.width = nextW * 4;
          mainCanvas.height = nextH * 3;
          updateDimensions(mainCanvas.width, mainCanvas.height);
        }
      }

      setCropState(null);
      await commitCurrentChange(selectedPath);
      onSuccess?.(`선택 영역(${nextW}×${nextH})으로 잘랐습니다.`);
    },
    [
      commitCurrentChange,
      isLoadingTexture,
      onSuccess,
      selectedPath,
      updateDimensions,
      viewMode,
    ]
  );

  // --- Undo / Redo across Multi-Layer & Smart Image Stacks ---

  const restoreStates = useCallback(
    (restored: readonly PathState<LayerStackEntry>[]) => {
      if (!selectedPath || restored.length === 0) return;
      for (const { path, state } of restored) {
        layerStacksRef.current.set(path, state);
      }

      if (viewMode === "net") {
        for (const { path, state } of restored) {
          const buf = netBuffersRef.current.get(path);
          if (buf) {
            buf.width = state.width;
            buf.height = state.height;
            compositeLayersToCanvas(state.layers, buf, { includeSmart: false });
          }
          if (path === selectedPath) {
            const size = {
              width: state.width,
              height: isAnimatedStripDimensions(state.width, state.height)
                ? state.width
                : state.height,
            };
            netFaceSizeRef.current = size;
            setNetFaceSize(size);
            const mainCanvas = canvasRef.current;
            if (mainCanvas) {
              mainCanvas.width = size.width * 4;
              mainCanvas.height = size.height * 3;
              updateDimensions(mainCanvas.width, mainCanvas.height);
            }
          }
        }
        blitAllSlotsToNetCanvas();
        syncLayerUiState(selectedPath);
      } else {
        renderStackToTargets(selectedPath);
      }

      syncHistoryFlags();
      syncLivePreview();
      void publishTextures(restored.map(({ path }) => path));
    },
    [
      blitAllSlotsToNetCanvas,
      publishTextures,
      renderStackToTargets,
      selectedPath,
      syncHistoryFlags,
      syncLayerUiState,
      syncLivePreview,
      updateDimensions,
      viewMode,
    ]
  );

  const undo = useCallback(() => {
    if (isDrawingRef.current || isLoadingTexture) return;
    if (freeTransformSessionRef.current) {
      cancelFreeTransform();
      return;
    }
    restoreStates(layerHistory.undo(getHistoryPaths()));
  }, [
    cancelFreeTransform,
    getHistoryPaths,
    isLoadingTexture,
    layerHistory,
    restoreStates,
  ]);

  const redo = useCallback(() => {
    if (isDrawingRef.current || isLoadingTexture) return;
    if (freeTransformSessionRef.current) return;
    restoreStates(layerHistory.redo(getHistoryPaths()));
  }, [getHistoryPaths, isLoadingTexture, layerHistory, restoreStates]);

  return {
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
  };
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type JSZip from "jszip";
import { resolveBlockFacePaths } from "@/lib/block-face-resolver";
import {
  canvasToPngBlob,
  cropCanvasPixels,
  floodFillPixels,
  getLinePixels,
  loadImageFromBlob,
  paintBrushAtPixel,
  renderAdjustedImageToCanvas,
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
  type EditorTool,
  type ImageAdjustments,
  type ImageImportMode,
  type NetFaceSlot,
} from "@/types/editor";

const MAX_HISTORY_STEPS = 50;

interface PathHistory {
  stack: ImageData[];
  index: number;
}

interface NetTransactionChange {
  path: string;
  before: ImageData;
  after: ImageData;
}

interface NetHistory {
  stack: NetTransactionChange[][];
  index: number;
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

function cloneImageData(src: ImageData): ImageData {
  return new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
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

  // 텍스처 경로별 영구 실행취소/다시실행 스택 (블록 전환 시에도 유지)
  const perPathHistoryRef = useRef<Map<string, PathHistory>>(new Map());
  // 전개도(6면) 편집용 트랜잭션 히스토리 스택
  const netHistoryRef = useRef<Map<string, NetHistory>>(new Map());

  // 전개도 모드에서 각 고유 텍스처별 오프스크린 버퍼
  const netBuffersRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const netSlotsRef = useRef<NetFaceSlot[]>([]);
  const netFaceSizeRef = useRef<{ width: number; height: number }>({
    width: 16,
    height: 16,
  });
  const netBeforeMapRef = useRef<Map<string, ImageData>>(new Map());
  const netTouchedPathsRef = useRef<Set<string>>(new Set());
  const netKeyRef = useRef<string>("");

  const isDrawingRef = useRef(false);
  const lastPixelRef = useRef<CursorPosition | null>(null);
  const hasDrawnRef = useRef(false);
  const freeTransformSourceRef = useRef<HTMLCanvasElement | null>(null);
  const freeTransformBaseRef = useRef<HTMLCanvasElement | null>(null);
  const freeTransformRestoreRef = useRef<{
    width: number;
    height: number;
    imageData: ImageData;
    netFaceW?: number;
    netFaceH?: number;
  } | null>(null);
  const freeTransformStateRef = useRef<ImageAdjustments | null>(null);
  const cropRectRef = useRef<CropRect | null>(null);
  const previewSyncTimerRef = useRef<number | null>(null);

  const [canvasSize, setCanvasSize] = useState({ width: 16, height: 16 });
  const [netFaceSize, setNetFaceSize] = useState({ width: 16, height: 16 });
  const [netSlots, setNetSlots] = useState<NetFaceSlot[]>([]);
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

  const currentContextKey = `${selectedPath ?? ""}::${viewMode}`;
  const freeTransform =
    freeTransformState && freeTransformState.contextKey === currentContextKey
      ? freeTransformState.adjustments
      : null;
  const cropRect =
    cropState && cropState.contextKey === currentContextKey
      ? cropState.rect
      : null;

  useEffect(() => {
    freeTransformStateRef.current = freeTransform;
  }, [freeTransform]);

  useEffect(() => {
    cropRectRef.current = cropRect;
  }, [cropRect]);

  useEffect(() => {
    freeTransformSourceRef.current = null;
    freeTransformBaseRef.current = null;
    freeTransformRestoreRef.current = null;
  }, [selectedPath, viewMode, zipInstance]);

  // 새 리소스팩이 로드될 때만 히스토리 초기화
  useEffect(() => {
    perPathHistoryRef.current.clear();
    netHistoryRef.current.clear();
  }, [zipInstance]);

  const syncLivePreview = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || canvas.width === 0 || canvas.height === 0) {
      setLivePreviewUrl(null);
      return;
    }

    if (viewMode === "net" && selectedPath) {
      const activeBuffer = netBuffersRef.current.get(selectedPath);
      setLivePreviewUrl(activeBuffer ? activeBuffer.toDataURL("image/png") : null);
      return;
    }

    setLivePreviewUrl(canvas.toDataURL("image/png"));
  }, [selectedPath, viewMode]);

  const syncHistoryFlags = useCallback(() => {
    if (viewMode === "net") {
      const nh = netHistoryRef.current.get(netKeyRef.current);
      if (!nh) {
        setCanUndo(false);
        setCanRedo(false);
        return;
      }
      setCanUndo(nh.index >= 0);
      setCanRedo(nh.index < nh.stack.length - 1);
      return;
    }

    if (!selectedPath) {
      setCanUndo(false);
      setCanRedo(false);
      return;
    }
    const ph = perPathHistoryRef.current.get(selectedPath);
    setCanUndo(Boolean(ph && ph.index > 0));
    setCanRedo(Boolean(ph && ph.index >= 0 && ph.index < ph.stack.length - 1));
  }, [selectedPath, viewMode]);

  const updateDimensions = useCallback(
    (width: number, height: number) => {
      const next = { width, height };
      setCanvasSize(next);
      onCanvasSizeChange(next);
    },
    [onCanvasSizeChange]
  );

  const pushPathHistorySnapshot = useCallback((path: string, snapshot: ImageData) => {
    let entry = perPathHistoryRef.current.get(path);
    if (!entry) {
      entry = { stack: [cloneImageData(snapshot)], index: 0 };
      perPathHistoryRef.current.set(path, entry);
      return;
    }

    const trimmed = entry.stack.slice(0, entry.index + 1);
    trimmed.push(cloneImageData(snapshot));
    if (trimmed.length > MAX_HISTORY_STEPS) {
      trimmed.shift();
    }
    entry.stack = trimmed;
    entry.index = trimmed.length - 1;
  }, []);

  const blitAllSlotsToNetCanvas = useCallback((onlyPath?: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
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
      const srcH = buf.height > buf.width ? buf.width : buf.height;
      ctx.clearRect(dx, dy, fw, fh);
      ctx.drawImage(buf, 0, 0, srcW, srcH, dx, dy, fw, fh);
    }
  }, []);

  // 선택된 텍스처 / 모드에 따라 단일 캔버스 또는 6면 전개도 캔버스 로드
  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;

    if (!selectedPath || !canvas || !zipInstance) {
      setNetSlots([]);
      netSlotsRef.current = [];
      netBuffersRef.current.clear();
      setCanUndo(false);
      setCanRedo(false);
      setLivePreviewUrl(null);
      return;
    }

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const loadSingle = async () => {
      setIsLoadingTexture(true);
      try {
        setNetSlots([]);
        netSlotsRef.current = [];

        const existingHistory = perPathHistoryRef.current.get(selectedPath);
        if (existingHistory && existingHistory.stack.length > 0) {
          const currentSnapshot = existingHistory.stack[existingHistory.index];
          canvas.width = currentSnapshot.width;
          canvas.height = currentSnapshot.height;
          ctx.imageSmoothingEnabled = false;
          ctx.putImageData(currentSnapshot, 0, 0);
          updateDimensions(currentSnapshot.width, currentSnapshot.height);
          syncHistoryFlags();
          syncLivePreview();
          return;
        }

        const editedBlob = modifiedTexturesRef.current.get(selectedPath);
        const sourceBlob =
          editedBlob ?? (await zipInstance.file(selectedPath)?.async("blob"));

        if (!sourceBlob) {
          throw new Error(`ZIP 내부에서 파일을 찾을 수 없습니다: ${selectedPath}`);
        }

        const img = await loadImageFromBlob(sourceBlob);
        if (cancelled) return;

        const width = img.naturalWidth || 16;
        const height = img.naturalHeight || 16;
        canvas.width = width;
        canvas.height = height;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0);
        updateDimensions(width, height);

        const initialSnapshot = ctx.getImageData(0, 0, width, height);
        perPathHistoryRef.current.set(selectedPath, {
          stack: [cloneImageData(initialSnapshot)],
          index: 0,
        });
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
        const uniquePaths = Array.from(new Set(slots.map((s) => s.path))).sort();
        const nextNetKey = uniquePaths.join("|");

        const buffers = new Map<string, HTMLCanvasElement>();
        let baseW = 16;
        let baseH = 16;

        await Promise.all(
          uniquePaths.map(async (path) => {
            const existingPathHist = perPathHistoryRef.current.get(path);
            const off = document.createElement("canvas");
            const offCtx = off.getContext("2d", { willReadFrequently: true });
            if (!offCtx) return;

            if (existingPathHist && existingPathHist.stack.length > 0) {
              const snap = existingPathHist.stack[existingPathHist.index];
              off.width = snap.width;
              off.height = snap.height;
              offCtx.imageSmoothingEnabled = false;
              offCtx.putImageData(snap, 0, 0);
              if (path === selectedPath) {
                baseW = snap.width;
                baseH = snap.height;
              }
              buffers.set(path, off);
              return;
            }

            const blob =
              modifiedTexturesRef.current.get(path) ??
              (await zipInstance.file(path)?.async("blob"));
            if (!blob) return;

            const img = await loadImageFromBlob(blob);
            if (cancelled) return;

            const w = img.naturalWidth || 16;
            const h = img.naturalHeight || 16;
            off.width = w;
            off.height = h;
            offCtx.imageSmoothingEnabled = false;
            offCtx.clearRect(0, 0, w, h);
            offCtx.drawImage(img, 0, 0);
            if (path === selectedPath) {
              baseW = w;
              baseH = h;
            }

            const initSnap = offCtx.getImageData(0, 0, w, h);
            perPathHistoryRef.current.set(path, {
              stack: [cloneImageData(initSnap)],
              index: 0,
            });
            buffers.set(path, off);
          })
        );

        if (cancelled) return;

        // 정사각형이 아닌 애니메이션 스트립 등 예외가 있으면 첫 프레임 크기 기준 정규화
        const faceW = baseW;
        const faceH = baseH > baseW ? baseW : baseH;

        netKeyRef.current = nextNetKey;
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
          const srcH = buf.height > buf.width ? buf.width : buf.height;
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

        if (!netHistoryRef.current.has(nextNetKey)) {
          netHistoryRef.current.set(nextNetKey, { stack: [], index: -1 });
        }

        updateDimensions(netW, netH);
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
    selectedPath,
    viewMode,
    zipInstance,
    onError,
    syncHistoryFlags,
    syncLivePreview,
    updateDimensions,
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

  const captureNetBeforeSnapshots = useCallback(() => {
    netBeforeMapRef.current.clear();
    netTouchedPathsRef.current.clear();
    for (const [path, buf] of netBuffersRef.current.entries()) {
      const bCtx = buf.getContext("2d", { willReadFrequently: true });
      if (!bCtx) continue;
      netBeforeMapRef.current.set(
        path,
        bCtx.getImageData(0, 0, buf.width, buf.height)
      );
    }
  }, []);

  const commitNetTransaction = useCallback(async () => {
    const touched = Array.from(netTouchedPathsRef.current);
    netTouchedPathsRef.current.clear();
    if (touched.length === 0) return;

    const changes: NetTransactionChange[] = [];
    const blobUpdates: { path: string; blob: Blob }[] = [];

    for (const path of touched) {
      const buf = netBuffersRef.current.get(path);
      const before = netBeforeMapRef.current.get(path);
      const bCtx = buf?.getContext("2d", { willReadFrequently: true });
      if (!buf || !before || !bCtx) continue;

      const after = bCtx.getImageData(0, 0, buf.width, buf.height);
      changes.push({
        path,
        before: cloneImageData(before),
        after: cloneImageData(after),
      });

      pushPathHistorySnapshot(path, after);
      const blob = await canvasToPngBlob(buf);
      blobUpdates.push({ path, blob });
    }

    if (changes.length > 0) {
      const key = netKeyRef.current;
      let nh = netHistoryRef.current.get(key);
      if (!nh) {
        nh = { stack: [], index: -1 };
        netHistoryRef.current.set(key, nh);
      }
      const trimmed = nh.stack.slice(0, nh.index + 1);
      trimmed.push(changes);
      if (trimmed.length > MAX_HISTORY_STEPS) {
        trimmed.shift();
      }
      nh.stack = trimmed;
      nh.index = trimmed.length - 1;
    }

    syncHistoryFlags();
    syncLivePreview();

    if (blobUpdates.length > 0) {
      onCommitTextures(blobUpdates);
    }
  }, [onCommitTextures, pushPathHistorySnapshot, syncHistoryFlags, syncLivePreview]);

  const commitSingleSnapshot = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas || !selectedPath) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height);
    pushPathHistorySnapshot(selectedPath, snapshot);
    syncHistoryFlags();
    syncLivePreview();

    try {
      const blob = await canvasToPngBlob(canvas);
      onCommitTextures([{ path: selectedPath, blob }]);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "텍스처 저장에 실패했습니다.";
      onError?.(message);
    }
  }, [
    onCommitTextures,
    onError,
    pushPathHistorySnapshot,
    selectedPath,
    syncHistoryFlags,
    syncLivePreview,
  ]);

  const applyToolAtPixel = useCallback(
    (x: number, y: number) => {
      if (viewMode === "net") {
        const hit = resolveSlotAtNetPixel(x, y);
        if (!hit) return;

        const buf = netBuffersRef.current.get(hit.slot.path);
        const bCtx = buf?.getContext("2d", { willReadFrequently: true });
        if (!buf || !bCtx) return;

        const { width: fw, height: fh } = netFaceSizeRef.current;
        const bufH = buf.height > buf.width ? buf.width : buf.height;
        const bx = Math.min(buf.width - 1, Math.floor((hit.localX / fw) * buf.width));
        const by = Math.min(bufH - 1, Math.floor((hit.localY / fh) * bufH));
        const scaledBrush = Math.max(1, Math.round(brushSize * (buf.width / fw)));

        bCtx.imageSmoothingEnabled = false;

        if (activeTool === "pen" || activeTool === "eraser") {
          paintBrushAtPixel(bCtx, bx, by, scaledBrush, activeTool, activeColor);
          netTouchedPathsRef.current.add(hit.slot.path);
          hasDrawnRef.current = true;
          blitAllSlotsToNetCanvas(hit.slot.path);
        } else if (activeTool === "picker") {
          const pixel = bCtx.getImageData(bx, by, 1, 1).data;
          if (pixel[3] > 0) {
            onPickColor(rgbaToHex(pixel[0], pixel[1], pixel[2]));
          }
        }
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      ctx.imageSmoothingEnabled = false;

      if (activeTool === "pen" || activeTool === "eraser") {
        paintBrushAtPixel(ctx, x, y, brushSize, activeTool, activeColor);
        hasDrawnRef.current = true;
      } else if (activeTool === "picker") {
        const pixel = ctx.getImageData(x, y, 1, 1).data;
        if (pixel[3] > 0) {
          onPickColor(rgbaToHex(pixel[0], pixel[1], pixel[2]));
        }
      }
    },
    [
      activeColor,
      activeTool,
      blitAllSlotsToNetCanvas,
      brushSize,
      onPickColor,
      resolveSlotAtNetPixel,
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
        activeTool === "image_import" ||
        activeTool === "image_add"
      ) {
        return;
      }

      const coords = getPixelCoordinates(event.clientX, event.clientY);
      if (!coords) return;

      reportCursor(coords);

      if (activeTool === "picker") {
        applyToolAtPixel(coords.x, coords.y);
        return;
      }

      if (activeTool === "fill") {
        if (viewMode === "net") {
          const hit = resolveSlotAtNetPixel(coords.x, coords.y);
          if (!hit) return;
          const buf = netBuffersRef.current.get(hit.slot.path);
          const bCtx = buf?.getContext("2d", { willReadFrequently: true });
          if (!buf || !bCtx) return;

          captureNetBeforeSnapshots();
          const { width: fw, height: fh } = netFaceSizeRef.current;
          const bufH = buf.height > buf.width ? buf.width : buf.height;
          const bx = Math.min(buf.width - 1, Math.floor((hit.localX / fw) * buf.width));
          const by = Math.min(bufH - 1, Math.floor((hit.localY / fh) * bufH));
          const changed = floodFillPixels(
            bCtx,
            buf.width,
            bufH,
            bx,
            by,
            activeColor
          );
          if (changed) {
            netTouchedPathsRef.current.add(hit.slot.path);
            blitAllSlotsToNetCanvas(hit.slot.path);
            void commitNetTransaction();
          }
          return;
        }

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d", { willReadFrequently: true });
        if (canvas && ctx) {
          const changed = floodFillPixels(
            ctx,
            canvas.width,
            canvas.height,
            coords.x,
            coords.y,
            activeColor
          );
          if (changed) {
            void commitSingleSnapshot();
          }
        }
        return;
      }

      if (viewMode === "net") {
        captureNetBeforeSnapshots();
      }

      event.currentTarget.setPointerCapture(event.pointerId);
      isDrawingRef.current = true;
      hasDrawnRef.current = false;
      lastPixelRef.current = coords;
      applyToolAtPixel(coords.x, coords.y);
      syncLivePreview();
    },
    [
      activeColor,
      activeTool,
      applyToolAtPixel,
      blitAllSlotsToNetCanvas,
      captureNetBeforeSnapshots,
      commitNetTransaction,
      commitSingleSnapshot,
      getPixelCoordinates,
      isLoadingTexture,
      reportCursor,
      resolveSlotAtNetPixel,
      syncLivePreview,
      viewMode,
    ]
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      const coords = getPixelCoordinates(event.clientX, event.clientY);
      reportCursor(coords);

      if (
        !isDrawingRef.current ||
        !coords ||
        activeTool === "picker" ||
        activeTool === "fill"
      ) {
        return;
      }

      const prev = lastPixelRef.current ?? coords;
      const linePixels = getLinePixels(prev, coords);
      for (const point of linePixels) {
        applyToolAtPixel(point.x, point.y);
      }
      lastPixelRef.current = coords;
      syncLivePreview();
    },
    [
      activeTool,
      applyToolAtPixel,
      getPixelCoordinates,
      reportCursor,
      syncLivePreview,
    ]
  );

  const handlePointerUp = useCallback(() => {
    if (!isDrawingRef.current) return;

    isDrawingRef.current = false;
    lastPixelRef.current = null;

    if (hasDrawnRef.current) {
      hasDrawnRef.current = false;
      if (viewMode === "net") {
        void commitNetTransaction();
      } else {
        void commitSingleSnapshot();
      }
    }
  }, [commitNetTransaction, commitSingleSnapshot, viewMode]);

  const handlePointerLeave = useCallback(() => {
    if (!isDrawingRef.current) {
      onCursorMove(null, null);
    }
  }, [onCursorMove]);

  const applyTransform = useCallback(
    async (mode: CanvasTransformMode) => {
      if (!selectedPath || isLoadingTexture) return;

      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(selectedPath);
        if (!buf) return;
        captureNetBeforeSnapshots();
        transformCanvasPixels(buf, mode);
        netTouchedPathsRef.current.add(selectedPath);
        blitAllSlotsToNetCanvas(selectedPath);
        await commitNetTransaction();
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const nextSize = transformCanvasPixels(canvas, mode);
      updateDimensions(nextSize.width, nextSize.height);
      await commitSingleSnapshot();
    },
    [
      blitAllSlotsToNetCanvas,
      captureNetBeforeSnapshots,
      commitNetTransaction,
      commitSingleSnapshot,
      isLoadingTexture,
      selectedPath,
      updateDimensions,
      viewMode,
    ]
  );

  const resizeCurrentTexture = useCallback(
    async (targetWidth: number) => {
      if (!selectedPath || isLoadingTexture) return;

      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(selectedPath);
        const mainCanvas = canvasRef.current;
        if (!buf || !mainCanvas) return;

        captureNetBeforeSnapshots();
        const nextSize = resizeCanvasPixels(buf, targetWidth);
        netTouchedPathsRef.current.add(selectedPath);

        const nextFaceW = nextSize.width;
        const nextFaceH =
          nextSize.height > nextSize.width ? nextSize.width : nextSize.height;
        netFaceSizeRef.current = { width: nextFaceW, height: nextFaceH };
        setNetFaceSize({ width: nextFaceW, height: nextFaceH });

        const netW = nextFaceW * 4;
        const netH = nextFaceH * 3;
        mainCanvas.width = netW;
        mainCanvas.height = netH;
        updateDimensions(netW, netH);

        blitAllSlotsToNetCanvas();
        await commitNetTransaction();
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const nextSize = resizeCanvasPixels(canvas, targetWidth);
      updateDimensions(nextSize.width, nextSize.height);
      await commitSingleSnapshot();
    },
    [
      blitAllSlotsToNetCanvas,
      captureNetBeforeSnapshots,
      commitNetTransaction,
      commitSingleSnapshot,
      isLoadingTexture,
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

      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(selectedPath);
        const bCtx = buf?.getContext("2d", { willReadFrequently: true });
        if (buf && bCtx) {
          bCtx.imageSmoothingEnabled = false;
          bCtx.clearRect(0, 0, buf.width, buf.height);
          bCtx.drawImage(img, 0, 0, buf.width, buf.height);
          const snap = bCtx.getImageData(0, 0, buf.width, buf.height);
          perPathHistoryRef.current.set(selectedPath, {
            stack: [cloneImageData(snap)],
            index: 0,
          });
          blitAllSlotsToNetCanvas(selectedPath);
        }
      } else {
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;

        const width = img.naturalWidth || 16;
        const height = img.naturalHeight || 16;
        canvas.width = width;
        canvas.height = height;
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0);
        updateDimensions(width, height);

        const snapshot = ctx.getImageData(0, 0, width, height);
        perPathHistoryRef.current.set(selectedPath, {
          stack: [cloneImageData(snapshot)],
          index: 0,
        });
      }

      syncHistoryFlags();
      syncLivePreview();
      onResetTexture?.(selectedPath);
    } finally {
      setIsLoadingTexture(false);
    }
  }, [
    blitAllSlotsToNetCanvas,
    onResetTexture,
    selectedPath,
    syncHistoryFlags,
    syncLivePreview,
    updateDimensions,
    viewMode,
    zipInstance,
  ]);

  const importImageToCanvas = useCallback(
    async (file: File, mode: ImageImportMode = "pixelated"): Promise<boolean> => {
      if (!selectedPath || isLoadingTexture) return false;

      const isHd = mode === "hd";
      const objectUrl = URL.createObjectURL(file);
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const element = new Image();
          element.onload = () => resolve(element);
          element.onerror = () =>
            reject(new Error("이미지 파일을 디코딩할 수 없습니다."));
          element.src = objectUrl;
        });

        if (img.naturalWidth <= 0 || img.naturalHeight <= 0) {
          throw new Error("유효하지 않은 이미지 크기입니다.");
        }

        const rawW = img.naturalWidth;
        const rawH = img.naturalHeight;
        const MAX_HD_SHEET_EDGE = 512;

        const computeSheetTargetAndFit = (baseW: number, baseH: number) => {
          let targetW = baseW;
          let targetH = baseH;
          if (isHd) {
            const maxBaseEdge = Math.max(baseW, baseH);
            const desiredEdge = Math.min(
              MAX_HD_SHEET_EDGE,
              Math.max(maxBaseEdge, Math.max(rawW, rawH))
            );
            if (desiredEdge > maxBaseEdge) {
              const sheetScale = desiredEdge / maxBaseEdge;
              targetW = Math.max(1, Math.round(baseW * sheetScale));
              targetH = Math.max(1, Math.round(baseH * sheetScale));
            }
          }
          const fitScale = Math.min(targetW / rawW, targetH / rawH);
          const drawW = Math.max(1, Math.round(rawW * fitScale));
          const drawH = Math.max(1, Math.round(rawH * fitScale));
          const drawX = Math.floor((targetW - drawW) / 2);
          const drawY = Math.floor((targetH - drawH) / 2);
          return { targetW, targetH, drawX, drawY, drawW, drawH };
        };

        if (viewMode === "net") {
          const buf = netBuffersRef.current.get(selectedPath);
          const mainCanvas = canvasRef.current;
          const bCtx = buf?.getContext("2d", { willReadFrequently: true });
          if (!buf || !bCtx || !mainCanvas) return false;

          captureNetBeforeSnapshots();

          const baseW = buf.width;
          const baseH =
            buf.height >= buf.width * 2 && buf.height % buf.width === 0
              ? buf.width
              : buf.height;
          const { targetW, targetH, drawX, drawY, drawW, drawH } =
            computeSheetTargetAndFit(baseW, baseH);

          if (isHd) {
            const restoreImageData = cloneImageData(
              bCtx.getImageData(0, 0, buf.width, buf.height)
            );
            const baseLayer = document.createElement("canvas");
            baseLayer.width = targetW;
            baseLayer.height = targetH;
            const baseCtx = baseLayer.getContext("2d");
            if (!baseCtx) return false;
            baseCtx.imageSmoothingEnabled = false;
            baseCtx.drawImage(buf, 0, 0, baseW, baseH, 0, 0, targetW, targetH);

            const overlayLayer = document.createElement("canvas");
            overlayLayer.width = targetW;
            overlayLayer.height = targetH;
            const ovCtx = overlayLayer.getContext("2d");
            if (!ovCtx) return false;
            ovCtx.imageSmoothingEnabled = true;
            ovCtx.imageSmoothingQuality = "high";
            ovCtx.drawImage(img, drawX, drawY, drawW, drawH);

            if (buf.width !== targetW || buf.height !== targetH) {
              buf.width = targetW;
              buf.height = targetH;
              netFaceSizeRef.current = { width: targetW, height: targetH };
              setNetFaceSize({ width: targetW, height: targetH });

              const netW = targetW * 4;
              const netH = targetH * 3;
              mainCanvas.width = netW;
              mainCanvas.height = netH;
              updateDimensions(netW, netH);
            }

            const initialAdjustments: ImageAdjustments = {
              ...DEFAULT_IMAGE_ADJUSTMENTS,
              scale: 0.7,
              smooth: true,
            };
            freeTransformBaseRef.current = baseLayer;
            freeTransformSourceRef.current = overlayLayer;
            freeTransformRestoreRef.current = {
              width: buf.width === targetW ? baseW : restoreImageData.width,
              height: restoreImageData.height,
              imageData: restoreImageData,
              netFaceW: baseW,
              netFaceH: baseH,
            };
            setFreeTransformState({
              contextKey: `${selectedPath}::${viewMode}`,
              adjustments: initialAdjustments,
            });

            const comp = document.createElement("canvas");
            comp.width = targetW;
            comp.height = targetH;
            renderAdjustedImageToCanvas(
              overlayLayer,
              comp,
              initialAdjustments,
              baseLayer
            );
            bCtx.imageSmoothingEnabled = false;
            bCtx.clearRect(0, 0, targetW, targetH);
            bCtx.drawImage(comp, 0, 0);
            blitAllSlotsToNetCanvas(selectedPath);
            syncLivePreview();
            onSuccess?.(
              `기존 텍스처 위에 사진(${targetW}×${targetH})이 추가되었습니다. 위치·크기를 맞춘 뒤 적용을 누르세요.`
            );
            return true;
          }

          bCtx.imageSmoothingEnabled = false;
          bCtx.clearRect(0, 0, targetW, targetH);
          bCtx.drawImage(img, drawX, drawY, drawW, drawH);
          netTouchedPathsRef.current.add(selectedPath);
          blitAllSlotsToNetCanvas(selectedPath);
          await commitNetTransaction();
          onSuccess?.("사진이 픽셀화되어 적용되었습니다.");
          return true;
        }

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d", { willReadFrequently: true });
        if (!canvas || !ctx) return false;

        const curW = canvas.width || 16;
        const curH = canvas.height || 16;
        const { targetW, targetH, drawX, drawY, drawW, drawH } =
          computeSheetTargetAndFit(curW, curH);

        if (isHd) {
          const restoreImageData = cloneImageData(
            ctx.getImageData(0, 0, curW, curH)
          );
          const baseLayer = document.createElement("canvas");
          baseLayer.width = targetW;
          baseLayer.height = targetH;
          const baseCtx = baseLayer.getContext("2d");
          if (!baseCtx) return false;
          baseCtx.imageSmoothingEnabled = false;
          baseCtx.drawImage(canvas, 0, 0, targetW, targetH);

          const overlayLayer = document.createElement("canvas");
          overlayLayer.width = targetW;
          overlayLayer.height = targetH;
          const ovCtx = overlayLayer.getContext("2d");
          if (!ovCtx) return false;
          ovCtx.imageSmoothingEnabled = true;
          ovCtx.imageSmoothingQuality = "high";
          ovCtx.drawImage(img, drawX, drawY, drawW, drawH);

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
            updateDimensions(targetW, targetH);
          }

          const initialAdjustments: ImageAdjustments = {
            ...DEFAULT_IMAGE_ADJUSTMENTS,
            scale: 0.7,
            smooth: true,
          };
          freeTransformBaseRef.current = baseLayer;
          freeTransformSourceRef.current = overlayLayer;
          freeTransformRestoreRef.current = {
            width: curW,
            height: curH,
            imageData: restoreImageData,
          };
          setFreeTransformState({
            contextKey: `${selectedPath}::${viewMode}`,
            adjustments: initialAdjustments,
          });
          renderAdjustedImageToCanvas(
            overlayLayer,
            canvas,
            initialAdjustments,
            baseLayer
          );
          syncLivePreview();
          onSuccess?.(
            `기존 텍스처 위에 사진(${targetW}×${targetH})이 추가되었습니다. 위치·크기를 맞춘 뒤 적용을 누르세요.`
          );
          return true;
        }

        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(img, drawX, drawY, drawW, drawH);
        await commitSingleSnapshot();
        onSuccess?.("사진이 픽셀화되어 적용되었습니다.");
        return true;
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "사진을 캔버스에 불러오는 중 오류가 발생했습니다.";
        onError?.(message);
        return false;
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    },
    [
      blitAllSlotsToNetCanvas,
      captureNetBeforeSnapshots,
      commitNetTransaction,
      commitSingleSnapshot,
      isLoadingTexture,
      onError,
      onSuccess,
      selectedPath,
      syncLivePreview,
      updateDimensions,
      viewMode,
    ]
  );

  const undo = useCallback(async () => {
    if (viewMode === "net") {
      const nh = netHistoryRef.current.get(netKeyRef.current);
      if (!nh || nh.index < 0) return;

      const transaction = nh.stack[nh.index];
      nh.index -= 1;

      const updates: { path: string; blob: Blob }[] = [];
      let restoredPrimarySize: { width: number; height: number } | null = null;
      for (const change of transaction) {
        const buf = netBuffersRef.current.get(change.path);
        if (!buf) continue;
        if (
          buf.width !== change.before.width ||
          buf.height !== change.before.height
        ) {
          buf.width = change.before.width;
          buf.height = change.before.height;
        }
        const bCtx = buf.getContext("2d", { willReadFrequently: true });
        if (!bCtx) continue;
        bCtx.putImageData(change.before, 0, 0);
        if (change.path === selectedPath) {
          restoredPrimarySize = {
            width: change.before.width,
            height:
              change.before.height >= change.before.width * 2 &&
              change.before.height % change.before.width === 0
                ? change.before.width
                : change.before.height,
          };
        }

        const ph = perPathHistoryRef.current.get(change.path);
        if (ph && ph.index > 0) {
          ph.index -= 1;
        }
        updates.push({ path: change.path, blob: await canvasToPngBlob(buf) });
      }

      const mainCanvas = canvasRef.current;
      if (restoredPrimarySize && mainCanvas) {
        netFaceSizeRef.current = restoredPrimarySize;
        setNetFaceSize(restoredPrimarySize);
        const netW = restoredPrimarySize.width * 4;
        const netH = restoredPrimarySize.height * 3;
        if (mainCanvas.width !== netW || mainCanvas.height !== netH) {
          mainCanvas.width = netW;
          mainCanvas.height = netH;
          updateDimensions(netW, netH);
        }
      }
      blitAllSlotsToNetCanvas();

      syncHistoryFlags();
      syncLivePreview();
      if (updates.length > 0) {
        onCommitTextures(updates);
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || !selectedPath) return;
    const ph = perPathHistoryRef.current.get(selectedPath);
    if (!ph || ph.index <= 0) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ph.index -= 1;
    const snapshot = ph.stack[ph.index];
    if (canvas.width !== snapshot.width || canvas.height !== snapshot.height) {
      canvas.width = snapshot.width;
      canvas.height = snapshot.height;
      updateDimensions(snapshot.width, snapshot.height);
    }
    ctx.putImageData(snapshot, 0, 0);
    syncHistoryFlags();
    syncLivePreview();

    const blob = await canvasToPngBlob(canvas);
    onCommitTextures([{ path: selectedPath, blob }]);
  }, [
    blitAllSlotsToNetCanvas,
    onCommitTextures,
    selectedPath,
    syncHistoryFlags,
    syncLivePreview,
    updateDimensions,
    viewMode,
  ]);

  const redo = useCallback(async () => {
    if (viewMode === "net") {
      const nh = netHistoryRef.current.get(netKeyRef.current);
      if (!nh || nh.index >= nh.stack.length - 1) return;

      nh.index += 1;
      const transaction = nh.stack[nh.index];

      const updates: { path: string; blob: Blob }[] = [];
      let restoredPrimarySize: { width: number; height: number } | null = null;
      for (const change of transaction) {
        const buf = netBuffersRef.current.get(change.path);
        if (!buf) continue;
        if (
          buf.width !== change.after.width ||
          buf.height !== change.after.height
        ) {
          buf.width = change.after.width;
          buf.height = change.after.height;
        }
        const bCtx = buf.getContext("2d", { willReadFrequently: true });
        if (!bCtx) continue;
        bCtx.putImageData(change.after, 0, 0);
        if (change.path === selectedPath) {
          restoredPrimarySize = {
            width: change.after.width,
            height:
              change.after.height >= change.after.width * 2 &&
              change.after.height % change.after.width === 0
                ? change.after.width
                : change.after.height,
          };
        }

        const ph = perPathHistoryRef.current.get(change.path);
        if (ph && ph.index < ph.stack.length - 1) {
          ph.index += 1;
        }
        updates.push({ path: change.path, blob: await canvasToPngBlob(buf) });
      }

      const mainCanvas = canvasRef.current;
      if (restoredPrimarySize && mainCanvas) {
        netFaceSizeRef.current = restoredPrimarySize;
        setNetFaceSize(restoredPrimarySize);
        const netW = restoredPrimarySize.width * 4;
        const netH = restoredPrimarySize.height * 3;
        if (mainCanvas.width !== netW || mainCanvas.height !== netH) {
          mainCanvas.width = netW;
          mainCanvas.height = netH;
          updateDimensions(netW, netH);
        }
      }
      blitAllSlotsToNetCanvas();

      syncHistoryFlags();
      syncLivePreview();
      if (updates.length > 0) {
        onCommitTextures(updates);
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas || !selectedPath) return;
    const ph = perPathHistoryRef.current.get(selectedPath);
    if (!ph || ph.index >= ph.stack.length - 1) return;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ph.index += 1;
    const snapshot = ph.stack[ph.index];
    if (canvas.width !== snapshot.width || canvas.height !== snapshot.height) {
      canvas.width = snapshot.width;
      canvas.height = snapshot.height;
      updateDimensions(snapshot.width, snapshot.height);
    }
    ctx.putImageData(snapshot, 0, 0);
    syncHistoryFlags();
    syncLivePreview();

    const blob = await canvasToPngBlob(canvas);
    onCommitTextures([{ path: selectedPath, blob }]);
  }, [
    blitAllSlotsToNetCanvas,
    onCommitTextures,
    selectedPath,
    syncHistoryFlags,
    syncLivePreview,
    updateDimensions,
    viewMode,
  ]);

  const captureAdjustmentSource = useCallback((): HTMLCanvasElement | null => {
    if (!selectedPath || isLoadingTexture) return null;

    if (viewMode === "net") {
      const buf = netBuffersRef.current.get(selectedPath);
      if (!buf) return null;
      const copy = document.createElement("canvas");
      const faceH =
        buf.height >= buf.width * 2 && buf.height % buf.width === 0
          ? buf.width
          : buf.height;
      copy.width = buf.width;
      copy.height = faceH;
      const cCtx = copy.getContext("2d", { willReadFrequently: true });
      if (!cCtx) return null;
      cCtx.imageSmoothingEnabled = false;
      cCtx.drawImage(buf, 0, 0, buf.width, faceH, 0, 0, buf.width, faceH);
      return copy;
    }

    const canvas = canvasRef.current;
    if (!canvas || canvas.width <= 0 || canvas.height <= 0) return null;
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    const cCtx = copy.getContext("2d", { willReadFrequently: true });
    if (!cCtx) return null;
    cCtx.imageSmoothingEnabled = false;
    cCtx.drawImage(canvas, 0, 0);
    return copy;
  }, [isLoadingTexture, selectedPath, viewMode]);

  const applyImageAdjustments = useCallback(
    async (source: HTMLCanvasElement, adjustments: ImageAdjustments) => {
      if (!selectedPath || isLoadingTexture) return;

      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(selectedPath);
        if (!buf) return;
        captureNetBeforeSnapshots();
        const faceH =
          buf.height >= buf.width * 2 && buf.height % buf.width === 0
            ? buf.width
            : buf.height;
        const temp = document.createElement("canvas");
        temp.width = buf.width;
        temp.height = faceH;
        renderAdjustedImageToCanvas(source, temp, adjustments);

        const bCtx = buf.getContext("2d", { willReadFrequently: true });
        if (!bCtx) return;
        bCtx.imageSmoothingEnabled = false;
        bCtx.clearRect(0, 0, buf.width, faceH);
        bCtx.drawImage(temp, 0, 0);

        netTouchedPathsRef.current.add(selectedPath);
        blitAllSlotsToNetCanvas(selectedPath);
        await commitNetTransaction();
        onSuccess?.("이미지 조정이 적용되었습니다.");
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      renderAdjustedImageToCanvas(source, canvas, adjustments);
      await commitSingleSnapshot();
      onSuccess?.("이미지 조정이 적용되었습니다.");
    },
    [
      blitAllSlotsToNetCanvas,
      captureNetBeforeSnapshots,
      commitNetTransaction,
      commitSingleSnapshot,
      isLoadingTexture,
      onSuccess,
      selectedPath,
      viewMode,
    ]
  );

  const renderFreeTransformPreview = useCallback(
    (source: HTMLCanvasElement, adjustments: ImageAdjustments) => {
      if (!selectedPath) return;
      const baseLayer = freeTransformBaseRef.current;

      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(selectedPath);
        if (!buf) return;
        const faceH =
          buf.height >= buf.width * 2 && buf.height % buf.width === 0
            ? buf.width
            : buf.height;
        const temp = document.createElement("canvas");
        temp.width = buf.width;
        temp.height = faceH;
        renderAdjustedImageToCanvas(source, temp, adjustments, baseLayer);

        const bCtx = buf.getContext("2d", { willReadFrequently: true });
        if (!bCtx) return;
        bCtx.imageSmoothingEnabled = false;
        bCtx.clearRect(0, 0, buf.width, faceH);
        bCtx.drawImage(temp, 0, 0);
        blitAllSlotsToNetCanvas(selectedPath);
      } else {
        const canvas = canvasRef.current;
        if (!canvas) return;
        renderAdjustedImageToCanvas(source, canvas, adjustments, baseLayer);
      }

      if (previewSyncTimerRef.current !== null) {
        window.clearTimeout(previewSyncTimerRef.current);
      }
      const isLarge = Math.max(source.width, source.height) >= 512;
      previewSyncTimerRef.current = window.setTimeout(
        () => {
          previewSyncTimerRef.current = null;
          syncLivePreview();
        },
        isLarge ? 70 : 16
      );
    },
    [blitAllSlotsToNetCanvas, selectedPath, syncLivePreview, viewMode]
  );

  const cancelFreeTransform = useCallback(() => {
    const source = freeTransformSourceRef.current;
    const restore = freeTransformRestoreRef.current;
    if (previewSyncTimerRef.current !== null) {
      window.clearTimeout(previewSyncTimerRef.current);
      previewSyncTimerRef.current = null;
    }

    if (restore && selectedPath) {
      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(selectedPath);
        const mainCanvas = canvasRef.current;
        if (buf && mainCanvas) {
          buf.width = restore.imageData.width;
          buf.height = restore.imageData.height;
          const bCtx = buf.getContext("2d", { willReadFrequently: true });
          bCtx?.putImageData(restore.imageData, 0, 0);
          const fw = restore.netFaceW ?? restore.imageData.width;
          const fh = restore.netFaceH ?? restore.imageData.height;
          netFaceSizeRef.current = { width: fw, height: fh };
          setNetFaceSize({ width: fw, height: fh });
          const netW = fw * 4;
          const netH = fh * 3;
          mainCanvas.width = netW;
          mainCanvas.height = netH;
          updateDimensions(netW, netH);
          blitAllSlotsToNetCanvas();
          syncLivePreview();
        }
      } else {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d", { willReadFrequently: true });
        if (canvas && ctx) {
          canvas.width = restore.width;
          canvas.height = restore.height;
          ctx.putImageData(restore.imageData, 0, 0);
          updateDimensions(restore.width, restore.height);
          syncLivePreview();
        }
      }
    } else if (source && selectedPath) {
      renderFreeTransformPreview(source, DEFAULT_IMAGE_ADJUSTMENTS);
    }

    freeTransformSourceRef.current = null;
    freeTransformBaseRef.current = null;
    freeTransformRestoreRef.current = null;
    setFreeTransformState(null);
  }, [
    blitAllSlotsToNetCanvas,
    renderFreeTransformPreview,
    selectedPath,
    syncLivePreview,
    updateDimensions,
    viewMode,
  ]);

  const startFreeTransform = useCallback(() => {
    if (!selectedPath || isLoadingTexture) return;
    if (freeTransformStateRef.current) {
      cancelFreeTransform();
      return;
    }

    const source = captureAdjustmentSource();
    if (!source) return;

    if (viewMode === "net") {
      captureNetBeforeSnapshots();
    }
    freeTransformBaseRef.current = null;
    freeTransformRestoreRef.current = null;
    freeTransformSourceRef.current = source;
    setFreeTransformState({
      contextKey: `${selectedPath}::${viewMode}`,
      adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS },
    });
  }, [
    cancelFreeTransform,
    captureAdjustmentSource,
    captureNetBeforeSnapshots,
    isLoadingTexture,
    selectedPath,
    viewMode,
  ]);

  const updateFreeTransform = useCallback(
    (next: ImageAdjustments) => {
      const source = freeTransformSourceRef.current;
      if (!source || !selectedPath) return;
      setFreeTransformState({
        contextKey: `${selectedPath}::${viewMode}`,
        adjustments: next,
      });
      renderFreeTransformPreview(source, next);
    },
    [renderFreeTransformPreview, selectedPath, viewMode]
  );

  const applyFreeTransform = useCallback(async () => {
    const source = freeTransformSourceRef.current;
    const baseLayer = freeTransformBaseRef.current;
    const current = freeTransformStateRef.current;
    if (!source || !current || !selectedPath || isLoadingTexture) return;

    if (previewSyncTimerRef.current !== null) {
      window.clearTimeout(previewSyncTimerRef.current);
      previewSyncTimerRef.current = null;
    }

    if (viewMode === "net") {
      const buf = netBuffersRef.current.get(selectedPath);
      if (!buf) return;
      const faceH =
        buf.height >= buf.width * 2 && buf.height % buf.width === 0
          ? buf.width
          : buf.height;
      const temp = document.createElement("canvas");
      temp.width = buf.width;
      temp.height = faceH;
      renderAdjustedImageToCanvas(source, temp, current, baseLayer);

      const bCtx = buf.getContext("2d", { willReadFrequently: true });
      if (!bCtx) return;
      bCtx.imageSmoothingEnabled = false;
      bCtx.clearRect(0, 0, buf.width, faceH);
      bCtx.drawImage(temp, 0, 0);

      netTouchedPathsRef.current.add(selectedPath);
      blitAllSlotsToNetCanvas(selectedPath);
      freeTransformSourceRef.current = null;
      freeTransformBaseRef.current = null;
      freeTransformRestoreRef.current = null;
      setFreeTransformState(null);
      await commitNetTransaction();
      onSuccess?.(
        baseLayer
          ? "기존 텍스처 위에 사진 추가가 적용되었습니다."
          : "이미지 위치·크기·회전 조정이 적용되었습니다."
      );
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    renderAdjustedImageToCanvas(source, canvas, current, baseLayer);
    freeTransformSourceRef.current = null;
    freeTransformBaseRef.current = null;
    freeTransformRestoreRef.current = null;
    setFreeTransformState(null);
    await commitSingleSnapshot();
    onSuccess?.(
      baseLayer
        ? "기존 텍스처 위에 사진 추가가 적용되었습니다."
        : "이미지 위치·크기·회전 조정이 적용되었습니다."
    );
  }, [
    blitAllSlotsToNetCanvas,
    commitNetTransaction,
    commitSingleSnapshot,
    isLoadingTexture,
    onSuccess,
    selectedPath,
    viewMode,
  ]);

  const cancelCrop = useCallback(() => {
    setCropState(null);
  }, []);

  const startCrop = useCallback(() => {
    if (!selectedPath || isLoadingTexture) return;
    if (cropRectRef.current) {
      setCropState(null);
      return;
    }

    const baseW =
      viewMode === "net"
        ? netFaceSizeRef.current.width
        : canvasRef.current?.width || 16;
    const baseH =
      viewMode === "net"
        ? netFaceSizeRef.current.height
        : canvasRef.current?.height || 16;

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

      if (viewMode === "net") {
        const buf = netBuffersRef.current.get(selectedPath);
        const mainCanvas = canvasRef.current;
        if (!buf || !mainCanvas) return;

        captureNetBeforeSnapshots();
        const { width: fw, height: fh } = netFaceSizeRef.current;
        const faceH =
          buf.height >= buf.width * 2 && buf.height % buf.width === 0
            ? buf.width
            : buf.height;
        const scaleX = buf.width / Math.max(1, fw);
        const scaleY = faceH / Math.max(1, fh);

        const nextSize = cropCanvasPixels(
          buf,
          {
            x: rect.x * scaleX,
            y: rect.y * scaleY,
            width: rect.width * scaleX,
            height: rect.height * scaleY,
          },
          mode
        );

        if (mode === "trim") {
          netFaceSizeRef.current = nextSize;
          setNetFaceSize(nextSize);
          const netW = nextSize.width * 4;
          const netH = nextSize.height * 3;
          mainCanvas.width = netW;
          mainCanvas.height = netH;
          updateDimensions(netW, netH);
        }

        netTouchedPathsRef.current.add(selectedPath);
        blitAllSlotsToNetCanvas(selectedPath);
        setCropState(null);
        await commitNetTransaction();
        onSuccess?.(
          mode === "trim"
            ? `선택 영역(${nextSize.width}×${nextSize.height})으로 잘랐습니다.`
            : "선택 영역 바깥을 투명하게 정리했습니다."
        );
        return;
      }

      const canvas = canvasRef.current;
      if (!canvas) return;
      const nextSize = cropCanvasPixels(canvas, rect, mode);
      if (mode === "trim") {
        updateDimensions(nextSize.width, nextSize.height);
      }
      setCropState(null);
      await commitSingleSnapshot();
      onSuccess?.(
        mode === "trim"
          ? `선택 영역(${nextSize.width}×${nextSize.height})으로 잘랐습니다.`
          : "선택 영역 바깥을 투명하게 정리했습니다."
      );
    },
    [
      blitAllSlotsToNetCanvas,
      captureNetBeforeSnapshots,
      commitNetTransaction,
      commitSingleSnapshot,
      isLoadingTexture,
      onSuccess,
      selectedPath,
      updateDimensions,
      viewMode,
    ]
  );

  return {
    canvasRef,
    canvasSize,
    netFaceSize,
    netSlots,
    isLoadingTexture,
    canUndo,
    canRedo,
    livePreviewUrl,
    freeTransform,
    cropRect,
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
    resetCurrentTexture,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerLeave,
  };
}

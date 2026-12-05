import type { CanvasTransformMode, CursorPosition } from "@/types/editor";

export const MINECRAFT_PALETTE: readonly string[] = [
  "#1d1d21", // Black / Obsidian
  "#474f52", // Gray / Stone
  "#9d9d97", // Light Gray
  "#f9fffe", // White
  "#b02e26", // Red / Redstone
  "#f9801d", // Orange / Copper
  "#fed83d", // Yellow / Gold
  "#80c71f", // Lime / Slime
  "#5e7c16", // Green / Creeper
  "#169c9c", // Cyan / Prismarine
  "#3ab3da", // Light Blue / Diamond
  "#3c44aa", // Blue / Lapis
  "#8932b8", // Purple / Amethyst
  "#c74ebd", // Magenta
  "#f38baa", // Pink
  "#835432", // Brown / Oak Wood
];

export function rgbaToHex(r: number, g: number, b: number): string {
  const toHex = (value: number) =>
    Math.max(0, Math.min(255, value)).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgba(hex: string): [number, number, number, number] {
  const normalized = hex.replace("#", "");
  if (normalized.length !== 6) {
    return [0, 0, 0, 255];
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return [
    Number.isNaN(r) ? 0 : r,
    Number.isNaN(g) ? 0 : g,
    Number.isNaN(b) ? 0 : b,
    255,
  ];
}

/**
 * 반복 큐 기반 Flood Fill (채우기 버킷)
 */
export function floodFillPixels(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  startX: number,
  startY: number,
  fillHex: string
): boolean {
  if (startX < 0 || startX >= width || startY < 0 || startY >= height) {
    return false;
  }

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const startOffset = (startY * width + startX) * 4;

  const targetR = data[startOffset];
  const targetG = data[startOffset + 1];
  const targetB = data[startOffset + 2];
  const targetA = data[startOffset + 3];

  const [fillR, fillG, fillB, fillA] = hexToRgba(fillHex);

  if (
    targetR === fillR &&
    targetG === fillG &&
    targetB === fillB &&
    targetA === fillA
  ) {
    return false;
  }

  const queue: number[] = [startX, startY];
  const visited = new Uint8Array(width * height);
  visited[startY * width + startX] = 1;

  while (queue.length > 0) {
    const y = queue.pop()!;
    const x = queue.pop()!;
    const idx = (y * width + x) * 4;

    if (
      data[idx] !== targetR ||
      data[idx + 1] !== targetG ||
      data[idx + 2] !== targetB ||
      data[idx + 3] !== targetA
    ) {
      continue;
    }

    data[idx] = fillR;
    data[idx + 1] = fillG;
    data[idx + 2] = fillB;
    data[idx + 3] = fillA;

    const neighbors: [number, number][] = [
      [x - 1, y],
      [x + 1, y],
      [x, y - 1],
      [x, y + 1],
    ];

    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const visitIdx = ny * width + nx;
      if (visited[visitIdx]) continue;
      visited[visitIdx] = 1;
      queue.push(nx, ny);
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return true;
}

/**
 * 캔버스를 좌우 반전 / 상하 반전 / 90도 시계방향 회전합니다.
 */
export function transformCanvasPixels(
  canvas: HTMLCanvasElement,
  mode: CanvasTransformMode
): { width: number; height: number } {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { width: canvas.width, height: canvas.height };

  const srcWidth = canvas.width;
  const srcHeight = canvas.height;
  const buffer = document.createElement("canvas");
  buffer.width = srcWidth;
  buffer.height = srcHeight;
  const bCtx = buffer.getContext("2d");
  if (!bCtx) return { width: srcWidth, height: srcHeight };

  bCtx.imageSmoothingEnabled = false;
  bCtx.drawImage(canvas, 0, 0);

  if (mode === "rotate-cw") {
    canvas.width = srcHeight;
    canvas.height = srcWidth;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (mode === "flip-h") {
    ctx.translate(srcWidth, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(buffer, 0, 0);
  } else if (mode === "flip-v") {
    ctx.translate(0, srcHeight);
    ctx.scale(1, -1);
    ctx.drawImage(buffer, 0, 0);
  } else {
    ctx.translate(canvas.width, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(buffer, 0, 0);
  }

  ctx.restore();
  return { width: canvas.width, height: canvas.height };
}

/**
 * 두 픽셀 좌표 사이를 브레젠험(Bresenham) 직선 알고리즘으로 보간하여
 * 빠른 마우스 드래그 시에도 픽셀이 끊기지 않게 합니다.
 */
export function getLinePixels(
  start: CursorPosition,
  end: CursorPosition
): CursorPosition[] {
  const points: CursorPosition[] = [];
  let x0 = start.x;
  let y0 = start.y;
  const x1 = end.x;
  const y1 = end.y;

  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    points.push({ x: x0, y: y0 });
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }

  return points;
}

export function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("PNG 이미지를 디코딩할 수 없습니다."));
    };

    img.src = objectUrl;
  });
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error("캔버스를 PNG Blob으로 변환하지 못했습니다."));
      }
    }, "image/png");
  });
}

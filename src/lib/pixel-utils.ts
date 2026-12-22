import type {
  CanvasTransformMode,
  CropRect,
  CursorPosition,
  EditorLayer,
  ImageAdjustments,
  SmartImageTransform,
} from "@/types/editor";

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

export function rgbToHsv(
  r: number,
  g: number,
  b: number
): { h: number; s: number; v: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta > 0) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return { h, s, v };
}

export function hsvToRgb(
  h: number,
  s: number,
  v: number
): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(1, s));
  const val = Math.max(0, Math.min(1, v));

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let rp = 0;
  let gp = 0;
  let bp = 0;

  if (hue < 60) {
    rp = c;
    gp = x;
  } else if (hue < 120) {
    rp = x;
    gp = c;
  } else if (hue < 180) {
    gp = c;
    bp = x;
  } else if (hue < 240) {
    gp = x;
    bp = c;
  } else if (hue < 300) {
    rp = x;
    bp = c;
  } else {
    rp = c;
    bp = x;
  }

  return [
    Math.round((rp + m) * 255),
    Math.round((gp + m) * 255),
    Math.round((bp + m) * 255),
  ];
}

export function hsvToHex(h: number, s: number, v: number): string {
  const [r, g, b] = hsvToRgb(h, s, v);
  return rgbaToHex(r, g, b);
}

/**
 * 선택된 색상을 기준으로 픽셀 아트 명암(어두운 음영 ~ 밝은 하이라이트 + 미세 색조 이동)에
 * 활용하기 좋은 비슷한 색상 8개를 생성합니다.
 */
export function generateSimilarColors(hex: string, count = 8): string[] {
  const [r, g, b] = hexToRgba(hex);
  const { h, s, v } = rgbToHsv(r, g, b);
  const normalizedBase = rgbaToHex(r, g, b).toLowerCase();

  const result: string[] = [];
  const seen = new Set<string>([normalizedBase]);

  // 극단적인 검정/흰색 근처에서도 8개의 유효한 명암 팔레트가 나오도록 기준 v 보정
  const centerV = v < 0.14 ? 0.42 : v > 0.94 ? 0.62 : v;
  const isNeutral = s < 0.06;

  // 어두운 4단계 + 밝은 4단계 (총 8개)
  const steps = [-0.34, -0.24, -0.15, -0.07, 0.07, 0.15, 0.24, 0.34];

  for (const deltaV of steps) {
    const nextV = Math.max(0.06, Math.min(0.98, centerV + deltaV));
    const nextS = isNeutral
      ? s
      : deltaV < 0
        ? Math.min(1, s + Math.abs(deltaV) * 0.22)
        : Math.max(0.08, s - deltaV * 0.45);
    const hueShift = isNeutral ? 0 : deltaV * 24;
    const candidate = hsvToHex(h + hueShift, nextS, nextV).toLowerCase();

    if (!seen.has(candidate)) {
      seen.add(candidate);
      result.push(candidate);
    }
  }

  // 만약 클램핑 등으로 8개 미만이면 인접 색조/명도로 채워 항상 8개 보장
  let padStep = 1;
  while (result.length < count && padStep <= 24) {
    const altV = Math.max(
      0.06,
      Math.min(0.98, centerV + (padStep % 2 === 0 ? 0.04 : -0.04) * padStep)
    );
    const altH = isNeutral ? h : h + (padStep % 2 === 0 ? 1 : -1) * padStep * 5;
    const candidate = hsvToHex(altH, s, altV).toLowerCase();
    if (!seen.has(candidate)) {
      seen.add(candidate);
      result.push(candidate);
    }
    padStep += 1;
  }

  return result.slice(0, count);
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

/** 주요 브라우저가 지원하는 캔버스 한 변의 최대 길이 */
export const MAX_CANVAS_SIDE = 16384;

/**
 * 캔버스를 지정된 가로 해상도(16, 32, 64, 128, 256, 512, 1024)로 무보간(Nearest-Neighbor) 리사이즈합니다.
 */
export function resizeCanvasPixels(
  canvas: HTMLCanvasElement,
  targetWidth: number
): { width: number; height: number } {
  const srcWidth = canvas.width || 16;
  const srcHeight = canvas.height || 16;
  const safeWidth = Math.max(1, Math.min(1024, Math.round(targetWidth)));
  const safeHeight = Math.max(
    1,
    Math.min(MAX_CANVAS_SIDE, Math.round((srcHeight / srcWidth) * safeWidth))
  );

  if (srcWidth === safeWidth && srcHeight === safeHeight) {
    return { width: srcWidth, height: srcHeight };
  }

  const buffer = document.createElement("canvas");
  buffer.width = srcWidth;
  buffer.height = srcHeight;
  const bCtx = buffer.getContext("2d");
  if (!bCtx) return { width: srcWidth, height: srcHeight };

  bCtx.imageSmoothingEnabled = false;
  bCtx.drawImage(canvas, 0, 0);

  canvas.width = safeWidth;
  canvas.height = safeHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { width: safeWidth, height: safeHeight };

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, safeWidth, safeHeight);
  ctx.drawImage(buffer, 0, 0, srcWidth, srcHeight, 0, 0, safeWidth, safeHeight);

  return { width: safeWidth, height: safeHeight };
}

/**
 * 브러시 크기(1, 2, 4, 8px)에 맞춰 픽셀 사각형을 칠하거나 지웁니다.
 */
export function paintBrushAtPixel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  brushSize: number,
  mode: "pen" | "eraser",
  color: string
): void {
  const size = Math.max(1, Math.round(brushSize));
  const offset = Math.floor((size - 1) / 2);
  const px = x - offset;
  const py = y - offset;

  ctx.imageSmoothingEnabled = false;
  if (mode === "pen") {
    ctx.fillStyle = color;
    ctx.fillRect(px, py, size, size);
  } else {
    ctx.clearRect(px, py, size, size);
  }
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

function rgbToHslNormalized(
  r: number,
  g: number,
  b: number
): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;

  if (max === min) {
    return [0, 0, l];
  }

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  return [h / 6, s, l];
}

function hueToRgbChannel(p: number, q: number, t: number): number {
  let tn = t;
  if (tn < 0) tn += 1;
  if (tn > 1) tn -= 1;
  if (tn < 1 / 6) return p + (q - p) * 6 * tn;
  if (tn < 1 / 2) return q;
  if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
  return p;
}

function hslToRgbNormalized(
  h: number,
  s: number,
  l: number
): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hueToRgbChannel(p, q, h + 1 / 3) * 255),
    Math.round(hueToRgbChannel(p, q, h) * 255),
    Math.round(hueToRgbChannel(p, q, h - 1 / 3) * 255),
  ];
}

/**
 * 원본 캔버스에 위치/크기/회전 및 밝기/대비/채도/색조 보정을 적용해 대상 캔버스에 렌더링
 */
export function renderAdjustedImageToCanvas(
  source: HTMLCanvasElement,
  target: HTMLCanvasElement,
  adj: ImageAdjustments,
  baseBackground?: HTMLCanvasElement | null
): void {
  const ctx = target.getContext("2d", { willReadFrequently: true });
  if (!ctx || target.width <= 0 || target.height <= 0) return;

  ctx.save();
  ctx.clearRect(0, 0, target.width, target.height);
  if (baseBackground) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(baseBackground, 0, 0, target.width, target.height);
  }
  ctx.imageSmoothingEnabled = adj.smooth;
  if (adj.smooth) {
    ctx.imageSmoothingQuality = "high";
  }

  const dx = (adj.offsetX / 100) * target.width;
  const dy = (adj.offsetY / 100) * target.height;
  ctx.translate(target.width / 2 + dx, target.height / 2 + dy);
  if (adj.rotation !== 0) {
    ctx.rotate((adj.rotation * Math.PI) / 180);
  }
  ctx.scale(adj.scale, adj.scale);
  ctx.drawImage(
    source,
    -target.width / 2,
    -target.height / 2,
    target.width,
    target.height
  );
  ctx.restore();

  const needsColorPass =
    adj.brightness !== 0 ||
    adj.contrast !== 0 ||
    adj.saturation !== 0 ||
    adj.hue !== 0;
  if (!needsColorPass) return;

  const imgData = ctx.getImageData(0, 0, target.width, target.height);
  const data = imgData.data;
  const brightnessOffset = (adj.brightness / 100) * 255;
  const contrastRaw = Math.max(-99, Math.min(99, adj.contrast)) * 2.55;
  const contrastFactor =
    adj.contrast === 0
      ? 1
      : (259 * (contrastRaw + 255)) / (255 * (259 - contrastRaw));
  const hueShift = adj.hue / 360;
  const satShift = adj.saturation / 100;
  const needsHsl = adj.hue !== 0 || adj.saturation !== 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;

    let r = data[i] + brightnessOffset;
    let g = data[i + 1] + brightnessOffset;
    let b = data[i + 2] + brightnessOffset;

    if (contrastFactor !== 1) {
      r = contrastFactor * (r - 128) + 128;
      g = contrastFactor * (g - 128) + 128;
      b = contrastFactor * (b - 128) + 128;
    }

    r = Math.max(0, Math.min(255, r));
    g = Math.max(0, Math.min(255, g));
    b = Math.max(0, Math.min(255, b));

    if (needsHsl) {
      const [h, s, l] = rgbToHslNormalized(r, g, b);
      const nextH = (((h + hueShift) % 1) + 1) % 1;
      let nextS = s;
      if (satShift < 0) {
        nextS = Math.max(0, s * (1 + satShift));
      } else if (satShift > 0 && s > 0.001) {
        nextS = Math.min(1, s + (1 - s) * satShift);
      }
      const [nr, ng, nb] = hslToRgbNormalized(nextH, nextS, l);
      data[i] = nr;
      data[i + 1] = ng;
      data[i + 2] = nb;
    } else {
      data[i] = Math.round(r);
      data[i + 1] = Math.round(g);
      data[i + 2] = Math.round(b);
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * 캔버스의 지정된 사각형 영역만 남기거나(trim) 영역 바깥을 투명하게 지움(mask)
 */
export function cropCanvasPixels(
  canvas: HTMLCanvasElement,
  rect: CropRect,
  mode: "trim" | "mask"
): { width: number; height: number } {
  const srcW = Math.max(1, canvas.width);
  const srcH = Math.max(1, canvas.height);

  const rx = Math.max(0, Math.min(srcW - 1, Math.round(rect.x)));
  const ry = Math.max(0, Math.min(srcH - 1, Math.round(rect.y)));
  const rw = Math.max(1, Math.min(srcW - rx, Math.round(rect.width)));
  const rh = Math.max(1, Math.min(srcH - ry, Math.round(rect.height)));

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { width: srcW, height: srcH };

  const temp = document.createElement("canvas");
  temp.width = srcW;
  temp.height = srcH;
  const tCtx = temp.getContext("2d");
  if (!tCtx) return { width: srcW, height: srcH };
  tCtx.imageSmoothingEnabled = false;
  tCtx.drawImage(canvas, 0, 0);

  if (mode === "mask") {
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, srcW, srcH);
    ctx.drawImage(temp, rx, ry, rw, rh, rx, ry, rw, rh);
    return { width: srcW, height: srcH };
  }

  canvas.width = rw;
  canvas.height = rh;
  const nextCtx = canvas.getContext("2d", { willReadFrequently: true });
  if (!nextCtx) return { width: rw, height: rh };
  nextCtx.imageSmoothingEnabled = false;
  nextCtx.clearRect(0, 0, rw, rh);
  nextCtx.drawImage(temp, rx, ry, rw, rh, 0, 0, rw, rh);
  return { width: rw, height: rh };
}

export function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = Math.max(1, src.width);
  copy.height = Math.max(1, src.height);
  const ctx = copy.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0);
  }
  return copy;
}

/**
 * 비파괴 이미지 레이어(Smart Image)를 대상 컨텍스트 크기에 맞게 변환/크롭해 그립니다.
 */
export function renderSmartImageLayerToCtx(
  ctx: CanvasRenderingContext2D,
  targetW: number,
  targetH: number,
  sourceImage: HTMLImageElement,
  transform: SmartImageTransform,
  opacity: number,
  forcePixelated: boolean
): void {
  const natW = Math.max(1, sourceImage.naturalWidth || sourceImage.width || 1);
  const natH = Math.max(1, sourceImage.naturalHeight || sourceImage.height || 1);
  const sx = Math.max(0, Math.min(natW - 1, Math.round(transform.crop.x)));
  const sy = Math.max(0, Math.min(natH - 1, Math.round(transform.crop.y)));
  const sw = Math.max(1, Math.min(natW - sx, Math.round(transform.crop.width)));
  const sh = Math.max(1, Math.min(natH - sy, Math.round(transform.crop.height)));

  const fitScale = Math.min(targetW / sw, targetH / sh);
  const drawW = Math.max(0.01, sw * fitScale);
  const drawH = Math.max(0.01, sh * fitScale);
  const dx = (transform.offsetX / 100) * targetW;
  const dy = (transform.offsetY / 100) * targetH;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity));
  ctx.imageSmoothingEnabled = forcePixelated ? false : transform.smooth;
  if (!forcePixelated && transform.smooth) {
    ctx.imageSmoothingQuality = "high";
  }
  ctx.translate(targetW / 2 + dx, targetH / 2 + dy);
  if (transform.rotation !== 0) {
    ctx.rotate((transform.rotation * Math.PI) / 180);
  }
  ctx.scale(
    transform.scale * (transform.flipX ? -1 : 1),
    transform.scale * (transform.flipY ? -1 : 1)
  );
  ctx.drawImage(sourceImage, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

/**
 * 다중 레이어(Raster + Smart Image)를 아래에서 위로 순서대로 대상 캔버스에 합성 렌더링.
 * region을 주면 그 사각형 안만 다시 그립니다.
 */
export function compositeLayersToCanvas(
  layers: readonly EditorLayer[],
  target: HTMLCanvasElement,
  options?: {
    includeSmart?: boolean;
    forcePixelated?: boolean;
    region?: CropRect;
  }
): void {
  const ctx = target.getContext("2d", { willReadFrequently: true });
  if (!ctx || target.width <= 0 || target.height <= 0) return;

  const includeSmart = options?.includeSmart ?? true;
  const forcePixelated = options?.forcePixelated ?? true;

  const region = options?.region;
  ctx.save();
  if (region) {
    ctx.beginPath();
    ctx.rect(region.x, region.y, region.width, region.height);
    ctx.clip();
  }
  ctx.clearRect(0, 0, target.width, target.height);

  for (const layer of layers) {
    if (!layer.visible || layer.opacity <= 0) continue;

    if (layer.kind === "raster" && layer.canvas) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity));
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(layer.canvas, 0, 0, target.width, target.height);
      ctx.restore();
    } else if (
      includeSmart &&
      layer.kind === "smart-image" &&
      layer.sourceImage &&
      layer.transform
    ) {
      renderSmartImageLayerToCtx(
        ctx,
        target.width,
        target.height,
        layer.sourceImage,
        layer.transform,
        layer.opacity,
        forcePixelated
      );
    }
  }
  ctx.restore();
}

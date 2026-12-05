import type { ResolvedModelQuad } from "@/lib/block-model-resolver";
import { addMinecraftBox } from "@/lib/entity-box";

interface PartSpec {
  origin: [number, number, number];
  size: [number, number, number];
  uv: [number, number];
  inflate?: number;
  pivot?: [number, number, number];
  rotate?: [number, number, number];
  mirror?: boolean;
}

function addPartList(
  quads: ResolvedModelQuad[],
  parts: readonly PartSpec[],
  texturePath: string,
  texW: number,
  texH: number,
  yMid: number,
  worldScale: number,
  globalInflate = 0
): void {
  for (const part of parts) {
    addMinecraftBox(
      quads,
      {
        origin: part.origin,
        size: part.size,
        uv: part.uv,
        inflate: (part.inflate ?? 0) + globalInflate,
        pivot: part.pivot,
        rotate: part.rotate,
        mirror: part.mirror,
        texturePath,
        texW,
        texH,
      },
      yMid,
      worldScale
    );
  }
}

/**
 * 추가 바닐라 엔티티(말, 라마, 판다, 여우/거북/용/보트/표지판/광산수레 등)의 3D 지오메트리를 생성합니다.
 */
export function buildExtraEntityGeometry(
  quads: ResolvedModelQuad[],
  lower: string,
  texturePath: string,
  globalInflate = 0,
  yMidOverride?: number
): { label: string; texW: number; texH: number } | null {
  const push = (
    label: string,
    texW: number,
    texH: number,
    yMid: number,
    scale: number,
    parts: readonly PartSpec[]
  ) => {
    addPartList(
      quads,
      parts,
      texturePath,
      texW,
      texH,
      yMidOverride ?? yMid,
      scale,
      globalInflate
    );
    return { label, texW, texH };
  };

  if (/\/illager\/ravager\.png$/.test(lower)) {
    return push("파괴수", 128, 128, 6, 48, [
      { origin: [-8, -16, 4], size: [16, 20, 16], uv: [0, 0] },
      { origin: [-8, 1, 5], size: [16, 3, 14], uv: [0, 36] },
      { origin: [-2, -6, 20], size: [4, 8, 4], uv: [0, 0] },
      { origin: [-10, -24, 9], size: [2, 14, 4], uv: [74, 55], rotate: [25, 0, 0], pivot: [-9, -14, 11] },
      { origin: [8, -24, 9], size: [2, 14, 4], uv: [74, 55], mirror: true, rotate: [25, 0, 0], pivot: [9, -14, 11] },
      { origin: [-5, -10, -1], size: [10, 10, 18], uv: [68, 73] },
      { origin: [-10, -12, -11], size: [20, 16, 20], uv: [0, 55], rotate: [-90, 0, 0], pivot: [0, -4, -1] },
      { origin: [-7, -2, -23], size: [14, 12, 16], uv: [0, 91], rotate: [-90, 0, 0], pivot: [0, 4, -15] },
      { origin: [-12, 4, 2], size: [8, 22, 8], uv: [64, 0] },
      { origin: [4, 4, 2], size: [8, 22, 8], uv: [64, 0], mirror: true },
      { origin: [-11, 4, -18], size: [8, 22, 8], uv: [96, 0] },
      { origin: [3, 4, -18], size: [8, 22, 8], uv: [96, 0], mirror: true },
    ]);
  }

  if (/\/illager\/vex(_charging)?\.png$/.test(lower)) {
    return push("벡스", 32, 32, 10, 22, [
      { origin: [-2.5, -2, -2.5], size: [5, 5, 5], uv: [0, 0] },
      { origin: [-1.5, 3, -1], size: [3, 4, 2], uv: [0, 10] },
      { origin: [-3.5, 3, -1], size: [2, 4, 2], uv: [23, 0] },
      { origin: [1.5, 3, -1], size: [2, 4, 2], uv: [23, 6] },
      { origin: [-10, 2, -2], size: [8, 5, 0.5], uv: [16, 22], pivot: [-2, 4, -1.5], rotate: [10, 25, -10] },
      { origin: [2, 2, -2], size: [8, 5, 0.5], uv: [16, 22], mirror: true, pivot: [2, 4, -1.5], rotate: [10, -25, 10] },
    ]);
  }

  if (/\/illager\/evoker_fangs\.png$/.test(lower)) {
    return push("소환수 송곳니", 64, 32, 10, 22, [
      { origin: [-5, 6, -5], size: [10, 12, 10], uv: [0, 0] },
      { origin: [-4, -6, -4], size: [4, 14, 8], uv: [40, 0], pivot: [0, 6, 0], rotate: [0, 0, -25] },
      { origin: [0, -6, -4], size: [4, 14, 8], uv: [40, 0], mirror: true, pivot: [0, 6, 0], rotate: [0, 0, 25] },
    ]);
  }

  if (/\/horse\/|\/equipment\/horse_body\//.test(lower)) {
    return push("말", 64, 64, 8, 38, [
      { origin: [-5, 2, -11], size: [10, 10, 22], uv: [0, 32] },
      { origin: [-2, -9, 6], size: [4, 12, 7], uv: [0, 35], pivot: [0, 2, 9], rotate: [-28, 0, 0] },
      { origin: [-3, -15, 7], size: [6, 5, 7], uv: [0, 13], pivot: [0, -9, 10], rotate: [-15, 0, 0] },
      { origin: [-2, -14, 14], size: [4, 4, 5], uv: [0, 25], pivot: [0, -9, 10], rotate: [-15, 0, 0] },
      { origin: [-2.5, -18, 8], size: [2, 3, 1], uv: [19, 16] },
      { origin: [0.5, -18, 8], size: [2, 3, 1], uv: [19, 16], mirror: true },
      { origin: [-1, -11, 5], size: [2, 13, 2], uv: [56, 36], pivot: [0, 2, 7], rotate: [-28, 0, 0] },
      { origin: [-1.5, 4, -14], size: [3, 12, 3], uv: [42, 36], pivot: [0, 4, -11], rotate: [-35, 0, 0] },
      { origin: [-4.5, 12, 5], size: [4, 11, 4], uv: [48, 21] },
      { origin: [0.5, 12, 5], size: [4, 11, 4], uv: [48, 21], mirror: true },
      { origin: [-4.5, 12, -10], size: [4, 11, 4], uv: [48, 21] },
      { origin: [0.5, 12, -10], size: [4, 11, 4], uv: [48, 21], mirror: true },
    ]);
  }

  if (/\/llama\/(?!spit\.png)|\/equipment\/llama_body\//.test(lower)) {
    return push("라마", 128, 64, 8, 40, [
      { origin: [-6, -2, -5], size: [12, 18, 10], uv: [29, 0], pivot: [0, 7, 0], rotate: [90, 0, 0] },
      { origin: [-2, -12, 6], size: [4, 14, 4], uv: [0, 14] },
      { origin: [-4, -16, 4], size: [8, 6, 6], uv: [0, 0] },
      { origin: [-2, -14, 10], size: [4, 4, 6], uv: [0, 0] },
      { origin: [-4, -19, 6], size: [3, 3, 2], uv: [17, 0] },
      { origin: [1, -19, 6], size: [3, 3, 2], uv: [17, 0], mirror: true },
      { origin: [-5.5, 12, 4], size: [4, 14, 4], uv: [29, 29] },
      { origin: [1.5, 12, 4], size: [4, 14, 4], uv: [29, 29], mirror: true },
      { origin: [-5.5, 12, -8], size: [4, 14, 4], uv: [29, 29] },
      { origin: [1.5, 12, -8], size: [4, 14, 4], uv: [29, 29], mirror: true },
    ]);
  }

  if (/\/camel\//.test(lower)) {
    return push("낙타", 128, 128, 6, 52, [
      { origin: [-7, -2, -12], size: [14, 12, 23], uv: [0, 25] },
      { origin: [-4.5, -7, -6], size: [9, 5, 11], uv: [74, 0] },
      { origin: [-3.5, -13, 9], size: [7, 14, 7], uv: [60, 24] },
      { origin: [-3.5, -20, 9], size: [7, 7, 13], uv: [21, 0] },
      { origin: [-4.5, -20, 9], size: [3, 1, 2], uv: [45, 0] },
      { origin: [1.5, -20, 9], size: [3, 1, 2], uv: [45, 0], mirror: true },
      { origin: [-6, 10, 5], size: [5, 18, 5], uv: [0, 0] },
      { origin: [1, 10, 5], size: [5, 18, 5], uv: [0, 26] },
      { origin: [-6, 10, -11], size: [5, 18, 5], uv: [58, 16] },
      { origin: [1, 10, -11], size: [5, 18, 5], uv: [94, 16] },
      { origin: [-1.5, 2, -13], size: [3, 14, 0.5], uv: [122, 0] },
    ]);
  }

  if (/\/sniffer\//.test(lower)) {
    return push("스니퍼", 192, 192, 10, 62, [
      { origin: [-12.5, -7, -20], size: [25, 24, 40], uv: [62, 68] },
      { origin: [-12.5, -4, -19.5], size: [25, 21, 39], uv: [62, 0], inflate: 0.4 },
      { origin: [-6.5, 2, 18], size: [13, 14, 11], uv: [8, 15] },
      { origin: [-6.5, 8, 25], size: [13, 8, 6], uv: [10, 57] },
      { origin: [-8, 3, 17], size: [1.5, 15, 7], uv: [2, 0] },
      { origin: [6.5, 3, 17], size: [1.5, 15, 7], uv: [48, 0] },
      { origin: [-11.5, 16, 10], size: [7, 10, 8], uv: [32, 87] },
      { origin: [4.5, 16, 10], size: [7, 10, 8], uv: [0, 87] },
      { origin: [-11.5, 16, -4], size: [7, 10, 8], uv: [32, 105] },
      { origin: [4.5, 16, -4], size: [7, 10, 8], uv: [0, 105] },
      { origin: [-11.5, 16, -18], size: [7, 10, 8], uv: [32, 123] },
      { origin: [4.5, 16, -18], size: [7, 10, 8], uv: [0, 123] },
    ]);
  }

  if (/\/bear\/polarbear/.test(lower)) {
    return push("북극곰", 128, 64, 10, 42, [
      { origin: [-7, 2, -6], size: [14, 14, 11], uv: [0, 19], pivot: [0, 9, -1], rotate: [90, 0, 0] },
      { origin: [-6, -8, -4], size: [12, 12, 10], uv: [39, 0], pivot: [0, 4, 2], rotate: [90, 0, 0] },
      { origin: [-3.5, 4, 9], size: [7, 7, 7], uv: [0, 0] },
      { origin: [-2.5, 8, 15], size: [5, 3, 3], uv: [0, 44] },
      { origin: [-4.5, 3, 11], size: [2, 2, 1], uv: [26, 0] },
      { origin: [2.5, 3, 11], size: [2, 2, 1], uv: [26, 0], mirror: true },
      { origin: [-6, 14, 4], size: [4, 10, 6], uv: [50, 40] },
      { origin: [2, 14, 4], size: [4, 10, 6], uv: [50, 40], mirror: true },
      { origin: [-6.5, 14, -10], size: [4, 10, 8], uv: [50, 22] },
      { origin: [2.5, 14, -10], size: [4, 10, 8], uv: [50, 22], mirror: true },
    ]);
  }

  if (/\/panda\//.test(lower)) {
    return push("판다", 64, 64, 12, 38, [
      { origin: [-9, -1, -6], size: [18, 26, 12], uv: [0, 25], pivot: [0, 11, 0], rotate: [-90, 0, 0] },
      { origin: [-6.5, 3, 11], size: [13, 10, 11], uv: [0, 6] },
      { origin: [-2.5, 8, 22], size: [5, 4, 2], uv: [45, 16] },
      { origin: [-8.5, 0, 14], size: [5, 4, 1], uv: [52, 25] },
      { origin: [3.5, 0, 14], size: [5, 4, 1], uv: [52, 25], mirror: true },
      { origin: [-8.5, 15, 4], size: [6, 9, 6], uv: [40, 0] },
      { origin: [2.5, 15, 4], size: [6, 9, 6], uv: [40, 0], mirror: true },
      { origin: [-8.5, 15, -10], size: [6, 9, 6], uv: [40, 0] },
      { origin: [2.5, 15, -10], size: [6, 9, 6], uv: [40, 0], mirror: true },
    ]);
  }

  if (/\/goat\//.test(lower)) {
    return push("염소", 64, 64, 12, 34, [
      { origin: [-4, 7, -8], size: [9, 10, 16], uv: [1, 1] },
      { origin: [-2, 1, 5], size: [5, 7, 10], uv: [34, 46], pivot: [0.5, 5, 7], rotate: [-45, 0, 0] },
      { origin: [-4, 1, 8], size: [3, 2, 1], uv: [2, 61] },
      { origin: [2, 1, 8], size: [3, 2, 1], uv: [2, 61], mirror: true },
      { origin: [-2, -6, 6], size: [2, 7, 1], uv: [12, 55] },
      { origin: [1, -6, 6], size: [2, 7, 1], uv: [12, 55] },
      { origin: [-2.5, 15, 2], size: [3, 10, 3], uv: [49, 2] },
      { origin: [0.5, 15, 2], size: [3, 10, 3], uv: [35, 2] },
      { origin: [-2.5, 17, -7], size: [3, 6, 3], uv: [49, 29] },
      { origin: [0.5, 17, -7], size: [3, 6, 3], uv: [36, 29] },
    ]);
  }

  if (/\/hoglin\//.test(lower)) {
    return push(lower.includes("zoglin") ? "조글린" : "호글린", 128, 64, 10, 46, [
      { origin: [-8, 0, -13], size: [16, 14, 26], uv: [1, 1] },
      { origin: [-1, -2, -11], size: [2, 6, 19], uv: [90, 33] },
      { origin: [-7, -2, 10], size: [14, 6, 19], uv: [61, 1], pivot: [0, 2, 13], rotate: [-38, 0, 0] },
      { origin: [-12, 0, 12], size: [6, 1, 4], uv: [1, 1], rotate: [0, 0, 30] },
      { origin: [6, 0, 12], size: [6, 1, 4], uv: [1, 6], rotate: [0, 0, -30] },
      { origin: [-8, 1, 21], size: [2, 11, 2], uv: [1, 13], pivot: [-7, 4, 22], rotate: [35, 0, 0] },
      { origin: [6, 1, 21], size: [2, 11, 2], uv: [10, 13], pivot: [7, 4, 22], rotate: [35, 0, 0] },
      { origin: [-8, 12, 4], size: [6, 14, 6], uv: [66, 42] },
      { origin: [2, 12, 4], size: [6, 14, 6], uv: [41, 42] },
      { origin: [-7, 13, -12], size: [5, 11, 5], uv: [21, 45] },
      { origin: [2, 13, -12], size: [5, 11, 5], uv: [0, 45] },
    ]);
  }

  if (/\/frog\//.test(lower)) {
    return push("개구리", 48, 48, 18, 20, [
      { origin: [-3.5, 16, -4], size: [7, 3, 9], uv: [3, 1] },
      { origin: [-3.5, 14, -4], size: [7, 3, 9], uv: [23, 24] },
      { origin: [-3, 12, 1], size: [2, 2, 3], uv: [0, 5] },
      { origin: [1, 12, 1], size: [2, 2, 3], uv: [0, 0] },
      { origin: [-5.5, 17, 2], size: [2, 4, 3], uv: [0, 32] },
      { origin: [3.5, 17, 2], size: [2, 4, 3], uv: [0, 40] },
      { origin: [-6, 17, -4], size: [3, 4, 4], uv: [14, 29] },
      { origin: [3, 17, -4], size: [3, 4, 4], uv: [0, 24] },
    ]);
  }

  if (/\/armadillo\.png$/.test(lower)) {
    return push("아르마딜로", 64, 64, 16, 26, [
      { origin: [-4, 12, -5], size: [8, 8, 12], uv: [0, 20] },
      { origin: [-5, 11, -5.5], size: [10, 10, 12], uv: [0, 0] },
      { origin: [-1.5, 13, 6.5], size: [3, 5, 2], uv: [43, 15], rotate: [25, 0, 0], pivot: [0, 15, 7] },
      { origin: [-3.5, 12, 7.5], size: [2, 5, 1], uv: [43, 10], rotate: [0, 0, -25] },
      { origin: [1.5, 12, 7.5], size: [2, 5, 1], uv: [47, 10], rotate: [0, 0, 25] },
      { origin: [-3.5, 20, 2], size: [2, 4, 2], uv: [51, 31] },
      { origin: [1.5, 20, 2], size: [2, 4, 2], uv: [42, 31] },
      { origin: [-3.5, 20, -4], size: [2, 4, 2], uv: [51, 25] },
      { origin: [1.5, 20, -4], size: [2, 4, 2], uv: [42, 25] },
    ]);
  }

  if (/\/turtle\/big_sea_turtle/.test(lower)) {
    return push("바다거북", 128, 64, 16, 42, [
      { origin: [-9.5, 12, -10], size: [19, 20, 6], uv: [7, 37], pivot: [0, 15, 0], rotate: [-90, 0, 0] },
      { origin: [-6, 17, -7], size: [12, 16, 1], uv: [31, 1], pivot: [0, 18, 0], rotate: [-90, 0, 0] },
      { origin: [-3, 14, 10], size: [6, 5, 6], uv: [3, 0] },
      { origin: [-18, 17, 5], size: [13, 1, 5], uv: [27, 24], pivot: [-5, 17, 7], rotate: [0, 15, 0] },
      { origin: [5, 17, 5], size: [13, 1, 5], uv: [27, 30], pivot: [5, 17, 7], rotate: [0, -15, 0] },
      { origin: [-6, 17, -14], size: [4, 1, 10], uv: [1, 12] },
      { origin: [2, 17, -14], size: [4, 1, 10], uv: [1, 23] },
    ]);
  }

  if (/\/dolphin\.png$/.test(lower)) {
    return push("돌고래", 64, 64, 18, 34, [
      { origin: [-4, 14, -4], size: [8, 7, 13], uv: [22, 0] },
      { origin: [-4, 14, 9], size: [8, 7, 6], uv: [0, 0] },
      { origin: [-1, 18, 15], size: [2, 2, 4], uv: [0, 13] },
      { origin: [-0.5, 9, -2], size: [1, 5, 4], uv: [51, 0], pivot: [0, 14, 0], rotate: [-35, 0, 0] },
      { origin: [-9, 18, 3], size: [1, 4, 7], uv: [48, 20], pivot: [-4, 18, 4], rotate: [0, 20, 50] },
      { origin: [8, 18, 3], size: [1, 4, 7], uv: [48, 20], mirror: true, pivot: [4, 18, 4], rotate: [0, -20, -50] },
      { origin: [-2, 15, -15], size: [4, 5, 11], uv: [0, 19] },
      { origin: [-5, 17, -19], size: [10, 1, 6], uv: [19, 20] },
    ]);
  }

  if (/\/bat\.png$/.test(lower)) {
    return push("박쥐", 32, 32, 10, 24, [
      { origin: [-1.5, 8, -1], size: [3, 5, 3], uv: [0, 7] },
      { origin: [-2, 3, -1.5], size: [4, 5, 3], uv: [0, 0] },
      { origin: [-2.5, 1, 0], size: [2, 3, 1], uv: [0, 15] },
      { origin: [0.5, 1, 0], size: [2, 3, 1], uv: [0, 15], mirror: true },
      { origin: [-9, 5, 0], size: [7, 8, 0.5], uv: [12, 0], pivot: [-2, 9, 0], rotate: [0, 15, 0] },
      { origin: [2, 5, 0], size: [7, 8, 0.5], uv: [12, 0], mirror: true, pivot: [2, 9, 0], rotate: [0, -15, 0] },
    ]);
  }

  if (/\/parrot\//.test(lower)) {
    return push("앵무새", 32, 32, 14, 22, [
      { origin: [-1.5, 14, -1.5], size: [3, 6, 3], uv: [2, 8] },
      { origin: [-1, 10, -1], size: [2, 4, 3], uv: [2, 2] },
      { origin: [-1, 10, 2], size: [2, 2, 1], uv: [11, 7] },
      { origin: [-1, 12, 2], size: [2, 1, 1], uv: [16, 7] },
      { origin: [0, 7, -1], size: [1, 4, 4], uv: [2, 18] },
      { origin: [-2.5, 14, -1], size: [1, 5, 3], uv: [19, 8] },
      { origin: [1.5, 14, -1], size: [1, 5, 3], uv: [19, 8], mirror: true },
      { origin: [-1.5, 19, -4], size: [3, 1, 4], uv: [22, 1], pivot: [0, 19, -1], rotate: [-45, 0, 0] },
      { origin: [-1.5, 20, -1], size: [1, 2, 1], uv: [14, 18] },
      { origin: [0.5, 20, -1], size: [1, 2, 1], uv: [14, 18] },
    ]);
  }

  if (/\/rabbit\//.test(lower)) {
    return push("토끼", 64, 32, 16, 22, [
      { origin: [-3, 14, -5], size: [6, 5, 10], uv: [0, 0] },
      { origin: [-2.5, 10, 3], size: [5, 4, 5], uv: [32, 0] },
      { origin: [-0.5, 12, 8], size: [1, 1, 1], uv: [32, 9] },
      { origin: [-2.5, 4, 3], size: [2, 6, 1], uv: [52, 0] },
      { origin: [0.5, 4, 3], size: [2, 6, 1], uv: [58, 0] },
      { origin: [-2, 17, 3], size: [2, 6, 2], uv: [8, 15] },
      { origin: [0, 17, 3], size: [2, 6, 2], uv: [0, 15] },
      { origin: [-3, 21, -5], size: [2, 2, 7], uv: [26, 24] },
      { origin: [1, 21, -5], size: [2, 2, 7], uv: [8, 24] },
      { origin: [-1.5, 15, -7], size: [3, 3, 2], uv: [52, 6] },
    ]);
  }

  if (/\/phantom(_eyes)?\.png$/.test(lower)) {
    return push("팬텀", 64, 64, 8, 38, [
      { origin: [-2.5, 5, -4.5], size: [5, 3, 9], uv: [0, 8] },
      { origin: [-3.5, 6, 4.5], size: [7, 3, 5], uv: [0, 0] },
      { origin: [-8.5, 5, -4.5], size: [6, 2, 9], uv: [23, 12] },
      { origin: [-19.5, 5, -4.5], size: [11, 1, 9], uv: [16, 24], pivot: [-8.5, 6, 0], rotate: [0, 0, -10] },
      { origin: [2.5, 5, -4.5], size: [6, 2, 9], uv: [23, 12], mirror: true },
      { origin: [8.5, 5, -4.5], size: [11, 1, 9], uv: [16, 24], mirror: true, pivot: [8.5, 6, 0], rotate: [0, 0, 10] },
      { origin: [-1.5, 5, -10.5], size: [3, 2, 6], uv: [3, 20] },
      { origin: [-0.5, 6, -16.5], size: [1, 1, 6], uv: [4, 29] },
    ]);
  }

  if (/\/strider\//.test(lower)) {
    return push("스트라이더", 64, 128, 8, 36, [
      { origin: [-8, -6, -8], size: [16, 14, 16], uv: [0, 0] },
      { origin: [-6, 8, -2], size: [4, 16, 4], uv: [0, 32] },
      { origin: [2, 8, -2], size: [4, 16, 4], uv: [0, 55] },
      { origin: [-20, -4, -8], size: [12, 0.5, 16], uv: [4, 33], pivot: [-8, -4, 0], rotate: [0, 0, 45] },
      { origin: [8, -4, -8], size: [12, 0.5, 16], uv: [4, 49], mirror: true, pivot: [8, -4, 0], rotate: [0, 0, -45] },
    ]);
  }

  if (/\/creaking\//.test(lower)) {
    return push("크리킹", 64, 64, 6, 40, [
      { origin: [-3, -16, -3], size: [6, 10, 6], uv: [0, 0] },
      { origin: [-3, -6, -3], size: [6, 12, 6], uv: [0, 16] },
      { origin: [-7, -6, -2], size: [4, 16, 4], uv: [24, 0] },
      { origin: [3, -6, -2], size: [4, 18, 4], uv: [24, 20] },
      { origin: [-4, 6, -2], size: [4, 14, 4], uv: [40, 0] },
      { origin: [0, 6, -2], size: [4, 14, 4], uv: [40, 20] },
    ]);
  }

  if (/\/breeze\/breeze(_eyes)?\.png$/.test(lower)) {
    return push("브리즈", 32, 32, 8, 28, [
      { origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0] },
      { origin: [-5, -1, -5], size: [10, 2, 10], uv: [0, 12], inflate: 0.2 },
      { origin: [-7, 6, -1], size: [2, 10, 2], uv: [0, 17], rotate: [0, 0, -14] },
      { origin: [5, 6, -1], size: [2, 10, 2], uv: [0, 17], mirror: true, rotate: [0, 0, 14] },
      { origin: [-1, 6, 5], size: [2, 10, 2], uv: [0, 17], rotate: [14, 0, 0] },
    ]);
  }

  if (/\/tadpole\//.test(lower)) {
    return push("올챙이", 16, 16, 14, 16, [
      { origin: [-1.5, 12, -1], size: [3, 2, 3], uv: [0, 0] },
      { origin: [0, 11.5, -8], size: [0.5, 3, 7], uv: [0, 0] },
    ]);
  }

  if (/\/fish\/cod\.png$|\/fish\/tropical_[ab]/.test(lower)) {
    return push(lower.includes("cod") ? "대구" : "열대어", 32, 32, 14, 20, [
      { origin: [-1, 12, -3], size: [2, 4, 7], uv: [0, 0] },
      { origin: [-1, 12, 4], size: [2, 4, 3], uv: [11, 0] },
      { origin: [-0.5, 13, 7], size: [1, 3, 1], uv: [0, 0] },
      { origin: [0, 11, -2], size: [0.5, 1, 6], uv: [20, -6] },
      { origin: [0, 11, -7], size: [0.5, 6, 4], uv: [22, 3] },
    ]);
  }

  if (/\/fish\/salmon\.png$/.test(lower)) {
    return push("연어", 32, 32, 14, 26, [
      { origin: [-1.5, 12, 0], size: [3, 5, 8], uv: [0, 0] },
      { origin: [-1.5, 12, -8], size: [3, 5, 8], uv: [0, 13] },
      { origin: [-1, 12.5, 8], size: [2, 4, 3], uv: [22, 0] },
      { origin: [0, 10, 2], size: [0.5, 2, 3], uv: [4, 2] },
      { origin: [0, 11.5, -13], size: [0.5, 6, 5], uv: [20, 10] },
    ]);
  }

  if (/\/fish\/pufferfish\.png$/.test(lower)) {
    return push("복어", 32, 32, 14, 18, [
      { origin: [-4, 10, -4], size: [8, 8, 8], uv: [0, 0] },
      { origin: [-6, 13, 0], size: [2, 1, 2], uv: [24, 0] },
      { origin: [4, 13, 0], size: [2, 1, 2], uv: [24, 3] },
    ]);
  }

  if (/\/(silverfish|endermite)\.png$/.test(lower)) {
    const isSilverfish = lower.includes("silverfish");
    return push(isSilverfish ? "좀벌레" : "엔더마이트", 64, 32, 16, 20, [
      { origin: [-1.5, 14, 3], size: [3, 2, 2], uv: [0, 0] },
      { origin: [-2, 13, 0], size: [4, 3, 3], uv: [0, 4] },
      { origin: [-3, 12, -4], size: [6, 4, 4], uv: [0, 10] },
      { origin: [-1.5, 13, -7], size: [3, 3, 3], uv: [0, 18] },
      { origin: [-1, 14, -9], size: [2, 2, 2], uv: [11, 0] },
    ]);
  }

  if (/\/enderdragon\/dragon/.test(lower)) {
    return push("엔더 드래곤", 256, 256, 10, 105, [
      { origin: [-12, -8, -16], size: [24, 24, 42], uv: [0, 0] },
      { origin: [-6, -2, 26], size: [12, 12, 12], uv: [192, 104] },
      { origin: [-6, -2, 38], size: [12, 12, 12], uv: [192, 104] },
      { origin: [-8, -5, 50], size: [16, 16, 16], uv: [112, 30] },
      { origin: [-6, 2, 66], size: [12, 5, 16], uv: [176, 44] },
      { origin: [-6, 7, 66], size: [12, 4, 16], uv: [176, 65] },
      { origin: [-5, -11, 54], size: [2, 4, 6], uv: [0, 0] },
      { origin: [3, -11, 54], size: [2, 4, 6], uv: [0, 0], mirror: true },
      { origin: [-56, -2, -4], size: [44, 4, 4], uv: [112, 88] },
      { origin: [-56, 0, -32], size: [44, 1, 28], uv: [-56, 88] },
      { origin: [12, -2, -4], size: [44, 4, 4], uv: [112, 88], mirror: true },
      { origin: [12, 0, -32], size: [44, 1, 28], uv: [-56, 88], mirror: true },
      { origin: [-5, 0, -28], size: [10, 10, 12], uv: [192, 104] },
      { origin: [-5, 0, -40], size: [10, 10, 12], uv: [192, 104] },
      { origin: [-5, 0, -52], size: [10, 10, 12], uv: [192, 104] },
      { origin: [-14, 12, 12], size: [8, 20, 8], uv: [112, 104] },
      { origin: [6, 12, 12], size: [8, 20, 8], uv: [112, 104], mirror: true },
      { origin: [-14, 12, -16], size: [8, 24, 8], uv: [0, 0] },
      { origin: [6, 12, -16], size: [8, 24, 8], uv: [0, 0], mirror: true },
    ]);
  }

  if (/\/chest_boat\//.test(lower)) {
    return push("상자 달린 보트", 128, 128, 8, 42, [
      { origin: [-14, 6, -8], size: [28, 16, 4], uv: [0, 0], pivot: [0, 8, 0], rotate: [-90, 0, 0] },
      { origin: [-14, 0, -8], size: [28, 6, 2], uv: [0, 27] },
      { origin: [-14, 0, 6], size: [28, 6, 2], uv: [0, 35] },
      { origin: [-14, 0, -6], size: [2, 6, 12], uv: [0, 43] },
      { origin: [12, 0, -6], size: [2, 6, 12], uv: [0, 19] },
      { origin: [-10, -8, -6], size: [12, 10, 12], uv: [0, 76] },
      { origin: [-10, -12, -6], size: [12, 4, 12], uv: [0, 59] },
    ]);
  }

  if (/\/boat\//.test(lower)) {
    return push("보트", 128, 64, 8, 42, [
      { origin: [-14, 6, -8], size: [28, 16, 4], uv: [0, 0], pivot: [0, 8, 0], rotate: [-90, 0, 0] },
      { origin: [-14, 0, -8], size: [28, 6, 2], uv: [0, 27] },
      { origin: [-14, 0, 6], size: [28, 6, 2], uv: [0, 35] },
      { origin: [-14, 0, -6], size: [2, 6, 12], uv: [0, 43] },
      { origin: [12, 0, -6], size: [2, 6, 12], uv: [0, 19] },
    ]);
  }

  if (/\/signs\/hanging\//.test(lower)) {
    return push("매달린 표지판", 64, 32, 10, 28, [
      { origin: [-7, -2, -1], size: [14, 2, 2], uv: [0, 0] },
      { origin: [-7, 4, -1], size: [14, 10, 2], uv: [0, 12] },
      { origin: [-5, 0, -0.5], size: [1, 4, 1], uv: [14, 6] },
      { origin: [4, 0, -0.5], size: [1, 4, 1], uv: [14, 6] },
    ]);
  }

  if (/\/signs\//.test(lower)) {
    return push("표지판", 64, 32, 8, 36, [
      { origin: [-12, -6, -1], size: [24, 12, 2], uv: [0, 0] },
      { origin: [-1, 6, -1], size: [2, 14, 2], uv: [0, 14] },
    ]);
  }

  if (/\/minecart\.png$/.test(lower)) {
    return push("광산 수레", 64, 32, 10, 34, [
      { origin: [-10, 12, -8], size: [20, 16, 2], uv: [0, 10], pivot: [0, 13, 0], rotate: [-90, 0, 0] },
      { origin: [-10, 5, -8], size: [20, 8, 2], uv: [0, 0] },
      { origin: [-10, 5, 6], size: [20, 8, 2], uv: [0, 0] },
      { origin: [-10, 5, -6], size: [2, 8, 12], uv: [0, 0] },
      { origin: [8, 5, -6], size: [2, 8, 12], uv: [0, 0] },
    ]);
  }

  if (/\/bell\/bell_body\.png$/.test(lower)) {
    return push("종", 32, 32, 8, 20, [
      { origin: [-3, 3, -3], size: [6, 7, 6], uv: [0, 0] },
      { origin: [-4, 10, -4], size: [8, 2, 8], uv: [0, 13] },
    ]);
  }

  if (/\/end_crystal\/end_crystal\.png$/.test(lower)) {
    return push("엔드 수정", 128, 64, 8, 34, [
      { origin: [-6, 12, -6], size: [12, 4, 12], uv: [0, 16] },
      { origin: [-4, 0, -4], size: [8, 8, 8], uv: [0, 0], pivot: [0, 4, 0], rotate: [20, 45, 20] },
      { origin: [-5, -1, -5], size: [10, 10, 10], uv: [32, 0], pivot: [0, 4, 0], rotate: [-20, 20, 25] },
    ]);
  }

  if (/\/enchanting_table_book\.png$/.test(lower)) {
    return push("마법 부여대 책", 64, 32, 8, 22, [
      { origin: [-1, 3, -5], size: [2, 1, 10], uv: [12, 0] },
      { origin: [-7, 2.5, -5], size: [6, 1, 10], uv: [0, 0], pivot: [-1, 3, 0], rotate: [0, 0, 22] },
      { origin: [1, 2.5, -5], size: [6, 1, 10], uv: [16, 0], pivot: [1, 3, 0], rotate: [0, 0, -22] },
      { origin: [-6, 1, -4], size: [5, 1.5, 8], uv: [0, 10], pivot: [-1, 3, 0], rotate: [0, 0, 20] },
      { origin: [1, 1, -4], size: [5, 1.5, 8], uv: [12, 10], pivot: [1, 3, 0], rotate: [0, 0, -20] },
    ]);
  }

  if (/\/trident\.png$/.test(lower)) {
    return push("삼지창", 32, 32, 14, 34, [
      { origin: [-0.5, 2, -0.5], size: [1, 26, 1], uv: [0, 6] },
      { origin: [-2.5, 0, -0.5], size: [5, 2, 1], uv: [4, 0] },
      { origin: [-2.5, -4, -0.5], size: [1, 4, 1], uv: [4, 3] },
      { origin: [-0.5, -5, -0.5], size: [1, 5, 1], uv: [0, 0] },
      { origin: [1.5, -4, -0.5], size: [1, 4, 1], uv: [4, 3] },
    ]);
  }

  if (/\/banner_base\.png$|\/banner\//.test(lower)) {
    return push("현수막", 64, 64, 18, 46, [
      { origin: [-1, -2, -1], size: [2, 40, 2], uv: [44, 0] },
      { origin: [-10, -4, -1], size: [20, 2, 2], uv: [0, 42] },
      { origin: [-10, -2, 0], size: [20, 36, 1], uv: [0, 0] },
    ]);
  }

  return null;
}

export function addPartOverlayLayer(
  quads: ResolvedModelQuad[],
  parts: readonly PartSpec[],
  texturePath: string,
  texW: number,
  texH: number,
  yMid: number,
  worldScale: number,
  inflate = 0.28
): void {
  addPartList(quads, parts, texturePath, texW, texH, yMid, worldScale, inflate);
}

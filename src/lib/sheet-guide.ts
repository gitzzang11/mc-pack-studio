export interface SheetUvGuideRegion {
  /** Normalized 0..1 coordinates on the sheet */
  u: number;
  v: number;
  w: number;
  h: number;
  label: string;
  color: string;
}

export interface SheetContourGuide {
  width: number;
  height: number;
  outlinePath: string;
  maskUrl: string | null;
}

interface RawBoxSpec {
  uv: [number, number];
  size: [number, number, number];
  label: string;
  color: string;
}

function mapBoxesToNormalized(
  boxes: RawBoxSpec[],
  texW: number,
  texH: number
): SheetUvGuideRegion[] {
  return boxes.map((box) => {
    const [dx, dy, dz] = box.size;
    const [u, v] = box.uv;
    return {
      u: u / texW,
      v: v / texH,
      w: (2 * dz + 2 * dx) / texW,
      h: (dz + dy) / texH,
      label: box.label,
      color: box.color,
    };
  });
}

/**
 * 마인크래프트 엔티티/방어구 시트 경로에 맞는 UV 부위 가이드 박스 반환
 */
export function getSheetUvGuideRegions(
  selectedPath: string | null,
  rawWidth: number,
  rawHeight: number
): SheetUvGuideRegion[] {
  if (!selectedPath) return [];
  const lower = selectedPath.toLowerCase();
  const isHalfHeight = rawHeight > 0 && rawWidth > 0 && rawHeight <= rawWidth / 2;

  // 방어구 레이어 1 (투구/흉갑/부츠) & 레이어 2 (레깅스)
  if (/layer_1\.png$|\/humanoid\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 8, 8], label: "투구", color: "#38bdf8" },
        { uv: [32, 0], size: [8, 8, 8], label: "투구 장식", color: "#a78bfa" },
        { uv: [16, 16], size: [8, 12, 4], label: "흉갑 몸통", color: "#22c55e" },
        { uv: [40, 16], size: [4, 12, 4], label: "흉갑 팔", color: "#facc15" },
        { uv: [0, 16], size: [4, 12, 4], label: "부츠", color: "#fb923c" },
      ],
      64,
      isHalfHeight ? 32 : 64
    );
  }

  if (/layer_2\.png$|\/humanoid_leggings\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [16, 16], size: [8, 12, 4], label: "레깅스 골반", color: "#22c55e" },
        { uv: [0, 16], size: [4, 12, 4], label: "레깅스 다리", color: "#38bdf8" },
      ],
      64,
      isHalfHeight ? 32 : 64
    );
  }

  if (/\/(player|zombie|skeleton|piglin|armorstand)\//.test(lower)) {
    const texH = isHalfHeight ? 32 : 64;
    const base: RawBoxSpec[] = [
      { uv: [0, 0], size: [8, 8, 8], label: "머리", color: "#38bdf8" },
      { uv: [32, 0], size: [8, 8, 8], label: "모자", color: "#a78bfa" },
      { uv: [16, 16], size: [8, 12, 4], label: "몸통", color: "#22c55e" },
      { uv: [40, 16], size: [4, 12, 4], label: "오른팔", color: "#facc15" },
      { uv: [0, 16], size: [4, 12, 4], label: "오른다리", color: "#fb923c" },
    ];
    if (!isHalfHeight) {
      base.push(
        { uv: [32, 48], size: [4, 12, 4], label: "왼팔", color: "#facc15" },
        { uv: [16, 48], size: [4, 12, 4], label: "왼다리", color: "#fb923c" }
      );
    }
    return mapBoxesToNormalized(base, 64, texH);
  }

  if (/\/creeper\/creeper(_armor)?\.png$/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 8, 8], label: "머리", color: "#38bdf8" },
        { uv: [16, 16], size: [8, 12, 4], label: "몸통", color: "#22c55e" },
        { uv: [0, 16], size: [4, 6, 4], label: "다리", color: "#fb923c" },
      ],
      64,
      isHalfHeight ? 32 : 64
    );
  }

  if (/\/enderman\/enderman/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 8, 8], label: "머리", color: "#38bdf8" },
        { uv: [32, 16], size: [8, 12, 4], label: "몸통", color: "#22c55e" },
        { uv: [56, 0], size: [2, 30, 2], label: "팔·다리", color: "#facc15" },
      ],
      64,
      isHalfHeight ? 32 : 64
    );
  }

  if (/\/pig\/pig/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 8, 8], label: "머리", color: "#38bdf8" },
        { uv: [28, 8], size: [10, 16, 8], label: "몸통", color: "#22c55e" },
        { uv: [0, 16], size: [4, 6, 4], label: "다리", color: "#fb923c" },
      ],
      64,
      isHalfHeight ? 32 : 64
    );
  }

  if (/\/cow\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 8, 6], label: "머리", color: "#38bdf8" },
        { uv: [18, 4], size: [12, 18, 10], label: "몸통", color: "#22c55e" },
        { uv: [0, 16], size: [4, 12, 4], label: "다리", color: "#fb923c" },
      ],
      64,
      isHalfHeight ? 32 : 64
    );
  }

  if (/\/sheep\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [6, 6, 8], label: "머리", color: "#38bdf8" },
        { uv: [28, 8], size: [8, 16, 6], label: "몸통", color: "#22c55e" },
        { uv: [0, 16], size: [4, 12, 4], label: "다리", color: "#fb923c" },
      ],
      64,
      isHalfHeight ? 32 : 64
    );
  }

  if (/\/chicken\.png$/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [4, 6, 3], label: "머리", color: "#38bdf8" },
        { uv: [0, 9], size: [6, 8, 6], label: "몸통", color: "#22c55e" },
        { uv: [24, 13], size: [1, 4, 6], label: "날개", color: "#facc15" },
        { uv: [26, 0], size: [3, 5, 3], label: "다리", color: "#fb923c" },
      ],
      64,
      isHalfHeight ? 32 : 64
    );
  }

  if (/\/iron_golem\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 10, 8], label: "머리", color: "#38bdf8" },
        { uv: [0, 40], size: [18, 12, 11], label: "상체", color: "#22c55e" },
        { uv: [0, 70], size: [9, 5, 6], label: "허리", color: "#a78bfa" },
        { uv: [60, 21], size: [4, 30, 6], label: "왼팔", color: "#facc15" },
        { uv: [60, 58], size: [4, 30, 6], label: "오른팔", color: "#facc15" },
        { uv: [37, 0], size: [6, 16, 5], label: "왼다리", color: "#fb923c" },
        { uv: [60, 0], size: [6, 16, 5], label: "오른다리", color: "#fb923c" },
      ],
      128,
      128
    );
  }

  if (/\/wolf\/(?!.*(collar|armor_crackiness))/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [6, 6, 4], label: "머리", color: "#38bdf8" },
        { uv: [21, 0], size: [8, 6, 7], label: "갈기", color: "#a78bfa" },
        { uv: [18, 14], size: [6, 9, 6], label: "몸통", color: "#22c55e" },
        { uv: [0, 18], size: [2, 8, 2], label: "다리", color: "#fb923c" },
        { uv: [9, 18], size: [2, 8, 2], label: "꼬리", color: "#facc15" },
      ],
      64,
      32
    );
  }

  if (/\/cat\/(?!.*collar)/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [5, 4, 5], label: "머리", color: "#38bdf8" },
        { uv: [20, 0], size: [4, 16, 6], label: "몸통", color: "#22c55e" },
        { uv: [40, 0], size: [2, 10, 2], label: "앞다리", color: "#fb923c" },
        { uv: [8, 13], size: [2, 6, 2], label: "뒷다리", color: "#facc15" },
      ],
      64,
      32
    );
  }

  if (/\/fox\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [1, 5], size: [8, 6, 6], label: "머리", color: "#38bdf8" },
        { uv: [24, 15], size: [6, 11, 6], label: "몸통", color: "#22c55e" },
        { uv: [30, 0], size: [4, 9, 5], label: "꼬리", color: "#facc15" },
      ],
      48,
      32
    );
  }

  if (/\/bee\/bee(?!_stinger)/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [7, 7, 10], label: "몸통", color: "#22c55e" },
        { uv: [0, 18], size: [9, 0, 6], label: "날개", color: "#38bdf8" },
      ],
      64,
      64
    );
  }

  if (/\/squid\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [12, 16, 12], label: "몸통", color: "#22c55e" },
        { uv: [48, 0], size: [2, 16, 2], label: "다리", color: "#38bdf8" },
      ],
      64,
      32
    );
  }

  if (/\/snow_golem\.png$/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 8, 8], label: "머리", color: "#38bdf8" },
        { uv: [0, 16], size: [10, 10, 10], label: "상체", color: "#22c55e" },
        { uv: [0, 36], size: [12, 12, 12], label: "하체", color: "#a78bfa" },
      ],
      64,
      64
    );
  }

  if (/\/wither\/wither/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 8, 8], label: "중앙 머리", color: "#38bdf8" },
        { uv: [32, 0], size: [6, 6, 6], label: "측면 머리", color: "#a78bfa" },
        { uv: [0, 16], size: [20, 3, 3], label: "어깨", color: "#22c55e" },
      ],
      64,
      64
    );
  }

  if (/\/shulker\/shulker/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [16, 12, 16], label: "뚜껑", color: "#a78bfa" },
        { uv: [0, 28], size: [16, 8, 16], label: "바닥", color: "#22c55e" },
        { uv: [0, 52], size: [6, 6, 6], label: "머리", color: "#38bdf8" },
      ],
      64,
      64
    );
  }

  if (/\/axolotl\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 1], size: [8, 5, 5], label: "머리", color: "#38bdf8" },
        { uv: [0, 11], size: [8, 11, 4], label: "몸통", color: "#22c55e" },
        { uv: [2, 19], size: [1, 12, 5], label: "꼬리", color: "#facc15" },
      ],
      64,
      64
    );
  }

  if (/\/allay\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [5, 5, 5], label: "머리", color: "#38bdf8" },
        { uv: [0, 10], size: [3, 6, 4], label: "몸통", color: "#22c55e" },
        { uv: [16, 14], size: [1, 5, 8], label: "날개", color: "#facc15" },
      ],
      32,
      32
    );
  }

  if (/\/warden\/warden\.png$/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 32], size: [16, 16, 10], label: "머리", color: "#38bdf8" },
        { uv: [0, 0], size: [18, 21, 11], label: "상체", color: "#22c55e" },
        { uv: [44, 50], size: [8, 28, 8], label: "왼팔", color: "#facc15" },
        { uv: [0, 58], size: [8, 28, 8], label: "오른팔", color: "#facc15" },
        { uv: [76, 48], size: [6, 13, 6], label: "다리", color: "#fb923c" },
      ],
      128,
      128
    );
  }

  if (/\/bed\//.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [16, 16, 6], label: "머리쪽", color: "#38bdf8" },
        { uv: [0, 22], size: [16, 16, 6], label: "발쪽", color: "#22c55e" },
      ],
      64,
      64
    );
  }

  if (/\/(villager|zombie_villager|wandering_trader|witch|illager)\/(?!.*profession_level)/.test(lower) || /\/(wandering_trader|witch)\.png$/.test(lower)) {
    return mapBoxesToNormalized(
      [
        { uv: [0, 0], size: [8, 10, 8], label: "머리", color: "#38bdf8" },
        { uv: [0, 38], size: [8, 18, 6], label: "몸통", color: "#22c55e" },
        { uv: [44, 22], size: [4, 8, 4], label: "팔", color: "#facc15" },
        { uv: [0, 22], size: [4, 12, 4], label: "다리", color: "#fb923c" },
      ],
      64,
      64
    );
  }

  return [];
}

/**
 * 원본 시트의 형태를 1px 벡터 외곽선 SVG 경로(outlinePath)와 반투명 투영 마스크로 생성합니다.
 */
export function buildOriginalSheetContourGuide(
  origImg: HTMLImageElement
): SheetContourGuide | null {
  const rawW = origImg.naturalWidth || 16;
  const rawH = origImg.naturalHeight || 16;
  if (rawW <= 0 || rawH <= 0) return null;

  // 픽셀 경계 탐지 성능을 위해 최대 256px로 샘플링(원본 16~256px는 1:1 유지)
  const scale = Math.max(rawW, rawH) > 256 ? 256 / Math.max(rawW, rawH) : 1;
  const w = Math.max(1, Math.round(rawW * scale));
  const h = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(origImg, 0, 0, w, h);

  const src = ctx.getImageData(0, 0, w, h);
  const srcData = src.data;
  const out = ctx.createImageData(w, h);
  const outData = out.data;

  const isOpaque = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return srcData[(y * w + x) * 4 + 3] > 20;
  };

  let hasTransparentPixel = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const alpha = srcData[idx + 3];

      if (alpha <= 20) {
        hasTransparentPixel = true;
        // 원본에서 비어있는 투명 영역만 아주 옅게 마스킹
        outData[idx] = 10;
        outData[idx + 1] = 14;
        outData[idx + 2] = 20;
        outData[idx + 3] = 48;
      } else {
        // 내부 디테일이 옅게 비치도록 반투명 투영 (두꺼운 외곽 픽셀 칠하기는 제거)
        outData[idx] = srcData[idx];
        outData[idx + 1] = srcData[idx + 1];
        outData[idx + 2] = srcData[idx + 2];
        outData[idx + 3] = Math.min(55, Math.round(alpha * 0.22));
      }
    }
  }

  // 경계 선분을 병합하여 줌과 무관하게 항상 1px 두께를 유지하는 SVG Path 생성
  const pathParts: string[] = [];

  for (let y = 0; y <= h; y++) {
    let runTopStart = -1;
    let runBotStart = -1;
    for (let x = 0; x < w; x++) {
      const topNeed = y < h && isOpaque(x, y) && !isOpaque(x, y - 1);
      if (topNeed && runTopStart < 0) runTopStart = x;
      if ((!topNeed || x === w - 1) && runTopStart >= 0) {
        const end = topNeed ? x + 1 : x;
        pathParts.push(`M${runTopStart} ${y}H${end}`);
        runTopStart = -1;
      }

      const botNeed = y > 0 && isOpaque(x, y - 1) && !isOpaque(x, y);
      if (botNeed && runBotStart < 0) runBotStart = x;
      if ((!botNeed || x === w - 1) && runBotStart >= 0) {
        const end = botNeed ? x + 1 : x;
        pathParts.push(`M${runBotStart} ${y}H${end}`);
        runBotStart = -1;
      }
    }
  }

  for (let x = 0; x <= w; x++) {
    let runLeftStart = -1;
    let runRightStart = -1;
    for (let y = 0; y < h; y++) {
      const leftNeed = x < w && isOpaque(x, y) && !isOpaque(x - 1, y);
      if (leftNeed && runLeftStart < 0) runLeftStart = y;
      if ((!leftNeed || y === h - 1) && runLeftStart >= 0) {
        const end = leftNeed ? y + 1 : y;
        pathParts.push(`M${x} ${runLeftStart}V${end}`);
        runLeftStart = -1;
      }

      const rightNeed = x > 0 && isOpaque(x - 1, y) && !isOpaque(x, y);
      if (rightNeed && runRightStart < 0) runRightStart = y;
      if ((!rightNeed || y === h - 1) && runRightStart >= 0) {
        const end = rightNeed ? y + 1 : y;
        pathParts.push(`M${x} ${runRightStart}V${end}`);
        runRightStart = -1;
      }
    }
  }

  let maskUrl: string | null = null;
  if (hasTransparentPixel) {
    ctx.putImageData(out, 0, 0);
    maskUrl = canvas.toDataURL("image/png");
  }

  return {
    width: w,
    height: h,
    outlinePath: pathParts.join(""),
    maskUrl,
  };
}

/**
 * 원본 시트의 형태(실루엣 외곽선 + 반투명 원본 투영 + 미사용 투명 영역 구분)를 가이드 PNG로 생성
 */
export function buildOriginalSheetContourDataUrl(
  origImg: HTMLImageElement
): string | null {
  const rawW = origImg.naturalWidth || 16;
  const rawH = origImg.naturalHeight || 16;
  if (rawW <= 0 || rawH <= 0) return null;

  // 픽셀 경계 탐지 성능을 위해 최대 256px로 샘플링(원본 16~256px는 1:1 유지)
  const scale = Math.max(rawW, rawH) > 256 ? 256 / Math.max(rawW, rawH) : 1;
  const w = Math.max(1, Math.round(rawW * scale));
  const h = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(origImg, 0, 0, w, h);

  const src = ctx.getImageData(0, 0, w, h);
  const srcData = src.data;
  const out = ctx.createImageData(w, h);
  const outData = out.data;

  const isOpaque = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return srcData[(y * w + x) * 4 + 3] > 20;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const alpha = srcData[idx + 3];

      if (alpha <= 20) {
        // 원본에서 비어있는 투명 영역은 살짝 어둡게 마스킹해 활성 영역과 구분
        outData[idx] = 10;
        outData[idx + 1] = 14;
        outData[idx + 2] = 20;
        outData[idx + 3] = 70;
        continue;
      }

      const isEdge =
        !isOpaque(x - 1, y) ||
        !isOpaque(x + 1, y) ||
        !isOpaque(x, y - 1) ||
        !isOpaque(x, y + 1);

      if (isEdge) {
        // 원본 시트 형태의 외곽 경계선을 밝은 시안색으로 강조
        outData[idx] = 56;
        outData[idx + 1] = 189;
        outData[idx + 2] = 248;
        outData[idx + 3] = 235;
      } else {
        // 내부는 원본 디테일(눈, 옷깃, 검날 등)이 비쳐 보이도록 반투명 투영
        outData[idx] = srcData[idx];
        outData[idx + 1] = srcData[idx + 1];
        outData[idx + 2] = srcData[idx + 2];
        outData[idx + 3] = Math.min(90, Math.round(alpha * 0.32));
      }
    }
  }

  ctx.putImageData(out, 0, 0);
  return canvas.toDataURL("image/png");
}

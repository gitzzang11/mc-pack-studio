import type JSZip from "jszip";
import type { ResolvedModelQuad } from "@/lib/block-model-resolver";
import { loadImageFromBlob } from "@/lib/pixel-utils";

export type WearableSlot =
  | "helmet"
  | "chestplate"
  | "leggings"
  | "boots"
  | "elytra"
  | "layer1"
  | "layer2";

export interface WearableInfo {
  slot: WearableSlot;
  equipmentTexturePath: string;
  materialLabel: string;
}

export interface ResolvedEntityModel {
  modelLabel: string;
  quads: ResolvedModelQuad[];
  textures: Map<string, HTMLImageElement>;
}

interface BoxParams {
  /** Minecraft ModelPart box origin [x, y, z] in pixels (+Y down) */
  origin: [number, number, number];
  /** Box dimensions [dx, dy, dz] in pixels */
  size: [number, number, number];
  /** Box UV origin [u, v] in texture pixels */
  uv: [number, number];
  /** Inflate radius in pixels (default 0) */
  inflate?: number;
  /** Optional pivot & Euler rotation in degrees */
  pivot?: [number, number, number];
  rotate?: [number, number, number];
  /** Mirror UV horizontally */
  mirror?: boolean;
  texturePath: string;
  texW: number;
  texH: number;
}

const FACE_SHADES = {
  up: 1.0,
  front: 0.9,
  back: 0.82,
  left: 0.76,
  right: 0.76,
  down: 0.58,
};

function rotatePointEuler(
  p: [number, number, number],
  pivot: [number, number, number],
  rotDeg: [number, number, number]
): [number, number, number] {
  let x = p[0] - pivot[0];
  let y = p[1] - pivot[1];
  let z = p[2] - pivot[2];

  const [rx, ry, rz] = rotDeg.map((d) => (d * Math.PI) / 180);

  if (rx !== 0) {
    const c = Math.cos(rx);
    const s = Math.sin(rx);
    const ny = y * c - z * s;
    const nz = y * s + z * c;
    y = ny;
    z = nz;
  }
  if (ry !== 0) {
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const nx = x * c + z * s;
    const nz = -x * s + z * c;
    x = nx;
    z = nz;
  }
  if (rz !== 0) {
    const c = Math.cos(rz);
    const s = Math.sin(rz);
    const nx = x * c - y * s;
    const ny = x * s + y * c;
    x = nx;
    y = ny;
  }

  return [x + pivot[0], y + pivot[1], z + pivot[2]];
}

function addMinecraftBox(
  quads: ResolvedModelQuad[],
  box: BoxParams,
  yCenterMc: number,
  worldScale: number
) {
  const inf = box.inflate ?? 0;
  const [ox, oy, oz] = box.origin;
  const [dx, dy, dz] = box.size;
  const [u, v] = box.uv;
  // 엔티티 모델 UV는 64x32/64x64/128x128 기준 좌표계이므로 고해상도(2x, 4x, 8x 등)에서도 정규화 비율이 그대로 유지됨
  const { texW, texH, texturePath } = box;

  const x0 = ox - inf;
  const x1 = ox + dx + inf;
  const y0 = oy - inf;
  const y1 = oy + dy + inf;
  const z0 = oz - inf;
  const z1 = oz + dz + inf;

  const toWorld = (pt: [number, number, number]): [number, number, number] => {
    const rotated =
      box.pivot && box.rotate
        ? rotatePointEuler(pt, box.pivot, box.rotate)
        : pt;
    return [
      rotated[0] / worldScale,
      (yCenterMc - rotated[1]) / worldScale,
      rotated[2] / worldScale,
    ];
  };

  const uvRect = (
    px: number,
    py: number,
    pw: number,
    ph: number,
    flipX = false
  ): [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ] => {
    // 약간 안쪽으로 인셋(0.05px)하여 인접 UV 타일 번짐 방지
    const eps = 0.05;
    const u1 = (px + eps) / texW;
    const v1 = (py + eps) / texH;
    const u2 = (px + pw - eps) / texW;
    const v2 = (py + ph - eps) / texH;
    const left = flipX ? u2 : u1;
    const right = flipX ? u1 : u2;
    return [
      [left, v1],
      [left, v2],
      [right, v2],
      [right, v1],
    ];
  };

  const mirror = Boolean(box.mirror);

  // Front (+Z in WebGL, facing viewer)
  quads.push({
    corners: [
      toWorld([x0, y0, z1]),
      toWorld([x0, y1, z1]),
      toWorld([x1, y1, z1]),
      toWorld([x1, y0, z1]),
    ],
    uvs: uvRect(u + dz, v + dz, dx, dy, mirror),
    texturePath,
    shade: FACE_SHADES.front,
    tint: null,
  });

  // Back (-Z)
  quads.push({
    corners: [
      toWorld([x1, y0, z0]),
      toWorld([x1, y1, z0]),
      toWorld([x0, y1, z0]),
      toWorld([x0, y0, z0]),
    ],
    uvs: uvRect(u + dz + dx + dz, v + dz, dx, dy, mirror),
    texturePath,
    shade: FACE_SHADES.back,
    tint: null,
  });

  // Viewer Left / Mob Right (-X)
  quads.push({
    corners: [
      toWorld([x0, y0, z0]),
      toWorld([x0, y1, z0]),
      toWorld([x0, y1, z1]),
      toWorld([x0, y0, z1]),
    ],
    uvs: uvRect(
      mirror ? u + dz + dx : u,
      v + dz,
      dz,
      dy,
      mirror
    ),
    texturePath,
    shade: FACE_SHADES.left,
    tint: null,
  });

  // Viewer Right / Mob Left (+X)
  quads.push({
    corners: [
      toWorld([x1, y0, z1]),
      toWorld([x1, y1, z1]),
      toWorld([x1, y1, z0]),
      toWorld([x1, y0, z0]),
    ],
    uvs: uvRect(
      mirror ? u : u + dz + dx,
      v + dz,
      dz,
      dy,
      mirror
    ),
    texturePath,
    shade: FACE_SHADES.right,
    tint: null,
  });

  // Top (+Y in WebGL = y0 in MC)
  quads.push({
    corners: [
      toWorld([x0, y0, z0]),
      toWorld([x0, y0, z1]),
      toWorld([x1, y0, z1]),
      toWorld([x1, y0, z0]),
    ],
    uvs: uvRect(u + dz, v, dx, dz, mirror),
    texturePath,
    shade: FACE_SHADES.up,
    tint: null,
  });

  // Bottom (-Y in WebGL = y1 in MC)
  quads.push({
    corners: [
      toWorld([x0, y1, z1]),
      toWorld([x0, y1, z0]),
      toWorld([x1, y1, z0]),
      toWorld([x1, y1, z1]),
    ],
    uvs: uvRect(u + dz + dx, v, dx, dz, mirror),
    texturePath,
    shade: FACE_SHADES.down,
    tint: null,
  });
}

function findFirstExisting(
  zip: JSZip | null,
  modified: Map<string, Blob>,
  candidates: string[]
): string | null {
  for (const path of candidates) {
    if (modified.has(path) || zip?.file(path)) {
      return path;
    }
  }
  return null;
}

/**
 * 선택한 텍스처가 착용 가능한 아이템/방어구 레이어인지 판별하고 연결된 착용 텍스처 경로를 반환합니다.
 */
export function resolveWearableEquipmentInfo(
  selectedPath: string | null,
  zip: JSZip | null,
  modified: Map<string, Blob>
): WearableInfo | null {
  if (!selectedPath) return null;

  // 1) 직접 착용 레이어 텍스처 (1.21.2+ equipment/* 또는 구버전 models/armor/*)
  if (/\/equipment\/humanoid\/([^/]+)\.png$/i.test(selectedPath)) {
    const mat = selectedPath.match(/\/equipment\/humanoid\/([^/]+)\.png$/i)![1];
    return {
      slot: "layer1",
      equipmentTexturePath: selectedPath,
      materialLabel: `${mat} 방어구`,
    };
  }
  if (/\/equipment\/humanoid_leggings\/([^/]+)\.png$/i.test(selectedPath)) {
    const mat = selectedPath.match(
      /\/equipment\/humanoid_leggings\/([^/]+)\.png$/i
    )![1];
    return {
      slot: "layer2",
      equipmentTexturePath: selectedPath,
      materialLabel: `${mat} 레깅스`,
    };
  }
  if (/\/equipment\/wings\/elytra\.png$/i.test(selectedPath)) {
    return {
      slot: "elytra",
      equipmentTexturePath: selectedPath,
      materialLabel: "겉날개",
    };
  }
  if (/\/models\/armor\/([^/]+)_layer_1\.png$/i.test(selectedPath)) {
    const mat = selectedPath.match(/\/models\/armor\/([^/]+)_layer_1\.png$/i)![1];
    return {
      slot: "layer1",
      equipmentTexturePath: selectedPath,
      materialLabel: `${mat} 방어구`,
    };
  }
  if (/\/models\/armor\/([^/]+)_layer_2\.png$/i.test(selectedPath)) {
    const mat = selectedPath.match(/\/models\/armor\/([^/]+)_layer_2\.png$/i)![1];
    return {
      slot: "layer2",
      equipmentTexturePath: selectedPath,
      materialLabel: `${mat} 레깅스`,
    };
  }

  // 2) 인벤토리 아이템 아이콘 (item/*)
  if (/\/item\/(broken_)?elytra\.png$/i.test(selectedPath)) {
    const eqPath = findFirstExisting(zip, modified, [
      "assets/minecraft/textures/entity/equipment/wings/elytra.png",
    ]);
    if (!eqPath) return null;
    return {
      slot: "elytra",
      equipmentTexturePath: eqPath,
      materialLabel: "겉날개",
    };
  }

  if (/\/item\/turtle_helmet\.png$/i.test(selectedPath)) {
    const eqPath = findFirstExisting(zip, modified, [
      "assets/minecraft/textures/entity/equipment/humanoid/turtle_scute.png",
      "assets/minecraft/textures/models/armor/turtle_layer_1.png",
    ]);
    if (!eqPath) return null;
    return {
      slot: "helmet",
      equipmentTexturePath: eqPath,
      materialLabel: "거북 등딱지",
    };
  }

  const armorMatch = selectedPath.match(
    /\/item\/(leather|chainmail|iron|golden|diamond|netherite)_(helmet|chestplate|leggings|boots)\.png$/i
  );
  if (!armorMatch) return null;

  const rawMat = armorMatch[1].toLowerCase();
  const piece = armorMatch[2].toLowerCase() as
    | "helmet"
    | "chestplate"
    | "leggings"
    | "boots";
  const eqMat = rawMat === "golden" ? "gold" : rawMat;

  if (piece === "leggings") {
    const eqPath = findFirstExisting(zip, modified, [
      `assets/minecraft/textures/entity/equipment/humanoid_leggings/${eqMat}.png`,
      `assets/minecraft/textures/models/armor/${rawMat}_layer_2.png`,
      `assets/minecraft/textures/models/armor/${eqMat}_layer_2.png`,
    ]);
    if (!eqPath) return null;
    return {
      slot: "leggings",
      equipmentTexturePath: eqPath,
      materialLabel: `${eqMat} 레깅스`,
    };
  }

  const eqPath = findFirstExisting(zip, modified, [
    `assets/minecraft/textures/entity/equipment/humanoid/${eqMat}.png`,
    `assets/minecraft/textures/models/armor/${rawMat}_layer_1.png`,
    `assets/minecraft/textures/models/armor/${eqMat}_layer_1.png`,
  ]);
  if (!eqPath) return null;
  return {
    slot: piece,
    equipmentTexturePath: eqPath,
    materialLabel: `${eqMat} ${piece}`,
  };
}

function addHumanoidGeometry(
  quads: ResolvedModelQuad[],
  texPath: string,
  texW: number,
  texH: number,
  isLegacy64x32 = false
) {
  const yMid = 8;
  const scale = 30;

  // Head + Hat
  addMinecraftBox(
    quads,
    { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0], texturePath: texPath, texW, texH },
    yMid,
    scale
  );
  if (texH >= 64) {
    addMinecraftBox(
      quads,
      { origin: [-4, -8, -4], size: [8, 8, 8], uv: [32, 0], inflate: 0.45, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
  }

  // Body
  addMinecraftBox(
    quads,
    { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], texturePath: texPath, texW, texH },
    yMid,
    scale
  );

  // Right Arm & Left Arm
  addMinecraftBox(
    quads,
    { origin: [-8, 0, -2], size: [4, 12, 4], uv: [40, 16], texturePath: texPath, texW, texH },
    yMid,
    scale
  );
  addMinecraftBox(
    quads,
    {
      origin: [4, 0, -2],
      size: [4, 12, 4],
      uv: isLegacy64x32 || texH < 64 ? [40, 16] : [32, 48],
      mirror: isLegacy64x32 || texH < 64,
      texturePath: texPath,
      texW,
      texH,
    },
    yMid,
    scale
  );

  // Right Leg & Left Leg
  addMinecraftBox(
    quads,
    { origin: [-4, 12, -2], size: [4, 12, 4], uv: [0, 16], texturePath: texPath, texW, texH },
    yMid,
    scale
  );
  addMinecraftBox(
    quads,
    {
      origin: [0, 12, -2],
      size: [4, 12, 4],
      uv: isLegacy64x32 || texH < 64 ? [0, 16] : [16, 48],
      mirror: isLegacy64x32 || texH < 64,
      texturePath: texPath,
      texW,
      texH,
    },
    yMid,
    scale
  );
}

function addArmorPieceGeometry(
  quads: ResolvedModelQuad[],
  slot: WearableSlot,
  eqPath: string,
  eqW: number,
  eqH: number
) {
  const yMid = 8;
  const scale = 30;

  if (slot === "helmet" || slot === "layer1") {
    addMinecraftBox(
      quads,
      { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0], inflate: 0.75, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
  }

  if (slot === "chestplate" || slot === "layer1") {
    addMinecraftBox(
      quads,
      { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], inflate: 0.75, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [-8, 0, -2], size: [4, 12, 4], uv: [40, 16], inflate: 0.75, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [4, 0, -2], size: [4, 12, 4], uv: [40, 16], mirror: true, inflate: 0.75, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
  }

  if (slot === "leggings" || slot === "layer2") {
    addMinecraftBox(
      quads,
      { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], inflate: 0.45, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [-4, 12, -2], size: [4, 12, 4], uv: [0, 16], inflate: 0.45, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [0, 12, -2], size: [4, 12, 4], uv: [0, 16], mirror: true, inflate: 0.45, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
  }

  if (slot === "boots" || slot === "layer1") {
    // 부츠는 다리 전체 박스(inflate 0.65)로 렌더링하되 투명 픽셀 컷아웃(alpha < 0.1)으로 발목/신발만 남음
    addMinecraftBox(
      quads,
      { origin: [-4, 12, -2], size: [4, 12, 4], uv: [0, 16], inflate: 0.65, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [0, 12, -2], size: [4, 12, 4], uv: [0, 16], mirror: true, inflate: 0.65, texturePath: eqPath, texW: eqW, texH: eqH },
      yMid,
      scale
    );
  }

  if (slot === "elytra") {
    addMinecraftBox(
      quads,
      {
        origin: [-10, 0, -4],
        size: [10, 20, 2],
        uv: [22, 0],
        pivot: [0, 0, -2],
        rotate: [14, 0, -14],
        texturePath: eqPath,
        texW: eqW,
        texH: eqH,
      },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      {
        origin: [0, 0, -4],
        size: [10, 20, 2],
        uv: [22, 0],
        mirror: true,
        pivot: [0, 0, -2],
        rotate: [14, 0, 14],
        texturePath: eqPath,
        texW: eqW,
        texH: eqH,
      },
      yMid,
      scale
    );
  }
}

async function loadTextureImage(
  path: string,
  selectedPath: string,
  livePreviewUrl: string,
  zip: JSZip | null,
  modified: Map<string, Blob>
): Promise<HTMLImageElement | null> {
  if (path === selectedPath) {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("실시간 미리보기 이미지 로드 실패"));
      img.src = livePreviewUrl;
    });
    return img;
  }

  const blob =
    modified.get(path) ?? (zip ? await zip.file(path)?.async("blob") : undefined);
  if (!blob) return null;
  return loadImageFromBlob(blob);
}

/**
 * 스티브 마네킹에 착용 아이템(방어구/겉날개)을 입힌 3D 착용샷 모델을 생성합니다.
 */
export async function buildEquippedWearableModel(
  wearable: WearableInfo,
  selectedPath: string,
  livePreviewUrl: string,
  zip: JSZip | null,
  modified: Map<string, Blob>
): Promise<ResolvedEntityModel> {
  const stevePath =
    findFirstExisting(zip, modified, [
      "assets/minecraft/textures/entity/player/wide/steve.png",
      "assets/minecraft/textures/entity/steve.png",
    ]) ?? "assets/minecraft/textures/entity/player/wide/steve.png";

  const [steveImg, eqImg] = await Promise.all([
    loadTextureImage(stevePath, selectedPath, livePreviewUrl, zip, modified),
    loadTextureImage(
      wearable.equipmentTexturePath,
      selectedPath,
      livePreviewUrl,
      zip,
      modified
    ),
  ]);

  const textures = new Map<string, HTMLImageElement>();
  const quads: ResolvedModelQuad[] = [];

  if (steveImg) {
    textures.set(stevePath, steveImg);
    addHumanoidGeometry(
      quads,
      stevePath,
      64,
      (steveImg.naturalHeight || 64) <= (steveImg.naturalWidth || 64) / 2 ? 32 : 64
    );
  }

  if (eqImg) {
    textures.set(wearable.equipmentTexturePath, eqImg);
    addArmorPieceGeometry(
      quads,
      wearable.slot,
      wearable.equipmentTexturePath,
      64,
      32
    );
  }

  return {
    modelLabel: `${wearable.materialLabel} 착용`,
    quads,
    textures,
  };
}

/**
 * 선택한 엔티티 텍스처 경로에 맞는 인게임 3D 엔티티 모델을 생성합니다.
 */
export async function buildEntityModel(
  selectedPath: string,
  livePreviewUrl: string,
  zip: JSZip | null,
  modified: Map<string, Blob>
): Promise<ResolvedEntityModel> {
  const img = await loadTextureImage(
    selectedPath,
    selectedPath,
    livePreviewUrl,
    zip,
    modified
  );
  if (!img) {
    throw new Error("엔티티 텍스처를 불러올 수 없습니다.");
  }

  const textures = new Map<string, HTMLImageElement>([[selectedPath, img]]);
  const quads: ResolvedModelQuad[] = [];
  const rawW = img.naturalWidth || 64;
  const rawH = img.naturalHeight || 64;
  const lower = selectedPath.toLowerCase();

  // 고해상도 리소스팩(128x64, 256x128, 256x256 등)에서도 기준 UV 좌표계(32x32 / 48x32 / 64x32 / 64x64 / 128x128)를 유지
  const texW = /\/iron_golem\/|\/warden\//.test(lower)
    ? 128
    : /\/fox\//.test(lower)
      ? 48
      : /\/allay\//.test(lower)
        ? 32
        : 64;
  const texH = /\/iron_golem\/|\/warden\//.test(lower)
    ? 128
    : /\/allay\//.test(lower)
      ? 32
      : rawH <= rawW / 2
        ? 32
        : 64;

  let modelLabel = "엔티티";

  if (/\/creeper\/creeper(_armor)?\.png$/.test(lower)) {
    modelLabel = "크리퍼";
    const yMid = 8;
    const scale = 28;
    addMinecraftBox(quads, { origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 4, -2], size: [8, 12, 4], uv: [16, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 16, 2], size: [4, 6, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 16, 2], size: [4, 6, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 16, -6], size: [4, 6, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 16, -6], size: [4, 6, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/enderman\/enderman/.test(lower)) {
    modelLabel = "엔더맨";
    const yMid = 10;
    const scale = 42;
    addMinecraftBox(quads, { origin: [-4, -14, -4], size: [8, 8, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, -6, -2], size: [8, 12, 4], uv: [32, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-6, -6, -1], size: [2, 30, 2], uv: [56, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, -6, -1], size: [2, 30, 2], uv: [56, 0], mirror: true, texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 6, -1], size: [2, 30, 2], uv: [56, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 6, -1], size: [2, 30, 2], uv: [56, 0], mirror: true, texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/pig\/pig/.test(lower)) {
    modelLabel = "돼지";
    const yMid = 14;
    const scale = 26;
    addMinecraftBox(quads, { origin: [-4, 8, 4], size: [8, 8, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 12, 12], size: [4, 3, 1], uv: [16, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(
      quads,
      { origin: [-5, 6, -4], size: [10, 16, 8], uv: [28, 8], pivot: [0, 14, 0], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH },
      yMid,
      scale
    );
    addMinecraftBox(quads, { origin: [-4.5, 18, 2], size: [4, 6, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0.5, 18, 2], size: [4, 6, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4.5, 18, -7], size: [4, 6, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0.5, 18, -7], size: [4, 6, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/cow\//.test(lower)) {
    modelLabel = "소";
    const yMid = 12;
    const scale = 30;
    addMinecraftBox(quads, { origin: [-4, 2, 6], size: [8, 8, 6], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 0, 8], size: [1, 3, 1], uv: [22, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, 0, 8], size: [1, 3, 1], uv: [22, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(
      quads,
      { origin: [-6, 1, -5], size: [12, 18, 10], uv: [18, 4], pivot: [0, 10, 0], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH },
      yMid,
      scale
    );
    addMinecraftBox(quads, { origin: [-5, 12, 4], size: [4, 12, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 12, 4], size: [4, 12, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 12, -8], size: [4, 12, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 12, -8], size: [4, 12, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/sheep\//.test(lower)) {
    modelLabel = "양";
    const yMid = 12;
    const scale = 28;
    addMinecraftBox(quads, { origin: [-3, 3, 5], size: [6, 6, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(
      quads,
      { origin: [-4, 2, -3], size: [8, 16, 6], uv: [28, 8], pivot: [0, 10, 0], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH },
      yMid,
      scale
    );
    addMinecraftBox(quads, { origin: [-4, 12, 3], size: [4, 12, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 12, 3], size: [4, 12, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 12, -7], size: [4, 12, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 12, -7], size: [4, 12, 4], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/chicken\.png$/.test(lower)) {
    modelLabel = "닭";
    const yMid = 15;
    const scale = 20;
    addMinecraftBox(quads, { origin: [-2, 8, 2], size: [4, 6, 3], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 10, 5], size: [4, 2, 2], uv: [14, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, 12, 4], size: [2, 2, 2], uv: [14, 4], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(
      quads,
      { origin: [-3, 12, -3], size: [6, 8, 6], uv: [0, 9], pivot: [0, 16, 0], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH },
      yMid,
      scale
    );
    addMinecraftBox(quads, { origin: [-4, 13, -3], size: [1, 4, 6], uv: [24, 13], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [3, 13, -3], size: [1, 4, 6], uv: [24, 13], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2.5, 19, -1], size: [3, 5, 3], uv: [26, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 19, -1], size: [3, 5, 3], uv: [26, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/spider\//.test(lower)) {
    modelLabel = "거미";
    const yMid = 15;
    const scale = 30;
    addMinecraftBox(quads, { origin: [-4, 11, 5], size: [8, 8, 8], uv: [32, 4], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 12, -1], size: [6, 6, 6], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 11, -13], size: [10, 8, 12], uv: [0, 12], texturePath: selectedPath, texW, texH }, yMid, scale);
    const legAngles = [-35, -12, 12, 35];
    for (let i = 0; i < legAngles.length; i++) {
      addMinecraftBox(
        quads,
        { origin: [-19, 14, -1], size: [16, 2, 2], uv: [18, 0], pivot: [-3, 15, 0], rotate: [0, legAngles[i], -22], texturePath: selectedPath, texW, texH },
        yMid,
        scale
      );
      addMinecraftBox(
        quads,
        { origin: [3, 14, -1], size: [16, 2, 2], uv: [18, 0], mirror: true, pivot: [3, 15, 0], rotate: [0, -legAngles[i], 22], texturePath: selectedPath, texW, texH },
        yMid,
        scale
      );
    }
  } else if (/\/slime\/(slime|magmacube)\.png$/.test(lower)) {
    modelLabel = lower.includes("magmacube") ? "마그마 큐브" : "슬라임";
    const yMid = 16;
    const scale = 14;
    addMinecraftBox(quads, { origin: [-3, 13, -3], size: [6, 6, 6], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 12, -4], size: [8, 8, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/ghast\/ghast/.test(lower)) {
    modelLabel = "가스트";
    const yMid = 10;
    const scale = 30;
    addMinecraftBox(quads, { origin: [-8, -2, -8], size: [16, 16, 16], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    const tentacleOffsets: [number, number][] = [
      [-5, -5], [0, -5], [5, -5],
      [-4, 0], [1, 0], [5, 1],
      [-5, 5], [0, 5], [4, 5],
    ];
    for (let i = 0; i < tentacleOffsets.length; i++) {
      const [tx, tz] = tentacleOffsets[i];
      const len = 8 + (i % 3) * 2;
      addMinecraftBox(quads, { origin: [tx - 1, 14, tz - 1], size: [2, len, 2], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    }
  } else if (/\/iron_golem\//.test(lower)) {
    modelLabel = "철 골렘";
    const yMid = 6;
    const scale = 42;
    addMinecraftBox(quads, { origin: [-4, -18, -5.5], size: [8, 10, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, -11, 2.5], size: [2, 4, 2], uv: [24, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-9, -8, -6], size: [18, 12, 11], uv: [0, 40], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4.5, 4, -3], size: [9, 5, 6], uv: [0, 70], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-13, -7.5, -3], size: [4, 30, 6], uv: [60, 21], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [9, -7.5, -3], size: [4, 30, 6], uv: [60, 58], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-7.5, 9, -2.5], size: [6, 16, 5], uv: [37, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1.5, 9, -2.5], size: [6, 16, 5], uv: [60, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/blaze\.png$/.test(lower)) {
    modelLabel = "블레이즈";
    const yMid = 8;
    const scale = 28;
    addMinecraftBox(quads, { origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const r = i < 4 ? 7 : 4.5;
      const ry = i < 4 ? 2 : 10;
      const rx = Math.round(Math.cos(angle) * r);
      const rz = Math.round(Math.sin(angle) * r);
      addMinecraftBox(quads, { origin: [rx - 1, ry, rz - 1], size: [2, 8, 2], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    }
  } else if (/\/chest\/(normal|ender|trapped|christmas)(_left|_right)?\.png$/.test(lower)) {
    modelLabel = "상자";
    const yMid = 7;
    const scale = 22;
    addMinecraftBox(quads, { origin: [-7, 5, -7], size: [14, 10, 14], uv: [0, 19], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-7, 0, -7], size: [14, 5, 14], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, 3, 7], size: [2, 4, 1], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/wolf\/(?!.*(collar|armor_crackiness))/.test(lower)) {
    modelLabel = "늑대";
    const yMid = 14;
    const scale = 24;
    addMinecraftBox(quads, { origin: [-3, 10.5, 4], size: [6, 6, 4], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 13.5, 8], size: [3, 3, 4], uv: [0, 10], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 8.5, 5], size: [2, 2, 1], uv: [16, 14], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 8.5, 5], size: [2, 2, 1], uv: [16, 14], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 7, 1], size: [8, 6, 7], uv: [21, 0], pivot: [0, 14, 2], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 9, -6], size: [6, 9, 6], uv: [18, 14], pivot: [0, 14, -2], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2.5, 16, 2], size: [2, 8, 2], uv: [0, 18], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0.5, 16, 2], size: [2, 8, 2], uv: [0, 18], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2.5, 16, -6], size: [2, 8, 2], uv: [0, 18], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0.5, 16, -6], size: [2, 8, 2], uv: [0, 18], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, 12, -9], size: [2, 8, 2], uv: [9, 18], pivot: [0, 12, -8], rotate: [-55, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/cat\/(?!.*collar)/.test(lower)) {
    modelLabel = "고양이";
    const yMid = 16;
    const scale = 24;
    addMinecraftBox(quads, { origin: [-2.5, 13, 5], size: [5, 4, 5], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 15, 10], size: [3, 2, 1], uv: [0, 24], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 12, 6], size: [1, 1, 2], uv: [0, 10], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 12, 6], size: [1, 1, 2], uv: [6, 10], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 11, -3], size: [4, 16, 6], uv: [20, 0], pivot: [0, 15, 0], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 14, 3], size: [2, 10, 2], uv: [40, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 14, 3], size: [2, 10, 2], uv: [40, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 18, -7], size: [2, 6, 2], uv: [8, 13], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 18, -7], size: [2, 6, 2], uv: [8, 13], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/fox\//.test(lower)) {
    modelLabel = "여우";
    const yMid = 16;
    const scale = 24;
    addMinecraftBox(quads, { origin: [-4, 12, 4], size: [8, 6, 6], uv: [1, 5], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 16, 10], size: [4, 2, 3], uv: [6, 18], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 10, 6], size: [2, 2, 1], uv: [8, 1], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [2, 10, 6], size: [2, 2, 1], uv: [15, 1], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 12, -4], size: [6, 11, 6], uv: [24, 15], pivot: [0, 15, 0], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 18, 2], size: [2, 6, 2], uv: [13, 24], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 18, 2], size: [2, 6, 2], uv: [4, 24], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 18, -5], size: [2, 6, 2], uv: [13, 24], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 18, -5], size: [2, 6, 2], uv: [4, 24], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 14, -12], size: [4, 9, 5], uv: [30, 0], pivot: [0, 16, -6], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/bee\/bee(?!_stinger)/.test(lower)) {
    modelLabel = "꿀벌";
    const yMid = 18;
    const scale = 22;
    addMinecraftBox(quads, { origin: [-3.5, 15, -5], size: [7, 7, 10], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2.5, 16, 5], size: [1, 2, 3], uv: [2, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1.5, 16, 5], size: [1, 2, 3], uv: [2, 3], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-10.5, 14.5, -2], size: [9, 0.5, 6], uv: [0, 18], pivot: [-1.5, 15, 0], rotate: [0, 0, -14], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1.5, 14.5, -2], size: [9, 0.5, 6], uv: [0, 18], mirror: true, pivot: [1.5, 15, 0], rotate: [0, 0, 14], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/squid\//.test(lower)) {
    modelLabel = lower.includes("glow") ? "발광 오징어" : "오징어";
    const yMid = 8;
    const scale = 40;
    addMinecraftBox(quads, { origin: [-6, -8, -6], size: [12, 16, 12], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const rx = Math.round(Math.cos(ang) * 4);
      const rz = Math.round(Math.sin(ang) * 4);
      addMinecraftBox(quads, { origin: [rx - 1, 8, rz - 1], size: [2, 16, 2], uv: [48, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    }
  } else if (/\/snow_golem\.png$/.test(lower)) {
    modelLabel = "눈 골렘";
    const yMid = 10;
    const scale = 38;
    addMinecraftBox(quads, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 0, -5], size: [10, 10, 10], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-6, 10, -6], size: [12, 12, 12], uv: [0, 36], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-15, 2, -1], size: [12, 2, 2], uv: [32, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [3, 2, -1], size: [12, 2, 2], uv: [32, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/wither\/wither/.test(lower)) {
    modelLabel = "위더";
    const yMid = 10;
    const scale = 34;
    addMinecraftBox(quads, { origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-12, -2, -3], size: [6, 6, 6], uv: [32, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [6, -2, -3], size: [6, 6, 6], uv: [32, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-10, 4, -1.5], size: [20, 3, 3], uv: [0, 16], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 7, -1.5], size: [3, 10, 3], uv: [0, 22], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 17, -1.5], size: [3, 6, 3], uv: [12, 22], pivot: [0, 17, 0], rotate: [-25, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/shulker\/shulker/.test(lower)) {
    modelLabel = "셜커";
    const yMid = 12;
    const scale = 28;
    addMinecraftBox(quads, { origin: [-8, 12, -8], size: [16, 8, 16], uv: [0, 28], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-8, 2, -8], size: [16, 12, 16], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 9, -3], size: [6, 6, 6], uv: [0, 52], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/axolotl\//.test(lower)) {
    modelLabel = "아홀로틀";
    const yMid = 18;
    const scale = 22;
    addMinecraftBox(quads, { origin: [-4, 14, 4], size: [8, 5, 5], uv: [0, 1], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 15, -5], size: [8, 11, 4], uv: [0, 11], pivot: [0, 17, 0], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-7, 13, 5], size: [3, 7, 0.5], uv: [3, 37], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, 13, 5], size: [3, 7, 0.5], uv: [3, 37], mirror: true, texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 15, -14], size: [1, 12, 5], uv: [2, 19], pivot: [0, 17, -8], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/allay\//.test(lower)) {
    modelLabel = "알레이";
    const yMid = 18;
    const scale = 18;
    addMinecraftBox(quads, { origin: [-2.5, 11, -2.5], size: [5, 5, 5], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 16, -1.5], size: [3, 6, 4], uv: [0, 10], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 15, -7], size: [1, 5, 8], uv: [16, 14], pivot: [-0.5, 16, -2], rotate: [0, -25, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 15, -7], size: [1, 5, 8], uv: [16, 14], pivot: [0.5, 16, -2], rotate: [0, 25, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/guardian(_elder)?\.png$/.test(lower)) {
    modelLabel = lower.includes("elder") ? "엘더 가디언" : "가디언";
    const yMid = 14;
    const scale = 32;
    addMinecraftBox(quads, { origin: [-6, 8, -6], size: [12, 12, 12], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 12, -14], size: [4, 4, 8], uv: [40, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 12.5, -21], size: [3, 3, 7], uv: [0, 54], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/warden\/warden\.png$/.test(lower)) {
    modelLabel = "워든";
    const yMid = 6;
    const scale = 56;
    addMinecraftBox(quads, { origin: [-8, -19, -5], size: [16, 16, 10], uv: [0, 32], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-18, -28, 0], size: [14, 16, 1], uv: [58, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, -28, 0], size: [14, 16, 1], uv: [58, 0], mirror: true, texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-9, -3, -5.5], size: [18, 21, 11], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-17, -2, -4], size: [8, 28, 8], uv: [44, 50], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [9, -2, -4], size: [8, 28, 8], uv: [0, 58], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-7, 18, -3], size: [6, 13, 6], uv: [76, 48], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 18, -3], size: [6, 13, 6], uv: [76, 76], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/bed\//.test(lower)) {
    modelLabel = "침대";
    const yMid = 12;
    const scale = 34;
    addMinecraftBox(quads, { origin: [-8, 8, -16], size: [16, 16, 6], uv: [0, 0], pivot: [0, 12, -8], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-8, 8, 0], size: [16, 16, 6], uv: [0, 22], pivot: [0, 12, 8], rotate: [90, 0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/shield_base/.test(lower)) {
    modelLabel = "방패";
    const yMid = 0;
    const scale = 26;
    addMinecraftBox(quads, { origin: [-6, -11, 0], size: [12, 22, 1], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, -3, -6], size: [2, 6, 6], uv: [26, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/(villager|zombie_villager|wandering_trader|witch|illager)\/(?!.*profession_level)/.test(lower) || /\/(wandering_trader|witch)\.png$/.test(lower)) {
    modelLabel = "주민형 몹";
    const yMid = 8;
    const scale = 32;
    addMinecraftBox(quads, { origin: [-4, -10, -4], size: [8, 10, 8], uv: [0, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, -3, 4], size: [2, 4, 2], uv: [24, 0], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 0, -3], size: [8, 18, 6], uv: [0, 38], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-8, 0, -2], size: [4, 8, 4], uv: [44, 22], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, 0, -2], size: [4, 8, 4], uv: [44, 22], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 12, -2], size: [4, 12, 4], uv: [0, 22], texturePath: selectedPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 12, -2], size: [4, 12, 4], uv: [0, 22], texturePath: selectedPath, texW, texH }, yMid, scale);
  } else if (/\/(player|zombie|skeleton|piglin|armorstand)\//.test(lower)) {
    modelLabel = "휴머노이드";
    addHumanoidGeometry(quads, selectedPath, texW, texH, texH <= 32);
  } else {
    // 그 외 모든 엔티티/시트 텍스처: 원본 비율에 맞춘 양면 3D 시트 카드로 UV 누락 없이 렌더링
    modelLabel = "엔티티 시트";
    const maxEdge = Math.max(rawW, rawH);
    const halfW = (rawW / maxEdge) * 0.72;
    const halfH = (rawH / maxEdge) * 0.72;
    const depth = 0.03;

    // Front (+Z)
    quads.push({
      corners: [
        [-halfW, halfH, depth],
        [-halfW, -halfH, depth],
        [halfW, -halfH, depth],
        [halfW, halfH, depth],
      ],
      uvs: [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      texturePath: selectedPath,
      shade: FACE_SHADES.front,
      tint: null,
    });

    // Back (-Z)
    quads.push({
      corners: [
        [halfW, halfH, -depth],
        [halfW, -halfH, -depth],
        [-halfW, -halfH, -depth],
        [-halfW, halfH, -depth],
      ],
      uvs: [
        [0, 0],
        [0, 1],
        [1, 1],
        [1, 0],
      ],
      texturePath: selectedPath,
      shade: FACE_SHADES.back,
      tint: null,
    });
  }

  return { modelLabel, quads, textures };
}

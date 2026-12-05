import type JSZip from "jszip";
import type { ResolvedModelQuad } from "@/lib/block-model-resolver";
import {
  addMinecraftBox,
  FACE_SHADES,
  findFirstExisting,
} from "@/lib/entity-box";
import { buildExtraEntityGeometry } from "@/lib/entity-models-extra";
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
  options?: {
    isLegacy64x32?: boolean;
    isSlim?: boolean;
    isPiglin?: boolean;
    globalInflate?: number;
  }
) {
  const yMid = 8;
  const scale = 30;
  const legacy = options?.isLegacy64x32 || texH < 64;
  const armW = options?.isSlim ? 3 : 4;
  const rightArmOriginX = options?.isSlim ? -7 : -8;
  const gInf = options?.globalInflate ?? 0;

  // Head + Hat (2nd layer)
  addMinecraftBox(
    quads,
    { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0], inflate: gInf, texturePath: texPath, texW, texH },
    yMid,
    scale
  );
  if (texH >= 64) {
    addMinecraftBox(
      quads,
      { origin: [-4, -8, -4], size: [8, 8, 8], uv: [32, 0], inflate: 0.45 + gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
  }

  // Piglin snout & floppy ears
  if (options?.isPiglin) {
    addMinecraftBox(
      quads,
      { origin: [-2, -4, 4], size: [4, 4, 1], uv: [31, 1], inflate: gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [-5.5, -6, -2], size: [1, 5, 4], uv: [39, 6], pivot: [-4.5, -6, 0], rotate: [0, 0, 26], inflate: gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [4.5, -6, -2], size: [1, 5, 4], uv: [51, 6], pivot: [4.5, -6, 0], rotate: [0, 0, -26], inflate: gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
  }

  // Body + Jacket
  addMinecraftBox(
    quads,
    { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], inflate: gInf, texturePath: texPath, texW, texH },
    yMid,
    scale
  );
  if (texH >= 64) {
    addMinecraftBox(
      quads,
      { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 32], inflate: 0.25 + gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
  }

  // Right Arm & Left Arm (+ Sleeves)
  addMinecraftBox(
    quads,
    { origin: [rightArmOriginX, 0, -2], size: [armW, 12, 4], uv: [40, 16], inflate: gInf, texturePath: texPath, texW, texH },
    yMid,
    scale
  );
  addMinecraftBox(
    quads,
    {
      origin: [4, 0, -2],
      size: [armW, 12, 4],
      uv: legacy ? [40, 16] : [32, 48],
      mirror: legacy,
      inflate: gInf,
      texturePath: texPath,
      texW,
      texH,
    },
    yMid,
    scale
  );
  if (texH >= 64) {
    addMinecraftBox(
      quads,
      { origin: [rightArmOriginX, 0, -2], size: [armW, 12, 4], uv: [40, 32], inflate: 0.25 + gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [4, 0, -2], size: [armW, 12, 4], uv: [48, 48], inflate: 0.25 + gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
  }

  // Right Leg & Left Leg (+ Pants)
  addMinecraftBox(
    quads,
    { origin: [-4, 12, -2], size: [4, 12, 4], uv: [0, 16], inflate: gInf, texturePath: texPath, texW, texH },
    yMid,
    scale
  );
  addMinecraftBox(
    quads,
    {
      origin: [0, 12, -2],
      size: [4, 12, 4],
      uv: legacy ? [0, 16] : [16, 48],
      mirror: legacy,
      inflate: gInf,
      texturePath: texPath,
      texW,
      texH,
    },
    yMid,
    scale
  );
  if (texH >= 64) {
    addMinecraftBox(
      quads,
      { origin: [-4, 12, -2], size: [4, 12, 4], uv: [0, 32], inflate: 0.25 + gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
    addMinecraftBox(
      quads,
      { origin: [0, 12, -2], size: [4, 12, 4], uv: [0, 48], inflate: 0.25 + gInf, texturePath: texPath, texW, texH },
      yMid,
      scale
    );
  }
}

function addSkeletonGeometry(
  quads: ResolvedModelQuad[],
  texPath: string,
  texW: number,
  texH: number,
  inflate = 0
) {
  const yMid = 8;
  const scale = 30;
  // Head (+ Overlay Hat when 64x64)
  addMinecraftBox(quads, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  if (texH >= 64) {
    addMinecraftBox(quads, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [32, 0], inflate: 0.4 + inflate, texturePath: texPath, texW, texH }, yMid, scale);
  }
  // Ribcage Body
  addMinecraftBox(quads, { origin: [-4, 0, -2], size: [8, 12, 4], uv: [16, 16], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  // Thin 2x12x2 Bone Arms & Legs
  addMinecraftBox(quads, { origin: [-6, 0, -1], size: [2, 12, 2], uv: [40, 16], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [4, 0, -1], size: [2, 12, 2], uv: [40, 16], mirror: true, inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [-3, 12, -1], size: [2, 12, 2], uv: [0, 16], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [1, 12, -1], size: [2, 12, 2], uv: [0, 16], mirror: true, inflate, texturePath: texPath, texW, texH }, yMid, scale);
}

function addVillagerGeometry(
  quads: ResolvedModelQuad[],
  texPath: string,
  texW: number,
  texH: number,
  isWitch: boolean,
  inflate = 0
) {
  const yMid = isWitch ? 5 : 8;
  const scale = isWitch ? 34 : 32;

  addMinecraftBox(quads, { origin: [-4, -10, -4], size: [8, 10, 8], uv: [0, 0], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [-1, -3, 4], size: [2, 4, 2], uv: [24, 0], inflate, texturePath: texPath, texW, texH }, yMid, scale);

  if (isWitch) {
    addMinecraftBox(quads, { origin: [0, -2, 6], size: [1, 1, 1], uv: [0, 0], inflate, texturePath: texPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, -12, -5], size: [10, 2, 10], uv: [0, 64], inflate, texturePath: texPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3.5, -16, -3.5], size: [7, 4, 7], uv: [0, 76], pivot: [0, -12, 0], rotate: [-3, 0, -2], inflate, texturePath: texPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, -20, -2], size: [4, 4, 4], uv: [0, 87], pivot: [0, -16, 0], rotate: [-6, 0, -4], inflate, texturePath: texPath, texW, texH }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, -22, -1], size: [1, 2, 1], uv: [0, 95], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  }

  addMinecraftBox(quads, { origin: [-4, 0, -3], size: [8, 12, 6], uv: [16, 20], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [-4, 0, -3], size: [8, 18, 6], uv: [0, 38], inflate: 0.35 + inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [-8, 0, -2], size: [4, 8, 4], uv: [44, 22], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [4, 0, -2], size: [4, 8, 4], uv: [44, 22], mirror: true, inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [-4, 12, -2], size: [4, 12, 4], uv: [0, 22], inflate, texturePath: texPath, texW, texH }, yMid, scale);
  addMinecraftBox(quads, { origin: [0, 12, -2], size: [4, 12, 4], uv: [0, 22], mirror: true, inflate, texturePath: texPath, texW, texH }, yMid, scale);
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
 * 눈/안장/털/금/직업 등 오버레이 전용 텍스처일 때 아래에 깔 베이스 텍스처 후보를 찾습니다.
 */
function resolveOverlayBasePath(
  selectedPath: string,
  zip: JSZip | null,
  modified: Map<string, Blob>
): string | null {
  const lower = selectedPath.toLowerCase();
  const find = (candidates: string[]) => findFirstExisting(zip, modified, candidates);

  if (/\/enderman\/enderman_eyes\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/enderman/enderman.png"]);
  }
  if (/\/spider_eyes\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/spider/spider.png"]);
  }
  if (/\/breeze\/breeze_eyes\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/breeze/breeze.png"]);
  }
  if (/\/creaking\/creaking_eyes\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/creaking/creaking.png"]);
  }
  if (/\/phantom_eyes\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/phantom.png"]);
  }
  if (/\/enderdragon\/dragon_eyes\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/enderdragon/dragon.png"]);
  }
  if (/\/warden\/warden_(bioluminescent_layer|heart|pulsating_spots_[12])\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/warden/warden.png"]);
  }
  if (/\/zombie\/drowned_outer_layer\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/zombie/drowned.png"]);
  }
  if (/\/skeleton\/stray_overlay\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/skeleton/stray.png"]);
  }
  if (/\/skeleton\/bogged_overlay\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/skeleton/bogged.png"]);
  }
  if (/\/pig\/pig_saddle\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/pig/pig.png"]);
  }
  if (/\/sheep\/sheep_fur\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/sheep/sheep.png"]);
  }
  if (/\/strider\/strider_saddle\.png$/.test(lower)) {
    return find(["assets/minecraft/textures/entity/strider/strider.png"]);
  }
  if (/\/iron_golem\/iron_golem_crackiness_/.test(lower)) {
    return find(["assets/minecraft/textures/entity/iron_golem/iron_golem.png"]);
  }
  if (/\/wolf\/(wolf_collar|wolf_armor_crackiness_)|\/equipment\/wolf_body\//.test(lower)) {
    return find(["assets/minecraft/textures/entity/wolf/wolf.png"]);
  }
  if (/\/cat\/cat_collar\.png$/.test(lower)) {
    return find([
      "assets/minecraft/textures/entity/cat/tabby.png",
      "assets/minecraft/textures/entity/cat/red.png",
    ]);
  }
  if (/\/villager\/(profession|type)\//.test(lower)) {
    return find(["assets/minecraft/textures/entity/villager/villager.png"]);
  }
  if (/\/zombie_villager\/(profession|type)\//.test(lower)) {
    return find(["assets/minecraft/textures/entity/zombie_villager/zombie_villager.png"]);
  }
  if (/\/horse\/horse_markings_|\/equipment\/horse_body\//.test(lower)) {
    return find(["assets/minecraft/textures/entity/horse/horse_brown.png"]);
  }
  if (/\/equipment\/llama_body\//.test(lower)) {
    return find(["assets/minecraft/textures/entity/llama/creamy.png"]);
  }
  if (/\/shield\/(?!base)/.test(lower)) {
    return find(["assets/minecraft/textures/entity/shield_base.png"]);
  }
  if (/\/banner\/(?!base)/.test(lower)) {
    return find(["assets/minecraft/textures/entity/banner_base.png"]);
  }
  return null;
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
    const sW = steveImg.naturalWidth || 64;
    const sH = steveImg.naturalHeight || 64;
    addHumanoidGeometry(quads, stevePath, 64, sH <= sW / 2 ? 32 : 64);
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

function appendEntityBoxesForPath(
  quads: ResolvedModelQuad[],
  lower: string,
  texPath: string,
  rawW: number,
  rawH: number,
  inflate = 0
): string | null {
  const halfRatio = rawH <= rawW / 2;

  // 먼저 추가 엔티티(말, 라마, 판다, 거북, 드래곤, 보트, 표지판 등) 매칭
  const extra = buildExtraEntityGeometry(quads, lower, texPath, inflate);
  if (extra) return extra.label;

  if (/\/creeper\/creeper(_armor)?\.png$/.test(lower)) {
    const yMid = 8;
    const scale = 28;
    addMinecraftBox(quads, { origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 4, -2], size: [8, 12, 4], uv: [16, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 16, 2], size: [4, 6, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 16, 2], size: [4, 6, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 16, -6], size: [4, 6, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 16, -6], size: [4, 6, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    return "크리퍼";
  }

  if (/\/enderman\/enderman/.test(lower)) {
    const yMid = 10;
    const scale = 42;
    addMinecraftBox(quads, { origin: [-4, -14, -4], size: [8, 8, 8], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, -6, -2], size: [8, 12, 4], uv: [32, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-6, -6, -1], size: [2, 30, 2], uv: [56, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, -6, -1], size: [2, 30, 2], uv: [56, 0], mirror: true, inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 6, -1], size: [2, 30, 2], uv: [56, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 6, -1], size: [2, 30, 2], uv: [56, 0], mirror: true, inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    return "엔더맨";
  }

  if (/\/pig\/pig/.test(lower)) {
    const yMid = 14;
    const scale = 26;
    addMinecraftBox(quads, { origin: [-4, 8, 4], size: [8, 8, 8], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 12, 12], size: [4, 3, 1], uv: [16, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 6, -4], size: [10, 16, 8], uv: [28, 8], pivot: [0, 14, 0], rotate: [-90, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4.5, 18, 2], size: [4, 6, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0.5, 18, 2], size: [4, 6, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4.5, 18, -7], size: [4, 6, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0.5, 18, -7], size: [4, 6, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    return "돼지";
  }

  if (/\/cow\//.test(lower)) {
    const yMid = 12;
    const scale = 30;
    addMinecraftBox(quads, { origin: [-4, 2, 6], size: [8, 8, 6], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 0, 8], size: [1, 3, 1], uv: [22, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, 0, 8], size: [1, 3, 1], uv: [22, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-6, 1, -5], size: [12, 18, 10], uv: [18, 4], pivot: [0, 10, 0], rotate: [90, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 14, -5], size: [4, 1, 6], uv: [52, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 12, 4], size: [4, 12, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 12, 4], size: [4, 12, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 12, -8], size: [4, 12, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 12, -8], size: [4, 12, 4], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    return lower.includes("mooshroom") ? "무시룸" : "소";
  }

  if (/\/sheep\//.test(lower)) {
    const yMid = 12;
    const scale = 28;
    const isFur = inflate > 0 || lower.includes("sheep_fur");
    addMinecraftBox(quads, { origin: [-3, 3, 5], size: [6, 6, isFur ? 6 : 8], uv: [0, 0], inflate: isFur ? 0.65 : 0, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 2, -3], size: [8, 16, 6], uv: [28, 8], pivot: [0, 10, 0], rotate: [-90, 0, 0], inflate: isFur ? 0.9 : 0, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    const legH = isFur ? 6 : 12;
    addMinecraftBox(quads, { origin: [-4, 12, 3], size: [4, legH, 4], uv: [0, 16], inflate: isFur ? 0.45 : 0, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 12, 3], size: [4, legH, 4], uv: [0, 16], inflate: isFur ? 0.45 : 0, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 12, -7], size: [4, legH, 4], uv: [0, 16], inflate: isFur ? 0.45 : 0, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 12, -7], size: [4, legH, 4], uv: [0, 16], inflate: isFur ? 0.45 : 0, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    return "양";
  }

  if (/\/chicken\.png$/.test(lower)) {
    const yMid = 15;
    const scale = 20;
    addMinecraftBox(quads, { origin: [-2, 8, 2], size: [4, 6, 3], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 10, 5], size: [4, 2, 2], uv: [14, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, 12, 4], size: [2, 2, 2], uv: [14, 4], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 12, -3], size: [6, 8, 6], uv: [0, 9], pivot: [0, 16, 0], rotate: [-90, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 13, -3], size: [1, 4, 6], uv: [24, 13], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [3, 13, -3], size: [1, 4, 6], uv: [24, 13], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 19, -1.5], size: [3, 5, 3], uv: [26, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 19, -1.5], size: [3, 5, 3], uv: [26, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    return "닭";
  }

  if (/\/spider\/|\/spider_eyes\.png$/.test(lower)) {
    const yMid = 15;
    const scale = 30;
    addMinecraftBox(quads, { origin: [-4, 11, 5], size: [8, 8, 8], uv: [32, 4], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 12, -1], size: [6, 6, 6], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 11, -13], size: [10, 8, 12], uv: [0, 12], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    const legAngles = [-35, -12, 12, 35];
    for (let i = 0; i < legAngles.length; i++) {
      addMinecraftBox(quads, { origin: [-19, 14, -1], size: [16, 2, 2], uv: [18, 0], pivot: [-3, 15, 0], rotate: [0, legAngles[i], -22], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
      addMinecraftBox(quads, { origin: [3, 14, -1], size: [16, 2, 2], uv: [18, 0], mirror: true, pivot: [3, 15, 0], rotate: [0, -legAngles[i], 22], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    }
    return "거미";
  }

  if (/\/slime\/(slime|magmacube)\.png$/.test(lower)) {
    const yMid = 16;
    const scale = 14;
    addMinecraftBox(quads, { origin: [-3, 13, -3], size: [6, 6, 6], uv: [0, 16], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 12, -4], size: [8, 8, 8], uv: [0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return lower.includes("magmacube") ? "마그마 큐브" : "슬라임";
  }

  if (/\/ghast\/ghast/.test(lower)) {
    const yMid = 10;
    const scale = 30;
    addMinecraftBox(quads, { origin: [-8, -2, -8], size: [16, 16, 16], uv: [0, 0], texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    const tentacleOffsets: [number, number][] = [
      [-5, -5], [0, -5], [5, -5],
      [-4, 0], [1, 0], [5, 1],
      [-5, 5], [0, 5], [4, 5],
    ];
    for (let i = 0; i < tentacleOffsets.length; i++) {
      const [tx, tz] = tentacleOffsets[i];
      const len = 8 + (i % 3) * 2;
      addMinecraftBox(quads, { origin: [tx - 1, 14, tz - 1], size: [2, len, 2], uv: [0, 0], texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    }
    return "가스트";
  }

  if (/\/iron_golem\//.test(lower)) {
    const yMid = 6;
    const scale = 42;
    addMinecraftBox(quads, { origin: [-4, -18, -5.5], size: [8, 10, 8], uv: [0, 0], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, -11, 2.5], size: [2, 4, 2], uv: [24, 0], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-9, -8, -6], size: [18, 12, 11], uv: [0, 40], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4.5, 4, -3], size: [9, 5, 6], uv: [0, 70], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-13, -7.5, -3], size: [4, 30, 6], uv: [60, 21], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [9, -7.5, -3], size: [4, 30, 6], uv: [60, 58], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-7.5, 9, -2.5], size: [6, 16, 5], uv: [37, 0], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1.5, 9, -2.5], size: [6, 16, 5], uv: [60, 0], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    return "철 골렘";
  }

  if (/\/blaze\.png$/.test(lower)) {
    const yMid = 8;
    const scale = 28;
    addMinecraftBox(quads, { origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0], texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const r = i < 4 ? 7 : 4.5;
      const ry = i < 4 ? 2 : 10;
      const rx = Math.round(Math.cos(angle) * r);
      const rz = Math.round(Math.sin(angle) * r);
      addMinecraftBox(quads, { origin: [rx - 1, ry, rz - 1], size: [2, 8, 2], uv: [0, 16], texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    }
    return "블레이즈";
  }

  if (/\/chest\/(normal|ender|trapped|christmas)(_left|_right)?\.png$/.test(lower)) {
    const yMid = 7;
    const scale = 22;
    addMinecraftBox(quads, { origin: [-7, 5, -7], size: [14, 10, 14], uv: [0, 19], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-7, 0, -7], size: [14, 5, 14], uv: [0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, 3, 7], size: [2, 4, 1], uv: [0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return "상자";
  }

  if (/\/wolf\/|\/equipment\/wolf_body\//.test(lower)) {
    const yMid = 14;
    const scale = 24;
    addMinecraftBox(quads, { origin: [-3, 10.5, 4], size: [6, 6, 4], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 13.5, 8], size: [3, 3, 4], uv: [0, 10], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 8.5, 5], size: [2, 2, 1], uv: [16, 14], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 8.5, 5], size: [2, 2, 1], uv: [16, 14], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 9, -2], size: [8, 6, 7], uv: [21, 0], pivot: [0, 12, 1], rotate: [-90, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 9.5, -7], size: [6, 9, 6], uv: [18, 14], pivot: [0, 14, -4], rotate: [-90, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2.5, 16, 1], size: [2, 8, 2], uv: [0, 18], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0.5, 16, 1], size: [2, 8, 2], uv: [0, 18], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2.5, 16, -8], size: [2, 8, 2], uv: [0, 18], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0.5, 16, -8], size: [2, 8, 2], uv: [0, 18], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1, 12, -9.5], size: [2, 8, 2], uv: [9, 18], pivot: [0, 12, -8.5], rotate: [-55, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    return "늑대";
  }

  if (/\/cat\//.test(lower)) {
    const yMid = 16;
    const scale = 24;
    addMinecraftBox(quads, { origin: [-2.5, 13, 5], size: [5, 4, 5], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 15, 10], size: [3, 2, 1], uv: [0, 24], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 12, 6], size: [1, 1, 2], uv: [0, 10], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 12, 6], size: [1, 1, 2], uv: [6, 10], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 10, -3], size: [4, 16, 6], uv: [20, 0], pivot: [0, 15, 0], rotate: [-90, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 14, 3], size: [2, 10, 2], uv: [40, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 14, 3], size: [2, 10, 2], uv: [40, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 18, -7], size: [2, 6, 2], uv: [8, 13], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [0, 18, -7], size: [2, 6, 2], uv: [8, 13], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 13.5, -8.5], size: [1, 8, 1], uv: [0, 15], pivot: [0, 13.5, -8], rotate: [-65, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 16.5, -15.5], size: [1, 8, 1], uv: [4, 15], pivot: [0, 16.5, -15], rotate: [-35, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    return "고양이";
  }

  if (/\/fox\//.test(lower)) {
    const yMid = 16;
    const scale = 24;
    addMinecraftBox(quads, { origin: [-4, 12, 4], size: [8, 6, 6], uv: [1, 5], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 16, 10], size: [4, 2, 3], uv: [6, 18], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 10, 6], size: [2, 2, 1], uv: [8, 1], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [2, 10, 6], size: [2, 2, 1], uv: [15, 1], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 12, -3], size: [6, 11, 6], uv: [24, 15], pivot: [0, 15, 0], rotate: [-90, 0, 0], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 18, 2], size: [2, 6, 2], uv: [13, 24], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 18, 2], size: [2, 6, 2], uv: [4, 24], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 18, -5], size: [2, 6, 2], uv: [13, 24], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 18, -5], size: [2, 6, 2], uv: [4, 24], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 16, -8.5], size: [4, 9, 5], uv: [30, 0], pivot: [0, 16, -6], rotate: [-90, 0, 0], texturePath: texPath, texW: 48, texH: 32 }, yMid, scale);
    return "여우";
  }

  if (/\/bee\/bee(?!_stinger)/.test(lower)) {
    const yMid = 18;
    const scale = 22;
    addMinecraftBox(quads, { origin: [-3.5, 15, -5], size: [7, 7, 10], uv: [0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2.5, 16, 5], size: [1, 2, 3], uv: [2, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1.5, 16, 5], size: [1, 2, 3], uv: [2, 3], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-10.5, 14.5, -2], size: [9, 0.5, 6], uv: [0, 18], pivot: [-1.5, 15, 0], rotate: [0, 0, -14], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1.5, 14.5, -2], size: [9, 0.5, 6], uv: [0, 18], mirror: true, pivot: [1.5, 15, 0], rotate: [0, 0, 14], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return "꿀벌";
  }

  if (/\/squid\//.test(lower)) {
    const yMid = 8;
    const scale = 40;
    addMinecraftBox(quads, { origin: [-6, -8, -6], size: [12, 16, 12], uv: [0, 0], texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const rx = Math.round(Math.cos(ang) * 4);
      const rz = Math.round(Math.sin(ang) * 4);
      addMinecraftBox(quads, { origin: [rx - 1, 8, rz - 1], size: [2, 16, 2], uv: [48, 0], texturePath: texPath, texW: 64, texH: 32 }, yMid, scale);
    }
    return lower.includes("glow") ? "발광 오징어" : "오징어";
  }

  if (/\/snow_golem\.png$/.test(lower)) {
    const yMid = 10;
    const scale = 38;
    addMinecraftBox(quads, { origin: [-4, -8, -4], size: [8, 8, 8], uv: [0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-5, 0, -5], size: [10, 10, 10], uv: [0, 16], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-6, 10, -6], size: [12, 12, 12], uv: [0, 36], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-15, 2, -1], size: [12, 2, 2], uv: [32, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [3, 2, -1], size: [12, 2, 2], uv: [32, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return "눈 골렘";
  }

  if (/\/wither\/wither/.test(lower)) {
    const yMid = 10;
    const scale = 34;
    addMinecraftBox(quads, { origin: [-4, -4, -4], size: [8, 8, 8], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-12, -2, -3], size: [6, 6, 6], uv: [32, 0], inflate, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [6, -2, -3], size: [6, 6, 6], uv: [32, 0], inflate, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-10, 4, -1.5], size: [20, 3, 3], uv: [0, 16], inflate, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 7, -1.5], size: [3, 10, 3], uv: [0, 22], inflate, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 17, -1.5], size: [3, 6, 3], uv: [12, 22], pivot: [0, 17, 0], rotate: [-25, 0, 0], inflate, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return "위더";
  }

  if (/\/shulker\/shulker/.test(lower)) {
    const yMid = 12;
    const scale = 28;
    addMinecraftBox(quads, { origin: [-8, 12, -8], size: [16, 8, 16], uv: [0, 28], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-8, 2, -8], size: [16, 12, 16], uv: [0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-3, 9, -3], size: [6, 6, 6], uv: [0, 52], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return "셜커";
  }

  if (/\/axolotl\//.test(lower)) {
    const yMid = 17;
    const scale = 24;
    addMinecraftBox(quads, { origin: [-4, 14, 4], size: [8, 5, 5], uv: [0, 1], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 15, -3], size: [8, 11, 4], uv: [0, 11], pivot: [0, 17, 0], rotate: [-90, 0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-7, 13, 5], size: [3, 7, 0.5], uv: [3, 37], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, 13, 5], size: [3, 7, 0.5], uv: [3, 37], mirror: true, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4, 11.5, 5], size: [8, 3, 0.5], uv: [3, 37], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4.5, 17.5, 1], size: [3, 5, 0.5], uv: [2, 13], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1.5, 17.5, 1], size: [3, 5, 0.5], uv: [2, 13], mirror: true, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-4.5, 17.5, -5], size: [3, 5, 0.5], uv: [2, 13], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1.5, 17.5, -5], size: [3, 5, 0.5], uv: [2, 13], mirror: true, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 15, -8.5], size: [1, 12, 5], uv: [2, 19], pivot: [0, 17, -6], rotate: [-90, 0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return "아홀로틀";
  }

  if (/\/allay\//.test(lower)) {
    const yMid = 18;
    const scale = 18;
    addMinecraftBox(quads, { origin: [-2.5, 11, -2.5], size: [5, 5, 5], uv: [0, 0], texturePath: texPath, texW: 32, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 16, -1.5], size: [3, 6, 4], uv: [0, 10], texturePath: texPath, texW: 32, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 15, -7], size: [1, 5, 8], uv: [16, 14], pivot: [-0.5, 16, -2], rotate: [0, -25, 0], texturePath: texPath, texW: 32, texH: 32 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-0.5, 15, -7], size: [1, 5, 8], uv: [16, 14], pivot: [0.5, 16, -2], rotate: [0, 25, 0], texturePath: texPath, texW: 32, texH: 32 }, yMid, scale);
    return "알레이";
  }

  if (/\/guardian(_elder)?\.png$/.test(lower)) {
    const yMid = 14;
    const scale = 32;
    addMinecraftBox(quads, { origin: [-6, 8, -6], size: [12, 12, 12], uv: [0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-2, 12, -14], size: [4, 4, 8], uv: [40, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-1.5, 12.5, -21], size: [3, 3, 7], uv: [0, 54], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return lower.includes("elder") ? "엘더 가디언" : "가디언";
  }

  if (/\/warden\//.test(lower)) {
    const yMid = 6;
    const scale = 56;
    addMinecraftBox(quads, { origin: [-8, -19, -5], size: [16, 16, 10], uv: [0, 32], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-18, -28, 0], size: [14, 16, 1], uv: [58, 0], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [4, -28, 0], size: [14, 16, 1], uv: [58, 0], mirror: true, inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-9, -3, -5.5], size: [18, 21, 11], uv: [0, 0], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-17, -2, -4], size: [8, 28, 8], uv: [44, 50], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [9, -2, -4], size: [8, 28, 8], uv: [0, 58], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-7, 18, -3], size: [6, 13, 6], uv: [76, 48], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    addMinecraftBox(quads, { origin: [1, 18, -3], size: [6, 13, 6], uv: [76, 76], inflate, texturePath: texPath, texW: 128, texH: 128 }, yMid, scale);
    return "워든";
  }

  if (/\/bed\//.test(lower)) {
    const yMid = 14;
    const scale = 34;
    addMinecraftBox(quads, { origin: [-8, 8, -11], size: [16, 16, 6], uv: [0, 0], pivot: [0, 16, -8], rotate: [90, 0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-8, 8, 5], size: [16, 16, 6], uv: [0, 22], pivot: [0, 16, 8], rotate: [90, 0, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-8, 19, -16], size: [3, 3, 3], uv: [50, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [5, 19, -16], size: [3, 3, 3], uv: [50, 6], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [-8, 19, 13], size: [3, 3, 3], uv: [50, 12], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    addMinecraftBox(quads, { origin: [5, 19, 13], size: [3, 3, 3], uv: [50, 18], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    return "침대";
  }

  if (/\/shield_base|\/shield\//.test(lower)) {
    const yMid = 0;
    const scale = 26;
    addMinecraftBox(quads, { origin: [-6, -11, 0], size: [12, 22, 1], uv: [0, 0], inflate, texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    if (inflate === 0) {
      addMinecraftBox(quads, { origin: [-1, -3, -6], size: [2, 6, 6], uv: [26, 0], texturePath: texPath, texW: 64, texH: 64 }, yMid, scale);
    }
    return "방패";
  }

  if (/\/witch\.png$/.test(lower)) {
    addVillagerGeometry(quads, texPath, 64, 128, true, inflate);
    return "마녀";
  }

  if (
    /\/(villager|zombie_villager|wandering_trader)\/(?!.*profession_level)/.test(lower) ||
    /\/wandering_trader\.png$/.test(lower) ||
    /\/illager\/(evoker|illusioner|pillager|vindicator)\.png$/.test(lower)
  ) {
    addVillagerGeometry(quads, texPath, 64, 64, false, inflate);
    return "주민형 몹";
  }

  if (/\/skeleton\//.test(lower)) {
    addSkeletonGeometry(quads, texPath, 64, halfRatio ? 32 : 64, inflate);
    return "스켈레톤";
  }

  if (/\/(player|zombie|piglin|armorstand)\/|\/steve\.png$|\/alex\.png$/.test(lower)) {
    addHumanoidGeometry(quads, texPath, 64, halfRatio ? 32 : 64, {
      isLegacy64x32: halfRatio,
      isSlim: /\/player\/slim\//.test(lower),
      isPiglin: /\/piglin\//.test(lower),
      globalInflate: inflate,
    });
    return /\/piglin\//.test(lower) ? "피글린" : "휴머노이드";
  }

  return null;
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
  const basePath = resolveOverlayBasePath(selectedPath, zip, modified);
  const [img, baseImg] = await Promise.all([
    loadTextureImage(selectedPath, selectedPath, livePreviewUrl, zip, modified),
    basePath
      ? loadTextureImage(basePath, selectedPath, livePreviewUrl, zip, modified)
      : Promise.resolve(null),
  ]);

  if (!img) {
    throw new Error("엔티티 텍스처를 불러올 수 없습니다.");
  }

  const textures = new Map<string, HTMLImageElement>([[selectedPath, img]]);
  const quads: ResolvedModelQuad[] = [];
  const rawW = img.naturalWidth || 64;
  const rawH = img.naturalHeight || 64;
  const lower = selectedPath.toLowerCase();

  let modelLabel: string | null = null;

  // 1) 오버레이 레이어(눈, 안장, 금, 털, 직업복 등)인 경우 베이스 모델을 먼저 그려서 전체 3D 모습과 겹쳐 표시
  if (baseImg && basePath) {
    textures.set(basePath, baseImg);
    const baseW = baseImg.naturalWidth || 64;
    const baseH = baseImg.naturalHeight || 64;
    modelLabel = appendEntityBoxesForPath(
      quads,
      basePath.toLowerCase(),
      basePath,
      baseW,
      baseH,
      0
    );
    const overlayLabel = appendEntityBoxesForPath(
      quads,
      lower,
      selectedPath,
      rawW,
      rawH,
      0.24
    );
    modelLabel = overlayLabel ?? modelLabel;
  } else {
    modelLabel = appendEntityBoxesForPath(
      quads,
      lower,
      selectedPath,
      rawW,
      rawH,
      0
    );
  }

  // 2) 평면 입자/빔/장식 패턴 등 순수 시트 텍스처만 양면 3D 시트 카드로 표시
  if (quads.length === 0) {
    modelLabel = "엔티티 시트";
    const maxEdge = Math.max(rawW, rawH);
    const halfW = (rawW / maxEdge) * 0.72;
    const halfH = (rawH / maxEdge) * 0.72;
    const depth = 0.03;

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

  return {
    modelLabel: modelLabel ?? "엔티티",
    quads,
    textures,
  };
}

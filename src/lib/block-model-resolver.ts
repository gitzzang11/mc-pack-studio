import type JSZip from "jszip";
import { resolveBlockFacePaths } from "@/lib/block-face-resolver";
import { loadImageFromBlob } from "@/lib/pixel-utils";

export type ModelFaceDir = "down" | "up" | "north" | "south" | "west" | "east";

interface RawFaceDef {
  uv?: [number, number, number, number];
  texture: string;
  rotation?: number;
  tintindex?: number;
}

interface RawRotationDef {
  origin: [number, number, number];
  axis: "x" | "y" | "z";
  angle: number;
  rescale?: boolean;
}

interface RawElementDef {
  from: [number, number, number];
  to: [number, number, number];
  rotation?: RawRotationDef;
  shade?: boolean;
  faces: Partial<Record<ModelFaceDir, RawFaceDef>>;
}

interface RawBlockModel {
  parent?: string;
  textures?: Record<string, string>;
  elements?: RawElementDef[];
}

export interface ResolvedModelQuad {
  /** 4 corners in WebGL [-0.5..+0.5] centered space: [tl, bl, br, tr] */
  corners: [
    [number, number, number],
    [number, number, number],
    [number, number, number],
    [number, number, number],
  ];
  /** Normalized [0..1] UVs matching the 4 corners */
  uvs: [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ];
  texturePath: string;
  shade: number;
  tint: [number, number, number] | null;
}

export interface ResolvedBlockModel {
  modelName: string;
  quads: ResolvedModelQuad[];
  textures: Map<string, HTMLImageElement>;
  hasBiomeTint: boolean;
}

const MODEL_PREFIX = "assets/minecraft/models/";
const TEXTURE_PREFIX = "assets/minecraft/textures/";

const FACE_SHADES: Record<ModelFaceDir, number> = {
  up: 1.0,
  north: 0.86,
  south: 0.86,
  west: 0.74,
  east: 0.74,
  down: 0.56,
};

const reverseModelIndexCache = new WeakMap<
  JSZip,
  Promise<Map<string, string[]>>
>();

function normalizeModelRef(ref: string): string {
  const clean = ref.replace(/^minecraft:/, "");
  if (clean.startsWith("block/") || clean.startsWith("item/")) {
    return `${MODEL_PREFIX}${clean}.json`;
  }
  return `${MODEL_PREFIX}block/${clean}.json`;
}

function normalizeTextureRef(ref: string): string {
  const clean = ref.replace(/^minecraft:/, "");
  if (clean.endsWith(".png")) {
    return clean.startsWith("assets/") ? clean : `${TEXTURE_PREFIX}${clean}`;
  }
  return `${TEXTURE_PREFIX}${clean}.png`;
}

function resolveTextureVariable(
  rawRef: string,
  textures: Record<string, string>
): string | null {
  let current = rawRef;
  for (let hop = 0; hop < 12; hop++) {
    if (!current.startsWith("#")) {
      return normalizeTextureRef(current);
    }
    const key = current.slice(1);
    const next = textures[key];
    if (!next) return null;
    current = next;
  }
  return null;
}

async function readModelJson(
  zip: JSZip,
  modelPath: string
): Promise<RawBlockModel | null> {
  const entry = zip.file(modelPath);
  if (!entry) return null;
  try {
    const raw = await entry.async("string");
    return JSON.parse(raw.replace(/^\uFEFF/, "")) as RawBlockModel;
  } catch {
    return null;
  }
}

async function resolveModelChain(
  zip: JSZip,
  startModelPath: string
): Promise<{
  textures: Record<string, string>;
  elements: RawElementDef[] | null;
}> {
  const chain: RawBlockModel[] = [];
  const visited = new Set<string>();
  let currentPath: string | null = startModelPath;

  for (let depth = 0; depth < 16 && currentPath; depth++) {
    if (visited.has(currentPath)) break;
    visited.add(currentPath);

    const parsed = await readModelJson(zip, currentPath);
    if (!parsed) break;
    chain.push(parsed);

    currentPath = parsed.parent ? normalizeModelRef(parsed.parent) : null;
  }

  // Merge root -> child so child textures/elements override parent
  const mergedTextures: Record<string, string> = {};
  let resolvedElements: RawElementDef[] | null = null;

  for (let i = chain.length - 1; i >= 0; i--) {
    const model = chain[i];
    if (model.textures) {
      Object.assign(mergedTextures, model.textures);
    }
    if (model.elements && model.elements.length > 0) {
      resolvedElements = model.elements;
    }
  }

  return { textures: mergedTextures, elements: resolvedElements };
}

function getReverseModelIndex(zip: JSZip): Promise<Map<string, string[]>> {
  const cached = reverseModelIndexCache.get(zip);
  if (cached) return cached;

  const promise = (async () => {
    const index = new Map<string, string[]>();
    const modelEntries = Object.values(zip.files).filter(
      (entry) =>
        !entry.dir &&
        entry.name.startsWith(`${MODEL_PREFIX}block/`) &&
        entry.name.endsWith(".json")
    );

    await Promise.all(
      modelEntries.map(async (entry) => {
        try {
          const raw = await entry.async("string");
          const parsed = JSON.parse(raw.replace(/^\uFEFF/, "")) as RawBlockModel;
          if (!parsed.textures) return;

          const modelName = entry.name
            .slice(`${MODEL_PREFIX}block/`.length)
            .replace(/\.json$/i, "");

          for (const val of Object.values(parsed.textures)) {
            if (typeof val !== "string" || val.startsWith("#")) continue;
            const texPath = normalizeTextureRef(val);
            const list = index.get(texPath);
            if (list) {
              list.push(modelName);
            } else {
              index.set(texPath, [modelName]);
            }
          }
        } catch {
          // ignore malformed JSON
        }
      })
    );

    return index;
  })();

  reverseModelIndexCache.set(zip, promise);
  return promise;
}

function scoreCandidateModel(modelName: string, stem: string): number {
  let score = modelName.length;
  if (modelName === stem) score -= 1000;
  if (stem.startsWith(`${modelName}_`)) score -= 500;
  if (/(wall|inventory|hanging|corner|outer|inner|top_open|open|powered|lit|on|pressed|extended)/i.test(modelName)) {
    score += 40;
  }
  if (/(slab|stairs|fence|button|pressure_plate|trapdoor)/i.test(modelName) && !stem.includes(modelName)) {
    score += 60;
  }
  return score;
}

async function findModelForTexture(
  zip: JSZip,
  selectedPath: string
): Promise<{
  modelName: string;
  textures: Record<string, string>;
  elements: RawElementDef[];
} | null> {
  const fileName = selectedPath.slice(selectedPath.lastIndexOf("/") + 1);
  const stem = fileName.replace(/\.png$/i, "");

  const strippedCandidates = [
    stem,
    stem.replace(/_(side_overlay|side|top|bottom|front|back|end|on|off|lit|overlay|open)$/i, ""),
    stem.replace(/_(front_on|top_sticky|top_open)$/i, ""),
  ];

  // 1. Direct stem & stripped stem candidates
  for (const candidate of strippedCandidates) {
    if (!candidate) continue;
    const modelPath = `${MODEL_PREFIX}block/${candidate}.json`;
    if (!zip.file(modelPath)) continue;
    const resolved = await resolveModelChain(zip, modelPath);
    if (resolved.elements && resolved.elements.length > 0) {
      return {
        modelName: candidate,
        textures: resolved.textures,
        elements: resolved.elements,
      };
    }
  }

  // 2. Reverse index lookup (e.g., anvil_top -> anvil, bell_body -> bell_floor)
  const reverseIndex = await getReverseModelIndex(zip);
  const matches = reverseIndex.get(selectedPath);
  if (matches && matches.length > 0) {
    const sorted = [...matches].sort(
      (a, b) => scoreCandidateModel(a, stem) - scoreCandidateModel(b, stem)
    );
    for (const modelName of sorted.slice(0, 6)) {
      const modelPath = `${MODEL_PREFIX}block/${modelName}.json`;
      const resolved = await resolveModelChain(zip, modelPath);
      if (resolved.elements && resolved.elements.length > 0) {
        return {
          modelName,
          textures: resolved.textures,
          elements: resolved.elements,
        };
      }
    }
  }

  return null;
}

function getDefaultFaceUv(
  dir: ModelFaceDir,
  from: [number, number, number],
  to: [number, number, number]
): [number, number, number, number] {
  const [fx, fy, fz] = from;
  const [tx, ty, tz] = to;
  switch (dir) {
    case "up":
      return [fx, fz, tx, tz];
    case "down":
      return [fx, 16 - tz, tx, 16 - fz];
    case "north":
      return [16 - tx, 16 - ty, 16 - fx, 16 - fy];
    case "south":
      return [fx, 16 - ty, tx, 16 - fy];
    case "west":
      return [fz, 16 - ty, tz, 16 - fy];
    case "east":
      return [16 - tz, 16 - ty, 16 - fz, 16 - fy];
  }
}

function getFaceCorners(
  dir: ModelFaceDir,
  from: [number, number, number],
  to: [number, number, number]
): [
  [number, number, number],
  [number, number, number],
  [number, number, number],
  [number, number, number],
] {
  const [fx, fy, fz] = from;
  const [tx, ty, tz] = to;
  switch (dir) {
    case "north":
      return [
        [tx, ty, fz],
        [tx, fy, fz],
        [fx, fy, fz],
        [fx, ty, fz],
      ];
    case "south":
      return [
        [fx, ty, tz],
        [fx, fy, tz],
        [tx, fy, tz],
        [tx, ty, tz],
      ];
    case "west":
      return [
        [fx, ty, fz],
        [fx, fy, fz],
        [fx, fy, tz],
        [fx, ty, tz],
      ];
    case "east":
      return [
        [tx, ty, tz],
        [tx, fy, tz],
        [tx, fy, fz],
        [tx, ty, fz],
      ];
    case "up":
      return [
        [fx, ty, fz],
        [fx, ty, tz],
        [tx, ty, tz],
        [tx, ty, fz],
      ];
    case "down":
      return [
        [fx, fy, tz],
        [fx, fy, fz],
        [tx, fy, fz],
        [tx, fy, tz],
      ];
  }
}

function getRotatedFaceUvs(
  uv: [number, number, number, number],
  rotation = 0
): [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
] {
  const u1 = uv[0] / 16;
  const v1 = uv[1] / 16;
  const u2 = uv[2] / 16;
  const v2 = uv[3] / 16;

  const base: [
    [number, number],
    [number, number],
    [number, number],
    [number, number],
  ] = [
    [u1, v1],
    [u1, v2],
    [u2, v2],
    [u2, v1],
  ];

  const steps = (((Math.round(rotation / 90) % 4) + 4) % 4);
  if (steps === 0) return base;
  return [
    base[(4 - steps) % 4],
    base[(5 - steps) % 4],
    base[(6 - steps) % 4],
    base[(7 - steps) % 4],
  ];
}

function applyElementRotation(
  point: [number, number, number],
  rot?: RawRotationDef
): [number, number, number] {
  let x = point[0];
  let y = point[1];
  let z = point[2];

  if (rot) {
    const [ox, oy, oz] = rot.origin;
    x -= ox;
    y -= oy;
    z -= oz;

    const rad = (rot.angle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const scale = rot.rescale && Math.abs(cos) > 1e-4 ? 1 / Math.abs(cos) : 1;

    if (rot.axis === "x") {
      y *= scale;
      z *= scale;
      const ny = y * cos - z * sin;
      const nz = y * sin + z * cos;
      y = ny;
      z = nz;
    } else if (rot.axis === "y") {
      x *= scale;
      z *= scale;
      const nx = x * cos + z * sin;
      const nz = -x * sin + z * cos;
      x = nx;
      z = nz;
    } else {
      x *= scale;
      y *= scale;
      const nx = x * cos - y * sin;
      const ny = x * sin + y * cos;
      x = nx;
      y = ny;
    }

    x += ox;
    y += oy;
    z += oz;
  }

  return [(x - 8) / 16, (y - 8) / 16, (z - 8) / 16];
}

function getBiomeTintRgb(texturePath: string): [number, number, number] {
  if (/water_(still|flow)/i.test(texturePath)) {
    return [0.247, 0.463, 0.894]; // #3f76e4 Minecraft Plains Water
  }
  if (/spruce_leaves/i.test(texturePath)) {
    return [0.38, 0.6, 0.38]; // #619961
  }
  if (/birch_leaves/i.test(texturePath)) {
    return [0.502, 0.655, 0.333]; // #80a755
  }
  return [0.475, 0.753, 0.353]; // #79c05a Minecraft Plains Grass/Foliage
}

function isFallbackTintedTexture(texturePath: string): boolean {
  return /(grass_block_top|grass_block_side_overlay|short_grass|tall_grass|fern|oak_leaves|spruce_leaves|birch_leaves|jungle_leaves|acacia_leaves|dark_oak_leaves|mangrove_leaves|vine|lily_pad|sugar_cane|water_still|water_flow)\.png$/i.test(
    texturePath
  );
}

export async function resolveBlockModelGeometry(
  selectedPath: string,
  livePreviewUrl: string | null,
  zip: JSZip | null,
  modified: Map<string, Blob>
): Promise<ResolvedBlockModel> {
  const discovered = zip ? await findModelForTexture(zip, selectedPath) : null;

  let modelName = "cube";
  let elements: RawElementDef[];
  let textureVars: Record<string, string>;

  if (discovered) {
    modelName = discovered.modelName;
    elements = discovered.elements;
    textureVars = discovered.textures;
  } else {
    const faces = resolveBlockFacePaths(selectedPath, zip, modified);
    textureVars = {
      up: faces.top,
      down: faces.bottom,
      north: faces.front,
      south: faces.back,
      west: faces.left,
      east: faces.right,
    };
    elements = [
      {
        from: [0, 0, 0],
        to: [16, 16, 16],
        faces: {
          up: { texture: "#up" },
          down: { texture: "#down" },
          north: { texture: "#north" },
          south: { texture: "#south" },
          west: { texture: "#west" },
          east: { texture: "#east" },
        },
      },
    ];
  }

  // Filter out biome-tinted duplicate overlay layer on grass_block so edited grass_block_side isn't obscured
  const filteredElements =
    modelName === "grass_block" && elements.length > 1 ? [elements[0]] : elements;

  const rawQuads: {
    corners: ResolvedModelQuad["corners"];
    uvs: ResolvedModelQuad["uvs"];
    texturePath: string;
    shade: number;
    tint: [number, number, number] | null;
  }[] = [];
  const neededTextures = new Set<string>();
  let hasBiomeTint = false;

  for (const el of filteredElements) {
    const dirs = Object.keys(el.faces) as ModelFaceDir[];
    for (const dir of dirs) {
      const faceDef = el.faces[dir];
      if (!faceDef) continue;

      const resolvedTex = resolveTextureVariable(faceDef.texture, textureVars);
      const texturePath = resolvedTex ?? selectedPath;
      neededTextures.add(texturePath);

      const rawCorners = getFaceCorners(dir, el.from, el.to);
      const corners: ResolvedModelQuad["corners"] = [
        applyElementRotation(rawCorners[0], el.rotation),
        applyElementRotation(rawCorners[1], el.rotation),
        applyElementRotation(rawCorners[2], el.rotation),
        applyElementRotation(rawCorners[3], el.rotation),
      ];

      const uv = faceDef.uv ?? getDefaultFaceUv(dir, el.from, el.to);
      const uvs = getRotatedFaceUvs(uv, faceDef.rotation ?? 0);
      const shade = el.shade === false ? 1.0 : FACE_SHADES[dir];
      const usesTint =
        (faceDef.tintindex !== undefined && faceDef.tintindex >= 0) ||
        (!discovered && isFallbackTintedTexture(texturePath));
      const tint = usesTint ? getBiomeTintRgb(texturePath) : null;
      if (tint) hasBiomeTint = true;

      rawQuads.push({
        corners,
        uvs,
        texturePath,
        shade,
        tint,
      });
    }
  }

  // Load required HTMLImageElements
  const textures = new Map<string, HTMLImageElement>();
  await Promise.all(
    Array.from(neededTextures).map(async (path) => {
      if (path === selectedPath && livePreviewUrl) {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("실시간 미리보기 이미지 로드 실패"));
          img.src = livePreviewUrl;
        });
        textures.set(path, img);
        return;
      }

      const blob =
        modified.get(path) ?? (zip ? await zip.file(path)?.async("blob") : undefined);
      if (blob) {
        textures.set(path, await loadImageFromBlob(blob));
      }
    })
  );

  // Adjust UV vertical range for animated strip textures (e.g. 16x512 -> frame 0)
  const quads: ResolvedModelQuad[] = rawQuads.map((quad) => {
    const img = textures.get(quad.texturePath);
    if (
      !img ||
      img.naturalWidth <= 0 ||
      img.naturalHeight < img.naturalWidth * 2 ||
      img.naturalHeight % img.naturalWidth !== 0
    ) {
      return quad;
    }
    const vScale = img.naturalWidth / img.naturalHeight;
    return {
      ...quad,
      uvs: [
        [quad.uvs[0][0], quad.uvs[0][1] * vScale],
        [quad.uvs[1][0], quad.uvs[1][1] * vScale],
        [quad.uvs[2][0], quad.uvs[2][1] * vScale],
        [quad.uvs[3][0], quad.uvs[3][1] * vScale],
      ],
    };
  });

  return { modelName, quads, textures, hasBiomeTint };
}

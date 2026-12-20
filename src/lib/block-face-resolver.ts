import type JSZip from "jszip";
import { loadImageFromBlob } from "@/lib/pixel-utils";

export interface BlockFacePaths {
  top: string;
  bottom: string;
  front: string;
  back: string;
  left: string;
  right: string;
}

export interface BlockFaceImages {
  top: HTMLImageElement;
  bottom: HTMLImageElement;
  front: HTMLImageElement;
  back: HTMLImageElement;
  left: HTMLImageElement;
  right: HTMLImageElement;
}

const KNOWN_SUFFIXES = [
  "_side_overlay",
  "_front_on",
  "_top_sticky",
  "_top_open",
  "_front_honey",
  "_bottom",
  "_front",
  "_back",
  "_side",
  "_top",
  "_end",
  "_on",
  "_off",
  "_lit",
  "_unlit",
  "_open",
  "_closed",
  "_snow",
];

function stripSuffix(stem: string): string {
  for (const suffix of KNOWN_SUFFIXES) {
    if (stem.endsWith(suffix)) {
      return stem.slice(0, -suffix.length);
    }
  }
  return stem;
}

function pickExisting(
  zip: JSZip,
  modified: Map<string, Blob>,
  dir: string,
  candidates: string[],
  fallback: string
): string {
  for (const name of candidates) {
    const candidate = `${dir}/${name}.png`;
    if (modified.has(candidate) || zip.file(candidate)) {
      return candidate;
    }
  }
  return fallback;
}

/**
 * 선택된 블록 텍스처 경로를 기준으로 마인크래프트 블록의 앞/뒤/위/아래/좌/우 6면 텍스처 경로를 해석합니다.
 */
export function resolveBlockFacePaths(
  selectedPath: string,
  zip: JSZip | null,
  modified: Map<string, Blob>
): BlockFacePaths {
  if (!zip) {
    return {
      top: selectedPath,
      bottom: selectedPath,
      front: selectedPath,
      back: selectedPath,
      left: selectedPath,
      right: selectedPath,
    };
  }

  const lastSlash = selectedPath.lastIndexOf("/");
  const dir = lastSlash >= 0 ? selectedPath.slice(0, lastSlash) : "";
  const fileName =
    lastSlash >= 0 ? selectedPath.slice(lastSlash + 1) : selectedPath;
  const stem = fileName.replace(/\.png$/i, "");
  const base = stripSuffix(stem);

  const pick = (candidates: string[], fallback = selectedPath) =>
    pickExisting(zip, modified, dir, candidates, fallback);

  // 마인크래프트 대표 복합면 블록 규칙
  if (base === "grass_block") {
    const side = pick(["grass_block_side"]);
    return {
      top: pick(["grass_block_top"], side),
      bottom: pick(["dirt"], side),
      front: side,
      back: side,
      left: side,
      right: side,
    };
  }

  if (base === "mycelium" || base === "podzol") {
    const side = pick([`${base}_side`]);
    return {
      top: pick([`${base}_top`], side),
      bottom: pick(["dirt"], side),
      front: side,
      back: side,
      left: side,
      right: side,
    };
  }

  if (base === "crimson_nylium" || base === "warped_nylium") {
    const side = pick([`${base}_side`]);
    return {
      top: pick([base], side),
      bottom: pick(["netherrack"], side),
      front: side,
      back: side,
      left: side,
      right: side,
    };
  }

  if (base === "crafting_table") {
    const side = pick(["crafting_table_side"]);
    const front = pick(["crafting_table_front"], side);
    return {
      top: pick(["crafting_table_top"], side),
      bottom: pick(["oak_planks"], side),
      front,
      back: side,
      left: front,
      right: side,
    };
  }

  if (base === "bookshelf") {
    return {
      top: pick(["oak_planks"]),
      bottom: pick(["oak_planks"]),
      front: selectedPath,
      back: selectedPath,
      left: selectedPath,
      right: selectedPath,
    };
  }

  if (base === "piston" || stem === "piston_top_sticky") {
    const side = pick(["piston_side"]);
    const top =
      stem === "piston_top_sticky"
        ? selectedPath
        : pick(["piston_top"], side);
    return {
      top,
      bottom: pick(["piston_bottom"], side),
      front: side,
      back: side,
      left: side,
      right: side,
    };
  }

  if (base === "observer") {
    const side = pick(["observer_side"]);
    const top = pick(["observer_top"], side);
    return {
      top,
      bottom: top,
      front: pick(["observer_front"], side),
      back: pick(["observer_back"], side),
      left: side,
      right: side,
    };
  }

  if (base === "carved_pumpkin" || base === "jack_o_lantern") {
    const side = pick(["pumpkin_side"]);
    const top = pick(["pumpkin_top"], side);
    return {
      top,
      bottom: top,
      front: selectedPath,
      back: side,
      left: side,
      right: side,
    };
  }

  if (base === "pumpkin" || base === "melon") {
    const side = pick([`${base}_side`]);
    const top = pick([`${base}_top`], side);
    return {
      top,
      bottom: top,
      front: side,
      back: side,
      left: side,
      right: side,
    };
  }

  if (base === "jukebox" || base === "note_block") {
    const side = pick([`${base}_side`, base]);
    return {
      top: pick([`${base}_top`, base], side),
      bottom: side,
      front: side,
      back: side,
      left: side,
      right: side,
    };
  }

  if (base === "enchanting_table") {
    const side = pick(["enchanting_table_side"]);
    return {
      top: pick(["enchanting_table_top"], side),
      bottom: pick(["enchanting_table_bottom", "obsidian"], side),
      front: side,
      back: side,
      left: side,
      right: side,
    };
  }

  // 일반 접미사 자동 매칭 (_top, _bottom, _front, _back, _side, _end)
  // _on / _off / _lit / _unlit 상태 텍스처(예: redstone_lamp_on, repeater_on, redstone_torch_off)는
  // 전용 _side/_top이 없으면 반대 상태(redstone_lamp)로 덮이지 않고 현재 선택한 상태 텍스처를 그대로 사용
  const isStateVariant = /_(on|off|lit|unlit)$/i.test(stem);
  const side = pick(
    isStateVariant ? [`${stem}_side`, `${base}_side`] : [`${base}_side`, base],
    selectedPath
  );
  const top = pick([`${stem}_top`, `${base}_top`, `${base}_end`], side);
  const bottom = pick([`${stem}_bottom`, `${base}_bottom`, `${base}_end`], top);
  const front = stem.includes("_front")
    ? selectedPath
    : pick([`${base}_front`], side);
  const back = stem.includes("_back")
    ? selectedPath
    : pick([`${base}_back`], side);

  return {
    top,
    bottom,
    front,
    back,
    left: side,
    right: side,
  };
}

export async function loadBlockFaceImages(
  facePaths: BlockFacePaths,
  selectedPath: string,
  livePreviewUrl: string | null,
  zip: JSZip | null,
  modified: Map<string, Blob>
): Promise<BlockFaceImages> {
  const uniquePaths = Array.from(new Set(Object.values(facePaths)));
  const imageCache = new Map<string, HTMLImageElement>();

  await Promise.all(
    uniquePaths.map(async (path) => {
      if (path === selectedPath && livePreviewUrl) {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("실시간 미리보기 이미지 로드 실패"));
          img.src = livePreviewUrl;
        });
        imageCache.set(path, img);
        return;
      }

      const blob =
        modified.get(path) ?? (zip ? await zip.file(path)?.async("blob") : undefined);

      if (blob) {
        const img = await loadImageFromBlob(blob);
        imageCache.set(path, img);
      }
    })
  );

  const fallback =
    imageCache.get(selectedPath) ?? Array.from(imageCache.values())[0];

  if (!fallback) {
    throw new Error("블록 면 텍스처를 불러올 수 없습니다.");
  }

  return {
    top: imageCache.get(facePaths.top) ?? fallback,
    bottom: imageCache.get(facePaths.bottom) ?? fallback,
    front: imageCache.get(facePaths.front) ?? fallback,
    back: imageCache.get(facePaths.back) ?? fallback,
    left: imageCache.get(facePaths.left) ?? fallback,
    right: imageCache.get(facePaths.right) ?? fallback,
  };
}

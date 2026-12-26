import JSZip from "jszip";
import {
  applyPackMcmetaEdits,
  readPackMcmeta,
  type PackMcmetaEdits,
} from "@/lib/pack-mcmeta";
import { DEFAULT_PACK_FORMAT } from "@/lib/pack-versions";
import type { FileTreeNode, ResourcePackMeta } from "@/types/editor";

const FIRST_SPRITE_OBJECT_FORMAT = 84; // 26.1+ (glass / redstone models use { sprite, force_translucent })
const FIRST_SHADE_OVERRIDE_FORMAT = 88; // 26.2+ (element shade_direction_override)
const LAST_PLURAL_TEXTURE_FORMAT = 3; // 1.6.1-1.12.2 (textures/blocks, textures/items)

export interface ParsedResourcePack {
  zip: JSZip;
  meta: ResourcePackMeta;
  tree: FileTreeNode[];
  firstTexturePath: string | null;
}

const ALLOWED_EXTENSIONS = /\.(png|json|mcmeta)$/i;
const IGNORED_PATH_SEGMENTS = new Set(["__MACOSX", ".git"]);
const IGNORED_FILENAMES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

/**
 * FileReader를 이용해 업로드된 .zip 파일을 ArrayBuffer로 읽습니다.
 */
export function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error("파일을 ArrayBuffer 형식으로 읽지 못했습니다."));
      }
    };

    reader.onerror = () => {
      reject(reader.error ?? new Error("파일 읽기 중 오류가 발생했습니다."));
    };

    reader.readAsArrayBuffer(file);
  });
}

function isAllowedResourceFile(entryPath: string, isDir: boolean): boolean {
  if (isDir) return false;

  const segments = entryPath.split("/").filter(Boolean);
  if (segments.length === 0) return false;

  if (segments.some((segment) => IGNORED_PATH_SEGMENTS.has(segment))) {
    return false;
  }

  const fileName = segments[segments.length - 1];
  if (IGNORED_FILENAMES.has(fileName) || fileName.startsWith("._")) {
    return false;
  }

  return ALLOWED_EXTENSIONS.test(fileName);
}

function sortTreeNodes(nodes: FileTreeNode[]): FileTreeNode[] {
  nodes.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) {
      return a.isDirectory ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  for (const node of nodes) {
    if (node.children.length > 0) {
      sortTreeNodes(node.children);
    }
  }

  return nodes;
}

/**
 * JSZip 인스턴스의 .files를 순회하며 FileTreeNode 중첩 트리 구조로 파싱합니다.
 */
export function parseZipToTree(zip: JSZip): {
  tree: FileTreeNode[];
  totalFiles: number;
  textureCount: number;
  firstTexturePath: string | null;
} {
  const rootNodes: FileTreeNode[] = [];
  const nodeMap = new Map<string, FileTreeNode>();

  let totalFiles = 0;
  let textureCount = 0;

  for (const [entryPath, entry] of Object.entries(zip.files)) {
    if (!isAllowedResourceFile(entryPath, entry.dir)) {
      continue;
    }

    const segments = entryPath.split("/").filter(Boolean);
    let currentLevel = rootNodes;
    let currentPath = "";

    for (let i = 0; i < segments.length; i++) {
      const name = segments[i];
      currentPath = currentPath ? `${currentPath}/${name}` : name;
      const isLast = i === segments.length - 1;

      let node = nodeMap.get(currentPath);
      if (!node) {
        const isTexture = isLast && /\.png$/i.test(name);
        node = {
          path: isLast ? entryPath : currentPath,
          name,
          isDirectory: !isLast,
          isTexture,
          children: [],
        };

        nodeMap.set(currentPath, node);
        currentLevel.push(node);

        if (isLast) {
          totalFiles += 1;
          if (isTexture) {
            textureCount += 1;
          }
        }
      }

      currentLevel = node.children;
    }
  }

  const sortedTree = sortTreeNodes(rootNodes);
  const firstTexturePath = findFirstTexturePath(sortedTree);

  return {
    tree: sortedTree,
    totalFiles,
    textureCount,
    firstTexturePath,
  };
}

function findFirstTexturePath(nodes: FileTreeNode[]): string | null {
  for (const node of nodes) {
    if (!node.isDirectory && node.isTexture) {
      return node.path;
    }
    if (node.isDirectory) {
      const found = findFirstTexturePath(node.children);
      if (found) return found;
    }
  }
  return null;
}

function findPackMcmetaEntry(zip: JSZip): JSZip.JSZipObject | undefined {
  return (
    zip.files["pack.mcmeta"] ??
    Object.values(zip.files).find(
      (entry) => !entry.dir && /(^|\/)pack\.mcmeta$/i.test(entry.name)
    )
  );
}

/**
 * ArrayBuffer 형태의 .zip 데이터를 메모리에서 압축 해제하고 파일 트리와 메타데이터를 반환합니다.
 */
export async function parseResourcePackArrayBuffer(
  buffer: ArrayBuffer,
  fileName: string
): Promise<ParsedResourcePack> {
  const zip = await JSZip.loadAsync(buffer);
  const { tree, totalFiles, textureCount, firstTexturePath } =
    parseZipToTree(zip);

  if (totalFiles === 0) {
    throw new Error(
      "유효한 리소스팩 파일(.png, .json, .mcmeta)을 찾지 못했습니다."
    );
  }

  const mcmetaEntry = findPackMcmetaEntry(zip);
  const mcmeta = mcmetaEntry
    ? readPackMcmeta(await mcmetaEntry.async("string"))
    : {};

  return {
    zip,
    tree,
    firstTexturePath,
    meta: {
      fileName,
      totalFiles,
      textureCount,
      packFormat: mcmeta.packFormat,
      description: mcmeta.description,
    },
  };
}

/**
 * 업로드된 .zip 리소스팩을 메모리에서 압축 해제하고 파일 트리와 메타데이터를 반환합니다.
 */
export async function parseResourcePackZip(
  file: File
): Promise<ParsedResourcePack & { source: Blob }> {
  if (!file.name.toLowerCase().endsWith(".zip")) {
    throw new Error(".zip 확장자의 리소스팩 파일만 업로드할 수 있습니다.");
  }

  const buffer = await readFileAsArrayBuffer(file);
  // 디스크의 원본 파일이 나중에 바뀌거나 지워져도 자동 저장할 수 있도록 내용을 복사
  const source = new Blob([buffer], { type: "application/zip" });
  const parsed = await parseResourcePackArrayBuffer(buffer, file.name);
  return { ...parsed, source };
}

/**
 * 기존 파일명(.zip)에 접미사를 붙여 내보내기 파일명을 생성합니다.
 */
export function buildEditedZipFileName(
  originalFileName: string,
  onlyModified = false
): string {
  const suffix = onlyModified ? "_changes.zip" : "_edited.zip";
  return `${originalFileName.replace(/\.zip$/i, "")}${suffix}`;
}

export interface ExportResourcePackOptions {
  mcmetaEdits?: PackMcmetaEdits;
  /** 수정한 텍스처와 팩이 동작하는 데 필요한 파일만 포함 */
  onlyModified?: boolean;
  /** 기본 바닐라 팩에서 미리보기용으로 포함된 models/block/*.json은 내보내기에서 제외 */
  excludeVanillaModels?: boolean;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBlockModelJsonPath(entryPath: string): boolean {
  return /(^|\/)assets\/[^/]+\/models\/block\/.*\.json$/i.test(entryPath);
}

/**
 * 26.1+(format >= 84)에서 도입된 { sprite, force_translucent } 텍스처 객체와
 * 26.2+(format >= 88)의 shade_direction_override를 이전 마인크래프트 버전용 문법으로 변환합니다.
 */
export function sanitizeBlockModelJsonForFormat(
  raw: string,
  targetFormat: number
): string {
  if (targetFormat >= FIRST_SHADE_OVERRIDE_FORMAT) {
    return raw;
  }
  if (!/sprite|shade_direction_override/.test(raw)) {
    return raw;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ""));
  } catch {
    return raw;
  }
  if (!isObjectRecord(parsed)) {
    return raw;
  }

  let modified = false;
  const next: Record<string, unknown> = { ...parsed };

  if (
    targetFormat < FIRST_SPRITE_OBJECT_FORMAT &&
    isObjectRecord(parsed.textures)
  ) {
    const nextTextures: Record<string, unknown> = { ...parsed.textures };
    for (const [key, val] of Object.entries(parsed.textures)) {
      if (isObjectRecord(val) && typeof val.sprite === "string") {
        nextTextures[key] = val.sprite;
        modified = true;
      }
    }
    if (modified) {
      next.textures = nextTextures;
    }
  }

  if (
    targetFormat < FIRST_SHADE_OVERRIDE_FORMAT &&
    Array.isArray(parsed.elements)
  ) {
    let elementsChanged = false;
    const nextElements = parsed.elements.map((el) => {
      if (isObjectRecord(el) && "shade_direction_override" in el) {
        const rest = { ...el };
        delete rest.shade_direction_override;
        elementsChanged = true;
        return rest;
      }
      return el;
    });
    if (elementsChanged) {
      next.elements = nextElements;
      modified = true;
    }
  }

  return modified ? JSON.stringify(next, null, 2) : raw;
}

/**
 * 1.12.2 이하(pack_format <= 3)로 내보낼 때 현대 텍스처 경로(block/ · item/)를
 * 구버전 폴더(blocks/ · items/)와 유리 파일명 규칙으로 변환합니다.
 */
export function mapTexturePathForFormat(
  entryPath: string,
  targetFormat: number,
  preserveExistingLegacy = false
): string {
  if (targetFormat > LAST_PLURAL_TEXTURE_FORMAT || preserveExistingLegacy) {
    return entryPath;
  }
  const match = entryPath.match(
    /^(.*assets\/minecraft\/textures\/)(block|item)\/(.+)$/i
  );
  if (!match) {
    return entryPath;
  }

  const prefix = match[1];
  const group = match[2].toLowerCase();
  const rest = match[3];
  if (group === "item") {
    return `${prefix}items/${rest}`;
  }

  const glassMatch = rest.match(
    /^([a-z_]+)_stained_glass(_pane_top)?\.png(\.mcmeta)?$/i
  );
  if (glassMatch) {
    const rawColor = glassMatch[1].toLowerCase();
    const legacyColor = rawColor === "light_gray" ? "silver" : rawColor;
    const paneSuffix = glassMatch[2] ?? "";
    const mcmetaSuffix = glassMatch[3] ?? "";
    return `${prefix}blocks/glass${paneSuffix}_${legacyColor}.png${mcmetaSuffix}`;
  }

  return `${prefix}blocks/${rest}`;
}

/**
 * 수정된 텍스처와 pack.mcmeta 변경을 반영한 새 .zip Blob을 만듭니다.
 * 원본 복원이 가능하도록 zipInstance는 변경하지 않습니다.
 */
export async function exportResourcePackZip(
  zipInstance: JSZip,
  modifiedTextures: Map<string, Blob>,
  {
    mcmetaEdits = {},
    onlyModified = false,
    excludeVanillaModels = false,
  }: ExportResourcePackOptions = {}
): Promise<Blob> {
  const output = new JSZip();
  const mcmetaEntry = findPackMcmetaEntry(zipInstance);
  const mcmetaPath = mcmetaEntry?.name ?? "pack.mcmeta";
  const mcmetaRaw = mcmetaEntry ? await mcmetaEntry.async("string") : null;
  const nextMcmeta = applyPackMcmetaEdits(mcmetaRaw, mcmetaEdits);
  const targetFormat =
    readPackMcmeta(nextMcmeta).packFormat ?? DEFAULT_PACK_FORMAT;
  const hasLegacyBlocksFolder = Object.keys(zipInstance.files).some((name) =>
    /(^|\/)assets\/minecraft\/textures\/blocks\//i.test(name)
  );

  if (onlyModified) {
    const packRoot = mcmetaPath.slice(0, -"pack.mcmeta".length);
    const packPngEntry = zipInstance.files[`${packRoot}pack.png`];
    if (packPngEntry && !packPngEntry.dir) {
      output.files[`${packRoot}pack.png`] = packPngEntry;
    }

    for (const texPath of modifiedTextures.keys()) {
      const companionPath = `${texPath}.mcmeta`;
      const companionEntry = zipInstance.files[companionPath];
      if (companionEntry && !companionEntry.dir) {
        const mappedCompanion = mapTexturePathForFormat(
          companionPath,
          targetFormat,
          hasLegacyBlocksFolder
        );
        if (mappedCompanion === companionPath) {
          output.files[companionPath] = companionEntry;
        } else {
          output.file(mappedCompanion, await companionEntry.async("uint8array"));
        }
      }
    }
  } else {
    for (const [entryPath, entry] of Object.entries(zipInstance.files)) {
      if (
        excludeVanillaModels &&
        (/(^|\/)assets\/[^/]+\/models\/block\/?$/i.test(entryPath) ||
          isBlockModelJsonPath(entryPath))
      ) {
        continue;
      }

      if (entry.dir) {
        if (
          targetFormat <= LAST_PLURAL_TEXTURE_FORMAT &&
          !hasLegacyBlocksFolder &&
          /(^|\/)assets\/minecraft\/textures\/(block|item)\/?$/i.test(entryPath)
        ) {
          continue;
        }
        output.files[entryPath] = entry;
        continue;
      }

      if (
        !excludeVanillaModels &&
        targetFormat < FIRST_SHADE_OVERRIDE_FORMAT &&
        isBlockModelJsonPath(entryPath)
      ) {
        const raw = await entry.async("string");
        const sanitized = sanitizeBlockModelJsonForFormat(raw, targetFormat);
        if (sanitized !== raw) {
          output.file(entryPath, sanitized);
          continue;
        }
      }

      const mappedPath = mapTexturePathForFormat(
        entryPath,
        targetFormat,
        hasLegacyBlocksFolder
      );
      if (mappedPath !== entryPath) {
        output.file(mappedPath, await entry.async("uint8array"));
      } else {
        output.files[entryPath] = entry;
      }
    }
  }

  output.file(mcmetaPath, nextMcmeta);
  for (const [path, blob] of modifiedTextures.entries()) {
    const mappedPath = mapTexturePathForFormat(
      path,
      targetFormat,
      hasLegacyBlocksFolder
    );
    output.file(mappedPath, blob);
  }

  return output.generateAsync({
    type: "blob",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

/**
 * Blob 객체를 브라우저 다운로드로 트리거합니다.
 */
export function downloadZipBlob(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = "none";

  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1000);
}

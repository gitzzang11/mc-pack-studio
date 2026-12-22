import { DEFAULT_PACK_FORMAT } from "@/lib/pack-versions";

/** 이 번호부터 pack_format 대신 min_format / max_format이 필수 (1.21.9, 25w31a) */
const FIRST_RANGE_FORMAT = 65;

export interface PackMcmetaEdits {
  packFormat?: number;
  description?: string;
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readMajor(value: unknown): number | undefined {
  const major = Array.isArray(value) ? value[0] : value;
  return typeof major === "number" ? major : undefined;
}

function readFormatRange(
  pack: JsonObject
): { min: number; max: number } | undefined {
  let min = readMajor(pack.min_format);
  let max = readMajor(pack.max_format);

  if (min === undefined || max === undefined) {
    const supported = pack.supported_formats;
    if (Array.isArray(supported)) {
      min = readMajor(supported[0]);
      max = readMajor(supported[1]);
    } else if (isObject(supported)) {
      min = readMajor(supported.min_inclusive);
      max = readMajor(supported.max_inclusive);
    } else {
      min = max = readMajor(supported);
    }
  }

  return min !== undefined && max !== undefined ? { min, max } : undefined;
}

/** 텍스트 컴포넌트(문자열·배열·객체)를 표시용 일반 텍스트로 변환 */
function flattenTextComponent(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(flattenTextComponent).join("");
  if (!isObject(value)) return "";
  const own =
    typeof value.text === "string"
      ? value.text
      : typeof value.fallback === "string"
        ? value.fallback
        : typeof value.translate === "string"
          ? value.translate
          : "";
  return own + flattenTextComponent(value.extra);
}

function parseRoot(raw: string): JsonObject | null {
  try {
    const parsed: unknown = JSON.parse(raw.replace(/^\uFEFF/, ""));
    return isObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function readPackMcmeta(raw: string): PackMcmetaEdits {
  const pack = parseRoot(raw)?.pack;
  if (!isObject(pack)) return {};
  return {
    packFormat: readMajor(pack.pack_format) ?? readMajor(pack.min_format),
    description:
      pack.description === undefined
        ? undefined
        : flattenTextComponent(pack.description),
  };
}

function applyTargetFormat(pack: JsonObject, format: number): void {
  const isRangeFormat = format >= FIRST_RANGE_FORMAT;
  const range = readFormatRange(pack);
  const alreadySupported =
    range !== undefined &&
    format >= range.min &&
    format <= range.max &&
    (!isRangeFormat || pack.min_format !== undefined);

  if (alreadySupported) {
    if (!isRangeFormat) pack.pack_format = format;
    return;
  }

  delete pack.supported_formats;
  delete pack.min_format;
  delete pack.max_format;
  if (isRangeFormat) {
    delete pack.pack_format;
    pack.min_format = format;
    pack.max_format = format;
  } else {
    pack.pack_format = format;
  }
}

/**
 * 사용자가 바꾼 항목만 기존 pack.mcmeta에 반영합니다.
 * 바꾸지 않은 서식 있는 설명, overlays, filter 등은 원본 그대로 유지됩니다.
 */
export function applyPackMcmetaEdits(
  raw: string | null,
  edits: PackMcmetaEdits
): string {
  const root = raw === null ? null : parseRoot(raw);
  const hasEdits =
    edits.packFormat !== undefined || edits.description !== undefined;
  if (raw !== null && !hasEdits) return raw;

  const next: JsonObject = root ?? {};
  const pack: JsonObject = isObject(next.pack) ? { ...next.pack } : {};
  const hasFormat =
    pack.pack_format !== undefined || pack.min_format !== undefined;
  if (edits.packFormat !== undefined || !hasFormat) {
    applyTargetFormat(pack, edits.packFormat ?? DEFAULT_PACK_FORMAT);
  }
  if (edits.description !== undefined || pack.description === undefined) {
    pack.description = edits.description ?? "";
  }
  next.pack = pack;
  return JSON.stringify(next, null, 2);
}

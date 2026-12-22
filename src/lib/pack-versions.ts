export interface MinecraftPackVersionPreset {
  format: number;
  version: string;
  label: string;
}

export const DEFAULT_PACK_FORMAT = 46;

// 번호는 각 릴리스 클라이언트 JAR의 version.json(pack_version) 기준
export const MINECRAFT_PACK_VERSIONS: readonly MinecraftPackVersionPreset[] = [
  { format: 104, version: "26.4 – 26.4.1", label: "26.4–26.4.1 (format 104)" },
  { format: 97, version: "26.3", label: "26.3 (format 97)" },
  { format: 88, version: "26.2", label: "26.2 (format 88)" },
  { format: 84, version: "26.1 – 26.1.2", label: "26.1–26.1.2 (format 84)" },
  { format: 75, version: "1.21.11", label: "1.21.11 (format 75)" },
  { format: 69, version: "1.21.9 – 1.21.10", label: "1.21.9–1.21.10 (format 69)" },
  { format: 64, version: "1.21.7 – 1.21.8", label: "1.21.7–1.21.8 (format 64)" },
  { format: 63, version: "1.21.6", label: "1.21.6 (format 63)" },
  { format: 55, version: "1.21.5", label: "1.21.5 (format 55)" },
  { format: 46, version: "1.21.4", label: "1.21.4 (format 46)" },
  { format: 42, version: "1.21.2 – 1.21.3", label: "1.21.2–1.21.3 (format 42)" },
  { format: 34, version: "1.21 – 1.21.1", label: "1.21–1.21.1 (format 34)" },
  { format: 32, version: "1.20.5 – 1.20.6", label: "1.20.5–1.20.6 (format 32)" },
  { format: 22, version: "1.20.3 – 1.20.4", label: "1.20.3–1.20.4 (format 22)" },
  { format: 18, version: "1.20.2", label: "1.20.2 (format 18)" },
  { format: 15, version: "1.20 – 1.20.1", label: "1.20–1.20.1 (format 15)" },
  { format: 13, version: "1.19.4", label: "1.19.4 (format 13)" },
  { format: 12, version: "1.19.3", label: "1.19.3 (format 12)" },
  { format: 9, version: "1.19 – 1.19.2", label: "1.19–1.19.2 (format 9)" },
  { format: 8, version: "1.18 – 1.18.2", label: "1.18–1.18.2 (format 8)" },
  { format: 7, version: "1.17 – 1.17.1", label: "1.17–1.17.1 (format 7)" },
  { format: 6, version: "1.16.2 – 1.16.5", label: "1.16.2–1.16.5 (format 6)" },
  { format: 5, version: "1.15 – 1.16.1", label: "1.15–1.16.1 (format 5)" },
  { format: 4, version: "1.13 – 1.14.4", label: "1.13–1.14.4 (format 4)" },
  { format: 3, version: "1.11 – 1.12.2", label: "1.11–1.12.2 (format 3)" },
  { format: 2, version: "1.9 – 1.10.2", label: "1.9–1.10.2 (format 2)" },
  { format: 1, version: "1.6.1 – 1.8.9", label: "1.6.1–1.8.9 (format 1)" },
];

export function resolveVersionLabelForFormat(format: number): string {
  const match = MINECRAFT_PACK_VERSIONS.find((v) => v.format === format);
  return match ? match.version : `format ${format}`;
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function resolveFormatForVersion(version: string): number | undefined {
  return MINECRAFT_PACK_VERSIONS.find((preset) => {
    const [from, to = from] = preset.version.split(" – ");
    return compareVersions(version, from) >= 0 && compareVersions(version, to) <= 0;
  })?.format;
}

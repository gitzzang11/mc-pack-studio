import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { BoundedCache } from "@/lib/bounded-cache";
import { isReleaseVersionId } from "@/lib/minecraft-version";

export const maxDuration = 30;

const koLangCache = new BoundedCache<Record<string, string>>(8);

interface AssetIndexJson {
  objects?: Record<string, { hash: string; size?: number }>;
}

function filterRelevantLangKeys(
  raw: Record<string, string>
): Record<string, string> {
  const filtered: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (
      typeof value === "string" &&
      (key.startsWith("block.minecraft.") ||
        key.startsWith("item.minecraft.") ||
        key.startsWith("entity.minecraft."))
    ) {
      filtered[key] = value;
    }
  }
  return filtered;
}

async function loadLocalKoLang(
  requestedVersion?: string
): Promise<Record<string, string> | null> {
  const appData = process.env.APPDATA;
  if (!appData) return null;

  const mcRoot = path.join(appData, ".minecraft");
  const assetsDir = path.join(mcRoot, "assets");
  const indexesDir = path.join(assetsDir, "indexes");
  if (!existsSync(indexesDir)) return null;

  let indexId: string | null = null;

  // 1. 요청된 버전 json에서 정확한 assetIndex.id 확인
  if (requestedVersion) {
    const versionJsonPath = path.join(
      mcRoot,
      "versions",
      requestedVersion,
      `${requestedVersion}.json`
    );
    if (existsSync(versionJsonPath)) {
      try {
        const versionMeta = JSON.parse(
          await readFile(/*turbopackIgnore: true*/ versionJsonPath, "utf8")
        ) as { assetIndex?: { id?: string } };
        if (versionMeta.assetIndex?.id) {
          indexId = versionMeta.assetIndex.id;
        }
      } catch {
        // fallback to scanning indexesDir
      }
    }
  }

  // 2. 인덱스가 없으면 가장 최신 숫자형 인덱스 선택 (예: 19.json)
  const candidateFiles: string[] = [];
  if (indexId) {
    candidateFiles.push(`${indexId}.json`);
  }

  try {
    const allIndexes = await readdir(/*turbopackIgnore: true*/ indexesDir);
    const numericSorted = allIndexes
      .filter((name) => /^\d+\.json$/i.test(name))
      .sort(
        (a, b) =>
          Number.parseInt(b, 10) - Number.parseInt(a, 10)
      );
    for (const file of numericSorted) {
      if (!candidateFiles.includes(file)) {
        candidateFiles.push(file);
      }
    }
  } catch {
    return null;
  }

  for (const indexFile of candidateFiles) {
    const fullIndexPath = path.join(indexesDir, indexFile);
    if (!existsSync(fullIndexPath)) continue;

    try {
      const indexJson = JSON.parse(
        await readFile(/*turbopackIgnore: true*/ fullIndexPath, "utf8")
      ) as AssetIndexJson;
      const entry = indexJson.objects?.["minecraft/lang/ko_kr.json"];
      if (!entry?.hash) continue;

      const objectPath = path.join(
        assetsDir,
        "objects",
        entry.hash.slice(0, 2),
        entry.hash
      );
      if (!existsSync(objectPath)) continue;

      const rawLang = JSON.parse(
        await readFile(/*turbopackIgnore: true*/ objectPath, "utf8")
      ) as Record<string, string>;
      return filterRelevantLangKeys(rawLang);
    } catch {
      continue;
    }
  }

  return null;
}

async function fetchMojangKoLang(
  requestedVersion?: string
): Promise<Record<string, string> | null> {
  try {
    const manifestRes = await fetch(
      "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
      { cache: "no-store" }
    );
    if (!manifestRes.ok) return null;

    const manifest = (await manifestRes.json()) as {
      latest: { release: string };
      versions: { id: string; url: string }[];
    };
    const targetId = requestedVersion || manifest.latest.release;
    const versionMeta = manifest.versions.find((v) => v.id === targetId);
    if (!versionMeta) return null;

    const detailRes = await fetch(versionMeta.url, { cache: "no-store" });
    if (!detailRes.ok) return null;

    const detail = (await detailRes.json()) as {
      assetIndex?: { url?: string };
    };
    if (!detail.assetIndex?.url) return null;

    const indexRes = await fetch(detail.assetIndex.url, { cache: "no-store" });
    if (!indexRes.ok) return null;

    const indexJson = (await indexRes.json()) as AssetIndexJson;
    const entry = indexJson.objects?.["minecraft/lang/ko_kr.json"];
    if (!entry?.hash) return null;

    const langRes = await fetch(
      `https://resources.download.minecraft.net/${entry.hash.slice(0, 2)}/${entry.hash}`,
      { cache: "no-store" }
    );
    if (!langRes.ok) return null;

    const rawLang = (await langRes.json()) as Record<string, string>;
    return filterRelevantLangKeys(rawLang);
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const version = request.nextUrl.searchParams.get("version") || "latest";
  if (version !== "latest" && !isReleaseVersionId(version)) {
    return NextResponse.json(
      { error: "올바르지 않은 마인크래프트 버전입니다." },
      { status: 400 }
    );
  }

  const cached = koLangCache.get(version);
  if (cached) {
    return NextResponse.json({ translations: cached });
  }

  const local = await loadLocalKoLang(
    version === "latest" ? undefined : version
  );
  if (local) {
    koLangCache.set(version, local);
    return NextResponse.json({ translations: local });
  }

  const remote = await fetchMojangKoLang(
    version === "latest" ? undefined : version
  );
  if (remote) {
    koLangCache.set(version, remote);
    return NextResponse.json({ translations: remote });
  }

  return NextResponse.json({ translations: {} });
}

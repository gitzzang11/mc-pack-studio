import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { NextRequest, NextResponse } from "next/server";

export const maxDuration = 60;

const memoryPackCache = new Map<string, Uint8Array>();

interface MojangManifest {
  latest: { release: string };
  versions: { id: string; type: string; url: string }[];
}

function getLocalVersionsDir(): string | null {
  const appData = process.env.APPDATA;
  if (!appData) return null;
  const dir = path.join(appData, ".minecraft", "versions");
  return existsSync(dir) ? dir : null;
}

function isVanillaReleaseId(name: string): boolean {
  return /^\d+\.\d+(\.\d+)?$/.test(name);
}

function compareSemverDesc(a: string, b: string): number {
  const pa = a.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pb[i] ?? 0) - (pa[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function listLocalVanillaVersions(): Promise<string[]> {
  const versionsDir = getLocalVersionsDir();
  if (!versionsDir) return [];

  try {
    const entries = await readdir(/*turbopackIgnore: true*/ versionsDir, {
      withFileTypes: true,
    });
    const installed: string[] = [];

    for (const entry of entries) {
      if (!entry.isDirectory() || !isVanillaReleaseId(entry.name)) continue;
      const jarPath = path.join(versionsDir, entry.name, `${entry.name}.jar`);
      if (existsSync(jarPath)) {
        installed.push(entry.name);
      }
    }

    return installed.sort(compareSemverDesc);
  } catch {
    return [];
  }
}

async function fetchOfficialClientJar(versionId?: string): Promise<{
  version: string;
  buffer: Buffer;
}> {
  const manifestRes = await fetch(
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
    { cache: "no-store" }
  );
  if (!manifestRes.ok) {
    throw new Error("Mojang 버전 매니페스트를 가져오지 못했습니다.");
  }

  const manifest = (await manifestRes.json()) as MojangManifest;
  const targetId = versionId || manifest.latest.release;
  const versionMeta = manifest.versions.find((v) => v.id === targetId);
  if (!versionMeta) {
    throw new Error(`Minecraft 버전(${targetId})을 찾을 수 없습니다.`);
  }

  const detailRes = await fetch(versionMeta.url, { cache: "no-store" });
  if (!detailRes.ok) {
    throw new Error(`버전 상세 정보를 가져오지 못했습니다: ${targetId}`);
  }

  const detail = (await detailRes.json()) as {
    downloads?: { client?: { url?: string } };
  };
  const clientUrl = detail.downloads?.client?.url;
  if (!clientUrl) {
    throw new Error(`클라이언트 JAR 다운로드 URL이 없습니다: ${targetId}`);
  }

  const jarRes = await fetch(clientUrl, { cache: "no-store" });
  if (!jarRes.ok) {
    throw new Error(`클라이언트 JAR 다운로드 실패: ${targetId}`);
  }

  const arrayBuffer = await jarRes.arrayBuffer();
  return { version: targetId, buffer: Buffer.from(arrayBuffer) };
}

async function buildVanillaResourcePackFromJar(
  jarBuffer: Buffer,
  fallbackVersion: string
): Promise<Uint8Array> {
  const sourceJar = await JSZip.loadAsync(jarBuffer);
  const outZip = new JSZip();

  // version.json에서 실제 pack_version.resource 추출
  let packFormat = 46;
  let versionLabel = fallbackVersion;

  const versionJsonEntry = sourceJar.file("version.json");
  if (versionJsonEntry) {
    try {
      const parsed = JSON.parse(await versionJsonEntry.async("string")) as {
        id?: string;
        pack_version?: { resource?: number };
      };
      if (typeof parsed.id === "string") versionLabel = parsed.id;
      if (typeof parsed.pack_version?.resource === "number") {
        packFormat = parsed.pack_version.resource;
      }
    } catch {
      // 기본값 유지
    }
  }

  outZip.file(
    "pack.mcmeta",
    JSON.stringify(
      {
        pack: {
          pack_format: packFormat,
          description: `Minecraft ${versionLabel} Vanilla Resource Pack`,
        },
      },
      null,
      2
    )
  );

  const packPng = sourceJar.file("pack.png");
  if (packPng) {
    outZip.file("pack.png", await packPng.async("uint8array"));
  }

  // 공식 JAR 내부의 실제 assets/minecraft/textures/** 및 models/block/*.json 추출
  const assetEntries = Object.values(sourceJar.files).filter(
    (entry) =>
      !entry.dir &&
      ((entry.name.startsWith("assets/minecraft/textures/") &&
        /\.(png|mcmeta|json)$/i.test(entry.name)) ||
        (entry.name.startsWith("assets/minecraft/models/block/") &&
          /\.json$/i.test(entry.name)))
  );

  await Promise.all(
    assetEntries.map(async (entry) => {
      const data = await entry.async("uint8array");
      outZip.file(entry.name, data);
    })
  );

  return outZip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 5 },
  });
}

async function getOrCreateVanillaPack(requestedVersion?: string): Promise<{
  version: string;
  availableVersions: string[];
  zipBytes: Uint8Array;
  source: "local-minecraft" | "mojang-official";
}> {
  const localVersions = await listLocalVanillaVersions();
  const targetVersion =
    requestedVersion && localVersions.includes(requestedVersion)
      ? requestedVersion
      : localVersions[0] ?? requestedVersion ?? "1.21.4";

  const cacheKey = `v2-${targetVersion}`;
  const cacheDir = path.join(os.tmpdir(), "craftpixel-vanilla-packs");
  const diskCachePath = path.join(cacheDir, `${cacheKey}.zip`);

  const memCached = memoryPackCache.get(cacheKey);
  if (memCached) {
    return {
      version: targetVersion,
      availableVersions: localVersions.length > 0 ? localVersions : [targetVersion],
      zipBytes: memCached,
      source: localVersions.includes(targetVersion)
        ? "local-minecraft"
        : "mojang-official",
    };
  }

  if (existsSync(diskCachePath)) {
    const cachedBuf = await readFile(diskCachePath);
    const bytes = new Uint8Array(cachedBuf);
    memoryPackCache.set(cacheKey, bytes);
    return {
      version: targetVersion,
      availableVersions: localVersions.length > 0 ? localVersions : [targetVersion],
      zipBytes: bytes,
      source: localVersions.includes(targetVersion)
        ? "local-minecraft"
        : "mojang-official",
    };
  }

  const versionsDir = getLocalVersionsDir();
  const localJarPath = versionsDir
    ? path.join(versionsDir, targetVersion, `${targetVersion}.jar`)
    : null;

  let jarBuffer: Buffer;
  let resolvedVersion = targetVersion;
  let source: "local-minecraft" | "mojang-official";

  if (localJarPath && existsSync(localJarPath)) {
    jarBuffer = await readFile(localJarPath);
    source = "local-minecraft";
  } else {
    const downloaded = await fetchOfficialClientJar(requestedVersion);
    jarBuffer = downloaded.buffer;
    resolvedVersion = downloaded.version;
    source = "mojang-official";
  }

  const zipBytes = await buildVanillaResourcePackFromJar(
    jarBuffer,
    resolvedVersion
  );

  memoryPackCache.set(`v2-${resolvedVersion}`, zipBytes);
  try {
    await mkdir(cacheDir, { recursive: true });
    await writeFile(path.join(cacheDir, `v2-${resolvedVersion}.zip`), zipBytes);
  } catch {
    // 디스크 캐시 실패는 치명적이지 않으므로 무시
  }

  return {
    version: resolvedVersion,
    availableVersions:
      localVersions.length > 0 ? localVersions : [resolvedVersion],
    zipBytes,
    source,
  };
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const listOnly = searchParams.get("list") === "1";

    if (listOnly) {
      const localVersions = await listLocalVanillaVersions();
      return NextResponse.json({
        versions: localVersions,
        defaultVersion: localVersions[0] ?? null,
      });
    }

    const requestedVersion = searchParams.get("version") || undefined;
    const result = await getOrCreateVanillaPack(requestedVersion);
    const responseBody = new Blob([Uint8Array.from(result.zipBytes)], {
      type: "application/zip",
    });

    return new NextResponse(responseBody, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "X-Minecraft-Version": result.version,
        "X-Minecraft-Source": result.source,
        "X-Available-Versions": result.availableVersions.join(","),
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "기본 마인크래프트 리소스팩을 불러오지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

import {
  parseResourcePackArrayBuffer,
  type ParsedResourcePack,
} from "@/lib/zip-handler";

export interface LoadedVanillaPack extends ParsedResourcePack {
  version: string;
  availableVersions: string[];
  source: "local-minecraft" | "mojang-official";
}

/**
 * 서버(/api/vanilla-pack)를 통해 실제 마인크래프트 클라이언트(.jar)에서
 * 추출한 공식 바닐라 리소스팩(.zip)을 불러옵니다.
 */
export async function fetchRealVanillaResourcePack(
  version?: string
): Promise<LoadedVanillaPack> {
  const query = version
    ? `?v=2&version=${encodeURIComponent(version)}`
    : "?v=2";
  const response = await fetch(`/api/vanilla-pack${query}`);

  if (!response.ok) {
    let errorMessage = "실제 마인크래프트 기본 리소스팩을 불러오지 못했습니다.";
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload.error) errorMessage = payload.error;
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(errorMessage);
  }

  const resolvedVersion =
    response.headers.get("X-Minecraft-Version") ?? version ?? "vanilla";
  const sourceHeader = response.headers.get("X-Minecraft-Source");
  const source: "local-minecraft" | "mojang-official" =
    sourceHeader === "mojang-official" ? "mojang-official" : "local-minecraft";
  const availableHeader = response.headers.get("X-Available-Versions") ?? "";
  const availableVersions = availableHeader
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

  const buffer = await response.arrayBuffer();
  const parsed = await parseResourcePackArrayBuffer(
    buffer,
    `minecraft-${resolvedVersion}-vanilla.zip`
  );

  const preferredStarter =
    parsed.zip.files["assets/minecraft/textures/block/grass_block_side.png"]
      ? "assets/minecraft/textures/block/grass_block_side.png"
      : parsed.firstTexturePath;

  return {
    ...parsed,
    firstTexturePath: preferredStarter,
    version: resolvedVersion,
    availableVersions:
      availableVersions.length > 0 ? availableVersions : [resolvedVersion],
    source,
  };
}

import type JSZip from "jszip";
import type { ResolvedModelQuad } from "@/lib/block-model-resolver";

export interface BoxParams {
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

export const FACE_SHADES = {
  up: 1.0,
  front: 0.9,
  back: 0.82,
  left: 0.76,
  right: 0.76,
  down: 0.58,
};

export function rotatePointEuler(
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

export function addMinecraftBox(
  quads: ResolvedModelQuad[],
  box: BoxParams,
  yCenterMc: number,
  worldScale: number
): void {
  const inf = box.inflate ?? 0;
  const [ox, oy, oz] = box.origin;
  const [dx, dy, dz] = box.size;
  const [u, v] = box.uv;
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

export function findFirstExisting(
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

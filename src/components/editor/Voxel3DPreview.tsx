"use client";

import { useEffect, useRef } from "react";
import type JSZip from "jszip";
import {
  resolveBlockModelGeometry,
  type ResolvedModelQuad,
} from "@/lib/block-model-resolver";
import {
  buildEntityModel,
  buildEquippedWearableModel,
  type WearableInfo,
} from "@/lib/entity-model-builder";

export type VoxelPreviewKind = "block" | "item" | "equipped" | "entity";

interface Voxel3DPreviewProps {
  kind: VoxelPreviewKind;
  selectedPath: string;
  livePreviewUrl: string;
  zipInstance: JSZip | null;
  vanillaZipInstance?: JSZip | null;
  modifiedTextures: Map<string, Blob>;
  wearableInfo: WearableInfo | null;
  rotation: { x: number; y: number };
  biomeTintEnabled: boolean;
  zoomFactor?: number;
  canvasResolution?: number;
  className?: string;
  onModelResolved?: (info: { modelName: string; hasBiomeTint: boolean }) => void;
}

const BLOCK_VERT_SHADER = `
  attribute vec3 aPosition;
  attribute vec2 aTexCoord;
  uniform mat4 uMatrix;
  varying vec2 vTexCoord;
  void main() {
    gl_Position = uMatrix * vec4(aPosition, 1.0);
    vTexCoord = aTexCoord;
  }
`;

const BLOCK_FRAG_SHADER = `
  precision mediump float;
  uniform sampler2D uSampler;
  uniform float uShade;
  uniform vec3 uTint;
  varying vec2 vTexCoord;
  void main() {
    vec4 tex = texture2D(uSampler, vTexCoord);
    if (tex.a < 0.02) discard;
    gl_FragColor = vec4(tex.rgb * uShade * uTint, tex.a);
  }
`;

const ITEM_VERT_SHADER = `
  attribute vec3 aPosition;
  attribute vec4 aColor;
  uniform mat4 uMatrix;
  varying vec4 vColor;
  void main() {
    gl_Position = uMatrix * vec4(aPosition, 1.0);
    vColor = aColor;
  }
`;

const ITEM_FRAG_SHADER = `
  precision mediump float;
  varying vec4 vColor;
  void main() {
    gl_FragColor = vColor;
  }
`;

function compileProgram(
  gl: WebGLRenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram {
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error("WebGL 셰이더 생성 실패");
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const info = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`WebGL 셰이더 컴파일 오류: ${info}`);
    }
    return shader;
  };

  const vs = compile(gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  if (!program) throw new Error("WebGL 프로그램 생성 실패");

  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`WebGL 링크 오류: ${info}`);
  }

  return program;
}

function multiplyMat4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function createMvpMatrix(
  rotXDeg: number,
  rotYDeg: number,
  distance: number
): Float32Array {
  const aspect = 1;
  const fov = (36 * Math.PI) / 180;
  const near = 0.1;
  const far = 20;
  const f = 1 / Math.tan(fov / 2);

  const proj = new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) / (near - far), -1,
    0, 0, (2 * far * near) / (near - far), 0,
  ]);

  const trans = new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, -distance, 1,
  ]);

  const rx = (rotXDeg * Math.PI) / 180;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const rotX = new Float32Array([
    1, 0, 0, 0,
    0, cx, sx, 0,
    0, -sx, cx, 0,
    0, 0, 0, 1,
  ]);

  const ry = (rotYDeg * Math.PI) / 180;
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const rotY = new Float32Array([
    cy, 0, -sy, 0,
    0, 1, 0, 0,
    sy, 0, cy, 0,
    0, 0, 0, 1,
  ]);

  return multiplyMat4(proj, multiplyMat4(trans, multiplyMat4(rotX, rotY)));
}

function hasPartialAlpha(img: HTMLImageElement): boolean {
  const w = Math.min(64, img.naturalWidth || img.width || 0);
  const h = Math.min(64, img.naturalHeight || img.height || 0);
  if (w <= 0 || h <= 0) return false;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i];
    if (a >= 8 && a <= 245) return true;
  }
  return false;
}

function uploadTextureForPreview(
  gl: WebGLRenderingContext,
  img: HTMLImageElement
): WebGLTexture {
  const tex = gl.createTexture();
  if (!tex) throw new Error("WebGL 텍스처 생성 실패");
  const isHd = (img.naturalWidth || img.width) >= 128 || (img.naturalHeight || img.height) >= 128;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MIN_FILTER,
    isHd ? gl.LINEAR : gl.NEAREST
  );
  gl.texParameteri(
    gl.TEXTURE_2D,
    gl.TEXTURE_MAG_FILTER,
    isHd ? gl.LINEAR : gl.NEAREST
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  return tex;
}

/**
 * 마인크래프트 인게임 ItemModelGenerator 방식으로 2D 픽셀을 1픽셀 두께의 3D 복셀 메시로 압출합니다.
 */
function buildExtrudedItemMesh(img: HTMLImageElement): {
  vertices: Float32Array;
  vertexCount: number;
} {
  const srcWidth = img.naturalWidth || img.width || 16;
  const srcFullHeight = img.naturalHeight || img.height || 16;
  const srcHeight = srcFullHeight > srcWidth ? srcWidth : srcFullHeight;

  // 128x128 / 256x256 고해상도 아이템도 WebGL 프리즈 없이 즉시 렌더링되도록 3D 복셀 메시 샘플링 상한을 64x64로 유지
  const maxSampleDim = 64;
  const scaleFactor =
    Math.max(srcWidth, srcHeight) > maxSampleDim
      ? maxSampleDim / Math.max(srcWidth, srcHeight)
      : 1;
  const width = Math.max(1, Math.round(srcWidth * scaleFactor));
  const height = Math.max(1, Math.round(srcHeight * scaleFactor));

  const offscreen = document.createElement("canvas");
  offscreen.width = width;
  offscreen.height = height;
  const ctx = offscreen.getContext("2d");
  if (!ctx) return { vertices: new Float32Array(0), vertexCount: 0 };

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, srcWidth, srcHeight, 0, 0, width, height);
  const pixels = ctx.getImageData(0, 0, width, height).data;

  const maxDim = Math.max(width, height);
  const step = 1 / maxDim;
  const halfDepth = step * 0.55;
  const ox = (width * step) / 2;
  const oy = (height * step) / 2;

  const isOpaque = (px: number, py: number) => {
    if (px < 0 || py < 0 || px >= width || py >= height) return false;
    return pixels[(py * width + px) * 4 + 3] > 20;
  };

  const verts: number[] = [];
  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    r: number,
    g: number,
    b: number,
    a: number,
    shade: number
  ) => {
    const cr = r * shade;
    const cg = g * shade;
    const cb = b * shade;
    verts.push(
      p0[0], p0[1], p0[2], cr, cg, cb, a,
      p1[0], p1[1], p1[2], cr, cg, cb, a,
      p2[0], p2[1], p2[2], cr, cg, cb, a,
      p0[0], p0[1], p0[2], cr, cg, cb, a,
      p2[0], p2[1], p2[2], cr, cg, cb, a,
      p3[0], p3[1], p3[2], cr, cg, cb, a
    );
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const alphaByte = pixels[idx + 3];
      if (alphaByte <= 20) continue;

      const r = pixels[idx] / 255;
      const g = pixels[idx + 1] / 255;
      const b = pixels[idx + 2] / 255;
      const a = alphaByte / 255;

      const x0 = x * step - ox;
      const x1 = (x + 1) * step - ox;
      const y1 = oy - y * step;
      const y0 = oy - (y + 1) * step;
      const zF = halfDepth;
      const zB = -halfDepth;

      pushQuad([x0, y1, zF], [x0, y0, zF], [x1, y0, zF], [x1, y1, zF], r, g, b, a, 1.0);
      pushQuad([x1, y1, zB], [x1, y0, zB], [x0, y0, zB], [x0, y1, zB], r, g, b, a, 0.85);

      if (!isOpaque(x, y - 1)) {
        pushQuad([x0, y1, zB], [x0, y1, zF], [x1, y1, zF], [x1, y1, zB], r, g, b, a, 0.94);
      }
      if (!isOpaque(x, y + 1)) {
        pushQuad([x0, y0, zF], [x0, y0, zB], [x1, y0, zB], [x1, y0, zF], r, g, b, a, 0.62);
      }
      if (!isOpaque(x - 1, y)) {
        pushQuad([x0, y1, zB], [x0, y0, zB], [x0, y0, zF], [x0, y1, zF], r, g, b, a, 0.76);
      }
      if (!isOpaque(x + 1, y)) {
        pushQuad([x1, y1, zF], [x1, y0, zF], [x1, y0, zB], [x1, y1, zB], r, g, b, a, 0.78);
      }
    }
  }

  return {
    vertices: new Float32Array(verts),
    vertexCount: verts.length / 7,
  };
}

export function Voxel3DPreview({
  kind,
  selectedPath,
  livePreviewUrl,
  zipInstance,
  vanillaZipInstance = null,
  modifiedTextures,
  wearableInfo,
  rotation,
  biomeTintEnabled,
  zoomFactor = 1,
  canvasResolution = 240,
  className,
  onModelResolved,
}: Voxel3DPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef(rotation);
  const biomeTintRef = useRef(biomeTintEnabled);
  const zoomFactorRef = useRef(zoomFactor);
  const renderSceneRef = useRef<(() => void) | null>(null);
  const onModelResolvedRef = useRef(onModelResolved);

  useEffect(() => {
    onModelResolvedRef.current = onModelResolved;
  }, [onModelResolved]);

  useEffect(() => {
    biomeTintRef.current = biomeTintEnabled;
    renderSceneRef.current?.();
  }, [biomeTintEnabled]);

  useEffect(() => {
    zoomFactorRef.current = zoomFactor;
    renderSceneRef.current?.();
  }, [zoomFactor]);

  useEffect(() => {
    rotationRef.current = rotation;
    renderSceneRef.current?.();
  }, [rotation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      premultipliedAlpha: false,
    });
    if (!gl) return;

    let cancelled = false;
    const texturesToDispose: WebGLTexture[] = [];
    const buffersToDispose: WebGLBuffer[] = [];
    let programToDispose: WebGLProgram | null = null;

    const setupTexturedQuads = (
      quads: ResolvedModelQuad[],
      texturesMap: Map<string, HTMLImageElement>,
      distance: number
    ) => {
      const program = compileProgram(gl, BLOCK_VERT_SHADER, BLOCK_FRAG_SHADER);
      programToDispose = program;

      const glTextures = new Map<string, WebGLTexture>();
      const translucentPaths = new Set<string>();
      for (const [path, img] of texturesMap.entries()) {
        const tex = uploadTextureForPreview(gl, img);
        texturesToDispose.push(tex);
        glTextures.set(path, tex);
        if (hasPartialAlpha(img)) {
          translucentPaths.add(path);
        }
      }

      const fallbackTex = Array.from(glTextures.values())[0];
      if (!fallbackTex) return;

      const preparedQuads = quads.map((quad) => {
        const [p0, p1, p2, p3] = quad.corners;
        const [uv0, uv1, uv2, uv3] = quad.uvs;
        const data = new Float32Array([
          ...p0, ...uv0,
          ...p1, ...uv1,
          ...p2, ...uv2,
          ...p0, ...uv0,
          ...p2, ...uv2,
          ...p3, ...uv3,
        ]);
        const buf = gl.createBuffer();
        if (!buf) throw new Error("WebGL 버퍼 생성 실패");
        buffersToDispose.push(buf);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

        return {
          buf,
          tex: glTextures.get(quad.texturePath) ?? fallbackTex,
          shade: quad.shade,
          tint: quad.tint,
          isTranslucent: translucentPaths.has(quad.texturePath),
          cx: (p0[0] + p1[0] + p2[0] + p3[0]) * 0.25,
          cy: (p0[1] + p1[1] + p2[1] + p3[1]) * 0.25,
          cz: (p0[2] + p1[2] + p2[2] + p3[2]) * 0.25,
        };
      });

      const posLoc = gl.getAttribLocation(program, "aPosition");
      const uvLoc = gl.getAttribLocation(program, "aTexCoord");
      const matrixLoc = gl.getUniformLocation(program, "uMatrix");
      const shadeLoc = gl.getUniformLocation(program, "uShade");
      const tintLoc = gl.getUniformLocation(program, "uTint");
      const samplerLoc = gl.getUniformLocation(program, "uSampler");

      const draw = () => {
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.disable(gl.CULL_FACE);
        gl.useProgram(program);

        const mvp = createMvpMatrix(
          rotationRef.current.x,
          rotationRef.current.y,
          distance / Math.max(0.5, Math.min(2.5, zoomFactorRef.current))
        );
        gl.uniformMatrix4fv(matrixLoc, false, mvp);
        gl.uniform1i(samplerLoc, 0);

        const useBiomeTint = biomeTintRef.current;
        const stride = 5 * 4;

        const drawQuadItem = (quad: (typeof preparedQuads)[number]) => {
          gl.bindBuffer(gl.ARRAY_BUFFER, quad.buf);
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, stride, 0);
          gl.enableVertexAttribArray(uvLoc);
          gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, stride, 3 * 4);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, quad.tex);
          gl.uniform1f(shadeLoc, quad.shade);
          if (useBiomeTint && quad.tint) {
            gl.uniform3f(tintLoc, quad.tint[0], quad.tint[1], quad.tint[2]);
          } else {
            gl.uniform3f(tintLoc, 1.0, 1.0, 1.0);
          }
          gl.drawArrays(gl.TRIANGLES, 0, 6);
        };

        const opaqueQuads: (typeof preparedQuads)[number][] = [];
        const translucentQuads: { quad: (typeof preparedQuads)[number]; ndcZ: number }[] = [];

        for (const quad of preparedQuads) {
          if (!quad.isTranslucent) {
            opaqueQuads.push(quad);
          } else {
            const clipZ =
              mvp[2] * quad.cx + mvp[6] * quad.cy + mvp[10] * quad.cz + mvp[14];
            const clipW =
              mvp[3] * quad.cx + mvp[7] * quad.cy + mvp[11] * quad.cz + mvp[15];
            const ndcZ = Math.abs(clipW) > 1e-5 ? clipZ / clipW : clipZ;
            translucentQuads.push({ quad, ndcZ });
          }
        }

        // 1) 불투명 / 컷아웃 면 먼저 depth write 활성화로 렌더링
        gl.depthMask(true);
        gl.blendFuncSeparate(
          gl.SRC_ALPHA,
          gl.ONE_MINUS_SRC_ALPHA,
          gl.ONE,
          gl.ONE_MINUS_SRC_ALPHA
        );
        for (const quad of opaqueQuads) {
          drawQuadItem(quad);
        }

        // 2) 색유리 등 반투명 면은 뒤 -> 앞 순으로 정렬해 뒷면 소실/깨짐 방지
        if (translucentQuads.length > 0) {
          translucentQuads.sort((a, b) => b.ndcZ - a.ndcZ);
          gl.depthMask(false);
          for (const item of translucentQuads) {
            drawQuadItem(item.quad);
          }
          gl.depthMask(true);
        }
      };

      renderSceneRef.current = draw;
      draw();
    };

    const setupAndRender = async () => {
      try {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.clearColor(0, 0, 0, 0);

      if (kind === "item") {
        onModelResolvedRef.current?.({
          modelName: "extruded_item",
          hasBiomeTint: false,
        });
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error("아이템 이미지 로드 실패"));
          img.src = livePreviewUrl;
        });
        if (cancelled) return;

        const itemW = img.naturalWidth || img.width || 16;
        const itemH = img.naturalHeight || img.height || 16;
        if (itemW >= 128 || itemH >= 128) {
          const texMap = new Map<string, HTMLImageElement>([
            [selectedPath, img],
          ]);
          const maxV = itemH >= itemW * 2 ? itemW / itemH : 1;
          const depth = 0.03;
          const hdQuads: ResolvedModelQuad[] = [
            {
              corners: [
                [-0.5, 0.5, depth],
                [-0.5, -0.5, depth],
                [0.5, -0.5, depth],
                [0.5, 0.5, depth],
              ],
              uvs: [
                [0, 0],
                [0, maxV],
                [1, maxV],
                [1, 0],
              ],
              texturePath: selectedPath,
              shade: 1.0,
              tint: null,
            },
            {
              corners: [
                [0.5, 0.5, -depth],
                [0.5, -0.5, -depth],
                [-0.5, -0.5, -depth],
                [-0.5, 0.5, -depth],
              ],
              uvs: [
                [0, 0],
                [0, maxV],
                [1, maxV],
                [1, 0],
              ],
              texturePath: selectedPath,
              shade: 0.85,
              tint: null,
            },
          ];
          setupTexturedQuads(hdQuads, texMap, 2.35);
          return;
        }

        const mesh = buildExtrudedItemMesh(img);
        const program = compileProgram(gl, ITEM_VERT_SHADER, ITEM_FRAG_SHADER);
        programToDispose = program;

        const buffer = gl.createBuffer();
        if (!buffer) return;
        buffersToDispose.push(buffer);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);

        const posLoc = gl.getAttribLocation(program, "aPosition");
        const colorLoc = gl.getAttribLocation(program, "aColor");
        const matrixLoc = gl.getUniformLocation(program, "uMatrix");

        const draw = () => {
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          if (mesh.vertexCount === 0) return;
          gl.disable(gl.CULL_FACE);
          gl.useProgram(program);
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);

          const stride = 7 * 4;
          gl.enableVertexAttribArray(posLoc);
          gl.vertexAttribPointer(posLoc, 3, gl.FLOAT, false, stride, 0);
          gl.enableVertexAttribArray(colorLoc);
          gl.vertexAttribPointer(colorLoc, 4, gl.FLOAT, false, stride, 3 * 4);

          const mvp = createMvpMatrix(
            rotationRef.current.x,
            rotationRef.current.y,
            2.35 / Math.max(0.5, Math.min(2.5, zoomFactorRef.current))
          );
          gl.uniformMatrix4fv(matrixLoc, false, mvp);
          gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
        };

        renderSceneRef.current = draw;
        draw();
        return;
      }

      if (kind === "equipped" && wearableInfo) {
        const equipped = await buildEquippedWearableModel(
          wearableInfo,
          selectedPath,
          livePreviewUrl,
          zipInstance,
          modifiedTextures
        );
        if (cancelled) return;
        onModelResolvedRef.current?.({
          modelName: equipped.modelLabel,
          hasBiomeTint: false,
        });
        setupTexturedQuads(equipped.quads, equipped.textures, 2.55);
        return;
      }

      if (kind === "entity") {
        const entity = await buildEntityModel(
          selectedPath,
          livePreviewUrl,
          zipInstance,
          modifiedTextures
        );
        if (cancelled) return;
        onModelResolvedRef.current?.({
          modelName: entity.modelLabel,
          hasBiomeTint: false,
        });
        setupTexturedQuads(entity.quads, entity.textures, 2.55);
        return;
      }

      // True Minecraft Block Model JSON Geometry Mode
      const resolved = await resolveBlockModelGeometry(
        selectedPath,
        livePreviewUrl,
        zipInstance,
        modifiedTextures,
        vanillaZipInstance
      );
      if (cancelled) return;

        onModelResolvedRef.current?.({
          modelName: resolved.modelName,
          hasBiomeTint: resolved.hasBiomeTint,
        });
        setupTexturedQuads(resolved.quads, resolved.textures, 2.65);
      } catch {
        // 텍스처 전환 중 일시적 이미지 디코딩 취소 시 무시
      }
    };

    void setupAndRender();

    return () => {
      cancelled = true;
      renderSceneRef.current = null;
      for (const tex of texturesToDispose) gl.deleteTexture(tex);
      for (const buf of buffersToDispose) gl.deleteBuffer(buf);
      if (programToDispose) gl.deleteProgram(programToDispose);
    };
  }, [
    canvasResolution,
    kind,
    livePreviewUrl,
    modifiedTextures,
    selectedPath,
    vanillaZipInstance,
    wearableInfo,
    zipInstance,
  ]);

  return (
    <canvas
      ref={canvasRef}
      width={canvasResolution}
      height={canvasResolution}
      aria-label={
        kind === "equipped"
          ? "인게임 방어구 착용 3D 미리보기"
          : kind === "entity"
            ? "인게임 엔티티 3D 미리보기"
            : kind === "item"
              ? "인게임 3D 아이템 미리보기"
              : "인게임 3D 블록 모델 미리보기"
      }
      className={
        className ??
        "h-32 w-32 pointer-events-none pixelated-canvas color-critical"
      }
    />
  );
}

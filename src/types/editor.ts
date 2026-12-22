export type EditorTool =
  | "pen"
  | "eraser"
  | "fill"
  | "picker"
  | "select"
  | "transform"
  | "crop"
  | "image_import"
  | "image_add";

export type ImageImportMode = "pixelated" | "hd";

export interface ImageAdjustments {
  brightness: number;
  contrast: number;
  saturation: number;
  hue: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  smooth: boolean;
}

export const DEFAULT_IMAGE_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  hue: 0,
  scale: 1,
  offsetX: 0,
  offsetY: 0,
  rotation: 0,
  smooth: false,
};

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropAspectMode = "free" | "1:1" | "2:1";

export type LayerKind = "raster" | "smart-image";

export interface SmartImageTransform {
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
  crop: CropRect;
  smooth: boolean;
  flipX?: boolean;
  flipY?: boolean;
}

export interface EditorLayer {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  opacity: number;
  canvas?: HTMLCanvasElement;
  sourceImage?: HTMLImageElement;
  sourceUrl?: string;
  naturalWidth?: number;
  naturalHeight?: number;
  transform?: SmartImageTransform;
}

export interface LayerMeta {
  id: string;
  name: string;
  kind: LayerKind;
  visible: boolean;
  opacity: number;
  naturalWidth?: number;
  naturalHeight?: number;
  sourceUrl?: string;
  transform?: SmartImageTransform;
}

export type PackFilter = "all" | "block" | "item" | "other" | "modified";

export type SidebarBrowseMode = "category" | "tree";

export type CanvasTransformMode = "flip-h" | "flip-v" | "rotate-cw";

export type CanvasViewMode = "single" | "net";

export type BlockFaceKey =
  | "top"
  | "left"
  | "front"
  | "right"
  | "back"
  | "bottom";

export interface NetFaceSlot {
  key: BlockFaceKey;
  label: string;
  col: number;
  row: number;
  path: string;
}

export interface FileTreeNode {
  /** ZIP 내부의 전체 상대 경로 (예: assets/minecraft/textures/block/stone.png) */
  path: string;
  /** 파일 또는 폴더 이름 */
  name: string;
  /** 폴더 여부 */
  isDirectory: boolean;
  /** PNG 텍스처 파일 여부 */
  isTexture: boolean;
  /** 하위 노드 (폴더인 경우) */
  children: FileTreeNode[];
}

export interface TextureAsset {
  path: string;
  name: string;
  width: number;
  height: number;
  /** 원본 또는 수정된 PNG 데이터 (Step 3/4에서 Blob/ImageData로 연결) */
  blob: Blob;
  isModified: boolean;
}

export interface ResourcePackMeta {
  fileName: string;
  totalFiles: number;
  textureCount: number;
  packFormat?: number;
  description?: string;
}

export interface CursorPosition {
  x: number;
  y: number;
}

export interface PixelClipboardMeta {
  width: number;
  height: number;
  previewUrl: string;
  sourceName: string;
}

export interface FloatingPasteMeta {
  x: number;
  y: number;
  width: number;
  height: number;
  previewUrl: string;
  targetPath: string;
}

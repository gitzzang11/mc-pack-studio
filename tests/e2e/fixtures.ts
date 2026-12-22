import { readFile } from "node:fs/promises";
import { expect, test as base, type Page } from "@playwright/test";
import JSZip from "jszip";
import { PNG } from "pngjs";

export type Rgba = [number, number, number, number];
export const RED: Rgba = [255, 0, 0, 255];
export const BLUE: Rgba = [0, 0, 255, 255];
export const PEN = "94,158,52,255";
export const BLOCK = "assets/minecraft/textures/block/";
export const ITEM = "assets/minecraft/textures/item/";

export function png(
  width: number,
  height: number,
  colorAt: (x: number, y: number) => Rgba
): Buffer {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      image.data.set(colorAt(x, y), (y * width + x) * 4);
    }
  }
  return PNG.sync.write(image);
}

export async function packZip(
  files: Record<string, Buffer | string>,
  mcmeta: unknown = { pack: { pack_format: 46, description: "test" } }
): Promise<Buffer> {
  const zip = new JSZip();
  zip.file("pack.mcmeta", JSON.stringify(mcmeta));
  for (const [path, content] of Object.entries(files)) zip.file(path, content);
  return zip.generateAsync({ type: "nodebuffer" });
}

export const RICH_DESCRIPTION = [{ text: "My Pack", color: "gold" }];

export function customPack(): Promise<Buffer> {
  return packZip(
    {
      [`${BLOCK}aaa.png`]: png(16, 16, () => RED),
      [`${BLOCK}strip.png`]: png(16, 512, () => RED),
      [`${BLOCK}strip.png.mcmeta`]: '{"animation":{}}',
      [`${ITEM}sword.png`]: png(16, 16, (x) => (x < 8 ? RED : BLUE)),
    },
    { pack: { pack_format: 46, description: RICH_DESCRIPTION } }
  );
}

export function savedEdits(
  page: Page
): Promise<{ textures: string[]; packFormat?: number } | null> {
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open("craftpixel-studio");
        open.onsuccess = () => {
          const db = open.result;
          const request = db.transaction("session").objectStore("session").get("edits");
          request.onsuccess = () => {
            db.close();
            const edits = request.result;
            resolve(
              edits
                ? {
                    textures: Array.from(edits.textures.keys()) as string[],
                    packFormat: edits.mcmetaEdits.packFormat,
                  }
                : null
            );
          };
        };
      })
  );
}

export async function fulfillVanilla(page: Page, before?: Promise<void>) {
  const body = await packZip({
    [`${BLOCK}grass_block_side.png`]: png(16, 16, () => BLUE),
    [`${ITEM}apple.png`]: png(16, 16, () => BLUE),
  });
  await page.route("**/api/vanilla-pack**", async (route) => {
    await before;
    await route.fulfill({
      body,
      contentType: "application/zip",
      headers: {
        "X-Minecraft-Version": "1.21.4",
        "X-Minecraft-Source": "local-minecraft",
        "X-Available-Versions": "1.21.4,1.20.6",
      },
    });
  });
}

export class EditorPage {
  constructor(readonly page: Page) {}

  get canvas() {
    return this.page.locator("main canvas").first();
  }
  get undo() {
    return this.page.getByRole("button", { name: "실행 취소" });
  }
  get redo() {
    return this.page.getByRole("button", { name: "다시 실행" });
  }
  get status() {
    return this.page.locator("footer");
  }

  async open() {
    await this.page.goto("/");
    await expect(this.page.getByText("공식 기본 리소스팩 로드 완료")).toBeVisible();
  }

  async upload(buffer: Buffer, name = "custom.zip") {
    await this.page
      .locator('input[accept^=".zip"]')
      .setInputFiles({ name, mimeType: "application/zip", buffer });
  }

  async openCustomPack() {
    await this.upload(await customPack());
    await expect(this.page.getByText('"custom.zip" 로드 완료')).toBeVisible();
  }

  async select(name: string) {
    const search = this.page.locator("#texture-search");
    await search.fill(name);
    await search.blur();
    await this.page.locator("aside li button", { hasText: `${name}.png` }).first().click();
    await expect(this.status).toContainText(`${name}.png`);
    await expect(this.page.getByText("텍스처 로딩 중...")).toBeHidden();
  }

  async view(name: "단일 면" | "전개도 (6면)") {
    const button = this.page.getByRole("button", { name });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(this.page.getByText("텍스처 로딩 중...")).toBeHidden();
  }

  async clickPixel(x: number, y: number) {
    const box = (await this.canvas.boundingBox())!;
    const size = await this.canvas.evaluate((el) => {
      const canvas = el as HTMLCanvasElement;
      return { width: canvas.width, height: canvas.height };
    });
    await this.page.mouse.click(
      box.x + ((x + 0.5) * box.width) / size.width,
      box.y + ((y + 0.5) * box.height) / size.height
    );
  }

  pixel(x: number, y: number): Promise<string> {
    return this.canvas.evaluate(
      (el, [px, py]) =>
        Array.from(
          (el as HTMLCanvasElement).getContext("2d")!.getImageData(px, py, 1, 1).data
        ).join(","),
      [x, y]
    );
  }

  async expectPixel(x: number, y: number, color: string) {
    await expect.poll(() => this.pixel(x, y)).toBe(color);
  }

  async expectModified(count: number) {
    await expect(this.status).toContainText(`수정: ${count}`);
  }

  async export(onlyModified = false) {
    const download = this.page.waitForEvent("download");
    if (onlyModified) {
      await this.page.getByRole("button", { name: "내보내기 방식 선택" }).click();
      await this.page.getByRole("button", { name: /수정한 파일만 내보내기/ }).click();
    } else {
      await this.page.getByRole("button", { name: "ZIP 내보내기" }).click();
    }
    const file = await download;
    await expect(this.page.getByText("패키징 완료")).toBeVisible();
    const zip = await JSZip.loadAsync(await readFile(await file.path()));
    return { zip, name: file.suggestedFilename() };
  }
}

export async function zipImage(zip: JSZip, path: string) {
  const image = PNG.sync.read(await zip.file(path)!.async("nodebuffer"));
  return {
    size: `${image.width}x${image.height}`,
    pixel: (x: number, y: number) =>
      Array.from(
        image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)
      ).join(","),
  };
}

export const test = base.extend<{ editor: EditorPage }>({
  editor: async ({ page }, provide) => {
    await page.route("**/api/ko-lang**", (route) =>
      route.fulfill({ json: { translations: {} } })
    );
    await provide(new EditorPage(page));
  },
});

export { expect };

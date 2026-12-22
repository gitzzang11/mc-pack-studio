import {
  BLOCK,
  BLUE,
  customPack,
  expect,
  ITEM,
  PEN,
  png,
  RED,
  RICH_DESCRIPTION,
  savedEdits,
  test,
  fulfillVanilla,
  zipImage,
} from "./fixtures";

const RED_PX = RED.join(",");
const BLUE_PX = BLUE.join(",");
const CLEAR_PX = "0,0,0,0";

test.describe("편집", () => {
  test.beforeEach(async ({ editor, page }) => {
    await fulfillVanilla(page);
    await editor.open();
    await editor.openCustomPack();
  });

  test("내보낸 뒤에도 원본으로 복원되고 설명 서식이 유지된다", async ({ editor, page }) => {
    await editor.select("sword");
    await editor.clickPixel(3, 3);
    await editor.expectPixel(3, 3, PEN);
    await editor.expectModified(1);

    const first = await editor.export();
    expect((await zipImage(first.zip, `${ITEM}sword.png`)).pixel(3, 3)).toBe(PEN);
    const mcmeta = JSON.parse(await first.zip.file("pack.mcmeta")!.async("string"));
    expect(mcmeta.pack.description).toEqual(RICH_DESCRIPTION);

    await page.getByRole("button", { name: "원본 복원" }).first().click();
    await editor.expectPixel(3, 3, RED_PX);
    const second = await editor.export();
    expect((await zipImage(second.zip, `${ITEM}sword.png`)).pixel(3, 3)).toBe(RED_PX);
  });

  test("수정한 파일만 내보내면 애니메이션 정보까지 포함한다", async ({ editor }) => {
    await editor.select("strip");
    await editor.view("단일 면");
    await editor.clickPixel(3, 3);
    await editor.expectModified(1);
    const { zip, name } = await editor.export(true);
    expect(name).toBe("custom_changes.zip");
    const files = Object.values(zip.files).filter((entry) => !entry.dir);
    expect(files.map((entry) => entry.name).sort()).toEqual([
      `${BLOCK}strip.png`,
      `${BLOCK}strip.png.mcmeta`,
      "pack.mcmeta",
    ]);
  });

  test("변형 중 다른 텍스처로 가면 변형이 취소되고 원본이 유지된다", async ({ editor, page }) => {
    await editor.select("sword");
    await page.getByRole("button", { name: /변형·보정/ }).click();
    await page.getByRole("button", { name: "위치·크기·회전", exact: true }).click();
    await page.locator("#main-ft-x").fill("50");
    await editor.expectPixel(2, 2, CLEAR_PX);

    await editor.select("aaa");
    await editor.select("sword");
    await expect(page.locator("#main-ft-x")).toBeHidden();
    await editor.expectPixel(2, 2, RED_PX);
    await editor.expectModified(0);
  });

  test("변형 중 반전하면 두 작업이 함께 적용되고 한 번에 되돌아간다", async ({ editor, page }) => {
    await editor.select("sword");
    await page.getByRole("button", { name: /변형·보정/ }).click();
    await page.getByRole("button", { name: "위치·크기·회전", exact: true }).click();
    await page.locator("#main-ft-x").fill("50");
    await page.getByRole("button", { name: "좌우", exact: true }).click();
    await editor.expectPixel(2, 2, RED_PX);
    await editor.expectPixel(12, 2, CLEAR_PX);
    await editor.undo.click();
    await editor.expectPixel(2, 2, RED_PX);
    await editor.expectPixel(12, 2, BLUE_PX);
  });

  test("전개도에서 실행 취소해도 단일 면 작업을 순서대로 되돌리고 복구한다", async ({ editor }) => {
    await editor.select("aaa");
    await editor.clickPixel(17, 17);
    await editor.expectPixel(17, 17, PEN);
    await editor.view("단일 면");
    await editor.clickPixel(10, 10);
    await editor.expectPixel(10, 10, PEN);

    await editor.view("전개도 (6면)");
    await editor.undo.click();
    await editor.expectPixel(26, 26, RED_PX);
    await editor.expectPixel(17, 17, PEN);
    await editor.undo.click();
    await editor.expectPixel(17, 17, RED_PX);
    await editor.redo.click();
    await editor.redo.click();
    await editor.expectPixel(17, 17, PEN);
    await editor.expectPixel(26, 26, PEN);
  });

  test("불투명도 드래그는 기록 하나만 남기고 슬라이더에서도 되돌릴 수 있다", async ({ editor, page }) => {
    await editor.select("sword");
    await editor.clickPixel(1, 1);
    await editor.expectModified(1);

    const slider = page.locator("#active-layer-opacity");
    await slider.scrollIntoViewIfNeeded();
    const box = (await slider.boundingBox())!;
    await page.mouse.move(box.x + box.width - 6, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 40 });
    await page.mouse.up();
    await expect(slider).not.toHaveValue("100");

    await page.keyboard.press("Control+z");
    await expect(slider).toHaveValue("100");
    await editor.expectPixel(1, 1, PEN);
    await editor.undo.click();
    await editor.expectPixel(1, 1, RED_PX);
    await expect(editor.undo).toBeDisabled();
  });

  test("긴 애니메이션 텍스처는 비율대로 커지고 너무 크면 거부한다", async ({ editor, page }) => {
    await editor.select("strip");
    await editor.view("단일 면");
    await page.locator("#header-resolution").selectOption("256");
    await expect(page.getByText("256×8192(으)로 변경")).toBeVisible();
    await editor.expectModified(1);
    const { zip } = await editor.export();
    expect((await zipImage(zip, `${BLOCK}strip.png`)).size).toBe("256x8192");

    await page.locator("#header-resolution").selectOption("1024");
    await expect(page.getByText("최대 높이")).toBeVisible();
    await expect(page.locator("#header-resolution")).toHaveValue("256");
  });

  test("추가한 사진도 반전되며 이어서 바로 그릴 수 있다", async ({ editor, page }) => {
    await editor.select("aaa");
    await editor.view("단일 면");
    const photo = png(256, 256, (x) => (x < 128 ? [0, 255, 0, 255] : BLUE));
    await page.getByRole("button", { name: /사진 추가/ }).click();
    await page
      .getByLabel("불러올 외부 사진 선택")
      .setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: photo });
    await expect(page.locator("#main-ft-x")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main-ft-x")).toBeHidden();
    await page.getByRole("button", { name: "좌우", exact: true }).click();
    await expect(editor.undo).toBeEnabled();
    await page.getByRole("button", { name: /^픽셀화 적용/ }).first().click();
    await editor.expectPixel(4, 8, BLUE_PX);
    await editor.expectPixel(12, 8, "0,255,0,255");

    await editor.clickPixel(4, 8);
    await expect(page.getByText("지금 선택한 도구로는 그릴 수 없습니다")).toBeVisible();
    await page.keyboard.press("b");
    await editor.clickPixel(4, 8);
    await editor.expectPixel(4, 8, PEN);
  });

  test("한글 입력 상태의 단축키와 자르기 중 도구 전환이 동작한다", async ({ editor, page }) => {
    await editor.select("sword");
    await page.evaluate(() =>
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ㄷ", code: "KeyE", bubbles: true })
      )
    );
    await expect(editor.status).toContainText("지우개");

    await page.keyboard.press("c");
    await expect(page.getByRole("button", { name: "자르기 적용" })).toBeVisible();
    await page.keyboard.press("b");
    await expect(page.getByRole("button", { name: "자르기 적용" })).toBeHidden();
    await editor.clickPixel(8, 8);
    await editor.expectPixel(8, 8, PEN);
  });

  test("분류 탭에서도 그룹을 접을 수 있다", async ({ page }) => {
    await page.getByRole("button", { name: "블록", exact: true }).click();
    const group = page.locator("aside section > button").first();
    await expect(group).toHaveAttribute("aria-expanded", "true");
    await group.click();
    await expect(group).toHaveAttribute("aria-expanded", "false");
  });

  test("다른 팩을 열기 전에 확인하고 취소하면 작업을 유지한다", async ({ editor, page }) => {
    await editor.select("sword");
    await editor.clickPixel(3, 3);
    await editor.expectModified(1);

    const messages: string[] = [];
    page.once("dialog", (dialog) => {
      messages.push(dialog.message());
      void dialog.dismiss();
    });
    await editor.upload(await customPack());
    expect(messages[0]).toContain("내보내지 않은 수정 사항");
    await editor.expectModified(1);
    await editor.expectPixel(3, 3, PEN);
  });

  test("새로고침 전에 경고하고 자동 저장된 작업을 복구한다", async ({ editor, page }) => {
    await editor.select("sword");
    await editor.clickPixel(3, 3);
    await editor.expectModified(1);
    await page.locator("#header-mc-version").selectOption("88");
    await expect
      .poll(() => savedEdits(page))
      .toEqual({ textures: [`${ITEM}sword.png`], packFormat: 88 });

    const warned: string[] = [];
    page.on("dialog", (dialog) => {
      warned.push(dialog.type());
      void dialog.accept();
    });
    await page.reload();
    expect(warned).toEqual(["beforeunload"]);

    await page.getByRole("button", { name: "이어서 작업" }).click();
    await expect(page.getByText("이전 작업(custom.zip, 수정 1개)을 복구했습니다")).toBeVisible();
    await expect(editor.status).toContainText("sword.png");
    await editor.expectPixel(3, 3, PEN);
    const { zip } = await editor.export();
    expect((await zipImage(zip, `${ITEM}sword.png`)).pixel(3, 3)).toBe(PEN);
    const mcmeta = JSON.parse(await zip.file("pack.mcmeta")!.async("string"));
    expect(mcmeta.pack).toEqual({
      description: RICH_DESCRIPTION,
      min_format: 88,
      max_format: 88,
    });

    await page.reload();
    expect(warned).toHaveLength(1);
  });

  test("모두 원본으로 복원하면 경고하지 않고 저장본도 지운다", async ({ editor, page }) => {
    await editor.select("sword");
    await editor.clickPixel(3, 3);
    await expect.poll(() => savedEdits(page)).not.toBeNull();
    await page.getByRole("button", { name: "원본 복원" }).first().click();
    await editor.expectModified(0);
    await expect.poll(() => savedEdits(page)).toBeNull();

    let warned = false;
    page.on("dialog", (dialog) => {
      warned = true;
      void dialog.accept();
    });
    await page.reload();
    expect(warned).toBe(false);
  });
});

test("복구 도중 다른 팩을 열어도 저장된 작업을 잃지 않는다", async ({ editor, page }) => {
  await fulfillVanilla(page);
  await editor.open();
  await editor.select("apple");
  await editor.clickPixel(3, 3);
  const saved = { textures: [`${ITEM}apple.png`], packFormat: undefined };
  await expect.poll(() => savedEdits(page)).toEqual(saved);

  page.once("dialog", (dialog) => void dialog.accept());
  await page.reload();
  const restore = page.getByRole("button", { name: "이어서 작업" });
  await expect(restore).toBeEnabled();

  let release = () => {};
  await page.unroute("**/api/vanilla-pack**");
  await fulfillVanilla(page, new Promise<void>((resolve) => (release = resolve)));
  await restore.click();
  await editor.openCustomPack();
  release();
  await expect(restore).toBeEnabled();
  await expect(page.locator("header p")).toContainText("custom.zip");

  await editor.select("sword");
  await editor.clickPixel(3, 3);
  await editor.expectModified(1);
  await page.waitForTimeout(1200);
  expect(await savedEdits(page)).toEqual(saved);
});

test("늦게 도착한 기본 팩이 사용자가 연 팩을 덮어쓰지 않는다", async ({ editor, page }) => {
  let release = () => {};
  await fulfillVanilla(page, new Promise<void>((resolve) => (release = resolve)));
  await page.goto("/");
  await editor.openCustomPack();
  await editor.select("sword");
  await editor.clickPixel(3, 3);
  await editor.expectModified(1);

  const arrived = page.waitForResponse("**/api/vanilla-pack**");
  release();
  await arrived;
  await expect(page.getByText("ZIP 불러오기")).toBeVisible();
  await expect(page.locator("header p")).toContainText("custom.zip");
  await editor.expectModified(1);
  await editor.expectPixel(3, 3, PEN);
});

test("기본 팩 로딩에 실패하면 다시 시도할 수 있다", async ({ page }) => {
  await page.route("**/api/vanilla-pack**", (route) =>
    route.fulfill({ status: 500, json: { error: "서버 오류" } })
  );
  await page.goto("/");
  await expect(page.getByRole("alert").filter({ hasText: "서버 오류" })).toBeVisible();
  await page.unroute("**/api/vanilla-pack**");
  await fulfillVanilla(page);
  await page.getByRole("button", { name: "다시 시도" }).click();
  await expect(page.getByText("공식 기본 리소스팩 로드 완료")).toBeVisible();
});

test("휴대폰 폭에서도 캔버스와 내보내기 버튼을 쓸 수 있다", async ({ editor, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fulfillVanilla(page);
  await editor.open();
  expect((await page.locator("main").boundingBox())!.width).toBe(390);
  for (const name of ["ZIP 열기", "ZIP 내보내기", "실행 취소"]) {
    await expect(page.getByRole("button", { name })).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole("button", { name: "텍스처 목록" }).click();
  await page.locator("#texture-search").fill("apple");
  await page.locator("aside li button", { hasText: "apple.png" }).click();
  await expect(page.locator("#texture-search")).toBeHidden();
  await expect(editor.status).toContainText("apple.png");
});

test("기본 팩 API는 경로가 섞인 버전을 거부한다", async ({ request }) => {
  for (const api of ["vanilla-pack", "ko-lang"]) {
    const response = await request.get(`/api/${api}`, {
      params: { version: "x/../../secret" },
    });
    expect(response.status()).toBe(400);
  }
});

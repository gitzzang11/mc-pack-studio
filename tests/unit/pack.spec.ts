import { expect, test } from "@playwright/test";
import { BoundedCache } from "@/lib/bounded-cache";
import { getShortcutKey } from "@/lib/keyboard";
import { isReleaseVersionId } from "@/lib/minecraft-version";
import { applyPackMcmetaEdits, readPackMcmeta } from "@/lib/pack-mcmeta";
import { resolveFormatForVersion } from "@/lib/pack-versions";

const packOf = (raw: string) => JSON.parse(raw).pack;

test("바꾸지 않은 pack.mcmeta는 원본 그대로 유지한다", () => {
  const raw = '{ "pack": { "pack_format": 46, "description": [{ "text": "A", "color": "gold" }] } }';
  expect(applyPackMcmetaEdits(raw, {})).toBe(raw);
  expect(readPackMcmeta(raw)).toEqual({ packFormat: 46, description: "A" });
});

test("버전만 바꾸면 서식 있는 설명과 다른 항목은 보존한다", () => {
  const description = { text: "My ", extra: [{ text: "Pack", bold: true }] };
  const raw = JSON.stringify({
    pack: { pack_format: 34, description },
    overlays: { entries: [] },
  });
  const next = applyPackMcmetaEdits(raw, { packFormat: 46 });
  expect(JSON.parse(next)).toEqual({
    pack: { pack_format: 46, description },
    overlays: { entries: [] },
  });
});

test("1.21.9 이상은 min_format / max_format을 쓰고 이전 필드를 제거한다", () => {
  const raw = JSON.stringify({
    pack: { pack_format: 46, supported_formats: [34, 46], description: "d" },
  });
  expect(packOf(applyPackMcmetaEdits(raw, { packFormat: 88 }))).toEqual({
    description: "d",
    min_format: 88,
    max_format: 88,
  });
});

test("이전 버전으로 돌아가면 새 범위 필드를 제거한다", () => {
  const raw = JSON.stringify({
    pack: { min_format: [88, 0], max_format: 88, description: "d" },
  });
  expect(readPackMcmeta(raw).packFormat).toBe(88);
  expect(packOf(applyPackMcmetaEdits(raw, { packFormat: 46 }))).toEqual({
    description: "d",
    pack_format: 46,
  });
});

test("이미 지원 범위에 있는 버전을 고르면 범위를 유지한다", () => {
  const pack = {
    pack_format: 34,
    supported_formats: [34, 88],
    min_format: 34,
    max_format: 88,
    description: "d",
  };
  const raw = JSON.stringify({ pack });
  expect(packOf(applyPackMcmetaEdits(raw, { packFormat: 88 }))).toEqual(pack);
  expect(packOf(applyPackMcmetaEdits(raw, { packFormat: 46 }))).toEqual({
    ...pack,
    pack_format: 46,
  });
});

test("pack.mcmeta가 없거나 손상되면 유효한 파일을 만든다", () => {
  for (const raw of [null, "{broken"]) {
    expect(packOf(applyPackMcmetaEdits(raw, { packFormat: 55 }))).toEqual({
      pack_format: 55,
      description: "",
    });
  }
});

test("릴리스 번호가 아닌 버전은 거부한다", () => {
  for (const valid of ["1.8", "1.21.4", "26.4.1"]) {
    expect(isReleaseVersionId(valid)).toBe(true);
  }
  for (const invalid of ["x/../../secret", "..", "1.21/..", "1.21.4\n", "24w07a", ""]) {
    expect(isReleaseVersionId(invalid)).toBe(false);
  }
});

test("버전 이름으로 팩 형식을 찾는다", () => {
  expect(resolveFormatForVersion("1.12.2")).toBe(3);
  expect(resolveFormatForVersion("1.20.2")).toBe(18);
  expect(resolveFormatForVersion("26.1.1")).toBe(84);
  expect(resolveFormatForVersion("99.1")).toBeUndefined();
});

test("한글 입력 상태에서도 물리 키로 단축키를 판별한다", () => {
  expect(getShortcutKey({ key: "ㅠ", code: "KeyB" })).toBe("b");
  expect(getShortcutKey({ key: "Process", code: "KeyE" })).toBe("e");
  expect(getShortcutKey({ key: "B", code: "KeyN" })).toBe("b");
  expect(getShortcutKey({ key: "Enter", code: "Enter" })).toBe("Enter");
});

test("서버 캐시는 가장 오래 쓰지 않은 항목부터 버린다", () => {
  const cache = new BoundedCache<number>(2);
  cache.set("a", 1);
  cache.set("b", 2);
  cache.get("a");
  cache.set("c", 3);
  expect([cache.get("a"), cache.get("b"), cache.get("c")]).toEqual([1, undefined, 3]);
});

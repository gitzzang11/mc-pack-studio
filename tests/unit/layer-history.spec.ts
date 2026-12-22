import { expect, test } from "@playwright/test";
import { LayerHistory } from "@/lib/layer-history";

function createHistory(maxSteps = 50, maxBytes = Infinity) {
  return new LayerHistory<{ value: string }>({
    clone: (state) => ({ ...state }),
    sizeOf: () => 10,
    maxSteps,
    maxBytes,
  });
}

const at = (path: string, value: string) => ({ path, state: { value } });

test("전개도 실행 취소는 단일 면에서 한 작업을 순서대로 하나씩 되돌린다", () => {
  const history = createHistory();
  history.reset("a", { value: "a0" });
  history.reset("b", { value: "b0" });
  history.commit([at("a", "net"), at("b", "net")]);
  history.commit([at("a", "single")]);

  expect(history.undo(["a", "b"])).toEqual([at("a", "net")]);
  expect(history.undo(["a", "b"])).toEqual([at("a", "a0"), at("b", "b0")]);
  expect(history.canUndo(["a", "b"])).toBe(false);
  expect(history.redo(["a", "b"])).toEqual([at("a", "net"), at("b", "net")]);
  expect(history.redo(["a", "b"])).toEqual([at("a", "single")]);
  expect(history.canRedo(["a", "b"])).toBe(false);
});

test("실행 취소 후 새 작업을 하면 다시 실행 기록을 버린다", () => {
  const history = createHistory();
  history.reset("a", { value: "0" });
  history.commit([at("a", "1")]);
  history.undo(["a"]);
  history.commit([at("a", "2")]);
  expect(history.canRedo(["a"])).toBe(false);
  expect(history.undo(["a"])).toEqual([at("a", "0")]);
});

test("돌려받은 상태를 수정해도 기록은 바뀌지 않는다", () => {
  const history = createHistory();
  history.reset("a", { value: "0" });
  history.commit([at("a", "1")]);
  history.undo(["a"])[0].state.value = "changed";
  history.redo(["a"]);
  expect(history.undo(["a"])).toEqual([at("a", "0")]);
});

test("단계 수와 메모리 상한을 넘으면 오래된 작업부터 제거한다", () => {
  const bySteps = createHistory(3);
  bySteps.reset("a", { value: "0" });
  for (const value of ["1", "2", "3"]) bySteps.commit([at("a", value)]);
  bySteps.undo(["a"]);
  expect(bySteps.undo(["a"])).toEqual([at("a", "1")]);
  expect(bySteps.canUndo(["a"])).toBe(false);

  const byBytes = createHistory(50, 40);
  byBytes.reset("a", { value: "a0" });
  byBytes.reset("b", { value: "b0" });
  byBytes.commit([at("a", "a1")]);
  byBytes.commit([at("b", "b1")]);
  byBytes.commit([at("b", "b2")]);
  expect(byBytes.canUndo(["a"])).toBe(false);
  expect(byBytes.undo(["b"])).toEqual([at("b", "b1")]);
  expect(byBytes.undo(["b"])).toEqual([at("b", "b0")]);
});

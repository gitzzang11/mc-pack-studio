interface KeyLike {
  key: string;
  code: string;
}

/**
 * 단축키 비교용 키 이름. 한글 입력 상태에서는 key가 "ㅠ"나 "Process"로 오므로
 * 영문자가 아니면 물리 키(code)로 판별합니다.
 */
export function getShortcutKey({ key, code }: KeyLike): string {
  if (/^[a-z]$/i.test(key)) return key.toLowerCase();
  const physical = /^Key([A-Z])$/.exec(code);
  return physical ? physical[1].toLowerCase() : key;
}

/** 포커스된 입력 요소가 키를 직접 써야 하면 true */
export function isKeyReservedByControl(
  target: EventTarget | null,
  event: { key: string; ctrlKey: boolean; metaKey: boolean }
): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target.tagName === "TEXTAREA") return true;

  const hasModifier = event.ctrlKey || event.metaKey;
  if (target.tagName === "SELECT") return !hasModifier;
  if (target instanceof HTMLInputElement) {
    const isTextInput = !["range", "checkbox", "radio", "button"].includes(
      target.type
    );
    // 슬라이더는 방향키만 필요하므로 글자 단축키와 Ctrl 조합은 통과
    return isTextInput || (!hasModifier && event.key.length > 1 && event.key !== "Process");
  }
  return false;
}

/** 정식 릴리스 번호(예: 1.21.4, 26.2)만 허용. 파일 경로에 쓰이므로 다른 문자는 거부해야 합니다. */
export function isReleaseVersionId(value: string): boolean {
  return /^\d{1,4}\.\d{1,4}(\.\d{1,4})?$/.test(value);
}

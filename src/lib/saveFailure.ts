/**
 * 저장 실패 알림('저장되지 않음: …')에 쓸 사유.
 * - 서버에 닿지 못한 요청: fetch 가 브라우저마다 다른 영문 TypeError 를 던진다(Failed to fetch · Load failed …) → 할 일로 바꾼다.
 * - 우리가 만든 오류(서버가 준 사유 · 훅의 문구): 그대로 쓴다.
 * - 그 밖의 런타임 오류(JSON 이 아닌 응답을 읽다 난 SyntaxError 등): 영문이라 쓰지 않는다 — null.
 */
export function saveFailureReason(error: unknown): string | null {
  if (error instanceof TypeError) return '네트워크 연결을 확인해주세요.';
  if (error instanceof Error && error.name === 'Error' && error.message) return error.message;
  return null;
}

/** 저장 실패 알림 문구: 사유가 있으면 '저장되지 않음: 사유', 없으면 fallback */
export function saveFailureMessage(error: unknown, fallback: string): string {
  const reason = saveFailureReason(error);
  return reason ? `저장되지 않음: ${reason}` : fallback;
}

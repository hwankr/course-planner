/**
 * 다른 화면에서 하단 탭 '전체' 링크로 새로 들어왔을 때만 '전체' 화면이 본문 시작점으로 포커스를 옮기게 하는 일회성 신호.
 *
 * - 셸의 탭 링크 click(마우스·터치·키보드 Enter 모두 click을 낸다)에서, **지금 '전체' 화면이 아닐 때만**
 *   requestMenuEntryFocus()를 부른다. 이미 '전체'에서 탭을 다시 누르면 신호가 없으므로 포커스는 누른 탭에,
 *   스크롤은 그대로 남는다(T1-fix3).
 * - '전체' 화면은 마운트 때 consumeMenuEntryFocus()가 true일 때만 포커스를 옮긴다.
 *   뒤로가기·앞으로가기·새로고침·주소 직접 입력·다른 링크로 온 경우에는 신호가 없으므로
 *   브라우저가 복원한 포커스·스크롤을 그대로 둔다.
 * - 신호는 그 탭 탐색에만 쓴다. 탭을 누른 뒤 '전체'가 그려지기 전에
 *   · 브라우저 뒤로가기·앞으로가기(popstate)를 하면 아래 리스너가 지우고(T1-fix4),
 *   · 다른 링크로 '전체' 밖의 화면으로 가면 셸이 주소 변화를 보고 clearMenuEntryFocus()로 지운다.
 */
let pending = false;

export function requestMenuEntryFocus() {
  pending = true;
}

/** 신호가 있으면 true를 돌려주고 지운다 */
export function consumeMenuEntryFocus(): boolean {
  const had = pending;
  pending = false;
  return had;
}

export function clearMenuEntryFocus() {
  pending = false;
}

// 이력 이동은 탭 탐색이 아니다. 탭 응답을 기다리는 동안 뒤로가기를 누르면 이력이 복원한 '전체'(스크롤 복원됨)가
// 남은 신호를 소비해 화면 밖 패널로 포커스를 옮겼다(T1 검증 4라운드 major 1).
// popstate 는 Next 라우터가 새 화면을 그리기(그리고 그 화면의 포커스 효과가 돌기) 전에 디스패치되고,
// 캡처 단계 리스너는 대상(window)에서 라우터의 일반 리스너보다 먼저 불린다.
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', clearMenuEntryFocus, { capture: true });
}

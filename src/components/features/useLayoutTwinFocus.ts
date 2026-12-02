'use client';

import { useEffect } from 'react';

// 학사 일정 · 학과 통계 화면 전용: 폭에 따라 둘 중 하나만 보이는 "쌍둥이" 조작(모바일 줄과 데스크톱 패널에 따로 놓인
// 같은 조작 — '오늘', 이수구분 필터 칩)에 포커스가 있을 때 화면을 돌리거나 창 폭이 바뀌어 그 요소가 숨으면,
// 포커스가 body 로 빠지지 않고 새 배치의 같은 조작으로 옮겨 가게 한다.
// 쌍둥이는 같은 data-layout-twin 값으로 묶는다.
// 또 포커스 둔 조작이 가로 스크롤 줄(data-scroll-row)에 있으면 — 옮겨 간 쌍둥이, 화면을 돌려 줄이 좁아진 뒤의 조작,
// 키보드로 옮겨 간 조작 — 그 줄만 최소한으로 가로 스크롤해 포커스 링까지 보이게 한다 (문서 스크롤은 건드리지 않는다).
// Chrome 의 포커스 스크롤은 조금이라도 보이는 요소는 그대로 두어 줄 끝에서 칩이 잘린 채 남는다.

const TWIN = '[data-layout-twin]';

function isVisible(el: Element): boolean {
  return el.isConnected && el.getClientRects().length > 0;
}

/** 줄의 scroll-padding(포커스 링 몫 — 줄이 정한다, auto 면 링 4px) 안쪽에 들어오도록 그 줄의 scrollLeft 만 최소로 옮긴다 */
function revealInRow(el: Element | null) {
  const row = el?.closest<HTMLElement>('[data-scroll-row]');
  if (!el || !row || row.scrollWidth <= row.clientWidth || !isVisible(el)) return;
  const style = getComputedStyle(row);
  if (style.overflowX !== 'auto' && style.overflowX !== 'scroll') return;
  const pad = (value: string) => (value === 'auto' ? 4 : parseFloat(value) || 0);
  const box = row.getBoundingClientRect();
  const start = box.left + row.clientLeft + pad(style.scrollPaddingLeft);
  const end = box.left + row.clientLeft + row.clientWidth - pad(style.scrollPaddingRight);
  const rect = el.getBoundingClientRect();
  if (rect.left < start) row.scrollLeft -= start - rect.left;
  else if (rect.right > end) row.scrollLeft += Math.min(rect.right - end, rect.left - start);
}

export function useLayoutTwinFocus() {
  useEffect(() => {
    // 마지막으로 포커스를 받은 쌍둥이 (다른 곳으로 포커스가 옮겨 가면 비운다)
    let last: HTMLElement | null = null;
    let frame = 0;
    let timer = 0;

    const restore = () => {
      // 폭이 바뀌어 줄이 좁아졌으면 포커스 둔 조작을 줄 안에 다시 보인다
      revealInRow(document.activeElement);
      if (!last) return;
      const active = document.activeElement;
      // 포커스가 다른 조작(대화상자 등)에 있으면 건드리지 않는다
      if (active && active !== document.body && active !== last) return;
      if (isVisible(last)) {
        // 그대로 보이는데 포커스만 빠졌다 — 사용자가 빈 곳을 눌렀다. 따라가지 않는다
        if (active !== last) last = null;
        return;
      }
      const key = last.getAttribute('data-layout-twin') ?? '';
      const twin = Array.from(document.querySelectorAll<HTMLElement>(`[data-layout-twin="${CSS.escape(key)}"]`)).find(
        (el) => el !== last && isVisible(el)
      );
      if (twin) {
        twin.focus({ preventScroll: true });
        revealInRow(twin);
      }
    };

    // 배치 변경(스타일 재계산) 뒤에 본다 — 한 프레임 뒤와 그다음 작업에서 한 번 더
    const schedule = () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      frame = requestAnimationFrame(() => {
        restore();
        timer = window.setTimeout(restore);
      });
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      last = target?.matches(TWIN) ? (target as HTMLElement) : null;
      // 키보드 포커스만 — 누르거나 탭한 칩은 그 사이 줄이 움직이면 손가락 아래가 바뀌어 눌림이 빗나갈 수 있다
      if (target?.matches(':focus-visible')) {
        revealInRow(target);
        requestAnimationFrame(() => {
          if (document.activeElement === target) revealInRow(target);
        });
      }
    };
    const onFocusOut = (e: FocusEvent) => {
      // 다른 요소로 옮겨 가면 그 요소의 focusin 이 정한다. 그냥 빠질 때(숨음 · 빈 곳 누름)만 본다
      if (!e.relatedTarget && e.target === last) schedule();
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('resize', schedule);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, []);
}

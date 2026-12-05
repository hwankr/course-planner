'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { placeTooltip } from './tooltipPosition';
import {
  initialTooltipState,
  isTooltipWaiting,
  tooltipReducer,
  visibleTooltip,
  type TooltipAction,
  type TooltipRuleEvent,
} from './tooltipRules';

export type { TooltipMode } from './tooltipRules';

/**
 * 말풍선 — 잘린 이름 전체와 보조 정보를 앵커 위에 잠깐 띄운다 (네이티브 title 을 대신한다).
 *
 * 언제 뜨고 닫히는지는 tooltipRules.ts 의 규칙표가 정한다. 이 훅은 브라우저 이벤트를 그 규칙의 입력으로 옮기기만 한다.
 * - 마우스는 포인터 종류가 mouse 일 때만 본다 — 터치 뒤 브라우저가 흉내 내는 마우스 이벤트로는 뜨지 않는다.
 * - 뜨거나 기다리는 동안에만 문서에 Escape · 스크롤 · 창 크기 · 누름 리스너를 단다. Escape 는 막지 않는다.
 * - 화면 전체에서 하나만 뜬다: 새로 뜨는 말풍선이 떠 있던 것을 닫고 기다리던 것을 거둔다(나중 입력이 이긴다).
 * - 앵커가 사라지거나 · 숨겨지거나 · 화면 밖으로 나가거나 · 스크롤 조상에 완전히 가려지면 'gone' 으로 닫는다.
 *
 * 말풍선은 body 포털 + position: fixed 라 스크롤 영역 · overflow · 쌓임 맥락에 잘리지 않고,
 * pointer-events: none 이라 이웃 조작을 가리지 않는다. 같은 정보가 앵커의 aria-label · 본문에 있으므로 보조 기술에는 숨긴다.
 */

/** 마우스가 머문 뒤 뜨기까지 (ms) */
export const TOOLTIP_HOVER_DELAY = 300;
/** 길게 누르기로 보는 손가락 흔들림 한도 (px) */
const TOUCH_SLOP = 8;

/** 다른 말풍선이 이 말풍선에 입력을 알리는 창구 */
interface TooltipPeer {
  respond: (event: TooltipRuleEvent) => void;
}

/** 지금 떠 있는 말풍선 */
let owner: TooltipPeer | null = null;
/** 뜨기를 기다리는 말풍선들 */
const waiting = new Set<TooltipPeer>();

/** 내가 뜬다 — 떠 있던 것은 닫고 기다리던 것은 거둔다 */
function claim(me: TooltipPeer) {
  const rivals = new Set(waiting);
  if (owner) rivals.add(owner);
  rivals.delete(me);
  owner = me;
  for (const peer of rivals) peer.respond('superseded');
}

function isFocusVisible(el: EventTarget | null) {
  if (!(el instanceof Element)) return false;
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
}

interface UseTooltipOptions {
  /** 첫 줄 — 자르지 않고 줄바꿈한다 */
  label: string;
  /** 둘째 줄(보조, 작은 글자) */
  detail?: string;
  /** true 면 뜨지 않는다(떠 있거나 기다리던 것도 거둔다) */
  disabled?: boolean;
  /** 밖에서 띄운다 — true 인 동안 터치 말풍선으로 보인다 */
  open?: boolean;
  /** 터치 길게 누르기를 이 훅이 직접 잰다(ms). 끌기 센서가 길게 누르기를 쓰는 곳에서는 주지 않고 open 을 쓴다 */
  touchHoldMs?: number;
}

export function useTooltip<T extends HTMLElement = HTMLElement>({
  label,
  detail,
  disabled = false,
  open = false,
  touchHoldMs,
}: UseTooltipOptions) {
  const anchorRef = useRef<T>(null);
  const [state, setState] = useState(() => initialTooltipState({ open, disabled }));
  const send = useCallback((action: TooltipAction) => setState((prev) => tooltipReducer(prev, action)), []);
  const [peer] = useState<TooltipPeer>(() => ({ respond: (event) => send({ type: 'input', event }) }));
  /** 길게 누르기를 재는 동안의 시작점 (손가락이 닿아 있는 동안만) */
  const holdStart = useRef<{ x: number; y: number } | null>(null);

  // 밖에서 주는 값이 바뀌면 그리는 중에 규칙에 넣는다
  if (state.open !== open || state.disabled !== disabled) send({ type: 'sync', open, disabled });

  const mode = visibleTooltip(state);
  const isShown = mode !== null;
  const isWaiting = isTooltipWaiting(state);

  // 한 번에 하나: 뜨는 순간(그리기 전) 앞의 말풍선을 닫고 기다리던 것을 거둔다
  useLayoutEffect(() => {
    if (!isShown) return;
    claim(peer);
    return () => {
      if (owner === peer) owner = null;
    };
  }, [isShown, peer]);

  useEffect(() => {
    if (!isWaiting) return;
    waiting.add(peer);
    return () => {
      waiting.delete(peer);
    };
  }, [isWaiting, peer]);

  // 뜨거나 기다리는 동안에만 문서 입력을 듣는다
  useEffect(() => {
    if (!isShown && !isWaiting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') peer.respond('escape');
    };
    const onScroll = () => peer.respond('scroll');
    const onResize = () => peer.respond('resize');
    const onPointerDown = () => peer.respond('press');
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [isShown, isWaiting, peer]);

  // 기다림은 상태가 기다리는 동안에만 잰다 — 거두거나 언마운트하면 타이머도 함께 지운다
  useEffect(() => {
    if (!state.hoverPending) return;
    const timer = window.setTimeout(() => send({ type: 'hover-ready' }), TOOLTIP_HOVER_DELAY);
    return () => window.clearTimeout(timer);
  }, [state.hoverPending, send]);

  useEffect(() => {
    if (state.hold !== 'waiting' || touchHoldMs == null) return;
    const timer = window.setTimeout(() => send({ type: 'hold-ready' }), touchHoldMs);
    return () => window.clearTimeout(timer);
  }, [state.hold, touchHoldMs, send]);

  const onGone = useCallback(() => peer.respond('gone'), [peer]);

  const endHold = () => {
    holdStart.current = null;
    send({ type: 'touch-end' });
  };

  const triggerProps = {
    onPointerMove: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') send({ type: 'mouse-inside', buttons: e.buttons });
    },
    onPointerLeave: (e: React.PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const active = document.activeElement;
      const focusInside = !!active && !!anchorRef.current?.contains(active) && isFocusVisible(active);
      send({ type: 'input', event: 'leave', focusInside });
    },
    onPointerDown: (e: React.PointerEvent) => {
      // 떠 있거나 기다리는 말풍선은 문서의 pointerdown 이 거둔다. 여기서는 마우스로 앵커 안을 눌렀음을 남긴다
      if (e.pointerType !== 'mouse') return;
      send({ type: 'mouse-inside', buttons: e.buttons });
      send({ type: 'input', event: 'press' });
    },
    onFocus: (e: React.FocusEvent) => {
      if (isFocusVisible(e.target)) send({ type: 'focus' });
    },
    onBlur: (e: React.FocusEvent) => {
      const next = e.relatedTarget;
      if (next instanceof Node && anchorRef.current?.contains(next)) return;
      send({ type: 'blur' });
    },
    ...(touchHoldMs != null && {
      onTouchStart: (e: React.TouchEvent) => {
        const single = e.touches.length === 1;
        holdStart.current = single ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
        send({ type: 'touch-start', single });
      },
      onTouchMove: (e: React.TouchEvent) => {
        const start = holdStart.current;
        if (!start) return;
        const touch = e.touches[0];
        // 쓸어 넘기기(스크롤)는 길게 누르기가 아니다
        if (!touch || Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > TOUCH_SLOP) endHold();
      },
      onTouchEnd: endHold,
      onTouchCancel: endHold,
      // 길게 누르는 동안 브라우저 메뉴가 터치를 가로채지 않게 한다 (마우스 오른쪽 버튼은 그대로)
      onContextMenu: (e: React.MouseEvent) => {
        if (holdStart.current) e.preventDefault();
      },
    }),
  };

  const tooltip = mode && <TooltipBubble anchorRef={anchorRef} label={label} detail={detail} onGone={onGone} />;

  return { anchorRef, triggerProps, tooltip };
}

function TooltipBubble({
  anchorRef,
  label,
  detail,
  onGone,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  label: string;
  detail?: string;
  onGone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  /** 앵커 위(자리가 없으면 아래)에 놓는다 — 다시 그리지 않도록 스타일을 직접 쓴다 */
  const place = useCallback(() => {
    const el = ref.current;
    const anchor = anchorRef.current;
    if (!el) return;
    const root = document.documentElement;
    const viewport = { width: root.clientWidth, height: root.clientHeight };
    const box = anchor?.isConnected ? anchor.getBoundingClientRect() : null;
    // 앵커가 사라졌거나 숨겨졌거나 화면 밖으로 나가면 감추고 알린다 — 엉뚱한 자리에 남지 않게
    if (
      !box ||
      (box.width === 0 && box.height === 0) ||
      box.bottom <= 0 ||
      box.top >= viewport.height ||
      box.right <= 0 ||
      box.left >= viewport.width
    ) {
      el.style.visibility = 'hidden';
      onGone();
      return;
    }
    const size = el.getBoundingClientRect();
    const { top, left, side } = placeTooltip(box, size, viewport);
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
    el.style.visibility = '';
    el.dataset.side = side;
  }, [anchorRef, onGone]);

  // 그리기 전에 자리를 잡는다. 내용(상태 등)이 바뀌어 크기가 달라져도 다시 잰다.
  useLayoutEffect(() => {
    place();
  });

  // 스크롤에도 남는 말풍선(키보드 · 터치)은 앵커를 따라간다. 닫을지는 규칙표가 정한다
  useEffect(() => {
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    window.addEventListener('scroll', follow, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', follow, true);
    };
  }, [place]);

  // 스크롤 조상(대화상자 본문 등)이 앵커를 완전히 가리면 사라진 것으로 알린다 — place() 는 뷰포트하고만 견준다.
  // 뿌리 없는 관찰자는 조상의 overflow 잘림까지 반영한 교차를 준다. 일부라도 보이면 그대로 따라간다.
  // 경계에 맞닿기만 한 경우(보이는 면적 0)도 isIntersecting 은 참이라 면적으로 본다. 아주 작은 임계값이 1px → 0px 전환을 알린다.
  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      const { isIntersecting, intersectionRect } = entries[entries.length - 1];
      if (!isIntersecting || intersectionRect.width === 0 || intersectionRect.height === 0) onGone();
    }, { threshold: [0, 0.000001] });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [anchorRef, onGone]);

  return createPortal(
    <div
      ref={ref}
      aria-hidden="true"
      data-tooltip=""
      // 끌기 오버레이(z 999)보다도 위 — 셸 사이드바(z-40) · 대화상자(z-50) · 드롭다운(z-60) 위에 뜬다
      className="pointer-events-none fixed top-0 left-0 z-[1000] w-max max-w-[min(280px,calc(100vw-16px))] animate-[fadeIn_120ms_ease-out] rounded-[8px] bg-ink px-2.5 py-1.5 text-left text-surface shadow-float"
    >
      <span className="block text-[13px] leading-[18px] font-semibold [overflow-wrap:anywhere]">{label}</span>
      {detail && (
        <span className="mt-0.5 block text-[12px] leading-4 font-medium text-on-navy-2 [overflow-wrap:anywhere]">
          {detail}
        </span>
      )}
    </div>,
    document.body
  );
}

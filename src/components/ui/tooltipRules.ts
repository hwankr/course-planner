/**
 * 말풍선 규칙 — 어떤 입력에 무엇이 뜨고 닫히는가. DOM 에 기대지 않는 순수 함수라 단위 테스트한다 (tests/tooltip-rules.test.ts).
 * useTooltip(Tooltip.tsx)은 브라우저 이벤트를 TooltipAction 으로 옮겨 tooltipReducer 에 넘기고, 보일 말풍선은 visibleTooltip 으로 정한다.
 *
 * 말풍선이 뜨는 길
 * - 마우스: 버튼 없이 앵커 안에서 움직이면 기다리기 시작(pending) → TOOLTIP_HOVER_DELAY 뒤 뜬다(hover)
 * - 키보드: 앵커 안의 요소가 :focus-visible 포커스를 받으면 뜨고(focus), 포커스가 앵커 밖으로 나가면 닫힌다
 * - 터치(밖에서 open): open 이 켜진 동안(touch-external) — 끌기 센서가 길게 눌러 집어 올린 동안
 * - 터치(자체 길게 누르기): 손가락이 닿은 채 touchHoldMs 가 지나면 뜬다(touch-hold) · 손을 떼거나 8px 넘게 움직이면 닫힌다
 * 그 밖의 입력에는 아래 TOOLTIP_RULES 표대로 반응한다. 한 화면에 하나만 뜨는 것은 Tooltip.tsx 가 'superseded' 로 알린다.
 */

export type TooltipMode = 'hover' | 'focus' | 'touch';

// ── 규칙표 ────────────────────────────────────────────────────────────

/** 규칙표의 열 — 지금 말풍선이 어떤 상태인가 */
export type TooltipRuleState = 'pending' | 'hover' | 'focus' | 'touch-external' | 'touch-hold';

/** 규칙표의 줄 — 어떤 입력이 들어왔나 */
export type TooltipRuleEvent =
  /** 마우스 포인터가 앵커를 떠남 */
  | 'leave'
  /** 어디서든 누름 (pointerdown) */
  | 'press'
  /** Escape — 닫기만 하고 화면의 다른 Escape 동작은 막지 않는다 */
  | 'escape'
  | 'scroll'
  /** 창 크기 변경 (회전 포함) */
  | 'resize'
  /** 다른 말풍선이 뜸 */
  | 'superseded'
  /** 앵커가 사라짐(숨겨짐 · 화면 밖) · disabled */
  | 'gone';

/**
 * keep: 그대로 · follow: 그대로 두고 앵커를 따라간다(자리 다시 잡기는 말풍선이 한다)
 * cancel: 기다림을 거둔다 · close: 닫는다
 * close-unless-focus: 닫되 앵커 안에 :focus-visible 포커스가 있으면 키보드 말풍선으로 남긴다
 * close-block: 닫고, 그 누르기가 끝날 때까지(손을 떼거나 open 이 꺼질 때까지) 다시 띄우지 않는다
 */
export type TooltipReaction = 'keep' | 'follow' | 'cancel' | 'close' | 'close-unless-focus' | 'close-block';

export const TOOLTIP_RULES: Record<TooltipRuleEvent, Record<TooltipRuleState, TooltipReaction>> = {
  //            대기 중(마우스)      떠 있음: 마우스              키보드             터치(밖에서 open)             터치(자체 길게 누르기)
  leave:      { pending: 'cancel', hover: 'close-unless-focus', focus: 'keep',   'touch-external': 'keep',        'touch-hold': 'keep' },
  press:      { pending: 'cancel', hover: 'close',              focus: 'close',  'touch-external': 'keep',        'touch-hold': 'keep' },
  escape:     { pending: 'cancel', hover: 'close',              focus: 'close',  'touch-external': 'keep',        'touch-hold': 'keep' },
  scroll:     { pending: 'cancel', hover: 'close',              focus: 'follow', 'touch-external': 'follow',      'touch-hold': 'follow' },
  resize:     { pending: 'cancel', hover: 'close',              focus: 'close',  'touch-external': 'close-block', 'touch-hold': 'close-block' },
  superseded: { pending: 'cancel', hover: 'close',              focus: 'close',  'touch-external': 'close-block', 'touch-hold': 'close-block' },
  gone:       { pending: 'cancel', hover: 'close',              focus: 'close',  'touch-external': 'close-block', 'touch-hold': 'close-block' },
};

export function tooltipReaction(state: TooltipRuleState, event: TooltipRuleEvent): TooltipReaction {
  return TOOLTIP_RULES[event][state];
}

/**
 * "이번 방문에서는 마우스로 다시 띄우지 않음"은 마우스 포인터가 앵커 안에 있을 때 누르거나 Escape 했을 때만 켜진다
 * (포인터가 앵커를 떠나면 꺼진다). 포인터가 밖에 있었다면 다음 진입은 첫 방문이다.
 */
export function spendsHover(event: TooltipRuleEvent, pointerInside: boolean): boolean {
  return pointerInside && (event === 'press' || event === 'escape');
}

// ── 상태 ──────────────────────────────────────────────────────────────

export interface TooltipState {
  /** 마우스 · 키보드로 떠 있는 말풍선 */
  shown: 'hover' | 'focus' | null;
  /** 마우스가 머물러 TOOLTIP_HOVER_DELAY 를 기다리는 중 */
  hoverPending: boolean;
  /** 마우스 포인터가 앵커 안에 있다 */
  pointerInside: boolean;
  /** 이번 방문에서는 마우스로 다시 띄우지 않는다 (spendsHover) */
  hoverSpent: boolean;
  /** 자체 길게 누르기: idle(손가락 없음) · waiting(재는 중) · shown(떠 있음) · blocked(이 누르기 동안 다시 안 뜸) */
  hold: 'idle' | 'waiting' | 'shown' | 'blocked';
  /** 밖에서 켠 터치 말풍선 (prop) */
  open: boolean;
  /** open 을 그 누르기 동안 막는다 — open 이 꺼지면 풀린다 */
  openBlocked: boolean;
  /** prop — 켜져 있으면 아무것도 뜨지 않는다 */
  disabled: boolean;
}

export type TooltipAction =
  /** 마우스 포인터가 앵커 안에 있다(움직임 · 누름). 버튼을 누르지 않았으면(buttons 0) 기다리기 시작 */
  | { type: 'mouse-inside'; buttons: number }
  /** TOOLTIP_HOVER_DELAY 가 지남 */
  | { type: 'hover-ready' }
  /** 앵커 안의 요소가 :focus-visible 포커스를 받음 */
  | { type: 'focus' }
  /** 포커스가 앵커 밖으로 나감 */
  | { type: 'blur' }
  /** 손가락이 닿음 — single: 손가락 하나 */
  | { type: 'touch-start'; single: boolean }
  /** touchHoldMs 가 지남 */
  | { type: 'hold-ready' }
  /** 손을 뗌 · 터치 취소 · 8px 넘는 손가락 이동 */
  | { type: 'touch-end' }
  /** prop 이 바뀜 */
  | { type: 'sync'; open: boolean; disabled: boolean }
  /** 규칙표의 줄. focusInside: 앵커 안에 :focus-visible 포커스가 있다 ('leave' 에서만 쓴다) */
  | { type: 'input'; event: TooltipRuleEvent; focusInside?: boolean };

export function initialTooltipState({ open = false, disabled = false } = {}): TooltipState {
  return {
    shown: null,
    hoverPending: false,
    pointerInside: false,
    hoverSpent: false,
    hold: 'idle',
    open,
    openBlocked: false,
    disabled,
  };
}

/** 지금 보일 말풍선 — 한 앵커에는 하나만 */
export function visibleTooltip(state: TooltipState): TooltipMode | null {
  if (state.disabled) return null;
  if ((state.open && !state.openBlocked) || state.hold === 'shown') return 'touch';
  return state.shown;
}

/** 뜨기를 기다리는 중 (마우스 300ms · 길게 누르기) */
export function isTooltipWaiting(state: TooltipState): boolean {
  return state.hoverPending || state.hold === 'waiting';
}

/** 바뀐 것이 없으면 같은 객체를 돌려준다 — 다시 그리지 않게 */
function patch(state: TooltipState, changes: Partial<TooltipState>): TooltipState {
  const keys = Object.keys(changes) as (keyof TooltipState)[];
  return keys.some((key) => changes[key] !== state[key]) ? { ...state, ...changes } : state;
}

/** 규칙표의 한 줄을 지금 살아 있는 상태마다 적용한다 */
function applyRule(state: TooltipState, event: TooltipRuleEvent, focusInside: boolean): TooltipState {
  const changes: Partial<TooltipState> = {};

  if (event === 'leave') {
    changes.pointerInside = false;
    changes.hoverSpent = false;
  } else if (spendsHover(event, state.pointerInside)) {
    changes.hoverSpent = true;
  }

  if (state.hoverPending && tooltipReaction('pending', event) === 'cancel') changes.hoverPending = false;

  if (state.shown) {
    const reaction = tooltipReaction(state.shown, event);
    if (reaction === 'close') changes.shown = null;
    else if (reaction === 'close-unless-focus') changes.shown = focusInside ? 'focus' : null;
  }

  if (state.open && !state.openBlocked && tooltipReaction('touch-external', event) === 'close-block') {
    changes.openBlocked = true;
  }

  if ((state.hold === 'waiting' || state.hold === 'shown') && tooltipReaction('touch-hold', event) === 'close-block') {
    changes.hold = 'blocked';
  }

  return patch(state, changes);
}

export function tooltipReducer(state: TooltipState, action: TooltipAction): TooltipState {
  switch (action.type) {
    case 'mouse-inside': {
      // 버튼을 누른 채 움직이면(끌기) 띄우지 않는다. 이미 떠 있거나 이번 방문에서 쓴 뒤에도 기다리지 않는다
      const arm =
        action.buttons === 0 &&
        !state.disabled &&
        !state.hoverSpent &&
        !state.hoverPending &&
        visibleTooltip(state) === null;
      return patch(state, { pointerInside: true, hoverPending: state.hoverPending || arm });
    }
    case 'hover-ready':
      return state.hoverPending ? patch(state, { hoverPending: false, shown: state.shown ?? 'hover' }) : state;
    case 'focus':
      // 밖에서 open 이 켜져 있는 동안(집어 든 동안 — 막혔든 아니든) 들어온 포커스는 키보드 말풍선으로 남기지 않는다.
      // 끌기 중의 포커스 이동은 새 방문이 아니다 — open 이 꺼진 뒤 포커스가 새로 들어와야 뜬다
      return state.disabled || state.open ? state : patch(state, { shown: 'focus', hoverPending: false });
    case 'blur':
      return state.shown === 'focus' ? patch(state, { shown: null }) : state;
    case 'touch-start':
      return patch(state, { hold: action.single && !state.disabled ? 'waiting' : 'idle' });
    case 'hold-ready':
      return state.hold === 'waiting' ? patch(state, { hold: 'shown' }) : state;
    case 'touch-end':
      return patch(state, { hold: 'idle' });
    case 'sync': {
      // open 이 꺼지면(손을 떼면 · 끌기가 끝나면) 막아 둔 것을 푼다 — 다음 길게 누르기에서 다시 뜬다
      const next = patch(state, {
        open: action.open,
        disabled: action.disabled,
        openBlocked: action.open && state.openBlocked,
      });
      // disabled 가 켜지면 앵커가 사라진 것과 같다
      return action.disabled && !state.disabled ? applyRule(next, 'gone', false) : next;
    }
    case 'input':
      return applyRule(state, action.event, action.focusInside ?? false);
  }
}

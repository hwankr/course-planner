/**
 * 수강 계획에서 끌기가 진행 중일 때 과목 말풍선을 어떻게 둘지 — 순수 함수 (tests/tooltip-drag.test.ts).
 * 호출처(SemesterColumn 의 끌 수 있는 과목)가 결과를 useTooltip 의 open · disabled 로 건다. 말풍선 자체의 규칙(tooltipRules.ts)은 그대로다.
 *
 * - 끌기가 없으면 평소대로 뜬다.
 * - 끌기가 진행 중인 동안(dnd-kit active — 마우스 · 터치, 학기 과목 · 과목 리스트 어디서 시작했든) 뜰 수 있는 것은
 *   터치로 집어 올린 그 과목 자신의 길게 누르기 말풍선 하나뿐이다(시작점에서 TOUCH_TOOLTIP_DRAG_LIMIT 안에 있는 동안).
 *   그 밖의 과목은 모두 꺼 둔다: 기다리던 것은 거두고 떠 있던 것은 닫고, 새 포커스 · 마우스 진입으로도 뜨지 않는다.
 *   Tab 의 포커스 이동은 막지 않는다. 끌기가 끝나면 그 뒤의 새 포커스 이동 · 마우스 방문부터 다시 뜬다.
 */

/** 터치로 집어 올린 뒤 말풍선을 거두는 끌기 거리 (px) */
export const TOUCH_TOOLTIP_DRAG_LIMIT = 10;

export interface DragTooltipInput {
  /** 어떤 끌기든 진행 중이다 (dnd-kit 의 active 가 있다) */
  dragActive: boolean;
  /** 이 과목이 끌리고 있다 */
  isDragging: boolean;
  /** 끌기를 터치(길게 누르기)로 시작했다 */
  touch: boolean;
  /** 이번 끌기에서 시작점으로부터 TOUCH_TOOLTIP_DRAG_LIMIT 를 넘게 끌었던 적이 있다 */
  draggedAway: boolean;
}

export function courseTooltipDuringDrag({ dragActive, isDragging, touch, draggedAway }: DragTooltipInput) {
  const open = isDragging && touch && !draggedAway;
  return { open, disabled: dragActive && !open };
}

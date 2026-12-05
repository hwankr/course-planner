/**
 * 말풍선 자리 계산 — DOM 에 기대지 않는 순수 함수 (tests/tooltip-position.test.ts).
 *
 * 기본은 앵커 위, 가로는 앵커 가운데. 화면 가장자리에서는 edge 만큼 띄우고 안쪽으로 밀어 넣는다.
 * 위에 자리가 없으면 아래로 뒤집는다. 위·아래 모두 모자라면 자리가 더 넓은 쪽에 두고 화면 안으로 끌어 들인다.
 */

export interface TooltipAnchorRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface TooltipBoxSize {
  width: number;
  height: number;
}

export type TooltipSide = 'top' | 'bottom';

export interface TooltipPlacement {
  top: number;
  left: number;
  side: TooltipSide;
}

/** 앵커와 말풍선 사이 간격 */
export const TOOLTIP_GAP = 6;
/** 화면 가장자리 여백 */
export const TOOLTIP_EDGE = 8;

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function placeTooltip(
  anchor: TooltipAnchorRect,
  bubble: TooltipBoxSize,
  viewport: TooltipBoxSize,
  { gap = TOOLTIP_GAP, edge = TOOLTIP_EDGE }: { gap?: number; edge?: number } = {}
): TooltipPlacement {
  // 가로: 가운데 정렬 → 양쪽 여백 안으로. 화면보다 넓으면(최대 폭이 막아 주므로 실제로는 없다) 왼쪽 여백에 붙인다.
  const maxLeft = viewport.width - edge - bubble.width;
  const centered = anchor.left + anchor.width / 2 - bubble.width / 2;
  const left = maxLeft < edge ? edge : clamp(centered, edge, maxLeft);

  // 세로: 위 → 아래 → 더 넓은 쪽
  const anchorBottom = anchor.top + anchor.height;
  const aboveTop = anchor.top - gap - bubble.height;
  const belowTop = anchorBottom + gap;
  let side: TooltipSide;
  if (aboveTop >= edge) side = 'top';
  else if (belowTop + bubble.height <= viewport.height - edge) side = 'bottom';
  else side = anchor.top >= viewport.height - anchorBottom ? 'top' : 'bottom';

  const maxTop = viewport.height - edge - bubble.height;
  const wanted = side === 'top' ? aboveTop : belowTop;
  const top = maxTop < edge ? edge : clamp(wanted, edge, maxTop);

  return { top, left, side };
}

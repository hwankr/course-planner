/**
 * 번호 칸 자리 (대상 기준): 모서리 tl · tr · bl · br 은 대상의 그 모서리 바깥 대각선,
 * l · r 은 테두리 바로 옆(세로 가운데), t · b 는 테두리 바로 위 · 아래(왼쪽 맞춤).
 * 캡처 스크립트가 번호 칸이 어떤 글자도 덮지 않는 자리를 골라 적는다.
 */
export type HelpBadgePlacement = 'tl' | 'tr' | 'bl' | 'br' | 'l' | 'r' | 't' | 'b';

/** 그림 위 강조 하나: 번호, 가리키는 요소의 자리(그림 크기 대비 %), 번호 칸 자리 */
export interface HelpFigureMark {
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  badge: HelpBadgePlacement;
}

/** 그림 목록 파일(helpFigures.ts)의 한 항목 — 캡처 스크립트가 실제 화면에서 계산해 쓴다 */
export interface HelpFigureData {
  src: string;
  /** 실제 PNG 크기(px). deviceScaleFactor 2 로 찍어 화면 크기의 두 배다 */
  width: number;
  height: number;
  marks: readonly HelpFigureMark[];
}

import type { HelpFigureData } from './helpFigureTypes';

// 졸업요건 조회 가이드의 포털 사진 — 손으로 쓰는 목록(캡처 스크립트가 만드는 helpFigures.ts 와 따로 둔다).
// 사진은 화면 크기 그대로(density 1)이고, 빨간 테두리를 지운 자리에 번호 강조를 얹는다.
// 강조 자리는 PNG 픽셀에서 잰 대상 상자를 그림 크기 대비 %로 적은 것이다. 사진을 바꾸면 크기와 함께 다시 잰다.

export const guideFigures = {
  /** 영남대학교 홈페이지 위쪽 띠 — ① 포털 */
  'yu-homepage-portal': {
    src: '/help/yu-homepage-portal.png',
    width: 490,
    height: 125,
    marks: [{ n: 1, x: 14.49, y: 7.2, w: 6.73, h: 16.8, badge: 'l' }],
  },
  /** 포털시스템 위쪽 메뉴 띠 — ① 종합정보시스템 */
  'yu-portal-system': {
    src: '/help/yu-portal-system.png',
    width: 477,
    height: 68,
    marks: [{ n: 1, x: 4.19, y: 64.71, w: 15.3, h: 26.47, badge: 'r' }],
  },
  /** 종합정보시스템 왼쪽 메뉴 — ① 학적관리 ② 졸업모의사정 */
  'yu-audit-menu': {
    src: '/help/yu-audit-menu.png',
    width: 172,
    height: 400,
    marks: [
      { n: 1, x: 5.81, y: 9, w: 27.91, h: 5.25, badge: 'r' },
      { n: 2, x: 12.21, y: 91.25, w: 34.88, h: 3, badge: 'r' },
    ],
  },
  /** 졸업모의사정 화면의 두 표 — ① 주전공 표의 졸업기준 · 취득학점 열 ② 이수구분별 표의 졸업기준 · 취득학점 열 */
  'yu-audit-tables': {
    src: '/help/yu-audit-tables.png',
    width: 1270,
    height: 177,
    marks: [
      { n: 1, x: 18.43, y: 40.11, w: 31.26, h: 51.41, badge: 'tl' },
      { n: 2, x: 72.05, y: 27.68, w: 25.35, h: 22.03, badge: 'l' },
    ],
  },
} satisfies Record<string, HelpFigureData>;

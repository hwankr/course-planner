// 자동 생성 — scripts/capture-help-screenshots.mjs (npm run help:screenshots) 가 만든다. 직접 고치지 않는다.
// 그림마다 파일 경로 · 실제 크기(px, deviceScaleFactor 2) · 강조(번호, 그림 크기 대비 비율 %, 번호 칸 자리).

import type { HelpFigureData } from './helpFigureTypes';

export const helpFigures = {
  'onboarding-step1': {
    src: '/help/onboarding-step1.png',
    width: 1824,
    height: 1010,
    marks: [
      { n: 1, x: 4.5, y: 40.99, w: 59.79, h: 13.86, badge: 'l' },
      { n: 2, x: 66.92, y: 40.99, w: 28.58, h: 13.86, badge: 'tr' },
      { n: 3, x: 4.5, y: 58.81, w: 91.01, h: 15.84, badge: 'b' },
      { n: 4, x: 85.24, y: 82.77, w: 10.26, h: 9.11, badge: 'l' },
    ],
  },
  'onboarding-step1-mobile': {
    src: '/help/onboarding-step1-mobile.png',
    width: 780,
    height: 1262,
    marks: [
      { n: 1, x: 7.44, y: 28.05, w: 85.13, h: 24.72, badge: 'tr' },
      { n: 2, x: 7.44, y: 55.31, w: 85.13, h: 11.09, badge: 'l' },
      { n: 3, x: 7.44, y: 69.57, w: 85.13, h: 12.68, badge: 'l' },
      { n: 4, x: 68.56, y: 88.11, w: 24, h: 7.29, badge: 'tl' },
    ],
  },
  'plan-add': {
    src: '/help/plan-add.png',
    width: 2064,
    height: 950,
    marks: [
      { n: 1, x: 36.53, y: 23.37, w: 30.81, h: 9.68, badge: 'tl' },
      { n: 2, x: 95.35, y: 68.11, w: 3.1, h: 6.74, badge: 'tr' },
    ],
  },
  'plan-add-mobile': {
    src: '/help/plan-add-mobile.png',
    width: 780,
    height: 854,
    marks: [
      { n: 1, x: 4.1, y: 2.81, w: 91.79, h: 24.71, badge: 'bl' },
      { n: 2, x: 4.1, y: 73.77, w: 91.79, h: 11.24, badge: 't' },
    ],
  },
  'plan-status': {
    src: '/help/plan-status.png',
    width: 1488,
    height: 1204,
    marks: [
      { n: 1, x: 67.16, y: 2.66, w: 30.69, h: 5.65, badge: 'l' },
      { n: 2, x: 38.97, y: 39.7, w: 8.88, h: 2.99, badge: 'tl' },
    ],
  },
  'plan-status-mobile': {
    src: '/help/plan-status-mobile.png',
    width: 764,
    height: 1316,
    marks: [
      { n: 1, x: 3.14, y: 1.82, w: 93.72, h: 9.12, badge: 'b' },
      { n: 2, x: 61.2, y: 42.25, w: 22.84, h: 6.69, badge: 'tl' },
    ],
  },
  'requirements-summary': {
    src: '/help/requirements-summary.png',
    width: 2032,
    height: 452,
    marks: [
      { n: 1, x: 92.6, y: 80.53, w: 5.83, h: 15.93, badge: 'l' },
    ],
  },
  'requirements-summary-mobile': {
    src: '/help/requirements-summary-mobile.png',
    width: 780,
    height: 514,
    marks: [
      { n: 1, x: 90.26, y: 72.96, w: 4.62, h: 7, badge: 'l' },
    ],
  },
  'statistics-popular': {
    src: '/help/statistics-popular.png',
    width: 2032,
    height: 1276,
    marks: [],
  },
  'statistics-popular-mobile': {
    src: '/help/statistics-popular-mobile.png',
    width: 780,
    height: 1176,
    marks: [],
  },
} satisfies Record<string, HelpFigureData>;

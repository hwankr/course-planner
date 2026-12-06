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
    height: 902,
    marks: [
      { n: 1, x: 36.53, y: 24.61, w: 30.81, h: 10.2, badge: 'tl' },
      { n: 2, x: 95.35, y: 66.41, w: 3.1, h: 7.1, badge: 'tr' },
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
    height: 974,
    marks: [
      { n: 1, x: 67.16, y: 3.29, w: 30.69, h: 6.98, badge: 'l' },
      { n: 2, x: 38.97, y: 70.43, w: 8.88, h: 3.7, badge: 'tl' },
    ],
  },
  'plan-status-mobile': {
    src: '/help/plan-status-mobile.png',
    width: 764,
    height: 1146,
    marks: [
      { n: 1, x: 3.14, y: 2.09, w: 93.72, h: 10.47, badge: 'b' },
      { n: 2, x: 61.2, y: 72.25, w: 22.84, h: 7.68, badge: 'tl' },
    ],
  },
  'requirements-summary': {
    src: '/help/requirements-summary.png',
    width: 2032,
    height: 452,
    marks: [
      { n: 1, x: 92.6, y: 80.53, w: 5.83, h: 15.93, badge: 'tl' },
    ],
  },
  'requirements-summary-mobile': {
    src: '/help/requirements-summary-mobile.png',
    width: 780,
    height: 432,
    marks: [
      { n: 1, x: 90.26, y: 77.31, w: 4.62, h: 8.33, badge: 't' },
    ],
  },
  'statistics-popular': {
    src: '/help/statistics-popular.png',
    width: 2032,
    height: 1372,
    marks: [],
  },
  'statistics-popular-mobile': {
    src: '/help/statistics-popular-mobile.png',
    width: 780,
    height: 1274,
    marks: [],
  },
} satisfies Record<string, HelpFigureData>;

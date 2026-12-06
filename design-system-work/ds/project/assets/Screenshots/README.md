# Screenshots

Product screenshots served from `public/help/` and shown inside the in-app help pages (`/help`, `/help/graduation-guide`) through the `HelpFigure` component (`src/app/(dashboard)/help/_components/HelpFigure.tsx`). They are the only pictures of the real UI in the repository; use them to check how the tokens and components compose, not as a source of values (code is the source).

`HelpFigure` draws one picture inside a filled frame with a caption line below it. The whole frame is a "크게 보기" button that opens a full-screen zoom view, and numbered highlights (marks) are drawn on top of the picture by the app, not baked into the PNG.

## App captures (`/help`)

Five desktop / mobile pairs. `HelpFigure` shows the `-mobile` file below 768px (`<picture>`, so the hidden one is not downloaded). Both are captured at deviceScaleFactor 2 — desktop from a 1280px-wide viewport, mobile from 390px — and cropped to the part of the screen the help text talks about. `scripts/capture-help-screenshots.mjs` (`npm run help:screenshots`) writes the PNGs and `helpFigures.ts` (pixel size and mark positions) together; do not edit either by hand.

| File | Shown as (alt text in the app) |
| --- | --- |
| `onboarding-step1.png` / `onboarding-step1-mobile.png` | 초기 설정 1단계: 학과, 입학연도, 수강 중인 학기, 복수전공 / 부전공 입력 칸과 다음 버튼 |
| `plan-add.png` / `plan-add-mobile.png` | 수강 계획 화면: 2학년 2학기를 고른 상태와 과목을 담는 버튼 |
| `plan-status.png` / `plan-status-mobile.png` | 수강 중인 학기 드롭다운과 지난 학기 과목의 상태 메뉴(이수 · 미이수) |
| `requirements-summary.png` / `requirements-summary-mobile.png` | 졸업 요건 요약: 졸업까지 남은 학점, 전공 · 교양 · 자유선택 진행 막대와 요건 수정 버튼 |
| `statistics-popular.png` / `statistics-popular-mobile.png` | 학과 통계의 인기 과목: 이수구분 필터와 과목별 담은 학생 비율 |

## Portal photos (`/help/graduation-guide`)

| File | Shown as (alt text in the app) |
| --- | --- |
| `yu-homepage-portal.png` | 영남대학교 홈페이지 위쪽 띠의 포털 · 로그인 링크 |
| `yu-portal-system.png` | 포털시스템 위쪽 메뉴 띠의 종합정보시스템 · 강의포털 · 웹메일 · 장학 · 취업 · Y형인재 |
| `yu-audit-menu.png` | 종합정보시스템 왼쪽 메뉴의 학적관리와 그 아래 목록의 졸업모의사정 |
| `yu-audit-tables.png` | 졸업모의사정 화면의 주전공 표와 이수구분별 졸업가능학점 및 취득학점 표 |

The four `yu-*` images picture the university's own portal, not this product. They have no mobile pair, are kept at their on-screen size (density 1), and are listed by hand in `guideFigures.ts` rather than by the capture script. The red borders of the original photos were removed; the numbered highlights come from `HelpFigure` (with a white halo so they stay visible on the portal's dark bars), and the earned-credit values in `yu-audit-tables.png` are hidden (the caption says so).

/**
 * 도움말(/help) 그림을 지금 앱 화면에서 찍는다. 그림(PNG)과 그림 목록 파일을 함께 만든다.
 *
 * 실행 (dev 서버를 먼저 띄운다 — 이 스크립트는 서버를 띄우지 않는다):
 *   BASE_URL=http://localhost:3100 npm run help:screenshots
 *   (PowerShell: $env:BASE_URL='http://localhost:3100'; npm run help:screenshots)
 *
 * - 브라우저: 설치된 Chrome (Playwright channel 'chrome'). 다른 실행 파일을 쓰려면 CHROME_EXECUTABLE_PATH.
 * - 만드는 것: public/help/<이름>.png (deviceScaleFactor 2) 와
 *   src/app/(dashboard)/help/_components/helpFigures.ts (그림마다 경로 · 실제 크기 · 강조 좌표 · 번호 칸 자리).
 *   그림마다 데스크톱(1280 폭)과 모바일(390 폭, 이름 끝 -mobile) 두 장을 찍는다. 도움말은 768 미만에서 모바일 그림을 쓴다.
 *   강조 좌표는 화면의 실제 요소 위치에서 계산한 그림 크기 대비 비율(%)이다. 번호 칸 자리는 도움말에서 그림이 가장 작게
 *   보일 때까지 어떤 글자 · 아이콘도 덮지 않는 자리를 고른다(없으면 실패). 도움말은 크기와 강조를 이 파일에서 읽는다.
 * - 네트워크: 요청 하나를 한 곳에서 이 순서로 정한다 — (1) BASE_URL 과 다른 출처 · /monitoring(Sentry 터널)은 끊는다,
 *   (2) /api/** 는 아래 가짜 데이터로 채운다(처리하지 않은 요청은 기록하고 실패), (3) 나머지는 GET 만 서버로 보낸다
 *   (다른 방법은 막고 기록해 실패). 페이지 오류가 하나라도 있어도 실패한다. 실제 세션 · 계정 · DB 는 읽지도 바꾸지도 않는다.
 *   과목 · 학과 값은 scripts/data/curriculum-2026 과 min-credits-2026.csv(컴퓨터학부 컴퓨터공학전공)에서 옮겨 적었다.
 * - 브라우저 시계를 2026-04-15 로 고정한다(수강 중인 학기 추정 등) — 언제 돌려도 같은 목록 파일이 나온다.
 * - 그림을 바꾸면 도움말 본문(src/app/(dashboard)/help/page.tsx)의 단계 번호가 강조 번호와 맞는지 확인한다.
 * - 확인용: HELP_CAPTURE_REPORT=<파일> 을 주면 그림마다 잘라 찍은 크기 · 글자 사각형 · 강조 대상을 JSON 으로 남긴다
 *   (도움말에 실제로 그려진 번호 칸 · 테두리가 글자에 닿는지 따로 확인할 때 쓴다). 그림과 목록 파일은 같다.
 */
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error('BASE_URL 이 필요하다 — 예: BASE_URL=http://localhost:3100 npm run help:screenshots');
const executablePath = process.env.CHROME_EXECUTABLE_PATH || '';
const outputDir = path.join(root, 'public/help');
const manifestFile = path.join(root, 'src/app/(dashboard)/help/_components/helpFigures.ts');

const FIXED_NOW = new Date('2026-04-15T10:00:00+09:00');
const DESKTOP = { width: 1280, height: 900 };
const MOBILE = { width: 390, height: 844 };
/** 모바일 상단바(52) 아래 · 하단 탭(84) 위만 찍는다 */
const MOBILE_HEADER = 52; // 모바일 붙박이 머리말 높이
const MOBILE_TOP = MOBILE_HEADER + 8;
const MOBILE_BOTTOM = MOBILE.height - 84 - 8;

// ── 가짜 데이터 ───────────────────────────────────────────────────────────

const department = { _id: '665f00000000000000000001', name: '컴퓨터학부 컴퓨터공학전공', code: 'DI05', college: '디지털융합대학' };
const departments = [
  { _id: '665f00000000000000000002', name: '컴퓨터학부 소프트웨어융합전공', code: 'DI06', college: '디지털융합대학' },
  department,
  { _id: '665f00000000000000000003', name: '전자공학과', code: 'DI04', college: '디지털융합대학' },
];

// 학년 · 학기 · 이수구분 · 학수번호 · 교과목명 · 학점 — 디지털융합대학_컴퓨터학부-컴퓨터공학전공.csv (2026) 1–3학년
const curriculum = [
  [1, 'spring', 'general_required', 'U00911', '대학생활과전공설계', 1],
  [1, 'spring', 'general_required', 'U00786', '소프트웨어와인공지능', 3],
  [1, 'spring', 'general_required', 'U00258', '실용영어', 3],
  [1, 'spring', 'general_required', 'U00514', '행렬및행렬식', 3],
  [1, 'fall', 'general_required', 'U00801', 'C프로그래밍', 3],
  [1, 'fall', 'general_required', 'U00145', '미분적분학(1)', 3],
  [1, 'fall', 'general_required', 'U00787', '사회공헌과봉사', 1],
  [1, 'fall', 'general_required', 'U00469', '통계학(1)', 3],
  [2, 'spring', 'major_required', 'CEM001', '논리회로', 3],
  [2, 'spring', 'major_required', 'CEM002', '논리회로실험', 1],
  [2, 'spring', 'major_required', 'CEM050', '오픈소스SW의이해', 2],
  [2, 'spring', 'major_required', 'CEM017', '프로그래밍언어', 3],
  [2, 'spring', 'major_elective', 'CEM026', '공학입문설계', 2],
  [2, 'spring', 'major_elective', 'CEM010', '이산수학', 3],
  [2, 'fall', 'major_required', 'CEM005', '마이크로프로세서', 2],
  [2, 'fall', 'major_required', 'CEM006', '마이크로프로세서실험', 1],
  [2, 'fall', 'major_required', 'CEM031', '시스템프로그래밍및보안', 3],
  [2, 'fall', 'major_required', 'CEM012', '자료구조', 3],
  [2, 'fall', 'major_elective', 'CEM024', '자바프로그래밍및실습', 3],
  [2, 'fall', 'major_elective', 'CEM004', '데이터통신', 2],
  [2, 'fall', 'major_elective', 'CEM034', '자료구조실습', 1],
  [3, 'spring', 'major_required', 'CEM036', 'IoT와임베디드소프트웨어', 3],
  [3, 'spring', 'major_required', 'CEM008', '알고리즘', 3],
  [3, 'spring', 'major_required', 'CEM049', '오픈소스SW설계', 2],
  [3, 'spring', 'major_required', 'CEM009', '운영체제', 3],
  [3, 'spring', 'major_elective', 'CEM016', '컴퓨터네트워크', 3],
  [3, 'spring', 'major_elective', 'CEM015', '컴퓨터그래픽스', 3],
  [3, 'fall', 'major_required', 'CEM003', '데이터베이스', 3],
  [3, 'fall', 'major_required', 'CEM007', '소프트웨어공학', 3],
  [3, 'fall', 'major_required', 'CEM014', '컴퓨터구조', 3],
  [3, 'fall', 'major_elective', 'CEM038', '데이터분석과머신러닝', 3],
  [3, 'fall', 'major_elective', 'CEM025', '모바일프로그래밍', 3],
];
const courses = curriculum.map(([year, term, category, code, name, credits], index) => ({
  _id: `665f000000000000000001${String(index).padStart(2, '0')}`,
  code, name, credits, category, department: department._id,
  recommendedYear: year, recommendedSemester: term, semesters: [term],
  curriculumYear: 2026, prerequisites: [], isActive: true,
}));
const byCode = (code) => {
  const course = courses.find((c) => c.code === code);
  assert.ok(course, `없는 과목: ${code}`);
  return course;
};

// min-credits-2026.csv: 교양 30 · 단일전공 전공핵심 24 · 전공계 66 · 졸업학점 120
const requirementTable = { totalCredits: 120, generalCredits: 30, primaryMajorCredits: 66, primaryMajorRequiredMin: 24 };
const profile = {
  name: '예시 학생', departmentId: department._id, departmentName: department.name, departmentCollege: department.college,
  majorType: 'single', secondaryDepartmentId: null, secondaryDepartmentName: null, secondaryDepartmentCollege: null,
  enrollmentYear: 2025, curriculumYear: 2026,
};
const requirement = {
  majorType: 'single', requirementYear: 2026, ...requirementTable,
  earnedTotalCredits: 0, earnedGeneralCredits: 0, earnedPrimaryMajorCredits: 0, earnedPrimaryMajorRequiredCredits: 0,
};

// 비회원 계획: 수강 중인 학기 2학년 1학기 — 앞 학기 이수(1학년 2학기 통계학(1)은 성적 없는 미이수) · 2학년 1학기 수강중 · 2학년 2학기 예정
// 1학년 과목 셋에 성적을 준다 — 성적 칩 · 학기 평점 · 평점 타일이 그림에 보인다
const grades = { U00911: 'A+', U00786: 'B+', U00801: 'A0' };
const planned = (code, status) => {
  const c = byCode(code);
  return {
    id: c._id, code: c.code, name: c.name, credits: c.credits, category: c.category, departmentId: department._id, status,
    ...(grades[code] ? { grade: grades[code] } : {}),
  };
};
const guestPlan = {
  id: 'guest-plan-help',
  currentSemester: { kind: 'semester', year: 2, term: 'spring' },
  semesters: [
    { year: 1, term: 'spring', courses: ['U00911', 'U00786', 'U00258'].map((code) => planned(code, 'completed')) },
    // 통계학(1)을 둘째에 둔다 — 모바일에서 그 상태 메뉴가 아래로 열려 바로 위 C프로그래밍의 성적 칩을 가리지 않는다.
    // 행렬및행렬식(1학년 1학기 과목)을 이 학기 끝에 옮겨 담는다 — 목록이 한 줄 길어져 아래로 열린 메뉴 밑에 꼬리말이 들어오지 않는다
    {
      year: 1, term: 'fall',
      courses: [
        planned('U00801', 'completed'),
        { ...planned('U00469', 'failed'), noCredit: true },
        ...['U00145', 'U00787', 'U00514'].map((code) => planned(code, 'completed')),
      ],
    },
    { year: 2, term: 'spring', courses: ['CEM001', 'CEM002', 'CEM050', 'CEM017', 'CEM010'].map((code) => planned(code, 'enrolled')) },
    { year: 2, term: 'fall', courses: ['CEM005', 'CEM031', 'CEM012'].map((code) => planned(code, 'planned')) },
  ],
};

// 학과 통계 (회원 화면): 이 학과 학생 128명 기준
const statCourses = ['U00786', 'CEM001', 'CEM012', 'CEM017', 'CEM008', 'CEM009', 'U00801', 'CEM010'].map(byCode);
const stats = {
  departmentId: department._id, departmentName: department.name, totalStudents: 128, updatedAt: '2026-04-15T00:30:00.000Z',
  courseStats: statCourses.map((c, i) => ({
    courseId: c._id, code: c.code, name: c.name, credits: c.credits, category: c.category,
    studentCount: 118 - i * 9, percentage: Math.round(((118 - i * 9) / 128) * 100),
    semesters: [{ year: c.recommendedYear, term: c.recommendedSemester }],
  })),
  semesterDistribution: [
    { year: 1, term: 'spring', avgCourses: 6.2, avgCredits: 17.4 },
    { year: 1, term: 'fall', avgCourses: 6.3, avgCredits: 17.8 },
    { year: 2, term: 'spring', avgCourses: 6.1, avgCredits: 16.9 },
    { year: 2, term: 'fall', avgCourses: 6.4, avgCredits: 18.2 },
  ],
};
const anonymousPlans = Array.from({ length: 12 }, (_, i) => ({
  anonymousId: `help-plan-${i + 1}`, semesterCount: 4 + (i % 4), totalCourses: 24 + (i % 12), totalCredits: 62 + (i % 12) * 3,
}));

// ── 브라우저 · 가짜 응답 ─────────────────────────────────────────────────

const origin = new URL(baseURL).origin;
const problems = { pageErrors: [], unexpectedAPI: [], blockedMethods: [] };
const report = [];
const browser = await chromium.launch(
  executablePath ? { headless: true, executablePath } : { headless: true, channel: 'chrome' }
);

/** 가짜 API 응답. 처리하지 않으면 null */
function fakeAPI(mode, request, url) {
  const { pathname } = url;
  const ok = (data) => ({ json: { success: true, data } });
  if (request.method() !== 'GET') return null;
  if (pathname === '/api/auth/session') {
    return {
      json: mode === 'member'
        ? {
            user: {
              id: 'help-member', name: profile.name, email: 'student@example.com', role: 'student',
              department: department._id, majorType: 'single', curriculumYear: 2026, onboardingCompleted: true,
            },
            expires: '2099-01-01T00:00:00.000Z',
          }
        : {},
    };
  }
  if (pathname === '/api/departments') return ok(departments);
  if (pathname === '/api/department-requirements') return ok({ ...requirementTable, availableMajorTypes: ['single', 'double', 'minor'] });
  if (pathname === '/api/courses') {
    let list = url.searchParams.get('common') === 'true' ? [] : courses;
    // 서버와 같은 조건으로 거른다 (course.service findAll)
    const q = url.searchParams;
    if (q.get('recommendedYear')) list = list.filter((c) => c.recommendedYear === Number(q.get('recommendedYear')));
    if (q.get('recommendedSemester')) list = list.filter((c) => c.recommendedSemester === q.get('recommendedSemester'));
    if (q.get('semester')) list = list.filter((c) => c.semesters.includes(q.get('semester')));
    if (q.get('category')) list = list.filter((c) => c.category === q.get('category'));
    const search = q.get('search')?.toLowerCase();
    if (search) list = list.filter((c) => `${c.name} ${c.code}`.toLowerCase().includes(search));
    return ok(list);
  }
  if (pathname === '/api/statistics/department') return ok(stats);
  if (pathname === '/api/statistics/anonymous-plans') {
    const page = Number(url.searchParams.get('page') || 1);
    const limit = Number(url.searchParams.get('limit') || 3);
    return ok({ plans: anonymousPlans.slice((page - 1) * limit, page * limit), total: anonymousPlans.length, page, limit });
  }
  if (pathname === '/api/notifications/unread-count') return ok({ count: 0 });
  if (pathname === '/api/notifications') return ok({ notifications: [], total: 0 });
  if (pathname === '/api/users/me') return ok({ ...profile, id: 'help-member', department });
  return null;
}

/** mode: 'onboarding'(비회원 · 학과 없음) · 'guest'(비회원 · 계획 있음) · 'member'(회원) */
async function openPage(mode, viewport, routePath) {
  const mobile = viewport.width < 768;
  const context = await browser.newContext({
    viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile,
    locale: 'ko-KR', timezoneId: 'Asia/Seoul', reducedMotion: 'reduce', serviceWorkers: 'block',
  });
  await context.clock.setFixedTime(FIXED_NOW);
  // 미들웨어는 이 쿠키가 있으면 로그인 없이 통과시킨다. 회원 화면은 아래 /api/auth/session 응답이 정한다.
  await context.addCookies([{ name: 'guest-mode', value: 'true', url: baseURL }]);
  await context.addInitScript(({ mode, profile, requirement, guestPlan }) => {
    sessionStorage.setItem('guest-session', JSON.stringify({ state: { isGuest: mode !== 'member' }, version: 0 }));
    if (mode === 'member') return;
    const guestProfile = mode === 'onboarding' ? { name: '게스트' } : profile;
    localStorage.setItem('guest-profile', JSON.stringify({ state: guestProfile, version: 0 }));
    if (mode === 'guest') {
      localStorage.setItem('guest-graduation', JSON.stringify({ state: { requirement }, version: 0 }));
      localStorage.setItem('guest-plans', JSON.stringify({ state: { plan: guestPlan }, version: 0 }));
    }
  }, { mode, profile, requirement, guestPlan });

  // 모든 요청을 한 곳에서 정한다 (위 머리말의 순서). 외부 출처의 /api/ 는 가짜 응답에 닿지 않는다.
  await context.route('**/*', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    // (1) 다른 출처 · Sentry 터널: 끊는다 (dev 청크 이름에 'sentry' 가 들어 있어 글자로 막으면 앱 스크립트가 끊긴다)
    if (url.origin !== origin || url.pathname.startsWith('/monitoring')) return route.abort();
    // (2) 이 서버의 API: 가짜 응답만
    if (url.pathname.startsWith('/api/')) {
      const response = fakeAPI(mode, request, url);
      if (response) return route.fulfill(response);
      problems.unexpectedAPI.push(`${request.method()} ${url.pathname}${url.search}`);
      return route.fulfill({ status: 404, json: { success: false, error: 'not handled by help capture fixtures' } });
    }
    // (3) 나머지: GET 만
    if (request.method() !== 'GET') {
      problems.blockedMethods.push(`${request.method()} ${url.pathname}`);
      return route.abort();
    }
    return route.continue();
  });

  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (error) => problems.pageErrors.push(`${routePath}: ${error.message}`));
  await page.goto(new URL(routePath, baseURL).href, { waitUntil: 'networkidle' });
  // Next 개발 도구 표시는 앱 화면이 아니다
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/** 두 프레임 기다린다 (스크롤 · 상태 변화가 그려진 뒤) */
const settle = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

/** 요소들의 합친 사각형 (뷰포트 좌표) */
async function unionRect(locators) {
  const boxes = [];
  for (const locator of locators) {
    await locator.waitFor({ state: 'visible' });
    const box = await locator.boundingBox();
    assert.ok(box, '사각형을 읽지 못함');
    boxes.push(box);
  }
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { left, top, right, bottom };
}

const round2 = (value) => Math.round(value * 100) / 100;

/** 잘라 찍을 영역 안에 보이는 글자 · 아이콘 · 입력값의 사각형 (영역 기준 CSS px) */
function contentRects(page, clip) {
  return page.evaluate(({ x, y, width, height }) => {
    const out = [];
    const hidden = (el) => {
      for (let a = el; a; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.display === 'none' || Number(cs.opacity) === 0) return true;
      }
      return getComputedStyle(el).visibility !== 'visible';
    };
    // 넘침을 자르는 조상 상자 안쪽만 (말줄임 · 가로 스크롤 줄)
    const clipped = (el, r) => {
      let { left, top, right, bottom } = r;
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
        const b = a.getBoundingClientRect();
        if (cs.overflowX !== 'visible') { left = Math.max(left, b.left); right = Math.min(right, b.right); }
        if (cs.overflowY !== 'visible') { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
      }
      return { left, top, right, bottom };
    };
    // 위에 다른 것(열린 메뉴 등)이 덮고 있으면 보이지 않는 글자다
    const onTop = (el, r) => {
      const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return !!hit && (hit === el || el.contains(hit) || hit.contains(el));
    };
    const add = (el, rect) => {
      const r = clipped(el, rect);
      if (r.right - r.left < 0.5 || r.bottom - r.top < 0.5) return;
      if (r.right <= x || r.left >= x + width || r.bottom <= y || r.top >= y + height) return;
      if (!onTop(el, r)) return;
      out.push({ left: r.left - x, top: r.top - y, right: r.right - x, bottom: r.bottom - y });
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!el || !node.textContent.trim() || el.closest('script, style, noscript, svg') || hidden(el)) continue;
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) add(el, r);
    }
    for (const el of document.querySelectorAll('svg, img, input, select, textarea')) {
      if (el.parentElement?.closest('svg') || hidden(el)) continue;
      const r = el.getBoundingClientRect();
      if (el.matches('input, select, textarea')) {
        if (el.matches('input[type=checkbox], input[type=radio], input[type=hidden]')) continue;
        if (el.matches('input, textarea') && !el.value && !el.placeholder) continue;
        const cs = getComputedStyle(el);
        const px = (v) => parseFloat(v) || 0;
        add(el, {
          left: r.left + px(cs.borderLeftWidth) + px(cs.paddingLeft),
          right: r.right - px(cs.borderRightWidth) - px(cs.paddingRight),
          top: r.top + px(cs.borderTopWidth) + px(cs.paddingTop),
          bottom: r.bottom - px(cs.borderBottomWidth) - px(cs.paddingBottom),
        });
      } else add(el, r);
    }
    return out;
  }, clip);
}

// ── 강조 번호 칸 자리 ─────────────────────────────────────────────────
// 도움말의 강조 그리기(HelpFigure.tsx MarkLayer)와 같은 식 — 함께 고친다.
// s = 찍은 화면 1px 이 도움말에서 몇 px 로 보이는가. 아래 크기는 모두 찍은 화면 px.
const ringOut = (s) => 2 / s + 2; // 대상 → 테두리 바깥 끝 (2px + 2u)
const badgeSize = (s) => Math.min(20, Math.max(14, 22 * s)) / s; // 번호 칸 한 변 clamp(14px, 22u, 20px)
const BADGE_HALO = 1.5; // 번호 칸 둘레 흰 테 (화면 px)
const FIGURE_PAD = 10; // 그림 틀 · 확대 화면의 그림 둘레 여백 (화면 px) — 번호 칸이 그림 밖으로 나가도 되는 만큼
/**
 * 도움말 본문에서 그림 상자가 가장 좁을 때의 폭 (CSS px): 데스크톱 그림은 768 폭 화면의 본문, 모바일 그림은 360 폭 휴대폰.
 * 원본 크기(DPR 1)는 s = 2 다. 이 사이 모든 크기에서 번호 칸 · 테두리가 글자에 닿지 않아야 한다.
 * 도움말(HelpFigure.tsx HELP_FIGURE_MIN_BOX)은 화면이 낮아도 그림 상자를 이 폭보다 좁히지 않는다 — 같은 값이다, 함께 고친다
 * (tests/help-page.test.ts 가 두 값이 같은지 확인한다).
 */
const MIN_BOX = { desktop: 396, mobile: 280 };
const PLACEMENTS = ['tl', 'tr', 'l', 'r', 't', 'b', 'bl', 'br'];

const grow = (r, d) => ({ left: r.left - d, top: r.top - d, right: r.right + d, bottom: r.bottom + d });
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const contains = (outer, inner) =>
  inner.left >= outer.left && inner.right <= outer.right && inner.top >= outer.top && inner.bottom <= outer.bottom;

function badgeRect(placement, t, s) {
  const b = badgeSize(s);
  const o = ringOut(s);
  const cy = (t.top + t.bottom) / 2;
  const box = (left, top) => ({ left, top, right: left + b, bottom: top + b });
  switch (placement) {
    case 'tl': return box(t.left - b, t.top - b);
    case 'tr': return box(t.right, t.top - b);
    case 'bl': return box(t.left - b, t.bottom);
    case 'br': return box(t.right, t.bottom);
    case 'l': return box(t.left - o - b, cy - b / 2);
    case 'r': return box(t.right + o, cy - b / 2);
    case 't': return box(t.left - o, t.top - o - b);
    case 'b': return box(t.left - o, t.bottom + o);
    default: throw new Error(placement);
  }
}

/** 강조마다 테두리가 글자에 닿지 않는지 확인하고, 번호 칸이 아무것도 덮지 않는 첫 자리를 고른다 */
function placeBadges(file, marks, content, size, minBox) {
  const scales = [];
  for (let s = Math.min(1, minBox / size.width); s < 2; s += 0.02) scales.push(s);
  scales.push(2);
  for (const mark of marks) {
    const t = mark.rect;
    const own = (c) => contains(grow(t, 1), c);
    for (const s of scales) {
      const ring = grow(t, ringOut(s));
      const touched = content.find((c) => !own(c) && overlaps(c, ring));
      assert.ok(!touched, `${file}: 강조 ${mark.n} 테두리가 글자에 닿는다 (s ${s.toFixed(2)}) ${JSON.stringify(touched)}`);
      const other = marks.find((m) => m !== mark && overlaps(grow(m.rect, ringOut(s)), ring));
      assert.ok(!other, `${file}: 강조 ${mark.n} · ${other?.n} 테두리가 겹친다 (s ${s.toFixed(2)})`);
    }
  }
  const placed = [];
  for (const mark of marks) {
    // 그림 안에 들어가는 자리를 먼저, 없으면 그림 둘레 여백까지
    const free = (placement, pad) =>
      scales.every((s) => {
        const r = grow(badgeRect(placement, mark.rect, s), BADGE_HALO / s);
        const out = pad / s;
        if (r.left < -out || r.top < -out || r.right > size.width + out || r.bottom > size.height + out) return false;
        if (content.some((c) => overlaps(c, r))) return false;
        if (marks.some((m) => m !== mark && overlaps(grow(m.rect, ringOut(s)), r))) return false;
        return placed.every((p) => !overlaps(grow(badgeRect(p.badge, p.rect, s), BADGE_HALO / s), r));
      });
    const badge = PLACEMENTS.find((p) => free(p, 0)) ?? PLACEMENTS.find((p) => free(p, FIGURE_PAD));
    assert.ok(badge, `${file}: 강조 ${mark.n} 번호 칸을 둘 빈자리가 없다`);
    placed.push({ ...mark, badge });
  }
  return placed;
}

/**
 * 한 장 찍기. region: 담을 요소들(합친 사각형 + pad), marks: [{ n, targets }] 강조할 요소들.
 * 영역의 위가 topInset 에 오게 스크롤한 뒤, 뷰포트 안에서 잘라 찍는다(전체 페이지 캡처는 dvh · sticky 배치를 바꾸므로 쓰지 않는다).
 * open: 스크롤을 마친 뒤 연다(메뉴는 화면이 움직이면 닫힌다). 열린 요소는 popup 에 넣어 영역에 더한다.
 * clipBottom: 영역 아래를 이 요소의 위에서 자른다(긴 목록의 일부만).
 */
async function shoot(page, file, {
  region, open, popup = [], marks = [], pad = 16, padBottom = pad, topInset = 16, clipTop = 0, bottomLimit,
}) {
  const mobile = page.viewportSize().width < 768;
  await page.mouse.move(1, 1);
  let rect = await unionRect(region);
  const scrollBy = rect.top - pad - topInset;
  if (Math.abs(scrollBy) > 0.5) {
    await page.evaluate((dy) => window.scrollBy(0, dy), scrollBy);
    await settle(page);
  }
  if (open) {
    await open();
    // 누른 자리의 마우스 올림 표시(과목 카드의 ✕ 등)는 그림에 넣지 않는다
    await page.mouse.move(1, 1);
    await settle(page);
  }
  rect = await unionRect([...region, ...popup]);
  const viewport = page.viewportSize();
  const clip = {
    x: Math.max(0, Math.floor(rect.left - pad)),
    // clipTop: 붙박이 머리말 아래부터 (페이지 맨 위라 더 스크롤되지 않을 때 머리말이 들어오지 않게)
    y: Math.max(clipTop, Math.floor(rect.top - pad)),
  };
  clip.width = Math.min(viewport.width, Math.ceil(rect.right + pad)) - clip.x;
  clip.height = Math.ceil(rect.bottom + padBottom) - clip.y;
  const limit = bottomLimit ?? viewport.height;
  assert.ok(clip.y + clip.height <= limit, `${file}: 영역이 화면 아래로 넘친다 (${clip.y + clip.height} > ${limit})`);

  const targets = [];
  for (const { n, targets: locators } of marks) {
    const r = await unionRect(locators);
    targets.push({ n, rect: { left: r.left - clip.x, top: r.top - clip.y, right: r.right - clip.x, bottom: r.bottom - clip.y } });
  }
  const content = await contentRects(page, clip);
  const placed = placeBadges(file, targets, content, clip, mobile ? MIN_BOX.mobile : MIN_BOX.desktop);
  report.push({ file, width: clip.width, height: clip.height, content, marks: placed });
  const markList = placed.map(({ n, rect: r, badge }) => ({
    n,
    x: round2((r.left / clip.width) * 100),
    y: round2((r.top / clip.height) * 100),
    w: round2(((r.right - r.left) / clip.width) * 100),
    h: round2(((r.bottom - r.top) / clip.height) * 100),
    badge,
  }));
  for (const m of markList) {
    assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.w <= 100.01 && m.y + m.h <= 100.01, `${file}: 강조 ${m.n} 이 그림 밖이다`);
  }

  const png = await page.screenshot({ clip, animations: 'disabled', caret: 'hide', scale: 'device' });
  await fs.writeFile(path.join(outputDir, `${file}.png`), png);
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  assert.equal(width, clip.width * 2, `${file}: 폭이 2배가 아니다`);
  assert.equal(height, clip.height * 2, `${file}: 높이가 2배가 아니다`);
  assert.ok(png.length <= 400 * 1024, `${file}: ${Math.round(png.length / 1024)}KB — 400KB 를 넘는다`);
  console.log(`${file}.png ${width}x${height} ${Math.round(png.length / 1024)}KB, 강조 ${markList.map((m) => `${m.n}:${m.badge}`).join(' ') || '없음'}`);
  return { src: `/help/${file}.png`, width, height, marks: markList };
}

/** 직접 그린 드롭다운(role=combobox 버튼)에서 고른다 */
async function pick(page, combobox, option) {
  await combobox.click();
  await page.getByRole('option', { name: option, exact: true }).click();
  // 고른 뒤 드롭다운으로 돌아온 포커스 링이 강조처럼 보이지 않게 한다
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  await settle(page);
}

/** 모바일(390) 캡처: 붙박이 상단바(52) 아래 · 하단 탭(84) 위만 */
const MOBILE_SHOT = { topInset: MOBILE_TOP, clipTop: MOBILE_HEADER, bottomLimit: MOBILE_BOTTOM };

const figures = {};

try {
  await fs.mkdir(outputDir, { recursive: true });

  // 1. 초기 설정 1단계 (비회원) — 데스크톱 · 모바일
  for (const [viewport, file] of [[DESKTOP, 'onboarding-step1'], [MOBILE, 'onboarding-step1-mobile']]) {
    const page = await openPage('onboarding', viewport, '/onboarding');
    const panel = page.locator('section[aria-labelledby="onboarding-profile-title"]');
    await panel.waitFor();
    const departmentInput = page.getByRole('combobox', { name: '학과', exact: true });
    await departmentInput.click();
    await page.getByRole('option', { name: department.name, exact: true }).click();
    await page.getByRole('spinbutton', { name: '입학연도', exact: true }).fill('2025');
    await page.getByRole('heading', { name: '초기 설정', exact: true }).click();
    await page.getByRole('button', { name: '+ 복수전공 추가', exact: true }).waitFor();
    await settle(page);
    const field = (label) => panel.locator('div.min-w-0.flex-col').filter({ has: page.getByText(label, { exact: true }) }).first();
    figures[file] = await shoot(page, file, {
      region: [page.getByRole('heading', { name: '초기 설정', exact: true }), panel],
      ...(viewport === MOBILE ? { pad: 12, ...MOBILE_SHOT } : {}),
      marks: [
        { n: 1, targets: [field('학과'), field('입학연도')] },
        { n: 2, targets: [field('수강 중인 학기')] },
        { n: 3, targets: [panel.locator('#onboarding-major-type-label'), panel.getByRole('group', { name: '복수전공 / 부전공' })] },
        { n: 4, targets: [panel.getByRole('button', { name: '다음', exact: true })] },
      ],
    });
    await page.context().close();
  }

  // 2. 수강 계획 — 학기 고르기 · 과목 담기 (비회원, 데스크톱): 2학년만 보고 2학년 2학기를 고른 뒤 과목 리스트를 2학년 2학기로 거른다
  {
    const page = await openPage('guest', DESKTOP, '/planner');
    const roadmap = page.getByRole('region', { name: '학기별 계획', exact: true });
    await roadmap.waitFor();
    await roadmap.getByRole('group', { name: '학년 필터' }).getByRole('button', { name: '2학년', exact: true }).click();
    const head = roadmap.locator('[data-semester-head="2-fall"]');
    await head.click();
    await roadmap.getByText('여기에 추가돼요', { exact: true }).waitFor();
    const catalog = page.getByRole('complementary', { name: '과목 리스트', exact: true });
    await pick(page, catalog.getByRole('combobox', { name: '학년', exact: true }), '2학년');
    await pick(page, catalog.getByRole('combobox', { name: '학기', exact: true }), '2학기');
    const addButton = catalog.getByRole('button', { name: '마이크로프로세서실험 2학년 2학기에 추가', exact: true });
    await addButton.waitFor();
    const yearColumn = roadmap.locator('div.row-span-2').first();
    // 과목 리스트는 넷째 줄까지 (다섯째 줄의 윗줄 1px 로 닫는다)
    const fourthRow = catalog.locator('ul').first().locator(':scope > li').nth(3);
    figures['plan-add'] = await shoot(page, 'plan-add', {
      region: [roadmap.getByRole('group', { name: '학년 필터' }), yearColumn, catalog.getByRole('heading', { name: '과목 리스트' }), fourthRow],
      padBottom: 1,
      marks: [
        { n: 1, targets: [head] },
        { n: 2, targets: [addButton.locator('span').first()] },
      ],
    });

    // 3. 과목 상태 (같은 화면, 전체 학년): 수강 중인 학기 드롭다운 + 지난 학기 과목의 상태 칩 메뉴
    await roadmap.getByRole('group', { name: '학년 필터' }).getByRole('button', { name: '전체', exact: true }).click();
    await head.click(); // 학기 선택을 푼다
    await settle(page);
    const control = roadmap.locator('div').filter({ has: page.getByText('수강 중인 학기', { exact: true }) }).filter({ has: page.getByRole('combobox') }).last();
    const chip = roadmap.getByRole('button', { name: '통계학(1) 상태, 미이수', exact: true });
    const menu = page.getByRole('menu', { name: '통계학(1) 상태', exact: true });
    const firstRow = [roadmap.locator('div.row-span-2').nth(0), roadmap.locator('div.row-span-2').nth(1)];
    // 아래로 열린 메뉴가 1 · 2학년 줄보다 길다 — 3학년 줄 끝까지 담아 그림 아래 끝이 글자를 자르지 않게 한다
    const thirdYear = roadmap.locator('div.row-span-2').nth(2);
    figures['plan-status'] = await shoot(page, 'plan-status', {
      region: [roadmap.getByRole('group', { name: '학년 필터' }), control, ...firstRow, thirdYear],
      open: () => chip.click(),
      popup: [menu],
      marks: [
        { n: 1, targets: [control] },
        { n: 2, targets: [chip] },
      ],
    });

    // 4. 졸업 요건 요약 (같은 화면)
    await page.keyboard.press('Escape');
    await settle(page);
    const summary = page.locator('section[aria-labelledby="req-title"]');
    figures['requirements-summary'] = await shoot(page, 'requirements-summary', {
      region: [summary],
      marks: [{ n: 1, targets: [summary.getByRole('button', { name: '요건 수정', exact: true })] }],
    });
    await page.context().close();
  }

  // 5 · 6 · 7. 수강 계획 모바일 (비회원, 390) — 과목 담기 · 과목 상태 · 졸업 요건 요약(연필 모양 '요건 수정')
  {
    const page = await openPage('guest', MOBILE, '/planner');
    const view = page.locator('section[aria-labelledby="m-sem-title"]');
    await view.waitFor();
    const years = view.getByRole('group', { name: '학년 선택' });
    const terms = view.getByRole('group', { name: '학기 전환' });
    await terms.getByText('2학기', { exact: true }).click();
    await page.getByRole('heading', { name: '2학년 2학기', exact: true }).waitFor();
    await settle(page);
    const addCourse = view.getByRole('button', { name: '과목 추가', exact: true });
    figures['plan-add-mobile'] = await shoot(page, 'plan-add-mobile', {
      region: [view],
      pad: 0,
      ...MOBILE_SHOT,
      marks: [
        { n: 1, targets: [years, terms] },
        { n: 2, targets: [addCourse] },
      ],
    });

    await years.getByText('1학년', { exact: true }).click();
    await page.getByRole('heading', { name: '1학년 2학기', exact: true }).waitFor();
    await settle(page);
    const control = page.locator('div.bg-fill').filter({ has: page.getByText('수강 중인 학기', { exact: true }) }).first();
    const chip = view.getByRole('button', { name: '통계학(1) 상태, 미이수', exact: true });
    const menu = page.getByRole('menu', { name: '통계학(1) 상태', exact: true });
    figures['plan-status-mobile'] = await shoot(page, 'plan-status-mobile', {
      region: [control, view.locator('h2'), chip],
      open: () => chip.click(),
      popup: [menu],
      pad: 12,
      ...MOBILE_SHOT,
      marks: [
        { n: 1, targets: [control] },
        { n: 2, targets: [chip] },
      ],
    });

    await page.keyboard.press('Escape');
    await settle(page);
    const summary = page.locator('section[aria-labelledby="req-title"]');
    const pencil = summary.getByRole('button', { name: '요건 수정', exact: true });
    figures['requirements-summary-mobile'] = await shoot(page, 'requirements-summary-mobile', {
      region: [summary],
      pad: 0,
      ...MOBILE_SHOT,
      marks: [{ n: 1, targets: [pencil.locator('svg')] }],
    });
    await page.context().close();
  }

  // 8 · 9. 학과 통계 — 인기 과목 (회원) — 데스크톱 · 모바일(이수구분 줄 + 인기 과목)
  for (const [viewport, file] of [[DESKTOP, 'statistics-popular'], [MOBILE, 'statistics-popular-mobile']]) {
    const page = await openPage('member', viewport, '/statistics');
    const popular = page.locator('section[aria-labelledby="popular-title"]');
    await popular.getByText('논리회로', { exact: true }).waitFor();
    const region = viewport === MOBILE
      ? [page.getByRole('group', { name: '이수구분 필터' }).first(), popular]
      : [popular];
    figures[file] = await shoot(page, file, { region, ...(viewport === MOBILE ? { pad: 0, ...MOBILE_SHOT } : {}) });
    await page.context().close();
  }

  assert.deepEqual(problems.pageErrors, [], '페이지 오류');
  assert.deepEqual(problems.unexpectedAPI, [], '가짜 응답이 없는 API 요청');
  assert.deepEqual(problems.blockedMethods, [], 'GET 이 아닌 요청');

  // 그림 목록 파일 — 이름 순서 고정, 같은 화면이면 같은 내용
  const names = Object.keys(figures).sort();
  const body = names
    .map((name) => {
      const f = figures[name];
      const marks = f.marks
        .map((m) => `      { n: ${m.n}, x: ${m.x}, y: ${m.y}, w: ${m.w}, h: ${m.h}, badge: '${m.badge}' },`)
        .join('\n');
      return [
        `  '${name}': {`,
        `    src: '${f.src}',`,
        `    width: ${f.width},`,
        `    height: ${f.height},`,
        f.marks.length ? `    marks: [\n${marks}\n    ],` : '    marks: [],',
        '  },',
      ].join('\n');
    })
    .join('\n');
  const source = [
    '// 자동 생성 — scripts/capture-help-screenshots.mjs (npm run help:screenshots) 가 만든다. 직접 고치지 않는다.',
    '// 그림마다 파일 경로 · 실제 크기(px, deviceScaleFactor 2) · 강조(번호, 그림 크기 대비 비율 %, 번호 칸 자리).',
    '',
    "import type { HelpFigureData } from './helpFigureTypes';",
    '',
    'export const helpFigures = {',
    body,
    '} satisfies Record<string, HelpFigureData>;',
    '',
  ].join('\n');
  await fs.writeFile(manifestFile, source);
  if (process.env.HELP_CAPTURE_REPORT) await fs.writeFile(process.env.HELP_CAPTURE_REPORT, `${JSON.stringify(report, null, 1)}
`);
  console.log(`PASS: 그림 ${names.length}장과 목록 파일, 모든 API 요청을 가짜 응답으로 처리`);
} finally {
  await browser.close();
}

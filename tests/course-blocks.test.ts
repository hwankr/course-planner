import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test, { before, beforeEach, mock } from 'node:test';
import mongoose from 'mongoose';
import React, { createElement, type FunctionComponent, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DndContext } from '@dnd-kit/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { COURSE_BLOCK_CATEGORIES, COURSE_BLOCK_CREDITS, courseBlockCode, courseBlockName, isCourseBlockCode } from '../src/lib/courseBlock';
import { MAX_COURSES_PER_SEMESTER } from '../src/lib/constants';
import { computeCurrentTotals } from '../src/lib/graduationDelta';
import type { GraduationRequirementInput, MajorAttributionContext, RequirementCategory } from '../src/types';
import type { GuestCustomCourse } from '../src/stores/guestCourseStore';
import type { GuestPlan } from '../src/stores/guestPlanStore';
import type * as CardModule from '../src/components/features/CourseCard';
import type * as CatalogModule from '../src/components/features/CourseCatalog';
import type * as ImportModule from '../src/components/providers/GuestPlanImportPrompt';
import type { useGuestStore as GuestStore } from '../src/stores/guestStore';
import type { useGuestProfileStore as GuestProfileStore } from '../src/stores/guestProfileStore';

// 기본 블록: 규칙(순서 · 코드 · 이름 · 판단), 서버의 전공 블록 넣기, 졸업 요건 집계, 비회원 계획 가져오기,
// 과목 블록의 코드 숨김, 과목 리스트의 두 보기(교육과정 / 기본 블록).

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/course-planner-test';
process.env.NEXTAUTH_SECRET ||= 'test-nextauth-secret';
process.env.GOOGLE_CLIENT_ID ||= 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET ||= 'test-google-client-secret';

(globalThis as typeof globalThis & {
  mongooseCache?: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
}).mongooseCache = { conn: mongoose, promise: null };

// 비회원 스토어(persist)는 만들 때 저장소를 잡으므로 저장소를 먼저 흉내 내고 모듈을 불러온다
const memoryStorage = () => {
  const memory = new Map<string, string>();
  return {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, String(value)),
    removeItem: (key: string) => void memory.delete(key),
    clear: () => memory.clear(),
    key: (index: number) => Array.from(memory.keys())[index] ?? null,
    get length() {
      return memory.size;
    },
  };
};
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: memoryStorage() });
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: memoryStorage() });

let CourseCard: typeof CardModule.CourseCard;
let courseCardText: typeof CardModule.courseCardText;
let CourseCatalog: typeof CatalogModule.CourseCatalog;
let runGuestPlanImport: typeof ImportModule.runGuestPlanImport;
let useGuestStore: typeof GuestStore;
let useGuestProfileStore: typeof GuestProfileStore;
let SessionProvider: FunctionComponent<{ session: null; children?: ReactNode }>;

before(async () => {
  ({ CourseCard, courseCardText } = await import('../src/components/features/CourseCard'));
  ({ CourseCatalog } = await import('../src/components/features/CourseCatalog'));
  ({ runGuestPlanImport } = await import('../src/components/providers/GuestPlanImportPrompt'));
  ({ useGuestStore } = await import('../src/stores/guestStore'));
  ({ useGuestProfileStore } = await import('../src/stores/guestProfileStore'));
  ({ SessionProvider } = (await import('next-auth/react')) as unknown as { SessionProvider: typeof SessionProvider });
});

// zustand v5 는 서버 그리기에서 스토어의 처음 상태(getInitialState)를 읽는다 — 거기에 값을 넣어 그리고 테스트마다 되돌린다
type ServerStore = { getInitialState: () => object };
const originals = new Map<ServerStore, Record<string, unknown>>();
function serverState(store: ServerStore, patch: object) {
  const initial = store.getInitialState() as Record<string, unknown>;
  if (!originals.has(store)) originals.set(store, { ...initial });
  Object.assign(initial, patch);
}
beforeEach(() => {
  for (const [store, saved] of originals) Object.assign(store.getInitialState(), saved);
});

const actorId = '64d000000000000000000001';
const primary = '64d000000000000000000002';
const secondary = '64d000000000000000000003';
const unrelated = '64d000000000000000000004';
const planId = '64d000000000000000000005';
const blockId = '64d000000000000000000006';

// ============================================
// R1. 규칙
// ============================================

test('기본 블록은 이수구분 7개 × 1 · 2 · 3학점이고, 순서와 이름이 정해져 있다', () => {
  assert.deepEqual(COURSE_BLOCK_CATEGORIES.map((category) => courseBlockName(category, 3)), [
    '전공핵심 3학점', '전공필수 3학점', '전공선택 3학점', '교양필수 3학점', '교양선택 3학점', '자유선택 3학점', '교직 3학점',
  ]);
  assert.deepEqual([...COURSE_BLOCK_CREDITS], [1, 2, 3]);
  assert.equal(courseBlockName('teaching', 1), '교직 1학점');
});

test('블록 코드는 이미 저장된 블록과 같은 형식이다: PLH-<머리글자>-<시각 36진수 대문자>', () => {
  const now = Date.UTC(2026, 11, 11, 3, 4, 5, 678);
  const expected: Record<RequirementCategory, string> = {
    major_required: 'PLH-MR-', major_compulsory: 'PLH-MC-', major_elective: 'PLH-ME-',
    general_required: 'PLH-GR-', general_elective: 'PLH-GE-', free_elective: 'PLH-FE-', teaching: 'PLH-T-',
  };
  for (const category of COURSE_BLOCK_CATEGORIES) {
    assert.equal(courseBlockCode(category, now), `${expected[category]}${now.toString(36).toUpperCase()}`);
  }
  assert.match(courseBlockCode('general_elective'), /^PLH-GE-[0-9A-Z]+$/);
});

test('기본 블록인지는 코드가 PLH- 로 시작하는지로만 정한다', () => {
  for (const code of ['PLH-GE-ABC123', 'PLH-T-1', 'plh-me-abc', courseBlockCode('major_required')]) assert.equal(isCourseBlockCode(code), true, code);
  for (const code of ['CUS-ABC123', 'CSE2001', 'PLHX-1', 'PLH', 'XPLH-GE-1', '', undefined, null]) assert.equal(isCourseBlockCode(code), false, String(code));
});

// ============================================
// R4. 서버 — 학과 없는 전공 블록을 departmentId 와 함께 넣는다
// ============================================

type PlanEntry = { course: mongoose.Types.ObjectId; status: string; category?: string; departmentId?: string };

/** 본인이 만든 학과 없는 전공 블록 과목과 빈 학기 하나가 있는 계획. count = 그 학기에 이미 있는 과목 수 */
async function blockService(t: { mock: { method: typeof test.mock.method } }, { category = 'major_elective' as RequirementCategory, majorType = 'double', count = 0 } = {}) {
  const [{ default: Course }, { default: Plan }, { default: User }, { planService, PlanInputError }] = await Promise.all([
    import('../src/models/Course'),
    import('../src/models/Plan'),
    import('../src/models/User'),
    import('../src/services/plan.service'),
  ]);
  const courses: PlanEntry[] = Array.from({ length: count }, () => ({ course: new mongoose.Types.ObjectId(), status: 'planned' }));
  const plan = {
    semesters: [{ year: 1, term: 'spring', courses }],
    async save() { return this; },
    async populate() { return this; },
  };
  const course = { _id: new mongoose.Types.ObjectId(blockId), code: courseBlockCode(category), category, createdBy: new mongoose.Types.ObjectId(actorId) };
  const user = {
    department: new mongoose.Types.ObjectId(primary),
    secondaryDepartment: new mongoose.Types.ObjectId(secondary),
    majorType, curriculumYear: 2026,
  };
  t.mock.method(Course as never, 'findOne' as never, (async () => course) as never);
  t.mock.method(Plan as never, 'findById' as never, (async () => plan) as never);
  t.mock.method(User as never, 'findById' as never, (() => ({ select: () => ({ lean: async () => user }) })) as never);
  const add = (departmentId?: string) => planService.addCourseToSemester({ planId, actorId, year: 1, term: 'spring', courseId: blockId, departmentId });
  return { plan, add, PlanInputError };
}

test('전공 블록은 주전공 · 복수전공 · 부전공 학과로 넣을 수 있고, 저장된 이수구분과 그 departmentId 로 들어간다', async (t) => {
  for (const category of ['major_required', 'major_compulsory', 'major_elective'] as const) {
    for (const majorType of ['double', 'minor']) {
      for (const departmentId of [primary, secondary]) {
        const { plan, add } = await blockService(t, { category, majorType });
        await add(departmentId);
        const [entry] = plan.semesters[0].courses;
        assert.deepEqual([entry.course.toString(), entry.category, entry.departmentId], [blockId, category, departmentId]);
      }
    }
  }
});

test('허용되지 않은 학과면 전공 블록도 PlanInputError 이고 계획은 그대로다', async (t) => {
  for (const [majorType, departmentId] of [['double', unrelated], ['single', secondary]] as const) {
    const { plan, add, PlanInputError } = await blockService(t, { majorType });
    await assert.rejects(add(departmentId), (error: unknown) => error instanceof PlanInputError && /선택할 수 없는 학과/.test(error.message));
    assert.equal(plan.semesters[0].courses.length, 0);
  }
});

test('학기당 과목 수 제한은 상수 하나(10)로, 열한 번째 과목은 화면과 같은 문구로 거절한다', async (t) => {
  assert.equal(MAX_COURSES_PER_SEMESTER, 10);
  const nine = await blockService(t, { count: 9 });
  await nine.add(primary);
  assert.equal(nine.plan.semesters[0].courses.length, 10);
  const ten = await blockService(t, { count: 10 });
  await assert.rejects(ten.add(primary), { name: 'PlanInputError', message: '한 학기에 최대 10개 과목까지 추가할 수 있어요.' });
  assert.equal(ten.plan.semesters[0].courses.length, 10);
  // 화면과 서비스가 같은 글자(상수를 끼운 템플릿)를 쓴다
  const text = '`한 학기에 최대 ${MAX_COURSES_PER_SEMESTER}개 과목까지 추가할 수 있어요.`';
  const read = (file: string) => readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  assert.equal(read('src/services/plan.service.ts').split(text).length - 1, 2);
  assert.equal(read('src/components/features/CourseCatalog.tsx').split(text).length - 1, 1);
});

// ============================================
// R4. 졸업 요건 집계
// ============================================

const requirement = (majorType: 'single' | 'double' | 'minor') => ({
  majorType, totalCredits: 130, generalCredits: 30, primaryMajorCredits: 48, primaryMajorRequiredMin: 24,
  secondaryMajorCredits: 36, secondaryMajorRequiredMin: 18, minorCredits: 21, minorRequiredMin: 9,
}) as GraduationRequirementInput;
const blockEntry = (category: RequirementCategory, credits: number, departmentId?: string, status = 'completed') => ({
  id: `${category}-${departmentId}`, credits, category, departmentId, status,
});

test('전공 블록은 departmentId 의 전공 학점으로 세고, 전공핵심 블록은 그 전공의 핵심 학점에도 들어간다', () => {
  const courses = [
    blockEntry('major_elective', 3, primary), blockEntry('major_required', 2, primary),
    blockEntry('major_compulsory', 1, secondary), blockEntry('major_required', 3, secondary),
    blockEntry('general_elective', 2), blockEntry('free_elective', 3), blockEntry('teaching', 1),
  ];
  const context: MajorAttributionContext = { majorType: 'double', secondaryDepartmentId: secondary };
  const double = computeCurrentTotals([{ year: 1, term: 'spring', courses }], requirement('double'), context);
  assert.deepEqual(
    [double.primaryMajorEarned, double.primaryMajorRequiredEarned, double.secondaryMajorEarned, double.secondaryMajorRequiredEarned, double.generalEarned, double.totalEarned],
    [5, 2, 4, 3, 2, 15]
  );
  const minor = computeCurrentTotals([{ year: 1, term: 'spring', courses }], requirement('minor'), { ...context, majorType: 'minor' });
  assert.deepEqual([minor.primaryMajorEarned, minor.minorEarned, minor.minorRequiredEarned, minor.secondaryMajorEarned], [5, 4, 3, 0]);
  // 단일 전공 · 학과 없는 사용자(departmentId 없음)는 모두 주전공
  const single = computeCurrentTotals([{ year: 1, term: 'spring', courses: [blockEntry('major_required', 3, primary), blockEntry('major_elective', 2)] }], requirement('single'));
  assert.deepEqual([single.primaryMajorEarned, single.primaryMajorRequiredEarned], [5, 3]);
});

// ============================================
// R4. 비회원 계획 가져오기
// ============================================

test('비회원 계획의 전공 블록을 가져오면 과목에는 학과가 없고, 계획 항목에는 departmentId 가 있다', async () => {
  const block = (id: string, category: RequirementCategory, credits: number): GuestCustomCourse => ({
    _id: id, code: `PLH-${id.toUpperCase()}`, name: courseBlockName(category, credits), credits, department: '', prerequisites: [],
    semesters: ['spring', 'fall'], category, createdBy: 'guest', isActive: true, createdAt: '', updatedAt: '',
  });
  const customs = [block('guest-course-1', 'major_elective', 3), block('guest-course-2', 'major_required', 2), block('guest-course-3', 'general_elective', 1)];
  const entry = (course: GuestCustomCourse, departmentId?: string) => ({
    id: course._id, code: course.code, name: course.name, credits: course.credits, category: course.category, departmentId, status: 'planned' as const,
  });
  const guestPlan: GuestPlan = { id: 'guest-plan', semesters: [{ year: 1, term: 'spring', courses: [entry(customs[0], primary), entry(customs[1], secondary), entry(customs[2])] }] };

  const calls: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];
  const member = { _id: 'p-member', semesters: [] as Array<{ year: number; term: string; courses: Array<{ course: { _id: string }; status: string }> }> };
  let created = 0;
  const request = async (url: string, method = 'GET', body?: unknown) => {
    const sent = body === undefined ? undefined : (JSON.parse(JSON.stringify(body)) as Record<string, unknown>);
    calls.push({ method, path: url, body: sent });
    if (url === '/api/courses') return { _id: `member-${(created += 1)}` };
    if (url.endsWith('/semesters')) member.semesters.push({ year: sent!.year as number, term: sent!.term as string, courses: [] });
    else if (url.endsWith('/courses')) member.semesters[0].courses.push({ course: { _id: sent!.courseId as string }, status: 'planned' });
    return JSON.parse(JSON.stringify(member));
  };
  const counts = { imported: 0, skipped: 0 };
  await runGuestPlanImport({
    guestPlan,
    progress: { planId: 'p-member', customIds: {} },
    saveProgress: () => undefined,
    findCustomCourse: (id) => customs.find((course) => course._id === id),
    counts,
    request: request as <T>(url: string, method?: string, body?: unknown) => Promise<T>,
  });
  assert.deepEqual(counts, { imported: 3, skipped: 0 });
  const made = calls.filter((call) => call.path === '/api/courses').map((call) => call.body!);
  assert.equal(made.length, 3);
  for (const body of made) assert.equal('department' in body, false);
  assert.deepEqual(made.map((body) => [body.code, body.name, body.credits, body.category]), customs.map((c) => [c.code, c.name, c.credits, c.category]));
  const added = calls.filter((call) => call.method === 'POST' && call.path === '/api/plans/p-member/courses').map((call) => call.body);
  assert.deepEqual(added, [
    { year: 1, term: 'spring', courseId: 'member-1', departmentId: primary },
    { year: 1, term: 'spring', courseId: 'member-2', departmentId: secondary },
    { year: 1, term: 'spring', courseId: 'member-3' },
  ]);
});

// ============================================
// R6. 블록의 코드는 보이지 않는다
// ============================================

const card = (code: string, extra: object = {}) => ({ id: 'c1', code, name: '전공선택 3학점', credits: 3, category: 'major_elective' as const, status: 'completed' as const, ...extra });

test('기본 블록의 말풍선 · 모바일 과목 행에는 코드가 없고, 커스텀 · 교육과정 과목에는 있다', () => {
  assert.equal(courseCardText(card('PLH-ME-ABC123')).tooltipDetail, '전공선택 · 3학점 · 이수');
  assert.equal(courseCardText(card('PLH-ME-ABC123', { grade: 'A+' }), { departmentLabel: '복수전공' }).tooltipDetail, '전공선택 · 복수전공 · 3학점 · 이수 · 성적 A+');
  assert.equal(courseCardText(card('CUS-ABC123')).tooltipDetail, '전공선택 · CUS-ABC123 · 3학점 · 이수');
  assert.equal(courseCardText(card('CSE2001')).tooltipDetail, '전공선택 · CSE2001 · 3학점 · 이수');

  const row = (code: string, departmentLabel?: string) =>
    renderToStaticMarkup(createElement(CourseCard, { course: card(code), variant: 'row', departmentLabel })).match(/<span class="truncate">([^<]*)<\/span>/)?.[1];
  assert.equal(row('PLH-ME-ABC123'), '3학점');
  assert.equal(row('PLH-ME-ABC123', '복수전공'), '3학점 · 복수전공');
  assert.equal(row('CUS-ABC123'), 'CUS-ABC123 · 3학점');
  assert.equal(row('CSE2001', '부전공'), 'CSE2001 · 3학점 · 부전공');
});

// ============================================
// R2 · R3. 과목 리스트의 두 보기
// ============================================

function renderCatalog(profile: object, focusedSemester: { year: number; term: string } | null = { year: 1, term: 'spring' }) {
  serverState(useGuestStore, { isGuest: true });
  serverState(useGuestProfileStore, { departmentId: null, departmentName: null, secondaryDepartmentId: null, majorType: 'single', curriculumYear: 2026, ...profile });
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const html = renderToStaticMarkup(
    createElement(SessionProvider, { session: null },
      createElement(QueryClientProvider, { client },
        createElement(DndContext, null, createElement(CourseCatalog, { planCourseIds: [], onClickAdd: () => undefined, focusedSemester }))))
  );
  const courseQueries = client.getQueryCache().findAll({ queryKey: ['courses'] });
  client.clear();
  return { html, courseQueries };
}
/** 과목 조회의 켜짐 여부. 서버 렌더는 켜져 있어도 조회를 시작하지 않으니(fetchStatus 는 늘 idle) 조회 조건 자체를 본다 */
const courseQueryEnabled = (queries: ReturnType<typeof renderCatalog>['courseQueries']) => queries.map((query) => (query.options as { enabled?: unknown }).enabled);
/**
 * 과목이 있는 교육과정 보기. 서버 렌더는 조회하지 않으니 한 번 그려 생긴 조회에 과목을 채우고 다시 그린다.
 * 평면 보기는 검색어가 있어야 나오는데 서버 렌더에는 입력이 없다 — 빈 문자열로 시작하는 상태(검색어)를 search 로 시작하게 한다.
 */
function renderCourseList(courses: object[], search = '') {
  serverState(useGuestStore, { isGuest: true });
  serverState(useGuestProfileStore, { departmentId: primary, departmentName: '예시학과', secondaryDepartmentId: null, majorType: 'single', curriculumYear: 2026 });
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  const tree = createElement(SessionProvider, { session: null },
    createElement(QueryClientProvider, { client },
      createElement(DndContext, null, createElement(CourseCatalog, { planCourseIds: [], onClickAdd: () => undefined, focusedSemester: { year: 1, term: 'spring' } }))));
  const useState = React.useState as (initial?: unknown) => unknown;
  const typed = mock.method(React as { useState: typeof useState }, 'useState', (initial?: unknown) => useState(initial === '' ? search : initial));
  try {
    renderToStaticMarkup(tree);
    for (const query of client.getQueryCache().findAll({ queryKey: ['courses'] })) client.setQueryData(query.queryKey, courses);
    return renderToStaticMarkup(tree);
  } finally {
    typed.mock.restore();
    client.clear();
  }
}
/** 마크업의 요소마다 태그 · 이름 · 클래스 · 조상 (React 가 속성 안의 < > 를 이스케이프하므로 태그는 > 에서 끝난다) */
interface MarkupElement { tag: string; label: string; classes: string[]; ancestors: MarkupElement[] }
function markupElements(html: string): MarkupElement[] {
  const all: MarkupElement[] = [];
  const open: MarkupElement[] = [];
  const attribute = (source: string, name: string) => (source.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? '').replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&');
  for (const [, close, tag, attributes] of html.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>/g)) {
    if (close) {
      assert.equal(open.pop()?.tag, tag, '여닫는 태그가 맞는다');
      continue;
    }
    const element = { tag, label: attribute(attributes, 'aria-label'), classes: attribute(attributes, 'class').split(/\s+/).filter(Boolean), ancestors: [...open] };
    all.push(element);
    if (!attributes.endsWith('/')) open.push(element);
  }
  assert.equal(open.length, 0);
  return all;
}
const viewSwitch = (html: string) => {
  const group = html.match(/<div role="group" aria-label="과목 리스트 보기"[^>]*>(.*?)<\/div>/)?.[1] ?? '';
  return [...group.matchAll(/aria-pressed="(true|false)".*?title="([^"]+)"/g)].map((m) => [m[2], m[1]]);
};

test('학과가 있으면 교육과정 보기로 시작한다: 검색 · 필터가 있고 학과 필터는 복수전공 · 부전공일 때만 있다', () => {
  const single = renderCatalog({ departmentId: primary, departmentName: '예시학과' }).html;
  assert.deepEqual(viewSwitch(single), [['교육과정', 'true'], ['기본 블록', 'false']]);
  assert.match(single, /aria-label="과목 검색"/);
  assert.match(single, /aria-label="학년"/);
  assert.doesNotMatch(single, /aria-label="학과"/);
  assert.ok(single.indexOf('과목 리스트 보기') < single.indexOf('과목 검색'), '전환은 검색 상자 위');
  for (const majorType of ['double', 'minor']) {
    const multi = renderCatalog({ departmentId: primary, secondaryDepartmentId: secondary, majorType }).html;
    assert.match(multi, /aria-label="학과"/);
    const label = majorType === 'double' ? '복수전공' : '부전공';
    assert.deepEqual([...multi.matchAll(/<option value="(?:primary|secondary|common)"[^>]*>([^<]*)<\/option>/g)].map((m) => m[1]), ['주전공', label]);
  }
});

test('학과가 없으면 기본 블록 보기로 시작한다: 7줄 × 세 학점, 검색 · 필터 · 과목 수 · 설명 문단 없음, 과목을 조회하지 않는다', () => {
  const { html, courseQueries } = renderCatalog({});
  assert.deepEqual(viewSwitch(html), [['교육과정', 'false'], ['기본 블록', 'true']]);
  const buttons = [...html.matchAll(/<button[^>]*aria-label="([^"]+ [123]학점 추가)"[^>]*>/g)];
  assert.deepEqual(
    buttons.map((m) => m[1]),
    ['전공핵심', '전공필수', '전공선택', '교양필수', '교양선택', '자유선택', '교직'].flatMap((name) => [1, 2, 3].map((credits) => `${name} ${credits}학점 추가`))
  );
  assert.ok(buttons.every((m) => !/ disabled=""/.test(m[0])));
  for (const gone of [/aria-label="과목 검색"/, /aria-label="(?:학과|학년|학기|이수구분)"/, /aria-live="polite"/, /커리큘럼/, /<p[ >]/]) assert.doesNotMatch(html, gone);
  assert.match(html, /커스텀 과목 만들기/);
  assert.deepEqual(courseQueryEnabled(courseQueries), [false], '학과가 없으면 조회 하나가 꺼져 있다');
  for (const profile of [{ departmentId: primary }, { departmentId: primary, secondaryDepartmentId: secondary, majorType: 'double' }]) {
    assert.deepEqual(courseQueryEnabled(renderCatalog(profile).courseQueries), [true], '학과가 있으면 켜져 있다');
  }

  // 학기를 고르지 않으면 블록 버튼은 비활성이고 제목 아래 문구가 바뀐다
  const unfocused = renderCatalog({}, null).html;
  assert.match(unfocused, /학기를 먼저 고르면 학점을 눌러 바로 추가돼요/);
  assert.equal([...unfocused.matchAll(/<button[^>]* disabled=""[^>]*aria-label="[^"]+학점 추가"/g)].length + [...unfocused.matchAll(/<button[^>]*aria-label="[^"]+학점 추가"[^>]* disabled=""/g)].length, 21);
  assert.match(renderCatalog({ departmentId: primary }, null).html, /학기를 먼저 고르면 \+ 로 바로 추가돼요/);
});

test('과목 리스트 소스에 공통 필터와 예전 설명 문단이 남아 있지 않다', () => {
  const source = readFileSync(path.resolve(__dirname, '../src/components/features/CourseCatalog.tsx'), 'utf8');
  for (const gone of ["'공통'", "'common'", '구분과 학점을 고르면', '학기를 먼저 고른 뒤', '졸업요건에 자동 반영', 'PLH-']) assert.equal(source.includes(gone), false, gone);
});

test('위쪽 스크롤 여백은 묶음 머리(h3)를 그릴 때만 준다: 가리는 것이 없는 보기에서 목록이 움직이지 않게', () => {
  const source = readFileSync(path.resolve(__dirname, '../src/components/features/CourseCatalog.tsx'), 'utf8');
  // 스크롤 컨테이너: 조건이 붙은 하나뿐이고, 조건이 보는 h3 는 위에 붙는 묶음 머리뿐이다
  assert.deepEqual(source.match(/[^\s'"]*scroll-p[ty]?-\[[^\]]+\]/g), ['has-[h3]:scroll-pt-[44px]']);
  assert.deepEqual(source.match(/<h3 className="sticky top-0|<h3\b/g), ['<h3 className="sticky top-0']);
  // 낮은 시트: 묶음 보기의 줄에만
  assert.equal(source.match(/\bSHORT_SHEET_GROUP_ROWS\b/g)?.length, 2);
  assert.match(source, /SHORT_SHEET_GROUP_ROWS\)\}>\s*\{courseGroups\.map\(/);

  // 그린 마크업: 여백을 갖는 것이 스크롤하는 목록 자신과 묶음 안의 추가 버튼인가
  const courses = [['EX1001', 1, 'spring'], ['EX1002', 1, 'spring'], ['EX2101', 2, 'fall']].map(([code, recommendedYear, recommendedSemester]) => ({
    _id: code, code, name: `예시 ${code}`, credits: 3, category: 'major_elective', recommendedYear, recommendedSemester, prerequisites: [], semesters: [recommendedSemester],
  }));
  const views = {
    grouped: { html: renderCourseList(courses), heads: 2, adds: 3, margin: ['max-md:[@media(max-height:600px)]:[&_button]:scroll-mt-[52px]'] },
    flat: { html: renderCourseList(courses, '예시'), heads: 0, adds: 3, margin: [] },
    blocks: { html: renderCatalog({}).html, heads: 0, adds: 21, margin: [] },
  };
  for (const [view, { html, heads, adds, margin }] of Object.entries(views)) {
    const elements = markupElements(html);
    const lists = elements.filter((element) => element.classes.includes('overflow-y-auto'));
    assert.equal(lists.length, 1, `${view}: 스크롤하는 목록은 하나`);
    const withTopRoom = elements.filter((element) => element.classes.some((name) => /(?:^|:)scroll-p[ty]?-/.test(name)));
    assert.deepEqual(withTopRoom, lists, `${view}: 위쪽 여백은 스크롤하는 목록 자신에게만`);
    assert.ok(lists[0].classes.includes('has-[h3]:scroll-pt-[44px]'), view);

    const headings = elements.filter((element) => element.tag === 'h3');
    assert.equal(headings.length, heads, `${view}: 묶음 머리 수`);
    assert.ok(headings.every((heading) => heading.ancestors.includes(lists[0]) && heading.classes.includes('sticky')), view);

    const buttons = elements.filter((element) => element.tag === 'button' && /추가$/.test(element.label));
    assert.equal(buttons.length, adds, `${view}: 추가 버튼 수`);
    for (const button of buttons) {
      const own = button.classes.filter((name) => /(?:^|:)-?scroll-m/.test(name));
      const inherited = button.ancestors.flatMap((element) => element.classes.filter((name) => /\[&.*\]:-?scroll-m/.test(name)));
      assert.deepEqual([...own, ...inherited], margin, `${view}: ${button.label}`);
    }
  }
});

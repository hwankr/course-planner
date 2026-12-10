import assert from 'node:assert/strict';
import test, { before, beforeEach } from 'node:test';
import { createElement, type FunctionComponent, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DndContext } from '@dnd-kit/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Grade } from '../src/lib/grades';
import type { CurrentSemester } from '../src/types';
import type * as CardModule from '../src/components/features/CourseCard';
import type * as MenuModule from '../src/components/features/CourseStatusMenu';
import type * as ColumnModule from '../src/components/features/SemesterColumn';
import type * as MobileModule from '../src/app/(dashboard)/planner/_components/MobileSemesterView';
import type * as SummaryModule from '../src/components/features/RequirementsSummary';
import type * as GradesModule from '../src/lib/grades';
import type { usePlanStore as PlanStore } from '../src/stores/planStore';
import type { useGuestStore as GuestStore } from '../src/stores/guestStore';
import type { useGuestProfileStore as GuestProfileStore } from '../src/stores/guestProfileStore';
import type { useGuestGraduationStore as GuestGraduationStore } from '../src/stores/guestGraduationStore';

// 성적 고르기와 평점 표시 (수강 계획 화면): 상태 칩의 성적 · 메뉴 고르기 규칙 · 키 이동, 과목 이름 · 말풍선,
// 학기 머리 평점(로드맵 · 목록 · 모바일), 졸업 요약의 평점 타일, 내보내기 캡처에서 빠지는지.
// 비회원 스토어(persist)는 만들 때 저장소를 잡으므로 저장소를 먼저 흉내 내고 모듈을 불러온다.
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
let GRADE_GRID: typeof MenuModule.GRADE_GRID;
let statusMenuChoice: typeof MenuModule.statusMenuChoice;
let statusMenuMove: typeof MenuModule.statusMenuMove;
let SemesterColumn: typeof ColumnModule.SemesterColumn;
let MobileSemesterView: typeof MobileModule.MobileSemesterView;
let Summary: typeof SummaryModule;
let semesterGpaText: typeof GradesModule.semesterGpaText;
let usePlanStore: typeof PlanStore;
let useGuestStore: typeof GuestStore;
let useGuestProfileStore: typeof GuestProfileStore;
let useGuestGraduationStore: typeof GuestGraduationStore;
let SessionProvider: FunctionComponent<{ session: null; children?: ReactNode }>;

before(async () => {
  ({ CourseCard, courseCardText } = await import('../src/components/features/CourseCard'));
  ({ GRADE_GRID, statusMenuChoice, statusMenuMove } = await import('../src/components/features/CourseStatusMenu'));
  ({ SemesterColumn } = await import('../src/components/features/SemesterColumn'));
  ({ MobileSemesterView } = await import('../src/app/(dashboard)/planner/_components/MobileSemesterView'));
  Summary = await import('../src/components/features/RequirementsSummary');
  ({ semesterGpaText } = await import('../src/lib/grades'));
  ({ usePlanStore } = await import('../src/stores/planStore'));
  ({ useGuestStore } = await import('../src/stores/guestStore'));
  ({ useGuestProfileStore } = await import('../src/stores/guestProfileStore'));
  ({ useGuestGraduationStore } = await import('../src/stores/guestGraduationStore'));
  ({ SessionProvider } = (await import('next-auth/react')) as unknown as { SessionProvider: typeof SessionProvider });
});

// zustand v5 는 서버 그리기(useSyncExternalStore 의 서버 스냅숏)에서 스토어의 처음 상태(getInitialState)를 읽는다.
// 그래서 setState 대신 처음 상태 객체에 값을 넣어 그리고, 테스트마다 원래 값으로 되돌린다
type ServerStore = { getInitialState: () => object };
const originals = new Map<ServerStore, Record<string, unknown>>();
function serverState(store: ServerStore, patch: object) {
  const initial = store.getInitialState() as Record<string, unknown>;
  if (!originals.has(store)) originals.set(store, { ...initial });
  Object.assign(initial, patch);
}
beforeEach(() => {
  for (const [store, saved] of originals) {
    const initial = store.getInitialState() as Record<string, unknown>;
    for (const key of Object.keys(initial)) if (!(key in saved)) delete initial[key];
    Object.assign(initial, saved);
  }
});

type Status = 'planned' | 'enrolled' | 'completed' | 'failed';
type Category = 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective';
const course = (id: string, status: Status, grade?: Grade, extra: { credits?: number; category?: Category; name?: string } = {}) => ({
  id,
  code: id.toUpperCase(),
  name: extra.name ?? '통계학(1)',
  credits: extra.credits ?? 3,
  category: extra.category ?? ('major_required' as Category),
  status,
  ...(grade ? { grade } : {}),
});

const card = (status: Status, grade: Grade | undefined, props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    createElement(CourseCard, {
      course: course('c1', status, grade),
      onStatusChange: () => {},
      onRemove: () => {},
      statusEditable: true,
      ...props,
    })
  );
const chip = (html: string) => html.match(/<button[^>]*aria-haspopup="menu"[\s\S]*?<\/button>/)?.[0] ?? null;

// ── 메뉴: 고르기 규칙 · 키 이동 ───────────────────────────────────────────

test('GRADE_GRID: 성적 그리드는 A+ A0 B+ / B0 C+ C0 / D+ D0 F / P NP 없음(null)', () => {
  assert.deepEqual(GRADE_GRID, [
    ['A+', 'A0', 'B+'],
    ['B0', 'C+', 'C0'],
    ['D+', 'D0', 'F'],
    ['P', 'NP', null],
  ]);
});

test('statusMenuChoice: 통과 성적 → 이수, F · NP → 미이수, 없음 → 상태 그대로 성적만 지움', () => {
  const none = { status: 'completed' as const, grade: null };
  for (const grade of ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'P'] as const) {
    assert.deepEqual(statusMenuChoice(none, { kind: 'grade', grade }), { status: 'completed', grade });
    assert.deepEqual(statusMenuChoice({ status: 'failed', grade: 'F' }, { kind: 'grade', grade }), { status: 'completed', grade });
  }
  for (const grade of ['F', 'NP'] as const) {
    assert.deepEqual(statusMenuChoice(none, { kind: 'grade', grade }), { status: 'failed', grade });
  }
  assert.deepEqual(statusMenuChoice({ status: 'completed', grade: 'A0' }, { kind: 'grade', grade: null }), { status: 'completed', grade: null });
  assert.deepEqual(statusMenuChoice({ status: 'failed', grade: 'NP' }, { kind: 'grade', grade: null }), { status: 'failed', grade: null });
});

test('statusMenuChoice: 이수 행은 통과 성적만 남기고, 미이수 행은 F · NP 만 남긴다', () => {
  const completed = { kind: 'status', status: 'completed' } as const;
  const failed = { kind: 'status', status: 'failed' } as const;
  assert.deepEqual(statusMenuChoice({ status: 'completed', grade: 'B+' }, completed), { status: 'completed', grade: 'B+' });
  assert.deepEqual(statusMenuChoice({ status: 'completed', grade: 'P' }, completed), { status: 'completed', grade: 'P' });
  assert.deepEqual(statusMenuChoice({ status: 'failed', grade: 'F' }, completed), { status: 'completed', grade: null });
  assert.deepEqual(statusMenuChoice({ status: 'failed', grade: 'NP' }, completed), { status: 'completed', grade: null });
  assert.deepEqual(statusMenuChoice({ status: 'failed', grade: 'F' }, failed), { status: 'failed', grade: 'F' });
  assert.deepEqual(statusMenuChoice({ status: 'failed', grade: 'NP' }, failed), { status: 'failed', grade: 'NP' });
  assert.deepEqual(statusMenuChoice({ status: 'completed', grade: 'A+' }, failed), { status: 'failed', grade: null });
  assert.deepEqual(statusMenuChoice({ status: 'completed', grade: null }, failed), { status: 'failed', grade: null });
});

test('statusMenuMove: 행 [이수] [미이수] [A+ A0 B+] [B0 C+ C0] [D+ D0 F] [P NP 없음] — 위아래는 같은 열 · 끝에서 돌고, 좌우는 행 안에서 멈춘다', () => {
  // 번호: 0 이수, 1 미이수, 2 A+ 3 A0 4 B+, 5 B0 6 C+ 7 C0, 8 D+ 9 D0 10 F, 11 P 12 NP 13 없음
  const down = (i: number) => statusMenuMove(i, 'ArrowDown');
  const up = (i: number) => statusMenuMove(i, 'ArrowUp');
  assert.equal(down(0), 1);
  assert.equal(down(1), 2); // 한 칸짜리 행에서 들어오면 첫 칸
  assert.equal(down(3), 6); // A0 → C+ (같은 열)
  assert.equal(down(10), 13); // F → 없음
  assert.equal(down(13), 0); // 끝 행에서 첫 행으로
  assert.equal(up(0), 11); // 첫 행에서 끝 행 첫 칸으로
  assert.equal(up(4), 1); // B+ → 미이수 (한 칸짜리 행으로 나가면 그 칸)
  assert.equal(up(13), 10);
  assert.equal(statusMenuMove(3, 'ArrowRight'), 4);
  assert.equal(statusMenuMove(4, 'ArrowRight'), null); // 행 끝에서 멈춘다
  assert.equal(statusMenuMove(2, 'ArrowLeft'), null);
  assert.equal(statusMenuMove(12, 'ArrowLeft'), 11);
  assert.equal(statusMenuMove(0, 'ArrowRight'), null);
  assert.equal(statusMenuMove(7, 'Home'), 0);
  assert.equal(statusMenuMove(1, 'End'), 13);
  // 가리킨 항목이 없으면 아래는 첫 항목, 위는 마지막 항목
  assert.equal(statusMenuMove(-1, 'ArrowDown'), 0);
  assert.equal(statusMenuMove(-1, 'ArrowUp'), 13);
  assert.equal(statusMenuMove(5, 'Enter'), null);
});

// ── 상태 칩 · 과목 이름 ───────────────────────────────────────────────────

// HEAD(748d648)에서 그린 성적 없는 칩 — 성적이 없으면(또는 상태와 맞지 않는 성적이면) 한 글자도 바뀌지 않는다
const CHEVRON_BLOCK =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down shrink-0 opacity-70 ml-px h-2 w-2" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
const CHEVRON_ROW =
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-chevron-down shrink-0 opacity-70 ml-px h-[9px] w-[9px]" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
const CHECK = (size: string) =>
  `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" class="shrink-0 ${size}"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
const CROSS = (size: string) =>
  `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" class="shrink-0 ${size}"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path></svg>`;
const ROW_FOCUS =
  'group-focus-visible/status:outline-2 group-focus-visible/status:outline-offset-2 group-focus-visible/status:outline-solid group-focus-visible/status:outline-accent';
const HEAD_CHIPS = {
  'block/completed': `<button type="button" aria-haspopup="menu" aria-expanded="false" aria-label="통계학(1) 상태, 이수" class="group/status cursor-pointer inline-flex shrink-0 items-center rounded-full border font-bold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-[160ms] ease-out h-[18px] gap-[3px] text-[11px] border-transparent text-ink-2 pr-[3px] pl-1 bg-transparent hover:border-line-strong hover:bg-surface hover:text-ink relative z-[1] -my-0.5">${CHECK('h-2.5 w-2.5')}${CHEVRON_BLOCK}</button>`,
  'block/failed': `<button type="button" aria-haspopup="menu" aria-expanded="false" aria-label="통계학(1) 상태, 미이수" class="group/status cursor-pointer inline-flex shrink-0 items-center rounded-full border font-bold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-[160ms] ease-out h-[18px] gap-[3px] text-[11px] border-transparent bg-negative-tint text-negative-strong pr-[3px] pl-1 @min-[131px]/meta:pr-1.5 @min-[131px]/meta:pl-[5px] hover:brightness-[.95] relative z-[1] -my-0.5">${CROSS('h-2.5 w-2.5')}<span class="hidden @min-[131px]/meta:inline">미이수</span>${CHEVRON_BLOCK}</button>`,
  'row/completed': `<button type="button" aria-haspopup="menu" aria-expanded="false" aria-label="통계학(1) 상태, 이수" class="group/status cursor-pointer inline-flex h-11 min-w-11 shrink-0 items-center justify-center focus-visible:outline-none"><span class="inline-flex shrink-0 items-center rounded-full border font-bold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-[160ms] ease-out h-[30px] gap-[5px] text-[13px] border-transparent text-ink-2 px-2 bg-transparent group-hover/status:border-line-strong group-hover/status:bg-surface group-hover/status:text-ink ${ROW_FOCUS}">${CHECK('h-[13px] w-[13px]')}이수${CHEVRON_ROW}</span></button>`,
  'row/failed': `<button type="button" aria-haspopup="menu" aria-expanded="false" aria-label="통계학(1) 상태, 미이수" class="group/status cursor-pointer inline-flex h-11 min-w-11 shrink-0 items-center justify-center focus-visible:outline-none"><span class="inline-flex shrink-0 items-center rounded-full border font-bold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-[160ms] ease-out h-[30px] gap-[5px] text-[13px] border-transparent bg-negative-tint text-negative-strong pr-2.5 pl-[9px] group-hover/status:brightness-[.95] ${ROW_FOCUS}">${CROSS('h-[13px] w-[13px]')}미이수${CHEVRON_ROW}</span></button>`,
};

test('CourseCard: 성적이 없으면 칩 마크업이 전과 같다 (상태와 맞지 않는 저장 성적도 성적 없음)', () => {
  for (const variant of ['block', 'row'] as const) {
    assert.equal(chip(card('completed', undefined, { variant })), HEAD_CHIPS[`${variant}/completed`]);
    assert.equal(chip(card('failed', undefined, { variant })), HEAD_CHIPS[`${variant}/failed`]);
    // 이수 + F, 미이수 + A+ 는 상태와 맞지 않아 보이지 않는다(effectiveGrade)
    assert.equal(chip(card('completed', 'F', { variant })), HEAD_CHIPS[`${variant}/completed`]);
    assert.equal(chip(card('failed', 'A+', { variant })), HEAD_CHIPS[`${variant}/failed`]);
    assert.equal(card('completed', 'NP', { variant }), card('completed', undefined, { variant }));
  }
});

test('CourseCard: 성적이 있으면 칩 글자가 성적(글리프 대신), 이름 끝에 성적 — 이수는 흰 면 · 테두리, 미이수는 미이수 채움 · 미이수 글자 없음', () => {
  for (const variant of ['block', 'row'] as const) {
    const aplus = chip(card('completed', 'A+', { variant }))!;
    assert.match(aplus, /aria-label="통계학\(1\) 상태, 이수, 성적 A\+"/);
    assert.match(aplus, />A\+<svg[^>]*lucide-chevron-down/);
    assert.doesNotMatch(aplus, /M3\.5 8\.5l3 3 6-7/); // ✓ 글리프 없음
    // 성적이 있는 이수 칩은 늘 흰 면 + 테두리 + Ink 글자 (성적 없는 칩의 흐린 글자가 아니다)
    assert.match(aplus, /border-line-strong bg-surface text-ink /);
    assert.doesNotMatch(aplus, /text-ink-2|border-transparent|bg-transparent/);
    assert.doesNotMatch(aplus, /negative/);
    for (const grade of ['F', 'NP'] as const) {
      const failed = chip(card('failed', grade, { variant }))!;
      assert.match(failed, new RegExp(`aria-label="통계학\\(1\\) 상태, 미이수, 성적 ${grade}"`));
      assert.match(failed, /bg-negative-tint text-negative-strong/);
      assert.match(failed, new RegExp(`>${grade}<svg[^>]*lucide-chevron-down`));
      assert.doesNotMatch(failed, />미이수</);
      assert.doesNotMatch(failed, /M4 4l8 8M12 4l-8 8/); // ✕ 글리프 없음
    }
    // 성적마다 다른 색을 쓰지 않는다: 통과 성적은 모두 같은 클래스
    const classOf = (grade: Grade) => chip(card('completed', grade, { variant }))!.match(/class="([^"]*)"/g)!.join();
    for (const grade of ['A0', 'B+', 'C0', 'D0', 'P'] as const) assert.equal(classOf(grade), classOf('A+'));
  }
  // 블록 칩은 여백 · 간격을 줄여 글리프 칩(31px)보다 넓어지지 않는다 · 행은 44px 버튼 안 30px 알약 그대로
  assert.match(chip(card('completed', 'C0', { variant: 'block' }))!, /h-\[18px\] gap-\[1\.5px\] text-\[11px\][^"]*pr-\[1\.5px\] pl-\[3px\]/);
  const row = chip(card('completed', 'C0', { variant: 'row' }))!;
  assert.match(row, /inline-flex h-11 min-w-11/);
  assert.match(row, /h-\[30px\] gap-\[5px\] text-\[13px\]/);
});

test('CourseCard: 블록 이름 · 말풍선 둘째 줄 끝에 성적 A+ (성적이 있을 때만)', () => {
  assert.match(card('completed', 'A+'), /role="group" aria-label="통계학\(1\), 전공핵심, 3학점, 이수, 성적 A\+"/);
  assert.match(card('completed', undefined), /role="group" aria-label="통계학\(1\), 전공핵심, 3학점, 이수"/);
  const withGrade = courseCardText(course('c1', 'failed', 'F'), { departmentLabel: '복수전공' });
  assert.equal(withGrade.grade, 'F');
  assert.equal(withGrade.groupLabel, '통계학(1), 전공핵심, 3학점, 미이수, 성적 F');
  assert.equal(withGrade.tooltipDetail, '전공핵심 · C1 · 복수전공 · 3학점 · 미이수 · 성적 F');
  const without = courseCardText(course('c1', 'completed'));
  assert.equal(without.grade, null);
  assert.equal(without.groupLabel, '통계학(1), 전공핵심, 3학점, 이수');
  assert.equal(without.tooltipDetail, '전공핵심 · C1 · 3학점 · 이수');
  // 지금 · 앞 학기로 옮겨진 과목의 저장 성적은 보이지 않는다
  assert.equal(courseCardText(course('c1', 'planned', 'B0')).groupLabel, '통계학(1), 전공핵심, 3학점, 예정');
});

test('CourseCard: 내보내기 · 떠 있는 그림 · 앞 학기 · 정하지 않은 계획은 글리프만 — 내보내기에는 성적 글자도 이름도 없다', () => {
  const exported = card('completed', 'A+', { exporting: true });
  assert.doesNotMatch(exported, /aria-haspopup="menu"/);
  assert.doesNotMatch(exported, /A\+|성적/);
  assert.equal(courseCardText(course('c1', 'completed', 'A+'), { exporting: true }).tooltipDetail, '전공핵심 · C1 · 3학점 · 이수');
  for (const html of [
    card('completed', 'A+', { floating: true }),
    // 정하지 않은 계획의 수강중 과목(칩 없음) — 수강 중인 학기를 정한 계획의 수강중 과목은 칩이 붙는다(아래 수강중 칩 테스트)
    card('enrolled', 'A+', { statusEditable: false }),
    card('failed', 'F', { statusEditable: false }),
  ]) {
    assert.doesNotMatch(html, /aria-haspopup="menu"/);
    assert.doesNotMatch(html, />(A\+|F)</);
    assert.match(html, /<svg/);
  }
});

// ── 학기 머리 평점 ────────────────────────────────────────────────────────

const graded = [
  course('a', 'completed', 'A+', { credits: 3 }),
  course('b', 'completed', 'B0', { credits: 3 }),
  course('c', 'failed', 'F', { credits: 2 }),
  course('d', 'completed', undefined, { credits: 3 }),
];
const column = (variant: 'roadmap' | 'list', courses: ReturnType<typeof course>[], position: 'past' | null = 'past') =>
  renderToStaticMarkup(
    createElement(
      DndContext,
      null,
      createElement(SemesterColumn, {
        variant,
        semester: { year: 1, term: 'spring', courses },
        onRemoveCourse: () => {},
        onStatusChange: () => {},
        position,
      })
    )
  );

test('semesterGpaText: 성적을 넣은 과목이 있을 때만 평점 x.xx', () => {
  // (3×4.5 + 3×3.0 + 2×0) / 8 = 2.8125 — 성적 없는 과목(d)은 빠진다
  assert.deepEqual(semesterGpaText(graded), { label: '평점', value: '2.81', text: '평점 2.81' });
  assert.equal(semesterGpaText([course('a', 'completed'), course('b', 'completed', 'P')]), null);
  assert.equal(semesterGpaText([]), null);
});

/**
 * 평점이 있는 학기 머리의 학점 줄을 나눈다: 줄 상자 · 앞(학점 · 평점) · 뒤(과목 수 · 상태 글자 · 미이수).
 * 앞 · 뒤는 글자와 한 겹의 span(앞: 숨길 수 있는 '평점' 낱말, 뒤: 통째로 숨는 다음 조각)만 담는다. 뒤가 없으면 tail 은 null.
 */
function gpaLine(html: string) {
  const inner = '((?:[^<]|<span class="[^"]*">[^<]*</span>)*)';
  const m = html.match(new RegExp(`<span class="(flex h-4 flex-wrap[^"]*)"><span class="([^"]*)">${inner}</span>(?:<span class="([^"]*)">${inner}</span>)?</span>`));
  assert.ok(m, '평점 줄이 있다');
  const [, line, frontClass, front, tailClass, tail] = m;
  return {
    line: line.split(' '),
    frontClass: frontClass.split(' '),
    front,
    frontText: front.replace(/<[^>]+>/g, ''),
    tailClass: tailClass?.split(' ') ?? null,
    tail: tail ?? null,
    tailText: tail?.replace(/<[^>]+>/g, '') ?? null,
  };
}
/** 앞(학점 · 평점)은 한 줄 높이로 자르는 줄 상자 안에서 줄지 않고(줄바꿈 · 말줄임 없음), 뒤만 말줄임 */
function assertSplitLine(line: ReturnType<typeof gpaLine>, tailMin: string | null) {
  for (const c of ['flex', 'h-4', 'flex-wrap', 'overflow-hidden', 'leading-4']) assert.ok(line.line.includes(c), `줄 상자: ${c}`);
  assert.deepEqual(line.frontClass, ['shrink-0', 'whitespace-nowrap']);
  for (const c of ['truncate', 'text-ellipsis', 'min-w-0', 'flex-1']) assert.ok(!line.frontClass.includes(c), `앞에는 ${c} 없음`);
  if (tailMin === null) {
    assert.equal(line.tail, null);
    return;
  }
  assert.ok(line.tail?.startsWith(' · '), '뒤는 구분점으로 시작');
  for (const c of ['flex-1', 'overflow-hidden', 'text-ellipsis', 'whitespace-pre', tailMin]) assert.ok(line.tailClass?.includes(c), `뒤: ${c}`);
  // 첫 조각은 글자로(… 까지 줄어든다), 다음 조각은 하나씩 inline-block(통째로 보이거나 숨는다 — 구분점 바로 뒤에 … 이 오지 않는다)
  const [first, ...rest] = line.tail!.split('<span class="inline-block">');
  assert.doesNotMatch(first, /<|·.*·/, '첫 조각은 구분점 하나 + 글자');
  for (const part of rest) assert.match(part, /^ · [^<·]+<\/span>$/);
}

test('SemesterColumn: 로드맵 머리는 학점 · 평점 · 미이수 순서 — 앞(학점 · 평점)과 뒤(미이수)는 다른 요소, 좁으면 평점 글자만 숨긴다 · 읽는 이름엔 늘 평점', () => {
  // (3×4.5 + 3×3.0 + 2×0) / 8 = 2.8125 → 2.81
  const past = column('roadmap', graded);
  const line = gpaLine(past);
  assertSplitLine(line, 'min-w-[30px]');
  assert.equal(line.front, '9학점 · <span class="@max-[105px]/head:hidden">평점 </span>2.81');
  assert.equal(line.tail, ' · 미이수 1과목');
  assert.ok(line.line.includes('font-medium'));
  // 읽는 이름 · title: 학점 · 평점 · 과목 수 · 미이수
  assert.match(past, /aria-label="1학년 1학기, 이수, 9학점 · 평점 2\.81 · 4과목, 미이수 1과목" title="1학년 1학기, 이수, 9학점 · 평점 2\.81 · 4과목, 미이수 1과목"/);
  // 정하지 않은 계획(⋯ 은 옆자리, 111 보다 좁으면 GPA_STACK 이 이름 줄 오른쪽 위로 띄운다): 숨기는 폭이 다르고, 좁은 머리에서는 뒤를 숨긴다
  const undecided = gpaLine(column('roadmap', graded, null));
  assertSplitLine(undecided, 'min-w-[30px]');
  assert.equal(undecided.front, '9학점 · <span class="@max-[135px]/head:hidden">평점 </span>2.81');
  assert.ok(undecided.tailClass?.includes('@max-[111px]/head:hidden'));
  assert.ok(!line.tailClass?.includes('@max-[111px]/head:hidden'), '정해진 계획의 뒤는 폭으로만 숨는다');
  // 미이수 없이: 뒤가 없다
  const noFail = gpaLine(column('roadmap', graded.slice(0, 2)));
  assertSplitLine(noFail, null);
  assert.equal(noFail.frontText, '6학점 · 평점 3.75');
});

test('SemesterColumn: 로드맵 ⋯ — 평점이 있는 정하지 않은 계획 머리만 좁으면 이름 줄 위로 띄운다', () => {
  const menuDiv = (courses: ReturnType<typeof course>[], position: 'past' | null) =>
    renderToStaticMarkup(
      createElement(
        DndContext,
        null,
        createElement(SemesterColumn, {
          variant: 'roadmap',
          semester: { year: 1, term: 'spring', courses },
          onRemoveCourse: () => {},
          onClear: () => {},
          onStatusChange: () => {},
          position,
        })
      )
    ).match(/<\/button><div class="([^"]*)"><div data-export-ignore/)?.[1];
  const plain = graded.map(({ id, status, credits }) => course(id, status, undefined, { credits }));
  assert.equal(menuDiv(graded, null), 'pt-1 @max-[111px]/head:absolute @max-[111px]/head:-top-[3px] @max-[111px]/head:right-0 @max-[111px]/head:pt-0');
  // 성적이 없으면 · 정해진 계획이면 전과 같다
  assert.equal(menuDiv(plain, null), 'pt-1');
  assert.equal(menuDiv(graded, 'past'), 'pt-1 @max-[135px]/head:absolute @max-[135px]/head:top-0 @max-[135px]/head:right-0');
  assert.equal(menuDiv(plain, 'past'), 'pt-1 @max-[135px]/head:absolute @max-[135px]/head:top-0 @max-[135px]/head:right-0');
});

test('SemesterColumn: 목록 머리는 학점 · 평점 · 과목 수 · 상태 글자 · 미이수, 앞(학점 · 평점)과 뒤는 다른 요소', () => {
  const html = column('list', graded, null);
  const line = gpaLine(html);
  assertSplitLine(line, 'min-w-[27px]');
  assert.equal(line.front, '9학점 · 평점 2.81');
  assert.equal(line.tail, ' · 4과목<span class="inline-block"> · 미이수 1과목</span>');
  assert.match(html, /aria-label="1학년 1학기, 9학점 · 평점 2\.81 · 4과목, 미이수 1과목"/);
  // 상태 글자도 뒤에 (정하지 않은 계획, 미이수 없음)
  assert.equal(gpaLine(column('list', graded.slice(0, 2), null)).tailText, ' · 2과목 · 이수');
  // 정해진 계획: 표시가 상태를 말한다 — 뒤는 과목 수 · 미이수
  assert.equal(gpaLine(column('list', graded)).tailText, ' · 4과목 · 미이수 1과목');
});

test('SemesterColumn: 성적이 없는 학기 머리는 줄 · 읽는 이름이 전과 같다 (한 요소, 끝에서 … 으로 줄어든다)', () => {
  const plain = graded.map(({ id, status, credits }) => course(id, status, undefined, { credits }));
  const list = column('list', plain, null);
  assert.match(list, /<span class="truncate text-\[12px\] leading-4 text-ink-2">9학점 · 4과목 · 미이수 1과목<\/span><\/button>/);
  assert.match(list, /aria-label="1학년 1학기, 9학점 · 4과목, 미이수 1과목"/);
  const roadmap = column('roadmap', plain);
  assert.match(roadmap, /<span class="truncate text-\[12px\] leading-4 font-medium text-ink-2">9학점 · 미이수 1과목<\/span><\/button>/);
  assert.match(roadmap, /aria-label="1학년 1학기, 이수, 9학점 · 4과목, 미이수 1과목"/);
  for (const html of [list, roadmap, column('roadmap', plain, null), column('list', plain)]) {
    assert.doesNotMatch(html, /평점/);
    assert.doesNotMatch(html, /flex h-4 flex-wrap|whitespace-pre|@max-\[111px\]/);
  }
});

test('SemesterColumn: 내보내기 캡처 중에는 학기 머리에 평점이 없다', () => {
  serverState(usePlanStore, { isExporting: true });
  for (const variant of ['roadmap', 'list'] as const) {
    const html = column(variant, graded);
    assert.doesNotMatch(html, /평점/);
    assert.doesNotMatch(html, /성적/);
  }
});

test('MobileSemesterView: 선택한 학기 줄은 학점 · 평점 · 과목 수 · 상태 글자 · 미이수, 앞(학점 · 평점)과 뒤는 다른 요소', () => {
  const view = (currentSemester: CurrentSemester | null, courses = graded) =>
    renderToStaticMarkup(
      createElement(
        DndContext,
        null,
        createElement(MobileSemesterView, {
          semesters: [{ year: 1, term: 'spring', courses }],
          view: { year: 1, term: 'spring' },
          onViewChange: () => {},
          onOpenCatalog: () => {},
          catalogTriggerRef: null,
          onAddSlot: () => {},
          onRemoveCourse: () => {},
          onDeleteSemester: () => {},
          onClearSemester: () => {},
          onStatusChange: () => {},
          currentSemester,
        })
      )
    );
  const column = (html: string) => html.match(/<div class="(flex min-w-0 flex-col gap-px[^"]*)"><h2 id="m-sem-title"/)?.[1];
  // 정하지 않은 계획
  const undecided = view(null);
  const line = gpaLine(undecided);
  assertSplitLine(line, 'min-w-[27px]');
  // 좁은 줄(320 화면)에서는 '평점' 낱말을 화면에서만 숨긴다 (읽는 글자에는 남는다)
  assert.equal(line.front, '9학점 · <span class="@max-[92px]/meta:sr-only">평점 </span>2.81');
  assert.equal(line.tail, ' · 4과목<span class="inline-block"> · 미이수 1과목</span>');
  assert.ok(line.line.includes('@container/meta'));
  // 평점 줄은 폭 질의 상자라 칸이 남는 폭을 모두 차지한다
  assert.equal(column(undecided), 'flex min-w-0 flex-col gap-px flex-1');
  // 정해진 계획: 표시 옆에서 남는 폭을 차지한다
  const decided = gpaLine(view({ kind: 'semester', year: 2, term: 'spring' }));
  assertSplitLine(decided, 'min-w-[27px]');
  assert.equal(decided.frontText, '9학점 · 평점 2.81');
  assert.equal(decided.tailText, ' · 4과목 · 미이수 1과목');
  assert.ok(decided.line.includes('min-w-0') && decided.line.includes('flex-1'));
  assert.equal(gpaLine(view(null, graded.slice(0, 2))).tailText, ' · 2과목 · 이수');
  // 성적이 없으면 전과 같다 (한 요소, 칸은 글자 폭만큼)
  const plain = view(null, [course('x', 'completed')]);
  assert.match(plain, /<h2 id="m-sem-title"[^>]*>1학년 1학기<\/h2><span class="truncate text-\[12px\] leading-4 text-ink-2">3학점 · 1과목 · 이수<\/span><\/div>/);
  assert.equal(column(plain), 'flex min-w-0 flex-col gap-px');
  const plainDecided = view({ kind: 'semester', year: 2, term: 'spring' }, [course('x', 'completed')]);
  assert.match(plainDecided, /<\/svg>이수<\/span><span class="truncate text-\[12px\] leading-4 text-ink-2">3학점 · 1과목<\/span><\/span><\/div>/);
  assert.equal(column(plainDecided), 'flex min-w-0 flex-col gap-px');
  for (const html of [plain, plainDecided]) assert.doesNotMatch(html, /평점|@container\/meta/);
});

// ── 졸업 요약의 평점 타일 ─────────────────────────────────────────────────

const plan = (courses: ReturnType<typeof course>[]) => [{ courses }];

test('planGpaTile · gpaTileLabel: 전체 · 전공 평점, 성적을 넣은 과목이 없으면 null', () => {
  const tile = Summary.planGpaTile(
    plan([
      course('m', 'completed', 'A0', { category: 'major_required' }),
      course('g', 'completed', 'B0', { category: 'general_elective' }),
      course('p', 'completed', 'P', { category: 'general_required' }),
    ]),
    { majorType: 'single' }
  );
  assert.deepEqual(tile, { total: '3.50', credits: 6, major: '4.00' });
  assert.equal(Summary.gpaTileLabel(tile!), '평점 3.50, 4.5 만점, 성적을 넣은 6학점 기준, 전공 4.00');
  // 전공 과목에 성적이 없으면 전공 줄 없음
  const generalOnly = Summary.planGpaTile(plan([course('g', 'completed', 'C+', { category: 'general_elective' })]), { majorType: 'single' });
  assert.deepEqual(generalOnly, { total: '2.50', credits: 3, major: null });
  assert.equal(Summary.gpaTileLabel(generalOnly!), '평점 2.50, 4.5 만점, 성적을 넣은 3학점 기준');
  assert.equal(Summary.planGpaTile(plan([course('a', 'completed'), course('p', 'completed', 'P')])), null);
  assert.equal(Summary.planGpaTile([]), null);
});

test('GpaTile · MobileGpaTile: 이름 · 숫자 / 4.5, 전공 줄은 전공 평점이 있을 때만, 진행 바 · 충족 표시 없음', () => {
  const desktop = renderToStaticMarkup(createElement(Summary.GpaTile, { value: { total: '3.87', credits: 36, major: '3.95' } }));
  assert.match(desktop, /role="group" aria-label="평점 3\.87, 4\.5 만점, 성적을 넣은 36학점 기준, 전공 3\.95" title="평점 3\.87, 4\.5 만점, 성적을 넣은 36학점 기준, 전공 3\.95"/);
  assert.match(desktop, /border-t-2 border-ink pt-3/);
  assert.match(desktop, /text-\[14px\] leading-5 font-semibold text-ink">평점</);
  assert.match(desktop, /text-\[22px\] leading-7 font-bold[^"]*">3\.87<span class="text-\[13px\] font-medium text-ink-2"> \/ 4\.5<\/span>/);
  assert.match(desktop, />전공 <span class="font-bold text-ink">3\.95<\/span>/);
  assert.doesNotMatch(desktop, /성적을 넣은 36학점 기준</); // 기준 학점은 화면 글자가 아니다
  assert.doesNotMatch(desktop, /role="progressbar"|<svg/);
  const noMajor = renderToStaticMarkup(createElement(Summary.GpaTile, { value: { total: '3.87', credits: 36, major: null } }));
  assert.doesNotMatch(noMajor, /전공/);
  const mobile = renderToStaticMarkup(createElement(Summary.MobileGpaTile, { value: { total: '4.12', credits: 9, major: '4.50' } }));
  assert.match(mobile, /text-\[12px\] leading-4 text-ink-2">평점</);
  assert.match(mobile, /text-\[15px\] leading-5 font-bold[^"]*">4\.12<span class="text-\[12px\] font-medium text-ink-2"> \/ 4\.5<\/span>/);
  assert.match(mobile, />전공 <span class="font-bold text-ink">4\.50<\/span>/);
});

test('mobileTileColumns: 요건 칸 + 평점 칸 수로 열을 정한다 (3칸까지 한 줄, 4칸 이상 2열)', () => {
  assert.equal(Summary.mobileTileColumns(1), 'grid-cols-1');
  assert.equal(Summary.mobileTileColumns(2), 'grid-cols-2');
  assert.equal(Summary.mobileTileColumns(3), 'grid-cols-3');
  assert.equal(Summary.mobileTileColumns(4), 'grid-cols-2');
  assert.equal(Summary.mobileTileColumns(5), 'grid-cols-2');
});

// 비회원 화면 그대로: 요건 · 프로필 · 화면 계획을 스토어에 두고 요약 전체를 그린다
const requirement = {
  majorType: 'single', requirementYear: 2026,
  totalCredits: 130, generalCredits: 30, primaryMajorCredits: 66, primaryMajorRequiredMin: 24,
  earnedTotalCredits: 0, earnedGeneralCredits: 0, earnedPrimaryMajorCredits: 0, earnedPrimaryMajorRequiredCredits: 0,
};
function summary(layout: 'desktop' | 'mobile', courses: ReturnType<typeof course>[] | null) {
  serverState(useGuestStore, { isGuest: true });
  serverState(useGuestProfileStore, { majorType: 'single', departmentId: 'd1', secondaryDepartmentId: null });
  serverState(useGuestGraduationStore, { requirement });
  serverState(usePlanStore, {
    activePlan: courses ? { id: 'guest-plan', name: '', semesters: [{ year: 1, term: 'spring', courses }] } : null,
  });
  return summaryMarkup(layout);
}
const summaryMarkup = (layout: 'desktop' | 'mobile') =>
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: new QueryClient() },
      createElement(
        SessionProvider,
        { session: null },
        // RequirementsSummary 는 props 를 생략할 수 있게(= {}) 선언돼 createElement 가 props 형을 못 고른다 — 형만 맞춘다
        createElement(Summary.RequirementsSummary as FunctionComponent<{ layout: 'desktop' | 'mobile' }>, { layout })
      )
    )
  );
const GPA_TILE = /role="group" aria-label="평점 /;

test('RequirementsSummary: 평점 타일은 요건 타일 뒤 끝 칸 — 성적이 없으면 · 내보내기 중이면 없다', () => {
  const courses = [course('m', 'completed', 'A+', { category: 'major_required' }), course('g', 'completed', 'B+', { category: 'general_elective' })];
  const desktop = summary('desktop', courses);
  assert.match(desktop, /role="group" aria-label="평점 4\.00, 4\.5 만점, 성적을 넣은 6학점 기준, 전공 4\.50"/);
  // 요건 타일(자유선택이 마지막) 다음
  assert.ok(desktop.indexOf('aria-label="평점 ') > desktop.lastIndexOf('자유선택'));
  assert.doesNotMatch(summary('desktop', courses.map(({ id, status, category }) => course(id, status, undefined, { category }))), GPA_TILE);
  assert.doesNotMatch(summary('desktop', null), GPA_TILE);
  serverState(usePlanStore, { isExporting: true });
  const exporting = summaryMarkup('desktop');
  assert.match(exporting, /자유선택/);
  assert.doesNotMatch(exporting, GPA_TILE);
});

test('RequirementsSummary (모바일): 평점 칸이 열 수에 들어간다 — 요건 3칸 + 평점 = 2열, 평점이 없으면 3열 그대로', () => {
  const courses = [course('m', 'completed', 'A0', { category: 'major_required' })];
  const withGpa = summary('mobile', courses);
  assert.match(withGpa, GPA_TILE);
  assert.match(withGpa, /grid-cols-2/);
  assert.doesNotMatch(withGpa, /grid-cols-3/);
  const without = summary('mobile', [course('m', 'completed', undefined, { category: 'major_required' })]);
  assert.doesNotMatch(without, GPA_TILE);
  assert.match(without, /grid-cols-3/);
});

// ── 수강 중인 학기 과목의 성적 (current-semester-grade T1) ──────────────────

const HALF = (size: string) =>
  `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" class="shrink-0 ${size}"><circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" stroke-width="1.8"></circle><path d="M8 2.4a5.6 5.6 0 0 1 0 11.2z" fill="currentColor"></path></svg>`;
/** 성적 없는 수강중 칩: 이수 칩(HEAD_CHIPS)과 같은 크기 · 여백 · 글자 크기, 글자색만 Accent, hover · 열림에서 글자색을 바꾸지 않는다 */
const ENROLLED_CHIPS = {
  block: `<button type="button" aria-haspopup="menu" aria-expanded="false" aria-label="통계학(1) 상태, 수강중" class="group/status cursor-pointer inline-flex shrink-0 items-center rounded-full border font-bold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-[160ms] ease-out h-[18px] gap-[3px] text-[11px] border-transparent text-accent pr-[3px] pl-1 bg-transparent hover:border-line-strong hover:bg-surface relative z-[1] -my-0.5">${HALF('h-2.5 w-2.5')}${CHEVRON_BLOCK}</button>`,
  row: `<button type="button" aria-haspopup="menu" aria-expanded="false" aria-label="통계학(1) 상태, 수강중" class="group/status cursor-pointer inline-flex h-11 min-w-11 shrink-0 items-center justify-center focus-visible:outline-none"><span class="inline-flex shrink-0 items-center rounded-full border font-bold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-[160ms] ease-out h-[30px] gap-[5px] text-[13px] border-transparent text-accent px-2 bg-transparent group-hover/status:border-line-strong group-hover/status:bg-surface ${ROW_FOCUS}">${HALF('h-[13px] w-[13px]')}수강중${CHEVRON_ROW}</span></button>`,
};

test('수강중 칩(성적 없음): 블록 ◐ ▾ · 행 ◐ 수강중 ▾ — 이수 칩과 같은 구조, 글자색만 Accent', () => {
  for (const variant of ['block', 'row'] as const) {
    assert.equal(chip(card('enrolled', undefined, { variant })), ENROLLED_CHIPS[variant]);
    // 이수 칩과 글자색 · hover 글자색 · 글리프 · 글자만 다르다
    const normalize = (html: string) =>
      html
        .replace(/ text-ink-2| text-accent/, '')
        .replace(/ (group-)?hover(\/status)?:text-ink/, '')
        .replace(/<svg aria-hidden="true" width="14"[\s\S]*?<\/svg>/, 'GLYPH')
        .replace(/GLYPH(이수|수강중)/, 'GLYPH')
        .replace(/상태, (이수|수강중)/, '상태, X');
    assert.equal(normalize(ENROLLED_CHIPS[variant]), normalize(HEAD_CHIPS[`${variant}/completed`]), variant);
  }
});

test('수강중 칩(성적 있음): 이수 성적 칩과 같은 흰 알약 — F · NP 도 같은 클래스, 읽는 이름 끝에 성적', () => {
  const classOf = (status: Status, grade: Grade, variant: 'block' | 'row') =>
    chip(card(status, grade, { variant }))!.match(/class="([^"]*)"/g)!.join();
  for (const variant of ['block', 'row'] as const) {
    for (const grade of ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'F', 'P', 'NP'] as const) {
      const html = chip(card('enrolled', grade, { variant }))!;
      assert.equal(classOf('enrolled', grade, variant), classOf('completed', 'A+', variant), `${variant} ${grade}`);
      assert.match(html, new RegExp(`aria-label="통계학\\(1\\) 상태, 수강중, 성적 ${grade.replace('+', '\\+')}"`));
      assert.match(html, new RegExp(`>${grade.replace('+', '\\+')}<svg[^>]*lucide-chevron-down`));
      assert.doesNotMatch(html, /negative|text-accent|M8 2\.4a5\.6/, `${variant} ${grade}: 미이수 채움 · Accent 글자 · ◐ 없음`);
    }
  }
});

test('수강중 과목: 블록 · 행 모양은 성적이 있어도 수강중(1.5px Accent · 흰 면), 이름 · 말풍선 끝에 성적', () => {
  for (const variant of ['block', 'row'] as const) {
    for (const grade of [undefined, 'A+', 'F'] as const) {
      assert.match(card('enrolled', grade, { variant }), /border-\[1\.5px\] border-accent bg-surface/, `${variant} ${grade}`);
    }
  }
  const text = courseCardText(course('c1', 'enrolled', 'A+'));
  assert.equal(text.grade, 'A+');
  assert.equal(text.groupLabel, '통계학(1), 전공핵심, 3학점, 수강중, 성적 A+');
  assert.equal(text.tooltipDetail, '전공핵심 · C1 · 3학점 · 수강중 · 성적 A+');
  assert.equal(courseCardText(course('c1', 'enrolled', 'NP')).groupLabel, '통계학(1), 전공핵심, 3학점, 수강중, 성적 NP');
  assert.equal(courseCardText(course('c1', 'enrolled')).groupLabel, '통계학(1), 전공핵심, 3학점, 수강중');
  // 내보내기 캡처 · 떠 있는 그림에는 칩이 없고, 내보내기에는 성적도 없다
  const exported = card('enrolled', 'A+', { exporting: true });
  assert.doesNotMatch(exported, /aria-haspopup="menu"|A\+|성적/);
  assert.equal(courseCardText(course('c1', 'enrolled', 'A+'), { exporting: true }).tooltipDetail, '전공핵심 · C1 · 3학점 · 수강중');
  assert.doesNotMatch(card('enrolled', 'A+', { floating: true }), /aria-haspopup="menu"|>A\+</);
});

test('statusMenuChoice (수강중): 성적 칸은 수강중 + 그 성적, 없음은 수강중 + 지움 — 상태는 바뀌지 않는다', () => {
  for (const grade of ['A+', 'B0', 'D0', 'F', 'P', 'NP'] as const) {
    assert.deepEqual(statusMenuChoice({ status: 'enrolled', grade: null }, { kind: 'grade', grade }), { status: 'enrolled', grade });
    assert.deepEqual(statusMenuChoice({ status: 'enrolled', grade: 'A0' }, { kind: 'grade', grade }), { status: 'enrolled', grade });
  }
  assert.deepEqual(statusMenuChoice({ status: 'enrolled', grade: 'F' }, { kind: 'grade', grade: null }), { status: 'enrolled', grade: null });
  // 상태 행은 없다 — 와도 지금 값 그대로(부르지 않는다)
  const current = { status: 'enrolled' as const, grade: 'B+' as const };
  assert.deepEqual(statusMenuChoice(current, { kind: 'status', status: 'failed' }), current);
});

test('statusMenuMove (성적 그리드만): [A+ A0 B+] [B0 C+ C0] [D+ D0 F] [P NP 없음] — 위아래 같은 열 · 끝에서 돌고, 좌우는 행 안에서 멈춘다', () => {
  // 번호: 0 A+ 1 A0 2 B+, 3 B0 4 C+ 5 C0, 6 D+ 7 D0 8 F, 9 P 10 NP 11 없음
  const move = (i: number, key: string) => statusMenuMove(i, key, true);
  assert.equal(move(0, 'ArrowDown'), 3);
  assert.equal(move(1, 'ArrowDown'), 4);
  assert.equal(move(8, 'ArrowDown'), 11); // F → 없음
  assert.equal(move(9, 'ArrowDown'), 0); // 끝 행에서 첫 행으로 (같은 열)
  assert.equal(move(11, 'ArrowDown'), 2); // 없음 → B+
  assert.equal(move(0, 'ArrowUp'), 9); // 첫 행에서 끝 행으로
  assert.equal(move(2, 'ArrowUp'), 11);
  assert.equal(move(4, 'ArrowUp'), 1);
  assert.equal(move(0, 'ArrowRight'), 1);
  assert.equal(move(2, 'ArrowRight'), null); // 행 끝에서 멈춘다
  assert.equal(move(3, 'ArrowLeft'), null);
  assert.equal(move(10, 'ArrowLeft'), 9);
  assert.equal(move(7, 'Home'), 0);
  assert.equal(move(4, 'End'), 11);
  assert.equal(move(-1, 'ArrowDown'), 0);
  assert.equal(move(-1, 'ArrowUp'), 11);
  assert.equal(move(5, 'Enter'), null);
  // 지난 학기 메뉴(상태 두 행 + 그리드)의 이동은 그대로
  assert.equal(statusMenuMove(13, 'ArrowDown'), 0);
  assert.equal(statusMenuMove(1, 'End', false), 13);
});

const nowColumn = (variant: 'roadmap' | 'list', courses: ReturnType<typeof course>[], position: 'now' | 'past' | 'future' | null = 'now') =>
  renderToStaticMarkup(
    createElement(
      DndContext,
      null,
      createElement(SemesterColumn, {
        variant,
        semester: { year: 2, term: 'spring', courses },
        onRemoveCourse: () => {},
        onStatusChange: () => {},
        position,
      })
    )
  );

test('SemesterColumn (수강 중인 학기): 수강중 과목에 칩, 성적을 넣으면 머리에 평점 — 수강중 표시 · 학점 수는 그대로', () => {
  const plain = [course('a', 'enrolled', undefined, { credits: 3 }), course('b', 'enrolled', undefined, { credits: 2 })];
  const gradedNow = [course('a', 'enrolled', 'A+', { credits: 3 }), course('b', 'enrolled', undefined, { credits: 2 })];
  for (const variant of ['roadmap', 'list'] as const) {
    const before = nowColumn(variant, plain);
    const after = nowColumn(variant, gradedNow);
    assert.equal(before.match(/aria-haspopup="menu"/g)?.length, 2, `${variant}: 수강중 과목마다 칩`);
    assert.doesNotMatch(before, /평점/);
    assert.match(after, /평점 4\.50/);
    assert.match(after, /aria-label="통계학\(1\) 상태, 수강중, 성적 A\+"/);
    // 학기 머리의 읽는 이름: 수강중 표시 · 학점 · 과목 수는 그대로이고 평점만 더해진다
    const head = (html: string) => html.match(/aria-label="(2학년 1학기[^"]*)"/)?.[1];
    assert.equal(head(before), '2학년 1학기, 수강중, 5학점 · 2과목');
    assert.equal(head(after), '2학년 1학기, 수강중, 5학점 · 평점 4.50 · 2과목');
  }
  // 정하지 않은 계획 · 앞 학기: 칩 없음 (성적이 있어도)
  assert.doesNotMatch(nowColumn('roadmap', gradedNow, null), /aria-haspopup="menu"/);
  assert.doesNotMatch(nowColumn('roadmap', [course('p', 'planned', 'A+')], 'future'), /aria-haspopup="menu"/);
  // 수강 중인 학기에 수강중이 아닌 과목(실제로는 생기지 않는 조합)에는 칩이 없다
  assert.doesNotMatch(nowColumn('roadmap', [course('c', 'completed', 'A+')]), /aria-haspopup="menu"/);
});

test('planGpaTile: 수강중 과목의 성적도 전체 · 전공 평점에 들어간다 (P · NP 는 빠지고 F 는 0점)', () => {
  const tile = Summary.planGpaTile([
    { courses: [course('a', 'completed', 'B0', { credits: 3 })] },
    { courses: [course('b', 'enrolled', 'A+', { credits: 3 }), course('c', 'enrolled', 'F', { credits: 3, category: 'general_elective' }), course('d', 'enrolled', 'NP', { credits: 3 })] },
  ]);
  // 전체 (3 + 4.5 + 0) × 3 / 9 = 2.5 · 전공 (3 + 4.5) / 2 = 3.75
  assert.deepEqual(tile, { total: '2.50', credits: 9, major: '3.75' });
});

// ── 좁은 터치 블록의 빼기(✕) 자리 (current-semester-grade T1-fix1 M1) ─────────────

test('CourseCard 블록: 터치(hover:none) · 카드 168px 미만이면 ✕ 를 이름 줄 끝으로 — 마우스 배치 클래스는 그대로', () => {
  const MOUSE_X = 'absolute top-1/2 right-full mr-1.5 h-[18px] w-[18px] -translate-y-1/2 rounded-[6px] border border-line bg-surface opacity-0 group-hover/course:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100';
  const NARROW_X = ['top-auto', 'right-0', 'bottom-full', 'mr-0', 'mb-[5px]', 'translate-y-0'].map((c) => `[@media(hover:none)]:@max-[168px]/card:${c}`);
  const groupClass = (html: string) => html.match(/<div[^>]*role="group"[^>]*class="([^"]*)"/)?.[1];
  const xClass = (html: string) => html.match(/<button type="button" aria-label="통계학\(1\) 학기에서 빼기" class="([^"]*)"/)?.[1];
  const wrapClass = (html: string) => html.match(/<span class="([^"]*)"><button type="button" aria-label="통계학\(1\) 학기에서 빼기"/)?.[1];
  const nameClass = (html: string) => html.match(/<span class="([^"]*)">통계학\(1\)<\/span>/)?.[1];
  const tokens = (cls: string | undefined) => (cls ?? '').split(' ').filter(Boolean);

  for (const [status, grade] of [['enrolled', undefined], ['enrolled', 'A+'], ['completed', undefined], ['completed', 'A+'], ['failed', undefined], ['planned', undefined]] as const) {
    const label = `${status} ${grade ?? '-'}`;
    const html = card(status, grade, { statusEditable: status !== 'planned' });
    assert.deepEqual(tokens(groupClass(html)), ['group/course', '@container/card', 'relative', 'min-w-0'], label);
    const x = xClass(html);
    assert.ok(x, `${label}: ✕ 가 있다`);
    assert.ok(x!.includes(MOUSE_X), `${label}: 마우스 배치 클래스 그대로`);
    assert.deepEqual(tokens(x).filter((c) => c.includes('/card:')), NARROW_X, label);
    assert.deepEqual(tokens(wrapClass(html)), ['relative', 'inline-flex', 'shrink-0', 'items-center', '[@media(hover:none)]:@min-[168px]/card:ml-6'], label);
    assert.ok(tokens(nameClass(html)).includes('[@media(hover:none)]:@max-[168px]/card:pr-[22px]'), label);
    assert.doesNotMatch(html, /\[@media\(hover:none\)\]:ml-6/, label);
  }

  // 빼기가 없는 블록(목록 밖 · 끌기 그림)은 이름 · 둘째 줄에 ✕ 자리를 만들지 않는다
  for (const props of [{ onRemove: undefined }, { floating: true }]) {
    const html = card('enrolled', 'A+', props);
    assert.equal(xClass(html), undefined);
    assert.doesNotMatch(html, /@(?:max|min)-\[168px\]\/card:(?:pr|ml)-/);
    assert.match(html, /@container\/card/);
  }
  // 모바일 행은 그대로 (폭 질의 상자 없음, ✕ 는 행 끝 44px)
  const row = card('enrolled', 'A+', { variant: 'row' });
  assert.doesNotMatch(row, /@container\/card|168px/);
  assert.deepEqual(tokens(xClass(row)), ['inline-flex', 'shrink-0', 'items-center', 'justify-center', 'text-ink-2', 'hover:text-negative-strong', 'w-11', 'rounded-r-[9px]', 'hover:bg-fill']);
});

// ── 내보내기 캡처의 블록은 좁은 터치 배치를 쓰지 않는다 (current-semester-grade T1-fix2) ─────────────

test('CourseCard 블록 내보내기 캡처: 빼기(onRemove)가 있어도 좁은 터치 토큰 · @container/card 가 없고 ✕ 는 둘째 줄 칩 왼쪽(ml-6) 그대로', () => {
  const MOUSE_X = 'absolute top-1/2 right-full mr-1.5 h-[18px] w-[18px] -translate-y-1/2 rounded-[6px] border border-line bg-surface opacity-0 group-hover/course:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100';
  const BASE_X = 'inline-flex shrink-0 items-center justify-center text-ink-2 hover:text-negative-strong';
  const groupClass = (html: string) => html.match(/<div[^>]*role="group"[^>]*class="([^"]*)"/)?.[1];
  const xClass = (html: string) => html.match(/<button type="button" aria-label="통계학\(1\) 학기에서 빼기" class="([^"]*)"/)?.[1];
  const wrapClass = (html: string) => html.match(/<span class="([^"]*)"><button type="button" aria-label="통계학\(1\) 학기에서 빼기"/)?.[1];
  const nameClass = (html: string) => html.match(/<span class="([^"]*)">통계학\(1\)<\/span>/)?.[1];
  const tokens = (cls: string | undefined) => (cls ?? '').split(' ').filter(Boolean);

  for (const [status, grade] of [['enrolled', undefined], ['enrolled', 'A+'], ['enrolled', 'F'], ['completed', 'A+'], ['failed', undefined], ['planned', undefined]] as const) {
    const label = `${status} ${grade ?? '-'}`;
    let removed = 0;
    const html = card(status, grade, { exporting: true, onRemove: () => void (removed += 1) });
    assert.equal(removed, 0);
    assert.deepEqual(tokens(groupClass(html)), ['group/course', 'relative', 'min-w-0'], `${label}: 캡처에는 폭 질의 상자가 없다`);
    assert.deepEqual(tokens(xClass(html)), tokens(`${BASE_X} ${MOUSE_X}`), `${label}: ✕ 는 둘째 줄 칩 왼쪽(마우스 배치와 같은 클래스)`);
    assert.deepEqual(tokens(wrapClass(html)), ['relative', 'inline-flex', 'shrink-0', 'items-center', '[@media(hover:none)]:ml-6'], label);
    const name = tokens(nameClass(html));
    assert.ok(name.includes('[overflow-wrap:anywhere]'), `${label}: 캡처는 이름을 줄바꿈해 다 보여 준다`);
    assert.equal(name.some((c) => c.includes('pr-')), false, `${label}: 이름 오른쪽 여백 없음`);
    assert.doesNotMatch(html, /@max-\[168px\]\/card|@min-\[168px\]\/card|@container\/card/, label);
    // 편집 화면(내보내기가 아님)의 같은 블록은 좁은 터치 배치를 그대로 쓴다
    const editing = card(status, grade, { onRemove: () => {} });
    assert.match(editing, /@container\/card/, label);
    assert.ok(tokens(nameClass(editing)).includes('[@media(hover:none)]:@max-[168px]/card:pr-[22px]'), label);
    assert.ok(tokens(wrapClass(editing)).includes('[@media(hover:none)]:@min-[168px]/card:ml-6'), label);
  }
  // 빼기가 없는 캡처 블록은 ✕ 자리도 만들지 않는다
  const plain = card('enrolled', 'A+', { exporting: true, onRemove: undefined });
  assert.equal(xClass(plain), undefined);
  assert.doesNotMatch(plain, /ml-6|pr-\[22px\]|\/card/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DndContext } from '@dnd-kit/core';
import { CourseCard } from '../src/components/features/CourseCard';
import { SemesterColumn, semesterStateParts } from '../src/components/features/SemesterColumn';
import {
  BASE_CURRENT_SEMESTERS,
  createCurrentSemesterPickQueue,
  currentSemesterChoices,
  currentSemesterKey,
  currentSemesterLabel,
} from '../src/components/features/CurrentSemesterPicker';
import { MobileSemesterView } from '../src/app/(dashboard)/planner/_components/MobileSemesterView';
import { PlannerRoadmap } from '../src/app/(dashboard)/planner/_components/PlannerRoadmap';
import { withBaseSemesters, type RoadmapSemester } from '../src/app/(dashboard)/planner/_lib/roadmap';
import type { CurrentSemester } from '../src/types';

// 수강 중인 학기 화면: 드롭다운 목록 · 이름, 과목의 상태 칩 / 글리프, 학기 머리 표시

const keys = (list: readonly CurrentSemester[]) => list.map(currentSemesterKey);
const BASE = ['1-spring', '1-fall', '2-spring', '2-fall', '3-spring', '3-fall', '4-spring', '4-fall'];

test('currentSemesterLabel / BASE_CURRENT_SEMESTERS: 1–4학년 1·2학기 여덟 개와 마침', () => {
  assert.deepEqual(keys(BASE_CURRENT_SEMESTERS), BASE);
  assert.equal(currentSemesterLabel({ kind: 'semester', year: 4, term: 'spring' }), '4학년 1학기');
  assert.equal(currentSemesterLabel({ kind: 'semester', year: 2, term: 'fall' }), '2학년 2학기');
  assert.equal(currentSemesterLabel({ kind: 'done' }), '모든 학기 마침');
});

test('currentSemesterChoices: base semesters + plan 5·6학년 + the current value, in order, then 모든 학기 마침', () => {
  assert.deepEqual(keys(currentSemesterChoices([])), [...BASE, 'done']);
  const plan = [
    { year: 6, term: 'spring' as const },
    { year: 2, term: 'fall' as const },
    { year: 5, term: 'fall' as const },
  ];
  assert.deepEqual(keys(currentSemesterChoices(plan, { kind: 'done' })), [...BASE, '5-fall', '6-spring', 'done']);
  // 지금 값이 목록에 없는 학기면 그 학기도 (학기 순서대로)
  assert.deepEqual(keys(currentSemesterChoices(plan, { kind: 'semester', year: 5, term: 'spring' })), [
    ...BASE,
    '5-spring',
    '5-fall',
    '6-spring',
    'done',
  ]);
  // 올바르지 않은 값은 넣지 않는다
  assert.deepEqual(keys(currentSemesterChoices([{ year: 9, term: 'spring' }], null)), [...BASE, 'done']);
});

const course = (status: 'planned' | 'enrolled' | 'completed' | 'failed') => ({
  id: 'c1',
  code: 'CSE101',
  name: '컴퓨터네트워크',
  credits: 3,
  category: 'major_required' as const,
  status,
});

const card = (props: Partial<Parameters<typeof CourseCard>[0]> & { status?: 'planned' | 'enrolled' | 'completed' | 'failed' }) =>
  renderToStaticMarkup(
    createElement(CourseCard, {
      course: course(props.status ?? 'completed'),
      onStatusChange: () => {},
      onRemove: () => {},
      ...props,
    })
  );

test('CourseCard: past course in a decided plan gets the status chip (이수 · 미이수), block and row', () => {
  for (const variant of ['block', 'row'] as const) {
    const completed = card({ variant, statusEditable: true, status: 'completed' });
    assert.match(completed, /aria-haspopup="menu"/);
    assert.match(completed, /aria-label="컴퓨터네트워크 상태, 이수"/);
    const failed = card({ variant, statusEditable: true, status: 'failed' });
    assert.match(failed, /aria-label="컴퓨터네트워크 상태, 미이수"/);
    assert.match(failed, />미이수</);
  }
  // 블록의 이수 칩은 글자 없이 ✓ ▾, 행은 ✓ 이수 ▾
  assert.doesNotMatch(card({ variant: 'block', statusEditable: true, status: 'completed' }), />이수</);
  assert.match(card({ variant: 'row', statusEditable: true, status: 'completed' }), />이수</);
});

test('CourseCard: no chip for future, undecided, floating overlay or export — glyph only', () => {
  const cases = [
    // 수강중 과목: 정하지 않은 계획(statusEditable 없음) · 떠 있는 끌기 그림은 글리프만 (정한 계획의 수강중 과목은 칩 — grade-gpa-ui)
    card({ variant: 'block', statusEditable: false, status: 'enrolled' }),
    card({ variant: 'block', statusEditable: true, status: 'enrolled', floating: true }),
    card({ variant: 'row', statusEditable: true, status: 'planned' }),
    card({ variant: 'block', statusEditable: false, status: 'failed' }),
    card({ variant: 'row', statusEditable: false, status: 'completed' }),
    card({ variant: 'block', statusEditable: true, status: 'completed', floating: true }),
    card({ variant: 'block', statusEditable: true, status: 'failed', exporting: true }),
    card({ variant: 'row', statusEditable: true, status: 'completed', onStatusChange: undefined }),
  ];
  for (const html of cases) {
    assert.doesNotMatch(html, /aria-haspopup="menu"/);
    assert.match(html, /<svg/);
  }
});

test('CourseCard: the block is a named group (name, category, credits, status), not a status-toggle button', () => {
  for (const variant of ['block', 'row'] as const) {
    const html = card({ variant, status: 'enrolled' });
    assert.match(html, /role="group" aria-label="컴퓨터네트워크, [^,"]+, 3학점, 수강중"/);
    assert.doesNotMatch(html, /누르면/);
    // 버튼은 빼기(✕)뿐
    assert.equal(html.match(/<button/g)?.length, 1);
  }
});

const semesterColumn = (position: 'past' | 'now' | 'future' | null) =>
  renderToStaticMarkup(
    createElement(
      DndContext,
      null,
      createElement(SemesterColumn, {
        variant: 'roadmap',
        semester: {
          year: 3,
          term: 'fall',
          courses: [
            { ...course('completed'), id: 'a', credits: 9 },
            { ...course('failed'), id: 'b', credits: 3 },
          ],
        },
        onRemoveCourse: () => {},
        onStatusChange: () => {},
        position,
      })
    )
  );

test('SemesterColumn: decided plans get the position pill and 미이수 credits are left out of the head', () => {
  const past = semesterColumn('past');
  assert.match(past, /9학점 · 미이수 1과목/);
  assert.match(past, /aria-label="3학년 2학기, 이수, 9학점 · 2과목, 미이수 1과목"/);
  assert.match(semesterColumn('now'), />수강중</);
  assert.match(semesterColumn('future'), />예정</);
  // 지난 학기 과목에만 상태 칩
  assert.equal(past.match(/aria-haspopup="menu"/g)?.length, 2);
  assert.doesNotMatch(semesterColumn('now'), /aria-haspopup="menu"/);
  // 정하지 않은 계획: 표시 · 칩 없이 과목 상태 글자 — 미이수가 있으면 '미이수 있음' 대신 '미이수 n과목' (T4-fix1 F7)
  const undecided = semesterColumn(null);
  assert.match(undecided, /aria-label="3학년 2학기, 9학점 · 2과목, 미이수 1과목"/);
  assert.doesNotMatch(undecided, /미이수 있음/);
  assert.doesNotMatch(undecided, /aria-haspopup="menu"/);
});

// ── T4-fix1 ────────────────────────────────────────────────────────────────

test('CourseCard (F1): block chip label shows only when the second line is wide enough; the name always says 미이수', () => {
  const failed = card({ variant: 'block', statusEditable: true, status: 'failed' });
  // 둘째 줄이 폭 질의 상자, 미이수 글자는 그 폭이 131px 이상일 때만 (좁으면 ✕ ▾ — 이수 칩과 같은 여백)
  assert.match(failed, /class="@container\/meta /);
  assert.match(failed, /<span class="hidden @min-\[131px\]\/meta:inline">미이수<\/span>/);
  assert.match(failed, /pr-\[3px\] pl-1 @min-\[131px\]\/meta:pr-1\.5 @min-\[131px\]\/meta:pl-\[5px\]/);
  assert.match(failed, /aria-label="컴퓨터네트워크 상태, 미이수"/);
  // 이수구분 · 학점은 칩과 겹치지 않게 줄어든다 (칩은 줄지 않는다)
  assert.match(failed, /overflow-hidden whitespace-nowrap/);
  assert.match(failed, /<span class="truncate">· 3<\/span>/);
  // 모바일 행은 그대로 — 글자가 늘 보인다
  const row = card({ variant: 'row', statusEditable: true, status: 'failed' });
  assert.doesNotMatch(row, /@min-\[131px\]/);
  assert.match(row, />미이수</);
});

test('SemesterColumn (F2): a roadmap head with a position pill stacks name / pill / credits by its own width, ⋯ floats on the name line; undecided heads do not', () => {
  const html = renderToStaticMarkup(
    createElement(
      DndContext,
      null,
      createElement(SemesterColumn, {
        variant: 'roadmap',
        semester: { year: 2, term: 'spring', courses: [{ ...course('enrolled'), id: 'a' }] },
        onRemoveCourse: () => {},
        onClear: () => {},
        position: 'now',
      })
    )
  );
  assert.match(html, /class="@container\/head relative flex items-start gap-0\.5"/);
  assert.match(html, /@max-\[135px\]\/head:flex-col @max-\[135px\]\/head:items-start/);
  assert.match(html, /class="pt-1 @max-\[135px\]\/head:absolute @max-\[135px\]\/head:top-0 @max-\[135px\]\/head:right-0"/);
  // 표시 글자는 줄이지 않는다
  assert.match(html, />수강중<\/span>/);

  // 표시가 없는 머리(고르지 않은 계획)는 쌓지 않는다 — 두 줄 그대로, ⋯ 은 옆자리(학점 줄이 ⋯ 아래로 들어가지 않는다)
  const undecided = renderToStaticMarkup(
    createElement(
      DndContext,
      null,
      createElement(SemesterColumn, {
        variant: 'roadmap',
        semester: { year: 2, term: 'spring', courses: [{ ...course('failed'), id: 'a' }] },
        onRemoveCourse: () => {},
        onClear: () => {},
      })
    )
  );
  assert.match(undecided, /class="@container\/head relative flex items-start gap-0\.5"/);
  assert.doesNotMatch(undecided, /@max-\[135px\]/);
  assert.match(undecided, /class="pt-1"/);
});

test('semesterStateParts (F7): 미이수 n과목 whether or not the plan is decided, never with 미이수 있음', () => {
  const s = (...list: Array<'planned' | 'enrolled' | 'completed' | 'failed'>) => list.map((status) => ({ status }));
  // 정한 계획: 미이수 과목 수만
  assert.deepEqual(semesterStateParts(s('completed', 'failed', 'failed'), true), ['미이수 2과목']);
  assert.deepEqual(semesterStateParts(s('completed'), true), []);
  // 정하지 않은 계획: 상태 글자 + 미이수 과목 수, '미이수 있음'은 '미이수 n과목'이 대신한다
  assert.deepEqual(semesterStateParts(s('enrolled', 'completed', 'failed', 'planned'), false), ['수강중', '미이수 1과목']);
  assert.deepEqual(semesterStateParts(s('completed', 'failed'), false), ['미이수 1과목']);
  assert.deepEqual(semesterStateParts(s('completed', 'completed'), false), ['이수']);
  assert.deepEqual(semesterStateParts(s('planned'), false), ['예정']);
  assert.deepEqual(semesterStateParts([], false), []);
});

const mixed = [
  { ...course('enrolled'), id: 'a', credits: 3 },
  { ...course('completed'), id: 'b', credits: 3 },
  { ...course('failed'), id: 'c', credits: 3 },
  { ...course('planned'), id: 'd', credits: 2 },
];

test('SemesterColumn (F7): undecided heads read and show 미이수 n과목 next to the state word (roadmap and list)', () => {
  for (const variant of ['roadmap', 'list'] as const) {
    const html = renderToStaticMarkup(
      createElement(
        DndContext,
        null,
        createElement(SemesterColumn, {
          variant,
          semester: { year: 1, term: 'spring', courses: mixed },
          onRemoveCourse: () => {},
          position: null,
        })
      )
    );
    assert.match(html, /aria-label="1학년 1학기, 8학점 · 4과목, 수강중, 미이수 1과목"/);
    assert.doesNotMatch(html, /aria-haspopup="menu"/);
    if (variant === 'list') assert.match(html, />8학점 · 4과목 · 수강중 · 미이수 1과목</);
    else assert.match(html, />8학점 · 미이수 1과목</);
  }
});

test('MobileSemesterView (F7): the semester line shows 미이수 n과목 for undecided and decided plans', () => {
  const view = (currentSemester: CurrentSemester | null, courses = mixed) =>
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
  assert.match(view(null), />8학점 · 4과목 · 수강중 · 미이수 1과목</);
  const pastOnly = [
    { ...course('completed'), id: 'b' },
    { ...course('failed'), id: 'c' },
  ];
  assert.match(view(null, pastOnly), />3학점 · 2과목 · 미이수 1과목</);
  assert.doesNotMatch(view(null, pastOnly), /미이수 있음/);
  // 정한 계획(2학년 1학기 → 1-1 은 지난 학기): 표시 + 미이수 과목 수 (전과 같음)
  assert.match(view({ kind: 'semester', year: 2, term: 'spring' }, pastOnly), />3학점 · 2과목 · 미이수 1과목</);
});

test('createCurrentSemesterPickQueue (F6): shows the last pick at once, saves one at a time, sends only the latest pick after a pending save', async () => {
  const shown: Array<string | null> = [];
  const sent: string[] = [];
  const waiting: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
  const pick = createCurrentSemesterPickQueue((v) => shown.push(v && currentSemesterKey(v)));
  const save = (v: CurrentSemester) => {
    sent.push(currentSemesterKey(v));
    return new Promise<void>((resolve, reject) => waiting.push({ resolve, reject }));
  };
  const sem = (year: number): CurrentSemester => ({ kind: 'semester', year, term: 'spring' });
  const tick = () => new Promise((r) => setTimeout(r, 0));

  // A(3) → B(4) → B(4) → A(3) 를 첫 저장이 끝나기 전에: 보이는 값은 고를 때마다 바뀌고, 보내는 것은 3 하나
  const first = pick(sem(3), save);
  void pick(sem(4), save);
  void pick(sem(4), save);
  void pick(sem(3), save);
  assert.deepEqual(shown, ['3-spring', '4-spring', '4-spring', '3-spring']);
  assert.deepEqual(sent, ['3-spring']);
  waiting.shift()!.resolve();
  await first;
  assert.deepEqual(sent, ['3-spring']);
  assert.equal(shown.at(-1), null); // 모두 끝나면 스토어 값으로

  // A(3) → B(4): 앞 저장이 끝난 뒤 마지막 값 4 를 보낸다
  shown.length = 0;
  sent.length = 0;
  const second = pick(sem(3), save);
  void pick(sem(4), save);
  waiting.shift()!.resolve();
  await tick();
  assert.deepEqual(sent, ['3-spring', '4-spring']);
  assert.equal(shown.at(-1), '4-spring'); // 아직 저장 중
  waiting.shift()!.resolve();
  await second;
  assert.equal(shown.at(-1), null);

  // 앞 저장이 실패해도 그 뒤에 고른 값은 보낸다 · 마지막 저장이 실패하면 거기서 멈춘다(되돌린 스토어 값을 보인다)
  shown.length = 0;
  sent.length = 0;
  const third = pick(sem(3), save);
  void pick(sem(4), save);
  waiting.shift()!.reject(new Error('500'));
  await tick();
  assert.deepEqual(sent, ['3-spring', '4-spring']);
  waiting.shift()!.reject(new Error('500'));
  await third;
  assert.deepEqual(sent, ['3-spring', '4-spring']);
  assert.equal(shown.at(-1), null);
});

// ── T4-fix2 ────────────────────────────────────────────────────────────────

const roadmap = (semesters: RoadmapSemester[], yearFilter: number | null = null) =>
  renderToStaticMarkup(
    createElement(
      DndContext,
      null,
      createElement(PlannerRoadmap, {
        semesters: withBaseSemesters(semesters),
        focusedSemester: null,
        yearFilter,
        onYearFilterChange: () => {},
        onFocusSemester: () => {},
        onRemoveCourse: () => {},
        onDeleteSemester: () => {},
        onClearSemester: () => {},
        onStatusChange: () => {},
        onAddSlot: () => {},
      })
    )
  );

const YEAR = 'class="row-span-2 grid min-w-0 grid-cols-1 grid-rows-subgrid gap-y-1.5"';

test('PlannerRoadmap (G1): a year spans two rows of the year grid and shares them (subgrid) — header grows to the row, semesters do not; order is header → semesters, year by year', () => {
  const html = roadmap([
    { year: 1, term: 'spring', courses: [{ ...course('failed'), id: 'a' }] },
    { year: 5, term: 'spring', courses: [] },
  ]);
  // 바깥 그리드: 한 행 두 학년, 행 간격 24px · 학년 간격 12px (학년 열은 늘이지 않는다)
  assert.match(html, /class="grid items-start gap-x-3 gap-y-6 grid-cols-2"/);
  // 학년마다 두 행(머리 · 학기 칸)을 같이 쓰고, 그 안의 행 간격은 6px
  assert.equal(html.split(YEAR).length - 1, 5);
  // 머리는 글을 위에 붙이고(행 높이까지 늘어 밑줄은 아래 끝), 학기 칸은 늘이지 않는다
  assert.equal(html.match(/class="flex flex-wrap content-start items-baseline gap-x-2 gap-y-1 border-b-2 pb-2 /g)?.length, 5);
  assert.equal(html.match(/class="grid grid-cols-2 items-start gap-1 self-start"/g)?.length, 5);
  // 문서 순서: 1학년 머리 → 1학년 학기 → 2학년 머리 … → 5학년 머리 → 5학년 1학기 · 2학기 추가
  const order = [
    '>1학년</h2>', '1학년 1학기', '1학년 2학기',
    '>2학년</h2>', '2학년 1학기', '2학년 2학기',
    '>3학년</h2>', '>4학년</h2>',
    '>5학년</h2>', '5학년 1학기', 'aria-label="5학년 2학기 추가"',
  ].map((text) => html.indexOf(text));
  assert.ok(order.every((at) => at >= 0), String(order));
  assert.deepEqual([...order].sort((a, b) => a - b), order);
});

test('PlannerRoadmap (G1): the year filter keeps one full-width year with the same year box', () => {
  const html = roadmap([{ year: 3, term: 'fall', courses: [{ ...course('planned'), id: 'a' }] }], 3);
  assert.match(html, /class="grid items-start gap-x-3 gap-y-6 grid-cols-1"/);
  assert.equal(html.split(YEAR).length - 1, 1);
  assert.match(html, />3학년<\/h2>/);
  assert.doesNotMatch(html, />1학년<\/h2>/);
});

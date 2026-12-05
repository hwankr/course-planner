import assert from 'node:assert/strict';
import test from 'node:test';

import {
  getAddableSlots,
  getDisplayYears,
  getSemesterState,
  getYearMeta,
  isBaseSlot,
  pickDefaultSlot,
  withBaseSemesters,
  yearHasCourses,
  type RoadmapCourse,
  type RoadmapSemester,
} from '../src/app/(dashboard)/planner/_lib/roadmap';

const course = (id: string, status: RoadmapCourse['status'], credits = 3): RoadmapCourse => ({
  id,
  code: id.toUpperCase(),
  name: `과목 ${id}`,
  credits,
  status,
});
const sem = (year: number, term: 'spring' | 'fall', courses: RoadmapCourse[] = []): RoadmapSemester => ({ year, term, courses });
const keys = (semesters: Array<{ year: number; term: string }>) => semesters.map((s) => `${s.year}-${s.term}`);

const BASE_KEYS = ['1-spring', '1-fall', '2-spring', '2-fall', '3-spring', '3-fall', '4-spring', '4-fall'];

test('withBaseSemesters: an empty plan shows the eight base semesters (1–4학년 × 1·2학기), all empty', () => {
  const filled = withBaseSemesters([]);
  assert.deepEqual(keys(filled), BASE_KEYS);
  assert.ok(filled.every((s) => s.courses.length === 0));
});

test('withBaseSemesters: stored semesters stay as they are, missing base semesters are added in term order', () => {
  const stored = [sem(3, 'fall', [course('c2', 'planned')]), sem(1, 'spring', [course('c1', 'completed')]), sem(5, 'spring')];
  const snapshot = JSON.stringify(stored);
  const filled = withBaseSemesters(stored);

  assert.deepEqual(keys(filled), [...BASE_KEYS, '5-spring']);
  // 저장된 학기는 같은 객체 그대로 (과목·상태가 제자리에)
  assert.equal(filled.find((s) => s.year === 1 && s.term === 'spring'), stored[1]);
  assert.equal(filled.find((s) => s.year === 3 && s.term === 'fall'), stored[0]);
  assert.equal(filled.find((s) => s.year === 5), stored[2]);
  // 없던 기본 학기는 빈 학기
  assert.deepEqual(filled.find((s) => s.year === 2 && s.term === 'fall'), sem(2, 'fall'));
  // 저장된 계획(입력)은 바꾸지 않는다 — 화면 규칙
  assert.equal(JSON.stringify(stored), snapshot);
  assert.equal(stored.length, 3);
});

test('withBaseSemesters: a complete plan with 5·6학년 keeps every semester once', () => {
  const stored = [...BASE_KEYS.map((k) => sem(Number(k[0]), k.slice(2) as 'spring' | 'fall')), sem(6, 'fall'), sem(5, 'fall')];
  const filled = withBaseSemesters(stored);
  assert.deepEqual(keys(filled), [...BASE_KEYS, '5-fall', '6-fall']);
  assert.equal(filled.length, 10);
});

test('withBaseSemesters: semesters added after the first call show up (no stale cache on in-place changes)', () => {
  const stored: RoadmapSemester[] = [];
  assert.equal(withBaseSemesters(stored).find((s) => s.year === 2 && s.term === 'spring')?.courses.length, 0);
  // planStore 처럼 같은 배열에 학기를 넣고 그 학기에 과목을 넣는다
  stored.push(sem(2, 'spring'));
  stored[0].courses.push(course('c9', 'planned'));
  assert.equal(withBaseSemesters(stored).find((s) => s.year === 2 && s.term === 'spring')?.courses.length, 1);
});

test('isBaseSlot: only 1–4학년 are base semesters', () => {
  assert.equal(isBaseSlot({ year: 1, term: 'spring' }), true);
  assert.equal(isBaseSlot({ year: 4, term: 'fall' }), true);
  assert.equal(isBaseSlot({ year: 5, term: 'spring' }), false);
  assert.equal(isBaseSlot({ year: 6, term: 'fall' }), false);
});

test('getAddableSlots: only 5·6학년 semesters that are not in the plan, in term order', () => {
  assert.deepEqual(keys(getAddableSlots([])), ['5-spring', '5-fall', '6-spring', '6-fall']);
  // 기본 학기는 계획에 없어도 넣을 수 있는 학기가 아니다
  assert.deepEqual(keys(getAddableSlots([sem(1, 'spring'), sem(4, 'fall')])), ['5-spring', '5-fall', '6-spring', '6-fall']);
  // 순서 제한 없음: 6학년 1학기만 있어도 5학년 두 학기와 6학년 2학기를 넣을 수 있다
  assert.deepEqual(keys(getAddableSlots([sem(6, 'spring')])), ['5-spring', '5-fall', '6-fall']);
  assert.deepEqual(keys(getAddableSlots([sem(5, 'spring'), sem(5, 'fall'), sem(6, 'fall')])), ['6-spring']);
  assert.deepEqual(getAddableSlots([sem(5, 'spring'), sem(5, 'fall'), sem(6, 'spring'), sem(6, 'fall')]), []);
});

test('getDisplayYears: 1–4학년 always, 5·6학년 only when that year has a semester', () => {
  assert.deepEqual(getDisplayYears([]), [1, 2, 3, 4]);
  assert.deepEqual(getDisplayYears(withBaseSemesters([])), [1, 2, 3, 4]);
  assert.deepEqual(getDisplayYears([sem(5, 'spring')]), [1, 2, 3, 4, 5]);
  assert.deepEqual(getDisplayYears([sem(6, 'fall')]), [1, 2, 3, 4, 6]);
  assert.deepEqual(getDisplayYears([sem(6, 'fall'), sem(5, 'spring'), sem(5, 'fall')]), [1, 2, 3, 4, 5, 6]);
  // 다음에 추가할 학기라는 이유로 5학년을 미리 보이지 않는다 (예전 동작)
  assert.deepEqual(getDisplayYears(BASE_KEYS.map((k) => sem(Number(k[0]), k.slice(2) as 'spring' | 'fall'))), [1, 2, 3, 4]);
});

test('pickDefaultSlot: enrolled (last) → planned (first) → any course (last) → 1학년 1학기', () => {
  // 빈 계획 — 채운 기본 학기가 있어도 4학년 2학기가 아니라 1학년 1학기
  assert.deepEqual(pickDefaultSlot([]), { year: 1, term: 'spring' });
  assert.deepEqual(pickDefaultSlot(withBaseSemesters([])), { year: 1, term: 'spring' });
  // 빈 5학년 학기만 있는 계획도 1학년 1학기
  assert.deepEqual(pickDefaultSlot(withBaseSemesters([sem(5, 'spring')])), { year: 1, term: 'spring' });

  const plan = [
    sem(1, 'spring', [course('a', 'completed')]),
    sem(2, 'spring', [course('b', 'enrolled')]),
    sem(2, 'fall', [course('c', 'enrolled')]),
    sem(3, 'spring', [course('d', 'planned')]),
    sem(4, 'fall', [course('e', 'planned')]),
  ];
  assert.deepEqual(pickDefaultSlot(withBaseSemesters(plan)), { year: 2, term: 'fall' });
  assert.deepEqual(pickDefaultSlot(withBaseSemesters(plan.filter((s) => !s.courses.some((c) => c.status === 'enrolled')))), {
    year: 3,
    term: 'spring',
  });
  // 이수·미이수만 있으면 과목이 있는 마지막 학기 (그 뒤의 빈 학기가 아니라)
  const done = [sem(1, 'spring', [course('a', 'completed')]), sem(2, 'fall', [course('f', 'failed')]), sem(5, 'spring')];
  assert.deepEqual(pickDefaultSlot(withBaseSemesters(done)), { year: 2, term: 'fall' });
});

test('getYearMeta / yearHasCourses: a year without any course reads "아직 계획 없음" even when its semesters exist', () => {
  assert.equal(getYearMeta([]), '아직 계획 없음');
  assert.equal(getYearMeta([sem(1, 'spring'), sem(1, 'fall')]), '아직 계획 없음');
  assert.equal(yearHasCourses([sem(1, 'spring'), sem(1, 'fall')]), false);

  const year = [sem(2, 'spring', [course('a', 'enrolled', 3), course('b', 'planned', 2)]), sem(2, 'fall')];
  assert.equal(yearHasCourses(year), true);
  assert.equal(getYearMeta(year), '5학점 · 수강중 3 · 예정 2');
  assert.equal(getYearMeta([sem(3, 'spring', [course('c', 'completed', 3)]), sem(3, 'fall')]), '3학점 · 모두 이수');
});

test('pickDefaultSlot: a decided plan shows the current semester first when it is on screen', () => {
  const plan = [sem(2, 'fall', [course('c', 'enrolled')]), sem(5, 'spring', [course('d', 'planned')])];
  // 기본 학기면 비어 있어도 그 학기
  assert.deepEqual(pickDefaultSlot(withBaseSemesters(plan), { kind: 'semester', year: 4, term: 'fall' }), { year: 4, term: 'fall' });
  // 계획에 있는 5·6학년 학기
  assert.deepEqual(pickDefaultSlot(plan, { kind: 'semester', year: 5, term: 'spring' }), { year: 5, term: 'spring' });
  // 화면에 없는 학기(추가하지 않은 6학년) · 모든 학기 마침 · 정하지 않은 계획은 예전 규칙
  assert.deepEqual(pickDefaultSlot(withBaseSemesters(plan), { kind: 'semester', year: 6, term: 'fall' }), { year: 2, term: 'fall' });
  assert.deepEqual(pickDefaultSlot(withBaseSemesters(plan), { kind: 'done' }), { year: 2, term: 'fall' });
  assert.deepEqual(pickDefaultSlot(withBaseSemesters(plan), null), { year: 2, term: 'fall' });
});

test('getYearMeta / getSemesterState: 미이수 credits are left out of the total, 미이수 courses are counted', () => {
  const year = [
    sem(4, 'spring', [course('a', 'completed', 9), course('f', 'failed', 3)]),
    sem(4, 'fall', [course('b', 'enrolled', 10)]),
  ];
  assert.equal(getYearMeta(year), '19학점 · 수강중 10 · 미이수 1과목');
  assert.equal(getYearMeta([sem(1, 'spring', [course('a', 'completed', 3), course('f', 'failed', 3)])]), '3학점 · 미이수 1과목');
  assert.equal(getSemesterState([{ status: 'completed' }, { status: 'failed' }]), '미이수 있음');
});

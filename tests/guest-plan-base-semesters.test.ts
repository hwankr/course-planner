import assert from 'node:assert/strict';
import test, { before, beforeEach } from 'node:test';
import type { GuestPlan, GuestPlannedCourse, useGuestPlanStore as GuestPlanStore } from '../src/stores/guestPlanStore';

// 비회원 저장(localStorage 'guest-plans')을 흉내 낸다 — 스토어를 불러오기 전에 둔다
const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => void memory.set(key, String(value)),
    removeItem: (key: string) => void memory.delete(key),
    clear: () => memory.clear(),
    key: (index: number) => Array.from(memory.keys())[index] ?? null,
    get length() {
      return memory.size;
    },
  },
});

// persist 는 스토어를 만들 때 저장소를 잡으므로, 위의 localStorage 를 둔 뒤에 불러온다
let useGuestPlanStore: typeof GuestPlanStore;
before(async () => {
  ({ useGuestPlanStore } = await import('../src/stores/guestPlanStore'));
});

const course = (id: string, status: GuestPlannedCourse['status'] = 'planned'): GuestPlannedCourse => ({
  id,
  code: id.toUpperCase(),
  name: `과목 ${id}`,
  credits: 3,
  status,
});
const keys = (plan: GuestPlan | null) => (plan?.semesters ?? []).map((s) => `${s.year}-${s.term}`);
/** 새로고침 뒤에 읽힐 저장 값 */
const saved = (): GuestPlan | null => {
  const raw = memory.get('guest-plans');
  return raw ? (JSON.parse(raw) as { state: { plan: GuestPlan | null } }).state.plan : null;
};

const PLAN_ID = 'guest-plan-test';

function start(semesters: GuestPlan['semesters']) {
  useGuestPlanStore.setState({ plan: { id: PLAN_ID, semesters } });
}

beforeEach(() => {
  memory.clear();
  useGuestPlanStore.setState({ plan: null });
});

test('addCourse into a semester that is not stored yet (an empty base semester) creates it and saves the course', () => {
  start([]);
  useGuestPlanStore.getState().addCourse(PLAN_ID, 2, 'fall', course('c1'));

  const plan = useGuestPlanStore.getState().plan;
  assert.deepEqual(keys(plan), ['2-fall']);
  assert.deepEqual(plan?.semesters[0].courses.map((c) => c.id), ['c1']);
  // 새로고침 뒤에도 남는다
  assert.deepEqual(saved()?.semesters.map((s) => [s.year, s.term, s.courses.map((c) => c.id)]), [[2, 'fall', ['c1']]]);
});

test('addCourse keeps the semesters in term order when it creates one', () => {
  start([
    { year: 1, term: 'spring', courses: [course('a')] },
    { year: 4, term: 'fall', courses: [course('b')] },
  ]);
  useGuestPlanStore.getState().addCourse(PLAN_ID, 3, 'spring', course('c'));
  useGuestPlanStore.getState().addCourse(PLAN_ID, 1, 'fall', course('d'));
  assert.deepEqual(keys(useGuestPlanStore.getState().plan), ['1-spring', '1-fall', '3-spring', '4-fall']);
  assert.deepEqual(keys(saved()), ['1-spring', '1-fall', '3-spring', '4-fall']);
});

test('addCourse into an existing semester appends without creating another one, and skips a course already in the plan', () => {
  start([{ year: 1, term: 'spring', courses: [course('a')] }]);
  useGuestPlanStore.getState().addCourse(PLAN_ID, 1, 'spring', course('b'));
  useGuestPlanStore.getState().addCourse(PLAN_ID, 2, 'spring', course('a'));
  const plan = useGuestPlanStore.getState().plan;
  assert.deepEqual(keys(plan), ['1-spring']);
  assert.deepEqual(plan?.semesters[0].courses.map((c) => c.id), ['a', 'b']);
});

test('moveCourse into a semester that is not stored yet creates it and moves the course (count unchanged)', () => {
  start([{ year: 1, term: 'spring', courses: [course('a', 'completed'), course('b')] }]);
  useGuestPlanStore.getState().moveCourse(PLAN_ID, 1, 'spring', 4, 'fall', 'a');

  const plan = useGuestPlanStore.getState().plan;
  assert.deepEqual(keys(plan), ['1-spring', '4-fall']);
  assert.deepEqual(plan?.semesters[0].courses.map((c) => c.id), ['b']);
  assert.deepEqual(plan?.semesters[1].courses, [course('a', 'completed')]);
  assert.equal(plan?.semesters.flatMap((s) => s.courses).length, 2);
  assert.deepEqual(saved()?.semesters.map((s) => [s.year, s.term, s.courses.map((c) => c.id)]), [
    [1, 'spring', ['b']],
    [4, 'fall', ['a']],
  ]);
});

test('moveCourse keeps term order when the destination comes before the source', () => {
  start([{ year: 3, term: 'fall', courses: [course('a')] }]);
  useGuestPlanStore.getState().moveCourse(PLAN_ID, 3, 'fall', 2, 'spring', 'a');
  assert.deepEqual(keys(useGuestPlanStore.getState().plan), ['2-spring', '3-fall']);
});

test('moveCourse of a course that is not in the source creates nothing', () => {
  start([{ year: 1, term: 'spring', courses: [course('a')] }]);
  useGuestPlanStore.getState().moveCourse(PLAN_ID, 1, 'spring', 2, 'fall', 'missing');
  assert.deepEqual(keys(useGuestPlanStore.getState().plan), ['1-spring']);
});

test('resetPlan removes every stored semester (base semesters come back empty on screen)', () => {
  start([
    { year: 1, term: 'spring', courses: [course('a')] },
    { year: 5, term: 'spring', courses: [] },
  ]);
  useGuestPlanStore.getState().resetPlan();
  assert.deepEqual(useGuestPlanStore.getState().plan?.semesters, []);
  assert.deepEqual(saved()?.semesters, []);
});

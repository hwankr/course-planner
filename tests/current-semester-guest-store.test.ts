import assert from 'node:assert/strict';
import test, { before, beforeEach } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { GuestPlan, useGuestPlanStore as GuestPlanStore, readPersistedGuestPlan as ReadPersisted } from '../src/stores/guestPlanStore';
import type { usePlanStore as PlanStore } from '../src/stores/planStore';
import type { setGuestCurrentSemester as SetGuest } from '../src/hooks/usePlans';
import type { CurrentSemester } from '../src/types';

// 비회원 계획(guest-plans): 수강 중인 학기 저장 · 복원, 예전 저장분 읽기, 넣기 · 옮기기 · 상태 변경, 초기화 뒤 값 유지.
// localStorage 를 흉내 낸다 — 스토어를 불러오기 전에 둔다(persist 는 스토어를 만들 때 바로 수화한다).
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

type Course = GuestPlan['semesters'][number]['courses'][number];
const course = (id: string, status: Course['status'] = 'planned', extra: Partial<Course> = {}): Course => ({
  id, code: id.toUpperCase(), name: `과목 ${id}`, credits: 3, category: 'major_required', status, ...extra,
});
const NOW: CurrentSemester = { kind: 'semester', year: 2, term: 'spring' };
const basePlan = (currentSemester?: CurrentSemester): GuestPlan => ({
  id: 'guest-plan-1',
  semesters: [
    { year: 1, term: 'spring', courses: [course('a', 'completed'), course('b', 'failed')] },
    { year: 2, term: 'spring', courses: [course('c', 'enrolled')] },
    { year: 3, term: 'spring', courses: [course('d', 'planned')] },
  ],
  ...(currentSemester ? { currentSemester } : {}),
});
const currentRaw = (plan: unknown) => JSON.stringify({ state: { plan }, version: 0 });
const stored = () => (JSON.parse(memory.get('guest-plans') ?? 'null') as { state: { plan: GuestPlan | null } } | null)?.state.plan ?? null;

let useGuestPlanStore: typeof GuestPlanStore;
let readPersistedGuestPlan: typeof ReadPersisted;
let usePlanStore: typeof PlanStore;
let setGuestCurrentSemester: typeof SetGuest;
before(async () => {
  ({ useGuestPlanStore, readPersistedGuestPlan } = await import('../src/stores/guestPlanStore'));
  ({ usePlanStore } = await import('../src/stores/planStore'));
  ({ setGuestCurrentSemester } = await import('../src/hooks/usePlans'));
});

/** 새로고침을 흉내 낸다: 스토어를 비운 뒤 저장값 raw 를 두고 다시 수화한다 */
async function reopen(raw: string | null) {
  useGuestPlanStore.setState({ plan: null, _hasHydrated: false });
  if (raw === null) memory.delete('guest-plans');
  else memory.set('guest-plans', raw);
  await useGuestPlanStore.persist.rehydrate();
}
const guest = () => useGuestPlanStore.getState();
const find = (id: string) => {
  for (const s of guest().plan?.semesters ?? []) {
    const found = s.courses.find((c) => c.id === id);
    if (found) return { slot: `${s.year}-${s.term}`, course: found };
  }
  return null;
};

beforeEach(async () => {
  await reopen(currentRaw(basePlan()));
  usePlanStore.getState().setActivePlan(null);
});

test('choosing a value recomputes the guest plan, is saved in guest-plans and survives a reload', async () => {
  // 모든 과목이 이미 그 자리의 상태라 status 가 바뀐 과목은 없다 (예전 'failed' 과목에 미이수 표시만 붙는다)
  assert.equal(guest().setCurrentSemester('guest-plan-1', NOW), 0);
  const expected: GuestPlan = {
    id: 'guest-plan-1',
    currentSemester: NOW,
    semesters: [
      { year: 1, term: 'spring', courses: [course('a', 'completed'), course('b', 'failed', { noCredit: true })] },
      { year: 2, term: 'spring', courses: [course('c', 'enrolled')] },
      { year: 3, term: 'spring', courses: [course('d', 'planned')] },
    ],
  };
  assert.deepEqual(guest().plan, expected);
  assert.deepEqual(stored(), expected);

  await reopen(memory.get('guest-plans')!);
  assert.deepEqual(guest().plan, expected);

  // 앞 학기로 바꿔도 미이수 표시를 기억하고, 다시 고르면 돌아온다
  assert.equal(guest().setCurrentSemester('guest-plan-1', { kind: 'semester', year: 1, term: 'spring' }), 3);
  assert.deepEqual(find('b')?.course, course('b', 'enrolled', { noCredit: true }));
  guest().setCurrentSemester('guest-plan-1', NOW);
  assert.deepEqual(guest().plan, expected);
});

test('an invalid value changes nothing', () => {
  const before = JSON.stringify(guest().plan);
  assert.equal(guest().setCurrentSemester('guest-plan-1', { kind: 'semester', year: 0, term: 'spring' } as CurrentSemester), 0);
  assert.equal(JSON.stringify(guest().plan), before);
});

test('older saves without a value, and the older plans[] format, read as not chosen', async () => {
  await reopen(currentRaw(basePlan()));
  assert.equal(guest().plan?.currentSemester, undefined);
  assert.equal(memory.get('guest-plans'), currentRaw(basePlan()), 'the saved string does not change');

  const legacy = { id: 'guest-plan-old', name: '이전 계획', status: 'active', semesters: basePlan().semesters };
  await reopen(JSON.stringify({ state: { plans: [legacy], activePlanId: legacy.id }, version: 0 }));
  assert.deepEqual(guest().plan, { id: 'guest-plan-old', semesters: basePlan().semesters });
  assert.equal('currentSemester' in guest().plan!, false);

  // 지금 형식은 새 필드를 떨어뜨리지 않는다
  const withValue = { ...basePlan(NOW), semesters: [{ year: 1, term: 'spring', courses: [course('b', 'failed', { noCredit: true })] }] };
  assert.deepEqual(readPersistedGuestPlan({ plan: withValue }), withValue);
});

test('decided plan: adding follows the slot, ignoring the status passed in', () => {
  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().addCourse('guest-plan-1', 1, 'fall', course('p1', 'planned'));
  guest().addCourse('guest-plan-1', 2, 'spring', course('p2', 'planned'));
  guest().addCourse('guest-plan-1', 4, 'fall', course('p3', 'completed'));
  assert.deepEqual([find('p1')?.course.status, find('p2')?.course.status, find('p3')?.course.status], ['completed', 'enrolled', 'planned']);
  assert.deepEqual(stored()?.semesters.find((s) => s.year === 1 && s.term === 'fall')?.courses, [course('p1', 'completed')]);
});

test('undecided plan: adding keeps planned and moving keeps the status, as before', () => {
  guest().addCourse('guest-plan-1', 4, 'fall', course('p1', 'planned'));
  assert.deepEqual(find('p1')?.course, course('p1', 'planned'));
  guest().moveCourse('guest-plan-1', 1, 'spring', 4, 'spring', 'a');
  assert.deepEqual(find('a'), { slot: '4-spring', course: course('a', 'completed') });
  guest().moveCourse('guest-plan-1', 1, 'spring', 3, 'spring', 'b');
  assert.deepEqual(find('b')?.course, course('b', 'failed'));
});

test('undecided plan: moving keeps the status and removes a leftover noCredit (also in guest-plans); inside one semester nothing changes', async () => {
  const leftover = basePlan();
  leftover.semesters[0].courses[1] = course('b', 'failed', { noCredit: true });
  await reopen(currentRaw(leftover));
  guest().moveCourse('guest-plan-1', 1, 'spring', 1, 'spring', 'b');
  assert.deepEqual(find('b')?.course, course('b', 'failed', { noCredit: true }));
  guest().moveCourse('guest-plan-1', 1, 'spring', 3, 'fall', 'b');
  assert.deepEqual(find('b'), { slot: '3-fall', course: course('b', 'failed') });
  const saved = stored()?.semesters.find((s) => s.year === 3 && s.term === 'fall')?.courses;
  assert.deepEqual(saved, [course('b', 'failed')]);
  assert.equal(guest().plan?.currentSemester, undefined);
});

test('decided plan: moving takes the destination status and clears noCredit; inside one semester nothing changes', () => {
  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().moveCourse('guest-plan-1', 1, 'spring', 1, 'spring', 'b');
  assert.deepEqual(find('b')?.course, course('b', 'failed', { noCredit: true }));
  guest().moveCourse('guest-plan-1', 1, 'spring', 3, 'fall', 'b');
  assert.deepEqual(find('b'), { slot: '3-fall', course: course('b', 'planned') });
  guest().moveCourse('guest-plan-1', 3, 'spring', 2, 'spring', 'd');
  assert.equal(find('d')?.course.status, 'enrolled');
  guest().moveCourse('guest-plan-1', 2, 'spring', 1, 'fall', 'c');
  assert.equal(find('c')?.course.status, 'completed');
});

test('status changes: decided plans take only completed/failed for past courses; undecided plans take all four', () => {
  // 고르지 않은 계획: 'failed' 여도 미이수 표시를 저장하지 않는다
  guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'failed');
  assert.deepEqual(find('d')?.course, course('d', 'failed'));
  guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'completed');
  assert.deepEqual(find('d')?.course, course('d', 'completed'));

  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'failed');
  assert.deepEqual(find('a')?.course, course('a', 'failed', { noCredit: true }));
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed');
  assert.deepEqual(find('a')?.course, course('a', 'completed'));
  const before = JSON.stringify(guest().plan);
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'planned');
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'completed');
  guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'failed');
  assert.equal(JSON.stringify(guest().plan), before, 'requests outside the rule are ignored');
});

test('reset, clear and remove semester keep the value; clearing everything drops the plan', () => {
  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().removeSemester('guest-plan-1', 2, 'spring');
  guest().clearSemester('guest-plan-1', 1, 'spring');
  assert.deepEqual(guest().plan?.currentSemester, NOW);
  guest().resetPlan();
  assert.deepEqual(guest().plan, { id: 'guest-plan-1', semesters: [], currentSemester: NOW });
  assert.deepEqual(stored(), { id: 'guest-plan-1', semesters: [], currentSemester: NOW });
  guest().clearAll();
  assert.equal(guest().plan, null);
});

test('the guest hook path updates the guest plan and the planner store, counts changes, and skips the same value', () => {
  const plan = guest().plan!;
  usePlanStore.getState().setActivePlan({
    id: plan.id,
    semesters: plan.semesters.map((s) => ({ ...s, courses: s.courses.map((c) => ({ ...c })) })),
  });
  assert.deepEqual(setGuestCurrentSemester({ planId: plan.id, value: { kind: 'done' } }), { changed: 2, unchanged: false });
  assert.deepEqual(guest().plan?.currentSemester, { kind: 'done' });
  assert.deepEqual(usePlanStore.getState().activePlan?.currentSemester, { kind: 'done' });
  assert.deepEqual(
    usePlanStore.getState().activePlan?.semesters.map((s) => s.courses.map((c) => `${c.id}:${c.status}${c.noCredit ? '+nc' : ''}`)),
    [['a:completed', 'b:failed+nc'], ['c:completed'], ['d:completed']]
  );
  assert.deepEqual(setGuestCurrentSemester({ planId: plan.id, value: { kind: 'done' } }), { changed: 0, unchanged: true });
  assert.throws(() => setGuestCurrentSemester({ planId: plan.id, value: { kind: 'semester', year: 1 } as unknown as CurrentSemester }), /올바르지 않아요/);
});

// ============================================
// D3 보완 · F5 — 비회원 계획
// ============================================

const guestMarks = () => (guest().plan?.semesters ?? []).flatMap((s) => s.courses.filter((c) => 'noCredit' in c).map((c) => c.id));

test('guest first choice looks at status only; a decided guest plan keeps honouring noCredit; leftover marks go on status change', async () => {
  const legacy = basePlan();
  legacy.semesters[0].courses[1] = course('b', 'completed', { noCredit: true });
  legacy.semesters[2].courses[0] = course('d', 'planned', { noCredit: true });
  await reopen(currentRaw(legacy));
  guest().setCurrentSemester('guest-plan-1', { kind: 'done' });
  assert.deepEqual([find('b')?.course.status, find('d')?.course.status], ['completed', 'completed']);
  assert.deepEqual(guestMarks(), []);

  const decided = basePlan(NOW);
  decided.semesters[0].courses[1] = course('b', 'failed', { noCredit: true });
  decided.semesters[2].courses[0] = course('d', 'planned', { noCredit: true });
  await reopen(currentRaw(decided));
  guest().setCurrentSemester('guest-plan-1', { kind: 'done' });
  assert.deepEqual([find('b')?.course.status, find('d')?.course.status], ['failed', 'failed']);
  guest().setCurrentSemester('guest-plan-1', NOW);
  assert.deepEqual(guest().plan?.semesters, decided.semesters, 'NOW → done → NOW returns every status and mark');

  const leftover = basePlan();
  leftover.semesters[2].courses[0] = course('d', 'planned', { noCredit: true });
  await reopen(currentRaw(leftover));
  guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'enrolled');
  guest().addCourse('guest-plan-1', 1, 'fall', course('p', 'planned'));
  guest().moveCourse('guest-plan-1', 1, 'spring', 2, 'spring', 'b');
  assert.deepEqual(guestMarks(), [], 'undecided status change, add and move create no mark');
  assert.deepEqual(find('d')?.course, course('d', 'enrolled'));
});

test('a planId other than the current guest plan changes nothing (store and hook path)', () => {
  const before = JSON.stringify(guest().plan);
  assert.equal(guest().setCurrentSemester('other-plan', { kind: 'done' }), 0);
  assert.equal(JSON.stringify(guest().plan), before);

  const plan = guest().plan!;
  usePlanStore.getState().setActivePlan({ id: plan.id, semesters: structuredClone(plan.semesters) });
  const view = JSON.stringify(usePlanStore.getState().activePlan);
  assert.throws(() => setGuestCurrentSemester({ planId: 'other-plan', value: { kind: 'done' } }), /계획을 찾을 수 없어요/);
  assert.equal(JSON.stringify(guest().plan), before);
  assert.equal(JSON.stringify(usePlanStore.getState().activePlan), view);
  assert.equal(stored()?.currentSemester, undefined);

  // 비회원 계획이 없을 때도 같다
  useGuestPlanStore.setState({ plan: null });
  assert.throws(() => setGuestCurrentSemester({ planId: plan.id, value: { kind: 'done' } }), /계획을 찾을 수 없어요/);
  assert.equal(guest().plan, null);
});

test('guest: mutate and mutateAsync of useSetCurrentSemester do the same thing and never call the server', async (t) => {
  const [{ useGuestStore }, { useSetCurrentSemester }] = await Promise.all([
    import('../src/stores/guestStore'),
    import('../src/hooks/usePlans'),
  ]);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => assert.fail('a guest must not call the server'));
  useGuestStore.setState({ isGuest: true });
  const queryClient = new QueryClient();
  type Mutation = ReturnType<typeof useSetCurrentSemester>;
  let mutation!: Mutation;
  const Probe = ({ onRender }: { onRender: (value: Mutation) => void }) => {
    onRender(useSetCurrentSemester());
    return null;
  };
  // 서버 렌더에서 zustand 는 처음 상태 객체를 읽는다 — 렌더하는 동안만 그 객체를 비회원으로 둔다
  const initial = useGuestStore.getInitialState();
  initial.isGuest = true;
  try {
    renderToStaticMarkup(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe, { onRender: (value) => (mutation = value) })));
  } finally {
    initial.isGuest = false;
  }

  // 결과는 mutation 캐시에서 읽는다 (구독자가 없는 서버 렌더에서는 mutate 의 onSuccess 콜백이 불리지 않는다)
  const settled = async () => {
    const latest = () => queryClient.getMutationCache().getAll().at(-1)?.state;
    for (let i = 0; i < 50 && !['success', 'error'].includes(latest()?.status ?? ''); i++) await tick();
    const state = latest()!;
    return state.status === 'success' ? state.data : (state.error as Error).message;
  };
  const plan = guest().plan!;
  const rows: Array<[string, unknown, unknown]> = [];
  await mutation.mutateAsync({ planId: plan.id, value: NOW });
  rows.push(['mutateAsync', await settled(), guest().plan?.currentSemester]);
  mutation.mutate({ planId: plan.id, value: { kind: 'done' } });
  rows.push(['mutate', await settled(), guest().plan?.currentSemester]);
  // 다른 계획 ID: 둘 다 같은 오류, 아무것도 바뀌지 않음
  await assert.rejects(mutation.mutateAsync({ planId: 'other-plan', value: NOW }), /계획을 찾을 수 없어요/);
  rows.push(['mutateAsync other id', await settled(), guest().plan?.currentSemester]);
  mutation.mutate({ planId: 'other-plan', value: NOW });
  rows.push(['mutate other id', await settled(), guest().plan?.currentSemester]);

  assert.deepEqual(rows, [
    // 2학년 1학기는 저장된 상태와 같아 바뀌는 과목이 없다. 모든 학기 마침은 c · d 두 과목이 바뀐다
    ['mutateAsync', { changed: 0, unchanged: false }, NOW],
    ['mutate', { changed: 2, unchanged: false }, { kind: 'done' }],
    ['mutateAsync other id', '계획을 찾을 수 없어요.', { kind: 'done' }],
    ['mutate other id', '계획을 찾을 수 없어요.', { kind: 'done' }],
  ]);
  assert.equal(fetchMock.mock.callCount(), 0);
  useGuestStore.setState({ isGuest: false });
  queryClient.clear();
});

// ============================================
// 성적 (grade) — 비회원 계획
// ============================================

type Grade = import('../src/lib/grades').Grade;
const storedCourse = (id: string) => {
  for (const s of stored()?.semesters ?? []) {
    const found = s.courses.find((c) => c.id === id);
    if (found) return found;
  }
  return null;
};

test('guest: a grade is stored with its status (also in guest-plans), null removes the key, a mismatched or unknown grade changes nothing', () => {
  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'A+');
  assert.deepEqual(find('a')?.course, course('a', 'completed', { grade: 'A+' }));
  assert.deepEqual(storedCourse('a'), course('a', 'completed', { grade: 'A+' }));
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'b', 'failed', 'F');
  assert.deepEqual(storedCourse('b'), course('b', 'failed', { noCredit: true, grade: 'F' }));
  // 상태가 같고 성적만
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'B0');
  assert.equal(storedCourse('a')?.grade, 'B0');
  // null = 지움: 저장값에도 키가 없다
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', null);
  assert.equal('grade' in find('a')!.course, false);
  assert.equal('grade' in storedCourse('a')!, false);
  assert.doesNotMatch(JSON.stringify(stored()?.semesters[0].courses[0]), /grade/);

  const before = memory.get('guest-plans');
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'F');
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'b', 'failed', 'A+');
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'A' as Grade);
  // 앞 학기 과목: 같은 상태라 상태 규칙은 통과하지만 예정에는 성적을 넣지 않는다 (수강중 과목의 성적은 이제 받는다)
  guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'planned', 'A+');
  assert.equal(memory.get('guest-plans'), before, 'rejected grades change nothing');
  // 성적 없이 상태만: 저장된 성적은 그대로
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'b', 'completed');
  assert.deepEqual(storedCourse('b'), course('b', 'completed', { grade: 'F' }));
});

test('guest: moving and changing the current semester keep the grade; an undecided plan follows the same grade rule', async () => {
  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'A0');
  guest().moveCourse('guest-plan-1', 1, 'spring', 3, 'fall', 'a');
  assert.deepEqual(find('a'), { slot: '3-fall', course: course('a', 'planned', { grade: 'A0' }) });
  guest().setCurrentSemester('guest-plan-1', { kind: 'done' });
  assert.deepEqual(storedCourse('a'), course('a', 'completed', { grade: 'A0' }));

  await reopen(currentRaw(basePlan()));
  guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'completed', 'D+');
  assert.deepEqual(storedCourse('d'), course('d', 'completed', { grade: 'D+' }));
  guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'planned', 'D+');
  assert.deepEqual(storedCourse('d'), course('d', 'completed', { grade: 'D+' }));
  guest().moveCourse('guest-plan-1', 3, 'spring', 4, 'spring', 'd');
  assert.deepEqual(storedCourse('d'), course('d', 'completed', { grade: 'D+' }));
});

test('guest: saves are read as they are (old grade strings included); the planner view keeps only a listed grade', async (t) => {
  const [{ useGuestStore }, { useMyPlan }] = await Promise.all([import('../src/stores/guestStore'), import('../src/hooks/usePlans')]);
  const saved = basePlan(NOW);
  saved.semesters[0].courses = [
    course('a', 'completed', { grade: 'A+' }),
    course('b', 'failed', { noCredit: true, grade: 'A' as Grade }),
  ];
  saved.semesters[2].courses = [course('d', 'planned', { grade: 'B0' })];
  await reopen(currentRaw(saved));
  assert.deepEqual(guest().plan, saved, 'the stored grade strings are kept as they are');
  assert.deepEqual(readPersistedGuestPlan({ plan: saved }), saved);

  const fetchMock = t.mock.method(globalThis, 'fetch', async () => assert.fail('a guest must not call the server'));
  const queryClient = new QueryClient();
  type Data = ReturnType<typeof useMyPlan>['data'];
  let data: Data;
  const Probe = ({ onRender }: { onRender: (value: Data) => void }) => {
    onRender(useMyPlan().data);
    return null;
  };
  const initial = useGuestStore.getInitialState();
  initial.isGuest = true;
  try {
    renderToStaticMarkup(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe, { onRender: (value) => (data = value) })));
  } finally {
    initial.isGuest = false;
  }
  const courses = data!.semesters.flatMap((s) => s.courses.map((c) => c as unknown as Record<string, unknown>));
  // 목록에 있는 성적만 키로 둔다 (상태와 맞는지는 화면이 effectiveGrade 로 본다)
  assert.deepEqual(courses.map((c) => ['grade' in c, c.grade]), [[true, 'A+'], [false, undefined], [false, undefined], [true, 'B0']]);
  assert.equal(fetchMock.mock.callCount(), 0);
  queryClient.clear();
});

test('guest: useUpdateCourseStatus carries the grade to the guest plan and the planner store without calling the server', async (t) => {
  const [{ useGuestStore }, { useUpdateCourseStatus }] = await Promise.all([
    import('../src/stores/guestStore'),
    import('../src/hooks/useCourseStatus'),
  ]);
  guest().setCurrentSemester('guest-plan-1', NOW);
  const plan = guest().plan!;
  usePlanStore.getState().setActivePlan({ id: plan.id, currentSemester: NOW, semesters: structuredClone(plan.semesters) });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => assert.fail('a guest must not call the server'));
  const queryClient = new QueryClient();
  type Mutation = ReturnType<typeof useUpdateCourseStatus>;
  let mutation!: Mutation;
  const Probe = ({ onRender }: { onRender: (value: Mutation) => void }) => {
    onRender(useUpdateCourseStatus());
    return null;
  };
  const initial = useGuestStore.getInitialState();
  initial.isGuest = true;
  try {
    renderToStaticMarkup(createElement(QueryClientProvider, { client: queryClient }, createElement(Probe, { onRender: (value) => (mutation = value) })));
  } finally {
    initial.isGuest = false;
  }
  const planCourse = (id: string) => usePlanStore.getState().activePlan?.semesters.flatMap((s) => s.courses).find((c) => c.id === id);

  await mutation.mutateAsync({ planId: plan.id, year: 1, term: 'spring', courseId: 'a', status: 'failed', grade: 'NP' });
  assert.deepEqual(storedCourse('a'), course('a', 'failed', { noCredit: true, grade: 'NP' }));
  assert.deepEqual(planCourse('a'), course('a', 'failed', { noCredit: true, grade: 'NP' }));
  await mutation.mutateAsync({ planId: plan.id, year: 1, term: 'spring', courseId: 'a', status: 'completed', grade: null });
  assert.deepEqual(storedCourse('a'), course('a', 'completed'));
  assert.deepEqual(planCourse('a'), course('a', 'completed'));
  // 성적 없이 상태만: 둘 다 성적을 건드리지 않는다
  await mutation.mutateAsync({ planId: plan.id, year: 1, term: 'spring', courseId: 'b', status: 'failed', grade: 'F' });
  await mutation.mutateAsync({ planId: plan.id, year: 1, term: 'spring', courseId: 'b', status: 'completed' });
  assert.deepEqual(storedCourse('b'), course('b', 'completed', { grade: 'F' }));
  assert.deepEqual(planCourse('b'), course('b', 'completed', { grade: 'F' }));
  assert.equal(fetchMock.mock.callCount(), 0);
  queryClient.clear();
});

test('guest: a rejected or no-change status request does not touch the plan — no new plan object, no subscriber call, no guest-plans write', (t) => {
  const writes = t.mock.method(localStorage, 'setItem');
  let notified = 0;
  t.after(useGuestPlanStore.subscribe(() => void (notified += 1)));
  /** 요청마다: 계획 객체가 그대로이고, 구독 알림 0, 저장 쓰기 0 */
  const expectUntouched = (requests: Array<[string, () => void]>) => {
    const plan = guest().plan;
    const raw = memory.get('guest-plans');
    notified = 0;
    writes.mock.resetCalls();
    for (const [label, run] of requests) {
      run();
      assert.strictEqual(guest().plan, plan, `${label}: same plan object`);
      assert.equal(notified, 0, `${label}: no subscriber call`);
      assert.equal(writes.mock.callCount(), 0, `${label}: no storage write`);
    }
    assert.equal(memory.get('guest-plans'), raw);
  };

  // 고르지 않은 계획 (basePlan)
  expectUntouched([
    ['planned + grade', () => guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'planned', 'A+')],
    ['same status', () => guest().updateCourseStatus('guest-plan-1', 3, 'spring', 'd', 'planned')],
    ['clear a missing grade', () => guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'enrolled', null)],
  ]);

  // 정해진 계획 (2학년 1학기) — a 에 A+ 를 넣어 둔다
  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'A+');
  expectUntouched([
    // 거절: 상태와 맞지 않는 성적 · 목록에 없는 성적 · 상태 규칙이 거절(수강 중인 학기 · 지난 학기의 예정) · 없는 과목 · 없는 학기
    ['completed + F', () => guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'F')],
    ['unknown grade', () => guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'A' as Grade)],
    ['current semester', () => guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'completed', 'A+')],
    ['past course to planned', () => guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'planned')],
    ['missing course', () => guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'zz', 'completed', 'A+')],
    ['missing semester', () => guest().updateCourseStatus('guest-plan-1', 4, 'fall', 'a', 'completed', 'A+')],
    // 결과가 지금과 같음: 같은 상태 + 같은 성적 · 성적 없이 같은 상태 · 성적이 없는 과목의 지움
    ['same status and grade', () => guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'A+')],
    ['same status, grade kept', () => guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed')],
    ['clear a missing grade', () => guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'b', 'failed', null)],
  ]);

  // 대조: 실제로 바뀌는 요청은 한 번 알리고 한 번 쓴다
  const plan = guest().plan;
  notified = 0;
  writes.mock.resetCalls();
  guest().updateCourseStatus('guest-plan-1', 1, 'spring', 'a', 'completed', 'B0');
  assert.notStrictEqual(guest().plan, plan);
  assert.equal(notified, 1);
  assert.equal(writes.mock.callCount(), 1);
  assert.equal(storedCourse('a')?.grade, 'B0');
});

// ── 수강 중인 학기 과목의 성적 (current-semester-grade T1) ──────────────────

test('guest: a current-semester course takes a grade and stays enrolled; the mark follows the grade; it is saved and back after a reload', async () => {
  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'enrolled', 'A+');
  assert.deepEqual(storedCourse('c'), course('c', 'enrolled', { grade: 'A+' }));
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'enrolled', 'F');
  assert.deepEqual(storedCourse('c'), course('c', 'enrolled', { noCredit: true, grade: 'F' }));
  // 새로 고침: 저장값에서 그대로 돌아온다
  await reopen(memory.get('guest-plans')!);
  assert.deepEqual(find('c'), { slot: '2-spring', course: course('c', 'enrolled', { noCredit: true, grade: 'F' }) });
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'enrolled', 'P');
  assert.deepEqual(storedCourse('c'), course('c', 'enrolled', { grade: 'P' }));
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'enrolled', null);
  assert.deepEqual(storedCourse('c'), course('c', 'enrolled'));
  assert.doesNotMatch(JSON.stringify(stored()?.semesters[1]), /grade|noCredit/);
  // 상태는 바꿀 수 없다
  const raw = memory.get('guest-plans');
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'completed', 'A+');
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'failed', 'F');
  assert.equal(memory.get('guest-plans'), raw);
});

test('guest: moving the current semester on turns a graded enrolled course into its result, and back again', () => {
  guest().setCurrentSemester('guest-plan-1', NOW);
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'enrolled', 'NP');
  assert.equal(guest().setCurrentSemester('guest-plan-1', { kind: 'semester', year: 2, term: 'fall' }), 1);
  assert.deepEqual(storedCourse('c'), course('c', 'failed', { noCredit: true, grade: 'NP' }));
  guest().setCurrentSemester('guest-plan-1', NOW);
  assert.deepEqual(storedCourse('c'), course('c', 'enrolled', { noCredit: true, grade: 'NP' }));
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'enrolled', 'B+');
  guest().setCurrentSemester('guest-plan-1', { kind: 'done' });
  assert.deepEqual(storedCourse('c'), course('c', 'completed', { grade: 'B+' }));
});

test('guest undecided plan: an enrolled course takes a grade without a mark', () => {
  guest().updateCourseStatus('guest-plan-1', 2, 'spring', 'c', 'enrolled', 'F');
  assert.deepEqual(storedCourse('c'), course('c', 'enrolled', { grade: 'F' }));
});

import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePlanStore } from '../src/stores/planStore';
import { createCourseStatusMutationHandlers } from '../src/hooks/useCourseStatus';
import { createSetCurrentSemesterRunner, planKeys, useSetCurrentSemester } from '../src/hooks/usePlans';
import { graduationRequirementKeys } from '../src/hooks/useGraduationRequirements';
import { applyCurrentSemester } from '../src/lib/currentSemester';
import type { CurrentSemester, IPlan, Term } from '../src/types';

// 회원 화면의 스토어(planStore)와 훅: 수강 중인 학기가 정해진 계획에서 넣기 · 옮기기 · 상태 변경이 규칙을 따르고,
// 저장 실패 되돌림이 status · noCredit 을 조작 전 값으로 돌리는가. 정해지지 않은 계획은 예전과 같은가.

type Plan = NonNullable<ReturnType<typeof usePlanStore.getState>['activePlan']>;
type Course = Plan['semesters'][number]['courses'][number];
type Status = Course['status'];

const course = (id: string, status: Status = 'planned', extra: Partial<Course> = {}): Course => ({
  id, code: id.toUpperCase(), name: `과목 ${id}`, credits: 3, category: 'major_required', departmentId: 'd1', status, ...extra,
});
const NOW: CurrentSemester = { kind: 'semester', year: 2, term: 'spring' };

/** 1-1 이수 a · 미이수 b, 2-1 수강중 c, 3-1 예정 d */
function decidedPlan(currentSemester: CurrentSemester | null = NOW): Plan {
  return {
    id: 'member-plan',
    currentSemester,
    semesters: [
      { year: 1, term: 'spring', courses: [course('a', 'completed'), course('b', 'failed', { noCredit: true })] },
      { year: 2, term: 'spring', courses: [course('c', 'enrolled')] },
      { year: 3, term: 'spring', courses: [course('d', 'planned')] },
    ],
  };
}
/** 고르지 않은 계획 — 상태만 있고 미이수 표시가 없다 */
function undecidedPlan(): Plan {
  const plan = decidedPlan(null);
  plan.semesters[0].courses[1] = course('b', 'failed');
  return plan;
}
const store = () => usePlanStore.getState();
const find = (id: string) => {
  for (const s of store().activePlan?.semesters ?? []) {
    const found = s.courses.find((c) => c.id === id);
    if (found) return { slot: `${s.year}-${s.term}`, status: found.status, noCredit: found.noCredit, course: found };
  }
  return null;
};

afterEach(() => {
  store().setActivePlan(null);
});

test('decided plan: adding ignores the status passed in and follows the slot', () => {
  store().setActivePlan(decidedPlan());
  store().addCourseToSemester(1, 'fall', course('p1', 'planned'));
  store().addCourseToSemester(2, 'spring', course('p2', 'planned'));
  store().addCourseToSemester(4, 'fall', course('p3', 'completed'));
  assert.deepEqual([find('p1')?.status, find('p2')?.status, find('p3')?.status], ['completed', 'enrolled', 'planned']);
  assert.equal('noCredit' in find('p1')!.course, false);

  store().setActivePlan(decidedPlan({ kind: 'done' }));
  store().addCourseToSemester(6, 'fall', course('p4', 'planned'));
  assert.equal(find('p4')?.status, 'completed');
});

test('undecided plan: adding keeps the status passed in, as before', () => {
  store().setActivePlan(decidedPlan(null));
  store().addCourseToSemester(1, 'fall', course('p1', 'planned'));
  store().addCourseToSemester(4, 'fall', course('p2', 'completed'));
  assert.deepEqual(find('p1')?.course, course('p1', 'planned'));
  assert.equal(find('p2')?.status, 'completed');
});

test('a failed removal puts a no-credit course back as it was (the page re-adds the original course object)', () => {
  store().setActivePlan(decidedPlan());
  const original = find('b')!.course;
  store().removeCourseFromSemester(1, 'spring', 'b');
  store().addCourseToSemester(1, 'spring', original);
  assert.deepEqual(find('b')?.course, course('b', 'failed', { noCredit: true }));
});

test('decided plan: moving takes the destination status and clears noCredit; a failed move restores status and noCredit', () => {
  store().setActivePlan(decidedPlan());
  const sourceIndex = 1;
  store().moveCourse(1, 'spring', 3, 'spring', 'b');
  assert.deepEqual([find('b')?.slot, find('b')?.status, find('b')?.noCredit], ['3-spring', 'planned', undefined]);
  assert.equal('noCredit' in find('b')!.course, false);

  store().revertMoveCourse({ sourceYear: 1, sourceTerm: 'spring', sourceIndex, destYear: 3, destTerm: 'spring', courseId: 'b', createdDestSemester: false });
  assert.deepEqual(store().activePlan?.semesters[0].courses, [course('a', 'completed'), course('b', 'failed', { noCredit: true })]);

  // 수강 중인 학기로, 새 학기(저장되지 않은 기본 학기)로
  store().moveCourse(3, 'spring', 2, 'spring', 'd');
  assert.equal(find('d')?.status, 'enrolled');
  store().moveCourse(1, 'spring', 4, 'fall', 'a');
  assert.deepEqual([find('a')?.slot, find('a')?.status], ['4-fall', 'planned']);
  store().revertMoveCourse({ sourceYear: 1, sourceTerm: 'spring', sourceIndex: 0, destYear: 4, destTerm: 'fall', courseId: 'a', createdDestSemester: true });
  assert.deepEqual(find('a')?.course, course('a', 'completed'));
  assert.equal(store().activePlan?.semesters.some((s) => s.year === 4), false);
});

test('decided plan: a move inside the same semester changes nothing', () => {
  store().setActivePlan(decidedPlan());
  store().moveCourse(1, 'spring', 1, 'spring', 'b');
  assert.deepEqual(find('b')?.course, course('b', 'failed', { noCredit: true }));
});

test('undecided plan: moving keeps the status and removes a leftover noCredit; the revert returns the status without the mark', () => {
  store().setActivePlan(decidedPlan(null));
  // 같은 학기 안에서 자리만 바꾸는 요청은 옮김이 아니다 — 남은 표시도 그대로
  store().moveCourse(1, 'spring', 1, 'spring', 'b');
  assert.deepEqual(find('b')?.course, course('b', 'failed', { noCredit: true }));
  store().moveCourse(1, 'spring', 3, 'spring', 'b');
  assert.deepEqual(find('b')?.course, course('b', 'failed'));
  store().revertMoveCourse({ sourceYear: 1, sourceTerm: 'spring', sourceIndex: 1, destYear: 3, destTerm: 'spring', courseId: 'b', createdDestSemester: false });
  assert.deepEqual(store().activePlan?.semesters[0].courses, [course('a', 'completed'), course('b', 'failed')]);
});

test('undecided plan: reverting a move removes a mark the destination copy still has (status unchanged)', () => {
  store().setActivePlan(decidedPlan(null));
  store().moveCourse(1, 'spring', 3, 'spring', 'b');
  // 옮긴 뒤 화면 값이 표시가 남은 서버 값으로 바뀐 경우
  const plan = store().activePlan!;
  store().setActivePlan({
    ...plan,
    semesters: plan.semesters.map((s) => ({ ...s, courses: s.courses.map((c) => (c.id === 'b' ? { ...c, noCredit: true } : c)) })),
  });
  store().revertMoveCourse({ sourceYear: 1, sourceTerm: 'spring', sourceIndex: 1, destYear: 3, destTerm: 'spring', courseId: 'b', createdDestSemester: false });
  assert.deepEqual([find('b')?.slot, find('b')?.course], ['1-spring', course('b', 'failed')]);
});

test('decided plan: status changes only for past courses between completed and failed; others are ignored', () => {
  store().setActivePlan(decidedPlan());
  store().updateCourseStatus(1, 'spring', 'a', 'failed');
  assert.deepEqual(find('a')?.course, course('a', 'failed', { noCredit: true }));
  store().updateCourseStatus(1, 'spring', 'b', 'completed');
  assert.deepEqual(find('b')?.course, course('b', 'completed'));
  const before = JSON.stringify(store().activePlan);
  store().updateCourseStatus(1, 'spring', 'a', 'planned');
  store().updateCourseStatus(2, 'spring', 'c', 'completed');
  store().updateCourseStatus(3, 'spring', 'd', 'completed');
  assert.equal(JSON.stringify(store().activePlan), before);
});

test('undecided plan: all four statuses are taken and noCredit is never stored (a leftover one is removed)', () => {
  store().setActivePlan(decidedPlan(null));
  for (const status of ['failed', 'enrolled', 'completed', 'planned'] as Status[]) {
    store().updateCourseStatus(3, 'spring', 'd', status);
    assert.deepEqual(find('d')?.course, course('d', status), status);
  }
  // b 에 남아 있던 표시: 상태를 바꾸면 지운다
  store().updateCourseStatus(1, 'spring', 'b', 'completed');
  assert.deepEqual(find('b')?.course, course('b', 'completed'));
  store().updateCourseStatus(1, 'spring', 'b', 'failed');
  assert.deepEqual(find('b')?.course, course('b', 'failed'));
});

test('a failed status change restores status and noCredit (decided and undecided plans)', async () => {
  for (const current of [NOW, null]) {
    const queryClient = new QueryClient();
    const handlers = createCourseStatusMutationHandlers(queryClient);
    store().setActivePlan(decidedPlan(current));
    const input = { planId: 'member-plan', year: 1, term: 'spring' as Term, courseId: 'b', status: 'completed' as const };
    const context = await handlers.onMutate(input);
    assert.deepEqual(find('b')?.course, course('b', 'completed'));
    assert.equal(context.previousNoCredit, true);
    handlers.onError(new Error('400'), input, context);
    // 정해진 계획은 표시까지 돌린다. 고르지 않은 계획은 status 만 돌리고 표시를 두지 않는다
    assert.deepEqual(find('b')?.course, current ? course('b', 'failed', { noCredit: true }) : course('b', 'failed'), String(current?.kind));
    await handlers.onSettled(undefined, new Error('400'), input, context);
    queryClient.clear();
  }
});

test('a failed status change does not undo a move made in between in a decided plan', async () => {
  const queryClient = new QueryClient();
  const handlers = createCourseStatusMutationHandlers(queryClient);
  store().setActivePlan(decidedPlan());
  const input = { planId: 'member-plan', year: 1, term: 'spring' as Term, courseId: 'a', status: 'failed' as const };
  const context = await handlers.onMutate(input);
  store().moveCourse(1, 'spring', 3, 'spring', 'a');
  handlers.onError(new Error('400'), input, context);
  assert.deepEqual([find('a')?.slot, find('a')?.status, find('a')?.noCredit], ['3-spring', 'planned', undefined]);
  await handlers.onSettled(undefined, new Error('400'), input, context);
  queryClient.clear();
});

test('store setCurrentSemester recomputes, counts changed courses, and restores from a snapshot', () => {
  store().setActivePlan(decidedPlan(null));
  const firstSnapshot = store().snapshotCurrentSemester()!;
  assert.equal(store().setCurrentSemester({ kind: 'done' }), 2);
  assert.deepEqual(store().activePlan?.currentSemester, { kind: 'done' });
  assert.deepEqual([find('c')?.status, find('d')?.status, find('b')?.status], ['completed', 'completed', 'failed']);
  // 처음 고르기 실패 → 요청 전 상태와 "아직 고르지 않음" (고르지 않은 계획에는 미이수 표시를 남기지 않는다)
  store().restoreCurrentSemester(firstSnapshot);
  assert.deepEqual(store().activePlan, undecidedPlan());

  store().setActivePlan(decidedPlan());
  const snapshot = store().snapshotCurrentSemester()!;
  assert.equal(store().setCurrentSemester({ kind: 'semester', year: 1, term: 'spring' }), 3);
  assert.deepEqual([find('a')?.status, find('b')?.status, find('b')?.noCredit], ['enrolled', 'enrolled', true]);
  // 그 사이 넣은 과목은 남고, 예전 값의 규칙을 따른다
  store().addCourseToSemester(1, 'fall', course('new', 'planned'));
  store().restoreCurrentSemester(snapshot);
  assert.deepEqual(store().activePlan?.currentSemester, NOW);
  assert.deepEqual(store().activePlan?.semesters.map((s) => s.courses), [
    [course('a', 'completed'), course('b', 'failed', { noCredit: true })],
    [course('new', 'completed')],
    [course('c', 'enrolled')],
    [course('d', 'planned')],
  ]);
});

// ============================================
// useSetCurrentSemester (회원) — fetch 를 가짜로 바꿔 실제 API 를 부르지 않는다
// ============================================

function serverPlan(currentSemester: CurrentSemester): IPlan {
  return { _id: 'member-plan', currentSemester, semesters: [], user: 'u' } as unknown as IPlan;
}

test('member: optimistic update, PATCH body, server plan into the cache, progress invalidated, changed count returned', async (t) => {
  const queryClient = new QueryClient();
  const invalidate = t.mock.method(queryClient, 'invalidateQueries');
  const requests: Array<{ url: string; method?: string; body?: string }> = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({ url: String(input), method: init?.method, body: init?.body as string });
    // 응답이 오기 전 화면은 이미 바뀌어 있다
    assert.equal(find('c')?.status, 'completed');
    return new Response(JSON.stringify({ success: true, data: serverPlan({ kind: 'done' }) }), { status: 200 });
  });
  store().setActivePlan(decidedPlan());
  const run = createSetCurrentSemesterRunner(queryClient);

  const result = await run({ planId: 'member-plan', value: { kind: 'done' } });

  assert.deepEqual(result, { changed: 2, unchanged: false });
  assert.deepEqual(requests, [{ url: '/api/plans/member-plan/current-semester', method: 'PATCH', body: '{"kind":"done"}' }]);
  assert.deepEqual(queryClient.getQueryData(planKeys.detail('my')), serverPlan({ kind: 'done' }));
  assert.ok(invalidate.mock.calls.some((call) => JSON.stringify(call.arguments[0]) === JSON.stringify({ queryKey: graduationRequirementKeys.progress() })));
  queryClient.clear();
});

test('member: the same value is not sent', async (t) => {
  const queryClient = new QueryClient();
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => assert.fail('must not be sent'));
  store().setActivePlan(decidedPlan());
  const result = await createSetCurrentSemesterRunner(queryClient)({ planId: 'member-plan', value: { kind: 'semester', year: 2, term: 'spring' } });
  assert.deepEqual(result, { changed: 0, unchanged: true });
  assert.equal(fetchMock.mock.callCount(), 0);
  queryClient.clear();
});

test('member: a rejected save puts the value and every status back and reports the error', async (t) => {
  const queryClient = new QueryClient();
  t.mock.method(globalThis, 'fetch', async () =>
    new Response(JSON.stringify({ success: false, error: '수강 중인 학기가 올바르지 않아요.' }), { status: 400 })
  );
  for (const start of [decidedPlan(), undecidedPlan()]) {
    store().setActivePlan(structuredClone(start));
    await assert.rejects(
      createSetCurrentSemesterRunner(queryClient)({ planId: 'member-plan', value: { kind: 'semester', year: 1, term: 'spring' } }),
      /수강 중인 학기가 올바르지 않아요/
    );
    assert.deepEqual(store().activePlan, start);
  }
  queryClient.clear();
});

test('member: without the plan in the store the request is still sent and the change is counted from the cached plan', async (t) => {
  const queryClient = new QueryClient();
  const cached = {
    _id: 'member-plan',
    semesters: [{ year: 1, term: 'spring', courses: [{ course: 'x', status: 'planned' }, { course: 'y', status: 'completed' }] }],
  } as unknown as IPlan;
  queryClient.setQueryData(planKeys.detail('my'), cached);
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    new Response(JSON.stringify({ success: true, data: serverPlan({ kind: 'done' }) }), { status: 200 })
  );
  const result = await createSetCurrentSemesterRunner(queryClient)({ planId: 'member-plan', value: { kind: 'done' } });
  assert.deepEqual(result, { changed: 1, unchanged: false });
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(store().activePlan, null);
  queryClient.clear();
});

test('member: an invalid value is refused before anything changes', async (t) => {
  const queryClient = new QueryClient();
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => assert.fail('must not be sent'));
  store().setActivePlan(decidedPlan());
  await assert.rejects(
    createSetCurrentSemesterRunner(queryClient)({ planId: 'member-plan', value: { kind: 'semester', year: 9, term: 'spring' } as CurrentSemester }),
    /수강 중인 학기가 올바르지 않아요/
  );
  assert.equal(fetchMock.mock.callCount(), 0);
  assert.deepEqual(store().activePlan, decidedPlan());
  queryClient.clear();
});

// ============================================
// D3 보완 — 고르지 않은 계획에는 미이수 표시를 만들지 않는다 (planStore)
// ============================================

const marks = () => (store().activePlan?.semesters ?? []).flatMap((s) => s.courses.filter((c) => 'noCredit' in c).map((c) => c.id));

test('store first choice looks at status only; a decided plan keeps honouring noCredit; the round trip still holds', () => {
  // 예전 코드가 이수로 고친 과목(completed + 남은 표시)과 예정 과목의 남은 표시
  const legacy = decidedPlan(null);
  legacy.semesters[0].courses[1] = course('b', 'completed', { noCredit: true });
  legacy.semesters[2].courses[0] = course('d', 'planned', { noCredit: true });
  store().setActivePlan(legacy);
  store().setCurrentSemester({ kind: 'done' });
  assert.deepEqual([find('b')?.status, find('d')?.status], ['completed', 'completed']);
  assert.deepEqual(marks(), [], 'leftover marks are dropped on first choice');

  // 정해진 계획: 뒤 학기의 미이수 표시를 기억한다
  const decided = decidedPlan();
  decided.semesters[2].courses[0] = course('d', 'planned', { noCredit: true });
  store().setActivePlan(decided);
  store().setCurrentSemester({ kind: 'done' });
  assert.deepEqual([find('b')?.status, find('d')?.status], ['failed', 'failed']);
  store().setCurrentSemester({ kind: 'semester', year: 1, term: 'spring' });
  store().setCurrentSemester(NOW);
  assert.deepEqual(store().activePlan?.semesters, decided.semesters, 'NOW → done → 1-1 → NOW returns every status and mark');
});

test('undecided plan: adding and moving do not create marks', () => {
  store().setActivePlan(undecidedPlan());
  store().addCourseToSemester(1, 'fall', course('p', 'planned'));
  store().moveCourse(1, 'spring', 3, 'spring', 'b');
  store().revertMoveCourse({ sourceYear: 1, sourceTerm: 'spring', sourceIndex: 1, destYear: 3, destTerm: 'spring', courseId: 'b', createdDestSemester: false });
  store().revertAddCourse(1, 'fall', 'p', true);
  assert.deepEqual(store().activePlan, undecidedPlan());
  assert.deepEqual(marks(), []);
});

test('a failed first choice leaves no mark anywhere, also on courses changed, added or moved while it was pending', async () => {
  store().setActivePlan(undecidedPlan());
  const snapshot = store().snapshotCurrentSemester()!;
  store().setCurrentSemester({ kind: 'done' });
  // 대기 중 조작: 지난 학기 과목을 미이수로, 새 과목 넣기, 과목 옮기기 (정해진 계획의 규칙을 따른다)
  const queryClient = new QueryClient();
  const handlers = createCourseStatusMutationHandlers(queryClient);
  const input = { planId: 'member-plan', year: 1, term: 'spring' as Term, courseId: 'a', status: 'failed' as const };
  const context = await handlers.onMutate(input);
  store().addCourseToSemester(1, 'fall', course('new', 'planned'));
  store().moveCourse(3, 'spring', 1, 'fall', 'd');
  assert.deepEqual([find('a')?.course.noCredit, find('b')?.course.noCredit], [true, true]);

  store().restoreCurrentSemester(snapshot);
  assert.equal(store().activePlan?.currentSemester, null);
  assert.deepEqual(marks(), []);
  assert.deepEqual([find('a')?.status, find('b')?.status, find('c')?.status], ['completed', 'failed', 'enrolled']);
  // 그 뒤 상태 변경도 실패하면: 고르지 않은 계획이라 status 만 돌리고 표시는 만들지 않는다
  handlers.onError(new Error('400'), input, context);
  assert.deepEqual(find('a')?.course, course('a', 'completed'));
  assert.deepEqual(marks(), []);
  await handlers.onSettled(undefined, new Error('400'), input, context);
  queryClient.clear();
});

// ============================================
// F4 — 한 계획의 "수강 중인 학기" 요청은 차례로 처리한다
// ============================================

const ONE: CurrentSemester = { kind: 'semester', year: 1, term: 'spring' };
const DONE: CurrentSemester = { kind: 'done' };
/** 값마다 decidedPlan 과목의 상태 — 손으로 적은 값 */
const EXPECTED: Record<string, string[]> = {
  now: ['a:completed', 'b:failed+nc', 'c:enrolled', 'd:planned'],
  one: ['a:enrolled', 'b:enrolled+nc', 'c:planned', 'd:planned'],
  done: ['a:completed', 'b:failed+nc', 'c:completed', 'd:completed'],
};
const shown = () => (store().activePlan?.semesters ?? []).flatMap((s) => s.courses.map((c) => `${c.id}:${c.status}${c.noCredit ? '+nc' : ''}`));

/** 응답을 손으로 내보내는 가짜 서버. server = 마지막으로 저장에 성공한 값 */
function controlledServer(t: import('node:test').TestContext) {
  const state = {
    sent: [] as Array<{ value: CurrentSemester; respond(ok: boolean): void }>,
    server: null as CurrentSemester | null,
  };
  t.mock.method(globalThis, 'fetch', (_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((resolve) => {
      const value = JSON.parse(String(init?.body)) as CurrentSemester;
      state.sent.push({
        value,
        respond: (ok) => {
          if (ok) state.server = value;
          resolve(ok
            ? new Response(JSON.stringify({ success: true, data: serverPlan(value) }), { status: 200 })
            : new Response(JSON.stringify({ success: false, error: '가짜 실패' }), { status: 500 }));
        },
      });
    })
  );
  return state;
}
async function until(check: () => boolean) {
  for (let i = 0; i < 50 && !check(); i++) await tick();
  assert.ok(check(), 'timed out');
}
const outcome = (promise: Promise<unknown>) => promise.then(() => 'ok', () => 'fail');

test('A then B: B is sent after A settles, and screen, store, cache and server end on the right value (table)', async (t) => {
  const server = controlledServer(t);
  // [A 성공?, B 성공?, 끝 값]
  const table: Array<[boolean, boolean, CurrentSemester, string]> = [
    [true, true, DONE, 'done'],
    [false, true, DONE, 'done'],
    [true, false, ONE, 'one'],
    [false, false, NOW, 'now'],
  ];
  for (const [aOk, bOk, expected, key] of table) {
    const label = `A ${aOk ? 'ok' : 'fail'} / B ${bOk ? 'ok' : 'fail'}`;
    server.sent.length = 0;
    server.server = null;
    const queryClient = new QueryClient();
    store().setActivePlan(decidedPlan());
    const run = createSetCurrentSemesterRunner(queryClient);

    const a = outcome(run({ planId: 'member-plan', value: ONE }));
    const b = outcome(run({ planId: 'member-plan', value: DONE }));
    await until(() => server.sent.length === 1);
    assert.deepEqual(store().activePlan?.currentSemester, ONE, `${label}: A is shown while it is pending`);
    await tick();
    assert.equal(server.sent.length, 1, `${label}: B waits for A`);

    server.sent[0].respond(aOk);
    assert.equal(await a, aOk ? 'ok' : 'fail');
    await until(() => server.sent.length === 2);
    assert.deepEqual(server.sent.map((s) => s.value), [ONE, DONE]);
    server.sent[1].respond(bOk);
    assert.equal(await b, bOk ? 'ok' : 'fail');

    assert.deepEqual(store().activePlan?.currentSemester, expected, `${label}: store`);
    assert.deepEqual(shown(), EXPECTED[key], `${label}: screen`);
    const cached = queryClient.getQueryData<IPlan>(planKeys.detail('my'));
    assert.deepEqual(cached?.currentSemester ?? NOW, expected, `${label}: cache`);
    assert.deepEqual(server.server ?? NOW, expected, `${label}: server`);
    queryClient.clear();
  }
});

test('choosing the same value again while it is pending sends nothing more; a different value in between is still sent', async (t) => {
  const server = controlledServer(t);
  const queryClient = new QueryClient();
  store().setActivePlan(decidedPlan());
  const run = createSetCurrentSemesterRunner(queryClient);

  // 같은 값 두 번: 요청 하나. 뒤 호출은 앞 요청이 성공하면 "이미 같은 값"
  const first = run({ planId: 'member-plan', value: DONE });
  const again = run({ planId: 'member-plan', value: DONE });
  await until(() => server.sent.length === 1);
  server.sent[0].respond(true);
  assert.deepEqual(await first, { changed: 2, unchanged: false });
  assert.deepEqual(await again, { changed: 0, unchanged: true });
  await tick();
  assert.equal(server.sent.length, 1);

  // 대기 중인 값이 실패하면 다시 고른 호출도 같은 오류로 끝난다
  const failing = outcome(run({ planId: 'member-plan', value: ONE }));
  const failingAgain = run({ planId: 'member-plan', value: ONE });
  await until(() => server.sent.length === 2);
  server.sent[1].respond(false);
  assert.equal(await failing, 'fail');
  await assert.rejects(failingAgain, /가짜 실패/);
  assert.deepEqual(store().activePlan?.currentSemester, DONE);

  // A → B → A: 마지막 A 는 B 뒤에 다시 보낸다
  const x = run({ planId: 'member-plan', value: ONE });
  const y = run({ planId: 'member-plan', value: NOW });
  const z = run({ planId: 'member-plan', value: ONE });
  for (let n = 3; n <= 5; n++) {
    await until(() => server.sent.length === n);
    server.sent[n - 1].respond(true);
  }
  await Promise.all([x, y, z]);
  assert.deepEqual(server.sent.slice(2).map((s) => s.value), [ONE, NOW, ONE]);
  assert.deepEqual(store().activePlan?.currentSemester, ONE);
  assert.deepEqual(shown(), EXPECTED.one);
  assert.deepEqual(queryClient.getQueryData<IPlan>(planKeys.detail('my'))?.currentSemester, ONE);
  queryClient.clear();
});

// ============================================
// T3-fix2 G1 — 같은 QueryClient 의 훅은 한 실행기(계획별 대기열)를 같이 쓴다
// ============================================

type Mutation = ReturnType<typeof useSetCurrentSemester>;
function HookProbe({ onRender }: { onRender: (value: Mutation) => void }) {
  onRender(useSetCurrentSemester());
  return null;
}
/** 학기 선택 화면을 한 번 띄운다(서버 렌더). 내렸다 다시 띄우면 = 다시 부르기 */
function mount(client: QueryClient): Mutation {
  let mutation: Mutation | null = null;
  renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(HookProbe, { onRender: (value) => (mutation = value) })));
  return mutation!;
}

test('member: a remounted hook waits for the pending request of the same plan (A pending → remount → B waits → A fail → B ok)', async (t) => {
  const server = controlledServer(t);
  const queryClient = new QueryClient();
  store().setActivePlan(decidedPlan());

  const a = outcome(mount(queryClient).mutateAsync({ planId: 'member-plan', value: ONE }));
  await until(() => server.sent.length === 1);
  const b = outcome(mount(queryClient).mutateAsync({ planId: 'member-plan', value: DONE }));
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(server.sent.length, 1, 'B from the new mount waits for A');

  server.sent[0].respond(false);
  assert.equal(await a, 'fail');
  await until(() => server.sent.length === 2);
  server.sent[1].respond(true);
  assert.equal(await b, 'ok');

  assert.deepEqual(server.sent.map((s) => s.value), [ONE, DONE]);
  assert.deepEqual(store().activePlan?.currentSemester, DONE);
  assert.deepEqual(shown(), EXPECTED.done);
  assert.deepEqual(queryClient.getQueryData<IPlan>(planKeys.detail('my'))?.currentSemester, DONE);
  queryClient.clear();
});

test('member: re-selecting the pending value on a remounted hook sends nothing more and ends with it (fail and ok)', async (t) => {
  const server = controlledServer(t);
  for (const ok of [false, true]) {
    server.sent.length = 0;
    const queryClient = new QueryClient();
    store().setActivePlan(decidedPlan());

    const first = outcome(mount(queryClient).mutateAsync({ planId: 'member-plan', value: ONE }));
    await until(() => server.sent.length === 1);
    let againSettled = false;
    const again = mount(queryClient).mutateAsync({ planId: 'member-plan', value: ONE });
    const againOutcome = outcome(again).then((value) => {
      againSettled = true;
      return value;
    });
    for (let i = 0; i < 5; i++) await tick();
    assert.equal(againSettled, false, `${ok}: the re-selection waits for the pending request`);

    server.sent[0].respond(ok);
    assert.equal(await first, ok ? 'ok' : 'fail');
    assert.equal(await againOutcome, ok ? 'ok' : 'fail');
    if (ok) assert.deepEqual(await again, { changed: 0, unchanged: true });
    await tick();
    assert.equal(server.sent.length, 1, `${ok}: one request`);
    const expected: CurrentSemester = ok ? ONE : NOW;
    assert.deepEqual(store().activePlan?.currentSemester, expected, `${ok}: store`);
    assert.deepEqual(queryClient.getQueryData<IPlan>(planKeys.detail('my'))?.currentSemester ?? NOW, expected, `${ok}: cache`);
    queryClient.clear();
  }
});

test('member: hooks on different QueryClients do not share a queue, and createSetCurrentSemesterRunner still makes a new one', async (t) => {
  const server = controlledServer(t);
  const first = new QueryClient();
  const second = new QueryClient();
  store().setActivePlan(decidedPlan());

  const a = outcome(mount(first).mutateAsync({ planId: 'member-plan', value: ONE }));
  await until(() => server.sent.length === 1);
  const b = outcome(mount(second).mutateAsync({ planId: 'member-plan', value: DONE }));
  await until(() => server.sent.length === 2);
  const c = outcome(createSetCurrentSemesterRunner(first)({ planId: 'member-plan', value: NOW }));
  await until(() => server.sent.length === 3);
  for (const sent of server.sent) sent.respond(true);
  assert.deepEqual([await a, await b, await c], ['ok', 'ok', 'ok']);
  first.clear();
  second.clear();
});

// ============================================
// 성적 (grade) — 회원 스토어
// ============================================

type Grade = import('../src/lib/grades').Grade;

test('decided plan: a grade is stored with its status, null removes the key, a mismatched or unknown grade changes nothing', () => {
  store().setActivePlan(decidedPlan());
  store().updateCourseStatus(1, 'spring', 'a', 'completed', 'A+');
  assert.deepEqual(find('a')?.course, course('a', 'completed', { grade: 'A+' }));
  store().updateCourseStatus(1, 'spring', 'a', 'failed', 'F');
  assert.deepEqual(find('a')?.course, course('a', 'failed', { noCredit: true, grade: 'F' }));
  store().updateCourseStatus(1, 'spring', 'a', 'failed', null);
  assert.deepEqual(find('a')?.course, course('a', 'failed', { noCredit: true }));
  assert.equal('grade' in find('a')!.course, false);
  store().updateCourseStatus(1, 'spring', 'b', 'completed', 'P');
  assert.deepEqual(find('b')?.course, course('b', 'completed', { grade: 'P' }));

  const before = JSON.stringify(store().activePlan);
  store().updateCourseStatus(1, 'spring', 'b', 'completed', 'F');
  store().updateCourseStatus(1, 'spring', 'b', 'failed', 'B0');
  store().updateCourseStatus(1, 'spring', 'b', 'completed', 'A' as Grade);
  store().updateCourseStatus(1, 'spring', 'b', 'completed', 'Z' as Grade);
  // 앞 학기 과목: 같은 상태라 상태 규칙은 통과하지만 예정에는 성적을 넣지 않는다 (수강중 과목의 성적은 이제 받는다)
  store().updateCourseStatus(3, 'spring', 'd', 'planned', 'A+');
  store().updateCourseStatus(3, 'spring', 'd', 'completed', 'A+');
  assert.equal(JSON.stringify(store().activePlan), before, 'rejected grades change neither status nor grade');
});

test('a grade-only change on the same status is applied; a status-only change keeps the stored grade', () => {
  store().setActivePlan(decidedPlan());
  store().updateCourseStatus(1, 'spring', 'a', 'completed', 'B0');
  const planBefore = store().activePlan;
  store().updateCourseStatus(1, 'spring', 'a', 'completed', 'B+');
  assert.equal(find('a')?.course.grade, 'B+');
  assert.notStrictEqual(store().activePlan, planBefore, 'the store publishes a new plan');
  // 같은 성적을 다시 고르면 아무것도 바뀌지 않는다
  const same = store().activePlan;
  store().updateCourseStatus(1, 'spring', 'a', 'completed', 'B+');
  assert.strictEqual(store().activePlan, same);
  // 성적 없이 상태만: 맞지 않게 된 성적도 지우지 않는다 (읽는 쪽이 가린다)
  store().updateCourseStatus(1, 'spring', 'a', 'failed');
  assert.deepEqual(find('a')?.course, course('a', 'failed', { noCredit: true, grade: 'B+' }));
});

test('undecided plan: the grade follows the same rule and no mark is stored', () => {
  store().setActivePlan(undecidedPlan());
  store().updateCourseStatus(3, 'spring', 'd', 'completed', 'C+');
  assert.deepEqual(find('d')?.course, course('d', 'completed', { grade: 'C+' }));
  store().updateCourseStatus(3, 'spring', 'd', 'planned', 'C+');
  assert.deepEqual(find('d')?.course, course('d', 'completed', { grade: 'C+' }), 'planned + a grade is rejected');
  store().updateCourseStatus(3, 'spring', 'd', 'failed', 'NP');
  assert.deepEqual(find('d')?.course, course('d', 'failed', { grade: 'NP' }));
});

test('moving, reverting a move and changing the current semester keep the grade', () => {
  store().setActivePlan(decidedPlan());
  store().updateCourseStatus(1, 'spring', 'a', 'completed', 'A0');
  store().updateCourseStatus(1, 'spring', 'b', 'failed', 'F');

  store().moveCourse(1, 'spring', 3, 'spring', 'a');
  assert.deepEqual(find('a'), { slot: '3-spring', status: 'planned', noCredit: undefined, course: course('a', 'planned', { grade: 'A0' }) });
  store().revertMoveCourse({ sourceYear: 1, sourceTerm: 'spring', sourceIndex: 0, destYear: 3, destTerm: 'spring', courseId: 'a', createdDestSemester: false });
  assert.deepEqual(find('a')?.course, course('a', 'completed', { grade: 'A0' }));
  store().moveCourse(1, 'spring', 1, 'fall', 'b');
  assert.deepEqual(find('b')?.course, course('b', 'completed', { grade: 'F' }), 'the mark goes, the stored F stays');

  const snapshot = store().snapshotCurrentSemester()!;
  store().setCurrentSemester({ kind: 'semester', year: 1, term: 'spring' });
  assert.deepEqual(find('a')?.course, course('a', 'enrolled', { grade: 'A0' }));
  store().restoreCurrentSemester(snapshot);
  assert.deepEqual(find('a')?.course, course('a', 'completed', { grade: 'A0' }));
  store().setCurrentSemester({ kind: 'done' });
  assert.deepEqual(
    store().activePlan?.semesters.flatMap((s) => s.courses.filter((c) => c.grade).map((c) => `${c.id}:${c.status}:${c.grade}`)),
    ['a:completed:A0', 'b:completed:F']
  );
});

test('restoreCourseStatus puts the grade back wherever the course is; the status only in the requested semester (decided plan)', () => {
  store().setActivePlan(decidedPlan());
  store().updateCourseStatus(1, 'spring', 'a', 'completed', 'A+');
  store().moveCourse(1, 'spring', 3, 'spring', 'a');

  // 성적 없음(null)으로 되돌림: 옮긴 자리에서 키가 사라지고 상태는 옮긴 자리의 규칙대로 둔다
  store().restoreCourseStatus(1, 'spring', 'a', { status: 'completed', noCredit: false, grade: null });
  assert.deepEqual(find('a'), { slot: '3-spring', status: 'planned', noCredit: undefined, course: course('a', 'planned') });
  store().restoreCourseStatus(1, 'spring', 'a', { status: 'failed', noCredit: true, grade: 'B0' });
  assert.deepEqual(find('a')?.course, course('a', 'planned', { grade: 'B0' }));
  // grade 를 넘기지 않으면 성적은 건드리지 않는다
  store().restoreCourseStatus(1, 'spring', 'a', { status: 'completed' });
  assert.deepEqual(find('a')?.course, course('a', 'planned', { grade: 'B0' }));

  // 요청한 학기에 그대로 있으면 상태와 성적을 함께
  store().updateCourseStatus(1, 'spring', 'b', 'completed', 'C0');
  store().restoreCourseStatus(1, 'spring', 'b', { status: 'failed', noCredit: true, grade: 'F' });
  assert.deepEqual(find('b')?.course, course('b', 'failed', { noCredit: true, grade: 'F' }));
  // 같은 값이면 계획 객체를 바꾸지 않는다
  const same = store().activePlan;
  store().restoreCourseStatus(1, 'spring', 'b', { status: 'failed', noCredit: true, grade: 'F' });
  assert.strictEqual(store().activePlan, same);
});

test('undecided plan: restoreCourseStatus puts status and grade back wherever the course is', () => {
  store().setActivePlan(undecidedPlan());
  store().updateCourseStatus(1, 'spring', 'a', 'completed', 'A+');
  store().moveCourse(1, 'spring', 3, 'spring', 'a');
  store().restoreCourseStatus(1, 'spring', 'a', { status: 'failed', noCredit: true, grade: 'NP' });
  assert.deepEqual(find('a'), { slot: '3-spring', status: 'failed', noCredit: undefined, course: course('a', 'failed', { grade: 'NP' }) });
});

test('planner sync effects copy only a listed grade into the store (member and guest), next to noCredit', async () => {
  const [{ readFile }, { resolve }, { gradeField }] = await Promise.all([
    import('node:fs/promises'),
    import('node:path'),
    import('../src/lib/grades'),
  ]);
  const text = await readFile(resolve(process.cwd(), 'src/app/(dashboard)/planner/page.tsx'), 'utf8');
  assert.match(text, /import \{ gradeField \} from '@\/lib\/grades';/);
  const member = text.slice(text.indexOf('// Transform API plan to store format'), text.indexOf('setActivePlan(storePlan);'));
  const guestSync = text.slice(text.indexOf('// Sync guest plan to Zustand planStore'), text.indexOf('}, [isGuest, guestActivePlanJson, setActivePlan]);'));
  assert.ok(member.length > 0 && guestSync.length > 0);
  assert.match(member, /status: pc\.status,\s*\.\.\.\(pc\.noCredit === true \? \{ noCredit: true \} : \{\}\),\s*\.\.\.gradeField\(pc\.grade\),\s*\};/);
  assert.match(guestSync, /status: c\.status,\s*\.\.\.\(c\.noCredit === true \? \{ noCredit: true \} : \{\}\),\s*\.\.\.gradeField\(c\.grade\),\s*\}\)\)/);

  // 같은 매핑을 스토어에 넣으면: 'A+' 는 성적으로, 낡은 'A' 는 키 없이
  const fromServer = (id: string, status: Status, grade: unknown) => ({ ...course(id, status), ...gradeField(grade) });
  store().setActivePlan({
    id: 'member-plan',
    currentSemester: NOW,
    semesters: [{ year: 1, term: 'spring', courses: [fromServer('a', 'completed', 'A+'), fromServer('b', 'completed', 'A'), fromServer('e', 'completed', null)] }],
  });
  assert.equal(find('a')?.course.grade, 'A+');
  assert.equal('grade' in find('b')!.course, false);
  assert.equal('grade' in find('e')!.course, false);
});

// ── 수강 중인 학기 과목의 성적 (current-semester-grade T1) ──────────────────

const NEXT: CurrentSemester = { kind: 'semester', year: 2, term: 'fall' };

test('current-semester course: a grade keeps it enrolled; F · NP set the mark, another grade or clearing removes it; the status cannot change', () => {
  store().setActivePlan(decidedPlan());
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', 'A+');
  assert.deepEqual(find('c')?.course, course('c', 'enrolled', { grade: 'A+' }));
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', 'F');
  assert.deepEqual(find('c')?.course, course('c', 'enrolled', { noCredit: true, grade: 'F' }));
  // 성적 없는 요청: 표시와 성적을 그대로 둔다 (같은 상태 — 바뀌는 것이 없다)
  const same = store().activePlan;
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled');
  assert.strictEqual(store().activePlan, same);
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', 'B0');
  assert.deepEqual(find('c')?.course, course('c', 'enrolled', { grade: 'B0' }));
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', 'NP');
  assert.deepEqual(find('c')?.course, course('c', 'enrolled', { noCredit: true, grade: 'NP' }));
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', null);
  assert.deepEqual(find('c')?.course, course('c', 'enrolled'));
  assert.equal('noCredit' in find('c')!.course, false);
  assert.equal('grade' in find('c')!.course, false);
  // 상태는 바꿀 수 없다 — 성적을 실어도
  const before = JSON.stringify(store().activePlan);
  store().updateCourseStatus(2, 'spring', 'c', 'completed', 'A+');
  store().updateCourseStatus(2, 'spring', 'c', 'failed', 'F');
  store().updateCourseStatus(2, 'spring', 'c', 'planned', null);
  assert.equal(JSON.stringify(store().activePlan), before);
});

test('undecided plan: an enrolled course takes a grade, never a mark', () => {
  store().setActivePlan(undecidedPlan());
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', 'F');
  assert.deepEqual(find('c')?.course, course('c', 'enrolled', { grade: 'F' }));
});

test('changing the current semester: graded enrolled courses become what the grade says, and come back enrolled with the same grade', () => {
  store().setActivePlan(decidedPlan());
  store().addCourseToSemester(2, 'spring', course('e', 'planned'));
  store().addCourseToSemester(2, 'spring', course('n', 'planned'));
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', 'A+');
  store().updateCourseStatus(2, 'spring', 'e', 'enrolled', 'F');
  assert.equal(store().setCurrentSemester(NEXT), 3);
  assert.deepEqual([find('c')?.course, find('e')?.course, find('n')?.course], [
    course('c', 'completed', { grade: 'A+' }),
    course('e', 'failed', { noCredit: true, grade: 'F' }),
    course('n', 'completed'),
  ]);
  store().setCurrentSemester(NOW);
  assert.deepEqual([find('c')?.course, find('e')?.course, find('n')?.course], [
    course('c', 'enrolled', { grade: 'A+' }),
    course('e', 'enrolled', { noCredit: true, grade: 'F' }),
    course('n', 'enrolled'),
  ]);
});

test('R6: a failed current-semester save puts untouched courses back as they were, even where the grade would now decide otherwise', () => {
  store().setActivePlan(decidedPlan());
  // a: 지난 학기 미이수 + F 를 옆 지난 학기로 옮겼다 — 이수가 되고 F 는 가려진다
  store().updateCourseStatus(1, 'spring', 'a', 'failed', 'F');
  store().moveCourse(1, 'spring', 1, 'fall', 'a');
  assert.deepEqual(find('a')?.course, course('a', 'completed', { grade: 'F' }));
  const original = JSON.parse(JSON.stringify(store().activePlan)) as Plan;
  const snapshot = store().snapshotCurrentSemester()!;
  // 1학년 2학기를 수강 중인 학기로: a 는 수강중 + F (보인다)
  store().setCurrentSemester({ kind: 'semester', year: 1, term: 'fall' });
  assert.deepEqual(find('a')?.course, course('a', 'enrolled', { grade: 'F' }));
  // 다시 계산만 하면 F 대로 미이수가 된다 — 되돌림은 적어 둔 상태로 돌린다
  const recomputed = applyCurrentSemester(store().activePlan!.semesters, NOW, store().activePlan!.currentSemester).semesters;
  assert.equal(
    recomputed.flatMap((s) => s.courses).find((c) => c.id === 'a')?.status,
    'failed',
    'recomputing alone would not give the state before the request'
  );
  store().restoreCurrentSemester(snapshot);
  assert.deepEqual(store().activePlan, original);
});

test('R6: courses changed, moved or added while the save was pending still follow the rule, as before', async () => {
  store().setActivePlan(decidedPlan());
  const snapshot = store().snapshotCurrentSemester()!;
  store().setCurrentSemester(NEXT);
  // 대기 중 조작: a 를 미이수 + F 로, c(이제 지난 학기 이수)를 미이수 + NP 로, d 를 1학년 2학기로 옮김, 새 과목
  store().updateCourseStatus(1, 'spring', 'a', 'failed', 'F');
  store().updateCourseStatus(2, 'spring', 'c', 'failed', 'NP');
  store().moveCourse(3, 'spring', 1, 'fall', 'd');
  store().addCourseToSemester(2, 'fall', course('new', 'planned'));
  store().restoreCurrentSemester(snapshot);
  assert.deepEqual(store().activePlan?.currentSemester, NOW);
  assert.deepEqual(store().activePlan?.semesters.map((s) => `${s.year}-${s.term}:${s.courses.map((c) => `${c.id}=${c.status}${c.noCredit ? '!' : ''}${c.grade ? `:${c.grade}` : ''}`).join(',')}`), [
    '1-spring:a=failed!:F,b=failed!', // 사용자가 바꾼 a 는 그대로 (예전 값의 규칙 — 지난 학기)
    '1-fall:d=completed', // 옮긴 과목: 예전 값의 규칙
    '2-spring:c=enrolled!:NP', // 바꾼 c: 예전 값의 규칙(수강중, 미이수 표시는 남는다)
    '2-fall:new=planned', // 넣은 과목: 예전 값의 규칙
    '3-spring:',
  ]);
});

test('S3: a failed grade save on a current-semester course puts status, mark and grade back', async () => {
  const queryClient = new QueryClient();
  const handlers = createCourseStatusMutationHandlers(queryClient);
  store().setActivePlan(decidedPlan());
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', 'F');
  const saved = find('c')!.course;

  for (const grade of ['A+', null] as const) {
    const input = { planId: 'member-plan', year: 2, term: 'spring' as Term, courseId: 'c', status: 'enrolled' as const, grade };
    const context = await handlers.onMutate(input);
    // 낙관적 반영: 수강중 그대로, 표시는 성적에 맞춰 꺼진다
    assert.deepEqual(find('c')?.course, course('c', 'enrolled', grade ? { grade } : {}), String(grade));
    handlers.onError(new Error('500'), input, context);
    assert.deepEqual(find('c')?.course, saved, `${grade}: back to enrolled + F + mark`);
    await handlers.onSettled(undefined, new Error('500'), input, context);
  }
  queryClient.clear();
});

test('restoreCourseStatus and revertMoveCourse decide an enrolled course that became past by the grade it ends up with (as the server does)', () => {
  // 수강중 + F, 표시 없음 (F 가 있는 과목을 수강 중인 학기로 옮겨 오면 표시가 지워진다)
  const graded = () => {
    const plan = decidedPlan();
    plan.semesters[1].courses[0] = course('c', 'enrolled', { grade: 'F' });
    return plan;
  };
  // 성적 지우기 요청이 대기 중일 때 수강 중인 학기를 다음 학기로 바꿨고, 그 뒤 지우기 저장이 실패했다
  store().setActivePlan(graded());
  store().updateCourseStatus(2, 'spring', 'c', 'enrolled', null);
  store().setCurrentSemester(NEXT);
  assert.deepEqual(find('c')?.course, course('c', 'completed'));
  store().restoreCourseStatus(2, 'spring', 'c', { status: 'enrolled', noCredit: false, grade: 'F' });
  assert.deepEqual(find('c')?.course, course('c', 'failed', { noCredit: true, grade: 'F' }), 'the server kept F, so the semester change made it failed');

  // 옮기기 저장이 실패한 경우도 같다 — 옮기기는 성적을 건드리지 않는다
  store().setActivePlan(graded());
  store().moveCourse(2, 'spring', 3, 'spring', 'c');
  store().setCurrentSemester(NEXT);
  store().revertMoveCourse({ sourceYear: 2, sourceTerm: 'spring', sourceIndex: 0, destYear: 3, destTerm: 'spring', courseId: 'c', createdDestSemester: false });
  assert.deepEqual(find('c'), { slot: '2-spring', status: 'failed', noCredit: true, course: course('c', 'failed', { noCredit: true, grade: 'F' }) });
});

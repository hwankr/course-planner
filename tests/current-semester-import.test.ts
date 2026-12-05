import assert from 'node:assert/strict';
import test from 'node:test';
import { runGuestPlanImport, type GuestImportProgress } from '../src/components/providers/GuestPlanImportPrompt';
import type { GuestPlan } from '../src/stores/guestPlanStore';
import type { GuestCustomCourse } from '../src/stores/guestCourseStore';
import type { CurrentSemester, Term } from '../src/types';

// 비회원 계획 가져오기를 실제로 실행한다 — 요청 함수 대역(메모리의 회원 계획)으로, 실제 API 는 부르지 않는다.
// 대역은 서버처럼 그 학기에 없는 과목의 상태 변경을 거절한다.

type Status = 'planned' | 'enrolled' | 'completed' | 'failed';
type MemberCourse = { course: { _id: string }; status: Status };
type MemberPlan = { _id: string; currentSemester?: CurrentSemester; semesters: Array<{ year: number; term: Term; courses: MemberCourse[] }> };
type Call = { method: string; path: string; body?: unknown };

const NOW: CurrentSemester = { kind: 'semester', year: 2, term: 'spring' };
const custom: GuestCustomCourse = {
  _id: 'guest-course-1', code: 'MINE', name: '내 과목', credits: 3, department: 'd1', prerequisites: [],
  semesters: ['spring'], category: 'major_elective', createdBy: 'guest', isActive: true, createdAt: '', updatedAt: '',
};
const guestCourse = (id: string, status: Status, extra: { noCredit?: boolean } = {}) => ({
  id, code: id.toUpperCase(), name: id, credits: 3, departmentId: 'd1', status, ...extra,
});
/** 1-1: 직접 만든 과목(이수) · c2(미이수) · c3(예정), 2-1: c4(이수), 4-2: c5(예정) */
function guestPlan(currentSemester?: CurrentSemester): GuestPlan {
  return {
    id: 'guest-plan',
    semesters: [
      { year: 1, term: 'spring', courses: [guestCourse('guest-course-1', 'completed'), guestCourse('c2', 'failed', currentSemester ? { noCredit: true } : {}), guestCourse('c3', 'planned')] },
      { year: 2, term: 'spring', courses: [guestCourse('c4', 'completed')] },
      { year: 4, term: 'fall', courses: [guestCourse('c5', 'planned')] },
    ],
    ...(currentSemester ? { currentSemester } : {}),
  };
}

/** 메모리의 회원 계획과 요청 기록. fail(call) 이 참이면 그 요청을 실패시킨다 */
function memberServer(plan: MemberPlan, fail: (call: Call) => boolean = () => false) {
  const calls: Call[] = [];
  const holder = (id: string) => plan.semesters.find((s) => s.courses.some((c) => c.course._id === id));
  const copy = () => JSON.parse(JSON.stringify(plan));
  const request = async (path: string, method = 'GET', body?: unknown): Promise<unknown> => {
    const call: Call = { method, path, ...(body === undefined ? {} : { body: JSON.parse(JSON.stringify(body)) }) };
    calls.push(call);
    if (fail(call)) throw new Error('가짜 실패');
    const input = body as { year: number; term: Term; courseId: string; status: Status } & CurrentSemester;
    if (method === 'GET' && path === '/api/plans') return copy();
    if (path === '/api/courses') return { _id: 'custom-member' };
    if (path.endsWith('/current-semester')) plan.currentSemester = input;
    else if (path.endsWith('/semesters')) plan.semesters.push({ year: input.year, term: input.term, courses: [] });
    else if (path.endsWith('/courses/status')) {
      const entry = plan.semesters.find((s) => s.year === input.year && s.term === input.term)?.courses.find((c) => c.course._id === input.courseId);
      if (!entry) throw new Error('과목 상태가 업데이트되지 않았습니다.');
      entry.status = input.status;
    } else if (path.endsWith('/courses')) {
      if (holder(input.courseId)) throw new Error('이미 있는 과목');
      plan.semesters.find((s) => s.year === input.year && s.term === input.term)!.courses.push({ course: { _id: input.courseId }, status: 'planned' });
    }
    return copy();
  };
  return { plan, calls, request: request as <T>(url: string, method?: string, body?: unknown) => Promise<T> };
}

async function runImport(server: ReturnType<typeof memberServer>, guest: GuestPlan, progress?: GuestImportProgress) {
  const state = { progress: progress ?? { planId: server.plan._id, customIds: {} }, saves: 0 };
  const counts = { imported: 0, skipped: 0 };
  const result = await runGuestPlanImport({
    guestPlan: guest,
    progress: state.progress,
    saveProgress: () => void (state.saves += 1),
    findCustomCourse: (id) => (id === custom._id ? custom : undefined),
    counts,
    request: server.request,
  }).then((plan) => ({ ok: true as const, plan }), (error: Error) => ({ ok: false as const, error: error.message }));
  return { result, counts, progress: state.progress };
}

const placed = (plan: MemberPlan) => plan.semesters.map((s) => `${s.year}-${s.term}:${s.courses.map((c) => `${c.course._id}=${c.status}`).join(',')}`);
const statusCalls = (calls: Call[]) => calls.filter((c) => c.path.endsWith('/courses/status')).map((c) => {
  const body = c.body as { courseId: string; status: Status };
  return `${body.courseId}=${body.status}`;
});

test('normal path (both undecided, no failure): the requests, in order, are the same as before', async () => {
  const server = memberServer({ _id: 'p-member', semesters: [] });
  const { result, counts, progress } = await runImport(server, guestPlan());
  assert.equal(result.ok, true);
  assert.deepEqual(counts, { imported: 5, skipped: 0 });
  assert.deepEqual(progress.customIds, { 'guest-course-1': 'custom-member' });
  const base = '/api/plans/p-member';
  assert.deepEqual(server.calls, [
    { method: 'GET', path: '/api/plans' },
    { method: 'POST', path: `${base}/semesters`, body: { year: 1, term: 'spring' } },
    { method: 'POST', path: '/api/courses', body: { code: 'MINE', name: '내 과목', credits: 3, department: 'd1', semesters: ['spring'], category: 'major_elective' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 1, term: 'spring', courseId: 'custom-member', departmentId: 'd1' } },
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 1, term: 'spring', courseId: 'custom-member', status: 'completed' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 1, term: 'spring', courseId: 'c2', departmentId: 'd1' } },
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 1, term: 'spring', courseId: 'c2', status: 'failed' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 1, term: 'spring', courseId: 'c3', departmentId: 'd1' } },
    { method: 'POST', path: `${base}/semesters`, body: { year: 2, term: 'spring' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 2, term: 'spring', courseId: 'c4', departmentId: 'd1' } },
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 2, term: 'spring', courseId: 'c4', status: 'completed' } },
    { method: 'POST', path: `${base}/semesters`, body: { year: 4, term: 'fall' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 4, term: 'fall', courseId: 'c5', departmentId: 'd1' } },
  ]);
  assert.deepEqual(placed(server.plan), ['1-spring:custom-member=completed,c2=failed,c3=planned', '2-spring:c4=completed', '4-fall:c5=planned']);
});

test('undecided plan: a failed status save skips only that status, every course goes in and the import completes', async () => {
  for (const failing of ['custom-member', 'c2', 'c4']) {
    const server = memberServer({ _id: 'p-member', semesters: [] }, (call) =>
      call.path.endsWith('/courses/status') && (call.body as { courseId: string }).courseId === failing
    );
    const { result, counts } = await runImport(server, guestPlan());
    assert.equal(result.ok, true, failing);
    assert.deepEqual(counts, { imported: 5, skipped: 0 });
    assert.deepEqual(statusCalls(server.calls), ['custom-member=completed', 'c2=failed', 'c4=completed'], 'every status is still tried once');
    const expected = { 'custom-member': 'completed', c2: 'failed', c4: 'completed' } as Record<string, Status>;
    expected[failing] = 'planned';
    assert.deepEqual(placed(server.plan), [
      `1-spring:custom-member=${expected['custom-member']},c2=${expected.c2},c3=planned`,
      `2-spring:c4=${expected.c4}`,
      '4-fall:c5=planned',
    ], failing);
  }
});

test('decided plan: a rejected no-credit save is skipped and the import completes (member decided, or the guest value saved first)', async () => {
  // 회원 계획이 이미 정해짐: 비회원 계획은 고르지 않은 계획 — status 만 본다
  const member = memberServer({ _id: 'p-member', currentSemester: NOW, semesters: [] }, (call) => call.path.endsWith('/courses/status'));
  const first = await runImport(member, guestPlan());
  assert.equal(first.result.ok, true);
  assert.deepEqual(first.counts, { imported: 5, skipped: 0 });
  assert.deepEqual(statusCalls(member.calls), ['c2=failed'], 'only the past no-credit course');
  assert.deepEqual(placed(member.plan), ['1-spring:custom-member=planned,c2=planned,c3=planned', '2-spring:c4=planned', '4-fall:c5=planned']);

  // 비회원 값을 먼저 저장: 비회원 계획의 미이수 표시(noCredit)로 정한다
  const guest = memberServer({ _id: 'p-member', semesters: [] }, (call) => call.path.endsWith('/courses/status'));
  const second = await runImport(guest, guestPlan(NOW));
  assert.equal(second.result.ok, true);
  assert.deepEqual(second.counts, { imported: 5, skipped: 0 });
  assert.deepEqual(guest.calls[1], { method: 'PATCH', path: '/api/plans/p-member/current-semester', body: NOW });
  assert.deepEqual(statusCalls(guest.calls), ['c2=failed']);

  // 고르지 않은 비회원 계획에 남은 표시는 보지 않는다 (이수 과목에 noCredit 이 남아 있어도 미이수를 보내지 않는다)
  const leftover = guestPlan();
  leftover.semesters[0].courses[0] = guestCourse('guest-course-1', 'completed', { noCredit: true });
  const third = memberServer({ _id: 'p-member', currentSemester: NOW, semesters: [] });
  assert.equal((await runImport(third, leftover)).result.ok, true);
  assert.deepEqual(statusCalls(third.calls), ['c2=failed']);
});

test('resume: a course moved to another semester in between gets no status save and counts as imported', async () => {
  // 앞 실행이 1-1 의 직접 만든 과목 · c2 를 넣은 뒤 멈췄고, 그 사이 사용자가 직접 만든 과목을 3-1 로 옮겼다
  const server = memberServer({
    _id: 'p-member',
    semesters: [
      { year: 1, term: 'spring', courses: [{ course: { _id: 'c2' }, status: 'failed' }] },
      { year: 3, term: 'spring', courses: [{ course: { _id: 'custom-member' }, status: 'completed' }] },
    ],
  });
  const progress = { planId: 'p-member', customIds: { 'guest-course-1': 'custom-member' } };
  const { result, counts } = await runImport(server, guestPlan(), progress);
  assert.equal(result.ok, true);
  assert.deepEqual(counts, { imported: 5, skipped: 0 });
  assert.equal(server.calls.filter((c) => c.path === '/api/courses').length, 0, 'the custom course is not created again');
  // 옮겨진 과목: 넣지도, 상태를 보내지도 않는다. 원래 학기에 그대로 있는 c2 는 상태를 다시 보낸다(같은 값)
  assert.deepEqual(statusCalls(server.calls), ['c2=failed', 'c4=completed']);
  assert.deepEqual(placed(server.plan), [
    '1-spring:c2=failed,c3=planned',
    '3-spring:custom-member=completed',
    '2-spring:c4=completed',
    '4-fall:c5=planned',
  ]);
});

test('creating a semester, a custom course or adding a course still stops the import, and the next run resumes from the progress', async () => {
  const cases: Array<[string, (call: Call) => boolean, number]> = [
    ['semester', (call) => call.path.endsWith('/semesters') && (call.body as { year: number }).year === 2, 3],
    ['custom course', (call) => call.path === '/api/courses', 0],
    ['add course', (call) => call.path.endsWith('/courses') && call.method === 'POST' && (call.body as { courseId: string }).courseId === 'c4', 3],
  ];
  for (const [label, failure, importedBeforeStop] of cases) {
    let broken = true;
    const server = memberServer({ _id: 'p-member', semesters: [] }, (call) => broken && failure(call));
    const first = await runImport(server, guestPlan());
    assert.deepEqual(first.result, { ok: false, error: '가짜 실패' }, label);
    assert.equal(first.counts.imported, importedBeforeStop, label);

    broken = false;
    const second = await runImport(server, guestPlan(), first.progress);
    assert.equal(second.result.ok, true, label);
    assert.deepEqual(second.counts, { imported: 5, skipped: 0 });
    assert.equal(server.calls.filter((c) => c.path === '/api/courses').length, label === 'custom course' ? 2 : 1, `${label}: custom course requests (a failed one included)`);
    assert.deepEqual(placed(server.plan), ['1-spring:custom-member=completed,c2=failed,c3=planned', '2-spring:c4=completed', '4-fall:c5=planned'], label);
  }
});

test('a changed member plan stops before anything is written; a custom course without its source is skipped', async () => {
  const server = memberServer({ _id: 'p-member', semesters: [] });
  const moved = await runImport(server, guestPlan(), { planId: 'another-plan', customIds: {} });
  assert.deepEqual(moved.result, { ok: false, error: '계획이 변경되었습니다. 페이지를 새로고침해주세요.' });
  assert.deepEqual(server.calls, [{ method: 'GET', path: '/api/plans' }]);

  const orphan = guestPlan();
  orphan.semesters[0].courses[0] = guestCourse('guest-course-9', 'completed');
  const second = memberServer({ _id: 'p-member', semesters: [] });
  const run = await runImport(second, orphan);
  assert.equal(run.result.ok, true);
  assert.deepEqual(run.counts, { imported: 4, skipped: 1 });
});

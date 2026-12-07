import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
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
  assert.deepEqual(moved.result, { ok: false, error: '계획이 변경됐어요. 페이지를 새로고침해주세요.' });
  assert.deepEqual(server.calls, [{ method: 'GET', path: '/api/plans' }]);

  const orphan = guestPlan();
  orphan.semesters[0].courses[0] = guestCourse('guest-course-9', 'completed');
  const second = memberServer({ _id: 'p-member', semesters: [] });
  const run = await runImport(second, orphan);
  assert.equal(run.result.ok, true);
  assert.deepEqual(run.counts, { imported: 4, skipped: 1 });
});

// ============================================
// 성적 (grade) — 가져오기의 상태 요청 본문
// ============================================

type Grade = import('../src/lib/grades').Grade;
const graded = (base: GuestPlan['semesters'][number]['courses'][number], grade: string) => ({ ...base, grade: grade as Grade });
const statusBodies = (calls: Call[]) => calls.filter((c) => c.path.endsWith('/courses/status')).map((c) => c.body);

test('undecided plans: a course with a matching grade sends it with its status; every other request is the same as before', async () => {
  const guest = guestPlan();
  guest.semesters[0].courses[0] = graded(guest.semesters[0].courses[0], 'A+');
  guest.semesters[0].courses[1] = graded(guest.semesters[0].courses[1], 'F');
  guest.semesters[0].courses[2] = graded(guest.semesters[0].courses[2], 'B0'); // 예정 과목에 남은 성적: 보내지 않는다
  guest.semesters[1].courses[0] = graded(guest.semesters[1].courses[0], 'A'); // 낡은 문자열: 성적 없이
  const server = memberServer({ _id: 'p-member', semesters: [] });
  const { result, counts } = await runImport(server, guest);
  assert.equal(result.ok, true);
  assert.deepEqual(counts, { imported: 5, skipped: 0 });
  const base = '/api/plans/p-member';
  assert.deepEqual(server.calls, [
    { method: 'GET', path: '/api/plans' },
    { method: 'POST', path: `${base}/semesters`, body: { year: 1, term: 'spring' } },
    { method: 'POST', path: '/api/courses', body: { code: 'MINE', name: '내 과목', credits: 3, department: 'd1', semesters: ['spring'], category: 'major_elective' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 1, term: 'spring', courseId: 'custom-member', departmentId: 'd1' } },
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 1, term: 'spring', courseId: 'custom-member', status: 'completed', grade: 'A+' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 1, term: 'spring', courseId: 'c2', departmentId: 'd1' } },
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 1, term: 'spring', courseId: 'c2', status: 'failed', grade: 'F' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 1, term: 'spring', courseId: 'c3', departmentId: 'd1' } },
    { method: 'POST', path: `${base}/semesters`, body: { year: 2, term: 'spring' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 2, term: 'spring', courseId: 'c4', departmentId: 'd1' } },
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 2, term: 'spring', courseId: 'c4', status: 'completed' } },
    { method: 'POST', path: `${base}/semesters`, body: { year: 4, term: 'fall' } },
    { method: 'POST', path: `${base}/courses`, body: { year: 4, term: 'fall', courseId: 'c5', departmentId: 'd1' } },
  ]);
  assert.equal('grade' in (statusBodies(server.calls)[2] as object), false, 'no grade key without a grade');
});

test('decided member plan: a past course with a grade now sends { status, grade }; courses without one send what they did before', async () => {
  // 비회원 계획은 고르지 않은 계획, 회원 계획은 2학년 1학기로 정해짐
  const guest = guestPlan();
  guest.semesters[0].courses[0] = graded(guest.semesters[0].courses[0], 'B+'); // 지난 학기 이수 + 성적 → 이제 요청을 보낸다
  guest.semesters[1].courses[0] = graded(guest.semesters[1].courses[0], 'A+'); // 수강 중인 학기: 보내지 않는다
  const member = memberServer({ _id: 'p-member', currentSemester: NOW, semesters: [] });
  assert.equal((await runImport(member, guest)).result.ok, true);
  const base = '/api/plans/p-member';
  assert.deepEqual(member.calls.filter((c) => c.method === 'PATCH'), [
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 1, term: 'spring', courseId: 'custom-member', status: 'completed', grade: 'B+' } },
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 1, term: 'spring', courseId: 'c2', status: 'failed' } },
  ]);

  // 비회원 값을 먼저 저장하는 경우: 미이수 + NP 는 성적과 함께, 상태와 맞지 않는 성적은 없는 것으로 본다
  const decided = guestPlan(NOW);
  decided.semesters[0].courses[1] = graded(decided.semesters[0].courses[1], 'NP');
  decided.semesters[0].courses[0] = graded(decided.semesters[0].courses[0], 'F'); // 이수 + F: 맞지 않음 → 지금처럼 요청 없음
  const second = memberServer({ _id: 'p-member', semesters: [] });
  assert.equal((await runImport(second, decided)).result.ok, true);
  assert.deepEqual(second.calls.filter((c) => c.method === 'PATCH'), [
    { method: 'PATCH', path: `${base}/current-semester`, body: NOW },
    { method: 'PATCH', path: `${base}/courses/status`, body: { year: 1, term: 'spring', courseId: 'c2', status: 'failed', grade: 'NP' } },
  ]);

  // 회원 계획에서 지난 학기가 아니면(4학년 2학기) 성적이 있어도 보내지 않는다
  const later = guestPlan();
  later.semesters[2].courses[0] = graded({ ...later.semesters[2].courses[0], status: 'completed' }, 'A0');
  const third = memberServer({ _id: 'p-member', currentSemester: NOW, semesters: [] });
  assert.equal((await runImport(third, later)).result.ok, true);
  assert.deepEqual(statusCalls(third.calls), ['c2=failed']);
});

/** memberServer 에 성적 저장을 더한 대역 — 성공한 상태 요청의 grade 를 서버처럼 저장한다(없으면 그대로, null 이면 지움) */
function gradeServer(plan: MemberPlan, fail?: (call: Call) => boolean) {
  const server = memberServer(plan, fail);
  const grades: Record<string, string> = {};
  const request = async <T>(path: string, method?: string, body?: unknown): Promise<T> => {
    const result = await server.request<T>(path, method, body);
    if (path.endsWith('/courses/status')) {
      const { courseId, grade } = body as { courseId: string; grade?: string | null };
      if (grade === null) delete grades[courseId];
      else if (grade !== undefined) grades[courseId] = grade;
    }
    return result;
  };
  return { plan: server.plan, calls: server.calls, grades, request };
}
const statusOf = (id: string) => (call: Call) => call.path.endsWith('/courses/status') && (call.body as { courseId: string }).courseId === id;
const addCalls = (calls: Call[], id: string) => calls.filter((c) => c.method === 'POST' && c.path.endsWith('/courses') && (c.body as { courseId: string }).courseId === id);

// 이웃 경우 표 (B1): 성적을 실은 상태 요청이 실패하면 멈추고, 성적이 없는 상태 요청의 실패는 지금처럼 이어 간다

test('[1·2·3] decided plan: a graded past course saves its grade; if that request fails the import stops with the progress kept, and the retry adds nothing twice and saves the grade', async () => {
  const guest = guestPlan();
  guest.semesters[0].courses[0] = graded(guest.semesters[0].courses[0], 'A+');

  // [1] 요청 성공 → 성적 저장, 가져오기 완료
  const ok = gradeServer({ _id: 'p-member', currentSemester: NOW, semesters: [] });
  const done = await runImport(ok, guest);
  assert.equal(done.result.ok, true);
  assert.deepEqual(done.counts, { imported: 5, skipped: 0 });
  assert.deepEqual(ok.grades, { 'custom-member': 'A+' });

  // [2] 요청 실패 → 그 오류로 멈춤. 센 수는 거기까지, 진행 기록은 만든 과목을 담은 채 남는다
  let broken = true;
  const server = gradeServer({ _id: 'p-member', currentSemester: NOW, semesters: [] }, (call) => broken && statusOf('custom-member')(call));
  const first = await runImport(server, guest);
  assert.deepEqual(first.result, { ok: false, error: '가짜 실패' });
  assert.deepEqual(first.counts, { imported: 1, skipped: 0 });
  assert.deepEqual(first.progress, { planId: 'p-member', customIds: { 'guest-course-1': 'custom-member' } });
  assert.deepEqual(server.grades, {});
  assert.deepEqual(server.calls.at(-1), {
    method: 'PATCH', path: '/api/plans/p-member/courses/status',
    body: { year: 1, term: 'spring', courseId: 'custom-member', status: 'completed', grade: 'A+' },
  }, 'nothing is requested after the failed grade');

  // [3] 다시 가져오기 성공 → 과목은 다시 만들거나 넣지 않고 성적을 다시 보내 저장한다
  broken = false;
  const second = await runImport(server, guest, first.progress);
  assert.equal(second.result.ok, true);
  assert.deepEqual(second.counts, { imported: 5, skipped: 0 });
  assert.equal(server.calls.filter((c) => c.path === '/api/courses').length, 1, 'the custom course is created once');
  assert.equal(addCalls(server.calls, 'custom-member').length, 1, 'the course is added once');
  assert.deepEqual(server.grades, { 'custom-member': 'A+' });
  assert.deepEqual(placed(server.plan), ['1-spring:custom-member=completed,c2=failed,c3=planned', '2-spring:c4=planned', '4-fall:c5=planned']);
});

test('[4] retry after a stop: a graded course moved to another semester in between gets no status or grade request and counts as imported', async () => {
  // 정해진 계획: 1-1 의 직접 만든 과목(A+) 요청이 실패해 멈춘 뒤, 사용자가 그 과목을 3-1 로 옮겼다
  const guest = guestPlan();
  guest.semesters[0].courses[0] = graded(guest.semesters[0].courses[0], 'A+');
  guest.semesters[0].courses[1] = graded(guest.semesters[0].courses[1], 'F');
  let broken = true;
  const server = gradeServer({ _id: 'p-member', currentSemester: NOW, semesters: [] }, (call) => broken && statusOf('custom-member')(call));
  const first = await runImport(server, guest);
  assert.deepEqual(first.result, { ok: false, error: '가짜 실패' });
  const before = server.calls.length;
  const from = server.plan.semesters.find((s) => s.year === 1)!;
  const entry = from.courses.splice(from.courses.findIndex((c) => c.course._id === 'custom-member'), 1)[0];
  server.plan.semesters.push({ year: 3, term: 'spring', courses: [entry] });

  broken = false;
  const second = await runImport(server, guest, first.progress);
  assert.equal(second.result.ok, true);
  assert.deepEqual(second.counts, { imported: 5, skipped: 0 });
  assert.deepEqual(statusBodies(server.calls.slice(before)), [{ year: 1, term: 'spring', courseId: 'c2', status: 'failed', grade: 'F' }]);
  assert.deepEqual(server.grades, { c2: 'F' });
  assert.equal(addCalls(server.calls, 'custom-member').length, 1);

  // 고르지 않은 계획도 같다: 옮겨진 과목은 성적이 있어도 보내지 않는다
  const undecided = guestPlan();
  undecided.semesters[0].courses[0] = graded(undecided.semesters[0].courses[0], 'A+');
  undecided.semesters[1].courses[0] = graded(undecided.semesters[1].courses[0], 'C0');
  const moved = gradeServer({
    _id: 'p-member',
    semesters: [
      { year: 1, term: 'spring', courses: [{ course: { _id: 'c2' }, status: 'failed' }] },
      { year: 3, term: 'spring', courses: [{ course: { _id: 'custom-member' }, status: 'completed' }] },
    ],
  });
  const resumed = await runImport(moved, undecided, { planId: 'p-member', customIds: { 'guest-course-1': 'custom-member' } });
  assert.equal(resumed.result.ok, true);
  assert.deepEqual(resumed.counts, { imported: 5, skipped: 0 });
  assert.deepEqual(statusBodies(moved.calls), [
    { year: 1, term: 'spring', courseId: 'c2', status: 'failed' },
    { year: 2, term: 'spring', courseId: 'c4', status: 'completed', grade: 'C0' },
  ]);
});

test('[5] decided plan: a past course with only a no-credit mark (no grade) whose request fails is skipped and the import goes on', async () => {
  // 비회원 값을 먼저 저장(비회원 계획의 noCredit 으로 정함) · 회원 계획이 이미 정해짐 — 둘 다 성적은 다른 과목에만 있다
  const cases: Array<[string, GuestPlan, MemberPlan]> = [
    ['guest value first', guestPlan(NOW), { _id: 'p-member', semesters: [] }],
    ['member decided', guestPlan(), { _id: 'p-member', currentSemester: NOW, semesters: [] }],
  ];
  for (const [label, guest, member] of cases) {
    guest.semesters[0].courses[0] = graded(guest.semesters[0].courses[0], 'A+');
    const server = gradeServer(member, statusOf('c2'));
    const run = await runImport(server, guest);
    assert.equal(run.result.ok, true, label);
    assert.deepEqual(run.counts, { imported: 5, skipped: 0 }, label);
    assert.deepEqual(statusCalls(server.calls), ['custom-member=completed', 'c2=failed'], label);
    assert.equal('grade' in (statusBodies(server.calls)[1] as object), false, `${label}: the failed request carried no grade`);
    assert.deepEqual(server.grades, { 'custom-member': 'A+' }, label);
    assert.deepEqual(placed(server.plan), ['1-spring:custom-member=completed,c2=planned,c3=planned', '2-spring:c4=planned', '4-fall:c5=planned'], label);
  }
});

test('[6·7] undecided plan: a failed request that carries a grade (completed or failed) stops; a gradeless status such as enrolled goes on', async () => {
  // [6] 미이수 + F, 이수 + C0 — 실패하면 멈춘다. 다시 가져오면 과목은 그대로 두고 성적만 다시 보낸다
  for (const [id, index, grade, importedBeforeStop] of [['c2', [0, 1], 'F', 2], ['c4', [1, 0], 'C0', 4]] as const) {
    const guest = guestPlan();
    guest.semesters[index[0]].courses[index[1]] = graded(guest.semesters[index[0]].courses[index[1]], grade);
    let broken = true;
    const server = gradeServer({ _id: 'p-member', semesters: [] }, (call) => broken && statusOf(id)(call));
    const first = await runImport(server, guest);
    assert.deepEqual(first.result, { ok: false, error: '가짜 실패' }, id);
    assert.deepEqual(first.counts, { imported: importedBeforeStop, skipped: 0 }, id);
    assert.deepEqual(server.grades, {}, id);

    broken = false;
    const second = await runImport(server, guest, first.progress);
    assert.equal(second.result.ok, true, id);
    assert.deepEqual(second.counts, { imported: 5, skipped: 0 }, id);
    assert.equal(addCalls(server.calls, id).length, 1, `${id}: added once`);
    assert.deepEqual(server.grades, { [id]: grade }, id);
    assert.deepEqual(placed(server.plan), ['1-spring:custom-member=completed,c2=failed,c3=planned', '2-spring:c4=completed', '4-fall:c5=planned'], id);
  }

  // [7] 수강중(성적 없음 · 상태와 맞지 않는 성적이 남음) — 성적 없이 보내고, 실패해도 이어 간다
  for (const leftover of [undefined, 'A0'] as const) {
    const guest = guestPlan();
    const enrolled = { ...guest.semesters[1].courses[0], status: 'enrolled' as const };
    guest.semesters[1].courses[0] = leftover ? graded(enrolled, leftover) : enrolled;
    guest.semesters[0].courses[0] = graded(guest.semesters[0].courses[0], 'A+');
    const server = gradeServer({ _id: 'p-member', semesters: [] }, statusOf('c4'));
    const run = await runImport(server, guest);
    const label = `enrolled, leftover grade ${leftover ?? 'none'}`;
    assert.equal(run.result.ok, true, label);
    assert.deepEqual(run.counts, { imported: 5, skipped: 0 }, label);
    assert.deepEqual(statusBodies(server.calls).at(-1), { year: 2, term: 'spring', courseId: 'c4', status: 'enrolled' }, label);
    assert.deepEqual(server.grades, { 'custom-member': 'A+' }, label);
  }
});

test('[8] decided plan, two graded courses, only the second fails: the retry keeps the first grade and saves the second', async () => {
  const guest = guestPlan();
  guest.semesters[0].courses[0] = graded(guest.semesters[0].courses[0], 'A+');
  guest.semesters[0].courses[1] = graded(guest.semesters[0].courses[1], 'F');
  let broken = true;
  const server = gradeServer({ _id: 'p-member', currentSemester: NOW, semesters: [] }, (call) => broken && statusOf('c2')(call));
  const first = await runImport(server, guest);
  assert.deepEqual(first.result, { ok: false, error: '가짜 실패' });
  assert.deepEqual(first.counts, { imported: 2, skipped: 0 });
  assert.deepEqual(server.grades, { 'custom-member': 'A+' });
  const before = server.calls.length;

  broken = false;
  const second = await runImport(server, guest, first.progress);
  assert.equal(second.result.ok, true);
  assert.deepEqual(second.counts, { imported: 5, skipped: 0 });
  assert.deepEqual(server.grades, { 'custom-member': 'A+', c2: 'F' });
  assert.equal(addCalls(server.calls, 'custom-member').length, 1, 'the first course is added once');
  assert.equal(addCalls(server.calls, 'c2').length, 1, 'c2 is added once');
  assert.deepEqual(statusBodies(server.calls.slice(before)), [
    { year: 1, term: 'spring', courseId: 'custom-member', status: 'completed', grade: 'A+' },
    { year: 1, term: 'spring', courseId: 'c2', status: 'failed', grade: 'F' },
  ]);
  assert.deepEqual(placed(server.plan), ['1-spring:custom-member=completed,c2=failed,c3=planned', '2-spring:c4=planned', '4-fall:c5=planned']);
});

// ── 가져오기 버튼: 같은 창에서 503 뒤 다시 눌러 200 (V-T1-2 import-neighbors.mjs 의 방식) ──────────────────
// 가져오기 대화상자의 실제 '가져오기' 버튼 onClick 을 부른다. 화면 그리기 대신 React 훅(useState · useEffect · useRef)과
// 세션 · 쿼리 · 알림만 메모리 대역으로 두고, 비회원 스토어(persist)와 clearAllGuestData 는 실제 구현을 메모리 저장소에 붙여 쓴다.
// 이 파일 위쪽의 import 로 이미 만든 스토어는 저장소 없이 만들어졌으므로, 스토어와 대화상자 모듈은 TypeScript 로 새로 옮겨 따로 만든다.
const moduleRequire = createRequire(__filename);
const PROMPT_FILE = 'src/components/providers/GuestPlanImportPrompt.tsx';
type Exports = Record<string, unknown>;

/** file 을 CommonJS 로 옮겨 새 인스턴스로 실행한다. 비회원 스토어끼리의 import 는 같은 새 인스턴스로, 나머지는 overrides → 실제 모듈 */
function freshModule(file: string, overrides: Record<string, unknown>, cache: Map<string, Exports>): Exports {
  const cached = cache.get(file);
  if (cached) return cached;
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const mod = { exports: {} as Exports };
  cache.set(file, mod.exports);
  const load = (spec: string) => {
    if (spec in overrides) return overrides[spec];
    const store = /^(?:\.\/|@\/stores\/)(guest\w*Store)$/.exec(spec);
    if (store) return freshModule(`src/stores/${store[1]}.ts`, overrides, cache);
    return moduleRequire(spec);
  };
  compileFunction(outputText, ['module', 'exports', 'require'], { filename: file })(mod, mod.exports, load);
  return mod.exports;
}

function memoryStorage() {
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
}

/** 렌더러 없이 컴포넌트 함수를 부르는 훅 대역 — 그린 뒤 effect 를 차례로 실행한다 */
function fakeHooks() {
  const slots: unknown[] = [];
  let cursor = 0;
  let effects: Array<() => void> = [];
  const react = {
    useState(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], (next: unknown) => {
        slots[index] = typeof next === 'function' ? (next as (prev: unknown) => unknown)(slots[index]) : next;
      }];
    },
    useEffect(effect: () => void) {
      effects.push(effect);
    },
    useRef(initial: unknown) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
  };
  const render = (component: () => unknown) => {
    cursor = 0;
    effects = [];
    const tree = component();
    for (const effect of effects) effect();
    return tree;
  };
  return { react, render };
}

type Node = { props?: { children?: unknown; onClick?: unknown } } | null | undefined;
/** 그린 트리에서 글자가 '가져오기'인 버튼의 onClick */
function importButton(node: unknown): (() => Promise<void>) | undefined {
  if (!node || typeof node !== 'object') return undefined;
  const props = (node as Node)?.props;
  if (props?.children === '가져오기' && typeof props.onClick === 'function') return props.onClick as () => Promise<void>;
  const children = props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = importButton(child);
    if (found) return found;
  }
  return undefined;
}

test('import button (same window): a 503 on the graded status save keeps guest-plans (A+) and the progress key; pressing again with 200 saves A+ and clears both', async (t) => {
  const saved = {
    localStorage: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
    sessionStorage: Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage'),
    window: Object.getOwnPropertyDescriptor(globalThis, 'window'),
    fetch: Object.getOwnPropertyDescriptor(globalThis, 'fetch'),
  };
  t.after(() => {
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const local = memoryStorage();
  const session = memoryStorage();
  // clearAllGuestData 는 window 가 있을 때만 저장소 열쇠를 지운다 — 브라우저처럼 둔다
  for (const [key, value] of Object.entries({ localStorage: local, sessionStorage: session, window: { localStorage: local, sessionStorage: session } })) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }

  // 회원 계획 대역 (메모리): 성적을 실은 상태 저장은 broken 인 동안 503
  type Entry = { course: { _id: string }; status: Status; grade?: string };
  const member: { _id: string; currentSemester: CurrentSemester; semesters: Array<{ year: number; term: Term; courses: Entry[] }> } = {
    _id: 'p-member', currentSemester: NOW, semesters: [],
  };
  let broken = true;
  const statusReplies: Array<[string, Status, string | null, number]> = [];
  const copy = () => JSON.parse(JSON.stringify(member));
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    writable: true,
    value: async (url: string, options: { method?: string; body?: string } = {}) => {
      const method = options.method ?? 'GET';
      const body = options.body ? JSON.parse(options.body) : undefined;
      if (method === 'GET' && url === '/api/plans') return Response.json({ success: true, data: copy() });
      if (url.endsWith('/semesters')) member.semesters.push({ year: body.year, term: body.term, courses: [] });
      else if (url.endsWith('/courses/status')) {
        if (broken && body.grade) {
          statusReplies.push([body.courseId, body.status, body.grade ?? null, 503]);
          return Response.json({ success: false, error: '일시적으로 저장하지 못했어요.' }, { status: 503 });
        }
        const entry = member.semesters.find((s) => s.year === body.year && s.term === body.term)?.courses.find((c) => c.course._id === body.courseId);
        assert.ok(entry, 'the course is in the requested semester');
        entry.status = body.status;
        if (body.grade) entry.grade = body.grade;
        statusReplies.push([body.courseId, body.status, body.grade ?? null, 200]);
      } else if (url.endsWith('/courses')) {
        member.semesters.find((s) => s.year === body.year && s.term === body.term)!.courses.push({ course: { _id: body.courseId }, status: 'completed' });
      } else assert.fail(`unexpected request ${method} ${url}`);
      return Response.json({ success: true, data: copy() });
    },
  });

  // 비회원 스토어를 메모리 저장소에 붙여 새로 만들고, 비회원 계획(지난 학기 과목 하나, A+)을 둔다
  const cache = new Map<string, Exports>();
  const guestPlanStore = freshModule('src/stores/guestPlanStore.ts', {}, cache).useGuestPlanStore as {
    getState: () => { plan: GuestPlan | null };
    setState: (state: object) => void;
  };
  const guest: GuestPlan = {
    id: 'guest-plan',
    currentSemester: NOW,
    semesters: [{ year: 1, term: 'spring', courses: [{ ...guestCourse('c1', 'completed'), grade: 'A+' }] }],
  };
  guestPlanStore.setState({ plan: JSON.parse(JSON.stringify(guest)), _hasHydrated: true });

  const hooks = fakeHooks();
  const toasts: Array<{ type: string; message: string }> = [];
  const { GuestPlanImportPrompt } = freshModule(PROMPT_FILE, {
    react: hooks.react,
    'next-auth/react': { useSession: () => ({ data: { user: { id: 'member-1', onboardingCompleted: true } }, status: 'authenticated' }) },
    '@tanstack/react-query': {
      useQuery: () => ({ data: copy() }),
      useQueryClient: () => ({ setQueryData() {}, invalidateQueries: async () => undefined }),
    },
    // 컴포넌트가 그리는 동안 부르는 스토어 훅: 렌더러가 없으니 새 스토어의 지금 상태에서 고른다
    '@/stores/guestPlanStore': { useGuestPlanStore: (select: (state: unknown) => unknown) => select(guestPlanStore.getState()) },
    '@/stores/toastStore': { useToastStore: { getState: () => ({ addToast: (toast: { type: string; message: string }) => void toasts.push(toast) }) } },
  }, cache) as { GuestPlanImportPrompt: () => unknown };

  const progressKey = 'guest-import-progress:member-1:guest-plan';
  const storedGrade = () => {
    const raw = local.getItem('guest-plans');
    return raw === null ? null : (JSON.parse(raw).state.plan?.semesters[0]?.courses[0]?.grade ?? 'plan cleared');
  };
  assert.equal(storedGrade(), 'A+', 'the guest plan is persisted before importing');
  assert.equal(hooks.render(GuestPlanImportPrompt), null, 'closed until the effect reads sessionStorage');
  const press = async () => {
    const click = importButton(hooks.render(GuestPlanImportPrompt));
    assert.equal(typeof click, 'function', 'the dialog shows the import button');
    await click!();
  };

  // 1) 성적 저장 503: 멈추고 원본(A+) · 진행 기록을 남긴다
  await press();
  assert.deepEqual(statusReplies, [['c1', 'completed', 'A+', 503]]);
  assert.equal(toasts.at(-1)?.type, 'warning');
  assert.ok(toasts.at(-1)?.message.startsWith('1개 과목 처리 후 중단됐어요.'), toasts.at(-1)?.message);
  assert.equal(storedGrade(), 'A+', 'guest-plans still holds the grade after the 503');
  assert.deepEqual(JSON.parse(session.getItem(progressKey) ?? 'null'), { planId: 'p-member', customIds: {} }, 'the progress key stays');
  assert.deepEqual(member.semesters.flatMap((s) => s.courses.map((c) => [c.course._id, c.grade ?? null])), [['c1', null]]);

  // 2) 같은 창에서 다시 누름 (200): 과목을 다시 넣지 않고 성적을 저장한 뒤 원본과 진행 기록을 지운다
  broken = false;
  await press();
  assert.deepEqual(statusReplies, [['c1', 'completed', 'A+', 503], ['c1', 'completed', 'A+', 200]]);
  assert.deepEqual(member.semesters.flatMap((s) => s.courses.map((c) => [c.course._id, c.status, c.grade ?? null])), [['c1', 'completed', 'A+']]);
  assert.deepEqual(toasts.at(-1), { type: 'success', message: '1개 과목을 가져왔어요.', duration: 10000 });
  assert.equal(local.getItem('guest-plans'), null, 'guest-plans is cleared');
  assert.equal(session.getItem(progressKey), null, 'the progress key is cleared');
});

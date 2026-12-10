import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import type { CurrentSemester, Term } from '../src/types';

// 수강 중인 학기 — 서버 서비스 (가짜 모델, 실제 DB 없음). 선례: tests/plan-custom-course-ownership.test.ts

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/course-planner-test';
process.env.NEXTAUTH_SECRET ||= 'test-nextauth-secret';
process.env.GOOGLE_CLIENT_ID ||= 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET ||= 'test-google-client-secret';

(globalThis as typeof globalThis & {
  mongooseCache?: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
}).mongooseCache = { conn: mongoose, promise: null };

type Status = 'planned' | 'enrolled' | 'completed' | 'failed';
type FakeEntry = { course: mongoose.Types.ObjectId; status: Status; noCredit?: boolean; grade?: string; category?: string };
type FakeSemester = { year: number; term: Term; courses: FakeEntry[] };
type FakePlan = {
  _id: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  semesters: FakeSemester[];
  currentSemester?: CurrentSemester;
  saves: number;
  /** increment() 호출 수 — 저장이 버전을 비교하고 올리게 했는가 (실제 문서에서의 동작은 model 테스트가 본다) */
  increments: number;
  increment(): FakePlan;
  save(): Promise<FakePlan>;
  populate(): Promise<FakePlan>;
};
type FakeQuery<T> = PromiseLike<T> & { lean(): Promise<T>; populate(): FakeQuery<T>; select(): FakeQuery<T> };

const userId = '64c000000000000000000001';
const planId = '64c000000000000000000002';
const ids = Array.from({ length: 12 }, (_, i) => `64c0000000000000000001${String(i).padStart(2, '0')}`);

function createQuery<T>(value: T): FakeQuery<T> {
  const query: FakeQuery<T> = {
    async lean() {
      return value;
    },
    populate() {
      return query;
    },
    select() {
      return query;
    },
    then(onfulfilled, onrejected) {
      return Promise.resolve(value).then(onfulfilled, onrejected);
    },
  };
  return query;
}

const entry = (index: number, status: Status, extra: Partial<FakeEntry> = {}): FakeEntry => ({
  course: new mongoose.Types.ObjectId(ids[index]),
  status,
  category: 'major_elective',
  ...extra,
});

/** 1-1 이수, 1-2 미이수(예전 저장값), 2-1 수강중, 2-2 예정 두 과목 */
function createPlan(currentSemester?: CurrentSemester): FakePlan {
  const plan: FakePlan = {
    _id: new mongoose.Types.ObjectId(planId),
    user: new mongoose.Types.ObjectId(userId),
    semesters: [
      { year: 1, term: 'spring', courses: [entry(0, 'completed', { grade: 'A+' })] },
      { year: 1, term: 'fall', courses: [entry(1, 'failed')] },
      { year: 2, term: 'spring', courses: [entry(2, 'enrolled')] },
      { year: 2, term: 'fall', courses: [entry(3, 'planned'), entry(4, 'planned')] },
    ],
    saves: 0,
    increments: 0,
    increment() {
      plan.increments += 1;
      return plan;
    },
    async save() {
      plan.saves += 1;
      return plan;
    },
    async populate() {
      return plan;
    },
  };
  if (currentSemester) plan.currentSemester = currentSemester;
  return plan;
}

const statusOf = (plan: FakePlan) =>
  plan.semesters.map((s) => `${s.year}-${s.term}:${s.courses.map((c) => `${c.status}${c.noCredit ? '+nc' : ''}`).join(',')}`);

async function load() {
  const [{ default: Plan }, { default: Course }, { default: DepartmentCurriculum }, plan] = await Promise.all([
    import('../src/models/Plan'),
    import('../src/models/Course'),
    import('../src/models/DepartmentCurriculum'),
    import('../src/services/plan.service'),
  ]);
  return {
    planModel: Plan as unknown as {
      findById(id: string): FakeQuery<FakePlan | null>;
      findOne(filter: unknown): Promise<unknown>;
      create(doc: unknown): Promise<unknown>;
    },
    courseModel: Course as unknown as {
      findOne(filter: unknown): Promise<unknown>;
      deleteMany(filter: unknown): Promise<{ deletedCount: number }>;
    },
    curriculumModel: DepartmentCurriculum as unknown as { findOne(filter: unknown): FakeQuery<null> },
    planService: plan.planService,
    PlanInputError: plan.PlanInputError,
  };
}

test('setCurrentSemester stores the value and every recomputed status in one save', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan();
  const findById = t.mock.method(planModel, 'findById', () => createQuery(plan));

  const result = await planService.setCurrentSemester(planId, { kind: 'semester', year: 2, term: 'spring' });

  assert.strictEqual(result, plan as unknown);
  assert.equal(plan.saves, 1);
  assert.equal(findById.mock.callCount(), 1);
  assert.deepEqual(plan.currentSemester, { kind: 'semester', year: 2, term: 'spring' });
  assert.deepEqual(statusOf(plan), ['1-spring:completed', '1-fall:failed+nc', '2-spring:enrolled', '2-fall:planned,planned']);
  assert.equal(plan.semesters[0].courses[0].grade, 'A+', 'other fields stay');
  assert.equal('noCredit' in plan.semesters[0].courses[0], false, 'noCredit is only stored when true');

  // 앞 학기로 바꾸면 미이수 표시는 기억한 채 예정이 되고, 다시 고르면 돌아온다
  await planService.setCurrentSemester(planId, { kind: 'semester', year: 1, term: 'spring' });
  assert.deepEqual(statusOf(plan), ['1-spring:enrolled', '1-fall:planned+nc', '2-spring:planned', '2-fall:planned,planned']);
  await planService.setCurrentSemester(planId, { kind: 'done' });
  assert.deepEqual(statusOf(plan), ['1-spring:completed', '1-fall:failed+nc', '2-spring:completed', '2-fall:completed,completed']);
  await planService.setCurrentSemester(planId, { kind: 'semester', year: 2, term: 'spring' });
  assert.deepEqual(statusOf(plan), ['1-spring:completed', '1-fall:failed+nc', '2-spring:enrolled', '2-fall:planned,planned']);
  assert.equal(plan.saves, 4, 'one save per request');
  assert.equal(plan.increments, 4, 'every save compares and raises the version');
});

test('first choice looks at status only: a course an old writer corrected from failed to completed stays completed', async (t) => {
  const { planModel, planService } = await load();
  // 고르지 않은 계획에 남은 noCredit — 예전 코드는 noCredit 을 모른 채 status 만 이수로 바꿨다
  const plan = createPlan();
  plan.semesters[1].courses[0].status = 'completed';
  plan.semesters[1].courses[0].noCredit = true;
  plan.semesters[3].courses[0].noCredit = true;
  t.mock.method(planModel, 'findById', () => createQuery(plan));

  await planService.setCurrentSemester(planId, { kind: 'done' });
  assert.deepEqual(statusOf(plan), ['1-spring:completed', '1-fall:completed', '2-spring:completed', '2-fall:completed,completed']);
  assert.ok(plan.semesters.every((s) => s.courses.every((c) => !('noCredit' in c))), 'leftover marks are removed');

  // 그 뒤(정해진 계획)에는 noCredit 을 존중한다: 미이수로 바꾸고 앞 학기로 갔다 와도 미이수
  await planService.updateCourseStatus(planId, 1, 'fall', ids[1], 'failed');
  await planService.setCurrentSemester(planId, { kind: 'semester', year: 1, term: 'spring' });
  assert.deepEqual(statusOf(plan), ['1-spring:enrolled', '1-fall:planned+nc', '2-spring:planned', '2-fall:planned,planned']);
  await planService.setCurrentSemester(planId, { kind: 'done' });
  assert.deepEqual(statusOf(plan), ['1-spring:completed', '1-fall:failed+nc', '2-spring:completed', '2-fall:completed,completed']);
});

test('setCurrentSemester does not create semesters and accepts a value whose semester is not in the plan', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan();
  t.mock.method(planModel, 'findById', () => createQuery(plan));

  await planService.setCurrentSemester(planId, { kind: 'semester', year: 4, term: 'fall' });

  assert.equal(plan.semesters.length, 4);
  assert.deepEqual(plan.currentSemester, { kind: 'semester', year: 4, term: 'fall' });
  assert.deepEqual(statusOf(plan), ['1-spring:completed', '1-fall:failed+nc', '2-spring:completed', '2-fall:completed,completed']);
});

test('setCurrentSemester: a missing plan is null, an invalid value is a PlanInputError before any read', async (t) => {
  const { planModel, planService, PlanInputError } = await load();
  const findById = t.mock.method(planModel, 'findById', () => createQuery(null));

  assert.equal(await planService.setCurrentSemester(planId, { kind: 'done' }), null);
  assert.equal(findById.mock.callCount(), 1);

  for (const value of [null, {}, { kind: 'semester', year: 7, term: 'spring' }, { kind: 'semester', year: 1, term: 'winter' }, 'done']) {
    await assert.rejects(planService.setCurrentSemester(planId, value), (error: unknown) => {
      assert.ok(error instanceof PlanInputError);
      assert.equal(error.message, '수강 중인 학기가 올바르지 않아요.');
      return true;
    });
  }
  assert.equal(findById.mock.callCount(), 1, 'invalid values are rejected before reading the plan');
});

test('addCourseToSemester: a decided plan sets the status from the slot, an undecided plan adds it as planned', async (t) => {
  const { planModel, courseModel, curriculumModel, planService } = await load();
  t.mock.method(curriculumModel, 'findOne', () => createQuery(null));
  const official = (index: number) => ({ _id: new mongoose.Types.ObjectId(ids[index]), category: 'major_elective', createdBy: null });

  const cases: Array<[CurrentSemester | undefined, number, Term, Status]> = [
    [{ kind: 'semester', year: 2, term: 'spring' }, 1, 'spring', 'completed'],
    [{ kind: 'semester', year: 2, term: 'spring' }, 2, 'spring', 'enrolled'],
    [{ kind: 'semester', year: 2, term: 'spring' }, 3, 'fall', 'planned'],
    [{ kind: 'done' }, 6, 'fall', 'completed'],
    [undefined, 1, 'spring', 'planned'],
    [undefined, 4, 'fall', 'planned'],
  ];
  for (const [index, [currentSemester, year, term, expected]] of cases.entries()) {
    const plan = createPlan(currentSemester);
    const findById = t.mock.method(planModel, 'findById', () => createQuery(plan));
    const findOne = t.mock.method(courseModel, 'findOne', async () => official(6 + (index % 6)));

    await planService.addCourseToSemester({ planId, actorId: userId, year, term, courseId: ids[6 + (index % 6)] });

    const added = plan.semesters.find((s) => s.year === year && s.term === term)?.courses.at(-1);
    assert.equal(added?.course.toString(), ids[6 + (index % 6)]);
    assert.equal(added?.status, expected, `${JSON.stringify(currentSemester)} ${year}-${term}`);
    assert.equal(added && 'noCredit' in added, false);
    assert.equal(plan.saves, 1);
    findById.mock.restore();
    findOne.mock.restore();
  }
});

test('moveCourse: a decided plan takes the destination status and clears noCredit; an undecided plan keeps the status and clears a leftover noCredit', async (t) => {
  const { planModel, planService } = await load();

  const decided = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  decided.semesters[1].courses[0].noCredit = true;
  let mock = t.mock.method(planModel, 'findById', () => createQuery(decided));
  await planService.moveCourse(planId, 1, 'fall', 1, 'spring', ids[1]);
  assert.deepEqual(decided.semesters[0].courses.at(-1), entry(1, 'completed'), 'past → past: completed, noCredit cleared');
  await planService.moveCourse(planId, 1, 'spring', 2, 'spring', ids[0]);
  assert.equal(decided.semesters[2].courses.at(-1)?.status, 'enrolled');
  await planService.moveCourse(planId, 2, 'spring', 4, 'fall', ids[2]);
  assert.deepEqual(decided.semesters.at(-1), { year: 4, term: 'fall', courses: [entry(2, 'planned')] });
  assert.equal(decided.saves, 3);
  mock.mock.restore();

  // 같은 학기 안의 요청은 옮김이 아니다 — 상태 그대로
  const same = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  same.semesters[1].courses[0].noCredit = true;
  mock = t.mock.method(planModel, 'findById', () => createQuery(same));
  await planService.moveCourse(planId, 1, 'fall', 1, 'fall', ids[1]);
  assert.deepEqual(same.semesters[1].courses, [entry(1, 'failed', { noCredit: true })]);
  mock.mock.restore();

  const undecided = createPlan();
  undecided.semesters[1].courses[0].noCredit = true;
  mock = t.mock.method(planModel, 'findById', () => createQuery(undecided));
  await planService.moveCourse(planId, 1, 'fall', 3, 'spring', ids[1]);
  await planService.moveCourse(planId, 1, 'spring', 2, 'fall', ids[0]);
  // 고르지 않은 계획: 상태는 그대로, 남아 있던 미이수 표시는 지운다
  assert.deepEqual(undecided.semesters.find((s) => s.year === 3)?.courses, [entry(1, 'failed')]);
  assert.equal('noCredit' in (undecided.semesters.find((s) => s.year === 3)?.courses[0] ?? {}), false);
  assert.deepEqual(undecided.semesters[3].courses.at(-1), entry(0, 'completed', { grade: 'A+' }));
  mock.mock.restore();
});

test('updateCourseStatus in a decided plan: past courses switch between completed and failed with noCredit', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  t.mock.method(planModel, 'findById', () => createQuery(plan));
  await planService.setCurrentSemester(planId, { kind: 'semester', year: 2, term: 'spring' });

  await planService.updateCourseStatus(planId, 1, 'spring', ids[0], 'failed');
  assert.deepEqual(plan.semesters[0].courses[0], entry(0, 'failed', { grade: 'A+', noCredit: true }));
  await planService.updateCourseStatus(planId, 1, 'fall', ids[1], 'completed');
  assert.deepEqual(plan.semesters[1].courses[0], entry(1, 'completed'));
  assert.equal('noCredit' in plan.semesters[1].courses[0], false);
  // 이미 같은 상태: 성공, 변화 없음 (수강 중인 학기 과목의 '수강중' 포함)
  const before = statusOf(plan);
  await planService.updateCourseStatus(planId, 1, 'fall', ids[1], 'completed');
  await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled');
  await planService.updateCourseStatus(planId, 2, 'fall', ids[3], 'planned');
  assert.deepEqual(statusOf(plan), before);
  // 정해진 계획의 상태 변경 저장은 버전을 올린다 (setCurrentSemester 1번 + 상태 변경 5번)
  assert.equal(plan.increments, 6);
});

test('updateCourseStatus in a decided plan rejects courses in the current and later semesters and planned/enrolled requests', async (t) => {
  const { planModel, planService, PlanInputError } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  t.mock.method(planModel, 'findById', () => createQuery(plan));
  await planService.setCurrentSemester(planId, { kind: 'semester', year: 2, term: 'spring' });
  const saves = plan.saves;
  const before = statusOf(plan);

  const rejected: Array<[number, Term, number, Status, string]> = [
    [2, 'spring', 2, 'completed', '지난 학기 과목만 이수 여부를 바꿀 수 있어요.'],
    [2, 'spring', 2, 'failed', '지난 학기 과목만 이수 여부를 바꿀 수 있어요.'],
    [2, 'fall', 3, 'completed', '지난 학기 과목만 이수 여부를 바꿀 수 있어요.'],
    [2, 'fall', 3, 'enrolled', '지난 학기 과목만 이수 여부를 바꿀 수 있어요.'],
    [1, 'spring', 0, 'planned', '지난 학기 과목은 이수 또는 미이수로만 바꿀 수 있어요.'],
    [1, 'spring', 0, 'enrolled', '지난 학기 과목은 이수 또는 미이수로만 바꿀 수 있어요.'],
  ];
  for (const [year, term, index, status, message] of rejected) {
    await assert.rejects(planService.updateCourseStatus(planId, year, term, ids[index], status, 'B'), (error: unknown) => {
      assert.ok(error instanceof PlanInputError, `${year}-${term} ${status}`);
      assert.equal(error.message, message);
      return true;
    });
  }
  assert.equal(plan.saves, saves, 'nothing is saved');
  assert.deepEqual(statusOf(plan), before);
  assert.equal(plan.semesters[0].courses[0].grade, 'A+');
});

test('updateCourseStatus in an undecided plan takes all four values and never stores noCredit (a leftover one is removed)', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan();
  plan.semesters[3].courses[0].noCredit = true;
  plan.semesters[1].courses[0].noCredit = true;
  t.mock.method(planModel, 'findById', () => createQuery(plan));

  for (const status of ['enrolled', 'completed', 'failed', 'planned'] as Status[]) {
    await planService.updateCourseStatus(planId, 2, 'fall', ids[3], status);
    assert.equal(plan.semesters[3].courses[0].status, status);
    assert.equal('noCredit' in plan.semesters[3].courses[0], false, status);
  }
  // 가져오기의 고르지 않은 분기가 보내는 'failed' 도 표시를 만들지 않는다
  await planService.updateCourseStatus(planId, 1, 'fall', ids[1], 'failed');
  assert.deepEqual(plan.semesters[1].courses[0], entry(1, 'failed'));
  assert.equal(plan.currentSemester, undefined, 'a status change does not choose a value');
  assert.equal(plan.saves, 5);
  assert.equal(plan.increments, 0, 'saves in an undecided plan are as before');
});

test('reset, clear and remove semester keep the current semester', async (t) => {
  const { planModel, courseModel, planService } = await load();
  t.mock.method(courseModel, 'deleteMany', async () => ({ deletedCount: 0 }));
  const value: CurrentSemester = { kind: 'semester', year: 2, term: 'spring' };

  const reset = createPlan(value);
  let mock = t.mock.method(planModel, 'findById', () => createQuery(reset));
  await planService.resetPlan(planId, userId);
  assert.deepEqual(reset.semesters, []);
  assert.deepEqual(reset.currentSemester, value);
  mock.mock.restore();

  const cleared = createPlan(value);
  mock = t.mock.method(planModel, 'findById', () => createQuery(cleared));
  await planService.clearSemester(planId, 2, 'spring', userId);
  assert.deepEqual(cleared.semesters[2].courses, []);
  assert.deepEqual(cleared.currentSemester, value);
  mock.mock.restore();

  // 가리키는 학기를 지워도 값은 남는다
  const removed = createPlan(value);
  mock = t.mock.method(planModel, 'findById', () => createQuery(removed));
  await planService.removeSemester(planId, 2, 'spring', userId);
  assert.equal(removed.semesters.length, 3);
  assert.deepEqual(removed.currentSemester, value);
  mock.mock.restore();
});

test('reads do not write: findOrCreateByUser, findById and findByUser leave a legacy plan without a value untouched', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan();
  const snapshot = statusOf(plan);
  const findOne = t.mock.method(planModel, 'findOne', (() => createQuery(plan)) as unknown as (filter: unknown) => Promise<unknown>);
  const create = t.mock.method(planModel, 'create', async () => assert.fail('an existing plan is not created again'));
  t.mock.method(planModel, 'findById', () => createQuery(plan));

  await planService.findOrCreateByUser(userId);
  await planService.findById(planId);
  await planService.findByUser(userId);

  assert.equal(plan.saves, 0);
  assert.equal(create.mock.callCount(), 0);
  assert.equal(findOne.mock.callCount(), 2);
  assert.equal('currentSemester' in plan, false);
  assert.deepEqual(statusOf(plan), snapshot);
  assert.ok(plan.semesters.every((s) => s.courses.every((c) => !('noCredit' in c))));
});

test('a new plan is created without a value', async (t) => {
  const { planModel, planService } = await load();
  const created: unknown[] = [];
  t.mock.method(planModel, 'findOne', async () => null);
  t.mock.method(planModel, 'create', async (doc: Record<string, unknown>) => {
    created.push(doc);
    return { ...doc, populate: async () => undefined };
  });

  await planService.findOrCreateByUser(userId);
  assert.deepEqual(created, [{ user: userId, semesters: [] }]);
});

test('completeOnboarding stores the current semester before marking the user onboarded, and is the same as before without it', async (t) => {
  const [{ onboardingService, userService, graduationRequirementService, planService }] = await Promise.all([
    import('../src/services'),
  ]);
  const calls: string[] = [];
  const basePlan = { _id: new mongoose.Types.ObjectId(planId) };
  t.mock.method(userService, 'update', async (id: string, update: Record<string, unknown>) => {
    calls.push(`update:${id}:${update.onboardingCompleted}:${'currentSemester' in update}`);
    return { _id: id };
  });
  t.mock.method(graduationRequirementService, 'upsert', async () => {
    calls.push('upsert');
    return { ok: true };
  });
  t.mock.method(planService, 'findOrCreateByUser', async (id: string) => {
    calls.push(`plan:${id}`);
    return basePlan;
  });
  const setCurrent = t.mock.method(planService, 'setCurrentSemester', async (id: string, value: CurrentSemester) => {
    calls.push(`current:${id}:${JSON.stringify(value)}`);
    return basePlan;
  });
  const input = {
    departmentId: 'dept',
    majorType: 'single' as const,
    enrollmentYear: 2024,
    graduationRequirements: { majorType: 'single' as const } as never,
  };

  await onboardingService.completeOnboarding(userId, { ...input, currentSemester: { kind: 'semester', year: 3, term: 'spring' } });
  assert.deepEqual(calls, [
    `plan:${userId}`,
    `current:${planId}:{"kind":"semester","year":3,"term":"spring"}`,
    `update:${userId}:true:false`,
    'upsert',
  ]);

  calls.length = 0;
  await onboardingService.completeOnboarding(userId, input);
  assert.deepEqual(calls, [`update:${userId}:true:false`, 'upsert']);

  // 저장이 실패하면 온보딩 완료로 표시하지 않는다 (다시 시도할 수 있다)
  calls.length = 0;
  setCurrent.mock.mockImplementation(async () => {
    throw new Error('db down');
  });
  await assert.rejects(onboardingService.completeOnboarding(userId, { ...input, currentSemester: { kind: 'done' } }), /db down/);
  assert.deepEqual(calls, [`plan:${userId}`]);
});

test('completeOnboarding with the real plan service saves the value and is idempotent', async (t) => {
  const [{ onboardingService, userService, graduationRequirementService }, { planModel }] = await Promise.all([
    import('../src/services'),
    load(),
  ]);
  const plan = createPlan();
  t.mock.method(userService, 'update', async (id: string) => ({ _id: id }));
  t.mock.method(graduationRequirementService, 'upsert', async () => ({ ok: true }));
  t.mock.method(planModel, 'findOne', (() => createQuery(plan)) as unknown as (filter: unknown) => Promise<unknown>);
  t.mock.method(planModel, 'findById', () => createQuery(plan));
  const input = {
    departmentId: 'dept',
    majorType: 'single' as const,
    enrollmentYear: 2024,
    graduationRequirements: { majorType: 'single' as const } as never,
    currentSemester: { kind: 'semester', year: 1, term: 'fall' } as CurrentSemester,
  };

  await onboardingService.completeOnboarding(userId, input);
  const first = statusOf(plan);
  assert.deepEqual(plan.currentSemester, { kind: 'semester', year: 1, term: 'fall' });
  assert.deepEqual(first, ['1-spring:completed', '1-fall:enrolled+nc', '2-spring:planned', '2-fall:planned,planned']);
  await onboardingService.completeOnboarding(userId, input);
  assert.deepEqual(statusOf(plan), first);
  assert.equal(plan.saves, 2);
});

// ============================================
// 성적 (grade) — 상태 변경 요청에 실린 성적의 저장 · 지움 · 거절, 옮기기 · 수강 중인 학기 변경 뒤의 저장값
// ============================================

const gradeOf = (plan: FakePlan, semester: number) => plan.semesters[semester].courses[0];

test('updateCourseStatus stores a grade with its status, null removes the key, and a status-only change keeps the stored grade', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  t.mock.method(planModel, 'findById', () => createQuery(plan));

  // 지난 학기 이수 과목에 성적 (저장돼 있던 A+ 를 바꾼다)
  await planService.updateCourseStatus(planId, 1, 'spring', ids[0], 'completed', 'B+');
  assert.deepEqual(gradeOf(plan, 0), entry(0, 'completed', { grade: 'B+' }));
  // null = 지움: 키가 사라진다
  await planService.updateCourseStatus(planId, 1, 'spring', ids[0], 'completed', null);
  assert.deepEqual(gradeOf(plan, 0), entry(0, 'completed'));
  assert.equal('grade' in gradeOf(plan, 0), false);
  await planService.updateCourseStatus(planId, 1, 'spring', ids[0], 'completed', 'A+');
  assert.equal(gradeOf(plan, 0).grade, 'A+');
  // 성적 없이 상태만: 저장된 성적은 그대로 (새 상태와 맞지 않아도 지우지 않는다 — 읽는 쪽이 가린다)
  await planService.updateCourseStatus(planId, 1, 'spring', ids[0], 'failed');
  assert.deepEqual(gradeOf(plan, 0), entry(0, 'failed', { grade: 'A+', noCredit: true }));
  // 미이수 + F, 상태가 같고 성적만 바뀌는 요청도 저장된다
  await planService.updateCourseStatus(planId, 1, 'spring', ids[0], 'failed', 'F');
  assert.deepEqual(gradeOf(plan, 0), entry(0, 'failed', { grade: 'F', noCredit: true }));
  const saves = plan.saves;
  await planService.updateCourseStatus(planId, 1, 'spring', ids[0], 'failed', 'NP');
  assert.deepEqual(gradeOf(plan, 0), entry(0, 'failed', { grade: 'NP', noCredit: true }));
  assert.equal(plan.saves, saves + 1, 'a grade-only change is saved');
  // 이수로 돌리며 통과 성적 · P
  await planService.updateCourseStatus(planId, 1, 'spring', ids[0], 'completed', 'P');
  assert.deepEqual(gradeOf(plan, 0), entry(0, 'completed', { grade: 'P' }));
  await planService.updateCourseStatus(planId, 1, 'fall', ids[1], 'completed', 'D0');
  assert.deepEqual(gradeOf(plan, 1), entry(1, 'completed', { grade: 'D0' }));
  assert.equal(plan.saves, 8);
  assert.equal(plan.increments, 8, 'a decided plan still compares and raises the version');
});

test('updateCourseStatus rejects a grade that does not match the new status or is not in the list, and saves nothing', async (t) => {
  const { planModel, planService, PlanInputError } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  plan.semesters[1].courses[0].noCredit = true;
  t.mock.method(planModel, 'findById', () => createQuery(plan));
  const before = JSON.stringify(plan.semesters);

  const rejected: Array<[number, Term, number, Status, string | null, string]> = [
    [1, 'spring', 0, 'completed', 'F', '성적과 이수 여부가 맞지 않아요.'],
    [1, 'spring', 0, 'completed', 'NP', '성적과 이수 여부가 맞지 않아요.'],
    [1, 'spring', 0, 'failed', 'A+', '성적과 이수 여부가 맞지 않아요.'],
    [1, 'fall', 1, 'failed', 'P', '성적과 이수 여부가 맞지 않아요.'],
    [1, 'spring', 0, 'completed', 'Z', '성적 값이 올바르지 않아요.'],
    [1, 'spring', 0, 'completed', 'A', '성적 값이 올바르지 않아요.'],
    [1, 'spring', 0, 'completed', 'a+', '성적 값이 올바르지 않아요.'],
    [1, 'spring', 0, 'completed', '', '성적 값이 올바르지 않아요.'],
    [1, 'fall', 1, 'failed', ' F', '성적 값이 올바르지 않아요.'],
    // 상태 규칙이 먼저다: 수강 중인 학기 과목은 성적이 맞아도 상태 규칙의 사유로 거절
    [2, 'spring', 2, 'completed', 'A+', '지난 학기 과목만 이수 여부를 바꿀 수 있어요.'],
  ];
  for (const [year, term, index, status, grade, message] of rejected) {
    await assert.rejects(planService.updateCourseStatus(planId, year, term, ids[index], status, grade), (error: unknown) => {
      assert.ok(error instanceof PlanInputError, `${year}-${term} ${status} ${grade}`);
      assert.equal(error.message, message, `${year}-${term} ${status} ${grade}`);
      return true;
    });
  }
  assert.equal(plan.saves, 0, 'nothing is saved');
  assert.equal(plan.increments, 0);
  assert.equal(JSON.stringify(plan.semesters), before, 'neither status nor grade changes');
});

test('updateCourseStatus in an undecided plan: the same grade rule on the four statuses, never a noCredit', async (t) => {
  const { planModel, planService, PlanInputError } = await load();
  const plan = createPlan();
  t.mock.method(planModel, 'findById', () => createQuery(plan));

  await planService.updateCourseStatus(planId, 2, 'fall', ids[3], 'completed', 'A0');
  assert.deepEqual(gradeOf(plan, 3), entry(3, 'completed', { grade: 'A0' }));
  await assert.rejects(planService.updateCourseStatus(planId, 2, 'fall', ids[3], 'planned', 'A0'), PlanInputError);
  // 수강중: 상태는 그대로 어느 성적이든 저장한다 — 정하지 않은 계획이라 F 여도 미이수 표시는 쓰지 않는다
  await planService.updateCourseStatus(planId, 2, 'fall', ids[3], 'enrolled', 'F');
  assert.deepEqual(gradeOf(plan, 3), entry(3, 'enrolled', { grade: 'F' }));
  await planService.updateCourseStatus(planId, 2, 'fall', ids[3], 'completed', 'A0');
  // 성적 없이 예정으로: 저장값은 남고(읽는 쪽이 가린다), null 이면 지운다
  await planService.updateCourseStatus(planId, 2, 'fall', ids[3], 'planned');
  assert.deepEqual(gradeOf(plan, 3), entry(3, 'planned', { grade: 'A0' }));
  await planService.updateCourseStatus(planId, 2, 'fall', ids[3], 'planned', null);
  assert.deepEqual(gradeOf(plan, 3), entry(3, 'planned'));
  await planService.updateCourseStatus(planId, 1, 'fall', ids[1], 'failed', 'F');
  assert.deepEqual(gradeOf(plan, 1), entry(1, 'failed', { grade: 'F' }));
  assert.equal(plan.saves, 6);
  assert.equal(plan.increments, 0, 'saves in an undecided plan are as before');
  assert.ok(plan.semesters.every((s) => s.courses.every((c) => !('noCredit' in c))));
});

test('moving a course and changing the current semester keep the stored grade', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  t.mock.method(planModel, 'findById', () => createQuery(plan));
  await planService.updateCourseStatus(planId, 1, 'fall', ids[1], 'failed', 'F');

  // 지난 학기 → 지난 학기: 이수가 되고 미이수 표시는 지워지지만 성적 F 는 남는다 (상태와 맞지 않아 읽히지 않는다)
  await planService.moveCourse(planId, 1, 'fall', 1, 'spring', ids[1]);
  assert.deepEqual(plan.semesters[0].courses.at(-1), entry(1, 'completed', { grade: 'F' }));
  // 지난 학기 → 뒤 학기: 예정이 되어도 A+ 는 남는다
  await planService.moveCourse(planId, 1, 'spring', 2, 'fall', ids[0]);
  assert.deepEqual(plan.semesters[3].courses.at(-1), entry(0, 'planned', { grade: 'A+' }));

  // 수강 중인 학기를 앞으로 · 뒤로 바꿔도 성적은 그대로
  await planService.setCurrentSemester(planId, { kind: 'semester', year: 1, term: 'spring' });
  // 수강중이 된 1-1 의 과목은 넣어 둔 F 가 보인다 — 그 학기가 다시 지난 학기가 되면 F 대로 미이수가 된다
  assert.deepEqual(plan.semesters[0].courses.at(-1), entry(1, 'enrolled', { grade: 'F' }));
  await planService.setCurrentSemester(planId, { kind: 'done' });
  assert.deepEqual(plan.semesters[3].courses.at(-1), entry(0, 'completed', { grade: 'A+' }), 'A+ matches again once the course is completed');
  assert.deepEqual(plan.semesters[0].courses.at(-1), entry(1, 'failed', { grade: 'F', noCredit: true }));
  const grades = plan.semesters.flatMap((s) => s.courses.filter((c) => c.grade).map((c) => `${c.course.toString()}=${c.grade}`));
  assert.deepEqual(grades, [`${ids[1]}=F`, `${ids[0]}=A+`]);
});

test('findByUserForAdmin returns the plan without any grade, leaving the student read and the stored plan untouched', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  plan.semesters[1].courses[0].grade = 'F';
  plan.semesters[1].courses[0].noCredit = true;
  plan.semesters[3].courses[1].grade = 'B0';
  // 학기 · 과목 객체의 얕은 복사 (ObjectId 는 그대로 둔다)
  const source = plan.semesters.map((s) => ({ ...s, courses: s.courses.map((c) => ({ ...c })) }));
  t.mock.method(planModel, 'findOne', (() => createQuery(plan)) as unknown as (filter: unknown) => Promise<unknown>);

  const admin = (await planService.findByUserForAdmin(userId)) as unknown as FakePlan;
  assert.ok(admin);
  assert.ok(admin.semesters.every((s) => s.courses.every((c) => !('grade' in c))), 'no grade key in the admin response');
  // 그 밖의 필드와 모양은 그대로 (성적만 빠진다)
  const withoutGrades = source.map((s) => ({ ...s, courses: s.courses.map(({ course, status, category, noCredit }) => ({ course, status, category, ...(noCredit ? { noCredit } : {}) })) }));
  assert.deepEqual(admin.semesters, withoutGrades);
  assert.deepEqual(admin.currentSemester, plan.currentSemester);
  assert.equal(String(admin._id), planId);
  assert.equal(String(admin.user), userId);
  // JSON 응답에도 성적이 없다
  assert.doesNotMatch(JSON.stringify({ success: true, data: admin }), /"grade"/);

  // 학생 본인의 조회와 저장된 계획은 그대로
  assert.deepEqual(plan.semesters, source);
  const own = (await planService.findByUser(userId)) as unknown as FakePlan;
  assert.equal(own.semesters[0].courses[0].grade, 'A+');
  assert.equal(plan.saves, 0);

  t.mock.method(planModel, 'findOne', (() => createQuery(null)) as unknown as (filter: unknown) => Promise<unknown>);
  assert.equal(await planService.findByUserForAdmin(userId), null);

  // 타입(tsc 가 확인): 관리자 조회는 읽기 전용 보기다 — Mongoose 문서 메서드와 과목 성적이 없다
  const probe = (view: NonNullable<Awaited<ReturnType<typeof planService.findByUserForAdmin>>>) => {
    // @ts-expect-error -- 문서 메서드(save)가 없다
    const save = view.save;
    // @ts-expect-error -- 과목에 성적이 없다
    const grade = view.semesters[0].courses[0].grade;
    // @ts-expect-error -- 읽기 전용이다
    view.semesters[0].courses[0].status = 'completed';
    return [save, grade];
  };
  assert.equal(typeof probe, 'function');
});

test('the admin plan route reads the plan through the grade-free service read', async () => {
  const { readFile } = await import('node:fs/promises');
  const { resolve } = await import('node:path');
  const text = await readFile(resolve(process.cwd(), 'src/app/api/admin/users/[id]/plan/route.ts'), 'utf8');
  assert.match(text, /^\/\*\*\r?\n \* @api-separable\r?\n \* @endpoint GET \/api\/admin\/users\/:id\/plan[^\n]*\n \* @service planService\.findByUserForAdmin\r?\n/);
  assert.match(text, /const plan = await planService\.findByUserForAdmin\(id\);/);
  assert.doesNotMatch(text, /planService\.findByUser\(/);
});

test('anonymous department plans carry no grade (the detail picks its fields)', async (t) => {
  const [{ statisticsService }, models, { createAnonymousPlanId }, { statsCache }] = await Promise.all([
    import('../src/services/statistics.service'),
    import('../src/models'),
    import('../src/lib/security/anonymous-plan-id'),
    import('../src/lib/cache'),
  ]);
  const departmentId = '64c000000000000000000009';
  const official = (index: number, credits = 3) => ({ _id: new mongoose.Types.ObjectId(ids[index]), code: `C${index}`, name: `과목 ${index}`, credits, category: 'major_elective', createdBy: null });
  const stored = {
    _id: new mongoose.Types.ObjectId(planId),
    user: new mongoose.Types.ObjectId(userId),
    semesters: [
      { year: 1, term: 'spring', courses: [{ course: official(0), status: 'completed', grade: 'A+', category: 'major_required' }, { course: official(1), status: 'failed', grade: 'F', noCredit: true }] },
      { year: 1, term: 'fall', courses: [{ course: official(2), status: 'completed', grade: 'B0' }] },
    ],
  };
  t.mock.method(models.User, 'find', (() => createQuery([{ _id: stored.user }])) as never);
  t.mock.method(models.Plan, 'find', (() => createQuery([stored])) as never);
  t.mock.method(models.Plan, 'findById', (() => createQuery(stored)) as never);
  t.mock.method(models.DepartmentCurriculum, 'find', (() => ({ sort: () => ({ select: () => ({ lean: async () => [] }) }) })) as never);
  const clearCache = () => {
    statsCache.invalidatePrefix(`anon-plan-detail:${departmentId}:`);
    statsCache.invalidate(`dept-plans:${departmentId}`);
  };
  clearCache();
  t.after(clearCache);

  const anonymousId = createAnonymousPlanId(planId, departmentId, process.env.NEXTAUTH_SECRET!);
  const detail = await statisticsService.getAnonymousPlanDetail(anonymousId, departmentId);
  assert.ok(detail);
  assert.deepEqual(detail.semesters, [
    { year: 1, term: 'spring', courses: [
      { code: 'C0', name: '과목 0', credits: 3, category: 'major_required' },
      { code: 'C1', name: '과목 1', credits: 3, category: 'major_elective' },
    ] },
    { year: 1, term: 'fall', courses: [{ code: 'C2', name: '과목 2', credits: 3, category: 'major_elective' }] },
  ]);
  const list = await statisticsService.getAnonymousPlans(departmentId, 'someone-else', 1, 10);
  assert.deepEqual(list.plans, [{ anonymousId, totalCredits: 9, totalCourses: 3, semesterCount: 2 }]);
  assert.doesNotMatch(JSON.stringify({ detail, list }), /"grade"|"status"|"noCredit"|A\+|"B0"/);
});

// ── 수강 중인 학기 과목의 성적 (current-semester-grade T1) ──────────────────

test('updateCourseStatus on a current-semester course: the grade is saved, the status stays enrolled and the mark follows the grade', async (t) => {
  const { planModel, planService, PlanInputError } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  t.mock.method(planModel, 'findById', () => createQuery(plan));

  await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled', 'B+');
  assert.deepEqual(gradeOf(plan, 2), entry(2, 'enrolled', { grade: 'B+' }));
  await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled', 'F');
  assert.deepEqual(gradeOf(plan, 2), entry(2, 'enrolled', { grade: 'F', noCredit: true }));
  // 성적 없는 요청: 표시 · 성적 그대로
  await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled');
  assert.deepEqual(gradeOf(plan, 2), entry(2, 'enrolled', { grade: 'F', noCredit: true }));
  await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled', 'A0');
  assert.deepEqual(gradeOf(plan, 2), entry(2, 'enrolled', { grade: 'A0' }));
  assert.equal('noCredit' in gradeOf(plan, 2), false);
  await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled', 'NP');
  assert.deepEqual(gradeOf(plan, 2), entry(2, 'enrolled', { grade: 'NP', noCredit: true }));
  await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled', null);
  assert.deepEqual(gradeOf(plan, 2), entry(2, 'enrolled'));
  assert.equal(plan.saves, 6);
  assert.equal(plan.increments, 6);

  // 상태는 바꿀 수 없다 · 목록에 없는 성적은 거절 — 사유는 지금과 같고 아무것도 저장하지 않는다
  const before = JSON.stringify(plan.semesters);
  const rejected: Array<[Status, string | null, string]> = [
    ['completed', 'A+', '지난 학기 과목만 이수 여부를 바꿀 수 있어요.'],
    ['failed', 'F', '지난 학기 과목만 이수 여부를 바꿀 수 있어요.'],
    ['planned', null, '지난 학기 과목만 이수 여부를 바꿀 수 있어요.'],
    ['enrolled', 'A', '성적 값이 올바르지 않아요.'],
  ];
  for (const [status, grade, message] of rejected) {
    await assert.rejects(planService.updateCourseStatus(planId, 2, 'spring', ids[2], status, grade), (error: unknown) => {
      assert.ok(error instanceof PlanInputError, `${status} ${grade}`);
      assert.equal(error.message, message, `${status} ${grade}`);
      return true;
    });
  }
  assert.equal(JSON.stringify(plan.semesters), before);
  assert.equal(plan.saves, 6);
});

test('setCurrentSemester: a graded enrolled course becomes what its grade says once its semester is past, and the grade stays', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  plan.semesters[2].courses.push(entry(5, 'enrolled'), entry(6, 'enrolled'));
  t.mock.method(planModel, 'findById', () => createQuery(plan));
  await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled', 'A+');
  await planService.updateCourseStatus(planId, 2, 'spring', ids[5], 'enrolled', 'F');

  await planService.setCurrentSemester(planId, { kind: 'semester', year: 2, term: 'fall' });
  assert.deepEqual(plan.semesters[2].courses, [
    entry(2, 'completed', { grade: 'A+' }),
    entry(5, 'failed', { grade: 'F', noCredit: true }),
    entry(6, 'completed'),
  ]);
  await planService.setCurrentSemester(planId, { kind: 'semester', year: 2, term: 'spring' });
  assert.deepEqual(plan.semesters[2].courses, [
    entry(2, 'enrolled', { grade: 'A+' }),
    entry(5, 'enrolled', { grade: 'F', noCredit: true }),
    entry(6, 'enrolled'),
  ]);
});

test('findByUserForAdmin leaves out a current-semester grade too', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  plan.semesters[2].courses[0].grade = 'A+';
  t.mock.method(planModel, 'findOne', (() => createQuery(plan)) as unknown as (filter: unknown) => Promise<unknown>);
  const admin = (await planService.findByUserForAdmin(userId)) as unknown as FakePlan;
  assert.doesNotMatch(JSON.stringify(admin), /"grade"/);
  assert.equal(plan.semesters[2].courses[0].grade, 'A+', 'the stored plan keeps it');
});

// ── 관리자 응답의 미이수 표시 (current-semester-grade T1-fix1 B2) ────────────────

test('findByUserForAdmin: a current-semester course looks the same whatever grade the student picks (no grade, no derived noCredit); a past failed course keeps failed + noCredit', async (t) => {
  const { planModel, planService } = await load();
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  plan.semesters[1].courses[0].noCredit = true; // 1-2 지난 학기 미이수
  t.mock.method(planModel, 'findById', () => createQuery(plan));
  t.mock.method(planModel, 'findOne', (() => createQuery(plan)) as unknown as (filter: unknown) => Promise<unknown>);
  const adminCourse = async (semester: number) => {
    const admin = (await planService.findByUserForAdmin(userId)) as unknown as FakePlan;
    return JSON.parse(JSON.stringify(admin.semesters[semester].courses[0]));
  };

  const first = await adminCourse(2);
  assert.deepEqual(first, { course: ids[2], status: 'enrolled', category: 'major_elective' });
  for (const grade of ['A+', 'F', 'NP', 'P', null] as const) {
    await planService.updateCourseStatus(planId, 2, 'spring', ids[2], 'enrolled', grade);
    // 저장값은 성적과 표시를 갖는다 (F · NP 면 noCredit) — 관리자 응답은 처음과 같다
    assert.equal(gradeOf(plan, 2).grade, grade ?? undefined, `stored ${grade}`);
    assert.equal(gradeOf(plan, 2).noCredit === true, grade === 'F' || grade === 'NP', `stored mark ${grade}`);
    assert.deepEqual(await adminCourse(2), first, `admin view after ${grade}`);
  }
  // 지난 학기 미이수는 관리자가 보는 값 — 그대로 있다
  assert.deepEqual(await adminCourse(1), { course: ids[1], status: 'failed', category: 'major_elective', noCredit: true });
});

test('findByUserForAdmin: keys of a course for every status × stored noCredit × grade — grade never, noCredit only on past (completed · failed) courses', async (t) => {
  const { planModel, planService } = await load();
  const statuses: Status[] = ['planned', 'enrolled', 'completed', 'failed'];
  const cases = statuses.flatMap((status) => [true, false].flatMap((mark) => [true, false].map((graded) => ({ status, mark, graded }))));
  const plan = createPlan({ kind: 'semester', year: 2, term: 'spring' });
  plan.semesters = [{
    year: 2,
    term: 'spring',
    courses: cases.map(({ status, mark, graded }, i) => ({
      course: new mongoose.Types.ObjectId(`64c00000000000000000020${i.toString(16)}`),
      status,
      category: 'major_elective',
      ...(mark ? { noCredit: true } : {}),
      ...(graded ? { grade: status === 'completed' ? 'B0' : 'F' } : {}),
    })),
  }];
  const stored = JSON.stringify(plan.semesters);
  t.mock.method(planModel, 'findOne', (() => createQuery(plan)) as unknown as (filter: unknown) => Promise<unknown>);
  const admin = (await planService.findByUserForAdmin(userId)) as unknown as FakePlan;
  const keys = admin.semesters[0].courses.map((c) => Object.keys(c).sort().join(','));
  assert.equal(keys.length, 16);
  cases.forEach(({ status, mark }, i) => {
    const past = status === 'completed' || status === 'failed';
    assert.equal(keys[i], past && mark ? 'category,course,noCredit,status' : 'category,course,status', `${status} mark=${mark}`);
  });
  assert.equal(JSON.stringify(plan.semesters), stored, 'the stored plan is untouched');
});

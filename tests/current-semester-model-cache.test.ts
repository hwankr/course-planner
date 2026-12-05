import assert from 'node:assert/strict';
import test, { before, type TestContext } from 'node:test';
import mongoose, { Schema } from 'mongoose';
import type { CurrentSemester } from '../src/types';

// 떠 있는 dev 서버(HMR)는 새 경로 전의 스키마로 만든 Plan 모델을 mongoose.models 에 쥐고 있다.
// 그 상태에서 models/Plan.ts 를 다시 불러오면 cachedPlan 보정이 두 경로를 메모리의 스키마에 더해야 하고,
// 서비스는 그 모델의 문서에도 새 경로를 저장 · 조회해야 한다 (그런 문서에는 새 경로의 속성 접근자가 없다).

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/course-planner-test';
process.env.NEXTAUTH_SECRET ||= 'test-nextauth-secret';
process.env.GOOGLE_CLIENT_ID ||= 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET ||= 'test-google-client-secret';

(globalThis as typeof globalThis & {
  mongooseCache?: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
}).mongooseCache = { conn: mongoose, promise: null };

type Changes = { $set?: Record<string, unknown>; $unset?: Record<string, unknown>; $inc?: Record<string, unknown> };
type Doc = mongoose.Document & { $getChanges(): Changes };

// T3 전(138e40a)의 Plan 스키마 그대로 — 이것으로 만든 모델이 캐시에 남아 있다
const oldCourse = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
    status: { type: String, enum: ['planned', 'enrolled', 'completed', 'failed'], default: 'planned' },
    grade: { type: String },
    category: { type: String },
  },
  { _id: false }
);
const oldSemester = new Schema(
  { year: { type: Number, required: true }, term: { type: String, enum: ['spring', 'fall'], required: true }, courses: [oldCourse] },
  { _id: false }
);
const oldPlan = new Schema(
  { user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, name: { type: String, default: '내 수강계획', trim: true }, semesters: [oldSemester] },
  { timestamps: true }
);
oldPlan.index({ user: 1 }, { unique: true });
const cachedModel = mongoose.model('Plan', oldPlan);

const planId = new mongoose.Types.ObjectId('64e000000000000000000002');
const c = (n: number) => new mongoose.Types.ObjectId(`64e0000000000000000001${String(n).padStart(2, '0')}`);
const raw = (extra: Record<string, unknown> = {}) => ({
  _id: planId,
  user: new mongoose.Types.ObjectId('64e000000000000000000001'),
  name: '내 수강계획',
  semesters: [
    { year: 1, term: 'spring', courses: [{ course: c(0), status: 'completed' }, { course: c(1), status: 'failed' }] },
    { year: 2, term: 'spring', courses: [{ course: c(2), status: 'planned' }] },
  ],
  __v: 0,
  ...extra,
});

let Plan: typeof cachedModel;
before(async () => {
  ({ default: Plan } = (await import('../src/models/Plan')) as unknown as { default: typeof cachedModel });
});

async function withCachedDocument(t: TestContext, data: Record<string, unknown>) {
  const { planService } = await import('../src/services/plan.service');
  const doc = Plan.hydrate(data) as unknown as Doc;
  const saved: Changes[] = [];
  Object.assign(doc, {
    save: async () => {
      saved.push(doc.$getChanges());
      return doc;
    },
    populate: async () => doc,
  });
  const query = { populate: () => query, lean: async () => doc, then: (resolve: (value: unknown) => unknown) => Promise.resolve(doc).then(resolve) };
  t.mock.method(Plan as unknown as { findById(): unknown }, 'findById', () => query);
  return { doc, saved, planService };
}

test('loading models/Plan.ts keeps the cached model and widens its schema with both paths, without new indexes', () => {
  assert.strictEqual(Plan, cachedModel, 'the cached model is reused (as on the running dev server)');
  assert.ok(Plan.schema.path('currentSemester'), 'currentSemester added');
  const semesters = Plan.schema.path('semesters') as mongoose.Schema.Types.DocumentArray;
  const courses = semesters.schema.path('courses') as mongoose.Schema.Types.DocumentArray;
  assert.ok(courses.schema.path('noCredit'), 'noCredit added');
  assert.ok(courses.schema.path('departmentId'), 'departmentId still there');
  assert.deepEqual(JSON.parse(JSON.stringify(Plan.schema.indexes())), [[{ user: 1 }, { unique: true }]]);
});

test('a stored value is read and serialised through the cached model (property accessors are missing there)', () => {
  const data = raw({ currentSemester: { kind: 'semester', year: 2, term: 'spring' } });
  Object.assign(data.semesters[0].courses[1], { noCredit: true });
  const doc = Plan.hydrate(data) as unknown as Doc & { currentSemester?: unknown };
  assert.equal(doc.currentSemester, undefined, 'no property accessor on a document of the cached model');
  assert.deepEqual(JSON.parse(JSON.stringify(doc.get('currentSemester'))), { kind: 'semester', year: 2, term: 'spring' });
  const json = JSON.parse(JSON.stringify(doc));
  assert.deepEqual(json.currentSemester, { kind: 'semester', year: 2, term: 'spring' });
  assert.equal(json.semesters[0].courses[1].noCredit, true);
  // 읽기만 하면 저장할 변경이 없다
  assert.deepEqual(doc.$getChanges(), {});
});

test('setCurrentSemester saves through the cached model', async (t) => {
  const { saved, planService } = await withCachedDocument(t, raw());
  await planService.setCurrentSemester(planId.toString(), { kind: 'semester', year: 2, term: 'spring' } as CurrentSemester);
  assert.deepEqual(saved, [{
    $set: {
      currentSemester: { kind: 'semester', year: 2, term: 'spring' },
      'semesters.0.courses.1.noCredit': true,
      'semesters.1.courses.0.status': 'enrolled',
    },
    $inc: { __v: 1 },
  }]);
});

test('status changes read the stored value and mark through the cached model', async (t) => {
  const data = raw({ currentSemester: { kind: 'semester', year: 2, term: 'spring' } });
  Object.assign(data.semesters[0].courses[1], { noCredit: true });
  const { saved, planService } = await withCachedDocument(t, data);

  // 수강 중인 학기를 읽었다는 증거: 지금 학기 과목의 변경은 거절된다
  await assert.rejects(planService.updateCourseStatus(planId.toString(), 2, 'spring', c(2).toString(), 'completed'), /지난 학기 과목만/);
  await planService.updateCourseStatus(planId.toString(), 1, 'spring', c(1).toString(), 'completed');
  assert.deepEqual(saved, [{ $set: { 'semesters.0.courses.1.status': 'completed' }, $unset: { 'semesters.0.courses.1.noCredit': 1 }, $inc: { __v: 1 } }]);
});

test('adding a course reads the stored value through the cached model', async (t) => {
  const data = raw({ currentSemester: { kind: 'done' } });
  const { doc, planService } = await withCachedDocument(t, data);
  const { default: Course } = await import('../src/models/Course');
  const { default: DepartmentCurriculum } = await import('../src/models/DepartmentCurriculum');
  t.mock.method(Course as unknown as { findOne(): unknown }, 'findOne', async () => ({ _id: c(5), category: 'major_elective', createdBy: null }));
  const empty = { select: () => empty, lean: async () => null };
  t.mock.method(DepartmentCurriculum as unknown as { findOne(): unknown }, 'findOne', () => empty);

  await planService.addCourseToSemester({ planId: planId.toString(), actorId: 'u', year: 2, term: 'spring', courseId: c(5).toString() });
  const json = JSON.parse(JSON.stringify(doc));
  assert.equal(json.semesters[1].courses.at(-1).status, 'completed');
});

// ============================================
// 겹친 두 저장 (F3) — 실제 save() 가 보내는 updateOne 을 메모리 컬렉션이 받아, 필터(_id · __v)가 맞을 때만 고친다
// ============================================

type Raw = Record<string, unknown>;
const cloneRaw = (value: unknown) => JSON.parse(JSON.stringify(value));

function applyUpdate(data: Raw, delta: Record<string, Record<string, unknown>>) {
  for (const [op, changes] of Object.entries(delta)) {
    for (const [path, value] of Object.entries(changes)) {
      const parts = path.split('.');
      const key = parts.pop()!;
      let node = data as Record<string, unknown>;
      for (const part of parts) node = (node[part] ??= {}) as Record<string, unknown>;
      if (op === '$set') node[key] = cloneRaw(value);
      else if (op === '$unset') delete node[key];
      else if (op === '$inc') node[key] = ((node[key] as number) || 0) + (value as number);
      else throw new Error(`unsupported ${op}`);
    }
  }
}

/** 메모리 컬렉션 하나. 처음 updateOne 은 hold 가 풀릴 때까지 기다린다(그동안 다른 요청이 같은 버전을 읽고 저장한다) */
function memoryPlans(t: TestContext, model: { hydrate(raw: unknown): unknown; collection: unknown }, initial: Raw) {
  let stored = cloneRaw(initial) as Raw;
  const updates: Array<{ filter: Raw; delta: Record<string, Record<string, unknown>>; matched: boolean }> = [];
  let hold: Promise<void> | null = null;
  let held: (() => void) | null = null;
  const load = async () => {
    const doc = model.hydrate(cloneRaw(stored)) as { populate?: unknown };
    doc.populate = async () => doc;
    return doc;
  };
  t.mock.method(model as unknown as { findById(): unknown }, 'findById', () => {
    const query = { populate: () => query, lean: load, then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => load().then(ok, fail) };
    return query;
  });
  t.mock.method(model.collection as { updateOne(): unknown }, 'updateOne', (async (filter: Raw, delta: Record<string, Record<string, unknown>>) => {
    if (hold) {
      const wait = hold;
      hold = null;
      held?.();
      await wait;
    }
    const matched = Object.entries(cloneRaw(filter) as Raw).every(([key, value]) => JSON.stringify(stored[key]) === JSON.stringify(value));
    updates.push({ filter: cloneRaw(filter), delta: cloneRaw(delta), matched });
    if (matched) applyUpdate(stored, delta);
    return { acknowledged: true, matchedCount: matched ? 1 : 0, modifiedCount: matched ? 1 : 0 };
  }) as unknown as () => unknown);
  return {
    get stored() {
      return stored;
    },
    reset(raw: Raw) {
      stored = cloneRaw(raw) as Raw;
      updates.length = 0;
    },
    updates,
    /** 다음 updateOne 을 붙잡는다. 돌려주는 값: [붙잡힌 순간 풀리는 약속, 놓아주는 함수] */
    holdNext(): [Promise<void>, () => void] {
      let release!: () => void;
      hold = new Promise<void>((resolve) => (release = resolve));
      const reached = new Promise<void>((resolve) => (held = resolve));
      return [reached, release];
    },
  };
}

const coursesOf = (raw: Raw) =>
  (raw.semesters as Array<{ year: number; term: string; courses: Array<{ status: string; noCredit?: boolean }> }>).map(
    (s) => `${s.year}-${s.term}:${s.courses.map((c) => `${c.status}${c.noCredit ? '+nc' : ''}`).join(',')}`
  );

test('two overlapping setCurrentSemester saves through the cached model: the later one retries from the newer document', async (t) => {
  const { planService } = await import('../src/services/plan.service');
  const model = Plan;
  const plans = memoryPlans(t, model as never, raw());
  const one = { kind: 'semester', year: 1, term: 'spring' } as CurrentSemester;
  const done = { kind: 'done' } as CurrentSemester;

  // 기대값: 같은 두 요청을 차례로(모든 학기 마침 → 1학년 1학기) 처리한 결과
  await planService.setCurrentSemester(planId.toString(), done);
  await planService.setCurrentSemester(planId.toString(), one);
  const sequential = cloneRaw(plans.stored) as Raw;

  // 겹침: 1학년 1학기 요청이 읽고 계산한 뒤 저장 직전에 멈춘 사이, 모든 학기 마침 요청이 같은 버전을 읽고 저장한다
  plans.reset(raw());
  const [reached, release] = plans.holdNext();
  const later = planService.setCurrentSemester(planId.toString(), one);
  await reached;
  await planService.setCurrentSemester(planId.toString(), done);
  release();
  await later;

  assert.deepEqual(plans.updates.map((u) => [u.filter.__v, u.delta.$inc?.__v, u.matched]), [
    [0, 1, true],
    [0, 1, false],
    [1, 1, true],
  ], 'the stale save is refused (VersionError) and the retry reads the newer document');
  assert.deepEqual(plans.stored.currentSemester, one);
  assert.equal(plans.stored.__v, 2);
  assert.deepEqual(coursesOf(plans.stored), coursesOf(sequential));
  assert.deepEqual(coursesOf(plans.stored), ['1-spring:enrolled,enrolled+nc', '2-spring:planned']);
});

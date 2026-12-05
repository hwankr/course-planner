import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import mongoose from 'mongoose';
import type { CurrentSemester } from '../src/types';

// Plan 스키마의 새 선택 경로 (currentSemester · noCredit): 기본값 없음, 인덱스 그대로, 예전 문서를 읽어도 생기지 않음.
// 실제 Mongoose 문서(hydrate)를 서비스에 넘겨 저장될 변경($set · $unset)을 확인한다 — DB 에는 접속하지 않는다.

process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/course-planner-test';
process.env.NEXTAUTH_SECRET ||= 'test-nextauth-secret';
process.env.GOOGLE_CLIENT_ID ||= 'test-google-client-id';
process.env.GOOGLE_CLIENT_SECRET ||= 'test-google-client-secret';

(globalThis as typeof globalThis & {
  mongooseCache?: { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null };
}).mongooseCache = { conn: mongoose, promise: null };

type Changes = { $set?: Record<string, unknown>; $unset?: Record<string, unknown>; $inc?: Record<string, unknown> };
type Doc = mongoose.Document & { $getChanges(): Changes };
/** SchemaType 의 기본값 (타입 선언에 없는 공개 속성) */
const defaultOf = (path: unknown) => (path as { defaultValue?: unknown }).defaultValue;

const userId = new mongoose.Types.ObjectId('64d000000000000000000001');
const planId = new mongoose.Types.ObjectId('64d000000000000000000002');
const c = (n: number) => new mongoose.Types.ObjectId(`64d0000000000000000001${String(n).padStart(2, '0')}`);

/** 새 필드가 없던 때 저장된 계획 */
const legacyRaw = () => ({
  _id: planId,
  user: userId,
  name: '내 수강계획',
  semesters: [
    { year: 1, term: 'spring', courses: [{ course: c(0), status: 'completed', category: 'major_elective' }, { course: c(1), status: 'failed' }] },
    { year: 2, term: 'fall', courses: [{ course: c(2), status: 'planned' }] },
  ],
  __v: 3,
});

test('the schema has the two optional paths, no defaults, and the only index is still { user: 1 } unique', async () => {
  const { default: Plan } = await import('../src/models/Plan');
  const current = Plan.schema.path('currentSemester') as mongoose.SchemaType & { schema?: mongoose.Schema };
  assert.ok(current, 'currentSemester path');
  assert.ok(!current.isRequired, 'not required');
  assert.equal(defaultOf(current), undefined);
  assert.deepEqual(Object.keys(current.schema!.paths).sort(), ['kind', 'term', 'year']);
  assert.deepEqual((current.schema!.path('kind') as mongoose.SchemaType & { enumValues: string[] }).enumValues, ['semester', 'done']);
  assert.deepEqual((current.schema!.path('term') as mongoose.SchemaType & { enumValues: string[] }).enumValues, ['spring', 'fall']);
  assert.equal(current.schema!.path('_id'), undefined, 'no _id on the value');

  const semesters = Plan.schema.path('semesters') as mongoose.Schema.Types.DocumentArray;
  const courses = semesters.schema.path('courses') as mongoose.Schema.Types.DocumentArray;
  const noCredit = courses.schema.path('noCredit');
  assert.ok(noCredit, 'noCredit path');
  assert.equal(noCredit.instance, 'Boolean');
  assert.ok(!noCredit.isRequired, 'not required');
  assert.equal(defaultOf(noCredit), undefined);

  assert.deepEqual(JSON.parse(JSON.stringify(Plan.schema.indexes())), [[{ user: 1 }, { unique: true }]]);
});

test('new plans and legacy plans read back without either field and with nothing to save', async () => {
  const { default: Plan } = await import('../src/models/Plan');
  const fresh = new Plan({ user: userId, semesters: [{ year: 1, term: 'spring', courses: [{ course: c(0) }] }] });
  const freshJson = fresh.toJSON() as unknown as Record<string, unknown> & { semesters: Array<{ courses: Array<Record<string, unknown>> }> };
  assert.equal('currentSemester' in freshJson, false);
  assert.deepEqual(Object.keys(freshJson.semesters[0].courses[0]).sort(), ['course', 'status']);

  const legacy = Plan.hydrate(legacyRaw()) as unknown as Doc;
  const json = legacy.toJSON() as unknown as Record<string, unknown> & { semesters: Array<{ courses: Array<Record<string, unknown>> }> };
  assert.equal('currentSemester' in json, false);
  assert.ok(json.semesters.every((s) => s.courses.every((course) => !('noCredit' in course))));
  assert.deepEqual(legacy.$getChanges(), {});
  assert.equal(legacy.isModified(), false);
});

test('a stored value and no-credit mark are read back and serialised', async () => {
  const { default: Plan } = await import('../src/models/Plan');
  const raw = legacyRaw();
  Object.assign(raw.semesters[0].courses[1], { noCredit: true });
  const doc = Plan.hydrate({ ...raw, currentSemester: { kind: 'semester', year: 2, term: 'spring' } });
  const json = JSON.parse(JSON.stringify(doc));
  assert.deepEqual(json.currentSemester, { kind: 'semester', year: 2, term: 'spring' });
  assert.equal(json.semesters[0].courses[1].noCredit, true);
});

async function withRealDocument(t: TestContext, raw: Record<string, unknown>) {
  const [{ default: Plan }, { planService }] = await Promise.all([
    import('../src/models/Plan'),
    import('../src/services/plan.service'),
  ]);
  const doc = Plan.hydrate(raw) as unknown as Doc & { semesters: Array<{ courses: unknown[] }> };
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

test('setCurrentSemester on a real document saves the value with the recomputed statuses in one update', async (t) => {
  const { saved, planService } = await withRealDocument(t, legacyRaw());
  await planService.setCurrentSemester(planId.toString(), { kind: 'semester', year: 2, term: 'fall' } as CurrentSemester);
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0], {
    $set: {
      currentSemester: { kind: 'semester', year: 2, term: 'fall' },
      'semesters.0.courses.1.noCredit': true,
      'semesters.1.courses.0.status': 'enrolled',
    },
    // 값과 과목 상태는 한 묶음 — 저장이 버전을 비교하고 올린다
    $inc: { __v: 1 },
  });
});

test('status change and move on a real document set and unset noCredit', async (t) => {
  const raw = { ...legacyRaw(), currentSemester: { kind: 'done' } };
  Object.assign(raw.semesters[0].courses[1], { noCredit: true });
  const { saved, planService } = await withRealDocument(t, raw);

  await planService.updateCourseStatus(planId.toString(), 1, 'spring', c(1).toString(), 'completed');
  assert.deepEqual(saved.at(-1), {
    $set: { 'semesters.0.courses.1.status': 'completed' },
    $unset: { 'semesters.0.courses.1.noCredit': 1 },
    // 정해진 계획의 상태 변경도 버전을 올린다
    $inc: { __v: 1 },
  });
});

test('status change in an undecided plan on a real document removes a leftover noCredit and keeps the old version condition', async (t) => {
  const raw = legacyRaw();
  Object.assign(raw.semesters[0].courses[0], { noCredit: true });
  const { saved, planService } = await withRealDocument(t, raw);

  // 'failed' 로 바꿔도 표시를 만들지 않고, 남아 있던 표시는 지운다. 버전 조건은 예전과 같다($inc 없음)
  await planService.updateCourseStatus(planId.toString(), 1, 'spring', c(0).toString(), 'failed');
  assert.deepEqual(saved, [
    { $set: { 'semesters.0.courses.0.status': 'failed' }, $unset: { 'semesters.0.courses.0.noCredit': 1 } },
  ]);
});

test('moving a course with a leftover noCredit in an undecided plan on a real document keeps the status and drops the mark', async (t) => {
  const raw = legacyRaw();
  Object.assign(raw.semesters[0].courses[1], { noCredit: true });
  const { doc, saved, planService } = await withRealDocument(t, raw);

  await planService.moveCourse(planId.toString(), 1, 'spring', 2, 'fall', c(1).toString());
  assert.equal(saved.length, 1);
  const json = JSON.parse(JSON.stringify(doc));
  assert.deepEqual(json.semesters[0].courses.map((course: { status: string }) => course.status), ['completed']);
  assert.deepEqual(json.semesters[1].courses.map((course: { status: string; noCredit?: boolean }) => [course.status, 'noCredit' in course]), [
    ['planned', false],
    ['failed', false],
  ]);
  assert.equal(json.currentSemester, undefined);
  // 저장될 변경에도 표시가 없다
  assert.equal(JSON.stringify(saved[0]).includes('"noCredit":true'), false);
});

test('moving a no-credit course on a real document clears the mark at its new place', async (t) => {
  const raw = { ...legacyRaw(), currentSemester: { kind: 'done' } };
  Object.assign(raw.semesters[0].courses[1], { noCredit: true });
  const { doc, saved, planService } = await withRealDocument(t, raw);

  await planService.moveCourse(planId.toString(), 1, 'spring', 2, 'fall', c(1).toString());
  assert.equal(saved.length, 1);
  const json = JSON.parse(JSON.stringify(doc));
  assert.deepEqual(json.semesters[1].courses.map((course: { status: string; noCredit?: boolean }) => [course.status, course.noCredit]), [
    ['planned', undefined],
    ['completed', undefined],
  ]);
  assert.deepEqual(json.currentSemester, { kind: 'done' });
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

test('two overlapping setCurrentSemester saves on real documents: the later one gets a VersionError and recomputes from the newer document', async (t) => {
  const { planService } = await import('../src/services/plan.service');
  const model = (await import('../src/models/Plan')).default;
  const plans = memoryPlans(t, model as never, { ...legacyRaw(), __v: 0 });
  const one = { kind: 'semester', year: 1, term: 'spring' } as CurrentSemester;
  const done = { kind: 'done' } as CurrentSemester;

  // 기대값: 같은 두 요청을 차례로(모든 학기 마침 → 1학년 1학기) 처리한 결과
  await planService.setCurrentSemester(planId.toString(), done);
  await planService.setCurrentSemester(planId.toString(), one);
  const sequential = cloneRaw(plans.stored) as Raw;

  // 겹침: 1학년 1학기 요청이 읽고 계산한 뒤 저장 직전에 멈춘 사이, 모든 학기 마침 요청이 같은 버전을 읽고 저장한다
  plans.reset({ ...legacyRaw(), __v: 0 });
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
  assert.deepEqual(coursesOf(plans.stored), ['1-spring:enrolled,enrolled+nc', '2-fall:planned']);
});

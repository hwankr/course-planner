import assert from 'node:assert/strict';
import test, { before, beforeEach } from 'node:test';
import type {
  GuestPlan,
  readPersistedGuestPlan as ReadPersistedGuestPlan,
  useGuestPlanStore as GuestPlanStore,
} from '../src/stores/guestPlanStore';

// 예전(여러 계획) 비회원 저장값 { plans, activePlanId } 를 열 때 계획을 잃지 않는가.
// localStorage 를 흉내 내고 모든 쓰기를 기록한다 — 스토어를 불러오기 전에 둔다(persist 는 스토어를 만들 때 바로 수화한다).
const memory = new Map<string, string>();
const writes: string[] = [];
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (key === 'guest-plans') writes.push(String(value));
      memory.set(key, String(value));
    },
    removeItem: (key: string) => void memory.delete(key),
    clear: () => memory.clear(),
    key: (index: number) => Array.from(memory.keys())[index] ?? null,
    get length() {
      return memory.size;
    },
  },
});

// 예전 형식의 계획 — 계획마다 name · status 가 있었고 과목에는 그때의 필드가 있다
const legacyA = {
  id: 'guest-plan-old-a',
  name: '이전 계획',
  status: 'draft',
  semesters: [
    { year: 1, term: 'spring', courses: [{ id: 'c2', code: 'CSE101', name: '컴퓨터공학개론', credits: 3, category: 'major_required', status: 'completed' }] },
    { year: 3, term: 'fall', courses: [{ id: 'c5', code: 'CSE330', name: 'Introduction to computing', credits: 2, category: 'major_elective', departmentId: 'd1', status: 'planned' }] },
  ],
};
const legacyB = {
  id: 'guest-plan-old-b',
  name: '현재 계획',
  status: 'active',
  semesters: [{ year: 4, term: 'fall', courses: [{ id: 'c9', code: 'CSE401', name: '알고리즘', credits: 3, category: 'major_required', status: 'enrolled' }] }],
};
const migrated = (p: typeof legacyA) => ({ id: p.id, semesters: p.semesters });
const legacyRaw = (state: Record<string, unknown>) => JSON.stringify({ state, version: 0 });
const currentRaw = (plan: unknown) => JSON.stringify({ state: { plan }, version: 0 });
const storedPlan = () => (JSON.parse(memory.get('guest-plans') ?? 'null') as { state: { plan: GuestPlan | null } } | null)?.state.plan ?? null;

// 처음 여는 화면: 예전 형식(계획 2개, 둘째가 활성)이 저장된 상태에서 스토어를 만든다
memory.set('guest-plans', legacyRaw({ plans: [legacyA, legacyB], activePlanId: legacyB.id }));

let useGuestPlanStore: typeof GuestPlanStore;
let readPersistedGuestPlan: typeof ReadPersistedGuestPlan;
let firstLoad: { plan: GuestPlan | null; writes: string[]; raw: string | undefined };
before(async () => {
  ({ useGuestPlanStore, readPersistedGuestPlan } = await import('../src/stores/guestPlanStore'));
  firstLoad = { plan: useGuestPlanStore.getState().plan, writes: [...writes], raw: memory.get('guest-plans') };
});

/** 새로고침을 흉내 낸다: 스토어를 비운 뒤 저장값 raw 를 두고 다시 수화한다 (쓰기 기록은 수화부터 센다) */
async function reopen(raw: string | null) {
  useGuestPlanStore.setState({ plan: null, _hasHydrated: false });
  if (raw === null) memory.delete('guest-plans');
  else memory.set('guest-plans', raw);
  writes.length = 0;
  await useGuestPlanStore.persist.rehydrate();
}

beforeEach(() => {
  writes.length = 0;
});

test('opening a legacy plans[] value keeps the active plan and saves it in the current { plan } shape at once', () => {
  assert.deepEqual(firstLoad.plan, migrated(legacyB));
  // 첫 쓰기가 옮긴 계획이다 — plan: null 이나 새 빈 계획이 저장되는 순간이 없다
  assert.equal(firstLoad.writes.length, 1);
  assert.equal(firstLoad.writes[0], currentRaw(migrated(legacyB)));
  assert.equal(firstLoad.raw, currentRaw(migrated(legacyB)));
  assert.ok(!firstLoad.writes.some((w) => w.includes('"plan":null')));
});

test('after the migration a reload reads the same plan and leaves the saved string as it is', async () => {
  const raw = currentRaw(migrated(legacyB));
  await reopen(raw);
  assert.deepEqual(useGuestPlanStore.getState().plan, migrated(legacyB));
  assert.equal(memory.get('guest-plans'), raw);
  assert.ok(writes.every((w) => w === raw));
});

test('legacy value with one plan keeps that plan, its id and every course field', async () => {
  await reopen(legacyRaw({ plans: [legacyA], activePlanId: legacyA.id }));
  const plan = useGuestPlanStore.getState().plan;
  assert.deepEqual(plan, migrated(legacyA));
  assert.deepEqual(storedPlan(), migrated(legacyA));
  assert.deepEqual(plan?.semesters[1].courses[0], legacyA.semesters[1].courses[0]);
  assert.ok(!writes.some((w) => w.includes('"plan":null')));
});

test('legacy value without a usable activePlanId keeps the first plan', async () => {
  for (const activePlanId of [undefined, null, 'guest-plan-gone']) {
    await reopen(legacyRaw({ plans: [legacyA, legacyB], activePlanId }));
    assert.equal(useGuestPlanStore.getState().plan?.id, legacyA.id, `activePlanId=${String(activePlanId)}`);
    assert.deepEqual(storedPlan(), migrated(legacyA));
  }
});

test('legacy value with no plans opens a new empty plan, as before', async () => {
  await reopen(legacyRaw({ plans: [], activePlanId: null }));
  assert.equal(useGuestPlanStore.getState().plan, null);
  const created = useGuestPlanStore.getState().getOrCreatePlan();
  assert.deepEqual(created.semesters, []);
  assert.deepEqual(storedPlan(), created);
});

test('current { plan } values are read as they are and the saved string does not change', async () => {
  const plans: GuestPlan[] = [
    { id: 'p-empty', semesters: [] },
    { id: 'p-partial', semesters: [{ year: 1, term: 'spring', courses: [{ id: 'c4', code: 'GEN1', name: '교양', credits: 2, category: 'general_required', departmentId: 'd1', status: 'completed' }] }, { year: 5, term: 'spring', courses: [] }] },
  ];
  for (const plan of plans) {
    const raw = currentRaw(plan);
    await reopen(raw);
    assert.deepEqual(useGuestPlanStore.getState().plan, plan);
    assert.equal(memory.get('guest-plans'), raw);
  }
});

test('a value that has both plan and plans uses plan', async () => {
  const plan: GuestPlan = { id: 'p-current', semesters: [{ year: 2, term: 'fall', courses: [] }] };
  await reopen(JSON.stringify({ state: { plan, plans: [legacyA, legacyB], activePlanId: legacyB.id }, version: 0 }));
  assert.deepEqual(useGuestPlanStore.getState().plan, plan);
  assert.deepEqual(storedPlan(), plan);
});

test('no saved value (first visit) and a broken value both leave the store usable, as before', async () => {
  await reopen(null);
  assert.equal(useGuestPlanStore.getState().plan, null);
  assert.deepEqual(useGuestPlanStore.getState().getOrCreatePlan().semesters, []);

  const broken = '{"state":{"plan":{"id":"x","semesters":[';
  await assert.doesNotReject(async () => reopen(broken));
  assert.equal(useGuestPlanStore.getState().plan, null);
  assert.equal(memory.get('guest-plans'), broken);
  assert.deepEqual(useGuestPlanStore.getState().getOrCreatePlan().semesters, []);
});

test('readPersistedGuestPlan picks the plan without touching the DOM or the store', () => {
  assert.equal(readPersistedGuestPlan(undefined), null);
  assert.equal(readPersistedGuestPlan(null), null);
  assert.equal(readPersistedGuestPlan('plans'), null);
  assert.equal(readPersistedGuestPlan({}), null);
  assert.equal(readPersistedGuestPlan({ plan: null }), null);
  assert.equal(readPersistedGuestPlan({ plans: [] }), null);
  assert.equal(readPersistedGuestPlan({ plans: 'x' }), null);
  assert.equal(readPersistedGuestPlan({ plans: [null, legacyA] }), null);
  const plan: GuestPlan = { id: 'p', semesters: [] };
  assert.equal(readPersistedGuestPlan({ plan }), plan);
  assert.equal(readPersistedGuestPlan({ plan, plans: [legacyA] }), plan);
  assert.deepEqual(readPersistedGuestPlan({ plans: [legacyA, legacyB], activePlanId: legacyB.id }), migrated(legacyB));
  assert.deepEqual(readPersistedGuestPlan({ plans: [legacyA, legacyB], activePlanId: 'nope' }), migrated(legacyA));
  assert.deepEqual(readPersistedGuestPlan({ plans: [{ id: 'no-semesters' }] }), { id: 'no-semesters', semesters: [] });
  // 예전 계획의 name · status 는 옮기지 않는다 (지금 계획 모양은 id · semesters)
  assert.deepEqual(Object.keys(readPersistedGuestPlan({ plans: [legacyA] }) ?? {}), ['id', 'semesters']);
});

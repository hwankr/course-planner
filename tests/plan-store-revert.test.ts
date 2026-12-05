import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { usePlanStore } from '../src/stores/planStore';

// 회원의 과목 추가 · 이동 저장이 실패했을 때: 낙관적 갱신 전의 화면으로 돌아가는가 (다른 조작이 바꾼 것은 덮지 않는다)
type Plan = NonNullable<ReturnType<typeof usePlanStore.getState>['activePlan']>;
type Semester = Plan['semesters'][number];
type Course = Semester['courses'][number];

const course = (id: string, status: Course['status'] = 'planned'): Course => ({
  id,
  code: id.toUpperCase(),
  name: `과목 ${id}`,
  credits: 3,
  category: 'major_required',
  departmentId: 'd1',
  status,
});
const sem = (year: number, term: Semester['term'], ids: string[] = []): Semester => ({ year, term, courses: ids.map((id) => course(id)) });
const shape = () =>
  usePlanStore.getState().activePlan?.semesters.map((s) => `${s.year}-${s.term}[${s.courses.map((c) => c.id).join(',')}]`) ?? null;
const start = (semesters: Semester[]) => usePlanStore.getState().setActivePlan({ id: 'member-plan', semesters });
const hasSlot = (year: number, term: Semester['term']) =>
  !!usePlanStore.getState().activePlan?.semesters.some((s) => s.year === year && s.term === term);

/** 페이지 핸들러와 같은 순서: 낙관적 추가 → (저장 실패) → 되돌리기 */
function addThenFail(year: number, term: Semester['term'], id: string) {
  const createdSemester = !hasSlot(year, term);
  usePlanStore.getState().addCourseToSemester(year, term, course(id));
  return () => usePlanStore.getState().revertAddCourse(year, term, id, createdSemester);
}
/** 페이지 핸들러와 같은 순서: 낙관적 이동 → (저장 실패) → 되돌리기 */
function moveThenFail(from: [number, Semester['term']], to: [number, Semester['term']], id: string) {
  const source = usePlanStore.getState().activePlan?.semesters.find((s) => s.year === from[0] && s.term === from[1]);
  const sourceIndex = source?.courses.findIndex((c) => c.id === id) ?? -1;
  const createdDestSemester = !hasSlot(...to);
  usePlanStore.getState().moveCourse(from[0], from[1], to[0], to[1], id);
  return () =>
    usePlanStore.getState().revertMoveCourse({
      sourceYear: from[0], sourceTerm: from[1], sourceIndex, destYear: to[0], destTerm: to[1], courseId: id, createdDestSemester,
    });
}

beforeEach(() => {
  usePlanStore.getState().setActivePlan(null);
});

test('failed add into a semester that was not stored (an empty base semester) leaves the plan as before', () => {
  start([]);
  const fail = addThenFail(2, 'fall', 'abc');
  assert.deepEqual(shape(), ['2-fall[abc]']);
  fail();
  assert.deepEqual(shape(), []);
});

test('failed add into a stored semester removes only the course and keeps the semester and its courses', () => {
  start([sem(1, 'spring', ['x']), sem(2, 'fall')]);
  const fail = addThenFail(2, 'fall', 'abc');
  fail();
  assert.deepEqual(shape(), ['1-spring[x]', '2-fall[]']);
  const failAgain = addThenFail(1, 'spring', 'def');
  failAgain();
  assert.deepEqual(shape(), ['1-spring[x]', '2-fall[]']);
});

test('failed move into a semester that was not stored puts the course back in its old place and drops the new semester', () => {
  start([sem(1, 'spring', ['abc', 'def', 'ghi'])]);
  const fail = moveThenFail([1, 'spring'], [4, 'fall'], 'abc');
  assert.deepEqual(shape(), ['1-spring[def,ghi]', '4-fall[abc]']);
  fail();
  assert.deepEqual(shape(), ['1-spring[abc,def,ghi]']);
  // 과목의 필드(상태 등)도 그대로
  assert.deepEqual(usePlanStore.getState().activePlan?.semesters[0].courses[0], course('abc'));
});

test('failed move into a stored semester puts the course back in its old place and keeps the destination', () => {
  start([sem(1, 'spring', ['abc', 'def', 'ghi']), sem(3, 'spring', ['zzz'])]);
  const fail = moveThenFail([1, 'spring'], [3, 'spring'], 'def');
  assert.deepEqual(shape(), ['1-spring[abc,ghi]', '3-spring[zzz,def]']);
  fail();
  assert.deepEqual(shape(), ['1-spring[abc,def,ghi]', '3-spring[zzz]']);
});

test('a course that reached the same new semester first (and was saved) stays when a later add fails', () => {
  start([]);
  const failFirst = addThenFail(2, 'fall', 'abc');
  // 다른 과목이 같은 학기에 먼저 저장된다 — 서버 응답이 화면에 반영됨 (실패할 과목은 서버에 없다)
  usePlanStore.getState().addCourseToSemester(2, 'fall', course('def'));
  usePlanStore.getState().setActivePlan({ id: 'member-plan', semesters: [sem(2, 'fall', ['def'])] });
  failFirst();
  assert.deepEqual(shape(), ['2-fall[def]']);

  // 응답이 오기 전에 실패해도 다른 과목과 학기는 남는다
  start([]);
  const failA = addThenFail(2, 'fall', 'abc');
  addThenFail(2, 'fall', 'def');
  failA();
  assert.deepEqual(shape(), ['2-fall[def]']);
});

test('a course that was already undone or moved on is not touched again', () => {
  // 이미 되돌린(빼낸) 과목: 다시 빼지 않고, 이 추가가 만든 빈 학기만 없앤다
  start([sem(1, 'spring', ['x'])]);
  const fail = addThenFail(2, 'fall', 'abc');
  usePlanStore.getState().removeCourseFromSemester(2, 'fall', 'abc');
  fail();
  assert.deepEqual(shape(), ['1-spring[x]']);

  // 그 사이 다른 학기로 옮긴 과목: 그 학기에서 빼지 않는다
  start([sem(3, 'spring')]);
  const failAdd = addThenFail(2, 'fall', 'abc');
  usePlanStore.getState().moveCourse(2, 'fall', 3, 'spring', 'abc');
  failAdd();
  assert.deepEqual(shape(), ['3-spring[abc]']);

  // 이동 뒤 다시 다른 곳으로 옮긴 과목: 출발 학기로 끌어오지 않는다 (만든 빈 도착 학기는 없앤다)
  start([sem(1, 'spring', ['abc', 'def']), sem(3, 'spring')]);
  const failMove = moveThenFail([1, 'spring'], [4, 'fall'], 'abc');
  usePlanStore.getState().moveCourse(4, 'fall', 3, 'spring', 'abc');
  failMove();
  assert.deepEqual(shape(), ['1-spring[def]', '3-spring[abc]']);
});

test('move rollback keeps a destination semester that got another course meanwhile', () => {
  start([sem(1, 'spring', ['abc', 'def'])]);
  const fail = moveThenFail([1, 'spring'], [4, 'fall'], 'abc');
  usePlanStore.getState().addCourseToSemester(4, 'fall', course('new'));
  fail();
  assert.deepEqual(shape(), ['1-spring[abc,def]', '4-fall[new]']);
});

test('move rollback clamps the old place when the source semester changed and recreates a source that disappeared', () => {
  start([sem(1, 'spring', ['a', 'b', 'c'])]);
  const fail = moveThenFail([1, 'spring'], [2, 'fall'], 'c');
  usePlanStore.getState().removeCourseFromSemester(1, 'spring', 'a');
  usePlanStore.getState().removeCourseFromSemester(1, 'spring', 'b');
  fail();
  assert.deepEqual(shape(), ['1-spring[c]']);

  start([sem(1, 'spring', ['a']), sem(3, 'fall', ['z'])]);
  const failMove = moveThenFail([1, 'spring'], [3, 'fall'], 'a');
  // 출발 학기가 그 사이 없어졌다 (예: 다른 화면의 응답) — 학기 순서대로 다시 만든다
  usePlanStore.getState().setActivePlan({ id: 'member-plan', semesters: [sem(3, 'fall', ['z', 'a'])] });
  failMove();
  assert.deepEqual(shape(), ['1-spring[a]', '3-fall[z]']);
});

test('rollback does nothing without a plan or when the semester is gone', () => {
  usePlanStore.getState().revertAddCourse(2, 'fall', 'abc', true);
  usePlanStore.getState().revertMoveCourse({ sourceYear: 1, sourceTerm: 'spring', sourceIndex: 0, destYear: 2, destTerm: 'fall', courseId: 'abc', createdDestSemester: true });
  assert.equal(usePlanStore.getState().activePlan, null);

  start([sem(1, 'spring', ['x'])]);
  const before = usePlanStore.getState().activePlan;
  usePlanStore.getState().revertAddCourse(2, 'fall', 'abc', true);
  usePlanStore.getState().revertMoveCourse({ sourceYear: 1, sourceTerm: 'spring', sourceIndex: 0, destYear: 2, destTerm: 'fall', courseId: 'abc', createdDestSemester: true });
  assert.equal(usePlanStore.getState().activePlan, before);
});

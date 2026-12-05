import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCurrentSemester,
  applyCurrentSemesterInPlace,
  compareSemesters,
  courseStateOnAdd,
  courseStateOnMove,
  courseStateOnStatusChange,
  guessCurrentSemester,
  hasNoCreditMark,
  isCurrentSemester,
  parseCurrentSemester,
  recomputeCourseState,
  sameCurrentSemester,
  semesterOrder,
  semesterPosition,
  statusFor,
  STATUS_CHANGE_COMPLETED_OR_FAILED,
  STATUS_CHANGE_PAST_ONLY,
  withCourseState,
  type CourseStateAccessor,
  type CourseStatus,
  type SemesterPosition,
} from '../src/lib/currentSemester';
import type { CurrentSemester, Term } from '../src/types';

// 수강 중인 학기 규칙 (specs/status-design.md 4절) — 서버 · 회원 스토어 · 비회원 스토어가 같이 쓰는 순수 함수

type Course = { id: string; status: CourseStatus; noCredit?: boolean; grade?: string };
type Semester = { year: number; term: Term; courses: Course[] };

const STATUSES: CourseStatus[] = ['planned', 'enrolled', 'completed', 'failed'];
const BASE_SLOTS: Array<{ year: number; term: Term }> = [1, 2, 3, 4].flatMap((year) =>
  (['spring', 'fall'] as Term[]).map((term) => ({ year, term }))
);
const ALL_SLOTS: Array<{ year: number; term: Term }> = [1, 2, 3, 4, 5, 6].flatMap((year) =>
  (['spring', 'fall'] as Term[]).map((term) => ({ year, term }))
);
const sem = (year: number, term: Term): CurrentSemester => ({ kind: 'semester', year, term });
const DONE: CurrentSemester = { kind: 'done' };
const VALUES: CurrentSemester[] = [...BASE_SLOTS.map((s) => sem(s.year, s.term)), DONE];

/** 학기 8개 × 상태 4종 — 학기마다 네 상태의 과목이 하나씩 (예전에 'failed' 로 저장된 과목 포함, noCredit 은 아직 없음) */
function mixedPlan(): Semester[] {
  return BASE_SLOTS.map(({ year, term }) => ({
    year,
    term,
    courses: STATUSES.map((status) => ({ id: `${year}-${term}-${status}`, status, grade: status === 'completed' ? 'A' : undefined })),
  }));
}
const states = (semesters: Semester[]) =>
  semesters.flatMap((s) => s.courses.map((c) => `${c.id}:${c.status}${c.noCredit ? '+nc' : ''}`));

test('semester order: year * 2 + (fall ? 1 : 0), compared by (year, term)', () => {
  assert.equal(semesterOrder(1, 'spring'), 2);
  assert.equal(semesterOrder(1, 'fall'), 3);
  assert.equal(semesterOrder(6, 'fall'), 13);
  assert.ok(compareSemesters({ year: 2, term: 'fall' }, { year: 3, term: 'spring' }) < 0);
  assert.ok(compareSemesters({ year: 3, term: 'fall' }, { year: 3, term: 'spring' }) > 0);
  assert.equal(compareSemesters({ year: 4, term: 'fall' }, { year: 4, term: 'fall' }), 0);
});

test('position: every slot against every value, done, and not decided', () => {
  for (const value of VALUES) {
    for (const slot of ALL_SLOTS) {
      const expected: SemesterPosition =
        value.kind === 'done'
          ? 'past'
          : semesterOrder(slot.year, slot.term) < semesterOrder(value.year, value.term)
            ? 'past'
            : semesterOrder(slot.year, slot.term) === semesterOrder(value.year, value.term)
              ? 'now'
              : 'future';
      assert.equal(semesterPosition(slot, value), expected, `${JSON.stringify(value)} ${slot.year}-${slot.term}`);
    }
  }
  // 손으로 확인한 몇 칸
  assert.equal(semesterPosition({ year: 2, term: 'fall' }, sem(3, 'spring')), 'past');
  assert.equal(semesterPosition({ year: 3, term: 'spring' }, sem(3, 'spring')), 'now');
  assert.equal(semesterPosition({ year: 3, term: 'fall' }, sem(3, 'spring')), 'future');
  assert.equal(semesterPosition({ year: 6, term: 'fall' }, DONE), 'past');
  // 가리키는 학기가 5·6학년이어도 순서로 비교한다
  assert.equal(semesterPosition({ year: 4, term: 'fall' }, sem(5, 'spring')), 'past');
  // 아직 고르지 않음 · 잘못된 값
  for (const undecided of [null, undefined, { kind: 'semester', year: 0, term: 'spring' }, { kind: 'x' }] as unknown[]) {
    assert.equal(semesterPosition({ year: 1, term: 'spring' }, undecided as CurrentSemester), null);
  }
});

test('position table: 12 values (1-1 … 6-2), done and none against 12 semesters, expected orders and rows written by hand', () => {
  // 학기 순번 (year * 2 + (fall ? 1 : 0)) — 손으로 적은 값
  const ORDERS: Array<[number, Term, number]> = [
    [1, 'spring', 2], [1, 'fall', 3], [2, 'spring', 4], [2, 'fall', 5], [3, 'spring', 6], [3, 'fall', 7],
    [4, 'spring', 8], [4, 'fall', 9], [5, 'spring', 10], [5, 'fall', 11], [6, 'spring', 12], [6, 'fall', 13],
  ];
  for (const [year, term, order] of ORDERS) assert.equal(semesterOrder(year, term), order, `${year}-${term}`);

  // 열: 1-1 1-2 2-1 2-2 3-1 3-2 4-1 4-2 5-1 5-2 6-1 6-2. P = 지난 학기, N = 수강 중인 학기, F = 뒤 학기, - = 정해지지 않음
  const ROWS: Array<[string, unknown, string]> = [
    ['1-1', sem(1, 'spring'), 'NFFFFFFFFFFF'],
    ['1-2', sem(1, 'fall'), 'PNFFFFFFFFFF'],
    ['2-1', sem(2, 'spring'), 'PPNFFFFFFFFF'],
    ['2-2', sem(2, 'fall'), 'PPPNFFFFFFFF'],
    ['3-1', sem(3, 'spring'), 'PPPPNFFFFFFF'],
    ['3-2', sem(3, 'fall'), 'PPPPPNFFFFFF'],
    ['4-1', sem(4, 'spring'), 'PPPPPPNFFFFF'],
    ['4-2', sem(4, 'fall'), 'PPPPPPPNFFFF'],
    ['5-1', sem(5, 'spring'), 'PPPPPPPPNFFF'],
    ['5-2', sem(5, 'fall'), 'PPPPPPPPPNFF'],
    ['6-1', sem(6, 'spring'), 'PPPPPPPPPPNF'],
    ['6-2', sem(6, 'fall'), 'PPPPPPPPPPPN'],
    ['done', DONE, 'PPPPPPPPPPPP'],
    ['none', null, '------------'],
  ];
  const LETTER: Record<string, string> = { past: 'P', now: 'N', future: 'F' };
  // 미이수 표시가 없는 과목의 상태 — 손으로 적은 대응
  const UNMARKED: Record<string, CourseStatus> = { P: 'completed', N: 'enrolled', F: 'planned' };
  for (const [label, value, row] of ROWS) {
    const got = ORDERS.map(([year, term]) => {
      const position = semesterPosition({ year, term }, value as CurrentSemester);
      return position ? LETTER[position] : '-';
    }).join('');
    assert.equal(got, row, label);
    if (!value) continue;
    const plan: Semester[] = ORDERS.map(([year, term]) => ({ year, term, courses: [{ id: `${year}-${term}`, status: 'planned' }] }));
    const { semesters } = applyCurrentSemester(plan, value as CurrentSemester, null);
    assert.deepEqual(semesters.map((s) => s.courses[0].status), [...row].map((letter) => UNMARKED[letter]), `${label} statuses`);
  }
});

test('statusFor: the full table', () => {
  assert.equal(statusFor('past', false), 'completed');
  assert.equal(statusFor('past', true), 'failed');
  assert.equal(statusFor('now', false), 'enrolled');
  assert.equal(statusFor('now', true), 'enrolled');
  assert.equal(statusFor('future', false), 'planned');
  assert.equal(statusFor('future', true), 'planned');
});

test('choosing a value recomputes every course: results and changed count per value', () => {
  for (const [index, value] of VALUES.entries()) {
    const input = mixedPlan();
    const before = structuredClone(input);
    const { semesters, changed } = applyCurrentSemester(input, value, null);
    assert.deepEqual(input, before, 'input is not changed');

    for (const semester of semesters) {
      const position = semesterPosition(semester, value)!;
      for (const course of semester.courses) {
        const wasFailed = course.id.endsWith('-failed');
        assert.equal(course.status, statusFor(position, wasFailed), `${JSON.stringify(value)} ${course.id}`);
        assert.equal(course.noCredit, wasFailed ? true : undefined, `${JSON.stringify(value)} ${course.id} noCredit`);
        assert.equal('noCredit' in course, wasFailed, 'noCredit is only stored when true');
        // grade 등 다른 필드는 그대로
        assert.equal(course.grade, course.id.endsWith('-completed') ? 'A' : undefined);
      }
    }
    // 지난 학기: planned · enrolled 2개가 바뀜, 수강 중인 학기: 3개, 뒤 학기: 3개 → 학기 k 를 고르면 24 − k, 모든 학기 마침은 16
    const expected = value.kind === 'done' ? 16 : 24 - index;
    assert.equal(changed, expected, `changed for ${JSON.stringify(value)}`);
  }
  // 손으로 확인한 값
  const at21 = applyCurrentSemester(mixedPlan(), sem(2, 'fall'), null);
  assert.equal(at21.changed, 21);
  const s = states(at21.semesters);
  assert.ok(s.includes('1-spring-planned:completed'));
  assert.ok(s.includes('2-spring-failed:failed+nc'));
  assert.ok(s.includes('2-fall-completed:enrolled'));
  assert.ok(s.includes('2-fall-failed:enrolled+nc'));
  assert.ok(s.includes('3-spring-completed:planned'));
  assert.ok(s.includes('4-fall-failed:planned+nc'));
});

test('round trip A → B → A leaves status and noCredit as after A (no-credit courses included)', () => {
  for (const a of VALUES) {
    const afterA = applyCurrentSemester(mixedPlan(), a, null).semesters;
    // 지난 학기 과목 하나를 미이수로, 미이수 하나를 이수로 바꿔 둔다
    const pastSlot = afterA.find((s) => semesterPosition(s, a) === 'past');
    if (pastSlot) {
      pastSlot.courses[0] = withCourseState(pastSlot.courses[0], { status: 'failed', noCredit: true });
      pastSlot.courses[3] = withCourseState(pastSlot.courses[3], { status: 'completed', noCredit: false });
    }
    const start = states(afterA);
    for (const b of VALUES) {
      const toB = applyCurrentSemester(afterA, b, a);
      const back = applyCurrentSemester(toB.semesters, a, b);
      assert.deepEqual(states(back.semesters), start, `${JSON.stringify(a)} → ${JSON.stringify(b)} → back`);
      assert.equal(back.changed, toB.changed, 'the way back changes as many courses');
    }
  }
});

test('legacy failed courses stay no-credit when a value is first chosen', () => {
  const semesters: Semester[] = [
    { year: 1, term: 'spring', courses: [{ id: 'old-fail', status: 'failed' }, { id: 'ok', status: 'completed' }] },
    { year: 3, term: 'fall', courses: [{ id: 'future-fail', status: 'failed' }] },
  ];
  const first = applyCurrentSemester(semesters, sem(2, 'spring'), null).semesters;
  assert.deepEqual(first[0].courses, [{ id: 'old-fail', status: 'failed', noCredit: true }, { id: 'ok', status: 'completed' }]);
  // 뒤 학기가 되면 예정으로 보이지만 미이수 표시는 기억한다
  assert.deepEqual(first[1].courses, [{ id: 'future-fail', status: 'planned', noCredit: true }]);
  const done = applyCurrentSemester(first, DONE, sem(2, 'spring')).semesters;
  assert.deepEqual(done[1].courses, [{ id: 'future-fail', status: 'failed', noCredit: true }]);
});

test('done: every course is past (completed, or failed when marked)', () => {
  const { semesters } = applyCurrentSemester(mixedPlan(), DONE, null);
  for (const course of semesters.flatMap((s) => s.courses)) {
    assert.equal(course.status, course.id.endsWith('-failed') ? 'failed' : 'completed');
  }
});

test('recompute keeps untouched semesters and courses as the same objects; an invalid value changes nothing', () => {
  const input: Semester[] = [
    { year: 1, term: 'spring', courses: [{ id: 'a', status: 'completed' }] },
    { year: 2, term: 'spring', courses: [{ id: 'b', status: 'completed' }] },
  ];
  const { semesters, changed } = applyCurrentSemester(input, sem(1, 'fall'), null);
  assert.equal(changed, 1);
  assert.strictEqual(semesters[0], input[0]);
  assert.notStrictEqual(semesters[1], input[1]);
  const invalid = applyCurrentSemester(input, { kind: 'semester', year: 9, term: 'spring' } as CurrentSemester, null);
  assert.equal(invalid.changed, 0);
  assert.strictEqual(invalid.semesters[1], input[1]);
});

test('in-place recompute changes the given objects and writes only courses whose state changes', () => {
  const plain = mixedPlan();
  const changed = applyCurrentSemesterInPlace(plain, sem(3, 'spring'), null);
  assert.equal(changed, 24 - 4);
  assert.deepEqual(states(plain), states(applyCurrentSemester(mixedPlan(), sem(3, 'spring'), null).semesters));
  assert.equal('noCredit' in plain[7].courses[0], false);

  // 접근자: 읽기 · 쓰기를 대신한다 (서버 문서용)
  const writes: string[] = [];
  const box = (course: Course) => ({ course });
  const boxed = mixedPlan().map((s) => ({ ...s, courses: s.courses.map(box) }));
  const accessor: CourseStateAccessor<{ course: Course }> = {
    read: ({ course }) => course,
    write: (target, state) => {
      writes.push(target.course.id);
      target.course = { ...target.course, status: state.status, ...(state.noCredit ? { noCredit: true } : {}) };
    },
  };
  const count = applyCurrentSemesterInPlace(boxed, DONE, null, accessor);
  assert.equal(count, 16);
  // 상태가 이미 맞는 과목(completed)은 쓰지 않는다. failed 는 noCredit 을 더하려고 쓴다
  assert.equal(writes.length, 24);
  assert.ok(!writes.some((id) => id.endsWith('-completed')));
  assert.equal(applyCurrentSemesterInPlace(boxed, DONE, DONE, accessor), 0);
  assert.equal(writes.length, 24, 'nothing is written again once the plan follows the value');
});

test('recomputeCourseState: mark = noCredit or a stored failed status', () => {
  assert.deepEqual(recomputeCourseState({ status: 'planned', noCredit: true }, 'past'), { status: 'failed', noCredit: true });
  assert.deepEqual(recomputeCourseState({ status: 'failed' }, 'now'), { status: 'enrolled', noCredit: true });
  assert.deepEqual(recomputeCourseState({ status: 'enrolled' }, 'past'), { status: 'completed', noCredit: false });
  // 처음 고름(decided = false): status 만 본다
  assert.deepEqual(recomputeCourseState({ status: 'completed', noCredit: true }, 'past', false), { status: 'completed', noCredit: false });
  assert.deepEqual(recomputeCourseState({ status: 'planned', noCredit: true }, 'past', false), { status: 'completed', noCredit: false });
  assert.deepEqual(recomputeCourseState({ status: 'failed' }, 'future', false), { status: 'planned', noCredit: true });
  assert.equal(hasNoCreditMark({ status: 'completed', noCredit: true }), true);
  assert.equal(hasNoCreditMark({ status: 'completed', noCredit: true }, false), false);
  assert.equal(hasNoCreditMark({ status: 'failed' }, false), true);
});

test('first choice looks at status only and drops a leftover noCredit; a decided plan keeps honouring noCredit', () => {
  // 예전 코드가 noCredit 을 모른 채 status 만 바꾼 고르지 않은 계획
  const plan = (): Semester[] => [
    { year: 1, term: 'spring', courses: [
      { id: 'fixed', status: 'completed', noCredit: true },
      { id: 'old-failed', status: 'failed' },
      { id: 'left', status: 'planned', noCredit: true },
    ] },
    { year: 3, term: 'spring', courses: [{ id: 'later', status: 'planned', noCredit: true }, { id: 'later-failed', status: 'failed' }] },
  ];
  for (const previous of [null, undefined, { kind: 'semester', year: 9, term: 'spring' } as CurrentSemester]) {
    const first = applyCurrentSemester(plan(), sem(2, 'spring'), previous);
    assert.deepEqual(states(first.semesters), ['fixed:completed', 'old-failed:failed+nc', 'left:completed', 'later:planned', 'later-failed:planned+nc'], String(previous));
    const inPlace = plan();
    assert.equal(applyCurrentSemesterInPlace(inPlace, sem(2, 'spring'), previous), first.changed);
    assert.deepEqual(states(inPlace), states(first.semesters));
    // 그 뒤로는 정해진 계획: 모든 학기 마침으로 바꾸면 처음 고를 때 정한 표시를 따른다
    assert.deepEqual(states(applyCurrentSemester(first.semesters, DONE, sem(2, 'spring')).semesters),
      ['fixed:completed', 'old-failed:failed+nc', 'left:completed', 'later:completed', 'later-failed:failed+nc']);
  }
  // 이미 정해진 계획에서 값을 바꾸면 noCredit 도 미이수다
  const decided = applyCurrentSemester(plan(), DONE, sem(2, 'spring'));
  assert.deepEqual(states(decided.semesters), ['fixed:failed+nc', 'old-failed:failed+nc', 'left:failed+nc', 'later:failed+nc', 'later-failed:failed+nc']);
});

test('withCourseState returns a new object only when something changes and drops a false noCredit', () => {
  const course: Course = { id: 'x', status: 'completed' };
  assert.strictEqual(withCourseState(course, { status: 'completed', noCredit: false }), course);
  const failed = withCourseState(course, { status: 'failed', noCredit: true });
  assert.deepEqual(failed, { id: 'x', status: 'failed', noCredit: true });
  assert.deepEqual(course, { id: 'x', status: 'completed' }, 'input is not changed');
  const back = withCourseState(failed, { status: 'completed', noCredit: false });
  assert.deepEqual(back, { id: 'x', status: 'completed' });
  assert.equal('noCredit' in back, false);
  // 저장하지 않는 false · undefined 키도 정리한다
  assert.equal('noCredit' in withCourseState({ id: 'y', status: 'planned', noCredit: false }, { status: 'planned', noCredit: false }), false);
});

test('adding a course: the slot decides in a decided plan, nothing is decided otherwise', () => {
  const now = sem(3, 'spring');
  assert.deepEqual(courseStateOnAdd({ year: 2, term: 'fall' }, now), { status: 'completed', noCredit: false });
  assert.deepEqual(courseStateOnAdd({ year: 3, term: 'spring' }, now), { status: 'enrolled', noCredit: false });
  assert.deepEqual(courseStateOnAdd({ year: 5, term: 'spring' }, now), { status: 'planned', noCredit: false });
  assert.deepEqual(courseStateOnAdd({ year: 6, term: 'fall' }, DONE), { status: 'completed', noCredit: false });
  assert.equal(courseStateOnAdd({ year: 1, term: 'spring' }, null), null);
  assert.equal(courseStateOnAdd({ year: 1, term: 'spring' }, undefined), null);
  // 되돌림으로 다시 넣는 과목은 미이수 표시를 지킨다
  assert.deepEqual(courseStateOnAdd({ year: 1, term: 'spring' }, now, true), { status: 'failed', noCredit: true });
});

test('moving a course: the destination decides and noCredit is cleared; not decided keeps the status', () => {
  const now = sem(3, 'spring');
  assert.deepEqual(courseStateOnMove({ year: 1, term: 'fall' }, now), { status: 'completed', noCredit: false });
  assert.deepEqual(courseStateOnMove({ year: 3, term: 'spring' }, now), { status: 'enrolled', noCredit: false });
  assert.deepEqual(courseStateOnMove({ year: 4, term: 'spring' }, now), { status: 'planned', noCredit: false });
  assert.deepEqual(courseStateOnMove({ year: 4, term: 'spring' }, DONE), { status: 'completed', noCredit: false });
  assert.equal(courseStateOnMove({ year: 4, term: 'spring' }, null), null);
});

test('status change: not decided takes all four; decided takes only completed/failed for past courses', () => {
  const slot = { year: 2, term: 'spring' as Term };
  // 고르지 않은 계획: 네 값을 받고 미이수 표시는 저장하지 않는다(남아 있으면 지운다 — state.noCredit 은 늘 false)
  for (const requested of STATUSES) {
    for (const course of [{ status: 'planned' }, { status: 'failed', noCredit: true }, { status: 'completed', noCredit: true }] as const) {
      assert.deepEqual(courseStateOnStatusChange(slot, null, course, requested), {
        ok: true,
        state: { status: requested, noCredit: false },
      });
    }
  }
  const now = sem(3, 'spring');
  assert.deepEqual(courseStateOnStatusChange(slot, now, { status: 'completed' }, 'failed'), { ok: true, state: { status: 'failed', noCredit: true } });
  assert.deepEqual(courseStateOnStatusChange(slot, now, { status: 'failed', noCredit: true }, 'completed'), { ok: true, state: { status: 'completed', noCredit: false } });
  assert.deepEqual(courseStateOnStatusChange(slot, DONE, { status: 'completed' }, 'failed'), { ok: true, state: { status: 'failed', noCredit: true } });

  // 거절: 지난 학기의 예정 · 수강중 요청, 수강 중인 학기 · 뒤 학기 과목
  assert.deepEqual(courseStateOnStatusChange(slot, now, { status: 'completed' }, 'planned'), { ok: false, reason: STATUS_CHANGE_COMPLETED_OR_FAILED });
  assert.deepEqual(courseStateOnStatusChange(slot, now, { status: 'completed' }, 'enrolled'), { ok: false, reason: STATUS_CHANGE_COMPLETED_OR_FAILED });
  for (const requested of ['completed', 'failed', 'planned'] as CourseStatus[]) {
    assert.deepEqual(courseStateOnStatusChange({ year: 3, term: 'spring' }, now, { status: 'enrolled' }, requested), { ok: false, reason: STATUS_CHANGE_PAST_ONLY });
  }
  for (const requested of ['completed', 'failed', 'enrolled'] as CourseStatus[]) {
    assert.deepEqual(courseStateOnStatusChange({ year: 4, term: 'fall' }, now, { status: 'planned' }, requested), { ok: false, reason: STATUS_CHANGE_PAST_ONLY });
  }
  // 이미 같은 상태로의 요청은 변화 없이 받는다 (미이수 표시도 그대로)
  assert.deepEqual(courseStateOnStatusChange({ year: 4, term: 'fall' }, now, { status: 'planned', noCredit: true }, 'planned'), { ok: true, state: { status: 'planned', noCredit: true } });
  assert.deepEqual(courseStateOnStatusChange({ year: 3, term: 'spring' }, now, { status: 'enrolled' }, 'enrolled'), { ok: true, state: { status: 'enrolled', noCredit: false } });
});

test('guess 1: the latest semester with an enrolled course', () => {
  const plan: Semester[] = [
    { year: 1, term: 'spring', courses: [{ id: 'a', status: 'completed' }] },
    { year: 2, term: 'spring', courses: [{ id: 'b', status: 'enrolled' }] },
    { year: 3, term: 'fall', courses: [{ id: 'c', status: 'enrolled' }] },
    { year: 4, term: 'spring', courses: [{ id: 'd', status: 'completed' }, { id: 'e', status: 'planned' }] },
  ];
  assert.deepEqual(guessCurrentSemester({ semesters: plan, enrollmentYear: 2020, today: new Date(2026, 2, 1) }), sem(3, 'fall'));
});

test('guess 2: the semester right after the latest completed or failed course, done after 4-2 unless a later semester exists', () => {
  const at = (slots: Array<[number, Term, CourseStatus]>) => slots.map(([year, term, status], i) => ({ year, term, courses: [{ id: `c${i}`, status }] }));
  const guess = (semesters: Semester[]) => guessCurrentSemester({ semesters, enrollmentYear: 2020, today: new Date(2026, 2, 1) });
  assert.deepEqual(guess(at([[1, 'spring', 'completed'], [2, 'fall', 'completed'], [3, 'spring', 'planned']])), sem(3, 'spring'));
  assert.deepEqual(guess(at([[1, 'spring', 'completed'], [3, 'spring', 'failed']])), sem(3, 'fall'));
  assert.deepEqual(guess(at([[4, 'spring', 'completed']])), sem(4, 'fall'));
  // 4학년 2학기까지 이수 → 모든 학기 마침
  assert.deepEqual(guess(at([[1, 'spring', 'completed'], [4, 'fall', 'completed']])), DONE);
  // 5학년 학기가 계획에 있으면 그 학기 (과목이 없어도)
  assert.deepEqual(guess([...at([[4, 'fall', 'completed']]), { year: 5, term: 'spring', courses: [] }]), sem(5, 'spring'));
  assert.deepEqual(guess(at([[5, 'spring', 'completed'], [5, 'fall', 'planned']])), sem(5, 'fall'));
  assert.deepEqual(guess(at([[5, 'fall', 'failed']])), DONE);
  // 4학년 2학기 뒤로 비어 있는 학년을 건너뛴 계획: 계획에 있는 다음 학기
  assert.deepEqual(guess([...at([[4, 'fall', 'completed']]), { year: 6, term: 'spring', courses: [] }]), sem(6, 'spring'));
  // 1학기 → 같은 학년 2학기, 2학기 → 다음 학년 1학기
  assert.deepEqual(guess(at([[2, 'spring', 'completed']])), sem(2, 'fall'));
  assert.deepEqual(guess(at([[2, 'fall', 'completed']])), sem(3, 'spring'));
});

test('guess 3: from the enrollment year and today (Jan–Jun = 1st term, Jul–Dec = 2nd term), clamped to 1-1 … 4-2', () => {
  const planned: Semester[] = [{ year: 2, term: 'spring', courses: [{ id: 'p', status: 'planned' }] }];
  const guess = (enrollmentYear: number | null | undefined, today: Date) => guessCurrentSemester({ semesters: planned, enrollmentYear, today });
  // 2024 입학, 2026년 → 3학년
  assert.deepEqual(guess(2024, new Date(2026, 0, 1)), sem(3, 'spring'));
  assert.deepEqual(guess(2024, new Date(2026, 1, 28)), sem(3, 'spring'));
  assert.deepEqual(guess(2024, new Date(2026, 5, 30, 23, 59)), sem(3, 'spring'));
  assert.deepEqual(guess(2024, new Date(2026, 6, 1)), sem(3, 'fall'));
  assert.deepEqual(guess(2024, new Date(2026, 6, 31)), sem(3, 'fall'));
  assert.deepEqual(guess(2024, new Date(2026, 11, 31, 23, 59)), sem(3, 'fall'));
  // 입학년도 없음 → 1학년 1학기
  assert.deepEqual(guess(null, new Date(2026, 8, 1)), sem(1, 'spring'));
  assert.deepEqual(guess(undefined, new Date(2026, 8, 1)), sem(1, 'spring'));
  // 범위 밖은 자른다
  assert.deepEqual(guess(2027, new Date(2026, 8, 1)), sem(1, 'spring'));
  assert.deepEqual(guess(2026, new Date(2026, 1, 1)), sem(1, 'spring'));
  assert.deepEqual(guess(2023, new Date(2026, 8, 1)), sem(4, 'fall'));
  assert.deepEqual(guess(2023, new Date(2027, 0, 10)), sem(4, 'fall'));
  assert.deepEqual(guess(2015, new Date(2026, 3, 1)), sem(4, 'fall'));
  // 과목이 없는 계획도 같다, today 를 넘기지 않으면 지금
  assert.deepEqual(guessCurrentSemester({ semesters: [], enrollmentYear: 2025, today: new Date(2026, 2, 3) }), sem(2, 'spring'));
  assert.ok(isCurrentSemester(guessCurrentSemester({ semesters: [], enrollmentYear: 2025 })));
});

test('value validation: format and range, normalised copy, equality', () => {
  assert.deepEqual(parseCurrentSemester({ kind: 'semester', year: 3, term: 'fall', extra: 1 }), sem(3, 'fall'));
  assert.deepEqual(parseCurrentSemester({ kind: 'done', year: 3 }), DONE);
  for (const year of [1, 6]) assert.ok(isCurrentSemester({ kind: 'semester', year, term: 'spring' }));
  const invalid: unknown[] = [
    null, undefined, 'done', 3, {}, { kind: 'semester' },
    { kind: 'semester', year: 0, term: 'spring' }, { kind: 'semester', year: 7, term: 'spring' },
    { kind: 'semester', year: 1.5, term: 'spring' }, { kind: 'semester', year: '1', term: 'spring' },
    { kind: 'semester', year: 1, term: 'summer' }, { kind: 'semester', year: 1 }, { kind: 'other', year: 1, term: 'spring' },
  ];
  for (const value of invalid) {
    assert.equal(parseCurrentSemester(value), null, JSON.stringify(value));
    assert.equal(isCurrentSemester(value), false);
  }
  assert.equal(sameCurrentSemester(null, undefined), true);
  assert.equal(sameCurrentSemester(null, sem(1, 'spring')), false);
  assert.equal(sameCurrentSemester(DONE, { kind: 'done' }), true);
  assert.equal(sameCurrentSemester(DONE, sem(4, 'fall')), false);
  assert.equal(sameCurrentSemester(sem(2, 'fall'), { kind: 'semester', year: 2, term: 'fall', extra: true }), true);
  assert.equal(sameCurrentSemester(sem(2, 'fall'), sem(2, 'spring')), false);
});

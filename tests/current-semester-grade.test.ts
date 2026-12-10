import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCurrentSemester,
  applyCurrentSemesterInPlace,
  courseStatusRequest,
  recomputeCourseState,
  STATUS_CHANGE_COMPLETED_OR_FAILED,
  STATUS_CHANGE_PAST_ONLY,
  type CourseStatus,
  type SemesterPosition,
} from '../src/lib/currentSemester';
import {
  GRADE_INVALID,
  GRADE_STATUS_MISMATCH,
  GRADES,
  computeGpa,
  computePlanGpa,
  effectiveGrade,
  gradeOnStatusChange,
  semesterGpaText,
  statusForGrade,
  type Grade,
} from '../src/lib/grades';
import type { CurrentSemester, Term } from '../src/types';

// 수강 중인 학기 과목의 성적 (current-semester-grade T1) — 순수 규칙.
// 수강중 과목은 상태가 그대로인 채 성적을 넣고(R1 · R2), 정한 계획이면 미이수 표시를 성적에 맞추고(R4),
// 그 학기가 지난 학기가 되면 성적이 결과를 정한다(R5). 평점은 수강중 성적도 센다(R8).

type Course = { id: string; status: CourseStatus; noCredit?: boolean; grade?: string };
type Semester = { year: number; term: Term; courses: Course[] };

const NOW: CurrentSemester = { kind: 'semester', year: 2, term: 'spring' };
const NEXT: CurrentSemester = { kind: 'semester', year: 2, term: 'fall' };
const PASSING: Grade[] = ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'P'];
const FAILING: Grade[] = ['F', 'NP'];
const POSITIONS: SemesterPosition[] = ['past', 'now', 'future'];

// ── R1 · R2 ──────────────────────────────────────────────────────────────

test('R1: an enrolled course reads every listed grade; a planned course reads none; completed / failed only a matching one', () => {
  for (const grade of GRADES) {
    assert.equal(effectiveGrade({ status: 'enrolled', grade }), grade, `enrolled ${grade}`);
    assert.equal(effectiveGrade({ status: 'planned', grade }), null, `planned ${grade}`);
    assert.equal(effectiveGrade({ status: 'completed', grade }), statusForGrade(grade) === 'completed' ? grade : null);
    assert.equal(effectiveGrade({ status: 'failed', grade }), statusForGrade(grade) === 'failed' ? grade : null);
  }
  // 낡은 문자열 · 성적 없음은 수강중이어도 null
  for (const grade of [undefined, null, 'A', 'a+', '', 4.5]) assert.equal(effectiveGrade({ status: 'enrolled', grade }), null, String(grade));
});

test('R2: the new status enrolled takes every listed grade; planned still rejects a grade; keep / clear / invalid are as before', () => {
  for (const grade of GRADES) {
    assert.deepEqual(gradeOnStatusChange('enrolled', grade), { kind: 'set', grade });
    assert.deepEqual(gradeOnStatusChange('planned', grade), { kind: 'reject', reason: GRADE_STATUS_MISMATCH });
  }
  assert.deepEqual(gradeOnStatusChange('enrolled', undefined), { kind: 'keep' });
  assert.deepEqual(gradeOnStatusChange('enrolled', null), { kind: 'clear' });
  assert.deepEqual(gradeOnStatusChange('enrolled', 'A'), { kind: 'reject', reason: GRADE_INVALID });
  assert.deepEqual(gradeOnStatusChange('completed', 'F'), { kind: 'reject', reason: GRADE_STATUS_MISMATCH });
});

// ── R3 · R4: courseStatusRequest ──────────────────────────────────────────

const slot = (year: number, term: Term) => ({ year, term });

test('R4 decided plan: a grade on an enrolled course keeps the status and sets the mark from the grade (F · NP → true, others or clear → off)', () => {
  const enrolled = { status: 'enrolled' as const };
  for (const grade of PASSING) {
    assert.deepEqual(courseStatusRequest(slot(2, 'spring'), NOW, enrolled, 'enrolled', grade), {
      ok: true, state: { status: 'enrolled', noCredit: false }, grade: { kind: 'set', grade },
    }, grade);
    // 미이수 표시가 남아 있던 과목(예: F 를 넣었던 과목)도 통과 성적이면 표시를 없앤다
    assert.deepEqual(courseStatusRequest(slot(2, 'spring'), NOW, { status: 'enrolled', noCredit: true }, 'enrolled', grade), {
      ok: true, state: { status: 'enrolled', noCredit: false }, grade: { kind: 'set', grade },
    }, `${grade} over a mark`);
  }
  for (const grade of FAILING) {
    assert.deepEqual(courseStatusRequest(slot(2, 'spring'), NOW, enrolled, 'enrolled', grade), {
      ok: true, state: { status: 'enrolled', noCredit: true }, grade: { kind: 'set', grade },
    }, grade);
  }
  // 지우기: 표시도 없앤다
  assert.deepEqual(courseStatusRequest(slot(2, 'spring'), NOW, { status: 'enrolled', noCredit: true, grade: 'F' }, 'enrolled', null), {
    ok: true, state: { status: 'enrolled', noCredit: false }, grade: { kind: 'clear' },
  });
  // 성적을 건드리지 않는 요청: 표시를 그대로 둔다
  for (const noCredit of [true, false]) {
    assert.deepEqual(courseStatusRequest(slot(2, 'spring'), NOW, { status: 'enrolled', noCredit }, 'enrolled', undefined), {
      ok: true, state: { status: 'enrolled', noCredit }, grade: { kind: 'keep' },
    }, `keep, mark ${noCredit}`);
  }
});

test('R3 decided plan: the status of a current-semester course still cannot change, and the reasons are the same as before', () => {
  for (const status of ['completed', 'failed', 'planned'] as const) {
    for (const grade of [undefined, null, 'A+', 'F'] as const) {
      assert.deepEqual(courseStatusRequest(slot(2, 'spring'), NOW, { status: 'enrolled' }, status, grade), {
        ok: false, reason: STATUS_CHANGE_PAST_ONLY,
      }, `${status} ${grade}`);
    }
  }
  // 지난 학기 과목에 수강중 + 성적은 상태 규칙이 거절 · 앞 학기 예정 과목에 성적은 성적 규칙이 거절
  assert.deepEqual(courseStatusRequest(slot(1, 'spring'), NOW, { status: 'completed' }, 'enrolled', 'A+'), {
    ok: false, reason: STATUS_CHANGE_COMPLETED_OR_FAILED,
  });
  assert.deepEqual(courseStatusRequest(slot(3, 'spring'), NOW, { status: 'planned' }, 'planned', 'A+'), {
    ok: false, reason: GRADE_STATUS_MISMATCH,
  });
  assert.deepEqual(courseStatusRequest(slot(2, 'spring'), NOW, { status: 'enrolled' }, 'enrolled', 'A'), { ok: false, reason: GRADE_INVALID });
});

test('R4 past courses are unchanged: the status decides the mark, a grade must match', () => {
  assert.deepEqual(courseStatusRequest(slot(1, 'spring'), NOW, { status: 'completed' }, 'failed', 'F'), {
    ok: true, state: { status: 'failed', noCredit: true }, grade: { kind: 'set', grade: 'F' },
  });
  assert.deepEqual(courseStatusRequest(slot(1, 'spring'), NOW, { status: 'failed', noCredit: true }, 'completed', null), {
    ok: true, state: { status: 'completed', noCredit: false }, grade: { kind: 'clear' },
  });
  assert.deepEqual(courseStatusRequest(slot(1, 'spring'), NOW, { status: 'completed' }, 'completed', 'F'), {
    ok: false, reason: GRADE_STATUS_MISMATCH,
  });
});

test('R4 undecided plan: no mark is written, also for an enrolled course with F', () => {
  for (const current of [null, undefined]) {
    for (const grade of [...GRADES, null, undefined]) {
      assert.deepEqual(courseStatusRequest(slot(2, 'spring'), current, { status: 'enrolled', noCredit: true }, 'enrolled', grade), {
        ok: true,
        state: { status: 'enrolled', noCredit: false },
        grade: grade === undefined ? { kind: 'keep' } : grade === null ? { kind: 'clear' } : { kind: 'set', grade },
      }, `${String(current)} ${String(grade)}`);
    }
  }
});

// ── R5: recomputeCourseState ──────────────────────────────────────────────

test('R5: an enrolled course with a grade becomes what the grade says once its semester is past (the grade decides, not the mark)', () => {
  for (const decided of [true, false]) {
    for (const noCredit of [true, false]) {
      for (const grade of PASSING) {
        assert.deepEqual(recomputeCourseState({ status: 'enrolled', noCredit, grade }, 'past', decided), { status: 'completed', noCredit: false },
          `${grade} mark ${noCredit} decided ${decided}`);
      }
      for (const grade of FAILING) {
        assert.deepEqual(recomputeCourseState({ status: 'enrolled', noCredit, grade }, 'past', decided), { status: 'failed', noCredit: true },
          `${grade} mark ${noCredit} decided ${decided}`);
      }
    }
  }
});

test('R5 leaves the other cases alone: no grade, another status, a stale string, or a semester that is now / future', () => {
  // 성적 없는 수강중 과목: 지금 규칙 (정한 계획은 표시로, 처음 고를 때는 status 만)
  assert.deepEqual(recomputeCourseState({ status: 'enrolled' }, 'past'), { status: 'completed', noCredit: false });
  assert.deepEqual(recomputeCourseState({ status: 'enrolled', noCredit: true }, 'past'), { status: 'failed', noCredit: true });
  assert.deepEqual(recomputeCourseState({ status: 'enrolled', noCredit: true }, 'past', false), { status: 'completed', noCredit: false });
  assert.deepEqual(recomputeCourseState({ status: 'enrolled', grade: 'A' }, 'past'), { status: 'completed', noCredit: false });
  // 다른 상태의 가려진 성적은 결과를 정하지 않는다
  assert.deepEqual(recomputeCourseState({ status: 'completed', grade: 'F' }, 'past'), { status: 'completed', noCredit: false });
  assert.deepEqual(recomputeCourseState({ status: 'failed', grade: 'A+' }, 'past'), { status: 'failed', noCredit: true });
  assert.deepEqual(recomputeCourseState({ status: 'planned', grade: 'F' }, 'past'), { status: 'completed', noCredit: false });
  // 지금 · 앞 학기: 성적이 있어도 지금 규칙
  for (const position of ['now', 'future'] as const) {
    const status = position === 'now' ? 'enrolled' : 'planned';
    assert.deepEqual(recomputeCourseState({ status: 'enrolled', grade: 'F' }, position), { status, noCredit: false }, position);
    assert.deepEqual(recomputeCourseState({ status: 'enrolled', noCredit: true, grade: 'F' }, position), { status, noCredit: true }, position);
    assert.deepEqual(recomputeCourseState({ status: 'enrolled', noCredit: true, grade: 'A+' }, position), { status, noCredit: true }, position);
  }
});

const plan = (): Semester[] => [
  { year: 1, term: 'spring', courses: [{ id: 'a', status: 'completed', grade: 'A0' }] },
  {
    year: 2,
    term: 'spring',
    courses: [
      { id: 'aplus', status: 'enrolled', grade: 'A+' },
      { id: 'f', status: 'enrolled', noCredit: true, grade: 'F' },
      { id: 'np', status: 'enrolled', noCredit: true, grade: 'NP' },
      { id: 'p', status: 'enrolled', grade: 'P' },
      { id: 'none', status: 'enrolled' },
    ],
  },
  { year: 3, term: 'spring', courses: [{ id: 'later', status: 'planned', grade: 'B0' }] },
];
const states = (semesters: Semester[]) =>
  semesters.flatMap((s) => s.courses.map((c) => `${c.id}:${c.status}${c.noCredit ? '!' : ''}${c.grade ? `:${c.grade}` : ''}`));

test('R5 through applyCurrentSemester: moving the current semester on turns graded enrolled courses into their result and counts them', () => {
  const { semesters, changed } = applyCurrentSemester(plan(), NEXT, NOW);
  assert.deepEqual(states(semesters), ['a:completed:A0', 'aplus:completed:A+', 'f:failed!:F', 'np:failed!:NP', 'p:completed:P', 'none:completed', 'later:planned:B0']);
  assert.equal(changed, 5);
  // 제자리 판도 같다
  const inPlace = plan();
  assert.equal(applyCurrentSemesterInPlace(inPlace, NEXT, NOW), 5);
  assert.deepEqual(states(inPlace), states(semesters));
  // 성적은 그대로 (규칙은 읽기만 한다)
  assert.deepEqual(semesters.flatMap((s) => s.courses.map((c) => c.grade ?? '-')), ['A0', 'A+', 'F', 'NP', 'P', '-', 'B0']);
});

test('round trip: now → past → now keeps grade and status consistent (enrolled again with the same grade, the mark follows the grade)', () => {
  const there = applyCurrentSemester(plan(), NEXT, NOW).semesters;
  const back = applyCurrentSemester(there, NOW, NEXT).semesters;
  assert.deepEqual(states(back), ['a:completed:A0', 'aplus:enrolled:A+', 'f:enrolled!:F', 'np:enrolled!:NP', 'p:enrolled:P', 'none:enrolled', 'later:planned:B0']);
  // 한 번 더 가도 같은 결과
  assert.deepEqual(states(applyCurrentSemester(back, NEXT, NOW).semesters), states(there));
  // done 까지 가도 성적대로
  assert.deepEqual(states(applyCurrentSemester(back, { kind: 'done' }, NOW).semesters).slice(1, 6), [
    'aplus:completed:A+', 'f:failed!:F', 'np:failed!:NP', 'p:completed:P', 'none:completed',
  ]);
});

test('R5 on the first choice: an enrolled course with a grade in an undecided plan becomes what the grade says; without one only its status counts', () => {
  const undecided: Semester[] = [
    { year: 1, term: 'spring', courses: [{ id: 'f', status: 'enrolled', grade: 'F' }, { id: 'a', status: 'enrolled', noCredit: true, grade: 'A+' }, { id: 'x', status: 'enrolled', noCredit: true }] },
  ];
  const { semesters, changed } = applyCurrentSemester(undecided, NOW, null);
  assert.deepEqual(states(semesters), ['f:failed!:F', 'a:completed:A+', 'x:completed']);
  assert.equal(changed, 3);
});

test('every position × every grade on an enrolled course: only past uses the grade', () => {
  for (const position of POSITIONS) {
    for (const grade of GRADES) {
      const state = recomputeCourseState({ status: 'enrolled', grade }, position);
      const expected = position === 'past'
        ? { status: statusForGrade(grade), noCredit: statusForGrade(grade) === 'failed' }
        : { status: position === 'now' ? 'enrolled' : 'planned', noCredit: false };
      assert.deepEqual(state, expected, `${position} ${grade}`);
    }
  }
});

// ── R8: 평점 ─────────────────────────────────────────────────────────────

const g = (credits: number, status: CourseStatus, grade?: Grade) => ({ credits, status, ...(grade ? { grade } : {}) });

test('R8: an enrolled grade counts in the GPA — F as 0 with its credits, P · NP left out, the formula unchanged', () => {
  assert.deepEqual(computeGpa([g(3, 'enrolled', 'A+')]), { gpa: 4.5, credits: 3 });
  // (4.5 × 3 + 0 × 2) / 5 = 2.7
  assert.deepEqual(computeGpa([g(3, 'enrolled', 'A+'), g(2, 'enrolled', 'F')]), { gpa: 2.7, credits: 5 });
  assert.deepEqual(computeGpa([g(3, 'enrolled', 'P'), g(3, 'enrolled', 'NP')]), { gpa: null, credits: 0 });
  assert.deepEqual(computeGpa([g(3, 'completed', 'B0'), g(3, 'enrolled', 'A+'), g(3, 'enrolled', 'P'), g(3, 'enrolled')]), { gpa: 3.75, credits: 6 });
  // 예정 과목의 성적은 여전히 세지 않는다
  assert.deepEqual(computeGpa([g(3, 'planned', 'A+'), g(3, 'enrolled', 'B0')]), { gpa: 3, credits: 3 });
  assert.deepEqual(semesterGpaText([g(3, 'enrolled', 'A+')]), { label: '평점', value: '4.50', text: '평점 4.50' });
  assert.equal(semesterGpaText([g(3, 'enrolled', 'NP')]), null);
  assert.equal(semesterGpaText([g(3, 'enrolled')]), null);
});

test('R8: the plan GPA (total and major) takes enrolled grades the same way', () => {
  const semesters = [
    { courses: [{ id: 'm1', departmentId: 'd1', category: 'major_required', ...g(3, 'completed', 'B0') }] },
    { courses: [
      { id: 'm2', departmentId: 'd1', category: 'major_elective', ...g(3, 'enrolled', 'A+') },
      { id: 'g1', departmentId: 'd1', category: 'general_elective', ...g(2, 'enrolled', 'F') },
      { id: 'g2', departmentId: 'd1', category: 'general_elective', ...g(3, 'enrolled', 'P') },
    ] },
  ];
  // 전체: (3 × 3 + 4.5 × 3 + 0 × 2) / 8 = 2.8125 → 2.81 · 전공: (3 + 4.5) / 2 = 3.75
  assert.deepEqual(computePlanGpa(semesters), { total: { gpa: 2.81, credits: 8 }, primaryMajor: { gpa: 3.75, credits: 6 } });
});

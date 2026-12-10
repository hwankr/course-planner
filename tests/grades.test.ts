import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GPA_MAX,
  GRADE_INVALID,
  GRADE_STATUS_MISMATCH,
  GRADES,
  applyGradeChange,
  computeGpa,
  computePlanGpa,
  effectiveGrade,
  formatGpa,
  gradeField,
  gradeOnStatusChange,
  gradePoint,
  parseGrade,
  statusForGrade,
  withGrade,
  type Grade,
} from '../src/lib/grades';
import { isMajorCategory } from '../src/lib/graduationDelta';

// 성적 규칙 — 순수 함수 (src/lib/grades.ts). 서버 · 스토어 · 가져오기에서의 동작은 각 파일의 테스트가 본다.

const STATUSES = ['planned', 'enrolled', 'completed', 'failed'] as const;
const PASSING: Grade[] = ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'P'];
const FAILING: Grade[] = ['F', 'NP'];
const NOT_GRADES: unknown[] = ['A', 'B', 'a+', 'A+ ', ' A+', 'a0', 'np', 'Np', 'f', 'A0+', '', '4.5', 4.5, 0, null, undefined, true, {}, ['A+']];

test('the grade list, its order, the points (4.5 max) and what each grade means for the status', () => {
  assert.deepEqual([...GRADES], ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'F', 'P', 'NP']);
  assert.equal(GPA_MAX, 4.5);
  assert.deepEqual(
    GRADES.map((grade) => [grade, gradePoint(grade)]),
    [['A+', 4.5], ['A0', 4], ['B+', 3.5], ['B0', 3], ['C+', 2.5], ['C0', 2], ['D+', 1.5], ['D0', 1], ['F', 0], ['P', null], ['NP', null]]
  );
  for (const grade of PASSING) assert.equal(statusForGrade(grade), 'completed', grade);
  for (const grade of FAILING) assert.equal(statusForGrade(grade), 'failed', grade);
});

test('parseGrade takes exactly the listed strings and fixes nothing', () => {
  for (const grade of GRADES) assert.equal(parseGrade(grade), grade);
  for (const value of NOT_GRADES) assert.equal(parseGrade(value), null, JSON.stringify(value));
  assert.deepEqual(gradeField('A+'), { grade: 'A+' });
  assert.deepEqual(gradeField('NP'), { grade: 'NP' });
  for (const value of NOT_GRADES) assert.deepEqual(gradeField(value), {}, JSON.stringify(value));
  assert.equal('grade' in gradeField(undefined), false, 'no grade key without a value');
});

test('effectiveGrade: a listed grade is read when it matches the status, and any listed grade on an enrolled course', () => {
  for (const status of STATUSES) {
    for (const grade of GRADES) {
      const expected = status === 'enrolled' || statusForGrade(grade) === status ? grade : null;
      assert.equal(effectiveGrade({ status, grade }), expected, `${status} ${grade}`);
    }
    assert.equal(effectiveGrade({ status }), null, `${status} without a grade`);
    for (const value of NOT_GRADES) assert.equal(effectiveGrade({ status, grade: value }), null, `${status} ${JSON.stringify(value)}`);
  }
  // 예정 과목은 성적이 있어도 읽지 않는다 (옮기거나 수강 중인 학기를 바꿔 상태가 맞지 않게 된 경우)
  assert.equal(effectiveGrade({ status: 'planned', grade: 'A+' }), null);
  // 수강중 과목은 상태가 그대로인 채 넣은 성적을 읽는다 (F · NP 도)
  assert.equal(effectiveGrade({ status: 'enrolled', grade: 'F' }), 'F');
  // 상태와 맞지 않는 성적, 예전에 저장된 낡은 문자열
  assert.equal(effectiveGrade({ status: 'completed', grade: 'F' }), null);
  assert.equal(effectiveGrade({ status: 'failed', grade: 'A+' }), null);
  assert.equal(effectiveGrade({ status: 'completed', grade: 'A' }), null);
});

test('gradeOnStatusChange: undefined keeps, null clears, a listed grade is set when it matches or the new status is enrolled, anything else is rejected', () => {
  assert.equal(GRADE_INVALID, '성적 값이 올바르지 않아요.');
  assert.equal(GRADE_STATUS_MISMATCH, '성적과 이수 여부가 맞지 않아요.');
  for (const status of STATUSES) {
    // 없음: 새 상태와 맞지 않아도 지우지 않는다
    assert.deepEqual(gradeOnStatusChange(status, undefined), { kind: 'keep' }, status);
    assert.deepEqual(gradeOnStatusChange(status, null), { kind: 'clear' }, status);
    for (const grade of GRADES) {
      // 수강중: 상태는 그대로 어느 성적이든 넣는다 · 예정: 어느 성적도 받지 않는다
      const expected = status === 'enrolled' || statusForGrade(grade) === status
        ? { kind: 'set', grade }
        : { kind: 'reject', reason: GRADE_STATUS_MISMATCH };
      assert.deepEqual(gradeOnStatusChange(status, grade), expected, `${status} ${grade}`);
    }
    for (const value of NOT_GRADES.filter((v) => v !== null && v !== undefined)) {
      assert.deepEqual(gradeOnStatusChange(status, value), { kind: 'reject', reason: GRADE_INVALID }, `${status} ${JSON.stringify(value)}`);
    }
  }
});

test('withGrade returns the same object when nothing changes and removes the key for null; applyGradeChange follows the change', () => {
  const plain = { id: 'x', status: 'completed' };
  const graded = { id: 'x', status: 'completed', grade: 'A+' as Grade };

  assert.strictEqual(withGrade(graded, 'A+'), graded, 'same grade → same object');
  assert.strictEqual(withGrade(plain, null), plain, 'no grade to clear → same object');

  const set = withGrade(plain, 'B0');
  assert.notStrictEqual(set, plain);
  assert.deepEqual(set, { id: 'x', status: 'completed', grade: 'B0' });
  assert.deepEqual(plain, { id: 'x', status: 'completed' }, 'input is not changed');

  const changed = withGrade(graded, 'C+');
  assert.deepEqual(changed, { id: 'x', status: 'completed', grade: 'C+' });
  assert.equal(graded.grade, 'A+', 'input is not changed');

  const cleared = withGrade(graded, null);
  assert.deepEqual(cleared, { id: 'x', status: 'completed' });
  assert.equal('grade' in cleared, false, 'no grade: undefined key is left');
  // 예전 값이 남긴 grade: undefined 키도 지운다
  const leftover = withGrade({ id: 'x', status: 'completed', grade: undefined }, null);
  assert.equal('grade' in leftover, false);

  assert.strictEqual(applyGradeChange(graded, { kind: 'keep' }), graded);
  assert.deepEqual(applyGradeChange(graded, { kind: 'clear' }), { id: 'x', status: 'completed' });
  assert.deepEqual(applyGradeChange(plain, { kind: 'set', grade: 'F' }), { id: 'x', status: 'completed', grade: 'F' });
  assert.strictEqual(applyGradeChange(graded, { kind: 'set', grade: 'A+' }), graded);
});

test('withGrade / applyGradeChange types describe the result (checked by tsc; the runtime part only mirrors it)', () => {
  const original = { id: 'x', status: 'completed', grade: 'A+' as Grade };
  const cleared = withGrade(original, null);
  // @ts-expect-error -- 지운 결과에는 grade 가 없다
  const gone: Grade = cleared.grade;
  assert.equal(gone, undefined);
  const set: 'B0' = withGrade(original, 'B0').grade;
  assert.equal(set, 'B0');
  const either = withGrade(original, Math.random() < 2 ? 'C+' : null);
  // @ts-expect-error -- 넣을 수도 지울 수도 있으면 grade 는 없을 수 있다
  const maybe: Grade = either.grade;
  assert.equal(maybe, 'C+');
  const kept = applyGradeChange(original, { kind: 'clear' });
  // @ts-expect-error -- 처리 결과의 grade 도 없을 수 있다
  const unknownGrade: Grade = kept.grade;
  assert.equal(unknownGrade, undefined);
});

const c = (credits: number, status: string, grade?: unknown) => ({ credits, status, ...(grade === undefined ? {} : { grade }) });

test('computeGpa: credit-weighted over A+–F, F counts as 0 with its credits, P/NP and grade-less courses are left out', () => {
  // (4.5 × 3 + 3.0 × 3 + 0 × 2) / 8 = 22.5 / 8 = 2.8125 → 2.81
  const base = [c(3, 'completed', 'A+'), c(3, 'completed', 'B0'), c(2, 'failed', 'F')];
  assert.deepEqual(computeGpa(base), { gpa: 2.81, credits: 8 });

  const extras = [
    c(3, 'completed', 'P'),
    c(2, 'failed', 'NP'),
    c(3, 'failed'), // 성적 없는 미이수
    c(3, 'completed'), // 성적 없는 이수
    c(3, 'planned', 'A+'), // 예정 과목에 남은 성적
    c(3, 'completed', 'F'), // 상태와 맞지 않는 성적
    c(3, 'failed', 'A+'),
    c(3, 'completed', 'A'), // 낡은 문자열
    c(0, 'completed', 'A+'), // 학점이 없는 과목
    c(Number.NaN, 'completed', 'A+'),
  ];
  assert.deepEqual(computeGpa([...base, ...extras]), { gpa: 2.81, credits: 8 });
  assert.deepEqual(computeGpa([...extras.slice(0, 2), ...base]), { gpa: 2.81, credits: 8 }, 'order does not matter');

  // F 만 있어도 평점이 있다 (0.00)
  assert.deepEqual(computeGpa([c(3, 'failed', 'F')]), { gpa: 0, credits: 3 });
  assert.deepEqual(computeGpa([c(3, 'completed', 'A+'), c(1, 'completed', 'A+')]), { gpa: 4.5, credits: 4 });
  // 학점 가중: A+ 1학점 + C0 3학점 = (4.5 + 6) / 4 = 2.625 → 2.63
  assert.deepEqual(computeGpa([c(1, 'completed', 'A+'), c(3, 'completed', 'C0')]), { gpa: 2.63, credits: 4 });
});

test('computeGpa: nothing to count gives null and 0 credits', () => {
  assert.deepEqual(computeGpa([]), { gpa: null, credits: 0 });
  assert.deepEqual(computeGpa([c(3, 'completed', 'P'), c(3, 'failed', 'NP'), c(3, 'failed'), c(3, 'planned', 'A+')]), { gpa: null, credits: 0 });
});

test('computeGpa rounds at the third decimal (5 rounds up) from integer half-points, so float drift never moves the boundary', () => {
  // 반점 합 767, 학점 100 → 3.835 → 3.84. A0 67학점(3학점 22과목 + 1학점) + B+ 33학점(3학점 11과목).
  // 소수로 나눈 3.835 는 3.83499… 라 toFixed(2) 로 자르면 3.83 이 되는 경계다.
  const boundary = [
    ...Array.from({ length: 22 }, () => c(3, 'completed', 'A0')),
    c(1, 'completed', 'A0'),
    ...Array.from({ length: 11 }, () => c(3, 'completed', 'B+')),
  ];
  assert.deepEqual(computeGpa(boundary), { gpa: 3.84, credits: 100 });
  // 반점 합 765 / 학점 100 = 3.825 → 3.83 (A0 65 + B+ 35)
  assert.deepEqual(computeGpa([c(65, 'completed', 'A0'), c(35, 'completed', 'B+')]), { gpa: 3.83, credits: 100 });
  // 셋째 자리 이하: 25/6 = 4.1666… → 4.17, 23/6 = 3.8333… → 3.83, 19/6 = 3.1666… → 3.17
  assert.equal(computeGpa([c(1, 'completed', 'A+'), c(1, 'completed', 'A0'), c(1, 'completed', 'A0')]).gpa, 4.17);
  assert.equal(computeGpa([c(1, 'completed', 'A0'), c(1, 'completed', 'A0'), c(1, 'completed', 'B+')]).gpa, 3.83);
  assert.equal(computeGpa([c(1, 'completed', 'B0'), c(1, 'completed', 'B0'), c(1, 'completed', 'B+')]).gpa, 3.17);
  // 결과는 늘 소수 둘째 자리까지의 값이다
  for (let credits = 1; credits <= 40; credits += 1) {
    for (const grade of ['A+', 'B+', 'C0', 'D+'] as Grade[]) {
      const { gpa } = computeGpa([c(credits, 'completed', grade), c(3, 'completed', 'A0'), c(2, 'failed', 'F')]);
      assert.equal(Number(gpa!.toFixed(2)), gpa, `${credits} ${grade}`);
    }
  }
});

test('computeGpa counts only finite positive numbers as credits (strings, booleans, Infinity, negatives are left out)', () => {
  const odd = (credits: unknown) => ({ credits: credits as number, status: 'completed', grade: 'A+' });
  const base = [c(3, 'completed', 'B0')];
  for (const credits of ['3', '', true, false, null, undefined, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NaN, -3, 0, -0, {}, [3]]) {
    assert.deepEqual(computeGpa([...base, odd(credits)]), { gpa: 3, credits: 3 }, String(credits));
    assert.deepEqual(computeGpa([odd(credits)]), { gpa: null, credits: 0 }, `${String(credits)} alone`);
  }
});

test('computeGpa with fractional credits: scaled to integers, so 2.125 rounds up and the returned credits stay in the original unit', () => {
  // B0 1학점 + D+ 1.4학점 = (3 + 2.1) / 2.4 = 2.125 → 2.13
  assert.deepEqual(computeGpa([c(1, 'completed', 'B0'), c(1.4, 'completed', 'D+')]), { gpa: 2.13, credits: 2.4 });
  // A+ 0.5학점 + C0 2.5학점 = (2.25 + 5) / 3 = 2.4166… → 2.42
  assert.deepEqual(computeGpa([c(0.5, 'completed', 'A+'), c(2.5, 'completed', 'C0')]), { gpa: 2.42, credits: 3 });
  // 학점 합도 정수로 더한다: 0.1 + 0.2 = 0.3 (소수 덧셈의 0.30000000000000004 가 아니다)
  assert.deepEqual(computeGpa([c(0.1, 'completed', 'A0'), c(0.2, 'completed', 'A0')]), { gpa: 4, credits: 0.3 });
  // 정수 학점은 그대로: 767 / 100 → 3.84 (위 경계 테스트와 같은 값)
  assert.deepEqual(computeGpa([c(67, 'completed', 'A0'), c(33, 'completed', 'B+')]), { gpa: 3.84, credits: 100 });
});

test('formatGpa always shows two decimals', () => {
  assert.equal(formatGpa(3.9), '3.90');
  assert.equal(formatGpa(4.5), '4.50');
  assert.equal(formatGpa(0), '0.00');
  assert.equal(formatGpa(3.84), '3.84');
  assert.equal(formatGpa(2.63), '2.63');
  assert.equal(formatGpa(computeGpa([c(1, 'completed', 'A+'), c(1, 'completed', 'A0'), c(1, 'completed', 'A0')]).gpa!), '4.17');
});

test('isMajorCategory is the major-category check of graduationDelta', () => {
  for (const category of ['major_required', 'major_compulsory', 'major_elective']) assert.equal(isMajorCategory(category), true, category);
  for (const category of ['general_required', 'general_elective', 'free_elective', 'teaching', '', null, undefined, 'major']) {
    assert.equal(isMajorCategory(category), false, String(category));
  }
});

type PlanCourse = { id?: string; departmentId?: string; credits: number; status: string; grade?: string; category?: string };
const pc = (id: string, category: string | undefined, grade: string | undefined, extra: Partial<PlanCourse> = {}): PlanCourse => ({
  id, credits: 3, status: grade === 'F' || grade === 'NP' ? 'failed' : 'completed', ...(category ? { category } : {}), ...(grade ? { grade } : {}), ...extra,
});

test('computePlanGpa: total counts every course, the major GPA only major-category primary-major courses', () => {
  const semesters = [
    { courses: [pc('m1', 'major_required', 'A+', { departmentId: 'd1' }), pc('g1', 'general_elective', 'C0', { departmentId: 'd1' })] },
    { courses: [pc('m2', 'major_elective', 'B0', { departmentId: 'd1' }), pc('t1', 'teaching', 'A0'), pc('x1', undefined, 'D0')] },
    { courses: [pc('m3', 'major_compulsory', 'F', { departmentId: 'd1' }), pc('m4', 'major_elective', 'P', { departmentId: 'd1' })] },
    { courses: [pc('m5', 'major_elective', 'A+', { departmentId: 'd1', status: 'planned' })] },
  ];
  // 전체: A+ · C0 · B0 · A0 · D0 · F (각 3학점) = (9 + 4 + 6 + 8 + 2 + 0) / 12 = 2.4166… → 2.42
  // 전공: A+ · B0 · F = (9 + 6 + 0) / 6 = 2.5
  const single = computePlanGpa(semesters);
  assert.deepEqual(single, { total: { gpa: 2.42, credits: 18 }, primaryMajor: { gpa: 2.5, credits: 9 } });
  assert.deepEqual(computePlanGpa(semesters, { majorType: 'single', secondaryDepartmentId: 'd2' }), single);

  // 복수전공 · 부전공 학과의 전공 과목은 전체에만 들어간다
  const withSecond = [...semesters, { courses: [pc('s1', 'major_required', 'D0', { departmentId: 'd2' }), pc('s2', 'general_required', 'D0', { departmentId: 'd2' })] }];
  for (const majorType of ['double', 'minor'] as const) {
    const result = computePlanGpa(withSecond, { majorType, secondaryDepartmentId: 'd2' });
    // 전체: 위 6과목 + D0 · D0 = (29 + 2 + 2) / 16 = 2.0625 → 2.06. 전공은 그대로 (s1 을 넣었다면 2.13)
    assert.deepEqual(result, { total: { gpa: 2.06, credits: 24 }, primaryMajor: { gpa: 2.5, credits: 9 } }, majorType);
  }
  // 학과 정보가 없는 예전 과목은 과목 ID 목록으로 나눈다 (resolveMajorTrack 과 같다)
  const legacy = [{ courses: [pc('m1', 'major_required', 'A+'), pc('s1', 'major_required', 'F')] }];
  assert.deepEqual(
    computePlanGpa(legacy, { majorType: 'double', secondaryDepartmentId: 'd2', secondaryCourseIds: ['s1'] }),
    { total: { gpa: 2.25, credits: 6 }, primaryMajor: { gpa: 4.5, credits: 3 } }
  );

  assert.deepEqual(computePlanGpa([]), { total: { gpa: null, credits: 0 }, primaryMajor: { gpa: null, credits: 0 } });
  // 전공 과목에 성적이 없으면 전공 평점만 없다
  assert.deepEqual(computePlanGpa([{ courses: [pc('g1', 'general_elective', 'B+'), pc('m1', 'major_elective', undefined)] }]), {
    total: { gpa: 3.5, credits: 3 },
    primaryMajor: { gpa: null, credits: 0 },
  });
});

/**
 * 수강 중인 학기 규칙 — 과목 상태를 정하는 공용 순수 함수
 *
 * 수강 중인 학기를 고르면 그 앞 학기 과목은 이수, 그 학기는 수강중, 뒤 학기는 예정이다.
 * 지난 학기 과목만 과목별로 이수 ↔ 미이수(noCredit)를 바꾼다. 수강 중인 학기 과목은 상태가 수강중 그대로인 채 성적만 넣고,
 * 성적에 맞춰 미이수 표시를 둔다 — 그 학기가 지난 학기가 되면 넣은 성적대로 이수 · 미이수가 된다.
 * 아직 고르지 않은 계획은 예전처럼 동작한다.
 * 저장된 status 가 계속 진실이다 — 값을 고를 때와 과목을 넣고 옮길 때 이 규칙으로 status 를 계산해 저장한다.
 *
 * 서버 서비스 · 회원 스토어 · 비회원 스토어가 같은 함수를 부른다.
 * 순수 함수만 포함 (HTTP · Mongoose · React · Zustand 의존 없음). API 분리 시 백엔드와 프론트 양쪽에서 공유(복사)한다.
 */

import type { CurrentSemester, Term } from '@/types';
import { gradeOnStatusChange, parseGrade, statusForGrade, type GradeChange } from '@/lib/grades';

export type CourseStatus = 'planned' | 'enrolled' | 'completed' | 'failed';

/** 수강 중인 학기에 대한 학기의 위치 */
export type SemesterPosition = 'past' | 'now' | 'future';

export interface SemesterRef {
  year: number;
  term: Term;
}

/** 규칙이 읽는 과목 필드. 성적은 수강중 과목이 지난 학기가 될 때의 결과를 정한다(저장값 그대로 — parseGrade 로 읽는다) */
export interface CourseStatusFields {
  status: CourseStatus;
  noCredit?: boolean | null;
  grade?: unknown;
}

/** 규칙이 정한 과목 상태. noCredit 이 false 면 저장하지 않는다(필드를 지운다) */
export interface CourseState {
  status: CourseStatus;
  noCredit: boolean;
}

export const CURRENT_SEMESTER_MIN_YEAR = 1;
export const CURRENT_SEMESTER_MAX_YEAR = 6;

/** 기본 학기(1–4학년)의 마지막 — 추정에서 쓴다 */
const LAST_BASE_SEMESTER: SemesterRef = { year: 4, term: 'fall' };
const FIRST_SEMESTER: SemesterRef = { year: 1, term: 'spring' };

// ============================================
// 학기 순서
// ============================================

/** 학기 순서: year * 2 + (2학기면 1) */
export function semesterOrder(year: number, term: Term): number {
  return year * 2 + (term === 'fall' ? 1 : 0);
}

/** 학기 비교 (a 가 앞이면 음수, 같으면 0, 뒤면 양수) */
export function compareSemesters(a: SemesterRef, b: SemesterRef): number {
  return semesterOrder(a.year, a.term) - semesterOrder(b.year, b.term);
}

/** 바로 다음 학기 (1학기 → 같은 학년 2학기, 2학기 → 다음 학년 1학기) */
export function nextSemester(semester: SemesterRef): SemesterRef {
  return semester.term === 'spring'
    ? { year: semester.year, term: 'fall' }
    : { year: semester.year + 1, term: 'spring' };
}

// ============================================
// 값 검증
// ============================================

/**
 * 수강 중인 학기 값을 검증해 정규화한 새 값을 돌려준다. 형식·범위가 맞지 않으면 null.
 * - `{ kind: 'semester', year: 1–6 정수, term: 'spring' | 'fall' }`
 * - `{ kind: 'done' }`
 * 다른 필드는 버린다. null · undefined(아직 고르지 않음)도 null 이다.
 */
export function parseCurrentSemester(value: unknown): CurrentSemester | null {
  if (!value || typeof value !== 'object') return null;
  const { kind, year, term } = value as { kind?: unknown; year?: unknown; term?: unknown };
  if (kind === 'done') return { kind: 'done' };
  if (kind !== 'semester') return null;
  if (
    typeof year !== 'number' ||
    !Number.isInteger(year) ||
    year < CURRENT_SEMESTER_MIN_YEAR ||
    year > CURRENT_SEMESTER_MAX_YEAR
  ) {
    return null;
  }
  if (term !== 'spring' && term !== 'fall') return null;
  return { kind: 'semester', year, term };
}

/** 올바른 수강 중인 학기 값인가 (형식·범위) */
export function isCurrentSemester(value: unknown): value is CurrentSemester {
  return parseCurrentSemester(value) !== null;
}

/** 두 값이 같은가. 아직 고르지 않음(null · undefined · 잘못된 값)끼리는 같다 */
export function sameCurrentSemester(a: unknown, b: unknown): boolean {
  const x = parseCurrentSemester(a);
  const y = parseCurrentSemester(b);
  if (!x || !y) return !x && !y;
  if (x.kind === 'done' || y.kind === 'done') return x.kind === y.kind;
  return x.year === y.year && x.term === y.term;
}

// ============================================
// 위치와 상태
// ============================================

/**
 * 학기의 위치. 아직 고르지 않았으면 null.
 * `done` 이면 모든 학기가 지난 학기다. 가리키는 학기가 계획에 없어도 (year, term) 순서로 비교한다.
 */
export function semesterPosition(
  semester: SemesterRef,
  current: CurrentSemester | null | undefined
): SemesterPosition | null {
  const value = parseCurrentSemester(current);
  if (!value) return null;
  if (value.kind === 'done') return 'past';
  const diff = compareSemesters(semester, value);
  if (diff < 0) return 'past';
  return diff === 0 ? 'now' : 'future';
}

/** 위치와 미이수 표시로 정한 상태 */
export function statusFor(position: SemesterPosition, noCredit: boolean): CourseStatus {
  if (position === 'past') return noCredit ? 'failed' : 'completed';
  return position === 'now' ? 'enrolled' : 'planned';
}

/**
 * 미이수 표시.
 * - 정해진 계획(decided = true, 기본값): noCredit 이 true 이거나 status 가 'failed'.
 * - 아직 고르지 않은 계획(decided = false): status 가 'failed' 인지만 본다. 고르지 않은 계획에서는 status 만이 진실이라
 *   남아 있는 noCredit 은 무시한다(예전 코드는 noCredit 을 모른 채 status 만 바꾼다).
 */
export function hasNoCreditMark(course: CourseStatusFields, decided = true): boolean {
  return course.status === 'failed' || (decided && course.noCredit === true);
}

/**
 * 수강 중인 학기를 고르거나 바꿀 때 과목 하나의 새 상태 (grade 등 다른 필드는 규칙이 읽기만 하고 건드리지 않는다).
 * decided = 바꾸기 전에 값이 정해져 있었는가. 처음 고를 때(false)는 낡은 noCredit 을 무시한다.
 * 수강중 과목에 올바른 성적이 있고 그 학기가 지난 학기가 되면 그 성적이 결과다 — A+ … D0 · P 는 이수, F · NP 는 미이수
 * (처음 고를 때도 같다). 성적 없는 수강중 과목, 다른 status, 지금 · 앞 학기는 미이수 표시로 정한다.
 */
export function recomputeCourseState(
  course: CourseStatusFields,
  position: SemesterPosition,
  decided = true
): CourseState {
  const grade = position === 'past' && course.status === 'enrolled' ? parseGrade(course.grade) : null;
  if (grade) {
    const status = statusForGrade(grade);
    return { status, noCredit: status === 'failed' };
  }
  const mark = hasNoCreditMark(course, decided);
  return { status: statusFor(position, mark), noCredit: mark };
}

/** 과목의 status · noCredit 이 그 상태와 같은가 (noCredit 은 true 인지만 본다) */
export function sameCourseState(course: CourseStatusFields, state: CourseState): boolean {
  return course.status === state.status && (course.noCredit === true) === state.noCredit;
}

/**
 * 과목 객체에 상태를 입힌 새 객체 (입력은 바꾸지 않는다). 이미 그 상태면 같은 객체를 돌려준다.
 * noCredit 은 true 일 때만 두고, 아니면 키를 지운다.
 */
export function withCourseState<C extends CourseStatusFields>(course: C, state: CourseState): C {
  const tidy = state.noCredit ? course.noCredit === true : !('noCredit' in course);
  if (tidy && course.status === state.status) return course;
  const next = { ...course, status: state.status };
  if (state.noCredit) next.noCredit = true;
  else delete next.noCredit;
  return next;
}

// ============================================
// 수강 중인 학기를 고름 / 바꿈
// ============================================

interface SemesterWithCourses<C> {
  year: number;
  term: Term;
  courses: C[];
}

/**
 * 수강 중인 학기를 적용해 모든 과목의 status · noCredit 을 다시 계산한다 (입력을 바꾸지 않는다).
 * previous = 바꾸기 전의 값(계획에 저장돼 있던 값). 없거나 잘못된 값이면 처음 고르는 것이라 낡은 noCredit 을 무시한다.
 * 과목마다 recomputeCourseState 로 정한다 — 지난 자리가 된 수강중 과목은 올바른 성적을 먼저 본다(F · NP 면 미이수).
 * 그 밖의 과목은 처음이면 status 'failed' 만, 정해져 있었으면 noCredit · 'failed' 를 모두 미이수로 본다.
 * 바뀐 과목이 없는 학기·과목은 같은 객체를 그대로 둔다.
 * changed = 다시 계산하기 전후에 status 가 달라진 과목 수. 잘못된 값이면 아무것도 바꾸지 않는다.
 */
export function applyCurrentSemester<C extends CourseStatusFields, S extends SemesterWithCourses<C>>(
  semesters: readonly S[],
  current: CurrentSemester,
  previous: CurrentSemester | null | undefined
): { semesters: S[]; changed: number } {
  let changed = 0;
  if (!parseCurrentSemester(current)) return { semesters: [...semesters], changed };
  const decided = parseCurrentSemester(previous) !== null;
  const next = semesters.map((semester) => {
    const position = semesterPosition(semester, current)!;
    let touched = false;
    const courses = semester.courses.map((course) => {
      const state = recomputeCourseState(course, position, decided);
      if (course.status !== state.status) changed += 1;
      const updated = withCourseState(course, state);
      if (updated !== course) touched = true;
      return updated;
    });
    return touched ? { ...semester, courses } : semester;
  });
  return { semesters: next, changed };
}

/** 제자리 계산에서 과목의 상태를 읽고 쓰는 방법 (서버 문서처럼 평범한 객체가 아닌 과목용) */
export interface CourseStateAccessor<C> {
  read(course: C): CourseStatusFields;
  write(course: C, state: CourseState): void;
}

/** 평범한 객체: 필드를 바로 읽고 쓰며, noCredit 이 false 면 키를 지운다 */
export const plainCourseStateAccessor: CourseStateAccessor<CourseStatusFields> = {
  read: (course) => course,
  write: (course, state) => {
    course.status = state.status;
    if (state.noCredit) course.noCredit = true;
    else delete course.noCredit;
  },
};

/**
 * applyCurrentSemester 의 제자리 판 — 서버 문서나 스토어 초안처럼 바꿔도 되는 학기 목록을 직접 고친다.
 * previous 의 뜻은 applyCurrentSemester 와 같다. 상태가 달라지는 과목에만 accessor.write 를 부른다.
 * 돌려주는 값 = status 가 달라진 과목 수.
 */
export function applyCurrentSemesterInPlace<C>(
  semesters: Iterable<{ year: number; term: Term; courses: Iterable<C> }>,
  current: CurrentSemester,
  previous: CurrentSemester | null | undefined,
  accessor: CourseStateAccessor<C> = plainCourseStateAccessor as unknown as CourseStateAccessor<C>
): number {
  let changed = 0;
  if (!parseCurrentSemester(current)) return changed;
  const decided = parseCurrentSemester(previous) !== null;
  for (const semester of semesters) {
    const position = semesterPosition(semester, current)!;
    for (const course of semester.courses) {
      const before = accessor.read(course);
      const state = recomputeCourseState(before, position, decided);
      if (sameCourseState(before, state)) continue;
      if (before.status !== state.status) changed += 1;
      accessor.write(course, state);
    }
  }
  return changed;
}

// ============================================
// 넣기 · 옮기기 · 과목별 상태 변경
// ============================================

/**
 * 과목을 넣을 때의 상태. 아직 고르지 않은 계획이면 null (호출처가 지금처럼 정한다 — 새 과목은 'planned').
 * 정해진 계획이면 넣는 학기의 위치로 정한다. 새 과목은 noCredit 이 없다(false).
 * noCredit 을 넘기면 그 표시를 지킨다 — 저장 실패로 뺀 과목을 다시 넣는 되돌림용이다.
 */
export function courseStateOnAdd(
  semester: SemesterRef,
  current: CurrentSemester | null | undefined,
  noCredit = false
): CourseState | null {
  const position = semesterPosition(semester, current);
  if (!position) return null;
  return { status: statusFor(position, noCredit), noCredit };
}

/**
 * 과목을 다른 학기로 옮길 때의 상태. 아직 고르지 않은 계획이면 null (상태 그대로).
 * 정해진 계획이면 도착 학기의 위치로 정하고 noCredit 을 지운다.
 */
export function courseStateOnMove(
  destination: SemesterRef,
  current: CurrentSemester | null | undefined
): CourseState | null {
  const position = semesterPosition(destination, current);
  if (!position) return null;
  return { status: statusFor(position, false), noCredit: false };
}

export type CourseStatusChange =
  | { ok: true; state: CourseState }
  | { ok: false; reason: string };

export const STATUS_CHANGE_PAST_ONLY = '지난 학기 과목만 이수 여부를 바꿀 수 있어요.';
export const STATUS_CHANGE_COMPLETED_OR_FAILED = '지난 학기 과목은 이수 또는 미이수로만 바꿀 수 있어요.';

/**
 * 과목별 상태 변경.
 * - 아직 고르지 않은 계획: 네 값을 모두 받는다. noCredit 은 저장하지 않는다(있으면 지운다 — state.noCredit 은 늘 false).
 * - 정해진 계획: 지난 학기 과목의 'completed' · 'failed' 만 받는다('failed' → noCredit). 그 밖에는 거절(ok: false, 사용자용 사유).
 *   다만 이미 같은 상태로의 요청은 받는다(변화 없음) — 수강 중인 학기 과목의 성적 요청이 이렇게 온다('enrolled').
 */
export function courseStateOnStatusChange(
  semester: SemesterRef,
  current: CurrentSemester | null | undefined,
  course: CourseStatusFields,
  requested: CourseStatus
): CourseStatusChange {
  const position = semesterPosition(semester, current);
  if (!position) return { ok: true, state: { status: requested, noCredit: false } };
  if (position === 'past' && (requested === 'completed' || requested === 'failed')) {
    return { ok: true, state: { status: requested, noCredit: requested === 'failed' } };
  }
  if (requested === course.status) {
    return { ok: true, state: { status: course.status, noCredit: course.noCredit === true } };
  }
  return {
    ok: false,
    reason: position === 'past' ? STATUS_CHANGE_COMPLETED_OR_FAILED : STATUS_CHANGE_PAST_ONLY,
  };
}

export type CourseStatusRequest =
  | { ok: true; state: CourseState; grade: Exclude<GradeChange, { kind: 'reject' }> }
  | { ok: false; reason: string };

/**
 * 과목별 상태 · 성적 변경 요청 한 건의 결과 — 서버 서비스 · 회원 스토어 · 비회원 스토어가 이 판단을 같이 쓴다.
 * 1. 상태: courseStateOnStatusChange. 수강 중인 학기 과목은 같은 상태('enrolled')로의 요청만 받는다.
 * 2. 성적: gradeOnStatusChange 를 새 상태로 본다 (undefined = 그대로, null = 지움, 수강중이면 어느 성적이든 저장).
 * 3. 정해진 계획에서 새 상태가 수강중이고 성적을 쓰면(넣기 · 지우기) 미이수 표시를 그 결과에 맞춘다 —
 *    F · NP 면 true, 다른 성적이나 지움이면 없앤다. 성적을 건드리지 않는 요청은 표시를 그대로 둔다.
 *    정하지 않은 계획은 지금처럼 표시를 쓰지 않는다(state.noCredit 은 늘 false).
 * 어느 단계든 거절이면 ok: false 와 사용자용 사유 — 호출처는 아무것도 바꾸지 않는다.
 */
export function courseStatusRequest(
  semester: SemesterRef,
  current: CurrentSemester | null | undefined,
  course: CourseStatusFields,
  requestedStatus: CourseStatus,
  requestedGrade: unknown
): CourseStatusRequest {
  const change = courseStateOnStatusChange(semester, current, course, requestedStatus);
  if (!change.ok) return change;
  const grade = gradeOnStatusChange(change.state.status, requestedGrade);
  if (grade.kind === 'reject') return { ok: false, reason: grade.reason };
  const decided = parseCurrentSemester(current) !== null;
  if (decided && change.state.status === 'enrolled' && grade.kind !== 'keep') {
    const noCredit = grade.kind === 'set' && statusForGrade(grade.grade) === 'failed';
    return { ok: true, state: { status: 'enrolled', noCredit }, grade };
  }
  return { ok: true, state: change.state, grade };
}

// ============================================
// 추정 (아직 고르지 않은 사용자의 배너와 온보딩의 기본 선택)
// ============================================

export interface GuessCurrentSemesterInput {
  semesters: ReadonlyArray<{ year: number; term: Term; courses: ReadonlyArray<{ status: CourseStatus }> }>;
  /** 입학년도 (예: 2024). 없으면 1학년 1학기 */
  enrollmentYear?: number | null;
  /** 오늘 (테스트에서 주입). 기본값은 지금 */
  today?: Date;
}

function latestSemesterWith(
  semesters: GuessCurrentSemesterInput['semesters'],
  match: (status: CourseStatus) => boolean
): SemesterRef | null {
  let latest: SemesterRef | null = null;
  for (const semester of semesters) {
    if (!semester.courses.some((course) => match(course.status))) continue;
    if (!latest || compareSemesters(semester, latest) > 0) latest = { year: semester.year, term: semester.term };
  }
  return latest;
}

function semesterValue(semester: SemesterRef): CurrentSemester | null {
  return parseCurrentSemester({ kind: 'semester', year: semester.year, term: semester.term });
}

/**
 * 수강 중인 학기 추정.
 * 1. 수강중 과목이 있으면 그런 과목이 있는 가장 뒤 학기.
 * 2. 아니고 이수·미이수 과목이 있으면 그런 과목이 있는 가장 뒤 학기의 바로 다음 학기.
 *    그 학기가 4학년 2학기 이후면 계획에 있는 그 뒤 학기 중 첫 학기(5·6학년은 계획에 있는 학기만 고를 수 있다),
 *    뒤 학기가 없으면 모든 학기 마침.
 * 3. 둘 다 없으면 입학년도와 오늘로: 학년 = 올해 − 입학년도 + 1, 1–6월이면 1학기 · 7–12월이면 2학기.
 *    1학년 1학기 ~ 4학년 2학기로 자른다. 입학년도가 없으면 1학년 1학기.
 */
export function guessCurrentSemester({ semesters, enrollmentYear, today = new Date() }: GuessCurrentSemesterInput): CurrentSemester {
  const enrolled = latestSemesterWith(semesters, (status) => status === 'enrolled');
  const enrolledValue = enrolled && semesterValue(enrolled);
  if (enrolledValue) return enrolledValue;

  const finished = latestSemesterWith(semesters, (status) => status === 'completed' || status === 'failed');
  if (finished) {
    if (compareSemesters(finished, LAST_BASE_SEMESTER) < 0) {
      const next = semesterValue(nextSemester(finished));
      if (next) return next;
    }
    const later = semesters
      .filter((semester) => compareSemesters(semester, finished) > 0)
      .map((semester) => ({ year: semester.year, term: semester.term }))
      .sort(compareSemesters)[0];
    return (later && semesterValue(later)) || { kind: 'done' };
  }

  if (typeof enrollmentYear !== 'number' || !Number.isFinite(enrollmentYear)) {
    return { kind: 'semester', ...FIRST_SEMESTER };
  }
  const byDate: SemesterRef = {
    year: today.getFullYear() - enrollmentYear + 1,
    term: today.getMonth() < 6 ? 'spring' : 'fall',
  };
  if (compareSemesters(byDate, FIRST_SEMESTER) < 0) return { kind: 'semester', ...FIRST_SEMESTER };
  if (compareSemesters(byDate, LAST_BASE_SEMESTER) > 0) return { kind: 'semester', ...LAST_BASE_SEMESTER };
  return { kind: 'semester', ...byDate };
}

/**
 * 성적 규칙 — 과목 성적(A+ … F, P · NP)을 읽고 쓰고 평점을 계산하는 공용 순수 함수
 *
 * 성적은 과목의 status 와 따로 저장된다. 과목을 옮기거나 수강 중인 학기를 바꿔도 저장된 성적은 지우지 않고,
 * 상태와 맞지 않는 동안에는 읽는 쪽(effectiveGrade)이 가린다. 수강중 과목은 상태가 그대로인 채 성적을 넣을 수 있어
 * 어느 성적이든 읽는다. 평점은 저장하지 않고 계획에서 계산한다.
 *
 * 서버 서비스 · 회원 스토어 · 비회원 스토어 · 화면이 같은 함수를 부른다.
 * 순수 함수만 포함 (HTTP · Mongoose · React · Zustand 의존 없음). API 분리 시 백엔드와 프론트 양쪽에서 공유(복사)한다.
 */

import type { MajorAttributionContext } from '@/types';
import { isMajorCategory, resolveMajorTrack } from '@/lib/graduationDelta';

export const GRADES = ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'F', 'P', 'NP'] as const;
export type Grade = (typeof GRADES)[number];

/** 평점 만점 */
export const GPA_MAX = 4.5;

/** 반점(0.5점) 단위 점수 — 평점을 정수로 더하려고 쓴다. P · NP 는 점수가 없다 */
const HALF_POINTS: Readonly<Record<Grade, number | null>> = {
  'A+': 9,
  A0: 8,
  'B+': 7,
  B0: 6,
  'C+': 5,
  C0: 4,
  'D+': 3,
  D0: 2,
  F: 0,
  P: null,
  NP: null,
};

export const GRADE_INVALID = '성적 값이 올바르지 않아요.';
export const GRADE_STATUS_MISMATCH = '성적과 이수 여부가 맞지 않아요.';

// ============================================
// 값
// ============================================

/** 점수 (4.5 만점). P · NP 는 null */
export function gradePoint(grade: Grade): number | null {
  const half = HALF_POINTS[grade];
  return half === null ? null : half / 2;
}

/** 목록과 정확히 같은 문자열만 성적으로 읽는다 (공백 · 소문자 · 'A' 같은 값은 보정하지 않고 null) */
export function parseGrade(value: unknown): Grade | null {
  return typeof value === 'string' && (GRADES as readonly string[]).includes(value) ? (value as Grade) : null;
}

/** 저장값을 과목 객체로 옮길 때 — 올바른 성적이면 { grade }, 아니면 빈 객체 (값이 있을 때만 키를 둔다) */
export function gradeField(value: unknown): { grade?: Grade } {
  const grade = parseGrade(value);
  return grade ? { grade } : {};
}

/** 성적이 뜻하는 이수 여부: F · NP 는 미이수, 나머지는 이수 */
export function statusForGrade(grade: Grade): 'completed' | 'failed' {
  return grade === 'F' || grade === 'NP' ? 'failed' : 'completed';
}

// ============================================
// 읽기 · 쓰기 규칙
// ============================================

/**
 * 읽기 규칙 — 화면과 평점이 쓰는 성적. 저장된 값이 올바른 성적일 때
 * - 수강중: 그 성적 (A+ … F, P · NP 어느 것이든 — 상태는 수강중 그대로 성적만 넣는다)
 * - 이수 · 미이수: 성적이 뜻하는 이수 여부가 status 와 같을 때만 (이수 + 통과 성적, 미이수 + F · NP)
 * 예정 과목, 상태와 맞지 않는 성적, 낡은 문자열은 null.
 */
export function effectiveGrade(course: { status: string; grade?: unknown }): Grade | null {
  const grade = parseGrade(course.grade);
  if (!grade) return null;
  return course.status === 'enrolled' || statusForGrade(grade) === course.status ? grade : null;
}

/** 상태 변경 요청에 실린 성적의 처리 */
export type GradeChange =
  | { kind: 'keep' }
  | { kind: 'clear' }
  | { kind: 'set'; grade: Grade }
  | { kind: 'reject'; reason: string };

/**
 * 쓰기 규칙 — 상태 변경 요청에 실린 성적을 어떻게 저장할지. nextStatus = 상태 규칙이 정한 새 status.
 * - undefined: 저장된 성적을 그대로 둔다 (새 상태와 맞지 않아도 지우지 않는다 — 읽는 쪽이 가린다)
 * - null: 지운다
 * - 성적 값: 새 상태가 수강중이면 어느 성적이든 저장한다. 이수 · 미이수는 그 상태와 맞는 성적만 저장하고,
 *   예정이나 맞지 않는 성적은 거절(사용자용 사유)
 * - 그 밖의 값: 거절
 */
export function gradeOnStatusChange(nextStatus: string, requested: unknown): GradeChange {
  if (requested === undefined) return { kind: 'keep' };
  if (requested === null) return { kind: 'clear' };
  const grade = parseGrade(requested);
  if (!grade) return { kind: 'reject', reason: GRADE_INVALID };
  if (nextStatus !== 'enrolled' && statusForGrade(grade) !== nextStatus) {
    return { kind: 'reject', reason: GRADE_STATUS_MISMATCH };
  }
  return { kind: 'set', grade };
}

/**
 * 과목 객체에 성적을 입힌 새 객체 (입력은 바꾸지 않는다). 이미 그 성적이면 같은 객체를 돌려준다.
 * null 이면 grade 키를 없앤다 (grade: undefined 키를 남기지 않는다).
 * 반환 타입은 결과의 grade 를 말한다 — 지우면 grade 가 없고, 넣으면 넣은 성적이다.
 */
export function withGrade<C extends object>(course: C, grade: null): Omit<C, 'grade'>;
export function withGrade<C extends object, G extends Grade>(course: C, grade: G): Omit<C, 'grade'> & { grade: G };
export function withGrade<C extends object>(course: C, grade: Grade | null): Omit<C, 'grade'> & { grade?: Grade };
export function withGrade(course: object, grade: Grade | null): object {
  if (grade === null) {
    if (!('grade' in course)) return course;
    const next: { grade?: unknown } = { ...course };
    delete next.grade;
    return next;
  }
  return (course as { grade?: unknown }).grade === grade ? course : { ...course, grade };
}

/** 거절이 아닌 성적 처리를 과목 객체에 입힌다 (그대로 둠이면 같은 객체 — 입력 타입 그대로) */
export function applyGradeChange<C extends object>(
  course: C,
  change: Exclude<GradeChange, { kind: 'reject' }>
): C | (Omit<C, 'grade'> & { grade?: Grade }) {
  if (change.kind === 'keep') return course;
  return withGrade(course, change.kind === 'set' ? change.grade : null);
}

// ============================================
// 평점
// ============================================

export interface GpaResult {
  /** 소수 둘째 자리로 반올림한 평점. 센 과목이 없으면 null */
  gpa: number | null;
  /** 센 과목의 학점 합 */
  credits: number;
}

export interface GpaCourse {
  credits: number;
  status: string;
  grade?: unknown;
}

/** 학점을 정수로 바꾸는 배율 — 소수 학점(예: 1.4)을 소수 셋째 자리까지 정수로 셈한다 */
const CREDIT_SCALE = 1000;

/** 평점에 셀 수 있는 학점인가 — 유한한 양의 number 만 (문자열 · 불리언 · 무한대 · NaN · 0 이하는 아니다) */
function isCountableCredits(credits: unknown): credits is number {
  return typeof credits === 'number' && Number.isFinite(credits) && credits > 0;
}

/**
 * 학점 가중 평점. effectiveGrade 가 A+–F 인 과목만 센다(수강중 과목에 넣은 성적도) — F 는 0점으로 넣고 그 학점을 분모에 넣는다.
 * P · NP, 성적 없는 과목, 상태와 맞지 않는 성적, 학점이 유한한 양의 숫자가 아닌 과목은 뺀다.
 * 점수는 반점 정수(A+ = 9 … F = 0), 학점은 1000배 한 정수로 더하고 한 번만 나눠 소수 셋째 자리에서 반올림한다(5 는 올림) —
 * 소수 누적 오차가 반올림 경계를 흔들지 않는다. 돌려주는 credits 는 원래 단위다.
 */
export function computeGpa(courses: ReadonlyArray<GpaCourse>): GpaResult {
  let halfPointCredits = 0;
  let scaledCredits = 0;
  for (const course of courses) {
    const grade = effectiveGrade(course);
    const half = grade ? HALF_POINTS[grade] : null;
    if (half === null || !isCountableCredits(course.credits)) continue;
    const scaled = Math.round(course.credits * CREDIT_SCALE);
    halfPointCredits += half * scaled;
    scaledCredits += scaled;
  }
  if (scaledCredits === 0) return { gpa: null, credits: 0 };
  // 평점 × 100 = 반점 합 × 50 / 학점. 반올림(5 는 올림) = ⌊(반점 합 × 100 + 학점) / (2 × 학점)⌋ — 모두 정수
  const hundredths = Math.floor((halfPointCredits * 100 + scaledCredits) / (2 * scaledCredits));
  return { gpa: hundredths / 100, credits: scaledCredits / CREDIT_SCALE };
}

/** 평점 표시 — 늘 소수 둘째 자리 ('3.90', '4.50', '0.00') */
export function formatGpa(gpa: number): string {
  return gpa.toFixed(2);
}

/** 평점의 이름 — 학기 머리 · 평점 타일이 같이 쓴다 */
export const GPA_LABEL = '평점';

/**
 * 학기 머리의 평점 글자 — 성적(A+–F)을 넣은 과목이 없으면 null.
 * 학기 머리 세 곳(로드맵 · 목록 · 모바일)이 같이 쓴다: text = '평점 3.92', 좁은 칸은 value('3.92')만 보인다.
 */
export function semesterGpaText(
  courses: ReadonlyArray<GpaCourse>
): { label: typeof GPA_LABEL; value: string; text: string } | null {
  const { gpa } = computeGpa(courses);
  if (gpa === null) return null;
  const value = formatGpa(gpa);
  return { label: GPA_LABEL, value, text: `${GPA_LABEL} ${value}` };
}

export interface PlanGpaCourse extends GpaCourse {
  id?: string;
  departmentId?: string;
  department?: string;
  category?: string;
}

/**
 * 계획 전체 평점과 전공 평점.
 * - total: 계획의 모든 과목
 * - primaryMajor: 이수구분이 전공(전공핵심 · 전공필수 · 전공선택)이고 주전공으로 셈하는 과목 — '전공' 타일과 같은 집합.
 *   복수전공 · 부전공 과목은 total 에만 들어간다.
 * 기이수 기준 학기는 보지 않는다 — 성적이 있으면 넣는다.
 */
export function computePlanGpa(
  semesters: ReadonlyArray<{ courses: ReadonlyArray<PlanGpaCourse> }>,
  context?: MajorAttributionContext
): { total: GpaResult; primaryMajor: GpaResult } {
  const courses = semesters.flatMap((semester) => semester.courses);
  const primaryMajor = courses.filter(
    (course) => isMajorCategory(course.category) && resolveMajorTrack(course, context) === 'primaryMajor'
  );
  return { total: computeGpa(courses), primaryMajor: computeGpa(primaryMajor) };
}

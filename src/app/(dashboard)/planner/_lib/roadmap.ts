import type { CurrentSemester, Term } from '@/types';
import type { Grade } from '@/lib/grades';

// 수강 계획 로드맵(Main · Mobile v2)에서 학년·학기 칸을 계산하는 순수 함수들.

export type CourseStatus = 'planned' | 'enrolled' | 'completed' | 'failed';

export interface RoadmapCourse {
  id: string;
  code: string;
  name: string;
  credits: number;
  category?: 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching';
  departmentId?: string;
  status: CourseStatus;
  /** 저장된 성적 (값이 있을 때만). 화면과 평점은 effectiveGrade 로 읽는다 */
  grade?: Grade;
}

export interface RoadmapSemester {
  year: number;
  term: Term;
  courses: RoadmapCourse[];
}

export interface SemesterSlot {
  year: number;
  term: Term;
}

export const TERMS: Term[] = ['spring', 'fall'];

/** 학기 추가로 넣을 수 있는 마지막 학년 */
export const MAX_YEAR = 6;
/**
 * 처음부터 있는 학년 수 (1–4학년). 이 학년들의 1·2학기는 '기본 학기'로, 계획 데이터에 없어도 빈 학기로 보이고
 * 삭제할 수 없다. 학기는 과목이 처음 들어갈 때 저장된다(화면 규칙 — 화면을 여는 것만으로는 저장을 바꾸지 않는다).
 */
export const BASE_YEARS = 4;

export function termLabel(term: string) {
  return term === 'spring' ? '1학기' : '2학기';
}

export function semesterTitle(year: number, term: string) {
  return `${year}학년 ${termLabel(term)}`;
}

function slotIndex({ year, term }: SemesterSlot) {
  return year * 2 + (term === 'spring' ? 0 : 1);
}

export function sameSlot(a: SemesterSlot | null | undefined, b: SemesterSlot | null | undefined) {
  return !!a && !!b && a.year === b.year && a.term === b.term;
}

export function sumCredits(courses: Array<{ credits: number }>) {
  return courses.reduce((total, c) => total + c.credits, 0);
}

/** 1–4학년의 1·2학기 (기본 학기) */
export function isBaseSlot({ year }: SemesterSlot) {
  return year >= 1 && year <= BASE_YEARS;
}

/**
 * 화면에 그릴 학기 목록: 계획에 있는 학기 + 계획에 없는 기본 학기(빈 학기), 학기 순서대로.
 * 계획에 있는 학기는 그 객체를 그대로 쓴다(과목·상태가 그대로 보이게). 저장된 계획은 바꾸지 않는다.
 */
export function withBaseSemesters(semesters: readonly RoadmapSemester[]): RoadmapSemester[] {
  const filled = [...semesters];
  for (let year = 1; year <= BASE_YEARS; year++) {
    for (const term of TERMS) {
      if (!semesters.some((s) => s.year === year && s.term === term)) filled.push({ year, term, courses: [] });
    }
  }
  return filled.sort((a, b) => slotIndex(a) - slotIndex(b));
}

/**
 * 학기 추가로 넣을 수 있는 학기: 4학년 뒤(5·6학년)의 1·2학기 중 계획에 아직 없는 것, 학기 순서대로.
 * 순서 제한은 없다(6학년 1학기를 5학년보다 먼저 넣어도 된다).
 */
export function getAddableSlots(semesters: readonly SemesterSlot[]): SemesterSlot[] {
  const slots: SemesterSlot[] = [];
  for (let year = BASE_YEARS + 1; year <= MAX_YEAR; year++) {
    for (const term of TERMS) {
      if (!semesters.some((s) => s.year === year && s.term === term)) slots.push({ year, term });
    }
  }
  return slots;
}

/** 로드맵 열 · 학년 필터 · 모바일 학년 세그먼트에 보일 학년: 1–4학년은 늘, 5·6학년은 그 학년의 학기가 계획에 있을 때만 */
export function getDisplayYears(semesters: readonly SemesterSlot[]) {
  const extra = semesters.map((s) => s.year).filter((year) => year > BASE_YEARS && year <= MAX_YEAR);
  return Array.from(new Set([...Array.from({ length: BASE_YEARS }, (_, i) => i + 1), ...extra])).sort((a, b) => a - b);
}

/**
 * 학기 상태 한 단어 (디자인 stateOf): 이수 · 수강중 · 미이수 있음 · 예정, 과목이 없으면 null.
 * 수강 중인 학기를 정하지 않은 계획에서만 쓴다 (정한 계획은 학기 머리의 이수 / 수강중 / 예정 표시가 대신한다).
 */
export function getSemesterState(courses: Array<{ status: CourseStatus }>) {
  if (courses.length === 0) return null;
  if (courses.every((c) => c.status === 'completed')) return '이수';
  if (courses.some((c) => c.status === 'enrolled')) return '수강중';
  if (courses.some((c) => c.status === 'failed')) return '미이수 있음';
  return '예정';
}

/** 학년에 과목이 하나라도 있는가 — 없으면 학년 머리를 흐리게("아직 계획 없음") 그린다 */
export function yearHasCourses(semesters: readonly RoadmapSemester[]) {
  return semesters.some((s) => s.courses.length > 0);
}

/** 미이수가 아닌 과목의 학점 합 — 미이수 과목의 학점은 학기 · 학년 학점에 넣지 않는다 */
export function sumEarnableCredits(courses: Array<{ credits: number; status: CourseStatus }>) {
  return sumCredits(courses.filter((c) => c.status !== 'failed'));
}

/**
 * 학년 머리줄 메타: "24학점 · 수강중 15 · 예정 9" / "21학점 · 모두 이수" / "19학점 · 수강중 10 · 미이수 1과목" /
 * 과목이 하나도 없으면 "아직 계획 없음". 학점에는 미이수 과목을 넣지 않는다.
 */
export function getYearMeta(semesters: RoadmapSemester[]) {
  const courses = semesters.flatMap((s) => s.courses);
  if (courses.length === 0) return '아직 계획 없음';
  const sum = (status: CourseStatus) => sumCredits(courses.filter((c) => c.status === status));
  const parts = [`${sumEarnableCredits(courses)}학점`];
  if (courses.every((c) => c.status === 'completed')) {
    parts.push('모두 이수');
  } else {
    const enrolled = sum('enrolled');
    const planned = sum('planned');
    const failed = courses.filter((c) => c.status === 'failed').length;
    if (enrolled) parts.push(`수강중 ${enrolled}`);
    if (planned) parts.push(`예정 ${planned}`);
    if (failed) parts.push(`미이수 ${failed}과목`);
  }
  return parts.join(' · ');
}

/**
 * 모바일에서 처음 보여줄 학기: 수강 중인 학기(화면에 있는 학기 — 기본 학기이거나 계획에 있을 때) →
 * 수강중 과목이 있는 마지막 학기 → 예정 과목이 있는 첫 학기 → 과목이 있는 마지막 학기 → 1학년 1학기.
 * (빈 학기는 수강 중인 학기가 아니면 고르지 않는다 — 빈 계획이면 1학년 1학기)
 */
export function pickDefaultSlot(semesters: readonly RoadmapSemester[], current?: CurrentSemester | null): SemesterSlot {
  if (current?.kind === 'semester' && (isBaseSlot(current) || semesters.some((s) => sameSlot(s, current)))) {
    return pick(current);
  }
  const sorted = [...semesters].sort((a, b) => slotIndex(a) - slotIndex(b));
  const enrolled = sorted.filter((s) => s.courses.some((c) => c.status === 'enrolled'));
  if (enrolled.length > 0) return pick(enrolled[enrolled.length - 1]);
  const planned = sorted.find((s) => s.courses.some((c) => c.status === 'planned'));
  if (planned) return pick(planned);
  const withCourses = sorted.filter((s) => s.courses.length > 0);
  if (withCourses.length > 0) return pick(withCourses[withCourses.length - 1]);
  return { year: 1, term: 'spring' };
}

function pick({ year, term }: SemesterSlot): SemesterSlot {
  return { year, term };
}

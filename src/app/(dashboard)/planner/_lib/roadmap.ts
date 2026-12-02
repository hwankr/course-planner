import type { Term } from '@/types';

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

/** 학기 추가 대화상자가 고를 수 있는 마지막 학년 */
export const MAX_YEAR = 6;
/** 로드맵·학년 탭이 늘 보여주는 학년 수 (디자인: 1–4학년) */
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

/**
 * 계획에 있는 마지막 학기 바로 다음 칸 (디자인 nextOf). 학기가 없으면 1학년 1학기,
 * 마지막이 6학년 2학기이면 null.
 */
export function getNextSlot(semesters: SemesterSlot[]): SemesterSlot | null {
  if (semesters.length === 0) return { year: 1, term: 'spring' };
  const last = semesters.reduce((a, b) => (slotIndex(b) > slotIndex(a) ? b : a));
  const next: SemesterSlot = last.term === 'spring' ? { year: last.year, term: 'fall' } : { year: last.year + 1, term: 'spring' };
  return next.year <= MAX_YEAR ? next : null;
}

/** 로드맵·학년 탭에 보일 학년: 1–4학년 + 계획에 있거나 다음에 추가할 5·6학년 */
export function getDisplayYears(semesters: SemesterSlot[]) {
  const next = getNextSlot(semesters);
  const maxYear = Math.min(
    MAX_YEAR,
    Math.max(BASE_YEARS, ...semesters.map((s) => s.year), next?.year ?? 0)
  );
  return Array.from({ length: maxYear }, (_, i) => i + 1);
}

/**
 * 비어 있는 칸의 종류.
 * - add: 다음 칸이거나 계획 중간의 빈 칸 → '추가' 버튼 (학기 추가 대화상자를 그 학기로 연다)
 * - later: 다음 칸보다 뒤 → 자리 표시만 (디자인 isLater)
 */
export function getEmptySlotKind(slot: SemesterSlot, semesters: SemesterSlot[]): 'add' | 'later' {
  const next = getNextSlot(semesters);
  if (!next) return 'add';
  return slotIndex(slot) <= slotIndex(next) ? 'add' : 'later';
}

/** 학기 상태 한 단어 (디자인 stateOf): 이수 · 수강중 · 재수강 있음 · 예정, 과목이 없으면 null */
export function getSemesterState(courses: Array<{ status: CourseStatus }>) {
  if (courses.length === 0) return null;
  if (courses.every((c) => c.status === 'completed')) return '이수';
  if (courses.some((c) => c.status === 'enrolled')) return '수강중';
  if (courses.some((c) => c.status === 'failed')) return '재수강 있음';
  return '예정';
}

/** 학년 머리줄 메타: "24학점 · 수강중 15 · 예정 9" / "21학점 · 모두 이수" / 학기가 없으면 "아직 계획 없음" */
export function getYearMeta(semesters: RoadmapSemester[]) {
  if (semesters.length === 0) return '아직 계획 없음';
  const courses = semesters.flatMap((s) => s.courses);
  const sum = (status: CourseStatus) => sumCredits(courses.filter((c) => c.status === status));
  const parts = [`${sumCredits(courses)}학점`];
  if (courses.length > 0 && courses.every((c) => c.status === 'completed')) {
    parts.push('모두 이수');
  } else {
    const enrolled = sum('enrolled');
    const planned = sum('planned');
    const failed = courses.filter((c) => c.status === 'failed').length;
    if (enrolled) parts.push(`수강중 ${enrolled}`);
    if (planned) parts.push(`예정 ${planned}`);
    if (failed) parts.push(`재수강 ${failed}과목`);
  }
  return parts.join(' · ');
}

/**
 * 모바일에서 처음 보여줄 학기: 수강중 과목이 있는 마지막 학기 → 예정 과목이 있는 첫 학기 →
 * 계획의 마지막 학기 → 1학년 1학기.
 */
export function pickDefaultSlot(semesters: RoadmapSemester[]): SemesterSlot {
  const sorted = [...semesters].sort((a, b) => slotIndex(a) - slotIndex(b));
  const enrolled = sorted.filter((s) => s.courses.some((c) => c.status === 'enrolled'));
  if (enrolled.length > 0) return pick(enrolled[enrolled.length - 1]);
  const planned = sorted.find((s) => s.courses.some((c) => c.status === 'planned'));
  if (planned) return pick(planned);
  if (sorted.length > 0) return pick(sorted[sorted.length - 1]);
  return { year: 1, term: 'spring' };
}

function pick({ year, term }: SemesterSlot): SemesterSlot {
  return { year, term };
}

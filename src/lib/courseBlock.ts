import type { RequirementCategory } from '@/types';
import { GRADUATION_CATEGORY_LABELS } from '@/lib/graduationDelta';

// 기본 블록: 이름 없이 이수구분 + 학점만 있는 과목. 저장은 커스텀 과목과 같고(만든 사람만 본다, 학과 없음) 코드로 구분한다.

/** 기본 블록으로 넣을 수 있는 이수구분 (화면에 보이는 순서) */
export const COURSE_BLOCK_CATEGORIES: readonly RequirementCategory[] = [
  'major_required',
  'major_compulsory',
  'major_elective',
  'general_required',
  'general_elective',
  'free_elective',
  'teaching',
];

/** 기본 블록의 학점 */
export const COURSE_BLOCK_CREDITS = [1, 2, 3] as const;

const CODE_PREFIX = 'PLH-';

/** 블록 코드: PLH-<이수구분 낱말 머리글자>-<시각 36진수> (예: PLH-GE-…). 이미 저장된 블록과 같은 형식이다 */
export function courseBlockCode(category: RequirementCategory, now: number = Date.now()): string {
  const initials = category.split('_').map((word) => word[0]).join('');
  return `${CODE_PREFIX}${initials}-${now.toString(36)}`.toUpperCase();
}

/** 블록 이름: "전공선택 3학점" */
export function courseBlockName(category: RequirementCategory, credits: number): string {
  return `${GRADUATION_CATEGORY_LABELS[category]} ${credits}학점`;
}

/** 이 과목 코드가 기본 블록인가 */
export function isCourseBlockCode(code: string | null | undefined): boolean {
  return !!code && code.toUpperCase().startsWith(CODE_PREFIX);
}

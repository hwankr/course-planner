import * as React from 'react';
import type { RequirementCategory } from '@/types';
import { cn } from '@/lib/utils';

// v2 "색은 이수구분": 이수구분 색은 2글자 코드 블록 · 로드맵 블록 · 필터 점에만 쓴다.
// 클래스 문자열은 Tailwind가 소스에서 찾을 수 있도록 전부 리터럴로 적는다.

export const CATEGORY_NAMES: Record<RequirementCategory, string> = {
  major_required: '전공핵심',
  major_compulsory: '전공필수',
  major_elective: '전공선택',
  general_required: '교양필수',
  general_elective: '교양선택',
  teaching: '교직',
  free_elective: '자유선택',
};

/** 이수구분 2글자 코드 (코드 블록 · 과목 행) */
export const CATEGORY_CODES: Record<RequirementCategory, string> = {
  major_required: '전핵',
  major_compulsory: '전필',
  major_elective: '전선',
  general_required: '교필',
  general_elective: '교선',
  teaching: '교직',
  free_elective: '자선',
};

/** 표시 순서 (Foundations · 통계 필터) */
export const CATEGORY_ORDER: RequirementCategory[] = [
  'major_required',
  'major_compulsory',
  'major_elective',
  'general_required',
  'general_elective',
  'teaching',
  'free_elective',
];

/** 진한 색 면 — 필터 점 · 로드맵 블록(이수·수강중) */
export const CATEGORY_DOT_CLASS: Record<RequirementCategory, string> = {
  major_required: 'bg-cat-major-required',
  major_compulsory: 'bg-cat-major-compulsory',
  major_elective: 'bg-cat-major-elective',
  general_required: 'bg-cat-general-required',
  general_elective: 'bg-cat-general-elective',
  teaching: 'bg-cat-teaching',
  free_elective: 'bg-cat-free-elective',
};

/** 진한 색 = CATEGORY_DOT_CLASS 와 같은 값 (v2 이름) */
export const CATEGORY_SOLID_BG_CLASS = CATEGORY_DOT_CLASS;

/** 진한 색 테두리 — 예정 로드맵 블록 */
export const CATEGORY_SOLID_BORDER_CLASS: Record<RequirementCategory, string> = {
  major_required: 'border-cat-major-required',
  major_compulsory: 'border-cat-major-compulsory',
  major_elective: 'border-cat-major-elective',
  general_required: 'border-cat-general-required',
  general_elective: 'border-cat-general-elective',
  teaching: 'border-cat-teaching',
  free_elective: 'border-cat-free-elective',
};

/** 옅은 면 — 코드 블록 · 예정 로드맵 블록 */
export const CATEGORY_TINT_BG_CLASS: Record<RequirementCategory, string> = {
  major_required: 'bg-cat-major-required-tint',
  major_compulsory: 'bg-cat-major-compulsory-tint',
  major_elective: 'bg-cat-major-elective-tint',
  general_required: 'bg-cat-general-required-tint',
  general_elective: 'bg-cat-general-elective-tint',
  teaching: 'bg-cat-teaching-tint',
  free_elective: 'bg-cat-free-elective-tint',
};

/** 글자색 — 코드 블록 글자 · 과목 행의 2글자 코드 (옅은 면/흰 바탕 위 4.5:1 이상) */
export const CATEGORY_INK_TEXT_CLASS: Record<RequirementCategory, string> = {
  major_required: 'text-cat-major-required-ink',
  major_compulsory: 'text-cat-major-compulsory-ink',
  major_elective: 'text-cat-major-elective-ink',
  general_required: 'text-cat-general-required-ink',
  general_elective: 'text-cat-general-elective-ink',
  teaching: 'text-cat-teaching-ink',
  free_elective: 'text-cat-free-elective-ink',
};

/** 재수강 로드맵 블록 — 진한 색과 옅은 면의 135° 사선 */
const CATEGORY_STRIPE_CLASS: Record<RequirementCategory, string> = {
  major_required:
    'bg-[repeating-linear-gradient(135deg,var(--color-cat-major-required)_0_3px,var(--color-cat-major-required-tint)_3px_6px)]',
  major_compulsory:
    'bg-[repeating-linear-gradient(135deg,var(--color-cat-major-compulsory)_0_3px,var(--color-cat-major-compulsory-tint)_3px_6px)]',
  major_elective:
    'bg-[repeating-linear-gradient(135deg,var(--color-cat-major-elective)_0_3px,var(--color-cat-major-elective-tint)_3px_6px)]',
  general_required:
    'bg-[repeating-linear-gradient(135deg,var(--color-cat-general-required)_0_3px,var(--color-cat-general-required-tint)_3px_6px)]',
  general_elective:
    'bg-[repeating-linear-gradient(135deg,var(--color-cat-general-elective)_0_3px,var(--color-cat-general-elective-tint)_3px_6px)]',
  teaching:
    'bg-[repeating-linear-gradient(135deg,var(--color-cat-teaching)_0_3px,var(--color-cat-teaching-tint)_3px_6px)]',
  free_elective:
    'bg-[repeating-linear-gradient(135deg,var(--color-cat-free-elective)_0_3px,var(--color-cat-free-elective-tint)_3px_6px)]',
};

const NAME_TO_CATEGORY = Object.fromEntries(
  Object.entries(CATEGORY_NAMES).map(([key, name]) => [name, key])
) as Record<string, RequirementCategory>;

/** 카테고리 키('major_required') 또는 한글 이름('전공핵심')을 키로 정규화. 모르면 자유선택. */
export function resolveCategory(category?: RequirementCategory | string | null): RequirementCategory {
  if (!category) return 'free_elective';
  if (category in CATEGORY_DOT_CLASS) return category as RequirementCategory;
  return NAME_TO_CATEGORY[category] ?? 'free_elective';
}

export interface CategoryDotProps {
  category?: RequirementCategory | string | null;
  className?: string;
  /** sm 8px(둥글기 2, 과목 블록) · md 10px(둥글기 3, 필터 칩) */
  size?: 'sm' | 'md';
}

/** 이수구분 색 점 (장식용, aria-hidden). 의미는 옆 글자로 전달한다. */
export function CategoryDot({ category, className, size = 'sm' }: CategoryDotProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block shrink-0',
        size === 'sm' ? 'h-2 w-2 rounded-[2px]' : 'h-2.5 w-2.5 rounded-[3px]',
        CATEGORY_DOT_CLASS[resolveCategory(category)],
        className
      )}
    />
  );
}

export interface CategoryLabelProps extends Omit<CategoryDotProps, 'size'> {
  /** 카테고리 이름 뒤에 붙는 내용 — 예: "CSE2008" → "전공핵심 · CSE2008" */
  suffix?: React.ReactNode;
  /** 이름 대신 표시할 내용 */
  children?: React.ReactNode;
  /** 앞의 색 점을 숨긴다 (옆에 코드 블록이 있을 때 — Components "과목 행") */
  hideDot?: boolean;
}

/** 점 + 카테고리 이름 (Caption 12/16 Ink2) — 예: "전공핵심 · CSE2008" */
export function CategoryLabel({ category, suffix, children, className, hideDot }: CategoryLabelProps) {
  const key = resolveCategory(category);
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-[5px] text-[12px] leading-4 text-ink-2', className)}>
      {!hideDot && <CategoryDot category={key} />}
      <span className="truncate">
        {children ?? CATEGORY_NAMES[key]}
        {suffix != null && <> · {suffix}</>}
      </span>
    </span>
  );
}

export interface CategoryCodeProps {
  category?: RequirementCategory | string | null;
  /** sm 32px(둥글기 8) · md 36px(둥글기 9, 과목 행 기본) */
  size?: 'sm' | 'md';
  /**
   * true면 블록 전체를 보조기기에서 숨긴다 (옆 글자가 이미 이수구분 이름을 말할 때).
   * false(기본)면 보조기기에는 2글자 대신 전체 이름을 읽힌다.
   */
  decorative?: boolean;
  className?: string;
}

/** 이수구분 2글자 코드 블록 — 옅은 면 + 진한 글자, 둥글기 9 (Components "과목 행") */
export function CategoryCode({ category, size = 'md', decorative = false, className }: CategoryCodeProps) {
  const key = resolveCategory(category);
  const name = CATEGORY_NAMES[key];
  return (
    <span
      title={name}
      aria-hidden={decorative || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center text-[12px] font-bold tracking-[-0.02em]',
        size === 'md' ? 'h-9 w-9 rounded-[9px]' : 'h-8 w-8 rounded-[8px]',
        CATEGORY_TINT_BG_CLASS[key],
        CATEGORY_INK_TEXT_CLASS[key],
        className
      )}
    >
      <span aria-hidden="true">{CATEGORY_CODES[key]}</span>
      {!decorative && <span className="sr-only">{name}</span>}
    </span>
  );
}

export type CategoryBlockState = 'completed' | 'enrolled' | 'planned' | 'failed';

export interface CategoryBlockProps {
  category?: RequirementCategory | string | null;
  /** 이수·수강중 = 진한 색 채움, 예정 = 옅은 면 + 1.5px 진한 테두리, 재수강 = 사선 */
  state: CategoryBlockState;
  className?: string;
}

/**
 * 로드맵 색 블록 (Foundations "로드맵 블록"). 크기는 호출처가 정한다(범례는 26×14).
 * 장식용(aria-hidden) — 과목 이름·상태는 옆 글자나 상위 요소의 aria-label로 전달한다.
 */
export function CategoryBlock({ category, state, className }: CategoryBlockProps) {
  const key = resolveCategory(category);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block shrink-0 rounded-[3px]',
        (state === 'completed' || state === 'enrolled') && CATEGORY_DOT_CLASS[key],
        state === 'planned' && ['border-[1.5px]', CATEGORY_TINT_BG_CLASS[key], CATEGORY_SOLID_BORDER_CLASS[key]],
        state === 'failed' && CATEGORY_STRIPE_CLASS[key],
        className
      )}
    />
  );
}

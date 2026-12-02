'use client';

import { cn } from '@/lib/utils';
import type { AcademicEventCategory } from '@/types';

export const categoryLabels: Record<AcademicEventCategory, string> = {
  academic: '학사',
  registration: '수강신청',
  exam: '시험',
  holiday: '공휴일',
  other: '기타',
};

const CATEGORY_KEYS = Object.keys(categoryLabels) as AcademicEventCategory[];

/**
 * 일정 분류 색 (Calendar.dc.html KIND): 옅은 면 + 진한 글자(배지 · 달력 칸의 일정), 진한 색(모바일 6px 점).
 * 학사 = Accent, 수강신청 = 전공선택 색, 시험 = 전공필수 색, 공휴일 = Negative, 기타 = 자유선택 색.
 * 글자는 모두 옅은 면 위 4.5:1 이상.
 */
export const CATEGORY_LOOK: Record<AcademicEventCategory, { tint: string; ink: string; solid: string }> = {
  academic: { tint: 'bg-accent-tint', ink: 'text-accent', solid: 'bg-accent' },
  registration: {
    tint: 'bg-cat-major-elective-tint',
    ink: 'text-cat-major-elective-ink',
    solid: 'bg-cat-major-elective',
  },
  exam: {
    tint: 'bg-cat-major-compulsory-tint',
    ink: 'text-cat-major-compulsory-ink',
    solid: 'bg-cat-major-compulsory',
  },
  holiday: { tint: 'bg-negative-tint', ink: 'text-negative-strong', solid: 'bg-negative' },
  other: {
    tint: 'bg-cat-free-elective-tint',
    ink: 'text-cat-free-elective-ink',
    solid: 'bg-cat-free-elective',
  },
};

/**
 * 일정 목록의 분류 배지: 22 높이 · 둥글기 6 · 12/700 (선택한 날 목록, 모바일 이번 달 목록).
 * compactDesktop: 데스크톱 '이번 달 일정'의 20 높이 · 둥글기 5.
 */
export function CategoryTag({
  category,
  compactDesktop = false,
  className,
}: {
  category: AcademicEventCategory;
  compactDesktop?: boolean;
  className?: string;
}) {
  const look = CATEGORY_LOOK[category];
  return (
    <span
      className={cn(
        'inline-flex h-[22px] shrink-0 items-center rounded-[6px] px-2 text-[12px] font-bold whitespace-nowrap',
        compactDesktop && 'md:h-5 md:rounded-[5px] md:px-[7px]',
        look.tint,
        look.ink,
        className
      )}
    >
      {categoryLabels[category]}
    </span>
  );
}

/**
 * 분류 필터 겸 범례 (Calendar.dc.html 머리의 분류 배지 26 · 둥글기 7 · 12/700).
 * - 보이는 분류는 옅은 면으로 칠한다: '전체'일 때는 모든 분류, 하나를 고르면 그 분류만. 나머지는 흰 면 + Line strong 테두리 + Ink 2.
 * - 고른 버튼(aria-pressed)은 글자색 1.5px 안쪽 테두리. '전체'를 고르면 Fill 면 + Ink 테두리.
 * - 고른 분류를 다시 누르면 전체로 돌아간다(호출처 onSelect).
 * 조작 영역: 데스크톱은 배지 그대로(26), 모바일은 버튼이 44×44 이상 상자이고 배지는 그 안 가운데 — 이웃과 겹치지 않는다.
 * 테두리는 안쪽 그림자로 그려 선택이 바뀌어도 폭이 변하지 않는다.
 */
export function CategoryFilter({
  selected,
  onSelect,
  scroll = false,
  className,
}: {
  selected: AcademicEventCategory | 'all';
  onSelect: (value: AcademicEventCategory | 'all') => void;
  /** 모바일(<768)은 한 줄로 두고 넘치면 가로로 스크롤(스크롤 막대 숨김), 데스크톱은 줄바꿈 — 한 요소로 두 배치를 맡는다 */
  scroll?: boolean;
  className?: string;
}) {
  const chip = (
    value: AcademicEventCategory | 'all',
    label: string,
    face: string,
    active: boolean
  ) => (
    <button
      key={value}
      type="button"
      onClick={() => onSelect(value)}
      aria-pressed={active}
      className="group/chip inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-none md:h-[26px] md:min-w-0"
    >
      <span
        className={cn(
          'inline-flex h-[26px] items-center rounded-[7px] px-2.5 text-[12px] font-bold whitespace-nowrap group-hover/chip:brightness-[.95]',
          'group-focus-visible/chip:outline-2 group-focus-visible/chip:outline-offset-2 group-focus-visible/chip:outline-accent',
          face,
          active && 'shadow-[inset_0_0_0_1.5px_currentColor]'
        )}
      >
        {label}
      </span>
    </button>
  );

  const plain = 'bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line-strong)]';

  return (
    <div
      role="group"
      aria-label="분류 필터"
      // 줄 끝에서 잘린 칩에 포커스가 가면 useLayoutTwinFocus 가 이 줄만 옆으로 밀어 링(4px = scroll-padding)까지 보인다
      data-scroll-row={scroll || undefined}
      className={cn(
        'flex items-center',
        scroll
          ? 'max-md:-mx-1 max-md:scroll-px-1 max-md:gap-1 max-md:overflow-x-auto max-md:px-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden md:flex-wrap md:gap-1.5'
          : 'flex-wrap gap-1.5',
        className
      )}
    >
      {chip('all', '전체', selected === 'all' ? 'bg-fill text-ink' : plain, selected === 'all')}
      {CATEGORY_KEYS.map((cat) => {
        const shown = selected === 'all' || selected === cat;
        return chip(
          cat,
          categoryLabels[cat],
          shown ? cn(CATEGORY_LOOK[cat].tint, CATEGORY_LOOK[cat].ink) : plain,
          selected === cat
        );
      })}
    </div>
  );
}

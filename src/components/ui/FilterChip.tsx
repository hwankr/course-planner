import * as React from 'react';
import { forwardRef } from 'react';
import type { RequirementCategory } from '@/types';
import { cn } from '@/lib/utils';
import { CategoryDot } from './CategoryDot';

// v2 토글 필터 버튼 (aria-pressed). 흰 바탕, 선택은 Ink 테두리 + Ink 글자, 비선택은 Line strong 테두리 + Ink2 글자.
// - square (Main '학년 필터'): 1px 테두리, 둥글기 8, 34 높이, 14px, 선택 700 / 비선택 500
// - pill (Statistics '이수구분 필터'): 1.5px 테두리, 둥글기 999, 34 높이 13px (모바일 44 · 14px), 600, 앞에 이수구분 점(10px)
//   여백: md(Statistics.dc.html) 왼쪽 14 · 점 있으면 10 / 오른쪽 12, lg(MobileStatistics.dc.html) 왼쪽 14 · 점 10 / 오른쪽 14
// md는 데스크톱 화면의 크기라 모바일(<768)에서는 lg(모바일 디자인 44px)와 같게 그린다 — 조작 영역 44 보장, 옆 칩과 겹침 없음.

const SHAPE = {
  square: 'rounded-[8px] border px-3.5 text-[14px]',
  pill: 'rounded-full border-[1.5px] font-semibold',
} as const;

const SIZE = {
  md: 'h-[34px] max-md:h-11',
  lg: 'h-11',
} as const;

/** pill 글자 크기와 좌우 여백 (크기 × 점 유무) */
const PILL = {
  md: { text: 'text-[13px] max-md:text-[14px]', plain: 'pl-3.5 pr-3 max-md:pr-3.5', dot: 'pl-2.5 pr-3 max-md:pr-3.5' },
  lg: { text: 'text-[14px]', plain: 'px-3.5', dot: 'pl-2.5 pr-3.5' },
} as const;

export interface FilterChipProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> {
  /** 선택 여부 → aria-pressed */
  active: boolean;
  shape?: keyof typeof SHAPE;
  /** md 34px · lg 44px(모바일 터치 대상) */
  size?: keyof typeof SIZE;
  /** 앞에 붙는 이수구분 색 점 (pill에서 사용) */
  category?: RequirementCategory | string | null;
}

export const FilterChip = forwardRef<HTMLButtonElement, FilterChipProps>(
  ({ active, shape = 'square', size = 'md', category, className, children, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={active}
      className={cn(
        // 모바일에서는 한 글자 라벨('1'·'월')도 폭 44 이상(내용 가운데). 두 글자 이상은 여백만으로 이미 44를 넘는다.
        'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 bg-surface whitespace-nowrap hover:bg-fill disabled:cursor-not-allowed disabled:opacity-40 max-md:min-w-11',
        SHAPE[shape],
        SIZE[size],
        shape === 'pill' && [PILL[size].text, category != null ? PILL[size].dot : PILL[size].plain],
        active ? 'border-ink text-ink' : 'border-line-strong text-ink-2',
        shape === 'square' && (active ? 'font-bold' : 'font-medium'),
        className
      )}
      {...props}
    >
      {category != null && <CategoryDot category={category} size="md" />}
      {children}
    </button>
  )
);
FilterChip.displayName = 'FilterChip';

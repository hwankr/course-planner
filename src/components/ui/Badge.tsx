import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import type { RequirementCategory } from '@/types';
import { cn } from '@/lib/utils';
import { CATEGORY_INK_TEXT_CLASS, CATEGORY_TINT_BG_CLASS, resolveCategory } from './CategoryDot';

// v2 배지 — 화면 아트보드에서 반복되는 세 모양:
// - outline (PatchNotes 버전 'v2.3.0'·'최신', MobileMenu 버전): 24 높이, 1px 테두리, 둥글기 7, 흰 바탕, 700
// - tint    (Calendar 분류 '학사'·'시험'…): 26 높이, 옅은 면 + 진한 글자, 둥글기 7, 12/700
// - solid   (Components 학기 머리 '선택됨'): 24 높이, Accent 면 + 흰 글자, 둥글기 999, 12/700
// 긴 글자(예: API가 허용하는 50자 버전)에도 안전하게: 부모 폭을 넘지 않고(max-w-full) flex 안에서 줄어들 수 있으며
// (min-w-0, 기본 flex-shrink), 넘치는 글자는 말줄임한다. 줄지 않아야 하는 자리에서는 호출처가 shrink-0을 준다.
const badgeVariants = cva('inline-flex max-w-full min-w-0 items-center whitespace-nowrap font-bold', {
  variants: {
    variant: {
      outline: 'h-6 rounded-[7px] border bg-surface px-[9px] text-[12px]',
      tint: 'h-[26px] rounded-[7px] px-2.5 text-[12px]',
      solid: 'h-6 rounded-full px-[9px] text-[12px]',
    },
    tone: {
      ink: '',
      muted: '',
      accent: '',
      negative: '',
      navy: '',
    },
  },
  compoundVariants: [
    { variant: 'outline', tone: 'ink', className: 'border-ink text-ink' },
    { variant: 'outline', tone: 'muted', className: 'border-line-strong text-ink-2' },
    { variant: 'outline', tone: 'accent', className: 'border-accent text-accent' },
    { variant: 'outline', tone: 'negative', className: 'border-negative text-negative-strong' },
    { variant: 'outline', tone: 'navy', className: 'border-navy text-navy' },
    { variant: 'tint', tone: 'ink', className: 'bg-fill text-ink' },
    { variant: 'tint', tone: 'muted', className: 'bg-fill text-ink-2' },
    { variant: 'tint', tone: 'accent', className: 'bg-accent-tint text-accent' },
    { variant: 'tint', tone: 'negative', className: 'bg-negative-tint text-negative-strong' },
    { variant: 'tint', tone: 'navy', className: 'bg-accent-tint text-navy' },
    { variant: 'solid', tone: 'ink', className: 'bg-ink text-white' },
    { variant: 'solid', tone: 'muted', className: 'bg-fill text-ink-2' },
    { variant: 'solid', tone: 'accent', className: 'bg-accent text-white' },
    { variant: 'solid', tone: 'negative', className: 'bg-negative text-white' },
    { variant: 'solid', tone: 'navy', className: 'bg-navy text-white' },
  ],
  defaultVariants: {
    variant: 'outline',
    tone: 'muted',
  },
});

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  /** tint 배지를 이수구분 색(옅은 면 + 글자색)으로 칠한다. 주면 tone보다 우선. */
  category?: RequirementCategory | string | null;
}

export function Badge({ variant, tone, category, className, children, title, ...props }: BadgeProps) {
  const categoryKey = category != null && variant === 'tint' ? resolveCategory(category) : null;
  return (
    <span
      className={cn(
        badgeVariants({ variant, tone: categoryKey ? undefined : tone }),
        categoryKey && [CATEGORY_TINT_BG_CLASS[categoryKey], CATEGORY_INK_TEXT_CLASS[categoryKey]],
        className
      )}
      // 말줄임으로 잘린 글자도 마우스를 올리면 전체를 볼 수 있게 (보조기기는 DOM의 전체 글자를 읽는다)
      title={title ?? (typeof children === 'string' || typeof children === 'number' ? String(children) : undefined)}
      {...props}
    >
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

export { badgeVariants };

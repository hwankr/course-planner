import * as React from 'react';
import { forwardRef } from 'react';
import { cn } from '@/lib/utils';

// v2 "상태는 채움으로" (Foundations "상태 — 채움", Components "과목 행"):
// 이수 = 꽉 찬 남색 · 수강중 = 파랑 · 예정 = 흰 바탕 + 옅은 파랑 테두리 · 재수강 = 옅은 빨강 면.
// 1.5px 테두리, 둥글기 999, 13/600, 아이콘 14px.

export type CourseStatusValue = 'planned' | 'enrolled' | 'completed' | 'failed';

/** 상태 이름 (StatusChip · 과목 카드 · 도움말 범례가 같은 글자를 쓴다) */
export const STATUS_LABELS: Record<CourseStatusValue, string> = {
  planned: '예정',
  enrolled: '수강중',
  completed: '이수',
  failed: '재수강',
};

/** 상태별 채움·테두리·글자 클래스 */
export const STATUS_FILL_CLASS: Record<CourseStatusValue, string> = {
  completed: 'border-navy bg-navy text-white',
  enrolled: 'border-accent bg-accent text-white',
  planned: 'border-accent-line bg-surface text-accent',
  failed: 'border-negative-tint bg-negative-tint text-negative-strong',
};

const SIZE_CLASS = {
  /** 30 높이 · 최소 78 (과목 행) */
  md: 'h-[30px] min-w-[78px]',
  /** 28 높이 · 최소 72 (좁은 행 · 랜딩 미리보기) */
  sm: 'h-7 min-w-[72px]',
} as const;

const BASE =
  'inline-flex shrink-0 items-center justify-center gap-[5px] rounded-full border-[1.5px] px-2 text-[13px] font-semibold whitespace-nowrap';

/** 상태 아이콘 (디자인의 16 viewBox 글리프 — '수강중' 반쯤 찬 원은 lucide에 같은 모양이 없어 인라인 SVG로 둔다) */
export function StatusGlyph({ status, className }: { status: CourseStatusValue; className?: string }) {
  const common = {
    'aria-hidden': true,
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    className: cn('shrink-0', className),
  } as const;

  switch (status) {
    case 'completed':
      return (
        <svg {...common}>
          <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'enrolled':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <path d="M8 2.4a5.6 5.6 0 0 1 0 11.2z" fill="currentColor" />
        </svg>
      );
    case 'planned':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="5.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      );
    case 'failed':
      return (
        <svg {...common}>
          <path d="M13 8.2A5 5 0 1 1 11.4 4.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <polyline points="13.2 2.4 13.2 5.6 10 5.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

export interface StatusChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: CourseStatusValue;
  /** 기본 라벨(이수·수강중·예정·재수강) 대신 표시할 글자 */
  label?: React.ReactNode;
  size?: keyof typeof SIZE_CLASS;
}

/** 상태 채움 표시 (읽기 전용). 글자가 상태를 말하고 아이콘은 장식이다. */
export function StatusChip({ status, label, size = 'md', className, ...props }: StatusChipProps) {
  return (
    <span className={cn(BASE, SIZE_CLASS[size], STATUS_FILL_CLASS[status], className)} {...props}>
      <StatusGlyph status={status} />
      {label ?? STATUS_LABELS[status]}
    </span>
  );
}

export interface StatusButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  status: CourseStatusValue;
  label?: React.ReactNode;
  size?: keyof typeof SIZE_CLASS;
}

/**
 * 상태 채움 버튼 (과목 행 오른쪽). 누르면 상태를 바꾸는 동작은 호출처가 정한다.
 * 보조기기용 설명(예: "컴퓨터네트워크, 현재 예정. 누르면 상태가 바뀝니다")은 aria-label로 넘긴다.
 * 버튼 자체는 배치에서 44px 높이(터치 대상)를 차지하고, 그 안 가운데에 30/28px 알약(디자인)을 그린다.
 * 조작 영역이 자기 상자 밖으로 나가지 않으므로 줄바꿈되거나 세로로 붙어도 이웃 버튼을 가로채지 않는다.
 * 56px 과목 행 안에서는 행 높이·정렬이 그대로다. 포커스 링·hover 는 보이는 알약에 그린다.
 */
export const StatusButton = forwardRef<HTMLButtonElement, StatusButtonProps>(
  ({ status, label, size = 'md', className, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'group inline-flex h-11 shrink-0 cursor-pointer items-center justify-center bg-transparent p-0 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40',
        className
      )}
      {...props}
    >
      <span
        className={cn(
          BASE,
          SIZE_CLASS[size],
          STATUS_FILL_CLASS[status],
          'transition-[filter] duration-[160ms] ease-out group-hover:brightness-[.92] group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-solid group-focus-visible:outline-accent'
        )}
      >
        <StatusGlyph status={status} />
        {label ?? STATUS_LABELS[status]}
      </span>
    </button>
  )
);
StatusButton.displayName = 'StatusButton';

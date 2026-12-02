import * as React from 'react';
import { cn } from '@/lib/utils';

// v2 안내 상자 (Login 비회원 안내, Feedback 답변): Fill 면, 둥글기 10, 12/14 여백, Ink2 글자. 테두리·그림자 없음.
// negative 톤은 같은 모양에 옅은 빨강 면 + 진한 빨강 글자 (되돌릴 수 없는 작업·오류 안내).

const TONE = {
  neutral: 'bg-fill text-ink-2',
  accent: 'bg-accent-tint text-ink',
  negative: 'bg-negative-tint text-negative-strong',
} as const;

const SIZE = {
  /** 13/19 (Login) */
  sm: 'text-[13px] leading-[19px]',
  /** 14/21 (Feedback 답변) */
  md: 'text-[14px] leading-[21px]',
} as const;

export interface NoticeProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: keyof typeof TONE;
  size?: keyof typeof SIZE;
  /** 앞에 붙는 아이콘 (장식용으로 렌더링한다) */
  icon?: React.ReactNode;
  as?: 'div' | 'p' | 'section';
}

export function Notice({ tone = 'neutral', size = 'sm', icon, as = 'div', className, children, ...props }: NoticeProps) {
  const Comp = as as React.ElementType;
  return (
    <Comp
      className={cn(
        'm-0 rounded-[10px] px-3.5 py-3',
        icon != null && 'flex items-start gap-2',
        TONE[tone],
        SIZE[size],
        className
      )}
      {...props}
    >
      {icon != null ? (
        <>
          <span aria-hidden="true" className="mt-px inline-flex shrink-0">
            {icon}
          </span>
          <span className="min-w-0 flex-1">{children}</span>
        </>
      ) : (
        children
      )}
    </Comp>
  );
}

import * as React from 'react';
import { cn } from '@/lib/utils';

export type CourseStatusValue = 'planned' | 'enrolled' | 'completed' | 'failed';

export const STATUS_LABELS: Record<CourseStatusValue, string> = {
  planned: '예정',
  enrolled: '수강중',
  completed: '이수',
  failed: '재수강',
};

/**
 * 상태 글자색 (채움을 쓸 수 없는 좁은 자리용).
 * v2 "채움은 상태"와 같은 색 순서: 이수 Navy · 수강중 Accent · 예정 Ink2 · 재수강 Negative.
 * 채움으로 보여줄 자리에는 StatusChip / StatusButton 을 쓴다.
 */
export const STATUS_TEXT_CLASS: Record<CourseStatusValue, string> = {
  planned: 'text-ink-2 font-medium',
  enrolled: 'text-accent font-semibold',
  completed: 'text-navy font-semibold',
  failed: 'text-negative-strong font-semibold',
};

export interface StatusTextProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: CourseStatusValue;
  /** 기본 라벨 대신 표시할 글자 */
  label?: React.ReactNode;
}

export function StatusText({ status, label, className, ...props }: StatusTextProps) {
  return (
    <span className={cn('text-[13px]', STATUS_TEXT_CLASS[status], className)} {...props}>
      {label ?? STATUS_LABELS[status]}
    </span>
  );
}

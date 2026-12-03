'use client';

import { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FIELD_BOX, FIELD_ERROR, FIELD_LABEL, FIELD_SIZE, fieldHelperClass, type FieldSize } from './fieldStyles';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  wrapperClassName?: string;
  /** 상자 크기: md 46·15px(기본) · sm 40·14px */
  fieldSize?: FieldSize;
  /** 오류 문구 — 주면 빨간 테두리 + aria-invalid, 아래에 12/16 안내(입력과 연결) */
  error?: string;
}

/**
 * 폼과 필터에 쓰는 선택 입력 (v2: 1px Control 테두리 상자, 둥글기 10).
 * 보이는 라벨과 입력을 자동으로 연결한다. 화살표는 장식용 아이콘.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, id, className, wrapperClassName, fieldSize = 'md', error, children, ...props }, ref) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;
    const errorId = error ? `${selectId}-desc` : undefined;
    return (
      <div className={cn('min-w-0', wrapperClassName)}>
        {label && (
          <label htmlFor={selectId} className={FIELD_LABEL}>
            {label}
          </label>
        )}
        <div className="relative">
          <select
            ref={ref}
            id={selectId}
            aria-invalid={error ? true : undefined}
            aria-describedby={errorId}
            className={cn(
              'max-w-full cursor-pointer appearance-none truncate',
              FIELD_BOX,
              FIELD_SIZE[fieldSize],
              'pr-10',
              error && FIELD_ERROR,
              className
            )}
            {...props}
          >
            {children}
          </select>
          <ChevronDown
            aria-hidden="true"
            strokeWidth={2}
            className="pointer-events-none absolute top-1/2 right-3 h-[18px] w-[18px] -translate-y-1/2 text-ink-2"
          />
        </div>
        {error && (
          <p id={errorId} className={fieldHelperClass(true)}>
            {error}
          </p>
        )}
      </div>
    );
  }
);
Select.displayName = 'Select';

'use client';

import { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FIELD_BOX, FIELD_LABEL, FIELD_SIZE, type FieldSize } from './fieldStyles';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  wrapperClassName?: string;
  /** 상자 크기: md 46·15px(기본) · sm 40·14px */
  fieldSize?: FieldSize;
}

/**
 * 폼과 필터에 쓰는 선택 입력 (v2: 1px Control 테두리 상자, 둥글기 10).
 * 보이는 라벨과 입력을 자동으로 연결한다. 화살표는 장식용 아이콘.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, id, className, wrapperClassName, fieldSize = 'md', children, ...props }, ref) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;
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
            className={cn(
              'max-w-full cursor-pointer appearance-none truncate',
              FIELD_BOX,
              FIELD_SIZE[fieldSize],
              'pr-10',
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
      </div>
    );
  }
);
Select.displayName = 'Select';

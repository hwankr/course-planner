'use client';

import { forwardRef, useId } from 'react';
import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  FIELD_BOX,
  FIELD_ERROR,
  FIELD_LABEL,
  FIELD_READONLY,
  FIELD_SIZE,
  fieldHelperClass,
  type FieldSize,
} from './fieldStyles';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string;
  /** 보이는 라벨 (13/18 600 Ink). 생략하면 호출처가 라벨을 직접 제공한다. */
  label?: string;
  /** 라벨 옆 짧은 설명 (12/18 Ink2) — 상자 아래 줄을 쓰지 않아 옆 열과 줄이 맞는다. 라벨이 있을 때만 보인다. */
  labelHint?: string;
  /** 도움말 (12/16 Ink2) */
  helperText?: string;
  /**
   * box: 폼 입력 — 1px Control 테두리 상자, 둥글기 10, 포커스 2px Accent (기본)
   * search: 검색 — 같은 상자, 높이 44 · 14px, 왼쪽 Search 아이콘
   */
  variant?: 'box' | 'search';
  /** 상자 크기: md 46·15px(기본) · sm 40·14px. search는 44·14px 고정 */
  fieldSize?: FieldSize;
  /** 바깥 래퍼 className */
  wrapperClassName?: string;
}

const Input = forwardRef<HTMLInputElement, InputProps>(
  (
    {
      className,
      wrapperClassName,
      type,
      error,
      label,
      labelHint,
      helperText,
      variant = 'box',
      fieldSize = 'md',
      id,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const describedById = error || helperText ? `${inputId}-desc` : undefined;
    const hintId = label && labelHint ? `${inputId}-hint` : undefined;
    const isSearch = variant === 'search';

    const input = (
      <input
        id={inputId}
        type={type ?? (isSearch ? 'search' : undefined)}
        aria-invalid={error ? true : undefined}
        aria-describedby={[hintId, describedById].filter(Boolean).join(' ') || undefined}
        className={cn(
          'flex',
          FIELD_BOX,
          FIELD_READONLY,
          isSearch ? 'h-11 pl-[34px] pr-2.5 text-[14px]' : FIELD_SIZE[fieldSize],
          error && FIELD_ERROR,
          className
        )}
        ref={ref}
        {...props}
      />
    );

    return (
      <div className={cn('w-full', wrapperClassName)}>
        {label &&
          (hintId ? (
            <div className="mb-1.5 flex flex-wrap items-baseline gap-x-1.5">
              <label htmlFor={inputId} className={cn(FIELD_LABEL, 'mb-0')}>
                {label}
              </label>
              <span id={hintId} className="text-[12px] leading-[18px] text-ink-2">
                {labelHint}
              </span>
            </div>
          ) : (
            <label htmlFor={inputId} className={FIELD_LABEL}>
              {label}
            </label>
          ))}
        {isSearch ? (
          <div className="relative flex items-center">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-[11px] h-4 w-4 text-ink-2"
              strokeWidth={2}
            />
            {input}
          </div>
        ) : (
          input
        )}
        {(error || helperText) && (
          <p id={describedById} className={fieldHelperClass(!!error)}>
            {error || helperText}
          </p>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';

export { Input };

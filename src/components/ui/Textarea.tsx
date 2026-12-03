'use client';

import { forwardRef, useId } from 'react';
import { cn } from '@/lib/utils';
import { FIELD_BOX, FIELD_ERROR, FIELD_LABEL, FIELD_READONLY, fieldHelperClass } from './fieldStyles';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  wrapperClassName?: string;
  /** 오류 문구 — 주면 빨간 테두리 + aria-invalid, 아래에 12/16 안내(입력과 연결) */
  error?: string;
}

/** Input과 같은 라벨·테두리 상자를 쓰는 여러 줄 입력 (v2: 1px Control, 둥글기 10). */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, id, className, wrapperClassName, error, ...props }, ref) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
    const errorId = error ? `${textareaId}-desc` : undefined;
    return (
      <div className={cn('w-full min-w-0', wrapperClassName)}>
        {label && (
          <label htmlFor={textareaId} className={FIELD_LABEL}>
            {label}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          aria-invalid={error ? true : undefined}
          aria-describedby={errorId}
          className={cn(
            'block resize-y px-3.5 py-3 text-[15px] leading-6',
            FIELD_BOX,
            FIELD_READONLY,
            error && FIELD_ERROR,
            className
          )}
          {...props}
        />
        {error && (
          <p id={errorId} className={fieldHelperClass(true)}>
            {error}
          </p>
        )}
      </div>
    );
  }
);
Textarea.displayName = 'Textarea';

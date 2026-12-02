'use client';

import { forwardRef, useId } from 'react';
import { cn } from '@/lib/utils';
import { FIELD_BOX, FIELD_LABEL, FIELD_READONLY } from './fieldStyles';

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  wrapperClassName?: string;
}

/** Input과 같은 라벨·테두리 상자를 쓰는 여러 줄 입력 (v2: 1px Control, 둥글기 10). */
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ label, id, className, wrapperClassName, ...props }, ref) => {
    const generatedId = useId();
    const textareaId = id ?? generatedId;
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
          className={cn(
            'block resize-y px-3.5 py-3 text-[15px] leading-6',
            FIELD_BOX,
            FIELD_READONLY,
            className
          )}
          {...props}
        />
      </div>
    );
  }
);
Textarea.displayName = 'Textarea';

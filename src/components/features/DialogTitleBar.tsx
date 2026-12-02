'use client';

import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * PlannerDialog 머리에 닫기(✕)를 붙인 모양 — 아래 버튼 줄이 없는 보기용 대화상자(익명 수강계획 목록·상세)와
 * 일정 추가/수정처럼 머리에서도 닫을 수 있어야 하는 대화상자에 쓴다.
 * 제목 18/26 700 + 설명 13/18 Ink2 (PlannerDialogHeader 와 같은 글자·여백), ✕ 는 데스크톱 40 · 모바일 44.
 */
export function DialogTitleBar({
  id,
  title,
  description,
  descriptionId,
  onClose,
  closeLabel = '닫기',
  className,
}: {
  id: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  descriptionId?: string;
  onClose: () => void;
  closeLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn('flex shrink-0 items-start justify-between gap-3 px-5 pt-5 pb-1 md:px-6 md:pt-[22px]', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 id={id} className="m-0 text-[18px] leading-[26px] font-bold tracking-[-0.02em] text-ink">
          {title}
        </h2>
        {description != null && (
          <p id={descriptionId} className="m-0 text-[13px] leading-[18px] text-ink-2 tabular-nums">
            {description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="-mt-2.5 -mr-2.5 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-ink-2 hover:bg-fill hover:text-ink md:-mt-2 md:-mr-2 md:h-10 md:w-10"
      >
        <X aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
      </button>
    </div>
  );
}

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface PageHeaderProps {
  title: React.ReactNode;
  /** 제목 아래 설명 (모바일 13/18, md 이상 14/20 Ink2) */
  description?: React.ReactNode;
  /** 오른쪽 액션 슬롯 (테두리 보조 버튼 · 분류 배지 등) */
  actions?: React.ReactNode;
  id?: string;
  className?: string;
}

/**
 * v2 페이지 머리 (Calendar·Statistics·Profile 등 <main> 첫 줄):
 * Title 24/32 700 −2% + 설명 14/20 Ink2 (사이 4) + 오른쪽 액션(아래 맞춤), 아래 여백 20.
 * 셸 <main>의 직접 자식이면 main의 세로 간격(20 / 모바일 12)이 그 자리를 맡으므로 아래 여백을 0으로 둔다(이중 간격 방지).
 * md 미만에서는 대시보드 상단바가 제목을 보여주므로 제목을 숨기고 설명부터 시작한다.
 */
export function PageHeader({ title, description, actions, id, className }: PageHeaderProps) {
  const hasDescription = description != null;
  const hasActions = actions != null;

  return (
    <div
      className={cn(
        'flex flex-wrap items-end justify-between gap-4 pb-5 [main>&]:pb-0',
        !hasDescription && !hasActions && 'hidden md:flex',
        className,
      )}
    >
      <div className={cn('flex min-w-0 flex-col gap-1', !hasDescription && 'hidden md:flex')}>
        <h1
          id={id}
          className="m-0 hidden text-[24px] leading-8 font-bold tracking-[-0.02em] text-ink md:block"
        >
          {title}
        </h1>
        {hasDescription && (
          <p className="m-0 text-[13px] leading-[18px] text-ink-2 md:text-[14px] md:leading-5">{description}</p>
        )}
      </div>
      {hasActions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  );
}

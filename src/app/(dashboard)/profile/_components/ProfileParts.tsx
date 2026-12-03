'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui';

// v2 프로필 (Profile 아트보드): 흰 패널(1px Line, 둥글기 16) 여백 24 — 모바일은 MobileMenu 언어대로 16.
// 행 목록 패널(계정 정보 · 계정 관리)은 아래 여백 10 + 행마다 위 1px Line.

/** 패널 틀 (모바일 16 · 데스크톱 24) */
export const PANEL = 'flex min-w-0 flex-col rounded-2xl border border-line bg-surface';
/** 패널 제목: 모바일 16/24, 데스크톱 17/24 −2% */
export const PANEL_TITLE = 'm-0 text-[16px] leading-6 font-bold tracking-[-0.02em] text-ink md:text-[17px]';

/** 입력 패널 (기본 정보 · 전공 설정): 여백 24 (모바일 16) */
export function ProfilePanel({
  id,
  title,
  description,
  children,
  className,
}: {
  id: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={cn(PANEL, 'p-4 md:p-6', className)}>
      <h2 id={id} className={PANEL_TITLE}>
        {title}
      </h2>
      {description != null && (
        <p className="m-0 mt-1 mb-4 text-[13px] leading-[18px] text-ink-2 md:text-[14px] md:leading-5">{description}</p>
      )}
      {children}
    </section>
  );
}

/** 행 목록 패널 (계정 정보 · 계정 관리): 여백 24 24 10, 제목 아래 12 */
export function ProfileListPanel({
  id,
  title,
  children,
}: {
  id: string;
  title: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn(PANEL, 'px-4 pt-4 pb-1 md:px-6 md:pt-6 md:pb-2.5')}>
      <h2 id={id} className={cn(PANEL_TITLE, 'pb-3')}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** 계정 정보 행: 위 1px Line, 높이 48 (모바일 52 — MobileMenu 계정 정보), 왼쪽 14 Ink 2 · 오른쪽 15/600 */
export function InfoRow({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-4 border-t border-line py-1.5 md:min-h-12">
      <dt className="shrink-0 text-[14px] text-ink-2">{label}</dt>
      <dd className="m-0 text-right text-[15px] font-semibold text-ink">{children}</dd>
    </div>
  );
}

/** 계정 관리 행: 위 1px Line, 위아래 14, 제목 15/600 + 설명 13/19 Ink 2, 오른쪽 위험 테두리 버튼 38 (모바일 44) */
export const DangerRow = React.forwardRef<
  HTMLButtonElement,
  {
    title: React.ReactNode;
    description: React.ReactNode;
    actionLabel: React.ReactNode;
    onAction: () => void;
    disabled?: boolean;
  }
>(({ title, description, actionLabel, onAction, disabled }, ref) => (
  <div className="flex items-center justify-between gap-4 border-t border-line py-3.5">
    <span className="flex min-w-0 flex-col gap-[3px]">
      <span className="text-[15px] font-semibold text-ink">{title}</span>
      <span className="text-[13px] leading-[19px] text-ink-2">{description}</span>
    </span>
    <Button
      ref={ref}
      type="button"
      variant="outlineDanger"
      onClick={onAction}
      disabled={disabled}
      data-profile-danger=""
      className="h-[38px] shrink-0 px-3.5 max-md:h-11"
    >
      {actionLabel}
    </Button>
  </div>
));
DangerRow.displayName = 'DangerRow';

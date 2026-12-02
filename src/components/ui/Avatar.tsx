import * as React from 'react';
import { cn } from '@/lib/utils';

// v2 이니셜 아바타 (사이드바 프로필 행 32px, 모바일 '전체' 내 정보 48px):
// 흰 원 + 1px Control 테두리 + 굵은 Ink 이니셜. 장식용 — 이름은 옆 글자로 전달한다.

const SIZE = {
  sm: 'h-8 w-8 text-[13px]',
  lg: 'h-12 w-12 text-[18px]',
} as const;

export interface AvatarProps {
  /** 이니셜을 뽑을 이름. 없으면 fallback(기본: 빈 칸) */
  name?: string | null;
  fallback?: React.ReactNode;
  size?: keyof typeof SIZE;
  className?: string;
}

export function Avatar({ name, fallback = null, size = 'sm', className }: AvatarProps) {
  const initial = name?.trim().charAt(0);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full border border-control bg-surface font-bold text-ink',
        SIZE[size],
        className
      )}
    >
      {initial || fallback}
    </span>
  );
}

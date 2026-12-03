'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Badge } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { IPatchNoteResponse } from '@/types';
import { formatPatchNoteDate } from '../_components/format';
import { LoginNotice } from '../_components/LoginNotice';
import { PATCH_NOTE_PANEL } from '../_components/styles';

// 업데이트 소식 상세: 전용 아트보드가 없어 PatchNotes 의 언어(흰 패널 · 버전 배지 · 날짜 13/18 · 본문 15/24)로 그린다.
// 모바일 상단바는 워드마크만 보이므로 제목(h1)은 모든 폭에서 보인다.
// SYNC: 상세 마크업은 components/features/PatchNotePreview.tsx(관리자 미리보기)와 동기화 필요

function BackLink() {
  return (
    <Link
      href="/patch-notes"
      className="inline-flex min-h-11 items-center gap-1 self-start text-[14px] font-semibold text-ink-2 hover:text-ink md:min-h-8 max-md:px-1"
    >
      <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.5} />
      업데이트 소식
    </Link>
  );
}

const DETAIL_PANEL = cn(PATCH_NOTE_PANEL, 'max-w-[960px] py-5 md:py-7');

export default function PatchNoteDetailPage() {
  const params = useParams();
  const { isAuthenticated, isGuest, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const id = params.id as string;

  const { data, isLoading, error } = useQuery<{ success: boolean; data: IPatchNoteResponse }>({
    queryKey: ['patch-note', id],
    queryFn: async () => {
      const res = await fetch(`/api/patch-notes/${id}`);
      if (!res.ok) throw Object.assign(new Error('업데이트 소식을 불러올 수 없습니다.'), { status: res.status });
      return res.json();
    },
    enabled: !!id && !authLoading,
    retry: (failureCount, error) => !('status' in error && (error.status === 401 || error.status === 404)) && failureCount < 3,
  });

  // 읽음 처리 + 알림 카운트 갱신
  useEffect(() => {
    if (data?.success && isAuthenticated && !isGuest) {
      fetch(`/api/patch-notes/${id}/read`, { method: 'POST' }).then(() => {
        queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      });
    }
  }, [data?.success, id, isAuthenticated, isGuest, queryClient]);

  const patchNote = data?.data;

  if (authLoading || isLoading) {
    return (
      <div className="flex flex-col gap-3 md:gap-5" aria-busy="true">
        <div className="h-8 w-28 animate-pulse rounded-[6px] bg-fill max-md:mx-1 max-md:h-11" />
        <div className={DETAIL_PANEL} aria-hidden="true">
          <div className="h-6 w-32 animate-pulse rounded-[7px] bg-fill" />
          <div className="mt-2.5 h-8 w-2/3 animate-pulse rounded-[6px] bg-fill" />
          <div className="mt-5 h-48 animate-pulse rounded-[10px] bg-fill" />
        </div>
      </div>
    );
  }

  if (error || !patchNote) {
    return (
      <div className="flex flex-col gap-3 md:gap-5">
        <BackLink />
        <h1 className="m-0 text-[20px] leading-7 font-bold tracking-[-0.02em] text-ink max-md:px-1 md:text-[24px] md:leading-8">
          업데이트 소식
        </h1>
        {error && 'status' in error && error.status === 401 ? (
          <LoginNotice />
        ) : (
          <div className={cn(PATCH_NOTE_PANEL, 'max-w-[960px] py-6')}>
            <p role="alert" className="m-0 text-[15px] leading-[23px] text-negative-strong">
              업데이트 소식을 찾을 수 없습니다.
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 md:gap-5">
      <BackLink />
      <article className={DETAIL_PANEL}>
        <header className="flex flex-col gap-2.5 border-b border-line pb-5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
            {patchNote.version && (
              <Badge variant="outline" tone="ink" className="text-[13px]">
                {patchNote.version}
              </Badge>
            )}
            <span className="text-[13px] leading-[18px] text-ink-2">
              {formatPatchNoteDate(patchNote.publishedAt || patchNote.createdAt)}
            </span>
          </div>
          <h1 className="m-0 text-[20px] leading-7 font-bold tracking-[-0.02em] [overflow-wrap:anywhere] text-ink md:text-[24px] md:leading-8">
            {patchNote.title}
          </h1>
        </header>
        <p className="m-0 pt-5 text-[15px] leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap text-ink">
          {patchNote.content}
        </p>
      </article>
    </div>
  );
}

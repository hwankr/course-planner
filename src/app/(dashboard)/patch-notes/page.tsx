'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Badge, PageHeader } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import type { IPatchNoteResponse } from '@/types';
import { formatPatchNoteDate, toPatchNoteItems } from './_components/format';
import { LoginNotice } from './_components/LoginNotice';
import { PATCH_NOTE_PANEL } from './_components/styles';

// v2 PatchNotes 아트보드: 머리 → 흰 패널 하나(좌우 28) 안에 버전마다 한 줄
// [버전 배지 · '최신' · 날짜 (150) | 제목 18/26 (flex 1 1 240) | 항목 15/24 (flex 2 1 360)], 사이 1px Line.
// 좁으면 세 칸이 위아래로 쌓인다. 줄 전체가 상세로 가는 링크다(제목 링크를 줄 크기로 넓힘).

// 목록에서는 앞쪽 항목만 보여주고 나머지는 상세에서 본다
const MAX_LIST_ITEMS = 4;
const truncate = (text: string, max = 140) =>
  text.length <= max ? text : text.slice(0, max) + '...';

const HEADER_DESCRIPTION = '새로 생긴 기능과 고친 점을 모아둡니다.';

/** 버전 한 줄의 칸 배치 (목록 · 뼈대 공통) */
const ROW = 'relative flex flex-wrap items-baseline gap-x-8 gap-y-2.5 border-t border-line py-6 first:border-t-0';
const META_COL = 'flex flex-[0_0_150px] flex-col items-start gap-2';
const TITLE_COL = 'm-0 min-w-0 flex-[1_1_240px]';
const ITEMS_COL = 'flex min-w-0 flex-[2_1_360px] flex-col gap-1.5';

function Header() {
  return <PageHeader title="업데이트 소식" description={HEADER_DESCRIPTION} className="pb-0 max-md:px-1" />;
}

export default function PatchNotesPage() {
  const { isLoading: authLoading } = useAuth();

  const { data, isLoading, error } = useQuery<{ success: boolean; data: IPatchNoteResponse[] }>({
    queryKey: ['patch-notes'],
    queryFn: async () => {
      const res = await fetch('/api/patch-notes');
      if (!res.ok) throw Object.assign(new Error('업데이트 소식을 불러올 수 없습니다.'), { status: res.status });
      return res.json();
    },
    enabled: !authLoading,
    retry: (failureCount, error) => !('status' in error && error.status === 401) && failureCount < 3,
  });

  if (authLoading || isLoading) {
    return (
      <div className="flex flex-col gap-3 md:gap-5" aria-busy="true">
        <Header />
        <div className={PATCH_NOTE_PANEL} aria-hidden="true">
          {[1, 2, 3].map((i) => (
            <div key={i} className={ROW}>
              <div className={META_COL}>
                <div className="h-6 w-20 animate-pulse rounded-[7px] bg-fill" />
                <div className="h-[18px] w-24 animate-pulse rounded-[6px] bg-fill" />
              </div>
              <div className={cn(TITLE_COL, 'h-[26px] animate-pulse rounded-[6px] bg-fill')} />
              <div className={ITEMS_COL}>
                <div className="h-6 w-full animate-pulse rounded-[6px] bg-fill" />
                <div className="h-6 w-2/3 animate-pulse rounded-[6px] bg-fill" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col gap-3 md:gap-5">
        <Header />
        {'status' in error && error.status === 401 ? (
          <LoginNotice />
        ) : (
          <div className={cn(PATCH_NOTE_PANEL, 'py-6')}>
            <p role="alert" className="m-0 text-[15px] leading-[23px] text-negative-strong">
              업데이트 소식을 불러오는 중 오류가 발생했습니다.
            </p>
          </div>
        )}
      </div>
    );
  }

  const patchNotes = data?.data ?? [];

  return (
    <div className="flex flex-col gap-3 md:gap-5">
      <Header />

      {patchNotes.length === 0 ? (
        <div className={cn(PATCH_NOTE_PANEL, 'py-6')}>
          <p className="m-0 text-[15px] leading-[23px] text-ink-2">등록된 업데이트 소식이 없습니다.</p>
        </div>
      ) : (
        <ul className={cn(PATCH_NOTE_PANEL, 'm-0 list-none')}>
          {patchNotes.map((note, index) => {
            const items = toPatchNoteItems(note.content);
            const hiddenCount = items.length - MAX_LIST_ITEMS;
            const isLatest = index === 0;
            return (
              <li key={note._id} className={ROW}>
                <div className={META_COL}>
                  {(note.version || isLatest) && (
                    <span className="inline-flex max-w-full gap-1.5">
                      {note.version && (
                        <Badge variant="outline" tone="ink" className="text-[13px]">
                          {note.version}
                        </Badge>
                      )}
                      {isLatest && (
                        <Badge variant="outline" tone="accent" className="shrink-0">
                          최신
                        </Badge>
                      )}
                    </span>
                  )}
                  <span className="text-[13px] leading-[18px] text-ink-2">
                    {formatPatchNoteDate(note.publishedAt || note.createdAt)}
                  </span>
                </div>
                <h2
                  className={cn(
                    TITLE_COL,
                    'text-[18px] leading-[26px] font-bold tracking-[-0.02em] [overflow-wrap:anywhere] text-ink'
                  )}
                >
                  {/* 링크를 줄 전체로 넓힌다: 누르는 영역(::after)은 줄 경계까지, 포커스 링(::before)만 위아래 6px 안쪽에 그린다 */}
                  <Link
                    href={`/patch-notes/${note._id}`}
                    className="before:pointer-events-none before:absolute before:-inset-x-2 before:inset-y-1.5 before:rounded-[10px] after:absolute after:-inset-x-2 after:inset-y-0 hover:text-accent focus-visible:outline-none focus-visible:before:outline-2 focus-visible:before:outline-solid focus-visible:before:outline-accent"
                  >
                    {note.title}
                  </Link>
                </h2>
                <div className={ITEMS_COL}>
                  {items.length > 0 && (
                    <ul className="m-0 flex list-disc flex-col gap-1.5 pl-[18px] text-[15px] leading-6 [overflow-wrap:anywhere] text-ink">
                      {items.slice(0, MAX_LIST_ITEMS).map((item, i) => (
                        <li key={i}>{truncate(item)}</li>
                      ))}
                    </ul>
                  )}
                  {hiddenCount > 0 && (
                    <span className="text-[13px] leading-[18px] text-ink-2">외 {hiddenCount}개 항목</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

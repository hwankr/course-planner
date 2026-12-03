'use client';

import { Badge } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

interface PatchNotePreviewProps {
  title: string;
  content: string;
  version?: string;
}

/**
 * 업데이트 소식 미리보기 컴포넌트
 * 관리자가 발행 전 유저에게 어떻게 보이는지 확인할 수 있음
 *
 * // SYNC: 알림 드롭다운 아이템 마크업은 layout.tsx의 notification item rendering과 동기화 필요
 * // SYNC: 상세 마크업은 app/(dashboard)/patch-notes/[id]/page.tsx와 동기화 필요
 */
export function PatchNotePreview({ title, content, version }: PatchNotePreviewProps) {
  const displayTitle = title.trim() || '제목을 입력하세요';
  const displayContent = content.trim() || '내용을 입력하세요';
  const truncatedTitle = displayTitle.length > 50
    ? displayTitle.slice(0, 50) + '...'
    : displayTitle;

  return (
    <section aria-label="미리보기" className="flex flex-col gap-5 border-t border-line pt-5">
      <h3 className="m-0 text-[13px] leading-[18px] font-semibold text-ink-2">미리보기</h3>

      {/* Section 1: Notification Dropdown Preview */}
      <div className="flex flex-col gap-1.5">
        <p className="m-0 text-[12px] leading-4 font-medium text-ink-2">알림 드롭다운</p>
        <div className="max-w-[320px] overflow-hidden rounded-2xl border border-line bg-surface">
          {/* SYNC: layout.tsx NotificationMenu item rendering */}
          <div className="flex min-h-14 flex-col justify-center gap-0.5 px-4 py-2.5">
            <span className="text-[14px] leading-5 font-medium break-words text-ink">
              새로운 업데이트: {truncatedTitle}
            </span>
            <span className="text-[12px] leading-4 text-ink-2">업데이트 · 방금 전</span>
          </div>
        </div>
      </div>

      {/* Section 2: Content Detail Preview — SYNC: patch-notes/[id]/page.tsx 상세 패널 */}
      <div className="flex flex-col gap-1.5">
        <p className="m-0 text-[12px] leading-4 font-medium text-ink-2">업데이트 소식 상세</p>
        <div className="flex flex-col rounded-2xl border border-line bg-surface px-4 py-5 md:px-7 md:py-7">
          <div className="flex flex-col gap-2.5 border-b border-line pb-5">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
              {version?.trim() && (
                <Badge variant="outline" tone="ink" className="text-[13px]">
                  {version.trim()}
                </Badge>
              )}
              <span className="text-[13px] leading-[18px] text-ink-2">방금 전</span>
            </div>
            <h4
              className={cn(
                'm-0 text-[20px] leading-7 font-bold tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[24px] md:leading-8',
                title.trim() ? 'text-ink' : 'text-ink-2'
              )}
            >
              {displayTitle}
            </h4>
          </div>
          <div className="max-h-64 overflow-y-auto pt-5">
            <p
              className={cn(
                'm-0 text-[15px] leading-6 [overflow-wrap:anywhere] whitespace-pre-wrap',
                content.trim() ? 'text-ink' : 'text-ink-2'
              )}
            >
              {displayContent}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

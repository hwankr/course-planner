import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui';
import type { Pagination } from '@/types/admin';

/**
 * 목록 페이지 넘김 (패널 안 필터 줄 아래, 위 1px Line): 총 건수 · 쪽 13/18 Ink2 + 이전/다음 테두리 버튼(36, 모바일 44).
 * 넘길 수 없을 때도 disabled 대신 aria-disabled — 마지막 쪽에 닿아도 포커스가 버튼에 남는다.
 */
export function AdminPagination({ pagination, pending, onPage }: {
  pagination?: Pagination; pending: boolean; onPage: (page: number) => void;
}) {
  if (!pagination) return null;
  const { page, total, totalPages } = pagination;
  const canPrev = !pending && page > 1;
  const canNext = !pending && page < totalPages;
  return (
    <nav aria-label="목록 페이지" className="mx-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line py-2.5 md:mx-6">
      <span aria-live="polite" className="text-[13px] leading-[18px] text-ink-2 tabular-nums">
        총 {total.toLocaleString()}건 · {page} / {Math.max(1, totalPages)}페이지
      </span>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-disabled={!canPrev || undefined}
          onClick={() => { if (canPrev) onPage(page - 1); }}
          className="pl-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 max-md:h-11"
        >
          <ChevronLeft aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          이전
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-disabled={!canNext || undefined}
          onClick={() => { if (canNext) onPage(page + 1); }}
          className="pr-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-40 max-md:h-11"
        >
          다음
          <ChevronRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        </Button>
      </div>
    </nav>
  );
}

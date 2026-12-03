import { StatusGlyph } from '@/components/ui/StatusChip';
import { cn } from '@/lib/utils';

/**
 * 문의 상태 배지 (Feedback 아트보드): 해결됨 = 1px Ink 실선 + 체크, 대기중 = 1px Control 점선 + 빈 원
 * (26 · 둥글기 999 · 12/700). 문의하기 내역과 관리자 피드백 목록이 같이 쓴다.
 */
export function FeedbackStatusBadge({ status, className }: { status: 'pending' | 'resolved'; className?: string }) {
  const resolved = status === 'resolved';
  return (
    <span
      className={cn(
        'inline-flex h-[26px] shrink-0 items-center gap-1 rounded-full border bg-surface pr-2.5 pl-2 text-[12px] font-bold whitespace-nowrap',
        resolved ? 'border-ink text-ink' : 'border-dashed border-control text-ink-2',
        className
      )}
    >
      <StatusGlyph status={resolved ? 'completed' : 'planned'} className="h-[13px] w-[13px]" />
      {resolved ? '해결됨' : '대기중'}
    </span>
  );
}

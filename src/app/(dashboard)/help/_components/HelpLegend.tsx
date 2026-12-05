'use client';

import {
  CATEGORY_CODES,
  CATEGORY_INK_TEXT_CLASS,
  CATEGORY_NAMES,
  CATEGORY_ORDER,
  CategoryDot,
  STATUS_LABELS,
  StatusGlyph,
} from '@/components/ui';
import { COURSE_STATE_CLASS } from '@/components/features/CourseCard';
import { cn } from '@/lib/utils';

// 수강 계획 화면이 실제로 그리는 표시와 같은 모양의 범례 (Help 아트보드 '색 점은 이수구분, 테두리는 상태예요').
// - 이수구분: 과목 블록 아래 줄과 같은 8px 점 + 굵은 약어(이수구분 글자색)를 1px Line strong 칩 안에, 옆에 전체 이름.
// - 상태: 과목 블록과 같은 면 · 테두리(COURSE_STATE_CLASS — 이수 Fill 면 + 1px Line strong · 수강중 1.5px Accent ·
//   예정 1px 점선 Control · 미이수 1px Negative)와 상태 글리프(✓ · ◐ · ○ · ✕) · 글자색. 모양은 디자인의 30px 알약.

const STATUS_ORDER = ['completed', 'enrolled', 'planned', 'failed'] as const;

export function HelpLegend() {
  return (
    <div className="mt-1.5 flex flex-col gap-3.5 rounded-[12px] border border-line-strong bg-surface p-4">
      <h3 className="m-0 text-[14px] leading-5 font-bold text-ink">색 점은 이수구분, 테두리는 상태예요</h3>
      <ul aria-label="이수구분" className="m-0 flex list-none flex-wrap gap-x-4 gap-y-2.5 p-0">
        {CATEGORY_ORDER.map((category) => (
          <li key={category} className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] text-ink-2">
            <span
              aria-hidden="true"
              className="inline-flex h-6 shrink-0 items-center gap-[5px] rounded-[6px] border border-line-strong bg-surface px-[7px] text-[12px] whitespace-nowrap"
            >
              <CategoryDot category={category} />
              <span className={cn('font-bold', CATEGORY_INK_TEXT_CLASS[category])}>{CATEGORY_CODES[category]}</span>
            </span>
            <span>
              <span className="sr-only">{CATEGORY_CODES[category]}: </span>
              {CATEGORY_NAMES[category]}
            </span>
          </li>
        ))}
      </ul>
      <ul aria-label="상태" className="m-0 flex list-none flex-wrap gap-2 p-0">
        {STATUS_ORDER.map((status) => {
          const look = COURSE_STATE_CLASS[status];
          return (
            <li
              key={status}
              className={cn(
                'inline-flex h-[30px] min-w-[78px] shrink-0 items-center justify-center gap-[5px] rounded-full px-2 text-[13px] font-semibold',
                look.box,
                look.status
              )}
            >
              <StatusGlyph status={status} />
              {STATUS_LABELS[status]}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

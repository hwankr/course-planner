import { CATEGORY_CODES, CATEGORY_NAMES, CategoryDot, resolveCategory } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { CourseStat } from '@/types';

/** 비율 막대 채움 폭 (0–100%) */
const barWidth = (percent: number) => `${Math.min(100, Math.max(0, percent))}%`;

/**
 * 인기 과목 한 줄 (Statistics.dc.html · MobileStatistics.dc.html).
 * - ≥1024: 순위 20 · 이수구분 코드 블록 · 과목(이름 15/20 600 + "코드 · 학점" 12/16) · 8px 비율 막대 · "38.2% (49명)" 118
 * - <1024: 순위 18 · 코드 블록 · [이름 … 비율] + 6px 막대 (모바일 디자인). 코드·학점은 보조기기용 글자로 남긴다.
 * 이수구분 전체 이름은 코드 블록(title · sr-only)에만 둔다 — 둘째 줄에 또 쓰면 겹쳐 읽힌다.
 * 순위 1–3 은 Ink, 그 밖은 Ink 2. 막대는 Line 바탕 + Accent 채움.
 */
export function PopularCourseRow({ course, rank }: { course: CourseStat; rank: number }) {
  const category = resolveCategory(course.category);
  const categoryName = CATEGORY_NAMES[category];
  const percent = course.percentage.toFixed(1);
  const count = <span className="text-[13px] font-medium text-ink-2">({course.studentCount}명)</span>;

  return (
    <li className="flex min-h-[60px] items-center gap-3 border-t border-line py-2 pr-4 pl-3 md:px-0 lg:gap-3.5">
      <span
        className={cn(
          'w-[18px] shrink-0 text-center text-[15px] font-bold tabular-nums lg:w-5',
          rank <= 3 ? 'text-ink' : 'text-ink-2'
        )}
      >
        {rank}
      </span>

      {/* 이수구분 코드 블록: 흰 면 · 1px Line strong · 둥글기 6 · 8px 색 점 + 2글자 (전체 이름은 title · 보조기기) */}
      <span
        title={categoryName}
        className="inline-flex h-6 shrink-0 items-center gap-[5px] rounded-[6px] border border-line-strong bg-surface px-[7px] text-[12px] font-semibold whitespace-nowrap text-ink-2"
      >
        <CategoryDot category={category} />
        <span aria-hidden="true">{CATEGORY_CODES[category]}</span>
        <span className="sr-only">{categoryName}</span>
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-[1_1_200px] lg:gap-0.5">
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <span className="min-w-0 truncate text-[15px] leading-5 font-semibold text-ink" title={course.name}>
            {course.name}
          </span>
          <span className="shrink-0 text-[14px] font-bold text-ink lg:hidden">
            {percent}%<span className="max-md:sr-only"> {count}</span>
          </span>
        </div>
        <span className="sr-only text-[12px] leading-4 text-ink-2 lg:not-sr-only">
          {course.code} · {course.credits}학점
        </span>
        <div aria-hidden="true" className="h-1.5 overflow-hidden rounded-[3px] bg-line lg:hidden">
          <div className="h-full rounded-[3px] bg-accent" style={{ width: barWidth(course.percentage) }} />
        </div>
      </div>

      <div aria-hidden="true" className="hidden h-2 min-w-0 overflow-hidden rounded-[4px] bg-line lg:block lg:flex-[2_1_160px]">
        <div className="h-full rounded-[4px] bg-accent" style={{ width: barWidth(course.percentage) }} />
      </div>

      <span className="hidden shrink-0 text-right text-[15px] font-bold text-ink lg:block lg:w-[118px]">
        {percent}% {count}
      </span>
    </li>
  );
}

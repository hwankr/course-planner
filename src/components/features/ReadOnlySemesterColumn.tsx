'use client';

import { useState } from 'react';
import {
  CATEGORY_CODES,
  CATEGORY_INK_TEXT_CLASS,
  CATEGORY_NAMES,
  CategoryDot,
  resolveCategory,
} from '@/components/ui';
import { cn } from '@/lib/utils';

interface ReadOnlySemesterColumnProps {
  semester: {
    year: number;
    term: string;
    courses: Array<{
      code: string;
      name: string;
      credits: number;
      category?: string;
    }>;
  };
  compact?: boolean;
}

/**
 * 다른 사람 계획 보기용 학기 (조작 없음). 수강 계획 화면의 학기 패널 · 과목 블록/행과 같은 모양을 같은 공용 조각
 * (CategoryDot · 이수구분 약어 글자색)으로 조립한다.
 * - md 이상: Main 학기 패널 — 머리 "1학기" 14/20 + "N학점" 12/16, 과목 블록(흰 바탕 · 둥글기 8 · 2학점 48 / 그 밖 66,
 *   이름 13/16 600 · 3학점 이상 2줄, "● 약어 · 학점")
 * - md 미만: Mobile 과목 행 — 머리 "N학년 1학기" 16/24 + "N학점 · N과목", 행 최소 56 · 둥글기 10, 이름 15/20 600,
 *   "● 약어 코드 · N학점"
 * 익명 계획에는 수강 상태가 없어서(서버가 보내지 않음) 상태 테두리 · 글리프 대신 상태를 뜻하지 않는 1px Line strong 테두리를 쓴다.
 */
export function ReadOnlySemesterColumn({ semester, compact = false }: ReadOnlySemesterColumnProps) {
  const [isExpanded, setIsExpanded] = useState(!compact);
  const termLabel = semester.term === 'spring' ? '1학기' : '2학기';
  const total = semester.courses.reduce((sum, c) => sum + c.credits, 0);
  const count = semester.courses.length;

  const headingText = (
    <span className="flex min-w-0 flex-col gap-px">
      <span className="text-[16px] leading-6 font-bold text-ink md:text-[14px] md:leading-5">
        <span className="md:sr-only">{semester.year}학년 </span>
        {termLabel}
      </span>
      <span className="truncate text-[12px] leading-4 font-normal text-ink-2 md:font-medium">
        {total}학점<span className="md:sr-only"> · {count}과목</span>
      </span>
    </span>
  );
  const headingClass = 'm-0 flex min-h-12 items-center justify-between gap-3 px-1 text-left md:min-h-[46px] md:px-1.5 md:py-1';

  return (
    <div className="flex min-w-0 flex-col gap-1.5 md:gap-1 md:rounded-[11px] md:p-[3px]">
      {compact ? (
        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          aria-expanded={isExpanded}
          className={cn(headingClass, 'w-full cursor-pointer rounded-[8px] hover:bg-fill')}
        >
          {headingText}
          <span className="shrink-0 text-[12px] font-semibold text-ink-2">{isExpanded ? '접기' : '펼치기'}</span>
        </button>
      ) : (
        <h4 className={headingClass}>{headingText}</h4>
      )}

      {isExpanded && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 md:gap-1">
          {semester.courses.map((course, idx) => {
            const category = resolveCategory(course.category);
            const categoryName = CATEGORY_NAMES[category];
            const tip = [course.name, categoryName, course.code, `${course.credits}학점`].join(' · ');
            return (
              <li
                key={`${course.code}-${idx}`}
                title={tip}
                className={cn(
                  'flex min-h-14 min-w-0 flex-col justify-center gap-0.5 rounded-[10px] border border-line-strong bg-surface px-3 py-2',
                  'md:justify-between md:gap-[3px] md:rounded-[8px] md:px-1.5 md:pt-1.5 md:pb-[5px]',
                  course.credits === 2 ? 'md:min-h-12' : 'md:min-h-[66px]'
                )}
              >
                <span
                  className={cn(
                    'truncate text-[15px] leading-5 font-semibold text-ink',
                    'md:text-[13px] md:leading-4 md:tracking-[-0.03em] md:break-all md:whitespace-normal',
                    course.credits >= 3 ? 'md:line-clamp-2' : 'md:line-clamp-1'
                  )}
                >
                  {course.name}
                </span>
                <span className="flex min-w-0 items-center gap-1 text-[12px] leading-4 font-normal text-ink-2 md:font-medium md:leading-[14px]">
                  <span className="inline-flex shrink-0 items-center gap-[5px] whitespace-nowrap">
                    <CategoryDot category={category} />
                    <span aria-hidden="true" className={cn('font-bold', CATEGORY_INK_TEXT_CLASS[category])}>
                      {CATEGORY_CODES[category]}
                    </span>
                    <span className="sr-only">{categoryName}</span>
                  </span>
                  <span className="min-w-0 truncate">
                    <span className="md:sr-only">{course.code} </span>· {course.credits}
                    <span className="md:sr-only">학점</span>
                  </span>
                </span>
              </li>
            );
          })}
          {count === 0 && (
            <li className="flex min-h-11 items-center px-1 text-[14px] text-ink-2 md:min-h-[46px] md:px-1.5 md:text-[12px] md:leading-4">
              과목이 없어요
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

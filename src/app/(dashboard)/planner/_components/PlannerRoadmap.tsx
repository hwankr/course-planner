'use client';

import { forwardRef } from 'react';
import { Plus } from 'lucide-react';
import { SemesterColumn } from '@/components/features/SemesterColumn';
import { COURSE_STATE_CLASS } from '@/components/features/CourseCard';
import { focusTarget } from '@/components/features/PlannerDialog';
import { CATEGORY_CODES, CATEGORY_NAMES, CATEGORY_ORDER, CategoryDot, FilterChip } from '@/components/ui';
import { usePlanStore } from '@/stores/planStore';
import { cn } from '@/lib/utils';
import type { Term } from '@/types';
import {
  MAX_YEAR,
  TERMS,
  getDisplayYears,
  getEmptySlotKind,
  getYearMeta,
  sameSlot,
  semesterTitle,
  termLabel,
  type CourseStatus,
  type RoadmapSemester,
  type SemesterSlot,
} from '../_lib/roadmap';

// Main(≥1024) · 태블릿(768–1023) 로드맵: 학년 열(위 2px 선 머리) 안에 1·2학기 패널 두 칸.
// 학기 패널은 SemesterColumn(roadmap), 아직 없는 학기는 '추가' 점선 칸(다음 학기·중간 빈 학기) 또는 자리 표시(그 뒤).

interface PlannerRoadmapProps {
  semesters: RoadmapSemester[];
  focusedSemester: SemesterSlot | null;
  yearFilter: number | null;
  onYearFilterChange: (year: number | null) => void;
  onFocusSemester: (year: number, term: Term) => void;
  onRemoveCourse: (year: number, term: Term, courseId: string) => void;
  onDeleteSemester: (year: number, term: Term) => void;
  onClearSemester: (year: number, term: Term) => void;
  onStatusChange: (courseId: string, status: CourseStatus) => void;
  /** 빈 학기 칸의 '추가' — 학기 추가 대화상자를 그 학기로 연다 */
  onAddSlot: (slot: SemesterSlot) => void;
  /** 보이는 칸에 '추가'가 없는데 추가할 학기가 남았을 때(예: 두 학기가 다 있는 학년 필터) 필터 옆 '학기 추가' */
  onAddSemester?: () => void;
  /** 아직 학기가 하나도 없을 때의 안내 (빈 계획) */
  emptyNotice?: React.ReactNode;
}

const STATUS_LEGEND: Array<{ status: CourseStatus; label: string }> = [
  { status: 'completed', label: '이수' },
  { status: 'enrolled', label: '수강중' },
  { status: 'planned', label: '예정' },
  { status: 'failed', label: '재수강' },
];

export const PlannerRoadmap = forwardRef<HTMLElement, PlannerRoadmapProps>(function PlannerRoadmap(
  {
    semesters,
    focusedSemester,
    yearFilter,
    onYearFilterChange,
    onFocusSemester,
    onRemoveCourse,
    onDeleteSemester,
    onClearSemester,
    onStatusChange,
    onAddSlot,
    onAddSemester,
    emptyNotice,
  },
  ref
) {
  const isExporting = usePlanStore((s) => s.isExporting);
  const plannedYears = Array.from(new Set(semesters.map((s) => s.year))).sort((a, b) => a - b);
  const tabs: Array<number | null> = [null, ...plannedYears];
  const years = yearFilter ? [yearFilter] : getDisplayYears(semesters);
  const hasSemester = (year: number, term: Term) => semesters.some((s) => s.year === year && s.term === term);
  // 보이는 학년 열에 빈 칸 '추가'가 하나도 없고, 1–6학년 중 추가할 학기가 남았으면 필터 옆에 '학기 추가'를 둔다
  const hasVisibleAddSlot = years.some((year) =>
    TERMS.some((term) => !hasSemester(year, term) && getEmptySlotKind({ year, term }, semesters) === 'add')
  );
  const hasAddableSemester = Array.from({ length: MAX_YEAR }, (_, i) => i + 1).some((year) =>
    TERMS.some((term) => !hasSemester(year, term))
  );
  const showAddSemester = !!onAddSemester && !hasVisibleAddSlot && hasAddableSemester;

  return (
    <section
      ref={ref}
      aria-label="학기별 계획"
      // 대화상자가 닫힌 뒤 돌려줄 곳이 없을 때의 시작점 (PlannerDialog 포커스 복귀의 안전망)
      data-focus-start
      // ≥1024 가로 배치에서 남는 폭을 모두 차지한다(디자인 flex: 999 1 560px). 내보내기 캡처 중 과목 리스트가 숨어도 캡처 루트 폭을 채운다.
      className="flex min-w-0 flex-col gap-[18px] bg-surface px-7 pt-[22px] pb-9 lg:flex-1"
    >
      {/* 학년 필터 + 조작 안내 */}
      <div data-export-ignore className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        {(plannedYears.length > 0 || showAddSemester) && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
            {plannedYears.length > 0 && (
              <div role="group" aria-label="학년 필터" className="inline-flex flex-wrap gap-1">
                {tabs.map((y) => (
                  <FilterChip key={y ?? 'all'} active={yearFilter === y} onClick={() => onYearFilterChange(y)}>
                    {y ? `${y}학년` : '전체'}
                  </FilterChip>
                ))}
              </div>
            )}
            {showAddSemester && (
              // 빈 칸 '추가'와 같은 점선 · Accent 글자 (높이는 필터 칩과 같은 34px)
              <button
                type="button"
                onClick={onAddSemester}
                {...focusTarget('add-semester')}
                className="inline-flex h-[34px] shrink-0 cursor-pointer items-center gap-1 rounded-[8px] border-[1.5px] border-dashed border-control px-3 text-[13px] font-semibold text-accent hover:bg-fill hover:text-accent-hover"
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.25} />
                학기 추가
              </button>
            )}
          </div>
        )}
        <span className="text-[13px] leading-[18px] text-ink-2">학기 이름을 누르면 선택, 과목 블록을 누르면 예정 ↔ 이수</span>
      </div>

      {emptyNotice}

      {/* 학년 열 */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-6">
        {years.map((year) => {
          const yearSemesters = semesters.filter((s) => s.year === year);
          const started = yearSemesters.length > 0;
          return (
            <div
              key={year}
              className={cn(
                'flex min-w-0 flex-col gap-1.5',
                started || years.length === 1 ? 'flex-[1_1_196px]' : 'flex-[0.62_1_128px]'
              )}
            >
              <div
                className={cn(
                  'flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b-2 pb-2',
                  started ? 'border-ink' : 'border-line-strong'
                )}
              >
                <h2
                  className={cn(
                    'm-0 text-[17px] leading-6 font-bold tracking-[-0.02em]',
                    started ? 'text-ink' : 'text-ink-2'
                  )}
                >
                  {year}학년
                </h2>
                <span className="text-[12px] leading-4 text-ink-2">{getYearMeta(yearSemesters)}</span>
              </div>
              <div className="grid grid-cols-2 items-start gap-1">
                {TERMS.map((term) => {
                  const semester = yearSemesters.find((s) => s.term === term);
                  if (semester) {
                    return (
                      <SemesterColumn
                        key={term}
                        variant="roadmap"
                        semester={semester}
                        isFocused={sameSlot(focusedSemester, semester)}
                        onFocus={() => onFocusSemester(semester.year, semester.term)}
                        onRemoveCourse={(courseId) => onRemoveCourse(semester.year, semester.term, courseId)}
                        onDelete={() => onDeleteSemester(semester.year, semester.term)}
                        onClear={() => onClearSemester(semester.year, semester.term)}
                        onStatusChange={onStatusChange}
                      />
                    );
                  }
                  const slot = { year, term };
                  const kind = isExporting ? 'later' : getEmptySlotKind(slot, semesters);
                  return kind === 'add' ? (
                    <button
                      key={term}
                      type="button"
                      onClick={() => onAddSlot(slot)}
                      aria-label={`${semesterTitle(year, term)} 추가`}
                      {...focusTarget('add-semester', slot)}
                      className="flex min-h-[168px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-dashed border-control px-1 py-2 text-[13px] leading-[18px] font-semibold text-accent hover:bg-fill hover:text-accent-hover"
                    >
                      <span>{termLabel(term)}</span>
                      <span>추가</span>
                    </button>
                  ) : (
                    <div
                      key={term}
                      className="min-h-[168px] min-w-0 rounded-[10px] border-[1.5px] border-dashed border-line-strong px-1.5 py-2.5 text-center text-[13px] leading-[18px] font-semibold text-ink-2"
                    >
                      <span className="sr-only">{year}학년 </span>
                      {termLabel(term)}
                      <span className="sr-only">, 아직 추가하지 않은 학기</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* 범례: 이수구분 색 · 상태 표시 */}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-t border-line pt-3.5">
        <ul aria-label="이수구분 색" className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 p-0">
          {CATEGORY_ORDER.map((category) => (
            <li key={category} className="inline-flex items-center gap-1.5 text-[12px] leading-4 text-ink-2">
              <CategoryDot category={category} />
              <span className="font-bold text-ink">{CATEGORY_CODES[category]}</span>
              {CATEGORY_NAMES[category]}
            </li>
          ))}
        </ul>
        <ul aria-label="상태 표시" className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 p-0">
          {STATUS_LEGEND.map(({ status, label }) => (
            <li key={status} className="inline-flex items-center gap-1.5 text-[12px] leading-4 text-ink-2">
              <span aria-hidden="true" className={cn('h-3 w-5 rounded-[4px] bg-surface', COURSE_STATE_CLASS[status].box)} />
              {label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
});

'use client';

import { forwardRef } from 'react';
import { Plus } from 'lucide-react';
import { SemesterColumn } from '@/components/features/SemesterColumn';
import { COURSE_STATE_CLASS } from '@/components/features/CourseCard';
import { focusTarget } from '@/components/features/PlannerDialog';
import { CATEGORY_CODES, CATEGORY_NAMES, CATEGORY_ORDER, CategoryDot, FilterChip, STATUS_LABELS, StatusGlyph } from '@/components/ui';
import { usePlanStore } from '@/stores/planStore';
import { semesterPosition } from '@/lib/currentSemester';
import { cn } from '@/lib/utils';
import type { Grade } from '@/lib/grades';
import type { CurrentSemester, Term } from '@/types';
import {
  TERMS,
  getAddableSlots,
  getDisplayYears,
  getYearMeta,
  isBaseSlot,
  sameSlot,
  semesterTitle,
  termLabel,
  yearHasCourses,
  type CourseStatus,
  type RoadmapSemester,
  type SemesterSlot,
} from '../_lib/roadmap';

// Main(≥1024) · 태블릿(768–1023) 로드맵: 학년 열(위 2px 선 머리) 안에 1·2학기 패널 두 칸. 학년 열은 한 행에 둘씩(같은 폭).
// 학기 패널은 SemesterColumn(roadmap). 1–4학년의 1·2학기(기본 학기)는 계획에 없어도 빈 학기 패널로 그린다(semesters 에 채워져 온다).
// 5·6학년은 학기 추가로 넣은 학기가 있을 때만 열이 생기고, 그 학년의 없는 학기는 '추가' 점선 칸(내보내기에서는 자리 표시)이다.

interface PlannerRoadmapProps {
  /** 화면에 그릴 학기 — 계획의 학기 + 빈 기본 학기(withBaseSemesters) */
  semesters: RoadmapSemester[];
  focusedSemester: SemesterSlot | null;
  yearFilter: number | null;
  onYearFilterChange: (year: number | null) => void;
  onFocusSemester: (year: number, term: Term) => void;
  onRemoveCourse: (year: number, term: Term, courseId: string) => void;
  /** 학기 삭제 — 5·6학년 학기만 (1–4학년 기본 학기는 삭제가 없다) */
  onDeleteSemester: (year: number, term: Term) => void;
  onClearSemester: (year: number, term: Term) => void;
  /** 지난 학기 과목의 상태 · 성적, 수강 중인 학기 과목의 성적 변경 (성적 null = 지움) */
  onStatusChange: (courseId: string, status: CourseStatus, grade?: Grade | null) => void;
  /** 수강 중인 학기 — 정해진 계획에서만. 학기 머리의 이수 / 수강중 / 예정 표시와 지난 · 수강 중인 학기 과목의 상태 칩을 정한다 */
  currentSemester?: CurrentSemester | null;
  /** 도구 줄 오른쪽의 '수강 중인 학기' 라벨 + 드롭다운 (정해진 계획에서만 page 가 준다) */
  currentSemesterControl?: React.ReactNode;
  /** 5·6학년 열의 빈 학기 칸 '추가' — 학기 추가 대화상자를 그 학기로 연다 */
  onAddSlot: (slot: SemesterSlot) => void;
  /** 필터 옆 '학기 추가' — 5·6학년 중 넣을 수 있는 학기가 남아 있는 동안 늘 보인다 */
  onAddSemester?: () => void;
  /** 과목이 하나도 없을 때의 시작 안내 */
  emptyNotice?: React.ReactNode;
}

/** 범례 순서: ✓ 이수 · ◐ 수강중 · ○ 예정 · ✕ 미이수 */
const STATUS_LEGEND: CourseStatus[] = ['completed', 'enrolled', 'planned', 'failed'];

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
    currentSemester = null,
    currentSemesterControl,
    onAddSlot,
    onAddSemester,
    emptyNotice,
  },
  ref
) {
  const isExporting = usePlanStore((s) => s.isExporting);
  const displayYears = getDisplayYears(semesters);
  const tabs: Array<number | null> = [null, ...displayYears];
  const years = yearFilter ? [yearFilter] : displayYears;
  const showAddSemester = !!onAddSemester && getAddableSlots(semesters).length > 0;

  return (
    <section
      ref={ref}
      aria-label="학기별 계획"
      // 대화상자가 닫힌 뒤 돌려줄 곳이 없을 때의 시작점 (PlannerDialog 포커스 복귀의 안전망)
      data-focus-start
      // ≥1024 가로 배치에서 남는 폭을 모두 차지한다(디자인 flex: 999 1 560px). 내보내기 캡처 중 과목 리스트가 숨어도 캡처 루트 폭을 채운다.
      className="flex min-w-0 flex-col gap-[18px] bg-surface px-7 pt-[22px] pb-9 lg:flex-1"
    >
      {/* 학년 필터 + 학기 추가 · 수강 중인 학기 */}
      <div data-export-ignore className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
          <div role="group" aria-label="학년 필터" className="inline-flex flex-wrap gap-1">
            {tabs.map((y) => (
              <FilterChip key={y ?? 'all'} active={yearFilter === y} onClick={() => onYearFilterChange(y)}>
                {y ? `${y}학년` : '전체'}
              </FilterChip>
            ))}
          </div>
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
        {currentSemesterControl}
      </div>

      {emptyNotice}

      {/* 학년 열: '전체'는 한 행에 두 학년(같은 폭 두 칸 — 1·2학년 / 3·4학년 / 5·6학년, 홀수면 마지막 학년은 왼쪽 한 칸),
          학년 필터로 한 학년을 고르면 그 학년만 전체 폭. 문서 순서가 화면 순서(1행 → 2행)와 같다.
          학년 하나는 바깥 그리드의 두 행(학년 머리 · 학기 칸)을 차지하고 그 행을 같이 쓴다(subgrid) — 한 행의 두 학년은
          머리 높이가 같아져(요약이 긴 쪽에 맞춤) 밑줄과 학기 칸 시작이 맞는다. 머리와 학기 칸 사이는 학년 안의 행 간격(6px)이
          바깥 행 간격(24px)을 대신한다. subgrid 를 모르는 브라우저에서는 학년마다 머리 · 학기 두 행의 그리드(학년끼리 맞추지 않는 배치)가 된다. */}
      <div className={cn('grid items-start gap-x-3 gap-y-6', yearFilter ? 'grid-cols-1' : 'grid-cols-2')}>
        {years.map((year) => {
          const yearSemesters = semesters.filter((s) => s.year === year);
          const started = yearHasCourses(yearSemesters);
          return (
            <div key={year} className="row-span-2 grid min-w-0 grid-cols-1 grid-rows-subgrid gap-y-1.5">
              {/* 머리는 행 높이까지 늘고(밑줄은 아래 끝) 글은 위에 붙는다 */}
              <div
                className={cn(
                  'flex flex-wrap content-start items-baseline gap-x-2 gap-y-1 border-b-2 pb-2',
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
              {/* 학기 칸은 늘이지 않는다(한 행에서 과목이 적은 쪽은 지금처럼 짧다) */}
              <div className="grid grid-cols-2 items-start gap-1 self-start">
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
                        onDelete={isBaseSlot(semester) ? undefined : () => onDeleteSemester(semester.year, semester.term)}
                        onClear={() => onClearSemester(semester.year, semester.term)}
                        onStatusChange={onStatusChange}
                        position={semesterPosition(semester, currentSemester)}
                      />
                    );
                  }
                  // 5·6학년 열의 없는 학기: '추가' (내보내기 결과물에는 조작 대신 자리 표시)
                  const slot = { year, term };
                  return !isExporting ? (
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

      {/* 범례: 이수구분 색 · 상태 표시. 학년 열 바로 아래에 둔다 — 아래 끝에 붙이면(mt-auto) 옆 과목 리스트가 더 길 때
          그 높이(보기 전환 · 검색 결과 수)에 따라 범례가 오르내린다.
          내보내기 캡처(html-to-image)는 계산된 폭을 그대로 옮겨 그리므로, 항목 폭에 꼭 맞춘 목록은 결과물에서 마지막 항목이
          다음 줄로 밀려 아래 목록과 겹친다. 캡처 중에는 목록 안에서 줄을 바꾸지 않는다(캡처 폭 ≥768 에서 한 줄에 들어간다). */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 border-t border-line pt-3.5">
        <ul
          aria-label="이수구분 색"
          className={cn('m-0 flex list-none gap-x-3.5 gap-y-1.5 p-0', isExporting ? 'flex-nowrap' : 'flex-wrap')}
        >
          {CATEGORY_ORDER.map((category) => (
            <li key={category} className="inline-flex items-center gap-1.5 text-[12px] leading-4 text-ink-2">
              <CategoryDot category={category} />
              <span className="font-bold text-ink">{CATEGORY_CODES[category]}</span>
              {CATEGORY_NAMES[category]}
            </li>
          ))}
        </ul>
        <ul
          aria-label="상태 표시"
          className={cn('m-0 flex list-none gap-x-3.5 gap-y-1.5 p-0', isExporting ? 'flex-nowrap' : 'flex-wrap')}
        >
          {STATUS_LEGEND.map((status) => (
            <li
              key={status}
              className={cn('inline-flex items-center gap-[5px] text-[12px] leading-4 text-ink-2', COURSE_STATE_CLASS[status].status)}
            >
              <StatusGlyph status={status} className="h-3 w-3" />
              {STATUS_LABELS[status]}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
});

'use client';

import { forwardRef } from 'react';
import { Plus } from 'lucide-react';
import { SemesterColumn, SemesterMenu } from '@/components/features/SemesterColumn';
import { focusTarget } from '@/components/features/PlannerDialog';
import { Button, SegmentedControl } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { Term } from '@/types';
import {
  TERMS,
  getAddableSlots,
  getDisplayYears,
  getSemesterState,
  getYearMeta,
  isBaseSlot,
  sameSlot,
  semesterTitle,
  sumCredits,
  termLabel,
  yearHasCourses,
  type CourseStatus,
  type RoadmapSemester,
  type SemesterSlot,
} from '../_lib/roadmap';

// Mobile(<768) 수강 계획: 학년 4칸(+5·6학년) 세그먼트 → 학기 제목·메타 + 1/2학기 세그먼트 → 과목 행.
// 과목 행을 누르면 상태가 바뀌고(이수 ↔ 예정), '과목 추가'는 과목 리스트 바텀 시트를 연다.
// 1–4학년의 1·2학기(기본 학기)는 계획에 없어도 빈 학기로 보인다(semesters 에 채워져 온다). 삭제는 5·6학년 학기만.

interface SemesterHandlers {
  onRemoveCourse: (year: number, term: Term, courseId: string) => void;
  /** 학기 삭제 — 5·6학년 학기만 */
  onDeleteSemester: (year: number, term: Term) => void;
  onClearSemester: (year: number, term: Term) => void;
  onStatusChange: (courseId: string, status: CourseStatus) => void;
}

interface MobileSemesterViewProps extends SemesterHandlers {
  /** 화면에 그릴 학기 — 계획의 학기 + 빈 기본 학기(withBaseSemesters) */
  semesters: RoadmapSemester[];
  /** 지금 보고 있는 학기 칸 (계획에 없을 수도 있다) */
  view: SemesterSlot;
  onViewChange: (slot: SemesterSlot) => void;
  /** '과목 추가' — 과목 리스트 시트를 연다 (트리거 ref 로 닫힐 때 포커스를 돌려받는다) */
  onOpenCatalog: () => void;
  catalogTriggerRef: React.Ref<HTMLButtonElement>;
  /** 아직 없는 5·6학년 학기 추가 — 학기 추가 대화상자를 그 학기로 연다 */
  onAddSlot: (slot: SemesterSlot) => void;
}

export const MobileSemesterView = forwardRef<HTMLElement, MobileSemesterViewProps>(function MobileSemesterView(
  {
    semesters,
    view,
    onViewChange,
    onOpenCatalog,
    catalogTriggerRef,
    onAddSlot,
    onRemoveCourse,
    onDeleteSemester,
    onClearSemester,
    onStatusChange,
  },
  ref
) {
  const semester = semesters.find((s) => sameSlot(s, view));
  const title = semesterTitle(view.year, view.term);
  // 학년 세그먼트는 화면의 학년 목록으로만 만든다 — 보던 학년이 사라지면 화면이 기본 학기로 옮긴다(page.tsx)
  const years = getDisplayYears(semesters);

  const state = semester ? getSemesterState(semester.courses) : null;
  const meta = semester
    ? [`${sumCredits(semester.courses)}학점`, `${semester.courses.length}과목`, state].filter(Boolean).join(' · ')
    : '아직 추가하지 않은 학기';

  return (
    // data-focus-start: 대화상자가 닫힌 뒤 돌려줄 곳이 없을 때의 시작점 (PlannerDialog 포커스 복귀의 안전망)
    <section ref={ref} aria-labelledby="m-sem-title" data-focus-start className="flex flex-col">
      <div className="flex flex-col gap-3 px-4 pt-3">
        <SegmentedControl
          aria-label="학년 선택"
          options={years.map((y) => ({ value: y, label: `${y}학년` }))}
          value={view.year}
          onChange={(year) => onViewChange({ year, term: view.term })}
          fullWidth
        />
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-px">
            <h2 id="m-sem-title" className="m-0 text-[18px] leading-6 font-bold tracking-[-0.02em] text-ink">
              {title}
            </h2>
            <span className="truncate text-[12px] leading-4 text-ink-2">{meta}</span>
          </div>
          <SegmentedControl
            aria-label="학기 전환"
            options={TERMS.map((term) => ({ value: term, label: termLabel(term) }))}
            value={view.term}
            onChange={(term) => onViewChange({ year: view.year, term })}
            className="shrink-0"
            optionClassName="w-[66px]"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5 px-4 pt-2.5 pb-3.5">
        {semester ? (
          <>
            <SemesterColumn
              variant="list"
              showHeader={false}
              semester={semester}
              isFocused
              onRemoveCourse={(courseId) => onRemoveCourse(semester.year, semester.term, courseId)}
              onStatusChange={onStatusChange}
            />
            <button
              ref={catalogTriggerRef}
              type="button"
              onClick={onOpenCatalog}
              aria-haspopup="dialog"
              {...focusTarget('semester-add-course', semester)}
              className="flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-dashed border-accent bg-surface px-3 text-[15px] font-semibold text-accent hover:bg-accent-tint"
            >
              <Plus aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
              과목 추가
            </button>
            <SemesterMenu
              title={title}
              slot={{ year: semester.year, term: semester.term }}
              courseCount={semester.courses.length}
              onClear={() => onClearSemester(semester.year, semester.term)}
              onDelete={isBaseSlot(semester) ? undefined : () => onDeleteSemester(semester.year, semester.term)}
              presentation="inline"
            />
          </>
        ) : (
          <div className="flex flex-col items-start gap-3 pt-5">
            <p className="m-0 text-[14px] leading-5 text-ink-2">아직 추가하지 않은 학기예요.</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => onAddSlot(view)}
              {...focusTarget('add-semester', view)}
              className="min-h-12 pr-4 pl-3 text-[15px]"
            >
              <Plus aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
              {title} 추가
            </Button>
          </div>
        )}
      </div>
    </section>
  );
});

interface MobileAllSemestersProps extends SemesterHandlers {
  /** 화면에 그릴 학기 — 계획의 학기 + 빈 기본 학기(withBaseSemesters) */
  semesters: RoadmapSemester[];
  focusedSemester: SemesterSlot | null;
  /** 학기 머리를 누르면 그 학기 화면으로 */
  onPickSemester: (slot: SemesterSlot) => void;
  /** '학기 추가' — 5·6학년 중 넣을 수 있는 학기가 남아 있는 동안 보인다 */
  onAddSemester: () => void;
}

/** 전체 학기 목록 (모바일): 학년별로 학기 패널을 세로로 쌓는다 — 과목을 길게 눌러 다른 학기로 옮길 수 있다 */
export const MobileAllSemesters = forwardRef<HTMLElement, MobileAllSemestersProps>(function MobileAllSemesters(
  { semesters, focusedSemester, onPickSemester, onAddSemester, onRemoveCourse, onDeleteSemester, onClearSemester, onStatusChange },
  ref
) {
  const years = Array.from(new Set(semesters.map((s) => s.year))).sort((a, b) => a - b);
  const order = (term: Term) => (term === 'spring' ? 0 : 1);
  const canAddSemester = getAddableSlots(semesters).length > 0;

  return (
    <section ref={ref} aria-labelledby="m-all-title" data-focus-start className="flex flex-col gap-5 px-4 pt-3 pb-3.5">
      <div className="flex flex-col gap-0.5">
        <h2 id="m-all-title" className="m-0 text-[18px] leading-6 font-bold tracking-[-0.02em] text-ink">
          전체 학기
        </h2>
        <p className="m-0 text-[13px] leading-[18px] text-ink-2">
          학기 이름을 누르면 그 학기로 가요. 과목을 길게 눌러 다른 학기로 옮길 수 있어요.
        </p>
      </div>

      {years.map((year) => {
        const yearSemesters = semesters.filter((s) => s.year === year).sort((a, b) => order(a.term) - order(b.term));
        // 과목이 하나도 없는 학년은 로드맵처럼 흐린 머리
        const started = yearHasCourses(yearSemesters);
        return (
          <div key={year} className="flex flex-col gap-3">
            <div
              className={cn(
                'flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b-2 pb-2',
                started ? 'border-ink' : 'border-line-strong'
              )}
            >
              <h3 className={cn('m-0 text-[17px] leading-6 font-bold tracking-[-0.02em]', started ? 'text-ink' : 'text-ink-2')}>
                {year}학년
              </h3>
              <span className="text-[12px] leading-4 text-ink-2">{getYearMeta(yearSemesters)}</span>
            </div>
            {yearSemesters.map((semester) => (
              <SemesterColumn
                key={semester.term}
                variant="list"
                semester={semester}
                isFocused={sameSlot(focusedSemester, semester)}
                onFocus={() => onPickSemester({ year: semester.year, term: semester.term })}
                onRemoveCourse={(courseId) => onRemoveCourse(semester.year, semester.term, courseId)}
                onDelete={isBaseSlot(semester) ? undefined : () => onDeleteSemester(semester.year, semester.term)}
                onClear={() => onClearSemester(semester.year, semester.term)}
                onStatusChange={onStatusChange}
              />
            ))}
          </div>
        );
      })}

      {canAddSemester && (
        <Button
          type="button"
          variant="outline"
          onClick={onAddSemester}
          {...focusTarget('add-semester')}
          className="min-h-12 self-start pr-4 pl-3 text-[15px]"
        >
          <Plus aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
          학기 추가
        </Button>
      )}
    </section>
  );
});

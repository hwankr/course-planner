'use client';

import { forwardRef } from 'react';
import { Plus } from 'lucide-react';
import { GPA_HEAD, GpaTail, SemesterColumn, SemesterMenu } from '@/components/features/SemesterColumn';
import { SemesterPositionPill } from '@/components/features/CurrentSemesterPicker';
import { focusTarget } from '@/components/features/PlannerDialog';
import { Button, SegmentedControl } from '@/components/ui';
import { semesterPosition } from '@/lib/currentSemester';
import { semesterGpaText, type Grade } from '@/lib/grades';
import { cn } from '@/lib/utils';
import type { CurrentSemester, Term } from '@/types';
import {
  TERMS,
  getAddableSlots,
  getDisplayYears,
  getSemesterState,
  getYearMeta,
  isBaseSlot,
  sameSlot,
  semesterTitle,
  sumEarnableCredits,
  termLabel,
  yearHasCourses,
  type CourseStatus,
  type RoadmapSemester,
  type SemesterSlot,
} from '../_lib/roadmap';

// Mobile(<768) 수강 계획: 학년 4칸(+5·6학년) 세그먼트 → 학기 제목·메타 + 1/2학기 세그먼트 → 과목 행.
// 수강 중인 학기가 정해진 계획이면 학기 제목 아래에 이수 / 수강중 / 예정 표시, 학년 · 학기 버튼에 수강 중인 학기 점이 붙고,
// 지난 학기 과목 행의 상태 칩으로 이수 ↔ 미이수를 고른다. '과목 추가'는 과목 리스트 바텀 시트를 연다.
// 1–4학년의 1·2학기(기본 학기)는 계획에 없어도 빈 학기로 보인다(semesters 에 채워져 온다). 삭제는 5·6학년 학기만.

/**
 * 모바일 선택 학기 머리의 '평점' 낱말: 평점 줄(@container/meta)이 문턱보다 좁으면 화면에서만 숨겨(sr-only) '18학점 · 2.25' 로 줄인다.
 * 읽는 글자에는 남는다. '18학점 · 평점 4.50'(12px, 400) = 91.2 → 92. 320 화면의 표시 옆 줄 = 76.6
 */
const MOBILE_GPA_WORD = '@max-[92px]/meta:sr-only';

interface SemesterHandlers {
  onRemoveCourse: (year: number, term: Term, courseId: string) => void;
  /** 학기 삭제 — 5·6학년 학기만 */
  onDeleteSemester: (year: number, term: Term) => void;
  onClearSemester: (year: number, term: Term) => void;
  /** 지난 학기 과목의 상태 · 성적, 수강 중인 학기 과목의 성적 변경 (성적 null = 지움) */
  onStatusChange: (courseId: string, status: CourseStatus, grade?: Grade | null) => void;
  /** 수강 중인 학기 — 정해진 계획에서만 (학기 표시 · 상태 칩 · 학년/학기 버튼의 점) */
  currentSemester?: CurrentSemester | null;
}

/** 수강 중인 학기 표시 점 (학년 · 학기 전환 버튼의 오른쪽 위) */
function CurrentDot() {
  return <span aria-hidden="true" className="absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full bg-accent" />;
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
    currentSemester = null,
  },
  ref
) {
  const semester = semesters.find((s) => sameSlot(s, view));
  const title = semesterTitle(view.year, view.term);
  // 학년 세그먼트는 화면의 학년 목록으로만 만든다 — 보던 학년이 사라지면 화면이 기본 학기로 옮긴다(page.tsx)
  const years = getDisplayYears(semesters);
  const here = currentSemester?.kind === 'semester' ? currentSemester : null;
  const position = semester ? semesterPosition(semester, currentSemester) : null;

  // 미이수 과목이 있으면 계획을 정했든 안 했든 미이수 과목 수를 덧붙인다 (SemesterColumn 의 semesterStateParts 와 같은 규칙).
  // 정해진 계획: 학기 표시가 상태를 말한다 · 정하지 않은 계획: 과목 상태로 고른 학기 상태 글자('미이수 있음'은 미이수 과목 수가 대신한다)
  const failed = semester ? semester.courses.filter((c) => c.status === 'failed').length : 0;
  const word = semester && !position ? getSemesterState(semester.courses) : null;
  const credits = semester ? `${sumEarnableCredits(semester.courses)}학점` : null;
  const rest = semester
    ? [`${semester.courses.length}과목`, word === '미이수 있음' ? null : word, failed > 0 ? `미이수 ${failed}과목` : null].filter(
        (part): part is string => !!part
      )
    : [];
  const meta = semester ? [credits, ...rest].join(' · ') : '아직 추가하지 않은 학기';
  // 성적을 넣은 과목이 있으면 학점 바로 뒤에 학기 평점 (SemesterColumn 학기 머리와 같은 글자 · 순서: 학점 · 평점 · 과목 수 · 상태 글자 · 미이수).
  // '학점 · 평점'은 줄지 않고 뒤만 줄거나 숨는다(GPA_HEAD). 줄 상자 폭(@container/meta)이 MOBILE_GPA_WORD 보다 좁으면 '평점' 낱말은 화면에서만 숨긴다
  const gpa = semester ? semesterGpaText(semester.courses) : null;
  const gpaLine = (g: NonNullable<typeof gpa>, extra?: string) => (
    <span className={cn(GPA_HEAD.line, '@container/meta text-ink-2', extra)}>
      <span className={GPA_HEAD.front}>
        {credits} · <span className={MOBILE_GPA_WORD}>{g.label} </span>
        {g.value}
      </span>
      <GpaTail parts={rest} className={cn(GPA_HEAD.tail, GPA_HEAD.tailMin.list)} />
    </span>
  );

  return (
    // data-focus-start: 대화상자가 닫힌 뒤 돌려줄 곳이 없을 때의 시작점 (PlannerDialog 포커스 복귀의 안전망)
    <section ref={ref} aria-labelledby="m-sem-title" data-focus-start className="flex flex-col">
      <div className="flex flex-col gap-3 px-4 pt-3">
        <SegmentedControl
          aria-label="학년 선택"
          options={years.map((y) =>
            here?.year === y
              ? {
                  value: y,
                  label: (
                    <>
                      {y}학년
                      <CurrentDot />
                    </>
                  ),
                  ariaLabel: `${y}학년, 수강 중인 학기`,
                }
              : { value: y, label: `${y}학년` }
          )}
          value={view.year}
          onChange={(year) => onViewChange({ year, term: view.term })}
          fullWidth
        />
        <div className="flex items-center justify-between gap-3">
          {/* 평점 줄은 폭 질의 상자(@container/meta)라 글자 폭을 내세우지 않는다 — 평점이 있으면 이 칸이 남는 폭을 모두 차지한다 */}
          <div className={cn('flex min-w-0 flex-col gap-px', gpa && 'flex-1')}>
            <h2 id="m-sem-title" className="m-0 text-[18px] leading-6 font-bold tracking-[-0.02em] text-ink">
              {title}
            </h2>
            {position ? (
              <span className="flex min-w-0 items-center gap-1.5 pt-0.5">
                <SemesterPositionPill position={position} size="md" />
                {gpa ? gpaLine(gpa, 'min-w-0 flex-1') : <span className="truncate text-[12px] leading-4 text-ink-2">{meta}</span>}
              </span>
            ) : gpa ? (
              gpaLine(gpa)
            ) : (
              <span className="truncate text-[12px] leading-4 text-ink-2">{meta}</span>
            )}
          </div>
          <SegmentedControl
            aria-label="학기 전환"
            options={TERMS.map((term) =>
              here?.year === view.year && here.term === term
                ? {
                    value: term,
                    label: (
                      <>
                        {termLabel(term)}
                        <CurrentDot />
                      </>
                    ),
                    ariaLabel: `${termLabel(term)}, 수강 중인 학기`,
                  }
                : { value: term, label: termLabel(term) }
            )}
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
              position={position}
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
  {
    semesters,
    focusedSemester,
    onPickSemester,
    onAddSemester,
    onRemoveCourse,
    onDeleteSemester,
    onClearSemester,
    onStatusChange,
    currentSemester = null,
  },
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
                position={semesterPosition(semester, currentSemester)}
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

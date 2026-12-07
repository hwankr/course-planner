'use client';

import { useState } from 'react';
import {
  useGraduationRequirement,
  useGraduationProgress,
  useUpsertGraduationRequirement,
  useCreateDefaultGraduationRequirement,
} from '@/hooks/useGraduationRequirements';
import { RequirementForm } from '@/components/features/RequirementForm';
import { PlannerDialog, PlannerDialogHeader, focusSelector, focusTarget } from '@/components/features/PlannerDialog';
import { Button, ProgressBar, ProgressLegend, clampProgressSegments } from '@/components/ui';
import { Check, PenLine } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSession } from 'next-auth/react';
import { useGuestStore } from '@/stores/guestStore';
import { useGuestProfileStore } from '@/stores/guestProfileStore';
import { usePlanStore } from '@/stores/planStore';
import { useGuestPlanStore } from '@/stores/guestPlanStore';
import type { MajorAttributionContext, MajorType } from '@/types';
import { DEFAULT_REQUIREMENT_YEAR } from '@/lib/constants';
import { GPA_LABEL, GPA_MAX, computePlanGpa, formatGpa, type PlanGpaCourse } from '@/lib/grades';
import { effectivePriorTotal, isSemesterCoveredByPrior } from '@/lib/priorCredits';
import {
  resolveGraduationSummaryState,
  retryGraduationSummaryQueries,
} from '@/lib/graduationSummaryState';
import * as Sentry from '@sentry/nextjs';

// ============================================
// View-mode presentational components (v2 — Main 머리 · Mobile 요약)
// ============================================

interface SegmentValues {
  earned: number;
  enrolled?: number;
  planned?: number;
  required: number;
}

function isMet({ earned, required }: SegmentValues) {
  return required > 0 && earned >= required;
}

interface SubTile extends SegmentValues {
  key: string;
  label: string;
  /** 모바일 타일에 쓰는 짧은 이름 */
  shortLabel: string;
  prior?: number;
}

interface TrackTile extends SegmentValues {
  key: string;
  label: string;
  prior: number;
  subs: SubTile[];
}

/** 보조기기용 요건 설명: "전공 72학점 중 이수 54 (기이수 6 포함), 수강중 9, 예정 6, 충족" */
function tileLabel({ label, earned, enrolled = 0, planned = 0, required, prior = 0 }: SegmentValues & { label: string; prior?: number }) {
  const parts = [
    `${label} ${required}학점 중 이수 ${earned}${prior > 0 ? ` (기이수 ${prior} 포함)` : ''}`,
    `수강중 ${enrolled}`,
    `예정 ${planned}`,
  ];
  if (isMet({ earned, required })) parts.push('충족');
  return parts.join(', ');
}

/** 충족 표시 — 체크 + "충족" (Positive) */
function MetMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-0.5 text-[12px] leading-4 font-semibold text-positive">
      <Check aria-hidden="true" className="h-3 w-3" strokeWidth={3} />
      {compact ? <span className="sr-only">충족</span> : '충족'}
    </span>
  );
}

/** 요건 타일 (Main): 위 2px Ink 선, 이름 14/600 · 숫자 22/700, 6px 3단 바, 하위 요건 12/16 + 4px 바 */
function RequirementTile({ tile }: { tile: TrackTile }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 border-t-2 border-ink pt-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 text-[14px] leading-5 font-semibold text-ink">
          <span className="truncate">{tile.label}</span>
          {isMet(tile) && <MetMark />}
        </span>
        <span className="shrink-0 text-[22px] leading-7 font-bold whitespace-nowrap text-ink">
          {tile.earned}
          <span className="text-[13px] font-medium text-ink-2"> / {tile.required}학점</span>
        </span>
      </div>
      <ProgressBar
        tone="accent"
        size="xs"
        completed={tile.earned}
        enrolled={tile.enrolled}
        planned={tile.planned}
        total={tile.required}
        label={tileLabel(tile)}
      />
      {tile.prior > 0 && <span className="text-[12px] leading-4 text-ink-2">기이수 {tile.prior} 포함</span>}
      {tile.subs.map((sub) => (
        <div key={sub.key} className="flex items-center gap-2 text-[12px] leading-4 text-ink-2">
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
            <span>
              {sub.label}
              <span className="ml-[5px] font-bold text-ink">{sub.earned}</span> / {sub.required}
            </span>
            {isMet(sub) && <MetMark compact />}
          </span>
          {/* 하위 요건(전공핵심 등)의 실적 바는 이수 학점만 Accent 한 색으로 채운다(디자인 coreDone / REQ.core).
              수강중·예정 수치는 보조기기용 이름(tileLabel)에 남긴다. */}
          <ProgressBar
            tone="accent"
            size="xxs"
            className="min-w-6 flex-1"
            completed={sub.earned}
            total={sub.required}
            label={tileLabel(sub)}
          />
        </div>
      ))}
    </div>
  );
}

/** 모바일 요건 칸: 이름 12/16 Ink2 · 숫자 15/700, 5px 바, (추가) 하위 요건 한 줄 */
function MobileRequirementTile({ tile }: { tile: TrackTile }) {
  return (
    <div className="flex min-w-0 flex-col gap-[5px]">
      <div className="flex items-baseline justify-between gap-1">
        <span className="inline-flex min-w-0 items-center gap-0.5 text-[12px] leading-4 text-ink-2">
          <span className="truncate">{tile.label}</span>
          {isMet(tile) && <MetMark compact />}
        </span>
        <span className="shrink-0 text-[15px] leading-5 font-bold whitespace-nowrap text-ink">
          {tile.earned}
          <span className="text-[12px] font-medium text-ink-2"> / {tile.required}</span>
        </span>
      </div>
      <ProgressBar
        tone="accent"
        size="xs"
        className="h-[5px]"
        completed={tile.earned}
        enrolled={tile.enrolled}
        planned={tile.planned}
        total={tile.required}
        label={tileLabel(tile)}
      />
      {tile.subs.map((sub) => (
        <span key={sub.key} className="truncate text-[11px] leading-[14px] text-ink-2" aria-label={tileLabel(sub)}>
          {sub.shortLabel} <span className="font-bold text-ink">{sub.earned}</span>/{sub.required}
        </span>
      ))}
    </div>
  );
}

/** 평점 타일의 값 — 성적을 넣은 과목이 없으면 타일을 그리지 않는다(null) */
export interface GpaTileValue {
  /** 전체 평점 '3.87' */
  total: string;
  /** 성적을 넣은 학점 (평점의 기준, F 포함) */
  credits: number;
  /** 주전공 평점 '3.95' — 주전공 과목에 성적이 없으면 null */
  major: string | null;
}

/**
 * 계획의 전체 · 전공 평점 (computePlanGpa). 성적을 넣은 과목이 하나도 없으면 null.
 * context 는 과목 추가 알림(planner/page.tsx)과 같은 값 — 비회원은 프로필의 전공 유형 · 복수전공 학과, 회원은 진행 응답의 attribution.
 */
export function planGpaTile(
  semesters: ReadonlyArray<{ courses: ReadonlyArray<PlanGpaCourse> }>,
  context?: MajorAttributionContext
): GpaTileValue | null {
  const { total, primaryMajor } = computePlanGpa(semesters, context);
  if (total.gpa === null) return null;
  return {
    total: formatGpa(total.gpa),
    credits: total.credits,
    major: primaryMajor.gpa === null ? null : formatGpa(primaryMajor.gpa),
  };
}

/** 보조기기 · title 용 평점 설명: "평점 3.87, 4.5 만점, 성적을 넣은 36학점 기준, 전공 3.95" (화면 글자에는 기준 학점을 넣지 않는다) */
export function gpaTileLabel({ total, credits, major }: GpaTileValue) {
  return [
    `${GPA_LABEL} ${total}`,
    `${GPA_MAX} 만점`,
    `성적을 넣은 ${credits}학점 기준`,
    major && `전공 ${major}`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** 평점 타일 (Main): 요건 타일과 같은 머리(위 2px Ink 선, 이름 14/600 · 숫자 22/700) — 진행 바 · 충족 표시 없음 */
export function GpaTile({ value }: { value: GpaTileValue }) {
  const label = gpaTileLabel(value);
  return (
    <div role="group" aria-label={label} title={label} className="flex min-w-0 flex-col gap-2 border-t-2 border-ink pt-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[14px] leading-5 font-semibold text-ink">{GPA_LABEL}</span>
        <span className="shrink-0 text-[22px] leading-7 font-bold whitespace-nowrap text-ink">
          {value.total}
          <span className="text-[13px] font-medium text-ink-2"> / {GPA_MAX}</span>
        </span>
      </div>
      {value.major && (
        <span className="text-[12px] leading-4 text-ink-2">
          전공 <span className="font-bold text-ink">{value.major}</span>
        </span>
      )}
    </div>
  );
}

/** 모바일 평점 칸: 요건 칸과 같은 머리(이름 12/16 Ink2 · 숫자 15/700) — 진행 바 · 충족 표시 없음 */
export function MobileGpaTile({ value }: { value: GpaTileValue }) {
  const label = gpaTileLabel(value);
  return (
    <div role="group" aria-label={label} title={label} className="flex min-w-0 flex-col gap-[5px]">
      <div className="flex items-baseline justify-between gap-1">
        <span className="truncate text-[12px] leading-4 text-ink-2">{GPA_LABEL}</span>
        <span className="shrink-0 text-[15px] leading-5 font-bold whitespace-nowrap text-ink">
          {value.total}
          <span className="text-[12px] font-medium text-ink-2"> / {GPA_MAX}</span>
        </span>
      </div>
      {value.major && (
        <span className="truncate text-[11px] leading-[14px] text-ink-2">
          전공 <span className="font-bold text-ink">{value.major}</span>
        </span>
      )}
    </div>
  );
}

/** 문장형 머리: "졸업까지 [49학점] 남았어요" (숫자만 Accent) */
function Headline({
  remaining,
  allMet,
  className,
}: {
  remaining: number;
  allMet: boolean;
  className?: string;
}) {
  return (
    <h2 id="req-title" className={cn('m-0 font-bold text-balance text-ink', className)}>
      {allMet ? (
        '졸업 요건을 모두 채웠어요'
      ) : remaining > 0 ? (
        <>
          졸업까지 <span className="whitespace-nowrap text-accent">{remaining}학점</span> 남았어요
        </>
      ) : (
        '총학점은 채웠어요'
      )}
    </h2>
  );
}

const DESKTOP_HEADLINE = 'text-[38px] leading-[46px] tracking-[-0.035em]';
const MOBILE_HEADLINE = 'text-[28px] leading-9 tracking-[-0.03em]';
/** 모바일 요건 칸 열 수: 3개까지는 한 줄, 4개 이상은 2열 */
const MOBILE_TILE_COLUMNS: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-2',
};

/** 모바일 요건 칸 그리드의 열 클래스 — 칸 수는 요건 칸 + 평점 칸 */
export function mobileTileColumns(count: number) {
  return MOBILE_TILE_COLUMNS[Math.min(count, 4)];
}

interface RequirementsSummaryProps {
  /** desktop: Main 머리 둘째 줄 · mobile: Mobile 요약 면 (화면이 레이아웃을 정한다 — 내보내기 캡처는 늘 desktop) */
  layout?: 'desktop' | 'mobile';
  /** 모바일 요약 첫 줄 왼쪽의 기준 문구 (학과 · N년 요건 기준) */
  caption?: React.ReactNode;
}

export function RequirementsSummary({ layout = 'desktop', caption }: RequirementsSummaryProps = {}) {
  const [isEditing, setIsEditing] = useState(false);
  const [requirementYear, setRequirementYear] = useState<number>(DEFAULT_REQUIREMENT_YEAR);
  const [retryingAfterError, setRetryingAfterError] = useState(false);

  const requirementQuery = useGraduationRequirement();
  const progressQuery = useGraduationProgress();
  const requirementData = requirementQuery.data;
  const progress = progressQuery.data;
  const upsertMutation = useUpsertGraduationRequirement();
  const createDefaults = useCreateDefaultGraduationRequirement();

  const summaryState = resolveGraduationSummaryState({
    requirement: requirementData,
    progress,
    requirementIsLoading: requirementQuery.isLoading,
    progressIsLoading: progressQuery.isLoading,
    requirementIsError: requirementQuery.isError,
    progressIsError: progressQuery.isError,
    retryingAfterError,
  });
  const isRetrying =
    retryingAfterError || requirementQuery.isFetching || progressQuery.isFetching;

  // Get user's profile majorType for conditional radio display
  const { data: session } = useSession();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestProfileMajorType = useGuestProfileStore((s) => s.majorType);
  const guestDepartmentId = useGuestProfileStore((s) => s.departmentId);
  const guestSecondaryDepartmentId = useGuestProfileStore((s) => s.secondaryDepartmentId);
  const userMajorType = isGuest ? guestProfileMajorType : (session?.user?.majorType || 'single');

  // 평점 타일: 화면 계획(planStore — 비회원도 화면이 이 스토어로 옮겨 온다)에서 렌더 중에 계산한다.
  // 스토어가 학기 객체를 제자리에서 바꾸므로 학기 배열이 아니라 계획 객체를 구독해야 성적을 바꾸자마자 다시 계산된다.
  // 내보내기 캡처에는 넣지 않는다
  const activePlan = usePlanStore((s) => s.activePlan);
  const isExporting = usePlanStore((s) => s.isExporting);
  const gpaContext: MajorAttributionContext | undefined = isGuest
    ? { majorType: guestProfileMajorType, secondaryDepartmentId: guestSecondaryDepartmentId ?? undefined }
    : progress?.attribution;
  const gpaTile = isExporting ? null : planGpaTile(activePlan?.semesters ?? [], gpaContext);

  // 기이수 반영 기준 학기 선택지: 현재 계획에 존재하는 학기 목록
  const guestPlanSemesters = useGuestPlanStore((s) => s.plan?.semesters);
  const planSemesters = isGuest ? guestPlanSemesters : activePlan?.semesters;
  const semesterOptions = (planSemesters ?? [])
    .map((s) => ({ year: s.year, term: s.term }))
    .sort((a, b) => (a.year !== b.year ? a.year - b.year : (a.term === 'spring' ? 1 : 2) - (b.term === 'spring' ? 1 : 2)))
    .map(({ year, term }) => ({
      year,
      term,
      label: `${year}학년 ${term === 'spring' ? '1' : '2'}학기`,
    }));

  // 기준 학기 자동 제안: '이수' 과목이 있는 가장 마지막 학기 (성적표에 반영됐을 가능성이 높은 기준점)
  const suggestedCutoff = (planSemesters ?? [])
    .filter((s) => s.courses.some((c) => c.status === 'completed'))
    .reduce<{ year: number; term: 'spring' | 'fall'; label: string } | null>((acc, s) => {
      if (acc && isSemesterCoveredByPrior(s.year, s.term, acc.year, acc.term)) return acc;
      return { year: s.year, term: s.term, label: `${s.year}학년 ${s.term === 'spring' ? '1' : '2'}학기` };
    }, null);

  // Sync requirementYear from saved requirement on load
  const [yearInitialized, setYearInitialized] = useState(false);
  if (requirementData?.requirementYear && !yearInitialized) {
    setRequirementYear(requirementData.requirementYear);
    setYearInitialized(true);
  }

  // Auto-fill callback: fetches DepartmentRequirement for user's department + selected year
  const handleLoadFromDeptReq = async (majorType: MajorType = userMajorType) => {
    const primaryId = isGuest ? guestDepartmentId : session?.user?.department;
    const secondaryId = isGuest ? guestSecondaryDepartmentId : session?.user?.secondaryDepartment;
    const load = async (departmentId: string, track: 'primary' | 'secondary') => {
      const params = new URLSearchParams({ departmentId, majorType, track, year: String(requirementYear) });
      const response = await fetch(`/api/department-requirements?${params}`);
      if (!response.ok) return null;
      const json = await response.json();
      return json.success ? json.data : null;
    };
    if (!primaryId || (majorType !== 'single' && !secondaryId)) return null;
    const [primary, secondary] = await Promise.all([
      load(primaryId, 'primary'),
      majorType !== 'single' && secondaryId ? load(secondaryId, 'secondary') : {},
    ]);
    return primary && secondary ? { ...primary, ...secondary } : null;
  };

  const handleRetry = async () => {
    try {
      await retryGraduationSummaryQueries({
        setRetryingAfterError,
        refetchRequirement: () => requirementQuery.refetch(),
        refetchProgress: () => progressQuery.refetch(),
      });
    } catch (error) {
      Sentry.captureException(error);
    }
  };

  const handleCreateDefault = async () => {
    try {
      await createDefaults.mutateAsync();
    } catch (error) {
      Sentry.captureException(error);
    }
  };

  const [saveError, setSaveError] = useState('');

  const handleUpsert = async (data: {
    majorType: 'single' | 'double' | 'minor';
    totalCredits: number;
    primaryMajorCredits: number;
    primaryMajorRequiredMin: number;
    generalCredits: number;
    secondaryMajorCredits?: number;
    secondaryMajorRequiredMin?: number;
    minorCredits?: number;
    minorRequiredMin?: number;
    minorPrimaryMajorMin?: number;
    earnedTotalCredits: number;
    earnedPrimaryMajorCredits: number;
    earnedGeneralCredits: number;
    earnedPrimaryMajorRequiredCredits: number;
    earnedSecondaryMajorCredits?: number;
    earnedSecondaryMajorRequiredCredits?: number;
    earnedMinorCredits?: number;
    earnedMinorRequiredCredits?: number;
    priorCutoffYear?: number | null;
    priorCutoffTerm?: 'spring' | 'fall' | null;
  }) => {
    setSaveError('');
    try {
      await upsertMutation.mutateAsync({ ...data, requirementYear });
      setIsEditing(false);
    } catch (error) {
      Sentry.captureException(error);
      setSaveError(error instanceof Error ? error.message : '저장에 실패했어요.');
    }
  };

  const isMobile = layout === 'mobile';

  const closeEditor = () => {
    setIsEditing(false);
    setSaveError('');
  };

  // 요건 입력·수정 대화상자 (요약은 뒤에 그대로 둔다).
  // 모바일·데스크톱 요약이 서로 다른 트리여도 대화상자는 같은 자리(요약 다음 형제)에 두어,
  // 열어 둔 채 화면을 돌려도 입력 중인 값과 열림 상태가 그대로 남는다.
  const renderEditor = (initialData?: Parameters<typeof RequirementForm>[0]['initialData']) =>
    isEditing && (
      <PlannerDialog
        onClose={closeEditor}
        labelledBy="req-form-title"
        size="lg"
        // 연 버튼을 쓸 수 없을 때(화면을 돌려 요약 배치가 바뀜 · 처음 입력해 '직접 입력'이 '요건 수정'으로 바뀜): 지금 보이는 '요건 수정'
        fallbackFocus={[focusSelector('edit-requirements')]}
      >
        <PlannerDialogHeader
          id="req-form-title"
          title={initialData ? '졸업 요건 수정' : '졸업 요건 입력'}
          description="성적표와 학과 졸업 기준을 보고 입력하세요."
        />
        <RequirementForm
          initialData={initialData}
          onSubmit={handleUpsert}
          onCancel={closeEditor}
          isLoading={upsertMutation.isPending}
          userMajorType={userMajorType}
          onLoadFromDeptReq={handleLoadFromDeptReq}
          requirementYear={requirementYear}
          onYearChange={setRequirementYear}
          semesterOptions={semesterOptions}
          suggestedCutoff={suggestedCutoff}
          submitError={saveError}
        />
      </PlannerDialog>
    );

  // Loading state
  if (summaryState === 'loading') {
    const tileCount = (requirementData?.majorType ?? userMajorType) === 'single' ? 3 : 4;
    if (isMobile) {
      return (
        <section aria-label="졸업 요건" aria-busy="true" className="flex flex-col border-b border-line px-5 py-3.5">
          <div className="h-[18px] w-48 animate-pulse rounded-[6px] bg-fill" />
          <div className="mt-1.5 h-9 w-56 animate-pulse rounded-[8px] bg-fill" />
          <div className="mt-3.5 h-2.5 animate-pulse rounded-[5px] bg-fill" />
          <div className="mt-2.5 h-4 w-60 animate-pulse rounded-[6px] bg-fill" />
          <div className="mt-3.5 grid grid-cols-3 gap-3 border-t border-line pt-3">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={i} className="h-[26px] animate-pulse rounded-[6px] bg-fill" />
            ))}
          </div>
        </section>
      );
    }
    return (
      <section aria-label="졸업 요건" aria-busy="true" className="flex flex-wrap items-end gap-x-16 gap-y-7">
        <div className="flex min-w-0 flex-[1_1_360px] flex-col">
          <div className="h-[46px] w-80 max-w-full animate-pulse rounded-[10px] bg-fill" />
          <div className="mt-[18px] h-2.5 animate-pulse rounded-[5px] bg-fill" />
          <div className="mt-3 h-[18px] w-72 max-w-full animate-pulse rounded-[6px] bg-fill" />
        </div>
        <div className="grid min-w-0 flex-[1.25_1_420px] grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-x-8 gap-y-[18px]">
          {Array.from({ length: tileCount }, (_, i) => (
            <div key={i} className="flex flex-col gap-2 border-t-2 border-line pt-3">
              <div className="h-7 animate-pulse rounded-[6px] bg-fill" />
              <div className="h-1.5 animate-pulse rounded-[3px] bg-fill" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  // Error state - one or both queries failed
  if (summaryState === 'error') {
    return (
      <section
        role="alert"
        aria-label="졸업 요건"
        className={cn(
          'flex flex-wrap items-center justify-between gap-3',
          isMobile ? 'border-b border-line px-5 py-3.5' : 'rounded-[12px] bg-negative-tint px-4 py-3'
        )}
      >
        <p className="m-0 text-[15px] leading-[22px] font-medium text-negative-strong">졸업요건 정보를 불러오지 못했어요.</p>
        <Button size={isMobile ? 'lg' : 'default'} variant="outline" onClick={handleRetry} disabled={isRetrying}>
          {isRetrying ? '다시 시도 중...' : '다시 시도'}
        </Button>
      </section>
    );
  }

  // Empty state - no requirement set
  if (summaryState === 'empty') {
    return (
      <section
        aria-labelledby="req-title"
        className={cn(
          'flex flex-wrap items-end justify-between',
          isMobile ? 'gap-4 border-b border-line px-5 py-3.5' : 'gap-x-16 gap-y-5'
        )}
      >
        <div className={cn('flex min-w-0 flex-col', isMobile ? 'gap-1.5' : 'flex-[1_1_360px] gap-2')}>
          {isMobile && caption != null && <p className="m-0 text-[13px] leading-[18px] text-ink-2">{caption}</p>}
          <h2 id="req-title" className={cn('m-0 font-bold text-ink', isMobile ? MOBILE_HEADLINE : DESKTOP_HEADLINE)}>
            졸업 요건을 설정하세요
          </h2>
          <p className="m-0 text-[14px] leading-5 text-ink-2">요건을 입력하면 졸업까지 남은 학점과 진행률을 보여드려요.</p>
        </div>
        <div data-export-ignore className={cn('flex flex-wrap items-center gap-2', isMobile && 'w-full')}>
          <Button
            size={isMobile ? 'lg' : 'default'}
            variant="outline"
            onClick={() => setIsEditing(true)}
            {...focusTarget('edit-requirements')}
            className={cn(isMobile && 'flex-1')}
          >
            직접 입력
          </Button>
          <Button size={isMobile ? 'lg' : 'default'} onClick={handleCreateDefault} disabled={createDefaults.isPending} className={cn(isMobile && 'flex-1')}>
            {createDefaults.isPending ? '생성 중...' : '기본 요건 생성'}
          </Button>
        </div>
        {renderEditor()}
      </section>
    );
  }

  const requirement = requirementData!;

  // View mode - requirement exists
  const total = progress?.total ?? { required: requirement.totalCredits, earned: 0, enrolled: 0, planned: 0, percentage: 0 };
  const major = progress?.primaryMajor ?? {
    required: requirement.primaryMajorCredits, earned: 0, enrolled: 0, planned: 0, percentage: 0,
    requiredMin: { required: requirement.primaryMajorRequiredMin, earned: 0, percentage: 0 },
  };
  const general = progress?.general ?? {
    required: requirement.generalCredits, earned: 0, enrolled: 0, planned: 0, percentage: 0,
  };

  const secondaryMajor = progress?.secondaryMajor;
  const minor = progress?.minor;
  const minorPrimaryMajorMin = progress?.minorPrimaryMajorMin;

  // Prior earned credits (기이수) — 총은 계산부와 동일하게 트랙 합계로 보정된 값 사용
  const priorTotal = effectivePriorTotal(requirement);
  const priorMajor = requirement.earnedPrimaryMajorCredits || 0;
  const priorGeneral = requirement.earnedGeneralCredits || 0;
  const priorMajorRequired = requirement.earnedPrimaryMajorRequiredCredits || 0;

  // Prior earned for secondary/minor
  const priorSecondaryMajor = requirement.earnedSecondaryMajorCredits || 0;
  const priorSecondaryMajorRequired = requirement.earnedSecondaryMajorRequiredCredits || 0;
  const priorMinor = requirement.earnedMinorCredits || 0;
  const priorMinorRequired = requirement.earnedMinorRequiredCredits || 0;

  // 자유선택: 별도 트랙이 없으므로 총합에서 전공(복수·부전공 포함)·교양을 뺀 화면 표시용 파생값 (완료 판정에는 쓰지 않음)
  const trackTotals = [major, general, ...(secondaryMajor ? [secondaryMajor] : []), ...(minor ? [minor] : [])];
  const freeOf = (pick: (t: { required: number; earned: number; enrolled: number; planned: number }) => number) =>
    Math.max(0, pick(total) - trackTotals.reduce((sum, t) => sum + (pick(t) || 0), 0));
  // 입력값이 없으면 NaN/0 이하가 되어 칸을 숨긴다
  const free = {
    required: total.required - trackTotals.reduce((sum, t) => sum + (t.required || 0), 0),
    earned: freeOf((t) => t.earned),
    enrolled: freeOf((t) => t.enrolled),
    planned: freeOf((t) => t.planned),
  };
  const priorFree = Math.max(0, priorTotal - priorMajor - priorGeneral - priorSecondaryMajor - priorMinor);

  // 계획 반영 시 예상 진행률 (이수 + 수강중 + 예정)
  const projected = total.required > 0
    ? Math.min(Math.round(((total.earned + total.enrolled + total.planned) / total.required) * 100), 100)
    : 0;
  const remaining = Math.max(0, total.required - total.earned);
  // 진행 바와 범례는 같은 유효 값(졸업 학점 안에서 이수 → 수강중 → 예정 순으로 자른 값)을 쓴다
  const shown = clampProgressSegments(
    { completed: total.earned, enrolled: total.enrolled, planned: total.planned },
    total.required
  );
  const unplanned = Math.max(0, total.required - shown.completed - shown.enrolled - shown.planned);
  // 계획이 졸업 학점을 넘는 몫 (범례의 잘린 값 대신 '초과'로 알린다)
  const overflow = Math.max(0, total.earned + total.enrolled + total.planned - total.required);
  const barLabel = `전체 ${total.required}학점 중 이수 ${total.earned}, 수강중 ${total.enrolled}, 예정 ${total.planned}`;

  // 완료 문구는 총학점과 모든 트랙·하위 요건(전공/핵심, 복수전공, 부전공, 주전공 최소, 교양)을 채웠을 때만
  const trackChecks: SegmentValues[] = [total, major, major.requiredMin, general];
  if (minorPrimaryMajorMin) trackChecks.push(minorPrimaryMajorMin);
  if (secondaryMajor) trackChecks.push(secondaryMajor, secondaryMajor.requiredMin);
  if (minor) trackChecks.push(minor, minor.requiredMin);
  const allRequirementsMet = trackChecks.every((t) => t.required <= 0 || t.earned >= t.required);

  // 요건 타일: 전공(→ 전공핵심, 주전공 최소) · 복수전공(→ 핵심) · 부전공(→ 핵심) · 교양 · 자유선택
  const tiles: TrackTile[] = [
    {
      key: 'major',
      label: '전공',
      earned: major.earned,
      enrolled: major.enrolled,
      planned: major.planned,
      required: major.required,
      prior: priorMajor,
      subs: [
        {
          key: 'major-core',
          label: '전공핵심',
          shortLabel: '핵심',
          earned: major.requiredMin.earned,
          enrolled: major.requiredMin.enrolled ?? 0,
          planned: major.requiredMin.planned ?? 0,
          required: major.requiredMin.required,
          prior: priorMajorRequired,
        },
        ...(minorPrimaryMajorMin
          ? [{
              key: 'major-min',
              label: '주전공 최소',
              shortLabel: '주전공 최소',
              earned: minorPrimaryMajorMin.earned,
              required: minorPrimaryMajorMin.required,
            }]
          : []),
      ],
    },
    ...(secondaryMajor
      ? [{
          key: 'secondary',
          label: '복수전공',
          earned: secondaryMajor.earned,
          enrolled: secondaryMajor.enrolled,
          planned: secondaryMajor.planned,
          required: secondaryMajor.required,
          prior: priorSecondaryMajor,
          subs: [{
            key: 'secondary-core',
            label: '복수전공핵심',
            shortLabel: '핵심',
            earned: secondaryMajor.requiredMin.earned,
            enrolled: secondaryMajor.requiredMin.enrolled ?? 0,
            planned: secondaryMajor.requiredMin.planned ?? 0,
            required: secondaryMajor.requiredMin.required,
            prior: priorSecondaryMajorRequired,
          }],
        }]
      : []),
    ...(minor
      ? [{
          key: 'minor',
          label: '부전공',
          earned: minor.earned,
          enrolled: minor.enrolled,
          planned: minor.planned,
          required: minor.required,
          prior: priorMinor,
          subs: [{
            key: 'minor-core',
            label: '부전공핵심',
            shortLabel: '핵심',
            earned: minor.requiredMin.earned,
            enrolled: minor.requiredMin.enrolled ?? 0,
            planned: minor.requiredMin.planned ?? 0,
            required: minor.requiredMin.required,
            prior: priorMinorRequired,
          }],
        }]
      : []),
    {
      key: 'general',
      label: '교양',
      earned: general.earned,
      enrolled: general.enrolled,
      planned: general.planned,
      required: general.required,
      prior: priorGeneral,
      subs: [],
    },
    ...(free.required > 0
      ? [{ key: 'free', label: '자유선택', ...free, prior: priorFree, subs: [] }]
      : []),
  ];

  const editorInitialData = {
    majorType: requirement.majorType,
    totalCredits: requirement.totalCredits,
    primaryMajorCredits: requirement.primaryMajorCredits,
    primaryMajorRequiredMin: requirement.primaryMajorRequiredMin,
    generalCredits: requirement.generalCredits,
    secondaryMajorCredits: requirement.secondaryMajorCredits,
    secondaryMajorRequiredMin: requirement.secondaryMajorRequiredMin,
    minorCredits: requirement.minorCredits,
    minorRequiredMin: requirement.minorRequiredMin,
    minorPrimaryMajorMin: requirement.minorPrimaryMajorMin,
    earnedTotalCredits: requirement.earnedTotalCredits || 0,
    earnedPrimaryMajorCredits: requirement.earnedPrimaryMajorCredits || 0,
    earnedGeneralCredits: requirement.earnedGeneralCredits || 0,
    earnedPrimaryMajorRequiredCredits: requirement.earnedPrimaryMajorRequiredCredits || 0,
    earnedSecondaryMajorCredits: requirement.earnedSecondaryMajorCredits,
    earnedSecondaryMajorRequiredCredits: requirement.earnedSecondaryMajorRequiredCredits,
    earnedMinorCredits: requirement.earnedMinorCredits,
    earnedMinorRequiredCredits: requirement.earnedMinorRequiredCredits,
    priorCutoffYear: requirement.priorCutoffYear,
    priorCutoffTerm: requirement.priorCutoffTerm,
  };

  const legendItems = [
    { key: 'completed' as const, value: shown.completed },
    { key: 'enrolled' as const, value: shown.enrolled },
    { key: 'planned' as const, value: shown.planned },
  ];

  if (isMobile) {
    return (
      <>
        <section aria-labelledby="req-title" className="flex flex-col border-b border-line px-5 py-3.5">
          <div className="flex items-baseline justify-between gap-3 text-[13px] leading-[18px]">
            <span className="min-w-0 text-ink-2">{caption}</span>
            <span className="shrink-0 font-semibold text-ink">
              {total.earned} / {total.required}학점
            </span>
          </div>
          <Headline remaining={remaining} allMet={allRequirementsMet} className={cn('mt-1.5', MOBILE_HEADLINE)} />
          <ProgressBar
            tone="accent"
            size="md"
            className="mt-3.5"
            completed={total.earned}
            enrolled={total.enrolled}
            planned={total.planned}
            total={total.required}
            label={barLabel}
          />
          <div className="mt-2.5 flex items-center justify-between gap-2.5">
            {/* Mobile 범례: 표식 9×9px · 표식과 글자 간격 6px (공용 범례의 10px·7px를 이 호출에서만 덮어씀) */}
            <ProgressLegend
              tone="accent"
              items={legendItems}
              className="gap-x-3 text-[12px] leading-4 [&>li]:gap-1.5 [&>li>span:first-child]:h-[9px] [&>li>span:first-child]:w-[9px]"
            />
            {total.required > 0 && (
              <span className="shrink-0 text-[12px] leading-4 font-semibold whitespace-nowrap text-accent">계획 반영 시 {projected}%</span>
            )}
          </div>
          <div className="mt-3.5 flex items-center gap-3 border-t border-line pt-3">
            <div className={cn('grid min-w-0 flex-1 gap-x-3 gap-y-2.5', mobileTileColumns(tiles.length + (gpaTile ? 1 : 0)))}>
              {tiles.map((tile) => (
                <MobileRequirementTile key={tile.key} tile={tile} />
              ))}
              {gpaTile && <MobileGpaTile value={gpaTile} />}
            </div>
            <button
              type="button"
              data-export-ignore
              onClick={() => setIsEditing(true)}
              aria-label="요건 수정"
              {...focusTarget('edit-requirements')}
              // 보이는 자리는 디자인대로 32px 열, 조작 영역은 왼쪽 간격(12px)까지 넓혀 44×44
              className="-my-1 -ml-3 inline-flex h-11 w-11 shrink-0 items-center justify-end rounded-[10px] text-accent hover:text-accent-hover"
            >
              <PenLine aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
            </button>
          </div>
        </section>
        {renderEditor(editorInitialData)}
      </>
    );
  }

  return (
    <>
      <section aria-labelledby="req-title" className="flex flex-wrap items-end gap-x-16 gap-y-7">
        {/* 졸업까지: 문장 하나 + 3단 채움 바 + 범례 */}
        <div className="flex min-w-0 flex-[1_1_360px] flex-col">
          <Headline remaining={remaining} allMet={allRequirementsMet} className={DESKTOP_HEADLINE} />
          <ProgressBar
            tone="accent"
            size="md"
            className="mt-[18px]"
            completed={total.earned}
            enrolled={total.enrolled}
            planned={total.planned}
            total={total.required}
            label={barLabel}
          />
          {/* 범례가 길면 왼쪽 안에서 줄을 바꾸고, '계획 반영 시'는 첫 줄 오른쪽에 남긴다 */}
          <div className="mt-3 flex items-start justify-between gap-x-4 text-[13px] leading-[18px] text-ink-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 gap-y-1.5">
              <ProgressLegend tone="accent" items={[...legendItems, { key: 'unplanned', value: unplanned }]} />
              {priorTotal > 0 && <span>기이수 {priorTotal} 포함</span>}
              {overflow > 0 && (
                <span>
                  초과 <span className="font-bold text-ink">{overflow}</span>
                </span>
              )}
            </div>
            {total.required > 0 && (
              <span className="shrink-0 font-semibold whitespace-nowrap text-accent">계획 반영 시 {projected}%</span>
            )}
          </div>
        </div>

        {/* 요건 타일 */}
        <div className="flex min-w-0 flex-[1.25_1_420px] flex-col gap-3">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-x-8 gap-y-[18px]">
            {tiles.map((tile) => (
              <RequirementTile key={tile.key} tile={tile} />
            ))}
            {gpaTile && <GpaTile value={gpaTile} />}
          </div>
          <div data-export-ignore className="flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-[12px] leading-4 text-ink-2">
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              {...focusTarget('edit-requirements')}
              className="-my-2 inline-flex h-9 items-center rounded-[8px] px-1.5 text-[13px] font-semibold text-accent hover:bg-fill hover:text-accent-hover"
            >
              요건 수정
            </button>
          </div>
        </div>
      </section>
      {renderEditor(editorInitialData)}
    </>
  );
}

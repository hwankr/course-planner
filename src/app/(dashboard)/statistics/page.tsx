'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, buttonVariants, FilterChip, Notice, PageHeader, Select } from '@/components/ui';
import { AnonymousPlanModal } from '@/components/features/AnonymousPlanModal';
import { AllPlansModal } from '@/components/features/AllPlansModal';
import { useLayoutTwinFocus } from '@/components/features/useLayoutTwinFocus';
import { useDepartmentStats, useAnonymousPlans } from '@/hooks/useStatistics';
import { useAuth } from '@/hooks/useAuth';
import { useGuestProfileStore } from '@/stores/guestProfileStore';
import { cn } from '@/lib/utils';
import { ChevronRight } from 'lucide-react';
import type { RequirementCategory } from '@/types';
import { PopularCourseRow } from './_components/PopularCourseRow';
import { SemesterAverageChart } from './_components/SemesterAverageChart';

// v2 학과 통계 (Statistics.dc.html ≥768 · MobileStatistics.dc.html <768).
// 데스크톱: 머리(제목 · 학과 · 표본 수) → 인기 과목 패널 | (학기별 평균 막대 · 익명 수강계획 패널).
// 모바일: 설명 → 이수구분 알약 필터(가로 스크롤) → 인기 과목 패널 → 학기별 평균 → 익명 수강계획.
// 필터·학기·더보기 상태는 이 화면 한 곳에 있고, 배치는 CSS 로만 바꾼다.

const CATEGORY_LABELS: Record<RequirementCategory, string> = {
  major_required: '전공핵심',
  major_compulsory: '전공필수',
  major_elective: '전공선택',
  general_required: '교양필수',
  general_elective: '교양선택',
  teaching: '교직',
  free_elective: '자유선택',
};

const INITIAL_VISIBLE = 8;
const MORE_STEP = 5;

/** 패널: 흰 바탕 · 1px Line · 둥글기 16 */
const PANEL = 'flex min-w-0 flex-col rounded-2xl border border-line bg-surface';
/** 패널 제목: 모바일 16/24, 데스크톱 17/24 −2% */
const PANEL_TITLE = 'm-0 text-[16px] leading-6 font-bold text-ink md:text-[17px] md:tracking-[-0.02em]';
/** 목록 아래 줄: 오른쪽 글자 버튼 (min 48, 위 1px Line) — 버튼이 있을 때만 그린다 */
const PANEL_FOOTER = 'flex min-h-12 items-center justify-end border-t border-line py-1.5';

/** 로딩·오류·학과 미설정 등 통계 본문 대신 보여주는 상태 */
function StatusSection({
  title,
  children,
  action,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 md:gap-5">
      <PageHeader title="학과 통계" className="pb-0" />
      <section className={cn(PANEL, 'gap-1 px-4 py-4 md:px-6 md:py-5')}>
        <h2 className={PANEL_TITLE}>{title}</h2>
        {children && <div className="text-[14px] leading-5 text-ink-2">{children}</div>}
        {action && <div className="pt-3">{action}</div>}
      </section>
    </div>
  );
}

const profileLink = (
  <Link href="/profile" className={cn(buttonVariants(), 'max-md:h-11')}>
    프로필 설정하기
  </Link>
);

export default function StatisticsPage() {
  const [selectedCategory, setSelectedCategory] = useState<'all' | RequirementCategory>('all');
  const [selectedSemester, setSelectedSemester] = useState<'all' | string>('all');
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [isAllPlansModalOpen, setIsAllPlansModalOpen] = useState(false);

  const { isGuest, isAuthenticated, isLoading: authLoading, loginWithGoogle } = useAuth();
  // 이수구분 필터는 모바일(패널 위 줄)과 데스크톱(패널 안)에 따로 놓인다 — 폭 전환 때 같은 칩으로 포커스를 옮긴다
  useLayoutTwinFocus();
  const guestDepartmentId = useGuestProfileStore((s) => s.departmentId);
  const effectiveDepartmentId = isGuest ? (guestDepartmentId || undefined) : undefined;
  // 익명 수강계획은 회원 전용이다 — 로그인이 확인된 뒤에만 요청하고, 학과는 서버가 세션에서 정한다
  const isMember = isAuthenticated && !isGuest;

  const { data: statsData, isLoading: statsLoading, isError: statsError, error: statsErrorObj } = useDepartmentStats(effectiveDepartmentId);
  const {
    data: plansData, isLoading: plansLoading, isError: plansError, error: plansErrorObj,
    refetch: refetchPlans, isFetching: plansFetching,
  } = useAnonymousPlans(1, 3, isMember);
  // 로그인 안내: 비회원 모드 · 로그인하지 않음(세션 확인이 끝난 뒤) · 세션이 풀려 목록이 401
  const plansNeedLogin = isGuest || (!authLoading && !isAuthenticated) || (plansError && plansErrorObj?.status === 401);

  // Error handling - MUST be checked FIRST
  if (statsLoading) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-3 md:gap-5">
        <PageHeader title="학과 통계" description="통계를 불러오는 중..." className="pb-0 max-md:px-1" />
        <div className={cn(PANEL, 'px-4 pt-3.5 pb-1 md:px-6 md:pt-5 md:pb-3')}>
          <div className="h-6 w-32 animate-pulse rounded-[4px] bg-fill" />
          <div className="mt-3.5 flex flex-col">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex min-h-[60px] items-center gap-3.5 border-t border-line">
                <div className="h-4 w-5 animate-pulse rounded-[4px] bg-fill" />
                <div className="h-4 flex-1 animate-pulse rounded-[4px] bg-fill" />
                <div className="h-4 w-20 animate-pulse rounded-[4px] bg-fill" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // Check for specific error codes
  const errorCode = (statsErrorObj as Error & { code?: string })?.code;

  if (errorCode === 'DEPARTMENT_NOT_SET') {
    return <StatusSection title="학과를 설정해주세요" action={profileLink} />;
  }

  if (statsError || !statsData) {
    return (
      <StatusSection title="통계를 불러오는데 실패했어요">
        잠시 후 다시 시도해주세요.
      </StatusSection>
    );
  }

  if (!statsData.data) {
    return <StatusSection title="설정한 학과를 찾을 수 없어요" action={profileLink} />;
  }

  const stats = statsData.data;

  // Build DYNAMIC semester options from actual data
  // Extract unique semesters from all courseStats, then from semesterDistribution as fallback
  const semesterOptions = (() => {
    const semesterSet = new Set<string>();
    for (const course of stats.courseStats) {
      for (const sem of course.semesters || []) {
        semesterSet.add(`${sem.year}-${sem.term}`);
      }
    }
    // Also include semesters from semesterDistribution (covers cases where no course maps to it)
    for (const sem of stats.semesterDistribution) {
      semesterSet.add(`${sem.year}-${sem.term}`);
    }
    const sorted = Array.from(semesterSet).sort((a, b) => {
      const [aYear, aTerm] = a.split('-');
      const [bYear] = b.split('-');
      if (aYear !== bYear) return Number(aYear) - Number(bYear);
      return aTerm === 'spring' ? -1 : 1;
    });
    return [
      { value: 'all', label: '전체 학기' },
      ...sorted.map((key) => {
        const [year, term] = key.split('-');
        return { value: key, label: `${year}학년 ${term === 'spring' ? '1' : '2'}학기` };
      }),
    ];
  })();

  // Filter courses by category AND semester
  const filteredCourses = stats.courseStats.filter(c => {
    const categoryMatch = selectedCategory === 'all' || c.category === selectedCategory;
    if (!categoryMatch) return false;
    if (selectedSemester === 'all') return true;
    const [yearStr, term] = selectedSemester.split('-');
    const year = Number(yearStr);
    return (c.semesters || []).some(s => s.year === year && s.term === term);
  });

  const visibleCourses = filteredCourses.slice(0, visibleCount);
  const remainingCount = Math.max(0, filteredCourses.length - visibleCount);

  const categoryTabs: { value: 'all' | RequirementCategory; label: string }[] = [
    { value: 'all', label: '전체' },
    ...(Object.keys(CATEGORY_LABELS) as RequirementCategory[]).map((cat) => ({
      value: cat,
      label: CATEGORY_LABELS[cat],
    })),
  ];

  const selectCategory = (value: 'all' | RequirementCategory) => {
    setSelectedCategory(value);
    setVisibleCount(INITIAL_VISIBLE);
  };

  /**
   * 이수구분 알약 필터: 데스크톱은 인기 과목 패널 안(34px), 모바일은 패널 위 가로 스크롤 줄(44px).
   * 모바일 줄은 위아래 안쪽 여백 4px 로 포커스 링(2px + 간격 2px)이 스크롤 상자에 잘리지 않게 하고,
   * 바깥 margin −6px 로 설명 · 패널과의 간격(10 · 10, MobileStatistics 의 padding 10px 12px)을 그대로 둔다.
   * 줄 끝에서 잘린 칩에 포커스가 가면 useLayoutTwinFocus 가 이 줄만 옆으로 밀어 보인다 (scroll-padding 12px = 안쪽 여백, 링 4px 포함).
   */
  const categoryFilter = (mobile: boolean) => (
    <div
      role="group"
      aria-label="이수구분 필터"
      data-scroll-row={mobile || undefined}
      className={
        mobile
          ? '-mx-3 flex scroll-px-3 gap-1.5 overflow-x-auto px-3 py-1 [scrollbar-width:none] max-md:-my-1.5 md:hidden [&::-webkit-scrollbar]:hidden'
          : 'mt-3.5 mb-1.5 hidden flex-wrap gap-1.5 md:flex'
      }
    >
      {categoryTabs.map((tab) => (
        <FilterChip
          key={tab.value}
          shape="pill"
          size={mobile ? 'lg' : 'md'}
          active={selectedCategory === tab.value}
          category={tab.value === 'all' ? null : tab.value}
          onClick={() => selectCategory(tab.value)}
          data-layout-twin={`stats-filter-${tab.value}`}
        >
          {tab.label}
        </FilterChip>
      ))}
    </div>
  );

  const plans = plansData?.plans ?? [];

  return (
    <div className="flex flex-col gap-3 md:gap-5">
      <PageHeader
        title="학과 통계"
        description={`${stats.departmentName} · 가입자 ${stats.totalStudents}명`}
        className="pb-0 max-md:px-1"
      />

      {/* Guest Login Recommendation */}
      {isGuest && (
        <Notice tone="accent" size="md" className="flex flex-wrap items-center gap-x-1 gap-y-0 py-1.5 max-md:py-1">
          <span className="mr-2 py-1.5">로그인 후 저장한 계획이 통계에 반영돼요</span>
          <span className="-ml-2.5 flex items-center">
            <Button variant="textPrimary" size="sm" onClick={loginWithGoogle} className="max-md:h-11">
              구글로 로그인
            </Button>
            <Link href="/register" className={cn(buttonVariants({ variant: 'text', size: 'sm' }), 'max-md:h-11')}>
              회원가입
            </Link>
          </span>
        </Notice>
      )}

      {categoryFilter(true)}

      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start md:gap-5">
        {/* Popular Courses */}
        <section
          aria-labelledby="popular-title"
          className={cn(PANEL, 'md:flex-[3_1_760px] md:px-6 md:pt-5 md:pb-3')}
        >
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 max-md:py-0.5 md:min-h-0 md:gap-y-3 md:px-0">
            <h2 id="popular-title" className={PANEL_TITLE}>
              인기 과목
              <span className="ml-2 text-[13px] font-medium tracking-[-0.01em] text-ink-2 md:ml-1 md:text-[14px]">
                {filteredCourses.length}과목
              </span>
            </h2>
            <div className="flex items-center gap-2">
              <label htmlFor="stats-semester" className="text-[13px] font-semibold text-ink-2">
                학기
              </label>
              <Select
                id="stats-semester"
                fieldSize="sm"
                value={selectedSemester}
                onChange={(e) => {
                  setSelectedSemester(e.target.value);
                  setVisibleCount(INITIAL_VISIBLE);
                }}
                className="pl-2.5 font-semibold md:h-[38px]"
              >
                {semesterOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {categoryFilter(false)}

          {filteredCourses.length === 0 ? (
            <div className="border-t border-line px-4 py-[18px] text-[14px] leading-5 text-ink-2 md:px-0">
              {stats.courseStats.length === 0 ? (
                <p className="m-0 font-semibold text-ink">아직 집계된 과목이 없어요</p>
              ) : (
                <p className="m-0">해당 조건에 맞는 과목이 없어요.</p>
              )}
            </div>
          ) : (
            <ol className="m-0 flex list-none flex-col p-0">
              {visibleCourses.map((course, index) => (
                <PopularCourseRow key={course.courseId} course={course} rank={index + 1} />
              ))}
            </ol>
          )}

          {filteredCourses.length > INITIAL_VISIBLE && (
            <div className={cn(PANEL_FOOTER, 'px-4 md:px-0')}>
              <Button
                variant="textPrimary"
                size="sm"
                onClick={() =>
                  remainingCount > 0
                    ? setVisibleCount((prev) => prev + MORE_STEP)
                    : setVisibleCount(INITIAL_VISIBLE)
                }
                className="-mr-2.5 rounded-[8px] px-2.5 max-md:h-11"
              >
                {remainingCount > 0 ? `${Math.min(MORE_STEP, remainingCount)}개 더보기` : '접기'}
              </Button>
            </div>
          )}
        </section>

        <div className="flex min-w-0 flex-col gap-3 md:flex-[2_1_480px] md:flex-row md:flex-wrap md:items-start md:gap-5">
          {/* Semester Distribution */}
          <section aria-labelledby="avg-title" className={cn(PANEL, 'px-4 pt-3.5 pb-4 md:flex-[1_1_400px] md:px-6 md:py-5')}>
            <h2 id="avg-title" className={cn(PANEL_TITLE, 'mb-4')}>
              학기별 평균 수강 학점
            </h2>
            {stats.semesterDistribution.length === 0 ? (
              <p className="m-0 border-t border-line pt-3.5 text-[14px] leading-5 text-ink-2">
                아직 집계된 학기가 없어요.
              </p>
            ) : (
              <SemesterAverageChart semesters={stats.semesterDistribution} />
            )}
          </section>

          {/* Anonymous Plans */}
          <section aria-labelledby="anon-title" className={cn(PANEL, 'px-4 pt-3.5 pb-1 md:flex-[1_1_400px] md:px-6 md:pt-5 md:pb-2')}>
            <h2 id="anon-title" className={cn(PANEL_TITLE, 'mb-3')}>
              익명 수강계획 열람
            </h2>

            {plansNeedLogin ? (
              <div className="flex flex-col gap-1 border-t border-line pt-3.5 pb-3">
                <p className="m-0 text-[15px] leading-5 font-semibold text-ink">로그인하면 볼 수 있어요</p>
                <div className="flex flex-wrap items-center gap-2 pt-3">
                  <Button onClick={loginWithGoogle} className="max-md:h-11">
                    구글로 로그인
                  </Button>
                  <Link href="/register" className={cn(buttonVariants({ variant: 'outline' }), 'max-md:h-11')}>
                    회원가입
                  </Link>
                </div>
              </div>
            ) : authLoading || plansLoading ? (
              <div className="flex flex-col" role="status" aria-label="수강계획을 불러오는 중">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex min-h-[72px] items-center gap-4 border-t border-line">
                    <div className="h-4 flex-1 animate-pulse rounded-[4px] bg-fill" />
                    <div className="h-4 w-10 animate-pulse rounded-[4px] bg-fill" />
                  </div>
                ))}
              </div>
            ) : plansError ? (
              <div role="alert" className="flex flex-col items-start gap-1 border-t border-line pt-3.5 pb-2">
                <p className="m-0 text-[14px] leading-5 text-negative-strong">수강 계획을 불러오지 못했어요.</p>
                <Button
                  variant="textPrimary"
                  size="sm"
                  onClick={() => refetchPlans()}
                  disabled={plansFetching}
                  className="-ml-3 max-md:h-11"
                >
                  {plansFetching ? '다시 불러오는 중...' : '다시 시도'}
                </Button>
              </div>
            ) : plans.length === 0 ? (
              <p className="m-0 border-t border-line pt-3.5 pb-3 text-[14px] leading-5 font-semibold text-ink">
                아직 공개된 수강 계획이 없어요
              </p>
            ) : (
              <>
                <ul className="m-0 flex list-none flex-col p-0" data-anon-plan-list>
                  {plans.slice(0, 3).map((plan, index) => (
                    <li key={plan.anonymousId} className="-mx-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPlanId(plan.anonymousId)}
                        className="group flex min-h-[72px] w-full cursor-pointer items-center gap-4 border-t border-line px-2 text-left hover:bg-fill"
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-[15px] leading-5 font-semibold text-ink">계획 {index + 1}</span>
                          <span className="text-[12px] leading-4 text-ink-2">
                            {plan.semesterCount}개 학기 · {plan.totalCourses}과목 · {plan.totalCredits}학점
                          </span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-[13px] font-semibold text-accent">
                          보기
                          <ChevronRight aria-hidden="true" className="h-4 w-4" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>

                {plansData && plansData.total > 3 && (
                  <div className={PANEL_FOOTER}>
                    <Button
                      variant="textPrimary"
                      size="sm"
                      onClick={() => setIsAllPlansModalOpen(true)}
                      data-anon-plan-all
                      className="-mr-2.5 gap-0.5 rounded-[8px] px-2.5 max-md:h-11"
                    >
                      전체 {plansData.total}개 수강계획 보기
                      <ChevronRight aria-hidden="true" className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      {/* Anonymous Plan Detail Modal */}
      {isMember && selectedPlanId && (
        <AnonymousPlanModal
          isOpen={true}
          anonymousId={selectedPlanId}
          planNumber={(plansData?.plans.findIndex((plan) => plan.anonymousId === selectedPlanId) ?? -1) + 1}
          onClose={() => setSelectedPlanId(null)}
          fallbackFocus={['[data-anon-plan-list] button', '[data-anon-plan-all]']}
        />
      )}

      {/* All Plans Modal */}
      {isMember && isAllPlansModalOpen && (
        <AllPlansModal
          isOpen={isAllPlansModalOpen}
          onClose={() => setIsAllPlansModalOpen(false)}
          fallbackFocus={['[data-anon-plan-all]', '[data-anon-plan-list] button']}
        />
      )}
    </div>
  );
}

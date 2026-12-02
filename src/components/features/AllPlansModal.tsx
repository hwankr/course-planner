'use client';

import { useState, useEffect, useId } from 'react';
import { AnonymousPlanModal } from './AnonymousPlanModal';
import { useAllAnonymousPlans } from '@/hooks/useStatistics';
import { Button } from '@/components/ui';
import { PlannerDialog, PlannerDialogBody } from './PlannerDialog';
import { DialogTitleBar } from './DialogTitleBar';
import { Loader2, ChevronRight, Info } from 'lucide-react';

interface AllPlansModalProps {
  isOpen: boolean;
  onClose: () => void;
  departmentId?: string;
  /** 연 버튼이 사라졌을 때 포커스를 돌려줄 대상 선택자, 앞에 있는 것부터 */
  fallbackFocus?: readonly string[];
}

/**
 * 익명 수강계획 전체 보기 (v2 대화상자 틀: PlannerDialog — body 포털, Tab 순환, Escape · ✕ · 바깥 클릭으로 닫힘,
 * 닫힌 뒤 연 버튼으로 포커스 복귀). 행을 누르면 상세(AnonymousPlanModal)가 위에 열리고, 그동안 Escape 는 상세만 닫는다.
 */
export function AllPlansModal({ isOpen, onClose, departmentId, fallbackFocus }: AllPlansModalProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const titleId = useId();
  const descId = useId();

  const {
    data: plansData, isLoading: plansLoading, isError, refetch,
    fetchNextPage, hasNextPage, isFetching, isFetchingNextPage, isFetchNextPageError,
  } = useAllAnonymousPlans(departmentId, isOpen);
  const plans = plansData?.pages.flatMap((page) => page.plans) ?? [];
  const total = plansData?.pages[0]?.total;

  // 열려 있는 동안 뒤 화면 스크롤을 막는다
  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // CRITIC FIX #3: Re-assert overflow hidden when detail modal closes
  useEffect(() => {
    if (isOpen && selectedPlanId === null) {
      document.body.style.overflow = 'hidden';
    }
  }, [isOpen, selectedPlanId]);

  // Reset state when modal closes - use layout effect to avoid cascading renders
  useEffect(() => {
    if (!isOpen) {
      // Queue state updates to avoid synchronous setState in effect
      Promise.resolve().then(() => {
        setSelectedPlanId(null);
      });
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <>
      <PlannerDialog
        onClose={onClose}
        labelledBy={titleId}
        describedBy={plansData ? descId : undefined}
        initialFocus="container"
        closeOnBackdrop
        fallbackFocus={fallbackFocus}
        className="max-w-[672px]"
      >
        <DialogTitleBar
          id={titleId}
          title="익명 수강계획 전체 보기"
          description={plansData ? `총 ${total}개의 수강계획` : undefined}
          descriptionId={descId}
          onClose={onClose}
        />

        <PlannerDialogBody className="pt-3 pb-4">
          {isError && (
            <div role="alert" className="flex flex-col items-start gap-1 pb-3">
              <p className="m-0 text-[14px] leading-5 text-negative-strong">수강 계획을 불러오지 못했습니다.</p>
              <Button
                variant="textPrimary"
                size="sm"
                onClick={() => (isFetchNextPageError ? fetchNextPage() : refetch())}
                disabled={isFetching}
                className="-ml-3 max-md:h-11"
              >
                {isFetching ? '다시 불러오는 중...' : '다시 시도'}
              </Button>
            </div>
          )}
          {plansLoading ? (
            <div role="status" className="flex items-center justify-center gap-2 py-12 text-[13px] text-ink-2">
              <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              불러오는 중이에요
            </div>
          ) : (
            <>
              {plans.length > 0 && (
                <ul className="m-0 list-none p-0" data-anon-plan-list>
                  {plans.map((plan, index) => (
                    <li key={plan.anonymousId} className="-mx-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPlanId(plan.anonymousId)}
                        className="flex min-h-[60px] w-full cursor-pointer items-center gap-3 border-t border-line px-2 text-left hover:bg-fill"
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="text-[15px] leading-5 font-semibold text-ink">계획 {index + 1}</span>
                          <span className="text-[12px] leading-4 tabular-nums text-ink-2">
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
              )}

              {hasNextPage && !isError && (
                <div className="border-t border-line pt-3">
                  <Button
                    variant="outline"
                    onClick={() => fetchNextPage()}
                    disabled={isFetching}
                    className="w-full max-md:h-11"
                  >
                    {isFetchingNextPage ? (
                      <>
                        <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                        로딩 중...
                      </>
                    ) : (
                      '더 보기'
                    )}
                  </Button>
                </div>
              )}

              {!isError && plansData && plans.length === 0 && (
                <div className="flex flex-col gap-1 py-12 text-center">
                  <p className="m-0 text-[15px] font-semibold text-ink">아직 공개된 수강 계획이 없습니다</p>
                  <p className="m-0 text-[13px] leading-[18px] text-ink-2">학과 학생들이 수강 계획을 작성하면 이곳에 익명으로 표시됩니다</p>
                </div>
              )}
            </>
          )}
        </PlannerDialogBody>

        {/* Footer */}
        <div className="flex shrink-0 items-start gap-1.5 border-t border-line px-5 py-3 text-[12px] leading-4 text-ink-2 md:px-6">
          <Info aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
          <p className="m-0">모든 계획은 익명으로 표시되며, 작성자의 개인정보는 포함되지 않습니다.</p>
        </div>
      </PlannerDialog>

      {/* 상세는 목록 위에 열린다 (나중에 body 에 붙어 위에 그려지고, 키 입력은 가장 위 대화상자만 받는다) */}
      {selectedPlanId && (
        <AnonymousPlanModal
          isOpen={true}
          anonymousId={selectedPlanId}
          planNumber={plans.findIndex((plan) => plan.anonymousId === selectedPlanId) + 1}
          departmentId={departmentId}
          onClose={() => setSelectedPlanId(null)}
          fallbackFocus={['[data-anon-plan-list] button']}
        />
      )}
    </>
  );
}

'use client';

import { useEffect, useId } from 'react';
import { ReadOnlySemesterColumn } from './ReadOnlySemesterColumn';
import { useAnonymousPlanDetail } from '@/hooks/useStatistics';
import { PlannerDialog, PlannerDialogBody } from './PlannerDialog';
import { DialogTitleBar } from './DialogTitleBar';
import { Button, CATEGORY_CODES, CATEGORY_NAMES, CATEGORY_ORDER, CategoryDot, resolveCategory } from '@/components/ui';
import { AlertCircle, Loader2, Info } from 'lucide-react';

interface AnonymousPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  anonymousId: string | null;
  departmentId?: string;
  planNumber: number;
  /** 연 버튼이 사라졌을 때(목록 갱신 등) 포커스를 돌려줄 대상 선택자, 앞에 있는 것부터 */
  fallbackFocus?: readonly string[];
}

const TERMS = ['spring', 'fall'] as const;

/**
 * 익명 수강계획 상세 (v2 대화상자 틀: PlannerDialog — body 포털, Tab 순환, Escape · ✕ · 바깥 클릭으로 닫힘,
 * 닫힌 뒤 연 버튼으로 포커스 복귀). 본문은 수강 계획 화면의 로드맵처럼 학년 열(위 2px Ink 선 머리) 안에 1·2학기 패널.
 * 모바일에서는 학년마다 학기를 세로로 쌓고 과목 행으로 보인다.
 */
export function AnonymousPlanModal({
  isOpen,
  onClose,
  anonymousId,
  departmentId,
  planNumber,
  fallbackFocus,
}: AnonymousPlanModalProps) {
  const titleId = useId();
  const descId = useId();
  const { data, isLoading, isError, error, refetch, isFetching } = useAnonymousPlanDetail(isOpen ? anonymousId : null, departmentId);
  const isNotFound = isError && error?.status === 404;

  // 열려 있는 동안 뒤 화면 스크롤을 막는다
  useEffect(() => {
    if (!isOpen) return;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Auto-close on 404
  useEffect(() => {
    if (isNotFound) {
      const timer = setTimeout(onClose, 2000);
      return () => clearTimeout(timer);
    }
  }, [isNotFound, onClose]);

  if (!isOpen) return null;

  const semesters = data?.semesters ?? [];
  const years = Array.from(new Set(semesters.map((s) => s.year))).sort((a, b) => a - b);
  const courseCount = semesters.reduce((sum, s) => sum + s.courses.length, 0);
  const usedCategories = new Set(semesters.flatMap((s) => s.courses.map((c) => resolveCategory(c.category))));

  return (
    <PlannerDialog
      onClose={onClose}
      labelledBy={titleId}
      describedBy={data ? descId : undefined}
      initialFocus="container"
      closeOnBackdrop
      fallbackFocus={fallbackFocus}
      className="max-w-[960px]"
    >
      <DialogTitleBar
        id={titleId}
        title={`계획 ${planNumber}`}
        description={data ? `총 ${data.totalCredits}학점 · ${courseCount}과목` : undefined}
        descriptionId={descId}
        onClose={onClose}
      />

      <PlannerDialogBody className="pt-3 pb-5">
        {isLoading && (
          <div role="status" className="flex items-center justify-center gap-2 py-16 text-[13px] text-ink-2">
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
            계획을 불러오는 중...
          </div>
        )}

        {isError && (
          <div role="alert" className="flex flex-col items-center gap-1 py-16 text-center">
            <AlertCircle aria-hidden="true" className="mb-2 h-6 w-6 text-negative" />
            <p className="m-0 text-[15px] font-semibold text-ink">
              {isNotFound ? '이 계획 정보가 갱신되었습니다.' : '수강 계획을 불러오지 못했습니다.'}
            </p>
            {isNotFound ? (
              <p className="m-0 text-[13px] leading-[18px] text-ink-2">목록을 새로고침합니다...</p>
            ) : (
              <Button variant="outline" onClick={() => refetch()} disabled={isFetching} className="mt-2 max-md:h-11">
                다시 시도
              </Button>
            )}
          </div>
        )}

        {data && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-start gap-x-3 gap-y-6">
              {years.map((year) => {
                const yearSemesters = semesters.filter((s) => s.year === year);
                const yearCredits = yearSemesters.reduce(
                  (sum, s) => sum + s.courses.reduce((c, course) => c + course.credits, 0),
                  0
                );
                return (
                  <div key={year} className="flex min-w-0 flex-[1_1_196px] flex-col gap-1.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b-2 border-ink pb-2">
                      <h3 className="m-0 text-[17px] leading-6 font-bold tracking-[-0.02em] text-ink">{year}학년</h3>
                      <span className="text-[12px] leading-4 text-ink-2">{yearCredits}학점</span>
                    </div>
                    <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2 md:gap-1">
                      {TERMS.map((term) => {
                        const semester = yearSemesters.find((s) => s.term === term);
                        return semester ? (
                          <ReadOnlySemesterColumn key={term} semester={semester} />
                        ) : (
                          // 과목이 없는 학기는 자리만 (수강 계획 로드맵의 '아직 추가하지 않은 학기'와 같은 점선)
                          <div
                            key={term}
                            className="hidden min-h-[66px] min-w-0 rounded-[10px] border-[1.5px] border-dashed border-line-strong px-1.5 py-2.5 text-center text-[13px] leading-[18px] font-semibold text-ink-2 md:block"
                          >
                            <span className="sr-only">{year}학년 </span>
                            {term === 'spring' ? '1학기' : '2학기'}
                            <span className="sr-only">, 과목 없음</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {usedCategories.size > 0 && (
              <ul aria-label="이수구분 색" className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 border-t border-line p-0 pt-3.5">
                {CATEGORY_ORDER.filter((category) => usedCategories.has(category)).map((category) => (
                  <li key={category} className="inline-flex items-center gap-1.5 text-[12px] leading-4 text-ink-2">
                    <CategoryDot category={category} />
                    <span className="font-bold text-ink">{CATEGORY_CODES[category]}</span>
                    {CATEGORY_NAMES[category]}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </PlannerDialogBody>

      {/* Footer - Privacy Notice */}
      <div className="flex shrink-0 items-start gap-1.5 border-t border-line px-5 py-3 text-[12px] leading-4 text-ink-2 md:px-6">
        <Info aria-hidden="true" className="mt-px h-3.5 w-3.5 shrink-0" />
        <p className="m-0">이 계획은 익명으로 공유되며, 작성자의 개인정보는 포함되지 않습니다.</p>
      </div>
    </PlannerDialog>
  );
}

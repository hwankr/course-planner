'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Button, Notice, SegmentedControl } from '@/components/ui';
import type { Term } from '@/types';
import { PlannerDialog, PlannerDialogBody, PlannerDialogFooter, PlannerDialogHeader, focusSelector } from './PlannerDialog';

interface AddSemesterDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (year: number, term: Term) => void;
  existingSemesters: Array<{ year: number; term: Term }>;
  isLoading?: boolean;
  /** 열 때 미리 고를 학기 (로드맵의 빈 학기 칸에서 열었을 때). 없으면 마지막 학기 다음 학기 */
  initialSemester?: { year: number; term: Term } | null;
}

const YEAR_OPTIONS = [1, 2, 3, 4, 5, 6].map((grade) => ({ value: grade, label: `${grade}학년` }));
const TERM_OPTIONS = [
  { value: 'spring' as Term, label: '1학기' },
  { value: 'fall' as Term, label: '2학기' },
];

export function AddSemesterDialog({
  isOpen,
  onClose,
  onAdd,
  existingSemesters,
  isLoading = false,
  initialSemester = null,
}: AddSemesterDialogProps) {
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [term, setTerm] = useState<Term>('spring');

  // Smart defaults algorithm
  const calculateDefaults = useCallback(() => {
    if (initialSemester) {
      return { year: initialSemester.year, term: initialSemester.term };
    }

    if (existingSemesters.length === 0) {
      return {
        year: 1,
        term: 'spring' as Term,
      };
    }

    // Sort by year, then by term (spring < fall)
    const sorted = [...existingSemesters].sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      return a.term === 'spring' ? -1 : 1;
    });

    const last = sorted[sorted.length - 1];

    if (last.term === 'spring') {
      return { year: last.year, term: 'fall' as Term };
    } else {
      return { year: Math.min(last.year + 1, 6), term: 'spring' as Term };
    }
  }, [existingSemesters, initialSemester]);

  // Apply defaults once per opening; background refetches must not reset a selection.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpen.current) {
      const defaults = calculateDefaults();
      // Use queueMicrotask to avoid synchronous setState in effect
      queueMicrotask(() => {
        setYear(defaults.year);
        setTerm(defaults.term);
      });
    }
    wasOpen.current = isOpen;
  }, [isOpen, calculateDefaults]);

  // Check for duplicates
  const isDuplicate = existingSemesters.some(
    (s) => s.year === year && s.term === term
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDuplicate && !isLoading) {
      onAdd(year, term);
    }
  };

  if (!isOpen) return null;

  // 포커스 관리 + Escape 닫기는 PlannerDialog(useDialogFocus)가 맡는다.
  // Escape는 document 단계에서 먼저 처리해 planner의 window Escape(학기 선택 해제)보다 앞선다.
  return (
    <PlannerDialog
      onClose={onClose}
      labelledBy="add-semester-title"
      closeOnBackdrop
      // 연 버튼을 쓸 수 없을 때(화면을 돌려 배치가 바뀜): 같은 학기의 빈 칸 '추가'(추가됐으면 그 학기 머리 · '과목 추가') → 같은 역할의 '학기 추가'
      fallbackFocus={
        initialSemester
          ? [
              focusSelector('add-semester', initialSemester),
              focusSelector('semester-head', initialSemester),
              focusSelector('semester-add-course', initialSemester),
              focusSelector('add-semester', null),
              focusSelector('add-semester'),
            ]
          : [focusSelector('add-semester', null), focusSelector('add-semester')]
      }
    >
      <PlannerDialogHeader id="add-semester-title" title="학기 추가" description="계획에 넣을 학기를 고르세요." />
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <PlannerDialogBody className="flex flex-col gap-5">
          {/* Grade Year Selector */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[18px] font-semibold text-ink">학년</span>
            <SegmentedControl
              aria-label="학년"
              options={YEAR_OPTIONS.map((o) => ({ ...o, disabled: isLoading }))}
              value={year}
              onChange={setYear}
              fullWidth
            />
          </div>

          {/* Term Selector */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[18px] font-semibold text-ink">학기</span>
            <SegmentedControl
              aria-label="학기"
              options={TERM_OPTIONS.map((o) => ({ ...o, disabled: isLoading }))}
              value={term}
              onChange={setTerm}
              fullWidth
            />
          </div>

          {/* Duplicate Warning */}
          {isDuplicate && (
            <Notice tone="negative" role="alert">
              {year}학년 {term === 'spring' ? '1학기' : '2학기'}는 이미 추가되어 있습니다.
            </Notice>
          )}
        </PlannerDialogBody>

        {/* Action Buttons */}
        <PlannerDialogFooter>
          <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={isLoading}>
            취소
          </Button>
          <Button
            type="submit"
            size="lg"
            disabled={isDuplicate || isLoading}
            isLoading={isLoading}
            className="min-w-[112px]"
          >
            추가
          </Button>
        </PlannerDialogFooter>
      </form>
    </PlannerDialog>
  );
}

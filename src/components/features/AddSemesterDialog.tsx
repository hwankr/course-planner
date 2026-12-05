'use client';

import { useState, useCallback } from 'react';
import { Button, Notice, SegmentedControl } from '@/components/ui';
import type { Term } from '@/types';
import { PlannerDialog, PlannerDialogBody, PlannerDialogFooter, PlannerDialogHeader, focusSelector } from './PlannerDialog';

interface AddSemesterDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (year: number, term: Term) => void;
  existingSemesters: Array<{ year: number; term: Term }>;
  /** 고를 수 있는 학년 (수강 계획: 4학년 뒤의 5·6학년 — 1–4학년의 학기는 처음부터 있다) */
  years: readonly number[];
  isLoading?: boolean;
  /** 열 때 미리 고를 학기 (로드맵의 빈 학기 칸에서 열었을 때). 없으면 아직 없는 첫 학기 */
  initialSemester?: { year: number; term: Term } | null;
}

const TERM_OPTIONS = [
  { value: 'spring' as Term, label: '1학기' },
  { value: 'fall' as Term, label: '2학기' },
];

export function AddSemesterDialog({
  isOpen,
  onClose,
  onAdd,
  existingSemesters,
  years,
  isLoading = false,
  initialSemester = null,
}: AddSemesterDialogProps) {
  const [year, setYear] = useState<number>(years[0] ?? 1);
  const [term, setTerm] = useState<Term>('spring');

  // 이미 있는 학기는 고를 수 없다 (학년은 두 학기가 다 있으면, 학기는 그 학년에 이미 있으면 비활성)
  const isTaken = useCallback(
    (y: number, t: Term) => existingSemesters.some((s) => s.year === y && s.term === t),
    [existingSemesters]
  );
  const isAvailable = (y: number, t: Term) => years.includes(y) && !isTaken(y, t);

  // 열 때 고를 학기: 빈 칸에서 열었으면 그 학기, 아니면 아직 없는 첫 학기
  const calculateDefaults = useCallback(() => {
    if (initialSemester && years.includes(initialSemester.year) && !isTaken(initialSemester.year, initialSemester.term)) {
      return { year: initialSemester.year, term: initialSemester.term };
    }
    for (const y of years) {
      for (const { value: t } of TERM_OPTIONS) {
        if (!isTaken(y, t)) return { year: y, term: t };
      }
    }
    return { year: years[0] ?? 1, term: 'spring' as Term };
  }, [years, isTaken, initialSemester]);

  // Apply defaults once per opening; background refetches must not reset a selection.
  // 열리는 렌더에서 바로 고친다 — 지난번에 추가한(이제는 이미 있는) 학기가 한 번이라도 고른 채 그려지지 않게.
  const [wasOpen, setWasOpen] = useState(false);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      const defaults = calculateDefaults();
      setYear(defaults.year);
      setTerm(defaults.term);
    }
  }

  // Check for duplicates (고를 수 없는 학기 — 열어 둔 사이 다른 곳에서 추가된 경우)
  const isDuplicate = !isAvailable(year, term);

  // 학년을 바꿨는데 고른 학기가 그 학년에 이미 있으면 남은 학기로 옮긴다
  const handleYearChange = (next: number) => {
    setYear(next);
    if (isTaken(next, term)) {
      const free = TERM_OPTIONS.find((o) => !isTaken(next, o.value));
      if (free) setTerm(free.value);
    }
  };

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
      <PlannerDialogHeader id="add-semester-title" title="학기 추가" description="4학년 뒤에 더 다닐 학기를 고르세요." />
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <PlannerDialogBody className="flex flex-col gap-5">
          {/* Grade Year Selector */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[18px] font-semibold text-ink">학년</span>
            <SegmentedControl
              aria-label="학년"
              options={years.map((y) => ({
                value: y,
                label: `${y}학년`,
                disabled: isLoading || TERM_OPTIONS.every((o) => isTaken(y, o.value)),
              }))}
              value={year}
              onChange={handleYearChange}
              fullWidth
            />
          </div>

          {/* Term Selector */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[18px] font-semibold text-ink">학기</span>
            <SegmentedControl
              aria-label="학기"
              options={TERM_OPTIONS.map((o) => ({ ...o, disabled: isLoading || isTaken(year, o.value) }))}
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

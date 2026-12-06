'use client';

import { useId } from 'react';
import { Button } from '@/components/ui';
import type { CurrentSemester } from '@/types';
import { CurrentSemesterPicker } from './CurrentSemesterPicker';

interface CurrentSemesterBannerProps {
  /** 드롭다운에 보이는 학기 (처음엔 추정값 — 바꿔도 저장하지 않는다) */
  value: CurrentSemester;
  choices: readonly CurrentSemester[];
  onChange: (value: CurrentSemester) => void;
  /** '이대로 시작' — 이때 저장한다 */
  onStart: () => void;
  /** 저장 중 */
  starting?: boolean;
}

/**
 * 수강 중인 학기를 아직 고르지 않은 계획의 배너 (플래너 본문 맨 위). 제목 · 드롭다운 · '이대로 시작'만 둔다.
 * 드롭다운과 버튼은 제목 바로 뒤(왼쪽)에 붙이고, 좁으면 둘이 함께 제목 아래로 내려간다. 내보내기 결과물에는 넣지 않는다.
 */
export function CurrentSemesterBanner({ value, choices, onChange, onStart, starting = false }: CurrentSemesterBannerProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      data-export-ignore
      className="flex flex-wrap items-center gap-x-3.5 gap-y-2.5 rounded-[12px] bg-accent-tint px-4 py-3.5"
    >
      <h2 id={titleId} className="m-0 text-[15px] leading-[22px] font-bold tracking-[-0.02em] text-ink">
        수강 중인 학기를 골라 주세요
      </h2>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2.5">
        <CurrentSemesterPicker value={value} choices={choices} onChange={onChange} ariaLabel="수강 중인 학기" disabled={starting} />
        <Button type="button" size="sm" onClick={onStart} isLoading={starting} className="h-[34px] max-md:h-11 max-md:px-4">
          이대로 시작
        </Button>
      </div>
    </section>
  );
}

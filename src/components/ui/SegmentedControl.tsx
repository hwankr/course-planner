'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { HIT_AREA_44, HIT_AREA_44_MOBILE } from './hitArea';

// v2 세그먼트 필터. 디자인에 두 모양이 있다.
// - fill (Mobile '학년 선택'·'학기 전환'): Fill 바탕 홈, 선택 칸은 흰 면 + 1px Line strong + 굵은 Ink.
// - navy (Components "필터 · 학기 머리" After): 흰 바탕 + 1px Line 홈, 선택 칸은 남색 면 + 흰 글자.
// 화면 아트보드(fill)가 우선이고, navy는 Components 열에만 있다.
// 의미: 디자인처럼 role="group" 안의 토글 버튼(aria-pressed)로 만든다.

export interface SegmentedOption<T extends string | number> {
  value: T;
  label: React.ReactNode;
  /** 보조기기용 이름 (라벨이 아이콘·숫자뿐일 때) */
  ariaLabel?: string;
  disabled?: boolean;
}

// 옵션이 한 줄에 들어가지 않으면 줄을 바꾼다(아래 columnTemplate·INLINE_WRAP). 한 줄일 때는 세로 간격이 쓰이지 않아 디자인 모양 그대로다.
// 줄 사이 간격은 위아래로 넓힌 조작 영역(44px)이 옆 줄과 겹치지 않는 값이다(hitArea.ts 원칙 — 넓힌 영역은 자기 칸 안):
// fill 은 40px 칸의 위아래 2px씩 → 4px, navy 는 모바일에서 32px 칸의 위아래 6px씩 → 12px(데스크톱은 넓히지 않으므로 가로와 같은 2px).
// --seg-min: 같은 너비 칸이 줄바꿈 없이 좁아질 수 있는 하한 = 옵션의 최소 폭(fill 항상 44px, navy 모바일만 44px · 데스크톱 0).
const TRACK = {
  fill: 'gap-x-[3px] gap-y-1 rounded-[12px] bg-fill p-[3px] [--seg-min:44px]',
  // navy 는 데스크톱 모양(홈 높이 42). 모바일에서는 옵션의 44px 조작 영역이 홈 밖으로 나가지 않게 위아래 여백만 6px(홈 46).
  navy: 'gap-x-0.5 gap-y-0.5 rounded-[11px] border border-line bg-surface p-1 max-md:gap-y-3 max-md:py-1.5 max-md:[--seg-min:44px]',
} as const;

/** 옵션 사이 가로 간격(px) — TRACK 의 gap-x 와 같은 값 */
const GAP_X_PX = { fill: 3, navy: 2 } as const;

// 인라인 배치: 옵션에 최소 폭(44px)이 있는 곳에서는 넘칠 때 줄을 바꾼다(줄이지 못해 홈 밖으로 넘치거나 겹치지 않게).
// navy 데스크톱은 최소 폭이 없어 예전처럼 줄어들고, 긴 라벨은 자기 버튼 안에서 말줄임된다.
const INLINE_WRAP = { fill: 'flex-wrap', navy: 'max-md:flex-wrap' } as const;

/**
 * 같은 너비 칸(fullWidth)의 열 정의. 한 칸 몫((100% − 간격) / n)이 --seg-min(44px) 이상이면 n칸 한 줄로 같은 너비이고,
 * 그보다 좁아지면 --seg-min 칸이 들어가는 만큼만 한 줄에 담고 다음 줄로 넘긴다 — 칸이 버튼 최소 폭보다 좁아져
 * 버튼이 옆 칸 위로 겹치지 않게 한다(T1 검증 4라운드 major 2). 0.1px 는 반올림으로 n칸이 n−1칸이 되지 않게 덜어 낸 여유다.
 */
function columnTemplate(count: number, variant: keyof typeof TRACK) {
  const share = `calc((100% - ${(count - 1) * GAP_X_PX[variant]}px) / ${count} - 0.1px)`;
  return `repeat(auto-fill, minmax(max(var(--seg-min, 0px), ${share}), 1fr))`;
}

// 보이는 높이는 디자인대로(fill 40 · navy 32). 조작 영역은 44px:
// fill은 홈 안쪽 여백(3px) 안에서 위아래로 넓히고(항상), navy는 데스크톱 모양이라 모바일에서만 넓힌다.
// 너무 짧은 라벨도 44px 폭을 갖게 최소 폭을 둔다(디자인 라벨 '1학년' 등은 이미 더 넓다).
// 라벨은 안쪽 span 에서 말줄임한다 — 칸보다 긴 라벨이 옆 버튼 위에 그려져 그 글자를 누르면 옆 옵션이 선택되던 문제(4라운드 major 2).
const OPTION = {
  fill: `h-10 min-w-11 rounded-[9px] border px-3 text-[14px] ${HIT_AREA_44}`,
  navy: `h-8 rounded-[7px] px-3.5 text-[14px] max-md:min-w-11 ${HIT_AREA_44_MOBILE}`,
} as const;

const OPTION_STATE = {
  fill: {
    on: 'border-line-strong bg-surface font-bold text-ink',
    off: 'border-transparent bg-transparent font-medium text-ink-2 hover:text-ink',
  },
  navy: {
    on: 'bg-navy font-semibold text-white',
    off: 'bg-transparent font-medium text-ink-2 hover:bg-fill hover:text-ink',
  },
} as const;

export interface SegmentedControlProps<T extends string | number> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  /** 그룹 이름 (필수 — 예: "학년 선택") */
  'aria-label': string;
  variant?: keyof typeof TRACK;
  /** true면 칸을 같은 너비로 채운다 (Mobile 학년 4칸) */
  fullWidth?: boolean;
  className?: string;
  optionClassName?: string;
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  'aria-label': ariaLabel,
  variant = 'fill',
  fullWidth = false,
  className,
  optionClassName,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        fullWidth ? 'grid w-full' : cn('inline-flex max-w-full', INLINE_WRAP[variant]),
        TRACK[variant],
        className
      )}
      style={fullWidth ? { gridTemplateColumns: columnTemplate(options.length, variant) } : undefined}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={active}
            aria-label={option.ariaLabel}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex min-w-0 cursor-pointer items-center justify-center whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40',
              OPTION[variant],
              active ? OPTION_STATE[variant].on : OPTION_STATE[variant].off,
              optionClassName
            )}
          >
            {/* 보이는 라벨은 자기 버튼 안에서만 그린다. 칸이 좁으면 예전처럼 좌우 안쪽 여백까지 써서 가운데에 그리고
                (줄어들지 않는 span 을 가운데 정렬하면 양쪽으로 같게 넘친다), 버튼 안쪽 경계에서 4px 앞까지(내용 폭 + 16px)도
                모자랄 때만 말줄임한다 — 짧은 라벨이 좁은 칸에서 '…'로 바뀌지 않게. 최대 폭의 %는 버튼 고유 폭 계산에서 무시되므로
                디자인 폭은 그대로다. 버튼의 접근 가능한 이름은 잘리지 않은 전체 라벨이고, 글자 라벨이면 title 로 전체를 보인다. */}
            <span
              className="max-w-[calc(100%+16px)] shrink-0 truncate"
              title={typeof option.label === 'string' || typeof option.label === 'number' ? String(option.label) : undefined}
            >
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

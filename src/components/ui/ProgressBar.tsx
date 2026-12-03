import * as React from 'react';
import { cn } from '@/lib/utils';

// v2 3단 채움 진행 바 (Foundations "진행 바도 같은 순서", Components "요건 요약"·"요건 행",
// Main·Mobile 머리): 이수 → 수강중 → 예정 → 미계획(바탕). 칸 사이 2px.
//
// 톤 두 가지가 디자인에 있다.
// - navy  : 이수 Navy · 수강중 Accent · 예정 Accent line, 바탕 Track (Foundations · Components · Landing)
// - accent: 이수 Accent · 수강중 Accent 50% · 예정 Accent 22%, 바탕 Line (Main · Mobile 수강 계획 화면)

export const PROGRESS_TONE_CLASS = {
  navy: {
    track: 'bg-track',
    completed: 'bg-navy',
    enrolled: 'bg-accent',
    planned: 'bg-accent-line',
  },
  accent: {
    track: 'bg-line',
    completed: 'bg-accent',
    enrolled: 'bg-accent-mid',
    planned: 'bg-accent-low',
  },
} as const;

export type ProgressTone = keyof typeof PROGRESS_TONE_CLASS;

const SIZE_CLASS = {
  /** 12px · 둥글기 6 (요건 요약 큰 바) */
  lg: 'h-3 rounded-[6px]',
  /** 10px · 둥글기 5 (수강 계획 머리) */
  md: 'h-2.5 rounded-[5px]',
  /** 8px · 둥글기 4 (랜딩 미리보기 요건 행) */
  sm: 'h-2 rounded-[4px]',
  /** 6px · 둥글기 3 (요건 행) */
  xs: 'h-1.5 rounded-[3px]',
  /** 4px · 둥글기 2 (하위 요건) */
  xxs: 'h-1 rounded-[2px]',
} as const;

export type ProgressSize = keyof typeof SIZE_CLASS;

const SEGMENT_KEYS = ['completed', 'enrolled', 'planned'] as const;
/** 칸 사이 간격 (gap-0.5) */
const SEGMENT_GAP_PX = 2;

export interface ProgressSegments {
  completed?: number;
  enrolled?: number;
  planned?: number;
}

/**
 * 각 구간의 유효 값(입력과 같은 단위, 예: 학점). total 안에서 이수 → 수강중 → 예정 순서로 남은 몫만큼 자른다.
 * 백분율로 바꾸기 전에 원래 단위로 자르므로, 앞 구간이 total을 정확히 채우면 뒤 구간은 정확히 0이다
 * (백분율을 빼며 자르면 1e−14% 같은 부동소수 잔여값이 남아 유령 칸이 생겼다).
 * 음수·NaN 은 0, total 이 0 이하이면 모두 0. 진행 바와 범례 숫자가 같은 값을 쓰도록 export 한다.
 */
export function clampProgressSegments(
  { completed = 0, enrolled = 0, planned = 0 }: ProgressSegments,
  total: number
) {
  if (!(total > 0)) return { completed: 0, enrolled: 0, planned: 0 };
  const value = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  // 남은 몫. 정수끼리의 뺄셈은(2^53 미만에서) 정확하므로 양수 잔여를 모두 보존한다(예: 10억에서 1).
  // 소수가 끼면 합산·뺄셈의 반올림 오차(피연산자 크기 × Number.EPSILON × 4, 예: 0.3 − (0.1 + 0.2))만 0으로 보고,
  // 그보다 큰 표현 가능한 양수 잔여(예: 120 에서 2⁻²⁴)는 보존한다(T1-fix3).
  const remaining = (used: number) => {
    const rest = total - used;
    if (Number.isInteger(total) && Number.isInteger(used)) return rest > 0 ? rest : 0;
    const roundingError = Math.max(Math.abs(total), Math.abs(used)) * Number.EPSILON * 4;
    return rest > roundingError ? rest : 0;
  };
  const c = Math.min(value(completed), total);
  const e = Math.min(value(enrolled), remaining(c));
  const p = Math.min(value(planned), remaining(c + e));
  return { completed: c, enrolled: e, planned: p };
}

/** 세 값과 전체에서 칸 너비(%)를 계산한다 — clampProgressSegments 의 유효 값을 백분율로 바꾼 것 */
export function getProgressWidths(segments: ProgressSegments, total: number) {
  const v = clampProgressSegments(segments, total);
  if (!(total > 0)) return v;
  const pct = (x: number) => (x / total) * 100;
  return { completed: pct(v.completed), enrolled: pct(v.enrolled), planned: pct(v.planned) };
}

export interface ProgressBarProps extends ProgressSegments {
  /** 전체(예: 졸업 학점). 세 값은 같은 단위로 넘긴다. */
  total: number;
  tone?: ProgressTone;
  size?: ProgressSize;
  /**
   * 보조기기용 설명 — 예: "전체 130학점 중 이수 81, 수강중 15, 예정 21".
   * 있으면 role="img"로 읽히고, 없으면 장식(aria-hidden)으로 둔다(옆에 숫자가 있을 때).
   */
  label?: string;
  className?: string;
}

/** 3단 채움 진행 바: 이수 → 수강중 → 예정 → 미계획 */
export function ProgressBar({
  completed,
  enrolled,
  planned,
  total,
  tone = 'navy',
  size = 'md',
  label,
  className,
}: ProgressBarProps) {
  const values = clampProgressSegments({ completed, enrolled, planned }, total);
  const widths = getProgressWidths(values, total);
  const colors = PROGRESS_TONE_CLASS[tone];
  const a11y = label ? { role: 'img' as const, 'aria-label': label } : { 'aria-hidden': true as const };
  // 유효 값(학점 단위)이 0보다 큰 칸만 그린다
  const visible = SEGMENT_KEYS.filter((key) => values[key] > 0);
  // 칸 사이 2px 간격을 뺀 폭을 비율대로 나눈다(합이 100%면 마지막 칸이 트랙 끝에 정확히 닿는다).
  // 0보다 큰 칸은 최소 2px로 보이게 하고, 넘치는 몫은 줄어들 수 있는(shrink) 큰 칸이 흡수한다.
  const gapTotal = Math.max(0, visible.length - 1) * SEGMENT_GAP_PX;

  return (
    <div {...a11y} className={cn('flex gap-0.5 overflow-hidden', SIZE_CLASS[size], colors.track, className)}>
      {visible.map((key) => (
        <span
          key={key}
          className={cn('block min-w-[2px] transition-[width] duration-200 ease-out', colors[key])}
          style={{ width: gapTotal > 0 ? `calc((100% - ${gapTotal}px) * ${widths[key] / 100})` : `${widths[key]}%` }}
        />
      ))}
    </div>
  );
}

export interface ProgressLegendItem {
  key: 'completed' | 'enrolled' | 'planned' | 'unplanned';
  label: React.ReactNode;
  value: React.ReactNode;
}

const DEFAULT_LEGEND_LABEL = {
  completed: '이수',
  enrolled: '수강중',
  planned: '예정',
  unplanned: '미계획',
} as const;

export interface ProgressLegendProps {
  items: Array<Partial<Pick<ProgressLegendItem, 'label'>> & Omit<ProgressLegendItem, 'label'>>;
  tone?: ProgressTone;
  className?: string;
}

/**
 * 진행 바 범례 (Main 머리: 10px 칸 + 이름 + 굵은 숫자). 13/18 Ink2.
 * 숫자는 호출처가 넘긴다 — 진행 바와 같은 값을 보이려면 clampProgressSegments() 의 유효 값을 넘긴다
 * (미계획 = total − 세 유효 값의 합).
 */
export function ProgressLegend({ items, tone = 'navy', className }: ProgressLegendProps) {
  const colors = PROGRESS_TONE_CLASS[tone];
  return (
    <ul className={cn('m-0 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[13px] leading-[18px] text-ink-2', className)}>
      {items.map((item) => (
        <li key={item.key} className="inline-flex items-center gap-[7px]">
          <span
            aria-hidden="true"
            className={cn('h-2.5 w-2.5 rounded-[3px]', item.key === 'unplanned' ? colors.track : colors[item.key])}
          />
          {item.label ?? DEFAULT_LEGEND_LABEL[item.key]}
          <span className="-ml-0.5 font-bold text-ink">{item.value}</span>
        </li>
      ))}
    </ul>
  );
}

import type { RequirementCategory } from '@/types';
import { cn } from '@/lib/utils';
import { CATEGORY_SOLID_BG_CLASS, CATEGORY_SOLID_BORDER_CLASS } from '@/components/ui/CategoryDot';
import styles from './PlanBlocks.module.css';

// 학기별 과목 블록 그림 (Login 소개 면 · Landing 히어로 · Landing '다른 사람들의 수강 계획' 타일).
// 블록 하나가 과목 하나, 색은 이수구분, 높이는 학점(3학점 = 큰 블록, 2학점 = 작은 블록),
// 테두리만 있는 블록은 아직 예정인 과목이다. 실제 데이터가 아닌 고정 예시라 전부 장식(aria-hidden)이고,
// 예시라는 설명은 호출처가 figcaption 으로 보인다.

type Block = readonly [RequirementCategory, 3 | 2];
export interface PlanColumn {
  /** 예정 학기 — 블록을 테두리로 그린다 */
  planned?: boolean;
  /** 아래에서 위로 쌓이는 순서 */
  blocks: readonly Block[];
}

const MR = 'major_required';
const MC = 'major_compulsory';
const ME = 'major_elective';
const GR = 'general_required';
const GE = 'general_elective';
const FE = 'free_elective';

/** 예시 4년 계획 (8학기, 130학점) — 디자인 Login · Landing 히어로와 같은 값 */
export const EXAMPLE_PLAN: readonly PlanColumn[] = [
  { blocks: [[MR, 3], [MC, 3], [GR, 3], [ME, 3], [GR, 2], [GE, 2], [FE, 2]] },
  { blocks: [[MR, 3], [MR, 3], [MC, 3], [GR, 3], [GR, 2], [GE, 2], [FE, 2]] },
  { blocks: [[MR, 3], [MR, 3], [MC, 3], [ME, 3], [GR, 3], [GE, 2]] },
  { blocks: [[MR, 3], [MC, 3], [ME, 3], [ME, 3], [GR, 3], [FE, 2]] },
  { planned: true, blocks: [[MR, 3], [ME, 3], [ME, 3], [ME, 3], [GR, 2], [GE, 2]] },
  { planned: true, blocks: [[MR, 3], [ME, 3], [ME, 3], [GE, 3], [GE, 2], [FE, 2]] },
  { planned: true, blocks: [[MR, 3], [ME, 3], [ME, 3], [ME, 3], [FE, 3]] },
  { planned: true, blocks: [[MR, 3], [ME, 3], [ME, 3], [GE, 2], [FE, 2]] },
];

/** Landing '다른 사람들의 수강 계획 참고' 타일의 익명 학생 두 명 (디자인 값, 아직 채우지 않은 학기는 빈 칸) */
export const PEER_PLAN_A: readonly PlanColumn[] = [
  { blocks: [[MR, 3], [MC, 3], [GR, 3], [ME, 3], [GR, 2], [GE, 2], [FE, 2]] },
  { blocks: [[MR, 3], [MR, 3], [MC, 3], [ME, 3], [GR, 3], [GE, 2]] },
  { blocks: [[MR, 3], [MR, 3], [MC, 3], [ME, 3], [GR, 3]] },
  { blocks: [[MR, 3], [ME, 3], [ME, 3], [GE, 2], [FE, 3]] },
  { blocks: [[MR, 3], [ME, 3], [ME, 3], [ME, 3], [GE, 3]] },
  { blocks: [[MR, 3], [ME, 3], [ME, 3], [ME, 3], [GE, 3], [FE, 2]] },
  { blocks: [] },
  { blocks: [] },
];

export const PEER_PLAN_B: readonly PlanColumn[] = [
  { blocks: [[MR, 3], [MC, 3], [GR, 3], [ME, 3], [GR, 2], [GE, 2], [FE, 2]] },
  { blocks: [[MR, 3], [MR, 3], [MC, 3], [ME, 3], [GR, 3], [GE, 2]] },
  { blocks: [[MR, 3], [MR, 3], [MC, 3], [ME, 3], [ME, 3], [FE, 2]] },
  { blocks: [[MR, 3], [ME, 3], [ME, 3], [GR, 3], [GR, 2], [GE, 2]] },
  { blocks: [] },
  { blocks: [] },
  { blocks: [] },
  { blocks: [] },
];

// 크기별 치수 (디자인 인라인 값): 그림 높이 · 학기 사이 · 블록 사이 · 둥글기 · 3학점/2학점 블록 높이
const SIZE = {
  /** Landing 히어로: 높이 286, 학기 사이 10, 블록 사이 3, 둥글기 5, 40.2 / 26.8 */
  lg: { grid: 'h-[286px] gap-2.5', column: 'gap-[3px]', block: 'rounded-[5px]', 3: 'basis-[40.2px]', 2: 'basis-[26.8px]' },
  /** Login 소개 면: 높이 124, 학기 사이 8, 블록 사이 2, 둥글기 3, 16.2 / 10.8 */
  md: { grid: 'h-[124px] gap-2', column: 'gap-0.5', block: 'rounded-[3px]', 3: 'basis-[16.2px]', 2: 'basis-[10.8px]' },
  /** Landing 기능 타일: 높이 84, 학기 사이 2, 블록 사이 1, 둥글기 1.5, 10.8 / 7.2 */
  xs: { grid: 'h-[84px] gap-0.5', column: 'gap-px', block: 'rounded-[1.5px]', 3: 'basis-[10.8px]', 2: 'basis-[7.2px]' },
} as const;

// 학기마다 70ms 씩 늦게 자란다 (디자인 Landing 의 열별 인라인 animation-delay 0–490ms).
// 지연은 디자인처럼 열마다 인라인 style 로 준다 — 모듈의 animation 축약(지연 0)이 유틸리티 클래스의
// animation-delay 를 덮어 여덟 열이 동시에 자라던 문제를 피한다(인라인 style 이 클래스보다 우선).
const RISE_STEP_MS = 70;

export interface PlanBlocksProps {
  columns: readonly PlanColumn[];
  size: keyof typeof SIZE;
  /** 블록이 아래에서 자라나는 애니메이션 (Landing 히어로). 움직임 줄이기 설정에서는 멈춘다 */
  rise?: boolean;
  className?: string;
}

/** 8학기 블록 그림. 장식이므로 보조기기에서 숨긴다(설명 글은 호출처의 figcaption). */
export function PlanBlocks({ columns, size, rise = false, className }: PlanBlocksProps) {
  const dims = SIZE[size];
  return (
    <div aria-hidden="true" className={cn('grid grid-cols-8 items-end', dims.grid, className)}>
      {columns.map((column, i) => (
        <span
          key={i}
          className={cn('flex min-w-0 flex-col-reverse', dims.column, rise && styles.rise)}
          style={rise ? { animationDelay: `${i * RISE_STEP_MS}ms` } : undefined}
        >
          {column.blocks.map(([category, credits], j) => (
            <span
              key={j}
              className={cn(
                'shrink-0 grow-0',
                dims.block,
                dims[credits],
                column.planned
                  ? ['border-[1.5px] bg-white/10', CATEGORY_SOLID_BORDER_CLASS[category]]
                  : CATEGORY_SOLID_BG_CLASS[category]
              )}
            />
          ))}
        </span>
      ))}
    </div>
  );
}

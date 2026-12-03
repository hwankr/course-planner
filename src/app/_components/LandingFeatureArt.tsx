import type { RequirementCategory } from '@/types';
import { cn } from '@/lib/utils';
import { CATEGORY_SOLID_BG_CLASS, CategoryCode } from '@/components/ui/CategoryDot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { PEER_PLAN_A, PEER_PLAN_B, PlanBlocks } from './PlanBlocks';

// 랜딩 '왜 YU 수강 플래너인가요?' 기능 4개 옆의 작은 그림 타일 (디자인 Landing #service).
// 220×164 흰 타일(1px Line, 둥글기 14, 여백 16). 고정 예시라 전부 장식이다.

function Tile({ children }: { children: React.ReactNode }) {
  return (
    <div
      aria-hidden="true"
      className="flex h-[164px] w-[220px] flex-[0_0_220px] flex-col justify-center gap-2.5 rounded-[14px] border border-line bg-surface p-4"
    >
      {children}
    </div>
  );
}

function CourseChip({
  category,
  name,
  lifted = false,
}: {
  category: RequirementCategory;
  name: string;
  lifted?: boolean;
}) {
  return (
    <span
      className={cn(
        'flex h-[34px] items-center gap-2 rounded-[9px] border px-2',
        lifted
          ? // 끌고 있는 블록: 살짝 기울어 떠 있다 (디자인 rotate −3° · translate 10,−4 · 그림자 Ink 40%)
            'border-line-strong bg-surface [transform:rotate(-3deg)_translate(10px,-4px)] shadow-[0_12px_20px_-10px_color-mix(in_srgb,var(--color-ink)_40%,transparent)]'
          : 'border-fill bg-fill'
      )}
    >
      <CategoryCode category={category} size="sm" decorative className="h-6 w-6 rounded-[6px] text-[11px]" />
      <span className="text-[13px] font-semibold">{name}</span>
    </span>
  );
}

/** 드래그앤드롭 플래너 */
export function DragArt() {
  return (
    <Tile>
      <CourseChip category="major_required" name="알고리즘" />
      <CourseChip category="major_elective" name="데이터베이스" lifted />
      <CourseChip category="general_required" name="확률과 통계" />
    </Tile>
  );
}

const REQUIREMENT_ROWS = [
  { label: '전공', completed: 54, enrolled: 9, planned: 6, total: 72 },
  { label: '교양', completed: 27, enrolled: 3, planned: 0, total: 36 },
  { label: '자유선택', completed: 0, enrolled: 0, planned: 3, total: 22 },
];

/** 졸업 요건 추적 */
export function RequirementArt() {
  return (
    <Tile>
      {REQUIREMENT_ROWS.map((row) => (
        <div key={row.label} className="flex flex-col gap-[5px]">
          <div className="flex justify-between gap-2 text-[12px] leading-4">
            <span className="font-semibold">{row.label}</span>
            <span className="font-bold">
              {row.completed} / {row.total}
            </span>
          </div>
          <ProgressBar completed={row.completed} enrolled={row.enrolled} planned={row.planned} total={row.total} size="sm" />
        </div>
      ))}
    </Tile>
  );
}

/** 다른 사람들의 수강 계획 참고 */
export function PeerPlansArt() {
  return (
    <Tile>
      <span className="flex items-end gap-4">
        {[
          { name: '익명 학생 A', plan: PEER_PLAN_A },
          { name: '익명 학생 B', plan: PEER_PLAN_B },
        ].map((peer) => (
          <span key={peer.name} className="flex min-w-0 flex-1 flex-col gap-1.5">
            <PlanBlocks columns={peer.plan} size="xs" />
            <span className="text-center text-[12px] leading-4 font-semibold text-ink-2">{peer.name}</span>
          </span>
        ))}
      </span>
    </Tile>
  );
}

const STAT_ROWS: { label: string; value: number; category: RequirementCategory }[] = [
  { label: '자료구조', value: 94.5, category: 'major_required' },
  { label: '데이터베이스', value: 72.7, category: 'major_elective' },
  { label: '미적분학', value: 55.5, category: 'general_required' },
];

/** 통계 기반 의사결정 */
export function StatisticsArt() {
  return (
    <Tile>
      {STAT_ROWS.map((row) => (
        <div key={row.label} className="flex flex-col gap-[5px]">
          <div className="flex justify-between gap-2 text-[12px] leading-4">
            <span className="font-semibold">{row.label}</span>
            <span className="font-bold">{row.value}%</span>
          </div>
          <span className="flex h-2 overflow-hidden rounded-[4px] bg-track">
            <span className={cn('rounded-[4px]', CATEGORY_SOLID_BG_CLASS[row.category])} style={{ width: `${row.value}%` }} />
          </span>
        </div>
      ))}
    </Tile>
  );
}

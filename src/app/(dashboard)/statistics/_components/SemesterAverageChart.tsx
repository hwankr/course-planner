import type { SemesterDistribution } from '@/types';

/** 막대 높이의 기준 학점 (Statistics.dc.html: credits / 21 × 120px) */
const MAX_SEMESTER_CREDITS = 21;
const BAR_AREA = 120;

/**
 * 학기별 평균 수강 현황 — 세로 막대 (Statistics.dc.html).
 * 칸마다 위에서부터 평균 학점(13/18 700) · 막대(흰 면 + 1px Control, 아래 2px Ink, 위 둥글기 6, 최대 120px) ·
 * "학년-학기"(13/16 700) · "N과목"(12/16 Ink 2). 칸 폭은 디자인의 8칸 기준(영역 폭을 8칸으로 나눈 폭)이고 데이터가 있는
 * 학기만 왼쪽부터 그린다 — 학기가 적어도 막대가 영역을 채울 만큼 넓어지지 않는다. 8칸을 넘으면 칸이 함께 좁아지고,
 * 36px 아래로는 줄지 않아 이 영역만 가로로 스크롤한다.
 * 보조기기에는 학기마다 한 문장으로 읽힌다.
 */
export function SemesterAverageChart({ semesters }: { semesters: SemesterDistribution[] }) {
  const columns = semesters.length;
  return (
    <>
      {/* relative: 안의 sr-only 글(absolute)이 이 스크롤 상자를 기준으로 놓이게 — 아니면 body 기준이 되어 학기가 많을 때 문서가 가로로 넓어진다 */}
      <div className="relative overflow-x-auto">
        <ol
          className="m-0 grid list-none items-end gap-[var(--chart-gap)] p-0 [--chart-gap:4px] md:[--chart-gap:8px]"
          // 칸 수는 데이터에 따라 다르다. 칸 폭의 상한은 8칸 기준 폭, 하한은 36px(디자인 8칸 380px, 모바일 간격 4 기준)
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(36px, calc((100% - 7 * var(--chart-gap)) / 8)))`,
            minWidth: columns * 36 + (columns - 1) * 4,
          }}
        >
          {semesters.map((sem) => {
            const term = sem.term === 'spring' ? 1 : 2;
            const credits = Math.max(0, sem.avgCredits);
            const height = Math.round((Math.min(credits, MAX_SEMESTER_CREDITS) / MAX_SEMESTER_CREDITS) * BAR_AREA);
            return (
              <li key={`${sem.year}-${sem.term}`} className="flex min-w-0 flex-col items-stretch gap-1.5 text-center">
                <span className="sr-only">
                  {sem.year}학년 {term}학기: 평균 {sem.avgCredits.toFixed(1)}학점, {sem.avgCourses.toFixed(1)}과목
                </span>
                <span aria-hidden="true" className="text-[13px] leading-[18px] font-bold text-ink">
                  {sem.avgCredits.toFixed(1)}
                </span>
                <span aria-hidden="true" className="flex h-[120px] flex-col justify-end">
                  <span
                    className="rounded-t-[6px] border border-b-2 border-control border-b-ink bg-surface"
                    style={{ height }}
                  />
                </span>
                <span aria-hidden="true" className="text-[13px] leading-4 font-bold text-ink">
                  {sem.year}-{term}
                </span>
                <span aria-hidden="true" className="text-[12px] leading-4 whitespace-nowrap text-ink-2">
                  {sem.avgCourses.toFixed(1)}과목
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="m-0 mt-3 text-[12px] leading-4 text-ink-2">막대 위 숫자는 평균 학점</p>
    </>
  );
}

import type { RequirementCategory } from '@/types';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { CategoryCode } from '@/components/ui/CategoryDot';
import { LogoMark } from '@/components/ui/LogoMark';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { StatusChip } from '@/components/ui/StatusChip';

// 랜딩 '서비스 화면 미리보기' (디자인 Landing): 수강 계획 화면을 줄인 정적 예시 그림.
// 실제 사용자 데이터와 무관한 고정 예시이므로 전체를 그림 하나(role="img")로 두고,
// 보조기기에는 '예시 화면'이라는 요약만 읽힌다.

const REQUIREMENT_ROWS = [
  { label: '전공', completed: 54, enrolled: 9, planned: 6, total: 72 },
  { label: '교양', completed: 27, enrolled: 3, planned: 0, total: 36 },
  { label: '자유선택', completed: 0, enrolled: 0, planned: 3, total: 22 },
];

interface PreviewCourse {
  name: string;
  category: RequirementCategory;
  code: string;
}

const CURRENT_COURSES: PreviewCourse[] = [
  { name: '알고리즘', category: 'major_required', code: 'CSE2001' },
  { name: '운영체제', category: 'major_required', code: 'CSE2003' },
  { name: '컴퓨터구조', category: 'major_compulsory', code: 'CSE2004' },
];

const PLANNED_COURSES: PreviewCourse[] = [
  { name: '컴퓨터네트워크', category: 'major_required', code: 'CSE2008' },
  { name: '인공지능개론', category: 'major_elective', code: 'CSE2010' },
  { name: '기술창업과 리더십', category: 'free_elective', code: 'GEN3042' },
];

function PreviewCourseRow({ course, status }: { course: PreviewCourse; status: 'enrolled' | 'planned' }) {
  return (
    // 디자인: 내용 50 + 윗선 1 = 51 (border-box 라 min-height 에 선을 포함해 51 로 둔다)
    <div className="flex min-h-[51px] items-center gap-2.5 border-t border-line px-3">
      <CategoryCode category={course.category} size="sm" decorative className="h-[30px] w-[30px] rounded-[8px]" />
      <span className="flex min-w-0 flex-auto flex-col gap-px">
        <span className="truncate text-[14px] leading-[19px] font-semibold">{course.name}</span>
        <span className="text-[12px] leading-4 text-ink-2">{course.code} · 3학점</span>
      </span>
      <StatusChip status={status} size="sm" />
    </div>
  );
}

const SIDEBAR_ITEM = 'flex h-[34px] items-center rounded-[8px] px-2.5 text-[13px]';

// 이 미리보기 그림에만 쓰는 두 면색 (디자인 Landing 미리보기의 값). 공용 토큰에는 같은 값이 없다
// (fill #F4F6FA, 남색 위 accent/30 ≈ #1A3C89). 다른 화면에서 쓰지 않으므로 토큰을 늘리지 않고 색 리터럴을 여기 한 곳에 모은다.
const PREVIEW_SURFACE = {
  /** 미리보기 바탕 #F7F8FB */
  ground: 'bg-[#F7F8FB]',
  /** 축소 사이드바의 선택 메뉴 #1F4489 */
  activeMenu: 'bg-[#1F4489]',
} as const;

export function LandingPreview() {
  return (
    <div
      role="img"
      aria-label="서비스 화면 미리보기(예시 화면): 졸업까지 49학점 남음, 2학년 1학기 수강중 과목과 2학년 2학기 예정 과목"
      className={cn(
        'flex flex-wrap items-stretch overflow-hidden rounded-2xl border border-line-strong text-ink select-none',
        PREVIEW_SURFACE.ground,
        // 디자인의 떠 있는 미리보기 그림자 (0 28 56 −32, Navy 45%)
        'shadow-[0_28px_56px_-32px_color-mix(in_srgb,var(--color-navy)_45%,transparent)]'
      )}
    >
      {/* 축소한 사이드바 — 좁은 폭에서는 본문 위에 홀로 한 줄을 차지하므로 생략한다 */}
      <div
        aria-hidden="true"
        className="hidden max-w-[180px] flex-[1_1_180px] flex-col gap-5 bg-navy px-3 py-5 text-white md:flex"
      >
        <span className="inline-flex items-center gap-2 px-2 text-[13px] font-bold tracking-[-0.02em]">
          <LogoMark size={18} onNavy />
          YU 수강 플래너
        </span>
        <div className="flex flex-col gap-[3px]">
          <span className={cn(SIDEBAR_ITEM, PREVIEW_SURFACE.activeMenu, 'font-semibold text-white')}>수강 계획</span>
          <span className={cn(SIDEBAR_ITEM, 'font-medium text-on-navy-2')}>학사 일정</span>
          <span className={cn(SIDEBAR_ITEM, 'font-medium text-on-navy-2')}>학과 통계</span>
        </div>
      </div>

      <div aria-hidden="true" className="flex min-w-0 flex-[999_1_480px] flex-col gap-4 p-3 sm:p-6">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-5 rounded-[14px] border border-line bg-surface p-4 sm:p-5">
          <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-3.5">
            <span className="text-[22px] leading-[30px] font-bold tracking-[-0.03em] sm:text-[26px] sm:leading-[34px]">
              졸업까지 <span className="text-accent">49학점</span> 남았어요
            </span>
            <ProgressBar completed={81} enrolled={15} planned={21} total={130} size="lg" />
            <div className="flex flex-wrap justify-between gap-3 text-[13px] leading-[18px]">
              <span className="font-semibold">
                81 / 130학점 <span className="font-medium text-ink-2">· 이수 62%</span>
              </span>
              <span className="font-semibold text-accent">계획 반영 시 90%</span>
            </div>
          </div>
          <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-2.5">
            {REQUIREMENT_ROWS.map((row) => (
              <div key={row.label} className="flex flex-col gap-[5px]">
                <div className="flex justify-between gap-2 text-[12px] leading-4">
                  <span className="font-semibold">{row.label}</span>
                  <span className="font-bold">
                    {row.completed} / {row.total}학점
                  </span>
                </div>
                <ProgressBar
                  completed={row.completed}
                  enrolled={row.enrolled}
                  planned={row.planned}
                  total={row.total}
                  size="sm"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(300px,100%),1fr))] items-start gap-4">
          <div className="flex flex-col rounded-[14px] border border-line bg-surface">
            <div className="flex min-h-[46px] items-center justify-between gap-2 rounded-t-[13px] bg-fill pr-3 pl-3.5">
              <span className="text-[15px] font-bold">
                2학년 1학기 <span className="text-[12px] font-medium text-ink-2">15학점 · 5과목</span>
              </span>
              <span className="text-[12px] font-bold text-ink-2">수강중</span>
            </div>
            {CURRENT_COURSES.map((course) => (
              <PreviewCourseRow key={course.code} course={course} status="enrolled" />
            ))}
          </div>
          <div className="flex flex-col rounded-[14px] border border-accent bg-surface ring-1 ring-accent">
            <div className="flex min-h-[46px] items-center justify-between gap-2 rounded-t-[13px] bg-accent-tint pr-3 pl-3.5">
              <span className="text-[15px] font-bold">
                2학년 2학기 <span className="text-[12px] font-medium text-ink-2">9학점 · 3과목</span>
              </span>
              <Badge variant="solid" tone="accent" className="h-[22px] shrink-0 px-2">
                선택됨
              </Badge>
            </div>
            {PLANNED_COURSES.map((course) => (
              <PreviewCourseRow key={course.code} course={course} status="planned" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

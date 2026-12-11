'use client';

import { X } from 'lucide-react';
import type { Types } from 'mongoose';
import {
  CATEGORY_CODES,
  CATEGORY_INK_TEXT_CLASS,
  CATEGORY_NAMES,
  CategoryDot,
  STATUS_LABELS,
  StatusGlyph,
  resolveCategory,
  useTooltip,
} from '@/components/ui';
import { isCourseBlockCode } from '@/lib/courseBlock';
import { effectiveGrade, type Grade } from '@/lib/grades';
import { cn } from '@/lib/utils';
import { CourseStatusMenu } from './CourseStatusMenu';

type CourseStatus = 'planned' | 'enrolled' | 'completed' | 'failed';

interface CourseCardProps {
  course: {
    _id?: Types.ObjectId | string;  // From API (catalog)
    id?: string;                     // From plan (semester)
    code: string;
    name: string;
    credits: number;
    category?: 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching';
    status?: CourseStatus;
    /** 저장된 성적 — 화면은 effectiveGrade(이수 · 미이수는 상태와 맞는 성적, 수강중은 넣은 성적)만 보인다 */
    grade?: Grade;
  };
  index?: number;        // Optional: only needed in SemesterColumn
  onRemove?: () => void; // Optional: only shown in SemesterColumn
  /**
   * 상태 칩의 변경 — statusEditable 일 때만 쓴다 (성적 null = 지움).
   * 지난 학기 과목은 이수 ↔ 미이수 · 성적, 수강 중인 학기 과목은 ('enrolled', 성적) — 상태는 그대로 성적만.
   */
  onStatusChange?: (courseId: string, newStatus: CourseStatus, grade?: Grade | null) => void;
  /**
   * 상태 칩을 보인다 — 수강 중인 학기가 정해진 계획의 지난 학기 과목(이수 / 미이수 ▾)과 수강 중인 학기 과목(수강중 ▾).
   * 성적이 있으면 A+ ▾. 그 밖(앞 학기, 정하지 않은 계획, 읽기 전용)에는 상태 글리프만 보인다.
   */
  statusEditable?: boolean;
  isDragDisabled?: boolean; // Optional: for catalog items already in plan
  compact?: boolean;     // Kept for call-site compatibility
  departmentLabel?: string;  // e.g. "복수전공", "부전공"
  /**
   * block: 로드맵 과목 블록 (Main — 학기 패널 안, 학점·상태·이름 길이와 관계없이 높이 48, 이름 한 줄 + …)
   * row: 과목 행 (Mobile — 최소 56, 이름 한 줄 + …, 오른쪽에 상태 글리프 + 글자)
   */
  variant?: 'block' | 'row';
  /** 호환용: tall 은 row 와 같다 */
  size?: 'default' | 'tall';
  /** 드래그 오버레이처럼 떠 있는 상태로 그릴 때 (조작 없음, 말풍선 없음) */
  floating?: boolean;
  /** 밖에서 말풍선을 띄운다 — 끌기 센서가 터치 길게 누르기로 집어 올린 동안 true */
  showTooltip?: boolean;
  /** 밖에서 말풍선을 끈다 — 다른 끌기가 진행 중인 동안 true (기다리던 것 · 떠 있던 것도 거둔다) */
  tooltipDisabled?: boolean;
  /** 내보내기(PNG·PDF) 캡처 중: 블록 이름을 줄이지 않고 줄바꿈해 전부 보여 주며 말풍선을 띄우지 않는다 */
  exporting?: boolean;
  className?: string;
}

/**
 * 상태별 모양 (Main·Mobile dress): 면 · 테두리가 상태를, 작은 점이 이수구분을 말한다.
 * 이수 Fill 면 + 1px Line strong · 수강중 1.5px Accent · 미이수 1px Negative · 예정 1px 점선 Control(이름은 Ink 2).
 * box 에 면(bg)까지 들어 있다 — 범례(로드맵 · 도움말)도 이 클래스로 같은 모양을 그린다.
 */
export const COURSE_STATE_CLASS: Record<CourseStatus, { box: string; name: string; status: string }> = {
  completed: { box: 'border border-line-strong bg-fill', name: 'text-ink', status: 'text-ink-2' },
  enrolled: { box: 'border-[1.5px] border-accent bg-surface', name: 'text-ink', status: 'text-accent' },
  failed: { box: 'border border-negative bg-surface', name: 'text-ink', status: 'text-negative-strong' },
  planned: { box: 'border border-dashed border-control bg-surface', name: 'text-ink-2', status: 'text-ink-2' },
};

/** 화면에 보이는 과목 코드 — 기본 블록의 코드는 내부 값이라 보이지 않는다 */
const shownCode = (code: string) => (isCourseBlockCode(code) ? null : code);

/**
 * 과목 블록의 성적 · 읽는 이름 · 말풍선 둘째 줄.
 * 성적은 effectiveGrade(이수 · 미이수는 상태와 맞는 성적, 수강중은 넣은 성적) — 있으면 읽는 이름과 말풍선 끝에 '성적 A+'.
 * 내보내기 캡처에는 넣지 않는다
 */
export function courseCardText(
  course: Pick<CourseCardProps['course'], 'name' | 'code' | 'credits' | 'category' | 'status' | 'grade'>,
  { departmentLabel, exporting = false }: { departmentLabel?: string; exporting?: boolean } = {}
) {
  const status: CourseStatus = course.status || 'planned';
  const categoryName = CATEGORY_NAMES[resolveCategory(course.category)];
  const grade = exporting ? null : effectiveGrade({ status, grade: course.grade });
  const gradeText = grade && `성적 ${grade}`;
  const groupLabel = [course.name, categoryName, `${course.credits}학점`, course.status && STATUS_LABELS[status], gradeText]
    .filter(Boolean)
    .join(', ');
  // 말풍선: 첫 줄 전체 이름, 둘째 줄 이수구분 · 코드 · 학과 라벨 · 학점 · 상태 (· 성적) (예전 title 의 나머지 정보)
  const tooltipDetail = [categoryName, shownCode(course.code), departmentLabel, `${course.credits}학점`, STATUS_LABELS[status], gradeText]
    .filter(Boolean)
    .join(' · ');
  return { grade, groupLabel, tooltipDetail };
}

/**
 * 과목 블록 / 과목 행.
 * 블록을 눌러도 상태는 바뀌지 않는다. 지난 학기 과목은 상태 칩(statusEditable)으로 이수 ↔ 미이수와 성적을 고르고,
 * 수강 중인 학기 과목은 같은 칩으로 성적만 고른다(상태는 수강중 그대로).
 * 빼기(✕)는 마우스를 올리거나 포커스했을 때 보이고, 마우스가 없는 기기에서는 늘 보인다.
 * 블록에서는 둘째 줄의 상태 칩 왼쪽에 나란히 놓는다.
 * 이름은 한 줄에서 …으로 줄이고, 전체 이름과 이수구분 · 코드 · 학점 · 상태는 말풍선으로 보인다
 * (마우스를 올려 두면 · 키보드 포커스 · 터치 길게 누르기 — 길게 누르기는 끌기를 켜는 SemesterColumn 이 showTooltip 으로 알려 준다).
 * 끌기가 진행 중인 동안에는 SemesterColumn 이 tooltipDisabled 로 다른 과목의 말풍선을 끈다.
 */
export function CourseCard({
  course,
  onRemove,
  onStatusChange,
  statusEditable = false,
  isDragDisabled,
  departmentLabel,
  variant,
  size = 'default',
  floating = false,
  showTooltip = false,
  tooltipDisabled = false,
  exporting = false,
  className,
}: CourseCardProps) {
  const status: CourseStatus = course.status || 'planned';
  const courseId = (course.id || course._id?.toString()) ?? '';
  const category = resolveCategory(course.category);
  const look = COURSE_STATE_CLASS[status];
  const kind = variant ?? (size === 'tall' ? 'row' : 'block');
  const showRemove = !!onRemove && !isDragDisabled && !floating;
  // 상태 칩: 지난 학기 과목(이수 · 미이수)과 수강 중인 학기 과목(수강중). 떠 있는 끌기 그림 · 내보내기 캡처에는 글리프만
  const menuStatus = status === 'completed' || status === 'failed' || status === 'enrolled' ? status : null;
  const showStatusMenu = statusEditable && !!onStatusChange && !!courseId && !floating && !exporting && !!menuStatus;
  const { grade, groupLabel, tooltipDetail } = courseCardText(course, { departmentLabel, exporting });
  const { anchorRef, triggerProps, tooltip } = useTooltip<HTMLDivElement>({
    label: course.name,
    detail: tooltipDetail,
    disabled: floating || exporting || tooltipDisabled,
    open: showTooltip,
  });

  // 빼기(✕)가 늘 보이는 기기(hover:none)의 좁은 블록(카드 폭 168px 미만): 이수구분 · 학점 · ✕ · 칩이 한 줄에 들어가지 않으니
  // ✕ 만 이름 줄 오른쪽 끝으로 올린다 — 둘째 줄은 마우스 배치와 같아지고 이름은 ✕ 자리만큼 오른쪽을 비운다.
  // 168 = 가장 넓은 칩(미이수 글자 칩 66px, 둘째 줄 131px 이상) + 두 자리 학점(58px) + 간격 4 + ✕ 18 + 6 + 안쪽 여백 · 테두리
  // 내보내기 캡처는 이름을 줄바꿈해 다 보여 주므로 이 배치(✕ · 이름 여백 · @container/card)를 쓰지 않고 ✕ 를 둘째 줄 칩 왼쪽에 둔다
  const narrowTouchLayout = showRemove && !exporting;
  const removeButton = showRemove && (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onRemove?.();
      }}
      aria-label={`${course.name} 학기에서 빼기`}
      className={cn(
        'inline-flex shrink-0 items-center justify-center text-ink-2 hover:text-negative-strong',
        kind === 'block'
          ? // 블록: 둘째 줄에서 상태 칩(또는 글리프) 바로 왼쪽, 칩과 같은 높이(18px) · 6px 간격.
            // 자리를 차지하지 않고 떠서 칩은 움직이지 않는다 — 좁은 블록에서는 이수구분 · 학점 끝을 잠깐 덮는다
            cn(
              'absolute top-1/2 right-full mr-1.5 h-[18px] w-[18px] -translate-y-1/2 rounded-[6px] border border-line bg-surface opacity-0 group-hover/course:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100',
              // 좁은 터치 블록: 칩 자리 위로 올려 오른쪽 끝을 칩과 맞추고, 칩과 세로로 3px 띄운다
              narrowTouchLayout &&
                '[@media(hover:none)]:@max-[168px]/card:top-auto [@media(hover:none)]:@max-[168px]/card:right-0 [@media(hover:none)]:@max-[168px]/card:bottom-full [@media(hover:none)]:@max-[168px]/card:mr-0 [@media(hover:none)]:@max-[168px]/card:mb-[5px] [@media(hover:none)]:@max-[168px]/card:translate-y-0'
            )
          : 'w-11 rounded-r-[9px] hover:bg-fill'
      )}
    >
      <X aria-hidden="true" className={kind === 'block' ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.25} />
    </button>
  );

  const statusMenu = showStatusMenu && menuStatus && (
    <CourseStatusMenu
      courseName={course.name}
      status={menuStatus}
      grade={grade}
      onSelect={(next) => onStatusChange?.(courseId, next.status, next.grade)}
      variant={kind}
    />
  );

  const codeCaption = (
    <span className="inline-flex shrink-0 items-center gap-[5px] whitespace-nowrap">
      <CategoryDot category={category} />
      <span className={cn('font-bold', CATEGORY_INK_TEXT_CLASS[category])}>{CATEGORY_CODES[category]}</span>
    </span>
  );

  if (kind === 'block') {
    // 높이는 학점·상태·이름 길이와 관계없이 48px, 이름은 한 줄에서 …으로 줄인다.
    // 내보내기 캡처 중에만 이름을 줄바꿈해 전부 보여 주고, 그 블록은 내용만큼 늘어난다(최소 48).
    const body = (
      <>
        <span
          className={cn(
            'text-[13px] leading-4 font-semibold tracking-[-0.03em]',
            exporting ? '[overflow-wrap:anywhere]' : 'truncate',
            narrowTouchLayout && '[@media(hover:none)]:@max-[168px]/card:pr-[22px]',
            look.name
          )}
        >
          {course.name}
        </span>
        {/* 둘째 줄은 폭 질의 상자(@container/meta) — 상태 칩이 이 폭으로 '미이수' 글자를 보일지 정한다.
            칩은 줄지 않고, 자리가 모자라면 이수구분 · 학점 쪽이 …으로 줄어 칩과 겹치지 않는다 */}
        <span className="@container/meta flex items-center justify-between gap-1 text-[12px] leading-[14px] font-medium text-ink-2">
          <span className="inline-flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap">
            {codeCaption}
            <span className="truncate">· {course.credits}</span>
          </span>
          {/* 빼기 + 상태: 한 줄에 나란히. 빼기가 늘 보이는 기기(마우스 없음)에서는 그 자리(18 + 6)를 비워 둔다 — 좁은 블록에서는 ✕ 가 이름 줄로 올라가 비우지 않는다 */}
          <span
            className={cn(
              'relative inline-flex shrink-0 items-center',
              showRemove && (exporting ? '[@media(hover:none)]:ml-6' : '[@media(hover:none)]:@min-[168px]/card:ml-6')
            )}
          >
            {removeButton}
            {statusMenu || <StatusGlyph status={status} className={cn('h-3 w-3', look.status)} />}
          </span>
        </span>
      </>
    );

    return (
      <div
        ref={anchorRef}
        {...triggerProps}
        role="group"
        aria-label={groupLabel}
        // @container/card: 좁은 터치 블록의 빼기(✕) 자리를 블록 폭으로 정한다 (사이드바에 따라 같은 화면 폭에서도 블록 폭이 다르다)
        className={cn('group/course', !exporting && '@container/card', 'relative min-w-0', floating && 'h-full', className)}
      >
        <div
          className={cn(
            'flex w-full flex-col justify-between gap-[3px] rounded-[8px] px-1.5 pt-1.5 pb-[5px] text-left',
            exporting ? 'min-h-12' : 'h-12',
            look.box,
            floating && 'cursor-grabbing shadow-float'
          )}
        >
          {body}
        </div>
        {tooltip}
      </div>
    );
  }

  // row
  const rowBody = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn('truncate text-[15px] leading-5 font-semibold', look.name)}>{course.name}</span>
        <span className="inline-flex min-w-0 items-center gap-1 text-[12px] leading-4 text-ink-2">
          {codeCaption}
          <span className="truncate">
            {[shownCode(course.code), `${course.credits}학점`, departmentLabel].filter(Boolean).join(' · ')}
          </span>
        </span>
      </span>
      {statusMenu ||
        (course.status && (
          <span className={cn('inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold whitespace-nowrap', look.status)}>
            <StatusGlyph status={status} className="h-[13px] w-[13px]" />
            {STATUS_LABELS[status]}
          </span>
        ))}
    </>
  );

  return (
    <div
      ref={anchorRef}
      {...triggerProps}
      role="group"
      aria-label={groupLabel}
      className={cn(
        'group/course flex min-h-14 min-w-0 items-stretch rounded-[10px]',
        look.box,
        floating && 'h-full cursor-grabbing shadow-float',
        className
      )}
    >
      <div
        className={cn(
          'flex min-h-[54px] min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 text-left',
          showRemove ? 'pr-1' : statusMenu ? 'pr-1.5' : 'pr-3'
        )}
      >
        {rowBody}
      </div>
      {removeButton}
      {tooltip}
    </div>
  );
}

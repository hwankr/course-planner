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
import { cn } from '@/lib/utils';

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
  };
  index?: number;        // Optional: only needed in SemesterColumn
  onRemove?: () => void; // Optional: only shown in SemesterColumn
  onStatusChange?: (courseId: string, newStatus: CourseStatus) => void; // Optional: for status updates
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

/** 상태 순환: 이수 → 예정, 그 밖(예정·수강중·재수강) → 이수 */
export function getNextStatus(current: CourseStatus): CourseStatus {
  return current === 'completed' ? 'planned' : 'completed';
}

/**
 * 상태별 모양 (Main·Mobile dress): 흰 블록에 테두리가 상태를, 작은 점이 이수구분을 말한다.
 * 이수 1px Control · 수강중 1.5px Accent · 재수강 1px Negative · 예정 1px 점선 Control(이름은 Ink 2).
 */
export const COURSE_STATE_CLASS: Record<CourseStatus, { box: string; name: string; status: string }> = {
  completed: { box: 'border border-control', name: 'text-ink', status: 'text-ink' },
  enrolled: { box: 'border-[1.5px] border-accent', name: 'text-ink', status: 'text-accent' },
  failed: { box: 'border border-negative', name: 'text-ink', status: 'text-negative-strong' },
  planned: { box: 'border border-dashed border-control', name: 'text-ink-2', status: 'text-ink-2' },
};

/**
 * 과목 블록 / 과목 행.
 * 블록(또는 행)을 누르면 상태가 바뀐다(이수 ↔ 예정). 빼기(✕)는 마우스를 올리거나 포커스했을 때 보이고,
 * 마우스가 없는 기기에서는 늘 보인다.
 * 이름은 한 줄에서 …으로 줄이고, 전체 이름과 이수구분 · 코드 · 학점 · 상태는 말풍선으로 보인다
 * (마우스를 올려 두면 · 키보드 포커스 · 터치 길게 누르기 — 길게 누르기는 끌기를 켜는 SemesterColumn 이 showTooltip 으로 알려 준다).
 * 끌기가 진행 중인 동안에는 SemesterColumn 이 tooltipDisabled 로 다른 과목의 말풍선을 끈다.
 */
export function CourseCard({
  course,
  onRemove,
  onStatusChange,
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
  const categoryName = CATEGORY_NAMES[category];
  const look = COURSE_STATE_CLASS[status];
  const kind = variant ?? (size === 'tall' ? 'row' : 'block');
  const next = getNextStatus(status);
  const interactive = !!onStatusChange && !!courseId && !floating;
  const showRemove = !!onRemove && !isDragDisabled && !floating;

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onStatusChange && courseId) onStatusChange(courseId, next);
  };

  const ariaLabel = `${course.name}, ${categoryName}, ${course.credits}학점, 현재 ${STATUS_LABELS[status]}. 누르면 ${STATUS_LABELS[next]}(으)로 바뀝니다`;
  // 말풍선: 첫 줄 전체 이름, 둘째 줄 이수구분 · 코드 · 학과 라벨 · 학점 · 상태 (예전 title 의 나머지 정보)
  const tooltipDetail = [categoryName, course.code, departmentLabel, `${course.credits}학점`, STATUS_LABELS[status]]
    .filter(Boolean)
    .join(' · ');
  const { anchorRef, triggerProps, tooltip } = useTooltip<HTMLDivElement>({
    label: course.name,
    detail: tooltipDetail,
    disabled: floating || exporting || tooltipDisabled,
    open: showTooltip,
  });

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
          ? 'absolute top-1 right-1 h-6 w-6 rounded-[6px] border border-line bg-surface opacity-0 group-hover/course:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'
          : 'w-11 rounded-r-[9px] hover:bg-fill'
      )}
    >
      <X aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.25} />
    </button>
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
            showRemove && '[@media(hover:none)]:pr-6',
            look.name
          )}
        >
          {course.name}
        </span>
        <span className="flex items-center justify-between gap-1 text-[12px] leading-[14px] font-medium text-ink-2">
          <span className="inline-flex min-w-0 items-center gap-1 whitespace-nowrap">
            {codeCaption}· {course.credits}
          </span>
          <StatusGlyph status={status} className={cn('h-3 w-3', look.status)} />
        </span>
      </>
    );
    const boxClass = cn(
      'flex w-full flex-col justify-between gap-[3px] rounded-[8px] bg-surface px-1.5 pt-1.5 pb-[5px] text-left',
      exporting ? 'min-h-12' : 'h-12',
      look.box
    );

    return (
      <div
        ref={anchorRef}
        {...triggerProps}
        className={cn('group/course relative min-w-0', floating && 'h-full', className)}
      >
        {interactive ? (
          <button type="button" onClick={handleToggle} aria-label={ariaLabel} className={cn(boxClass, 'cursor-pointer hover:bg-fill')}>
            {body}
          </button>
        ) : (
          <div className={cn(boxClass, floating && 'cursor-grabbing shadow-float')}>{body}</div>
        )}
        {removeButton}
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
            {course.code} · {course.credits}학점{departmentLabel && <> · {departmentLabel}</>}
          </span>
        </span>
      </span>
      {course.status && (
        <span className={cn('inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold whitespace-nowrap', look.status)}>
          <StatusGlyph status={status} className="h-[13px] w-[13px]" />
          {STATUS_LABELS[status]}
        </span>
      )}
    </>
  );
  const rowInner = 'flex min-h-[54px] min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 text-left';

  return (
    <div
      ref={anchorRef}
      {...triggerProps}
      className={cn(
        'group/course flex min-h-14 min-w-0 items-stretch rounded-[10px] bg-surface',
        look.box,
        floating && 'h-full cursor-grabbing shadow-float',
        className
      )}
    >
      {interactive ? (
        <button
          type="button"
          onClick={handleToggle}
          aria-label={ariaLabel}
          className={cn(rowInner, 'cursor-pointer rounded-[9px] hover:bg-fill', showRemove ? 'pr-1' : 'pr-3')}
        >
          {rowBody}
        </button>
      ) : (
        <div className={cn(rowInner, 'pr-3')}>{rowBody}</div>
      )}
      {removeButton}
      {tooltip}
    </div>
  );
}

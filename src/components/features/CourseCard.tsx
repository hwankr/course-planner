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
   * block: 로드맵 과목 블록 (Main — 학기 패널 안, 학점에 따라 높이 66/48)
   * row: 과목 행 (Mobile — 최소 56, 오른쪽에 상태 글리프 + 글자)
   */
  variant?: 'block' | 'row';
  /** 호환용: tall 은 row 와 같다 */
  size?: 'default' | 'tall';
  /** 드래그 오버레이처럼 떠 있는 상태로 그릴 때 (조작 없음) */
  floating?: boolean;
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
  const tip = [course.name, categoryName, course.code, departmentLabel, `${course.credits}학점`, STATUS_LABELS[status]]
    .filter(Boolean)
    .join(' · ');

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
    // 디자인 BLOCK_H: 2학점만 48px, 3학점과 그 밖의 학점(1학점 등)은 66px. 제목 줄 수는 따로 3학점 이상 2줄.
    const twoLines = course.credits >= 3;
    const short = course.credits === 2;
    const body = (
      <>
        <span
          className={cn(
            'text-[13px] leading-4 font-semibold tracking-[-0.03em] break-all',
            twoLines ? 'line-clamp-2' : 'line-clamp-1',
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
      short ? 'min-h-12' : 'min-h-[66px]',
      look.box
    );

    return (
      <div className={cn('group/course relative min-w-0', floating && 'h-full', className)}>
        {interactive ? (
          <button type="button" onClick={handleToggle} title={tip} aria-label={ariaLabel} className={cn(boxClass, 'cursor-pointer hover:bg-fill')}>
            {body}
          </button>
        ) : (
          <div title={tip} className={cn(boxClass, floating && 'h-full cursor-grabbing shadow-float')}>
            {body}
          </div>
        )}
        {removeButton}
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
          title={tip}
          aria-label={ariaLabel}
          className={cn(rowInner, 'cursor-pointer rounded-[9px] hover:bg-fill', showRemove ? 'pr-1' : 'pr-3')}
        >
          {rowBody}
        </button>
      ) : (
        <div title={tip} className={cn(rowInner, 'pr-3')}>
          {rowBody}
        </div>
      )}
      {removeButton}
    </div>
  );
}

'use client';

import { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { useDroppable, useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { MoreHorizontal } from 'lucide-react';
import { CourseCard } from './CourseCard';
import { SEMESTER_POSITION_LABEL, SemesterPositionPill } from './CurrentSemesterPicker';
import { ConfirmDialog, focusTarget, returnPlannerFocus, semesterFocusFallbacks } from './PlannerDialog';
import { courseTooltipDuringDrag, TOUCH_TOOLTIP_DRAG_LIMIT } from '@/components/ui';
import { usePlanStore } from '@/stores/planStore';
import type { SemesterPosition } from '@/lib/currentSemester';
import { cn } from '@/lib/utils';

type CourseStatus = 'planned' | 'enrolled' | 'completed' | 'failed';

interface SemesterColumnProps {
  semester: {
    year: number;
    term: 'spring' | 'fall';
    courses: Array<{
      id: string;
      code: string;
      name: string;
      credits: number;
      category?: 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching';
      status: CourseStatus;
    }>;
  };
  onRemoveCourse: (courseId: string) => void;
  onDelete?: () => void;
  onClear?: () => void;
  isFocused?: boolean;
  onFocus?: () => void;
  compact?: boolean;     // Kept for call-site compatibility
  /** 지난 학기 과목의 이수 ↔ 미이수 변경 (position 이 'past' 일 때 과목의 상태 칩이 쓴다) */
  onStatusChange?: (courseId: string, newStatus: CourseStatus) => void;
  /**
   * 수강 중인 학기와 견준 이 학기의 자리 (semesterPosition). 정해진 계획에서만 주고, 머리에 이수 / 수강중 / 예정 표시가 붙는다.
   * null · 생략: 수강 중인 학기를 정하지 않은 계획 — 표시 없이 예전 상태 글자를 쓰고, 과목 상태는 글리프로만 보인다.
   */
  position?: SemesterPosition | null;
  /** false면 머리줄을 그리지 않는다 (모바일 선택 학기 화면이 자체 머리줄을 가짐) */
  showHeader?: boolean;
  /** 호환용: tall 은 variant="list" 와 같다 */
  rowSize?: 'default' | 'tall';
  /**
   * roadmap: Main 학기 패널 (과목 블록, 선택되면 1.5px Accent 링)
   * list: Mobile 과목 행 목록 (행 사이 6)
   */
  variant?: 'roadmap' | 'list';
  /** 선택된 학기 안내 문구 (디자인: "여기에 추가돼요") */
  focusHint?: string;
}

function termLabelOf(term: string) {
  return term === 'spring' ? '1학기' : '2학기';
}

/** 학기 상태 (디자인 stateOf) — '미이수 있음'은 화면에서 '미이수 n과목'으로 바꿔 쓴다(semesterStateParts) */
function semesterState(courses: Array<{ status: CourseStatus }>) {
  if (courses.length === 0) return null;
  if (courses.every((c) => c.status === 'completed')) return '이수';
  if (courses.some((c) => c.status === 'enrolled')) return '수강중';
  if (courses.some((c) => c.status === 'failed')) return '미이수 있음';
  return '예정';
}

/**
 * 학기 머리의 상태 글자들. 미이수 과목이 있으면 계획을 정했든 안 했든 '미이수 n과목'을 넣는다.
 * 정해진 계획: 학기 자리 표시(이수 / 수강중 / 예정)가 상태를 말하므로 '미이수 n과목'만.
 * 정하지 않은 계획: 과목 상태로 고른 학기 상태 글자(수강중 등) + '미이수 n과목' ('미이수 있음'은 '미이수 n과목'이 대신한다).
 */
export function semesterStateParts(courses: Array<{ status: CourseStatus }>, decided: boolean): string[] {
  const failed = courses.filter((c) => c.status === 'failed').length;
  const failedText = failed > 0 ? `미이수 ${failed}과목` : null;
  const word = decided ? null : semesterState(courses);
  return [word === '미이수 있음' ? null : word, failedText].filter((part): part is string => !!part);
}

/**
 * 로드맵 학기 머리의 폭 질의(@container/head) 문턱. 이보다 좁으면 이름 / 표시 / 학점 세 줄로 쌓고 ⋯ 은 이름 줄 오른쪽에 띄운다.
 * 한 줄에 필요한 폭: 머리 버튼 좌우 여백 12 + 이름 32.9 + 간격 6 + 가장 긴 표시(수강중) 54.1 + 간격 2 + ⋯ 28 = 134.9 → 135.
 * 표시가 있는 머리(정해진 계획)에만 쓴다 — 표시 없는 두 줄 머리에서 ⋯ 을 띄우면 학점 줄이 ⋯ 아래로 들어간다.
 */
const HEAD_STACK = {
  line1: '@max-[135px]/head:flex-col @max-[135px]/head:items-start @max-[135px]/head:gap-px',
  menu: '@max-[135px]/head:absolute @max-[135px]/head:top-0 @max-[135px]/head:right-0',
};

function DraggableSemesterCourse({
  course,
  containerId,
  variant,
  exporting,
  onRemove,
  onStatusChange,
  statusEditable,
}: {
  course: SemesterColumnProps['semester']['courses'][number];
  containerId: string;
  variant: 'block' | 'row';
  exporting: boolean;
  onRemove: () => void;
  onStatusChange?: (courseId: string, newStatus: CourseStatus) => void;
  statusEditable: boolean;
}) {
  const { listeners, setNodeRef, transform, isDragging, activatorEvent, active } = useDraggable({
    id: course.id,
    data: { containerId, course, type: 'semester' },
  });

  // 터치 길게 누르기(150ms, 8px 이내)로 집어 올린 그 순간부터 전체 이름 말풍선을 띄운다 — 센서와 같은 판정을 쓴다.
  // 손을 떼거나(끌기 끝) 끌기가 취소되면 isDragging 이 꺼져 닫히고, 시작점에서 10px 넘게 끌면 이번 끌기 동안은 닫아 둔다.
  // 어떤 끌기든 진행 중인 동안 다른 과목의 말풍선은 모두 꺼 둔다(courseTooltipDuringDrag).
  const farNow = !!transform && Math.hypot(transform.x, transform.y) > TOUCH_TOOLTIP_DRAG_LIMIT;
  const [draggedAway, setDraggedAway] = useState(false);
  if (isDragging && farNow && !draggedAway) setDraggedAway(true);
  if (!isDragging && draggedAway) setDraggedAway(false);
  const tooltip = courseTooltipDuringDrag({
    dragActive: !!active,
    isDragging,
    touch: !!activatorEvent?.type.startsWith('touch'),
    draggedAway: draggedAway || farNow,
  });

  return (
    // 끌기는 마우스(8px 이동)·터치(길게 누르기)로만 켜진다 — 키보드 센서가 없으므로 끌기 래퍼는 탭 정지점이 아니다.
    // 키보드로는 블록 안의 상태 칩·빼기 버튼을 쓴다. 상태 칩은 누름을 여기까지 올려 보내지 않아 끌기가 켜지지 않는다.
    <div
      ref={setNodeRef}
      {...listeners}
      className={cn(isDragging && 'opacity-40', variant === 'block' ? 'cursor-grab active:cursor-grabbing' : '')}
      // 평소엔 세로 스와이프를 브라우저 스크롤에 맡기고, 길게 눌러 드래그가 켜진 뒤에만 막는다
      style={{ transform: CSS.Translate.toString(transform), touchAction: isDragging ? 'none' : 'pan-y' }}
    >
      <CourseCard
        course={course}
        variant={variant}
        onRemove={onRemove}
        onStatusChange={onStatusChange}
        statusEditable={statusEditable}
        showTooltip={tooltip.open}
        tooltipDisabled={tooltip.disabled}
        exporting={exporting}
      />
    </div>
  );
}

export type SemesterConfirmAction = 'clear' | 'delete';

export interface SemesterConfirmRequest {
  slot: { year: number; term: 'spring' | 'fall' };
  action: SemesterConfirmAction;
  title: string;
  courseCount: number;
}

/**
 * 학기 비우기·삭제 확인을 화면(수강 계획 페이지)이 한 자리에서 그리게 하는 통로.
 * 화면을 돌려 로드맵 ↔ 모바일 학기 화면이 바뀌어도 열어 둔 확인 대화상자가 닫히지 않는다.
 * 제공되지 않으면 SemesterMenu 가 확인 대화상자를 직접 그린다.
 */
export const SemesterConfirmContext = createContext<((request: SemesterConfirmRequest) => void) | null>(null);

/** 확인 대화상자 문구 (메뉴가 직접 그릴 때와 화면이 그릴 때 같게) */
export function getSemesterConfirmText(action: SemesterConfirmAction, title: string, courseCount: number) {
  return action === 'clear'
    ? {
        title: `${title}를 비울까요?`,
        description: `이 학기의 모든 과목(${courseCount}개)을 계획에서 뺍니다.`,
        confirmLabel: '비우기',
      }
    : {
        title: `${title}를 삭제할까요?`,
        description: `이 학기에 과목 ${courseCount}개가 있습니다. 학기와 과목이 모두 삭제됩니다.`,
        confirmLabel: '삭제',
      };
}

/**
 * 학기 관리: 비우기 · 삭제 (확인 대화상자를 거친다).
 * menu: ⋯ 버튼 + 메뉴 (로드맵 학기 패널 · 모바일 전체 학기) / inline: 글자 버튼 두 개 (모바일 선택 학기 화면)
 */
export function SemesterMenu({
  title,
  slot,
  courseCount,
  onClear,
  onDelete,
  size = 'lg',
  presentation = 'menu',
}: {
  title: string;
  /** 이 학기 — 있으면 확인 대화상자를 SemesterConfirmContext(화면)에 맡긴다 */
  slot?: { year: number; term: 'spring' | 'fall' };
  courseCount: number;
  onClear?: () => void;
  onDelete?: () => void;
  size?: 'sm' | 'lg';
  presentation?: 'menu' | 'inline';
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState<SemesterConfirmAction | null>(null);
  const requestConfirm = useContext(SemesterConfirmContext);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const confirmId = useId();

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    // 첫 메뉴 항목으로 포커스
    wrapRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [open]);

  const close = (focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    const items = Array.from(wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      // 화면의 Escape(학기 선택 해제)보다 먼저 처리한다
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const run = (action: 'clear' | 'delete') => {
    if (action === 'delete' && courseCount === 0) {
      // 빈 학기는 확인 없이 지운다. 포커스는 ⋯(인라인이면 누른 버튼)에 둔 채, 학기가 사라지면
      // 확인을 거친 삭제와 같은 순서(그 자리의 빈 칸 '추가' 등)로 옮긴다 — 문서 처음(body)으로 떨어지지 않게.
      close(presentation === 'menu');
      const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      onDelete?.();
      if (slot) returnPlannerFocus({ opener, fallbacks: semesterFocusFallbacks('delete', slot, 'confirm') });
      return;
    }
    // 확인 대화상자가 닫히면 포커스가 ⋯ 버튼(인라인이면 누른 버튼)으로 돌아가도록 먼저 옮겨 둔다
    if (presentation === 'menu') close(true);
    if (requestConfirm && slot) {
      requestConfirm({ slot, action, title, courseCount });
      return;
    }
    setConfirm(action);
  };

  const hasClear = !!onClear && courseCount > 0;
  if (!hasClear && !onDelete) return null;

  const confirmDialog = confirm && (
    <ConfirmDialog
      idPrefix={confirmId}
      {...getSemesterConfirmText(confirm, title, courseCount)}
      fallbackFocus={slot && semesterFocusFallbacks(confirm, slot, 'cancel')}
      confirmFallbackFocus={slot && semesterFocusFallbacks(confirm, slot, 'confirm')}
      onCancel={() => setConfirm(null)}
      onConfirm={() => {
        const action = confirm;
        setConfirm(null);
        if (action === 'clear') onClear?.();
        else onDelete?.();
      }}
    />
  );

  if (presentation === 'inline') {
    const inlineClass = 'h-11 rounded-[10px] px-3 text-[14px] font-semibold hover:bg-fill';
    return (
      <div data-export-ignore className="flex items-center justify-end gap-1">
        {hasClear && (
          <button
            type="button"
            onClick={() => run('clear')}
            aria-label={`${title} 비우기`}
            {...(slot && focusTarget('semester-clear', slot))}
            className={cn(inlineClass, 'text-ink-2 hover:text-ink')}
          >
            학기 비우기
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            onClick={() => run('delete')}
            aria-label={`${title} 삭제`}
            {...(slot && focusTarget('semester-delete', slot))}
            className={cn(inlineClass, 'text-negative-strong')}
          >
            학기 삭제
          </button>
        )}
        {confirmDialog}
      </div>
    );
  }

  return (
    <div ref={wrapRef} data-export-ignore className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${title} 관리`}
        {...(slot && focusTarget('semester-menu', slot))}
        className={cn(
          'inline-flex items-center justify-center rounded-[8px] text-ink-2 hover:bg-fill hover:text-ink',
          size === 'sm'
            ? 'h-7 w-7 opacity-0 group-hover/sem:opacity-100 group-focus-within/sem:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:opacity-100'
            : 'h-11 w-11'
        )}
      >
        <MoreHorizontal aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={`${title} 관리`}
          onKeyDown={handleMenuKeyDown}
          className="absolute top-full right-0 z-30 mt-1 flex min-w-[148px] flex-col rounded-[12px] border border-line bg-surface p-1.5 shadow-float"
        >
          {hasClear && (
            <button
              type="button"
              role="menuitem"
              onClick={() => run('clear')}
              className="flex h-10 items-center rounded-[8px] px-3 text-left text-[14px] font-medium whitespace-nowrap text-ink hover:bg-fill max-md:h-11"
            >
              학기 비우기
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              role="menuitem"
              onClick={() => run('delete')}
              className="flex h-10 items-center rounded-[8px] px-3 text-left text-[14px] font-medium whitespace-nowrap text-negative-strong hover:bg-fill max-md:h-11"
            >
              학기 삭제
            </button>
          )}
        </div>
      )}
      {confirmDialog}
    </div>
  );
}

export function SemesterColumn({
  semester,
  onRemoveCourse,
  onDelete,
  onClear,
  isFocused = false,
  onFocus,
  onStatusChange,
  position = null,
  showHeader = true,
  rowSize = 'default',
  variant: variantProp,
  focusHint = '여기에 추가돼요',
}: SemesterColumnProps) {
  const isExporting = usePlanStore((s) => s.isExporting);
  const droppableId = `semester-${semester.year}-${semester.term}`;
  const termLabel = termLabelOf(semester.term);
  const title = `${semester.year}학년 ${termLabel}`;
  const focused = isFocused && !isExporting;
  const variant = variantProp ?? (rowSize === 'tall' ? 'list' : 'roadmap');

  const { setNodeRef, isOver } = useDroppable({ id: droppableId });

  // 미이수 과목의 학점은 학기 학점에 넣지 않는다 (과목 수에는 넣는다)
  const total = semester.courses.reduce((sum, c) => sum + (c.status === 'failed' ? 0 : c.credits), 0);
  const count = semester.courses.length;
  const failedCount = semester.courses.filter((c) => c.status === 'failed').length;
  const failedText = failedCount > 0 ? `미이수 ${failedCount}과목` : null;
  const meta = `${total}학점 · ${count}과목`;
  const stateParts = semesterStateParts(semester.courses, !!position);
  const headAria = [title, position && SEMESTER_POSITION_LABEL[position], meta, ...stateParts].filter(Boolean).join(', ');

  // 학기 관리(⋯): 삭제할 수 있거나(5·6학년) 비울 과목이 있을 때만. 1–4학년 기본 학기는 삭제가 없어 과목이 없으면 메뉴도 없다
  const hasMenu = !!onDelete || (!!onClear && count > 0);
  const menu = !isExporting && showHeader && hasMenu && (
    <SemesterMenu
      title={title}
      slot={{ year: semester.year, term: semester.term }}
      courseCount={count}
      onClear={onClear}
      onDelete={onDelete}
      size={variant === 'roadmap' ? 'sm' : 'lg'}
    />
  );

  const courses = semester.courses.map((course) => (
    <DraggableSemesterCourse
      key={course.id}
      course={course}
      containerId={droppableId}
      variant={variant === 'roadmap' ? 'block' : 'row'}
      exporting={isExporting}
      onRemove={() => onRemoveCourse(course.id)}
      onStatusChange={onStatusChange}
      statusEditable={position === 'past'}
    />
  ));

  if (variant === 'roadmap') {
    return (
      <div
        ref={setNodeRef}
        className={cn(
          'group/sem flex min-w-0 flex-col gap-1 rounded-[11px] p-[3px]',
          focused ? 'shadow-[0_0_0_1.5px_var(--color-accent)]' : 'shadow-[0_0_0_1.5px_transparent]',
          isOver && 'bg-fill'
        )}
      >
        {showHeader && (
          // 폭 질의 상자: 표시가 있고 좁으면(HEAD_STACK) 이름 / 표시 / 학점 세 줄, ⋯ 은 이름 줄 오른쪽에 띄우고 학점 줄은 ⋯ 아래까지 쓴다.
          // 표시가 없는 머리(고르지 않은 계획)는 늘 두 줄 그대로, ⋯ 은 옆자리
          <div className="@container/head relative flex items-start gap-0.5">
            <button
              type="button"
              onClick={onFocus}
              aria-pressed={focused}
              aria-label={headAria}
              title={headAria}
              data-semester-head={`${semester.year}-${semester.term}`}
              {...focusTarget('semester-head', semester)}
              className={cn(
                'flex min-h-[46px] min-w-0 flex-1 cursor-pointer flex-col justify-center gap-px rounded-[8px] px-1.5 py-1 text-left hover:bg-fill',
                focused ? 'text-accent' : 'text-ink'
              )}
            >
              <span className={cn('flex min-w-0 items-center gap-1.5', position && HEAD_STACK.line1)}>
                <span className="text-[14px] leading-5 font-bold">{termLabel}</span>
                {position && <SemesterPositionPill position={position} />}
              </span>
              {/* 디자인대로 학점(과 미이수 과목 수)만 보인다 (과목 수·상태는 aria-label · title 로).
                  자리가 모자라면 끝에서부터 …으로 줄인다 — 가장 좁은 칸(1024 화면)에서도 'N학점'은 다 보이고
                  줄어드는 것은 뒤의 '미이수 n과목'뿐이다. 세 줄로 쌓인 머리에서는 ⋯ 아래까지 머리 전체 폭을 쓴다 */}
              <span className={cn('truncate text-[12px] leading-4 font-medium', focused ? 'text-accent' : 'text-ink-2')}>
                {[`${total}학점`, failedText].filter(Boolean).join(' · ')}
              </span>
            </button>
            {menu && <div className={cn('pt-1', position && HEAD_STACK.menu)}>{menu}</div>}
          </div>
        )}

        {courses}

        {count === 0 && (
          <span className="flex min-h-[46px] items-center px-1.5 text-[12px] leading-4 text-ink-2">아직 과목이 없어요</span>
        )}

        {focused && showHeader && (
          <span
            data-export-ignore
            className="flex min-h-[46px] items-center justify-center rounded-[8px] border-[1.5px] border-dashed border-accent p-1 text-center text-[12px] leading-4 font-semibold text-accent"
          >
            {focusHint}
          </span>
        )}
      </div>
    );
  }

  // list (모바일)
  return (
    <div
      ref={setNodeRef}
      className={cn('flex min-w-0 flex-col gap-1.5 rounded-[12px]', isOver && 'bg-fill')}
    >
      {showHeader && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onFocus}
            aria-pressed={focused}
            aria-label={headAria}
            data-semester-head={`${semester.year}-${semester.term}`}
            {...focusTarget('semester-head', semester)}
            className={cn(
              'flex min-h-12 min-w-0 flex-1 cursor-pointer flex-col justify-center gap-px rounded-[10px] px-1 text-left hover:bg-fill',
              focused ? 'text-accent' : 'text-ink'
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <span className="text-[16px] leading-6 font-bold">{title}</span>
              {position && <SemesterPositionPill position={position} />}
            </span>
            <span className={cn('truncate text-[12px] leading-4', focused ? 'text-accent' : 'text-ink-2')}>
              {[meta, ...stateParts].join(' · ')}
            </span>
          </button>
          {menu}
        </div>
      )}

      {courses}

      {count === 0 && (
        <p className="m-0 flex min-h-11 items-center text-[14px] text-ink-2">아직 과목이 없어요</p>
      )}

      {!showHeader && !isExporting && hasMenu && (
        <SemesterMenu
          title={title}
          slot={{ year: semester.year, term: semester.term }}
          courseCount={count}
          onClear={onClear}
          onDelete={onDelete}
          presentation="inline"
        />
      )}
    </div>
  );
}

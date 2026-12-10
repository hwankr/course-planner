'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { STATUS_LABELS, StatusGlyph } from '@/components/ui';
import { statusForGrade, type Grade } from '@/lib/grades';
import { cn } from '@/lib/utils';

// 과목의 상태 칩과 그 메뉴.
// - 지난 학기 과목(이수 / 미이수 · 성적): 위에 상태 두 행, 아래에 성적 그리드.
// - 수강 중인 학기 과목(수강중 · 성적): 성적 그리드만 — 상태는 수강중 그대로 성적만 넣고 지운다.
// 칩을 눌러도 끌기 · 말풍선이 시작되지 않고, 메뉴는 body 포털이라 학기 패널 · 스크롤 영역에 잘리지 않는다.

export type PastCourseStatus = 'completed' | 'failed';
/** 칩이 붙는 상태 — 지난 학기 과목(이수 · 미이수)과 수강 중인 학기 과목(수강중) */
export type StatusMenuStatus = PastCourseStatus | 'enrolled';

/** 메뉴에서 고른 결과 — 화면은 늘 상태와 성적을 함께 보낸다 (성적을 지울 때는 null) */
export interface CourseStatusChoice {
  status: StatusMenuStatus;
  grade: Grade | null;
}

/** 메뉴 항목 하나 — 상태 행 또는 성적 칸 (성적 null = '없음') */
export type StatusMenuPick = { kind: 'status'; status: PastCourseStatus } | { kind: 'grade'; grade: Grade | null };

const OPTIONS: ReadonlyArray<{ value: PastCourseStatus; description: string }> = [
  { value: 'completed', description: '학점을 받았어요' },
  { value: 'failed', description: '학점을 받지 못했어요' },
];

/** 성적 그리드: 세 칸씩 네 줄, 마지막 칸 null 은 '없음' */
export const GRADE_GRID: ReadonlyArray<ReadonlyArray<Grade | null>> = [
  ['A+', 'A0', 'B+'],
  ['B0', 'C+', 'C0'],
  ['D+', 'D0', 'F'],
  ['P', 'NP', null],
];

/**
 * 고른 항목의 결과.
 * 수강중: 상태는 그대로 성적만 — 성적 칸은 그 성적, 없음은 지움 (상태 행이 없다).
 * 성적: A+–D0 · P 는 이수 + 그 성적, F · NP 는 미이수 + 그 성적, 없음은 상태를 두고 성적만 지운다.
 * 상태 행: 그 상태와 맞는 성적(이수 + 통과 성적, 미이수 + F · NP)이면 그대로, 아니면 지운다.
 */
export function statusMenuChoice(current: CourseStatusChoice, pick: StatusMenuPick): CourseStatusChoice {
  if (current.status === 'enrolled') {
    return pick.kind === 'grade' ? { status: 'enrolled', grade: pick.grade } : current;
  }
  if (pick.kind === 'grade') {
    return pick.grade === null
      ? { status: current.status, grade: null }
      : { status: statusForGrade(pick.grade), grade: pick.grade };
  }
  const keep = current.grade !== null && statusForGrade(current.grade) === pick.status;
  return { status: pick.status, grade: keep ? current.grade : null };
}

/** 성적 그리드의 행 (항목 번호 = 문서 순서): [A+ A0 B+] [B0 C+ C0] [D+ D0 F] [P NP 없음] — 수강중 과목의 메뉴는 이것뿐이다 */
const GRADE_ROWS: ReadonlyArray<ReadonlyArray<number>> = GRADE_GRID.map((row, r) => row.map((_, c) => r * row.length + c));
/**
 * 지난 학기 과목 메뉴의 행: [이수] [미이수] [A+ A0 B+] [B0 C+ C0] [D+ D0 F] [P NP 없음].
 * 상태 행은 한 칸짜리 행이다.
 */
const MENU_ROWS: ReadonlyArray<ReadonlyArray<number>> = [
  [0],
  [1],
  ...GRADE_ROWS.map((row) => row.map((item) => OPTIONS.length + item)),
];
const MOVE_KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);

/**
 * 키로 옮겨 갈 항목 번호 (옮기지 않으면 null). gradesOnly = 성적 그리드만 있는 메뉴(수강중 과목).
 * 위 · 아래: 앞 · 다음 행의 같은 열 — 한 칸짜리 행으로 나가면 그 칸, 한 칸짜리 행에서 들어오면 첫 칸. 끝 행에서는 반대쪽 끝 행으로 돈다.
 * 좌 · 우: 그 행 안에서만 (행 끝에서 멈춘다). Home · End: 첫 · 마지막 항목.
 * 가리킨 항목이 없으면(-1) 아래는 첫 항목, 위는 마지막 항목.
 */
export function statusMenuMove(index: number, key: string, gradesOnly = false): number | null {
  const rows = gradesOnly ? GRADE_ROWS : MENU_ROWS;
  const lastRow = rows[rows.length - 1];
  const lastItem = lastRow[lastRow.length - 1];
  if (key === 'Home') return 0;
  if (key === 'End') return lastItem;
  const r = rows.findIndex((row) => row.includes(index));
  if (r < 0) return key === 'ArrowDown' ? 0 : key === 'ArrowUp' ? lastItem : null;
  const row = rows[r];
  const c = row.indexOf(index);
  switch (key) {
    case 'ArrowDown':
    case 'ArrowUp': {
      const next = rows[(r + (key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length];
      return next[Math.min(c, next.length - 1)];
    }
    case 'ArrowLeft':
      return c > 0 ? row[c - 1] : null;
    case 'ArrowRight':
      return c < row.length - 1 ? row[c + 1] : null;
    default:
      return null;
  }
}

const GAP = 4;
const EDGE = 8;

/**
 * 블록 칩의 '미이수' 글자는 블록 둘째 줄(@container/meta)이 이 폭 이상일 때만 보인다.
 * 둘째 줄 = 이수구분 · 학점(학점 두 자리 60.3px) + 간격 4 + 글자 있는 미이수 칩 66.1 = 130.3 → 131.
 * 그보다 좁으면 ✕ ▾ 로 이수 칩(✓ ▾)과 같은 크기가 된다. 읽는 이름(aria-label)에는 늘 '미이수'가 있다.
 */
const FAILED_LABEL = 'hidden @min-[131px]/meta:inline';

/**
 * 블록의 성적 칩(A+ ▾ · F ▾): 글리프 칩(✓ ▾ · ✕ ▾, 31px)보다 넓어지지 않게 여백과 간격을 줄인다 — 1024 폭 둘째 줄에 여유가 없다.
 * 가장 넓은 성적 글자 C0 14.8px(11px 굵게) + 테두리 2 + 왼쪽 3 + 간격 1.5 + ▾ 8 + 오른쪽 1.5 = 30.8 ≤ 31.
 * 둘째 줄에 여유가 있는 폭('미이수' 글자가 보이는 폭)에서는 알약 안 여백을 넉넉히 준다 (C0 36.8px).
 */
const GRADE_BLOCK_PILL = 'h-[18px] gap-[1.5px] text-[11px] @min-[131px]/meta:gap-0.5';
const GRADE_BLOCK_PADDING = 'pr-[1.5px] pl-[3px] @min-[131px]/meta:pr-1 @min-[131px]/meta:pl-1.5';

/** 화면에 하나만 연다 — 새로 여는 메뉴가 열려 있던 메뉴를 닫는다 */
let closeOpenMenu: (() => void) | null = null;

/** 메뉴 안 입력이 React 트리를 따라 과목 블록(끌기 · 말풍선 · 학기 선택)으로 올라가지 않게 한다 */
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

interface CourseStatusMenuProps {
  courseName: string;
  /** 이수 · 미이수: 지난 학기 과목 (상태 행 + 성적 그리드) · 수강중: 수강 중인 학기 과목 (성적 그리드만) */
  status: StatusMenuStatus;
  /** 유효 성적 (effectiveGrade — 이수 · 미이수는 상태와 맞는 성적만, 수강중은 넣은 성적, 없으면 null) */
  grade: Grade | null;
  /** 고른 결과가 지금과 다를 때만 부른다 */
  onSelect: (next: CourseStatusChoice) => void;
  /** block: 로드맵 과목 블록 둘째 줄 (18px) · row: 모바일 과목 행 오른쪽 (44px 버튼 안 30px 알약) */
  variant: 'block' | 'row';
}

export function CourseStatusMenu({ courseName, status, grade, onSelect, variant }: CourseStatusMenuProps) {
  const menuId = `${useId()}-menu`;
  const gradeHeadingId = `${menuId}-grade`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // 키보드로 열었거나 메뉴 안에서 화살표 · Home · End 를 쓴 뒤에만 가리킨 항목에 포커스 링을 그린다 (마우스 · 터치로 열면 링 없음)
  const [keyboardNav, setKeyboardNav] = useState(false);
  const failed = status === 'failed';
  // 수강중: 메뉴는 성적 그리드만, 성적 없는 칩은 수강중 글자색(Accent)
  const enrolled = status === 'enrolled';
  const row = variant === 'row';

  /** 닫고 칩으로 포커스를 돌린다 (focus 는 바깥을 눌러 닫을 때는 주지 않는다 — 누른 곳이 포커스를 가져간다) */
  const close = useCallback((focus: boolean) => {
    setOpen(false);
    if (focus) triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const show = (byKeyboard: boolean) => {
    closeOpenMenu?.();
    setKeyboardNav(byKeyboard);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const closeThis = () => setOpen(false);
    closeOpenMenu = closeThis;
    return () => {
      if (closeOpenMenu === closeThis) closeOpenMenu = null;
    };
  }, [open]);

  /**
   * 칩 아래에(자리가 모자라면 위에) 칩 왼쪽 끝에 맞춰 놓고, 화면 밖으로 나가면 안쪽으로 민다.
   * 고른 쪽에 다 들어가지 않으면(낮은 화면) 그 쪽 높이까지만 그리고 메뉴 안에서 스크롤한다.
   */
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    const anchor = (row ? trigger.firstElementChild ?? trigger : trigger).getBoundingClientRect();
    const viewWidth = document.documentElement.clientWidth;
    const viewHeight = window.innerHeight;
    menu.style.left = '0px';
    menu.style.top = '0px';
    menu.style.maxHeight = '';
    const origin = menu.getBoundingClientRect();
    // 높이는 레이아웃 값 — 메뉴가 커서 열리는 애니메이션의 scale(0.98) 만큼 덜 재면 아래가 화면 끝에 닿는다
    const height = menu.offsetHeight;
    const below = viewHeight - anchor.bottom - GAP - EDGE;
    const above = anchor.top - GAP - EDGE;
    const upward = below < height && above > below;
    const room = upward ? above : below;
    if (height > room) menu.style.maxHeight = `${Math.max(room, 0)}px`;
    const preferLeft = row ? anchor.right - origin.width : anchor.left;
    const left = Math.min(Math.max(preferLeft, EDGE), Math.max(viewWidth - EDGE - origin.width, EDGE));
    const top = upward ? Math.max(anchor.top - GAP - Math.min(height, room), EDGE) : anchor.bottom + GAP;
    // 조상에 transform 이 있으면 fixed 의 기준이 화면이 아니다 — 원점에 놓아 본 만큼 뺀다
    menu.style.left = `${left - origin.left}px`;
    menu.style.top = `${top - origin.top}px`;
    menu.dataset.side = upward ? 'top' : 'bottom';
  }, [row]);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!trigger?.contains(target) && !menuRef.current?.contains(target)) close(false);
    };
    // 화면이 움직이면 닫는다 (메뉴 안 스크롤은 제외). 칩이 실제로 움직였을 때만 — 열기 직전의 스크롤이
    // 다음 프레임에 늦게 알려져도(관성 스크롤 중에 누름 등) 열자마자 닫히지 않게 한다.
    // 스크롤 · 크기 바뀜으로 닫을 때 포커스가 메뉴 안에 있었으면 칩으로 돌린다(화면은 움직이지 않는다) — 다음 Tab 이 칩 다음으로 간다
    const start = trigger?.getBoundingClientRect();
    const focusInMenu = () => !!menuRef.current?.contains(document.activeElement);
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      const now = trigger?.getBoundingClientRect();
      if (start && now && Math.abs(now.top - start.top) < 1 && Math.abs(now.left - start.left) < 1) return;
      close(focusInMenu());
    };
    const onResize = () => close(focusInMenu());
    document.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, close]);

  const choose = (pick: StatusMenuPick) => {
    close(true);
    const next = statusMenuChoice({ status, grade }, pick);
    if (next.status !== status || next.grade !== grade) onSelect(next);
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Tab') {
      // Escape 는 수강 계획 화면의 Escape(학기 선택 해제)보다 먼저 처리한다 (preventDefault 를 보고 건너뛴다)
      e.preventDefault();
      close(true);
      return;
    }
    if (!MOVE_KEYS.has(e.key)) return;
    e.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const next = statusMenuMove(items.indexOf(document.activeElement as HTMLElement), e.key, enrolled);
    setKeyboardNav(true);
    if (next !== null) items[next]?.focus();
  };

  const glyphSize = row ? 'h-[13px] w-[13px]' : 'h-2.5 w-2.5';
  const pill = cn(
    'inline-flex shrink-0 items-center rounded-full border leading-none font-bold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-[160ms] ease-out',
    row ? 'h-[30px] gap-[5px] text-[13px]' : grade ? GRADE_BLOCK_PILL : 'h-[18px] gap-[3px] text-[11px]',
    failed
      ? cn(
          'border-transparent bg-negative-tint text-negative-strong',
          // 블록: 글자를 감춘 좁은 줄에서는 이수 칩과 같은 여백(같은 크기)
          row ? 'pr-2.5 pl-[9px]' : grade ? GRADE_BLOCK_PADDING : 'pr-[3px] pl-1 @min-[131px]/meta:pr-1.5 @min-[131px]/meta:pl-[5px]'
        )
      : cn(
          // 성적이 있는 이수 · 수강중 칩: 늘 흰 면 + 테두리 + Ink 글자 — 블록의 채움 면 위에서 성적이 따로 읽힌다 (수강중은 F · NP 도 같다)
          // 성적 없는 수강중 칩은 이수 칩과 같은 크기 · 모양에 수강중 글자색(Accent) — 열림 · hover 에도 Accent 그대로
          grade ? 'border-line-strong bg-surface text-ink' : enrolled ? 'border-transparent text-accent' : 'border-transparent text-ink-2',
          row ? 'px-2' : grade ? GRADE_BLOCK_PADDING : 'pr-[3px] pl-1',
          grade
            ? open && 'border-control'
            : open
              ? enrolled
                ? 'border-line-strong bg-surface'
                : 'border-line-strong bg-surface text-ink'
              : 'bg-transparent'
        )
  );
  const hover = failed
    ? 'hover:brightness-[.95]'
    : grade
      ? 'hover:border-control'
      : enrolled
        ? 'hover:border-line-strong hover:bg-surface'
        : 'hover:border-line-strong hover:bg-surface hover:text-ink';

  // 성적이 있으면 글리프(와 '미이수' · '수강중' 글자) 자리에 성적 글자 — 색은 지금 상태의 칩 그대로다
  const content = (
    <>
      {grade ? (
        grade
      ) : (
        <>
          <StatusGlyph status={status} className={glyphSize} />
          {row ? STATUS_LABELS[status] : failed && <span className={FAILED_LABEL}>{STATUS_LABELS[status]}</span>}
        </>
      )}
      <ChevronDown
        aria-hidden="true"
        strokeWidth={2.5}
        className={cn('shrink-0 opacity-70', row ? 'ml-px h-[9px] w-[9px]' : grade ? 'h-2 w-2' : 'ml-px h-2 w-2')}
      />
    </>
  );

  // 항목 공통: 키보드로 가리킨 항목은 안쪽 2px Accent 링 (마우스로 올린 항목은 채움 배경만)
  const itemFocus = keyboardNav
    ? 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-accent'
    : 'focus-visible:outline-none';

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${courseName} 상태, ${STATUS_LABELS[status]}${grade ? `, 성적 ${grade}` : ''}`}
        // 칩을 누르면 끌기(마우스 · 터치)와 학기 선택이 시작되지 않는다
        onMouseDown={stop}
        onTouchStart={stop}
        onClick={(e) => {
          e.stopPropagation();
          // detail 0: Enter · 스페이스로 누른 클릭
          if (open) close(true);
          else show(e.detail === 0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            show(true);
          }
        }}
        // 행: 44px 버튼 안에 30px 알약을 그리고 포커스 링은 알약에 · 블록: 칩 자체가 버튼(포커스 링은 전역 스타일)
        className={cn(
          'group/status cursor-pointer',
          row
            ? 'inline-flex h-11 min-w-11 shrink-0 items-center justify-center focus-visible:outline-none'
            : cn(pill, hover, 'relative z-[1] -my-0.5')
        )}
      >
        {row ? (
          <span
            className={cn(
              pill,
              failed
                ? 'group-hover/status:brightness-[.95]'
                : grade
                  ? 'group-hover/status:border-control'
                  : enrolled
                    ? 'group-hover/status:border-line-strong group-hover/status:bg-surface'
                    : 'group-hover/status:border-line-strong group-hover/status:bg-surface group-hover/status:text-ink',
              'group-focus-visible/status:outline-2 group-focus-visible/status:outline-offset-2 group-focus-visible/status:outline-solid group-focus-visible/status:outline-accent'
            )}
          >
            {content}
          </span>
        ) : (
          content
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={`${courseName} ${enrolled ? '성적' : '상태'}`}
            onKeyDown={handleMenuKeyDown}
            onMouseDown={stop}
            onTouchStart={stop}
            onPointerDown={stop}
            onPointerMove={stop}
            onClick={stop}
            onFocus={stop}
            onBlur={stop}
            // 낮은 화면에서는 화면 높이(place 가 고른 쪽 높이)까지만 그리고 안쪽에서 스크롤한다
            className="fixed top-0 left-0 z-[60] flex max-h-[calc(100dvh-16px)] w-max max-w-[calc(100vw-16px)] min-w-[216px] animate-dropdown-in flex-col overflow-y-auto overscroll-contain rounded-[12px] border border-line bg-surface p-1.5 shadow-float"
          >
            {/* 상태 두 행과 구분선 — 지난 학기 과목만 (수강중 과목은 상태를 바꾸지 않는다) */}
            {!enrolled && (
              <>
                <div role="group" aria-label="상태" className="flex shrink-0 flex-col">
                  {OPTIONS.map((option) => {
                    const checked = option.value === status;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={checked}
                        tabIndex={-1}
                        onClick={() => choose({ kind: 'status', status: option.value })}
                        className={cn(
                          'grid h-[46px] cursor-pointer grid-cols-[16px_minmax(0,1fr)_14px] items-center gap-2 rounded-[8px] px-2 text-left hover:bg-fill focus-visible:bg-fill',
                          itemFocus
                        )}
                      >
                        <StatusGlyph
                          status={option.value}
                          className={cn('h-3.5 w-3.5 justify-self-center', option.value === 'failed' ? 'text-negative-strong' : 'text-navy')}
                        />
                        <span className="flex min-w-0 flex-col">
                          <span className="text-[13px] leading-[17px] font-semibold text-ink">{STATUS_LABELS[option.value]}</span>
                          <span className="text-[11px] leading-[14px] font-medium text-ink-2">{option.description}</span>
                        </span>
                        <Check
                          aria-hidden="true"
                          strokeWidth={2.5}
                          className={cn('h-3.5 w-3.5 text-accent', checked ? 'opacity-100' : 'opacity-0')}
                        />
                      </button>
                    );
                  })}
                </div>
                <div role="separator" className="mx-1.5 my-1 shrink-0 border-t border-line" />
              </>
            )}
            {/* 성적: 세 칸씩 네 줄. 고른 칸은 Accent 면 — 성적마다 색을 달리하지 않는다 (F · NP 칸도 같은 색) */}
            <div role="group" aria-labelledby={gradeHeadingId} className="flex shrink-0 flex-col">
              <span id={gradeHeadingId} className="px-2 pt-1 pb-1.5 text-[11px] leading-[14px] font-semibold text-ink-2">
                성적
              </span>
              <div className="grid grid-cols-3 gap-1">
                {GRADE_GRID.flat().map((value) => {
                  const checked = value === grade;
                  return (
                    <button
                      key={value ?? 'none'}
                      type="button"
                      role="menuitemradio"
                      aria-checked={checked}
                      tabIndex={-1}
                      onClick={() => choose({ kind: 'grade', grade: value })}
                      className={cn(
                        'flex cursor-pointer items-center justify-center rounded-[8px] text-[13px] leading-4 font-semibold',
                        // 모바일 배치(행)는 조작 영역 44px
                        row ? 'h-11' : 'h-8',
                        checked ? 'bg-accent-tint text-accent' : 'text-ink hover:bg-fill focus-visible:bg-fill',
                        itemFocus
                      )}
                    >
                      {value ?? '없음'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

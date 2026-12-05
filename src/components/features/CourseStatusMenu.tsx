'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { STATUS_LABELS, StatusGlyph } from '@/components/ui';
import { cn } from '@/lib/utils';

// 지난 학기 과목의 상태 칩(이수 / 미이수)과 그 메뉴.
// 칩을 눌러도 끌기 · 말풍선이 시작되지 않고, 메뉴는 body 포털이라 학기 패널 · 스크롤 영역에 잘리지 않는다.

export type PastCourseStatus = 'completed' | 'failed';

const OPTIONS: ReadonlyArray<{ value: PastCourseStatus; description: string }> = [
  { value: 'completed', description: '학점을 받았어요' },
  { value: 'failed', description: '학점을 받지 못했어요' },
];

const GAP = 4;
const EDGE = 8;

/**
 * 블록 칩의 '미이수' 글자는 블록 둘째 줄(@container/meta)이 이 폭 이상일 때만 보인다.
 * 둘째 줄 = 이수구분 · 학점(학점 두 자리 60.3px) + 간격 4 + 글자 있는 미이수 칩 66.1 = 130.3 → 131.
 * 그보다 좁으면 ✕ ▾ 로 이수 칩(✓ ▾)과 같은 크기가 된다. 읽는 이름(aria-label)에는 늘 '미이수'가 있다.
 */
const FAILED_LABEL = 'hidden @min-[131px]/meta:inline';

/** 화면에 하나만 연다 — 새로 여는 메뉴가 열려 있던 메뉴를 닫는다 */
let closeOpenMenu: (() => void) | null = null;

/** 메뉴 안 입력이 React 트리를 따라 과목 블록(끌기 · 말풍선 · 학기 선택)으로 올라가지 않게 한다 */
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

interface CourseStatusMenuProps {
  courseName: string;
  status: PastCourseStatus;
  onSelect: (status: PastCourseStatus) => void;
  /** block: 로드맵 과목 블록 둘째 줄 (18px) · row: 모바일 과목 행 오른쪽 (44px 버튼 안 30px 알약) */
  variant: 'block' | 'row';
}

export function CourseStatusMenu({ courseName, status, onSelect, variant }: CourseStatusMenuProps) {
  const menuId = `${useId()}-menu`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // 키보드로 열었거나 메뉴 안에서 화살표 · Home · End 를 쓴 뒤에만 가리킨 항목에 포커스 링을 그린다 (마우스 · 터치로 열면 링 없음)
  const [keyboardNav, setKeyboardNav] = useState(false);
  const failed = status === 'failed';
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

  /** 칩 아래에(자리가 모자라면 위에) 칩 왼쪽 끝에 맞춰 놓고, 화면 밖으로 나가면 안쪽으로 민다 */
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;
    const anchor = (row ? trigger.firstElementChild ?? trigger : trigger).getBoundingClientRect();
    const viewWidth = document.documentElement.clientWidth;
    const viewHeight = window.innerHeight;
    menu.style.left = '0px';
    menu.style.top = '0px';
    const origin = menu.getBoundingClientRect();
    const below = viewHeight - anchor.bottom - GAP - EDGE;
    const upward = below < origin.height && anchor.top - GAP - EDGE > below;
    const preferLeft = row ? anchor.right - origin.width : anchor.left;
    const left = Math.min(Math.max(preferLeft, EDGE), Math.max(viewWidth - EDGE - origin.width, EDGE));
    const top = upward ? Math.max(anchor.top - GAP - origin.height, EDGE) : anchor.bottom + GAP;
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

  const choose = (value: PastCourseStatus) => {
    close(true);
    if (value !== status) onSelect(value);
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []);
    const index = items.indexOf(document.activeElement as HTMLElement);
    const focusAt = (i: number) => {
      setKeyboardNav(true);
      items[(i + items.length) % items.length]?.focus();
    };
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        focusAt(index + 1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        focusAt(index - 1);
        break;
      case 'Home':
        e.preventDefault();
        focusAt(0);
        break;
      case 'End':
        e.preventDefault();
        focusAt(items.length - 1);
        break;
      case 'Escape':
      case 'Tab':
        // Escape 는 수강 계획 화면의 Escape(학기 선택 해제)보다 먼저 처리한다 (preventDefault 를 보고 건너뛴다)
        e.preventDefault();
        close(true);
        break;
    }
  };

  const glyphSize = row ? 'h-[13px] w-[13px]' : 'h-2.5 w-2.5';
  const pill = cn(
    'inline-flex shrink-0 items-center rounded-full border leading-none font-bold whitespace-nowrap transition-[background-color,border-color,color,filter] duration-[160ms] ease-out',
    row ? 'h-[30px] gap-[5px] text-[13px]' : 'h-[18px] gap-[3px] text-[11px]',
    failed
      ? cn(
          'border-transparent bg-negative-tint text-negative-strong',
          // 블록: 글자를 감춘 좁은 줄에서는 이수 칩과 같은 여백(같은 크기)
          row ? 'pr-2.5 pl-[9px]' : 'pr-[3px] pl-1 @min-[131px]/meta:pr-1.5 @min-[131px]/meta:pl-[5px]'
        )
      : cn(
          'border-transparent text-ink-2',
          row ? 'px-2' : 'pr-[3px] pl-1',
          open ? 'border-line-strong bg-surface text-ink' : 'bg-transparent'
        )
  );
  const hover = failed
    ? 'hover:brightness-[.95]'
    : 'hover:border-line-strong hover:bg-surface hover:text-ink';

  const content = (
    <>
      <StatusGlyph status={status} className={glyphSize} />
      {row ? STATUS_LABELS[status] : failed && <span className={FAILED_LABEL}>{STATUS_LABELS[status]}</span>}
      <ChevronDown
        aria-hidden="true"
        strokeWidth={2.5}
        className={cn('shrink-0 opacity-70', row ? 'ml-px h-[9px] w-[9px]' : 'ml-px h-2 w-2')}
      />
    </>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${courseName} 상태, ${STATUS_LABELS[status]}`}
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
              failed ? 'group-hover/status:brightness-[.95]' : 'group-hover/status:border-line-strong group-hover/status:bg-surface group-hover/status:text-ink',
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
            aria-label={`${courseName} 상태`}
            onKeyDown={handleMenuKeyDown}
            onMouseDown={stop}
            onTouchStart={stop}
            onPointerDown={stop}
            onPointerMove={stop}
            onClick={stop}
            onFocus={stop}
            onBlur={stop}
            className="fixed top-0 left-0 z-[60] flex w-max max-w-[calc(100vw-16px)] min-w-[216px] animate-dropdown-in flex-col rounded-[12px] border border-line bg-surface p-1.5 shadow-float"
          >
            {OPTIONS.map((option) => {
              const checked = option.value === status;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={checked}
                  tabIndex={-1}
                  onClick={() => choose(option.value)}
                  className={cn(
                    'grid h-[46px] cursor-pointer grid-cols-[16px_minmax(0,1fr)_14px] items-center gap-2 rounded-[8px] px-2 text-left hover:bg-fill focus-visible:bg-fill',
                    // 키보드로 가리킨 항목: 안쪽 2px Accent 링 (마우스로 올린 항목은 채움 배경만)
                    keyboardNav
                      ? 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-accent'
                      : 'focus-visible:outline-none'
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
          </div>,
          document.body
        )}
    </>
  );
}

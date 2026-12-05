'use client';

import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { StatusGlyph } from '@/components/ui';
import { cn } from '@/lib/utils';
import { compareSemesters, parseCurrentSemester, sameCurrentSemester, type SemesterPosition } from '@/lib/currentSemester';
import type { CurrentSemester, Term } from '@/types';

// 수강 중인 학기: 이름 · 선택지 · 드롭다운 · 학기 머리의 위치 표시.
// 규칙(위치 · 상태 계산 · 추정)은 src/lib/currentSemester.ts 에 있고, 여기는 보여 주기만 한다.

/** 학기 이름: "4학년 1학기" / "모든 학기 마침" */
export function currentSemesterLabel(value: CurrentSemester): string {
  return value.kind === 'done' ? '모든 학기 마침' : `${value.year}학년 ${value.term === 'spring' ? '1학기' : '2학기'}`;
}

/** 폼 값 · 비교용 열쇠: "4-spring" / "done" */
export function currentSemesterKey(value: CurrentSemester): string {
  return value.kind === 'done' ? 'done' : `${value.year}-${value.term}`;
}

/** 1–4학년 1·2학기 — 온보딩의 선택지이자 드롭다운 목록의 바탕 */
export const BASE_CURRENT_SEMESTERS: readonly CurrentSemester[] = [1, 2, 3, 4].flatMap((year) =>
  (['spring', 'fall'] as const).map((term): CurrentSemester => ({ kind: 'semester', year, term }))
);

/**
 * 드롭다운 목록: 1–4학년 1·2학기 + 계획에 있는 5·6학년 학기 + (지금 값이 그 목록에 없는 학기면 그 학기) + 모든 학기 마침.
 * 학기 순서대로.
 */
export function currentSemesterChoices(
  semesters: ReadonlyArray<{ year: number; term: Term }>,
  value?: CurrentSemester | null
): CurrentSemester[] {
  const list: Array<Extract<CurrentSemester, { kind: 'semester' }>> = [];
  const add = (candidate: unknown) => {
    const parsed = parseCurrentSemester(candidate);
    if (parsed?.kind === 'semester' && !list.some((item) => sameCurrentSemester(item, parsed))) list.push(parsed);
  };
  BASE_CURRENT_SEMESTERS.forEach(add);
  semesters.forEach((s) => add({ kind: 'semester', year: s.year, term: s.term }));
  add(value);
  list.sort(compareSemesters);
  return [...list, { kind: 'done' }];
}

/**
 * 드롭다운에서 고른 학기의 저장 순서(화면 쪽). 고르면 그 값을 바로 보이고(show(value)), 저장은 한 번에 하나만 보낸다.
 * 저장을 기다리는 동안 또 고르면 마지막으로 고른 값만 기억했다가 앞 저장이 끝난 뒤 그 값을 보낸다(사이에 고른 값은 보내지 않는다).
 * 앞 저장이 실패해도 그 뒤에 고른 값이 있으면 보낸다. 모두 끝나면 show(null) — 드롭다운이 스토어 값(실패면 되돌린 값)으로 돌아간다.
 * 드롭다운이 보이는 값(마지막으로 고른 값)과 비교해 같은 값을 거르므로, 기다리는 동안 다시 고른 값도 버려지지 않는다.
 * 돌려주는 함수: pick(value, save) — save 는 저장을 끝내면(성공 · 실패 모두) 끝나는 Promise 를 돌려준다.
 */
export function createCurrentSemesterPickQueue(show: (value: CurrentSemester | null) => void) {
  let latest: CurrentSemester | null = null;
  let latestSave: ((value: CurrentSemester) => Promise<unknown>) | null = null;
  let running = false;
  return async (value: CurrentSemester, save: (value: CurrentSemester) => Promise<unknown>) => {
    latest = value;
    latestSave = save;
    show(value);
    if (running) return;
    running = true;
    try {
      let target = value;
      for (;;) {
        await latestSave(target).catch(() => undefined);
        if (!latest || sameCurrentSemester(latest, target)) break;
        target = latest;
      }
    } finally {
      running = false;
      latest = null;
      latestSave = null;
      show(null);
    }
  };
}

// ── 학기 머리의 위치 표시 (읽기 전용) ─────────────────────────────────────

export const SEMESTER_POSITION_LABEL: Record<SemesterPosition, string> = { past: '이수', now: '수강중', future: '예정' };

const POSITION_LOOK: Record<SemesterPosition, { glyph: 'completed' | 'enrolled' | 'planned'; className: string }> = {
  past: { glyph: 'completed', className: 'border-transparent bg-fill text-navy' },
  now: { glyph: 'enrolled', className: 'border-transparent bg-accent text-white' },
  future: { glyph: 'planned', className: 'border-dashed border-control bg-surface text-ink-2' },
};

/** 학기 머리의 이수 / 수강중 / 예정 표시. sm 18px(로드맵) · md 22px(모바일 학기 화면) */
export function SemesterPositionPill({
  position,
  size = 'sm',
  className,
}: {
  position: SemesterPosition;
  size?: 'sm' | 'md';
  className?: string;
}) {
  const look = POSITION_LOOK[position];
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border leading-none font-bold whitespace-nowrap',
        size === 'sm' ? 'h-[18px] gap-[3px] pr-1.5 pl-[5px] text-[11px]' : 'h-[22px] gap-1 pr-2 pl-[7px] text-[12px]',
        look.className,
        className
      )}
    >
      <StatusGlyph status={look.glyph} className={size === 'sm' ? 'h-2.5 w-2.5' : 'h-[11px] w-[11px]'} />
      {SEMESTER_POSITION_LABEL[position]}
    </span>
  );
}

// ── 드롭다운 ───────────────────────────────────────────────────────────────

type Phase = 'closed' | 'open' | 'closing';

/** 목록이 사라지는 시간(ms) — globals.css 의 dropdownOut 과 같다 */
const CLOSE_MS = 100;
const MAX_HEIGHT = 390;
const MIN_WIDTH = 184;
const GAP = 6;
const EDGE = 8;
/** 글자를 이어 친 것으로 보는 간격(ms) */
const TYPE_MS = 600;

interface CurrentSemesterPickerProps {
  value: CurrentSemester;
  /** 목록 (currentSemesterChoices) */
  choices: readonly CurrentSemester[];
  onChange: (value: CurrentSemester) => void;
  /** 이름을 주는 바깥 라벨의 id */
  labelledBy?: string;
  /** 바깥 라벨이 없을 때의 이름 */
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * 수강 중인 학기 드롭다운. 공용 Select 와 같은 방식(포커스는 버튼에 두고 목록 항목은 aria-activedescendant,
 * 목록은 가장 가까운 모달 또는 body 포털, 아래 자리가 모자라면 위로)에, 학년 사이 구분선과 버튼의 상태 글리프를 더했다.
 * 목록은 버튼의 오른쪽 끝에 맞춘다(화면 밖으로 나가면 안쪽으로 민다).
 */
export function CurrentSemesterPicker({
  value,
  choices,
  onChange,
  labelledBy,
  ariaLabel,
  disabled,
  className,
}: CurrentSemesterPickerProps) {
  const listboxId = `${useId()}-listbox`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  /** 자리를 잡는 바깥 상자(fixed) — 움직임은 안쪽 목록에만 주어 자리 계산이 흔들리지 않게 한다 */
  const popupRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const [phase, setPhase] = useState<Phase>('closed');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [container, setContainer] = useState<Element | null>(null);
  const isOpen = phase === 'open';
  const matched = choices.findIndex((choice) => sameCurrentSemester(choice, value));
  const selectedIndex = matched >= 0 ? matched : 0;

  if (disabled && phase !== 'closed') setPhase('closed');

  const close = useCallback(() => setPhase((prev) => (prev === 'open' ? 'closing' : prev)), []);

  const open = (index = selectedIndex) => {
    const trigger = triggerRef.current;
    if (disabled || !trigger || choices.length === 0) return;
    setContainer(trigger.closest('[aria-modal="true"]') ?? document.body);
    setActiveIndex(index);
    setPhase('open');
  };

  useEffect(() => {
    if (phase !== 'closing') return;
    const timer = window.setTimeout(() => setPhase('closed'), CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  /** 고르기 — 같은 값이면 닫기만 한다 */
  const commit = (index: number) => {
    const choice = choices[index];
    if (!choice || sameCurrentSemester(choice, value)) return;
    onChange(choice);
  };

  const clampIndex = (index: number) => Math.min(Math.max(index, 0), choices.length - 1);

  /** 글자를 쳐서 찾기: 이어 친 글자로 시작하는 항목 (같은 글자를 거듭 치면 다음 항목으로) */
  const findTyped = (key: string, from: number) => {
    const now = Date.now();
    const buffer = typed.current;
    buffer.text = now - buffer.at > TYPE_MS ? key : buffer.text + key;
    buffer.at = now;
    const query = buffer.text.toLowerCase();
    const repeated = query.split('').every((ch) => ch === query[0]);
    const needle = repeated ? query[0] : query;
    const start = repeated ? from + 1 : Math.max(from, 0);
    for (let n = 0; n < choices.length; n += 1) {
      const i = (start + n) % choices.length;
      if (currentSemesterLabel(choices[i]).toLowerCase().startsWith(needle)) return i;
    }
    return -1;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled || e.ctrlKey || e.metaKey) return;
    const typing = e.key.length === 1 && !e.altKey && (e.key !== ' ' || Date.now() - typed.current.at < TYPE_MS);
    if (typing) {
      e.preventDefault();
      const found = findTyped(e.key, isOpen ? activeIndex : selectedIndex);
      if (found < 0) return;
      if (isOpen) setActiveIndex(found);
      else commit(found);
      return;
    }

    if (!isOpen) {
      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowUp':
        case 'Enter':
        case ' ':
          e.preventDefault();
          open();
          break;
        case 'Home':
          e.preventDefault();
          open(0);
          break;
        case 'End':
          e.preventDefault();
          open(choices.length - 1);
          break;
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiveIndex((i) => clampIndex(i + 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        if (e.altKey) {
          commit(activeIndex);
          close();
        } else {
          setActiveIndex((i) => clampIndex(i - 1));
        }
        break;
      case 'PageDown':
        e.preventDefault();
        setActiveIndex((i) => clampIndex(i + 8));
        break;
      case 'PageUp':
        e.preventDefault();
        setActiveIndex((i) => clampIndex(i - 8));
        break;
      case 'Home':
        e.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        e.preventDefault();
        setActiveIndex(choices.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        commit(activeIndex);
        close();
        break;
      case 'Tab':
        // 가리키던 항목을 고르고 닫는다. 포커스 이동은 브라우저에 맡긴다
        commit(activeIndex);
        close();
        break;
    }
  };

  /** 목록을 버튼 아래(자리가 모자라면 위)에, 버튼의 오른쪽 끝에 맞춰 놓는다 — 다시 그리지 않도록 스타일을 직접 쓴다 */
  const place = useCallback(() => {
    const trigger = triggerRef.current;
    const popup = popupRef.current;
    const list = listRef.current;
    if (!trigger || !popup || !list) return;
    const box = trigger.getBoundingClientRect();
    const viewWidth = document.documentElement.clientWidth;
    const viewHeight = window.innerHeight;

    // 조상에 transform 이 있으면 fixed 의 기준이 화면이 아니다 — 원점에 놓아 보고 어긋난 만큼 뺀다
    popup.style.left = '0px';
    popup.style.top = '0px';
    popup.style.width = `${Math.max(Math.min(Math.max(box.width, MIN_WIDTH), viewWidth - EDGE * 2), 0)}px`;
    list.style.maxHeight = 'none';
    const origin = popup.getBoundingClientRect();
    const natural = Math.min(origin.height, MAX_HEIGHT);

    const below = viewHeight - box.bottom - GAP - EDGE;
    const above = box.top - GAP - EDGE;
    const upward = below < Math.min(natural, 200) && above > below;
    const limit = Math.min(Math.max(upward ? above : below, 96), MAX_HEIGHT);
    const height = Math.min(natural, limit);
    const left = Math.min(Math.max(box.right - origin.width, EDGE), Math.max(viewWidth - EDGE - origin.width, EDGE));
    const top = upward ? box.top - GAP - height : box.bottom + GAP;

    list.style.maxHeight = `${limit}px`;
    popup.style.left = `${left - origin.left}px`;
    popup.style.top = `${top - origin.top}px`;
    list.dataset.side = upward ? 'top' : 'bottom';
  }, []);

  // 열릴 때: 자리 잡고, 고른 항목이 목록 가운데쯤 보이게 한다
  useLayoutEffect(() => {
    if (!isOpen) return;
    place();
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (list && item) list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
  }, [isOpen, place]);

  // 가리키는 항목이 목록 스크롤 밖이면 보이게 한다
  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    document.getElementById(`${listboxId}-o${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex, listboxId]);

  useEffect(() => {
    if (!isOpen) return;
    const trigger = triggerRef.current;
    if (!trigger) return;

    // 바깥을 누르면 닫는다 (사파리는 버튼을 눌러도 포커스를 주지 않아 blur 만으로는 모자라다)
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!trigger.contains(target) && !popupRef.current?.contains(target)) close();
    };
    // Escape 는 목록만 닫는다 — 수강 계획의 window Escape(학기 선택 해제)로 올라가지 않게 버튼에서 멈춘다
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    // 화면이 움직이면 버튼을 따라간다(목록 안 스크롤은 제외). 버튼이 화면 밖으로 나가면 닫는다
    let frame = 0;
    const follow = (e: Event) => {
      if (e.target instanceof Node && popupRef.current?.contains(e.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = trigger.getBoundingClientRect();
        const gone =
          !trigger.isConnected ||
          (box.width === 0 && box.height === 0) ||
          box.bottom <= 0 ||
          box.top >= window.innerHeight ||
          box.right <= 0 ||
          box.left >= document.documentElement.clientWidth;
        if (gone) close();
        else place();
      });
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    trigger.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      trigger.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
      cancelAnimationFrame(frame);
    };
  }, [isOpen, close, place]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-activedescendant={isOpen && activeIndex >= 0 ? `${listboxId}-o${activeIndex}` : undefined}
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : ariaLabel}
        disabled={disabled}
        onClick={(e) => {
          e.currentTarget.focus();
          if (isOpen) close();
          else open();
        }}
        onKeyDown={handleKeyDown}
        // 스페이스는 keydown 에서 처리했다 — keyup 에 이어지는 버튼 클릭을 막는다
        onKeyUp={(e) => {
          if (e.key === ' ') e.preventDefault();
        }}
        onBlur={close}
        className={cn(
          'inline-flex h-[34px] max-w-full min-w-[148px] cursor-pointer items-center justify-between gap-2.5 rounded-[8px] border border-control bg-surface pr-2.5 pl-[11px] text-[13px] font-semibold whitespace-nowrap text-ink hover:bg-fill disabled:cursor-not-allowed disabled:opacity-40 max-md:h-11 max-md:text-[14px]',
          isOpen && 'border-accent shadow-[0_0_0_3px_var(--color-accent-tint)]',
          className
        )}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <StatusGlyph status={value.kind === 'done' ? 'completed' : 'enrolled'} className="h-[13px] w-[13px] text-accent" />
          <span className="truncate">{currentSemesterLabel(value)}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={2.5}
          className={cn('h-2.5 w-2.5 shrink-0 text-ink-2 transition-transform duration-150 ease-out', isOpen && 'rotate-180')}
        />
      </button>

      {phase !== 'closed' &&
        container &&
        createPortal(
          <div
            ref={popupRef}
            // 목록을 눌러도 포커스는 버튼에 남는다
            onMouseDown={(e) => e.preventDefault()}
            className={cn('fixed top-0 left-0 z-[60]', !isOpen && 'pointer-events-none')}
          >
            <div
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-labelledby={labelledBy}
              aria-label={labelledBy ? undefined : ariaLabel}
              className={cn(
                'flex flex-col overflow-y-auto overscroll-contain rounded-[12px] border border-line bg-surface p-1.5 shadow-float',
                isOpen ? 'animate-dropdown-in' : 'animate-dropdown-out'
              )}
            >
              {choices.map((choice, index) => {
                const isSelected = index === selectedIndex;
                const previous = choices[index - 1];
                // 학년이 바뀌는 곳과 '모든 학기 마침' 앞에 구분선
                const divider =
                  !!previous &&
                  (choice.kind === 'done' || (previous.kind === 'semester' && previous.year !== choice.year));
                return (
                  <Fragment key={currentSemesterKey(choice)}>
                    {divider && <div role="none" className="mx-1.5 my-1 shrink-0 border-t border-line" />}
                    <div
                      id={`${listboxId}-o${index}`}
                      role="option"
                      aria-selected={isSelected}
                      onMouseMove={() => {
                        if (index !== activeIndex) setActiveIndex(index);
                      }}
                      onClick={() => {
                        commit(index);
                        close();
                      }}
                      className={cn(
                        'flex min-h-[34px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2.5 text-[13px] leading-5 max-md:min-h-11 max-md:text-[14px]',
                        'transition-colors duration-100 ease-out',
                        isSelected ? 'font-bold text-accent' : 'font-medium text-ink',
                        index === activeIndex && 'bg-fill'
                      )}
                    >
                      <span className="min-w-0">{currentSemesterLabel(choice)}</span>
                      <Check
                        aria-hidden="true"
                        strokeWidth={2.5}
                        className={cn('h-[13px] w-[13px] shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
                      />
                    </div>
                  </Fragment>
                );
              })}
            </div>
          </div>,
          container
        )}
    </>
  );
}

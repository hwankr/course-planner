'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { useDialogFocus } from './useDialogFocus';

// v2 대화상자 틀 (수강 계획 화면의 학기 추가 · 커스텀 과목 · 요건 수정 · 확인):
// 흰 패널(1px Line, 둥글기 16) + 떠 있는 것에만 쓰는 shadow-float, 머리 18/26 700, 본문 스크롤, 아래 버튼 줄.
// 열릴 때 첫 포커스 · Tab 순환 · Escape 는 useDialogFocus 가, 닫힌 뒤 포커스를 어디로 돌려줄지는 아래 '포커스 복귀'가 맡는다.
// 대화상자는 document.body 로 포털해 그린다: 호출한 쪽이 sticky(≥1024 과목 리스트)·바텀 시트 안에 있어도
// 그 쌓임 맥락에 갇히지 않고, 어두운 면이 셸 사이드바(z-40)·탭바까지 덮어 바깥 클릭을 받는다.

// ── 포커스 복귀 ─────────────────────────────────────────────────────────────
// 대화상자가 닫히면(또는 확정한 작업으로 트리거가 사라지면) 포커스를 다음 순서로 돌려준다. body 에 두지 않는다.
//   1. 연 트리거 — 아직 문서에 있고 보이며, 같은 조작(같은 역할 · 학기)일 때
//   2. 호출처가 넘긴 대체 대상(fallbackFocus) — 역할 · 학년 · 학기 표식(focusTarget)으로 찾은, 지금 배치에서 보이는 첫 요소
//   3. 안전망 — 학기 영역(data-focus-start)의 첫 조작 요소, 없으면 수강 계획 본문(data-planner-root)의 첫 조작 요소
// 아직 열린 대화상자(예: 모바일 과목 시트)가 있으면 그 안에서만 고르고, 맞는 것이 없으면 그 대화상자의 첫 조작 요소로 간다.
// 회원 저장처럼 확정 뒤 데이터가 늦게 바뀌어 돌려준 요소가 사라지거나 다른 학기의 조작으로 바뀌면,
// 사용자가 다시 누르거나 키를 치기 전까지(최대 10초) 지켜보다가 같은 순서로 다시 고른다.
// 학기 삭제 · 비우기 · 초기화처럼 확정한 작업의 결과를 기다려야 하면 아래 '결과를 기다리는 포커스 복귀'를 쓴다(시간 한도 없음).

export type FocusRole =
  | 'semester-head' // 학기 머리(학기 선택)
  | 'semester-menu' // 학기 관리 ⋯
  | 'semester-clear' // 모바일 학기 화면의 '학기 비우기'
  | 'semester-delete' // 모바일 학기 화면의 '학기 삭제'
  | 'semester-add-course' // 모바일 학기 화면의 그 학기 '과목 추가'
  | 'add-semester' // 학기 추가 (빈 칸 · 필터 옆 · 모바일 빈 학기 · 전체 학기 목록)
  | 'edit-requirements' // 요건 수정 · 직접 입력
  | 'reset-plan' // 초기화
  | 'custom-course'; // 커스텀 과목 만들기

type FocusSlot = { year: number; term: string };
const slotKey = (slot: FocusSlot) => `${slot.year}-${slot.term}`;

/** 조작 요소에 붙이는 표식 (역할 · 학기). 대화상자가 닫힐 때 버튼 이름이 아니라 이 값으로 대체 대상을 찾는다 */
export function focusTarget(role: FocusRole, slot?: FocusSlot) {
  return slot ? { 'data-focus-role': role, 'data-focus-slot': slotKey(slot) } : { 'data-focus-role': role };
}

/** focusTarget 표식의 선택자. slot 을 주면 그 학기만, null 이면 학기가 없는 것(필터 옆 '학기 추가' 등)만 */
export function focusSelector(role: FocusRole, slot?: FocusSlot | null) {
  const base = `[data-focus-role="${role}"]`;
  if (slot === undefined) return base;
  return slot ? `${base}[data-focus-slot="${slotKey(slot)}"]` : `${base}:not([data-focus-slot])`;
}

/**
 * 학기 비우기 · 삭제의 대체 대상. cancel: 닫기 · 취소(학기는 그대로, 화면을 돌려 배치만 바뀌었을 수 있다) / confirm: 확정 뒤.
 * 비우면 과목이 0이 되어 '학기 비우기'가 사라지고, 삭제하면 그 학기의 조작이 모두 사라진다.
 */
export function semesterFocusFallbacks(action: 'clear' | 'delete', slot: FocusSlot, after: 'cancel' | 'confirm'): string[] {
  if (action === 'clear') {
    return [
      focusSelector('semester-clear', slot),
      focusSelector('semester-menu', slot),
      focusSelector('semester-head', slot),
      focusSelector('semester-add-course', slot),
    ];
  }
  return after === 'cancel'
    ? [focusSelector('semester-delete', slot), focusSelector('semester-menu', slot), focusSelector('semester-head', slot)]
    : // 그 자리에 생긴 빈 칸 '추가' → (모바일) 이어서 보이는 학기의 '과목 추가' → 다른 학기 추가
      [focusSelector('add-semester', slot), focusSelector('semester-add-course'), focusSelector('add-semester')];
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 조작 이름 (aria-label 이 있으면 그것, 없으면 글자) */
function controlName(el: Element) {
  return (el.getAttribute('aria-label') ?? el.textContent ?? '').trim();
}

/**
 * 같은 조작인지 가리는 값: 표식이 있으면 역할 · 학기, 없으면 이름.
 * (모바일 학기 화면은 보는 학기가 바뀌면 같은 버튼 요소를 다른 학기용으로 다시 쓴다)
 */
export function focusIdentity(el: Element) {
  const role = el.getAttribute('data-focus-role');
  return role ? `${role}|${el.getAttribute('data-focus-slot') ?? ''}` : controlName(el);
}

/** 지금 포커스를 줄 수 있는 보이는 요소 */
function isUsable(el: Element | null | undefined): el is HTMLElement {
  return (
    el instanceof HTMLElement &&
    el.isConnected &&
    el.getClientRects().length > 0 &&
    !el.matches(':disabled') &&
    !el.closest('[inert]')
  );
}

function topModal() {
  const modals = document.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  return modals[modals.length - 1] ?? null;
}

function firstUsable(container: Element) {
  return Array.from(container.querySelectorAll(FOCUSABLE)).find(isUsable) ?? null;
}

export interface FocusReturnPlan {
  /** 연 트리거 (없으면 null) */
  opener: HTMLElement | null;
  /** 열 때의 focusIdentity — 생략하면 지금 값 */
  openerIdentity?: string;
  /** 대체 대상 선택자, 앞에 있는 것부터 */
  fallbacks: readonly string[];
}

function pickReturnTarget({ opener, openerIdentity, fallbacks }: Required<FocusReturnPlan>): HTMLElement | null {
  const scope = topModal();
  const inScope = (el: Element) => (scope ? scope.contains(el) : !el.closest('[aria-modal="true"]'));
  // 1. 연 트리거
  if (isUsable(opener) && inScope(opener) && focusIdentity(opener) === openerIdentity) return opener;
  // 2. 호출처가 알려 준 대체 대상
  for (const selector of fallbacks) {
    const match = Array.from(document.querySelectorAll(selector)).find(
      (el): el is HTMLElement => isUsable(el) && inScope(el)
    );
    if (match) return match;
  }
  // 3. 안전망
  if (scope) return firstUsable(scope) ?? scope;
  for (const selector of ['[data-focus-start]', '[data-planner-root]']) {
    for (const container of Array.from(document.querySelectorAll(selector))) {
      const first = firstUsable(container);
      if (first) return first;
    }
  }
  return null;
}

/** 지금 포커스를 그대로 둬도 되는지: 보이는 조작 요소이고, 다른 학기용으로 바뀐 트리거가 아니며, 열린 대화상자 밖이 아니다 */
function isAcceptable(el: Element | null, plan: Required<FocusReturnPlan>) {
  if (!isUsable(el) || el === document.body) return false;
  if (el === plan.opener && focusIdentity(el) !== plan.openerIdentity) return false;
  const scope = topModal();
  return scope ? scope.contains(el) : true;
}

// ── 결과를 기다리는 포커스 복귀 ─────────────────────────────────────────────
// 학기 삭제 · 비우기 · 계획 초기화를 확정하면, 대화상자는 결과가 목록에 반영되기 전에 닫힌다(회원은 저장 응답도 기다린다).
// 그때 고른 대상은 임시다 — 화면을 돌려 연 버튼이 사라졌으면 아직 없는 '그 자리의 빈 칸' 대신 다른 학기의 빈 칸을 고르고,
// 응답이 늦으면 아직 원래 학기를 가리킨다. 그래서 작업을 시작하는 쪽(usePlannerFocusHold)이 기다림을 알리면
// 이어서 불리는 포커스 복귀(대화상자가 닫힐 때 · 빈 학기 바로 삭제)가 그것을 넘겨받아 시간 한도 없이 지켜보고,
// 결과가 목록에 반영된 렌더(성공) 또는 실패로 되돌린 렌더에서 같은 순서로 한 번 다시 고른다. 실패면 원래 학기의 조작이 대체 대상이다.
// 그 사이 사용자가 누르거나 키를 쳤거나 화면이 포커스를 다른 곳으로 옮겼으면 건드리지 않는다.

type FocusOutcome = 'done' | 'failed';

interface FocusHold {
  /** 실패해 되돌렸을 때의 대체 대상 (원래 학기의 조작) */
  failed: readonly string[];
  settled: boolean;
  /** 넘겨받은 포커스 복귀가 결과를 받는 곳. null 은 기다림을 그냥 푼다(화면을 떠남 · 새 작업) */
  onSettle: ((outcome: FocusOutcome | null) => void) | null;
}

/** 아직 어느 포커스 복귀도 넘겨받지 않은 기다림 */
let unclaimedHold: FocusHold | null = null;

function settleHold(hold: FocusHold, outcome: FocusOutcome | null) {
  if (hold.settled) return;
  hold.settled = true;
  if (unclaimedHold === hold) unclaimedHold = null;
  hold.onSettle?.(outcome);
}

export interface PlannerFocusHold {
  /** 작업이 끝났다(성공 'done' · 실패 'failed'). 그 결과가 화면에 반영된 렌더에서 포커스를 다시 고른다 */
  finish(outcome: FocusOutcome): void;
}

/**
 * 확정한 작업의 결과가 목록에 반영된 렌더에서 포커스 복귀를 마무리한다. data 는 화면이 그리는 값(수강 계획 화면은 activePlan)이다.
 * 돌려주는 begin(reflected, failedFallbacks) 을 작업을 시작할 때 — 대화상자를 닫거나 포커스를 돌려주기 전, 첫 await 전에 — 부르고,
 * 작업이 끝나면 finish 한다. reflected(data, outcome) 가 참인 렌더 뒤에 포커스를 다시 고른다.
 */
export function usePlannerFocusHold<T>(data: T) {
  const entryRef = useRef<{
    hold: FocusHold;
    reflected: (data: T, outcome: FocusOutcome) => boolean;
    outcome: FocusOutcome | null;
  } | null>(null);
  const [finished, setFinished] = useState(0);

  useEffect(() => {
    const entry = entryRef.current;
    if (!entry?.outcome || !entry.reflected(data, entry.outcome)) return;
    entryRef.current = null;
    settleHold(entry.hold, entry.outcome);
  }, [data, finished]);

  // 화면을 떠나면 기다림을 푼다
  useEffect(
    () => () => {
      const entry = entryRef.current;
      entryRef.current = null;
      if (entry) settleHold(entry.hold, null);
    },
    []
  );

  return useCallback(
    (reflected: (data: T, outcome: FocusOutcome) => boolean, failedFallbacks: readonly string[]): PlannerFocusHold => {
      const previous = entryRef.current;
      if (previous) settleHold(previous.hold, null);
      const hold: FocusHold = { failed: failedFallbacks, settled: false, onSettle: null };
      unclaimedHold = hold;
      const entry = { hold, reflected, outcome: null as FocusOutcome | null };
      entryRef.current = entry;
      return {
        finish(outcome) {
          if (entryRef.current !== entry || entry.outcome) return;
          entry.outcome = outcome;
          setFinished((n) => n + 1);
        },
      };
    },
    []
  );
}

const GUARD_MS = 10_000;
let stopFocusGuard: (() => void) | null = null;

/**
 * 포커스를 돌려준다(위 순서). 지금 포커스가 이미 맞는 곳(트리거로 복귀함, 화면이 새 학기로 옮김 등)이면 그대로 두고,
 * 그 요소가 뒤늦게 사라지거나 다른 학기의 조작으로 바뀌면 같은 순서로 다시 고른다.
 * 사용자가 누르거나 키를 치거나, 화면이 포커스를 다른 곳으로 옮기면 지켜보기를 그만둔다.
 * 확정한 작업의 결과를 기다리는 중(usePlannerFocusHold)이면 그 기다림을 넘겨받아, 결과가 반영될 때까지 시간 한도 없이 지켜본다.
 */
export function returnPlannerFocus(input: FocusReturnPlan) {
  if (typeof document === 'undefined') return;
  let plan: Required<FocusReturnPlan> = {
    ...input,
    openerIdentity: input.openerIdentity ?? (input.opener ? focusIdentity(input.opener) : ''),
  };
  const hold = unclaimedHold;
  unclaimedHold = null;
  if (!isAcceptable(document.activeElement, plan)) pickReturnTarget(plan)?.focus();

  stopFocusGuard?.();
  const active = document.activeElement;
  let current = isUsable(active) ? active : null;
  let currentIdentity = current ? focusIdentity(current) : '';
  const check = () => {
    const now = document.activeElement;
    const lost = !now || now === document.body;
    if (!lost && now !== current) {
      stop();
      return;
    }
    if (!lost && isUsable(current) && focusIdentity(current) === currentIdentity) return;
    const next = pickReturnTarget(plan);
    if (!next) return;
    current = next;
    currentIdentity = focusIdentity(next);
    if (document.activeElement !== next) next.focus();
  };
  const observer = new MutationObserver(check);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['aria-label', 'data-focus-slot', 'disabled', 'hidden', 'class', 'style'],
  });
  let timer = 0;
  const watchFor = () => {
    timer = window.setTimeout(() => stop(), GUARD_MS);
  };
  if (hold) {
    // 결과가 반영된(실패면 되돌린) 렌더에서 같은 순서로 한 번 다시 고르고, 그 뒤로는 다른 닫기처럼 잠시 더 지켜본다
    hold.onSettle = (outcome) => {
      hold.onSettle = null;
      if (!outcome) return stop();
      const now = document.activeElement;
      if (now && now !== document.body && now !== current) return stop();
      if (outcome === 'failed') plan = { ...plan, fallbacks: hold.failed };
      const next = pickReturnTarget(plan);
      if (next) {
        current = next;
        currentIdentity = focusIdentity(next);
        if (document.activeElement !== next) next.focus();
      }
      watchFor();
    };
  } else {
    watchFor();
  }
  function stop() {
    observer.disconnect();
    window.clearTimeout(timer);
    if (hold) hold.onSettle = null;
    document.removeEventListener('pointerdown', stop, true);
    document.removeEventListener('keydown', stop, true);
    if (stopFocusGuard === stop) stopFocusGuard = null;
  }
  document.addEventListener('pointerdown', stop, true);
  document.addEventListener('keydown', stop, true);
  stopFocusGuard = stop;
}

const SIZE = {
  /** 확인 대화상자 */
  sm: 'max-w-[400px]',
  /** 학기 추가 · 커스텀 과목 */
  md: 'max-w-[440px]',
  /** 요건 수정 (입력이 많음) */
  lg: 'max-w-[640px]',
} as const;

export interface PlannerDialogProps {
  onClose: () => void;
  /** 제목 요소 id — 패널의 aria-labelledby */
  labelledBy: string;
  /** 설명 요소 id — 패널의 aria-describedby */
  describedBy?: string;
  size?: keyof typeof SIZE;
  /** 바깥(어두운 면)을 누르면 닫는다 */
  closeOnBackdrop?: boolean;
  /** 되돌릴 수 없는 작업 확인은 alertdialog */
  role?: 'dialog' | 'alertdialog';
  initialFocus?: 'first' | 'container';
  /**
   * 연 트리거를 쓸 수 없을 때(화면을 돌려 배치가 바뀜 · 확정으로 사라짐) 포커스를 줄 대체 대상 — focusSelector 선택자, 앞에 있는 것부터.
   * 함수면 닫히는 순간에 불러 고른다(확정했는지에 따라 다를 때).
   */
  fallbackFocus?: readonly string[] | (() => readonly string[]);
  className?: string;
  children: React.ReactNode;
}

export function PlannerDialog({
  onClose,
  labelledBy,
  describedBy,
  size = 'md',
  closeOnBackdrop = false,
  role = 'dialog',
  initialFocus = 'first',
  fallbackFocus,
  className,
  children,
}: PlannerDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<{ el: HTMLElement | null; identity: string }>({ el: null, identity: '' });
  const fallbackRef = useRef(fallbackFocus);
  useEffect(() => {
    fallbackRef.current = fallbackFocus;
  });

  // 연 트리거와 그 정체(역할 · 학기)를 기억한다 — useDialogFocus 가 포커스를 대화상자 안으로 옮기기 전이어야 해서 먼저 선언한다.
  // (개발 모드 StrictMode 는 효과를 한 번 더 실행하는데, 그때 포커스가 이미 대화상자 안이면 처음 기억한 트리거를 그대로 둔다)
  useEffect(() => {
    const active = document.activeElement;
    if (active && panelRef.current?.contains(active)) return;
    const el = active instanceof HTMLElement && active !== document.body ? active : null;
    openerRef.current = { el, identity: el ? focusIdentity(el) : '' };
  }, []);

  // Escape 는 document 단계에서 먼저 처리해 수강 계획 화면의 window Escape(학기 선택 해제)보다 앞선다.
  useDialogFocus(panelRef, true, { onEscape: onClose, initialFocus });

  // 열린 채 조작을 받는 동안: 누른 버튼이 잠시 비활성이 되거나 사라져 포커스가 body 로 빠지면
  // 대화상자 안(직전에 포커스가 있던 요소, 쓸 수 없으면 패널)으로 되돌린다.
  // 포커스가 옮겨 가는 도중(focusout 중에는 잠시 body 다)에는 판단하지 않고, 옮김이 끝난 뒤 —
  // 그리고 브라우저가 비활성이 된 요소의 포커스를 렌더링 단계에서 옮기므로 한 프레임 뒤에도 — 본다.
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    let last: HTMLElement | null = null;
    let frame = 0;
    let timer = 0;
    const remember = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement) last = e.target;
    };
    const recover = () => {
      const active = document.activeElement;
      if ((active && active !== document.body) || topModal() !== panel) return;
      (isUsable(last) && panel.contains(last) ? last : panel).focus();
    };
    const schedule = (e?: Event | MutationRecord[]) => {
      // 다른 요소로 옮겨 가는 focusout 은 볼 필요가 없다
      if (e instanceof FocusEvent && e.relatedTarget) return;
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        recover();
        frame = requestAnimationFrame(() => {
          recover();
          timer = window.setTimeout(recover);
        });
      });
    };
    panel.addEventListener('focusin', remember);
    panel.addEventListener('focusout', schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(panel, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });
    return () => {
      panel.removeEventListener('focusin', remember);
      panel.removeEventListener('focusout', schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, []);

  // 닫힐 때: useDialogFocus 의 트리거 복귀(먼저 선언돼 먼저 정리된다) 결과를 보고, 맞지 않으면 위 순서로 돌려준다
  useEffect(() => {
    const opener = openerRef;
    const fallback = fallbackRef;
    const panel = panelRef.current;
    return () => {
      // StrictMode 의 시험 정리(대화상자는 그대로 붙어 있다)에서는 아무것도 하지 않는다
      if (panel?.isConnected) return;
      const list = fallback.current;
      returnPlannerFocus({
        opener: opener.current.el,
        openerIdentity: opener.current.identity,
        fallbacks: (typeof list === 'function' ? list() : list) ?? [],
      });
    };
  }, []);

  // 사용자 조작으로만 열리므로 서버 렌더에는 나오지 않는다
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      // 가림막을 눌러도(마우스 · 터치) 포커스가 대화상자 밖 body 로 나가지 않는다. 닫는 가림막은 아래 click 에서 닫는다.
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
      }}
      onClick={closeOnBackdrop ? (e) => { if (e.target === e.currentTarget) onClose(); } : undefined}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        className={cn(
          'flex max-h-[calc(100dvh-32px)] w-full flex-col rounded-[16px] border border-line bg-surface shadow-float outline-none',
          SIZE[size],
          className
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

/** 머리: 제목 18/26 700 + 설명 13/18 Ink2 */
export function PlannerDialogHeader({
  id,
  title,
  description,
  descriptionId,
}: {
  id: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  descriptionId?: string;
}) {
  return (
    <div className="flex shrink-0 flex-col gap-1 px-5 pt-5 pb-1 md:px-6 md:pt-[22px]">
      <h2 id={id} className="m-0 text-[18px] leading-[26px] font-bold tracking-[-0.02em] text-ink">
        {title}
      </h2>
      {description != null && (
        <p id={descriptionId} className="m-0 text-[13px] leading-[18px] text-ink-2">
          {description}
        </p>
      )}
    </div>
  );
}

/** 본문: 넘치면 이 영역만 스크롤 */
export function PlannerDialogBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-2 md:px-6', className)}>{children}</div>;
}

/** 아래 버튼 줄: 오른쪽 맞춤, 보조(테두리) → 주(채움) 순서 */
export function PlannerDialogFooter({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('flex shrink-0 flex-wrap items-center justify-end gap-2 px-5 pt-3 pb-5 md:px-6', className)}>
      {children}
    </div>
  );
}

export interface ConfirmDialogProps {
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
  /** 확인 대화상자 id 접두사 (한 화면에 여럿일 때 구분) */
  idPrefix: string;
  /** 취소 · 닫은 뒤, 연 트리거를 쓸 수 없을 때의 대체 포커스 대상 (PlannerDialog fallbackFocus) */
  fallbackFocus?: readonly string[];
  /** 확정한 뒤의 대체 포커스 대상 — 작업 결과로 트리거가 사라질 때. 없으면 fallbackFocus */
  confirmFallbackFocus?: readonly string[];
}

/**
 * 되돌리기 어려운 작업 확인 (계획 초기화 · 학기 비우기 · 학기 삭제).
 * 디자인 언어대로 위험 행동은 빨강 테두리 버튼, 첫 포커스는 안전한 '취소'.
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
  isLoading = false,
  idPrefix,
  fallbackFocus,
  confirmFallbackFocus,
}: ConfirmDialogProps) {
  const titleId = `${idPrefix}-title`;
  const descId = `${idPrefix}-desc`;
  const confirmedRef = useRef(false);
  return (
    <PlannerDialog
      onClose={onCancel}
      labelledBy={titleId}
      describedBy={descId}
      size="sm"
      role="alertdialog"
      closeOnBackdrop
      fallbackFocus={() => (confirmedRef.current ? (confirmFallbackFocus ?? fallbackFocus) : fallbackFocus) ?? []}
    >
      <PlannerDialogHeader id={titleId} title={title} description={description} descriptionId={descId} />
      <PlannerDialogFooter className="pt-5">
        <Button type="button" variant="outline" size="lg" onClick={onCancel} disabled={isLoading}>
          취소
        </Button>
        <Button
          type="button"
          variant="outlineDanger"
          size="lg"
          onClick={() => {
            confirmedRef.current = true;
            onConfirm();
          }}
          isLoading={isLoading}
        >
          {confirmLabel}
        </Button>
      </PlannerDialogFooter>
    </PlannerDialog>
  );
}

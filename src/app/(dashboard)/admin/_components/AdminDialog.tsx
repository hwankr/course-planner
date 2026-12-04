'use client';

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, X } from 'lucide-react';
import { Button, Notice } from '@/components/ui';
import {
  PlannerDialog,
  PlannerDialogBody,
  PlannerDialogFooter,
  PlannerDialogHeader,
} from '@/components/features/PlannerDialog';
import { cn } from '@/lib/utils';

// 관리자 대화상자 (v2 대화상자 틀 PlannerDialog: body 포털 · 가림막이 사이드바까지 덮음 · 첫 입력에 포커스 ·
// Tab 순환 · Escape/닫기 버튼/취소/바깥 클릭으로 닫힘 · 닫힌 뒤 연 버튼(없으면 fallbackFocus)으로 포커스 복귀).
// 요청 중(pending · isPending 동기 잠금)에는 어느 경로로도 닫히지 않는다.

const ALERT_ICON = <CircleAlert className="h-4 w-4" strokeWidth={2} />;

// ── 입력 검사 ───────────────────────────────────────────────────────────────
// 브라우저 기본 말풍선은 끄고(noValidate) 칸에 적힌 규칙(required · min · max · 정수)을 여기서 읽어 문구로 만든다.
// 문구는 칸 아래(aria-invalid · aria-describedby)와 폼 안 알림(role="alert")에 보이고, 입력이 바뀔 때마다 다시 계산해
// 늘 지금의 문제만 말한다.

export interface AdminProblem {
  /** 문제가 있는 칸 — 또는 칸 묶음(fieldset) — 의 id */
  id: string;
  message: string;
}

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** 받침이 있으면 withFinal, 없으면 withoutFinal (한글이 아니면 둘 다 보여 준다) */
function josa(word: string, withFinal: string, withoutFinal: string) {
  const code = word.charCodeAt(word.length - 1);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? withFinal : withoutFinal;
  return `${withFinal}(${withoutFinal})`;
}

/** 칸 이름: data-label → 보이는 라벨 → aria-label. 끝의 ' *'(필수 표시)는 뺀다 */
function labelOf(el: Control) {
  const text = el.dataset.label ?? el.labels?.[0]?.textContent ?? el.getAttribute('aria-label') ?? '입력';
  return text.replace(/\s*\*\s*$/, '').trim() || '입력';
}

function controlProblem(el: Control): string | null {
  const label = labelOf(el);
  const validity = el.validity;
  if (validity.badInput) return `${label}에는 숫자를 입력해주세요.`;
  const empty = el.value.trim() === '';
  if (empty) {
    if (!el.required) return null;
    return el instanceof HTMLSelectElement
      ? `${label}${josa(label, '을', '를')} 선택해주세요.`
      : `${label}${josa(label, '을', '를')} 입력해주세요.`;
  }
  if (!(el instanceof HTMLInputElement)) return null;
  if (validity.rangeUnderflow) return `${label}${josa(label, '은', '는')} ${el.min} 이상이어야 합니다.`;
  if (validity.rangeOverflow) return `${label}${josa(label, '은', '는')} ${el.max} 이하여야 합니다.`;
  if (validity.stepMismatch) return `${label}${josa(label, '은', '는')} 정수로 입력해주세요.`;
  return null;
}

function collectProblems(form: HTMLFormElement, validate?: () => AdminProblem[]): AdminProblem[] {
  const found: AdminProblem[] = [];
  for (const el of Array.from(form.elements)) {
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) continue;
    if (!el.id || el.disabled || (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'hidden'))) continue;
    const message = controlProblem(el);
    if (message) found.push({ id: el.id, message });
  }
  for (const problem of validate?.() ?? []) {
    if (!found.some((p) => p.id === problem.id)) found.push(problem);
  }
  // 화면 순서대로 (첫 문제 칸에 포커스한다)
  const position = (id: string) => form.querySelector(`#${CSS.escape(id)}`);
  return found.sort((a, b) => {
    const ea = position(a.id);
    const eb = position(b.id);
    if (!ea || !eb || ea === eb) return 0;
    return ea.compareDocumentPosition(eb) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}

const problemsKey = (list: AdminProblem[]) => list.map((p) => `${p.id}:${p.message}`).join('\n');

const FOCUSABLE = 'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])';

/** 칸이 든 세로 스크롤 본문(폼 안, PlannerDialogBody) */
function scrollBodyOf(field: HTMLElement, form: HTMLFormElement | null): HTMLElement | null {
  let body = field.parentElement;
  while (body && body !== form && !/(auto|scroll)/.test(getComputedStyle(body).overflowY)) body = body.parentElement;
  return body && body !== form ? body : null;
}

/** 본문의 보이는 영역에 칸과 포커스 링이 들어오도록 그 본문의 scrollTop 만 최소로 옮긴다 */
function revealInScrollBody(field: HTMLElement, body: HTMLElement) {
  const style = getComputedStyle(field);
  const ring = style.outlineStyle === 'none' ? 0 : (parseFloat(style.outlineWidth) || 0) + (parseFloat(style.outlineOffset) || 0);
  const box = body.getBoundingClientRect();
  const top = box.top + body.clientTop + ring + 24; // 라벨이 보이도록 조금 더
  const bottom = box.top + body.clientTop + body.clientHeight - ring;
  const rect = field.getBoundingClientRect();
  if (rect.top < top) body.scrollTop -= top - rect.top;
  else if (rect.bottom > bottom) body.scrollTop += Math.min(rect.bottom - bottom, rect.top - top);
}

// ── 폼 대화상자 ─────────────────────────────────────────────────────────────

const SIZE_CLASS = {
  /** 440 — 입력 서너 개 */
  md: '',
  /** 640 — 두 열 입력 */
  lg: '',
  /** 960 — 작성 + 미리보기 */
  xl: 'max-w-[960px]',
} as const;

export interface AdminDialogProps {
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  /** 칸들. 함수면 fieldError(id) 로 그 칸의 지금 문제 문구를 받아 Input · Select · Textarea 의 error 로 넘긴다 */
  children: ReactNode | ((fieldError: (id: string) => string | undefined) => ReactNode);
  /** 검사를 통과한 제출. intent 는 누른 제출 버튼 (기본 'submit', 보조 제출은 secondaryAction.intent) */
  onSubmit: (intent: string) => void;
  /** 칸 규칙으로 표현할 수 없는 문제 (예: 개설 학기 하나 이상) */
  validate?: () => AdminProblem[];
  /** 서버 오류 — 폼 안 role="alert" 로 보인다(토스트는 가림막 뒤에 가린다). 입력을 바꾸면 호출처가 지운다 */
  error?: string | null;
  submitLabel: string;
  pendingLabel?: string;
  /** 취소와 주 제출 사이의 보조 제출 (예: 업데이트 소식 '바로 발행') */
  secondaryAction?: { label: string; pendingLabel: string; intent: string };
  /** 아래 버튼 줄 왼쪽 (예: 미리보기 토글) */
  leading?: ReactNode;
  size?: keyof typeof SIZE_CLASS;
  pending?: boolean;
  isPending?: () => boolean;
  fallbackFocus?: readonly string[] | (() => readonly string[]);
}

export function AdminDialog({
  title,
  description,
  onClose,
  children,
  onSubmit,
  validate,
  error,
  submitLabel,
  pendingLabel = '저장 중...',
  secondaryAction,
  leading,
  size = 'md',
  pending = false,
  isPending,
  fallbackFocus,
}: AdminDialogProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const alertId = `${uid}-alert`;
  const formRef = useRef<HTMLFormElement>(null);
  const [checked, setChecked] = useState(false);
  const [problems, setProblems] = useState<AdminProblem[]>([]);
  const [focusRequest, setFocusRequest] = useState<{ id: string; seq: number } | null>(null);
  const [intent, setIntent] = useState('submit');

  const busy = () => pending || !!isPending?.();
  const requestClose = () => {
    if (!busy()) onClose();
  };

  const recheck = () => {
    const form = formRef.current;
    if (!checked || !form) return;
    const next = collectProblems(form, validate);
    if (problemsKey(next) !== problemsKey(problems)) setProblems(next);
  };

  // 한 번 제출을 시도한 뒤에는 그릴 때마다 다시 검사한다 (호출처 상태로 정하는 문제 포함)
  useLayoutEffect(recheck);

  // 막힌 첫 칸에 포커스 — 알림을 그린 뒤에 준다(알림 줄 때문에 본문 아래 경계가 올라온다)
  useLayoutEffect(() => {
    if (!focusRequest) return;
    const form = formRef.current;
    const target = form?.querySelector<HTMLElement>(`#${CSS.escape(focusRequest.id)}`);
    if (!form || !target) return;
    const field = target.matches(FOCUSABLE) ? target : target.querySelector<HTMLElement>(FOCUSABLE);
    if (!field) return;
    const body = scrollBodyOf(field, form);
    const kept = body?.scrollTop ?? 0;
    field.focus({ preventScroll: true });
    if (!body) return;
    body.scrollTop = kept;
    // Select 는 숨긴 select 대신 보이는 버튼이 포커스를 받는다 — 실제로 포커스를 받은 요소를 보이게 한다
    const active = document.activeElement;
    revealInScrollBody(active instanceof HTMLElement && body.contains(active) ? active : field, body);
  }, [focusRequest]);

  const submit = (nextIntent: string) => {
    const form = formRef.current;
    if (busy() || !form) return;
    const found = collectProblems(form, validate);
    setChecked(true);
    setProblems(found);
    if (found.length) {
      setFocusRequest((prev) => ({ id: found[0].id, seq: (prev?.seq ?? 0) + 1 }));
      return;
    }
    setIntent(nextIntent);
    onSubmit(nextIntent);
  };

  const fieldError = (id: string) => (checked ? problems.find((p) => p.id === id)?.message : undefined);
  const shownProblem = checked && problems.length > 0;
  const alertText = shownProblem
    ? problems.length === 1
      ? problems[0].message
      : `${problems[0].message} 그 밖에 ${problems.length - 1}개 항목도 확인해주세요.`
    : error;

  return (
    <PlannerDialog
      onClose={requestClose}
      labelledBy={titleId}
      describedBy={description != null ? descId : undefined}
      size={size === 'md' ? 'md' : 'lg'}
      closeOnBackdrop
      fallbackFocus={fallbackFocus}
      className={cn('relative', SIZE_CLASS[size])}
    >
      <div className="pr-11 md:pr-12">
        <PlannerDialogHeader id={titleId} title={title} description={description} descriptionId={descId} />
      </div>
      <form
        ref={formRef}
        noValidate
        aria-busy={pending || undefined}
        onSubmit={(e) => {
          e.preventDefault();
          submit('submit');
        }}
        // 숫자 칸에 숫자가 아닌 글자를 치면 값은 그대로('')라 다시 그리지 않을 수 있다 — 입력 이벤트에서도 검사한다
        onInput={recheck}
        className="flex min-h-0 flex-1 flex-col"
      >
        <PlannerDialogBody className="flex flex-col gap-4">
          {typeof children === 'function' ? children(fieldError) : children}
        </PlannerDialogBody>

        {/* 알림은 본문 스크롤 밖 — 입력이 길어 본문이 스크롤돼도 단추 줄 바로 위에서 보인다 */}
        {alertText && (
          <div className="shrink-0 px-5 pt-2 md:px-6">
            <Notice id={alertId} role="alert" tone="negative" icon={ALERT_ICON}>
              {alertText}
            </Notice>
          </div>
        )}

        <PlannerDialogFooter>
          {leading != null && <div className="mr-auto flex items-center">{leading}</div>}
          <Button type="button" variant="outline" size="lg" onClick={requestClose} disabled={pending}>
            취소
          </Button>
          {secondaryAction && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              aria-disabled={pending || undefined}
              aria-busy={(pending && intent === secondaryAction.intent) || undefined}
              onClick={() => submit(secondaryAction.intent)}
              className="aria-disabled:cursor-wait aria-disabled:opacity-60"
            >
              {pending && intent === secondaryAction.intent ? secondaryAction.pendingLabel : secondaryAction.label}
            </Button>
          )}
          {/* 요청 중에도 disabled 로 만들지 않는다 — 포커스가 이 버튼에 남아 실패 알림 뒤 바로 다시 누를 수 있다 */}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            aria-disabled={pending || undefined}
            aria-busy={(pending && intent === 'submit') || undefined}
            aria-describedby={alertText ? alertId : undefined}
            className="aria-disabled:cursor-wait aria-disabled:opacity-60"
          >
            {pending && intent === 'submit' ? pendingLabel : submitLabel}
          </Button>
        </PlannerDialogFooter>
      </form>

      {/* 닫기 버튼은 보기에는 머리 오른쪽이지만 문서 순서는 맨 뒤 — 열릴 때 포커스가 첫 입력에 가고, Tab 순서는 입력 → 버튼 줄 → 닫기 */}
      <button
        type="button"
        onClick={requestClose}
        disabled={pending}
        aria-label="닫기"
        className="absolute top-2.5 right-2.5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] text-ink-2 hover:bg-fill hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 md:top-3.5 md:right-4 md:h-10 md:w-10"
      >
        <X aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
      </button>
    </PlannerDialog>
  );
}

// ── 확인 대화상자 ───────────────────────────────────────────────────────────

export interface AdminConfirmDialogProps {
  title: string;
  description: ReactNode;
  onClose: () => void;
  onConfirm: () => void;
  pending?: boolean;
  isPending?: () => boolean;
  confirmLabel?: string;
  pendingLabel?: string;
  /** 되돌릴 수 없는 작업이면 빨강 테두리 버튼(기본), 아니면 채운 주 버튼 */
  danger?: boolean;
  /** 요청 실패 문구 — 대화상자를 열어 둔 채 안에 role="alert" 로 보인다 */
  error?: string | null;
  /** 취소 · 닫은 뒤 연 버튼을 쓸 수 없을 때의 대체 포커스 대상 */
  fallbackFocus?: readonly string[] | (() => readonly string[]);
  /** 확정한 뒤(연 버튼이 사라질 수 있음)의 대체 포커스 대상. 없으면 fallbackFocus */
  confirmFallbackFocus?: readonly string[] | (() => readonly string[]);
}

/**
 * 되돌리기 어려운 작업 확인 (ActionConfirmDialog 와 같은 모양): 첫 포커스는 안전한 '취소',
 * 요청 중에는 닫히지 않고 확정 버튼은 포커스를 유지한 채 눌리지 않는다.
 */
export function AdminConfirmDialog({
  title,
  description,
  onClose,
  onConfirm,
  pending = false,
  isPending,
  confirmLabel = '삭제',
  pendingLabel = '처리 중...',
  danger = true,
  error,
  fallbackFocus,
  confirmFallbackFocus,
}: AdminConfirmDialogProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const descId = `${uid}-desc`;
  const errorId = `${uid}-error`;
  const confirmedRef = useRef(false);
  const busy = () => pending || !!isPending?.();
  const close = () => {
    if (!busy()) onClose();
  };
  const resolve = (list?: readonly string[] | (() => readonly string[])) => (typeof list === 'function' ? list() : list);

  return (
    <PlannerDialog
      onClose={close}
      labelledBy={titleId}
      describedBy={descId}
      size="sm"
      role="alertdialog"
      closeOnBackdrop
      fallbackFocus={() =>
        (confirmedRef.current ? (resolve(confirmFallbackFocus) ?? resolve(fallbackFocus)) : resolve(fallbackFocus)) ?? []
      }
    >
      <PlannerDialogHeader id={titleId} title={title} description={description} descriptionId={descId} />
      {error && (
        <PlannerDialogBody className="flex-none pb-0">
          <Notice id={errorId} role="alert" tone="negative" icon={ALERT_ICON}>
            {error}
          </Notice>
        </PlannerDialogBody>
      )}
      <PlannerDialogFooter className="pt-5">
        <Button type="button" variant="outline" size="lg" onClick={close} disabled={pending}>
          취소
        </Button>
        <Button
          type="button"
          variant={danger ? 'outlineDanger' : 'primary'}
          size="lg"
          aria-disabled={pending || undefined}
          aria-busy={pending || undefined}
          aria-describedby={error ? errorId : undefined}
          onClick={() => {
            if (busy()) return;
            confirmedRef.current = true;
            onConfirm();
          }}
          className="aria-disabled:cursor-wait aria-disabled:opacity-60"
        >
          {pending ? pendingLabel : confirmLabel}
        </Button>
      </PlannerDialogFooter>
    </PlannerDialog>
  );
}

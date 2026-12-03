'use client';

import { useCallback, useEffect, useRef, useState, type HTMLAttributes, type ReactNode, type Ref } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2, X } from 'lucide-react';
import { Button, Card, Input, PageHeader } from '@/components/ui';
import { cn } from '@/lib/utils';

// v2 관리자 화면 공통 조각 (전용 아트보드가 없어 Profile 패널 · Feedback 목록 행 · Statistics 필터 · Main 과목 행을 따른다):
// 머리(돌아가기 + 페이지 제목 24/32) → 흰 패널(1px Line, 둥글기 16) 안에 제목 · 필터 줄 · 행 목록(위 1px Line).
// 패널 사이 20(모바일 12), 패널 안 여백 24(모바일 16).

/** 페이지 틀: 세로 간격 20(모바일 12) */
export const ADMIN_PAGE = 'flex min-w-0 flex-col gap-3 md:gap-5';

/** 페이지 머리: '관리자 대시보드로 돌아가기' + 제목(모바일은 상단바가 제목을 보여 준다) + 설명 · 오른쪽 행동 */
export function AdminHeader({ title, description, actions }: { title: string; description: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 md:gap-2">
      <Link
        href="/admin"
        data-admin-back
        className="inline-flex min-h-11 items-center gap-1 self-start text-[14px] font-semibold text-ink-2 hover:text-ink md:min-h-8"
      >
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.5} />
        관리자 대시보드로 돌아가기
      </Link>
      <PageHeader title={title} description={description} actions={actions} className="pb-0" />
    </div>
  );
}

/**
 * '갱신 중' 안내: 늘 그려 두는 polite 상태 영역(role="status"). 앞 결과(행이든 빈 문구든)를 둔 채 새로 불러오는 동안
 * '갱신 중'을 넣어 보조기술도 읽게 하고, 끝나면 비운다. 결과 수는 쪽 넘김 줄의 라이브 영역이 따로 알리므로 여기서는 말하지 않는다.
 * visual=false 면 화면에는 보이지 않고 보조기술에만 알린다(대시보드 — 머리에 연도 선택이 있어 좁은 폭에서 줄이 넘친다).
 */
export function AdminUpdating({ busy, visual = true }: { busy?: boolean; visual?: boolean }) {
  return (
    <span role="status" className={busy && visual ? 'ml-auto inline-flex' : 'sr-only'}>
      {busy && (
        <span data-admin-updating className="inline-flex h-6 items-center gap-1 text-[13px] leading-[18px] font-medium text-ink-2">
          <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" strokeWidth={2.25} />
          갱신 중
        </span>
      )}
    </span>
  );
}

/**
 * 흰 패널 + 제목(16/24 → md 17/24) · 개수 · 오른쪽 조작.
 * busy: 앞 결과를 보여 둔 채 새로 불러오는 중 — 머리 오른쪽에 작은 '갱신 중'(목록은 흐리게 하지 않는다).
 * busy 를 넘기는 패널은 그 안내 영역(AdminUpdating)을 늘 그려 둔다. 결과 영역의 aria-busy 는 AdminResults 가 맡는다.
 */
export function AdminPanel({
  titleId,
  title,
  meta,
  actions,
  busy,
  busyVisual = true,
  children,
  className,
}: {
  titleId: string;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  busy?: boolean;
  busyVisual?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card as="section" padding="none" aria-labelledby={titleId} className={cn('flex min-w-0 flex-col', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 md:px-6 md:pt-5">
        <h2 id={titleId} tabIndex={-1} className="m-0 text-[16px] leading-6 font-bold tracking-[-0.02em] text-ink outline-none md:text-[17px]">
          {title}
          {meta != null && <span className="ml-1.5 text-[14px] font-medium tracking-[-0.01em] text-ink-2">{meta}</span>}
        </h2>
        {busy !== undefined && <AdminUpdating busy={busy} visual={busyVisual} />}
        {actions}
      </div>
      {children}
    </Card>
  );
}

/**
 * 결과 영역: 뼈대 · 빈 상태 문구 · 행 목록을 함께 감싸 늘 그려 둔다(오류 알림은 이 위, 밖에 둔다).
 * 앞 결과를 둔 채 다시 불러오는 동안 aria-busy — 앞 결과가 행이든 빈 문구든 같다.
 */
export function AdminResults({ busy, children, className }: { busy?: boolean; children?: ReactNode; className?: string }) {
  return (
    <div data-admin-results aria-busy={busy || undefined} className={cn('flex min-w-0 flex-col', className)}>
      {children}
    </div>
  );
}

/** 패널 안 필터 줄: 검색은 남는 폭을, 선택 상자는 모바일에서 둘씩 나란히(데스크톱은 내용 폭) */
export function AdminToolbar({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex min-w-0 flex-wrap gap-2 px-4 pt-3 pb-3 md:px-6 md:pt-4 md:pb-4">
      {children}
    </div>
  );
}

/** 필터 줄의 선택 상자 칸 폭 */
export const ADMIN_FILTER = 'flex-[1_1_140px] md:flex-none md:w-[160px]';
export const ADMIN_FILTER_WIDE = 'flex-[1_1_180px] md:flex-none md:w-[220px]';

/** 검색 칸 + 지우기(44 · 데스크톱 40). 지우면 포커스를 검색 칸으로 돌려준다 */
export function AdminSearch({
  value,
  onChange,
  label,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className={cn('relative min-w-0 flex-[1_1_240px]', className)}>
      <Input
        ref={inputRef}
        variant="search"
        type="text"
        data-admin-search
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="pr-11 md:h-10 md:pr-10"
      />
      {value && (
        <button
          type="button"
          aria-label="검색 지우기"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          className="absolute top-0 right-0 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] text-ink-2 hover:text-ink md:h-10 md:w-10"
        >
          <X aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        </button>
      )}
    </div>
  );
}

/** 행 목록 (패널 좌우 여백 안, 행마다 위 1px Line) */
export function AdminList({ children, className, ...props }: HTMLAttributes<HTMLUListElement>) {
  return (
    <ul className={cn('m-0 flex min-w-0 list-none flex-col p-0 px-4 pb-1 md:px-6 md:pb-2', className)} {...props}>
      {children}
    </ul>
  );
}

/** 목록 행: 위 1px Line, 위아래 12(데스크톱 14) */
export function AdminRow({ className, ...props }: HTMLAttributes<HTMLLIElement>) {
  return <li data-admin-row className={cn('flex min-w-0 flex-col gap-2 border-t border-line py-3 md:py-3.5', className)} {...props} />;
}

/** 행 끝 조작 줄 — 아이콘 버튼은 데스크톱 40, 모바일 44 */
export const ADMIN_ICON_BUTTON = 'shrink-0 text-ink-2 hover:text-ink max-md:h-11 max-md:w-11';
export const ADMIN_ICON_DANGER = 'shrink-0 max-md:h-11 max-md:w-11';
/** 행 안 글자 버튼 (36 · 모바일 44) */
export const ADMIN_TEXT_BUTTON = 'shrink-0 max-md:h-11';

/** 패널 안 목록 상태: 불러오는 중 (뼈대 행) */
export function AdminListLoading({ rows = 4, label = '목록을 불러오는 중' }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" className="relative px-4 pb-1 md:px-6 md:pb-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} aria-hidden="true" className="flex items-center gap-3 border-t border-line py-3.5">
          <div className="h-9 w-9 shrink-0 animate-pulse rounded-[9px] bg-fill" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-4 w-2/5 animate-pulse rounded-[4px] bg-fill" />
            <div className="h-3 w-3/5 animate-pulse rounded-[4px] bg-fill" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** 앞서 불러온 목록을 그대로 둔 채 새로 불러오기만 실패했을 때 덧붙이는 안내 */
export const ADMIN_CACHED_NOTE = '아래는 마지막으로 불러온 내용입니다.';

/**
 * 패널 안 목록 상태: 불러오지 못함 + 다시 시도.
 * 버튼은 다시 요청하는 동안에도 그대로 있다(중복 실행만 aria-disabled 로 막는다) — 다시 실패하면 포커스가 버튼에 남는다.
 * detail: 둘째 줄 안내(앞 목록을 그대로 보여 줄 때 ADMIN_CACHED_NOTE)
 */
export function AdminListError({
  message,
  detail,
  onRetry,
  retrying,
  retryLabel = '다시 시도',
  retryRef,
  className,
}: {
  message: string;
  detail?: ReactNode;
  onRetry?: () => void;
  retrying?: boolean;
  retryLabel?: string;
  retryRef?: Ref<HTMLButtonElement>;
  className?: string;
}) {
  return (
    <div role="alert" className={cn('mx-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-3 md:mx-6', className)}>
      {detail ? (
        <div className="min-w-0">
          <p className="m-0 text-[14px] leading-5 text-negative-strong">{message}</p>
          <p className="m-0 text-[13px] leading-[18px] text-ink-2">{detail}</p>
        </div>
      ) : (
        <p className="m-0 text-[14px] leading-5 text-negative-strong">{message}</p>
      )}
      {onRetry && (
        <Button
          ref={retryRef}
          type="button"
          variant="textPrimary"
          size="sm"
          aria-disabled={retrying || undefined}
          aria-busy={retrying || undefined}
          onClick={() => {
            if (!retrying) onRetry();
          }}
          className="aria-disabled:cursor-wait max-md:h-11"
        >
          {retrying ? '다시 불러오는 중...' : retryLabel}
        </Button>
      )}
    </div>
  );
}

/** 패널 안 목록 상태: 비어 있음 (큰 그림 없이 한 줄 + 선택적 행동). 다시 시도가 성공해 비었으면 포커스가 이 문구로 온다 */
export function AdminListEmpty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-4 mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-[18px] md:mx-6 md:mb-2">
      <p data-admin-empty tabIndex={-1} className="m-0 text-[14px] leading-5 text-ink-2 outline-none">{children}</p>
      {action}
    </div>
  );
}

// ── 다시 시도 · 목록 상태 ─────────────────────────────────────────────────────

type RetryResult = { isError?: boolean } | void;

/**
 * '다시 시도' 버튼 하나의 동작: 요청 동안 retrying(버튼은 남는다), 다시 실패하면 포커스는 버튼에 그대로,
 * 성공하면(버튼에 포커스가 있었을 때만) target() 으로 옮긴다 — 버튼이 사라져 포커스가 body 로 빠지지 않게.
 *
 * key: 지금 보고 있는 조회 대상(쿼리 키 · 사용자 ID 등). 다시 시도 중 상태 · 중복 실행 막기 · 끝난 뒤 포커스는
 * 누른 그 대상에만 붙는다. 그사이 대상이 바뀌면 앞 대상의 대기 상태는 화면에서 바로 빠지고, 앞 요청이 나중에 끝나도
 * 지금 화면의 상태 · 포커스를 바꾸지 않는다(같은 대상으로 돌아오면 아직 진행 중인 그 요청의 대기 상태가 다시 보인다).
 */
export function useAdminRetry(run: () => Promise<RetryResult>, target: () => HTMLElement | null | undefined, key = '') {
  const button = useRef<HTMLButtonElement | null>(null);
  const [retryingKeys, setRetryingKeys] = useState<ReadonlySet<string>>(() => new Set());
  const running = useRef(new Set<string>());
  const shownKey = useRef(key);
  const focusAfter = useRef<string | null>(null);
  const lostFocus = useRef(false);

  // 버튼이 빠지는 순간(아직 문서 안에 있을 때) 포커스를 갖고 있었는지 기록한다 — 대상이 바뀌어 오류가 사라진 경우 등
  const retryRef = useCallback((node: HTMLButtonElement | null) => {
    if (node) {
      button.current = node;
      return;
    }
    if (button.current && document.activeElement === button.current) lostFocus.current = true;
    button.current = null;
  }, []);

  useEffect(() => {
    shownKey.current = key;
  }, [key]);

  const retry = useCallback(async () => {
    const retriedKey = shownKey.current;
    if (running.current.has(retriedKey)) return;
    running.current.add(retriedKey);
    setRetryingKeys((prev) => new Set(prev).add(retriedKey));
    let ok = false;
    try {
      const result = await run();
      ok = !(result && result.isError);
    } catch {
      ok = false;
    }
    running.current.delete(retriedKey);
    // 버튼은 retrying 동안 그려져 있으므로 여기서 포커스 위치를 읽을 수 있다. 대상이 바뀌었으면 이 결과는 지금 화면의 것이 아니다
    if (ok && retriedKey === shownKey.current && button.current && document.activeElement === button.current) {
      focusAfter.current = retriedKey;
    }
    setRetryingKeys((prev) => {
      const next = new Set(prev);
      next.delete(retriedKey);
      return next;
    });
  }, [run]);

  const retrying = retryingKeys.has(key);

  useEffect(() => {
    if (focusAfter.current !== null && !retrying) {
      const focusKey = focusAfter.current;
      focusAfter.current = null;
      if (focusKey === key) {
        lostFocus.current = false;
        target()?.focus();
        return;
      }
    }
    // 포커스를 가진 버튼이 사라졌는데(대상이 바뀌어 오류가 빠짐) 포커스가 어디에도 없으면 같은 패널의 대상으로
    if (lostFocus.current) {
      lostFocus.current = false;
      const active = document.activeElement;
      if (!active || active === document.body) target()?.focus();
    }
  });

  return { retry, retrying, retryRef };
}

/** 패널 제목 기준 포커스 대상: 같은 패널의 빈 상태 문구가 있으면 그것, 없으면 패널 제목 */
export function adminListFocusTarget(titleId: string) {
  const title = document.getElementById(titleId);
  return title?.closest('section')?.querySelector<HTMLElement>('[data-admin-empty]') ?? title;
}

/**
 * TanStack Query 목록 하나의 화면 상태.
 * - loading: 처음 불러오는 중(보여 줄 데이터 없음) → 뼈대
 * - failed: 불러오지 못함(다시 시도 중 포함) → 오류 + 다시 시도. 버튼은 다시 시도 중에도 같은 자리에 남는다
 * - showData: 보여 줄 데이터가 있음. cached(= showData && failed) 이면 앞 목록을 그대로 두고 오류를 함께 보인다
 * - updating: 앞 결과(행이든 빈 문구든)를 보여 둔 채 새로 불러오는 중 → 결과 영역 aria-busy + '갱신 중' 안내
 * queryKey: 그 쿼리의 키. 다시 시도 중 상태는 이 키에만 붙는다(useAdminRetry 의 key) — 고정 키 목록은 생략한다.
 */
export function useAdminList(
  query: {
    data: unknown;
    error: unknown;
    isLoading: boolean;
    isFetching: boolean;
    isPlaceholderData?: boolean;
    refetch: () => Promise<RetryResult>;
  },
  titleId: string,
  queryKey?: readonly unknown[],
) {
  const { retry, retrying, retryRef } = useAdminRetry(
    query.refetch,
    () => adminListFocusTarget(titleId),
    queryKey ? JSON.stringify(queryKey) : '',
  );
  // 다른 조건(검색어 등)에서 실패한 뒤 다시 시도하는 동안에는 앞 조건의 목록(placeholder)을 꺼내 보이지 않는다
  const showData = query.data !== undefined && !(query.isPlaceholderData && retrying);
  const failed = query.error != null || retrying;
  return {
    retry,
    retrying,
    retryRef,
    loading: query.isLoading && !retrying,
    failed,
    cached: showData && failed,
    showData,
    updating: showData && query.isFetching && !retrying,
  };
}

/** 권한 확인 중 (화면 전체) */
export function AdminLoading() {
  return (
    <div className="flex min-h-40 items-center justify-center" role="status" aria-live="polite">
      <p className="m-0 text-[14px] leading-5 text-ink-2">불러오는 중...</p>
    </div>
  );
}

// ── 포커스 복귀 표식 ─────────────────────────────────────────────────────────
// 행 조작 버튼에 붙이는 표식. 대화상자가 닫히거나(확정으로 행이 사라짐 · 글자가 바뀜) 행 안 버튼이 사라지면
// 같은 행 → 다음 행들 → 앞 행들 → 화면의 추가 버튼 · 검색 칸 · 돌아가기 순서로 포커스를 돌려준다(body 로 빠지지 않게).

export function adminTarget(action: string, id?: string) {
  return id ? { 'data-admin-action': action, 'data-admin-id': id } : { 'data-admin-action': action };
}

const targetSelector = (action: string, id: string) => `[data-admin-action="${action}"][data-admin-id="${id}"]`;

/** 대체 포커스 선택자 목록. actions 는 한 행 안에서 시도할 조작 순서 */
export function rowFallbacks(actions: string | readonly string[], ids: readonly string[], id: string, extra: readonly string[] = []) {
  const list = typeof actions === 'string' ? [actions] : actions;
  const index = ids.indexOf(id);
  const order = index < 0 ? [id, ...ids] : [id, ...ids.slice(index + 1), ...ids.slice(0, index).reverse()];
  const selectors: string[] = [];
  for (const rowId of order) for (const action of list) selectors.push(targetSelector(action, rowId));
  return [...selectors, ...extra, '[data-admin-action="create"]', '[data-admin-search]', '[data-admin-back]'];
}

'use client';

import { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Avatar, LogoMark, Toast } from '@/components/ui';
import { cn } from '@/lib/utils';
import { GuestPlanImportPrompt } from '@/components/providers/GuestPlanImportPrompt';
import OnboardingGuard from '@/components/providers/OnboardingGuard';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Bell, LogIn, LogOut, User, UserPlus } from 'lucide-react';
import {
  adminNavigation,
  allMenuPaths,
  getActiveHref,
  getMobilePageTitle,
  matchesPath,
  menuNavItem,
  mobileWordmarkPaths,
  primaryNavigation,
  secondaryNavigation,
} from './menu/_lib/navigation';
import { useShellAccount } from './menu/_lib/useShellAccount';
import { clearMenuEntryFocus, requestMenuEntryFocus } from './menu/_lib/menuEntryFocus';

// v2 대시보드 셸 (Main·Calendar·Statistics 등 <nav aria-label="주 메뉴">, Mobile* <header>·<nav aria-label="하단 탭">):
// - 데스크톱: 흰 사이드바 232px, 오른쪽 1px Line. 로고 마크 + 주 메뉴(40px) + 보조 메뉴(36px, 위 구분선) + 맨 아래 프로필 행.
// - 모바일: 흰 상단바 52px(아래 1px Line, 제목 18/26 700) + 하단 탭 84px(4칸, 활성은 아이콘 뒤 알약 + 남색 굵은 글자).
// - <main>: 여백 28 32 64, 최대 폭 2400. 화면이 [data-main-flush]를 가진 요소를 렌더링하면 여백 0(수강 계획 변형).

interface NotificationItem {
  id: string;
  type: string;
  message: string;
  href: string;
  createdAt: string;
}

function getRelativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return '방금 전';
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}일 전`;
  return new Date(dateStr).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric' });
}

function getNotificationTypeLabel(type: string): string {
  if (type === 'patch-note') return '업데이트';
  if (type === 'feedback-new') return '새 문의';
  return '문의 답변';
}

// 사이드바 행: 주 메뉴 40px · 15px, 보조 메뉴 36px · 14px. 활성은 Fill 면 + Ink 700,
// 나머지는 Ink2 500 + hover 때 면만 Fill (글자는 Ink2 그대로 — Calendar.dc.html .h-fill).
const primaryRowClass = 'flex h-10 items-center gap-2.5 rounded-[9px] px-3 text-[15px]';
const secondaryRowClass = 'flex h-9 w-full items-center gap-2.5 rounded-[9px] px-3 text-left text-[14px]';
const rowStateClass = (active: boolean) =>
  active ? 'bg-fill font-bold text-ink' : 'font-medium text-ink-2 hover:bg-fill';

/** 읽지 않은 알림 개수 배지 (Accent 알약, 12/700) */
function UnreadBadge({ count, className }: { count: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[12px] leading-none font-bold text-white',
        className
      )}
    >
      {count}
    </span>
  );
}

interface NotificationMenuProps {
  variant: 'sidebar' | 'header';
  unreadCount: number;
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onOpenChange: (open: boolean) => void;
}

/** 패널 배치(뷰포트 좌표). 사이드바는 트리거 오른쪽, 상단바는 트리거 아래 화면 폭에 띄운다. */
interface PanelPlacement {
  left?: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

const PANEL_WIDTH = 320; // w-80
const PANEL_GAP = 12; // 트리거와 패널 사이
const VIEWPORT_EDGE = 8; // 패널과 화면 가장자리 사이 최소 여백
const PANEL_MAX_HEIGHT = 52 + 320; // 머리 52 + 목록 최대 320 (이전 셸과 같은 크기)

/**
 * 트리거 위치로 패널 자리를 계산한다. 패널은 항상 뷰포트 안에 두고, 가용 높이에 맞춰 최대 높이를 준다.
 * 트리거가 화면에 보이지 않으면(스크롤로 벗어남·md 경계를 넘어 숨겨짐) null — 호출처가 패널을 닫는다.
 */
function placePanel(variant: NotificationMenuProps['variant'], trigger: HTMLElement): PanelPlacement | null {
  const rect = trigger.getBoundingClientRect();
  const vh = window.innerHeight;
  const vw = document.documentElement.clientWidth;
  if ((rect.width === 0 && rect.height === 0) || rect.bottom <= 0 || rect.top >= vh) return null;

  if (variant === 'header') {
    // 모바일 상단바(sticky) 바로 아래, 좌우 12. 아래쪽은 화면 끝에서 12 띄운다.
    const top = Math.max(VIEWPORT_EDGE, rect.bottom + 4);
    return { top, maxHeight: Math.max(0, vh - top - 12) };
  }

  // 사이드바: 트리거 오른쪽 12px. 위쪽 공간이 넉넉하면 아래를 트리거 아래에 맞추고(위로 펼침),
  // 아니면 위를 트리거 위에 맞춘다(아래로 펼침).
  const left = Math.max(VIEWPORT_EDGE, Math.min(rect.right + PANEL_GAP, vw - PANEL_WIDTH - VIEWPORT_EDGE));
  const anchorBottom = Math.min(Math.max(rect.bottom, VIEWPORT_EDGE), vh - VIEWPORT_EDGE);
  const anchorTop = Math.min(Math.max(rect.top, VIEWPORT_EDGE), vh - VIEWPORT_EDGE);
  const spaceAbove = anchorBottom - VIEWPORT_EDGE;
  const spaceBelow = vh - anchorTop - VIEWPORT_EDGE;
  if (spaceAbove >= PANEL_MAX_HEIGHT || spaceAbove >= spaceBelow) {
    return { left, bottom: vh - anchorBottom, maxHeight: Math.min(PANEL_MAX_HEIGHT, spaceAbove) };
  }
  return { left, top: anchorTop, maxHeight: Math.min(PANEL_MAX_HEIGHT, spaceBelow) };
}

/**
 * 알림 트리거 + 드롭다운. 데스크톱 사이드바와 모바일 상단바에 각각 하나씩 렌더링되므로
 * 열림 상태와 바깥 클릭 처리를 인스턴스마다 따로 가진다.
 * 사이드바는 짧은 화면에서 세로 스크롤(overflow-y: auto)되므로 패널을 position: fixed로 띄우고,
 * 열려 있는 동안 스크롤·리사이즈마다 트리거 기준으로 다시 배치한다(트리거가 화면 밖으로 나가면 닫는다).
 * 머리('모두 읽음')는 고정, 목록만 스크롤된다.
 */
function NotificationMenu({ variant, unreadCount, notifications, onMarkAllRead, onOpenChange }: NotificationMenuProps) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<PanelPlacement | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const setMenuOpen = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (!next) setPlacement(null);
      onOpenChange(next);
    },
    [onOpenChange]
  );

  // 열려 있는 동안: 첫 배치(그리기 전) + 스크롤(모든 스크롤 컨테이너, capture)·리사이즈 때 다시 배치
  useLayoutEffect(() => {
    if (!open) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const trigger = triggerRef.current;
      const next = trigger ? placePanel(variant, trigger) : null;
      if (!next) {
        setMenuOpen(false);
        return;
      }
      setPlacement(next);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [open, variant, setMenuOpen]);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, setMenuOpen]);

  const countLabel = unreadCount > 99 ? '99+' : String(unreadCount);
  const ariaLabel = unreadCount > 0 ? `알림, 읽지 않음 ${countLabel}개` : '알림';

  return (
    <div ref={ref} className="relative">
      {variant === 'sidebar' ? (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setMenuOpen(!open)}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="true"
          className={cn(secondaryRowClass, rowStateClass(open))}
        >
          <Bell aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
          <span className="flex-1">알림</span>
          {unreadCount > 0 && <UnreadBadge count={countLabel} />}
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setMenuOpen(!open)}
          aria-label={ariaLabel}
          aria-expanded={open}
          aria-haspopup="true"
          className={cn(
            'relative inline-flex h-11 w-11 items-center justify-center rounded-[10px] text-ink hover:bg-fill',
            open && 'bg-fill'
          )}
        >
          <Bell aria-hidden="true" className="h-[22px] w-[22px]" strokeWidth={2} />
          {unreadCount > 0 && <UnreadBadge count={countLabel} className="absolute top-1 right-0.5" />}
        </button>
      )}

      {open && placement && (
        <div
          role="menu"
          aria-label="알림"
          className={cn(
            'fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-float',
            variant === 'sidebar' ? 'w-80' : 'right-3 left-3'
          )}
          style={placement}
        >
          <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-line pr-2 pl-4">
            <span className="text-[15px] font-bold tracking-[-0.02em] text-ink">알림</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => onMarkAllRead()}
                className="h-9 rounded-[8px] px-2.5 text-[13px] font-semibold text-accent hover:bg-fill max-md:h-11"
              >
                모두 읽음
              </button>
            )}
          </div>
          <div className="max-h-80 min-h-0 overflow-y-auto overscroll-contain">
            {notifications.length === 0 ? (
              <p className="m-0 px-4 py-8 text-center text-[13px] leading-[18px] text-ink-2">알림이 없습니다.</p>
            ) : (
              notifications.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-14 flex-col justify-center gap-0.5 border-b border-line px-4 py-2.5 last:border-b-0 hover:bg-fill focus-visible:-outline-offset-2"
                  role="menuitem"
                >
                  <span className="text-[14px] leading-5 font-medium text-ink">{item.message}</span>
                  <span className="text-[12px] leading-4 text-ink-2">
                    {getNotificationTypeLabel(item.type)} · {getRelativeTime(item.createdAt)}
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const account = useShellAccount();
  const { user, logout, loginWithGoogle, status, showAdmin, showNotifications, departmentName } = account;
  const [notificationMenuOpen, setNotificationMenuOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data: unreadData } = useQuery<{ success: boolean; data: { count: number } }>({
    queryKey: ['notifications-unread-count', user?.id],
    queryFn: async () => {
      const res = await fetch('/api/notifications/unread-count');
      if (!res.ok) return { success: false, data: { count: 0 } };
      return res.json();
    },
    enabled: showNotifications,
    refetchInterval: 30000,
    staleTime: 10000,
  });

  const unreadCount = unreadData?.data?.count ?? 0;

  const { data: notificationsData } = useQuery<{ success: boolean; data: NotificationItem[] }>({
    queryKey: ['notifications', user?.id],
    queryFn: async () => {
      const res = await fetch('/api/notifications');
      if (!res.ok) return { success: false, data: [] };
      return res.json();
    },
    enabled: showNotifications && notificationMenuOpen,
    staleTime: 10000,
  });

  const notifications = notificationsData?.data ?? [];

  const { mutate: markAllRead } = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/notifications/mark-read', { method: 'POST' });
      if (!res.ok) throw new Error('Failed');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
  });

  const secondaryItems = showAdmin ? [...secondaryNavigation, ...adminNavigation] : secondaryNavigation;
  const activeSecondaryHref = getActiveHref(pathname, secondaryItems.map((item) => item.href));
  const isProfileActive = matchesPath(pathname, '/profile');
  const isMenuPage = matchesPath(pathname, menuNavItem.href);

  // 주소가 '전체' 밖의 화면으로 바뀔 때마다 소비되지 않은 진입 포커스 신호를 지운다
  // (탭을 누른 뒤 '전체'가 그려지기 전에 다른 링크로 다른 화면에 간 경우 등 — 신호는 그 탭 탐색에만 쓴다, T1-fix4).
  // 이력 이동(popstate)으로 취소된 경우는 menuEntryFocus 의 리스너가 지운다.
  useEffect(() => {
    if (!isMenuPage) clearMenuEntryFocus();
  }, [pathname, isMenuPage]);

  /**
   * 다른 화면에서 하단 탭 '전체'를 같은 탭으로 연 경우에만(새 탭·새 창 열기 제외) '전체' 화면이 첫 패널로 포커스를 옮기게 알린다.
   * 이미 '전체'에 있으면 신호를 보내지 않는다 — 활성 탭 재선택은 포커스를 누른 탭에, 스크롤을 그대로 둔다.
   */
  const handleMenuTabClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (isMenuPage) return;
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    requestMenuEntryFocus();
  };
  const isAllMenuActive = allMenuPaths.some((href) => matchesPath(pathname, href));
  const showWordmark = mobileWordmarkPaths.some((href) => matchesPath(pathname, href)) || pathname.startsWith('/patch-notes/');

  const notificationMenuProps = {
    unreadCount,
    notifications,
    onMarkAllRead: () => markAllRead(),
    onOpenChange: setNotificationMenuOpen,
  };

  return (
    <div className="min-h-screen bg-surface md:flex">
      {/* Desktop sidebar — sticky는 쌓임 맥락을 만들므로 z-40으로 본문(최대 z-10)보다 위에 둔다.
          그래야 사이드바 안에서 띄우는 알림 패널이 본문의 positioned 요소(달력 칸 등)에 가려지지 않는다.
          화면의 대화상자(fixed z-50 이상)는 여전히 위에 온다. */}
      <nav
        aria-label="주 메뉴"
        className="hidden md:sticky md:top-0 md:z-40 md:flex md:h-screen md:w-[232px] md:shrink-0 md:flex-col md:gap-[26px] md:overflow-y-auto md:border-r md:border-line md:bg-surface md:px-3.5 md:py-[22px]"
      >
        <Link
          href="/planner"
          className="inline-flex h-9 items-center gap-2.5 self-start rounded-[9px] px-2.5 text-[16px] font-bold tracking-[-0.02em] text-ink"
        >
          <LogoMark />
          YU 수강 플래너
        </Link>

        <div className="flex flex-col gap-1">
          {primaryNavigation.map((item) => {
            const Icon = item.icon;
            const active = matchesPath(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(primaryRowClass, rowStateClass(active))}
              >
                <Icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" strokeWidth={2} />
                {item.name}
              </Link>
            );
          })}
        </div>

        <div className="flex flex-col gap-0.5 border-t border-line pt-[18px]">
          {secondaryItems.map((item) => {
            const Icon = item.icon;
            const active = item.href === activeSecondaryHref;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(secondaryRowClass, rowStateClass(active))}
              >
                <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
                {item.name}
              </Link>
            );
          })}
        </div>

        <div className="mt-auto flex flex-col gap-0.5">
          {showNotifications && <NotificationMenu variant="sidebar" {...notificationMenuProps} />}

          {status === 'member' && (
            <>
              <Link
                href="/profile"
                aria-current={isProfileActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-[52px] items-center gap-2.5 rounded-[10px] px-2.5 text-ink',
                  isProfileActive ? 'bg-fill' : 'hover:bg-fill'
                )}
              >
                <Avatar name={user?.name} />
                <span className="flex min-w-0 flex-col gap-px">
                  <span className="truncate text-[14px] font-semibold">{user?.name ?? '프로필'}</span>
                  {departmentName && (
                    <span className="truncate text-[12px] leading-4 text-ink-2">{departmentName}</span>
                  )}
                </span>
              </Link>
              <button type="button" onClick={logout} className={cn(secondaryRowClass, rowStateClass(false))}>
                <LogOut aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
                로그아웃
              </button>
            </>
          )}

          {status === 'guest' && (
            <>
              <Link
                href="/profile"
                aria-current={isProfileActive ? 'page' : undefined}
                className={cn(
                  'flex min-h-[52px] items-center gap-2.5 rounded-[10px] px-2.5 text-ink',
                  isProfileActive ? 'bg-fill' : 'hover:bg-fill'
                )}
              >
                <Avatar fallback={<User className="h-4 w-4" strokeWidth={2} />} />
                <span className="flex min-w-0 flex-col gap-px">
                  <span className="truncate text-[14px] font-semibold">비회원</span>
                  <span className="text-[12px] leading-4 text-ink-2">데이터가 이 브라우저에만 저장돼요</span>
                </span>
              </Link>
              <button
                type="button"
                onClick={loginWithGoogle}
                className={cn(secondaryRowClass, 'font-semibold text-accent hover:bg-fill')}
              >
                <LogIn aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
                구글로 로그인
              </button>
              <Link href="/register" className={cn(secondaryRowClass, rowStateClass(false))}>
                <UserPlus aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
                회원가입
              </Link>
            </>
          )}

          {status === 'anonymous' && (
            <>
              {/* 프로필 진입점: 미들웨어가 /login?callbackUrl=/profile 로 보내 로그인 뒤 프로필로 돌아온다 */}
              <Link
                href="/profile"
                className="flex min-h-[52px] items-center gap-2.5 rounded-[10px] px-2.5 text-ink hover:bg-fill"
              >
                <Avatar fallback={<User className="h-4 w-4" strokeWidth={2} />} />
                <span className="flex min-w-0 flex-col gap-px">
                  <span className="truncate text-[14px] font-semibold">프로필</span>
                  <span className="text-[12px] leading-4 text-ink-2">로그인하면 볼 수 있어요</span>
                </span>
              </Link>
              <Link href="/login" className={cn(secondaryRowClass, 'font-semibold text-accent hover:bg-fill')}>
                <LogIn aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
                로그인
              </Link>
              <Link href="/register" className={cn(secondaryRowClass, rowStateClass(false))}>
                <UserPlus aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2} />
                회원가입
              </Link>
            </>
          )}
        </div>
      </nav>

      <div className="min-w-0 flex-1">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-2 border-b border-line bg-surface pr-2 pl-5 md:hidden">
          {showWordmark ? (
            <span className="inline-flex min-w-0 items-center gap-2 truncate text-[16px] font-bold tracking-[-0.02em] text-ink">
              <LogoMark size={20} />
              YU 수강 플래너
            </span>
          ) : (
            <h1 className="m-0 min-w-0 truncate text-[18px] leading-[26px] font-bold tracking-[-0.02em] text-ink">
              {getMobilePageTitle(pathname)}
            </h1>
          )}
          {showNotifications ? (
            <NotificationMenu variant="header" {...notificationMenuProps} />
          ) : status === 'guest' ? (
            <button
              type="button"
              onClick={loginWithGoogle}
              className="h-11 rounded-[10px] px-3 text-[14px] font-semibold text-accent hover:bg-fill"
            >
              로그인
            </button>
          ) : status === 'anonymous' && !isMenuPage ? (
            <Link
              href="/login"
              className="inline-flex h-11 items-center rounded-[10px] px-3 text-[14px] font-semibold text-accent hover:bg-fill"
            >
              로그인
            </Link>
          ) : null}
        </header>

        {/* Guest notice (mobile — desktop shows it in the sidebar, '전체' 화면은 내 정보 패널에서 보여준다) */}
        {status === 'guest' && !isMenuPage && (
          <p className="m-0 flex min-h-11 flex-wrap items-center gap-x-3 border-b border-line bg-fill px-5 text-[13px] leading-[18px] text-ink-2 md:hidden">
            <span>비회원으로 이용 중이에요</span>
            {/* 터치 대상 44px: 띠 높이만큼 링크를 세운다 */}
            <Link href="/register" className="inline-flex min-h-11 items-center font-semibold text-accent hover:text-accent-hover">
              회원가입
            </Link>
          </p>
        )}

        {/* 디자인 <main>: 세로 flex, 간격 20(데스크톱) / 12(모바일). 여백 28·32·64 / 모바일 12·12·24.
            모바일 아래 24는 아트보드(고정 높이라 0)와 다른 의도된 값 — 마지막 내용과 하단 탭 사이 여백.
            [data-main-flush](수강 계획)에서는 여백·간격 0, 최대 폭 없음.
            모바일 가터 12(v2). 가터까지 닿는 가로 스크롤 띠(통계 필터 -mx-3 · 좁은 달력 -mx-2 등)가 화면 밖으로
            나가지 않도록 모바일에서는 가로 넘침을 잘라 둔다. clip은 스크롤 컨테이너를 만들지 않아 sticky가 유지된다. */}
        <main className="flex w-full max-w-[2400px] flex-col gap-3 px-3 pt-3 pb-6 max-md:overflow-x-clip md:gap-5 md:px-8 md:pt-7 md:pb-16 has-[[data-main-flush]]:max-w-none has-[[data-main-flush]]:gap-0 has-[[data-main-flush]]:p-0">
          <ErrorBoundary>
            <OnboardingGuard>{children}<GuestPlanImportPrompt /></OnboardingGuard>
          </ErrorBoundary>
        </main>
      </div>

      {/* Mobile tab bar */}
      <nav
        aria-label="하단 탭"
        data-mobile-tabbar
        className="fixed inset-x-0 bottom-0 z-40 grid h-[84px] grid-cols-4 gap-1 border-t border-line bg-surface px-2 pt-1.5 pb-6 md:hidden"
      >
        {[...primaryNavigation, menuNavItem].map((tab) => {
          const Icon = tab.icon;
          const isMenuTab = tab.href === menuNavItem.href;
          const current = isMenuTab ? isMenuPage : matchesPath(pathname, tab.href);
          // '전체' 칸은 그 안 항목들의 화면(프로필·도움말 등)에서도 활성으로 보인다.
          const active = isMenuTab ? isAllMenuActive : current;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={current ? 'page' : undefined}
              onClick={isMenuTab ? handleMenuTabClick : undefined}
              className={cn(
                'flex min-h-[52px] flex-col items-center justify-center gap-[3px] text-[12px]',
                active ? 'font-bold text-navy' : 'font-medium text-ink-2'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex h-7 w-[54px] items-center justify-center rounded-full',
                  active && 'bg-accent-pill'
                )}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={2} />
              </span>
              {tab.name}
            </Link>
          );
        })}
      </nav>

      {/* Toast Notifications */}
      <Toast />
    </div>
  );
}

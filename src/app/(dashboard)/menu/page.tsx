'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, LogOut, User } from 'lucide-react';
import { Avatar, Badge, buttonVariants, Card, PageHeader } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { IPatchNoteResponse } from '@/types';
import { adminNavigation, profileNavItem, secondaryNavigation, type NavItem } from './_lib/navigation';
import { useShellAccount } from './_lib/useShellAccount';
import { consumeMenuEntryFocus } from './_lib/menuEntryFocus';

// v2 모바일 '전체' 화면 (MobileMenu): 하단 탭이 그대로 보이는 한 화면.
// 내 정보 패널 → 메뉴 패널(56px 행, 오른쪽 chevron) → 계정 정보 패널. 패널 사이 12.
// 데스크톱 폭에서 들어와도 같은 패널을 가운데 좁은 열로 보여준다(사이드바가 같은 진입점을 가진다).
//
// 패널은 overflow를 자르지 않는다(포커스 링이 잘리지 않게). 대신 행이 패널 모서리에 맞춰 직접 둥글고
// (첫·마지막 행 15 = 패널 16 − 테두리 1), 포커스 링은 행 안쪽(-2px)에 그린다.
const rowClass =
  'flex min-h-14 w-full items-center gap-3.5 pr-3 pl-4 text-left text-ink hover:bg-fill focus-visible:-outline-offset-2';
const panelRowRadius = 'first:rounded-t-[15px] last:rounded-b-[15px]';

function MenuRow({ item, trailing }: { item: NavItem; trailing?: React.ReactNode }) {
  const Icon = item.icon;
  return (
    <Link href={item.href} className={cn(rowClass, panelRowRadius)}>
      <Icon aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-2" strokeWidth={2} />
      {/* 이름은 줄지 않고 남는 폭을 채운다. 긴 배지는 남은 폭 안에서 말줄임된다. */}
      <span className="shrink-0 grow text-[16px] font-semibold">{item.name}</span>
      {trailing}
      <ChevronRight aria-hidden="true" className="h-[18px] w-[18px] shrink-0 text-control" strokeWidth={2} />
    </Link>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[52px] items-center justify-between gap-4 border-t border-line first:border-t-0">
      <dt className="text-[14px] text-ink-2">{label}</dt>
      <dd className="m-0 text-right text-[15px] font-semibold text-ink">{children}</dd>
    </div>
  );
}

/**
 * 최신 공개 업데이트 소식의 버전. 업데이트 소식 화면과 같은 쿼리를 공유한다(회원만 조회 가능).
 * 응답 순서는 역할마다 다르므로(관리자: 생성일순, 회원: 발행일순) 공개 상태·버전이 있는 항목 중
 * 발행일(없으면 생성일)이 가장 늦은 것을 고른다.
 */
function useLatestPatchVersion(enabled: boolean) {
  const { data } = useQuery<{ success: boolean; data: IPatchNoteResponse[] }>({
    queryKey: ['patch-notes'],
    queryFn: async () => {
      const res = await fetch('/api/patch-notes');
      if (!res.ok) throw Object.assign(new Error('업데이트 소식을 불러올 수 없습니다.'), { status: res.status });
      return res.json();
    },
    enabled,
    retry: (failureCount, error) => !('status' in error && error.status === 401) && failureCount < 3,
  });
  if (!enabled) return undefined;
  const time = (note: IPatchNoteResponse) => {
    const value = Date.parse(note.publishedAt ?? note.createdAt);
    return Number.isNaN(value) ? -Infinity : value;
  };
  let latest: IPatchNoteResponse | undefined;
  for (const note of data?.data ?? []) {
    if (note.status !== 'published' || !note.version) continue;
    if (!latest || time(note) > time(latest)) latest = note;
  }
  return latest?.version;
}

export default function MenuPage() {
  const account = useShellAccount();
  const { status, name, email, departmentName, showAdmin, logout, loginWithGoogle } = account;
  const latestVersion = useLatestPatchVersion(status === 'member');

  // 하단 탭 '전체'로 들어오면 포커스가 탭에 남아 다음 Tab이 메뉴를 건너뛴다.
  // 그래서 탭 링크로 새로 들어온 경우에만(menuEntryFocus 신호) 본문 시작점('내 정보' 패널)으로 포커스를 옮겨
  // 다음 Tab이 패널 안 첫 조작 요소·메뉴 첫 항목으로 가게 한다. 뒤로가기·새로고침·직접 입력·다른 링크로 온 경우와
  // 이미 이 화면에서 탭을 다시 누른 경우(셸이 신호를 보내지 않는다)에는 포커스·스크롤을 그대로 둔다.
  // preventScroll: 화면이 튀지 않게.
  const startRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (consumeMenuEntryFocus()) startRef.current?.focus({ preventScroll: true });
  }, []);

  const menuItems: NavItem[] = [profileNavItem, ...secondaryNavigation, ...(showAdmin ? adminNavigation : [])];

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-3 md:gap-5">
      <PageHeader title="전체" className="pb-0" />

      {/* 내 정보 */}
      <Card
        ref={startRef}
        as="section"
        aria-label="내 정보"
        tabIndex={-1}
        padding="compact"
        className="flex flex-col gap-4 focus:outline-none"
      >
        {status === 'loading' ? (
          <div className="flex items-center gap-3.5" aria-busy="true">
            <span aria-hidden="true" className="h-12 w-12 shrink-0 animate-pulse rounded-full bg-fill" />
            <span aria-hidden="true" className="h-5 w-40 animate-pulse rounded-[6px] bg-fill" />
            <span className="sr-only">불러오는 중…</span>
          </div>
        ) : (
          <div className="flex items-center gap-3.5">
            {status === 'member' ? (
              <Avatar name={name} size="lg" />
            ) : (
              <Avatar size="lg" fallback={<User className="h-[22px] w-[22px]" strokeWidth={2} />} />
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate text-[17px] leading-6 font-bold text-ink">
                {status === 'member' ? name ?? '프로필' : status === 'guest' ? '비회원' : '로그인하지 않았어요'}
              </span>
              <span className="text-[13px] leading-[18px] break-all text-ink-2">
                {status === 'member'
                  ? [departmentName, email].filter(Boolean).join(' · ')
                  : status === 'guest'
                    ? [departmentName, '데이터가 이 브라우저에만 저장돼요'].filter(Boolean).join(' · ')
                    : '로그인하면 수강 계획을 저장하고 어느 기기에서나 볼 수 있어요'}
              </span>
            </div>
          </div>
        )}

        {status === 'guest' && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={loginWithGoogle}
              className={cn(buttonVariants({ variant: 'primary' }), 'h-11 flex-1')}
            >
              구글로 로그인
            </button>
            <Link href="/register" className={cn(buttonVariants({ variant: 'outline' }), 'h-11 flex-1')}>
              회원가입
            </Link>
          </div>
        )}

        {status === 'anonymous' && (
          <div className="flex flex-wrap gap-2">
            <Link href="/login" className={cn(buttonVariants({ variant: 'primary' }), 'h-11 flex-1')}>
              로그인
            </Link>
            <Link href="/register" className={cn(buttonVariants({ variant: 'outline' }), 'h-11 flex-1')}>
              회원가입
            </Link>
          </div>
        )}
      </Card>

      {/* 메뉴 */}
      <nav
        aria-label="전체 메뉴"
        className="flex flex-col rounded-2xl border border-line bg-surface [&>*+*]:border-t [&>*+*]:border-line"
      >
        {menuItems.map((item) => (
          <MenuRow
            key={item.href}
            item={item}
            trailing={
              item.href === '/patch-notes' && latestVersion ? (
                <Badge variant="outline" tone="muted" className="max-w-40">
                  {latestVersion}
                </Badge>
              ) : undefined
            }
          />
        ))}
      </nav>

      {/* 계정 정보 */}
      {(status === 'member' || status === 'guest') && (
        <Card as="section" aria-label="계정 정보" padding="none" className="px-4">
          <dl className="m-0">
            {status === 'member' ? (
              <>
                {/* 세션에 로그인 제공자 정보가 없어 계정 유형(Google/이메일)은 확인할 수 없으므로 표시하지 않는다 */}
                <InfoRow label="데이터 저장">서버에 저장 · 동기화</InfoRow>
              </>
            ) : (
              <>
                <InfoRow label="계정 유형">비회원</InfoRow>
                <InfoRow label="데이터 저장">이 브라우저에만 저장</InfoRow>
              </>
            )}
          </dl>
        </Card>
      )}

      {status === 'member' && (
        <div className="rounded-2xl border border-line bg-surface">
          <button type="button" onClick={logout} className={cn(rowClass, 'rounded-[15px]')}>
            <LogOut aria-hidden="true" className="h-5 w-5 shrink-0 text-ink-2" strokeWidth={2} />
            <span className="min-w-0 flex-1 text-[16px] font-semibold">로그아웃</span>
          </button>
        </div>
      )}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { DEFAULT_CURRICULUM_YEAR } from '@/lib/constants';
import Link from 'next/link';
import { PageHeader, Select } from '@/components/ui';
import { ADMIN_CACHED_NOTE, ADMIN_PAGE, AdminListError, AdminLoading, AdminPanel, AdminResults, useAdminList } from './_components/AdminParts';
import {
  BookOpen,
  Building2,
  ChevronRight,
  GraduationCap,
  Megaphone,
  MessageSquare,
  Users,
  type LucideIcon,
} from 'lucide-react';

const adminMenus: { title: string; description: string; href: string; icon: LucideIcon }[] = [
  {
    title: '과목 관리',
    description: '과목을 추가, 수정, 삭제합니다.',
    href: '/admin/courses',
    icon: BookOpen,
  },
  {
    title: '학과 관리',
    description: '학과 정보를 관리합니다.',
    href: '/admin/departments',
    icon: Building2,
  },
  {
    title: '졸업 요건 관리',
    description: '학과별 졸업 요건을 설정합니다.',
    href: '/admin/requirements',
    icon: GraduationCap,
  },
  {
    title: '사용자 관리',
    description: '사용자 목록과 권한을 관리합니다.',
    href: '/admin/users',
    icon: Users,
  },
  {
    title: '피드백 관리',
    description: '사용자 피드백과 문의를 관리합니다.',
    href: '/admin/feedback',
    icon: MessageSquare,
  },
  {
    title: '업데이트 소식 관리',
    description: '앱 변경사항과 업데이트 내역을 관리합니다.',
    href: '/admin/patch-notes',
    icon: Megaphone,
  },
];

export default function AdminPage() {
  const router = useRouter();
  const { isAdmin, isLoading: authLoading } = useAuth();
  const [selectedYear, setSelectedYear] = useState(DEFAULT_CURRICULUM_YEAR);
  const statsKey = ['admin-stats', selectedYear] as const;

  const statsQuery = useQuery<{
    success: boolean;
    data: {
      courseCount: number;
      departmentCount: number;
      userCount: number;
      planCount: number;
    };
  }>({
    queryKey: statsKey,
    queryFn: async () => {
      const res = await fetch(`/api/admin/stats?year=${selectedYear}`);
      if (!res.ok) throw new Error('통계를 불러오는데 실패했습니다.');
      return res.json();
    },
    enabled: isAdmin && !authLoading,
  });
  const data = statsQuery.data;
  // 다시 시도 중 상태는 그 기준 연도에만 붙는다(연도를 바꾸면 앞 연도의 오류 · 대기 상태는 바로 빠진다)
  const statsState = useAdminList(statsQuery, 'admin-stats-title', statsKey);

  if (authLoading) return <AdminLoading />;

  if (!isAdmin) {
    router.push('/planner');
    return null;
  }

  const stats = data?.data;

  const counters = [
    { label: `활성 교육과정 과목 (${selectedYear})`, value: stats?.courseCount },
    { label: '학과', value: stats?.departmentCount },
    { label: '사용자', value: stats?.userCount },
    { label: '수강 계획', value: stats?.planCount },
  ];

  return (
    <div className={ADMIN_PAGE}>
      <PageHeader title="관리자 대시보드" description="시스템을 관리하세요." className="pb-0" />

      {/* 운영 현황: 패널 머리 오른쪽에 기준 연도(Statistics 패널 머리의 선택 상자).
          앞 수치를 둔 채 다시 불러오는 동안의 '갱신 중'은 보조기술에만 알린다(좁은 폭에서 머리 줄이 넘치지 않게) */}
      <AdminPanel
        titleId="admin-stats-title"
        title="운영 현황"
        busy={statsState.updating}
        busyVisual={false}
        actions={
          <Select aria-label="기준 연도" fieldSize="sm" wrapperClassName="w-[120px]" value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))}>
            <option value={2025}>2025년</option>
            <option value={2026}>2026년</option>
          </Select>
        }
      >
        <div className="px-4 pt-3 pb-1 md:px-6 md:pt-4 md:pb-2">
          {/* 오류는 늘 같은 자리 — 다시 시도하는 동안에도 버튼이 남고, 앞서 불러온 수치가 있으면 그대로 아래에 둔다 */}
          {statsState.failed && (
            <AdminListError
              className="mx-0 md:mx-0"
              message="통계를 불러오는데 실패했습니다."
              detail={statsState.cached ? ADMIN_CACHED_NOTE : undefined}
              onRetry={() => void statsState.retry()}
              retrying={statsState.retrying}
              retryRef={statsState.retryRef}
            />
          )}
          {/* 결과 영역(늘 그려 둔다): 처음 불러오는 동안과 앞 수치를 둔 채 다시 불러오는 동안 aria-busy */}
          <AdminResults busy={statsState.loading || statsState.updating}>
          {(statsState.loading || statsState.showData) && (
            <dl className="m-0 grid grid-cols-2 gap-x-4 md:grid-cols-4 md:gap-x-6">
              {counters.map(({ label, value }) => (
                <div key={label} className="min-w-0 border-t border-line py-3.5">
                  <dt className="text-[13px] leading-[18px] text-ink-2">{label}</dt>
                  <dd className="m-0 mt-1 text-[28px] leading-9 font-bold tracking-[-0.02em] text-ink tabular-nums">
                    {statsState.loading ? (
                      <span aria-hidden="true" className="inline-block h-7 w-16 animate-pulse rounded-[6px] bg-fill align-middle" />
                    ) : (
                      (value ?? 0).toLocaleString()
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          </AdminResults>
          {statsState.loading && (
            <p role="status" className="sr-only">
              통계를 불러오는 중
            </p>
          )}
        </div>
      </AdminPanel>

      <AdminPanel titleId="admin-menu-title" title="관리 메뉴">
        <nav aria-labelledby="admin-menu-title" className="px-4 pt-2 pb-1 md:px-6 md:pt-3 md:pb-2">
          <ul className="m-0 list-none p-0">
            {adminMenus.map((menu) => {
              const Icon = menu.icon;
              return (
                <li key={menu.href} className="border-t border-line">
                  <Link href={menu.href} className="group flex min-h-16 items-center gap-3 py-3 text-ink">
                    <span aria-hidden="true" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-fill text-ink">
                      <Icon className="h-[18px] w-[18px]" strokeWidth={2} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] leading-[22px] font-semibold group-hover:text-accent">{menu.title}</span>
                      <span className="block text-[13px] leading-[18px] text-ink-2">{menu.description}</span>
                    </span>
                    <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-ink-2" strokeWidth={2} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </AdminPanel>
    </div>
  );
}

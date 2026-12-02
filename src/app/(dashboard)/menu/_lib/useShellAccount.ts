'use client';

import { useAuth } from '@/hooks/useAuth';
import { useDepartments } from '@/hooks/useOnboarding';
import { useGuestStore } from '@/stores/guestStore';
import { useGuestProfileStore } from '@/stores/guestProfileStore';

/**
 * 셸과 '전체' 화면이 보여줄 계정 상태.
 * - loading: 세션·비회원 상태를 아직 모름 (깜빡임 방지용으로 아무것도 그리지 않는다)
 * - member: 로그인한 회원 (관리자 포함)
 * - guest: 비회원 체험 중 (데이터가 이 브라우저에만 저장)
 * - anonymous: 로그인하지 않았고 비회원 체험도 아님 (학사 일정·통계·도움말 같은 공개 화면)
 */
export type ShellAccountStatus = 'loading' | 'member' | 'guest' | 'anonymous';

export function useShellAccount() {
  const auth = useAuth();
  const guestHydrated = useGuestStore((state) => state._hasHydrated);
  const guestDepartmentName = useGuestProfileStore((state) => state.departmentName);
  const { data: departments } = useDepartments();

  const { user, isGuest, isAuthenticated, isAdmin, isLoading } = auth;

  let status: ShellAccountStatus;
  if (isGuest) status = 'guest';
  else if (isAuthenticated) status = 'member';
  else if (isLoading || !guestHydrated) status = 'loading';
  else status = 'anonymous';

  const memberDepartmentName = user?.department
    ? departments?.find((dept) => dept._id === user.department)?.name
    : undefined;

  return {
    ...auth,
    status,
    /** 관리자 진입은 로그인한 관리자에게만 */
    showAdmin: status === 'member' && isAdmin,
    /** 알림은 로그인한 회원에게만 */
    showNotifications: status === 'member',
    name: status === 'member' ? user?.name : undefined,
    email: status === 'member' ? user?.email : undefined,
    departmentName:
      status === 'member' ? memberDepartmentName : status === 'guest' ? guestDepartmentName ?? undefined : undefined,
  };
}

'use client';

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DepartmentCourseStats,
  AnonymousPlanSummary,
  AnonymousPlanDetail,
  ApiResponse,
} from '@/types';

interface StatisticsError extends Error {
  code?: string;
  redirectTo?: string;
  status?: number;
}

// ============================================
// Query Keys
// ============================================

export const statisticsKeys = {
  all: ['statistics'] as const,
  department: (departmentId?: string) =>
    [...statisticsKeys.all, 'department', departmentId] as const,
  // 익명 계획은 로그인한 회원의 학과(세션)로만 열린다 — 키에 학과가 없다
  plans: (page: number = 1, limit: number = 10) =>
    [...statisticsKeys.all, 'plans', { page, limit }] as const,
  allPlans: (limit: number) =>
    [...statisticsKeys.all, 'plans', 'infinite', limit] as const,
  planDetail: (anonymousId: string) =>
    [...statisticsKeys.all, 'plan', anonymousId] as const,
};

/** 로그인이 풀린 요청(401)과 없는 계획(404)은 다시 보내도 같다 */
const retryUnlessStatus = (...statuses: number[]) =>
  (failureCount: number, error: StatisticsError) =>
    !statuses.includes(error?.status ?? 0) && failureCount < 3;

// ============================================
// Fetch Functions
// ============================================

async function fetchDepartmentStats(
  departmentId?: string
): Promise<{ data: DepartmentCourseStats | null; message?: string }> {
  const params = departmentId ? `?departmentId=${departmentId}` : '';
  const response = await fetch(`/api/statistics/department${params}`);
  const result: ApiResponse<DepartmentCourseStats> & { code?: string; redirectTo?: string; message?: string } = await response.json();

  if (!response.ok) {
    const error: StatisticsError = new Error(result.error || 'Failed to fetch statistics') as StatisticsError;
    error.code = result.code;
    error.redirectTo = result.redirectTo;
    throw error;
  }

  return { data: result.data || null, message: result.message };
}

async function fetchAnonymousPlans(
  page: number = 1,
  limit: number = 10
): Promise<{
  plans: AnonymousPlanSummary[];
  total: number;
  page: number;
  limit: number;
}> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  const response = await fetch(
    `/api/statistics/anonymous-plans?${params.toString()}`
  );
  const result: ApiResponse<{
    plans: AnonymousPlanSummary[];
    total: number;
    page: number;
    limit: number;
  }> & { code?: string } = await response.json();

  if (!response.ok) {
    const error: StatisticsError = new Error(result.error || 'Failed to fetch anonymous plans') as StatisticsError;
    error.code = result.code;
    error.status = response.status;
    throw error;
  }

  if (!result.data) {
    throw new Error('No data returned');
  }

  return result.data;
}

async function fetchAnonymousPlanDetail(
  anonymousId: string
): Promise<AnonymousPlanDetail> {
  const response = await fetch(
    `/api/statistics/anonymous-plans/${anonymousId}`
  );
  const result: ApiResponse<AnonymousPlanDetail> = await response.json();

  if (!response.ok || !result.data) {
    const error: StatisticsError = new Error(result.error || 'Failed to fetch plan detail') as StatisticsError;
    error.status = response.status;
    throw error;
  }

  return result.data;
}

// ============================================
// Hooks
// ============================================

/**
 * 학과별 과목 수강 통계 조회
 */
export function useDepartmentStats(departmentId?: string) {
  return useQuery({
    queryKey: statisticsKeys.department(departmentId),
    queryFn: () => fetchDepartmentStats(departmentId),
    staleTime: 5 * 60 * 1000,  // 5 minutes
    gcTime: 10 * 60 * 1000,    // 10 minutes
  });
}

/**
 * 같은 학과 익명 계획 목록 (offset 기반 페이지네이션) — 회원 전용, 학과는 서버가 세션에서 정한다
 */
export function useAnonymousPlans(page: number = 1, limit: number = 10, enabled: boolean = true) {
  return useQuery({
    queryKey: statisticsKeys.plans(page, limit),
    queryFn: () => fetchAnonymousPlans(page, limit),
    enabled,
    retry: retryUnlessStatus(401),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: (previousData) => previousData,  // keepPreviousData equivalent in v5
  });
}

/** 전체 보기에서는 이미 읽은 페이지를 유지하며 다음 페이지를 덧붙인다. */
export function useAllAnonymousPlans(enabled: boolean = true) {
  const limit = 9;
  return useInfiniteQuery({
    queryKey: statisticsKeys.allPlans(limit),
    queryFn: ({ pageParam }) => fetchAnonymousPlans(pageParam, limit),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage.plans.length > 0 && lastPage.page * lastPage.limit < lastPage.total
        ? lastPage.page + 1
        : undefined,
    enabled,
    retry: retryUnlessStatus(401),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });
}

/**
 * 익명 계획 상세 조회
 * - 404 시 plans 목록 자동 invalidate
 */
export function useAnonymousPlanDetail(anonymousId: string | null) {
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: statisticsKeys.planDetail(anonymousId || ''),
    queryFn: () => fetchAnonymousPlanDetail(anonymousId!),
    enabled: !!anonymousId,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    // 404 (stale anonymousId) · 401 은 다시 보내지 않는다
    retry: retryUnlessStatus(401, 404),
    meta: {
      onError: (error: StatisticsError) => {
        if (error?.status === 404) {
          // 첫 쪽 목록 · 전체 보기(둘 다 'plans' 아래)를 다시 받아 새 anonymousId 를 쓴다
          queryClient.invalidateQueries({ queryKey: [...statisticsKeys.all, 'plans'] });
        }
      },
    },
  });
}

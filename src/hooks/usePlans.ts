'use client';

import { useCallback, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useGuestStore } from '@/stores/guestStore';
import { useGuestPlanStore } from '@/stores/guestPlanStore';
import { usePlanStore } from '@/stores/planStore';
import { applyCurrentSemester, parseCurrentSemester, sameCurrentSemester } from '@/lib/currentSemester';
import { gradeField } from '@/lib/grades';
import { graduationRequirementKeys } from './useGraduationRequirements';
import type {
  IPlan,
  AddCourseToSemesterInput,
  ApiResponse,
  CurrentSemester,
  Term
} from '@/types';

// ============================================
// Query Keys
// ============================================

export const planKeys = {
  all: ['plans'] as const,
  lists: () => [...planKeys.all, 'list'] as const,
  list: (filters?: Record<string, unknown>) => [...planKeys.lists(), { filters }] as const,
  details: () => [...planKeys.all, 'detail'] as const,
  detail: (id: string) => [...planKeys.details(), id] as const,
};

// ============================================
// Fetch Functions
// ============================================

async function fetchMyPlan(): Promise<IPlan> {
  const response = await fetch('/api/plans');
  const result: ApiResponse<IPlan> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || 'Failed to fetch plan');
  }

  return result.data;
}

async function resetPlan(id: string): Promise<IPlan> {
  const response = await fetch(`/api/plans/${id}`, {
    method: 'DELETE',
  });

  const result: ApiResponse<IPlan> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || 'Failed to reset plan');
  }

  return result.data;
}

async function addCourseToPlan(params: AddCourseToSemesterInput): Promise<IPlan> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('오프라인 상태예요. 과목이 저장되지 않았어요. 연결 후 다시 추가해주세요.');
  }
  const { planId, year, term, courseId, departmentId } = params;

  const response = await fetch(`/api/plans/${planId}/courses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ year, term, courseId, departmentId }),
  });

  const result: ApiResponse<IPlan> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || 'Failed to add course to plan');
  }

  return result.data;
}

async function removeCourseFromPlan(params: {
  planId: string;
  year: number;
  term: Term;
  courseId: string;
}): Promise<IPlan> {
  const { planId, year, term, courseId } = params;

  const searchParams = new URLSearchParams({
    year: String(year),
    term,
    courseId,
  });

  const response = await fetch(`/api/plans/${planId}/courses?${searchParams}`, {
    method: 'DELETE',
  });

  const result: ApiResponse<IPlan> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || 'Failed to remove course from plan');
  }

  return result.data;
}

async function patchCurrentSemester(planId: string, value: CurrentSemester): Promise<IPlan> {
  const response = await fetch(`/api/plans/${planId}/current-semester`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
  });

  const result: ApiResponse<IPlan> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || '수강 중인 학기를 저장하지 못했어요.');
  }

  return result.data;
}

async function moveCourseBetweenSemesters(params: {
  planId: string;
  sourceYear: number;
  sourceTerm: Term;
  destYear: number;
  destTerm: Term;
  courseId: string;
}): Promise<IPlan> {
  const { planId, sourceYear, sourceTerm, destYear, destTerm, courseId } = params;

  const response = await fetch(`/api/plans/${planId}/courses/move`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sourceYear, sourceTerm, destYear, destTerm, courseId }),
  });

  const result: ApiResponse<IPlan> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || '과목 이동에 실패했어요.');
  }

  return result.data;
}

// ============================================
// Hooks
// ============================================

/**
 * Fetch the single plan for the current user (auto-creates if none exists)
 */
export function useMyPlan(options?: { enabled?: boolean }) {
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestPlan = useGuestPlanStore((s) => s.plan);
  const getOrCreatePlan = useGuestPlanStore((s) => s.getOrCreatePlan);

  const apiResult = useQuery({
    queryKey: planKeys.detail('my'),
    queryFn: fetchMyPlan,
    enabled: !isGuest && (options?.enabled ?? true),
    staleTime: 30 * 1000, // 30 seconds - plan changes frequently via drag-and-drop
  });

  if (isGuest) {
    // Ensure guest plan exists
    const plan = guestPlan || getOrCreatePlan();
    const data = {
      _id: { toString: () => plan.id } as unknown as IPlan['_id'],
      semesters: plan.semesters.map((sem) => ({
        year: sem.year,
        term: sem.term,
        courses: sem.courses.map((c) => ({
          course: {
            _id: { toString: () => c.id },
            code: c.code,
            name: c.name,
            credits: c.credits,
            category: c.category,
          } as unknown as IPlan['semesters'][number]['courses'][number]['course'],
          status: c.status,
          ...(c.noCredit ? { noCredit: true } : {}),
          ...gradeField(c.grade),
        })),
      })),
      currentSemester: parseCurrentSemester(plan.currentSemester),
      user: {} as unknown as IPlan['user'],
      createdAt: new Date(),
      updatedAt: new Date(),
    } as unknown as IPlan;
    return { ...apiResult, data, isLoading: false, error: null, isError: false } as typeof apiResult;
  }

  return apiResult;
}

/**
 * Reset a plan (clear all semesters/courses)
 */
export function useResetPlan() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestResetPlan = useGuestPlanStore((s) => s.resetPlan);

  const apiMutation = useMutation({
    mutationFn: resetPlan,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: planKeys.all });
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
      // 커스텀 과목은 계획 초기화 시 DB에서도 삭제되므로 카탈로그 캐시 갱신
      queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      mutateAsync: async (_: string) => {
        guestResetPlan();
        return {} as unknown as IPlan;
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

/**
 * Add a course to a semester in a plan
 */
export function useAddCourse() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestAddCourse = useGuestPlanStore((s) => s.addCourse);

  const apiMutation = useMutation({
    mutationFn: addCourseToPlan,
    networkMode: 'always',
    retry: false,
    onSuccess: (data) => {
      queryClient.setQueryData(planKeys.detail('my'), data);
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async (params: AddCourseToSemesterInput) => {
        guestAddCourse(params.planId, params.year, params.term, {
          id: params.courseId,
          code: '',
          name: '',
          credits: 0,
          departmentId: params.departmentId,
          status: 'planned',
        });
        return { _id: { toString: () => params.planId } } as unknown as IPlan;
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

/**
 * Remove a course from a semester in a plan
 */
export function useRemoveCourse() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestRemoveCourse = useGuestPlanStore((s) => s.removeCourse);

  const apiMutation = useMutation({
    mutationFn: removeCourseFromPlan,
    onSuccess: (data) => {
      queryClient.setQueryData(planKeys.detail('my'), data);
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
      // 커스텀 과목은 학기에서 제거 시 DB에서도 삭제되므로 카탈로그 캐시 갱신
      queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async (params: { planId: string; year: number; term: Term; courseId: string }) => {
        guestRemoveCourse(params.planId, params.year, params.term, params.courseId);
        return { _id: { toString: () => params.planId } } as unknown as IPlan;
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

/**
 * Move a course between semesters atomically
 */
export function useMoveCourse() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestMoveCourse = useGuestPlanStore((s) => s.moveCourse);

  const apiMutation = useMutation({
    mutationFn: moveCourseBetweenSemesters,
    onSuccess: (data) => {
      queryClient.setQueryData(planKeys.detail('my'), data);
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async (params: {
        planId: string;
        sourceYear: number;
        sourceTerm: Term;
        destYear: number;
        destTerm: Term;
        courseId: string;
      }) => {
        guestMoveCourse(params.planId, params.sourceYear, params.sourceTerm, params.destYear, params.destTerm, params.courseId);
        return { _id: { toString: () => params.planId } } as unknown as IPlan;
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

/**
 * Add a semester to a plan
 */
export function useAddSemester() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestAddSemester = useGuestPlanStore((s) => s.addSemester);

  const apiMutation = useMutation({
    mutationFn: async ({ planId, year, term }: { planId: string; year: number; term: string }) => {
      const res = await fetch(`/api/plans/${planId}/semesters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, term }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Failed to add semester');
      }
      const result = await res.json();
      return result.data;
    },
    onSuccess: (data) => {
      if (data) queryClient.setQueryData(planKeys.detail('my'), data);
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async ({ planId, year, term }: { planId: string; year: number; term: string }) => {
        guestAddSemester(planId, year, term as Term);
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

/**
 * Remove a semester from a plan
 */
export function useRemoveSemester() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestRemoveSemester = useGuestPlanStore((s) => s.removeSemester);

  const apiMutation = useMutation({
    mutationFn: async ({ planId, year, term }: { planId: string; year: number; term: string }) => {
      const res = await fetch(`/api/plans/${planId}/semesters`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, term }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Failed to remove semester');
      }
      const result = await res.json();
      return result.data;
    },
    onSuccess: (data) => {
      if (data) queryClient.setQueryData(planKeys.detail('my'), data);
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
      // 커스텀 과목은 학기 삭제 시 DB에서도 삭제되므로 카탈로그 캐시 갱신
      queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async ({ planId, year, term }: { planId: string; year: number; term: string }) => {
        guestRemoveSemester(planId, year, term as Term);
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

/**
 * Clear all courses from a semester in a plan
 */
export function useClearSemester() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestClearSemester = useGuestPlanStore((s) => s.clearSemester);

  const apiMutation = useMutation({
    mutationFn: async ({ planId, year, term }: { planId: string; year: number; term: string }) => {
      const res = await fetch(`/api/plans/${planId}/semesters`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ year, term }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Failed to clear semester');
      }
      const result = await res.json();
      return result.data;
    },
    onSuccess: (data) => {
      if (data) queryClient.setQueryData(planKeys.detail('my'), data);
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
      // 커스텀 과목은 학기 초기화 시 DB에서도 삭제되므로 카탈로그 캐시 갱신
      queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async ({ planId, year, term }: { planId: string; year: number; term: string }) => {
        guestClearSemester(planId, year, term as Term);
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

// ============================================
// 수강 중인 학기
// ============================================

export interface SetCurrentSemesterInput {
  planId: string;
  value: CurrentSemester;
}

export interface SetCurrentSemesterResult {
  /** 다시 계산해 상태(status)가 바뀐 과목 수 — 화면의 "N과목의 상태가 바뀌었어요" */
  changed: number;
  /** 이미 같은 값이라 아무것도 바꾸거나 보내지 않았다 */
  unchanged: boolean;
}

const INVALID_CURRENT_SEMESTER = '수강 중인 학기가 올바르지 않아요.';
const PLAN_NOT_FOUND = '계획을 찾을 수 없어요.';

/**
 * 회원: 수강 중인 학기 저장. 스토어에 먼저 반영(낙관적) → PATCH /api/plans/:id/current-semester.
 * 실패하면 요청 전 값과 과목 상태로 되돌리고 오류를 던진다. 성공하면 서버 계획을 캐시에 넣고 졸업 요건 진행을 무효화한다.
 * 같은 값이면 서버에 보내지 않는다.
 *
 * 한 계획의 요청은 차례로 처리한다 — 앞 요청이 끝난 뒤(성공, 또는 실패해 되돌린 뒤) 다음 요청을 그때의 상태로 계산해 보낸다.
 * 그래서 앞 요청의 늦은 실패가 뒤 요청의 결과를 덮지 않고, 연달아 A → B 를 고르면 마지막 값은 B(B 가 실패하면 그 전 값)다.
 * 대기 중인 마지막 요청과 같은 값을 다시 고르면 또 보내지 않는다 — 그 요청이 성공하면 `{ changed: 0, unchanged: true }`,
 * 실패하면 같은 오류로 끝난다.
 */
export function createSetCurrentSemesterRunner(queryClient: QueryClient) {
  const queues = new Map<string, { value: CurrentSemester; done: Promise<unknown>; result: Promise<SetCurrentSemesterResult> }>();

  const cachedPlan = (planId: string) => {
    const cached = queryClient.getQueryData<IPlan>(planKeys.detail('my'));
    return cached && String(cached._id) === planId ? cached : null;
  };
  const storePlan = (planId: string) => {
    const active = usePlanStore.getState().activePlan;
    return active?.id === planId ? active : null;
  };

  const runOne = async (planId: string, next: CurrentSemester): Promise<SetCurrentSemesterResult> => {
    const known = storePlan(planId) ?? cachedPlan(planId);
    if (known && sameCurrentSemester(known.currentSemester, next)) return { changed: 0, unchanged: true };

    await queryClient.cancelQueries({ queryKey: planKeys.detail('my') });

    // 낙관적 반영 — 플래너가 계획을 스토어에 올려 두지 않은 화면이면 캐시된 계획으로 바뀔 과목 수만 센다
    const loaded = storePlan(planId);
    const snapshot = loaded ? usePlanStore.getState().snapshotCurrentSemester() : null;
    const fallback = loaded ? null : cachedPlan(planId);
    const changed = loaded
      ? usePlanStore.getState().setCurrentSemester(next)
      : fallback
        ? applyCurrentSemester(fallback.semesters, next, fallback.currentSemester).changed
        : 0;

    try {
      const plan = await patchCurrentSemester(planId, next);
      queryClient.setQueryData(planKeys.detail('my'), plan);
      void queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
      return { changed, unchanged: false };
    } catch (error) {
      if (snapshot) usePlanStore.getState().restoreCurrentSemester(snapshot);
      throw error;
    }
  };

  return ({ planId, value }: SetCurrentSemesterInput): Promise<SetCurrentSemesterResult> => {
    const next = parseCurrentSemester(value);
    if (!next) return Promise.reject(new Error(INVALID_CURRENT_SEMESTER));

    const queued = queues.get(planId);
    if (queued && sameCurrentSemester(queued.value, next)) {
      return queued.result.then(() => ({ changed: 0, unchanged: true }));
    }

    const result = (queued?.done ?? Promise.resolve()).then(() => runOne(planId, next));
    const entry = { value: next, done: result.catch(() => undefined), result };
    queues.set(planId, entry);
    void entry.done.then(() => {
      if (queues.get(planId) === entry) queues.delete(planId);
    });
    return result;
  };
}

type SetCurrentSemesterRunner = ReturnType<typeof createSetCurrentSemesterRunner>;
const sharedRunners = new WeakMap<QueryClient, SetCurrentSemesterRunner>();

/**
 * 같은 QueryClient 를 쓰는 훅들이 같이 쓰는 회원 실행기. 학기 선택 화면을 내렸다 다시 열거나 두 곳에서 훅을 써도
 * 같은 계획의 요청은 한 대기열에 선다(대기 중인 요청 · 같은 값 중복 방지를 이어받는다).
 */
function sharedSetCurrentSemesterRunner(queryClient: QueryClient): SetCurrentSemesterRunner {
  let runner = sharedRunners.get(queryClient);
  if (!runner) {
    runner = createSetCurrentSemesterRunner(queryClient);
    sharedRunners.set(queryClient, runner);
  }
  return runner;
}

/**
 * 비회원: 비회원 계획(guest-plans)과 planStore 에 반영한다. 같은 값이면 아무것도 바꾸지 않는다.
 * planId 가 지금 비회원 계획의 id 가 아니면(계획이 없어도) 아무것도 바꾸지 않고 오류를 던진다.
 */
export function setGuestCurrentSemester({ planId, value }: SetCurrentSemesterInput): SetCurrentSemesterResult {
  const next = parseCurrentSemester(value);
  if (!next) throw new Error(INVALID_CURRENT_SEMESTER);

  const guest = useGuestPlanStore.getState();
  if (!guest.plan || guest.plan.id !== planId) throw new Error(PLAN_NOT_FOUND);
  if (sameCurrentSemester(guest.plan.currentSemester, next)) return { changed: 0, unchanged: true };

  const changed = guest.setCurrentSemester(planId, next);
  const store = usePlanStore.getState();
  if (store.activePlan?.id === planId) store.setCurrentSemester(next);
  return { changed, unchanged: false };
}

/**
 * 수강 중인 학기를 고르거나 바꾼다 — 모든 과목의 상태를 규칙대로 다시 계산한다.
 * `mutate` / `mutateAsync({ planId, value })` → `{ changed, unchanged }`. 비회원·회원 분기는 mutation 함수 안에 있어
 * 둘이 같은 일을 한다. 회원 저장이 실패하면 화면을 되돌리고 오류로 끝난다.
 * 회원 요청은 같은 QueryClient 의 모든 훅이 한 실행기(계획별 대기열)를 같이 쓴다.
 */
export function useSetCurrentSemester() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const runner = useMemo(() => sharedSetCurrentSemesterRunner(queryClient), [queryClient]);
  const mutationFn = useCallback(
    async (input: SetCurrentSemesterInput) => (isGuest ? setGuestCurrentSemester(input) : runner(input)),
    [isGuest, runner]
  );

  return useMutation({
    mutationFn,
    networkMode: 'always',
    retry: false,
  });
}

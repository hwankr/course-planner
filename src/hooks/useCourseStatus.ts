'use client';

import { useMemo } from 'react';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { usePlanStore } from '@/stores/planStore';
import { useGuestStore } from '@/stores/guestStore';
import { useGuestPlanStore } from '@/stores/guestPlanStore';
import { graduationRequirementKeys } from './useGraduationRequirements';
import { planKeys } from './usePlans';
import { parseGrade, type Grade } from '@/lib/grades';
import type { ApiResponse, IPlan, Term } from '@/types';

// ============================================
// Types
// ============================================

interface UpdateCourseStatusInput {
  planId: string;
  year: number;
  term: Term;
  courseId: string;
  status: 'planned' | 'enrolled' | 'completed' | 'failed';
  /** 성적. 없음 = 그대로, null = 지움 (본문에 null 로 실린다) */
  grade?: Grade | null;
}

interface CourseStatusMutationContext {
  planId: string;
  courseId: string;
  previousStatus: UpdateCourseStatusInput['status'] | undefined;
  /** 요청 전 미이수 표시 (실패하면 status 와 함께 돌린다) */
  previousNoCredit: boolean;
  /** 요청 전 저장된 성적 (없었으면 null). 요청에 성적이 없었으면 undefined — 되돌릴 것이 없다 */
  previousGrade: Grade | null | undefined;
  release: () => void;
}

// ============================================
// Fetch Function
// ============================================

async function updateCourseStatus(input: UpdateCourseStatusInput): Promise<IPlan> {
  const { planId, ...body } = input;

  const response = await fetch(`/api/plans/${planId}/courses/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const result: ApiResponse<IPlan> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || 'Failed to update course status');
  }

  return result.data;
}

// ============================================
// Mutation Handlers
// ============================================

export function createCourseStatusMutationHandlers(queryClient: QueryClient) {
  const courseMutationQueues = new Map<string, Promise<void>>();

  return {
    onMutate: async (
      variables: UpdateCourseStatusInput
    ): Promise<CourseStatusMutationContext> => {
      const queueKey = JSON.stringify([variables.planId, variables.courseId]);
      const previousLifecycle = courseMutationQueues.get(queueKey) ?? Promise.resolve();
      let releaseCurrent!: () => void;
      let released = false;
      const currentLifecycle = new Promise<void>((resolve) => {
        releaseCurrent = resolve;
      });
      const queuedLifecycle = previousLifecycle.then(() => currentLifecycle);
      courseMutationQueues.set(queueKey, queuedLifecycle);
      const release = () => {
        if (released) return;
        released = true;
        releaseCurrent();
        if (courseMutationQueues.get(queueKey) === queuedLifecycle) {
          courseMutationQueues.delete(queueKey);
        }
      };

      try {
        await previousLifecycle;
        await queryClient.cancelQueries({ queryKey: planKeys.detail('my') });

        const activePlan = usePlanStore.getState().activePlan;
        const previousCourse = activePlan?.id === variables.planId
          ? activePlan.semesters
              .flatMap((semester) => semester.courses)
              .find((course) => course.id === variables.courseId)
          : undefined;
        const previousStatus = previousCourse?.status;

        usePlanStore.getState().updateCourseStatus(
          variables.year,
          variables.term,
          variables.courseId,
          variables.status,
          variables.grade
        );

        return {
          planId: variables.planId,
          courseId: variables.courseId,
          previousStatus,
          previousNoCredit: previousCourse?.noCredit === true,
          previousGrade: variables.grade === undefined ? undefined : parseGrade(previousCourse?.grade),
          release,
        };
      } catch (error) {
        release();
        throw error;
      }
    },
    onError: (
      _error: Error,
      variables: UpdateCourseStatusInput,
      context: CourseStatusMutationContext | undefined
    ) => {
      if (!context || context.previousStatus === undefined) return;

      const { activePlan, restoreCourseStatus } = usePlanStore.getState();
      if (!activePlan || activePlan.id !== context.planId) return;

      // status 와 noCredit 을 요청 전 값으로 (수강 중인 학기가 정해진 계획에서는 과목이 요청한 학기에 그대로 있을 때만).
      // 성적을 실은 요청이었으면 성적도 요청 전 값으로 (과목이 어느 학기에 있든)
      restoreCourseStatus(variables.year, variables.term, context.courseId, {
        status: context.previousStatus,
        noCredit: context.previousNoCredit,
        grade: context.previousGrade,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: graduationRequirementKeys.progress(),
      });
    },
    onSettled: async (
      _data: IPlan | undefined,
      _error: Error | null,
      _variables: UpdateCourseStatusInput,
      context: CourseStatusMutationContext | undefined
    ) => {
      try {
        await queryClient.invalidateQueries({
          queryKey: planKeys.detail('my'),
          refetchType: 'none',
        });
      } finally {
        context?.release();
      }
    },
  };
}

// ============================================
// Hook
// ============================================

/**
 * Update course status with optimistic Zustand update
 */
export function useUpdateCourseStatus() {
  const queryClient = useQueryClient();
  const updateStoreStatus = usePlanStore((s) => s.updateCourseStatus);
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestUpdateStatus = useGuestPlanStore((s) => s.updateCourseStatus);
  const mutationHandlers = useMemo(
    () => createCourseStatusMutationHandlers(queryClient),
    [queryClient]
  );

  const apiMutation = useMutation({
    mutationFn: updateCourseStatus,
    ...mutationHandlers,
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async (input: UpdateCourseStatusInput) => {
        guestUpdateStatus(input.planId, input.year, input.term, input.courseId, input.status, input.grade);
        updateStoreStatus(input.year, input.term, input.courseId, input.status, input.grade);
        return { _id: { toString: () => input.planId } } as unknown as IPlan;
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

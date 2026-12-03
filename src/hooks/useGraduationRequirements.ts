'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { ApiResponse, GraduationProgress, GraduationRequirementInput, MajorType } from '@/types';
import { DEFAULT_REQUIREMENT_YEAR } from '@/lib/constants';
import { buildProfileSyncUpdates, type RequirementTableValues } from '@/lib/requirementProfileSync';
import { useGuestStore } from '@/stores/guestStore';
import { useGuestGraduationStore, calculateGuestProgress } from '@/stores/guestGraduationStore';
import { useGuestPlanStore } from '@/stores/guestPlanStore';
import { useGuestProfileStore } from '@/stores/guestProfileStore';

// ============================================
// Types (local to this hook)
// ============================================

interface GraduationRequirement {
  _id: string;
  user: string;
  majorType: 'single' | 'double' | 'minor';
  totalCredits: number;
  primaryMajorCredits: number;
  primaryMajorRequiredMin: number;
  generalCredits: number;
  secondaryMajorCredits?: number;
  secondaryMajorRequiredMin?: number;
  minorCredits?: number;
  minorRequiredMin?: number;
  minorPrimaryMajorMin?: number;
  earnedTotalCredits: number;
  earnedPrimaryMajorCredits: number;
  earnedGeneralCredits: number;
  earnedPrimaryMajorRequiredCredits: number;
  earnedSecondaryMajorCredits?: number;
  earnedSecondaryMajorRequiredCredits?: number;
  earnedMinorCredits?: number;
  earnedMinorRequiredCredits?: number;
  priorCutoffYear?: number | null;
  priorCutoffTerm?: 'spring' | 'fall' | null;
  requirementYear?: number;
  createdAt: string;
  updatedAt: string;
}

// ============================================
// Query Keys
// ============================================

export const graduationRequirementKeys = {
  all: ['graduation-requirement'] as const,
  detail: () => [...graduationRequirementKeys.all, 'detail'] as const,
  progress: () => [...graduationRequirementKeys.all, 'progress'] as const,
};

// ============================================
// Fetch Functions
// ============================================

async function fetchGraduationRequirement(): Promise<GraduationRequirement | null> {
  const response = await fetch('/api/graduation-requirements');
  const result: ApiResponse<GraduationRequirement | null> = await response.json();

  if (!result.success) {
    throw new Error(result.error || 'Failed to fetch graduation requirement');
  }

  return result.data ?? null;
}

async function fetchGraduationProgress(): Promise<GraduationProgress | null> {
  const response = await fetch('/api/graduation-requirements/progress');
  const result: ApiResponse<GraduationProgress | null> = await response.json();

  if (!result.success) {
    throw new Error(result.error || 'Failed to fetch graduation progress');
  }

  return result.data ?? null;
}

async function upsertGraduationRequirement(input: GraduationRequirementInput): Promise<GraduationRequirement> {
  const response = await fetch('/api/graduation-requirements', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

  const result: ApiResponse<GraduationRequirement> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || 'Failed to save graduation requirement');
  }

  return result.data;
}

async function createDefaultGraduationRequirement(): Promise<GraduationRequirement> {
  const response = await fetch('/api/graduation-requirements/defaults', {
    method: 'POST',
  });

  const result: ApiResponse<GraduationRequirement> = await response.json();

  if (!result.success || !result.data) {
    throw new Error(result.error || 'Failed to create default graduation requirement');
  }

  return result.data;
}

/** 학과 기준표의 자동 채움 값 (학과 · 전공 유형 · 트랙 · 연도). 없으면 null */
async function fetchRequirementDefaults(
  departmentId: string,
  majorType: MajorType,
  track: 'primary' | 'secondary',
  year: number
): Promise<RequirementTableValues | null> {
  const params = new URLSearchParams({ departmentId, majorType, track, year: String(year) });
  const response = await fetch(`/api/department-requirements?${params}`);
  if (!response.ok) return null;
  const result: ApiResponse<RequirementTableValues> = await response.json();
  return result.success ? result.data ?? null : null;
}

// ============================================
// Guest profile sync
// ============================================

/** 가장 마지막에 시작한 반영만 적용한다 (연달아 저장했을 때 먼저 보낸 요청의 늦은 응답이 덮어쓰지 않게) */
let guestProfileSyncRun = 0;

/**
 * 비회원이 프로필의 전공 설정을 바꾸면 브라우저에 저장된 졸업 요건에도 반영한다.
 * 회원은 서버(graduationRequirementService.syncProfile)가 같은 규칙(buildProfileSyncUpdates)으로 한다.
 * 전공 유형은 바로 맞추고, 학점 기준은 학과 기준표를 불러온 뒤 채운다. 기준표를 못 불러오면 유형만 맞춘 채로 둔다.
 */
export async function syncGuestRequirementToProfile(
  previous: { departmentId: string | null; secondaryDepartmentId: string | null },
  profile: { majorType: MajorType; departmentId: string | null; secondaryDepartmentId: string | null }
): Promise<void> {
  const run = ++guestProfileSyncRun;
  const store = useGuestGraduationStore.getState();
  const current = store.requirement;
  if (!current) return;
  const { majorType } = profile;
  if (current.majorType !== majorType) store.setRequirement({ ...current, majorType });
  if (!profile.departmentId) return;

  const year = current.requirementYear ?? DEFAULT_REQUIREMENT_YEAR;
  try {
    const [defaults, oldDefaults, secondary] = await Promise.all([
      fetchRequirementDefaults(profile.departmentId, majorType, 'primary', year),
      fetchRequirementDefaults(previous.departmentId ?? profile.departmentId, current.majorType || 'single', 'primary', year),
      majorType !== 'single' && profile.secondaryDepartmentId
        ? fetchRequirementDefaults(profile.secondaryDepartmentId, majorType, 'secondary', year)
        : null,
    ]);
    if (run !== guestProfileSyncRun) return;
    const updates = buildProfileSyncUpdates({
      current,
      majorType,
      changedSecondary: (previous.secondaryDepartmentId ?? null) !== (profile.secondaryDepartmentId ?? null),
      defaults,
      oldDefaults,
      secondary,
    });
    // 불러오는 사이 요건을 고쳤을 수 있으니 지금 저장된 값 위에 얹는다 (초기화했으면 만들지 않는다)
    const latest = useGuestGraduationStore.getState().requirement;
    if (latest) store.setRequirement({ ...latest, ...updates });
  } catch {
    // 전공 유형은 이미 맞췄다. 학점 기준은 요건 수정의 '학과 기준표에서 불러오기'로 채울 수 있다
  }
}

// ============================================
// Hooks
// ============================================

/**
 * Fetch the user's graduation requirement (single document)
 */
export function useGraduationRequirement() {
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestRequirement = useGuestGraduationStore((s) => s.requirement);

  const apiResult = useQuery({
    queryKey: graduationRequirementKeys.detail(),
    queryFn: fetchGraduationRequirement,
    enabled: !isGuest,
    staleTime: 10 * 60 * 1000, // 10 minutes - requirements change infrequently
    refetchOnWindowFocus: false,
  });

  if (isGuest) {
    return {
      ...apiResult,
      data: guestRequirement,
      isLoading: false,
      error: null,
      isError: false,
    } as typeof apiResult;
  }

  return apiResult;
}

/**
 * Fetch graduation progress (from active plan)
 */
export function useGraduationProgress(options?: { enabled?: boolean }) {
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestRequirement = useGuestGraduationStore((s) => s.requirement);
  const guestPlan = useGuestPlanStore((s) => s.plan);
  const guestDepartmentId = useGuestProfileStore((s) => s.departmentId);
  const guestSecondaryDepartmentId = useGuestProfileStore((s) => s.secondaryDepartmentId);

  const apiResult = useQuery({
    queryKey: graduationRequirementKeys.progress(),
    queryFn: fetchGraduationProgress,
    enabled: !isGuest && (options?.enabled ?? true),
    staleTime: 60 * 1000, // 1 minute - progress updates when plan changes
  });

  if (isGuest) {
    let progress = null;
    if (guestRequirement) {
      progress = calculateGuestProgress(
        guestRequirement,
        guestPlan?.semesters ?? [],
        guestDepartmentId,
        guestSecondaryDepartmentId
      );
    }
    return {
      ...apiResult,
      data: progress,
      isLoading: false,
      error: null,
      isError: false,
    } as typeof apiResult;
  }

  return apiResult;
}

/**
 * Upsert (create or update) graduation requirement
 */
export function useUpsertGraduationRequirement() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestSetRequirement = useGuestGraduationStore((s) => s.setRequirement);

  const apiMutation = useMutation({
    mutationFn: upsertGraduationRequirement,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.detail() });
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async (input: GraduationRequirementInput) => {
        guestSetRequirement(input);
        return input as unknown as GraduationRequirement;
      },
      mutate: (input: GraduationRequirementInput) => {
        guestSetRequirement(input);
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

/**
 * Create default graduation requirement
 */
export function useCreateDefaultGraduationRequirement() {
  const queryClient = useQueryClient();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestCreateDefaults = useGuestGraduationStore((s) => s.createDefaults);

  const apiMutation = useMutation({
    mutationFn: createDefaultGraduationRequirement,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.detail() });
      queryClient.invalidateQueries({ queryKey: graduationRequirementKeys.progress() });
    },
  });

  if (isGuest) {
    return {
      ...apiMutation,
      mutateAsync: async () => {
        guestCreateDefaults();
        return {} as unknown as GraduationRequirement;
      },
      isPending: false,
    } as typeof apiMutation;
  }

  return apiMutation;
}

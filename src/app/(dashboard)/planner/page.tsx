'use client';

import { useEffect, useState, useCallback, useId, useMemo, useRef, useSyncExternalStore } from 'react';
import { DndContext, DragOverlay, pointerWithin, closestCenter, useSensor, useSensors, MouseSensor, TouchSensor, type DragStartEvent, type DragEndEvent, type CollisionDetection } from '@dnd-kit/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMyPlan, useAddCourse, useRemoveCourse, useMoveCourse, useAddSemester, useRemoveSemester, useClearSemester, useResetPlan, useSetCurrentSemester } from '@/hooks/usePlans';
import { usePlannerExport } from '@/hooks/usePlannerExport';
import { Download } from 'lucide-react';
import { useGuestStore } from '@/stores/guestStore';
import { useGuestPlanStore } from '@/stores/guestPlanStore';
import { useUpdateCourseStatus } from '@/hooks/useCourseStatus';
import { usePlanStore } from '@/stores/planStore';
import { useAutoScrollOnDrag, smoothScrollTo } from '@/hooks/useAutoScrollOnDrag';
import { CourseCard } from '@/components/features/CourseCard';
import { CourseCatalog } from '@/components/features/CourseCatalog';
import { AddSemesterDialog } from '@/components/features/AddSemesterDialog';
import { RequirementsSummary } from '@/components/features/RequirementsSummary';
import {
  ConfirmDialog,
  focusIdentity,
  focusSelector,
  focusTarget,
  returnPlannerFocus,
  semesterFocusFallbacks,
  usePlannerFocusHold,
} from '@/components/features/PlannerDialog';
import { SemesterConfirmContext, getSemesterConfirmText, type SemesterConfirmRequest } from '@/components/features/SemesterColumn';
import { CurrentSemesterPicker, createCurrentSemesterPickQueue, currentSemesterChoices, currentSemesterLabel } from '@/components/features/CurrentSemesterPicker';
import { CurrentSemesterBanner } from '@/components/features/CurrentSemesterBanner';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { DEFAULT_CURRICULUM_YEAR, MAX_COURSES_PER_SEMESTER } from '@/lib/constants';
import { courseStateOnAdd, guessCurrentSemester, parseCurrentSemester } from '@/lib/currentSemester';
import { gradeField } from '@/lib/grades';
import type { Grade } from '@/lib/grades';
import type { ApiResponse, CurrentSemester, Term, ICourse, RequirementCategory } from '@/types';
import { useToastStore } from '@/stores/toastStore';
import { useGuestGraduationStore } from '@/stores/guestGraduationStore';
import { graduationRequirementKeys, useGraduationRequirement } from '@/hooks/useGraduationRequirements';
import type { GraduationProgress } from '@/types';
import { computeGraduationDelta, computeCurrentTotals, GRADUATION_CATEGORY_LABELS } from '@/lib/graduationDelta';
import type { GraduationRequirementInput } from '@/types';
import { useSession } from 'next-auth/react';
import { useDepartments } from '@/hooks/useOnboarding';
import { useGuestProfileStore } from '@/stores/guestProfileStore';
import Link from 'next/link';
import * as Sentry from '@sentry/nextjs';
import { PlannerRoadmap } from './_components/PlannerRoadmap';
import { MobileAllSemesters, MobileSemesterView } from './_components/MobileSemesterView';
import {
  BASE_YEARS,
  MAX_YEAR,
  getDisplayYears,
  isBaseSlot,
  pickDefaultSlot,
  sameSlot,
  withBaseSemesters,
  type SemesterSlot,
} from './_lib/roadmap';

// Custom collision detection: pointerWithin first, then closestCenter excluding source container
const smartCollision: CollisionDetection = (args) => {
  // pointerWithin is most accurate when pointer is inside a droppable
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) return pointerCollisions;

  // Fallback: closestCenter but prefer droppables other than the source container
  const sourceId = (args.active.data.current as { containerId?: string })?.containerId;
  const centerCollisions = closestCenter(args);
  if (sourceId) {
    const nonSource = centerCollisions.filter(c => String(c.id) !== sourceId);
    if (nonSource.length > 0) return nonSource;
  }
  return centerCollisions;
};

// md(768px) 이상은 데스크톱 레이아웃(사이드바 + 학기 그리드 + 과목 리스트), 미만은 모바일 레이아웃
const DESKTOP_QUERY = '(min-width: 768px)';
function subscribeDesktop(onChange: () => void) {
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}
function useIsDesktop() {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => true
  );
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// 학기 추가 대화상자가 고를 수 있는 학년: 4학년 뒤(5·6학년). 1–4학년의 1·2학기는 처음부터 있다
const ADDABLE_YEARS = Array.from({ length: MAX_YEAR - BASE_YEARS }, (_, i) => BASE_YEARS + 1 + i);

/** 회원 정보 (프로필 화면과 같은 쿼리 ['user', 'me']) — 수강 중인 학기 배너의 추정에 입학년도를 쓴다 */
async function fetchMyProfile(): Promise<{ enrollmentYear?: number }> {
  const res = await fetch('/api/users/me');
  const result: ApiResponse<{ enrollmentYear?: number }> = await res.json();
  if (!result.success || !result.data) throw new Error(result.error || '사용자 정보를 불러올 수 없어요.');
  return result.data;
}

/** "4학년 2학기로" / "‘모든 학기 마침’으로" */
function currentSemesterTarget(value: CurrentSemester) {
  return value.kind === 'done' ? `‘${currentSemesterLabel(value)}’으로` : `${currentSemesterLabel(value)}로`;
}

// Helper to parse droppableId
function parseSemesterId(droppableId: string): { year: number; term: Term } | null {
  if (droppableId === 'catalog') return null;
  const match = droppableId.match(/^semester-(\d+)-(spring|fall)$/);
  if (!match) return null;
  return { year: parseInt(match[1], 10), term: match[2] as Term };
}

export default function PlannerPage() {
  const isGuest = useGuestStore((s) => s.isGuest);

  // Department info for header display
  const { data: session } = useSession();
  const { data: departments = [] } = useDepartments();
  const guestDepartmentName = useGuestProfileStore((s) => s.departmentName);
  const guestMajorType = useGuestProfileStore((s) => s.majorType);
  const guestSecondaryDepartmentName = useGuestProfileStore((s) => s.secondaryDepartmentName);

  const departmentName = isGuest
    ? guestDepartmentName
    : departments.find(d => d._id === session?.user?.department)?.name;
  const headerMajorType = isGuest
    ? guestMajorType
    : (session?.user?.majorType || 'single');
  const secondaryDepartmentName = isGuest
    ? guestSecondaryDepartmentName
    : departments.find(d => d._id === session?.user?.secondaryDepartment)?.name;

  // 졸업 요건 기준 연도 (요건이 없으면 커리큘럼 연도)
  const { data: requirementData } = useGraduationRequirement();
  const guestCurriculumYear = useGuestProfileStore((s) => s.curriculumYear);
  const requirementYear = requirementData?.requirementYear
    ?? (isGuest ? guestCurriculumYear : session?.user?.curriculumYear)
    ?? DEFAULT_CURRICULUM_YEAR;

  const isDesktop = useIsDesktop();
  // 모바일: 선택 학기 화면 ↔ 전체 학기 목록, 과목 리스트 바텀 시트
  const [mobileShowAll, setMobileShowAll] = useState(false);
  const [isCatalogSheetOpen, setIsCatalogSheetOpen] = useState(false);
  // 모바일에서 보고 있는 학기 칸 (아직 계획에 없는 학기일 수도 있다).
  // 계획을 처음 읽을 때 한 번 기본 학기로 정하고, 이후에는 사용자가 학년·학기를 고르거나
  // 보던 학기가 삭제되거나 새 학기를 추가했을 때만 바꾼다 (과목 상태를 바꿔도 보는 학기는 그대로).
  const [mobileView, setMobileView] = useState<SemesterSlot | null>(null);
  // mobileView 를 마지막으로 맞춘 계획의 학기 목록 ("1-spring,1-fall,…") — 보던 학기가 삭제됐는지 알아보는 데 쓴다
  const [mobileViewPlanKeys, setMobileViewPlanKeys] = useState<string | null>(null);

  const [isAddSemesterOpen, setIsAddSemesterOpen] = useState(false);
  // 학기 추가 대화상자를 열 때 미리 고를 학기 (로드맵의 빈 칸에서 열었을 때)
  const [addSemesterInitial, setAddSemesterInitial] = useState<SemesterSlot | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  // 학기 비우기·삭제 확인: 학기 메뉴 대신 화면이 한 자리에서 그려 회전(로드맵 ↔ 모바일 학기 화면)에도 닫히지 않게 한다
  const [semesterConfirm, setSemesterConfirm] = useState<SemesterConfirmRequest | null>(null);
  const [semesterYearFilter, setSemesterYearFilter] = useState<number | null>(null);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [activeDragData, setActiveDragData] = useState<{
    id: string;
    containerId: string;
    course: Record<string, unknown>;
    type: 'catalog' | 'semester';
  } | null>(null);

  // @dnd-kit sensors: MouseSensor for desktop, TouchSensor for mobile
  // IMPORTANT: Do NOT use PointerSensor + TouchSensor together — PointerSensor
  // also captures touch events, causing conflicts that break mobile drag.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }),
  );
  const semesterGridRef = useRef<HTMLElement>(null);
  const courseCatalogRef = useRef<HTMLDivElement>(null);
  const catalogSheetTriggerRef = useRef<HTMLButtonElement>(null);
  const scrollBackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const semesterYearFilterRef = useRef<number | null>(null);
  // 학기 추가 성공 뒤: 새 학기가 계획에 들어오고 대화상자가 닫히면 그 학기를 선택하고 머리로 포커스를 옮긴다
  const pendingAddedSlotRef = useRef<SemesterSlot | null>(null);
  const focusAddedSlotRef = useRef<SemesterSlot | null>(null);

  // Guest plan store - use serialized selector for stable reference
  const guestActivePlanJson = useGuestPlanStore((s) => {
    return s.plan ? JSON.stringify(s.plan) : null;
  });

  // Fetch my plan (auto-creates for logged-in users)
  const { data: myPlan, isLoading: planLoading, error: planError } = useMyPlan();

  // Mutations
  const addCourseMutation = useAddCourse();
  const removeCourseMutation = useRemoveCourse();
  const moveCourseMutation = useMoveCourse();
  const addSemesterMutation = useAddSemester();
  const removeSemesterMutation = useRemoveSemester();
  const clearSemesterMutation = useClearSemester();
  const updateStatusMutation = useUpdateCourseStatus();
  const resetPlanMutation = useResetPlan();
  const setCurrentSemesterMutation = useSetCurrentSemester();

  // Query client for cache access
  const queryClient = useQueryClient();

  // Zustand store
  const { activePlan, setActivePlan, addCourseToSemester, removeCourseFromSemester, clearSemester, moveCourse, revertAddCourse, revertMoveCourse, focusedSemester, toggleFocusedSemester, setFocusedSemester } = usePlanStore();

  // 학기 삭제 · 비우기 · 초기화를 확정한 뒤의 포커스: 결과가 activePlan 에 반영된 렌더(실패면 되돌린 렌더)에서 다시 고른다
  const beginFocusHold = usePlannerFocusHold(activePlan);

  // ── 수강 중인 학기 ──
  // 정해진 계획: 도구 줄(모바일은 맨 위 줄)의 드롭다운 · 학기 머리 표시 · 지난 학기 과목의 상태 칩.
  // 정하지 않은 계획: 본문 맨 위 배너만 (드롭다운 값은 추정값에서 시작하고, '이대로 시작'을 눌러야 저장한다).
  const savedCurrentSemester = parseCurrentSemester(activePlan?.currentSemester);
  // 배너의 '이대로 시작'을 저장하는 동안: 배너를 그대로 두고 정해진 계획의 화면은 아직 그리지 않는다(실패하면 배너가 남는다)
  const [startingCurrentSemester, setStartingCurrentSemester] = useState(false);
  // 배너에서 고른 학기 (null 이면 추정값)
  const [bannerPick, setBannerPick] = useState<CurrentSemester | null>(null);
  const currentSemester = startingCurrentSemester ? null : savedCurrentSemester;
  const showCurrentSemesterBanner = !!activePlan && (!savedCurrentSemester || startingCurrentSemester);
  const guestEnrollmentYear = useGuestProfileStore((s) => s.enrollmentYear);
  // 회원의 입학년도는 세션에 없다 — 배너가 필요할 때만 사용자 정보를 읽는다(읽기를 마친 뒤 배너를 그려 추정값이 바뀌어 보이지 않게)
  const myProfileQuery = useQuery({
    queryKey: ['user', 'me'],
    queryFn: fetchMyProfile,
    enabled: !isGuest && showCurrentSemesterBanner,
    retry: false,
  });
  const enrollmentYearReady = isGuest || myProfileQuery.isSuccess || myProfileQuery.isError;
  const currentSemesterLabelId = useId();

  /**
   * 수강 중인 학기 저장 (드롭다운 · 배너가 같이 쓴다). 화면은 훅이 먼저 바꾸고, 실패하면 훅이 되돌린다.
   * 알림: 바꿨어요 / 정했어요 (+ 상태가 바뀐 과목 수), 실패하면 '저장되지 않음: …'. 저장에 성공하면 true.
   */
  const saveCurrentSemester = useCallback(
    async (value: CurrentSemester, mode: 'change' | 'start') => {
      if (!activePlan) return false;
      try {
        const result = await setCurrentSemesterMutation.mutateAsync({ planId: activePlan.id, value });
        if (!result.unchanged) {
          useToastStore.getState().addToast({
            message: `수강 중인 학기를 ${currentSemesterTarget(value)} ${mode === 'start' ? '정했어요' : '바꿨어요'}`,
            description: result.changed > 0 ? `${result.changed}과목의 상태가 바뀌었어요` : undefined,
            type: 'success',
            duration: 4000,
          });
        }
        return true;
      } catch (error) {
        useToastStore.getState().addToast({
          message: error instanceof Error ? `저장되지 않음: ${error.message}` : '수강 중인 학기가 저장되지 않았어요. 다시 시도해주세요.',
          type: 'warning',
          duration: 5000,
        });
        return false;
      }
    },
    [activePlan, setCurrentSemesterMutation]
  );

  // 드롭다운: 저장을 기다리는 동안 마지막으로 고른 값을 보이고(같은 값 거르기도 이 값과), 저장은 한 번에 하나씩 —
  // 기다리는 동안 고른 마지막 값은 앞 저장이 끝난 뒤 보낸다. 저장이 모두 끝나면 스토어 값(실패면 되돌린 값)
  const [pendingCurrentSemester, setPendingCurrentSemester] = useState<CurrentSemester | null>(null);
  const [pickCurrentSemester] = useState(() => createCurrentSemesterPickQueue(setPendingCurrentSemester));
  const shownCurrentSemester = currentSemester && (pendingCurrentSemester ?? currentSemester);

  const handleStartCurrentSemester = async (value: CurrentSemester) => {
    setStartingCurrentSemester(true);
    const saved = await saveCurrentSemester(value, 'start');
    setStartingCurrentSemester(false);
    if (saved) setBannerPick(null);
  };

  // Export hook
  const { exportAsPng, exportAsPdf, isExporting } = usePlannerExport({
    targetRef: exportRef,
    beforeCapture: () => {
      semesterYearFilterRef.current = semesterYearFilter;
      setSemesterYearFilter(null);
      usePlanStore.getState().setFocusedSemester(null);
      // Force desktop layout on mobile for export
      if (exportRef.current) {
        exportRef.current.style.minWidth = '768px';
      }
    },
    afterCapture: () => {
      setSemesterYearFilter(semesterYearFilterRef.current);
      semesterYearFilterRef.current = null;
      // Restore mobile layout
      if (exportRef.current) {
        exportRef.current.style.minWidth = '';
      }
    },
  });

  // 내보내기 캡처 중에는 화면 폭과 관계없이 데스크톱 레이아웃으로 그린다
  const useDesktopLayout = isDesktop || isExporting;
  // 시트는 모바일 레이아웃에서만 그려지므로 포커스 트랩·키 처리도 실제로 그려진 동안에만 건다
  const isCatalogSheetShown = isCatalogSheetOpen && !useDesktopLayout;

  // Auto-scroll to semester grid on mobile drag
  const { handleDragStartScroll, handleDragEndRestore, isDragScrollActiveRef } = useAutoScrollOnDrag(semesterGridRef, courseCatalogRef);

  // Helper: get graduation requirement imperatively (for toast delta calculation)
  const getRequirementImperative = useCallback((): GraduationRequirementInput | null => {
    if (isGuest) {
      return useGuestGraduationStore.getState().requirement;
    }
    const raw = queryClient.getQueryData<{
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
      earnedTotalCredits?: number;
      earnedPrimaryMajorCredits?: number;
      earnedGeneralCredits?: number;
      earnedPrimaryMajorRequiredCredits?: number;
      earnedSecondaryMajorCredits?: number;
      earnedSecondaryMajorRequiredCredits?: number;
      earnedMinorCredits?: number;
      earnedMinorRequiredCredits?: number;
      priorCutoffYear?: number | null;
      priorCutoffTerm?: 'spring' | 'fall' | null;
    }>(graduationRequirementKeys.detail());
    if (!raw) return null;
    return {
      majorType: raw.majorType ?? 'single',
      totalCredits: raw.totalCredits,
      primaryMajorCredits: raw.primaryMajorCredits,
      primaryMajorRequiredMin: raw.primaryMajorRequiredMin,
      generalCredits: raw.generalCredits,
      secondaryMajorCredits: raw.secondaryMajorCredits,
      secondaryMajorRequiredMin: raw.secondaryMajorRequiredMin,
      minorCredits: raw.minorCredits,
      minorRequiredMin: raw.minorRequiredMin,
      minorPrimaryMajorMin: raw.minorPrimaryMajorMin,
      earnedTotalCredits: raw.earnedTotalCredits ?? 0,
      earnedPrimaryMajorCredits: raw.earnedPrimaryMajorCredits ?? 0,
      earnedGeneralCredits: raw.earnedGeneralCredits ?? 0,
      earnedPrimaryMajorRequiredCredits: raw.earnedPrimaryMajorRequiredCredits ?? 0,
      earnedSecondaryMajorCredits: raw.earnedSecondaryMajorCredits,
      earnedSecondaryMajorRequiredCredits: raw.earnedSecondaryMajorRequiredCredits,
      earnedMinorCredits: raw.earnedMinorCredits,
      earnedMinorRequiredCredits: raw.earnedMinorRequiredCredits,
      priorCutoffYear: raw.priorCutoffYear,
      priorCutoffTerm: raw.priorCutoffTerm,
    };
  }, [isGuest, queryClient]);

  // Helper: show toast with graduation impact after adding a course
  const showAddCourseToast = useCallback((course: { name: string; credits: number; category?: string; departmentId?: string }, year: number, term: string, courseId: string) => {
    const requirement = getRequirementImperative();
    const attribution = isGuest ? {
      majorType: useGuestProfileStore.getState().majorType,
      secondaryDepartmentId: useGuestProfileStore.getState().secondaryDepartmentId ?? undefined,
    } : queryClient.getQueryData<GraduationProgress>(graduationRequirementKeys.progress())?.attribution;
    const currentPlanState = usePlanStore.getState().activePlan;
    const currentTotals = computeCurrentTotals(
      (currentPlanState?.semesters ?? []).map(sem => ({ ...sem, courses: sem.courses.filter(c => c.id !== courseId) })),
      requirement,
      attribution
    );
    // 넣은 과목이 요건에 더하는 학점: 정해진 계획이면 실제로 들어가는 상태(courseStateOnAdd)로, 아니면 예정으로 센다
    // (이전 학점에 덮인 지난 학기의 이수 과목은 요건에 더해지지 않는다 — computeCurrentTotals 와 같은 규칙)
    const addedStatus = courseStateOnAdd({ year, term: term as Term }, currentPlanState?.currentSemester)?.status ?? 'planned';
    const addedTotals = computeCurrentTotals(
      [{ year, term, courses: [{ id: courseId, ...course, status: addedStatus }] }],
      requirement,
      attribution
    );
    const baseTotals = computeCurrentTotals([], requirement, attribution);
    const countedCredits =
      addedTotals.totalEarned + addedTotals.totalPlanned - (baseTotals.totalEarned + baseTotals.totalPlanned);
    const delta = computeGraduationDelta(
      { id: courseId, ...course, credits: countedCredits, category: course.category as RequirementCategory | undefined },
      requirement,
      currentTotals,
      attribution
    );
    const track = delta?.categoryKey;
    const trackRequired = track === 'secondaryMajor' ? requirement?.secondaryMajorCredits
      : track === 'minor' ? requirement?.minorCredits
      : track === 'primaryMajor' ? requirement?.primaryMajorCredits : requirement?.generalCredits;
    const coreRequired = track === 'secondaryMajor' ? requirement?.secondaryMajorRequiredMin
      : track === 'minor' ? requirement?.minorRequiredMin : requirement?.primaryMajorRequiredMin;
    const isMajorTrack = ['primaryMajor', 'secondaryMajor', 'minor'].includes(track || '');
    const trackLabel = track === 'secondaryMajor' ? '복수전공' : track === 'minor' ? '부전공' : undefined;

    const catLabel = GRADUATION_CATEGORY_LABELS[course.category || 'free_elective'] || '자유선택';

    const undoAdd = async () => {
      removeCourseFromSemester(year, term as Term, courseId);
      try {
        if (isGuest) {
          const guestRemoveCourse = useGuestPlanStore.getState().removeCourse;
          guestRemoveCourse(activePlan!.id, year, term as Term, courseId);
        } else {
          await removeCourseMutation.mutateAsync({
            planId: activePlan!.id,
            year,
            term: term as Term,
            courseId,
          });
        }
        useToastStore.getState().addToast({
          message: '실행 취소됨',
          type: 'info',
          duration: 1500,
        });
      } catch (error) {
        Sentry.captureException(error);
      }
    };

    useToastStore.getState().addToast({
      message: `${course.name} 추가됨 · +${course.credits}학점 ${catLabel}`,
      type: 'success',
      action: { label: '실행 취소', onClick: undoAdd },
      duration: 5000,
      graduationDelta: delta ? {
        creditsDelta: course.credits,
        categoryLabel: trackLabel ?? catLabel,
        categoryPct: delta.categoryKey !== 'total' ? { before: delta.before.percentage, after: delta.after.percentage } : undefined,
        categoryCredits: delta.categoryKey !== 'total' ? { after: delta.after.credits, required: trackRequired ?? 0 } : undefined,
        secondRowLabel: isMajorTrack ? `${trackLabel ?? '전공'}핵심` : '전체',
        secondRowPct: { before: delta.secondRowBefore.percentage, after: delta.secondRowAfter.percentage },
        secondRowCredits: { after: delta.secondRowAfter.credits, required: isMajorTrack ? coreRequired ?? 0 : requirement!.totalCredits },
      } : undefined,
    });
  }, [getRequirementImperative, activePlan, isGuest, removeCourseFromSemester, removeCourseMutation, queryClient]);

  // Sync fetched plan to Zustand store (skip for guests — handled by guest sync effect)
  useEffect(() => {
    if (isGuest) return;
    if (myPlan) {
      // Build category lookup from courses query cache (DepartmentCurriculum-enriched data)
      const categoryMap = new Map<string, string>();
      const allCourseQueries = queryClient.getQueriesData<ICourse[]>({ queryKey: ['courses'] });
      for (const [, courses] of allCourseQueries) {
        if (courses) {
          for (const c of courses) {
            if (c.category) {
              categoryMap.set(c._id.toString(), c.category);
            }
          }
        }
      }

      // Transform API plan to store format
      const storePlan = {
        id: myPlan._id.toString(),
        semesters: myPlan.semesters.map((sem) => ({
          year: sem.year,
          term: sem.term,
          courses: sem.courses.map((pc) => {
            // Handle both populated and non-populated course data
            const course = pc.course as unknown as {
              _id: { toString: () => string };
              code: string;
              name: string;
              credits: number;
              department?: string | { _id: string };
              category?: 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching';
            };
            const courseId = course._id?.toString() || (pc.course as unknown as string);
            return {
              id: courseId,
              code: course.code || 'N/A',
              name: course.name || 'Unknown Course',
              credits: course.credits || 0,
              category: (pc.category || course.category || categoryMap.get(courseId)) as 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching' | undefined,
              departmentId: pc.departmentId?.toString() ?? (typeof course.department === 'string' ? course.department : course.department?._id?.toString()),
              status: pc.status,
              ...(pc.noCredit === true ? { noCredit: true } : {}),
              ...gradeField(pc.grade),
            };
          }),
        })),
        currentSemester: parseCurrentSemester(myPlan.currentSemester),
      };
      setActivePlan(storePlan);
    }
  }, [isGuest, myPlan, setActivePlan, queryClient]);

  // Sync guest plan to Zustand planStore (use serialized selector to avoid infinite loop)
  useEffect(() => {
    if (!isGuest) return;
    if (guestActivePlanJson) {
      const guestPlan = JSON.parse(guestActivePlanJson);
      setActivePlan({
        id: guestPlan.id,
        semesters: guestPlan.semesters.map((sem: { year: number; term: string; courses: Array<{ id: string; code: string; name: string; credits: number; category?: string; departmentId?: string; status: string; noCredit?: boolean; grade?: unknown }> }) => ({
          year: sem.year,
          term: sem.term,
          courses: sem.courses.map((c: { id: string; code: string; name: string; credits: number; category?: string; departmentId?: string; status: string; noCredit?: boolean; grade?: unknown }) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            credits: c.credits,
            category: c.category,
            departmentId: c.departmentId,
            status: c.status,
            ...(c.noCredit === true ? { noCredit: true } : {}),
            ...gradeField(c.grade),
          })),
        })),
        currentSemester: parseCurrentSemester(guestPlan.currentSemester),
      });
    } else {
      setActivePlan(null);
    }
  }, [isGuest, guestActivePlanJson, setActivePlan]);

  // Close export menu on outside click
  useEffect(() => {
    if (!showExportMenu) return;
    const handler = (e: MouseEvent | TouchEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setShowExportMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [showExportMenu]);

  // Escape key closes the mobile catalog sheet first, otherwise clears semester focus
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // 시트 안의 모달(커스텀 과목 등)이 먼저 Escape를 처리했으면 건너뛴다
      if (e.key === 'Escape' && !e.defaultPrevented) {
        if (isCatalogSheetShown) {
          setIsCatalogSheetOpen(false);
          return;
        }
        setFocusedSemester(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setFocusedSemester, isCatalogSheetShown]);

  // Mobile catalog sheet: focus the search input on open, keep Tab inside, return focus to the trigger on close
  useEffect(() => {
    if (!isCatalogSheetShown) return;
    const sheet = courseCatalogRef.current;
    if (!sheet) return;
    const trigger = catalogSheetTriggerRef.current;
    const triggerIdentity = trigger ? focusIdentity(trigger) : '';
    const getFocusables = () =>
      Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.getClientRects().length > 0
      );

    const search = sheet.querySelector<HTMLInputElement>('input[type="search"]');
    (search ?? getFocusables()[0] ?? sheet).focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      // 시트에서 연 모달(커스텀 과목 등, body로 포털됨)이 떠 있으면 그 모달이 Tab을 가둔다
      if (e.key !== 'Tab' || Array.from(document.querySelectorAll('[aria-modal="true"]')).some((el) => el !== sheet)) return;
      const items = getFocusables();
      if (items.length === 0) {
        e.preventDefault();
        sheet.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === sheet || !sheet.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !sheet.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      // 닫히면 '과목 추가'로. 화면을 돌려 시트가 사라졌으면 대화상자와 같은 순서로(지금 보이는 '과목 추가' · '커스텀 과목 만들기' …)
      returnPlannerFocus({
        opener: trigger,
        openerIdentity: triggerIdentity,
        fallbacks: [focusSelector('semester-add-course'), focusSelector('custom-course')],
      });
    };
  }, [isCatalogSheetShown]);

  // 화면 회전·창 확대로 md 이상이 되면 시트 DOM이 사라지므로 열림 상태도 닫는다.
  // 레이아웃 전환 렌더가 먼저 일어나도 변화 이벤트를 놓치지 않도록 열림 상태 기준으로 구독한다.
  useEffect(() => {
    if (!isCatalogSheetOpen) return;
    const mediaQuery = window.matchMedia(DESKTOP_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) setIsCatalogSheetOpen(false);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [isCatalogSheetOpen]);

  // Cleanup scroll-back timeout on unmount
  useEffect(() => {
    return () => {
      if (scrollBackTimeoutRef.current) {
        clearTimeout(scrollBackTimeoutRef.current);
      }
    };
  }, []);

  // 학기 추가 성공 뒤 새 학기로 포커스 (handleAddSemesterSubmit 이 예약): 새 학기가 그려진 렌더에서
  // 로드맵·전체 학기 목록은 그 학기 머리, 모바일 학기 화면은 그 학기의 '과목 추가'로 옮긴다.
  // (빈 칸 '추가'로 열었으면 그 트리거가 새 학기로 바뀌어 사라지므로 대화상자의 트리거 복귀를 쓸 수 없다)
  useEffect(() => {
    const slot = focusAddedSlotRef.current;
    if (!slot) return;
    const head = semesterGridRef.current?.querySelector<HTMLElement>(`[data-semester-head="${slot.year}-${slot.term}"]`);
    const target = head ?? catalogSheetTriggerRef.current;
    if (!target) return;
    focusAddedSlotRef.current = null;
    target.focus(); // 화면 밖이면 브라우저가 보이는 곳으로 스크롤한다
  });

  // Clear focus if focused semester no longer exists (1–4학년 기본 학기는 계획에 없어도 늘 있다)
  useEffect(() => {
    if (focusedSemester && activePlan) {
      const exists =
        isBaseSlot(focusedSemester) ||
        activePlan.semesters.some((s) => s.year === focusedSemester.year && s.term === focusedSemester.term);
      // 방금 추가해 아직 계획에 반영되기 전인 학기는 지우지 않는다
      if (exists) {
        if (sameSlot(pendingAddedSlotRef.current, focusedSemester)) pendingAddedSlotRef.current = null;
      } else if (!sameSlot(pendingAddedSlotRef.current, focusedSemester)) {
        setFocusedSemester(null);
      }
    }
  }, [activePlan, focusedSemester, setFocusedSemester]);

  // 모바일 학기 화면은 한 학기만 그린다. 넓은 화면에서 다른 학기의 비우기·삭제 확인을 연 채 화면을 돌려 좁아지면
  // 확인이 다루는 학기를 보여 준다 — 닫은 뒤(취소 · 확정 · 저장 실패) 그 학기의 조작으로 포커스가 돌아갈 수 있게.
  // 모바일에서 연 확인은 늘 보고 있는 학기의 것이라 바뀌는 것이 없고, 전체 학기 목록은 모든 학기를 그리므로 그대로 둔다.
  // (위의 시트 닫기처럼, 레이아웃 전환 렌더가 먼저 일어나도 놓치지 않도록 확인이 열려 있는 동안 변화 이벤트를 구독한다)
  useEffect(() => {
    if (!semesterConfirm || mobileShowAll) return;
    const { slot } = semesterConfirm;
    const mediaQuery = window.matchMedia(DESKTOP_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) return;
      const plan = usePlanStore.getState();
      if (!plan.activePlan?.semesters.some((s) => sameSlot(s, slot))) return;
      const shown =
        plan.focusedSemester ?? mobileView ?? pickDefaultSlot(plan.activePlan.semesters, parseCurrentSemester(plan.activePlan.currentSemester));
      if (sameSlot(shown, slot)) return;
      setMobileView(slot);
      // 선택해 둔 학기가 따로 있으면 그것이 보는 학기를 정하므로 함께 옮긴다
      if (plan.focusedSemester) plan.setFocusedSemester(slot);
    };
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [semesterConfirm, mobileShowAll, mobileView]);

  // Compute all course IDs currently in the plan
  const planCourseIds = useMemo(() => {
    if (!activePlan) return [];
    return activePlan.semesters.flatMap((sem) => sem.courses.map((c) => c.id));
  }, [activePlan]);

  // 학년 필터: 보이지 않는 학년(학기가 모두 사라진 5·6학년)이면 '전체'로 본다
  const effectiveYearFilter =
    semesterYearFilter && getDisplayYears(activePlan?.semesters ?? []).includes(semesterYearFilter)
      ? semesterYearFilter
      : null;

  // Handle reset plan
  const handleResetPlan = useCallback(async () => {
    if (!activePlan) return;
    // 학기가 모두 없어진 렌더에서 포커스를 다시 고른다(실패하면 확인 대화상자가 남는다)
    const focusHold = beginFocusHold(
      (plan, outcome) => outcome === 'failed' || !plan || plan.semesters.length === 0,
      [focusSelector('reset-plan')]
    );

    try {
      await resetPlanMutation.mutateAsync(activePlan.id);
      setIsResetConfirmOpen(false);
      useToastStore.getState().addToast({
        message: '계획이 초기화됐어요.',
        type: 'info',
        duration: 3000,
      });
      focusHold.finish('done');
    } catch (error) {
      focusHold.finish('failed');
      Sentry.captureException(error);
    }
  }, [activePlan, resetPlanMutation, beginFocusHold]);

  // Handle drag start - track active drag for DragOverlay
  const handleDragStart = useCallback((event: DragStartEvent) => {
    // Clear pending scroll-back on new drag
    if (scrollBackTimeoutRef.current) {
      clearTimeout(scrollBackTimeoutRef.current);
      scrollBackTimeoutRef.current = null;
    }

    const { active } = event;
    const data = active.data.current as { containerId: string; course: Record<string, unknown>; type: string } | undefined;
    if (!data) return;

    setActiveDragData({
      id: String(active.id),
      containerId: data.containerId,
      course: data.course,
      type: data.type as 'catalog' | 'semester',
    });

    handleDragStartScroll({ droppableId: data.containerId });

  }, [handleDragStartScroll]);

  // Handle adding a new semester
  const handleAddSemester = () => {
    if (!activePlan) return;
    setAddSemesterInitial(null);
    setIsAddSemesterOpen(true);
  };

  // 로드맵·모바일의 빈 학기 칸: 그 학기를 미리 고른 채로 학기 추가 대화상자를 연다
  const handleAddSlot = (slot: SemesterSlot) => {
    if (!activePlan) return;
    setAddSemesterInitial(slot);
    setIsAddSemesterOpen(true);
  };

  const handleAddSemesterSubmit = async (year: number, term: Term) => {
    if (!activePlan) return;
    try {
      await addSemesterMutation.mutateAsync({
        planId: activePlan.id,
        year,
        term,
      });
      // 디자인 addSemester: 새 학기를 선택(focused)하고 학년 필터는 '전체'로, 모바일은 그 학기를 보여 준다
      const slot = { year, term };
      pendingAddedSlotRef.current = slot;
      focusAddedSlotRef.current = slot;
      setSemesterYearFilter(null);
      setMobileView(slot);
      setFocusedSemester(slot);
      setIsAddSemesterOpen(false);
    } catch (error) {
      Sentry.captureException(error);
      // Dialog stays open on error
    }
  };

  // Handle drag end
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const wasDragScrollActive = isDragScrollActiveRef.current;
      handleDragEndRestore();
      setActiveDragData(null);

      const { active, over } = event;

      // Dropped outside a droppable
      if (!over) return;

      const dragData = active.data.current as {
        containerId?: string;
        course?: ICourse;
        departmentId?: string;
        type?: string;
      } | undefined;
      const sourceContainerId = dragData?.containerId ?? '';
      const destContainerId = String(over.id);

      // Same container drop - ignore
      if (sourceContainerId === destContainerId) return;

      // Extract course ID (strip 'catalog-' prefix for catalog items)
      const rawId = String(active.id);
      const draggableId = rawId.startsWith('catalog-') ? rawId.slice(8) : rawId;

      const sourceInfo = parseSemesterId(sourceContainerId);
      const destInfo = parseSemesterId(destContainerId);

      // From catalog to semester (add course)
      if (sourceContainerId === 'catalog' && destInfo && activePlan) {
        // Duplicate guard: check current state directly to prevent race condition
        const currentPlan = usePlanStore.getState().activePlan;
        const alreadyInPlan = currentPlan?.semesters.some(sem =>
          sem.courses.some(c => c.id === draggableId)
        );
        if (alreadyInPlan) return;
        // 저장 실패 때 되돌리기에 쓴다: 이 추가가 학기를 새로 만드는가 (저장에 없던 1–4학년 기본 학기)
        const createdSemester = !currentPlan?.semesters.some((s) => s.year === destInfo.year && s.term === destInfo.term);

        // Look up real course data from query cache
        const allCourseQueries = queryClient.getQueriesData<ICourse[]>({ queryKey: ['courses'] });
        let catalogCourse = dragData?.course;
        if (!catalogCourse) {
          for (const [, courses] of allCourseQueries) {
            if (courses) {
              catalogCourse = courses.find(c => c._id.toString() === draggableId);
              if (catalogCourse) break;
            }
          }
        }

        // Use real data for optimistic update (fall back to placeholder if somehow not found)
        const optimisticCourse = {
          id: draggableId,
          code: catalogCourse?.code ?? 'Loading...',
          name: catalogCourse?.name ?? 'Loading...',
          credits: catalogCourse?.credits ?? 0,
          category: catalogCourse?.category as 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching' | undefined,
          departmentId: dragData?.departmentId,
          status: 'planned' as const,
        };

        // Optimistic update
        addCourseToSemester(destInfo.year, destInfo.term, optimisticCourse);

        // API call (or guest store update) - fire-and-forget async
        void (async () => {
          try {
            if (isGuest) {
              const guestAddCourse = useGuestPlanStore.getState().addCourse;
              guestAddCourse(activePlan.id, destInfo.year, destInfo.term, optimisticCourse);
            } else {
              await addCourseMutation.mutateAsync({
                planId: activePlan.id,
                year: destInfo.year,
                term: destInfo.term,
                courseId: draggableId,
                departmentId: dragData?.departmentId,
              });
            }
            showAddCourseToast(optimisticCourse, destInfo.year, destInfo.term, draggableId);
          } catch (error) {
            useToastStore.getState().addToast({ message: error instanceof Error ? `저장되지 않음: ${error.message}` : '과목이 저장되지 않았어요. 다시 시도해주세요.', type: 'warning', duration: 5000 });
            // Rollback: 그 학기에 아직 있는 과목만 빼고(이미 되돌린 과목은 그대로), 이 추가가 만든 학기는 비었으면 없앤다
            revertAddCourse(destInfo.year, destInfo.term, draggableId, createdSemester);
            Sentry.captureException(error);
          }
        })();
        // Auto-scroll back to catalog on touch devices after successful placement
        // (모바일 바텀 시트는 고정 위치라 되돌아갈 스크롤 위치가 없다)
        if (wasDragScrollActive && courseCatalogRef.current && isDesktop) {
          scrollBackTimeoutRef.current = setTimeout(() => {
            const el = courseCatalogRef.current;
            if (el) {
              const rect = el.getBoundingClientRect();
              const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
              smoothScrollTo(scrollTop + rect.top - 72, 250);
            }
            scrollBackTimeoutRef.current = null;
          }, 150);
        }
        return;
      }

      // From semester to catalog (remove course)
      if (sourceInfo && destContainerId === 'catalog' && activePlan) {
        // Find course data before removing
        const semester = activePlan.semesters.find(
          (s) => s.year === sourceInfo.year && s.term === sourceInfo.term
        );
        const courseToRemove = semester?.courses.find((c) => c.id === draggableId);

        // Optimistic update
        removeCourseFromSemester(sourceInfo.year, sourceInfo.term, draggableId);

        // API call - fire-and-forget async
        void (async () => {
          try {
            await removeCourseMutation.mutateAsync({
              planId: activePlan.id,
              year: sourceInfo.year,
              term: sourceInfo.term,
              courseId: draggableId,
            });
          } catch (error) {
            // Rollback on error
            if (courseToRemove) {
              addCourseToSemester(sourceInfo.year, sourceInfo.term, courseToRemove);
            }
            Sentry.captureException(error);
          }
        })();
        return;
      }

      // Between semesters (move course) - atomic operation
      if (sourceInfo && destInfo && activePlan) {
        // Find course data before moving
        const semester = activePlan.semesters.find(
          (s) => s.year === sourceInfo.year && s.term === sourceInfo.term
        );
        const courseToMove = semester?.courses.find((c) => c.id === draggableId);
        // 저장 실패 때 되돌리기에 쓴다: 출발 학기에서 과목의 자리, 이 이동이 도착 학기를 새로 만드는가
        const sourceIndex = semester?.courses.findIndex((c) => c.id === draggableId) ?? -1;
        const createdDestSemester = !activePlan.semesters.some((s) => s.year === destInfo.year && s.term === destInfo.term);

        // Optimistic update
        moveCourse(sourceInfo.year, sourceInfo.term, destInfo.year, destInfo.term, draggableId);

        // API call: atomic move - fire-and-forget async
        void (async () => {
          try {
            if (isGuest) {
              const guestMoveCourse = useGuestPlanStore.getState().moveCourse;
              guestMoveCourse(activePlan.id, sourceInfo.year, sourceInfo.term, destInfo.year, destInfo.term, draggableId);
            } else {
              await moveCourseMutation.mutateAsync({
                planId: activePlan.id,
                sourceYear: sourceInfo.year,
                sourceTerm: sourceInfo.term,
                destYear: destInfo.year,
                destTerm: destInfo.term,
                courseId: draggableId,
              });
            }
          } catch (error) {
            // Rollback: 과목을 출발 학기의 원래 자리로 돌려놓고, 이 이동이 만든 도착 학기는 비었으면 없앤다
            if (courseToMove) {
              revertMoveCourse({
                sourceYear: sourceInfo.year,
                sourceTerm: sourceInfo.term,
                sourceIndex,
                destYear: destInfo.year,
                destTerm: destInfo.term,
                courseId: draggableId,
                createdDestSemester,
              });
            }
            Sentry.captureException(error);
          }
        })();
        return;
      }
    },
    [activePlan, addCourseToSemester, removeCourseFromSemester, moveCourse, revertAddCourse, revertMoveCourse, addCourseMutation, removeCourseMutation, moveCourseMutation, queryClient, isGuest, showAddCourseToast, handleDragEndRestore, isDragScrollActiveRef, isDesktop]
  );

  // Handle remove course from semester column
  const handleRemoveCourse = useCallback(
    async (year: number, term: Term, courseId: string) => {
      if (!activePlan) return;

      // Find course data before removing
      const semester = activePlan.semesters.find((s) => s.year === year && s.term === term);
      const courseToRemove = semester?.courses.find((c) => c.id === courseId);

      // Optimistic update
      removeCourseFromSemester(year, term, courseId);

      // API call
      try {
        await removeCourseMutation.mutateAsync({
          planId: activePlan.id,
          year,
          term,
          courseId,
        });
      } catch (error) {
        // Rollback on error
        if (courseToRemove) {
          addCourseToSemester(year, term, courseToRemove);
        }
        Sentry.captureException(error);
      }
    },
    [activePlan, removeCourseFromSemester, addCourseToSemester, removeCourseMutation]
  );

  // Handle delete semester
  const handleDeleteSemester = useCallback(
    async (year: number, term: Term) => {
      if (!activePlan) return;
      // 삭제가 목록에 반영된 렌더에서 포커스를 다시 고른다 — 그 자리에 생긴 빈 칸 '추가'가 먼저.
      // 실패하면 목록은 그대로이고, 원래 학기의 조작으로 돌아간다.
      const focusHold = beginFocusHold(
        (plan, outcome) => outcome === 'failed' || !plan?.semesters.some((s) => s.year === year && s.term === term),
        semesterFocusFallbacks('delete', { year, term }, 'cancel')
      );
      try {
        await removeSemesterMutation.mutateAsync({
          planId: activePlan.id,
          year,
          term,
        });
        focusHold.finish('done');
      } catch (error) {
        focusHold.finish('failed');
        Sentry.captureException(error);
      }
    },
    [activePlan, removeSemesterMutation, beginFocusHold]
  );

  // Handle clear semester (remove all courses but keep semester)
  const handleClearSemester = useCallback(
    async (year: number, term: Term) => {
      if (!activePlan) return;

      // Save courses for potential rollback
      const semester = activePlan.semesters.find(
        (s) => s.year === year && s.term === term
      );
      const savedCourses = semester?.courses ? [...semester.courses] : [];

      // 과목이 비워진 렌더(실패면 되돌린 과목이 다시 그려진 렌더)에서 포커스를 다시 고른다
      const focusHold = beginFocusHold(
        (plan, outcome) => {
          const now = plan?.semesters.find((s) => s.year === year && s.term === term);
          if (!now) return true;
          return outcome === 'done' ? now.courses.length === 0 : now.courses.length > 0 || savedCourses.length === 0;
        },
        semesterFocusFallbacks('clear', { year, term }, 'cancel')
      );

      // Optimistic update
      clearSemester(year, term);

      try {
        if (isGuest) {
          const guestClearSemester = useGuestPlanStore.getState().clearSemester;
          guestClearSemester(activePlan.id, year, term);
        } else {
          await clearSemesterMutation.mutateAsync({
            planId: activePlan.id,
            year,
            term,
          });
        }
        focusHold.finish('done');
      } catch (error) {
        // Rollback: re-add saved courses
        const planStore = usePlanStore.getState();
        if (planStore.activePlan) {
          const semesterExists = planStore.activePlan.semesters.find(
            (s) => s.year === year && s.term === term
          );
          if (semesterExists) {
            for (const course of savedCourses) {
              planStore.addCourseToSemester(year, term, course);
            }
          }
        }
        focusHold.finish('failed');
        Sentry.captureException(error);
      }
    },
    [activePlan, clearSemester, clearSemesterMutation, isGuest, beginFocusHold]
  );

  // Handle click-to-add course to focused semester
  const handleClickAdd = useCallback(
    async (courseId: string, courseData: { code: string; name: string; credits: number; category?: RequirementCategory; departmentId?: string }) => {
      if (!activePlan || !focusedSemester) return;

      const { year, term } = focusedSemester;

      // Check if course already in plan (memoized + fresh state)
      if (planCourseIds.includes(courseId)) return;
      const currentPlan = usePlanStore.getState().activePlan;
      const alreadyInPlan = currentPlan?.semesters.some(sem =>
        sem.courses.some(c => c.id === courseId)
      );
      if (alreadyInPlan) return;
      // 저장 실패 때 되돌리기에 쓴다: 이 추가가 학기를 새로 만드는가 (저장에 없던 1–4학년 기본 학기)
      const createdSemester = !currentPlan?.semesters.some((s) => s.year === year && s.term === term);

      // Optimistic update with real course data
      const optimisticCourse = {
        id: courseId,
        code: courseData.code,
        name: courseData.name,
        credits: courseData.credits,
        category: courseData.category as 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching' | undefined,
        departmentId: courseData.departmentId,
        status: 'planned' as const,
      };
      addCourseToSemester(year, term, optimisticCourse);

      // API call (or guest store update)
      try {
        if (isGuest) {
          // For guest mode, add full course data directly to guest store
          const guestAddCourse = useGuestPlanStore.getState().addCourse;
          guestAddCourse(activePlan.id, year, term, optimisticCourse);
        } else {
          await addCourseMutation.mutateAsync({
            planId: activePlan.id,
            year,
            term,
            courseId,
            departmentId: courseData.departmentId,
          });
        }
        showAddCourseToast(optimisticCourse, year, term, courseId);
      } catch (error) {
        useToastStore.getState().addToast({ message: error instanceof Error ? `저장되지 않음: ${error.message}` : '과목이 저장되지 않았어요. 다시 시도해주세요.', type: 'warning', duration: 5000 });
        // Rollback: 그 학기에 아직 있는 과목만 빼고(이미 되돌린 과목은 그대로), 이 추가가 만든 학기는 비었으면 없앤다
        revertAddCourse(year, term, courseId, createdSemester);
        Sentry.captureException(error);
      }
    },
    [activePlan, focusedSemester, planCourseIds, addCourseToSemester, revertAddCourse, addCourseMutation, showAddCourseToast, isGuest]
  );

  const handleSemesterFocus = useCallback(
    (year: number, term: Term) => {
      toggleFocusedSemester(year, term);
    },
    [toggleFocusedSemester]
  );

  // Handle course status change (지난 학기 과목의 상태 칩: 상태와 성적을 함께 보낸다 — 성적 null = 지움, 없음 = 그대로)
  const handleStatusChange = useCallback(
    async (courseId: string, newStatus: 'planned' | 'enrolled' | 'completed' | 'failed', grade?: Grade | null) => {
      if (!activePlan) return;

      // Find which semester this course is in
      const semester = activePlan.semesters.find(s =>
        s.courses.some(c => c.id === courseId)
      );
      if (!semester) return;

      try {
        await updateStatusMutation.mutateAsync({
          planId: activePlan.id,
          year: semester.year,
          term: semester.term,
          courseId,
          status: newStatus,
          ...(grade !== undefined ? { grade } : {}),
        });
      } catch (error) {
        // 화면은 훅이 요청 전 상태(와 성적)로 되돌린다
        Sentry.captureException(error);
        useToastStore.getState().addToast({
          message: error instanceof Error ? `저장되지 않음: ${error.message}` : '과목 상태가 저장되지 않았어요. 다시 시도해주세요.',
          type: 'warning',
          duration: 5000,
        });
      }
    },
    [activePlan, updateStatusMutation]
  );

  // Remove a course from the plan wherever it is (catalog "✓ 추가됨")
  const handleRemoveFromPlan = useCallback(
    (courseId: string) => {
      const semester = activePlan?.semesters.find((s) => s.courses.some((c) => c.id === courseId));
      if (!semester) return;
      void handleRemoveCourse(semester.year, semester.term, courseId);
    },
    [activePlan, handleRemoveCourse]
  );

  // Loading state
  if (planLoading) {
    return (
      <div data-main-flush role="status" aria-label="계획을 불러오는 중" className="flex min-h-[400px] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" />
      </div>
    );
  }

  // Error state
  if (planError) {
    return (
      <div data-main-flush role="alert" className="flex min-h-[400px] flex-col items-center justify-center gap-4 px-5 text-center">
        <p className="m-0 text-[15px] font-medium text-negative-strong">계획을 불러오는데 실패했어요.</p>
        <Button size="lg" onClick={() => window.location.reload()}>다시 시도</Button>
      </div>
    );
  }

  // 저장된 학기가 있는가 — 내보내기 · 초기화를 보이는 조건 (1–4학년 기본 학기는 화면에만 있으므로 세지 않는다)
  const hasSemesters = Boolean(activePlan && activePlan.semesters.length > 0);
  const secondaryLabel = headerMajorType !== 'single' && secondaryDepartmentName
    ? `${headerMajorType === 'double' ? '복수전공' : '부전공'} ${secondaryDepartmentName}`
    : null;
  const headerCaption = departmentName ? (
    <>
      {departmentName}
      {secondaryLabel && <> · {secondaryLabel}</>} · {requirementYear}년 졸업 요건 기준
    </>
  ) : (
    <Link href="/profile" className="font-semibold text-accent underline-offset-2 hover:text-accent-hover hover:underline">
      학과를 설정해주세요
    </Link>
  );
  const mobileCaption = departmentName ? (
    <>
      {departmentName}
      {secondaryLabel && <> · {secondaryLabel}</>} · {requirementYear}년 요건 기준
    </>
  ) : (
    <Link href="/profile" className="font-semibold text-accent">
      학과를 설정해주세요
    </Link>
  );

  // 화면에 그릴 학기: 계획의 학기 + 계획에 없는 1–4학년 기본 학기(빈 학기). 저장은 바꾸지 않는다 —
  // 기본 학기는 과목이 처음 들어갈 때(과목 추가 · 이동) 저장된다. planStore 는 학기 배열을 제자리에서 바꾸기도 하므로
  // 배열 참조로 메모하지 않고 렌더마다 만든다(학기 12개 이하).
  const roadmapSemesters = withBaseSemesters(activePlan?.semesters ?? []);
  // 과목이 하나라도 있는가 — 없으면 로드맵 위에 시작 안내
  const hasCourses = roadmapSemesters.some((s) => s.courses.length > 0);
  // 모바일 보는 학기 고정: 계획을 처음 읽었을 때 기본 칸(수강중·예정이 있는 학기)으로 한 번 정하고,
  // 보던 학기가 화면에서 사라졌을 때(5·6학년 학기 삭제 · 초기화)만 다시 고른다. 과목 상태 변경으로는 바뀌지 않는다.
  // 아직 추가하지 않은 5·6학년 학기를 보던 중이면 그 학년이 화면의 학년 목록에서 사라졌을 때(그 학년의 마지막 학기 삭제 · 초기화) 다시 고른다.
  // (렌더 중 이전 값과 비교해 바로 고치는 방식 — 효과를 거치지 않아 잘못된 학기가 한 번도 그려지지 않는다)
  const planKeys = activePlan ? roadmapSemesters.map((s) => `${s.year}-${s.term}`).join(',') : null;
  if (activePlan && planKeys !== mobileViewPlanKeys) {
    setMobileViewPlanKeys(planKeys);
    const viewKey = mobileView && `${mobileView.year}-${mobileView.term}`;
    const viewWasInPlan = !!viewKey && (mobileViewPlanKeys ?? '').split(',').includes(viewKey);
    const viewInPlan = !!mobileView && roadmapSemesters.some((s) => sameSlot(s, mobileView));
    const viewYearShown = !!mobileView && getDisplayYears(roadmapSemesters).includes(mobileView.year);
    if (!mobileView || (viewWasInPlan && !viewInPlan) || !viewYearShown) {
      setMobileView(pickDefaultSlot(activePlan.semesters, currentSemester));
    }
  }
  // 모바일에서 보고 있는 학기: 선택된 학기 → 보는 칸 → (첫 렌더) 기본 칸.
  // 선택된 학기가 방금 사라졌으면(삭제 · 초기화 — 선택 해제 효과가 돌기 전 렌더) 보는 칸을 쓴다
  const focusedShown = !!focusedSemester && roadmapSemesters.some((s) => sameSlot(s, focusedSemester));
  const mobileSlot: SemesterSlot = focusedSemester && focusedShown
    ? { year: focusedSemester.year, term: focusedSemester.term }
    : mobileView ?? pickDefaultSlot(roadmapSemesters, currentSemester);

  const handleMobileViewChange = (slot: SemesterSlot) => {
    setMobileView(slot);
    const exists = roadmapSemesters.some((s) => sameSlot(s, slot));
    setFocusedSemester(exists ? slot : null);
  };

  const exportControl = (placement: 'header' | 'toolbar') => (
    <div ref={exportMenuRef} className="relative">
      <Button
        variant={placement === 'header' ? 'outline' : 'text'}
        onClick={() => {
          if (isGuest) {
            useToastStore.getState().addToast({
              message: '로그인 후 이용할 수 있는 기능이에요.',
              type: 'info',
              duration: 3000,
            });
            return;
          }
          setShowExportMenu(!showExportMenu);
        }}
        disabled={isExporting}
        aria-haspopup="menu"
        aria-expanded={showExportMenu}
        className={placement === 'header' ? 'h-[38px]' : 'h-11'}
      >
        {isExporting ? (
          <>
            <span aria-hidden="true" className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-ink" />
            내보내는 중...
          </>
        ) : (
          <>
            <Download aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
            내보내기
          </>
        )}
      </Button>
      {showExportMenu && (
        <div
          role="menu"
          aria-label="내보내기 형식"
          className={cn(
            'absolute z-50 min-w-[168px] rounded-[12px] border border-line bg-surface p-1 shadow-float',
            placement === 'header' ? 'top-full right-0 mt-1' : 'bottom-full left-0 mb-1'
          )}
        >
          <button
            type="button"
            role="menuitem"
            className="flex h-10 w-full items-center rounded-[8px] px-3 text-left text-[14px] font-medium text-ink hover:bg-fill max-md:h-11"
            onClick={() => { exportAsPng(); setShowExportMenu(false); }}
          >
            PNG 이미지
          </button>
          <button
            type="button"
            role="menuitem"
            className="flex h-10 w-full items-center rounded-[8px] px-3 text-left text-[14px] font-medium text-ink hover:bg-fill max-md:h-11"
            onClick={() => { exportAsPdf(); setShowExportMenu(false); }}
          >
            PDF 문서
          </button>
        </div>
      )}
    </div>
  );

  const resetButton = (placement: 'header' | 'toolbar') => (
    <Button
      variant="textDanger"
      onClick={() => setIsResetConfirmOpen(true)}
      isLoading={resetPlanMutation.isPending}
      {...focusTarget('reset-plan')}
      className={placement === 'header' ? 'h-[38px]' : 'h-11'}
    >
      초기화
    </Button>
  );

  // 고른 학기가 가득 찼는가 — 학기당 과목 수 제한은 서버(회원 계획)에만 있다
  const isFocusedSemesterFull =
    !isGuest &&
    (activePlan?.semesters.find((s) => sameSlot(s, focusedSemester))?.courses.length ?? 0) >= MAX_COURSES_PER_SEMESTER;

  const renderCatalog = (headerAction?: React.ReactNode, className?: string) => (
    <CourseCatalog
      planCourseIds={planCourseIds}
      onClickAdd={handleClickAdd}
      onRemove={handleRemoveFromPlan}
      focusedSemester={focusedSemester}
      isFocusedSemesterFull={isFocusedSemesterFull}
      isAddingCourse={addCourseMutation.isPending}
      headerAction={headerAction}
      className={className}
    />
  );

  const semesterHandlers = {
    onRemoveCourse: handleRemoveCourse,
    onDeleteSemester: handleDeleteSemester,
    onClearSemester: handleClearSemester,
    onStatusChange: handleStatusChange,
    currentSemester,
  };

  // 수강 중인 학기 드롭다운 (정해진 계획) — 데스크톱은 로드맵 도구 줄 오른쪽, 모바일은 학기 화면 위 한 줄(fill 면, 라벨 왼쪽 · 드롭다운 오른쪽)
  const currentSemesterControl = (placement: 'toolbar' | 'mobile') => shownCurrentSemester && (
    <div
      data-export-ignore
      className={cn(
        'flex min-w-0 items-center gap-2',
        placement === 'mobile' && 'justify-between rounded-[12px] bg-fill py-2 pr-2 pl-3'
      )}
    >
      <span id={currentSemesterLabelId} className="text-[13px] leading-[18px] font-semibold whitespace-nowrap text-ink-2">
        수강 중인 학기
      </span>
      <CurrentSemesterPicker
        value={shownCurrentSemester}
        choices={currentSemesterChoices(activePlan?.semesters ?? [], shownCurrentSemester)}
        onChange={(value) => void pickCurrentSemester(value, (next) => saveCurrentSemester(next, 'change'))}
        labelledBy={currentSemesterLabelId}
      />
    </div>
  );

  // 배너의 드롭다운 값: 고른 값 → 추정값 (계획의 과목 상태 · 입학년도 · 오늘)
  const bannerValue =
    bannerPick ??
    guessCurrentSemester({
      semesters: activePlan?.semesters ?? [],
      enrollmentYear: isGuest ? guestEnrollmentYear : myProfileQuery.data?.enrollmentYear,
    });

  return (
    // 학기 메뉴의 비우기·삭제 확인은 이 화면이 그린다 (SemesterConfirmContext)
    <SemesterConfirmContext.Provider value={setSemesterConfirm}>
      <div ref={exportRef} data-main-flush data-planner-root className="flex min-w-0 flex-col bg-surface">
        {/* ── Main: 머리(제목 줄 + 졸업 요약) · Mobile: 요약 면만 (화면 제목은 셸의 상단바가 그린다) ──
            화면을 돌려 레이아웃이 바뀌어도 요약(과 열어 둔 요건 편집 대화상자)이 다시 만들어지지 않도록
            같은 header 안 같은 자리에 두고, 모바일에서는 header 상자만 없앤다(display: contents). */}
        <header
          className={
            useDesktopLayout ? 'flex flex-col gap-6 border-b border-line bg-surface px-8 pt-[22px] pb-[26px]' : 'contents'
          }
        >
          {useDesktopLayout && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <h1 className="m-0 text-[20px] leading-7 font-bold tracking-[-0.02em] text-ink">수강 계획</h1>
                <p className="m-0 text-[14px] leading-5 text-ink-2">{headerCaption}</p>
              </div>
              {hasSemesters && (
                <div data-export-ignore className="flex flex-wrap items-center gap-1.5">
                  {exportControl('header')}
                  {resetButton('header')}
                </div>
              )}
            </div>
          )}
          <RequirementsSummary
            layout={useDesktopLayout ? 'desktop' : 'mobile'}
            caption={useDesktopLayout ? undefined : mobileCaption}
          />
        </header>

        {/* 수강 중인 학기를 아직 고르지 않은 계획: 본문 맨 위 배너 (회원은 입학년도를 읽은 뒤에 그린다) */}
        {showCurrentSemesterBanner && enrollmentYearReady && (
          <div data-export-ignore className={useDesktopLayout ? 'px-7 pt-[22px]' : 'px-4 pt-3'}>
            <CurrentSemesterBanner
              value={bannerValue}
              choices={currentSemesterChoices(activePlan?.semesters ?? [], bannerValue)}
              onChange={setBannerPick}
              onStart={() => void handleStartCurrentSemester(bannerValue)}
              starting={startingCurrentSemester}
            />
          </div>
        )}

        {/* Drag and Drop Context */}
        {activePlan && (
          <DndContext
            sensors={sensors}
            collisionDetection={smartCollision}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            {useDesktopLayout ? (
              // ≥1024: 로드맵 | 과목 리스트(오른쪽, 위에 붙음) · 768–1023: 과목 리스트(고정 높이)가 위, 로드맵이 아래
              <div className="flex min-w-0 flex-col lg:flex-row lg:items-stretch">
                <PlannerRoadmap
                  ref={semesterGridRef}
                  semesters={roadmapSemesters}
                  focusedSemester={focusedSemester}
                  yearFilter={effectiveYearFilter}
                  onYearFilterChange={setSemesterYearFilter}
                  onFocusSemester={handleSemesterFocus}
                  onAddSlot={handleAddSlot}
                  onAddSemester={handleAddSemester}
                  currentSemesterControl={currentSemesterControl('toolbar')}
                  emptyNotice={!hasCourses && (
                    <p data-export-ignore className="m-0 text-[14px] leading-5 text-ink-2">
                      학기를 선택하고 과목 옆 +를 누르거나, 과목을 학기로 끌어다 놓아 계획을 시작하세요.
                    </p>
                  )}
                  {...semesterHandlers}
                />

                {/* Course Catalog */}
                <aside
                  ref={courseCatalogRef}
                  data-export-ignore
                  aria-label="과목 리스트"
                  style={{ scrollMarginTop: '72px' }}
                  className={cn(
                    'order-first flex h-[560px] min-w-0 flex-col border-b border-line bg-surface px-8 pt-5 pb-5',
                    'lg:order-none lg:h-auto lg:w-[clamp(280px,22%,360px)] lg:shrink-0 lg:border-b-0 lg:border-l lg:px-0 lg:py-0',
                    isExporting && 'hidden'
                  )}
                >
                  <div className="flex min-h-0 flex-1 flex-col lg:sticky lg:top-0 lg:max-h-dvh lg:px-5 lg:pt-[22px] lg:pb-8">
                    {renderCatalog(undefined, 'min-h-0 flex-1')}
                  </div>
                </aside>
              </div>
            ) : (
              <>
                {currentSemester && <div className="px-4 pt-3">{currentSemesterControl('mobile')}</div>}
                {mobileShowAll ? (
                  <MobileAllSemesters
                    ref={semesterGridRef}
                    semesters={roadmapSemesters}
                    focusedSemester={focusedSemester}
                    onPickSemester={(slot) => {
                      setMobileView(slot);
                      setFocusedSemester(slot);
                      setMobileShowAll(false);
                    }}
                    onAddSemester={handleAddSemester}
                    {...semesterHandlers}
                  />
                ) : (
                  <MobileSemesterView
                    ref={semesterGridRef}
                    semesters={roadmapSemesters}
                    view={mobileSlot}
                    onViewChange={handleMobileViewChange}
                    catalogTriggerRef={catalogSheetTriggerRef}
                    onOpenCatalog={() => {
                      setFocusedSemester(mobileSlot);
                      setIsCatalogSheetOpen(true);
                    }}
                    onAddSlot={handleAddSlot}
                    {...semesterHandlers}
                  />
                )}

                {/* 화면 도구: 전체 학기 ↔ 학기별 보기(기본 학기가 늘 있으므로 늘) · 내보내기 · 초기화(저장된 학기가 있을 때) */}
                <div data-export-ignore className="flex flex-wrap items-center justify-between gap-x-2 border-t border-line px-2 py-1">
                  <Button variant="text" onClick={() => setMobileShowAll(!mobileShowAll)} className="h-11 text-accent">
                    {mobileShowAll ? '학기별로 보기' : '전체 학기 보기'}
                  </Button>
                  {hasSemesters && (
                    <div className="flex items-center gap-1">
                      {exportControl('toolbar')}
                      {resetButton('toolbar')}
                    </div>
                  )}
                </div>

                {/* Course Catalog bottom sheet */}
                {isCatalogSheetShown && (
                  <>
                    <div
                      aria-hidden="true"
                      onClick={() => setIsCatalogSheetOpen(false)}
                      className={cn(
                        'fixed inset-0 z-50 bg-ink/40 transition-opacity duration-200 ease-out',
                        activeDragData && 'opacity-0'
                      )}
                    />
                    <div
                      ref={courseCatalogRef}
                      role="dialog"
                      aria-modal="true"
                      aria-label="과목 리스트"
                      tabIndex={-1}
                      className="fixed inset-x-0 bottom-0 z-50 flex h-[85dvh] flex-col rounded-t-[16px] border-t border-line bg-surface px-4 pt-4 pb-[max(16px,env(safe-area-inset-bottom))] shadow-float outline-none"
                    >
                      {renderCatalog(
                        <Button variant="text" onClick={() => setIsCatalogSheetOpen(false)} className="-my-2 -mr-2 h-11">
                          닫기
                        </Button>,
                        'h-full'
                      )}
                    </div>
                  </>
                )}
              </>
            )}
            <DragOverlay>
              {activeDragData ? (
                <div className="pointer-events-none h-full w-full">
                  <CourseCard
                    course={activeDragData.course as Record<string, unknown> & { code: string; name: string; credits: number }}
                    variant={activeDragData.type === 'semester' && useDesktopLayout ? 'block' : 'row'}
                    floating
                  />
                </div>
              ) : null}
            </DragOverlay>
          </DndContext>
        )}

        {/* Add Semester Dialog */}
        {activePlan && (
          <AddSemesterDialog
            isOpen={isAddSemesterOpen}
            onClose={() => setIsAddSemesterOpen(false)}
            onAdd={handleAddSemesterSubmit}
            existingSemesters={activePlan.semesters.map(s => ({ year: s.year, term: s.term }))}
            years={ADDABLE_YEARS}
            isLoading={addSemesterMutation.isPending}
            initialSemester={addSemesterInitial}
          />
        )}

        {/* 학기 비우기·삭제 확인 */}
        {semesterConfirm && (
          <ConfirmDialog
            idPrefix="semester-confirm"
            {...getSemesterConfirmText(semesterConfirm.action, semesterConfirm.title, semesterConfirm.courseCount)}
            // 연 버튼을 쓸 수 없을 때(화면을 돌려 배치가 바뀜 · 확정으로 사라짐): 같은 학기의 조작 → (삭제 뒤) 그 자리의 빈 칸 '추가' 등
            fallbackFocus={semesterFocusFallbacks(semesterConfirm.action, semesterConfirm.slot, 'cancel')}
            confirmFallbackFocus={semesterFocusFallbacks(semesterConfirm.action, semesterConfirm.slot, 'confirm')}
            onCancel={() => setSemesterConfirm(null)}
            onConfirm={() => {
              const { slot, action } = semesterConfirm;
              setSemesterConfirm(null);
              if (action === 'clear') void handleClearSemester(slot.year, slot.term);
              else void handleDeleteSemester(slot.year, slot.term);
            }}
          />
        )}

        {/* 계획 초기화 확인 */}
        {isResetConfirmOpen && (
          <ConfirmDialog
            idPrefix="reset-plan"
            title="계획을 초기화할까요?"
            description="모든 학기와 과목이 삭제돼요."
            confirmLabel="초기화"
            onConfirm={handleResetPlan}
            onCancel={() => setIsResetConfirmOpen(false)}
            // 초기화하면 저장된 학기가 없어져 '초기화' 버튼도 사라진다 → (모바일 학기 화면) 보이는 학기의 '과목 추가' → '학기 추가'
            fallbackFocus={[focusSelector('reset-plan'), focusSelector('semester-add-course'), focusSelector('add-semester')]}
            isLoading={resetPlanMutation.isPending}
          />
        )}
      </div>
    </SemesterConfirmContext.Provider>
  );
}

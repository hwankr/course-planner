'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useSession, signOut } from 'next-auth/react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  FIELD_ERROR,
  Input,
  PageHeader,
  SearchableSelect,
  Select,
  fieldHelperClass,
} from '@/components/ui';
import { ActionConfirmDialog } from '@/components/features/ActionConfirmDialog';
import type { ApiResponse, MajorType } from '@/types';
import { DEFAULT_CURRICULUM_YEAR } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { useGuestStore } from '@/stores/guestStore';
import { useGuestProfileStore } from '@/stores/guestProfileStore';
import { useGuestPlanStore } from '@/stores/guestPlanStore';
import { useGuestCourseStore } from '@/stores/guestCourseStore';
import { useGuestGraduationStore } from '@/stores/guestGraduationStore';
import { syncGuestRequirementToProfile } from '@/hooks/useGraduationRequirements';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, CircleAlert, Lock } from 'lucide-react';
import * as Sentry from '@sentry/nextjs';
import { DangerRow, InfoRow, ProfileListPanel, ProfilePanel } from './_components/ProfileParts';

// v2 Profile 아트보드: 머리 → [왼쪽 열 flex 3 1 560: 기본 정보 · 전공 설정 | 오른쪽 열 flex 2 1 400: 계정 정보 · 계정 관리].
// 폭이 모자라면 두 열이 위아래로 쌓인다(모바일은 같은 패널을 한 열로, 간격 12).

interface Department {
  _id: string;
  code: string;
  name: string;
}

interface UserProfile {
  id: string;
  email: string;
  name: string;
  department: Department | null;
  enrollmentYear: number | null;
  role: string;
  image?: string;
  majorType?: MajorType;
  secondaryDepartment?: Department | null;
  curriculumYear?: number;
}

interface ProfileForm {
  name: string;
  enrollmentYear: string;
  department: string;
  majorType: MajorType;
  secondaryDepartment: string;
  curriculumYear: string;
}

const CURRICULUM_YEARS = ['2025', '2026'];

// 기존 입력(min 2000, max 2030) 및 PATCH /api/users/me 검증 범위와 동일
const ENROLLMENT_YEARS = Array.from({ length: 2030 - 2000 + 1 }, (_, i) => String(2030 - i));

const MAJOR_TYPE_OPTIONS: { value: MajorType; label: string; description: string }[] = [
  { value: 'single', label: '단일전공', description: '주전공 하나만 이수' },
  { value: 'double', label: '복수전공', description: '두 번째 전공의 요건을 함께 추적' },
  { value: 'minor', label: '부전공', description: '부전공 요건을 함께 추적' },
];

const RESET_CONFIRM = {
  title: '정말로 모든 데이터를 초기화하시겠습니까?',
  description: '프로필, 수강계획, 커스텀 과목, 졸업요건 등 모든 데이터가 삭제됩니다. 이 작업은 되돌릴 수 없습니다.',
};

const DELETE_CONFIRM = {
  title: '정말로 회원 탈퇴하시겠습니까?',
  description: '모든 수강 계획, 커스텀 과목 등 계정과 관련된 모든 데이터가 영구적으로 삭제됩니다. 이 작업은 되돌릴 수 없습니다.',
};

/** 상태 글자 13/18 600 (Profile 저장 옆 상태) */
const STATUS_TEXT = 'text-[13px] leading-[18px] font-semibold';

function isSameBasic(a: ProfileForm, b: ProfileForm) {
  return (
    a.name === b.name &&
    a.enrollmentYear === b.enrollmentYear &&
    a.department === b.department &&
    a.curriculumYear === b.curriculumYear
  );
}

/** 단일전공이면 두 번째 학과는 저장되지 않으므로 비교에서 제외한다. */
function isSameMajor(a: ProfileForm, b: ProfileForm) {
  return (
    a.majorType === b.majorType &&
    (a.majorType === 'single' || a.secondaryDepartment === b.secondaryDepartment)
  );
}

type SaveSection = 'basic' | 'major';

/** 저장 영역별 입력 칸 — 한 영역만 저장할 때 다른 영역에 입력해 둔 값을 지키는 데 쓴다 */
const SECTION_FIELDS: Record<SaveSection, readonly (keyof ProfileForm)[]> = {
  basic: ['name', 'enrollmentYear', 'department', 'curriculumYear'],
  major: ['majorType', 'secondaryDepartment'],
};

/** 그 영역 칸만 뽑는다. only 를 주면 그 조건에 맞는 칸만 */
function pickSection(form: ProfileForm, section: SaveSection, only?: (field: keyof ProfileForm) => boolean) {
  const fields = SECTION_FIELDS[section].filter((field) => !only || only(field));
  return Object.fromEntries(fields.map((field) => [field, form[field]])) as Partial<ProfileForm>;
}

/**
 * 회원 저장은 끝에 세션을 새로 고친다(updateSession). 새로 고치는 동안 세션 상태가 'loading' 이 되어
 * OnboardingGuard 가 '불러오는 중'을 그리므로 이 화면이 내려갔다가 다시 마운트된다.
 * 저장 결과 문구와 포커스 자리를 다시 마운트된 화면에 넘겨, 저장 뒤 포커스가 body 로 떨어지지 않게 한다.
 * 저장하지 않은 영역에 입력해 둔 값(unsaved · draft)도 함께 넘긴다 — 전공만 저장했을 때 고치던 이름이 사라지지 않게.
 */
let pendingSaveFeedback: {
  section: SaveSection;
  focusId: string | null;
  at: number;
  unsaved: SaveSection | null;
  draft: Partial<ProfileForm>;
} | null = null;

function takeSaveFeedback() {
  const feedback = pendingSaveFeedback;
  pendingSaveFeedback = null;
  return feedback && Date.now() - feedback.at < 15_000 ? feedback : null;
}

/** 저장 버튼 id (다시 마운트된 뒤 포커스를 돌려줄 자리) */
const SAVE_BUTTON_ID: Record<SaveSection, string> = { basic: 'p-save', major: 'p-major-save' };

/** 저장 실패 알림 (폼 안 role="alert") */
function SaveErrorAlert({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className={cn('m-0 inline-flex items-start gap-1.5 text-negative-strong', STATUS_TEXT)}>
      <CircleAlert aria-hidden="true" className="mt-px h-4 w-4 shrink-0" strokeWidth={2} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export default function ProfilePage() {
  const { data: session, update: updateSession } = useSession();
  const isGuest = useGuestStore((s) => s.isGuest);
  const guestProfile = useGuestProfileStore();
  const router = useRouter();
  const clearAllGuestData = useGuestStore((s) => s.clearAllGuestData);
  const clearAllPlans = useGuestPlanStore((s) => s.clearAll);
  const clearAllCourses = useGuestCourseStore((s) => s.clearAll);
  const resetGraduation = useGuestGraduationStore((s) => s.reset);
  const queryClient = useQueryClient();
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // 열린 확인 대화상자 (계정 초기화 · 회원 탈퇴) — 화면이 한 자리에서 그린다
  const [confirmAction, setConfirmAction] = useState<'reset' | 'delete' | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [validationAttempted, setValidationAttempted] = useState(false);
  // 마지막 저장을 요청한 영역 — 상태 문구를 해당 영역에만 표시
  const [saveSection, setSaveSection] = useState<SaveSection | null>(null);
  const [formData, setFormData] = useState<ProfileForm>({
    name: '',
    enrollmentYear: '',
    department: '',
    majorType: 'single',
    secondaryDepartment: '',
    curriculumYear: String(DEFAULT_CURRICULUM_YEAR),
  });
  const nameInputRef = useRef<HTMLInputElement>(null);
  const yearSelectRef = useRef<HTMLSelectElement>(null);
  const majorGroupRef = useRef<HTMLDivElement>(null);
  // '변경 저장'으로 전공 설정을 저장하면 그 버튼이 사라진다 — 포커스가 버튼에 있었으면 고른 전공 유형으로 옮긴다
  const majorSaveFocusRef = useRef(false);
  const majorSaveButtonRef = useRef<HTMLButtonElement>(null);
  // 저장 요청 영역(비동기 onSuccess 에서 읽음) · 마운트 여부 · 다시 마운트된 뒤 돌려줄 포커스 자리
  const saveSectionRef = useRef<SaveSection | null>(null);
  const mountedRef = useRef(false);
  const [restoreFocusId, setRestoreFocusId] = useState<string | null>(null);
  // 한 영역만 저장할 때 나머지 영역의 입력을 지킨다:
  // unsavedSectionRef 는 마지막 저장이 보내지 않은 영역, formDataRef 는 지금 입력값, syncedSavedRef 는 폼에 마지막으로 반영한 저장값,
  // restoredDraftRef 는 다시 마운트되기 전 화면이 넘겨준 입력값이다.
  const unsavedSectionRef = useRef<SaveSection | null>(null);
  const formDataRef = useRef(formData);
  const syncedSavedRef = useRef<ProfileForm | null>(null);
  const restoredDraftRef = useRef<Partial<ProfileForm> | null>(null);

  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  /** 저장을 시작한다. unsaved 는 이번 저장이 보내지 않는 영역(없으면 null) */
  const markSaveSection = (section: SaveSection, unsaved: SaveSection | null) => {
    saveSectionRef.current = section;
    unsavedSectionRef.current = unsaved;
    setSaveSection(section);
  };

  // 세션 갱신으로 다시 마운트됐으면 직전 저장 결과('저장되었습니다')와 포커스 자리, 저장하지 않은 영역의 입력을 이어받는다
  useEffect(() => {
    mountedRef.current = true;
    const feedback = takeSaveFeedback();
    if (feedback) {
      saveSectionRef.current = feedback.section;
      unsavedSectionRef.current = feedback.unsaved;
      restoredDraftRef.current = feedback.draft;
      setSaveSection(feedback.section);
      setJustSaved(true);
      setRestoreFocusId(feedback.focusId);
    }
    return () => {
      mountedRef.current = false;
      // 세션 갱신으로 내려가는 중이면 그사이 입력까지 담아 넘긴다
      const unsaved = unsavedSectionRef.current;
      if (pendingSaveFeedback && unsaved) pendingSaveFeedback.draft = pickSection(formDataRef.current, unsaved);
    };
  }, []);

  const handleDeleteAccount = async () => {
    setIsDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch('/api/users/me', { method: 'DELETE' });
      const result = await res.json();
      if (!result.success) {
        throw new Error(result.error || '계정 삭제에 실패했습니다.');
      }
      await signOut({ callbackUrl: '/' });
    } catch (error) {
      Sentry.captureException(error);
      setDeleteError('계정 삭제에 실패했습니다. 다시 시도해주세요.');
      setIsDeleting(false);
    }
  };

  const handleResetGuestData = () => {
    setConfirmAction(null);

    // Reset in-memory Zustand state
    guestProfile.reset();
    clearAllPlans();
    clearAllCourses();
    resetGraduation();

    // Clear localStorage as safety net
    clearAllGuestData();

    // Navigate to home
    router.push('/');
  };

  // Fetch current user profile
  const { data: userProfile, isLoading: isLoadingProfile, isError: isProfileError, isFetching: isFetchingProfile, refetch: refetchProfile } = useQuery<UserProfile>({
    queryKey: ['user', 'me'],
    queryFn: async () => {
      const res = await fetch('/api/users/me');
      const result: ApiResponse<UserProfile> = await res.json();
      if (!result.success || !result.data) throw new Error(result.error || '사용자 정보를 불러올 수 없습니다.');
      return result.data;
    },
    enabled: !!session,
  });

  // Fetch departments for dropdown
  const { data: departments = [], isError: isDepartmentsError, isFetching: isFetchingDepartments, refetch: refetchDepartments } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: async () => {
      const res = await fetch('/api/departments');
      const result: ApiResponse<Department[]> = await res.json();
      if (!result.success || !result.data) throw new Error(result.error || '학과 정보를 불러올 수 없습니다.');
      return result.data;
    },
  });

  const departmentOptions = useMemo(() =>
    departments.map((dept) => ({
      value: dept._id,
      label: dept.name,
    })),
    [departments]
  );

  // 저장된 값 (회원: 서버 프로필, 비회원: guestProfileStore) — 폼 초기값이자 변경 여부 기준
  const savedForm = useMemo<ProfileForm | null>(() => {
    if (isGuest) {
      return {
        name: guestProfile.name || '',
        enrollmentYear: guestProfile.enrollmentYear?.toString() || '',
        department: guestProfile.departmentId || '',
        majorType: guestProfile.majorType || 'single',
        secondaryDepartment: guestProfile.secondaryDepartmentId || '',
        curriculumYear: guestProfile.curriculumYear?.toString() || String(DEFAULT_CURRICULUM_YEAR),
      };
    }
    if (userProfile) {
      return {
        name: userProfile.name || '',
        enrollmentYear: userProfile.enrollmentYear?.toString() || '',
        department: userProfile.department?._id || '',
        majorType: userProfile.majorType || 'single',
        secondaryDepartment: userProfile.secondaryDepartment?._id || '',
        curriculumYear: userProfile.curriculumYear?.toString() || String(DEFAULT_CURRICULUM_YEAR),
      };
    }
    return null;
  }, [isGuest, userProfile, guestProfile.name, guestProfile.enrollmentYear, guestProfile.departmentId, guestProfile.majorType, guestProfile.secondaryDepartmentId, guestProfile.curriculumYear]);

  // Pre-populate form when the saved profile loads or changes.
  // 저장값이 바뀌어도, 마지막 저장이 보내지 않은 영역에서 사용자가 고쳐 둔 칸은 그대로 둔다
  // (전공 설정만 저장했는데 고치던 이름이 이전 값으로 돌아가지 않게).
  useEffect(() => {
    if (!savedForm) return;
    const previous = syncedSavedRef.current;
    if (previous === savedForm) return;
    syncedSavedRef.current = savedForm;
    const unsaved = unsavedSectionRef.current;
    const restored = restoredDraftRef.current;
    restoredDraftRef.current = null;
    setFormData((form) => {
      // 처음 채울 때: 저장값 (+ 다시 마운트되기 전 화면이 넘겨준 입력)
      if (!previous) return { ...savedForm, ...restored };
      if (!unsaved) return savedForm;
      return { ...savedForm, ...pickSection(form, unsaved, (field) => form[field] !== previous[field]) };
    });
  }, [savedForm]);

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: async (data: { name?: string; department?: string; enrollmentYear?: number; curriculumYear?: number; majorType?: MajorType; secondaryDepartment?: string | null }) => {
      const res = await fetch('/api/users/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const result: ApiResponse<UserProfile> = await res.json();
      if (!result.success) throw new Error(result.error);
      return result.data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['user', 'me'] });
      await queryClient.invalidateQueries({ queryKey: ['courses'] });
      await queryClient.invalidateQueries({ queryKey: ['graduation-requirement'] });
      // 세션 갱신 중 화면이 다시 마운트될 수 있다 — 결과 문구와 포커스 자리(화면 안에 있을 때만)를 넘겨 둔다
      const section = saveSectionRef.current ?? 'basic';
      const active = document.activeElement;
      const focusId = active instanceof HTMLElement && active.closest('main')
        ? active.id || SAVE_BUTTON_ID[section]
        : null;
      const unsaved = unsavedSectionRef.current;
      pendingSaveFeedback = {
        section,
        focusId,
        at: Date.now(),
        unsaved,
        draft: unsaved ? pickSection(formDataRef.current, unsaved) : {},
      };
      // Refresh NextAuth session to update JWT with new department/curriculumYear
      await updateSession();
      // 다시 마운트되지 않았으면(세션 갱신을 건너뜀) 이 화면에서 바로 알린다
      if (mountedRef.current) {
        pendingSaveFeedback = null;
        setJustSaved(true);
      }
    },
  });

  const updateForm = (patch: Partial<ProfileForm>) => {
    setJustSaved(false);
    if (updateMutation.isError) updateMutation.reset();
    setFormData((prev) => ({ ...prev, ...patch }));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    updateForm({ [e.target.name]: e.target.value } as Partial<ProfileForm>);
  };

  const handleMajorTypeChange = (majorType: MajorType) => {
    if (majorType === formData.majorType) return;
    updateForm({ majorType, secondaryDepartment: '' });
  };

  /** 필수 입력(이름 · 입학년도)을 확인한다. 빠졌으면 첫 문제 칸으로 포커스를 옮긴다. */
  const validateRequired = () => {
    setValidationAttempted(true);
    if (!formData.name.trim()) {
      nameInputRef.current?.focus();
      return false;
    }
    if (!formData.enrollmentYear) {
      yearSelectRef.current?.focus();
      return false;
    }
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isFormDisabled || isSaving) return;
    if (!validateRequired()) return;
    // 회원 기본 정보 저장은 전공 설정까지 함께 보낸다. 비회원은 기본 정보만 저장하므로 고치던 전공 설정은 남겨 둔다
    markSaveSection('basic', isGuest ? 'major' : null);
    if (isGuest) {
      // 비회원 기본 정보 저장은 전공 설정을 포함하지 않는다
      guestProfile.setProfile({
        name: formData.name.trim(),
        enrollmentYear: parseInt(formData.enrollmentYear, 10),
        curriculumYear: formData.curriculumYear ? parseInt(formData.curriculumYear, 10) : undefined,
        departmentId: formData.department || undefined,
        departmentName: departments.find((d) => d._id === formData.department)?.name || undefined,
      });
      queryClient.invalidateQueries({ queryKey: ['courses'] });
      setJustSaved(true);
      return;
    }

    const updateData: { name?: string; department?: string; enrollmentYear?: number; curriculumYear?: number; majorType?: MajorType; secondaryDepartment?: string | null } = {};

    updateData.name = formData.name.trim();
    if (formData.department) updateData.department = formData.department;
    updateData.enrollmentYear = parseInt(formData.enrollmentYear, 10);
    if (formData.curriculumYear) updateData.curriculumYear = parseInt(formData.curriculumYear, 10);
    updateData.majorType = formData.majorType;
    updateData.secondaryDepartment = formData.majorType !== 'single' && formData.secondaryDepartment ? formData.secondaryDepartment : null;

    updateMutation.mutate(updateData);
  };

  // 전공 설정 전용 저장 — majorType/두 번째 전공만 저장한다
  const handleSaveMajor = () => {
    if (isFormDisabled || isSaving) return;
    if (!validateRequired()) return;
    if (updateMutation.isError) updateMutation.reset();
    // 기본 정보는 보내지 않는다 — 고치던 이름 · 학과 등은 남겨 둔다
    markSaveSection('major', 'basic');
    majorSaveFocusRef.current = document.activeElement === majorSaveButtonRef.current;
    if (isGuest) {
      const secondaryDepartmentId = formData.majorType !== 'single' && formData.secondaryDepartment ? formData.secondaryDepartment : undefined;
      const previous = {
        departmentId: guestProfile.departmentId,
        secondaryDepartmentId: guestProfile.secondaryDepartmentId,
      };
      guestProfile.setProfile({
        majorType: formData.majorType,
        secondaryDepartmentId,
        secondaryDepartmentName: secondaryDepartmentId
          ? departments.find((d) => d._id === secondaryDepartmentId)?.name || undefined
          : undefined,
      });
      // 저장해 둔 졸업 요건의 전공 유형 · 두 번째 전공 기준도 맞춘다 (회원은 서버가 한다)
      void syncGuestRequirementToProfile(previous, {
        majorType: formData.majorType,
        departmentId: guestProfile.departmentId,
        secondaryDepartmentId: secondaryDepartmentId ?? null,
      });
      setJustSaved(true);
      return;
    }

    const updateData: { majorType?: MajorType; secondaryDepartment?: string | null } = {
      majorType: formData.majorType,
      secondaryDepartment: formData.majorType !== 'single' && formData.secondaryDepartment ? formData.secondaryDepartment : null,
    };
    updateMutation.mutate(updateData);
  };

  const isBasicDirty = savedForm != null && !isSameBasic(formData, savedForm);
  const isMajorDirty = savedForm != null && !isSameMajor(formData, savedForm);
  // 회원 기본 정보 저장은 전공 설정까지 함께 보낸다
  const isDirty = isGuest ? isBasicDirty : isBasicDirty || isMajorDirty;
  const isSaving = !isGuest && updateMutation.isPending;
  const isFormDisabled = !isGuest && (isLoadingProfile || isProfileError || !userProfile || !savedForm);
  const nameError = validationAttempted && !formData.name.trim() ? '이름을 입력해주세요.' : undefined;
  const yearError = validationAttempted && !formData.enrollmentYear ? '입학년도를 선택해주세요.' : undefined;
  const saveError = !isGuest && updateMutation.isError
    ? updateMutation.error?.message || '저장에 실패했습니다.'
    : null;
  const secondaryLabel = formData.majorType === 'double' ? '복수전공 학과' : '부전공 학과';
  const primaryDepartmentName = departments.find((d) => d._id === formData.department)?.name;
  const showMajorSave = isMajorDirty || (!!saveError && saveSection === 'major');

  // '변경 저장'이 저장으로 사라졌는데 포커스가 그 버튼에 있었다면(이제 body) 고른 전공 유형 라디오로 옮긴다
  useEffect(() => {
    if (!majorSaveFocusRef.current || showMajorSave || isSaving) return;
    majorSaveFocusRef.current = false;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    majorGroupRef.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
  }, [showMajorSave, isSaving]);

  // 다시 마운트된 뒤: 저장할 때 포커스가 있던 자리로 (사라진 '변경 저장'이면 고른 전공 유형으로)
  useEffect(() => {
    if (!restoreFocusId || isFormDisabled) return;
    setRestoreFocusId(null);
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const target =
      document.getElementById(restoreFocusId) ??
      majorGroupRef.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked');
    target?.focus();
  }, [restoreFocusId, isFormDisabled]);

  let statusText = '';
  let statusClass = 'text-ink-2';
  if (justSaved && saveSection === 'basic' && !isDirty) {
    statusText = '저장되었습니다';
    statusClass = 'text-positive';
  } else if (isDirty) {
    statusText = '저장되지 않은 변경이 있어요';
  }
  const basicError = saveError && saveSection === 'basic' ? saveError : null;
  if (basicError) statusText = '';

  let majorStatusText = '';
  let majorStatusClass = 'text-ink-2';
  if (isMajorDirty) {
    majorStatusText = '전공 설정이 아직 저장되지 않았어요';
  } else if (justSaved && saveSection === 'major') {
    majorStatusText = '저장되었습니다';
    majorStatusClass = 'text-positive';
  }
  const majorError = saveError && saveSection === 'major' ? saveError : null;
  if (majorError) majorStatusText = '';

  return (
    <div className="flex flex-col gap-3 md:gap-5">
      <PageHeader
        title="프로필"
        description="프로필을 설정하면 과목 리스트가 학과별로 필터됩니다."
        className="pb-0 max-md:px-1"
      />

      <div className="flex max-w-[1600px] flex-wrap items-start gap-3 md:gap-5">
        {/* 왼쪽 열: 기본 정보 · 전공 설정 (한 폼 — Enter 는 기본 정보 저장) */}
        {isFormDisabled ? (
          <div className="flex min-w-0 flex-[3_1_560px] flex-col gap-3 md:gap-5">
            <ProfilePanel id="basic-title" title="기본 정보">
              <div className="mt-4 flex flex-col items-start gap-6 md:mt-[18px]">
                {isProfileError ? (
                  <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className="m-0 text-[15px] leading-[23px] text-negative-strong">프로필을 불러오지 못했습니다.</p>
                    <Button
                      variant="textPrimary"
                      onClick={() => refetchProfile()}
                      disabled={isFetchingProfile}
                      className="max-md:h-11"
                    >
                      {isFetchingProfile ? '다시 불러오는 중...' : '다시 시도'}
                    </Button>
                  </div>
                ) : (
                  <p role="status" className="m-0 text-[15px] leading-[23px] text-ink-2">
                    프로필을 불러오는 중...
                  </p>
                )}
                <Button size="lg" disabled>
                  저장
                </Button>
              </div>
            </ProfilePanel>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex min-w-0 flex-[3_1_560px] flex-col gap-3 md:gap-5"
          >
            {isDepartmentsError && (
              <div
                role="alert"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] bg-negative-tint px-3.5 py-2"
              >
                <p className="m-0 text-[14px] leading-[21px] text-negative-strong">
                  학과 목록을 불러오지 못했습니다. 다시 불러온 뒤 학과를 선택해주세요.
                </p>
                <Button
                  type="button"
                  variant="text"
                  onClick={() => refetchDepartments()}
                  disabled={isFetchingDepartments}
                  className="text-negative-strong hover:bg-surface max-md:h-11"
                >
                  {isFetchingDepartments ? '다시 불러오는 중...' : '다시 시도'}
                </Button>
              </div>
            )}

            <ProfilePanel id="basic-title" title="기본 정보">
              <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-x-6 gap-y-4 md:mt-[18px] md:gap-y-[18px]">
                {!isGuest && (
                  <div className="min-w-0">
                    <Input
                      id="p-email"
                      type="email"
                      label="이메일"
                      value={userProfile?.email || session?.user?.email || ''}
                      readOnly
                      aria-describedby="p-email-desc"
                    />
                    {/* 로그인 제공자 정보는 세션에 없어 계정 종류를 추정해 쓰지 않는다 */}
                    <p id="p-email-desc" className={cn(fieldHelperClass(), 'flex items-center gap-[5px]')}>
                      <Lock aria-hidden="true" className="h-[13px] w-[13px] shrink-0" strokeWidth={2} />
                      로그인 계정 · 변경 불가
                    </p>
                  </div>
                )}
                <Input
                  ref={nameInputRef}
                  id="p-name"
                  name="name"
                  label="이름"
                  value={formData.name}
                  onChange={handleChange}
                  placeholder="이름"
                  autoComplete="name"
                  required
                  error={nameError}
                  wrapperClassName="min-w-0"
                />
                <div className="min-w-0">
                  <Select
                    ref={yearSelectRef}
                    id="p-year"
                    name="enrollmentYear"
                    label="입학년도"
                    required
                    aria-invalid={yearError ? true : undefined}
                    aria-describedby={yearError ? 'p-year-error' : undefined}
                    value={formData.enrollmentYear}
                    onChange={handleChange}
                    className={cn('w-full', yearError && FIELD_ERROR)}
                  >
                    <option value="">입학년도 선택</option>
                    {ENROLLMENT_YEARS.map((year) => (
                      <option key={year} value={year}>
                        {year}년
                      </option>
                    ))}
                  </Select>
                  {yearError && (
                    <p id="p-year-error" className={fieldHelperClass(true)}>
                      {yearError}
                    </p>
                  )}
                </div>
                <div className="min-w-0">
                  <Select
                    id="p-curriculum"
                    name="curriculumYear"
                    label="커리큘럼 연도"
                    aria-describedby="p-curriculum-desc"
                    value={formData.curriculumYear}
                    onChange={handleChange}
                    className="w-full"
                  >
                    {CURRICULUM_YEARS.map((year) => (
                      <option key={year} value={year}>
                        {year}년
                      </option>
                    ))}
                  </Select>
                  <p id="p-curriculum-desc" className={fieldHelperClass()}>
                    과목 리스트에 표시될 커리큘럼 연도를 선택합니다
                  </p>
                </div>
                <SearchableSelect
                  id="p-dept"
                  label="학과"
                  options={departmentOptions}
                  value={formData.department}
                  onChange={(val) => updateForm({ department: val })}
                  placeholder="학과를 검색하세요"
                  disabled={isDepartmentsError}
                  className="min-w-0"
                />
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-3.5 gap-y-2">
                {/* 저장 중에도 disabled 로 만들지 않는다 — 누른 버튼에 포커스가 남는다(요청 중 다시 누르면 무시) */}
                <Button
                  id={SAVE_BUTTON_ID.basic}
                  type="submit"
                  size="lg"
                  aria-disabled={isSaving || undefined}
                  aria-describedby={basicError ? 'p-basic-error' : undefined}
                  className="aria-disabled:cursor-wait aria-disabled:bg-track aria-disabled:text-ink-2 aria-disabled:hover:brightness-100"
                >
                  {isSaving && saveSection === 'basic' ? '저장 중...' : '저장'}
                </Button>
                <span role="status" aria-live="polite" className={cn(STATUS_TEXT, statusClass)}>
                  {statusText}
                </span>
                {basicError && <SaveErrorAlert id="p-basic-error">{basicError}</SaveErrorAlert>}
              </div>
            </ProfilePanel>

            <ProfilePanel
              id="major-title"
              title="전공 설정"
              description="복수전공 / 부전공을 설정하면 졸업 요건에 두 번째 전공 트랙이 추가됩니다."
            >
              <div ref={majorGroupRef} role="radiogroup" aria-label="전공 유형" className="flex flex-col gap-2">
                {MAJOR_TYPE_OPTIONS.map((option) => {
                  const checked = formData.majorType === option.value;
                  return (
                    <label
                      key={option.value}
                      className={cn(
                        'flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-0.5 rounded-[12px] border-[1.5px] bg-surface px-4 py-1.5',
                        checked ? 'border-accent' : 'border-line-strong'
                      )}
                    >
                      <input
                        type="radio"
                        name="majorType"
                        value={option.value}
                        checked={checked}
                        onChange={() => handleMajorTypeChange(option.value)}
                        className="m-0 h-[18px] w-[18px] shrink-0 cursor-pointer"
                      />
                      <span className="flex-auto text-[15px] font-semibold text-ink">{option.label}</span>
                      <span className="text-[13px] leading-[18px] text-ink-2">
                        {option.value === 'single' && primaryDepartmentName ? primaryDepartmentName : option.description}
                      </span>
                    </label>
                  );
                })}
              </div>

              {formData.majorType !== 'single' && (
                <SearchableSelect
                  id="p-secondary-dept"
                  label={secondaryLabel}
                  options={departmentOptions.filter((d) => d.value !== formData.department)}
                  value={formData.secondaryDepartment}
                  onChange={(val) => updateForm({ secondaryDepartment: val })}
                  placeholder="학과를 검색하세요"
                  disabled={isDepartmentsError}
                  className="mt-[18px] max-w-[340px]"
                />
              )}

              {/* 채운 저장 버튼은 기본 정보에 하나 — 전공 설정은 테두리 버튼으로 따로 저장 */}
              <div
                className={cn(
                  'flex flex-wrap items-center gap-x-3 gap-y-2',
                  (majorStatusText || majorError || showMajorSave) && 'mt-4'
                )}
              >
                <span role="status" aria-live="polite" className={cn(STATUS_TEXT, majorStatusClass)}>
                  {majorStatusText}
                </span>
                {majorError && <SaveErrorAlert id="p-major-error">{majorError}</SaveErrorAlert>}
                {showMajorSave && (
                  <Button
                    id={SAVE_BUTTON_ID.major}
                    ref={majorSaveButtonRef}
                    type="button"
                    variant="outline"
                    onClick={handleSaveMajor}
                    aria-disabled={isSaving || undefined}
                    aria-describedby={majorError ? 'p-major-error' : undefined}
                    className="aria-disabled:cursor-wait aria-disabled:opacity-60 max-md:h-11"
                  >
                    {isSaving && saveSection === 'major' ? '저장 중...' : '변경 저장'}
                  </Button>
                )}
              </div>
            </ProfilePanel>
          </form>
        )}

        {/* 오른쪽 열: 계정 정보 · 계정 관리 */}
        <div className="flex min-w-0 flex-[2_1_400px] flex-col gap-3 md:gap-5">
          <ProfileListPanel id="account-title" title="계정 정보">
            <dl className="m-0">
              {isGuest ? (
                <>
                  <InfoRow label="계정 유형">비회원</InfoRow>
                  <InfoRow label="데이터 저장">이 브라우저에만 저장</InfoRow>
                </>
              ) : (
                <>
                  {/* 계정 유형(Google · 이메일)과 가입일은 세션 · 프로필 응답에 없어 생략한다 */}
                  <InfoRow label="데이터 저장">서버에 저장 · 모든 기기에서 동기화</InfoRow>
                  <InfoRow label="권한">{session?.user?.role === 'admin' ? '관리자' : '학생'}</InfoRow>
                </>
              )}
            </dl>
            {isGuest && (
              <div className="border-t border-line py-1">
                <Link
                  href="/register"
                  className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-accent hover:text-accent-hover"
                >
                  회원가입하여 데이터 영구 저장
                  <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={2.5} />
                </Link>
              </div>
            )}
          </ProfileListPanel>

          <ProfileListPanel id="danger-title" title="계정 관리">
            {isGuest ? (
              <DangerRow
                title="계정 초기화"
                description="프로필, 수강계획, 커스텀 과목, 졸업요건 등 모든 데이터가 삭제됩니다. 이 작업은 되돌릴 수 없습니다."
                actionLabel="초기화"
                onAction={() => setConfirmAction('reset')}
              />
            ) : (
              <DangerRow
                title="회원 탈퇴"
                description="계정과 관련된 모든 데이터가 영구적으로 삭제됩니다."
                actionLabel={isDeleting ? '삭제 중...' : '탈퇴'}
                onAction={() => {
                  setDeleteError(null);
                  setConfirmAction('delete');
                }}
                disabled={isDeleting}
              />
            )}
          </ProfileListPanel>
        </div>
      </div>

      {confirmAction === 'reset' && (
        <ActionConfirmDialog
          idPrefix="profile-reset"
          title={RESET_CONFIRM.title}
          description={RESET_CONFIRM.description}
          confirmLabel="초기화"
          onConfirm={handleResetGuestData}
          onCancel={() => setConfirmAction(null)}
          fallbackFocus={['[data-profile-danger]']}
        />
      )}
      {confirmAction === 'delete' && (
        <ActionConfirmDialog
          idPrefix="profile-delete"
          title={DELETE_CONFIRM.title}
          description={DELETE_CONFIRM.description}
          confirmLabel="탈퇴"
          pendingLabel="탈퇴 중..."
          onConfirm={handleDeleteAccount}
          onCancel={() => setConfirmAction(null)}
          isPending={isDeleting}
          error={deleteError}
          fallbackFocus={['[data-profile-danger]']}
        />
      )}
    </div>
  );
}

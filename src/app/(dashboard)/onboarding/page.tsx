'use client';

import { useState, useEffect, useMemo, useRef } from 'react';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button, FIELD_ERROR, Input, Notice, SearchableSelect, Select, fieldHelperClass } from '@/components/ui';
import { useDepartments, useCompleteOnboarding } from '@/hooks/useOnboarding';
import { Check, ArrowRight, ArrowLeft, CircleAlert, CircleCheck } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useGuestStore } from '@/stores/guestStore';
import { useGuestProfileStore } from '@/stores/guestProfileStore';
import { useGuestGraduationStore } from '@/stores/guestGraduationStore';
import { useGuestPlanStore } from '@/stores/guestPlanStore';
import type { MajorType } from '@/types';
import { DEFAULT_REQUIREMENT_YEAR } from '@/lib/constants';
import { guessCurrentSemester } from '@/lib/currentSemester';
import { BASE_CURRENT_SEMESTERS, currentSemesterKey, currentSemesterLabel } from '@/components/features/CurrentSemesterPicker';
import { validatePriorCredits, type PriorCreditFields } from '@/lib/priorCredits';

const EMPTY_DEPARTMENTS: { _id: string; code: string; name: string; college?: string }[] = [];

// v2 패널 (Profile '기본 정보'): 흰 면 · 1px Line · 둥글기 16 · 여백 24(모바일 16), 제목 17/24 700
const PANEL = 'flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-4 md:p-6';
const PANEL_TITLE = 'm-0 text-[17px] leading-6 font-bold tracking-[-0.02em] text-ink';
// 패널 안 묶음 제목 (졸업 기준 · 취득 학점 …)
const GROUP_TITLE = 'm-0 border-b border-line pb-2.5 text-[15px] leading-[22px] font-bold tracking-[-0.01em] text-ink';

// ── 오류 표시 모델 ─────────────────────────────────────────────────────
// 단계마다 "현재 값 전체 → 입력별 오류" 검증 함수 하나(validateProfile · validateCredits)를 둔다.
// - 제출('다음' · '완료'): 그 결과의 오류를 전부 보이고 첫 오류 칸에 포커스한다. 오류가 있으면 넘어가지 않는다.
// - 값이 바뀌면(입력 · 기준표 자동 채움 · 전공 유형 자동 전환 어디서든): 같은 함수의 새 결과로 다시 보아,
//   보여 준 오류 중 지금도 성립하는 것은 남기고(문구는 지금 값의 것) 풀린 것만 지운다(useShownErrors).
//   보여 준 적 없는 오류는 다음 제출 전까지 띄우지 않는다.
// - 화면에 없는 입력은 검증하지도 값을 남기지도 않는다(단일전공의 두 번째 학과, 고르지 않은 전공 유형의 학점 칸).

/** 1단계 입력 */
type ProfileField = 'department' | 'enrollmentYear' | 'secondary';
const FIELD_IDS: Record<ProfileField, string> = {
  department: 'onboarding-department',
  enrollmentYear: 'onboarding-enrollmentYear',
  secondary: 'onboarding-secondary-department',
};
/** 화면 순서 — '다음'에서 첫 오류 칸(포커스)을 정한다 */
const PROFILE_FIELD_ORDER: ProfileField[] = ['department', 'enrollmentYear', 'secondary'];
/** 1단계 입력별 안내(role="alert") id — 여러 칸의 안내가 함께 보일 수 있다 */
const profileErrorId = (field: ProfileField) => `${FIELD_IDS[field]}-error`;

interface ProfileValues {
  departmentId: string;
  enrollmentYear: string;
  majorType: MajorType;
  secondaryDepartmentId: string;
}

/** 1단계 검증: 현재 값 전체 → 입력별 오류(없는 입력은 빠짐). 규칙 · 문구는 HEAD 와 같다.
 *  두 번째 학과는 복수전공 · 부전공일 때만 화면에 있으므로 그때만 검사한다. */
function validateProfile(v: ProfileValues): Partial<Record<ProfileField, string>> {
  const errors: Partial<Record<ProfileField, string>> = {};
  if (!v.departmentId) errors.department = '학과를 선택해주세요.';
  const year = parseInt(v.enrollmentYear);
  if (!v.enrollmentYear || year < 2000 || year > new Date().getFullYear() + 1) errors.enrollmentYear = '올바른 입학연도를 입력해주세요.';
  if (v.majorType !== 'single') {
    if (!v.secondaryDepartmentId) errors.secondary = '복수전공/부전공 학과를 선택해주세요.';
    else if (v.secondaryDepartmentId === v.departmentId) errors.secondary = '주전공과 다른 학과를 선택해주세요.';
  }
  return errors;
}

/** 2단계 학점 입력 하나. 화면에 그리는 목록과 검증하는 목록이 같다. */
interface CreditField {
  key: string;
  label: string;
  value: number;
  set: (value: number) => void;
  min?: number;
  /** 라벨 옆 짧은 설명 — 상자 아래에 두지 않아 옆 묶음과 줄이 맞는다 */
  hint?: string;
}
const creditFieldId = (key: string) => `onboarding-${key}`;

/** 학점 입력 하나의 숫자 문제(빈칸 · 정수 아님 · 최솟값 미만, 없으면 null). 규칙 · 문구는 HEAD 의 완료 검사와 같다. */
function creditInputProblem({ label, value, min = 0 }: CreditField): string | null {
  if (!Number.isFinite(value)) return `${label}을 입력해주세요.`;
  if (!Number.isInteger(value)) return `${label}은 정수로 입력해주세요.`;
  if (value < min) return `${label}은 ${min} 이상이어야 합니다.`;
  return null;
}

/** 2단계 검증: 현재 값 전체로 숫자 입력 문제와 기이수 관계 문제를 함께 계산한다(한 종류에서 멈추지 않는다).
 *  - input: 입력 id → 숫자 문제 (화면 순서)
 *  - relation: 입력 id → 기이수 관계 문제 (validatePriorCredits 의 순서)
 *  한 칸에 둘 다 있으면 숫자 문제를 보인다(빈칸 · 소수에서는 관계 비교가 뜻이 없다). */
function validateCredits(fields: CreditField[], prior: PriorCreditFields) {
  const input: Record<string, string> = {};
  for (const field of fields) {
    const message = creditInputProblem(field);
    if (message) input[creditFieldId(field.key)] = message;
  }
  const relation: Record<string, string> = {};
  for (const [key, message] of Object.entries(validatePriorCredits(prior))) {
    if (message) relation[creditFieldId(key)] = message;
  }
  return { input, relation, all: { ...relation, ...input } as Record<string, string> };
}

/** 보여 줄 오류 칸 — 마지막 제출 때 보여 준 칸 가운데 지금 값(current)에서도 오류인 칸만 남긴다.
 *  풀린 칸은 목록에서 빠지므로 다시 틀려도 다음 제출 전에는 보이지 않는다. */
function useShownErrors<K extends string>(current: Partial<Record<K, string>>) {
  const [shown, setShown] = useState<K[]>([]);
  const stillShown = shown.filter((key) => current[key]);
  // 렌더 중 조정(React 의 '이전 렌더 정보 저장' 방식) — 목록은 줄어들기만 하므로 다시 돌지 않는다
  if (stillShown.length !== shown.length) setShown(stillShown);
  return [stillShown, setShown] as const;
}

// ── 기준표 자동 채움 ───────────────────────────────────────────────────
// 기준표 응답의 칸은 숫자 · null('-') · 없음(undefined)일 수 있다. 상태에는 숫자만 넣어 화면과 상태가 갈라지지 않게 한다.
type TableValue = number | null | undefined;
/** 핵심 최소학점 칸(주전공 · 복수전공 · 부전공): null 은 '핵심 최소 없음'이므로 0, 숫자는 그 값, 없음은 그대로 둔다 */
function fillCoreMin(value: TableValue, set: (value: number) => void) {
  if (value === null) set(0);
  else if (typeof value === 'number' && Number.isFinite(value)) set(value);
}
/** 그 밖의 칸: 숫자일 때만 채우고, null · 없음이면 직전 값을 그대로 둔다 */
function fillOrKeep(value: TableValue, set: (value: number) => void) {
  if (typeof value === 'number' && Number.isFinite(value)) set(value);
}

const STEP2_ERROR_ID = 'onboarding-step2-error';

/** 폼 안 안내 (role="alert") — 지금의 문제 하나를 말한다 */
function FormAlert({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <p id={id} role="alert" className="m-0 flex items-start gap-1.5 text-[13px] leading-[19px] font-medium text-negative-strong">
      <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const { update: updateSession } = useSession();
  const { data: departments = EMPTY_DEPARTMENTS, isLoading: isDeptLoading } = useDepartments();
  const completeMutation = useCompleteOnboarding();

  const departmentOptions = useMemo(() =>
    departments.map((dept) => ({
      value: dept._id,
      label: dept.name,
      group: dept.college || '',
    })),
    [departments]
  );

  const isGuest = useGuestStore((s) => s.isGuest);
  const setGuestProfile = useGuestProfileStore((s) => s.setProfile);
  const setGuestGraduation = useGuestGraduationStore((s) => s.setRequirement);

  const [step, setStep] = useState(1);
  // 2단계 저장 실패 안내 — 어떤 입력이든 바뀌면 지운다(기준 연도 포함)
  const [serverError, setServerError] = useState('');
  // 단계를 바꾼 뒤 새 단계 제목으로 포커스를 옮긴다(누른 버튼이 사라져 포커스가 body 로 떨어지지 않게)
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const stepChangedRef = useRef(false);

  // Step 1 data
  const [departmentId, setDepartmentId] = useState('');
  const [enrollmentYear, setEnrollmentYear] = useState('');
  // 수강 중인 학기: 직접 고르기 전에는 입학연도와 오늘로 추정한 값을 따라간다 (고른 뒤에는 그 값, "4-spring" 꼴)
  const [currentSemesterPick, setCurrentSemesterPick] = useState<string | null>(null);
  const [majorType, setMajorType] = useState<MajorType>('single');
  const [secondaryDepartmentId, setSecondaryDepartmentId] = useState('');
  const [availableMajorTypes, setAvailableMajorTypes] = useState<MajorType[]>(['single', 'double', 'minor']);
  const [autoFillMessage, setAutoFillMessage] = useState('');

  // Requirement year
  const [requirementYear, setRequirementYear] = useState(DEFAULT_REQUIREMENT_YEAR);

  // Step 2 data - graduation requirements (primary / common)
  const [totalCredits, setTotalCredits] = useState(120);
  const [generalCredits, setGeneralCredits] = useState(30);
  const [primaryMajorCredits, setPrimaryMajorCredits] = useState(63);
  const [primaryMajorRequiredMin, setPrimaryMajorRequiredMin] = useState(24);
  const [earnedTotalCredits, setEarnedTotalCredits] = useState(0);
  const [earnedGeneralCredits, setEarnedGeneralCredits] = useState(0);
  const [earnedPrimaryMajorCredits, setEarnedPrimaryMajorCredits] = useState(0);
  const [earnedPrimaryMajorRequiredCredits, setEarnedPrimaryMajorRequiredCredits] = useState(0);

  // Step 2 data - double major
  const [secondaryMajorCredits, setSecondaryMajorCredits] = useState(36);
  const [secondaryMajorRequiredMin, setSecondaryMajorRequiredMin] = useState(12);
  const [earnedSecondaryMajorCredits, setEarnedSecondaryMajorCredits] = useState(0);
  const [earnedSecondaryMajorRequiredCredits, setEarnedSecondaryMajorRequiredCredits] = useState(0);

  // Step 2 data - minor
  const [minorCredits, setMinorCredits] = useState(21);
  const [minorRequiredMin, setMinorRequiredMin] = useState(9);
  const [minorPrimaryMajorMin, setMinorPrimaryMajorMin] = useState(0);
  const [earnedMinorCredits, setEarnedMinorCredits] = useState(0);
  const [earnedMinorRequiredCredits, setEarnedMinorRequiredCredits] = useState(0);

  // ── 검증 (현재 값 전체 → 입력별 오류) ───────────────────────────────────
  const profileValues: ProfileValues = { departmentId, enrollmentYear, majorType, secondaryDepartmentId };
  const profileErrors = validateProfile(profileValues);
  const [shownProfileFields, setShownProfileFields] = useShownErrors(profileErrors);

  // 2단계 학점 입력 — 묶음별로 화면에 그리는 목록. 검증도 이 목록만 본다(고르지 않은 전공 유형의 묶음은 그리지도 검증하지도 않는다).
  const creditGroups: { title: string; fields: CreditField[] }[] = [
    {
      title: '졸업 기준',
      fields: [
        { key: 'totalCredits', label: '졸업학점', value: totalCredits, set: setTotalCredits, min: 1 },
        { key: 'generalCredits', label: '교양학점', value: generalCredits, set: setGeneralCredits },
        { key: 'primaryMajorCredits', label: '전공학점', value: primaryMajorCredits, set: setPrimaryMajorCredits },
        {
          key: 'primaryMajorRequiredMin',
          label: '전공핵심 최소 이수학점',
          value: primaryMajorRequiredMin,
          set: setPrimaryMajorRequiredMin,
        },
      ],
    },
    {
      title: '취득 학점',
      fields: [
        {
          key: 'earnedTotalCredits',
          label: '기이수 졸업학점',
          value: earnedTotalCredits,
          set: setEarnedTotalCredits,
          hint: '전공+교양+기타',
        },
        { key: 'earnedGeneralCredits', label: '기이수 교양학점', value: earnedGeneralCredits, set: setEarnedGeneralCredits },
        { key: 'earnedPrimaryMajorCredits', label: '기이수 전공학점', value: earnedPrimaryMajorCredits, set: setEarnedPrimaryMajorCredits },
        {
          key: 'earnedPrimaryMajorRequiredCredits',
          label: '기이수 전공핵심학점',
          value: earnedPrimaryMajorRequiredCredits,
          set: setEarnedPrimaryMajorRequiredCredits,
        },
      ],
    },
    ...(majorType === 'double'
      ? [
          {
            title: '복수전공 기준',
            fields: [
              { key: 'secondaryMajorCredits', label: '복수전공 전공학점', value: secondaryMajorCredits, set: setSecondaryMajorCredits },
              { key: 'secondaryMajorRequiredMin', label: '복수전공 전공핵심 최소 이수학점', value: secondaryMajorRequiredMin, set: setSecondaryMajorRequiredMin },
            ],
          },
          {
            title: '복수전공 기이수',
            fields: [
              { key: 'earnedSecondaryMajorCredits', label: '기이수 복수전공 전공학점', value: earnedSecondaryMajorCredits, set: setEarnedSecondaryMajorCredits },
              {
                key: 'earnedSecondaryMajorRequiredCredits',
                label: '기이수 복수전공 전공핵심',
                value: earnedSecondaryMajorRequiredCredits,
                set: setEarnedSecondaryMajorRequiredCredits,
              },
            ],
          },
        ]
      : []),
    ...(majorType === 'minor'
      ? [
          {
            title: '부전공 기준',
            fields: [
              { key: 'minorCredits', label: '부전공 전공학점', value: minorCredits, set: setMinorCredits },
              { key: 'minorRequiredMin', label: '부전공 전공핵심 최소 이수학점', value: minorRequiredMin, set: setMinorRequiredMin },
              { key: 'minorPrimaryMajorMin', label: '부전공시 주전공 최소학점', value: minorPrimaryMajorMin, set: setMinorPrimaryMajorMin },
            ],
          },
          {
            title: '부전공 기이수',
            fields: [
              { key: 'earnedMinorCredits', label: '기이수 부전공 전공학점', value: earnedMinorCredits, set: setEarnedMinorCredits },
              { key: 'earnedMinorRequiredCredits', label: '기이수 부전공 전공핵심', value: earnedMinorRequiredCredits, set: setEarnedMinorRequiredCredits },
            ],
          },
        ]
      : []),
  ];
  // 기이수 정합성 검사에 들어가는 값 (validatePriorCredits 가 majorType 에 맞는 칸만 본다)
  const priorValues: PriorCreditFields = {
    majorType,
    earnedTotalCredits,
    earnedGeneralCredits,
    earnedPrimaryMajorCredits,
    earnedPrimaryMajorRequiredCredits,
    earnedSecondaryMajorCredits,
    earnedSecondaryMajorRequiredCredits,
    earnedMinorCredits,
    earnedMinorRequiredCredits,
  };
  const creditErrors = validateCredits(creditGroups.flatMap((group) => group.fields), priorValues);
  const [shownCreditIds, setShownCreditIds] = useShownErrors(creditErrors.all);

  // 2단계 폼 안내: 저장 실패 → (보이는 칸에 숫자 문제가 있으면) 묶음 문구 → (관계 문제만이면) 그 첫 문구(검사 순서)
  const shownRelationId = Object.keys(creditErrors.relation).find((id) => shownCreditIds.includes(id));
  const step2Alert = serverError
    ? serverError
    : shownCreditIds.some((id) => id in creditErrors.input)
      ? '입력한 학점을 확인해주세요.'
      : shownRelationId
        ? creditErrors.relation[shownRelationId]
        : '';

  useEffect(() => {
    if (!stepChangedRef.current) return;
    stepChangedRef.current = false;
    stepHeadingRef.current?.focus();
  }, [step]);

  const goToStep = (next: number) => {
    stepChangedRef.current = true;
    setStep(next);
  };

  // 두 번째 트랙(복수전공 · 부전공)의 기이수 학점은 그 학과 · 그 트랙의 값이다. 전공 유형을 해제 · 전환하거나(수동 · 자동)
  // 두 번째 학과를 다른 학과로 바꾸면 0 으로 되돌린다. 기준 칸은 '다음'의 자동 채움이 새 선택으로 다시 채운다.
  // 주전공 · 졸업 · 교양 기이수는 건드리지 않는다.
  const resetSecondaryTrackEarned = () => {
    setEarnedSecondaryMajorCredits(0);
    setEarnedSecondaryMajorRequiredCredits(0);
    setEarnedMinorCredits(0);
    setEarnedMinorRequiredCredits(0);
  };

  // Fetch available major types when department selected
  useEffect(() => {
    if (!departmentId) {
      setAvailableMajorTypes(['single', 'double', 'minor']);
      return;
    }
    const selectedDept = departments.find((d) => d._id === departmentId);
    if (!selectedDept?.college || !selectedDept?.name) return;

    const fetchAvailable = async () => {
      try {
        const res = await fetch(`/api/department-requirements?college=${encodeURIComponent(selectedDept.college!)}&departmentName=${encodeURIComponent(selectedDept.name)}&year=${requirementYear}`);
        if (!res.ok) {
          setAvailableMajorTypes(['single', 'double', 'minor']);
          return;
        }
        const { data } = await res.json();
        if (data?.availableMajorTypes) {
          setAvailableMajorTypes(data.availableMajorTypes);
          // If currently selected majorType is not available, reset to 'single'
          if (!data.availableMajorTypes.includes(majorType)) {
            setMajorType('single');
            // 두 번째 학과 입력이 사라지므로 값도 비운다 — 숨은 값이 '다음'을 막거나 저장되지 않게.
            // 다시 복수전공 · 부전공을 고르면 두 번째 학과를 새로 고른다. (보이던 두 번째 학과 안내는 검증 결과에서 빠져 사라진다)
            setSecondaryDepartmentId('');
            resetSecondaryTrackEarned();
          }
        }
      } catch {
        setAvailableMajorTypes(['single', 'double', 'minor']);
      }
    };
    fetchAvailable();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentId, departments, requirementYear]);

  // Auto-fill from department requirements when entering Step 2
  const autoFillFromDeptReq = async (yearOverride?: number) => {
    const selectedDept = departments.find((d) => d._id === departmentId);
    if (!selectedDept?.college || !selectedDept?.name) return;
    const year = yearOverride ?? requirementYear;

    setAutoFillMessage('');

    try {
      // Fetch the selected primary track independently from the secondary department.
      const primaryRes = await fetch(`/api/department-requirements?college=${encodeURIComponent(selectedDept.college!)}&departmentName=${encodeURIComponent(selectedDept.name)}&majorType=${majorType}&track=primary&year=${year}`);
      if (!primaryRes.ok) throw new Error('학과 기준표를 불러오지 못했습니다.');
      if (primaryRes.ok) {
        const { data: primaryData } = await primaryRes.json();
        if (!primaryData) throw new Error('학과 기준표가 없습니다.');
        fillOrKeep(primaryData.totalCredits, setTotalCredits);
        fillOrKeep(primaryData.generalCredits, setGeneralCredits);
        fillOrKeep(primaryData.primaryMajorCredits, setPrimaryMajorCredits);
        if (majorType === 'minor') fillOrKeep(primaryData.primaryMajorCredits, setMinorPrimaryMajorMin);
        fillCoreMin(primaryData.primaryMajorRequiredMin, setPrimaryMajorRequiredMin);
      }

      // For double/minor: also fetch secondary department requirements
      if (majorType !== 'single' && secondaryDepartmentId) {
        const secondaryDept = departments.find((d) => d._id === secondaryDepartmentId);
        if (secondaryDept?.college && secondaryDept?.name) {
          const secondaryRes = await fetch(`/api/department-requirements?college=${encodeURIComponent(secondaryDept.college!)}&departmentName=${encodeURIComponent(secondaryDept.name)}&majorType=${majorType}&year=${year}`);
          if (secondaryRes.ok) {
            const { data: secData } = await secondaryRes.json();
            if (!secData) throw new Error('학과 기준표가 없습니다.');
            if (majorType === 'double') {
              fillOrKeep(secData.secondaryMajorCredits, setSecondaryMajorCredits);
              fillCoreMin(secData.secondaryMajorRequiredMin, setSecondaryMajorRequiredMin);
            } else if (majorType === 'minor') {
              fillOrKeep(secData.minorCredits, setMinorCredits);
              fillCoreMin(secData.minorRequiredMin, setMinorRequiredMin);
            }
          }
        }
      }

      setAutoFillMessage('학과 기준표에서 불러왔습니다. 수정할 수 있습니다.');
    } catch {
      // Silently fail - user can manually input
    }
  };

  // ── 1단계 ──────────────────────────────────────────────────────────
  const profileFieldA11y = (field: ProfileField) =>
    shownProfileFields.includes(field) ? { 'aria-invalid': true as const, 'aria-describedby': profileErrorId(field) } : {};

  const profileAlert = (field: ProfileField) =>
    shownProfileFields.includes(field) ? <FormAlert id={profileErrorId(field)}>{profileErrors[field]}</FormAlert> : null;

  const toggleMajorType = (type: Exclude<MajorType, 'single'>) => {
    // 유형을 바꾸면 두 번째 학과를 새로 고른다(단일전공이면 그 입력이 사라지므로 값도 남기지 않는다)
    setMajorType(majorType === type ? 'single' : type);
    setSecondaryDepartmentId('');
    resetSecondaryTrackEarned();
  };

  // 두 번째 학과를 다른 학과로 바꾸면(비우기 포함) 그 기이수는 새로 입력한다. 같은 학과를 다시 고르면 그대로 둔다.
  const changeSecondaryDepartment = (value: string) => {
    if (value !== secondaryDepartmentId) resetSecondaryTrackEarned();
    setSecondaryDepartmentId(value);
  };

  const handleNext = () => {
    const invalid = PROFILE_FIELD_ORDER.filter((field) => profileErrors[field]);
    setShownProfileFields(invalid);
    if (invalid.length) {
      document.getElementById(FIELD_IDS[invalid[0]])?.focus();
      return;
    }
    setServerError('');
    setShownCreditIds([]);
    goToStep(2);
    // Auto-fill when entering step 2
    autoFillFromDeptReq();
  };

  // ── 2단계 ──────────────────────────────────────────────────────────
  // 학점 입력 변경: 값만 바꾼다(보이는 안내는 위의 검증 결과로 다시 정해진다). 저장 실패 안내는 지운다.
  const handleCreditChange = (set: (value: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.valueAsNumber);
    setServerError('');
  };

  const creditInput = ({ key, label, value, set, min = 0, hint }: CreditField) => {
    const id = creditFieldId(key);
    return (
      <Input
        key={key}
        label={label}
        type="number"
        id={id}
        labelHint={hint}
        error={shownCreditIds.includes(id) ? creditErrors.all[id] : undefined}
        required
        step={1}
        value={Number.isNaN(value) ? '' : value}
        onChange={handleCreditChange(set)}
        min={min}
      />
    );
  };

  const isCompleting = !isGuest && completeMutation.isPending;

  // 입학연도를 다 치기 전(네 자리가 아닌 값)에는 입학연도 없이 추정한다
  const typedEnrollmentYear = parseInt(enrollmentYear);
  const guessedCurrentSemester = currentSemesterKey(
    guessCurrentSemester({ semesters: [], enrollmentYear: typedEnrollmentYear >= 1000 ? typedEnrollmentYear : null })
  );
  const currentSemesterValue = currentSemesterPick ?? guessedCurrentSemester;
  const currentSemester =
    BASE_CURRENT_SEMESTERS.find((option) => currentSemesterKey(option) === currentSemesterValue) ?? BASE_CURRENT_SEMESTERS[0];

  const handleComplete = async () => {
    if (isCompleting) return;
    setServerError('');
    // 현재 값 전체의 오류(숫자 입력 · 기이수 관계)를 모두 보인다.
    // 포커스: 숫자 문제의 첫 칸(화면 순서), 없으면 기이수 관계 문제의 첫 칸(검사 순서 — 폼 안내 문구와 같은 칸)
    const invalid = Object.keys(creditErrors.all);
    setShownCreditIds(invalid);
    if (invalid.length) {
      const first = Object.keys(creditErrors.input)[0] ?? Object.keys(creditErrors.relation)[0];
      document.getElementById(first)?.focus();
      return;
    }

    if (isGuest) {
      // Guest: save to local stores
      const selectedDept = departments.find((d) => d._id === departmentId);
      const secondaryDept = departments.find((d) => d._id === secondaryDepartmentId);
      setGuestProfile({
        departmentId,
        departmentName: selectedDept?.name || '',
        departmentCollege: selectedDept?.college || undefined,
        majorType,
        secondaryDepartmentId: secondaryDepartmentId || undefined,
        secondaryDepartmentName: secondaryDept?.name,
        secondaryDepartmentCollege: secondaryDept?.college || undefined,
        enrollmentYear: parseInt(enrollmentYear),
      });
      setGuestGraduation({
        majorType,
        totalCredits,
        primaryMajorCredits,
        primaryMajorRequiredMin,
        generalCredits,
        ...(majorType === 'double' ? { secondaryMajorCredits, secondaryMajorRequiredMin } : {}),
        ...(majorType === 'minor' ? { minorCredits, minorRequiredMin, minorPrimaryMajorMin } : {}),
        earnedTotalCredits,
        earnedGeneralCredits,
        earnedPrimaryMajorCredits,
        earnedPrimaryMajorRequiredCredits,
        ...(majorType === 'double' ? { earnedSecondaryMajorCredits, earnedSecondaryMajorRequiredCredits } : {}),
        ...(majorType === 'minor' ? { earnedMinorCredits, earnedMinorRequiredCredits } : {}),
        requirementYear,
      });
      const guestPlans = useGuestPlanStore.getState();
      guestPlans.setCurrentSemester(guestPlans.getOrCreatePlan().id, currentSemester);
      router.push('/planner');
      return;
    }

    try {
      await completeMutation.mutateAsync({
        departmentId,
        majorType,
        secondaryDepartmentId: secondaryDepartmentId || undefined,
        enrollmentYear: parseInt(enrollmentYear),
        currentSemester,
        graduationRequirements: {
          majorType,
          totalCredits,
          primaryMajorCredits,
          primaryMajorRequiredMin,
          generalCredits,
          ...(majorType === 'double' ? { secondaryMajorCredits, secondaryMajorRequiredMin } : {}),
          ...(majorType === 'minor' ? { minorCredits, minorRequiredMin, minorPrimaryMajorMin } : {}),
          earnedTotalCredits,
          earnedGeneralCredits,
          earnedPrimaryMajorCredits,
          earnedPrimaryMajorRequiredCredits,
          ...(majorType === 'double' ? { earnedSecondaryMajorCredits, earnedSecondaryMajorRequiredCredits } : {}),
          ...(majorType === 'minor' ? { earnedMinorCredits, earnedMinorRequiredCredits } : {}),
          requirementYear,
        },
      });

      // Refresh JWT to get onboardingCompleted=true
      await updateSession();
      router.push('/planner');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : '오류가 발생했습니다.');
    }
  };

  const steps = [
    { n: 1, label: '학과 선택' },
    { n: 2, label: '졸업 요건' },
  ];

  /** 복수전공 · 부전공 토글 (Profile 전공 유형 카드 언어: 56 · 1.5px · 둥글기 12, 고른 것 Accent) */
  const majorToggle = (type: Exclude<MajorType, 'single'>, label: string, disabled = false) => {
    const pressed = majorType === type;
    return (
      <button
        type="button"
        onClick={() => toggleMajorType(type)}
        disabled={disabled}
        aria-pressed={pressed}
        className={cn(
          'inline-flex min-h-14 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[12px] border-[1.5px] bg-surface px-4 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-40',
          pressed ? 'border-accent text-ink' : 'border-line-strong text-ink-2 hover:bg-fill hover:text-ink'
        )}
      >
        {pressed ? (
          <>
            <Check aria-hidden="true" className="h-4 w-4 text-accent" strokeWidth={2.5} />
            {label}
          </>
        ) : (
          `+ ${label} 추가`
        )}
      </button>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-3 md:gap-5">
      <h1 className="m-0 text-[24px] leading-8 font-bold tracking-[-0.02em] text-ink">초기 설정</h1>

      {/* 단계 표시 — 상태는 채움: 끝난 단계 Navy 채움 · 지금 단계 Accent 채움 · 남은 단계 테두리 */}
      <ol aria-label="초기 설정 진행 단계" className="m-0 grid list-none grid-cols-2 gap-2 p-0">
        {steps.map(({ n, label }) => {
          const current = step === n;
          const done = step > n;
          return (
            <li
              key={n}
              aria-current={current ? 'step' : undefined}
              className={cn(
                'flex min-h-[52px] min-w-0 items-center gap-2.5 rounded-[12px] border-[1.5px] bg-surface px-3 text-[14px] leading-5 font-semibold md:px-3.5',
                current ? 'border-accent text-ink' : done ? 'border-line text-ink' : 'border-line text-ink-2'
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[13px] font-bold',
                  current && 'bg-accent text-white',
                  done && 'bg-navy text-white',
                  !current && !done && 'border-[1.5px] border-line-strong text-ink-2'
                )}
              >
                {done ? <Check className="h-4 w-4" strokeWidth={2.5} /> : n}
              </span>
              <span className="min-w-0">
                <span className="sr-only">{n}단계 · </span>
                {label}
                {done && <span className="sr-only"> 완료</span>}
              </span>
            </li>
          );
        })}
      </ol>

      {step === 1 ? (
        <section aria-labelledby="onboarding-profile-title" className={PANEL}>
          <h2 id="onboarding-profile-title" ref={stepHeadingRef} tabIndex={-1} className={PANEL_TITLE}>
            학과 및 입학 정보
          </h2>
          <div className="mt-4 flex flex-col gap-5 md:mt-[18px]">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-x-6 gap-y-4 md:gap-y-[18px]">
              <div className="flex min-w-0 flex-col gap-1.5">
                <SearchableSelect
                  id={FIELD_IDS.department}
                  label="학과"
                  options={departmentOptions}
                  value={departmentId}
                  onChange={setDepartmentId}
                  placeholder={isDeptLoading ? '불러오는 중...' : '학과를 검색하세요'}
                  disabled={isDeptLoading}
                  {...profileFieldA11y('department')}
                />
                {profileAlert('department')}
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <Input
                  id={FIELD_IDS.enrollmentYear}
                  label="입학연도"
                  type="number"
                  value={enrollmentYear}
                  onChange={(e) => setEnrollmentYear(e.target.value)}
                  placeholder="예: 2024"
                  min={2000}
                  max={new Date().getFullYear() + 1}
                  className={shownProfileFields.includes('enrollmentYear') ? FIELD_ERROR : undefined}
                  {...profileFieldA11y('enrollmentYear')}
                />
                {profileAlert('enrollmentYear')}
              </div>
              <div className="flex min-w-0 flex-col gap-1.5">
                <Select
                  id="onboarding-current-semester"
                  label="수강 중인 학기"
                  value={currentSemesterValue}
                  onChange={(e) => setCurrentSemesterPick(e.target.value)}
                  // 보이는 값(추정값)을 그대로 다시 골라도 고른 것이다 — 이후 입학연도를 바꿔도 따라 바뀌지 않는다
                  onConfirm={setCurrentSemesterPick}
                >
                  {BASE_CURRENT_SEMESTERS.map((option) => (
                    <option key={currentSemesterKey(option)} value={currentSemesterKey(option)}>
                      {currentSemesterLabel(option)}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {/* 복수전공/부전공 추가 */}
            {departmentId && (
              <div className="flex flex-col gap-1.5">
                <p id="onboarding-major-type-label" className="m-0 text-[13px] leading-[18px] font-semibold text-ink">
                  복수전공 / 부전공
                </p>
                <div role="group" aria-labelledby="onboarding-major-type-label" className="flex flex-wrap gap-2">
                  {availableMajorTypes.includes('double') && majorToggle('double', '복수전공')}
                  {availableMajorTypes.includes('minor') && majorToggle('minor', '부전공', majorType === 'double')}
                </div>
                {majorType !== 'single' && (
                  <p className={cn(fieldHelperClass(), 'mt-0')}>
                    {majorType === 'double' ? '복수전공' : '부전공'}을 선택했습니다. 해제하려면 다시 클릭하세요.
                  </p>
                )}
              </div>
            )}

            {/* Secondary Department (shown for double/minor) */}
            {majorType !== 'single' && (
              <div className="flex min-w-0 flex-col gap-1.5 md:max-w-[calc(50%-12px)]">
                <SearchableSelect
                  id={FIELD_IDS.secondary}
                  label={majorType === 'double' ? '복수전공 학과' : '부전공 학과'}
                  options={departmentOptions.filter((d) => d.value !== departmentId)}
                  value={secondaryDepartmentId}
                  onChange={changeSecondaryDepartment}
                  placeholder="학과를 검색하세요"
                  {...profileFieldA11y('secondary')}
                />
                {profileAlert('secondary')}
              </div>
            )}

            <div className="flex justify-end border-t border-line pt-4 md:pt-5">
              <Button type="button" size="lg" onClick={handleNext}>
                다음
                <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
              </Button>
            </div>
          </div>
        </section>
      ) : (
        <section aria-labelledby="onboarding-requirements-title" className={PANEL}>
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2 id="onboarding-requirements-title" ref={stepHeadingRef} tabIndex={-1} className={PANEL_TITLE}>
                졸업 요건 설정
              </h2>
              <p className="m-0 text-[13px] leading-[18px] text-ink-2">
                졸업 기준과 취득 학점을 잘 모르시나요?{' '}
                <Link
                  href="/help/graduation-guide"
                  className="-my-[13px] inline-block py-[13px] font-semibold text-accent underline underline-offset-[3px] hover:text-accent-hover"
                >
                  확인 방법 보기
                </Link>
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <label htmlFor="onboarding-requirement-year" className="text-[13px] leading-[18px] font-semibold text-ink">
                기준 연도
              </label>
              <Select
                id="onboarding-requirement-year"
                fieldSize="sm"
                value={requirementYear}
                onChange={(e) => {
                  const newYear = parseInt(e.target.value);
                  setRequirementYear(newYear);
                  // 저장 실패 안내는 어떤 입력이든 바뀌면 지운다. 자동 채움으로 바뀐 학점은 검증 결과로 다시 보인다.
                  setServerError('');
                  autoFillFromDeptReq(newYear);
                }}
                className="w-[112px]"
              >
                <option value={2025}>2025</option>
                <option value={2026}>2026</option>
              </Select>
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-5 md:mt-5">
            {majorType !== 'single' && (
              <Notice size="md">
                <p className="m-0 font-semibold text-ink">
                  {majorType === 'double' ? '복수전공' : '부전공'}을 선택하셨습니다
                </p>
                <p className="m-0 mt-1 text-[13px] leading-[19px]">
                  이수 기준이 변경되므로 졸업 요건을 직접 확인하고 설정해주세요.
                  아래 값은 학과 기준표에서 자동으로 불러온 것이며, 실제와 다를 수 있습니다.
                </p>
              </Notice>
            )}

            {/* 왼쪽 졸업 기준 · 오른쪽 취득 학점, 복수전공 · 부전공이면 그 기준 · 기이수 묶음이 다음 줄 (creditGroups) */}
            <div className="grid grid-cols-1 gap-x-6 gap-y-6 md:grid-cols-2">
              {creditGroups.map((group) => (
                <div key={group.title} className="flex min-w-0 flex-col gap-3.5">
                  <h3 className={GROUP_TITLE}>{group.title}</h3>
                  {group.fields.map(creditInput)}
                </div>
              ))}
            </div>

            {autoFillMessage && (
              <p role="status" className="m-0 flex items-start gap-1.5 text-[13px] leading-[19px] text-ink-2">
                <CircleCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-positive" strokeWidth={2} />
                {autoFillMessage}
              </p>
            )}

            {step2Alert && <FormAlert id={STEP2_ERROR_ID}>{step2Alert}</FormAlert>}

            <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-4 md:pt-5">
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={() => {
                  goToStep(1);
                  setServerError('');
                  setShownCreditIds([]);
                  setAutoFillMessage('');
                }}
              >
                <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                이전
              </Button>
              {/* 저장 중에도 disabled 로 만들지 않는다 — 누른 버튼에 포커스가 남아 실패 안내 뒤 바로 다시 누를 수 있다 */}
              <Button
                type="button"
                size="lg"
                onClick={handleComplete}
                aria-disabled={isCompleting || undefined}
                aria-busy={isCompleting || undefined}
                aria-describedby={step2Alert ? STEP2_ERROR_ID : undefined}
                className="aria-disabled:cursor-wait aria-disabled:bg-track aria-disabled:text-ink-2 aria-disabled:hover:brightness-100"
              >
                {isCompleting ? '처리 중...' : '완료'}
                {!isCompleting && <CircleCheck aria-hidden="true" className="h-4 w-4" strokeWidth={2} />}
              </Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

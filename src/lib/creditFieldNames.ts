/**
 * 졸업 요건 학점 칸의 이름표
 *
 * 초기 설정 2단계 · '요건 수정'/'직접 입력' 폼 · 검증 메시지(화면 · API · 모델)가 모두 여기서 칸 이름을 가져온다.
 * 묶음 제목이 뜻을 맡고 칸 이름은 짧게 쓴다 — 같은 칸은 어느 화면에서나 같은 묶음 제목 아래 같은 이름이다.
 *
 * React 에 의존하지 않는 순수 데이터 · 함수만 둔다. priorCredits.ts 처럼 화면과 API · 모델이 함께 쓰므로
 * API 분리 시 백엔드와 프론트 양쪽에 둔다(복사).
 */

import type { MajorType } from '@/types';

/** 칸 묶음 → 화면의 묶음 제목 */
export const CREDIT_GROUP_TITLES = {
  requirement: '졸업 기준',
  secondary: '복수전공',
  minor: '부전공',
  earned: '기이수 학점',
} as const;

export type CreditGroup = keyof typeof CREDIT_GROUP_TITLES;

/** 접근성 이름에서 칸 이름 앞에 붙여 묶음을 가리키는 말 (칸 이름이 이미 이 말로 시작하면 붙이지 않는다) */
const GROUP_WORDS: Record<CreditGroup, string> = {
  requirement: '졸업 기준',
  secondary: '복수전공',
  minor: '부전공',
  earned: '기이수',
};

interface CreditFieldEntry {
  group: CreditGroup;
  /** 화면의 칸 이름 */
  label: string;
  /** 라벨 옆 짧은 설명 */
  hint?: string;
}

/** 칸(저장 키) → 묶음 · 칸 이름. 묶음 안의 순서가 화면 순서다 */
export const CREDIT_FIELDS = {
  totalCredits: { group: 'requirement', label: '졸업학점' },
  generalCredits: { group: 'requirement', label: '교양학점' },
  primaryMajorCredits: { group: 'requirement', label: '전공학점' },
  primaryMajorRequiredMin: { group: 'requirement', label: '전공핵심 (최소)' },
  secondaryMajorCredits: { group: 'secondary', label: '복수전공 학점' },
  secondaryMajorRequiredMin: { group: 'secondary', label: '복수전공핵심 (최소)' },
  minorCredits: { group: 'minor', label: '부전공 학점' },
  minorRequiredMin: { group: 'minor', label: '부전공핵심 (최소)' },
  minorPrimaryMajorMin: { group: 'minor', label: '주전공 최소 학점' },
  earnedTotalCredits: { group: 'earned', label: '졸업학점', hint: '전공+교양+기타' },
  earnedGeneralCredits: { group: 'earned', label: '교양학점' },
  earnedPrimaryMajorCredits: { group: 'earned', label: '전공학점' },
  earnedPrimaryMajorRequiredCredits: { group: 'earned', label: '전공핵심' },
  earnedSecondaryMajorCredits: { group: 'earned', label: '복수전공 학점' },
  earnedSecondaryMajorRequiredCredits: { group: 'earned', label: '복수전공핵심' },
  earnedMinorCredits: { group: 'earned', label: '부전공 학점' },
  earnedMinorRequiredCredits: { group: 'earned', label: '부전공핵심' },
} as const satisfies Record<string, CreditFieldEntry>;

export type CreditFieldKey = keyof typeof CREDIT_FIELDS;

/** 라벨 옆 짧은 설명 (없으면 undefined) */
export function creditFieldHint(field: CreditFieldKey): string | undefined {
  const entry: CreditFieldEntry = CREDIT_FIELDS[field];
  return entry.hint;
}

/**
 * 입력의 접근성 이름 — 묶음까지 담아 한 폼에 같은 칸 이름이 둘 있어도 겹치지 않는다.
 * 예: '졸업 기준 졸업학점' · '기이수 졸업학점' · '복수전공 학점' · '부전공 주전공 최소 학점'
 */
export function creditFieldAccessibleName(field: CreditFieldKey): string {
  const { group, label } = CREDIT_FIELDS[field];
  const word = GROUP_WORDS[group];
  return label.startsWith(word) ? label : `${word} ${label}`;
}

/**
 * 오류 문구 안에서 칸을 부르는 이름 — 졸업 기준 · 복수전공 · 부전공 칸은 칸 이름만, 기이수 학점 칸은 '기이수 ' + 칸 이름.
 * 같은 칸 이름의 졸업 기준 칸과 '기이수'로 구분된다. 예: '졸업학점' · '기이수 졸업학점' · '주전공 최소 학점'
 */
export function creditFieldMessageName(field: CreditFieldKey): string {
  const { group, label } = CREDIT_FIELDS[field];
  return group === 'earned' ? `${GROUP_WORDS.earned} ${label}` : label;
}

/** 전공 유형별로 화면에 그리는 묶음과 칸 (화면 순서: 졸업 기준 → 복수전공 · 부전공 → 기이수 학점) */
export function creditFieldGroups(majorType: MajorType): { group: CreditGroup; title: string; fields: CreditFieldKey[] }[] {
  const group = (key: CreditGroup, fields: CreditFieldKey[]) => ({ group: key, title: CREDIT_GROUP_TITLES[key], fields });
  return [
    group('requirement', ['totalCredits', 'generalCredits', 'primaryMajorCredits', 'primaryMajorRequiredMin']),
    ...(majorType === 'double' ? [group('secondary', ['secondaryMajorCredits', 'secondaryMajorRequiredMin'])] : []),
    ...(majorType === 'minor' ? [group('minor', ['minorCredits', 'minorRequiredMin', 'minorPrimaryMajorMin'])] : []),
    group('earned', [
      'earnedTotalCredits',
      'earnedGeneralCredits',
      'earnedPrimaryMajorCredits',
      'earnedPrimaryMajorRequiredCredits',
      ...(majorType === 'double' ? (['earnedSecondaryMajorCredits', 'earnedSecondaryMajorRequiredCredits'] as const) : []),
      ...(majorType === 'minor' ? (['earnedMinorCredits', 'earnedMinorRequiredCredits'] as const) : []),
    ]),
  ];
}

// ── 칸을 가리키는 검증 문구 ─────────────────────────────────────────────
// 화면 · API · 모델이 같은 말을 쓴다. 칸은 creditFieldMessageName 으로 부른다(묶음 이름을 되풀이하지 않는다).
// 칸 이름은 모두 받침 있는 글자(학점 · 핵심)로 끝나므로 조사는 을 · 은 · 과로 둔다
// (괄호의 '(최소)'는 조사를 정하지 않는다 — tests/credit-field-names.test.ts 가 확인한다).

const nameOf = creditFieldMessageName;

export const creditFieldMessages = {
  /** 빈칸 */
  empty: (field: CreditFieldKey) => `${nameOf(field)}을 입력해주세요.`,
  /** 숫자가 아닌 값 (API) */
  notNumber: (field: CreditFieldKey) => `${nameOf(field)}을 숫자로 입력해주세요.`,
  /** 정수가 아닌 값 */
  notInteger: (field: CreditFieldKey) => `${nameOf(field)}은 정수로 입력해주세요.`,
  /** 최솟값 미만 */
  belowMin: (field: CreditFieldKey, min: number) => `${nameOf(field)}은 ${min} 이상이어야 해요.`,
  /** 저장 값에 없음 (모델) */
  required: (field: CreditFieldKey) => `${nameOf(field)}은 필수예요.`,
  /** 함께 있어야 하는 칸이 빠짐 (API) */
  missing: (fields: CreditFieldKey[]) => {
    const names = fields.map(nameOf);
    const list = names.length === 2 ? `${names[0]}과 ${names[1]}` : names.join(', ');
    return `${list}을 입력해주세요.`;
  },
  /** field 가 limit 칸보다 큼 */
  notAbove: (field: CreditFieldKey, limit: CreditFieldKey) => `${nameOf(field)}은 ${nameOf(limit)} 이하여야 해요`,
};

/**
 * 졸업 기준의 전공 · 교양(+ 복수전공 · 부전공) 학점 합계가 졸업학점을 넘을 때.
 * 그 전공 유형에 있는 칸만 말한다 (요건 수정 폼 · 졸업요건 저장 API 가 함께 쓴다).
 */
export function creditSumOverTotalMessage(majorType: MajorType): string {
  const parts = [
    nameOf('primaryMajorCredits'),
    ...(majorType === 'double' ? [nameOf('secondaryMajorCredits')] : []),
    ...(majorType === 'minor' ? [nameOf('minorCredits')] : []),
    nameOf('generalCredits'),
  ];
  return `${parts.join(' + ')} 합계가 ${nameOf('totalCredits')}보다 많아요`;
}

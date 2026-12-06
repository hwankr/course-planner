// 졸업요건 조회 가이드 마지막 단계: 포털 졸업모의사정 표의 값 → 앱의 칸.
// 포털 이름은 사진에 보이는 글자, 앱 이름은 그 화면 소스의 글자 그대로다 (tests/help-graduation-guide.test.ts 가 확인한다).
//   onboarding: 초기 설정 2단계 '졸업 요건 설정' (src/app/(dashboard)/onboarding/page.tsx)
//   form: '요건 수정' 대화상자 (src/components/features/RequirementForm.tsx). 요건이 비어 있을 때 '직접 입력'이 여는 대화상자도 같은 폼이다
// mark: 그 값이 있는 표의 사진 강조 번호 (① 주전공 표 · ② 이수구분별 표)

interface CreditMappingRow {
  mark: number;
  portal: string;
  onboarding: string;
  form: string;
}

export interface CreditMappingGroup {
  /** 포털 표의 열 이름 */
  portal: string;
  /** 앱 화면의 칸 묶음 제목 */
  onboarding: string;
  form: string;
  rows: CreditMappingRow[];
}

export const guideCreditMapping: CreditMappingGroup[] = [
  {
    portal: '졸업기준',
    onboarding: '졸업 기준',
    form: '졸업 기준',
    rows: [
      { mark: 1, portal: '졸업학점', onboarding: '졸업학점', form: '졸업학점' },
      { mark: 1, portal: '교양학점', onboarding: '교양학점', form: '교양학점' },
      { mark: 1, portal: '전공학점', onboarding: '전공학점', form: '전공학점' },
      { mark: 2, portal: '전공핵심', onboarding: '전공핵심 최소 이수학점', form: '전공핵심 (최소)' },
    ],
  },
  {
    portal: '취득학점',
    onboarding: '취득 학점',
    form: '기이수 학점',
    rows: [
      { mark: 1, portal: '졸업학점', onboarding: '기이수 졸업학점', form: '졸업학점' },
      { mark: 1, portal: '교양학점', onboarding: '기이수 교양학점', form: '교양' },
      { mark: 1, portal: '전공학점', onboarding: '기이수 전공학점', form: '전공' },
      { mark: 2, portal: '전공핵심', onboarding: '기이수 전공핵심학점', form: '전공핵심' },
    ],
  },
];

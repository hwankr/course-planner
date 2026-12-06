// 졸업요건 조회 가이드 마지막 단계: 포털 졸업모의사정 표의 값 → 앱의 칸.
// 포털 이름은 사진에 보이는 글자다 (tests/help-graduation-guide.test.ts 가 확인한다).
// 앱 이름(묶음 제목 · 칸 이름)은 이름표(src/lib/creditFieldNames.ts)에서 가져온다. 초기 설정 2단계 '졸업 요건 설정'과
// '요건 수정' 대화상자(요건이 비어 있을 때 '직접 입력'이 여는 같은 폼)가 같은 이름표로 그리므로 앱 열은 하나다.
// mark: 그 값이 있는 표의 사진 강조 번호 (① 주전공 표 · ② 이수구분별 표)

import { CREDIT_FIELDS, CREDIT_GROUP_TITLES, type CreditFieldKey, type CreditGroup } from '@/lib/creditFieldNames';

interface CreditMappingRow {
  mark: number;
  /** 포털 표의 행 이름 */
  portal: string;
  /** 그 값을 넣는 앱의 칸 */
  field: CreditFieldKey;
  /** 앱의 칸 이름 */
  app: string;
}

export interface CreditMappingGroup {
  /** 포털 표의 열 이름 */
  portal: string;
  group: CreditGroup;
  /** 앱의 묶음 제목 */
  app: string;
  rows: CreditMappingRow[];
}

const row = (mark: number, portal: string, field: CreditFieldKey): CreditMappingRow => ({
  mark,
  portal,
  field,
  app: CREDIT_FIELDS[field].label,
});

export const guideCreditMapping: CreditMappingGroup[] = [
  {
    portal: '졸업기준',
    group: 'requirement',
    app: CREDIT_GROUP_TITLES.requirement,
    rows: [
      row(1, '졸업학점', 'totalCredits'),
      row(1, '교양학점', 'generalCredits'),
      row(1, '전공학점', 'primaryMajorCredits'),
      row(2, '전공핵심', 'primaryMajorRequiredMin'),
    ],
  },
  {
    portal: '취득학점',
    group: 'earned',
    app: CREDIT_GROUP_TITLES.earned,
    rows: [
      row(1, '졸업학점', 'earnedTotalCredits'),
      row(1, '교양학점', 'earnedGeneralCredits'),
      row(1, '전공학점', 'earnedPrimaryMajorCredits'),
      row(2, '전공핵심', 'earnedPrimaryMajorRequiredCredits'),
    ],
  },
];

/**
 * 보이는 크기는 디자인대로 두고 조작(터치·클릭) 영역만 44px 이상으로 넓히는 클래스.
 * 요소 가운데에 44px 높이(·폭) ::before 를 깔아 그 영역의 클릭이 요소로 간다(BRIEF 2절 "터치 대상 ≥44px").
 * - 세로만 넓힌다(inset-x-0): 가로로 붙은 옆 대상과 겹치지 않는다.
 * - 위아래로 (44 − 보이는 높이) / 2 만큼 나가므로, 그만큼이 자기 배치 칸 안(홈의 안쪽 여백, 자기 margin 등)이어야 한다.
 *   쓰는 곳: SegmentedControl 옵션(홈 안쪽 여백 안), Button size="xs"(위아래 margin 6px 안).
 * Tailwind가 소스에서 클래스를 찾을 수 있도록 문자열을 리터럴로 둔다.
 *
 * 원칙(T1-fix2): 넓힌 조작 영역은 그 요소가 배치에서 차지하는 자기 칸 안에 머물러야 한다.
 * 그럴 수 없으면(줄바꿈·세로로 붙는 배치) 이 클래스 대신 요소 자체를 44px 상자로 만들고
 * 보이는 모양을 안쪽 span 으로 가운데 그린다(StatusButton·Toast·SearchableSelect 선택 해제가 그렇다).
 */
export const HIT_AREA_44 =
  'relative before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2';

/** 모바일(<768)에서만 넓힌다 — 데스크톱 전용 크기(디자인이 44 미만)를 쓰는 변형용 */
export const HIT_AREA_44_MOBILE =
  'relative max-md:before:absolute max-md:before:inset-x-0 max-md:before:top-1/2 max-md:before:h-11 max-md:before:-translate-y-1/2';


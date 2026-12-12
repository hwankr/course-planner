import { StatusGlyph } from '@/components/ui/StatusChip';
import { HelpToc } from './_components/HelpToc';
import { HelpLegend } from './_components/HelpLegend';
import { HelpFigure } from './_components/HelpFigure';
import { helpFigures } from './_components/helpFigures';
import { helpSectionLabel, helpSections } from './_components/helpSections';
import {
  ArrowButtonLink,
  ArrowLink,
  BackLink,
  HelpDefinitionList,
  HelpSection,
  HelpSteps,
  HelpSubheading,
  HelpText,
  HelpUi,
} from './_components/HelpParts';

// 도움말: 머리(제목 · 설명) → [목차 | 본문 한 열(최대 880)]. 1024 미만은 목차가 본문 위 '목차' 토글.
// 단계 하나 = 동작 하나, 그림의 강조 번호와 같은 번호. 그림이 먼저, 그 번호를 설명하는 단계가 바로 아래(그림에 붙는다).
// 그림 크기 · 강조 자리는 캡처 스크립트가 만든 helpFigures 에서 읽는다.

const memberComparison = [
  {
    title: '비회원',
    member: false,
    rows: [
      { text: '로그인 없이 바로 사용', available: true },
      { text: '이 브라우저에만 저장', available: true },
      { text: '학과 통계에 반영 안 됨', available: false },
      { text: '익명 계획 열람 · 내보내기 안 됨', available: false },
    ],
  },
  {
    title: '회원',
    member: true,
    rows: [
      { text: 'Google 계정 · 이메일로 로그인', available: true },
      { text: '모든 기기에서 동기화', available: true },
      { text: '학과 통계에 익명으로 반영', available: true },
      { text: '익명 계획 열람 · 내보내기', available: true },
    ],
  },
];

/** 시작하기: 비회원 · 회원 비교 카드 (1px Line strong / 회원은 1.5px Accent, 둥글기 12) */
function MemberComparison() {
  return (
    <div className="mt-[18px] grid grid-cols-[repeat(auto-fit,minmax(min(220px,100%),1fr))] gap-3">
      {memberComparison.map((column) => (
        <div
          key={column.title}
          className={
            'flex flex-col rounded-[12px] bg-surface px-4 pt-3.5 pb-2.5 ' +
            (column.member ? 'border-[1.5px] border-accent' : 'border border-line-strong')
          }
        >
          <h3 className={'m-0 mb-1 text-[15px] leading-[22px] font-bold ' + (column.member ? 'text-accent' : 'text-ink')}>
            {column.title}
          </h3>
          <ul className="m-0 list-none p-0">
            {column.rows.map((row) => (
              <li
                key={row.text}
                className={
                  'flex min-h-10 items-center gap-2.5 py-1 text-[15px] leading-[21px] ' +
                  (row.available ? 'text-ink' : 'text-ink-2')
                }
              >
                {row.available ? (
                  <StatusGlyph status="completed" className="text-accent" />
                ) : (
                  <span aria-hidden="true" className="h-0.5 w-3.5 shrink-0 rounded-[1px] bg-control" />
                )}
                {row.text}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function HelpPage() {
  return (
    // md 미만은 상단바(52)가 위에, 하단 탭(84)이 아래에 떠 있다 — 키보드 포커스로 화면에 들어오는 링크 · 버튼(목차 · 본문 ·
    // 그림)이 그 밑에 멈추지 않게 위 64(섹션 앵커가 멈추는 자리와 같음) · 아래 96 을 비워 둔다. 앵커 이동은 섹션 기준이라 그대로.
    <div className="flex flex-col gap-3 max-md:[&_:is(a,button)]:scroll-mt-16 max-md:[&_:is(a,button)]:scroll-mb-24 md:gap-5">
      <div className="flex flex-col gap-1.5 max-md:px-1">
        <BackLink href="/planner">수강 계획으로 돌아가기</BackLink>
        {/* md 미만은 상단바가 제목을 보여준다 */}
        <h1 className="m-0 hidden text-[24px] leading-8 font-bold tracking-[-0.02em] text-ink md:block">
          YU 수강 플래너 사용 가이드
        </h1>
        {/* 문의 링크는 문장 밖 한 줄 (누르는 자리 44px) — 넓으면 설명 옆, 좁으면 아래 */}
        <div className="flex flex-wrap items-center gap-x-4">
          <p className="m-0 text-[15px] leading-[23px] text-ink-2">처음 쓰는 분을 위한 안내예요.</p>
          <ArrowLink href="/help/feedback" className="text-[14px]">
            문의 및 건의
          </ArrowLink>
        </div>
      </div>

      <div className="flex max-w-[1132px] flex-wrap items-start gap-3 md:gap-5">
        <HelpToc items={[...helpSections]} />

        <div className="flex min-w-0 max-w-[880px] flex-[999_1_480px] flex-col gap-3 md:gap-5">
          <HelpSection id="h-start" title={helpSectionLabel('h-start')}>
            <MemberComparison />

            <HelpSubheading>초기 설정</HelpSubheading>
            <HelpText>
              처음 들어오면 <HelpUi>초기 설정</HelpUi> 화면이 열려요.
            </HelpText>
            <HelpFigure
              figure={helpFigures['onboarding-step1']}
              mobile={helpFigures['onboarding-step1-mobile']}
              alt="초기 설정 1단계: 학과, 입학연도, 수강 중인 학기, 복수전공 / 부전공 입력 칸과 다음 버튼"
              caption="초기 설정 1단계"
            />
            <HelpSteps
              steps={[
                <>
                  <HelpUi>학과</HelpUi>와 <HelpUi>입학연도</HelpUi>를 입력해요.
                </>,
                <>
                  <HelpUi>수강 중인 학기</HelpUi>가 맞는지 확인해요.
                </>,
                <>
                  복수전공이나 부전공이 있으면 <HelpUi>복수전공 / 부전공</HelpUi>에서 추가하고, 새로 생긴 칸에서 그 학과도
                  골라요.
                </>,
                <>
                  <HelpUi>다음</HelpUi>을 눌러요.
                </>,
              ]}
            />
            <HelpSteps
              start={5}
              steps={[
                <>
                  <HelpUi>졸업 요건 설정</HelpUi>에서 <HelpUi>기준 연도</HelpUi>를 확인해요. <HelpUi>졸업 기준</HelpUi>에 채워진
                  값을 포털에서 조회한 값과 맞춰 보고, 다르면 직접 고쳐요.
                </>,
                <>
                  <HelpUi>기이수 학점</HelpUi>에 성적표의 이수 학점을 넣어요.
                </>,
                <>
                  <HelpUi>완료</HelpUi>를 눌러요.
                </>,
              ]}
            />
            <HelpText className="mt-2">
              졸업 요건은 나중에 <HelpUi>요건 수정</HelpUi>에서 고칠 수 있어요.
            </HelpText>
            <ArrowLink href="/help/graduation-guide" className="mt-1">
              영남대학교 포털에서 졸업요건 조회하는 방법
            </ArrowLink>
          </HelpSection>

          <HelpSection id="h-plan" title={helpSectionLabel('h-plan')}>
            <HelpText>
              <HelpUi>수강 계획</HelpUi> 화면에서 학기마다 과목을 담아요. 1–4학년 1·2학기는 처음부터 있고, 그 뒤
              학기는 <HelpUi>학기 추가</HelpUi>로 넣어요. 모바일은 <HelpUi>전체 학기 보기</HelpUi>에 있어요.
            </HelpText>

            <HelpSubheading>과목 담기</HelpSubheading>
            <HelpFigure
              figure={helpFigures['plan-add']}
              mobile={helpFigures['plan-add-mobile']}
              alt="수강 계획 화면: 2학년 2학기를 고른 상태와 과목을 담는 버튼"
              caption="2학년 2학기에 과목 담기"
            />
            <HelpSteps
              steps={[
                <>과목을 넣을 학기 이름을 눌러요. 모바일은 학년과 학기를 골라요.</>,
                <>
                  <HelpUi>과목 리스트</HelpUi>에서 과목을 찾아 + 를 눌러요. 모바일은 <HelpUi>과목 추가</HelpUi>를 눌러
                  목록을 열어요.
                </>,
              ]}
            />
            <HelpDefinitionList
              rows={[
                {
                  term: '옮기기',
                  detail: (
                    <>
                      과목을 다른 학기로 끌어다 놓아요. 모바일은 <HelpUi>전체 학기 보기</HelpUi>에서 과목을 길게 눌러
                      옮겨요.
                    </>
                  ),
                },
                {
                  term: '빼기',
                  detail: (
                    <>
                      과목의 ✕ 나 과목 리스트의 <HelpUi>추가됨</HelpUi>을 눌러요. 데스크톱에서 ✕ 는 과목에 마우스를 올리면
                      보여요.
                    </>
                  ),
                },
                {
                  term: '되돌리기',
                  detail: (
                    <>
                      담은 바로 뒤에 뜨는 알림에서 <HelpUi>실행 취소</HelpUi>를 눌러요.
                    </>
                  ),
                },
                {
                  term: '기본 블록',
                  detail: (
                    <>
                      과목 리스트에서 <HelpUi>기본 블록</HelpUi>을 누르고 이수구분의 학점을 눌러요.
                    </>
                  ),
                },
                {
                  term: '목록에 없는 과목',
                  detail: (
                    <>
                      <HelpUi>커스텀 과목 만들기</HelpUi>로 직접 넣어요.
                    </>
                  ),
                },
                {
                  term: '학기 비우기 · 삭제',
                  detail: (
                    <>
                      학기 이름 옆 ⋯ 에 있어요. 모바일은 학기 화면 아래에 있어요. <HelpUi>학기 삭제</HelpUi>는 5·6학년
                      학기만 돼요.
                    </>
                  ),
                },
                {
                  term: '이미지로 저장',
                  detail: (
                    <>
                      <HelpUi>내보내기</HelpUi>에서 <HelpUi>PNG 이미지</HelpUi>나 <HelpUi>PDF 문서</HelpUi>를 골라요.
                      회원만 쓸 수 있어요.
                    </>
                  ),
                },
              ]}
            />

            <HelpSubheading>과목 상태</HelpSubheading>
            <div className="mt-3">
              <HelpLegend />
            </div>
            <HelpFigure
              figure={helpFigures['plan-status']}
              mobile={helpFigures['plan-status-mobile']}
              alt="수강 중인 학기 드롭다운과 지난 학기 과목의 상태 메뉴(이수 · 미이수 · 성적)"
              caption="수강 중인 학기와 과목 상태 메뉴"
            />
            <HelpSteps
              steps={[
                <>
                  <HelpUi>수강 중인 학기</HelpUi>를 골라요. 화면 위에 <HelpUi>수강 중인 학기를 골라 주세요</HelpUi>가
                  보이면 거기서 고르고 <HelpUi>이대로 시작</HelpUi>을 눌러요. 그 앞 학기 과목은 이수, 그 학기는 수강중,
                  뒤 학기는 예정이 돼요.
                </>,
                <>
                  지난 학기와 수강 중인 학기 과목은 상태를 눌러 <HelpUi>성적</HelpUi>을 골라요. 성적을 넣으면 학기와 요약에 평점이 보여요.
                  학점을 받지 못했으면 <HelpUi>미이수</HelpUi>로 바꿔요.
                </>,
              ]}
            />
          </HelpSection>

          <HelpSection id="h-req" title={helpSectionLabel('h-req')}>
            <HelpText>
              <HelpUi>수강 계획</HelpUi> 화면 위 요약에서 졸업까지 남은 학점을 봐요. 남은 학점은 이수한 학점만 세고,
              담은 과목까지 더한 비율은 <HelpUi>계획 반영 시</HelpUi>에 보여요.
            </HelpText>
            <HelpFigure
              figure={helpFigures['requirements-summary']}
              mobile={helpFigures['requirements-summary-mobile']}
              alt="졸업 요건 요약: 졸업까지 남은 학점, 전공 · 교양 · 자유선택 진행 막대, 평점과 요건 수정 버튼"
              caption="졸업 요건 요약"
            />
            <HelpSteps
              steps={[
                <>
                  <HelpUi>요건 수정</HelpUi>을 눌러 졸업 기준과 기이수 학점을 고쳐요. 모바일은 연필 모양 버튼이에요.
                </>,
              ]}
            />
            <HelpDefinitionList
              rows={[
                { term: '전공핵심', detail: '전공학점 중 전공핵심으로 채워야 하는 최소 학점이에요.' },
                { term: '자유선택', detail: '졸업학점에서 전공학점(복수전공 · 부전공 학점 포함)과 교양학점을 뺀 나머지예요.' },
                { term: '기이수 학점', detail: '성적표에 이미 있는 학점이에요.' },
                {
                  term: '기이수에 반영된 마지막 학기',
                  detail: '이 학기까지 계획에서 이수인 과목은 기이수 학점에 들어 있다고 보고 두 번 세지 않아요.',
                },
              ]}
            />
            <div className="flex border-t border-line py-0.5">
              <ArrowLink href="/help/graduation-guide">영남대학교 포털에서 졸업요건 조회하는 방법</ArrowLink>
            </div>
          </HelpSection>

          <HelpSection id="h-stats" title={helpSectionLabel('h-stats')}>
            <HelpText>
              같은 학과 학생들이 많이 담은 과목을 이수구분 · 학기별로 봐요. 비율은 학과 가입자 중 그 과목을 담은
              비율이고, 직접 만든 과목은 세지 않아요.
            </HelpText>
            <HelpFigure
              figure={helpFigures['statistics-popular']}
              mobile={helpFigures['statistics-popular-mobile']}
              alt="학과 통계의 인기 과목: 이수구분 필터와 과목별 담은 학생 비율"
              caption="인기 과목"
            />
            <HelpText className="mt-5">
              회원은 <HelpUi>익명 수강계획 열람</HelpUi>에서 같은 학과 학생의 학기별 계획을 볼 수 있어요. 내 계획도
              이름 · 성적 없이 통계와 이 목록에 들어가요.
            </HelpText>
          </HelpSection>

          <HelpSection id="h-profile" title={helpSectionLabel('h-profile')}>
            <HelpDefinitionList
              className="mt-2"
              rows={[
                {
                  term: '학과 · 커리큘럼 연도',
                  detail: (
                    <>
                      바꾸면 과목 리스트가 그에 맞게 바뀌어요. 졸업 요건 학점은 저절로 다 맞춰지지 않으니{' '}
                      <HelpUi>요건 수정</HelpUi>에서 확인해요.
                    </>
                  ),
                },
                {
                  term: '복수전공 · 부전공',
                  detail: (
                    <>
                      <HelpUi>전공 설정</HelpUi>에서 넣으면 졸업 요건에 두 번째 전공이 생겨요. 학점은{' '}
                      <HelpUi>요건 수정</HelpUi>에서 확인해요.
                    </>
                  ),
                },
                {
                  term: '비회원 계획 옮기기',
                  detail: (
                    <>
                      같은 브라우저에 비회원으로 담은 과목이 있으면, 로그인해 초기 설정을 마친 뒤 가져올지 물어봐요.
                      회원 계획에 과목이 이미 있으면 묻지 않을 수 있어요. <HelpUi>가져오기</HelpUi>를 누르면 학기와
                      과목이 옮겨져요.
                    </>
                  ),
                },
              ]}
            />
          </HelpSection>

          <HelpSection id="h-contact" title={helpSectionLabel('h-contact')}>
            <HelpText>버그, 빠진 과목, 잘못된 졸업 요건을 발견하면 알려 주세요.</HelpText>
            <ArrowButtonLink href="/help/feedback" className="mt-4">
              문의 및 건의 보내기
            </ArrowButtonLink>
          </HelpSection>

          <nav aria-label="다른 페이지로 이동" className="flex flex-wrap gap-x-6 max-md:px-1">
            <BackLink href="/planner">수강 계획으로 이동</BackLink>
            <ArrowLink href="/help/graduation-guide" className="text-[14px]">
              졸업요건 조회 가이드
            </ArrowLink>
          </nav>
        </div>
      </div>
    </div>
  );
}

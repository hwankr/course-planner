import Link from 'next/link';
import ZoomableImage from '@/components/ui/ZoomableImage';
import { StatusGlyph } from '@/components/ui/StatusChip';
import { HelpToc, type HelpTocItem } from './_components/HelpToc';
import { HelpLegend } from './_components/HelpLegend';
import {
  ArrowButtonLink,
  ArrowLink,
  BackLink,
  HelpDefinitionList,
  HelpFigures,
  HelpSection,
  HelpSteps,
  HelpText,
  StepText,
} from './_components/HelpParts';

// v2 Help 아트보드: 머리(제목 · 설명) → [목차 패널 | 본문 두 열(시작하기 · 수강 계획 세우기 | 졸업요건 · 통계 · 프로필 · 문의)].
// 1024 미만은 목차가 본문 위 한 줄, 본문 두 열은 폭이 모자라면 한 열로 쌓인다.

const tocItems: HelpTocItem[] = [
  { id: 'h-start', label: '시작하기' },
  { id: 'h-plan', label: '수강 계획 세우기' },
  { id: 'h-req', label: '졸업요건 추적' },
  { id: 'h-stats', label: '학과 통계' },
  { id: 'h-profile', label: '프로필 관리' },
  { id: 'h-contact', label: '문의' },
];

const memberComparison = [
  { title: '비회원', rows: ['바로 사용 가능', '브라우저에만 저장', '통계 공유 불가'], member: false },
  { title: '회원', rows: ['Google 로그인', '모든 기기에서 동기화', '학과 통계에 반영 · 열람 가능'], member: true },
];

/** 시작하기: 비회원 · 회원 비교 카드 (1px Line strong / 회원은 1.5px Accent, 둥글기 12) */
function MemberComparison() {
  return (
    <div className="mt-[18px] grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-3">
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
            {column.rows.map((row, index) => {
              const unavailable = !column.member && index === column.rows.length - 1;
              return (
                <li
                  key={row}
                  className={
                    'flex min-h-10 items-center gap-2.5 py-1 text-[15px] leading-[21px] ' +
                    (unavailable ? 'text-ink-2' : 'text-ink')
                  }
                >
                  {unavailable ? (
                    <span aria-hidden="true" className="h-0.5 w-3.5 shrink-0 rounded-[1px] bg-control" />
                  ) : (
                    <StatusGlyph status="completed" className="text-accent" />
                  )}
                  {row}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function HelpPage() {
  return (
    // md 미만은 상단바(52)가 위에, 하단 탭(84)이 아래에 떠 있다 — 키보드 포커스로 화면에 들어오는 링크 · 버튼(목차 · 본문 ·
    // 확대 이미지)이 그 밑에 멈추지 않게 위 64(섹션 앵커가 멈추는 자리와 같음) · 아래 96 을 비워 둔다. 앵커 이동은 섹션 기준이라 그대로.
    <div className="flex flex-col gap-3 max-md:[&_:is(a,button)]:scroll-mt-16 max-md:[&_:is(a,button)]:scroll-mb-24 md:gap-5">
      <div className="flex flex-col gap-1.5 max-md:px-1">
        <BackLink href="/planner">플래너로 돌아가기</BackLink>
        {/* md 미만은 상단바가 제목을 보여준다 */}
        <h1 className="m-0 hidden text-[24px] leading-8 font-bold tracking-[-0.02em] text-ink md:block">
          YU 수강 플래너 사용 가이드
        </h1>
        <p className="m-0 max-w-[60ch] text-[15px] leading-[23px] text-ink-2">
          처음 쓰는 분을 위한 안내예요. 궁금한 점이 남으면{' '}
          <Link
            href="/help/feedback"
            className="font-semibold text-accent underline underline-offset-[3px] hover:text-accent-hover"
          >
            문의 및 건의
          </Link>
          로 보내주세요.
        </p>
      </div>

      <div className="flex max-w-[1632px] flex-wrap items-start gap-3 md:gap-5">
        <HelpToc items={tocItems} />

        <div className="flex min-w-0 flex-[999_1_480px] flex-wrap items-start gap-3 md:gap-5">
          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-3 md:gap-5">
            <HelpSection id="h-start" title="시작하기">
              <HelpText>
                비회원으로 바로 써볼 수도 있고, Google 계정으로 로그인하면 데이터가 서버에 저장돼요.
              </HelpText>
              <MemberComparison />
              <HelpText className="mt-5">
                처음 사용 시 학과 선택과 졸업요건 입력 과정을 안내합니다. 졸업요건은 언제든 수정할 수 있으니 정확하지
                않아도 괜찮습니다.
              </HelpText>
              <HelpFigures>
                <ZoomableImage
                  src="/help/onboarding-screen.png"
                  alt="초기 설정 1단계 — 컴퓨터공학과 선택과 입학연도 입력"
                  width={1344}
                  height={1192}
                />
              </HelpFigures>
            </HelpSection>

            <HelpSection id="h-plan" title="수강 계획 세우기">
              <HelpText>
                수강 플래너에서는 학기마다 과목을 배치하여 졸업까지의 수강 계획을 세울 수 있습니다.
              </HelpText>
              <HelpSteps
                steps={[
                  <StepText key="add-semester" title="학기 추가">
                    1–4학년의 1·2학기는 처음부터 있어요. 4학년 뒤에 학기가 더 필요하면 &apos;학기 추가&apos;(모바일은 전체
                    학기 보기에서)를 눌러 5·6학년 학기를 넣으세요.
                  </StepText>,
                  <StepText key="select-semester" title="학기 선택">
                    학기 이름을 누르면(모바일은 학년·학기를 고르면) 선택돼요. 과목은 선택된 학기에 추가됩니다.
                  </StepText>,
                  <StepText key="add-course" title="과목 담기">
                    과목 리스트에서 검색하고 + 를 누르거나, 학기로 끌어다 놓으세요.
                  </StepText>,
                  <StepText key="status" title="과목 상태">
                    수강 중인 학기를 고르면 앞 학기는 이수, 뒤 학기는 예정이 돼요. 학점을 못 받은 과목은 지난 학기에서 미이수로 바꿔요.
                  </StepText>,
                ]}
              />
              <HelpLegend />
              <HelpText className="mt-4">
                과목은 다른 학기로 끌어다 옮길 수 있고, ✕ 를 누르면 학기에서 빠져요. 목록에 없는 과목은 &apos;커스텀 과목
                만들기&apos;로 직접 등록할 수 있습니다.
              </HelpText>
              <HelpFigures>
                <ZoomableImage
                  src="/help/planner-semesters.png"
                  alt="수강 계획 — 2학년 1·2학기 과목과 이수·수강중·예정 상태"
                  width={1304}
                  height={1914}
                />
                <ZoomableImage
                  src="/help/course-catalog.png"
                  alt="과목 리스트 — 검색, 학과·학년·학기·이수구분 필터와 과목 추가 버튼"
                  width={616}
                  height={1600}
                />
              </HelpFigures>
            </HelpSection>
          </div>

          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-3 md:gap-5">
            <HelpSection id="h-req" title="졸업요건 추적">
              <HelpText>
                플래너 상단의 졸업요건 영역에서 카테고리별 이수 현황을 한눈에 확인할 수 있습니다. 진행률 바를 통해 각
                영역의 달성도를 실시간으로 파악하세요.
              </HelpText>
              <HelpDefinitionList
                rows={[
                  { term: '전공 · 전공핵심', detail: '전공핵심은 전공 안의 하위 요건 · 전공필수와 별도 분류' },
                  { term: '교양 · 자유선택', detail: '학과·입학년도별 기준' },
                  { term: '요건 수정', detail: '기이수 학점과 기준 학점을 직접 입력' },
                ]}
              />
              <div className="flex border-t border-line py-0.5">
                <ArrowLink href="/help/graduation-guide">영남대학교 포털에서 졸업요건 조회하는 방법</ArrowLink>
              </div>
              <HelpFigures>
                <ZoomableImage
                  src="/help/requirements-widget.png"
                  alt="졸업요건 요약 — 남은 학점과 전공·전공핵심·교양·자유선택 이수 현황"
                  width={1904}
                  height={628}
                />
              </HelpFigures>
            </HelpSection>

            <HelpSection id="h-stats" title="학과 통계">
              <HelpText>
                같은 학과 학생들이 많이 담은 과목을 이수구분과 학기별로 볼 수 있어요. 비율은 해당 학과 전체 가입자 중 그
                과목을 담은 학생의 비율이에요(빈 계획 포함).
              </HelpText>
              <HelpText>
                회원으로 로그인하면 익명 수강계획 열람에서 다른 학생의 학기별 계획을 참고할 수 있어요. 내 계획도 익명으로
                학과 통계에 반영되고, 학기별 평균 수강 현황도 볼 수 있습니다.
              </HelpText>
              <HelpFigures>
                <ZoomableImage
                  src="/help/statistics-ranking.png"
                  alt="학과 통계 — 학기·이수구분 필터와 인기 과목 순위"
                  width={1904}
                  height={1316}
                />
                <ZoomableImage
                  src="/help/statistics-overview.png"
                  alt="학과 통계 — 학기별 평균 수강 현황과 익명 수강계획 목록"
                  width={1904}
                  height={1244}
                />
              </HelpFigures>
            </HelpSection>

            <HelpSection id="h-profile" title="프로필 관리">
              <HelpText>
                학과와 커리큘럼 연도를 설정하면 과목 리스트와 졸업 요건이 내 학과 기준으로 바뀝니다. 복수전공·부전공을
                설정하면 두 번째 전공 트랙이 요건에 추가돼요.
              </HelpText>
              <HelpText>비회원에서 회원으로 전환하려면 Google 로그인을 진행하세요.</HelpText>
            </HelpSection>

            <HelpSection id="h-contact" title="문의">
              <HelpText>버그, 빠진 과목, 잘못된 졸업 요건을 발견하면 알려주세요.</HelpText>
              <ArrowButtonLink href="/help/feedback" className="mt-4">
                문의 및 건의 보내기
              </ArrowButtonLink>
            </HelpSection>
          </div>

          <nav aria-label="다른 페이지로 이동" className="flex basis-full flex-wrap gap-x-6 max-md:px-1">
            <BackLink href="/planner">플래너로 이동</BackLink>
            <ArrowLink href="/help/graduation-guide" className="text-[14px]">
              졸업요건 조회 가이드
            </ArrowLink>
          </nav>
        </div>
      </div>
    </div>
  );
}

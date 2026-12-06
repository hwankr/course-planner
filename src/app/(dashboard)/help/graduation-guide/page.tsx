import { ChevronRight, ExternalLink } from 'lucide-react';
import { HelpFigure } from '../_components/HelpFigure';
import { ArrowLink, BackLink, HelpSection, HelpSteps, HelpText, HelpUi } from '../_components/HelpParts';
import { guideCreditMapping, type CreditMappingGroup } from '../_components/guideCreditMapping';
import { guideFigures } from '../_components/guideFigures';

// 졸업요건 조회 가이드: 단계 하나 = 포털 화면 하나 = 사진 하나. 사진의 번호 강조와 단계 번호가 짝이다.
// 마지막 단계는 포털 표의 값을 앱의 어느 칸에 넣는지 보여 주는 표다.

const HOMEPAGE_URL = 'https://www.yu.ac.kr/main/index.do';

/** 홈페이지에서 졸업모의사정까지 누르는 차례 (단계 순서와 같다) */
const PATH = ['홈페이지', '포털', '종합정보시스템', '학적관리', '졸업모의사정'];

/** 포털 사진에 보이는 이름을 글자 그대로 쓸 때 (앱 이름은 HelpUi) */
function PortalUi({ children }: { children: string }) {
  return (
    <b data-portal-name="" className="font-semibold text-ink">
      {children}
    </b>
  );
}

/** 섹션 제목 앞 단계 표시: 24px 테두리 배지 (Accent, 12/700) */
function StepTitle({ badge, children }: { badge: string; children: React.ReactNode }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
      <span className="inline-flex h-6 shrink-0 items-center rounded-[7px] border border-accent bg-surface px-[9px] text-[12px] leading-none font-bold tracking-normal text-accent">
        {badge}
      </span>
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** 사진 강조와 같은 번호 칸 (Accent, 18px) */
function MarkNumber({ n }: { n: number }) {
  return (
    <span
      aria-hidden="true"
      data-mark-number={n}
      className="mt-px inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] bg-accent text-[11px] leading-none font-bold text-white tabular-nums"
    >
      {n}
    </span>
  );
}

/** 열 머리: 위에 어느 화면인지(12 Ink 2), 아래 그 화면의 묶음 이름(14/600) */
function HeadCell({ screen, children }: { screen: string; children: React.ReactNode }) {
  return (
    <th scope="col" className="pr-3 pb-2 align-bottom font-normal last:pr-0">
      <span className="block text-[12px] leading-4 text-ink-2">{screen}</span>
      <span className="block text-[14px] leading-5 font-semibold text-ink">{children}</span>
    </th>
  );
}

/** 포털 표의 값 → 앱 칸 (초기 설정 · 요건 수정) */
function CreditMappingTable({ group }: { group: CreditMappingGroup }) {
  return (
    <table className="mt-5 w-full max-w-[560px] table-fixed border-collapse text-left text-[14px] leading-5 text-ink">
      <colgroup>
        <col className="w-[30%]" />
        <col className="w-[38%]" />
        <col className="w-[32%]" />
      </colgroup>
      <thead>
        <tr>
          <HeadCell screen="포털">
            <span data-portal-name="">{group.portal}</span>
          </HeadCell>
          <HeadCell screen="초기 설정">{group.onboarding}</HeadCell>
          <HeadCell screen="요건 수정">{group.form}</HeadCell>
        </tr>
      </thead>
      <tbody>
        {group.rows.map((row) => (
          <tr key={row.portal} className="border-t border-line">
            <th scope="row" className="py-2.5 pr-3 align-top font-normal">
              <span className="flex items-start gap-1.5">
                <MarkNumber n={row.mark} />
                <span data-portal-name="" className="min-w-0">
                  {row.portal}
                </span>
              </span>
            </th>
            <td className="py-2.5 pr-3 align-top">{row.onboarding}</td>
            <td className="py-2.5 align-top">{row.form}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function GraduationGuidePage() {
  return (
    <div className="flex max-w-[880px] flex-col gap-3 md:gap-5">
      <div className="flex flex-col gap-1.5 max-md:px-1">
        <BackLink href="/help">도움말로 돌아가기</BackLink>
        {/* md 미만은 상단바가 제목('졸업 가이드')을 보여준다 (예전 PageHeader 와 같음) */}
        <h1 className="m-0 hidden text-[24px] leading-8 font-bold tracking-[-0.02em] text-ink md:block">
          영남대학교 졸업기준·취득학점 확인 방법
        </h1>
        <p className="m-0 max-w-[60ch] text-[13px] leading-[18px] text-ink-2 md:text-[14px] md:leading-5">
          포털의 졸업모의사정 화면에서 졸업기준과 취득학점을 확인해 졸업 요건에 넣어요.
        </p>
        <ol
          aria-label="찾아가는 길"
          className="m-0 mt-1 flex list-none flex-wrap items-center gap-x-1 gap-y-0.5 p-0 text-[13px] leading-5 font-semibold text-ink md:text-[14px]"
        >
          {PATH.map((name, index) => (
            <li key={name} className="inline-flex items-center gap-1">
              {index > 0 && <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-ink-2" strokeWidth={2.5} />}
              {name}
            </li>
          ))}
        </ol>
      </div>

      <HelpSection id="homepage-portal" title={<StepTitle badge="STEP 1">홈페이지에서 포털 열기</StepTitle>}>
        <a
          href={HOMEPAGE_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex min-h-11 items-center gap-1.5 self-start text-[15px] font-semibold text-accent hover:text-accent-hover"
        >
          www.yu.ac.kr
          <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2.25} />
          <span className="sr-only">(새 탭)</span>
        </a>
        <HelpSteps
          className="mt-2"
          steps={[
            <>
              홈페이지 위쪽에서 <PortalUi>로그인</PortalUi>한 뒤 <PortalUi>포털</PortalUi>을 눌러요.
            </>,
          ]}
        />
        <HelpFigure
          figure={guideFigures['yu-homepage-portal']}
          density={1}
          halo
          zoomMax={2}
          alt="영남대학교 홈페이지 위쪽 띠의 포털 · 로그인 링크"
          caption="영남대학교 홈페이지 위쪽"
        />
      </HelpSection>

      <HelpSection id="portal-system" title={<StepTitle badge="STEP 2">종합정보시스템 열기</StepTitle>}>
        <HelpSteps
          steps={[
            <>
              위쪽 메뉴에서 <PortalUi>종합정보시스템</PortalUi>을 눌러요.
            </>,
          ]}
        />
        <HelpFigure
          figure={guideFigures['yu-portal-system']}
          density={1}
          halo
          zoomMax={2}
          alt="포털시스템 위쪽 메뉴 띠의 종합정보시스템 · 강의포털 · 웹메일 · 장학 · 취업 · Y형인재"
          caption="포털시스템 위쪽 메뉴"
        />
      </HelpSection>

      <HelpSection id="audit-menu" title={<StepTitle badge="STEP 3">졸업모의사정 열기</StepTitle>}>
        <HelpSteps
          steps={[
            <>
              왼쪽 메뉴에서 <PortalUi>학적관리</PortalUi>를 눌러요.
            </>,
            <>
              펼쳐진 목록 아래쪽의 <PortalUi>졸업모의사정</PortalUi>을 눌러요.
            </>,
          ]}
        />
        <HelpFigure
          figure={guideFigures['yu-audit-menu']}
          density={1}
          halo
          zoomMax={2}
          alt="종합정보시스템 왼쪽 메뉴의 학적관리와 그 아래 목록의 졸업모의사정"
          caption="종합정보시스템 왼쪽 메뉴"
        />
      </HelpSection>

      <HelpSection id="audit-check" title={<StepTitle badge="STEP 4">값을 앱에 옮기기</StepTitle>}>
        <HelpSteps
          steps={[
            <>
              <PortalUi>주전공</PortalUi> 표에서 <PortalUi>졸업기준</PortalUi>과 <PortalUi>취득학점</PortalUi>을 봐요.
            </>,
            <>
              <PortalUi>이수구분별 졸업가능학점 및 취득학점</PortalUi> 표에서 <PortalUi>전공핵심</PortalUi> 줄을 봐요.
            </>,
          ]}
        />
        <HelpFigure
          figure={guideFigures['yu-audit-tables']}
          density={1}
          halo
          zoomMax={2}
          alt="졸업모의사정 화면의 주전공 표와 이수구분별 졸업가능학점 및 취득학점 표"
          caption="졸업모의사정 화면 · 취득학점 값은 가렸어요"
        />
        <HelpText className="mt-5">
          <HelpUi>초기 설정</HelpUi>의 <HelpUi>졸업 요건 설정</HelpUi>이나 <HelpUi>수강 계획</HelpUi>의{' '}
          <HelpUi>요건 수정</HelpUi>에서 아래 칸에 넣어요. 모바일은 연필 모양 버튼이에요. 졸업 요건이 비어 있으면{' '}
          <HelpUi>요건 수정</HelpUi> 대신 <HelpUi>직접 입력</HelpUi>을 눌러요.
        </HelpText>
        {guideCreditMapping.map((group) => (
          <CreditMappingTable key={group.portal} group={group} />
        ))}
        <HelpText className="mt-4">
          계획에서 이수인 과목이 <PortalUi>취득학점</PortalUi>에 이미 들어 있으면 <HelpUi>요건 수정</HelpUi>에서{' '}
          <HelpUi>기이수에 반영된 마지막 학기</HelpUi>를 골라요.
        </HelpText>
        <div className="mt-5 flex border-t border-line py-0.5">
          <ArrowLink href="/planner">졸업 요건 입력하러 가기</ArrowLink>
        </div>
      </HelpSection>
    </div>
  );
}

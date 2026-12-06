'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useSession } from 'next-auth/react';
import { ArrowRight } from 'lucide-react';
import type { RequirementCategory } from '@/types';
import { useGuestStore } from '@/stores/guestStore';
import { cn } from '@/lib/utils';
import { LogoMark } from '@/components/ui/LogoMark';
import {
  CATEGORY_INK_TEXT_CLASS,
  CATEGORY_NAMES,
  CATEGORY_ORDER,
  CATEGORY_SOLID_BG_CLASS,
  CATEGORY_TINT_BG_CLASS,
} from '@/components/ui/CategoryDot';
import { LandingPreview } from '@/app/_components/LandingPreview';
import { EXAMPLE_PLAN, PlanBlocks } from '@/app/_components/PlanBlocks';
import { DragArt, PeerPlansArt, RequirementArt, StatisticsArt } from '@/app/_components/LandingFeatureArt';

const FEATURES = [
  {
    title: '드래그앤드롭 플래너',
    description:
      '직관적인 드래그앤드롭으로 학기별 과목을 손쉽게 배치하세요. 마우스 하나로 과목을 원하는 학기에 끌어놓기만 하면 돼요.',
    Art: DragArt,
  },
  {
    title: '졸업 요건 추적',
    description: '전공필수, 교양, 자유선택 등 모든 졸업 요건을 한눈에 확인하세요.',
    Art: RequirementArt,
  },
  {
    title: '다른 사람들의 수강 계획 참고',
    description: '같은 학과 학생들의 수강 계획을 참고하여 나만의 최적 로드맵을 설계하세요.',
    Art: PeerPlansArt,
  },
  {
    title: '통계 기반 의사결정',
    description: '학과별 인기 과목, 학기별 수강 통계를 확인하고 데이터에 기반한 수강 결정을 내리세요.',
    Art: StatisticsArt,
  },
];

const STEPS: { title: string; description: string; category: RequirementCategory }[] = [
  { title: '가입', description: 'Google 계정이나 이메일로 가입하거나, 비회원으로 바로 체험해보세요.', category: 'major_required' },
  { title: '계획', description: '과목을 검색하고 드래그앤드롭으로 학기별로 배치하세요.', category: 'major_elective' },
  { title: '완성', description: '졸업 요건 달성률을 확인하고 최적의 로드맵을 완성하세요.', category: 'general_required' },
];

const SEMESTER_LABELS = ['1-1', '1-2', '2-1', '2-2', '3-1', '3-2', '4-1', '4-2'];

// 디자인 Landing: 내용 최대 폭 1280, 좌우 여백 32 (모바일 20)
const CONTAINER = 'mx-auto w-full max-w-[1280px] px-5 md:px-8';
const SECTION_TITLE = 'm-0 text-[clamp(30px,3vw,40px)] leading-[1.2] font-bold tracking-[-0.03em] text-balance';
// 남색 면 위 글자 링크 (서비스 소개 · 사용 방법 · 도움말)
const NAV_LINK =
  'on-navy hidden min-h-11 items-center text-[15px] font-medium text-on-navy-2 no-underline hover:text-white md:inline-flex';
// 남색 면 위 흰 버튼 (시작하기 · 플래너로 이동): 40 · 14/700, 모바일 조작 높이 44
const NAV_BUTTON =
  'on-navy inline-flex h-10 items-center rounded-[10px] bg-surface px-4 text-[14px] font-bold text-navy no-underline hover:brightness-[.92] max-md:h-11';

/**
 * 남색 면 위 큰 행동: 흰 '로그인하고 시작하기'(56 · 17/700 · 둥글기 12) + 글자 '비회원으로 체험하기 →'.
 * 안내(note)는 비회원 체험에 대한 말이라 그 글자 바로 아래에 붙인다.
 * 글자 버튼을 흰 버튼과 같은 높이(56)로 두어 두 글자 줄의 가운데를 맞추고, 안내는 위로 당겨 글자에 붙인다.
 */
function StartActions({ onGuest, note, className }: { onGuest: () => void; note: string; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-start gap-x-7 gap-y-2.5', className)}>
      <Link
        href="/login"
        className="on-navy inline-flex h-14 items-center justify-center rounded-[12px] bg-surface px-7 text-[17px] font-bold text-navy no-underline hover:brightness-[.92]"
      >
        로그인하고 시작하기
      </Link>
      <div className="flex flex-col items-start">
        <button
          type="button"
          onClick={onGuest}
          className="on-navy inline-flex h-14 cursor-pointer items-center gap-1.5 text-[16px] font-semibold text-white"
        >
          비회원으로 체험하기
          <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
        </button>
        <span className="-mt-2.5 text-[13px] leading-[18px] text-on-navy-2">{note}</span>
      </div>
    </div>
  );
}

export default function Home() {
  const router = useRouter();
  const { status } = useSession();
  const enterGuestMode = useGuestStore((s) => s.enterGuestMode);

  // 로그인된 사용자는 플래너로 리다이렉트
  useEffect(() => {
    if (status === 'authenticated') {
      router.push('/planner');
    }
  }, [status, router]);

  const handleGuestMode = () => {
    enterGuestMode();
    window.location.href = '/planner';
  };

  return (
    <main className="flex flex-col bg-surface text-ink">
      <div className="bg-navy text-white">
        <header className={cn(CONTAINER, 'flex min-h-[76px] flex-wrap items-center justify-between gap-x-6 gap-y-3 py-3.5')}>
          <Link
            href="/"
            className="on-navy inline-flex min-h-11 items-center gap-2.5 text-[16px] font-bold tracking-[-0.02em] text-white no-underline"
          >
            <LogoMark onNavy />
            YU 수강 플래너
          </Link>
          <nav aria-label="페이지 메뉴" className="flex flex-wrap items-center gap-x-7 gap-y-2">
            <a href="#service" className={NAV_LINK}>
              서비스 소개
            </a>
            <a href="#how" className={NAV_LINK}>
              사용 방법
            </a>
            <Link href="/help" className={NAV_LINK}>
              도움말
            </Link>
            {status === 'authenticated' ? (
              <Link href="/planner" className={NAV_BUTTON}>
                플래너로 이동
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="on-navy inline-flex min-h-11 items-center justify-center text-[15px] font-semibold text-white no-underline max-md:min-w-11"
                >
                  로그인
                </Link>
                <Link href="/login" className={NAV_BUTTON}>
                  시작하기
                </Link>
              </>
            )}
          </nav>
        </header>

        <section
          aria-labelledby="hero-title"
          className={cn(CONTAINER, 'flex flex-wrap items-end gap-x-16 gap-y-10 pt-10 md:pt-14')}
        >
          {/* 문장과 그림이 나란할 때(내용 폭 ≥ 480 + 64 + 420)만 문장 아래를 띄워 그림 바닥과 어긋나게 둔다 */}
          <div className="flex min-w-0 flex-[1_1_480px] flex-col min-[1028px]:pb-[88px]">
            <h1
              id="hero-title"
              className="m-0 text-[clamp(40px,5vw,68px)] leading-[1.1] font-bold tracking-[-0.035em] text-balance"
            >
              <span className="block">영남대학교 생활을</span>
              <span className="block text-on-navy-accent">스마트하게 설계하다.</span>
            </h1>
            <p className="m-0 mt-6 max-w-[520px] text-[17px] leading-[27px] text-pretty text-on-navy-2 md:mt-7 md:text-[19px] md:leading-[30px]">
              1학년부터 졸업까지, 수강 계획을 한눈에 세우세요. 다른 사람들의 수강 이력을 참고하고, 나만의 졸업 로드맵을 완성하세요.
            </p>
            <StartActions
              onGuest={handleGuestMode}
              note="비회원 데이터는 이 브라우저에만 저장돼요"
              className="mt-8 md:mt-9"
            />
          </div>

          <figure className="m-0 flex min-w-0 flex-[1_1_420px] flex-col gap-3 pb-12">
            <PlanBlocks columns={EXAMPLE_PLAN} size="lg" rise />
            <div
              aria-hidden="true"
              className="grid grid-cols-8 gap-2.5 text-center text-[13px] leading-[18px] font-semibold text-on-navy-2"
            >
              {SEMESTER_LABELS.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <figcaption className="text-[13px] leading-[19px] text-on-navy-2">
              예시 · 컴퓨터공학과 4년 계획. 블록 하나가 과목 하나, 색은 이수구분, 테두리만 있는 블록은 아직 예정인 과목이에요.
            </figcaption>
            <ul
              aria-label="이수구분 색"
              className="m-0 flex list-none flex-wrap gap-x-3.5 gap-y-1.5 p-0 text-[12px] leading-4 text-on-navy-2"
            >
              {CATEGORY_ORDER.map((category) => (
                <li key={category} className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className={cn('h-2.5 w-2.5 rounded-[3px]', CATEGORY_SOLID_BG_CLASS[category])} />
                  {CATEGORY_NAMES[category]}
                </li>
              ))}
            </ul>
          </figure>
        </section>
      </div>

      <section aria-label="서비스 화면 미리보기" className="bg-ground">
        <div className={cn(CONTAINER, 'pt-10 pb-12 md:pt-14 md:pb-[72px]')}>
          <LandingPreview />
        </div>
      </section>

      <section id="service" aria-labelledby="service-title" className="scroll-mt-4 bg-ground">
        <div className={cn(CONTAINER, 'flex flex-col pt-6 pb-20 md:pb-[104px]')}>
          <h2 id="service-title" className={SECTION_TITLE}>
            왜 YU 수강 플래너인가요?
          </h2>
          <p className="m-0 mt-3 text-[17px] leading-[26px] text-ink-2">
            학생들의 수강 계획을 체계적으로 관리할 수 있는 핵심 기능들
          </p>
          <ul className="m-0 mt-10 grid list-none grid-cols-[repeat(auto-fit,minmax(min(480px,100%),1fr))] gap-x-14 gap-y-12 p-0 md:mt-12">
            {FEATURES.map(({ title, description, Art }) => (
              <li key={title} className="flex flex-wrap items-center gap-x-7 gap-y-5">
                <Art />
                <div className="flex min-w-0 flex-[1_1_240px] flex-col gap-2">
                  <h3 className="m-0 text-[22px] leading-[30px] font-bold tracking-[-0.02em]">{title}</h3>
                  <p className="m-0 text-[16px] leading-[26px] text-pretty text-ink-2">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="how" aria-labelledby="how-title" className="scroll-mt-4">
        <div className={cn(CONTAINER, 'flex flex-col py-16 md:py-24')}>
          <h2 id="how-title" className={SECTION_TITLE}>
            이렇게 사용하세요
          </h2>
          <ol className="m-0 mt-10 grid list-none grid-cols-[repeat(auto-fit,minmax(min(260px,100%),1fr))] gap-x-12 gap-y-10 p-0 md:mt-12">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex flex-col items-start">
                <span
                  aria-hidden="true"
                  className={cn(
                    'inline-flex h-14 w-14 items-center justify-center rounded-[14px] text-[26px] font-bold',
                    CATEGORY_TINT_BG_CLASS[step.category],
                    CATEGORY_INK_TEXT_CLASS[step.category]
                  )}
                >
                  {i + 1}
                </span>
                <h3 className="m-0 mt-5 text-[20px] leading-7 font-bold tracking-[-0.02em]">
                  <span className="sr-only">{i + 1}단계 · </span>
                  {step.title}
                </h3>
                <p className="m-0 mt-2 text-[16px] leading-[26px] text-pretty text-ink-2">{step.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="cta-title" className="bg-navy text-white">
        <div className={cn(CONTAINER, 'flex flex-wrap items-end justify-between gap-10 pt-16 pb-20 md:pt-[88px] md:pb-24')}>
          <div className="flex max-w-[600px] flex-col">
            <h2
              id="cta-title"
              className="m-0 text-[clamp(32px,3.4vw,46px)] leading-[1.16] font-bold tracking-[-0.03em] text-balance"
            >
              수강 계획을 시작하세요
            </h2>
            <p className="m-0 mt-4 text-[17px] leading-[27px] text-pretty text-on-navy-2">
              지금이 가장 빨라요. 체계적인 수강 계획으로 졸업까지의 여정을 한눈에 관리하세요.
            </p>
          </div>
          <StartActions onGuest={handleGuestMode} note="가입 없이 바로 체험 가능" />
        </div>
      </section>
    </main>
  );
}

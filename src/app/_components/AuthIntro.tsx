import Link from 'next/link';
import type { RequirementCategory } from '@/types';
import { cn } from '@/lib/utils';
import { LogoMark } from '@/components/ui/LogoMark';
import { CATEGORY_SOLID_BG_CLASS } from '@/components/ui/CategoryDot';
import { EXAMPLE_PLAN, PlanBlocks } from './PlanBlocks';

interface AuthIntroFeature {
  title: string;
  description: string;
}

interface AuthIntroProps {
  features: AuthIntroFeature[];
}

// 특징 줄 앞의 색 표식 (디자인: 전공핵심 · 전공선택 · 교양필수 순)
const FEATURE_MARKS: RequirementCategory[] = ['major_required', 'major_elective', 'general_required'];

/**
 * (auth) 그룹 공용 남색 소개 면 (디자인 Login 왼쪽 면):
 * 로고 → 큰 문장 → 특징 3줄 → 맨 아래 4년 계획 예시 블록 그림.
 * 1440 에서 flex 1 1 480 · 여백 36/64/44 · 간격 40. 좁은 폭에서는 로그인 면 위에 쌓인다.
 */
export function AuthIntro({ features }: AuthIntroProps) {
  return (
    <section
      aria-label="서비스 소개"
      className="flex min-w-0 flex-[1_1_480px] flex-col gap-8 bg-navy px-5 pt-6 pb-8 text-white sm:px-8 md:gap-10 md:px-16 md:pt-9 md:pb-11"
    >
      <Link
        href="/"
        className="on-navy inline-flex items-center gap-2.5 self-start text-[16px] leading-[22px] font-bold tracking-[-0.02em] text-white no-underline max-md:min-h-11"
      >
        <LogoMark onNavy />
        YU 수강 플래너
      </Link>

      <div className="flex max-w-[560px] flex-col gap-8 md:mt-3">
        <h2 className="m-0 text-[clamp(32px,3.2vw,46px)] leading-[1.16] font-bold tracking-[-0.03em] text-balance">
          <span className="block">영남대학교 생활을</span>
          <span className="block text-on-navy-accent">스마트하게 설계하다.</span>
        </h2>
        <ul className="m-0 flex list-none flex-col p-0">
          {features.map((feature, i) => (
            <li
              key={feature.title}
              className="flex items-start gap-3.5 border-t border-white/14 py-4 last:border-b"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'mt-1.5 h-3 w-3 shrink-0 rounded-[3px]',
                  CATEGORY_SOLID_BG_CLASS[FEATURE_MARKS[i % FEATURE_MARKS.length]]
                )}
              />
              <span className="flex min-w-0 flex-col gap-[3px]">
                <span className="text-[16px] leading-6 font-semibold">{feature.title}</span>
                <span className="text-[14px] leading-5 text-on-navy-2">{feature.description}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* 장식 그림 — 좁은 폭에서는 로그인 면이 먼저 보이도록 생략한다 */}
      <figure className="m-0 mt-auto hidden max-w-[560px] flex-col gap-2.5 md:flex">
        <PlanBlocks columns={EXAMPLE_PLAN} size="md" />
        <figcaption className="flex justify-between gap-3 text-[12px] leading-4 text-on-navy-2">
          <span>1학년</span>
          <span>예시 계획 · 4년 130학점</span>
          <span>4학년</span>
        </figcaption>
      </figure>
    </section>
  );
}

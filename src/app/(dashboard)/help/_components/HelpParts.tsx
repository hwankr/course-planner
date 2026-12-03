import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { cn } from '@/lib/utils';

// v2 도움말 (Help 아트보드): 섹션마다 흰 패널(1px Line, 둥글기 16, 여백 24 — 모바일 16),
// 제목 19/26 700 (모바일 17/24), 본문 15/24 Ink 2 (최대 68자), 단계는 28px 번호 칸 + 위 1px Line.

/** 도움말 섹션 패널. 앵커로 이동할 때 모바일 상단바(52) 아래, 데스크톱은 위 20 띄운다. */
export function HelpSection({
  id,
  title,
  children,
  className,
}: {
  id: string;
  title: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn(
        'flex min-w-0 scroll-mt-16 flex-col rounded-2xl border border-line bg-surface p-4 md:scroll-mt-5 md:p-6',
        className
      )}
    >
      {/* tabIndex -1: 목차에서 항목을 고르면(모든 폭) 포커스가 이 제목으로 온다 — 앵커 이동만으로는 body 로 돌아간다 */}
      <h2
        id={`${id}-title`}
        tabIndex={-1}
        className="m-0 text-[17px] leading-6 font-bold tracking-[-0.02em] text-ink md:text-[19px] md:leading-[26px]"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/** 본문 15/24 Ink 2, 최대 68자 */
export function HelpText({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p className={cn('m-0 mt-1.5 max-w-[68ch] text-[15px] leading-6 text-pretty text-ink-2', className)}>{children}</p>
  );
}

/** 번호 단계: 28px 번호 칸(1.5px Ink, 둥글기 8, 14/700) + 본문 15/24, 행 위아래 14 · 위 1px Line */
export function HelpSteps({ steps, className }: { steps: React.ReactNode[]; className?: string }) {
  return (
    <ol className={cn('m-0 mt-4 flex list-none flex-col p-0', className)}>
      {steps.map((step, index) => (
        <li key={index} className="flex items-start gap-3.5 border-t border-line py-3.5">
          <span
            aria-hidden="true"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border-[1.5px] border-ink bg-surface text-[14px] font-bold text-ink"
          >
            {index + 1}
          </span>
          <span className="min-w-0 pt-0.5 text-[15px] leading-6 [overflow-wrap:anywhere] text-ink">{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** 이름 — 설명 형식의 단계 본문 */
export function StepText({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <span className="font-bold">{title}</span> — {children}
    </>
  );
}

/** 이름 · 설명 행 (min 48, 위 1px Line): 왼쪽 15/600 · 오른쪽 14 Ink 2, 좁으면 줄바꿈 */
export function HelpDefinitionList({ rows }: { rows: { term: React.ReactNode; detail: React.ReactNode }[] }) {
  return (
    <dl className="m-0 mt-4 flex flex-col">
      {rows.map((row, index) => (
        <div
          key={index}
          className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-line py-1.5"
        >
          <dt className="text-[15px] font-semibold text-ink">{row.term}</dt>
          <dd className="m-0 text-[14px] leading-5 text-ink-2">{row.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 화살표가 붙은 Accent 글자 링크 (15/600, 높이 44) */
export function ArrowLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 self-start text-[15px] font-semibold text-accent hover:text-accent-hover',
        className
      )}
    >
      {children}
      <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={2.5} />
    </Link>
  );
}

/**
 * 채운 주 행동 링크 (46 · 15/600 + 화살표 16) — 문의 섹션 '문의 및 건의 보내기'.
 * Button(primary · lg)과 같은 모양. 도움말은 서버 컴포넌트라 클라이언트 모듈의 buttonVariants 를 부를 수 없어 클래스를 옮겨 적는다.
 */
export function ArrowButtonLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex h-[46px] items-center justify-center gap-2 self-start rounded-[10px] bg-accent px-[22px] text-[15px] font-semibold whitespace-nowrap text-white hover:brightness-[.92]',
        className
      )}
    >
      {children}
      <ArrowRight aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
    </Link>
  );
}

/** 복귀 글자 링크: ArrowLeft 14 + 14/600 Ink 2 (모바일 높이 44) */
export function BackLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        'inline-flex min-h-11 items-center gap-1 self-start text-[14px] font-semibold text-ink-2 hover:text-ink md:min-h-8',
        className
      )}
    >
      <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.5} />
      {children}
    </Link>
  );
}

/** 스크린샷 묶음 */
export function HelpFigures({ children }: { children: React.ReactNode }) {
  return <div className="mt-5 flex flex-col gap-4">{children}</div>;
}

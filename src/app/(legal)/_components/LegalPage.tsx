import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

interface LegalPageProps {
  title: string;
  /** 시행일 문구 (예: '시행일: 2026년 2월 9일') */
  effectiveDate: string;
  /** 돌아가기 링크 글자 */
  backLabel: string;
  children: React.ReactNode;
}

/**
 * 약관 · 개인정보처리방침 공용 틀 (v2 언어: Help 와 같은 긴 글 패널).
 * 돌아가기 링크 → 제목 28/36 700 + 시행일 13/18 Ink 2 → 흰 패널(1px Line, 둥글기 16) 안 본문 15/24.
 */
export function LegalPage({ title, effectiveDate, backLabel, children }: LegalPageProps) {
  return (
    <main className="min-h-screen bg-surface text-ink">
      <div className="mx-auto flex w-full max-w-[800px] flex-col px-5 pt-6 pb-16 md:px-8 md:pt-10 md:pb-24">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 self-start text-[14px] font-semibold text-accent no-underline hover:text-accent-hover"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
          {backLabel}
        </Link>

        <header className="mt-3 flex flex-col gap-1 md:mt-5">
          <h1 className="m-0 text-[28px] leading-9 font-bold tracking-[-0.02em] text-ink">{title}</h1>
          <p className="m-0 text-[13px] leading-[18px] text-ink-2">{effectiveDate}</p>
        </header>

        <article className="mt-5 rounded-2xl border border-line bg-surface px-4 py-6 md:mt-6 md:px-10 md:py-9">
          <div className="space-y-9 text-[15px] leading-6 text-ink">{children}</div>
        </article>
      </div>
    </main>
  );
}

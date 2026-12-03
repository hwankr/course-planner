import type { Metadata } from 'next';
import Link from 'next/link';
import { LogoMark } from '@/components/ui/LogoMark';

export const metadata: Metadata = {
  title: '페이지를 찾을 수 없음 | YU 수강 플래너',
  description: '요청하신 페이지가 존재하지 않거나 이동되었습니다. YU 수강 플래너로 돌아가세요.',
};

// v2 언어: 로고(막대 3개) · 제목 28/36 700 · 설명 15/24 Ink 2 · 채운 주 버튼 46 (Login · Profile 과 같은 크기)
export default function NotFound() {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center gap-7 bg-surface px-5 py-16 text-center text-ink">
      <Link
        href="/"
        className="inline-flex min-h-11 items-center gap-2.5 text-[16px] font-bold tracking-[-0.02em] text-ink no-underline"
      >
        <LogoMark />
        YU 수강 플래너
      </Link>
      <div className="flex max-w-[480px] flex-col items-center gap-2">
        <span className="text-[44px] leading-[52px] font-bold tracking-[-0.03em] text-navy tabular-nums">404</span>
        <h1 className="m-0 text-[28px] leading-9 font-bold tracking-[-0.02em]">페이지를 찾을 수 없음</h1>
        <p className="m-0 text-[15px] leading-6 text-ink-2">요청하신 페이지가 존재하지 않거나 이동되었습니다.</p>
      </div>
      <Link
        href="/planner"
        className="inline-flex h-[46px] items-center justify-center rounded-[10px] bg-accent px-[22px] text-[15px] font-semibold text-white no-underline hover:brightness-[.92]"
      >
        수강 플래너로 이동
      </Link>
    </main>
  );
}

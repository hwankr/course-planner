import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '졸업 가이드 | YU 수강 플래너',
  description: '영남대학교 포털에서 졸업기준과 취득학점을 찾아 졸업 요건에 넣는 방법이에요.',
};

export default function PageLayout({ children }: { children: React.ReactNode }) {
  return children;
}

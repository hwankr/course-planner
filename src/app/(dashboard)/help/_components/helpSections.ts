import type { HelpTocItem } from './HelpToc';

/** 도움말 섹션 (목차와 본문이 같이 쓴다 — 순서 · id · 제목이 한 곳에서 정해진다) */
export const helpSections = [
  { id: 'h-start', label: '시작하기' },
  { id: 'h-plan', label: '수강 계획 세우기' },
  { id: 'h-req', label: '졸업요건' },
  { id: 'h-stats', label: '학과 통계' },
  { id: 'h-profile', label: '프로필' },
  { id: 'h-contact', label: '문의' },
] as const satisfies readonly HelpTocItem[];

type HelpSectionId = (typeof helpSections)[number]['id'];

/** 섹션 제목 (목차 항목과 같은 글자) */
export function helpSectionLabel(id: HelpSectionId) {
  return helpSections.find((section) => section.id === id)!.label;
}

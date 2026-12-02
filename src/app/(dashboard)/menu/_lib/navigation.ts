import {
  CalendarCheck,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  CircleHelp,
  FileText,
  Menu,
  MessageCircle,
  ShieldCheck,
  User,
  type LucideIcon,
} from 'lucide-react';

// 대시보드 셸(사이드바 · 모바일 상단바 · 하단 탭)과 모바일 '전체' 화면이 함께 쓰는 메뉴 정의.
// 아이콘은 v2 아트보드의 글리프와 같은 모양의 lucide 아이콘이다.

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
}

/** 주 메뉴 (사이드바 40px 행 · 하단 탭 앞 세 칸) */
export const primaryNavigation: NavItem[] = [
  { name: '수강 계획', href: '/planner', icon: CalendarCheck },
  { name: '학사 일정', href: '/calendar', icon: CalendarDays },
  { name: '학과 통계', href: '/statistics', icon: ChartNoAxesColumnIncreasing },
];

/** 보조 메뉴 (사이드바 36px 행 · '전체' 화면 메뉴 패널) */
export const secondaryNavigation: NavItem[] = [
  { name: '도움말', href: '/help', icon: CircleHelp },
  { name: '문의 및 건의', href: '/help/feedback', icon: MessageCircle },
  { name: '업데이트 소식', href: '/patch-notes', icon: FileText },
];

/** 관리자 진입 (역할이 admin일 때만) */
export const adminNavigation: NavItem[] = [{ name: '관리자', href: '/admin', icon: ShieldCheck }];

export const profileNavItem: NavItem = { name: '프로필', href: '/profile', icon: User };

/** 모바일 하단 탭의 네 번째 칸: 하단 탭이 그대로 보이는 '전체' 화면 */
export const menuNavItem: NavItem = { name: '전체', href: '/menu', icon: Menu };

/** '전체' 탭이 활성으로 보이는 경로 ('전체' 화면과 그 안 항목들의 화면) */
export const allMenuPaths = ['/menu', '/profile', '/help', '/patch-notes', '/admin'];

// 모바일 상단바 제목. 가장 구체적인(긴) 경로가 우선한다.
export const mobilePageTitles: Record<string, string> = {
  '/planner': '수강 계획',
  '/calendar': '학사 일정',
  '/statistics': '학과 통계',
  '/menu': '전체',
  '/profile': '프로필',
  '/help': '도움말',
  '/help/feedback': '문의 및 건의',
  '/help/graduation-guide': '졸업 가이드',
  '/patch-notes': '업데이트 소식',
  '/admin': '관리자 대시보드',
  '/admin/courses': '과목 관리',
  '/admin/departments': '학과 관리',
  '/admin/requirements': '졸업 요건 관리',
  '/admin/users': '사용자 관리',
  '/admin/feedback': '피드백 관리',
  '/admin/patch-notes': '업데이트 소식 관리',
};

/** 자체 h1을 가진 화면: 모바일 상단바는 제목 대신 워드마크를 보여 제목 중복을 피한다. */
export const mobileWordmarkPaths = ['/onboarding'];

export function matchesPath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + '/');
}

/** 여러 항목이 겹쳐 매칭될 때(/help 와 /help/feedback) 가장 구체적인 href 하나만 활성으로 본다. */
export function getActiveHref(pathname: string, hrefs: string[]): string | undefined {
  return hrefs
    .filter((href) => matchesPath(pathname, href))
    .sort((a, b) => b.length - a.length)[0];
}

export function getMobilePageTitle(pathname: string): string {
  const href = getActiveHref(pathname, Object.keys(mobilePageTitles));
  return href ? mobilePageTitles[href] : 'YU 수강 플래너';
}

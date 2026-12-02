import { cn } from '@/lib/utils';

export interface LogoMarkProps {
  /** 한 변 크기(px). 기본 22 (사이드바 · 푸터) */
  size?: number;
  /** 남색 면 위(푸터·로그인 소개 면): 세 번째 막대를 흰색으로 */
  onNavy?: boolean;
  className?: string;
}

/**
 * YU 수강 플래너 로고 마크 — 높이가 다른 막대 3개 (전공선택 주황 · 전공핵심 분홍 · 남색).
 * 장식용(aria-hidden). 옆에 "YU 수강 플래너" 글자를 함께 둔다.
 */
export function LogoMark({ size = 22, onNavy = false, className }: LogoMarkProps) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 22 22"
      className={cn('shrink-0', className)}
    >
      <rect x="1" y="12" width="6" height="9" rx="1.5" className="fill-cat-major-elective" />
      <rect x="8" y="6" width="6" height="15" rx="1.5" className="fill-cat-major-required" />
      <rect x="15" y="1" width="6" height="20" rx="1.5" className={onNavy ? 'fill-white' : 'fill-navy'} />
    </svg>
  );
}

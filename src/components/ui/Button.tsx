'use client';

import { forwardRef } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { HIT_AREA_44 } from './hitArea';

// v2 (Components "버튼" After):
// 채운 버튼은 화면의 주 행동 하나(Accent), 보조 행동은 1px Control 테두리,
// 되돌리기 어려운 행동은 빨강 글자. 둥글기 10, 글자 600, 그림자·그라데이션 없음.
// 전환(색·filter 160ms ease-out)은 globals.css의 button 기본값을 쓴다.
const FILLED_DISABLED = 'disabled:bg-track disabled:text-ink-2';
const PRIMARY = `rounded-[10px] bg-accent text-white hover:brightness-[.92] ${FILLED_DISABLED}`;
const NAVY = `rounded-[10px] bg-navy text-white hover:brightness-[1.2] ${FILLED_DISABLED}`;
const OUTLINE = 'rounded-[10px] border border-control bg-surface text-ink hover:bg-fill disabled:opacity-40';
const OUTLINE_DANGER = 'rounded-[10px] border border-negative bg-surface text-negative-strong hover:bg-fill disabled:opacity-40';
const TEXT = 'rounded-[10px] bg-transparent text-ink hover:bg-fill disabled:opacity-40';
const TEXT_DANGER = 'rounded-[10px] bg-transparent text-negative-strong hover:bg-fill disabled:opacity-40';
const TEXT_PRIMARY = 'rounded-[10px] bg-transparent text-accent hover:bg-fill disabled:opacity-40';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold cursor-pointer disabled:pointer-events-none',
  {
    variants: {
      variant: {
        /** 채운 주 버튼 (Accent) */
        primary: PRIMARY,
        /** 채운 남색 버튼 — 로그인 소개 면 등 남색이 화면에 실제로 쓰인 곳에만 */
        navy: NAVY,
        /** 보조 행동: 1px Control 테두리 */
        outline: OUTLINE,
        /** 위험 보조 행동: 1px Negative 테두리 + 빨강 글자 (프로필 '계정 관리') */
        outlineDanger: OUTLINE_DANGER,
        /** 글자 버튼 (hover 시 Fill 면) */
        text: TEXT,
        /** 되돌리기 어려운 행동: 빨강 글자 */
        textDanger: TEXT_DANGER,
        /** 파랑 글자 버튼 */
        textPrimary: TEXT_PRIMARY,
        // ── 기존 호출처 호환 alias ──
        default: PRIMARY,
        destructive: TEXT_DANGER,
        secondary: 'rounded-[10px] bg-fill text-ink hover:bg-line disabled:opacity-40',
        ghost: TEXT,
        // 링크형: 크기·여백·둥글기는 HEAD 와 같게(sm 36 · default 40 상자, 좌우 10) — 색만 v2 토큰
        link: 'rounded-[8px] bg-transparent text-accent hover:text-accent-hover hover:underline underline-offset-4 disabled:opacity-40',
      },
      size: {
        /**
         * 32 · 13px — 모바일 상단바 '오늘' 같은 작은 테두리 버튼. 모든 variant 에서 상자는 32px(링크형은 그 안 글자만 보임).
         * 조작 영역은 위아래로 넓혀 44이고, 넓힌 6px을 위아래 margin(my-1.5)으로 배치에서 확보해 줄바꿈·세로 배치에서도
         * 이웃 대상을 가로채지 않는다. 모바일에서는 한 글자 라벨도 폭 44 이상(min-w-11, 내용은 가운데).
         */
        xs: `my-1.5 h-8 rounded-[9px] px-3 text-[13px] max-md:min-w-11 ${HIT_AREA_44}`,
        /** 36 · 14px */
        sm: 'h-9 px-3 text-[14px]',
        /** 40 · 14px — 테두리 보조 버튼, 위험 글자 버튼 */
        default: 'h-10 px-3.5 text-[14px]',
        /** 46 · 15px — 채운 주 버튼 */
        lg: 'h-[46px] gap-2 px-[22px] text-[15px]',
        /** 56 · 16px — 랜딩·로그인 큰 행동 */
        cta: 'h-14 gap-2 rounded-[12px] px-7 text-[16px]',
        /** 40×40 아이콘 버튼 */
        icon: 'h-10 w-10 text-[14px]',
        /** 44×44 아이콘 버튼 (모바일 상단바 등 터치 대상) */
        iconLg: 'h-11 w-11 text-[14px]',
      },
    },
    compoundVariants: [
      // 글자 버튼은 좌우 여백 12 (디자인: 초기화 padding 0 12px)
      { variant: ['text', 'textDanger', 'textPrimary', 'ghost', 'destructive'], size: ['sm', 'default'], className: 'px-3' },
      // 링크형 sm·default 는 HEAD 와 같은 좌우 10 (높이는 크기 그대로 36·40 — 높이를 덮어쓰지 않는다)
      { variant: 'link', size: ['sm', 'default'], className: 'px-2.5' },
    ],
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  isLoading?: boolean;
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, isLoading, children, disabled, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        {...props}
      >
        {isLoading ? (
          <>
            <svg
              className="h-4 w-4 animate-spin"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            로딩중...
          </>
        ) : (
          children
        )}
      </button>
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };

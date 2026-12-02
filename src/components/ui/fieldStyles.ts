import { cn } from '@/lib/utils';

/**
 * v2 입력 공통 모양 (Components "입력" After · Profile 폼):
 * 1px Control 테두리 상자, 둥글기 10, 흰 바탕, 15/500 Ink.
 * 포커스는 테두리 Accent + 바깥 2px Accent 링(offset 1).
 */
export const FIELD_BOX =
  'w-full min-w-0 rounded-[10px] border border-control bg-surface font-medium text-ink placeholder:text-ink-2 ' +
  'focus:border-accent focus:outline-2 focus:outline-offset-1 focus:outline-solid focus:outline-accent ' +
  'disabled:cursor-not-allowed disabled:border-line-strong disabled:bg-fill disabled:text-ink-2';

/**
 * 읽기 전용(Profile 이메일): Line strong 테두리 + Fill 면 + Ink 2 글자.
 * `:read-only`는 <select>에도 걸리므로 input·textarea에만 붙인다.
 */
export const FIELD_READONLY = 'read-only:border-line-strong read-only:bg-fill read-only:text-ink-2';

/** 오류 상태: 테두리와 포커스 링을 Negative로 */
export const FIELD_ERROR = 'border-negative focus:border-negative focus:outline-negative';

/** 크기: md 46·15px(폼 기본) · sm 40·14px(필터·관리자 표 위 등 좁은 데스크톱 자리, 모바일에서는 터치 대상 44) */
export const FIELD_SIZE = {
  md: 'h-[46px] px-3.5 text-[15px]',
  sm: 'h-10 px-3 text-[14px] max-md:h-11',
} as const;

export type FieldSize = keyof typeof FIELD_SIZE;

/** 보이는 라벨 13/18 600 Ink, 아래 간격 6 */
export const FIELD_LABEL = 'mb-1.5 block text-[13px] leading-[18px] font-semibold text-ink';

/** 도움말·오류 12/16 */
export function fieldHelperClass(isError?: boolean) {
  return cn('mt-1.5 text-[12px] leading-4', isError ? 'text-negative-strong' : 'text-ink-2');
}

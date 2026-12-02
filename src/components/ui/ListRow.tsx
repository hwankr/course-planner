import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ListRowProps extends React.HTMLAttributes<HTMLElement> {
  /** 렌더링할 요소 (리스트 안에서는 'li') */
  as?: 'div' | 'li';
  /** single: 한 줄 46px · double: 두 줄 min 56px(과목 행) · tall: 두 줄 min 56px(모바일) */
  size?: 'single' | 'double' | 'tall';
  /**
   * 구분선 (기본 true). v2 패널 안 행은 1px Line.
   * 'top'이면 위에 긋는다 (패널 안 첫 행 위에도 선이 필요한 디자인 — Profile '계정 정보').
   */
  divider?: boolean | 'top';
}

/** v2 행: 가로 정렬, gap 16, 1px Line 구분선 */
const ListRow = React.forwardRef<HTMLElement, ListRowProps>(
  ({ as = 'div', size = 'single', divider = true, className, ...props }, ref) => {
    const Comp = as as React.ElementType;
    return (
      <Comp
        ref={ref}
        className={cn(
          'flex items-center gap-4',
          size === 'single' && 'h-[46px]',
          size === 'double' && 'min-h-14 py-1.5',
          size === 'tall' && 'min-h-14 py-1.5',
          divider === true && 'border-b border-line',
          divider === 'top' && 'border-t border-line',
          className
        )}
        {...props}
      />
    );
  }
);
ListRow.displayName = 'ListRow';

export { ListRow };

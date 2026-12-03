'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { buttonVariants } from '@/components/ui';
import { cn } from '@/lib/utils';
import { PATCH_NOTE_PANEL } from './styles';

export function LoginNotice() {
  const pathname = usePathname();
  return (
    <div role="alert" className={cn(PATCH_NOTE_PANEL, 'items-start gap-4 py-6')}>
      <p className="m-0 text-[15px] leading-[23px] text-ink-2">로그인하면 업데이트 소식을 볼 수 있어요</p>
      <Link href={`/login?callbackUrl=${encodeURIComponent(pathname)}`} className={buttonVariants({ size: 'lg' })}>
        로그인
      </Link>
    </div>
  );
}

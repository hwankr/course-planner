'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

/** 이메일 주소를 눌러 복사한다. 기본 색은 남색 푸터(v2 Landing footer) 위 보조 글자. */
export function CopyEmail({ email, className }: { email: string; className?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(email);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={cn(
        'on-navy inline-flex min-h-11 cursor-pointer items-center text-[13px] text-on-navy-2 hover:text-white md:min-h-6',
        className
      )}
      title="클릭하여 복사"
    >
      Contact : {email}
      <span role="status" className="ml-2 text-[12px] font-semibold text-on-navy-accent">
        {copied ? '복사됨' : ''}
      </span>
    </button>
  );
}

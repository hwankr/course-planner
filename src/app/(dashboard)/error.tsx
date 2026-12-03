'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';
import { ErrorPanel } from '@/components/ErrorBoundary';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div className="flex min-h-[400px] min-w-0 items-center py-8">
      <ErrorPanel
        className="max-w-[560px]"
        title="문제가 발생했습니다"
        description="일시적인 오류가 발생했습니다. 다시 시도해주세요."
        details={process.env.NODE_ENV !== 'production' && error.message ? error.message : undefined}
        onRetry={() => reset()}
      />
    </div>
  );
}

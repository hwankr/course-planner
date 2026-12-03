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
    <div className="mx-auto flex min-h-[60vh] w-full max-w-[600px] items-center px-5 py-12 md:px-8">
      <ErrorPanel
        title="문제가 발생했습니다"
        description="일시적인 오류가 발생했습니다. 다시 시도해주세요."
        details={process.env.NODE_ENV !== 'production' && error.message ? error.message : undefined}
        onRetry={() => reset()}
      />
    </div>
  );
}

'use client';

import * as Sentry from '@sentry/nextjs';
import React from 'react';
import { CircleAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

interface ErrorPanelProps {
  title: string;
  description: string;
  /** 개발 모드에서만 넘긴다 — '오류 상세 정보'를 펼쳐 볼 수 있다 */
  details?: string;
  onRetry: () => void;
  className?: string;
}

/**
 * v2 오류 패널 (오류 화면 · ErrorBoundary 공용): 흰 패널(1px Line, 둥글기 16, 여백 24 / 모바일 16),
 * 옅은 빨강 면의 경고 표식, 제목 17/24 700, 설명 14/21 Ink 2, 채운 '다시 시도'(46).
 */
export function ErrorPanel({ title, description, details, onRetry, className }: ErrorPanelProps) {
  return (
    <div
      role="alert"
      className={cn(
        'flex w-full min-w-0 flex-col items-start gap-4 rounded-2xl border border-line bg-surface p-4 text-ink md:p-6',
        className
      )}
    >
      <span
        aria-hidden="true"
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-negative-tint text-negative-strong"
      >
        <CircleAlert className="h-5 w-5" strokeWidth={2} />
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <h2 className="m-0 text-[17px] leading-6 font-bold tracking-[-0.02em] text-ink">{title}</h2>
        <p className="m-0 text-[14px] leading-[21px] text-ink-2">{description}</p>
      </div>
      {details && (
        <details className="w-full min-w-0">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-[13px] font-semibold text-ink-2 hover:text-ink">
            오류 상세 정보
          </summary>
          <pre className="m-0 mt-1 max-h-72 overflow-auto rounded-[10px] bg-fill p-3 text-[12px] leading-[18px] break-words whitespace-pre-wrap text-ink">
            {details}
          </pre>
        </details>
      )}
      <Button type="button" size="lg" onClick={onRetry}>
        다시 시도
      </Button>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    Sentry.captureException(error, { extra: { componentStack: errorInfo.componentStack } });
  }

  handleReset = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const { error } = this.state;
      return (
        <div className="flex min-h-[400px] min-w-0 items-center py-8">
          <ErrorPanel
            className="max-w-[560px]"
            title="문제가 발생했습니다"
            description="일시적인 오류가 발생했습니다. 페이지를 새로고침하거나 잠시 후 다시 시도해주세요."
            details={
              error && process.env.NODE_ENV !== 'production'
                ? `${error.message}${error.stack ? `\n\n${error.stack}` : ''}`
                : undefined
            }
            onRetry={this.handleReset}
          />
        </div>
      );
    }

    return this.props.children;
  }
}

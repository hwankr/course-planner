"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { CircleAlert } from "lucide-react";
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './globals.css';

// 루트 레이아웃까지 무너졌을 때의 화면. 전역 CSS(globals.css · Tailwind)가 불러와지지 않아도 읽을 수 있도록
// 모양을 인라인 style 로 둔다. 값은 globals.css 의 v2 토큰과 같다(오류 패널 · 채운 주 버튼).
const C = {
  ink: '#111B2E',
  ink2: '#56617A',
  line: '#E2E7EF',
  surface: '#FFFFFF',
  accent: '#2D5BE3',
  negativeTint: '#FCE8E6',
  negativeStrong: '#A3211C',
};

const FONT =
  "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', system-ui, sans-serif";

export default function GlobalError({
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
    <html lang="ko">
      <body
        style={{
          margin: 0,
          background: C.surface,
          color: C.ink,
          fontFamily: FONT,
          letterSpacing: '-0.01em',
          wordBreak: 'keep-all',
          overflowWrap: 'break-word',
          WebkitFontSmoothing: 'antialiased',
        }}
      >
        <main
          style={{
            boxSizing: 'border-box',
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '48px 20px',
          }}
        >
          <div
            role="alert"
            style={{
              boxSizing: 'border-box',
              width: '100%',
              maxWidth: 560,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              gap: 16,
              padding: 24,
              border: `1px solid ${C.line}`,
              borderRadius: 16,
              background: C.surface,
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: 36,
                height: 36,
                borderRadius: 9,
                background: C.negativeTint,
                color: C.negativeStrong,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CircleAlert width={20} height={20} strokeWidth={2} />
            </span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <h2 style={{ margin: 0, fontSize: 17, lineHeight: '24px', fontWeight: 700, letterSpacing: '-0.02em' }}>
                심각한 오류가 발생했습니다
              </h2>
              <p style={{ margin: 0, fontSize: 14, lineHeight: '21px', color: C.ink2 }}>
                예상치 못한 오류가 발생했습니다. 페이지를 새로고침해주세요.
              </p>
            </div>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                height: 46,
                padding: '0 22px',
                border: 0,
                borderRadius: 10,
                background: C.accent,
                color: C.surface,
                font: 'inherit',
                fontSize: 15,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              다시 시도
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}

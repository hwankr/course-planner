'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { ArrowRight, Globe } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useGuestStore } from '@/stores/guestStore';
import { Button, Input, Notice, FIELD_ERROR } from '@/components/ui';
import { cn } from '@/lib/utils';
import { AuthIntro } from '@/app/_components/AuthIntro';
import {
  AUTH_INPUT,
  AuthFormAlert,
  AuthHeading,
  AuthPanel,
  emailProblem,
  type AuthProblem,
} from '@/app/(auth)/_components/AuthForm';
import { LOGIN_FAILURE_MESSAGE } from '@/lib/auth/login-message';
import { detectInAppBrowser, openInExternalBrowser } from '@/lib/inapp-browser';

const LOGIN_FEATURES = [
  { title: '드래그앤드롭으로 학기 배치', description: '직관적인 인터페이스로 쉽게 수강 계획을 세우세요' },
  { title: '실시간 졸업 요건 추적', description: '현재 진행 상황을 한눈에 파악하세요' },
  { title: '다른 사람들의 수강 계획 참고', description: '같은 학과 학생들의 수강 계획을 참고하세요' },
];

type LoginField = 'email' | 'password';
const ERROR_ID = 'login-error';

export default function LoginPage() {
  const { login, loginWithGoogle, isLoading } = useAuth();
  const enterGuestMode = useGuestStore((s) => s.enterGuestMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // 폼 안에 보이는 지금의 문제 하나 (입력 검증 · 로그인 실패 · NextAuth 오류 주소)
  const [problem, setProblem] = useState<AuthProblem<LoginField> | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inAppInfo, setInAppInfo] = useState<{ isInApp: boolean; appName: string | null; isIOS: boolean }>({ isInApp: false, appName: null, isIOS: false });
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const authError = new URLSearchParams(window.location.search).get('error');
    const messages: Record<string, string> = {
      CredentialsSignin: '이메일 또는 비밀번호가 올바르지 않습니다. 다시 확인해주세요.',
      OAuthAccountNotLinked: '이미 다른 로그인 방식으로 가입한 이메일입니다. 기존 방식으로 로그인해주세요.',
      AccessDenied: '로그인 접근이 거부되었습니다. 계정 권한을 확인해주세요.',
      Callback: '로그인을 완료하지 못했습니다. 다시 시도해주세요.',
    };
    if (authError) setProblem({ field: null, message: messages[authError] || '로그인 중 오류가 발생했습니다. 다시 시도해주세요.' });
    const info = detectInAppBrowser();
    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    setInAppInfo({ ...info, isIOS });

    // Android 인앱 브라우저인 경우 자동으로 외부 브라우저 열기 시도
    if (info.isInApp && !isIOS) {
      openInExternalBrowser();
    }
  }, []);

  const handleGuestMode = () => {
    enterGuestMode();
    window.location.href = '/planner';
  };

  /** 입력 하나의 문제 (없으면 null). 제출 때의 검사와 입력을 고친 뒤의 재검사가 같은 기준을 쓴다. */
  const fieldProblem = (field: LoginField, values: { password: string }): string | null =>
    field === 'email' ? emailProblem(emailRef.current) : values.password ? null : '비밀번호를 입력해주세요.';

  /** 입력이 바뀌면: 지난 로그인 실패 안내는 지우고, 입력 안내는 바뀐 값으로 다시 검사해 아직 있으면 남기고(문구 갱신)
   *  실제로 풀렸을 때만 지운다. 이메일은 입력 칸의 브라우저 검사 결과(바뀐 값 기준)를 쓴다. */
  const recheckProblem = (values: { password: string }) => {
    setProblem((current) => {
      if (!current || current.field === null) return null;
      const message = fieldProblem(current.field, values);
      if (!message) return null;
      return message === current.message ? current : { field: current.field, message };
    });
  };

  const validate = (): AuthProblem<LoginField> | null => {
    for (const field of ['email', 'password'] as const) {
      const message = fieldProblem(field, { password });
      if (message) return { field, message };
    }
    return null;
  };

  const isBusy = isSubmitting || isLoading;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;

    const invalid = validate();
    if (invalid) {
      setProblem(invalid);
      (invalid.field === 'email' ? emailRef : passwordRef).current?.focus();
      return;
    }

    setProblem(null);
    setIsSubmitting(true);

    try {
      await login(email, password);
    } catch {
      setProblem({ field: null, message: LOGIN_FAILURE_MESSAGE });
    } finally {
      setIsSubmitting(false);
    }
  };

  const fieldA11y = (field: LoginField) =>
    problem?.field === field
      ? { 'aria-invalid': true as const, 'aria-describedby': ERROR_ID, className: cn(AUTH_INPUT, FIELD_ERROR) }
      : { className: AUTH_INPUT };

  return (
    <main className="flex min-h-screen flex-wrap items-stretch bg-surface text-ink">
      <AuthIntro features={LOGIN_FEATURES} />

      <AuthPanel labelledBy="login-title">
        <AuthHeading id="login-title" title="로그인" description="계정에 로그인하세요" />

        {/* Google Login */}
        {inAppInfo.isInApp ? (
          <Notice as="div" role="note" size="md" className="flex flex-col gap-1.5">
            <p className="m-0 font-semibold text-ink">
              {inAppInfo.appName || '앱'} 내 브라우저에서는 Google 로그인이 지원되지 않습니다.
            </p>
            {inAppInfo.isIOS ? (
              <p className="m-0 text-[13px] leading-[19px]">
                하단의 <span className="font-semibold text-ink">ꞏꞏꞏ</span> 또는{' '}
                <span className="font-semibold text-ink">공유</span> 버튼을 눌러
                <span className="font-semibold text-ink"> &quot;Safari로 열기&quot;</span>를 선택해주세요.
              </p>
            ) : (
              <Button
                type="button"
                variant="textPrimary"
                className="-ml-3 h-11 self-start text-[14px]"
                onClick={() => openInExternalBrowser()}
              >
                외부 브라우저에서 열기
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2.5} />
              </Button>
            )}
          </Notice>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="h-[50px] w-full gap-2.5 text-[15px]"
            onClick={loginWithGoogle}
          >
            <Globe aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
            Google 계정으로 계속하기
          </Button>
        )}

        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="h-px flex-auto bg-line" />
          <span className="text-[13px] text-ink-2">또는</span>
          <span aria-hidden="true" className="h-px flex-auto bg-line" />
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Input
                ref={emailRef}
                id="email"
                type="email"
                label="이메일"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  recheckProblem({ password });
                }}
                placeholder="email@example.com"
                required
                {...fieldA11y('email')}
              />
              {problem?.field === 'email' && <AuthFormAlert id={ERROR_ID}>{problem.message}</AuthFormAlert>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Input
                ref={passwordRef}
                id="password"
                type="password"
                label="비밀번호"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  recheckProblem({ password: e.target.value });
                }}
                placeholder="••••••••"
                required
                {...fieldA11y('password')}
              />
              {problem?.field === 'password' && <AuthFormAlert id={ERROR_ID}>{problem.message}</AuthFormAlert>}
            </div>
          </div>

          {/* 로그인 실패 · 잠금(시도 제한) 안내: LOGIN_FAILURE_MESSAGE 는 두 경우를 구분하지 않는 같은 문구다 */}
          {problem && problem.field === null && (
            <AuthFormAlert id={ERROR_ID} className="-mt-2">
              {problem.message}
            </AuthFormAlert>
          )}

          {/* 요청 중에도 disabled 로 만들지 않는다 — 누른 버튼에 포커스가 남아 실패 안내 뒤 바로 다시 누를 수 있다 */}
          <Button
            type="submit"
            aria-disabled={isBusy || undefined}
            aria-busy={isSubmitting || undefined}
            aria-describedby={problem && problem.field === null ? ERROR_ID : undefined}
            className="h-[52px] w-full text-[16px] aria-disabled:cursor-wait aria-disabled:bg-track aria-disabled:text-ink-2 aria-disabled:hover:brightness-100"
          >
            {isSubmitting ? '로그인 중...' : '로그인'}
          </Button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <button
            type="button"
            onClick={handleGuestMode}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-[14px] font-semibold text-ink hover:text-accent"
          >
            비회원으로 체험하기
            <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
          <span className="text-[14px] text-ink-2">
            계정이 없으세요?{' '}
            <Link
              href="/register"
              className="-my-3 inline-block py-3 font-semibold text-accent underline underline-offset-[3px] hover:text-accent-hover"
            >
              회원가입
            </Link>
          </span>
        </div>
        <Notice as="p">비회원은 데이터가 이 브라우저에만 저장되고, 학과 통계에 반영되지 않습니다.</Notice>
      </AuthPanel>
    </main>
  );
}

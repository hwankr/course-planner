'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { Button, Input, FIELD_ERROR } from '@/components/ui';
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

const REGISTER_FEATURES = [
  { title: '체계적인 학기별 수강 관리', description: '4년간의 수강 계획을 한 곳에서 관리하세요' },
  { title: '졸업 요건 실시간 추적', description: '언제든지 졸업까지 필요한 학점을 확인하세요' },
  { title: '다른 사람들의 수강 계획 참고', description: '같은 학과 학생들의 수강 계획을 참고하세요' },
];

type RegisterField = 'name' | 'email' | 'password' | 'confirmPassword';
const ERROR_ID = 'register-error';
const PASSWORD_HELP_ID = 'password-desc';
const PASSWORD_RULE = /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9]).{8,}$/;
const PASSWORD_RULE_MESSAGE = '비밀번호는 8자 이상이며, 대문자, 소문자, 숫자를 포함해야 합니다.';

export default function RegisterPage() {
  const { register, isLoading } = useAuth();
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  // 폼 안에 보이는 지금의 문제 하나 (입력 검증 · 서버가 알려 준 가입 실패)
  const [problem, setProblem] = useState<AuthProblem<RegisterField> | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const refs = {
    name: useRef<HTMLInputElement>(null),
    email: useRef<HTMLInputElement>(null),
    password: useRef<HTMLInputElement>(null),
    confirmPassword: useRef<HTMLInputElement>(null),
  };

  /** 입력 하나의 문제 (없으면 null). 제출 때의 검사와 입력을 고친 뒤의 재검사가 같은 기준 · 문구를 쓴다.
   *  이메일은 입력 칸의 브라우저 검사 결과(바뀐 값 기준)를 쓴다. */
  const fieldProblem = (field: RegisterField, data: typeof formData): string | null => {
    switch (field) {
      case 'name':
        return data.name.trim() ? null : '이름을 입력해주세요.';
      case 'email':
        return emailProblem(refs.email.current);
      case 'password':
        if (!data.password) return '비밀번호를 입력해주세요.';
        return PASSWORD_RULE.test(data.password) ? null : PASSWORD_RULE_MESSAGE;
      case 'confirmPassword':
        if (!data.confirmPassword) return '비밀번호 확인을 입력해주세요.';
        return data.password === data.confirmPassword ? null : '비밀번호가 일치하지 않습니다.';
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const field = e.target.name as RegisterField;
    const value = e.target.value;
    setFormData((prev) => ({ ...prev, [field]: value }));
    const next = { ...formData, [field]: value };
    // 지난 가입 실패 안내는 지운다. 입력 안내는 바뀐 값으로 다시 검사해 아직 있으면 남기고(문구 갱신)
    // 실제로 풀렸을 때만 지운다 — 예: 불일치 안내는 이름을 고쳐도 남고, 두 칸이 같아지면 사라진다.
    setProblem((current) => {
      if (!current || current.field === null) return null;
      const message = fieldProblem(current.field, next);
      if (!message) return null;
      return message === current.message ? current : { field: current.field, message };
    });
  };

  // 브라우저 검사(required · type=email) 대신 같은 기준으로 확인하고, 그 뒤 기존 비밀번호 규칙을 같은 순서로 본다
  const validate = (): AuthProblem<RegisterField> | null => {
    if (!formData.name.trim()) return { field: 'name', message: '이름을 입력해주세요.' };
    const emailMessage = emailProblem(refs.email.current);
    if (emailMessage) return { field: 'email', message: emailMessage };
    if (!formData.password) return { field: 'password', message: '비밀번호를 입력해주세요.' };
    if (!formData.confirmPassword) return { field: 'confirmPassword', message: '비밀번호 확인을 입력해주세요.' };
    if (formData.password !== formData.confirmPassword) {
      return { field: 'confirmPassword', message: '비밀번호가 일치하지 않습니다.' };
    }
    if (!PASSWORD_RULE.test(formData.password)) {
      return { field: 'password', message: PASSWORD_RULE_MESSAGE };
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
      if (invalid.field) refs[invalid.field].current?.focus();
      return;
    }

    setProblem(null);
    setIsSubmitting(true);

    try {
      await register({
        name: formData.name,
        email: formData.email,
        password: formData.password,
      });
    } catch (err) {
      setProblem({ field: null, message: err instanceof Error ? err.message : '회원가입에 실패했습니다.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  /** 문제가 있는 입력: aria-invalid · 빨간 테두리 · 안내 연결 (도움말이 있으면 함께) */
  const fieldA11y = (field: RegisterField, helpId?: string) =>
    problem?.field === field
      ? {
          'aria-invalid': true as const,
          'aria-describedby': helpId ? `${helpId} ${ERROR_ID}` : ERROR_ID,
          className: cn(AUTH_INPUT, FIELD_ERROR),
        }
      : { className: AUTH_INPUT };

  const fieldAlert = (field: RegisterField) =>
    problem?.field === field ? <AuthFormAlert id={ERROR_ID}>{problem.message}</AuthFormAlert> : null;

  return (
    <main className="flex min-h-screen flex-wrap items-stretch bg-surface text-ink">
      <AuthIntro features={REGISTER_FEATURES} />

      <AuthPanel labelledBy="register-title">
        <AuthHeading id="register-title" title="회원가입" description="새 계정을 만들어보세요" />

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Input
                ref={refs.name}
                id="name"
                name="name"
                type="text"
                label="이름"
                autoComplete="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="홍길동"
                required
                {...fieldA11y('name')}
              />
              {fieldAlert('name')}
            </div>
            <div className="flex flex-col gap-1.5">
              <Input
                ref={refs.email}
                id="email"
                name="email"
                type="email"
                label="이메일"
                autoComplete="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="email@example.com"
                required
                {...fieldA11y('email')}
              />
              {fieldAlert('email')}
            </div>
            <div className="flex flex-col gap-1.5">
              <Input
                ref={refs.password}
                id="password"
                name="password"
                type="password"
                label="비밀번호"
                autoComplete="new-password"
                value={formData.password}
                onChange={handleChange}
                placeholder="8자 이상 (대문자, 소문자, 숫자 포함)"
                helperText="8자 이상, 대문자·소문자·숫자 포함"
                required
                {...fieldA11y('password', PASSWORD_HELP_ID)}
              />
              {fieldAlert('password')}
            </div>
            <div className="flex flex-col gap-1.5">
              <Input
                ref={refs.confirmPassword}
                id="confirmPassword"
                name="confirmPassword"
                type="password"
                label="비밀번호 확인"
                autoComplete="new-password"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="비밀번호 재입력"
                required
                {...fieldA11y('confirmPassword')}
              />
              {fieldAlert('confirmPassword')}
            </div>
          </div>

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
            {isSubmitting ? '가입하는 중...' : '회원가입'}
          </Button>
        </form>

        <p className="m-0 text-[14px] text-ink-2">
          이미 계정이 있으세요?{' '}
          <Link
            href="/login"
            className="-my-3 inline-block min-w-11 py-3 text-center font-semibold text-accent underline underline-offset-[3px] hover:text-accent-hover"
          >
            로그인
          </Link>
        </p>
      </AuthPanel>
    </main>
  );
}

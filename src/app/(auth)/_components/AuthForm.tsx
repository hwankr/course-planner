import { CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

// 로그인 · 회원가입 폼 공용 조각 (디자인 Login 오른쪽 면).

/** 오른쪽 면: flex 1 1 420, 여백 40/32/56, 가운데 정렬, 안쪽 열 최대 400 · 간격 24 */
export function AuthPanel({
  labelledBy,
  children,
}: {
  labelledBy: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={labelledBy}
      className="flex min-w-0 flex-[1_1_420px] flex-col items-center justify-center px-5 pt-8 pb-12 sm:px-8 md:pt-10 md:pb-14"
    >
      <div className="flex w-full max-w-[400px] flex-col gap-6">{children}</div>
    </section>
  );
}

/** 제목 28/36 700 + 설명 14/20 Ink 2 (사이 4) */
export function AuthHeading({ id, title, description }: { id: string; title: string; description: string }) {
  return (
    <div className="flex flex-col gap-1">
      <h1 id={id} className="m-0 text-[28px] leading-9 font-bold tracking-[-0.02em]">
        {title}
      </h1>
      <p className="m-0 text-[14px] leading-5 text-ink-2">{description}</p>
    </div>
  );
}

/** 입력 상자 높이 50 (디자인 Login 입력) — 공용 Input md(46)를 이 화면에서만 덮어쓴다 */
export const AUTH_INPUT = 'h-[50px]';

/**
 * 폼 안 오류 · 입력 검증 안내. role="alert" 로 지금의 문제 하나만 말한다.
 * 해당 입력은 aria-invalid 와 aria-describedby(이 요소의 id)로 연결한다.
 */
export function AuthFormAlert({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  return (
    <p
      id={id}
      role="alert"
      className={cn('m-0 flex items-start gap-1.5 text-[13px] leading-[19px] font-medium text-negative-strong', className)}
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/**
 * 이메일 입력의 문제를 브라우저 검사(required · type=email)와 같은 기준으로 말한다.
 * 폼은 noValidate 라 브라우저 말풍선 대신 이 문구를 폼 안에 보인다.
 */
export function emailProblem(input: HTMLInputElement | null) {
  if (!input) return null;
  if (input.validity.valueMissing || !input.value.trim()) return '이메일을 입력해주세요.';
  if (input.validity.typeMismatch) return '이메일 형식을 확인해주세요. 예: email@example.com';
  return null;
}

/** 지금 화면의 문제 하나: 어느 입력의 문제인지(field)와 문구. field 가 null 이면 서버 · 폼 전체의 문제 */
export interface AuthProblem<F extends string> {
  field: F | null;
  message: string;
}

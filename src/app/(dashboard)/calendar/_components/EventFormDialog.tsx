'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button, FIELD_ERROR, Input, Notice, Select, Textarea } from '@/components/ui';
import {
  PlannerDialog,
  PlannerDialogBody,
  PlannerDialogFooter,
  PlannerDialogHeader,
} from '@/components/features/PlannerDialog';
import { cn } from '@/lib/utils';
import type { AcademicEventCategory } from '@/types';

export interface EventFormData {
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  category: AcademicEventCategory;
  isHoliday: boolean;
}

/** 입력 검사 대상 칸 — 폼 요소의 name 과 같다 */
export type EventFormField = 'title' | 'startDate' | 'endDate';

/** 폼 안 알림: field 가 있으면 그 칸의 입력 문제, 없으면 저장(서버) 실패 */
export interface EventFormError {
  message: string;
  field?: EventFormField;
}

/** 날짜 칸에 덜 입력한 값(브라우저는 이때 값을 '' 로 준다)이 있는지 — 값만으로는 알 수 없어 칸에서 읽는다 */
export type EventDateBadInput = Partial<Record<'startDate' | 'endDate', boolean>>;

/**
 * 저장 전에 막는 입력 문제를 칸 순서(제목 → 시작일 → 종료일)대로 돌려준다. 예전 브라우저 기본 검사(required · min)와
 * 공백 제목 검사를 한곳에 모은 것 — 첫 문제를 폼 안 알림으로 보이고 그 칸에 포커스를 둔다.
 * badInput: 날짜 칸에 덜 입력한 값(브라우저는 이때 값을 '' 로 준다)이 있는지 — 대화상자만 알 수 있어 따로 받는다.
 */
export function findEventFormProblems(
  data: EventFormData,
  badInput: EventDateBadInput = {}
): EventFormError[] {
  const problems: EventFormError[] = [];
  if (!data.title.trim()) problems.push({ field: 'title', message: '제목을 입력해 주세요.' });
  if (badInput.startDate) problems.push({ field: 'startDate', message: '시작일을 올바른 날짜로 입력해 주세요.' });
  else if (!data.startDate) problems.push({ field: 'startDate', message: '시작일을 입력해 주세요.' });
  if (badInput.endDate) problems.push({ field: 'endDate', message: '종료일을 올바른 날짜로 입력해 주세요.' });
  else if (data.endDate && data.startDate && data.endDate < data.startDate)
    problems.push({ field: 'endDate', message: '종료일은 시작일과 같거나 그 뒤여야 합니다.' });
  return problems;
}

interface EventFormDialogProps {
  isEditing: boolean;
  formData: EventFormData;
  /** 입력이 바뀜 — 날짜 칸의 덜 입력 상태도 함께 넘긴다(칸 문제를 지울지 다시 볼 때 쓴다) */
  onChange: (data: EventFormData, badInput: EventDateBadInput) => void;
  /**
   * 값은 그대로인데 날짜 칸의 덜 입력 상태가 바뀌었을 수 있음(날짜 칸에서 키를 뗌 · 칸을 떠남). 덜 입력한 날짜를 모두 지워
   * 빈 칸이 돼도 브라우저는 input 이벤트를 주지 않아(값이 '' 그대로) 이때 칸 문제가 풀렸는지 다시 본다.
   */
  onRecheck: (badInput: EventDateBadInput) => void;
  /** 입력 검사를 통과했을 때만 부른다 */
  onSubmit: (e: React.FormEvent) => void;
  /** 입력 검사에서 막혔을 때 — 첫 문제(이전 서버 오류를 대신한다) */
  onInvalid: (error: EventFormError) => void;
  onClose: () => void;
  isPending: boolean;
  /**
   * 지금의 문제 — 대화상자 안(단추 줄 위)에 role="alert" 로 보이고, 입력 문제면 그 칸에 aria-invalid · aria-describedby 로 잇는다.
   * 입력 값은 그대로 두어 고친 뒤 다시 시도할 수 있다.
   */
  error?: EventFormError | null;
  categoryLabels: Record<AcademicEventCategory, string>;
  /** 연 버튼을 쓸 수 없을 때(수정 후 일정 행이 접힘 등) 포커스를 돌려줄 대상 선택자, 앞에 있는 것부터 */
  fallbackFocus?: readonly string[];
}

/**
 * 관리자용 일정 추가/수정 대화상자 (v2 대화상자 틀: PlannerDialog — body 포털, 첫 입력에 포커스, Tab 순환,
 * Escape·✕·취소·바깥 클릭으로 닫힘, 닫힌 뒤 연 버튼으로 포커스 복귀). 입력은 v2 테두리 상자(46·15px).
 */
export function EventFormDialog({
  isEditing,
  formData,
  onChange,
  onRecheck,
  onSubmit,
  onInvalid,
  onClose,
  isPending,
  error,
  categoryLabels,
  fallbackFocus,
}: EventFormDialogProps) {
  const titleId = useId();
  const holidayId = useId();
  const errorId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  // 입력 검사에서 막힌 칸 — 제출마다 새 값(같은 칸으로 다시 막혀도 다시 포커스 · 보이기)
  const [invalidFocus, setInvalidFocus] = useState<{ field: EventFormField; seq: number } | null>(null);

  const control = (name: EventFormField) => formRef.current?.elements.namedItem(name) as HTMLInputElement | null;
  const readBadInput = (): EventDateBadInput => ({
    startDate: control('startDate')?.validity.badInput ?? false,
    endDate: control('endDate')?.validity.badInput ?? false,
  });
  const change = (next: EventFormData) => onChange(next, readBadInput());
  const recheck = () => onRecheck(readBadInput());

  // 브라우저 기본 검사(말풍선)는 끄고(noValidate) 같은 규칙을 여기서 검사한다 — 폼 안 알림이 늘 지금의 문제를 말하고,
  // 이전 서버 오류가 남지 않게. 막던 입력(빈 제목 · 공백 제목 · 빈 시작일 · 덜 입력한 날짜 · 시작일보다 앞선 종료일)은 그대로 막는다.
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    const [problem] = findEventFormProblems(formData, readBadInput());
    if (problem) {
      e.preventDefault();
      onInvalid(problem);
      if (problem.field) {
        const field = problem.field;
        setInvalidFocus((prev) => ({ field, seq: (prev?.seq ?? 0) + 1 }));
      }
      return;
    }
    onSubmit(e);
  };

  // 포커스는 알림을 그린 뒤에 준다 — 알림 줄이 생기면 본문 아래 경계가 올라와(낮은 화면 768×390 등) 먼저 포커스한 칸이
  // 가려질 수 있다. 그 칸과 포커스 링이 본문의 보이는 영역에 들어오도록 본문의 세로 스크롤만 필요한 만큼 옮긴다.
  useLayoutEffect(() => {
    if (!invalidFocus) return;
    const field = formRef.current?.elements.namedItem(invalidFocus.field);
    if (!(field instanceof HTMLElement)) return;
    const body = scrollBodyOf(field, formRef.current);
    const kept = body?.scrollTop ?? 0;
    field.focus({ preventScroll: true });
    if (!body) return;
    // Chrome 은 날짜 칸에는 preventScroll 을 주어도 안쪽 칸(연 · 월 · 일)이 보이게 본문을 가운데로 스크롤한다 — 되돌린 뒤 필요한 만큼만
    body.scrollTop = kept;
    revealInScrollBody(field, body);
  }, [invalidFocus]);

  /** 문제가 있는 칸: aria-invalid + 설명은 폼 안 알림(aria-describedby), 빨간 테두리 */
  const invalid = (name: EventFormField) =>
    error?.field === name ? { 'aria-invalid': true, 'aria-describedby': errorId, className: FIELD_ERROR } : { className: '' };
  const titleInvalid = invalid('title');
  const startInvalid = invalid('startDate');
  const endInvalid = invalid('endDate');

  return (
    <PlannerDialog
      onClose={onClose}
      labelledBy={titleId}
      size="md"
      closeOnBackdrop
      fallbackFocus={fallbackFocus}
      className="relative max-w-[520px]"
    >
      <PlannerDialogHeader id={titleId} title={isEditing ? '일정 수정' : '일정 추가'} />
      <form ref={formRef} noValidate onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <PlannerDialogBody className="flex flex-col gap-4">
          <Input
            label="제목"
            name="title"
            value={formData.title}
            onChange={(e) => change({ ...formData, title: e.target.value })}
            required
            {...titleInvalid}
          />

          <Textarea
            label="설명"
            value={formData.description}
            onChange={(e) => change({ ...formData, description: e.target.value })}
            rows={3}
            className="resize-none"
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="시작일"
              type="date"
              name="startDate"
              value={formData.startDate}
              onChange={(e) => change({ ...formData, startDate: e.target.value })}
              onKeyUp={recheck}
              onBlur={recheck}
              required
              {...startInvalid}
              className={cn('px-3', startInvalid.className)}
            />
            <Input
              label="종료일"
              type="date"
              name="endDate"
              value={formData.endDate}
              onChange={(e) => change({ ...formData, endDate: e.target.value })}
              onKeyUp={recheck}
              onBlur={recheck}
              min={formData.startDate}
              {...endInvalid}
              className={cn('px-3', endInvalid.className)}
            />
          </div>

          <Select
            label="분류"
            value={formData.category}
            onChange={(e) => change({ ...formData, category: e.target.value as AcademicEventCategory })}
          >
            {(Object.keys(categoryLabels) as AcademicEventCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {categoryLabels[cat]}
              </option>
            ))}
          </Select>

          <label
            htmlFor={holidayId}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 self-start text-[15px] font-medium text-ink"
          >
            <input
              type="checkbox"
              id={holidayId}
              checked={formData.isHoliday}
              onChange={(e) => change({ ...formData, isHoliday: e.target.checked })}
              className="h-[18px] w-[18px] cursor-pointer accent-accent"
            />
            공휴일로 표시
          </label>
        </PlannerDialogBody>

        {/* 알림은 본문 스크롤 밖 — 입력이 길어 본문이 스크롤돼도 단추 줄 바로 위에서 보인다
            (토스트는 대화상자 가림막과 같은 층이라 그 뒤에 가린다) */}
        {error && (
          <div className="shrink-0 px-5 pt-2 md:px-6">
            <Notice id={errorId} tone="negative" role="alert">
              {error.message}
            </Notice>
          </div>
        )}

        <PlannerDialogFooter>
          <Button type="button" variant="outline" size="lg" onClick={onClose}>
            취소
          </Button>
          <Button type="submit" size="lg" disabled={isPending}>
            {isPending ? '저장 중...' : isEditing ? '수정' : '추가'}
          </Button>
        </PlannerDialogFooter>
      </form>

      {/* ✕ 는 보기에는 머리 오른쪽(DialogTitleBar 와 같은 자리·크기)이지만 문서 순서는 맨 뒤 —
          열릴 때 포커스가 기존처럼 첫 입력(제목)에 가고, Tab 순서는 입력 → 취소 · 추가 → ✕ */}
      <button
        type="button"
        onClick={onClose}
        aria-label="닫기"
        className="absolute top-2.5 right-2.5 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-[10px] text-ink-2 hover:bg-fill hover:text-ink md:top-3.5 md:right-4 md:h-10 md:w-10"
      >
        <X aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
      </button>
    </PlannerDialog>
  );
}

/** 칸이 든 세로 스크롤 본문(폼 안, PlannerDialogBody) */
function scrollBodyOf(field: HTMLElement, form: HTMLFormElement | null): HTMLElement | null {
  let body = field.parentElement;
  while (body && body !== form && !/(auto|scroll)/.test(getComputedStyle(body).overflowY)) body = body.parentElement;
  return body && body !== form ? body : null;
}

/**
 * 본문의 보이는 영역에 칸과 포커스 링이 들어오도록 그 본문의 scrollTop 만 최소로 옮긴다. 이미 보이면 그대로 두고,
 * 문서 스크롤은 건드리지 않는다.
 */
function revealInScrollBody(field: HTMLElement, body: HTMLElement) {
  const style = getComputedStyle(field);
  const ring = style.outlineStyle === 'none' ? 0 : (parseFloat(style.outlineWidth) || 0) + (parseFloat(style.outlineOffset) || 0);
  const box = body.getBoundingClientRect();
  const top = box.top + body.clientTop + ring;
  const bottom = box.top + body.clientTop + body.clientHeight - ring;
  const rect = field.getBoundingClientRect();
  if (rect.top < top) body.scrollTop -= top - rect.top;
  else if (rect.bottom > bottom) body.scrollTop += Math.min(rect.bottom - bottom, rect.top - top);
}

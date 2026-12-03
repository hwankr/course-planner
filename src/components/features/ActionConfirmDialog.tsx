'use client';

import { useRef } from 'react';
import { CircleAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { PlannerDialog, PlannerDialogBody, PlannerDialogFooter, PlannerDialogHeader } from './PlannerDialog';

export interface ActionConfirmDialogProps {
  /** id 접두사 (제목 · 설명 · 오류 요소 id) */
  idPrefix: string;
  title: string;
  description: React.ReactNode;
  /** 위험 행동 버튼 글자 (예: '탈퇴' · '초기화' · '삭제') */
  confirmLabel: string;
  /** 요청 중 버튼 글자 (예: '탈퇴 중...') */
  pendingLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** 확정한 요청이 진행 중 — 이 동안은 닫히지 않고, 위험 버튼은 포커스를 유지한 채 눌리지 않는다 */
  isPending?: boolean;
  /** 요청 실패 문구 — 대화상자 안에 role="alert" 로 보인다(전역 토스트는 가림막 뒤에 가려질 수 있다) */
  error?: string | null;
  /** 취소 · 닫은 뒤, 연 버튼을 쓸 수 없을 때의 대체 포커스 대상 (선택자, 앞에 있는 것부터) */
  fallbackFocus?: readonly string[];
  /** 확정한 뒤(연 버튼이 사라질 수 있음)의 대체 포커스 대상. 없으면 fallbackFocus */
  confirmFallbackFocus?: readonly string[];
}

/**
 * 되돌릴 수 없는 작업 확인 (프로필 계정 초기화 · 회원 탈퇴, 문의 삭제).
 * PlannerDialog 틀(body 포털 · 포커스 가두기 · 닫힌 뒤 포커스 복귀)에 ConfirmDialog 와 같은 모양을 쓰고,
 * 요청이 끝날 때까지 열어 둔 채 실패를 대화상자 안에 알린다. 첫 포커스는 안전한 '취소'.
 */
export function ActionConfirmDialog({
  idPrefix,
  title,
  description,
  confirmLabel,
  pendingLabel,
  onConfirm,
  onCancel,
  isPending = false,
  error,
  fallbackFocus,
  confirmFallbackFocus,
}: ActionConfirmDialogProps) {
  const titleId = `${idPrefix}-title`;
  const descId = `${idPrefix}-desc`;
  const errorId = `${idPrefix}-error`;
  const confirmedRef = useRef(false);
  const close = () => {
    if (!isPending) onCancel();
  };

  return (
    <PlannerDialog
      onClose={close}
      labelledBy={titleId}
      describedBy={descId}
      size="sm"
      role="alertdialog"
      closeOnBackdrop
      // 확정한 적이 있으면(성공으로 연 버튼이 사라졌을 수 있다) 확정 뒤 대상을 먼저 본다. 연 버튼이 남아 있으면 그쪽이 우선이다.
      fallbackFocus={() => (confirmedRef.current ? (confirmFallbackFocus ?? fallbackFocus) : fallbackFocus) ?? []}
    >
      <PlannerDialogHeader id={titleId} title={title} description={description} descriptionId={descId} />
      {error && (
        <PlannerDialogBody className="flex-none pb-0">
          <Notice
            id={errorId}
            role="alert"
            tone="negative"
            icon={<CircleAlert className="h-4 w-4" strokeWidth={2} />}
          >
            {error}
          </Notice>
        </PlannerDialogBody>
      )}
      <PlannerDialogFooter className="pt-5">
        <Button type="button" variant="outline" size="lg" onClick={close} disabled={isPending}>
          취소
        </Button>
        <Button
          type="button"
          variant="outlineDanger"
          size="lg"
          // 요청 중에도 disabled 로 만들지 않는다 — 포커스가 이 버튼에 남아 실패 알림 뒤 바로 다시 누를 수 있다
          aria-disabled={isPending || undefined}
          aria-busy={isPending || undefined}
          aria-describedby={error ? errorId : undefined}
          onClick={() => {
            if (isPending) return;
            confirmedRef.current = true;
            onConfirm();
          }}
          className="aria-disabled:cursor-wait aria-disabled:opacity-60"
        >
          {isPending ? (pendingLabel ?? confirmLabel) : confirmLabel}
        </Button>
      </PlannerDialogFooter>
    </PlannerDialog>
  );
}

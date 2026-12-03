'use client';

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Copy } from 'lucide-react';
import { Button, Notice, PageHeader, StatusGlyph, Textarea, buttonVariants } from '@/components/ui';
import { ActionConfirmDialog } from '@/components/features/ActionConfirmDialog';
import { cn } from '@/lib/utils';
import { useToastStore } from '@/stores/toastStore';
import { useAuth } from '@/hooks/useAuth';
import { BackLink } from '../_components/HelpParts';

// v2 Feedback 아트보드: 머리 → [왼쪽 열 flex 3 1 520: 새 문의 · 이메일로 보내기 | 오른쪽 flex 2 1 400: 내 문의 내역].
// 폭이 모자라면 위아래로 쌓인다(모바일은 같은 패널을 한 열로, 간격 12).

const EMAIL = 'fabronjeon@gmail.com';
const MAX_LENGTH = 2000;
const MIN_LENGTH = 5;

/** 패널 틀 · 제목 (모바일 16/24, 데스크톱 17/24) */
const PANEL = 'flex min-w-0 flex-col rounded-2xl border border-line bg-surface';
const PANEL_TITLE = 'm-0 text-[16px] leading-6 font-bold tracking-[-0.02em] text-ink md:text-[17px]';

interface MyFeedbackItem {
  _id: string;
  category: string;
  message: string;
  status: 'pending' | 'resolved';
  adminReply?: string;
  adminReplyAt?: string;
  isReadByUser: boolean;
  createdAt: string;
  updatedAt: string;
}

/** 2026.10.21 형식 (디자인 문의 날짜) */
const formatDate = (dateStr: string) => {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}.${month}.${day}`;
};

/** 마우스를 올리면 보이는 전체 일시 */
const formatDateTime = (dateStr: string) =>
  new Date(dateStr).toLocaleDateString('ko-KR', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });

/** 확인 대화상자 설명에 쓰는 문의 앞부분 */
const excerpt = (text: string, max = 80) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max)}…`;
};

/** 삭제 버튼 표식 — 대화상자가 닫힐 때 같은(또는 이웃) 문의의 삭제 버튼을 찾는다 */
const deleteSelector = (id: string) => `[data-focus-role="feedback-delete"][data-focus-slot="${id}"]`;

/** 문의 상태 배지: 해결됨 = 1px Ink 실선 + 체크, 대기중 = 1px Control 점선 + 빈 원 (26 · 둥글기 999 · 12/700) */
function FeedbackStatusBadge({ status }: { status: MyFeedbackItem['status'] }) {
  const resolved = status === 'resolved';
  return (
    <span
      className={cn(
        'inline-flex h-[26px] shrink-0 items-center gap-1 rounded-full border bg-surface pr-2.5 pl-2 text-[12px] font-bold whitespace-nowrap',
        resolved ? 'border-ink text-ink' : 'border-dashed border-control text-ink-2'
      )}
    >
      <StatusGlyph status={resolved ? 'completed' : 'planned'} className="h-[13px] w-[13px]" />
      {resolved ? '해결됨' : '대기중'}
    </span>
  );
}

export default function ContactPage() {
  const [copied, setCopied] = useState(false);
  const [content, setContent] = useState('');
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // 열린 삭제 확인 (화면이 한 자리에서 그린다) — 닫힌 뒤 포커스를 줄 이웃 문의도 열 때 정해 둔다
  const [pendingDelete, setPendingDelete] = useState<{ id: string; message: string; neighbors: string[] } | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const addToast = useToastStore((s) => s.addToast);
  const { isAuthenticated, isGuest, isLoading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const showMyFeedback = isAuthenticated && !isGuest;

  const {
    data: myFeedbacks,
    isLoading: feedbackLoading,
    isError: feedbackError,
    isFetching: feedbackFetching,
    refetch: refetchFeedback,
  } = useQuery<{ success: boolean; data: MyFeedbackItem[] }>({
    queryKey: ['my-feedback'],
    queryFn: async () => {
      const res = await fetch('/api/feedback/my');
      if (!res.ok) throw new Error('Failed to fetch');
      return res.json();
    },
    enabled: showMyFeedback,
  });

  useEffect(() => {
    if (myFeedbacks?.data) {
      queryClient.invalidateQueries({ queryKey: ['feedback-unread-count'] });
    }
  }, [myFeedbacks?.data, queryClient]);

  // 내역 '다시 시도'에 포커스가 있었는지 — 성공하면 그 버튼이 사라지므로 그려진 결과로 포커스를 옮긴다
  const retryFocusRef = useRef(false);
  // 다시 시도 중: 데이터가 없는 쿼리는 다시 불러오는 동안 pending 으로 돌아가 뼈대가 그려진다 —
  // 그동안에도 오류 줄(과 '다시 시도' 버튼)을 그대로 두어, 다시 실패하면 포커스가 그 버튼에 남게 한다
  const [retryingFeedback, setRetryingFeedback] = useState(false);
  const handleRetryFeedback = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (feedbackFetching) return;
    retryFocusRef.current = document.activeElement === event.currentTarget;
    setRetryingFeedback(true);
    refetchFeedback()
      .then((result) => {
        if (result.isError) retryFocusRef.current = false;
      })
      .finally(() => setRetryingFeedback(false));
  };
  const showFeedbackRetry = feedbackError || (retryingFeedback && feedbackLoading);

  useEffect(() => {
    if (!retryFocusRef.current || feedbackError || !myFeedbacks) return;
    retryFocusRef.current = false;
    const focused = document.activeElement;
    if (focused && focused !== document.body) return;
    // 내역이 있으면 내역 제목, 없으면 빈 상태 문구
    document.getElementById(myFeedbacks.data?.length ? 'list-title' : 'fb-empty')?.focus();
  }, [feedbackError, myFeedbacks]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(EMAIL);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const { mutate: submitContact, isPending } = useMutation({
    mutationFn: async (text: string) => {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'contact', content: text }),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '문의 제출에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: () => {
      setContent('');
      setJustSubmitted(true);
      queryClient.invalidateQueries({ queryKey: ['my-feedback'] });
      queryClient.invalidateQueries({ queryKey: ['feedback-unread-count'] });
      addToast({ type: 'success', message: '문의가 성공적으로 제출되었습니다.' });
    },
    onError: (error: Error) => {
      // 폼 안에 알린다 — 입력한 글은 그대로 남아 다시 제출할 수 있다
      setSubmitError(error.message || '문의 제출에 실패했습니다.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/feedback/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '문의 삭제에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: async () => {
      // 목록이 다시 그려진 뒤 대화상자를 닫아, 사라진 버튼 대신 이웃 문의의 삭제 버튼으로 포커스가 간다
      await queryClient.invalidateQueries({ queryKey: ['my-feedback'] });
      queryClient.invalidateQueries({ queryKey: ['feedback-unread-count'] });
      addToast({ type: 'success', message: '문의가 삭제되었습니다.' });
    },
  });

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(pendingDelete.id);
      setPendingDelete(null);
    } catch (error) {
      setDeleteError(error instanceof Error && error.message ? error.message : '문의 삭제에 실패했습니다.');
    }
  };

  const trimmedLength = content.trim().length;
  const canSubmit = trimmedLength >= MIN_LENGTH && !isPending;

  const handleSubmit = () => {
    if (!canSubmit) return;
    setSubmitError(null);
    submitContact(content.trim());
  };

  let note = `${content.length} / ${MAX_LENGTH}자`;
  let noteClass = 'text-ink-2';
  if (justSubmitted && content.length === 0) {
    note = '문의가 성공적으로 제출되었습니다.';
    noteClass = 'text-positive';
  } else if (trimmedLength > 0 && trimmedLength < MIN_LENGTH) {
    note = `${MIN_LENGTH}자 이상 입력해주세요 · ${content.length} / ${MAX_LENGTH}자`;
  }

  const feedbackItems = myFeedbacks?.data ?? [];

  const openDeleteConfirm = (index: number) => {
    const target = feedbackItems[index];
    if (!target) return;
    const next = feedbackItems[index + 1];
    const prev = feedbackItems[index - 1];
    setDeleteError(null);
    setPendingDelete({
      id: target._id,
      message: target.message,
      neighbors: [next, prev].filter((fb): fb is MyFeedbackItem => !!fb).map((fb) => deleteSelector(fb._id)),
    });
  };

  return (
    <div className="flex flex-col gap-3 md:gap-5">
      <div className="flex flex-col gap-1.5 max-md:px-1">
        <BackLink href="/help">도움말로 돌아가기</BackLink>
        <PageHeader
          title="문의 및 건의"
          description="버그, 빠진 과목, 잘못된 졸업 요건, 아이디어 — 무엇이든 보내주세요."
          className="pb-0"
        />
      </div>

      <div className="flex max-w-[1600px] flex-wrap items-start gap-3 md:gap-5">
        <div
          className={cn(
            'flex min-w-0 flex-[3_1_520px] flex-col gap-3 md:gap-5',
            // 내 문의 내역이 없는 화면(비회원 · 로그인 안 함)은 한 열이 너무 넓어지지 않게
            !showMyFeedback && 'max-w-[880px]'
          )}
        >
          <section aria-labelledby="new-title" className={cn(PANEL, 'p-4 md:p-6')}>
            <h2 id="new-title" className={cn(PANEL_TITLE, 'pb-3.5')}>
              새 문의
            </h2>
            {authLoading ? (
              <div aria-hidden="true" className="flex flex-col gap-3.5">
                <div className="h-[148px] animate-pulse rounded-[12px] bg-fill" />
                <div className="h-[46px] w-24 animate-pulse self-end rounded-[10px] bg-fill" />
              </div>
            ) : showMyFeedback ? (
              <form
                noValidate
                className="flex flex-col"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSubmit();
                }}
              >
                <label htmlFor="fb-text" className="sr-only">
                  문의 내용
                </label>
                <Textarea
                  id="fb-text"
                  value={content}
                  onChange={(e) => {
                    setJustSubmitted(false);
                    setSubmitError(null);
                    setContent(e.target.value.slice(0, MAX_LENGTH));
                  }}
                  placeholder="문의 내용을 입력하세요"
                  rows={5}
                  maxLength={MAX_LENGTH}
                  aria-describedby={submitError ? 'fb-note fb-error' : 'fb-note'}
                  className="min-h-[148px] rounded-[12px] p-3.5 leading-[23px] font-normal"
                  disabled={isPending}
                />
                {submitError && (
                  <p
                    id="fb-error"
                    role="alert"
                    className="m-0 mt-2.5 flex items-start gap-1.5 text-[13px] leading-[18px] font-semibold text-negative-strong"
                  >
                    <CircleAlert aria-hidden="true" className="mt-px h-4 w-4 shrink-0" strokeWidth={2} />
                    <span className="min-w-0">{submitError}</span>
                  </p>
                )}
                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-4">
                  <span
                    id="fb-note"
                    role="status"
                    aria-live="polite"
                    className={cn('text-[13px] leading-[18px] font-semibold', noteClass)}
                  >
                    {note}
                  </span>
                  {/* 보낼 수 없을 때도 disabled 로 만들지 않는다 — 제출 뒤 글이 비어도 포커스가 이 버튼에 남는다 */}
                  <Button
                    type="submit"
                    size="lg"
                    aria-disabled={!canSubmit || undefined}
                    aria-describedby="fb-note"
                    className="aria-disabled:cursor-not-allowed aria-disabled:bg-track aria-disabled:text-ink-2 aria-disabled:hover:brightness-100"
                  >
                    {isPending ? '전송 중...' : '제출'}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-col items-start gap-4">
                <p className="m-0 text-[15px] leading-[23px] text-ink-2">
                  문의를 남기려면 로그인이 필요합니다. 로그인 없이 보내려면 아래 이메일을 이용해 주세요.
                </p>
                <Link href="/login" className={buttonVariants({ size: 'lg' })}>
                  로그인하기
                </Link>
              </div>
            )}
          </section>

          <section
            aria-labelledby="mail-title"
            className={cn(PANEL, 'flex-row flex-wrap items-center justify-between gap-x-5 gap-y-3 p-4 md:px-6 md:py-5')}
          >
            <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-1">
              <h2 id="mail-title" className={PANEL_TITLE}>
                이메일로 보내기
              </h2>
              <p className="m-0 text-[13px] leading-[18px] text-ink-2 md:text-[14px] md:leading-5">
                첨부 파일이 있거나 길게 설명해야 할 때는 이메일이 편해요.
              </p>
              <p className="m-0 text-[14px] leading-5 font-semibold break-all text-ink">{EMAIL}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={handleCopy}
              className={cn('shrink-0 max-md:h-11', copied && 'text-positive')}
            >
              <Copy aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
              <span aria-live="polite">{copied ? '복사됨' : '이메일 복사하기'}</span>
            </Button>
          </section>
        </div>

        {showMyFeedback && (
          <section
            aria-labelledby="list-title"
            className={cn(PANEL, 'flex-[2_1_400px] px-4 pt-4 pb-1 md:px-6 md:pt-6 md:pb-2.5')}
          >
            {/* tabIndex -1: 내역을 다시 불러오면 포커스가 이 제목으로 온다 */}
            <h2 id="list-title" tabIndex={-1} className={cn(PANEL_TITLE, 'pb-3')}>
              내 문의 내역
              {!feedbackLoading && !feedbackError && (
                <span className="ml-1 text-[14px] font-medium tracking-[-0.01em] text-ink-2">{feedbackItems.length}건</span>
              )}
            </h2>

            {feedbackLoading &&
              !showFeedbackRetry &&
              [1, 2].map((i) => (
                <div key={i} className="flex flex-col gap-2.5 border-t border-line py-4" aria-hidden="true">
                  <div className="h-[26px] w-40 animate-pulse rounded-full bg-fill" />
                  <div className="h-5 w-full animate-pulse rounded-[6px] bg-fill" />
                </div>
              ))}

            {showFeedbackRetry && (
              <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line py-3">
                <p className="m-0 text-[14px] leading-5 text-negative-strong">문의 내역을 불러오지 못했습니다.</p>
                {/* 요청 중에도 disabled 로 만들지 않는다 — 다시 실패하면 포커스가 이 버튼에 남는다 */}
                <Button
                  type="button"
                  variant="textPrimary"
                  onClick={handleRetryFeedback}
                  aria-disabled={feedbackFetching || undefined}
                  className="aria-disabled:cursor-wait max-md:h-11"
                >
                  {feedbackFetching ? '다시 불러오는 중...' : '다시 시도'}
                </Button>
              </div>
            )}

            {!feedbackLoading && !feedbackError && feedbackItems.length === 0 && (
              <p id="fb-empty" tabIndex={-1} className="m-0 border-t border-line py-[18px] text-[14px] leading-5 text-ink-2">
                아직 문의 내역이 없습니다.
              </p>
            )}

            {!feedbackLoading &&
              !feedbackError &&
              feedbackItems.map((fb, index) => (
                <article key={fb._id} className="flex flex-col gap-2.5 border-t border-line py-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
                      <FeedbackStatusBadge status={fb.status} />
                      <time
                        id={`fb-date-${fb._id}`}
                        dateTime={fb.createdAt}
                        title={formatDateTime(fb.createdAt)}
                        className="text-[13px] leading-[18px] text-ink-2"
                      >
                        {formatDate(fb.createdAt)}
                      </time>
                    </span>
                    <button
                      type="button"
                      onClick={() => openDeleteConfirm(index)}
                      aria-label="이 문의 삭제"
                      aria-describedby={`fb-date-${fb._id}`}
                      data-focus-role="feedback-delete"
                      data-focus-slot={fb._id}
                      className="inline-flex h-[30px] shrink-0 cursor-pointer items-center justify-center rounded-[8px] bg-transparent px-2 text-[13px] font-semibold text-negative-strong hover:bg-fill max-md:-my-[7px] max-md:h-11 max-md:min-w-11"
                    >
                      삭제
                    </button>
                  </div>
                  <p className="m-0 text-[15px] leading-[23px] whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">
                    {fb.message}
                  </p>
                  {fb.adminReply && (
                    <Notice size="md">
                      <p className="m-0 font-semibold text-ink">
                        관리자 답변
                        {fb.adminReplyAt && (
                          <span className="font-medium text-ink-2">
                            {' · '}
                            <time dateTime={fb.adminReplyAt} title={formatDateTime(fb.adminReplyAt)}>
                              {formatDate(fb.adminReplyAt)}
                            </time>
                          </span>
                        )}
                      </p>
                      <p className="m-0 mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{fb.adminReply}</p>
                    </Notice>
                  )}
                </article>
              ))}
          </section>
        )}
      </div>

      {pendingDelete && (
        <ActionConfirmDialog
          idPrefix="feedback-delete"
          title="이 문의를 삭제하시겠습니까?"
          description={excerpt(pendingDelete.message)}
          confirmLabel="삭제"
          pendingLabel="삭제 중..."
          onConfirm={handleConfirmDelete}
          onCancel={() => setPendingDelete(null)}
          isPending={deleteMutation.isPending}
          error={deleteError}
          fallbackFocus={[deleteSelector(pendingDelete.id), '#fb-text']}
          confirmFallbackFocus={[...pendingDelete.neighbors, '#fb-text']}
        />
      )}
    </div>
  );
}

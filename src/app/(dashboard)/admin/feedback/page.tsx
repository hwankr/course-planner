'use client';

import { useCallback, useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMutation, useAdminFormSession } from '../_components/useAdminMutation';
import { useAuth } from '@/hooks/useAuth';
import { useToastStore } from '@/stores/toastStore';
import { Badge, Button, Notice, Select, Textarea } from '@/components/ui';
import { FeedbackStatusBadge } from '@/components/features/FeedbackStatusBadge';
import { returnPlannerFocus } from '@/components/features/PlannerDialog';
import {
  ADMIN_FILTER,
  ADMIN_PAGE,
  ADMIN_TEXT_BUTTON,
  AdminHeader,
  AdminList,
  AdminListEmpty,
  AdminListError,
  AdminListLoading,
  AdminLoading,
  AdminPanel,
  AdminResults,
  AdminRow,
  AdminToolbar,
  ADMIN_CACHED_NOTE,
  adminListFocusTarget,
  adminTarget,
  rowFallbacks,
  useAdminList,
  useAdminRetry,
} from '../_components/AdminParts';
import { AdminConfirmDialog } from '../_components/AdminDialog';
import { ChevronDown, ChevronUp, CircleAlert } from 'lucide-react';
import { cn } from '@/lib/utils';

type FeedbackCategory = 'bug' | 'feature' | 'data-error' | 'other' | 'contact';
type FeedbackStatus = 'pending' | 'resolved';

interface FeedbackItem {
  _id: string;
  category: FeedbackCategory;
  message: string;
  email?: string;
  userId?: { _id: string; email: string; name: string };
  status: FeedbackStatus;
  createdAt: string;
  updatedAt: string;
  adminReply?: string;
  adminReplyAt?: string;
  isReadByAdmin: boolean;
  isReadByUser: boolean;
}

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  bug: '버그',
  feature: '기능 요청',
  'data-error': '데이터 오류',
  other: '기타',
  contact: '문의',
};

const formatDate = (dateStr: string) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('ko-KR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function AdminFeedbackPage() {
  const router = useRouter();
  const { isAdmin, isLoading: authLoading } = useAuth();
  const addToast = useToastStore((s) => s.addToast);
  const queryClient = useQueryClient();
  const formSession = useAdminFormSession();

  const [statusFilter, setStatusFilter] = useState<FeedbackStatus | ''>('');
  const [categoryFilter, setCategoryFilter] = useState<FeedbackCategory | ''>('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState('');
  const [replyError, setReplyError] = useState<{ id: string; message: string } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const buildQueryString = () => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (categoryFilter) params.set('category', categoryFilter);
    params.set('limit', '100');
    return params.toString();
  };

  const feedbackKey = ['admin-feedback', statusFilter, categoryFilter] as const;
  const feedbackQuery = useQuery<{ success: boolean; data: FeedbackItem[] }>({
    queryKey: feedbackKey,
    queryFn: async () => {
      const res = await fetch(`/api/feedback?${buildQueryString()}`);
      if (!res.ok) throw new Error('피드백 목록을 불러오는데 실패했습니다.');
      return res.json();
    },
    enabled: isAdmin && !authLoading,
  });
  const data = feedbackQuery.data;
  // 다시 시도 중 상태는 그 필터 조합에만 붙는다(필터를 바꾸면 앞 조건의 오류 · 대기 상태는 바로 빠진다)
  const listState = useAdminList(feedbackQuery, 'feedback-title', feedbackKey);

  const { mutate: updateStatus, isPending: isUpdatingStatus } = useAdminMutation({
    mutationFn: async ({ id, status }: { id: string; status: FeedbackStatus }) => {
      const res = await fetch(`/api/feedback/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('상태 업데이트에 실패했습니다.');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-feedback'] });
      queryClient.invalidateQueries({ queryKey: ['feedback-unread-count'] });
      addToast({ type: 'success', message: '피드백 상태가 업데이트되었습니다.' });
    },
    onError: (error: Error) => {
      addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  const { mutate: submitReply, isPending: isReplying } = useAdminMutation({
    mutationFn: async ({ id, adminReply }: { id: string; adminReply: string }) => {
      const res = await fetch(`/api/feedback/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminReply }),
      });
      if (!res.ok) throw new Error('답변 제출에 실패했습니다.');
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      queryClient.invalidateQueries({ queryKey: ['admin-feedback'] });
      queryClient.invalidateQueries({ queryKey: ['feedback-unread-count'] });
      addToast({ type: 'success', message: '답변이 등록되었습니다.' });
      if (formSession.isCurrent(sessionId)) setReplyingId(null);
      if (formSession.isCurrent(sessionId)) setReplyContent('');
    },
    onError: (error: Error, variables, sessionId) => {
      // 지금 쓰고 있는 그 답변이면 답변 칸 아래에 알린다. 다른 피드백으로 옮겼으면 토스트로
      if (formSession.isCurrent(sessionId)) setReplyError({ id: variables.id, message: error.message });
      else addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  const { mutate: deleteFeedback, isPending: isDeletingFeedback } = useAdminMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/feedback/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('삭제에 실패했습니다.');
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      queryClient.invalidateQueries({ queryKey: ['admin-feedback'] });
      queryClient.invalidateQueries({ queryKey: ['feedback-unread-count'] });
      addToast({ type: 'success', message: '피드백이 삭제되었습니다.' });
      if (formSession.isCurrent(sessionId)) setDeletingId(null);
    },
    onError: (error: Error, _variables, sessionId) => {
      // 확인 대화상자는 열어 둔 채 그 안에 알린다(토스트는 가림막 뒤에 가린다)
      if (formSession.isCurrent(sessionId)) setDeleteError(error.message);
      else addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  const unreadIds = (data?.data ?? []).filter(fb => !fb.isReadByAdmin).map(fb => fb._id);
  const unreadKey = unreadIds.join(',');
  // 같은 묶음을 두 번 보내지 않는다(진행 중인 요청이 있으면 그 결과를 함께 기다린다)
  const marking = useRef(new Map<string, Promise<{ isError: boolean }>>());
  // 읽음 처리 오류는 그 묶음(안 읽은 피드백 ID 목록)에 붙는다 — 필터를 바꿔 지금 목록의 묶음이 달라지면 보이지 않는다
  const [readErrorKey, setReadErrorKey] = useState<string | null>(null);
  const markRead = useCallback((key: string): Promise<{ isError: boolean }> => {
    const running = marking.current.get(key);
    if (running) return running;
    // Explicit write only after the returned list has rendered; already-read rows are excluded.
    const request = fetch('/api/feedback/mark-read', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: key.split(',') }),
    }).then(res => {
      if (!res.ok) throw new Error('읽음 처리 실패');
      setReadErrorKey((current) => (current === key ? null : current));
      queryClient.invalidateQueries({ queryKey: ['feedback-unread-count'] });
      queryClient.invalidateQueries({ queryKey: ['admin-feedback'] });
      return { isError: false };
    }).catch(() => {
      setReadErrorKey(key);
      return { isError: true };
    }).finally(() => { marking.current.delete(key); });
    marking.current.set(key, request);
    return request;
  }, [queryClient]);
  useEffect(() => {
    if (!unreadKey || marking.current.has(unreadKey)) return;
    void markRead(unreadKey);
  }, [unreadKey, markRead]);
  const readError = unreadKey !== '' && readErrorKey === unreadKey;
  // 읽음 처리 다시 시도: 다시 실패하면 버튼에 포커스가 남고, 성공하면 목록 제목(비었으면 빈 상태 문구)으로.
  // 다시 시도 중 상태도 그 묶음에만 붙는다(그사이 묶음이 바뀌면 앞 요청의 대기 상태 · 완료 처리는 지금 화면에 오지 않는다)
  const readRetry = useAdminRetry(
    () => (unreadKey ? markRead(unreadKey) : Promise.resolve({ isError: false })),
    () => adminListFocusTarget('feedback-title'),
    unreadKey,
  );

  // Auth guard - render early returns AFTER all hooks
  if (authLoading) {
    return <AdminLoading />;
  }

  if (!isAdmin) {
    router.push('/planner');
    return null;
  }

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const feedbacks = data?.data ?? [];
  const rowIds = feedbacks.map((fb) => fb._id);

  /** 행 안 조작(상태 바꾸기 · 답변 등록) 뒤 그 버튼이 사라지거나 글자가 바뀌어도 포커스가 body 로 빠지지 않게 */
  const holdRowFocus = (opener: HTMLElement, actions: readonly string[], id: string) =>
    returnPlannerFocus({ opener, fallbacks: rowFallbacks(actions, rowIds, id) });

  const startReply = (id: string) => {
    if (replyingId === id) return;
    formSession.begin();
    setReplyingId(id);
    setReplyContent('');
    setReplyError(null);
  };

  return (
    <div className={ADMIN_PAGE}>
      <AdminHeader
        title="피드백 관리"
        description="사용자 피드백과 문의를 관리합니다."
      />

      <AdminPanel titleId="feedback-title" title="피드백 목록" meta={data ? `${feedbacks.length}건` : undefined} busy={listState.updating}>
        <AdminToolbar label="피드백 필터">
          <Select aria-label="상태" fieldSize="sm" wrapperClassName={ADMIN_FILTER}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as FeedbackStatus | '')}
          >
            <option value="">전체 상태</option>
            <option value="pending">대기중</option>
            <option value="resolved">해결됨</option>
          </Select>
          <Select aria-label="카테고리" fieldSize="sm" wrapperClassName={ADMIN_FILTER}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as FeedbackCategory | '')}
          >
            <option value="">전체 카테고리</option>
            <option value="contact">문의</option>
            <option value="bug">버그</option>
            <option value="feature">기능 요청</option>
            <option value="data-error">데이터 오류</option>
            <option value="other">기타</option>
          </Select>
        </AdminToolbar>

        {(readError || readRetry.retrying) && (
          <AdminListError
            message="읽음 처리에 실패했습니다."
            onRetry={() => void readRetry.retry()}
            retrying={readRetry.retrying}
            retryRef={readRetry.retryRef}
            retryLabel="읽음 처리 다시 시도"
          />
        )}

        {/* 오류는 늘 같은 자리 — 다시 시도하는 동안에도 버튼이 남고, 앞서 불러온 목록이 있으면 그대로 아래에 둔다 */}
        {listState.failed && (
          <AdminListError
            message="피드백 목록을 불러오는데 실패했습니다."
            detail={listState.cached ? ADMIN_CACHED_NOTE : undefined}
            onRetry={() => void listState.retry()}
            retrying={listState.retrying}
            retryRef={listState.retryRef}
          />
        )}

        {/* 결과 영역(늘 그려 둔다) — 앞 결과가 행이든 빈 문구든 다시 불러오는 동안 aria-busy */}
        <AdminResults busy={listState.updating}>
        {listState.loading && <AdminListLoading label="피드백 목록을 불러오는 중" />}

        {listState.showData && feedbacks.length === 0 && (
          <AdminListEmpty>{statusFilter || categoryFilter ? '조건에 맞는 피드백이 없습니다.' : '피드백이 없습니다.'}</AdminListEmpty>
        )}

        {listState.showData && feedbacks.length > 0 && (
          <AdminList aria-labelledby="feedback-title">
            {feedbacks.map((fb) => {
              const isExpanded = expandedIds.has(fb._id);
              const isLong = fb.message.length > 150;
              const messageId = `feedback-${fb._id}`;
              const dateId = `feedback-date-${fb._id}`;
              const replyId = `reply-${fb._id}`;
              const replyAlertId = `reply-alert-${fb._id}`;
              const isReplyRow = replyingId === fb._id;
              const rowReplyError = replyError?.id === fb._id ? replyError.message : null;

              return (
                <AdminRow key={fb._id} className="gap-2.5 py-4 md:py-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <FeedbackStatusBadge status={fb.status} />
                      <Badge variant="tint" tone="muted" className="shrink-0">{CATEGORY_LABELS[fb.category]}</Badge>
                      <time id={dateId} dateTime={fb.createdAt} className="text-[13px] leading-[18px] text-ink-2">
                        {formatDate(fb.createdAt)}
                      </time>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <Button variant="text" size="sm" type="button"
                        className={ADMIN_TEXT_BUTTON}
                        aria-describedby={dateId}
                        aria-disabled={isUpdatingStatus || undefined}
                        {...adminTarget('status', fb._id)}
                        onClick={(e) => {
                          if (isUpdatingStatus) return;
                          holdRowFocus(e.currentTarget, ['status', 'delete'], fb._id);
                          updateStatus({
                            id: fb._id,
                            status: fb.status === 'pending' ? 'resolved' : 'pending',
                          });
                        }}
                      >
                        {fb.status === 'pending' ? '답변 없이 해결' : '대기로 변경'}
                      </Button>
                      <Button aria-label="피드백 삭제" variant="textDanger" size="sm" type="button"
                        className={ADMIN_TEXT_BUTTON}
                        aria-describedby={dateId}
                        {...adminTarget('delete', fb._id)}
                        onClick={() => { formSession.begin(); setDeleteError(null); setDeletingId(fb._id); }}
                      >
                        삭제
                      </Button>
                    </span>
                  </div>

                  {/* Message */}
                  <div className="flex flex-col items-start">
                    <p id={messageId} className={cn(
                      'm-0 max-w-[75ch] text-[15px] leading-[23px] whitespace-pre-wrap text-ink [overflow-wrap:anywhere]',
                      !isExpanded && isLong && 'line-clamp-3'
                    )}>
                      {fb.message}
                    </p>
                    {isLong && (
                      <Button variant="textPrimary" size="sm" type="button"
                        className="-ml-3 max-md:h-11"
                        aria-expanded={isExpanded} aria-controls={messageId} onClick={() => toggleExpand(fb._id)}
                      >
                        {isExpanded ? '접기' : '더보기'}
                        {isExpanded
                          ? <ChevronUp aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                          : <ChevronDown aria-hidden="true" className="h-4 w-4" strokeWidth={2} />}
                      </Button>
                    )}
                  </div>

                  <p className="m-0 text-[12px] leading-4 text-ink-2 [overflow-wrap:anywhere]">
                    {fb.userId ? `${fb.userId.name} (${fb.userId.email})` : fb.email || '익명'}
                  </p>

                  {/* Admin Reply Display */}
                  {fb.adminReply && (
                    <Notice size="md">
                      <p className="m-0 font-semibold text-ink">
                        관리자 답변
                        {fb.adminReplyAt && (
                          <span className="font-medium text-ink-2">
                            {' · '}
                            <time dateTime={fb.adminReplyAt}>{formatDate(fb.adminReplyAt)}</time>
                          </span>
                        )}
                      </p>
                      <p className="m-0 mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{fb.adminReply}</p>
                    </Notice>
                  )}

                  {/* Reply Input */}
                  {!fb.adminReply && (
                    <div className="flex flex-col gap-2">
                      <Textarea id={replyId} label="관리자 답변"
                        value={isReplyRow ? replyContent : ''}
                        onChange={(e) => { setReplyingId(fb._id); setReplyContent(e.target.value.slice(0, 2000)); setReplyError(null); }}
                        onFocus={() => startReply(fb._id)}
                        placeholder="답변을 입력하세요..."
                        rows={2}
                        disabled={isReplying}
                        aria-invalid={rowReplyError ? true : undefined}
                        aria-describedby={rowReplyError ? replyAlertId : undefined}
                        {...adminTarget('reply-text', fb._id)}
                      />
                      {rowReplyError && (
                        <Notice id={replyAlertId} role="alert" tone="negative" icon={<CircleAlert className="h-4 w-4" strokeWidth={2} />}>
                          {rowReplyError}
                        </Notice>
                      )}
                      {isReplyRow && replyContent.length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[12px] leading-4 text-ink-2 tabular-nums">{replyContent.length}/2000</span>
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm" type="button"
                              className={ADMIN_TEXT_BUTTON}
                              {...adminTarget('reply-cancel', fb._id)}
                              onClick={(e) => {
                                holdRowFocus(e.currentTarget, ['reply-text', 'status'], fb._id);
                                setReplyingId(null);
                                setReplyContent('');
                                setReplyError(null);
                              }}
                              disabled={isReplying}
                            >
                              취소
                            </Button>
                            {/* 요청 중에도 disabled 로 만들지 않는다 — 포커스가 남아 실패 알림 뒤 바로 다시 누를 수 있다 */}
                            <Button variant="primary" size="sm" type="button"
                              className={cn(ADMIN_TEXT_BUTTON, 'aria-disabled:cursor-wait aria-disabled:opacity-60')}
                              aria-disabled={isReplying || undefined}
                              aria-busy={isReplying || undefined}
                              {...adminTarget('reply-submit', fb._id)}
                              onClick={(e) => {
                                if (isReplying) return;
                                setReplyError(null);
                                holdRowFocus(e.currentTarget, ['reply-submit', 'status', 'delete'], fb._id);
                                submitReply({ id: fb._id, adminReply: replyContent.trim() });
                              }}
                              disabled={replyContent.trim().length < 1}
                            >
                              {isReplying ? '전송 중...' : '답변 및 해결 처리'}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </AdminRow>
              );
            })}
          </AdminList>
        )}
        </AdminResults>
      </AdminPanel>

      {deletingId && (
        <AdminConfirmDialog
          isPending={formSession.isPending}
          title="피드백 삭제"
          description="이 피드백을 삭제하시겠습니까?"
          onClose={() => { setDeletingId(null); setDeleteError(null); }}
          onConfirm={() => { setDeleteError(null); deleteFeedback(deletingId); }}
          pending={isDeletingFeedback}
          pendingLabel="삭제 중..."
          error={deleteError}
          fallbackFocus={() => rowFallbacks(['delete', 'status'], rowIds, deletingId)}
        />
      )}
    </div>
  );
}

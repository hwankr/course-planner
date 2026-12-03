'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMutation, useAdminFormSession } from '../_components/useAdminMutation';
import { invalidateAdminData } from '../_components/adminCache';
import { useAuth } from '@/hooks/useAuth';
import { useToastStore } from '@/stores/toastStore';
import { Badge, Button, Input, Select, Textarea } from '@/components/ui';
import { returnPlannerFocus } from '@/components/features/PlannerDialog';
import {
  ADMIN_FILTER,
  ADMIN_ICON_BUTTON,
  ADMIN_ICON_DANGER,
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
  adminTarget,
  rowFallbacks,
  useAdminList,
} from '../_components/AdminParts';
import { AdminDialog, AdminConfirmDialog } from '../_components/AdminDialog';
import { PatchNotePreview } from '@/components/features';
import { ChevronDown, ChevronUp, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { IPatchNoteResponse, PatchNoteStatus } from '@/types';

const STATUS_LABELS: Record<PatchNoteStatus, string> = {
  draft: '초안',
  published: '발행됨',
};

/** 상태 배지: 초안 = 회색 테두리, 발행됨 = Accent 테두리 (PatchNotes '최신' 배지와 같은 모양) */
const STATUS_TONE: Record<PatchNoteStatus, 'muted' | 'accent'> = {
  draft: 'muted',
  published: 'accent',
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

export default function AdminPatchNotesPage() {
  const router = useRouter();
  const { isAdmin, isLoading: authLoading } = useAuth();
  const addToast = useToastStore((s) => s.addToast);
  const queryClient = useQueryClient();
  const formSession = useAdminFormSession();

  // Filter state
  const [statusFilter, setStatusFilter] = useState<PatchNoteStatus | ''>('');

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formContent, setFormContent] = useState('');
  const [formVersion, setFormVersion] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Expand state
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const buildQueryString = () => {
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    return params.toString();
  };

  const patchNotesKey = ['admin-patch-notes', statusFilter] as const;
  const patchNotesQuery = useQuery<{ success: boolean; data: IPatchNoteResponse[] }>({
    queryKey: patchNotesKey,
    queryFn: async () => {
      const qs = buildQueryString();
      const res = await fetch(`/api/patch-notes${qs ? `?${qs}` : ''}`);
      if (!res.ok) throw new Error('업데이트 소식 목록을 불러오는데 실패했습니다.');
      return res.json();
    },
    enabled: isAdmin && !authLoading,
  });
  const data = patchNotesQuery.data;
  // 다시 시도 중 상태는 그 상태 필터에만 붙는다(필터를 바꾸면 앞 조건의 오류 · 대기 상태는 바로 빠진다)
  const listState = useAdminList(patchNotesQuery, 'patch-notes-title', patchNotesKey);

  const { mutate: createPatchNote, isPending: isCreating } = useAdminMutation({
    mutationFn: async (body: { title: string; content: string; version?: string; status?: PatchNoteStatus }) => {
      const res = await fetch('/api/patch-notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('업데이트 소식 생성에 실패했습니다.');
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'patch-notes');
      addToast({ type: 'success', message: '업데이트 소식이 생성되었습니다.' });
      if (formSession.isCurrent(sessionId)) resetForm();
    },
    onError: (error: Error, _variables, sessionId) => {
      // 열린 폼의 요청이면 폼 안에 알린다(토스트는 가림막 뒤에 가린다). 이미 닫혔거나 다른 폼이면 토스트로
      if (formSession.isCurrent(sessionId)) setFormError(error.message);
      else addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  const { mutate: updatePatchNote, isPending: isUpdating } = useAdminMutation({
    mutationFn: async ({ id, ...body }: { id: string; title?: string; content?: string; version?: string }) => {
      const res = await fetch(`/api/patch-notes/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error('업데이트 소식 수정에 실패했습니다.');
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'patch-notes');
      addToast({ type: 'success', message: '업데이트 소식이 수정되었습니다.' });
      if (formSession.isCurrent(sessionId)) resetForm();
    },
    onError: (error: Error, _variables, sessionId) => {
      if (formSession.isCurrent(sessionId)) setFormError(error.message);
      else addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  const { mutate: publishPatchNote, isPending: isPublishing } = useAdminMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/patch-notes/${id}/publish`, { method: 'PATCH' });
      if (!res.ok) throw new Error('업데이트 소식 발행에 실패했습니다.');
      return res.json();
    },
    onSuccess: () => {
      void invalidateAdminData(queryClient, 'patch-notes');
      addToast({ type: 'success', message: '업데이트 소식이 발행되었습니다.' });
    },
    onError: (error: Error) => {
      addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  const { mutate: deletePatchNote, isPending: isDeleting } = useAdminMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/patch-notes/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('업데이트 소식 삭제에 실패했습니다.');
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'patch-notes');
      addToast({ type: 'success', message: '업데이트 소식이 삭제되었습니다.' });
      if (formSession.isCurrent(sessionId)) setDeletingId(null);
    },
    onError: (error: Error, _variables, sessionId) => {
      // 확인 대화상자는 열어 둔 채 그 안에 알린다
      if (formSession.isCurrent(sessionId)) setDeleteError(error.message);
      else addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  // Auth guard - render early returns AFTER all hooks
  if (authLoading) {
    return <AdminLoading />;
  }

  if (!isAdmin) {
    router.push('/planner');
    return null;
  }

  const patchNotes = data?.data ?? [];
  const rowIds = patchNotes.map((note) => note._id);

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setFormTitle('');
    setFormContent('');
    setFormVersion('');
    setShowPreview(false);
    setFormError(null);
  };

  const openCreate = () => {
    resetForm();
    formSession.begin();
    setShowForm(true);
  };

  const startEdit = (note: IPatchNoteResponse) => {
    setEditingId(note._id);
    setFormTitle(note.title);
    setFormContent(note.content);
    setFormVersion(note.version || '');
    setShowPreview(false);
    setFormError(null);
    formSession.begin();
    setShowForm(true);
  };

  // 제목 · 내용(공백만 있는 것 포함)은 대화상자가 검사한 뒤에 부른다
  const handleSubmit = (publishNow: boolean) => {
    if (isCreating || isUpdating) return;
    setFormError(null);
    const trimmedTitle = formTitle.trim();
    const trimmedContent = formContent.trim();
    const version = formVersion.trim() || undefined;

    if (editingId) {
      updatePatchNote({ id: editingId, title: trimmedTitle, content: trimmedContent, version });
    } else {
      createPatchNote({
        title: trimmedTitle,
        content: trimmedContent,
        version,
        status: publishNow ? 'published' : 'draft',
      });
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 저장 요청 중에는 입력을 얼린다(읽기 전용 모양 — disabled 와 달리 포커스가 칸에 남는다)
  const isMutating = isCreating || isUpdating;
  // 비어 있을 때도 늘 작성 입구를 둔다(필터로 비었으면 그 상태에 맞는 이름)
  const emptyCreateLabel = statusFilter === 'draft' ? '새 초안 작성' : statusFilter === 'published' ? '새 업데이트 소식 작성' : '첫 업데이트 소식 작성';

  return (
    <div className={ADMIN_PAGE}>
      <AdminHeader
        title="업데이트 소식 관리"
        description="앱 변경사항과 업데이트 내역을 관리합니다."
        actions={
          <Button type="button" className="max-md:h-11" {...adminTarget('create')} onClick={openCreate}>
            <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
            새 업데이트 소식
          </Button>
        }
      />

      <AdminPanel titleId="patch-notes-title" title="업데이트 소식 목록" meta={data ? `${patchNotes.length}건` : undefined} busy={listState.updating}>
        <AdminToolbar label="업데이트 소식 필터">
          <Select aria-label="상태" fieldSize="sm" wrapperClassName={ADMIN_FILTER}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as PatchNoteStatus | '')}
          >
            <option value="">전체 상태</option>
            <option value="draft">초안</option>
            <option value="published">발행됨</option>
          </Select>
        </AdminToolbar>

        {/* 오류는 늘 같은 자리 — 다시 시도하는 동안에도 버튼이 남고, 앞서 불러온 목록이 있으면 그대로 아래에 둔다 */}
        {listState.failed && (
          <AdminListError
            message="업데이트 소식 목록을 불러오는데 실패했습니다."
            detail={listState.cached ? ADMIN_CACHED_NOTE : undefined}
            onRetry={() => void listState.retry()}
            retrying={listState.retrying}
            retryRef={listState.retryRef}
          />
        )}

        {/* 결과 영역(늘 그려 둔다) — 앞 결과가 행이든 빈 문구든 다시 불러오는 동안 aria-busy */}
        <AdminResults busy={listState.updating}>
        {listState.loading && <AdminListLoading label="업데이트 소식 목록을 불러오는 중" />}

        {listState.showData && patchNotes.length === 0 && (
          <AdminListEmpty
            action={
              <Button variant="textPrimary" size="sm" type="button" className="max-md:h-11" onClick={openCreate}>
                <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
                {emptyCreateLabel}
              </Button>
            }
          >
            {statusFilter ? '조건에 맞는 업데이트 소식이 없습니다.' : '업데이트 소식이 없습니다.'}
          </AdminListEmpty>
        )}

        {listState.showData && patchNotes.length > 0 && (
          <AdminList aria-labelledby="patch-notes-title">
            {patchNotes.map((note) => {
              const isExpanded = expandedIds.has(note._id);
              const isLong = note.content.length > 150;
              const titleId = `patch-note-title-${note._id}`;
              const contentId = `patch-note-${note._id}`;

              return (
                <AdminRow key={note._id} className="gap-2.5 py-4 md:py-4">
                  <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        {note.version && (
                          <Badge variant="outline" tone="ink" className="text-[13px]">{note.version}</Badge>
                        )}
                        <Badge variant="outline" tone={STATUS_TONE[note.status]} className="shrink-0">
                          {STATUS_LABELS[note.status]}
                        </Badge>
                      </span>
                      <h3 id={titleId} className="m-0 text-[15px] leading-[22px] font-semibold text-ink [overflow-wrap:anywhere]">
                        {note.title}
                      </h3>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {note.status === 'draft' && (
                        <Button variant="textPrimary" size="sm" type="button"
                          className={ADMIN_TEXT_BUTTON}
                          aria-describedby={titleId}
                          aria-disabled={isPublishing || undefined}
                          {...adminTarget('publish', note._id)}
                          onClick={(e) => {
                            if (isPublishing) return;
                            // 발행되면 이 버튼이 사라진다 — 같은 행의 수정 버튼으로
                            returnPlannerFocus({ opener: e.currentTarget, fallbacks: rowFallbacks(['publish', 'edit'], rowIds, note._id) });
                            publishPatchNote(note._id);
                          }}
                        >
                          발행
                        </Button>
                      )}
                      <Button aria-label="수정" aria-describedby={titleId} title="수정" variant="text" size="icon"
                        type="button" className={ADMIN_ICON_BUTTON} {...adminTarget('edit', note._id)}
                        onClick={() => startEdit(note)}
                      >
                        <Pencil aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
                      </Button>
                      <Button aria-label="삭제" aria-describedby={titleId} title="삭제" variant="textDanger" size="icon"
                        type="button" className={ADMIN_ICON_DANGER} {...adminTarget('delete', note._id)}
                        onClick={() => { formSession.begin(); setDeleteError(null); setDeletingId(note._id); }}
                      >
                        <Trash2 aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
                      </Button>
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex flex-col items-start">
                    <p id={contentId} className={cn(
                      'm-0 max-w-[75ch] text-[14px] leading-[22px] whitespace-pre-wrap text-ink-2 [overflow-wrap:anywhere]',
                      !isExpanded && isLong && 'line-clamp-3'
                    )}>
                      {note.content}
                    </p>
                    {isLong && (
                      <Button variant="textPrimary" size="sm" type="button"
                        className="-ml-3 max-md:h-11"
                        aria-expanded={isExpanded} aria-controls={contentId} onClick={() => toggleExpand(note._id)}
                      >
                        {isExpanded ? '접기' : '더보기'}
                        {isExpanded
                          ? <ChevronUp aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                          : <ChevronDown aria-hidden="true" className="h-4 w-4" strokeWidth={2} />}
                      </Button>
                    )}
                  </div>

                  {/* Meta */}
                  <p className="m-0 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] leading-4 text-ink-2">
                    {note.createdBy && <span>작성: {note.createdBy.name}</span>}
                    <span>생성: {formatDate(note.createdAt)}</span>
                    {note.publishedAt && <span>발행: {formatDate(note.publishedAt)}</span>}
                  </p>
                </AdminRow>
              );
            })}
          </AdminList>
        )}
        </AdminResults>
      </AdminPanel>

      {/* Create/Edit Form */}
      {showForm && (
        <AdminDialog
          isPending={formSession.isPending}
          title={editingId ? '업데이트 소식 수정' : '새 업데이트 소식 작성'}
          onClose={resetForm}
          onSubmit={(intent) => handleSubmit(intent === 'publish')}
          error={formError}
          submitLabel={editingId ? '수정 저장' : '초안 저장'}
          secondaryAction={editingId ? undefined : { label: '바로 발행', pendingLabel: '발행 중...', intent: 'publish' }}
          leading={
            <Button variant="text" type="button" aria-pressed={showPreview} className="px-3 max-md:h-11" onClick={() => setShowPreview(!showPreview)}>
              {showPreview
                ? <EyeOff aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                : <Eye aria-hidden="true" className="h-4 w-4" strokeWidth={2} />}
              미리보기
            </Button>
          }
          size="lg"
          pending={isMutating}
          fallbackFocus={() => (editingId ? rowFallbacks('edit', rowIds, editingId) : ['[data-admin-action="create"]'])}
        >
          {(fieldError) => (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_160px]">
                <div className="min-w-0">
                  <Input id="pn-title" label="제목 *"
                    type="text"
                    value={formTitle}
                    onChange={(e) => { setFormTitle(e.target.value.slice(0, 200)); setFormError(null); }}
                    placeholder="업데이트 제목을 입력하세요"
                    maxLength={200}
                    required
                    readOnly={isMutating}
                    error={fieldError('pn-title')}
                  />
                  <p className="m-0 mt-1 text-right text-[12px] leading-4 text-ink-2 tabular-nums">{formTitle.length}/200</p>
                </div>
                <Input id="pn-version" label="버전"
                  type="text"
                  value={formVersion}
                  onChange={(e) => { setFormVersion(e.target.value.slice(0, 50)); setFormError(null); }}
                  placeholder="v1.0.0"
                  maxLength={50}
                  readOnly={isMutating}
                />
              </div>

              <div>
                <Textarea id="pn-content" label="내용 *"
                  value={formContent}
                  onChange={(e) => { setFormContent(e.target.value.slice(0, 5000)); setFormError(null); }}
                  placeholder="변경사항을 입력하세요..."
                  rows={6}
                  maxLength={5000}
                  required
                  readOnly={isMutating}
                  error={fieldError('pn-content')}
                />
                <p className="m-0 mt-1 text-right text-[12px] leading-4 text-ink-2 tabular-nums">{formContent.length}/5000</p>
              </div>

              {showPreview && (
                <PatchNotePreview
                  title={formTitle}
                  content={formContent}
                  version={formVersion}
                />
              )}
            </>
          )}
        </AdminDialog>
      )}

      {deletingId && (
        <AdminConfirmDialog
          isPending={formSession.isPending}
          title="업데이트 소식 삭제"
          description="정말 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다."
          onClose={() => { setDeletingId(null); setDeleteError(null); }}
          onConfirm={() => { setDeleteError(null); deletePatchNote(deletingId); }}
          pending={isDeleting}
          pendingLabel="삭제 중..."
          error={deleteError}
          fallbackFocus={() => rowFallbacks('delete', rowIds, deletingId)}
        />
      )}
    </div>
  );
}

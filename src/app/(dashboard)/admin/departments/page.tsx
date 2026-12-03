'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMutation, useAdminFormSession } from '../_components/useAdminMutation';
import { invalidateAdminData } from '../_components/adminCache';
import { useAuth } from '@/hooks/useAuth';
import { useToastStore } from '@/stores/toastStore';
import { Badge, Button, Input, Select } from '@/components/ui';
import {
  ADMIN_FILTER_WIDE,
  ADMIN_ICON_BUTTON,
  ADMIN_ICON_DANGER,
  ADMIN_PAGE,
  AdminHeader,
  AdminList,
  AdminListEmpty,
  AdminListError,
  AdminListLoading,
  AdminLoading,
  AdminPanel,
  AdminResults,
  AdminRow,
  AdminSearch,
  AdminToolbar,
  ADMIN_CACHED_NOTE,
  adminTarget,
  rowFallbacks,
  useAdminList,
} from '../_components/AdminParts';
import { AdminConfirmDialog, AdminDialog } from '../_components/AdminDialog';
import { Plus, Pencil, Trash2 } from 'lucide-react';

interface Department {
  _id: string;
  code: string;
  name: string;
  college?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

interface DepartmentForm {
  code: string;
  name: string;
  college: string;
}

const EMPTY_FORM: DepartmentForm = { code: '', name: '', college: '' };

export default function AdminDepartmentsPage() {
  const router = useRouter();
  const { isAdmin, isLoading: authLoading } = useAuth();
  const addToast = useToastStore((s) => s.addToast);
  const queryClient = useQueryClient();
  const formSession = useAdminFormSession();

  const [search, setSearch] = useState('');
  const [collegeFilter, setCollegeFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<DepartmentForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  // 확인 대화상자 대상: 열 때의 이름을 함께 둔다(목록이 바뀌어도 대상 이름이 그대로 남게)
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);

  const departmentsQuery = useQuery<{ success: boolean; data: Department[] }>({
    queryKey: ['admin-departments'],
    queryFn: async () => {
      const res = await fetch('/api/departments');
      if (!res.ok) throw new Error('학과 목록을 불러오는데 실패했습니다.');
      return res.json();
    },
    enabled: isAdmin && !authLoading,
  });
  const data = departmentsQuery.data;
  const list = useAdminList(departmentsQuery, 'departments-title');

  const { mutate: createDepartment, isPending: isCreating } = useAdminMutation({
    mutationFn: async (input: DepartmentForm) => {
      const res = await fetch('/api/departments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '학과 생성에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'departments');
      addToast({ type: 'success', message: '학과가 생성되었습니다.' });
      if (formSession.isCurrent(sessionId)) closeForm();
    },
    onError: (error: Error, _variables, sessionId) => {
      // 열린 폼의 요청이면 폼 안에 알린다(토스트는 가림막 뒤에 가린다). 이미 닫혔거나 다른 폼이면 토스트로
      if (formSession.isCurrent(sessionId)) setFormError(error.message);
      else addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  const { mutate: updateDepartment, isPending: isUpdating } = useAdminMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<DepartmentForm> }) => {
      const res = await fetch(`/api/departments/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || '학과 수정에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'departments');
      addToast({ type: 'success', message: '학과가 수정되었습니다.' });
      if (formSession.isCurrent(sessionId)) closeForm();
    },
    onError: (error: Error, _variables, sessionId) => {
      if (formSession.isCurrent(sessionId)) setFormError(error.message);
      else addToast({ type: 'warning', message: error.message });
    },
  }, formSession);

  const { mutate: deleteDepartment, isPending: isDeleting } = useAdminMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/departments/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('학과 삭제에 실패했습니다.');
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'departments');
      addToast({ type: 'success', message: '학과가 삭제되었습니다.' });
      if (formSession.isCurrent(sessionId)) setDeleting(null);
    },
    onError: (error: Error, _variables, sessionId) => {
      // 실패하면 확인 대화상자를 닫고 토스트로 알린다(닫혀 있으니 가리지 않는다)
      addToast({ type: 'warning', message: error.message });
      if (formSession.isCurrent(sessionId)) setDeleting(null);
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

  const departments = data?.data ?? [];
  const searchLower = search.toLowerCase();
  const colleges = [...new Set(departments.map(d => d.college).filter((college): college is string => !!college))].sort();
  const filtered = departments.filter(d => (!collegeFilter || d.college === collegeFilter) &&
    (!search || d.name.toLowerCase().includes(searchLower) || d.code.toLowerCase().includes(searchLower)));
  const rowIds = filtered.map((dept) => dept._id);


  function openCreateForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    formSession.begin();
    setShowForm(true);
  }

  function openEditForm(dept: Department) {
    setEditingId(dept._id);
    setForm({ code: dept.code, name: dept.name, college: dept.college || '' });
    setFormError(null);
    formSession.begin();
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
  }

  /** 입력을 바꾸면 이전 서버 오류는 지운다 */
  function editForm(patch: Partial<DepartmentForm>) {
    setForm((prev) => ({ ...prev, ...patch }));
    setFormError(null);
  }

  // 필수 칸(학과 코드 · 학과명)은 대화상자가 검사한 뒤에 부른다
  function handleSubmit() {
    if (isCreating || isUpdating) return;
    setFormError(null);
    const payload = {
      code: form.code.trim(),
      name: form.name.trim(),
      college: form.college.trim() || undefined,
    };

    if (editingId) {
      updateDepartment({ id: editingId, input: payload });
    } else {
      createDepartment(payload as DepartmentForm);
    }
  }

  // 저장 요청 중에는 입력을 얼린다(읽기 전용 모양) — 돌아온 오류(예: 409 코드 중복)가 늘 지금 보이는 입력에 대한 것이 되게
  const isSaving = isCreating || isUpdating;

  return (
    <div className={ADMIN_PAGE}>
      <AdminHeader
        title="학과 관리"
        description="학과를 추가, 수정, 삭제할 수 있습니다."
        actions={
          <Button type="button" className="max-md:h-11" {...adminTarget('create')} onClick={openCreateForm}>
            <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
            학과 추가
          </Button>
        }
      />

      <AdminPanel titleId="departments-title" title="학과 목록" meta={data ? `${filtered.length}건` : undefined} busy={list.updating}>
        <AdminToolbar label="학과 필터">
          <AdminSearch
            label="학과명 또는 코드로 검색"
            placeholder="학과명 또는 코드로 검색"
            value={search}
            onChange={setSearch}
          />
          <Select aria-label="대학" fieldSize="sm" wrapperClassName={ADMIN_FILTER_WIDE} value={collegeFilter} onChange={e => setCollegeFilter(e.target.value)}>
            <option value="">전체 대학</option>
            {colleges.map(college => <option key={college} value={college}>{college}</option>)}
          </Select>
        </AdminToolbar>

        {/* 오류는 늘 같은 자리 — 다시 시도하는 동안에도 버튼이 남고, 앞서 불러온 목록이 있으면 그대로 아래에 둔다 */}
        {list.failed && (
          <AdminListError
            message="학과 목록을 불러오는데 실패했습니다."
            detail={list.cached ? ADMIN_CACHED_NOTE : undefined}
            onRetry={() => void list.retry()}
            retrying={list.retrying}
            retryRef={list.retryRef}
          />
        )}

        {/* 결과 영역(늘 그려 둔다) — 앞 결과가 행이든 빈 문구든 다시 불러오는 동안 aria-busy */}
        <AdminResults busy={list.updating}>
        {list.loading && <AdminListLoading label="학과 목록을 불러오는 중" />}

        {list.showData && filtered.length === 0 && (
          <AdminListEmpty>{search || collegeFilter ? '검색 결과가 없습니다.' : '등록된 학과가 없습니다.'}</AdminListEmpty>
        )}

        {list.showData && filtered.length > 0 && (
          <AdminList aria-labelledby="departments-title">
            {filtered.map((dept) => {
              const nameId = `dept-name-${dept._id}`;
              return (
                <AdminRow key={dept._id} className="flex-row items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <Badge variant="outline" tone="muted" className="shrink-0">{dept.code}</Badge>
                      <span id={nameId} className="min-w-0 text-[15px] leading-[22px] font-semibold text-ink [overflow-wrap:anywhere]">
                        {dept.name}
                      </span>
                    </p>
                    <p className="m-0 mt-0.5 text-[12px] leading-4 text-ink-2">{dept.college || '단과대학 미지정'}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button aria-label="수정" aria-describedby={nameId} title="수정" variant="text" size="icon"
                      type="button" className={ADMIN_ICON_BUTTON} {...adminTarget('edit', dept._id)}
                      onClick={() => openEditForm(dept)}
                    >
                      <Pencil aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
                    </Button>
                    <Button aria-label="삭제" aria-describedby={nameId} title="삭제" variant="textDanger" size="icon"
                      type="button" className={ADMIN_ICON_DANGER} {...adminTarget('delete', dept._id)}
                      onClick={() => { formSession.begin(); setDeleting({ id: dept._id, name: dept.name }); }}
                    >
                      <Trash2 aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
                    </Button>
                  </div>
                </AdminRow>
              );
            })}
          </AdminList>
        )}
        </AdminResults>
      </AdminPanel>

      {/* Create/Edit Modal */}
      {showForm && (
        <AdminDialog
          isPending={formSession.isPending}
          title={editingId ? '학과 수정' : '학과 추가'}
          onClose={closeForm}
          onSubmit={handleSubmit}
          error={formError}
          submitLabel={editingId ? '수정' : '추가'}
          pending={isSaving}
          fallbackFocus={() => (editingId ? rowFallbacks('edit', rowIds, editingId) : ['[data-admin-action="create"]'])}
        >
          {(fieldError) => (
            <>
              <Input id="d-code" readOnly={isSaving} label="학과 코드 *"
                type="text"
                value={form.code}
                onChange={(e) => editForm({ code: e.target.value })}
                placeholder="예: CSE"
                required
                error={fieldError('d-code')}
              />
              <Input id="d-name" readOnly={isSaving} label="학과명 *"
                type="text"
                value={form.name}
                onChange={(e) => editForm({ name: e.target.value })}
                placeholder="예: 컴퓨터공학과"
                required
                error={fieldError('d-name')}
              />
              <Input id="d-college" readOnly={isSaving} label="단과대학"
                type="text"
                value={form.college}
                onChange={(e) => editForm({ college: e.target.value })}
                placeholder="예: 공과대학"
              />
            </>
          )}
        </AdminDialog>
      )}

      {/* Delete Confirmation */}
      {deleting && (
        <AdminConfirmDialog
          isPending={formSession.isPending}
          title="학과 삭제"
          description={<>‘{deleting.name}’ 학과를 정말로 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.</>}
          onClose={() => setDeleting(null)}
          onConfirm={() => { if (!isDeleting) deleteDepartment(deleting.id); }}
          pending={isDeleting}
          pendingLabel="삭제 중..."
          fallbackFocus={() => rowFallbacks('delete', rowIds, deleting.id)}
        />
      )}
    </div>
  );
}

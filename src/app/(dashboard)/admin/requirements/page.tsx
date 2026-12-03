'use client';

import { useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMutation, useAdminFormSession } from '../_components/useAdminMutation';
import { invalidateAdminData } from '../_components/adminCache';
import { useAuth } from '@/hooks/useAuth';
import { useToastStore } from '@/stores/toastStore';
import { Badge, Button, Input, Select } from '@/components/ui';
import {
  ADMIN_FILTER,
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
import { DEFAULT_REQUIREMENT_YEAR } from '@/lib/constants';

interface MajorConfig {
  majorRequiredMin: number | null;
  majorCredits: number | null;
}

interface MinorConfig extends MajorConfig {
  primaryMajorMin: number | null;
}

interface RequirementItem {
  _id: string;
  college: string;
  departmentName: string;
  year: number;
  generalCredits: number | null;
  single: MajorConfig;
  double: MajorConfig;
  minor: MinorConfig;
  totalCredits: number;
  availableMajorTypes: string[];
}

interface FormData {
  college: string;
  departmentName: string;
  year: number;
  totalCredits: number | '';
  generalCredits: number | '' | null;
  noGeneral: boolean;
  single: { majorRequiredMin: number | '' | null; majorCredits: number | '' | null };
  double: { majorRequiredMin: number | '' | null; majorCredits: number | '' | null };
  minor: { majorRequiredMin: number | '' | null; majorCredits: number | '' | null; primaryMajorMin: number | '' | null };
}

const initialForm: FormData = {
  college: '',
  departmentName: '',
  year: 2025,
  totalCredits: '',
  generalCredits: '',
  noGeneral: false,
  single: { majorRequiredMin: '', majorCredits: '' },
  double: { majorRequiredMin: '', majorCredits: '' },
  minor: { majorRequiredMin: '', majorCredits: '', primaryMajorMin: '' },
};

function numOrNull(val: number | '' | null): number | null {
  if (val === '' || val === null) return null;
  return val;
}

function displayNum(val: number | null): string {
  return val !== null ? String(val) : '-';
}

export default function AdminRequirementsPage() {
  const router = useRouter();
  const { isAdmin, isLoading: authLoading } = useAuth();
  const addToast = useToastStore((s) => s.addToast);
  const queryClient = useQueryClient();
  const formSession = useAdminFormSession();

  const [searchQuery, setSearchQuery] = useState('');
  const [collegeFilter, setCollegeFilter] = useState('');
  const [yearFilter, setYearFilter] = useState<number | ''>(DEFAULT_REQUIREMENT_YEAR);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormData>(initialForm);
  const [formError, setFormError] = useState<string | null>(null);
  // 확인 대화상자 대상: 열 때의 이름을 함께 둔다(목록이 바뀌어도 대상 이름이 그대로 남게)
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);

  const requirementsQuery = useQuery<{ success: boolean; data: RequirementItem[] }>({
    queryKey: ['admin-requirements'],
    queryFn: async () => {
      const res = await fetch('/api/admin/requirements');
      if (!res.ok) throw new Error('졸업요건 목록을 불러오는데 실패했습니다.');
      return res.json();
    },
    enabled: isAdmin && !authLoading,
  });
  const data = requirementsQuery.data;
  const listState = useAdminList(requirementsQuery, 'requirements-title');

  const { mutate: createRequirement, isPending: isCreating } = useAdminMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await fetch('/api/admin/requirements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || '생성에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'requirements');
      addToast({ type: 'success', message: '졸업요건이 생성되었습니다.' });
      if (formSession.isCurrent(sessionId)) closeForm();
    },
    onError: (err: Error, _variables, sessionId) => {
      // 열린 폼의 요청이면 폼 안에 알린다(토스트는 가림막 뒤에 가린다). 이미 닫혔거나 다른 폼이면 토스트로
      if (formSession.isCurrent(sessionId)) setFormError(err.message);
      else addToast({ type: 'warning', message: err.message });
    },
  }, formSession);

  const { mutate: updateRequirement, isPending: isUpdating } = useAdminMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => {
      const res = await fetch(`/api/admin/requirements/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || '수정에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'requirements');
      addToast({ type: 'success', message: '졸업요건이 수정되었습니다.' });
      if (formSession.isCurrent(sessionId)) closeForm();
    },
    onError: (err: Error, _variables, sessionId) => {
      // 열린 폼의 요청이면 폼 안에 알린다(토스트는 가림막 뒤에 가린다). 이미 닫혔거나 다른 폼이면 토스트로
      if (formSession.isCurrent(sessionId)) setFormError(err.message);
      else addToast({ type: 'warning', message: err.message });
    },
  }, formSession);

  const { mutate: deleteRequirement, isPending: isDeleting } = useAdminMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/admin/requirements/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || '삭제에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'requirements');
      addToast({ type: 'success', message: '졸업요건이 삭제되었습니다.' });
      if (formSession.isCurrent(sessionId)) setDeleting(null);
    },
    onError: (err: Error, _variables, sessionId) => {
      // 실패하면 확인 대화상자를 닫고 토스트로 알린다(닫혀 있으니 가리지 않는다)
      addToast({ type: 'warning', message: err.message });
      if (formSession.isCurrent(sessionId)) setDeleting(null);
    },
  }, formSession);

  const requirements = useMemo(() => data?.data ?? [], [data?.data]);

  const colleges = useMemo(() => {
    const set = new Set(requirements.map((r) => r.college));
    return Array.from(set).sort();
  }, [requirements]);

  const filtered = useMemo(() => {
    return requirements.filter((r) => {
      if (yearFilter && r.year !== yearFilter) return false;
      if (collegeFilter && r.college !== collegeFilter) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        if (!r.departmentName.toLowerCase().includes(q) && !r.college.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [requirements, yearFilter, collegeFilter, searchQuery]);

  const grouped = useMemo(() => {
    const map = new Map<string, RequirementItem[]>();
    for (const r of filtered) {
      const list = map.get(r.college) || [];
      list.push(r);
      map.set(r.college, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setForm(initialForm);
    setFormError(null);
  }

  /** 입력을 바꾸면 이전 서버 오류는 지운다 */
  function editForm(next: FormData) {
    setForm(next);
    setFormError(null);
  }

  function openCreate() {
    setForm(initialForm);
    setEditingId(null);
    setFormError(null);
    formSession.begin();
    setShowForm(true);
  }

  function openEdit(item: RequirementItem) {
    setForm({
      college: item.college,
      departmentName: item.departmentName,
      year: item.year,
      totalCredits: item.totalCredits,
      generalCredits: item.generalCredits ?? '',
      noGeneral: item.generalCredits === null,
      single: {
        majorRequiredMin: item.single.majorRequiredMin ?? '',
        majorCredits: item.single.majorCredits ?? '',
      },
      double: {
        majorRequiredMin: item.double.majorRequiredMin ?? '',
        majorCredits: item.double.majorCredits ?? '',
      },
      minor: {
        majorRequiredMin: item.minor.majorRequiredMin ?? '',
        majorCredits: item.minor.majorCredits ?? '',
        primaryMajorMin: item.minor.primaryMajorMin ?? '',
      },
    });
    setEditingId(item._id);
    setFormError(null);
    formSession.begin();
    setShowForm(true);
  }

  // 필수 · 범위(졸업학점 1 이상, 나머지 0 이상 정수)는 대화상자가 칸 규칙으로 검사한 뒤에 부른다
  function handleSubmit() {
    if (isCreating || isUpdating) return;
    setFormError(null);
    const body = {
      college: form.college,
      departmentName: form.departmentName,
      year: form.year,
      totalCredits: Number(form.totalCredits) || 0,
      // 0 은 '교양 0학점'이다 — '교양 없음'(null)과 다르므로 그대로 보낸다
      generalCredits: form.noGeneral ? null : numOrNull(form.generalCredits),
      single: {
        majorRequiredMin: numOrNull(form.single.majorRequiredMin),
        majorCredits: numOrNull(form.single.majorCredits),
      },
      double: {
        majorRequiredMin: numOrNull(form.double.majorRequiredMin),
        majorCredits: numOrNull(form.double.majorCredits),
      },
      minor: {
        majorRequiredMin: numOrNull(form.minor.majorRequiredMin),
        majorCredits: numOrNull(form.minor.majorCredits),
        primaryMajorMin: numOrNull(form.minor.primaryMajorMin),
      },
    };

    if (editingId) {
      updateRequirement({ id: editingId, body });
    } else {
      createRequirement(body);
    }
  }


  // Auth guard - render early returns AFTER all hooks
  if (authLoading) {
    return <AdminLoading />;
  }

  if (!isAdmin) {
    router.push('/planner');
    return null;
  }

  // 저장 요청 중에는 입력을 얼린다(읽기 전용 모양) — 돌아온 오류가 늘 지금 보이는 입력에 대한 것이 되게
  const isSaving = isCreating || isUpdating;
  const rowIds = grouped.flatMap(([, items]) => items.map((item) => item._id));
  const toNumber = (value: string) => (value ? Number(value) : '');

  return (
    <div className={ADMIN_PAGE}>
      <AdminHeader
        title="졸업 요건 관리"
        description="학과별 졸업 요건을 관리합니다."
        actions={
          <Button type="button" className="max-md:h-11" {...adminTarget('create')} onClick={openCreate}>
            <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
            추가
          </Button>
        }
      />

      <AdminPanel titleId="requirements-title" title="졸업 요건 목록" meta={data ? `${filtered.length}건` : undefined} busy={listState.updating}>
        <AdminToolbar label="졸업 요건 필터">
          <AdminSearch
            label="학과명 검색"
            placeholder="학과명 검색"
            value={searchQuery}
            onChange={setSearchQuery}
          />
          <Select aria-label="대학" fieldSize="sm" wrapperClassName={ADMIN_FILTER_WIDE}
            value={collegeFilter}
            onChange={(e) => setCollegeFilter(e.target.value)}
          >
            <option value="">전체 대학</option>
            {colleges.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select aria-label="기준 연도" fieldSize="sm" wrapperClassName={ADMIN_FILTER}
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">전체 연도</option>
            <option value={2025}>2025년</option>
            <option value={2026}>2026년</option>
          </Select>
        </AdminToolbar>

        {/* 오류는 늘 같은 자리 — 다시 시도하는 동안에도 버튼이 남고, 앞서 불러온 목록이 있으면 그대로 아래에 둔다 */}
        {listState.failed && (
          <AdminListError
            message="졸업요건 목록을 불러오는데 실패했습니다."
            detail={listState.cached ? ADMIN_CACHED_NOTE : undefined}
            onRetry={() => void listState.retry()}
            retrying={listState.retrying}
            retryRef={listState.retryRef}
          />
        )}

        {/* 결과 영역(늘 그려 둔다) — 앞 결과가 행이든 빈 문구든 다시 불러오는 동안 aria-busy */}
        <AdminResults busy={listState.updating}>
        {listState.loading && <AdminListLoading label="졸업요건 목록을 불러오는 중" />}

        {listState.showData && filtered.length === 0 && (
          <AdminListEmpty>
            {searchQuery || collegeFilter ? '검색 결과가 없습니다.' : '등록된 졸업요건이 없습니다.'}
          </AdminListEmpty>
        )}

        {/* 대학별 묶음: 묶음 제목(13/18 600 Ink2) 아래 행 목록(행마다 위 1px Line) */}
        {listState.showData && grouped.length > 0 && (
          <div className="flex min-w-0 flex-col pb-1 md:pb-2">
            {grouped.map(([college, items], groupIndex) => {
              const groupId = `requirements-group-${groupIndex}`;
              return (
                <section key={college} aria-labelledby={groupId} className="flex min-w-0 flex-col">
                  <h3 id={groupId} className="m-0 px-4 pt-4 pb-2 text-[13px] leading-[18px] font-semibold text-ink-2 md:px-6">
                    {college} <span className="font-medium tabular-nums">· {items.length}건</span>
                  </h3>
                  <AdminList aria-labelledby={groupId} className="pb-0 md:pb-0">
                    {items.map((item) => {
                      const nameId = `requirement-name-${item._id}`;
                      return (
                        <AdminRow key={item._id} className="flex-row items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                              <span id={nameId} className="min-w-0 text-[15px] leading-[22px] font-semibold text-ink [overflow-wrap:anywhere]">
                                {item.departmentName}
                              </span>
                              <Badge variant="outline" tone="muted" className="shrink-0">{item.year}년</Badge>
                            </p>
                            <p className="m-0 mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[14px] leading-5 text-ink-2">
                              <span>졸업학점 <strong className="font-semibold text-ink tabular-nums">{item.totalCredits}</strong></span>
                              <span>교양 <strong className="font-semibold text-ink tabular-nums">{displayNum(item.generalCredits)}</strong></span>
                            </p>
                            <p className="m-0 mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] leading-4 text-ink-2">
                              <span>
                                단일전공: 핵심 {displayNum(item.single.majorRequiredMin)} / 전공 {displayNum(item.single.majorCredits)}
                              </span>
                              <span>
                                복수전공: 핵심 {displayNum(item.double.majorRequiredMin)} / 전공 {displayNum(item.double.majorCredits)}
                              </span>
                              <span>
                                부전공: 핵심 {displayNum(item.minor.majorRequiredMin)} / 전공 {displayNum(item.minor.majorCredits)}
                                {item.minor.primaryMajorMin !== null && ` (주전공 최소 ${item.minor.primaryMajorMin})`}
                              </span>
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <Button aria-label="수정" aria-describedby={nameId} title="수정" variant="text" size="icon"
                              type="button" className={ADMIN_ICON_BUTTON} {...adminTarget('edit', item._id)}
                              onClick={() => openEdit(item)}
                            >
                              <Pencil aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
                            </Button>
                            <Button aria-label="삭제" aria-describedby={nameId} title="삭제" variant="textDanger" size="icon"
                              type="button" className={ADMIN_ICON_DANGER} {...adminTarget('delete', item._id)}
                              onClick={() => { formSession.begin(); setDeleting({ id: item._id, name: `${item.departmentName} (${item.year}년)` }); }}
                            >
                              <Trash2 aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
                            </Button>
                          </div>
                        </AdminRow>
                      );
                    })}
                  </AdminList>
                </section>
              );
            })}
          </div>
        )}
        </AdminResults>
      </AdminPanel>

      {/* Form Modal */}
      {showForm && (
        <AdminDialog
          isPending={formSession.isPending}
          title={editingId ? '졸업요건 수정' : '졸업요건 추가'}
          onClose={closeForm}
          onSubmit={handleSubmit}
          error={formError}
          submitLabel={editingId ? '수정' : '추가'}
          size="lg"
          pending={isSaving}
          fallbackFocus={() => (editingId ? rowFallbacks('edit', rowIds, editingId) : ['[data-admin-action="create"]'])}
        >
          {(fieldError) => (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Input id="r-college" readOnly={isSaving} label="대학 *"
                  type="text"
                  required
                  value={form.college}
                  onChange={(e) => editForm({ ...form, college: e.target.value })}
                  placeholder="공과대학"
                  error={fieldError('r-college')}
                />
                <Input id="r-department" readOnly={isSaving} label="학과명 *"
                  type="text"
                  required
                  value={form.departmentName}
                  onChange={(e) => editForm({ ...form, departmentName: e.target.value })}
                  placeholder="건축학부 건축학전공"
                  error={fieldError('r-department')}
                />
                <Select id="r-year" disabled={isSaving} label="적용 연도 *"
                  value={form.year}
                  onChange={(e) => editForm({ ...form, year: Number(e.target.value) })}
                >
                  <option value={2025}>2025</option>
                  <option value={2026}>2026</option>
                </Select>
                <Input id="r-total" readOnly={isSaving} label="졸업학점 *"
                  type="number"
                  inputMode="numeric"
                  required
                  min={1}
                  value={form.totalCredits}
                  onChange={(e) => editForm({ ...form, totalCredits: toNumber(e.target.value) })}
                  error={fieldError('r-total')}
                />
                <div className="flex min-w-0 flex-col">
                  <Input id="r-general" readOnly={isSaving} label="교양학점"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    disabled={form.noGeneral}
                    value={form.noGeneral ? '' : (form.generalCredits ?? '')}
                    onChange={(e) => editForm({ ...form, generalCredits: toNumber(e.target.value) })}
                    error={fieldError('r-general')}
                  />
                  <label className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2 self-start text-[14px] leading-5 text-ink md:min-h-8">
                    <input
                      type="checkbox"
                      disabled={isSaving}
                      checked={form.noGeneral}
                      onChange={(e) => editForm({ ...form, noGeneral: e.target.checked, generalCredits: e.target.checked ? null : '' })}
                      className="h-[18px] w-[18px] cursor-pointer accent-accent"
                    />
                    교양 없음
                  </label>
                </div>
              </div>

              {(
                [
                  { key: 'single', legend: '단일전공' },
                  { key: 'double', legend: '복수전공' },
                  { key: 'minor', legend: '부전공' },
                ] as const
              ).map(({ key, legend }) => (
                <fieldset key={key} className="m-0 min-w-0 border-0 border-t border-line p-0 pt-4">
                  <legend className="float-left mb-3 w-full p-0 text-[14px] leading-5 font-bold text-ink">{legend}</legend>
                  <div className="clear-both grid grid-cols-2 gap-3 md:gap-4">
                    <Input id={`r-${key}-required`} readOnly={isSaving} label="전공핵심 최소" data-label={`${legend} 전공핵심 최소`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={form[key].majorRequiredMin ?? ''}
                      onChange={(e) => editForm({ ...form, [key]: { ...form[key], majorRequiredMin: toNumber(e.target.value) } })}
                      error={fieldError(`r-${key}-required`)}
                    />
                    <Input id={`r-${key}-credits`} readOnly={isSaving} label="전공계" data-label={`${legend} 전공계`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      value={form[key].majorCredits ?? ''}
                      onChange={(e) => editForm({ ...form, [key]: { ...form[key], majorCredits: toNumber(e.target.value) } })}
                      error={fieldError(`r-${key}-credits`)}
                    />
                    {key === 'minor' && (
                      <Input id="r-minor-primary" readOnly={isSaving} label="부전공 시 주전공 최소"
                        wrapperClassName="col-span-2"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={form.minor.primaryMajorMin ?? ''}
                        onChange={(e) => editForm({ ...form, minor: { ...form.minor, primaryMajorMin: toNumber(e.target.value) } })}
                        error={fieldError('r-minor-primary')}
                      />
                    )}
                  </div>
                </fieldset>
              ))}
            </>
          )}
        </AdminDialog>
      )}

      {/* Delete Confirmation */}
      {deleting && (
        <AdminConfirmDialog
          isPending={formSession.isPending}
          title="졸업요건 삭제"
          description={<>{deleting.name} 졸업요건을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.</>}
          onClose={() => setDeleting(null)}
          onConfirm={() => { if (!isDeleting) deleteRequirement(deleting.id); }}
          pending={isDeleting}
          pendingLabel="삭제 중..."
          fallbackFocus={() => rowFallbacks('delete', rowIds, deleting.id)}
        />
      )}
    </div>
  );
}

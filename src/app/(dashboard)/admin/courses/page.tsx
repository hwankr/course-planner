'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMutation, useAdminFormSession } from '../_components/useAdminMutation';
import { invalidateAdminData } from '../_components/adminCache';
import { useAuth } from '@/hooks/useAuth';
import { useToastStore } from '@/stores/toastStore';
import { Button, CategoryCode, FIELD_LABEL, FilterChip, Input, Select, Textarea, fieldHelperClass } from '@/components/ui';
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
  useAdminRetry,
} from '../_components/AdminParts';
import { AdminDialog, AdminConfirmDialog, type AdminProblem } from '../_components/AdminDialog';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { DEFAULT_CURRICULUM_YEAR } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { buildOfficialCoursePayload, type CourseFormData } from './courseForm';
import { AdminPagination } from '../_components/AdminPagination';
import type { Pagination } from '@/types/admin';
import type { RequirementCategory, Semester } from '@/types';

// ============================================
// Types
// ============================================

interface DepartmentItem {
  _id: string;
  code: string;
  name: string;
}

interface CourseItem {
  _id: string;
  code: string;
  name: string;
  credits: number;
  department?: DepartmentItem;
  semesters: Semester[];
  category?: RequirementCategory;
  recommendedYear?: number;
  recommendedSemester?: Semester;
  description?: string;
  isActive: boolean;
}

// ============================================
// Constants
// ============================================

const CATEGORY_LABELS: Record<RequirementCategory, string> = {
  major_required: '전공핵심',
  major_compulsory: '전공필수',
  major_elective: '전공선택',
  general_required: '교양필수',
  general_elective: '교양선택',
  free_elective: '자유선택',
  teaching: '교직',
};

const SEMESTER_LABELS: Record<Semester, string> = {
  spring: '1학기',
  summer: '여름학기',
  fall: '2학기',
  winter: '겨울학기',
};

const ALL_SEMESTERS: Semester[] = ['spring', 'summer', 'fall', 'winter'];
const ALL_CATEGORIES: RequirementCategory[] = [
  'major_required', 'major_compulsory', 'major_elective',
  'general_required', 'general_elective', 'free_elective', 'teaching',
];

const EMPTY_FORM: CourseFormData = {
  code: '',
  name: '',
  credits: 3,
  department: '',
  category: '',
  semesters: [],
  recommendedYear: '1',
  recommendedSemester: 'spring',
  curriculumYear: DEFAULT_CURRICULUM_YEAR,
  description: '',
};

// ============================================
// Component
// ============================================

export default function AdminCoursesPage() {
  const router = useRouter();
  const { isAdmin, isLoading: authLoading } = useAuth();
  const addToast = useToastStore((s) => s.addToast);
  const queryClient = useQueryClient();
  const formSession = useAdminFormSession();

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<RequirementCategory | ''>('');
  const [yearFilter, setYearFilter] = useState(DEFAULT_CURRICULUM_YEAR);

  const [page, setPage] = useState(1);

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editingCourse, setEditingCourse] = useState<CourseItem | null>(null);
  const [formData, setFormData] = useState<CourseFormData>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  // 확인 대화상자 대상: 열 때의 이름을 함께 둔다(늦게 온 검색 결과로 목록이 바뀌어도 '선택한'으로 바뀌지 않게)
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
  const departmentFilterRef = useRef<HTMLSelectElement>(null);

  // ---- Queries ----

  const buildQueryString = () => {
    const params = new URLSearchParams();
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    if (departmentFilter) params.set('departmentId', departmentFilter);
    if (categoryFilter) params.set('category', categoryFilter);
    if (yearFilter) params.set('curriculumYear', String(yearFilter));
    params.set('page', String(page));
    params.set('limit', '50');
    return params.toString();
  };

  // 필터 · 쪽을 바꾸는 동안 앞 목록을 그대로 보여 준다(목록과 쪽 넘김 버튼이 사라졌다 생기지 않아 포커스가 남는다)
  const coursesKey = ['admin-courses', searchTerm, departmentFilter, categoryFilter, yearFilter, page] as const;
  const coursesQuery = useQuery<{ success: boolean; data: CourseItem[]; pagination: Pagination }>({
    queryKey: coursesKey,
    queryFn: async () => {
      const qs = buildQueryString();
      const res = await fetch(`/api/courses${qs ? `?${qs}` : ''}`);
      if (!res.ok) throw new Error('과목 목록을 불러오는데 실패했습니다.');
      return res.json();
    },
    enabled: isAdmin && !authLoading,
    placeholderData: keepPreviousData,
  });

  const { data: departmentsData, isError: departmentsError, refetch: retryDepartments } = useQuery<{ success: boolean; data: DepartmentItem[] }>({
    queryKey: ['admin-departments'],
    queryFn: async () => {
      const res = await fetch('/api/departments');
      if (!res.ok) throw new Error('학과 목록을 불러오는데 실패했습니다.');
      return res.json();
    },
    enabled: isAdmin && !authLoading,
  });

  const coursesData = coursesQuery.data;
  // 다시 시도 중 상태는 그 검색 · 필터 · 쪽에만 붙는다(대상을 바꾸면 앞 대상의 오류 · 대기 상태는 바로 빠진다)
  const list = useAdminList(coursesQuery, 'courses-title', coursesKey);
  // 학과 다시 시도: 성공하면 채워진 학과 필터로 포커스
  const departmentsRetry = useAdminRetry(retryDepartments, () => departmentFilterRef.current);

  // ---- Mutations ----

  const { mutate: createCourse, isPending: isCreating } = useAdminMutation({
    mutationFn: async (data: CourseFormData) => {
      const body = buildOfficialCoursePayload(data);

      const res = await fetch('/api/courses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || '과목 생성에 실패했습니다.');
      return result;
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'courses');
      addToast({ type: 'success', message: '과목이 생성되었습니다.' });
      if (formSession.isCurrent(sessionId)) closeForm();
    },
    onError: (err: Error, _variables, sessionId) => {
      // 열린 폼의 요청이면 폼 안에 알린다(토스트는 가림막 뒤에 가린다). 이미 닫혔거나 다른 폼이면 토스트로
      if (formSession.isCurrent(sessionId)) setFormError(err.message);
      else addToast({ type: 'warning', message: err.message });
    },
  }, formSession);

  const { mutate: updateCourse, isPending: isUpdating } = useAdminMutation({
    mutationFn: async ({ id, data }: { id: string; data: CourseFormData }) => {
      const body: Record<string, unknown> = {
        code: data.code.toUpperCase(),
        name: data.name,
        credits: data.credits,
        semesters: data.semesters,
      };
      if (data.department) body.department = data.department;
      else body.department = '';
      if (data.category) body.category = data.category;
      if (data.recommendedYear) body.recommendedYear = parseInt(data.recommendedYear, 10);
      if (data.description.trim()) body.description = data.description.trim();

      const res = await fetch(`/api/courses/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || '과목 수정에 실패했습니다.');
      return result;
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'courses');
      addToast({ type: 'success', message: '과목이 수정되었습니다.' });
      if (formSession.isCurrent(sessionId)) closeForm();
    },
    onError: (err: Error, _variables, sessionId) => {
      if (formSession.isCurrent(sessionId)) setFormError(err.message);
      else addToast({ type: 'warning', message: err.message });
    },
  }, formSession);

  const { mutate: deleteCourse, isPending: isDeleting } = useAdminMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/courses/${id}`, { method: 'DELETE' });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || '과목 삭제에 실패했습니다.');
      return result;
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'courses');
      addToast({ type: 'success', message: '과목이 삭제되었습니다.' });
      if (formSession.isCurrent(sessionId)) setDeleting(null);
    },
    onError: (err: Error, _variables, sessionId) => {
      // 실패하면 확인 대화상자를 닫고 토스트로 알린다(닫혀 있으니 가리지 않는다)
      addToast({ type: 'warning', message: err.message });
      if (formSession.isCurrent(sessionId)) setDeleting(null);
    },
  }, formSession);

  // ---- Handlers ----

  const openCreateForm = () => {
    setEditingCourse(null);
    setFormData(EMPTY_FORM);
    setFormError(null);
    formSession.begin();
    setShowForm(true);
  };

  const openEditForm = (course: CourseItem) => {
    setEditingCourse(course);
    setFormData({
      code: course.code,
      name: course.name,
      credits: course.credits,
      department: course.department?._id || '',
      category: course.category || '',
      semesters: [...course.semesters],
      recommendedYear: course.recommendedYear?.toString() || '1',
      recommendedSemester: course.recommendedSemester === 'fall' ? 'fall' : 'spring',
      curriculumYear: yearFilter,
      description: course.description || '',
    });
    setFormError(null);
    formSession.begin();
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditingCourse(null);
    setFormData(EMPTY_FORM);
    setFormError(null);
  };

  /** 입력을 바꾸면 이전 서버 오류는 지운다 (알림은 늘 지금의 문제만) */
  const editForm = (update: (prev: CourseFormData) => CourseFormData) => {
    setFormData(update);
    setFormError(null);
  };

  // 칸 규칙(필수 · 범위)은 대화상자가 읽는다. 여기서는 칸으로 표현할 수 없는 문제만
  const validateForm = (): AdminProblem[] => {
    const problems: AdminProblem[] = [];
    if (!editingCourse && departmentsError) {
      problems.push({ id: 'c-department', message: '학과 목록을 불러오지 못해 학과를 고를 수 없습니다. 학과 목록을 다시 불러와 주세요.' });
    }
    if (formData.semesters.length === 0) problems.push({ id: 'c-semesters', message: '개설 학기를 하나 이상 선택해주세요.' });
    return problems;
  };

  const handleSubmit = () => {
    if (isCreating || isUpdating) return;
    setFormError(null);
    if (editingCourse) {
      updateCourse({ id: editingCourse._id, data: formData });
    } else {
      try { buildOfficialCoursePayload(formData); } catch (error) {
        setFormError((error as Error).message); return;
      }
      createCourse(formData);
    }
  };

  const toggleSemester = (sem: Semester) => {
    editForm((prev) => ({
      ...prev,
      semesters: prev.semesters.includes(sem)
        ? prev.semesters.filter((s) => s !== sem)
        : [...prev.semesters, sem],
    }));
  };

  // ---- Auth guard ----

  if (authLoading) {
    return <AdminLoading />;
  }

  if (!isAdmin) {
    router.push('/planner');
    return null;
  }

  const courses = coursesData?.data ?? [];
  const courseIds = courses.map((course) => course._id);
  const departments = departmentsData?.data ?? [];
  // 저장 요청 중에는 입력을 얼린다(읽기 전용 모양) — 돌아온 오류가 늘 지금 보이는 입력에 대한 것이 되게
  const isSaving = isCreating || isUpdating;
  const formTargetId = editingCourse?._id;

  return (
    <div className={ADMIN_PAGE}>
      <AdminHeader
        title="과목 관리"
        description="등록된 과목을 관리합니다."
        actions={
          <Button type="button" className="max-md:h-11" {...adminTarget('create')} onClick={openCreateForm}>
            <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
            과목 추가
          </Button>
        }
      />

      <AdminPanel
        titleId="courses-title"
        title="과목 목록"
        meta={coursesData ? `총 ${coursesData.pagination.total.toLocaleString()}건` : undefined}
        busy={list.updating}
      >
        <AdminToolbar label="과목 필터">
          <AdminSearch
            label="과목명 또는 코드 검색"
            placeholder="과목명 또는 코드 검색"
            value={searchTerm}
            onChange={(value) => { setPage(1); setSearchTerm(value); }}
          />
          <Select ref={departmentFilterRef} aria-label="학과" fieldSize="sm" wrapperClassName={ADMIN_FILTER_WIDE}
            value={departmentFilter}
            onChange={(e) => { setPage(1); setDepartmentFilter(e.target.value); }}
          >
            <option value="">전체 학과</option>
            {departments.map((dept) => (
              <option key={dept._id} value={dept._id}>
                {dept.name}
              </option>
            ))}
          </Select>
          <Select aria-label="카테고리" fieldSize="sm" wrapperClassName={ADMIN_FILTER}
            value={categoryFilter}
            onChange={(e) => { setPage(1); setCategoryFilter(e.target.value as RequirementCategory | ''); }}
          >
            <option value="">전체 카테고리</option>
            {ALL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </Select>
          <Select aria-label="기준 연도" fieldSize="sm" wrapperClassName={ADMIN_FILTER}
            value={yearFilter}
            onChange={(e) => { setPage(1); setYearFilter(Number(e.target.value)); }}
          >
            <option value={2025}>2025년</option>
            <option value={2026}>2026년</option>
          </Select>
        </AdminToolbar>

        {(departmentsError || departmentsRetry.retrying) && (
          <AdminListError
            message="학과 목록을 불러오는데 실패했습니다."
            onRetry={() => void departmentsRetry.retry()}
            retrying={departmentsRetry.retrying}
            retryRef={departmentsRetry.retryRef}
            retryLabel="학과 다시 시도"
          />
        )}
        <AdminPagination pagination={coursesData?.pagination} pending={coursesQuery.isLoading || coursesQuery.isPlaceholderData} onPage={setPage} />

        {/* 오류는 늘 같은 자리 — 다시 시도하는 동안에도 버튼이 남고, 앞서 불러온 목록이 있으면 그대로 아래에 둔다 */}
        {list.failed && (
          <AdminListError
            message="과목 목록을 불러오는데 실패했습니다."
            detail={list.cached ? ADMIN_CACHED_NOTE : undefined}
            onRetry={() => void list.retry()}
            retrying={list.retrying}
            retryRef={list.retryRef}
          />
        )}

        {/* 결과 영역(늘 그려 둔다) — 앞 결과가 행이든 빈 문구든 다시 불러오는 동안 aria-busy */}
        <AdminResults busy={list.updating}>
        {list.loading && <AdminListLoading label="과목 목록을 불러오는 중" />}

        {list.showData && courses.length === 0 && (
          <AdminListEmpty>
            {searchTerm || departmentFilter || categoryFilter ? '조건에 맞는 과목이 없습니다.' : '등록된 과목이 없습니다.'}
          </AdminListEmpty>
        )}

        {list.showData && courses.length > 0 && (
          <AdminList aria-labelledby="courses-title">
            {courses.map((course) => {
              const nameId = `course-name-${course._id}`;
              const meta = [
                course.category ? CATEGORY_LABELS[course.category] : null,
                course.code,
                `${course.credits}학점`,
                course.department?.name,
                course.semesters.length > 0 ? course.semesters.map((s) => SEMESTER_LABELS[s]).join(', ') : null,
                course.recommendedYear ? `${course.recommendedYear}학년 권장` : null,
              ].filter(Boolean);
              return (
                <AdminRow key={course._id} className="flex-row items-center gap-3">
                  {course.category ? (
                    <CategoryCode category={course.category} decorative />
                  ) : (
                    <span aria-hidden="true" className="h-9 w-9 shrink-0 rounded-[9px] bg-fill" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p id={nameId} className="m-0 text-[15px] leading-[22px] font-semibold text-ink [overflow-wrap:anywhere]">
                      {course.name}
                    </p>
                    <p className="m-0 mt-0.5 text-[12px] leading-4 text-ink-2 [overflow-wrap:anywhere]">{meta.join(' · ')}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button aria-label="수정" aria-describedby={nameId} title="수정" variant="text" size="icon"
                      type="button" className={ADMIN_ICON_BUTTON} {...adminTarget('edit', course._id)}
                      onClick={() => openEditForm(course)}
                    >
                      <Pencil aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
                    </Button>
                    <Button aria-label="삭제" aria-describedby={nameId} title="삭제" variant="textDanger" size="icon"
                      type="button" className={ADMIN_ICON_DANGER} {...adminTarget('delete', course._id)}
                      onClick={() => { formSession.begin(); setDeleting({ id: course._id, name: course.name }); }}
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
          title={editingCourse ? '과목 수정' : '과목 추가'}
          description={editingCourse ? `${editingCourse.code} · ${editingCourse.name}` : `${formData.curriculumYear}년 교육과정에 공식 과목으로 추가합니다.`}
          onClose={closeForm}
          onSubmit={handleSubmit}
          validate={validateForm}
          error={formError}
          submitLabel={editingCourse ? '수정' : '추가'}
          size="lg"
          pending={isSaving}
          fallbackFocus={() => (formTargetId ? rowFallbacks('edit', courseIds, formTargetId) : ['[data-admin-action="create"]'])}
        >
          {(fieldError) => (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Input id="c-code" readOnly={isSaving} label="과목 코드 *"
                  type="text"
                  value={formData.code}
                  onChange={(e) => editForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="예: CSE1001"
                  required
                  error={fieldError('c-code')}
                />
                <Input id="c-name" readOnly={isSaving} label="과목명 *"
                  type="text"
                  value={formData.name}
                  onChange={(e) => editForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="예: 프로그래밍 기초"
                  required
                  error={fieldError('c-name')}
                />
                <Input id="c-credits" readOnly={isSaving} label="학점 *"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={12}
                  value={formData.credits}
                  onChange={(e) => editForm((p) => ({ ...p, credits: parseInt(e.target.value, 10) || 1 }))}
                  required
                  error={fieldError('c-credits')}
                />
                <Select id="c-department" label={editingCourse ? '학과' : '학과 *'} required={!editingCourse} disabled={departmentsError || isSaving}
                  value={formData.department}
                  onChange={(e) => editForm((p) => ({ ...p, department: e.target.value }))}
                  error={fieldError('c-department')}
                >
                  <option value="">학과 선택</option>
                  {departments.map((dept) => (
                    <option key={dept._id} value={dept._id}>
                      {dept.name}
                    </option>
                  ))}
                </Select>
                <Select id="c-category" disabled={isSaving} label={editingCourse ? '카테고리' : '카테고리 *'} required={!editingCourse}
                  value={formData.category}
                  onChange={(e) => editForm((p) => ({ ...p, category: e.target.value as RequirementCategory | '' }))}
                  error={fieldError('c-category')}
                >
                  <option value="">카테고리 없음</option>
                  {ALL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </Select>
                <Select id="c-year" disabled={isSaving} label={editingCourse ? '권장 학년' : '권장 학년 *'} required={!editingCourse}
                  value={formData.recommendedYear}
                  onChange={(e) => editForm((p) => ({ ...p, recommendedYear: e.target.value }))}
                  error={fieldError('c-year')}
                >
                  <option value="">선택 안 함</option>
                  <option value="1">1학년</option>
                  <option value="2">2학년</option>
                  <option value="3">3학년</option>
                  <option value="4">4학년</option>
                </Select>
                {!editingCourse && (
                  <>
                    <Input id="c-curriculum" readOnly={isSaving} label="교육과정 연도 *" type="number" inputMode="numeric" required min={2020} max={2100}
                      value={formData.curriculumYear}
                      onChange={(e) => editForm((p) => ({ ...p, curriculumYear: Number(e.target.value) }))}
                      error={fieldError('c-curriculum')}
                    />
                    <Select id="c-semester" disabled={isSaving} label="권장 학기" value={formData.recommendedSemester}
                      onChange={(e) => editForm((p) => ({ ...p, recommendedSemester: e.target.value as 'spring' | 'fall' }))}
                    >
                      <option value="spring">1학기</option>
                      <option value="fall">2학기</option>
                    </Select>
                  </>
                )}
              </div>

              <fieldset id="c-semesters" aria-describedby={fieldError('c-semesters') ? 'c-semesters-desc' : undefined} className="m-0 min-w-0 border-0 p-0">
                <legend className={cn(FIELD_LABEL, 'p-0')}>개설 학기 *</legend>
                <div className="flex flex-wrap gap-2">
                  {ALL_SEMESTERS.map((sem) => (
                    <FilterChip key={sem} disabled={isSaving} active={formData.semesters.includes(sem)} onClick={() => toggleSemester(sem)}>
                      {SEMESTER_LABELS[sem]}
                    </FilterChip>
                  ))}
                </div>
                {fieldError('c-semesters') && (
                  <p id="c-semesters-desc" className={fieldHelperClass(true)}>
                    {fieldError('c-semesters')}
                  </p>
                )}
              </fieldset>

              <Textarea id="c-description" readOnly={isSaving} label="설명"
                value={formData.description}
                onChange={(e) => editForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="과목에 대한 설명을 입력하세요"
                rows={3}
              />
            </>
          )}
        </AdminDialog>
      )}
      {deleting && (
        <AdminConfirmDialog
          isPending={formSession.isPending}
          title="과목 삭제"
          description={<>‘{deleting.name}’ 과목을 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.</>}
          onClose={() => setDeleting(null)}
          onConfirm={() => { if (!isDeleting) deleteCourse(deleting.id); }}
          pending={isDeleting}
          pendingLabel="삭제 중..."
          fallbackFocus={() => rowFallbacks('delete', courseIds, deleting.id)}
        />
      )}
    </div>
  );
}

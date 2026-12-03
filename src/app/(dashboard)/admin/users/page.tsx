'use client';

import { useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAdminMutation, useAdminFormSession } from '../_components/useAdminMutation';
import { AdminPagination } from '../_components/AdminPagination';
import type { Pagination } from '@/types/admin';
import { invalidateAdminData } from '../_components/adminCache';
import { useAuth } from '@/hooks/useAuth';
import { useToastStore } from '@/stores/toastStore';
import { Avatar, Badge, Button, CategoryCode, Select, StatusChip } from '@/components/ui';
import {
  ADMIN_FILTER,
  ADMIN_FILTER_WIDE,
  ADMIN_ICON_BUTTON,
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
  AdminSearch,
  AdminToolbar,
  AdminUpdating,
  ADMIN_CACHED_NOTE,
  adminTarget,
  rowFallbacks,
  useAdminList,
  useAdminRetry,
} from '../_components/AdminParts';
import { AdminConfirmDialog } from '../_components/AdminDialog';
import { ChevronDown, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DepartmentItem {
  _id: string;
  code: string;
  name: string;
}

interface UserItem {
  _id: string;
  name: string;
  email: string;
  department?: { _id: string; code: string; name: string };
  enrollmentYear?: number;
  studentId?: string;
  role: 'student' | 'admin';
  provider: 'credentials' | 'google';
  lastLoginAt?: string;
  createdAt: string;
}

interface PlanCourse {
  course: {
    _id: string;
    code: string;
    name: string;
    credits: number;
    category?: string;
  };
  status: 'planned' | 'enrolled' | 'completed' | 'failed';
  grade?: string;
  category?: string;
}

interface PlanSemester {
  year: number;
  term: 'spring' | 'fall';
  courses: PlanCourse[];
}

interface UserPlan {
  _id: string;
  name?: string;
  semesters: PlanSemester[];
  createdAt: string;
  updatedAt: string;
}

export default function AdminUsersPage() {
  const router = useRouter();
  const { isAdmin, isLoading: authLoading } = useAuth();
  const addToast = useToastStore((s) => s.addToast);
  const queryClient = useQueryClient();
  const formSession = useAdminFormSession();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [sortOption, setSortOption] = useState('recent');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  // 확인 대화상자 대상: 열 때의 이름을 함께 둔다(늦게 온 검색 결과로 목록이 바뀌어도 이름이 그대로 남게)
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);
  const departmentFilterRef = useRef<HTMLSelectElement>(null);
  const [roleConfirmUser, setRoleConfirmUser] = useState<UserItem | null>(null);
  const [roleError, setRoleError] = useState<string | null>(null);

  const buildQueryString = () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (roleFilter) params.set('role', roleFilter);
    if (departmentFilter) params.set('department', departmentFilter);
    if (sortOption) params.set('sort', sortOption);
    params.set('page', String(page));
    params.set('limit', '50');
    return params.toString();
  };

  // 필터 · 쪽을 바꾸는 동안 앞 목록을 그대로 보여 준다(목록과 쪽 넘김 버튼이 사라졌다 생기지 않아 포커스가 남는다)
  const usersKey = ['admin-users', search, roleFilter, departmentFilter, sortOption, page] as const;
  const usersQuery = useQuery<{ success: boolean; data: UserItem[]; pagination: Pagination }>({
    queryKey: usersKey,
    queryFn: async () => {
      const qs = buildQueryString();
      const res = await fetch(`/api/admin/users${qs ? `?${qs}` : ''}`);
      if (!res.ok) throw new Error('사용자 목록을 불러오는데 실패했습니다.');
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

  // 사용자 계획표 조회 (확장 시 lazy-load)
  const planKey = ['admin-user-plan', expandedUserId] as const;
  const planQuery = useQuery<{ success: boolean; data: UserPlan | null }>({
    queryKey: planKey,
    queryFn: async () => {
      const res = await fetch(`/api/admin/users/${expandedUserId}/plan`);
      if (!res.ok) throw new Error('수강계획을 불러오는데 실패했습니다.');
      return res.json();
    },
    enabled: !!expandedUserId,
  });

  const data = usersQuery.data;
  // 다시 시도 중 상태는 그 검색 · 필터 · 쪽에만 붙는다(대상을 바꾸면 앞 대상의 오류 · 대기 상태는 바로 빠진다)
  const list = useAdminList(usersQuery, 'users-title', usersKey);
  // 학과 다시 시도: 성공하면 채워진 학과 필터로 포커스
  const departmentsRetry = useAdminRetry(retryDepartments, () => departmentFilterRef.current);
  // 계획표: 목록과 같은 상태 규칙. 다시 시도 중 상태는 그 사용자에게만 붙고, 성공하면 '수강 계획표' 제목으로 포커스
  const planData = planQuery.data;
  const planState = useAdminList(planQuery, `user-plan-${expandedUserId}`, planKey);

  const { mutate: updateRole, isPending: isUpdatingRole } = useAdminMutation({
    mutationFn: async ({ id, role }: { id: string; role: 'student' | 'admin' }) => {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '역할 변경에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'users');
      addToast({ type: 'success', message: '사용자 역할이 변경되었습니다.' });
      if (formSession.isCurrent(sessionId)) setRoleConfirmUser(null);
    },
    onError: (err: Error, _variables, sessionId) => {
      // 확인 대화상자를 열어 둔 채 그 안에 알린다(트랜잭션 미지원 503 문구 포함 — 토스트는 가림막 뒤에 가린다)
      if (formSession.isCurrent(sessionId)) setRoleError(err.message);
      else addToast({ type: 'warning', message: err.message });
    },
  }, formSession);

  const { mutate: deleteUser, isPending: isDeleting } = useAdminMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '사용자 삭제에 실패했습니다.');
      }
      return res.json();
    },
    onSuccess: (_result, _variables, sessionId) => {
      void invalidateAdminData(queryClient, 'users');
      if (formSession.isCurrent(sessionId)) setDeleting(null);
      if (formSession.isCurrent(sessionId)) setExpandedUserId(null);
      addToast({ type: 'success', message: '사용자가 삭제되었습니다.' });
    },
    onError: (err: Error, _variables, sessionId) => {
      // 실패하면 확인 대화상자를 닫고 토스트로 알린다(닫혀 있으니 가리지 않는다)
      if (formSession.isCurrent(sessionId)) setDeleting(null);
      addToast({ type: 'warning', message: err.message });
    },
  }, formSession);

  if (authLoading) {
    return <AdminLoading />;
  }

  if (!isAdmin) {
    router.push('/planner');
    return null;
  }

  const users = data?.data ?? [];
  const userIds = users.map((user) => user._id);

  const handleRoleChange = (user: UserItem) => { formSession.begin(); setRoleError(null); setRoleConfirmUser(user); };

  const handleDeleteClick = (user: UserItem) => {
    formSession.begin();
    setDeleting({ id: user._id, name: user.name });
  };

  const handleDeleteConfirm = (userId: string) => {
    deleteUser(userId);
  };

  const toggleExpand = (userId: string) => {
    setExpandedUserId((prev) => (prev === userId ? null : userId));
    setDeleting(null);
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('ko-KR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return '기록 없음';
    const date = new Date(dateStr);
    return date.toLocaleDateString('ko-KR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'completed': return '이수';
      case 'enrolled': return '수강중';
      case 'failed': return '미이수';
      default: return '계획';
    }
  };

  const getCategoryLabel = (category?: string) => {
    switch (category) {
      case 'major_required': return '전공핵심';
      case 'major_compulsory': return '전공필수';
      case 'major_elective': return '전공선택';
      case 'general_required': return '교양필수';
      case 'general_elective': return '교양선택';
      case 'free_elective': return '자유선택';
      case 'teaching': return '교직';
      default: return '';
    }
  };

  /** 펼친 사용자의 수강 계획표 */
  const renderPlan = (user: UserItem) => {
    const plan = expandedUserId === user._id ? planData?.data : null;
    const totalCredits = plan?.semesters.reduce(
      (sum, sem) => sum + sem.courses.reduce((s, c) => s + (c.course?.credits ?? 0), 0),
      0
    ) ?? 0;
    const totalCourses = plan?.semesters.reduce((sum, sem) => sum + sem.courses.length, 0) ?? 0;

    // 오류는 늘 같은 자리 — 다시 시도하는 동안에도 버튼이 남고, 앞서 불러온 계획이 있으면 그대로 아래에 둔다.
    // 오류 · 대기 상태는 지금 펼친 사용자의 것만 보인다(다른 사용자를 펼치면 앞 사용자의 오류는 바로 빠진다)
    const planAlert = planState.failed ? (
      <AdminListError
        className="mx-0 border-t-0 py-0 md:mx-0"
        message="수강계획을 불러오는데 실패했습니다."
        detail={planState.cached ? ADMIN_CACHED_NOTE : undefined}
        onRetry={() => void planState.retry()}
        retrying={planState.retrying}
        retryRef={planState.retryRef}
        retryLabel="계획 다시 시도"
      />
    ) : null;

    let content: ReactNode = null;
    if (planState.loading) {
      content = (
        <div role="status" aria-live="polite" className="relative flex flex-col gap-2">
          <span className="sr-only">수강계획을 불러오는 중</span>
          {[0, 1].map((i) => <div key={i} aria-hidden="true" className="h-10 animate-pulse rounded-[8px] bg-surface" />)}
        </div>
      );
    } else if (planState.showData && !plan) {
      content = <p className="m-0 text-[14px] leading-5 text-ink-2">계획표를 생성하지 않았습니다.</p>;
    } else if (planState.showData && plan && plan.semesters.length === 0) {
      content = <p className="m-0 text-[14px] leading-5 text-ink-2">계획표에 등록된 학기가 없습니다.</p>;
    } else if (planState.showData && plan) {
      content = renderPlanSemesters(plan, totalCourses, totalCredits);
    }
    // 결과 영역(늘 그려 둔다 — 비었으면 숨김): 앞 계획을 둔 채 다시 불러오는 동안 aria-busy
    return (
      <>
        {planAlert}
        <AdminResults busy={planState.updating} className="gap-2 empty:hidden">{content}</AdminResults>
      </>
    );
  };

  /** 계획표 학기 목록(요약 줄 + 학기별 상자) */
  const renderPlanSemesters = (plan: UserPlan, totalCourses: number, totalCredits: number) => {
    return (
      <>
        <p className="m-0 text-[12px] leading-4 text-ink-2 tabular-nums">
          {plan.semesters.length}개 학기 · {totalCourses}개 과목 · {totalCredits}학점
        </p>
        {/* 학기가 많으면 이 상자 안에서만 스크롤한다 */}
        <div className="relative max-h-96 overflow-y-auto rounded-[12px] border border-line bg-surface">
          {plan.semesters.map((semester, semesterIndex) => {
            const semCredits = semester.courses.reduce((sum, c) => sum + (c.course?.credits ?? 0), 0);
            return (
              <section
                key={`${semester.year}-${semester.term}`}
                aria-label={`${semester.year}년 ${semester.term === 'spring' ? '1' : '2'}학기`}
                className={cn('px-3 md:px-4', semesterIndex > 0 && 'border-t border-line')}
              >
                <div className="flex items-center justify-between gap-3 pt-3 pb-1.5">
                  <span className="text-[13px] leading-[18px] font-bold text-ink">
                    {semester.year}년 {semester.term === 'spring' ? '1' : '2'}학기
                  </span>
                  <span className="text-[12px] leading-4 text-ink-2 tabular-nums">
                    {semester.courses.length}과목 · {semCredits}학점
                  </span>
                </div>
                {semester.courses.length === 0 ? (
                  <p className="m-0 pb-3 text-[13px] leading-[18px] text-ink-2">등록된 과목 없음</p>
                ) : (
                  <ul className="m-0 list-none p-0 pb-1">
                    {semester.courses.map((c, courseIndex) => {
                      const category = c.category || c.course?.category;
                      const categoryName = getCategoryLabel(category);
                      return (
                        <li key={c.course?._id ?? courseIndex} className="flex min-h-[52px] items-center gap-2.5 border-t border-line py-2">
                          {categoryName ? (
                            <CategoryCode category={category} size="sm" decorative />
                          ) : (
                            <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-[8px] bg-fill" />
                          )}
                          {/* 좁으면(320 · 360) 상태 칩이 글 아래 줄로 내려가고, 과목명 · 코드 · 학점은 자르지 않고 줄바꿈한다 */}
                          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-2.5 gap-y-1">
                            <div className="min-w-0 flex-[1_1_9rem]">
                              <p className="m-0 text-[14px] leading-5 font-semibold text-ink [overflow-wrap:anywhere]">{c.course?.name}</p>
                              <p className="m-0 text-[12px] leading-4 text-ink-2 [overflow-wrap:anywhere]">
                                {[categoryName, c.course?.code, c.course ? `${c.course.credits}학점` : null].filter(Boolean).join(' · ')}
                              </p>
                            </div>
                            <StatusChip status={c.status} label={getStatusLabel(c.status)} size="sm" />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </>
    );
  };

  return (
    <div className={ADMIN_PAGE}>
      <AdminHeader
        title="사용자 관리"
        description="사용자 목록과 권한을 관리합니다."
      />

      <AdminPanel
        titleId="users-title"
        title="사용자 목록"
        meta={data ? `총 ${data.pagination.total.toLocaleString()}명` : undefined}
        busy={list.updating}
      >
        <AdminToolbar label="사용자 필터">
          <AdminSearch
            label="이름 또는 이메일 검색"
            placeholder="이름 또는 이메일 검색"
            value={search}
            onChange={(value) => { setPage(1); setSearch(value); }}
          />
          <Select aria-label="역할" fieldSize="sm" wrapperClassName={ADMIN_FILTER}
            value={roleFilter}
            onChange={(e) => { setPage(1); setRoleFilter(e.target.value); }}
          >
            <option value="">전체 역할</option>
            <option value="student">학생</option>
            <option value="admin">관리자</option>
          </Select>
          <Select ref={departmentFilterRef} aria-label="학과" fieldSize="sm" wrapperClassName={ADMIN_FILTER_WIDE}
            value={departmentFilter}
            onChange={(e) => { setPage(1); setDepartmentFilter(e.target.value); }}
          >
            <option value="">전체 학과</option>
            {(departmentsData?.data ?? []).map((dept) => (
              <option key={dept._id} value={dept._id}>
                {dept.name}
              </option>
            ))}
          </Select>
          <Select aria-label="정렬" fieldSize="sm" wrapperClassName={ADMIN_FILTER}
            value={sortOption}
            onChange={(e) => { setPage(1); setSortOption(e.target.value); }}
          >
            <option value="recent">최근 가입순</option>
            <option value="lastLogin">최근 접속순</option>
            <option value="name">이름순</option>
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
        <AdminPagination pagination={data?.pagination} pending={usersQuery.isLoading || usersQuery.isPlaceholderData} onPage={setPage} />

        {/* 오류는 늘 같은 자리 — 다시 시도하는 동안에도 버튼이 남고, 앞서 불러온 목록이 있으면 그대로 아래에 둔다 */}
        {list.failed && (
          <AdminListError
            message="사용자 목록을 불러오는데 실패했습니다."
            detail={list.cached ? ADMIN_CACHED_NOTE : undefined}
            onRetry={() => void list.retry()}
            retrying={list.retrying}
            retryRef={list.retryRef}
          />
        )}

        {/* 결과 영역(늘 그려 둔다) — 앞 결과가 행이든 빈 문구든 다시 불러오는 동안 aria-busy */}
        <AdminResults busy={list.updating}>
        {list.loading && <AdminListLoading label="사용자 목록을 불러오는 중" />}

        {list.showData && users.length === 0 && (
          <AdminListEmpty>{search || roleFilter || departmentFilter ? '조건에 맞는 사용자가 없습니다.' : '사용자가 없습니다.'}</AdminListEmpty>
        )}

        {list.showData && users.length > 0 && (
          <AdminList aria-labelledby="users-title">
            {users.map((user) => {
              const isExpanded = expandedUserId === user._id;
              const nameId = `user-name-${user._id}`;
              const detailsId = `user-details-${user._id}`;
              const meta = [
                user.email,
                user.department?.name,
                user.enrollmentYear ? `${user.enrollmentYear}학번` : null,
                formatDate(user.createdAt),
              ].filter(Boolean);

              return (
                <AdminRow key={user._id}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {/* 이름 쪽을 눌러도 펼친다(마우스 편의). 키보드는 오른쪽 '상세 정보' 버튼 */}
                    <div className="flex min-w-0 flex-[1_1_260px] cursor-pointer items-center gap-3" onClick={() => toggleExpand(user._id)}>
                      <Avatar name={user.name} />
                      <div className="min-w-0 flex-1">
                        <p className="m-0 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          <span id={nameId} className="min-w-0 text-[15px] leading-[22px] font-semibold text-ink [overflow-wrap:anywhere]">
                            {user.name}
                          </span>
                          {user.studentId && (
                            <span className="text-[13px] leading-[18px] text-ink-2 tabular-nums">{user.studentId}</span>
                          )}
                          <Badge variant="outline" tone={user.role === 'admin' ? 'navy' : 'muted'} className="shrink-0">
                            {user.role === 'admin' ? '관리자' : '학생'}
                          </Badge>
                          <Badge variant="tint" tone="muted" className="shrink-0">
                            {user.provider === 'google' ? 'Google' : '이메일'}
                          </Badge>
                        </p>
                        <p className="m-0 mt-0.5 text-[12px] leading-4 text-ink-2 [overflow-wrap:anywhere]">{meta.join(' · ')}</p>
                      </div>
                    </div>

                    <div className="ml-auto flex shrink-0 items-center gap-0.5">
                      <Button variant="text" size="sm" type="button"
                        className={ADMIN_TEXT_BUTTON}
                        aria-describedby={nameId}
                        {...adminTarget('role', user._id)}
                        onClick={() => handleRoleChange(user)}
                      >
                        {user.role === 'admin' ? '학생으로 변경' : '관리자로 변경'}
                      </Button>
                      <Button aria-label="상세 정보" aria-describedby={nameId} title="상세 정보" variant="text" size="icon"
                        type="button" className={ADMIN_ICON_BUTTON} {...adminTarget('expand', user._id)}
                        onClick={() => toggleExpand(user._id)}
                        aria-expanded={isExpanded}
                        aria-controls={detailsId}
                      >
                        <ChevronDown aria-hidden="true" className={cn('h-[18px] w-[18px] transition-transform', isExpanded && 'rotate-180')} strokeWidth={2} />
                      </Button>
                    </div>
                  </div>

                  {/* Expanded detail panel */}
                  {isExpanded && (
                    <div id={detailsId} className="mt-1 flex min-w-0 flex-col gap-3 rounded-[12px] bg-fill p-3 md:p-4">
                      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3 md:grid-cols-4">
                        {[
                          { label: '학번', value: user.studentId || (user.enrollmentYear ? `${user.enrollmentYear}학번` : '미입력') },
                          { label: '학과', value: user.department?.name || '미설정' },
                          { label: '마지막 접속', value: formatDateTime(user.lastLoginAt) },
                          { label: '가입일', value: formatDate(user.createdAt) },
                        ].map(({ label, value }) => (
                          <div key={label} className="min-w-0">
                            <dt className="text-[12px] leading-4 text-ink-2">{label}</dt>
                            <dd className="m-0 mt-0.5 text-[14px] leading-5 font-semibold text-ink [overflow-wrap:anywhere]">{value}</dd>
                          </div>
                        ))}
                      </dl>

                      <section aria-labelledby={`user-plan-${user._id}`} className="flex min-w-0 flex-col gap-2">
                        {/* 제목 줄 오른쪽: 앞 계획을 둔 채 다시 불러오는 동안 '갱신 중'(보조기술도 읽는다) */}
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <h3 id={`user-plan-${user._id}`} tabIndex={-1} className="m-0 text-[14px] leading-5 font-bold text-ink outline-none">수강 계획표</h3>
                          <AdminUpdating busy={planState.updating} />
                        </div>
                        {renderPlan(user)}
                      </section>

                      <div className="flex justify-end">
                        <Button variant="outlineDanger" type="button" className="max-md:h-11"
                          aria-describedby={nameId}
                          {...adminTarget('delete', user._id)}
                          onClick={() => handleDeleteClick(user)}
                        >
                          <Trash2 aria-hidden="true" className="h-4 w-4" strokeWidth={2} />
                          사용자 삭제
                        </Button>
                      </div>
                    </div>
                  )}
                </AdminRow>
              );
            })}
          </AdminList>
        )}
        </AdminResults>
      </AdminPanel>

      {deleting && (
        <AdminConfirmDialog
          isPending={formSession.isPending}
          title="사용자 삭제"
          description={<>{deleting.name}님의 모든 데이터가 삭제됩니다. 정말 삭제하시겠습니까?</>}
          onClose={() => setDeleting(null)}
          onConfirm={() => handleDeleteConfirm(deleting.id)}
          pending={isDeleting}
          pendingLabel="삭제 중..."
          confirmLabel="삭제 확인"
          fallbackFocus={() => rowFallbacks(['delete', 'expand'], userIds, deleting.id)}
        />
      )}
      {roleConfirmUser && (
        <AdminConfirmDialog
          isPending={formSession.isPending}
          title="사용자 역할 변경"
          description={<>{roleConfirmUser.name}님의 역할을 {roleConfirmUser.role === 'admin' ? '학생으로' : '관리자로'} 변경하시겠습니까?</>}
          onClose={() => { setRoleConfirmUser(null); setRoleError(null); }}
          onConfirm={() => { setRoleError(null); updateRole({ id: roleConfirmUser._id, role: roleConfirmUser.role === 'admin' ? 'student' : 'admin' }); }}
          pending={isUpdatingRole}
          pendingLabel="변경 중..."
          error={roleError}
          confirmLabel="변경"
          danger={false}
          fallbackFocus={() => rowFallbacks(['role', 'expand'], userIds, roleConfirmUser._id)}
        />
      )}
    </div>
  );
}

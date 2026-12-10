'use client';

import { useEffect, useRef, useState } from 'react';
import { useSession } from 'next-auth/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert } from 'lucide-react';
import { Button, Notice } from '@/components/ui';
import {
  PlannerDialog,
  PlannerDialogBody,
  PlannerDialogFooter,
  PlannerDialogHeader,
} from '@/components/features/PlannerDialog';
import { useGuestPlanStore, type GuestPlan } from '@/stores/guestPlanStore';
import { useGuestCourseStore, type GuestCustomCourse } from '@/stores/guestCourseStore';
import { useGuestStore } from '@/stores/guestStore';
import { useToastStore } from '@/stores/toastStore';
import { planKeys } from '@/hooks/usePlans';
import { hasNoCreditMark, parseCurrentSemester, semesterPosition } from '@/lib/currentSemester';
import { effectiveGrade, statusForGrade } from '@/lib/grades';
import type { IPlan } from '@/types';

async function request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(url, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const result = await res.json();
  if (!res.ok || !result.success) throw new Error(result.error || '가져오기에 실패했어요.');
  return result.data;
}

// 닫힌 뒤 포커스를 줄 곳: 수강 계획 화면이면 학기 영역 · 본문, 다른 화면이면 셸 본문(<main>)의 첫 조작 요소
const CONTROL = ':is(a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]))';
const IMPORT_FOCUS_FALLBACKS = [`[data-focus-start] ${CONTROL}`, `[data-planner-root] ${CONTROL}`, `main ${CONTROL}`];

/** 이어서 가져오기 기록 (sessionStorage): 가져올 회원 계획 ID 와 이미 만든 직접 만든 과목의 ID */
export interface GuestImportProgress {
  planId: string;
  customIds: Record<string, string>;
}

export interface GuestPlanImportInput {
  guestPlan: GuestPlan;
  /** 이어서 가져오기 기록 — 직접 만든 과목을 만들 때마다 채우고 saveProgress 로 남긴다 */
  progress: GuestImportProgress;
  saveProgress: () => void;
  findCustomCourse: (id: string) => GuestCustomCourse | undefined;
  /**
   * 가져온(이미 있던 과목 포함) · 건너뛴 과목 수 — 중간에 멈춰도 그때까지의 수가 남는다.
   * gradesLeft: 옮기지 못한 성적 수(회원 계획에서 수강 중인 학기 뒤에 놓여 보내지 않은 성적) — 하나라도 있을 때만 생긴다
   */
  counts: { imported: number; skipped: number; gradesLeft?: number };
  /** 서버 요청 (테스트에서 대역으로 바꾼다) */
  request?: <T>(url: string, method?: string, body?: unknown) => Promise<T>;
}

const courseIdOf = (entry: IPlan['semesters'][number]['courses'][number]) =>
  String(typeof entry.course === 'object' && entry.course ? entry.course._id : entry.course);

/**
 * 비회원 계획을 회원 계획으로 가져온다. 돌려주는 값 = 마지막으로 받은 회원 계획.
 * 학기 만들기 · 직접 만든 과목 만들기 · 과목 넣기가 실패하면 그 오류로 멈춘다(진행 기록으로 이어 간다).
 * 상태 저장(PATCH .../courses/status)의 실패는 그 과목의 상태만 빠지고 다음 과목으로 간다. 다만 성적을 실은 상태 저장이
 * 실패하면 그 오류로 멈춘다(비회원 원본과 진행 기록이 남아 다시 가져올 때 성적을 다시 보낸다).
 * 상태는 이번 실행에서 넣었거나 원래 학기에 그대로 있는 과목에만 보낸다 — 그 사이 다른 학기로 옮겨진 과목은 가져온 것으로만 센다.
 * 회원 계획에서 수강 중인 학기 뒤에 놓인 과목은 예정이라 성적을 보낼 수 없다 — 멈추지 않고 counts.gradesLeft 로 센다
 * (호출처는 이때 비회원 원본을 지우지 않는다).
 */
export async function runGuestPlanImport({
  guestPlan, progress, saveProgress, findCustomCourse, counts, request: send = request,
}: GuestPlanImportInput): Promise<IPlan> {
  let current = await send<IPlan>('/api/plans');
  if (String(current._id) !== progress.planId) throw new Error('계획이 변경됐어요. 페이지를 새로고침해주세요.');
  // 수강 중인 학기: 회원 계획에 아직 없으면 과목을 넣기 전에 비회원 값을 먼저 저장한다 — 넣는 과목의 상태는 서버가 정한다
  const guestCurrent = parseCurrentSemester(guestPlan.currentSemester);
  if (guestCurrent && !parseCurrentSemester(current.currentSemester)) {
    current = await send<IPlan>(`/api/plans/${current._id}/current-semester`, 'PATCH', guestCurrent);
  }
  const memberCurrent = parseCurrentSemester(current.currentSemester);
  for (const semester of guestPlan.semesters) {
    if (!current.semesters.some(s => s.year === semester.year && s.term === semester.term)) {
      current = await send<IPlan>(`/api/plans/${current._id}/semesters`, 'POST', { year: semester.year, term: semester.term });
    }
    for (const course of semester.courses) {
      let courseId = course.id;
      if (courseId.startsWith('guest-course-')) {
        const custom = findCustomCourse(course.id);
        if (!custom) { counts.skipped++; continue; }
        if (!progress.customIds[course.id]) {
          const created = await send<{ _id: string }>('/api/courses', 'POST', {
            code: custom.code, name: custom.name, credits: custom.credits,
            department: custom.department || undefined, semesters: custom.semesters,
            description: custom.description, category: custom.category,
            recommendedYear: custom.recommendedYear, recommendedSemester: custom.recommendedSemester,
          });
          progress.customIds[course.id] = created._id;
          saveProgress();
        }
        courseId = progress.customIds[course.id];
      }
      const holder = current.semesters.find(s => s.courses.some(c => courseIdOf(c) === courseId));
      if (!holder) current = await send<IPlan>(`/api/plans/${current._id}/courses`, 'POST', {
        year: semester.year, term: semester.term, courseId, departmentId: course.departmentId,
      });
      counts.imported++;
      // 이어서 가져올 때 그 사이 다른 학기로 옮겨진 과목: 상태를 보내지 않는다(원래 학기로 보내면 서버가 거절한다)
      if (holder && (holder.year !== semester.year || holder.term !== semester.term)) continue;
      // 성적은 비회원 화면에 보이는 성적(effectiveGrade — 상태와 맞는 성적, 수강중이면 넣은 성적)만 옮긴다.
      // 정해진 계획: 지난 학기 과목에 성적이 있으면 성적이 뜻하는 상태와 함께 보낸다. 없으면 서버가 학기 위치로 정한 상태에
      // 지난 학기 미이수 표시만 더한다(비회원 계획이 고르지 않은 계획이면 status 만 본다).
      // 수강 중인 학기 과목에 성적이 있으면 수강중('enrolled') 그대로 성적만 보낸다(미이수 표시는 서버가 성적에 맞춘다).
      // 고르지 않은 계획: 지금처럼 비회원 상태를 그대로 보내고, 성적이 있으면 덧붙인다(서버의 성적 규칙이 이 상태로 받는다).
      const grade = effectiveGrade(course);
      const position = memberCurrent && semesterPosition(semester, memberCurrent);
      const past = position === 'past';
      if (position === 'future' && grade) counts.gradesLeft = (counts.gradesLeft ?? 0) + 1;
      const status = memberCurrent
        ? past && grade
          ? statusForGrade(grade)
          : position === 'now' && grade
            ? 'enrolled'
            : hasNoCreditMark(course, guestCurrent !== null) && past ? 'failed' : null
        : course.status !== 'planned' ? course.status : null;
      if (!status) continue;
      try {
        current = await send<IPlan>(`/api/plans/${current._id}/courses/status`, 'PATCH', {
          year: semester.year, term: semester.term, courseId, status, ...(grade ? { grade } : {}),
        });
      } catch (cause) {
        // 성적을 실은 요청의 실패는 그 오류로 멈춘다 — 이어 가면 완료 처리가 성적의 유일한 사본인 비회원 원본을 지운다.
        // 다시 가져오면 과목은 이미 이 학기에 있어 넣지 않고 성적을 다시 보낸다.
        if (grade) throw cause;
        // 성적이 없는 상태 요청: 이 과목의 상태만 빠진다 — 과목은 이미 들어갔고 가져오기는 이어 간다
      }
    }
  }
  return current;
}

export function GuestPlanImportPrompt() {
  const { data: session, status } = useSession();
  const guestPlan = useGuestPlanStore(s => s.plan);
  const hydrated = useGuestPlanStore(s => s._hasHydrated);
  const queryClient = useQueryClient();
  const [dismissed, setDismissed] = useState(true);
  const [pending, setPending] = useState(false);
  // 창 안 안내: 실패(negative) 또는 옮기지 못한 성적이 있어 원본을 남긴 완료(neutral)
  const [notice, setNotice] = useState<{ tone: 'negative' | 'neutral'; message: string } | null>(null);
  const [canResume, setCanResume] = useState(false);
  const busy = useRef(false);
  const userId = session?.user?.id;
  const dismissKey = `guest-import-later:${userId}`;
  const progressKey = `guest-import-progress:${userId}:${guestPlan?.id}`;
  const hasCourses = !!guestPlan?.semesters.some(s => s.courses.length > 0);
  const eligible = status === 'authenticated' && session?.user?.onboardingCompleted === true && hydrated && hasCourses;
  useEffect(() => {
    setDismissed(sessionStorage.getItem(dismissKey) === 'true');
    setCanResume(!!sessionStorage.getItem(progressKey));
  }, [dismissKey, progressKey]);
  const { data: memberPlan } = useQuery({
    queryKey: planKeys.detail('my'),
    queryFn: () => request<IPlan>('/api/plans'),
    enabled: eligible && !dismissed,
  });
  const emptyPlan = memberPlan && !memberPlan.semesters.some(s => s.courses.length > 0);
  const open = eligible && !dismissed && !!memberPlan && (!!emptyPlan || canResume);
  const later = () => {
    if (busy.current) return;
    sessionStorage.setItem(dismissKey, 'true');
    setDismissed(true);
  };

  const clearGuest = () => {
    useGuestStore.getState().clearAllGuestData();
    sessionStorage.removeItem(progressKey);
    setDismissed(true);
  };
  const importPlan = async () => {
    if (busy.current || !guestPlan || !memberPlan) return;
    busy.current = true;
    setPending(true);
    setNotice(null);
    const counts: GuestPlanImportInput['counts'] = { imported: 0, skipped: 0 };
    try {
      // Persist custom IDs before adding them, so retries reuse the same owned course.
      const progress: GuestImportProgress = JSON.parse(sessionStorage.getItem(progressKey) || 'null') || { planId: String(memberPlan._id), customIds: {} };
      const saveProgress = () => sessionStorage.setItem(progressKey, JSON.stringify(progress));
      saveProgress();
      setCanResume(true);
      const current = await runGuestPlanImport({
        guestPlan,
        progress,
        saveProgress,
        findCustomCourse: id => useGuestCourseStore.getState().customCourses.find(c => c._id === id),
        counts,
      });
      const { imported, skipped, gradesLeft = 0 } = counts;
      queryClient.setQueryData(planKeys.detail('my'), current);
      await queryClient.invalidateQueries({ queryKey: ['graduation-requirement'] });
      const skippedText = skipped ? ` 원본 정보가 없는 직접 만든 과목 ${skipped}개는 건너뛰었어요.` : '';
      if (gradesLeft) {
        // 옮기지 못한 성적이 있으면 비회원 원본과 진행 기록을 남기고 창을 열어 둔다 — 나중에(보관) · 삭제는 사용자가 고른다.
        // 다시 가져오기를 누르면 과목은 이미 있어 넣지 않고 같은 안내가 나온다
        const message = `${imported}개 과목을 가져왔어요. 수강 중인 학기 뒤에 있는 과목의 성적 ${gradesLeft}개는 옮기지 못해 비회원 원본을 남겨 뒀어요.${skippedText}`;
        setNotice({ tone: 'neutral', message });
        useToastStore.getState().addToast({ type: 'warning', message, duration: 10000 });
        return;
      }
      clearGuest();
      useToastStore.getState().addToast({ type: skipped ? 'warning' : 'success', message: `${imported}개 과목을 가져왔어요.${skippedText}`, duration: 10000 });
    } catch (cause) {
      const message = `${counts.imported}개 과목 처리 후 중단됐어요. ${cause instanceof Error ? cause.message : '다시 시도해주세요.'} 비회원 원본은 보관되며 다시 가져올 수 있어요.`;
      setNotice({ tone: 'negative', message });
      useToastStore.getState().addToast({ type: 'warning', message, duration: 10000 });
      await queryClient.invalidateQueries({ queryKey: planKeys.all });
    } finally {
      busy.current = false;
      setPending(false);
    }
  };
  if (!open) return null;
  // 계획을 연 버튼 없이 저절로 뜨는 안내라, 닫힌 뒤 포커스는 연 순간의 요소(있으면) → 지금 화면 본문의 첫 조작 요소로 간다.
  // PlannerDialog 틀: body 포털(가림막이 셸 사이드바 · 상단바 · 하단 탭까지 덮음) · 포커스 가두기 · Escape = 나중에.
  return (
    <PlannerDialog
      onClose={later}
      labelledBy="guest-import-title"
      describedBy="guest-import-description"
      fallbackFocus={IMPORT_FOCUS_FALLBACKS}
    >
      <PlannerDialogHeader
        id="guest-import-title"
        title="비회원으로 만든 계획을 가져올까요?"
        description="이 브라우저에 저장한 학기와 과목을 회원 계획으로 가져와요. 직접 만든 과목도 함께 가져오며, 원본 정보가 없는 과목은 건너뛴 개수를 알려드려요."
        descriptionId="guest-import-description"
      />
      {notice && (
        <PlannerDialogBody className="flex-none pb-0">
          <Notice id="guest-import-notice" role="alert" tone={notice.tone} icon={<CircleAlert className="h-4 w-4" strokeWidth={2} />}>
            {notice.message}
          </Notice>
        </PlannerDialogBody>
      )}
      <PlannerDialogFooter className="pt-5">
        <Button variant="text" size="lg" disabled={pending} onClick={later}>나중에</Button>
        <Button variant="outlineDanger" size="lg" disabled={pending} onClick={clearGuest}>삭제</Button>
        <Button
          size="lg"
          // 가져오는 중에도 disabled 로 만들지 않는다 — 누른 버튼에 포커스가 남아 실패 안내 뒤 바로 다시 누를 수 있다
          aria-disabled={pending || undefined}
          aria-busy={pending || undefined}
          aria-describedby={notice ? 'guest-import-notice' : undefined}
          onClick={importPlan}
          className="aria-disabled:cursor-wait aria-disabled:bg-track aria-disabled:text-ink-2 aria-disabled:hover:brightness-100"
        >
          {pending ? '가져오는 중...' : '가져오기'}
        </Button>
      </PlannerDialogFooter>
    </PlannerDialog>
  );
}

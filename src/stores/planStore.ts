/**
 * Plan Store (Course Planning State)
 * 드래그앤드롭 및 실시간 UI 업데이트를 위한 클라이언트 상태
 */

import { create } from 'zustand';
import type { CurrentSemester, Term } from '@/types';
import {
  applyCurrentSemester,
  courseStateOnAdd,
  courseStateOnMove,
  courseStatusRequest,
  parseCurrentSemester,
  recomputeCourseState,
  semesterPosition,
  withCourseState,
} from '@/lib/currentSemester';
import { applyGradeChange, parseGrade, withGrade, type Grade } from '@/lib/grades';

interface PlannedCourse {
  id: string;
  code: string;
  name: string;
  credits: number;
  category?: 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching';
  departmentId?: string;
  status: 'planned' | 'enrolled' | 'completed' | 'failed';
  /** 미이수 표시 (true 일 때만 둔다) */
  noCredit?: boolean;
  /** 저장된 성적 (값이 있을 때만 둔다). 화면과 평점은 effectiveGrade 로 읽는다 */
  grade?: Grade;
}

interface Semester {
  year: number;
  term: Term;
  courses: PlannedCourse[];
}

interface Plan {
  id: string;
  semesters: Semester[];
  /** 수강 중인 학기. 없음·null = 아직 고르지 않음 (지금처럼 동작) */
  currentSemester?: CurrentSemester | null;
}

/** 수강 중인 학기 저장이 실패했을 때 되돌릴 요청 전 상태 (snapshotCurrentSemester 가 만든다) */
export interface CurrentSemesterSnapshot {
  planId: string;
  currentSemester: CurrentSemester | null;
  /** 과목 ID → 요청 전 학기와 상태 · 성적 (성적은 그 사이 과목이 바뀌었는지 볼 때만 쓴다) */
  courses: Record<string, { year: number; term: Term; status: PlannedCourse['status']; noCredit: boolean; grade: Grade | null }>;
}

interface PlanState {
  activePlan: Plan | null;
  focusedSemester: { year: number; term: Term } | null;
  isExporting: boolean;

  // Actions
  setActivePlan: (plan: Plan | null) => void;
  setFocusedSemester: (semester: { year: number; term: Term } | null) => void;
  toggleFocusedSemester: (year: number, term: Term) => void;
  setIsExporting: (exporting: boolean) => void;

  // Optimistic updates (for drag & drop)
  addCourseToSemester: (
    year: number,
    term: Term,
    course: PlannedCourse
  ) => void;
  removeCourseFromSemester: (
    year: number,
    term: Term,
    courseId: string
  ) => void;
  clearSemester: (year: number, term: Term) => void;
  moveCourse: (
    sourceYear: number,
    sourceTerm: Term,
    destYear: number,
    destTerm: Term,
    courseId: string
  ) => void;
  /**
   * 과목별 상태 변경 (판단은 courseStatusRequest — 서버와 같다). 수강 중인 학기가 정해진 계획에서는 지난 학기 과목의
   * 이수 ↔ 미이수와, 수강 중인 학기 과목의 성적('enrolled' + 성적, 상태는 그대로)만 받고 그 밖의 요청은 무시한다(서버도 거절한다).
   * noCredit 은 'failed' 일 때, 또는 수강중 과목에 F · NP 를 넣었을 때만 true 로 맞춘다.
   * grade: 없음 = 그대로, null = 지움, 값 = 새 상태가 수강중이거나 새 상태와 맞을 때만 저장. 성적이 거절이면 상태도 바꾸지 않는다(서버도 거절한다).
   */
  updateCourseStatus: (
    year: number,
    term: Term,
    courseId: string,
    status: 'planned' | 'enrolled' | 'completed' | 'failed',
    grade?: Grade | null
  ) => void;
  /**
   * 상태 변경 저장 실패 — 과목의 status · noCredit 을 요청 전 값으로 돌린다.
   * 정해진 계획에서는 그 과목이 아직 요청한 학기(year, term)에 있을 때만 돌린다(그 사이 옮겼으면 옮긴 자리의 규칙을 따른다).
   * previous.grade 가 있으면(undefined 가 아니면) 성적은 과목이 어느 학기에 있든 그 값으로 돌린다(null = 성적 없음).
   */
  restoreCourseStatus: (
    year: number,
    term: Term,
    courseId: string,
    previous: { status: PlannedCourse['status']; noCredit?: boolean; grade?: Grade | null }
  ) => void;

  /** 수강 중인 학기를 바꾸고 모든 과목의 상태를 규칙대로 다시 계산한다. 돌려주는 값 = 상태가 바뀐 과목 수 */
  setCurrentSemester: (value: CurrentSemester) => number;
  /** 수강 중인 학기를 바꾸기 전 상태를 적어 둔다 (저장 실패 때 restoreCurrentSemester 에 넘긴다) */
  snapshotCurrentSemester: () => CurrentSemesterSnapshot | null;
  /**
   * 수강 중인 학기 저장 실패 — 요청 전 값과 과목 상태로 돌린다. 그 사이 다른 조작(과목 추가 · 옮기기 · 상태 변경)은 덮지 않는다.
   * 정해져 있던 값으로 돌아갈 때 같은 학기에 그대로 있고 그 사이 바뀌지 않은 과목은 적어 둔 상태로 돌린다
   * (수강중 과목의 성적이 지난 학기 결과를 정하므로 다시 계산이 왕복해도 같다는 보장이 없다).
   */
  restoreCurrentSemester: (snapshot: CurrentSemesterSnapshot) => void;

  // 저장 실패 되돌리기: 낙관적 갱신(addCourseToSemester · moveCourse) 전의 화면으로 돌린다.
  // 그 사이 다른 조작이 바꾼 것(이미 되돌린 과목, 다른 과목이 들어간 학기)은 덮지 않는다.
  /** 과목 추가 실패 — 그 학기에 남아 있는 과목을 빼고, 이 추가가 새로 만든 학기는 비었으면 없앤다 */
  revertAddCourse: (
    year: number,
    term: Term,
    courseId: string,
    /** 추가 직전 계획에 그 학기가 없었는가 (저장에 없던 1–4학년 기본 학기) */
    createdSemester: boolean
  ) => void;
  /** 이동 실패 — 도착 학기에 남아 있는 과목을 출발 학기의 원래 자리로 돌려놓고, 이 이동이 새로 만든 도착 학기는 비었으면 없앤다 */
  revertMoveCourse: (move: {
    sourceYear: number;
    sourceTerm: Term;
    /** 옮기기 전 출발 학기에서 과목의 자리 */
    sourceIndex: number;
    destYear: number;
    destTerm: Term;
    courseId: string;
    /** 이동 직전 계획에 도착 학기가 없었는가 */
    createdDestSemester: boolean;
  }) => void;
}

const isSlot = (semester: Semester, year: number, term: Term) => semester.year === year && semester.term === term;
const bySemesterOrder = (a: Semester, b: Semester) =>
  a.year - b.year || (a.term === b.term ? 0 : a.term === 'spring' ? -1 : 1);

// 옮기기 전 과목의 상태 — 이동 저장이 실패하면 revertMoveCourse 가 이 값으로 돌린다 (화면을 다시 그릴 일이 없어 스토어 밖에 둔다)
const statusBeforeMove = new Map<string, { status: PlannedCourse['status']; noCredit: boolean }>();

export const usePlanStore = create<PlanState>((set, get) => ({
  activePlan: null,
  focusedSemester: null,
  isExporting: false,

  setActivePlan: (plan) => set({ activePlan: plan }),
  setFocusedSemester: (semester) => set({ focusedSemester: semester }),
  setIsExporting: (isExporting) => set({ isExporting }),
  toggleFocusedSemester: (year, term) => {
    const { focusedSemester } = get();
    if (focusedSemester?.year === year && focusedSemester?.term === term) {
      set({ focusedSemester: null });
    } else {
      set({ focusedSemester: { year, term } });
    }
  },

  addCourseToSemester: (year, term, course) => {
    const { activePlan } = get();
    if (!activePlan) return;

    // Duplicate guard: skip if course already exists in any semester
    const alreadyInPlan = activePlan.semesters.some(sem =>
      sem.courses.some(c => c.id === course.id)
    );
    if (alreadyInPlan) return;

    const updatedPlan = { ...activePlan };
    let semester = updatedPlan.semesters.find(
      (s) => s.year === year && s.term === term
    );

    if (!semester) {
      semester = { year, term, courses: [] };
      updatedPlan.semesters.push(semester);
      updatedPlan.semesters.sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        return a.term === 'spring' ? -1 : 1;
      });
    }

    // 수강 중인 학기가 정해진 계획이면 넘겨받은 상태와 관계없이 넣는 학기의 위치로 정한다.
    // (저장 실패로 뺀 과목을 다시 넣는 되돌림은 과목의 미이수 표시를 지킨다)
    const addState = courseStateOnAdd({ year, term }, activePlan.currentSemester, course.noCredit === true);
    semester.courses.push(addState ? withCourseState(course, addState) : course);
    set({ activePlan: updatedPlan });
  },

  removeCourseFromSemester: (year, term, courseId) => {
    const { activePlan } = get();
    if (!activePlan) return;

    const updatedPlan = { ...activePlan };
    const semester = updatedPlan.semesters.find(
      (s) => s.year === year && s.term === term
    );

    if (semester) {
      semester.courses = semester.courses.filter((c) => c.id !== courseId);
      set({ activePlan: updatedPlan });
    }
  },

  clearSemester: (year, term) => {
    const { activePlan } = get();
    if (!activePlan) return;

    const updatedPlan = { ...activePlan };
    const semester = updatedPlan.semesters.find(
      (s) => s.year === year && s.term === term
    );

    if (semester) {
      semester.courses = [];
      set({ activePlan: updatedPlan });
    }
  },

  moveCourse: (sourceYear, sourceTerm, destYear, destTerm, courseId) => {
    const { activePlan } = get();
    if (!activePlan) return;

    const updatedPlan = { ...activePlan };

    // Find source semester and course
    const sourceSemester = updatedPlan.semesters.find(
      (s) => s.year === sourceYear && s.term === sourceTerm
    );
    if (!sourceSemester) return;

    const courseIndex = sourceSemester.courses.findIndex(
      (c) => c.id === courseId
    );
    if (courseIndex === -1) return;

    const [moved] = sourceSemester.courses.splice(courseIndex, 1);
    statusBeforeMove.set(courseId, { status: moved.status, noCredit: moved.noCredit === true });
    // 수강 중인 학기가 정해진 계획이면 도착 학기의 위치로 상태를 정하고 미이수 표시를 지운다.
    // 아직 고르지 않은 계획이면 상태는 그대로 두고 남아 있는 미이수 표시만 지운다. 같은 학기 안이면 그대로.
    const sameSlot = isSlot(sourceSemester, destYear, destTerm);
    const moveState = sameSlot ? null : courseStateOnMove({ year: destYear, term: destTerm }, activePlan.currentSemester);
    const course = sameSlot ? moved : withCourseState(moved, moveState ?? { status: moved.status, noCredit: false });

    // Find or create destination semester
    let destSemester = updatedPlan.semesters.find(
      (s) => s.year === destYear && s.term === destTerm
    );

    if (!destSemester) {
      destSemester = { year: destYear, term: destTerm, courses: [] };
      updatedPlan.semesters.push(destSemester);
      updatedPlan.semesters.sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        return a.term === 'spring' ? -1 : 1;
      });
    }

    destSemester.courses.push(course);
    set({ activePlan: updatedPlan });
  },

  updateCourseStatus: (year, term, courseId, status, grade) => {
    const { activePlan } = get();
    if (!activePlan) return;

    const updatedPlan = { ...activePlan };
    const semester = updatedPlan.semesters.find(
      (s) => s.year === year && s.term === term
    );
    if (!semester) return;

    const course = semester.courses.find((c) => c.id === courseId);
    if (!course) return;

    const change = courseStatusRequest({ year, term }, activePlan.currentSemester, course, status, grade);
    if (!change.ok) return;

    // 상태가 같고 성적만 바뀌는 변경도 반영한다 — 성적까지 입힌 뒤에 변화가 없는지 본다
    const updated = applyGradeChange(withCourseState(course, change.state), change.grade);
    if (updated === course) return;
    semester.courses = semester.courses.map((c) => (c === course ? updated : c));
    set({ activePlan: updatedPlan });
  },

  restoreCourseStatus: (year, term, courseId, previous) => {
    const { activePlan } = get();
    if (!activePlan) return;

    const decided = parseCurrentSemester(activePlan.currentSemester);
    // 과목은 계획에 한 번만 있다 — 지금 들어 있는 학기
    const semester = activePlan.semesters.find((s) => s.courses.some((c) => c.id === courseId));
    const course = semester?.courses.find((c) => c.id === courseId);
    if (!semester || !course) return;

    let updated = course;
    // 되돌린 뒤의 성적 — 규칙은 이 성적으로 정한다(수강중 과목이 그 사이 지난 학기가 됐으면 성적이 결과를 정한다)
    const grade = previous.grade !== undefined ? previous.grade : course.grade;
    // 아직 고르지 않은 계획: 과목이 어디에 있든 요청 전 상태로 (예전과 같다)
    // 정해진 계획: 과목이 요청한 학기에 그대로 있을 때만, 지금 위치의 규칙으로 요청 전 미이수 표시를 되살린다
    if (!decided || isSlot(semester, year, term)) {
      const position = semesterPosition(semester, decided);
      // 아직 고르지 않은 계획은 미이수 표시를 두지 않는다 — 요청 전 상태만 돌린다 (그 사이 처음 고르기가 실패해
      // 고르지 않은 계획으로 돌아왔어도 정해진 동안 적은 표시를 되살리지 않는다)
      const state = position
        ? recomputeCourseState({ status: previous.status, noCredit: previous.noCredit === true, grade }, position)
        : { status: previous.status, noCredit: false };
      updated = withCourseState(updated, state);
    }
    // 성적은 과목이 어느 학기에 있든 요청 전 값으로 — 옮기기는 성적을 건드리지 않고, 저장이 실패했으면 서버의 성적은 요청 전 값이다
    if (previous.grade !== undefined) updated = withGrade(updated, previous.grade);
    if (updated === course) return;

    set({
      activePlan: {
        ...activePlan,
        semesters: activePlan.semesters.map((s) =>
          s === semester ? { ...s, courses: s.courses.map((c) => (c === course ? updated : c)) } : s
        ),
      },
    });
  },

  setCurrentSemester: (value) => {
    const { activePlan } = get();
    const next = parseCurrentSemester(value);
    if (!activePlan || !next) return 0;

    const { semesters, changed } = applyCurrentSemester(activePlan.semesters, next, activePlan.currentSemester);
    set({ activePlan: { ...activePlan, currentSemester: next, semesters } });
    return changed;
  },

  snapshotCurrentSemester: () => {
    const { activePlan } = get();
    if (!activePlan) return null;
    const courses: CurrentSemesterSnapshot['courses'] = {};
    for (const semester of activePlan.semesters) {
      for (const course of semester.courses) {
        courses[course.id] = {
          year: semester.year,
          term: semester.term,
          status: course.status,
          noCredit: course.noCredit === true,
          grade: parseGrade(course.grade),
        };
      }
    }
    return { planId: activePlan.id, currentSemester: parseCurrentSemester(activePlan.currentSemester), courses };
  },

  restoreCurrentSemester: (snapshot) => {
    const { activePlan } = get();
    if (!activePlan || activePlan.id !== snapshot.planId) return;

    const previous = snapshot.currentSemester;
    let semesters: Semester[];
    if (previous) {
      // 정해져 있던 값으로 돌린다. 다시 계산만으로는 요청 전 상태가 돌아온다는 보장이 없다 — 수강중을 거친 과목은
      // 그 성적이 지난 학기의 결과를 정한다(예: 옮기기로 가려졌던 F 가 수강중에서 보였다가 미이수가 된다).
      // - 같은 학기에 그대로 있고 실패한 요청이 만든 상태 그대로인 과목: 적어 둔 status · noCredit 으로
      // - 그 사이 넣거나 옮기거나 상태 · 성적을 바꾼 과목: 지금처럼 예전 값의 규칙으로 다시 계산한다
      const applied = activePlan.currentSemester ?? previous;
      const recomputed = applyCurrentSemester(activePlan.semesters, previous, applied).semesters;
      semesters = recomputed.map((semester, index) => {
        const source = activePlan.semesters[index];
        const position = semesterPosition(semester, applied);
        let touched = false;
        const courses = semester.courses.map((course, i) => {
          const before = snapshot.courses[course.id];
          const now = source.courses[i];
          if (!before || !position || !isSlot(semester, before.year, before.term)) return course;
          // 실패한 요청이 적어 둔 상태에서 계산했을 상태와 지금이 같고 성적도 그대로면 그 사이 바뀌지 않은 과목이다
          const forward = recomputeCourseState(before, position);
          const untouched =
            now.status === forward.status && (now.noCredit === true) === forward.noCredit && parseGrade(now.grade) === before.grade;
          if (!untouched) return course;
          const restored = withCourseState(course, { status: before.status, noCredit: before.noCredit });
          if (restored !== course) touched = true;
          return restored;
        });
        return touched ? { ...semester, courses } : semester;
      });
    } else {
      // 처음 고르기가 실패: 요청 전 상태를 적어 둔 과목 중 같은 학기에 그대로 있는 과목을 그 상태로 돌린다.
      // 고르지 않은 계획으로 돌아가므로 어느 과목에도 미이수 표시를 남기지 않는다
      semesters = activePlan.semesters.map((semester) => {
        let touched = false;
        const courses = semester.courses.map((course) => {
          const before = snapshot.courses[course.id];
          const restored = before && isSlot(semester, before.year, before.term);
          const updated = withCourseState(course, { status: restored ? before.status : course.status, noCredit: false });
          if (updated !== course) touched = true;
          return updated;
        });
        return touched ? { ...semester, courses } : semester;
      });
    }
    set({ activePlan: { ...activePlan, currentSemester: previous, semesters } });
  },

  revertAddCourse: (year, term, courseId, createdSemester) => {
    const { activePlan } = get();
    if (!activePlan) return;
    const semester = activePlan.semesters.find((s) => isSlot(s, year, term));
    if (!semester) return;

    // 그 학기에 아직 있는 과목만 뺀다 (이미 되돌렸거나 옮긴 과목은 건드리지 않는다)
    const courses = semester.courses.filter((c) => c.id !== courseId);
    // 이 추가가 새로 만든 학기는 비었으면 없앤다 — 그 사이 다른 과목이 들어간 학기는 남긴다
    const dropSemester = createdSemester && courses.length === 0;
    if (!dropSemester && courses.length === semester.courses.length) return;

    set({
      activePlan: {
        ...activePlan,
        semesters: dropSemester
          ? activePlan.semesters.filter((s) => s !== semester)
          : activePlan.semesters.map((s) => (s === semester ? { ...s, courses } : s)),
      },
    });
  },

  revertMoveCourse: ({ sourceYear, sourceTerm, sourceIndex, destYear, destTerm, courseId, createdDestSemester }) => {
    const { activePlan } = get();
    if (!activePlan) return;
    const destSemester = activePlan.semesters.find((s) => isSlot(s, destYear, destTerm));
    if (!destSemester) return;

    // 도착 학기에 아직 있는 과목만 돌려놓는다 (이미 되돌렸거나 다른 곳으로 옮긴 과목은 건드리지 않는다)
    let course = destSemester.courses.find((c) => c.id === courseId);
    const destCourses = destSemester.courses.filter((c) => c.id !== courseId);
    // 이 이동이 새로 만든 도착 학기는 비었으면 없앤다 — 그 사이 다른 과목이 들어간 학기는 남긴다
    const dropDest = createdDestSemester && destCourses.length === 0;
    if (!course && !dropDest) return;

    let semesters = dropDest
      ? activePlan.semesters.filter((s) => s !== destSemester)
      : activePlan.semesters.map((s) => (s === destSemester ? { ...s, courses: destCourses } : s));

    if (course) {
      // 수강 중인 학기가 정해진 계획이면 옮기며 바뀐 상태를 옮기기 전 값(미이수 표시 포함)으로 돌린다.
      // 아직 고르지 않은 계획은 옮겨도 상태가 그대로라 상태는 두고 미이수 표시만 지운다(같은 학기 안이면 그대로).
      const sourcePosition = semesterPosition({ year: sourceYear, term: sourceTerm }, activePlan.currentSemester);
      const before = statusBeforeMove.get(courseId);
      statusBeforeMove.delete(courseId);
      if (sourcePosition) {
        // 옮기기는 성적을 건드리지 않는다 — 수강중 과목이 그 사이 지난 학기가 됐으면 그 성적이 결과를 정한다(서버와 같다)
        course = withCourseState(course, recomputeCourseState({ ...(before ?? course), grade: course.grade }, sourcePosition));
      } else if (sourceYear !== destYear || sourceTerm !== destTerm) {
        course = withCourseState(course, { status: course.status, noCredit: false });
      }
      // 출발 학기의 원래 자리로 (출발 학기가 그 사이 없어졌으면 다시 만든다)
      const source = semesters.find((s) => isSlot(s, sourceYear, sourceTerm));
      if (source) {
        const courses = [...source.courses];
        courses.splice(Math.min(Math.max(sourceIndex, 0), courses.length), 0, course);
        semesters = semesters.map((s) => (s === source ? { ...s, courses } : s));
      } else {
        semesters = [...semesters, { year: sourceYear, term: sourceTerm, courses: [course] }].sort(bySemesterOrder);
      }
    }

    set({ activePlan: { ...activePlan, semesters } });
  },
}));

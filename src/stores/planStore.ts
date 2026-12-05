/**
 * Plan Store (Course Planning State)
 * 드래그앤드롭 및 실시간 UI 업데이트를 위한 클라이언트 상태
 */

import { create } from 'zustand';
import type { Term } from '@/types';

interface PlannedCourse {
  id: string;
  code: string;
  name: string;
  credits: number;
  category?: 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching';
  departmentId?: string;
  status: 'planned' | 'enrolled' | 'completed' | 'failed';
}

interface Semester {
  year: number;
  term: Term;
  courses: PlannedCourse[];
}

interface Plan {
  id: string;
  semesters: Semester[];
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
  updateCourseStatus: (
    year: number,
    term: Term,
    courseId: string,
    status: 'planned' | 'enrolled' | 'completed' | 'failed'
  ) => void;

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

    semester.courses.push(course);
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

    const [course] = sourceSemester.courses.splice(courseIndex, 1);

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

  updateCourseStatus: (year, term, courseId, status) => {
    const { activePlan } = get();
    if (!activePlan) return;

    const updatedPlan = { ...activePlan };
    const semester = updatedPlan.semesters.find(
      (s) => s.year === year && s.term === term
    );
    if (!semester) return;

    const course = semester.courses.find((c) => c.id === courseId);
    if (!course) return;

    course.status = status;
    set({ activePlan: updatedPlan });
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
    const course = destSemester.courses.find((c) => c.id === courseId);
    const destCourses = destSemester.courses.filter((c) => c.id !== courseId);
    // 이 이동이 새로 만든 도착 학기는 비었으면 없앤다 — 그 사이 다른 과목이 들어간 학기는 남긴다
    const dropDest = createdDestSemester && destCourses.length === 0;
    if (!course && !dropDest) return;

    let semesters = dropDest
      ? activePlan.semesters.filter((s) => s !== destSemester)
      : activePlan.semesters.map((s) => (s === destSemester ? { ...s, courses: destCourses } : s));

    if (course) {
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

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { Term } from '@/types';

// Types
export interface GuestPlannedCourse {
  id: string;
  code: string;
  name: string;
  credits: number;
  category?: 'major_required' | 'major_compulsory' | 'major_elective' | 'general_required' | 'general_elective' | 'free_elective' | 'teaching';
  departmentId?: string;
  status: 'planned' | 'enrolled' | 'completed' | 'failed';
}

export interface GuestSemester {
  year: number;
  term: Term;
  courses: GuestPlannedCourse[];
}

export interface GuestPlan {
  id: string;
  semesters: GuestSemester[];
}

interface GuestPlanState {
  plan: GuestPlan | null;
  _hasHydrated: boolean;

  // Actions
  getOrCreatePlan: () => GuestPlan;
  resetPlan: () => void;
  addSemester: (planId: string, year: number, term: Term) => void;
  removeSemester: (planId: string, year: number, term: Term) => void;
  clearSemester: (planId: string, year: number, term: Term) => void;
  addCourse: (planId: string, year: number, term: Term, course: GuestPlannedCourse) => void;
  removeCourse: (planId: string, year: number, term: Term, courseId: string) => void;
  moveCourse: (planId: string, srcYear: number, srcTerm: Term, destYear: number, destTerm: Term, courseId: string) => void;
  updateCourseStatus: (planId: string, year: number, term: Term, courseId: string, status: GuestPlannedCourse['status']) => void;
  clearAll: () => void;
  setHasHydrated: (state: boolean) => void;
}

// Term sorting order
const termOrder: Record<Term, number> = {
  'spring': 1,
  'fall': 2,
};

// Helper function to sort semesters
const sortSemesters = (semesters: GuestSemester[]): GuestSemester[] => {
  return [...semesters].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return termOrder[a.term] - termOrder[b.term];
  });
};

/** 그 학기가 없으면 빈 학기를 넣어(학기 순서 유지) 돌려준다. 있으면 그대로 */
const withSemester = (semesters: GuestSemester[], year: number, term: Term): GuestSemester[] => {
  if (semesters.some((s) => s.year === year && s.term === term)) return semesters;
  return sortSemesters([...semesters, { year, term, courses: [] }]);
};

/**
 * 저장값(`guest-plans` 의 state)에서 비회원 계획 하나를 읽는다. DOM 없이 부를 수 있다.
 * - 지금 형식 `{ plan }` 이면 그 계획 — `plans` 가 함께 있어도 `plan` 이 먼저다.
 * - 예전(여러 계획) 형식 `{ plans: [{ id, name, semesters, status }], activePlanId }` 이면 activePlanId 와 같은 ID 의 계획,
 *   없으면 첫 계획을 옮긴다. ID 와 학기(과목의 필드 전부)는 그대로 둔다.
 * - 읽을 계획이 없으면 null — 화면이 새 빈 계획을 만든다.
 */
export function readPersistedGuestPlan(persisted: unknown): GuestPlan | null {
  if (!persisted || typeof persisted !== 'object') return null;
  const { plan, plans, activePlanId } = persisted as { plan?: GuestPlan | null; plans?: unknown; activePlanId?: unknown };
  if (plan) return plan;
  if (!Array.isArray(plans)) return null;
  const isPlan = (p: unknown): p is GuestPlan => !!p && typeof p === 'object' && typeof (p as GuestPlan).id === 'string';
  const legacy = plans.find((p) => isPlan(p) && typeof activePlanId === 'string' && p.id === activePlanId) ?? plans[0];
  if (!isPlan(legacy)) return null;
  return { id: legacy.id, semesters: Array.isArray(legacy.semesters) ? legacy.semesters : [] };
}

export const useGuestPlanStore = create<GuestPlanState>()(
  persist(
    (set, get) => ({
      plan: null,
      _hasHydrated: false,

      getOrCreatePlan: () => {
        const { plan } = get();
        if (plan) return plan;

        const newPlan: GuestPlan = {
          id: `guest-plan-${Date.now().toString(36)}`,
          semesters: [],
        };

        set({ plan: newPlan });
        return newPlan;
      },

      resetPlan: () => {
        const { plan } = get();
        if (!plan) return;
        set({ plan: { ...plan, semesters: [] } });
      },

      addSemester: (_planId: string, year: number, term: Term) => {
        const { plan } = get();
        if (!plan) return;

        const exists = plan.semesters.some(
          (s) => s.year === year && s.term === term
        );
        if (exists) return;

        const newSemesters = sortSemesters([
          ...plan.semesters,
          { year, term, courses: [] },
        ]);

        set({ plan: { ...plan, semesters: newSemesters } });
      },

      removeSemester: (_planId: string, year: number, term: Term) => {
        const { plan } = get();
        if (!plan) return;

        set({
          plan: {
            ...plan,
            semesters: plan.semesters.filter(
              (s) => !(s.year === year && s.term === term)
            ),
          },
        });
      },

      clearSemester: (_planId: string, year: number, term: Term) => {
        const { plan } = get();
        if (!plan) return;

        set({
          plan: {
            ...plan,
            semesters: plan.semesters.map((semester) => {
              if (semester.year !== year || semester.term !== term) return semester;
              return { ...semester, courses: [] };
            }),
          },
        });
      },

      addCourse: (_planId: string, year: number, term: Term, course: GuestPlannedCourse) => {
        const { plan } = get();
        if (!plan) return;

        // Duplicate guard: skip if course already exists in any semester
        const alreadyInPlan = plan.semesters.some(sem =>
          sem.courses.some(c => c.id === course.id)
        );
        if (alreadyInPlan) return;

        // 1–4학년 기본 학기는 화면에만 있다가 과목이 처음 들어갈 때 저장된다 — 없는 학기면 만들어 넣는다
        const semesters = withSemester(plan.semesters, year, term);
        set({
          plan: {
            ...plan,
            semesters: semesters.map((semester) => {
              if (semester.year !== year || semester.term !== term) return semester;
              return {
                ...semester,
                courses: [...semester.courses, course],
              };
            }),
          },
        });
      },

      removeCourse: (_planId: string, year: number, term: Term, courseId: string) => {
        const { plan } = get();
        if (!plan) return;

        set({
          plan: {
            ...plan,
            semesters: plan.semesters.map((semester) => {
              if (semester.year !== year || semester.term !== term) return semester;
              return {
                ...semester,
                courses: semester.courses.filter((c) => c.id !== courseId),
              };
            }),
          },
        });
      },

      moveCourse: (_planId: string, srcYear: number, srcTerm: Term, destYear: number, destTerm: Term, courseId: string) => {
        const { plan } = get();
        if (!plan) return;

        let courseToMove: GuestPlannedCourse | null = null;

        // Find and remove from source
        const updatedSemesters = plan.semesters.map((semester) => {
          if (semester.year === srcYear && semester.term === srcTerm) {
            const course = semester.courses.find((c) => c.id === courseId);
            if (course) courseToMove = course;

            return {
              ...semester,
              courses: semester.courses.filter((c) => c.id !== courseId),
            };
          }
          return semester;
        });

        // Add to destination (없는 학기 — 아직 저장되지 않은 기본 학기 — 면 만들어 넣는다)
        if (courseToMove) {
          set({
            plan: {
              ...plan,
              semesters: withSemester(updatedSemesters, destYear, destTerm).map((semester) => {
                if (semester.year === destYear && semester.term === destTerm) {
                  return {
                    ...semester,
                    courses: [...semester.courses, courseToMove!],
                  };
                }
                return semester;
              }),
            },
          });
        } else {
          set({ plan: { ...plan, semesters: updatedSemesters } });
        }
      },

      updateCourseStatus: (_planId: string, year: number, term: Term, courseId: string, status: GuestPlannedCourse['status']) => {
        const { plan } = get();
        if (!plan) return;

        set({
          plan: {
            ...plan,
            semesters: plan.semesters.map((semester) => {
              if (semester.year !== year || semester.term !== term) return semester;
              return {
                ...semester,
                courses: semester.courses.map((course) => {
                  if (course.id !== courseId) return course;
                  return { ...course, status };
                }),
              };
            }),
          },
        });
      },

      clearAll: () => {
        set({ plan: null });
      },

      setHasHydrated: (state: boolean) => {
        set({ _hasHydrated: state });
      },
    }),
    {
      name: 'guest-plans',
      storage: createJSONStorage(() => localStorage),
      // 저장값을 스토어에 넣는 단계에서 예전 형식(plans[])을 계획 하나로 옮긴다. 수화가 끝난 뒤에 옮기면
      // 그 전에 일어나는 저장(setHasHydrated)이 비어 있는 plan(null)을 써 예전 계획을 덮어쓴다.
      merge: (persisted, current) => ({ ...current, plan: readPersistedGuestPlan(persisted) ?? current.plan }),
      // 수화 완료를 알리는 저장이 옮긴 계획을 지금 형식({ plan })으로 쓴다. 지금 형식이면 같은 문자열이 다시 쓰인다.
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
      partialize: (state) => ({
        plan: state.plan,
      }),
    }
  )
);

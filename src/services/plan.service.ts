/**
 * Plan Service
 * @api-separable
 * @migration-notes 분리 시 백엔드로 이동. HTTP 의존성 없음.
 */

import { connectDB } from '@/lib/db/mongoose';
import type { ClientSession } from 'mongoose';
import { DEFAULT_CURRICULUM_YEAR, MAX_COURSES_PER_SEMESTER } from '@/lib/constants';
import { Plan, Course, DepartmentCurriculum, User } from '@/models';
import type { IPlanDocument } from '@/models';
import type {
  AddCourseToSemesterInput,
  CurrentSemester,
  IPlan,
  PlannedCourse,
  RequirementCategory,
  SemesterPlan,
  Term,
} from '@/types';
import {
  applyCurrentSemesterInPlace,
  courseStateOnAdd,
  courseStateOnMove,
  courseStatusRequest,
  parseCurrentSemester,
  type CourseState,
  type CourseStateAccessor,
  type CourseStatus,
} from '@/lib/currentSemester';

/**
 * Version error retry wrapper for Mongoose optimistic concurrency control.
 * Retries operations on VersionError (race condition on __v field).
 */
async function withVersionRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3
): Promise<T> {
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error as Error;
      const isVersionError =
        lastError.name === 'VersionError' ||
        lastError.message.includes('No matching document found for id');

      if (isVersionError && attempt < maxRetries - 1) {
        // Retry: fn will re-read the document on next attempt
        continue;
      }

      // Not a version error or retries exhausted
      throw lastError;
    }
  }

  throw lastError!;
}

const POPULATE_COURSES = {
  path: 'semesters.courses.course',
  select: 'code name credits category',
};

export class PlanInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanInputError';
  }
}

// ============================================
// 수강 중인 학기 · 미이수 표시 읽기/쓰기
// ============================================
// dev 서버(HMR)가 새 경로 전의 스키마로 만든 Plan 모델을 쥐고 있으면 그 문서에는 새 경로의 속성 접근자가 없다
// (models/Plan.ts 의 cachedPlan 보정은 스키마만 넓힌다). 그래서 새 경로는 Mongoose 문서면 get() · set() 으로,
// 평범한 객체(테스트의 가짜 문서)면 필드로 읽고 쓴다.

type FieldAccess = Record<string, unknown> & {
  get?: (path: string) => unknown;
  set?: (path: string, value: unknown) => unknown;
};

function readField(target: object, path: string): unknown {
  const access = target as FieldAccess;
  return typeof access.get === 'function' ? access.get(path) : access[path];
}

/** value 가 undefined 면 필드를 지운다 (Mongoose 는 $unset) */
function writeField(target: object, path: string, value: unknown): void {
  const access = target as FieldAccess;
  if (typeof access.set === 'function') access.set(path, value);
  else if (value === undefined) delete access[path];
  else access[path] = value;
}

/** 저장된 수강 중인 학기 (없거나 잘못된 값이면 null = 아직 고르지 않음) */
function readCurrentSemester(plan: object): CurrentSemester | null {
  return parseCurrentSemester(readField(plan, 'currentSemester'));
}

/**
 * 계획 문서의 과목(하위 문서)에 규칙이 정한 status · noCredit 을 쓴다. noCredit 은 true 일 때만 저장한다.
 * 읽을 때는 성적도 넘긴다 — 수강중 과목이 지난 학기가 될 때 규칙이 그 성적으로 이수 · 미이수를 정한다(성적은 쓰지 않는다)
 */
const documentCourseState: CourseStateAccessor<object> = {
  read: (course) => ({
    status: readField(course, 'status') as CourseStatus,
    noCredit: readField(course, 'noCredit') === true,
    grade: readField(course, 'grade'),
  }),
  write: (course, state: CourseState) => {
    if (readField(course, 'status') !== state.status) writeField(course, 'status', state.status);
    if ((readField(course, 'noCredit') === true) !== state.noCredit) {
      writeField(course, 'noCredit', state.noCredit ? true : undefined);
    }
  },
};

interface CategoryActor {
  department?: { toString(): string };
  secondaryDepartment?: { toString(): string };
  majorType?: 'single' | 'double' | 'minor';
  curriculumYear?: number;
}

function requireStoredCategory(category: unknown): RequirementCategory {
  if (typeof category !== 'string') {
    throw new PlanInputError('과목의 이수구분을 확인할 수 없어요.');
  }
  return category as RequirementCategory;
}

async function resolveCourseCategory(
  course: {
    _id: { toString(): string };
    category?: unknown;
    createdBy?: { toString(): string } | null;
    department?: { toString(): string } | null;
  },
  actorId: string,
  departmentId?: string
): Promise<RequirementCategory> {
  if (!departmentId) {
    if (!course.createdBy) {
      const curriculumEntry = await DepartmentCurriculum.findOne({
        course: course._id.toString(),
      })
        .select('_id')
        .lean<{ _id: unknown } | null>();

      if (curriculumEntry) {
        throw new PlanInputError('교육과정 과목을 추가하려면 학과 정보가 필요해요.');
      }
    }
    return requireStoredCategory(course.category);
  }

  const actor = await User.findById(actorId)
    .select('department secondaryDepartment majorType curriculumYear')
    .lean<CategoryActor | null>();
  if (!actor) {
    throw new PlanInputError('사용자를 찾을 수 없어요.');
  }

  const allowedDepartmentIds = [actor.department?.toString()];
  if (actor.majorType === 'double' || actor.majorType === 'minor') {
    allowedDepartmentIds.push(actor.secondaryDepartment?.toString());
  }
  if (!allowedDepartmentIds.includes(departmentId)) {
    throw new PlanInputError('선택할 수 없는 학과예요.');
  }

  if (course.createdBy) {
    if (course.department && course.department.toString() !== departmentId) {
      throw new PlanInputError('커스텀 과목의 학과 정보가 일치하지 않아요.');
    }
    return requireStoredCategory(course.category);
  }

  const curriculumEntry = await DepartmentCurriculum.findOne({
    course: course._id.toString(),
    department: departmentId,
    year: actor.curriculumYear ?? DEFAULT_CURRICULUM_YEAR,
  })
    .select('category')
    .lean<{ category: RequirementCategory } | null>();

  if (!curriculumEntry) {
    throw new PlanInputError('선택한 학과의 교육과정에서 과목을 찾을 수 없어요.');
  }

  return curriculumEntry.category;
}

const POPULATE_COURSES_DETAIL = {
  path: 'semesters.courses.course',
  select: 'code name credits category department prerequisites',
  populate: [
    { path: 'department', select: 'code name' },
    { path: 'prerequisites', select: 'code name' },
  ],
};

/**
 * 사용자의 계획 조회 (단일)
 */
async function findByUser(userId: string): Promise<IPlanDocument | null> {
  await connectDB();
  return Plan.findOne({ user: userId }).populate(POPULATE_COURSES).lean();
}

/**
 * 관리자용 계획 읽기 결과 — Mongoose 문서 메서드가 없는 평범한 읽기 전용 객체이고, 과목에 성적(grade)이 없다.
 * 수강중 · 예정 과목에는 미이수 표시(noCredit)도 없다 (지난 학기 과목만 있을 수 있다).
 */
export type AdminPlannedCourse = Readonly<Omit<PlannedCourse, 'grade'>>;
export type AdminSemesterPlan = Readonly<Omit<SemesterPlan, 'courses'>> & { readonly courses: ReadonlyArray<AdminPlannedCourse> };
export type AdminPlanView = Readonly<Omit<IPlan, 'semesters'>> & { readonly semesters: ReadonlyArray<AdminSemesterPlan> };

/**
 * 관리자용 계획 조회 — findByUser 와 같은 계획에서 과목 성적(grade)을 뺀다 (성적은 학생 본인만 본다).
 * 수강중 · 예정 과목은 미이수 표시(noCredit)도 뺀다 — 수강중 과목의 표시는 학생이 넣은 성적(F · NP)에서 온다.
 * 지난 학기 과목(이수 · 미이수)의 status · noCredit 은 그대로 둔다. 다른 필드와 모양은 findByUser 와 같다.
 */
async function findByUserForAdmin(userId: string): Promise<AdminPlanView | null> {
  const plan = await findByUser(userId);
  if (!plan) return null;
  return {
    ...plan,
    semesters: plan.semesters.map((semester) => ({
      ...semester,
      courses: semester.courses.map((course): AdminPlannedCourse => {
        const view = { ...course };
        delete view.grade;
        if (view.status === 'enrolled' || view.status === 'planned') delete view.noCredit;
        return view;
      }),
    })),
  };
}

/**
 * 사용자의 계획 조회 또는 자동 생성 (lazy creation)
 */
async function findOrCreateByUser(userId: string): Promise<IPlanDocument> {
  await connectDB();

  let plan = await Plan.findOne({ user: userId });
  if (!plan) {
    plan = await Plan.create({
      user: userId,
      semesters: [],
    });
  }

  await plan.populate(POPULATE_COURSES_DETAIL);
  return plan;
}

/**
 * ID로 계획 조회
 */
async function findById(id: string): Promise<IPlanDocument | null> {
  await connectDB();
  return Plan.findById(id).populate(POPULATE_COURSES_DETAIL).lean();
}

/**
 * 계획에 학기 추가
 */
async function addSemester(
  planId: string,
  year: number,
  term: Term
): Promise<IPlanDocument | null> {
  await connectDB();

  return withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) return null;

    // 이미 존재하는 학기인지 확인
    const exists = plan.semesters.some(
      (s) => s.year === year && s.term === term
    );
    if (exists) {
      throw new PlanInputError('이미 존재하는 학기예요.');
    }

    // 학기 수 제한 (최대 12개)
    if (plan.semesters.length >= 12) {
      throw new PlanInputError('학기는 최대 12개까지 추가할 수 있어요.');
    }

    plan.semesters.push({ year, term, courses: [] });
    plan.semesters.sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      return a.term === 'spring' ? -1 : 1;
    });

    await plan.save();
    return plan;
  });
}

/**
 * 학기에 과목 추가
 */
async function addCourseToSemester(
  input: AddCourseToSemesterInput & { actorId: string }
): Promise<IPlanDocument | null> {
  await connectDB();

  const { planId, actorId, year, term, courseId, departmentId } = input;

  // 공식 과목은 공유하고, 커스텀 과목은 생성자에게만 노출한다.
  const course = await Course.findOne({
    _id: courseId,
    $or: [{ createdBy: null }, { createdBy: actorId }],
  });
  if (!course) {
    throw new PlanInputError('존재하지 않는 과목이에요.');
  }

  return withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) return null;

    // 해당 학기 찾기
    let semester = plan.semesters.find(
      (s) => s.year === year && s.term === term
    );

    // 학기가 없으면 생성
    if (!semester) {
      plan.semesters.push({ year, term, courses: [] });
      plan.semesters.sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        return a.term === 'spring' ? -1 : 1;
      });
      semester = plan.semesters.find((s) => s.year === year && s.term === term)!;
    }

    // 이미 추가된 과목인지 확인 (모든 학기 체크) - 멱등성: 중복 시 에러 대신 기존 plan 반환
    const alreadyInPlan = plan.semesters.some(s =>
      s.courses.some(c => c.course.toString() === courseId)
    );
    if (alreadyInPlan) {
      return Plan.findById(planId).populate(POPULATE_COURSES);
    }

    // 학기당 과목 수 제한 (최대 10개)
    if (semester.courses.length >= MAX_COURSES_PER_SEMESTER) {
      throw new PlanInputError(`한 학기에 최대 ${MAX_COURSES_PER_SEMESTER}개 과목까지 추가할 수 있어요.`);
    }

    const resolvedCategory = await resolveCourseCategory(
      course,
      actorId,
      departmentId
    );

    // 수강 중인 학기가 정해진 계획이면 넣는 학기의 위치로 상태를 정한다. 아니면 지금처럼 예정
    const addState = courseStateOnAdd({ year, term }, readCurrentSemester(plan));

    semester.courses.push({
      course: course._id,
      status: addState?.status ?? 'planned',
      category: resolvedCategory,
      departmentId,
    });

    await plan.save();
    await plan.populate(POPULATE_COURSES);
    return plan;
  });
}

/**
 * 학기에서 과목 제거
 */
async function removeCourseFromSemester(
  planId: string,
  year: number,
  term: Term,
  courseId: string,
  actorId: string
): Promise<IPlanDocument | null> {
  await connectDB();

  const plan = await withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) return null;

    const semester = plan.semesters.find(
      (s) => s.year === year && s.term === term
    );
    if (!semester) {
      throw new PlanInputError('존재하지 않는 학기예요.');
    }

    semester.courses = semester.courses.filter(
      (c) => c.course.toString() !== courseId
    );

    await plan.save();
    await plan.populate(POPULATE_COURSES);
    return plan;
  });

  // 커스텀 과목이면 DB에서도 삭제 (해당 유저만 사용하므로)
  // withVersionRetry 밖에서 실행하여 plan 저장과 독립적으로 처리
  try {
    await Course.deleteOne({ _id: courseId, createdBy: actorId });
  } catch {
    // 과목 삭제 실패해도 학기에서 제거는 유지
  }

  return plan;
}

/**
 * 과목 상태 업데이트 (완료, 수강중 등) — 판단은 courseStatusRequest(상태 규칙 → 성적 규칙 → 수강중 미이수 표시)
 * - 수강 중인 학기가 정해진 계획: 지난 학기 과목의 'completed' · 'failed' 만 받는다(같은 상태로의 요청은 변화 없이 성공).
 *   그 밖에는 PlanInputError (사용자용 사유). noCredit(미이수 표시)은 'failed' 면 true, 'completed' 면 지운다.
 *   수강 중인 학기 과목은 상태를 바꿀 수 없고 성적만 'enrolled' 요청으로 넣고 지운다 — 상태는 수강중 그대로이고,
 *   noCredit 은 넣은 성적이 F · NP 면 true, 다른 성적이나 지움이면 지운다(성적 없는 요청은 그대로).
 * - 아직 고르지 않은 계획: 네 값을 모두 받는다. noCredit 은 쓰지 않고, 남아 있으면 지운다('failed' 여도).
 * - 성적(grade): 상태 규칙을 통과한 뒤 성적 규칙(gradeOnStatusChange)을 따른다. 없음 = 그대로, null = 지움,
 *   성적 값은 새 상태가 수강중이면 어느 성적이든, 이수 · 미이수면 그 상태와 맞을 때만 저장한다.
 *   거절이면 PlanInputError 이고 아무것도 저장하지 않는다.
 */
async function updateCourseStatus(
  planId: string,
  year: number,
  term: Term,
  courseId: string,
  status: 'planned' | 'enrolled' | 'completed' | 'failed',
  grade?: string | null
): Promise<IPlanDocument | null> {
  await connectDB();

  return withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) return null;

    const semester = plan.semesters.find(
      (s) => s.year === year && s.term === term
    );
    if (!semester) return null;

    const courseEntry = semester.courses.find(
      (c) => c.course.toString() === courseId
    );
    if (!courseEntry) return null;

    const current = readCurrentSemester(plan);
    const change = courseStatusRequest(
      { year, term },
      current,
      documentCourseState.read(courseEntry),
      status,
      grade
    );
    if (!change.ok) {
      throw new PlanInputError(change.reason);
    }

    documentCourseState.write(courseEntry, change.state);
    // 성적은 상태 규칙이 건드리지 않는다 — 요청에 실린 성적만 쓰고 지운다(지우면 Mongoose 는 $unset)
    const gradeChange = change.grade;
    if (gradeChange.kind !== 'keep') {
      const nextGrade = gradeChange.kind === 'set' ? gradeChange.grade : undefined;
      if (readField(courseEntry, 'grade') !== nextGrade) writeField(courseEntry, 'grade', nextGrade);
    }

    // 정해진 계획: 이 판단은 읽은 수강 중인 학기에 기댄다. 저장이 버전을 비교하고 올려, 그 사이 값이 바뀌었으면
    // VersionError → 다시 읽어 판단한다(정해지지 않은 계획의 저장은 예전과 같다)
    if (current) plan.increment();
    await plan.save();
    await plan.populate(POPULATE_COURSES);
    return plan;
  });
}

/**
 * 학기 제거
 */
async function removeSemester(
  planId: string,
  year: number,
  term: Term,
  actorId: string
): Promise<IPlanDocument> {
  await connectDB();

  // 커스텀 과목 삭제를 위해 학기의 과목 ID를 미리 수집
  const planSnapshot = await Plan.findById(planId).lean();
  const targetSemester = planSnapshot?.semesters.find(
    (s) => s.year === year && s.term === term
  );
  const courseIds = targetSemester?.courses.map((c) => c.course.toString()) || [];

  const result = await withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) throw new PlanInputError('수강계획을 찾을 수 없어요.');

    const semesterIndex = plan.semesters.findIndex(
      (s) => s.year === year && s.term === term
    );

    // 멱등성: 이미 삭제된 학기면 현재 상태 반환
    if (semesterIndex !== -1) {
      plan.semesters.splice(semesterIndex, 1);
      await plan.save();
    }

    return Plan.findById(planId)
      .populate(POPULATE_COURSES_DETAIL)
      .lean() as Promise<IPlanDocument>;
  });

  // 커스텀 과목이면 DB에서도 삭제 (해당 유저만 사용하므로)
  try {
    if (courseIds.length > 0) {
      await Course.deleteMany({
        _id: { $in: courseIds },
        createdBy: actorId,
      });
    }
  } catch {
    // 커스텀 과목 삭제 실패해도 학기 제거는 유지
  }

  return result;
}

/**
 * 학기의 모든 과목 제거 (학기 초기화)
 */
async function clearSemester(
  planId: string,
  year: number,
  term: Term,
  actorId: string
): Promise<IPlanDocument> {
  await connectDB();

  // 커스텀 과목 삭제를 위해 학기의 과목 ID를 미리 수집
  const planSnapshot = await Plan.findById(planId).lean();
  const targetSemester = planSnapshot?.semesters.find(
    (s) => s.year === year && s.term === term
  );
  const courseIds = targetSemester?.courses.map((c) => c.course.toString()) || [];

  const result = await withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) throw new PlanInputError('수강계획을 찾을 수 없어요.');

    const semester = plan.semesters.find(
      (s) => s.year === year && s.term === term
    );

    // 멱등성: 학기가 없으면 현재 상태 반환
    if (semester) {
      semester.courses = [];
      await plan.save();
    }

    return Plan.findById(planId)
      .populate(POPULATE_COURSES_DETAIL)
      .lean() as Promise<IPlanDocument>;
  });

  // 커스텀 과목이면 DB에서도 삭제 (해당 유저만 사용하므로)
  try {
    if (courseIds.length > 0) {
      await Course.deleteMany({
        _id: { $in: courseIds },
        createdBy: actorId,
      });
    }
  } catch {
    // 커스텀 과목 삭제 실패해도 학기 초기화는 유지
  }

  return result;
}

/**
 * 과목을 한 학기에서 다른 학기로 원자적으로 이동
 */
async function moveCourse(
  planId: string,
  sourceYear: number,
  sourceTerm: Term,
  destYear: number,
  destTerm: Term,
  courseId: string
): Promise<IPlanDocument | null> {
  await connectDB();

  return withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) return null;

    // 소스 학기에서 과목 찾기
    const sourceSemester = plan.semesters.find(
      (s) => s.year === sourceYear && s.term === sourceTerm
    );
    if (!sourceSemester) throw new PlanInputError('출발 학기를 찾을 수 없어요.');

    const courseIndex = sourceSemester.courses.findIndex(
      (c) => c.course.toString() === courseId
    );
    if (courseIndex === -1) throw new PlanInputError('이동할 과목을 찾을 수 없어요.');

    // 과목 데이터 추출
    const [courseEntry] = sourceSemester.courses.splice(courseIndex, 1);

    // 대상 학기 찾기 또는 생성
    let destSemester = plan.semesters.find(
      (s) => s.year === destYear && s.term === destTerm
    );
    if (!destSemester) {
      plan.semesters.push({ year: destYear, term: destTerm, courses: [] });
      plan.semesters.sort((a, b) => {
        if (a.year !== b.year) return a.year - b.year;
        return a.term === 'spring' ? -1 : 1;
      });
      destSemester = plan.semesters.find((s) => s.year === destYear && s.term === destTerm)!;
    }

    // 대상 학기 과목 수 제한 확인
    if (destSemester.courses.length >= MAX_COURSES_PER_SEMESTER) {
      // 롤백: 과목을 소스로 되돌림
      sourceSemester.courses.splice(courseIndex, 0, courseEntry);
      throw new PlanInputError(`한 학기에 최대 ${MAX_COURSES_PER_SEMESTER}개 과목까지 추가할 수 있어요.`);
    }

    destSemester.courses.push(courseEntry);

    // 수강 중인 학기가 정해진 계획이면 도착 학기의 위치로 상태를 정하고 미이수 표시를 지운다.
    // 아직 고르지 않은 계획이면 상태는 그대로 두고 남아 있는 미이수 표시만 지운다(고르지 않은 계획에는 표시를 저장하지 않는다).
    // 같은 학기 안에서 자리만 바꾸는 요청은 옮김이 아니므로 상태를 건드리지 않는다.
    if (destSemester !== sourceSemester) {
      const moved = destSemester.courses[destSemester.courses.length - 1];
      const moveState = courseStateOnMove({ year: destYear, term: destTerm }, readCurrentSemester(plan));
      documentCourseState.write(moved, moveState ?? { status: documentCourseState.read(moved).status, noCredit: false });
    }

    await plan.save();
    return Plan.findById(planId).populate(POPULATE_COURSES);
  });
}

/**
 * 수강 중인 학기 저장 — 값을 바꾸고 모든 과목의 상태를 규칙대로 다시 계산해 한 번의 save() 로 저장한다.
 * 학기를 만들지 않는다(가리키는 학기가 계획에 없어도 된다). 잘못된 값이면 PlanInputError, 계획이 없으면 null.
 */
async function setCurrentSemester(
  planId: string,
  value: unknown
): Promise<IPlanDocument | null> {
  const next = parseCurrentSemester(value);
  if (!next) {
    throw new PlanInputError('수강 중인 학기가 올바르지 않아요.');
  }

  await connectDB();

  return withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) return null;

    // 바꾸기 전 값(없으면 처음 고르는 것)을 넘긴다 — 미이수를 정하는 법은 applyCurrentSemester
    const previous = readCurrentSemester(plan);
    writeField(plan, 'currentSemester', next);
    applyCurrentSemesterInPlace(plan.semesters, next, previous, documentCourseState);

    // 값과 과목 상태는 같은 문서를 읽고 계산한 한 묶음이다. 저장이 버전을 비교하고 올려, 겹친 요청은 VersionError →
    // withVersionRetry 가 최신 문서를 다시 읽어 계산한다(예전 스키마로 만든 캐시 모델의 문서도 같다)
    plan.increment();
    await plan.save();
    await plan.populate(POPULATE_COURSES);
    return plan;
  });
}

/**
 * 계획 초기화 (모든 학기/과목 삭제, 계획 자체는 유지)
 * 수강 중인 학기는 사용자에 대한 사실이라 그대로 둔다.
 */
async function resetPlan(planId: string, actorId: string): Promise<IPlanDocument> {
  await connectDB();

  // 커스텀 과목 삭제를 위해 모든 학기의 과목 ID를 미리 수집
  const planSnapshot = await Plan.findById(planId).lean();
  const courseIds = planSnapshot?.semesters.flatMap(
    (s) => s.courses.map((c) => c.course.toString())
  ) || [];

  const result = await withVersionRetry(async () => {
    const plan = await Plan.findById(planId);
    if (!plan) throw new PlanInputError('수강계획을 찾을 수 없어요.');

    plan.semesters = [];
    await plan.save();

    await plan.populate(POPULATE_COURSES_DETAIL);
    return plan;
  });

  // 커스텀 과목이면 DB에서도 삭제 (해당 유저만 사용하므로)
  try {
    if (courseIds.length > 0) {
      await Course.deleteMany({
        _id: { $in: courseIds },
        createdBy: actorId,
      });
    }
  } catch {
    // 커스텀 과목 삭제 실패해도 계획 초기화는 유지
  }

  return result;
}

/**
 * 사용자의 모든 계획 삭제 (회원 탈퇴 시 사용)
 */
async function deleteAllByUser(userId: string, session?: ClientSession): Promise<number> {
  await connectDB();
  const result = await Plan.deleteMany({ user: userId }, { session });
  return result.deletedCount;
}

export const planService = {
  findByUser,
  findByUserForAdmin,
  findOrCreateByUser,
  findById,
  addSemester,
  removeSemester,
  clearSemester,
  addCourseToSemester,
  removeCourseFromSemester,
  moveCourse,
  updateCourseStatus,
  setCurrentSemester,
  resetPlan,
  deleteAllByUser,
};

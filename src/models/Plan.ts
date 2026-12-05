/**
 * Plan Model
 * @api-separable
 * @migration-notes 분리 시 백엔드 프로젝트의 models/Plan.ts로 이동
 */

import mongoose, { Schema, Model } from 'mongoose';
import type { IPlan, Term } from '@/types';

export interface IPlanDocument extends Omit<IPlan, '_id'>, mongoose.Document {}

// 수강 중인 학기. 선택 경로 — 기본값 · required 없음 (없음 = 아직 고르지 않음). 값 검증은 서비스가 한다.
const currentSemesterSchema = new Schema(
  {
    kind: {
      type: String,
      enum: ['semester', 'done'],
    },
    year: {
      type: Number,
    },
    term: {
      type: String,
      enum: ['spring', 'fall'] as Term[],
    },
  },
  { _id: false }
);

const plannedCourseSchema = new Schema(
  {
    course: {
      type: Schema.Types.ObjectId,
      ref: 'Course',
      required: true,
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
    },
    status: {
      type: String,
      enum: ['planned', 'enrolled', 'completed', 'failed'],
      default: 'planned',
    },
    grade: {
      type: String,
    },
    category: {
      type: String,
      enum: ['major_required', 'major_compulsory', 'major_elective', 'general_required', 'general_elective', 'free_elective', 'teaching'],
    },
    // 미이수 표시. 선택 경로 — 기본값 없음, true 일 때만 저장한다
    noCredit: {
      type: Boolean,
    },
  },
  { _id: false }
);

const semesterPlanSchema = new Schema(
  {
    year: {
      type: Number,
      required: true,
    },
    term: {
      type: String,
      enum: ['spring', 'fall'] as Term[],
      required: true,
    },
    courses: [plannedCourseSchema],
  },
  { _id: false }
);

const planSchema = new Schema<IPlanDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, '사용자는 필수입니다.'],
    },
    name: {
      type: String,
      default: '내 수강계획',
      trim: true,
    },
    semesters: [semesterPlanSchema],
    currentSemester: {
      type: currentSemesterSchema,
    },
  },
  {
    timestamps: true,
  }
);

// 인덱스: 사용자당 단일 계획
planSchema.index({ user: 1 }, { unique: true });

// Next.js HMR can retain a compiled model from before these optional paths existed.
// Extend only its in-memory schema; no stored plans are rewritten.
// (그런 모델의 문서는 새 경로의 속성 접근자가 없어, 서비스는 새 경로를 doc.get() · doc.set() 으로 읽고 쓴다.)
const cachedPlan = mongoose.models.Plan;
if (cachedPlan) {
  const semesters = cachedPlan.schema.path('semesters') as Schema.Types.DocumentArray;
  const courses = semesters.schema.path('courses') as Schema.Types.DocumentArray;
  if (!courses.schema.path('departmentId')) {
    courses.schema.add({ departmentId: { type: Schema.Types.ObjectId, ref: 'Department' } });
  }
  if (!courses.schema.path('noCredit')) {
    courses.schema.add({ noCredit: { type: Boolean } });
  }
  if (!cachedPlan.schema.path('currentSemester')) {
    cachedPlan.schema.add({ currentSemester: { type: currentSemesterSchema } });
  }
}

const Plan: Model<IPlanDocument> =
  mongoose.models.Plan || mongoose.model<IPlanDocument>('Plan', planSchema);

export default Plan;

/**
 * GraduationRequirement Model (Single document per user)
 * @api-separable
 * @migration-notes 분리 시 백엔드 프로젝트의 models/GraduationRequirement.ts로 이동
 */

import mongoose, { Schema, Model } from 'mongoose';
import { creditFieldMessages } from '@/lib/creditFieldNames';

export interface IGraduationRequirementDocument extends mongoose.Document {
  user: mongoose.Types.ObjectId;
  majorType: string;

  totalCredits: number;          // 졸업학점 (예: 130)
  generalCredits: number;        // 교양학점 합계 (예: 30)

  primaryMajorCredits: number;          // 주전공 학점 합계 (예: 60)
  primaryMajorRequiredMin: number;      // 주전공 핵심 최소 (예: 24)

  secondaryMajorCredits?: number;       // 복수전공 학점 합계
  secondaryMajorRequiredMin?: number;   // 복수전공 핵심 최소

  minorCredits?: number;                // 부전공 학점 합계
  minorRequiredMin?: number;            // 부전공 핵심 최소
  minorPrimaryMajorMin?: number;        // 부전공 시 주전공 최소

  earnedTotalCredits: number;    // 기이수 졸업학점 (전공+교양+기타 포함 총 이수학점)
  earnedGeneralCredits: number;  // 기이수 교양학점

  earnedPrimaryMajorCredits: number;    // 기이수 주전공 학점
  earnedPrimaryMajorRequiredCredits: number;  // 기이수 주전공 핵심학점

  earnedSecondaryMajorCredits?: number; // 기이수 복수전공 학점
  earnedSecondaryMajorRequiredCredits?: number; // 기이수 복수전공 핵심학점

  earnedMinorCredits?: number;          // 기이수 부전공 학점
  earnedMinorRequiredCredits?: number;  // 기이수 부전공 핵심학점

  priorCutoffYear?: number | null;      // 기이수에 반영된 마지막 학기(연도)
  priorCutoffTerm?: string | null;      // 기이수에 반영된 마지막 학기(학기)

  requirementYear?: number;             // 기준표 연도 (어떤 연도 기준으로 설정했는지)

  createdAt: Date;
  updatedAt: Date;
}

const graduationRequirementSchema = new Schema<IGraduationRequirementDocument>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, '사용자는 필수입니다.'],
      unique: true,
    },
    majorType: {
      type: String,
      enum: ['single', 'double', 'minor'],
      default: 'single',
    },
    totalCredits: {
      type: Number,
      required: [true, creditFieldMessages.required('totalCredits')],
      min: [1, creditFieldMessages.belowMin('totalCredits', 1)],
    },
    generalCredits: {
      type: Number,
      required: [true, creditFieldMessages.required('generalCredits')],
      min: [0, creditFieldMessages.belowMin('generalCredits', 0)],
    },
    primaryMajorCredits: {
      type: Number,
      required: false, // TODO: restore required:true after migration
      min: [0, creditFieldMessages.belowMin('primaryMajorCredits', 0)],
    },
    primaryMajorRequiredMin: {
      type: Number,
      required: false, // TODO: restore required:true after migration
      min: [0, creditFieldMessages.belowMin('primaryMajorRequiredMin', 0)],
    },
    secondaryMajorCredits: {
      type: Number,
      min: [0, creditFieldMessages.belowMin('secondaryMajorCredits', 0)],
    },
    secondaryMajorRequiredMin: {
      type: Number,
      min: [0, creditFieldMessages.belowMin('secondaryMajorRequiredMin', 0)],
    },
    minorCredits: {
      type: Number,
      min: [0, creditFieldMessages.belowMin('minorCredits', 0)],
    },
    minorRequiredMin: {
      type: Number,
      min: [0, creditFieldMessages.belowMin('minorRequiredMin', 0)],
    },
    minorPrimaryMajorMin: {
      type: Number,
      min: [0, creditFieldMessages.belowMin('minorPrimaryMajorMin', 0)],
    },
    earnedTotalCredits: {
      type: Number,
      default: 0,
      min: [0, creditFieldMessages.belowMin('earnedTotalCredits', 0)],
    },
    earnedGeneralCredits: {
      type: Number,
      default: 0,
      min: [0, creditFieldMessages.belowMin('earnedGeneralCredits', 0)],
    },
    earnedPrimaryMajorCredits: {
      type: Number,
      default: 0,
      min: [0, creditFieldMessages.belowMin('earnedPrimaryMajorCredits', 0)],
    },
    earnedPrimaryMajorRequiredCredits: {
      type: Number,
      default: 0,
      min: [0, creditFieldMessages.belowMin('earnedPrimaryMajorRequiredCredits', 0)],
    },
    earnedSecondaryMajorCredits: {
      type: Number,
      default: 0,
      min: [0, creditFieldMessages.belowMin('earnedSecondaryMajorCredits', 0)],
    },
    earnedSecondaryMajorRequiredCredits: {
      type: Number,
      default: 0,
      min: [0, creditFieldMessages.belowMin('earnedSecondaryMajorRequiredCredits', 0)],
    },
    earnedMinorCredits: {
      type: Number,
      default: 0,
      min: [0, creditFieldMessages.belowMin('earnedMinorCredits', 0)],
    },
    earnedMinorRequiredCredits: {
      type: Number,
      default: 0,
      min: [0, creditFieldMessages.belowMin('earnedMinorRequiredCredits', 0)],
    },
    priorCutoffYear: {
      type: Number,
      default: null,
    },
    priorCutoffTerm: {
      type: String,
      enum: {
        values: ['spring', 'fall', null],
        message: '기이수 반영 학기는 spring 또는 fall이어야 합니다.',
      },
      default: null,
    },
    requirementYear: {
      type: Number,
    },
  },
  {
    timestamps: true,
  }
);

const GraduationRequirement: Model<IGraduationRequirementDocument> =
  mongoose.models.GraduationRequirement || mongoose.model<IGraduationRequirementDocument>('GraduationRequirement', graduationRequirementSchema);

export default GraduationRequirement;

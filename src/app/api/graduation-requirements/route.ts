/**
 * @api-separable
 * @endpoint GET /api/graduation-requirements - 졸업요건 조회
 * @endpoint PUT /api/graduation-requirements - 졸업요건 생성/수정 (upsert)
 * @service graduationRequirementService.findByUser, graduationRequirementService.upsert
 * @migration-notes Express 변환 시: app.get('/api/graduation-requirements', ...), app.put('/api/graduation-requirements', ...)
 */

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { graduationRequirementService } from '@/services';
import { validatePriorCredits } from '@/lib/priorCredits';
import { creditFieldMessages, creditSumOverTotalMessage } from '@/lib/creditFieldNames';
import type { MajorType } from '@/types';
import { z } from 'zod';
import * as Sentry from '@sentry/nextjs';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: '로그인이 필요합니다.' },
        { status: 401 }
      );
    }

    const requirement = await graduationRequirementService.findByUser(session.user.id);

    return NextResponse.json({
      success: true,
      data: requirement,
    });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { success: false, error: '졸업요건을 불러오는데 실패했습니다.' },
      { status: 500 }
    );
  }
}

const upsertSchema = z.object({
  majorType: z.enum(['single', 'double', 'minor']),

  totalCredits: z.number({ error: creditFieldMessages.notNumber('totalCredits') }).min(1, creditFieldMessages.belowMin('totalCredits', 1)),
  generalCredits: z.number({ error: creditFieldMessages.notNumber('generalCredits') }).min(0, creditFieldMessages.belowMin('generalCredits', 0)),

  primaryMajorCredits: z.number({ error: creditFieldMessages.notNumber('primaryMajorCredits') }).min(0, creditFieldMessages.belowMin('primaryMajorCredits', 0)),
  primaryMajorRequiredMin: z.number({ error: creditFieldMessages.notNumber('primaryMajorRequiredMin') }).min(0, creditFieldMessages.belowMin('primaryMajorRequiredMin', 0)),

  secondaryMajorCredits: z.number({ error: creditFieldMessages.notNumber('secondaryMajorCredits') }).min(0, creditFieldMessages.belowMin('secondaryMajorCredits', 0)).optional(),
  secondaryMajorRequiredMin: z.number({ error: creditFieldMessages.notNumber('secondaryMajorRequiredMin') }).min(0, creditFieldMessages.belowMin('secondaryMajorRequiredMin', 0)).optional(),

  minorCredits: z.number({ error: creditFieldMessages.notNumber('minorCredits') }).min(0, creditFieldMessages.belowMin('minorCredits', 0)).optional(),
  minorRequiredMin: z.number({ error: creditFieldMessages.notNumber('minorRequiredMin') }).min(0, creditFieldMessages.belowMin('minorRequiredMin', 0)).optional(),
  minorPrimaryMajorMin: z.number({ error: creditFieldMessages.notNumber('minorPrimaryMajorMin') }).min(0, creditFieldMessages.belowMin('minorPrimaryMajorMin', 0)).optional(),

  earnedTotalCredits: z.number({ error: creditFieldMessages.notNumber('earnedTotalCredits') }).min(0, creditFieldMessages.belowMin('earnedTotalCredits', 0)),
  earnedGeneralCredits: z.number({ error: creditFieldMessages.notNumber('earnedGeneralCredits') }).min(0, creditFieldMessages.belowMin('earnedGeneralCredits', 0)),
  earnedPrimaryMajorCredits: z.number({ error: creditFieldMessages.notNumber('earnedPrimaryMajorCredits') }).min(0, creditFieldMessages.belowMin('earnedPrimaryMajorCredits', 0)),
  earnedPrimaryMajorRequiredCredits: z.number({ error: creditFieldMessages.notNumber('earnedPrimaryMajorRequiredCredits') }).min(0, creditFieldMessages.belowMin('earnedPrimaryMajorRequiredCredits', 0)),
  earnedSecondaryMajorCredits: z.number({ error: creditFieldMessages.notNumber('earnedSecondaryMajorCredits') }).min(0, creditFieldMessages.belowMin('earnedSecondaryMajorCredits', 0)).optional(),
  earnedSecondaryMajorRequiredCredits: z.number({ error: creditFieldMessages.notNumber('earnedSecondaryMajorRequiredCredits') }).min(0, creditFieldMessages.belowMin('earnedSecondaryMajorRequiredCredits', 0)).optional(),
  earnedMinorCredits: z.number({ error: creditFieldMessages.notNumber('earnedMinorCredits') }).min(0, creditFieldMessages.belowMin('earnedMinorCredits', 0)).optional(),
  earnedMinorRequiredCredits: z.number({ error: creditFieldMessages.notNumber('earnedMinorRequiredCredits') }).min(0, creditFieldMessages.belowMin('earnedMinorRequiredCredits', 0)).optional(),

  // 학기 year는 학년(1~5) 표기가 기본이지만 과거 데이터의 달력 연도도 허용
  priorCutoffYear: z.number().int().min(1).max(2100).nullable().optional(),
  priorCutoffTerm: z.enum(['spring', 'fall']).nullable().optional(),

  requirementYear: z.number().min(2020).max(2100).optional(),
})
.refine(data => {
  // 기이수 반영 기준 학기는 연도/학기 둘 다 있거나 둘 다 없어야 함
  return (data.priorCutoffYear == null) === (data.priorCutoffTerm == null);
}, { message: '기이수 반영 기준 학기의 연도와 학기를 모두 지정해야 합니다.' })
.refine(data => {
  if (data.majorType === 'double') {
    return data.secondaryMajorCredits !== undefined && data.secondaryMajorRequiredMin !== undefined;
  }
  return true;
}, { message: creditFieldMessages.missing(['secondaryMajorCredits', 'secondaryMajorRequiredMin']) })
.refine(data => {
  if (data.majorType === 'minor') {
    return data.minorCredits !== undefined && data.minorRequiredMin !== undefined && data.minorPrimaryMajorMin !== undefined;
  }
  return true;
}, { message: creditFieldMessages.missing(['minorCredits', 'minorRequiredMin', 'minorPrimaryMajorMin']) })
.refine(data => {
  const secondary = data.majorType === 'double' ? (data.secondaryMajorCredits ?? 0) : 0;
  const minor = data.majorType === 'minor' ? (data.minorCredits ?? 0) : 0;
  return data.primaryMajorCredits + secondary + minor + data.generalCredits <= data.totalCredits;
}, { error: (issue) => `${creditSumOverTotalMessage((issue.input as { majorType: MajorType }).majorType)}.` })
.superRefine((data, ctx) => {
  // 기이수 필드 간 정합성 (총 >= 트랙 합계, 핵심 <= 전공)
  for (const message of Object.values(validatePriorCredits(data))) {
    ctx.addIssue({ code: 'custom', message });
  }
});

export async function PUT(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: '로그인이 필요합니다.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const validatedData = upsertSchema.parse(body);

    const requirement = await graduationRequirementService.upsert(session.user.id, validatedData);

    return NextResponse.json({
      success: true,
      data: requirement,
      message: '졸업요건이 저장되었습니다.',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0].message },
        { status: 400 }
      );
    }
    Sentry.captureException(error);
    return NextResponse.json(
      { success: false, error: '졸업요건 저장에 실패했습니다.' },
      { status: 500 }
    );
  }
}

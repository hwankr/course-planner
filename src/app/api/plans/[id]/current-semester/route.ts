/**
 * @api-separable
 * @endpoint PATCH /api/plans/:id/current-semester - 수강 중인 학기 저장 (모든 과목 상태를 다시 계산)
 * @service planService.setCurrentSemester
 * @migration-notes Express 변환 시: app.patch('/api/plans/:id/current-semester', ...)
 */

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { planService } from '@/services';
import { PlanInputError } from '@/services/plan.service';
import { z } from 'zod';
import { isValidObjectId, invalidIdResponse } from '@/lib/validation';
import * as Sentry from '@sentry/nextjs';

interface RouteParams {
  params: Promise<{ id: string }>;
}

const INVALID_CURRENT_SEMESTER = '수강 중인 학기가 올바르지 않습니다.';

// 본문 = CurrentSemester: { kind: 'semester', year: 1–6, term } 또는 { kind: 'done' }
const currentSemesterSchema = z.discriminatedUnion(
  'kind',
  [
    z.object({
      kind: z.literal('semester'),
      year: z.number(INVALID_CURRENT_SEMESTER).int(INVALID_CURRENT_SEMESTER).min(1, INVALID_CURRENT_SEMESTER).max(6, INVALID_CURRENT_SEMESTER),
      term: z.enum(['spring', 'fall'], INVALID_CURRENT_SEMESTER),
    }),
    z.object({ kind: z.literal('done') }),
  ],
  INVALID_CURRENT_SEMESTER
);

export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: '로그인이 필요합니다.' },
        { status: 401 }
      );
    }

    const { id } = await params;
    if (!isValidObjectId(id)) return invalidIdResponse('계획 ID');

    // Ownership check: fetch plan first
    const existingPlan = await planService.findById(id);
    if (!existingPlan) {
      return NextResponse.json(
        { success: false, error: '계획을 찾을 수 없습니다.' },
        { status: 404 }
      );
    }
    if (existingPlan.user.toString() !== session.user.id) {
      return NextResponse.json(
        { success: false, error: '접근 권한이 없습니다.' },
        { status: 403 }
      );
    }

    // JSON 이 아닌 본문도 잘못된 값(400)으로 다룬다
    const body: unknown = await request.json().catch(() => undefined);
    const currentSemester = currentSemesterSchema.parse(body);

    const updatedPlan = await planService.setCurrentSemester(id, currentSemester);
    if (!updatedPlan) {
      return NextResponse.json(
        { success: false, error: '계획을 찾을 수 없습니다.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: updatedPlan,
      message: '수강 중인 학기가 저장되었습니다.',
    });
  } catch (error) {
    if (error instanceof PlanInputError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0]?.message || INVALID_CURRENT_SEMESTER },
        { status: 400 }
      );
    }
    Sentry.captureException(error);
    return NextResponse.json(
      { success: false, error: '수강 중인 학기를 저장하지 못했습니다.' },
      { status: 500 }
    );
  }
}

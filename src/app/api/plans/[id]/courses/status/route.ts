/**
 * @api-separable
 * @endpoint PATCH /api/plans/:id/courses/status - 과목 상태 업데이트
 * @service planService.updateCourseStatus
 * @migration-notes Express 변환 시: app.patch('/api/plans/:id/courses/status', ...)
 */

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { planService } from '@/services';
import { PlanInputError } from '@/services/plan.service';
import { z } from 'zod';
import { isValidObjectId, invalidIdResponse } from '@/lib/validation';
import { GRADES, GRADE_INVALID } from '@/lib/grades';
import * as Sentry from '@sentry/nextjs';

interface RouteParams {
  params: Promise<{ id: string }>;
}

const updateStatusSchema = z.object({
  year: z.number().min(1).max(6),
  term: z.enum(['spring', 'fall']),
  courseId: z.string().min(1),
  status: z.enum(['planned', 'enrolled', 'completed', 'failed']),
  // 성적: 없음 = 그대로, null = 지움. 상태와 맞는지는 서비스가 본다
  grade: z.enum(GRADES, GRADE_INVALID).nullable().optional(),
});

export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: '로그인이 필요해요.' },
        { status: 401 }
      );
    }

    const { id } = await params;
    if (!isValidObjectId(id)) return invalidIdResponse('계획 ID');

    // Ownership check: fetch plan first
    const existingPlan = await planService.findById(id);
    if (!existingPlan) {
      return NextResponse.json(
        { success: false, error: '계획을 찾을 수 없어요.' },
        { status: 404 }
      );
    }
    if (existingPlan.user.toString() !== session.user.id) {
      return NextResponse.json(
        { success: false, error: '접근 권한이 없어요.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { year, term, courseId, status, grade } = updateStatusSchema.parse(body);
    if (!isValidObjectId(courseId)) return invalidIdResponse('과목 ID');

    const updatedPlan = await planService.updateCourseStatus(
      id, year, term, courseId, status, grade
    );

    if (!updatedPlan) {
      return NextResponse.json(
        { success: false, error: '과목 상태 업데이트에 실패했어요.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      data: updatedPlan,
      message: '과목 상태가 업데이트됐어요.',
    });
  } catch (error) {
    // 수강 중인 학기가 정해진 계획에서 규칙 밖의 상태 변경 (지난 학기 과목의 이수 ↔ 미이수만 받는다)
    if (error instanceof PlanInputError) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: error.issues[0].message },
        { status: 400 }
      );
    }
    Sentry.captureException(error);
    return NextResponse.json(
      { success: false, error: '과목 상태 업데이트에 실패했어요.' },
      { status: 500 }
    );
  }
}

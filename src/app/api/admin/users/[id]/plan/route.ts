/**
 * @api-separable
 * @endpoint GET /api/admin/users/:id/plan - 사용자 수강계획 조회 (관리자, 과목 성적 · 수강중 · 예정 과목의 미이수 표시 제외)
 * @service planService.findByUserForAdmin
 * @migration-notes Express 변환 시: app.get('/api/admin/users/:id/plan', ...)
 */

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { isActiveAdminSession } from '@/lib/auth/admin-session';
import { planService } from '@/services/plan.service';
import { isValidObjectId, invalidIdResponse } from '@/lib/validation';
import * as Sentry from '@sentry/nextjs';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const session = await getServerSession(authOptions);
    if (!session || !(await isActiveAdminSession(session))) {
      return NextResponse.json(
        { success: false, error: '관리자 권한이 필요합니다.' },
        { status: 403 }
      );
    }

    const { id } = await params;

    if (!isValidObjectId(id)) {
      return invalidIdResponse('사용자 ID');
    }

    const plan = await planService.findByUserForAdmin(id);

    return NextResponse.json({ success: true, data: plan });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { success: false, error: '수강계획을 불러오는데 실패했습니다.' },
      { status: 500 }
    );
  }
}

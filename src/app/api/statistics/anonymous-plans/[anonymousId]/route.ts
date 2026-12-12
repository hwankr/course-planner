/**
 * @api-separable
 * @endpoint GET /api/statistics/anonymous-plans/:anonymousId
 * @service statisticsService.getAnonymousPlanDetail
 * @access authenticated
 * @migration-notes Express 변환 시: 인증 미들웨어 필수, 학과는 토큰의 department 를 쓴다 (departmentId query param 없음)
 */

import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { statisticsService } from '@/services';
import * as Sentry from '@sentry/nextjs';

interface RouteParams {
  params: Promise<{ anonymousId: string }>;
}

export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const session = await getServerSession(authOptions);
    if (!session) {
      return NextResponse.json(
        { success: false, error: '로그인이 필요해요.' },
        { status: 401 }
      );
    }

    // 같은 학과 회원만 본다 — 학과는 세션의 값만 쓴다
    const departmentId = session.user.department;

    if (!departmentId) {
      return NextResponse.json(
        {
          success: false,
          error: '학과를 설정해주세요.',
          code: 'DEPARTMENT_NOT_SET',
          redirectTo: '/profile',
        },
        { status: 400 }
      );
    }

    const { anonymousId } = await params;
    const detail = await statisticsService.getAnonymousPlanDetail(
      anonymousId,
      departmentId
    );

    if (!detail) {
      return NextResponse.json(
        { success: false, error: '해당 계획을 찾을 수 없어요.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: detail });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { success: false, error: '계획을 불러오는데 실패했어요.' },
      { status: 500 }
    );
  }
}

/**
 * @api-separable
 * @endpoint POST /api/onboarding/complete
 * @service onboardingService.completeOnboarding
 * @migration-notes Express 변환 시: app.post('/api/onboarding/complete', ...)
 */

import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth/options';
import { onboardingService } from '@/services/onboarding.service';
import { validatePriorCredits } from '@/lib/priorCredits';
import { creditFieldMessages } from '@/lib/creditFieldNames';
import { z } from 'zod';
import * as Sentry from '@sentry/nextjs';

const INVALID_CURRENT_SEMESTER = '수강 중인 학기가 올바르지 않습니다.';

// 수강 중인 학기 (선택): { kind: 'semester', year: 1–6, term } 또는 { kind: 'done' }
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

const completeOnboardingSchema = z.object({
  departmentId: z.string().min(1, '학과를 선택해주세요.'),
  majorType: z.enum(['single', 'double', 'minor']).default('single'),
  secondaryDepartmentId: z.string().optional(),
  enrollmentYear: z.number({ error: '입학연도을 숫자로 입력해주세요.' }).int('입학연도은 정수로 입력해주세요.').min(2000, '입학연도은 2000 이상이어야 합니다.').max(2100, '연도는 2100 이하여야 합니다.'),
  graduationRequirements: z.object({
    majorType: z.enum(['single', 'double', 'minor']),
    totalCredits: z.number({ error: creditFieldMessages.notNumber('totalCredits') }).int(creditFieldMessages.notInteger('totalCredits')).min(1, creditFieldMessages.belowMin('totalCredits', 1)),
    generalCredits: z.number({ error: creditFieldMessages.notNumber('generalCredits') }).int(creditFieldMessages.notInteger('generalCredits')).min(0, creditFieldMessages.belowMin('generalCredits', 0)),

    primaryMajorCredits: z.number({ error: creditFieldMessages.notNumber('primaryMajorCredits') }).int(creditFieldMessages.notInteger('primaryMajorCredits')).min(0, creditFieldMessages.belowMin('primaryMajorCredits', 0)),
    primaryMajorRequiredMin: z.number({ error: creditFieldMessages.notNumber('primaryMajorRequiredMin') }).int(creditFieldMessages.notInteger('primaryMajorRequiredMin')).min(0, creditFieldMessages.belowMin('primaryMajorRequiredMin', 0)),

    secondaryMajorCredits: z.number({ error: creditFieldMessages.notNumber('secondaryMajorCredits') }).int(creditFieldMessages.notInteger('secondaryMajorCredits')).min(0, creditFieldMessages.belowMin('secondaryMajorCredits', 0)).optional(),
    secondaryMajorRequiredMin: z.number({ error: creditFieldMessages.notNumber('secondaryMajorRequiredMin') }).int(creditFieldMessages.notInteger('secondaryMajorRequiredMin')).min(0, creditFieldMessages.belowMin('secondaryMajorRequiredMin', 0)).optional(),

    minorCredits: z.number({ error: creditFieldMessages.notNumber('minorCredits') }).int(creditFieldMessages.notInteger('minorCredits')).min(0, creditFieldMessages.belowMin('minorCredits', 0)).optional(),
    minorRequiredMin: z.number({ error: creditFieldMessages.notNumber('minorRequiredMin') }).int(creditFieldMessages.notInteger('minorRequiredMin')).min(0, creditFieldMessages.belowMin('minorRequiredMin', 0)).optional(),
    minorPrimaryMajorMin: z.number({ error: creditFieldMessages.notNumber('minorPrimaryMajorMin') }).int(creditFieldMessages.notInteger('minorPrimaryMajorMin')).min(0, creditFieldMessages.belowMin('minorPrimaryMajorMin', 0)).optional(),

    earnedTotalCredits: z.number({ error: creditFieldMessages.notNumber('earnedTotalCredits') }).int(creditFieldMessages.notInteger('earnedTotalCredits')).min(0, creditFieldMessages.belowMin('earnedTotalCredits', 0)),
    earnedGeneralCredits: z.number({ error: creditFieldMessages.notNumber('earnedGeneralCredits') }).int(creditFieldMessages.notInteger('earnedGeneralCredits')).min(0, creditFieldMessages.belowMin('earnedGeneralCredits', 0)),
    earnedPrimaryMajorCredits: z.number({ error: creditFieldMessages.notNumber('earnedPrimaryMajorCredits') }).int(creditFieldMessages.notInteger('earnedPrimaryMajorCredits')).min(0, creditFieldMessages.belowMin('earnedPrimaryMajorCredits', 0)),
    earnedPrimaryMajorRequiredCredits: z.number({ error: creditFieldMessages.notNumber('earnedPrimaryMajorRequiredCredits') }).int(creditFieldMessages.notInteger('earnedPrimaryMajorRequiredCredits')).min(0, creditFieldMessages.belowMin('earnedPrimaryMajorRequiredCredits', 0)),
    earnedSecondaryMajorCredits: z.number({ error: creditFieldMessages.notNumber('earnedSecondaryMajorCredits') }).int(creditFieldMessages.notInteger('earnedSecondaryMajorCredits')).min(0, creditFieldMessages.belowMin('earnedSecondaryMajorCredits', 0)).optional(),
    earnedSecondaryMajorRequiredCredits: z.number({ error: creditFieldMessages.notNumber('earnedSecondaryMajorRequiredCredits') }).int(creditFieldMessages.notInteger('earnedSecondaryMajorRequiredCredits')).min(0, creditFieldMessages.belowMin('earnedSecondaryMajorRequiredCredits', 0)).optional(),
    earnedMinorCredits: z.number({ error: creditFieldMessages.notNumber('earnedMinorCredits') }).int(creditFieldMessages.notInteger('earnedMinorCredits')).min(0, creditFieldMessages.belowMin('earnedMinorCredits', 0)).optional(),
    earnedMinorRequiredCredits: z.number({ error: creditFieldMessages.notNumber('earnedMinorRequiredCredits') }).int(creditFieldMessages.notInteger('earnedMinorRequiredCredits')).min(0, creditFieldMessages.belowMin('earnedMinorRequiredCredits', 0)).optional(),
    requirementYear: z.number({ error: '기준 연도을 숫자로 입력해주세요.' }).int('기준 연도은 정수로 입력해주세요.').min(2020, '기준 연도은 2020 이상이어야 합니다.').max(2100, '연도는 2100 이하여야 합니다.').optional(),
  }).superRefine((data, ctx) => {
    // 기이수 필드 간 정합성 (총 >= 트랙 합계, 핵심 <= 전공)
    for (const message of Object.values(validatePriorCredits(data))) {
      ctx.addIssue({ code: 'custom', message });
    }
  }),
  currentSemester: currentSemesterSchema.optional(),
})
.refine(data => {
  if (data.majorType !== 'single' && !data.secondaryDepartmentId) {
    return false;
  }
  return true;
}, { message: '복수전공/부전공 학과를 선택해주세요.' });

export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return Response.json(
        { success: false, error: '로그인이 필요합니다.' },
        { status: 401 }
      );
    }

    const body = await request.json();
    const parsed = completeOnboardingSchema.safeParse(body);

    if (!parsed.success) {
      return Response.json(
        { success: false, error: parsed.error.issues[0]?.message || '입력값이 올바르지 않습니다.' },
        { status: 400 }
      );
    }

    const result = await onboardingService.completeOnboarding(
      session.user.id,
      parsed.data
    );

    return Response.json({ success: true, data: result });
  } catch (error) {
    Sentry.captureException(error);
    return Response.json(
      { success: false, error: '온보딩 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

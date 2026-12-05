/**
 * Onboarding Service
 * @api-separable
 * @migration-notes 분리 시 백엔드로 이동. HTTP 의존성 없음.
 */

import { connectDB } from '@/lib/db/mongoose';
import { userService, graduationRequirementService, planService } from '@/services';
import type { CurrentSemester, GraduationRequirementInput, MajorType } from '@/types';

interface CompleteOnboardingInput {
  departmentId: string;
  majorType: MajorType;
  secondaryDepartmentId?: string;
  enrollmentYear: number;
  graduationRequirements: GraduationRequirementInput;
  /** 수강 중인 학기 (선택). 있으면 그 사용자의 계획(없으면 만든다)에 저장한다 */
  currentSemester?: CurrentSemester;
}

async function completeOnboarding(userId: string, input: CompleteOnboardingInput) {
  await connectDB();

  // 수강 중인 학기: 온보딩 완료로 표시하기 전에 저장해, 실패하면 온보딩을 다시 시도할 수 있게 한다.
  // 여러 번 해도 결과가 같다(같은 값으로 다시 계산해도 상태가 그대로다).
  if (input.currentSemester) {
    const plan = await planService.findOrCreateByUser(userId);
    const saved = await planService.setCurrentSemester(plan._id.toString(), input.currentSemester);
    if (!saved) {
      throw new Error('수강계획을 찾을 수 없습니다.');
    }
  }

  // Update user: department, enrollmentYear, onboardingCompleted
  const updatedUser = await userService.update(userId, {
    department: input.departmentId,
    majorType: input.majorType,
    secondaryDepartment: input.secondaryDepartmentId,
    enrollmentYear: input.enrollmentYear,
    onboardingCompleted: true,
  });

  if (!updatedUser) {
    throw new Error('사용자를 찾을 수 없습니다.');
  }

  // Upsert graduation requirements
  const gradReq = await graduationRequirementService.upsert(userId, input.graduationRequirements);

  return { user: updatedUser, graduationRequirement: gradReq };
}

export const onboardingService = {
  completeOnboarding,
};

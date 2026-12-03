import type { MajorType } from '@/types';

/** 학과 기준표 응답 (칸 이름 → 값). 기준표에 값이 없는 칸은 null 이다 */
export type RequirementTableValues = Record<string, number | null | undefined>;

interface ProfileSyncInput {
  /** 지금 저장된 졸업 요건 */
  current: { majorType?: string | null };
  /** 프로필의 새 전공 유형 */
  majorType: MajorType;
  /** 두 번째 학과가 바뀌었는지 */
  changedSecondary: boolean;
  /** 새 주전공 기준 (새 학과 · 새 전공 유형) */
  defaults: RequirementTableValues | null | undefined;
  /** 이전 주전공 기준 (이전 학과 · 요건에 저장돼 있던 전공 유형) */
  oldDefaults: RequirementTableValues | null | undefined;
  /** 두 번째 학과의 기준 (단일전공이거나 두 번째 학과가 없으면 null) */
  secondary: RequirementTableValues | null | undefined;
}

/**
 * 프로필의 전공 유형 · 학과가 바뀌었을 때 졸업 요건에 반영할 값. 회원(서버)과 비회원(브라우저 저장)이 같은 규칙을 쓴다.
 * - 전공 유형은 프로필을 따른다.
 * - 주전공 기준(전공학점 · 전공핵심)은 이전 기본값 그대로였던 칸만 새 기본값으로 바꾼다. 직접 고친 값은 둔다.
 * - 두 번째 전공 기준은 전공 유형이나 두 번째 학과가 바뀌었거나 아직 값이 없는 칸만 기준표 값으로 채운다.
 * - 기준표에 값이 없는 칸(null)과 기이수 학점, 그 밖의 기준은 건드리지 않는다.
 */
export function buildProfileSyncUpdates({
  current,
  majorType,
  changedSecondary,
  defaults,
  oldDefaults,
  secondary,
}: ProfileSyncInput): Record<string, unknown> {
  const stored = current as Record<string, unknown>;
  const updates: Record<string, unknown> = { majorType };
  if (defaults && 'primaryMajorCredits' in defaults) {
    for (const key of ['primaryMajorCredits', 'primaryMajorRequiredMin'] as const) {
      const oldValue = oldDefaults && 'primaryMajorCredits' in oldDefaults ? oldDefaults[key] : undefined;
      if (stored[key] === oldValue && defaults[key] != null) updates[key] = defaults[key];
    }
  }
  if (secondary) {
    for (const [key, value] of Object.entries(secondary)) {
      if (value != null && (current.majorType !== majorType || changedSecondary || stored[key] == null)) updates[key] = value;
    }
  }
  return updates;
}

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCreateCourse } from '@/hooks/useCourses';
import { Button, Input, Notice, Select } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { RequirementCategory, Semester } from '@/types';
import { PlannerDialog, PlannerDialogBody, PlannerDialogFooter, PlannerDialogHeader, focusSelector } from './PlannerDialog';

interface CustomCourseFormProps {
  onClose: () => void;
  departmentId?: string;
  availableCategories?: RequirementCategory[];
  focusedSemester?: { year: number; term: string } | null;
  onClickAdd?: (courseId: string, courseData: { code: string; name: string; credits: number; category?: RequirementCategory; departmentId?: string }) => void;
}

const categoryLabels: Record<RequirementCategory, string> = {
  major_required: '전공핵심',
  major_compulsory: '전공필수',
  major_elective: '전공선택',
  general_required: '교양필수',
  general_elective: '교양선택',
  teaching: '교직',
  free_elective: '자유선택',
};

export function CustomCourseForm({ onClose, departmentId, availableCategories, focusedSemester, onClickAdd }: CustomCourseFormProps) {
  const createCourse = useCreateCourse();

  const [formData, setFormData] = useState({
    name: '',
    credits: 3,
    category: '' as RequirementCategory | '',
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    const numericFields = ['credits'];
    setFormData((prev) => ({
      ...prev,
      [name]: numericFields.includes(name)
        ? (value ? parseInt(value, 10) : '')
        : value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!departmentId || !formData.category || !focusedSemester) return;

    // Auto-generate code from name + timestamp
    const autoCode = `CUS-${Date.now().toString(36).toUpperCase()}`;
    const credits = formData.credits as number;
    const category = formData.category as RequirementCategory;

    try {
      const course = await createCourse.mutateAsync({
        name: formData.name,
        code: autoCode,
        credits,
        department: departmentId,
        semesters: ['spring', 'fall'] as Semester[],
        category,
      });

      // Auto-add to focused semester if available
      if (focusedSemester && onClickAdd) {
        onClickAdd(String(course._id), {
          code: autoCode,
          name: formData.name,
          credits,
          category,
          departmentId,
        });
      }

      onClose();
    } catch {
      // Error is handled by mutation state (createCourse.isError)
    }
  };

  // 포커스 관리(첫 포커스 · Tab 순환 · Escape · 닫힌 뒤 복귀)는 PlannerDialog 가 맡는다.
  // 수강 계획 모바일 과목 시트 안에서도 열린다(PlannerDialog 는 body 로 포털되고, 시트의 포커스 트랩은 위에 뜬 모달을 알아본다).
  // 연 버튼을 쓸 수 없을 때(화면을 돌려 과목 리스트 자리가 바뀜): 지금 보이는 '커스텀 과목 만들기' → 모바일 '과목 추가'
  return (
    <PlannerDialog
      onClose={onClose}
      labelledBy="custom-course-title"
      describedBy="custom-course-desc"
      fallbackFocus={[focusSelector('custom-course'), focusSelector('semester-add-course')]}
    >
      <PlannerDialogHeader
        id="custom-course-title"
        title="커스텀 과목 만들기"
        description="목록에 없는 과목을 직접 만들어 계획에 넣어요."
        descriptionId="custom-course-desc"
      />
      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <PlannerDialogBody className="flex flex-col gap-4">
          <Input
            label="과목명"
            name="name"
            value={formData.name}
            onChange={handleChange}
            placeholder="예: 데이터베이스"
            required
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="학점"
              name="credits"
              type="number"
              inputMode="numeric"
              value={formData.credits}
              onChange={handleChange}
              min={1}
              max={12}
              required
            />

            <Select
              id="custom-course-category"
              label="이수구분"
              name="category"
              value={formData.category}
              onChange={handleChange}
              required
              className={cn(!formData.category && 'text-ink-2')}
            >
              <option value="">선택하세요</option>
              {(availableCategories
                ? availableCategories.map(cat => [cat, categoryLabels[cat]] as [RequirementCategory, string])
                : (Object.entries(categoryLabels) as [RequirementCategory, string][])
              ).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>

          {focusedSemester ? (
            <p className="m-0 text-[13px] leading-[18px] text-ink-2">
              <span className="font-bold text-accent">{focusedSemester.year}학년 {focusedSemester.term === 'spring' ? '1학기' : '2학기'}</span>에 바로 추가돼요.
            </p>
          ) : (
            <Notice tone="negative">학기를 먼저 고르면 그 학기에 바로 추가돼요.</Notice>
          )}

          {!departmentId && (
            <Notice tone="negative">
              학과를 먼저 설정해주세요.{' '}
              <Link href="/profile" className="font-semibold text-accent underline-offset-2 hover:text-accent-hover hover:underline">
                프로필 설정
              </Link>
            </Notice>
          )}

          {createCourse.isError && (
            <Notice tone="negative" role="alert">
              {createCourse.error?.message || '과목 생성에 실패했습니다.'}
            </Notice>
          )}
        </PlannerDialogBody>

        <PlannerDialogFooter>
          <Button type="button" variant="outline" size="lg" onClick={onClose}>
            취소
          </Button>
          <Button
            type="submit"
            size="lg"
            disabled={createCourse.isPending || !departmentId || !formData.category || !focusedSemester}
            className="min-w-[112px]"
          >
            {createCourse.isPending ? '추가 중...' : '추가'}
          </Button>
        </PlannerDialogFooter>
      </form>
    </PlannerDialog>
  );
}

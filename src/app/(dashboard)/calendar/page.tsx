'use client';

import { useState, useMemo, useRef } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  useAcademicEvents,
  useCreateAcademicEvent,
  useUpdateAcademicEvent,
  useDeleteAcademicEvent,
} from '@/hooks/useAcademicEvents';
import { useToastStore } from '@/stores/toastStore';
import { Button, HIT_AREA_44_MOBILE, Notice, PageHeader } from '@/components/ui';
import { ConfirmDialog } from '@/components/features/PlannerDialog';
import { useLayoutTwinFocus } from '@/components/features/useLayoutTwinFocus';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import type { AcademicEventCategory, CreateAcademicEventInput } from '@/types';
import {
  EventFormDialog,
  findEventFormProblems,
  type EventDateBadInput,
  type EventFormData,
  type EventFormError,
} from './_components/EventFormDialog';
import { CategoryFilter, CategoryTag, CATEGORY_LOOK, categoryLabels } from './_components/CalendarCategory';

// v2 학사 일정 (Calendar.dc.html ≥768 · MobileCalendar.dc.html <768).
// 데스크톱: 머리(제목·설명 + 분류 배지 필터) → 월간 달력 패널 | 선택한 날 · 이번 달 일정 패널.
// 모바일: 분류 필터 + '오늘' 줄 → 달력 패널(46px 날짜 칸 + 6px 분류 점) → 선택한 날 → 이번 달 일정.
// 배치는 CSS 로만 바꾼다 — 상태(보는 달 · 선택한 날 · 필터 · 열린 대화상자)는 이 화면 한 곳에 있다.

// Unified display type for both DB events and holidays
interface CalendarEvent {
  _id: string;
  title: string;
  description?: string;
  startDate: string;
  endDate?: string;
  category: AcademicEventCategory;
  color?: string;
  isHoliday: boolean;
  isSystemHoliday?: boolean; // true for auto-generated Korean holidays
}

interface CalendarCell {
  date: Date;
  inMonth: boolean;
}

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

// Helper functions
const getDaysInMonth = (year: number, month: number) => {
  return new Date(year, month + 1, 0).getDate();
};

const getFirstDayOfMonth = (year: number, month: number) => {
  return new Date(year, month, 1).getDay();
};

/** "10.05" 형식 (디자인: 월은 그대로, 일은 두 자리) */
const formatShortDate = (date: Date | string) => {
  const d = typeof date === 'string' ? new Date(date) : date;
  return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`;
};

const formatDateRange = (startDate: string, endDate?: string) => {
  if (!endDate) return formatShortDate(startDate);
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (start.toDateString() === end.toDateString()) return formatShortDate(start);
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
};

/** 로컬 타임존 기준 YYYY-MM-DD 키 반환 (toISOString은 UTC라 KST에서 하루 밀림 방지) */
const toDateKey = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const isSameDay = (date1: Date, date2: Date) => {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  );
};

/** 날짜가 일정의 [시작, 종료] 구간 안에 있는지 (장기 일정의 중간 날짜 포함) */
const isEventOnDate = (event: CalendarEvent, date: Date) => {
  const key = toDateKey(date);
  const startKey = toDateKey(new Date(event.startDate));
  const endKey = event.endDate ? toDateKey(new Date(event.endDate)) : startKey;
  return startKey <= key && key <= endKey;
};

const getDiffDays = (event: CalendarEvent) => {
  const start = new Date(event.startDate);
  const end = event.endDate ? new Date(event.endDate) : start;
  return Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
};

/** 보고 있는 달이 속한 학기 (3–8월 1학기, 9–2월 2학기) */
const getSemesterLabel = (year: number, month: number) => {
  const m = month + 1;
  if (m >= 3 && m <= 8) return `${year}학년도 1학기`;
  if (m >= 9) return `${year}학년도 2학기`;
  return `${year - 1}학년도 2학기`;
};

const EMPTY_FORM: EventFormData = {
  title: '',
  description: '',
  startDate: '',
  endDate: '',
  category: 'academic',
  isHoliday: false,
};

// 대화상자가 닫힌 뒤 연 버튼을 쓸 수 없을 때(수정·삭제로 일정 행이 접힘 등) 포커스를 돌려줄 대상
const FOCUS_ADD_ON_DATE = '[data-calendar-focus="add-on-date"]';
const FOCUS_CREATE = '[data-calendar-focus="create"]';
const focusDate = (date: Date | null) => (date ? [`[data-calendar-date="${toDateKey(date)}"]`] : []);
const focusEvent = (id: string) => `[data-calendar-event="${CSS.escape(id)}"]`;

/** 패널: 흰 바탕 · 1px Line · 둥글기 16 (모바일 여백 14/16/4, 데스크톱 20/20/8) */
const PANEL = 'flex min-w-0 flex-col rounded-2xl border border-line bg-surface';
const SIDE_PANEL = cn(PANEL, 'px-4 pt-3.5 pb-1 md:px-5 md:pt-5 md:pb-2');
const SIDE_TITLE = 'm-0 text-[16px] leading-6 font-bold text-ink md:text-[17px] md:tracking-[-0.02em]';
const EMPTY_ROW =
  'm-0 flex min-h-11 items-center border-t border-line text-[14px] leading-5 text-ink-2 md:min-h-0 md:py-3.5';

export default function CalendarPage() {
  const today = new Date();
  const [currentDate, setCurrentDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  // 열린 일정 폼의 번호 (닫혀 있으면 null) — 열 때마다 새 번호. 늦게 끝난 저장 요청은 자기를 보낸 폼이 아직 열려 있을 때만
  // 그 폼을 닫거나 오류를 띄운다 (그 사이 닫고 새로 연 폼을 건드리지 않게). 비동기 확인용으로 ref 에도 둔다
  const [openFormId, setOpenFormId] = useState<number | null>(null);
  const openFormIdRef = useRef<number | null>(null);
  const formSeqRef = useRef(0);
  // 저장 요청을 보낸 폼의 번호 — 그 폼에서만 '저장 중...' 으로 단추를 막는다
  const [savingFormId, setSavingFormId] = useState<number | null>(null);
  // 대화상자를 연 곳 — 닫힌 뒤 연 조작을 쓸 수 없을 때(이름이 바뀜 · 배치가 바뀜 · 일정 행이 접힘) 같은 진입점으로 포커스를 돌리려고.
  // cell: 달력 날짜 칸 · side: 오른쪽 '이 날에 추가' · create: '일정 추가' · edit: 일정 행의 '수정'
  const [formOrigin, setFormOrigin] = useState<{ kind: 'cell' | 'side' | 'create' | 'edit'; date: Date | null }>({
    kind: 'side',
    date: null,
  });
  // 폼 안 알림 — 입력 문제(칸) 또는 저장 실패
  const [formError, setFormError] = useState<EventFormError | null>(null);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CalendarEvent | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<AcademicEventCategory | 'all'>('all');
  const [selectedDate, setSelectedDate] = useState<Date | null>(
    () => new Date(today.getFullYear(), today.getMonth(), today.getDate())
  );
  const [formData, setFormData] = useState<EventFormData>(EMPTY_FORM);

  const { isAdmin } = useAuth();
  const addToast = useToastStore((state) => state.addToast);
  // 모바일 줄 · 데스크톱 달력 머리에 따로 놓인 '오늘' 사이로 폭 전환 때 포커스를 옮긴다
  useLayoutTwinFocus();

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  const { data, isLoading, isError, isFetching, refetch } = useAcademicEvents(year, month + 1);
  const createMutation = useCreateAcademicEvent();
  const updateMutation = useUpdateAcademicEvent();
  const deleteMutation = useDeleteAcademicEvent();

  const allEvents = useMemo((): CalendarEvent[] => {
    if (!data) return [];

    const dbEvents: CalendarEvent[] = data.events.map((e) => ({
      _id: String(e._id),
      title: e.title,
      description: e.description,
      startDate: typeof e.startDate === 'string' ? e.startDate : new Date(e.startDate).toISOString(),
      endDate: e.endDate ? (typeof e.endDate === 'string' ? e.endDate : new Date(e.endDate).toISOString()) : undefined,
      category: e.category,
      color: e.color,
      isHoliday: e.isHoliday,
    }));

    const holidayEvents: CalendarEvent[] = data.holidays.map((h, i) => ({
      _id: `holiday-${h.startDate}-${i}`,
      title: h.title,
      startDate: h.startDate,
      category: 'holiday',
      isHoliday: true,
      isSystemHoliday: true,
    }));

    const combined = [...dbEvents, ...holidayEvents];
    if (selectedCategory === 'all') return combined;
    return combined.filter((e) => e.category === selectedCategory);
  }, [data, selectedCategory]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    const addToDate = (key: string, event: CalendarEvent) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(event);
    };

    allEvents.forEach((event) => {
      const start = new Date(event.startDate);
      const end = event.endDate ? new Date(event.endDate) : start;
      const diffDays = getDiffDays(event);

      if (diffDays > 7) {
        // 장기 일정(7일 초과): 시작일과 종료일에만 표시
        addToDate(toDateKey(start), event);
        if (diffDays > 0) {
          addToDate(toDateKey(end), event);
        }
      } else {
        // 단기 일정(7일 이하): 모든 날짜에 표시
        const current = new Date(start);
        while (current <= end) {
          addToDate(toDateKey(current), event);
          current.setDate(current.getDate() + 1);
        }
      }
    });
    return map;
  }, [allEvents]);

  // 앞뒤 달의 날짜로 주를 채운다 (Fill 면 + Ink 2 숫자)
  const calendarCells = useMemo((): CalendarCell[] => {
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);
    const rows = Math.ceil((firstDay + daysInMonth) / 7);
    const cells: CalendarCell[] = [];

    for (let i = 0; i < rows * 7; i++) {
      const date = new Date(year, month, i - firstDay + 1);
      cells.push({ date, inMonth: date.getMonth() === month });
    }

    return cells;
  }, [year, month]);

  // 이번 달 목록은 시스템 공휴일도 포함한다 (수정·삭제는 선택일 목록에서 계속 막힘)
  const sortedEvents = useMemo(() => {
    return [...allEvents]
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
  }, [allEvents]);

  // 달력 칸은 장기 일정을 시작·종료일에만 그리지만, 선택한 날 목록은 구간 안의 모든 일정을 보여준다
  const getEventsOnDate = (date: Date) => allEvents.filter((e) => isEventOnDate(e, date));
  const selectedDayEvents = selectedDate ? getEventsOnDate(selectedDate) : [];

  const navigateMonth = (direction: 'prev' | 'next') => {
    setCurrentDate((prev) => {
      const newDate = new Date(prev);
      if (direction === 'prev') {
        newDate.setMonth(newDate.getMonth() - 1);
      } else {
        newDate.setMonth(newDate.getMonth() + 1);
      }
      return newDate;
    });
    setSelectedEventId(null);
    setSelectedDate(null);
  };

  const goToToday = () => {
    setCurrentDate(new Date(today.getFullYear(), today.getMonth(), 1));
    setSelectedEventId(null);
    setSelectedDate(new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  };

  const openEventForm = () => {
    formSeqRef.current += 1;
    openFormIdRef.current = formSeqRef.current;
    setOpenFormId(formSeqRef.current);
    setFormError(null);
  };
  const closeEventForm = () => {
    openFormIdRef.current = null;
    setOpenFormId(null);
  };

  const handleAddOnDate = (date: Date, from: 'cell' | 'side') => {
    if (!isAdmin) return;
    setFormData({ ...EMPTY_FORM, startDate: toDateKey(date) });
    setEditingEvent(null);
    setFormOrigin({ kind: from, date });
    openEventForm();
  };

  const clearSelectedDate = () => {
    setSelectedDate(null);
    setSelectedEventId(null);
  };

  const handleCellClick = ({ date, inMonth }: CalendarCell) => {
    // 일반 사용자: 선택된 날짜를 다시 누르면 선택 해제
    if (!isAdmin && selectedDate && isSameDay(date, selectedDate)) {
      clearSelectedDate();
      return;
    }
    if (!inMonth) {
      setCurrentDate(new Date(date.getFullYear(), date.getMonth(), 1));
    }
    setSelectedEventId(null);
    setSelectedDate(date);
    // 관리자: 일정 유무와 무관하게 그 날짜로 추가 폼을 바로 연다
    if (isAdmin) {
      handleAddOnDate(date, 'cell');
    }
  };

  const handleCellEventClick = (date: Date, event: CalendarEvent) => {
    setSelectedDate(date);
    setSelectedEventId(event._id);
  };

  const handleMonthEventClick = (event: CalendarEvent) => {
    const start = new Date(event.startDate);
    const monthStart = new Date(year, month, 1);
    const day = start < monthStart ? monthStart : start;
    setSelectedDate(new Date(day.getFullYear(), day.getMonth(), day.getDate()));
    setSelectedEventId(event._id);
  };

  const handleCreateEvent = () => {
    setFormData(EMPTY_FORM);
    setEditingEvent(null);
    setFormOrigin({ kind: 'create', date: null });
    openEventForm();
  };

  const handleEditEvent = (event: CalendarEvent) => {
    if (event.isSystemHoliday) return; // 시스템 공휴일은 수정 불가
    setFormData({
      title: event.title,
      description: event.description || '',
      startDate: event.startDate.split('T')[0],
      endDate: event.endDate ? event.endDate.split('T')[0] : '',
      category: event.category,
      isHoliday: event.isHoliday || false,
    });
    setEditingEvent(event);
    setFormOrigin({ kind: 'edit', date: selectedDate });
    openEventForm();
    setSelectedEventId(null);
  };

  // 삭제는 확인 대화상자를 거친다 (예전 window.confirm 과 같은 조건 — 관리자의 일반 일정).
  // 요청이 끝났을 때 그 사이 다른 일정의 확인창이 열려 있으면 그 창과 펼친 행은 건드리지 않는다.
  const handleDeleteEvent = async (id: string) => {
    try {
      await deleteMutation.mutateAsync(id);
      addToast({ type: 'success', message: '일정이 삭제되었습니다.' });
      setSelectedEventId((prev) => (prev === id ? null : prev));
    } catch {
      addToast({ type: 'warning', message: '일정 삭제에 실패했습니다.' });
    } finally {
      setDeleteTarget((prev) => (prev?._id === id ? null : prev));
    }
  };

  // 입력을 고치기 시작하면 이전 알림이 지금의 문제를 말하지 않게 된다: 저장 실패는 바로 지우고(editing), 칸 문제는 그 칸의 문제가
  // 실제로 풀렸을 때만 지운다 — 날짜 칸의 덜 입력(badInput)도 문제로 본다(다른 칸을 고쳤다고 지우지 않는다).
  // 같은 칸에 문제가 남았는데 종류가 바뀌었으면(예: 빈 시작일 → 덜 입력한 시작일) 안내를 지금의 문제로 바꾼다
  const recheckFormError = (data: EventFormData, badInput: EventDateBadInput, editing: boolean) =>
    setFormError((prev) => {
      if (!prev?.field) return editing ? null : prev;
      const current = findEventFormProblems(data, badInput).find((problem) => problem.field === prev.field);
      return !current ? null : current.message === prev.message ? prev : current;
    });
  const handleFormChange = (next: EventFormData, badInput: EventDateBadInput) => {
    setFormData(next);
    recheckFormError(next, badInput, true);
  };

  // 실패 · 검증 메시지는 대화상자 안에 둔다 (토스트는 가림막 뒤에 가린다). 입력 값과 대화상자는 그대로 — 다시 시도할 수 있다.
  // 입력 검사는 대화상자가 먼저 한다(통과해야 여기로 온다). 여기서는 같은 규칙으로 한 번 더 막기만 한다
  const handleSubmitEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    const [problem] = findEventFormProblems(formData);
    setFormError(problem ?? null);
    if (problem) return;
    const formId = openFormIdRef.current;
    const isSameFormOpen = () => formId !== null && openFormIdRef.current === formId;

    const input: CreateAcademicEventInput = {
      title: formData.title.trim(),
      description: formData.description.trim() || undefined,
      startDate: formData.startDate,
      endDate: formData.endDate || undefined,
      category: formData.category,
      isHoliday: formData.isHoliday,
    };

    setSavingFormId(formId);
    try {
      if (editingEvent) {
        await updateMutation.mutateAsync({ id: editingEvent._id, data: input });
        addToast({ type: 'success', message: '일정이 수정되었습니다.' });
      } else {
        await createMutation.mutateAsync(input);
        addToast({ type: 'success', message: '일정이 추가되었습니다.' });
      }
      if (isSameFormOpen()) closeEventForm();
    } catch {
      // 보낸 폼이 이미 닫혔으면(취소 뒤 늦은 실패) 열려 있는 다른 폼 대신 토스트로 알린다
      if (isSameFormOpen()) setFormError({ message: '일정 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.' });
      else addToast({ type: 'warning', message: '일정 저장에 실패했습니다.' });
    } finally {
      setSavingFormId((prev) => (prev === formId ? null : prev));
    }
  };

  const toggleCategory = (cat: AcademicEventCategory) => {
    setSelectedCategory((prev) => (prev === cat ? 'all' : cat));
  };
  const selectCategory = (value: AcademicEventCategory | 'all') =>
    value === 'all' ? setSelectedCategory('all') : toggleCategory(value);

  const monthTitle = `${year}년 ${month + 1}월`;
  const navButton =
    'inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-ink hover:bg-fill md:h-[38px] md:w-[38px] md:border md:border-line-strong md:bg-surface';

  return (
    <div className="flex flex-col gap-3 md:gap-5">
      {/* 머리: 데스크톱은 제목 · 설명 | 분류 배지(필터) · 일정 추가, 모바일은 분류 필터 가로 스크롤 줄 + 일정 추가 · 오늘.
          필터와 '일정 추가'는 두 배치가 같은 요소 — 폭이 바뀌어도 포커스 · 선택이 그대로 남는다 */}
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-end md:justify-between md:gap-4">
        <PageHeader
          title="학사 일정"
          description={`${getSemesterLabel(year, month)} · 날짜를 누르면 그날의 일정을 볼 수 있어요`}
          className="pb-0 max-md:hidden"
        />
        <div className="flex flex-wrap items-center gap-x-2 md:gap-1.5">
          <CategoryFilter
            selected={selectedCategory}
            onSelect={selectCategory}
            scroll
            className="min-w-0 max-md:flex-[1_1_240px]"
          />
          {/* 데스크톱에서 이 묶음은 '일정 추가'(관리자)만 보인다 — 없으면 묶음째 숨겨 필터 옆 여백(6+6)이 생기지 않게 */}
          <div className={cn('ml-auto flex shrink-0 items-center gap-2 md:ml-1.5', !isAdmin && 'md:hidden')}>
            {isAdmin && (
              <Button
                onClick={handleCreateEvent}
                data-calendar-focus="create"
                // 데스크톱 40px 주 버튼 · 모바일은 셸 상단바 '오늘'과 같은 32px(xs) 모양에 조작 영역 44
                className={cn(
                  'max-md:my-1.5 max-md:h-8 max-md:min-w-11 max-md:rounded-[9px] max-md:px-3 max-md:text-[13px]',
                  HIT_AREA_44_MOBILE
                )}
              >
                <Plus className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
                일정 추가
              </Button>
            )}
            {/* 모바일: 셸 상단바에 화면 버튼 자리가 없어 '오늘'을 분류 필터 줄 오른쪽에 둔다 (데스크톱은 달력 머리) */}
            <Button variant="outline" size="xs" onClick={goToToday} data-layout-twin="calendar-today" className="md:hidden">
              오늘
            </Button>
          </div>
        </div>
      </div>

      {isError && (
        <Notice tone="negative" role="alert" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
          <span>일정을 불러오지 못했습니다</span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="max-md:h-11"
          >
            {isFetching ? '다시 불러오는 중...' : '다시 시도'}
          </Button>
        </Notice>
      )}

      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-start md:gap-5">
        {/* 월간 달력 */}
        <section
          aria-label="월간 달력"
          // 좁은 폭(<390)에서도 날짜 버튼 7개가 모두 폭 44 이상이 되게: 360–389 는 칸 사이 1px, 360 미만은 패널을 화면 쪽으로
          // 8px 씩 넓히고(셸 여백 12 → 4) 안쪽 여백 · 칸 사이를 0 으로 (390 이상은 그대로)
          className={cn(
            PANEL,
            'px-2 pt-1.5 pb-2.5 max-[360px]:-mx-2 max-[360px]:px-0 md:flex-[999_1_560px] md:gap-4 md:p-5'
          )}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1 max-md:w-full max-md:justify-between">
              <button type="button" onClick={() => navigateMonth('prev')} aria-label="이전 달" className={navButton}>
                <ChevronLeft className="h-5 w-5 md:h-[18px] md:w-[18px]" aria-hidden="true" />
              </button>
              <h2 className="m-0 text-[17px] leading-6 font-bold tracking-[-0.02em] whitespace-nowrap text-ink md:min-w-32 md:text-center md:text-[20px] md:leading-7">
                {monthTitle}
              </h2>
              <button type="button" onClick={() => navigateMonth('next')} aria-label="다음 달" className={navButton}>
                <ChevronRight className="h-5 w-5 md:h-[18px] md:w-[18px]" aria-hidden="true" />
              </button>
            </div>
            <Button variant="outline" onClick={goToToday} data-layout-twin="calendar-today" className="max-md:hidden">
              오늘
            </Button>
          </div>

          <div
            role="group"
            aria-label={`${monthTitle} 달력`}
            aria-busy={isLoading || undefined}
            className="grid grid-cols-7 gap-0.5 max-[390px]:gap-px max-[360px]:gap-0 md:gap-px md:overflow-hidden md:rounded-[12px] md:border md:border-line md:bg-line"
          >
            {DAY_NAMES.map((day, i) => (
              <span
                key={day}
                aria-hidden="true"
                className={cn(
                  'flex h-6 items-center justify-center text-[12px] font-bold md:h-[34px] md:justify-start md:bg-fill md:px-2.5',
                  i === 0 ? 'text-negative-strong' : i === 6 ? 'text-accent-hover' : 'text-ink-2'
                )}
              >
                {day}
              </span>
            ))}
            {calendarCells.map((cell) => {
              const { date, inMonth } = cell;
              const dateStr = toDateKey(date);
              const dayEvents = inMonth ? eventsByDate.get(dateStr) || [] : [];
              // 이름의 일정 수는 그날 목록(장기 일정의 중간 날짜 포함)과 같은 수. 다른 달 칸은 이번 달 자료만 있어 0
              const eventCount = inMonth ? getEventsOnDate(date).length : 0;
              const isToday = isSameDay(date, today);
              const isSelected = !!selectedDate && isSameDay(date, selectedDate);
              const isHoliday = dayEvents.some((e) => e.isHoliday);
              const dow = date.getDay();

              // 칸은 div, 날짜 버튼이 그 안에 있다. 모바일은 버튼 자체가 칸 전체(48×46, 숫자 원 + 분류 점)라 조작 영역이
              // 자기 상자 안에서 44px 을 넘는다. 데스크톱은 버튼이 숫자 원이고 ::before 로 칸을 덮어 칸 어디를 눌러도 선택되며,
              // 일정 제목은 그 위(z-1)의 개별 버튼
              return (
                <div
                  key={dateStr}
                  className={cn(
                    'relative flex h-[46px] min-w-0 flex-col rounded-[10px]',
                    'md:h-auto md:min-h-[clamp(96px,6.6vw,176px)] md:gap-1 md:rounded-none md:p-[7px]',
                    isSelected && 'bg-accent/[0.14] md:shadow-[inset_0_0_0_2px_var(--color-accent)]',
                    inMonth ? 'md:bg-surface' : 'md:bg-fill'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => handleCellClick(cell)}
                    aria-label={`${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일, 일정 ${eventCount}개${isToday ? ', 오늘' : ''}`}
                    aria-pressed={isSelected}
                    aria-current={isToday ? 'date' : undefined}
                    data-calendar-date={dateStr}
                    // 대화상자 포커스 복귀가 같은 날짜 버튼인지 가리는 표식 — 저장으로 이름의 일정 수가 바뀌어도 같은 조작
                    data-focus-role="calendar-date"
                    data-focus-slot={dateStr}
                    className={cn(
                      'flex h-full w-full min-w-0 cursor-pointer flex-col items-center justify-center gap-[3px] rounded-[10px]',
                      'md:h-auto md:w-auto md:self-start md:rounded-full md:before:absolute md:before:inset-0',
                      'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
                      'md:focus-visible:outline-none md:focus-visible:before:outline-2 md:focus-visible:before:-outline-offset-2 md:focus-visible:before:outline-accent'
                    )}
                  >
                    <span
                      data-calendar-day-number
                      className={cn(
                        'inline-flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-[14px] font-semibold',
                        'md:h-[26px] md:min-w-[26px] md:text-[13px] md:font-bold',
                        isToday
                          ? 'bg-accent text-white'
                          : !inMonth
                          ? 'text-ink-2'
                          : isHoliday || dow === 0
                          ? 'text-negative-strong'
                          : dow === 6
                          ? 'text-accent-hover'
                          : 'text-ink'
                      )}
                    >
                      {date.getDate()}
                    </span>
                    {/* 모바일: 6px 분류 점 (최대 3개) */}
                    <span aria-hidden="true" className="flex h-1.5 gap-[3px] md:hidden">
                      {dayEvents.slice(0, 3).map((event, i) => (
                        <span
                          key={`m-${event._id}-${i}`}
                          className={cn('h-1.5 w-1.5 rounded-[2px]', CATEGORY_LOOK[event.category].solid)}
                        />
                      ))}
                    </span>
                  </button>

                  {/* 데스크톱: 분류 면 + 글자 한 줄 일정 2개, 넘치면 +N */}
                  <div className="hidden min-w-0 flex-col gap-1 md:flex">
                    {dayEvents.slice(0, 2).map((event, i) => {
                      const start = new Date(event.startDate);
                      const end = event.endDate ? new Date(event.endDate) : start;
                      const isLong = getDiffDays(event) > 7;

                      // 장기 일정 라벨: 시작일엔 "~M.DD", 종료일엔 "M.DD~"
                      let label = event.title;
                      if (isLong && event.endDate) {
                        if (isSameDay(date, start)) label = `${event.title} ~${formatShortDate(end)}`;
                        else if (isSameDay(date, end)) label = `${formatShortDate(start)}~ ${event.title}`;
                      }

                      return (
                        <button
                          key={`${event._id}-${i}`}
                          type="button"
                          onClick={() => handleCellEventClick(date, event)}
                          aria-label={`${event.title} 상세 보기`}
                          title={event.title}
                          className={cn(
                            'relative z-[1] block w-full min-w-0 cursor-pointer truncate rounded-[5px] px-1.5 py-0.5 text-left text-[12px] leading-4 font-semibold hover:brightness-[.95]',
                            CATEGORY_LOOK[event.category].tint,
                            CATEGORY_LOOK[event.category].ink
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                    {dayEvents.length > 2 && (
                      <span className="px-1.5 text-[12px] leading-4 font-semibold text-ink-2">+{dayEvents.length - 2}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <aside
          aria-label="선택한 날과 이번 달 일정"
          className="flex min-w-0 flex-col gap-3 md:max-w-[400px] md:flex-[1_1_clamp(300px,24%,400px)] md:gap-5"
        >
          {/* 선택한 날 */}
          <section aria-labelledby="selected-day-title" className={SIDE_PANEL}>
            <div className="flex items-center justify-between gap-3 pb-2.5 md:pb-3">
              <h2 id="selected-day-title" className={SIDE_TITLE}>
                {selectedDate
                  ? `${selectedDate.getMonth() + 1}월 ${selectedDate.getDate()}일 (${DAY_NAMES[selectedDate.getDay()]})`
                  : '날짜를 선택하세요'}
              </h2>
              {selectedDate && (
                <div className="-my-2.5 -mr-2.5 flex items-center md:-my-1.5 md:-mr-2">
                  {isAdmin && (
                    <Button
                      variant="textPrimary"
                      size="sm"
                      onClick={() => handleAddOnDate(selectedDate, 'side')}
                      data-calendar-focus="add-on-date"
                      className="px-2.5 text-[13px] max-md:h-11"
                    >
                      이 날에 추가
                    </Button>
                  )}
                  <Button
                    variant="text"
                    size="icon"
                    onClick={clearSelectedDate}
                    aria-label="날짜 선택 해제"
                    className="h-11 w-11 text-ink-2 hover:text-ink md:h-9 md:w-9"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
            {!selectedDate ? (
              <p className={EMPTY_ROW}>달력에서 날짜를 누르면 그날의 일정이 보여요.</p>
            ) : isLoading ? (
              <div className="flex min-h-11 items-center border-t border-line md:min-h-0 md:py-3.5">
                <div className="h-5 w-2/3 animate-pulse rounded-[4px] bg-fill" />
              </div>
            ) : isError && !data ? null : selectedDayEvents.length === 0 ? (
              <p className={EMPTY_ROW}>이 날의 일정이 없습니다.</p>
            ) : (
              <ul className="m-0 list-none p-0">
                {selectedDayEvents.map((event, i) => {
                  const expanded = selectedEventId === event._id;
                  const canManage = isAdmin && !event.isSystemHoliday;
                  return (
                    <li key={`sel-${event._id}-${i}`} className="border-t border-line">
                      <button
                        type="button"
                        onClick={() => setSelectedEventId(expanded ? null : event._id)}
                        aria-expanded={expanded}
                        data-calendar-event={event._id}
                        title={event.title}
                        className="flex min-h-[52px] w-full min-w-0 cursor-pointer items-center gap-2.5 py-2 text-left md:min-h-0 md:flex-col md:items-start md:gap-1.5 md:py-3.5"
                      >
                        <CategoryTag category={event.category} />
                        <span
                          className={cn(
                            'min-w-0 flex-1 text-[15px] leading-5 font-semibold text-ink md:flex-none md:leading-[21px] md:[overflow-wrap:anywhere]',
                            expanded ? '[overflow-wrap:anywhere]' : 'max-md:truncate'
                          )}
                        >
                          {event.title}
                        </span>
                        <span className="shrink-0 text-[12px] text-ink-2 md:text-[13px] md:leading-[18px]">
                          {formatDateRange(event.startDate, event.endDate)}
                          {event.isHoliday && event.category !== 'holiday' && ' · 공휴일'}
                        </span>
                      </button>
                      {expanded && (event.description || canManage) && (
                        <div className="flex min-w-0 flex-col gap-2 pb-3 [overflow-wrap:anywhere] md:-mt-1.5 md:pb-3.5">
                          {event.description && (
                            <p className="m-0 min-w-0 text-[14px] leading-5 whitespace-pre-line text-ink-2">
                              {event.description}
                            </p>
                          )}
                          {canManage && (
                            <div className="-ml-3 flex items-center gap-1">
                              <Button variant="text" size="sm" onClick={() => handleEditEvent(event)} className="max-md:h-11">
                                수정
                              </Button>
                              <Button
                                variant="textDanger"
                                size="sm"
                                onClick={() => setDeleteTarget(event)}
                                className="max-md:h-11"
                              >
                                삭제
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 이번 달 일정 */}
          <section aria-labelledby="month-events-title" className={SIDE_PANEL}>
            <h2 id="month-events-title" className={cn(SIDE_TITLE, 'pb-2.5 md:pb-3')}>
              이번 달 일정
            </h2>
            {isLoading ? (
              <div className="flex flex-col">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex min-h-[52px] items-center gap-3 border-t border-line md:min-h-[60px]">
                    <div className="h-4 w-[72px] animate-pulse rounded-[4px] bg-fill" />
                    <div className="h-4 flex-1 animate-pulse rounded-[4px] bg-fill" />
                  </div>
                ))}
              </div>
            ) : isError && !data ? null : sortedEvents.length === 0 ? (
              <p className={EMPTY_ROW}>등록된 일정이 없습니다.</p>
            ) : (
              <ul className="m-0 list-none p-0">
                {sortedEvents.map((event) => (
                  <li key={event._id} className="md:-mx-2">
                    <button
                      type="button"
                      onClick={() => handleMonthEventClick(event)}
                      title={event.title}
                      className="flex min-h-[52px] w-full min-w-0 cursor-pointer items-center gap-2.5 border-t border-line text-left md:min-h-[60px] md:gap-3 md:p-2 md:hover:bg-fill"
                    >
                      <span className="shrink-0 text-[12px] text-ink-2 max-md:order-3 md:w-[88px] md:text-[13px] md:leading-[18px] md:font-semibold">
                        {formatDateRange(event.startDate, event.endDate)}
                      </span>
                      <span className="flex min-w-0 flex-1 max-md:contents md:flex-col md:items-start md:gap-1">
                        <span className="min-w-0 flex-1 truncate text-[15px] leading-5 font-semibold text-ink max-md:order-2 md:flex-none md:whitespace-normal md:[overflow-wrap:anywhere]">
                          {event.title}
                        </span>
                        <CategoryTag category={event.category} compactDesktop className="max-md:order-1" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {openFormId !== null && (
        <EventFormDialog
          isEditing={!!editingEvent}
          formData={formData}
          onChange={handleFormChange}
          onRecheck={(badInput) => recheckFormError(formData, badInput, false)}
          onSubmit={handleSubmitEvent}
          onInvalid={setFormError}
          onClose={closeEventForm}
          isPending={savingFormId !== null && savingFormId === openFormId}
          error={formError}
          categoryLabels={categoryLabels}
          fallbackFocus={
            editingEvent
              ? [focusEvent(editingEvent._id), FOCUS_ADD_ON_DATE, ...focusDate(formOrigin.date ?? selectedDate), FOCUS_CREATE]
              : formOrigin.kind === 'cell'
              ? [...focusDate(formOrigin.date), FOCUS_ADD_ON_DATE, FOCUS_CREATE]
              : formOrigin.kind === 'create'
              ? [FOCUS_CREATE, FOCUS_ADD_ON_DATE, ...focusDate(selectedDate)]
              : [FOCUS_ADD_ON_DATE, ...focusDate(formOrigin.date), FOCUS_CREATE]
          }
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          idPrefix="calendar-delete"
          title="이 일정을 삭제하시겠습니까?"
          description={deleteTarget.title}
          confirmLabel="삭제"
          onConfirm={() => handleDeleteEvent(deleteTarget._id)}
          onCancel={() => setDeleteTarget(null)}
          // 진행 중인 삭제가 이 확인창의 일정일 때만 '로딩중' (앞서 닫은 다른 일정의 삭제가 이 창을 잠그지 않게)
          isLoading={deleteMutation.isPending && deleteMutation.variables === deleteTarget._id}
          fallbackFocus={[focusEvent(deleteTarget._id), FOCUS_ADD_ON_DATE, ...focusDate(selectedDate)]}
          confirmFallbackFocus={[FOCUS_ADD_ON_DATE, ...focusDate(selectedDate), FOCUS_CREATE]}
        />
      )}
    </div>
  );
}

'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface HelpTocItem {
  id: string;
  label: string;
}

const LIST_ID = 'help-toc-list';
/** 1024 이상: 목차가 본문 왼쪽에 늘 펼쳐져 따라온다 (아래는 '목차' 토글로 접고 편다) */
const WIDE_QUERY = '(min-width: 1024px)';
/** 섹션 머리가 앵커 이동으로 멈추는 자리(scroll-margin-top) 아래 이만큼까지 오면 '지금 보는 섹션' */
const READING_SLACK = 96;
/** 이 차이 안이면 같은 높이로 본다 (두 열의 첫 섹션) */
const SAME_TOP = 2;

type SectionRow = { id: string; top: number; bottom: number; landing: number };

/** 요소가 화면 안에 모두 들어와 있고 고정 상단바 · 탭바 등에 가려지지 않았는가 */
function isShown(el: HTMLElement | null | undefined): boolean {
  if (!el || el.getClientRects().length === 0) return false;
  const rect = el.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > window.innerHeight || rect.left < 0 || rect.right > window.innerWidth) return false;
  const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  return hit != null && el.contains(hit);
}

/**
 * 도움말 목차 (Help 아트보드 nav): 흰 패널(1px Line, 둥글기 16, 여백 10), 링크 38px · 둥글기 8 · 14px,
 * 지금 보이는 섹션은 Fill 면 + Ink 700, 나머지 Ink 2 500 + hover Fill.
 * 모든 폭에서 같은 nav · 목록 하나를 그린다(폭이 바뀌어도 포커스 · 상태가 남는다).
 * 1024 미만: 본문 위 패널에 44px '목차' 토글 — 펼치면 2열 · 44px 링크, 항목을 고르면 접힌다(기존 동작).
 * 1024 이상: 토글 없이 늘 펼친 세로 목록이 본문 왼쪽에 붙어 따라온다.
 *
 * 현재 항목은 지금 스크롤 위치에서 계산한 섹션이다. 예외는 이 탭에서 목차 항목을 일반 클릭(수정키 없는 기본 버튼)
 * 또는 Enter 로 고른 경우뿐 — 사용자가 직접 스크롤하거나 이력 이동이 일어날 때까지 그 항목을 현재로 둔다.
 */
export function HelpToc({ items }: { items: HelpTocItem[] }) {
  const [activeId, setActiveId] = useState(items[0]?.id);
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // 최근에 명시적으로 가리킨 섹션(목차에서 고름 · 주소의 #) — 같은 높이 · 문서 맨 아래에서 섹션을 가를 때만 쓴다
  const pinnedRef = useRef<string | null>(null);
  // 일반 클릭 · Enter 로 고른 뒤 사용자가 직접 스크롤 · 이력 이동하기 전까지 고른 섹션을 현재로 둔다
  const holdRef = useRef(false);
  // 방금 목차에서 고른 섹션 — 그 선택이 만든 hashchange 를 이력 이동과 구분한다
  const selectingRef = useRef<string | null>(null);
  // 마지막으로 목차에서 고른 섹션 (이력 이동 뒤 포커스를 돌려줄 목차 링크)
  const selectedRef = useRef<string | null>(null);
  // 앱이 마지막으로 포커스를 옮긴 요소 — 이력 이동 뒤 화면 밖에 남으면 보이는 요소로 돌린다
  const appFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const sections = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el != null);
    if (sections.length === 0) return;

    const hashId = () => {
      let id = '';
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return null;
      }
      return items.some((item) => item.id === id) ? id : null;
    };

    /** 같은 높이의 섹션들 중: 최근에 가리킨 것, 없으면 문서 순서상 앞의 것 */
    const pickAmong = (tied: SectionRow[]) => tied.find((row) => row.id === pinnedRef.current) ?? tied[0];

    /** 지금 스크롤 위치에서 현재 섹션 */
    const fromPosition = (): string | undefined => {
      const rows: SectionRow[] = sections.map((el) => {
        const rect = el.getBoundingClientRect();
        return { id: el.id, top: rect.top, bottom: rect.bottom, landing: parseFloat(getComputedStyle(el).scrollMarginTop) || 0 };
      });
      const landing = rows[0].landing;
      const base = landing + READING_SLACK;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const toEnd = Math.max(0, maxScroll - window.scrollY);
      // 문서 끝 반 화면: 더 올라올 수 없는 마지막 섹션들도 차례로 현재가 되게 읽는 선을 화면 가운데까지 내린다.
      // 맨 아래에서도 마지막 섹션 머리가 그보다 아래면(낮은 화면) 그 머리까지 내린다
      const topsAtEnd = rows.filter((row) => row.bottom - toEnd > landing).map((row) => row.top - toEnd);
      const tailTop = topsAtEnd.length > 0 ? Math.max(...topsAtEnd) : base;
      const endZone = Math.min(window.innerHeight / 2, maxScroll);
      const ramp = endZone > 0 && toEnd < endZone ? 1 - toEnd / endZone : 0;
      const line = Math.max(base, ramp * (window.innerHeight / 2), base + (tailTop - base + 1) * ramp);

      // 머리가 읽는 선을 지났고 아직 화면(상단바 아래)에 남은 섹션 중 가장 최근에 선을 지난 것
      const crossed = rows.filter((row) => row.top <= line && row.bottom > landing);
      if (crossed.length > 0) {
        // 문서 맨 아래: 더 올라올 수 없는 섹션 여럿의 머리가 보이면 최근에 가리킨 섹션을 고른다
        const pinned = crossed.find((row) => row.id === pinnedRef.current);
        if (toEnd < 1 && pinned && pinned.top >= landing) return pinned.id;
        // 내린 선은 읽는 선에 닿지 못하는 마지막 섹션들을 위한 것 — 머리가 읽는 자리(멈추는 곳 ~ 읽는 선)에 있는 섹션이 있으면 그것
        const reading = crossed.filter((row) => row.top >= landing - SAME_TOP && row.top <= base);
        const pool = line > base && reading.length > 0 ? reading : crossed;
        const top = Math.max(...pool.map((row) => row.top));
        return pickAmong(pool.filter((row) => top - row.top < SAME_TOP)).id;
      }
      // 아직 선을 지난 섹션이 없으면(페이지 맨 위) 화면에 보이는 가장 위의 섹션
      const visible = rows.filter((row) => row.top < window.innerHeight && row.bottom > landing);
      if (visible.length === 0) return undefined;
      const top = Math.min(...visible.map((row) => row.top));
      return pickAmong(visible.filter((row) => row.top - top < SAME_TOP)).id;
    };

    const compute = () => {
      if (holdRef.current) return undefined;
      const id = fromPosition();
      if (id) setActiveId(id);
      return id;
    };

    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        compute();
      });
    };

    // 사용자가 직접 스크롤 · 조작하기 시작하면 고정을 푼다 (목차 링크를 일반 클릭 · Enter 하면 click 에서 다시 고정)
    let userInput = false;
    const release = () => {
      userInput = true;
      holdRef.current = false;
    };

    // 이력 이동 직전(popstate)의 포커스 — 브라우저가 # 로 돌아가며 포커스를 body 로 돌렸는지 가린다
    let focusAtNav: Element | null = null;
    const onPopState = () => {
      focusAtNav = document.activeElement;
    };

    /** 포커스가 앱이 옮긴 요소이거나 목차(토글 · 링크) 안인가 */
    const ours = (el: Element | null) =>
      el != null && (el === appFocusRef.current || el === toggleRef.current || !!listRef.current?.contains(el));

    /**
     * 이력 이동 뒤: 목차 · 앱이 옮긴 포커스가 화면 밖에 남았거나, 브라우저가 # 로 돌아가며 그 포커스를 body 로 돌렸으면
     * 복원된 위치에서 보이는 맞는 요소로
     */
    const settleFocus = (currentId: string | undefined) => {
      const active = document.activeElement as HTMLElement | null;
      const offscreen = ours(active) && !isShown(active);
      const dropped = (!active || active === document.body) && ours(focusAtNav);
      focusAtNav = null;
      if (!offscreen && !dropped) return;
      const linkFor = (id: string | null | undefined) =>
        id ? listRef.current?.querySelector<HTMLElement>(`a[href="#${id}"]`) : null;
      const headingFor = (id: string | null | undefined) => (id ? document.getElementById(`${id}-title`) : null);
      const hash = hashId();
      // # 가 있으면 그 섹션 제목(목차에서 고른 것과 같은 자리), 없으면 마지막으로 고른 목차 링크 → 현재 항목 링크 → 토글
      const candidates = hash
        ? [headingFor(hash), linkFor(hash), toggleRef.current, headingFor(currentId)]
        : [linkFor(selectedRef.current), linkFor(currentId), toggleRef.current, headingFor(currentId)];
      const next = [...candidates, ...items.map((item) => headingFor(item.id))].find((el): el is HTMLElement => isShown(el));
      if (next) {
        next.focus({ preventScroll: true });
        appFocusRef.current = next;
      } else {
        if (offscreen) active?.blur();
        appFocusRef.current = null;
      }
    };

    // 주소의 # 가 바뀜: 방금 목차에서 고른 이동이 아니면(뒤로/앞으로 · 주소 수정) 고정을 풀고 복원된 위치에서 다시 계산
    const onHashChange = () => {
      const id = hashId();
      const own = selectingRef.current !== null && selectingRef.current === id;
      selectingRef.current = null;
      if (own) return;
      holdRef.current = false;
      pinnedRef.current = id;
      requestAnimationFrame(() => settleFocus(compute()));
    };

    // 주소의 # 로 들어옴(새 탭 · 새로고침): 이 화면은 세션 확인 뒤에 그려져 브라우저가 # 로 이동하지 못할 수 있다 →
    // 섹션이 배치된 뒤 사용자가 아직 직접 스크롤하지 않았으면 목표 섹션으로 한 번 이동(scroll-margin 으로 상단바 여유 포함)
    let initialFrame = 0;
    const initialHash = hashId();
    if (initialHash) {
      pinnedRef.current = initialHash;
      initialFrame = requestAnimationFrame(() => {
        initialFrame = 0;
        // 새로고침의 위치 복원도 이 화면이 그려지기 전이라 중간에서 멈춘다(그 위치는 사용자가 고른 것이 아님).
        // 브라우저가 이미 목표로 옮겼다면 같은 자리라 바뀌지 않는다
        if (!userInput) document.getElementById(initialHash)?.scrollIntoView({ block: 'start' });
        compute();
      });
    } else {
      compute();
    }

    // 회전 · 창 크기 변경: 방금 고른 섹션(고정 중)이 배치가 바뀌어 화면에서 벗어나면 그 섹션으로 다시 — 보던 곳을 유지
    const onResize = () => {
      const held = holdRef.current ? pinnedRef.current : null;
      if (held && !isShown(document.getElementById(`${held}-title`))) {
        document.getElementById(held)?.scrollIntoView({ block: 'start' });
      }
      schedule();
    };

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', onResize);
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('wheel', release, { passive: true });
    window.addEventListener('touchstart', release, { passive: true });
    window.addEventListener('keydown', release);
    window.addEventListener('pointerdown', release);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      if (initialFrame) cancelAnimationFrame(initialFrame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('wheel', release);
      window.removeEventListener('touchstart', release);
      window.removeEventListener('keydown', release);
      window.removeEventListener('pointerdown', release);
    };
  }, [items]);

  // 폭 전환: 포커스가 숨는 쪽에 남지 않게 한다
  useEffect(() => {
    const wide = window.matchMedia(WIDE_QUERY);
    const onChange = () => {
      const focused = document.activeElement;
      if (!focused) return;
      if (!wide.matches) {
        // 넓은 → 좁은 폭: 목록 안에 포커스가 있으면 펼친 채로 둔다 (접힌 목록 안에 포커스가 숨지 않게)
        if (listRef.current?.contains(focused)) flushSync(() => setOpen(true));
      } else if (focused === toggleRef.current) {
        // 좁은 → 넓은 폭: 토글이 사라지므로 늘 펼쳐진 목록의 현재 항목으로
        const current =
          listRef.current?.querySelector<HTMLElement>('a[aria-current]') ?? listRef.current?.querySelector<HTMLElement>('a');
        current?.focus();
      }
    };
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, []);

  const handleSelect = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    // 새 탭 · 새 창 · 다운로드(수정키), 기본 버튼이 아닌 클릭, 이미 취소된 클릭은 브라우저에 맡긴다(이 탭은 그대로)
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    pinnedRef.current = id;
    holdRef.current = true;
    selectedRef.current = id;
    // 같은 # 를 다시 고르면 hashchange 가 없다
    selectingRef.current = window.location.hash === `#${id}` ? null : id;
    setActiveId(id);
    // 접히는 폭(토글이 보일 때): 목록을 먼저 접는다(앵커 이동이 접힌 배치로 계산되게)
    if (toggleRef.current && toggleRef.current.getClientRects().length > 0) flushSync(() => setOpen(false));
    // 앵커 이동은 포커스를 body 로 돌린다(섹션은 포커스를 받지 않음) — 이동한 섹션 제목으로 포커스
    requestAnimationFrame(() => {
      const heading = document.getElementById(`${id}-title`);
      if (!heading) return;
      if (!isShown(heading)) document.getElementById(id)?.scrollIntoView({ block: 'start' });
      heading.focus({ preventScroll: true });
      appFocusRef.current = heading;
    });
  };

  return (
    <nav
      aria-label="목차"
      className="w-full min-w-0 rounded-2xl border border-line bg-surface p-1.5 lg:sticky lg:top-7 lg:w-auto lg:max-w-[232px] lg:flex-[1_1_200px] lg:p-2.5"
    >
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={LIST_ID}
        onClick={() => setOpen((value) => !value)}
        className="flex h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] bg-transparent px-3 text-[15px] font-semibold text-ink hover:bg-fill lg:hidden"
      >
        목차
        <ChevronDown
          aria-hidden="true"
          className={cn('h-4 w-4 shrink-0 text-ink-2', open && 'rotate-180')}
          strokeWidth={2.25}
        />
      </button>
      <ul
        ref={listRef}
        id={LIST_ID}
        className={cn(
          'm-0 list-none grid-cols-2 gap-1 p-0 lg:mt-0 lg:flex lg:flex-col lg:gap-0.5',
          open ? 'mt-1 grid' : 'hidden'
        )}
      >
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <li key={item.id} className="min-w-0">
              <a
                href={`#${item.id}`}
                aria-current={active ? 'location' : undefined}
                onClick={(event) => handleSelect(event, item.id)}
                className={cn(
                  'flex min-h-11 items-center rounded-[8px] px-3 text-[15px] leading-5 lg:min-h-[38px] lg:text-[14px]',
                  active ? 'bg-fill font-bold text-ink' : 'font-medium text-ink-2 hover:bg-fill'
                )}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

'use client';

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import Image, { getImageProps } from 'next/image';
import { Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { HelpBadgePlacement, HelpFigureData, HelpFigureMark } from './helpFigureTypes';

// 도움말 그림 한 장: 채움 면 틀(1px Line, 둥글기 14) 안에 스크린샷 + 강조(번호) + 아래 설명 줄.
// 틀 전체가 '크게 보기' 버튼이다 — 오른쪽 아래 '크게 보기' 표시는 늘 보인다(마우스를 올리지 않아도).
// 확대 화면은 body 포털 · 화면 전체를 덮고, 처음에는 화면에 맞춰 보여 준다. '원본 크기'로 바꾸면 끌거나 화살표 키로 움직인다.
// 모바일 그림(mobile)이 있으면 768 미만에서 그 그림을 쓴다 — <picture> 라 보이지 않는 쪽은 받지 않는다.

const WIDE_QUERY = '(min-width: 768px)';

/** 그림이 화면 높이를 넘지 않게 — 위아래 머리말 · 탭 · 설명 줄 자리를 뺀 높이 */
const MAX_HEIGHT = '100dvh - 220px';

function subscribeWide(callback: () => void) {
  const query = window.matchMedia(WIDE_QUERY);
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

/** 768 이상인가 (서버 · 첫 그리기는 넓은 쪽) */
function useWide() {
  return useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true
  );
}

/**
 * 앱 화면을 찍은 그림(모바일 짝이 있는 그림)의 상자 폭 바닥 (CSS px): 768 이상에서 쓰는 그림 · 768 미만에서 쓰는 그림.
 * 캡처 스크립트(scripts/capture-help-screenshots.mjs MIN_BOX)는 상자가 이 폭 이상일 때만 번호 칸 · 테두리가 글자를 덮지 않는
 * 자리를 고른다 — 같은 값이다, 함께 고친다 (tests/help-page.test.ts 가 두 값이 같은지 확인한다).
 */
export const HELP_FIGURE_MIN_BOX = { desktop: 396, mobile: 280 } as const;

/**
 * 그림 상자 폭: 틀 폭 · 원래 화면 크기 · 화면 높이 중 가장 좁은 것.
 * minBox 가 있으면(앱 캡처) 화면 높이로는 그보다 좁히지 않는다 — 낮은 화면에서는 그림이 화면보다 높아져 스크롤한다.
 */
function boxWidth(data: HelpFigureData, density: number, minBox?: number) {
  const byHeight = `calc((${MAX_HEIGHT}) * ${data.width / data.height})`;
  return `min(100%, ${data.width / density}px, ${minBox ? `max(${byHeight}, ${minBox}px)` : byHeight})`;
}

// 강조 크기는 그림을 보여 주는 크기를 따라간다. --u = 찍은 화면 1px 이 지금 몇 px 인가 (그림 상자는 크기 컨테이너).
//   테두리: 대상에서 2u 떨어진 2px 선 → 바깥 끝은 대상에서 2px + 2u
//   번호 칸: clamp(14px, 22u, 20px), 둘레 1.5px 흰 테
// 캡처 스크립트(scripts/capture-help-screenshots.mjs)가 같은 식으로 번호 칸이 글자를 덮지 않는 자리를 고른다 — 함께 고친다.
const RING = 'calc(2px + 2 * var(--u))';
const BADGE = 'clamp(14px, calc(22 * var(--u)), 20px)';

const BADGE_POSITION: Record<HelpBadgePlacement, { left: string; top: string }> = {
  tl: { left: 'calc(-1 * var(--b))', top: 'calc(-1 * var(--b))' },
  tr: { left: '100%', top: 'calc(-1 * var(--b))' },
  bl: { left: 'calc(-1 * var(--b))', top: '100%' },
  br: { left: '100%', top: '100%' },
  l: { left: 'calc(-1 * (var(--ring) + var(--b)))', top: 'calc(50% - var(--b) / 2)' },
  r: { left: 'calc(100% + var(--ring))', top: 'calc(50% - var(--b) / 2)' },
  t: { left: 'calc(-1 * var(--ring))', top: 'calc(-1 * (var(--ring) + var(--b)))' },
  b: { left: 'calc(-1 * var(--ring))', top: 'calc(100% + var(--ring))' },
};

/** 어두운 바탕(포털의 남색 · 파란 메뉴 띠)에서도 테두리가 보이게 안팎에 두르는 1.5px 흰 테 */
const RING_HALO = 'shadow-[0_0_0_1.5px_var(--color-surface),inset_0_0_0_1.5px_var(--color-surface)]';

/** 강조: 대상을 두르는 2px Accent 테두리 + 번호 칸 (imageWidth: 찍은 화면의 폭, CSS px) */
function MarkLayer({
  marks,
  imageWidth,
  halo = false,
  className,
}: {
  marks: readonly HelpFigureMark[];
  imageWidth: number;
  halo?: boolean;
  className?: string;
}) {
  if (marks.length === 0) return null;
  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none absolute inset-0', className)}
      style={{ '--u': `calc(100cqw / ${imageWidth})`, '--ring': RING, '--b': BADGE } as React.CSSProperties}
    >
      {marks.map((mark) => (
        <span
          key={mark.n}
          data-mark={mark.n}
          className="absolute"
          style={{ left: `${mark.x}%`, top: `${mark.y}%`, width: `${mark.w}%`, height: `${mark.h}%` }}
        >
          <span
            data-mark-ring
            className={cn('absolute rounded-[6px] border-2 border-accent', halo && RING_HALO)}
            style={{ inset: 'calc(-1 * var(--ring))' }}
          />
          <span
            data-mark-badge
            className="absolute inline-flex items-center justify-center rounded-[5px] bg-accent leading-none font-bold text-white tabular-nums shadow-[0_0_0_1.5px_var(--color-surface)]"
            style={{
              ...BADGE_POSITION[mark.badge],
              width: 'var(--b)',
              height: 'var(--b)',
              fontSize: 'calc(var(--b) * 0.62)',
            }}
          >
            {mark.n}
          </span>
        </span>
      ))}
    </div>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';
const PAN_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-48, 0],
  ArrowRight: [48, 0],
  ArrowUp: [0, -48],
  ArrowDown: [0, 48],
};

interface ZoomDialogProps {
  data: HelpFigureData;
  density: number;
  halo: boolean;
  zoomMax: number;
  alt: string;
  caption: React.ReactNode;
  onClose: () => void;
}

/** 확대 화면. 화면에 맞추기(처음) ↔ 원본 크기(끌기 · 밀기 · 화살표 키로 이동) */
function ZoomDialog({ data, density, halo, zoomMax, alt, caption, onClose }: ZoomDialogProps) {
  const titleId = useId();
  const hintId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  /** 누르기 시작한 곳 — 끌기 중 포인터를 붙잡으면 click 의 대상이 그림 영역 전체가 되므로 따로 기억한다 */
  const pressTarget = useRef<Element | null>(null);
  const [actual, setActual] = useState(false);
  const [stage, setStage] = useState<{ width: number; height: number } | null>(null);
  const [pixelRatio, setPixelRatio] = useState(1);

  // 원본 크기(CSS px): 그림의 픽셀을 화면 픽셀 하나에 하나씩. 고밀도 화면에서는 찍은 화면의 크기보다 작아지지 않게 한다
  const actualWidth = data.width / Math.min(density, Math.max(pixelRatio, 1));
  const actualHeight = (actualWidth * data.height) / data.width;
  // 화면에 맞춘 크기가 이미 원본 크기(이상)면 바꿀 것이 없다 — 화면에 맞추기는 원본의 zoomMax 배까지 키운다
  const canZoom = !!stage && (actualWidth > stage.width + 1 || actualHeight > stage.height + 1);
  const showActual = actual && canZoom;

  // 무대(그림 자리) 크기 · 화면 밀도
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const style = getComputedStyle(el);
      setStage({
        width: el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        height: el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
      });
      setPixelRatio(window.devicePixelRatio || 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // 뒤 화면 스크롤 잠금 — 스크롤 막대 자리는 남겨 화면이 옆으로 움직이지 않게 한다. 닫으면 위치 그대로
  useEffect(() => {
    const html = document.documentElement;
    const scrollY = window.scrollY;
    const previous = { overflow: html.style.overflow, gutter: html.style.scrollbarGutter };
    if (window.innerWidth - html.clientWidth > 0) html.style.scrollbarGutter = 'stable';
    html.style.overflow = 'hidden';
    return () => {
      html.style.overflow = previous.overflow;
      html.style.scrollbarGutter = previous.gutter;
      if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
    };
  }, []);

  // 열면 첫 버튼으로
  useEffect(() => {
    rootRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, []);

  // 포커스가 있던 요소가 사라지면(화면 크기가 바뀌어 '원본 크기' · 이동 영역이 없어지는 등) 브라우저는 포커스를 body 로
  // 보낸다 — 그리기마다 확인해 '닫기'로 옮긴다
  useLayoutEffect(() => {
    const root = rootRef.current;
    const active = document.activeElement;
    if (root && (!active || !root.contains(active))) closeRef.current?.focus({ preventScroll: true });
  });

  // 원본 크기로 바꾸면 처음 보이는 자리는 그림 가운데
  useLayoutEffect(() => {
    const pan = panRef.current;
    if (!showActual || !pan) return;
    pan.scrollLeft = (pan.scrollWidth - pan.clientWidth) / 2;
    pan.scrollTop = (pan.scrollHeight - pan.clientHeight) / 2;
  }, [showActual]);

  // 열려 있는 동안 키는 포커스가 어디 있든(대화상자 밖 · body 포함) 이 대화상자가 받는다:
  // Escape 는 닫고, Tab 은 안에서 돈다(밖에 있으면 처음 · 마지막으로 돌아온다)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      const active = document.activeElement;
      const inside = !!active && active !== root && root.contains(active);
      if (e.key === 'Tab') {
        const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
          (el) => el.getClientRects().length > 0
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (!inside) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      // 원본 크기: 포커스가 버튼에 있어도 화살표 키로 그림을 움직인다 (그림 영역에 포커스가 있으면 브라우저가 움직인다)
      const pan = panRef.current;
      const delta = PAN_KEYS[e.key];
      if (showActual && pan && delta && active !== pan && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        pan.scrollBy({ left: delta[0], top: delta[1] });
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose, showActual]);

  // 마우스 · 펜으로 끌어 움직이기 (터치는 브라우저 스크롤)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || e.pointerType === 'touch' || e.button !== 0) return;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left: pan.scrollLeft, top: pan.scrollTop, moved: false };
    pan.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    const state = drag.current;
    if (!pan || !state || state.id !== e.pointerId) return;
    const dx = e.clientX - state.x;
    const dy = e.clientY - state.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) state.moved = true;
    pan.scrollLeft = state.left - dx;
    pan.scrollTop = state.top - dy;
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.id !== e.pointerId) return;
    dragged.current = state.moved;
    drag.current = null;
  };

  // 그림 밖(어두운 면)을 누르면 닫는다 — 끌기를 마친 클릭은 빼고
  const handleStageClick = () => {
    const target = pressTarget.current;
    pressTarget.current = null;
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (!target?.closest('[data-zoom-image]')) onClose();
  };

  const image = (
    <div data-zoom-image className="relative [container-type:inline-size]">
      {/* 원본 PNG 그대로 (확대해서 읽는 화면) */}
      <Image
        src={data.src}
        width={data.width}
        height={data.height}
        alt={alt}
        unoptimized
        loading="eager"
        draggable={false}
        className="block h-auto w-full rounded-[8px] bg-surface select-none"
      />
      <MarkLayer marks={data.marks} imageWidth={data.width / density} halo={halo} />
    </div>
  );

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      // 그림 · 어두운 면을 눌러도 포커스가 대화상자 안에 남는다
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-ink/90 text-white outline-none"
    >
      <div className="flex shrink-0 items-center gap-1 py-1.5 pr-1.5 pl-4 md:gap-2 md:py-2 md:pr-3 md:pl-6">
        <p id={titleId} className="m-0 line-clamp-2 min-w-0 flex-1 text-[14px] leading-5 font-semibold md:text-[15px]">
          {caption}
        </p>
        {canZoom && (
          <button
            type="button"
            onClick={() => setActual((value) => !value)}
            className="inline-flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-[10px] px-3 text-[14px] font-semibold text-white hover:bg-white/10"
          >
            {showActual ? (
              <ZoomOut aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
            ) : (
              <ZoomIn aria-hidden="true" className="h-[18px] w-[18px]" strokeWidth={2} />
            )}
            {showActual ? '화면에 맞추기' : '원본 크기'}
          </button>
        )}
        <button
          ref={closeRef}
          type="button"
          aria-label="닫기"
          onClick={onClose}
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-white hover:bg-white/10"
        >
          <X aria-hidden="true" className="h-5 w-5" strokeWidth={2} />
        </button>
      </div>

      <div
        ref={stageRef}
        onPointerDownCapture={(e) => {
          pressTarget.current = e.target as Element;
        }}
        onClick={handleStageClick}
        // 여백은 두 방식에서 같다 (원본 크기의 이동 영역은 여백까지 덮는다) — 무대 크기가 방식에 따라 바뀌지 않게
        className="relative min-h-0 flex-1 p-3 md:px-6 md:pb-6"
      >
        {showActual ? (
          <div
            ref={panRef}
            role="region"
            aria-label="원본 크기 그림"
            aria-describedby={hintId}
            tabIndex={0}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="absolute inset-0 cursor-grab overflow-auto overscroll-contain focus-visible:outline-offset-[-2px] active:cursor-grabbing"
          >
            <div className="flex min-h-full w-max min-w-full items-center justify-center p-3 md:p-6">
              <div style={{ width: actualWidth }}>{image}</div>
            </div>
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center [container-type:size]">
            <div
              style={{
                width: `min(100cqw, calc(100cqh * ${data.width / data.height}), ${actualWidth * zoomMax}px)`,
              }}
            >
              {image}
            </div>
          </div>
        )}
      </div>

      {showActual && (
        <p id={hintId} className="m-0 shrink-0 px-4 pt-1 pb-3 text-center text-[13px] leading-[18px] text-white/80">
          끌거나 화살표 키로 움직여요
        </p>
      )}
    </div>,
    document.body
  );
}

interface HelpFigureProps {
  /** 그림 (모바일 그림이 있으면 768 이상에서만) */
  figure: HelpFigureData;
  /** 768 미만에서 쓰는 그림 (뷰포트 390 으로 찍은 같은 화면) */
  mobile?: HelpFigureData;
  alt: string;
  caption: string;
  /** PNG 픽셀 ÷ 화면 크기. 앱 캡처는 2, 포털 사진은 1 */
  density?: number;
  /** 강조 테두리 안팎에 흰 테 — 바탕이 어두운 사진(포털)에서 켠다 */
  halo?: boolean;
  /** 확대 화면에서 화면에 맞출 때 원본 크기의 몇 배까지 키우는가 (본문에서 이미 원본 크기인 작은 사진은 2) */
  zoomMax?: number;
  className?: string;
}

const SIZES = '(min-width: 1024px) 808px, 100vw';
const IMAGE_CLASS = 'block h-auto w-full rounded-[8px] bg-surface ring-1 ring-line';

/** 도움말 그림 (틀 · 강조 · 설명 · 확대) */
export function HelpFigure({
  figure,
  mobile,
  alt,
  caption,
  density = 2,
  halo = false,
  zoomMax = 1,
  className,
}: HelpFigureProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const captionId = useId();
  const wide = useWide();
  const current = mobile && !wide ? mobile : figure;

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }, []);

  const main = getImageProps({ src: figure.src, width: figure.width, height: figure.height, alt, sizes: SIZES });
  const small = mobile
    ? getImageProps({ src: mobile.src, width: mobile.width, height: mobile.height, alt, sizes: '100vw' })
    : null;

  return (
    <figure
      // Chrome 은 figcaption 으로 그림 이름을 정하지 않는다 — 설명 글자를 이름으로 직접 잇는다
      aria-labelledby={captionId}
      className={cn('relative m-0 mt-5 rounded-[14px] border border-line bg-fill p-2.5 md:p-3', className)}
      style={
        {
          // 포털 사진(모바일 짝 없음)은 캡처 스크립트의 보장 대상이 아니라 바닥 없이 화면 높이를 따른다
          '--fig-w': boxWidth(mobile ?? figure, density, mobile ? HELP_FIGURE_MIN_BOX.mobile : undefined),
          '--fig-w-md': boxWidth(figure, density, mobile ? HELP_FIGURE_MIN_BOX.desktop : undefined),
        } as React.CSSProperties
      }
    >
      {/* 그림 상자는 강조 크기의 기준(인라인 크기 컨테이너)이다 */}
      <div className={cn('relative mx-auto w-(--fig-w) [container-type:inline-size]', mobile && 'md:w-(--fig-w-md)')}>
        {small ? (
          <picture className="block">
            <source
              media={WIDE_QUERY}
              srcSet={main.props.srcSet}
              sizes={main.props.sizes}
              width={figure.width}
              height={figure.height}
            />
            {/* <picture> 안의 img 라 next/image 규칙이 보지 않는다 */}
            <img {...small.props} alt={alt} className={IMAGE_CLASS} />
          </picture>
        ) : (
          <Image src={figure.src} width={figure.width} height={figure.height} alt={alt} sizes={SIZES} className={IMAGE_CLASS} />
        )}
        {mobile ? (
          <>
            <MarkLayer marks={mobile.marks} imageWidth={mobile.width / density} halo={halo} className="md:hidden" />
            <MarkLayer marks={figure.marks} imageWidth={figure.width / density} halo={halo} className="max-md:hidden" />
          </>
        ) : (
          <MarkLayer marks={figure.marks} imageWidth={figure.width / density} halo={halo} />
        )}
      </div>

      {/* 틀 전체가 버튼 (늘 44px 이상) — 위치를 가진 요소라 뒤의 설명 줄보다 위에 그려진다 */}
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-label={`${caption} 크게 보기`}
        onClick={() => setOpen(true)}
        className="absolute inset-0 cursor-zoom-in rounded-[14px]"
      />

      {/* figcaption 은 figure 의 마지막 자식(설명으로 인정되는 자리). 확대 화면은 body 포털이라 이 뒤에 자식을 더하지 않는다 */}
      <figcaption className="mt-2.5 flex items-start justify-between gap-3">
        <span id={captionId} className="min-w-0 text-[13px] leading-[18px] text-ink-2">
          {caption}
        </span>
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center gap-1 text-[13px] leading-[18px] font-semibold text-accent"
        >
          <Maximize2 className="h-3.5 w-3.5" strokeWidth={2.25} />
          크게 보기
        </span>
      </figcaption>

      {open && (
        <ZoomDialog data={current} density={density} halo={halo} zoomMax={zoomMax} alt={alt} caption={caption} onClose={close} />
      )}
    </figure>
  );
}

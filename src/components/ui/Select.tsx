'use client';

import {
  Children,
  Fragment,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FIELD_BOX, FIELD_ERROR, FIELD_LABEL, FIELD_SIZE, fieldHelperClass, type FieldSize } from './fieldStyles';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  wrapperClassName?: string;
  /** 상자 크기: md 46·15px(기본) · sm 40·14px */
  fieldSize?: FieldSize;
  /** 오류 문구 — 주면 빨간 테두리 + aria-invalid, 아래에 12/16 안내(입력과 연결) */
  error?: string;
  /**
   * 이용자가 항목을 직접 골랐을 때 그 값으로 부른다 — 지금 값을 다시 골라도 부른다(onChange 는 값이 바뀔 때만).
   * 직접 고르기: 항목 누름 · Enter · 스페이스 · Alt+↑ · 닫힌 채 글자 입력. 고르지 않고 닫기(Escape · 바깥 누름)와
   * Tab 으로 떠나기는 아니다. 값이 바뀌는 고르기면 onChange 다음에 온다. 주지 않으면 동작은 전과 같다.
   */
  onConfirm?: (value: string) => void;
}

interface OptionItem {
  value: string;
  label: string;
  disabled: boolean;
  group?: string;
}

type Phase = 'closed' | 'open' | 'closing';

/** 목록이 사라지는 시간(ms) — globals.css 의 dropdownOut 과 같다 */
const CLOSE_MS = 100;
/** 목록 최대 높이(40px 항목 8개가 잘리지 않는 높이) · 상자와의 간격 · 화면 가장자리 여백 */
const MAX_HEIGHT = 336;
const GAP = 6;
const EDGE = 8;
/** 글자를 이어 친 것으로 보는 간격(ms) */
const TYPE_MS = 600;

const OPTION_TEXT = { md: 'text-[15px]', sm: 'text-[14px]' } as const;

function textOf(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: React.ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

/** <option> · <optgroup> 자식을 목록 데이터로 읽는다 (조각과 배열은 풀어서) */
function collectOptions(children: React.ReactNode, group?: string, groupDisabled = false, out: OptionItem[] = []) {
  Children.forEach(children, (child) => {
    if (!isValidElement<Record<string, unknown>>(child)) return;
    const props = child.props;
    if (child.type === Fragment) {
      collectOptions(props.children as React.ReactNode, group, groupDisabled, out);
    } else if (child.type === 'optgroup') {
      collectOptions(props.children as React.ReactNode, String(props.label ?? ''), groupDisabled || !!props.disabled, out);
    } else if (child.type === 'option') {
      const label = props.label != null ? String(props.label) : textOf(props.children as React.ReactNode);
      out.push({
        value: props.value != null ? String(props.value) : label,
        label,
        disabled: groupDisabled || !!props.disabled,
        group,
      });
    }
  });
  return out;
}

/**
 * 고르기 한 번의 결과: 숨긴 select 의 값을 바꿀지(change), onConfirm 에 알릴 값(confirm).
 * explicit — 이용자가 그 항목을 직접 골랐는가(Tab 으로 떠나며 가리키던 항목이 들어간 것은 아니다).
 */
export function selectCommitResult(
  option: { value: string; disabled: boolean } | undefined,
  currentValue: string,
  explicit: boolean
): { change: boolean; confirm: string | null } {
  if (!option || option.disabled) return { change: false, confirm: null };
  return { change: option.value !== currentValue, confirm: explicit ? option.value : null };
}

/** 폼에서 브라우저 검사에 걸린 첫 칸 */
function firstInvalid(form: HTMLFormElement | null) {
  return Array.from(form?.elements ?? []).find((el) => {
    const control = el as HTMLSelectElement;
    return control.willValidate === true && !control.validity.valid;
  });
}

/**
 * 폼과 필터에 쓰는 선택 입력 (v2: 1px Control 테두리 상자, 둥글기 10).
 *
 * 브라우저 기본 목록 대신 직접 그린 목록(흰 패널 · 1px Line · 둥글기 12 · shadow-float)을 띄운다.
 * - 보이는 것은 버튼(role="combobox")과 목록(role="listbox")이다. 포커스는 늘 버튼에 있고 목록 항목은 aria-activedescendant 로 가리킨다.
 * - 값의 주인은 숨긴 <select> 다: id · name · required · value · ref 가 여기에 붙고, 고르면 이 요소에서 진짜 input · change 이벤트가 난다.
 *   그래서 호출처의 onChange(e.target.value · e.target.name), 폼 검사(form.elements), <label htmlFor> 가 그대로 동작한다.
 * - 숨긴 <select> 로 오는 포커스 요청(ref.focus() · getElementById(id).focus())은 보이는 버튼으로 넘긴다.
 * - 목록은 가장 가까운 모달(없으면 body)에 포털로 붙여 스크롤 영역에 잘리지 않고, 아래 자리가 모자라면 위로 연다.
 * - className 은 보이는 버튼에 붙는다 (너비 · 높이 · 글자).
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      label,
      id,
      className,
      wrapperClassName,
      fieldSize = 'md',
      error,
      children,
      value,
      defaultValue,
      onChange,
      onConfirm,
      disabled,
      'aria-label': ariaLabel,
      'aria-labelledby': ariaLabelledBy,
      'aria-describedby': ariaDescribedBy,
      'aria-invalid': ariaInvalid,
      ...props
    },
    ref
  ) => {
    const generatedId = useId();
    const selectId = id ?? generatedId;
    const triggerId = `${selectId}-trigger`;
    const labelId = `${selectId}-label`;
    const listboxId = `${selectId}-listbox`;
    const errorId = `${selectId}-desc`;

    const selectRef = useRef<HTMLSelectElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    /** 자리를 잡는 바깥 상자(fixed) — 움직임은 안쪽 목록에만 주어 자리 계산이 흔들리지 않게 한다 */
    const popupRef = useRef<HTMLDivElement>(null);
    const listRef = useRef<HTMLDivElement>(null);
    const typed = useRef({ text: '', at: 0 });
    useImperativeHandle(ref, () => selectRef.current as HTMLSelectElement, []);

    const options = useMemo(() => collectOptions(children), [children]);

    // 값: 주어지면 그 값(제어), 아니면 숨긴 select 의 값을 따라간다(비제어)
    const [innerValue, setInnerValue] = useState(() => (defaultValue != null ? String(defaultValue) : undefined));
    const current = value != null ? String(value) : innerValue;
    // 맞는 항목이 없으면 브라우저 select 처럼 고를 수 있는 첫 항목을 보인다
    const matched = options.findIndex((o) => o.value === current);
    const selectedIndex = matched >= 0 ? matched : options.findIndex((o) => !o.disabled);
    const selected = options[selectedIndex] ?? options[0];

    const [phase, setPhase] = useState<Phase>('closed');
    const [activeIndex, setActiveIndex] = useState(-1);
    // 열 때 정한다: 목록을 붙일 곳(가장 가까운 모달, 없으면 body)과 바깥 라벨로 지은 이름
    const [popup, setPopup] = useState<{ container: Element; labelledBy?: string } | null>(null);
    // 브라우저 검사(required)에 걸렸을 때: 숨긴 select 에는 말풍선을 띄울 수 없으니 여기서 문구를 보인다
    const [missing, setMissing] = useState(false);
    const isOpen = phase === 'open';
    const shownError = error ?? (missing ? '항목을 선택해주세요.' : undefined);

    // 열린 채 쓸 수 없게 되면(disabled) 바로 닫는다
    if (disabled && phase !== 'closed') setPhase('closed');

    // ── 숨긴 select 와 보이는 버튼 잇기 ──────────────────────────────────────
    // 포커스 요청은 버튼으로 넘긴다 (숨긴 요소는 포커스를 받을 수 없다)
    useLayoutEffect(() => {
      const el = selectRef.current;
      if (!el) return;
      el.focus = (focusOptions?: FocusOptions) => triggerRef.current?.focus(focusOptions);
      return () => {
        delete (el as { focus?: unknown }).focus;
      };
    }, []);

    // 바깥에서 <label htmlFor={id}> 로 이름을 준 경우 그 라벨을 버튼의 이름으로 잇는다 (React 가 관리하지 않는 속성이라 직접 쓴다)
    const ownName = !!(label || ariaLabel || ariaLabelledBy);
    useLayoutEffect(() => {
      const trigger = triggerRef.current;
      if (ownName || !trigger) return;
      const ids = Array.from(selectRef.current?.labels ?? []).map((el, i) => {
        if (!el.id) el.id = `${selectId}-label-${i}`;
        return el.id;
      });
      if (ids.length) trigger.setAttribute('aria-labelledby', ids.join(' '));
      return () => trigger.removeAttribute('aria-labelledby');
    }, [ownName, selectId]);

    const close = useCallback(() => setPhase((prev) => (prev === 'open' ? 'closing' : prev)), []);

    const open = (index = selectedIndex) => {
      const trigger = triggerRef.current;
      if (disabled || !trigger || options.length === 0) return;
      setPopup({
        container: trigger.closest('[aria-modal="true"]') ?? document.body,
        labelledBy: trigger.getAttribute('aria-labelledby') ?? undefined,
      });
      setActiveIndex(index);
      setPhase('open');
    };

    // 닫히는 움직임이 끝나면 목록을 뗀다 (그 사이 다시 열면 취소된다)
    useEffect(() => {
      if (phase !== 'closing') return;
      const timer = window.setTimeout(() => setPhase('closed'), CLOSE_MS);
      return () => window.clearTimeout(timer);
    }, [phase]);

    /**
     * 고르기: 값이 바뀌면 숨긴 select 의 값을 바꾸고 브라우저가 내는 것과 같은 input · change 를 낸다.
     * 직접 고른 것(explicit)이면 같은 값이어도 onConfirm 에 알린다.
     */
    const commit = (index: number, explicit = true) => {
      const el = selectRef.current;
      if (!el) return;
      const result = selectCommitResult(options[index], el.value, explicit);
      if (result.change) {
        el.value = options[index].value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      if (result.confirm !== null) onConfirm?.(result.confirm);
    };

    /** from 에서 delta 방향으로 고를 수 있는 다음 항목 (없으면 from) */
    const step = (from: number, delta: 1 | -1) => {
      for (let i = from + delta; i >= 0 && i < options.length; i += delta) {
        if (!options[i].disabled) return i;
      }
      return from;
    };
    /** 고를 수 있는 첫(1) · 끝(-1) 항목 */
    const edge = (delta: 1 | -1) => step(delta === 1 ? -1 : options.length, delta);
    /** from 에서 count 만큼 건너뛴 자리 — 고를 수 없는 항목이면 가까운 쪽으로 */
    const jump = (from: number, count: number) => {
      const target = Math.min(Math.max(from + count, 0), options.length - 1);
      if (!options[target]?.disabled) return target;
      const near = step(target, count > 0 ? -1 : 1);
      return near === target ? from : near;
    };

    /** 글자를 쳐서 찾기: 이어 친 글자로 시작하는 항목 (같은 글자를 거듭 치면 다음 항목으로) */
    const findTyped = (key: string, from: number) => {
      const now = Date.now();
      const buffer = typed.current;
      buffer.text = now - buffer.at > TYPE_MS ? key : buffer.text + key;
      buffer.at = now;
      const query = buffer.text.toLowerCase();
      const repeated = query.split('').every((ch) => ch === query[0]);
      const needle = repeated ? query[0] : query;
      const start = repeated ? from + 1 : Math.max(from, 0);
      for (let n = 0; n < options.length; n += 1) {
        const i = (start + n) % options.length;
        if (!options[i].disabled && options[i].label.toLowerCase().startsWith(needle)) return i;
      }
      return -1;
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled || e.ctrlKey || e.metaKey) return;
      const typing = e.key.length === 1 && !e.altKey && (e.key !== ' ' || Date.now() - typed.current.at < TYPE_MS);
      if (typing) {
        e.preventDefault();
        const found = findTyped(e.key, isOpen ? activeIndex : selectedIndex);
        if (found < 0) return;
        if (isOpen) setActiveIndex(found);
        else commit(found);
        return;
      }

      if (!isOpen) {
        switch (e.key) {
          case 'ArrowDown':
          case 'ArrowUp':
          case 'Enter':
          case ' ':
            e.preventDefault();
            open();
            break;
          case 'Home':
            e.preventDefault();
            open(edge(1));
            break;
          case 'End':
            e.preventDefault();
            open(edge(-1));
            break;
        }
        return;
      }

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setActiveIndex((i) => step(i, 1));
          break;
        case 'ArrowUp':
          e.preventDefault();
          if (e.altKey) {
            commit(activeIndex);
            close();
          } else {
            setActiveIndex((i) => step(i, -1));
          }
          break;
        case 'PageDown':
          e.preventDefault();
          setActiveIndex((i) => jump(i, 8));
          break;
        case 'PageUp':
          e.preventDefault();
          setActiveIndex((i) => jump(i, -8));
          break;
        case 'Home':
          e.preventDefault();
          setActiveIndex(edge(1));
          break;
        case 'End':
          e.preventDefault();
          setActiveIndex(edge(-1));
          break;
        case 'Enter':
        case ' ':
          e.preventDefault();
          commit(activeIndex);
          close();
          break;
        case 'Tab':
          // 가리키던 항목을 고르고 닫는다(직접 고른 것은 아니다 — onConfirm 없음). 포커스 이동은 브라우저에 맡긴다
          commit(activeIndex, false);
          close();
          break;
      }
    };

    // ── 열려 있는 동안 ───────────────────────────────────────────────────────
    /** 목록을 버튼 아래(자리가 모자라면 위)에 놓는다 — 다시 그리지 않도록 스타일을 직접 쓴다 */
    const place = useCallback(() => {
      const trigger = triggerRef.current;
      const popup = popupRef.current;
      const list = listRef.current;
      if (!trigger || !popup || !list) return;
      const box = trigger.getBoundingClientRect();
      const viewWidth = document.documentElement.clientWidth;
      const viewHeight = window.innerHeight;

      // 조상에 transform 이 있으면 fixed 의 기준이 화면이 아니다 — 원점에 놓아 보고 어긋난 만큼 뺀다
      popup.style.left = '0px';
      popup.style.top = '0px';
      popup.style.minWidth = `${box.width}px`;
      popup.style.maxWidth = `${Math.max(Math.min(viewWidth - EDGE * 2, Math.max(box.width, 360)), 0)}px`;
      list.style.maxHeight = 'none';
      const origin = popup.getBoundingClientRect();
      const natural = Math.min(origin.height, MAX_HEIGHT);

      const below = viewHeight - box.bottom - GAP - EDGE;
      const above = box.top - GAP - EDGE;
      const upward = below < Math.min(natural, 200) && above > below;
      const limit = Math.min(Math.max(upward ? above : below, 96), MAX_HEIGHT);
      const height = Math.min(natural, limit);
      const left = Math.min(Math.max(box.left, EDGE), Math.max(viewWidth - EDGE - origin.width, EDGE));
      const top = upward ? box.top - GAP - height : box.bottom + GAP;

      list.style.maxHeight = `${limit}px`;
      popup.style.left = `${left - origin.left}px`;
      popup.style.top = `${top - origin.top}px`;
      list.dataset.side = upward ? 'top' : 'bottom';
    }, []);

    // 열릴 때: 자리 잡고, 고른 항목이 목록 가운데쯤 보이게 한다
    useLayoutEffect(() => {
      if (!isOpen) return;
      place();
      const list = listRef.current;
      const item = list?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (list && item) list.scrollTop = item.offsetTop - (list.clientHeight - item.offsetHeight) / 2;
    }, [isOpen, place]);

    // 가리키는 항목이 목록 스크롤 밖이면 보이게 한다
    useEffect(() => {
      if (!isOpen || activeIndex < 0) return;
      document.getElementById(`${listboxId}-o${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
    }, [isOpen, activeIndex, listboxId]);

    useEffect(() => {
      if (!isOpen) return;
      const trigger = triggerRef.current;
      if (!trigger) return;

      // 바깥을 누르면 닫는다 (사파리는 버튼을 눌러도 포커스를 주지 않아 blur 만으로는 모자라다)
      const onPointerDown = (e: PointerEvent) => {
        const target = e.target as Node;
        if (!trigger.contains(target) && !popupRef.current?.contains(target)) close();
      };
      // Escape 는 목록만 닫는다 — 대화상자 · 수강 계획의 document/window Escape 로 올라가지 않게 버튼에서 멈춘다
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        close();
      };
      // 화면이 움직이면 버튼을 따라간다 (목록 안 스크롤은 제외)
      let frame = 0;
      const follow = (e: Event) => {
        if (e.target instanceof Node && popupRef.current?.contains(e.target)) return;
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(place);
      };

      document.addEventListener('pointerdown', onPointerDown, true);
      trigger.addEventListener('keydown', onKeyDown);
      window.addEventListener('scroll', follow, true);
      window.addEventListener('resize', follow);
      return () => {
        document.removeEventListener('pointerdown', onPointerDown, true);
        trigger.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('scroll', follow, true);
        window.removeEventListener('resize', follow);
        cancelAnimationFrame(frame);
      };
    }, [isOpen, close, place]);

    const invalid = !!shownError || ariaInvalid === true || ariaInvalid === 'true';
    const describedBy = [ariaDescribedBy, shownError ? errorId : undefined].filter(Boolean).join(' ') || undefined;
    const labelledBy = ariaLabelledBy ?? (label ? labelId : undefined);

    return (
      <div className={cn('min-w-0', wrapperClassName)}>
        {label && (
          <label id={labelId} htmlFor={selectId} className={FIELD_LABEL}>
            {label}
          </label>
        )}
        <select
          {...props}
          ref={selectRef}
          id={selectId}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-hidden="true"
          tabIndex={-1}
          className="hidden"
          onChange={(e) => {
            setInnerValue(e.target.value);
            setMissing(false);
            onChange?.(e);
          }}
          // 라벨을 누르면 브라우저가 이 요소를 누른 것으로 친다 — 버튼에 포커스를 준다
          onClick={() => triggerRef.current?.focus()}
          // 브라우저 검사에 걸리면 말풍선 대신 아래 문구를 보이고, 걸린 첫 칸이면 포커스를 가져온다
          onInvalid={(e) => {
            e.preventDefault();
            setMissing(true);
            if (firstInvalid(e.currentTarget.form) === e.currentTarget) triggerRef.current?.focus();
          }}
        >
          {children}
        </select>
        <button
          ref={triggerRef}
          id={triggerId}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={isOpen ? listboxId : undefined}
          aria-activedescendant={isOpen && activeIndex >= 0 ? `${listboxId}-o${activeIndex}` : undefined}
          aria-label={ariaLabel}
          // 이름을 따로 받지 않았으면 위 효과가 바깥 라벨로 aria-labelledby 를 쓴다 — 그때는 이 속성을 건드리지 않는다
          {...(ownName ? { 'aria-labelledby': labelledBy } : null)}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          aria-required={props.required || undefined}
          disabled={disabled}
          onClick={(e) => {
            e.currentTarget.focus();
            if (isOpen) close();
            else open();
          }}
          onKeyDown={handleKeyDown}
          // 스페이스는 keydown 에서 처리했다 — keyup 에 이어지는 버튼 클릭을 막는다
          onKeyUp={(e) => {
            if (e.key === ' ') e.preventDefault();
          }}
          onBlur={close}
          className={cn(
            'flex max-w-full cursor-pointer items-center justify-between gap-2 text-left',
            FIELD_BOX,
            FIELD_SIZE[fieldSize],
            shownError && FIELD_ERROR,
            className
          )}
        >
          <span className="min-w-0 truncate">{selected?.label ?? ''}</span>
          <ChevronDown
            aria-hidden="true"
            strokeWidth={2}
            className={cn(
              'h-[18px] w-[18px] shrink-0 text-ink-2 transition-transform duration-150 ease-out',
              isOpen && 'rotate-180'
            )}
          />
        </button>
        {shownError && (
          <p id={errorId} className={fieldHelperClass(true)}>
            {shownError}
          </p>
        )}

        {phase !== 'closed' &&
          popup &&
          createPortal(
            <div
              ref={popupRef}
              // 목록을 눌러도 포커스는 버튼에 남는다
              onMouseDown={(e) => e.preventDefault()}
              className={cn('fixed z-[60] w-max', !isOpen && 'pointer-events-none')}
            >
              <div
                ref={listRef}
                id={listboxId}
                role="listbox"
                aria-label={ariaLabel}
                aria-labelledby={ownName ? labelledBy : popup.labelledBy}
                className={cn(
                  'overflow-y-auto overscroll-contain rounded-[12px] border border-line bg-surface p-1 shadow-float',
                  isOpen ? 'animate-dropdown-in' : 'animate-dropdown-out'
                )}
              >
                {options.map((option, index) => {
                  const isSelected = index === selectedIndex;
                  const groupHead = option.group && option.group !== options[index - 1]?.group ? option.group : null;
                  return (
                    <Fragment key={`${index}-${option.value}`}>
                      {groupHead && (
                        <div role="presentation" className="px-3 pt-3 pb-1 text-[12px] leading-4 font-semibold text-ink-2">
                          {groupHead}
                        </div>
                      )}
                      <div
                        id={`${listboxId}-o${index}`}
                        role="option"
                        aria-selected={isSelected}
                        aria-disabled={option.disabled || undefined}
                        onMouseMove={() => {
                          if (!option.disabled && index !== activeIndex) setActiveIndex(index);
                        }}
                        onClick={() => {
                          if (option.disabled) return;
                          commit(index);
                          close();
                        }}
                        className={cn(
                          'flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-[8px] px-3 py-2 leading-5 max-md:min-h-11',
                          'transition-colors duration-100 ease-out',
                          OPTION_TEXT[fieldSize],
                          isSelected ? 'font-semibold text-accent' : 'font-medium text-ink',
                          index === activeIndex && 'bg-fill',
                          option.disabled && 'cursor-not-allowed text-ink-2 opacity-60'
                        )}
                      >
                        <span className="min-w-0">{option.label}</span>
                        <Check
                          aria-hidden="true"
                          strokeWidth={2.25}
                          className={cn('h-4 w-4 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
                        />
                      </div>
                    </Fragment>
                  );
                })}
              </div>
            </div>,
            popup.container
          )}
      </div>
    );
  }
);
Select.displayName = 'Select';

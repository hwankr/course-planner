'use client';

import { useState, useRef, useEffect, useId } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import { FIELD_BOX, FIELD_ERROR, FIELD_LABEL, FIELD_SIZE, type FieldSize } from './fieldStyles';

export interface SearchableSelectOption {
  value: string;
  label: string;
  group?: string;
}

export interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** 입력 id. 외부 <label htmlFor>와 연결할 때 지정한다. 생략하면 자동 생성. */
  id?: string;
  /** 보이는 라벨 (13/18 600 Ink). 생략하면 호출처가 라벨을 직접 제공한다. */
  label?: string;
  /** 상자 크기: md 46·15px(기본) · sm 40·14px */
  fieldSize?: FieldSize;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  /** 입력 검증 실패 — 테두리를 Negative 로 그리고 보조기기에 알린다 (생략하면 기존과 같음) */
  'aria-invalid'?: boolean;
  /** 도움말 · 오류 안내 요소 id (생략하면 기존과 같음) */
  'aria-describedby'?: string;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = '선택하세요',
  disabled = false,
  className = '',
  id,
  label,
  fieldSize = 'md',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
}: SearchableSelectProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-listbox`;
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedOption = options.find(opt => opt.value === value);

  // Filter options by search term
  const filteredOptions = options.filter(opt =>
    opt.label.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Group filtered options
  const groupedOptions: Record<string, SearchableSelectOption[]> = {};
  const ungroupedOptions: SearchableSelectOption[] = [];

  filteredOptions.forEach(opt => {
    if (opt.group) {
      if (!groupedOptions[opt.group]) {
        groupedOptions[opt.group] = [];
      }
      groupedOptions[opt.group].push(opt);
    } else {
      ungroupedOptions.push(opt);
    }
  });

  // 화면에 그려지는 순서 그대로 (그룹 없는 항목 → 그룹별 항목). 방향키 이동 기준.
  const orderedOptions = [
    ...ungroupedOptions,
    ...Object.keys(groupedOptions).flatMap(group => groupedOptions[group]),
  ];
  const getOptionId = (index: number) => `${listboxId}-o${index}`;

  // Click outside to close
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Keyboard: Escape to close
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && isOpen) {
        setIsOpen(false);
        setSearchTerm('');
        inputRef.current?.blur();
      }
    }

    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleInputClick = () => {
    if (!disabled && !isOpen) {
      setActiveIndex(-1);
      setIsOpen(true);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value);
    setActiveIndex(-1);
    setIsOpen(true);
  };

  // 키보드 선택은 포커스를 입력에 남겨 둔다 (마우스 선택은 기존처럼 blur).
  const handleOptionClick = (optionValue: string, keepFocus = false) => {
    onChange(optionValue);
    setIsOpen(false);
    setSearchTerm('');
    if (!keepFocus) inputRef.current?.blur();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setSearchTerm('');
    inputRef.current?.focus();
  };

  const displayValue = isOpen ? searchTerm : (selectedOption?.label || '');
  const isListOpen = isOpen && !disabled;
  const activeOption = isListOpen ? orderedOptions[activeIndex] : undefined;

  // Keyboard: 방향키로 열기·이동, Enter로 선택, Tab으로 닫기 (Escape는 위에서 처리)
  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    const lastIndex = orderedOptions.length - 1;

    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault();
        const isDown = e.key === 'ArrowDown';
        if (!isListOpen) {
          const selectedIndex = orderedOptions.findIndex(opt => opt.value === value);
          setActiveIndex(selectedIndex >= 0 ? selectedIndex : isDown ? 0 : lastIndex);
          setIsOpen(true);
        } else if (lastIndex >= 0) {
          setActiveIndex(prev =>
            isDown
              ? Math.min(prev + 1, lastIndex)
              : prev < 0 ? lastIndex : Math.max(prev - 1, 0)
          );
        }
        break;
      }
      case 'Enter':
        if (isListOpen) {
          e.preventDefault();
          if (activeOption) handleOptionClick(activeOption.value, true);
        }
        break;
      case 'Tab':
        if (isListOpen) {
          setIsOpen(false);
          setSearchTerm('');
        }
        break;
    }
  };

  // 활성 항목이 목록 스크롤 밖에 있으면 보이게 한다.
  useEffect(() => {
    if (!isListOpen || activeIndex < 0) return;
    document.getElementById(`${listboxId}-o${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [isListOpen, activeIndex, listboxId]);

  const renderOption = (option: SearchableSelectOption) => {
    const index = orderedOptions.indexOf(option);
    return (
      <button
        key={option.value}
        id={getOptionId(index)}
        type="button"
        role="option"
        tabIndex={-1}
        aria-selected={option.value === value}
        onClick={() => handleOptionClick(option.value)}
        onMouseEnter={() => setActiveIndex(index)}
        // Select 목록 항목과 같은 모양: 고른 항목은 Accent 글자 + 체크
        className={cn(
          'flex w-full min-h-[44px] items-center justify-between gap-3 rounded-[8px] px-3 text-left text-[15px] hover:bg-fill',
          index === activeIndex && 'bg-fill',
          option.value === value ? 'font-semibold text-accent' : 'font-medium text-ink'
        )}
      >
        <span className="min-w-0">{option.label}</span>
        <Check
          aria-hidden="true"
          strokeWidth={2.25}
          className={cn('h-4 w-4 shrink-0', option.value === value ? 'opacity-100' : 'opacity-0')}
        />
      </button>
    );
  };

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      {label && (
        <label
          htmlFor={inputId}
          className={FIELD_LABEL}
        >
          {label}
        </label>
      )}
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isListOpen}
          aria-controls={isListOpen ? listboxId : undefined}
          aria-activedescendant={activeOption ? getOptionId(activeIndex) : undefined}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          autoComplete="off"
          value={displayValue}
          onChange={handleInputChange}
          onClick={handleInputClick}
          onKeyDown={handleInputKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          className={cn('flex', FIELD_BOX, FIELD_SIZE[fieldSize], 'pr-12', ariaInvalid && FIELD_ERROR)}
        />
        {value && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="선택 해제"
            // 조작 영역: 입력 오른쪽 44px 폭 × 입력 높이(46 / 모바일 44)의 자기 칸. 보이는 32px 모양은 그 안 가운데.
            // 입력 글자는 pr-12(48px)에서 멈춰 이 칸 아래로 들어가지 않는다(입력 글자 영역을 가로채지 않음).
            className="group absolute inset-y-0 right-0 inline-flex w-11 items-center justify-center text-ink-2 hover:text-ink focus-visible:outline-none"
          >
            <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] group-hover:bg-fill group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-solid group-focus-visible:outline-accent">
            <svg
              className="h-4 w-4"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
            </span>
          </button>
        )}
      </div>

      {isListOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={label ?? ariaLabel}
          aria-labelledby={label || ariaLabel ? undefined : ariaLabelledBy}
          className="animate-dropdown-in absolute z-50 mt-1.5 max-h-60 w-full overflow-y-auto overscroll-contain rounded-[12px] border border-line bg-surface p-1 shadow-float"
        >
          {filteredOptions.length === 0 ? (
            <div role="presentation" className="px-4 py-3 text-[13px] leading-[18px] text-ink-2 text-center">
              검색 결과가 없습니다.
            </div>
          ) : (
            <>
              {/* Ungrouped options */}
              {ungroupedOptions.map(renderOption)}

              {/* Grouped options */}
              {Object.keys(groupedOptions).map((group, index) => (
                <div key={group} role="group" aria-labelledby={`${listboxId}-g${index}`}>
                  <div
                    id={`${listboxId}-g${index}`}
                    role="presentation"
                    className="px-3 pt-3 pb-1 text-[12px] leading-4 font-semibold text-ink-2"
                  >
                    {group}
                  </div>
                  {groupedOptions[group].map(renderOption)}
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

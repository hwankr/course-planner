'use client';

import { useToastStore } from '@/stores/toastStore';

// v2: 떠 있는 요소라 흰 패널(1px Line, 둥글기 12) + 최소 그림자(shadow-float) 하나만 쓴다.
// 행동 버튼은 글자 버튼(hover 시 Fill 면), 상태는 글자색으로.
const typeStyles = {
  success: {
    actionText: 'text-positive',
  },
  info: {
    actionText: 'text-accent',
  },
  warning: {
    actionText: 'text-negative-strong',
  },
};

export function Toast() {
  const { toasts, removeToast } = useToastStore();

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-[100px] md:bottom-6 inset-x-0 z-50 pointer-events-none"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col-reverse gap-2 mx-5 sm:mx-auto sm:max-w-sm">
        {toasts.map((toast) => {
          const styles = typeStyles[toast.type];
          return (
            <div
              key={toast.id}
              className="pointer-events-auto rounded-[12px] border border-line bg-surface px-4 py-3 shadow-float animate-fade-in"
            >
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] leading-5 font-semibold text-ink truncate">
                    {toast.message}
                  </div>
                  {toast.graduationDelta ? (
                    <div className="mt-1 space-y-1">
                      {toast.graduationDelta.categoryPct && (
                        <div className="flex items-center gap-1.5 text-[12px] leading-4">
                          <span className="text-ink-2 w-7 flex-shrink-0">
                            {['복수전공', '부전공'].includes(toast.graduationDelta.categoryLabel) ? toast.graduationDelta.categoryLabel : toast.graduationDelta.categoryLabel.startsWith('전공') ? '전공' : '교양'}
                          </span>
                          <div className="flex-1 h-1.5 bg-line rounded-[3px] overflow-hidden relative">
                            <div
                              className="h-full bg-accent-mid absolute inset-y-0 left-0"
                              style={{ width: `${toast.graduationDelta.categoryPct.after}%` }}
                            />
                            <div
                              className="h-full bg-accent relative"
                              style={{ width: `${toast.graduationDelta.categoryPct.before}%` }}
                            />
                          </div>
                          <span className="text-ink font-semibold tabular-nums text-[12px] w-16 text-right flex-shrink-0">
                            {toast.graduationDelta.categoryCredits ? `${toast.graduationDelta.categoryCredits.after}/${toast.graduationDelta.categoryCredits.required}` : `${toast.graduationDelta.categoryPct.before}→${toast.graduationDelta.categoryPct.after}%`}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 text-[12px] leading-4">
                        <span className="text-ink-2 w-auto flex-shrink-0">{toast.graduationDelta.secondRowLabel}</span>
                        <div className="flex-1 h-1.5 bg-line rounded-[3px] overflow-hidden relative">
                          <div
                            className="h-full bg-accent-mid absolute inset-y-0 left-0"
                            style={{ width: `${toast.graduationDelta.secondRowPct.after}%` }}
                          />
                          <div
                            className="h-full bg-accent relative"
                            style={{ width: `${toast.graduationDelta.secondRowPct.before}%` }}
                          />
                        </div>
                        <span className="text-ink font-semibold tabular-nums text-[12px] w-16 text-right flex-shrink-0">
                          {toast.graduationDelta.secondRowCredits ? `${toast.graduationDelta.secondRowCredits.after}/${toast.graduationDelta.secondRowCredits.required}` : `${toast.graduationDelta.secondRowPct.before}→${toast.graduationDelta.secondRowPct.after}%`}
                        </span>
                      </div>
                    </div>
                  ) : toast.description ? (
                    <div className="text-[13px] leading-[18px] text-ink-2 mt-0.5">
                      {toast.description}
                    </div>
                  ) : null}
                </div>
                {/* 조작 영역 44: 두 버튼 모두 44px 상자(행동은 높이 44, 닫기는 44×44)이고 보이는 32px 모양은 그 안 가운데.
                    위아래 음수 마진(-6)은 토스트 안쪽 여백(12) 안에서만 쓰여 줄 높이를 32로 유지한다.
                    가로 음수 마진은 두지 않아 두 상자 사이에 실제 간격 8px이 남는다(서로의 보이는 모양을 가로채지 않음). */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  {toast.action && (
                    <button
                      type="button"
                      onClick={() => {
                        toast.action!.onClick();
                        removeToast(toast.id);
                      }}
                      className={`group -my-1.5 inline-flex min-h-11 items-center focus-visible:outline-none ${styles.actionText}`}
                    >
                      <span className="inline-flex min-h-8 items-center rounded-[8px] px-2 text-[13px] font-semibold group-hover:bg-fill group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-solid group-focus-visible:outline-accent">
                        {toast.action.label}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => removeToast(toast.id)}
                    className="group -my-1.5 -mr-1.5 inline-flex h-11 w-11 items-center justify-center text-ink-2 hover:text-ink focus-visible:outline-none"
                    aria-label="닫기"
                  >
                    <span aria-hidden="true" className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] group-hover:bg-fill group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-solid group-focus-visible:outline-accent">
                    <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor">
                      <path
                        fillRule="evenodd"
                        d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                        clipRule="evenodd"
                      />
                    </svg>
                    </span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

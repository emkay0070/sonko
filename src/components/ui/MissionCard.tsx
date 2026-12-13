import React from 'react';
import { Check } from 'lucide-react';
import { RewardIndicator } from './RewardIndicator';
import { UI_BORDER, UI_CONTROL, UI_PROGRESS, UI_SURFACE, UI_TEXT } from './tokens';

export interface MissionCardProps {
  kicker?: string;
  title: string;
  progressCurrent: number;
  progressTarget: number;
  unitLabel?: string;
  rewardAmount: number;
  completed: boolean;
  rerolled?: boolean;
  icon?: React.ReactNode;
  onStart?: () => void;
  startAriaLabel?: string;
  footer?: React.ReactNode;
  className?: string;
}

export function MissionCard({
  kicker = 'Daily Mission',
  title,
  progressCurrent,
  progressTarget,
  unitLabel,
  rewardAmount,
  completed,
  rerolled = false,
  icon,
  onStart,
  startAriaLabel,
  footer,
  className = '',
}: MissionCardProps) {
  const clamped = Math.min(progressTarget, Math.max(0, progressCurrent));
  const pct = Math.round((clamped / Math.max(1, progressTarget)) * 100);

  const headerBody = (
    <div className="flex flex-col gap-3 w-full">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3.5 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              completed
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : 'bg-amber-400/15 border-amber-400/35 text-amber-300'
            }`}
          >
            {completed ? <Check className="w-4 h-4" aria-hidden="true" /> : icon}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  completed ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {kicker}
              </span>
              {completed ? (
                <span className="text-[10px] font-semibold text-emerald-300/90">
                  · Completed
                </span>
              ) : (
                <span className={`text-[10px] ${UI_TEXT.monoNum} text-[#E5D3BE]/65`}>
                  · {clamped}/{progressTarget}
                  {unitLabel ? ` ${unitLabel}` : ''}
                </span>
              )}
              {rerolled && (
                <span className="text-[10px] font-medium text-amber-200/75">
                  · Rerolled
                </span>
              )}
            </div>

            <div className="font-display font-bold text-sm text-[#FAF3E8] leading-snug mt-0.5">
              {title}
            </div>
          </div>
        </div>

        <RewardIndicator
          amount={rewardAmount}
          variant={completed ? 'claimed' : 'chip'}
        />
      </div>

      <div className={`h-1.5 ${UI_PROGRESS.track}`}>
        <div
          className={completed ? UI_PROGRESS.fillComplete : UI_PROGRESS.fillActive}
          style={{ width: `${completed ? 100 : pct}%` }}
        />
      </div>
    </div>
  );

  return (
    <section
      aria-label={`${kicker}: ${title}`}
      className={`w-full rounded-2xl border transition-colors ${
        completed
          ? `bg-emerald-950/90 ${UI_BORDER.complete} p-4`
          : 'bg-[#0E0B0A]/92 border-amber-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_12px_28px_-10px_rgba(0,0,0,0.65)]'
      } ${className}`}
    >
      {!completed && onStart ? (
        <button
          type="button"
          onClick={onStart}
          aria-label={
            startAriaLabel ?? `Active ${kicker}: ${title}. Reward: ${rewardAmount} Cowries`
          }
          className={`w-full text-left p-4 rounded-2xl hover:bg-white/[0.05] transition-colors cursor-pointer ${UI_CONTROL.focusRing}`}
        >
          {headerBody}
        </button>
      ) : (
        <div className={completed ? '' : 'p-4'}>{headerBody}</div>
      )}

      {!completed && footer && (
        <div className="px-4 pb-3.5 pt-1 border-t border-white/10">
          {footer}
        </div>
      )}
    </section>
  );
}

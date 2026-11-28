import React from 'react';
import { UI_BORDER, UI_CONTROL, UI_PROGRESS, UI_TEXT } from './tokens';

export type ProgressCardState =
  | 'active'
  | 'honored'
  | 'completed'
  | 'available'
  | 'locked';

export interface ProgressCardProps {
  kicker?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  reward?: React.ReactNode;
  status?: React.ReactNode;
  progress?: { current: number; target: number };
  state?: ProgressCardState;
  onClick?: () => void;
  className?: string;
}

export function ProgressCard({
  kicker,
  title,
  description,
  icon,
  reward,
  status,
  progress,
  state = 'available',
  onClick,
  className = '',
}: ProgressCardProps) {
  const containerStateClasses: Record<ProgressCardState, string> = {
    active:
      'bg-gradient-to-br from-amber-500/18 via-white/[0.05] to-black/30 border-amber-400/85 shadow-[0_8px_24px_-10px_rgba(245,158,11,0.45)]',
    honored:
      'bg-gradient-to-br from-amber-500/12 via-white/[0.05] to-white/[0.02] border-amber-400/60',
    completed: 'bg-emerald-950/35 border-emerald-400/40',
    available: `bg-white/[0.045] ${UI_BORDER.default}`,
    locked: `bg-black/30 ${UI_BORDER.subtle}`,
  };

  const iconBoxClasses: Record<ProgressCardState, string> = {
    active: 'bg-amber-400/20 border-amber-400/55 text-amber-300',
    honored: 'bg-amber-400/18 border-amber-400/50 text-amber-300',
    completed: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-300',
    available: 'bg-amber-400/15 border-amber-400/30 text-amber-300',
    locked: 'bg-white/[0.04] border-white/10 text-[#E5D3BE]/45',
  };

  const clamped = progress
    ? Math.min(progress.target, Math.max(0, progress.current))
    : 0;
  const fillPct =
    progress && progress.target > 0
      ? Math.round((clamped / progress.target) * 100)
      : 0;

  const content = (
    <>
      {icon && (
        <div
          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${iconBoxClasses[state]}`}
        >
          {icon}
        </div>
      )}

      <div className="min-w-0 flex-1 flex flex-col gap-1.5">
        {(kicker || (reward && !title)) && (
          <div className="flex items-center justify-between gap-2">
            {kicker && <div className="min-w-0">{kicker}</div>}
            {status && <div className="shrink-0">{status}</div>}
          </div>
        )}

        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">{title}</div>
          {reward && <div className="shrink-0">{reward}</div>}
        </div>

        {description && (
          <p className="text-xs text-[#E5D3BE]/75 leading-relaxed">{description}</p>
        )}

        {(progress || (!kicker && status)) && (
          <div className="pt-1 flex items-center justify-between gap-2">
            {progress && progress.target > 1 ? (
              <div className="flex-1 flex items-center gap-2.5">
                <div className={`flex-1 h-1.5 ${UI_PROGRESS.track}`}>
                  <div
                    className={
                      state === 'completed'
                        ? UI_PROGRESS.fillComplete
                        : 'h-full bg-amber-400/80 transition-[width] duration-300'
                    }
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
                <span className={`text-[11px] ${UI_TEXT.monoNum} text-[#E5D3BE]/65 shrink-0`}>
                  {clamped}/{progress.target}
                </span>
              </div>
            ) : (
              status
            )}
          </div>
        )}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`text-left p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer flex items-start gap-4 hover:bg-white/[0.08] hover:border-amber-400/55 ${UI_CONTROL.focusRing} ${containerStateClasses[state]} ${className}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      className={`p-4 sm:p-5 rounded-2xl border flex items-start gap-4 transition-colors ${containerStateClasses[state]} ${className}`}
    >
      {content}
    </div>
  );
}

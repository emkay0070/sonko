import React from 'react';
import { Check } from 'lucide-react';
import { UI_BORDER, UI_CONTROL, UI_TEXT } from './tokens';

export interface GameModeCardProps {
  title: string;
  hint?: string;
  playersTag?: string;
  icon?: React.ReactNode;
  selected: boolean;
  onClick: () => void;
  variant?: 'tile' | 'compact';
  className?: string;
}

export function GameModeCard({
  title,
  hint,
  playersTag,
  icon,
  selected,
  onClick,
  variant = 'tile',
  className = '',
}: GameModeCardProps) {
  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={selected}
        className={`min-h-[42px] py-2 px-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${UI_CONTROL.focusRing} ${
          selected
            ? 'bg-gradient-to-b from-amber-500/22 to-amber-500/10 border-amber-400/85 text-amber-200 shadow-[0_4px_16px_-6px_rgba(245,158,11,0.45)]'
            : `bg-black/35 ${UI_BORDER.subtle} text-[#E5D3BE]/80 hover:text-white hover:bg-white/[0.06] ${UI_BORDER.hover}`
        } ${className}`}
      >
        {icon && <span className="shrink-0 inline-flex items-center">{icon}</span>}
        <span>{title}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${UI_CONTROL.focusRing} ${
        selected
          ? 'bg-gradient-to-br from-amber-500/20 via-amber-500/8 to-white/[0.04] border-amber-400 text-[#FAF3E8] shadow-[0_8px_24px_-10px_rgba(245,158,11,0.45)]'
          : `bg-white/[0.04] ${UI_BORDER.subtle} text-[#FAF3E8] ${UI_BORDER.hover} hover:bg-white/[0.075]`
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <span className="font-display font-bold text-sm leading-tight whitespace-nowrap">
          {title}
        </span>
        {selected ? (
          <span className="w-5 h-5 rounded-full bg-amber-400 text-[#140B06] inline-flex items-center justify-center shrink-0">
            <Check className="w-3 h-3 stroke-[2.75]" aria-hidden="true" />
          </span>
        ) : (icon || playersTag) ? (
          <span
            className={`inline-flex items-center gap-1 text-[10px] ${UI_TEXT.monoNum} font-bold shrink-0 text-amber-300/85`}
          >
            {icon}
            {playersTag && <span>{playersTag}</span>}
          </span>
        ) : null}
      </div>
      {hint && (
        <div
          className={`text-xs leading-relaxed ${
            selected ? 'text-[#FAF3E8]/85' : 'text-[#E5D3BE]/65'
          }`}
        >
          {hint}
        </div>
      )}
    </button>
  );
}

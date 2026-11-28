import React from 'react';
import { UI_BORDER, UI_TEXT } from './tokens';

export interface PlayerStatProps {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  tone?: 'default' | 'accent';
  variant?: 'card' | 'inline';
  className?: string;
}

export function PlayerStat({
  label,
  value,
  icon,
  tone = 'default',
  variant = 'card',
  className = '',
}: PlayerStatProps) {
  if (variant === 'inline') {
    return (
      <span className={`inline-flex items-center gap-1 text-[11px] ${UI_TEXT.monoNum} ${className}`}>
        <span className="text-[#E5D3BE]/70">{label}</span>
        <span className={tone === 'accent' ? 'text-amber-300 font-semibold' : 'text-[#FAF3E8] font-semibold'}>
          {value}
        </span>
      </span>
    );
  }

  return (
    <div
      className={`rounded-2xl bg-white/[0.045] border px-4 py-3.5 flex flex-col ${
        tone === 'accent' ? 'border-amber-400/40' : UI_BORDER.subtle
      } ${className}`}
    >
      <span className="text-[11px] uppercase tracking-wider text-[#E5D3BE]/65 font-semibold">
        {label}
      </span>
      <div
        className={`mt-1.5 flex items-center gap-1.5 font-display text-2xl font-extrabold ${UI_TEXT.monoNum} ${
          tone === 'accent' ? 'text-amber-300' : 'text-[#FAF3E8]'
        }`}
      >
        {icon && <span className="shrink-0 inline-flex items-center">{icon}</span>}
        <span>{value}</span>
      </div>
    </div>
  );
}

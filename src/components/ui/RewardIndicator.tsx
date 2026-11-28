import React from 'react';
import { CowrieIcon } from './CowrieIcon';
import { UI_TEXT } from './tokens';

export interface RewardIndicatorProps {
  amount: number | string;
  prefix?: string;
  suffix?: string;
  variant?: 'chip' | 'claimed' | 'inline' | 'banner';
  iconClassName?: string;
  className?: string;
}

export function RewardIndicator({
  amount,
  prefix = '+',
  suffix,
  variant = 'chip',
  iconClassName = 'w-3.5 h-3.5',
  className = '',
}: RewardIndicatorProps) {
  const formatted = `${prefix}${amount}${suffix ? ` ${suffix}` : ''}`;

  if (variant === 'inline') {
    return (
      <span
        className={`inline-flex items-center gap-1 ${UI_TEXT.monoNum} font-semibold shrink-0 ${className}`}
      >
        <CowrieIcon className={iconClassName} />
        <span>{formatted}</span>
      </span>
    );
  }

  if (variant === 'banner') {
    return (
      <div
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F59E0B] text-[#140B06] ${UI_TEXT.monoNum} text-lg font-extrabold shadow-lg ${className}`}
      >
        <CowrieIcon className={iconClassName} />
        <span>{formatted}</span>
      </div>
    );
  }

  const toneClass =
    variant === 'claimed'
      ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
      : 'bg-amber-500/15 border-amber-400/40 text-amber-200';

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs ${UI_TEXT.monoNum} font-bold shrink-0 ${toneClass} ${className}`}
    >
      <CowrieIcon className={iconClassName} />
      <span>{formatted}</span>
    </span>
  );
}

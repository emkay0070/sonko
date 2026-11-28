import React from 'react';
import { UI_CONTROL } from './tokens';

export interface SwitchControlProps {
  checked: boolean;
  onToggle: () => void;
  onLabel?: string;
  offLabel?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function SwitchControl({
  checked,
  onToggle,
  onLabel = 'On',
  offLabel = 'Off',
  ariaLabel,
  size = 'md',
  className = '',
}: SwitchControlProps) {
  const paddingClass = size === 'sm' ? 'px-3 py-1 rounded-md' : 'px-3.5 py-1.5 rounded-lg';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={onToggle}
      className={`${paddingClass} text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${UI_CONTROL.focusRing} ${
        checked
          ? 'bg-[#D97706] border-[#F59E0B] text-[#1A0B07]'
          : 'bg-[#26140D] border-[#FAF3E8]/15 text-[#E5D3BE]/80 hover:text-white hover:border-[#FAF3E8]/30'
      } ${className}`}
    >
      {checked ? onLabel : offLabel}
    </button>
  );
}

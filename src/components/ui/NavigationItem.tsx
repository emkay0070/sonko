import React from 'react';
import { UI_CONTROL } from './tokens';

export interface NavigationItemProps {
  label: string;
  active: boolean;
  onClick: () => void;
  Icon?: React.ComponentType<{ className?: string }>;
  variant?: 'desktopTop' | 'mobileBottom';
}

export function NavigationItem({
  label,
  active,
  onClick,
  Icon,
  variant = 'desktopTop',
}: NavigationItemProps) {
  if (variant === 'mobileBottom') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-display font-bold tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${UI_CONTROL.focusRing} ${
          active
            ? 'bg-white/[0.1] text-[#FBBF24] border border-amber-400/45'
            : 'text-[#E5D3BE]/70 hover:text-[#FAF3E8] border border-transparent'
        }`}
      >
        {Icon && <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`group relative h-full px-3.5 lg:px-4 inline-flex items-center gap-1.5 text-xs font-display font-bold tracking-[0.08em] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${UI_CONTROL.focusRing} ${
        active
          ? 'text-[#FAF3E8]'
          : 'text-[#E5D3BE]/70 hover:text-[#FAF3E8]'
      }`}
    >
      {Icon && (
        <Icon
          className={`w-3.5 h-3.5 shrink-0 transition-colors ${
            active ? 'text-[#FBBF24]' : 'text-[#E5D3BE]/55 group-hover:text-amber-300/90'
          }`}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-x-2.5 bottom-0 h-[2.5px] rounded-t-full bg-[#F59E0B] shadow-[0_0_10px_rgba(245,158,11,0.75)]"
        />
      )}
    </button>
  );
}

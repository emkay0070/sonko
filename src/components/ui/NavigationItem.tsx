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
        className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-lg text-[10px] font-display font-bold tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 ${UI_CONTROL.focusRing} ${
          active
            ? 'text-[#EFB342]'
            : 'text-[#F5ECDD]/60 hover:text-[#F5ECDD]'
        }`}
      >
        {Icon && (
          <Icon
            className={`w-4 h-4 shrink-0 transition-colors ${
              active ? 'text-[#EFB342]' : 'text-[#F5ECDD]/50'
            }`}
            aria-hidden="true"
          />
        )}
        <span>{label}</span>
        {active && (
          <span
            aria-hidden="true"
            className="w-4 h-0.5 rounded-full bg-[#EFB342] shadow-[0_0_8px_rgba(239,179,66,0.8)]"
          />
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`group relative py-1.5 px-3 lg:px-3.5 inline-flex items-center gap-2 text-xs font-display font-bold tracking-[0.08em] uppercase transition-all whitespace-nowrap shrink-0 cursor-pointer ${UI_CONTROL.focusRing} ${
        active
          ? 'text-[#F5ECDD]'
          : 'text-[#F5ECDD]/65 hover:text-[#F5ECDD]'
      }`}
    >
      {Icon && (
        <Icon
          className={`w-3.5 h-3.5 shrink-0 transition-colors ${
            active ? 'text-[#EFB342]' : 'text-[#F5ECDD]/50 group-hover:text-[#EFB342]'
          }`}
          aria-hidden="true"
        />
      )}
      <span>{label}</span>
      {active && (
        <span
          aria-hidden="true"
          className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-[#EFB342] shadow-[0_0_10px_rgba(239,179,66,0.9)]"
        />
      )}
    </button>
  );
}

import React from 'react';
import { UI_BORDER, UI_CONTROL, UI_SURFACE } from './tokens';

export interface SegmentedOption<T extends string | number> {
  id: T;
  label: string;
  title?: string;
}

export interface SegmentedControlProps<T extends string | number> {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  mode?: 'group' | 'tabs';
  variant?: 'rule' | 'action' | 'light' | 'sky';
  size?: 'sm' | 'md';
  containerClassName?: string;
  buttonClassName?: string;
}

export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  mode = 'group',
  variant = 'light',
  size = 'md',
  containerClassName = '',
  buttonClassName = '',
}: SegmentedControlProps<T>) {
  const activeStyles: Record<NonNullable<SegmentedControlProps<T>['variant']>, string> = {
    rule: 'bg-white/[0.12] text-amber-300 border border-amber-400/50',
    action: 'bg-[#F59E0B] text-[#140B06] font-semibold',
    light: 'bg-[#FAF3E8] text-[#140B06] font-semibold',
    sky: 'bg-sky-300 text-[#071520] font-semibold',
  };

  const paddingClass = size === 'sm' ? 'py-1.5 px-2.5' : 'py-2 px-3';
  const isTabs = mode === 'tabs';

  return (
    <div
      role={isTabs ? 'tablist' : 'group'}
      aria-label={ariaLabel}
      className={`grid gap-1 p-1 ${UI_SURFACE.recessedSoft} border ${UI_BORDER.subtle} rounded-xl ${containerClassName}`}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={String(opt.id)}
            type="button"
            role={isTabs ? 'tab' : undefined}
            title={opt.title}
            aria-selected={isTabs ? active : undefined}
            aria-pressed={isTabs ? undefined : active}
            onClick={() => onChange(opt.id)}
            className={`${paddingClass} rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${UI_CONTROL.focusRing} ${
              active
                ? activeStyles[variant]
                : 'text-[#E5D3BE]/80 hover:text-white hover:bg-white/[0.06] border border-transparent'
            } ${buttonClassName}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

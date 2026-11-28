import React from 'react';
import { UI_TEXT } from './tokens';

export interface SectionHeaderProps {
  title: React.ReactNode;
  icon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  variant?: 'eyebrow' | 'heading' | 'label';
  className?: string;
}

export function SectionHeader({
  title,
  icon,
  rightSlot,
  variant = 'eyebrow',
  className = '',
}: SectionHeaderProps) {
  const titleClasses =
    variant === 'heading'
      ? `${UI_TEXT.heading} text-base`
      : variant === 'label'
        ? 'text-xs font-medium text-[#E5D3BE]/80'
        : 'text-xs font-semibold uppercase tracking-wider text-amber-300/90';

  return (
    <div className={`flex items-center justify-between gap-2 ${className}`}>
      <div className={`inline-flex items-center gap-1.5 min-w-0 ${titleClasses}`}>
        {icon && <span className="shrink-0 inline-flex items-center">{icon}</span>}
        <span className="truncate">{title}</span>
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}

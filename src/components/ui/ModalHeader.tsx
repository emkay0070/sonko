import React from 'react';
import { X } from 'lucide-react';
import { UI_BORDER, UI_CONTROL, UI_SURFACE, UI_TEXT } from './tokens';

export interface ModalHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  eyebrow?: React.ReactNode;
  eyebrowIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  onClose: () => void;
  closeAriaLabel: string;
  variant?: 'modal' | 'drawer';
  className?: string;
}

export function ModalHeader({
  title,
  subtitle,
  eyebrow,
  eyebrowIcon,
  rightSlot,
  onClose,
  closeAriaLabel,
  variant = 'modal',
  className = '',
}: ModalHeaderProps) {
  const isDrawer = variant === 'drawer';

  return (
    <div
      className={`flex items-center justify-between gap-3 sm:gap-4 border-b ${UI_BORDER.subtle} ${
        isDrawer ? `px-6 py-4 ${UI_SURFACE.modalHeader}` : `px-6 py-4.5 ${UI_SURFACE.modalHeader}`
      } ${className}`}
    >
      <div className="min-w-0">
        {eyebrow && (
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300 uppercase tracking-wider mb-0.5">
            {eyebrowIcon}
            <span>{eyebrow}</span>
          </div>
        )}
        <h2
          className={`${UI_TEXT.heading} text-balance leading-snug ${
            isDrawer ? 'text-lg sm:text-xl' : 'text-xl sm:text-2xl'
          }`}
        >
          {title}
        </h2>
        {subtitle && (
          <p className={`text-xs ${UI_TEXT.muted} mt-0.5 text-balance leading-relaxed`}>{subtitle}</p>
        )}
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        {rightSlot}
        <button
          type="button"
          onClick={onClose}
          aria-label={closeAriaLabel}
          className={
            isDrawer
              ? `w-9 h-9 flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border ${UI_BORDER.default} text-[#FAF3E8] transition-colors cursor-pointer shrink-0 ${UI_CONTROL.focusRing}`
              : UI_CONTROL.iconClose
          }
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

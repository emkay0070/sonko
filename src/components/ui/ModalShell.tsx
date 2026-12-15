import React, { useEffect } from 'react';
import { UI_BORDER, UI_SURFACE } from './tokens';

export interface ModalShellProps {
  ariaLabel: string;
  onClose: () => void;
  variant?: 'modal' | 'docked';
  maxWidthClass?: string;
  dockedWidthClass?: string;
  backdropClassName?: string;
  panelClassName?: string;
  zIndexClass?: string;
  children: React.ReactNode;
}

export function ModalShell({
  ariaLabel,
  onClose,
  variant = 'modal',
  maxWidthClass = 'max-w-2xl',
  dockedWidthClass = 'md:w-[min(480px,46vw)]',
  backdropClassName = 'bg-black/72',
  panelClassName = '',
  zIndexClass = 'z-40',
  children,
}: ModalShellProps) {
  const isDocked = variant === 'docked';

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal={isDocked ? 'false' : 'true'}
      aria-label={ariaLabel}
      className={
        isDocked
          ? `pointer-events-none fixed inset-0 ${zIndexClass} flex items-end md:items-stretch justify-end p-2.5 pb-20 sm:p-4 sm:pb-20 md:pt-[4.25rem] md:pb-5 [@media(max-height:540px)]:pt-14 [@media(max-height:540px)]:pb-3`
          : `fixed inset-0 ${zIndexClass} flex items-center justify-center ${backdropClassName} p-4 sm:p-6`
      }
    >
      <div
        className={
          isDocked
            ? `pointer-events-auto w-full ${dockedWidthClass} max-h-[68vh] md:max-h-full flex flex-col ${UI_SURFACE.drawer} border ${UI_BORDER.modal} rounded-2xl shadow-2xl overflow-hidden ${panelClassName}`
            : `w-full ${maxWidthClass} max-h-[90vh] flex flex-col ${UI_SURFACE.modal} border ${UI_BORDER.modal} rounded-2xl shadow-2xl overflow-hidden ${panelClassName}`
        }
      >
        {children}
      </div>
    </div>
  );
}

export interface ModalFooterProps {
  children: React.ReactNode;
  className?: string;
}

export function ModalFooter({ children, className = '' }: ModalFooterProps) {
  return (
    <div
      className={`px-6 py-4 border-t ${UI_BORDER.subtle} ${UI_SURFACE.modalHeader} flex items-center justify-between gap-3 ${className}`}
    >
      {children}
    </div>
  );
}

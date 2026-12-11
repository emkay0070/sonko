import React from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import {
  applyAppUpdate,
  dismissUpdatePrompt,
  useAppUpdate,
} from '../game/appUpdate';
import { UI_CONTROL, UI_SURFACE } from './ui';

interface UpdateNotificationProps {
  /**
   * True only when it is safe to interrupt / prompt the player
   * (e.g., Lobby / Title screen, public pages, or post-match non-online summary).
   * When false, any detected update stays queued until the player returns to a safe screen.
   */
  canShowPrompt: boolean;
  /**
   * Adjusts bottom offset on small screens so the banner never collides
   * with the mobile Lobby bottom navigation bar.
   */
  placement?: 'site' | 'game';
}

export const UpdateNotification: React.FC<UpdateNotificationProps> = ({
  canShowPrompt,
  placement = 'game',
}) => {
  const {
    availableBuildId,
    updateAvailable,
    isApplyingUpdate,
    updateError,
    dismissedForBuildId,
  } = useAppUpdate();

  const currentPromptKey = availableBuildId ?? 'waiting-sw';
  const isDismissed = dismissedForBuildId === currentPromptKey;

  if (!canShowPrompt || !updateAvailable || isDismissed) {
    return null;
  }

  const bottomPositionClass =
    placement === 'game'
      ? 'bottom-20 md:bottom-5 [@media(max-height:540px)]:bottom-14'
      : 'bottom-4 sm:bottom-5';

  return (
    <aside
      role="region"
      aria-label="Sonko update available"
      className={`animate-sonko-toast fixed z-50 right-3 sm:right-5 left-3 sm:left-auto sm:w-[372px] ${bottomPositionClass} ${UI_SURFACE.modal} border border-amber-400/55 rounded-2xl p-4 shadow-[0_20px_48px_-12px_rgba(0,0,0,0.85)]`}
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#F59E0B]/18 border border-amber-400/50 text-amber-300 flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="font-display font-bold text-sm sm:text-[15px] text-[#FAF3E8] leading-snug">
              A new version of Sonko is ready!
            </h2>
            <button
              type="button"
              onClick={dismissUpdatePrompt}
              disabled={isApplyingUpdate}
              aria-label="Dismiss update notice for now"
              className="p-1.5 -mr-1 -mt-1 rounded-lg text-[#E5D3BE]/65 hover:text-[#FAF3E8] hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40 shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <p className="text-xs text-[#E5D3BE]/80 mt-1 leading-relaxed">
            {updateError
              ? updateError
              : 'Reload cleanly from the courtyard to play with the latest updates.'}
          </p>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => void applyAppUpdate()}
              disabled={isApplyingUpdate}
              className={`min-h-[40px] flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-extrabold tracking-wide uppercase whitespace-nowrap disabled:opacity-70 disabled:cursor-wait ${UI_CONTROL.amberAction}`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isApplyingUpdate ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isApplyingUpdate ? 'Updating...' : 'UPDATE SONKO'}</span>
            </button>

            <button
              type="button"
              onClick={dismissUpdatePrompt}
              disabled={isApplyingUpdate}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap disabled:opacity-50 ${UI_CONTROL.secondaryButton}`}
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};

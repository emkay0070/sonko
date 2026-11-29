import React, { useEffect, useState } from 'react';
import launchBackdropImg from '../assets/images/sonko_launch_backdrop_1795889128307.jpg';

interface GameLoadingScreenProps {
  progress: number;
  stageLabel: string;
  visible: boolean;
}

export function GameLoadingScreen({
  progress,
  stageLabel,
  visible,
}: GameLoadingScreenProps) {
  const [rendered, setRendered] = useState(visible);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!rendered) return null;

  const clamped = Math.max(0, Math.min(100, Math.round(progress)));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Loading Sonko, ${clamped}%`}
      className={`fixed inset-0 z-50 overflow-hidden bg-[#120A07] select-none transition-opacity duration-500 ease-out ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Full-bleed AAA sunlit courtyard launch visual */}
      <img
        src={launchBackdropImg}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover object-center scale-[1.03]"
      />

      {/* Cinematic vignette & bottom contrast scrim */}
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, rgba(16, 8, 5, 0.28) 0%, rgba(12, 6, 4, 0.72) 68%, rgba(10, 5, 3, 0.92) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-56"
        style={{
          background:
            'linear-gradient(180deg, rgba(12, 6, 4, 0) 0%, rgba(12, 6, 4, 0.72) 48%, rgba(10, 5, 3, 0.95) 100%)',
        }}
      />

      {/* Centered Emblem, Title & Progress Bar */}
      <div className="relative z-10 h-full w-full flex flex-col items-center justify-between px-6 pt-12 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div aria-hidden="true" />

        <div className="flex flex-col items-center text-center max-w-md w-full">
          {/* Chalk Hopscotch Emblem */}
          <svg
            viewBox="0 0 40 40"
            className="w-11 h-11 mb-4 drop-shadow-[0_6px_18px_rgba(0,0,0,0.6)]"
            aria-hidden="true"
          >
            <rect
              x="4"
              y="20"
              width="14"
              height="14"
              rx="2.5"
              fill="rgba(18,10,7,0.45)"
              stroke="#FAF3E8"
              strokeOpacity="0.8"
              strokeWidth="2.2"
            />
            <rect
              x="22"
              y="20"
              width="14"
              height="14"
              rx="2.5"
              fill="rgba(18,10,7,0.45)"
              stroke="#FAF3E8"
              strokeOpacity="0.8"
              strokeWidth="2.2"
            />
            <rect
              x="13"
              y="4"
              width="14"
              height="14"
              rx="2.5"
              fill="rgba(245,158,11,0.18)"
              stroke="#F59E0B"
              strokeWidth="2.4"
            />
            <circle cx="20" cy="11" r="2.8" fill="#FBBF24" />
          </svg>

          <h2 className="font-display text-5xl sm:text-6xl font-extrabold tracking-[0.16em] text-[#FAF3E8] drop-shadow-[0_6px_28px_rgba(0,0,0,0.8)]">
            SONKO
          </h2>

          {/* Progress Bar */}
          <div className="mt-8 w-[min(340px,82vw)] flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-xs font-medium text-[#E5D3BE]/90">
              <span className="truncate pr-3 tracking-wide">{stageLabel}</span>
              <span className="font-mono-num tabular-nums text-amber-300 font-semibold shrink-0">
                {clamped}%
              </span>
            </div>

            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={clamped}
              className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden border border-white/10"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#D97706] via-[#F59E0B] to-[#FDE68A] transition-[width] duration-200 ease-out"
                style={{ width: `${clamped}%` }}
              />
            </div>
          </div>
        </div>

        {/* Tiny Bottom Studio Branding */}
        <footer className="flex items-center justify-center gap-2 text-[10px] tracking-[0.28em] uppercase text-[#FAF3E8]/55 font-medium">
          <span>EOXY Studios</span>
          <span aria-hidden="true" className="text-[#FAF3E8]/30">
            ·
          </span>
          <span>Yo Experience</span>
        </footer>
      </div>
    </div>
  );
}

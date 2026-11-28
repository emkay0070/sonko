import React from 'react';
import { HairStyle } from '../../game/types';

export interface PlayerHudAvatarProps {
  hairStyle?: HairStyle;
  skinTone?: string;
  primaryColor?: string;
  accentColor?: string;
  sizeClass?: string;
  active?: boolean;
  teamTone?: 'emerald' | 'crimson' | 'amber';
  className?: string;
}

export function PlayerHudAvatar({
  hairStyle = 'braids',
  skinTone = '#6B3A24',
  primaryColor = '#15803D',
  accentColor = '#FBBF24',
  sizeClass = 'w-9 h-9',
  active = false,
  teamTone = 'amber',
  className = '',
}: PlayerHudAvatarProps) {
  const ringClass = active
    ? 'ring-2 ring-amber-400 border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.45)]'
    : teamTone === 'emerald'
      ? 'border-emerald-400/45'
      : teamTone === 'crimson'
        ? 'border-rose-400/45'
        : 'border-white/20';

  return (
    <div
      className={`relative rounded-xl overflow-hidden shrink-0 border bg-gradient-to-b from-white/10 to-black/60 flex items-center justify-center ${sizeClass} ${ringClass} ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 40" className="w-full h-full">
        {/* Subtle ambient backdrop */}
        <rect width="40" height="40" fill="rgba(16,12,11,0.75)" />
        <circle cx="20" cy="14" r="14" fill={primaryColor} fillOpacity="0.18" />

        {/* Shoulders / Kitenge Tunic */}
        <path
          d="M6 40 C7 30, 12 27, 20 27 C28 27, 33 30, 34 40 Z"
          fill={primaryColor}
        />
        <path
          d="M14 29 L20 35 L26 29"
          fill="none"
          stroke={accentColor}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Neck */}
        <rect x="17" y="23" width="6" height="6" rx="2" fill={skinTone} />

        {/* Back Hair */}
        {hairStyle === 'afro' && <circle cx="20" cy="15" r="10.5" fill="#181210" />}
        {hairStyle === 'braids' && (
          <g fill="#181210">
            <rect x="10.5" y="13" width="2.8" height="13" rx="1.4" />
            <rect x="13.8" y="12" width="2.8" height="14" rx="1.4" />
            <rect x="23.4" y="12" width="2.8" height="14" rx="1.4" />
            <rect x="26.7" y="13" width="2.8" height="13" rx="1.4" />
          </g>
        )}
        {hairStyle === 'bun' && <circle cx="20" cy="7.2" r="4.6" fill="#181210" />}

        {/* Head */}
        <circle cx="20" cy="16.5" r="7.8" fill={skinTone} />

        {/* Hair Crown */}
        <path d="M12.2 15.6 A7.8 7.8 0 0 1 27.8 15.6 Z" fill="#181210" />
        {hairStyle === 'fade' && (
          <path
            d="M13.2 14.5 A7 7 0 0 1 26.8 14.5"
            fill="none"
            stroke="#32241F"
            strokeWidth="1.4"
          />
        )}

        {/* Headband */}
        <path
          d="M12.8 14 Q20 11.6 27.2 14"
          fill="none"
          stroke={accentColor}
          strokeWidth="2.1"
          strokeLinecap="round"
        />

        {/* Eyes & Warm Smile */}
        <circle cx="17.3" cy="17.4" r="1" fill="#140D0B" />
        <circle cx="22.7" cy="17.4" r="1" fill="#140D0B" />
        <path
          d="M17.6 20 Q20 22 22.4 20"
          fill="none"
          stroke="#2A140C"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

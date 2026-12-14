import React from 'react';
import { Sparkles, Trophy, Flame, Volume2, VolumeX, Settings, Compass, Award } from 'lucide-react';
import { CowrieIcon, UI_SURFACE, UI_BORDER, UI_TEXT } from './ui';
import { sonkoAudio } from '../game/audio';

interface SonkoGameHeaderProps {
  playerName: string;
  cowries: number;
  streakDays: number;
  muted: boolean;
  onToggleMute: () => void;
  onOpenStall: () => void;
  onOpenStreak: () => void;
  onOpenSettings: () => void;
  onOpenAchievements: () => void;
}

export function SonkoGameHeader({
  playerName,
  cowries,
  streakDays,
  muted,
  onToggleMute,
  onOpenStall,
  onOpenStreak,
  onOpenSettings,
  onOpenAchievements,
}: SonkoGameHeaderProps) {
  return (
    <header className="pointer-events-auto relative z-40 w-full px-3 sm:px-6 lg:px-10 pt-4">
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#1E0E08]/95 via-[#2A140D]/95 to-[#1E0E08]/95 border border-amber-400/40 shadow-[0_10px_35px_-10px_rgba(245,158,11,0.35)] backdrop-blur-xl px-4 sm:px-6 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        
        {/* Subtle background glow motif */}
        <div 
          aria-hidden="true" 
          className="absolute -right-16 -top-16 w-48 h-48 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" 
        />
        <div 
          aria-hidden="true" 
          className="absolute left-1/3 -bottom-16 w-48 h-48 bg-rose-500/10 rounded-full blur-3xl pointer-events-none" 
        />

        {/* Left Section: Game Title Branding & Cool Look Tag */}
        <div className="flex items-center gap-3.5 shrink-0">
          <div className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 p-0.5 shadow-lg shadow-amber-500/30 flex items-center justify-center shrink-0">
            <div className="w-full h-full bg-[#180A06] rounded-[14px] flex items-center justify-center">
              <svg
                viewBox="0 0 28 28"
                className="w-6 h-6 text-amber-300"
                aria-hidden="true"
              >
                <rect
                  x="3"
                  y="14"
                  width="10"
                  height="11"
                  rx="1.5"
                  fill="none"
                  stroke="#FAF3E8"
                  strokeOpacity="0.75"
                  strokeWidth="2"
                />
                <rect
                  x="15"
                  y="14"
                  width="10"
                  height="11"
                  rx="1.5"
                  fill="none"
                  stroke="#FAF3E8"
                  strokeOpacity="0.75"
                  strokeWidth="2"
                />
                <rect
                  x="8.5"
                  y="3"
                  width="11"
                  height="11"
                  rx="1.5"
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2.2"
                />
                <circle cx="14" cy="8.5" r="2.5" fill="#FBBF24" />
              </svg>
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-[#FAF3E8] via-amber-100 to-amber-300">
                SONKO
              </h1>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                <Sparkles className="w-2.5 h-2.5 text-amber-300" aria-hidden="true" />
                Ugandan 3D Edition
              </span>
            </div>
            <p className="text-xs text-[#E5D3BE]/80 font-medium tracking-wide">
              Courtyard Hopscotch · Ejjinja Toss · Balance &amp; Claim Houses
            </p>
          </div>
        </div>

        {/* Right Section: Player Profile Stats & Quick Utilities */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
          {/* Player Identity Pill */}
          <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-[#FAF3E8]">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="truncate max-w-[120px]">{playerName}</span>
          </div>

          {/* Cowries Balance Button */}
          <button
            type="button"
            onClick={() => {
              sonkoAudio.playPickup();
              onOpenStall();
            }}
            aria-label={`Cowries balance: ${cowries}. Open Courtyard Stall`}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-xs font-bold text-amber-200 transition-all cursor-pointer shadow-sm group"
          >
            <CowrieIcon className="w-4 h-4 transition-transform group-hover:scale-110 shrink-0" />
            <span className={UI_TEXT.monoNum}>{cowries}</span>
          </button>

          {/* Daily Streak Pill */}
          <button
            type="button"
            onClick={() => {
              sonkoAudio.playPickup();
              onOpenStreak();
            }}
            aria-label={`Daily login streak: ${streakDays} days. Open reward calendar`}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-xs font-bold text-rose-200 transition-all cursor-pointer shadow-sm group"
          >
            <Flame className="w-4 h-4 text-rose-400 transition-transform group-hover:scale-110 shrink-0" aria-hidden="true" />
            <span className={UI_TEXT.monoNum}>{streakDays}d Streak</span>
          </button>

          {/* Achievements Modal Trigger */}
          <button
            type="button"
            onClick={() => {
              sonkoAudio.playPickup();
              onOpenAchievements();
            }}
            title="Courtyard Achievements & Badges"
            aria-label="Open Achievements"
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 border border-white/12 text-amber-300 transition-colors cursor-pointer"
          >
            <Trophy className="w-4 h-4" aria-hidden="true" />
          </button>

          {/* Mute Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute audio' : 'Mute audio'}
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 border border-white/12 text-amber-300 transition-colors cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-300" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-amber-300" aria-hidden="true" />
            )}
          </button>

          {/* Settings Trigger */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            title="Game Settings"
            className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 border border-white/12 text-[#FAF3E8] hover:text-amber-200 transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

      </div>
    </header>
  );
}

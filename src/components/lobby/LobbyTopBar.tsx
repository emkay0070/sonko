import React from 'react';
import {
  Compass,
  Flame,
  Globe,
  Home,
  Settings,
  Sparkles,
  Swords,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Link } from '../../router';
import {
  CowrieIcon,
  NavigationItem,
  UI_TEXT,
} from '../ui';
import { sonkoAudio } from '../../game/audio';

export type LobbyTabId = 'HOME' | 'PLAY' | 'COMPETE' | 'WORLD' | 'SOCIAL';

export const LOBBY_TABS: Array<{
  id: LobbyTabId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'HOME', label: 'Home', Icon: Home },
  { id: 'PLAY', label: 'Play', Icon: Swords },
  { id: 'COMPETE', label: 'Compete', Icon: Trophy },
  { id: 'WORLD', label: 'World', Icon: Compass },
  { id: 'SOCIAL', label: 'Social', Icon: Users },
];

interface LobbyTopBarProps {
  activeTab: LobbyTabId;
  onSelectTab: (tab: LobbyTabId) => void;
  playerName: string;
  cowries: number;
  streakDays: number;
  muted: boolean;
  titlePeekMode: boolean;
  onToggleMute: () => void;
  onTogglePeekMode: () => void;
  onOpenStall: () => void;
  onOpenStreak: () => void;
  onOpenSettings: () => void;
  onOpenAchievements?: () => void;
  tiltEnabled?: boolean;
  tiltSupported?: boolean;
  onToggleTilt?: () => void;
}

export function LobbyTopBar({
  activeTab,
  onSelectTab,
  playerName,
  cowries,
  streakDays,
  muted,
  titlePeekMode,
  onToggleMute,
  onOpenStall,
  onOpenStreak,
  onOpenSettings,
}: LobbyTopBarProps) {
  return (
    <>
      {/* Lightweight, World-First Top Header (Game-Native Presentation) */}
      <header className="pointer-events-none relative z-30 w-full px-4 sm:px-6 lg:px-10 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-4 [@media(max-height:540px)]:pt-2 flex items-center justify-between gap-2 sm:gap-4">
        {/* Upper-Left: SONKO Identity */}
        <div className="pointer-events-auto flex items-center gap-3 shrink-0 text-shadow-world">
          <button
            type="button"
            onClick={() => {
              sonkoAudio.playPickup();
              onSelectTab('HOME');
            }}
            className="flex items-center gap-2.5 text-left cursor-pointer group focus-visible:outline-2 focus-visible:outline-[#EFB342] rounded-lg"
            aria-label="Sonko Home"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#EFB342] to-[#B96D47] p-[1.5px] shadow-sm flex items-center justify-center shrink-0">
              <div className="w-full h-full bg-[#18251F] rounded-[6.5px] flex items-center justify-center">
                <svg viewBox="0 0 28 28" className="w-4 h-4 text-[#EFB342]" aria-hidden="true">
                  <rect x="3" y="14" width="10" height="11" rx="1.5" fill="none" stroke="#F5ECDD" strokeOpacity="0.85" strokeWidth="2" />
                  <rect x="15" y="14" width="10" height="11" rx="1.5" fill="none" stroke="#F5ECDD" strokeOpacity="0.85" strokeWidth="2" />
                  <rect x="8.5" y="3" width="11" height="11" rx="1.5" fill="none" stroke="#EFB342" strokeWidth="2.2" />
                  <circle cx="14" cy="8.5" r="2.5" fill="#EFB342" />
                </svg>
              </div>
            </div>
            <div className="flex flex-col">
              <span className="font-display font-extrabold text-lg sm:text-xl tracking-tight text-[#F5ECDD] leading-none">
                SONKO
              </span>
              <span className="text-[9px] font-bold uppercase tracking-widest text-[#EFB342] hidden sm:inline-block">
                Uganda 3D
              </span>
            </div>
          </button>

          <span className="hidden sm:inline-block h-3.5 w-px bg-[#F5ECDD]/25" aria-hidden="true" />

          <Link
            to="/"
            className="hidden sm:inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold text-[#F5ECDD]/85 hover:text-[#F5ECDD] hover:bg-[#18251F]/45 transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
            <span>Website</span>
          </Link>

          <Link
            to="/studio"
            title="Open Character Studio & SONKO Library"
            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-semibold text-[#EFB342] hover:text-[#F5ECDD] bg-[#18251F]/55 hover:bg-[#18251F]/85 border border-[#EFB342]/30 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
            <span>Studio</span>
          </Link>
        </div>

        {/* Center: Main Destinations (Home, Play, Compete, World, Social) - Lightweight, Minimal */}
        <nav
          aria-label="Lobby Destinations"
          className="hidden md:flex pointer-events-auto items-center gap-1 lg:gap-2 px-3 py-1 rounded-xl bg-[#18251F]/92 border border-[#F5ECDD]/12 shadow-sm"
        >
          {LOBBY_TABS.map(({ id, label, Icon }) => {
            const active = !titlePeekMode && activeTab === id;
            return (
              <NavigationItem
                key={id}
                label={label}
                Icon={Icon}
                active={active}
                onClick={() => {
                  sonkoAudio.playPickup();
                  onSelectTab(id);
                }}
                variant="desktopTop"
              />
            );
          })}
        </nav>

        {/* Upper-Right: Compact Utility Controls (Cowries, Player, Settings, Sound) */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Cowries Currency */}
          <button
            type="button"
            onClick={() => {
              sonkoAudio.playPickup();
              onOpenStall();
            }}
            title={`Cowries: ${cowries}. Open Courtyard Stall`}
            aria-label={`Cowries balance: ${cowries}. Open Courtyard Stall`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#18251F]/75 hover:bg-[#18251F] border border-[#F5ECDD]/14 text-xs font-bold text-[#EFB342] transition-colors cursor-pointer"
          >
            <CowrieIcon className="w-3.5 h-3.5 shrink-0" />
            <span className={UI_TEXT.monoNum}>{cowries}</span>
          </button>

          {/* Daily Streak */}
          <button
            type="button"
            onClick={() => {
              sonkoAudio.playPickup();
              onOpenStreak();
            }}
            title={`Streak: ${streakDays} days. Open Calendar`}
            aria-label={`Daily streak: ${streakDays} days`}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#18251F]/75 hover:bg-[#18251F] border border-[#F5ECDD]/14 text-xs font-bold text-[#B96D47] transition-colors cursor-pointer"
          >
            <Flame className="w-3.5 h-3.5 text-[#B96D47] shrink-0" aria-hidden="true" />
            <span className={UI_TEXT.monoNum}>{streakDays}d</span>
          </button>

          {/* Player Identity Pill */}
          <button
            type="button"
            onClick={() => onSelectTab('SOCIAL')}
            title={`Player: ${playerName}`}
            className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#18251F]/75 hover:bg-[#18251F] border border-[#F5ECDD]/14 text-xs font-medium text-[#F5ECDD] max-w-[120px] truncate transition-colors cursor-pointer"
          >
            <User className="w-3.5 h-3.5 text-[#819A76] shrink-0" aria-hidden="true" />
            <span className="truncate">{playerName}</span>
          </button>

          {/* Audio Toggle */}
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title={muted ? 'Unmute audio' : 'Mute audio'}
            className="w-9 h-9 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg bg-[#18251F]/75 hover:bg-[#18251F] border border-[#F5ECDD]/14 text-[#F5ECDD] hover:text-[#EFB342] transition-colors cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-rose-300" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[#EFB342]" aria-hidden="true" />
            )}
          </button>

          {/* Settings Button */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            title="Settings"
            className="w-9 h-9 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg bg-[#18251F]/75 hover:bg-[#18251F] border border-[#F5ECDD]/14 text-[#F5ECDD] hover:text-[#EFB342] transition-colors cursor-pointer"
          >
            <Settings className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Mobile Bottom 5-Destination Navigation Bar (< md) */}
      <nav
        aria-label="Mobile Lobby Navigation"
        className="md:hidden pointer-events-auto fixed inset-x-0 bottom-0 z-30 bg-[#18251F]/95 border-t border-[#F5ECDD]/12 px-2 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-5 gap-1">
          {LOBBY_TABS.map(({ id, label, Icon }) => {
            const active = !titlePeekMode && activeTab === id;
            return (
              <NavigationItem
                key={id}
                label={label}
                Icon={Icon}
                active={active}
                onClick={() => {
                  sonkoAudio.playPickup();
                  onSelectTab(id);
                }}
                variant="mobileBottom"
              />
            );
          })}
        </div>
      </nav>
    </>
  );
}

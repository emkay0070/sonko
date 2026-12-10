import React from 'react';
import {
  Compass,
  Eye,
  Flame,
  Home,
  Settings,
  SlidersHorizontal,
  Smartphone,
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
  UI_BORDER,
  UI_CONTROL,
  UI_SURFACE,
  UI_TEXT,
} from '../ui';
import { PWAInstallButton } from '../PWAInstallButton';

export type LobbyTabId = 'HOME' | 'PLAY' | 'COMPETE' | 'WORLD' | 'SOCIAL';

export const LOBBY_TABS: Array<{
  id: LobbyTabId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'HOME', label: 'HOME', Icon: Home },
  { id: 'PLAY', label: 'PLAY', Icon: Swords },
  { id: 'COMPETE', label: 'COMPETE', Icon: Trophy },
  { id: 'WORLD', label: 'WORLD', Icon: Compass },
  { id: 'SOCIAL', label: 'SOCIAL', Icon: Users },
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
  onToggleViewControls: () => void;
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
  onTogglePeekMode,
  onOpenStall,
  onOpenStreak,
  onOpenSettings,
  onToggleViewControls,
  tiltEnabled = false,
  tiltSupported = true,
  onToggleTilt,
}: LobbyTopBarProps) {
  return (
    <>
      {/* Top Perimeter Header (Desktop 3-zone bar, Compact Single-Row on Mobile & Tilted Landscape) */}
      <header className="pointer-events-none relative z-30 w-full px-3 sm:px-6 lg:px-10 pt-3 [@media(max-height:540px)]:pt-1.5">
        <div className={`pointer-events-auto flex items-center justify-between gap-2 sm:gap-4 h-12 sm:h-13 [@media(max-height:540px)]:h-10 px-3 sm:px-4 rounded-2xl ${UI_SURFACE.bar} border ${UI_BORDER.subtle} shadow-xl`}>
          {/* Left Zone: Wordmark & Website Link */}
          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('HOME')}
              className="flex items-center gap-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400 rounded-md"
              aria-label="Sonko Lobby Home"
            >
              <svg
                viewBox="0 0 28 28"
                className="w-6 h-6 shrink-0"
                aria-hidden="true"
              >
                <rect
                  x="2"
                  y="14"
                  width="11"
                  height="11"
                  rx="2"
                  fill="none"
                  stroke="#FAF3E8"
                  strokeOpacity="0.7"
                  strokeWidth="2"
                />
                <rect
                  x="15"
                  y="14"
                  width="11"
                  height="11"
                  rx="2"
                  fill="none"
                  stroke="#FAF3E8"
                  strokeOpacity="0.7"
                  strokeWidth="2"
                />
                <rect
                  x="8.5"
                  y="3"
                  width="11"
                  height="11"
                  rx="2"
                  fill="none"
                  stroke="#F59E0B"
                  strokeWidth="2.2"
                />
                <circle cx="14" cy="8.5" r="2.2" fill="#FBBF24" />
              </svg>
              <span className="font-display font-extrabold text-base sm:text-lg tracking-tight text-[#FAF3E8] whitespace-nowrap">
                SONKO
              </span>
            </button>

            <span className="hidden sm:inline-block h-4 w-px bg-[#FAF3E8]/15" aria-hidden="true" />

            <Link
              to="/"
              className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#E5D3BE]/75 hover:text-[#FAF3E8] transition-colors whitespace-nowrap"
            >
              <span>Website</span>
            </Link>

            <span className="hidden sm:inline-block h-4 w-px bg-[#FAF3E8]/15" aria-hidden="true" />

            <Link
              to="/studio"
              className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:text-amber-200 transition-colors whitespace-nowrap"
            >
              <span>Character Studio</span>
            </Link>
          </div>

          {/* Center Zone: Primary Lobby Navigation Tabs (Desktop md+) */}
          <nav
            aria-label="Lobby Sections"
            className="hidden md:flex items-center gap-1 lg:gap-2 h-full"
          >
            {LOBBY_TABS.map(({ id, label, Icon }) => {
              const active = !titlePeekMode && activeTab === id;
              return (
                <NavigationItem
                  key={id}
                  label={label}
                  Icon={Icon}
                  active={active}
                  onClick={() => onSelectTab(id)}
                  variant="desktopTop"
                />
              );
            })}
          </nav>

          {/* Right Zone: Player Identity, Cowries, Streak, Utilities */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('SOCIAL')}
              title={`Player: ${playerName}`}
              className={`hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#FAF3E8] whitespace-nowrap max-w-[140px] ${UI_CONTROL.subtleButton}`}
            >
              <User className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              <span className="truncate">{playerName}</span>
            </button>

            <button
              type="button"
              onClick={onOpenStall}
              aria-label={`Cowries balance: ${cowries}. Open Courtyard Stall`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border-amber-400/30 text-xs font-semibold text-amber-200 whitespace-nowrap ${UI_CONTROL.subtleButton}`}
            >
              <CowrieIcon className="w-3.5 h-3.5 shrink-0" />
              <span className={UI_TEXT.monoNum}>{cowries}</span>
            </button>

            <button
              type="button"
              onClick={onOpenStreak}
              aria-label={`Daily login streak: ${streakDays} ${streakDays === 1 ? 'day' : 'days'}. Open reward calendar`}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-amber-300 whitespace-nowrap ${UI_CONTROL.subtleButton}`}
            >
              <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span className={UI_TEXT.monoNum}>{streakDays}d</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className={`w-8 h-8 inline-flex items-center justify-center rounded-lg shrink-0 ${UI_CONTROL.subtleButton}`}
            >
              {muted ? (
                <VolumeX className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              )}
            </button>

            <div className="hidden sm:block">
              <PWAInstallButton variant="title" />
            </div>

            <button
              type="button"
              onClick={onToggleViewControls}
              aria-label="Toggle 3D Camera and View Controls (H)"
              title="Camera, Pose, Sky & Weather Controls (H)"
              className={`w-8 h-8 lg:w-auto lg:px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${UI_CONTROL.subtleButton}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">View</span>
            </button>

            {onToggleTilt && (tiltSupported || tiltEnabled) && (
              <button
                type="button"
                onClick={onToggleTilt}
                aria-pressed={tiltEnabled}
                aria-label={tiltEnabled ? 'Disable device tilt steering' : 'Enable device tilt steering'}
                title={tiltEnabled ? 'Tilt Steering On' : 'Enable Tilt Steering'}
                className={`lg:hidden w-8 h-8 inline-flex items-center justify-center rounded-lg shrink-0 transition-colors ${
                  tiltEnabled
                    ? 'bg-amber-500/25 border border-amber-400/60 text-amber-200'
                    : UI_CONTROL.subtleButton
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open Settings"
              title="Settings"
              className={`w-8 h-8 inline-flex items-center justify-center rounded-lg shrink-0 ${UI_CONTROL.subtleButton}`}
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={onTogglePeekMode}
              aria-label={titlePeekMode ? 'Exit Explore Mode' : 'Explore Open World'}
              title={titlePeekMode ? 'Return to Lobby Menu (Esc)' : 'Explore Open World (WASD / Drag / Areas)'}
              className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                titlePeekMode
                  ? `${UI_CONTROL.primaryCta}`
                  : 'bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/45 text-amber-200 transition-colors'
              }`}
            >
              {titlePeekMode ? (
                <>
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Exit Explore</span>
                </>
              ) : (
                <>
                  <Compass className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  <span className="hidden sm:inline">Explore World</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom 5-Tab Navigation Bar (< md) */}
      <nav
        aria-label="Mobile Lobby Navigation"
        className="md:hidden pointer-events-auto fixed inset-x-0 bottom-0 z-30 bg-[#0D0A09]/95 border-t border-white/12 px-2 pt-1.5 pb-[max(0.4rem,env(safe-area-inset-bottom))] [@media(max-height:540px)]:pt-1 [@media(max-height:540px)]:pb-1"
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
                onClick={() => onSelectTab(id)}
                variant="mobileBottom"
              />
            );
          })}
        </div>
      </nav>
    </>
  );
}

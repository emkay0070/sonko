import React from 'react';
import {
  Check,
  Compass,
  Globe,
  Play,
  SlidersHorizontal,
  Sparkles,
  Target,
} from 'lucide-react';
import { Link } from '../../router';
import { DailyMissionState } from '../../game/dailyMission';
import { countActiveModifiers } from '../../game/difficulty';
import {
  getCourtSizeLabel,
  getDifficultyLabel,
  getPlayModeLabel,
  LOCAL_PLAY_MODE_ORDER,
} from '../../game/matchLabels';
import { COURT_VENUES, ProgressionData, WorldPlaceSpec } from '../../game/progression';
import { getWorldPlaceImage } from '../../game/worldMedia';
import { ChallengeModifiers, CourtSize, Difficulty, PlayMode } from '../../game/types';
import { DailyMissionCard } from '../DailyMissionCard';
import { SegmentedControl, UI_BORDER, UI_CONTROL, UI_SURFACE, UI_TEXT } from '../ui';
import { LobbyTabId } from './LobbyTopBar';

interface LobbyHomeOverlayProps {
  activePlaceSpec: WorldPlaceSpec;
  weatherLabel: string;
  selectedMode: PlayMode;
  onSelectMode: (mode: PlayMode) => void;
  selectedCourtSize: CourtSize;
  selectedDifficulty: Difficulty;
  selectedModifiers: ChallengeModifiers;
  progression: ProgressionData;
  dailyMission: DailyMissionState;
  missionRerollAvailable: boolean;
  rerollLoading: boolean;
  rerollMessage: string | null;
  onRerollDailyMission: () => void;
  isOnline: boolean;
  onPlayMatch: () => void;
  onOpenQuickMatchSetup: () => void;
  onOpenWardrobe: () => void;
  onOpenOnlineLobby: () => void;
  onOpenTour: () => void;
  onExploreWorld: () => void;
  onNavigateTab: (tab: LobbyTabId) => void;
}

const QUICK_MODE_CHOICES: Array<{ id: PlayMode; label: string }> =
  LOCAL_PLAY_MODE_ORDER.map((id) => ({
    id,
    label: getPlayModeLabel(id, 'short'),
  }));

export function LobbyHomeOverlay({
  activePlaceSpec,
  weatherLabel,
  selectedMode,
  onSelectMode,
  selectedCourtSize,
  selectedDifficulty,
  selectedModifiers,
  progression,
  dailyMission,
  missionRerollAvailable,
  rerollLoading,
  rerollMessage,
  onRerollDailyMission,
  isOnline,
  onPlayMatch,
  onOpenQuickMatchSetup,
  onOpenWardrobe,
  onOpenOnlineLobby,
  onOpenTour,
  onExploreWorld,
  onNavigateTab,
}: LobbyHomeOverlayProps) {
  const venuesConquered = COURT_VENUES.filter(
    (v) => (progression.tourWins[v.id] ?? 0) > 0
  ).length;
  const nextTourVenue =
    COURT_VENUES.find((v) => (progression.tourWins[v.id] ?? 0) === 0) ?? COURT_VENUES[0];

  const effectiveMode: PlayMode = selectedMode === 'ONLINE_1V1' ? 'VS_BOT' : selectedMode;
  const activeWorldImg = getWorldPlaceImage(activePlaceSpec.id);
  const activeModCount = countActiveModifiers(selectedModifiers);

  return (
    <>
      {/* Edge-only neutral atmospheric legibility vignettes (keep center >= 75% open) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-32 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(8,7,7,0.58) 0%, rgba(8,7,7,0.16) 60%, rgba(8,7,7,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-52 -z-10"
        style={{
          background:
            'linear-gradient(0deg, rgba(8,7,7,0.72) 0%, rgba(8,7,7,0.24) 55%, rgba(8,7,7,0) 100%)',
        }}
      />

      <div className="flex-1 flex flex-col justify-between px-3 sm:px-6 lg:px-10 pt-3.5 pb-18 md:pb-4 [@media(max-height:540px)]:pt-1.5 [@media(max-height:540px)]:pb-12 md:[@media(max-height:540px)]:pb-2 pointer-events-none">
        {/* Top-Left Scenic Active World Card + Quick Explore Open World Trigger */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateTab('WORLD')}
              className={`pointer-events-auto group flex items-center gap-3.5 [@media(max-height:540px)]:gap-2.5 p-2 pr-4 [@media(max-height:540px)]:p-1.5 [@media(max-height:540px)]:pr-3 rounded-2xl ${UI_SURFACE.bar} border ${UI_BORDER.subtle} ${UI_BORDER.hover} transition-all cursor-pointer text-left ${UI_CONTROL.focusRing}`}
            >
              <div className="relative w-16 h-11 [@media(max-height:540px)]:w-11 [@media(max-height:540px)]:h-8 rounded-xl overflow-hidden border border-white/15 shrink-0">
                <img
                  src={activeWorldImg}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300/95 [@media(max-height:540px)]:hidden">
                  {activePlaceSpec.region}
                </div>
                <div className="flex items-baseline gap-2.5 mt-0.5 [@media(max-height:540px)]:mt-0">
                  <h2 className="font-display font-bold text-base sm:text-lg [@media(max-height:540px)]:text-sm text-[#FAF3E8] leading-tight">
                    {activePlaceSpec.name}
                  </h2>
                  <span className="text-[11px] font-semibold text-amber-300/85 group-hover:text-amber-200 transition-colors whitespace-nowrap">
                    Change Yard →
                  </span>
                </div>
                <div className={`mt-0.5 text-[11px] text-[#E5D3BE]/75 [@media(max-height:540px)]:hidden ${UI_TEXT.monoNum}`}>
                  {getCourtSizeLabel(selectedCourtSize, 'squares')}
                  <span aria-hidden="true" className="mx-1.5 text-white/30">·</span>
                  <span className="font-sans text-amber-200/90">
                    {getDifficultyLabel(selectedDifficulty)}
                  </span>
                  {activeModCount > 0 && (
                    <>
                      <span aria-hidden="true" className="mx-1.5 text-white/30">·</span>
                      <span className="font-sans text-amber-300">
                        {activeModCount} {activeModCount === 1 ? 'Mod' : 'Mods'}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true" className="mx-1.5 text-white/30">·</span>
                  <span className="font-sans">{weatherLabel}</span>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={onExploreWorld}
              className={`pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl ${UI_SURFACE.bar} hover:bg-amber-500/20 border border-amber-400/40 text-xs font-semibold text-amber-200 transition-colors cursor-pointer shadow-lg whitespace-nowrap ${UI_CONTROL.focusRing}`}
            >
              <Compass className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
              <span>Explore Open World</span>
            </button>
          </div>
        </div>

        {/* Bottom Perimeter Dock: Match Launcher (Bottom-Left) + Daily Mission & Tour Anchor (Bottom-Right) */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-5 [@media(max-height:540px)]:gap-2 mt-auto">
          {/* Compact Mobile Mission + Tour Strip (< md, hidden in short landscape tilt to keep yard clear) */}
          <div className={`pointer-events-auto md:hidden [@media(max-height:540px)]:hidden flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl ${UI_SURFACE.bar} border border-amber-400/30`}>
            <button
              type="button"
              onClick={() => onNavigateTab('PLAY')}
              className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
            >
              {dailyMission.completed ? (
                <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
              ) : (
                <Target className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              )}
              <span className="text-[11px] font-semibold text-[#FAF3E8] truncate">
                {dailyMission.completed ? 'Daily Mission Complete' : 'Daily Mission Active'}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenTour}
              className="inline-flex items-center gap-1 text-[11px] font-mono-num font-semibold text-amber-300 shrink-0 cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tour {venuesConquered}/4</span>
            </button>
          </div>

          {/* Bottom-Left Compact Match Launcher */}
          <div className="pointer-events-auto w-full md:w-[384px] [@media(max-height:540px)]:w-[310px] flex flex-col gap-2.5 [@media(max-height:540px)]:gap-1.5">
            {/* Compact Mode Switcher */}
            <SegmentedControl
              options={QUICK_MODE_CHOICES}
              value={effectiveMode}
              onChange={onSelectMode}
              ariaLabel="Quick Match Mode"
              variant="rule"
              size="sm"
              containerClassName={`grid-cols-4 rounded-2xl [@media(max-height:540px)]:rounded-xl ${UI_SURFACE.bar} ${UI_BORDER.subtle}`}
              buttonClassName="rounded-xl [@media(max-height:540px)]:py-1"
            />

            {/* Primary Play Match + Full Setup */}
            <div className="flex items-stretch gap-2.5 [@media(max-height:540px)]:gap-1.5">
              <button
                id="home-quick-match-btn"
                type="button"
                onClick={onPlayMatch}
                className={`flex-1 flex items-center justify-center gap-2.5 py-3.5 px-5 [@media(max-height:540px)]:py-2 [@media(max-height:540px)]:px-3 rounded-2xl [@media(max-height:540px)]:rounded-xl transition-all ${UI_CONTROL.primaryCta}`}
              >
                <Play className="w-5 h-5 [@media(max-height:540px)]:w-4 [@media(max-height:540px)]:h-4 fill-current shrink-0" aria-hidden="true" />
                <span className="font-display font-extrabold text-base [@media(max-height:540px)]:text-sm tracking-tight whitespace-nowrap">
                  Play Match
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenQuickMatchSetup}
                aria-label="Configure Match Rules & Venue"
                title="Match Setup (Court Size, AI, World)"
                className={`px-4 [@media(max-height:540px)]:px-3 rounded-2xl [@media(max-height:540px)]:rounded-xl ${UI_SURFACE.bar} hover:bg-white/[0.12] border ${UI_BORDER.default} text-[#FAF3E8] inline-flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${UI_CONTROL.focusRing}`}
              >
                <SlidersHorizontal className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <span>Setup</span>
              </button>
            </div>

            {/* Compact Secondary Row: Wardrobe & Stall + Online 1v1 */}
            <div className="grid grid-cols-2 gap-2.5 [@media(max-height:540px)]:gap-1.5">
              <button
                type="button"
                onClick={onOpenWardrobe}
                className={`flex items-center justify-center gap-2 py-2.5 [@media(max-height:540px)]:py-1.5 px-3 rounded-2xl [@media(max-height:540px)]:rounded-xl ${UI_SURFACE.bar} hover:bg-white/[0.12] border ${UI_BORDER.subtle} text-xs [@media(max-height:540px)]:text-[11px] font-semibold text-[#FAF3E8] transition-colors cursor-pointer whitespace-nowrap ${UI_CONTROL.focusRing}`}
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span>Wardrobe &amp; Stall</span>
              </button>

              <button
                type="button"
                onClick={onOpenOnlineLobby}
                className={`flex items-center justify-center gap-2 py-2.5 [@media(max-height:540px)]:py-1.5 px-3 rounded-2xl [@media(max-height:540px)]:rounded-xl ${UI_SURFACE.bar} hover:bg-white/[0.12] border ${UI_BORDER.subtle} text-xs [@media(max-height:540px)]:text-[11px] font-semibold text-[#FAF3E8] transition-colors cursor-pointer whitespace-nowrap ${UI_CONTROL.focusRing}`}
              >
                <Globe className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                <span>{isOnline ? 'Online 1v1' : 'Offline Mode'}</span>
              </button>
            </div>
          </div>

          {/* Bottom-Right Activity Anchor (Daily Mission + Uganda Tour Strip, desktop md+) */}
          <div className="pointer-events-auto hidden md:flex flex-col gap-3 w-[360px] [@media(max-height:540px)]:w-[260px]">
            <div className="[@media(max-height:540px)]:hidden">
              <DailyMissionCard
                missionState={dailyMission}
                onStartMission={onPlayMatch}
                onRerollMission={onRerollDailyMission}
                rerollAvailable={missionRerollAvailable}
                rerollLoading={rerollLoading}
                rerollMessage={rerollMessage}
              />
            </div>

            <div className={`flex items-center justify-between gap-3 px-4 py-3 [@media(max-height:540px)]:px-3 [@media(max-height:540px)]:py-2 rounded-2xl ${UI_SURFACE.bar} border ${UI_BORDER.subtle}`}>
              <button
                type="button"
                onClick={onOpenTour}
                className="flex items-center gap-3 text-left min-w-0 cursor-pointer group"
              >
                <div className="w-9 h-9 [@media(max-height:540px)]:w-7 [@media(max-height:540px)]:h-7 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                  <Compass className="w-4 h-4 text-amber-300" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#FAF3E8] group-hover:text-amber-200 transition-colors truncate">
                    Uganda Tour ·{' '}
                    <span className="font-mono-num text-amber-300">{venuesConquered}/4</span>
                  </div>
                  <div className="text-[11px] text-[#E5D3BE]/70 truncate [@media(max-height:540px)]:hidden">
                    Next: {nextTourVenue.shortName}
                  </div>
                </div>
              </button>

              <div className="text-right shrink-0 text-[11px] text-[#E5D3BE]/75 font-mono-num [@media(max-height:540px)]:hidden">
                <div>
                  Wins {progression.stats.matchesWon}/{progression.stats.matchesPlayed}
                </div>
                <div>Best {progression.stats.bestScore}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Desktop Slim Footer Line */}
        <footer className="hidden md:flex [@media(max-height:540px)]:hidden pointer-events-auto items-center justify-between gap-4 pt-3 mt-2.5 border-t border-white/10 text-[11px] text-[#E5D3BE]/70">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <span>Hold Click / Space to Toss</span>
            <span aria-hidden="true">·</span>
            <span>A / D Balance</span>
            <span aria-hidden="true">·</span>
            <span>Right-Drag Orbit</span>
            <span aria-hidden="true">·</span>
            <span>H View Bar</span>
          </div>
          <nav
            aria-label="Game guide and legal pages"
            className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5"
          >
            <Link to="/how-to-play" className="text-amber-300/85 hover:text-amber-200 underline underline-offset-2">
              How to Play
            </Link>
            <Link to="/about" className="text-amber-300/85 hover:text-amber-200 underline underline-offset-2">
              About
            </Link>
            <Link to="/privacy" className="text-amber-300/85 hover:text-amber-200 underline underline-offset-2">
              Privacy Policy
            </Link>
            <Link to="/terms" className="text-amber-300/85 hover:text-amber-200 underline underline-offset-2">
              Terms
            </Link>
            <Link to="/contact" className="text-amber-300/85 hover:text-amber-200 underline underline-offset-2">
              Contact
            </Link>
          </nav>
        </footer>
      </div>
    </>
  );
}

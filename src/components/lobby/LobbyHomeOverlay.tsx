import React from 'react';
import {
  ArrowRight,
  Check,
  Compass,
  Play,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Target,
} from 'lucide-react';
import { DailyMissionState, getDailyMissionSpec } from '../../game/dailyMission';
import { countActiveModifiers } from '../../game/difficulty';
import {
  getCourtSizeLabel,
  getDifficultyLabel,
  getPlayModeLabel,
  LOCAL_PLAY_MODE_ORDER,
} from '../../game/matchLabels';
import { COURT_VENUES, ProgressionData, WorldPlaceSpec } from '../../game/progression';
import { ChallengeModifiers, CourtSize, Difficulty, PlayMode } from '../../game/types';
import { CowrieIcon, UI_TEXT } from '../ui';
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
  const missionSpec = getDailyMissionSpec(dailyMission.missionId);

  const effectiveMode: PlayMode = selectedMode === 'ONLINE_1V1' ? 'VS_BOT' : selectedMode;
  const activeModCount = countActiveModifiers(selectedModifiers);

  return (
    <>
      {/* Restrained cinematic edge vignettes (keeps 85%+ center completely clear for 3D court & character) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-44 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,25,21,0.78) 0%, rgba(18,29,24,0.34) 58%, rgba(18,29,24,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-0 w-[min(560px,85vw)] h-64 -z-10"
        style={{
          background:
            'radial-gradient(ellipse at top left, rgba(16,25,21,0.68) 0%, rgba(16,25,21,0.28) 52%, rgba(16,25,21,0) 82%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-48 -z-10"
        style={{
          background:
            'linear-gradient(0deg, rgba(16,25,21,0.88) 0%, rgba(18,29,24,0.36) 65%, rgba(18,29,24,0) 100%)',
        }}
      />

      <div className="flex-1 flex flex-col justify-between px-4 sm:px-6 lg:px-10 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-4 pb-20 md:pb-6 [@media(max-height:540px)]:pt-2 [@media(max-height:540px)]:pb-14 md:[@media(max-height:540px)]:pb-3 pointer-events-none">
        
        {/* Upper Area: Selected Courtyard presented with PROMINENT TYPOGRAPHY (no heavy card) */}
        <div className="pointer-events-auto flex items-start justify-between gap-4 max-w-xl">
          <div className="flex flex-col gap-1 [@media(max-height:540px)]:gap-0.5 text-left text-shadow-world">
            {/* Kicker */}
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] [@media(max-height:540px)]:text-[10px]">
              <span>East Africa Circuit</span>
              <span aria-hidden="true" className="text-[#F5ECDD]/45">·</span>
              <span className="text-[#F0A67F]">{activePlaceSpec.region}</span>
            </div>

            {/* Prominent Courtyard Headline */}
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl lg:text-4xl [@media(max-height:540px)]:text-xl text-[#F5ECDD] tracking-tight leading-tight">
              {activePlaceSpec.name}
            </h1>

            {/* Quiet, unboxed metadata */}
            <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#F5ECDD]/90 [@media(max-height:540px)]:hidden ${UI_TEXT.monoNum}`}>
              <span>{getCourtSizeLabel(selectedCourtSize, 'squares')}</span>
              <span aria-hidden="true" className="text-[#F5ECDD]/40">·</span>
              <span className="font-sans text-[#F5ECDD]">{getDifficultyLabel(selectedDifficulty)}</span>
              {activeModCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-[#F5ECDD]/40">·</span>
                  <span className="font-sans text-[#EFB342]">
                    {activeModCount} {activeModCount === 1 ? 'Mod' : 'Mods'}
                  </span>
                </>
              )}
              <span aria-hidden="true" className="text-[#F5ECDD]/40">·</span>
              <span className="font-sans font-medium text-[#AED09F]">{weatherLabel}</span>
            </div>

            {/* Subtle Switch Courtyard Trigger */}
            <div className="pt-1.5 [@media(max-height:540px)]:pt-0.5 flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigateTab('WORLD')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EFB342] hover:text-[#F3BE58] transition-colors cursor-pointer group py-1"
              >
                <span>Switch Courtyard</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Center of the viewport: 100% UNOBSTRUCTED to showcase character & 3D murram hopscotch court */}

        {/* Lower Perimeter: Dominant Play Match CTA (Left/Bottom) + Simplified Mission/Tour (Right) */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4 [@media(max-height:540px)]:gap-2 mt-auto">
          
          {/* Compact Mobile Portrait Quest + Tour Strip (< md, hidden in short landscape) */}
          <div className="pointer-events-auto md:hidden [@media(max-height:540px)]:hidden flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#18251F]/75 border border-[#F5ECDD]/10 backdrop-blur-md">
            <button
              type="button"
              onClick={() => onNavigateTab('PLAY')}
              className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
            >
              {dailyMission.completed ? (
                <Check className="w-3.5 h-3.5 text-[#819A76] shrink-0" aria-hidden="true" />
              ) : (
                <Target className="w-3.5 h-3.5 text-[#EFB342] shrink-0" aria-hidden="true" />
              )}
              <span className="text-xs font-medium text-[#F5ECDD] truncate">
                {missionSpec.title}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenTour}
              className={`inline-flex items-center gap-1 text-[11px] font-bold text-[#EFB342] shrink-0 cursor-pointer ${UI_TEXT.monoNum}`}
            >
              <span>Tour {venuesConquered}/4</span>
            </button>
          </div>

          {/* Action Hub: Play Match as Single Dominant Primary Action */}
          <div className="pointer-events-auto w-full md:w-[360px] [@media(max-height:540px)]:w-[300px] flex flex-col gap-2.5 [@media(max-height:540px)]:gap-1.5">
            {/* Clean Segmented Mode Selector */}
            <div className="p-1 rounded-xl bg-[#18251F]/80 border border-[#F5ECDD]/10 backdrop-blur-md grid grid-cols-4 gap-1">
              {QUICK_MODE_CHOICES.map((m) => {
                const active = effectiveMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMode(m.id)}
                    aria-pressed={active}
                    className={`min-h-[34px] [@media(max-height:540px)]:min-h-[28px] py-1 px-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer truncate ${
                      active
                        ? 'bg-[#EFB342] text-[#18251F] shadow-sm font-bold'
                        : 'text-[#F5ECDD]/70 hover:text-[#F5ECDD]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* Dominant Primary Play Button + Quick Setup Icon */}
            <div className="flex items-stretch gap-2">
              <button
                id="home-quick-match-btn"
                type="button"
                onClick={onPlayMatch}
                className="flex-1 min-h-[48px] [@media(max-height:540px)]:min-h-[40px] flex items-center justify-center gap-3 py-3.5 px-6 [@media(max-height:540px)]:py-2 [@media(max-height:540px)]:px-4 rounded-xl bg-[#EFB342] hover:bg-[#F3BE58] text-[#18251F] font-display font-extrabold text-lg [@media(max-height:540px)]:text-base tracking-tight shadow-[0_10px_25px_-5px_rgba(239,179,66,0.4)] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EFB342]"
              >
                <Play className="w-5 h-5 [@media(max-height:540px)]:w-4 [@media(max-height:540px)]:h-4 fill-current" aria-hidden="true" />
                <span>PLAY MATCH</span>
              </button>

              <button
                type="button"
                onClick={onOpenQuickMatchSetup}
                title="Match Rules & Modifiers"
                aria-label="Configure Match Rules"
                className="min-w-[44px] px-3.5 rounded-xl bg-[#18251F]/80 hover:bg-[#18251F] border border-[#F5ECDD]/14 text-[#F5ECDD] hover:text-[#EFB342] inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Secondary Actions: Character Customizer + Free Roam Explore */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenWardrobe}
                className="min-h-[40px] [@media(max-height:540px)]:min-h-[34px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#18251F]/70 hover:bg-[#18251F]/95 border border-[#F5ECDD]/12 text-xs font-medium text-[#F5ECDD] transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#EFB342] shrink-0" aria-hidden="true" />
                <span>Customize</span>
              </button>

              <button
                type="button"
                onClick={onExploreWorld}
                className="min-h-[40px] [@media(max-height:540px)]:min-h-[34px] flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-[#18251F]/70 hover:bg-[#18251F]/95 border border-[#F5ECDD]/12 text-xs font-medium text-[#F5ECDD] transition-colors cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5 text-[#819A76] shrink-0" aria-hidden="true" />
                <span>Explore World</span>
              </button>
            </div>
          </div>

          {/* Simplified Daily Mission & Uganda Tour Status (Quiet, non-intrusive; compact in landscape) */}
          <div className="pointer-events-auto hidden md:flex flex-col gap-2 w-[300px] [@media(max-height:540px)]:w-[240px]">
            {/* Daily Mission Strip */}
            <div className="[@media(max-height:540px)]:hidden p-3 rounded-xl bg-[#18251F]/75 border border-[#F5ECDD]/10 backdrop-blur-md flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-[#F5ECDD]">
                  {dailyMission.completed ? (
                    <Check className="w-3.5 h-3.5 text-[#819A76]" aria-hidden="true" />
                  ) : (
                    <Target className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  )}
                  <span>Daily Quest</span>
                </div>
                <div className="flex items-center gap-1 text-[11px] font-bold text-[#EFB342]">
                  <CowrieIcon className="w-3 h-3" />
                  <span>+{missionSpec.cowrieReward}</span>
                </div>
              </div>

              <p className="text-[11px] text-[#F5ECDD]/75 leading-tight truncate">
                {missionSpec.title}
              </p>

              {/* Progress bar */}
              <div className="w-full h-1.5 rounded-full bg-black/40 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${dailyMission.completed ? 'bg-[#819A76]' : 'bg-[#EFB342]'}`}
                  style={{
                    width: `${Math.min(100, Math.round((dailyMission.progress / Math.max(1, missionSpec.target)) * 100))}%`,
                  }}
                />
              </div>

              {missionRerollAvailable && !dailyMission.completed && (
                <div className="flex items-center justify-between pt-0.5 text-[10px]">
                  <span className="text-[#F5ECDD]/50">
                    {dailyMission.progress}/{missionSpec.target}
                  </span>
                  <button
                    type="button"
                    onClick={onRerollDailyMission}
                    disabled={rerollLoading}
                    className="text-[#EFB342] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCw className={`w-2.5 h-2.5 ${rerollLoading ? 'animate-spin' : ''}`} />
                    <span>Reroll Quest</span>
                  </button>
                </div>
              )}
            </div>

            {/* Uganda Tour Progress Line */}
            <button
              type="button"
              onClick={onOpenTour}
              className="px-3 py-2 rounded-xl bg-[#18251F]/75 hover:bg-[#18251F] border border-[#F5ECDD]/10 backdrop-blur-md flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Compass className="w-3.5 h-3.5 text-[#B96D47] shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-[#F5ECDD] truncate">
                  Tour: {venuesConquered}/4 Courts
                </span>
              </div>
              <span className="text-[10px] font-bold text-[#EFB342] uppercase tracking-wider shrink-0">
                {nextTourVenue.shortName} →
              </span>
            </button>
          </div>

        </div>

      </div>
    </>
  );
}

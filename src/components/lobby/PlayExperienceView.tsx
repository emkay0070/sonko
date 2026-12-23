import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CloudRain,
  Compass,
  Globe,
  MapPin,
  Play,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trophy,
  Users,
  Wind,
} from 'lucide-react';
import { Link } from '../../router';
import {
  CHALLENGE_MODIFIER_ORDER,
  CHALLENGE_MODIFIER_SPECS,
  countActiveModifiers,
  DIFFICULTY_PROFILES,
} from '../../game/difficulty';
import {
  COURT_SIZE_SECTION_LABEL,
  DIFFICULTY_ORDER,
  DIFFICULTY_SECTION_LABEL,
  getCourtSizeLabel,
  getDifficultyDescription,
  getDifficultyLabel,
} from '../../game/matchLabels';
import {
  COURT_VENUES,
  getPlaceSpec,
  getVenueSpec,
  ProgressionData,
  WorldPlaceId,
} from '../../game/progression';
import { PeriodPreset } from '../../game/settings';
import type { PlayableRulesetId } from '../../game/matchPreferences';
import {
  ChallengeModifierId,
  ChallengeModifiers,
  CourtSize,
  CourtVenueId,
  Difficulty,
  PlayMode,
  WeatherMode,
} from '../../game/types';
import { WEATHER_MODE_OPTIONS } from '../../game/weather';
import { HorizontalCarousel, SegmentedControl, UI_BORDER, UI_CONTROL, UI_TEXT } from '../ui';
import { CourtyardCarousel } from './CourtyardCarousel';

import heroActionImg from '../../assets/images/hero_sonko_fortnite_action_1797230287701.jpg';
import courtyardPlayImg from '../../assets/images/hero_sonko_courtyard_play_1795599933272.jpg';
import compoundBackdropImg from '../../assets/images/sonko_courtyard_backdrop_1794906695971.jpg';
import stoneEmblemImg from '../../assets/images/sonko_emblem_stone_1794906695885.jpg';
import entebbeWorldImg from '../../assets/images/world_entebbe_lakeshore_1795599934486.jpg';
import ndereWorldImg from '../../assets/images/world_ndere_lanterns_1795599935013.jpg';

export type PlaySubView = 'EXPERIENCES' | 'COURTYARDS' | 'PREP';
export type PrepStage = 0 | 1 | 2;

export type PlayExperienceId =
  | 'quick_match'
  | 'uganda_tour'
  | 'solo_practice'
  | 'local_multi'
  | 'team_2v2'
  | 'online_1v1'
  | 'kisenda';

interface ExperienceItem {
  id: PlayExperienceId;
  title: string;
  kicker: string;
  meta: string;
  description: string;
  image: string;
  mode?: PlayMode;
  launchLabel: string;
  supportsPrep: boolean;
}

interface PlayExperienceViewProps {
  selectedRulesetId: PlayableRulesetId;
  onSelectRulesetId: (id: PlayableRulesetId) => void;
  selectedExperienceId: PlayExperienceId;
  onSelectExperienceId: (id: PlayExperienceId) => void;
  onPreviewExperienceChange?: (id: PlayExperienceId | null) => void;
  onSubViewChange?: (subView: PlaySubView) => void;
  selectedMode: PlayMode;
  onSelectMode: (mode: PlayMode) => void;
  selectedDifficulty: Difficulty;
  onSelectDifficulty: (diff: Difficulty) => void;
  selectedModifiers: ChallengeModifiers;
  onToggleModifier: (id: ChallengeModifierId) => void;
  onClearModifiers: () => void;
  selectedCourtSize: CourtSize;
  onSelectCourtSize: (size: CourtSize) => void;
  selectedPlace: WorldPlaceId;
  onSelectPlace: (place: WorldPlaceId) => void;
  selectedPeriod: PeriodPreset;
  onSelectPeriod: (period: PeriodPreset) => void;
  selectedWeatherMode: WeatherMode;
  onSelectWeatherMode: (weather: WeatherMode) => void;
  progression: ProgressionData;
  isOnline: boolean;
  onStartMatch: () => void;
  onStartQuickMode: (mode: PlayMode) => void;
  onStartTourStop: (venueId: CourtVenueId) => void;
  onOpenTourModal: () => void;
  onOpenOnlineLobby: () => void;
}

const PERIOD_OPTIONS: Array<{ id: PeriodPreset; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'morning', label: 'Morning' },
  { id: 'midday', label: 'Midday' },
  { id: 'golden', label: 'Golden' },
  { id: 'night', label: 'Night' },
];

const PREP_STAGES: Array<{ id: PrepStage; step: string; label: string; optional?: boolean }> = [
  { id: 0, step: '01', label: 'Mode, Court & AI' },
  { id: 1, step: '02', label: 'Atmosphere', optional: true },
  { id: 2, step: '03', label: 'Match Summary' },
];

function formatPeriodLabel(period: PeriodPreset): string {
  if (period === 'golden') return 'Golden Hour';
  if (period === 'auto') return 'Venue Auto';
  return period.charAt(0).toUpperCase() + period.slice(1);
}

export function getExperienceIdForMode(mode: PlayMode): PlayExperienceId {
  switch (mode) {
    case 'SOLO':
      return 'solo_practice';
    case 'TWO_PLAYER':
      return 'local_multi';
    case 'TEAM_2V2':
      return 'team_2v2';
    case 'ONLINE_1V1':
      return 'online_1v1';
    case 'VS_BOT':
    default:
      return 'quick_match';
  }
}

export function PlayExperienceView({
  selectedRulesetId,
  onSelectRulesetId,
  selectedExperienceId,
  onSelectExperienceId,
  onPreviewExperienceChange,
  onSubViewChange,
  selectedMode,
  onSelectMode,
  selectedDifficulty,
  onSelectDifficulty,
  selectedModifiers,
  onToggleModifier,
  onClearModifiers,
  selectedCourtSize,
  onSelectCourtSize,
  selectedPlace,
  onSelectPlace,
  selectedPeriod,
  onSelectPeriod,
  selectedWeatherMode,
  onSelectWeatherMode,
  progression,
  isOnline,
  onStartMatch,
  onStartQuickMode,
  onStartTourStop,
  onOpenTourModal,
  onOpenOnlineLobby,
}: PlayExperienceViewProps) {
  const isTraditional = selectedRulesetId === 'traditional_sonko_v1';
  const [subView, setSubView] = useState<PlaySubView>('EXPERIENCES');
  const [returnFromCourtyard, setReturnFromCourtyard] = useState<'EXPERIENCES' | 'PREP'>(
    'EXPERIENCES'
  );
  const [prepStage, setPrepStage] = useState<PrepStage>(0);
  const stageTrackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onSubViewChange?.(subView);
  }, [subView, onSubViewChange]);

  useEffect(() => {
    return () => {
      onPreviewExperienceChange?.(null);
    };
  }, [onPreviewExperienceChange]);

  const venuesConquered = useMemo(
    () => COURT_VENUES.filter((v) => (progression.tourWins[v.id] ?? 0) > 0).length,
    [progression.tourWins]
  );

  const nextTourVenue = useMemo(
    () => COURT_VENUES.find((v) => (progression.tourWins[v.id] ?? 0) === 0) ?? COURT_VENUES[0],
    [progression.tourWins]
  );

  const activePlaceSpec = getPlaceSpec(selectedPlace);
  const activeVenueSpec = getVenueSpec(activePlaceSpec.venueId);
  const activeModCount = countActiveModifiers(selectedModifiers);
  const activeWeatherOpt =
    WEATHER_MODE_OPTIONS.find((w) => w.id === selectedWeatherMode) ?? WEATHER_MODE_OPTIONS[0];
  const diffMult = DIFFICULTY_PROFILES[selectedDifficulty].cowrieMultiplier;

  const experiences = useMemo<ExperienceItem[]>(
    () => [
      {
        id: 'quick_match',
        title: 'Quick Match',
        kicker: isTraditional ? 'Primary · Traditional' : 'Digital Format',
        meta: isTraditional
          ? '1v1 · VS Namukasa AI · 9-Class X-Court'
          : '1v1 · VS Amina · Instant Rules',
        description: isTraditional
          ? 'Authentic Ugandan Traditional SONKO: throw Ekyana, hop P1–S2, READY eyes-closed walk, and backward house-building.'
          : 'Digital competition hopscotch match against Amina with live crosswinds, bounce physics, and House claims.',
        image: heroActionImg,
        mode: 'VS_BOT',
        launchLabel: isTraditional ? 'Play Traditional SONKO' : 'Launch Quick Match',
        supportsPrep: true,
      },
      {
        id: 'uganda_tour',
        title: 'Uganda Tour',
        kicker: 'Regional Circuit',
        meta: `${venuesConquered}/${COURT_VENUES.length} Stamps · Next: ${nextTourVenue.shortName}`,
        description:
          'Play Kampala, Primary Schoolyard, Entebbe, Trading Centre, and Ndere courtyards with either Traditional 9-Class X-Court or Digital rules.',
        image: compoundBackdropImg,
        mode: 'VS_BOT',
        launchLabel: `Play ${nextTourVenue.shortName}`,
        supportsPrep: true,
      },
      {
        id: 'solo_practice',
        title: isTraditional ? 'Solo vs AI' : 'Solo Practice',
        kicker: 'Skill & Mastery',
        meta: isTraditional ? '1P vs Namukasa · Full Rules' : '1 Player · Score & Aim Chase',
        description: isTraditional
          ? 'Practice every phase of Traditional SONKO from P1 through READY and house building against fair AI.'
          : 'Sharpen your Ejjinja river-stone throws, single-foot balance, and streak mastery at your own pace.',
        image: stoneEmblemImg,
        mode: 'SOLO',
        launchLabel: isTraditional ? 'Start Practice' : 'Start Solo Run',
        supportsPrep: true,
      },
      {
        id: 'local_multi',
        title: 'Local Multiplayer',
        kicker: 'Same Device',
        meta: '2 Players · Pass & Play',
        description: isTraditional
          ? 'Share one screen for authentic 2-player Traditional SONKO with Kiiyambi requests and personal houses.'
          : 'Share one screen in digital turn-by-turn Sonko across your chosen courtyard and square count.',
        image: courtyardPlayImg,
        mode: 'TWO_PLAYER',
        launchLabel: 'Start 2P Match',
        supportsPrep: true,
      },
      {
        id: 'team_2v2',
        title: isTraditional ? '3-Player Local' : '2v2 Teams',
        kicker: 'Squad Courtyard',
        meta: isTraditional ? '3 Players · Kato, Namukasa & Auma' : '4 Players · Cranes vs Waves',
        description: isTraditional
          ? 'Local 3-player Traditional SONKO pass-and-play where every house is individually owned and protected.'
          : 'Join Kato against Amina & Mugisha in tactical team play where partners defend shared Houses.',
        image: courtyardPlayImg,
        mode: 'TEAM_2V2',
        launchLabel: isTraditional ? 'Start 3P Match' : 'Start 2v2 Teams',
        supportsPrep: true,
      },
      {
        id: 'online_1v1',
        title: 'Online 1v1',
        kicker: isTraditional ? 'Digital Format Only' : 'Live Courtyard Duel',
        meta: isTraditional
          ? 'Traditional Online Coming Soon · Digital Ready'
          : isOnline
            ? '1v1 · Room Codes Ready'
            : 'Offline · Reconnect Required',
        description: isTraditional
          ? 'Online rooms currently support Digital 5/10-Square only. Switch to Digital format to host or join live rooms.'
          : 'Host a 4-character invite room or join public matchmaking with synced wind and loadouts.',
        image: entebbeWorldImg,
        mode: 'ONLINE_1V1',
        launchLabel: isTraditional ? 'Digital Online Only' : 'Open Online Lobby',
        supportsPrep: true,
      },
      {
        id: 'kisenda',
        title: 'Kisenda',
        kicker: 'Traditional Heritage',
        meta: 'Upcoming Traditional Mode',
        description:
          'Planned East African traditional sport mode joining future Sonko courtyard seasons.',
        image: ndereWorldImg,
        launchLabel: 'Rules Guide',
        supportsPrep: false,
      },
    ],
    [isOnline, isTraditional, nextTourVenue.shortName, venuesConquered]
  );

  const activeExpIndex = Math.max(
    0,
    experiences.findIndex((e) => e.id === selectedExperienceId)
  );
  const activeExp = experiences[activeExpIndex] ?? experiences[0];

  // Authoritative mode/experience alignment (never coerces Online 1v1 to VS Bot)
  const handleSelectExperience = useCallback(
    (exp: ExperienceItem) => {
      onSelectExperienceId(exp.id);
      if (exp.mode) {
        onSelectMode(exp.mode);
      }
    },
    [onSelectExperienceId, onSelectMode]
  );

  // If Prep is open while Kisenda is somehow active, return cleanly to Experiences
  useEffect(() => {
    if (subView === 'PREP' && !activeExp.supportsPrep) {
      setSubView('EXPERIENCES');
    }
  }, [activeExp.supportsPrep, subView]);

  const handleLaunchActiveExperience = useCallback(() => {
    if (activeExp.id === 'uganda_tour') {
      onStartTourStop(nextTourVenue.id);
      return;
    }
    if (activeExp.id === 'online_1v1' || selectedMode === 'ONLINE_1V1') {
      if (isTraditional) {
        return;
      }
      onOpenOnlineLobby();
      return;
    }
    if (activeExp.id === 'solo_practice') {
      onStartQuickMode('SOLO');
      return;
    }
    if (activeExp.id === 'local_multi') {
      onStartQuickMode('TWO_PLAYER');
      return;
    }
    if (activeExp.id === 'team_2v2') {
      onStartQuickMode('TEAM_2V2');
      return;
    }
    if (activeExp.id === 'quick_match') {
      onStartQuickMode('VS_BOT');
      return;
    }
    onStartMatch();
  }, [
    activeExp.id,
    nextTourVenue.id,
    onOpenOnlineLobby,
    onStartMatch,
    onStartQuickMode,
    onStartTourStop,
    selectedMode,
  ]);

  const openCourtyardPicker = useCallback((returnTo: 'EXPERIENCES' | 'PREP') => {
    setReturnFromCourtyard(returnTo);
    setSubView('COURTYARDS');
  }, []);

  const openMatchPrep = useCallback(() => {
    if (!activeExp.supportsPrep) return;
    setPrepStage(0);
    setSubView('PREP');
  }, [activeExp.supportsPrep]);

  // Keep Match Prep horizontal stage track synced when stage changes
  useEffect(() => {
    if (subView !== 'PREP') return;
    const el = stageTrackRef.current;
    if (!el) return;
    const targetLeft = prepStage * el.clientWidth;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({
      left: targetLeft,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [prepStage, subView]);

  const handleStageScroll = useCallback(() => {
    const el = stageTrackRef.current;
    if (!el || el.clientWidth <= 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    const clamped = Math.max(0, Math.min(2, idx)) as PrepStage;
    if (clamped !== prepStage) {
      setPrepStage(clamped);
    }
  }, [prepStage]);

  // Experience-aware rules applicability
  const hasAiOpponents =
    activeExp.id === 'quick_match' ||
    activeExp.id === 'uganda_tour' ||
    activeExp.id === 'team_2v2';
  const isLocalPassAndPlay = activeExp.id === 'local_multi';
  const isOnlineMatch = activeExp.id === 'online_1v1';
  const isSoloMatch = activeExp.id === 'solo_practice';

  const essentialMatchSummary = useMemo(() => {
    const courtSq = isTraditional
      ? '9-Class X-Court'
      : getCourtSizeLabel(selectedCourtSize, 'squares');
    const diffLabel = getDifficultyLabel(selectedDifficulty);
    const modSuffix = !isTraditional && activeModCount > 0 ? ` · ${activeModCount} Mods` : '';

    switch (activeExp.id) {
      case 'uganda_tour':
        return `Stop: ${nextTourVenue.shortName} · ${courtSq}${isTraditional ? ' · Traditional' : ` · ${diffLabel} AI${modSuffix}`}`;
      case 'solo_practice':
        return isTraditional
          ? `1P vs Namukasa AI · ${courtSq} · Traditional Rules`
          : `1P Mastery · ${courtSq} · ${diffLabel} Physics${modSuffix}`;
      case 'local_multi':
        return isTraditional
          ? `2P Pass & Play · ${courtSq} · Traditional Rules`
          : `2P Pass & Play · ${courtSq} · Standard Rules`;
      case 'team_2v2':
        return isTraditional
          ? `3P Local Match · ${courtSq} · Traditional Rules`
          : `Cranes vs Waves · ${courtSq} · ${diffLabel} AI${modSuffix}`;
      case 'online_1v1':
        return isTraditional
          ? 'Traditional Online Unavailable · Switch to Digital Format'
          : `${isOnline ? 'Online Ready' : 'Offline'} · ${courtSq} · ${diffLabel} Rules${modSuffix}`;
      case 'kisenda':
        return 'Upcoming Traditional Mode · Courtyard Season';
      case 'quick_match':
      default:
        return isTraditional
          ? `VS Namukasa AI · ${courtSq} · Traditional Rules`
          : `VS Amina · ${courtSq} · ${diffLabel} AI${modSuffix}`;
    }
  }, [
    activeExp.id,
    activeModCount,
    isOnline,
    isTraditional,
    nextTourVenue.shortName,
    selectedCourtSize,
    selectedDifficulty,
  ]);

  const prepRulesSummary = useMemo(() => {
    if (isTraditional) return 'Traditional · 9-Class X-Court';
    if (isLocalPassAndPlay) return `${getCourtSizeLabel(selectedCourtSize, 'full')} · Pass & Play`;
    return `${getCourtSizeLabel(selectedCourtSize, 'full')} · ${getDifficultyLabel(selectedDifficulty)}`;
  }, [isLocalPassAndPlay, isTraditional, selectedCourtSize, selectedDifficulty]);

  const prepRulesSubline = useMemo(() => {
    if (isTraditional) return 'Authentic Ugandan rules · Any courtyard';
    if (isLocalPassAndPlay) return 'Equal physics · 1.0x Standard';
    return activeModCount > 0 ? `${activeModCount} Modifiers Active` : 'Standard Rules';
  }, [activeModCount, isLocalPassAndPlay, isTraditional]);

  return (
    <div className="relative flex-1 flex flex-col justify-between overflow-hidden pointer-events-none">
      {/* Subtle Feathered Edge Scrims — Keeps live 3D courtyard open behind UI */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-36 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,25,21,0.78) 0%, rgba(16,25,21,0.32) 60%, rgba(16,25,21,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-[50vh] -z-10"
        style={{
          background:
            'linear-gradient(0deg, rgba(13,21,17,0.93) 0%, rgba(18,29,24,0.62) 54%, rgba(18,29,24,0) 100%)',
        }}
      />

      {/* CONTEXTUAL TOP BREADCRUMB (Only shown during Courtyard Picker or Match Prep) */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pt-2 sm:pt-3 [@media(max-height:540px)]:pt-1 flex items-center justify-between gap-3 min-h-[34px]">
        {subView !== 'EXPERIENCES' ? (
          <>
            <button
              type="button"
              onClick={() =>
                setSubView(subView === 'COURTYARDS' ? returnFromCourtyard : 'EXPERIENCES')
              }
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#121D18]/88 hover:bg-[#121D18] border border-[#F5ECDD]/16 text-xs font-display font-bold text-[#F5ECDD] hover:text-[#EFB342] transition-colors cursor-pointer ${UI_CONTROL.focusRing}`}
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
              <span>
                Back to{' '}
                {subView === 'COURTYARDS' && returnFromCourtyard === 'PREP'
                  ? 'Configure'
                  : activeExp.title}
              </span>
            </button>

            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#EFB342] text-shadow-world hidden sm:inline">
              {subView === 'COURTYARDS'
                ? 'Contextual Courtyard Selection'
                : `Configure · ${activeExp.title}`}
            </span>
          </>
        ) : (
          <div className="w-full flex items-center justify-between gap-4">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] text-shadow-world">
              Play · Experience
            </span>
            {activeExp.id === 'uganda_tour' ? (
              <button
                type="button"
                onClick={onOpenTourModal}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold text-[#EFB342] hover:text-[#F3BE58] text-shadow-world cursor-pointer ${UI_CONTROL.focusRing} rounded-md px-1.5 py-0.5`}
              >
                <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Tour Map</span>
              </button>
            ) : (
              <span className="hidden md:inline text-xs text-[#F5ECDD]/78 text-shadow-world">
                Swipe, drag, or use ← → keys
              </span>
            )}
          </div>
        )}
      </div>

      {/* CENTER / LOWER STAGE CONTENT (Horizontal-First, Zero Vertical Scroll Traps) */}
      <div className="flex-1 flex flex-col justify-end pb-2 [@media(max-height:540px)]:pb-1 min-h-0">
        {subView === 'EXPERIENCES' && (
          <section
            aria-label="Play Experiences"
            className="pointer-events-auto flex flex-col gap-2 [@media(max-height:540px)]:gap-1"
          >
            {/* Concise Heading Row + Independent Format Selector */}
            <div className="px-4 sm:px-8 lg:px-12 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div className="flex flex-col gap-1 min-w-0">
                <h2 className="font-display font-extrabold text-xl sm:text-2xl lg:text-3xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight text-shadow-world truncate">
                  {isTraditional ? 'Traditional SONKO' : 'Digital Competition'}
                </h2>
                <span className="hidden sm:inline text-xs text-[#A7C29B] text-shadow-world truncate">
                  {activeExp.meta}
                </span>
              </div>
              <div className="w-full sm:w-auto sm:min-w-[330px]">
                <SegmentedControl
                  options={[
                    { id: 'traditional_sonko_v1' as PlayableRulesetId, label: 'Traditional · 9-Class' },
                    { id: 'digital_classic_10' as PlayableRulesetId, label: 'Digital · 10-Sq' },
                    { id: 'digital_quick_5' as PlayableRulesetId, label: 'Digital · 5-Sq' },
                  ]}
                  value={selectedRulesetId}
                  onChange={(nextId) => {
                    onSelectRulesetId(nextId);
                    if (nextId === 'digital_classic_10') onSelectCourtSize(10);
                    if (nextId === 'digital_quick_5') onSelectCourtSize(5);
                  }}
                  ariaLabel="Court Topology and Ruleset"
                  variant="action"
                  size="sm"
                  containerClassName="grid-cols-3"
                />
              </div>
            </div>

            {/* Horizontal Experience Deck */}
            <HorizontalCarousel
              ariaLabel="Play Experiences"
              itemCount={experiences.length}
              activeIndex={activeExpIndex}
              itemLabels={experiences.map((e) => e.title)}
              onActiveIndexChange={(idx) => {
                const next = experiences[idx];
                if (next) handleSelectExperience(next);
              }}
            >
              {experiences.map((exp, idx) => {
                const isSelected = idx === activeExpIndex;
                return (
                  <div
                    key={exp.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectExperience(exp)}
                    onMouseEnter={() => onPreviewExperienceChange?.(exp.id)}
                    onMouseLeave={() => onPreviewExperienceChange?.(null)}
                    onFocus={() => onPreviewExperienceChange?.(exp.id)}
                    onBlur={() => onPreviewExperienceChange?.(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isSelected) {
                          if (exp.id === 'kisenda') return;
                          handleLaunchActiveExperience();
                        } else {
                          handleSelectExperience(exp);
                        }
                      }
                    }}
                    className={`group relative snap-center shrink-0 w-[260px] sm:w-[312px] lg:w-[348px] h-[212px] sm:h-[252px] lg:h-[272px] [@media(max-height:540px)]:w-[244px] [@media(max-height:540px)]:h-[158px] rounded-2xl overflow-hidden border text-left transition-all duration-200 cursor-pointer flex flex-col justify-end ${UI_CONTROL.focusRing} ${
                      isSelected
                        ? 'border-[#EFB342] ring-1 ring-[#EFB342]/75 shadow-[0_22px_44px_-12px_rgba(239,179,66,0.5)] -translate-y-1.5 scale-[1.03]'
                        : 'border-[#F5ECDD]/16 opacity-75 scale-[0.96] hover:opacity-95 hover:border-[#F5ECDD]/35'
                    }`}
                  >
                    {/* Artwork Background */}
                    <div className="absolute inset-0 bg-gradient-to-br from-[#23362D] to-[#141E19]">
                      <img
                        src={exp.image}
                        alt={exp.title}
                        loading={idx < 4 ? 'eager' : 'lazy'}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </div>

                    {/* Measured Contrast Scrim */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#0D1612] via-[#121D18]/55 to-black/15"
                    />

                    {/* Subtle Gold Top Highlight on Focused Card */}
                    {isSelected && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-b from-[#EFB342]/18 via-transparent to-transparent pointer-events-none"
                      />
                    )}

                    {/* Top Selection Indicator */}
                    <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#EFB342] text-shadow-world">
                        {exp.kicker}
                      </span>
                      {isSelected && (
                        <span className="w-6 h-6 rounded-full bg-[#EFB342] text-[#18251F] inline-flex items-center justify-center shadow">
                          <Check className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    {/* Card Bottom Copy — Clean without duplicate launch buttons */}
                    <div className="relative z-10 p-4 sm:p-5 [@media(max-height:540px)]:p-3.5 flex flex-col gap-1.5">
                      <div className="text-[11px] font-medium text-[#E5D3BE] truncate">
                        {exp.meta}
                      </div>
                      <h3 className="font-display font-extrabold text-lg sm:text-xl [@media(max-height:540px)]:text-base text-[#F5ECDD] leading-tight">
                        {exp.title}
                      </h3>
                      <p className="text-xs text-[#F5ECDD]/82 leading-snug line-clamp-2 [@media(max-height:540px)]:hidden">
                        {exp.description}
                      </p>
                    </div>

                    {/* Subtle Gold Bottom Accent Bar when Selected */}
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[3px] bg-[#EFB342]"
                      />
                    )}
                  </div>
                );
              })}
            </HorizontalCarousel>
          </section>
        )}

        {subView === 'COURTYARDS' && (
          <section
            aria-label="Courtyard Venue Selection"
            className="pointer-events-auto"
          >
            <CourtyardCarousel
              selectedPlace={selectedPlace}
              onSelectPlace={onSelectPlace}
              progression={progression}
              headerKicker={`Live 3D Sync · ${activePlaceSpec.region}`}
            />
          </section>
        )}

        {subView === 'PREP' && (
          <section
            aria-label="Match Preparation"
            className="pointer-events-auto flex flex-col gap-2.5 [@media(max-height:540px)]:gap-1.5 px-4 sm:px-8 lg:px-12"
          >
            {/* Horizontal Stage Stepper Rail */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Match Preparation Stages"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
              >
                {PREP_STAGES.map((st) => {
                  const active = prepStage === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setPrepStage(st.id)}
                      className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-display font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${UI_CONTROL.focusRing} ${
                        active
                          ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                          : 'bg-[#121D18]/85 border-[#F5ECDD]/14 text-[#F5ECDD]/80 hover:text-[#F5ECDD] hover:border-[#F5ECDD]/30'
                      }`}
                    >
                      <span
                        className={`${UI_TEXT.monoNum} text-[11px] ${
                          active ? 'text-[#18251F]' : 'text-[#EFB342]'
                        }`}
                      >
                        {st.step}
                      </span>
                      <span>{st.label}</span>
                      {st.optional && (
                        <span
                          className={`text-[10px] font-sans font-medium ${
                            active ? 'text-[#18251F]/75' : 'text-[#F5ECDD]/55'
                          }`}
                        >
                          Optional
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setPrepStage(2)}
                className={`text-xs font-semibold text-[#EFB342] hover:text-[#F3BE58] transition-colors cursor-pointer text-shadow-world whitespace-nowrap ${
                  prepStage === 2 ? 'hidden' : 'inline-flex items-center gap-1'
                }`}
              >
                <span>Skip to Summary</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Horizontal Swipeable Stage Container (3 Compact Stages) */}
            <div
              ref={stageTrackRef}
              onScroll={handleStageScroll}
              className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar rounded-2xl border border-[#F5ECDD]/14 bg-[#121D18]/92 shadow-2xl"
            >
              {/* STAGE 1: Experience-Aware Mode, Court Layout & Applicable AI Difficulty */}
              <div className="w-full shrink-0 snap-center p-4 sm:p-5 [@media(max-height:540px)]:p-3">
                <div className="flex md:grid md:grid-cols-3 gap-3.5 sm:gap-4 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar">
                  {/* Panel A: Authoritative Experience Format & Applicable Team / Multiplayer Info */}
                  <div className="w-[82vw] sm:w-[300px] md:w-auto shrink-0 snap-center rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 [@media(max-height:540px)]:p-2.5 flex flex-col justify-between gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                        {isOnlineMatch
                          ? 'Online Multiplayer'
                          : activeExp.id === 'team_2v2' || activeExp.id === 'local_multi'
                            ? 'Multiplayer Format'
                            : activeExp.id === 'uganda_tour'
                              ? 'Uganda Tour Stop'
                              : 'Experience Format'}
                      </span>
                      <span className="text-[11px] font-semibold text-[#A7C29B] truncate">
                        {activeExp.title}
                      </span>
                    </div>

                    {isOnlineMatch && (
                      <div className="flex flex-col gap-2">
                        <div className="px-3 py-2.5 rounded-lg bg-[#EFB342]/16 border border-[#EFB342] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-display font-bold text-[#F5ECDD]">
                              Online 1v1 Duel
                            </div>
                            <div className="text-[11px] text-[#F5ECDD]/75 truncate">
                              {isOnline
                                ? '4-char invite room or matchmaking'
                                : 'Offline — reconnect to open room'}
                            </div>
                          </div>
                          <Globe className="w-4 h-4 text-[#EFB342] shrink-0" aria-hidden="true" />
                        </div>
                        <p className="text-[11px] text-[#F5ECDD]/70 leading-snug [@media(max-height:540px)]:hidden">
                          Court layout and courtyard selection carry into your live match lobby.
                        </p>
                      </div>
                    )}

                    {activeExp.id === 'uganda_tour' && (
                      <div className="flex flex-col gap-2">
                        <div className="px-3 py-2 rounded-lg bg-[#EFB342]/15 border border-[#EFB342] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-display font-bold text-[#F5ECDD] truncate">
                              Next: {nextTourVenue.name}
                            </div>
                            <div className={`text-[11px] text-[#E5D3BE] ${UI_TEXT.monoNum}`}>
                              {venuesConquered}/{COURT_VENUES.length} Stamps Earned · {nextTourVenue.cowrieMultiplier}x
                            </div>
                          </div>
                          <Trophy className="w-4 h-4 text-[#EFB342] shrink-0" aria-hidden="true" />
                        </div>
                        <button
                          type="button"
                          onClick={onOpenTourModal}
                          className={`w-full min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center justify-between ${UI_CONTROL.secondaryAction}`}
                        >
                          <span>Choose Specific Tour Stop</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                        </button>
                      </div>
                    )}

                    {(activeExp.id === 'local_multi' || activeExp.id === 'team_2v2') && (
                      <div className="flex flex-col gap-2">
                        <div className="grid grid-cols-2 gap-1.5">
                          {(
                            [
                              {
                                id: 'local_multi',
                                mode: 'TWO_PLAYER',
                                label: '2P Local',
                                hint: 'Pass & Play',
                              },
                              {
                                id: 'team_2v2',
                                mode: 'TEAM_2V2',
                                label: '2v2 Teams',
                                hint: 'Cranes vs Waves',
                              },
                            ] as const
                          ).map((opt) => {
                            const active = activeExp.id === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  onSelectExperienceId(opt.id);
                                  onSelectMode(opt.mode);
                                }}
                                className={`min-h-[42px] px-2.5 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                                  active
                                    ? 'bg-[#EFB342]/18 border-[#EFB342] text-[#F5ECDD]'
                                    : 'bg-black/30 border-[#F5ECDD]/10 text-[#F5ECDD]/80 hover:bg-white/[0.06]'
                                }`}
                              >
                                <div className="text-xs font-display font-bold truncate">
                                  {opt.label}
                                </div>
                                <div className="text-[10px] text-[#F5ECDD]/65 truncate [@media(max-height:540px)]:hidden">
                                  {opt.hint}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                        <p className="text-[11px] text-[#F5ECDD]/70 leading-snug [@media(max-height:540px)]:hidden">
                          {activeExp.id === 'team_2v2'
                            ? 'Team Cranes (You & Kato) vs Team Waves (Amina & Mugisha).'
                            : 'Two players share one screen turn-by-turn with fair courtyard rules.'}
                        </p>
                      </div>
                    )}

                    {isSoloMatch && (
                      <div className="flex flex-col gap-2">
                        <div className="px-3 py-2.5 rounded-lg bg-[#EFB342]/15 border border-[#EFB342] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-display font-bold text-[#F5ECDD]">
                              Solo Score Mastery
                            </div>
                            <div className="text-[11px] text-[#F5ECDD]/75 truncate">
                              1 Player · No AI opponent
                            </div>
                          </div>
                          <Sparkles className="w-4 h-4 text-[#EFB342] shrink-0" aria-hidden="true" />
                        </div>
                        <p className="text-[11px] text-[#F5ECDD]/70 leading-snug [@media(max-height:540px)]:hidden">
                          Focus on consecutive stone streaks, bullseye accuracy, and House builds.
                        </p>
                      </div>
                    )}

                    {activeExp.id === 'quick_match' && (
                      <div className="flex flex-col gap-2">
                        <div className="px-3 py-2.5 rounded-lg bg-[#EFB342]/16 border border-[#EFB342] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-display font-bold text-[#F5ECDD]">
                              VS Amina (1v1 AI)
                            </div>
                            <div className="text-[11px] text-[#F5ECDD]/75 truncate">
                              Instant courtyard head-to-head
                            </div>
                          </div>
                          <Users className="w-4 h-4 text-[#EFB342] shrink-0" aria-hidden="true" />
                        </div>
                        <p className="text-[11px] text-[#F5ECDD]/70 leading-snug [@media(max-height:540px)]:hidden">
                          Tune square count, Amina&apos;s skill, modifiers, and live sky before launch.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Panel B: Court Layout & Active Courtyard (Independent) */}
                  <div className="w-[82vw] sm:w-[300px] md:w-auto shrink-0 snap-center rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 [@media(max-height:540px)]:p-2.5 flex flex-col justify-between gap-2.5">
                    <div>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#EFB342] mb-2">
                        Court &amp; Ruleset
                      </div>
                      <SegmentedControl
                        options={[
                          { id: 'traditional_sonko_v1' as PlayableRulesetId, label: 'Trad 9-X' },
                          { id: 'digital_classic_10' as PlayableRulesetId, label: 'Dig 10' },
                          { id: 'digital_quick_5' as PlayableRulesetId, label: 'Dig 5' },
                        ]}
                        value={selectedRulesetId}
                        onChange={(nextId) => {
                          onSelectRulesetId(nextId);
                          if (nextId === 'digital_classic_10') onSelectCourtSize(10);
                          if (nextId === 'digital_quick_5') onSelectCourtSize(5);
                        }}
                        ariaLabel={COURT_SIZE_SECTION_LABEL}
                        variant="action"
                        size="sm"
                        containerClassName="grid-cols-3"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => openCourtyardPicker('PREP')}
                      className={`w-full px-3 py-2 rounded-lg bg-black/35 hover:bg-black/50 border ${UI_BORDER.subtle} flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${UI_CONTROL.focusRing}`}
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5ECDD]/60">
                          Courtyard
                        </div>
                        <div className="text-xs font-display font-bold text-[#F5ECDD] truncate">
                          {activePlaceSpec.name}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-[#EFB342] shrink-0">
                        Change →
                      </span>
                    </button>
                  </div>

                  {/* Panel C: Experience-Aware AI Difficulty, Rules & Modifiers */}
                  <div className="w-[82vw] sm:w-[320px] md:w-auto shrink-0 snap-center rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 [@media(max-height:540px)]:p-2.5 flex flex-col justify-between gap-2">
                    {isLocalPassAndPlay ? (
                      <div className="flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                              Pass &amp; Play Rules
                            </span>
                            <span className={`text-[11px] font-bold text-[#A7C29B] ${UI_TEXT.monoNum}`}>
                              1.0x Standard
                            </span>
                          </div>
                          <p className="text-xs text-[#F5ECDD]/80 leading-relaxed">
                            Local 2P matches use standard balanced throw physics without AI bots or difficulty multipliers.
                          </p>
                        </div>
                        <div className="px-2.5 py-2 rounded-lg bg-black/25 border border-[#F5ECDD]/10 text-[11px] text-[#F5ECDD]/68">
                          Want AI partners or challenge modifiers? Switch to 2v2 Teams or Quick Match.
                        </div>
                      </div>
                    ) : (
                      <>
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                              {hasAiOpponents
                                ? DIFFICULTY_SECTION_LABEL
                                : isOnlineMatch
                                  ? 'Match Rules & Physics'
                                  : 'Throw & Wind Physics'}
                            </span>
                            <span className={`text-[11px] font-bold text-[#EFB342] ${UI_TEXT.monoNum}`}>
                              {diffMult}x Cowries
                            </span>
                          </div>

                          <SegmentedControl
                            options={DIFFICULTY_ORDER.map((diff) => ({
                              id: diff,
                              label: getDifficultyLabel(diff),
                            }))}
                            value={selectedDifficulty}
                            onChange={onSelectDifficulty}
                            ariaLabel={hasAiOpponents ? DIFFICULTY_SECTION_LABEL : 'Rules Preset'}
                            variant="action"
                            size="sm"
                            containerClassName="grid-cols-4"
                            buttonClassName="px-1 text-[11px]"
                          />

                          <p className="text-[11px] text-[#F5ECDD]/75 mt-1.5 leading-snug line-clamp-2 [@media(max-height:540px)]:hidden">
                            {hasAiOpponents
                              ? getDifficultyDescription(selectedDifficulty)
                              : isOnlineMatch
                                ? 'Sets throw precision, wind scale, and balance windows for rooms you host.'
                                : 'Adjusts throw scatter, wind gusts, and balance tolerances for solo runs.'}
                          </p>
                        </div>

                        {/* Horizontal Challenge Modifiers Strip */}
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-semibold text-[#F5ECDD]/70">
                              Modifiers ({activeModCount} active)
                            </span>
                            {activeModCount > 0 && (
                              <button
                                type="button"
                                onClick={onClearModifiers}
                                className="text-[#EFB342] hover:underline font-semibold cursor-pointer"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                            {CHALLENGE_MODIFIER_ORDER.map((id) => {
                              const spec = CHALLENGE_MODIFIER_SPECS[id];
                              const active = Boolean(selectedModifiers[id]);
                              return (
                                <button
                                  key={id}
                                  type="button"
                                  aria-pressed={active}
                                  title={spec.description}
                                  onClick={() => onToggleModifier(id)}
                                  className={`px-2 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                                    active
                                      ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                                      : 'bg-black/30 border-[#F5ECDD]/12 text-[#F5ECDD]/80 hover:text-[#F5ECDD]'
                                  }`}
                                >
                                  {spec.shortLabel} +{spec.cowrieBonusPct}%
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* STAGE 2: Optional Atmosphere Configuration */}
              <div className="w-full shrink-0 snap-center p-4 sm:p-5 [@media(max-height:540px)]:p-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                  {/* Time of Day */}
                  <div className="rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 sm:p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#EFB342]">
                        <Sun className="w-4 h-4" aria-hidden="true" />
                        <span>Time of Day</span>
                      </div>
                      <span className="text-[11px] text-[#A7C29B]">Updates live 3D sky</span>
                    </div>

                    <SegmentedControl
                      options={PERIOD_OPTIONS}
                      value={selectedPeriod}
                      onChange={onSelectPeriod}
                      ariaLabel="Time of Day"
                      variant="light"
                      containerClassName="grid-cols-3 sm:grid-cols-5"
                      buttonClassName="px-1.5 text-[11px]"
                    />

                    <p className="text-xs text-[#F5ECDD]/75 [@media(max-height:540px)]:hidden">
                      Choose Auto to inherit {activePlaceSpec.name}&apos;s natural daylight (
                      {activePlaceSpec.defaultPeriod}), or set custom lighting.
                    </p>
                  </div>

                  {/* Weather Conditions */}
                  <div className="rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 sm:p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                        <CloudRain className="w-4 h-4" aria-hidden="true" />
                        <span>Weather</span>
                      </div>
                      <span className="text-[11px] text-[#F5ECDD]/75">{activeWeatherOpt.hint}</span>
                    </div>

                    <div
                      role="group"
                      aria-label="Weather Conditions"
                      className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap no-scrollbar py-0.5"
                    >
                      {WEATHER_MODE_OPTIONS.map((opt) => {
                        const active = selectedWeatherMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            title={opt.hint}
                            aria-pressed={active}
                            onClick={() => onSelectWeatherMode(opt.id)}
                            className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                              active
                                ? 'bg-sky-300 border-sky-200 text-[#071520]'
                                : 'bg-black/30 border-[#F5ECDD]/12 text-[#F5ECDD]/80 hover:text-[#F5ECDD] hover:bg-white/[0.06]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs [@media(max-height:540px)]:hidden">
                      <span className="inline-flex items-center gap-1.5 text-[#A7C29B]">
                        <Wind className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Rain creates court puddles; gusts bend stone arcs.</span>
                      </span>
                      {(selectedPeriod !== 'auto' || selectedWeatherMode !== 'auto') && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPeriod('auto');
                            onSelectWeatherMode('auto');
                          }}
                          className="text-[#EFB342] hover:underline font-semibold shrink-0 cursor-pointer"
                        >
                          Reset Auto
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* STAGE 3: Authoritative Match Summary & Launch */}
              <div className="w-full shrink-0 snap-center p-4 sm:p-5 [@media(max-height:540px)]:p-3">
                <div className="flex flex-col md:flex-row items-stretch justify-between gap-3.5">
                  <div className="flex-1 flex md:grid md:grid-cols-4 gap-2.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar">
                    <button
                      type="button"
                      onClick={() => setPrepStage(0)}
                      className="min-w-[165px] md:min-w-0 snap-center text-left rounded-xl bg-white/[0.045] hover:bg-white/[0.08] border border-[#F5ECDD]/12 p-3 flex flex-col justify-between gap-1 transition-colors cursor-pointer"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#EFB342]">
                        01 · Experience
                      </span>
                      <div className="font-display font-bold text-sm text-[#F5ECDD] truncate">
                        {activeExp.title}
                      </div>
                      <div className="text-[11px] text-[#F5ECDD]/70 truncate">{activeExp.meta}</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => openCourtyardPicker('PREP')}
                      className="min-w-[165px] md:min-w-0 snap-center text-left rounded-xl bg-white/[0.045] hover:bg-white/[0.08] border border-[#F5ECDD]/12 p-3 flex flex-col justify-between gap-1 transition-colors cursor-pointer"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#EFB342]">
                        02 · Courtyard
                      </span>
                      <div className="font-display font-bold text-sm text-[#F5ECDD] truncate">
                        {activePlaceSpec.name}
                      </div>
                      <div className={`text-[11px] text-[#A7C29B] truncate ${UI_TEXT.monoNum}`}>
                        {activeVenueSpec.cowrieMultiplier.toFixed(1)}x Cowries · {activePlaceSpec.tag}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPrepStage(0)}
                      className="min-w-[165px] md:min-w-0 snap-center text-left rounded-xl bg-white/[0.045] hover:bg-white/[0.08] border border-[#F5ECDD]/12 p-3 flex flex-col justify-between gap-1 transition-colors cursor-pointer"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#EFB342]">
                        03 · Court &amp; Rules
                      </span>
                      <div className="font-display font-bold text-sm text-[#F5ECDD] truncate">
                        {prepRulesSummary}
                      </div>
                      <div className={`text-[11px] text-[#F5ECDD]/70 truncate ${UI_TEXT.monoNum}`}>
                        {prepRulesSubline}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPrepStage(1)}
                      className="min-w-[165px] md:min-w-0 snap-center text-left rounded-xl bg-white/[0.045] hover:bg-white/[0.08] border border-[#F5ECDD]/12 p-3 flex flex-col justify-between gap-1 transition-colors cursor-pointer"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                        04 · Atmosphere
                      </span>
                      <div className="font-display font-bold text-sm text-[#F5ECDD] truncate">
                        {formatPeriodLabel(selectedPeriod)}
                      </div>
                      <div className="text-[11px] text-[#F5ECDD]/70 truncate">
                        {activeWeatherOpt.label}
                      </div>
                    </button>
                  </div>

                  <div className="shrink-0 flex flex-col justify-center gap-1.5 md:w-52 rounded-xl bg-white/[0.04] border border-[#EFB342]/28 px-4 py-3">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                      <Check className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />
                      <span>Courtyard Ready</span>
                    </div>
                    <p className="text-xs text-[#F5ECDD]/82 leading-snug">
                      Use <span className="font-semibold text-[#F5ECDD]">{activeExp.launchLabel}</span> below when you&apos;re ready to play.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* CONTEXTUAL PERSISTENT BOTTOM ACTION BAR */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pb-[max(4.4rem,calc(env(safe-area-inset-bottom)+3.8rem))] md:pb-4 [@media(max-height:540px)]:pb-[max(3.6rem,env(safe-area-inset-bottom))] md:[@media(max-height:540px)]:pb-2">
        <div className="rounded-2xl bg-[#121D18]/94 border border-[#F5ECDD]/14 px-3.5 sm:px-5 py-2.5 [@media(max-height:540px)]:py-2 flex items-center justify-between gap-3 shadow-2xl">
          {/* Left: Authoritative Experience, Courtyard & Essential Match Info */}
          <div className="min-w-0 flex items-center gap-3">
            <div className="hidden sm:flex w-9 h-9 [@media(max-height:540px)]:w-8 [@media(max-height:540px)]:h-8 rounded-xl bg-[#EFB342]/15 border border-[#EFB342]/35 items-center justify-center text-[#EFB342] shrink-0">
              {subView === 'COURTYARDS' ? (
                <Compass className="w-4 h-4" aria-hidden="true" />
              ) : subView === 'PREP' ? (
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              ) : (
                <MapPin className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-[#F5ECDD] truncate">
                <span className="truncate">{activeExp.title}</span>
                <span aria-hidden="true" className="text-[#F5ECDD]/30">
                  ·
                </span>
                <span className="text-[#EFB342] truncate">{activePlaceSpec.shortName}</span>
              </div>
              <div className={`text-[11px] text-[#F5ECDD]/78 truncate ${UI_TEXT.monoNum}`}>
                {essentialMatchSummary}
              </div>
            </div>
          </div>

          {/* Right: Contextual Actions (Change Courtyard, Configure, Single Primary Launch) */}
          <div className="flex items-center gap-2 shrink-0">
            {subView === 'EXPERIENCES' && (
              <>
                <button
                  type="button"
                  onClick={() => openCourtyardPicker('EXPERIENCES')}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                >
                  <MapPin className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  <span className="hidden sm:inline">Change Courtyard</span>
                  <span className="sm:hidden">Courtyard</span>
                </button>

                {activeExp.supportsPrep && (
                  <button
                    type="button"
                    onClick={openMatchPrep}
                    className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                    <span className="hidden sm:inline">Configure</span>
                  </button>
                )}

                {activeExp.id === 'kisenda' ? (
                  <Link
                    to="/how-to-play"
                    className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
                  >
                    <span>Rules Guide</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={activeExp.id === 'online_1v1' && isTraditional}
                    onClick={handleLaunchActiveExperience}
                    className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${
                      activeExp.id === 'online_1v1' && isTraditional
                        ? 'bg-white/10 border border-white/20 text-[#F5ECDD]/55 cursor-not-allowed'
                        : UI_CONTROL.primaryPlay
                    }`}
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>{activeExp.launchLabel}</span>
                  </button>
                )}
              </>
            )}

            {subView === 'COURTYARDS' && (
              <>
                {activeExp.supportsPrep && returnFromCourtyard !== 'PREP' && (
                  <button
                    type="button"
                    onClick={openMatchPrep}
                    className={`hidden sm:inline-flex min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                    <span>Configure</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubView(returnFromCourtyard)}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
                >
                  <Check className="w-4 h-4 stroke-[2.75]" aria-hidden="true" />
                  <span>Confirm Courtyard</span>
                </button>
              </>
            )}

            {subView === 'PREP' && (
              <>
                {prepStage < 2 && (
                  <button
                    type="button"
                    onClick={() => setPrepStage((s) => (s < 2 ? ((s + 1) as PrepStage) : s))}
                    className={`hidden sm:inline-flex min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                  >
                    <span>{prepStage === 0 ? 'Atmosphere' : 'Summary'}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={activeExp.id === 'online_1v1' && isTraditional}
                  onClick={handleLaunchActiveExperience}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-6 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${
                    activeExp.id === 'online_1v1' && isTraditional
                      ? 'bg-white/10 border border-white/20 text-[#F5ECDD]/55 cursor-not-allowed'
                      : UI_CONTROL.primaryPlay
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>{activeExp.launchLabel}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

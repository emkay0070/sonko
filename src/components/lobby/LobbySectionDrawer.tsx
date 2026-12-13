import React, { useState } from 'react';
import {
  Camera,
  CloudRain,
  Compass,
  Globe,
  Play,
  SlidersHorizontal,
  Sun,
  Swords,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import { Link } from '../../router';
import { ACHIEVEMENT_CATALOG } from '../../game/achievements';
import {
  CHALLENGE_MODIFIER_ORDER,
  CHALLENGE_MODIFIER_SPECS,
  countActiveModifiers,
} from '../../game/difficulty';
import {
  COURT_SIZE_SECTION_LABEL,
  DIFFICULTY_ORDER,
  DIFFICULTY_SECTION_LABEL,
  getCourtSizeLabel,
  getDifficultyLabel,
  getPlayModeLabel,
  LOCAL_PLAY_MODE_ORDER,
} from '../../game/matchLabels';
import {
  COURT_VENUES,
  getVenueSpec,
  ProgressionData,
  WORLD_PLACES,
  WorldPlaceId,
} from '../../game/progression';
import { getWorldPlaceImage } from '../../game/worldMedia';
import { PeriodPreset } from '../../game/settings';
import {
  ChallengeModifierId,
  ChallengeModifiers,
  CourtSize,
  Difficulty,
  PlayMode,
  SpeechState,
  WeatherMode,
} from '../../game/types';
import { WEATHER_MODE_OPTIONS } from '../../game/weather';
import {
  CharacterViewportPose,
  CompoundCameraPreset,
} from '../UgandanCompoundViewport';
import { DailyMissionCard } from '../DailyMissionCard';
import { GlobalLeaderboard } from '../GlobalLeaderboard';
import {
  GameModeCard,
  ModalHeader,
  ProgressCard,
  SectionHeader,
  SegmentedControl,
  UI_BORDER,
  UI_CONTROL,
  UI_SURFACE,
  UI_TEXT,
  WorldCard,
} from '../ui';
import { LobbyTabId } from './LobbyTopBar';

interface LobbySectionDrawerProps {
  activeTab: Exclude<LobbyTabId, 'HOME'>;
  onClose: () => void;
  // Shared match/world settings
  selectedMode: PlayMode;
  onSelectMode: (mode: PlayMode) => void;
  selectedDifficulty: Difficulty;
  onSelectDifficulty: (diff: Difficulty) => void;
  selectedModifiers: ChallengeModifiers;
  onToggleModifier: (id: ChallengeModifierId) => void;
  selectedCourtSize: CourtSize;
  onSelectCourtSize: (size: CourtSize) => void;
  selectedPlace: WorldPlaceId;
  onSelectPlace: (place: WorldPlaceId) => void;
  selectedPeriod: PeriodPreset;
  onSelectPeriod: (period: PeriodPreset) => void;
  selectedWeatherMode: WeatherMode;
  onSelectWeatherMode: (weather: WeatherMode) => void;
  // Camera & Actor stage inspection
  cameraPreset: CompoundCameraPreset;
  onSelectCamera: (cam: CompoundCameraPreset) => void;
  characterPose: CharacterViewportPose;
  onSelectPose: (pose: CharacterViewportPose) => void;
  characterSpeech: SpeechState;
  onSelectSpeech: (speech: SpeechState) => void;
  studioAvailable: boolean;
  onOpenStudio: () => void;
  onInspectFullYard: () => void;
  // Player & progression
  progression: ProgressionData;
  leaderboardPlayerId: string;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  isOnline: boolean;
  // Actions
  onStartMatch: () => void;
  onStartQuickMode: (mode: PlayMode) => void;
  onOpenQuickMatchSetup: () => void;
  onOpenTour: () => void;
  onOpenOnlineLobby: () => void;
  onJoinOnlineInvite: (code: string) => void;
  onOpenAchievements: () => void;
  onOpenWardrobe: () => void;
  onOpenStall: () => void;
  // Daily Mission
  missionRerollAvailable: boolean;
  rerollLoading: boolean;
  rerollMessage: string | null;
  onRerollDailyMission: () => void;
}

const WORLD_CAMERAS: Array<{ id: CompoundCameraPreset; label: string }> = [
  { id: 'lobby_world', label: 'Wide Yard' },
  { id: 'lobby_home', label: 'Hero Stage' },
  { id: 'characters', label: 'Cast Lineup' },
  { id: 'courtyard', label: 'Courtyard' },
  { id: 'gate_path', label: 'Gate Trail' },
  { id: 'east_clearing', label: 'East Clearing' },
  { id: 'east_neighbor', label: 'East Neighbour' },
  { id: 'terraced_hills', label: 'Terraced Hills' },
  { id: 'forest_ridge', label: 'Forest Ridge' },
  { id: 'far_overlook', label: 'Far Hills' },
  { id: 'drone_vista', label: 'Drone Vista' },
  { id: 'veranda', label: 'Veranda' },
  { id: 'ground_low', label: 'Ground Low' },
  { id: 'overhead', label: 'Overhead' },
];

const SKY_OPTIONS: Array<{ id: PeriodPreset; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'morning', label: 'Morning' },
  { id: 'midday', label: 'Midday' },
  { id: 'golden', label: 'Golden' },
  { id: 'night', label: 'Night' },
];

const POSE_OPTIONS: Array<{ id: CharacterViewportPose; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'hopping', label: 'Hopping' },
  { id: 'balancing', label: 'Balancing' },
  { id: 'landing', label: 'Landing' },
  { id: 'victory', label: 'Victory' },
];

const SPEECH_OPTIONS: Array<{ id: SpeechState; label: string }> = [
  { id: 'silent', label: 'Silent' },
  { id: 'cheering', label: 'Cheer' },
  { id: 'laughing', label: 'Laugh' },
  { id: 'banter', label: 'Banter' },
];

export function LobbySectionDrawer({
  activeTab,
  onClose,
  selectedMode,
  onSelectMode,
  selectedDifficulty,
  onSelectDifficulty,
  selectedModifiers,
  onToggleModifier,
  selectedCourtSize,
  onSelectCourtSize,
  selectedPlace,
  onSelectPlace,
  selectedPeriod,
  onSelectPeriod,
  selectedWeatherMode,
  onSelectWeatherMode,
  cameraPreset,
  onSelectCamera,
  characterPose,
  onSelectPose,
  characterSpeech,
  onSelectSpeech,
  studioAvailable,
  onOpenStudio,
  onInspectFullYard,
  progression,
  leaderboardPlayerId,
  playerName,
  onPlayerNameChange,
  isOnline,
  onStartMatch,
  onStartQuickMode,
  onOpenQuickMatchSetup,
  onOpenTour,
  onOpenOnlineLobby,
  onJoinOnlineInvite,
  onOpenAchievements,
  onOpenWardrobe,
  onOpenStall,
  missionRerollAvailable,
  rerollLoading,
  rerollMessage,
  onRerollDailyMission,
}: LobbySectionDrawerProps) {
  const [nameDraft, setNameDraft] = useState(playerName);
  const [roomCodeDraft, setRoomCodeDraft] = useState('');
  const [nameSavedNotice, setNameSavedNotice] = useState(false);

  const venuesConquered = COURT_VENUES.filter(
    (v) => (progression.tourWins[v.id] ?? 0) > 0
  ).length;
  const achievementsUnlocked = ACHIEVEMENT_CATALOG.filter((a) =>
    Boolean(progression.unlockedAchievements?.[a.id])
  ).length;
  const activePlaceSpec =
    WORLD_PLACES.find((p) => p.id === selectedPlace) ?? WORLD_PLACES[0];

  const tabMeta: Record<Exclude<LobbyTabId, 'HOME'>, { title: string; subtitle: string }> = {
    PLAY: {
      title: 'Play Ejjinja',
      subtitle: 'Quick Match, Solo Practice & Uganda Tour progression',
    },
    COMPETE: {
      title: 'Compete & Rankings',
      subtitle: 'Online 1v1 duels, Global Top 10 & Courtyard Badges',
    },
    WORLD: {
      title: 'World & Atmosphere',
      subtitle: '5 Ugandan yards, camera framing, sky & weather',
    },
    SOCIAL: {
      title: 'Social & Party',
      subtitle: 'Online room codes, local multiplayer & player identity',
    },
  };

  const effectiveMode: PlayMode = selectedMode === 'ONLINE_1V1' ? 'VS_BOT' : selectedMode;

  return (
    <div className="pointer-events-none fixed inset-0 z-25 flex items-end md:items-stretch justify-end px-2.5 sm:px-6 lg:px-10 pt-16 pb-16 md:pt-20 md:pb-6">
      <aside
        aria-label={tabMeta[activeTab].title}
        className={`pointer-events-auto w-full md:w-[min(470px,45vw)] max-h-[70vh] md:max-h-full flex flex-col ${UI_SURFACE.drawer} border ${UI_BORDER.modal} rounded-2xl shadow-2xl overflow-hidden`}
      >
        <ModalHeader
          variant="drawer"
          title={tabMeta[activeTab].title}
          subtitle={tabMeta[activeTab].subtitle}
          onClose={onClose}
          closeAriaLabel="Return to Lobby Home"
        />

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
          {activeTab === 'PLAY' && (
            <>
              {/* Quick Match Launcher Card */}
              <div className={`p-5 rounded-2xl ${UI_SURFACE.cardWarm} border ${UI_BORDER.subtle} flex flex-col gap-4`}>
                <SectionHeader
                  title="Ejjinja Match"
                  icon={<Swords className="w-3.5 h-3.5" aria-hidden="true" />}
                  rightSlot={
                    <span className={`text-xs text-[#E5D3BE]/75 ${UI_TEXT.monoNum}`}>
                      {activePlaceSpec.shortName}
                    </span>
                  }
                />

                {/* Mode Selection */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {LOCAL_PLAY_MODE_ORDER.map((modeId) => (
                    <GameModeCard
                      key={modeId}
                      variant="compact"
                      title={getPlayModeLabel(modeId, 'full')}
                      selected={effectiveMode === modeId}
                      onClick={() => onSelectMode(modeId)}
                    />
                  ))}
                </div>

                {/* Court Squares & AI Difficulty */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <div className="text-[11px] font-medium text-[#E5D3BE]/75 mb-1.5">
                      {COURT_SIZE_SECTION_LABEL}
                    </div>
                    <SegmentedControl
                      options={([5, 10] as const).map((sz) => ({
                        id: sz,
                        label: getCourtSizeLabel(sz, 'short'),
                      }))}
                      value={selectedCourtSize}
                      onChange={onSelectCourtSize}
                      ariaLabel={COURT_SIZE_SECTION_LABEL}
                      variant="rule"
                      size="sm"
                      containerClassName="grid-cols-2"
                      buttonClassName="font-mono-num"
                    />
                  </div>

                  <div>
                    <div className="text-[11px] font-medium text-[#E5D3BE]/75 mb-1.5">
                      {DIFFICULTY_SECTION_LABEL}
                    </div>
                    <SegmentedControl
                      options={DIFFICULTY_ORDER.map((diff) => ({
                        id: diff,
                        label: getDifficultyLabel(diff),
                      }))}
                      value={selectedDifficulty}
                      onChange={onSelectDifficulty}
                      ariaLabel={DIFFICULTY_SECTION_LABEL}
                      variant="rule"
                      size="sm"
                      containerClassName="grid-cols-4"
                      buttonClassName="px-1 text-[11px]"
                    />
                  </div>
                </div>

                {/* Compact Challenge Modifiers */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-[#E5D3BE]/75 mb-1.5">
                    <span className="font-medium">Challenge Modifiers</span>
                    <span className={`${UI_TEXT.monoNum} text-amber-300`}>
                      {countActiveModifiers(selectedModifiers)} Active
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Challenge Modifiers">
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
                          className={`min-h-[36px] px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-between gap-1.5 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                            active
                              ? 'bg-amber-500/20 border-amber-400/70 text-amber-100'
                              : `${UI_SURFACE.recessedSoft} ${UI_BORDER.subtle} text-[#E5D3BE]/80 hover:text-white hover:bg-white/[0.08]`
                          }`}
                        >
                          <span className="truncate">{spec.shortLabel}</span>
                          <span className={`${UI_TEXT.monoNum} text-[10px] ${active ? 'text-amber-300' : 'text-[#E5D3BE]/50'}`}>
                            +{spec.cowrieBonusPct}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-stretch gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={onStartMatch}
                    className={`flex-1 inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-extrabold text-sm whitespace-nowrap ${UI_CONTROL.primaryCta}`}
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    <span>Start Match</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenQuickMatchSetup}
                    className={`px-4 rounded-xl text-xs font-semibold whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
                  >
                    Full Setup
                  </button>
                </div>
              </div>

              {/* Uganda Tour Card */}
              <ProgressCard
                state="available"
                onClick={onOpenTour}
                icon={<Compass className="w-4 h-4" aria-hidden="true" />}
                title={
                  <div className="font-display font-bold text-sm text-[#FAF3E8]">
                    Story · Uganda Tour
                  </div>
                }
                description="Conquer all 4 regional courtyards across Uganda"
                reward={
                  <span className={`${UI_TEXT.monoNum} text-xs font-bold text-amber-300`}>
                    {venuesConquered}/4
                  </span>
                }
                className="border-amber-400/30"
              />

              {/* Daily Mission */}
              <DailyMissionCard
                missionState={progression.dailyMission}
                onStartMission={onStartMatch}
                onRerollMission={onRerollDailyMission}
                rerollAvailable={missionRerollAvailable}
                rerollLoading={rerollLoading}
                rerollMessage={rerollMessage}
              />

              {/* Honest Roadmap Note + Guide Link */}
              <div className={`p-3.5 rounded-xl ${UI_SURFACE.recessed} border ${UI_BORDER.subtle} flex items-center justify-between gap-3 text-xs`}>
                <div>
                  <div className="font-semibold text-[#E5D3BE]">Kisenda Traditional Game</div>
                  <div className="text-[11px] text-[#E5D3BE]/60">
                    Planned future traditional-sport mode
                  </div>
                </div>
                <Link
                  to="/how-to-play"
                  className="text-xs font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2 whitespace-nowrap"
                >
                  Rules Guide
                </Link>
              </div>
            </>
          )}

          {activeTab === 'COMPETE' && (
            <>
              <div className="grid grid-cols-2 gap-3.5">
                <ProgressCard
                  state="available"
                  onClick={onOpenOnlineLobby}
                  className="p-4 gap-3 border-amber-400/35"
                  title={
                    <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                      <Globe className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Online 1v1</span>
                    </div>
                  }
                  description={
                    <span className="text-[11px] text-[#E5D3BE]/75">
                      {isOnline ? 'Create or join live duel' : 'Offline — reconnect'}
                    </span>
                  }
                />

                <ProgressCard
                  state="available"
                  onClick={onOpenAchievements}
                  className="p-4 gap-3"
                  title={
                    <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
                      <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Achievements</span>
                    </div>
                  }
                  description={
                    <span className={`text-[11px] text-[#E5D3BE]/75 ${UI_TEXT.monoNum}`}>
                      {achievementsUnlocked}/{ACHIEVEMENT_CATALOG.length} Badges
                    </span>
                  }
                />
              </div>

              <GlobalLeaderboard
                playerId={leaderboardPlayerId}
                playerName={playerName}
                onPlayerNameChange={onPlayerNameChange}
                bestScore={progression.stats.bestScore}
                totalWins={progression.stats.matchesWon}
                totalBullseyes={progression.stats.totalBullseyes}
                totalHouses={progression.stats.totalHouses}
                preferredVenue={WORLD_PLACES.find((p) => p.id === selectedPlace)?.venueId ?? 'kampala_murram'}
                preferredMode={selectedMode}
                onPlayNow={onStartMatch}
              />

              <div className={`p-4 rounded-2xl ${UI_SURFACE.recessed} border ${UI_BORDER.subtle} text-xs`}>
                <div className="font-semibold text-[#E5D3BE]">
                  School, Parish &amp; National Brackets
                </div>
                <div className="text-[11px] text-[#E5D3BE]/60 mt-0.5">
                  Planned multi-round seasonal tournament brackets
                </div>
              </div>
            </>
          )}

          {activeTab === 'WORLD' && (
            <>
              {/* 5 Ugandan Worlds */}
              <div>
                <SectionHeader title="Ugandan Destinations" className="mb-3" />
                <div className="flex flex-col gap-2.5">
                  {WORLD_PLACES.map((pl) => {
                    const venue = getVenueSpec(pl.venueId);
                    return (
                      <WorldCard
                        key={pl.id}
                        variant="row"
                        title={pl.name}
                        region={pl.region}
                        tag={pl.tag}
                        imageSrc={getWorldPlaceImage(pl.id)}
                        swatchTop={venue.swatchTop}
                        swatchBottom={venue.swatchBottom}
                        accentHex={venue.accentHex}
                        selected={selectedPlace === pl.id}
                        onSelect={() => onSelectPlace(pl.id)}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Lighting / Time of Day */}
              <div>
                <SectionHeader
                  title="Daylight & Atmosphere"
                  icon={<Sun className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />}
                  variant="label"
                  className="mb-2 text-[#E5D3BE]/85 font-semibold"
                />
                <SegmentedControl
                  options={SKY_OPTIONS}
                  value={selectedPeriod}
                  onChange={onSelectPeriod}
                  ariaLabel="Daylight and Atmosphere"
                  variant="light"
                  size="sm"
                  containerClassName="grid-cols-5 rounded-xl"
                  buttonClassName="px-1 text-[11px]"
                />
              </div>

              {/* Weather Mode */}
              <div>
                <SectionHeader
                  title="Courtyard Weather"
                  icon={<CloudRain className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />}
                  variant="label"
                  className="mb-2 text-[#E5D3BE]/85 font-semibold"
                />
                <div className="flex flex-wrap gap-2" role="group" aria-label="Courtyard Weather">
                  {WEATHER_MODE_OPTIONS.map((opt) => {
                    const active = selectedWeatherMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        title={opt.hint}
                        aria-pressed={active}
                        onClick={() => onSelectWeatherMode(opt.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${UI_CONTROL.focusRing} ${
                          active
                            ? 'bg-sky-300 border-sky-200 text-[#071520] font-semibold'
                            : 'bg-white/[0.04] border-white/10 text-[#E5D3BE]/80 hover:text-white hover:bg-white/[0.08]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Camera Presets */}
              <div>
                <SectionHeader
                  title="Camera Framing"
                  icon={<Camera className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />}
                  variant="label"
                  className="mb-2.5 text-[#E5D3BE]/85 font-semibold"
                />
                <div className="flex flex-wrap gap-2" role="group" aria-label="Camera Framing">
                  {WORLD_CAMERAS.map((cam) => {
                    const active = cameraPreset === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectCamera(cam.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${UI_CONTROL.focusRing} ${
                          active
                            ? 'bg-amber-400/20 border-amber-400/80 text-amber-200 font-semibold'
                            : 'bg-white/[0.04] border-white/10 text-[#E5D3BE]/80 hover:text-white hover:bg-white/[0.08]'
                        }`}
                      >
                        {cam.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Actor Pose & Expression */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/10">
                <div>
                  <SectionHeader title="Cast Pose" variant="label" className="mb-2" />
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cast Pose">
                    {POSE_OPTIONS.map((p) => {
                      const active = characterPose === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSelectPose(p.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${UI_CONTROL.focusRing} ${
                            active
                              ? 'bg-amber-400/20 border-amber-400/80 text-amber-200'
                              : 'bg-white/[0.04] border-white/10 text-[#E5D3BE]/80 hover:text-white hover:bg-white/[0.08]'
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <SectionHeader title="Expression" variant="label" className="mb-2" />
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Expression">
                    {SPEECH_OPTIONS.map((sp) => {
                      const active = characterSpeech === sp.id;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSelectSpeech(sp.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${UI_CONTROL.focusRing} ${
                            active
                              ? 'bg-amber-400/20 border-amber-400/80 text-amber-200'
                              : 'bg-white/[0.04] border-white/10 text-[#E5D3BE]/80 hover:text-white hover:bg-white/[0.08]'
                          }`}
                        >
                          {sp.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Full Yard Inspection & Studio */}
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onInspectFullYard}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
                >
                  <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                  <span>Explore Open World (WASD / Roam)</span>
                </button>
                {studioAvailable && (
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className={`inline-flex items-center gap-1.5 py-2.5 px-3.5 rounded-xl border-amber-400/35 text-xs font-semibold text-amber-200 whitespace-nowrap ${UI_CONTROL.subtleButton}`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Creator Studio</span>
                  </button>
                )}
              </div>
            </>
          )}

          {activeTab === 'SOCIAL' && (
            <>
              {/* Player Identity */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const cleaned = nameDraft.trim().slice(0, 24) || 'Courtyard Player';
                  setNameDraft(cleaned);
                  onPlayerNameChange(cleaned);
                  setNameSavedNotice(true);
                  window.setTimeout(() => setNameSavedNotice(false), 1800);
                }}
                className={`p-5 rounded-2xl ${UI_SURFACE.cardWarm} border ${UI_BORDER.subtle} flex flex-col gap-3`}
              >
                <SectionHeader
                  title="Player Identity"
                  icon={<User className="w-3.5 h-3.5" aria-hidden="true" />}
                  rightSlot={
                    nameSavedNotice ? (
                      <span className="text-[11px] font-semibold text-emerald-300">Saved</span>
                    ) : undefined
                  }
                />
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={24}
                    value={nameDraft}
                    onChange={(e) => setNameDraft(e.target.value)}
                    aria-label="Display name"
                    className={`flex-1 min-w-0 px-3.5 py-2 rounded-xl ${UI_SURFACE.recessed} border ${UI_BORDER.default} text-xs text-[#FAF3E8] focus:outline-none focus:border-amber-400`}
                  />
                  <button
                    type="submit"
                    className={`px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap ${UI_CONTROL.amberAction}`}
                  >
                    Save
                  </button>
                </div>
                <div className="flex items-center gap-4 pt-1">
                  <button
                    type="button"
                    onClick={onOpenWardrobe}
                    className={`text-xs font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer ${UI_CONTROL.focusRing}`}
                  >
                    Customize Avatar
                  </button>
                  <button
                    type="button"
                    onClick={onOpenStall}
                    className={`text-xs font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer ${UI_CONTROL.focusRing}`}
                  >
                    Courtyard Stall
                  </button>
                </div>
              </form>

              {/* Online 1v1 Room Code / Matchmaking */}
              <div className={`p-5 rounded-2xl ${UI_SURFACE.cardWarm} border ${UI_BORDER.subtle} flex flex-col gap-3.5`}>
                <SectionHeader
                  title="Play With a Friend Online"
                  icon={<Globe className="w-3.5 h-3.5" aria-hidden="true" />}
                  rightSlot={
                    <span className="text-[11px] text-[#E5D3BE]/70">
                      {isOnline ? 'Server Ready' : 'Offline'}
                    </span>
                  }
                />

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = roomCodeDraft.trim().toUpperCase();
                    if (cleaned.length >= 4) {
                      onJoinOnlineInvite(cleaned);
                    } else {
                      onOpenOnlineLobby();
                    }
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    maxLength={8}
                    placeholder="Enter Room Code"
                    value={roomCodeDraft}
                    onChange={(e) => setRoomCodeDraft(e.target.value.toUpperCase())}
                    aria-label="Online room invite code"
                    className={`flex-1 min-w-0 px-3.5 py-2 rounded-xl ${UI_SURFACE.recessed} border ${UI_BORDER.default} text-xs ${UI_TEXT.monoNum} uppercase tracking-wider text-[#FAF3E8] placeholder:text-[#E5D3BE]/40 focus:outline-none focus:border-amber-400`}
                  />
                  <button
                    type="submit"
                    className={`px-3.5 py-2 rounded-xl border-amber-400/40 text-xs font-semibold text-amber-200 whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
                  >
                    {roomCodeDraft.trim().length >= 4 ? 'Join Code' : 'Open Lobby'}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={onOpenOnlineLobby}
                  className={`w-full py-3 px-4 rounded-xl text-xs font-extrabold whitespace-nowrap ${UI_CONTROL.primaryCta}`}
                >
                  Host or Browse Online 1v1 Rooms
                </button>
              </div>

              {/* Couch / Courtyard Local Multiplayer */}
              <div className={`p-5 rounded-2xl ${UI_SURFACE.cardWarm} border ${UI_BORDER.subtle} flex flex-col gap-3`}>
                <SectionHeader
                  title="Same-Device Courtyard Play"
                  icon={<Users className="w-3.5 h-3.5" aria-hidden="true" />}
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onStartQuickMode('TWO_PLAYER')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
                  >
                    Start {getPlayModeLabel('TWO_PLAYER', 'full')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartQuickMode('TEAM_2V2')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-semibold whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
                  >
                    Start {getPlayModeLabel('TEAM_2V2', 'full')}
                  </button>
                </div>
              </div>

              {/* Honest Future Social Features Note */}
              <div className={`p-4 rounded-2xl ${UI_SURFACE.recessed} border ${UI_BORDER.subtle} text-xs`}>
                <div className="font-semibold text-[#E5D3BE]">
                  Friends List, Party Chat &amp; Live Spectators
                </div>
                <div className="text-[11px] text-[#E5D3BE]/60 mt-0.5">
                  Planned social ecosystem updates — use Room Codes above for live 1v1 invitations today.
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

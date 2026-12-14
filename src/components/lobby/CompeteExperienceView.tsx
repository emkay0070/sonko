import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  Compass,
  Crown,
  Flame,
  Gift,
  Globe,
  Lock,
  Medal,
  Play,
  Shield,
  Sparkles,
  Swords,
  Target,
  Trophy,
} from 'lucide-react';
import {
  ACHIEVEMENT_CATALOG,
  AchievementCategory,
  AchievementSpec,
} from '../../game/achievements';
import { getDailyMissionSpec } from '../../game/dailyMission';
import {
  DAILY_STREAK_REWARDS,
  getCycleRewardForStreak,
} from '../../game/dailyStreak';
import {
  COURT_VENUES,
  getPlaceSpec,
  ProgressionData,
  WorldPlaceId,
} from '../../game/progression';
import { PlayMode } from '../../game/types';
import { AchievementGlyph } from '../AchievementsModal';
import { DailyMissionCard } from '../DailyMissionCard';
import { GlobalLeaderboard } from '../GlobalLeaderboard';
import {
  CowrieIcon,
  HorizontalCarousel,
  SegmentedControl,
  UI_CONTROL,
  UI_PROGRESS,
  UI_TEXT,
} from '../ui';

import heroActionImg from '../../assets/images/hero_sonko_fortnite_action_1797230287701.jpg';
import compoundBackdropImg from '../../assets/images/sonko_courtyard_backdrop_1794906695971.jpg';
import entebbeWorldImg from '../../assets/images/world_entebbe_lakeshore_1795599934486.jpg';
import ndereWorldImg from '../../assets/images/world_ndere_lanterns_1795599935013.jpg';
import stoneEmblemImg from '../../assets/images/sonko_emblem_stone_1794906695885.jpg';

export type CompetePillarId = 'ARENA' | 'CHALLENGES' | 'LEADERBOARDS' | 'LEGACY';
export type CompeteViewState = 'HUB' | CompetePillarId;

type ArenaCardId = 'online_1v1' | 'hard_trials' | 'uganda_tour' | 'seasonal_brackets';
type LegacyFilter = 'ALL' | AchievementCategory;

interface CompetePillarItem {
  id: CompetePillarId;
  title: string;
  kicker: string;
  meta: string;
  description: string;
  image: string;
  actionLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
}

interface ArenaCardItem {
  id: ArenaCardId;
  title: string;
  kicker: string;
  meta: string;
  description: string;
  image: string;
  actionLabel: string;
  upcoming?: boolean;
}

interface CompeteExperienceViewProps {
  viewState: CompeteViewState;
  onViewStateChange: (view: CompeteViewState) => void;
  selectedPillarId: CompetePillarId;
  onSelectPillarId: (id: CompetePillarId) => void;
  progression: ProgressionData;
  playerName: string;
  onPlayerNameChange: (name: string) => void;
  leaderboardPlayerId: string;
  selectedPlace: WorldPlaceId;
  selectedMode: PlayMode;
  isOnline: boolean;
  weatherLabel: string;
  missionRerollAvailable: boolean;
  rerollLoading: boolean;
  rerollMessage: string | null;
  bonusChestAvailable: boolean;
  onRerollDailyMission: () => void;
  onOpenOnlineLobby: () => void;
  onOpenTourModal: () => void;
  onOpenAchievementsModal: () => void;
  onOpenDailyStreakModal: () => void;
  onStartCompetitiveTrial: () => void;
  onGoToPlay: () => void;
}

function resolveEarnedTitle(progression: ProgressionData, venuesConquered: number): string {
  if (venuesConquered >= COURT_VENUES.length) return 'Uganda Tour Champion';
  if (progression.stats.masterWins > 0) return 'Courtyard Master';
  if (progression.stats.hardWins > 0) return 'Neighborhood Legend';
  if (progression.stats.onlineWins > 0) return 'Online Duelist';
  if (progression.stats.cleanMatchesWon > 0) return 'Flawless Contender';
  if (progression.stats.matchesWon >= 1) return 'Compound Champion';
  if (progression.stats.matchesPlayed >= 1) return 'Courtyard Challenger';
  return 'New Contender';
}

function findNextMilestone(
  progression: ProgressionData
): { spec: AchievementSpec; current: number; target: number } | null {
  const unlockedMap = progression.unlockedAchievements ?? {};
  let bestCandidate: {
    spec: AchievementSpec;
    current: number;
    target: number;
    ratio: number;
  } | null = null;

  for (const spec of ACHIEVEMENT_CATALOG) {
    if (unlockedMap[spec.id]) continue;
    const prog = spec.getProgress(progression);
    const ratio = prog.target > 0 ? prog.current / prog.target : 0;
    if (!bestCandidate || ratio > bestCandidate.ratio) {
      bestCandidate = { spec, current: prog.current, target: prog.target, ratio };
    }
  }

  return bestCandidate
    ? {
        spec: bestCandidate.spec,
        current: bestCandidate.current,
        target: bestCandidate.target,
      }
    : null;
}

export function CompeteExperienceView({
  viewState,
  onViewStateChange,
  selectedPillarId,
  onSelectPillarId,
  progression,
  playerName,
  onPlayerNameChange,
  leaderboardPlayerId,
  selectedPlace,
  selectedMode,
  isOnline,
  weatherLabel,
  missionRerollAvailable,
  rerollLoading,
  rerollMessage,
  bonusChestAvailable,
  onRerollDailyMission,
  onOpenOnlineLobby,
  onOpenTourModal,
  onOpenAchievementsModal,
  onOpenDailyStreakModal,
  onStartCompetitiveTrial,
  onGoToPlay,
}: CompeteExperienceViewProps) {
  const [arenaCardId, setArenaCardId] = useState<ArenaCardId>('online_1v1');
  const [legacyFilter, setLegacyFilter] = useState<LegacyFilter>('ALL');
  const [legacyIndex, setLegacyIndex] = useState(0);

  const activePlaceSpec = getPlaceSpec(selectedPlace);
  const unlockedMap = progression.unlockedAchievements ?? {};
  const unlockedCount = useMemo(
    () => ACHIEVEMENT_CATALOG.filter((a) => Boolean(unlockedMap[a.id])).length,
    [unlockedMap]
  );
  const totalBadges = ACHIEVEMENT_CATALOG.length;
  const legacyPct = Math.round((unlockedCount / Math.max(1, totalBadges)) * 100);
  const bonusCowriesEarned = useMemo(
    () =>
      ACHIEVEMENT_CATALOG.reduce((sum, a) => sum + (unlockedMap[a.id] ? a.cowrieReward : 0), 0),
    [unlockedMap]
  );

  const venuesConquered = useMemo(
    () => COURT_VENUES.filter((v) => (progression.tourWins[v.id] ?? 0) > 0).length,
    [progression.tourWins]
  );
  const earnedTitle = useMemo(
    () => resolveEarnedTitle(progression, venuesConquered),
    [progression, venuesConquered]
  );
  const nextMilestone = useMemo(() => findNextMilestone(progression), [progression]);

  const dailyMission = progression.dailyMission;
  const dailySpec = getDailyMissionSpec(dailyMission.missionId);
  const streakDays = progression.dailyStreak.currentStreak;
  const streakInfo = getCycleRewardForStreak(Math.max(1, streakDays));

  const pillars = useMemo<CompetePillarItem[]>(
    () => [
      {
        id: 'ARENA',
        title: 'Competitive Arena',
        kicker: 'Live Duels & Trials',
        meta: isOnline
          ? `Online 1v1 Ready · ${progression.stats.onlineWins} Online Wins`
          : `Offline · ${progression.stats.hardWins} Hard Wins`,
        description:
          'Enter live 1v1 courtyard rooms, high-stakes Challenge trials, Tour brackets, and preview seasonal competitions.',
        image: entebbeWorldImg,
        actionLabel: 'Enter Arena',
        Icon: Swords,
      },
      {
        id: 'CHALLENGES',
        title: 'Challenges',
        kicker: 'Daily & Streak Mastery',
        meta: `${
          dailyMission.completed
            ? 'Daily Complete'
            : `${dailyMission.progress}/${dailySpec.target} ${dailySpec.unitLabel}`
        } · ${streakDays}d Streak`,
        description:
          'Track today’s rotating courtyard objective, claim your 7-day login cycle, and chase mastery milestones.',
        image: heroActionImg,
        actionLabel: 'View Challenges',
        Icon: Target,
      },
      {
        id: 'LEADERBOARDS',
        title: 'Leaderboards',
        kicker: 'Standings & Records',
        meta: `Career Best ${progression.stats.bestScore.toLocaleString()} pts · ${progression.stats.matchesWon} Wins`,
        description:
          'Inspect personal records, regional court wins, and verified online Top 10 global rankings.',
        image: compoundBackdropImg,
        actionLabel: 'View Standings',
        Icon: Crown,
      },
      {
        id: 'LEGACY',
        title: 'Legacy',
        kicker: 'Trophy & Honor Gallery',
        meta: `${unlockedCount}/${totalBadges} Honors · ${venuesConquered}/4 Tour Stamps`,
        description:
          'Browse earned Courtyard honors, Uganda Tour stamps, unlocked emblems, and your competitive track record.',
        image: ndereWorldImg,
        actionLabel: 'View Legacy',
        Icon: Trophy,
      },
    ],
    [
      dailyMission.completed,
      dailyMission.progress,
      dailySpec.target,
      dailySpec.unitLabel,
      isOnline,
      progression.stats.bestScore,
      progression.stats.hardWins,
      progression.stats.matchesWon,
      progression.stats.onlineWins,
      streakDays,
      totalBadges,
      unlockedCount,
      venuesConquered,
    ]
  );

  const activePillarIndex = Math.max(
    0,
    pillars.findIndex((p) => p.id === selectedPillarId)
  );
  const activePillar = pillars[activePillarIndex] ?? pillars[0];

  const arenaCards = useMemo<ArenaCardItem[]>(
    () => [
      {
        id: 'online_1v1',
        title: 'Online 1v1 Duel',
        kicker: 'Live Head-to-Head',
        meta: `${isOnline ? 'Servers Online' : 'Offline Mode'} · ${progression.stats.onlineWins} Online Wins`,
        description:
          'Host a 4-character invite room or join public 1v1 matchmaking with synced crosswinds and global score tracking.',
        image: entebbeWorldImg,
        actionLabel: 'Open Online Lobby',
      },
      {
        id: 'hard_trials',
        title: 'Hard & Modifier Trials',
        kicker: 'Skill Escalation',
        meta: `${progression.stats.hardWins} Hard Wins · ${progression.stats.modifierWins} Modifier Wins`,
        description:
          'Arms Hard AI difficulty in Play so you can stack challenge modifiers for higher Cowrie multipliers.',
        image: heroActionImg,
        actionLabel: 'Prepare Hard Trial',
      },
      {
        id: 'uganda_tour',
        title: 'Uganda Tour Circuit',
        kicker: 'Regional Championship',
        meta: `${venuesConquered}/4 Courts Conquered · Up to 1.5x`,
        description:
          'Open the 4-stop regional championship map across Kampala, Entebbe, Jinja, and Ndere.',
        image: compoundBackdropImg,
        actionLabel: 'Open Tour Map',
      },
      {
        id: 'seasonal_brackets',
        title: 'School, Parish & National Brackets',
        kicker: 'Upcoming Seasonal Format',
        meta: 'Planned · Not Yet Active',
        description:
          'Multi-round seasonal tournament brackets and ranked divisions are planned for future competitive updates.',
        image: ndereWorldImg,
        actionLabel: 'Upcoming Season',
        upcoming: true,
      },
    ],
    [
      isOnline,
      progression.stats.hardWins,
      progression.stats.modifierWins,
      progression.stats.onlineWins,
      venuesConquered,
    ]
  );

  const activeArenaIndex = Math.max(
    0,
    arenaCards.findIndex((c) => c.id === arenaCardId)
  );
  const activeArenaCard = arenaCards[activeArenaIndex] ?? arenaCards[0];

  const filteredLegacyItems = useMemo(
    () =>
      ACHIEVEMENT_CATALOG.filter((item) =>
        legacyFilter === 'ALL' ? true : item.category === legacyFilter
      ),
    [legacyFilter]
  );

  useEffect(() => {
    setLegacyIndex(0);
  }, [legacyFilter]);

  const safeLegacyIndex = Math.min(legacyIndex, Math.max(0, filteredLegacyItems.length - 1));
  const activeLegacyItem = filteredLegacyItems[safeLegacyIndex] ?? ACHIEVEMENT_CATALOG[0];
  const activeLegacyUnlocked = Boolean(unlockedMap[activeLegacyItem.id]);
  const activeLegacyProg = activeLegacyItem.getProgress(progression);

  const handleOpenSelectedPillar = useCallback(
    (id?: CompetePillarId) => {
      const target = id ?? selectedPillarId;
      onSelectPillarId(target);
      onViewStateChange(target);
    },
    [onSelectPillarId, onViewStateChange, selectedPillarId]
  );

  const handleArenaPrimaryAction = useCallback(() => {
    switch (activeArenaCard.id) {
      case 'online_1v1':
        onOpenOnlineLobby();
        return;
      case 'hard_trials':
        onStartCompetitiveTrial();
        return;
      case 'uganda_tour':
        onOpenTourModal();
        return;
      case 'seasonal_brackets':
      default:
        return;
    }
  }, [activeArenaCard.id, onOpenOnlineLobby, onOpenTourModal, onStartCompetitiveTrial]);

  const specialMasterySpecs = useMemo(
    () =>
      ['hard_win', 'zero_foul_win', 'score_1000', 'tour_all_4']
        .map((id) => ACHIEVEMENT_CATALOG.find((a) => a.id === id))
        .filter((item): item is AchievementSpec => Boolean(item)),
    []
  );

  return (
    <div className="relative flex-1 flex flex-col justify-between overflow-hidden pointer-events-none">
      {/* Feathered Edge Scrims — Preserves live 3D courtyard visibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-44 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,25,21,0.82) 0%, rgba(16,25,21,0.36) 62%, rgba(16,25,21,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-[58vh] -z-10"
        style={{
          background:
            'linear-gradient(0deg, rgba(13,21,17,0.95) 0%, rgba(18,29,24,0.72) 56%, rgba(18,29,24,0) 100%)',
        }}
      />

      {/* TOP IDENTITY / SUB-VIEW HEADER */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pt-2 sm:pt-3 [@media(max-height:540px)]:pt-1 flex flex-wrap items-start justify-between gap-3">
        {viewState === 'HUB' ? (
          <>
            <div className="min-w-0 flex flex-col gap-0.5 text-shadow-world">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342]">
                Compete · Achieve
              </p>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl lg:text-4xl [@media(max-height:540px)]:text-xl text-[#F5ECDD] tracking-tight leading-tight">
                Build Your Legacy
              </h1>
              <div
                className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#F5ECDD]/90 [@media(max-height:540px)]:hidden ${UI_TEXT.monoNum}`}
              >
                <span className="font-sans font-semibold text-[#F5ECDD]">{playerName}</span>
                <span aria-hidden="true" className="text-[#F5ECDD]/35">
                  ·
                </span>
                <span className="font-sans font-semibold text-[#EFB342]">{earnedTitle}</span>
                <span aria-hidden="true" className="text-[#F5ECDD]/35">
                  ·
                </span>
                <span>
                  {unlockedCount}/{totalBadges} Honors
                </span>
                <span aria-hidden="true" className="text-[#F5ECDD]/35">
                  ·
                </span>
                <span className="text-[#A7C29B]">{venuesConquered}/4 Tour Stamps</span>
              </div>
            </div>

            {/* Next Milestone Readout (Unboxed, transparent over 3D scene) */}
            <div className="hidden sm:flex flex-col items-end gap-1.5 min-w-[230px] max-w-[300px] text-right text-shadow-world">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                {nextMilestone ? 'Next Milestone' : 'All Honors Complete'}
              </div>
              <div className="text-xs font-display font-bold text-[#F5ECDD] truncate w-full">
                {nextMilestone
                  ? `${nextMilestone.spec.title} (${nextMilestone.current}/${nextMilestone.target})`
                  : `${totalBadges}/${totalBadges} Courtyard Honors Earned`}
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#121D18]/80 border border-[#F5ECDD]/15 overflow-hidden">
                <div
                  className="h-full bg-[#EFB342] transition-all duration-300"
                  style={{ width: `${legacyPct}%` }}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="w-full flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onViewStateChange('HUB')}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#121D18]/88 hover:bg-[#121D18] border border-[#F5ECDD]/16 text-xs font-display font-bold text-[#F5ECDD] hover:text-[#EFB342] transition-colors cursor-pointer ${UI_CONTROL.focusRing}`}
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
              <span>Back to Compete</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 text-xs text-[#F5ECDD]/88 text-shadow-world">
              <span className="font-semibold text-[#EFB342]">{earnedTitle}</span>
              <span aria-hidden="true" className="text-[#F5ECDD]/35">
                ·
              </span>
              <span className="text-[#A7C29B]">{weatherLabel}</span>
            </div>
          </div>
        )}
      </div>

      {/* CENTER / LOWER STAGE CONTENT */}
      <div className="flex-1 flex flex-col justify-end pb-2 [@media(max-height:540px)]:pb-1 min-h-0">
        {/* 1. COMPETE LANDING CAROUSEL */}
        {viewState === 'HUB' && (
          <section
            aria-label="Competitive Pillars"
            className="pointer-events-auto flex flex-col gap-2 [@media(max-height:540px)]:gap-1"
          >
            <div className="px-4 sm:px-8 lg:px-12 flex items-end justify-between gap-4">
              <span className="text-xs font-semibold text-[#A7C29B] text-shadow-world truncate">
                {activePillar.meta}
              </span>
              <span className="hidden md:inline text-xs text-[#F5ECDD]/78 text-shadow-world whitespace-nowrap">
                Swipe, drag, or use ← → keys
              </span>
            </div>

            <HorizontalCarousel
              ariaLabel="Competitive Pillars"
              itemCount={pillars.length}
              activeIndex={activePillarIndex}
              itemLabels={pillars.map((p) => p.title)}
              onActiveIndexChange={(idx) => {
                const next = pillars[idx];
                if (next) onSelectPillarId(next.id);
              }}
            >
              {pillars.map((pillar, idx) => {
                const isSelected = idx === activePillarIndex;
                const Icon = pillar.Icon;
                return (
                  <div
                    key={pillar.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => {
                      if (isSelected) {
                        handleOpenSelectedPillar(pillar.id);
                      } else {
                        onSelectPillarId(pillar.id);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isSelected) {
                          handleOpenSelectedPillar(pillar.id);
                        } else {
                          onSelectPillarId(pillar.id);
                        }
                      }
                    }}
                    className={`group relative snap-center shrink-0 w-[276px] sm:w-[332px] lg:w-[372px] h-[226px] sm:h-[276px] lg:h-[304px] [@media(max-height:540px)]:w-[252px] [@media(max-height:540px)]:h-[168px] rounded-2xl overflow-hidden border text-left transition-all duration-200 cursor-pointer flex flex-col justify-end ${UI_CONTROL.focusRing} ${
                      isSelected
                        ? 'border-[#EFB342] ring-1 ring-[#EFB342]/75 shadow-[0_22px_44px_-12px_rgba(239,179,66,0.5)] -translate-y-1.5 scale-[1.03]'
                        : 'border-[#F5ECDD]/16 opacity-75 scale-[0.96] hover:opacity-95 hover:border-[#F5ECDD]/35'
                    }`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-[#23362D] to-[#141E19]">
                      <img
                        src={pillar.image}
                        alt={pillar.title}
                        loading="eager"
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </div>

                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#0D1612] via-[#121D18]/60 to-black/20"
                    />

                    {isSelected && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-gradient-to-b from-[#EFB342]/18 via-transparent to-transparent pointer-events-none"
                      />
                    )}

                    {/* Top Cultural Geometry + Emblem */}
                    <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#EFB342] text-shadow-world truncate">
                        {pillar.kicker}
                      </span>
                      <span
                        className={`w-7 h-7 rounded-lg inline-flex items-center justify-center border ${
                          isSelected
                            ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F] shadow'
                            : 'bg-[#121D18]/75 border-[#F5ECDD]/20 text-[#EFB342]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </div>

                    <div className="relative z-10 p-4 sm:p-5 [@media(max-height:540px)]:p-3.5 flex flex-col gap-1.5">
                      <div className={`text-[11px] font-medium text-[#E5D3BE] truncate ${UI_TEXT.monoNum}`}>
                        {pillar.meta}
                      </div>
                      <h2 className="font-display font-extrabold text-lg sm:text-xl [@media(max-height:540px)]:text-base text-[#F5ECDD] leading-tight">
                        {pillar.title}
                      </h2>
                      <p className="text-xs text-[#F5ECDD]/82 leading-snug line-clamp-2 [@media(max-height:540px)]:hidden">
                        {pillar.description}
                      </p>
                    </div>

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

        {/* 2. COMPETITIVE ARENA */}
        {viewState === 'ARENA' && (
          <section
            aria-label="Competitive Arena"
            className="pointer-events-auto flex flex-col gap-2 [@media(max-height:540px)]:gap-1"
          >
            <div className="px-4 sm:px-8 lg:px-12 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] text-shadow-world">
                  Competitive Arena · Structured Play
                </p>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl lg:text-3xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight text-shadow-world truncate">
                  {activeArenaCard.title}
                </h2>
              </div>
              <span className={`hidden sm:inline text-xs text-[#A7C29B] text-shadow-world ${UI_TEXT.monoNum}`}>
                Online Wins: {progression.stats.onlineWins} · Hard Wins: {progression.stats.hardWins}
              </span>
            </div>

            <HorizontalCarousel
              ariaLabel="Competitive Arena Formats"
              itemCount={arenaCards.length}
              activeIndex={activeArenaIndex}
              itemLabels={arenaCards.map((c) => c.title)}
              onActiveIndexChange={(idx) => {
                const next = arenaCards[idx];
                if (next) setArenaCardId(next.id);
              }}
            >
              {arenaCards.map((card, idx) => {
                const isSelected = idx === activeArenaIndex;
                return (
                  <div
                    key={card.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => setArenaCardId(card.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (isSelected && !card.upcoming) {
                          handleArenaPrimaryAction();
                        } else {
                          setArenaCardId(card.id);
                        }
                      }
                    }}
                    className={`group relative snap-center shrink-0 w-[276px] sm:w-[332px] lg:w-[368px] h-[226px] sm:h-[272px] lg:h-[298px] [@media(max-height:540px)]:w-[252px] [@media(max-height:540px)]:h-[168px] rounded-2xl overflow-hidden border text-left transition-all duration-200 cursor-pointer flex flex-col justify-end ${UI_CONTROL.focusRing} ${
                      isSelected
                        ? 'border-[#EFB342] ring-1 ring-[#EFB342]/70 shadow-[0_20px_40px_-12px_rgba(239,179,66,0.45)] -translate-y-1.5 scale-[1.02]'
                        : 'border-[#F5ECDD]/16 opacity-78 scale-[0.97] hover:opacity-100 hover:border-[#F5ECDD]/35'
                    }`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-[#23362D] to-[#141E19]">
                      <img
                        src={card.image}
                        alt={card.title}
                        loading="eager"
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </div>

                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#0D1612] via-[#121D18]/60 to-black/20"
                    />

                    <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#EFB342] text-shadow-world truncate">
                        {card.kicker}
                      </span>
                      {card.upcoming ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#F5ECDD]/75 text-shadow-world shrink-0">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>Upcoming</span>
                        </span>
                      ) : (
                        isSelected && (
                          <span className="w-6 h-6 rounded-full bg-[#EFB342] text-[#18251F] inline-flex items-center justify-center shadow">
                            <Check className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />
                          </span>
                        )
                      )}
                    </div>

                    <div className="relative z-10 p-4 sm:p-5 [@media(max-height:540px)]:p-3.5 flex flex-col gap-1.5">
                      <div className={`text-[11px] font-medium text-[#E5D3BE] truncate ${UI_TEXT.monoNum}`}>
                        {card.meta}
                      </div>
                      <h3 className="font-display font-extrabold text-lg sm:text-xl [@media(max-height:540px)]:text-base text-[#F5ECDD] leading-tight">
                        {card.title}
                      </h3>
                      <p className="text-xs text-[#F5ECDD]/82 leading-snug line-clamp-2 [@media(max-height:540px)]:hidden">
                        {card.description}
                      </p>
                    </div>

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

        {/* 3. CHALLENGES */}
        {viewState === 'CHALLENGES' && (
          <section
            aria-label="Daily, Streak and Mastery Challenges"
            className="pointer-events-auto flex flex-col gap-2.5 [@media(max-height:540px)]:gap-1.5 px-4 sm:px-8 lg:px-12"
          >
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] text-shadow-world">
                  Challenges · Objectives &amp; Mastery
                </p>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight text-shadow-world truncate">
                  Active Courtyard Objectives
                </h2>
              </div>
              <span className="hidden md:inline text-xs text-[#F5ECDD]/78 text-shadow-world">
                Swipe cards on mobile · Progress saves automatically
              </span>
            </div>

            <div className="flex md:grid md:grid-cols-3 gap-3.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar rounded-2xl border border-[#F5ECDD]/14 bg-[#121D18]/92 p-4 sm:p-5 [@media(max-height:540px)]:p-3 shadow-2xl">
              {/* Panel 1: Reused Daily Mission System */}
              <div className="w-[84vw] sm:w-[320px] md:w-auto shrink-0 snap-center flex flex-col justify-between gap-2">
                <DailyMissionCard
                  missionState={dailyMission}
                  onStartMission={onGoToPlay}
                  onRerollMission={onRerollDailyMission}
                  rerollAvailable={missionRerollAvailable}
                  rerollLoading={rerollLoading}
                  rerollMessage={rerollMessage}
                />
                <div className={`text-[11px] text-[#F5ECDD]/70 px-1 ${UI_TEXT.monoNum}`}>
                  Lifetime Daily Missions Cleared: {dailyMission.totalCompleted}
                </div>
              </div>

              {/* Panel 2: 7-Day Weekly Streak Cycle */}
              <div className="w-[84vw] sm:w-[320px] md:w-auto shrink-0 snap-center rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 [@media(max-height:540px)]:p-2.5 flex flex-col justify-between gap-2.5">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                      <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>7-Day Streak Cycle</span>
                    </span>
                    <span className={`text-[11px] font-semibold text-[#A7C29B] ${UI_TEXT.monoNum}`}>
                      Week {streakInfo.weekNumber} · {streakDays}d Active
                    </span>
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {DAILY_STREAK_REWARDS.map((tier) => {
                      const activeDay = streakDays > 0 && streakInfo.cycleDay === tier.cycleDay;
                      const claimedDay = streakDays > 0 && tier.cycleDay <= streakInfo.cycleDay;
                      return (
                        <div
                          key={tier.cycleDay}
                          title={`${tier.title} (+${tier.baseCowries} Cowries)`}
                          className={`rounded-lg border py-1.5 px-1 text-center ${
                            activeDay
                              ? 'bg-[#EFB342]/20 border-[#EFB342] text-[#F5ECDD]'
                              : claimedDay
                                ? 'bg-[#819A76]/18 border-[#819A76]/45 text-[#A7C29B]'
                                : 'bg-black/30 border-[#F5ECDD]/10 text-[#F5ECDD]/65'
                          }`}
                        >
                          <div className={`text-[10px] font-bold ${UI_TEXT.monoNum}`}>
                            D{tier.cycleDay}
                          </div>
                          <div className={`text-[10px] text-[#EFB342] ${UI_TEXT.monoNum}`}>
                            +{tier.baseCowries}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-xs text-[#F5ECDD]/75 leading-snug [@media(max-height:540px)]:hidden">
                    {bonusChestAvailable
                      ? 'Today’s Bonus Treasure Chest is ready inside Daily Treasure Quest.'
                      : `Best streak: ${progression.dailyStreak.bestStreak} days · ${progression.dailyStreak.totalDaysLogged} total days logged.`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onOpenDailyStreakModal}
                  className={`w-full min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-between ${UI_CONTROL.secondaryAction}`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                    <span>
                      {bonusChestAvailable ? 'Claim Daily Bonus Chest' : 'Open Streak Calendar'}
                    </span>
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                </button>
              </div>

              {/* Panel 3: Special Mastery & Upcoming Weekly Contracts */}
              <div className="w-[84vw] sm:w-[320px] md:w-auto shrink-0 snap-center rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 [@media(max-height:540px)]:p-2.5 flex flex-col justify-between gap-2">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                      <Shield className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Special Mastery Goals</span>
                    </span>
                    <span className="text-[11px] text-[#F5ECDD]/65">Permanent</span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    {specialMasterySpecs.map((spec) => {
                      const earned = Boolean(unlockedMap[spec.id]);
                      const prog = spec.getProgress(progression);
                      return (
                        <div
                          key={spec.id}
                          className="px-2.5 py-1.5 rounded-lg bg-black/30 border border-[#F5ECDD]/10 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-display font-bold text-[#F5ECDD] truncate">
                              {spec.title}
                            </div>
                            <div className={`text-[10px] text-[#F5ECDD]/65 ${UI_TEXT.monoNum}`}>
                              {earned ? 'Completed' : `${prog.current}/${prog.target}`}
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-bold shrink-0 ${
                              earned ? 'text-[#A7C29B]' : 'text-[#EFB342]'
                            } ${UI_TEXT.monoNum}`}
                          >
                            {earned ? (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <>
                                <CowrieIcon className="w-3 h-3" />
                                <span>+{spec.cowrieReward}</span>
                              </>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="px-2.5 py-1.5 rounded-lg bg-black/25 border border-[#F5ECDD]/10 text-[11px] text-[#F5ECDD]/70 flex items-center justify-between gap-2">
                  <span className="truncate">Weekly Rotating Contracts</span>
                  <span className="text-[#EFB342] font-semibold shrink-0">Upcoming</span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 4. LEADERBOARDS (Personal Records vs Genuine Global Online Standings) */}
        {viewState === 'LEADERBOARDS' && (
          <section
            aria-label="Leaderboards and Personal Records"
            className="pointer-events-auto flex flex-col gap-2 [@media(max-height:540px)]:gap-1 px-4 sm:px-8 lg:px-12 min-h-0"
          >
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] text-shadow-world">
                  Leaderboards · Standings &amp; Career Bests
                </p>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight text-shadow-world truncate">
                  Personal Records &amp; Global Top 10
                </h2>
              </div>
              <span className="hidden md:inline text-xs text-[#F5ECDD]/78 text-shadow-world">
                Swipe panels on mobile · Verified server standings
              </span>
            </div>

            <div className="flex lg:grid lg:grid-cols-12 gap-3.5 overflow-x-auto lg:overflow-visible snap-x snap-mandatory no-scrollbar min-h-0 max-h-[min(56vh,460px)] [@media(max-height:540px)]:max-h-[210px]">
              {/* Left Slide: Local Career & Regional Court Records */}
              <div className="w-[88vw] sm:w-[420px] lg:w-auto lg:col-span-5 shrink-0 snap-center rounded-2xl bg-[#121D18]/94 border border-[#F5ECDD]/14 p-4 sm:p-5 overflow-y-auto no-scrollbar flex flex-col gap-3.5 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#EFB342]">
                      Local Device Records
                    </div>
                    <h3 className="font-display font-bold text-base text-[#F5ECDD]">
                      Career Personal Bests
                    </h3>
                  </div>
                  <span className="text-[11px] font-semibold text-[#A7C29B]">{earnedTitle}</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Best Score', value: progression.stats.bestScore.toLocaleString() },
                    {
                      label: 'Matches Won',
                      value: `${progression.stats.matchesWon}/${progression.stats.matchesPlayed}`,
                    },
                    { label: 'Best Streak', value: `${progression.stats.bestStreak} sq` },
                    { label: 'Online Wins', value: String(progression.stats.onlineWins) },
                    { label: 'Clean Wins', value: String(progression.stats.cleanMatchesWon) },
                    {
                      label: 'Hard / Master',
                      value: `${progression.stats.hardWins} / ${progression.stats.masterWins}`,
                    },
                    { label: 'Total Bullseyes', value: String(progression.stats.totalBullseyes) },
                    { label: 'Total Houses', value: String(progression.stats.totalHouses) },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className="rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 px-3 py-2 flex flex-col gap-0.5"
                    >
                      <span className="text-[10px] text-[#F5ECDD]/65">{stat.label}</span>
                      <span className={`font-display font-bold text-sm text-[#F5ECDD] ${UI_TEXT.monoNum}`}>
                        {stat.value}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="pt-1 border-t border-[#F5ECDD]/10 flex flex-col gap-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#EFB342]">
                    Local Courtyard Wins
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {COURT_VENUES.map((v) => {
                      const wins = progression.tourWins[v.id] ?? 0;
                      return (
                        <div
                          key={v.id}
                          className="rounded-lg bg-black/30 border border-[#F5ECDD]/10 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-[#F5ECDD]/85 truncate">{v.shortName}</span>
                          <span
                            className={`font-bold shrink-0 ${
                              wins > 0 ? 'text-[#A7C29B]' : 'text-[#F5ECDD]/45'
                            } ${UI_TEXT.monoNum}`}
                          >
                            {wins}W
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Slide: Real Online Global Leaderboard Component */}
              <div className="w-[90vw] sm:w-[520px] lg:w-auto lg:col-span-7 shrink-0 snap-center overflow-y-auto no-scrollbar rounded-2xl bg-[#121D18]/94">
                <GlobalLeaderboard
                  playerId={leaderboardPlayerId}
                  playerName={playerName}
                  onPlayerNameChange={onPlayerNameChange}
                  bestScore={progression.stats.bestScore}
                  totalWins={progression.stats.matchesWon}
                  totalBullseyes={progression.stats.totalBullseyes}
                  totalHouses={progression.stats.totalHouses}
                  preferredVenue={activePlaceSpec.venueId}
                  preferredMode={selectedMode}
                  onPlayNow={onGoToPlay}
                />
              </div>
            </div>
          </section>
        )}

        {/* 5. LEGACY (Horizontal Trophy Gallery) */}
        {viewState === 'LEGACY' && (
          <section
            aria-label="Legacy Trophy Gallery"
            className="pointer-events-auto flex flex-col gap-2 [@media(max-height:540px)]:gap-1"
          >
            <div className="px-4 sm:px-8 lg:px-12 flex flex-wrap items-end justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] text-shadow-world">
                  Legacy Gallery · {unlockedCount}/{totalBadges} Honors · {bonusCowriesEarned} Cowries Earned
                </p>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight text-shadow-world truncate">
                  {activeLegacyItem.title}
                </h2>
              </div>

              <SegmentedControl
                mode="tabs"
                variant="action"
                size="sm"
                ariaLabel="Legacy trophy categories"
                value={legacyFilter}
                onChange={setLegacyFilter}
                options={[
                  { id: 'ALL', label: `All (${ACHIEVEMENT_CATALOG.length})` },
                  { id: 'COURTYARD', label: 'Courtyard' },
                  { id: 'TOUR', label: 'Tour' },
                  { id: 'COLLECTION', label: 'Gear' },
                ]}
                containerClassName="inline-grid grid-cols-4 bg-[#121D18]/90 border border-[#F5ECDD]/14"
                buttonClassName="px-2.5 text-[11px]"
              />
            </div>

            <HorizontalCarousel
              ariaLabel="Legacy Honors"
              itemCount={filteredLegacyItems.length}
              activeIndex={safeLegacyIndex}
              itemLabels={filteredLegacyItems.map((item) => item.title)}
              onActiveIndexChange={setLegacyIndex}
            >
              {filteredLegacyItems.map((item, idx) => {
                const unlockedAt = unlockedMap[item.id];
                const isEarned = Boolean(unlockedAt);
                const isSelected = idx === safeLegacyIndex;
                const prog = item.getProgress(progression);
                const pct = Math.min(
                  100,
                  Math.round((prog.current / Math.max(1, prog.target)) * 100)
                );

                let dateLabel: string | null = null;
                if (unlockedAt) {
                  try {
                    dateLabel = new Date(unlockedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    });
                  } catch {
                    dateLabel = null;
                  }
                }

                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => setLegacyIndex(idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setLegacyIndex(idx);
                      }
                    }}
                    className={`relative snap-center shrink-0 w-[258px] sm:w-[300px] lg:w-[330px] h-[214px] sm:h-[252px] [@media(max-height:540px)]:w-[244px] [@media(max-height:540px)]:h-[160px] rounded-2xl overflow-hidden border text-left transition-all duration-200 cursor-pointer flex flex-col justify-between p-4 sm:p-5 [@media(max-height:540px)]:p-3 ${UI_CONTROL.focusRing} ${
                      isEarned
                        ? isSelected
                          ? 'bg-gradient-to-br from-[#23362C] via-[#17251E] to-[#111A15] border-[#EFB342] ring-1 ring-[#EFB342]/75 shadow-[0_20px_40px_-12px_rgba(239,179,66,0.45)] -translate-y-1.5 scale-[1.02]'
                          : 'bg-gradient-to-br from-[#1E2E26] to-[#121C17] border-[#EFB342]/45 opacity-92 hover:opacity-100'
                        : isSelected
                          ? 'bg-[#121D18]/94 border-[#F5ECDD]/45 ring-1 ring-[#F5ECDD]/25 -translate-y-1 scale-[1.01]'
                          : 'bg-[#101915]/86 border-[#F5ECDD]/14 opacity-72 scale-[0.97] hover:opacity-95'
                    }`}
                  >
                    {/* Subtle Decorative Artwork Backdrop */}
                    <img
                      src={stoneEmblemImg}
                      alt=""
                      aria-hidden="true"
                      draggable={false}
                      className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-[0.07]"
                    />

                    {/* Top Medallion & Status */}
                    <div className="relative z-10 flex items-start justify-between gap-2">
                      <div
                        className={`w-11 h-11 [@media(max-height:540px)]:w-9 [@media(max-height:540px)]:h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                          isEarned
                            ? 'bg-[#EFB342] border-[#F6CA6E] text-[#18251F] shadow-md'
                            : 'bg-black/35 border-[#F5ECDD]/14 text-[#F5ECDD]/45'
                        }`}
                      >
                        <AchievementGlyph icon={item.icon} className="w-5 h-5" />
                      </div>

                      <div className="text-right">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#EFB342]">
                          {item.category === 'TOUR'
                            ? 'Uganda Tour'
                            : item.category === 'COLLECTION'
                              ? 'Collection'
                              : 'Courtyard'}
                        </div>
                        <div
                          className={`inline-flex items-center gap-1 text-[11px] font-bold mt-0.5 ${
                            isEarned ? 'text-[#A7C29B]' : 'text-[#F5ECDD]/65'
                          } ${UI_TEXT.monoNum}`}
                        >
                          {isEarned ? (
                            <>
                              <Check className="w-3 h-3" aria-hidden="true" />
                              <span>Earned{dateLabel ? ` · ${dateLabel}` : ''}</span>
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" aria-hidden="true" />
                              <span>Locked</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Title & Description */}
                    <div className="relative z-10 flex flex-col gap-1 my-auto py-1">
                      <h3
                        className={`font-display font-extrabold text-base sm:text-lg [@media(max-height:540px)]:text-sm leading-snug ${
                          isEarned ? 'text-[#F5ECDD]' : 'text-[#F5ECDD]/80'
                        }`}
                      >
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#F5ECDD]/72 leading-snug line-clamp-2 [@media(max-height:540px)]:hidden">
                        {item.description}
                      </p>
                    </div>

                    {/* Footer Progress & Cowrie Honor */}
                    <div className="relative z-10 flex flex-col gap-1.5">
                      {!isEarned && prog.target > 1 && (
                        <div className="flex items-center gap-2">
                          <div className={`flex-1 h-1.5 ${UI_PROGRESS.track}`}>
                            <div
                              className="h-full bg-[#EFB342]/80 rounded-full"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className={`text-[10px] text-[#F5ECDD]/75 ${UI_TEXT.monoNum}`}>
                            {prog.current}/{prog.target}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-1 font-bold text-[#EFB342]">
                          <CowrieIcon className="w-3.5 h-3.5" />
                          <span className={UI_TEXT.monoNum}>+{item.cowrieReward} Cowries</span>
                        </span>
                        {isEarned && (
                          <span className="inline-flex items-center gap-1 text-[#A7C29B] font-semibold">
                            <Medal className="w-3 h-3" aria-hidden="true" />
                            <span>Honored</span>
                          </span>
                        )}
                      </div>
                    </div>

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
      </div>

      {/* CONTEXTUAL COMPETE BOTTOM ACTION BAR */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pb-[max(4.4rem,calc(env(safe-area-inset-bottom)+3.8rem))] md:pb-4 [@media(max-height:540px)]:pb-[max(3.6rem,env(safe-area-inset-bottom))] md:[@media(max-height:540px)]:pb-2">
        <div className="rounded-2xl bg-[#121D18]/94 border border-[#F5ECDD]/14 px-3.5 sm:px-5 py-2.5 [@media(max-height:540px)]:py-2 flex items-center justify-between gap-3 shadow-2xl">
          {/* Left: Contextual Competitive Summary */}
          <div className="min-w-0 flex items-center gap-3">
            <div className="hidden sm:flex w-9 h-9 [@media(max-height:540px)]:w-8 [@media(max-height:540px)]:h-8 rounded-xl bg-[#EFB342]/15 border border-[#EFB342]/35 items-center justify-center text-[#EFB342] shrink-0">
              {viewState === 'ARENA' ? (
                <Swords className="w-4 h-4" aria-hidden="true" />
              ) : viewState === 'CHALLENGES' ? (
                <Target className="w-4 h-4" aria-hidden="true" />
              ) : viewState === 'LEADERBOARDS' ? (
                <Crown className="w-4 h-4" aria-hidden="true" />
              ) : viewState === 'LEGACY' ? (
                <Trophy className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Award className="w-4 h-4" aria-hidden="true" />
              )}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-[#F5ECDD] truncate">
                {viewState === 'HUB' && (
                  <>
                    <span className="truncate">{activePillar.title}</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">{earnedTitle}</span>
                  </>
                )}
                {viewState === 'ARENA' && (
                  <>
                    <span className="truncate">{activeArenaCard.title}</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">
                      {activeArenaCard.upcoming ? 'Planned' : activeArenaCard.kicker}
                    </span>
                  </>
                )}
                {viewState === 'CHALLENGES' && (
                  <>
                    <span className="truncate">{dailySpec.title}</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">
                      {dailyMission.completed ? 'Completed' : `+${dailySpec.cowrieReward} Cowries`}
                    </span>
                  </>
                )}
                {viewState === 'LEADERBOARDS' && (
                  <>
                    <span className="truncate">{playerName}</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">
                      Best {progression.stats.bestScore.toLocaleString()} pts
                    </span>
                  </>
                )}
                {viewState === 'LEGACY' && (
                  <>
                    <span className="truncate">{activeLegacyItem.title}</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">
                      {activeLegacyUnlocked
                        ? 'Honored'
                        : `${activeLegacyProg.current}/${activeLegacyProg.target}`}
                    </span>
                  </>
                )}
              </div>

              <div className={`text-[11px] text-[#F5ECDD]/78 truncate ${UI_TEXT.monoNum}`}>
                {viewState === 'HUB' && activePillar.meta}
                {viewState === 'ARENA' && activeArenaCard.meta}
                {viewState === 'CHALLENGES' &&
                  `Streak ${streakDays}d · Week ${streakInfo.weekNumber} · ${
                    dailyMission.completed
                      ? 'Today Cleared'
                      : `${dailyMission.progress}/${dailySpec.target} ${dailySpec.unitLabel}`
                  }`}
                {viewState === 'LEADERBOARDS' &&
                  `${progression.stats.matchesWon} Wins · ${progression.stats.onlineWins} Online · ${venuesConquered}/4 Tour Courts`}
                {viewState === 'LEGACY' &&
                  `${unlockedCount}/${totalBadges} Honors · +${activeLegacyItem.cowrieReward} Cowries`}
              </div>
            </div>
          </div>

          {/* Right: Single Clear Primary Action (+ optional focused utility when inside sub-view) */}
          <div className="flex items-center gap-2 shrink-0">
            {viewState === 'HUB' && (
              <button
                type="button"
                onClick={() => handleOpenSelectedPillar()}
                className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-6 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
              >
                <span>{activePillar.actionLabel}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {viewState === 'ARENA' &&
              (activeArenaCard.upcoming ? (
                <button
                  type="button"
                  onClick={() => setArenaCardId('online_1v1')}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.secondaryAction}`}
                >
                  <Globe className="w-4 h-4 text-[#EFB342]" aria-hidden="true" />
                  <span>View Online 1v1</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleArenaPrimaryAction}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-6 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
                >
                  {activeArenaCard.id === 'online_1v1' ? (
                    <Globe className="w-4 h-4" aria-hidden="true" />
                  ) : activeArenaCard.id === 'uganda_tour' ? (
                    <Compass className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  )}
                  <span>{activeArenaCard.actionLabel}</span>
                </button>
              ))}

            {viewState === 'CHALLENGES' && (
              <button
                type="button"
                onClick={onGoToPlay}
                className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-6 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Play to Progress</span>
              </button>
            )}

            {viewState === 'LEADERBOARDS' && (
              <button
                type="button"
                onClick={onGoToPlay}
                className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-6 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Play to Rank</span>
              </button>
            )}

            {viewState === 'LEGACY' && (
              <>
                <button
                  type="button"
                  onClick={onOpenAchievementsModal}
                  className={`hidden sm:inline-flex min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  <span>Full Grid</span>
                </button>
                <button
                  type="button"
                  onClick={onGoToPlay}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-5 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>Chase Honors</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

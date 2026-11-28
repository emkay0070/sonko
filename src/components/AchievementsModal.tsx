import React, { useState } from 'react';
import {
  Award,
  Check,
  Compass,
  Crosshair,
  Droplets,
  Flame,
  Footprints,
  Home,
  Lock,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Swords,
  Target,
  Trophy,
  Wind,
  Crown,
} from 'lucide-react';
import {
  ACHIEVEMENT_CATALOG,
  AchievementCategory,
  AchievementIconKey,
} from '../game/achievements';
import { ProgressionData } from '../game/progression';
import {
  ModalHeader,
  ModalShell,
  ProgressCard,
  RewardIndicator,
  SegmentedControl,
  UI_PROGRESS,
  UI_TEXT,
} from './ui';

interface AchievementsModalProps {
  progression: ProgressionData;
  onClose: () => void;
}

type FilterTab = 'ALL' | AchievementCategory;

export function AchievementGlyph({
  icon,
  className = 'w-5 h-5',
}: {
  icon: AchievementIconKey;
  className?: string;
}) {
  switch (icon) {
    case 'footprints':
      return <Footprints className={className} aria-hidden="true" />;
    case 'trophy':
      return <Trophy className={className} aria-hidden="true" />;
    case 'target':
      return <Target className={className} aria-hidden="true" />;
    case 'crosshair':
      return <Crosshair className={className} aria-hidden="true" />;
    case 'home':
      return <Home className={className} aria-hidden="true" />;
    case 'crown':
      return <Crown className={className} aria-hidden="true" />;
    case 'shield':
      return <ShieldCheck className={className} aria-hidden="true" />;
    case 'flame':
      return <Flame className={className} aria-hidden="true" />;
    case 'compass':
      return <Compass className={className} aria-hidden="true" />;
    case 'wind':
      return <Wind className={className} aria-hidden="true" />;
    case 'droplets':
      return <Droplets className={className} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'award':
      return <Award className={className} aria-hidden="true" />;
    case 'swords':
      return <Swords className={className} aria-hidden="true" />;
    case 'shopping':
      return <ShoppingBag className={className} aria-hidden="true" />;
    case 'star':
    default:
      return <Star className={className} aria-hidden="true" />;
  }
}

export function AchievementsModal({ progression, onClose }: AchievementsModalProps) {
  const [tab, setTab] = useState<FilterTab>('ALL');

  const unlockedMap = progression.unlockedAchievements ?? {};
  const unlockedCount = ACHIEVEMENT_CATALOG.filter((a) => Boolean(unlockedMap[a.id])).length;
  const totalCount = ACHIEVEMENT_CATALOG.length;
  const pct = Math.round((unlockedCount / Math.max(1, totalCount)) * 100);
  const bonusCowriesEarned = ACHIEVEMENT_CATALOG.reduce(
    (sum, a) => sum + (unlockedMap[a.id] ? a.cowrieReward : 0),
    0
  );

  const visibleItems = ACHIEVEMENT_CATALOG.filter((item) =>
    tab === 'ALL' ? true : item.category === tab
  );

  return (
    <ModalShell
      ariaLabel="Courtyard Achievements"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
      panelClassName="max-h-[88vh]"
    >
      {/* Header */}
      <ModalHeader
        eyebrow="Career Honors"
        eyebrowIcon={<Trophy className="w-3.5 h-3.5" aria-hidden="true" />}
        title="Courtyard Achievements"
        rightSlot={
          <div className="flex items-center gap-3">
            <RewardIndicator
              amount={bonusCowriesEarned}
              suffix="Earned"
              variant="inline"
              iconClassName="w-4 h-4"
              className="hidden sm:inline-flex text-xs text-amber-200"
            />
            <span className="hidden sm:inline-block h-3.5 w-px bg-[#FAF3E8]/15" aria-hidden="true" />
            <div
              className={`inline-flex items-center gap-1.5 text-xs ${UI_TEXT.monoNum} font-semibold text-[#FAF3E8] whitespace-nowrap`}
            >
              <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              <span>
                {unlockedCount}/{totalCount}
              </span>
            </div>
          </div>
        }
        onClose={onClose}
        closeAriaLabel="Close Achievements"
      />

      {/* Summary Bar & Category Tabs */}
      <div className="px-6 pt-4 pb-3.5 border-b border-white/10 bg-black/25 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 text-xs text-[#E5D3BE]/80">
          <span>Unlock badges across matches &amp; regional courts to earn bonus Cowries.</span>
          <span className={`${UI_TEXT.monoNum} font-semibold text-amber-300 shrink-0`}>{pct}%</span>
        </div>
        <div className={`h-2 ${UI_PROGRESS.track} border-[#FAF3E8]/12`}>
          <div className={UI_PROGRESS.fillActive} style={{ width: `${pct}%` }} />
        </div>

        <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
          <SegmentedControl
            mode="tabs"
            variant="action"
            size="sm"
            ariaLabel="Achievement categories"
            value={tab}
            onChange={setTab}
            options={[
              { id: 'ALL', label: 'All' },
              { id: 'COURTYARD', label: 'Courtyard' },
              { id: 'TOUR', label: 'Uganda Tour' },
              { id: 'COLLECTION', label: 'Collection' },
            ]}
            containerClassName="inline-grid grid-cols-4"
            buttonClassName="px-3"
          />

          <div className={`text-[11px] ${UI_TEXT.monoNum} text-[#E5D3BE]/70 flex items-center gap-2.5`}>
            <span>Clean Wins {progression.stats.cleanMatchesWon}</span>
            <span aria-hidden="true">·</span>
            <span>Best Streak {progression.stats.bestStreak}</span>
            <span aria-hidden="true">·</span>
            <span>Bullseyes {progression.stats.totalBullseyes}</span>
          </div>
        </div>
      </div>

        {/* Achievement Cards */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-7">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visibleItems.map((item) => {
              const unlockedAt = unlockedMap[item.id];
              const isUnlocked = Boolean(unlockedAt);
              const prog = item.getProgress(progression);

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
                <ProgressCard
                  key={item.id}
                  state={isUnlocked ? 'honored' : 'locked'}
                  icon={<AchievementGlyph icon={item.icon} className="w-5 h-5" />}
                  title={
                    <h3
                      className={`font-display font-bold text-sm leading-snug ${
                        isUnlocked ? 'text-[#FAF3E8]' : 'text-[#E5D3BE]/85'
                      }`}
                    >
                      {item.title}
                    </h3>
                  }
                  description={item.description}
                  reward={
                    <RewardIndicator
                      amount={item.cowrieReward}
                      variant="inline"
                      className={`text-[11px] ${isUnlocked ? 'text-amber-300' : 'text-[#E5D3BE]/55'}`}
                    />
                  }
                  progress={
                    !isUnlocked && prog.target > 1
                      ? { current: prog.current, target: prog.target }
                      : undefined
                  }
                  status={
                    isUnlocked ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Unlocked{dateLabel ? ` · ${dateLabel}` : ''}</span>
                      </span>
                    ) : prog.target <= 1 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#E5D3BE]/50">
                        <Lock className="w-3 h-3" aria-hidden="true" />
                        <span>Locked</span>
                      </span>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        </div>
    </ModalShell>
  );
}

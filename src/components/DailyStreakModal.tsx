import React, { useEffect, useState } from 'react';
import { CalendarDays, Check, Flame, PlayCircle, Sparkles } from 'lucide-react';
import {
  DAILY_STREAK_REWARDS,
  DailyStreakState,
  getCycleRewardForStreak,
} from '../game/dailyStreak';
import { ChestPhase, DailyTreasureChest } from './DailyTreasureChest';
import {
  ModalFooter,
  ModalHeader,
  ModalShell,
  PlayerStat,
  ProgressCard,
  RewardIndicator,
  UI_CONTROL,
  UI_TEXT,
} from './ui';

export interface JustClaimedDailyInfo {
  streak: number;
  cowries: number;
  cycleDay: number;
  weekBonus: number;
  wasReset: boolean;
}

interface DailyStreakModalProps {
  dailyStreak: DailyStreakState;
  justClaimed: JustClaimedDailyInfo | null;
  onClaimBonusChest?: () => void;
  bonusChestAvailable?: boolean;
  bonusChestLoading?: boolean;
  bonusChestReward?: number | null;
  bonusChestError?: string | null;
  onClose: () => void;
}

export function DailyStreakModal({
  dailyStreak,
  justClaimed,
  onClaimBonusChest,
  bonusChestAvailable = false,
  bonusChestLoading = false,
  bonusChestReward = null,
  bonusChestError = null,
  onClose,
}: DailyStreakModalProps) {
  const [chestPhase, setChestPhase] = useState<ChestPhase>(() =>
    justClaimed ? 'sealed' : 'opened'
  );

  useEffect(() => {
    setChestPhase(justClaimed ? 'sealed' : 'opened');
  }, [justClaimed]);

  const activeStreak = Math.max(1, dailyStreak.currentStreak);
  const currentRewardInfo = getCycleRewardForStreak(activeStreak);
  const nextRewardInfo = getCycleRewardForStreak(dailyStreak.currentStreak + 1);
  const activeCycleDay = currentRewardInfo.cycleDay;
  const weekNumber = currentRewardInfo.weekNumber;

  const displayStreakDay = justClaimed ? justClaimed.streak : dailyStreak.currentStreak;
  const displayCowries = justClaimed
    ? justClaimed.cowries
    : dailyStreak.currentStreak > 0
      ? currentRewardInfo.totalCowries
      : 0;
  const displayWeekBonus = justClaimed
    ? justClaimed.weekBonus
    : dailyStreak.currentStreak > 0
      ? currentRewardInfo.weekBonus
      : 0;

  return (
    <ModalShell ariaLabel="Daily Treasure Quest and Login Streak" onClose={onClose}>
      {/* Header */}
      <ModalHeader
        eyebrow={`Daily Login Streak · Week ${weekNumber}`}
        eyebrowIcon={<Flame className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />}
        title="Daily Treasure Quest"
        rightSlot={
          <span
            className={`hidden sm:inline-flex items-center gap-1.5 text-xs ${UI_TEXT.monoNum} font-semibold text-amber-200 whitespace-nowrap`}
          >
            <CalendarDays className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>Next +{nextRewardInfo.totalCowries}</span>
          </span>
        }
        onClose={onClose}
        closeAriaLabel="Close Daily Treasure Quest"
      />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-7 flex flex-col gap-6">
          {/* Interactive Animated Daily Treasure Chest */}
          <DailyTreasureChest
            rewardCowries={displayCowries}
            streakDay={Math.max(1, displayStreakDay)}
            weekBonus={displayWeekBonus}
            wasReset={Boolean(justClaimed?.wasReset)}
            isNewClaim={Boolean(justClaimed)}
            phase={chestPhase}
            onPhaseChange={setChestPhase}
          />

          {/* Rewarded Bonus Treasure Chest */}
          {onClaimBonusChest && (
            <div className="rounded-2xl bg-white/[0.045] border border-amber-400/35 px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4 text-amber-300" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Bonus Treasure Chest
                  </div>
                  <p className="text-xs text-[#E5D3BE]/80 mt-0.5">
                    {bonusChestReward
                      ? `Bonus chest unlocked! +${bonusChestReward} Cowries added to your pouch.`
                      : bonusChestAvailable
                        ? 'Watch a quick sponsored video for an extra +30 to +50 Cowries today.'
                        : 'Today’s Bonus Treasure Chest has already been collected.'}
                  </p>
                  {bonusChestError && (
                    <p className="text-[11px] text-amber-200/90 mt-1">{bonusChestError}</p>
                  )}
                </div>
              </div>

              {bonusChestAvailable && !bonusChestReward ? (
                <button
                  type="button"
                  onClick={onClaimBonusChest}
                  disabled={bonusChestLoading}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg disabled:opacity-60 text-xs font-bold disabled:cursor-wait shrink-0 whitespace-nowrap ${UI_CONTROL.amberAction}`}
                >
                  <PlayCircle className="w-4 h-4" aria-hidden="true" />
                  <span>{bonusChestLoading ? 'Opening...' : 'Ad · Open Bonus Chest'}</span>
                </button>
              ) : (
                <div className={`inline-flex items-center gap-1.5 text-xs ${UI_TEXT.monoNum} font-bold text-emerald-300 shrink-0 whitespace-nowrap`}>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{bonusChestReward ? `+${bonusChestReward} Claimed` : 'Claimed Today'}</span>
                </div>
              )}
            </div>
          )}

          {/* Streak Metrics Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <PlayerStat
              label="Current Streak"
              value={`${dailyStreak.currentStreak}d`}
              tone="accent"
              icon={<Flame className="w-5 h-5 text-amber-400" aria-hidden="true" />}
            />
            <PlayerStat label="Best Streak" value={`${dailyStreak.bestStreak}d`} />
            <PlayerStat label="Days Played" value={dailyStreak.totalDaysLogged} />
          </div>

          {/* 7-Day Reward Ladder */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#E5D3BE]/80">
                7-Day Courtyard Reward Ladder
              </h3>
              {weekNumber > 1 && (
                <span className="text-xs font-mono-num text-amber-300 font-semibold">
                  Week {weekNumber} Bonus: +{currentRewardInfo.weekBonus} Cowries/day
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {DAILY_STREAK_REWARDS.map((tier) => {
                const isToday = dailyStreak.currentStreak > 0 && tier.cycleDay === activeCycleDay;
                const isCompleted = dailyStreak.currentStreak > 0 && tier.cycleDay < activeCycleDay;
                const isJackpot = tier.cycleDay === 7;
                const displayCowries = tier.baseCowries + currentRewardInfo.weekBonus;

                return (
                  <ProgressCard
                    key={tier.cycleDay}
                    state={isToday ? 'active' : isCompleted ? 'completed' : 'locked'}
                    className={`${isJackpot ? 'col-span-2 ' : ''}p-3.5 gap-0 justify-between`}
                    kicker={
                      <span
                        className={`text-xs ${UI_TEXT.monoNum} font-bold uppercase tracking-wide ${
                          isToday
                            ? 'text-amber-300'
                            : isCompleted
                              ? 'text-emerald-300'
                              : 'text-[#E5D3BE]/65'
                        }`}
                      >
                        Day {tier.cycleDay}
                      </span>
                    }
                    status={
                      isToday ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                          <Check className="w-3 h-3 text-amber-300" aria-hidden="true" />
                          <span>Today</span>
                        </span>
                      ) : isCompleted ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>Done</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-[#E5D3BE]/45 font-medium">Upcoming</span>
                      )
                    }
                    title={
                      <div>
                        <div
                          className={`text-xs font-semibold truncate ${
                            isToday || isCompleted ? 'text-[#FAF3E8]' : 'text-[#E5D3BE]/75'
                          }`}
                        >
                          {tier.title}
                        </div>
                        <RewardIndicator
                          amount={displayCowries}
                          variant="inline"
                          iconClassName="w-4 h-4"
                          className={`mt-1 gap-1.5 text-sm font-bold ${
                            isToday
                              ? 'text-amber-200'
                              : isCompleted
                                ? 'text-emerald-200/90'
                                : 'text-amber-300/80'
                          }`}
                        />
                      </div>
                    }
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <ModalFooter>
          <p className="text-xs text-[#E5D3BE]/70">
            Streaks reset to Day 1 if a calendar day is missed.
          </p>
          <button
            type="button"
            onClick={onClose}
            className={`px-5 py-2.5 rounded-lg text-sm whitespace-nowrap shrink-0 ${UI_CONTROL.amberAction}`}
          >
            {justClaimed ? 'Collect & Play' : 'Done'}
          </button>
        </ModalFooter>
    </ModalShell>
  );
}

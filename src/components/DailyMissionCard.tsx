import React from 'react';
import {
  Flame,
  Footprints,
  Home,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Star,
  Target,
  Trophy,
} from 'lucide-react';
import {
  DailyMissionIconKey,
  DailyMissionState,
  getDailyMissionSpec,
} from '../game/dailyMission';
import { MissionCard } from './ui';

interface DailyMissionCardProps {
  missionState: DailyMissionState;
  onStartMission?: () => void;
  onRerollMission?: () => void;
  rerollAvailable?: boolean;
  rerollLoading?: boolean;
  rerollMessage?: string | null;
}

function MissionGlyph({
  icon,
  className = 'w-4 h-4',
}: {
  icon: DailyMissionIconKey;
  className?: string;
}) {
  switch (icon) {
    case 'target':
      return <Target className={className} aria-hidden="true" />;
    case 'shield':
      return <ShieldCheck className={className} aria-hidden="true" />;
    case 'flame':
      return <Flame className={className} aria-hidden="true" />;
    case 'home':
      return <Home className={className} aria-hidden="true" />;
    case 'trophy':
      return <Trophy className={className} aria-hidden="true" />;
    case 'footprints':
      return <Footprints className={className} aria-hidden="true" />;
    case 'star':
    default:
      return <Star className={className} aria-hidden="true" />;
  }
}

export function DailyMissionCard({
  missionState,
  onStartMission,
  onRerollMission,
  rerollAvailable = false,
  rerollLoading = false,
  rerollMessage = null,
}: DailyMissionCardProps) {
  const spec = getDailyMissionSpec(missionState.missionId);
  const isComplete = missionState.completed;
  const wasRerolledToday = missionState.rerolledOnDate === missionState.dateKey;

  const rerollFooter =
    !isComplete && onRerollMission ? (
      <div className="flex items-center justify-between gap-2 pt-1.5">
        <span className="text-[11px] text-[#E5D3BE]/70 truncate">
          {rerollMessage
            ? rerollMessage
            : rerollAvailable
              ? 'Want a different challenge today?'
              : 'Daily mission reroll used today'}
        </span>

        {rerollAvailable && (
          <button
            type="button"
            onClick={onRerollMission}
            disabled={rerollLoading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-55 border border-amber-400/40 text-[11px] font-semibold text-amber-200 transition-colors cursor-pointer disabled:cursor-wait shrink-0 whitespace-nowrap"
          >
            {rerollLoading ? (
              <RefreshCw className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : (
              <PlayCircle className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            )}
            <span>{rerollLoading ? 'Loading Ad...' : 'Ad · Reroll Mission'}</span>
          </button>
        )}
      </div>
    ) : undefined;

  return (
    <MissionCard
      kicker="Daily Mission"
      title={spec.description}
      progressCurrent={missionState.progress}
      progressTarget={spec.target}
      unitLabel={spec.unitLabel}
      rewardAmount={spec.cowrieReward}
      completed={isComplete}
      rerolled={wasRerolledToday}
      icon={<MissionGlyph icon={spec.icon} className="w-4 h-4" />}
      onStart={onStartMission}
      footer={rerollFooter}
    />
  );
}

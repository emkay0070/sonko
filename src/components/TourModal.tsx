import React from 'react';
import { Award, Compass, Play, ShieldAlert } from 'lucide-react';
import {
  CHALLENGE_MODIFIER_ORDER,
  CHALLENGE_MODIFIER_SPECS,
  countActiveModifiers,
  DIFFICULTY_PROFILES,
} from '../game/difficulty';
import {
  COURT_SIZE_SECTION_LABEL,
  DIFFICULTY_ORDER,
  DIFFICULTY_SECTION_LABEL,
  getCourtSizeLabel,
  getDifficultyDescription,
  getDifficultyLabel,
} from '../game/matchLabels';
import { COURT_VENUES, ProgressionData } from '../game/progression';
import { getCourtVenueImage } from '../game/worldMedia';
import {
  ChallengeModifierId,
  ChallengeModifiers,
  CourtSize,
  CourtVenueId,
  Difficulty,
} from '../game/types';
import {
  ModalFooter,
  ModalHeader,
  ModalShell,
  SectionHeader,
  SegmentedControl,
  UI_BORDER,
  UI_CONTROL,
  UI_SURFACE,
  UI_TEXT,
  WorldCard,
} from './ui';

interface TourModalProps {
  progression: ProgressionData;
  selectedVenue: CourtVenueId;
  selectedCourtSize: CourtSize;
  selectedDifficulty: Difficulty;
  selectedModifiers: ChallengeModifiers;
  onSelectVenue: (venue: CourtVenueId) => void;
  onSelectCourtSize: (size: CourtSize) => void;
  onSelectDifficulty: (diff: Difficulty) => void;
  onToggleModifier: (id: ChallengeModifierId) => void;
  onClearModifiers: () => void;
  onStartTourStop: (venue: CourtVenueId) => void;
  onClose: () => void;
}

export function TourModal({
  progression,
  selectedVenue,
  selectedCourtSize,
  selectedDifficulty,
  selectedModifiers,
  onSelectVenue,
  onSelectCourtSize,
  onSelectDifficulty,
  onToggleModifier,
  onClearModifiers,
  onStartTourStop,
  onClose,
}: TourModalProps) {
  const venuesConquered = COURT_VENUES.filter((v) => (progression.tourWins[v.id] ?? 0) > 0).length;
  const nextStop =
    COURT_VENUES.find((v) => (progression.tourWins[v.id] ?? 0) === 0) ?? COURT_VENUES[0];
  const activeModCount = countActiveModifiers(selectedModifiers);
  const diffMult = DIFFICULTY_PROFILES[selectedDifficulty].cowrieMultiplier;

  return (
    <ModalShell
      ariaLabel="Story and Uganda Tour"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      {/* Header */}
      <ModalHeader
        eyebrow="Story · Uganda Courtyard Tour"
        eyebrowIcon={<Compass className="w-3.5 h-3.5" aria-hidden="true" />}
        title={`${COURT_VENUES.length}-Stop Regional Circuit`}
        rightSlot={
          <div className={`inline-flex items-center gap-1.5 text-xs ${UI_TEXT.monoNum} font-semibold text-amber-200 whitespace-nowrap`}>
            <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>Stamps {venuesConquered}/{COURT_VENUES.length}</span>
          </div>
        }
        onClose={onClose}
        closeAriaLabel="Close Uganda Tour"
      />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-7 flex flex-col gap-6">
          <p className="text-xs sm:text-sm text-[#E5D3BE]/80 leading-relaxed">
            Challenge regional champions across Kampala, Primary Schoolyard, Entebbe, Trading Centre,
            and Ndere to stamp your Tour card and earn Cowrie multipliers. Selecting a stop updates
            the live 3D courtyard behind you.
          </p>

          {/* Tour Stops */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {COURT_VENUES.map((v, idx) => {
              const wins = progression.tourWins[v.id] ?? 0;
              const isSelected = selectedVenue === v.id;
              const isNextTarget = nextStop.id === v.id && wins === 0;
              return (
                <WorldCard
                  key={v.id}
                  variant="tour"
                  stopNumber={idx + 1}
                  title={v.name}
                  region={v.region}
                  tag={v.mechanicTag}
                  description={v.description}
                  imageSrc={getCourtVenueImage(v.id)}
                  swatchTop={v.swatchTop}
                  swatchBottom={v.swatchBottom}
                  accentHex={v.accentHex}
                  multiplier={v.cowrieMultiplier}
                  wins={wins}
                  isNextTarget={isNextTarget}
                  selected={isSelected}
                  onSelect={() => onSelectVenue(v.id)}
                  actionLabel="Play Stop"
                  onAction={() => {
                    onSelectVenue(v.id);
                    onStartTourStop(v.id);
                  }}
                />
              );
            })}
          </div>

          {/* Match Rules Row */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 pt-3 border-t border-white/10">
            <div className="sm:col-span-2">
              <SectionHeader title={COURT_SIZE_SECTION_LABEL} className="mb-2" />
              <SegmentedControl
                options={([10, 5] as const).map((id) => ({
                  id,
                  label: getCourtSizeLabel(id, 'full'),
                }))}
                value={selectedCourtSize}
                onChange={onSelectCourtSize}
                ariaLabel={COURT_SIZE_SECTION_LABEL}
                variant="light"
                containerClassName="grid-cols-2 gap-1.5"
                buttonClassName="px-3"
              />
            </div>

            <div className="sm:col-span-3">
              <SectionHeader
                title={DIFFICULTY_SECTION_LABEL}
                rightSlot={
                  <span className={`text-[11px] text-amber-300 ${UI_TEXT.monoNum}`}>
                    {diffMult}x Cowries
                  </span>
                }
                className="mb-2"
              />
              <SegmentedControl
                options={DIFFICULTY_ORDER.map((diff) => ({
                  id: diff,
                  label: getDifficultyLabel(diff),
                }))}
                value={selectedDifficulty}
                onChange={onSelectDifficulty}
                ariaLabel={DIFFICULTY_SECTION_LABEL}
                variant="light"
                containerClassName="grid-cols-2 sm:grid-cols-4 gap-1.5"
              />
              <p className="mt-1.5 text-[11px] text-[#E5D3BE]/75">
                {getDifficultyDescription(selectedDifficulty)}
              </p>
            </div>
          </div>

          {/* Tour Challenge Modifiers */}
          <div>
            <SectionHeader
              title="Challenge Modifiers"
              icon={<ShieldAlert className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />}
              rightSlot={
                <div className="flex items-center gap-2 text-[11px]">
                  <span className={`text-amber-300 ${UI_TEXT.monoNum}`}>
                    {activeModCount} Active
                  </span>
                  {activeModCount > 0 && (
                    <button
                      type="button"
                      onClick={onClearModifiers}
                      className="text-[#E5D3BE]/75 hover:text-white underline underline-offset-2 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              }
              className="mb-2"
            />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
                    className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                      active
                        ? 'bg-amber-500/20 border-amber-400/75 text-[#FAF3E8]'
                        : `${UI_SURFACE.recessedSoft} ${UI_BORDER.subtle} text-[#E5D3BE]/80 hover:bg-white/[0.08]`
                    }`}
                  >
                    <div className="text-[11px] font-semibold truncate">{spec.shortLabel}</div>
                    <div className={`text-[10px] ${UI_TEXT.monoNum} ${active ? 'text-amber-300' : 'text-[#E5D3BE]/55'}`}>
                      +{spec.cowrieBonusPct}%
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <ModalFooter>
          <button
            type="button"
            onClick={onClose}
            className={`px-4 py-2.5 rounded-lg text-xs font-medium ${UI_CONTROL.secondaryButton}`}
          >
            Back
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectVenue(nextStop.id);
              onStartTourStop(nextStop.id);
            }}
            className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-lg font-display font-bold text-sm whitespace-nowrap ${UI_CONTROL.amberAction}`}
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>
              {venuesConquered < COURT_VENUES.length
                ? `Start Next Stop (${nextStop.shortName})`
                : `Play ${nextStop.shortName}`}
            </span>
          </button>
        </ModalFooter>
    </ModalShell>
  );
}

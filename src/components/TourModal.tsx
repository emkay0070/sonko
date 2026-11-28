import React from 'react';
import { Award, Compass, Play } from 'lucide-react';
import {
  COURT_SIZE_SECTION_LABEL,
  DIFFICULTY_ORDER,
  DIFFICULTY_SECTION_LABEL,
  getCourtSizeLabel,
  getDifficultyLabel,
} from '../game/matchLabels';
import { COURT_VENUES, ProgressionData } from '../game/progression';
import { getCourtVenueImage } from '../game/worldMedia';
import { CourtSize, CourtVenueId, Difficulty } from '../game/types';
import {
  ModalFooter,
  ModalHeader,
  ModalShell,
  SectionHeader,
  SegmentedControl,
  UI_CONTROL,
  UI_TEXT,
  WorldCard,
} from './ui';

interface TourModalProps {
  progression: ProgressionData;
  selectedVenue: CourtVenueId;
  selectedCourtSize: CourtSize;
  selectedDifficulty: Difficulty;
  onSelectVenue: (venue: CourtVenueId) => void;
  onSelectCourtSize: (size: CourtSize) => void;
  onSelectDifficulty: (diff: Difficulty) => void;
  onStartTourStop: (venue: CourtVenueId) => void;
  onClose: () => void;
}

export function TourModal({
  progression,
  selectedVenue,
  selectedCourtSize,
  selectedDifficulty,
  onSelectVenue,
  onSelectCourtSize,
  onSelectDifficulty,
  onStartTourStop,
  onClose,
}: TourModalProps) {
  const venuesConquered = COURT_VENUES.filter((v) => (progression.tourWins[v.id] ?? 0) > 0).length;
  const nextStop =
    COURT_VENUES.find((v) => (progression.tourWins[v.id] ?? 0) === 0) ?? COURT_VENUES[0];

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
        title="4-Stop Regional Circuit"
        rightSlot={
          <div className={`inline-flex items-center gap-1.5 text-xs ${UI_TEXT.monoNum} font-semibold text-amber-200 whitespace-nowrap`}>
            <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span>Stamps {venuesConquered}/4</span>
          </div>
        }
        onClose={onClose}
        closeAriaLabel="Close Uganda Tour"
      />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-7 flex flex-col gap-6">
          <p className="text-xs sm:text-sm text-[#E5D3BE]/80 leading-relaxed">
            Challenge regional champions across Kampala, Entebbe, Jinja, and Ndere to stamp your
            Tour card and earn Cowrie multipliers. Selecting a stop updates the live 3D courtyard
            behind you.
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/10">
            <div>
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

            <div>
              <SectionHeader title={DIFFICULTY_SECTION_LABEL} className="mb-2" />
              <SegmentedControl
                options={DIFFICULTY_ORDER.map((diff) => ({
                  id: diff,
                  label: getDifficultyLabel(diff),
                }))}
                value={selectedDifficulty}
                onChange={onSelectDifficulty}
                ariaLabel={DIFFICULTY_SECTION_LABEL}
                variant="light"
                containerClassName="grid-cols-3 gap-1.5"
              />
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
              {venuesConquered < 4
                ? `Start Next Stop (${nextStop.shortName})`
                : `Play ${nextStop.shortName}`}
            </span>
          </button>
        </ModalFooter>
    </ModalShell>
  );
}

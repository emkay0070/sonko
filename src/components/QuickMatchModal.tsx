import React from 'react';
import { CloudRain, MapPin, Play, Sun } from 'lucide-react';
import {
  COURT_SIZE_SECTION_LABEL,
  DIFFICULTY_ORDER,
  DIFFICULTY_SECTION_LABEL,
  getCourtSizeLabel,
  getDifficultyLabel,
  PLAY_MODE_LABELS,
  QUICK_MATCH_MODE_ORDER,
} from '../game/matchLabels';
import { PeriodPreset } from '../game/settings';
import { getVenueSpec, ProgressionData, WORLD_PLACES, WorldPlaceId } from '../game/progression';
import { getWorldPlaceImage } from '../game/worldMedia';
import { CourtSize, Difficulty, PlayMode, WeatherMode } from '../game/types';
import { WEATHER_MODE_OPTIONS } from '../game/weather';
import {
  GameModeCard,
  ModalFooter,
  ModalHeader,
  ModalShell,
  SectionHeader,
  SegmentedControl,
  UI_CONTROL,
  WorldCard,
} from './ui';

interface QuickMatchModalProps {
  selectedMode: PlayMode;
  onSelectMode: (mode: PlayMode) => void;
  selectedDifficulty: Difficulty;
  onSelectDifficulty: (diff: Difficulty) => void;
  selectedCourtSize: CourtSize;
  onSelectCourtSize: (size: CourtSize) => void;
  selectedPlace: WorldPlaceId;
  onSelectPlace: (place: WorldPlaceId) => void;
  selectedPeriod: PeriodPreset;
  onSelectPeriod: (period: PeriodPreset) => void;
  selectedWeatherMode: WeatherMode;
  onSelectWeatherMode: (mode: WeatherMode) => void;
  progression: ProgressionData;
  onStartMatch: () => void;
  onClose: () => void;
}

const QUICK_MODES = QUICK_MATCH_MODE_ORDER.map((id) => PLAY_MODE_LABELS[id]);

const PERIOD_OPTIONS: Array<{ id: PeriodPreset; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'morning', label: 'Morning' },
  { id: 'midday', label: 'Midday' },
  { id: 'golden', label: 'Golden Hour' },
  { id: 'night', label: 'Night' },
];

export function QuickMatchModal({
  selectedMode,
  onSelectMode,
  selectedDifficulty,
  onSelectDifficulty,
  selectedCourtSize,
  onSelectCourtSize,
  selectedPlace,
  onSelectPlace,
  selectedPeriod,
  onSelectPeriod,
  selectedWeatherMode,
  onSelectWeatherMode,
  progression,
  onStartMatch,
  onClose,
}: QuickMatchModalProps) {
  const activeMode: Exclude<PlayMode, 'ONLINE_1V1'> =
    selectedMode === 'ONLINE_1V1' ? 'VS_BOT' : selectedMode;

  return (
    <ModalShell
      ariaLabel="Quick Match Configuration"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      {/* Header */}
      <ModalHeader
        title="Quick Match"
        subtitle="Choose mode, courtyard place, time of day, and chalk layout"
        onClose={onClose}
        closeAriaLabel="Close Quick Match"
      />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-7 flex flex-col gap-6">
          {/* Mode */}
          <div>
            <SectionHeader title="Match Mode" className="mb-3" />
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {QUICK_MODES.map((m) => (
                <GameModeCard
                  key={m.id}
                  variant="tile"
                  title={m.label}
                  hint={m.hint}
                  playersTag={m.playersTag}
                  selected={activeMode === m.id}
                  onClick={() => onSelectMode(m.id)}
                />
              ))}
            </div>
          </div>

          {/* Place Selector (kept separate from Period) */}
          <div>
            <SectionHeader
              title="Place"
              icon={<MapPin className="w-3.5 h-3.5" aria-hidden="true" />}
              rightSlot={
                <span className="text-[11px] text-[#E5D3BE]/65">
                  Live courtyard physics &amp; rewards
                </span>
              }
              className="mb-3"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {WORLD_PLACES.map((place) => {
                const venue = getVenueSpec(place.venueId);
                return (
                  <WorldCard
                    key={place.id}
                    variant="grid"
                    title={place.name}
                    region={place.region}
                    tag={place.tag}
                    description={place.description}
                    imageSrc={getWorldPlaceImage(place.id)}
                    swatchTop={venue.swatchTop}
                    swatchBottom={venue.swatchBottom}
                    accentHex={venue.accentHex}
                    wins={progression.tourWins[place.venueId] ?? 0}
                    selected={selectedPlace === place.id}
                    onSelect={() => onSelectPlace(place.id)}
                  />
                );
              })}
            </div>
          </div>

          {/* Period Selector (Separate from Place) */}
          <div>
            <SectionHeader
              title="Period (Time of Day)"
              icon={<Sun className="w-3.5 h-3.5" aria-hidden="true" />}
              rightSlot={<span className="text-[11px] text-[#E5D3BE]/65">Updates live 3D sky</span>}
              className="mb-2"
            />
            <SegmentedControl
              options={PERIOD_OPTIONS}
              value={selectedPeriod}
              onChange={onSelectPeriod}
              ariaLabel="Period (Time of Day)"
              variant="light"
              containerClassName="grid-cols-3 sm:grid-cols-5 gap-1.5"
              buttonClassName="font-medium"
            />
          </div>

          {/* Dynamic Match Weather */}
          <div>
            <SectionHeader
              title="Weather Conditions"
              icon={<CloudRain className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />}
              rightSlot={
                <span className="text-[11px] text-[#E5D3BE]/65">
                  {WEATHER_MODE_OPTIONS.find((w) => w.id === selectedWeatherMode)?.hint}
                </span>
              }
              className="mb-2"
            />
            <SegmentedControl
              options={WEATHER_MODE_OPTIONS}
              value={selectedWeatherMode}
              onChange={onSelectWeatherMode}
              ariaLabel="Weather Conditions"
              variant="sky"
              containerClassName="grid-cols-3 sm:grid-cols-4 gap-1.5"
              buttonClassName="font-medium"
            />
          </div>

          {/* Court & AI Difficulty */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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

            {(activeMode === 'VS_BOT' || activeMode === 'TEAM_2V2') && (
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
            )}
          </div>
        </div>

        {/* Footer CTA */}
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
            onClick={onStartMatch}
            className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-lg font-display font-bold text-sm whitespace-nowrap ${UI_CONTROL.amberAction}`}
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            <span>Start Match</span>
          </button>
        </ModalFooter>
    </ModalShell>
  );
}

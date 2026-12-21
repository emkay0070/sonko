import React from 'react';
import { CloudRain, MapPin, Play, ShieldAlert, Sun } from 'lucide-react';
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
  PLAY_MODE_LABELS,
  QUICK_MATCH_MODE_ORDER,
} from '../game/matchLabels';
import { PeriodPreset } from '../game/settings';
import { getVenueSpec, ProgressionData, WORLD_PLACES, WorldPlaceId } from '../game/progression';
import { getWorldPlaceImage } from '../game/worldMedia';
import {
  ChallengeModifierId,
  ChallengeModifiers,
  CourtSize,
  Difficulty,
  PlayMode,
  WeatherMode,
} from '../game/types';
import { WEATHER_MODE_OPTIONS } from '../game/weather';
import {
  GameModeCard,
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

import type { AgreedChanceAllowance } from '../game/architecture/rulesetRegistry';
import type { PlayableRulesetId } from '../game/matchPreferences';

interface QuickMatchModalProps {
  selectedRulesetId: PlayableRulesetId;
  onSelectRulesetId: (id: PlayableRulesetId) => void;
  selectedOrdinaryChances: AgreedChanceAllowance;
  onSelectOrdinaryChances: (allowance: AgreedChanceAllowance) => void;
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
  selectedRulesetId,
  onSelectRulesetId,
  selectedOrdinaryChances,
  onSelectOrdinaryChances,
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
  onStartMatch,
  onClose,
}: QuickMatchModalProps) {
  const isTraditional = selectedRulesetId === 'traditional_sonko_v1';
  const activeMode: Exclude<PlayMode, 'ONLINE_1V1'> =
    selectedMode === 'ONLINE_1V1' ? 'VS_BOT' : selectedMode;
  const activeModCount = countActiveModifiers(selectedModifiers);
  const diffMult = DIFFICULTY_PROFILES[selectedDifficulty].cowrieMultiplier;
  const bonusPct = CHALLENGE_MODIFIER_ORDER.reduce(
    (sum, id) => sum + (selectedModifiers[id] ? CHALLENGE_MODIFIER_SPECS[id].cowrieBonusPct : 0),
    0
  );
  const modMult = Number((1 + Math.min(1.0, bonusPct / 100)).toFixed(2));

  return (
    <ModalShell
      ariaLabel="Quick Match Configuration"
      onClose={onClose}
      maxWidthClass="max-w-3xl"
    >
      {/* Header */}
      <ModalHeader
        title="Quick Match"
        subtitle="Choose mode, courtyard place, difficulty, and challenge modifiers"
        onClose={onClose}
        closeAriaLabel="Close Quick Match"
      />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-7 flex flex-col gap-6">
          {/* Court Topology & Ruleset (independent of Courtyard) */}
          <div>
            <SectionHeader
              title="Game Format &amp; Court"
              rightSlot={
                <span className="text-[11px] text-[#E5D3BE]/65">
                  Works on any courtyard
                </span>
              }
              className="mb-2.5"
            />
            <SegmentedControl
              options={[
                { id: 'traditional_sonko_v1' as PlayableRulesetId, label: 'Traditional · 9-Class X' },
                { id: 'digital_classic_10' as PlayableRulesetId, label: 'Digital · 10 Squares' },
                { id: 'digital_quick_5' as PlayableRulesetId, label: 'Digital · 5 Squares' },
              ]}
              value={selectedRulesetId}
              onChange={(nextId) => {
                onSelectRulesetId(nextId);
                if (nextId === 'digital_classic_10') onSelectCourtSize(10);
                if (nextId === 'digital_quick_5') onSelectCourtSize(5);
              }}
              ariaLabel="Game Format and Court"
              variant="light"
              containerClassName="grid-cols-1 sm:grid-cols-3 gap-1.5"
              buttonClassName="px-3 text-xs font-semibold"
            />
            <p className="mt-1.5 text-[11px] text-[#E5D3BE]/75">
              {isTraditional
                ? 'Authentic Ugandan rules: P1–P7 & S1–S2 X-Court, OPEN straddle, CHANGE LEG, READY eyes-closed walk, backward house-building throw, Kiiyambi & withdrawal.'
                : 'Fast digital hopscotch competition format preserved separately for national and international play.'}
            </p>
            {isTraditional && (
              <div className="mt-3 p-3 rounded-xl bg-black/25 border border-white/10">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[11px] font-semibold text-[#FAF3E8]">
                    Ordinary Progression Chances (Optional)
                  </span>
                  <span className="text-[10px] text-[#E5D3BE]/65">
                    {selectedOrdinaryChances === 0
                      ? 'Off · Immediate turn end on OFF'
                      : `${selectedOrdinaryChances} extra ${selectedOrdinaryChances === 1 ? 'retry' : 'retries'}`}
                  </span>
                </div>
                <SegmentedControl
                  options={[
                    { id: 0 as AgreedChanceAllowance, label: 'Off (Default)' },
                    { id: 1 as AgreedChanceAllowance, label: '1' },
                    { id: 2 as AgreedChanceAllowance, label: '2' },
                    { id: 3 as AgreedChanceAllowance, label: '3' },
                  ]}
                  value={selectedOrdinaryChances}
                  onChange={onSelectOrdinaryChances}
                  ariaLabel="Ordinary Progression Chances"
                  variant="light"
                  containerClassName="grid-cols-4 gap-1.5"
                  buttonClassName="px-2 text-[11px] font-semibold"
                />
                <p className="mt-1.5 text-[10px] text-[#E5D3BE]/65">
                  On OFF, your turn ends and you resume your exact class next turn. Enable extra chances only if agreed.
                </p>
              </div>
            )}
          </div>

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

          {/* Court & Gameplay Difficulty (applies across all modes) */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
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

          {/* Challenge Modifiers */}
          <div>
            <SectionHeader
              title="Challenge Modifiers"
              icon={<ShieldAlert className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />}
              rightSlot={
                <div className="flex items-center gap-2.5 text-[11px]">
                  <span className={`text-amber-300 font-semibold ${UI_TEXT.monoNum}`}>
                    {activeModCount} Active · {modMult}x Bonus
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
              className="mb-2.5"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CHALLENGE_MODIFIER_ORDER.map((id) => {
                const spec = CHALLENGE_MODIFIER_SPECS[id];
                const active = Boolean(selectedModifiers[id]);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggleModifier(id)}
                    className={`min-h-[44px] flex items-start justify-between gap-3 p-3 rounded-xl border text-left transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                      active
                        ? 'bg-amber-500/18 border-amber-400/75 text-[#FAF3E8]'
                        : `${UI_SURFACE.recessedSoft} ${UI_BORDER.subtle} text-[#E5D3BE]/85 hover:bg-white/[0.08]`
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#FAF3E8] flex items-center gap-2">
                        <span>{spec.label}</span>
                      </div>
                      <p className="text-[11px] text-[#E5D3BE]/70 mt-0.5 leading-snug">
                        {spec.description}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-[11px] font-bold ${UI_TEXT.monoNum} ${
                        active ? 'text-amber-300' : 'text-[#E5D3BE]/55'
                      }`}
                    >
                      +{spec.cowrieBonusPct}%
                    </span>
                  </button>
                );
              })}
            </div>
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

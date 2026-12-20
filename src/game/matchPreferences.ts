import { createDefaultModifiers, sanitizeChallengeModifiers, sanitizeDifficulty } from './difficulty';
import { getPlaceSpec, WORLD_PLACES, WorldPlaceId } from './progression';
import { PeriodPreset } from './settings';
import {
  ChallengeModifiers,
  CourtSize,
  CourtVenueId,
  Difficulty,
  PlayMode,
  WeatherMode,
} from './types';

export type PlayableRulesetId = 'traditional_sonko_v1' | 'digital_classic_10' | 'digital_quick_5';

export interface SavedMatchPreferences {
  rulesetId: PlayableRulesetId;
  mode: PlayMode;
  difficulty: Difficulty;
  modifiers: ChallengeModifiers;
  courtSize: CourtSize;
  place: WorldPlaceId;
  venue: CourtVenueId;
  period: PeriodPreset;
  weatherMode: WeatherMode;
}

const MATCH_PREFS_STORAGE_KEY = 'sonko_match_prefs_v2';

const VALID_RULESETS: ReadonlyArray<PlayableRulesetId> = [
  'traditional_sonko_v1',
  'digital_classic_10',
  'digital_quick_5',
];

const VALID_MODES: ReadonlyArray<PlayMode> = [
  'VS_BOT',
  'SOLO',
  'TEAM_2V2',
  'TWO_PLAYER',
  'ONLINE_1V1',
];

const VALID_PERIODS: ReadonlyArray<PeriodPreset> = [
  'auto',
  'morning',
  'midday',
  'golden',
  'night',
];

const VALID_WEATHER_MODES: ReadonlyArray<WeatherMode> = [
  'auto',
  'random',
  'clear',
  'breezy',
  'misty_dew',
  'light_rain',
  'storm_shower',
];

export const DEFAULT_MATCH_PREFERENCES: SavedMatchPreferences = {
  rulesetId: 'traditional_sonko_v1',
  mode: 'VS_BOT',
  difficulty: 'NORMAL',
  modifiers: createDefaultModifiers(),
  courtSize: 10,
  place: 'kampala_compound',
  venue: 'kampala_murram',
  period: 'auto',
  weatherMode: 'auto',
};

function sanitizeRulesetId(raw: unknown): PlayableRulesetId {
  if (typeof raw === 'string' && VALID_RULESETS.includes(raw as PlayableRulesetId)) {
    return raw as PlayableRulesetId;
  }
  return DEFAULT_MATCH_PREFERENCES.rulesetId;
}

function sanitizePlace(raw: unknown): WorldPlaceId {
  if (typeof raw === 'string' && WORLD_PLACES.some((p) => p.id === raw)) {
    return raw as WorldPlaceId;
  }
  return DEFAULT_MATCH_PREFERENCES.place;
}

function sanitizeMode(raw: unknown): PlayMode {
  if (typeof raw === 'string' && VALID_MODES.includes(raw as PlayMode)) {
    return raw as PlayMode;
  }
  return DEFAULT_MATCH_PREFERENCES.mode;
}

function sanitizeCourtSize(raw: unknown): CourtSize {
  return raw === 5 ? 5 : 10;
}

function sanitizePeriod(raw: unknown): PeriodPreset {
  if (typeof raw === 'string' && VALID_PERIODS.includes(raw as PeriodPreset)) {
    return raw as PeriodPreset;
  }
  return DEFAULT_MATCH_PREFERENCES.period;
}

function sanitizeWeatherMode(raw: unknown): WeatherMode {
  if (typeof raw === 'string' && VALID_WEATHER_MODES.includes(raw as WeatherMode)) {
    return raw as WeatherMode;
  }
  return DEFAULT_MATCH_PREFERENCES.weatherMode;
}

export function loadMatchPreferences(): SavedMatchPreferences {
  if (typeof window === 'undefined') {
    return {
      ...DEFAULT_MATCH_PREFERENCES,
      modifiers: createDefaultModifiers(),
    };
  }
  try {
    const raw =
      window.localStorage.getItem(MATCH_PREFS_STORAGE_KEY) ??
      window.localStorage.getItem('sonko_match_prefs_v1');
    if (!raw) {
      return {
        ...DEFAULT_MATCH_PREFERENCES,
        modifiers: createDefaultModifiers(),
      };
    }
    const parsed = JSON.parse(raw) as Partial<SavedMatchPreferences>;
    const place = sanitizePlace(parsed.place);
    const placeSpec = getPlaceSpec(place);
    return {
      rulesetId: sanitizeRulesetId(parsed.rulesetId),
      mode: sanitizeMode(parsed.mode),
      difficulty: sanitizeDifficulty(parsed.difficulty),
      modifiers: sanitizeChallengeModifiers(parsed.modifiers),
      courtSize: sanitizeCourtSize(parsed.courtSize),
      place,
      venue: placeSpec.venueId,
      period: sanitizePeriod(parsed.period),
      weatherMode: sanitizeWeatherMode(parsed.weatherMode),
    };
  } catch {
    return {
      ...DEFAULT_MATCH_PREFERENCES,
      modifiers: createDefaultModifiers(),
    };
  }
}

export function saveMatchPreferences(prefs: SavedMatchPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MATCH_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

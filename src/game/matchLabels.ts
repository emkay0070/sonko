import type { CourtSize, Difficulty, PlayMode } from './types';

export interface PlayModeLabelSpec {
  id: PlayMode;
  label: string;
  shortLabel: string;
  playersTag: string;
  hint: string;
}

export const PLAY_MODE_LABELS: Record<PlayMode, PlayModeLabelSpec> = {
  VS_BOT: {
    id: 'VS_BOT',
    label: 'VS Bot',
    shortLabel: 'VS Bot',
    playersTag: '1v1',
    hint: 'Challenge Amina',
  },
  SOLO: {
    id: 'SOLO',
    label: 'Solo',
    shortLabel: 'Solo',
    playersTag: '1P',
    hint: 'Practice & records',
  },
  TEAM_2V2: {
    id: 'TEAM_2V2',
    label: '2v2 Teams',
    shortLabel: '2v2',
    playersTag: '2v2',
    hint: 'Cranes vs Waves',
  },
  TWO_PLAYER: {
    id: 'TWO_PLAYER',
    label: '2P Local',
    shortLabel: '2P',
    playersTag: '2P',
    hint: 'Pass & play',
  },
  ONLINE_1V1: {
    id: 'ONLINE_1V1',
    label: 'Online 1v1',
    shortLabel: 'Online',
    playersTag: '1v1',
    hint: 'Live courtyard duel',
  },
};

/** Standard local/offline modes in Home/Play/QuickMatch selectors */
export const LOCAL_PLAY_MODE_ORDER: Array<Exclude<PlayMode, 'ONLINE_1V1'>> = [
  'VS_BOT',
  'SOLO',
  'TEAM_2V2',
  'TWO_PLAYER',
];

export const QUICK_MATCH_MODE_ORDER: Array<Exclude<PlayMode, 'ONLINE_1V1'>> = [
  'SOLO',
  'VS_BOT',
  'TEAM_2V2',
  'TWO_PLAYER',
];

export function getPlayModeLabel(
  mode: PlayMode,
  variant: 'full' | 'short' = 'full'
): string {
  const spec = PLAY_MODE_LABELS[mode] ?? PLAY_MODE_LABELS.VS_BOT;
  return variant === 'short' ? spec.shortLabel : spec.label;
}

export interface DifficultyLabelSpec {
  id: Difficulty;
  label: string;
  shortDesc: string;
}

export const DIFFICULTY_SECTION_LABEL = 'Difficulty';

export const DIFFICULTY_LABELS: Record<Difficulty, DifficultyLabelSpec> = {
  EASY: {
    id: 'EASY',
    label: 'Easy',
    shortDesc: 'Full arc, calm gusts, steady balance & forgiving lines',
  },
  NORMAL: {
    id: 'NORMAL',
    label: 'Normal',
    shortDesc: 'Balanced traditional Ugandan Sonko court rules',
  },
  HARD: {
    id: 'HARD',
    label: 'Hard',
    shortDesc: 'Partial arc, brisk meter, tight lines, hop timer & scoop timing',
  },
  MASTER: {
    id: 'MASTER',
    label: 'Master',
    shortDesc: 'No landing ring, fast throw, fierce sway & tactical AI',
  },
};

export const DIFFICULTY_ORDER: Difficulty[] = ['EASY', 'NORMAL', 'HARD', 'MASTER'];

export function getDifficultyLabel(difficulty: Difficulty): string {
  return (DIFFICULTY_LABELS[difficulty] ?? DIFFICULTY_LABELS.NORMAL).label;
}

export function getDifficultyDescription(difficulty: Difficulty): string {
  return (DIFFICULTY_LABELS[difficulty] ?? DIFFICULTY_LABELS.NORMAL).shortDesc;
}

export interface CourtSizeLabelSpec {
  id: CourtSize;
  label: string;
  shortLabel: string;
  squaresLabel: string;
}

export const COURT_SIZE_SECTION_LABEL = 'Court Squares';

export const COURT_SIZE_LABELS: Record<CourtSize, CourtSizeLabelSpec> = {
  10: {
    id: 10,
    label: 'Classic 10',
    shortLabel: '10 Sq',
    squaresLabel: '10 Squares',
  },
  5: {
    id: 5,
    label: 'Quick 5',
    shortLabel: '5 Sq',
    squaresLabel: '5 Squares',
  },
};

export function getCourtSizeLabel(
  courtSize: CourtSize,
  variant: 'full' | 'short' | 'squares' = 'full'
): string {
  const spec = COURT_SIZE_LABELS[courtSize] ?? COURT_SIZE_LABELS[10];
  if (variant === 'short') return spec.shortLabel;
  if (variant === 'squares') return spec.squaresLabel;
  return spec.label;
}

import {
  normalizeVenueId,
  type ChallengeModifierId,
  type ChallengeModifiers,
  type CourtVenueInput,
  type Difficulty,
  type LandingPreviewMode,
  type WeatherCondition,
} from './types';

export type ScoopMode = 'instant' | 'timed_sweetspot';

export interface DifficultyProfile {
  id: Difficulty;
  label: string;
  shortDesc: string;
  /** Throwing meter speed in normalized power units per second */
  chargeSpeed: number;
  /** Multiplier applied when meter bounces back down toward 0 */
  chargeReverseMultiplier: number;
  /** Subtle harmonic oscillation added to meter speed (0 = steady linear) */
  chargeOscillationAmp: number;
  /** Visual landing aid mode */
  landingPreviewMode: LandingPreviewMode;
  /** Fraction (0..1) of flight arc beads displayed during aiming */
  previewArcFraction: number;
  /** Natural human release scatter on normal toss */
  throwScatter: number;
  /** Natural human release scatter on over-shoulder blind House toss */
  claimScatter: number;
  /** Crosswind multiplier */
  windScale: number;
  /** Minimum ambient wind magnitude even on dry clear yards */
  minWindMagnitude: number;
  /** Stone first-bounce slide multiplier */
  bounceSlideMultiplier: number;
  /** Random uneven-earth bounce deflection kick */
  bounceRandomKick: number;
  /** Chalk-line margin tolerance (larger = stricter safe interior) */
  lineTolerance: number;
  /** Base one-foot sway drift per second */
  balanceDriftBase: number;
  /** Additional sway drift scaled by progress through court squares */
  balanceDriftPerRound: number;
  /** Random direction flip frequency (flips/sec) */
  balanceFlipRate: number;
  /** Crosswind push factor while balancing on one foot */
  balanceWindFactor: number;
  /** |balanceSway| threshold beyond which balance points drain */
  balanceSafeThreshold: number;
  /** Drain rate per second when |sway| > balanceSafeThreshold */
  balanceDrainRate: number;
  /** Recovery rate per second when steady within threshold */
  balanceRecoveryRate: number;
  /** Balance restored when landing on a 2-foot square */
  twoFootBalanceReset: number;
  /** Balance restored per successful 1-foot hop */
  hopBalanceHeal: number;
  /** Horizontal counter-steer authority (A/D / stick) */
  balanceSteerSpeed: number;
  /** Per-step hop countdown in seconds, or null if untimed */
  hopTimeLimitSec: number | null;
  /** Grace seconds on a 1-foot tile before hesitation drift escalates */
  hesitationGraceSec: number;
  /** Multiplier applied to sway drift once hesitation grace expires */
  hesitationDriftMultiplier: number;
  /** Stone pickup mechanic */
  scoopMode: ScoopMode;
  /** Oscillation speed of timed scoop gauge (sweeps/sec) */
  scoopSweepSpeed: number;
  /** Width of sweet spot target on timed scoop (0..1) */
  scoopSweetWidth: number;
  /** AI bot targeting scatter on normal throws */
  botThrowErrorScale: number;
  /** AI bot wind-drift compensation factor (0..1) */
  botWindCompFactor: number;
  /** AI bot bounce-slide compensation factor (0..1) */
  botBounceCompFactor: number;
  /** AI bot strategic House selection skill (0..1) */
  botClaimStrategySkill: number;
  /** AI bot targeting scatter on blind House throws */
  botClaimErrorScale: number;
  /** Seconds between AI hops */
  botHopDelay: number;
  /** Probability an AI bot stumbles/steps on a line during a 1-foot hop */
  botHopFoulChance: number;
  /** Probability an AI bot nails a timed scoop check cleanly */
  botScoopSuccessChance: number;
  /** Cowrie reward multiplier for this difficulty */
  cowrieMultiplier: number;
}

export const DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  EASY: {
    id: 'EASY',
    label: 'Easy',
    shortDesc: 'Full arc, calm gusts, steady balance & forgiving lines',
    chargeSpeed: 0.42,
    chargeReverseMultiplier: 0.9,
    chargeOscillationAmp: 0,
    landingPreviewMode: 'full',
    previewArcFraction: 1.0,
    throwScatter: 0.002,
    claimScatter: 0.024,
    windScale: 0.55,
    minWindMagnitude: 0,
    bounceSlideMultiplier: 0.72,
    bounceRandomKick: 0,
    lineTolerance: 0.01,
    balanceDriftBase: 0.18,
    balanceDriftPerRound: 0.22,
    balanceFlipRate: 0.95,
    balanceWindFactor: 0.65,
    balanceSafeThreshold: 0.74,
    balanceDrainRate: 22,
    balanceRecoveryRate: 14,
    twoFootBalanceReset: 100,
    hopBalanceHeal: 18,
    balanceSteerSpeed: 1.85,
    hopTimeLimitSec: null,
    hesitationGraceSec: 3.0,
    hesitationDriftMultiplier: 1.0,
    scoopMode: 'instant',
    scoopSweepSpeed: 1.0,
    scoopSweetWidth: 0.45,
    botThrowErrorScale: 0.078,
    botWindCompFactor: 0.2,
    botBounceCompFactor: 0.1,
    botClaimStrategySkill: 0.15,
    botClaimErrorScale: 0.095,
    botHopDelay: 0.44,
    botHopFoulChance: 0.045,
    botScoopSuccessChance: 0.88,
    cowrieMultiplier: 1.0,
  },
  NORMAL: {
    id: 'NORMAL',
    label: 'Normal',
    shortDesc: 'Balanced traditional Ugandan Sonko court rules',
    chargeSpeed: 0.58,
    chargeReverseMultiplier: 1.0,
    chargeOscillationAmp: 0.04,
    landingPreviewMode: 'full',
    previewArcFraction: 1.0,
    throwScatter: 0.005,
    claimScatter: 0.038,
    windScale: 1.0,
    minWindMagnitude: 0,
    bounceSlideMultiplier: 1.0,
    bounceRandomKick: 0.004,
    lineTolerance: 0.016,
    balanceDriftBase: 0.28,
    balanceDriftPerRound: 0.34,
    balanceFlipRate: 1.4,
    balanceWindFactor: 1.1,
    balanceSafeThreshold: 0.65,
    balanceDrainRate: 32,
    balanceRecoveryRate: 10,
    twoFootBalanceReset: 100,
    hopBalanceHeal: 14,
    balanceSteerSpeed: 1.65,
    hopTimeLimitSec: null,
    hesitationGraceSec: 2.2,
    hesitationDriftMultiplier: 1.2,
    scoopMode: 'instant',
    scoopSweepSpeed: 1.15,
    scoopSweetWidth: 0.4,
    botThrowErrorScale: 0.038,
    botWindCompFactor: 0.55,
    botBounceCompFactor: 0.45,
    botClaimStrategySkill: 0.55,
    botClaimErrorScale: 0.055,
    botHopDelay: 0.36,
    botHopFoulChance: 0.015,
    botScoopSuccessChance: 0.94,
    cowrieMultiplier: 1.25,
  },
  HARD: {
    id: 'HARD',
    label: 'Hard',
    shortDesc: 'Partial arc, brisk meter, tight lines, hop timer & scoop timing',
    chargeSpeed: 0.82,
    chargeReverseMultiplier: 1.18,
    chargeOscillationAmp: 0.16,
    landingPreviewMode: 'partial',
    previewArcFraction: 0.45,
    throwScatter: 0.01,
    claimScatter: 0.048,
    windScale: 1.38,
    minWindMagnitude: 0.014,
    bounceSlideMultiplier: 1.32,
    bounceRandomKick: 0.014,
    lineTolerance: 0.022,
    balanceDriftBase: 0.42,
    balanceDriftPerRound: 0.48,
    balanceFlipRate: 2.05,
    balanceWindFactor: 1.6,
    balanceSafeThreshold: 0.54,
    balanceDrainRate: 44,
    balanceRecoveryRate: 6.5,
    twoFootBalanceReset: 90,
    hopBalanceHeal: 9,
    balanceSteerSpeed: 1.48,
    hopTimeLimitSec: 3.6,
    hesitationGraceSec: 1.1,
    hesitationDriftMultiplier: 1.65,
    scoopMode: 'timed_sweetspot',
    scoopSweepSpeed: 1.42,
    scoopSweetWidth: 0.34,
    botThrowErrorScale: 0.019,
    botWindCompFactor: 0.86,
    botBounceCompFactor: 0.8,
    botClaimStrategySkill: 0.85,
    botClaimErrorScale: 0.028,
    botHopDelay: 0.3,
    botHopFoulChance: 0.004,
    botScoopSuccessChance: 0.97,
    cowrieMultiplier: 1.5,
  },
  MASTER: {
    id: 'MASTER',
    label: 'Master',
    shortDesc: 'No landing ring, fast oscillating throw, fierce sway & tactical AI',
    chargeSpeed: 1.1,
    chargeReverseMultiplier: 1.34,
    chargeOscillationAmp: 0.28,
    landingPreviewMode: 'none',
    previewArcFraction: 0.16,
    throwScatter: 0.015,
    claimScatter: 0.058,
    windScale: 1.72,
    minWindMagnitude: 0.026,
    bounceSlideMultiplier: 1.62,
    bounceRandomKick: 0.024,
    lineTolerance: 0.028,
    balanceDriftBase: 0.56,
    balanceDriftPerRound: 0.62,
    balanceFlipRate: 2.75,
    balanceWindFactor: 2.1,
    balanceSafeThreshold: 0.44,
    balanceDrainRate: 56,
    balanceRecoveryRate: 3.5,
    twoFootBalanceReset: 78,
    hopBalanceHeal: 5,
    balanceSteerSpeed: 1.35,
    hopTimeLimitSec: 2.25,
    hesitationGraceSec: 0.6,
    hesitationDriftMultiplier: 2.15,
    scoopMode: 'timed_sweetspot',
    scoopSweepSpeed: 1.92,
    scoopSweetWidth: 0.23,
    botThrowErrorScale: 0.009,
    botWindCompFactor: 0.97,
    botBounceCompFactor: 0.94,
    botClaimStrategySkill: 1.0,
    botClaimErrorScale: 0.015,
    botHopDelay: 0.25,
    botHopFoulChance: 0,
    botScoopSuccessChance: 0.99,
    cowrieMultiplier: 2.0,
  },
};

export interface ChallengeModifierSpec {
  id: ChallengeModifierId;
  label: string;
  shortLabel: string;
  description: string;
  cowrieBonusPct: number;
}

export const CHALLENGE_MODIFIER_ORDER: ChallengeModifierId[] = [
  'no_reticle',
  'three_lives',
  'strong_winds',
  'strict_chalk',
  'unstable_balance',
  'timed_hopping',
  'difficult_scoop',
  'storm_night',
];

export const CHALLENGE_MODIFIER_SPECS: Record<ChallengeModifierId, ChallengeModifierSpec> = {
  no_reticle: {
    id: 'no_reticle',
    label: 'No Landing Reticle',
    shortLabel: 'No Reticle',
    description: 'Hides the trajectory beads and landing ring completely — aim purely by feel.',
    cowrieBonusPct: 12,
  },
  three_lives: {
    id: 'three_lives',
    label: 'Three Lives',
    shortLabel: '3 Lives',
    description: 'Start with 3 hearts. Committing 3 fouls loses the match.',
    cowrieBonusPct: 12,
  },
  strong_winds: {
    id: 'strong_winds',
    label: 'Strong Winds',
    shortLabel: 'High Wind',
    description: 'Fierce crosswinds push airborne throws and destabilize one-foot stance.',
    cowrieBonusPct: 10,
  },
  strict_chalk: {
    id: 'strict_chalk',
    label: 'Strict Chalk Lines',
    shortLabel: 'Strict Lines',
    description: 'Zero slack near chalk edges — stones must land cleanly inside the square.',
    cowrieBonusPct: 12,
  },
  unstable_balance: {
    id: 'unstable_balance',
    label: 'Unstable Balance',
    shortLabel: 'Unstable',
    description: 'Sharper sway gusts, faster stamina drain, and slower balance recovery.',
    cowrieBonusPct: 12,
  },
  timed_hopping: {
    id: 'timed_hopping',
    label: 'Timed Hopping',
    shortLabel: 'Timed Hops',
    description: 'Hop to each square before the rhythm timer runs out or forfeit the turn.',
    cowrieBonusPct: 12,
  },
  difficult_scoop: {
    id: 'difficult_scoop',
    label: 'Difficult Stone Scoop',
    shortLabel: 'Timed Scoop',
    description: 'Scooping the stone requires hitting a moving green timing zone.',
    cowrieBonusPct: 10,
  },
  storm_night: {
    id: 'storm_night',
    label: 'Storm and Night',
    shortLabel: 'Storm Night',
    description: 'Locks the match to dark lantern light under heavy rain, puddles, and gusts.',
    cowrieBonusPct: 15,
  },
};

export const DEFAULT_CHALLENGE_MODIFIERS: ChallengeModifiers = {
  no_reticle: false,
  three_lives: false,
  strong_winds: false,
  strict_chalk: false,
  unstable_balance: false,
  timed_hopping: false,
  difficult_scoop: false,
  storm_night: false,
};

export function createDefaultModifiers(): ChallengeModifiers {
  return { ...DEFAULT_CHALLENGE_MODIFIERS };
}

export function sanitizeDifficulty(raw: unknown): Difficulty {
  if (raw === 'EASY' || raw === 'NORMAL' || raw === 'HARD' || raw === 'MASTER') {
    return raw;
  }
  return 'NORMAL';
}

export function sanitizeChallengeModifiers(raw: unknown): ChallengeModifiers {
  const out = createDefaultModifiers();
  if (!raw || typeof raw !== 'object') return out;
  const obj = raw as Record<string, unknown>;
  for (const id of CHALLENGE_MODIFIER_ORDER) {
    out[id] = Boolean(obj[id]);
  }
  return out;
}

export function countActiveModifiers(mods: ChallengeModifiers): number {
  let count = 0;
  for (const id of CHALLENGE_MODIFIER_ORDER) {
    if (mods[id]) count += 1;
  }
  return count;
}

export function getActiveModifierSpecs(mods: ChallengeModifiers): ChallengeModifierSpec[] {
  return CHALLENGE_MODIFIER_ORDER.filter((id) => mods[id]).map(
    (id) => CHALLENGE_MODIFIER_SPECS[id]
  );
}

export interface EffectiveGameplayRules extends DifficultyProfile {
  modifiers: ChallengeModifiers;
  livesEnabled: boolean;
  maxLives: number;
  forceNight: boolean;
  forcedWeather: WeatherCondition | null;
  activeModifierCount: number;
  modifierBonusMultiplier: number;
}

export function resolveEffectiveGameplayRules(
  difficulty: Difficulty,
  modifiers: Partial<ChallengeModifiers> | undefined,
  venue: CourtVenueInput = 'kampala_murram'
): EffectiveGameplayRules {
  const cleanDiff = sanitizeDifficulty(difficulty);
  const canonicalVenue = normalizeVenueId(venue);
  const mods = sanitizeChallengeModifiers(modifiers);
  const base = DIFFICULTY_PROFILES[cleanDiff];

  // Venue chalk adjustment: Ndere night festival court already has tighter margins
  let lineTolerance = base.lineTolerance + (canonicalVenue === 'ndere_night' ? 0.003 : 0);

  let landingPreviewMode = base.landingPreviewMode;
  let previewArcFraction = base.previewArcFraction;
  let windScale = base.windScale;
  let minWindMagnitude = base.minWindMagnitude;
  let bounceSlideMultiplier = base.bounceSlideMultiplier;
  let balanceDriftBase = base.balanceDriftBase;
  let balanceDriftPerRound = base.balanceDriftPerRound;
  let balanceFlipRate = base.balanceFlipRate;
  let balanceWindFactor = base.balanceWindFactor;
  let balanceSafeThreshold = base.balanceSafeThreshold;
  let balanceDrainRate = base.balanceDrainRate;
  let balanceRecoveryRate = base.balanceRecoveryRate;
  let twoFootBalanceReset = base.twoFootBalanceReset;
  let hopBalanceHeal = base.hopBalanceHeal;
  let hopTimeLimitSec = base.hopTimeLimitSec;
  let scoopMode = base.scoopMode;
  let scoopSweepSpeed = base.scoopSweepSpeed;
  let scoopSweetWidth = base.scoopSweetWidth;

  let livesEnabled = false;
  let maxLives = 0;
  let forceNight = false;
  let forcedWeather: WeatherCondition | null = null;

  if (mods.no_reticle) {
    landingPreviewMode = 'none';
    previewArcFraction = 0;
  }

  if (mods.three_lives) {
    livesEnabled = true;
    maxLives = 3;
  }

  if (mods.strong_winds) {
    windScale *= 1.65;
    minWindMagnitude = Math.max(minWindMagnitude, 0.042);
    balanceWindFactor *= 1.35;
  }

  if (mods.strict_chalk) {
    lineTolerance += 0.012;
  }

  if (mods.unstable_balance) {
    balanceDriftBase *= 1.45;
    balanceDriftPerRound *= 1.35;
    balanceFlipRate *= 1.28;
    balanceDrainRate *= 1.35;
    balanceRecoveryRate *= 0.6;
    balanceSafeThreshold = Math.max(0.34, balanceSafeThreshold - 0.1);
    twoFootBalanceReset = Math.min(twoFootBalanceReset, 85);
    hopBalanceHeal = Math.max(3, Math.round(hopBalanceHeal * 0.65));
  }

  if (mods.timed_hopping) {
    hopTimeLimitSec =
      hopTimeLimitSec === null ? 2.4 : Math.max(1.55, Number((hopTimeLimitSec * 0.72).toFixed(2)));
  }

  if (mods.difficult_scoop) {
    scoopMode = 'timed_sweetspot';
    scoopSweepSpeed = Math.max(1.55, scoopSweepSpeed * 1.22);
    scoopSweetWidth = Math.max(0.18, scoopSweetWidth * 0.72);
  }

  if (mods.storm_night) {
    forceNight = true;
    forcedWeather = 'storm_shower';
    windScale *= 1.15;
    minWindMagnitude = Math.max(minWindMagnitude, 0.032);
    bounceSlideMultiplier *= 1.12;
  }

  // Clamp chalk line tolerance safely below half a single square width (~0.10)
  lineTolerance = Math.min(0.044, Math.max(0.008, Number(lineTolerance.toFixed(4))));

  const activeSpecs = getActiveModifierSpecs(mods);
  const bonusPct = activeSpecs.reduce((sum, spec) => sum + spec.cowrieBonusPct, 0);
  const modifierBonusMultiplier = Number((1 + Math.min(1.0, bonusPct / 100)).toFixed(2));

  return {
    ...base,
    modifiers: mods,
    landingPreviewMode,
    previewArcFraction,
    windScale,
    minWindMagnitude,
    bounceSlideMultiplier,
    lineTolerance,
    balanceDriftBase,
    balanceDriftPerRound,
    balanceFlipRate,
    balanceWindFactor,
    balanceSafeThreshold,
    balanceDrainRate,
    balanceRecoveryRate,
    twoFootBalanceReset,
    hopBalanceHeal,
    hopTimeLimitSec,
    scoopMode,
    scoopSweepSpeed,
    scoopSweetWidth,
    livesEnabled,
    maxLives,
    forceNight,
    forcedWeather,
    activeModifierCount: activeSpecs.length,
    modifierBonusMultiplier,
  };
}

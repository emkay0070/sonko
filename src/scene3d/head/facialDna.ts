import * as THREE from 'three';
import {
  FACIAL_IDENTITY_MORPH_NAMES,
  FacialDNA,
  FacialIdentityDNA,
  NEUTRAL_FACIAL_IDENTITY,
} from './headTypes';

export const NEUTRAL_FACIAL_DNA: FacialDNA = {
  faceHeight: 0,
  faceWidth: 0,
  foreheadHeight: 0,
  foreheadSlope: 0,
  templeFullness: 0,
  headDepth: 0,
  jawWidth: 0,
  jawAngle: 0,
  chinWidth: 0,
  chinProjection: 0,
  chinCleft: 0,
  cheekboneProminence: 0,
  cheekFullness: 0,
  eyeSize: 0,
  eyeHeightRatio: 0,
  eyeSpacing: 0,
  eyeDepth: 0,
  eyeTilt: 0,
  upperLidFullness: 0,
  browHeight: 0,
  browArch: 0,
  browThickness: 0,
  noseLength: 0,
  noseBridgeWidth: 0,
  noseBridgeHeight: 0,
  noseTipProjection: 0,
  noseTipTilt: 0,
  nostrilWidth: 0,
  mouthWidth: 0,
  upperLipFullness: 0,
  lowerLipFullness: 0,
  lipProjection: 0,
  cupidsBow: 0,
  mouthHeight: 0,
  earScale: 0,
  earFlare: 0,
  undertoneWarmth: 0.5,
  freckleDensity: 0,
  cheekFlush: 0.45,
  lipPigmentDepth: 0.35,
  hairlineShape: 0.5,
};

/**
 * Distinct, anatomically calibrated FacialDNA defaults for Sonko's 5 archetypes.
 * The 'reference' profile matches the soft child portrait target while maintaining
 * a calm, relaxed neutral expression.
 */
export const DEFAULT_SLOT_FACIAL_DNA: Record<string, FacialDNA> = {
  reference: {
    ...NEUTRAL_FACIAL_DNA,
    faceHeight: -0.04,
    faceWidth: 0.04,
    foreheadHeight: 0.06,
    foreheadSlope: 0.08,
    templeFullness: 0.05,
    headDepth: 0.04,
    jawWidth: -0.10,
    jawAngle: -0.14,
    chinWidth: -0.12,
    chinProjection: 0.06,
    chinCleft: 0,
    cheekboneProminence: 0.14,
    cheekFullness: 0.18,
    eyeSize: 0.18,
    eyeHeightRatio: 0.12,
    eyeSpacing: 0.06,
    eyeDepth: 0.06,
    eyeTilt: 0.14,
    upperLidFullness: 0.12,
    browHeight: 0.08,
    browArch: 0.16,
    browThickness: 0.06,
    noseLength: -0.08,
    noseBridgeWidth: 0.08,
    noseBridgeHeight: -0.04,
    noseTipProjection: 0.06,
    noseTipTilt: 0.12,
    nostrilWidth: 0.10,
    mouthWidth: 0.04,
    upperLipFullness: 0.16,
    lowerLipFullness: 0.24,
    lipProjection: 0.10,
    cupidsBow: 0.18,
    mouthHeight: 0.02,
    earScale: 0.0,
    earFlare: 0.05,
    undertoneWarmth: 0.58,
    freckleDensity: 0.85,
    cheekFlush: 0.55,
    lipPigmentDepth: 0.42,
    hairlineShape: 0.55,
  },
  kato: {
    ...NEUTRAL_FACIAL_DNA,
    faceHeight: 0.10,
    faceWidth: 0.12,
    foreheadHeight: 0.08,
    foreheadSlope: 0.04,
    templeFullness: 0.10,
    headDepth: 0.12,
    jawWidth: 0.22,
    jawAngle: 0.26,
    chinWidth: 0.18,
    chinProjection: 0.14,
    cheekboneProminence: 0.22,
    cheekFullness: -0.05,
    eyeSize: 0.02,
    eyeHeightRatio: -0.06,
    eyeSpacing: 0.05,
    eyeDepth: 0.14,
    eyeTilt: 0.04,
    browHeight: -0.10,
    browArch: -0.08,
    browThickness: 0.24,
    noseLength: 0.12,
    noseBridgeWidth: 0.18,
    noseBridgeHeight: 0.10,
    noseTipProjection: 0.14,
    nostrilWidth: 0.22,
    mouthWidth: 0.12,
    upperLipFullness: 0.18,
    lowerLipFullness: 0.20,
    lipProjection: 0.12,
    cupidsBow: 0.06,
    earScale: 0.06,
    earFlare: 0.08,
    undertoneWarmth: 0.52,
    freckleDensity: 0.0,
    cheekFlush: 0.38,
    lipPigmentDepth: 0.36,
    hairlineShape: 0.42,
  },
  namukasa: {
    ...NEUTRAL_FACIAL_DNA,
    faceHeight: 0.02,
    faceWidth: -0.08,
    foreheadHeight: 0.10,
    foreheadSlope: 0.12,
    jawWidth: -0.22,
    jawAngle: -0.20,
    chinWidth: -0.20,
    chinProjection: 0.04,
    cheekboneProminence: 0.30,
    cheekFullness: 0.12,
    eyeSize: 0.20,
    eyeHeightRatio: 0.16,
    eyeSpacing: 0.08,
    eyeTilt: 0.22,
    upperLidFullness: 0.16,
    browHeight: 0.14,
    browArch: 0.28,
    browThickness: -0.12,
    noseLength: -0.04,
    noseBridgeWidth: -0.10,
    noseBridgeHeight: 0.06,
    noseTipProjection: 0.08,
    noseTipTilt: 0.14,
    nostrilWidth: -0.04,
    mouthWidth: -0.06,
    upperLipFullness: 0.22,
    lowerLipFullness: 0.28,
    lipProjection: 0.14,
    cupidsBow: 0.28,
    earScale: -0.08,
    earFlare: -0.06,
    undertoneWarmth: 0.56,
    freckleDensity: 0.0,
    cheekFlush: 0.52,
    lipPigmentDepth: 0.48,
    hairlineShape: 0.65,
  },
  auma: {
    ...NEUTRAL_FACIAL_DNA,
    faceHeight: -0.10,
    faceWidth: 0.14,
    foreheadHeight: 0.14,
    foreheadSlope: 0.16,
    templeFullness: 0.12,
    jawWidth: -0.12,
    jawAngle: -0.18,
    chinWidth: -0.14,
    chinProjection: -0.06,
    cheekboneProminence: 0.18,
    cheekFullness: 0.34,
    eyeSize: 0.26,
    eyeHeightRatio: 0.20,
    eyeSpacing: 0.16,
    eyeDepth: -0.08,
    eyeTilt: 0.12,
    upperLidFullness: 0.18,
    browHeight: 0.16,
    browArch: 0.18,
    browThickness: -0.08,
    noseLength: -0.16,
    noseBridgeWidth: 0.06,
    noseBridgeHeight: -0.14,
    noseTipProjection: -0.04,
    noseTipTilt: 0.18,
    nostrilWidth: 0.14,
    mouthWidth: -0.04,
    upperLipFullness: 0.20,
    lowerLipFullness: 0.26,
    lipProjection: 0.08,
    cupidsBow: 0.22,
    mouthHeight: 0.06,
    earScale: -0.06,
    earFlare: 0.04,
    undertoneWarmth: 0.42,
    freckleDensity: 0.0,
    cheekFlush: 0.48,
    lipPigmentDepth: 0.38,
    hairlineShape: 0.60,
  },
  ssemakula: {
    ...NEUTRAL_FACIAL_DNA,
    faceHeight: 0.14,
    faceWidth: 0.20,
    foreheadHeight: -0.06,
    foreheadSlope: -0.08,
    templeFullness: 0.14,
    headDepth: 0.16,
    jawWidth: 0.34,
    jawAngle: 0.30,
    chinWidth: 0.26,
    chinProjection: 0.18,
    chinCleft: 0.18,
    cheekboneProminence: 0.24,
    cheekFullness: 0.04,
    eyeSize: -0.06,
    eyeHeightRatio: -0.12,
    eyeSpacing: -0.08,
    eyeDepth: 0.18,
    eyeTilt: -0.04,
    browHeight: -0.14,
    browArch: -0.12,
    browThickness: 0.28,
    noseLength: 0.10,
    noseBridgeWidth: 0.26,
    noseBridgeHeight: 0.04,
    noseTipProjection: 0.12,
    noseTipTilt: -0.06,
    nostrilWidth: 0.32,
    mouthWidth: 0.18,
    upperLipFullness: 0.24,
    lowerLipFullness: 0.26,
    lipProjection: 0.16,
    cupidsBow: 0.08,
    mouthHeight: -0.06,
    earScale: 0.08,
    earFlare: 0.12,
    undertoneWarmth: 0.38,
    freckleDensity: 0.0,
    cheekFlush: 0.34,
    lipPigmentDepth: 0.32,
    hairlineShape: 0.40,
  },
};

export const DEFAULT_SLOT_FACIAL_IDENTITIES: Record<string, FacialIdentityDNA> = {
  reference: { ...NEUTRAL_FACIAL_IDENTITY },
  kato: {
    ...NEUTRAL_FACIAL_IDENTITY,
    id_jawWidth: 0.22,
    id_cheekbone: 0.18,
    id_noseWidth: 0.18,
    id_foreheadHeight: 0.08,
  },
  namukasa: {
    ...NEUTRAL_FACIAL_IDENTITY,
    id_eyeSize: 0.2,
    id_eyeTilt: 0.22,
    id_cheekbone: 0.28,
    id_jawWidth: -0.22,
    id_lipFullness: 0.22,
  },
  auma: {
    ...NEUTRAL_FACIAL_IDENTITY,
    id_eyeSize: 0.26,
    id_eyeSpacing: 0.16,
    id_faceLength: -0.1,
    id_lipFullness: 0.2,
  },
  ssemakula: {
    ...NEUTRAL_FACIAL_IDENTITY,
    id_jawWidth: 0.34,
    id_chinShape: 0.26,
    id_noseWidth: 0.32,
    id_mouthWidth: 0.18,
    id_faceLength: 0.14,
  },
};

function hashSeed(seed: string | number): number {
  const s = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function createSeededRng(seed: string | number): () => number {
  let state = hashSeed(seed);
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 1000000) / 1000000;
  };
}

/**
 * Generates an approximately Gaussian sample in [-1, 1] using Irwin-Hall averaging
 * so extreme edge phenotypes occur naturally but rarely.
 */
function sampleCentered(rng: () => number, spread = 0.72): number {
  const u = (rng() + rng() + rng()) / 3;
  return THREE.MathUtils.clamp((u * 2 - 1) * (1.25 * spread), -1, 1);
}

/**
 * Enforces anatomical covariance & safety guardrails so no combination of
 * random parameters produces self-intersecting orbits, collapsed nostrils,
 * or detached oral corners.
 */
export function clampCoherentFacialDNA(raw: FacialDNA): FacialDNA {
  const c = (v: number, lo = -0.85, hi = 0.85) => THREE.MathUtils.clamp(v, lo, hi);

  const faceHeight = c(raw.faceHeight, -0.7, 0.75);
  const faceWidth = c(raw.faceWidth, -0.68, 0.72);
  const eyeSpacing = c(raw.eyeSpacing, -0.58, 0.65);

  // Eye size cannot exceed what orbital width/spacing comfortably accommodates
  const maxEyeBySpacing = 0.68 - Math.max(0, -eyeSpacing) * 0.32;
  const eyeSize = c(raw.eyeSize, -0.62, maxEyeBySpacing);

  // Jaw width tracks within natural proportion of face width
  const jawMin = Math.max(-0.72, faceWidth - 0.58);
  const jawMax = Math.min(0.76, faceWidth + 0.58);
  const jawWidth = THREE.MathUtils.clamp(raw.jawWidth, jawMin, jawMax);

  // Nostril width bounded relative to intercanthal spacing
  const nostrilMax = Math.min(0.8, 0.56 + eyeSpacing * 0.36);
  const nostrilWidth = THREE.MathUtils.clamp(raw.nostrilWidth, -0.58, nostrilMax);

  // Mouth width bounded between nostril width and jaw width
  const mouthMin = Math.max(-0.56, nostrilWidth * 0.35 - 0.35);
  const mouthMax = Math.min(0.74, 0.52 + jawWidth * 0.3);
  const mouthWidth = THREE.MathUtils.clamp(raw.mouthWidth, mouthMin, mouthMax);

  // Mouth height & nose length cannot collide
  const noseLength = c(raw.noseLength, -0.65, 0.68);
  const mouthHeight = THREE.MathUtils.clamp(
    raw.mouthHeight,
    -0.55,
    Math.min(0.55, 0.5 - noseLength * 0.28)
  );

  return {
    faceHeight,
    faceWidth,
    foreheadHeight: c(raw.foreheadHeight, -0.65, 0.75),
    foreheadSlope: c(raw.foreheadSlope, -0.6, 0.65),
    templeFullness: c(raw.templeFullness, -0.55, 0.65),
    headDepth: c(raw.headDepth, -0.6, 0.65),
    jawWidth,
    jawAngle: c(raw.jawAngle, -0.68, 0.72),
    chinWidth: THREE.MathUtils.clamp(raw.chinWidth, -0.65, Math.min(0.72, jawWidth + 0.45)),
    chinProjection: c(raw.chinProjection, -0.6, 0.72),
    chinCleft: c(raw.chinCleft, 0, 0.85),
    cheekboneProminence: c(raw.cheekboneProminence, -0.55, 0.78),
    cheekFullness: c(raw.cheekFullness, -0.55, 0.72),
    eyeSize,
    eyeHeightRatio: c(raw.eyeHeightRatio, -0.62, 0.68),
    eyeSpacing,
    eyeDepth: c(raw.eyeDepth, -0.55, 0.65),
    eyeTilt: c(raw.eyeTilt, -0.65, 0.72),
    upperLidFullness: c(raw.upperLidFullness, -0.5, 0.7),
    browHeight: c(raw.browHeight, -0.55, 0.65),
    browArch: c(raw.browArch, -0.6, 0.72),
    browThickness: c(raw.browThickness, -0.55, 0.75),
    noseLength,
    noseBridgeWidth: c(raw.noseBridgeWidth, -0.55, 0.7),
    noseBridgeHeight: c(raw.noseBridgeHeight, -0.6, 0.72),
    noseTipProjection: c(raw.noseTipProjection, -0.55, 0.72),
    noseTipTilt: c(raw.noseTipTilt, -0.55, 0.68),
    nostrilWidth,
    mouthWidth,
    upperLipFullness: c(raw.upperLipFullness, -0.45, 0.78),
    lowerLipFullness: c(raw.lowerLipFullness, -0.45, 0.8),
    lipProjection: c(raw.lipProjection, -0.45, 0.65),
    cupidsBow: c(raw.cupidsBow, -0.5, 0.78),
    mouthHeight,
    earScale: c(raw.earScale, -0.5, 0.55),
    earFlare: c(raw.earFlare, -0.45, 0.65),
    undertoneWarmth: THREE.MathUtils.clamp(raw.undertoneWarmth, 0.05, 0.95),
    freckleDensity: THREE.MathUtils.clamp(raw.freckleDensity, 0, 1),
    cheekFlush: THREE.MathUtils.clamp(raw.cheekFlush, 0.1, 0.85),
    lipPigmentDepth: THREE.MathUtils.clamp(raw.lipPigmentDepth, 0.1, 0.85),
    hairlineShape: THREE.MathUtils.clamp(raw.hairlineShape, 0, 1),
  };
}

/**
 * Generates an anatomically coherent FacialDNA from any numeric or string seed.
 * Coupled latent structural factors drive natural facial harmony across billions of combinations.
 */
export function generateFacialDnaFromSeed(seed: string | number): FacialDNA {
  const rng = createSeededRng(seed);

  // Coupled craniofacial structural latent modes
  const broadFactor = sampleCentered(rng, 0.65);
  const gracileFactor = sampleCentered(rng, 0.65);
  const softYouthFactor = sampleCentered(rng, 0.55);

  const faceWidth = broadFactor * 0.45 + sampleCentered(rng, 0.55) * 0.55;
  const faceHeight = -gracileFactor * 0.25 + sampleCentered(rng, 0.7) * 0.75;
  const jawWidth = faceWidth * 0.55 + broadFactor * 0.25 + sampleCentered(rng, 0.6);

  return clampCoherentFacialDNA({
    faceHeight,
    faceWidth,
    foreheadHeight: sampleCentered(rng, 0.72),
    foreheadSlope: sampleCentered(rng, 0.62) + softYouthFactor * 0.2,
    templeFullness: faceWidth * 0.35 + sampleCentered(rng, 0.55),
    headDepth: sampleCentered(rng, 0.62),
    jawWidth,
    jawAngle: jawWidth * 0.45 + sampleCentered(rng, 0.65),
    chinWidth: jawWidth * 0.5 + sampleCentered(rng, 0.58),
    chinProjection: sampleCentered(rng, 0.68),
    chinCleft: rng() < 0.18 ? rng() * 0.75 : 0,
    cheekboneProminence: gracileFactor * 0.2 + sampleCentered(rng, 0.7),
    cheekFullness: softYouthFactor * 0.35 + sampleCentered(rng, 0.62),
    eyeSize: softYouthFactor * 0.25 + sampleCentered(rng, 0.72),
    eyeHeightRatio: sampleCentered(rng, 0.65),
    eyeSpacing: faceWidth * 0.3 + sampleCentered(rng, 0.65),
    eyeDepth: sampleCentered(rng, 0.6),
    eyeTilt: sampleCentered(rng, 0.68),
    upperLidFullness: sampleCentered(rng, 0.65),
    browHeight: sampleCentered(rng, 0.62),
    browArch: sampleCentered(rng, 0.68),
    browThickness: -softYouthFactor * 0.18 + sampleCentered(rng, 0.68),
    noseLength: faceHeight * 0.35 + sampleCentered(rng, 0.62),
    noseBridgeWidth: broadFactor * 0.3 + sampleCentered(rng, 0.62),
    noseBridgeHeight: sampleCentered(rng, 0.68),
    noseTipProjection: sampleCentered(rng, 0.66),
    noseTipTilt: sampleCentered(rng, 0.62),
    nostrilWidth: broadFactor * 0.38 + sampleCentered(rng, 0.66),
    mouthWidth: broadFactor * 0.28 + sampleCentered(rng, 0.65),
    upperLipFullness: sampleCentered(rng, 0.65) + 0.08,
    lowerLipFullness: sampleCentered(rng, 0.65) + 0.12,
    lipProjection: sampleCentered(rng, 0.6),
    cupidsBow: sampleCentered(rng, 0.68),
    mouthHeight: -faceHeight * 0.15 + sampleCentered(rng, 0.55),
    earScale: sampleCentered(rng, 0.5),
    earFlare: sampleCentered(rng, 0.52),
    undertoneWarmth: 0.2 + rng() * 0.65,
    freckleDensity: rng() < 0.22 ? 0.25 + rng() * 0.65 : 0,
    cheekFlush: 0.25 + rng() * 0.5,
    lipPigmentDepth: 0.2 + rng() * 0.5,
    hairlineShape: rng(),
  });
}

export function generateFacialIdentityFromSeed(seed: string | number): FacialIdentityDNA {
  const dna = generateFacialDnaFromSeed(seed);
  return {
    id_eyeSize: dna.eyeSize,
    id_eyeSpacing: dna.eyeSpacing,
    id_eyeTilt: dna.eyeTilt,
    id_noseWidth: dna.nostrilWidth,
    id_noseBridge: dna.noseBridgeHeight,
    id_noseTip: dna.noseTipProjection,
    id_lipFullness: (dna.upperLipFullness + dna.lowerLipFullness) * 0.5,
    id_mouthWidth: dna.mouthWidth,
    id_cheekbone: dna.cheekboneProminence,
    id_jawWidth: dna.jawWidth,
    id_chinShape: dna.chinWidth,
    id_foreheadHeight: dna.foreheadHeight,
    id_faceLength: dna.faceHeight,
  };
}

function legacyOverrideToDnaPatch(legacy: Partial<FacialIdentityDNA>): Partial<FacialDNA> {
  const patch: Partial<FacialDNA> = {};
  if (legacy.id_eyeSize !== undefined) patch.eyeSize = legacy.id_eyeSize;
  if (legacy.id_eyeSpacing !== undefined) patch.eyeSpacing = legacy.id_eyeSpacing;
  if (legacy.id_eyeTilt !== undefined) patch.eyeTilt = legacy.id_eyeTilt;
  if (legacy.id_noseWidth !== undefined) patch.nostrilWidth = legacy.id_noseWidth;
  if (legacy.id_noseBridge !== undefined) patch.noseBridgeHeight = legacy.id_noseBridge;
  if (legacy.id_noseTip !== undefined) patch.noseTipProjection = legacy.id_noseTip;
  if (legacy.id_lipFullness !== undefined) {
    patch.upperLipFullness = legacy.id_lipFullness;
    patch.lowerLipFullness = legacy.id_lipFullness;
  }
  if (legacy.id_mouthWidth !== undefined) patch.mouthWidth = legacy.id_mouthWidth;
  if (legacy.id_cheekbone !== undefined) patch.cheekboneProminence = legacy.id_cheekbone;
  if (legacy.id_jawWidth !== undefined) patch.jawWidth = legacy.id_jawWidth;
  if (legacy.id_chinShape !== undefined) patch.chinWidth = legacy.id_chinShape;
  if (legacy.id_foreheadHeight !== undefined) patch.foreheadHeight = legacy.id_foreheadHeight;
  if (legacy.id_faceLength !== undefined) patch.faceHeight = legacy.id_faceLength;
  return patch;
}

export function resolveFacialDNA(
  slot: string,
  override?: Partial<FacialDNA> | Partial<FacialIdentityDNA> | string | number,
  frecklesOverride?: boolean
): FacialDNA {
  let base: FacialDNA;
  if (typeof override === 'string' || typeof override === 'number') {
    base = generateFacialDnaFromSeed(override);
  } else {
    const slotBase = DEFAULT_SLOT_FACIAL_DNA[slot] ?? DEFAULT_SLOT_FACIAL_DNA.reference;
    if (!override) {
      base = { ...slotBase };
    } else {
      const hasLegacyKeys = FACIAL_IDENTITY_MORPH_NAMES.some(
        (k) => (override as Partial<FacialIdentityDNA>)[k] !== undefined
      );
      const patch = hasLegacyKeys
        ? legacyOverrideToDnaPatch(override as Partial<FacialIdentityDNA>)
        : (override as Partial<FacialDNA>);
      base = clampCoherentFacialDNA({ ...slotBase, ...patch });
    }
  }
  if (frecklesOverride === true && base.freckleDensity < 0.45) {
    base = { ...base, freckleDensity: 0.78 };
  } else if (frecklesOverride === false) {
    base = { ...base, freckleDensity: 0 };
  }
  return base;
}

export function resolveFacialIdentity(
  slot: string,
  override?: Partial<FacialIdentityDNA> | string | number
): FacialIdentityDNA {
  if (typeof override === 'string' || typeof override === 'number') {
    return generateFacialIdentityFromSeed(override);
  }
  const base = DEFAULT_SLOT_FACIAL_IDENTITIES[slot] ?? NEUTRAL_FACIAL_IDENTITY;
  return override ? { ...base, ...override } : { ...base };
}

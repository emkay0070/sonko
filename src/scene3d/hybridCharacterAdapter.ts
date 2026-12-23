/**
 * Hybrid Character Engine Adapter (SCE-01 / SCE-02).
 *
 * Cleanly separates:
 *   - Appearance configuration & saved SONKO config round-trip
 *   - Anatomical GLB asset registry (Namukasa ONLY across 3 contemporary outfits)
 *   - Bounded template caching with hit/miss/eviction telemetry
 *   - Mixamo skeleton extraction & Ara-aware animation clip adapter (zero A-pose lock)
 *   - Facial morph/expression binding (glbAppearance.ts)
 *   - Calibrated reusable African PBR skin system (sonkoSkinMaterial.ts)
 *   - Reusable scalp-conforming African hairstyle system (sonkoHairSystem.ts)
 *   - Distance-based LOD selection with hysteresis tracking (including hair LOD0/LOD1)
 *   - Deterministic instance disposal & graceful procedural fallback
 */

import * as THREE from 'three';
import {
  CharacterAppearance,
  createGLBMorphState,
  CustomGLBColors,
  DEFAULT_APPEARANCE,
  FacialExpressionPreview,
  OUTFIT_STYLE_OPTIONS,
  OutfitStylePreset,
  SHOE_STYLE_OPTIONS,
  ShoeStylePreset,
  type AnimatedGLBMorphState,
} from './glbAppearance';
import {
  applySonkoFacialSupportMaterials,
  applySonkoSkinMaterial,
  legacySkinPresetToSonkoId,
  sonkoSkinIdToLegacyPreset,
  SonkoSkinToneId,
} from './sonkoSkinMaterial';
import {
  AttachedSonkoHair,
  attachSonkoHairstyle,
  disposeSonkoHair,
  setSonkoHairLOD,
  SonkoAfricanHairstyleId,
  updateSonkoHairColors,
} from './sonkoHairSystem';
import {
  disposeLoadedModel,
  isSharedResource,
  load3DModelFromUrl,
  markAsSharedResource,
} from './modelLoader';
import {
  CharacterAnimationRig,
  createCharacterAnimationRig,
  LocomotionClipName,
  MappedRigBones,
} from './characterAnimations';
import { ChildStyle } from './characters';
import { CompoundTextureLibrary } from './pbrTextures';
import { createProceduralChildCharacter } from './proceduralCharacter';

export type HybridCharacterTier = 'gameplay' | 'studio';
export type HybridLodMode = 'auto' | 'studio' | 'gameplay';
export type NamukasaOutfitId =
  | 'modern_kitenge'
  | 'contemporary_casual'
  | 'courtyard_active';

export interface HybridOutfitSpec {
  id: NamukasaOutfitId;
  label: string;
  shortLabel: string;
  description: string;
  gameplayUrl: string;
  studioUrl: string;
  defaultPrimaryHex: string;
  defaultAccentHex: string;
  defaultShoeHex: string;
}

export const NAMUKASA_OUTFITS: HybridOutfitSpec[] = [
  {
    id: 'modern_kitenge',
    label: 'Modern Kitenge',
    shortLabel: 'Kitenge',
    description:
      'Youthful tailored short-sleeve collared cream top paired with a knee-length cobalt/gold geometric Ankara wrap skirt and flat sandals.',
    gameplayUrl: '/assets/characters/namukasa/namukasa_gameplay.glb',
    studioUrl: '/assets/characters/namukasa/namukasa_studio.glb',
    defaultPrimaryHex: '#1756CC',
    defaultAccentHex: '#FAF3E8',
    defaultShoeHex: '#5C3824',
  },
  {
    id: 'contemporary_casual',
    label: 'Contemporary Casual',
    shortLabel: 'Casual',
    description: 'Relaxed terracotta jersey tee, dark-wash baggy jeans, and everyday courtyard sneakers.',
    gameplayUrl: '/assets/characters/namukasa/namukasa_casual_gameplay.glb',
    studioUrl: '/assets/characters/namukasa/namukasa_casual_studio.glb',
    defaultPrimaryHex: '#D96B38',
    defaultAccentHex: '#FAF3E8',
    defaultShoeHex: '#E5E7EB',
  },
  {
    id: 'courtyard_active',
    label: 'Courtyard Active',
    shortLabel: 'Active',
    description: 'Teal/gold active jersey (#7), dark slate athletic shorts, and lightweight sneakers.',
    gameplayUrl: '/assets/characters/namukasa/namukasa_active_gameplay.glb',
    studioUrl: '/assets/characters/namukasa/namukasa_active_studio.glb',
    defaultPrimaryHex: '#0F766E',
    defaultAccentHex: '#FACC15',
    defaultShoeHex: '#E5E7EB',
  },
];

export interface HybridCharacterAssetSpec {
  slot: ChildStyle;
  displayName: string;
  targetHeightMeters: number;
  gameplayUrl: string;
  studioUrl: string;
  manifestUrl: string;
  recipeHash: string;
  defaultOutfitId: NamukasaOutfitId;
  defaultHairstyle: SonkoAfricanHairstyleId;
  defaultSkinTone: SonkoSkinToneId;
  outfits: Record<NamukasaOutfitId, HybridOutfitSpec>;
  defaultColors: {
    skinHex: string;
    hairHex: string;
    hairAccentHex: string;
    primaryHex: string;
    accentHex: string;
    shoeHex: string;
  };
  budgets: {
    gameplayMaxTris: number;
    gameplayMaxHairTris: number;
    studioMaxTris: number;
    studioMaxHairTris: number;
  };
  generator: {
    package: string;
    version: string;
    license: string;
    dataPackage: string;
    dataVersion: string;
    dataLicense: string;
  };
}

/**
 * SCE-02 Asset Registry.
 * Intentionally registers ONLY Namukasa as the reference prototype.
 * Ssemakula, Kato, and Auma remain on the existing procedural pipeline until approved.
 */
export const HYBRID_CHARACTER_REGISTRY: Partial<Record<ChildStyle, HybridCharacterAssetSpec>> = {
  namukasa: {
    slot: 'namukasa',
    displayName: 'Namukasa',
    targetHeightMeters: 1.31,
    gameplayUrl: '/assets/characters/namukasa/namukasa_gameplay.glb',
    studioUrl: '/assets/characters/namukasa/namukasa_studio.glb',
    manifestUrl: '/assets/characters/namukasa/manifest.json',
    recipeHash: 'sce02-namukasa',
    defaultOutfitId: 'modern_kitenge',
    defaultHairstyle: 'cornrows',
    defaultSkinTone: 'natural_warm',
    outfits: {
      modern_kitenge: NAMUKASA_OUTFITS[0],
      contemporary_casual: NAMUKASA_OUTFITS[1],
      courtyard_active: NAMUKASA_OUTFITS[2],
    },
    defaultColors: {
      skinHex: '#7A4933',
      hairHex: '#1A1412',
      hairAccentHex: '#EAB308',
      primaryHex: '#1756CC',
      accentHex: '#FACC15',
      shoeHex: '#1E3A8A',
    },
    budgets: {
      gameplayMaxTris: 50_000,
      gameplayMaxHairTris: 8_000,
      studioMaxTris: 65_000,
      studioMaxHairTris: 15_000,
    },
    generator: {
      package: 'ara3d',
      version: '0.31.0',
      license: 'MIT',
      dataPackage: 'ara3d-data',
      dataVersion: '1.4.0',
      dataLicense: 'CC0-1.0',
    },
  },
};

export interface HybridCharacterAppearanceConfig {
  slot: ChildStyle;
  skinTone: CharacterAppearance['skinTone'];
  /** SCE-02 calibrated African skin palette ID (with lossless mapping to legacy `skinTone`). */
  sonkoSkinTone: SonkoSkinToneId;
  skinHexOverride?: string;
  /** SCE-02 selectable outfit GLB variant (Namukasa). */
  outfitId: NamukasaOutfitId;
  outfitStyle: OutfitStylePreset;
  primaryColor?: string;
  accentColor?: string;
  shoeStyle: ShoeStylePreset;
  /** SCE-02 selectable scalp-conforming African hairstyle. */
  hairstyle: SonkoAfricanHairstyleId;
  hairTintHex?: string;
  hairAccentHex?: string;
  heightScale: number;
  widthScale: number;
  depthScale: number;
  expression: FacialExpressionPreview;
  manualMorphWeights?: {
    smile?: number;
    blink?: number;
    jawOpen?: number;
    browInnerUp?: number;
  };
}

export interface HybridCharacterStats {
  source: 'hybrid_glb' | 'procedural_fallback';
  tier: HybridCharacterTier;
  outfitId: NamukasaOutfitId;
  hairstyle: SonkoAfricanHairstyleId;
  loadMs: number;
  meshCount: number;
  primitiveCount: number;
  triangleCount: number;
  bodyTriangles: number;
  hairTriangles: number;
  boneCount: number;
  mappedBoneCount: number;
  materialCount: number;
  textureCount: number;
  morphTargetCount: number;
  animationClipCount: number;
  cacheHit: boolean;
}

export interface HybridCharacterInstance {
  slot: ChildStyle;
  source: 'hybrid_glb' | 'procedural_fallback';
  tier: HybridCharacterTier;
  outfitId: NamukasaOutfitId;
  wrapper: THREE.Group;
  model: THREE.Object3D;
  bones: MappedRigBones;
  bindQuats: Map<THREE.Bone, THREE.Quaternion>;
  hipsRestY: number;
  animRig: CharacterAnimationRig;
  morphState: AnimatedGLBMorphState;
  attachedHair: AttachedSonkoHair | null;
  handStoneSocket: THREE.Group;
  handStoneMesh: THREE.Mesh;
  modelHeight: number;
  baseScale: THREE.Vector3;
  stats: HybridCharacterStats;
  activeLodTier: 0 | 1 | 2;
  lodTransitionCount: number;
  lastLodDistance: number;
  fallbackReason?: string;
  disposed: boolean;
}

export interface HybridCacheTelemetry {
  cachedEntries: number;
  maxEntries: number;
  cacheHits: number;
  cacheMisses: number;
  evictions: number;
  activeInstances: number;
  disposedInstances: number;
  lastColdLoadMs: number;
  lastWarmCloneMs: number;
}

interface HybridCacheEntry {
  url: string;
  tier: HybridCharacterTier;
  lastUsed: number;
  loadMs: number;
}

const MAX_HYBRID_CACHE_ENTRIES = 8;
const hybridCacheMeta = new Map<string, HybridCacheEntry>();
const telemetry: HybridCacheTelemetry = {
  cachedEntries: 0,
  maxEntries: MAX_HYBRID_CACHE_ENTRIES,
  cacheHits: 0,
  cacheMisses: 0,
  evictions: 0,
  activeInstances: 0,
  disposedInstances: 0,
  lastColdLoadMs: 0,
  lastWarmCloneMs: 0,
};

export function getHybridCacheTelemetry(): HybridCacheTelemetry {
  telemetry.cachedEntries = hybridCacheMeta.size;
  return { ...telemetry };
}

export function resetHybridCacheTelemetry(): void {
  hybridCacheMeta.clear();
  telemetry.cachedEntries = 0;
  telemetry.cacheHits = 0;
  telemetry.cacheMisses = 0;
  telemetry.evictions = 0;
  telemetry.activeInstances = 0;
  telemetry.disposedInstances = 0;
  telemetry.lastColdLoadMs = 0;
  telemetry.lastWarmCloneMs = 0;
}

function touchHybridCache(url: string, tier: HybridCharacterTier, loadMs: number): boolean {
  const existing = hybridCacheMeta.get(url);
  const now = Date.now();
  if (existing) {
    existing.lastUsed = now;
    telemetry.cacheHits += 1;
    telemetry.lastWarmCloneMs = +loadMs.toFixed(2);
    telemetry.cachedEntries = hybridCacheMeta.size;
    return true;
  }

  if (hybridCacheMeta.size >= MAX_HYBRID_CACHE_ENTRIES) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [k, v] of hybridCacheMeta.entries()) {
      if (v.lastUsed < oldestTime) {
        oldestTime = v.lastUsed;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      hybridCacheMeta.delete(oldestKey);
      telemetry.evictions += 1;
    }
  }

  hybridCacheMeta.set(url, { url, tier, lastUsed: now, loadMs });
  telemetry.cacheMisses += 1;
  telemetry.lastColdLoadMs = +loadMs.toFixed(2);
  telemetry.cachedEntries = hybridCacheMeta.size;
  return false;
}

export function isHybridSlotSupported(slot: ChildStyle): boolean {
  return Boolean(HYBRID_CHARACTER_REGISTRY[slot]);
}

export function getHybridAssetSpec(slot: ChildStyle): HybridCharacterAssetSpec | undefined {
  return HYBRID_CHARACTER_REGISTRY[slot];
}

export function resolveHybridOutfitUrl(
  slot: ChildStyle,
  outfitId: NamukasaOutfitId,
  tier: HybridCharacterTier
): string | undefined {
  const spec = getHybridAssetSpec(slot);
  if (!spec) return undefined;
  const outfit = spec.outfits[outfitId] ?? spec.outfits[spec.defaultOutfitId];
  return tier === 'studio' ? outfit.studioUrl : outfit.gameplayUrl;
}

export function isHybridModeEnabledByQuery(search?: string): boolean {
  if (typeof window === 'undefined' && search === undefined) return false;
  const qs = search ?? window.location.search;
  const params = new URLSearchParams(qs);
  const flag = params.get('hybrid');
  if (flag === '0' || flag === 'false' || flag === 'off') return false;
  return flag === '1' || flag === 'true' || flag === 'namukasa';
}

export function createDefaultHybridConfig(slot: ChildStyle): HybridCharacterAppearanceConfig {
  const spec = getHybridAssetSpec(slot);
  return {
    slot,
    skinTone: 'original',
    sonkoSkinTone: spec?.defaultSkinTone ?? 'natural_warm',
    outfitId: spec?.defaultOutfitId ?? 'modern_kitenge',
    outfitStyle: 'original',
    shoeStyle: 'original',
    hairstyle: spec?.defaultHairstyle ?? 'cornrows',
    hairTintHex: spec?.defaultColors.hairHex,
    hairAccentHex: spec?.defaultColors.hairAccentHex,
    heightScale: 1.0,
    widthScale: 1.0,
    depthScale: 1.0,
    expression: 'auto',
  };
}

/**
 * Lossless adapter converting existing saved SONKO CharacterAppearance + CustomGLBColors
 * into a HybridCharacterAppearanceConfig.
 */
export function appearanceToHybridConfig(
  slot: ChildStyle,
  appearance?: CharacterAppearance,
  customColors?: CustomGLBColors
): HybridCharacterAppearanceConfig {
  const base = appearance ?? DEFAULT_APPEARANCE;
  const spec = getHybridAssetSpec(slot);
  return {
    slot,
    skinTone: base.skinTone,
    sonkoSkinTone: legacySkinPresetToSonkoId(base.skinTone),
    outfitId: spec?.defaultOutfitId ?? 'modern_kitenge',
    outfitStyle: base.outfitStyle,
    shoeStyle: base.shoeStyle,
    hairstyle: spec?.defaultHairstyle ?? 'cornrows',
    hairTintHex: spec?.defaultColors.hairHex,
    hairAccentHex: spec?.defaultColors.hairAccentHex,
    primaryColor: customColors?.primaryColor,
    accentColor: customColors?.accentColor,
    heightScale: 1.0,
    widthScale: 1.0,
    depthScale: 1.0,
    expression: 'auto',
  };
}

/**
 * Round-trip converter back to legacy SONKO CharacterAppearance + CustomGLBColors.
 */
export function hybridConfigToAppearance(config: HybridCharacterAppearanceConfig): {
  appearance: CharacterAppearance;
  customColors?: CustomGLBColors;
} {
  const appearance: CharacterAppearance = {
    skinTone:
      config.skinTone !== 'original'
        ? config.skinTone
        : sonkoSkinIdToLegacyPreset(config.sonkoSkinTone),
    outfitStyle: config.outfitStyle,
    shoeStyle: config.shoeStyle,
  };
  const customColors: CustomGLBColors | undefined =
    config.primaryColor || config.accentColor
      ? {
          primaryColor: config.primaryColor,
          accentColor: config.accentColor,
        }
      : undefined;
  return { appearance, customColors };
}

/**
 * Deterministic hash of appearance config for caching & regression verification.
 */
export function hashHybridConfig(config: HybridCharacterAppearanceConfig): string {
  const canonical = JSON.stringify({
    s: config.slot,
    st: config.skinTone,
    sst: config.sonkoSkinTone,
    sh: config.skinHexOverride ?? '',
    oid: config.outfitId,
    o: config.outfitStyle,
    p: config.primaryColor ?? '',
    a: config.accentColor ?? '',
    fw: config.shoeStyle,
    hs_id: config.hairstyle,
    hr: config.hairTintHex ?? '',
    ha: config.hairAccentHex ?? '',
    hs: +config.heightScale.toFixed(3),
    ws: +config.widthScale.toFixed(3),
    ds: +config.depthScale.toFixed(3),
    ex: config.expression,
  });
  let h = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    h ^= canonical.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `hyb_${(h >>> 0).toString(16).padStart(8, '0')}`;
}

function matchBoneName(name: string, patterns: RegExp[]): boolean {
  const clean = name.replace(/mixamorig[:_]?/i, '');
  return patterns.some((re) => re.test(clean));
}

export function extractHybridRigBones(root: THREE.Object3D): {
  bones: MappedRigBones;
  bindQuats: Map<THREE.Bone, THREE.Quaternion>;
  hipsRestY: number;
  totalBoneCount: number;
  mappedBoneCount: number;
} {
  const allBones: THREE.Bone[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      allBones.push(obj as THREE.Bone);
    }
  });

  const find = (patterns: RegExp[]) => allBones.find((b) => matchBoneName(b.name, patterns));
  const leftRe = /(^|[._-])(l|left)([._-]|$)|left/i;
  const rightRe = /(^|[._-])(r|right)([._-]|$)|right/i;

  const bones: MappedRigBones = {
    hips: find([/^hips?$/i, /^pelvis$/i, /^root$/i]),
    spine: find([/^spine$/i, /^spine[_.]?0?1$/i]),
    chest: find([/^upper[_.]?chest$/i, /^chest$/i, /^spine[_.]?0?2$/i]),
    neck: find([/^neck/i]),
    head: find([/^head$/i, /^head[_.]?top/i]),
    shoulderL: allBones.find((b) => leftRe.test(b.name) && /clavicle|shoulder/i.test(b.name)),
    upperArmL: allBones.find(
      (b) =>
        leftRe.test(b.name) &&
        /upper[_.]?arm|^arm[._-]|arm$/i.test(b.name) &&
        !/fore|lower/i.test(b.name)
    ),
    foreArmL: allBones.find((b) => leftRe.test(b.name) && /fore[_.]?arm|lower[_.]?arm|elbow/i.test(b.name)),
    handL: allBones.find(
      (b) => leftRe.test(b.name) && /hand|wrist/i.test(b.name) && !/thumb|index|middle|ring|pinky/i.test(b.name)
    ),
    shoulderR: allBones.find((b) => rightRe.test(b.name) && /clavicle|shoulder/i.test(b.name)),
    upperArmR: allBones.find(
      (b) =>
        rightRe.test(b.name) &&
        /upper[_.]?arm|^arm[._-]|arm$/i.test(b.name) &&
        !/fore|lower/i.test(b.name)
    ),
    foreArmR: allBones.find((b) => rightRe.test(b.name) && /fore[_.]?arm|lower[_.]?arm|elbow/i.test(b.name)),
    handR: allBones.find(
      (b) => rightRe.test(b.name) && /hand|wrist/i.test(b.name) && !/thumb|index|middle|ring|pinky/i.test(b.name)
    ),
    thighL: allBones.find((b) => leftRe.test(b.name) && /up[_.]?leg|thigh|hip/i.test(b.name)),
    shinL: allBones.find(
      (b) => leftRe.test(b.name) && /leg|shin|calf|knee/i.test(b.name) && !/up[_.]?leg|thigh/i.test(b.name)
    ),
    footL: allBones.find((b) => leftRe.test(b.name) && /foot|ankle/i.test(b.name)),
    thighR: allBones.find((b) => rightRe.test(b.name) && /up[_.]?leg|thigh|hip/i.test(b.name)),
    shinR: allBones.find(
      (b) => rightRe.test(b.name) && /leg|shin|calf|knee/i.test(b.name) && !/up[_.]?leg|thigh/i.test(b.name)
    ),
    footR: allBones.find((b) => rightRe.test(b.name) && /foot|ankle/i.test(b.name)),
  };

  const bindQuats = new Map<THREE.Bone, THREE.Quaternion>();
  let mappedBoneCount = 0;
  for (const b of Object.values(bones)) {
    if (b) {
      bindQuats.set(b, b.quaternion.clone());
      mappedBoneCount += 1;
    }
  }

  return {
    bones,
    bindQuats,
    hipsRestY: bones.hips ? bones.hips.position.y : 0,
    totalBoneCount: allBones.length,
    mappedBoneCount,
  };
}

// ---------------------------------------------------------------------------
// SCE-02 Ara Mixamo Natural Posture & Animation Clip Adapter
// ---------------------------------------------------------------------------

const _araEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _araDelta = new THREE.Quaternion();
const _araOut = new THREE.Quaternion();

function araQuatTrack(
  bone: THREE.Bone | undefined,
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  times: number[],
  eulers: Array<[number, number, number]>
): THREE.QuaternionKeyframeTrack | null {
  if (!bone || !bone.name) return null;
  const bind = bindQuats.get(bone);
  if (!bind) return null;
  const values = new Float32Array(times.length * 4);
  for (let i = 0; i < times.length; i++) {
    const [rx, ry, rz] = eulers[i];
    _araEuler.set(rx, ry, rz, 'XYZ');
    _araDelta.setFromEuler(_araEuler);
    _araOut.copy(bind).multiply(_araDelta);
    values[i * 4] = _araOut.x;
    values[i * 4 + 1] = _araOut.y;
    values[i * 4 + 2] = _araOut.z;
    values[i * 4 + 3] = _araOut.w;
  }
  const track = new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values);
  track.setInterpolation(THREE.InterpolateLinear);
  return track;
}

function araHipsTrack(
  hips: THREE.Bone | undefined,
  hipsRestY: number,
  times: number[],
  dropFracs: number[],
  xSways?: number[],
  zOffsets?: number[]
): THREE.VectorKeyframeTrack | null {
  if (!hips || !hips.name) return null;
  const bx = hips.position.x;
  const bz = hips.position.z;
  const values = new Float32Array(times.length * 3);
  for (let i = 0; i < times.length; i++) {
    values[i * 3] = bx + (xSways?.[i] ?? 0);
    values[i * 3 + 1] = hipsRestY * (1 - dropFracs[i]);
    values[i * 3 + 2] = bz + (zOffsets?.[i] ?? 0);
  }
  const track = new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, values);
  track.setInterpolation(THREE.InterpolateSmooth);
  return track;
}

/**
 * Verified local-axis animation clips specifically tuned for Ara's Mixamo `game_lite`
 * A-pose bind skeleton (measured directly on `namukasa_gameplay_src.glb`):
 *   - `LeftArm` local `rz = -0.52` lowers arm from 42° A-pose down to ~11° natural drape.
 *   - `RightArm` local `rz = +0.52` mirrors naturally.
 *   - `LeftForeArm` / `RightForeArm` local `rx = -0.34` relaxes elbow down from 45° forward bend.
 *   - `LeftLeg` / `RightLeg` local `rx < 0` bends knee BACKWARD (opposite of procedural rig!).
 */
export function buildAraAnimationClips(
  bones: MappedRigBones,
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  hipsRestY: number
): THREE.AnimationClip[] {
  const keep = (list: Array<THREE.KeyframeTrack | null>) =>
    list.filter((t): t is THREE.KeyframeTrack => t !== null);

  // Relaxed A-pose base offsets (keep arms comfortably beside hips, elbows softly draped)
  const armDropL = -0.52;
  const armDropR = 0.52;
  const elbowRelax = -0.36;

  // 1. IDLE (3.2s poised relaxed stance, gentle breathing & curious head turn)
  const idleT = [0, 0.8, 1.6, 2.4, 3.2];
  const idle = new THREE.AnimationClip(
    'idle',
    3.2,
    keep([
      araHipsTrack(bones.hips, hipsRestY, idleT, [0.008, 0.014, 0.008, 0.013, 0.008], [0, 0.005, 0, -0.005, 0]),
      araQuatTrack(bones.spine, bindQuats, idleT, [
        [0.015, 0, 0],
        [0.032, 0.018, 0.012],
        [0.018, 0, 0],
        [0.032, -0.018, -0.012],
        [0.015, 0, 0],
      ]),
      araQuatTrack(bones.chest, bindQuats, idleT, [
        [-0.015, 0, 0],
        [-0.032, 0.018, 0],
        [-0.015, 0, 0],
        [-0.032, -0.018, 0],
        [-0.015, 0, 0],
      ]),
      araQuatTrack(bones.head, bindQuats, idleT, [
        [-0.025, 0.025, 0.008],
        [-0.04, 0.055, 0.015],
        [-0.02, 0.0, 0.0],
        [-0.035, -0.05, -0.012],
        [-0.025, 0.025, 0.008],
      ]),
      araQuatTrack(bones.upperArmL, bindQuats, idleT, [
        [0.04, 0, armDropL],
        [0.07, 0, armDropL + 0.03],
        [0.04, 0, armDropL],
        [0.01, 0, armDropL - 0.02],
        [0.04, 0, armDropL],
      ]),
      araQuatTrack(bones.foreArmL, bindQuats, idleT, [
        [elbowRelax, 0, -0.08],
        [elbowRelax - 0.05, 0, -0.08],
        [elbowRelax, 0, -0.08],
        [elbowRelax + 0.03, 0, -0.08],
        [elbowRelax, 0, -0.08],
      ]),
      araQuatTrack(bones.upperArmR, bindQuats, idleT, [
        [0.04, 0, armDropR],
        [0.01, 0, armDropR + 0.02],
        [0.04, 0, armDropR],
        [0.07, 0, armDropR - 0.03],
        [0.04, 0, armDropR],
      ]),
      araQuatTrack(bones.foreArmR, bindQuats, idleT, [
        [elbowRelax, 0, 0.08],
        [elbowRelax + 0.03, 0, 0.08],
        [elbowRelax, 0, 0.08],
        [elbowRelax - 0.05, 0, 0.08],
        [elbowRelax, 0, 0.08],
      ]),
      araQuatTrack(bones.thighL, bindQuats, idleT, [
        [0.04, 0, 0.02],
        [0.06, 0, 0.025],
        [0.04, 0, 0.02],
        [0.02, 0, 0.015],
        [0.04, 0, 0.02],
      ]),
      araQuatTrack(bones.shinL, bindQuats, idleT, [
        [-0.08, 0, 0],
        [-0.10, 0, 0],
        [-0.08, 0, 0],
        [-0.06, 0, 0],
        [-0.08, 0, 0],
      ]),
      araQuatTrack(bones.thighR, bindQuats, idleT, [
        [0.02, 0, -0.02],
        [0.01, 0, -0.015],
        [0.02, 0, -0.02],
        [0.05, 0, -0.025],
        [0.02, 0, -0.02],
      ]),
      araQuatTrack(bones.shinR, bindQuats, idleT, [
        [-0.06, 0, 0],
        [-0.05, 0, 0],
        [-0.06, 0, 0],
        [-0.09, 0, 0],
        [-0.06, 0, 0],
      ]),
    ])
  );

  // 2. WALK (0.92s natural courtyard stride)
  const walkT = [0, 0.23, 0.46, 0.69, 0.92];
  const walk = new THREE.AnimationClip(
    'walk',
    0.92,
    keep([
      araHipsTrack(bones.hips, hipsRestY, walkT, [0.028, 0.006, 0.028, 0.006, 0.028], [0.006, 0, -0.006, 0, 0.006]),
      araQuatTrack(bones.spine, bindQuats, walkT, [
        [0.06, 0.05, 0.02],
        [0.04, 0, 0],
        [0.06, -0.05, -0.02],
        [0.04, 0, 0],
        [0.06, 0.05, 0.02],
      ]),
      araQuatTrack(bones.chest, bindQuats, walkT, [
        [0.02, -0.07, -0.015],
        [0.01, 0, 0],
        [0.02, 0.07, 0.015],
        [0.01, 0, 0],
        [0.02, -0.07, -0.015],
      ]),
      araQuatTrack(bones.head, bindQuats, walkT, [
        [-0.02, 0.02, 0],
        [-0.01, 0, 0],
        [-0.02, -0.02, 0],
        [-0.01, 0, 0],
        [-0.02, 0.02, 0],
      ]),
      araQuatTrack(bones.upperArmL, bindQuats, walkT, [
        [-0.36, 0, armDropL + 0.04],
        [0.02, 0, armDropL],
        [0.36, 0, armDropL + 0.04],
        [0.02, 0, armDropL],
        [-0.36, 0, armDropL + 0.04],
      ]),
      araQuatTrack(bones.foreArmL, bindQuats, walkT, [
        [elbowRelax + 0.08, 0, -0.06],
        [elbowRelax, 0, -0.06],
        [elbowRelax - 0.14, 0, -0.06],
        [elbowRelax, 0, -0.06],
        [elbowRelax + 0.08, 0, -0.06],
      ]),
      araQuatTrack(bones.upperArmR, bindQuats, walkT, [
        [0.36, 0, armDropR - 0.04],
        [0.02, 0, armDropR],
        [-0.36, 0, armDropR - 0.04],
        [0.02, 0, armDropR],
        [0.36, 0, armDropR - 0.04],
      ]),
      araQuatTrack(bones.foreArmR, bindQuats, walkT, [
        [elbowRelax - 0.14, 0, 0.06],
        [elbowRelax, 0, 0.06],
        [elbowRelax + 0.08, 0, 0.06],
        [elbowRelax, 0, 0.06],
        [elbowRelax - 0.14, 0, 0.06],
      ]),
      // Forward thigh = +x, Backward knee bend = -x
      araQuatTrack(bones.thighL, bindQuats, walkT, [
        [-0.28, 0, 0.02],
        [0.06, 0, 0.02],
        [0.42, 0, 0.02],
        [0.14, 0, 0.02],
        [-0.28, 0, 0.02],
      ]),
      araQuatTrack(bones.shinL, bindQuats, walkT, [
        [-0.22, 0, 0],
        [-0.14, 0, 0],
        [-0.18, 0, 0],
        [-0.68, 0, 0],
        [-0.22, 0, 0],
      ]),
      araQuatTrack(bones.thighR, bindQuats, walkT, [
        [0.42, 0, -0.02],
        [0.14, 0, -0.02],
        [-0.28, 0, -0.02],
        [0.06, 0, -0.02],
        [0.42, 0, -0.02],
      ]),
      araQuatTrack(bones.shinR, bindQuats, walkT, [
        [-0.18, 0, 0],
        [-0.68, 0, 0],
        [-0.22, 0, 0],
        [-0.14, 0, 0],
        [-0.18, 0, 0],
      ]),
    ])
  );

  // 3. HOP (single-foot left or right planted, free knee tucked cleanly backward)
  const buildHop = (name: 'hop' | 'hop_right', leftPlanted: boolean) => {
    const hopT = [0, 0.16, 0.36, 0.56, 0.72];
    const plantThigh = leftPlanted ? bones.thighL : bones.thighR;
    const plantShin = leftPlanted ? bones.shinL : bones.shinR;
    const tuckThigh = leftPlanted ? bones.thighR : bones.thighL;
    const tuckShin = leftPlanted ? bones.shinR : bones.shinL;
    const pSign = leftPlanted ? 1 : -1;

    return new THREE.AnimationClip(
      name,
      0.72,
      keep([
        araHipsTrack(bones.hips, hipsRestY, hopT, [0.065, 0.01, -0.03, 0.06, 0.065]),
        araQuatTrack(bones.spine, bindQuats, hopT, [
          [0.14, 0, 0],
          [0.09, 0, 0],
          [0.11, 0, 0],
          [0.15, 0, 0],
          [0.14, 0, 0],
        ]),
        araQuatTrack(bones.chest, bindQuats, hopT, [
          [0.04, 0, 0],
          [0.02, 0, 0],
          [0.03, 0, 0],
          [0.05, 0, 0],
          [0.04, 0, 0],
        ]),
        araQuatTrack(bones.head, bindQuats, hopT, [
          [-0.04, 0, 0],
          [-0.02, 0, 0],
          [-0.03, 0, 0],
          [-0.05, 0, 0],
          [-0.04, 0, 0],
        ]),
        // Expressive balance wing arms (slightly higher than Ara's A-pose)
        araQuatTrack(bones.upperArmL, bindQuats, hopT, [
          [-0.05, 0, 0.08],
          [-0.14, 0, 0.24],
          [-0.12, 0, 0.30],
          [-0.04, 0, 0.14],
          [-0.05, 0, 0.08],
        ]),
        araQuatTrack(bones.foreArmL, bindQuats, hopT, [
          [-0.18, 0, 0],
          [-0.10, 0, 0],
          [-0.08, 0, 0],
          [-0.20, 0, 0],
          [-0.18, 0, 0],
        ]),
        araQuatTrack(bones.upperArmR, bindQuats, hopT, [
          [-0.05, 0, -0.08],
          [-0.14, 0, -0.24],
          [-0.12, 0, -0.30],
          [-0.04, 0, -0.14],
          [-0.05, 0, -0.08],
        ]),
        araQuatTrack(bones.foreArmR, bindQuats, hopT, [
          [-0.18, 0, 0],
          [-0.10, 0, 0],
          [-0.08, 0, 0],
          [-0.20, 0, 0],
          [-0.18, 0, 0],
        ]),
        // Planted leg bends gently
        araQuatTrack(plantThigh, bindQuats, hopT, [
          [0.24, 0, 0.03 * pSign],
          [0.08, 0, 0.03 * pSign],
          [0.14, 0, 0.03 * pSign],
          [0.28, 0, 0.03 * pSign],
          [0.24, 0, 0.03 * pSign],
        ]),
        araQuatTrack(plantShin, bindQuats, hopT, [
          [-0.48, 0, 0],
          [-0.18, 0, 0],
          [-0.28, 0, 0],
          [-0.54, 0, 0],
          [-0.48, 0, 0],
        ]),
        // Free leg bent neatly backward at knee
        araQuatTrack(tuckThigh, bindQuats, hopT, [
          [0.18, 0, -0.05 * pSign],
          [0.26, 0, -0.06 * pSign],
          [0.32, 0, -0.06 * pSign],
          [0.20, 0, -0.05 * pSign],
          [0.18, 0, -0.05 * pSign],
        ]),
        araQuatTrack(tuckShin, bindQuats, hopT, [
          [-1.38, 0, 0],
          [-1.54, 0, 0],
          [-1.62, 0, 0],
          [-1.40, 0, 0],
          [-1.38, 0, 0],
        ]),
      ])
    );
  };

  // 4. BEND / STONE PICKUP (1.4s authentic Ejjinja stoop & reach)
  const bendT = [0, 0.45, 0.95, 1.4];
  const bend = new THREE.AnimationClip(
    'bend',
    1.4,
    keep([
      araHipsTrack(bones.hips, hipsRestY, bendT, [0.13, 0.155, 0.145, 0.13], undefined, [0, -0.02, -0.01, 0]),
      araQuatTrack(bones.spine, bindQuats, bendT, [
        [0.52, 0.04, 0],
        [0.62, 0.08, 0],
        [0.56, 0.06, 0],
        [0.52, 0.04, 0],
      ]),
      araQuatTrack(bones.chest, bindQuats, bendT, [
        [0.28, 0.05, 0],
        [0.34, 0.08, 0],
        [0.30, 0.06, 0],
        [0.28, 0.05, 0],
      ]),
      araQuatTrack(bones.head, bindQuats, bendT, [
        [-0.36, -0.04, 0],
        [-0.42, -0.06, 0],
        [-0.38, -0.05, 0],
        [-0.36, -0.04, 0],
      ]),
      araQuatTrack(bones.upperArmR, bindQuats, bendT, [
        [0.62, 0, armDropR - 0.1],
        [0.84, 0, armDropR - 0.14],
        [0.72, 0, armDropR - 0.1],
        [0.62, 0, armDropR - 0.1],
      ]),
      araQuatTrack(bones.foreArmR, bindQuats, bendT, [
        [-0.24, 0, 0],
        [-0.16, 0, 0],
        [-0.20, 0, 0],
        [-0.24, 0, 0],
      ]),
      araQuatTrack(bones.upperArmL, bindQuats, bendT, [
        [-0.34, 0, -0.14],
        [-0.42, 0, -0.08],
        [-0.36, 0, -0.12],
        [-0.34, 0, -0.14],
      ]),
      araQuatTrack(bones.foreArmL, bindQuats, bendT, [
        [-0.28, 0, 0],
        [-0.26, 0, 0],
        [-0.28, 0, 0],
        [-0.28, 0, 0],
      ]),
      araQuatTrack(bones.thighL, bindQuats, bendT, [
        [0.34, 0, 0.04],
        [0.42, 0, 0.04],
        [0.38, 0, 0.04],
        [0.34, 0, 0.04],
      ]),
      araQuatTrack(bones.shinL, bindQuats, bendT, [
        [-0.64, 0, 0],
        [-0.78, 0, 0],
        [-0.70, 0, 0],
        [-0.64, 0, 0],
      ]),
      araQuatTrack(bones.thighR, bindQuats, bendT, [
        [0.24, 0, -0.04],
        [0.30, 0, -0.04],
        [0.26, 0, -0.04],
        [0.24, 0, -0.04],
      ]),
      araQuatTrack(bones.shinR, bindQuats, bendT, [
        [-1.18, 0, 0],
        [-1.32, 0, 0],
        [-1.24, 0, 0],
        [-1.18, 0, 0],
      ]),
    ])
  );

  const clips = [idle, walk, buildHop('hop', true), buildHop('hop_right', false), bend];
  for (const clip of clips) clip.optimize();
  return clips;
}

/**
 * Creates a `CharacterAnimationRig` driven by Ara-verified local-axis clips
 * while preserving the exact `CharacterAnimationRig` runtime contract.
 */
export function createAraAnimationRig(
  model: THREE.Object3D,
  bones: MappedRigBones,
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  hipsRestY: number
): CharacterAnimationRig {
  const mixer = new THREE.AnimationMixer(model);
  const clips = buildAraAnimationClips(bones, bindQuats, hipsRestY);
  const actions: Record<LocomotionClipName, THREE.AnimationAction> = {
    idle: mixer.clipAction(clips[0]),
    walk: mixer.clipAction(clips[1]),
    hop: mixer.clipAction(clips[2]),
    hop_right: mixer.clipAction(clips[3]),
    bend: mixer.clipAction(clips[4]),
  };
  for (const action of Object.values(actions)) {
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.enabled = true;
  }
  actions.idle.play();
  return {
    mixer,
    actions,
    activeClip: 'idle',
    clips,
  };
}

/**
 * Applies a natural stone-toss action pose adapted to Ara's Mixamo local axes.
 */
export function applyHybridTossActionPose(
  bones: MappedRigBones,
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  dt: number
): void {
  const apply = (b: THREE.Bone | undefined, rx: number, ry: number, rz: number) => {
    if (!b) return;
    const bind = bindQuats.get(b);
    if (!bind) return;
    _araEuler.set(rx, ry, rz, 'XYZ');
    _araDelta.setFromEuler(_araEuler);
    _araOut.copy(bind).multiply(_araDelta);
    b.quaternion.slerp(_araOut, 1 - Math.exp(-12 * Math.max(0.001, dt)));
  };
  apply(bones.spine, 0.14, -0.22, 0);
  apply(bones.chest, 0.08, -0.18, 0);
  apply(bones.head, -0.06, 0.24, 0);
  // Right arm draws back ready to toss flat stone underhand
  apply(bones.upperArmR, -0.45, 0, 0.42);
  apply(bones.foreArmR, -0.35, 0, 0.12);
  // Left arm balances forward gently
  apply(bones.upperArmL, 0.32, 0, -0.38);
  apply(bones.foreArmL, -0.32, 0, -0.06);
  // Athletic slight knee flex
  apply(bones.thighL, 0.22, 0, 0.03);
  apply(bones.shinL, -0.40, 0, 0);
  apply(bones.thighR, 0.12, 0, -0.03);
  apply(bones.shinR, -0.24, 0, 0);
}

// ---------------------------------------------------------------------------
// Materials, Hair Attachment, Body Proportions & LOD
// ---------------------------------------------------------------------------

function snapshotMatColor(mat: THREE.MeshStandardMaterial) {
  if (!mat.userData.__hybOrigColor) {
    mat.userData.__hybOrigColor = mat.color.clone();
    mat.userData.__hybOrigRoughness = mat.roughness;
    mat.userData.__hybOrigMetalness = mat.metalness;
  }
}

/**
 * Applies SCE-02 calibrated African PBR skin, supporting facial materials, and
 * contemporary Ugandan garment/footwear styling across all 3 Namukasa outfits.
 */
export function applyHybridCharacterAppearance(
  model: THREE.Object3D,
  config: HybridCharacterAppearanceConfig,
  options?: { enableSkinSSS?: boolean }
): void {
  const outfitSpec = OUTFIT_STYLE_OPTIONS.find((o) => o.id === config.outfitStyle);
  const shoeSpec = SHOE_STYLE_OPTIONS.find((s) => s.id === config.shoeStyle);

  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Skip runtime-attached SonkoAfricanHair meshes (handled by sonkoHairSystem.ts)
    if (mesh.parent?.name === 'SonkoHairLOD0' || mesh.parent?.name === 'SonkoHairLOD1') {
      return;
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const rawMat of mats) {
      if (!(rawMat instanceof THREE.MeshStandardMaterial)) continue;
      snapshotMatColor(rawMat);
      const name = (rawMat.name || '').toLowerCase();

      // 1. Calibrated African skin system (zero plastic gloss, zero double-darkening)
      if (
        name === 'skin' ||
        name === 'headskin' ||
        name === 'earskin' ||
        name === 'skin details' ||
        name === 'mouth'
      ) {
        applySonkoSkinMaterial(rawMat, config.sonkoSkinTone, {
          enableShaderWrap: options?.enableSkinSSS !== false,
          customHex: config.skinHexOverride,
        });
        continue;
      }

      // 2. Supporting facial materials (eyes, brows, lashes, teeth, tongue)
      if (/^(eyes?|eyebrows|eyelashes|teeth|tongue)$/.test(name)) {
        applySonkoFacialSupportMaterials(rawMat);
        continue;
      }

      // 3. Fallback embedded hair materials (if a future GLB ships baked hair)
      if (/^hair|^braid/.test(name)) {
        rawMat.roughness = 0.82;
        rawMat.metalness = 0.02;
        rawMat.envMapIntensity = 0.24;
        rawMat.side = THREE.DoubleSide;
        if (config.hairTintHex) {
          rawMat.color.set(config.hairTintHex);
        } else {
          rawMat.color.copy(rawMat.userData.__hybOrigColor as THREE.Color);
        }
        rawMat.needsUpdate = true;
        continue;
      }

      // 4. Primary & accent garments across ALL 3 Namukasa outfits
      const isAccentGarment =
        /lace sleeves|flutter sleeves|tee rib|collar and cuffs|drawstring|elastic waistband|uniform collar|uniform chest pockets|uniform pocket flaps|uniform buttons/.test(
          name
        );
      const isBottomGarment = /pencil skirt|wrapper|baggy jeans|jeans legs|loose shorts/.test(name);
      const isTopGarment = /peplum top|uniform shirt|uniform loose short sleeves|uniform open sleeve hems|oversized tee|football shirt|ankara|outfit|dress/.test(
        name
      );

      if (isAccentGarment || isTopGarment || isBottomGarment) {
        if (rawMat.map) rawMat.map.colorSpace = THREE.SRGBColorSpace;
        rawMat.roughness = /jeans/.test(name) ? 0.90 : /jersey|shirt/.test(name) ? 0.80 : 0.86;
        rawMat.metalness = 0.0;
        rawMat.envMapIntensity = 0.28;
        if (/skirt|wrapper|sleeve|gown/.test(name)) {
          rawMat.side = THREE.DoubleSide;
        }

        if (isAccentGarment) {
          if (config.accentColor) {
            rawMat.color.set(config.accentColor);
          } else {
            rawMat.color.copy(rawMat.userData.__hybOrigColor as THREE.Color);
          }
        } else if (isTopGarment) {
          if (config.outfitId === 'modern_kitenge' && /uniform/.test(name)) {
            // Keep the crisp collared cream shirt clean when customizing the skirt primary print
            if (config.accentColor) {
              rawMat.color.set(config.accentColor);
            } else {
              rawMat.color.copy(rawMat.userData.__hybOrigColor as THREE.Color);
            }
          } else if (config.primaryColor) {
            rawMat.color.set(config.primaryColor);
          } else if (config.outfitStyle !== 'original' && outfitSpec) {
            rawMat.color.set(outfitSpec.hex);
          } else {
            rawMat.color.copy(rawMat.userData.__hybOrigColor as THREE.Color);
          }
        } else if (isBottomGarment) {
          // Allow primary color tint on Modern Kitenge wrap skirt; preserve denim/slate contrast on Casual/Active
          if (config.outfitId === 'modern_kitenge' && config.primaryColor) {
            rawMat.color.set(config.primaryColor);
          } else if (config.outfitId === 'modern_kitenge' && config.outfitStyle !== 'original' && outfitSpec) {
            rawMat.color.set(outfitSpec.hex);
          } else {
            rawMat.color.copy(rawMat.userData.__hybOrigColor as THREE.Color);
          }
        }
        rawMat.needsUpdate = true;
        continue;
      }

      // 5. Footwear across Sandals & Sneakers
      if (/sandal|sneaker|shoe|sole|strap|laces/.test(name)) {
        if (rawMat.map) rawMat.map.colorSpace = THREE.SRGBColorSpace;
        rawMat.roughness = /sole|midsole|outsole/.test(name) ? 0.86 : 0.62;
        rawMat.metalness = 0.02;
        rawMat.envMapIntensity = 0.34;
        if (/midsole|outsole|laces/.test(name)) {
          rawMat.color.copy(rawMat.userData.__hybOrigColor as THREE.Color);
        } else if (config.shoeStyle !== 'original' && shoeSpec) {
          rawMat.color.set(shoeSpec.hex);
        } else if (config.accentColor && /strap/.test(name)) {
          rawMat.color.set(config.accentColor).lerp(new THREE.Color('#231610'), 0.45);
        } else {
          rawMat.color.copy(rawMat.userData.__hybOrigColor as THREE.Color);
        }
        rawMat.needsUpdate = true;
      }
    }
  });
}

/**
 * Swaps Namukasa's scalp-conforming African hairstyle instantaneously onto the
 * existing `Head` bone without reloading the character body GLB.
 */
export function setHybridCharacterHairstyle(
  instance: HybridCharacterInstance,
  style: SonkoAfricanHairstyleId,
  options?: { hairHex?: string; accentHex?: string; castShadow?: boolean }
): AttachedSonkoHair | null {
  if (instance.source !== 'hybrid_glb' || !instance.bones.head) {
    return null;
  }
  const spec = getHybridAssetSpec(instance.slot);
  const hairHex = options?.hairHex || spec?.defaultColors.hairHex || '#1A1412';
  const accentHex = options?.accentHex || spec?.defaultColors.hairAccentHex || '#EAB308';

  const attached = attachSonkoHairstyle(instance.bones.head, style, {
    hairHex,
    accentHex,
    castShadow: options?.castShadow ?? false,
  });
  setSonkoHairLOD(attached, instance.activeLodTier >= 1 ? 1 : 0);
  instance.attachedHair = attached;

  // Refresh combined triangle metrics cleanly
  const activeHairTris = attached.activeLod === 0 ? attached.lod0Triangles : attached.lod1Triangles;
  instance.stats.hairstyle = style;
  instance.stats.hairTriangles = activeHairTris;
  instance.stats.triangleCount = instance.stats.bodyTriangles + activeHairTris;
  return attached;
}

export function updateHybridHairColors(
  instance: HybridCharacterInstance,
  hairHex?: string,
  accentHex?: string
): void {
  if (!instance.attachedHair) return;
  updateSonkoHairColors(instance.attachedHair, hairHex, accentHex);
}

/**
 * Applies body proportion scaling cleanly around the grounded foot plane (y=0).
 */
export function applyHybridBodyProportions(
  instance: HybridCharacterInstance,
  config: HybridCharacterAppearanceConfig
): void {
  const hs = THREE.MathUtils.clamp(config.heightScale, 0.85, 1.2);
  const ws = THREE.MathUtils.clamp(config.widthScale, 0.85, 1.2);
  const ds = THREE.MathUtils.clamp(config.depthScale, 0.85, 1.2);
  instance.model.scale.set(
    instance.baseScale.x * ws,
    instance.baseScale.y * hs,
    instance.baseScale.z * ds
  );
  instance.model.updateMatrixWorld(true);
  instance.modelHeight = (getHybridAssetSpec(instance.slot)?.targetHeightMeters ?? 1.31) * hs;
}

/**
 * Applies manual facial blendshape sliders for the Studio Preview close-up inspector.
 */
export function applyHybridManualMorphs(
  instance: HybridCharacterInstance,
  weights: HybridCharacterAppearanceConfig['manualMorphWeights']
): void {
  if (!weights) return;
  for (const b of instance.morphState.meshesWithMorphs) {
    const inf = b.mesh.morphTargetInfluences;
    if (!inf) continue;
    if (weights.smile !== undefined && b.smile !== undefined) inf[b.smile] = weights.smile;
    if (weights.blink !== undefined) {
      if (b.blinkL !== undefined) inf[b.blinkL] = weights.blink;
      if (b.blinkR !== undefined) inf[b.blinkR] = weights.blink;
    }
    if (weights.jawOpen !== undefined && b.jawOpen !== undefined) inf[b.jawOpen] = weights.jawOpen;
    if (weights.browInnerUp !== undefined && b.browInnerUp !== undefined) {
      inf[b.browInnerUp] = weights.browInnerUp;
    }
  }
}

/**
 * Computes geometry, material, texture, and hair triangle telemetry on a loaded Object3D.
 */
export function measureObject3DStats(root: THREE.Object3D): {
  meshCount: number;
  primitiveCount: number;
  triangleCount: number;
  bodyTriangles: number;
  hairTriangles: number;
  materialCount: number;
  textureCount: number;
  morphTargetCount: number;
} {
  let meshCount = 0;
  let primitiveCount = 0;
  let triangleCount = 0;
  let hairTriangles = 0;
  const matSet = new Set<THREE.Material>();
  const texSet = new Set<THREE.Texture>();
  let morphTargetCount = 0;

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Count only currently visible hair LOD tier so stats reflect rendered geometry accurately
    if (
      (mesh.parent?.name === 'SonkoHairLOD0' || mesh.parent?.name === 'SonkoHairLOD1') &&
      !mesh.parent.visible
    ) {
      return;
    }
    primitiveCount += 1;
    const geo = mesh.geometry;
    const tris = geo
      ? Math.round(
          geo.index
            ? geo.index.count / 3
            : geo.attributes.position
              ? geo.attributes.position.count / 3
              : 0
        )
      : 0;
    triangleCount += tris;

    if (mesh.morphTargetDictionary) {
      morphTargetCount = Math.max(
        morphTargetCount,
        Object.keys(mesh.morphTargetDictionary).length
      );
    }

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    let isHair =
      /hair|braid|afro|coil|cornrow/i.test(mesh.name || '') ||
      mesh.parent?.name === 'SonkoHairLOD0' ||
      mesh.parent?.name === 'SonkoHairLOD1';
    for (const m of mats) {
      if (!m) continue;
      matSet.add(m);
      if (/hair|braid|afro|coil/i.test(m.name || '')) {
        isHair = true;
      }
      const std = m as THREE.MeshStandardMaterial;
      for (const tex of [std.map, std.normalMap, std.roughnessMap, std.metalnessMap, std.aoMap]) {
        if (tex) texSet.add(tex);
      }
    }
    if (isHair) hairTriangles += tris;
  });

  meshCount = Math.max(1, root.children.length > 0 ? 1 : primitiveCount);
  if (root.name && /Procedural/i.test(root.name)) {
    meshCount = primitiveCount;
  }

  return {
    meshCount,
    primitiveCount,
    triangleCount,
    bodyTriangles: Math.max(0, triangleCount - hairTriangles),
    hairTriangles,
    materialCount: matSet.size,
    textureCount: texSet.size,
    morphTargetCount,
  };
}

/**
 * Pure LOD tier computation with distance hysteresis.
 *   - Tier 0 (Hero / Studio close-up): < 3.6m (returns to 0 below 3.0m)
 *   - Tier 1 (Active Courtyard): 3.6m – 11.0m (returns to 1 below 9.5m)
 *   - Tier 2 (Sideline / Far): > 11.0m
 */
export function resolveHybridLodTier(
  distance: number,
  currentTier: 0 | 1 | 2
): 0 | 1 | 2 {
  if (currentTier === 0) {
    return distance > 3.6 ? (distance > 11.0 ? 2 : 1) : 0;
  }
  if (currentTier === 1) {
    if (distance < 3.0) return 0;
    if (distance > 11.0) return 2;
    return 1;
  }
  if (distance < 3.0) return 0;
  if (distance < 9.5) return 1;
  return 2;
}

/**
 * Updates active LOD tier, switches African hair LOD0/LOD1 cleanly, and toggles
 * tiny interior facial sub-meshes at far distance (>11m).
 */
export function updateHybridCharacterLOD(
  instance: HybridCharacterInstance,
  distance: number
): boolean {
  instance.lastLodDistance = distance;
  const nextTier = resolveHybridLodTier(distance, instance.activeLodTier);
  if (nextTier === instance.activeLodTier) {
    return false;
  }
  instance.activeLodTier = nextTier;
  instance.lodTransitionCount += 1;

  if (instance.attachedHair) {
    setSonkoHairLOD(instance.attachedHair, nextTier === 0 ? 0 : 1);
    const activeHairTris =
      instance.attachedHair.activeLod === 0
        ? instance.attachedHair.lod0Triangles
        : instance.attachedHair.lod1Triangles;
    instance.stats.hairTriangles = activeHairTris;
    instance.stats.triangleCount = instance.stats.bodyTriangles + activeHairTris;
  }

  instance.model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const mName = (mat?.name || '').toLowerCase();
    if (/eyelash|tongue|teeth/.test(mName)) {
      mesh.visible = nextTier < 2;
    }
  });
  return true;
}

function buildHandStoneSocket(
  slot: ChildStyle,
  bones: MappedRigBones,
  wrapper: THREE.Group,
  targetH: number,
  castShadow: boolean
) {
  const handStoneSocket = new THREE.Group();
  handStoneSocket.name = `HybridStoneSocket_${slot}`;
  const handStoneMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.036, 0.04, 0.016, 16),
    new THREE.MeshStandardMaterial({ color: '#8A817C', roughness: 0.58, metalness: 0.06 })
  );
  handStoneMesh.scale.set(1.18, 1, 0.94);
  handStoneMesh.castShadow = castShadow;
  handStoneSocket.add(handStoneMesh);

  if (bones.handR) {
    bones.handR.add(handStoneSocket);
    handStoneSocket.position.set(0, -0.045, 0.04);
  } else {
    wrapper.add(handStoneSocket);
    handStoneSocket.position.set(-0.22, targetH * 0.48, 0.18);
  }
  handStoneSocket.visible = false;
  return { handStoneSocket, handStoneMesh };
}

/**
 * Loads a hybrid GLB character with SCE-02 calibrated African skin, attached
 * scalp-conforming African hairstyle, Ara-verified natural posture rig, and
 * graceful fallback to the procedural generator on error.
 */
export async function loadHybridCharacterInstance(
  slot: ChildStyle,
  config: HybridCharacterAppearanceConfig,
  options: {
    tier?: HybridCharacterTier;
    textures: CompoundTextureLibrary;
    isSoftwareGl?: boolean;
    compactMobile?: boolean;
    phase?: number;
    enableSkinSSS?: boolean;
    forceFallback?: boolean;
    maxAnisotropy?: number;
  }
): Promise<HybridCharacterInstance> {
  const tier: HybridCharacterTier = options.tier ?? 'gameplay';
  const phase = options.phase ?? 1.4;
  const spec = getHybridAssetSpec(slot);
  const castShadow = !options.isSoftwareGl && !options.compactMobile;
  const outfitId: NamukasaOutfitId = config.outfitId ?? spec?.defaultOutfitId ?? 'modern_kitenge';

  if (!spec || options.forceFallback) {
    return buildProceduralFallbackInstance(
      slot,
      tier,
      outfitId,
      options.textures,
      Boolean(options.isSoftwareGl),
      Boolean(options.compactMobile),
      phase,
      options.forceFallback ? 'Fallback explicitly requested' : `No hybrid GLB registered for slot "${slot}"`
    );
  }

  const assetUrl = resolveHybridOutfitUrl(slot, outfitId, tier) ?? spec.gameplayUrl;
  const t0 = performance.now();

  try {
    const loaded = await load3DModelFromUrl(
      assetUrl,
      `${slot}_${outfitId}_${tier}.glb`,
      options.maxAnisotropy ?? 4
    );
    const loadMs = performance.now() - t0;
    const cacheHit = touchHybridCache(assetUrl, tier, loadMs);

    const model = loaded.scene;
    model.name = `HybridModel_${slot}_${outfitId}_${tier}`;

    model.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = true;
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
        mesh.frustumCulled = false;
      }
      if (isSharedResource(mesh.geometry)) {
        markAsSharedResource(mesh.geometry);
      }
    });

    const wrapper = new THREE.Group();
    wrapper.name = `HybridActor_${slot}_${outfitId}_${tier}`;
    wrapper.add(model);

    // Scale to exact SONKO slot height & ground feet at y = 0
    model.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(model);
    const rawSize = rawBox.getSize(new THREE.Vector3());
    const rawHeight = Math.max(0.01, rawSize.y);
    const scaleFactor = spec.targetHeightMeters / rawHeight;
    model.scale.multiplyScalar(scaleFactor);
    model.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(model);
    const centerX = (scaledBox.min.x + scaledBox.max.x) * 0.5;
    const centerZ = (scaledBox.min.z + scaledBox.max.z) * 0.5;
    model.position.set(-centerX, -scaledBox.min.y, -centerZ);

    const baseScale = model.scale.clone();

    applyHybridCharacterAppearance(model, config, {
      enableSkinSSS: options.enableSkinSSS !== false && !options.isSoftwareGl,
    });

    const { bones, bindQuats, hipsRestY, totalBoneCount, mappedBoneCount } =
      extractHybridRigBones(model);
    const morphState = createGLBMorphState(model, phase);

    // Use Ara-verified local-axis clips so arms rest naturally at sides and knees bend backward
    const animRig = createAraAnimationRig(model, bones, bindQuats, hipsRestY);
    // Advance mixer once at t=0 so the very first rendered frame is already relaxed (never A-pose!)
    animRig.mixer.update(0.001);

    const { handStoneSocket, handStoneMesh } = buildHandStoneSocket(
      slot,
      bones,
      wrapper,
      spec.targetHeightMeters,
      castShadow
    );

    // Attach selectable scalp-conforming African hairstyle onto Head bone
    let attachedHair: AttachedSonkoHair | null = null;
    if (bones.head) {
      attachedHair = attachSonkoHairstyle(bones.head, config.hairstyle ?? spec.defaultHairstyle, {
        hairHex: config.hairTintHex || spec.defaultColors.hairHex,
        accentHex: config.hairAccentHex || spec.defaultColors.hairAccentHex,
        castShadow,
      });
      setSonkoHairLOD(attachedHair, tier === 'studio' ? 0 : 1);
    }

    const measured = measureObject3DStats(model);
    telemetry.activeInstances += 1;

    const instance: HybridCharacterInstance = {
      slot,
      source: 'hybrid_glb',
      tier,
      outfitId,
      wrapper,
      model,
      bones,
      bindQuats,
      hipsRestY,
      animRig,
      morphState,
      attachedHair,
      handStoneSocket,
      handStoneMesh,
      modelHeight: spec.targetHeightMeters,
      baseScale,
      stats: {
        source: 'hybrid_glb',
        tier,
        outfitId,
        hairstyle: config.hairstyle ?? spec.defaultHairstyle,
        loadMs: +loadMs.toFixed(2),
        meshCount: measured.meshCount,
        primitiveCount: measured.primitiveCount,
        triangleCount: measured.triangleCount,
        bodyTriangles: measured.bodyTriangles,
        hairTriangles: measured.hairTriangles,
        boneCount: totalBoneCount,
        mappedBoneCount,
        materialCount: measured.materialCount,
        textureCount: measured.textureCount,
        morphTargetCount: measured.morphTargetCount,
        animationClipCount: animRig.clips.length,
        cacheHit,
      },
      activeLodTier: tier === 'studio' ? 0 : 1,
      lodTransitionCount: 0,
      lastLodDistance: 0,
      disposed: false,
    };

    applyHybridBodyProportions(instance, config);
    if (config.manualMorphWeights) {
      applyHybridManualMorphs(instance, config.manualMorphWeights);
    }

    return instance;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.warn(`[HybridCharacter] Falling back to procedural generator for "${slot}": ${reason}`);
    return buildProceduralFallbackInstance(
      slot,
      tier,
      outfitId,
      options.textures,
      Boolean(options.isSoftwareGl),
      Boolean(options.compactMobile),
      phase,
      reason
    );
  }
}

function buildProceduralFallbackInstance(
  slot: ChildStyle,
  tier: HybridCharacterTier,
  outfitId: NamukasaOutfitId,
  textures: CompoundTextureLibrary,
  isSoftwareGl: boolean,
  compactMobile: boolean,
  phase: number,
  reason: string
): HybridCharacterInstance {
  const t0 = performance.now();
  const model = createProceduralChildCharacter(slot, isSoftwareGl, textures, undefined, compactMobile);
  const loadMs = performance.now() - t0;

  const wrapper = new THREE.Group();
  wrapper.name = `ProceduralFallbackActor_${slot}`;
  wrapper.add(model);

  const { bones, bindQuats, hipsRestY, totalBoneCount, mappedBoneCount } = extractHybridRigBones(model);
  const morphState = createGLBMorphState(model, phase);
  const animRig = createCharacterAnimationRig(model, bones, bindQuats, hipsRestY);
  const targetH = getHybridAssetSpec(slot)?.targetHeightMeters ?? 1.31;
  const { handStoneSocket, handStoneMesh } = buildHandStoneSocket(
    slot,
    bones,
    wrapper,
    targetH,
    !isSoftwareGl && !compactMobile
  );

  const measured = measureObject3DStats(model);
  const hairContainer = model.getObjectByName('HairLODContainer');
  const h0 = hairContainer?.getObjectByName('HairLOD0');
  const hairTriangles =
    typeof h0?.userData.hairTriangles === 'number' ? h0.userData.hairTriangles : measured.hairTriangles;

  telemetry.activeInstances += 1;

  return {
    slot,
    source: 'procedural_fallback',
    tier,
    outfitId,
    wrapper,
    model,
    bones,
    bindQuats,
    hipsRestY,
    animRig,
    morphState,
    attachedHair: null,
    handStoneSocket,
    handStoneMesh,
    modelHeight: targetH,
    baseScale: model.scale.clone(),
    stats: {
      source: 'procedural_fallback',
      tier,
      outfitId,
      hairstyle: 'cornrows',
      loadMs: +loadMs.toFixed(2),
      meshCount: measured.primitiveCount,
      primitiveCount: measured.primitiveCount,
      triangleCount: measured.triangleCount,
      bodyTriangles: Math.max(0, measured.triangleCount - hairTriangles),
      hairTriangles,
      boneCount: totalBoneCount,
      mappedBoneCount,
      materialCount: measured.materialCount,
      textureCount: measured.textureCount,
      morphTargetCount: measured.morphTargetCount,
      animationClipCount: animRig.clips.length,
      cacheHit: false,
    },
    activeLodTier: 0,
    lodTransitionCount: 0,
    lastLodDistance: 0,
    fallbackReason: reason,
    disposed: false,
  };
}

/**
 * Deterministically stops mixer actions, disposes runtime African hair, detaches
 * stone socket clones, and releases owned resources while protecting shared caches.
 */
export function disposeHybridCharacterInstance(
  instance: HybridCharacterInstance | null | undefined
): void {
  if (!instance || instance.disposed) return;
  instance.disposed = true;
  instance.animRig.mixer.stopAllAction();
  instance.animRig.mixer.uncacheRoot(instance.model);

  if (instance.attachedHair) {
    disposeSonkoHair(instance.attachedHair.container);
    instance.attachedHair = null;
  }

  const customStone = instance.handStoneSocket.getObjectByName('CustomHandStone');
  if (customStone) {
    instance.handStoneSocket.remove(customStone);
  }
  if (instance.wrapper.parent) {
    instance.wrapper.parent.remove(instance.wrapper);
  }
  disposeLoadedModel(instance.wrapper);
  telemetry.activeInstances = Math.max(0, telemetry.activeInstances - 1);
  telemetry.disposedInstances += 1;
}

/**
 * SONKO Blender Character Foundation (BCF) Registry & Rig Calibration.
 *
 * Single source of truth for:
 *   - All 4 canonical SONKO cast members (`kato`, `namukasa`, `auma`, `ssemakula`)
 *   - Multi-LOD Blender GLB URLs (`lod0` Studio, `lod1` Gameplay, `lod2` Far)
 *   - Modular `Head`-local African hairstyle variant URLs (`afro`, `braids`, `bun`, `fade`)
 *   - Shared `SONKO_Rig_v1` + uploaded GLB bone extractor with precomputed bind-world quaternions
 */

import * as THREE from 'three';
import { ChildStyle } from './characters';
import { MappedRigBones } from './characterAnimations';
import { HairStyle } from '../game/types';
import { SonkoSkinToneId } from './sonkoSkinMaterial';

export type BlenderLodTier = 'lod0' | 'lod1' | 'lod2';

export interface BlenderCharacterSpec {
  slot: ChildStyle;
  displayName: string;
  sex: 'female' | 'male';
  ageGroup: 'child' | 'youth';
  targetHeightMeters: number;
  defaultSkinTone: SonkoSkinToneId;
  defaultHairStyle: HairStyle;
  /** Skull scale multiplier relative to the reference modular hair build (Namukasa). */
  hairHeadScale: [number, number, number];
  defaultColors: {
    skinHex: string;
    primaryHex: string;
    accentHex: string;
  };
  urls: {
    lod0: string;
    lod1: string;
    lod2: string;
    manifest: string;
  };
}

export const HAIR_STYLE_LABELS: Record<HairStyle, string> = {
  fade: 'Cropped Fade',
  afro: 'Rounded 4C Afro',
  bun: 'Twin Afro Puffs',
  braids: 'Braided Coils',
};

export function getHairGlbUrl(style: HairStyle): string {
  return `/assets/characters/hair/${style}.glb`;
}

export const BLENDER_CAST_REGISTRY: Record<ChildStyle, BlenderCharacterSpec> = {
  kato: {
    slot: 'kato',
    displayName: 'Kato',
    sex: 'male',
    ageGroup: 'child',
    targetHeightMeters: 1.34,
    defaultSkinTone: 'chestnut_neutral',
    defaultHairStyle: 'fade',
    hairHeadScale: [1.02, 1.01, 1.02],
    defaultColors: {
      skinHex: '#8E5A3E',
      primaryHex: '#C25522',
      accentHex: '#1F304D',
    },
    urls: {
      lod0: '/assets/characters/kato/kato_lod0.glb',
      lod1: '/assets/characters/kato/kato_lod1.glb',
      lod2: '/assets/characters/kato/kato_lod2.glb',
      manifest: '/assets/characters/kato/manifest.json',
    },
  },
  namukasa: {
    slot: 'namukasa',
    displayName: 'Namukasa',
    sex: 'female',
    ageGroup: 'child',
    targetHeightMeters: 1.31,
    defaultSkinTone: 'mahogany_warm',
    defaultHairStyle: 'afro',
    hairHeadScale: [1.0, 1.0, 1.0],
    defaultColors: {
      skinHex: '#844830',
      primaryHex: '#B64924',
      accentHex: '#1D2D4C',
    },
    urls: {
      lod0: '/assets/characters/namukasa/namukasa_lod0.glb',
      lod1: '/assets/characters/namukasa/namukasa_lod1.glb',
      lod2: '/assets/characters/namukasa/namukasa_lod2.glb',
      manifest: '/assets/characters/namukasa/manifest.json',
    },
  },
  auma: {
    slot: 'auma',
    displayName: 'Auma',
    sex: 'female',
    ageGroup: 'child',
    targetHeightMeters: 1.24,
    defaultSkinTone: 'deep_ebony_cool',
    defaultHairStyle: 'bun',
    hairHeadScale: [0.97, 0.96, 0.97],
    defaultColors: {
      skinHex: '#4E3127',
      primaryHex: '#CA8E23',
      accentHex: '#6E1D21',
    },
    urls: {
      lod0: '/assets/characters/auma/auma_lod0.glb',
      lod1: '/assets/characters/auma/auma_lod1.glb',
      lod2: '/assets/characters/auma/auma_lod2.glb',
      manifest: '/assets/characters/auma/manifest.json',
    },
  },
  ssemakula: {
    slot: 'ssemakula',
    displayName: 'Ssemakula',
    sex: 'male',
    ageGroup: 'youth',
    targetHeightMeters: 1.38,
    defaultSkinTone: 'umber_neutral',
    defaultHairStyle: 'braids',
    hairHeadScale: [1.03, 1.03, 1.04],
    defaultColors: {
      skinHex: '#613D2E',
      primaryHex: '#2E6C39',
      accentHex: '#2C2E33',
    },
    urls: {
      lod0: '/assets/characters/ssemakula/ssemakula_lod0.glb',
      lod1: '/assets/characters/ssemakula/ssemakula_lod1.glb',
      lod2: '/assets/characters/ssemakula/ssemakula_lod2.glb',
      manifest: '/assets/characters/ssemakula/manifest.json',
    },
  },
};

export function getCharacterSpec(slot: ChildStyle): BlenderCharacterSpec {
  return BLENDER_CAST_REGISTRY[slot] ?? BLENDER_CAST_REGISTRY.kato;
}

export function getCharacterGlbUrl(slot: ChildStyle, tier: BlenderLodTier = 'lod1'): string {
  return getCharacterSpec(slot).urls[tier];
}

export interface ExtractedSonkoRig {
  bones: MappedRigBones;
  bindQuats: Map<THREE.Bone, THREE.Quaternion>;
  bindWorldQuats: Map<THREE.Bone, THREE.Quaternion>;
  hipsRestY: number;
  totalBoneCount: number;
  mappedBoneCount: number;
  isSonkoRig: boolean;
  /** Extra arm lowering offset (radians) needed only when a custom GLB is authored in T-pose. */
  armRestTuckRad: number;
}

function matchBoneName(name: string, patterns: RegExp[]): boolean {
  const clean = name.replace(/mixamorig[:_]?/i, '');
  return patterns.some((re) => re.test(clean));
}

/**
 * Extracts standardized SONKO humanoid bones + bind local & character-space world
 * quaternions for both `SONKO_Rig_v1` Blender exports and uploaded custom GLBs.
 */
export function extractSonkoRigBones(root: THREE.Object3D): ExtractedSonkoRig {
  root.updateMatrixWorld(true);

  const allBones: THREE.Bone[] = [];
  let hasSonkoArmatureName = false;
  root.traverse((obj) => {
    if (obj.name === 'SONKO_Rig_v1') hasSonkoArmatureName = true;
    if ((obj as THREE.Bone).isBone) {
      allBones.push(obj as THREE.Bone);
    }
  });

  const find = (patterns: RegExp[], exclude?: RegExp) =>
    allBones.find((b) => matchBoneName(b.name, patterns) && (!exclude || !exclude.test(b.name)));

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
      (b) => leftRe.test(b.name) && /upper[_.]?arm|^arm[._-]|arm$/i.test(b.name) && !/fore|lower/i.test(b.name)
    ),
    foreArmL: allBones.find((b) => leftRe.test(b.name) && /fore[_.]?arm|lower[_.]?arm|elbow/i.test(b.name)),
    handL: allBones.find(
      (b) => leftRe.test(b.name) && /hand|wrist/i.test(b.name) && !/thumb|index|middle|ring|pinky/i.test(b.name)
    ),
    shoulderR: allBones.find((b) => rightRe.test(b.name) && /clavicle|shoulder/i.test(b.name)),
    upperArmR: allBones.find(
      (b) => rightRe.test(b.name) && /upper[_.]?arm|^arm[._-]|arm$/i.test(b.name) && !/fore|lower/i.test(b.name)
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

  // Compute bind world quaternions relative to `root` so animations work cleanly regardless of world wrapper rotation
  const rootWorldInv = new THREE.Quaternion();
  root.getWorldQuaternion(rootWorldInv);
  rootWorldInv.invert();

  const bindQuats = new Map<THREE.Bone, THREE.Quaternion>();
  const bindWorldQuats = new Map<THREE.Bone, THREE.Quaternion>();

  const recordBone = (b: THREE.Bone | undefined) => {
    if (!b || bindQuats.has(b)) return;
    bindQuats.set(b, b.quaternion.clone());
    const wq = new THREE.Quaternion();
    b.getWorldQuaternion(wq);
    wq.premultiply(rootWorldInv).normalize();
    bindWorldQuats.set(b, wq);
  };

  for (const b of Object.values(bones)) {
    recordBone(b);
  }
  // Also record LeftEye / RightEye / Jaw for saccades & jaw animation
  for (const eyeName of ['LeftEye', 'RightEye', 'LeftRealEye', 'RightRealEye', 'Jaw']) {
    const obj = root.getObjectByName(eyeName);
    if (obj && (obj as THREE.Bone).isBone) {
      recordBone(obj as THREE.Bone);
    }
  }

  // Measure whether upper arms are already lowered (~13 deg on SONKO_Rig_v1) or horizontal T-pose (Mixamo upload)
  let armRestTuckRad = 0;
  if (bones.upperArmL && bones.foreArmL) {
    const pUp = new THREE.Vector3();
    const pFore = new THREE.Vector3();
    bones.upperArmL.getWorldPosition(pUp);
    bones.foreArmL.getWorldPosition(pFore);
    const dir = pFore.sub(pUp).applyQuaternion(rootWorldInv);
    if (dir.lengthSq() > 1e-6) {
      dir.normalize();
      const angleFromDown = Math.acos(THREE.MathUtils.clamp(-dir.y, -1, 1));
      // SONKO_Rig_v1 has angleFromDown ~= 0.23 rad (13 deg). T-pose / 45 deg A-pose needs extra lowering!
      if (angleFromDown > 0.55) {
        armRestTuckRad = -(angleFromDown - 0.23);
      }
    }
  }

  const isSonkoRig =
    hasSonkoArmatureName ||
    (bones.hips?.name === 'Hips' &&
      bones.chest?.name === 'Spine2' &&
      Boolean(allBones.find((b) => b.name === 'LeftEye')));

  const mappedBoneCount = Object.values(bones).filter(Boolean).length;

  return {
    bones,
    bindQuats,
    bindWorldQuats,
    hipsRestY: bones.hips ? bones.hips.position.y : 0,
    totalBoneCount: allBones.length,
    mappedBoneCount,
    isSonkoRig,
    armRestTuckRad,
  };
}

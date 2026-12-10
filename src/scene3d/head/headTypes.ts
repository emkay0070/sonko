import * as THREE from 'three';
import { HEAD_MORPH_NAMES } from '../quadMeshCore';

export const EXTRA_EXPRESSION_MORPH_NAMES = [
  'mouthPucker',
  'noseSneerLeft',
  'noseSneerRight',
  'mouthUpperUp',
  'viseme_I',
  'viseme_U',
] as const;

export const HEAD_EXPRESSION_MORPH_NAMES = [
  ...HEAD_MORPH_NAMES,
  ...EXTRA_EXPRESSION_MORPH_NAMES,
] as const;

export type HeadExpressionMorphName = (typeof HEAD_EXPRESSION_MORPH_NAMES)[number];

/**
 * Legacy 13-axis facial identity morph keys preserved for API compatibility
 * with existing CharacterGeneratorOptions and CharacterStudio controls.
 */
export const FACIAL_IDENTITY_MORPH_NAMES = [
  'id_eyeSize',
  'id_eyeSpacing',
  'id_eyeTilt',
  'id_noseWidth',
  'id_noseBridge',
  'id_noseTip',
  'id_lipFullness',
  'id_mouthWidth',
  'id_cheekbone',
  'id_jawWidth',
  'id_chinShape',
  'id_foreheadHeight',
  'id_faceLength',
] as const;

export type FacialIdentityMorphName = (typeof FACIAL_IDENTITY_MORPH_NAMES)[number];
export type FacialIdentityDNA = Record<FacialIdentityMorphName, number>;

export const ALL_HEAD_MORPH_NAMES = [
  ...HEAD_EXPRESSION_MORPH_NAMES,
  ...FACIAL_IDENTITY_MORPH_NAMES,
] as const;

export const NEUTRAL_FACIAL_IDENTITY: FacialIdentityDNA = {
  id_eyeSize: 0,
  id_eyeSpacing: 0,
  id_eyeTilt: 0,
  id_noseWidth: 0,
  id_noseBridge: 0,
  id_noseTip: 0,
  id_lipFullness: 0,
  id_mouthWidth: 0,
  id_cheekbone: 0,
  id_jawWidth: 0,
  id_chinShape: 0,
  id_foreheadHeight: 0,
  id_faceLength: 0,
};

/**
 * Full continuous FacialDNA schema (~32 coupled anatomical & pigmentation parameters)
 * driving billions of coherent procedural African character identities without
 * distorting topology or producing broken facial proportions.
 */
export interface FacialDNA {
  // Cranial & Frame [-1..1]
  faceHeight: number;
  faceWidth: number;
  foreheadHeight: number;
  foreheadSlope: number;
  templeFullness: number;
  headDepth: number;

  // Cheek, Jaw & Chin [-1..1]
  jawWidth: number;
  jawAngle: number;
  chinWidth: number;
  chinProjection: number;
  chinCleft: number;
  cheekboneProminence: number;
  cheekFullness: number;

  // Eyes & Brows [-1..1]
  eyeSize: number;
  eyeHeightRatio: number;
  eyeSpacing: number;
  eyeDepth: number;
  eyeTilt: number;
  upperLidFullness: number;
  browHeight: number;
  browArch: number;
  browThickness: number;

  // Nose [-1..1]
  noseLength: number;
  noseBridgeWidth: number;
  noseBridgeHeight: number;
  noseTipProjection: number;
  noseTipTilt: number;
  nostrilWidth: number;

  // Mouth & Lips [-1..1]
  mouthWidth: number;
  upperLipFullness: number;
  lowerLipFullness: number;
  lipProjection: number;
  cupidsBow: number;
  mouthHeight: number;

  // Ears [-1..1]
  earScale: number;
  earFlare: number;

  // Surface Pigmentation & Hairline [0..1]
  undertoneWarmth: number;
  freckleDensity: number;
  cheekFlush: number;
  lipPigmentDepth: number;
  hairlineShape: number;
}

export type DnaMaskKey =
  | 'neck_lock'
  | 'cranium'
  | 'forehead'
  | 'temples'
  | 'face_width'
  | 'face_lower_height'
  | 'jaw_width'
  | 'jaw_angle'
  | 'chin_proj'
  | 'chin_width'
  | 'chin_cleft'
  | 'cheekbone_L'
  | 'cheekbone_R'
  | 'cheek_fullness'
  | 'submental'
  | 'eye_socket_L'
  | 'eye_socket_R'
  | 'upper_lid_L'
  | 'upper_lid_R'
  | 'lower_lid_L'
  | 'lower_lid_R'
  | 'lid_margin_L'
  | 'lid_margin_R'
  | 'brow_L'
  | 'brow_R'
  | 'glabella'
  | 'nose_whole'
  | 'nose_bridge'
  | 'nose_tip'
  | 'alar_L'
  | 'alar_R'
  | 'mouth_region'
  | 'upper_lip'
  | 'lower_lip'
  | 'cupids_bow'
  | 'mouth_corner_L'
  | 'mouth_corner_R'
  | 'oral_interior'
  | 'ear_L'
  | 'ear_R'
  | 'scalp_cap';

export type LandmarkKey =
  | 'neckSeam'
  | 'upperLidMarginL'
  | 'upperLidMarginR'
  | 'lowerLidMarginL'
  | 'lowerLidMarginR'
  | 'canthusInL'
  | 'canthusOutL'
  | 'canthusInR'
  | 'canthusOutR'
  | 'orbitCenterRefL'
  | 'orbitCenterRefR'
  | 'browPathL'
  | 'browPathR'
  | 'noseTip'
  | 'noseBridgeMid'
  | 'alarL'
  | 'alarR'
  | 'mouthCornerL'
  | 'mouthCornerR'
  | 'lipUpperMid'
  | 'lipLowerMid'
  | 'earMountL'
  | 'earMountR'
  | 'tmjL'
  | 'tmjR'
  | 'crownTop'
  | 'hairlineFront';

export interface CanonicalHeadBase {
  /** Number of unique topological vertices (before UV back-seam cloning) */
  vertexCount: number;
  /** Number of render vertices (with UV back-seam twins appended) */
  renderVertexCount: number;
  /** Normalized H=1.0 Three.js (+Y up, +Z front, +X char left) base positions for unique vertices */
  basePositions: Float32Array;
  /** Render-indexed UV coordinates (length renderVertexCount * 2) */
  renderUvs: Float32Array;
  /** Render-indexed bone indices (length renderVertexCount * 4) */
  renderSkinIndices: Uint16Array;
  /** Render-indexed bone weights (length renderVertexCount * 4) */
  renderSkinWeights: Float32Array;
  /** Triangulated indices for BufferGeometry: exterior skin group followed by oral interior group */
  indices: Uint32Array;
  /** Number of indices belonging to materialGroup 0 (HeadSkin); remainder is materialGroup 1 (MouthInterior) */
  exteriorIndexCount: number;
  /** Map from render vertex index -> unique topological vertex index (0..vertexCount-1) */
  renderToBaseVertex: Uint32Array;
  /** Map from unique topological vertex index -> list of render vertex indices (1 or 2 if UV-cloned) */
  baseToRenderVertices: number[][];
  /** Exact ordered 48 unique vertex indices along ny = 0.834 neck seam (i=0 at -Z back -> -X -> +Z -> +X) */
  neckSeamBaseIndices: Uint32Array;
  /** Smooth vertex region masks indexed by unique vertex id (0..vertexCount-1) */
  dnaMasks: Record<DnaMaskKey, Float32Array>;
  /** Landmark vertex index lists referencing unique vertex ids */
  landmarks: Record<LandmarkKey, number[]>;
  /** Vertex indices belonging to the upper cranial scalp dome for fast hair surface projection */
  scalpVertexIndices: Uint32Array;
  /** Ordered hairline perimeter vertex indices */
  hairlineLoopIndices: Uint32Array;
  /** Triangle index triples referencing unique vertex ids (for computing smooth vertex normals) */
  baseTriangles: Uint32Array;
}

export interface ScalpSurfaceSample {
  point: THREE.Vector3;
  normal: THREE.Vector3;
}

/**
 * Authoritative anatomical contract extracted directly from the deformed HeadMesh rest geometry.
 * Every eye, eyelash, tear meniscus, eyebrow, ear mount, dental arch, tongue, TMJ pivot, and
 * hairstyle reads exclusively from ResolvedHeadLandmarks in Head-bone local space.
 */
export interface ResolvedHeadLandmarks {
  headBoneOrigin: THREE.Vector3;
  scaleH: number;
  // Eyes & Orbital Frames (in Head-bone local coordinates)
  eyeSocketCenterL: THREE.Vector3;
  eyeSocketCenterR: THREE.Vector3;
  eyeballRadiusL: number;
  eyeballRadiusR: number;
  eyeScaleVecL: THREE.Vector3;
  eyeScaleVecR: THREE.Vector3;
  eyeForwardL: THREE.Vector3;
  eyeForwardR: THREE.Vector3;
  eyeRotYL: number;
  eyeRotYR: number;
  upperLidMarginCurveL: THREE.Vector3[];
  upperLidMarginCurveR: THREE.Vector3[];
  lowerLidMarginCurveL: THREE.Vector3[];
  lowerLidMarginCurveR: THREE.Vector3[];
  canthusInnerL: THREE.Vector3;
  canthusOuterL: THREE.Vector3;
  canthusInnerR: THREE.Vector3;
  canthusOuterR: THREE.Vector3;
  // Brows
  browSplineL: THREE.Vector3[];
  browSplineR: THREE.Vector3[];
  // Nose & Ears
  noseTip: THREE.Vector3;
  noseBridgeMid: THREE.Vector3;
  alarL: THREE.Vector3;
  alarR: THREE.Vector3;
  earMountL: THREE.Vector3;
  earMountR: THREE.Vector3;
  // Oral Interior & TMJ Jaw
  oralCenter: THREE.Vector3;
  mouthCornerL: THREE.Vector3;
  mouthCornerR: THREE.Vector3;
  mouthWidthScale: number;
  upperGumAnchor: THREE.Vector3;
  tmjPivot: THREE.Vector3;
  // Cranium & Hairline
  crownTop: THREE.Vector3;
  hairCenter: THREE.Vector3;
  scalpRadii: THREE.Vector3;
  hairlineCurve: THREE.Vector3[];
  scalpSampleSurface: (dirX: number, dirY: number, dirZ: number) => ScalpSurfaceSample;
}

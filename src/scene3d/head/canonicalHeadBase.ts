import * as THREE from 'three';
import {
  blendSkinWeights,
  normalizeSkinWeights,
  QuadMeshBuilder,
  RIG_BONE_IDX,
  SkinWeightPair,
  stitchColumnRingQuads,
} from '../quadMeshCore';
import {
  CanonicalHeadBase,
  DnaMaskKey,
  LandmarkKey,
} from './headTypes';

export const CANONICAL_NECK_CTRL_COUNT = 24;
export const CANONICAL_NECK_SEAM_COUNT = 48;
export const CANONICAL_NECK_Y = 0.834;
export const CANONICAL_NECK_CZ = 0.008;
export const CANONICAL_NECK_RX = 0.0252;
export const CANONICAL_NECK_RZ = 0.0272;

export const CANONICAL_EYE_X = 0.0216;
export const CANONICAL_EYE_Y = 0.9160;
export const CANONICAL_EYE_Z = 0.0568;
export const CANONICAL_EYE_RADIUS = 0.0094;

export const CANONICAL_MOUTH_Y = 0.8705;
export const CANONICAL_MOUTH_Z = 0.0642;
export const CANONICAL_TMJ_Y = 0.892;
export const CANONICAL_TMJ_Z = 0.012;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = THREE.MathUtils.clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

function gaussian(x: number, mu: number, sigma: number): number {
  const d = (x - mu) / Math.max(1e-6, sigma);
  return Math.exp(-0.5 * d * d);
}

/**
 * Computes exact unsubdivided (N=24) canonical neck ring coordinate for index c in [0..23].
 * Convention matches subdivisionBody.ts addRadialRing:
 * c=0: Back (-Z), c=6: Right (-X), c=12: Front (+Z), c=18: Left (+X).
 */
export function getCanonicalNeckCtrlPos(c: number, U = 1.0): [number, number, number] {
  const u = (c % CANONICAL_NECK_CTRL_COUNT) / CANONICAL_NECK_CTRL_COUNT;
  const theta = Math.PI + u * Math.PI * 2;
  return [
    Math.sin(theta) * CANONICAL_NECK_RX * U,
    CANONICAL_NECK_Y * U,
    (CANONICAL_NECK_CZ + Math.cos(theta) * CANONICAL_NECK_RZ) * U,
  ];
}

/**
 * Exact 48 subdivided boundary coordinates produced by 1-pass Catmull-Clark
 * open-boundary smoothing (0.75 * P + 0.125 * prev + 0.125 * next, and 0.5 * (Pa + Pb)).
 */
export function getCanonicalNeckSeamPositions(U = 1.0): Float32Array {
  const out = new Float32Array(CANONICAL_NECK_SEAM_COUNT * 3);
  const ctrl: Array<[number, number, number]> = [];
  for (let c = 0; c < CANONICAL_NECK_CTRL_COUNT; c++) {
    ctrl.push(getCanonicalNeckCtrlPos(c, U));
  }
  for (let c = 0; c < CANONICAL_NECK_CTRL_COUNT; c++) {
    const prev = ctrl[(c + CANONICAL_NECK_CTRL_COUNT - 1) % CANONICAL_NECK_CTRL_COUNT];
    const curr = ctrl[c];
    const next = ctrl[(c + 1) % CANONICAL_NECK_CTRL_COUNT];

    const iEven = c * 2;
    out[iEven * 3] = 0.75 * curr[0] + 0.125 * (prev[0] + next[0]);
    out[iEven * 3 + 1] = 0.75 * curr[1] + 0.125 * (prev[1] + next[1]);
    out[iEven * 3 + 2] = 0.75 * curr[2] + 0.125 * (prev[2] + next[2]);

    const iOdd = c * 2 + 1;
    out[iOdd * 3] = 0.5 * (curr[0] + next[0]);
    out[iOdd * 3 + 1] = 0.5 * (curr[1] + next[1]);
    out[iOdd * 3 + 2] = 0.5 * (curr[2] + next[2]);
  }
  return out;
}

const ALL_DNA_MASK_KEYS: DnaMaskKey[] = [
  'neck_lock',
  'cranium',
  'forehead',
  'temples',
  'face_width',
  'face_lower_height',
  'jaw_width',
  'jaw_angle',
  'chin_proj',
  'chin_width',
  'chin_cleft',
  'cheekbone_L',
  'cheekbone_R',
  'cheek_fullness',
  'submental',
  'eye_socket_L',
  'eye_socket_R',
  'upper_lid_L',
  'upper_lid_R',
  'lower_lid_L',
  'lower_lid_R',
  'lid_margin_L',
  'lid_margin_R',
  'brow_L',
  'brow_R',
  'glabella',
  'nose_whole',
  'nose_bridge',
  'nose_tip',
  'alar_L',
  'alar_R',
  'mouth_region',
  'upper_lip',
  'lower_lip',
  'cupids_bow',
  'mouth_corner_L',
  'mouth_corner_R',
  'oral_interior',
  'ear_L',
  'ear_R',
  'scalp_cap',
];

type MaskMap = Record<DnaMaskKey, number>;
function emptyMaskMap(): MaskMap {
  const m = {} as MaskMap;
  for (const k of ALL_DNA_MASK_KEYS) m[k] = 0;
  return m;
}

interface CanonicalCtrlMeta {
  isOralInterior: boolean;
  isScalp: boolean;
  isHairline: boolean;
  mouthSealSign: -1 | 0 | 1 | 2;
  neckSeamSlot: number; // 0..23 for ctrl neck ring, -1 otherwise
  neckCtrlMidSlot: number; // for even/odd neck midpoint ordering after subdivision
  masks: MaskMap;
  tags: LandmarkKey[];
}

/**
 * Subdivides a QuadMeshBuilder cleanly while preserving UV wrap seam,
 * per-vertex DNA masks, oral interior face tags, and exact landmark ancestry.
 */
function subdivideCanonicalHeadQuadMesh(
  src: QuadMeshBuilder,
  srcMeta: CanonicalCtrlMeta[],
  srcFaceInterior: boolean[]
): {
  qm: QuadMeshBuilder;
  meta: CanonicalCtrlMeta[];
  faceInterior: boolean[];
} {
  const nVerts = src.vertices.length;
  const nFaces = src.faces.length;

  interface EdgeRec {
    v0: number;
    v1: number;
    faces: number[];
    index: number;
  }
  const edgeMap = new Map<string, EdgeRec>();
  const edgeList: EdgeRec[] = [];
  const vertFaces: number[][] = Array.from({ length: nVerts }, () => []);
  const vertEdges: number[][] = Array.from({ length: nVerts }, () => []);
  const getEdgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

  const avgUWrapped = (us: number[]): number => {
    let minU = Infinity;
    let maxU = -Infinity;
    for (const u of us) {
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
    }
    const crossSeam = maxU - minU > 0.5;
    let sum = 0;
    for (const u of us) {
      sum += crossSeam && u < 0.5 ? u + 1 : u;
    }
    const res = sum / us.length;
    return res >= 1 ? res - 1 : res;
  };

  const blendMasks = (items: Array<{ m: MaskMap; w: number }>): MaskMap => {
    const out = emptyMaskMap();
    for (const k of ALL_DNA_MASK_KEYS) {
      let acc = 0;
      for (const it of items) acc += it.m[k] * it.w;
      out[k] = THREE.MathUtils.clamp(acc, 0, 1);
    }
    return out;
  };

  const facePointsPos: THREE.Vector3[] = new Array(nFaces);
  const facePointsUv: THREE.Vector2[] = new Array(nFaces);
  const facePointsWgt: SkinWeightPair[][] = new Array(nFaces);
  const facePointsMeta: CanonicalCtrlMeta[] = new Array(nFaces);

  for (let f = 0; f < nFaces; f++) {
    const quad = src.faces[f];
    const fpPos = new THREE.Vector3();
    let fpV = 0;
    const fUs: number[] = [];
    const wItems: Array<{ weights: SkinWeightPair[]; factor: number }> = [];
    const mItems: Array<{ m: MaskMap; w: number }> = [];
    let interiorCount = 0;
    let scalpCount = 0;

    for (let k = 0; k < 4; k++) {
      const vi = quad[k];
      const v = src.vertices[vi];
      const vm = srcMeta[vi];
      fpPos.add(v.pos);
      fpV += v.uv.y;
      fUs.push(v.uv.x);
      wItems.push({ weights: v.weights, factor: 0.25 });
      mItems.push({ m: vm.masks, w: 0.25 });
      if (vm.isOralInterior) interiorCount++;
      if (vm.isScalp) scalpCount++;
      vertFaces[vi].push(f);

      const vj = quad[(k + 1) % 4];
      const key = getEdgeKey(vi, vj);
      let rec = edgeMap.get(key);
      if (!rec) {
        rec = { v0: Math.min(vi, vj), v1: Math.max(vi, vj), faces: [], index: edgeList.length };
        edgeMap.set(key, rec);
        edgeList.push(rec);
        vertEdges[rec.v0].push(rec.index);
        vertEdges[rec.v1].push(rec.index);
      }
      rec.faces.push(f);
    }

    fpPos.multiplyScalar(0.25);
    facePointsPos[f] = fpPos;
    facePointsUv[f] = new THREE.Vector2(avgUWrapped(fUs), fpV * 0.25);
    facePointsWgt[f] = blendSkinWeights(wItems);
    facePointsMeta[f] = {
      isOralInterior: interiorCount >= 3 || srcFaceInterior[f],
      isScalp: scalpCount >= 3,
      isHairline: false,
      mouthSealSign: 0,
      neckSeamSlot: -1,
      neckCtrlMidSlot: -1,
      masks: blendMasks(mItems),
      tags: [],
    };
  }

  const out = new QuadMeshBuilder();
  const outMeta: CanonicalCtrlMeta[] = [];
  const outFaceInterior: boolean[] = [];

  // 1. Face points
  for (let f = 0; f < nFaces; f++) {
    out.vertices.push({
      pos: facePointsPos[f],
      uv: facePointsUv[f],
      weights: facePointsWgt[f],
    });
    outMeta.push(facePointsMeta[f]);
  }

  // 2. Edge points
  const edgeOffset = nFaces;
  for (let e = 0; e < edgeList.length; e++) {
    const rec = edgeList[e];
    const va = src.vertices[rec.v0];
    const vb = src.vertices[rec.v1];
    const ma = srcMeta[rec.v0];
    const mb = srcMeta[rec.v1];
    const pos = new THREE.Vector3().addVectors(va.pos, vb.pos);
    let u: number;
    let v: number;
    let masks: MaskMap;

    if (rec.faces.length === 2) {
      const f0 = rec.faces[0];
      const f1 = rec.faces[1];
      pos.add(facePointsPos[f0]).add(facePointsPos[f1]).multiplyScalar(0.25);
      u = avgUWrapped([va.uv.x, vb.uv.x, facePointsUv[f0].x, facePointsUv[f1].x]);
      v = (va.uv.y + vb.uv.y + facePointsUv[f0].y + facePointsUv[f1].y) * 0.25;
      masks = blendMasks([
        { m: ma.masks, w: 0.25 },
        { m: mb.masks, w: 0.25 },
        { m: facePointsMeta[f0].masks, w: 0.25 },
        { m: facePointsMeta[f1].masks, w: 0.25 },
      ]);
    } else {
      pos.multiplyScalar(0.5);
      u = avgUWrapped([va.uv.x, vb.uv.x]);
      v = (va.uv.y + vb.uv.y) * 0.5;
      masks = blendMasks([
        { m: ma.masks, w: 0.5 },
        { m: mb.masks, w: 0.5 },
      ]);
    }

    // Inherit matching landmark tags ONLY when both endpoints share a curve tag
    const sharedTags: LandmarkKey[] = [];
    for (const t of ma.tags) {
      if (t !== 'neckSeam' && mb.tags.includes(t)) {
        sharedTags.push(t);
      }
    }

    // Neck seam midpoint ordering: slot = min(a,b)*2 + 1 (or 47 for wrap 23..0)
    let neckSeamSlot = -1;
    if (ma.neckCtrlMidSlot >= 0 && mb.neckCtrlMidSlot >= 0) {
      const a = ma.neckCtrlMidSlot;
      const b = mb.neckCtrlMidSlot;
      if ((a + 1) % CANONICAL_NECK_CTRL_COUNT === b) neckSeamSlot = a * 2 + 1;
      else if ((b + 1) % CANONICAL_NECK_CTRL_COUNT === a) neckSeamSlot = b * 2 + 1;
      if (neckSeamSlot >= 0) sharedTags.push('neckSeam');
    }

    out.vertices.push({
      pos,
      uv: new THREE.Vector2(u, v),
      weights: blendSkinWeights([
        { weights: va.weights, factor: 0.5 },
        { weights: vb.weights, factor: 0.5 },
      ]),
    });
    const edgeSealSign: -1 | 0 | 1 | 2 =
      ma.mouthSealSign !== 0 && mb.mouthSealSign !== 0
        ? ma.mouthSealSign === 2
          ? mb.mouthSealSign
          : mb.mouthSealSign === 2
            ? ma.mouthSealSign
            : ma.mouthSealSign === mb.mouthSealSign
              ? ma.mouthSealSign
              : 0
        : 0;

    outMeta.push({
      isOralInterior: ma.isOralInterior && mb.isOralInterior,
      isScalp: ma.isScalp && mb.isScalp,
      isHairline: ma.isHairline && mb.isHairline,
      mouthSealSign: edgeSealSign,
      neckSeamSlot,
      neckCtrlMidSlot: -1,
      masks,
      tags: sharedTags,
    });
  }

  // 3. Updated original vertices
  const vertOffset = nFaces + edgeList.length;
  for (let vi = 0; vi < nVerts; vi++) {
    const orig = src.vertices[vi];
    const om = srcMeta[vi];
    const adjEdges = vertEdges[vi];
    const adjFaces = vertFaces[vi];
    const boundaryEdges = adjEdges.filter((ei) => edgeList[ei].faces.length === 1);

    const newPos = new THREE.Vector3();
    if (boundaryEdges.length >= 2) {
      newPos.copy(orig.pos).multiplyScalar(0.75);
      for (let k = 0; k < 2; k++) {
        const er = edgeList[boundaryEdges[k]];
        const other = er.v0 === vi ? src.vertices[er.v1] : src.vertices[er.v0];
        newPos.addScaledVector(other.pos, 0.125);
      }
    } else if (adjFaces.length >= 3 && adjEdges.length === adjFaces.length) {
      const n = adjFaces.length;
      const F = new THREE.Vector3();
      for (const fi of adjFaces) F.add(facePointsPos[fi]);
      F.multiplyScalar(1 / n);

      const R = new THREE.Vector3();
      for (const ei of adjEdges) {
        const er = edgeList[ei];
        R.addScaledVector(src.vertices[er.v0].pos, 0.5);
        R.addScaledVector(src.vertices[er.v1].pos, 0.5);
      }
      R.multiplyScalar(1 / n);

      newPos
        .addScaledVector(F, 1 / n)
        .addScaledVector(R, 2 / n)
        .addScaledVector(orig.pos, (n - 3) / n);
    } else {
      newPos.copy(orig.pos);
    }

    out.vertices.push({
      pos: newPos,
      uv: orig.uv.clone(),
      weights: orig.weights,
    });
    outMeta.push({
      isOralInterior: om.isOralInterior,
      isScalp: om.isScalp,
      isHairline: om.isHairline,
      mouthSealSign: om.mouthSealSign ?? 0,
      neckSeamSlot: om.neckCtrlMidSlot >= 0 ? om.neckCtrlMidSlot * 2 : -1,
      neckCtrlMidSlot: -1,
      masks: { ...om.masks },
      tags: [...om.tags],
    });
  }

  // 4. Child quads
  const getEdgeVertIdx = (a: number, b: number) => edgeOffset + edgeMap.get(getEdgeKey(a, b))!.index;
  for (let f = 0; f < nFaces; f++) {
    const [v0, v1, v2, v3] = src.faces[f];
    const fIdx = f;
    const e01 = getEdgeVertIdx(v0, v1);
    const e12 = getEdgeVertIdx(v1, v2);
    const e23 = getEdgeVertIdx(v2, v3);
    const e30 = getEdgeVertIdx(v3, v0);
    const isInt = srcFaceInterior[f];

    out.addQuad(vertOffset + v0, e01, fIdx, e30);
    outFaceInterior.push(isInt);
    out.addQuad(e01, vertOffset + v1, e12, fIdx);
    outFaceInterior.push(isInt);
    out.addQuad(fIdx, e12, vertOffset + v2, e23);
    outFaceInterior.push(isInt);
    out.addQuad(e30, fIdx, e23, vertOffset + v3);
    outFaceInterior.push(isInt);
  }

  return { qm: out, meta: outMeta, faceInterior: outFaceInterior };
}

/**
 * Evaluates dedicated facial pelt UV unwrap (1024x1024 HeadSkin):
 * - Anterior face (|angle| < 52 deg) expands to ~66% of UV width for crisp lid/lip/pore texels
 * - Single clean back-midline seam at u = 0 <-> 1
 * - Ears project cleanly around lateral margins (u ~ 0.14 / 0.86) without overlapping cheeks
 */
function evalCanonicalFacePeltUV(
  x: number,
  y: number,
  z: number,
  earBlend = 0,
  earSide: -1 | 0 | 1 = 0
): [number, number] {
  const cz = 0.004;
  const angleFromFront = Math.atan2(x, z - cz); // 0 = front +Z, +/-PI = back -Z
  const absA = Math.abs(angleFromFront);
  const signA = Math.sign(angleFromFront || 1);

  // Non-linear azimuthal stretch dedicating central U [0.20..0.80] to anterior face
  let u: number;
  if (absA <= 0.92) {
    // [-53 deg .. +53 deg] -> [0.22 .. 0.78]
    u = 0.5 + (angleFromFront / 0.92) * 0.28;
  } else {
    const tBack = (absA - 0.92) / (Math.PI - 0.92);
    u = 0.5 + signA * (0.28 + Math.pow(tBack, 0.9) * 0.22);
  }

  // Push protruding ear pinna gently outward into lateral UV space to prevent cheek stretch
  if (earBlend > 0 && earSide !== 0) {
    u = THREE.MathUtils.lerp(u, earSide > 0 ? 0.87 : 0.13, earBlend * 0.42);
  }

  // Non-linear vertical magnification across mouth/nose/eyes (0.852..0.938)
  const yNorm = THREE.MathUtils.clamp((y - 0.834) / (1.0 - 0.834), 0, 1);
  let v: number;
  if (yNorm < 0.12) {
    v = (yNorm / 0.12) * 0.12;
  } else if (yNorm < 0.68) {
    const tf = (yNorm - 0.12) / (0.68 - 0.12);
    v = 0.12 + tf * 0.64;
  } else {
    const tc = (yNorm - 0.68) / (1.0 - 0.68);
    v = 0.76 + tc * 0.22;
  }

  return [THREE.MathUtils.clamp(u, 0.001, 0.999), THREE.MathUtils.clamp(v, 0.02, 0.985)];
}

/**
 * Evaluates clean smooth FacialDNA masks from canonical unit-space coordinates & region flags.
 */
function evalDnaMasksForPoint(
  x: number,
  y: number,
  z: number,
  opts?: {
    neckLock?: number;
    eyeSide?: -1 | 1;
    lidRole?: 'upper' | 'lower' | 'marginUpper' | 'marginLower' | 'socket';
    oralInterior?: boolean;
    mouthPart?: 'upper' | 'lower' | 'cornerL' | 'cornerR' | 'interior' | 'seal';
    nosePart?: 'bridge' | 'tip' | 'alarL' | 'alarR';
    earSide?: -1 | 1;
    scalp?: boolean;
  }
): MaskMap {
  const m = emptyMaskMap();

  // Strict zeroing lock on neck seam & immediate collar transition
  const seamLock = opts?.neckLock ?? smoothstep(0.840, 0.834, y);
  m.neck_lock = seamLock;
  const free = 1 - seamLock;
  const front = smoothstep(0.0, 0.036, z);
  const upperHead = smoothstep(0.842, 0.865, y);

  // Cranium & overall frame
  m.cranium = free * smoothstep(0.905, 0.955, y);
  m.forehead = free * front * smoothstep(0.922, 0.952, y) * (1 - smoothstep(0.974, 0.992, y));
  m.temples =
    free *
    gaussian(Math.abs(x), 0.048, 0.012) *
    gaussian(y, 0.924, 0.018) *
    smoothstep(-0.01, 0.032, z);
  m.face_width = free * upperHead * smoothstep(-0.02, 0.02, z) * smoothstep(0.006, 0.04, Math.abs(x));
  m.face_lower_height = free * smoothstep(0.838, 0.855, y) * (1 - smoothstep(0.892, 0.916, y));

  // Jaw, chin, cheekbones & cheeks
  m.jaw_width =
    free *
    smoothstep(0.837, 0.852, y) *
    (1 - smoothstep(0.885, 0.905, y)) *
    smoothstep(0.014, 0.044, Math.abs(x));
  m.jaw_angle =
    free *
    gaussian(Math.abs(x), 0.042, 0.012) *
    gaussian(y, 0.862, 0.012) *
    smoothstep(-0.018, 0.022, z);
  m.chin_proj = free * front * gaussian(x, 0, 0.018) * gaussian(y, 0.850, 0.009);
  m.chin_width =
    free *
    front *
    gaussian(y, 0.849, 0.009) *
    smoothstep(0.004, 0.022, Math.abs(x)) *
    (1 - smoothstep(0.032, 0.048, Math.abs(x)));
  m.chin_cleft = free * front * gaussian(x, 0, 0.0042) * gaussian(y, 0.849, 0.0048);
  m.submental = free * gaussian(x, 0, 0.026) * gaussian(y, 0.841, 0.0045) * smoothstep(0.01, 0.045, z);

  m.cheekbone_L = free * front * gaussian(x, 0.034, 0.012) * gaussian(y, 0.898, 0.010);
  m.cheekbone_R = free * front * gaussian(x, -0.034, 0.012) * gaussian(y, 0.898, 0.010);
  m.cheek_fullness =
    free *
    front *
    (gaussian(x, 0.029, 0.014) + gaussian(x, -0.029, 0.014)) *
    gaussian(y, 0.884, 0.014);

  // Orbits & Brows (smooth continuous field across eyePerim so DNA deformations never create a rectangular step)
  const eyeSocketField = (side: -1 | 1) =>
    free * front * gaussian(x, side * CANONICAL_EYE_X, 0.0165) * gaussian(y, CANONICAL_EYE_Y, 0.0125);
  m.eye_socket_L = eyeSocketField(1);
  m.eye_socket_R = eyeSocketField(-1);

  if (opts?.eyeSide === 1) {
    if (opts.lidRole === 'upper' || opts.lidRole === 'marginUpper') m.upper_lid_L = free;
    if (opts.lidRole === 'lower' || opts.lidRole === 'marginLower') m.lower_lid_L = free;
    if (opts.lidRole === 'marginUpper' || opts.lidRole === 'marginLower') m.lid_margin_L = free;
  } else if (opts?.eyeSide === -1) {
    if (opts.lidRole === 'upper' || opts.lidRole === 'marginUpper') m.upper_lid_R = free;
    if (opts.lidRole === 'lower' || opts.lidRole === 'marginLower') m.lower_lid_R = free;
    if (opts.lidRole === 'marginUpper' || opts.lidRole === 'marginLower') m.lid_margin_R = free;
  }

  m.brow_L = free * front * gaussian(x, CANONICAL_EYE_X * 1.02, 0.016) * gaussian(y, 0.934, 0.0075);
  m.brow_R = free * front * gaussian(x, -CANONICAL_EYE_X * 1.02, 0.016) * gaussian(y, 0.934, 0.0075);
  m.glabella = free * front * gaussian(x, 0, 0.0085) * gaussian(y, 0.925, 0.009);

  // Nose
  m.nose_whole =
    free * front * gaussian(x, 0, 0.016) * smoothstep(0.881, 0.887, y) * (1 - smoothstep(0.916, 0.926, y));
  m.nose_bridge =
    free * front * gaussian(x, 0, 0.0075) * smoothstep(0.896, 0.904, y) * (1 - smoothstep(0.919, 0.927, y));
  m.nose_tip = free * front * gaussian(x, 0, 0.0085) * gaussian(y, 0.8945, 0.0062);
  m.alar_L = free * front * gaussian(x, 0.0095, 0.0052) * gaussian(y, 0.8895, 0.0048);
  m.alar_R = free * front * gaussian(x, -0.0095, 0.0052) * gaussian(y, 0.8895, 0.0048);

  if (opts?.nosePart === 'bridge') m.nose_bridge = Math.max(m.nose_bridge, free);
  if (opts?.nosePart === 'tip') m.nose_tip = Math.max(m.nose_tip, free);
  if (opts?.nosePart === 'alarL') m.alar_L = Math.max(m.alar_L, free);
  if (opts?.nosePart === 'alarR') m.alar_R = Math.max(m.alar_R, free);

  // Mouth & Lips (strictly keep lip contact seal locked vertically when lip fullness varies!)
  const isSeal = opts?.mouthPart === 'seal' || opts?.oralInterior;
  const sealLock = isSeal ? 0 : smoothstep(0.0008, 0.0024, Math.abs(y - CANONICAL_MOUTH_Y));
  m.mouth_region = free * front * gaussian(x, 0, 0.022) * gaussian(y, CANONICAL_MOUTH_Y, 0.012);
  m.upper_lip =
    free *
    front *
    sealLock *
    gaussian(x, 0, 0.017) *
    gaussian(y, 0.8742, 0.0038);
  m.lower_lip =
    free *
    front *
    sealLock *
    gaussian(x, 0, 0.016) *
    gaussian(y, 0.8655, 0.0042);
  m.cupids_bow = free * front * sealLock * gaussian(x, 0, 0.0085) * gaussian(y, 0.8755, 0.0030);
  m.mouth_corner_L = free * front * gaussian(x, 0.0178, 0.0058) * gaussian(y, CANONICAL_MOUTH_Y, 0.0048);
  m.mouth_corner_R = free * front * gaussian(x, -0.0178, 0.0058) * gaussian(y, CANONICAL_MOUTH_Y, 0.0048);
  m.oral_interior = opts?.oralInterior ? free : 0;

  if (opts?.mouthPart === 'upper') m.upper_lip = Math.max(m.upper_lip, free);
  if (opts?.mouthPart === 'lower') m.lower_lip = Math.max(m.lower_lip, free);
  if (opts?.mouthPart === 'cornerL') m.mouth_corner_L = Math.max(m.mouth_corner_L, free);
  if (opts?.mouthPart === 'cornerR') m.mouth_corner_R = Math.max(m.mouth_corner_R, free);

  // Ears & Scalp
  m.ear_L = opts?.earSide === 1 ? free : 0;
  m.ear_R = opts?.earSide === -1 ? free : 0;
  m.scalp_cap = opts?.scalp ? free : free * smoothstep(0.955, 0.975, y);

  return m;
}

/**
 * Evaluates anatomically sculpted neutral reference head surface at (theta, ny).
 * Strictly neutral expression: level oral commissures, gentle rounded chin, soft cheek apples,
 * rounded nasal dorsum and soft brow ridge.
 */
function evalCanonicalGridPoint(theta: number, ny: number): [number, number, number] {
  // Smooth anatomical sagittal/coronal profile curve from submental (0.840) -> hairline (0.962)
  const stations = [
    { ny: 0.840, rx: 0.0278, rz: 0.0322, cz: 0.0076 },
    { ny: 0.849, rx: 0.0378, rz: 0.0536, cz: 0.0114 },
    { ny: 0.858, rx: 0.0448, rz: 0.0566, cz: 0.0090 },
    { ny: 0.8645, rx: 0.0484, rz: 0.0604, cz: 0.0082 },
    { ny: 0.8705, rx: 0.0502, rz: 0.0616, cz: 0.0076 },
    { ny: 0.8765, rx: 0.0516, rz: 0.0622, cz: 0.0070 },
    { ny: 0.884, rx: 0.0528, rz: 0.0628, cz: 0.0062 },
    { ny: 0.8915, rx: 0.0540, rz: 0.0636, cz: 0.0052 },
    { ny: 0.899, rx: 0.0556, rz: 0.0650, cz: 0.0040 },
    { ny: 0.908, rx: 0.0568, rz: 0.0660, cz: 0.0028 },
    { ny: 0.9165, rx: 0.0574, rz: 0.0668, cz: 0.0018 },
    { ny: 0.9255, rx: 0.0574, rz: 0.0672, cz: 0.0012 },
    { ny: 0.935, rx: 0.0570, rz: 0.0672, cz: 0.0006 },
    { ny: 0.950, rx: 0.0558, rz: 0.0658, cz: -0.0004 },
    { ny: 0.962, rx: 0.0534, rz: 0.0634, cz: -0.0014 },
  ];

  let s0 = stations[0];
  let s1 = stations[stations.length - 1];
  let frac = 0;
  for (let i = 0; i < stations.length - 1; i++) {
    if (ny <= stations[i + 1].ny || i === stations.length - 2) {
      s0 = stations[i];
      s1 = stations[i + 1];
      frac = THREE.MathUtils.clamp((ny - s0.ny) / Math.max(1e-5, s1.ny - s0.ny), 0, 1);
      break;
    }
  }

  const rx = THREE.MathUtils.lerp(s0.rx, s1.rx, frac);
  const rz = THREE.MathUtils.lerp(s0.rz, s1.rz, frac);
  const cz = THREE.MathUtils.lerp(s0.cz, s1.cz, frac);

  const sinT = Math.abs(Math.sin(theta)) < 1e-9 ? 0 : Math.sin(theta);
  const cosT = Math.cos(theta);
  const baseX = sinT * rx;
  const baseZ = cz + cosT * rz;
  const absX = Math.abs(baseX);
  const front = smoothstep(-0.08, 0.42, cosT);
  const back = smoothstep(-0.15, -0.75, cosT);

  // Subtle anatomical cranial & facial relief (clean forehead->brow->nasion->nose->lips->chin S-curve)
  const chinProj = gaussian(absX, 0, 0.0135) * gaussian(ny, 0.849, 0.0062);
  const mentolabialRecess = gaussian(absX, 0, 0.0145) * gaussian(ny, 0.8585, 0.0042);
  const perioralMound = gaussian(absX, 0, 0.022) * gaussian(ny, 0.871, 0.011);
  const philtrumDimple = gaussian(absX, 0, 0.0028) * gaussian(ny, 0.879, 0.0042);
  const philtrumPillars =
    (gaussian(baseX, 0.0045, 0.0022) + gaussian(baseX, -0.0045, 0.0022)) * gaussian(ny, 0.879, 0.0045);

  const jawTaper = smoothstep(0.840, 0.874, ny) * (1 - smoothstep(0.874, 0.905, ny));
  const jawInwardX =
    -Math.sign(baseX) *
    jawTaper *
    smoothstep(0.32, 0.88, Math.abs(sinT)) *
    front *
    0.0030;
  const gonialAngle =
    gaussian(Math.abs(sinT), 0.72, 0.16) *
    gaussian(ny, 0.862, 0.011) *
    smoothstep(-0.18, 0.25, cosT) *
    0.0022;
  const templeFlat =
    gaussian(Math.abs(sinT), 0.88, 0.15) * gaussian(ny, 0.924, 0.017) * 0.0028;
  const cheekboneArch =
    (gaussian(baseX, 0.032, 0.0125) + gaussian(baseX, -0.032, 0.0125)) *
    gaussian(ny, 0.899, 0.010);
  const cheekApple =
    (gaussian(baseX, 0.026, 0.0135) + gaussian(baseX, -0.026, 0.0135)) *
    gaussian(ny, 0.893, 0.012);
  const submalarHollow =
    (gaussian(baseX, 0.032, 0.011) + gaussian(baseX, -0.032, 0.011)) *
    gaussian(ny, 0.876, 0.010) *
    0.0014;

  const glabellaRidge = gaussian(absX, 0, 0.010) * gaussian(ny, 0.931, 0.0065);
  const browSlope =
    (gaussian(baseX, 0.0225, 0.0160) + gaussian(baseX, -0.0225, 0.0160)) *
    gaussian(ny, 0.933, 0.0070);
  const nasionSaddle = gaussian(absX, 0, 0.0085) * gaussian(ny, 0.9175, 0.0055);
  const orbitHollow =
    (gaussian(baseX, 0.0216, 0.0135) + gaussian(baseX, -0.0216, 0.0135)) *
    gaussian(ny, 0.916, 0.0095);

  // Soft dorsal nasal bridge, rounded nasal tip, columella & fleshy rounded alae
  const bridgeMask =
    gaussian(absX, 0, 0.0068) * smoothstep(0.921, 0.907, ny) * (1 - smoothstep(0.896, 0.890, ny));
  const noseTipMask = gaussian(absX, 0, 0.0074) * gaussian(ny, 0.8936, 0.0066);
  const columellaMask = gaussian(absX, 0, 0.0038) * gaussian(ny, 0.8872, 0.0038);
  const alarMask =
    (gaussian(baseX, 0.0108, 0.0062) + gaussian(baseX, -0.0108, 0.0062)) *
    gaussian(ny, 0.8906, 0.0048);
  const alarGrooveMask =
    (gaussian(baseX, 0.0162, 0.0040) + gaussian(baseX, -0.0162, 0.0040)) *
    gaussian(ny, 0.8918, 0.0046);
  const occipitalFull = back * gaussian(absX, 0, 0.028) * gaussian(ny, 0.926, 0.028) * 0.0030;

  const dx =
    jawInwardX +
    Math.sign(baseX) *
      (front * (0.0018 * cheekboneArch - 0.0010 * submalarHollow + 0.0014 * alarMask) +
        gonialAngle -
        templeFlat);
  const dy = front * (-0.0013 * noseTipMask - 0.0011 * columellaMask - 0.0005 * alarMask);
  const dz =
    front *
      (0.0056 * chinProj -
        0.0034 * mentolabialRecess +
        0.0012 * perioralMound -
        0.0012 * philtrumDimple +
        0.0006 * philtrumPillars +
        0.0038 * cheekboneArch +
        0.0022 * cheekApple +
        0.0046 * glabellaRidge +
        0.0040 * browSlope -
        0.0024 * nasionSaddle -
        0.0011 * orbitHollow +
        0.0074 * bridgeMask +
        0.0146 * noseTipMask +
        0.0066 * columellaMask +
        0.0062 * alarMask -
        0.0009 * alarGrooveMask) -
    front * 0.0012 * submalarHollow +
    occipitalFull;

  return [baseX + dx, ny + dy, baseZ + dz];
}

let cachedCanonicalBase: CanonicalHeadBase | null = null;

/**
 * Builds and caches the immutable Canonical Neutral Multi-Loop All-Quad Head Base:
 * - Exact 48-vert neck seam at ny = 0.834 matching BodyMesh
 * - Local 1->3 quad step-up across front jaw (24 -> 40 cols; 48 -> 80 cols after CC)
 * - Concentric orbital loops with integrated upper/lower eyelid thickness + waterline + orbital socket wall
 * - Concentric orbicularis oris loops with strictly neutral level lips + sealed oral vestibule
 * - Recessed hollow nostril cavities & soft nasal bridge
 * - Integrated sculpted pinna ears on left/right temporal roots
 * - All-quad 12x8 cranial dome
 */
export function getCanonicalHeadBase(): CanonicalHeadBase {
  if (cachedCanonicalBase) return cachedCanonicalBase;

  const qm = new QuadMeshBuilder();
  const meta: CanonicalCtrlMeta[] = [];
  const faceInterior: boolean[] = [];

  const addVert = (
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    weights: SkinWeightPair[],
    vMeta: Partial<CanonicalCtrlMeta>
  ): number => {
    const id = qm.addVertex(x, y, z, u, v, weights);
    meta.push({
      isOralInterior: vMeta.isOralInterior ?? false,
      isScalp: vMeta.isScalp ?? false,
      isHairline: vMeta.isHairline ?? false,
      mouthSealSign: vMeta.mouthSealSign ?? 0,
      neckSeamSlot: vMeta.neckSeamSlot ?? -1,
      neckCtrlMidSlot: vMeta.neckCtrlMidSlot ?? -1,
      masks: vMeta.masks ?? evalDnaMasksForPoint(x, y, z),
      tags: vMeta.tags ?? [],
    });
    return id;
  };

  const addQ = (a: number, b: number, c: number, d: number, interior = false) => {
    qm.addQuad(a, b, c, d);
    faceInterior.push(interior);
  };

  const wNeckSeam: SkinWeightPair[] = [
    [RIG_BONE_IDX.neck, 0.45],
    [RIG_BONE_IDX.head, 0.55],
  ];
  const wHeadFull: SkinWeightPair[] = [[RIG_BONE_IDX.head, 1.0]];

  // 1. Canonical 24-vert unsubdivided Neck Seam ring at ny = 0.834
  const rNeckCtrl: number[] = [];
  for (let c = 0; c < CANONICAL_NECK_CTRL_COUNT; c++) {
    const [nx, ny, nz] = getCanonicalNeckCtrlPos(c, 1.0);
    const [u, v] = evalCanonicalFacePeltUV(nx, ny, nz);
    rNeckCtrl.push(
      addVert(nx, ny, nz, u, v, wNeckSeam, {
        neckCtrlMidSlot: c,
        masks: evalDnaMasksForPoint(nx, ny, nz, { neckLock: 1.0 }),
        tags: ['neckSeam'],
      })
    );
  }

  // 2. 40-column x 15-row Head Grid (c=20 Front +Z, c=0 Back -Z)
  const COLS = 40;
  const rowNys = [
    0.840, // r0: submental collar transition
    0.849, // r1: chin tip & jawline
    0.858, // r2: mouth window bottom (mentolabial)
    0.8705, // r3: mouth window mid / commissure line
    0.881, // r4: mouth window top / ear window bottom (philtrum)
    0.8865, // r5: nostril bottom
    0.8925, // r6: nostril mid
    0.899, // r7: nostril top / cheek malar
    0.908, // r8: eye bottom / infraorbital rim
    0.9165, // r9: eye mid / ear top
    0.9255, // r10: eye top / supraorbital
    0.9335, // r11: brow arch & glabella
    0.942, // r12: lower forehead
    0.950, // r13: mid forehead
    0.962, // r14: hairline / dome perimeter
  ];

  const colTheta = (col: number): number => {
    let u24: number;
    if (col <= 8) u24 = col / 24;
    else if (col <= 32) u24 = (8 + (col - 8) / 3) / 24;
    else u24 = (16 + (col - 32)) / 24;
    return Math.PI + u24 * Math.PI * 2;
  };

  const grid: number[][] = [];
  for (let r = 0; r < rowNys.length; r++) {
    const ny = rowNys[r];
    const headW = smoothstep(0.834, 0.858, ny);
    const wgt: SkinWeightPair[] =
      headW > 0.995
        ? wHeadFull
        : normalizeSkinWeights([
            [RIG_BONE_IDX.head, 0.55 + headW * 0.45],
            [RIG_BONE_IDX.neck, (1 - headW) * 0.45],
          ]);
    const neckLock = r === 0 ? 0.65 : 0;
    const rowIds: number[] = [];
    for (let c = 0; c < COLS; c++) {
      const th = colTheta(c);
      const [px, py, pz] = evalCanonicalGridPoint(th, ny);
      const [u, v] = evalCanonicalFacePeltUV(px, py, pz);
      const isHairline = r === rowNys.length - 1;
      const isScalp =
        isHairline ||
        r >= 13 ||
        (r >= 10 && Math.cos(th) < 0.25) ||
        (r >= 5 && Math.cos(th) < -0.62);
      rowIds.push(
        addVert(px, py, pz, u, v, wgt, {
          isHairline,
          isScalp,
          masks: evalDnaMasksForPoint(px, py, pz, { neckLock, scalp: isScalp }),
          tags: isHairline ? ['hairlineFront'] : [],
        })
      );
    }
    grid.push(rowIds);
  }

  // 3. Stitch rNeckCtrl (24) -> grid[0] (40) via localized 1->3 on front 8 quads (c_neck = 8..15)
  const neckToSubWeights: SkinWeightPair[] = [
    [RIG_BONE_IDX.neck, 0.35],
    [RIG_BONE_IDX.head, 0.65],
  ];
  for (let cn = 0; cn < CANONICAL_NECK_CTRL_COUNT; cn++) {
    const cnNext = (cn + 1) % CANONICAL_NECK_CTRL_COUNT;
    const b0 = rNeckCtrl[cn];
    const b1 = rNeckCtrl[cnNext];

    if (cn >= 8 && cn < 16) {
      // Front 8 neck edges step 1 -> 3 onto grid[0] cols [8 + (cn-8)*3 .. +3]
      const cBase = 8 + (cn - 8) * 3;
      const t0 = grid[0][cBase];
      const t1 = grid[0][cBase + 1];
      const t2 = grid[0][cBase + 2];
      const t3 = grid[0][(cBase + 3) % COLS];

      const pb0 = qm.vertices[b0].pos;
      const pb1 = qm.vertices[b1].pos;
      const pt1 = qm.vertices[t1].pos;
      const pt2 = qm.vertices[t2].pos;

      const mx0 = THREE.MathUtils.lerp((pb0.x + pb1.x) * 0.5, pt1.x, 0.52);
      const my0 = (pb0.y + pt1.y) * 0.5;
      const mz0 = THREE.MathUtils.lerp((pb0.z + pb1.z) * 0.5, pt1.z, 0.52);
      const [mu0, mv0] = evalCanonicalFacePeltUV(mx0, my0, mz0);
      const m0 = addVert(mx0, my0, mz0, mu0, mv0, neckToSubWeights, {
        masks: evalDnaMasksForPoint(mx0, my0, mz0, { neckLock: 0.78 }),
      });

      const mx1 = THREE.MathUtils.lerp((pb0.x + pb1.x) * 0.5, pt2.x, 0.52);
      const my1 = (pb1.y + pt2.y) * 0.5;
      const mz1 = THREE.MathUtils.lerp((pb0.z + pb1.z) * 0.5, pt2.z, 0.52);
      const [mu1, mv1] = evalCanonicalFacePeltUV(mx1, my1, mz1);
      const m1 = addVert(mx1, my1, mz1, mu1, mv1, neckToSubWeights, {
        masks: evalDnaMasksForPoint(mx1, my1, mz1, { neckLock: 0.78 }),
      });

      addQ(b0, m0, t1, t0);
      addQ(b0, b1, m1, m0);
      addQ(m0, m1, t2, t1);
      addQ(m1, b1, t3, t2);
    } else {
      // Sides & back 1->1 quad connection
      const cBot0 = cn < 8 ? cn : 32 + (cn - 16);
      const cBot1 = (cBot0 + 1) % COLS;
      addQ(b0, b1, grid[0][cBot1], grid[0][cBot0]);
    }
  }

  // 4. Mark facial/ear cut windows inside the 40x14 grid
  const skipQuad: boolean[][] = Array.from({ length: rowNys.length - 1 }, () =>
    new Array(COLS).fill(false)
  );
  const markWindow = (c0: number, c1: number, r0: number, r1: number) => {
    for (let r = r0; r < r1; r++) {
      for (let c = c0; c < c1; c++) {
        skipQuad[r][c] = true;
      }
    }
  };

  // Disjoint pure-quad windows:
  markWindow(16, 24, 2, 4); // Mouth (8x2) -> 20 perimeter edges
  markWindow(17, 19, 5, 7); // Right Nostril (2x2) -> 8 perimeter edges
  markWindow(21, 23, 5, 7); // Left Nostril (2x2) -> 8 perimeter edges
  markWindow(13, 18, 8, 11); // Right Eye (5x3) -> 16 perimeter edges
  markWindow(22, 27, 8, 11); // Left Eye (5x3) -> 16 perimeter edges
  markWindow(4, 7, 4, 9); // Right Ear (3x5) -> 16 perimeter edges
  markWindow(33, 36, 4, 9); // Left Ear (3x5) -> 16 perimeter edges

  // Soften the 4 sharp 90-degree corners of each eye cutout (keep nostril grid flow soft & crease-free)
  for (const [c0, c1, r0, r1, bevel] of [
    [13, 18, 8, 11, 0.36],
    [22, 27, 8, 11, 0.36],
    [17, 19, 5, 7, 0.14],
    [21, 23, 5, 7, 0.14],
  ] as const) {
    const cornerSpecs: Array<[number, number, number, number, number, number]> = [
      [r0, c0, r0, c0 + 1, r0 + 1, c0],
      [r0, c1, r0, c1 - 1, r0 + 1, c1],
      [r1, c1, r1, c1 - 1, r1 - 1, c1],
      [r1, c0, r1, c0 + 1, r1 - 1, c0],
    ];
    for (const [rc, cc, rn1, cn1, rn2, cn2] of cornerSpecs) {
      const vc = qm.vertices[grid[rc][cc]];
      const va = qm.vertices[grid[rn1][cn1]].pos;
      const vb = qm.vertices[grid[rn2][cn2]].pos;
      const midX = (va.x + vb.x) * 0.5;
      const midY = (va.y + vb.y) * 0.5;
      const midZ = (va.z + vb.z) * 0.5;
      vc.pos.set(
        THREE.MathUtils.lerp(vc.pos.x, midX, bevel),
        THREE.MathUtils.lerp(vc.pos.y, midY, bevel),
        THREE.MathUtils.lerp(vc.pos.z, midZ, bevel)
      );
      const [nu, nv] = evalCanonicalFacePeltUV(vc.pos.x, vc.pos.y, vc.pos.z);
      vc.uv.set(nu, nv);
    }
  }

  // Emit all uncut exterior grid quads
  for (let r = 0; r < rowNys.length - 1; r++) {
    for (let c = 0; c < COLS; c++) {
      if (skipQuad[r][c]) continue;
      const cn = (c + 1) % COLS;
      addQ(grid[r][c], grid[r][cn], grid[r + 1][cn], grid[r + 1][c]);
    }
  }

  // Helper extracting CCW perimeter vertex ids for window [c0..c1] x [r0..r1]
  const getWindowPerimeter = (c0: number, c1: number, r0: number, r1: number): number[] => {
    const loop: number[] = [];
    for (let c = c0; c < c1; c++) loop.push(grid[r0][c]); // bottom (+c)
    for (let r = r0; r < r1; r++) loop.push(grid[r][c1]); // right (+r)
    for (let c = c1; c > c0; c--) loop.push(grid[r1][c]); // top (-c)
    for (let r = r1; r > r0; r--) loop.push(grid[r][c0]); // left (-r)
    return loop;
  };

  // Helper capping any WxH perimeter loop cleanly with W*H all-quad grid
  const capRectPerimeterWithQuads = (
    loop: number[],
    W: number,
    H_rows: number,
    isInterior: boolean,
    interiorVertEval?: (uFrac: number, vFrac: number, interpPos: THREE.Vector3) => THREE.Vector3,
    maskOpts?: Parameters<typeof evalDnaMasksForPoint>[3],
    isScalpCap = false
  ): number[][] => {
    const capGrid: number[][] = Array.from({ length: H_rows + 1 }, () => new Array(W + 1).fill(-1));
    let ptr = 0;
    for (let u = 0; u < W; u++) capGrid[0][u] = loop[ptr++];
    for (let v = 0; v < H_rows; v++) capGrid[v][W] = loop[ptr++];
    for (let u = W; u > 0; u--) capGrid[H_rows][u] = loop[ptr++];
    for (let v = H_rows; v > 0; v--) capGrid[v][0] = loop[ptr++];

    for (let v = 1; v < H_rows; v++) {
      const vf = v / H_rows;
      for (let u = 1; u < W; u++) {
        const uf = u / W;
        const pL = qm.vertices[capGrid[v][0]].pos;
        const pR = qm.vertices[capGrid[v][W]].pos;
        const pB = qm.vertices[capGrid[0][u]].pos;
        const pT = qm.vertices[capGrid[H_rows][u]].pos;
        const pBL = qm.vertices[capGrid[0][0]].pos;
        const pBR = qm.vertices[capGrid[0][W]].pos;
        const pTL = qm.vertices[capGrid[H_rows][0]].pos;
        const pTR = qm.vertices[capGrid[H_rows][W]].pos;

        // Coons bilinear patch interpolation
        const interp = new THREE.Vector3()
          .addScaledVector(pL, 1 - uf)
          .addScaledVector(pR, uf)
          .addScaledVector(pB, 1 - vf)
          .addScaledVector(pT, vf)
          .addScaledVector(pBL, -(1 - uf) * (1 - vf))
          .addScaledVector(pBR, -uf * (1 - vf))
          .addScaledVector(pTL, -(1 - uf) * vf)
          .addScaledVector(pTR, -uf * vf);

        const finalP = interiorVertEval ? interiorVertEval(uf, vf, interp) : interp;
        const [uvX, uvY] = evalCanonicalFacePeltUV(finalP.x, finalP.y, finalP.z);
        capGrid[v][u] = addVert(finalP.x, finalP.y, finalP.z, uvX, uvY, wHeadFull, {
          isOralInterior: isInterior,
          isScalp: isScalpCap,
          masks: evalDnaMasksForPoint(finalP.x, finalP.y, finalP.z, maskOpts),
        });
      }
    }

    for (let v = 0; v < H_rows; v++) {
      for (let u = 0; u < W; u++) {
        addQ(capGrid[v][u], capGrid[v][u + 1], capGrid[v + 1][u + 1], capGrid[v + 1][u], isInterior);
      }
    }
    return capGrid;
  };

  // =========================================================================
  // 5. ALL-QUAD 12x8 CRANIAL DOME (grid[14], cols 0..39)
  // =========================================================================
  // Order loop matching grid[14] CCW viewed from top:
  // bottom = front forehead c=14..26 (12), right = left parietal c=26..34 (8),
  // top = occiput c=34..39..0..6 (12), left = right parietal c=6..14 (8).
  const domeLoop: number[] = [];
  for (let i = 0; i < 12; i++) domeLoop.push(grid[14][14 + i]);
  for (let i = 0; i < 8; i++) domeLoop.push(grid[14][26 + i]);
  for (let i = 0; i < 12; i++) domeLoop.push(grid[14][(34 + i) % COLS]);
  for (let i = 0; i < 8; i++) domeLoop.push(grid[14][6 + i]);

  // Add one smooth broad spherical transition ring before capping the 12x8 dome (NO cone!)
  const domeInnerLoop: number[] = domeLoop.map((vid) => {
    const p = qm.vertices[vid].pos;
    const nx = p.x * 0.855;
    const ny = 0.974;
    const nz = THREE.MathUtils.lerp(p.z, -0.002, 0.15);
    const [uvX, uvY] = evalCanonicalFacePeltUV(nx, ny, nz);
    return addVert(nx, ny, nz, uvX, uvY, wHeadFull, {
      isScalp: true,
      masks: evalDnaMasksForPoint(nx, ny, nz, { scalp: true }),
    });
  });
  stitchColumnRingQuads(qm, domeLoop, domeInnerLoop, false);
  for (let k = 0; k < domeLoop.length; k++) faceInterior.push(false);

  const domeCapGrid = capRectPerimeterWithQuads(
    domeInnerLoop,
    12,
    8,
    false,
    (uf, vf, interp) => {
      // Smooth spherical cranial crown lift up to ny = 0.9895 (rounded child cranium!)
      const dx = (uf - 0.5) * 2;
      const dz = (vf - 0.5) * 2;
      const r2 = THREE.MathUtils.clamp(dx * dx + dz * dz, 0, 1);
      const lift = Math.sqrt(Math.max(0, 1 - r2 * 0.78)) * 0.0155;
      return new THREE.Vector3(interp.x, 0.974 + lift, interp.z);
    },
    { scalp: true },
    true
  );
  // Tag crown top vertex
  meta[domeCapGrid[4][6]].tags.push('crownTop');

  // =========================================================================
  // 6. CONCENTRIC ORBICULARIS ORIS + NEUTRAL MOUTH + SEALED ORAL VESTIBULE
  // =========================================================================
  const mouthOuter = getWindowPerimeter(16, 24, 2, 4); // 20 verts
  // Map each of the 20 mouth perimeter slots to parametric horizontal t in [-1..1] & upper/lower sign
  const mouthRingSpec = (ringIdx: number, k: number): { x: number; y: number; z: number; part: 'upper' | 'lower' | 'cornerL' | 'cornerR' | 'interior' | 'seal'; tags: LandmarkKey[] } => {
    let sx = 0;
    let isUpper = false;
    let isCorner = false;
    let cornerYShift = 0;
    if (k === 0) {
      sx = -0.90;
      isUpper = false;
      cornerYShift = -0.0009;
    } else if (k <= 7) {
      sx = -0.90 + (k / 8) * 1.80;
      isUpper = false;
    } else if (k === 8) {
      sx = 0.90;
      isUpper = false;
      cornerYShift = -0.0009;
    } else if (k === 9) {
      sx = 1.0;
      isUpper = false;
      isCorner = true;
    } else if (k === 10) {
      sx = 0.90;
      isUpper = true;
      cornerYShift = 0.0009;
    } else if (k <= 17) {
      sx = 0.90 - ((k - 10) / 8) * 1.80;
      isUpper = true;
    } else if (k === 18) {
      sx = -0.90;
      isUpper = true;
      cornerYShift = 0.0009;
    } else {
      sx = -1.0;
      isUpper = true;
      isCorner = true;
    }

    const ax = Math.abs(sx);
    // Neutral calm mouth (hermetically sealed at rest, full convex 3D vermilion pillows)
    const mouthW = 0.0165;
    const cornerTuck = smoothstep(0.55, 1.0, ax);
    const lipArch = 1 - Math.pow(ax, 1.55);

    if (ringIdx === 1) {
      const bow = isUpper ? (Math.exp(-Math.pow((ax - 0.24) / 0.14, 2)) * 0.0011 - Math.exp(-Math.pow(ax / 0.11, 2)) * 0.0005) : 0;
      const y = isCorner
        ? CANONICAL_MOUTH_Y
        : isUpper
          ? CANONICAL_MOUTH_Y + 0.0049 * lipArch + bow + cornerYShift * 0.25
          : CANONICAL_MOUTH_Y - 0.0056 * lipArch + cornerYShift * 0.25;
      const z =
        0.0680 - cornerTuck * 0.0016 + lipArch * (isUpper ? 0.0056 : 0.0050);
      const tags: LandmarkKey[] = [];
      if (k === 9) tags.push('mouthCornerL');
      if (k === 19) tags.push('mouthCornerR');
      if (isUpper && Math.abs(sx) < 0.05) tags.push('lipUpperMid');
      if (!isUpper && Math.abs(sx) < 0.05) tags.push('lipLowerMid');
      return {
        x: sx * mouthW,
        y,
        z,
        part: k === 9 ? 'cornerL' : k === 19 ? 'cornerR' : isUpper ? 'upper' : 'lower',
        tags,
      };
    } else if (ringIdx === 2) {
      // Plump convex 3D vermilion belly projecting organically forward in profile
      const y = isCorner
        ? CANONICAL_MOUTH_Y
        : isUpper
          ? CANONICAL_MOUTH_Y + 0.0024 * lipArch
          : CANONICAL_MOUTH_Y - 0.0028 * lipArch;
      const z =
        0.0686 - cornerTuck * 0.0020 + lipArch * (isUpper ? 0.0086 : 0.0080);
      return {
        x: sx * (mouthW - 0.0003),
        y,
        z,
        part: k === 9 ? 'cornerL' : k === 19 ? 'cornerR' : isUpper ? 'upper' : 'lower',
        tags: [],
      };
    } else if (ringIdx === 3) {
      // Hermetically touching neutral resting lip contact line (strictly non-crossing Y, gently forward)
      const y = isCorner
        ? CANONICAL_MOUTH_Y
        : isUpper
          ? CANONICAL_MOUTH_Y + 0.00012 * lipArch
          : CANONICAL_MOUTH_Y - 0.00012 * lipArch;
      const z = 0.0672 - cornerTuck * 0.0022 + lipArch * 0.0066;
      return {
        x: sx * (mouthW - 0.0006),
        y,
        z,
        part: 'seal',
        tags: [],
      };
    } else if (ringIdx === 4) {
      // Inner wet mucosa tuck kept cleanly recessed behind resting lip seal (non-crossing)
      const y = isCorner
        ? CANONICAL_MOUTH_Y
        : isUpper
          ? CANONICAL_MOUTH_Y + 0.00025 * lipArch
          : CANONICAL_MOUTH_Y - 0.00025 * lipArch;
      const z = 0.0604 - cornerTuck * 0.0014;
      return { x: sx * (mouthW - 0.0014), y, z, part: 'interior', tags: [] };
    } else if (ringIdx === 5) {
      const y = isCorner
        ? CANONICAL_MOUTH_Y
        : isUpper
          ? CANONICAL_MOUTH_Y + 0.0042 * lipArch + cornerYShift * 0.35
          : CANONICAL_MOUTH_Y - 0.0042 * lipArch + cornerYShift * 0.35;
      const z = 0.0500;
      return { x: sx * 0.0136, y, z, part: 'interior', tags: [] };
    } else {
      const y = isCorner
        ? CANONICAL_MOUTH_Y
        : isUpper
          ? CANONICAL_MOUTH_Y + 0.0058 * lipArch + cornerYShift * 0.45
          : CANONICAL_MOUTH_Y - 0.0058 * lipArch + cornerYShift * 0.45;
      const z = 0.0432;
      return { x: sx * 0.0114, y, z, part: 'interior', tags: [] };
    }
  };

  let prevMouth = mouthOuter;
  for (let rIdx = 1; rIdx <= 6; rIdx++) {
    const isInt = rIdx >= 4;
    const ring: number[] = [];
    for (let k = 0; k < 20; k++) {
      const sp = mouthRingSpec(rIdx, k);
      const [uvX, uvY] = evalCanonicalFacePeltUV(sp.x, sp.y, sp.z);
      const sealSign: -1 | 0 | 1 | 2 =
        rIdx === 3 ? (k === 9 || k === 19 ? 2 : k >= 10 && k <= 18 ? 1 : -1) : 0;
      ring.push(
        addVert(sp.x, sp.y, sp.z, uvX, uvY, wHeadFull, {
          isOralInterior: isInt,
          mouthSealSign: sealSign,
          masks: evalDnaMasksForPoint(sp.x, sp.y, sp.z, {
            oralInterior: isInt,
            mouthPart: sp.part,
          }),
          tags: sp.tags,
        })
      );
    }
    for (let k = 0; k < 20; k++) {
      const kn = (k + 1) % 20;
      addQ(prevMouth[k], prevMouth[kn], ring[kn], ring[k], rIdx >= 4);
    }
    prevMouth = ring;
  }
  capRectPerimeterWithQuads(
    prevMouth,
    8,
    2,
    true,
    (_uf, _vf, interp) => new THREE.Vector3(interp.x, interp.y, 0.0412),
    { oralInterior: true, mouthPart: 'interior' }
  );

  // =========================================================================
  // 7. LEFT & RIGHT DOWNWARD-FACING TEARDROP NOSTRILS (sculpted alar cuff + tucked vault)
  // =========================================================================
  for (const side of [-1, 1] as const) {
    const c0 = side === 1 ? 21 : 17;
    const c1 = side === 1 ? 23 : 19;
    const nostOuter = getWindowPerimeter(c0, c1, 5, 7); // 8 verts CCW
    const alarTag: LandmarkKey = side === 1 ? 'alarL' : 'alarR';

    // Perimeter slot ordering in nostOuter (c0..c1 x r0=5..r1=7):
    // side=1  -> k=0:(5,21), 1:(5,22), 2:(5,23), 3:(6,23), 4:(7,23), 5:(7,22), 6:(7,21), 7:(6,21)
    // side=-1 -> k=0:(5,17), 1:(5,18), 2:(5,19), 3:(6,19), 4:(7,19), 5:(7,18), 6:(7,17), 7:(6,17)
    // Normalize k -> anatomical slot aSlot:
    // 0: bottom-medial (sill near columella)
    // 1: bottom-mid (sill center)
    // 2: bottom-lateral (alar-cheek base)
    // 3: mid-lateral (outer fleshy wing dome)
    // 4: top-lateral (supra-alar crease)
    // 5: top-mid (side of nasal lobule)
    // 6: top-medial (nasal lobule edge)
    // 7: mid-medial (columella lateral edge)
    const toAnatSlot = (k: number): number => {
      if (side === 1) return k;
      const mapR = [2, 1, 0, 7, 6, 5, 4, 3];
      return mapR[k];
    };

    // Gently refine outer wing & sill vertices on nostOuter so wing sweeps smoothly into cheek without pinching
    for (let k = 0; k < 8; k++) {
      const aSlot = toAnatSlot(k);
      const ov = qm.vertices[nostOuter[k]];
      if (aSlot === 2) {
        // Alar-cheek base: gently rounded outward and forward
        ov.pos.x = side * 0.0144;
        ov.pos.y = 0.8868;
        ov.pos.z = 0.0684;
      } else if (aSlot === 3) {
        // Lateral alar wing dome: plump & rounded
        ov.pos.x = side * 0.0150;
        ov.pos.y = 0.8914;
        ov.pos.z = 0.0706;
      } else if (aSlot === 4) {
        // Upper lateral supra-alar curve: soft cheek transition
        ov.pos.x = side * 0.0138;
        ov.pos.y = 0.8978;
        ov.pos.z = 0.0694;
      } else if (aSlot === 1) {
        // Nostril sill floor above philtrum
        ov.pos.x = side * 0.0094;
        ov.pos.y = 0.8860;
        ov.pos.z = 0.0686;
      } else if (aSlot === 0) {
        // Base of columella
        ov.pos.x = side * 0.0044;
        ov.pos.y = 0.8862;
        ov.pos.z = 0.0708;
      } else if (aSlot === 7) {
        // Columella / side of tip
        ov.pos.x = side * 0.0046;
        ov.pos.y = 0.8918;
        ov.pos.z = 0.0772;
      }
      const [nu, nv] = evalCanonicalFacePeltUV(ov.pos.x, ov.pos.y, ov.pos.z);
      ov.uv.set(nu, nv);
    }

    // Ring 1: Thick rounded overhanging alar cuff & curving nostril wing wrapping underneath
    // (top/medial slots stay forward & curved down to form the cuff; bottom slots gently tuck into sill)
    const cuffCoords: Array<[number, number, number]> = [
      [0.0043, 0.8859, 0.0696], // 0: bottom-medial sill
      [0.0080, 0.8856, 0.0678], // 1: bottom-mid sill (recessed behind tip!)
      [0.0124, 0.8861, 0.0678], // 2: bottom-lateral alar curve
      [0.0142, 0.8894, 0.0698], // 3: mid-lateral plump alar wing crest
      [0.0130, 0.8936, 0.0718], // 4: upper-lateral alar arch
      [0.0092, 0.8936, 0.0748], // 5: upper-mid tip/wing dome
      [0.0052, 0.8926, 0.0764], // 6: upper-medial nasal tip dome
      [0.0040, 0.8892, 0.0738], // 7: mid-medial overhanging columella arch
    ];

    // Ring 2: Downward-facing horizontal teardrop aperture strictly UNDERNEATH Ring 1 (y ≈ 0.8861..0.8872)
    // Tucked behind the forward overhang (z <= 0.0722) so front views only see a soft crescent underside!
    const rimCoords: Array<[number, number, number]> = [
      [0.0045, 0.8858, 0.0686], // 0: anterior-medial sill
      [0.0074, 0.8856, 0.0668], // 1: posterior-mid sill
      [0.0102, 0.8859, 0.0670], // 2: posterior-lateral aperture corner
      [0.0112, 0.8869, 0.0686], // 3: lateral rim tucked under wing crest
      [0.0104, 0.8880, 0.0702], // 4: outer hood underside
      [0.0082, 0.8884, 0.0720], // 5: anterior-lateral hood underside
      [0.0054, 0.8878, 0.0724], // 6: anterior-medial tip underside
      [0.0042, 0.8868, 0.0708], // 7: columella inner wall
    ];

    // Ring 3: Hidden upward nasal vestibule (+Y = 0.8920) behind the overhanging wing cuff
    const deepCoords: Array<[number, number, number]> = [
      [0.0050, 0.8910, 0.0682],
      [0.0072, 0.8914, 0.0672],
      [0.0092, 0.8915, 0.0674],
      [0.0098, 0.8917, 0.0685],
      [0.0092, 0.8920, 0.0698],
      [0.0076, 0.8922, 0.0710],
      [0.0056, 0.8920, 0.0710],
      [0.0048, 0.8914, 0.0696],
    ];

    // Inner vestibule samples dedicated underside shadow UV spot so outer nose skin stays 100% spotless
    const [uvDarkX, uvDarkY] = evalCanonicalFacePeltUV(side * 0.0074, 0.8852, 0.0672);

    const rAlarCuff: number[] = [];
    const rNostrilRim: number[] = [];
    const rNostrilDeep: number[] = [];

    for (let k = 0; k < 8; k++) {
      const aSlot = toAnatSlot(k);

      const [c1x, c1y, c1z] = cuffCoords[aSlot];
      const p1x = side * c1x;
      const [u1, v1] = evalCanonicalFacePeltUV(p1x, c1y, c1z);
      const isOuterAlar = aSlot === 3 || aSlot === 4;
      rAlarCuff.push(
        addVert(p1x, c1y, c1z, u1, v1, wHeadFull, {
          masks: evalDnaMasksForPoint(p1x, c1y, c1z, {
            nosePart: side === 1 ? 'alarL' : 'alarR',
          }),
          tags: isOuterAlar ? [alarTag] : [],
        })
      );

      const [c2x, c2y, c2z] = rimCoords[aSlot];
      const p2x = side * c2x;
      const [u2Raw, v2Raw] = evalCanonicalFacePeltUV(p2x, c2y, c2z);
      const u2 = THREE.MathUtils.lerp(u2Raw, uvDarkX, 0.55);
      const v2 = THREE.MathUtils.lerp(v2Raw, uvDarkY, 0.55);
      rNostrilRim.push(
        addVert(p2x, c2y, c2z, u2, v2, wHeadFull, {
          masks: evalDnaMasksForPoint(p2x, c2y, c2z, {
            nosePart: side === 1 ? 'alarL' : 'alarR',
          }),
        })
      );

      const [c3x, c3y, c3z] = deepCoords[aSlot];
      const p3x = side * c3x;
      rNostrilDeep.push(
        addVert(p3x, c3y, c3z, uvDarkX, uvDarkY, wHeadFull, {
          masks: evalDnaMasksForPoint(p3x, c3y, c3z, {
            nosePart: side === 1 ? 'alarL' : 'alarR',
          }),
        })
      );
    }

    for (let k = 0; k < 8; k++) {
      const kn = (k + 1) % 8;
      addQ(nostOuter[k], nostOuter[kn], rAlarCuff[kn], rAlarCuff[k], false);
      addQ(rAlarCuff[k], rAlarCuff[kn], rNostrilRim[kn], rNostrilRim[k], false);
      addQ(rNostrilRim[k], rNostrilRim[kn], rNostrilDeep[kn], rNostrilDeep[k], false);
    }
    const vaultCap = capRectPerimeterWithQuads(
      rNostrilDeep,
      2,
      2,
      false,
      (_uf, _vf, interp) => new THREE.Vector3(interp.x, interp.y + 0.0014, interp.z),
      { nosePart: side === 1 ? 'alarL' : 'alarR' }
    );
    // Lock vault cap interior UV cleanly to dark tucked nostril shadow spot
    for (const row of vaultCap) {
      for (const vid of row) {
        if (!rNostrilDeep.includes(vid)) qm.vertices[vid].uv.set(uvDarkX, uvDarkY);
      }
    }
  }

  // Record nasal tip & dorsal bridge landmark verts directly on midline
  meta[grid[6][20]].tags.push('noseTip');
  meta[grid[8][20]].tags.push('noseBridgeMid');

  // =========================================================================
  // 8. INTEGRATED EYE SOCKETS & SCULPTED EYELIDS (5x3 -> 4 rings + socket cap)
  // =========================================================================
  for (const side of [-1, 1] as const) {
    const c0 = side === 1 ? 22 : 13;
    const c1 = side === 1 ? 27 : 18;
    const eyePerim = getWindowPerimeter(c0, c1, 8, 11); // 16 verts

    const eyeCx = side * CANONICAL_EYE_X;
    const eyeCy = CANONICAL_EYE_Y;
    const eyeCz = CANONICAL_EYE_Z - 0.0006;
    const eyeR = CANONICAL_EYE_RADIUS;
    const rotY = side * 0.20;
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const sxEye = 1.12;
    const syEye = 0.96;
    const szEye = 0.84;

    const evalLidPoint = (
      uParam: number,
      isUpper: boolean,
      rScale: number,
      zShift: number,
      yOffset = 0
    ): THREE.Vector3 => {
      const u2 = uParam * uParam;
      const yRel = isUpper
        ? 0.34 - 0.33 * u2 + 0.060 * uParam + yOffset
        : -0.35 + 0.33 * u2 + 0.040 * uParam + yOffset;
      const xUnit = side * uParam * 0.94;
      const yUnit = THREE.MathUtils.clamp(yRel, -0.92, 0.92);
      const zUnit = Math.sqrt(Math.max(0.05, 1 - Math.min(0.95, xUnit * xUnit + yUnit * yUnit)));
      const theta = Math.acos(THREE.MathUtils.clamp(zUnit, 0, 1));
      const cornealClear = smoothstep(0.64, 0.0, theta) * 0.145;
      const totalScale = rScale + cornealClear;

      const lx = xUnit * eyeR * sxEye * totalScale;
      const ly = yUnit * eyeR * syEye * totalScale;
      const lz = zUnit * eyeR * szEye * totalScale + zShift;

      return new THREE.Vector3(
        eyeCx + lx * cosY + lz * sinY,
        eyeCy + ly,
        eyeCz - lx * sinY + lz * cosY
      );
    };

    // Map each of the 16 perimeter vertices k cleanly around the almond orbit (zero coincident verts)
    const parseEyePerimK = (k: number): { uParam: number; isUpper: boolean; isCanthus: 'in' | 'out' | null } => {
      if (k <= 4) {
        const f = k / 5;
        const uParam = side === 1 ? -0.78 + f * 1.56 : 0.78 - f * 1.56;
        return { uParam, isUpper: false, isCanthus: null };
      } else if (k === 5) {
        return { uParam: side === 1 ? 0.85 : -0.85, isUpper: false, isCanthus: null };
      } else if (k === 6) {
        return { uParam: side === 1 ? 0.94 : -0.94, isUpper: false, isCanthus: side === 1 ? 'out' : 'in' };
      } else if (k === 7) {
        return { uParam: side === 1 ? 0.85 : -0.85, isUpper: true, isCanthus: null };
      } else if (k <= 12) {
        const f = (k - 8) / 5;
        const uParam = side === 1 ? 0.78 - f * 1.56 : -0.78 + f * 1.56;
        return { uParam, isUpper: true, isCanthus: null };
      } else if (k === 13) {
        return { uParam: side === 1 ? -0.85 : 0.85, isUpper: true, isCanthus: null };
      } else if (k === 14) {
        return { uParam: side === 1 ? -0.94 : 0.94, isUpper: true, isCanthus: side === 1 ? 'in' : 'out' };
      } else {
        return { uParam: side === 1 ? -0.85 : 0.85, isUpper: false, isCanthus: null };
      }
    };

    const ringLidFold: number[] = [];
    const ringLidMargin: number[] = [];
    const ringWaterline: number[] = [];
    const ringSocketWall: number[] = [];

    for (let k = 0; k < 16; k++) {
      const { uParam, isUpper, isCanthus } = parseEyePerimK(k);
      const op = qm.vertices[eyePerim[k]].pos;
      const cornerPinch = smoothstep(1.0, 0.72, Math.abs(uParam));

      // Ring 1: Smooth supratarsal lid crease / infraorbital transition into eyePerim (no sharp border)
      const pFold = evalLidPoint(
        uParam,
        isUpper,
        1.10,
        0.0001,
        isUpper ? 0.20 * cornerPinch : -0.18 * cornerPinch
      );
      pFold.lerp(op, 0.54 + (1 - cornerPinch) * 0.26);
      const [uf, vf] = evalCanonicalFacePeltUV(pFold.x, pFold.y, pFold.z);
      ringLidFold.push(
        addVert(pFold.x, pFold.y, pFold.z, uf, vf, wHeadFull, {
          masks: evalDnaMasksForPoint(pFold.x, pFold.y, pFold.z, {
            eyeSide: side,
            lidRole: isUpper ? 'upper' : 'lower',
          }),
        })
      );

      // Ring 2: Outer sculpted tarsal lid margin (wraps comfortably outside cornea!)
      const pMargin = evalLidPoint(uParam, isUpper, 1.035 + 0.075 * cornerPinch, 0.0005 * cornerPinch, 0);
      const [um, vm] = evalCanonicalFacePeltUV(pMargin.x, pMargin.y, pMargin.z);
      const marginTags: LandmarkKey[] = [];
      if (isCanthus === 'in') marginTags.push(side === 1 ? 'canthusInL' : 'canthusInR');
      if (isCanthus === 'out') marginTags.push(side === 1 ? 'canthusOutL' : 'canthusOutR');
      if (isUpper) marginTags.push(side === 1 ? 'upperLidMarginL' : 'upperLidMarginR');
      else marginTags.push(side === 1 ? 'lowerLidMarginL' : 'lowerLidMarginR');

      ringLidMargin.push(
        addVert(pMargin.x, pMargin.y, pMargin.z, um, vm, wHeadFull, {
          masks: evalDnaMasksForPoint(pMargin.x, pMargin.y, pMargin.z, {
            eyeSide: side,
            lidRole: isUpper ? 'marginUpper' : 'marginLower',
          }),
          tags: marginTags,
        })
      );

      // Ring 3: Inner waterline ledge gently hugging eyeball surface (zero outer-corner gap!)
      const pWater = evalLidPoint(
        uParam,
        isUpper,
        0.995 + 0.04 * cornerPinch,
        -0.0004,
        isUpper ? -0.020 * cornerPinch : 0.020 * cornerPinch
      );
      const [uw, vw] = evalCanonicalFacePeltUV(pWater.x, pWater.y, pWater.z);
      ringWaterline.push(
        addVert(pWater.x, pWater.y, pWater.z, uw, vw, wHeadFull, {
          masks: evalDnaMasksForPoint(pWater.x, pWater.y, pWater.z, {
            eyeSide: side,
            lidRole: isUpper ? 'marginUpper' : 'marginLower',
          }),
        })
      );

      // Ring 4: Deep orbital socket wall seated wide behind eyeball equator (zero side-angle poke-through!)
      const pSocket = evalLidPoint(uParam, isUpper, 1.01, -0.0068, 0);
      const [us, vs] = evalCanonicalFacePeltUV(pSocket.x, pSocket.y, pSocket.z);
      ringSocketWall.push(
        addVert(pSocket.x, pSocket.y, pSocket.z, us, vs, wHeadFull, {
          isOralInterior: true,
          masks: evalDnaMasksForPoint(pSocket.x, pSocket.y, pSocket.z, {
            eyeSide: side,
            lidRole: 'socket',
          }),
        })
      );
    }

    for (let k = 0; k < 16; k++) {
      const kn = (k + 1) % 16;
      addQ(eyePerim[k], eyePerim[kn], ringLidFold[kn], ringLidFold[k], false);
      addQ(ringLidFold[k], ringLidFold[kn], ringLidMargin[kn], ringLidMargin[k], false);
      addQ(ringLidMargin[k], ringLidMargin[kn], ringWaterline[kn], ringWaterline[k], false);
      addQ(ringWaterline[k], ringWaterline[kn], ringSocketWall[kn], ringSocketWall[k], true);
    }

    capRectPerimeterWithQuads(
      ringSocketWall,
      5,
      3,
      true,
      (_uf, _vf, interp) => new THREE.Vector3(interp.x, interp.y, eyeCz - 0.0096),
      { eyeSide: side, lidRole: 'socket' }
    );
  }

  // Record Brow Path landmark verts directly along brow row r11
  for (const c of [22, 23, 24, 25, 26]) meta[grid[11][c]].tags.push('browPathL');
  for (const c of [18, 17, 16, 15, 14]) meta[grid[11][c]].tags.push('browPathR');

  // =========================================================================
  // 9. PROJECTING 3D PINNA EARS (3x5 -> 7 sculpted rings + shallow proud concha)
  // =========================================================================
  for (const side of [-1, 1] as const) {
    const c0 = side === 1 ? 33 : 4;
    const c1 = side === 1 ? 36 : 7;
    const earPerim = getWindowPerimeter(c0, c1, 4, 9); // 16 verts

    const earCx = side * 0.0554;
    const earCy = 0.9035;
    const earCz = -0.0062;
    const maxR = 0.0112;
    const maxH = 0.0246;

    // Smoothly shape cranial attachment stalk without pulling cheek into a crater
    for (let k = 0; k < 16; k++) {
      const ov = qm.vertices[earPerim[k]];
      const relY = ov.pos.y - earCy;
      const relZ = ov.pos.z - earCz;
      const normLen = Math.max(1e-5, Math.hypot(relY / maxH, relZ / maxR));
      const dirY = (relY / maxH) / normLen;
      const dirZ = (relZ / maxR) / normLen;
      const targetY = earCy + dirY * maxH * 1.12;
      const targetZ = earCz + dirZ * maxR * 1.24 - dirY * 0.0032;
      ov.pos.y = THREE.MathUtils.lerp(ov.pos.y, targetY, 0.34);
      ov.pos.z = THREE.MathUtils.lerp(ov.pos.z, targetZ, 0.56);
      const [nu, nv] = evalCanonicalFacePeltUV(ov.pos.x, ov.pos.y, ov.pos.z, 0.32, side);
      ov.uv.set(nu, nv);
    }

    // 7 anatomical ear rings: stalk -> back-blade rim -> rolled helix crest -> scapha -> antihelix -> concha slope -> concha floor
    const earStations = [
      // Ring 0: sleek attachment collar + retroauricular groove separation
      { rho: 0.98, rootBlend: 0.58, yzBlend: 0.42, flareMul: 0.14, xOffset: 0.0004, zSweep: -0.0005, helix: 0.0, scapha: 0.0, anti: 0.0, concha: 0.0, uvBlend: 0.38 },
      // Ring 1: outer pinna blade edge sweeping outward laterally and slightly backward (-Z)
      { rho: 1.14, rootBlend: 0.0, yzBlend: 0.0, flareMul: 0.88, xOffset: 0.0014, zSweep: -0.0034, helix: 0.55, scapha: 0.0, anti: 0.0, concha: 0.0, uvBlend: 0.54 },
      // Ring 2: rolled outer helix crest (distinct visible C-rim catching light from front & side)
      { rho: 0.96, rootBlend: 0.0, yzBlend: 0.0, flareMul: 1.04, xOffset: 0.0024, zSweep: -0.0030, helix: 1.0, scapha: 0.0, anti: 0.0, concha: 0.0, uvBlend: 0.56 },
      // Ring 3: concave scapha valley tucked smoothly inside the rolled helix
      { rho: 0.78, rootBlend: 0.0, yzBlend: 0.0, flareMul: 0.78, xOffset: 0.0014, zSweep: -0.0022, helix: 0.15, scapha: 1.0, anti: 0.18, concha: 0.0, uvBlend: 0.56 },
      // Ring 4: raised antihelix C-ridge + tragus / antitragus landmarks
      { rho: 0.56, rootBlend: 0.0, yzBlend: 0.0, flareMul: 0.74, xOffset: 0.0025, zSweep: -0.0016, helix: 0.0, scapha: 0.0, anti: 1.0, concha: 0.0, uvBlend: 0.56 },
      // Ring 5: smooth outer concha wall descending gently (always proud of skull surface!)
      { rho: 0.36, rootBlend: 0.0, yzBlend: 0.0, flareMul: 0.34, xOffset: 0.0020, zSweep: -0.0008, helix: 0.0, scapha: 0.0, anti: 0.28, concha: 0.55, uvBlend: 0.56 },
      // Ring 6: shallow concha bowl perimeter (positive xBase >= +0.0016m -> NEVER sunk inside skull!)
      { rho: 0.19, rootBlend: 0.0, yzBlend: 0.0, flareMul: 0.10, xOffset: 0.0016, zSweep: 0.0002, helix: 0.0, scapha: 0.0, anti: 0.0, concha: 1.0, uvBlend: 0.56 },
    ];

    let prevEar = earPerim;
    for (let stIdx = 0; stIdx < earStations.length; stIdx++) {
      const st = earStations[stIdx];
      const ring: number[] = [];
      for (let k = 0; k < 16; k++) {
        const op = qm.vertices[earPerim[k]].pos;
        const relY = op.y - earCy;
        const relZ = op.z - earCz;
        const normLen = Math.max(1e-5, Math.hypot(relY / maxH, relZ / maxR));
        const dirY = (relY / maxH) / normLen;
        const dirZ = (relZ / maxR) / normLen; // +1 front cheek, -1 back occiput

        // Anatomical ear regions
        const postMask = smoothstep(0.45, -0.68, dirZ); // 0 anteriorly at cheek, 1 posteriorly
        const lobeMask = smoothstep(-0.34, -0.84, dirY); // fleshy rounded bottom earlobe
        const upperMask = smoothstep(0.08, 0.78, dirY);
        const helixArcMask = Math.max(
          postMask * (1 - lobeMask * 0.72),
          upperMask * smoothstep(0.68, 0.08, dirZ)
        );
        const tragusMask =
          smoothstep(0.30, 0.78, dirZ) * smoothstep(-0.44, -0.08, dirY) * (1 - smoothstep(0.16, 0.42, dirY));
        const antitragusMask =
          smoothstep(-0.18, 0.24, dirZ) * smoothstep(-0.68, -0.34, dirY) * (1 - smoothstep(-0.16, 0.08, dirY));
        const frontAttachFade = 1.0 - smoothstep(0.55, 0.96, dirZ) * (1 - lobeMask * 0.7) * 0.78;

        // Lateral auriculocephalic flare: attached seamlessly at front cheek, projects +7..+9mm posteriorly
        const auricularFlare =
          0.0010 + postMask * 0.0064 + upperMask * postMask * 0.0014 + lobeMask * 0.0024;

        const upperFlare = 1.0 + Math.max(0, dirY) * 0.16 - Math.max(0, -dirY) * 0.12;
        let ey = earCy + dirY * maxH * st.rho - lobeMask * 0.0010 * (st.rho > 0.7 ? 1 : 0);
        let ez =
          earCz +
          dirZ * maxR * upperFlare * st.rho -
          dirY * 0.0030 * st.rho +
          postMask * st.zSweep;

        const xRel =
          auricularFlare * st.flareMul +
          st.xOffset * (0.45 + 0.55 * frontAttachFade) +
          st.helix * 0.0015 * helixArcMask -
          st.scapha * 0.0013 * helixArcMask +
          st.anti * 0.0019 * frontAttachFade * (1 - lobeMask * 0.55) +
          (st.anti + st.concha * 0.45) * tragusMask * 0.0018 +
          st.anti * antitragusMask * 0.0013 +
          lobeMask * st.flareMul * 0.0012;

        let ex = earCx + side * Math.max(0.0004, xRel);
        if (st.rootBlend > 0) {
          ex = THREE.MathUtils.lerp(ex, op.x, st.rootBlend);
          ey = THREE.MathUtils.lerp(ey, op.y, st.yzBlend);
          ez = THREE.MathUtils.lerp(ez, op.z, st.yzBlend);
        }
        const [eu, ev] = evalCanonicalFacePeltUV(ex, ey, ez, st.uvBlend, side);
        const tags: LandmarkKey[] =
          stIdx === 0 && k === 0 ? [side === 1 ? 'earMountL' : 'earMountR'] : [];
        ring.push(
          addVert(ex, ey, ez, eu, ev, wHeadFull, {
            masks: evalDnaMasksForPoint(ex, ey, ez, { earSide: side }),
            tags,
          })
        );
      }
      for (let k = 0; k < 16; k++) {
        const kn = (k + 1) % 16;
        addQ(prevEar[k], prevEar[kn], ring[kn], ring[k], false);
      }
      prevEar = ring;
    }

    // Shallow cupped concha floor proud of the skull wall (never recessed like a pit!)
    capRectPerimeterWithQuads(
      prevEar,
      3,
      5,
      false,
      (uf, vf, interp) => {
        const du = (uf - 0.5) * 2;
        const dv = (vf - 0.5) * 2;
        const cup = Math.max(0, 1 - Math.min(1, du * du + dv * dv));
        return new THREE.Vector3(earCx + side * (0.0018 - cup * 0.0004), interp.y, interp.z + 0.0006);
      },
      { earSide: side }
    );
  }

  // Record TMJ condylar reference vertices behind/below jaw ramus
  meta[grid[3][31]].tags.push('tmjL');
  meta[grid[3][9]].tags.push('tmjR');

  // =========================================================================
  // 10. SUBDIVIDE 1 PASS (N=24 neck -> 48 neck verts; ~3,500 pure quads)
  // =========================================================================
  const sub = subdivideCanonicalHeadQuadMesh(qm, meta, faceInterior);
  const smoothQM = sub.qm;
  const smoothMeta = sub.meta;
  const smoothFaceInt = sub.faceInterior;
  const vCount = smoothQM.vertices.length;

  // Build ordered 48-vert neck seam lookup & snap positions to exact BodyMesh contract
  const exactNeckPositions = getCanonicalNeckSeamPositions(1.0);
  const neckSeamBaseIndices = new Uint32Array(CANONICAL_NECK_SEAM_COUNT);
  neckSeamBaseIndices.fill(0xffffffff);
  for (let vi = 0; vi < vCount; vi++) {
    const slot = smoothMeta[vi].neckSeamSlot;
    if (slot >= 0 && slot < CANONICAL_NECK_SEAM_COUNT) {
      neckSeamBaseIndices[slot] = vi;
      smoothQM.vertices[vi].pos.set(
        exactNeckPositions[slot * 3],
        exactNeckPositions[slot * 3 + 1],
        exactNeckPositions[slot * 3 + 2]
      );
      smoothMeta[vi].masks.neck_lock = 1.0;
    }
    const sSign = smoothMeta[vi].mouthSealSign;
    if (sSign === 2) {
      smoothQM.vertices[vi].pos.y = CANONICAL_MOUTH_Y;
    } else if (sSign !== 0) {
      smoothQM.vertices[vi].pos.y = CANONICAL_MOUTH_Y + sSign * 0.00004;
    }
  }

  // Verify 48-vert neck contract integrity
  for (let i = 0; i < CANONICAL_NECK_SEAM_COUNT; i++) {
    if (neckSeamBaseIndices[i] === 0xffffffff) {
      throw new Error(`CanonicalHeadBase invariant error: missing neck seam slot ${i}`);
    }
  }

  // =========================================================================
  // 11. EMIT BASE BUFFERS, UV-SEAM CLONING & GROUPED TRIANGLE INDICES
  // =========================================================================
  const basePositions = new Float32Array(vCount * 3);
  for (let i = 0; i < vCount; i++) {
    const p = smoothQM.vertices[i].pos;
    basePositions[i * 3] = p.x;
    basePositions[i * 3 + 1] = p.y;
    basePositions[i * 3 + 2] = p.z;
  }

  const renderUvsArr: number[] = [];
  const renderSkinIdxArr: number[] = [];
  const renderSkinWgtArr: number[] = [];
  const renderToBaseArr: number[] = [];
  const baseToRenderVertices: number[][] = Array.from({ length: vCount }, () => []);

  const pushRenderVert = (baseIdx: number, uOverride: number): number => {
    const rIdx = renderToBaseArr.length;
    const v = smoothQM.vertices[baseIdx];
    renderUvsArr.push(uOverride, v.uv.y);
    for (let k = 0; k < 4; k++) {
      renderSkinIdxArr.push(v.weights[k]?.[0] ?? RIG_BONE_IDX.head);
      renderSkinWgtArr.push(v.weights[k]?.[1] ?? 0);
    }
    renderToBaseArr.push(baseIdx);
    baseToRenderVertices[baseIdx].push(rIdx);
    return rIdx;
  };

  for (let i = 0; i < vCount; i++) {
    pushRenderVert(i, smoothQM.vertices[i].uv.x);
  }

  const seamCloneCache = new Map<number, number>();
  const getSeamClone = (baseIdx: number): number => {
    const u = smoothQM.vertices[baseIdx].uv.x;
    if (u >= 0.5) return baseIdx;
    let cloned = seamCloneCache.get(baseIdx);
    if (cloned === undefined) {
      cloned = pushRenderVert(baseIdx, u + 1.0);
      seamCloneCache.set(baseIdx, cloned);
    }
    return cloned;
  };

  const extIndices: number[] = [];
  const intIndices: number[] = [];
  const baseTrianglesArr: number[] = [];

  for (let f = 0; f < smoothQM.faces.length; f++) {
    const q = smoothQM.faces[f];
    baseTrianglesArr.push(q[0], q[1], q[2], q[0], q[2], q[3]);

    let minU = Infinity;
    let maxU = -Infinity;
    for (let k = 0; k < 4; k++) {
      const u = smoothQM.vertices[q[k]].uv.x;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
    }
    const crossSeam = maxU - minU > 0.5;
    const a = crossSeam ? getSeamClone(q[0]) : q[0];
    const b = crossSeam ? getSeamClone(q[1]) : q[1];
    const c = crossSeam ? getSeamClone(q[2]) : q[2];
    const d = crossSeam ? getSeamClone(q[3]) : q[3];

    const target = smoothFaceInt[f] ? intIndices : extIndices;
    target.push(a, b, c, a, c, d);
  }

  const indices = new Uint32Array(extIndices.length + intIndices.length);
  indices.set(extIndices, 0);
  indices.set(intIndices, extIndices.length);

  // Collect DNA masks & landmark indices
  const dnaMasks = {} as Record<DnaMaskKey, Float32Array>;
  for (const key of ALL_DNA_MASK_KEYS) {
    const arr = new Float32Array(vCount);
    for (let i = 0; i < vCount; i++) arr[i] = smoothMeta[i].masks[key];
    dnaMasks[key] = arr;
  }

  const allLandmarks: LandmarkKey[] = [
    'neckSeam',
    'upperLidMarginL',
    'upperLidMarginR',
    'lowerLidMarginL',
    'lowerLidMarginR',
    'canthusInL',
    'canthusOutL',
    'canthusInR',
    'canthusOutR',
    'orbitCenterRefL',
    'orbitCenterRefR',
    'browPathL',
    'browPathR',
    'noseTip',
    'noseBridgeMid',
    'alarL',
    'alarR',
    'mouthCornerL',
    'mouthCornerR',
    'lipUpperMid',
    'lipLowerMid',
    'earMountL',
    'earMountR',
    'tmjL',
    'tmjR',
    'crownTop',
    'hairlineFront',
  ];
  const landmarks = {} as Record<LandmarkKey, number[]>;
  for (const lk of allLandmarks) landmarks[lk] = [];
  const scalpList: number[] = [];
  const hairlineList: number[] = [];

  for (let i = 0; i < vCount; i++) {
    const m = smoothMeta[i];
    for (const t of m.tags) landmarks[t].push(i);
    if (m.isScalp) scalpList.push(i);
    if (m.isHairline) hairlineList.push(i);
  }
  landmarks.neckSeam = Array.from(neckSeamBaseIndices);

  cachedCanonicalBase = {
    vertexCount: vCount,
    renderVertexCount: renderToBaseArr.length,
    basePositions,
    renderUvs: new Float32Array(renderUvsArr),
    renderSkinIndices: new Uint16Array(renderSkinIdxArr),
    renderSkinWeights: new Float32Array(renderSkinWgtArr),
    indices,
    exteriorIndexCount: extIndices.length,
    renderToBaseVertex: new Uint32Array(renderToBaseArr),
    baseToRenderVertices,
    neckSeamBaseIndices,
    dnaMasks,
    landmarks,
    scalpVertexIndices: new Uint32Array(scalpList),
    hairlineLoopIndices: new Uint32Array(hairlineList),
    baseTriangles: new Uint32Array(baseTrianglesArr),
  };

  return cachedCanonicalBase;
}

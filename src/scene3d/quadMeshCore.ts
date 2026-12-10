import * as THREE from 'three';

export type SkinWeightPair = [number, number];

export const RIG_BONE_IDX = {
  hips: 0,
  spine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  shoulderL: 5,
  upperArmL: 6,
  foreArmL: 7,
  handL: 8,
  shoulderR: 9,
  upperArmR: 10,
  foreArmR: 11,
  handR: 12,
  thighL: 13,
  shinL: 14,
  footL: 15,
  thighR: 16,
  shinR: 17,
  footR: 18,
} as const;

export const HEAD_MORPH_NAMES = [
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeWideLeft',
  'eyeWideRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'browDownLeft',
  'browDownRight',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
  'jawOpen',
  'mouthSmile',
  'mouthFrown',
  'mouthPress',
  'mouthStretch',
  'viseme_aa',
  'viseme_E',
  'viseme_O',
  'viseme_PP',
  'viseme_SS',
] as const;

/**
 * Canonical normalized (relative to height H) portrait landmark anchors shared between
 * the Catmull-Clark subdivided whole-body mesh, skin UV texture, and facial features
 * using a natural ~1:6.5 child head-to-body ratio (head height ≈ 0.154 * H).
 */
export const FACE_ANCHORS = {
  chinY: 0.844,
  chinTipY: 0.851,
  lowerLipY: 0.8645,
  mouthY: 0.8705,
  upperLipY: 0.876,
  philtrumY: 0.8815,
  noseBaseY: 0.8875,
  nostrilY: 0.889,
  noseTipY: 0.8945,
  eyeY: 0.9165,
  eyeX: 0.0248,
  eyeCenterZ: 0.0568,
  eyeRadius: 0.0124,
  browY: 0.933,
  mouthCenterZ: 0.0585,
  mouthSurfaceZ: 0.0672,
  earY: 0.905,
  earX: 0.0558,
  earZ: -0.0045,
  hairCenterY: 0.932,
  hairCenterZ: 0.0005,
} as const;

/**
 * Maps normalized vertical position ny (in 0.802..1.002) to unified skin texture V (0.38..0.98).
 */
export function nyToHeadSkinV(ny: number): number {
  const t = THREE.MathUtils.clamp((ny - 0.802) / (1.002 - 0.802), 0, 1);
  return THREE.MathUtils.lerp(0.38, 0.98, t);
}

/**
 * Maps front-face horizontal offset fx (x / H) and cranial half-width rxNorm to unified U (0.5 = +Z front).
 */
export function frontFxToSkinU(fx: number, rxNorm = 0.058): number {
  const theta = Math.asin(THREE.MathUtils.clamp(fx / rxNorm, -0.98, 0.98));
  return 0.5 + theta / (Math.PI * 2);
}

export function normalizeSkinWeights(pairs: SkinWeightPair[]): SkinWeightPair[] {
  const merged: SkinWeightPair[] = [];
  for (const [b, w] of pairs) {
    if (w <= 0.0005) continue;
    const found = merged.find((p) => p[0] === b);
    if (found) found[1] += w;
    else merged.push([b, w]);
  }
  if (merged.length === 0) return [[0, 1]];
  merged.sort((a, b) => b[1] - a[1]);
  const top = merged.slice(0, 4);
  let sum = 0;
  for (const p of top) sum += p[1];
  const inv = sum > 1e-6 ? 1 / sum : 1;
  return top.map(([b, w]) => [b, w * inv]);
}

export function blendSkinWeights(
  items: Array<{ weights: SkinWeightPair[]; factor: number }>
): SkinWeightPair[] {
  const combined: SkinWeightPair[] = [];
  for (const { weights, factor } of items) {
    if (factor <= 0) continue;
    for (const [b, w] of weights) {
      combined.push([b, w * factor]);
    }
  }
  return normalizeSkinWeights(combined);
}

export interface QuadVertex {
  pos: THREE.Vector3;
  uv: THREE.Vector2;
  weights: SkinWeightPair[];
}

export class QuadMeshBuilder {
  public vertices: QuadVertex[] = [];
  public faces: Array<[number, number, number, number]> = [];

  public addVertex(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    weights: SkinWeightPair[]
  ): number {
    const id = this.vertices.length;
    this.vertices.push({
      pos: new THREE.Vector3(x, y, z),
      uv: new THREE.Vector2(u, v),
      weights: normalizeSkinWeights(weights),
    });
    return id;
  }

  public addQuad(a: number, b: number, c: number, d: number) {
    this.faces.push([a, b, c, d]);
  }
}

export function stitchColumnRingQuads(
  qm: QuadMeshBuilder,
  ringA: number[],
  ringB: number[],
  flip = false
) {
  const n = ringA.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (flip) {
      qm.addQuad(ringA[i], ringB[i], ringB[j], ringA[j]);
    } else {
      qm.addQuad(ringA[i], ringA[j], ringB[j], ringB[i]);
    }
  }
}

export function capClosedLoop(
  qm: QuadMeshBuilder,
  ring: number[],
  centerIdx: number,
  reverse = false
) {
  const n = ring.length;
  if (n % 2 === 0) {
    for (let i = 0; i < n; i += 2) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const c = ring[(i + 2) % n];
      if (reverse) {
        qm.addQuad(centerIdx, c, b, a);
      } else {
        qm.addQuad(a, b, c, centerIdx);
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      if (reverse) qm.addQuad(centerIdx, b, a, centerIdx);
      else qm.addQuad(a, b, centerIdx, centerIdx);
    }
  }
}

import * as THREE from 'three';
import {
  blendSkinWeights,
  capClosedLoop,
  FACE_ANCHORS,
  frontFxToSkinU,
  HEAD_MORPH_NAMES,
  normalizeSkinWeights,
  nyToHeadSkinV,
  QuadMeshBuilder,
  QuadVertex,
  RIG_BONE_IDX,
  SkinWeightPair,
  stitchColumnRingQuads,
} from './quadMeshCore';
import {
  ALL_HEAD_MORPH_NAMES,
  EXTRA_EXPRESSION_MORPH_NAMES,
  FACIAL_IDENTITY_MORPH_NAMES,
  FacialIdentityDNA,
  FacialIdentityMorphName,
  NEUTRAL_FACIAL_IDENTITY,
} from './head/headTypes';
import {
  DEFAULT_SLOT_FACIAL_IDENTITIES,
  generateFacialIdentityFromSeed,
  resolveFacialIdentity,
} from './head/facialDna';
import {
  CANONICAL_NECK_SEAM_COUNT,
  CANONICAL_NECK_Y,
  getCanonicalHeadBase,
  getCanonicalNeckSeamPositions,
} from './head/canonicalHeadBase';
import { markAsSharedResource } from './modelLoader';

export {
  ALL_HEAD_MORPH_NAMES,
  capClosedLoop,
  DEFAULT_SLOT_FACIAL_IDENTITIES,
  EXTRA_EXPRESSION_MORPH_NAMES,
  FACE_ANCHORS,
  FACIAL_IDENTITY_MORPH_NAMES,
  frontFxToSkinU,
  generateFacialIdentityFromSeed,
  HEAD_MORPH_NAMES,
  NEUTRAL_FACIAL_IDENTITY,
  normalizeSkinWeights,
  nyToHeadSkinV,
  QuadMeshBuilder,
  resolveFacialIdentity,
  RIG_BONE_IDX,
  stitchColumnRingQuads,
};
export type { FacialIdentityDNA, FacialIdentityMorphName, QuadVertex, SkinWeightPair };

/**
 * 1-pass Catmull-Clark subdivision on a manifold closed-topology quad mesh.
 * Handles radial UV wrap seams cleanly without interpolating across u=0/1.
 */
export function subdivideQuadMesh(src: QuadMeshBuilder): QuadMeshBuilder {
  const nVerts = src.vertices.length;
  const nFaces = src.faces.length;

  const facePoints: QuadVertex[] = new Array(nFaces);
  const vertFaces: number[][] = Array.from({ length: nVerts }, () => []);
  const vertEdges: number[][] = Array.from({ length: nVerts }, () => []);

  interface EdgeRec {
    v0: number;
    v1: number;
    faces: number[];
    index: number;
  }
  const edgeMap = new Map<string, EdgeRec>();
  const edgeList: EdgeRec[] = [];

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

  for (let f = 0; f < nFaces; f++) {
    const quad = src.faces[f];
    const fpPos = new THREE.Vector3();
    let fpV = 0;
    const fUs: number[] = [];
    const wItems: Array<{ weights: SkinWeightPair[]; factor: number }> = [];

    for (let k = 0; k < 4; k++) {
      const vi = quad[k];
      const v = src.vertices[vi];
      fpPos.add(v.pos);
      fpV += v.uv.y;
      fUs.push(v.uv.x);
      wItems.push({ weights: v.weights, factor: 0.25 });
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
    facePoints[f] = {
      pos: fpPos,
      uv: new THREE.Vector2(avgUWrapped(fUs), fpV * 0.25),
      weights: blendSkinWeights(wItems),
    };
  }

  const out = new QuadMeshBuilder();

  // 1. Face points
  for (let f = 0; f < nFaces; f++) {
    out.vertices.push(facePoints[f]);
  }

  // 2. Edge points
  const edgeOffset = nFaces;
  for (let e = 0; e < edgeList.length; e++) {
    const rec = edgeList[e];
    const va = src.vertices[rec.v0];
    const vb = src.vertices[rec.v1];
    const pos = new THREE.Vector3().addVectors(va.pos, vb.pos);
    let u: number;
    let v: number;

    if (rec.faces.length === 2) {
      const f0 = facePoints[rec.faces[0]];
      const f1 = facePoints[rec.faces[1]];
      pos.add(f0.pos).add(f1.pos).multiplyScalar(0.25);
      u = avgUWrapped([va.uv.x, vb.uv.x, f0.uv.x, f1.uv.x]);
      v = (va.uv.y + vb.uv.y + f0.uv.y + f1.uv.y) * 0.25;
    } else {
      pos.multiplyScalar(0.5);
      u = avgUWrapped([va.uv.x, vb.uv.x]);
      v = (va.uv.y + vb.uv.y) * 0.5;
    }

    out.vertices.push({
      pos,
      uv: new THREE.Vector2(u, v),
      weights: blendSkinWeights([
        { weights: va.weights, factor: 0.5 },
        { weights: vb.weights, factor: 0.5 },
      ]),
    });
  }

  // 3. Updated original vertices
  const vertOffset = nFaces + edgeList.length;
  for (let vi = 0; vi < nVerts; vi++) {
    const orig = src.vertices[vi];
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
      for (const fi of adjFaces) F.add(facePoints[fi].pos);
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

    out.addQuad(vertOffset + v0, e01, fIdx, e30);
    out.addQuad(e01, vertOffset + v1, e12, fIdx);
    out.addQuad(fIdx, e12, vertOffset + v2, e23);
    out.addQuad(e30, fIdx, e23, vertOffset + v3);
  }

  return out;
}

/**
 * Converts a QuadMeshBuilder to an indexed Three.js BufferGeometry.
 * Automatically unwraps back-seam UV edges (where |du| > 0.5) by emitting local UV-cloned vertices
 * AFTER normal computation so vertex normals remain 100% seamless while UV textures never smear.
 */
export function quadMeshToBufferGeometry(
  qm: QuadMeshBuilder,
  includeHeadMorphs = false,
  H = 1.32
): THREE.BufferGeometry {
  const baseCount = qm.vertices.length;

  // Compute smooth normals on the shared watertight vertex topology first
  const rawPos = new Float32Array(baseCount * 3);
  for (let i = 0; i < baseCount; i++) {
    const p = qm.vertices[i].pos;
    rawPos[i * 3] = p.x;
    rawPos[i * 3 + 1] = p.y;
    rawPos[i * 3 + 2] = p.z;
  }
  const rawIndices = new Uint32Array(qm.faces.length * 6);
  for (let f = 0; f < qm.faces.length; f++) {
    const [a, b, c, d] = qm.faces[f];
    rawIndices[f * 6] = a;
    rawIndices[f * 6 + 1] = b;
    rawIndices[f * 6 + 2] = c;
    rawIndices[f * 6 + 3] = a;
    rawIndices[f * 6 + 4] = c;
    rawIndices[f * 6 + 5] = d;
  }
  const tmpGeo = new THREE.BufferGeometry();
  tmpGeo.setAttribute('position', new THREE.BufferAttribute(rawPos, 3));
  tmpGeo.setIndex(new THREE.BufferAttribute(rawIndices, 1));
  tmpGeo.computeVertexNormals();
  const rawNormals = tmpGeo.getAttribute('normal').array as Float32Array;
  tmpGeo.dispose();

  // Build final vertex list cloning only UV-seam vertices where a quad crosses u ~ 0 <-> 1
  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outSkinIdx: number[] = [];
  const outSkinWgt: number[] = [];
  const outMorphs: number[][] = includeHeadMorphs ? ALL_HEAD_MORPH_NAMES.map(() => []) : [];
  const finalIndices: number[] = [];

  const pushVertex = (srcIdx: number, uOverride: number): number => {
    const outIdx = outPos.length / 3;
    const v = qm.vertices[srcIdx];
    outPos.push(v.pos.x, v.pos.y, v.pos.z);
    outNorm.push(rawNormals[srcIdx * 3], rawNormals[srcIdx * 3 + 1], rawNormals[srcIdx * 3 + 2]);
    outUv.push(uOverride, v.uv.y);
    for (let k = 0; k < 4; k++) {
      outSkinIdx.push(v.weights[k]?.[0] ?? 0);
      outSkinWgt.push(v.weights[k]?.[1] ?? 0);
    }
    if (includeHeadMorphs) {
      // Legacy fallback no longer populates body morphs; head morphs live solely on HeadMesh.
      for (let m = 0; m < ALL_HEAD_MORPH_NAMES.length; m++) {
        outMorphs[m].push(v.pos.x, v.pos.y, v.pos.z);
      }
    }
    return outIdx;
  };

  // Emit primary vertices first
  for (let i = 0; i < baseCount; i++) {
    pushVertex(i, qm.vertices[i].uv.x);
  }
  const seamCloneCache = new Map<number, number>();
  const getSeamVertex = (srcIdx: number): number => {
    const u = qm.vertices[srcIdx].uv.x;
    if (u >= 0.5) return srcIdx;
    let cloned = seamCloneCache.get(srcIdx);
    if (cloned === undefined) {
      cloned = pushVertex(srcIdx, u + 1.0);
      seamCloneCache.set(srcIdx, cloned);
    }
    return cloned;
  };

  for (let f = 0; f < qm.faces.length; f++) {
    const q = qm.faces[f];
    let minU = Infinity;
    let maxU = -Infinity;
    for (let k = 0; k < 4; k++) {
      const u = qm.vertices[q[k]].uv.x;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
    }
    const crossSeam = maxU - minU > 0.5;
    const a = crossSeam ? getSeamVertex(q[0]) : q[0];
    const b = crossSeam ? getSeamVertex(q[1]) : q[1];
    const c = crossSeam ? getSeamVertex(q[2]) : q[2];
    const d = crossSeam ? getSeamVertex(q[3]) : q[3];
    finalIndices.push(a, b, c, a, c, d);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSkinIdx, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSkinWgt, 4));
  geo.setIndex(finalIndices);

  if (includeHeadMorphs) {
    geo.morphAttributes.position = ALL_HEAD_MORPH_NAMES.map((name, idx) => {
      const attr = new THREE.Float32BufferAttribute(outMorphs[idx], 3);
      attr.name = name;
      return attr;
    });
  }

  return geo;
}

/**
 * Radial elliptical ring where i = 0 is BACK CENTER (-Z, theta = PI, u = 0)
 * and i = n/2 is FRONT CENTER (+Z, theta = 2*PI = 0, u = 0.5).
 * Moving i: 0 -> n/4 (-X right) -> n/2 (+Z front) -> 3n/4 (+X left) -> 0 (-Z back).
 */
function addRadialRing(
  qm: QuadMeshBuilder,
  n: number,
  cx: number,
  y: number,
  cz: number,
  rx: number,
  rz: number,
  vCoord: number,
  weights: SkinWeightPair[],
  deform?: (theta: number, x: number, z: number) => [number, number, number]
): number[] {
  const ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const theta = Math.PI + u * Math.PI * 2;
    let x = cx + Math.sin(theta) * rx;
    let z = cz + Math.cos(theta) * rz;
    let py = y;
    if (deform) {
      const d = deform(theta, x - cx, z - cz);
      x += d[0];
      py += d[1];
      z += d[2];
    }
    ids.push(qm.addVertex(x, py, z, u, vCoord, weights));
  }
  return ids;
}

function avgUWrappedPair(uA: number, uB: number): number {
  const cross = Math.abs(uA - uB) > 0.5;
  const ua = cross && uA < 0.5 ? uA + 1 : uA;
  const ub = cross && uB < 0.5 ? uB + 1 : uB;
  const r = (ua + ub) * 0.5;
  return r >= 1 ? r - 1 : r;
}

/**
 * Seamless 1-to-3 all-quad topology step-up between any ring of length M and M*3
 * (preserving manifold quad flow and wrapped radial UVs without triangles).
 */
function stitch1To3QuadRing(
  qm: QuadMeshBuilder,
  botRing: number[],
  topRing: number[],
  midWeights: SkinWeightPair[],
  flip = false
) {
  const nBot = botRing.length;
  const midVerts: number[] = [];
  for (let k = 0; k < nBot; k++) {
    const b0 = qm.vertices[botRing[k]];
    const b1 = qm.vertices[botRing[(k + 1) % nBot]];
    const t1 = qm.vertices[topRing[k * 3 + 1]];
    const t2 = qm.vertices[topRing[k * 3 + 2]];

    const m0 = qm.addVertex(
      THREE.MathUtils.lerp((b0.pos.x + b1.pos.x) * 0.5, t1.pos.x, 0.52),
      (b0.pos.y + t1.pos.y) * 0.5,
      THREE.MathUtils.lerp((b0.pos.z + b1.pos.z) * 0.5, t1.pos.z, 0.52),
      avgUWrappedPair(b0.uv.x, t1.uv.x),
      (b0.uv.y + t1.uv.y) * 0.5,
      midWeights
    );
    const m1 = qm.addVertex(
      THREE.MathUtils.lerp((b0.pos.x + b1.pos.x) * 0.5, t2.pos.x, 0.52),
      (b1.pos.y + t2.pos.y) * 0.5,
      THREE.MathUtils.lerp((b0.pos.z + b1.pos.z) * 0.5, t2.pos.z, 0.52),
      avgUWrappedPair(b1.uv.x, t2.uv.x),
      (b1.uv.y + t2.uv.y) * 0.5,
      midWeights
    );
    midVerts.push(m0, m1);
  }

  for (let k = 0; k < nBot; k++) {
    const b0 = botRing[k];
    const b1 = botRing[(k + 1) % nBot];
    const m0 = midVerts[k * 2];
    const m1 = midVerts[k * 2 + 1];
    const t0 = topRing[k * 3];
    const t1 = topRing[k * 3 + 1];
    const t2 = topRing[k * 3 + 2];
    const t3 = topRing[(k * 3 + 3) % topRing.length];

    if (flip) {
      qm.addQuad(t0, t1, m0, b0);
      qm.addQuad(m0, m1, b1, b0);
      qm.addQuad(t1, t2, m1, m0);
      qm.addQuad(t2, t3, b1, m1);
    } else {
      qm.addQuad(b0, m0, t1, t0);
      qm.addQuad(b0, b1, m1, m0);
      qm.addQuad(m0, m1, t2, t1);
      qm.addQuad(m1, b1, t3, t2);
    }
  }
}

/**
 * Canonical subdivided topology caches (unit-height template + scaled/variant BufferGeometries)
 * so Catmull-Clark subdivision & smooth normal computation run once per archetype rather than
 * on every Studio UI toggle or character rebuild.
 */
interface CanonicalWholeBodyTemplate {
  baseGeo: THREE.BufferGeometry;
}
const canonicalBodyTemplateCache = new Map<string, CanonicalWholeBodyTemplate>();
const scaledWholeBodyGeoCache = new Map<string, THREE.BufferGeometry>();
const dressGeoCache = new Map<string, { dressGeo: THREE.BufferGeometry; trimGeo: THREE.BufferGeometry }>();
const shirtTrousersGeoCache = new Map<
  string,
  { shirtGeo: THREE.BufferGeometry; trousersGeo: THREE.BufferGeometry; trimGeo: THREE.BufferGeometry }
>();

function cloneScaledWholeBodyGeometry(templateGeo: THREE.BufferGeometry, H: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const srcPos = templateGeo.getAttribute('position') as THREE.BufferAttribute;
  const scaledPos = new Float32Array(srcPos.array.length);
  for (let i = 0; i < scaledPos.length; i++) {
    scaledPos[i] = srcPos.array[i] * H;
  }
  geo.setAttribute('position', new THREE.BufferAttribute(scaledPos, 3));
  // Normals, UVs, skin weights, and index topology are 100% uniform-scale invariant
  geo.setAttribute('normal', templateGeo.getAttribute('normal'));
  geo.setAttribute('uv', templateGeo.getAttribute('uv'));
  geo.setAttribute('skinIndex', templateGeo.getAttribute('skinIndex'));
  geo.setAttribute('skinWeight', templateGeo.getAttribute('skinWeight'));
  if (templateGeo.index) geo.setIndex(templateGeo.index);

  const srcMorphs = templateGeo.morphAttributes.position as THREE.BufferAttribute[] | undefined;
  if (srcMorphs) {
    geo.morphAttributes.position = srcMorphs.map((mAttr) => {
      const mArr = new Float32Array(mAttr.array.length);
      for (let i = 0; i < mArr.length; i++) {
        mArr[i] = mAttr.array[i] * H;
      }
      const outAttr = new THREE.BufferAttribute(mArr, 3);
      outAttr.name = mAttr.name;
      return outAttr;
    });
  }
  if (templateGeo.userData?.neckSeamNormals) {
    geo.userData.neckSeamNormals = templateGeo.userData.neckSeamNormals;
  }
  markAsSharedResource(geo);
  return geo;
}

/**
 * Builds ONE UNIFIED, WATERTIGHT, CATMULL-CLARK SUBDIVIDED WHOLE-BODY HUMAN MESH:
 * - ~1:6.5 child head-to-body archetype with natural anatomical proportions
 * - Anatomical Torso (ribcage, pectoral/sternum contour, waist taper, iliac crest, glutes, clavicle & trapezius)
 * - Sculpted Arms (deltoid, biceps/triceps, elbow, brachioradialis forearm, wrist) & Hands (palm pads + 5 curled articulated fingers)
 * - Sculpted Legs (quads/hamstrings, patella/popliteal knee, asymmetric gastrocnemius calves, ankle malleoli) & Feet (heel, arch, ball, 5 tapered toes)
 * - Canonical topology caching keyed by build archetype & height.
 */
export function buildUnifiedWholeBodyGeometry(
  H: number,
  build: number,
  showBareToes: boolean,
  upperArmL: THREE.Bone,
  foreArmL: THREE.Bone,
  handL: THREE.Bone,
  upperArmR: THREE.Bone,
  foreArmR: THREE.Bone,
  handR: THREE.Bone,
  thighL: THREE.Bone,
  shinL: THREE.Bone,
  footL: THREE.Bone,
  thighR: THREE.Bone,
  shinR: THREE.Bone,
  footR: THREE.Bone
): THREE.BufferGeometry {
  const roundedBuild = Number(build.toFixed(3));
  const fullKey = `${H.toFixed(4)}_${roundedBuild}_${showBareToes ? 1 : 0}`;
  const cachedFull = scaledWholeBodyGeoCache.get(fullKey);
  if (cachedFull) return cachedFull;

  const tplKey = `${roundedBuild}_${showBareToes ? 1 : 0}`;
  let tpl = canonicalBodyTemplateCache.get(tplKey);
  if (tpl) {
    const geo = cloneScaledWholeBodyGeometry(tpl.baseGeo, H);
    scaledWholeBodyGeoCache.set(fullKey, geo);
    return geo;
  }

  // Extract unit-height (normalized / H) bone world transforms from the live bind skeleton
  const invH = 1 / Math.max(1e-4, H);
  const unitBonePos = (b: THREE.Bone) => b.getWorldPosition(new THREE.Vector3()).multiplyScalar(invH);
  const unitBoneQuat = (b: THREE.Bone) => b.getWorldQuaternion(new THREE.Quaternion());
  const unitBonePoint = (b: THREE.Bone, localNorm: [number, number, number]) =>
    new THREE.Vector3(localNorm[0] * H, localNorm[1] * H, localNorm[2] * H)
      .applyMatrix4(b.matrixWorld)
      .multiplyScalar(invH);

  // Build canonical topology at unit scale U = 1.0, then scale cleanly per H
  const U = 1.0;
  const qm = new QuadMeshBuilder();
  const N = 24;
  // Radial convention: i=0 Back (-Z, theta=PI), i=6 Right (-X), i=12 Front (+Z), i=18 Left (+X)

  // --- ANATOMICAL TORSO STACK (Pelvis -> Glutes -> Iliac -> Waist -> Ribcage -> Pectorals -> Clavicles -> Trapezius -> Neck) ---
  const rPelvisBase = addRadialRing(
    qm,
    N,
    0,
    0.468 * U,
    0.006 * U,
    0.091 * U * build,
    0.070 * U * build,
    0.20,
    [[RIG_BONE_IDX.hips, 0.92], [RIG_BONE_IDX.thighL, 0.04], [RIG_BONE_IDX.thighR, 0.04]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      // Sub-gluteal shelf fullness posteriorly + soft anterior inguinal taper
      const gluteBase = Math.max(0, -cosT) * Math.exp(-Math.pow(absSin - 0.42, 2) / 0.10) * 0.011 * build;
      const cleftTuck = Math.max(0, -cosT) * Math.exp(-(absSin * absSin) / 0.03) * -0.006 * build;
      return [0, 0, -gluteBase - cleftTuck];
    }
  );

  const rGlutePeak = addRadialRing(
    qm,
    N,
    0,
    0.502 * U,
    0.005 * U,
    0.096 * U * build,
    0.072 * U * build,
    0.22,
    [[RIG_BONE_IDX.hips, 0.90], [RIG_BONE_IDX.spine, 0.10]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const gluteLobe = Math.max(0, -cosT) * Math.exp(-Math.pow(absSin - 0.45, 2) / 0.14) * 0.017 * build;
      const natalCleft = Math.max(0, -cosT) * Math.exp(-(absSin * absSin) / 0.025) * -0.007 * build;
      const trochanter = Math.pow(absSin, 2.2) * 0.004 * build;
      return [Math.sign(Math.sin(theta)) * trochanter, 0, -gluteLobe - natalCleft];
    }
  );

  const rIliac = addRadialRing(
    qm,
    N,
    0,
    0.544 * U,
    0.008 * U,
    0.088 * U * build,
    0.067 * U * build,
    0.24,
    [[RIG_BONE_IDX.hips, 0.56], [RIG_BONE_IDX.spine, 0.44]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      // Lumbar curve dip + subtle ASIS pelvic front plane
      const lumbar = Math.max(0, -cosT) * Math.exp(-(absSin * absSin) / 0.16) * 0.005 * build;
      const asis = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.55, 2) / 0.08) * 0.003 * build;
      return [0, 0, lumbar + asis];
    }
  );

  const rWaist = addRadialRing(
    qm,
    N,
    0,
    0.585 * U,
    0.010 * U,
    0.079 * U * build,
    0.061 * U * build,
    0.26,
    [[RIG_BONE_IDX.spine, 0.72], [RIG_BONE_IDX.hips, 0.18], [RIG_BONE_IDX.chest, 0.10]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      // Erector spinae back muscles flanking spinal furrow + gentle abdominal tone
      const backFurrow = Math.max(0, -cosT) * Math.exp(-(absSin * absSin) / 0.03) * 0.004 * build;
      const erector = Math.max(0, -cosT) * Math.exp(-Math.pow(absSin - 0.34, 2) / 0.08) * 0.004 * build;
      const navelPlane = Math.max(0, cosT) * Math.exp(-(absSin * absSin) / 0.12) * 0.0025 * build;
      return [0, 0, backFurrow - erector + navelPlane];
    }
  );

  const rRibBase = addRadialRing(
    qm,
    N,
    0,
    0.630 * U,
    0.009 * U,
    0.087 * U * build,
    0.066 * U * build,
    0.28,
    [[RIG_BONE_IDX.spine, 0.55], [RIG_BONE_IDX.chest, 0.45]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const costalArch = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.38, 2) / 0.12) * 0.0035 * build;
      const spineDip = Math.max(0, -cosT) * Math.exp(-(absSin * absSin) / 0.035) * 0.0045 * build;
      return [0, 0, costalArch + spineDip];
    }
  );

  const rLowerChest = addRadialRing(
    qm,
    N,
    0,
    0.674 * U,
    0.009 * U,
    0.095 * U * build,
    0.070 * U * build,
    0.30,
    [[RIG_BONE_IDX.chest, 0.80], [RIG_BONE_IDX.spine, 0.20]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const pecLower = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.38, 2) / 0.14) * 0.0045 * build;
      const latBack = Math.max(0, -cosT) * Math.exp(-Math.pow(absSin - 0.62, 2) / 0.10) * 0.0045 * build;
      const spineDip = Math.max(0, -cosT) * Math.exp(-(absSin * absSin) / 0.035) * 0.0045 * build;
      return [Math.sign(Math.sin(theta)) * latBack * 0.4, 0, pecLower - latBack + spineDip];
    }
  );

  const rMidChest = addRadialRing(
    qm,
    N,
    0,
    0.728 * U,
    0.008 * U,
    0.108 * U * build,
    0.073 * U * build,
    0.32,
    [[RIG_BONE_IDX.chest, 0.92], [RIG_BONE_IDX.neck, 0.08]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      // Broad ribcage + pectoral swell + scapular shoulder blades posteriorly
      const pec = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.40, 2) / 0.14) * 0.006 * build;
      const sternum = Math.max(0, cosT) * Math.exp(-(absSin * absSin) / 0.04) * -0.002 * build;
      const scapula = Math.max(0, -cosT) * Math.exp(-Math.pow(absSin - 0.45, 2) / 0.10) * 0.006 * build;
      const spineGroove = Math.max(0, -cosT) * Math.exp(-(absSin * absSin) / 0.03) * 0.005 * build;
      return [0, 0, pec + sternum - scapula + spineGroove];
    }
  );

  const rShoulderTop = addRadialRing(
    qm,
    N,
    0,
    0.774 * U,
    0.006 * U,
    0.092 * U * build,
    0.060 * U * build,
    0.35,
    [[RIG_BONE_IDX.chest, 0.78], [RIG_BONE_IDX.neck, 0.22]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      // Clavicle ridge + suprasternal notch dip + trapezius upper slope
      const clavicle = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.46, 2) / 0.10) * 0.0042 * build;
      const sternalNotch = Math.max(0, cosT) * Math.exp(-(absSin * absSin) / 0.05) * -0.004 * build;
      const trapRidge = Math.max(0, -cosT) * (1 - absSin * 0.5) * 0.009;
      return [0, trapRidge, clavicle + sternalNotch];
    }
  );

  const rClavicleNeck = addRadialRing(
    qm,
    N,
    0,
    0.794 * U,
    0.007 * U,
    0.045 * U * build,
    0.040 * U * build,
    0.37,
    [[RIG_BONE_IDX.neck, 0.45], [RIG_BONE_IDX.chest, 0.55]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const trapSlope = Math.max(0, -cosT) * 0.004 - absSin * 0.002;
      const sternalPit = Math.max(0, cosT) * Math.exp(-(absSin * absSin) / 0.06) * -0.0028;
      return [0, trapSlope, sternalPit];
    }
  );

  // Graceful slender stylized neck transitioning cleanly up to submental jaw base
  const rNeckBase = addRadialRing(
    qm,
    N,
    0,
    0.810 * U,
    0.0075 * U,
    0.0278 * U,
    0.0288 * U,
    nyToHeadSkinV(0.810),
    [[RIG_BONE_IDX.neck, 0.68], [RIG_BONE_IDX.chest, 0.32]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const scm = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.36, 2) / 0.07) * 0.0012;
      const nape = Math.max(0, -cosT) * Math.exp(-(absSin * absSin) / 0.05) * 0.0015;
      return [0, 0, scm + nape];
    }
  );

  // Exact 24-column neck boundary (48 subdivided verts after 1x Catmull-Clark) matching CanonicalHeadBase
  const rNeckTop = addRadialRing(
    qm,
    N,
    0,
    CANONICAL_NECK_Y * U,
    0.0080 * U,
    0.0252 * U,
    0.0272 * U,
    nyToHeadSkinV(CANONICAL_NECK_Y),
    [[RIG_BONE_IDX.neck, 0.45], [RIG_BONE_IDX.head, 0.55]]
  );

  // Connect pelvis -> glutes -> iliac -> waist -> lowerChest -> midChest -> shoulderTop -> neck boundary
  stitchColumnRingQuads(qm, rPelvisBase, rGlutePeak);
  stitchColumnRingQuads(qm, rGlutePeak, rIliac);
  stitchColumnRingQuads(qm, rIliac, rWaist);
  stitchColumnRingQuads(qm, rWaist, rRibBase);
  stitchColumnRingQuads(qm, rRibBase, rLowerChest);

  const stitchChestSkipArms = (rA: number[], rB: number[]) => {
    for (let c = 0; c < N; c++) {
      if (c === 5 || c === 6 || c === 17 || c === 18) continue;
      const cn = (c + 1) % N;
      qm.addQuad(rA[c], rA[cn], rB[cn], rB[c]);
    }
  };
  stitchChestSkipArms(rLowerChest, rMidChest);
  stitchChestSkipArms(rMidChest, rShoulderTop);

  stitchColumnRingQuads(qm, rShoulderTop, rClavicleNeck);
  stitchColumnRingQuads(qm, rClavicleNeck, rNeckBase);
  stitchColumnRingQuads(qm, rNeckBase, rNeckTop);

  // --- SEAMLESS PELVIS-TO-LEGS Y-BIFURCATION ---
  const crotchCenter = qm.addVertex(0, 0.444 * U, 0.002 * U, 0.5, 0.18, [
    [RIG_BONE_IDX.hips, 0.72],
    [RIG_BONE_IDX.thighL, 0.14],
    [RIG_BONE_IDX.thighR, 0.14],
  ]);

  const rightTopLoop = [...Array.from({ length: 13 }, (_, k) => rPelvisBase[k]), crotchCenter];
  const leftTopLoop = [...Array.from({ length: 13 }, (_, k) => rPelvisBase[(12 + k) % N]), crotchCenter];

  const addLegBranch = (
    isLeft: boolean,
    topLoop: number[],
    bThigh: THREE.Bone,
    bShin: THREE.Bone,
    bFoot: THREE.Bone
  ) => {
    const idxTh = isLeft ? RIG_BONE_IDX.thighL : RIG_BONE_IDX.thighR;
    const idxSh = isLeft ? RIG_BONE_IDX.shinL : RIG_BONE_IDX.shinR;
    const idxFt = isLeft ? RIG_BONE_IDX.footL : RIG_BONE_IDX.footR;
    const sign = isLeft ? 1 : -1;

    const thighPos = unitBonePos(bThigh);
    const kneePos = unitBonePos(bShin);
    const anklePos = unitBonePos(bFoot);

    const LN = 14;
    // Left topLoop: ang=0 (+Z front) -> +X outer -> PI (-Z back) -> 3PI/2 (-X inner)
    // Right topLoop: ang=PI (-Z back) -> -X outer -> 2PI (+Z front) -> 5PI/2 (+X inner)
    const makeLegRing = (
      cx: number,
      cy: number,
      cz: number,
      rx: number,
      rz: number,
      vCoord: number,
      weights: SkinWeightPair[],
      shape?: (ang: number, outSign: number, front: number) => [number, number, number]
    ): number[] => {
      const ids: number[] = [];
      for (let i = 0; i < LN; i++) {
        const ang = isLeft ? (i / LN) * Math.PI * 2 : Math.PI + (i / LN) * Math.PI * 2;
        const sx = Math.sin(ang);
        const cz0 = Math.cos(ang);
        let px = cx + sx * rx;
        let py = cy;
        let pz = cz + cz0 * rz;
        if (shape) {
          const outFactor = sx * sign; // +1 outer lateral side, -1 inner medial side
          const [dx, dy, dz] = shape(ang, outFactor, cz0);
          px += dx;
          py += dy;
          pz += dz;
        }
        ids.push(qm.addVertex(px, py, pz, 0.05 + (i / LN) * 0.9, vCoord, weights));
      }
      return ids;
    };

    const legStations = [
      {
        // Upper thigh: quadriceps front sweep, inner adductor fill, hamstring back
        y: 0.432 * U,
        x: thighPos.x * 0.94,
        z: thighPos.z + 0.001 * U,
        rx: 0.0445 * U * build,
        rz: 0.0485 * U * build,
        v: 0.17,
        w: [[RIG_BONE_IDX.hips, 0.34], [idxTh, 0.66]] as SkinWeightPair[],
        shape: (_a: number, out: number, front: number): [number, number, number] => [
          sign * Math.max(0, out) * 0.0025 * U * build,
          0,
          Math.max(0, front) * 0.003 * U * build - Math.max(0, -front) * 0.0035 * U * build,
        ],
      },
      {
        // Mid thigh: sculpted vastus lateralis sweep & teardrop quad taper
        y: 0.355 * U,
        x: thighPos.x * 0.98,
        z: thighPos.z + 0.002 * U,
        rx: 0.039 * U * build,
        rz: 0.043 * U * build,
        v: 0.145,
        w: [[idxTh, 0.95], [RIG_BONE_IDX.hips, 0.05]] as SkinWeightPair[],
        shape: (_a: number, out: number, front: number): [number, number, number] => [
          sign * Math.max(0, out) * 0.002 * U * build,
          0,
          Math.max(0, front) * 0.0035 * U * build - Math.max(0, -front) * 0.002 * U * build,
        ],
      },
      {
        // Supra-patellar distal thigh tapering cleanly toward knee
        y: kneePos.y + 0.028 * U,
        x: kneePos.x,
        z: kneePos.z + 0.001 * U,
        rx: 0.0335 * U * build,
        rz: 0.036 * U * build,
        v: 0.12,
        w: [[idxTh, 0.72], [idxSh, 0.28]] as SkinWeightPair[],
        shape: (_a: number, _out: number, front: number): [number, number, number] => [
          0,
          0,
          Math.max(0, front) * 0.0025 * U * build,
        ],
      },
      {
        // Patella & popliteal crease right at knee joint
        y: kneePos.y,
        x: kneePos.x,
        z: kneePos.z + 0.002 * U,
        rx: 0.0315 * U * build,
        rz: 0.033 * U * build,
        v: 0.105,
        w: [[idxTh, 0.50], [idxSh, 0.50]] as SkinWeightPair[],
        shape: (_a: number, out: number, front: number): [number, number, number] => {
          const patella = Math.pow(Math.max(0, front), 2.2) * 0.0042 * U;
          const popliteal = Math.pow(Math.max(0, -front), 1.8) * 0.0032 * U;
          const condyle = Math.max(0, Math.abs(out) - 0.5) * 0.0015 * U;
          return [sign * Math.sign(out) * condyle, 0, patella + popliteal];
        },
      },
      {
        // Infra-patellar tibial tuberosity & upper calf origin
        y: kneePos.y - 0.028 * U,
        x: kneePos.x,
        z: kneePos.z + 0.001 * U,
        rx: 0.0305 * U * build,
        rz: 0.0335 * U * build,
        v: 0.09,
        w: [[idxTh, 0.18], [idxSh, 0.82]] as SkinWeightPair[],
        shape: (_a: number, _out: number, front: number): [number, number, number] => [
          0,
          0,
          Math.max(0, front) * 0.002 * U - Math.max(0, -front) * 0.0035 * U * build,
        ],
      },
      {
        // Gastrocnemius calf belly (asymmetric medial/lateral heads + crisp anterior tibial shin crest)
        y: THREE.MathUtils.lerp(kneePos.y, anklePos.y, 0.34),
        x: anklePos.x,
        z: anklePos.z - 0.0025 * U,
        rx: 0.0325 * U * build,
        rz: 0.0355 * U * build,
        v: 0.072,
        w: [[idxSh, 1.0]] as SkinWeightPair[],
        shape: (_a: number, out: number, front: number): [number, number, number] => {
          const shinCrest = Math.pow(Math.max(0, front), 2.8) * 0.0025 * U;
          const gastro =
            Math.max(0, -front) *
            (0.0068 + Math.max(0, -out) * 0.0022 + Math.max(0, out) * 0.0012) *
            U *
            build;
          return [sign * (out * 0.0012) * U, 0, shinCrest - gastro];
        },
      },
      {
        // Distal soleus / Achilles transition taper
        y: THREE.MathUtils.lerp(kneePos.y, anklePos.y, 0.72),
        x: anklePos.x,
        z: anklePos.z,
        rx: 0.0235 * U * build,
        rz: 0.0255 * U * build,
        v: 0.05,
        w: [[idxSh, 0.90], [idxFt, 0.10]] as SkinWeightPair[],
        shape: (_a: number, _out: number, front: number): [number, number, number] => [
          0,
          0,
          Math.max(0, front) * 0.0012 * U - Math.max(0, -front) * 0.0022 * U,
        ],
      },
      {
        // Ankle with medial (slightly higher) & lateral (lower) malleoli + pinched Achilles tendon
        y: anklePos.y,
        x: anklePos.x,
        z: anklePos.z + 0.002 * U,
        rx: 0.0215 * U * build,
        rz: 0.0245 * U * build,
        v: 0.032,
        w: [[idxSh, 0.35], [idxFt, 0.65]] as SkinWeightPair[],
        shape: (_a: number, out: number, front: number): [number, number, number] => {
          const malleolus = Math.pow(Math.max(0, Math.abs(out) - 0.55), 1.4) * 0.0028 * U;
          const achillesPinch = Math.pow(Math.max(0, -front), 2.0) * 0.0022 * U;
          return [sign * Math.sign(out) * malleolus, out < -0.4 ? 0.0025 * U : 0, achillesPinch];
        },
      },
    ];

    let prev = topLoop;
    for (const st of legStations) {
      const next = makeLegRing(st.x, st.y, st.z, st.rx, st.rz, st.v, st.w, st.shape);
      stitchColumnRingQuads(qm, prev, next, true);
      prev = next;
    }

    // --- ANATOMICAL FOOT (Calcaneus Heel -> Instep + Plantar Arch -> Metatarsal Ball -> Tapered Toe Ridge) ---
    const footInstep = makeLegRing(
      anklePos.x - sign * 0.001 * U,
      0.018 * U,
      anklePos.z + 0.020 * U,
      0.0245 * U,
      0.044 * U,
      0.020,
      [[idxFt, 1.0]],
      (_a, out, front) => {
        // Posterior calcaneus heel pad + raised medial plantar arch + sloped dorsal instep
        const heelExtend = Math.max(0, -front) * 0.006 * U;
        const archLift = out < -0.35 && front > -0.4 && front < 0.5 ? 0.0045 * U * (-out) : 0;
        const instepDrop = front > 0.2 ? -0.002 * U * front : 0;
        return [0, archLift + instepDrop, -heelExtend];
      }
    );
    stitchColumnRingQuads(qm, prev, footInstep, true);

    const footBall = makeLegRing(
      anklePos.x - sign * 0.002 * U,
      0.0125 * U,
      anklePos.z + 0.056 * U,
      0.0275 * U,
      0.032 * U,
      0.013,
      [[idxFt, 1.0]],
      (_a, out, front) => {
        // Wider metatarsal ball + medial hallux alignment + slightly flatter sole bottom
        const medialSkew = out < 0 ? -sign * 0.0025 * U : 0;
        const toeSweep = front > 0.3 && out > 0.2 ? -0.004 * U * out : 0;
        return [medialSkew, 0, toeSweep];
      }
    );
    stitchColumnRingQuads(qm, footInstep, footBall, true);

    const footToeBase = makeLegRing(
      anklePos.x - sign * 0.002 * U,
      0.010 * U,
      anklePos.z + 0.072 * U,
      0.025 * U,
      0.018 * U,
      0.008,
      [[idxFt, 1.0]],
      (_a, out, front) => [
        0,
        0,
        front > 0 && out > 0 ? -0.0055 * U * out : 0,
      ]
    );
    stitchColumnRingQuads(qm, footBall, footToeBase, true);

    const soleCenter = qm.addVertex(
      anklePos.x - sign * 0.002 * U,
      0.0025 * U,
      anklePos.z + (showBareToes ? 0.076 : 0.088) * U,
      0.5,
      0.004,
      [[idxFt, 1.0]]
    );
    capClosedLoop(qm, footToeBase, soleCenter, true);

    // 5 Articulated Tapered Toes (big toe -> pinky cascade with subtle knuckle bend & floor rest)
    if (showBareToes) {
      for (let tIdx = 0; tIdx < 5; tIdx++) {
        const frac = tIdx / 4; // 0 = medial big toe (hallux), 1 = lateral pinky toe
        const tx = anklePos.x + sign * (-0.0165 + frac * 0.0345) * U;
        const tLen = (0.019 - frac * 0.0075) * U;
        const tRad = (0.0063 - frac * 0.0021) * U;
        const tz = anklePos.z + (0.073 - frac * 0.009) * U;
        const toeDriftX = sign * (frac - 0.15) * 0.0018 * U;

        const rToe0 = addRadialRing(qm, 6, tx, tRad * 1.02, tz, tRad, tRad * 0.85, 0.009, [[idxFt, 1]]);
        const rToe1 = addRadialRing(
          qm,
          6,
          tx + toeDriftX * 0.5,
          tRad * 0.92,
          tz + tLen * 0.55,
          tRad * 0.84,
          tRad * 0.72,
          0.006,
          [[idxFt, 1]]
        );
        const rToe2 = addRadialRing(
          qm,
          6,
          tx + toeDriftX,
          tRad * 0.84,
          tz + tLen,
          tRad * 0.68,
          tRad * 0.60,
          0.003,
          [[idxFt, 1]]
        );
        const cap0 = qm.addVertex(tx, tRad * 0.95, tz - 0.002 * U, 0.5, 0.01, [[idxFt, 1]]);
        const toeTip = qm.addVertex(
          tx + toeDriftX,
          tRad * 0.78,
          tz + tLen + 0.0025 * U,
          0.5,
          0.001,
          [[idxFt, 1]]
        );
        capClosedLoop(qm, rToe0, cap0, false);
        stitchColumnRingQuads(qm, rToe0, rToe1, true);
        stitchColumnRingQuads(qm, rToe1, rToe2, true);
        capClosedLoop(qm, rToe2, toeTip, true);
      }
    }
  };

  addLegBranch(true, leftTopLoop, thighL, shinL, footL);
  addLegBranch(false, rightTopLoop, thighR, shinR, footR);

  // --- SEAMLESS CHEST-TO-SHOULDER-TO-ARM-TO-HAND BRANCHES ---
  const addArmBranch = (
    isLeft: boolean,
    bUpper: THREE.Bone,
    bFore: THREE.Bone,
    bHand: THREE.Bone
  ) => {
    const idxSh = isLeft ? RIG_BONE_IDX.shoulderL : RIG_BONE_IDX.shoulderR;
    const idxUA = isLeft ? RIG_BONE_IDX.upperArmL : RIG_BONE_IDX.upperArmR;
    const idxFA = isLeft ? RIG_BONE_IDX.foreArmL : RIG_BONE_IDX.foreArmR;
    const idxHd = isLeft ? RIG_BONE_IDX.handL : RIG_BONE_IDX.handR;
    const sign = isLeft ? 1 : -1;

    const socketLoop = isLeft
      ? [
          rLowerChest[17],
          rLowerChest[18],
          rLowerChest[19],
          rMidChest[19],
          rShoulderTop[19],
          rShoulderTop[18],
          rShoulderTop[17],
          rMidChest[17],
        ]
      : [
          rLowerChest[5],
          rLowerChest[6],
          rLowerChest[7],
          rMidChest[7],
          rShoulderTop[7],
          rShoulderTop[6],
          rShoulderTop[5],
          rMidChest[5],
        ];

    const armCross = (
      cols: number,
      bone: THREE.Bone,
      localY: number,
      rx: number,
      rz: number,
      vCoord: number,
      w: SkinWeightPair[],
      shape?: (frontFactor: number, botFactor: number) => [number, number, number]
    ) => {
      const center = unitBonePoint(bone, [0, localY, 0]);
      const q = unitBoneQuat(bone);
      const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize(); // +Z = front
      const axBot = new THREE.Vector3(-sign, 0, 0).applyQuaternion(q).normalize(); // underside toward torso
      const axLen = new THREE.Vector3(0, 1, 0).applyQuaternion(q).normalize(); // +Y along bone toward shoulder

      const ids: number[] = [];
      for (let i = 0; i < cols; i++) {
        // Match exact orientation order of socketLoop:
        // Left: 0 = front-bottom (+0.707, +0.707) moving around bottom -> back -> top -> front
        // Right: 0 = back-bottom (-0.707, +0.707) moving around bottom -> front -> top -> back
        const tFrac = i / cols;
        const ang = tFrac * Math.PI * 2;
        let oz: number;
        let ob: number;
        if (isLeft) {
          const theta = Math.PI * 0.25 + ang; // starts at (cos=0.707, sin=0.707) -> front-bottom
          oz = Math.cos(theta);
          ob = Math.sin(theta);
        } else {
          const theta = Math.PI * 0.75 - ang; // starts at (cos=-0.707, sin=0.707) -> back-bottom
          oz = Math.cos(theta);
          ob = Math.sin(theta);
        }

        let zOff = oz * rz;
        let bOff = ob * rx;
        let lOff = 0;
        if (shape) {
          const [dz, db, dl] = shape(oz, ob);
          zOff += dz;
          bOff += db;
          lOff += dl;
        }
        const p = center
          .clone()
          .addScaledVector(axZ, zOff)
          .addScaledVector(axBot, bOff)
          .addScaledVector(axLen, lOff);
        ids.push(qm.addVertex(p.x, p.y, p.z, 0.1 + tFrac * 0.8, vCoord, w));
      }
      return ids;
    };

    const upperLen = 0.168 * U;
    const foreLen = 0.150 * U;

    // Step 1: Smooth shoulder transition ring (8 verts matching socketLoop)
    const rShoulderAxilla = armCross(
      8,
      bUpper,
      0.002 * U,
      0.0325 * U * build,
      0.0345 * U * build,
      0.19,
      [[idxSh, 0.50], [idxUA, 0.50]],
      (_front, bot) => [0, bot < 0 ? bot * 0.004 * U * build : 0, bot < -0.2 ? -bot * 0.005 * U : 0]
    );
    stitchColumnRingQuads(qm, socketLoop, rShoulderAxilla, false);

    // Step 2: 1-to-3 quad transition (8 -> 24 columns) right at deltoid insertion so upper arm, elbow, forearm & palm have 24 sculpted columns (48 after Catmull-Clark!)
    const AN = 24;
    const rDeltoidCap = armCross(
      AN,
      bUpper,
      -0.18 * upperLen,
      0.029 * U * build,
      0.0305 * U * build,
      0.17,
      [[idxSh, 0.25], [idxUA, 0.75]],
      (front, bot) => {
        // Sculpted outer deltoid cap (bot < 0 is lateral/outer top of upper arm)
        const delt = bot < 0 ? Math.pow(-bot, 1.3) * 0.0055 * U * build : 0;
        const frontPecPinch = front > 0.3 && bot > 0.3 ? -0.002 * U : 0;
        return [frontPecPinch, -delt, 0];
      }
    );
    stitch1To3QuadRing(qm, rShoulderAxilla, rDeltoidCap, [[idxSh, 0.38], [idxUA, 0.62]], false);

    const armStations = [
      // Mid-biceps / triceps fullness
      armCross(
        AN,
        bUpper,
        -0.52 * upperLen,
        0.0255 * U * build,
        0.0275 * U * build,
        0.145,
        [[idxUA, 1.0]],
        (front, _bot) => [
          Math.max(0, front) * 0.0028 * U * build - Math.max(0, -front) * 0.0022 * U * build,
          0,
          0,
        ]
      ),
      // Distal upper arm tapering toward elbow
      armCross(
        AN,
        bUpper,
        -0.88 * upperLen,
        0.0225 * U * build,
        0.024 * U * build,
        0.125,
        [[idxUA, 0.78], [idxFA, 0.22]]
      ),
      // Elbow (cubital fossa crease anteriorly, olecranon point posteriorly)
      armCross(
        AN,
        bFore,
        -0.02 * foreLen,
        0.022 * U * build,
        0.0235 * U * build,
        0.11,
        [[idxUA, 0.45], [idxFA, 0.55]],
        (front, _bot) => [
          Math.max(0, front) * -0.0022 * U - Math.pow(Math.max(0, -front), 2) * 0.0035 * U,
          0,
          0,
        ]
      ),
      // Upper forearm brachioradialis muscle flare
      armCross(
        AN,
        bFore,
        -0.28 * foreLen,
        0.023 * U * build,
        0.025 * U * build,
        0.09,
        [[idxUA, 0.12], [idxFA, 0.88]],
        (front, bot) => [
          Math.max(0, front) * 0.0025 * U * build,
          bot < 0 ? bot * 0.0022 * U * build : 0,
          0,
        ]
      ),
      // Distal forearm taper
      armCross(
        AN,
        bFore,
        -0.72 * foreLen,
        0.0175 * U * build,
        0.019 * U * build,
        0.065,
        [[idxFA, 0.90], [idxHd, 0.10]]
      ),
      // Wrist with subtle ulnar/radial styloid flattening
      armCross(
        AN,
        bFore,
        -0.96 * foreLen,
        0.0145 * U * build,
        0.017 * U * build,
        0.05,
        [[idxFA, 0.48], [idxHd, 0.52]],
        (front, bot) => [
          front < -0.5 ? -0.0012 * U : 0,
          Math.abs(bot) > 0.6 ? -Math.sign(bot) * 0.0015 * U : 0,
          0,
        ]
      ),
      // Hand heel: thenar (front/thumb) & hypothenar (back/pinky) palmar cushions
      armCross(
        AN,
        bHand,
        -0.016 * U,
        0.0125 * U,
        0.021 * U,
        0.035,
        [[idxHd, 1.0]],
        (front, bot) => {
          const thenarPad = front > 0.15 && bot > 0.1 ? front * bot * 0.0045 * U : 0;
          const hypoPad = front < -0.25 && bot > 0.15 ? -front * bot * 0.003 * U : 0;
          const palmHollow = Math.abs(front) < 0.35 && bot > 0.4 ? -0.0022 * U : 0;
          return [front > 0.5 ? 0.0025 * U : 0, thenarPad + hypoPad + palmHollow, 0];
        }
      ),
      // Metacarpal mid-palm widening toward knuckles
      armCross(
        AN,
        bHand,
        -0.034 * U,
        0.0112 * U,
        0.0225 * U,
        0.022,
        [[idxHd, 1.0]],
        (front, bot) => {
          const palmCup = Math.abs(front) < 0.55 && bot > 0.4 ? -0.0024 * U : 0;
          const dorsalArch = bot < -0.4 ? -0.0015 * U : 0;
          const pinkyDrop = front < -0.3 ? front * 0.004 * U : 0;
          return [0, palmCup + dorsalArch, pinkyDrop];
        }
      ),
      // Knuckle web (sloped metacarpal arch across index..pinky)
      armCross(
        AN,
        bHand,
        -0.047 * U,
        0.009 * U,
        0.0205 * U,
        0.014,
        [[idxHd, 1.0]],
        (front, bot) => {
          const knuckleBumps = bot < -0.25 ? -0.0016 * U : 0;
          const pinkySlope = front < 0 ? front * 0.005 * U : 0;
          return [0, knuckleBumps, pinkySlope];
        }
      ),
    ];

    let prev = rDeltoidCap;
    for (const next of armStations) {
      stitchColumnRingQuads(qm, prev, next, false);
      prev = next;
    }
    const palmTip = unitBonePoint(bHand, [0, -0.052, 0.002]);
    const palmCap = qm.addVertex(palmTip.x, palmTip.y, palmTip.z, 0.5, 0.008, [[idxHd, 1.0]]);
    capClosedLoop(qm, prev, palmCap, false);

    // Sculpted 5 Articulated Multi-Segment Fingers & Thumb per Hand
    const hQ = unitBoneQuat(bHand);
    const hX = new THREE.Vector3(1, 0, 0).applyQuaternion(hQ).normalize(); // +X: outward on L, inward toward palm on R
    const hY = new THREE.Vector3(0, -1, 0).applyQuaternion(hQ).normalize(); // down along fingers
    const hZ = new THREE.Vector3(0, 0, 1).applyQuaternion(hQ).normalize(); // +Z: thumb/index side

    const makeSubFinger = (
      origin: THREE.Vector3,
      baseDir: THREE.Vector3,
      len: number,
      rad: number,
      curlStrength: number
    ) => {
      const palmInDir = hX.clone().multiplyScalar(-sign);
      const dir1 = baseDir.clone().addScaledVector(palmInDir, curlStrength * 0.55).normalize();
      const dir2 = baseDir.clone().addScaledVector(palmInDir, curlStrength * 1.15).normalize();
      const dir3 = baseDir.clone().addScaledVector(palmInDir, curlStrength * 1.65).normalize();

      const p1 = origin.clone().addScaledVector(dir1, len * 0.42); // PIP middle knuckle
      const p2 = p1.clone().addScaledVector(dir2, len * 0.34);     // DIP distal knuckle
      const p3 = p2.clone().addScaledVector(dir3, len * 0.24);     // fingertip pad

      const r0 = addRadialRing(qm, 8, origin.x, origin.y, origin.z, rad * 1.05, rad, 0.02, [[idxHd, 1]]);
      const r1 = addRadialRing(qm, 8, p1.x, p1.y, p1.z, rad * 0.92, rad * 0.88, 0.015, [[idxHd, 1]]);
      const r2 = addRadialRing(qm, 8, p2.x, p2.y, p2.z, rad * 0.80, rad * 0.78, 0.01, [[idxHd, 1]]);
      const r3 = addRadialRing(qm, 8, p3.x, p3.y, p3.z, rad * 0.62, rad * 0.58, 0.006, [[idxHd, 1]]);

      const cap0 = qm.addVertex(origin.x, origin.y, origin.z, 0.5, 0.022, [[idxHd, 1]]);
      const cap3 = qm.addVertex(
        p3.x + dir3.x * 0.0025 * U,
        p3.y + dir3.y * 0.0025 * U,
        p3.z + dir3.z * 0.0025 * U,
        0.5,
        0.002,
        [[idxHd, 1]]
      );
      capClosedLoop(qm, r0, cap0, false);
      stitchColumnRingQuads(qm, r0, r1, true);
      stitchColumnRingQuads(qm, r1, r2, true);
      stitchColumnRingQuads(qm, r2, r3, true);
      capClosedLoop(qm, r3, cap3, true);
    };

    const fingers = [
      { oy: -0.044, oz: 0.0152, len: 0.032 * U, r: 0.0044 * U, splay: 0.05, curl: 0.14 },  // index
      { oy: -0.046, oz: 0.0052, len: 0.036 * U, r: 0.0046 * U, splay: 0.01, curl: 0.18 },  // middle
      { oy: -0.047, oz: -0.0052, len: 0.033 * U, r: 0.0043 * U, splay: -0.03, curl: 0.22 }, // ring
      { oy: -0.049, oz: -0.0148, len: 0.026 * U, r: 0.0038 * U, splay: -0.08, curl: 0.26 }, // pinky
    ];
    for (const f of fingers) {
      const orig = unitBonePoint(bHand, [0, f.oy, 0.002]).addScaledVector(hZ, f.oz * U);
      const dir = hY
        .clone()
        .addScaledVector(hX, -sign * 0.14)
        .addScaledVector(hZ, f.splay)
        .normalize();
      makeSubFinger(orig, dir, f.len, f.r, f.curl);
    }

    const thumbOrig = unitBonePoint(bHand, [-sign * 0.005, -0.020, 0.0175]);
    const thumbDir = hY
      .clone()
      .addScaledVector(hZ, 0.56)
      .addScaledVector(hX, -sign * 0.28)
      .normalize();
    makeSubFinger(thumbOrig, thumbDir, 0.026 * U, 0.0050 * U, 0.10);
  };

  addArmBranch(true, upperArmL, foreArmL, handL);
  addArmBranch(false, upperArmR, foreArmR, handR);

  const smoothQM = subdivideQuadMesh(qm);
  const unitGeo = quadMeshToBufferGeometry(smoothQM, false, U);

  // Compute unified bridged neck normals shared identically by BodyMesh & HeadMesh across all 48 boundary verts
  const headBase = getCanonicalHeadBase();
  const tmpHeadGeo = new THREE.BufferGeometry();
  tmpHeadGeo.setAttribute('position', new THREE.BufferAttribute(headBase.basePositions, 3));
  tmpHeadGeo.setIndex(new THREE.BufferAttribute(headBase.baseTriangles, 1));
  tmpHeadGeo.computeVertexNormals();
  const headBaseNorms = tmpHeadGeo.getAttribute('normal').array as Float32Array;
  tmpHeadGeo.dispose();

  const bodyPosAttr = unitGeo.getAttribute('position') as THREE.BufferAttribute;
  const bodyNormAttr = unitGeo.getAttribute('normal') as THREE.BufferAttribute;
  const targetNeckPos = getCanonicalNeckSeamPositions(U);
  const unifiedNeckNorms = new Float32Array(CANONICAL_NECK_SEAM_COUNT * 3);

  const vTmpB = new THREE.Vector3();
  const vTmpH = new THREE.Vector3();
  const vSum = new THREE.Vector3();

  // Map every body boundary vertex (including UV-seam twins) to its canonical slot [0..47]
  const bodyBoundarySlots: Array<{ vIdx: number; slot: number }> = [];
  const slotBodyNorms = Array.from({ length: CANONICAL_NECK_SEAM_COUNT }, () => new THREE.Vector3());

  for (let vi = 0; vi < bodyPosAttr.count; vi++) {
    const py = bodyPosAttr.getY(vi);
    if (Math.abs(py - CANONICAL_NECK_Y * U) > 1e-4) continue;
    const px = bodyPosAttr.getX(vi);
    const pz = bodyPosAttr.getZ(vi);
    let bestSlot = -1;
    let bestD2 = 1e-7;
    for (let s = 0; s < CANONICAL_NECK_SEAM_COUNT; s++) {
      const dx = px - targetNeckPos[s * 3];
      const dy = py - targetNeckPos[s * 3 + 1];
      const dz = pz - targetNeckPos[s * 3 + 2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestSlot = s;
      }
    }
    if (bestSlot >= 0) {
      bodyBoundarySlots.push({ vIdx: vi, slot: bestSlot });
      bodyPosAttr.setXYZ(
        vi,
        targetNeckPos[bestSlot * 3],
        targetNeckPos[bestSlot * 3 + 1],
        targetNeckPos[bestSlot * 3 + 2]
      );
      slotBodyNorms[bestSlot].set(
        bodyNormAttr.getX(vi),
        bodyNormAttr.getY(vi),
        bodyNormAttr.getZ(vi)
      );
    }
  }

  for (let s = 0; s < CANONICAL_NECK_SEAM_COUNT; s++) {
    const hBaseIdx = headBase.neckSeamBaseIndices[s];
    vTmpB.copy(slotBodyNorms[s]).normalize();
    vTmpH.set(
      headBaseNorms[hBaseIdx * 3],
      headBaseNorms[hBaseIdx * 3 + 1],
      headBaseNorms[hBaseIdx * 3 + 2]
    ).normalize();
    vSum.copy(vTmpB).add(vTmpH);
    if (vSum.lengthSq() < 1e-6) vSum.set(0, 0, 1);
    else vSum.normalize();
    unifiedNeckNorms[s * 3] = vSum.x;
    unifiedNeckNorms[s * 3 + 1] = vSum.y;
    unifiedNeckNorms[s * 3 + 2] = vSum.z;
  }

  for (const { vIdx, slot } of bodyBoundarySlots) {
    bodyNormAttr.setXYZ(
      vIdx,
      unifiedNeckNorms[slot * 3],
      unifiedNeckNorms[slot * 3 + 1],
      unifiedNeckNorms[slot * 3 + 2]
    );
  }
  bodyPosAttr.needsUpdate = true;
  bodyNormAttr.needsUpdate = true;
  unitGeo.userData.neckSeamNormals = unifiedNeckNorms;

  markAsSharedResource(unitGeo);
  tpl = { baseGeo: unitGeo };
  canonicalBodyTemplateCache.set(tplKey, tpl);

  const scaledGeo = cloneScaledWholeBodyGeometry(unitGeo, H);
  scaledWholeBodyGeoCache.set(fullKey, scaledGeo);
  return scaledGeo;
}

/**
 * Shared Y-bifurcated upper-garment torso + continuous sleeve builder (N = 24 columns)
 * matching the exact radial & shoulder socket topology of buildUnifiedWholeBodyGeometry
 * so Dress bodices and Kitenge shirts never exhibit shoulder gaps, cut-outs, or skin clipping.
 */
function buildContinuousTorsoAndSleeves(
  qm: QuadMeshBuilder,
  H: number,
  build: number,
  lowerTopRing: number[],
  upperArmL: THREE.Bone,
  upperArmR: THREE.Bone,
  sleeveLength: 'cap' | 'short'
): void {
  const N = 24;

  // Torso rings clearing rLowerChest (0.674, 0.095x0.070), rMidChest (0.728, 0.108x0.073),
  // and rShoulderTop (0.774, 0.092x0.060 + trapRidge) across all 4 presets & motion clips.
  const cLowerChest = addRadialRing(
    qm,
    N,
    0,
    0.672 * H,
    0.009 * H,
    0.114 * H * build,
    0.088 * H * build,
    0.78,
    [[RIG_BONE_IDX.chest, 0.84], [RIG_BONE_IDX.spine, 0.16]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const chestEase = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.38, 2) / 0.16) * 0.004 * H * build;
      const backEase = Math.max(0, -cosT) * Math.exp(-Math.pow(absSin - 0.50, 2) / 0.14) * 0.004 * H * build;
      // Extra front/back axilla gusset flare near the armhole border
      const armholeZ = absSin > 0.72 ? Math.sign(cosT || 1) * 0.010 * H * build : 0;
      return [0, 0, chestEase - backEase + armholeZ];
    }
  );

  const cMidChest = addRadialRing(
    qm,
    N,
    0,
    0.728 * H,
    0.008 * H,
    0.124 * H * build,
    0.094 * H * build,
    0.88,
    [[RIG_BONE_IDX.chest, 0.92], [RIG_BONE_IDX.neck, 0.08]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const pecEase = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.40, 2) / 0.16) * 0.005 * H * build;
      const scapEase = Math.max(0, -cosT) * Math.exp(-Math.pow(absSin - 0.45, 2) / 0.14) * 0.005 * H * build;
      const armholeZ = absSin > 0.72 ? Math.sign(cosT || 1) * 0.016 * H * build : 0;
      return [0, 0, pecEase - scapEase + armholeZ];
    }
  );

  const cShoulderTop = addRadialRing(
    qm,
    N,
    0,
    0.784 * H,
    0.006 * H,
    0.110 * H * build,
    0.083 * H * build,
    0.96,
    [[RIG_BONE_IDX.chest, 0.76], [RIG_BONE_IDX.neck, 0.24]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const trapEase = Math.max(0, -cosT) * (1 - absSin * 0.45) * 0.009 * H;
      const clavEase = Math.max(0, cosT) * Math.exp(-Math.pow(absSin - 0.46, 2) / 0.14) * 0.004 * H * build;
      const armholeZ = absSin > 0.72 ? Math.sign(cosT || 1) * 0.016 * H * build : 0;
      return [0, trapEase, clavEase + armholeZ];
    }
  );

  // Neckline ring tucked cleanly inside trimGeo collar band + rolled inner collar return
  const cCollar = addRadialRing(
    qm,
    N,
    0,
    0.797 * H,
    0.007 * H,
    0.058 * H * build,
    0.052 * H * build,
    0.99,
    [[RIG_BONE_IDX.chest, 0.45], [RIG_BONE_IDX.neck, 0.55]]
  );
  const cCollarInner = addRadialRing(
    qm,
    N,
    0,
    0.783 * H,
    0.007 * H,
    0.051 * H * build,
    0.046 * H * build,
    0.95,
    [[RIG_BONE_IDX.chest, 0.45], [RIG_BONE_IDX.neck, 0.55]]
  );

  // Stitch lower torso -> lower chest
  stitchColumnRingQuads(qm, lowerTopRing, cLowerChest);

  // Skip lateral armhole columns (Right c=5,6; Left c=17,18) for seamless Y-bifurcation into sleeves
  const stitchTorsoSkipArms = (rA: number[], rB: number[]) => {
    for (let c = 0; c < N; c++) {
      if (c === 5 || c === 6 || c === 17 || c === 18) continue;
      const cn = (c + 1) % N;
      qm.addQuad(rA[c], rA[cn], rB[cn], rB[c]);
    }
  };
  stitchTorsoSkipArms(cLowerChest, cMidChest);
  stitchTorsoSkipArms(cMidChest, cShoulderTop);
  stitchColumnRingQuads(qm, cShoulderTop, cCollar);
  // Inner collar return faces inward toward neck axis (cCollar -> cCollarInner downward with false)
  stitchColumnRingQuads(qm, cCollar, cCollarInner, false);

  // Continuous seamless shoulder-to-sleeve branches
  for (const [isLeft, bUA] of [[true, upperArmL], [false, upperArmR]] as const) {
    const idxSh = isLeft ? RIG_BONE_IDX.shoulderL : RIG_BONE_IDX.shoulderR;
    const idxUA = isLeft ? RIG_BONE_IDX.upperArmL : RIG_BONE_IDX.upperArmR;
    const sign = isLeft ? 1 : -1;

    const socketLoop = isLeft
      ? [
          cLowerChest[17],
          cLowerChest[18],
          cLowerChest[19],
          cMidChest[19],
          cShoulderTop[19],
          cShoulderTop[18],
          cShoulderTop[17],
          cMidChest[17],
        ]
      : [
          cLowerChest[5],
          cLowerChest[6],
          cLowerChest[7],
          cMidChest[7],
          cShoulderTop[7],
          cShoulderTop[6],
          cShoulderTop[5],
          cMidChest[5],
        ];

    const uaQ = new THREE.Quaternion();
    bUA.getWorldQuaternion(uaQ);
    const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(uaQ).normalize();
    const axBot = new THREE.Vector3(-sign, 0, 0).applyQuaternion(uaQ).normalize();
    const axLen = new THREE.Vector3(0, 1, 0).applyQuaternion(uaQ).normalize();

    const makeSleeveRing = (
      cols: number,
      localY: number,
      rx: number,
      rz: number,
      vCoord: number,
      w: SkinWeightPair[],
      shape?: (frontFactor: number, botFactor: number) => [number, number, number]
    ): number[] => {
      const center = new THREE.Vector3(0, localY, 0).applyMatrix4(bUA.matrixWorld);
      const ids: number[] = [];
      for (let i = 0; i < cols; i++) {
        const tFrac = i / cols;
        const ang = tFrac * Math.PI * 2;
        const theta = isLeft ? Math.PI * 0.25 + ang : Math.PI * 0.75 - ang;
        const oz = Math.cos(theta);
        const ob = Math.sin(theta);

        let zOff = oz * rz;
        let bOff = ob * rx;
        let lOff = 0;
        if (shape) {
          const [dz, db, dl] = shape(oz, ob);
          zOff += dz;
          bOff += db;
          lOff += dl;
        }
        const p = center
          .clone()
          .addScaledVector(axZ, zOff)
          .addScaledVector(axBot, bOff)
          .addScaledVector(axLen, lOff);
        ids.push(qm.addVertex(p.x, p.y, p.z, 0.1 + tFrac * 0.8, vCoord, w));
      }
      return ids;
    };

    // Axilla/deltoid transition ring (8 verts) synced cleanly outside body rShoulderAxilla
    const sAxilla = makeSleeveRing(
      8,
      0.002 * H,
      0.0485 * H * build,
      0.0515 * H * build,
      0.86,
      [[RIG_BONE_IDX.chest, 0.34], [idxSh, 0.36], [idxUA, 0.30]],
      (_front, bot) => [0, bot < 0 ? bot * 0.005 * H * build : 0, bot < -0.2 ? -bot * 0.006 * H : 0]
    );
    stitchColumnRingQuads(qm, socketLoop, sAxilla, false);

    // 1-to-3 quad step-up (8 -> 24 columns) cleanly over deltoid cap
    const sDeltoid = makeSleeveRing(
      24,
      -0.028 * H,
      0.0455 * H * build,
      0.0465 * H * build,
      0.74,
      [[idxSh, 0.26], [idxUA, 0.74]],
      (_front, bot) => [0, bot < 0 ? bot * 0.0045 * H * build : 0, 0]
    );
    stitch1To3QuadRing(qm, sAxilla, sDeltoid, [[RIG_BONE_IDX.chest, 0.16], [idxSh, 0.42], [idxUA, 0.42]], false);

    if (sleeveLength === 'cap') {
      const sMid = makeSleeveRing(24, -0.054 * H, 0.041 * H * build, 0.042 * H * build, 0.62, [[idxUA, 0.94], [idxSh, 0.06]]);
      const sCuff = makeSleeveRing(24, -0.072 * H, 0.0395 * H * build, 0.0405 * H * build, 0.52, [[idxUA, 1.0]]);
      const sHem = makeSleeveRing(24, -0.060 * H, 0.0345 * H * build, 0.0355 * H * build, 0.48, [[idxUA, 1.0]]);
      stitchColumnRingQuads(qm, sDeltoid, sMid, false);
      stitchColumnRingQuads(qm, sMid, sCuff, false);
      // Turned-in inner sleeve cuff facing arm (sCuff -> sHem going up with flipWinding=true)
      stitchColumnRingQuads(qm, sCuff, sHem, true);
    } else {
      const sMid = makeSleeveRing(24, -0.056 * H, 0.041 * H * build, 0.042 * H * build, 0.58, [[idxUA, 0.94], [idxSh, 0.06]]);
      const sCuff = makeSleeveRing(24, -0.092 * H, 0.0375 * H * build, 0.0385 * H * build, 0.38, [[idxUA, 1.0]]);
      const sHem = makeSleeveRing(24, -0.078 * H, 0.0325 * H * build, 0.0335 * H * build, 0.34, [[idxUA, 1.0]]);
      stitchColumnRingQuads(qm, sDeltoid, sMid, false);
      stitchColumnRingQuads(qm, sMid, sCuff, false);
      stitchColumnRingQuads(qm, sCuff, sHem, true);
    }
  }
}

/**
 * Builds ONE CONTINUOUS, CATMULL-CLARK SMOOTHED ONE-PIECE KITENGE DRESS SkinnedMesh
 * synced cleanly outside the ~1:6.5 anatomical torso, shoulders, waist & hips.
 */
export function buildUnifiedKitengeDressGeometry(
  H: number,
  build: number,
  upperArmL: THREE.Bone,
  upperArmR: THREE.Bone
): { dressGeo: THREE.BufferGeometry; trimGeo: THREE.BufferGeometry } {
  const key = `${H.toFixed(4)}_${build.toFixed(3)}`;
  const cached = dressGeoCache.get(key);
  if (cached) return cached;

  const qm = new QuadMeshBuilder();
  const N = 24;

  const lowerProfiles: Array<{
    y: number;
    rx: number;
    rz: number;
    v: number;
    pleats: number;
    w: SkinWeightPair[];
  }> = [
    { y: 0.355 * H, rx: 0.172 * H * build, rz: 0.142 * H * build, v: 0.08, pleats: 0.0072 * H, w: [[RIG_BONE_IDX.hips, 0.88], [RIG_BONE_IDX.thighL, 0.06], [RIG_BONE_IDX.thighR, 0.06]] },
    { y: 0.420 * H, rx: 0.148 * H * build, rz: 0.122 * H * build, v: 0.22, pleats: 0.0052 * H, w: [[RIG_BONE_IDX.hips, 0.96], [RIG_BONE_IDX.spine, 0.04]] },
    { y: 0.488 * H, rx: 0.125 * H * build, rz: 0.102 * H * build, v: 0.36, pleats: 0.0028 * H, w: [[RIG_BONE_IDX.hips, 0.84], [RIG_BONE_IDX.spine, 0.16]] },
    { y: 0.542 * H, rx: 0.105 * H * build, rz: 0.085 * H * build, v: 0.50, pleats: 0.0011 * H, w: [[RIG_BONE_IDX.hips, 0.35], [RIG_BONE_IDX.spine, 0.65]] },
    { y: 0.592 * H, rx: 0.097 * H * build, rz: 0.079 * H * build, v: 0.64, pleats: 0, w: [[RIG_BONE_IDX.spine, 0.65], [RIG_BONE_IDX.chest, 0.35]] },
  ];

  const rings: number[][] = [];
  for (const dp of lowerProfiles) {
    rings.push(
      addRadialRing(
        qm,
        N,
        0,
        dp.y,
        0.008 * H,
        dp.rx,
        dp.rz,
        dp.v,
        dp.w,
        (theta) => {
          const p = Math.sin(theta * 12) * dp.pleats;
          return [Math.sin(theta) * p, 0, Math.cos(theta) * p];
        }
      )
    );
  }
  for (let i = 0; i < rings.length - 1; i++) {
    stitchColumnRingQuads(qm, rings[i], rings[i + 1]);
  }
  const underHem = addRadialRing(qm, N, 0, 0.372 * H, 0.008 * H, 0.152 * H * build, 0.125 * H * build, 0.04, [[RIG_BONE_IDX.hips, 0.9]]);
  stitchColumnRingQuads(qm, underHem, rings[0], true);

  // Seamless Y-bifurcated chest, shoulder, collar & cap sleeves
  buildContinuousTorsoAndSleeves(qm, H, build, rings[rings.length - 1], upperArmL, upperArmR, 'cap');

  const trimQM = new QuadMeshBuilder();
  const c0 = addRadialRing(trimQM, N, 0, 0.786 * H, 0.007 * H, 0.075 * H * build, 0.062 * H * build, 0.2, [[RIG_BONE_IDX.chest, 0.62], [RIG_BONE_IDX.neck, 0.38]]);
  const c1 = addRadialRing(trimQM, N, 0, 0.806 * H, 0.007 * H, 0.049 * H * build, 0.046 * H * build, 0.7, [[RIG_BONE_IDX.chest, 0.32], [RIG_BONE_IDX.neck, 0.68]]);
  const c2 = addRadialRing(trimQM, N, 0, 0.790 * H, 0.007 * H, 0.042 * H * build, 0.039 * H * build, 0.95, [[RIG_BONE_IDX.chest, 0.32], [RIG_BONE_IDX.neck, 0.68]]);
  stitchColumnRingQuads(trimQM, c0, c1);
  stitchColumnRingQuads(trimQM, c1, c2, false);

  // Waist sash band synced to ~0.585 waist height
  const w0 = addRadialRing(trimQM, N, 0, 0.556 * H, 0.008 * H, 0.103 * H * build, 0.083 * H * build, 0.2, [[RIG_BONE_IDX.hips, 0.5], [RIG_BONE_IDX.spine, 0.5]]);
  const w1 = addRadialRing(trimQM, N, 0, 0.592 * H, 0.008 * H, 0.098 * H * build, 0.080 * H * build, 0.8, [[RIG_BONE_IDX.spine, 0.7], [RIG_BONE_IDX.hips, 0.3]]);
  stitchColumnRingQuads(trimQM, w0, w1);

  const dressGeo = quadMeshToBufferGeometry(subdivideQuadMesh(qm), false, H);
  const trimGeo = quadMeshToBufferGeometry(subdivideQuadMesh(trimQM), false, H);
  markAsSharedResource(dressGeo);
  markAsSharedResource(trimGeo);
  const res = { dressGeo, trimGeo };
  dressGeoCache.set(key, res);
  return res;
}

/**
 * Builds seamless Kitenge Collared Shirt + Y-Bifurcated Trousers or Shorts
 * synced cleanly outside the ~1:6.5 anatomical torso, shoulders, glutes & legs.
 */
export function buildUnifiedShirtAndTrousersGeometry(
  H: number,
  build: number,
  fullLengthTrousers: boolean,
  upperArmL: THREE.Bone,
  upperArmR: THREE.Bone,
  thighL: THREE.Bone,
  shinL: THREE.Bone,
  footL: THREE.Bone,
  thighR: THREE.Bone,
  shinR: THREE.Bone,
  footR: THREE.Bone
): {
  shirtGeo: THREE.BufferGeometry;
  trousersGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
} {
  const key = `${H.toFixed(4)}_${build.toFixed(3)}_${fullLengthTrousers ? 1 : 0}`;
  const cached = shirtTrousersGeoCache.get(key);
  if (cached) return cached;

  const shirtQM = new QuadMeshBuilder();
  const N = 24;
  const sProfiles = [
    { y: 0.488 * H, rx: 0.114 * H * build, rz: 0.101 * H * build, v: 0.08, w: [[RIG_BONE_IDX.hips, 0.85], [RIG_BONE_IDX.spine, 0.15]] as SkinWeightPair[] },
    { y: 0.542 * H, rx: 0.103 * H * build, rz: 0.088 * H * build, v: 0.30, w: [[RIG_BONE_IDX.hips, 0.35], [RIG_BONE_IDX.spine, 0.65]] as SkinWeightPair[] },
    { y: 0.592 * H, rx: 0.096 * H * build, rz: 0.079 * H * build, v: 0.52, w: [[RIG_BONE_IDX.spine, 0.65], [RIG_BONE_IDX.chest, 0.35]] as SkinWeightPair[] },
  ];
  const sRings = sProfiles.map((sp) =>
    addRadialRing(shirtQM, N, 0, sp.y, 0.008 * H, sp.rx, sp.rz, sp.v, sp.w)
  );
  for (let i = 0; i < sRings.length - 1; i++) {
    stitchColumnRingQuads(shirtQM, sRings[i], sRings[i + 1]);
  }
  // Turned-in bottom shirt hem so waist edge is never hollow when bending
  const sUnderHem = addRadialRing(shirtQM, N, 0, 0.502 * H, 0.008 * H, 0.104 * H * build, 0.091 * H * build, 0.04, [[RIG_BONE_IDX.hips, 0.85], [RIG_BONE_IDX.spine, 0.15]]);
  stitchColumnRingQuads(shirtQM, sUnderHem, sRings[0], true);

  // Seamless Y-bifurcated chest, shoulder, collar & short sleeves
  buildContinuousTorsoAndSleeves(shirtQM, H, build, sRings[sRings.length - 1], upperArmL, upperArmR, 'short');

  // Unified Y-Bifurcated Trousers / Shorts clearing anatomical glutes, quads & calves
  const pantQM = new QuadMeshBuilder();
  const pWaist = addRadialRing(pantQM, N, 0, 0.538 * H, 0.006 * H, 0.103 * H * build, 0.086 * H * build, 0.92, [[RIG_BONE_IDX.hips, 0.84], [RIG_BONE_IDX.spine, 0.16]]);
  const pHips = addRadialRing(pantQM, N, 0, 0.468 * H, 0.004 * H, 0.112 * H * build, 0.098 * H * build, 0.80, [[RIG_BONE_IDX.hips, 0.92], [RIG_BONE_IDX.thighL, 0.04], [RIG_BONE_IDX.thighR, 0.04]]);
  stitchColumnRingQuads(pantQM, pHips, pWaist);

  const pCrotch = pantQM.addVertex(0, 0.440 * H, 0.003 * H, 0.5, 0.72, [
    [RIG_BONE_IDX.hips, 0.72],
    [RIG_BONE_IDX.thighL, 0.14],
    [RIG_BONE_IDX.thighR, 0.14],
  ]);

  const pRightTop = [...Array.from({ length: 13 }, (_, k) => pHips[k]), pCrotch];
  const pLeftTop = [...Array.from({ length: 13 }, (_, k) => pHips[(12 + k) % N]), pCrotch];

  const addPantLeg = (
    isLeft: boolean,
    topLoop: number[],
    bThigh: THREE.Bone,
    bShin: THREE.Bone,
    bFoot: THREE.Bone
  ) => {
    const idxTh = isLeft ? RIG_BONE_IDX.thighL : RIG_BONE_IDX.thighR;
    const idxSh = isLeft ? RIG_BONE_IDX.shinL : RIG_BONE_IDX.shinR;
    const idxFt = isLeft ? RIG_BONE_IDX.footL : RIG_BONE_IDX.footR;
    const sign = isLeft ? 1 : -1;

    const thighPos = new THREE.Vector3();
    bThigh.getWorldPosition(thighPos);
    const kneePos = new THREE.Vector3();
    bShin.getWorldPosition(kneePos);
    const anklePos = new THREE.Vector3();
    bFoot.getWorldPosition(anklePos);

    const LN = 14;
    const stations = fullLengthTrousers
      ? [
          { y: 0.422 * H, x: thighPos.x * 1.02, z: thighPos.z + 0.001 * H, rx: 0.049 * H * build, rz: 0.056 * H * build, v: 0.68, w: [[RIG_BONE_IDX.hips, 0.35], [idxTh, 0.65]] as SkinWeightPair[], outBoost: 0.005 * H * build },
          { y: 0.350 * H, x: thighPos.x, z: thighPos.z, rx: 0.048 * H * build, rz: 0.052 * H * build, v: 0.54, w: [[idxTh, 0.96], [RIG_BONE_IDX.hips, 0.04]] as SkinWeightPair[], outBoost: 0 },
          { y: kneePos.y, x: kneePos.x, z: kneePos.z, rx: 0.042 * H * build, rz: 0.045 * H * build, v: 0.40, w: [[idxTh, 0.52], [idxSh, 0.48]] as SkinWeightPair[], outBoost: 0 },
          { y: THREE.MathUtils.lerp(kneePos.y, anklePos.y, 0.38), x: anklePos.x, z: anklePos.z - 0.002 * H, rx: 0.041 * H * build, rz: 0.046 * H * build, v: 0.24, w: [[idxSh, 0.96], [idxFt, 0.04]] as SkinWeightPair[], outBoost: 0 },
          { y: anklePos.y + 0.024 * H, x: anklePos.x, z: anklePos.z, rx: 0.036 * H * build, rz: 0.038 * H * build, v: 0.08, w: [[idxSh, 0.72], [idxFt, 0.28]] as SkinWeightPair[], outBoost: 0 },
        ]
      : [
          { y: 0.422 * H, x: thighPos.x * 1.02, z: thighPos.z + 0.001 * H, rx: 0.050 * H * build, rz: 0.058 * H * build, v: 0.62, w: [[RIG_BONE_IDX.hips, 0.35], [idxTh, 0.65]] as SkinWeightPair[], outBoost: 0.005 * H * build },
          { y: 0.356 * H, x: thighPos.x, z: thighPos.z, rx: 0.051 * H * build, rz: 0.055 * H * build, v: 0.38, w: [[idxTh, 0.95], [RIG_BONE_IDX.hips, 0.05]] as SkinWeightPair[], outBoost: 0 },
        ];

    let prev = topLoop;
    let lastSt = stations[0];
    for (const st of stations) {
      const ids: number[] = [];
      for (let i = 0; i < LN; i++) {
        const ang = isLeft ? (i / LN) * Math.PI * 2 : Math.PI + (i / LN) * Math.PI * 2;
        const sx = Math.sin(ang);
        const outF = Math.max(0, sx * sign);
        ids.push(
          pantQM.addVertex(
            st.x + sx * st.rx + sign * outF * st.outBoost,
            st.y,
            st.z + Math.cos(ang) * st.rz,
            0.05 + (i / LN) * 0.9,
            st.v,
            st.w
          )
        );
      }
      stitchColumnRingQuads(pantQM, prev, ids, true);
      prev = ids;
      lastSt = st;
    }

    // Turned-in inner leg cuff hem so trouser/shorts openings never appear hollow when hopping/bending
    const hemY = lastSt.y + 0.014 * H;
    const hemRx = lastSt.rx * 0.84;
    const hemRz = lastSt.rz * 0.84;
    const hemIds: number[] = [];
    for (let i = 0; i < LN; i++) {
      const ang = isLeft ? (i / LN) * Math.PI * 2 : Math.PI + (i / LN) * Math.PI * 2;
      hemIds.push(
        pantQM.addVertex(
          lastSt.x + Math.sin(ang) * hemRx,
          hemY,
          lastSt.z + Math.cos(ang) * hemRz,
          0.05 + (i / LN) * 0.9,
          lastSt.v * 0.7,
          lastSt.w
        )
      );
    }
    stitchColumnRingQuads(pantQM, prev, hemIds, false);
  };

  addPantLeg(true, pLeftTop, thighL, shinL, footL);
  addPantLeg(false, pRightTop, thighR, shinR, footR);

  const trimQM = new QuadMeshBuilder();
  const tc0 = addRadialRing(trimQM, N, 0, 0.786 * H, 0.007 * H, 0.072 * H * build, 0.060 * H * build, 0.2, [[RIG_BONE_IDX.chest, 0.58], [RIG_BONE_IDX.neck, 0.42]]);
  const tc1 = addRadialRing(trimQM, N, 0, 0.810 * H, 0.007 * H, 0.047 * H * build, 0.045 * H * build, 0.7, [[RIG_BONE_IDX.chest, 0.3], [RIG_BONE_IDX.neck, 0.7]]);
  const tc2 = addRadialRing(trimQM, N, 0, 0.793 * H, 0.007 * H, 0.041 * H * build, 0.039 * H * build, 0.95, [[RIG_BONE_IDX.chest, 0.3], [RIG_BONE_IDX.neck, 0.7]]);
  stitchColumnRingQuads(trimQM, tc0, tc1);
  stitchColumnRingQuads(trimQM, tc1, tc2, false);

  const shirtGeo = quadMeshToBufferGeometry(subdivideQuadMesh(shirtQM), false, H);
  const trousersGeo = quadMeshToBufferGeometry(subdivideQuadMesh(pantQM), false, H);
  const trimGeo = quadMeshToBufferGeometry(subdivideQuadMesh(trimQM), false, H);
  markAsSharedResource(shirtGeo);
  markAsSharedResource(trousersGeo);
  markAsSharedResource(trimGeo);
  const res = { shirtGeo, trousersGeo, trimGeo };
  shirtTrousersGeoCache.set(key, res);
  return res;
}

const hoodiePantsGeoCache = new Map<
  string,
  {
    hoodieGeo: THREE.BufferGeometry;
    innerCollarGeo: THREE.BufferGeometry;
    trousersGeo: THREE.BufferGeometry;
    trimGeo: THREE.BufferGeometry;
  }
>();

/**
 * Builds the reference-style layered Mottled Terracotta/Orange Hoodie (with scooped neckline,
 * folded relaxed hood collar, hanging drawstrings, V-piping, and inner layered crew tee)
 * paired with dark trousers/joggers.
 */
export function buildUnifiedHoodieAndPantsGeometry(
  H: number,
  build: number,
  upperArmL: THREE.Bone,
  upperArmR: THREE.Bone,
  thighL: THREE.Bone,
  shinL: THREE.Bone,
  footL: THREE.Bone,
  thighR: THREE.Bone,
  shinR: THREE.Bone,
  footR: THREE.Bone
): {
  hoodieGeo: THREE.BufferGeometry;
  innerCollarGeo: THREE.BufferGeometry;
  trousersGeo: THREE.BufferGeometry;
  trimGeo: THREE.BufferGeometry;
} {
  const key = `${H.toFixed(4)}_${build.toFixed(3)}`;
  const cached = hoodiePantsGeoCache.get(key);
  if (cached) return cached;

  const baseST = buildUnifiedShirtAndTrousersGeometry(
    H,
    build,
    true,
    upperArmL,
    upperArmR,
    thighL,
    shinL,
    footL,
    thighR,
    shinR,
    footR
  );

  // Build relaxed hoodie shell with scooped V/U front neckline + folded hood collar + long sleeves
  const hQM = new QuadMeshBuilder();
  const N = 24;
  const sProfiles = [
    { y: 0.486 * H, rx: 0.118 * H * build, rz: 0.105 * H * build, v: 0.08, w: [[RIG_BONE_IDX.hips, 0.85], [RIG_BONE_IDX.spine, 0.15]] as SkinWeightPair[] },
    { y: 0.542 * H, rx: 0.109 * H * build, rz: 0.094 * H * build, v: 0.30, w: [[RIG_BONE_IDX.hips, 0.35], [RIG_BONE_IDX.spine, 0.65]] as SkinWeightPair[] },
    { y: 0.596 * H, rx: 0.103 * H * build, rz: 0.086 * H * build, v: 0.52, w: [[RIG_BONE_IDX.spine, 0.65], [RIG_BONE_IDX.chest, 0.35]] as SkinWeightPair[] },
  ];
  const sRings = sProfiles.map((sp) =>
    addRadialRing(hQM, N, 0, sp.y, 0.008 * H, sp.rx, sp.rz, sp.v, sp.w)
  );
  for (let i = 0; i < sRings.length - 1; i++) {
    stitchColumnRingQuads(hQM, sRings[i], sRings[i + 1]);
  }
  const sUnderHem = addRadialRing(
    hQM,
    N,
    0,
    0.502 * H,
    0.008 * H,
    0.106 * H * build,
    0.093 * H * build,
    0.04,
    [[RIG_BONE_IDX.hips, 0.85], [RIG_BONE_IDX.spine, 0.15]]
  );
  stitchColumnRingQuads(hQM, sUnderHem, sRings[0], true);

  // Hoodie torso + mid-long sleeves with scooped front U-neckline
  const cLowerChest = addRadialRing(
    hQM,
    N,
    0,
    0.672 * H,
    0.009 * H,
    0.119 * H * build,
    0.093 * H * build,
    0.72,
    [[RIG_BONE_IDX.chest, 0.84], [RIG_BONE_IDX.spine, 0.16]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const armholeZ = absSin > 0.72 ? Math.sign(cosT || 1) * 0.011 * H * build : 0;
      return [0, 0, armholeZ];
    }
  );
  const cMidChest = addRadialRing(
    hQM,
    N,
    0,
    0.728 * H,
    0.008 * H,
    0.128 * H * build,
    0.099 * H * build,
    0.84,
    [[RIG_BONE_IDX.chest, 0.92], [RIG_BONE_IDX.neck, 0.08]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const armholeZ = absSin > 0.72 ? Math.sign(cosT || 1) * 0.016 * H * build : 0;
      return [0, 0, armholeZ];
    }
  );
  // Scooped front chest ring: dips cleanly down on the front (+Z) so the inner tee & V-cut show!
  const cShoulderTop = addRadialRing(
    hQM,
    N,
    0,
    0.785 * H,
    0.006 * H,
    0.114 * H * build,
    0.086 * H * build,
    0.94,
    [[RIG_BONE_IDX.chest, 0.76], [RIG_BONE_IDX.neck, 0.24]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      const trapEase = Math.max(0, -cosT) * (1 - absSin * 0.45) * 0.010 * H;
      const frontScoop = cosT > 0.2 ? -Math.pow((cosT - 0.2) / 0.8, 1.3) * 0.038 * H : 0;
      const armholeZ = absSin > 0.72 ? Math.sign(cosT || 1) * 0.016 * H * build : 0;
      return [0, trapEase + frontScoop, armholeZ];
    }
  );
  const cCollar = addRadialRing(
    hQM,
    N,
    0,
    0.794 * H,
    0.006 * H,
    0.068 * H * build,
    0.062 * H * build,
    0.98,
    [[RIG_BONE_IDX.chest, 0.55], [RIG_BONE_IDX.neck, 0.45]],
    (theta) => {
      const cosT = Math.cos(theta);
      const frontScoop = cosT > 0.15 ? -Math.pow((cosT - 0.15) / 0.85, 1.3) * 0.056 * H : 0;
      return [0, frontScoop, cosT > 0.25 ? 0.005 * H : 0];
    }
  );
  const cCollarInner = addRadialRing(
    hQM,
    N,
    0,
    0.780 * H,
    0.006 * H,
    0.060 * H * build,
    0.054 * H * build,
    0.95,
    [[RIG_BONE_IDX.chest, 0.55], [RIG_BONE_IDX.neck, 0.45]],
    (theta) => {
      const cosT = Math.cos(theta);
      const frontScoop = cosT > 0.15 ? -Math.pow((cosT - 0.15) / 0.85, 1.3) * 0.056 * H : 0;
      return [0, frontScoop, 0];
    }
  );

  stitchColumnRingQuads(hQM, sRings[sRings.length - 1], cLowerChest);
  const stitchTorsoSkipArms = (rA: number[], rB: number[]) => {
    for (let c = 0; c < N; c++) {
      if (c === 5 || c === 6 || c === 17 || c === 18) continue;
      const cn = (c + 1) % N;
      qmAddQuadSafe(hQM, rA[c], rA[cn], rB[cn], rB[c]);
    }
  };
  stitchTorsoSkipArms(cLowerChest, cMidChest);
  stitchTorsoSkipArms(cMidChest, cShoulderTop);
  stitchColumnRingQuads(hQM, cShoulderTop, cCollar);
  stitchColumnRingQuads(hQM, cCollar, cCollarInner, false);

  // Relaxed mid-sleeves for hoodie
  for (const [isLeft, bUA] of [[true, upperArmL], [false, upperArmR]] as const) {
    const idxSh = isLeft ? RIG_BONE_IDX.shoulderL : RIG_BONE_IDX.shoulderR;
    const idxUA = isLeft ? RIG_BONE_IDX.upperArmL : RIG_BONE_IDX.upperArmR;
    const sign = isLeft ? 1 : -1;
    const socketLoop = isLeft
      ? [cLowerChest[17], cLowerChest[18], cLowerChest[19], cMidChest[19], cShoulderTop[19], cShoulderTop[18], cShoulderTop[17], cMidChest[17]]
      : [cLowerChest[5], cLowerChest[6], cLowerChest[7], cMidChest[7], cShoulderTop[7], cShoulderTop[6], cShoulderTop[5], cMidChest[5]];
    const uaQ = new THREE.Quaternion();
    bUA.getWorldQuaternion(uaQ);
    const axZ = new THREE.Vector3(0, 0, 1).applyQuaternion(uaQ).normalize();
    const axBot = new THREE.Vector3(-sign, 0, 0).applyQuaternion(uaQ).normalize();
    const makeSleeveRing = (cols: number, localY: number, rx: number, rz: number, vCoord: number, w: SkinWeightPair[]): number[] => {
      const center = new THREE.Vector3(0, localY, 0).applyMatrix4(bUA.matrixWorld);
      const ids: number[] = [];
      for (let i = 0; i < cols; i++) {
        const tFrac = i / cols;
        const ang = tFrac * Math.PI * 2;
        const theta = isLeft ? Math.PI * 0.25 + ang : Math.PI * 0.75 - ang;
        const p = center.clone().addScaledVector(axZ, Math.cos(theta) * rz).addScaledVector(axBot, Math.sin(theta) * rx);
        ids.push(hQM.addVertex(p.x, p.y, p.z, 0.1 + tFrac * 0.8, vCoord, w));
      }
      return ids;
    };
    const sAx = makeSleeveRing(8, 0.002 * H, 0.052 * H * build, 0.055 * H * build, 0.86, [[RIG_BONE_IDX.chest, 0.34], [idxSh, 0.36], [idxUA, 0.30]]);
    stitchColumnRingQuads(hQM, socketLoop, sAx, false);
    const sDel = makeSleeveRing(24, -0.028 * H, 0.049 * H * build, 0.050 * H * build, 0.74, [[idxSh, 0.26], [idxUA, 0.74]]);
    stitch1To3QuadRing(hQM, sAx, sDel, [[RIG_BONE_IDX.chest, 0.16], [idxSh, 0.42], [idxUA, 0.42]], false);
    const sMid = makeSleeveRing(24, -0.072 * H, 0.045 * H * build, 0.046 * H * build, 0.56, [[idxUA, 0.94], [idxSh, 0.06]]);
    const sCuff = makeSleeveRing(24, -0.118 * H, 0.042 * H * build, 0.043 * H * build, 0.36, [[idxUA, 1.0]]);
    const sHem = makeSleeveRing(24, -0.104 * H, 0.034 * H * build, 0.035 * H * build, 0.32, [[idxUA, 1.0]]);
    stitchColumnRingQuads(hQM, sDel, sMid, false);
    stitchColumnRingQuads(hQM, sMid, sCuff, false);
    stitchColumnRingQuads(hQM, sCuff, sHem, true);
  }

  // Sculpted Folded Hood Collar around the back & shoulders (flared relaxed collar folds)
  const hoodBase = addRadialRing(
    hQM,
    N,
    0,
    0.788 * H,
    0.002 * H,
    0.074 * H * build,
    0.066 * H * build,
    0.92,
    [[RIG_BONE_IDX.chest, 0.65], [RIG_BONE_IDX.neck, 0.35]],
    (theta) => {
      const cosT = Math.cos(theta);
      const backDrop = Math.max(0, -cosT) * -0.018 * H;
      const frontPinch = cosT > 0.2 ? -Math.pow((cosT - 0.2) / 0.8, 1.2) * 0.046 * H : 0;
      return [0, backDrop + frontPinch, Math.max(0, -cosT) * -0.012 * H];
    }
  );
  const hoodFold = addRadialRing(
    hQM,
    N,
    0,
    0.816 * H,
    -0.004 * H,
    0.088 * H * build,
    0.076 * H * build,
    0.96,
    [[RIG_BONE_IDX.chest, 0.50], [RIG_BONE_IDX.neck, 0.50]],
    (theta) => {
      const cosT = Math.cos(theta);
      const absSin = Math.abs(Math.sin(theta));
      // Rolled relaxed hood folds resting on top of shoulders/traps
      const sideFolds = Math.exp(-Math.pow(absSin - 0.82, 2) / 0.12) * 0.008 * H;
      const frontDrop = cosT > 0.15 ? -Math.pow((cosT - 0.15) / 0.85, 1.2) * 0.068 * H : 0;
      const backRoll = Math.max(0, -cosT) * -0.012 * H;
      return [Math.sign(Math.sin(theta)) * sideFolds, frontDrop + sideFolds * 0.6, backRoll];
    }
  );
  const hoodInner = addRadialRing(
    hQM,
    N,
    0,
    0.795 * H,
    0.002 * H,
    0.064 * H * build,
    0.058 * H * build,
    0.90,
    [[RIG_BONE_IDX.chest, 0.55], [RIG_BONE_IDX.neck, 0.45]],
    (theta) => {
      const cosT = Math.cos(theta);
      const frontDrop = cosT > 0.15 ? -Math.pow((cosT - 0.15) / 0.85, 1.2) * 0.058 * H : 0;
      return [0, frontDrop, 0];
    }
  );
  stitchColumnRingQuads(hQM, hoodBase, hoodFold);
  stitchColumnRingQuads(hQM, hoodFold, hoodInner, false);

  // Inner layered terracotta crew-neck t-shirt collar visible inside hoodie scoop
  const innerQM = new QuadMeshBuilder();
  const ic0 = addRadialRing(
    innerQM,
    N,
    0,
    0.720 * H,
    0.009 * H,
    0.098 * H * build,
    0.086 * H * build,
    0.3,
    [[RIG_BONE_IDX.chest, 0.88], [RIG_BONE_IDX.neck, 0.12]]
  );
  const ic1 = addRadialRing(
    innerQM,
    N,
    0,
    0.788 * H,
    0.008 * H,
    0.056 * H * build,
    0.055 * H * build,
    0.75,
    [[RIG_BONE_IDX.chest, 0.40], [RIG_BONE_IDX.neck, 0.60]],
    (theta) => {
      const cosT = Math.cos(theta);
      return [0, cosT > 0.2 ? -Math.pow((cosT - 0.2) / 0.8, 1.3) * 0.015 * H : 0, cosT > 0.2 ? 0.004 * H : 0];
    }
  );
  const ic2 = addRadialRing(
    innerQM,
    N,
    0,
    0.774 * H,
    0.008 * H,
    0.044 * H * build,
    0.041 * H * build,
    0.95,
    [[RIG_BONE_IDX.chest, 0.40], [RIG_BONE_IDX.neck, 0.60]],
    (theta) => {
      const cosT = Math.cos(theta);
      return [0, cosT > 0.2 ? -Math.pow((cosT - 0.2) / 0.8, 1.3) * 0.015 * H : 0, 0];
    }
  );
  stitchColumnRingQuads(innerQM, ic0, ic1);
  stitchColumnRingQuads(innerQM, ic1, ic2, false);

  // Hoodie Drawstrings + Front V-piping trim (skinned to Chest)
  const trimQM = new QuadMeshBuilder();
  for (const side of [-1, 1] as const) {
    // Hanging hoodie drawstring
    const dPts = [
      new THREE.Vector3(side * 0.044 * H * build, 0.774 * H, 0.062 * H * build),
      new THREE.Vector3(side * 0.042 * H * build, 0.728 * H, 0.088 * H * build),
      new THREE.Vector3(side * 0.040 * H * build, 0.678 * H, 0.094 * H * build),
      new THREE.Vector3(side * 0.039 * H * build, 0.628 * H, 0.095 * H * build),
    ];
    let prevRing: number[] | null = null;
    for (let s = 0; s < dPts.length; s++) {
      const ring = addRadialRing(
        trimQM,
        8,
        dPts[s].x,
        dPts[s].y,
        dPts[s].z,
        0.0038 * H,
        0.0038 * H,
        s / 3,
        [[RIG_BONE_IDX.chest, 0.90], [RIG_BONE_IDX.spine, 0.10]]
      );
      if (prevRing) stitchColumnRingQuads(trimQM, prevRing, ring, false);
      prevRing = ring;
    }

    // Subtle stitched V-seam cord along the scooped chest opening
    const vPts = [
      new THREE.Vector3(side * 0.036 * H * build, 0.742 * H, 0.064 * H * build),
      new THREE.Vector3(side * 0.018 * H * build, 0.706 * H, 0.084 * H * build),
      new THREE.Vector3(0, 0.676 * H, 0.090 * H * build),
    ];
    let vPrev: number[] | null = null;
    for (let s = 0; s < vPts.length; s++) {
      const ring = addRadialRing(
        trimQM,
        6,
        vPts[s].x,
        vPts[s].y,
        vPts[s].z,
        0.0022 * H,
        0.0022 * H,
        s / 2,
        [[RIG_BONE_IDX.chest, 0.95], [RIG_BONE_IDX.spine, 0.05]]
      );
      if (vPrev) stitchColumnRingQuads(trimQM, vPrev, ring, false);
      vPrev = ring;
    }
  }

  const hoodieGeo = quadMeshToBufferGeometry(subdivideQuadMesh(hQM), false, H);
  const innerCollarGeo = quadMeshToBufferGeometry(subdivideQuadMesh(innerQM), false, H);
  const trimGeo = quadMeshToBufferGeometry(subdivideQuadMesh(trimQM), false, H);
  markAsSharedResource(hoodieGeo);
  markAsSharedResource(innerCollarGeo);
  markAsSharedResource(trimGeo);
  const res = {
    hoodieGeo,
    innerCollarGeo,
    trousersGeo: baseST.trousersGeo,
    trimGeo,
  };
  hoodiePantsGeoCache.set(key, res);
  return res;
}

function qmAddQuadSafe(qm: QuadMeshBuilder, a: number, b: number, c: number, d: number) {
  qm.addQuad(a, b, c, d);
}

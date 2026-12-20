import * as THREE from 'three';
import {
  capClosedLoop,
  QuadMeshBuilder,
  stitchColumnRingQuads,
} from '../quadMeshCore';
import { quadMeshToBufferGeometry, subdivideQuadMesh } from '../subdivisionBody';
import { markAsSharedResource } from '../modelLoader';
import { computeHeadLocalJawRotationDelta } from './headGeometryBuilder';
import { FacialDNA, ResolvedHeadLandmarks } from './headTypes';

export type LandmarkHairStyle = 'fade' | 'braids' | 'puffs' | 'afro';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = THREE.MathUtils.clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function gaussian(x: number, mu: number, sigma: number): number {
  const d = (x - mu) / Math.max(1e-6, sigma);
  return Math.exp(-0.5 * d * d);
}

function mergeRigidGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.getAttribute('position').count;
    totalIdx += g.index ? g.index.count : g.getAttribute('position').count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const idxArr = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const pAttr = g.getAttribute('position');
    const nAttr = g.getAttribute('normal');
    const uAttr = g.getAttribute('uv');
    const count = pAttr.count;
    pos.set(pAttr.array as Float32Array, vOff * 3);
    if (nAttr) norm.set(nAttr.array as Float32Array, vOff * 3);
    if (uAttr) uv.set(uAttr.array as Float32Array, vOff * 2);
    if (g.index) {
      const idxData = g.index.array;
      for (let k = 0; k < idxData.length; k++) idxArr[iOff + k] = idxData[k] + vOff;
      iOff += idxData.length;
    } else {
      for (let k = 0; k < count; k++) idxArr[iOff + k] = vOff + k;
      iOff += count;
    }
    vOff += count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idxArr, 1));
  return out;
}

function buildTaperedCurveGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegs: number,
  radialSegs: number,
  radiusAt: (t: number, theta: number) => number,
  flattenY = 1.0
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const cols = radialSegs + 1;
  const rows = tubularSegs + 1;
  const pos = new Float32Array(rows * cols * 3);
  const uv = new Float32Array(rows * cols * 2);
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const nVec = new THREE.Vector3();
  const bVec = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, pt);
    nVec.copy(frames.normals[i]);
    bVec.copy(frames.binormals[i]);

    for (let j = 0; j <= radialSegs; j++) {
      const theta = (j / radialSegs) * Math.PI * 2;
      const r = radiusAt(t, theta);
      const cx = Math.cos(theta) * r;
      const cy = Math.sin(theta) * r * flattenY;
      const vi = i * cols + j;
      pos[vi * 3] = pt.x + nVec.x * cx + bVec.x * cy;
      pos[vi * 3 + 1] = pt.y + nVec.y * cx + bVec.y * cy;
      pos[vi * 3 + 2] = pt.z + nVec.z * cx + bVec.z * cy;
      uv[vi * 2] = t;
      uv[vi * 2 + 1] = j / radialSegs;
    }
  }

  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, d, b, d, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function initMeshMorphTargets(mesh: THREE.Mesh): void {
  mesh.updateMorphTargets();
}

const sharedEyeballGeoCache = new Map<string, THREE.BufferGeometry>();
const sharedCorneaGeoCache = new Map<string, THREE.BufferGeometry>();

function buildConcaveEyeballGeometry(eyeR: number): THREE.BufferGeometry {
  const key = eyeR.toFixed(5);
  const cached = sharedEyeballGeoCache.get(key);
  if (cached) return cached;

  const thetaSegs = 30;
  const phiSegs = 36;
  const thetaIris = 0.54;
  const thetaPupil = 0.23;

  const vertCount = (thetaSegs + 1) * (phiSegs + 1);
  const pos = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let it = 0; it <= thetaSegs; it++) {
    const tFrac = it / thetaSegs;
    const theta = Math.pow(tFrac, 1.25) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    let zRecess = 0;
    if (theta < thetaIris) {
      const irisBowl = smoothstep(thetaIris, 0.14, theta);
      const pupilPit = smoothstep(thetaPupil, 0.0, theta);
      zRecess = (irisBowl * 0.14 + pupilPit * 0.065) * eyeR;
    }

    const uvRad =
      theta <= Math.PI * 0.5
        ? sinT * 0.48
        : 0.48 + ((theta - Math.PI * 0.5) / (Math.PI * 0.5)) * 0.015;

    for (let ip = 0; ip <= phiSegs; ip++) {
      const phi = (ip / phiSegs) * Math.PI * 2;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);
      const vi = it * (phiSegs + 1) + ip;

      pos[vi * 3] = eyeR * sinT * cosP;
      pos[vi * 3 + 1] = eyeR * sinT * sinP;
      pos[vi * 3 + 2] = eyeR * cosT - zRecess;

      uv[vi * 2] = 0.5 + cosP * uvRad;
      uv[vi * 2 + 1] = 0.5 + sinP * uvRad;
    }
  }

  for (let it = 0; it < thetaSegs; it++) {
    for (let ip = 0; ip < phiSegs; ip++) {
      const a = it * (phiSegs + 1) + ip;
      const b = (it + 1) * (phiSegs + 1) + ip;
      const c = (it + 1) * (phiSegs + 1) + (ip + 1);
      const d = it * (phiSegs + 1) + (ip + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  markAsSharedResource(geo);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  sharedEyeballGeoCache.set(key, geo);
  return geo;
}

function buildCornealDomeGeometry(eyeR: number): THREE.BufferGeometry {
  const key = eyeR.toFixed(5);
  const cached = sharedCorneaGeoCache.get(key);
  if (cached) return cached;

  const thetaSegs = 22;
  const phiSegs = 32;
  const baseR = eyeR * 1.016;
  const vertCount = (thetaSegs + 1) * (phiSegs + 1);
  const pos = new Float32Array(vertCount * 3);
  const uv = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let it = 0; it <= thetaSegs; it++) {
    const theta = (it / thetaSegs) * Math.PI * 0.44;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    const cornealBulge = smoothstep(0.42, 0.0, theta) * 0.105 * eyeR;

    for (let ip = 0; ip <= phiSegs; ip++) {
      const phi = (ip / phiSegs) * Math.PI * 2;
      const vi = it * (phiSegs + 1) + ip;
      pos[vi * 3] = baseR * sinT * Math.cos(phi);
      pos[vi * 3 + 1] = baseR * sinT * Math.sin(phi);
      pos[vi * 3 + 2] = baseR * cosT + cornealBulge;
      uv[vi * 2] = ip / phiSegs;
      uv[vi * 2 + 1] = it / thetaSegs;
    }
  }

  for (let it = 0; it < thetaSegs; it++) {
    for (let ip = 0; ip < phiSegs; ip++) {
      const a = it * (phiSegs + 1) + ip;
      const b = (it + 1) * (phiSegs + 1) + ip;
      const c = (it + 1) * (phiSegs + 1) + (ip + 1);
      const d = it * (phiSegs + 1) + (ip + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  markAsSharedResource(geo);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  sharedCorneaGeoCache.set(key, geo);
  return geo;
}

/**
 * Projects an orbital local-space margin point onto the corneal-clearance shell
 * matching headGeometryBuilder's eyelid blink/wide/squint kinematics.
 */
function deformEyeMarginPointLocal(
  pLocal: THREE.Vector3,
  eyeR: number,
  rotY: number,
  dY: number,
  dZClear = 0
): THREE.Vector3 {
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const lx = pLocal.x * cosY - pLocal.z * sinY;
  const ly = pLocal.y;
  const lz = pLocal.x * sinY + pLocal.z * cosY;

  const r0 = Math.max(eyeR * 1.08, Math.hypot(lx / 1.12, ly / 0.96, lz / 0.84));
  const ny = THREE.MathUtils.clamp((ly + dY) / (r0 * 0.96), -0.94, 0.94);
  const nx = THREE.MathUtils.clamp(lx / (r0 * 1.12), -0.94, 0.94);
  const nz = Math.sqrt(Math.max(0.04, 1 - Math.min(0.95, nx * nx + ny * ny)));
  const theta = Math.acos(THREE.MathUtils.clamp(nz, 0, 1));
  const cornealClear = smoothstep(0.64, 0.0, theta) * 0.145 * eyeR;

  const tlx = nx * r0 * 1.12;
  const tly = ny * r0 * 0.96;
  const tlz = nz * r0 * 0.84 + cornealClear + dZClear;

  return new THREE.Vector3(
    tlx * cosY + tlz * sinY,
    tly,
    -tlx * sinY + tlz * cosY
  );
}

export interface LandmarkEyeMaterials {
  eyeInnerMat: THREE.Material;
  corneaMat: THREE.Material;
  caruncleMat: THREE.Material;
  tearMeniscusMat: THREE.Material;
  waterlineMat: THREE.Material;
  lashMat: THREE.Material;
}

/**
 * Attaches landmark-driven Eyes (Concave Iris Eyeball, Corneal Dome, Caruncle,
 * Wet Tear Meniscus, Upper Eyelid Waterline, Upper/Lower Sweeping Lashes)
 * seated directly behind the integrated eyelids on HeadMesh.
 * NO separate skin eyelid shutter shells!
 */
export function buildLandmarkEyesAndBrows(
  head: THREE.Bone,
  landmarks: ResolvedHeadLandmarks,
  dna: FacialDNA,
  mats: LandmarkEyeMaterials
): void {
  const H = landmarks.scaleH;

  for (const side of [-1, 1] as const) {
    const sideLabel = side === 1 ? 'Left' : 'Right';
    const center = side === 1 ? landmarks.eyeSocketCenterL : landmarks.eyeSocketCenterR;
    const eyeR = side === 1 ? landmarks.eyeballRadiusL : landmarks.eyeballRadiusR;
    const scaleVec = side === 1 ? landmarks.eyeScaleVecL : landmarks.eyeScaleVecR;
    const rotY = side === 1 ? landmarks.eyeRotYL : landmarks.eyeRotYR;
    const upCurvePts = side === 1 ? landmarks.upperLidMarginCurveL : landmarks.upperLidMarginCurveR;
    const loCurvePts = side === 1 ? landmarks.lowerLidMarginCurveL : landmarks.lowerLidMarginCurveR;
    const canthusIn = side === 1 ? landmarks.canthusInnerL : landmarks.canthusInnerR;

    const concaveEyeballGeo = buildConcaveEyeballGeometry(eyeR);
    const cornealDomeGeo = buildCornealDomeGeometry(eyeR);

    // 1. EyeGroup (rotatable gaze pivot inside socket)
    const eyeGroup = new THREE.Group();
    eyeGroup.name = `${sideLabel}RealEye`;
    eyeGroup.position.copy(center);
    eyeGroup.rotation.y = rotY;

    const innerEyeMesh = new THREE.Mesh(concaveEyeballGeo, mats.eyeInnerMat);
    innerEyeMesh.scale.copy(scaleVec);
    innerEyeMesh.castShadow = false;
    innerEyeMesh.userData.__noCastShadow = true;
    eyeGroup.add(innerEyeMesh);

    const corneaMesh = new THREE.Mesh(cornealDomeGeo, mats.corneaMat);
    corneaMesh.scale.copy(scaleVec);
    corneaMesh.renderOrder = 3;
    corneaMesh.castShadow = false;
    corneaMesh.userData.__noCastShadow = true;
    eyeGroup.add(corneaMesh);

    head.add(eyeGroup);

    // 2. Eye Accessory Adornment Group anchored at socket center in Head-bone local space
    // (does not rotate during eye gaze saccades, only blinks/squints/widens with HeadMesh eyelids!)
    const adnexaGroup = new THREE.Group();
    adnexaGroup.name = `${sideLabel}EyeAdnexa`;
    adnexaGroup.position.copy(center);
    head.add(adnexaGroup);

    // Express landmark lid margin points relative to eyeSocketCenter
    const upLocalRest = (upCurvePts.length >= 3 ? upCurvePts : [
      new THREE.Vector3(-side * eyeR * 0.9, eyeR * 0.25, eyeR * 0.5),
      new THREE.Vector3(0, eyeR * 0.42, eyeR * 0.72),
      new THREE.Vector3(side * eyeR * 0.9, eyeR * 0.28, eyeR * 0.48),
    ]).map((p) => p.clone().sub(center));

    const loLocalRest = (loCurvePts.length >= 3 ? loCurvePts : [
      new THREE.Vector3(-side * eyeR * 0.9, -eyeR * 0.22, eyeR * 0.5),
      new THREE.Vector3(0, -eyeR * 0.36, eyeR * 0.72),
      new THREE.Vector3(side * eyeR * 0.9, -eyeR * 0.24, eyeR * 0.48),
    ]).map((p) => p.clone().sub(center));

    const evalMarginCurve = (
      restPts: THREE.Vector3[],
      isUpper: boolean,
      blinkT: number,
      wideT: number,
      squintT: number,
      zNudge: number,
      yNudge = 0
    ): THREE.CatmullRomCurve3 => {
      const len = restPts.length;
      const deformed = restPts.map((pt, idx) => {
        const uFrac = len > 1 ? idx / (len - 1) : 0.5;
        const cornerWeight = Math.sin(uFrac * Math.PI); // 0 at canthi, 1 at center
        const dY =
          (isUpper
            ? -blinkT * 0.0066 * H + wideT * 0.0036 * H - squintT * 0.0018 * H
            : blinkT * 0.0024 * H - wideT * 0.0010 * H + squintT * 0.0032 * H) *
          (0.18 + 0.82 * cornerWeight);
        const zClear = (isUpper ? blinkT * 0.0005 * H : 0) + zNudge;
        const p =
          Math.abs(dY) > 1e-6 || blinkT > 0.01
            ? deformEyeMarginPointLocal(pt, eyeR, rotY, dY, zClear)
            : pt.clone().add(new THREE.Vector3(0, 0, zNudge));
        p.y += yNudge;
        return p;
      });
      return new THREE.CatmullRomCurve3(deformed);
    };

    const attachBlinkMorphs = (
      geo: THREE.BufferGeometry,
      buildPose: (b: number, w: number, sq: number) => THREE.BufferGeometry
    ) => {
      const gBlink = buildPose(1, 0, 0);
      const gWide = buildPose(0, 1, 0);
      const gSquint = buildPose(0, 0, 1);
      const pB = gBlink.getAttribute('position').clone() as THREE.BufferAttribute;
      const pW = gWide.getAttribute('position').clone() as THREE.BufferAttribute;
      const pS = gSquint.getAttribute('position').clone() as THREE.BufferAttribute;
      pB.name = `eyeBlink${sideLabel}`;
      pW.name = `eyeWide${sideLabel}`;
      pS.name = `eyeSquint${sideLabel}`;
      geo.morphAttributes.position = [pB, pW, pS];
      gBlink.dispose();
      gWide.dispose();
      gSquint.dispose();
    };

    // Medial Caruncle gently recessed inside inner nasal canthus (no protruding pink sphere)
    const caruncle = new THREE.Mesh(new THREE.SphereGeometry(0.00050 * H, 10, 8), mats.caruncleMat);
    caruncle.scale.set(1.05, 0.72, 0.60);
    caruncle.position
      .copy(canthusIn)
      .sub(center)
      .add(new THREE.Vector3(side * 0.00025 * H, -0.0002 * H, -0.00145 * H));
    caruncle.castShadow = false;
    caruncle.userData.__noCastShadow = true;
    adnexaGroup.add(caruncle);

    // Wet Tear Meniscus capillary gleam resting subtly along lower lid margin
    const buildTearGeo = (b: number, w: number, sq: number) => {
      const curve = evalMarginCurve(loLocalRest, false, b, w, sq, -0.00018 * H, 0.00022 * H);
      return buildTaperedCurveGeometry(
        curve,
        16,
        5,
        (t) => (0.00016 + Math.sin(t * Math.PI) * 0.00015) * H,
        0.65
      );
    };
    const tearGeo = buildTearGeo(0, 0, 0);
    attachBlinkMorphs(tearGeo, buildTearGeo);
    const tearMesh = new THREE.Mesh(tearGeo, mats.tearMeniscusMat);
    tearMesh.name = `${sideLabel}TearMeniscus`;
    tearMesh.renderOrder = 4;
    tearMesh.castShadow = false;
    tearMesh.userData.__noCastShadow = true;
    initMeshMorphTargets(tearMesh);
    adnexaGroup.add(tearMesh);

    // Upper Eyelid Waterline lining inner edge of upper rim
    const buildWaterGeo = (b: number, w: number, sq: number) => {
      const curve = evalMarginCurve(upLocalRest, true, b, w, sq, -0.00022 * H, -0.00025 * H);
      return buildTaperedCurveGeometry(
        curve,
        18,
        5,
        (t) => (0.00024 + Math.sin(t * Math.PI) * 0.00024) * H,
        0.75
      );
    };
    const upperWaterGeo = buildWaterGeo(0, 0, 0);
    attachBlinkMorphs(upperWaterGeo, buildWaterGeo);
    const upperWaterMesh = new THREE.Mesh(upperWaterGeo, mats.waterlineMat);
    upperWaterMesh.name = `${sideLabel}UpperWaterline`;
    upperWaterMesh.castShadow = false;
    upperWaterMesh.userData.__noCastShadow = true;
    initMeshMorphTargets(upperWaterMesh);
    adnexaGroup.add(upperWaterMesh);

    // Upper Eyelash Liner & 38 Delicate Natural Forward-Curled Lashes along deformed upperLidMarginCurve
    const buildUpperLashesGeo = (b: number, w: number, sq: number) => {
      const rimCurve = evalMarginCurve(upLocalRest, true, b, w, sq, 0.00020 * H, 0.00003 * H);
      const parts: THREE.BufferGeometry[] = [
        buildTaperedCurveGeometry(
          rimCurve,
          28,
          5,
          (t) => (0.00014 + Math.pow(t, 0.52) * Math.sin(t * Math.PI * 0.94) * 0.00022) * H,
          0.78
        ),
      ];
      for (let li = 0; li < 38; li++) {
        const lt = 0.08 + (li / 37) * 0.87;
        const j = hash2(li + 11, side + 3) - 0.5;
        const rootPt = rimCurve.getPointAt(lt);
        const sweepX = side * (THREE.MathUtils.lerp(-0.00014, 0.00115, lt) + j * 0.00018) * H;
        const sweepY = THREE.MathUtils.lerp(
          (0.00028 + Math.sin(lt * Math.PI * 0.88) * 0.00030 + lt * 0.00020) * H,
          -0.00042 * H,
          b
        );
        const wispCurve = new THREE.CatmullRomCurve3([
          rootPt.clone(),
          rootPt.clone().add(new THREE.Vector3(sweepX * 0.45, sweepY * 0.22, 0.00080 * H)),
          rootPt.clone().add(new THREE.Vector3(sweepX, sweepY, 0.00118 * H)),
        ]);
        parts.push(
          buildTaperedCurveGeometry(
            wispCurve,
            5,
            4,
            (wt) => THREE.MathUtils.lerp(0.000054, 0.000010, wt) * H,
            0.85
          )
        );
      }
      const merged = mergeRigidGeometries(parts);
      for (const p of parts) p.dispose();
      return merged;
    };
    const upperLashGeo = buildUpperLashesGeo(0, 0, 0);
    attachBlinkMorphs(upperLashGeo, buildUpperLashesGeo);
    const upperLashMesh = new THREE.Mesh(upperLashGeo, mats.lashMat);
    upperLashMesh.name = `${sideLabel}UpperEyelashes`;
    upperLashMesh.castShadow = false;
    upperLashMesh.userData.__noCastShadow = true;
    initMeshMorphTargets(upperLashMesh);
    adnexaGroup.add(upperLashMesh);

    // 14 Ultra-Delicate Lower Lashes along Lower Lid Margin
    const buildLowerLashesGeo = (b: number, w: number, sq: number) => {
      const rimCurve = evalMarginCurve(loLocalRest, false, b, w, sq, 0.00018 * H, -0.00005 * H);
      const parts: THREE.BufferGeometry[] = [];
      for (let li = 0; li < 14; li++) {
        const lt = 0.22 + (li / 13) * 0.66;
        const j = hash2(li + 23, side + 9) - 0.5;
        const rootPt = rimCurve.getPointAt(lt);
        const wispCurve = new THREE.CatmullRomCurve3([
          rootPt.clone(),
          rootPt.clone().add(new THREE.Vector3(side * (0.00028 + j * 0.00012) * H, -0.00028 * H, 0.00050 * H)),
        ]);
        parts.push(
          buildTaperedCurveGeometry(
            wispCurve,
            4,
            4,
            (wt) => THREE.MathUtils.lerp(0.000038, 0.000008, wt) * H
          )
        );
      }
      const merged = mergeRigidGeometries(parts);
      for (const p of parts) p.dispose();
      return merged;
    };
    const lowerLashGeo = buildLowerLashesGeo(0, 0, 0);
    attachBlinkMorphs(lowerLashGeo, buildLowerLashesGeo);
    const lowerLashMesh = new THREE.Mesh(lowerLashGeo, mats.lashMat);
    lowerLashMesh.name = `${sideLabel}LowerEyelashes`;
    lowerLashMesh.castShadow = false;
    lowerLashMesh.userData.__noCastShadow = true;
    initMeshMorphTargets(lowerLashMesh);
    adnexaGroup.add(lowerLashMesh);

    // 3. 220-Strand Natural Feathered 3D Eyebrows hugging deformed browSpline organically
    const rawSpline = side === 1 ? landmarks.browSplineL : landmarks.browSplineR;
    const splinePts = rawSpline.length >= 3
      ? rawSpline
      : [
          new THREE.Vector3(side * 0.0115 * H, 0.930 * H - landmarks.headBoneOrigin.y, 0.057 * H - landmarks.headBoneOrigin.z),
          new THREE.Vector3(side * 0.0255 * H, 0.933 * H - landmarks.headBoneOrigin.y, 0.056 * H - landmarks.headBoneOrigin.z),
          new THREE.Vector3(side * 0.0410 * H, 0.930 * H - landmarks.headBoneOrigin.y, 0.047 * H - landmarks.headBoneOrigin.z),
        ];

    // Arch modulation from dna.browArch
    const archCurvePts = splinePts.map((pt, idx) => {
      const f = splinePts.length > 1 ? idx / (splinePts.length - 1) : 0.5;
      const archEnv = gaussian(f - 0.62, 0, 0.25);
      return pt.clone().add(new THREE.Vector3(0, dna.browArch * 0.0012 * H * archEnv, 0));
    });
    const browCurve = new THREE.CatmullRomCurve3(archCurvePts);
    const thicknessMul = 1 + dna.browThickness * 0.22;

    const browParts: THREE.BufferGeometry[] = [];
    for (let bi = 0; bi < 220; bi++) {
      const h1 = hash2(bi * 5 + 3, 19);
      const h2 = hash2(bi * 11 + 7, 37);
      const h3 = hash2(bi * 13 + 11, 53);
      const h4 = hash2(bi * 17 + 13, 71);
      const bt = THREE.MathUtils.clamp(0.015 + (bi / 219) * 0.96 + (h1 - 0.5) * 0.040, 0.012, 0.98);
      const bp = browCurve.getPointAt(bt);
      const bpNext = browCurve.getPointAt(Math.min(1, bt + 0.04));
      const tangent = bpNext.clone().sub(bp).normalize();
      const rowNorm = (h2 - 0.5) * 2.20;
      const widthEnv = THREE.MathUtils.lerp(0.0020, 0.00056, Math.pow(bt, 1.30)) * H * thicknessMul;
      const ySpread = rowNorm * widthEnv;
      // Inner brow hairs fan softly upward; middle & tail hairs sweep naturally outward along the arch
      const hairH = THREE.MathUtils.lerp(0.0021, 0.00044, Math.pow(bt, 0.80)) * H * (0.74 + h3 * 0.50);
      const hairLen = THREE.MathUtils.lerp(0.0021, 0.0038, Math.pow(bt, 0.72)) * H * (0.78 + h4 * 0.42);

      const strandCurve = new THREE.CatmullRomCurve3([
        bp.clone().add(new THREE.Vector3(0, ySpread - hairH * 0.34, 0.00018 * H)),
        bp.clone().add(
          new THREE.Vector3(
            tangent.x * hairLen * 0.54,
            ySpread + hairH * 0.14,
            tangent.z * hairLen * 0.54 + 0.00034 * H
          )
        ),
        bp.clone().add(
          new THREE.Vector3(
            tangent.x * hairLen,
            ySpread + hairH * 0.36,
            tangent.z * hairLen + 0.00012 * H
          )
        ),
      ]);
      browParts.push(
        buildTaperedCurveGeometry(
          strandCurve,
          4,
          4,
          (wt) => THREE.MathUtils.lerp(0.000142, 0.000028, wt) * H * thicknessMul
        )
      );
    }
    const browMerged = mergeRigidGeometries(browParts);
    for (const g of browParts) g.dispose();

    // Attach head-local brow expression morphs (exact match to headGeometryBuilder brow morphs!)
    const posAttr = browMerged.getAttribute('position') as THREE.BufferAttribute;
    const bCount = posAttr.count;
    const bDownArr = new Float32Array(bCount * 3);
    const bInArr = new Float32Array(bCount * 3);
    const bOutArr = new Float32Array(bCount * 3);
    for (let i = 0; i < bCount; i++) {
      const lx = posAttr.getX(i);
      const ly = posAttr.getY(i);
      const lz = posAttr.getZ(i);
      const sxAbs = lx * side;

      const innerW = smoothstep(0.032 * H, 0.008 * H, Math.abs(lx));
      const outerW = smoothstep(0.016 * H, 0.042 * H, sxAbs);
      const downX = -side * 0.0015 * H * smoothstep(0.04 * H, 0.01 * H, sxAbs);

      bDownArr[i * 3] = lx + downX;
      bDownArr[i * 3 + 1] = ly - 0.0042 * H;
      bDownArr[i * 3 + 2] = lz + 0.001 * H;

      bInArr[i * 3] = lx;
      bInArr[i * 3 + 1] = ly + 0.0048 * H * innerW;
      bInArr[i * 3 + 2] = lz;

      bOutArr[i * 3] = lx;
      bOutArr[i * 3 + 1] = ly + 0.0046 * H * outerW;
      bOutArr[i * 3 + 2] = lz;
    }
    const downAttr = new THREE.Float32BufferAttribute(bDownArr, 3);
    downAttr.name = `browDown${sideLabel}`;
    const inAttr = new THREE.Float32BufferAttribute(bInArr, 3);
    inAttr.name = 'browInnerUp';
    const outAttr = new THREE.Float32BufferAttribute(bOutArr, 3);
    outAttr.name = `browOuterUp${sideLabel}`;
    browMerged.morphAttributes.position = [downAttr, inAttr, outAttr];

    const browMesh = new THREE.Mesh(browMerged, mats.lashMat);
    browMesh.name = `${sideLabel}Eyebrow`;
    browMesh.castShadow = false;
    browMesh.userData.__noCastShadow = true;
    initMeshMorphTargets(browMesh);
    head.add(browMesh);
  }
}

function createToothCrownGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, 3, 3, 2);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / (w * 0.5);
    const ny = y / (h * 0.5);
    const nz = z / (d * 0.5);
    const cornerRound = Math.max(0.76, 1 - 0.18 * (nx * nx) - 0.10 * (ny * ny));
    const labialBulge = nz > 0 ? (1 - nx * nx * 0.28) * (1 - ny * ny * 0.14) : 1.0;
    pos.setXYZ(i, x * cornerRound, y, z * labialBulge * (0.92 + 0.08 * (1 - nx * nx)));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const sharedTongueTexCache = new Map<number, THREE.CanvasTexture>();

function createTonguePapillaeTexture(anisotropy: number): THREE.CanvasTexture {
  const cached = sharedTongueTexCache.get(anisotropy);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const sulcus = Math.exp(-((u - 0.5) * (u - 0.5)) / 0.008) * 18;
      const pap = (hash2(x, y) - 0.5) * 16 + Math.sin(x * 0.45) * Math.cos(y * 0.45) * 6;
      const idx = (y * size + x) * 4;
      img.data[idx] = THREE.MathUtils.clamp(Math.round(148 - sulcus + pap * 0.8 + (1 - v) * 10), 40, 210);
      img.data[idx + 1] = THREE.MathUtils.clamp(Math.round(64 - sulcus * 0.7 + pap * 0.4), 20, 120);
      img.data[idx + 2] = THREE.MathUtils.clamp(Math.round(62 - sulcus * 0.7 + pap * 0.4), 20, 120);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  markAsSharedResource(tex);
  sharedTongueTexCache.set(anisotropy, tex);
  return tex;
}

function attachLandmarkMandibleMorphs(
  geo: THREE.BufferGeometry,
  landmarks: ResolvedHeadLandmarks
): void {
  const jawMorphs: Array<{ name: string; angle: number }> = [
    { name: 'jawOpen', angle: 0.24 },
    { name: 'viseme_aa', angle: 0.22 },
    { name: 'viseme_E', angle: 0.11 },
    { name: 'viseme_O', angle: 0.15 },
    { name: 'viseme_I', angle: 0.09 },
    { name: 'viseme_U', angle: 0.12 },
    { name: 'viseme_SS', angle: 0.07 },
  ];
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const count = posAttr.count;
  const arrays = jawMorphs.map(() => new Float32Array(count * 3));
  const H = landmarks.scaleH;

  for (let i = 0; i < count; i++) {
    const lx = posAttr.getX(i);
    const ly = posAttr.getY(i);
    const lz = posAttr.getZ(i);
    for (let m = 0; m < jawMorphs.length; m++) {
      const [dx, dy, dz] = computeHeadLocalJawRotationDelta(
        lx,
        ly,
        lz,
        landmarks.tmjPivot,
        landmarks.oralCenter.y,
        H,
        jawMorphs[m].angle
      );
      arrays[m][i * 3] = lx + dx;
      arrays[m][i * 3 + 1] = ly + dy;
      arrays[m][i * 3 + 2] = lz + dz;
    }
  }

  geo.morphAttributes.position = jawMorphs.map((jm, m) => {
    const attr = new THREE.Float32BufferAttribute(arrays[m], 3);
    attr.name = jm.name;
    return attr;
  });
}

/**
 * Anchors Upper/Lower Gingiva, 10+10 Teeth, and Catmull-Clark Tongue directly to
 * ResolvedHeadLandmarks so every FacialDNA lip/mouth/jaw configuration stays
 * cleanly centered inside the sealed oral vestibule and rotates cleanly around tmjPivot.
 */
export function buildLandmarkMouthAssembly(
  landmarks: ResolvedHeadLandmarks,
  anisotropy: number,
  wf: boolean,
  mouthInteriorMat: THREE.Material
): THREE.Group {
  const H = landmarks.scaleH;
  const mouthGroup = new THREE.Group();
  mouthGroup.name = 'DetailedMouthAssembly';

  const mouthRelY = landmarks.oralCenter.y;
  const teethFrontZ = landmarks.oralCenter.z - 0.0044 * H;
  const buccalBackZ = landmarks.oralCenter.z - 0.0125 * H;
  const mouthWidthScale = landmarks.mouthWidthScale;

  const gumMat = new THREE.MeshStandardMaterial({
    name: 'Gingiva',
    color: '#964744',
    roughness: 0.24,
    metalness: 0.01,
    envMapIntensity: 1.1,
    wireframe: wf,
  });

  const teethMat = new THREE.MeshStandardMaterial({
    name: 'Teeth',
    color: '#f5efe5',
    roughness: 0.14,
    metalness: 0.0,
    envMapIntensity: 1.25,
    wireframe: wf,
  });

  const tongueTex = createTonguePapillaeTexture(anisotropy);
  const tongueMat = new THREE.MeshStandardMaterial({
    name: 'Tongue',
    color: '#ffffff',
    map: tongueTex,
    roughness: 0.22,
    metalness: 0.01,
    envMapIntensity: 1.15,
    wireframe: wf,
  });

  // Posterior palatal backing dome
  const mouthCavity = new THREE.Mesh(
    new THREE.SphereGeometry(0.0092 * H, 16, 12),
    mouthInteriorMat
  );
  mouthCavity.scale.set(1.10 * mouthWidthScale, 0.52, 0.24);
  mouthCavity.position.set(0, mouthRelY - 0.0002 * H, buccalBackZ);
  mouthGroup.add(mouthCavity);

  const buildGumArch = (yBase: number, archRadius: number, zFront: number, tubeR: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const ang = -1.04 + (i / 14) * 2.08;
      pts.push(
        new THREE.Vector3(
          Math.sin(ang) * archRadius * mouthWidthScale,
          yBase,
          zFront - 0.0009 * H - (1 - Math.cos(ang)) * archRadius * 0.96
        )
      );
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 22, tubeR, 8, false);
  };

  const upperGumGeo = buildGumArch(landmarks.upperGumAnchor.y, 0.0085 * H, teethFrontZ, 0.0014 * H);
  const upperGums = new THREE.Mesh(upperGumGeo, gumMat);
  upperGums.name = 'UpperGingiva';
  mouthGroup.add(upperGums);

  const lowerGumGeo = buildGumArch(mouthRelY - 0.0044 * H, 0.0076 * H, teethFrontZ - 0.0010 * H, 0.00125 * H);
  attachLandmarkMandibleMorphs(lowerGumGeo, landmarks);
  const lowerGums = new THREE.Mesh(lowerGumGeo, gumMat);
  lowerGums.name = 'LowerGingiva';
  initMeshMorphTargets(lowerGums);
  mouthGroup.add(lowerGums);

  const upperSpecs = [
    { ang: -0.92, w: 0.0018, h: 0.0022, d: 0.0014 },
    { ang: -0.71, w: 0.0018, h: 0.0024, d: 0.0014 },
    { ang: -0.49, w: 0.0018, h: 0.0027, d: 0.0015 },
    { ang: -0.28, w: 0.0019, h: 0.0025, d: 0.0013 },
    { ang: -0.09, w: 0.0022, h: 0.0028, d: 0.0014 },
    { ang: 0.09, w: 0.0022, h: 0.0028, d: 0.0014 },
    { ang: 0.28, w: 0.0019, h: 0.0025, d: 0.0013 },
    { ang: 0.49, w: 0.0018, h: 0.0027, d: 0.0015 },
    { ang: 0.71, w: 0.0018, h: 0.0024, d: 0.0014 },
    { ang: 0.92, w: 0.0018, h: 0.0022, d: 0.0014 },
  ];
  const upperArchR = 0.0085 * H;
  const upperToothGeos: THREE.BufferGeometry[] = [];
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const tmpP = new THREE.Vector3();
  const tmpS = new THREE.Vector3(1, 1, 1);

  for (const t of upperSpecs) {
    const geo = createToothCrownGeometry(t.w * H, t.h * H, t.d * H);
    const x = Math.sin(t.ang) * upperArchR * mouthWidthScale;
    const z = teethFrontZ + 0.0005 * H - (1 - Math.cos(t.ang)) * upperArchR * 0.96;
    tmpP.set(x, mouthRelY + 0.00105 * H, z);
    tmpE.set(0.06, t.ang, 0);
    tmpQ.setFromEuler(tmpE);
    tmpM.compose(tmpP, tmpQ, tmpS);
    geo.applyMatrix4(tmpM);
    upperToothGeos.push(geo);
  }
  const upperTeethMerged = mergeRigidGeometries(upperToothGeos);
  for (const g of upperToothGeos) g.dispose();
  const upperTeethMesh = new THREE.Mesh(upperTeethMerged, teethMat);
  upperTeethMesh.name = 'UpperTeeth';
  mouthGroup.add(upperTeethMesh);

  const lowerSpecs = [
    { ang: -0.90, w: 0.0016, h: 0.0019, d: 0.0012 },
    { ang: -0.68, w: 0.0016, h: 0.0020, d: 0.0012 },
    { ang: -0.46, w: 0.0016, h: 0.0022, d: 0.0013 },
    { ang: -0.26, w: 0.0015, h: 0.0020, d: 0.0012 },
    { ang: -0.08, w: 0.0016, h: 0.0021, d: 0.0012 },
    { ang: 0.08, w: 0.0016, h: 0.0021, d: 0.0012 },
    { ang: 0.26, w: 0.0015, h: 0.0020, d: 0.0012 },
    { ang: 0.46, w: 0.0016, h: 0.0022, d: 0.0013 },
    { ang: 0.68, w: 0.0016, h: 0.0020, d: 0.0012 },
    { ang: 0.90, w: 0.0016, h: 0.0019, d: 0.0012 },
  ];
  const lowerArchR = 0.0076 * H;
  const lowerToothGeos: THREE.BufferGeometry[] = [];
  for (const t of lowerSpecs) {
    const geo = createToothCrownGeometry(t.w * H, t.h * H, t.d * H);
    const x = Math.sin(t.ang) * lowerArchR * mouthWidthScale;
    const z = teethFrontZ - 0.0012 * H - (1 - Math.cos(t.ang)) * lowerArchR * 0.96;
    tmpP.set(x, mouthRelY - 0.0030 * H, z);
    tmpE.set(-0.06, t.ang, 0);
    tmpQ.setFromEuler(tmpE);
    tmpM.compose(tmpP, tmpQ, tmpS);
    geo.applyMatrix4(tmpM);
    lowerToothGeos.push(geo);
  }
  const lowerTeethMerged = mergeRigidGeometries(lowerToothGeos);
  for (const g of lowerToothGeos) g.dispose();
  attachLandmarkMandibleMorphs(lowerTeethMerged, landmarks);
  const lowerTeethMesh = new THREE.Mesh(lowerTeethMerged, teethMat);
  lowerTeethMesh.name = 'LowerTeeth';
  initMeshMorphTargets(lowerTeethMesh);
  mouthGroup.add(lowerTeethMesh);

  // Catmull-Clark Tongue with median sulcus
  const tQM = new QuadMeshBuilder();
  const TN = 12;
  const tongueBaseZ = buccalBackZ + 0.0055 * H;
  const tSlices = [
    { z: -0.0072 * H, y: -0.0014 * H, rx: 0.0064 * H, ry: 0.0022 * H, v: 0.9 },
    { z: -0.0030 * H, y: -0.0012 * H, rx: 0.0059 * H, ry: 0.0020 * H, v: 0.6 },
    { z: 0.0012 * H, y: -0.0017 * H, rx: 0.0048 * H, ry: 0.0015 * H, v: 0.3 },
    { z: 0.0038 * H, y: -0.0024 * H, rx: 0.0028 * H, ry: 0.0009 * H, v: 0.1 },
  ];
  const tRings: number[][] = [];
  for (const sl of tSlices) {
    const ids: number[] = [];
    for (let i = 0; i < TN; i++) {
      const ang = (i / TN) * Math.PI * 2;
      const sx = Math.sin(ang);
      const cy = Math.cos(ang);
      const sulcusDip = cy > 0 ? Math.exp(-(sx * sx) / 0.14) * cy * 0.00058 * H : 0;
      ids.push(
        tQM.addVertex(
          sx * sl.rx * mouthWidthScale,
          mouthRelY - 0.0018 * H + sl.y + cy * sl.ry - sulcusDip,
          tongueBaseZ + sl.z,
          0.5 + sx * 0.45,
          sl.v,
          [[0, 1]]
        )
      );
    }
    tRings.push(ids);
  }
  for (let r = 0; r < tRings.length - 1; r++) {
    stitchColumnRingQuads(tQM, tRings[r], tRings[r + 1], false);
  }
  const tBackCap = tQM.addVertex(0, mouthRelY - 0.0032 * H, tongueBaseZ - 0.0076 * H, 0.5, 0.98, [[0, 1]]);
  const tTipCap = tQM.addVertex(0, mouthRelY - 0.0040 * H, tongueBaseZ + 0.0048 * H, 0.5, 0.02, [[0, 1]]);
  capClosedLoop(tQM, tRings[0], tBackCap, true);
  capClosedLoop(tQM, tRings[tRings.length - 1], tTipCap, false);

  const tongueGeo = quadMeshToBufferGeometry(subdivideQuadMesh(tQM), false, H);
  attachLandmarkMandibleMorphs(tongueGeo, landmarks);
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.name = 'AnatomicalTongue';
  initMeshMorphTargets(tongueMesh);
  mouthGroup.add(tongueMesh);

  return mouthGroup;
}

const sharedCoilClusterGeoCache = new Map<string, THREE.BufferGeometry>();
const sharedWispyTendrilGeoCache = new Map<string, THREE.BufferGeometry>();

function build3DCoilClusterGeometry(H: number): THREE.BufferGeometry {
  const key = H.toFixed(4);
  const cached = sharedCoilClusterGeoCache.get(key);
  if (cached) return cached;

  const parts: THREE.BufferGeometry[] = [];
  const strandConfigs = [
    { ax: 0.0, az: 0.0, len: 0.0102, turns: 1.65, amp: 0.0021, r0: 0.00165, phase: 0.0 },
    { ax: 0.0022, az: 0.0016, len: 0.0095, turns: 1.70, amp: 0.0020, r0: 0.00155, phase: 1.9 },
    { ax: -0.0020, az: 0.0018, len: 0.0092, turns: 1.60, amp: 0.0020, r0: 0.00155, phase: 3.9 },
    { ax: 0.0004, az: -0.0022, len: 0.0090, turns: 1.70, amp: 0.0019, r0: 0.00150, phase: 5.1 },
    { ax: -0.0015, az: -0.0017, len: 0.0088, turns: 1.55, amp: 0.0018, r0: 0.00145, phase: 2.7 },
  ];
  for (const sc of strandConfigs) {
    const pts: THREE.Vector3[] = [];
    const steps = 12;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const a = t * Math.PI * 2 * sc.turns + sc.phase;
      const spread = 1 + t * 0.55;
      pts.push(
        new THREE.Vector3(
          (sc.ax * spread + Math.cos(a) * sc.amp) * H,
          (t * sc.len - 0.0022) * H,
          (sc.az * spread + Math.sin(a) * sc.amp) * H
        )
      );
    }
    parts.push(
      buildTaperedCurveGeometry(
        new THREE.CatmullRomCurve3(pts),
        12,
        5,
        (t) => THREE.MathUtils.lerp(sc.r0, sc.r0 * 0.56, t) * H
      )
    );
  }
  const merged = mergeRigidGeometries(parts);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  markAsSharedResource(merged);
  sharedCoilClusterGeoCache.set(key, merged);
  return merged;
}

function build3DWispySpiralTendrilGeometry(H: number): THREE.BufferGeometry {
  const key = H.toFixed(4);
  const cached = sharedWispyTendrilGeoCache.get(key);
  if (cached) return cached;

  const pts: THREE.Vector3[] = [];
  const steps = 9;
  for (let s = 0; s <= steps; s++) {
    const t = s / steps;
    const ang = t * Math.PI * 3.8;
    const rad = (0.0012 + Math.sin(t * Math.PI) * 0.0018) * H;
    pts.push(
      new THREE.Vector3(
        Math.cos(ang) * rad + Math.sin(t * Math.PI) * 0.0009 * H,
        t * 0.0105 * H,
        Math.sin(ang) * rad
      )
    );
  }
  const geo = buildTaperedCurveGeometry(
    new THREE.CatmullRomCurve3(pts),
    9,
    4,
    (t) => THREE.MathUtils.lerp(0.00058, 0.00016, t) * H
  );
  geo.computeVertexNormals();
  markAsSharedResource(geo);
  sharedWispyTendrilGeoCache.set(key, geo);
  return geo;
}

export interface LandmarkHairMaterials {
  hairMat: THREE.Material;
  hairCapMat: THREE.Material;
  hairCoilInstMat: THREE.Material;
  lashMat: THREE.Material;
  trimMat: THREE.Material;
}

/**
 * Conforming 3D African hairstyles (`fade`, `afro`, `puffs`, `braids`) whose scalp caps,
 * instanced coily clusters, flyaways, ear baby curls, and cornrow ridges sample directly
 * from `landmarks.scalpSampleSurface` so any FacialDNA skull shape fits snugly without gaps.
 */
export function buildLandmarkHairstyle(
  head: THREE.Bone,
  hairStyle: LandmarkHairStyle,
  landmarks: ResolvedHeadLandmarks,
  mats: LandmarkHairMaterials,
  isSoftwareGl: boolean
): void {
  const H = landmarks.scaleH;
  const hairContainer = new THREE.Group();
  hairContainer.name = 'HairLODContainer';

  const lod0Group = new THREE.Group();
  lod0Group.name = 'HairLOD0';
  const lod1Group = new THREE.Group();
  lod1Group.name = 'HairLOD1';
  lod1Group.visible = false;
  const lod2Group = new THREE.Group();
  lod2Group.name = 'HairLOD2';
  lod2Group.visible = false;

  hairContainer.add(lod0Group, lod1Group, lod2Group);
  head.add(hairContainer);

  const tmpMatrix = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpScaleVec = new THREE.Vector3();
  const tmpPosVec = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const hairUpVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();

  const GOLDEN_ANGLE = 2.399963229728653;

  const isNearProjectingEar = (pt: THREE.Vector3): boolean => {
    for (const em of [landmarks.earMountL, landmarks.earMountR]) {
      const dxE = Math.abs(pt.x - em.x);
      const dyE = pt.y - em.y;
      const dzE = pt.z - em.z;
      if (dxE < 0.022 * H && dyE > -0.028 * H && dyE < 0.028 * H && dzE > -0.022 * H && dzE < 0.016 * H) {
        return true;
      }
    }
    return false;
  };

  const buildConformingScalpCap = (
    liftMeters: number,
    frontCutoffNy = 0.955,
    bumpyAmp = 0,
    polarExtent = 0.62,
    coverNape = false
  ): THREE.Mesh => {
    const latSegs = 16;
    const lonSegs = 32;
    const cols = lonSegs + 1;
    const rows = latSegs + 1;
    const positions = new Float32Array(rows * cols * 3);
    const uvs = new Float32Array(rows * cols * 2);
    const indices: number[] = [];

    for (let r = 0; r <= latSegs; r++) {
      const v = r / latSegs;
      const basePolar = v * Math.PI * polarExtent;
      const edgeTaper = smoothstep(0.95, 0.78, v);
      const tuckIn = smoothstep(0.94, 1.0, v);
      for (let c = 0; c <= lonSegs; c++) {
        const u = c / lonSegs;
        const phi = u * Math.PI * 2;
        const rawDx = Math.sin(basePolar) * Math.sin(phi);
        const rawDy = Math.cos(basePolar);
        const rawDz = Math.sin(basePolar) * Math.cos(phi);

        const backFactor = smoothstep(-0.18, -0.62, rawDz);
        const earArch = smoothstep(0.60, 0.92, Math.abs(rawDx)) * smoothstep(-0.25, 0.35, rawDy);
        const polar = basePolar * (1 + (coverNape ? backFactor * 0.14 - earArch * 0.10 : -earArch * 0.06));

        const dx = Math.sin(polar) * Math.sin(phi);
        const dy = Math.cos(polar);
        const dz = Math.sin(polar) * Math.cos(phi);

        const frontMask = smoothstep(-0.08, 0.58, dz);
        const templeDip = Math.abs(dx) * 0.005;
        const frontTargetY = (frontCutoffNy - templeDip) * H - landmarks.headBoneOrigin.y;
        const minDirY = THREE.MathUtils.clamp(
          (frontTargetY - landmarks.hairCenter.y) / Math.max(0.03 * H, landmarks.scalpRadii.y),
          -0.35,
          0.74
        );
        const clampedDy = frontMask > 0 ? Math.max(dy, minDirY * frontMask + dy * (1 - frontMask)) : dy;

        const sDir = new THREE.Vector3(dx, clampedDy, dz).normalize();
        let surf = landmarks.scalpSampleSurface(sDir.x, sDir.y, sDir.z);
        if (frontMask > 0.18 && surf.point.y < frontTargetY) {
          const targetPtY = THREE.MathUtils.lerp(surf.point.y, frontTargetY, frontMask);
          const adjustedDir = surf.point.clone();
          adjustedDir.y = targetPtY;
          adjustedDir.sub(landmarks.hairCenter).normalize();
          surf = landmarks.scalpSampleSurface(adjustedDir.x, adjustedDir.y, adjustedDir.z);
        }

        let lift = liftMeters;
        if (bumpyAmp > 0) {
          const bump =
            (Math.sin(phi * 11 + polar * 9) * 0.5 +
              Math.cos(phi * 17 - polar * 13) * 0.35 +
              Math.sin(phi * 23 + polar * 19) * 0.15) *
            bumpyAmp;
          const flare = 0.88 + Math.max(0, dy) * 0.24 - smoothstep(0.24, -0.20, dy) * 0.22;
          const hairlineSoft = 1 - smoothstep(0.42, 0.84, dz) * smoothstep(0.32, 0.04, clampedDy) * 0.72;
          lift = (liftMeters * flare + bump) * edgeTaper * hairlineSoft - tuckIn * 0.0022;
        } else {
          const minClear = Math.max(liftMeters, 0.0018);
          lift = minClear * (0.68 + 0.32 * edgeTaper) * (1 - tuckIn) - tuckIn * 0.0024;
        }
        const pt = surf.point.clone().addScaledVector(surf.normal, lift * H);

        const vi = r * cols + c;
        positions[vi * 3] = pt.x;
        positions[vi * 3 + 1] = pt.y;
        positions[vi * 3 + 2] = pt.z;
        uvs[vi * 2] = u;
        uvs[vi * 2 + 1] = v;
      }
    }

    for (let r = 0; r < latSegs; r++) {
      for (let c = 0; c < lonSegs; c++) {
        const a = r * cols + c;
        const b = (r + 1) * cols + c;
        const d = (r + 1) * cols + (c + 1);
        const e = r * cols + (c + 1);
        indices.push(a, b, e, e, b, d);
      }
    }

    const capGeo = new THREE.BufferGeometry();
    capGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    capGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    capGeo.setIndex(indices);
    capGeo.computeVertexNormals();
    const capMesh = new THREE.Mesh(capGeo, mats.hairCapMat);
    capMesh.name = 'HairScalpCap';
    capMesh.castShadow = false;
    capMesh.userData.__noCastShadow = true;
    capMesh.receiveShadow = true;
    return capMesh;
  };

  const populateInstancedCoilsIntoGroup = (
    targetGroup: THREE.Group,
    name: string,
    geo: THREE.BufferGeometry,
    seeds: Array<{ pos: THREE.Vector3; normal: THREE.Vector3; spin: number; tilt: number; scale: number; tone: number }>
  ): number => {
    if (seeds.length === 0) return 0;
    const inst = new THREE.InstancedMesh(geo, mats.hairCoilInstMat, seeds.length);
    inst.name = name;
    inst.castShadow = false;
    inst.userData.__noCastShadow = true;
    inst.receiveShadow = true;
    for (let i = 0; i < seeds.length; i++) {
      const sd = seeds[i];
      tmpQuat.setFromUnitVectors(hairUpVec, sd.normal);
      tmpQuat.multiply(new THREE.Quaternion().setFromAxisAngle(hairUpVec, sd.spin));
      tmpQuat.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(sd.tilt, 0, sd.tilt * 0.6)));
      tmpScaleVec.setScalar(sd.scale);
      tmpMatrix.compose(sd.pos, tmpQuat, tmpScaleVec);
      inst.setMatrixAt(i, tmpMatrix);

      const r8 = THREE.MathUtils.lerp(13, 28, sd.tone) / 255;
      const g8 = THREE.MathUtils.lerp(9, 20, sd.tone) / 255;
      const b8 = THREE.MathUtils.lerp(7, 16, sd.tone) / 255;
      tmpColor.setRGB(r8, g8, b8, THREE.SRGBColorSpace);
      inst.setColorAt(i, tmpColor);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    targetGroup.add(inst);

    const geoTris = geo.index ? Math.floor(geo.index.count / 3) : Math.floor(geo.getAttribute('position').count / 3);
    return seeds.length * geoTris;
  };

  if (hairStyle === 'fade') {
    const coilGeo = build3DCoilClusterGeometry(H);
    const seeds: Array<{ pos: THREE.Vector3; normal: THREE.Vector3; spin: number; tilt: number; scale: number; tone: number }> = [];
    const N_FADE = 200;
    for (let i = 0; i < N_FADE; i++) {
      const h1 = hash2(i * 5 + 1, 17);
      const h2 = hash2(i * 7 + 3, 31);
      const h3 = hash2(i * 11 + 5, 47);
      const phi = (i + h1 * 0.45) * GOLDEN_ANGLE;
      const polar = Math.acos(1 - (0.015 + ((i + 0.5) / N_FADE) * 0.92));
      const dx = Math.sin(polar) * Math.sin(phi);
      const dy = Math.cos(polar);
      const dz = Math.sin(polar) * Math.cos(phi);
      if (dz > 0.28 && dy < 0.36) continue;

      const topHeightBias = smoothstep(0.18, 0.72, dy);
      const surf = landmarks.scalpSampleSurface(dx, dy, dz);
      const frontLimit = (0.953 - Math.abs(dx) * 0.006) * H - landmarks.headBoneOrigin.y;
      if (dz > 0.14 && surf.point.y < frontLimit) continue;
      if (isNearProjectingEar(surf.point)) continue;

      dirVec.set(dx, dy, dz).normalize();
      seeds.push({
        pos: surf.point.clone().addScaledVector(surf.normal, topHeightBias * 0.0046 * H),
        normal: surf.normal.clone(),
        spin: h1 * Math.PI * 2,
        tilt: (h2 - 0.5) * 0.45,
        scale: (0.46 + topHeightBias * 0.32) * (0.85 + h3 * 0.3),
        tone: h2,
      });
    }

    const buildCapMeshFromGeo = (capGeo: THREE.BufferGeometry): THREE.Mesh => {
      const m = new THREE.Mesh(capGeo, mats.hairCapMat);
      m.name = 'HairScalpCap';
      m.castShadow = false;
      m.userData.__noCastShadow = true;
      m.receiveShadow = true;
      return m;
    };

    const seedsLOD0 = seeds;
    const seedsLOD1 = seeds.filter((_, idx) => idx % 2 === 0);
    const seedsLOD2 = seeds.filter((_, idx) => idx % 4 === 0);
    const fadeCapGeo = buildConformingScalpCap(0.0014, 0.955, 0, 0.60, true).geometry;

    const buildFadeLodContent = (group: THREE.Group, subsetSeeds: typeof seeds) => {
      group.add(buildCapMeshFromGeo(fadeCapGeo));
      const tris = populateInstancedCoilsIntoGroup(group, 'FadeCoils', coilGeo, subsetSeeds);
      group.userData.hairTriangles = tris + 1024; // Include scalp cap approx tris
    };

    buildFadeLodContent(lod0Group, seedsLOD0);
    buildFadeLodContent(lod1Group, seedsLOD1);
    buildFadeLodContent(lod2Group, seedsLOD2);

  } else if (hairStyle === 'afro') {
    const coilGeo = build3DCoilClusterGeometry(H);
    const wispyGeo = build3DWispySpiralTendrilGeometry(H);

    const coreSeeds: Array<{ pos: THREE.Vector3; normal: THREE.Vector3; spin: number; tilt: number; scale: number; tone: number }> = [];
    const flyawaySeeds: Array<{ pos: THREE.Vector3; normal: THREE.Vector3; spin: number; tilt: number; scale: number; tone: number }> = [];

    const N_COILS = 520;
    for (let i = 0; i < N_COILS; i++) {
      const h1 = hash2(i * 7 + 1, 13);
      const h2 = hash2(i * 11 + 3, 29);
      const h3 = hash2(i * 17 + 5, 43);
      const phi = (i + h1 * 0.45) * GOLDEN_ANGLE;
      const polar = Math.acos(1 - (0.008 + ((i + 0.5) / N_COILS) * 1.24));
      const dx = Math.sin(polar) * Math.sin(phi);
      const dy = Math.cos(polar);
      const dz = Math.sin(polar) * Math.cos(phi);

      const templeDrop = Math.abs(dx) * 0.24;
      if (dz > 0.28 && dy < 0.16 - templeDrop) continue;
      if (dy < -0.34) continue;

      const surf = landmarks.scalpSampleSurface(dx, dy, dz);
      const frontLimit = (0.947 - Math.abs(dx) * 0.008) * H - landmarks.headBoneOrigin.y;
      if (dz > 0.15 && surf.point.y < frontLimit) continue;
      if (isNearProjectingEar(surf.point)) continue;

      const hairlineSoft = 1 - smoothstep(0.30, 0.78, dz) * smoothstep(0.28, -0.02, dy) * 0.70;
      const crownFlare = 0.88 + Math.max(0, dy) * 0.24 - smoothstep(0.24, -0.20, dy) * 0.22;
      const lift =
        (i % 3 === 0 ? 0.0145 + h1 * 0.0052 : i % 3 === 1 ? 0.0096 + h2 * 0.0042 : 0.0042 + h3 * 0.0036) *
        H *
        crownFlare *
        hairlineSoft;

      dirVec.set(dx, dy, dz).normalize();
      coreSeeds.push({
        pos: surf.point.clone().addScaledVector(surf.normal, lift),
        normal: surf.normal.clone(),
        spin: h1 * Math.PI * 2,
        tilt: (h2 - 0.5) * 0.95,
        scale: (0.88 + h3 * 0.36) * (0.76 + hairlineSoft * 0.28),
        tone: h2,
      });
    }

    const N_WISP = 125;
    for (let i = 0; i < N_WISP; i++) {
      const h1 = hash2(i * 13 + 7, 59);
      const h2 = hash2(i * 19 + 11, 71);
      const h3 = hash2(i * 23 + 13, 89);
      const phi = (i + h1 * 0.50) * GOLDEN_ANGLE;
      const polar = Math.acos(1 - (0.015 + ((i + 0.5) / N_WISP) * 1.18));
      const dx = Math.sin(polar) * Math.sin(phi);
      const dy = Math.cos(polar);
      const dz = Math.sin(polar) * Math.cos(phi);

      const templeDrop = Math.abs(dx) * 0.24;
      if (dz > 0.26 && dy < 0.18 - templeDrop) continue;
      if (dy < -0.30) continue;

      const surf = landmarks.scalpSampleSurface(dx, dy, dz);
      const frontLimit = (0.948 - Math.abs(dx) * 0.008) * H - landmarks.headBoneOrigin.y;
      if (dz > 0.15 && surf.point.y < frontLimit) continue;
      if (isNearProjectingEar(surf.point)) continue;

      const hairlineSoft = 1 - smoothstep(0.30, 0.78, dz) * smoothstep(0.30, 0.0, dy) * 0.66;
      const crownFlare = 0.88 + Math.max(0, dy) * 0.24 - smoothstep(0.24, -0.20, dy) * 0.22;
      const lift = (0.0176 + h1 * 0.0052) * H * crownFlare * hairlineSoft;
      dirVec.set(dx + (h2 - 0.5) * 0.45, dy + (h3 - 0.5) * 0.35, dz + (h1 - 0.5) * 0.40).normalize();
      flyawaySeeds.push({
        pos: surf.point.clone().addScaledVector(surf.normal, lift),
        normal: dirVec.clone(),
        spin: h1 * Math.PI * 2,
        tilt: (h2 - 0.5) * 0.9,
        scale: 0.68 + h3 * 0.38,
        tone: h3,
      });
    }

    const afroInnerCapGeo = buildConformingScalpCap(0.0014, 0.948, 0, 0.62, true).geometry;
    const afroOuterCapGeo = buildConformingScalpCap(0.0170, 0.948, 0.0024, 0.64, false).geometry;
    const buildCapMeshFromGeo = (capGeo: THREE.BufferGeometry): THREE.Mesh => {
      const m = new THREE.Mesh(capGeo, mats.hairCapMat);
      m.name = 'HairScalpCap';
      m.castShadow = false;
      m.userData.__noCastShadow = true;
      m.receiveShadow = true;
      return m;
    };

    const buildAfroLodContent = (group: THREE.Group, coreSubset: typeof coreSeeds, wispSubset: typeof flyawaySeeds) => {
      group.add(buildCapMeshFromGeo(afroInnerCapGeo));
      group.add(buildCapMeshFromGeo(afroOuterCapGeo));
      const tris1 = populateInstancedCoilsIntoGroup(group, 'Afro3DCoils', coilGeo, coreSubset);
      const tris2 = populateInstancedCoilsIntoGroup(group, 'AfroWispyFlyaways', wispyGeo, wispSubset);
      group.userData.hairTriangles = tris1 + tris2 + 2048;
    };

    buildAfroLodContent(lod0Group, coreSeeds, flyawaySeeds);
    buildAfroLodContent(
      lod1Group,
      coreSeeds.filter((_, idx) => idx % 2 === 0),
      flyawaySeeds.filter((_, idx) => idx % 2 === 0)
    );
    buildAfroLodContent(
      lod2Group,
      coreSeeds.filter((_, idx) => idx % 4 === 0),
      flyawaySeeds.filter((_, idx) => idx % 4 === 0)
    );

  } else if (hairStyle === 'puffs') {
    const coilGeo = build3DCoilClusterGeometry(H);
    const wispyGeo = build3DWispySpiralTendrilGeometry(H);
    const puffsCapGeo = buildConformingScalpCap(0.0026, 0.955, 0, 0.62, true).geometry;
    const puffCoreGeo = new THREE.SphereGeometry(0.0272 * H, 16, 12);
    const bandGeo = new THREE.TorusGeometry(0.0172 * H, 0.0040 * H, 10, 18);

    const sideConfigs: Array<{ puffCenter: THREE.Vector3; bandPos: THREE.Vector3; normal: THREE.Vector3 }> = [];
    const basePuffSeeds: Array<{ pos: THREE.Vector3; normal: THREE.Vector3; spin: number; tilt: number; scale: number; tone: number }> = [];
    const basePuffWisps: Array<{ pos: THREE.Vector3; normal: THREE.Vector3; spin: number; tilt: number; scale: number; tone: number }> = [];

    for (const side of [-1, 1] as const) {
      const puffAnchor = landmarks.scalpSampleSurface(side * 0.72, 0.68, -0.10);
      const bandPos = puffAnchor.point.clone().addScaledVector(puffAnchor.normal, 0.004 * H);
      const puffCenter = puffAnchor.point.clone().addScaledVector(puffAnchor.normal, 0.0185 * H);
      sideConfigs.push({ puffCenter, bandPos, normal: puffAnchor.normal.clone() });

      const N_PUFF = 115;
      for (let i = 0; i < N_PUFF; i++) {
        const h1 = hash2(i * 7 + (side > 0 ? 3 : 19), 23);
        const h2 = hash2(i * 11 + 5, 41);
        const h3 = hash2(i * 13 + 7, 67);
        const phi = (i + h1 * 0.45) * GOLDEN_ANGLE;
        const cosP = 1 - 2 * ((i + 0.5) / N_PUFF);
        const sinP = Math.sqrt(Math.max(0, 1 - cosP * cosP));
        dirVec.set(sinP * Math.sin(phi), cosP, sinP * Math.cos(phi)).normalize();
        const rad = (0.0250 + h1 * 0.0068) * H;
        tmpPosVec.copy(puffCenter).addScaledVector(dirVec, rad);
        basePuffSeeds.push({
          pos: tmpPosVec.clone(),
          normal: dirVec.clone(),
          spin: h1 * Math.PI * 2,
          tilt: (h2 - 0.5) * 0.7,
          scale: 0.80 + h3 * 0.38,
          tone: h2,
        });
        if (i % 3 === 0) {
          tmpPosVec.copy(puffCenter).addScaledVector(dirVec, rad + 0.0038 * H);
          basePuffWisps.push({
            pos: tmpPosVec.clone(),
            normal: dirVec.clone(),
            spin: h2 * Math.PI * 2,
            tilt: (h3 - 0.5) * 0.8,
            scale: 0.68 + h1 * 0.4,
            tone: h3,
          });
        }
      }
    }

    const buildPuffsForLod = (group: THREE.Group, stride: number) => {
      const capMesh = new THREE.Mesh(puffsCapGeo, mats.hairCapMat);
      capMesh.name = 'HairScalpCap';
      capMesh.castShadow = false;
      capMesh.userData.__noCastShadow = true;
      capMesh.receiveShadow = true;
      group.add(capMesh);

      for (const sc of sideConfigs) {
        const puffCore = new THREE.Mesh(puffCoreGeo, mats.hairCapMat);
        puffCore.name = 'HairPuffCore';
        puffCore.position.copy(sc.puffCenter);
        puffCore.castShadow = false;
        puffCore.userData.__noCastShadow = true;
        group.add(puffCore);

        const band = new THREE.Mesh(bandGeo, mats.trimMat);
        band.position.copy(sc.bandPos);
        band.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), sc.normal);
        group.add(band);
      }

      const puffSeeds = stride === 1 ? basePuffSeeds : basePuffSeeds.filter((_, idx) => idx % stride === 0);
      const puffWisps = stride === 1 ? basePuffWisps : basePuffWisps.filter((_, idx) => idx % stride === 0);
      const t1 = populateInstancedCoilsIntoGroup(group, 'PuffsCoils', coilGeo, puffSeeds);
      const t2 = populateInstancedCoilsIntoGroup(group, 'AfroWispyFlyaways', wispyGeo, puffWisps);
      group.userData.hairTriangles = t1 + t2 + 1024;
    };

    buildPuffsForLod(lod0Group, 1);
    buildPuffsForLod(lod1Group, 2);
    buildPuffsForLod(lod2Group, 4);

  } else if (hairStyle === 'braids') {
    const braidsCapGeo = buildConformingScalpCap(0.0008, 0.955, 0, 0.62, true).geometry;
    const beadGeo = new THREE.SphereGeometry(0.0048 * H, 10, 8);
    const cachedBraids = new Map<number, { braidGeo: THREE.BufferGeometry; tipPt: THREE.Vector3 }>();

    for (let i = -10; i <= 10; i += 1) {
      const ang = i * 0.128;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang);
      const ctrlPts: THREE.Vector3[] = [];
      const steps = 16;
      const polarStart = 1.48 - Math.abs(ang) * 0.08;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const polar = THREE.MathUtils.lerp(polarStart, -1.86, t);
        const dy = Math.cos(polar);
        const horiz = Math.sin(polar);
        const dir = new THREE.Vector3(sinA * 0.94, dy, horiz * cosA).normalize();
        const surf = landmarks.scalpSampleSurface(dir.x, dir.y, dir.z);
        const lift = THREE.MathUtils.lerp(0.0002, 0.0034, smoothstep(0.0, 0.14, t)) * H;
        ctrlPts.push(surf.point.clone().addScaledVector(surf.normal, lift));
      }
      const tailAnchor = ctrlPts[ctrlPts.length - 1];
      ctrlPts.push(tailAnchor.clone().add(new THREE.Vector3(sinA * 0.003 * H, -0.030 * H, -0.004 * H)));

      const spineCurve = new THREE.CatmullRomCurve3(ctrlPts);
      const braidGeo = buildTaperedCurveGeometry(
        spineCurve,
        48,
        7,
        (t, theta) => {
          const startTaper = smoothstep(0.0, 0.09, t);
          return (0.0005 + 0.0026 * startTaper + Math.sin(t * Math.PI * 32 + theta * 2) * 0.00048 * startTaper) * H;
        }
      );
      cachedBraids.set(i, { braidGeo, tipPt: spineCurve.getPointAt(1.0) });
    }

    const buildBraidsForLod = (group: THREE.Group, stepSize: number) => {
      const capMesh = new THREE.Mesh(braidsCapGeo, mats.hairCapMat);
      capMesh.name = 'HairScalpCap';
      capMesh.castShadow = false;
      capMesh.userData.__noCastShadow = true;
      capMesh.receiveShadow = true;
      group.add(capMesh);

      let braidTris = 1024;
      for (let i = -10; i <= 10; i += stepSize) {
        const item = cachedBraids.get(i);
        if (!item) continue;
        group.add(new THREE.Mesh(item.braidGeo, mats.hairMat));
        braidTris += 48 * 7 * 2;

        const bead = new THREE.Mesh(beadGeo, mats.trimMat);
        bead.position.set(item.tipPt.x, item.tipPt.y - 0.0025 * H, item.tipPt.z);
        bead.castShadow = false;
        bead.userData.__noCastShadow = true;
        group.add(bead);
      }
      group.userData.hairTriangles = braidTris;
    };

    buildBraidsForLod(lod0Group, 1);
    buildBraidsForLod(lod1Group, 2);
    buildBraidsForLod(lod2Group, 4);
  }
}

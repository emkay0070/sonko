import * as THREE from 'three';
import {
  CANONICAL_EYE_RADIUS,
  CANONICAL_EYE_X,
  CANONICAL_EYE_Y,
  CANONICAL_EYE_Z,
  CANONICAL_MOUTH_Y,
  CANONICAL_NECK_SEAM_COUNT,
  CANONICAL_TMJ_Y,
  CANONICAL_TMJ_Z,
  getCanonicalHeadBase,
} from './canonicalHeadBase';
import {
  CanonicalHeadBase,
  FacialDNA,
  HEAD_EXPRESSION_MORPH_NAMES,
  LandmarkKey,
  ResolvedHeadLandmarks,
  ScalpSurfaceSample,
} from './headTypes';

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
 * Shared mandibular rotation delta around landmarks.tmjPivot (in Head-bone local space)
 * driving both HeadMesh lower jaw/lips and LowerGingiva/LowerTeeth/Tongue in exact sync.
 */
export function computeHeadLocalJawRotationDelta(
  lx: number,
  ly: number,
  lz: number,
  tmjPivot: THREE.Vector3,
  oralCenterY: number,
  H: number,
  jawAngle: number
): [number, number, number] {
  const relY = ly - oralCenterY;
  const isMandible = 1 - smoothstep(-0.002 * H, 0.003 * H, relY);
  const anterior = smoothstep(-0.015 * H, 0.032 * H, lz - tmjPivot.z);
  const w = isMandible * (0.25 + 0.75 * anterior);
  if (w < 0.004 || Math.abs(jawAngle) < 1e-4) return [0, 0, 0];

  const dy0 = ly - tmjPivot.y;
  const dz0 = lz - tmjPivot.z;
  const cosA = Math.cos(jawAngle * w);
  const sinA = Math.sin(jawAngle * w);
  const rY = dy0 * cosA + dz0 * sinA;
  const rZ = -dy0 * sinA + dz0 * cosA;
  return [0, rY - dy0, rZ - dz0];
}

function computeBaseNormals(
  positions: Float32Array,
  triangles: Uint32Array,
  vertCount: number
): Float32Array {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(triangles, 1));
  geo.computeVertexNormals();
  const src = geo.getAttribute('normal').array as Float32Array;
  const out = new Float32Array(vertCount * 3);
  out.set(src);
  geo.dispose();
  return out;
}

function averageLandmark(
  positions: Float32Array,
  indices: number[],
  headWorld: THREE.Vector3,
  fallbackWorld: [number, number, number],
  H: number
): THREE.Vector3 {
  if (!indices || indices.length === 0) {
    return new THREE.Vector3(
      fallbackWorld[0] * H - headWorld.x,
      fallbackWorld[1] * H - headWorld.y,
      fallbackWorld[2] * H - headWorld.z
    );
  }
  const out = new THREE.Vector3();
  for (const vi of indices) {
    out.x += positions[vi * 3];
    out.y += positions[vi * 3 + 1];
    out.z += positions[vi * 3 + 2];
  }
  out.multiplyScalar(1 / indices.length);
  return out.sub(headWorld);
}

/**
 * Applies coupled continuous FacialDNA deformations to the canonical neutral head positions
 * in unit normalized H=1.0 space, strictly locking the 48 neck seam vertices at 0 offset.
 */
function applyFacialDnaToBasePositions(
  base: CanonicalHeadBase,
  dna: FacialDNA,
  H: number
): Float32Array {
  const n = base.vertexCount;
  const out = new Float32Array(n * 3);
  const src = base.basePositions;
  const m = base.dnaMasks;

  const eyeCenterLY = CANONICAL_EYE_Y;
  const earRefX = 0.0554;
  const earRefY = 0.9035;
  const earRefZ = -0.0062;

  for (let i = 0; i < n; i++) {
    const x0 = src[i * 3];
    const y0 = src[i * 3 + 1];
    const z0 = src[i * 3 + 2];

    const lock = m.neck_lock[i];
    if (lock >= 0.999) {
      out[i * 3] = x0 * H;
      out[i * 3 + 1] = y0 * H;
      out[i * 3 + 2] = z0 * H;
      continue;
    }
    const free = 1 - lock;

    let dx = 0;
    let dy = 0;
    let dz = 0;

    const signX = Math.abs(x0) < 1e-6 ? 0 : Math.sign(x0);

    // 1. Cranial & Overall Facial Proportions
    const yAboveNeck = Math.max(0, y0 - 0.838);
    dy += dna.faceHeight * 0.009 * (yAboveNeck / 0.16) * free * (0.4 + 0.6 * smoothstep(0.0, 0.03, z0));
    dy += dna.foreheadHeight * 0.011 * (m.forehead[i] + m.cranium[i] * 0.6);
    dz += dna.foreheadSlope * -0.0065 * m.forehead[i];
    dx += signX * dna.templeFullness * 0.0045 * m.temples[i];
    dz += (z0 < 0.005 ? -1 : 0.45) * dna.headDepth * 0.0065 * free * smoothstep(0.85, 0.91, y0);
    dx += x0 * dna.faceWidth * 0.12 * m.face_width[i];

    // 2. Jaw, Cheekbones & Chin
    dx += signX * dna.jawWidth * 0.0068 * m.jaw_width[i];
    dx += signX * dna.jawAngle * 0.0048 * m.jaw_angle[i];
    dy += dna.jawAngle * -0.0028 * m.jaw_angle[i];

    dx += signX * dna.chinWidth * 0.0055 * m.chin_width[i];
    dz += dna.chinProjection * 0.0055 * m.chin_proj[i];
    dz -= dna.chinCleft * 0.0022 * m.chin_cleft[i];

    const cbSide = signX > 0 ? m.cheekbone_L[i] : signX < 0 ? m.cheekbone_R[i] : 0;
    dx += signX * dna.cheekboneProminence * 0.0038 * cbSide;
    dz += dna.cheekboneProminence * 0.0042 * (signX === 0 ? (m.cheekbone_L[i] + m.cheekbone_R[i]) * 0.5 : cbSide);
    dx += signX * dna.cheekFullness * 0.0042 * m.cheek_fullness[i];
    dz += dna.cheekFullness * 0.0048 * m.cheek_fullness[i];

    // 3. Eyes & Brows (coupled orbital socket + eyelids + brow arch)
    for (const side of [-1, 1] as const) {
      const sockW = side === 1 ? m.eye_socket_L[i] : m.eye_socket_R[i];
      if (sockW > 0.002) {
        const cx = side * CANONICAL_EYE_X;
        const rx = x0 - cx;
        const ry = y0 - eyeCenterLY;
        const tiltAngle = side * dna.eyeTilt * 0.14;
        const rotDy = rx * tiltAngle;
        const rotDx = -ry * tiltAngle;

        dx += (side * dna.eyeSpacing * 0.0030 + rx * dna.eyeSize * 0.065 + rotDx) * sockW;
        dy += (ry * (dna.eyeSize * 0.065 + dna.eyeHeightRatio * 0.14) + rotDy) * sockW;
        dz += (-dna.eyeDepth * 0.0034 + dna.eyeSize * 0.0010) * sockW;
      }

      const upLidW = side === 1 ? m.upper_lid_L[i] : m.upper_lid_R[i];
      const loLidW = side === 1 ? m.lower_lid_L[i] : m.lower_lid_R[i];
      dy += dna.upperLidFullness * -0.0012 * upLidW;
      dz += dna.upperLidFullness * 0.0016 * upLidW;
      dy += dna.eyeHeightRatio * -0.0011 * loLidW;

      const browW = side === 1 ? m.brow_L[i] : m.brow_R[i];
      if (browW > 0.002) {
        const archFactor = gaussian(Math.abs(x0) - 0.029, 0, 0.009);
        dy += (dna.browHeight * 0.0042 + dna.browArch * 0.0032 * archFactor) * browW;
        dz += dna.browThickness * 0.0020 * browW;
      }
    }

    // 4. Nose (length, bridge width/height, tip projection/tilt, alar nostril flare)
    dy += -dna.noseLength * 0.0038 * (m.nose_tip[i] + m.alar_L[i] + m.alar_R[i]);
    dx += signX * dna.noseBridgeWidth * 0.0022 * m.nose_bridge[i];
    dz += dna.noseBridgeHeight * 0.0045 * m.nose_bridge[i];
    dz += dna.noseTipProjection * 0.0052 * m.nose_tip[i];
    dy += dna.noseTipTilt * 0.0026 * m.nose_tip[i];

    const alarW = signX > 0 ? m.alar_L[i] : signX < 0 ? m.alar_R[i] : (m.alar_L[i] + m.alar_R[i]) * 0.5;
    dx += signX * dna.nostrilWidth * 0.0034 * (alarW + m.nose_whole[i] * 0.35);
    dz += dna.nostrilWidth * 0.0014 * alarW;

    // 5. Mouth & Lips (maintains level neutral horizontal corners!)
    dx += x0 * dna.mouthWidth * 0.16 * m.mouth_region[i];
    dy += dna.mouthHeight * 0.0034 * m.mouth_region[i];
    dy += dna.upperLipFullness * 0.0018 * m.upper_lip[i];
    dz += (dna.upperLipFullness * 0.0018 + dna.lipProjection * 0.0032) * m.upper_lip[i];
    dy += -dna.lowerLipFullness * 0.0022 * m.lower_lip[i];
    dz += (dna.lowerLipFullness * 0.0022 + dna.lipProjection * 0.0032) * m.lower_lip[i];
    dy += dna.cupidsBow * 0.0009 * m.cupids_bow[i] * gaussian(Math.abs(x0), 0.0042, 0.0025);

    // 6. Integrated Ears (pivot around anterior cheek attachment root so pinna flares without seam pull)
    for (const side of [-1, 1] as const) {
      const ew = side === 1 ? m.ear_L[i] : m.ear_R[i];
      if (ew > 0.002) {
        const earRootZ = earRefZ + 0.009;
        const ex = x0 - side * earRefX;
        const ey = y0 - earRefY;
        const ez = z0 - earRootZ;
        const postFlare = smoothstep(0.006, -0.012, ez);
        dx += (ex * dna.earScale * 0.16 + side * dna.earFlare * 0.0044 * postFlare) * ew;
        dy += ey * dna.earScale * 0.16 * ew;
        dz += ez * dna.earScale * 0.16 * ew;
      }
    }

    out[i * 3] = (x0 + dx) * H;
    out[i * 3 + 1] = (y0 + dy) * H;
    out[i * 3 + 2] = (z0 + dz) * H;
  }

  return out;
}

/**
 * Extracts authoritative ResolvedHeadLandmarks directly from the deformed HeadMesh vertices
 * in Head-bone local space.
 */
function extractHeadLandmarks(
  base: CanonicalHeadBase,
  posWorld: Float32Array,
  normsWorld: Float32Array,
  dna: FacialDNA,
  headWorld: THREE.Vector3,
  H: number
): ResolvedHeadLandmarks {
  const lm = (key: LandmarkKey, fallback: [number, number, number]) =>
    averageLandmark(posWorld, base.landmarks[key], headWorld, fallback, H);

  const canthusInL = lm('canthusInL', [0.013, CANONICAL_EYE_Y, CANONICAL_EYE_Z + 0.006]);
  const canthusOutL = lm('canthusOutL', [0.036, CANONICAL_EYE_Y, CANONICAL_EYE_Z + 0.002]);
  const canthusInR = lm('canthusInR', [-0.013, CANONICAL_EYE_Y, CANONICAL_EYE_Z + 0.006]);
  const canthusOutR = lm('canthusOutR', [-0.036, CANONICAL_EYE_Y, CANONICAL_EYE_Z + 0.002]);

  const sortLidCurve = (indices: number[], inner: THREE.Vector3, outer: THREE.Vector3): THREE.Vector3[] => {
    const dir = outer.clone().sub(inner);
    const len2 = Math.max(1e-8, dir.lengthSq());
    const pts = indices.map((vi) => {
      const p = new THREE.Vector3(posWorld[vi * 3], posWorld[vi * 3 + 1], posWorld[vi * 3 + 2]).sub(headWorld);
      const t = p.clone().sub(inner).dot(dir) / len2;
      return { p, t };
    });
    pts.sort((a, b) => a.t - b.t);
    return pts.map((it) => it.p);
  };

  const upperLidMarginCurveL = sortLidCurve(base.landmarks.upperLidMarginL, canthusInL, canthusOutL);
  const lowerLidMarginCurveL = sortLidCurve(base.landmarks.lowerLidMarginL, canthusInL, canthusOutL);
  const upperLidMarginCurveR = sortLidCurve(base.landmarks.upperLidMarginR, canthusInR, canthusOutR);
  const lowerLidMarginCurveR = sortLidCurve(base.landmarks.lowerLidMarginR, canthusInR, canthusOutR);

  // Derive eyeball socket center & radius seated deeply behind deformed lid margin curves (zero poke-through!)
  const computeSocketCenter = (side: -1 | 1, inPt: THREE.Vector3, outPt: THREE.Vector3, upCurve: THREE.Vector3[], loCurve: THREE.Vector3[]) => {
    const mid = new THREE.Vector3().addVectors(inPt, outPt).multiplyScalar(0.5);
    const upMid = upCurve[Math.floor(upCurve.length * 0.5)] ?? mid;
    const loMid = loCurve[Math.floor(loCurve.length * 0.5)] ?? mid;
    const centerY = (upMid.y + loMid.y) * 0.5;
    const widthSpan = inPt.distanceTo(outPt);
    const eyeR = THREE.MathUtils.clamp(widthSpan * 0.54, CANONICAL_EYE_RADIUS * H * 0.94, CANONICAL_EYE_RADIUS * H * 1.15);
    const rotY = side * 0.20;
    const lidMidZ = (upMid.z + loMid.z) * 0.5;
    const zBack = eyeR * 0.84 * 0.99;
    const center = new THREE.Vector3(
      mid.x - Math.sin(rotY) * zBack * 0.92,
      centerY,
      lidMidZ - Math.cos(rotY) * zBack
    );
    return { center, eyeR, rotY };
  };

  const sockL = computeSocketCenter(1, canthusInL, canthusOutL, upperLidMarginCurveL, lowerLidMarginCurveL);
  const sockR = computeSocketCenter(-1, canthusInR, canthusOutR, upperLidMarginCurveR, lowerLidMarginCurveR);

  const eyeScaleL = new THREE.Vector3(1.12, 0.96 * (1 + dna.eyeHeightRatio * 0.08), 0.84);
  const eyeScaleR = eyeScaleL.clone();

  // Brow splines sampled strictly along deformed brow vertex positions + surface normals
  const extractBrowSpline = (indices: number[], side: -1 | 1) => {
    const pts = indices.map((vi) => {
      const p = new THREE.Vector3(posWorld[vi * 3], posWorld[vi * 3 + 1], posWorld[vi * 3 + 2]).sub(headWorld);
      const n = new THREE.Vector3(normsWorld[vi * 3], normsWorld[vi * 3 + 1], normsWorld[vi * 3 + 2]).normalize();
      return p.addScaledVector(n, 0.00055 * H);
    });
    pts.sort((a, b) => (side === 1 ? a.x - b.x : b.x - a.x));
    return pts;
  };

  const browSplineL = extractBrowSpline(base.landmarks.browPathL, 1);
  const browSplineR = extractBrowSpline(base.landmarks.browPathR, -1);

  const noseTip = lm('noseTip', [0, 0.8945, 0.072]);
  const noseBridgeMid = lm('noseBridgeMid', [0, 0.908, 0.068]);
  const alarL = lm('alarL', [0.009, 0.889, 0.067]);
  const alarR = lm('alarR', [-0.009, 0.889, 0.067]);
  const earMountL = lm('earMountL', [0.0548, 0.9035, -0.0038]);
  const earMountR = lm('earMountR', [-0.0548, 0.9035, -0.0038]);

  const mouthCornerL = lm('mouthCornerL', [0.0175, CANONICAL_MOUTH_Y, 0.059]);
  const mouthCornerR = lm('mouthCornerR', [-0.0175, CANONICAL_MOUTH_Y, 0.059]);
  const lipUpperMid = lm('lipUpperMid', [0, CANONICAL_MOUTH_Y + 0.0044, 0.066]);
  const lipLowerMid = lm('lipLowerMid', [0, CANONICAL_MOUTH_Y - 0.005, 0.066]);

  const oralCenter = new THREE.Vector3(
    (mouthCornerL.x + mouthCornerR.x) * 0.5,
    (mouthCornerL.y + mouthCornerR.y + lipUpperMid.y + lipLowerMid.y) * 0.25,
    Math.min(lipUpperMid.z, lipLowerMid.z) - 0.005 * H
  );
  const mouthSpan = mouthCornerL.distanceTo(mouthCornerR);
  const mouthWidthScale = THREE.MathUtils.clamp(mouthSpan / (0.036 * H), 0.78, 1.28);
  const upperGumAnchor = oralCenter.clone().add(new THREE.Vector3(0, 0.0036 * H, -0.0012 * H));

  const tmjL = lm('tmjL', [0.036, CANONICAL_TMJ_Y, CANONICAL_TMJ_Z]);
  const tmjR = lm('tmjR', [-0.036, CANONICAL_TMJ_Y, CANONICAL_TMJ_Z]);
  const tmjPivot = new THREE.Vector3(
    0,
    (tmjL.y + tmjR.y) * 0.5 + 0.020 * H,
    (tmjL.z + tmjR.z) * 0.5 - 0.016 * H
  );
  // Clamp TMJ pivot comfortably near anatomical condylar axis in Head-local space
  tmjPivot.y = THREE.MathUtils.lerp(CANONICAL_TMJ_Y * H - headWorld.y, tmjPivot.y, 0.45);
  tmjPivot.z = THREE.MathUtils.lerp(CANONICAL_TMJ_Z * H - headWorld.z, tmjPivot.z, 0.45);

  const crownTop = lm('crownTop', [0, 0.999, -0.0024]);

  // Fit deformed scalp ellipsoid & nearest surface sampler for conforming hairstyles
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const scalpCount = base.scalpVertexIndices.length;
  const scalpPts: Array<{ dir: THREE.Vector3; pos: THREE.Vector3; norm: THREE.Vector3; rad: number }> = [];
  for (let s = 0; s < scalpCount; s++) {
    const vi = base.scalpVertexIndices[s];
    const px = posWorld[vi * 3] - headWorld.x;
    const py = posWorld[vi * 3 + 1] - headWorld.y;
    const pz = posWorld[vi * 3 + 2] - headWorld.z;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
    if (pz < minZ) minZ = pz;
    if (pz > maxZ) maxZ = pz;
  }

  const craniumMinY = 0.905 * H - headWorld.y;
  const hairCenter = new THREE.Vector3(
    (minX + maxX) * 0.5,
    THREE.MathUtils.lerp(Math.max(minY, craniumMinY), maxY, 0.34),
    (minZ + maxZ) * 0.5
  );
  const scalpRadii = new THREE.Vector3(
    Math.max(0.04 * H, (maxX - minX) * 0.5),
    Math.max(0.045 * H, (maxY - hairCenter.y) * 0.98),
    Math.max(0.048 * H, (maxZ - minZ) * 0.5)
  );

  for (let s = 0; s < scalpCount; s++) {
    const vi = base.scalpVertexIndices[s];
    const p = new THREE.Vector3(
      posWorld[vi * 3] - headWorld.x,
      posWorld[vi * 3 + 1] - headWorld.y,
      posWorld[vi * 3 + 2] - headWorld.z
    );
    const n = new THREE.Vector3(normsWorld[vi * 3], normsWorld[vi * 3 + 1], normsWorld[vi * 3 + 2]).normalize();
    const diff = p.clone().sub(hairCenter);
    const rad = Math.max(1e-5, diff.length());
    const d = diff.multiplyScalar(1 / rad);
    scalpPts.push({ dir: d, pos: p, norm: n, rad });
  }

  const hairlineCurve = Array.from(base.hairlineLoopIndices).map((vi) =>
    new THREE.Vector3(
      posWorld[vi * 3] - headWorld.x,
      posWorld[vi * 3 + 1] - headWorld.y,
      posWorld[vi * 3 + 2] - headWorld.z
    )
  );

  const scalpSampleSurface = (dirX: number, dirY: number, dirZ: number): ScalpSurfaceSample => {
    const qDir = new THREE.Vector3(dirX, dirY, dirZ).normalize();
    if (scalpPts.length === 0) {
      return {
        point: new THREE.Vector3(
          hairCenter.x + qDir.x * scalpRadii.x,
          hairCenter.y + qDir.y * scalpRadii.y,
          hairCenter.z + qDir.z * scalpRadii.z
        ),
        normal: qDir.clone(),
      };
    }
    // Spherical radial interpolation (never averages chords inward across curved dome triangles!)
    const accumNorm = new THREE.Vector3();
    let rSum = 0;
    let wSum = 0;
    let maxLocalRad = 0;
    let bestDot = -2;
    let bestIdx = 0;
    for (let k = 0; k < scalpPts.length; k++) {
      const sp = scalpPts[k];
      const dot = qDir.dot(sp.dir);
      if (dot > bestDot) {
        bestDot = dot;
        bestIdx = k;
      }
      if (dot > 0.92) {
        const w = Math.pow((dot - 0.92) / 0.08, 2);
        rSum += sp.rad * w;
        accumNorm.addScaledVector(sp.norm, w);
        wSum += w;
        if (sp.rad > maxLocalRad) maxLocalRad = sp.rad;
      }
    }
    if (wSum <= 1e-4) {
      for (let k = 0; k < scalpPts.length; k++) {
        const sp = scalpPts[k];
        const dot = qDir.dot(sp.dir);
        if (dot > 0.78) {
          const w = Math.pow((dot - 0.78) / 0.22, 2);
          rSum += sp.rad * w;
          accumNorm.addScaledVector(sp.norm, w);
          wSum += w;
          if (sp.rad > maxLocalRad) maxLocalRad = sp.rad;
        }
      }
    }
    if (wSum > 1e-4) {
      const rFinal = Math.max(rSum / wSum, maxLocalRad * 0.9985);
      const pt = hairCenter.clone().addScaledVector(qDir, rFinal);
      accumNorm.normalize();
      return { point: pt, normal: accumNorm };
    }
    return {
      point: hairCenter.clone().addScaledVector(qDir, scalpPts[bestIdx].rad),
      normal: scalpPts[bestIdx].norm.clone(),
    };
  };

  return {
    headBoneOrigin: headWorld.clone(),
    scaleH: H,
    eyeSocketCenterL: sockL.center,
    eyeSocketCenterR: sockR.center,
    eyeballRadiusL: sockL.eyeR,
    eyeballRadiusR: sockR.eyeR,
    eyeScaleVecL: eyeScaleL,
    eyeScaleVecR: eyeScaleR,
    eyeForwardL: new THREE.Vector3(Math.sin(sockL.rotY), 0, Math.cos(sockL.rotY)).normalize(),
    eyeForwardR: new THREE.Vector3(Math.sin(sockR.rotY), 0, Math.cos(sockR.rotY)).normalize(),
    eyeRotYL: sockL.rotY,
    eyeRotYR: sockR.rotY,
    upperLidMarginCurveL,
    upperLidMarginCurveR,
    lowerLidMarginCurveL,
    lowerLidMarginCurveR,
    canthusInnerL: canthusInL,
    canthusOuterL: canthusOutL,
    canthusInnerR: canthusInR,
    canthusOuterR: canthusOutR,
    browSplineL,
    browSplineR,
    noseTip,
    noseBridgeMid,
    alarL,
    alarR,
    earMountL,
    earMountR,
    oralCenter,
    mouthCornerL,
    mouthCornerR,
    mouthWidthScale,
    upperGumAnchor,
    tmjPivot,
    crownTop,
    hairCenter,
    scalpRadii,
    hairlineCurve,
    scalpSampleSurface,
  };
}

/**
 * Generates head-local FACS/viseme morph targets directly from the deformed base vertices
 * and resolved landmarks:
 * - Corneal-clearance spherical arc eyelids (zero eyeball poke-through on blink)
 * - Synchronized TMJ jaw + submental glide
 * - Clean neutral-baseline smile/frown/pucker/press/sneer & visemes
 */
function buildHeadExpressionMorphAttributes(
  base: CanonicalHeadBase,
  posWorld: Float32Array,
  landmarks: ResolvedHeadLandmarks,
  headWorld: THREE.Vector3,
  H: number
): THREE.BufferAttribute[] {
  const vCount = base.vertexCount;
  const rCount = base.renderVertexCount;
  const m = base.dnaMasks;
  const baseArrays = HEAD_EXPRESSION_MORPH_NAMES.map(() => new Float32Array(vCount * 3));

  const eyeCenterL = landmarks.eyeSocketCenterL.clone().add(headWorld);
  const eyeCenterR = landmarks.eyeSocketCenterR.clone().add(headWorld);
  const eyeRL = landmarks.eyeballRadiusL;
  const eyeRR = landmarks.eyeballRadiusR;
  const tmjWorld = landmarks.tmjPivot.clone().add(headWorld);
  const oralCenterWorldY = landmarks.oralCenter.y + headWorld.y;
  const mouthY = oralCenterWorldY;

  const projectOrbitalDelta = (
    x: number,
    y: number,
    z: number,
    center: THREE.Vector3,
    eyeR: number,
    rotY: number,
    dY: number,
    dZClear = 0
  ): [number, number, number] => {
    const cosY = Math.cos(rotY);
    const sinY = Math.sin(rotY);
    const vx = x - center.x;
    const vy = y - center.y;
    const vz = z - center.z;
    const lx = vx * cosY - vz * sinY;
    const ly = vy;
    const lz = vx * sinY + vz * cosY;

    // Preserve generous shell clearance around corneal dome as eyelid sweeps vertically
    const r0 = Math.max(eyeR * 1.08, Math.hypot(lx / 1.12, ly / 0.96, lz / 0.84));
    const ny = THREE.MathUtils.clamp((ly + dY) / (r0 * 0.96), -0.94, 0.94);
    const nx = THREE.MathUtils.clamp(lx / (r0 * 1.12), -0.94, 0.94);
    const nz = Math.sqrt(Math.max(0.04, 1 - Math.min(0.95, nx * nx + ny * ny)));
    const theta = Math.acos(THREE.MathUtils.clamp(nz, 0, 1));
    const cornealClear = smoothstep(0.64, 0.0, theta) * 0.145 * eyeR;

    const tlx = nx * r0 * 1.12;
    const tly = ny * r0 * 0.96;
    const tlz = nz * r0 * 0.84 + cornealClear + dZClear;

    const twx = tlx * cosY + tlz * sinY + center.x;
    const twy = tly + center.y;
    const twz = -tlx * sinY + tlz * cosY + center.z;
    return [twx - x, twy - y, twz - z];
  };

  for (let i = 0; i < vCount; i++) {
    const x = posWorld[i * 3];
    const y = posWorld[i * 3 + 1];
    const z = posWorld[i * 3 + 2];
    const free = 1 - m.neck_lock[i];

    // Pre-write rest positions
    for (let mi = 0; mi < HEAD_EXPRESSION_MORPH_NAMES.length; mi++) {
      baseArrays[mi][i * 3] = x;
      baseArrays[mi][i * 3 + 1] = y;
      baseArrays[mi][i * 3 + 2] = z;
    }
    if (free < 0.002) continue;

    const upLidL = m.upper_lid_L[i] * free;
    const loLidL = m.lower_lid_L[i] * free;
    const upLidR = m.upper_lid_R[i] * free;
    const loLidR = m.lower_lid_R[i] * free;
    const browL = m.brow_L[i] * free;
    const browR = m.brow_R[i] * free;
    const glabella = m.glabella[i] * free;
    const cornerL = m.mouth_corner_L[i] * free;
    const cornerR = m.mouth_corner_R[i] * free;
    const upLip = m.upper_lip[i] * free;
    const loLip = m.lower_lip[i] * free;
    const cheekL = m.cheekbone_L[i] * free;
    const cheekR = m.cheekbone_R[i] * free;
    const alarL = m.alar_L[i] * free;
    const alarR = m.alar_R[i] * free;
    const mouthReg = m.mouth_region[i] * free;

    const addDelta = (morphIdx: number, dx: number, dy: number, dz: number) => {
      baseArrays[morphIdx][i * 3] += dx;
      baseArrays[morphIdx][i * 3 + 1] += dy;
      baseArrays[morphIdx][i * 3 + 2] += dz;
    };

    // 0: eyeBlinkLeft & 1: eyeBlinkRight (upper lid wraps over cornea down to lower seal; lower lifts subtly)
    if (upLidL > 0.01 || loLidL > 0.01) {
      const targetDY = upLidL > loLidL ? -0.0066 * H : 0.0024 * H;
      const w = Math.max(upLidL, loLidL);
      const [dx, dy, dz] = projectOrbitalDelta(
        x,
        y,
        z,
        eyeCenterL,
        eyeRL,
        landmarks.eyeRotYL,
        targetDY * w,
        0.0005 * H * upLidL
      );
      addDelta(0, dx * w, dy * w, dz * w);

      // 2: eyeWideLeft
      const [wdx, wdy, wdz] = projectOrbitalDelta(
        x,
        y,
        z,
        eyeCenterL,
        eyeRL,
        landmarks.eyeRotYL,
        (upLidL * 0.0036 - loLidL * 0.001) * H
      );
      addDelta(2, wdx * w, wdy * w, wdz * w);

      // 4: eyeSquintLeft
      const [sdx, sdy, sdz] = projectOrbitalDelta(
        x,
        y,
        z,
        eyeCenterL,
        eyeRL,
        landmarks.eyeRotYL,
        (-upLidL * 0.0018 + loLidL * 0.0032) * H
      );
      addDelta(4, sdx * w, sdy * w, sdz * w);
    }

    if (upLidR > 0.01 || loLidR > 0.01) {
      const targetDY = upLidR > loLidR ? -0.0066 * H : 0.0024 * H;
      const w = Math.max(upLidR, loLidR);
      const [dx, dy, dz] = projectOrbitalDelta(
        x,
        y,
        z,
        eyeCenterR,
        eyeRR,
        landmarks.eyeRotYR,
        targetDY * w,
        0.0005 * H * upLidR
      );
      addDelta(1, dx * w, dy * w, dz * w);

      // 3: eyeWideRight
      const [wdx, wdy, wdz] = projectOrbitalDelta(
        x,
        y,
        z,
        eyeCenterR,
        eyeRR,
        landmarks.eyeRotYR,
        (upLidR * 0.0036 - loLidR * 0.001) * H
      );
      addDelta(3, wdx * w, wdy * w, wdz * w);

      // 5: eyeSquintRight
      const [sdx, sdy, sdz] = projectOrbitalDelta(
        x,
        y,
        z,
        eyeCenterR,
        eyeRR,
        landmarks.eyeRotYR,
        (-upLidR * 0.0018 + loLidR * 0.0032) * H
      );
      addDelta(5, sdx * w, sdy * w, sdz * w);
    }

    // 6..10: Brows
    addDelta(6, -0.0015 * H * browL * smoothstep(0.04, 0.01, x), -0.0042 * H * browL, 0.001 * H * browL);
    addDelta(7, 0.0015 * H * browR * smoothstep(0.04, 0.01, -x), -0.0042 * H * browR, 0.001 * H * browR);
    const innerBrow = (browL + browR + glabella) * smoothstep(0.032 * H, 0.008 * H, Math.abs(x));
    addDelta(8, 0, 0.0048 * H * innerBrow, 0);
    const outerL = browL * smoothstep(0.016 * H, 0.042 * H, x);
    const outerR = browR * smoothstep(0.016 * H, 0.042 * H, -x);
    addDelta(9, 0, 0.0046 * H * outerL, 0);
    addDelta(10, 0, 0.0046 * H * outerR, 0);

    // 11: jawOpen
    const [jdx, jdy, jdz] = computeHeadLocalJawRotationDelta(x, y, z, tmjWorld, oralCenterWorldY, H, 0.24);
    addDelta(11, jdx * free, jdy * free, jdz * free);

    // 12: mouthSmile (warm zygomatic lift, commissure pull & natural upper lip arch separating cleanly from sealed rest)
    const cornerSmileW = cornerL + cornerR;
    const cheekSmileW = cheekL + cheekR;
    const smileUpperEdge =
      mouthReg *
      smoothstep(-0.0002 * H, 0.0014 * H, y - mouthY) *
      (1 - smoothstep(0.004 * H, 0.008 * H, y - mouthY));
    const smileLowerEdge =
      mouthReg *
      smoothstep(-0.0002 * H, 0.0014 * H, mouthY - y) *
      (1 - smoothstep(0.004 * H, 0.008 * H, mouthY - y));
    addDelta(
      12,
      Math.sign(x || 1) * 0.0052 * H * cornerSmileW + Math.sign(x || 1) * 0.0014 * H * cheekSmileW,
      0.0064 * H * cornerSmileW +
        0.0024 * H * cheekSmileW +
        0.0028 * H * Math.max(upLip, smileUpperEdge) -
        0.0020 * H * Math.max(loLip, smileLowerEdge),
      -0.0028 * H * cornerSmileW + 0.0024 * H * cheekSmileW + 0.0006 * H * Math.max(upLip, smileUpperEdge)
    );

    // 13: mouthFrown
    addDelta(
      13,
      -Math.sign(x || 1) * 0.0018 * H * cornerSmileW,
      -0.0046 * H * cornerSmileW - 0.0014 * H * loLip,
      -0.001 * H * cornerSmileW
    );

    // 14: mouthPress
    const relLipY = mouthY - y;
    addDelta(
      14,
      0,
      Math.sign(relLipY) * Math.min(Math.abs(relLipY) * 0.45, 0.0026 * H) * (upLip + loLip),
      -0.0018 * H * (upLip + loLip)
    );

    // 15: mouthStretch
    addDelta(
      15,
      Math.sign(x || 1) * 0.0052 * H * (cornerSmileW + mouthReg * 0.22),
      0,
      -0.0018 * H * cornerSmileW
    );

    // 16..20 & 25..26: Visemes (aa, E, O, PP, SS, I, U)
    const [aaX, aaY, aaZ] = computeHeadLocalJawRotationDelta(x, y, z, tmjWorld, oralCenterWorldY, H, 0.22);
    addDelta(16, aaX * free, aaY * free + 0.0014 * H * upLip, aaZ * free);

    const [eX, eY, eZ] = computeHeadLocalJawRotationDelta(x, y, z, tmjWorld, oralCenterWorldY, H, 0.11);
    addDelta(17, eX * free + Math.sign(x || 1) * 0.0042 * H * cornerSmileW, eY * free + 0.0016 * H * upLip, eZ * free);

    const [oX, oY, oZ] = computeHeadLocalJawRotationDelta(x, y, z, tmjWorld, oralCenterWorldY, H, 0.15);
    addDelta(
      18,
      oX * free - x * 0.22 * mouthReg,
      oY * free + (upLip - loLip) * 0.0012 * H,
      oZ * free + 0.0045 * H * (upLip + loLip)
    );

    addDelta(
      19,
      0,
      Math.sign(relLipY) * Math.min(Math.abs(relLipY) * 0.62, 0.003 * H) * (upLip + loLip),
      -0.002 * H * (upLip + loLip)
    );

    const [ssX, ssY, ssZ] = computeHeadLocalJawRotationDelta(x, y, z, tmjWorld, oralCenterWorldY, H, 0.07);
    addDelta(20, ssX * free + Math.sign(x || 1) * 0.0034 * H * cornerSmileW, ssY * free + 0.0014 * H * upLip, ssZ * free);

    // 21: mouthPucker
    addDelta(
      21,
      -x * 0.26 * mouthReg,
      (upLip - loLip) * 0.0008 * H,
      0.0052 * H * (upLip + loLip)
    );

    // 22 & 23: noseSneerLeft / Right
    addDelta(22, 0.0008 * H * alarL, 0.0030 * H * (alarL + upLip * smoothstep(0, 0.015 * H, x)), 0.0012 * H * alarL);
    addDelta(23, -0.0008 * H * alarR, 0.0030 * H * (alarR + upLip * smoothstep(0, 0.015 * H, -x)), 0.0012 * H * alarR);

    // 24: mouthUpperUp
    addDelta(24, 0, 0.0034 * H * upLip, 0.001 * H * upLip);

    // 25: viseme_I
    const [iX, iY, iZ] = computeHeadLocalJawRotationDelta(x, y, z, tmjWorld, oralCenterWorldY, H, 0.09);
    addDelta(25, iX * free + Math.sign(x || 1) * 0.0046 * H * cornerSmileW, iY * free + 0.0018 * H * upLip, iZ * free);

    // 26: viseme_U
    const [uX, uY, uZ] = computeHeadLocalJawRotationDelta(x, y, z, tmjWorld, oralCenterWorldY, H, 0.12);
    addDelta(uIdxOr26(), uX * free - x * 0.28 * mouthReg, uY * free, uZ * free + 0.0055 * H * (upLip + loLip));

    function uIdxOr26() {
      return 26;
    }
  }

  // Scatter unique topological vertex morph positions into render-indexed BufferAttributes
  return HEAD_EXPRESSION_MORPH_NAMES.map((name, mIdx) => {
    const srcArr = baseArrays[mIdx];
    const renderArr = new Float32Array(rCount * 3);
    for (let ri = 0; ri < rCount; ri++) {
      const bi = base.renderToBaseVertex[ri];
      renderArr[ri * 3] = srcArr[bi * 3];
      renderArr[ri * 3 + 1] = srcArr[bi * 3 + 1];
      renderArr[ri * 3 + 2] = srcArr[bi * 3 + 2];
    }
    const attr = new THREE.Float32BufferAttribute(renderArr, 3);
    attr.name = name;
    return attr;
  });
}

export interface BuiltHeadGeometryResult {
  geometry: THREE.BufferGeometry;
  landmarks: ResolvedHeadLandmarks;
}

/**
 * Builds an identity-baked HeadMesh BufferGeometry with:
 * - Zero runtime identity morphs (FacialDNA baked directly into rest positions & normals)
 * - Unified bridged vertex normals matched identically to BodyMesh across all 48 neck seam vertices
 * - 27 head-local expression & viseme morph targets
 * - Material groups: [0 = HeadSkin exterior, 1 = MouthInterior mucosa/pocket]
 * - ResolvedHeadLandmarks extracted directly from deformed mesh vertices
 */
export function buildProceduralHeadGeometry(
  H: number,
  dna: FacialDNA,
  headWorld: THREE.Vector3,
  bodyNeckSeamNormals?: Float32Array
): BuiltHeadGeometryResult {
  const base = getCanonicalHeadBase();
  const basePosWorld = applyFacialDnaToBasePositions(base, dna, H);
  const baseNormWorld = computeBaseNormals(basePosWorld, base.baseTriangles, base.vertexCount);

  // Overwrite the 48 neck seam vertex normals identically with BodyMesh bridged normals
  if (bodyNeckSeamNormals && bodyNeckSeamNormals.length >= CANONICAL_NECK_SEAM_COUNT * 3) {
    for (let s = 0; s < CANONICAL_NECK_SEAM_COUNT; s++) {
      const bi = base.neckSeamBaseIndices[s];
      baseNormWorld[bi * 3] = bodyNeckSeamNormals[s * 3];
      baseNormWorld[bi * 3 + 1] = bodyNeckSeamNormals[s * 3 + 1];
      baseNormWorld[bi * 3 + 2] = bodyNeckSeamNormals[s * 3 + 2];
    }
  }

  const landmarks = extractHeadLandmarks(base, basePosWorld, baseNormWorld, dna, headWorld, H);
  const morphAttrs = buildHeadExpressionMorphAttributes(base, basePosWorld, landmarks, headWorld, H);

  // Scatter positions & normals into render vertex buffers
  const rCount = base.renderVertexCount;
  const renderPos = new Float32Array(rCount * 3);
  const renderNorm = new Float32Array(rCount * 3);
  for (let ri = 0; ri < rCount; ri++) {
    const bi = base.renderToBaseVertex[ri];
    renderPos[ri * 3] = basePosWorld[bi * 3];
    renderPos[ri * 3 + 1] = basePosWorld[bi * 3 + 1];
    renderPos[ri * 3 + 2] = basePosWorld[bi * 3 + 2];

    renderNorm[ri * 3] = baseNormWorld[bi * 3];
    renderNorm[ri * 3 + 1] = baseNormWorld[bi * 3 + 1];
    renderNorm[ri * 3 + 2] = baseNormWorld[bi * 3 + 2];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(renderPos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(renderNorm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(base.renderUvs, 2));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(base.renderSkinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(base.renderSkinWeights, 4));
  geo.setIndex(new THREE.BufferAttribute(base.indices, 1));

  // Two material groups: 0 = HeadSkin exterior, 1 = MouthInterior cavity/pocket
  geo.clearGroups();
  geo.addGroup(0, base.exteriorIndexCount, 0);
  if (base.indices.length > base.exteriorIndexCount) {
    geo.addGroup(base.exteriorIndexCount, base.indices.length - base.exteriorIndexCount, 1);
  }

  geo.morphAttributes.position = morphAttrs;
  return { geometry: geo, landmarks };
}

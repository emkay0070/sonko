/**
 * Reusable SONKO African Hairstyle System (SCE-02R).
 *
 * Builds lightweight, anatomically fitted African hairstyles attached directly to
 * a character's `Head` bone so hairstyles swap instantaneously at runtime without
 * duplicating body geometry or reloading GLBs.
 *
 * SCE-02R Root-Cause Fitting Fix:
 *   All skull coordinates are derived from direct vertex measurements of
 *   `namukasa_gameplay_src.glb` in `Head`-local space (`HeadTop_End` = 0.1083m):
 *     - LeftEye / RightEye : [±0.0239, 0.0329, +0.0611]
 *     - Brow ridge         : y ≈ 0.055–0.068, z ≈ +0.089, halfW ≈ 0.061
 *     - Upper forehead     : y ≈ 0.080, z ≈ +0.085, halfW ≈ 0.059
 *     - Natural hairline   : y ≈ 0.096–0.102, z ≈ +0.066–0.070, halfW ≈ 0.052
 *     - Crown peak         : y ≈ 0.127, z ≈ +0.004, halfW ≈ 0.037
 *     - Occiput / nape     : y ≈ 0.050 → 0.000, z ≈ -0.070 → -0.056
 *
 *   Every hairstyle uses explicit hairline-to-nape curves and enforces a hard
 *   front face/eye clearance so zero hair vertices enter the face or brow zone.
 */

import * as THREE from 'three';
import { markAsSharedResource } from './modelLoader';

export type SonkoAfricanHairstyleId =
  | 'cornrows'
  | 'afro_puffs'
  | 'braided_ponytail'
  | 'short_afro';

export interface SonkoHairstyleSpec {
  id: SonkoAfricanHairstyleId;
  label: string;
  description: string;
  supportsAccent: boolean;
  targetMaxTris: number;
}

export const SONKO_AFRICAN_HAIRSTYLES: SonkoHairstyleSpec[] = [
  {
    id: 'cornrows',
    label: 'Neat Cornrows',
    description:
      'Sculpted parallel cornrows running cleanly from the upper hairline over the crown to the nape with beaded tips.',
    supportsAccent: true,
    targetMaxTris: 4_200,
  },
  {
    id: 'afro_puffs',
    label: 'Afro Puffs',
    description:
      'Twin organically sculpted high coily puffs gathered cleanly from a cornrow-textured crown with fabric cuffs.',
    supportsAccent: true,
    targetMaxTris: 4_800,
  },
  {
    id: 'braided_ponytail',
    label: 'Braided Ponytail',
    description:
      'Sleek parted crown cornrows gathered high at the back into a flowing beaded braided ponytail.',
    supportsAccent: true,
    targetMaxTris: 4_800,
  },
  {
    id: 'short_afro',
    label: 'Natural Short Afro',
    description:
      'Rounded natural coily crown framed high above the forehead with tapered temples and organic curl texture.',
    supportsAccent: false,
    targetMaxTris: 3_200,
  },
];

export interface SkullFitMetrics {
  /** Center of fitted cranium dome relative to Head bone local space. */
  center: THREE.Vector3;
  rx: number;
  ry: number;
  rz: number;
  /** Scale ratio derived from HeadTop_End distance / 0.1083m reference. */
  scale: number;
}

interface SharedHairTextures {
  coilyBump: THREE.CanvasTexture;
  coilyAlbedo: THREE.CanvasTexture;
  braidBump: THREE.CanvasTexture;
  braidAlbedo: THREE.CanvasTexture;
  scalpPartBump: THREE.CanvasTexture;
}

let cachedHairTextures: SharedHairTextures | null = null;

function createCanvasTextureSafe(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  colorSpace: THREE.ColorSpace
): THREE.CanvasTexture {
  if (typeof document === 'undefined') {
    const tex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    tex.needsUpdate = true;
    markAsSharedResource(tex);
    return tex as unknown as THREE.CanvasTexture;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  markAsSharedResource(tex);
  return tex;
}

function getSharedHairTextures(): SharedHairTextures {
  if (cachedHairTextures) return cachedHairTextures;

  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  // Multi-scale tactile African 4C coil bump map (tileable)
  const coilyBump = createCanvasTextureSafe(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#363636';
      ctx.fillRect(0, 0, w, h);
      // Soft macro curl clumps
      for (let i = 0; i < 240; i++) {
        const cx = hash(i, 1.1) * w;
        const cy = hash(i, 4.7) * h;
        const r = 8 + hash(i, 2.3) * 11;
        const grad = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
        grad.addColorStop(0, 'rgba(215,215,215,0.52)');
        grad.addColorStop(0.6, 'rgba(115,115,115,0.34)');
        grad.addColorStop(1, 'rgba(25,25,25,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fine tight kinky-coil loops
      for (let i = 0; i < 1100; i++) {
        const cx = hash(i, 8.3) * w;
        const cy = hash(i, 3.9) * h;
        const r = 1.6 + hash(i, 6.1) * 3.8;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(245,245,245,0.62)' : 'rgba(175,175,175,0.48)';
        ctx.lineWidth = 1.2 + hash(i, 9.2) * 0.9;
        ctx.beginPath();
        ctx.arc(cx, cy, r, hash(i, 5.1) * Math.PI, hash(i, 5.1) * Math.PI + Math.PI * 1.45);
        ctx.stroke();
      }
    },
    THREE.NoColorSpace
  );
  coilyBump.repeat.set(3.2, 3.2);

  // Subtle tonal depth mask so coils never flatten into a solid plastic silhouette
  const coilyAlbedo = createCanvasTextureSafe(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#B8B0AC';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) {
        const x = hash(i, 2.7) * w;
        const y = hash(i, 5.9) * h;
        const r = 1.8 + hash(i, 4.4) * 5.2;
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(255,248,242,0.22)'
            : i % 3 === 1
              ? 'rgba(42,34,30,0.34)'
              : 'rgba(128,118,112,0.24)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    THREE.SRGBColorSpace
  );
  coilyAlbedo.repeat.set(3.2, 3.2);

  // Crisp woven braid chevron bump map for cornrow & ponytail ridges
  const braidBump = createCanvasTextureSafe(
    128,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#282828';
      ctx.fillRect(0, 0, w, h);
      const rows = 18;
      const stepY = h / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * stepY;
        ctx.strokeStyle = '#ECECEC';
        ctx.lineWidth = stepY * 0.44;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(w * 0.06, y);
        ctx.lineTo(w * 0.56, y + stepY * 0.52);
        ctx.stroke();

        ctx.strokeStyle = '#CFCFCF';
        ctx.beginPath();
        ctx.moveTo(w * 0.94, y + stepY * 0.36);
        ctx.lineTo(w * 0.44, y + stepY * 0.88);
        ctx.stroke();
      }
    },
    THREE.NoColorSpace
  );
  braidBump.repeat.set(1, 2.8);

  const braidAlbedo = createCanvasTextureSafe(
    128,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#8F8782';
      ctx.fillRect(0, 0, w, h);
      const rows = 18;
      const stepY = h / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * stepY;
        ctx.strokeStyle = 'rgba(252,248,242,0.52)';
        ctx.lineWidth = stepY * 0.32;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(w * 0.1, y);
        ctx.lineTo(w * 0.54, y + stepY * 0.48);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(55,46,42,0.52)';
        ctx.lineWidth = stepY * 0.22;
        ctx.beginPath();
        ctx.moveTo(w * 0.9, y + stepY * 0.34);
        ctx.lineTo(w * 0.46, y + stepY * 0.84);
        ctx.stroke();
      }
    },
    THREE.SRGBColorSpace
  );
  braidAlbedo.repeat.set(1, 2.8);

  // Textured parting bump for scalp bases (eliminates smooth helmet look!)
  const scalpPartBump = createCanvasTextureSafe(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#484848';
      ctx.fillRect(0, 0, w, h);
      const strips = 10;
      const sw = w / strips;
      for (let s = 0; s < strips; s++) {
        const x = s * sw;
        // Thin dark scalp part groove
        ctx.fillStyle = '#181818';
        ctx.fillRect(x, 0, sw * 0.16, h);
        // Subtle woven ridge between parts
        const grad = ctx.createLinearGradient(x + sw * 0.16, 0, x + sw, 0);
        grad.addColorStop(0, '#505050');
        grad.addColorStop(0.5, '#DCDCDC');
        grad.addColorStop(1, '#505050');
        ctx.fillStyle = grad;
        ctx.fillRect(x + sw * 0.16, 0, sw * 0.84, h);
      }
      // Fine coil micro-grain over the whole scalp
      for (let i = 0; i < 600; i++) {
        const cx = hash(i, 11.4) * w;
        const cy = hash(i, 17.8) * h;
        const r = 1.2 + hash(i, 21.1) * 2.4;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(20,20,20,0.25)';
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    THREE.NoColorSpace
  );
  scalpPartBump.repeat.set(1.5, 1.5);

  cachedHairTextures = { coilyBump, coilyAlbedo, braidBump, braidAlbedo, scalpPartBump };
  return cachedHairTextures;
}

/**
 * Measured cranial fit metrics derived directly from `namukasa_gameplay_src.glb`
 * Head-local vertices (`HeadTop_End` length ≈ 0.1083m).
 */
export function computeSkullFitMetrics(headBone: THREE.Bone): SkullFitMetrics {
  const headTop = headBone.children.find((c) => /headtop/i.test(c.name));
  const hLen = headTop && headTop.position.length() > 0.01 ? headTop.position.length() : 0.1083;
  const s = hLen / 0.1083;
  return {
    center: new THREE.Vector3(0, 0.056 * s, -0.004 * s),
    rx: 0.0625 * s,
    ry: 0.0725 * s,
    rz: 0.073 * s,
    scale: s,
  };
}

function makeHairMaterial(
  hex: string,
  kind: 'coily' | 'braid' | 'scalp',
  name: string
): THREE.MeshStandardMaterial {
  const tex = getSharedHairTextures();
  if (kind === 'braid') {
    return new THREE.MeshStandardMaterial({
      name,
      color: new THREE.Color(hex),
      map: tex.braidAlbedo,
      bumpMap: tex.braidBump,
      bumpScale: 0.009,
      roughness: 0.84,
      metalness: 0.01,
      envMapIntensity: 0.18,
    });
  }
  if (kind === 'scalp') {
    // Slightly softer matte-satin parting sheen so crown never looks like shiny plastic
    return new THREE.MeshStandardMaterial({
      name,
      color: new THREE.Color(hex),
      map: tex.coilyAlbedo,
      bumpMap: tex.scalpPartBump,
      bumpScale: 0.006,
      roughness: 0.90,
      metalness: 0.0,
      envMapIntensity: 0.13,
    });
  }
  return new THREE.MeshStandardMaterial({
    name,
    color: new THREE.Color(hex),
    map: tex.coilyAlbedo,
    bumpMap: tex.coilyBump,
    bumpScale: 0.011,
    roughness: 0.93,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });
}

/**
 * Measured midline sagittal arc points (y, z, halfW) running cleanly from:
 *   t = 0.00 -> natural high forehead hairline (well above brows & eyes!)
 *   t = 0.35 -> crown peak
 *   t = 0.72 -> rear occiput
 *   t = 1.00 -> nape of neck
 */
const SKULL_PROFILE: Array<{ t: number; y: number; z: number; halfW: number }> = [
  { t: 0.0, y: 0.096, z: 0.066, halfW: 0.051 },
  { t: 0.14, y: 0.115, z: 0.044, halfW: 0.048 },
  { t: 0.30, y: 0.131, z: 0.008, halfW: 0.045 },
  { t: 0.48, y: 0.122, z: -0.038, halfW: 0.052 },
  { t: 0.66, y: 0.093, z: -0.070, halfW: 0.058 },
  { t: 0.84, y: 0.049, z: -0.074, halfW: 0.059 },
  { t: 1.0, y: 0.008, z: -0.060, halfW: 0.050 },
];

function sampleSkullPoint(
  t: number,
  uFrac: number, // -1 (left temple/ear) to +1 (right temple/ear)
  scale: number,
  outwardOffset = 0
): THREE.Vector3 {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  let a = SKULL_PROFILE[0];
  let b = SKULL_PROFILE[SKULL_PROFILE.length - 1];
  for (let i = 0; i < SKULL_PROFILE.length - 1; i++) {
    if (clamped >= SKULL_PROFILE[i].t && clamped <= SKULL_PROFILE[i + 1].t) {
      a = SKULL_PROFILE[i];
      b = SKULL_PROFILE[i + 1];
      break;
    }
  }
  const f = b.t > a.t ? (clamped - a.t) / (b.t - a.t) : 0;
  const baseY = THREE.MathUtils.lerp(a.y, b.y, f);
  const baseZ = THREE.MathUtils.lerp(a.z, b.z, f);
  const halfW = THREE.MathUtils.lerp(a.halfW, b.halfW, f);

  // Taper laterally into a natural rounded cranium cross-section
  const absU = Math.min(1, Math.abs(uFrac));
  const x = uFrac * halfW * 1.04;
  // Sides drop gently near temples/ears while staying strictly above eyes & brows at front!
  const sideDrop = absU * absU * THREE.MathUtils.lerp(0.011, 0.006, clamped);
  const sideCurveBack = absU * absU * THREE.MathUtils.lerp(0.044, -0.016, clamped);

  let y = baseY - sideDrop;
  let z = baseZ - sideCurveBack;

  // Hard safety guard: keep front hairline strictly clear of brow/eye region
  if (z > 0.025) {
    y = Math.max(y, 0.088);
  }

  // Push outward along approximate radial skull normal
  const nx = x * 1.15;
  const ny = (y - 0.056) * 1.0;
  const nz = (z + 0.004) * 1.0;
  const nLen = Math.hypot(nx, ny, nz) || 1;
  return new THREE.Vector3(
    (x + (nx / nLen) * outwardOffset) * scale,
    (y + (ny / nLen) * outwardOffset) * scale,
    (z + (nz / nLen) * outwardOffset) * scale
  );
}

/**
 * Builds a snug, matte, hairline-respecting scalp cap directly from the measured
 * skull profile so front, side, and rear silhouettes never droop over forehead/eyes.
 */
function makeFittedScalpCap(
  fit: SkullFitMetrics,
  mat: THREE.Material,
  segU: number,
  segV: number,
  outward = 0.003
): THREE.Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = -1 + (iu / segU) * 2;
      const p = sampleSkullPoint(t, u, fit.scale, outward);
      // Slight gentle curve at front corners for a soft feminine hairline arc
      if (t < 0.16) {
        const edgeCurve = Math.abs(u) * Math.abs(u);
        p.y += (0.006 * (1 - t / 0.16) * (1 - edgeCurve) - 0.003 * edgeCurve) * fit.scale;
        if (p.z > 0.025 * fit.scale) {
          p.y = Math.max(p.y, 0.088 * fit.scale);
        }
      }
      positions.push(p.x, p.y, p.z);
      uvs.push(iu / segU, t);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'HairScalpCap';
  return mesh;
}

/**
 * Multi-frequency organically displaced natural coil cluster geometry.
 * Never produces smooth billiard-ball spheres.
 */
function makeOrganicCoilMesh(
  radius: number,
  detailU: number,
  detailV: number,
  jitterAmp: number,
  seed: number,
  mat: THREE.Material,
  name: string
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, detailU, detailV);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    // Layered macro + mid + micro curl silhouette modulation
    const macro =
      Math.sin(nx * 6.5 + seed) * Math.cos(ny * 7.2 - seed * 0.6) * 0.42 +
      Math.cos(nz * 6.8 + nx * 5.2 + seed * 1.1) * 0.28;
    const mid =
      Math.sin(nx * 14.0 - nz * 11.0 + seed * 2.1) * 0.22 +
      Math.cos(ny * 15.5 + nx * 10.0 - seed * 1.5) * 0.18;
    const micro = Math.sin((nx + ny + nz) * 23.0 + seed * 3.3) * 0.10;
    const r = radius * (1 + (macro + mid + micro) * jitterAmp);
    pos.setXYZ(i, nx * r, ny * r, nz * r);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  return mesh;
}

/**
 * Builds a sleek cornrow track directly along the measured skull profile:
 * hairline (+Y, +Z) -> crown peak (+Y, 0) -> occiput (-Z) -> nape (-Z, 0).
 * Never wraps across the face!
 */
function makeMeasuredCornrow(
  fit: SkullFitMetrics,
  uFrac: number,
  radius: number,
  tubularSegs: number,
  radialSegs: number,
  mat: THREE.Material,
  tailDrop = 0.0
): THREE.Mesh {
  const s = fit.scale;
  const pts: THREE.Vector3[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Slight inward gather near nape for neat authentic styling
    const uCur = uFrac * (1 - 0.16 * t);
    // Proud of scalp cap so parting grooves catch light cleanly from front & 3/4
    const p = sampleSkullPoint(t, uCur, s, 0.0055);
    if (i === 0) {
      // Taper start softly onto the hairline
      p.y += 0.002 * s;
    }
    pts.push(p);
  }
  if (tailDrop > 0) {
    const last = pts[pts.length - 1];
    pts.push(
      new THREE.Vector3(last.x * 0.94, last.y - tailDrop * 0.52, last.z - tailDrop * 0.16)
    );
    pts.push(
      new THREE.Vector3(last.x * 0.90, last.y - tailDrop, last.z - tailDrop * 0.24)
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'CornrowRidge';
  return mesh;
}

/**
 * Builds a rich multi-lobe organic puff with natural root-to-puff cinch transition.
 */
function buildNaturalPuffGroup(
  side: -1 | 1,
  s: number,
  hairMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  isLod1: boolean
): THREE.Group {
  const group = new THREE.Group();
  group.name = side > 0 ? 'HairPuffL' : 'HairPuffR';

  // Subtle organic asymmetry between Left and Right puffs
  const asymScale = side > 0 ? 1.02 : 0.98;
  const seed = side > 0 ? 1.7 : 5.3;

  // Root gather point nestled tightly into the crown
  const rootPos = new THREE.Vector3(side * 0.036 * s, 0.106 * s, -0.022 * s);
  const puffDir = new THREE.Vector3(side * 0.62, 0.72, -0.32).normalize();
  const puffCenter = rootPos.clone().addScaledVector(puffDir, 0.036 * s);

  // Tapered hair root stem blending seamlessly out of the scalp cap into the cuff
  const stemGeo = new THREE.CylinderGeometry(0.019 * s, 0.032 * s, 0.028 * s, isLod1 ? 8 : 12);
  const stem = new THREE.Mesh(stemGeo, hairMat);
  stem.name = 'HairPuffRoot';
  stem.position.copy(rootPos).addScaledVector(puffDir, 0.010 * s);
  stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), puffDir);
  group.add(stem);

  // Coordinated fabric scrunchie / hair cuff cinching the gathered base
  const cuff = new THREE.Mesh(
    new THREE.TorusGeometry(0.021 * s, 0.0068 * s, 6, isLod1 ? 10 : 14),
    accentMat
  );
  cuff.name = 'HairAccentTie';
  cuff.position.copy(rootPos).addScaledVector(puffDir, 0.019 * s);
  cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), puffDir);
  group.add(cuff);

  // Main organically lumpy coil core
  const core = makeOrganicCoilMesh(
    0.044 * s * asymScale,
    isLod1 ? 14 : 20,
    isLod1 ? 10 : 14,
    0.15,
    seed,
    hairMat,
    'HairPuffCore'
  );
  core.position.copy(puffCenter);
  core.scale.set(1.04, 0.96, 1.02);
  group.add(core);

  // Flanking irregular coil lobes break up the spherical silhouette naturally
  const lobeSpecs: Array<[number, number, number, number]> = isLod1
    ? [
        [0.022, 0.014, 0.006, 0.027],
        [-0.018, 0.016, -0.012, 0.026],
      ]
    : [
        [0.024, 0.014, 0.008, 0.027],
        [-0.020, 0.018, -0.010, 0.026],
        [0.008, -0.014, -0.022, 0.025],
        [-0.006, 0.022, 0.014, 0.024],
      ];

  for (let i = 0; i < lobeSpecs.length; i++) {
    const [lx, ly, lz, lr] = lobeSpecs[i];
    const lobe = makeOrganicCoilMesh(
      lr * s * asymScale,
      isLod1 ? 8 : 11,
      isLod1 ? 6 : 8,
      0.18,
      seed + i * 2.4,
      hairMat,
      'HairPuffLobe'
    );
    lobe.position.set(
      puffCenter.x + lx * side * s,
      puffCenter.y + ly * s,
      puffCenter.z + lz * s
    );
    group.add(lobe);
  }

  return group;
}

function countGroupTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry) return;
    const g = m.geometry;
    tris += Math.round(
      g.index ? g.index.count / 3 : g.attributes.position ? g.attributes.position.count / 3 : 0
    );
  });
  return tris;
}

function buildStyleLOD(
  style: SonkoAfricanHairstyleId,
  fit: SkullFitMetrics,
  hairMat: THREE.MeshStandardMaterial,
  scalpMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  isLod1: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.name = isLod1 ? 'SonkoHairLOD1' : 'SonkoHairLOD0';
  const s = fit.scale;

  if (style === 'cornrows') {
    g.add(makeFittedScalpCap(fit, scalpMat, isLod1 ? 14 : 20, isLod1 ? 9 : 13, 0.002));
    const count = isLod1 ? 7 : 11;
    for (let i = 0; i < count; i++) {
      const u = -0.84 + (i / (count - 1)) * 1.68;
      const tailDrop = (0.028 + (1 - Math.abs(u)) * 0.024) * s;
      const ridge = makeMeasuredCornrow(
        fit,
        u,
        (isLod1 ? 0.0092 : 0.0076) * s,
        isLod1 ? 10 : 16,
        isLod1 ? 5 : 6,
        hairMat,
        tailDrop
      );
      g.add(ridge);

      if (!isLod1 && i % 2 === 1) {
        const nape = sampleSkullPoint(1.0, u * 0.84, s, 0.0055);
        const bead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0072 * s, 0.0068 * s, 0.012 * s, 6),
          accentMat
        );
        bead.name = 'HairAccentBead';
        bead.position.set(
          nape.x * 0.91,
          nape.y - tailDrop * 0.88,
          nape.z - tailDrop * 0.22
        );
        g.add(bead);
      }
    }
  } else if (style === 'afro_puffs') {
    // Parted textured matte scalp base + converging subtle crown braids leading to each puff
    g.add(makeFittedScalpCap(fit, scalpMat, isLod1 ? 14 : 20, isLod1 ? 9 : 12, 0.0025));

    const sideTracks = isLod1 ? 2 : 3;
    for (const side of [-1, 1] as const) {
      const rootPos = new THREE.Vector3(side * 0.036 * s, 0.106 * s, -0.022 * s);
      for (let k = 0; k < sideTracks; k++) {
        const u = side * (0.22 + (k / Math.max(1, sideTracks - 1)) * 0.62);
        const front = sampleSkullPoint(0.04, u, s, 0.0055);
        const mid = sampleSkullPoint(0.24, u * 0.78, s, 0.005);
        const ridgeGeo = new THREE.TubeGeometry(
          new THREE.CatmullRomCurve3([front, mid, rootPos]),
          isLod1 ? 6 : 9,
          0.0058 * s,
          5,
          false
        );
        const ridge = new THREE.Mesh(ridgeGeo, hairMat);
        ridge.name = 'PuffCrownRidge';
        g.add(ridge);
      }
      g.add(buildNaturalPuffGroup(side, s, hairMat, accentMat, isLod1));
    }
  } else if (style === 'braided_ponytail') {
    g.add(makeFittedScalpCap(fit, scalpMat, isLod1 ? 14 : 20, isLod1 ? 9 : 12, 0.002));

    // Proud crown cornrows converging cleanly from upper forehead hairline into high-back knot
    const crownCount = isLod1 ? 6 : 10;
    const knot = new THREE.Vector3(0, 0.094 * s, -0.072 * s);
    for (let i = 0; i < crownCount; i++) {
      const u = -0.82 + (i / (crownCount - 1)) * 1.64;
      const start = sampleSkullPoint(0.0, u, s, 0.006);
      const mid1 = sampleSkullPoint(0.24, u * 0.85, s, 0.0062);
      const mid2 = sampleSkullPoint(0.48, u * 0.56, s, 0.0058);
      const geo = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([start, mid1, mid2, knot]),
        isLod1 ? 9 : 13,
        (isLod1 ? 0.0088 : 0.0072) * s,
        isLod1 ? 5 : 6,
        false
      );
      const ridge = new THREE.Mesh(geo, hairMat);
      ridge.name = 'CrownCornrow';
      g.add(ridge);
    }

    // Ponytail accent tie / cuff
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.019 * s, 0.0072 * s, 6, isLod1 ? 10 : 14),
      accentMat
    );
    band.name = 'HairAccentBand';
    band.position.copy(knot);
    band.rotation.x = 0.62;
    g.add(band);

    // Flowing curved ponytail braids + accent beads behind back
    const tailCount = isLod1 ? 3 : 5;
    for (let i = 0; i < tailCount; i++) {
      const spread = -1 + (i / (tailCount - 1)) * 2;
      const tailCurve = new THREE.CatmullRomCurve3([
        knot.clone().add(new THREE.Vector3(spread * 0.011 * s, 0, -0.004 * s)),
        knot.clone().add(new THREE.Vector3(spread * 0.022 * s, -0.036 * s, -0.038 * s)),
        knot.clone().add(new THREE.Vector3(spread * 0.028 * s, -0.104 * s, -0.052 * s)),
        knot.clone().add(new THREE.Vector3(spread * 0.024 * s, -0.156 * s, -0.044 * s)),
      ]);
      const geo = new THREE.TubeGeometry(
        tailCurve,
        isLod1 ? 8 : 12,
        (isLod1 ? 0.010 : 0.0088) * s,
        isLod1 ? 5 : 6,
        false
      );
      const braid = new THREE.Mesh(geo, hairMat);
      braid.name = 'PonytailBraid';
      g.add(braid);

      if (!isLod1) {
        const tipPt = tailCurve.getPoint(0.92);
        const bead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0095 * s, 0.009 * s, 0.014 * s, 7),
          accentMat
        );
        bead.name = 'HairAccentBead';
        bead.position.copy(tipPt);
        g.add(bead);
      }
    }
  } else {
    // short_afro: natural high-framed coily crown strictly clear of forehead, brows, & eyes!
    g.add(makeFittedScalpCap(fit, scalpMat, isLod1 ? 12 : 16, isLod1 ? 8 : 10, 0.002));

    const crown = makeOrganicCoilMesh(
      0.068 * s,
      isLod1 ? 16 : 24,
      isLod1 ? 12 : 16,
      0.11,
      2.3,
      hairMat,
      'ShortAfroCrown'
    );
    // Explicitly enforce tapered front face clearance inside the short afro mesh
    const pos = crown.geometry.attributes.position as THREE.BufferAttribute;
    const crownCx = 0;
    const crownCy = 0.088 * s;
    const crownCz = -0.018 * s;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) * 1.04 + crownCx;
      let y = pos.getY(i) * 0.90 + crownCy;
      let z = pos.getZ(i) * 1.05 + crownCz;
      // Carve a crisp natural forehead/brow frame on the +Z front side
      if (z > 0.025 * s && y < 0.090 * s) {
        y = 0.090 * s + (y - 0.090 * s) * 0.0;
        z = Math.min(z, 0.046 * s);
      }
      // Trim below ear/nape cleanly
      if (y < 0.012 * s) {
        y = 0.012 * s;
      }
      pos.setXYZ(i, x, y, z);
    }
    crown.geometry.computeVertexNormals();
    g.add(crown);

    // Subtle organic top volume lobes for authentic short-afro texture silhouette
    const puffs: Array<[number, number, number, number]> = isLod1
      ? [
          [0, 0.132, -0.012, 0.032],
        ]
      : [
          [0, 0.132, -0.010, 0.032],
          [0.038, 0.118, -0.020, 0.028],
          [-0.038, 0.118, -0.020, 0.028],
        ];
    for (let i = 0; i < puffs.length; i++) {
      const [px, py, pz, pr] = puffs[i];
      const tuft = makeOrganicCoilMesh(
        pr * s,
        isLod1 ? 8 : 11,
        isLod1 ? 6 : 8,
        0.16,
        3.1 + i * 1.9,
        hairMat,
        'ShortAfroTuft'
      );
      tuft.position.set(px * s, py * s, pz * s);
      g.add(tuft);
    }
  }

  g.userData.hairTriangles = countGroupTriangles(g);
  return g;
}

export interface AttachedSonkoHair {
  container: THREE.Group;
  style: SonkoAfricanHairstyleId;
  lod0: THREE.Group;
  lod1: THREE.Group;
  hairMat: THREE.MeshStandardMaterial;
  scalpMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  lod0Triangles: number;
  lod1Triangles: number;
  activeLod: 0 | 1;
}

/**
 * Attaches an African hairstyle conforming to the character's `Head` bone.
 * Automatically removes any prior `SonkoAfricanHairContainer` safely.
 */
export function attachSonkoHairstyle(
  headBone: THREE.Bone,
  style: SonkoAfricanHairstyleId,
  options?: { hairHex?: string; accentHex?: string; castShadow?: boolean }
): AttachedSonkoHair {
  const existing = headBone.getObjectByName('SonkoAfricanHairContainer');
  if (existing) {
    disposeSonkoHair(existing);
  }

  const hairHex = options?.hairHex || '#1A1412';
  const accentHex = options?.accentHex || '#EAB308';
  const fit = computeSkullFitMetrics(headBone);

  const kind: 'coily' | 'braid' =
    style === 'cornrows' || style === 'braided_ponytail' ? 'braid' : 'coily';
  const hairMat = makeHairMaterial(hairHex, kind, 'SonkoHair');
  const scalpMat = makeHairMaterial(
    hairHex,
    style === 'short_afro' ? 'coily' : 'scalp',
    'SonkoHairScalp'
  );
  const accentMat = new THREE.MeshStandardMaterial({
    name: 'SonkoHairAccent',
    color: new THREE.Color(accentHex),
    roughness: 0.56,
    metalness: 0.06,
  });

  const container = new THREE.Group();
  container.name = 'SonkoAfricanHairContainer';
  container.userData.style = style;

  const lod0 = buildStyleLOD(style, fit, hairMat, scalpMat, accentMat, false);
  const lod1 = buildStyleLOD(style, fit, hairMat, scalpMat, accentMat, true);
  lod1.visible = false;

  const castShadow = Boolean(options?.castShadow);
  for (const grp of [lod0, lod1]) {
    grp.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = true;
      }
    });
  }

  container.add(lod0);
  container.add(lod1);
  headBone.add(container);

  return {
    container,
    style,
    lod0,
    lod1,
    hairMat,
    scalpMat,
    accentMat,
    lod0Triangles: lod0.userData.hairTriangles as number,
    lod1Triangles: lod1.userData.hairTriangles as number,
    activeLod: 0,
  };
}

export function setSonkoHairLOD(hair: AttachedSonkoHair, tier: 0 | 1): void {
  if (hair.activeLod === tier) return;
  hair.activeLod = tier;
  hair.lod0.visible = tier === 0;
  hair.lod1.visible = tier === 1;
}

export function updateSonkoHairColors(
  hair: AttachedSonkoHair,
  hairHex?: string,
  accentHex?: string
): void {
  if (hairHex) {
    hair.hairMat.color.set(hairHex);
    hair.scalpMat.color.set(hairHex);
  }
  if (accentHex) {
    hair.accentMat.color.set(accentHex);
  }
}

export function disposeSonkoHair(root: THREE.Object3D | null | undefined): void {
  if (!root) return;
  if (root.parent) {
    root.parent.remove(root);
  }
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.geometry) geos.add(mesh.geometry);
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of list) {
      if (m) mats.add(m);
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}

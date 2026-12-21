/**
 * Reusable SONKO African Hairstyle System (SCE-02).
 *
 * Builds lightweight, scalp-conforming African hairstyles attached cleanly to a
 * character's `Head` bone so hairstyles can be swapped instantaneously at runtime
 * without duplicating character body geometry or reloading GLBs.
 *
 * All hairstyles ship with true geometric LOD0 (hero/studio) and LOD1 (courtyard)
 * tiers, stay well under the <= 8,000 triangle gameplay budget, and share cached
 * procedural braid/coily canvas textures marked `__sharedCacheResource`.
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
    description: 'Sculpted parallel cornrow ridges conforming from hairline to nape with textured braid relief.',
    supportsAccent: true,
    targetMaxTris: 3_600,
  },
  {
    id: 'afro_puffs',
    label: 'Afro Puffs',
    description: 'Twin sculpted high natural coily puffs over a sleek hairline base with coordinated hair ties.',
    supportsAccent: true,
    targetMaxTris: 4_000,
  },
  {
    id: 'braided_ponytail',
    label: 'Braided Ponytail',
    description: 'Swept cornrow crown gathered into a beaded flowing braided ponytail.',
    supportsAccent: true,
    targetMaxTris: 4_400,
  },
  {
    id: 'short_afro',
    label: 'Natural Short Afro',
    description: 'Rounded textured short afro crown with tapered temples and organic curl silhouette.',
    supportsAccent: false,
    targetMaxTris: 2_800,
  },
];

export interface SkullFitMetrics {
  /** Center of upper cranium relative to Head bone local space (in Ara pre-scale units or auto-derived). */
  center: THREE.Vector3;
  rx: number;
  ry: number;
  rz: number;
}

interface SharedHairTextures {
  coilyBump: THREE.CanvasTexture;
  coilyAlbedoMask: THREE.CanvasTexture;
  braidBump: THREE.CanvasTexture;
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

  // Deterministic pseudo-random helper for consistent natural coil texture
  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  const coilyBump = createCanvasTextureSafe(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#505050';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 650; i++) {
        const cx = hash(i, 1.3) * w;
        const cy = hash(i, 7.9) * h;
        const r = 3 + hash(i, 3.7) * 6;
        const grad = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, r);
        grad.addColorStop(0, 'rgba(245,245,245,0.68)');
        grad.addColorStop(0.55, 'rgba(130,130,130,0.45)');
        grad.addColorStop(1, 'rgba(28,28,28,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    THREE.NoColorSpace
  );
  coilyBump.repeat.set(3, 3);

  const coilyAlbedoMask = createCanvasTextureSafe(
    128,
    128,
    (ctx, w, h) => {
      ctx.fillStyle = '#D8D2CE';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 280; i++) {
        const x = hash(i, 2.1) * w;
        const y = hash(i, 5.5) * h;
        const r = 2 + hash(i, 4.2) * 5;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,245,0.22)' : 'rgba(65,55,50,0.28)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    THREE.SRGBColorSpace
  );
  coilyAlbedoMask.repeat.set(3, 3);

  const braidBump = createCanvasTextureSafe(
    128,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#404040';
      ctx.fillRect(0, 0, w, h);
      const rows = 14;
      const stepY = h / rows;
      for (let r = 0; r < rows; r++) {
        const y = r * stepY;
        ctx.strokeStyle = '#E8E8E8';
        ctx.lineWidth = stepY * 0.46;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(w * 0.08, y);
        ctx.lineTo(w * 0.56, y + stepY * 0.52);
        ctx.stroke();

        ctx.strokeStyle = '#C8C8C8';
        ctx.beginPath();
        ctx.moveTo(w * 0.92, y + stepY * 0.36);
        ctx.lineTo(w * 0.44, y + stepY * 0.88);
        ctx.stroke();
      }
    },
    THREE.NoColorSpace
  );
  braidBump.repeat.set(1, 2.4);

  cachedHairTextures = { coilyBump, coilyAlbedoMask, braidBump };
  return cachedHairTextures;
}

/**
 * Estimates crisp skull ellipsoid metrics directly from the `Head` and `HeadTop_End`
 * bone local space so hairstyles fit snugly with zero floating across scales.
 */
export function computeSkullFitMetrics(headBone: THREE.Bone): SkullFitMetrics {
  const headTop = headBone.children.find(
    (c) => /headtop/i.test(c.name)
  ) as THREE.Object3D | undefined;
  const hLen = headTop && headTop.position.length() > 0.01 ? headTop.position.length() : 0.108;

  // Derived from Ara young_african_female head-weighted mesh measurements:
  //   width = 0.1588m (rx ~0.079), height = 0.165m (ry ~0.082), depth = 0.194m (rz ~0.092)
  //   relative to HeadTop_End distance ~0.1082m
  const s = hLen / 0.1082;
  return {
    center: new THREE.Vector3(0, 0.068 * s, 0.016 * s),
    rx: 0.081 * s,
    ry: 0.086 * s,
    rz: 0.095 * s,
  };
}

function makeHairMaterial(hex: string, kind: 'coily' | 'braid', name: string): THREE.MeshStandardMaterial {
  const tex = getSharedHairTextures();
  const mat = new THREE.MeshStandardMaterial({
    name,
    color: new THREE.Color(hex),
    map: tex.coilyAlbedoMask,
    bumpMap: kind === 'braid' ? tex.braidBump : tex.coilyBump,
    bumpScale: kind === 'braid' ? 0.0085 : 0.0065,
    roughness: kind === 'braid' ? 0.72 : 0.88,
    metalness: 0.02,
    envMapIntensity: 0.24,
  });
  return mat;
}

function makeScalpCap(fit: SkullFitMetrics, mat: THREE.Material, segU: number, segV: number): THREE.Mesh {
  // Upper-rear cranial dome trimmed cleanly above eyes, ears, and brows
  const geo = new THREE.SphereGeometry(1, segU, segV, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    // Taper gently at the hairline front (positive Z) so forehead stays open and natural
    if (z > 0.2 && y < 0.55) {
      y += z * 0.22;
      z *= 0.94;
    }
    // Slight occipital fullness at the back of the skull
    if (z < -0.15) {
      z *= 1.06;
    }
    pos.setXYZ(i, x * fit.rx * 1.01, y * fit.ry * 1.01, z * fit.rz * 1.01);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'HairScalpCap';
  mesh.position.copy(fit.center);
  mesh.rotation.x = -0.16;
  return mesh;
}

function makeSculptedCoilBall(
  radius: number,
  detail: number,
  jitterAmp: number,
  seed: number,
  mat: THREE.Material,
  name: string
): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, detail, Math.max(8, Math.round(detail * 0.75)));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    // Soft organic natural-hair silhouette variation (never smooth billiard balls!)
    const lump =
      Math.sin(nx * 9.0 + seed) * Math.cos(ny * 10.5 - seed * 0.7) * 0.55 +
      Math.sin(nz * 13.0 + nx * 6.0 + seed * 1.3) * 0.35 +
      Math.cos(ny * 16.0 + nz * 8.0) * 0.15;
    const r = radius * (1 + lump * jitterAmp);
    pos.setXYZ(i, nx * r, ny * r, nz * r);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  return mesh;
}

function makeCornrowTrack(
  fit: SkullFitMetrics,
  uFrac: number, // -1 (left ear) to +1 (right ear)
  radius: number,
  tubularSegs: number,
  radialSegs: number,
  mat: THREE.Material,
  tailDrop = 0.0
): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  const steps = 9;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = front hairline, 1 = nape
    const phi = THREE.MathUtils.lerp(0.68, -1.08, t); // elevation around skull
    const lat = uFrac * (1 - 0.12 * t) * Math.cos(phi * 0.42);
    const x = Math.sin(lat * 1.12) * fit.rx * 1.045;
    const y = Math.sin(phi * 1.12) * fit.ry * 1.055;
    const z = Math.cos(phi * 1.16) * Math.cos(lat * 0.85) * fit.rz * (t < 0.2 ? 0.96 : 1.06);
    const pt = new THREE.Vector3(x, y, z).add(fit.center);
    // Curve the last point smoothly past the nape when tailDrop > 0
    if (i === steps && tailDrop > 0) {
      pt.y -= tailDrop;
      pt.z -= tailDrop * 0.38;
    }
    pts.push(pt);
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, radialSegs, false);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'CornrowRidge';
  return mesh;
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
  const s = fit.rx / 0.081;

  if (style === 'cornrows') {
    g.add(makeScalpCap(fit, scalpMat, isLod1 ? 14 : 20, isLod1 ? 8 : 12));
    const count = isLod1 ? 7 : 11;
    for (let i = 0; i < count; i++) {
      const u = -0.82 + (i / (count - 1)) * 1.64;
      const ridge = makeCornrowTrack(
        fit,
        u,
        (isLod1 ? 0.0115 : 0.0098) * s,
        isLod1 ? 10 : 16,
        isLod1 ? 5 : 6,
        hairMat,
        (0.032 + (1 - Math.abs(u)) * 0.022) * s
      );
      g.add(ridge);
      // Small accent cuffs on alternating nape tips
      if (!isLod1 && i % 2 === 1) {
        const bead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.009 * s, 0.009 * s, 0.014 * s, 6),
          accentMat
        );
        bead.name = 'HairAccentBead';
        const tipX = Math.sin(u * 0.92) * fit.rx * 0.85;
        bead.position.set(
          fit.center.x + tipX,
          fit.center.y - (0.095 + (1 - Math.abs(u)) * 0.02) * s,
          fit.center.z - 0.082 * s
        );
        g.add(bead);
      }
    }
  } else if (style === 'afro_puffs') {
    g.add(makeScalpCap(fit, scalpMat, isLod1 ? 14 : 22, isLod1 ? 9 : 12));
    const seg = isLod1 ? 12 : 20;
    const puffR = 0.056 * s;
    const puffL = makeSculptedCoilBall(puffR, seg, 0.11, 1.4, hairMat, 'HairPuffL');
    puffL.position.set(fit.center.x + 0.072 * s, fit.center.y + 0.074 * s, fit.center.z - 0.018 * s);
    puffL.scale.set(0.95, 1.04, 0.96);
    g.add(puffL);

    const puffRMesh = makeSculptedCoilBall(puffR, seg, 0.11, 4.7, hairMat, 'HairPuffR');
    puffRMesh.position.set(fit.center.x - 0.072 * s, fit.center.y + 0.074 * s, fit.center.z - 0.018 * s);
    puffRMesh.scale.set(0.95, 1.04, 0.96);
    g.add(puffRMesh);

    // Neat scrunchies / hair ties cinching each puff base
    for (const side of [-1, 1]) {
      const tie = new THREE.Mesh(
        new THREE.TorusGeometry(0.026 * s, 0.0085 * s, 6, isLod1 ? 10 : 14),
        accentMat
      );
      tie.name = 'HairAccentTie';
      tie.position.set(
        fit.center.x + side * 0.056 * s,
        fit.center.y + 0.052 * s,
        fit.center.z - 0.016 * s
      );
      tie.rotation.y = Math.PI / 2;
      tie.rotation.x = side * 0.68;
      g.add(tie);
    }
  } else if (style === 'braided_ponytail') {
    g.add(makeScalpCap(fit, scalpMat, isLod1 ? 14 : 20, isLod1 ? 8 : 12));
    // Swept crown cornrows converging toward high-back ponytail tie
    const crownCount = isLod1 ? 5 : 9;
    const knot = new THREE.Vector3(
      fit.center.x,
      fit.center.y + 0.036 * s,
      fit.center.z - fit.rz * 0.98
    );
    for (let i = 0; i < crownCount; i++) {
      const u = -0.78 + (i / (crownCount - 1)) * 1.56;
      const start = new THREE.Vector3(
        fit.center.x + Math.sin(u * 1.05) * fit.rx * 0.88,
        fit.center.y + (0.048 - Math.abs(u) * 0.014) * s,
        fit.center.z + Math.cos(u * 0.85) * fit.rz * 0.68
      );
      const mid = new THREE.Vector3(
        fit.center.x + Math.sin(u * 0.9) * fit.rx * 0.72,
        fit.center.y + fit.ry * 1.02 - Math.abs(u) * 0.018 * s,
        fit.center.z - 0.008 * s
      );
      const geo = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([start, mid, knot]),
        isLod1 ? 8 : 12,
        (isLod1 ? 0.011 : 0.009) * s,
        isLod1 ? 5 : 6,
        false
      );
      const ridge = new THREE.Mesh(geo, hairMat);
      ridge.name = 'CrownCornrow';
      g.add(ridge);
    }

    // Ponytail accent band
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.024 * s, 0.009 * s, 6, isLod1 ? 10 : 14),
      accentMat
    );
    band.name = 'HairAccentBand';
    band.position.copy(knot);
    band.rotation.x = 0.55;
    g.add(band);

    // Flowing curved ponytail braids + wooden beads
    const tailCount = isLod1 ? 3 : 5;
    for (let i = 0; i < tailCount; i++) {
      const spread = -1 + (i / (tailCount - 1)) * 2;
      const tailCurve = new THREE.CatmullRomCurve3([
        knot.clone().add(new THREE.Vector3(spread * 0.014 * s, 0, -0.004 * s)),
        knot.clone().add(new THREE.Vector3(spread * 0.028 * s, -0.042 * s, -0.046 * s)),
        knot.clone().add(new THREE.Vector3(spread * 0.036 * s, -0.118 * s, -0.064 * s)),
        knot.clone().add(new THREE.Vector3(spread * 0.032 * s, -0.175 * s, -0.056 * s)),
      ]);
      const geo = new THREE.TubeGeometry(
        tailCurve,
        isLod1 ? 8 : 12,
        (isLod1 ? 0.012 : 0.0105) * s,
        isLod1 ? 5 : 6,
        false
      );
      const braid = new THREE.Mesh(geo, hairMat);
      braid.name = 'PonytailBraid';
      g.add(braid);

      if (!isLod1) {
        const tipPt = tailCurve.getPoint(0.92);
        const bead = new THREE.Mesh(
          new THREE.CylinderGeometry(0.012 * s, 0.011 * s, 0.017 * s, 7),
          accentMat
        );
        bead.name = 'HairAccentBead';
        bead.position.copy(tipPt);
        g.add(bead);
      }
    }
  } else {
    // short_afro: natural rounded textured coily crown
    const crown = makeSculptedCoilBall(
      fit.rx * 1.18,
      isLod1 ? 16 : 26,
      0.085,
      2.2,
      hairMat,
      'ShortAfroCrown'
    );
    crown.position.set(fit.center.x, fit.center.y + 0.024 * s, fit.center.z - 0.008 * s);
    crown.scale.set(1.01, 0.94, 1.06);
    g.add(crown);
    g.add(makeScalpCap(fit, scalpMat, isLod1 ? 12 : 18, isLod1 ? 8 : 10));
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
  const scalpMat = makeHairMaterial(hairHex, 'coily', 'SonkoHairScalp');
  const accentMat = new THREE.MeshStandardMaterial({
    name: 'SonkoHairAccent',
    color: new THREE.Color(accentHex),
    roughness: 0.52,
    metalness: 0.08,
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

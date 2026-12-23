/**
 * Next-Generation Living Ugandan Village Environment (WEF — BAF-03 Foundation).
 *
 * Extends the accepted BAF-03 Ugandan Village Compound directly into a rich,
 * seamless, interconnected living village without altering or degrading the
 * BAF-03 Zone 0 nucleus.
 *
 * Key engineering guarantees:
 *   - Zone 0 placements match `BAF03_COMPOUND_PLACEMENTS` 1:1 (including +0.30m
 *     veranda deck offsets for bench & ensuwa clay pot, open East gate corridor,
 *     and unobstructed SONKO court at `(0.4, -0.2)`).
 *   - Single seamless radial terrain (`r = 0..195m`) blends the exact BAF-03
 *     swept red-murram courtyard (with `showCourtGuide: false` so live
 *     `SonkoCourt3D` stays clean) directly into curved compacted laterite
 *     footpaths, leveled neighbor yard pads, lush olive-emerald Ugandan grass
 *     verges, and rolling Buganda hills — zero 28m square seam, zero clashing
 *     legacy road ribbons or mismatched distant mountains.
 *   - Zone 1–3 assets come exclusively from our BAF-03-quality Blender Python
 *     pipeline (`public/assets/worlds/kampala_compound/*.glb`, WebP + Meshopt,
 *     LOD0/LOD1/LOD2).
 *   - Far hillside canopy trees & lusuku groves use shared-geometry
 *     `InstancedMesh` (`lod2`, `castShadow = false`) for rich cinematic depth
 *     at minimal draw calls across all graphics tiers.
 *   - Strict async race-cancellation (`disposed` flag) and full disposal of all
 *     non-shared geometries, materials, and textures.
 */

import * as THREE from 'three';
import {
  DEFAULT_COURT_TRANSFORM,
  LocationRenderContext,
  MountedLocationInstance,
} from './locationDefinition';
import {
  Loaded3DModel,
  isSharedResource,
  load3DModelFromUrl,
} from './modelLoader';
import { groundHeightAt } from './terrain';
import {
  DEFAULT_BAF03_LEAF_ANCHORS,
  buildSharedCurledLeafGeometry,
  createDeterministicMulberry32,
  generateSharedFallenLeafPlacements,
  generateSharedLateritePebblePlacements,
  generateSharedMurramCanvasTextures,
} from './sharedMurramSurface';
import { terrainFbm2D } from './environmentFoundation';

// ---------------------------------------------------------------------------
// Shared Village Layout Constants (exported so locationAdapters colliders stay 1:1)
// ---------------------------------------------------------------------------

export interface VillageYardPad {
  id: string;
  x: number;
  z: number;
  flatRadius: number;
  blendRadius: number;
  rotY: number;
}

export const VILLAGE_YARD_PADS: readonly VillageYardPad[] = [
  { id: 'plaza_kiosk_borehole', x: 15.6, z: 1.6, flatRadius: 5.4, blendRadius: 10.6, rotY: 0 },
  { id: 'chicken_coop', x: 12.2, z: -4.8, flatRadius: 3.1, blendRadius: 6.4, rotY: -1.0 },
  { id: 'homestead_b', x: 27.5, z: 4.5, flatRadius: 5.8, blendRadius: 12.0, rotY: -2.6 },
  { id: 'homestead_c', x: 21.0, z: -18.5, flatRadius: 6.0, blendRadius: 12.2, rotY: 2.15 },
  { id: 'homestead_d', x: -24.5, z: -3.5, flatRadius: 5.8, blendRadius: 12.0, rotY: 0.14 },
  { id: 'homestead_e', x: -16.5, z: -23.0, flatRadius: 5.8, blendRadius: 12.0, rotY: 0.92 },
  { id: 'homestead_f', x: 12.5, z: 22.0, flatRadius: 5.6, blendRadius: 11.8, rotY: -1.4 },
];

export const VILLAGE_LANDMARK_COORDS = {
  tradingKiosk: { x: 16.9, z: -1.2, rotY: -2.62 },
  borehole: { x: 13.7, z: 3.6, rotY: 1.85 },
  chickenCoop: { x: 12.0, z: -4.8, rotY: -1.08 },
  homesteadB: { x: 27.5, z: 4.5, rotY: -2.6 },
  homesteadC: { x: 21.0, z: -18.5, rotY: 2.15 },
  homesteadD: { x: -24.5, z: -3.5, rotY: 0.14 },
  homesteadE: { x: -16.5, z: -23.0, rotY: 0.92 },
  homesteadF: { x: 12.5, z: 22.0, rotY: -1.4 },
} as const;

// Path segment polylines (shared by height grading and GLSL murram road shading)
const VILLAGE_PATH_POLYLINES: readonly (readonly [number, number][])[] = [
  // Main village lane: East gate -> Kiosk Plaza -> Homestead B -> East hill ridge
  [
    [8.2, 0.2],
    [13.4, 0.6],
    [18.8, 1.8],
    [25.2, 2.2],
    [34.0, 4.0],
    [48.0, 1.5],
    [68.0, -4.0],
  ],
  // North branch: Plaza -> Coop lane -> Homestead C -> North hill
  [
    [14.2, 0.5],
    [15.2, -5.8],
    [17.8, -12.6],
    [20.2, -16.8],
    [26.0, -28.0],
  ],
  // South branch: Plaza -> Borehole -> Homestead F -> South valley
  [
    [14.6, 1.2],
    [14.0, 7.6],
    [13.0, 15.2],
    [12.2, 20.5],
    [10.0, 34.0],
  ],
  // West arc: South gate path -> around Zone 0 -> Homestead D
  [
    [11.0, 10.2],
    [2.0, 13.0],
    [-9.5, 11.2],
    [-17.2, 5.2],
    [-21.2, -1.8],
  ],
  // North-West connector: Homestead D -> Homestead E -> North lane
  [
    [-21.5, -6.2],
    [-19.5, -14.8],
    [-15.2, -20.5],
    [-4.0, -18.5],
    [11.2, -13.0],
    [16.8, -12.6],
  ],
];

// ---------------------------------------------------------------------------
// Deterministic Seamless Living Village Heightfield
// ---------------------------------------------------------------------------

function smooth01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

function minVillagePathDist(x: number, z: number): number {
  let best = 9999;
  for (let p = 0; p < VILLAGE_PATH_POLYLINES.length; p++) {
    const poly = VILLAGE_PATH_POLYLINES[p];
    for (let i = 0; i < poly.length - 1; i++) {
      const d = distToSegment(x, z, poly[i][0], poly[i][1], poly[i + 1][0], poly[i + 1][1]);
      if (d < best) best = d;
    }
  }
  return best;
}

function computeVillageHillRaw(x: number, z: number): number {
  const nx = x / 8.5;
  const nz = z / 9.5;
  const radial = Math.sqrt(nx * nx + nz * nz);
  if (radial <= 1.12) return 0;

  const beyond = Math.max(0, radial - 1.12);
  const hillRamp = smooth01(0, 3.6, beyond);
  const distCenter = Math.hypot(x, z);

  // Soft rolling Buganda green hills (gentle nearby, sweeping distant horizon)
  const nearWave =
    Math.sin(x * 0.042 + 0.7) * Math.cos(z * 0.039 - 0.5) * 2.1 +
    Math.sin(x * 0.021 - z * 0.025 + 1.1) * 3.1;
  const fbm = (terrainFbm2D(x * 0.017 + 4.1, z * 0.017 - 2.3, 3, 709) - 0.5) * 4.2;
  const bowlRise = Math.pow(Math.max(0, distCenter - 26) / 68, 1.55) * 11.5;

  return (nearWave + fbm) * hillRamp + bowlRise * smooth01(24, 58, distCenter);
}

const padBaseHeightCache = new Map<string, number>();
function getYardPadTargetHeight(pad: VillageYardPad): number {
  let h = padBaseHeightCache.get(pad.id);
  if (h === undefined) {
    // Gently elevated above Zone 0 so pads follow the rolling site naturally
    h = Math.max(-0.25, Math.min(2.4, computeVillageHillRaw(pad.x, pad.z) * 0.68));
    padBaseHeightCache.set(pad.id, h);
  }
  return h;
}

/**
 * Unified village heightfield:
 *   - 1:1 identical to `groundHeightAt(x, z)` inside Zone 0 (`radial <= 1.1`).
 *   - Smoothly graded flat compacted red-murram yard pads under every neighbor
 *     homestead and community landmark.
 *   - Soft rolling green Buganda hills stretching cleanly to 195m.
 */
export function livingVillageHeightAt(x: number, z: number): number {
  const nx = x / 8.5;
  const nz = z / 9.5;
  const radial = Math.sqrt(nx * nx + nz * nz);
  if (radial <= 1.1) {
    return groundHeightAt(x, z);
  }

  const innerH = groundHeightAt(x, z);
  const innerBlend = 1 - smooth01(1.1, 1.38, radial);

  let h = computeVillageHillRaw(x, z);

  // Gently flatten along Zone 1/2 yard pads so buildings NEVER float or tilt
  for (let i = 0; i < VILLAGE_YARD_PADS.length; i++) {
    const pad = VILLAGE_YARD_PADS[i];
    const d = Math.hypot(x - pad.x, z - pad.z);
    if (d < pad.blendRadius) {
      const w = 1 - smooth01(pad.flatRadius, pad.blendRadius, d);
      const target = getYardPadTargetHeight(pad);
      h = h * (1 - w) + target * w;
    }
  }

  // Smooth transition out of exact Zone 0 BAF-03 courtyard heights
  if (innerBlend > 0) {
    h = innerH * innerBlend + h * (1 - innerBlend);
  }

  return h;
}

export function livingVillageNormalAt(
  x: number,
  z: number,
  out = new THREE.Vector3(),
  eps = 0.08
): THREE.Vector3 {
  const hL = livingVillageHeightAt(x - eps, z);
  const hR = livingVillageHeightAt(x + eps, z);
  const hD = livingVillageHeightAt(x, z - eps);
  const hU = livingVillageHeightAt(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

// ---------------------------------------------------------------------------
// Unified Seamless Terrain Mesh Builder (Polar high-detail -> 195m horizon)
// ---------------------------------------------------------------------------

function buildSeamlessVillageTerrainGeometry(
  angularSegs: number,
  radialRings: number
): THREE.BufferGeometry {
  // Non-linear radial distribution: super crisp inside Zone 0/1, wide on far hills
  const radii: number[] = [0];
  for (let r = 1; r <= radialRings; r++) {
    const t = r / radialRings;
    // Quadratic + cubic blend keeps ~14 rings inside 35m and stretches to 195m
    const rad = 195.0 * (0.28 * t + 0.72 * Math.pow(t, 2.35));
    radii.push(rad);
  }

  const ringCount = radii.length;
  const vertCount = 1 + (ringCount - 1) * angularSegs;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  // Center vertex
  positions[0] = 0;
  positions[1] = livingVillageHeightAt(0, 0);
  positions[2] = 0;
  uvs[0] = 0.5;
  uvs[1] = 0.5;

  let vi = 1;
  for (let r = 1; r < ringCount; r++) {
    const rad = radii[r];
    for (let a = 0; a < angularSegs; a++) {
      const ang = (a / angularSegs) * Math.PI * 2;
      const x = Math.cos(ang) * rad;
      const z = Math.sin(ang) * rad;
      const y = livingVillageHeightAt(x, z);
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      // World-space UV mapped directly to 28m BAF-03 Zone 0 texture
      uvs[vi * 2] = (x + 14.0) / 28.0;
      uvs[vi * 2 + 1] = 1.0 - (z + 14.0) / 28.0;
      vi++;
    }
  }

  const indices: number[] = [];
  // Center fan
  for (let a = 0; a < angularSegs; a++) {
    const next = (a + 1) % angularSegs;
    indices.push(0, 1 + next, 1 + a);
  }
  // Outer rings
  for (let r = 1; r < ringCount - 1; r++) {
    const ring0 = 1 + (r - 1) * angularSegs;
    const ring1 = 1 + r * angularSegs;
    for (let a = 0; a < angularSegs; a++) {
      const next = (a + 1) % angularSegs;
      const i00 = ring0 + a;
      const i01 = ring0 + next;
      const i10 = ring1 + a;
      const i11 = ring1 + next;
      indices.push(i00, i01, i11);
      indices.push(i00, i11, i10);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a high-resolution world-space splat map covering [-64m, +64m]
 * encoding:
 *   R = swept red-murram yard/path weight (1 = pure compacted murram, 0 = lush grass)
 *   G = path wear brightness (brighter worn sand tracks along lane center)
 *   B = warm savanna/agricultural tint variation for natural hillside depth
 */
function generateVillageTerrainSplatTexture(size: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const span = 128.0; // [-64m, +64m]
  const half = span * 0.5;

  for (let py = 0; py < size; py++) {
    const wz = (py / (size - 1)) * span - half;
    for (let px = 0; px < size; px++) {
      const wx = (px / (size - 1)) * span - half;

      // Soft organic noise breaks up all circular shapes (zero rings!)
      const n1 = terrainFbm2D(wx * 0.085 + 2.3, wz * 0.085 - 1.7, 3, 517);
      const n2 = terrainFbm2D(wx * 0.24 - 5.1, wz * 0.24 + 3.4, 2, 919);
      const edgeJitter = (n1 - 0.5) * 2.2 + (n2 - 0.5) * 0.7;

      // 1. Zone 0 core murram courtyard (matches BAF-03 oval)
      const nx = wx / 8.5;
      const nz = wz / 8.6;
      const z0 = 1.0 - smooth01(0.76, 1.18, Math.hypot(nx, nz) + edgeJitter * 0.06);

      // 2. Neighbor homestead & community plaza yards
      let murram = z0;
      for (let i = 0; i < VILLAGE_YARD_PADS.length; i++) {
        const pad = VILLAGE_YARD_PADS[i];
        const d = Math.hypot(wx - pad.x, wz - pad.z) + edgeJitter * 0.75;
        const w = 1.0 - smooth01(pad.flatRadius * 0.62, pad.flatRadius + 2.4, d);
        if (w > murram) murram = w;
      }

      // 3. Curving village murram footpaths
      const pathDist = minVillagePathDist(wx, wz) + (n2 - 0.5) * 0.55;
      const pathW = 1.0 - smooth01(0.95, 2.35, pathDist);
      const trackCenter = 1.0 - smooth01(0.15, 1.25, pathDist);
      if (pathW * 0.94 > murram) murram = pathW * 0.94;

      // 4. Subtle hillside dry-grass / shamba patchwork variation
      const dryGrass = smooth01(0.32, 0.78, terrainFbm2D(wx * 0.045 + 11.0, wz * 0.045 - 7.0, 2, 331));

      const idx = (py * size + px) * 4;
      data[idx] = Math.round(Math.max(0, Math.min(1, murram)) * 255);
      data[idx + 1] = Math.round(Math.max(0, Math.min(1, trackCenter)) * 255);
      data[idx + 2] = Math.round(Math.max(0, Math.min(1, dryGrass)) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// ---------------------------------------------------------------------------
// Exact BAF-03 Zone 0 Placements (1:1 from LibraryAssetPreview.tsx:318–372)
// ---------------------------------------------------------------------------

interface PlacementSpec {
  assetId: string;
  name: string;
  x: number;
  z: number;
  yOffset?: number;
  rotY: number;
  scale?: number;
  castShadow: boolean;
  isFoliage?: boolean;
}

const BAF03_ZONE0_EXACT: readonly PlacementSpec[] = [
  // Primary homestead house (veranda faces East toward court at +0.30m)
  { assetId: 'homestead-house', name: 'Zone0_HomesteadHouse', x: -7.1, z: -1.7, rotY: 0, scale: 1.0, castShadow: true },

  // North perimeter timber fence
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_N0', x: -5.8, z: -8.6, rotY: 0, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_N1', x: -2.6, z: -8.6, rotY: 0, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_N2', x: 0.6, z: -8.6, rotY: 0, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_N3', x: 3.8, z: -8.6, rotY: 0, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_N4', x: 7.0, z: -8.6, rotY: 0, castShadow: true },

  // South perimeter timber fence
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_S0', x: -5.8, z: 8.2, rotY: 0, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_S1', x: -2.6, z: 8.2, rotY: 0, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_S2', x: 0.6, z: 8.2, rotY: 0, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_S3', x: 3.8, z: 8.2, rotY: 0, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_S4', x: 7.0, z: 8.2, rotY: 0, castShadow: true },

  // East perimeter timber fence with generous open entrance corridor z ∈ [-1.6, 2.0]
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_E0', x: 8.6, z: -6.9, rotY: Math.PI / 2, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_E1', x: 8.6, z: -3.7, rotY: Math.PI / 2, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_E2', x: 8.6, z: 3.4, rotY: Math.PI / 2, castShadow: true },
  { assetId: 'timber-fence-module', name: 'Zone0_Fence_E3', x: 8.6, z: 6.6, rotY: Math.PI / 2, castShadow: true },

  // Household props (EXACT BAF-03 coords + veranda +0.30m deck offsets!)
  { assetId: 'water-tank-polytank', name: 'Zone0_Polytank', x: -4.05, z: 2.55, rotY: 0.35, castShadow: true },
  { assetId: 'jerrycan-pair', name: 'Zone0_Jerrycans', x: -3.15, z: 2.75, rotY: 0.42, castShadow: true },
  { assetId: 'wooden-bench', name: 'Zone0_VerandaBench', x: -5.45, z: -3.75, yOffset: 0.30, rotY: Math.PI / 2, castShadow: true },
  { assetId: 'wooden-bench', name: 'Zone0_YardBench', x: -3.45, z: 5.05, rotY: 0.38, castShadow: true },
  { assetId: 'clay-water-pot', name: 'Zone0_ClayWaterPot', x: -5.55, z: 0.45, yOffset: 0.30, rotY: 0.65, castShadow: true },

  // Shade trees & banana garden (cast dappled BAF-03 canopy shadows!)
  { assetId: 'broadleaf-shade-a', name: 'Zone0_ShadeTree_0', x: -4.4, z: 5.9, rotY: 0.4, scale: 1.06, castShadow: true, isFoliage: true },
  { assetId: 'broadleaf-shade-a', name: 'Zone0_ShadeTree_1', x: 5.8, z: -5.7, rotY: 2.35, scale: 0.96, castShadow: true, isFoliage: true },
  { assetId: 'broadleaf-shade-a', name: 'Zone0_ShadeTree_2', x: -12.4, z: -3.2, rotY: 1.25, scale: 1.15, castShadow: true, isFoliage: true },

  { assetId: 'matooke-clump-a', name: 'Zone0_Matooke_0', x: -3.1, z: -5.5, rotY: 0.72, scale: 1.02, castShadow: true, isFoliage: true },
  { assetId: 'matooke-clump-b', name: 'Zone0_Matooke_1', x: -0.9, z: -6.2, rotY: 2.25, scale: 0.96, castShadow: true, isFoliage: true },
  { assetId: 'matooke-clump-a', name: 'Zone0_Matooke_2', x: -5.5, z: -7.1, rotY: -0.45, scale: 0.88, castShadow: true, isFoliage: true },
  { assetId: 'matooke-clump-b', name: 'Zone0_Matooke_3', x: 4.9, z: 5.1, rotY: 1.48, scale: 1.05, castShadow: true, isFoliage: true },
  { assetId: 'matooke-clump-a', name: 'Zone0_Matooke_4', x: 2.5, z: 6.3, rotY: -1.12, scale: 0.90, castShadow: true, isFoliage: true },

  // Edge tropical grass clusters (NO shadows!)
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_0', x: -4.3, z: -4.2, rotY: 0.4, scale: 1.15, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_1', x: -3.6, z: -5.9, rotY: 1.8, scale: 1.28, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_2', x: -1.5, z: -7.6, rotY: 0.9, scale: 1.32, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_3', x: 2.1, z: -7.8, rotY: 2.5, scale: 1.20, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_4', x: 5.8, z: -7.4, rotY: 0.3, scale: 1.25, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_5', x: 7.7, z: -4.5, rotY: 1.2, scale: 1.15, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_6', x: 7.6, z: 3.9, rotY: 2.1, scale: 1.18, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_7', x: 5.2, z: 6.9, rotY: 0.7, scale: 1.32, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_8', x: 1.6, z: 7.2, rotY: 1.6, scale: 1.24, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_9', x: -2.8, z: 7.1, rotY: 2.8, scale: 1.28, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_10', x: -5.6, z: 5.6, rotY: 0.5, scale: 1.34, castShadow: false, isFoliage: true },
  { assetId: 'tropical-grass-cluster', name: 'Zone0_Grass_11', x: -4.9, z: 3.3, rotY: 1.9, scale: 1.05, castShadow: false, isFoliage: true },
];

// Subtle vertex wind animation hook for foliage cards (never tilts trunks/roots!)
function applyLeafVertexWind(mat: THREE.Material, uWindTime: { value: number }, amp = 0.045): void {
  if (!(mat instanceof THREE.MeshStandardMaterial) || mat.userData.__leafWindPatched) return;
  mat.userData.__leafWindPatched = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uWindTime;
    shader.uniforms.uWindAmp = { value: amp };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uWindTime;
uniform float uWindAmp;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
float windMask = smoothstep(0.6, 2.8, position.y);
vec4 wPos = modelMatrix * vec4(position, 1.0);
#ifdef USE_INSTANCING
  wPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
#endif
float gust = sin(uWindTime * 1.45 + wPos.x * 0.24 + wPos.z * 0.19)
           + 0.4 * sin(uWindTime * 2.85 + wPos.x * 0.62 - wPos.z * 0.41);
transformed.x += gust * uWindAmp * windMask;
transformed.z += gust * uWindAmp * 0.6 * windMask;`
      );
  };
  mat.customProgramCacheKey = () => `sonko-leaf-wind-${amp.toFixed(3)}`;
  mat.needsUpdate = true;
}

function isFoliageMaterialName(name: string): boolean {
  return /leaf|foliage|blade|sprig|crown|cassava|pawpaw|lusuku|hedge|grass/i.test(name);
}

interface AnimatedHen {
  obj: THREE.Object3D;
  baseY: number;
  baseYaw: number;
  phase: number;
}

// ---------------------------------------------------------------------------
// Main Living Village Builder
// ---------------------------------------------------------------------------

export async function buildLivingVillageCompound(
  ctx: LocationRenderContext
): Promise<MountedLocationInstance> {
  const group = new THREE.Group();
  group.name = 'Location_kampala_compound_living_village';

  const trackedGeos = new Set<THREE.BufferGeometry>();
  const trackedMats = new Set<THREE.Material>();
  const trackedTextures = new Set<THREE.Texture>();
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const shadowCasters: THREE.Mesh[] = [];
  const animatedHens: AnimatedHen[] = [];
  const uWindTime = { value: 0 };
  const uWetness = { value: 0 };

  let disposed = false;

  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.add(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.add(m);
    return m;
  };
  const tTex = <T extends THREE.Texture>(t: T): T => {
    trackedTextures.add(t);
    return t;
  };

  const shadowsActive = !ctx.isLowSpec && ctx.shadowsEnabled();

  // =========================================================================
  // 1. SEAMLESS UNIFIED VILLAGE TERRAIN (BAF-03 Zone 0 -> Paths -> Hills)
  // =========================================================================
  const { albedoTex: z0Albedo, roughTex: z0Rough } = generateSharedMurramCanvasTextures(
    ctx.maxAnisotropy,
    ctx.isLowSpec,
    {
      seed: 3031,
      size: ctx.isLowSpec ? 512 : 1024,
      worldSpanMeters: 28,
      courtCenterX: 0.4,
      courtCenterZ: -0.2,
      showCourtGuide: false, // Live SonkoCourt3D draws the real court!
    }
  );
  z0Albedo.wrapS = THREE.ClampToEdgeWrapping;
  z0Albedo.wrapT = THREE.ClampToEdgeWrapping;
  z0Rough.wrapS = THREE.ClampToEdgeWrapping;
  z0Rough.wrapT = THREE.ClampToEdgeWrapping;
  tTex(z0Albedo);
  tTex(z0Rough);

  const splatTex = tTex(generateVillageTerrainSplatTexture(ctx.isLowSpec ? 192 : 320));

  const grassMap = ctx.textures.grassAlbedo;
  const murramMap = ctx.textures.murramAlbedo;
  const murramNormal = ctx.textures.murramNormal;

  const terrainGeo = tGeo(
    buildSeamlessVillageTerrainGeometry(ctx.isLowSpec ? 56 : 96, ctx.isLowSpec ? 22 : 36)
  );
  const terrainMat = tMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.94,
      metalness: 0.0,
      normalMap: murramNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
    })
  );

  // World-space multi-layer shader blending exact BAF-03 Zone 0 murram, curved
  // compacted red-murram footpaths, neighbor yard pads, and lush Buganda hills.
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uZ0Albedo = { value: z0Albedo };
    shader.uniforms.uZ0Rough = { value: z0Rough };
    shader.uniforms.uSplat = { value: splatTex };
    shader.uniforms.uGrass = { value: grassMap };
    shader.uniforms.uMurram = { value: murramMap };
    shader.uniforms.uWetness = uWetness;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vVillageWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vVillageWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vVillageWorldPos;
uniform sampler2D uZ0Albedo;
uniform sampler2D uZ0Rough;
uniform sampler2D uSplat;
uniform sampler2D uGrass;
uniform sampler2D uMurram;
uniform float uWetness;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 wp = vVillageWorldPos.xz;
vec2 splatUv = clamp((wp + 64.0) / 128.0, 0.0, 1.0);
vec3 splat = texture2D(uSplat, splatUv).rgb;
float murramW = splat.r;
float trackW = splat.g;
float dryW = splat.b;

// World-space tiled PBR details (soft variation, no tiling grid)
vec3 grassNear = texture2D(uGrass, wp * 0.22).rgb;
vec3 grassFar = texture2D(uGrass, wp * 0.055 + vec2(0.31, 0.17)).rgb;
vec3 grassBase = mix(grassNear, grassFar, 0.42);
vec3 lushCol = vec3(0.28, 0.42, 0.16);
vec3 savannaCol = vec3(0.46, 0.49, 0.22);
vec3 grassCol = mix(lushCol, savannaCol, dryW * 0.62) * (0.72 + 0.60 * grassBase);

// Distant hillside lush-green aerial tint for calm cinematic Uganda horizon
float distCam = length(wp);
float hillMix = smoothstep(32.0, 145.0, distCam);
grassCol = mix(grassCol, vec3(0.27, 0.39, 0.20), hillMix * 0.58);

// Warm red Ugandan murram (matching BAF-03 #9D4F31 -> #B6764E!)
vec3 murDetail = texture2D(uMurram, wp * 0.26).rgb;
vec3 murDetail2 = texture2D(uMurram, wp * 0.07 + vec2(0.4, 0.2)).rgb;
vec3 murCol = mix(vec3(0.57, 0.27, 0.16), vec3(0.70, 0.43, 0.27), trackW * 0.55 + murDetail2.r * 0.28);
murCol *= (0.80 + 0.38 * murDetail.r);

vec3 groundCol = mix(grassCol, murCol, murramW);

// Seamless blend of EXACT BAF-03 Zone 0 painted courtyard canvas inside [-13.5, 13.5]
vec2 z0Uv = vec2((wp.x + 14.0) / 28.0, 1.0 - (wp.y + 14.0) / 28.0);
float edgeX = 1.0 - smoothstep(10.0, 13.4, abs(wp.x));
float edgeZ = 1.0 - smoothstep(10.0, 13.4, abs(wp.y));
float z0Mask = edgeX * edgeZ;
if (z0Mask > 0.001) {
  vec3 z0Col = texture2D(uZ0Albedo, clamp(z0Uv, 0.0, 1.0)).rgb;
  groundCol = mix(groundCol, z0Col, z0Mask * 0.96);
}

// Rain darkening on murram & earth
groundCol *= mix(1.0, 0.68, uWetness * (0.35 + 0.65 * murramW));
diffuseColor.rgb *= groundCol;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
vec2 wpR = vVillageWorldPos.xz;
vec2 sUvR = clamp((wpR + 64.0) / 128.0, 0.0, 1.0);
float mW = texture2D(uSplat, sUvR).r;
float rVal = mix(0.95, 0.88, mW);
vec2 z0UvR = vec2((wpR.x + 14.0) / 28.0, 1.0 - (wpR.y + 14.0) / 28.0);
float z0MaskR = (1.0 - smoothstep(10.0, 13.4, abs(wpR.x))) * (1.0 - smoothstep(10.0, 13.4, abs(wpR.y)));
if (z0MaskR > 0.01) {
  rVal = mix(rVal, texture2D(uZ0Rough, clamp(z0UvR, 0.0, 1.0)).r, z0MaskR);
}
roughnessFactor = mix(rVal, 0.42, uWetness * (0.25 + 0.75 * mW));`
      );
  };
  terrainMat.customProgramCacheKey = () => 'sonko-living-village-terrain-v2';

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'LivingVillageSeamlessTerrain';
  terrainMesh.receiveShadow = shadowsActive;
  terrainMesh.castShadow = false;
  group.add(terrainMesh);

  // =========================================================================
  // 2. ZONE 0 MICRO-DETAILS (BAF-03 pebbles & curled fallen banana leaves)
  // =========================================================================
  const rng = createDeterministicMulberry32(4409);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  const pebbleGeo = tGeo(new THREE.DodecahedronGeometry(0.055, 0));
  const pebbleMat = tMat(
    new THREE.MeshStandardMaterial({ color: '#8E4930', roughness: 0.92, metalness: 0.0 })
  );
  const pebblePlacements = generateSharedLateritePebblePlacements({
    count: ctx.isLowSpec ? 36 : 72,
    maxAttempts: 260,
    rng,
    heightAt: livingVillageHeightAt,
  });
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebblePlacements.length);
  pebbles.name = 'Zone0_LateritePebbles';
  pebbles.castShadow = false;
  pebbles.receiveShadow = shadowsActive;
  for (let i = 0; i < pebblePlacements.length; i++) {
    const p = pebblePlacements[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
    dummy.scale.set(p.scaleX, p.scaleY, p.scaleZ);
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    tint.setHSL(p.hue, p.sat, p.light);
    pebbles.setColorAt(i, tint);
  }
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  pebbles.computeBoundingSphere();
  instancedMeshes.push(pebbles);
  group.add(pebbles);

  const leafGeo = tGeo(buildSharedCurledLeafGeometry());
  const leafMat = tMat(
    new THREE.MeshStandardMaterial({
      color: '#7A5B36',
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  const leafPlacements = generateSharedFallenLeafPlacements({
    count: ctx.isLowSpec ? 18 : 35,
    anchors: DEFAULT_BAF03_LEAF_ANCHORS,
    rng,
    heightAt: livingVillageHeightAt,
  });
  const fallenLeaves = new THREE.InstancedMesh(leafGeo, leafMat, leafPlacements.length);
  fallenLeaves.name = 'Zone0_FallenBananaLeaves';
  fallenLeaves.castShadow = false;
  fallenLeaves.receiveShadow = false;
  for (let i = 0; i < leafPlacements.length; i++) {
    const l = leafPlacements[i];
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(l.rotX, l.rotY, l.rotZ);
    dummy.scale.setScalar(l.scale);
    dummy.updateMatrix();
    fallenLeaves.setMatrixAt(i, dummy.matrix);
    tint.setHSL(l.hue, l.sat, l.light);
    fallenLeaves.setColorAt(i, tint);
  }
  fallenLeaves.instanceMatrix.needsUpdate = true;
  if (fallenLeaves.instanceColor) fallenLeaves.instanceColor.needsUpdate = true;
  fallenLeaves.computeBoundingSphere();
  instancedMeshes.push(fallenLeaves);
  group.add(fallenLeaves);

  // =========================================================================
  // 3. LOAD BAF-03 & UPGRADED BLENDER VILLAGE GLB ASSETS
  // =========================================================================
  const tierZ0 = ctx.isLowSpec ? 'lod1' : 'lod0';
  const tierZ1Near = ctx.isLowSpec ? 'lod2' : ctx.compactMobile ? 'lod1' : 'lod0';
  const tierZ1Far = ctx.isLowSpec ? 'lod2' : 'lod1';
  const tierFarInst = 'lod2';

  const assetCache = new Map<string, Promise<Loaded3DModel>>();
  const getAsset = (assetId: string, tier: string): Promise<Loaded3DModel> => {
    const url = `/assets/worlds/kampala_compound/${assetId}_${tier}.glb`;
    let p = assetCache.get(url);
    if (!p) {
      p = load3DModelFromUrl(url, `${assetId}_${tier}`, ctx.maxAnisotropy);
      assetCache.set(url, p);
    }
    return p;
  };

  const placeInstance = (
    model: Loaded3DModel,
    opts: {
      name: string;
      x: number;
      z: number;
      yOffset?: number;
      rotY?: number;
      scale?: number;
      castShadow?: boolean;
      receiveShadow?: boolean;
      isFoliage?: boolean;
      windAmp?: number;
    }
  ): THREE.Object3D => {
    const clone = model.scene.clone(true);
    clone.name = opts.name;
    clone.position.set(opts.x, livingVillageHeightAt(opts.x, opts.z) + (opts.yOffset ?? 0), opts.z);
    if (opts.rotY !== undefined) clone.rotation.y = opts.rotY;
    if (opts.scale !== undefined) clone.scale.setScalar(opts.scale);

    const cast = opts.castShadow ?? false;
    const rec = opts.receiveShadow ?? true;

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = cast && shadowsActive;
        mesh.receiveShadow = rec && shadowsActive;
        if (cast) shadowCasters.push(mesh);
        if (mesh.geometry) mesh.geometry.userData.__sharedCacheResource = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          m.userData.__sharedCacheResource = true;
          if (opts.isFoliage && isFoliageMaterialName(m.name)) {
            applyLeafVertexWind(m, uWindTime, opts.windAmp ?? 0.042);
          }
        }
      }
    });

    group.add(clone);
    return clone;
  };

  // Build GPU-friendly InstancedMesh set from all meshes inside a GLB model
  const spawnModelInstanced = (
    model: Loaded3DModel,
    label: string,
    spots: Array<{ x: number; z: number; rotY: number; scale: number; tint?: string }>,
    opts: { castShadow: boolean; receiveShadow: boolean; windAmp?: number }
  ) => {
    if (spots.length === 0) return;
    model.scene.updateMatrixWorld(true);
    const meshes: THREE.Mesh[] = [];
    model.scene.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) meshes.push(c as THREE.Mesh);
    });
    const baseMat = new THREE.Matrix4();
    const localMat = new THREE.Matrix4();
    const instMat = new THREE.Matrix4();
    const col = new THREE.Color();

    for (let mi = 0; mi < meshes.length; mi++) {
      const src = meshes[mi];
      src.geometry.userData.__sharedCacheResource = true;
      const mat = Array.isArray(src.material) ? src.material[0] : src.material;
      if (!mat) continue;
      mat.userData.__sharedCacheResource = true;
      if (opts.windAmp && isFoliageMaterialName(mat.name)) {
        applyLeafVertexWind(mat, uWindTime, opts.windAmp);
      }

      const im = new THREE.InstancedMesh(src.geometry, mat, spots.length);
      im.name = `${label}_m${mi}`;
      im.castShadow = opts.castShadow && shadowsActive;
      im.receiveShadow = opts.receiveShadow && shadowsActive;
      im.frustumCulled = false;

      localMat.copy(src.matrixWorld);
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i];
        dummy.position.set(s.x, livingVillageHeightAt(s.x, s.z) - 0.04, s.z);
        dummy.rotation.set(0, s.rotY, 0);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        baseMat.copy(dummy.matrix);
        instMat.multiplyMatrices(baseMat, localMat);
        im.setMatrixAt(i, instMat);
        if (s.tint) {
          col.set(s.tint);
          im.setColorAt(i, col);
        }
      }
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      instancedMeshes.push(im);
      group.add(im);
    }
  };

  const loadAll = Promise.all([
    // Zone 0 Immutable BAF-03 foundation GLBs
    getAsset('homestead-house', tierZ0),
    getAsset('timber-fence-module', tierZ0),
    getAsset('water-tank-polytank', tierZ0),
    getAsset('jerrycan-pair', tierZ0),
    getAsset('wooden-bench', tierZ0),
    getAsset('clay-water-pot', tierZ0),
    getAsset('broadleaf-shade-a', tierZ0),
    getAsset('matooke-clump-a', tierZ0),
    getAsset('matooke-clump-b', tierZ0),
    getAsset('tropical-grass-cluster', tierZ0),
    // Zone 1–2 BAF-03-Quality Blender Village Suite
    getAsset('village-homestead-b', tierZ1Far),
    getAsset('village-homestead-c', tierZ1Far),
    getAsset('village-trading-kiosk', tierZ1Near),
    getAsset('community-borehole', tierZ1Near),
    getAsset('chicken-coop-shed', tierZ1Near),
    getAsset('granary-crib', tierZ1Far),
    getAsset('lusuku-grove-patch', tierZ1Near),
    getAsset('broadleaf-canopy-b', tierZ1Far),
    getAsset('papaya-pawpaw-tree', tierZ1Near),
    getAsset('cassava-shamba-patch', tierZ1Far),
    getAsset('village-boundary-hedge', tierZ1Far),
    getAsset('village-hen', tierZ1Near),
    // Far hillside instanced LOD2 silhouettes
    getAsset('broadleaf-canopy-b', tierFarInst),
    getAsset('lusuku-grove-patch', tierFarInst),
  ]);

  const readyPromise = loadAll.then(
    ([
      homesteadHouse,
      fenceModule,
      waterTank,
      jerrycans,
      woodenBench,
      clayPot,
      shadeTreeA,
      matookeA,
      matookeB,
      grassCluster,
      homesteadB,
      homesteadC,
      tradingKiosk,
      borehole,
      chickenCoop,
      granaryCrib,
      lusukuGrove,
      canopyB,
      pawpawTree,
      cassavaShamba,
      boundaryHedge,
      villageHen,
      farCanopyLod2,
      farLusukuLod2,
    ]) => {
      if (disposed) return;

      const modelMap: Record<string, Loaded3DModel> = {
        'homestead-house': homesteadHouse,
        'timber-fence-module': fenceModule,
        'water-tank-polytank': waterTank,
        'jerrycan-pair': jerrycans,
        'wooden-bench': woodenBench,
        'clay-water-pot': clayPot,
        'broadleaf-shade-a': shadeTreeA,
        'matooke-clump-a': matookeA,
        'matooke-clump-b': matookeB,
        'tropical-grass-cluster': grassCluster,
      };

      // -------------------------------------------------------------------
      // ZONE 0: 100% EXACT BAF-03 COMPOUND NUCLEUS
      // -------------------------------------------------------------------
      for (const p of BAF03_ZONE0_EXACT) {
        placeInstance(modelMap[p.assetId], {
          name: p.name,
          x: p.x,
          z: p.z,
          yOffset: p.yOffset,
          rotY: p.rotY,
          scale: p.scale,
          castShadow: p.castShadow,
          isFoliage: p.isFoliage,
          windAmp: p.assetId.includes('matooke') ? 0.048 : p.assetId.includes('broadleaf') ? 0.036 : 0.018,
        });
      }

      // -------------------------------------------------------------------
      // ZONE 1: VILLAGE PLAZA (Trading Kiosk, Borehole, Chicken Coop + Hens)
      // -------------------------------------------------------------------
      const lm = VILLAGE_LANDMARK_COORDS;
      placeInstance(tradingKiosk, {
        name: 'Zone1_TradingKiosk',
        x: lm.tradingKiosk.x,
        z: lm.tradingKiosk.z,
        rotY: lm.tradingKiosk.rotY,
        castShadow: true,
      });
      placeInstance(borehole, {
        name: 'Zone1_CommunityBorehole',
        x: lm.borehole.x,
        z: lm.borehole.z,
        rotY: lm.borehole.rotY,
        castShadow: true,
      });
      placeInstance(jerrycans, {
        name: 'Zone1_BoreholeJerrycans',
        x: 14.55,
        z: 3.15,
        rotY: -0.45,
        castShadow: true,
      });
      placeInstance(woodenBench, {
        name: 'Zone1_PlazaBench',
        x: 16.05,
        z: 3.9,
        rotY: -2.4,
        castShadow: true,
      });

      // Poultry yard neatly outside Zone 0 East fence (preserves BAF-03 shade tree!)
      placeInstance(chickenCoop, {
        name: 'Zone1_ChickenCoopShed',
        x: lm.chickenCoop.x,
        z: lm.chickenCoop.z,
        rotY: lm.chickenCoop.rotY,
        castShadow: true,
      });

      const henSpawns: Array<[number, number, number, number]> = [
        [11.3, -3.55, 0.9, 1.0],
        [12.7, -3.75, -1.6, 0.94],
        [10.8, -4.45, 2.1, 0.96],
        [13.1, -4.95, -0.4, 1.04],
        [11.9, -3.15, 1.4, 0.92],
      ];
      for (let i = 0; i < henSpawns.length; i++) {
        const [hx, hz, hyaw, hs] = henSpawns[i];
        const henObj = placeInstance(villageHen, {
          name: `Zone1_VillageHen_${i}`,
          x: hx,
          z: hz,
          rotY: hyaw,
          scale: hs,
          castShadow: false,
        });
        animatedHens.push({
          obj: henObj,
          baseY: livingVillageHeightAt(hx, hz),
          baseYaw: hyaw,
          phase: i * 1.37,
        });
      }

      // -------------------------------------------------------------------
      // ZONE 1–2: NEIGHBORING FAMILY COMPOUNDS (B, C, D, E, F)
      // -------------------------------------------------------------------
      const neighbors = [
        { key: 'B', model: homesteadB, ...lm.homesteadB, granary: [24.2, 8.2], tank: [29.6, 1.6] },
        { key: 'C', model: homesteadC, ...lm.homesteadC, granary: [25.6, -16.8], tank: [18.2, -15.6] },
        { key: 'D', model: homesteadB, ...lm.homesteadD, granary: [-21.8, -7.8], tank: [-22.8, 0.4] },
        { key: 'E', model: homesteadC, ...lm.homesteadE, granary: [-21.2, -21.2], tank: [-13.6, -24.8] },
        { key: 'F', model: homesteadB, ...lm.homesteadF, granary: [8.4, 24.4], tank: [15.8, 20.6] },
      ];
      for (const n of neighbors) {
        placeInstance(n.model, {
          name: `Zone1_Homestead_${n.key}`,
          x: n.x,
          z: n.z,
          rotY: n.rotY,
          castShadow: false, // Distant buildings stay shadow-free for mobile GPU headroom
        });
        placeInstance(granaryCrib, {
          name: `Zone1_Granary_${n.key}`,
          x: n.granary[0],
          z: n.granary[1],
          rotY: n.rotY + 0.6,
          castShadow: false,
        });
        placeInstance(waterTank, {
          name: `Zone1_Tank_${n.key}`,
          x: n.tank[0],
          z: n.tank[1],
          rotY: n.rotY + 0.4,
          castShadow: false,
        });
        placeInstance(woodenBench, {
          name: `Zone1_Bench_${n.key}`,
          x: n.x + Math.cos(n.rotY) * 3.2,
          z: n.z - Math.sin(n.rotY) * 3.2,
          rotY: n.rotY + Math.PI * 0.5,
          castShadow: false,
        });
      }

      // Natural living ficus/hibiscus compound hedges framing lanes & neighbor yards
      const hedgeSpots: Array<[number, number, number]> = [
        [-9.8, -7.4, Math.PI * 0.5],
        [-9.8, -4.0, Math.PI * 0.5],
        [-9.8, 2.2, Math.PI * 0.5],
        [-9.8, 5.6, Math.PI * 0.5],
        [23.2, 1.0, 0.2],
        [26.2, 0.4, 0.1],
        [17.6, -15.4, 0.6],
        [19.8, -13.6, 0.5],
        [-20.6, -0.6, -0.8],
        [-19.8, -6.4, 1.2],
        [9.8, 18.6, 0.3],
        [15.4, 18.2, -0.4],
      ];
      for (let i = 0; i < hedgeSpots.length; i++) {
        const [hx, hz, hr] = hedgeSpots[i];
        placeInstance(boundaryHedge, {
          name: `Zone1_LiveHedge_${i}`,
          x: hx,
          z: hz,
          rotY: hr,
          castShadow: false,
          isFoliage: true,
          windAmp: 0.02,
        });
      }

      // -------------------------------------------------------------------
      // LUSUKU BANANA GROVES, CASSAVA SHAMBAS & PAWPAW TREES
      // -------------------------------------------------------------------
      const lusukuSpots: Array<[number, number, number, number]> = [
        [-14.8, -11.6, 0.4, 1.06],
        [-14.4, 9.6, -0.7, 1.04],
        [4.8, 13.8, 1.2, 1.02],
        [-17.2, -1.8, -1.8, 0.98],
        [21.6, -8.2, 2.2, 1.06],
        [29.8, -2.4, 0.9, 1.04],
        [16.2, 11.4, -0.5, 1.02],
        [25.2, -23.8, 1.6, 1.08],
        [-28.8, -9.2, 0.3, 1.08],
        [-10.4, -20.2, 2.4, 1.02],
        [-6.2, 16.5, -1.2, 1.04],
        [22.4, 14.2, 0.7, 1.05],
      ];
      for (let i = 0; i < lusukuSpots.length; i++) {
        const [lx, lz, lrot, lsc] = lusukuSpots[i];
        placeInstance(lusukuGrove, {
          name: `Zone1_LusukuGrove_${i}`,
          x: lx,
          z: lz,
          rotY: lrot,
          scale: lsc,
          castShadow: false,
          isFoliage: true,
          windAmp: 0.045,
        });
      }

      const cassavaSpots: Array<[number, number, number]> = [
        [-15.8, 4.4, 0.14],
        [24.4, -5.6, -0.45],
        [10.2, -13.6, 0.78],
        [4.2, 19.2, -0.22],
        [-22.2, 6.4, 0.55],
        [-11.8, -16.8, -0.82],
      ];
      for (let i = 0; i < cassavaSpots.length; i++) {
        const [cx, cz, crot] = cassavaSpots[i];
        placeInstance(cassavaShamba, {
          name: `Zone1_CassavaShamba_${i}`,
          x: cx,
          z: cz,
          rotY: crot,
          castShadow: false,
          isFoliage: true,
          windAmp: 0.024,
        });
      }

      const pawpawSpots: Array<[number, number, number, number]> = [
        [10.2, 5.2, 0.3, 1.0],
        [19.2, 2.2, 1.8, 1.08],
        [10.6, -7.8, -0.9, 0.96],
        [-11.6, 7.2, 2.1, 1.05],
        [23.2, -14.2, -1.4, 1.02],
        [-18.8, -18.2, 0.7, 1.06],
        [16.8, 18.8, 1.2, 0.98],
      ];
      for (let i = 0; i < pawpawSpots.length; i++) {
        const [px, pz, prot, psc] = pawpawSpots[i];
        placeInstance(pawpawTree, {
          name: `Zone1_Pawpaw_${i}`,
          x: px,
          z: pz,
          rotY: prot,
          scale: psc,
          castShadow: false,
          isFoliage: true,
          windAmp: 0.036,
        });
      }

      // Hero near-village spreading canopy shade trees (framing skyline cleanly)
      const nearCanopySpots: Array<[number, number, number, number]> = [
        [16.6, -8.8, 0.6, 1.08],
        [21.6, 6.4, -1.1, 1.06],
        [33.8, 9.8, -1.8, 1.22],
        [-18.2, 14.8, 2.0, 1.15],
        [-29.2, 2.4, 0.4, 1.24],
        [15.8, -26.2, -0.5, 1.22],
        [-9.2, -26.4, 1.3, 1.18],
        [5.8, 28.4, 2.5, 1.20],
      ];
      for (let i = 0; i < nearCanopySpots.length; i++) {
        const [tx, tz, trot, tsc] = nearCanopySpots[i];
        placeInstance(canopyB, {
          name: `Zone1_CanopyShadeB_${i}`,
          x: tx,
          z: tz,
          rotY: trot,
          scale: tsc,
          castShadow: false,
          isFoliage: true,
          windAmp: 0.032,
        });
      }

      // -------------------------------------------------------------------
      // ZONE 2–3: FAR HILLSIDE INSTANCED FOREST & SHAMBAS (LOW DRAW CALLS!)
      // -------------------------------------------------------------------
      const farRng = createDeterministicMulberry32(9941);
      const isClearForFarTree = (x: number, z: number): boolean => {
        if (Math.hypot(x, z) < 31) return false;
        if (minVillagePathDist(x, z) < 4.5) return false;
        for (const pad of VILLAGE_YARD_PADS) {
          if (Math.hypot(x - pad.x, z - pad.z) < pad.flatRadius + 4.8) return false;
        }
        return true;
      };

      const farTreeCount = ctx.isLowSpec ? 42 : 84;
      const farTreeSpots: Array<{ x: number; z: number; rotY: number; scale: number }> = [];
      for (let attempt = 0; attempt < 900 && farTreeSpots.length < farTreeCount; attempt++) {
        const ang = farRng() * Math.PI * 2;
        const dist = 32 + Math.pow(farRng(), 0.72) * 108;
        const x = Math.cos(ang) * dist;
        const z = Math.sin(ang) * dist;
        if (!isClearForFarTree(x, z)) continue;
        // Organic grove clustering using fbm mask (never uniform circular ring!)
        if (terrainFbm2D(x * 0.035, z * 0.035, 2, 223) < 0.34 && farRng() > 0.25) continue;
        farTreeSpots.push({
          x,
          z,
          rotY: farRng() * Math.PI * 2,
          scale: 1.05 + farRng() * 0.95,
        });
      }
      spawnModelInstanced(farCanopyLod2, 'FarHills_CanopyTree', farTreeSpots, {
        castShadow: false,
        receiveShadow: false,
        windAmp: 0.0,
      });

      const farLusukuCount = ctx.isLowSpec ? 20 : 40;
      const farLusukuSpots: Array<{ x: number; z: number; rotY: number; scale: number }> = [];
      for (let attempt = 0; attempt < 500 && farLusukuSpots.length < farLusukuCount; attempt++) {
        const ang = farRng() * Math.PI * 2;
        const dist = 28 + farRng() * 44;
        const x = Math.cos(ang) * dist;
        const z = Math.sin(ang) * dist;
        if (!isClearForFarTree(x, z)) continue;
        farLusukuSpots.push({
          x,
          z,
          rotY: farRng() * Math.PI * 2,
          scale: 0.95 + farRng() * 0.45,
        });
      }
      spawnModelInstanced(farLusukuLod2, 'FarHills_LusukuGrove', farLusukuSpots, {
        castShadow: false,
        receiveShadow: false,
        windAmp: 0.0,
      });
    }
  );

  return {
    placeId: 'kampala_compound',
    group,
    heightAt: livingVillageHeightAt,
    normalAt: livingVillageNormalAt,
    courtTransform: { ...DEFAULT_COURT_TRANSFORM },
    readyPromise,
    update: (_dt, elapsed, wetness) => {
      uWindTime.value = elapsed;
      uWetness.value = wetness;

      // Subtle pecking & bobbing animation on sculpted Blender village hens
      for (let i = 0; i < animatedHens.length; i++) {
        const h = animatedHens[i];
        const peckRaw = Math.sin(elapsed * 2.2 + h.phase);
        const peck = peckRaw > 0.62 ? Math.sin(elapsed * 14.0 + h.phase) * 0.34 : 0;
        h.obj.rotation.x = Math.max(0, peck) * 0.65;
        h.obj.rotation.y = h.baseYaw + Math.sin(elapsed * 0.55 + h.phase) * 0.16;
        h.obj.position.y = h.baseY + Math.abs(Math.sin(elapsed * 2.4 + h.phase)) * 0.006;
      }
    },
    setShadowsEnabled: (enabled: boolean) => {
      const active = !ctx.isLowSpec && enabled;
      for (let i = 0; i < shadowCasters.length; i++) {
        shadowCasters[i].castShadow = active;
      }
      terrainMesh.receiveShadow = active;
      pebbles.receiveShadow = active;
    },
    applyWeatherWetness: (wetness: number) => {
      uWetness.value = wetness;
    },
    dispose: () => {
      disposed = true;
      animatedHens.length = 0;
      shadowCasters.length = 0;
      for (const im of instancedMeshes) {
        im.dispose();
      }
      instancedMeshes.length = 0;
      for (const g of trackedGeos) {
        if (!isSharedResource(g)) g.dispose();
      }
      for (const m of trackedMats) {
        if (!isSharedResource(m)) m.dispose();
      }
      for (const t of trackedTextures) {
        if (!isSharedResource(t)) t.dispose();
      }
      trackedGeos.clear();
      trackedMats.clear();
      trackedTextures.clear();
      group.clear();
    },
  };
}

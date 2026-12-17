import * as THREE from 'three';
import { WorldPlaceId } from '../game/progression';

/**
 * SONKO Phase 07A — Shared Terrain, Ground Shader, Rock Formation & Horizon Foundation
 *
 * Centralizes reusable terrain continuity math, active per-courtyard heightfield lookup,
 * square-to-circle seamless perimeter skirts (eliminating inner/outer mesh seams and gaps),
 * multi-octave GLSL ground noise (eliminating periodic sine striping), and natural stratified
 * rock prototypes with slope-aware grounding across all five Ugandan courtyards.
 */

export type PlaceHeightEvaluator = (x: number, z: number) => number;

const placeHeightRegistry = new Map<WorldPlaceId, PlaceHeightEvaluator>();
let activePlaceId: WorldPlaceId = 'kampala_compound';
let defaultKampalaEvaluator: PlaceHeightEvaluator = () => 0;

export function registerDefaultTerrainHeightEvaluator(fn: PlaceHeightEvaluator): void {
  defaultKampalaEvaluator = fn;
  placeHeightRegistry.set('kampala_compound', fn);
}

export function registerPlaceHeightEvaluator(place: WorldPlaceId, fn: PlaceHeightEvaluator): void {
  placeHeightRegistry.set(place, fn);
}

export function setActiveTerrainPlace(place: WorldPlaceId): void {
  activePlaceId = place;
}

export function getActiveTerrainPlace(): WorldPlaceId {
  return activePlaceId;
}

export function heightAtForPlace(place: WorldPlaceId, x: number, z: number): number {
  const fn = placeHeightRegistry.get(place) ?? defaultKampalaEvaluator;
  return fn(x, z);
}

export function activeGroundHeightAt(x: number, z: number): number {
  return heightAtForPlace(activePlaceId, x, z);
}

export function normalAtForPlace(
  place: WorldPlaceId,
  x: number,
  z: number,
  out = new THREE.Vector3(),
  eps = 0.08
): THREE.Vector3 {
  const fn = placeHeightRegistry.get(place) ?? defaultKampalaEvaluator;
  const hL = fn(x - eps, z);
  const hR = fn(x + eps, z);
  const hD = fn(x, z - eps);
  const hU = fn(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

export function activeGroundNormalAt(
  x: number,
  z: number,
  out = new THREE.Vector3(),
  eps = 0.08
): THREE.Vector3 {
  return normalAtForPlace(activePlaceId, x, z, out, eps);
}

/**
 * Deterministic 2D value noise on CPU for natural rock sculpting, grass edge feathering,
 * and regional terrain undulation without periodic grid repetition.
 */
export function terrainValueNoise2D(x: number, z: number, seed = 1337): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);

  const hashCorner = (cx: number, cz: number): number => {
    const h = Math.sin(cx * 127.1 + cz * 311.7 + seed * 74.7) * 43758.5453123;
    return h - Math.floor(h);
  };

  const a = hashCorner(ix, iz);
  const b = hashCorner(ix + 1, iz);
  const c = hashCorner(ix, iz + 1);
  const d = hashCorner(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

export function terrainFbm2D(x: number, z: number, octaves = 3, seed = 1337): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += terrainValueNoise2D(x * freq, z * freq, seed + i * 59) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.03;
  }
  return sum / norm;
}

/**
 * Smooth multi-frequency Buganda regional hill envelope for outer courtyard skirts and
 * shared horizon continuity. Ensures outer aprons rise naturally into gentle ridges
 * rather than terminating in flat exposed plane edges.
 */
export function regionalRollingHillsY(
  x: number,
  z: number,
  startRadius = 36,
  amplitude = 1.0
): number {
  const r = Math.hypot(x, z);
  const distPast = Math.max(0, r - startRadius);
  const ramp = THREE.MathUtils.smoothstep(distPast, 0, 56);
  if (ramp <= 0.0001) return 0;

  const undulation =
    (Math.sin(x * 0.041 + 0.72) * Math.cos(z * 0.037 - 0.35) * 3.8 +
      Math.sin(x * 0.021 - z * 0.025 + 1.4) * 4.9 +
      (terrainFbm2D(x * 0.022 + 5.2, z * 0.022 - 3.8, 3, 901) - 0.5) * 5.6 +
      Math.min(18.0, distPast * 0.095)) *
    amplitude;

  return undulation * ramp;
}

/**
 * Shared GLSL noise & horizon-blending snippet injected into terrain MeshStandardMaterials.
 * Eliminates periodic diagonal sine-wave striping across all five courtyards while adding
 * natural domain-warped soil moisture & micro-relief breakup with negligible ALU overhead.
 */
export const GROUND_FBM_GLSL = `
float sHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float sNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = sHash21(i);
  float b = sHash21(i + vec2(1.0, 0.0));
  float c = sHash21(i + vec2(0.0, 1.0));
  float d = sHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float sFbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * sNoise2D(p);
    p = rot * p * 2.07 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}
`;

export interface SquareSkirtBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX?: number;
  centerZ?: number;
}

/**
 * Ray-to-axis-aligned rectangle intersection from center `(cx, cz)` along direction `(dx, dz)`
 * where `dx = cos(theta), dz = sin(theta)`. Returns parametric `t > 0` where ray exits the box.
 */
function rayExitSquare(
  cx: number,
  cz: number,
  dx: number,
  dz: number,
  bounds: SquareSkirtBounds
): { x: number; z: number } {
  let tx = Number.POSITIVE_INFINITY;
  let tz = Number.POSITIVE_INFINITY;
  if (Math.abs(dx) > 1e-6) {
    tx = dx > 0 ? (bounds.maxX - cx) / dx : (bounds.minX - cx) / dx;
  }
  if (Math.abs(dz) > 1e-6) {
    tz = dz > 0 ? (bounds.maxZ - cz) / dz : (bounds.minZ - cz) / dz;
  }
  const tHit = Math.max(0.001, Math.min(tx, tz));
  return { x: cx + dx * tHit, z: cz + dz * tHit };
}

export interface RegionalSkirtOptions {
  name: string;
  bounds: SquareSkirtBounds;
  outerRadius: number;
  angularSegments?: number;
  radialRings?: number;
  heightAt: PlaceHeightEvaluator;
  normalAt?: (x: number, z: number, out: THREE.Vector3) => THREE.Vector3;
  vegBlendAt?: (x: number, z: number, distFromInner: number, slope: number) => number;
  roadSuppressAt?: (x: number, z: number) => number;
  dryEarthColor?: string;
  slopeClayColor?: string;
  grassTintColor?: string;
  farHazeColor?: string;
  murramAlbedo: THREE.Texture;
  murramNormal: THREE.Texture;
  grassAlbedo?: THREE.Texture;
  grassNormal?: THREE.Texture;
  wetnessUniform?: { value: number };
  customCacheKey?: string;
  /** Optional perimeter clean-murram yard centers (x, z, radius) blended organically per-pixel */
  cleanYardZones?: Array<{ x: number; z: number; radius: number }>;
  /** Enables subtle stylized cultivated agricultural patchwork tones beyond r > 38m (Layer C) */
  hillsidePatchwork?: boolean;
}

/**
 * Builds a seamless outward-expanding perimeter terrain skirt stitched cleanly onto the exact
 * outer border of an inner rectangular/square courtyard ground mesh, morphing smoothly into a
 * circular outer boundary at `outerRadius`. Eliminates overlapping inner/outer rings, z-fighting,
 * height seams, and exposed floating set borders across all courtyards.
 */
export function buildRegionalHorizonSkirt(opts: RegionalSkirtOptions): {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
} {
  const angSegs = opts.angularSegments ?? 88;
  const radRings = opts.radialRings ?? 16;
  const cx = opts.bounds.centerX ?? (opts.bounds.minX + opts.bounds.maxX) * 0.5;
  const cz = opts.bounds.centerZ ?? (opts.bounds.minZ + opts.bounds.maxZ) * 0.5;

  const cDryEarth = new THREE.Color(opts.dryEarthColor ?? '#b97b5d');
  const cSlopeClay = new THREE.Color(opts.slopeClayColor ?? '#a6684c');
  const cGrassTint = new THREE.Color(opts.grassTintColor ?? '#dbe7c8');
  const cFarTone = new THREE.Color(opts.farHazeColor ?? '#92ab78');
  const tmpCol = new THREE.Color();
  const nrmVec = new THREE.Vector3();

  const stride = angSegs + 1;
  const vertCount = stride * radRings;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const vegMasks = new Float32Array(vertCount);
  const roadMasks = new Float32Array(vertCount);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let rIdx = 0; rIdx < radRings; rIdx++) {
    const tLinear = rIdx / (radRings - 1);
    // Concentrate vertex resolution closer to inner border & slopes, expand smoothly outward
    const tCurve = Math.pow(tLinear, 1.38);

    for (let i = 0; i <= angSegs; i++) {
      const ang = (i / angSegs) * Math.PI * 2;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);

      const innerPt = rayExitSquare(cx, cz, dx, dz, opts.bounds);
      const outerX = cx + dx * opts.outerRadius;
      const outerZ = cz + dz * opts.outerRadius;

      const x = THREE.MathUtils.lerp(innerPt.x, outerX, tCurve);
      const z = THREE.MathUtils.lerp(innerPt.z, outerZ, tCurve);
      const y = opts.heightAt(x, z);

      let slope = 0;
      if (opts.normalAt) {
        opts.normalAt(x, z, nrmVec);
        slope = Math.hypot(nrmVec.x, nrmVec.z);
      } else {
        const eps = 0.45;
        const hx1 = opts.heightAt(x - eps, z);
        const hx2 = opts.heightAt(x + eps, z);
        const hz1 = opts.heightAt(x, z - eps);
        const hz2 = opts.heightAt(x, z + eps);
        slope = Math.hypot((hx1 - hx2) / (2 * eps), (hz1 - hz2) / (2 * eps));
      }

      const distFromInner = Math.hypot(x - innerPt.x, z - innerPt.z);
      const roadSuppress = opts.roadSuppressAt ? opts.roadSuppressAt(x, z) : 0;
      let veg = opts.vegBlendAt
        ? opts.vegBlendAt(x, z, distFromInner, slope)
        : THREE.MathUtils.smoothstep(distFromInner, 0.5, 14.0);
      veg = THREE.MathUtils.clamp(veg * (1 - roadSuppress), 0, 1);

      const riserExposure = THREE.MathUtils.smoothstep(slope, 0.28, 0.58) * veg;
      const effectiveVeg = THREE.MathUtils.clamp(veg * (1 - riserExposure * 0.68), 0, 1);

      tmpCol.copy(cDryEarth).lerp(cGrassTint, effectiveVeg * 0.94);
      const macroVar = terrainFbm2D(x * 0.032 + 1.9, z * 0.032 - 2.3, 2, 412);
      tmpCol.lerp(cFarTone, macroVar * effectiveVeg * 0.42);
      tmpCol.lerp(cSlopeClay, riserExposure * 0.58);

      const idx = rIdx * stride + i;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;

      uvs[idx * 2] = x * 0.14;
      uvs[idx * 2 + 1] = z * 0.14;

      vegMasks[idx] = effectiveVeg;
      roadMasks[idx] = roadSuppress;
      colors[idx * 3] = tmpCol.r;
      colors[idx * 3 + 1] = tmpCol.g;
      colors[idx * 3 + 2] = tmpCol.b;
    }
  }

  for (let rIdx = 0; rIdx < radRings - 1; rIdx++) {
    for (let i = 0; i < angSegs; i++) {
      const a = rIdx * stride + i;
      const b = a + 1;
      const c = (rIdx + 1) * stride + i;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aVegMask', new THREE.BufferAttribute(vegMasks, 1));
  geometry.setAttribute('aRoadMask', new THREE.BufferAttribute(roadMasks, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const hasGrass = Boolean(opts.grassAlbedo);
  const wetnessUniform = opts.wetnessUniform ?? { value: 0 };
  const yardZones = opts.cleanYardZones ?? [];
  const yardVecs = yardZones.slice(0, 6).map((y) => new THREE.Vector3(y.x, y.z, y.radius));
  const yardCount = yardVecs.length;
  const usePatchwork = Boolean(opts.hillsidePatchwork);

  const material = new THREE.MeshStandardMaterial({
    roughness: 0.94,
    metalness: 0.0,
    vertexColors: true,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWeatherWetness = wetnessUniform;
    shader.uniforms.uMurramAlbedo = { value: opts.murramAlbedo };
    if (hasGrass) {
      shader.uniforms.uGrassAlbedo = { value: opts.grassAlbedo };
    }
    if (yardCount > 0) {
      shader.uniforms.uCleanYards = { value: yardVecs };
    }
    shader.vertexShader =
      `attribute float aVegMask;\nattribute float aRoadMask;\nvarying float vSkirtVeg;\nvarying float vSkirtRoad;\nvarying vec3 vSkirtWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vSkirtVeg = aVegMask;
        vSkirtRoad = aRoadMask;
        vSkirtWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );
    const yardUniformGlsl =
      yardCount > 0 ? `uniform vec3 uCleanYards[${yardCount}];\n` : '';
    const yardPixelGlsl =
      yardCount > 0
        ? `
          float yardCleanMask = 0.0;
          for (int yi = 0; yi < ${yardCount}; yi++) {
            vec3 yz = uCleanYards[yi];
            float yDist = length(vSkirtWorldPos.xz - yz.xy);
            float yEdge = yz.z + (nMacro - 0.5) * 2.2 + (nMed - 0.5) * 1.1;
            float yw = 1.0 - smoothstep(yEdge * 0.62, yEdge + 1.8, yDist);
            yardCleanMask = max(yardCleanMask, yw);
          }
          `
        : `float yardCleanMask = 0.0;\n`;
    const patchworkGlsl = usePatchwork
      ? `
          float farMix = smoothstep(38.0, 88.0, length(vSkirtWorldPos.xz));
          if (farMix > 0.01) {
            vec2 pwCoord = vSkirtWorldPos.xz * 0.042 + vec2(nMacro * 0.85, nMed * 0.65);
            float patchCell = sNoise2D(floor(pwCoord * 2.2) * 0.37);
            vec3 shambaWarm = vec3(1.10, 1.02, 0.84);
            vec3 fallowCool = vec3(0.84, 0.94, 0.80);
            vec3 patchTint = mix(fallowCool, shambaWarm, smoothstep(0.28, 0.72, patchCell));
            blendedGround *= mix(vec3(1.0), patchTint, farMix * 0.32 * gMask);
          }
          `
      : '';

    shader.fragmentShader =
      `varying float vSkirtVeg;\nvarying float vSkirtRoad;\nvarying vec3 vSkirtWorldPos;\nuniform float uWeatherWetness;\nuniform sampler2D uMurramAlbedo;\n` +
      (hasGrass ? `uniform sampler2D uGrassAlbedo;\n` : '') +
      yardUniformGlsl +
      GROUND_FBM_GLSL +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
          #include <color_fragment>
          float nMacro = sFbm3(vSkirtWorldPos.xz * 0.14 + vec2(2.3, -4.1));
          float nMed = sNoise2D(vSkirtWorldPos.xz * 0.38 - vec2(1.7, 3.3));
          vec3 soilTex = texture2D(uMurramAlbedo, vSkirtWorldPos.xz * 0.425).rgb;
          ${yardPixelGlsl}
          ${
            hasGrass
              ? `
          vec3 turfTex = texture2D(uGrassAlbedo, vSkirtWorldPos.xz * 0.28).rgb;
          float edgeNoise = (nMacro - 0.5) * 0.24 + (nMed - 0.5) * 0.14;
          float effectiveSkirtVeg = clamp(vSkirtVeg * (1.0 - yardCleanMask), 0.0, 1.0);
          float gMask = clamp(smoothstep(0.06, 0.74, effectiveSkirtVeg + edgeNoise), 0.0, 1.0);
          vec3 blendedGround = mix(soilTex, turfTex, gMask);
          `
              : `
          float gMask = clamp(vSkirtVeg * (1.0 - yardCleanMask), 0.0, 1.0);
          vec3 blendedGround = mix(soilTex, vec3(0.45, 0.56, 0.28), gMask);
          `
          }
          ${patchworkGlsl}
          // Subtle laterite corridor tint along outer track extensions & organic soil rim around neighbor yards
          blendedGround = mix(blendedGround, soilTex * vec3(0.90, 0.84, 0.78), max(vSkirtRoad * 0.65, yardCleanMask * 0.35));
          blendedGround *= mix(vec3(0.88, 0.91, 0.83), vec3(1.10, 1.06, 0.94), nMacro * 0.65 + nMed * 0.35);
          diffuseColor.rgb *= blendedGround;
          diffuseColor.rgb *= mix(1.0, 0.7, uWeatherWetness * 0.78);
          `
      );
  };
  material.customProgramCacheKey = () =>
    (opts.customCacheKey ??
      (hasGrass ? `sonko-skirt-splat-${opts.name}` : `sonko-skirt-soil-${opts.name}`)) +
    `-y${yardCount}-p${usePatchwork ? 1 : 0}-v3`;

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = opts.name;
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  mesh.userData.__noCastShadow = true;
  mesh.userData.__noReceiveShadow = true;

  return { mesh, geometry, material };
}

export interface StratifiedRockOptions {
  radius?: number;
  detail?: number;
  seed?: number;
  baseHex?: string;
  warmHex?: string;
  mossHex?: string;
  squashY?: number;
  mossAmount?: number;
}

/**
 * Generates an organic, smooth-shaded geological rock/boulder geometry with stratified ribs,
 * multi-frequency weathering noise, embedded broad base skirt (prevents floating corners on slopes),
 * and crevice/moss vertex coloration.
 */
export function buildStratifiedRockGeometry(opts: StratifiedRockOptions = {}): THREE.BufferGeometry {
  const radius = opts.radius ?? 0.65;
  const detail = opts.detail ?? 2;
  const seed = opts.seed ?? 409;
  const squashY = opts.squashY ?? 0.68;
  const mossAmt = opts.mossAmount ?? 0.58;

  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);

  const cShadow = new THREE.Color('#42332a');
  const cBase = new THREE.Color(opts.baseHex ?? '#6d5849');
  const cWarm = new THREE.Color(opts.warmHex ?? '#967b67');
  const cMoss = new THREE.Color(opts.mossHex ?? '#4e6730');
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    const nDir = vy / Math.max(0.0001, radius); // -1..+1 vertical normalization
    // Multi-frequency geological crags & horizontal sedimentary strata ribs
    const macroN = terrainFbm2D(vx * 1.9 + seed * 0.13, vz * 1.9 - seed * 0.17, 3, seed);
    const strata = Math.sin(vy * (6.2 / radius) + macroN * 2.4) * 0.085;
    const microCrag =
      terrainValueNoise2D(vx * (4.8 / radius) + 7.1, vy * (4.8 / radius) + vz * (4.8 / radius), seed + 31) -
      0.5;

    const disp = 0.78 + macroN * 0.34 + strata + microCrag * 0.14;

    // Broaden lower skirt slightly and gently flatten underside so rock anchors naturally in hillsides
    const skirtFlare = nDir < 0.05 ? 1.0 + Math.abs(Math.min(0, nDir)) * 0.22 : 1.0;
    const lowerFlatten = nDir < -0.25 ? 0.72 : 1.0;

    const nx = vx * disp * skirtFlare * 1.22;
    const ny = (vy * squashY * lowerFlatten + radius * 0.12) * disp;
    const nz = vz * disp * skirtFlare * 1.08;

    pos.setXYZ(i, nx, ny, nz);

    // Vertex color weathering: occluded base -> warm exposed laterite/granite -> upper moss/lichen
    const shadeFactor = THREE.MathUtils.clamp((nDir + 0.65) * 0.65, 0, 1);
    cTmp.copy(cShadow).lerp(cBase, shadeFactor);
    cTmp.lerp(cWarm, THREE.MathUtils.clamp(macroN * 0.85, 0, 1) * shadeFactor);
    const topMoss = THREE.MathUtils.clamp((nDir - 0.18) * 1.9 + (macroN - 0.48) * 0.45, 0, 1) * mossAmt;
    cTmp.lerp(cMoss, topMoss);

    cols[i * 3] = cTmp.r;
    cols[i * 3 + 1] = cTmp.g;
    cols[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const _upAxis = new THREE.Vector3(0, 1, 0);
const _rockNormal = new THREE.Vector3();
const _rockQuat = new THREE.Quaternion();
const _spinQuat = new THREE.Quaternion();

/**
 * Computes a terrain-grounded, slope-aligned transform matrix for a boulder/outcrop
 * with dynamic sink depth proportional to local hillside slope so edges never hover.
 */
export function buildGroundedBoulderMatrix(opts: {
  x: number;
  z: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  rotY: number;
  heightAt: PlaceHeightEvaluator;
  normalAt?: (x: number, z: number, out: THREE.Vector3) => THREE.Vector3;
  baseRadius?: number;
  extraSink?: number;
  outMatrix?: THREE.Matrix4;
}): THREE.Matrix4 {
  const gy = opts.heightAt(opts.x, opts.z);
  if (opts.normalAt) {
    opts.normalAt(opts.x, opts.z, _rockNormal);
  } else {
    const eps = 0.25;
    const hL = opts.heightAt(opts.x - eps, opts.z);
    const hR = opts.heightAt(opts.x + eps, opts.z);
    const hD = opts.heightAt(opts.x, opts.z - eps);
    const hU = opts.heightAt(opts.x, opts.z + eps);
    _rockNormal.set(hL - hR, 2 * eps, hD - hU).normalize();
  }

  // Blend vertical up with 45% terrain slope normal so rock feels settled into hillside rather than tipped over
  _rockNormal.lerp(_upAxis, 0.55).normalize();
  const slope = Math.hypot(_rockNormal.x, _rockNormal.z);

  const radius = opts.baseRadius ?? 0.65;
  const sink =
    radius * opts.scaleY * (0.28 + slope * 0.48) + (opts.extraSink ?? 0.04);

  _rockQuat.setFromUnitVectors(_upAxis, _rockNormal);
  _spinQuat.setFromAxisAngle(_upAxis, opts.rotY);
  _rockQuat.multiply(_spinQuat);

  const mat = opts.outMatrix ?? new THREE.Matrix4();
  mat.compose(
    new THREE.Vector3(opts.x, gy - sink, opts.z),
    _rockQuat,
    new THREE.Vector3(opts.scaleX, opts.scaleY, opts.scaleZ)
  );
  return mat;
}

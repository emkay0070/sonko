/**
 * Reusable Multi-Layer PBR Terrain Surface System (WEF-02R).
 *
 * Location-agnostic terrain foundation designed to be adopted by any independent
 * SONKO courtyard location without inheriting Village Compound layouts.
 *
 * Key engineering guarantees:
 *   - All sRGB hex palette colors are converted through `THREE.Color` to linear
 *     space before binding to shader uniforms — eliminating washed-out pastel
 *     sRGB-as-linear artifacts in Three.js r152+ PBR pipelines.
 *   - Multi-scale rotated world-space texture sampling + GLSL fbm breakup
 *     eliminate obvious tiling grids and artificial boundary rings.
 *   - Supports four independent RGBA splat channels:
 *       R = compacted murram / courtyard / footpath coverage
 *       G = worn track center brightening & compaction
 *       B = dark organic humus / leaf-litter beneath trees & banana groves
 *       A = exposed dark tilled agricultural soil (shambas / garden ridges)
 *   - Optional seamless core courtyard canvas overlay (e.g. BAF-03 Zone 0)
 *     blended smoothly inside a square world-space window.
 *   - Deterministic polar mesh + matching triangle-exact CPU height sampler
 *     guarantee 0.000 m discrepancy between rendered terrain triangles and
 *     avatar / prop / camera grounding across all slopes and pad transitions.
 */

import * as THREE from 'three';
import { GROUND_FBM_GLSL } from './environmentFoundation';

export interface TerrainSurfacePalette {
  /** Deep lush tropical grass (sRGB hex). */
  lushGrassHex: string;
  /** Sun-warmed savanna / dry-patch grass variation (sRGB hex). */
  warmGrassHex: string;
  /** Calm distant hillside green tone (sRGB hex). */
  farHillGrassHex: string;
  /** Authentic reddish-brown iron-oxide murram base (sRGB hex). */
  murramBaseHex: string;
  /** Compacted sunlit ochre-red footpath center (sRGB hex). */
  murramTrackHex: string;
  /** Darker moist laterite edge / shoulder soil (sRGB hex). */
  murramEdgeHex: string;
  /** Exposed dark tilled agricultural soil under shambas (sRGB hex). */
  agriSoilHex: string;
  /** Rich dark organic humus & fallen-leaf mulch beneath canopies (sRGB hex). */
  humusSoilHex: string;
}

export const DEFAULT_UGANDAN_TERRAIN_PALETTE: TerrainSurfacePalette = {
  lushGrassHex: '#466126',
  warmGrassHex: '#737936',
  farHillGrassHex: '#3E572C',
  murramBaseHex: '#9D4F31',
  murramTrackHex: '#B8744B',
  murramEdgeHex: '#763822',
  agriSoilHex: '#633522',
  humusSoilHex: '#3B2F21',
};

export interface TerrainSurfaceMaterialOptions {
  cacheKey: string;
  palette?: Partial<TerrainSurfacePalette>;
  splatTexture: THREE.Texture;
  splatWorldSpan: number;
  splatCenterX?: number;
  splatCenterZ?: number;
  grassAlbedo: THREE.Texture;
  murramAlbedo: THREE.Texture;
  murramNormal?: THREE.Texture;
  normalScale?: number;
  /** Optional seamless core painted courtyard texture (e.g. BAF-03 Zone 0). */
  coreAlbedo?: THREE.Texture;
  coreRoughness?: THREE.Texture;
  coreWorldSpan?: number;
  coreFadeStart?: number;
  coreFadeEnd?: number;
  /** Distance range over which distant grass calms into rolling hillside tone. */
  farHillBlendStart?: number;
  farHillBlendEnd?: number;
  /** Shared live weather wetness uniform (`0` = dry, `1` = soaked rain). */
  wetnessUniform?: { value: number };
}

/**
 * Creates a single-pass `MeshStandardMaterial` with linear-calibrated multi-layer
 * PBR terrain blending, micro-gravel relief, organic footpath verges, canopy
 * humus, tilled shamba soil, and dynamic rain response.
 */
export function createMultiLayerTerrainMaterial(
  opts: TerrainSurfaceMaterialOptions
): THREE.MeshStandardMaterial {
  const pal: TerrainSurfacePalette = {
    ...DEFAULT_UGANDAN_TERRAIN_PALETTE,
    ...opts.palette,
  };

  // THREE.Color parses sRGB hex and stores linear RGB components internally.
  const uLushGrass = { value: new THREE.Color(pal.lushGrassHex) };
  const uWarmGrass = { value: new THREE.Color(pal.warmGrassHex) };
  const uFarHillGrass = { value: new THREE.Color(pal.farHillGrassHex) };
  const uMurramBase = { value: new THREE.Color(pal.murramBaseHex) };
  const uMurramTrack = { value: new THREE.Color(pal.murramTrackHex) };
  const uMurramEdge = { value: new THREE.Color(pal.murramEdgeHex) };
  const uAgriSoil = { value: new THREE.Color(pal.agriSoilHex) };
  const uHumusSoil = { value: new THREE.Color(pal.humusSoilHex) };

  const splatCenterX = opts.splatCenterX ?? 0;
  const splatCenterZ = opts.splatCenterZ ?? 0;
  const splatHalf = opts.splatWorldSpan * 0.5;
  const hasCore = Boolean(opts.coreAlbedo && opts.coreRoughness);
  const coreSpan = opts.coreWorldSpan ?? 28.0;
  const coreFadeStart = opts.coreFadeStart ?? 10.0;
  const coreFadeEnd = opts.coreFadeEnd ?? 13.4;
  const farStart = opts.farHillBlendStart ?? 34.0;
  const farEnd = opts.farHillBlendEnd ?? 150.0;
  const wetnessUniform = opts.wetnessUniform ?? { value: 0 };
  const nScale = opts.normalScale ?? 0.52;

  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.94,
    metalness: 0.0,
    normalMap: opts.murramNormal ?? null,
    normalScale: new THREE.Vector2(nScale, nScale),
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSplat = { value: opts.splatTexture };
    shader.uniforms.uSplatCenter = { value: new THREE.Vector2(splatCenterX, splatCenterZ) };
    shader.uniforms.uSplatSpan = { value: opts.splatWorldSpan };
    shader.uniforms.uSplatHalf = { value: splatHalf };
    shader.uniforms.uGrass = { value: opts.grassAlbedo };
    shader.uniforms.uMurram = { value: opts.murramAlbedo };
    shader.uniforms.uWetness = wetnessUniform;
    shader.uniforms.uLushGrass = uLushGrass;
    shader.uniforms.uWarmGrass = uWarmGrass;
    shader.uniforms.uFarHillGrass = uFarHillGrass;
    shader.uniforms.uMurramBase = uMurramBase;
    shader.uniforms.uMurramTrack = uMurramTrack;
    shader.uniforms.uMurramEdge = uMurramEdge;
    shader.uniforms.uAgriSoil = uAgriSoil;
    shader.uniforms.uHumusSoil = uHumusSoil;
    shader.uniforms.uFarRange = { value: new THREE.Vector2(farStart, farEnd) };

    if (hasCore) {
      shader.uniforms.uCoreAlbedo = { value: opts.coreAlbedo };
      shader.uniforms.uCoreRough = { value: opts.coreRoughness };
      shader.uniforms.uCoreSpan = { value: coreSpan };
      shader.uniforms.uCoreFade = { value: new THREE.Vector2(coreFadeStart, coreFadeEnd) };
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTerrainWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    const coreDecl = hasCore
      ? `uniform sampler2D uCoreAlbedo;
uniform sampler2D uCoreRough;
uniform float uCoreSpan;
uniform vec2 uCoreFade;`
      : '';

    const coreColorBlend = hasCore
      ? `
// Seamless blend of core courtyard painted canvas (e.g. Zone 0 BAF-03)
float coreHalf = uCoreSpan * 0.5;
vec2 coreUv = vec2((wp.x + coreHalf) / uCoreSpan, 1.0 - (wp.y + coreHalf) / uCoreSpan);
float coreEdgeX = 1.0 - smoothstep(uCoreFade.x, uCoreFade.y, abs(wp.x));
float coreEdgeZ = 1.0 - smoothstep(uCoreFade.x, uCoreFade.y, abs(wp.y));
float coreMask = coreEdgeX * coreEdgeZ;
if (coreMask > 0.001) {
  vec3 coreCol = texture2D(uCoreAlbedo, clamp(coreUv, 0.0, 1.0)).rgb;
  // Gently anchor core edges into matching humus/edge tones to erase seam transitions
  groundCol = mix(groundCol, coreCol, coreMask * 0.96);
}`
      : '';

    const coreRoughBlend = hasCore
      ? `
float coreHalfR = uCoreSpan * 0.5;
vec2 coreUvR = vec2((wpR.x + coreHalfR) / uCoreSpan, 1.0 - (wpR.y + coreHalfR) / uCoreSpan);
float coreMaskR = (1.0 - smoothstep(uCoreFade.x, uCoreFade.y, abs(wpR.x)))
                * (1.0 - smoothstep(uCoreFade.x, uCoreFade.y, abs(wpR.y)));
if (coreMaskR > 0.01) {
  rVal = mix(rVal, texture2D(uCoreRough, clamp(coreUvR, 0.0, 1.0)).r, coreMaskR);
}`
      : '';

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTerrainWorldPos;
uniform sampler2D uSplat;
uniform vec2 uSplatCenter;
uniform float uSplatSpan;
uniform float uSplatHalf;
uniform sampler2D uGrass;
uniform sampler2D uMurram;
uniform float uWetness;
uniform vec3 uLushGrass;
uniform vec3 uWarmGrass;
uniform vec3 uFarHillGrass;
uniform vec3 uMurramBase;
uniform vec3 uMurramTrack;
uniform vec3 uMurramEdge;
uniform vec3 uAgriSoil;
uniform vec3 uHumusSoil;
uniform vec2 uFarRange;
${coreDecl}
${GROUND_FBM_GLSL}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 wp = vTerrainWorldPos.xz;
vec2 splatUv = clamp((wp - uSplatCenter + uSplatHalf) / uSplatSpan, 0.0, 1.0);
vec4 splat = texture2D(uSplat, splatUv);
float murramW = splat.r;
float trackW = splat.g;
float humusW = splat.b;
float agriW = splat.a;

// Multi-scale domain-rotated world-space detail sampling (eliminates grid tiling)
float nMacro = sFbm3(wp * 0.048 + vec2(3.7, -2.1));
float nMid = sFbm3(wp * 0.19 - vec2(1.9, 4.3));
float nFine = sNoise2D(wp * 1.15 + vec2(6.2, -3.4));
float nPebble = sNoise2D(wp * 4.8 + vec2(-2.7, 5.1));

vec2 rotWp = mat2(0.80, -0.60, 0.60, 0.80) * wp;
vec3 grassTexA = texture2D(uGrass, wp * 0.23).rgb;
vec3 grassTexB = texture2D(uGrass, rotWp * 0.068 + vec2(0.31, 0.17)).rgb;
float grassLuma = dot(mix(grassTexA, grassTexB, 0.45), vec3(0.299, 0.587, 0.114));
// Normalize texture modulation around 1.0 so calibrated linear palette stays true
float grassDetail = clamp(0.68 + grassLuma * 1.85, 0.62, 1.28);

// Tonal Ugandan grassland variation + subtle hillside agricultural patchwork
float dryPatch = smoothstep(0.30, 0.78, nMacro * 0.72 + nMid * 0.28);
vec3 grassCol = mix(uLushGrass, uWarmGrass, dryPatch * 0.68) * grassDetail;
grassCol *= mix(0.86, 1.14, nFine * 0.5 + nMid * 0.5);

float distOrigin = length(wp);
float hillMix = smoothstep(uFarRange.x, uFarRange.y, distOrigin);
// Subtle distant shamba patchwork keeps far hills rich and organic rather than flat green
float patchNoise = sNoise2D(wp * 0.028 + vec2(nMacro * 1.1, -nMacro * 0.8));
vec3 farTone = mix(uFarHillGrass * 0.88, uWarmGrass * 0.74, smoothstep(0.45, 0.82, patchNoise) * 0.42);
grassCol = mix(grassCol, farTone, hillMix * 0.56);

// Rich reddish-brown Ugandan murram with irregular edge wear & fine laterite pebbles
vec3 murTexA = texture2D(uMurram, wp * 0.29).rgb;
vec3 murTexB = texture2D(uMurram, rotWp * 0.085 + vec2(0.42, 0.21)).rgb;
float murLuma = dot(mix(murTexA, murTexB, 0.40), vec3(0.299, 0.587, 0.114));
float murDetail = clamp(0.74 + murLuma * 1.35, 0.68, 1.26);

// Organic frayed edge breaks up straight/ribbon borders between grass and murram
float edgeNoise = (nMid - 0.5) * 0.30 + (nFine - 0.5) * 0.16;
float murEdge = smoothstep(0.06, 0.82, murramW + edgeNoise * (1.0 - abs(murramW * 2.0 - 1.0)));
float shoulderBand = smoothstep(0.05, 0.42, murEdge) * (1.0 - smoothstep(0.48, 0.92, murEdge));

vec3 murCol = mix(uMurramBase, uMurramTrack, clamp(trackW * 0.78 + nMid * 0.22, 0.0, 1.0));
murCol = mix(murCol, uMurramEdge, shoulderBand * 0.55);
murCol *= murDetail;
// Subtle scattered iron-oxide gravel specks & dry dust flecks on paths and yards
float speck = smoothstep(0.68, 0.92, nPebble);
murCol *= mix(1.0, mix(0.76, 1.18, nFine), speck * 0.38);

vec3 groundCol = mix(grassCol, murCol, murEdge);

// Exposed dark reddish-brown tilled agricultural soil beneath cassava shamba ridges
float agriEdge = smoothstep(0.08, 0.72, agriW + (nFine - 0.5) * 0.18);
if (agriEdge > 0.001) {
  float ridgeMicro = 0.86 + 0.28 * sin(wp.x * 5.2 + wp.y * 2.4 + nFine * 2.5);
  vec3 tilledCol = uAgriSoil * clamp(0.76 + murLuma * 1.2, 0.72, 1.22) * ridgeMicro;
  groundCol = mix(groundCol, tilledCol, agriEdge * 0.90);
}

// Dark organic humus & subtle leaf-litter mulch beneath trees, matooke, and lusuku
float humusEdge = smoothstep(0.06, 0.78, humusW + (nMid - 0.5) * 0.22);
if (humusEdge > 0.001) {
  vec3 litterTint = mix(uHumusSoil, uMurramEdge * 0.55, smoothstep(0.58, 0.88, nFine) * 0.42);
  groundCol = mix(groundCol, litterTint, humusEdge * (0.72 - 0.28 * murEdge));
}

// Subtle fallen-leaf / pebble edge scatter along grassy path shoulders
groundCol = mix(groundCol, uHumusSoil * 1.15, shoulderBand * smoothstep(0.60, 0.86, nFine) * 0.28);

${coreColorBlend}

// Dynamic rain darkening (bare soil & murram darken noticeably more than grass)
float soilMask = clamp(max(murEdge, max(agriEdge, humusEdge * 0.6)), 0.0, 1.0);
groundCol *= mix(1.0, 0.60, uWetness * (0.34 + 0.66 * soilMask));
diffuseColor.rgb *= groundCol;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
vec2 wpR = vTerrainWorldPos.xz;
vec2 sUvR = clamp((wpR - uSplatCenter + uSplatHalf) / uSplatSpan, 0.0, 1.0);
vec4 spR = texture2D(uSplat, sUvR);
float rVal = 0.96;
rVal = mix(rVal, 0.90, spR.r);
rVal = mix(rVal, 0.85, spR.g * spR.r * 0.75);
rVal = mix(rVal, 0.94, spR.b * 0.65);
rVal = mix(rVal, 0.93, spR.a * 0.80);
${coreRoughBlend}
roughnessFactor = mix(rVal, 0.38, uWetness * (0.28 + 0.72 * spR.r));`
      );
  };

  mat.customProgramCacheKey = () =>
    `${opts.cacheKey}-core${hasCore ? 1 : 0}-v1`;

  return mat;
}

// ---------------------------------------------------------------------------
// Deterministic Polar Terrain Geometry + Exact Triangle Height Sampler
// ---------------------------------------------------------------------------

export interface PolarTerrainSpec {
  angularSegs: number;
  radialRings: number;
  outerRadius: number;
  /** Optional custom radial curve `r(t)` for `t ∈ [0, 1]`. */
  radiusAtT?: (t: number, outerRadius: number) => number;
  /** Optional UV world span for planar Zone 0 texture projection. */
  uvWorldSpan?: number;
}

export interface PolarTerrainBuildResult {
  geometry: THREE.BufferGeometry;
  radii: Float32Array;
  angularSegs: number;
  /**
   * Triangle-exact height lookup matching the exact GPU rasterized triangles
   * of `geometry`. Guarantees 0.000 m error for avatar & prop grounding.
   */
  sampleHeightAt: (x: number, z: number) => number;
}

/**
 * Default non-linear radial curve placing high vertex density across Zone 0–2
 * (`r = 0..48m`, ~1.2–2.2m radial spacing) while smoothly reaching `outerRadius`.
 */
export function defaultLivingTerrainRadiusAtT(t: number, outerRadius: number): number {
  return outerRadius * (0.42 * t + 0.58 * Math.pow(t, 2.75));
}

function barycentricTriangleHeight(
  px: number,
  pz: number,
  ax: number,
  az: number,
  ay: number,
  bx: number,
  bz: number,
  by: number,
  cx: number,
  cz: number,
  cy: number
): number {
  const denom = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  if (Math.abs(denom) < 1e-10) {
    return (ay + by + cy) / 3;
  }
  const wA = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / denom;
  const wB = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / denom;
  const wC = 1 - wA - wB;
  return wA * ay + wB * by + wC * cy;
}

/**
 * Builds a seamless polar terrain mesh together with a fast triangle-exact
 * CPU height sampler sharing the exact same vertex grid and diagonal split.
 */
export function buildPolarTerrainWithExactSampler(
  spec: PolarTerrainSpec,
  heightAt: (x: number, z: number) => number
): PolarTerrainBuildResult {
  const angularSegs = spec.angularSegs;
  const radialRings = spec.radialRings;
  const outerRadius = spec.outerRadius;
  const radiusFn = spec.radiusAtT ?? defaultLivingTerrainRadiusAtT;
  const uvSpan = spec.uvWorldSpan ?? 28.0;
  const uvHalf = uvSpan * 0.5;

  const ringCount = radialRings + 1;
  const radii = new Float32Array(ringCount);
  radii[0] = 0;
  for (let r = 1; r <= radialRings; r++) {
    radii[r] = radiusFn(r / radialRings, outerRadius);
  }

  const cosAng = new Float32Array(angularSegs);
  const sinAng = new Float32Array(angularSegs);
  const twoPi = Math.PI * 2;
  for (let a = 0; a < angularSegs; a++) {
    const ang = (a / angularSegs) * twoPi;
    cosAng[a] = Math.cos(ang);
    sinAng[a] = Math.sin(ang);
  }

  const vertCount = 1 + radialRings * angularSegs;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const heights = new Float32Array(vertCount);

  // Center vertex
  const hCenter = heightAt(0, 0);
  positions[0] = 0;
  positions[1] = hCenter;
  positions[2] = 0;
  heights[0] = hCenter;
  uvs[0] = 0.5;
  uvs[1] = 0.5;

  let vi = 1;
  for (let r = 1; r < ringCount; r++) {
    const rad = radii[r];
    for (let a = 0; a < angularSegs; a++) {
      const x = cosAng[a] * rad;
      const z = sinAng[a] * rad;
      const y = heightAt(x, z);
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;
      heights[vi] = y;
      uvs[vi * 2] = (x + uvHalf) / uvSpan;
      uvs[vi * 2 + 1] = 1.0 - (z + uvHalf) / uvSpan;
      vi++;
    }
  }

  const indices: number[] = [];
  // Center fan: (0, 1 + next, 1 + a)
  for (let a = 0; a < angularSegs; a++) {
    const next = (a + 1) % angularSegs;
    indices.push(0, 1 + next, 1 + a);
  }
  // Outer quads: (i00, i01, i11) and (i00, i11, i10)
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

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const sampleHeightAt = (x: number, z: number): number => {
    const dist = Math.hypot(x, z);
    if (dist < 1e-6) return hCenter;
    if (dist >= outerRadius) return heightAt(x, z);

    let ang = Math.atan2(z, x);
    if (ang < 0) ang += twoPi;
    const fSector = (ang / twoPi) * angularSegs;
    const a = Math.floor(fSector) % angularSegs;
    const next = (a + 1) % angularSegs;
    const ca = cosAng[a];
    const sa = sinAng[a];
    const cn = cosAng[next];
    const sn = sinAng[next];

    // Inside center fan triangle (0, 1 + next, 1 + a)
    if (dist <= radii[1]) {
      const r1 = radii[1];
      return barycentricTriangleHeight(
        x,
        z,
        0,
        0,
        hCenter,
        cn * r1,
        sn * r1,
        heights[1 + next],
        ca * r1,
        sa * r1,
        heights[1 + a]
      );
    }

    // Binary search ring index k such that radii[k] <= dist <= radii[k + 1]
    let lo = 1;
    let hi = ringCount - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (radii[mid] <= dist) lo = mid;
      else hi = mid - 1;
    }
    const r0 = radii[lo];
    const r1 = radii[lo + 1];
    const ring0 = 1 + (lo - 1) * angularSegs;
    const ring1 = 1 + lo * angularSegs;

    const i00 = ring0 + a;
    const i01 = ring0 + next;
    const i10 = ring1 + a;
    const i11 = ring1 + next;

    const p00x = ca * r0;
    const p00z = sa * r0;
    const p01x = cn * r0;
    const p01z = sn * r0;
    const p10x = ca * r1;
    const p10z = sa * r1;
    const p11x = cn * r1;
    const p11z = sn * r1;

    // Split diagonal runs from i00 -> i11. Side test selects exact GPU triangle.
    const cross = (p11x - p00x) * (z - p00z) - (p11z - p00z) * (x - p00x);
    if (cross >= 0) {
      // Triangle (i00, i01, i11)
      return barycentricTriangleHeight(
        x,
        z,
        p00x,
        p00z,
        heights[i00],
        p01x,
        p01z,
        heights[i01],
        p11x,
        p11z,
        heights[i11]
      );
    }
    // Triangle (i00, i11, i10)
    return barycentricTriangleHeight(
      x,
      z,
      p00x,
      p00z,
      heights[i00],
      p11x,
      p11z,
      heights[i11],
      p10x,
      p10z,
      heights[i10]
    );
  };

  return { geometry, radii, angularSegs, sampleHeightAt };
}

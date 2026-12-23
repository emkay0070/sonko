import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WorldPlaceId } from '../game/progression';
import {
  buildGroundedBoulderMatrix,
  buildStratifiedRockGeometry,
  terrainFbm2D,
} from './environmentFoundation';
import { isSharedResource, markAsSharedResource } from './modelLoader';
import {
  isInsideAnyCleanCompound,
  isOnMurramRoad,
  NEIGHBORHOOD_COMPOUNDS,
} from './murramRoads';
import { CompoundTextureLibrary } from './pbrTextures';
import { groundHeightAt, groundNormalAt } from './terrain';
import { applyNaturalWindShader } from './treeWind';

import { batchStaticGroupByMaterial, freezeStaticMatrices } from './staticBatching';

export interface DistantWorldRig {
  group: THREE.Group;
  readyPromise: Promise<void>;
  setPlace: (place: WorldPlaceId) => void;
  update?: (camPos?: THREE.Vector3) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export interface TreePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  isFoliage: boolean;
}

export type TreePrototype = TreePart[];

export interface OakTreeLodSet {
  lod0: TreePrototype[];
  lod1: TreePrototype[];
  lod2: TreePrototype[];
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildNormalFromHeight(
  heights: Float32Array,
  w: number,
  h: number,
  strength: number,
  maxAniso: number
): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const dx = (heights[y * w + xm] - heights[y * w + xp]) * strength;
      const dy = (heights[ym * w + x] - heights[yp * w + x]) * strength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (y * w + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function buildBroadleafBarkTextures(maxAniso: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const furrow =
        Math.sin(u * Math.PI * 22 + Math.sin(v * Math.PI * 6) * 1.4) * 0.5 + 0.5;
      const ridge =
        Math.cos(u * Math.PI * 44 + v * Math.PI * 10) * 0.25 + 0.25;
      const grain = hash(x * 13 + y * 57) * 0.14;
      const hVal = furrow * 0.62 + ridge * 0.26 + grain;
      heights[y * size + x] = hVal;

      const lichen = Math.max(0, Math.sin(u * 19 + v * 13) * Math.cos(u * 11 - v * 17) - 0.52);
      const base = 62 + hVal * 54;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, Math.round(base * 1.06 + lichen * 42));
      img.data[idx + 1] = Math.min(255, Math.round(base * 0.88 + lichen * 54));
      img.data[idx + 2] = Math.min(255, Math.round(base * 0.72 + lichen * 26));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const albedoMap = new THREE.CanvasTexture(canvas);
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  albedoMap.needsUpdate = true;

  return {
    albedoMap,
    normalMap: buildNormalFromHeight(heights, size, size, 3.2, maxAniso),
  };
}

function buildBroadleafClusterTextures(maxAniso: number) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  rough.fill(0.58);

  const rng = mulberry32(4109);

  // Paint ~88 densely shingled tropical foliage leaves fanning radially into a lush cloud cluster (no flat sticks)
  const leafCount = 88;
  for (let i = 0; i < leafCount; i++) {
    const ringT = i / (leafCount - 1);
    const rad = Math.sqrt(ringT) * size * 0.34;
    const angPos = i * 2.39996 + (rng() - 0.5) * 0.4;
    const cx = size * 0.5 + Math.cos(angPos) * rad;
    const cy = size * 0.5 + Math.sin(angPos) * rad;

    const ang = angPos + Math.PI * 0.5 + (rng() - 0.5) * 0.9;
    const len = size * (0.14 + (1 - ringT * 0.3) * 0.075 + rng() * 0.05);
    const wid = len * (0.45 + rng() * 0.16);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);

    const shade = ringT;
    const gBase = shade < 0.33 ? '#244d17' : shade < 0.72 ? '#3b6f23' : '#538a2e';
    const gTip = shade < 0.33 ? '#3b6c24' : shade < 0.72 ? '#619835' : '#89bd44';
    const grad = ctx.createLinearGradient(0, -len * 0.5, 0, len * 0.5);
    grad.addColorStop(0, gBase);
    grad.addColorStop(0.62, gTip);
    grad.addColorStop(1, shade > 0.74 ? '#a3ce56' : '#7aa840');

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.52);
    ctx.bezierCurveTo(wid * 0.95, -len * 0.24, wid * 0.88, len * 0.24, 0, len * 0.54);
    ctx.bezierCurveTo(-wid * 0.88, len * 0.24, -wid * 0.95, -len * 0.24, 0, -len * 0.52);
    ctx.closePath();
    ctx.fill();

    // Leaf midrib & lateral veins
    ctx.strokeStyle = 'rgba(182, 212, 114, 0.44)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.46);
    ctx.lineTo(0, len * 0.46);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(36, 58, 20, 0.30)';
    ctx.lineWidth = 1.1;
    for (let v = -2; v <= 2; v++) {
      const vy = v * len * 0.14;
      ctx.beginPath();
      ctx.moveTo(0, vy);
      ctx.lineTo(wid * 0.46, vy + len * 0.1);
      ctx.moveTo(0, vy);
      ctx.lineTo(-wid * 0.46, vy + len * 0.1);
      ctx.stroke();
    }
    ctx.restore();
  }

  const imgData = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i++) {
    const r = imgData.data[i * 4];
    const g = imgData.data[i * 4 + 1];
    const b = imgData.data[i * 4 + 2];
    const a = imgData.data[i * 4 + 3] / 255;
    if (a > 0.1) {
      const lum = (r * 0.25 + g * 0.6 + b * 0.15) / 255;
      heights[i] = lum * 0.85 + ((i % 7) / 7) * 0.08;
      rough[i] = g > r * 1.12 ? THREE.MathUtils.clamp(0.44 + (1 - lum) * 0.18, 0.4, 0.64) : 0.86;
    } else {
      heights[i] = 0;
      rough[i] = 0.7;
    }
  }

  const albedoMap = new THREE.CanvasTexture(canvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  albedoMap.needsUpdate = true;

  const normalMap = buildNormalFromHeight(heights, size, size, 2.3, maxAniso);
  const roughData = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(rough[i] * 255)));
    roughData[i * 4] = v;
    roughData[i * 4 + 1] = v;
    roughData[i * 4 + 2] = v;
    roughData[i * 4 + 3] = 255;
  }
  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  roughnessMap.needsUpdate = true;

  return { albedoMap, normalMap, roughnessMap };
}

function buildTaperedBranchGeometry(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  radialSegs: number,
  tubularSegs: number,
  flareBase = 1.0
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, rStart, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const vert = new THREE.Vector3();
  const vertsPerRing = radialSegs + 1;

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    const baseScale = THREE.MathUtils.lerp(1.0, rEnd / rStart, t);
    const collar =
      flareBase > 1.0 && t < 0.28 ? 1.0 + (flareBase - 1.0) * Math.pow(1 - t / 0.28, 1.55) : 1.0;
    const scale = baseScale * collar;
    for (let j = 0; j < vertsPerRing; j++) {
      const idx = i * vertsPerRing + j;
      vert.fromBufferAttribute(pos, idx);
      vert.sub(center).multiplyScalar(scale).add(center);
      pos.setXYZ(idx, vert.x, vert.y, vert.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function makeCuppedOakSprayCard(size: number, bulge = 0.11): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(size, size, 2, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const half = size * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i) / half;
    const ny = pos.getY(i) / half;
    pos.setZ(i, (1.0 - Math.min(1.4, nx * nx + ny * ny) * 0.65) * bulge);
  }
  g.computeVertexNormals();
  return g;
}

function buildCrossedLeafSprayGeometry(): THREE.BufferGeometry {
  const c1 = makeCuppedOakSprayCard(1.0, 0.1);
  c1.translate(0, 0, 0.05);
  const c2 = makeCuppedOakSprayCard(1.0, 0.1);
  c2.rotateY(Math.PI * 0.5);
  c2.rotateZ(0.24);
  c2.translate(0.05, 0, 0);
  const c3 = makeCuppedOakSprayCard(0.94, 0.095);
  c3.rotateX(Math.PI * 0.36);
  c3.rotateY(0.55);
  c3.translate(0, 0.05, 0);
  const c4 = makeCuppedOakSprayCard(0.9, 0.095);
  c4.rotateX(-Math.PI * 0.42);
  c4.rotateY(-0.5);
  c4.translate(0, -0.04, 0.04);

  const merged = mergeGeometries([c1, c2, c3, c4], false);
  c1.dispose();
  c2.dispose();
  c3.dispose();
  c4.dispose();
  return merged;
}

function buildCrossedLeafSprayLod1Geometry(): THREE.BufferGeometry {
  // 2 crossed single-quad planes (4 tris vs 32 tris at LOD0) for mid-distance volumetric foliage
  const c1 = new THREE.PlaneGeometry(1.06, 1.06, 1, 1);
  const c2 = new THREE.PlaneGeometry(1.02, 1.02, 1, 1);
  c2.rotateY(Math.PI * 0.5);
  c2.rotateZ(0.22);
  const merged = mergeGeometries([c1, c2], false);
  c1.dispose();
  c2.dispose();
  return merged;
}

// Shared module-level cache so procedural East African shade tree prototypes are built once per session
let cachedProceduralOakLodSet: OakTreeLodSet | null = null;
const persistentOakGeos = new Set<THREE.BufferGeometry>();
const persistentOakMats = new Set<THREE.Material>();
const persistentOakTexs = new Set<THREE.Texture>();

/**
 * Generates 6 distinct normalized East African broadleaf shade tree prototypes (LOD0).
 */
export function getProceduralOakTreePrototypes(maxAnisotropy: number): TreePrototype[] {
  return getProceduralOakTreeLodPrototypes(maxAnisotropy).lod0;
}

/**
 * Generates multi-tier procedural East African broadleaf shade tree prototypes:
 * - LOD0 (6 variants): detailed courtyard shade trees
 * - LOD1 (2 canonical variants, ~540 tris): mid-perimeter shade trees (25m..52m)
 * - LOD2 (2 canonical variants, ~125 tris): far hillside / horizon oaks (>52m)
 */
export function getProceduralOakTreeLodPrototypes(maxAnisotropy: number): OakTreeLodSet {
  if (cachedProceduralOakLodSet) {
    return cachedProceduralOakLodSet;
  }

  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const barkTex = buildBroadleafBarkTextures(aniso);
  const leafTex = buildBroadleafClusterTextures(aniso);
  persistentOakTexs.add(barkTex.albedoMap);
  persistentOakTexs.add(barkTex.normalMap);
  persistentOakTexs.add(leafTex.albedoMap);
  persistentOakTexs.add(leafTex.normalMap);
  persistentOakTexs.add(leafTex.roughnessMap);

  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.albedoMap,
    normalMap: barkTex.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughness: 0.92,
    metalness: 0.02,
    vertexColors: true,
  });
  applyNaturalWindShader(barkMat, {
    swayScaleM: 0.095,
    flutterScaleM: 0,
    heightMode: 'worldMeters',
    heightBaseM: 0.25,
    refHeightM: 6.8,
    useModelRoot: false,
    bendExponent: 1.65,
  });

  const foliageMat = new THREE.MeshStandardMaterial({
    map: leafTex.albedoMap,
    normalMap: leafTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: leafTex.roughnessMap,
    roughness: 0.74,
    metalness: 0.01,
    envMapIntensity: 0.16,
    alphaTest: 0.30,
    side: THREE.DoubleSide,
    depthWrite: true,
    vertexColors: true,
  });
  foliageMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec2 vShadeLeafUv;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vShadeLeafUv = uv;
        `
      );
    shader.fragmentShader =
      `varying vec2 vShadeLeafUv;\n` +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          #ifdef DOUBLE_SIDED
            normal *= faceDirection;
          #endif
          `
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * (0.06 + 0.08 * smoothstep(0.22, 0.95, vShadeLeafUv.y));
          `
        );
  };
  foliageMat.customProgramCacheKey = () => 'procedural-shade-tree-foliage-v5';
  applyNaturalWindShader(foliageMat, {
    swayScaleM: 0.095,
    flutterScaleM: 0.028,
    heightMode: 'worldMeters',
    heightBaseM: 0.25,
    refHeightM: 6.8,
    useModelRoot: false,
    bendExponent: 1.65,
  });

  persistentOakMats.add(barkMat);
  persistentOakMats.add(foliageMat);

  const baseSprayGeo = buildCrossedLeafSprayGeometry();
  const prototypes: TreePrototype[] = [];
  const tmpMatrix = new THREE.Matrix4();
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const cDeepCore = new THREE.Color('#385224');
  const cMidCrown = new THREE.Color('#688d3a');
  const cOuterSun = new THREE.Color('#a7c268');
  const cLeafTint = new THREE.Color();

  for (let v = 0; v < 6; v++) {
    const rng = mulberry32(9100 + v * 313);
    const branchGeos: THREE.BufferGeometry[] = [];
    const crownNodes: Array<{ pos: THREE.Vector3; weight: number }> = [];

    // Even-numbered variants skew broader umbrella/acacia; odd variants fuller domed Ficus/shade trees
    const isFlatCrown = v === 2 || v === 4;
    const leanX = (rng() - 0.5) * 0.42;
    const leanZ = (rng() - 0.5) * 0.42;
    const splitY = isFlatCrown ? 2.25 + rng() * 0.45 : 1.9 + rng() * 0.55;
    const treeTopY = isFlatCrown ? 5.15 + rng() * 0.5 : 5.7 + rng() * 0.85;

    // 1. Main curved trunk with flared soil-gripping root collar
    const trunkPts = [
      new THREE.Vector3(0, -0.26, 0),
      new THREE.Vector3(leanX * 0.35, splitY * 0.45, leanZ * 0.35),
      new THREE.Vector3(leanX * 0.85, splitY, leanZ * 0.85),
    ];
    branchGeos.push(buildTaperedBranchGeometry(trunkPts, 0.35, 0.21, 9, 10, 1.46));

    // 2. Surface root buttresses
    const roots = 5 + (v % 2);
    for (let r = 0; r < roots; r++) {
      const a = (r / roots) * Math.PI * 2 + rng() * 0.45;
      branchGeos.push(
        buildTaperedBranchGeometry(
          [
            new THREE.Vector3(Math.cos(a) * 0.14, 0.34, Math.sin(a) * 0.14),
            new THREE.Vector3(Math.cos(a) * 0.46, 0.05, Math.sin(a) * 0.46),
            new THREE.Vector3(Math.cos(a) * 0.82, -0.16, Math.sin(a) * 0.82),
          ],
          0.12,
          0.03,
          6,
          6
        )
      );
    }

    // 3. Primary scaffold limbs, secondary forks & tertiary twig transitions
    const limbCount = 5 + (v % 3 === 0 ? 2 : 1);
    for (let l = 0; l < limbCount; l++) {
      const az = (l / limbCount) * Math.PI * 2 + rng() * 0.5;
      const spread = (isFlatCrown ? 2.25 : 1.75) + rng() * 0.9;
      const tipY = isFlatCrown
        ? splitY + 1.55 + rng() * 0.85
        : splitY + 1.95 + rng() * (treeTopY - splitY - 1.35);
      const start = new THREE.Vector3(leanX * 0.82, splitY - 0.15 + rng() * 0.25, leanZ * 0.82);
      const tip = new THREE.Vector3(start.x + Math.cos(az) * spread, tipY, start.z + Math.sin(az) * spread);
      const mid = start.clone().lerp(tip, 0.52);
      mid.y += isFlatCrown ? 0.18 + rng() * 0.15 : 0.36 + rng() * 0.22;

      branchGeos.push(buildTaperedBranchGeometry([start, mid, tip], 0.16, 0.052, 7, 8));
      crownNodes.push({ pos: mid.clone().lerp(tip, 0.45), weight: 0.75 });
      crownNodes.push({ pos: tip, weight: 1.0 });

      for (let s = 0; s < 2; s++) {
        const branchStart = start.clone().lerp(tip, 0.45 + s * 0.24);
        const subAz = az + (s === 0 ? -0.68 : 0.68) + (rng() - 0.5) * 0.35;
        const subReach = (isFlatCrown ? 1.25 : 0.95) + rng() * 0.7;
        const subTip = branchStart.clone().add(
          new THREE.Vector3(
            Math.cos(subAz) * subReach,
            isFlatCrown ? 0.28 + rng() * 0.45 : 0.55 + rng() * 0.82,
            Math.sin(subAz) * subReach
          )
        );
        const subMid = branchStart.clone().lerp(subTip, 0.5);
        subMid.y += 0.14;
        branchGeos.push(buildTaperedBranchGeometry([branchStart, subMid, subTip], 0.072, 0.022, 5, 6));
        crownNodes.push({ pos: subTip, weight: 1.0 });

        // Fine tertiary twiglet split for organic branch-to-leaf transition
        const twigAz = subAz + (s === 0 ? 0.42 : -0.42);
        const twigTip = subMid.clone().add(
          new THREE.Vector3(
            Math.cos(twigAz) * (0.55 + rng() * 0.42),
            0.22 + rng() * 0.42,
            Math.sin(twigAz) * (0.55 + rng() * 0.42)
          )
        );
        branchGeos.push(buildTaperedBranchGeometry([subMid, twigTip], 0.036, 0.012, 4, 4));
        crownNodes.push({ pos: twigTip, weight: 0.85 });
      }
    }

    // Central crown leader limb & inner crown volume node
    const apexTip = new THREE.Vector3(leanX * 0.9, treeTopY, leanZ * 0.9);
    const leaderMid = new THREE.Vector3(leanX * 0.88, (splitY + treeTopY) * 0.54, leanZ * 0.88);
    branchGeos.push(
      buildTaperedBranchGeometry(
        [new THREE.Vector3(leanX * 0.85, splitY - 0.05, leanZ * 0.85), leaderMid, apexTip],
        0.14,
        0.042,
        6,
        7
      )
    );
    crownNodes.push({ pos: leaderMid, weight: 0.8 });
    crownNodes.push({ pos: apexTip, weight: 1.15 });

    const barkGeo = mergeGeometries(branchGeos, false);
    for (const bg of branchGeos) bg.dispose();
    const bPos = barkGeo.attributes.position as THREE.BufferAttribute;
    const bCols = new Float32Array(bPos.count * 3);
    const cRootDark = new THREE.Color('#6c5848');
    const cBarkLit = new THREE.Color('#ffffff');
    const cBarkMix = new THREE.Color();
    for (let bi = 0; bi < bPos.count; bi++) {
      cBarkMix.copy(cRootDark).lerp(cBarkLit, THREE.MathUtils.smoothstep(bPos.getY(bi), -0.05, 0.52));
      bCols[bi * 3] = cBarkMix.r;
      bCols[bi * 3 + 1] = cBarkMix.g;
      bCols[bi * 3 + 2] = cBarkMix.b;
    }
    barkGeo.setAttribute('color', new THREE.BufferAttribute(bCols, 3));

    // 4. Layered 3-tier volumetric foliage sprays with deep internal crown AO & sunlit rim
    const crownCenter = new THREE.Vector3(leanX * 0.75, (splitY + treeTopY) * 0.56, leanZ * 0.75);
    const foliageGeos: THREE.BufferGeometry[] = [];
    for (const node of crownNodes) {
      const spraysHere = Math.max(4, Math.round(6 * node.weight));
      for (let k = 0; k < spraysHere; k++) {
        const r = 0.18 + Math.pow(rng(), 0.75) * (isFlatCrown ? 1.05 : 0.95);
        const theta = rng() * Math.PI * 2;
        const phi = (rng() - 0.32) * (isFlatCrown ? Math.PI * 0.48 : Math.PI * 0.78);
        tmpPos.set(
          node.pos.x + Math.cos(theta) * Math.cos(phi) * r,
          node.pos.y + Math.sin(phi) * r * (isFlatCrown ? 0.42 : 0.65),
          node.pos.z + Math.sin(theta) * Math.cos(phi) * r
        );
        tmpEuler.set((rng() - 0.5) * 0.95, rng() * Math.PI * 2, (rng() - 0.5) * 0.95);
        tmpQuat.setFromEuler(tmpEuler);
        const sc = (0.82 + rng() * 0.68) * (0.9 + node.weight * 0.14);
        tmpScale.set(sc, sc * (isFlatCrown ? 0.84 : 0.96), sc);
        tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);

        const spray = baseSprayGeo.clone();
        spray.applyMatrix4(tmpMatrix);

        const distFromCore = tmpPos.distanceTo(crownCenter);
        const heightRatio = THREE.MathUtils.clamp((tmpPos.y - splitY) / Math.max(0.5, treeTopY - splitY + 0.4), 0, 1);
        const sunExpose = THREE.MathUtils.clamp((distFromCore / 2.95) * 0.58 + heightRatio * 0.48, 0.08, 1.0);
        if (sunExpose < 0.5) {
          cLeafTint.copy(cDeepCore).lerp(cMidCrown, sunExpose * 2.0);
        } else {
          cLeafTint.copy(cMidCrown).lerp(cOuterSun, (sunExpose - 0.5) * 2.0);
        }
        const vertCount = spray.attributes.position.count;
        const cols = new Float32Array(vertCount * 3);
        for (let ci = 0; ci < vertCount; ci++) {
          cols[ci * 3] = cLeafTint.r;
          cols[ci * 3 + 1] = cLeafTint.g;
          cols[ci * 3 + 2] = cLeafTint.b;
        }
        spray.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        foliageGeos.push(spray);
      }
    }

    const foliageGeo = mergeGeometries(foliageGeos, false);
    for (const fg of foliageGeos) fg.dispose();

    // Blend foliage normals radially outward from crown center to soften intersecting planes
    const fPos = foliageGeo.attributes.position as THREE.BufferAttribute;
    const fNrm = foliageGeo.attributes.normal as THREE.BufferAttribute;
    const outDir = new THREE.Vector3();
    const curNrm = new THREE.Vector3();
    for (let fi = 0; fi < fPos.count; fi++) {
      outDir.set(
        fPos.getX(fi) - crownCenter.x,
        fPos.getY(fi) - crownCenter.y,
        fPos.getZ(fi) - crownCenter.z
      );
      if (outDir.lengthSq() > 1e-5) outDir.normalize();
      else outDir.set(0, 1, 0);
      curNrm.fromBufferAttribute(fNrm, fi).lerp(outDir, 0.86).normalize();
      fNrm.setXYZ(fi, curNrm.x, curNrm.y, curNrm.z);
    }

    // Normalize both parts together so base sits at y = 0 and total height = 1.0
    barkGeo.computeBoundingBox();
    foliageGeo.computeBoundingBox();
    const totalBox = new THREE.Box3();
    if (barkGeo.boundingBox) totalBox.union(barkGeo.boundingBox);
    if (foliageGeo.boundingBox) totalBox.union(foliageGeo.boundingBox);
    const center = totalBox.getCenter(new THREE.Vector3());
    const size = totalBox.getSize(new THREE.Vector3());
    const normScale = 1 / Math.max(0.05, size.y);

    for (const g of [barkGeo, foliageGeo]) {
      g.translate(-center.x, -totalBox.min.y, -center.z);
      g.scale(normScale, normScale, normScale);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      persistentOakGeos.add(g);
    }

    prototypes.push([
      { geometry: barkGeo, material: barkMat, isFoliage: false },
      { geometry: foliageGeo, material: foliageMat, isFoliage: true },
    ]);
  }

  baseSprayGeo.dispose();

  // Build LOD1 (2 canonical silhouettes: 0=Domed Ficus shade, 1=Flat-top Savannah Acacia, ~540 tris)
  // and LOD2 (~125 tris) for mid/far woodland rings.
  const lod1SprayGeo = buildCrossedLeafSprayLod1Geometry();
  const lod1Protos: TreePrototype[] = [];
  const lod2Protos: TreePrototype[] = [];

  for (let v = 0; v < 2; v++) {
    const isFlatCrown = v === 1;
    const rng1 = mulberry32(9500 + v * 313);
    const branchGeos1: THREE.BufferGeometry[] = [];
    const crownNodes1: Array<{ pos: THREE.Vector3; weight: number }> = [];

    const leanX = (rng1() - 0.5) * 0.34;
    const leanZ = (rng1() - 0.5) * 0.34;
    const splitY = isFlatCrown ? 2.3 : 1.95;
    const treeTopY = isFlatCrown ? 5.2 : 5.9;

    branchGeos1.push(
      buildTaperedBranchGeometry(
        [
          new THREE.Vector3(0, -0.24, 0),
          new THREE.Vector3(leanX * 0.4, splitY * 0.5, leanZ * 0.4),
          new THREE.Vector3(leanX * 0.85, splitY, leanZ * 0.85),
        ],
        0.35,
        0.2,
        6,
        4,
        1.4
      )
    );

    const limbCount1 = 5;
    for (let l = 0; l < limbCount1; l++) {
      const az = (l / limbCount1) * Math.PI * 2 + rng1() * 0.45;
      const spread = (isFlatCrown ? 2.3 : 1.8) + rng1() * 0.65;
      const tipY = isFlatCrown ? splitY + 1.65 + rng1() * 0.65 : splitY + 2.0 + rng1() * 1.1;
      const start = new THREE.Vector3(leanX * 0.82, splitY - 0.1, leanZ * 0.82);
      const tip = new THREE.Vector3(start.x + Math.cos(az) * spread, tipY, start.z + Math.sin(az) * spread);
      const mid = start.clone().lerp(tip, 0.54);
      mid.y += isFlatCrown ? 0.2 : 0.38;
      branchGeos1.push(buildTaperedBranchGeometry([start, mid, tip], 0.15, 0.048, 4, 2));
      crownNodes1.push({ pos: mid.clone().lerp(tip, 0.45), weight: 0.78 });
      crownNodes1.push({ pos: tip, weight: 1.0 });

      const subAz = az + (l % 2 === 0 ? -0.62 : 0.62);
      const subTip = mid.clone().add(
        new THREE.Vector3(
          Math.cos(subAz) * (isFlatCrown ? 1.25 : 0.98),
          isFlatCrown ? 0.35 : 0.68,
          Math.sin(subAz) * (isFlatCrown ? 1.25 : 0.98)
        )
      );
      branchGeos1.push(buildTaperedBranchGeometry([mid, subTip], 0.068, 0.022, 3, 1));
      crownNodes1.push({ pos: subTip, weight: 0.92 });
    }
    const apexTip1 = new THREE.Vector3(leanX * 0.9, treeTopY, leanZ * 0.9);
    branchGeos1.push(
      buildTaperedBranchGeometry(
        [new THREE.Vector3(leanX * 0.85, splitY - 0.05, leanZ * 0.85), apexTip1],
        0.13,
        0.042,
        4,
        2
      )
    );
    crownNodes1.push({ pos: apexTip1, weight: 1.1 });

    const barkGeo1 = mergeGeometries(branchGeos1, false);
    for (const bg of branchGeos1) bg.dispose();
    const bPos1 = barkGeo1.attributes.position as THREE.BufferAttribute;
    const bCols1 = new Float32Array(bPos1.count * 3);
    const cRootDark = new THREE.Color('#6c5848');
    const cBarkLit = new THREE.Color('#ffffff');
    const cBarkMix = new THREE.Color();
    for (let bi = 0; bi < bPos1.count; bi++) {
      cBarkMix.copy(cRootDark).lerp(cBarkLit, THREE.MathUtils.smoothstep(bPos1.getY(bi), -0.05, 0.52));
      bCols1[bi * 3] = cBarkMix.r;
      bCols1[bi * 3 + 1] = cBarkMix.g;
      bCols1[bi * 3 + 2] = cBarkMix.b;
    }
    barkGeo1.setAttribute('color', new THREE.BufferAttribute(bCols1, 3));

    const crownCenter1 = new THREE.Vector3(leanX * 0.75, (splitY + treeTopY) * 0.56, leanZ * 0.75);
    const foliageGeos1: THREE.BufferGeometry[] = [];
    for (const node of crownNodes1) {
      const spraysHere = Math.max(3, Math.round(4.5 * node.weight));
      for (let k = 0; k < spraysHere; k++) {
        const r = 0.2 + Math.pow(rng1(), 0.75) * (isFlatCrown ? 1.15 : 1.0);
        const theta = rng1() * Math.PI * 2;
        const phi = (rng1() - 0.3) * (isFlatCrown ? Math.PI * 0.44 : Math.PI * 0.72);
        tmpPos.set(
          node.pos.x + Math.cos(theta) * Math.cos(phi) * r,
          node.pos.y + Math.sin(phi) * r * (isFlatCrown ? 0.42 : 0.65),
          node.pos.z + Math.sin(theta) * Math.cos(phi) * r
        );
        tmpEuler.set((rng1() - 0.5) * 0.85, rng1() * Math.PI * 2, (rng1() - 0.5) * 0.85);
        tmpQuat.setFromEuler(tmpEuler);
        const sc = (1.0 + rng1() * 0.65) * (0.9 + node.weight * 0.14);
        tmpScale.set(sc, sc * (isFlatCrown ? 0.84 : 0.96), sc);
        tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);

        const spray = lod1SprayGeo.clone();
        spray.applyMatrix4(tmpMatrix);
        const distFromCore = tmpPos.distanceTo(crownCenter1);
        const heightRatio = THREE.MathUtils.clamp((tmpPos.y - splitY) / Math.max(0.5, treeTopY - splitY + 0.4), 0, 1);
        const sunExpose = THREE.MathUtils.clamp((distFromCore / 2.95) * 0.58 + heightRatio * 0.48, 0.08, 1.0);
        if (sunExpose < 0.5) cLeafTint.copy(cDeepCore).lerp(cMidCrown, sunExpose * 2.0);
        else cLeafTint.copy(cMidCrown).lerp(cOuterSun, (sunExpose - 0.5) * 2.0);
        const vertCount = spray.attributes.position.count;
        const cols = new Float32Array(vertCount * 3);
        for (let ci = 0; ci < vertCount; ci++) {
          cols[ci * 3] = cLeafTint.r;
          cols[ci * 3 + 1] = cLeafTint.g;
          cols[ci * 3 + 2] = cLeafTint.b;
        }
        spray.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        foliageGeos1.push(spray);
      }
    }

    const foliageGeo1 = mergeGeometries(foliageGeos1, false);
    for (const fg of foliageGeos1) fg.dispose();
    const fPos1 = foliageGeo1.attributes.position as THREE.BufferAttribute;
    const fNrm1 = foliageGeo1.attributes.normal as THREE.BufferAttribute;
    const outDir1 = new THREE.Vector3();
    const curNrm1 = new THREE.Vector3();
    for (let fi = 0; fi < fPos1.count; fi++) {
      outDir1.set(fPos1.getX(fi) - crownCenter1.x, fPos1.getY(fi) - crownCenter1.y, fPos1.getZ(fi) - crownCenter1.z);
      if (outDir1.lengthSq() > 1e-5) outDir1.normalize();
      else outDir1.set(0, 1, 0);
      curNrm1.fromBufferAttribute(fNrm1, fi).lerp(outDir1, 0.86).normalize();
      fNrm1.setXYZ(fi, curNrm1.x, curNrm1.y, curNrm1.z);
    }

    barkGeo1.computeBoundingBox();
    foliageGeo1.computeBoundingBox();
    const totalBox1 = new THREE.Box3();
    if (barkGeo1.boundingBox) totalBox1.union(barkGeo1.boundingBox);
    if (foliageGeo1.boundingBox) totalBox1.union(foliageGeo1.boundingBox);
    const center1 = totalBox1.getCenter(new THREE.Vector3());
    const size1 = totalBox1.getSize(new THREE.Vector3());
    const normScale1 = 1 / Math.max(0.05, size1.y);
    for (const g of [barkGeo1, foliageGeo1]) {
      g.translate(-center1.x, -totalBox1.min.y, -center1.z);
      g.scale(normScale1, normScale1, normScale1);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      persistentOakGeos.add(g);
    }
    lod1Protos.push([
      { geometry: barkGeo1, material: barkMat, isFoliage: false },
      { geometry: foliageGeo1, material: foliageMat, isFoliage: true },
    ]);

    // LOD2: 4-sided trunk + 4 short forks (~60 bark tris) + ~28 crossed volumetric crown quads (~56 foliage tris)
    const branchGeos2: THREE.BufferGeometry[] = [];
    branchGeos2.push(
      buildTaperedBranchGeometry(
        [
          new THREE.Vector3(0, -0.24, 0),
          new THREE.Vector3(leanX * 0.45, splitY * 0.55, leanZ * 0.45),
          new THREE.Vector3(leanX * 0.85, splitY, leanZ * 0.85),
        ],
        0.34,
        0.2,
        4,
        2,
        1.35
      )
    );
    const forkCoords: THREE.Vector3[] = [];
    for (let f = 0; f < 4; f++) {
      const az = (f / 4) * Math.PI * 2 + (isFlatCrown ? 0.4 : 0.15);
      const reach = isFlatCrown ? 2.1 : 1.55;
      const tipY = isFlatCrown ? splitY + 1.45 : splitY + 1.85;
      const start = new THREE.Vector3(leanX * 0.82, splitY - 0.1, leanZ * 0.82);
      const tip = new THREE.Vector3(start.x + Math.cos(az) * reach, tipY, start.z + Math.sin(az) * reach);
      branchGeos2.push(buildTaperedBranchGeometry([start, tip], 0.14, 0.045, 3, 1));
      forkCoords.push(tip);
    }
    const barkGeo2 = mergeGeometries(branchGeos2, false);
    for (const bg of branchGeos2) bg.dispose();
    const bPos2 = barkGeo2.attributes.position as THREE.BufferAttribute;
    const bCols2 = new Float32Array(bPos2.count * 3);
    for (let bi = 0; bi < bPos2.count; bi++) {
      cBarkMix.copy(cRootDark).lerp(cBarkLit, THREE.MathUtils.smoothstep(bPos2.getY(bi), -0.05, 0.52));
      bCols2[bi * 3] = cBarkMix.r;
      bCols2[bi * 3 + 1] = cBarkMix.g;
      bCols2[bi * 3 + 2] = cBarkMix.b;
    }
    barkGeo2.setAttribute('color', new THREE.BufferAttribute(bCols2, 3));

    const singleQuad = new THREE.PlaneGeometry(1, 1, 1, 1);
    const foliageGeos2: THREE.BufferGeometry[] = [];
    const crownSlots = [
      ...forkCoords.map((p) => ({ pos: p, sc: isFlatCrown ? 2.45 : 2.25 })),
      { pos: new THREE.Vector3(leanX * 0.8, treeTopY * 0.88, leanZ * 0.8), sc: isFlatCrown ? 2.65 : 2.5 },
      { pos: new THREE.Vector3(leanX * 0.65, (splitY + treeTopY) * 0.52, leanZ * 0.65), sc: 2.2 },
    ];
    for (let sIdx = 0; sIdx < crownSlots.length; sIdx++) {
      const slot = crownSlots[sIdx];
      const planes = sIdx >= 4 ? 6 : 4;
      for (let p = 0; p < planes; p++) {
        const yaw = (p / planes) * Math.PI + sIdx * 0.45;
        const tilt = p % 2 === 0 ? 0.35 : -0.82;
        tmpPos.set(
          slot.pos.x + (rng1() - 0.5) * 0.45,
          slot.pos.y + (rng1() - 0.42) * 0.35,
          slot.pos.z + (rng1() - 0.5) * 0.45
        );
        tmpEuler.set(tilt, yaw, (rng1() - 0.5) * 0.3);
        tmpQuat.setFromEuler(tmpEuler);
        tmpScale.set(slot.sc, slot.sc * (isFlatCrown ? 0.72 : 0.9), slot.sc);
        tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
        const card = singleQuad.clone();
        card.applyMatrix4(tmpMatrix);

        const distFromCore = tmpPos.distanceTo(crownCenter1);
        const heightRatio = THREE.MathUtils.clamp((tmpPos.y - splitY) / Math.max(0.5, treeTopY - splitY + 0.4), 0, 1);
        const sunExpose = THREE.MathUtils.clamp((distFromCore / 2.8) * 0.55 + heightRatio * 0.5, 0.14, 1.0);
        if (sunExpose < 0.5) cLeafTint.copy(cDeepCore).lerp(cMidCrown, sunExpose * 2.0);
        else cLeafTint.copy(cMidCrown).lerp(cOuterSun, (sunExpose - 0.5) * 2.0);
        const cols = new Float32Array(card.attributes.position.count * 3);
        for (let ci = 0; ci < card.attributes.position.count; ci++) {
          cols[ci * 3] = cLeafTint.r;
          cols[ci * 3 + 1] = cLeafTint.g;
          cols[ci * 3 + 2] = cLeafTint.b;
        }
        card.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        foliageGeos2.push(card);
      }
    }
    singleQuad.dispose();

    const foliageGeo2 = mergeGeometries(foliageGeos2, false);
    for (const fg of foliageGeos2) fg.dispose();
    const fPos2 = foliageGeo2.attributes.position as THREE.BufferAttribute;
    const fNrm2 = foliageGeo2.attributes.normal as THREE.BufferAttribute;
    const outDir2 = new THREE.Vector3();
    for (let fi = 0; fi < fPos2.count; fi++) {
      outDir2.set(fPos2.getX(fi) - crownCenter1.x, fPos2.getY(fi) - crownCenter1.y, fPos2.getZ(fi) - crownCenter1.z);
      if (outDir2.lengthSq() > 1e-5) outDir2.normalize();
      else outDir2.set(0, 1, 0);
      fNrm2.setXYZ(fi, outDir2.x, outDir2.y, outDir2.z);
    }

    barkGeo2.computeBoundingBox();
    foliageGeo2.computeBoundingBox();
    const totalBox2 = new THREE.Box3();
    if (barkGeo2.boundingBox) totalBox2.union(barkGeo2.boundingBox);
    if (foliageGeo2.boundingBox) totalBox2.union(foliageGeo2.boundingBox);
    const center2 = totalBox2.getCenter(new THREE.Vector3());
    const size2 = totalBox2.getSize(new THREE.Vector3());
    const normScale2 = 1 / Math.max(0.05, size2.y);
    for (const g of [barkGeo2, foliageGeo2]) {
      g.translate(-center2.x, -totalBox2.min.y, -center2.z);
      g.scale(normScale2, normScale2, normScale2);
      g.computeBoundingBox();
      g.computeBoundingSphere();
      persistentOakGeos.add(g);
    }
    lod2Protos.push([
      { geometry: barkGeo2, material: barkMat, isFoliage: false },
      { geometry: foliageGeo2, material: foliageMat, isFoliage: true },
    ]);
  }

  lod1SprayGeo.dispose();

  for (const g of persistentOakGeos) markAsSharedResource(g);
  for (const m of persistentOakMats) markAsSharedResource(m);
  for (const t of persistentOakTexs) markAsSharedResource(t);

  cachedProceduralOakLodSet = { lod0: prototypes, lod1: lod1Protos, lod2: lod2Protos };
  return cachedProceduralOakLodSet;
}

export function buildDistantWorldSurroundings(options: {
  isSoftwareGl: boolean;
  shadowsEnabled: () => boolean;
  maxAnisotropy: number;
  textures?: CompoundTextureLibrary;
  includeKampala?: boolean;
  includeLakeIslands?: boolean;
  includeInlandRidges?: boolean;
}): DistantWorldRig {
  const includeKampala = options.includeKampala ?? true;
  const includeLakeIslands = options.includeLakeIslands ?? true;
  const includeInlandRidges = options.includeInlandRidges ?? true;

  const group = new THREE.Group();
  group.name = 'DistantWorldHorizon';

  let disposed = false;
  let activePlace: WorldPlaceId = 'kampala_compound';
  const trackedGeos = new Set<THREE.BufferGeometry>();
  const trackedMats = new Set<THREE.Material>();
  const trackedTexs = new Set<THREE.Texture>();

  // Subgroups separating Kampala-anchored hillside props from shared regional horizon rings
  const kampalaPropsGroup = new THREE.Group();
  const kampalaNorthGroup = new THREE.Group();
  const islandGroup = new THREE.Group();
  const coastalHeadlandGroup = new THREE.Group();
  const southRidgeGroup = new THREE.Group();
  const northRidgeGroup = new THREE.Group();
  const outerMistRidgeGroup = new THREE.Group();
  group.add(
    outerMistRidgeGroup,
    southRidgeGroup,
    northRidgeGroup,
    coastalHeadlandGroup,
    islandGroup,
    kampalaPropsGroup,
    kampalaNorthGroup
  );

  const ridgeMaterials: THREE.MeshStandardMaterial[] = [];

  // 1. Multi-Layered Smooth Rolling Ugandan Horizon Hills (inner skirt edge -> 185m -> 315m highland mist)
  const buildMountainRidges = (
    target: THREE.Group,
    startDeg: number,
    endDeg: number,
    opts: {
      radii: number[];
      segments?: number;
      baseElevation?: number;
      amplitudeScale?: number;
      conformFloor?: boolean;
      cFoothill?: string;
      cLush?: string;
      cRidge?: string;
      cMist?: string;
      seed?: number;
    }
  ) => {
    const segments = opts.segments ?? 144;
    const radii = opts.radii;
    const radialRings = radii.length;
    const seed = opts.seed ?? 501;
    const verts: number[] = [];
    const cols: number[] = [];
    const indices: number[] = [];

    const cFoothill = new THREE.Color(opts.cFoothill ?? '#7b543b');
    const cLush = new THREE.Color(opts.cLush ?? '#587139');
    const cRidge = new THREE.Color(opts.cRidge ?? '#6b824f');
    const cMist = new THREE.Color(opts.cMist ?? '#a4b28f');
    const tmp = new THREE.Color();

    const hillElevation = (wx: number, wz: number, ang: number, tRad: number): number => {
      const dome = Math.sin(tRad * Math.PI);
      const fbmVal = terrainFbm2D(wx * 0.014 + 4.2, wz * 0.014 - 3.1, 3, seed);
      const ridgeWaves =
        (opts.baseElevation ?? 14.0) +
        Math.sin(ang * 3.0 + 0.6) * 5.2 +
        Math.cos(ang * 5.0 - 1.1) * 3.6 +
        (fbmVal - 0.5) * 11.5;
      return dome * ridgeWaves * (opts.amplitudeScale ?? 1.0);
    };

    const stride = segments + 1;
    for (let rIdx = 0; rIdx < radialRings; rIdx++) {
      const tRad = rIdx / (radialRings - 1);
      const rad = radii[rIdx];
      for (let i = 0; i <= segments; i++) {
        const deg = THREE.MathUtils.lerp(startDeg, endDeg, i / segments);
        const ang = THREE.MathUtils.degToRad(deg);
        const wx = Math.cos(ang) * rad;
        const wz = Math.sin(ang) * rad;

        const baseFloorY = opts.conformFloor
          ? groundHeightAt(wx, wz) - 0.5
          : -2.4;
        const crestH = hillElevation(wx, wz, ang, tRad);
        const crestBlend = Math.sin(tRad * Math.PI * 0.88);
        const wy = THREE.MathUtils.lerp(baseFloorY, Math.max(baseFloorY, crestH), crestBlend);
        verts.push(wx, wy, wz);

        tmp.copy(cFoothill).lerp(cLush, Math.min(1, tRad * 2.1));
        if (tRad > 0.32) {
          tmp.lerp(cRidge, Math.min(1, (tRad - 0.32) * 1.45));
        }
        const mistBlend = Math.min(
          0.76,
          Math.max(0, (tRad - 0.38) * 1.05) + Math.max(0, (wy - 12.0) * 0.022)
        );
        tmp.lerp(cMist, mistBlend);
        cols.push(tmp.r, tmp.g, tmp.b);
      }
    }

    for (let rIdx = 0; rIdx < radialRings - 1; rIdx++) {
      for (let i = 0; i < segments; i++) {
        const a = rIdx * stride + i;
        const b = a + 1;
        const c = (rIdx + 1) * stride + i;
        const d = c + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const ridgeGeo = new THREE.BufferGeometry();
    ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    ridgeGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    ridgeGeo.setIndex(indices);
    ridgeGeo.computeVertexNormals();
    trackedGeos.add(ridgeGeo);

    const ridgeMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      flatShading: false,
    });
    trackedMats.add(ridgeMat);
    ridgeMaterials.push(ridgeMat);
    const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridgeMesh.castShadow = false;
    ridgeMesh.receiveShadow = false;
    target.add(ridgeMesh);
  };

  if (includeInlandRidges) {
    // Primary mid-to-far valley foothills ring (overlaps skirt gracefully below surface, rising smoothly above rim)
    buildMountainRidges(southRidgeGroup, -22, 202, {
      radii: [68, 92, 120, 152, 186, 218],
      segments: 144,
      baseElevation: 24.5,
      amplitudeScale: 1.05,
      conformFloor: false,
      seed: 511,
    });
    buildMountainRidges(northRidgeGroup, 198, 342, {
      radii: [68, 92, 120, 152, 186, 218],
      segments: 96,
      baseElevation: 24.5,
      amplitudeScale: 1.05,
      conformFloor: false,
      seed: 511,
    });

    // Far atmospheric highland ridge backdrop (r = 164m -> 340m) giving warm layered Ugandan horizon
    buildMountainRidges(outerMistRidgeGroup, 0, 360, {
      radii: [164, 204, 248, 294, 340],
      segments: 144,
      baseElevation: 34.0,
      amplitudeScale: 1.22,
      conformFloor: false,
      cFoothill: '#64794b',
      cLush: '#6f855c',
      cRidge: '#879a79',
      cMist: '#b8c3a5',
      seed: 787,
    });
  }

  if (includeLakeIslands) {
    // Curved tropical headland ridges embracing the landward flanks of Entebbe Cove (+Z & ±X)
    buildMountainRidges(coastalHeadlandGroup, -14, 194, {
      radii: [88, 118, 154, 194, 232],
      segments: 112,
      baseElevation: 10.5,
      amplitudeScale: 0.92,
      conformFloor: false,
      cFoothill: '#7a7558',
      cLush: '#496e3b',
      cRidge: '#5d8356',
      cMist: '#9dc6dc',
      seed: 613,
    });
  }

  // 1B. Smooth Multi-Ring Distant Green Lake Victoria Ssese Islands & Sandbar Shoals
  const buildLakeIslands = (target: THREE.Group) => {
    const angSegs = 84;
    const radSegs = 9;
    const startDeg = 184;
    const endDeg = 356;

    const verts: number[] = [];
    const cols: number[] = [];
    const indices: number[] = [];

    const cShallowSand = new THREE.Color('#c8be9e');
    const cShoreForest = new THREE.Color('#4d6b42');
    const cMidForest = new THREE.Color('#5a7a5c');
    const cHazeCrest = new THREE.Color('#8fb2be');
    const tmp = new THREE.Color();

    const radialOffsets = [-32, -20, -10, -3, 0, 6, 15, 28, 42];
    const stride = angSegs + 1;

    for (let rIdx = 0; rIdx < radSegs; rIdx++) {
      const tCross = rIdx / (radSegs - 1); // 0 (near shore) -> 1 (far side)
      // Smooth curved cross-section: flat submerged approach -> gentle coastal slope -> rounded wooded crown
      const profileLift = Math.pow(Math.sin(tCross * Math.PI), 1.35);

      for (let i = 0; i <= angSegs; i++) {
        const u = i / angSegs;
        const deg = THREE.MathUtils.lerp(startDeg, endDeg, u);
        const ang = THREE.MathUtils.degToRad(deg);

        // Two distinct organic archipelago clusters across Lake Victoria horizon
        const westIsland =
          Math.exp(-Math.pow((u - 0.27) / 0.16, 2)) * 5.8 +
          Math.exp(-Math.pow((u - 0.42) / 0.11, 2)) * 3.1;
        const eastIsland =
          Math.exp(-Math.pow((u - 0.72) / 0.18, 2)) * 5.2 +
          Math.exp(-Math.pow((u - 0.58) / 0.09, 2)) * 2.2;
        const fbm = terrainFbm2D(u * 9.5 + 1.4, tCross * 2.5 - 0.8, 3, 941);
        const ridgeHeight = (westIsland + eastIsland) * (0.72 + fbm * 0.55);

        const baseRadius = 158 + Math.sin(u * Math.PI * 2.2) * 14 + (fbm - 0.5) * 10;
        const rad = baseRadius + radialOffsets[rIdx];
        const wx = Math.cos(ang) * rad;
        const wz = Math.sin(ang) * rad;

        const wy = -1.65 + profileLift * (ridgeHeight * 1.45);
        verts.push(wx, wy, wz);

        if (wy < 0.22) {
          tmp.copy(cShallowSand).lerp(cShoreForest, THREE.MathUtils.clamp((wy + 0.4) / 0.65, 0, 1));
        } else {
          tmp
            .copy(cShoreForest)
            .lerp(cMidForest, THREE.MathUtils.clamp((wy - 0.2) / 2.6, 0, 1))
            .lerp(cHazeCrest, THREE.MathUtils.clamp((wy - 1.2) / 4.8 + tCross * 0.32, 0, 0.78));
        }
        cols.push(tmp.r, tmp.g, tmp.b);
      }
    }

    for (let rIdx = 0; rIdx < radSegs - 1; rIdx++) {
      for (let i = 0; i < angSegs; i++) {
        const a = rIdx * stride + i;
        const b = a + 1;
        const c = (rIdx + 1) * stride + i;
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }

    const islGeo = new THREE.BufferGeometry();
    islGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    islGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    islGeo.setIndex(indices);
    islGeo.computeVertexNormals();
    trackedGeos.add(islGeo);

    const islMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: false,
    });
    trackedMats.add(islMat);
    const islMesh = new THREE.Mesh(islGeo, islMat);
    islMesh.name = 'LakeVictoriaDistantIslands';
    islMesh.castShadow = false;
    islMesh.receiveShadow = false;
    target.add(islMesh);
  };
  if (includeLakeIslands) {
    buildLakeIslands(islandGroup);
  }

  const perimeterInstancedTrees: THREE.InstancedMesh[] = [];
  interface OakMidPair {
    cx: number;
    cz: number;
    lod1: THREE.InstancedMesh[];
    lod2: THREE.InstancedMesh[];
    usingLod1: boolean;
  }
  const midLodPairs: OakMidPair[] = [];

  if (includeKampala) {
  // 2. Smooth Stratified Slope-Grounded Hillside Rock Outcrop Clusters (zero blocky polygons or floating corners)
  const rockGeo = buildStratifiedRockGeometry({
    radius: 0.85,
    detail: 2,
    seed: 317,
    baseHex: '#736052',
    warmHex: '#9c836f',
    mossHex: '#4f6831',
    squashY: 0.62,
    mossAmount: 0.56,
  });
  trackedGeos.add(rockGeo);

  const rockMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.91,
    metalness: 0.03,
    flatShading: false,
  });
  trackedMats.add(rockMat);

  const rockMatricesSouth: THREE.Matrix4[] = [];
  const rockColorsSouth: THREE.Color[] = [];
  const rockMatricesNorth: THREE.Matrix4[] = [];
  const rockColorsNorth: THREE.Color[] = [];
  const cRock = new THREE.Color();

  // Place natural multi-boulder outcrop clusters along hillside spurs rather than isolated lone stones
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2 + hash(i * 5) * 0.32;
    const radius = 29 + hash(i * 9 + 1) * 66;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    if (isInsideAnyCleanCompound(cx, cz, 3.2) || isOnMurramRoad(cx, cz, 2.4)) continue;

    const clusterSize = 1 + (i % 3);
    for (let k = 0; k < clusterSize; k++) {
      const subAng = hash(i * 19 + k * 7) * Math.PI * 2;
      const subDist = k === 0 ? 0 : 1.1 + hash(i * 23 + k) * 1.9;
      const rx = cx + Math.cos(subAng) * subDist;
      const rz = cz + Math.sin(subAng) * subDist;
      if (isInsideAnyCleanCompound(rx, rz, 2.6) || isOnMurramRoad(rx, rz, 1.8)) continue;

      const baseSc = (k === 0 ? 1.15 : 0.72) + hash(i * 13 + k * 5) * 1.45;
      const sx = baseSc * (0.95 + hash(i + k) * 0.42);
      const sy = baseSc * (0.62 + hash(i + k + 2) * 0.38);
      const sz = baseSc * (0.9 + hash(i + k + 4) * 0.38);

      const mat4 = buildGroundedBoulderMatrix({
        x: rx,
        z: rz,
        scaleX: sx,
        scaleY: sy,
        scaleZ: sz,
        rotY: hash(i * 7 + k * 11) * Math.PI * 2,
        heightAt: groundHeightAt,
        normalAt: groundNormalAt,
        baseRadius: 0.85,
        extraSink: 0.08,
      });

      cRock.set('#d8cdc4').lerp(new THREE.Color('#b6a594'), hash(i * 19 + k));
      if (rz < -10) {
        rockMatricesNorth.push(mat4);
        rockColorsNorth.push(cRock.clone());
      } else {
        rockMatricesSouth.push(mat4);
        rockColorsSouth.push(cRock.clone());
      }
    }
  }

  const buildRockInstancedMesh = (
    name: string,
    matrices: THREE.Matrix4[],
    cols: THREE.Color[],
    target: THREE.Group
  ) => {
    if (matrices.length === 0) return;
    const im = new THREE.InstancedMesh(rockGeo, rockMat, matrices.length);
    im.name = name;
    im.castShadow = false;
    im.receiveShadow = false;
    matrices.forEach((m, idx) => {
      im.setMatrixAt(idx, m);
      im.setColorAt(idx, cols[idx]);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    target.add(im);
  };

  buildRockInstancedMesh('HillsideOutcropRocks_S', rockMatricesSouth, rockColorsSouth, kampalaPropsGroup);
  buildRockInstancedMesh('HillsideOutcropRocks_N', rockMatricesNorth, rockColorsNorth, kampalaNorthGroup);

  // 3. Neighboring Homestead Compounds (3 stylized rural Ugandan architectural designs with PBR textures & deep terrain-hugging plinths)
  const texLib = options.textures;
  const plinthStoneMat = new THREE.MeshStandardMaterial({
    color: '#6b635b',
    normalMap: texLib?.murramNormal ?? null,
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.92,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: '#4a3022',
    map: texLib?.timberAlbedo ?? null,
    normalMap: texLib?.timberNormal ?? null,
    roughness: 0.85,
  });
  const doorMat = new THREE.MeshStandardMaterial({
    color: '#5b3924',
    map: texLib?.timberAlbedo ?? null,
    normalMap: texLib?.timberNormal ?? null,
    roughness: 0.78,
  });
  const jerryMat = new THREE.MeshStandardMaterial({ color: '#e5a922', roughness: 0.48 });
  const shutterMat = new THREE.MeshStandardMaterial({ color: '#543723', roughness: 0.78 });
  const thatchMat = new THREE.MeshStandardMaterial({ color: '#8f7748', roughness: 0.96, metalness: 0.0 });
  const darkWinMat = new THREE.MeshStandardMaterial({
    color: '#1b242c',
    roughness: 0.28,
    metalness: 0.16,
    envMapIntensity: 0.32,
  });
  const waterDrumMat = new THREE.MeshStandardMaterial({ color: '#244d6e', roughness: 0.55 });
  const splashMat = new THREE.MeshStandardMaterial({ color: '#583b30', roughness: 0.94 });
  const clayPotMat = new THREE.MeshStandardMaterial({ color: '#6b3e2e', roughness: 0.86 });
  const gatePillarMat = new THREE.MeshStandardMaterial({
    color: '#7e3d28',
    normalMap: texLib?.brickNormal ?? null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.9,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    normalMap: texLib?.plasterNormal ?? null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.9,
    metalness: 0.02,
    vertexColors: true,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    normalMap: texLib?.mabatiNormal ?? null,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.56,
    metalness: 0.42,
    vertexColors: true,
  });

  trackedMats.add(plinthStoneMat);
  trackedMats.add(trimMat);
  trackedMats.add(doorMat);
  trackedMats.add(jerryMat);
  trackedMats.add(shutterMat);
  trackedMats.add(thatchMat);
  trackedMats.add(darkWinMat);
  trackedMats.add(waterDrumMat);
  trackedMats.add(splashMat);
  trackedMats.add(clayPotMat);
  trackedMats.add(gatePillarMat);
  trackedMats.add(wallMat);
  trackedMats.add(roofMat);

  const trackAndReturnGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.add(g);
    return g;
  };

  // Shared sub-component geometries for neighbor homesteads
  const postGeo = trackAndReturnGeo(new THREE.CylinderGeometry(0.055, 0.064, 2.08, 8));
  const winGlassGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.72, 0.68, 0.06));
  const winFrameGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.82, 0.78, 0.08));
  const winShutterGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.16, 0.72, 0.06));
  const winSillGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.88, 0.07, 0.14));
  const doorFrameGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.86, 1.78, 0.09));
  const doorLeafGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.74, 1.66, 0.06));
  const benchSeatGeo = trackAndReturnGeo(new THREE.BoxGeometry(1.3, 0.08, 0.34));
  const benchLegGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.1, 0.36, 0.3));
  const jerryGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.26, 0.36, 0.18));
  const drumGeo = trackAndReturnGeo(new THREE.CylinderGeometry(0.27, 0.28, 0.82, 12));
  const clayPotGeo = trackAndReturnGeo(new THREE.SphereGeometry(0.17, 10, 8));
  clayPotGeo.scale(1, 1.15, 1);
  const railPostGeo = trackAndReturnGeo(new THREE.CylinderGeometry(0.045, 0.055, 0.92, 7));
  const railBarGeo = trackAndReturnGeo(new THREE.BoxGeometry(2.4, 0.055, 0.045));
  const gatePillarGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.32, 1.72, 0.32));
  const gateCapGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.38, 0.07, 0.38));

  // Secondary kitchen hut (pitched mabati roof + terrain-hugging foundation) & raised thatched granary (ekyagi)
  const kitPlinthGeo = trackAndReturnGeo(new THREE.BoxGeometry(2.64, 0.86, 2.32));
  const kitBodyGeo = trackAndReturnGeo(new THREE.BoxGeometry(2.4, 1.92, 2.1));
  const kitRoofSlopeGeo = trackAndReturnGeo(new THREE.BoxGeometry(1.52, 0.045, 2.55));
  const kitRidgeGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.18, 0.06, 2.58));
  const kitDoorGeo = trackAndReturnGeo(new THREE.BoxGeometry(0.64, 1.46, 0.06));
  const granaryLegGeo = trackAndReturnGeo(new THREE.CylinderGeometry(0.048, 0.056, 0.88, 7));
  const granaryDeckGeo = trackAndReturnGeo(new THREE.CylinderGeometry(0.92, 0.92, 0.08, 12));
  const granaryBasketGeo = trackAndReturnGeo(new THREE.CylinderGeometry(0.76, 0.68, 0.88, 12));
  const granaryThatchGeo = trackAndReturnGeo(new THREE.ConeGeometry(1.06, 0.78, 12));

  const addNeighborWindow = (parent: THREE.Group, wx: number, wy: number, wz: number, rotY = 0) => {
    const wg = new THREE.Group();
    wg.position.set(wx, wy, wz);
    wg.rotation.y = rotY;
    const frame = new THREE.Mesh(winFrameGeo, trimMat);
    wg.add(frame);
    const glass = new THREE.Mesh(winGlassGeo, darkWinMat);
    glass.position.z = 0.025;
    wg.add(glass);
    const sill = new THREE.Mesh(winSillGeo, plinthStoneMat);
    sill.position.set(0, -0.4, 0.04);
    wg.add(sill);
    for (const sx of [-0.46, 0.46]) {
      const sh = new THREE.Mesh(winShutterGeo, shutterMat);
      sh.position.set(sx, 0, 0.03);
      wg.add(sh);
    }
    parent.add(wg);
  };

  const makeGablePrismGeo = (halfW: number, height: number, depthZ: number) => {
    const s = new THREE.Shape();
    s.moveTo(-halfW, 0);
    s.lineTo(halfW, 0);
    s.lineTo(0, height);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: depthZ, bevelEnabled: false });
    g.translate(0, 0, -depthZ * 0.5);
    return trackAndReturnGeo(g);
  };

  const gablePrism0 = makeGablePrismGeo(2.3, 0.96, 3.4);
  const gablePrism1 = makeGablePrismGeo(2.5, 1.04, 3.6);
  const gablePrism2 = makeGablePrismGeo(1.6, 0.98, 4.8);
  const kitGablePrism = makeGablePrismGeo(1.2, 0.52, 2.1);

  const neighborShadeTrees: Array<{ x: number; z: number; scale: number; variant: number }> = [];
  const neighborSouthBatch = new THREE.Group();
  neighborSouthBatch.name = 'NeighborHomesteads_S';
  const neighborNorthBatch = new THREE.Group();
  neighborNorthBatch.name = 'NeighborHomesteads_N';
  kampalaPropsGroup.add(neighborSouthBatch);
  kampalaNorthGroup.add(neighborNorthBatch);

  for (let hIdx = 0; hIdx < NEIGHBORHOOD_COMPOUNDS.length; hIdx++) {
    const h = NEIGHBORHOOD_COMPOUNDS[hIdx];
    const archetype = hIdx % 3;

    const house = new THREE.Group();
    house.name = `NeighborHomestead_${h.id}`;

    if (archetype === 0) {
      // Archetype 0: Stylized Ugandan Gabled Veranda Bungalow (wide facade, pitched ridge & front awning)
      const plinth = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(5.1, 1.06, 4.4)), plinthStoneMat);
      plinth.position.set(0, -0.16, 0.35);
      house.add(plinth);

      const body = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(4.6, 2.38, 3.4)), wallMat);
      body.position.set(0, 1.54, 0);
      house.add(body);

      const skirt = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(4.65, 0.24, 3.44)), splashMat);
      skirt.position.set(0, 0.47, 0);
      house.add(skirt);

      const gable = new THREE.Mesh(gablePrism0, wallMat);
      gable.position.set(0, 2.73, 0);
      house.add(gable);

      // Pitched gable roof slopes along Z ridge + timber fascia trim
      const slopeAng = Math.atan2(0.96, 2.3);
      const slopeSpan = 2.88;
      for (const side of [-1, 1]) {
        const slope = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(slopeSpan, 0.045, 4.15)), roofMat);
        slope.position.set(
          side * Math.cos(slopeAng) * (slopeSpan * 0.5),
          3.69 - Math.sin(slopeAng) * (slopeSpan * 0.5),
          0
        );
        slope.rotation.z = -side * slopeAng;
        house.add(slope);

        const fascia = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(0.05, 0.12, 4.16)), trimMat);
        fascia.position.set(side * 2.66, 2.54, 0);
        house.add(fascia);
      }
      const ridge = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(0.24, 0.07, 4.2)), roofMat);
      ridge.position.set(0, 3.72, 0);
      house.add(ridge);

      // Front veranda overhang + timber posts
      const awning = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(4.95, 0.04, 1.28)), roofMat);
      awning.position.set(0, 2.38, 2.18);
      awning.rotation.x = 0.24;
      house.add(awning);

      for (const px of [-2.1, 0.0, 2.1]) {
        const post = new THREE.Mesh(postGeo, trimMat);
        post.position.set(px, 1.28, 2.35);
        house.add(post);
      }

      const dFrame = new THREE.Mesh(doorFrameGeo, trimMat);
      dFrame.position.set(0, 1.22, 1.71);
      house.add(dFrame);
      const door = new THREE.Mesh(doorLeafGeo, doorMat);
      door.position.set(0, 1.18, 1.73);
      house.add(door);

      addNeighborWindow(house, -1.35, 1.62, 1.71, 0);
      addNeighborWindow(house, 1.35, 1.62, 1.71, 0);
      addNeighborWindow(house, -2.31, 1.62, 0.0, -Math.PI / 2);
      addNeighborWindow(house, 2.31, 1.62, 0.0, Math.PI / 2);
    } else if (archetype === 1) {
      // Archetype 1: Twin-Gable Ugandan Family House with projecting porch bay & rainwater drum
      const plinth = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(5.35, 1.06, 4.5)), plinthStoneMat);
      plinth.position.set(0, -0.16, 0.28);
      house.add(plinth);

      const body = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(5.0, 2.42, 3.6)), wallMat);
      body.position.set(0, 1.56, 0);
      house.add(body);

      const gable = new THREE.Mesh(gablePrism1, wallMat);
      gable.position.set(0, 2.77, 0);
      house.add(gable);

      const slopeAng = Math.atan2(1.04, 2.5);
      const slopeSpan = 3.12;
      for (const side of [-1, 1]) {
        const slope = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(slopeSpan, 0.045, 4.35)), roofMat);
        slope.position.set(
          side * Math.cos(slopeAng) * (slopeSpan * 0.5),
          3.81 - Math.sin(slopeAng) * (slopeSpan * 0.5),
          0
        );
        slope.rotation.z = -side * slopeAng;
        house.add(slope);

        const fascia = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(0.05, 0.12, 4.36)), trimMat);
        fascia.position.set(side * 2.86, 2.57, 0);
        house.add(fascia);
      }
      const ridge = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(0.24, 0.07, 4.4)), roofMat);
      ridge.position.set(0, 3.84, 0);
      house.add(ridge);

      // Projecting center porch hood & timber columns
      const porchRoof = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(2.35, 0.04, 1.45)), roofMat);
      porchRoof.position.set(0, 2.46, 2.28);
      porchRoof.rotation.x = 0.22;
      house.add(porchRoof);
      for (const px of [-0.96, 0.96]) {
        const post = new THREE.Mesh(postGeo, trimMat);
        post.position.set(px, 1.3, 2.45);
        house.add(post);
      }

      const dFrame = new THREE.Mesh(doorFrameGeo, trimMat);
      dFrame.position.set(0, 1.24, 1.81);
      house.add(dFrame);
      const door = new THREE.Mesh(doorLeafGeo, doorMat);
      door.position.set(0, 1.2, 1.83);
      house.add(door);

      addNeighborWindow(house, -1.62, 1.66, 1.81, 0);
      addNeighborWindow(house, 1.62, 1.66, 1.81, 0);
      addNeighborWindow(house, 0.0, 1.66, -1.81, Math.PI);

      const drum = new THREE.Mesh(drumGeo, waterDrumMat);
      drum.position.set(-2.68, 0.44, 1.92);
      house.add(drum);
    } else {
      // Archetype 2: Extended Country Homestead Cottage with deep shaded eaves & timber posts
      const plinth = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(5.1, 1.06, 4.0)), plinthStoneMat);
      plinth.position.set(0, -0.16, 0.25);
      house.add(plinth);

      const body = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(4.8, 2.28, 3.2)), wallMat);
      body.position.set(0, 1.46, 0);
      house.add(body);

      const gable = new THREE.Mesh(gablePrism2, wallMat);
      gable.rotation.y = Math.PI / 2;
      gable.position.set(0, 2.6, 0);
      house.add(gable);

      const slopeAng = Math.atan2(0.98, 1.6);
      const slopeSpan = 2.38;
      for (const side of [-1, 1]) {
        const slope = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(5.55, 0.045, slopeSpan)), roofMat);
        slope.position.set(
          0,
          3.58 - Math.sin(slopeAng) * (slopeSpan * 0.5),
          side * Math.cos(slopeAng) * (slopeSpan * 0.5)
        );
        slope.rotation.x = side * slopeAng;
        house.add(slope);

        const fascia = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(5.56, 0.12, 0.05)), trimMat);
        fascia.position.set(0, 2.38, side * 2.02);
        house.add(fascia);
      }
      const ridge = new THREE.Mesh(trackAndReturnGeo(new THREE.BoxGeometry(5.6, 0.07, 0.24)), roofMat);
      ridge.position.set(0, 3.61, 0);
      house.add(ridge);

      for (const px of [-2.15, -0.75, 0.75, 2.15]) {
        const post = new THREE.Mesh(postGeo, trimMat);
        post.position.set(px, 1.24, 2.08);
        house.add(post);
      }

      const dFrame = new THREE.Mesh(doorFrameGeo, trimMat);
      dFrame.position.set(-0.35, 1.18, 1.61);
      house.add(dFrame);
      const door = new THREE.Mesh(doorLeafGeo, doorMat);
      door.position.set(-0.35, 1.14, 1.63);
      house.add(door);

      addNeighborWindow(house, 1.25, 1.56, 1.61, 0);
      addNeighborWindow(house, -1.55, 1.56, 1.61, 0);
      addNeighborWindow(house, 2.41, 1.56, 0, Math.PI / 2);
    }

    // Shared foreground homestead details (bench + yellow jerrycan + clay water pot)
    const bench = new THREE.Mesh(benchSeatGeo, doorMat);
    bench.position.set(-1.35, 0.44, 2.65);
    house.add(bench);
    for (const bx of [-1.82, -0.88]) {
      const bLeg = new THREE.Mesh(benchLegGeo, trimMat);
      bLeg.position.set(bx, 0.22, 2.65);
      house.add(bLeg);
    }
    const jerry = new THREE.Mesh(jerryGeo, jerryMat);
    jerry.position.set(1.55, 0.24, 2.45);
    jerry.rotation.y = 0.4;
    house.add(jerry);

    const pot = new THREE.Mesh(clayPotGeo, clayPotMat);
    pot.position.set(1.12, 0.2, 2.24);
    house.add(pot);

    // Secondary outbuilding: Pitched-roof kitchen hut OR raised thatched granary (grounded at exact world XZ!)
    const cosR = Math.cos(h.rotY);
    const sinR = Math.sin(h.rotY);
    const toWorldXZ = (lx: number, lz: number): [number, number] => [
      h.x + lx * cosR + lz * sinR,
      h.z - lx * sinR + lz * cosR,
    ];

    const outLocalX = hIdx % 2 === 0 ? -4.2 : 4.2;
    const outLocalZ = -1.6;
    const [owx, owz] = toWorldXZ(outLocalX, outLocalZ);
    const outGroup = new THREE.Group();
    if (hIdx % 2 === 0) {
      const kPlinth = new THREE.Mesh(kitPlinthGeo, plinthStoneMat);
      kPlinth.position.y = -0.32;
      outGroup.add(kPlinth);
      const kBody = new THREE.Mesh(kitBodyGeo, wallMat);
      kBody.position.y = 0.96;
      outGroup.add(kBody);
      const kGable = new THREE.Mesh(kitGablePrism, wallMat);
      kGable.position.y = 1.92;
      outGroup.add(kGable);
      const kAng = Math.atan2(0.52, 1.2);
      for (const side of [-1, 1]) {
        const ks = new THREE.Mesh(kitRoofSlopeGeo, roofMat);
        ks.position.set(side * Math.cos(kAng) * 0.76, 2.44 - Math.sin(kAng) * 0.76, 0);
        ks.rotation.z = -side * kAng;
        outGroup.add(ks);
      }
      const kRidge = new THREE.Mesh(kitRidgeGeo, roofMat);
      kRidge.position.y = 2.46;
      outGroup.add(kRidge);
      const kDoor = new THREE.Mesh(kitDoorGeo, doorMat);
      kDoor.position.set(0, 0.74, 1.06);
      outGroup.add(kDoor);
    } else {
      for (const [lx, lz] of [
        [-0.55, -0.55],
        [0.55, -0.55],
        [-0.55, 0.55],
        [0.55, 0.55],
      ]) {
        const leg = new THREE.Mesh(granaryLegGeo, trimMat);
        leg.position.set(lx, 0.20, lz);
        outGroup.add(leg);
      }
      const gDeck = new THREE.Mesh(granaryDeckGeo, trimMat);
      gDeck.position.y = 0.66;
      outGroup.add(gDeck);
      const gBasket = new THREE.Mesh(granaryBasketGeo, shutterMat);
      gBasket.position.y = 1.12;
      outGroup.add(gBasket);
      const gThatch = new THREE.Mesh(granaryThatchGeo, thatchMat);
      gThatch.position.y = 1.9;
      outGroup.add(gThatch);
    }
    outGroup.position.set(owx, groundHeightAt(owx, owz) - 0.04, owz);
    outGroup.rotation.y = h.rotY + (hIdx % 2 === 0 ? 0.18 : 0);

    // Rustic eucalyptus split-rail yard fence border on side of compound
    const railLocalX = hIdx % 2 === 0 ? 4.2 : -4.2;
    const [rwx, rwz] = toWorldXZ(railLocalX, 1.2);
    const fenceGroup = new THREE.Group();
    for (const rx of [-1.1, 0, 1.1]) {
      const rp = new THREE.Mesh(railPostGeo, trimMat);
      rp.position.set(rx, 0.44, 0);
      fenceGroup.add(rp);
    }
    for (const ry of [0.36, 0.68]) {
      const rb = new THREE.Mesh(railBarGeo, trimMat);
      rb.position.set(0, ry, 0);
      fenceGroup.add(rb);
    }
    fenceGroup.position.set(rwx, groundHeightAt(rwx, rwz) - 0.04, rwz);
    fenceGroup.rotation.y = h.rotY + Math.PI * 0.48;

    // Brick compound entrance pillars framing footpath arrival
    const [gwx, gwz] = toWorldXZ(0, 4.95);
    const gatePostsGroup = new THREE.Group();
    for (const side of [-1.05, 1.05]) {
      const pil = new THREE.Mesh(gatePillarGeo, gatePillarMat);
      pil.position.set(side, 0.50, 0);
      gatePostsGroup.add(pil);
      const cap = new THREE.Mesh(gateCapGeo, plinthStoneMat);
      cap.position.set(side, 1.38, 0);
      gatePostsGroup.add(cap);
    }
    gatePostsGroup.position.set(gwx, groundHeightAt(gwx, gwz) - 0.04, gwz);
    gatePostsGroup.rotation.y = h.rotY;

    house.position.set(h.x, groundHeightAt(h.x, h.z) - 0.04, h.z);
    house.rotation.y = h.rotY;

    // Bake per-compound wall/roof tints into vertex colors so all South/North homesteads merge cleanly
    for (const grp of [house, outGroup]) {
      grp.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.material === wallMat) m.userData.__bakeTintHex = h.wallColor;
        else if (m.material === roofMat) m.userData.__bakeTintHex = h.roofColor;
      });
    }

    const neighborGroup = h.z < -10 ? neighborNorthBatch : neighborSouthBatch;
    neighborGroup.add(house);
    neighborGroup.add(outGroup);
    neighborGroup.add(fenceGroup);
    neighborGroup.add(gatePostsGroup);

    for (let t = 0; t < 2; t++) {
      const ang = h.rotY + Math.PI * (0.72 + t * 0.56);
      const rad = h.cleanRadius + 2.8 + t * 1.4;
      const tx = h.x + Math.cos(ang) * rad;
      const tz = h.z + Math.sin(ang) * rad;
      if (!isOnMurramRoad(tx, tz, 2.4) && !isInsideAnyCleanCompound(tx, tz, 2.0)) {
        neighborShadeTrees.push({
          x: tx,
          z: tz,
          scale: 6.2 + ((hIdx + t) % 3) * 0.9,
          variant: (hIdx * 2 + t) % 6,
        });
      }
    }
  }

  // Merge all neighboring homestead meshes into compact static draw-call batches (~12 per hemisphere vs ~225)
  batchStaticGroupByMaterial(neighborSouthBatch, {
    trackedGeos,
    namePrefix: 'NeighborHomesteads_S',
  });
  batchStaticGroupByMaterial(neighborNorthBatch, {
    trackedGeos,
    namePrefix: 'NeighborHomesteads_N',
  });

  // Layer C: Clustered Distant Rural Hillside Hamlets (4 Ugandan ridge clusters, gabled roofs, 2 InstancedMesh batches)
  const farCottageSpecs: Array<{ x: number; z: number; yaw: number; scale: number; wallHex: string; roofHex: string }> = [];
  const farWallPalette = ['#dfd0ba', '#d5c1a6', '#e4d6c1', '#ccb699'];
  const farRoofPalette = ['#873b29', '#707779', '#6e3426', '#7b6859'];
  const farHamletCenters: Array<[number, number, number]> = [
    [82, -48, 6],   // North-East ridge hamlet
    [-76, -54, 5],  // North-West hillside hamlet
    [76, 56, 6],    // South-East hill cluster
    [-68, 62, 5],   // South-West valley cluster
  ];
  farHamletCenters.forEach(([hcx, hcz, count], hIdx) => {
    for (let k = 0; k < count; k++) {
      const seed = hIdx * 101 + k * 23;
      const ang = (k / count) * Math.PI * 2 + hash(seed * 7) * 0.55;
      const dist = 6.5 + hash(seed * 13) * 18.0;
      const fx = hcx + Math.cos(ang) * dist;
      const fz = hcz + Math.sin(ang) * dist;
      if (isInsideAnyCleanCompound(fx, fz, 7.0) || isOnMurramRoad(fx, fz, 4.0)) continue;
      farCottageSpecs.push({
        x: fx,
        z: fz,
        yaw: Math.atan2(-fx, -fz) + (hash(seed * 19) - 0.5) * 0.85,
        scale: 0.88 + hash(seed * 29) * 0.28,
        wallHex: farWallPalette[(hIdx + k) % farWallPalette.length],
        roofHex: farRoofPalette[(hIdx + k) % farRoofPalette.length],
      });
    }
  });

  if (farCottageSpecs.length > 0) {
    const farPlinthGeo = trackAndReturnGeo(new THREE.BoxGeometry(4.28, 1.15, 3.28));
    const farBodyGeo = trackAndReturnGeo(new THREE.BoxGeometry(4.0, 2.2, 3.0));
    const farRoofShape = new THREE.Shape();
    farRoofShape.moveTo(-2.62, 0);
    farRoofShape.lineTo(2.62, 0);
    farRoofShape.lineTo(0, 1.12);
    farRoofShape.closePath();
    const farRoofGeo = trackAndReturnGeo(
      new THREE.ExtrudeGeometry(farRoofShape, { depth: 3.92, bevelEnabled: false })
    );
    farRoofGeo.translate(0, 0, -1.96);

    // Merged timber door, 4 wall windows, and roof ridge beam so distant cottages look complete from all angles
    const trimParts: THREE.BufferGeometry[] = [];
    const fDoor = new THREE.BoxGeometry(0.78, 1.56, 0.10);
    fDoor.translate(0, 0.80, 1.51);
    trimParts.push(fDoor);
    for (const wx of [-1.24, 1.24]) {
      const fw = new THREE.BoxGeometry(0.62, 0.62, 0.08);
      fw.translate(wx, 1.26, 1.51);
      trimParts.push(fw);
      const rw = new THREE.BoxGeometry(0.62, 0.62, 0.08);
      rw.translate(wx, 1.26, -1.51);
      trimParts.push(rw);
    }
    for (const sx of [-2.01, 2.01]) {
      const sw = new THREE.BoxGeometry(0.08, 0.62, 0.68);
      sw.translate(sx, 1.26, 0);
      trimParts.push(sw);
    }
    const fRidge = new THREE.BoxGeometry(0.24, 0.09, 3.96);
    fRidge.translate(0, 3.30, 0);
    trimParts.push(fRidge);
    const farTrimGeo = trackAndReturnGeo(mergeGeometries(trimParts, false));
    for (const tp of trimParts) tp.dispose();

    const farBodyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      normalMap: texLib?.plasterNormal ?? null,
      roughness: 0.92,
    });
    const farRoofMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      normalMap: texLib?.mabatiNormal ?? null,
      roughness: 0.64,
      metalness: 0.32,
      envMapIntensity: 0.55,
    });
    trackedMats.add(farBodyMat);
    trackedMats.add(farRoofMat);

    const buildFarBatch = (specs: typeof farCottageSpecs, target: THREE.Group, tag: string) => {
      if (specs.length === 0) return;
      const plinthIm = new THREE.InstancedMesh(farPlinthGeo, plinthStoneMat, specs.length);
      const bodyIm = new THREE.InstancedMesh(farBodyGeo, farBodyMat, specs.length);
      const roofIm = new THREE.InstancedMesh(farRoofGeo, farRoofMat, specs.length);
      const trimIm = new THREE.InstancedMesh(farTrimGeo, trimMat, specs.length);
      plinthIm.name = `FarHillsideCottagePlinths_${tag}`;
      bodyIm.name = `FarHillsideCottageBodies_${tag}`;
      roofIm.name = `FarHillsideCottageRoofs_${tag}`;
      trimIm.name = `FarHillsideCottageTrim_${tag}`;
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      specs.forEach((s, idx) => {
        const y = groundHeightAt(s.x, s.z) - 0.12;
        dummy.rotation.set(0, s.yaw, 0);
        dummy.scale.setScalar(s.scale);

        dummy.position.set(s.x, y - 0.28 * s.scale, s.z);
        dummy.updateMatrix();
        plinthIm.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(s.x, y + 1.1 * s.scale, s.z);
        dummy.updateMatrix();
        bodyIm.setMatrixAt(idx, dummy.matrix);
        bodyIm.setColorAt(idx, col.set(s.wallHex));

        dummy.position.set(s.x, y + 2.18 * s.scale, s.z);
        dummy.updateMatrix();
        roofIm.setMatrixAt(idx, dummy.matrix);
        roofIm.setColorAt(idx, col.set(s.roofHex));

        dummy.position.set(s.x, y, s.z);
        dummy.updateMatrix();
        trimIm.setMatrixAt(idx, dummy.matrix);
      });
      for (const im of [plinthIm, bodyIm, roofIm, trimIm]) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        if (im.boundingSphere) im.boundingSphere.radius += 2.4;
        im.castShadow = false;
        im.receiveShadow = false;
        target.add(im);
        perimeterInstancedTrees.push(im);
      }
    };

    buildFarBatch(farCottageSpecs.filter((s) => s.z >= -10), kampalaPropsGroup, 'S');
    buildFarBatch(farCottageSpecs.filter((s) => s.z < -10), kampalaNorthGroup, 'N');
  }

  // 4. Instanced Procedural Neighbor-Border & Far-Horizon Broadleaf Trees (LOD1 mid + LOD2 horizon)
  const oakLodSet = getProceduralOakTreeLodPrototypes(options.maxAnisotropy);
  const td = new THREE.Object3D();

  // Mid-perimeter neighbor shade trees (r ~ 38..56m): LOD1 + dynamic LOD2 hysteresis fallback
  const midBuckets = new Map<string, { vIdx: number; target: THREE.Group; cx: number; cz: number; mats: THREE.Matrix4[] }>();
  for (const nt of neighborShadeTrees) {
    const ty = groundHeightAt(nt.x, nt.z) - 0.16;
    td.position.set(nt.x, ty, nt.z);
    td.rotation.set(0, hash(nt.x * 13 + nt.z) * Math.PI * 2, 0);
    td.scale.setScalar(nt.scale);
    td.updateMatrix();
    const vIdx = nt.variant % oakLodSet.lod1.length;
    const isNorth = nt.z < -10;
    const key = `${vIdx}_${isNorth ? 'N' : 'S'}`;
    let entry = midBuckets.get(key);
    if (!entry) {
      entry = {
        vIdx,
        target: isNorth ? kampalaNorthGroup : kampalaPropsGroup,
        cx: 0,
        cz: isNorth ? -42 : 34,
        mats: [],
      };
      midBuckets.set(key, entry);
    }
    entry.mats.push(td.matrix.clone());
  }

  for (const [key, { vIdx, target, mats }] of midBuckets.entries()) {
    let sumX = 0;
    let sumZ = 0;
    for (const m of mats) {
      sumX += m.elements[12];
      sumZ += m.elements[14];
    }
    const cx = sumX / mats.length;
    const cz = sumZ / mats.length;

    const lod1List: THREE.InstancedMesh[] = [];
    const lod2List: THREE.InstancedMesh[] = [];
    const proto1 = oakLodSet.lod1[vIdx];
    const proto2 = oakLodSet.lod2[vIdx];

    for (let pIdx = 0; pIdx < proto1.length; pIdx++) {
      const part1 = proto1[pIdx];
      const im1 = new THREE.InstancedMesh(part1.geometry, part1.material, mats.length);
      im1.name = `FarWorldPerimeterOak_Mid_${key}_P${pIdx}`;
      mats.forEach((mat4, idx) => im1.setMatrixAt(idx, mat4));
      im1.instanceMatrix.needsUpdate = true;
      im1.computeBoundingSphere();
      if (im1.boundingSphere) im1.boundingSphere.radius += 1.6;
      im1.castShadow = false;
      im1.receiveShadow = false;
      im1.matrixAutoUpdate = false;
      im1.updateMatrix();
      target.add(im1);
      perimeterInstancedTrees.push(im1);
      lod1List.push(im1);

      const part2 = proto2[pIdx];
      const im2 = new THREE.InstancedMesh(part2.geometry, part2.material, mats.length);
      im2.name = `FarWorldPerimeterOak_MidLOD2_${key}_P${pIdx}`;
      mats.forEach((mat4, idx) => im2.setMatrixAt(idx, mat4));
      im2.instanceMatrix.needsUpdate = true;
      im2.computeBoundingSphere();
      if (im2.boundingSphere) im2.boundingSphere.radius += 1.6;
      im2.castShadow = false;
      im2.receiveShadow = false;
      im2.visible = false;
      im2.matrixAutoUpdate = false;
      im2.updateMatrix();
      target.add(im2);
      perimeterInstancedTrees.push(im2);
      lod2List.push(im2);
    }
    midLodPairs.push({ cx, cz, lod1: lod1List, lod2: lod2List, usingLod1: true });
  }

  // Far-horizon perimeter broadleaf oaks (r = 54..150m): consolidated 2 canonical LOD2 variants x N/S
  const farSouthBuckets = new Map<number, THREE.Matrix4[]>();
  const farNorthBuckets = new Map<number, THREE.Matrix4[]>();
  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2 + hash(i * 41) * 0.24;
    const rad = 54.0 + hash(i * 43) * 96.0;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    if (isInsideAnyCleanCompound(tx, tz, 3.0) || isOnMurramRoad(tx, tz, 2.2)) continue;
    let hitsFarHamlet = false;
    for (let fc = 0; fc < farCottageSpecs.length; fc++) {
      const f = farCottageSpecs[fc];
      if ((tx - f.x) * (tx - f.x) + (tz - f.z) * (tz - f.z) < 20.25) {
        hitsFarHamlet = true;
        break;
      }
    }
    if (hitsFarHamlet) continue;

    const ty = groundHeightAt(tx, tz) - 0.18;
    const height = 6.2 + hash(i * 53) * 4.2;
    td.position.set(tx, ty, tz);
    td.rotation.set(0, hash(i * 47) * Math.PI * 2, 0);
    td.scale.setScalar(height);
    td.updateMatrix();

    const vIdx = i % oakLodSet.lod2.length;
    const bucketMap = tz < -10 ? farNorthBuckets : farSouthBuckets;
    const list = bucketMap.get(vIdx) ?? [];
    list.push(td.matrix.clone());
    bucketMap.set(vIdx, list);
  }

  const spawnFarOakBuckets = (
    bucketMap: Map<number, THREE.Matrix4[]>,
    target: THREE.Group,
    tag: string
  ) => {
    for (const [vIdx, mats] of bucketMap.entries()) {
      const proto = oakLodSet.lod2[vIdx];
      for (let pIdx = 0; pIdx < proto.length; pIdx++) {
        const part = proto[pIdx];
        const im = new THREE.InstancedMesh(part.geometry, part.material, mats.length);
        im.name = `FarWorldPerimeterOak_${tag}_${vIdx}_P${pIdx}`;
        mats.forEach((mat4, idx) => im.setMatrixAt(idx, mat4));
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        if (im.boundingSphere) im.boundingSphere.radius += 1.6;
        im.castShadow = false;
        im.receiveShadow = false;
        im.matrixAutoUpdate = false;
        im.updateMatrix();
        target.add(im);
        perimeterInstancedTrees.push(im);
      }
    }
  };
  spawnFarOakBuckets(farSouthBuckets, kampalaPropsGroup, 'S');
  spawnFarOakBuckets(farNorthBuckets, kampalaNorthGroup, 'N');
  }

  freezeStaticMatrices(group, true);

  const readyPromise = Promise.resolve();

  const update = (camPos?: THREE.Vector3) => {
    if (!camPos || activePlace !== 'kampala_compound') return;
    const enterLod1Sq = 66 * 66;
    const exitLod1Sq = 76 * 76;
    for (const pair of midLodPairs) {
      const dx = camPos.x - pair.cx;
      const dz = camPos.z - pair.cz;
      const distSq = dx * dx + dz * dz;
      const nextUseLod1 = pair.usingLod1 ? distSq <= exitLod1Sq : distSq <= enterLod1Sq;
      if (nextUseLod1 !== pair.usingLod1) {
        pair.usingLod1 = nextUseLod1;
        for (const m of pair.lod1) m.visible = nextUseLod1;
        for (const m of pair.lod2) m.visible = !nextUseLod1;
      }
    }
  };

  const setPlace = (place: WorldPlaceId) => {
    activePlace = place;
    const isKampala = place === 'kampala_compound';
    const isLake = place === 'entebbe_lakeside';
    const isNdere = place === 'ndere_festival';

    // Kampala village houses, hillside rocks & murram-road perimeter trees only appear on Kampala's matching terrain
    kampalaPropsGroup.visible = isKampala;
    kampalaNorthGroup.visible = isKampala;

    // Distant Lake Victoria islands & curved landward coastal headlands only appear at Entebbe Lakeside
    islandGroup.visible = isLake;
    coastalHeadlandGroup.visible = isLake;

    // Layered Wakiso / Kampala valley & distant misty ridges surround all inland courtyards (Kampala, Schoolyard, Trading, Ndere)
    southRidgeGroup.visible = !isLake;
    northRidgeGroup.visible = !isLake;
    outerMistRidgeGroup.visible = !isLake;

    for (const mat of ridgeMaterials) {
      if (isNdere) {
        mat.color.set('#1e2944');
        mat.emissive.set('#0e1529');
        mat.emissiveIntensity = 0.52;
      } else if (place === 'primary_schoolyard') {
        mat.color.set('#edf4e6');
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      } else if (place === 'trading_centre') {
        mat.color.set('#f5eadc');
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      } else {
        mat.color.set('#ffffff');
        mat.emissive.set('#000000');
        mat.emissiveIntensity = 0;
      }
    }
  };

  setPlace(activePlace);

  const setShadowsEnabled = (_enabled: boolean) => {
    // Distant background horizon props never cast directional shadows so frame pacing stays fast
  };

  const dispose = () => {
    void disposed;
    disposed = true;
    midLodPairs.length = 0;
    for (const im of perimeterInstancedTrees) {
      im.dispose();
    }
    perimeterInstancedTrees.length = 0;
    for (const g of trackedGeos) {
      if (!isSharedResource(g)) g.dispose();
    }
    for (const t of trackedTexs) {
      if (!isSharedResource(t)) t.dispose();
    }
    for (const m of trackedMats) {
      if (!isSharedResource(m)) m.dispose();
    }
    trackedGeos.clear();
    trackedTexs.clear();
    trackedMats.clear();
  };

  return { group, readyPromise, setPlace, update, setShadowsEnabled, dispose };
}

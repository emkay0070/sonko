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
import { groundHeightAt, groundNormalAt } from './terrain';
import { applyNaturalWindShader } from './treeWind';

export interface DistantWorldRig {
  group: THREE.Group;
  readyPromise: Promise<void>;
  setPlace: (place: WorldPlaceId) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export interface TreePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  isFoliage: boolean;
}

export type TreePrototype = TreePart[];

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

  // Draw fine woody central stem & lateral branchlets
  ctx.strokeStyle = '#53412f';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.94);
  ctx.quadraticCurveTo(size * 0.48, size * 0.56, size * 0.51, size * 0.24);
  ctx.stroke();

  const drawTwig = (x1: number, y1: number, x2: number, y2: number, lw: number) => {
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  drawTwig(size * 0.5, size * 0.74, size * 0.22, size * 0.55, 5);
  drawTwig(size * 0.5, size * 0.68, size * 0.78, size * 0.5, 5);
  drawTwig(size * 0.5, size * 0.48, size * 0.25, size * 0.3, 4);
  drawTwig(size * 0.5, size * 0.44, size * 0.76, size * 0.28, 4);

  // Paint ~48 layered tropical broadleaf blades fanning radially (rich dark core -> sunlit tips)
  const leafCount = 48;
  for (let i = 0; i < leafCount; i++) {
    const cx = size * (0.16 + rng() * 0.68);
    const cy = size * (0.14 + rng() * 0.72);
    const distFromCenter = Math.hypot(cx - size * 0.5, cy - size * 0.5);
    if (distFromCenter > size * 0.43) continue;

    const ang = Math.atan2(cy - size * 0.56, cx - size * 0.5) + (rng() - 0.5) * 0.95;
    const len = size * (0.11 + rng() * 0.09);
    const wid = len * (0.42 + rng() * 0.16);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);

    const shade = rng();
    const gBase = shade < 0.3 ? '#315822' : shade < 0.68 ? '#47762f' : '#5e8e39';
    const gTip = shade < 0.3 ? '#46732f' : shade < 0.68 ? '#65963e' : '#8ab64e';
    const grad = ctx.createLinearGradient(0, -len * 0.5, 0, len * 0.5);
    grad.addColorStop(0, gBase);
    grad.addColorStop(0.62, gTip);
    grad.addColorStop(1, shade > 0.78 ? '#9ec65e' : '#7ba846');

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
  tubularSegs: number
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
    const scale = THREE.MathUtils.lerp(1.0, rEnd / rStart, t);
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

function buildCrossedLeafSprayGeometry(): THREE.BufferGeometry {
  const c1 = new THREE.PlaneGeometry(1.0, 1.0);
  const c2 = new THREE.PlaneGeometry(1.0, 1.0);
  c2.rotateY(Math.PI * 0.5);
  c2.rotateZ(0.24);
  const c3 = new THREE.PlaneGeometry(0.92, 0.92);
  c3.rotateX(Math.PI * 0.36);
  c3.rotateY(0.55);

  const merged = mergeGeometries([c1, c2, c3], false);
  c1.dispose();
  c2.dispose();
  c3.dispose();
  return merged;
}

// Shared module-level cache so procedural East African shade tree prototypes are built once per session
let cachedProceduralOakPrototypes: TreePrototype[] | null = null;
const persistentOakGeos = new Set<THREE.BufferGeometry>();
const persistentOakMats = new Set<THREE.Material>();
const persistentOakTexs = new Set<THREE.Texture>();

/**
 * Generates 6 distinct normalized East African broadleaf shade tree prototypes
 * (broad spreading fig/omugavu, tiered savannah acacia, and rounded shade crowns)
 * with fine tertiary twig transitions and dense 3-tier AO-shaded volumetric canopies.
 */
export function getProceduralOakTreePrototypes(maxAnisotropy: number): TreePrototype[] {
  if (cachedProceduralOakPrototypes) {
    return cachedProceduralOakPrototypes;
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
    roughness: 0.6,
    metalness: 0.02,
    alphaTest: 0.34,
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
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * (0.06 + 0.08 * smoothstep(0.25, 0.95, vShadeLeafUv.y));
        `
      );
  };
  applyNaturalWindShader(foliageMat, {
    swayScaleM: 0.095,
    flutterScaleM: 0.028,
    heightMode: 'worldMeters',
    heightBaseM: 0.25,
    refHeightM: 6.8,
    useModelRoot: false,
    bendExponent: 1.65,
  });
  foliageMat.customProgramCacheKey = () => 'procedural-shade-tree-foliage-v2';

  persistentOakMats.add(barkMat);
  persistentOakMats.add(foliageMat);

  const baseSprayGeo = buildCrossedLeafSprayGeometry();
  const prototypes: TreePrototype[] = [];
  const tmpMatrix = new THREE.Matrix4();
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const cDeepCore = new THREE.Color('#42592c');
  const cMidCrown = new THREE.Color('#7ca145');
  const cOuterSun = new THREE.Color('#d2e29c');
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

    // 1. Main curved trunk
    const trunkPts = [
      new THREE.Vector3(0, -0.18, 0),
      new THREE.Vector3(leanX * 0.35, splitY * 0.45, leanZ * 0.35),
      new THREE.Vector3(leanX * 0.85, splitY, leanZ * 0.85),
    ];
    branchGeos.push(buildTaperedBranchGeometry(trunkPts, 0.35, 0.21, 9, 10));

    // 2. Surface root buttresses
    const roots = 4 + (v % 2);
    for (let r = 0; r < roots; r++) {
      const a = (r / roots) * Math.PI * 2 + rng() * 0.45;
      branchGeos.push(
        buildTaperedBranchGeometry(
          [
            new THREE.Vector3(Math.cos(a) * 0.14, 0.3, Math.sin(a) * 0.14),
            new THREE.Vector3(Math.cos(a) * 0.44, 0.05, Math.sin(a) * 0.44),
            new THREE.Vector3(Math.cos(a) * 0.72, -0.12, Math.sin(a) * 0.72),
          ],
          0.115,
          0.032,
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

  for (const g of persistentOakGeos) markAsSharedResource(g);
  for (const m of persistentOakMats) markAsSharedResource(m);
  for (const t of persistentOakTexs) markAsSharedResource(t);

  cachedProceduralOakPrototypes = prototypes;
  return prototypes;
}

export function buildDistantWorldSurroundings(options: {
  isSoftwareGl: boolean;
  shadowsEnabled: () => boolean;
  maxAnisotropy: number;
}): DistantWorldRig {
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

    const cFoothill = new THREE.Color(opts.cFoothill ?? '#6c4d39');
    const cLush = new THREE.Color(opts.cLush ?? '#4a6232');
    const cRidge = new THREE.Color(opts.cRidge ?? '#5c7548');
    const cMist = new THREE.Color(opts.cMist ?? '#8ca2a8');
    const tmp = new THREE.Color();

    const hillElevation = (wx: number, wz: number, ang: number, tRad: number): number => {
      const dome = Math.sin(tRad * Math.PI);
      const fbmVal = terrainFbm2D(wx * 0.014 + 4.2, wz * 0.014 - 3.1, 3, seed);
      const ridgeWaves =
        (opts.baseElevation ?? 12.0) +
        Math.sin(ang * 3.0 + 0.6) * 5.0 +
        Math.cos(ang * 5.0 - 1.1) * 3.4 +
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
          : -1.4;
        const crestH = hillElevation(wx, wz, ang, tRad);
        const crestBlend = Math.sin(tRad * Math.PI * 0.88);
        const wy = THREE.MathUtils.lerp(baseFloorY, Math.max(baseFloorY, crestH), crestBlend);
        verts.push(wx, wy, wz);

        tmp.copy(cFoothill).lerp(cLush, Math.min(1, tRad * 2.1));
        if (tRad > 0.32) {
          tmp.lerp(cRidge, Math.min(1, (tRad - 0.32) * 1.45));
        }
        const mistBlend = Math.min(
          0.88,
          Math.max(0, (tRad - 0.35) * 1.15) + Math.max(0, (wy - 9.0) * 0.028)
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
        indices.push(a, c, b);
        indices.push(b, c, d);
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
      roughness: 0.97,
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

  // Primary mid-to-far valley foothills ring (overlaps skirt gracefully below surface, rising smoothly)
  buildMountainRidges(southRidgeGroup, -20, 200, {
    radii: [72, 95, 122, 152, 184, 212],
    segments: 144,
    baseElevation: 11.5,
    amplitudeScale: 1.0,
    conformFloor: false,
    seed: 511,
  });
  buildMountainRidges(northRidgeGroup, 200, 340, {
    radii: [72, 95, 122, 152, 184, 212],
    segments: 96,
    baseElevation: 11.5,
    amplitudeScale: 1.0,
    conformFloor: false,
    seed: 511,
  });

  // Far misty highland ridge backdrop (r = 175m -> 318m) giving deep horizon layering during aerial zoom
  buildMountainRidges(outerMistRidgeGroup, 0, 360, {
    radii: [174, 212, 255, 294, 326],
    segments: 144,
    baseElevation: 22.0,
    amplitudeScale: 1.25,
    conformFloor: false,
    cFoothill: '#5a6f4b',
    cLush: '#62795e',
    cRidge: '#7c938c',
    cMist: '#a9bcc2',
    seed: 787,
  });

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
  buildLakeIslands(islandGroup);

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

  // 3. Visited Neighboring Homestead Compounds (clean yards connected by Kampala murram road network)
  const housePlinthGeo = new THREE.BoxGeometry(4.8, 0.36, 3.8);
  const houseBodyGeo = new THREE.BoxGeometry(4.4, 2.35, 3.4);
  const houseRoofGeo = new THREE.ConeGeometry(3.5, 1.38, 4);
  houseRoofGeo.rotateY(Math.PI / 4);
  houseRoofGeo.scale(1.14, 1.0, 0.94);
  const housePostGeo = new THREE.BoxGeometry(0.12, 2.1, 0.12);
  const houseWinGeo = new THREE.BoxGeometry(0.75, 0.72, 0.08);
  const doorGeo = new THREE.BoxGeometry(0.76, 1.65, 0.08);
  const benchSeatGeo = new THREE.BoxGeometry(1.3, 0.08, 0.34);
  const benchLegGeo = new THREE.BoxGeometry(0.1, 0.36, 0.3);
  const jerryGeo = new THREE.BoxGeometry(0.26, 0.36, 0.18);

  trackedGeos.add(housePlinthGeo);
  trackedGeos.add(houseBodyGeo);
  trackedGeos.add(houseRoofGeo);
  trackedGeos.add(housePostGeo);
  trackedGeos.add(houseWinGeo);
  trackedGeos.add(doorGeo);
  trackedGeos.add(benchSeatGeo);
  trackedGeos.add(benchLegGeo);
  trackedGeos.add(jerryGeo);

  const trimMat = new THREE.MeshStandardMaterial({ color: '#4a3022', roughness: 0.85 });
  const doorMat = new THREE.MeshStandardMaterial({ color: '#5b3924', roughness: 0.78 });
  const jerryMat = new THREE.MeshStandardMaterial({ color: '#e5a922', roughness: 0.48 });
  const litWinMat = new THREE.MeshStandardMaterial({
    color: '#ffcf7d',
    emissive: '#ff9d2e',
    emissiveIntensity: 1.05,
    roughness: 0.35,
  });
  const darkWinMat = new THREE.MeshStandardMaterial({ color: '#2b3e4c', roughness: 0.35 });

  trackedMats.add(trimMat);
  trackedMats.add(doorMat);
  trackedMats.add(jerryMat);
  trackedMats.add(litWinMat);
  trackedMats.add(darkWinMat);

  const neighborShadeTrees: Array<{ x: number; z: number; scale: number; variant: number }> = [];

  for (let hIdx = 0; hIdx < NEIGHBORHOOD_COMPOUNDS.length; hIdx++) {
    const h = NEIGHBORHOOD_COMPOUNDS[hIdx];
    const wallMat = new THREE.MeshStandardMaterial({
      color: h.wallColor,
      roughness: 0.9,
      metalness: 0.02,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: h.roofColor,
      roughness: 0.56,
      metalness: 0.42,
    });
    trackedMats.add(wallMat);
    trackedMats.add(roofMat);

    const house = new THREE.Group();
    house.name = `NeighborHomestead_${h.id}`;

    const plinth = new THREE.Mesh(housePlinthGeo, trimMat);
    plinth.position.y = 0.18;
    house.add(plinth);

    const body = new THREE.Mesh(houseBodyGeo, wallMat);
    body.position.y = 1.35;
    house.add(body);

    const roof = new THREE.Mesh(houseRoofGeo, roofMat);
    roof.position.y = 3.16;
    house.add(roof);

    for (const px of [-1.75, 1.75]) {
      const post = new THREE.Mesh(housePostGeo, trimMat);
      post.position.set(px, 1.25, 1.86);
      house.add(post);
    }

    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(0, 1.02, 1.71);
    house.add(door);

    const wMat = h.warmLit ? litWinMat : darkWinMat;
    for (const wx of [-1.2, 1.2]) {
      const w = new THREE.Mesh(houseWinGeo, wMat);
      w.position.set(wx, 1.48, 1.71);
      house.add(w);
    }

    const bench = new THREE.Mesh(benchSeatGeo, doorMat);
    bench.position.set(-1.15, 0.4, 2.35);
    house.add(bench);
    for (const bx of [-1.62, -0.68]) {
      const bLeg = new THREE.Mesh(benchLegGeo, trimMat);
      bLeg.position.set(bx, 0.19, 2.35);
      house.add(bLeg);
    }
    const jerry = new THREE.Mesh(jerryGeo, jerryMat);
    jerry.position.set(1.38, 0.22, 2.15);
    jerry.rotation.y = 0.4;
    house.add(jerry);

    house.position.set(h.x, groundHeightAt(h.x, h.z) - 0.04, h.z);
    house.rotation.y = h.rotY;
    if (h.z < -10) {
      kampalaNorthGroup.add(house);
    } else {
      kampalaPropsGroup.add(house);
    }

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

  // 4. Instanced Procedural Neighbor-Border & Far-Horizon Broadleaf Trees (Kampala Hills r = 55..138m)
  const perimeterInstancedTrees: THREE.InstancedMesh[] = [];
  const treeProtos = getProceduralOakTreePrototypes(options.maxAnisotropy);
  const southByChunk = new Map<string, { varIdx: number; mats: THREE.Matrix4[] }>();
  const northByChunk = new Map<string, { varIdx: number; mats: THREE.Matrix4[] }>();
  const td = new THREE.Object3D();

  const pushPerimeterTree = (tx: number, tz: number, varIdx: number, mat: THREE.Matrix4) => {
    const wedge = tx >= 0 ? 'E' : 'W';
    const isNorth = tz < -10;
    const mapTarget = isNorth ? northByChunk : southByChunk;
    const key = `${varIdx}_${wedge}`;
    let entry = mapTarget.get(key);
    if (!entry) {
      entry = { varIdx, mats: [] };
      mapTarget.set(key, entry);
    }
    entry.mats.push(mat);
  };

  for (const nt of neighborShadeTrees) {
    const ty = groundHeightAt(nt.x, nt.z) - 0.16;
    td.position.set(nt.x, ty, nt.z);
    td.rotation.set(0, hash(nt.x * 13 + nt.z) * Math.PI * 2, 0);
    td.scale.setScalar(nt.scale);
    td.updateMatrix();
    pushPerimeterTree(nt.x, nt.z, nt.variant % treeProtos.length, td.matrix.clone());
  }

  for (let i = 0; i < 64; i++) {
    const ang = (i / 64) * Math.PI * 2 + hash(i * 41) * 0.24;
    const rad = 54.0 + hash(i * 43) * 82.0;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    if (isInsideAnyCleanCompound(tx, tz, 3.0) || isOnMurramRoad(tx, tz, 2.2)) continue;

    const ty = groundHeightAt(tx, tz) - 0.18;
    const height = 6.2 + hash(i * 53) * 4.2;
    td.position.set(tx, ty, tz);
    td.rotation.set(0, hash(i * 47) * Math.PI * 2, 0);
    td.scale.setScalar(height);
    td.updateMatrix();
    pushPerimeterTree(tx, tz, i % treeProtos.length, td.matrix.clone());
  }

  for (const [key, { varIdx, mats }] of southByChunk.entries()) {
    const proto = treeProtos[varIdx];
    for (let pIdx = 0; pIdx < proto.length; pIdx++) {
      const part = proto[pIdx];
      const im = new THREE.InstancedMesh(part.geometry, part.material, mats.length);
      im.name = `FarWorldPerimeterOak_S_${key}_P${pIdx}`;
      mats.forEach((mat4, idx) => im.setMatrixAt(idx, mat4));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = false;
      kampalaPropsGroup.add(im);
      perimeterInstancedTrees.push(im);
    }
  }
  for (const [key, { varIdx, mats }] of northByChunk.entries()) {
    const proto = treeProtos[varIdx];
    for (let pIdx = 0; pIdx < proto.length; pIdx++) {
      const part = proto[pIdx];
      const im = new THREE.InstancedMesh(part.geometry, part.material, mats.length);
      im.name = `FarWorldPerimeterOak_N_${key}_P${pIdx}`;
      mats.forEach((mat4, idx) => im.setMatrixAt(idx, mat4));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.castShadow = false;
      im.receiveShadow = false;
      kampalaNorthGroup.add(im);
      perimeterInstancedTrees.push(im);
    }
  }

  const readyPromise = Promise.resolve();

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

  return { group, readyPromise, setPlace, setShadowsEnabled, dispose };
}

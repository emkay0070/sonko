import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WorldPlaceId } from '../game/progression';
import { isSharedResource, markAsSharedResource } from './modelLoader';
import {
  isInsideAnyCleanCompound,
  isOnMurramRoad,
  NEIGHBORHOOD_COMPOUNDS,
} from './murramRoads';
import { groundHeightAt } from './terrain';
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

  // Subgroups so lakeside can hide north-sector land objects cleanly
  const landPropsGroup = new THREE.Group();
  const northSectorGroup = new THREE.Group();
  const islandGroup = new THREE.Group();
  const mountainRingGroup = new THREE.Group();
  group.add(mountainRingGroup, landPropsGroup, northSectorGroup, islandGroup);

  // 1. Sculpted Smooth Rolling Kampala Green-and-Laterite Horizon Hills (radius 56m -> 166m)
  const buildMountainRidges = (target: THREE.Group, startDeg: number, endDeg: number, radialShift = 0) => {
    const segments = 128;
    const radialRings = 5;
    const radii = [56, 76, 102, 134, 166].map((r) => r + radialShift);
    const verts: number[] = [];
    const cols: number[] = [];
    const indices: number[] = [];

    const cFoothill = new THREE.Color('#6b4733');
    const cLush = new THREE.Color('#485f2e');
    const cRidge = new THREE.Color('#5a7144');
    const cMist = new THREE.Color('#788d8b');
    const tmp = new THREE.Color();

    const hillElevation = (ang: number, tRad: number): number => {
      // Smooth equatorial dome envelope rising gradually to undulating central ridges then tapering into haze
      const dome = Math.sin(tRad * Math.PI);
      const ridgeWaves =
        11.0 +
        Math.sin(ang * 3.0 + 0.6) * 5.2 +
        Math.cos(ang * 5.0 - 1.1) * 3.4 +
        Math.sin(ang * 9.0 + 2.2) * 1.6 +
        Math.cos(ang * 13.0 + 0.4) * 0.7;
      return dome * ridgeWaves;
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

        const baseFloorY = groundHeightAt(wx, wz) - 0.6;
        const crestH = hillElevation(ang, tRad);
        const wy = THREE.MathUtils.lerp(baseFloorY, Math.max(baseFloorY, crestH), Math.sin(tRad * Math.PI * 0.88));
        verts.push(wx, wy, wz);

        // Organic hillside color transition: laterite foothill -> Wakiso highland green -> equatorial mist crest
        tmp.copy(cFoothill).lerp(cLush, Math.min(1, tRad * 2.1));
        if (tRad > 0.35) {
          tmp.lerp(cRidge, Math.min(1, (tRad - 0.35) * 1.4));
        }
        const mistBlend = Math.min(0.82, Math.max(0, (tRad - 0.42) * 1.15) + Math.max(0, (wy - 9.0) * 0.032));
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
      roughness: 0.96,
      metalness: 0.0,
      flatShading: false,
    });
    trackedMats.add(ridgeMat);
    const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridgeMesh.castShadow = false;
    ridgeMesh.receiveShadow = false;
    target.add(ridgeMesh);
  };

  buildMountainRidges(mountainRingGroup, -20, 200);
  buildMountainRidges(northSectorGroup, 200, 340);

  // Soft distant green Lake Victoria islands & headlands (photorealistic aerial perspective across horizon)
  const buildLakeIslands = (target: THREE.Group) => {
    const segs = 68;
    const islGeo = new THREE.BufferGeometry();
    const verts: number[] = [];
    const cols: number[] = [];
    const cShore = new THREE.Color('#c8be9e');
    const cMid = new THREE.Color('#637a5b');
    const cTop = new THREE.Color('#7d9589');
    const tmp = new THREE.Color();

    const startDeg = 186;
    const endDeg = 354;
    const step = (endDeg - startDeg) / segs;

    for (let i = 0; i < segs; i++) {
      const a0 = THREE.MathUtils.degToRad(startDeg + i * step);
      const a1 = THREE.MathUtils.degToRad(startDeg + (i + 1) * step);
      const t0 = i / segs;
      const t1 = (i + 1) / segs;

      const rIn = 132;
      const rMid = 158;
      const rOut = 195;

      const wave0 =
        Math.max(0, Math.sin(t0 * Math.PI * 1.9 + 0.35)) * 3.8 +
        Math.max(0, Math.sin((t0 - 0.56) * Math.PI * 2.4)) * 2.9 +
        Math.sin(t0 * 11.0) * 0.65;
      const wave1 =
        Math.max(0, Math.sin(t1 * Math.PI * 1.9 + 0.35)) * 3.8 +
        Math.max(0, Math.sin((t1 - 0.56) * Math.PI * 2.4)) * 2.9 +
        Math.sin(t1 * 11.0) * 0.65;

      const h0 = Math.max(-0.55, wave0 - 0.35);
      const h1 = Math.max(-0.55, wave1 - 0.35);

      const x0i = Math.cos(a0) * rIn;
      const z0i = Math.sin(a0) * rIn;
      const x1i = Math.cos(a1) * rIn;
      const z1i = Math.sin(a1) * rIn;

      const x0m = Math.cos(a0) * rMid;
      const z0m = Math.sin(a0) * rMid;
      const x1m = Math.cos(a1) * rMid;
      const z1m = Math.sin(a1) * rMid;

      const x0o = Math.cos(a0) * rOut;
      const z0o = Math.sin(a0) * rOut;
      const x1o = Math.cos(a1) * rOut;
      const z1o = Math.sin(a1) * rOut;

      const p0 = tmp.copy(cMid).lerp(cTop, Math.min(1, Math.max(0, h0) / 4.2)).clone();
      const p1 = tmp.copy(cMid).lerp(cTop, Math.min(1, Math.max(0, h1) / 4.2)).clone();

      const push = (
        ax: number, ay: number, az: number, ca: THREE.Color,
        bx: number, by: number, bz: number, cb: THREE.Color,
        cx: number, cy: number, cz: number, cc: THREE.Color
      ) => {
        verts.push(ax, ay, az, bx, by, bz, cx, cy, cz);
        cols.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
      };

      push(x0i, -0.55, z0i, cShore, x0m, h0, z0m, p0, x1m, h1, z1m, p1);
      push(x0i, -0.55, z0i, cShore, x1m, h1, z1m, p1, x1i, -0.55, z1i, cShore);
      push(x0m, h0, z0m, p0, x0o, -0.55, z0o, cTop, x1o, -0.55, z1o, cTop);
      push(x0m, h0, z0m, p0, x1o, -0.55, z1o, cTop, x1m, h1, z1m, p1);
    }

    islGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    islGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    islGeo.computeVertexNormals();
    trackedGeos.add(islGeo);

    const islMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    });
    trackedMats.add(islMat);
    const islMesh = new THREE.Mesh(islGeo, islMat);
    islMesh.castShadow = false;
    islMesh.receiveShadow = false;
    target.add(islMesh);
  };
  buildLakeIslands(islandGroup);

  // 2. Instanced Rock Outcrops along Foothills (zero shadow-cast cost, single draw call per sector)
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const n = 0.8 + 0.35 * hash(i * 17 + 3);
    rPos.setXYZ(i, vx * n * 1.25, vy * n * 0.72, vz * n * 1.1);
  }
  rockGeo.computeVertexNormals();
  trackedGeos.add(rockGeo);

  const rockMat = new THREE.MeshStandardMaterial({
    color: '#7d736a',
    roughness: 0.92,
    metalness: 0.03,
    flatShading: true,
  });
  trackedMats.add(rockMat);

  const rockCount = 46;
  const landRocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const northRocks = new THREE.InstancedMesh(rockGeo, rockMat, 28);
  landRocks.castShadow = false;
  landRocks.receiveShadow = false;
  northRocks.castShadow = false;
  northRocks.receiveShadow = false;

  const dummy = new THREE.Object3D();
  const cRock = new THREE.Color();

  let lrIdx = 0;
  let nrIdx = 0;
  for (let i = 0; i < 140 && (lrIdx < rockCount || nrIdx < 28); i++) {
    const angle = (i / 140) * Math.PI * 2 + hash(i * 5) * 0.35;
    const radius = 26 + hash(i * 9 + 1) * 62;
    const rx = Math.cos(angle) * radius;
    const rz = Math.sin(angle) * radius;
    if (isInsideAnyCleanCompound(rx, rz, 2.5) || isOnMurramRoad(rx, rz, 1.8)) continue;
    const ry = groundHeightAt(rx, rz);

    dummy.position.set(rx, ry - 0.18, rz);
    dummy.rotation.set(hash(i * 3) * 0.35, hash(i * 7) * Math.PI * 2, hash(i * 11) * 0.35);
    const sc = 1.25 + hash(i * 13) * 2.85;
    dummy.scale.set(sc * (0.9 + hash(i) * 0.45), sc * (0.65 + hash(i + 2) * 0.5), sc);
    dummy.updateMatrix();

    cRock.set('#6f645c').lerp(new THREE.Color('#928274'), hash(i * 19));

    if (rz < -10) {
      if (nrIdx < 28) {
        northRocks.setMatrixAt(nrIdx, dummy.matrix);
        northRocks.setColorAt(nrIdx, cRock);
        nrIdx++;
      }
    } else if (lrIdx < rockCount) {
      landRocks.setMatrixAt(lrIdx, dummy.matrix);
      landRocks.setColorAt(lrIdx, cRock);
      lrIdx++;
    }
  }
  landRocks.count = lrIdx;
  landRocks.instanceMatrix.needsUpdate = true;
  if (landRocks.instanceColor) landRocks.instanceColor.needsUpdate = true;
  landRocks.computeBoundingSphere();

  northRocks.count = nrIdx;
  northRocks.instanceMatrix.needsUpdate = true;
  if (northRocks.instanceColor) northRocks.instanceColor.needsUpdate = true;
  northRocks.computeBoundingSphere();

  landPropsGroup.add(landRocks);
  northSectorGroup.add(northRocks);

  // 3. Visited Neighboring Homestead Compounds (clean yards connected by murram road network)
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

    // Front veranda wooden bench & yellow jerrycan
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
      northSectorGroup.add(house);
    } else {
      landPropsGroup.add(house);
    }

    // Plant 2 shade oaks safely OUTSIDE the clean compound perimeter & clear of murram roads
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

  // 4. Instanced Procedural Neighbor-Border & Far-Horizon Broadleaf Trees (r = 55..138m)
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
      landPropsGroup.add(im);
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
      northSectorGroup.add(im);
      perimeterInstancedTrees.push(im);
    }
  }

  const readyPromise = Promise.resolve();

  const setPlace = (place: WorldPlaceId) => {
    activePlace = place;
    const isLake = place === 'entebbe_lakeside';
    const isSchool = place === 'primary_schoolyard';
    northSectorGroup.visible = !isLake && !isSchool;
    islandGroup.visible = isLake;
    landPropsGroup.visible = !isLake && !isSchool;
    mountainRingGroup.visible = !isLake && !isSchool;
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

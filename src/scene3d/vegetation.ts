import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { terrainFbm2D } from './environmentFoundation';
import {
  isInsideAnyCleanCompound,
  isOnMurramRoad,
  NEIGHBORHOOD_COMPOUNDS,
} from './murramRoads';
import { CompoundTextureLibrary } from './pbrTextures';
import { buildGrassCoverField } from './proceduralBiomeCover';
import { groundHeightAt, groundNormalAt } from './terrain';
import { applyNaturalWindShader, SHARED_TREE_WIND_UNIFORMS } from './treeWind';
import {
  BananaClumpSpec,
  buildInstancedPawpawTrees,
  buildOptimizedBananaGroves,
  buildUgandanEcosystemLayer,
  FloraPlacement,
  PawpawTreeSpec,
} from './ugandanFlora';

function buildTaperedBranch(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  radialSegs: number,
  tubularSegs: number
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, rStart, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringCount = tubularSegs + 1;
  const vertsPerRing = radialSegs + 1;
  const center = new THREE.Vector3();
  const vert = new THREE.Vector3();

  for (let i = 0; i < ringCount; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    const radiusScale = THREE.MathUtils.lerp(1.0, rEnd / rStart, t);
    for (let j = 0; j < vertsPerRing; j++) {
      const idx = i * vertsPerRing + j;
      vert.fromBufferAttribute(pos, idx);
      vert.sub(center).multiplyScalar(radiusScale).add(center);
      pos.setXYZ(idx, vert.x, vert.y, vert.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface VegetationRig {
  group: THREE.Group;
  updateWind: (timeSec: number) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export function buildUgandanVegetation(
  tex: CompoundTextureLibrary,
  options?: { isSoftwareGl?: boolean; shadowsEnabled?: boolean; maxAnisotropy?: number }
): VegetationRig {
  const group = new THREE.Group();
  group.name = 'UgandanCompoundVegetation';
  const isSoftwareGl = Boolean(options?.isSoftwareGl);
  const shadowsActive = !isSoftwareGl && (options?.shadowsEnabled ?? true);
  const maxAniso = options?.maxAnisotropy ?? 4;

  // =========================================================================
  // 1. HERO MATURE UGANDAN MANGO TREE (*OMUYEMBE*) AT (-5.4, 4.4)
  //    Single merged bark mesh + tertiary twigs + 780 3-layer volumetric sprays
  //    + dangling mango fruit clusters + shaded root understory!
  // =========================================================================
  const mango = new THREE.Group();
  mango.name = 'HeroMangoTree';
  const mx = -5.4;
  const mz = 4.4;
  const my = groundHeightAt(mx, mz);
  mango.position.set(mx, my, mz);

  const barkMap = tex.barkAlbedo.clone();
  barkMap.repeat.set(2.2, 5.5);
  barkMap.needsUpdate = true;
  const barkNorm = tex.barkNormal.clone();
  barkNorm.repeat.set(2.2, 5.5);
  barkNorm.needsUpdate = true;

  const barkMat = new THREE.MeshStandardMaterial({
    map: barkMap,
    normalMap: barkNorm,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.92,
    metalness: 0.01,
  });
  applyNaturalWindShader(barkMat, {
    swayScaleM: 0.072,
    flutterScaleM: 0,
    heightMode: 'worldMeters',
    heightBaseM: 1.5,
    refHeightM: 4.3,
    useModelRoot: true,
    bendExponent: 1.75,
  });

  const barkParts: THREE.BufferGeometry[] = [];
  // Main gnarled trunk curving organically upward
  const trunkPts = [
    new THREE.Vector3(0, -0.15, 0),
    new THREE.Vector3(0.08, 0.85, -0.05),
    new THREE.Vector3(0.24, 1.85, -0.12),
    new THREE.Vector3(0.32, 2.65, -0.04),
  ];
  barkParts.push(buildTaperedBranch(trunkPts, 0.44, 0.27, 13, 16));

  // Exposed surface root buttresses gripping red murram soil
  for (let r = 0; r < 5; r++) {
    const a = (r / 5) * Math.PI * 2 + 0.3;
    barkParts.push(
      buildTaperedBranch(
        [
          new THREE.Vector3(Math.cos(a) * 0.22, 0.35, Math.sin(a) * 0.22),
          new THREE.Vector3(Math.cos(a) * 0.56, 0.08, Math.sin(a) * 0.56),
          new THREE.Vector3(Math.cos(a) * 0.95, -0.08, Math.sin(a) * 0.95),
        ],
        0.14,
        0.035,
        7,
        9
      )
    );
  }

  // Primary scaffold limbs, secondary forks, and fine tertiary twiglets
  const crownNodes: Array<{ pos: THREE.Vector3; weight: number }> = [];
  const limbTargets = [
    new THREE.Vector3(2.3, 4.35, -0.95),
    new THREE.Vector3(1.85, 4.55, 1.45),
    new THREE.Vector3(-0.35, 4.95, 2.05),
    new THREE.Vector3(-1.95, 4.45, 0.35),
    new THREE.Vector3(-1.2, 4.6, -1.75),
    new THREE.Vector3(0.55, 5.45, -0.15),
  ];

  const rng = mulberry(2026);
  limbTargets.forEach((tip, i) => {
    const start = new THREE.Vector3(0.28, 2.35 + (i % 2) * 0.25, -0.05);
    const mid = start.clone().lerp(tip, 0.52);
    mid.y += 0.35;
    mid.x += (rng() - 0.5) * 0.4;
    barkParts.push(buildTaperedBranch([start, mid, tip], 0.21, 0.072, 9, 12));
    crownNodes.push({ pos: mid.clone().lerp(tip, 0.5), weight: 0.75 });
    crownNodes.push({ pos: tip.clone(), weight: 1.0 });

    // 3 secondary branches splitting from each primary scaffold limb
    for (let s = 0; s < 3; s++) {
      const branchOrigin = start.clone().lerp(tip, 0.55 + s * 0.16);
      const subTip = tip
        .clone()
        .add(new THREE.Vector3((rng() - 0.5) * 2.15, 0.25 + rng() * 0.92, (rng() - 0.5) * 2.15));
      const subMid = branchOrigin.clone().lerp(subTip, 0.5);
      subMid.y += 0.18;
      barkParts.push(buildTaperedBranch([branchOrigin, subMid, subTip], 0.085, 0.024, 6, 8));
      crownNodes.push({ pos: subTip, weight: 1.0 });

      // Fine tertiary twig transition into leaf sprays
      const twigTip = subMid
        .clone()
        .add(new THREE.Vector3((rng() - 0.5) * 0.95, 0.28 + rng() * 0.48, (rng() - 0.5) * 0.95));
      barkParts.push(buildTaperedBranch([subMid, twigTip], 0.038, 0.012, 4, 4));
      crownNodes.push({ pos: twigTip, weight: 0.85 });
    }
  });

  // Merge all Mango bark geometry into 1 draw call (saves 29 draw calls!)
  const mergedMangoBarkGeo = mergeGeometries(barkParts, false);
  for (const bp of barkParts) bp.dispose();
  mergedMangoBarkGeo.computeBoundingSphere();

  const mangoBarkMesh = new THREE.Mesh(mergedMangoBarkGeo, barkMat);
  mangoBarkMesh.name = 'HeroMangoMergedBark';
  mangoBarkMesh.castShadow = shadowsActive;
  mangoBarkMesh.receiveShadow = shadowsActive;
  mango.add(mangoBarkMesh);

  // 3-plane crossed leaf cluster spray for richer 3D volume from all viewing angles
  const cardA = new THREE.PlaneGeometry(0.76, 0.76);
  const cardB = new THREE.PlaneGeometry(0.76, 0.76);
  cardB.rotateY(Math.PI * 0.5);
  cardB.rotateZ(0.22);
  const cardC = new THREE.PlaneGeometry(0.7, 0.7);
  cardC.rotateX(Math.PI * 0.34);
  cardC.rotateY(0.6);

  const sprayGeo = mergeGeometries([cardA, cardB, cardC], false);
  cardA.dispose();
  cardB.dispose();
  cardC.dispose();
  sprayGeo.computeBoundingSphere();

  const mangoLeafMat = new THREE.MeshStandardMaterial({
    map: tex.mangoLeafMap,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.54,
    metalness: 0.02,
  });
  mangoLeafMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec2 vMangoUv;\n` +
      shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\nvMangoUv = uv;`);
    shader.fragmentShader =
      `varying vec2 vMangoUv;\n` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.09 * smoothstep(0.25, 0.95, vMangoUv.y);`
      );
  };
  mangoLeafMat.customProgramCacheKey = () => 'sonko-hero-mango-canopy-v2';
  applyNaturalWindShader(mangoLeafMat, {
    swayScaleM: 0.072,
    flutterScaleM: 0.03,
    heightMode: 'worldMeters',
    heightBaseM: 1.5,
    refHeightM: 4.3,
    useModelRoot: true,
    bendExponent: 1.75,
  });

  const dummy = new THREE.Object3D();
  const cLeaf = new THREE.Color();
  const cCore = new THREE.Color('#253f16');
  const cMid = new THREE.Color('#477024');
  const cSun = new THREE.Color('#7ca337');

  const sprayMatrices: THREE.Matrix4[] = [];
  const sprayColors: THREE.Color[] = [];
  const crownCenter = new THREE.Vector3(0.25, 4.75, -0.05);

  for (const node of crownNodes) {
    const countHere = Math.max(11, Math.round(18 * node.weight));
    for (let k = 0; k < countHere; k++) {
      const rDist = 0.18 + Math.pow(rng(), 0.72) * 1.12;
      const theta = rng() * Math.PI * 2;
      const phi = (rng() - 0.35) * Math.PI * 0.85;
      const px = node.pos.x + Math.cos(theta) * Math.cos(phi) * rDist;
      const py = node.pos.y + Math.sin(phi) * rDist * 0.68;
      const pz = node.pos.z + Math.sin(theta) * Math.cos(phi) * rDist;

      dummy.position.set(px, py, pz);
      dummy.rotation.set((rng() - 0.5) * 1.15, rng() * Math.PI * 2, (rng() - 0.5) * 1.15);
      const sc = (0.78 + rng() * 0.68) * (0.9 + node.weight * 0.12);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      sprayMatrices.push(dummy.matrix.clone());

      // Volumetric AO from interior shaded core out to sun-blessed upper canopy crown
      const radialExpose = THREE.MathUtils.clamp(
        new THREE.Vector3(px, py, pz).distanceTo(crownCenter) / 2.75,
        0,
        1
      );
      const heightTint = THREE.MathUtils.clamp((py - 3.6) / 2.5, 0, 1);
      const expo = THREE.MathUtils.clamp(radialExpose * 0.52 + heightTint * 0.52, 0.06, 1.0);
      if (expo < 0.5) cLeaf.copy(cCore).lerp(cMid, expo * 2.0);
      else cLeaf.copy(cMid).lerp(cSun, (expo - 0.5) * 2.0);
      sprayColors.push(cLeaf.clone());
    }
  }

  const canopyInst = new THREE.InstancedMesh(sprayGeo, mangoLeafMat, sprayMatrices.length);
  canopyInst.name = 'MangoCanopyFoliage';
  canopyInst.castShadow = false;
  canopyInst.receiveShadow = false;
  canopyInst.userData.__noCastShadow = true;
  canopyInst.userData.__noReceiveShadow = true;
  sprayMatrices.forEach((mat4, i) => {
    canopyInst.setMatrixAt(i, mat4);
    canopyInst.setColorAt(i, sprayColors[i]);
  });
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  canopyInst.computeBoundingSphere();
  mango.add(canopyInst);

  // Hanging ripe & green mangoes nestled cleanly below canopy branches (1 InstancedMesh)
  const mangoFruitGeo = new THREE.SphereGeometry(0.068, 8, 7);
  mangoFruitGeo.scale(0.78, 1.24, 0.86);
  const mangoFruitMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.42,
    metalness: 0.03,
  });
  applyNaturalWindShader(mangoFruitMat, {
    swayScaleM: 0.072,
    flutterScaleM: 0.015,
    heightMode: 'worldMeters',
    heightBaseM: 1.5,
    refHeightM: 4.3,
    useModelRoot: true,
    bendExponent: 1.75,
  });

  const fruitCount = 26;
  const mangoFruitInst = new THREE.InstancedMesh(mangoFruitGeo, mangoFruitMat, fruitCount);
  mangoFruitInst.name = 'HeroMangoFruits';
  mangoFruitInst.userData.__noCastShadow = true;
  mangoFruitInst.userData.__noReceiveShadow = true;
  const fruitPalette = ['#68962a', '#9eb832', '#d68f24', '#cf5c24', '#7ea32c'];
  for (let i = 0; i < fruitCount; i++) {
    const node = crownNodes[(i * 3) % crownNodes.length];
    const fa = rng() * Math.PI * 2;
    const fr = 0.25 + rng() * 0.62;
    dummy.position.set(
      node.pos.x + Math.cos(fa) * fr,
      node.pos.y - 0.34 - rng() * 0.25,
      node.pos.z + Math.sin(fa) * fr
    );
    dummy.rotation.set(0.14 * (rng() - 0.5), fa, 0.14 * (rng() - 0.5));
    dummy.scale.setScalar(0.85 + rng() * 0.35);
    dummy.updateMatrix();
    mangoFruitInst.setMatrixAt(i, dummy.matrix);
    cLeaf.set(fruitPalette[i % fruitPalette.length]);
    mangoFruitInst.setColorAt(i, cLeaf);
  }
  mangoFruitInst.instanceMatrix.needsUpdate = true;
  if (mangoFruitInst.instanceColor) mangoFruitInst.instanceColor.needsUpdate = true;
  mangoFruitInst.computeBoundingSphere();
  mango.add(mangoFruitInst);
  group.add(mango);

  // =========================================================================
  // 2. OPTIMIZED MATOOKE / BANANA PLANTATIONS (5 Draw Calls Total Across World!)
  //    Main compound corners + Neighboring homestead moist pockets!
  // =========================================================================
  const bananaClumps: BananaClumpSpec[] = [
    // Inside main compound walls (moist garden corners cleanly away from playable yard)
    { x: 5.9, z: -6.9, seed: 3101, scale: 1.0 },
    { x: -5.7, z: -7.8, seed: 3207, scale: 0.92 },
    { x: 5.95, z: 8.15, seed: 3319, scale: 0.88 },
  ];

  // Add lush matooke banana groves tucked right behind & beside neighboring homesteads
  NEIGHBORHOOD_COMPOUNDS.forEach((h, hIdx) => {
    for (let b = 0; b < 3; b++) {
      const ang = h.rotY + Math.PI * (0.58 + b * 0.38);
      const rad = h.cleanRadius + 1.4 + (b % 2) * 1.3;
      const bx = h.x + Math.cos(ang) * rad;
      const bz = h.z + Math.sin(ang) * rad;
      if (!isOnMurramRoad(bx, bz, 1.8) && !isInsideAnyCleanCompound(bx, bz, 0.9)) {
        bananaClumps.push({
          x: bx,
          z: bz,
          seed: 3500 + hIdx * 97 + b * 17,
          scale: 0.9 + ((hIdx + b) % 3) * 0.11,
        });
      }
    }
  });

  const bananaGroves = buildOptimizedBananaGroves({
    clumps: bananaClumps,
    heightAt: groundHeightAt,
    textures: tex,
    isSoftwareGl,
    shadowsEnabled: shadowsActive,
    namePrefix: 'KampalaMatookeGroves',
  });
  group.add(bananaGroves.group);

  // =========================================================================
  // 3. INSTANCED PAWPAW TREES (*EPAPALI*) NEAR COMPOUND & NEIGHBORS
  // =========================================================================
  const pawpawSpecs: PawpawTreeSpec[] = [
    { x: -7.2, z: 5.65, height: 3.4, seed: 4101 },
    { x: 7.0, z: -2.45, height: 3.15, seed: 4203 },
  ];
  NEIGHBORHOOD_COMPOUNDS.forEach((h, idx) => {
    const a = h.rotY + Math.PI * 0.28;
    const px = h.x + Math.cos(a) * (h.cleanRadius + 1.15);
    const pz = h.z + Math.sin(a) * (h.cleanRadius + 1.15);
    if (!isOnMurramRoad(px, pz, 1.6) && !isInsideAnyCleanCompound(px, pz, 0.8)) {
      pawpawSpecs.push({ x: px, z: pz, height: 2.95 + (idx % 3) * 0.35, seed: 4300 + idx * 41 });
    }
  });

  const pawpawGrove = buildInstancedPawpawTrees({
    trees: pawpawSpecs,
    heightAt: groundHeightAt,
    maxAnisotropy: maxAniso,
    isSoftwareGl,
    shadowsEnabled: shadowsActive,
    namePrefix: 'KampalaPawpawTrees',
  });
  group.add(pawpawGrove.group);

  // =========================================================================
  // 4. UGANDAN MID-LEVEL ECOLOGICAL ECOSYSTEM & COMPOUND GROUND DETAIL
  //    Bougainvillea, Hibiscus, Lantana, Cassava & Maize Shambas, Ferns,
  //    Broadleaf Taro, Aloe Vera, Wild Bushes, Mossy Boulders, Fallen Twigs & Leaves
  // =========================================================================
  const ecoPlacements: FloraPlacement[] = [
    // A. Main Kampala Compound Fence & House Margin Flora (playable court & gate completely clear!)
    // Vivid Bougainvillea cascades along boundary wall corners
    { species: 'bougainvillea', x: -6.45, z: -2.9, scale: 1.08, tintHex: '#e298cf' },
    { species: 'bougainvillea', x: -6.15, z: 7.35, scale: 1.0, tintHex: '#f0b6d0' },
    { species: 'bougainvillea', x: 6.75, z: 6.15, scale: 1.05, tintHex: '#da8ce6' },
    { species: 'bougainvillea', x: 6.55, z: 1.35, scale: 0.96, tintHex: '#e8a2c8' },
    // Glossy Red Hibiscus near east boundary & coop fence
    { species: 'hibiscus', x: 6.85, z: -0.65, scale: 1.02 },
    { species: 'hibiscus', x: 4.15, z: -7.6, scale: 0.95 },
    { species: 'hibiscus', x: -2.4, z: -7.85, scale: 0.98 },
    // Orange-Gold Lantana compound boundary shrubs
    { species: 'lantana', x: -1.9, z: 7.9, scale: 1.02 },
    { species: 'lantana', x: 2.8, z: 8.2, scale: 0.96 },
    { species: 'lantana', x: 6.9, z: -5.9, scale: 0.92 },

    // Succulent Aloe Vera rosettes near sunlit veranda steps, boulders & wall edges
    { species: 'aloe', x: -4.25, z: 3.1, scale: 1.08 },
    { species: 'aloe', x: -4.18, z: 5.7, scale: 0.92 },
    { species: 'aloe', x: -6.25, z: 2.85, scale: 1.02 },
    { species: 'aloe', x: 6.95, z: 2.05, scale: 0.96 },
    { species: 'aloe', x: 6.95, z: 5.55, scale: 0.9 },

    // Shaded Ferns & Broadleaf Ground Plants around Mango Root Buttresses & Moist Banana Bases
    { species: 'fern', x: -6.35, z: 4.95, scale: 1.05 },
    { species: 'fern', x: -4.65, z: 5.25, scale: 0.92 },
    { species: 'fern', x: -6.15, z: 3.45, scale: 0.98 },
    { species: 'fern', x: 5.25, z: -6.45, scale: 1.05 },
    { species: 'fern', x: -5.15, z: -7.25, scale: 1.0 },
    { species: 'broadleaf', x: 5.65, z: -7.55, scale: 1.08 },
    { species: 'broadleaf', x: -6.3, z: -7.35, scale: 1.0 },
    { species: 'broadleaf', x: 5.4, z: 7.7, scale: 0.98 },
    { species: 'broadleaf', x: -6.0, z: 5.3, scale: 0.95 },

    // Mossy Laterite Rocks around Hero Mango Tree & Gate Border
    { species: 'rock', x: -6.45, z: 3.75, scale: 1.15 },
    { species: 'rock', x: -4.35, z: 5.35, scale: 0.82 },
    { species: 'rock', x: 6.75, z: 5.85, scale: 0.9 },
  ];

  // B. Fallen Dried Leaves & Crooked Twigs under Hero Mango & Compound Walls
  for (let i = 0; i < 42; i++) {
    const a = rng() * Math.PI * 2;
    const r = 0.55 + Math.pow(rng(), 0.72) * 3.15;
    ecoPlacements.push({
      species: 'fallenLeaves',
      x: -5.4 + Math.cos(a) * r,
      z: 4.4 + Math.sin(a) * r,
      scale: 0.75 + rng() * 0.55,
      alignSlope: true,
    });
  }
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2;
    const r = 0.65 + rng() * 2.6;
    ecoPlacements.push({
      species: 'fallenTwig',
      x: -5.4 + Math.cos(a) * r,
      z: 4.4 + Math.sin(a) * r,
      scale: 0.78 + rng() * 0.55,
      alignSlope: true,
    });
  }
  for (let i = 0; i < 14; i++) {
    ecoPlacements.push({
      species: 'fallenLeaves',
      x: -4.55 + (rng() - 0.5) * 0.7,
      z: -6.0 + rng() * 9.5,
      scale: 0.7 + rng() * 0.45,
      alignSlope: true,
    });
  }

  // C. Cultivated Smallholder Ugandan *Shambas* (Cassava & Maize Plots) + Neighbor Hedges
  const shambaZones = [
    { cx: 29.0, cz: 17.5, rows: 4, cols: 5, crop: 'maize' as const },
    { cx: 47.0, cz: 16.5, rows: 4, cols: 5, crop: 'cassava' as const },
    { cx: -24.5, cz: 39.0, rows: 4, cols: 5, crop: 'maize' as const },
    { cx: -27.0, cz: -38.0, rows: 4, cols: 5, crop: 'cassava' as const },
    { cx: 36.5, cz: -28.0, rows: 4, cols: 5, crop: 'maize' as const },
    { cx: -52.0, cz: 26.0, rows: 4, cols: 5, crop: 'cassava' as const },
  ];
  for (const sz of shambaZones) {
    for (let r = 0; r < sz.rows; r++) {
      for (let c = 0; c < sz.cols; c++) {
        const px = sz.cx + (c - sz.cols * 0.5) * 1.15 + (rng() - 0.5) * 0.28;
        const pz = sz.cz + (r - sz.rows * 0.5) * 1.2 + (rng() - 0.5) * 0.28;
        if (isInsideAnyCleanCompound(px, pz, 1.4) || isOnMurramRoad(px, pz, 1.4)) continue;
        ecoPlacements.push({
          species: sz.crop,
          x: px,
          z: pz,
          scale: 0.85 + rng() * 0.34,
        });
      }
    }
  }

  // Neighboring Homestead Perimeter Flowering Hedges & Aloe
  NEIGHBORHOOD_COMPOUNDS.forEach((h, hIdx) => {
    for (let k = 0; k < 5; k++) {
      const ang = h.rotY + Math.PI * (0.35 + k * 0.32);
      const rad = h.cleanRadius + 0.85;
      const hx = h.x + Math.cos(ang) * rad;
      const hz = h.z + Math.sin(ang) * rad;
      if (isOnMurramRoad(hx, hz, 1.6) || isInsideAnyCleanCompound(hx, hz, 0.6)) continue;
      const species = k % 3 === 0 ? 'bougainvillea' : k % 3 === 1 ? 'hibiscus' : 'lantana';
      ecoPlacements.push({
        species,
        x: hx,
        z: hz,
        scale: 0.92 + ((hIdx + k) % 3) * 0.14,
      });
    }
  });

  // D. Ecological Hillside Vegetation Pockets, Boundary Hedges & Slope Bushes (organic FBM clumping r = 18.5m..68m)
  const wildPocketCount = isSoftwareGl ? 85 : 185;
  let placedWild = 0;
  for (let attempt = 0; attempt < wildPocketCount * 4 && placedWild < wildPocketCount; attempt++) {
    const u = rng();
    const pRad = THREE.MathUtils.lerp(18.8, 66.0, Math.pow(u, 0.78));
    const pAng = rng() * Math.PI * 2;
    const px = Math.cos(pAng) * pRad;
    const pz = Math.sin(pAng) * pRad;
    if (Math.hypot(px, pz) < 18.8) continue;
    if (isInsideAnyCleanCompound(px, pz, 1.8) || isOnMurramRoad(px, pz, 1.3)) continue;

    // Clump naturally along hillside moisture & woodland margins via coherent multi-octave noise
    const clumpDensity = terrainFbm2D(px * 0.065 + 2.4, pz * 0.065 - 1.9, 2, 641);
    if (clumpDensity < 0.42 && rng() > 0.25) continue;

    const roll = rng();
    const sp = roll < 0.45 ? 'wildBush' : roll < 0.68 ? 'lantana' : roll < 0.85 ? 'fern' : 'broadleaf';
    ecoPlacements.push({
      species: sp,
      x: px,
      z: pz,
      scale: 0.82 + rng() * 0.65,
      alignSlope: true,
    });
    placedWild++;
  }

  const ecoLayer = buildUgandanEcosystemLayer({
    name: 'KampalaEcologicalFlora',
    placements: ecoPlacements,
    heightAt: groundHeightAt,
    normalAt: groundNormalAt,
    maxAnisotropy: maxAniso,
    isSoftwareGl,
    shadowsEnabled: shadowsActive,
    textures: tex,
    chunkByQuadrant: true,
    castShadowsOnShrubs: true,
  });
  group.add(ecoLayer.group);

  // =========================================================================
  // 5. DENSE CLOSE-TO-MID 3D GRASS CARPET (Clean Compounds & Roads Preserved!)
  // =========================================================================
  const grassField = buildGrassCoverField({
    seed: 202608,
    isSoftwareGl,
    receiveShadow: false,
    fadeStartM: 46,
    fadeEndM: 72,
    softwareDensityScale: 0.28,
    minTallGrassRadius: 21.5,
    customExclude: (x, z) =>
      isInsideAnyCleanCompound(x, z, 2.0) || isOnMurramRoad(x, z, 0.42),
    circles: [
      {
        cx: 0,
        cz: 0,
        innerRadius: 16.4,
        outerRadius: 28.0,
        count: 7200,
        variantWeights: [0.18, 0.34, 0.26, 0.1, 0.03, 0.02, 0.07],
        minScale: 1.05,
        maxScale: 1.62,
        drynessBias: 0.26,
      },
      {
        cx: 0,
        cz: 0,
        innerRadius: 28.0,
        outerRadius: 48.0,
        count: 10500,
        variantWeights: [0.08, 0.28, 0.28, 0.16, 0.1, 0.04, 0.06],
        minScale: 1.22,
        maxScale: 1.88,
        drynessBias: 0.34,
      },
      {
        cx: 0,
        cz: 0,
        innerRadius: 48.0,
        outerRadius: 72.0,
        count: 4800,
        variantWeights: [0.02, 0.16, 0.26, 0.22, 0.22, 0.08, 0.04],
        minScale: 1.42,
        maxScale: 2.15,
        drynessBias: 0.4,
      },
    ],
  });
  group.add(grassField.group);

  return {
    group,
    updateWind: (timeSec: number) => {
      SHARED_TREE_WIND_UNIFORMS.uWindTime.value = timeSec;
    },
    setShadowsEnabled: (enabled: boolean) => {
      const active = !isSoftwareGl && enabled;
      mangoBarkMesh.castShadow = active;
      mangoBarkMesh.receiveShadow = active;
      bananaGroves.setShadowsEnabled(enabled);
      pawpawGrove.setShadowsEnabled(enabled);
      ecoLayer.setShadowsEnabled(enabled);
      grassField.setShadowsEnabled(enabled);
    },
    dispose: () => {
      grassField.dispose();
      ecoLayer.dispose();
      pawpawGrove.dispose();
      bananaGroves.dispose();
      mangoFruitInst.dispose();
      mangoFruitGeo.dispose();
      mangoFruitMat.dispose();
      canopyInst.dispose();
      sprayGeo.dispose();
      mangoLeafMat.dispose();
      mergedMangoBarkGeo.dispose();
      barkMap.dispose();
      barkNorm.dispose();
      barkMat.dispose();
    },
  };
}

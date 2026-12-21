import * as THREE from 'three';
import { getProceduralOakTreeLodPrototypes } from './distantWorld';
import { buildGroundedBoulderMatrix } from './environmentFoundation';
import { isSharedResource } from './modelLoader';
import {
  isInsideAnyCleanCompound,
  isOnMurramRoad,
  MAIN_COMPOUND_TREE_MIN_RADIUS,
} from './murramRoads';
import { CompoundTextureLibrary } from './pbrTextures';
import {
  BiomeTreePrototype,
  buildMossyLateriteBoulderGeometry,
  buildWoodlandShrubGeometry,
  createWoodlandShrubMaterial,
  getProceduralPineLodPrototypes,
} from './proceduralBiomeCover';
import { freezeStaticMatrices } from './staticBatching';
import { groundHeightAt, groundNormalAt } from './terrain';
import { buildUgandanEcosystemLayer, FloraPlacement } from './ugandanFlora';

export interface PineForestRig {
  group: THREE.Group;
  readyPromise: Promise<void>;
  update?: (camPos?: THREE.Vector3) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

interface PlacementSpec {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  variant: number;
  sink?: number;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Generates dense far-world pine & broadleaf woodland groves and rocky escarpment outcrops
 * across the outer Kampala terraced hills (r = 23m .. 140m), leaving the main compound,
 * all visited neighboring homestead perimeters, and the murram road network completely clean.
 */
function buildFarWorldBiomeSpecs(): {
  maturePines: PlacementSpec[];
  saplings: PlacementSpec[];
  broadleaf: PlacementSpec[];
  rockyHills: PlacementSpec[];
} {
  const maturePines: PlacementSpec[] = [];
  const saplings: PlacementSpec[] = [];
  const broadleaf: PlacementSpec[] = [];
  const rockyHills: PlacementSpec[] = [];

  // Clustered hillside grove centers [cx, cz, treeCount, spreadRadius, treeType]
  const groves: Array<[number, number, number, number, 'pine' | 'oak' | 'mixed']> = [
    [-31, -28, 16, 12, 'pine'], // North-West upper ridge pine forest
    [-4, -36, 16, 13, 'pine'], // Deep North skyline pine ridge
    [28, -32, 16, 13, 'mixed'], // North-East undulating hillside woodland
    [-35, 2, 14, 11, 'mixed'], // Far West slope behind homestead
    [-32, 32, 14, 12, 'pine'], // South-West valley treeline
    [14, 34, 13, 12, 'oak'], // South savanna broadleaf scatter
    [34, 28, 14, 12, 'mixed'], // South-East hillside
    [-58, -48, 22, 18, 'pine'], // Outer horizon North-West timberline
    [56, -54, 22, 18, 'pine'], // Outer horizon North-East timberline
    [66, -12, 18, 16, 'mixed'], // Distant East ridge grove beyond homestead
    [-68, 34, 18, 16, 'pine'], // Distant South-West ridge
    [4, -74, 24, 20, 'pine'], // High North ridge forest belt
    [62, 48, 20, 18, 'mixed'], // Far South-East forested valley
    [-62, -16, 18, 16, 'mixed'], // Far West terraced slopes
    [-22, 74, 20, 18, 'oak'], // Far South valley woodland
    [28, 72, 18, 17, 'pine'], // Far South-East pine stand
    [-92, -62, 22, 22, 'pine'], // Drone vista NW forest massif
    [88, -68, 22, 22, 'pine'], // Drone vista NE forest massif
    [98, 22, 20, 20, 'mixed'], // Drone vista East ridge timberline
    [-96, 46, 20, 20, 'mixed'], // Drone vista SW terraced woodland
    [10, 102, 22, 22, 'pine'], // Drone vista deep South forest
    [6, -106, 22, 22, 'pine'], // Drone vista deep North forest
  ];

  let seed = 910;
  for (const [gx, gz, count, spread, kind] of groves) {
    for (let i = 0; i < count; i++) {
      seed++;
      const ang = hash(seed * 13.7) * Math.PI * 2;
      const dist = Math.sqrt(hash(seed * 29.3)) * spread;
      const x = gx + Math.cos(ang) * dist;
      const z = gz + Math.sin(ang) * dist;
      const r = Math.hypot(x, z);
      if (r < MAIN_COMPOUND_TREE_MIN_RADIUS || r > 140) continue;
      if (isInsideAnyCleanCompound(x, z, 3.0) || isOnMurramRoad(x, z, 2.0)) continue;

      const roll = hash(seed * 41.1);
      const usePine =
        kind === 'pine' ? roll < 0.88 : kind === 'oak' ? roll < 0.22 : roll < 0.65;

      if (usePine) {
        if (hash(seed * 47.3) < 0.22) {
          saplings.push({
            x,
            z,
            scale: 1.55 + hash(seed * 51.7) * 0.85,
            rotY: hash(seed * 67.3) * Math.PI * 2,
            variant: seed % 4,
            sink: 0.08,
          });
        } else {
          maturePines.push({
            x,
            z,
            scale: 4.15 + hash(seed * 53.9) * 2.45,
            rotY: hash(seed * 67.3) * Math.PI * 2,
            variant: seed % 4,
            sink: 0.16,
          });
        }
      } else {
        broadleaf.push({
          x,
          z,
          scale: 4.8 + hash(seed * 59.1) * 2.8,
          rotY: hash(seed * 71.7) * Math.PI * 2,
          variant: seed % 6,
          sink: 0.16,
        });
      }
    }
  }

  // Sculpted rocky hill ridges & terrace escarpment boulder clusters (r = 25m .. 138m)
  const rockClusters: Array<[number, number, number, number]> = [
    [-26, -24, 6, 5.5],
    [29, -20, 6, 5.5],
    [54, -8, 7, 6.5],
    [-56, -24, 7, 6.5],
    [22, 42, 6, 6.0],
    [-34, 48, 7, 6.5],
    [68, 28, 7, 7.0],
    [-70, 6, 7, 7.0],
    [12, -58, 7, 7.5],
    [-46, -64, 7, 7.5],
    [62, -64, 7, 7.5],
    [-76, -54, 6, 7.5],
    [82, -16, 6, 7.5],
    [-82, 54, 6, 7.5],
    [48, 78, 6, 8.0],
    [-24, 86, 6, 8.0],
    [4, -88, 6, 8.0],
    [-8, 66, 6, 6.5],
    [42, -46, 6, 6.0],
    [-50, 32, 6, 6.0],
  ];

  const slopeNorm = new THREE.Vector3();
  let rSeed = 4401;
  for (const [cx, cz, cnt, spread] of rockClusters) {
    for (let i = 0; i < cnt; i++) {
      rSeed++;
      const ang = hash(rSeed * 11.3) * Math.PI * 2;
      const dist = Math.sqrt(hash(rSeed * 19.7)) * spread;
      const x = cx + Math.cos(ang) * dist;
      const z = cz + Math.sin(ang) * dist;
      const r = Math.hypot(x, z);
      if (r < 25 || r > 138) continue;
      if (isInsideAnyCleanCompound(x, z, 2.8) || isOnMurramRoad(x, z, 1.8)) continue;

      groundNormalAt(x, z, slopeNorm);
      const slope = Math.hypot(slopeNorm.x, slopeNorm.z);
      const slopeBoost = slope > 0.25 ? 1.25 : 1.0;

      rockyHills.push({
        x,
        z,
        scale: (1.45 + hash(rSeed * 31.1) * 2.55) * slopeBoost,
        rotY: hash(rSeed * 37.9) * Math.PI * 2,
        variant: rSeed % 8,
        sink: 0.24,
      });
    }
  }

  return { maturePines, saplings, broadleaf, rockyHills };
}

const FAR_WORLD_BIOME = buildFarWorldBiomeSpecs();

export function buildPineForestSurroundings(options: {
  isSoftwareGl: boolean;
  shadowsEnabled: () => boolean;
  maxAnisotropy: number;
  textures?: CompoundTextureLibrary;
  onLoaded?: () => void;
}): PineForestRig {
  const group = new THREE.Group();
  group.name = 'PineForestSurroundings';

  const keptGeos = new Set<THREE.BufferGeometry>();
  const keptMats = new Set<THREE.Material>();
  const instancedMeshes: THREE.InstancedMesh[] = [];
  const shadowsActive = !options.isSoftwareGl && options.shadowsEnabled();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    keptGeos.add(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    keptMats.add(m);
    return m;
  };

  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const nrm = new THREE.Vector3();
  const cTmp = new THREE.Color();

  // Cardinal 90° wedges ('N','E','S','W') or North/South halves ('N','S') so Three.js frustum-culls out-of-view trees/shrubs
  const cardinalWedge = (x: number, z: number): 'N' | 'E' | 'S' | 'W' => {
    if (Math.abs(z) >= Math.abs(x)) return z <= 0 ? 'N' : 'S';
    return x >= 0 ? 'E' : 'W';
  };

  interface TreeLodPair {
    cx: number;
    cz: number;
    lod1: THREE.InstancedMesh[];
    lod2: THREE.InstancedMesh[];
    usingLod1: boolean;
  }
  const treeLodPairs: TreeLodPair[] = [];
  const MID_RING_LIMIT = 52;

  const populateTreeInstancedMesh = (
    proto: BiomeTreePrototype,
    namePrefix: string,
    list: PlacementSpec[],
    foliageTintA: string,
    foliageTintB: string,
    sinkDefault: number,
    isPineWidthMod: boolean,
    vIdx: number,
    visible = true
  ): THREE.InstancedMesh[] => {
    const created: THREE.InstancedMesh[] = [];
    for (let pIdx = 0; pIdx < proto.length; pIdx++) {
      const part = proto[pIdx];
      const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      im.name = `${namePrefix}_P${pIdx}`;
      im.userData.__noCastShadow = true;
      im.userData.__noReceiveShadow = true;
      im.castShadow = false;
      im.receiveShadow = false;
      im.visible = visible;
      im.matrixAutoUpdate = false;
      im.updateMatrix();

      list.forEach((sp, i) => {
        const gy = groundHeightAt(sp.x, sp.z) - (sp.sink ?? sinkDefault);
        dummy.position.set(sp.x, gy, sp.z);
        dummy.rotation.set(0, sp.rotY, 0);
        const wScale = isPineWidthMod ? sp.scale * (0.9 + (sp.variant % 3) * 0.08) : sp.scale;
        dummy.scale.set(wScale, sp.scale, wScale);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);

        if (part.isFoliage) {
          cTmp.set(foliageTintA).lerp(new THREE.Color(foliageTintB), hash(i * 19 + vIdx * 7) * 0.6);
          im.setColorAt(i, cTmp);
        }
      });

      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      if (im.boundingSphere) im.boundingSphere.radius += 1.6;
      group.add(im);
      instancedMeshes.push(im);
      created.push(im);
    }
    return created;
  };

  // =========================================================================
  // 1. FAR-WORLD PROCEDURAL PINUS PATULA TREES & SAPLINGS (LOD1 mid + LOD2 far/saplings)
  // =========================================================================
  const pineLods = getProceduralPineLodPrototypes(options.maxAnisotropy);

  // Mature pines: mid-ring (r <= 52m) in 4 cardinal wedges (LOD1 + LOD2 hysteresis); far ridge (> 52m) in N/S (LOD2)
  const midPineBuckets = new Map<string, { vIdx: number; list: PlacementSpec[] }>();
  const farPineBuckets = new Map<string, { vIdx: number; list: PlacementSpec[] }>();
  for (const sp of FAR_WORLD_BIOME.maturePines) {
    const vIdx = ((sp.variant % pineLods.lod1.length) + pineLods.lod1.length) % pineLods.lod1.length;
    if (Math.hypot(sp.x, sp.z) <= MID_RING_LIMIT) {
      const sector = cardinalWedge(sp.x, sp.z);
      const key = `${vIdx}_${sector}`;
      const entry = midPineBuckets.get(key) ?? { vIdx, list: [] };
      entry.list.push(sp);
      midPineBuckets.set(key, entry);
    } else {
      const hemi = sp.z <= 0 ? 'N' : 'S';
      const key = `${vIdx}_${hemi}`;
      const entry = farPineBuckets.get(key) ?? { vIdx, list: [] };
      entry.list.push(sp);
      farPineBuckets.set(key, entry);
    }
  }

  for (const [key, { vIdx, list }] of midPineBuckets.entries()) {
    let sx = 0;
    let sz = 0;
    for (const sp of list) {
      sx += sp.x;
      sz += sp.z;
    }
    const lod1 = populateTreeInstancedMesh(
      pineLods.lod1[vIdx],
      `FarWorldPine_Mid_V${key}`,
      list,
      '#e5f0d2',
      '#c2d8a8',
      0.16,
      true,
      vIdx,
      true
    );
    const lod2 = populateTreeInstancedMesh(
      pineLods.lod2[vIdx],
      `FarWorldPine_MidLOD2_V${key}`,
      list,
      '#e5f0d2',
      '#c2d8a8',
      0.16,
      true,
      vIdx,
      false
    );
    treeLodPairs.push({ cx: sx / list.length, cz: sz / list.length, lod1, lod2, usingLod1: true });
  }

  for (const [key, { vIdx, list }] of farPineBuckets.entries()) {
    populateTreeInstancedMesh(
      pineLods.lod2[vIdx],
      `FarWorldPine_Far_V${key}`,
      list,
      '#e5f0d2',
      '#c2d8a8',
      0.16,
      true,
      vIdx,
      true
    );
  }

  // Saplings: single canonical LOD2 prototype across N/S hemispheres (~105 tris each)
  const saplingBuckets = new Map<string, PlacementSpec[]>();
  for (const sp of FAR_WORLD_BIOME.saplings) {
    const hemi = sp.z <= 0 ? 'N' : 'S';
    const list = saplingBuckets.get(hemi) ?? [];
    list.push(sp);
    saplingBuckets.set(hemi, list);
  }
  for (const [hemi, list] of saplingBuckets.entries()) {
    populateTreeInstancedMesh(
      pineLods.lod2[0],
      `FarWorldSapling_${hemi}`,
      list,
      '#e5f0d2',
      '#c2d8a8',
      0.08,
      true,
      0,
      true
    );
  }

  // =========================================================================
  // 2. FAR-WORLD BROADLEAF ACACIA / OAK WOODLANDS (LOD1 mid + LOD2 far)
  // =========================================================================
  const oakLods = getProceduralOakTreeLodPrototypes(options.maxAnisotropy);
  const midOakBuckets = new Map<string, { vIdx: number; list: PlacementSpec[] }>();
  const farOakBuckets = new Map<string, { vIdx: number; list: PlacementSpec[] }>();
  for (const sp of FAR_WORLD_BIOME.broadleaf) {
    const vIdx = ((sp.variant % oakLods.lod1.length) + oakLods.lod1.length) % oakLods.lod1.length;
    const hemi = sp.z <= 0 ? 'N' : 'S';
    const key = `${vIdx}_${hemi}`;
    if (Math.hypot(sp.x, sp.z) <= MID_RING_LIMIT) {
      const entry = midOakBuckets.get(key) ?? { vIdx, list: [] };
      entry.list.push(sp);
      midOakBuckets.set(key, entry);
    } else {
      const entry = farOakBuckets.get(key) ?? { vIdx, list: [] };
      entry.list.push(sp);
      farOakBuckets.set(key, entry);
    }
  }

  for (const [key, { vIdx, list }] of midOakBuckets.entries()) {
    let sx = 0;
    let sz = 0;
    for (const sp of list) {
      sx += sp.x;
      sz += sp.z;
    }
    const lod1 = populateTreeInstancedMesh(
      oakLods.lod1[vIdx],
      `FarWorldBroadleaf_Mid_V${key}`,
      list,
      '#e5eed0',
      '#c8d99e',
      0.16,
      false,
      vIdx,
      true
    );
    const lod2 = populateTreeInstancedMesh(
      oakLods.lod2[vIdx],
      `FarWorldBroadleaf_MidLOD2_V${key}`,
      list,
      '#e5eed0',
      '#c8d99e',
      0.16,
      false,
      vIdx,
      false
    );
    treeLodPairs.push({ cx: sx / list.length, cz: sz / list.length, lod1, lod2, usingLod1: true });
  }

  for (const [key, { vIdx, list }] of farOakBuckets.entries()) {
    populateTreeInstancedMesh(
      oakLods.lod2[vIdx],
      `FarWorldBroadleaf_Far_V${key}`,
      list,
      '#e5eed0',
      '#c8d99e',
      0.16,
      false,
      vIdx,
      true
    );
  }

  // =========================================================================
  // 3. FAR-WORLD UNDERSTORY WOODLAND FERNS & SAVANNA SHRUBS (Clean yards & roads!)
  // =========================================================================
  const shrubGeo = trackGeo(buildWoodlandShrubGeometry());
  const shrubMat = trackMat(createWoodlandShrubMaterial());
  const shrubCount = options.isSoftwareGl ? 150 : 340;

  const anchorTrees =
    FAR_WORLD_BIOME.maturePines.length > 0 ? FAR_WORLD_BIOME.maturePines : FAR_WORLD_BIOME.broadleaf;
  const shrubsBySector = new Map<string, Array<{ mat: THREE.Matrix4; col: THREE.Color }>>();
  let placedShrubs = 0;
  for (let i = 0; i < shrubCount * 3 && placedShrubs < shrubCount && anchorTrees.length > 0; i++) {
    let sx = 0;
    let sz = 0;
    if (i < shrubCount * 1.5) {
      const anchor = anchorTrees[i % anchorTrees.length];
      const ang = hash(i * 11 + 3) * Math.PI * 2;
      const dist = 1.0 + hash(i * 17 + 5) * 3.8;
      sx = anchor.x + Math.cos(ang) * dist;
      sz = anchor.z + Math.sin(ang) * dist;
    } else if (FAR_WORLD_BIOME.rockyHills.length > 0) {
      const rAnchor = FAR_WORLD_BIOME.rockyHills[i % FAR_WORLD_BIOME.rockyHills.length];
      const ang = hash(i * 23 + 9) * Math.PI * 2;
      const dist = 1.0 + hash(i * 29 + 2) * 2.5;
      sx = rAnchor.x + Math.cos(ang) * dist;
      sz = rAnchor.z + Math.sin(ang) * dist;
    }

    if (Math.hypot(sx, sz) < 20.5) continue;
    if (isInsideAnyCleanCompound(sx, sz, 2.8) || isOnMurramRoad(sx, sz, 1.4)) continue;
    const gy = groundHeightAt(sx, sz);
    groundNormalAt(sx, sz, nrm);

    dummy.position.set(sx, gy - 0.03, sz);
    dummy.quaternion.setFromUnitVectors(up, nrm);
    dummy.rotateY(hash(i * 41) * Math.PI * 2);
    const sc = 0.88 + hash(i * 43) * 1.2;
    dummy.scale.set(sc, sc * (0.85 + hash(i * 47) * 0.35), sc);
    dummy.updateMatrix();

    cTmp.set('#7fa146').lerp(new THREE.Color('#a4b65c'), hash(i * 53) * 0.65);
    const sec = cardinalWedge(sx, sz);
    const bucket = shrubsBySector.get(sec) ?? [];
    bucket.push({ mat: dummy.matrix.clone(), col: cTmp.clone() });
    shrubsBySector.set(sec, bucket);
    placedShrubs++;
  }

  for (const [sec, items] of shrubsBySector.entries()) {
    const shrubIm = new THREE.InstancedMesh(shrubGeo, shrubMat, items.length);
    shrubIm.name = `FarWorldUnderstoryShrubs_${sec}`;
    shrubIm.userData.__noCastShadow = true;
    shrubIm.userData.__noReceiveShadow = true;
    shrubIm.castShadow = false;
    shrubIm.receiveShadow = false;
    items.forEach((it, idx) => {
      shrubIm.setMatrixAt(idx, it.mat);
      shrubIm.setColorAt(idx, it.col);
    });
    shrubIm.instanceMatrix.needsUpdate = true;
    if (shrubIm.instanceColor) shrubIm.instanceColor.needsUpdate = true;
    shrubIm.computeBoundingSphere();
    if (shrubIm.boundingSphere) shrubIm.boundingSphere.radius += 0.65;
    group.add(shrubIm);
    instancedMeshes.push(shrubIm);
  }

  // =========================================================================
  // 4. SCULPTED ROCKY HILL & TERRACE ESCARPMENT OUTCROPS (InstancedMesh)
  // =========================================================================
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      normalMap: options.textures?.murramNormal ?? null,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughness: 0.9,
      metalness: 0.03,
    })
  );
  const boulderGeo = trackGeo(buildMossyLateriteBoulderGeometry());
  const rocksBySector = new Map<string, Array<{ mat: THREE.Matrix4; col: THREE.Color }>>();
  FAR_WORLD_BIOME.rockyHills.forEach((sp) => {
    const sx = sp.scale * (0.95 + (sp.variant % 3) * 0.16);
    const sy = sp.scale * (0.64 + (sp.variant % 2) * 0.14);
    const sz = sp.scale * (0.92 + ((sp.variant + 1) % 3) * 0.18);
    const rockMat4 = buildGroundedBoulderMatrix({
      x: sp.x,
      z: sp.z,
      scaleX: sx,
      scaleY: sy,
      scaleZ: sz,
      rotY: sp.rotY,
      heightAt: groundHeightAt,
      normalAt: groundNormalAt,
      baseRadius: 0.45,
      extraSink: (sp.sink ?? 0.24) * 0.45,
    });
    cTmp.set('#e8dfd6').lerp(new THREE.Color('#c2b19d'), (sp.variant % 4) * 0.25);
    const sec = cardinalWedge(sp.x, sp.z);
    const bucket = rocksBySector.get(sec) ?? [];
    bucket.push({ mat: rockMat4, col: cTmp.clone() });
    rocksBySector.set(sec, bucket);
  });

  for (const [sec, items] of rocksBySector.entries()) {
    const rockIm = new THREE.InstancedMesh(boulderGeo, rockMat, items.length);
    rockIm.name = `FarWorldRockyOutcrops_${sec}`;
    rockIm.userData.__noCastShadow = true;
    rockIm.userData.__noReceiveShadow = true;
    rockIm.castShadow = false;
    rockIm.receiveShadow = false;
    items.forEach((it, idx) => {
      rockIm.setMatrixAt(idx, it.mat);
      rockIm.setColorAt(idx, it.col);
    });
    rockIm.instanceMatrix.needsUpdate = true;
    if (rockIm.instanceColor) rockIm.instanceColor.needsUpdate = true;
    rockIm.computeBoundingSphere();
    group.add(rockIm);
    instancedMeshes.push(rockIm);
  }

  // =========================================================================
  // 4B. ECOLOGICAL ROCK-BASE, TREE-BASE & FOREST FLOOR BIODIVERSITY LAYER
  // =========================================================================
  let ecoLayer: ReturnType<typeof buildUgandanEcosystemLayer> | null = null;
  if (options.textures) {
    const ecoPlacements: FloraPlacement[] = [];
    const maxEcoScale = options.isSoftwareGl ? 0.55 : 1.0;

    // 1) Rock-shoulder Lantana, Ferns & Aloe/Broadleaf clusters around escarpment boulders
    const rockTarget = Math.min(FAR_WORLD_BIOME.rockyHills.length, Math.round(70 * maxEcoScale));
    for (let i = 0; i < rockTarget; i++) {
      const rock = FAR_WORLD_BIOME.rockyHills[i];
      if (!rock) continue;
      const num = 2 + (i % 2);
      for (let k = 0; k < num; k++) {
        const ang = hash(i * 19 + k * 7) * Math.PI * 2;
        const rad = 0.75 + hash(i * 23 + k * 11) * 1.45;
        const px = rock.x + Math.cos(ang) * rad;
        const pz = rock.z + Math.sin(ang) * rad;
        if (Math.hypot(px, pz) < 22 || isInsideAnyCleanCompound(px, pz, 2.5) || isOnMurramRoad(px, pz, 1.4)) continue;
        const sp = k === 0 ? 'lantana' : hash(i + k) < 0.5 ? 'fern' : 'wildBush';
        ecoPlacements.push({
          species: sp,
          x: px,
          z: pz,
          scale: 0.9 + hash(i * 31 + k) * 0.65,
          alignSlope: true,
        });
      }
    }

    // 2) Broadleaf tree-base fern, wild broadleaf & fallen branch/leaf litter rings
    const treeSample = FAR_WORLD_BIOME.broadleaf.slice(0, Math.round(80 * maxEcoScale));
    treeSample.forEach((tr, idx) => {
      const rx = tr.x + (hash(idx * 17) - 0.5) * 2.6;
      const rz = tr.z + (hash(idx * 29) - 0.5) * 2.6;
      if (Math.hypot(rx, rz) < 22 || isInsideAnyCleanCompound(rx, rz, 2.5) || isOnMurramRoad(rx, rz, 1.4)) return;
      ecoPlacements.push({
        species: idx % 3 === 0 ? 'broadleaf' : idx % 3 === 1 ? 'fern' : 'wildBush',
        x: rx,
        z: rz,
        scale: 1.0 + hash(idx * 37) * 0.55,
        alignSlope: true,
      });
      if (idx % 2 === 0) {
        ecoPlacements.push({
          species: idx % 4 === 0 ? 'fallenLeaves' : 'fallenTwig',
          x: tr.x + (hash(idx * 41) - 0.5) * 2.1,
          z: tr.z + (hash(idx * 43) - 0.5) * 2.1,
          scale: 1.15 + hash(idx * 47) * 0.5,
          alignSlope: true,
        });
      }
    });

    // 3) Pine understory fallen twigs & needle/leaf litter pockets
    const pineSample = FAR_WORLD_BIOME.maturePines.slice(0, Math.round(70 * maxEcoScale));
    pineSample.forEach((pn, idx) => {
      const px = pn.x + (hash(idx * 53) - 0.5) * 2.4;
      const pz = pn.z + (hash(idx * 59) - 0.5) * 2.4;
      if (Math.hypot(px, pz) < 22 || isInsideAnyCleanCompound(px, pz, 2.5) || isOnMurramRoad(px, pz, 1.4)) return;
      ecoPlacements.push({
        species: idx % 2 === 0 ? 'fallenTwig' : 'fern',
        x: px,
        z: pz,
        scale: 0.95 + hash(idx * 61) * 0.5,
        alignSlope: true,
      });
    });

    ecoLayer = buildUgandanEcosystemLayer({
      name: 'PineForestEcologicalLayer',
      placements: ecoPlacements,
      heightAt: groundHeightAt,
      normalAt: groundNormalAt,
      maxAnisotropy: options.maxAnisotropy,
      isSoftwareGl: options.isSoftwareGl,
      shadowsEnabled: shadowsActive,
      textures: options.textures,
      chunkByQuadrant: true,
      castShadowsOnShrubs: false,
    });
    group.add(ecoLayer.group);
  }

  // =========================================================================
  // 5. VILLAGE ROAD SHOULDER SIGNPOST (17.8, 7.6 — clean off roadbed!)
  // =========================================================================
  const clearingCairn = new THREE.Group();
  clearingCairn.name = 'EastClearingTrailMarker';
  const cx = 17.8;
  const cz = 7.6;
  const cy = groundHeightAt(cx, cz);
  clearingCairn.position.set(cx, cy, cz);

  const timberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#6b4d33',
      map: options.textures?.timberAlbedo ?? null,
      normalMap: options.textures?.timberNormal ?? null,
      roughness: 0.85,
      metalness: 0.03,
    })
  );
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.072, 1.35, 8));
  const postMesh = new THREE.Mesh(postGeo, timberMat);
  postMesh.position.y = 0.64;
  postMesh.rotation.z = 0.03;
  postMesh.castShadow = shadowsActive;
  postMesh.receiveShadow = shadowsActive;
  clearingCairn.add(postMesh);

  const signBoardGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.17, 0.045));
  const signBoard = new THREE.Mesh(signBoardGeo, timberMat);
  signBoard.position.set(0.16, 1.12, 0);
  signBoard.rotation.y = -0.35;
  signBoard.castShadow = shadowsActive;
  clearingCairn.add(signBoard);

  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * Math.PI * 2 + 0.4;
    const stone = new THREE.Mesh(boulderGeo, rockMat);
    stone.position.set(Math.cos(a) * 0.22, 0.02, Math.sin(a) * 0.22);
    stone.scale.set(0.42, 0.34, 0.42);
    stone.rotation.y = a;
    stone.receiveShadow = shadowsActive;
    clearingCairn.add(stone);
  }
  group.add(clearingCairn);

  freezeStaticMatrices(group, true);

  options.onLoaded?.();

  const update = (camPos?: THREE.Vector3) => {
    if (!camPos) return;
    const enterLod1Sq = 66 * 66;
    const exitLod1Sq = 76 * 76;
    for (const pair of treeLodPairs) {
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

  const setShadowsEnabled = (enabled: boolean) => {
    const active = !options.isSoftwareGl && enabled;
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = active && !obj.userData.__noCastShadow;
        obj.receiveShadow = active && !obj.userData.__noReceiveShadow;
      }
    });
    ecoLayer?.setShadowsEnabled(enabled);
  };

  const dispose = () => {
    treeLodPairs.length = 0;
    ecoLayer?.dispose();
    ecoLayer = null;
    for (const im of instancedMeshes) im.dispose();
    instancedMeshes.length = 0;
    for (const g of keptGeos) {
      if (!isSharedResource(g)) g.dispose();
    }
    for (const m of keptMats) {
      if (!isSharedResource(m)) m.dispose();
    }
    keptGeos.clear();
    keptMats.clear();
  };

  return { group, readyPromise: Promise.resolve(), update, setShadowsEnabled, dispose };
}

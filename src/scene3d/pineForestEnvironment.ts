import * as THREE from 'three';
import { getProceduralOakTreePrototypes } from './distantWorld';
import { isSharedResource } from './modelLoader';
import { CompoundTextureLibrary } from './pbrTextures';
import {
  buildMossyLateriteBoulderGeometry,
  buildWoodlandShrubGeometry,
  createWoodlandShrubMaterial,
  getProceduralPinePrototypes,
} from './proceduralBiomeCover';
import { groundHeightAt, groundNormalAt } from './terrain';

export interface PineForestRig {
  group: THREE.Group;
  readyPromise: Promise<void>;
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

const MATURE_PINE_PLACEMENTS: PlacementSpec[] = [
  // Behind & West of the Ugandan Homestead House (framing gable & mabati roof)
  { x: -12.2, z: -7.8, scale: 3.45, rotY: 0.4, variant: 0, sink: 0.08 },
  { x: -13.6, z: -2.8, scale: 3.95, rotY: 1.9, variant: 1, sink: 0.08 },
  { x: -11.9, z: 1.5, scale: 3.25, rotY: 3.6, variant: 2, sink: 0.08 },
  { x: -14.5, z: 5.3, scale: 3.7, rotY: 5.1, variant: 3, sink: 0.08 },
  { x: -11.6, z: -10.9, scale: 4.1, rotY: 2.3, variant: 1, sink: 0.09 },
  { x: -16.8, z: -6.2, scale: 4.35, rotY: 4.2, variant: 2, sink: 0.1 },
  { x: -17.4, z: 2.6, scale: 4.15, rotY: 0.9, variant: 0, sink: 0.1 },
  { x: -20.8, z: -12.4, scale: 4.6, rotY: 1.4, variant: 3, sink: 0.12 },
  { x: -21.5, z: -1.4, scale: 4.45, rotY: 3.7, variant: 1, sink: 0.12 },

  // Behind the North Brick Perimeter Wall (deep forest skyline)
  { x: -7.4, z: -11.4, scale: 3.6, rotY: 1.2, variant: 2, sink: 0.08 },
  { x: -3.2, z: -11.8, scale: 4.05, rotY: 3.1, variant: 0, sink: 0.08 },
  { x: 1.4, z: -11.5, scale: 3.55, rotY: 4.8, variant: 1, sink: 0.08 },
  { x: 5.8, z: -11.2, scale: 3.85, rotY: 0.7, variant: 3, sink: 0.08 },
  { x: 9.9, z: -10.6, scale: 3.45, rotY: 2.6, variant: 0, sink: 0.08 },
  { x: -4.8, z: -15.6, scale: 4.45, rotY: 5.4, variant: 1, sink: 0.12 },
  { x: 2.2, z: -16.2, scale: 4.3, rotY: 1.7, variant: 2, sink: 0.12 },
  { x: 8.6, z: -15.1, scale: 4.4, rotY: 3.9, variant: 3, sink: 0.12 },
  { x: -10.2, z: -18.5, scale: 4.7, rotY: 0.5, variant: 0, sink: 0.12 },
  { x: 5.4, z: -20.2, scale: 4.65, rotY: 2.8, variant: 2, sink: 0.12 },
  { x: 14.8, z: -16.4, scale: 4.4, rotY: 4.9, variant: 1, sink: 0.12 },

  // East Outside Right Brick Wall (keeping slatted gate footpath & East Clearing open!)
  { x: 10.6, z: -6.4, scale: 3.5, rotY: 2.1, variant: 1, sink: 0.08 },
  { x: 12.4, z: -1.4, scale: 3.9, rotY: 4.5, variant: 2, sink: 0.08 },
  { x: 10.9, z: 9.2, scale: 3.4, rotY: 0.3, variant: 0, sink: 0.08 },
  { x: 22.8, z: 1.2, scale: 4.25, rotY: 2.9, variant: 3, sink: 0.1 },
  { x: 15.8, z: -9.8, scale: 4.3, rotY: 5.7, variant: 2, sink: 0.12 },
  { x: 21.6, z: 10.6, scale: 4.1, rotY: 1.4, variant: 0, sink: 0.1 },
  { x: 14.6, z: 13.4, scale: 3.85, rotY: 3.3, variant: 1, sink: 0.1 },

  // Far Outer South Flanks (framing the savanna slope cleanly)
  { x: -9.6, z: 11.4, scale: 3.65, rotY: 3.8, variant: 1, sink: 0.08 },
  { x: -4.6, z: 14.6, scale: 3.95, rotY: 0.6, variant: 2, sink: 0.1 },
  { x: 10.8, z: 14.8, scale: 3.7, rotY: 2.4, variant: 3, sink: 0.1 },
  { x: -16.5, z: 12.2, scale: 4.2, rotY: 4.4, variant: 0, sink: 0.1 },
];

const SEEDLING_PLACEMENTS: PlacementSpec[] = [
  { x: -10.4, z: -6.8, scale: 1.55, rotY: 0.5, variant: 0, sink: 0.04 },
  { x: -10.3, z: -1.8, scale: 1.4, rotY: 2.1, variant: 1, sink: 0.04 },
  { x: -10.2, z: 2.6, scale: 1.65, rotY: 4.1, variant: 2, sink: 0.04 },
  { x: -8.4, z: 6.8, scale: 1.45, rotY: 1.3, variant: 3, sink: 0.04 },
  { x: -7.8, z: -10.0, scale: 1.6, rotY: 3.2, variant: 0, sink: 0.04 },
  { x: -1.2, z: -10.1, scale: 1.45, rotY: 5.0, variant: 1, sink: 0.04 },
  { x: 3.6, z: -10.0, scale: 1.7, rotY: 0.9, variant: 2, sink: 0.04 },
  { x: 8.8, z: -7.8, scale: 1.5, rotY: 2.7, variant: 3, sink: 0.04 },
  { x: 8.9, z: -3.2, scale: 1.35, rotY: 4.4, variant: 0, sink: 0.04 },
  { x: 12.8, z: 7.8, scale: 1.45, rotY: 1.8, variant: 1, sink: 0.04 },
  { x: 18.8, z: 0.6, scale: 1.6, rotY: 3.5, variant: 2, sink: 0.04 },
  { x: 9.2, z: 10.6, scale: 1.55, rotY: 5.6, variant: 3, sink: 0.04 },
  { x: 20.4, z: 8.6, scale: 1.75, rotY: 2.2, variant: 0, sink: 0.04 },
];

// East African broadleaf acacia/oak accents framing the sunlit East Clearing & ridge
const CLEARING_BROADLEAF_PLACEMENTS: PlacementSpec[] = [
  { x: 14.8, z: -1.6, scale: 1.08, rotY: 0.8, variant: 0, sink: 0.08 },
  { x: 19.8, z: 2.4, scale: 1.18, rotY: 2.6, variant: 2, sink: 0.09 },
  { x: 17.6, z: 8.8, scale: 1.02, rotY: 4.3, variant: 4, sink: 0.08 },
  { x: -15.2, z: -11.6, scale: 1.24, rotY: 1.5, variant: 1, sink: 0.1 },
  { x: 4.2, z: -14.2, scale: 1.15, rotY: 3.9, variant: 3, sink: 0.1 },
];

const ROCK_PLACEMENTS: PlacementSpec[] = [
  // Flanking slatted gate exterior & along footpath
  { x: 8.8, z: 1.8, scale: 1.35, rotY: 0.6, variant: 0, sink: 0.06 },
  { x: 9.2, z: 5.8, scale: 1.55, rotY: 2.3, variant: 1, sink: 0.06 },
  { x: 8.7, z: -4.4, scale: 1.35, rotY: 4.1, variant: 2, sink: 0.06 },
  { x: 8.6, z: 8.2, scale: 1.7, rotY: 1.2, variant: 3, sink: 0.07 },
  // Sunlit East Meadow Clearing mossy outcrop
  { x: 15.2, z: 2.8, scale: 1.45, rotY: 1.8, variant: 1, sink: 0.06 },
  { x: 18.2, z: 5.4, scale: 1.65, rotY: 3.1, variant: 2, sink: 0.07 },
  { x: 17.5, z: 6.3, scale: 1.05, rotY: 0.7, variant: 4, sink: 0.05 },
  // House flanks & rear wall edge
  { x: -9.8, z: -6.4, scale: 1.7, rotY: 3.4, variant: 4, sink: 0.07 },
  { x: -10.2, z: 0.2, scale: 1.5, rotY: 5.0, variant: 5, sink: 0.06 },
  { x: -2.8, z: -8.0, scale: 1.2, rotY: 1.7, variant: 6, sink: 0.05 },
  { x: 3.2, z: -8.1, scale: 1.15, rotY: 2.9, variant: 7, sink: 0.05 },
  // Near mango tree shade & west compound edge
  { x: -6.9, z: 5.4, scale: 1.3, rotY: 0.4, variant: 1, sink: 0.06 },
  { x: -7.4, z: 3.4, scale: 1.2, rotY: 3.8, variant: 3, sink: 0.05 },
  { x: -6.5, z: 6.6, scale: 1.5, rotY: 4.7, variant: 0, sink: 0.07 },
  { x: -8.9, z: 9.2, scale: 1.8, rotY: 2.0, variant: 4, sink: 0.08 },
];

const LOG_PLACEMENTS: PlacementSpec[] = [
  { x: -8.2, z: 6.8, scale: 1.35, rotY: 0.75, variant: 0, sink: 0.04 },
  { x: 9.5, z: -1.4, scale: 1.25, rotY: 1.9, variant: 1, sink: 0.04 },
  { x: 16.4, z: 3.1, scale: 1.45, rotY: 0.35, variant: 2, sink: 0.04 }, // Resting log inside East Clearing
  { x: -10.1, z: -4.2, scale: 1.4, rotY: 0.25, variant: 2, sink: 0.04 },
  { x: 4.8, z: -10.3, scale: 1.3, rotY: 2.8, variant: 3, sink: 0.04 },
  { x: -3.8, z: -10.2, scale: 1.2, rotY: 1.15, variant: 4, sink: 0.04 },
];

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Generates scenic hilltop pine groves & broadleaf savanna woodlands on the far hillsides (28m .. 90m),
 * keeping East vista corridors open so the golden equatorial sky & distant horizons breathe naturally.
 */
function buildFarWorldForestSpecs(): {
  pines: PlacementSpec[];
  broadleaf: PlacementSpec[];
} {
  const pines: PlacementSpec[] = [];
  const broadleaf: PlacementSpec[] = [];

  // Clustered hillside grove centers [cx, cz, treeCount, spreadRadius, treeType]
  const groves: Array<[number, number, number, number, 'pine' | 'oak' | 'mixed']> = [
    [-34, -36, 9, 12, 'pine'], // North-West upper ridge pine forest
    [4, -44, 10, 14, 'pine'], // Deep North skyline pine ridge
    [36, -34, 8, 12, 'mixed'], // North-East undulating hillside woodland
    [-46, 6, 8, 13, 'mixed'], // Far West slope behind homestead
    [-38, 36, 7, 11, 'pine'], // South-West valley treeline
    [10, 42, 7, 12, 'oak'], // South savanna broadleaf scatter
    [42, 26, 7, 11, 'mixed'], // South-East hillside above East trail
    [-58, -48, 8, 16, 'pine'], // Outer horizon North-West timberline
    [52, -52, 8, 16, 'pine'], // Outer horizon North-East timberline
    [60, -8, 6, 13, 'mixed'], // Distant East ridge grove beyond clearing
    [-64, 34, 6, 15, 'pine'], // Distant South-West ridge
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
      if (r < 28 || r > 90) continue;
      // Leave sunlit East Clearing vista trail unobstructed (East corridor y = 4..10)
      if (x > 16 && x < 42 && Math.abs(z - (3.5 + (x - 16) * 0.18)) < 4.5) continue;

      const usePine =
        kind === 'pine' ? true : kind === 'oak' ? false : hash(seed * 41.1) < 0.68;

      if (usePine) {
        pines.push({
          x,
          z,
          scale: 4.2 + hash(seed * 53.9) * 2.0,
          rotY: hash(seed * 67.3) * Math.PI * 2,
          variant: seed % 4,
          sink: 0.16,
        });
      } else {
        broadleaf.push({
          x,
          z,
          scale: 1.25 + hash(seed * 59.1) * 0.6,
          rotY: hash(seed * 71.7) * Math.PI * 2,
          variant: seed % 6,
          sink: 0.14,
        });
      }
    }
  }

  return { pines, broadleaf };
}

const FAR_WORLD_FOREST = buildFarWorldForestSpecs();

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

  // =========================================================================
  // 1. PHOTOREALISTIC PROCEDURAL PINUS PATULA TREES & SAPLINGS
  // =========================================================================
  const pinePrototypes = getProceduralPinePrototypes(options.maxAnisotropy);
  const addPineBatch = (specs: PlacementSpec[], label: string, castTrunkShadow: boolean) => {
    const byVariant = new Map<number, PlacementSpec[]>();
    for (const sp of specs) {
      const vIdx = ((sp.variant % pinePrototypes.length) + pinePrototypes.length) % pinePrototypes.length;
      const list = byVariant.get(vIdx) ?? [];
      list.push(sp);
      byVariant.set(vIdx, list);
    }

    for (const [vIdx, list] of byVariant.entries()) {
      const proto = pinePrototypes[vIdx];
      for (let pIdx = 0; pIdx < proto.length; pIdx++) {
        const part = proto[pIdx];
        const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
        im.name = `${label}_V${vIdx}_P${pIdx}`;
        const casts = castTrunkShadow && !part.isFoliage;
        im.userData.__noCastShadow = !casts;
        im.userData.__noReceiveShadow = part.isFoliage;
        im.castShadow = shadowsActive && casts;
        im.receiveShadow = shadowsActive && !part.isFoliage;

        list.forEach((sp, i) => {
          const gy = groundHeightAt(sp.x, sp.z) - (sp.sink ?? 0.06);
          dummy.position.set(sp.x, gy, sp.z);
          dummy.rotation.set(0, sp.rotY, 0);
          const wScale = sp.scale * (0.9 + (sp.variant % 3) * 0.08);
          dummy.scale.set(wScale, sp.scale, wScale);
          dummy.updateMatrix();
          im.setMatrixAt(i, dummy.matrix);

          if (part.isFoliage) {
            cTmp.set('#e5f0d2').lerp(new THREE.Color('#c2d8a8'), hash(i * 19 + vIdx * 7) * 0.6);
            im.setColorAt(i, cTmp);
          }
        });

        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
        im.computeBoundingSphere();
        group.add(im);
        instancedMeshes.push(im);
      }
    }
  };

  addPineBatch(MATURE_PINE_PLACEMENTS, 'PerimeterPine', true);
  addPineBatch(SEEDLING_PLACEMENTS, 'PerimeterSapling', false);

  // =========================================================================
  // 2. BROADLEAF SHADE TREES FRAMING EAST CLEARING & WOODLAND EDGE
  // =========================================================================
  const oakPrototypes = getProceduralOakTreePrototypes(options.maxAnisotropy);
  const oakByVar = new Map<number, PlacementSpec[]>();
  for (const sp of CLEARING_BROADLEAF_PLACEMENTS) {
    const vIdx = ((sp.variant % oakPrototypes.length) + oakPrototypes.length) % oakPrototypes.length;
    const list = oakByVar.get(vIdx) ?? [];
    list.push(sp);
    oakByVar.set(vIdx, list);
  }
  for (const [vIdx, list] of oakByVar.entries()) {
    const proto = oakPrototypes[vIdx];
    for (let pIdx = 0; pIdx < proto.length; pIdx++) {
      const part = proto[pIdx];
      const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      im.name = `ClearingBroadleaf_V${vIdx}_P${pIdx}`;
      im.userData.__noCastShadow = part.isFoliage;
      im.userData.__noReceiveShadow = part.isFoliage;
      im.castShadow = shadowsActive && !part.isFoliage;
      im.receiveShadow = shadowsActive && !part.isFoliage;

      list.forEach((sp, i) => {
        const gy = groundHeightAt(sp.x, sp.z) - (sp.sink ?? 0.08);
        dummy.position.set(sp.x, gy, sp.z);
        dummy.rotation.set(0, sp.rotY, 0);
        dummy.scale.setScalar(sp.scale);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        if (part.isFoliage) {
          cTmp.set('#e5eed0').lerp(new THREE.Color('#c8d99e'), hash(i * 13 + vIdx) * 0.55);
          im.setColorAt(i, cTmp);
        }
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
      instancedMeshes.push(im);
    }
  }

  // =========================================================================
  // 3. UNDERSTORY WOODLAND FERNS & SAVANNA SHRUBS (InstancedMesh)
  // =========================================================================
  const shrubGeo = trackGeo(buildWoodlandShrubGeometry());
  const shrubMat = trackMat(createWoodlandShrubMaterial());
  const shrubCount = options.isSoftwareGl ? 48 : 112;
  const shrubIm = new THREE.InstancedMesh(shrubGeo, shrubMat, shrubCount);
  shrubIm.name = 'WoodlandUnderstoryShrubs';
  shrubIm.userData.__noCastShadow = true;
  shrubIm.userData.__noReceiveShadow = false;
  shrubIm.castShadow = false;
  shrubIm.receiveShadow = shadowsActive;

  let placedShrubs = 0;
  for (let i = 0; i < shrubCount * 3 && placedShrubs < shrubCount; i++) {
    let sx = 0;
    let sz = 0;
    if (i < 42) {
      // Cluster near pine trunks and rear wall exterior
      const anchor = MATURE_PINE_PLACEMENTS[i % MATURE_PINE_PLACEMENTS.length];
      const ang = hash(i * 11 + 3) * Math.PI * 2;
      const dist = 0.7 + hash(i * 17 + 5) * 1.6;
      sx = anchor.x + Math.cos(ang) * dist;
      sz = anchor.z + Math.sin(ang) * dist;
    } else if (i < 76) {
      // Around boulders and East Clearing edge
      const rAnchor = ROCK_PLACEMENTS[i % ROCK_PLACEMENTS.length];
      const ang = hash(i * 23 + 9) * Math.PI * 2;
      const dist = 0.65 + hash(i * 29 + 2) * 0.9;
      sx = rAnchor.x + Math.cos(ang) * dist;
      sz = rAnchor.z + Math.sin(ang) * dist;
    } else {
      // Flanking footpath edges outside slatted gate
      const t = hash(i * 31);
      sx = THREE.MathUtils.lerp(8.4, 21.0, t);
      const side = i % 2 === 0 ? -1 : 1;
      sz = 3.9 + t * 1.4 + side * (1.25 + hash(i * 37) * 1.8);
    }

    // Never place inside active courtyard or central footpath
    if (sx > -4.6 && sx < 7.7 && sz > -8.6 && sz < 9.8) continue;
    const gy = groundHeightAt(sx, sz);
    groundNormalAt(sx, sz, nrm);

    dummy.position.set(sx, gy - 0.02, sz);
    dummy.quaternion.setFromUnitVectors(up, nrm);
    dummy.rotateY(hash(i * 41) * Math.PI * 2);
    const sc = 0.75 + hash(i * 43) * 0.85;
    dummy.scale.set(sc, sc * (0.85 + hash(i * 47) * 0.35), sc);
    dummy.updateMatrix();
    shrubIm.setMatrixAt(placedShrubs, dummy.matrix);

    cTmp.set('#84a44a').lerp(new THREE.Color('#a4b65c'), hash(i * 53) * 0.65);
    shrubIm.setColorAt(placedShrubs, cTmp);
    placedShrubs++;
  }
  shrubIm.count = placedShrubs;
  shrubIm.instanceMatrix.needsUpdate = true;
  if (shrubIm.instanceColor) shrubIm.instanceColor.needsUpdate = true;
  shrubIm.computeBoundingSphere();
  group.add(shrubIm);
  instancedMeshes.push(shrubIm);

  // =========================================================================
  // 4. MOSSY CRAGGY LATERITE BOULDERS & BARK-TEXTURED RESTING LOGS
  // =========================================================================
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      normalMap: options.textures?.murramNormal ?? null,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughness: 0.9,
      metalness: 0.03,
    })
  );
  const boulderGeo = trackGeo(buildMossyLateriteBoulderGeometry());
  const rockIm = new THREE.InstancedMesh(boulderGeo, rockMat, ROCK_PLACEMENTS.length);
  rockIm.name = 'PerimeterLateriteRocks';
  rockIm.userData.__noCastShadow = false;
  rockIm.userData.__noReceiveShadow = false;
  rockIm.castShadow = shadowsActive;
  rockIm.receiveShadow = shadowsActive;

  ROCK_PLACEMENTS.forEach((sp, idx) => {
    const gy = groundHeightAt(sp.x, sp.z) - (sp.sink ?? 0.05);
    dummy.position.set(sp.x, gy, sp.z);
    dummy.rotation.set(hash(idx * 3) * 0.16, sp.rotY, hash(idx * 7) * 0.16);
    dummy.scale.set(
      sp.scale * (0.85 + (sp.variant % 3) * 0.14),
      sp.scale * 0.72,
      sp.scale * (0.9 + (sp.variant % 2) * 0.18)
    );
    dummy.updateMatrix();
    rockIm.setMatrixAt(idx, dummy.matrix);
    cTmp.set('#e8dfd6').lerp(new THREE.Color('#cbbba9'), (sp.variant % 4) * 0.25);
    rockIm.setColorAt(idx, cTmp);
  });
  rockIm.instanceMatrix.needsUpdate = true;
  if (rockIm.instanceColor) rockIm.instanceColor.needsUpdate = true;
  rockIm.computeBoundingSphere();
  group.add(rockIm);
  instancedMeshes.push(rockIm);

  const logMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: options.textures?.barkAlbedo ?? null,
      normalMap: options.textures?.barkNormal ?? null,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const logGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 1.45, 11));
  logGeo.rotateZ(Math.PI * 0.5);
  logGeo.translate(0, 0.11, 0);

  const logIm = new THREE.InstancedMesh(logGeo, logMat, LOG_PLACEMENTS.length);
  logIm.name = 'FallenPerimeterLogs';
  logIm.userData.__noCastShadow = false;
  logIm.userData.__noReceiveShadow = false;
  logIm.castShadow = shadowsActive;
  logIm.receiveShadow = shadowsActive;

  LOG_PLACEMENTS.forEach((sp, idx) => {
    const gy = groundHeightAt(sp.x, sp.z) - (sp.sink ?? 0.04);
    dummy.position.set(sp.x, gy, sp.z);
    dummy.rotation.set(0.04 * (idx % 2 ? 1 : -1), sp.rotY, 0.03);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();
    logIm.setMatrixAt(idx, dummy.matrix);
    cTmp.set('#b8a490').lerp(new THREE.Color('#8c7764'), (sp.variant % 3) * 0.3);
    logIm.setColorAt(idx, cTmp);
  });
  logIm.instanceMatrix.needsUpdate = true;
  if (logIm.instanceColor) logIm.instanceColor.needsUpdate = true;
  logIm.computeBoundingSphere();
  group.add(logIm);
  instancedMeshes.push(logIm);

  // =========================================================================
  // 5. EAST CLEARING LOOKOUT CAIRN & TIMBER TRAIL SIGNPOST (16.8, 6.2)
  // =========================================================================
  const clearingCairn = new THREE.Group();
  clearingCairn.name = 'EastClearingTrailMarker';
  const cx = 16.9;
  const cz = 6.2;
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

  const signBoardGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.16, 0.045));
  const signBoard = new THREE.Mesh(signBoardGeo, timberMat);
  signBoard.position.set(0.16, 1.12, 0);
  signBoard.rotation.y = -0.35;
  signBoard.castShadow = shadowsActive;
  clearingCairn.add(signBoard);

  // Stacked base stones around post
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

  options.onLoaded?.();

  const setShadowsEnabled = (enabled: boolean) => {
    const active = !options.isSoftwareGl && enabled;
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = active && !obj.userData.__noCastShadow;
        obj.receiveShadow = active && !obj.userData.__noReceiveShadow;
      }
    });
  };

  const dispose = () => {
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

  return { group, readyPromise: Promise.resolve(), setShadowsEnabled, dispose };
}

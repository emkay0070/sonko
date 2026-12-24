import * as THREE from 'three';
import { WorldPlaceId } from '../game/progression';
import {
  DEFAULT_COURT_TRANSFORM,
  LocationAssetPackageMeta,
  LocationLightingProfile,
  LocationLodPolicy,
  LocationRenderContext,
  LocationSceneDefinition,
  MountedLocationInstance,
  WalkBoundsSpec,
  createDefaultCourtRelativeCameras,
} from './locationDefinition';
import { isSharedResource } from './modelLoader';
import { batchStaticGroupByMaterial, freezeStaticMatrices } from './staticBatching';
import { groundHeightAt } from './terrain';
import { schoolyardHeightAt, schoolyardNormalAt } from './primarySchoolyardScene';
import { beachSurfaceY, entebbeShoreZ } from './entebbeLakesideScene';
import { tradingGroundHeightAt } from './tradingCentreScene';
import { ndereGroundHeightAt } from './ndereFestivalScene';
import {
  VILLAGE_LANDMARK_COORDS,
  livingVillageHeightAt,
  livingVillageNormalAt,
} from './livingVillageCompound';
import { registerPlaceHeightEvaluator } from './environmentFoundation';

registerPlaceHeightEvaluator('kampala_compound', livingVillageHeightAt);

const PACKAGE_MANIFEST_VERSION = '1.0.0';

function makeHeightNormal(
  heightAt: (x: number, z: number) => number
): (x: number, z: number, out?: THREE.Vector3, eps?: number) => THREE.Vector3 {
  return (x: number, z: number, out = new THREE.Vector3(), eps = 0.08) => {
    const hL = heightAt(x - eps, z);
    const hR = heightAt(x + eps, z);
    const hD = heightAt(x, z - eps);
    const hU = heightAt(x, z + eps);
    return out.set(hL - hR, 2 * eps, hD - hU).normalize();
  };
}

function disposeGroupNonSharedResources(group: THREE.Group): void {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
        (mesh as THREE.InstancedMesh).dispose();
      }
      if (mesh.userData.__persistentShared) return;
      if (mesh.geometry && !isSharedResource(mesh.geometry)) {
        mesh.geometry.dispose();
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && !isSharedResource(m)) m.dispose();
      }
    }
  });
}

function buildKampalaChickenCoopAndHens(options: {
  textures: LocationRenderContext['textures'];
  shadows: boolean;
}): {
  group: THREE.Group;
  update: (elapsed: number, camPos?: THREE.Vector3) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'KampalaChickenCoopAndHens';
  const trackedGeos = new Set<THREE.BufferGeometry>();
  const trackedMats = new Set<THREE.Material>();
  const hens: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];

  const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.add(g);
    return g;
  };
  const tMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.add(m);
    return m;
  };

  const sh = options.shadows;
  const timberMat = tMat(
    new THREE.MeshStandardMaterial({
      map: options.textures.timberAlbedo,
      normalMap: options.textures.timberNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: '#8f6c4e',
      roughness: 0.9,
    })
  );
  const roofMabatiMat = tMat(
    new THREE.MeshStandardMaterial({
      map: options.textures.mabatiAlbedo,
      normalMap: options.textures.mabatiNormal,
      roughnessMap: options.textures.mabatiRoughness,
      color: '#8a523e',
      roughness: 0.56,
      metalness: 0.42,
    })
  );
  const wireMat = tMat(
    new THREE.MeshStandardMaterial({ color: '#383d42', roughness: 0.55, metalness: 0.65 })
  );

  const coop = new THREE.Group();
  coop.name = 'KampalaChickenCoop';
  const cx = 5.55;
  const cz = -4.9;
  coop.position.set(cx, groundHeightAt(cx, cz) - 0.02, cz);
  coop.rotation.y = -0.58;

  const postGeo = tGeo(new THREE.BoxGeometry(0.08, 1.32, 0.08));
  for (const [px, pz] of [
    [-0.78, -0.52],
    [0.78, -0.52],
    [-0.78, 0.52],
    [0.78, 0.52],
  ]) {
    const p = new THREE.Mesh(postGeo, timberMat);
    p.position.set(px, 0.66, pz);
    p.castShadow = sh;
    p.receiveShadow = sh;
    coop.add(p);
  }
  const lowerBox = new THREE.Mesh(tGeo(new THREE.BoxGeometry(1.56, 0.54, 1.04)), timberMat);
  lowerBox.position.set(0, 0.31, 0);
  lowerBox.castShadow = sh;
  lowerBox.receiveShadow = sh;
  coop.add(lowerBox);

  const upperNest = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.68, 0.62, 1.02)), timberMat);
  upperNest.position.set(-0.42, 0.88, 0);
  upperNest.castShadow = sh;
  upperNest.receiveShadow = sh;
  coop.add(upperNest);

  const railGeo = tGeo(new THREE.BoxGeometry(0.84, 0.03, 0.03));
  for (const ry of [0.76, 0.98, 1.18]) {
    const rFront = new THREE.Mesh(railGeo, wireMat);
    rFront.position.set(0.36, ry, 0.51);
    rFront.userData.__noCastShadow = true;
    coop.add(rFront);
    const rBack = new THREE.Mesh(railGeo, wireMat);
    rBack.position.set(0.36, ry, -0.51);
    rBack.userData.__noCastShadow = true;
    coop.add(rBack);
  }

  const roof = new THREE.Mesh(tGeo(new THREE.BoxGeometry(1.86, 0.06, 1.34)), roofMabatiMat);
  roof.position.set(0, 1.34, 0);
  roof.rotation.x = 0.14;
  roof.castShadow = sh;
  coop.add(roof);

  const ramp = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.28, 0.04, 0.72)), timberMat);
  ramp.position.set(0.38, 0.18, 0.76);
  ramp.rotation.x = 0.44;
  ramp.castShadow = sh;
  coop.add(ramp);
  batchStaticGroupByMaterial(coop, { trackedGeos, namePrefix: 'KampalaChickenCoop' });
  group.add(coop);

  const spawnCompoundHen = (hx: number, hz: number, rotY: number, bodyHex: string, phase: number) => {
    const hMat = tMat(new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.82 }));
    const combMat = tMat(new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.55 }));
    const beakMat = tMat(new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.6 }));

    const hen = new THREE.Group();
    hen.userData.__dynamicMatrix = true;
    const baseY = groundHeightAt(hx, hz);
    hen.position.set(hx, baseY, hz);
    hen.rotation.y = rotY;

    const body = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.13, 10, 8)), hMat);
    body.scale.set(0.85, 0.82, 1.25);
    body.position.set(0, 0.19, 0);
    body.castShadow = sh;
    hen.add(body);

    const head = new THREE.Mesh(tGeo(new THREE.SphereGeometry(0.065, 8, 7)), hMat);
    head.position.set(0, 0.3, 0.14);
    head.castShadow = sh;
    hen.add(head);

    const comb = new THREE.Mesh(tGeo(new THREE.BoxGeometry(0.02, 0.04, 0.05)), combMat);
    comb.position.set(0, 0.365, 0.14);
    hen.add(comb);

    const beak = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.022, 0.055, 6)), beakMat);
    beak.rotation.x = Math.PI * 0.5;
    beak.position.set(0, 0.295, 0.215);
    hen.add(beak);

    const tail = new THREE.Mesh(tGeo(new THREE.ConeGeometry(0.06, 0.16, 6)), hMat);
    tail.rotation.x = -0.65;
    tail.position.set(0, 0.26, -0.15);
    hen.add(tail);

    const legGeo = tGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.11, 5));
    for (const lx of [-0.04, 0.04]) {
      const leg = new THREE.Mesh(legGeo, beakMat);
      leg.position.set(lx, 0.055, 0.01);
      hen.add(leg);
    }

    group.add(hen);
    hens.push({ group: hen, baseY, phase });
  };

  spawnCompoundHen(3.95, -3.55, -0.95, '#a14824', 0.2);
  spawnCompoundHen(4.55, -4.15, 1.45, '#d9cfc1', 1.8);
  spawnCompoundHen(5.05, -3.35, 2.35, '#593722', 3.4);

  return {
    group,
    update: (elapsed, camPos) => {
      const hx = camPos ? camPos.x - 4.5 : 0;
      const hz = camPos ? camPos.z + 3.7 : 0;
      if (!camPos || hx * hx + hz * hz < 34 * 34) {
        for (const h of hens) {
          const peck =
            Math.max(0, Math.sin(elapsed * 2.4 + h.phase)) > 0.72
              ? Math.sin((elapsed * 14.0 + h.phase) * 2.0) * 0.28
              : 0;
          h.group.rotation.x = peck * 0.45;
          h.group.position.y = h.baseY + Math.abs(Math.sin(elapsed * 2.6 + h.phase)) * 0.008;
        }
      }
    },
    setShadowsEnabled: (enabled) => {
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = enabled && !obj.userData.__noCastShadow;
          obj.receiveShadow = enabled && !obj.userData.__noReceiveShadow;
        }
      });
    },
    dispose: () => {
      hens.length = 0;
      for (const g of trackedGeos) {
        if (!isSharedResource(g)) g.dispose();
      }
      for (const m of trackedMats) {
        if (!isSharedResource(m)) m.dispose();
      }
      trackedGeos.clear();
      trackedMats.clear();
    },
  };
}

async function spawnLocationOakTrees(
  targetGroup: THREE.Group,
  heightAt: (x: number, z: number) => number,
  spots: Array<{ x: number; z: number; height: number; rotY: number; variant: number }>,
  maxAniso: number,
  shadows: boolean
): Promise<THREE.InstancedMesh[]> {
  const { getProceduralOakTreeLodPrototypes } = await import('./distantWorld');
  const lodSet = getProceduralOakTreeLodPrototypes(maxAniso);
  if (lodSet.lod0.length === 0 || spots.length === 0) return [];

  const buckets = new Map<string, { parts: (typeof lodSet.lod0)[number]; matrices: THREE.Matrix4[] }>();
  const dummy = new THREE.Object3D();
  for (const s of spots) {
    const radial = Math.hypot(s.x, s.z);
    const useLod1 = radial > 25 && lodSet.lod1.length > 0;
    const pool = useLod1 ? lodSet.lod1 : lodSet.lod0;
    const vIdx = s.variant % pool.length;
    const key = `${useLod1 ? 'lod1' : 'lod0'}_${vIdx}`;
    dummy.position.set(s.x, heightAt(s.x, s.z) - 0.06, s.z);
    dummy.rotation.set(0, s.rotY, 0);
    dummy.scale.setScalar(s.height);
    dummy.updateMatrix();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { parts: pool[vIdx], matrices: [] };
      buckets.set(key, bucket);
    }
    bucket.matrices.push(dummy.matrix.clone());
  }

  const insts: THREE.InstancedMesh[] = [];
  for (const [key, { parts, matrices }] of buckets.entries()) {
    parts.forEach((part, pIdx) => {
      const im = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
      im.name = `WorldOakTree_${key}_p${pIdx}`;
      matrices.forEach((mat4, idx) => im.setMatrixAt(idx, mat4));
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      im.userData.__persistentShared = true;
      im.userData.__noCastShadow = true;
      im.userData.__noReceiveShadow = part.isFoliage;
      im.castShadow = false;
      im.receiveShadow = shadows && !part.isFoliage;
      im.matrixAutoUpdate = false;
      im.updateMatrix();
      targetGroup.add(im);
      insts.push(im);
    });
  }
  return insts;
}

const KAMPALA_WALK_BOUNDS: WalkBoundsSpec = {
  maxRadius: 118,
  spawn: { x: 6.2, z: 0.4, yaw: Math.PI * 0.5 },
  boxes: [
    // Exact BAF-03 Zone 0 homestead house & veranda plinth at (-7.1, -1.7)
    { minX: -10.1, maxX: -4.4, minZ: -5.4, maxZ: 2.0 },
    // North perimeter timber fence (z = -8.6)
    { minX: -7.5, maxX: 8.8, minZ: -8.9, maxZ: -8.3 },
    // South perimeter timber fence (z = 8.2)
    { minX: -7.5, maxX: 8.8, minZ: 7.9, maxZ: 8.5 },
    // East perimeter timber fence (x = 8.6) leaving East gate open at z ∈ [-1.6, 2.0]
    { minX: 8.3, maxX: 8.9, minZ: -8.7, maxZ: -2.0 },
    { minX: 8.3, maxX: 8.9, minZ: 1.9, maxZ: 8.4 },
    // Polytank water tank at (-4.05, 2.55)
    { minX: -4.75, maxX: -3.35, minZ: 1.85, maxZ: 3.25 },
    // Zone 1 Village Plaza & Poultry Yard
    {
      minX: VILLAGE_LANDMARK_COORDS.tradingKiosk.x - 2.3,
      maxX: VILLAGE_LANDMARK_COORDS.tradingKiosk.x + 2.3,
      minZ: VILLAGE_LANDMARK_COORDS.tradingKiosk.z - 2.1,
      maxZ: VILLAGE_LANDMARK_COORDS.tradingKiosk.z + 2.1,
    },
    {
      minX: VILLAGE_LANDMARK_COORDS.chickenCoop.x - 1.35,
      maxX: VILLAGE_LANDMARK_COORDS.chickenCoop.x + 1.35,
      minZ: VILLAGE_LANDMARK_COORDS.chickenCoop.z - 1.15,
      maxZ: VILLAGE_LANDMARK_COORDS.chickenCoop.z + 1.15,
    },
  ],
  cylinders: [
    // Exact BAF-03 Zone 0 shade tree trunks
    { x: -4.4, z: 5.9, radius: 0.55 },
    { x: 5.8, z: -5.7, radius: 0.55 },
    { x: -12.4, z: -3.2, radius: 0.6 },
    // Community Water Borehole
    {
      x: VILLAGE_LANDMARK_COORDS.borehole.x,
      z: VILLAGE_LANDMARK_COORDS.borehole.z,
      radius: 1.25,
    },
    // Neighboring family homesteads B, C, D, E, F
    { x: VILLAGE_LANDMARK_COORDS.homesteadB.x, z: VILLAGE_LANDMARK_COORDS.homesteadB.z, radius: 3.6 },
    { x: VILLAGE_LANDMARK_COORDS.homesteadC.x, z: VILLAGE_LANDMARK_COORDS.homesteadC.z, radius: 3.8 },
    { x: VILLAGE_LANDMARK_COORDS.homesteadD.x, z: VILLAGE_LANDMARK_COORDS.homesteadD.z, radius: 3.6 },
    { x: VILLAGE_LANDMARK_COORDS.homesteadE.x, z: VILLAGE_LANDMARK_COORDS.homesteadE.z, radius: 3.8 },
    { x: VILLAGE_LANDMARK_COORDS.homesteadF.x, z: VILLAGE_LANDMARK_COORDS.homesteadF.z, radius: 3.6 },
  ],
  presetTargets: {
    gate_path: { x: 6.2, z: 0.4, yaw: Math.PI * 0.5 },
    east_clearing: { x: 15.2, z: 1.6, yaw: Math.PI * 0.42 },
    east_neighbor: { x: 23.2, z: 4.5, yaw: Math.PI * 0.42 },
    courtyard: { x: 2.4, z: 3.1, yaw: -Math.PI * 0.45 },
  },
};

const SCHOOLYARD_WALK_BOUNDS: WalkBoundsSpec = {
  maxRadius: 42,
  spawn: { x: 3.6, z: 4.2, yaw: Math.PI * 0.75 },
  boxes: [
    { minX: -11.6, maxX: -4.45, minZ: -11.6, maxZ: 5.0 },
    { minX: 6.1, maxX: 13.1, minZ: -11.8, maxZ: 3.4 },
    { minX: -4.9, maxX: -3.5, minZ: -12.4, maxZ: -11.0 },
    { minX: -2.8, maxX: -0.1, minZ: -13.6, maxZ: -12.8 },
    { minX: -14.2, maxX: -3.0, minZ: -22.2, maxZ: -17.4 },
  ],
  cylinders: [
    { x: 1.45, z: -12.9, radius: 0.85 },
    { x: -5.6, z: -15.4, radius: 0.55 },
    { x: 6.4, z: -16.6, radius: 0.55 },
  ],
  presetTargets: {
    courtyard: { x: 2.6, z: 3.5, yaw: -Math.PI * 0.5 },
  },
};

const ENTEBBE_WALK_BOUNDS: WalkBoundsSpec = {
  maxRadius: 36,
  spawn: { x: 3.2, z: 3.8, yaw: Math.PI * 0.75 },
  boxes: [
    { minX: -10.0, maxX: -7.2, minZ: 4.8, maxZ: 7.6 },
    { minX: 5.2, maxX: 7.2, minZ: -1.7, maxZ: 0.1 },
  ],
  cylinders: [
    { x: -4.8, z: -2.2, radius: 0.32 },
    { x: -6.1, z: -6.4, radius: 0.32 },
    { x: -7.1, z: 2.9, radius: 0.32 },
    { x: 4.75, z: 1.3, radius: 0.32 },
    { x: 5.8, z: -2.3, radius: 0.32 },
    { x: 7.3, z: 4.0, radius: 0.32 },
    { x: -4.75, z: 1.95, radius: 0.55 },
    { x: 5.05, z: 1.65, radius: 0.55 },
  ],
  clampPoint: (x, z) => [x, Math.max(z, entebbeShoreZ(x) + 0.55)],
  presetTargets: {
    courtyard: { x: 2.4, z: 3.2, yaw: -Math.PI * 0.45 },
  },
};

const TRADING_CENTRE_WALK_BOUNDS: WalkBoundsSpec = {
  maxRadius: 42,
  spawn: { x: 3.2, z: 4.0, yaw: Math.PI * 0.78 },
  boxes: [
    { minX: -6.5, maxX: -3.9, minZ: -11.4, maxZ: -9.6 },
    { minX: 0.1, maxX: 2.7, minZ: -11.6, maxZ: -9.8 },
    { minX: 5.1, maxX: 7.7, minZ: -12.0, maxZ: -10.2 },
  ],
  cylinders: [
    { x: -9.8, z: -4.4, radius: 3.2 },
    { x: 10.2, z: -4.1, radius: 3.2 },
    { x: -9.9, z: 4.5, radius: 3.2 },
    { x: 10.4, z: 4.9, radius: 3.2 },
  ],
  presetTargets: {
    courtyard: { x: 2.5, z: 3.4, yaw: -Math.PI * 0.45 },
  },
};

const NDERE_FESTIVAL_WALK_BOUNDS: WalkBoundsSpec = {
  maxRadius: 36,
  spawn: { x: 3.2, z: 3.8, yaw: Math.PI * 0.78 },
  boxes: [
    { minX: -7.5, maxX: -3.9, minZ: -4.5, maxZ: 3.3 },
    { minX: -3.1, maxX: 3.6, minZ: -11.2, maxZ: -8.0 },
  ],
  cylinders: [
    { x: -6.6, z: -7.8, radius: 2.3 },
    { x: 6.6, z: -7.2, radius: 2.3 },
    { x: 7.6, z: 5.2, radius: 2.3 },
    { x: 2.6, z: -5.8, radius: 0.9 },
  ],
  presetTargets: {
    courtyard: { x: 2.4, z: 3.2, yaw: -Math.PI * 0.45 },
  },
};

const DEFAULT_LOD_POLICY: LocationLodPolicy = {
  maxShadowDistanceM: 32,
  grassFadeStartM: 28,
  grassFadeEndM: 48,
  lodSwitchDistanceM: 24,
  maxParticleScale: 1.0,
};

function makePackageMeta(
  packageId: WorldPlaceId,
  storageTier: LocationAssetPackageMeta['storageTier'],
  estimatedDownloadMb: number,
  assetPipeline: LocationAssetPackageMeta['assetPipeline']
): LocationAssetPackageMeta {
  return {
    packageId,
    version: PACKAGE_MANIFEST_VERSION,
    storageTier,
    manifestUrl: `/assets/worlds/${packageId}/manifest.json`,
    estimatedDownloadMb,
    assetPipeline,
  };
}

const kampalaCourtTransform = { ...DEFAULT_COURT_TRANSFORM };
const kampalaCameras = createDefaultCourtRelativeCameras(
  kampalaCourtTransform,
  livingVillageHeightAt
);

const schoolyardCourtTransform = { ...DEFAULT_COURT_TRANSFORM };
const schoolyardCameras = createDefaultCourtRelativeCameras(
  schoolyardCourtTransform,
  schoolyardHeightAt
);

const entebbeCourtTransform = { ...DEFAULT_COURT_TRANSFORM };
const entebbeCameras = createDefaultCourtRelativeCameras(entebbeCourtTransform, beachSurfaceY);

const tradingCourtTransform = { ...DEFAULT_COURT_TRANSFORM };
const tradingCameras = createDefaultCourtRelativeCameras(
  tradingCourtTransform,
  tradingGroundHeightAt
);

const ndereCourtTransform = { ...DEFAULT_COURT_TRANSFORM };
const ndereCameras = createDefaultCourtRelativeCameras(ndereCourtTransform, ndereGroundHeightAt);

const LIGHTING_BY_PLACE: Record<WorldPlaceId, LocationLightingProfile> = {
  kampala_compound: {
    defaultAtmosphere: 'midday',
    lobbyAtmosphere: 'afternoon',
    shadowHalfExtent: 12.5,
    shadowFar: 44,
    isNightDefault: false,
    dustEnabled: true,
  },
  primary_schoolyard: {
    defaultAtmosphere: 'morning',
    lobbyAtmosphere: 'morning',
    shadowHalfExtent: 13.0,
    shadowFar: 46,
    isNightDefault: false,
    dustEnabled: true,
  },
  entebbe_lakeside: {
    defaultAtmosphere: 'lakeside',
    lobbyAtmosphere: 'lakeside',
    shadowHalfExtent: 13.0,
    shadowFar: 46,
    isNightDefault: false,
    dustEnabled: false,
  },
  trading_centre: {
    defaultAtmosphere: 'afternoon',
    lobbyAtmosphere: 'afternoon',
    shadowHalfExtent: 13.0,
    shadowFar: 46,
    isNightDefault: false,
    dustEnabled: true,
  },
  ndere_festival: {
    defaultAtmosphere: 'night',
    lobbyAtmosphere: 'night',
    shadowHalfExtent: 13.0,
    shadowFar: 46,
    isNightDefault: true,
    dustEnabled: false,
  },
};

export const LOCATION_SCENE_DEFINITIONS: Record<WorldPlaceId, LocationSceneDefinition> = {
  kampala_compound: {
    placeId: 'kampala_compound',
    label: 'Living Village Compound',
    canonicalVenueId: 'kampala_murram',
    assetPackage: makePackageMeta('kampala_compound', 'bundled_offline', 0, 'blender_wef'),
    courtTransform: kampalaCourtTransform,
    heightAt: livingVillageHeightAt,
    normalAt: livingVillageNormalAt,
    lighting: LIGHTING_BY_PLACE.kampala_compound,
    walkBounds: KAMPALA_WALK_BOUNDS,
    lodPolicy: DEFAULT_LOD_POLICY,
    resolveCameraPreset: (preset) => kampalaCameras[preset],
    mount: async (ctx: LocationRenderContext): Promise<MountedLocationInstance> => {
      const { buildLivingVillageCompound } = await import('./livingVillageCompound');
      return buildLivingVillageCompound(ctx);
    },
  },

  primary_schoolyard: {
    placeId: 'primary_schoolyard',
    label: 'Primary Schoolyard',
    canonicalVenueId: 'primary_schoolyard',
    assetPackage: makePackageMeta('primary_schoolyard', 'on_demand_cached', 2.5, 'procedural_legacy'),
    courtTransform: schoolyardCourtTransform,
    heightAt: schoolyardHeightAt,
    normalAt: schoolyardNormalAt,
    lighting: LIGHTING_BY_PLACE.primary_schoolyard,
    walkBounds: SCHOOLYARD_WALK_BOUNDS,
    lodPolicy: DEFAULT_LOD_POLICY,
    resolveCameraPreset: (preset) => schoolyardCameras[preset],
    mount: async (ctx: LocationRenderContext): Promise<MountedLocationInstance> => {
      const [sceneMod, distantMod] = await Promise.all([
        import('./primarySchoolyardScene'),
        import('./distantWorld'),
      ]);
      const group = new THREE.Group();
      group.name = 'Location_primary_schoolyard';
      const shadowsActive = !ctx.isLowSpec && ctx.shadowsEnabled();

      const rig = sceneMod.buildPrimarySchoolyardEnvironment({
        textures: ctx.textures,
        isSoftwareGl: ctx.isLowSpec,
        shadowsEnabled: () => !ctx.isLowSpec && ctx.shadowsEnabled(),
        maxAnisotropy: ctx.maxAnisotropy,
      });
      group.add(rig.group);

      const oakInsts = await spawnLocationOakTrees(
        group,
        schoolyardHeightAt,
        [
          { x: -12.6, z: -13.8, height: 8.0, rotY: 0.5, variant: 1 },
          { x: 12.8, z: -14.2, height: 7.6, rotY: 2.1, variant: 3 },
          { x: -12.5, z: 7.2, height: 7.2, rotY: 1.3, variant: 5 },
          { x: 11.4, z: 7.4, height: 7.4, rotY: 0.8, variant: 2 },
          { x: -13.2, z: -29.0, height: 8.6, rotY: 2.8, variant: 0 },
          { x: 12.4, z: -31.0, height: 8.4, rotY: 1.6, variant: 4 },
          { x: -7.5, z: -42.5, height: 8.2, rotY: 0.4, variant: 1 },
          { x: 9.2, z: -44.0, height: 8.5, rotY: 2.4, variant: 5 },
        ],
        Math.min(4, Math.max(1, ctx.maxAnisotropy)),
        shadowsActive
      );

      const distantWorld = distantMod.buildDistantWorldSurroundings({
        isSoftwareGl: ctx.isLowSpec,
        shadowsEnabled: () => !ctx.isLowSpec && ctx.shadowsEnabled(),
        maxAnisotropy: ctx.maxAnisotropy,
        textures: ctx.textures,
        includeKampala: false,
        includeLakeIslands: false,
        includeInlandRidges: true,
      });
      distantWorld.setPlace('primary_schoolyard');
      group.add(distantWorld.group);
      freezeStaticMatrices(group, true);

      return {
        placeId: 'primary_schoolyard',
        group,
        heightAt: schoolyardHeightAt,
        normalAt: schoolyardNormalAt,
        courtTransform: { ...schoolyardCourtTransform },
        readyPromise: distantWorld.readyPromise,
        distantReadyPromise: distantWorld.readyPromise,
        update: (_dt, elapsed, wetness, camPos) => {
          rig.update(elapsed, wetness);
          distantWorld.update?.(camPos);
        },
        setShadowsEnabled: (enabled) => {
          const active = !ctx.isLowSpec && enabled;
          rig.setShadowsEnabled(enabled);
          for (const im of oakInsts) {
            im.receiveShadow = active && !im.userData.__noReceiveShadow;
          }
          distantWorld.setShadowsEnabled?.(enabled);
        },
        dispose: () => {
          rig.dispose();
          for (const im of oakInsts) im.dispose();
          distantWorld.dispose();
          disposeGroupNonSharedResources(group);
        },
      };
    },
  },

  entebbe_lakeside: {
    placeId: 'entebbe_lakeside',
    label: 'Entebbe Lakeside',
    canonicalVenueId: 'entebbe_sand',
    assetPackage: makePackageMeta('entebbe_lakeside', 'on_demand_cached', 2.8, 'procedural_legacy'),
    courtTransform: entebbeCourtTransform,
    heightAt: beachSurfaceY,
    normalAt: makeHeightNormal(beachSurfaceY),
    lighting: LIGHTING_BY_PLACE.entebbe_lakeside,
    walkBounds: ENTEBBE_WALK_BOUNDS,
    lodPolicy: DEFAULT_LOD_POLICY,
    resolveCameraPreset: (preset) => entebbeCameras[preset],
    mount: async (ctx: LocationRenderContext): Promise<MountedLocationInstance> => {
      const [sceneMod, distantMod] = await Promise.all([
        import('./entebbeLakesideScene'),
        import('./distantWorld'),
      ]);
      const group = new THREE.Group();
      group.name = 'Location_entebbe_lakeside';

      const rig = sceneMod.buildEntebbeLakesideEnvironment({
        textures: ctx.textures,
        isSoftwareGl: ctx.isLowSpec,
        shadowsEnabled: () => !ctx.isLowSpec && ctx.shadowsEnabled(),
        maxAnisotropy: ctx.maxAnisotropy,
      });
      group.add(rig.group);

      const distantWorld = distantMod.buildDistantWorldSurroundings({
        isSoftwareGl: ctx.isLowSpec,
        shadowsEnabled: () => !ctx.isLowSpec && ctx.shadowsEnabled(),
        maxAnisotropy: ctx.maxAnisotropy,
        textures: ctx.textures,
        includeKampala: false,
        includeLakeIslands: true,
        includeInlandRidges: false,
      });
      distantWorld.setPlace('entebbe_lakeside');
      group.add(distantWorld.group);
      freezeStaticMatrices(group, true);

      return {
        placeId: 'entebbe_lakeside',
        group,
        heightAt: beachSurfaceY,
        normalAt: makeHeightNormal(beachSurfaceY),
        courtTransform: { ...entebbeCourtTransform },
        readyPromise: distantWorld.readyPromise,
        distantReadyPromise: distantWorld.readyPromise,
        update: (_dt, elapsed, wetness, camPos) => {
          rig.update(elapsed, wetness);
          distantWorld.update?.(camPos);
        },
        setShadowsEnabled: (enabled) => {
          rig.setShadowsEnabled(enabled);
          distantWorld.setShadowsEnabled?.(enabled);
        },
        dispose: () => {
          rig.dispose();
          distantWorld.dispose();
          disposeGroupNonSharedResources(group);
        },
      };
    },
  },

  trading_centre: {
    placeId: 'trading_centre',
    label: 'Trading Centre Yard',
    canonicalVenueId: 'trading_centre',
    assetPackage: makePackageMeta('trading_centre', 'on_demand_cached', 2.4, 'procedural_legacy'),
    courtTransform: tradingCourtTransform,
    heightAt: tradingGroundHeightAt,
    normalAt: makeHeightNormal(tradingGroundHeightAt),
    lighting: LIGHTING_BY_PLACE.trading_centre,
    walkBounds: TRADING_CENTRE_WALK_BOUNDS,
    lodPolicy: DEFAULT_LOD_POLICY,
    resolveCameraPreset: (preset) => tradingCameras[preset],
    mount: async (ctx: LocationRenderContext): Promise<MountedLocationInstance> => {
      const [sceneMod, distantMod] = await Promise.all([
        import('./tradingCentreScene'),
        import('./distantWorld'),
      ]);
      const group = new THREE.Group();
      group.name = 'Location_trading_centre';
      const shadowsActive = !ctx.isLowSpec && ctx.shadowsEnabled();

      const rig = sceneMod.buildTradingCentreEnvironment({
        textures: ctx.textures,
        isSoftwareGl: ctx.isLowSpec,
        shadowsEnabled: () => !ctx.isLowSpec && ctx.shadowsEnabled(),
        maxAnisotropy: ctx.maxAnisotropy,
      });
      group.add(rig.group);

      const oakInsts = await spawnLocationOakTrees(
        group,
        tradingGroundHeightAt,
        [
          { x: -12.4, z: -9.8, height: 7.4, rotY: 0.4, variant: 0 },
          { x: 12.6, z: -9.5, height: 7.8, rotY: 1.9, variant: 1 },
          { x: -12.2, z: 8.8, height: 6.9, rotY: 2.5, variant: 2 },
          { x: 11.8, z: 8.6, height: 7.2, rotY: 0.9, variant: 3 },
        ],
        Math.min(4, Math.max(1, ctx.maxAnisotropy)),
        shadowsActive
      );

      const distantWorld = distantMod.buildDistantWorldSurroundings({
        isSoftwareGl: ctx.isLowSpec,
        shadowsEnabled: () => !ctx.isLowSpec && ctx.shadowsEnabled(),
        maxAnisotropy: ctx.maxAnisotropy,
        textures: ctx.textures,
        includeKampala: false,
        includeLakeIslands: false,
        includeInlandRidges: true,
      });
      distantWorld.setPlace('trading_centre');
      group.add(distantWorld.group);
      freezeStaticMatrices(group, true);

      return {
        placeId: 'trading_centre',
        group,
        heightAt: tradingGroundHeightAt,
        normalAt: makeHeightNormal(tradingGroundHeightAt),
        courtTransform: { ...tradingCourtTransform },
        readyPromise: distantWorld.readyPromise,
        distantReadyPromise: distantWorld.readyPromise,
        update: (_dt, elapsed, wetness, camPos) => {
          rig.update(elapsed, wetness, camPos);
          distantWorld.update?.(camPos);
        },
        setShadowsEnabled: (enabled) => {
          const active = !ctx.isLowSpec && enabled;
          rig.setShadowsEnabled(enabled);
          for (const im of oakInsts) {
            im.receiveShadow = active && !im.userData.__noReceiveShadow;
          }
          distantWorld.setShadowsEnabled?.(enabled);
        },
        dispose: () => {
          rig.dispose();
          for (const im of oakInsts) im.dispose();
          distantWorld.dispose();
          disposeGroupNonSharedResources(group);
        },
      };
    },
  },

  ndere_festival: {
    placeId: 'ndere_festival',
    label: 'Ndere Night Yard',
    canonicalVenueId: 'ndere_night',
    assetPackage: makePackageMeta('ndere_festival', 'on_demand_cached', 2.4, 'procedural_legacy'),
    courtTransform: ndereCourtTransform,
    heightAt: ndereGroundHeightAt,
    normalAt: makeHeightNormal(ndereGroundHeightAt),
    lighting: LIGHTING_BY_PLACE.ndere_festival,
    walkBounds: NDERE_FESTIVAL_WALK_BOUNDS,
    lodPolicy: DEFAULT_LOD_POLICY,
    resolveCameraPreset: (preset) => ndereCameras[preset],
    mount: async (ctx: LocationRenderContext): Promise<MountedLocationInstance> => {
      const [sceneMod, distantMod] = await Promise.all([
        import('./ndereFestivalScene'),
        import('./distantWorld'),
      ]);
      const group = new THREE.Group();
      group.name = 'Location_ndere_festival';
      const shadowsActive = !ctx.isLowSpec && ctx.shadowsEnabled();

      const rig = sceneMod.buildNdereFestivalEnvironment({
        textures: ctx.textures,
        isSoftwareGl: ctx.isLowSpec,
        shadowsEnabled: () => !ctx.isLowSpec && ctx.shadowsEnabled(),
        maxAnisotropy: ctx.maxAnisotropy,
      });
      group.add(rig.group);

      const oakInsts = await spawnLocationOakTrees(
        group,
        ndereGroundHeightAt,
        [
          { x: -11.4, z: -9.2, height: 7.2, rotY: 0.4, variant: 0 },
          { x: 11.6, z: -8.8, height: 7.6, rotY: 1.9, variant: 3 },
          { x: -11.8, z: 3.8, height: 6.8, rotY: 2.5, variant: 5 },
          { x: 11.4, z: 4.2, height: 7.1, rotY: 0.8, variant: 2 },
          { x: -8.8, z: 9.8, height: 6.5, rotY: 1.4, variant: 1 },
          { x: 9.0, z: 9.6, height: 6.9, rotY: 2.9, variant: 4 },
        ],
        Math.min(4, Math.max(1, ctx.maxAnisotropy)),
        shadowsActive
      );

      const distantWorld = distantMod.buildDistantWorldSurroundings({
        isSoftwareGl: ctx.isLowSpec,
        shadowsEnabled: () => !ctx.isLowSpec && ctx.shadowsEnabled(),
        maxAnisotropy: ctx.maxAnisotropy,
        textures: ctx.textures,
        includeKampala: false,
        includeLakeIslands: false,
        includeInlandRidges: true,
      });
      distantWorld.setPlace('ndere_festival');
      group.add(distantWorld.group);
      freezeStaticMatrices(group, true);

      return {
        placeId: 'ndere_festival',
        group,
        heightAt: ndereGroundHeightAt,
        normalAt: makeHeightNormal(ndereGroundHeightAt),
        courtTransform: { ...ndereCourtTransform },
        readyPromise: distantWorld.readyPromise,
        distantReadyPromise: distantWorld.readyPromise,
        update: (_dt, elapsed, wetness, camPos) => {
          rig.update(elapsed, wetness, camPos);
          distantWorld.update?.(camPos);
        },
        setShadowsEnabled: (enabled) => {
          const active = !ctx.isLowSpec && enabled;
          rig.setShadowsEnabled(enabled);
          for (const im of oakInsts) {
            im.receiveShadow = active && !im.userData.__noReceiveShadow;
          }
          distantWorld.setShadowsEnabled?.(enabled);
        },
        dispose: () => {
          rig.dispose();
          for (const im of oakInsts) im.dispose();
          distantWorld.dispose();
          disposeGroupNonSharedResources(group);
        },
      };
    },
  },
};

export function getLocationSceneDefinition(place: WorldPlaceId): LocationSceneDefinition {
  return LOCATION_SCENE_DEFINITIONS[place] ?? LOCATION_SCENE_DEFINITIONS.kampala_compound;
}

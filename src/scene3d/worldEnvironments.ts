import * as THREE from 'three';
import { WorldPlaceId } from '../game/progression';
import { getProceduralOakTreePrototypes } from './distantWorld';
import { buildEntebbeLakesideEnvironment, EntebbeLakesideRig } from './entebbeLakesideScene';
import { isSharedResource } from './modelLoader';
import { buildNdereFestivalEnvironment, NdereFestivalRig } from './ndereFestivalScene';
import { CompoundTextureLibrary } from './pbrTextures';
import {
  buildPrimarySchoolyardEnvironment,
  PrimarySchoolyardRig,
} from './primarySchoolyardScene';
import { groundHeightAt, heightAtForPlace } from './terrain';
import { buildTradingCentreEnvironment, TradingCentreRig } from './tradingCentreScene';

export interface ArrivalCameraTarget {
  active: boolean;
  progress: number; // 0 -> 1
  camPos: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
}

export interface WorldEnvironmentsRig {
  group: THREE.Group;
  setPlace: (place: WorldPlaceId) => void;
  startArrivalSequence: (place: WorldPlaceId) => boolean;
  skipArrivalSequence: () => void;
  isArrivalPlaying: () => boolean;
  getArrivalCameraTarget: () => ArrivalCameraTarget | null;
  update: (dt: number, elapsed: number, wetness?: number, camPos?: THREE.Vector3) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  readyPromise: Promise<void>;
  dispose: () => void;
}

export function buildWorldEnvironments(options: {
  textures: CompoundTextureLibrary;
  isSoftwareGl: boolean;
  shadowsEnabled: () => boolean;
  maxAnisotropy: number;
  onKampalaToggle: (isKampala: boolean) => void;
  onOuterHillsToggle: (showHills: boolean) => void;
}): WorldEnvironmentsRig {
  const group = new THREE.Group();
  group.name = 'SonkoWorldEnvironments';

  let activePlace: WorldPlaceId = 'kampala_compound';
  const placeGroups = new Map<WorldPlaceId, THREE.Group>();
  const builtOrBuilding = new Set<WorldPlaceId>();
  const placePromises = new Map<WorldPlaceId, Promise<void>>();

  const trackedGeos = new Set<THREE.BufferGeometry>();
  const trackedMats = new Set<THREE.Material>();

  const instancedMeshesToDispose: THREE.InstancedMesh[] = [];
  let entebbeRig: EntebbeLakesideRig | null = null;
  let schoolyardRig: PrimarySchoolyardRig | null = null;
  let ndereRig: NdereFestivalRig | null = null;
  let tradingRig: TradingCentreRig | null = null;
  const compoundHens: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  const aniso = Math.min(4, Math.max(1, options.maxAnisotropy));

  // Procedural East African broadleaf shade tree prototypes (built synchronously once & cached)
  const spawnOakTrees = (
    targetGroup: THREE.Group,
    place: WorldPlaceId,
    spots: Array<{ x: number; z: number; height: number; rotY: number; variant: number }>
  ) => {
    const protos = getProceduralOakTreePrototypes(aniso);
    if (protos.length === 0 || spots.length === 0) return;
    const sh = !options.isSoftwareGl && options.shadowsEnabled();

    const buckets = new Map<number, THREE.Matrix4[]>();
    const dummy = new THREE.Object3D();
    for (const s of spots) {
      const vIdx = s.variant % protos.length;
      dummy.position.set(s.x, heightAtForPlace(place, s.x, s.z) - 0.06, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.setScalar(s.height);
      dummy.updateMatrix();
      const list = buckets.get(vIdx) ?? [];
      list.push(dummy.matrix.clone());
      buckets.set(vIdx, list);
    }

    for (const [vIdx, matrices] of buckets.entries()) {
      const proto = protos[vIdx];
      proto.forEach((part, pIdx) => {
        const im = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
        im.name = `WorldOakTree_v${vIdx}_p${pIdx}`;
        matrices.forEach((mat4, idx) => im.setMatrixAt(idx, mat4));
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();

        im.userData.__persistentShared = true;
        im.userData.__noCastShadow = true;
        im.userData.__noReceiveShadow = part.isFoliage;
        im.castShadow = false;
        im.receiveShadow = sh && !part.isFoliage;

        targetGroup.add(im);
        instancedMeshesToDispose.push(im);
      });
    }
  };

  // Legacy arrival state kept inert for backward API compatibility
  let arrivalActive = false;

  const getOrCreatePlaceGroup = (place: WorldPlaceId): THREE.Group => {
    let pg = placeGroups.get(place);
    if (!pg) {
      pg = new THREE.Group();
      pg.name = `WorldEnv_${place}`;
      pg.visible = place === activePlace;
      placeGroups.set(place, pg);
      group.add(pg);
    }
    return pg;
  };

  // =========================================================================
  // 1. KAMPALA COMPOUND EXTRAS (Procedural Timber Chicken Coop + Foraging Hens)
  // =========================================================================
  const buildKampalaExtras = (pg: THREE.Group): Promise<void> => {
    const sh = !options.isSoftwareGl && options.shadowsEnabled();
    const tGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      trackedGeos.add(g);
      return g;
    };
    const tMat = <T extends THREE.Material>(m: T): T => {
      trackedMats.add(m);
      return m;
    };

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

    // Corner posts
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
    // Lower timber boarding & raised roost box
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

    // Wire-mesh rails on right coop run
    const railGeo = tGeo(new THREE.BoxGeometry(0.84, 0.03, 0.03));
    for (const ry of [0.76, 0.98, 1.18]) {
      const rFront = new THREE.Mesh(railGeo, wireMat);
      rFront.position.set(0.36, ry, 0.51);
      coop.add(rFront);
      const rBack = new THREE.Mesh(railGeo, wireMat);
      rBack.position.set(0.36, ry, -0.51);
      coop.add(rBack);
    }

    // Sloped corrugated mabati coop roof + timber ramp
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
    pg.add(coop);

    // 3 Procedural Compound Hens pecking near the coop
    const spawnCompoundHen = (hx: number, hz: number, rotY: number, bodyHex: string, phase: number) => {
      const hMat = tMat(new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.82 }));
      const combMat = tMat(new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.55 }));
      const beakMat = tMat(new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.6 }));

      const hen = new THREE.Group();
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

      pg.add(hen);
      compoundHens.push({ group: hen, baseY, phase });
    };

    spawnCompoundHen(3.95, -3.55, -0.95, '#a14824', 0.2);
    spawnCompoundHen(4.55, -4.15, 1.45, '#d9cfc1', 1.8);
    spawnCompoundHen(5.05, -3.35, 2.35, '#593722', 3.4);

    return Promise.resolve();
  };

  // =========================================================================
  // 2. TRADING CENTRE (Photorealistic Ugandan Dukas, Asphalt Road & Market Stalls)
  // =========================================================================
  const buildTradingCentre = (pg: THREE.Group) => {
    tradingRig = buildTradingCentreEnvironment({
      textures: options.textures,
      isSoftwareGl: options.isSoftwareGl,
      shadowsEnabled: options.shadowsEnabled,
      maxAnisotropy: aniso,
    });
    pg.add(tradingRig.group);

    spawnOakTrees(pg, 'trading_centre', [
      { x: -12.4, z: -9.8, height: 7.4, rotY: 0.4, variant: 0 },
      { x: 12.6, z: -9.5, height: 7.8, rotY: 1.9, variant: 1 },
      { x: -12.2, z: 8.8, height: 6.9, rotY: 2.5, variant: 2 },
      { x: 11.8, z: 8.6, height: 7.2, rotY: 0.9, variant: 3 },
    ]);
  };

  // =========================================================================
  // 3. PRIMARY SCHOOLYARD (Authentic Ugandan UPE Brick Classrooms & Murram Yard)
  // =========================================================================
  const buildPrimarySchoolyard = (pg: THREE.Group) => {
    schoolyardRig = buildPrimarySchoolyardEnvironment({
      textures: options.textures,
      isSoftwareGl: options.isSoftwareGl,
      shadowsEnabled: options.shadowsEnabled,
      maxAnisotropy: aniso,
    });
    pg.add(schoolyardRig.group);

    // Mature procedural shade trees framing outer school compound & football pitch perimeter
    spawnOakTrees(pg, 'primary_schoolyard', [
      { x: -12.6, z: -13.8, height: 8.0, rotY: 0.5, variant: 1 },
      { x: 12.8, z: -14.2, height: 7.6, rotY: 2.1, variant: 3 },
      { x: -12.5, z: 7.2, height: 7.2, rotY: 1.3, variant: 5 },
      { x: 11.4, z: 7.4, height: 7.4, rotY: 0.8, variant: 2 },
      { x: -13.2, z: -29.0, height: 8.6, rotY: 2.8, variant: 0 },
      { x: 12.4, z: -31.0, height: 8.4, rotY: 1.6, variant: 4 },
      { x: -7.5, z: -42.5, height: 8.2, rotY: 0.4, variant: 1 },
      { x: 9.2, z: -44.0, height: 8.5, rotY: 2.4, variant: 5 },
    ]);
  };

  // =========================================================================
  // 4. ENTEBBE LAKESIDE (Curved Golden Cove + Turquoise Lake Victoria + Sese Boat)
  // =========================================================================
  const buildEntebbeLakeside = (pg: THREE.Group) => {
    entebbeRig = buildEntebbeLakesideEnvironment({
      textures: options.textures,
      isSoftwareGl: options.isSoftwareGl,
      shadowsEnabled: options.shadowsEnabled,
      maxAnisotropy: aniso,
    });
    pg.add(entebbeRig.group);
  };

  // =========================================================================
  // 5. NDERE FESTIVAL (Night Sky Dome, Pavilion, Campfire, Huts & Ngoma Drums)
  // =========================================================================
  const buildNdereFestival = (pg: THREE.Group) => {
    ndereRig = buildNdereFestivalEnvironment({
      textures: options.textures,
      isSoftwareGl: options.isSoftwareGl,
      shadowsEnabled: options.shadowsEnabled,
      maxAnisotropy: aniso,
    });
    pg.add(ndereRig.group);

    spawnOakTrees(pg, 'ndere_festival', [
      { x: -11.4, z: -9.2, height: 7.2, rotY: 0.4, variant: 0 },
      { x: 11.6, z: -8.8, height: 7.6, rotY: 1.9, variant: 3 },
      { x: -11.8, z: 3.8, height: 6.8, rotY: 2.5, variant: 5 },
      { x: 11.4, z: 4.2, height: 7.1, rotY: 0.8, variant: 2 },
      { x: -8.8, z: 9.8, height: 6.5, rotY: 1.4, variant: 1 },
      { x: 9.0, z: 9.6, height: 6.9, rotY: 2.9, variant: 4 },
    ]);
  };

  const ensurePlaceBuilt = (place: WorldPlaceId): Promise<void> => {
    const pg = getOrCreatePlaceGroup(place);
    if (builtOrBuilding.has(place)) {
      return placePromises.get(place) ?? Promise.resolve();
    }
    builtOrBuilding.add(place);

    let p: Promise<void> = Promise.resolve();
    if (place === 'kampala_compound') {
      p = buildKampalaExtras(pg);
    } else if (place === 'trading_centre') {
      buildTradingCentre(pg);
    } else if (place === 'primary_schoolyard') {
      buildPrimarySchoolyard(pg);
    } else if (place === 'entebbe_lakeside') {
      buildEntebbeLakeside(pg);
    } else if (place === 'ndere_festival') {
      buildNdereFestival(pg);
    }
    placePromises.set(place, p);
    return p;
  };

  const setPlace = (place: WorldPlaceId) => {
    activePlace = place;
    void ensurePlaceBuilt(place);
    for (const [key, pg] of placeGroups.entries()) {
      pg.visible = key === place;
    }
    if (place !== 'primary_schoolyard') {
      arrivalActive = false;
    }
    options.onKampalaToggle(place === 'kampala_compound');
    options.onOuterHillsToggle(place === 'kampala_compound');
  };

  const startArrivalSequence = (_place: WorldPlaceId): boolean => {
    arrivalActive = false;
    return false;
  };

  const skipArrivalSequence = () => {
    arrivalActive = false;
  };

  const isArrivalPlaying = () => false;

  const getArrivalCameraTarget = (): ArrivalCameraTarget | null => null;

  // Start Kampala Compound extras immediately
  const initialReadyPromise = ensurePlaceBuilt('kampala_compound');
  setPlace('kampala_compound');

  const update = (_dt: number, elapsed: number, wetness = 0, camPos?: THREE.Vector3) => {
    if (entebbeRig && entebbeRig.group.parent?.visible) {
      entebbeRig.update(elapsed, wetness);
    }
    if (schoolyardRig && schoolyardRig.group.parent?.visible) {
      schoolyardRig.update(elapsed, wetness);
    }
    if (ndereRig && ndereRig.group.parent?.visible) {
      ndereRig.update(elapsed, wetness, camPos);
    }
    if (tradingRig && tradingRig.group.parent?.visible) {
      tradingRig.update(elapsed, wetness, camPos);
    }
    if (activePlace === 'kampala_compound') {
      const hx = camPos ? camPos.x - 4.5 : 0;
      const hz = camPos ? camPos.z + 3.7 : 0;
      if (!camPos || hx * hx + hz * hz < 34 * 34) {
        for (const h of compoundHens) {
          const peck = Math.max(0, Math.sin(elapsed * 2.4 + h.phase)) > 0.72
            ? Math.sin((elapsed * 14.0 + h.phase) * 2.0) * 0.28
            : 0;
          h.group.rotation.x = peck * 0.45;
          h.group.position.y = h.baseY + Math.abs(Math.sin(elapsed * 2.6 + h.phase)) * 0.008;
        }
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
    entebbeRig?.setShadowsEnabled(enabled);
    schoolyardRig?.setShadowsEnabled(enabled);
    ndereRig?.setShadowsEnabled(enabled);
    tradingRig?.setShadowsEnabled(enabled);
  };

  const dispose = () => {
    arrivalActive = false;
    entebbeRig?.dispose();
    entebbeRig = null;
    schoolyardRig?.dispose();
    schoolyardRig = null;
    ndereRig?.dispose();
    ndereRig = null;
    tradingRig?.dispose();
    tradingRig = null;
    compoundHens.length = 0;
    for (const im of instancedMeshesToDispose) im.dispose();
    instancedMeshesToDispose.length = 0;
    for (const g of trackedGeos) {
      if (!isSharedResource(g)) g.dispose();
    }
    for (const m of trackedMats) {
      if (!isSharedResource(m)) m.dispose();
    }
    trackedGeos.clear();
    trackedMats.clear();
    placeGroups.clear();
  };

  return {
    group,
    setPlace,
    startArrivalSequence,
    skipArrivalSequence,
    isArrivalPlaying,
    getArrivalCameraTarget,
    update,
    setShadowsEnabled,
    readyPromise: initialReadyPromise,
    dispose,
  };
}

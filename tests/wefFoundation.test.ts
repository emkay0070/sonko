import * as THREE from 'three';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  CANONICAL_COURT_VENUES,
  isValidVenueInput,
  normalizeVenueId,
  type CourtVenueId,
} from '../src/game/types';
import { createDefaultModifiers } from '../src/game/difficulty';
import {
  COURT_VENUES,
  WORLD_PLACES,
  getOutfitSpec,
  getPlaceSpec,
  getVenueSpec,
  loadProgression,
  type WorldPlaceId,
} from '../src/game/progression';
import {
  COURT_WORLD_LENGTH,
  COURT_WORLD_WIDTH,
  DEFAULT_COURT_TRANSFORM,
  computeCourtRelativeYaw,
  createDefaultCourtRelativeCameras,
  projectCourtLocalToWorld,
  projectCourtNormalizedToWorld,
  projectWorldToCourtNormalized,
  resolveLocationWalkCollisions,
  type CourtTransform,
  type LocationRenderContext,
  type LocationSceneDefinition,
  type MountedLocationInstance,
} from '../src/scene3d/locationDefinition';
import {
  LOCATION_SCENE_DEFINITIONS,
  getLocationSceneDefinition,
} from '../src/scene3d/locationAdapters';
import { LocationLifecycleManager } from '../src/scene3d/locationLifecycle';
import { SceneModeDirector } from '../src/scene3d/sceneModeDirector';
import {
  buildSharedCurledLeafGeometry,
  buildSharedMurramHeightDisplacedPlane,
  createDeterministicMulberry32,
  generateSharedFallenLeafPlacements,
  generateSharedLateritePebblePlacements,
} from '../src/scene3d/sharedMurramSurface';
import { Sonko3DGameEngine, type EngineCosmetics } from '../src/scene3d/sonko3DGameEngine';
import type { SonkoCourt3D } from '../src/scene3d/sonkoCourt3D';
import { TraditionalSandboxDriver } from '../src/scene3d/traditionalSandboxDriver';

function assert(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertClose(actual: number, expected: number, eps: number, message: string): void {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(
      `Assertion failed: ${message} (actual=${actual}, expected=${expected}, eps=${eps})`
    );
  }
}

function testFiveLocationDefinitionsAndMetadata(): void {
  const expectedPlaces: WorldPlaceId[] = [
    'kampala_compound',
    'primary_schoolyard',
    'entebbe_lakeside',
    'trading_centre',
    'ndere_festival',
  ];

  assert(WORLD_PLACES.length === 5, `WORLD_PLACES should have 5 venues, got ${WORLD_PLACES.length}`);
  assert(COURT_VENUES.length === 5, `COURT_VENUES should have 5 venues, got ${COURT_VENUES.length}`);
  assert(
    CANONICAL_COURT_VENUES.length === 5,
    `CANONICAL_COURT_VENUES should have 5 entries, got ${CANONICAL_COURT_VENUES.length}`
  );

  for (const placeId of expectedPlaces) {
    const def = getLocationSceneDefinition(placeId);
    assert(def.placeId === placeId, `getLocationSceneDefinition returned ${def.placeId}`);

    const placeSpec = getPlaceSpec(placeId);
    assert(
      def.canonicalVenueId === placeSpec.venueId,
      `${placeId} canonicalVenueId mismatch: ${def.canonicalVenueId} !== ${placeSpec.venueId}`
    );

    if (placeId === 'kampala_compound') {
      assert(
        def.assetPackage.storageTier === 'bundled_offline',
        'kampala_compound must be bundled_offline per Decision 16'
      );
      assert(
        def.assetPackage.assetPipeline === 'blender_wef',
        'kampala_compound assetPipeline must be blender_wef'
      );
    } else {
      assert(
        def.assetPackage.storageTier === 'on_demand_cached',
        `${placeId} must be on_demand_cached per Decision 16`
      );
    }

    assert(
      def.assetPackage.manifestUrl === `/assets/worlds/${placeId}/manifest.json`,
      `${placeId} manifestUrl mismatch: ${def.assetPackage.manifestUrl}`
    );

    const manifestDiskPath = path.resolve(
      process.cwd(),
      'public',
      'assets',
      'worlds',
      placeId,
      'manifest.json'
    );
    assert(fs.existsSync(manifestDiskPath), `Missing manifest on disk: ${manifestDiskPath}`);
    const parsedManifest = JSON.parse(fs.readFileSync(manifestDiskPath, 'utf8'));
    assert(
      parsedManifest.packageId === placeId &&
        parsedManifest.storageTier === def.assetPackage.storageTier,
      `Manifest ${manifestDiskPath} content mismatch`
    );

    const playCam = def.resolveCameraPreset('play');
    const homeCam = def.resolveCameraPreset('lobby_home');
    assert(playCam.pos.length === 3 && playCam.lookAt.length === 3, `${placeId} play preset valid`);
    assert(homeCam.pos.length === 3 && homeCam.lookAt.length === 3, `${placeId} lobby_home valid`);

    const h0 = def.heightAt(def.courtTransform.centerX, def.courtTransform.centerZ);
    assert(Number.isFinite(h0), `${placeId} heightAt at court center must be finite`);
    const n0 = def.normalAt(def.courtTransform.centerX, def.courtTransform.centerZ);
    assertClose(n0.length(), 1, 1e-3, `${placeId} normalAt must be unit length`);
    assert(n0.y > 0.5, `${placeId} normalAt.y must point upward`);

    assert(def.walkBounds.maxRadius > 5, `${placeId} walkBounds.maxRadius too small`);
    assert(
      def.walkBounds.boxes.length + def.walkBounds.cylinders.length > 0 ||
        Boolean(def.walkBounds.clampPoint),
      `${placeId} walkBounds must define colliders or boundary clamping`
    );
  }
}

function testRotatedCourtTransformAndRelativeCameras(): void {
  const customTransform: CourtTransform = {
    centerX: 12.5,
    centerZ: -8.25,
    yawRad: Math.PI / 3,
  };

  for (const [nx, ny] of [
    [0.5, 0.5],
    [0.15, 0.2],
    [0.85, 0.9],
    [0.0, 1.0],
  ] as const) {
    const world = projectCourtNormalizedToWorld(nx, ny, customTransform);
    const back = projectWorldToCourtNormalized(world.x, world.z, customTransform);
    assertClose(back.nx, nx, 1e-6, `roundtrip nx (${nx}, ${ny})`);
    assertClose(back.ny, ny, 1e-6, `roundtrip ny (${nx}, ${ny})`);
  }

  const center = projectCourtNormalizedToWorld(0.5, 0.5, customTransform);
  assertClose(center.x, customTransform.centerX, 1e-6, 'centerX matches');
  assertClose(center.z, customTransform.centerZ, 1e-6, 'centerZ matches');

  const topEdge = projectCourtNormalizedToWorld(0.5, 0, customTransform);
  const bottomEdge = projectCourtNormalizedToWorld(0.5, 1, customTransform);
  const distLength = Math.hypot(bottomEdge.x - topEdge.x, bottomEdge.z - topEdge.z);
  assertClose(distLength, COURT_WORLD_LENGTH, 1e-5, 'court world length preserved under rotation');

  const leftEdge = projectCourtNormalizedToWorld(0, 0.5, customTransform);
  const rightEdge = projectCourtNormalizedToWorld(1, 0.5, customTransform);
  const distWidth = Math.hypot(rightEdge.x - leftEdge.x, rightEdge.z - leftEdge.z);
  assertClose(distWidth, COURT_WORLD_WIDTH, 1e-5, 'court world width preserved under rotation');

  assertClose(
    computeCourtRelativeYaw(0.25, customTransform),
    0.25 + customTransform.yawRad,
    1e-6,
    'computeCourtRelativeYaw adds transform.yawRad'
  );

  const flatHeight = () => 1.75;
  const cams = createDefaultCourtRelativeCameras(customTransform, flatHeight);
  const distPlayCamToCenter = Math.hypot(
    cams.play.pos[0] - customTransform.centerX,
    cams.play.pos[2] - customTransform.centerZ
  );
  const baseCams = createDefaultCourtRelativeCameras(DEFAULT_COURT_TRANSFORM, () => 0);
  const baseDist = Math.hypot(
    baseCams.play.pos[0] - DEFAULT_COURT_TRANSFORM.centerX,
    baseCams.play.pos[2] - DEFAULT_COURT_TRANSFORM.centerZ
  );
  assertClose(distPlayCamToCenter, baseDist, 1e-4, 'play camera distance preserved on rotation');
  assertClose(
    cams.play.pos[1],
    baseCams.play.pos[1] + 1.75,
    1e-4,
    'play camera Y offsets by terrain ground height'
  );
}

function testLocationWalkCollisions(): void {
  const kampala = LOCATION_SCENE_DEFINITIONS.kampala_compound;
  // Walk right onto the main house box (-9.9..-4.1, -6.5..2.4) should push out cleanly
  const [hx, hz] = resolveLocationWalkCollisions(kampala.walkBounds, -6.5, -2.0, 0.42);
  const insideHouse = hx > -9.9 && hx < -4.1 && hz > -6.5 && hz < 2.4;
  assert(!insideHouse, `Player must be pushed out of Kampala house collider (${hx}, ${hz})`);

  // Gate corridor at exact BAF-03 East fence gap (x=8.6, z ∈ [-1.6, 2.0]) stays open
  const [gx, gz] = resolveLocationWalkCollisions(kampala.walkBounds, 8.6, 0.2, 0.42);
  assert(
    Math.abs(gx - 8.6) < 0.05 && Math.abs(gz - 0.2) < 0.05,
    `Kampala East gate corridor should allow walking through (${gx}, ${gz})`
  );

  // Outside compound far away clamped to maxRadius
  const [ox, oz] = resolveLocationWalkCollisions(kampala.walkBounds, 500, 500, 0.42);
  assert(
    Math.hypot(ox, oz) <= kampala.walkBounds.maxRadius + 1e-4,
    'Walk point clamped within maxRadius'
  );

  // Entebbe shoreline clamp prevents walking into Lake Victoria (negative Z beyond shore)
  const entebbe = LOCATION_SCENE_DEFINITIONS.entebbe_lakeside;
  const [ex, ez] = resolveLocationWalkCollisions(entebbe.walkBounds, 2.0, -25.0, 0.42);
  assert(ez > -16.0, `Entebbe shoreline clamp kept player on beach (${ex}, ${ez})`);

  // Schoolyard, Trading Centre, and Ndere also resolve spawn safely
  for (const placeId of ['primary_schoolyard', 'trading_centre', 'ndere_festival'] as const) {
    const def = LOCATION_SCENE_DEFINITIONS[placeId];
    const [sx, sz] = resolveLocationWalkCollisions(
      def.walkBounds,
      def.walkBounds.spawn.x,
      def.walkBounds.spawn.z
    );
    assert(Number.isFinite(sx) && Number.isFinite(sz), `${placeId} spawn resolves cleanly`);
  }
}

async function testLocationLifecycleAndRaceCancellation(): Promise<void> {
  const host = new THREE.Group();
  const disposedLog: string[] = [];
  const mountedLog: string[] = [];
  const pendingResolvers: Array<() => void> = [];

  const makeMockDefinition = (
    placeId: WorldPlaceId,
    venueId: CourtVenueId,
    delaySteps: number
  ): LocationSceneDefinition => ({
    ...LOCATION_SCENE_DEFINITIONS[placeId],
    placeId,
    canonicalVenueId: venueId,
    mount: async (): Promise<MountedLocationInstance> => {
      for (let i = 0; i < delaySteps; i++) {
        await new Promise<void>((resolve) => {
          pendingResolvers.push(resolve);
        });
      }
      const group = new THREE.Group();
      group.name = `Mock_${placeId}`;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      group.add(mesh);
      mountedLog.push(placeId);

      let geoDisposed = false;
      const origGeoDispose = mesh.geometry.dispose.bind(mesh.geometry);
      mesh.geometry.dispose = () => {
        geoDisposed = true;
        origGeoDispose();
      };

      return {
        placeId,
        group,
        heightAt: () => 0,
        normalAt: (_x, _z, out = new THREE.Vector3()) => out.set(0, 1, 0),
        courtTransform: { ...DEFAULT_COURT_TRANSFORM },
        readyPromise: Promise.resolve(),
        update: () => undefined,
        setShadowsEnabled: () => undefined,
        dispose: () => {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
          disposedLog.push(`${placeId}:geoDisposed=${geoDisposed}`);
        },
      };
    },
  });

  const defs: Record<WorldPlaceId, LocationSceneDefinition> = {
    kampala_compound: makeMockDefinition('kampala_compound', 'kampala_murram', 0),
    primary_schoolyard: makeMockDefinition('primary_schoolyard', 'primary_schoolyard', 1),
    entebbe_lakeside: makeMockDefinition('entebbe_lakeside', 'entebbe_sand', 1),
    trading_centre: makeMockDefinition('trading_centre', 'trading_centre', 0),
    ndere_festival: makeMockDefinition('ndere_festival', 'ndere_night', 0),
  };

  const fakeCtx = {
    textures: {} as LocationRenderContext['textures'],
    maxAnisotropy: 1,
    isSoftwareGl: true,
    isLowSpec: true,
    compactMobile: false,
    shadowsEnabled: () => false,
  };

  const manager = new LocationLifecycleManager(host, defs);

  // 1) Initial mount mounts only 1 location
  const first = await manager.mountLocation('kampala_compound', fakeCtx);
  assert(first !== null, 'first mount succeeds');
  assert(manager.getActivePlaceId() === 'kampala_compound', 'kampala active');
  assert(host.children.length === 1, 'host has exactly 1 child after mount');
  assert(manager.getDiagnostics().mountCount === 1, 'mountCount is 1');

  // 2) Rapid switch: primary_schoolyard (slow async), immediately overridden by trading_centre (fast)
  const slowPromise = manager.mountLocation('primary_schoolyard', fakeCtx);
  const fastPromise = manager.mountLocation('trading_centre', fakeCtx);
  const fastResult = await fastPromise;
  assert(fastResult !== null, 'latest fast switch wins');
  assert(manager.getActivePlaceId() === 'trading_centre', 'trading_centre becomes active');
  assert(disposedLog.some((d) => d.startsWith('kampala_compound:geoDisposed=true')), 'kampala disposed');

  // Now resolve the stale slow mount — it MUST be cancelled and deterministically disposed
  while (pendingResolvers.length > 0) {
    const r = pendingResolvers.shift()!;
    r();
  }
  const slowResult = await slowPromise;
  assert(slowResult === null, 'stale slow mount must return null');
  assert(
    manager.getActivePlaceId() === 'trading_centre',
    'stale mount must NOT overwrite activePlaceId'
  );
  assert(host.children.length === 1, 'host still holds only active location group');
  assert(
    disposedLog.some((d) => d.startsWith('primary_schoolyard:geoDisposed=true')),
    'stale slow mount instance must be disposed immediately'
  );
  assert(
    manager.getDiagnostics().cancelledMountCount === 1,
    `cancelledMountCount should be 1, got ${manager.getDiagnostics().cancelledMountCount}`
  );

  // 3) Final manager dispose cleans remaining active location
  manager.dispose();
  assert(host.children.length === 0, 'host group empty after manager.dispose');
  assert(manager.getActivePlaceId() === null, 'activePlaceId cleared after dispose');
  assert(
    disposedLog.some((d) => d.startsWith('trading_centre:geoDisposed=true')),
    'trading_centre disposed cleanly on shutdown'
  );
}

function testSceneModeDirector(): void {
  const customTransform: CourtTransform = { centerX: 6.0, centerZ: -4.0, yawRad: Math.PI / 2 };
  const customDef: LocationSceneDefinition = {
    ...LOCATION_SCENE_DEFINITIONS.trading_centre,
    courtTransform: customTransform,
    heightAt: () => 2.0,
    resolveCameraPreset: (preset) =>
      createDefaultCourtRelativeCameras(customTransform, () => 2.0)[preset],
  };

  const director = new SceneModeDirector(customDef, () => 2.0);
  assert(director.getMode() === 'HOME', 'starts in HOME');

  assert(
    director.syncFromEngineState({
      screen: 'TITLE_MENU',
      sandboxRunning: false,
      openWorldRoam: true,
      roamMode: 'walk',
    }) === 'WORLD_WALK',
    'openWorldRoam walk -> WORLD_WALK'
  );
  assert(director.getOrbitBounds(false).maxDistance === 16, 'WORLD_WALK orbit maxDistance 16');

  assert(
    director.syncFromEngineState({
      screen: 'PLAYING',
      sandboxRunning: false,
      openWorldRoam: false,
      roamMode: 'drone',
    }) === 'PLAY',
    'PLAYING -> PLAY'
  );
  assert(director.getOrbitBounds(true).minDistance === 0.35, 'eyeView minDistance 0.35');

  assert(
    director.syncFromEngineState({
      screen: 'TITLE_MENU',
      sandboxRunning: false,
      openWorldRoam: false,
      roamMode: 'drone',
      activePreset: 'lobby_world',
    }) === 'WORLD_EXPLORE',
    'lobby_world -> WORLD_EXPLORE'
  );

  assert(
    director.syncFromEngineState({
      screen: 'TITLE_MENU',
      sandboxRunning: false,
      openWorldRoam: false,
      roamMode: 'drone',
      activePreset: 'lobby_compete',
    }) === 'COMPETE',
    'lobby_compete -> COMPETE'
  );

  const prepCam = director.computeLobbyDynamicCamera('lobby_play', {
    lobbyTab: 'PLAY',
    playSubView: 'PREP',
    playExperienceId: 'quick_match',
    competeViewState: 'HUB',
    socialSubView: 'MY_IDENTITY',
    difficulty: 'NORMAL',
    modifiers: createDefaultModifiers(),
    drawerInspecting: false,
  });
  assertClose(prepCam.lookAt[0], 6.0, 0.5, 'rotated lobby dynamic camera targets court centerX');
  assertClose(prepCam.lookAt[1], 2.25, 1e-4, 'lobby dynamic camera adds location terrain height');

  const courtyardWalk = director.resolveWalkTargetPreset('courtyard');
  assert(courtyardWalk !== null, 'resolveWalkTargetPreset courtyard returns coordinates');
}

function testEnginesRespectNonKampalaCourtTransform(): void {
  const customTransform: CourtTransform = {
    centerX: -14.0,
    centerZ: 9.5,
    yawRad: Math.PI / 4,
  };

  const fakeCourt = {
    spawnBurst: () => undefined,
  } as unknown as SonkoCourt3D;
  const outfit = getOutfitSpec('banana_emerald');
  const cosmetics: EngineCosmetics = {
    equippedStone: 'river_pebble',
    equippedOutfit: 'banana_emerald',
    equippedStencil: 'basket_weave',
    avatar: {
      hairStyle: 'braids',
      primaryColor: outfit.primaryColor,
      accentColor: outfit.accentColor,
    },
    previewVenue: 'trading_centre',
    previewPlace: 'trading_centre',
    previewCourtSize: 10,
    previewPeriod: 'midday',
    weatherMode: 'clear',
  };

  const digitalEngine = new Sonko3DGameEngine(
    cosmetics,
    fakeCourt,
    () => undefined,
    () => undefined
  );
  digitalEngine.setCourtTransform(customTransform);
  digitalEngine.startGame('VS_BOT', 'NORMAL', 10, 'trading_centre');

  const focusDigital = digitalEngine.getCameraFocusState();
  const roundtrip = projectWorldToCourtNormalized(
    focusDigital.playerWorldX,
    focusDigital.playerWorldZ,
    customTransform
  );
  assert(
    Math.abs(focusDigital.playerWorldX - DEFAULT_COURT_TRANSFORM.centerX) > 5,
    'Digital player world position shifted to non-Kampala CourtTransform'
  );
  assert(
    roundtrip.nx >= 0 && roundtrip.nx <= 1 && roundtrip.ny >= 0 && roundtrip.ny <= 1.25,
    `Digital player projects cleanly into custom court local normalized space (${roundtrip.nx}, ${roundtrip.ny})`
  );

  const digitalPoses = digitalEngine.getCharacterPoses(0.5);
  const p0 = digitalPoses[focusDigital.activeSlotId];
  assert(p0 !== undefined, 'Digital lead pose present');
  assertClose(
    p0!.worldX,
    focusDigital.playerWorldX,
    1e-4,
    'Digital active pose matches transformed focus X'
  );
  assertClose(
    p0!.worldZ,
    focusDigital.playerWorldZ,
    1e-4,
    'Digital active pose matches transformed focus Z'
  );

  const traditionalDriver = new TraditionalSandboxDriver();
  traditionalDriver.setCourtTransform(customTransform);
  traditionalDriver.setActive(true, 'clean_court');
  const focusTrad = traditionalDriver.getCameraFocusState();
  const tradRoundtrip = projectWorldToCourtNormalized(
    focusTrad.playerWorldX,
    focusTrad.playerWorldZ,
    customTransform
  );
  assert(
    Math.abs(focusTrad.playerWorldX - DEFAULT_COURT_TRANSFORM.centerX) > 5,
    'Traditional driver player world position shifted to non-Kampala CourtTransform'
  );
  assert(
    tradRoundtrip.nx >= -0.2 && tradRoundtrip.nx <= 1.2 && tradRoundtrip.ny >= -0.2 && tradRoundtrip.ny <= 1.25,
    `Traditional player projects cleanly into custom court space (${tradRoundtrip.nx}, ${tradRoundtrip.ny})`
  );
  assertClose(
    focusTrad.playerFacingYaw,
    computeCourtRelativeYaw(Math.PI, customTransform),
    1e-5,
    'Traditional player facing yaw includes CourtTransform yawRad'
  );
}

function testSharedMurramDeterminism(): void {
  const heightFn = (x: number, z: number) => Math.sin(x * 0.2) * 0.05 + Math.cos(z * 0.2) * 0.05;
  const pebblesA = generateSharedLateritePebblePlacements({
    seed: 4409,
    heightAt: heightFn,
  });
  const pebblesB = generateSharedLateritePebblePlacements({
    seed: 4409,
    heightAt: heightFn,
  });
  assert(pebblesA.length === 72, `expected 72 pebbles, got ${pebblesA.length}`);
  assert(
    JSON.stringify(pebblesA) === JSON.stringify(pebblesB),
    'Laterite pebble scatter must be deterministic across invocations'
  );

  const rngA = createDeterministicMulberry32(3031);
  const rngB = createDeterministicMulberry32(3031);
  const leavesA = generateSharedFallenLeafPlacements({ rng: rngA, heightAt: heightFn });
  const leavesB = generateSharedFallenLeafPlacements({ rng: rngB, heightAt: heightFn });
  assert(leavesA.length === 35, `expected 35 leaves, got ${leavesA.length}`);
  assert(
    JSON.stringify(leavesA) === JSON.stringify(leavesB),
    'Fallen leaf scatter must be deterministic across invocations'
  );

  const plane = buildSharedMurramHeightDisplacedPlane(28, 12, 12, heightFn);
  assert(plane.attributes.position.count === 13 * 13, 'plane vertex count matches segments');
  plane.dispose();

  const leaf = buildSharedCurledLeafGeometry();
  assert(leaf.attributes.position.count > 0, 'curled leaf geometry generated');
  leaf.dispose();
}

function testVenueMigrationAndParity(): void {
  assert(normalizeVenueId('jinja_rain') === 'trading_centre', 'jinja_rain -> trading_centre');
  assert(normalizeVenueId('primary_schoolyard') === 'primary_schoolyard', 'schoolyard canonical');
  assert(isValidVenueInput('jinja_rain'), 'legacy jinja_rain accepted by validator');
  assert(isValidVenueInput('trading_centre'), 'canonical trading_centre accepted by validator');
  assert(!isValidVenueInput('unknown_venue'), 'unknown venue rejected');

  const migratedSpec = getVenueSpec('jinja_rain');
  assert(migratedSpec.id === 'trading_centre', 'getVenueSpec resolves legacy jinja_rain');

  // Verify localStorage tourWins.jinja_rain migrates cleanly into tourWins.trading_centre
  const fakeStorage = new Map<string, string>();
  fakeStorage.set(
    'sonko_uganda_progression_v1',
    JSON.stringify({
      cowries: 220,
      tourWins: {
        kampala_murram: 2,
        jinja_rain: 3,
      },
    })
  );
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => fakeStorage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        fakeStorage.set(k, v);
      },
    },
  };
  try {
    const prog = loadProgression();
    assert(prog.tourWins.kampala_murram === 2, 'preserves kampala_murram tour wins');
    assert(prog.tourWins.trading_centre === 3, 'migrates jinja_rain tour wins -> trading_centre');
    assert(prog.tourWins.primary_schoolyard === 0, 'initializes primary_schoolyard tour wins');
  } finally {
    delete (globalThis as Record<string, unknown>).window;
  }
}

async function main(): Promise<void> {
  testFiveLocationDefinitionsAndMetadata();
  testRotatedCourtTransformAndRelativeCameras();
  testLocationWalkCollisions();
  await testLocationLifecycleAndRaceCancellation();
  testSceneModeDirector();
  testEnginesRespectNonKampalaCourtTransform();
  testSharedMurramDeterminism();
  testVenueMigrationAndParity();
  console.log('[WEF-01 TEST] All 8 foundation test suites passed!');
}

main().catch((err) => {
  console.error('[WEF-01 TEST] Failed:', err);
  process.exit(1);
});

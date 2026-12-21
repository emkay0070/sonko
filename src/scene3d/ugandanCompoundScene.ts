import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { sonkoVoice } from '../game/voiceEngine';
import { getStoneSpec, OUTFIT_CATALOG, WorldPlaceId } from '../game/progression';
import {
  clearBuiltInAppearance,
  getAllPersistedSlotsFromIDB,
  readBuiltInAppearances,
  writeBuiltInAppearance,
} from '../game/modelPersistence';
import {
  ChallengeModifiers,
  CourtVenueId,
  Difficulty,
  HudSnapshot,
  MatchRewardSummary,
  PlayerState,
  PlayMode,
  SpeechState,
  WeatherCondition,
  WeatherMode,
} from '../game/types';
import { WEATHER_SPECS } from '../game/weather';
import { CHARACTER_SLOTS, ChildStyle } from './characters';
import { SceneLoadProgress, SceneLoadTracker } from './assetProgress';
import { getRenderDeviceProfile } from './deviceProfile';
import { perfStore } from './perfInstrumentation';
import { buildCompoundArchitecture, setCompoundArchitectureShadows } from './compoundArchitecture';
import {
  disposeLoadedModel,
  getAssetLoadMetrics,
  getPendingModelLoadCount,
  isSharedResource,
  load3DModelFromUrl,
} from './modelLoader';
import { CharacterAppearance, CharacterEmotion, CustomGLBColors } from './glbAppearance';
import {
  CharacterViewportPose,
  GLBCharacterController,
  ModelSlotId,
} from './glbCharacterController';
import { createCompoundTextures } from './pbrTextures';
import { EngineCosmetics, LobbyPreviewState, Sonko3DGameEngine } from './sonko3DGameEngine';
import { courtNormalizedToWorld, SonkoCourt3D, worldToCourtNormalized } from './sonkoCourt3D';
import { TraditionalSandboxDriver } from './traditionalSandboxDriver';
import {
  activeGroundHeightAt,
  applyCompoundTerrainSurface,
  applyTerrainWeatherWetness,
  applyWorldTerrainTheme,
  buildCompoundTerrain,
  CustomTerrainMaps,
  getTerrainWetnessCounters,
  groundHeightAt,
  setActiveTerrainPlace,
} from './terrain';
import { buildCompoundProps } from './compoundProps';
import { buildDistantWorldSurroundings } from './distantWorld';
import { buildMurramRoadSystem, NEIGHBORHOOD_COMPOUNDS } from './murramRoads';
import { buildPineForestSurroundings } from './pineForestEnvironment';
import { SHARED_TREE_WIND_STATE, updateGlobalTreeWind } from './treeWind';
import { buildUgandanVegetation } from './vegetation';
import { buildWorldEnvironments } from './worldEnvironments';

export type RoamNavMode = 'walk' | 'drone';

export type CompoundCameraPreset =
  | 'lobby_home'
  | 'lobby_identity'
  | 'lobby_wardrobe'
  | 'lobby_world'
  | 'lobby_play'
  | 'lobby_compete'
  | 'play'
  | 'eye_view'
  | 'aim_target'
  | 'top_aim'
  | 'courtyard'
  | 'characters'
  | 'ground_low'
  | 'veranda'
  | 'overhead'
  | 'gate_path'
  | 'east_clearing'
  | 'east_neighbor'
  | 'terraced_hills'
  | 'forest_ridge'
  | 'far_overlook'
  | 'drone_vista';
export type DaylightPreset = 'auto' | 'morning' | 'midday' | 'golden' | 'night';
export type { CharacterViewportPose, ModelSlotId, SpeechState };

export interface GraphicsSettingsPayload {
  shadowsEnabled: boolean;
  dustEnabled: boolean;
  dynamicWeather?: boolean;
  pixelRatioScale: number;
  cameraShake: boolean;
  defaultCamera?: CompoundCameraPreset;
}

export interface SurfaceTextureSet {
  albedo?: string;
  normal?: string;
  roughness?: string;
  ao?: string;
}

interface CameraWaypoint {
  pos: [number, number, number];
  lookAt: [number, number, number];
}

const CAMERA_PRESETS: Record<CompoundCameraPreset, CameraWaypoint> = {
  lobby_home: {
    pos: [1.85, 1.32, 5.6],
    lookAt: [-0.08, 0.88, 2.2],
  },
  lobby_identity: {
    pos: [-0.45, 1.24, 5.18],
    lookAt: [-0.32, 0.88, 3.38],
  },
  lobby_wardrobe: {
    pos: [1.22, 1.18, 5.02],
    lookAt: [0.85, 0.86, 3.38],
  },
  lobby_world: {
    pos: [3.65, 2.55, 7.45],
    lookAt: [0.35, 0.82, -0.25],
  },
  lobby_play: {
    pos: [2.45, 1.72, 5.95],
    lookAt: [0.55, 0.68, 1.45],
  },
  lobby_compete: {
    pos: [2.6, 1.55, 5.75],
    lookAt: [0.52, 0.78, 1.65],
  },
  play: {
    pos: [0.32, 3.05, 6.25],
    lookAt: [0.25, 0.35, 0.25],
  },
  eye_view: {
    pos: [0.25, 1.24, 2.25],
    lookAt: [0.25, 0.06, 0.45],
  },
  aim_target: {
    pos: [0.8, 1.98, 4.35],
    lookAt: [0.25, 0.08, 0.25],
  },
  top_aim: {
    pos: [0.25, 7.45, 0.88],
    lookAt: [0.25, 0.05, 0.25],
  },
  courtyard: {
    pos: [5.4, 2.55, 7.6],
    lookAt: [-0.8, 0.9, -0.6],
  },
  characters: {
    pos: [2.85, 1.38, 6.15],
    lookAt: [-0.15, 0.88, 1.95],
  },
  ground_low: {
    pos: [0.72, 0.54, 4.45],
    lookAt: [-0.2, 0.22, -0.3],
  },
  veranda: {
    pos: [-4.9, 1.68, -3.7],
    lookAt: [1.5, 1.05, 1.2],
  },
  overhead: {
    pos: [6.8, 10.5, 9.8],
    lookAt: [-0.5, 0.4, -0.8],
  },
  gate_path: {
    pos: [4.6, 1.85, 3.85],
    lookAt: [17.5, 1.05, 5.2],
  },
  east_clearing: {
    pos: [12.5, 2.35, 7.6],
    lookAt: [24.0, 1.35, 7.4],
  },
  east_neighbor: {
    pos: [30.2, 3.25, 14.8],
    lookAt: [38.5, 2.45, 10.5],
  },
  terraced_hills: {
    pos: [52.0, 14.5, 44.0],
    lookAt: [16.0, 2.8, 8.0],
  },
  forest_ridge: {
    pos: [-38.0, 14.2, -34.0],
    lookAt: [-12.0, 2.6, -12.0],
  },
  far_overlook: {
    pos: [64.0, 22.0, 26.0],
    lookAt: [6.0, 2.4, 4.0],
  },
  drone_vista: {
    pos: [4.0, 32.0, 74.0],
    lookAt: [4.0, 2.8, 0.0],
  },
};

type AtmosphereKey = 'morning' | 'midday' | 'afternoon' | 'golden' | 'overcast' | 'night' | 'lakeside';

interface AtmosphereConfig {
  elevationDeg: number;
  azimuthDeg: number;
  sunColor: string;
  sunIntensity: number;
  skyColor: string;
  groundBounce: string;
  hemiIntensity: number;
  fillIntensity: number;
  fillColor: string;
  fogColor: string;
  fogDensity: number;
  exposure: number;
  turbidity: number;
  rayleigh: number;
  envIntensity: number;
}

const ATMOSPHERE_CONFIGS: Record<AtmosphereKey, AtmosphereConfig> = {
  morning: {
    elevationDeg: 25,
    azimuthDeg: 115,
    sunColor: '#ffe1b5',
    sunIntensity: 3.05,
    skyColor: '#91c2eb',
    groundBounce: '#9e4b2b',
    hemiIntensity: 1.02,
    fillIntensity: 0.44,
    fillColor: '#bdd8f2',
    fogColor: '#ead9be',
    fogDensity: 0.0034,
    exposure: 1.04,
    turbidity: 4.1,
    rayleigh: 1.55,
    envIntensity: 0.44,
  },
  midday: {
    elevationDeg: 38,
    azimuthDeg: 162,
    sunColor: '#ffe6bf',
    sunIntensity: 3.3,
    skyColor: '#82bae9',
    groundBounce: '#a8502e',
    hemiIntensity: 1.1,
    fillIntensity: 0.46,
    fillColor: '#c2dbf3',
    fogColor: '#ecdcc3',
    fogDensity: 0.0029,
    exposure: 1.02,
    turbidity: 3.8,
    rayleigh: 1.4,
    envIntensity: 0.42,
  },
  afternoon: {
    elevationDeg: 23,
    azimuthDeg: 214,
    sunColor: '#ffd49c',
    sunIntensity: 3.25,
    skyColor: '#7cb5e8',
    groundBounce: '#ab512c',
    hemiIntensity: 1.06,
    fillIntensity: 0.48,
    fillColor: '#c3daf4',
    fogColor: '#edd2ae',
    fogDensity: 0.0030,
    exposure: 1.05,
    turbidity: 4.8,
    rayleigh: 1.8,
    envIntensity: 0.43,
  },
  golden: {
    elevationDeg: 15,
    azimuthDeg: 234,
    sunColor: '#ffba68',
    sunIntensity: 2.95,
    skyColor: '#a2b7db',
    groundBounce: '#934123',
    hemiIntensity: 0.94,
    fillIntensity: 0.38,
    fillColor: '#bac8e6',
    fogColor: '#e5c095',
    fogDensity: 0.0044,
    exposure: 1.09,
    turbidity: 6.8,
    rayleigh: 2.5,
    envIntensity: 0.42,
  },
  overcast: {
    elevationDeg: 40,
    azimuthDeg: 145,
    sunColor: '#d9e7f2',
    sunIntensity: 1.55,
    skyColor: '#7f99ad',
    groundBounce: '#5b392c',
    hemiIntensity: 1.15,
    fillIntensity: 0.55,
    fillColor: '#9fb9cc',
    fogColor: '#8f9ea8',
    fogDensity: 0.014,
    exposure: 0.92,
    turbidity: 9.0,
    rayleigh: 0.65,
    envIntensity: 0.36,
  },
  night: {
    elevationDeg: -2.5,
    azimuthDeg: 220,
    sunColor: '#8fa9dc',
    sunIntensity: 0.55,
    skyColor: '#1f2847',
    groundBounce: '#26140c',
    hemiIntensity: 0.46,
    fillIntensity: 0.25,
    fillColor: '#485d8e',
    fogColor: '#151829',
    fogDensity: 0.0145,
    exposure: 0.88,
    turbidity: 2.0,
    rayleigh: 0.35,
    envIntensity: 0.2,
  },
  lakeside: {
    elevationDeg: 40,
    azimuthDeg: 145,
    sunColor: '#fff4dc',
    sunIntensity: 3.05,
    skyColor: '#48a4eb',
    groundBounce: '#c8a268',
    hemiIntensity: 1.05,
    fillIntensity: 0.44,
    fillColor: '#add8f7',
    fogColor: '#c3e4f6',
    fogDensity: 0.0042,
    exposure: 0.94,
    turbidity: 1.15,
    rayleigh: 0.85,
    envIntensity: 0.52,
  },
};

function venueToAtmosphere(venue: CourtVenueId): AtmosphereKey {
  switch (venue) {
    case 'entebbe_sand':
      return 'lakeside';
    case 'jinja_rain':
      return 'overcast';
    case 'ndere_night':
      return 'night';
    case 'kampala_murram':
    default:
      return 'midday';
  }
}

// Module-scope scratch helpers (zero GC inside animation loop)
const _sunVec = new THREE.Vector3();
const _desiredCamPos = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _ndc = new THREE.Vector2();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPoint = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _weatherFogTarget = new THREE.Color('#84949f');
const _weatherSunTarget = new THREE.Color('#d2e1ed');
const _navForward = new THREE.Vector3();
const _navRight = new THREE.Vector3();
const _navMove = new THREE.Vector3();
const _navUp = new THREE.Vector3(0, 1, 0);

export interface UgandanCompoundController {
  engine: Sonko3DGameEngine;
  setCameraPreset: (preset: CompoundCameraPreset) => void;
  setDaylight: (preset: DaylightPreset) => void;
  setWeatherMode: (mode: WeatherMode, rerollRandom?: boolean) => void;
  setPose: (pose: CharacterViewportPose) => void;
  setSpeechState: (state: SpeechState) => void;
  applyGraphicsSettings: (settings: GraphicsSettingsPayload) => void;
  updateCosmetics: (cosmetics: EngineCosmetics) => void;
  setGameCallbacks: (
    onHudChange?: (snapshot: HudSnapshot) => void,
    onMatchComplete?: (
      reward: MatchRewardSummary,
      won: boolean,
      humanStats: PlayerState,
      venue: CourtVenueId,
      meta?: { mode: PlayMode; difficulty: Difficulty; modifiers: ChallengeModifiers }
    ) => void
  ) => void;
  exportGLB: () => Promise<Blob>;
  loadSlotGLBFromUrl: (
    slot: ModelSlotId,
    url: string,
    appearance?: CharacterAppearance,
    meta?: {
      assetType?: 'model' | 'surface-textures';
      textureSet?: SurfaceTextureSet;
      fileNameHint?: string;
    }
  ) => Promise<{ animations: string[]; hasSkeleton: boolean }>;
  updateSlotAppearance: (slot: ModelSlotId, appearance: CharacterAppearance) => void;
  clearSlotGLB: (slot: ModelSlotId) => void;
  setOpenWorldRoam: (enabled: boolean) => void;
  setRoamMode: (mode: RoamNavMode) => void;
  getRoamMode: () => RoamNavMode;
  setRoamPadVector: (fwd: number, right: number, vert?: number) => void;
  interactCompanion: (
    slot: ChildStyle,
    emotion: CharacterEmotion,
    durationSec?: number,
    emoteMode?: 'EMOTE_LAUGH' | 'EMOTE_ANNOYED' | 'SIDELINE_CHEER'
  ) => void;
  traditionalSandbox: TraditionalSandboxDriver;
  dispose: () => void;
}

export interface MountCompoundOptions {
  initialCosmetics: EngineCosmetics;
  initialGraphics?: GraphicsSettingsPayload;
  allowLocalCreatorOverrides?: boolean;
  onHudChange?: (snapshot: HudSnapshot) => void;
  onMatchComplete?: (
    reward: MatchRewardSummary,
    won: boolean,
    humanStats: PlayerState,
    venue: CourtVenueId,
    meta?: { mode: PlayMode; difficulty: Difficulty; modifiers: ChallengeModifiers }
  ) => void;
  onLoadProgress?: (info: SceneLoadProgress) => void;
  onReady?: () => void;
}

export function mountUgandanCompoundScene(
  container: HTMLElement,
  options: MountCompoundOptions
): UgandanCompoundController {
  const perfMountStartMs = perfStore.recordSceneMountStart();
  const loadTracker = new SceneLoadTracker(options.onLoadProgress, () => {
    perfStore.recordSceneReady();
    options.onReady?.();
  });
  loadTracker.registerTask('veranda_tex', 'Painting Courtyard Surfaces...', 1.2);
  loadTracker.registerTask('court_tex', 'Chalking Murram Court...', 1.0);
  loadTracker.registerTask('distant_trees', 'Planting Perimeter Trees...', 1.5);
  loadTracker.registerTask('compound_bicycle', 'Setting Compound Props...', 1.0);
  loadTracker.registerTask('pine_forest', 'Planting Perimeter Grove...', 1.2);
  loadTracker.registerTask('kampala_extras', 'Populating Courtyard Life...', 1.2);
  loadTracker.registerTask('custom_slots', 'Loading Player Characters...', 2.0);
  loadTracker.registerTask('shader_compile', 'Warming Courtyard Lighting...', 1.0);

  const { isSoftwareGl, isCompactMobile, isLowSpec } = getRenderDeviceProfile();
  const width = Math.max(1, container.clientWidth);
  const height = Math.max(1, container.clientHeight);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isLowSpec,
    powerPreference: isCompactMobile ? 'default' : 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  let shadowsEnabledSetting = options.initialGraphics?.shadowsEnabled ?? !isLowSpec;
  let dustEnabledSetting = options.initialGraphics?.dustEnabled ?? !isCompactMobile;
  let dynamicWeatherEnabledSetting = options.initialGraphics?.dynamicWeather ?? true;
  let pixelRatioScaleSetting = options.initialGraphics?.pixelRatioScale ?? 1;
  let cameraShakeEnabledSetting = options.initialGraphics?.cameraShake ?? true;
  let preferredPlayCamera: CompoundCameraPreset =
    options.initialGraphics?.defaultCamera ?? 'play';

  let adaptiveDprCap = isCompactMobile ? 1.0 : 1.5;
  const computeTargetPixelRatio = (scale: number) =>
    isSoftwareGl
      ? Math.min(0.85, scale, adaptiveDprCap)
      : isCompactMobile
        ? Math.min(window.devicePixelRatio || 1, scale, adaptiveDprCap, 1.0)
        : Math.min(window.devicePixelRatio || 1, scale, adaptiveDprCap, 1.5);

  let appliedPixelRatio = computeTargetPixelRatio(pixelRatioScaleSetting);
  let lastRendererW = width;
  let lastRendererH = height;

  let applyGraphicsSettingsCalls = 0;
  let setPixelRatioCalls = 0;
  let setSizeCalls = 0;
  let shadowTraversalCalls = 0;

  renderer.toneMappingExposure = ATMOSPHERE_CONFIGS.midday.exposure;
  setPixelRatioCalls++;
  renderer.setPixelRatio(appliedPixelRatio);
  setSizeCalls++;
  renderer.setSize(lastRendererW, lastRendererH);
  renderer.shadowMap.enabled = !isLowSpec && shadowsEnabledSetting;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.outline = 'none';
  renderer.domElement.tabIndex = 0;
  container.appendChild(renderer.domElement);

  let contextLost = false;
  const onWebglContextLost = (event: Event) => {
    event.preventDefault();
    contextLost = true;
  };
  const onWebglContextRestored = () => {
    contextLost = false;
    renderer.shadowMap.needsUpdate = true;
  };
  renderer.domElement.addEventListener('webglcontextlost', onWebglContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', onWebglContextRestored, false);

  // Floating 3D-projected callout overlay layer (zero React state churn)
  const calloutHost = document.createElement('div');
  calloutHost.style.position = 'absolute';
  calloutHost.style.inset = '0';
  calloutHost.style.pointerEvents = 'none';
  calloutHost.style.overflow = 'hidden';
  calloutHost.style.zIndex = '5';
  container.appendChild(calloutHost);
  const calloutNodes = new Map<number, HTMLDivElement>();
  const speechNodes = new Map<ChildStyle, HTMLDivElement>();
  const _headWorldPos = new THREE.Vector3();
  const _eyeWorldPos = new THREE.Vector3();

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1400);
  camera.position.set(...CAMERA_PRESETS.lobby_home.pos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...CAMERA_PRESETS.lobby_home.lookAt);
  controls.enableDamping = !isLowSpec;
  controls.dampingFactor = 0.06;
  controls.maxPolarAngle = Math.PI * 0.485;
  controls.minDistance = 0.85;
  controls.maxDistance = 128;
  controls.update();

  // Studio + Equatorial Sky Environment Reflections (skip PMREM cubemap FBO on compact mobile to save GPU RAM & startup freeze)
  let envTex: THREE.Texture | null = null;
  if (!isCompactMobile) {
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.42;
    pmremGenerator.dispose();
  }

  // Physical Atmospheric Equatorial Sky (scaled cleanly past outer hills, with below-horizon mist blend)
  const sky = new Sky();
  sky.scale.setScalar(1100);
  scene.add(sky);

  const skyUniforms = sky.material.uniforms;
  skyUniforms['mieCoefficient'].value = 0.0042;
  skyUniforms['mieDirectionalG'].value = 0.84;
  const skyHorizonFogColor = new THREE.Color(ATMOSPHERE_CONFIGS.midday.fogColor);
  const skyCloudSunColor = new THREE.Color('#fff1d4');
  const skyCloudShadeColor = new THREE.Color('#d2c0b8');
  skyUniforms['uSkyHorizonFog'] = { value: skyHorizonFogColor };
  skyUniforms['uCloudTime'] = { value: 0 };
  skyUniforms['uCloudCover'] = { value: 1.0 };
  skyUniforms['uCloudSunDir'] = { value: new THREE.Vector3(0.4, 0.5, -0.7).normalize() };
  skyUniforms['uCloudSunColor'] = { value: skyCloudSunColor };
  skyUniforms['uCloudShadeColor'] = { value: skyCloudShadeColor };
  sky.material.onBeforeCompile = (shader) => {
    shader.uniforms.uSkyHorizonFog = skyUniforms['uSkyHorizonFog'];
    shader.uniforms.uCloudTime = skyUniforms['uCloudTime'];
    shader.uniforms.uCloudCover = skyUniforms['uCloudCover'];
    shader.uniforms.uCloudSunDir = skyUniforms['uCloudSunDir'];
    shader.uniforms.uCloudSunColor = skyUniforms['uCloudSunColor'];
    shader.uniforms.uCloudShadeColor = skyUniforms['uCloudShadeColor'];
    shader.fragmentShader =
      `uniform vec3 uSkyHorizonFog;\n` +
      `uniform float uCloudTime;\n` +
      `uniform float uCloudCover;\n` +
      `uniform vec3 uCloudSunDir;\n` +
      `uniform vec3 uCloudSunColor;\n` +
      `uniform vec3 uCloudShadeColor;\n` +
      `float _skyHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n` +
      `float _skyNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f); return mix(mix(_skyHash(i), _skyHash(i+vec2(1.0,0.0)), u.x), mix(_skyHash(i+vec2(0.0,1.0)), _skyHash(i+vec2(1.0,1.0)), u.x), u.y); }\n` +
      `float _skyFbm(vec2 p){ float v = 0.0; float a = 0.5; for(int i = 0; i < 3; i++){ v += a * _skyNoise(p); p = p * 2.07 + vec2(13.1, 7.7); a *= 0.5; } return v; }\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 _skyDir = normalize(vWorldPosition - cameraPosition);
        if (_skyDir.y > 0.01 && uCloudCover > 0.01) {
          vec2 _cUv = _skyDir.xz / (_skyDir.y + 0.19) * 0.85 + vec2(uCloudTime * 0.008, uCloudTime * 0.003);
          float _cShape = _skyFbm(_cUv * 1.15);
          float _cDetail = _skyNoise(_cUv * 3.1 + vec2(4.2, -2.7));
          float _cDensity = smoothstep(0.44, 0.74, _cShape * 0.74 + _cDetail * 0.26);
          float _cHorizonFade = smoothstep(0.02, 0.24, _skyDir.y);
          float _cSunDot = clamp(dot(_skyDir, normalize(uCloudSunDir)) * 0.5 + 0.5, 0.0, 1.0);
          float _cSunRim = pow(_cSunDot, 3.0) * 0.45 + smoothstep(0.35, 0.85, _cDetail) * 0.35;
          vec3 _cColor = mix(uCloudShadeColor, uCloudSunColor, clamp(0.45 + _cSunRim, 0.0, 1.0));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, _cColor, _cDensity * _cHorizonFade * 0.68 * uCloudCover);
        }
        float _belowHorizon = 1.0 - smoothstep(-0.045, 0.055, _skyDir.y);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uSkyHorizonFog, _belowHorizon);
        #include <dithering_fragment>
        `
      );
  };
  sky.material.customProgramCacheKey = () => 'sonko-sky-clouds-horizon-v3';

  const fog = new THREE.FogExp2(
    ATMOSPHERE_CONFIGS.midday.fogColor,
    ATMOSPHERE_CONFIGS.midday.fogDensity
  );
  scene.fog = fog;
  scene.background = fog.color;
  renderer.setClearColor(fog.color, 1);

  // 3-Point Natural African Daylight Rig (soft animated-film shadows)
  const sunLight = new THREE.DirectionalLight('#fff0d6', 3.3);
  sunLight.castShadow = !isLowSpec && shadowsEnabledSetting;
  const computeTargetShadowSize = (scale: number) =>
    isLowSpec ? 1024 : scale >= 1.5 ? 1536 : 1024;
  let appliedShadowSize = computeTargetShadowSize(pixelRatioScaleSetting);
  sunLight.shadow.mapSize.set(appliedShadowSize, appliedShadowSize);
  sunLight.shadow.camera.near = 2.5;
  sunLight.shadow.camera.far = 44;
  sunLight.shadow.camera.left = -12.5;
  sunLight.shadow.camera.right = 12.5;
  sunLight.shadow.camera.top = 12.5;
  sunLight.shadow.camera.bottom = -12.5;
  sunLight.shadow.camera.updateProjectionMatrix();
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.022;
  sunLight.shadow.radius = 2.4;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight('#8ebee8', '#934b30', 1.05);
  hemiLight.position.set(0, 20, 0);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight('#b7d2eb', 0.42);
  fillLight.position.set(-10, 6, -9);
  scene.add(fillLight);

  // Build Compound World Group (Exportable to GLB for Blender!)
  const maxAniso = isCompactMobile ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const textures = createCompoundTextures(maxAniso, isCompactMobile);

  const worldGroup = new THREE.Group();
  worldGroup.name = 'SonkoUgandanCompound';

  const terrainGroup = buildCompoundTerrain({
    courtyardAlbedo: textures.murramAlbedo,
    courtyardNormal: textures.murramNormal,
    courtyardRoughness: textures.murramRoughness,
    courtyardAO: textures.murramAO,
    grassAlbedo: textures.grassAlbedo,
    grassNormal: textures.grassNormal,
    grassRoughness: textures.grassRoughness,
  });
  worldGroup.add(terrainGroup);

  const archGroup = buildCompoundArchitecture(
    textures,
    maxAniso,
    !isLowSpec && shadowsEnabledSetting
  );
  worldGroup.add(archGroup);

  const vegetation = buildUgandanVegetation(textures, {
    isSoftwareGl: isLowSpec,
    shadowsEnabled: !isLowSpec && shadowsEnabledSetting,
    maxAnisotropy: maxAniso,
  });
  worldGroup.add(vegetation.group);

  const pineForest = buildPineForestSurroundings({
    isSoftwareGl: isLowSpec,
    shadowsEnabled: () => !isLowSpec && shadowsEnabledSetting,
    maxAnisotropy: maxAniso,
    textures,
  });
  worldGroup.add(pineForest.group);

  const compoundProps = buildCompoundProps({
    isSoftwareGl: isLowSpec,
    shadowsEnabled: () => !isLowSpec && shadowsEnabledSetting,
    maxAnisotropy: maxAniso,
  });
  worldGroup.add(compoundProps.group);

  const distantWorld = buildDistantWorldSurroundings({
    isSoftwareGl: isLowSpec,
    shadowsEnabled: () => !isLowSpec && shadowsEnabledSetting,
    maxAnisotropy: maxAniso,
    textures,
  });
  worldGroup.add(distantWorld.group);

  const murramRoads = buildMurramRoadSystem(textures, groundHeightAt);
  worldGroup.add(murramRoads.group);

  const worldEnvs = buildWorldEnvironments({
    textures,
    isSoftwareGl: isLowSpec,
    shadowsEnabled: () => !isLowSpec && shadowsEnabledSetting,
    maxAnisotropy: maxAniso,
    onKampalaToggle: (isKampala) => {
      archGroup.visible = isKampala;
      vegetation.group.visible = isKampala;
      pineForest.group.visible = isKampala;
      compoundProps.group.visible = isKampala;
      murramRoads.group.visible = isKampala;
    },
    onOuterHillsToggle: (showHills) => {
      const hills = terrainGroup.getObjectByName('SurroundingKampalaHills');
      if (hills) hills.visible = showHills;
    },
  });
  let currentWorldPlace: WorldPlaceId = options.initialCosmetics.previewPlace ?? 'kampala_compound';
  worldGroup.add(worldEnvs.group);

  // Live Interactive 3D Sonko Court + Stone + Aiming Arc + Puddles/Rain/Lanterns
  const court3D = new SonkoCourt3D(maxAniso, isLowSpec);
  court3D.setDynamicWeatherEnabled(dynamicWeatherEnabledSetting);
  worldGroup.add(court3D.group);

  // Isolated Traditional SONKO Ordinary Sandbox Driver (active ONLY in Village Compound dev sandbox)
  const traditionalSandbox = new TraditionalSandboxDriver({
    onDustBurst: (nx, ny, count, colorHex) => court3D.spawnBurst(nx, ny, count, colorHex),
  });

  let lastShadowPlace: WorldPlaceId | '' = '';
  let lastShadowHalfExtent = 12.5;
  const applyVenueShadowFrustum = (place: WorldPlaceId, targetX = 0, targetZ = 0) => {
    const half = place === 'kampala_compound' ? 12.5 : 13.0;
    const far = place === 'kampala_compound' ? 44 : 46;
    if (place !== lastShadowPlace || half !== lastShadowHalfExtent) {
      lastShadowPlace = place;
      lastShadowHalfExtent = half;
      sunLight.shadow.camera.left = -half;
      sunLight.shadow.camera.right = half;
      sunLight.shadow.camera.top = half;
      sunLight.shadow.camera.bottom = -half;
      sunLight.shadow.camera.near = 2.5;
      sunLight.shadow.camera.far = far;
      sunLight.shadow.camera.updateProjectionMatrix();
    }
    // Snap shadow target to texel grid to prevent shadow swimming during walking roam
    const texelSize = (half * 2) / appliedShadowSize;
    const sx = Math.round(targetX / texelSize) * texelSize;
    const sz = Math.round(targetZ / texelSize) * texelSize;
    if (sunLight.target.position.x !== sx || sunLight.target.position.z !== sz) {
      sunLight.target.position.set(sx, 0, sz);
      sunLight.target.updateMatrixWorld();
      sunLight.position.copy(sunLight.target.position).addScaledVector(_sunVec, 24);
    }
  };

  // Pure GLB Character Rig & Kinematics Controller (Zero Procedural Dummies!)
  const glbChars = new GLBCharacterController(textures, isLowSpec, isCompactMobile);
  worldGroup.add(glbChars.group);

  const syncPlaceVisuals = (place: WorldPlaceId) => {
    const t0 = performance.now();
    const prevPlace = currentWorldPlace;
    setActiveTerrainPlace(place);
    worldEnvs.setPlace(place);
    distantWorld.setPlace(place);
    applyWorldTerrainTheme(terrainGroup, place, maxAniso);
    court3D.setWorldPlace(place);
    glbChars.setActiveWorldPlace(place);
    applyVenueShadowFrustum(place, 0, 0);
    perfStore.recordSceneTransition(prevPlace, place, performance.now() - t0);
  };
  syncPlaceVisuals(currentWorldPlace);

  const verandaTexPromise =
    (archGroup.userData.__verandaReadyPromise as Promise<void> | undefined) ?? Promise.resolve();
  const initialAssetPromises: Promise<unknown>[] = [
    loadTracker.trackPromise(
      'builtin_cast',
      'Welcoming Village Friends...',
      glbChars.builtInReadyPromise,
      2.0
    ),
    loadTracker.trackPromise('veranda_tex', 'Painting Courtyard Surfaces...', verandaTexPromise, 1.2),
    loadTracker.trackPromise('court_tex', 'Chalking Murram Court...', court3D.padTexReady, 1.0),
    loadTracker.trackPromise(
      'distant_trees',
      'Planting Perimeter Trees...',
      distantWorld.readyPromise,
      1.5
    ),
    loadTracker.trackPromise(
      'compound_bicycle',
      'Setting Compound Props...',
      compoundProps.readyPromise,
      1.4
    ),
    loadTracker.trackPromise(
      'pine_forest',
      'Streaming Surrounding Forest...',
      pineForest.readyPromise,
      3.5
    ),
    loadTracker.trackPromise(
      'kampala_extras',
      'Populating Courtyard Life...',
      worldEnvs.readyPromise,
      2.2
    ),
  ];

  scene.add(worldGroup);

  // Warm sun-lit courtyard dust motes floating lazily in the afternoon breeze (zero per-frame GPU buffer upload)
  const moteCount = isLowSpec ? 24 : 72;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    const mx = Math.sin(i * 19.3) * 0.5 * 14;
    const mz = Math.cos(i * 23.7) * 0.5 * 14;
    motePos[i * 3] = mx;
    motePos[i * 3 + 1] = groundHeightAt(mx, mz) + 0.35 + ((i * 7) % 19) * 0.16;
    motePos[i * 3 + 2] = mz;
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    color: '#ffe5bd',
    size: 0.032,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const dustMotes = new THREE.Points(moteGeo, moteMat);
  dustMotes.name = 'CourtyardDustMotes';
  scene.add(dustMotes);

  // Soft wind-driven mist wisps synced with Dynamic Weather fog & tree breeze
  const mistCount = isLowSpec ? 24 : 72;
  const mistGeo = new THREE.BufferGeometry();
  const mistPos = new Float32Array(mistCount * 3);
  const mistBaseY = new Float32Array(mistCount);
  const mistSpeedFactor = new Float32Array(mistCount);
  for (let i = 0; i < mistCount; i++) {
    const mx = ((i * 73) % 26) - 13 + Math.sin(i * 5.7) * 0.7;
    const mz = ((i * 41) % 26) - 13 + Math.cos(i * 4.3) * 0.7;
    const my = groundHeightAt(mx, mz) + 0.35 + (i % 9) * 0.26;
    mistPos[i * 3] = mx;
    mistPos[i * 3 + 1] = my;
    mistPos[i * 3 + 2] = mz;
    mistBaseY[i] = my;
    mistSpeedFactor[i] = 0.72 + (i % 7) * 0.09;
  }
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));

  const mistCanvas = document.createElement('canvas');
  mistCanvas.width = 64;
  mistCanvas.height = 64;
  const mistCtx = mistCanvas.getContext('2d');
  if (mistCtx) {
    const grad = mistCtx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, 'rgba(235, 244, 250, 0.85)');
    grad.addColorStop(0.5, 'rgba(220, 232, 242, 0.35)');
    grad.addColorStop(1, 'rgba(210, 224, 236, 0)');
    mistCtx.fillStyle = grad;
    mistCtx.fillRect(0, 0, 64, 64);
  }
  const mistSpriteTex = new THREE.CanvasTexture(mistCanvas);
  const mistMat = new THREE.PointsMaterial({
    map: mistSpriteTex,
    color: '#d9e5ee',
    size: 2.35,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const mistWisps = new THREE.Points(mistGeo, mistMat);
  mistWisps.name = 'CourtyardMistWisps';
  mistWisps.visible = false;
  mistWisps.frustumCulled = false;
  scene.add(mistWisps);

  // Full SONKO Game Engine
  const engine = new Sonko3DGameEngine(
    options.initialCosmetics,
    court3D,
    options.onHudChange,
    options.onMatchComplete
  );

  // Track saved Studio slot appearances & Player 0 customizer color state
  const slotSavedAppearances = new Map<ModelSlotId, CharacterAppearance>();
  if (options.allowLocalCreatorOverrides) {
    const builtInAppearances = readBuiltInAppearances();
    for (const spec of CHARACTER_SLOTS) {
      const app = builtInAppearances[spec.id];
      if (app) slotSavedAppearances.set(spec.id, app);
    }
  }

  let player0CustomColors: CustomGLBColors | undefined =
    options.initialCosmetics.avatar.primaryColor !== OUTFIT_CATALOG[0].primaryColor ||
    options.initialCosmetics.avatar.accentColor !== OUTFIT_CATALOG[0].accentColor
      ? {
          primaryColor: options.initialCosmetics.avatar.primaryColor,
          accentColor: options.initialCosmetics.avatar.accentColor,
        }
      : undefined;
  let lastAppliedAvatarPrimary = options.initialCosmetics.avatar.primaryColor;
  let lastAppliedAvatarAccent = options.initialCosmetics.avatar.accentColor;

  if (player0CustomColors) {
    glbChars.updateAppearance(
      'kato',
      slotSavedAppearances.get('kato') ?? {
        skinTone: 'original',
        outfitStyle: 'original',
        shoeStyle: 'original',
      },
      player0CustomColors
    );
  }

  glbChars.updateHandStoneSpec(getStoneSpec(options.initialCosmetics.equippedStone));

  // Atmosphere, Daylight & Dynamic Weather state
  let daylightOverride: DaylightPreset = options.initialCosmetics.previewPeriod ?? 'auto';
  let weatherMode: WeatherMode = options.initialCosmetics.weatherMode ?? 'auto';
  let lastAtmosphereKey: AtmosphereKey | '' = '';
  const initialWeatherSpec = WEATHER_SPECS[engine.getWeatherCondition()] ?? WEATHER_SPECS.clear;
  let smoothedWetness = dynamicWeatherEnabledSetting ? initialWeatherSpec.wetness : 0;
  let smoothedWindStrength = dynamicWeatherEnabledSetting ? initialWeatherSpec.windStrength : 0.04;
  let smoothedMistIntensity = dynamicWeatherEnabledSetting ? initialWeatherSpec.mistIntensity : 0;
  let smoothedRainIntensity = dynamicWeatherEnabledSetting ? initialWeatherSpec.rainIntensity : 0;
  let smoothedSkyDimming = dynamicWeatherEnabledSetting ? initialWeatherSpec.skyDimming : 0;
  let smoothedWindDirX = 0.84;
  let smoothedWindDirZ = 0.54;
  let accumulatedWindTime = 0;

  let syncVenueAtmosphereCalls = 0;
  let applyAtmosphereCalls = 0;
  let lastAppliedAtmoKey: AtmosphereKey | '' = '';
  let lastAtmoDim = Number.NaN;
  let lastAtmoMist = Number.NaN;
  let lastAtmoRain = Number.NaN;
  let lastAtmoDust = dustEnabledSetting;
  let lastAtmoGust = Number.NaN;
  let lastBaseFogDensity = 0;

  const dampTo = (cur: number, target: number, lambda: number, dt: number) => {
    if (Math.abs(cur - target) <= 1e-4) return target;
    const next = THREE.MathUtils.damp(cur, target, lambda, dt);
    return Math.abs(next - target) <= 1e-4 ? target : next;
  };

  const applyAtmosphere = (key: AtmosphereKey) => {
    const cfg = ATMOSPHERE_CONFIGS[key];
    const dim = smoothedSkyDimming;
    const mist = smoothedMistIntensity;
    const rain = smoothedRainIntensity;
    const hasPrecipitation = mist > 1e-4 || rain > 1e-4;
    const gust = hasPrecipitation ? SHARED_TREE_WIND_STATE.liveGust : 0.5;

    const keyChanged = key !== lastAppliedAtmoKey;
    const coreChanged =
      keyChanged ||
      dim !== lastAtmoDim ||
      mist !== lastAtmoMist ||
      rain !== lastAtmoRain ||
      dustEnabledSetting !== lastAtmoDust;

    if (!coreChanged) {
      if (hasPrecipitation && gust !== lastAtmoGust) {
        lastAtmoGust = gust;
        const gustHazePulse =
          1.0 + (gust - 0.5) * 0.14 * Math.max(mist, rain);
        fog.density = lastBaseFogDensity * gustHazePulse;
      }
      return;
    }

    applyAtmosphereCalls++;
    lastAppliedAtmoKey = key;
    lastAtmoDim = dim;
    lastAtmoMist = mist;
    lastAtmoRain = rain;
    lastAtmoDust = dustEnabledSetting;
    lastAtmoGust = gust;

    const effectiveDim =
      key === 'overcast' ? dim * 0.25 : key === 'night' ? dim * 0.25 : dim;

    if (keyChanged) {
      lastAtmosphereKey = key;
      const phi = THREE.MathUtils.degToRad(90 - cfg.elevationDeg);
      const theta = THREE.MathUtils.degToRad(cfg.azimuthDeg);
      _sunVec.setFromSphericalCoords(1, phi, theta);
      skyUniforms['sunPosition'].value.copy(_sunVec);
      skyUniforms['uCloudSunDir'].value.copy(_sunVec);
      sunLight.position.copy(sunLight.target.position).addScaledVector(_sunVec, 24);
    }

    skyUniforms['uCloudCover'].value =
      key === 'night' ? 0.0 : key === 'overcast' ? 0.45 * (1 - dim * 0.4) : Math.max(0.25, 1.0 - dim * 0.55);
    if (key === 'golden') {
      skyCloudSunColor.set('#ffd9a0');
      skyCloudShadeColor.set('#c49888');
    } else if (key === 'afternoon' || key === 'morning') {
      skyCloudSunColor.set('#fff0d2');
      skyCloudShadeColor.set('#d5beb2');
    } else if (key === 'lakeside') {
      skyCloudSunColor.set('#fffaf0');
      skyCloudShadeColor.set('#c8d9e8');
    } else {
      skyCloudSunColor.set('#fff3db');
      skyCloudShadeColor.set('#d2c5bd');
    }

    skyUniforms['turbidity'].value = THREE.MathUtils.lerp(
      cfg.turbidity,
      Math.max(cfg.turbidity, 9.2),
      dim * 0.85
    );
    skyUniforms['rayleigh'].value = THREE.MathUtils.lerp(cfg.rayleigh, 0.55, dim * 0.78);

    sunLight.color.set(cfg.sunColor).lerp(_weatherSunTarget, dim * 0.45);
    sunLight.intensity = cfg.sunIntensity * (1 - effectiveDim * 0.52);

    hemiLight.color.set(cfg.skyColor);
    hemiLight.groundColor.set(cfg.groundBounce);
    hemiLight.intensity = cfg.hemiIntensity * (1 + dim * 0.12) * (isCompactMobile ? 1.18 : 1);

    fillLight.color.set(cfg.fillColor);
    fillLight.intensity = cfg.fillIntensity * (1 + dim * 0.24) * (isCompactMobile ? 1.15 : 1);

    fog.color
      .set(cfg.fogColor)
      .lerp(_weatherFogTarget, Math.min(0.78, dim * 0.48 + mist * 0.36 + rain * 0.18));
    skyHorizonFogColor.copy(fog.color);
    scene.background = fog.color;
    renderer.setClearColor(fog.color, 1);
    const mistSurge = 1.0 + mist * 1.15 + rain * 0.45 + dim * 0.18;
    lastBaseFogDensity = cfg.fogDensity * mistSurge;
    const gustHazePulse =
      1.0 + (gust - 0.5) * 0.14 * Math.max(mist, rain);
    fog.density = lastBaseFogDensity * gustHazePulse;

    renderer.toneMappingExposure = cfg.exposure * (1 - effectiveDim * 0.08);
    scene.environmentIntensity = cfg.envIntensity * (1 - effectiveDim * 0.18);

    dustMotes.visible =
      dustEnabledSetting &&
      key !== 'overcast' &&
      key !== 'night' &&
      rain < 0.1 &&
      mist < 0.45;
  };

  let lastSyncVenue: CourtVenueId | '' = '';
  let lastSyncPlace: WorldPlaceId | '' = '';
  let lastSyncIsLobby: boolean | null = null;
  let lastSyncDaylight: DaylightPreset | '' = '';
  let lastSyncForcedNight = false;

  const resolveAtmosphereKey = (): AtmosphereKey => {
    const venue = engine.getActiveVenue();
    const isNdere = currentWorldPlace === 'ndere_festival';
    const isEntebbe = venue === 'entebbe_sand' || currentWorldPlace === 'entebbe_lakeside';
    const isSchoolyard = currentWorldPlace === 'primary_schoolyard';
    const isLobby = engine.getScreen() === 'TITLE_MENU';
    const forcedNight = engine.isNightForced();
    lastSyncVenue = venue;
    lastSyncPlace = currentWorldPlace;
    lastSyncIsLobby = isLobby;
    lastSyncDaylight = daylightOverride;
    lastSyncForcedNight = forcedNight;
    if (forcedNight) {
      return 'night';
    }
    return daylightOverride === 'auto'
      ? isNdere
        ? 'night'
        : isEntebbe
          ? 'lakeside'
          : isLobby && (venue === 'kampala_murram' || isSchoolyard)
            ? 'afternoon'
            : isSchoolyard
              ? 'morning'
              : venueToAtmosphere(venue)
      : daylightOverride;
  };

  const syncVenueAtmosphere = () => {
    syncVenueAtmosphereCalls++;
    applyAtmosphere(resolveAtmosphereKey());
  };

  const applyGraphicsSettings = (next: GraphicsSettingsPayload) => {
    const nextDynamicWeather =
      typeof next.dynamicWeather === 'boolean'
        ? next.dynamicWeather
        : dynamicWeatherEnabledSetting;
    const nextDefaultCamera = next.defaultCamera ?? preferredPlayCamera;

    const shadowsChanged = next.shadowsEnabled !== shadowsEnabledSetting;
    const dustChanged = next.dustEnabled !== dustEnabledSetting;
    const dynamicWeatherChanged = nextDynamicWeather !== dynamicWeatherEnabledSetting;
    const pixelRatioScaleChanged = next.pixelRatioScale !== pixelRatioScaleSetting;
    const cameraShakeChanged = next.cameraShake !== cameraShakeEnabledSetting;
    const defaultCameraChanged = nextDefaultCamera !== preferredPlayCamera;

    if (
      !shadowsChanged &&
      !dustChanged &&
      !dynamicWeatherChanged &&
      !pixelRatioScaleChanged &&
      !cameraShakeChanged &&
      !defaultCameraChanged
    ) {
      return;
    }

    const tPreset0 = performance.now();
    applyGraphicsSettingsCalls++;
    shadowsEnabledSetting = next.shadowsEnabled;
    dustEnabledSetting = next.dustEnabled;
    dynamicWeatherEnabledSetting = nextDynamicWeather;
    pixelRatioScaleSetting = next.pixelRatioScale;
    cameraShakeEnabledSetting = next.cameraShake;
    preferredPlayCamera = nextDefaultCamera;

    if (dynamicWeatherChanged) {
      court3D.setDynamicWeatherEnabled(dynamicWeatherEnabledSetting);
    }

    if (shadowsChanged) {
      const shActive = !isLowSpec && shadowsEnabledSetting;
      renderer.shadowMap.enabled = shActive;
      sunLight.castShadow = shActive;
      shadowTraversalCalls++;
      setCompoundArchitectureShadows(archGroup, shActive);
      vegetation.setShadowsEnabled(shActive);
      pineForest.setShadowsEnabled(shActive);
      compoundProps.setShadowsEnabled(shActive);
      distantWorld.setShadowsEnabled(shActive);
      worldEnvs.setShadowsEnabled(shActive);
      renderer.shadowMap.needsUpdate = true;
    }

    if (pixelRatioScaleChanged) {
      adaptiveDprCap = isCompactMobile ? 1.0 : 1.5;
      const nextShadowSize = computeTargetShadowSize(pixelRatioScaleSetting);
      if (nextShadowSize !== appliedShadowSize) {
        appliedShadowSize = nextShadowSize;
        sunLight.shadow.mapSize.set(appliedShadowSize, appliedShadowSize);
        if (sunLight.shadow.map) {
          sunLight.shadow.map.dispose();
          sunLight.shadow.map = null;
        }
        renderer.shadowMap.needsUpdate = true;
      }
    }

    const nextPixelRatio = computeTargetPixelRatio(pixelRatioScaleSetting);
    if (nextPixelRatio !== appliedPixelRatio) {
      appliedPixelRatio = nextPixelRatio;
      setPixelRatioCalls++;
      renderer.setPixelRatio(appliedPixelRatio);
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      lastRendererW = w;
      lastRendererH = h;
      setSizeCalls++;
      renderer.setSize(w, h);
    }

    if (dustChanged || dynamicWeatherChanged) {
      syncVenueAtmosphere();
    }
    perfStore.recordGraphicsPresetChange({
      shadowsEnabled: shadowsEnabledSetting,
      dustEnabled: dustEnabledSetting,
      dynamicWeather: dynamicWeatherEnabledSetting,
      pixelRatioScale: pixelRatioScaleSetting,
      durationMs: performance.now() - tPreset0,
      timestampMs: +performance.now().toFixed(1),
    });
  };

  syncVenueAtmosphere();
  applyTerrainWeatherWetness(terrainGroup, smoothedWetness);

  // Camera Preset, Interactive Gameplay Tracking & Dual Walk/Drone Open-World State
  let activePreset: CompoundCameraPreset = 'lobby_home';
  let currentLobbyPreview: LobbyPreviewState | undefined = options.initialCosmetics.lobbyPreview;
  let transitioningCamera = false;
  let userManualOrbit = false;
  let openWorldRoam = false;
  let roamMode: RoamNavMode = 'walk';
  const walkPos = { x: 5.8, z: 3.85 };
  let walkYaw = Math.PI * 0.5;
  let walkIsMoving = false;
  let roamPadFwd = 0;
  let roamPadRight = 0;
  let roamPadVert = 0;
  let prevScreen = engine.getScreen();
  let prevPhase = engine.getPhase();
  let prevSandboxRunning = false;
  let desiredFov = 45;
  let fovLambda = 3.2;
  let stoneReturnTimer = 0;
  const STONE_RETURN_DURATION = 1.5;
  let lastStoneCamX = 0.28;
  let lastStoneCamY = 1.15;
  let lastStoneCamZ = 1.85;
  let lastStoneLookX = 0.25;
  let lastStoneLookZ = 0.1;

  // Solid architectural & homestead circle colliders for Walk Avatar mode (slatted gate z=[2.6, 5.1] stays open!)
  const WALK_SOLID_BOXES = [
    { minX: -9.9, maxX: -4.1, minZ: -6.5, maxZ: 2.4 }, // Main house & veranda
    { minX: -10.5, maxX: -6.8, minZ: -8.3, maxZ: -5.4 }, // Attached kitchen & store wing
    { minX: -5.25, maxX: -3.9, minZ: 2.1, maxZ: 3.45 }, // Rainwater tank & masonry stand
    { minX: -7.0, maxX: 7.75, minZ: -8.85, maxZ: -8.35 }, // North brick wall
    { minX: 7.38, maxX: 7.82, minZ: -8.7, maxZ: 2.6 }, // East wall north of gate
    { minX: 7.38, maxX: 7.82, minZ: 5.1, maxZ: 9.9 }, // East wall south of gate
    { minX: -7.05, maxX: 0.35, minZ: 8.75, maxZ: 9.15 }, // South-west rustic wood garden fence
  ];

  const resolveWalkCollisions = (px: number, pz: number): [number, number] => {
    let x = px;
    let z = pz;
    const playerR = 0.42;

    if (currentWorldPlace === 'kampala_compound') {
      for (const b of WALK_SOLID_BOXES) {
        const cx = THREE.MathUtils.clamp(x, b.minX, b.maxX);
        const cz = THREE.MathUtils.clamp(z, b.minZ, b.maxZ);
        const dx = x - cx;
        const dz = z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < playerR * playerR) {
          const d = Math.sqrt(dSq);
          if (d > 1e-4) {
            const push = playerR - d;
            x += (dx / d) * push;
            z += (dz / d) * push;
          } else {
            // Inside box center: push toward nearest edge
            const dL = Math.abs(x - b.minX);
            const dR = Math.abs(b.maxX - x);
            const dT = Math.abs(z - b.minZ);
            const dB = Math.abs(b.maxZ - z);
            const m = Math.min(dL, dR, dT, dB);
            if (m === dR) x = b.maxX + playerR;
            else if (m === dL) x = b.minX - playerR;
            else if (m === dB) z = b.maxZ + playerR;
            else z = b.minZ - playerR;
          }
        }
      }

      // Mango trunk
      {
        const dx = x - -5.4;
        const dz = z - 4.4;
        const minR = 0.65 + playerR;
        const dSq = dx * dx + dz * dz;
        if (dSq < minR * minR && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          x = -5.4 + (dx / d) * minR;
          z = 4.4 + (dz / d) * minR;
        }
      }

      // Visited neighboring homestead cottages
      for (const h of NEIGHBORHOOD_COMPOUNDS) {
        const dx = x - h.x;
        const dz = z - h.z;
        const minR = 2.75 + playerR;
        const dSq = dx * dx + dz * dz;
        if (dSq < minR * minR && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          x = h.x + (dx / d) * minR;
          z = h.z + (dz / d) * minR;
        }
      }
    }

    const maxWalkR = 118;
    const distSq = x * x + z * z;
    if (distSq > maxWalkR * maxWalkR) {
      const inv = maxWalkR / Math.sqrt(distSq);
      x *= inv;
      z *= inv;
    }
    return [x, z];
  };

  controls.addEventListener('start', () => {
    transitioningCamera = false;
    userManualOrbit = true;
  });

  const placeThirdPersonCamOnWalkPos = (instant: boolean) => {
    const gy = activeGroundHeightAt(walkPos.x, walkPos.z);
    const backX = -Math.sin(walkYaw);
    const backZ = -Math.cos(walkYaw);
    _desiredTarget.set(walkPos.x, gy + 1.15, walkPos.z);
    _desiredCamPos.set(walkPos.x + backX * 4.8, gy + 2.45, walkPos.z + backZ * 4.8);
    if (instant) {
      camera.position.copy(_desiredCamPos);
      controls.target.copy(_desiredTarget);
      transitioningCamera = false;
    } else {
      transitioningCamera = true;
    }
  };

  const _lobbyDynPos = new THREE.Vector3();
  const _lobbyDynLook = new THREE.Vector3();
  const computeLobbyDynamicCam = (preset: 'lobby_play' | 'lobby_compete'): number => {
    const lp = currentLobbyPreview;
    if (preset === 'lobby_play') {
      if (lp?.playSubView === 'PREP') {
        _lobbyDynPos.set(0.65, 2.52, 5.65);
        _lobbyDynLook.set(0.25, 0.25, 0.45);
        return 44;
      }
      switch (lp?.playExperienceId) {
        case 'solo_practice':
          _lobbyDynPos.set(1.45, 1.48, 5.35);
          _lobbyDynLook.set(0.25, 0.72, 1.55);
          return 43;
        case 'team_2v2':
          _lobbyDynPos.set(2.85, 1.88, 6.45);
          _lobbyDynLook.set(0.35, 0.74, 1.45);
          return 46;
        case 'uganda_tour':
        case 'kisenda':
          _lobbyDynPos.set(3.15, 2.08, 6.65);
          _lobbyDynLook.set(0.35, 0.78, 0.85);
          return 46;
        case 'online_1v1':
          _lobbyDynPos.set(2.05, 1.62, 5.85);
          _lobbyDynLook.set(0.45, 0.70, 1.45);
          return 45;
        case 'local_multi':
          _lobbyDynPos.set(2.35, 1.72, 5.95);
          _lobbyDynLook.set(0.35, 0.72, 1.55);
          return 45;
        case 'quick_match':
        default:
          _lobbyDynPos.set(...CAMERA_PRESETS.lobby_play.pos);
          _lobbyDynLook.set(...CAMERA_PRESETS.lobby_play.lookAt);
          return 45;
      }
    }
    if (lp?.competeViewState === 'ARENA') {
      _lobbyDynPos.set(2.45, 1.62, 5.65);
      _lobbyDynLook.set(0.42, 0.75, 1.65);
      return 45;
    }
    if (lp?.competeViewState === 'CHALLENGES' || lp?.competeViewState === 'LEADERBOARDS') {
      _lobbyDynPos.set(2.85, 1.72, 6.15);
      _lobbyDynLook.set(0.45, 0.72, 1.25);
      return 45;
    }
    _lobbyDynPos.set(...CAMERA_PRESETS.lobby_compete.pos);
    _lobbyDynLook.set(...CAMERA_PRESETS.lobby_compete.lookAt);
    return 45;
  };

  const setCameraPreset = (preset: CompoundCameraPreset) => {
    activePreset = preset;
    userManualOrbit = false;

    if (openWorldRoam && roamMode === 'walk') {
      if (preset === 'gate_path') {
        walkPos.x = 5.8;
        walkPos.z = 3.85;
        walkYaw = Math.PI * 0.5;
        placeThirdPersonCamOnWalkPos(false);
        return;
      }
      if (preset === 'east_clearing') {
        walkPos.x = 16.5;
        walkPos.z = 4.9;
        walkYaw = Math.PI * 0.45;
        placeThirdPersonCamOnWalkPos(false);
        return;
      }
      if (preset === 'east_neighbor') {
        walkPos.x = 33.4;
        walkPos.z = 9.5;
        walkYaw = Math.PI * 0.42;
        placeThirdPersonCamOnWalkPos(false);
        return;
      }
      if (preset === 'courtyard') {
        walkPos.x = 2.4;
        walkPos.z = 3.1;
        walkYaw = -Math.PI * 0.45;
        placeThirdPersonCamOnWalkPos(false);
        return;
      }
    }

    if (preset === 'lobby_play' || preset === 'lobby_compete') {
      computeLobbyDynamicCam(preset);
      _desiredCamPos.copy(_lobbyDynPos);
      _desiredTarget.copy(_lobbyDynLook);
      transitioningCamera = true;
      return;
    }

    const wp = CAMERA_PRESETS[preset];
    _desiredCamPos.set(...wp.pos);
    _desiredTarget.set(...wp.lookAt);
    transitioningCamera = true;
  };

  const setRoamMode = (mode: RoamNavMode) => {
    if (roamMode === mode) return;
    roamMode = mode;
    walkIsMoving = false;
    roamPadFwd = 0;
    roamPadRight = 0;
    roamPadVert = 0;

    if (openWorldRoam) {
      if (mode === 'walk') {
        const [rx, rz] = resolveWalkCollisions(controls.target.x, controls.target.z);
        walkPos.x = rx;
        walkPos.z = rz;
        placeThirdPersonCamOnWalkPos(false);
      } else {
        // Lift into smooth drone cruise elevation above current view target
        const gy = activeGroundHeightAt(controls.target.x, controls.target.z);
        _desiredTarget.set(controls.target.x, gy + 2.2, controls.target.z);
        _desiredCamPos.set(
          camera.position.x,
          Math.max(camera.position.y, gy + 11.5),
          camera.position.z
        );
        transitioningCamera = true;
      }
    }
  };

  const setOpenWorldRoam = (enabled: boolean) => {
    openWorldRoam = enabled;
    walkIsMoving = false;
    roamPadFwd = 0;
    roamPadRight = 0;
    roamPadVert = 0;
    if (enabled) {
      userManualOrbit = true;
      transitioningCamera = false;
      if (roamMode === 'walk') {
        const [rx, rz] = resolveWalkCollisions(walkPos.x, walkPos.z);
        walkPos.x = rx;
        walkPos.z = rz;
        placeThirdPersonCamOnWalkPos(false);
      }
      renderer.domElement.focus({ preventScroll: true });
    } else if (engine.getScreen() === 'PLAYING') {
      setCameraPreset(preferredPlayCamera);
    }
  };

  const setRoamPadVector = (fwd: number, right: number, vert = 0) => {
    roamPadFwd = THREE.MathUtils.clamp(fwd, -1, 1);
    roamPadRight = THREE.MathUtils.clamp(right, -1, 1);
    roamPadVert = THREE.MathUtils.clamp(vert, -1, 1);
    if (fwd !== 0 || right !== 0 || vert !== 0) {
      transitioningCamera = false;
      userManualOrbit = true;
    }
  };

  const setDaylight = (preset: DaylightPreset) => {
    daylightOverride = preset;
    engine.setWeatherConfig(preset, weatherMode, false);
    syncVenueAtmosphere();
  };

  const setWeatherMode = (mode: WeatherMode, rerollRandom = false) => {
    weatherMode = mode;
    engine.setWeatherConfig(daylightOverride, mode, rerollRandom);
    syncVenueAtmosphere();
  };

  // Interactive Pointer & Keyboard Wiring for Gameplay
  const getCourtNormFromPointer = (clientX: number, clientY: number) => {
    const rect = renderer.domElement.getBoundingClientRect();
    _ndc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    _raycaster.setFromCamera(_ndc, camera);
    const hit = _raycaster.ray.intersectPlane(_groundPlane, _hitPoint);
    if (!hit) return null;
    return worldToCourtNormalized(hit.x, hit.z);
  };

  let sandboxDownX = 0;
  let sandboxDownY = 0;
  let sandboxPointerPending = false;
  let sandboxChargingPointer = false;

  const isTraditionalSandboxInteractive = () =>
    traditionalSandbox.isActive() &&
    engine.getScreen() === 'TITLE_MENU' &&
    !openWorldRoam;

  const onPointerMove = (e: PointerEvent) => {
    if (openWorldRoam) return;
    if (isTraditionalSandboxInteractive()) {
      const norm = getCourtNormFromPointer(e.clientX, e.clientY);
      if (norm) {
        traditionalSandbox.handleCourtPointerMove(norm.nx, norm.ny);
      }
      return;
    }
    if (engine.isLocalInputLocked()) return;
    const norm = getCourtNormFromPointer(e.clientX, e.clientY);
    if (norm) {
      engine.handleCourtPointerMove(norm.nx, norm.ny);
    }
  };

  const onPointerDown = (e: PointerEvent) => {
    renderer.domElement.focus({ preventScroll: true });
    if (isTraditionalSandboxInteractive() && e.button === 0) {
      if (traditionalSandbox.isInChargeableTossPhase()) {
        const norm = getCourtNormFromPointer(e.clientX, e.clientY);
        if (norm) {
          traditionalSandbox.handleCourtPointerMove(norm.nx, norm.ny);
        }
        sandboxChargingPointer = true;
        sandboxPointerPending = false;
        traditionalSandbox.startTossCharge();
        return;
      }
      sandboxDownX = e.clientX;
      sandboxDownY = e.clientY;
      sandboxPointerPending = true;
      return;
    }
    if (openWorldRoam || e.button !== 0 || engine.isLocalInputLocked()) return;
    const norm = getCourtNormFromPointer(e.clientX, e.clientY);
    if (norm) {
      engine.handleCourtPointerDown(norm.nx, norm.ny);
    } else {
      engine.handleCourtPointerDown(0.5, 0.5);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (sandboxChargingPointer) {
      sandboxChargingPointer = false;
      traditionalSandbox.releaseTossCharge();
      return;
    }
    if (sandboxPointerPending) {
      sandboxPointerPending = false;
      const moveDist = Math.hypot(e.clientX - sandboxDownX, e.clientY - sandboxDownY);
      if (moveDist < 7 && isTraditionalSandboxInteractive()) {
        const norm = getCourtNormFromPointer(e.clientX, e.clientY);
        if (norm) {
          traditionalSandbox.handleCourtPointerClick(norm.nx, norm.ny);
        }
      }
      return;
    }
    engine.handleCourtPointerUp();
  };

  const pressedNavKeys = new Set<string>();
  const NAV_KEYS = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'KeyQ',
    'KeyE',
    'ShiftLeft',
    'ShiftRight',
  ]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (
      e.target instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLSelectElement
    ) {
      return;
    }
    if (isTraditionalSandboxInteractive()) {
      if (traditionalSandbox.handleKeyDown(e)) {
        return;
      }
      return;
    }
    if ((openWorldRoam || engine.getScreen() !== 'PLAYING') && NAV_KEYS.has(e.code)) {
      pressedNavKeys.add(e.code);
      transitioningCamera = false;
      userManualOrbit = true;
      if (e.code.startsWith('Arrow')) {
        e.preventDefault();
      }
      return;
    }
    engine.handleKeyDown(e);
  };

  const onKeyUp = (e: KeyboardEvent) => {
    pressedNavKeys.delete(e.code);
    if (traditionalSandbox.isActive()) {
      traditionalSandbox.handleKeyUp(e);
    }
    engine.handleKeyUp(e);
  };

  const onWindowBlur = () => {
    pressedNavKeys.clear();
    traditionalSandbox.handleWindowBlur();
    engine.handleWindowBlur();
  };

  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);

  // Resize Handler
  const handleResize = () => {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    const nextPixelRatio = computeTargetPixelRatio(pixelRatioScaleSetting);
    const dprChanged = nextPixelRatio !== appliedPixelRatio;
    const sizeChanged = w !== lastRendererW || h !== lastRendererH;
    if (!dprChanged && !sizeChanged) return;

    if (dprChanged) {
      appliedPixelRatio = nextPixelRatio;
      setPixelRatioCalls++;
      renderer.setPixelRatio(appliedPixelRatio);
    }
    if (sizeChanged) {
      lastRendererW = w;
      lastRendererH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      setSizeCalls++;
      renderer.setSize(w, h);
    }
  };
  const resizeObserver = new ResizeObserver(handleResize);
  resizeObserver.observe(container);

  // Frame-rate independent loop with adaptive GPU pacing (30-60 FPS normalized)
  let disposed = false;
  let frameId = 0;
  let lastTime = performance.now();
  let lastFrameTimePacing = lastTime;
  const startTime = lastTime;
  let avgRafDeltaMs = 16.67;
  let highLoadStreak = 0;
  let lowLoadStreak = 0;
  let renderSeq = 0;
  const _aliveCalloutIds = new Set<number>();

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      frameId = requestAnimationFrame(cb);
      return;
    }
    gl.flush();
    const poll = () => {
      if (disposed) {
        gl.deleteSync(sync);
        return;
      }
      const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 2);
      } else {
        gl.deleteSync(sync);
        frameId = requestAnimationFrame(cb);
      }
    };
    frameId = requestAnimationFrame(poll);
  };

  const syncCalloutOverlay = (viewW: number, viewH: number) => {
    const active = engine.getActiveCallouts();
    const showSubtitles =
      sonkoVoice.areSubtitlesEnabled() && sonkoVoice.getSubtitleMode() === 'bubbles';
    if (
      active.length === 0 &&
      calloutNodes.size === 0 &&
      !showSubtitles &&
      speechNodes.size === 0
    ) {
      return;
    }

    _aliveCalloutIds.clear();

    for (const c of active) {
      _aliveCalloutIds.add(c.id);
      let node = calloutNodes.get(c.id);
      if (!node) {
        node = document.createElement('div');
        node.style.position = 'absolute';
        node.style.left = '0';
        node.style.top = '0';
        node.style.fontFamily = "'Bricolage Grotesque', 'Plus Jakarta Sans', sans-serif";
        node.style.fontWeight = '800';
        node.style.fontSize = '15px';
        node.style.letterSpacing = '0.03em';
        node.style.whiteSpace = 'nowrap';
        node.style.textShadow = '0 2px 6px rgba(15, 6, 3, 0.92)';
        node.style.willChange = 'transform, opacity';
        calloutHost.appendChild(node);
        calloutNodes.set(c.id, node);
      }
      const t = c.life / c.maxLife;
      const liftY = c.worldY + t * 0.72;
      _projVec.set(c.worldX, liftY, c.worldZ);
      _projVec.project(camera);

      if (_projVec.z > 1) {
        if (node.dataset.lastOpacity !== '0') {
          node.dataset.lastOpacity = '0';
          node.style.opacity = '0';
        }
      } else {
        const sx = (_projVec.x * 0.5 + 0.5) * viewW;
        const sy = (-_projVec.y * 0.5 + 0.5) * viewH;
        const alphaStr = Math.max(0, 1 - Math.pow(t, 1.6)).toFixed(2);
        const transformStr = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -50%)`;
        if (node.dataset.lastText !== c.text) {
          node.dataset.lastText = c.text;
          node.textContent = c.text;
        }
        if (node.dataset.lastColor !== c.color) {
          node.dataset.lastColor = c.color;
          node.style.color = c.color;
        }
        if (node.dataset.lastOpacity !== alphaStr) {
          node.dataset.lastOpacity = alphaStr;
          node.style.opacity = alphaStr;
        }
        if (node.dataset.lastTransform !== transformStr) {
          node.dataset.lastTransform = transformStr;
          node.style.transform = transformStr;
        }
      }
    }

    for (const [id, node] of calloutNodes.entries()) {
      if (!_aliveCalloutIds.has(id)) {
        node.remove();
        calloutNodes.delete(id);
      }
    }

    // Per-character 3D speech bubbles (when Dialog Text mode is set to 'bubbles')
    const nowMs = performance.now();
    for (const spec of CHARACTER_SLOTS) {
      const bubble = showSubtitles ? sonkoVoice.getActiveSpeech(spec.id, nowMs) : null;
      let sNode = speechNodes.get(spec.id);
      if (!bubble) {
        if (sNode && sNode.dataset.lastOpacity !== '0') {
          sNode.dataset.lastOpacity = '0';
          sNode.style.opacity = '0';
        }
        continue;
      }

      if (!glbChars.getSlotWorldHeadPos(spec.id, _headWorldPos)) {
        if (sNode && sNode.dataset.lastOpacity !== '0') {
          sNode.dataset.lastOpacity = '0';
          sNode.style.opacity = '0';
        }
        continue;
      }

      if (!sNode) {
        sNode = document.createElement('div');
        sNode.style.position = 'absolute';
        sNode.style.left = '0';
        sNode.style.top = '0';
        sNode.style.maxWidth = '210px';
        sNode.style.padding = '6px 10px';
        sNode.style.borderRadius = '10px';
        sNode.style.background = 'rgba(22, 11, 7, 0.92)';
        sNode.style.border = '1px solid rgba(251, 191, 36, 0.45)';
        sNode.style.color = '#FAF3E8';
        sNode.style.fontFamily = "'Plus Jakarta Sans', sans-serif";
        sNode.style.fontSize = '11.5px';
        sNode.style.lineHeight = '1.3';
        sNode.style.fontWeight = '500';
        sNode.style.textAlign = 'center';
        sNode.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.45)';
        sNode.style.willChange = 'transform, opacity';
        calloutHost.appendChild(sNode);
        speechNodes.set(spec.id, sNode);
      }

      _headWorldPos.project(camera);
      if (_headWorldPos.z > 1) {
        if (sNode.dataset.lastOpacity !== '0') {
          sNode.dataset.lastOpacity = '0';
          sNode.style.opacity = '0';
        }
        continue;
      }

      const sx = THREE.MathUtils.clamp((_headWorldPos.x * 0.5 + 0.5) * viewW, 110, Math.max(110, viewW - 110));
      const sy = THREE.MathUtils.clamp((-_headWorldPos.y * 0.5 + 0.5) * viewH - 18, 44, Math.max(44, viewH - 44));
      const frac = (nowMs - bubble.startedAt) / bubble.durationMs;
      const alphaStr = (frac < 0.12 ? frac / 0.12 : frac > 0.82 ? Math.max(0, (1 - frac) / 0.18) : 1).toFixed(2);

      const accent =
        bubble.emotion === 'annoyed'
          ? '#FCA5A5'
          : bubble.emotion === 'laugh'
            ? '#FDE047'
            : bubble.emotion === 'cheer'
              ? '#86EFAC'
              : '#FBBF24';

      let nameEl = sNode.firstElementChild as HTMLSpanElement | null;
      let textEl = sNode.lastElementChild as HTMLSpanElement | null;
      if (!nameEl || !textEl || nameEl === textEl) {
        sNode.textContent = '';
        nameEl = document.createElement('span');
        nameEl.style.fontWeight = '700';
        textEl = document.createElement('span');
        sNode.appendChild(nameEl);
        sNode.appendChild(textEl);
      }
      const label = `${spec.name}: `;
      if (sNode.dataset.lastAccent !== accent) {
        sNode.dataset.lastAccent = accent;
        nameEl.style.color = accent;
        sNode.style.borderColor = accent;
      }
      if (sNode.dataset.lastName !== label) {
        sNode.dataset.lastName = label;
        nameEl.textContent = label;
      }
      if (sNode.dataset.lastText !== bubble.text) {
        sNode.dataset.lastText = bubble.text;
        textEl.textContent = bubble.text;
      }
      if (sNode.dataset.lastOpacity !== alphaStr) {
        sNode.dataset.lastOpacity = alphaStr;
        sNode.style.opacity = alphaStr;
      }
      const transformStr = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
      if (sNode.dataset.lastTransform !== transformStr) {
        sNode.dataset.lastTransform = transformStr;
        sNode.style.transform = transformStr;
      }
    }
  };

  const tick = () => {
    if (disposed) return;
    if (contextLost) {
      frameId = requestAnimationFrame(tick);
      return;
    }
    const now = performance.now();

    // Smoothly cap >75Hz monitors at ~60 FPS without starving 60Hz monitors on slight rAF jitter
    const targetFps = 60;
    const minFrameInterval = 1000 / targetFps;
    const sinceLastPaced = now - lastFrameTimePacing;
    if (sinceLastPaced < minFrameInterval - 4.5 && !isLowSpec) {
      frameId = requestAnimationFrame(tick);
      return;
    }
    lastFrameTimePacing = now;

    const frameDeltaMs = now - lastTime;
    const dt = Math.min(0.05, Math.max(0.001, frameDeltaMs / 1000));
    lastTime = now;
    const elapsed = (now - startTime) / 1000;
    renderSeq++;

    if (frameDeltaMs > 4 && frameDeltaMs < 250) {
      avgRafDeltaMs = renderSeq <= 3 ? frameDeltaMs : avgRafDeltaMs * 0.9 + frameDeltaMs * 0.1;
      if (renderSeq > 6) {
        if (avgRafDeltaMs > 18.8) {
          highLoadStreak++;
          lowLoadStreak = 0;
          if (highLoadStreak >= 6) {
            highLoadStreak = 0;
            const nextCap =
              adaptiveDprCap > 1.05
                ? 1.0
                : adaptiveDprCap > 0.88
                  ? 0.85
                  : 0.75;
            if (nextCap < adaptiveDprCap) {
              adaptiveDprCap = nextCap;
              const nextPixelRatio = computeTargetPixelRatio(pixelRatioScaleSetting);
              if (nextPixelRatio !== appliedPixelRatio) {
                appliedPixelRatio = nextPixelRatio;
                setPixelRatioCalls++;
                renderer.setPixelRatio(appliedPixelRatio);
              }
            }
          }
        } else if (avgRafDeltaMs < 15.8 && adaptiveDprCap < (isCompactMobile ? 1.0 : 1.5)) {
          lowLoadStreak++;
          highLoadStreak = 0;
          if (lowLoadStreak >= 120) {
            lowLoadStreak = 0;
            const maxCap = isCompactMobile ? 1.0 : 1.5;
            adaptiveDprCap = Math.min(
              maxCap,
              adaptiveDprCap < 0.84 ? 0.85 : adaptiveDprCap < 1.0 ? 1.0 : 1.5
            );
            const nextPixelRatio = computeTargetPixelRatio(pixelRatioScaleSetting);
            if (nextPixelRatio !== appliedPixelRatio) {
              appliedPixelRatio = nextPixelRatio;
              setPixelRatioCalls++;
              renderer.setPixelRatio(appliedPixelRatio);
            }
          }
        } else {
          highLoadStreak = Math.max(0, highLoadStreak - 1);
        }
      }
    }

    const isPerformanceStressed =
      avgTickCpuMs > 14.0 || lastTickCpuMs > 18.0 || avgRafDeltaMs > 19.5;
    const frameIndex = renderSeq;

    // 1. Update SONKO game simulation
    const tEngine0 = performance.now();
    engine.update(dt);
    const tEngine1 = performance.now();

    const curScreen = engine.getScreen();
    const sandboxRunning = isTraditionalSandboxInteractive();
    if (traditionalSandbox.isActive() && curScreen !== 'TITLE_MENU') {
      traditionalSandbox.setActive(false);
    }
    if (sandboxRunning) {
      traditionalSandbox.setVenue(engine.getActiveVenue(), engine.getWeatherCondition());
      traditionalSandbox.update(dt, elapsed);
    }
    const inGameplay = curScreen === 'PLAYING' || sandboxRunning;
    const camFocus = sandboxRunning
      ? traditionalSandbox.getCameraFocusState()
      : engine.getCameraFocusState();

    if (sandboxRunning !== prevSandboxRunning) {
      stoneReturnTimer = 0;
      pressedNavKeys.clear();
      if (sandboxRunning) {
        setCameraPreset(activePreset.startsWith('lobby_') ? preferredPlayCamera : activePreset);
      } else if (curScreen === 'TITLE_MENU') {
        setCameraPreset('lobby_home');
      }
      prevSandboxRunning = sandboxRunning;
    }

    if (curScreen !== prevScreen) {
      stoneReturnTimer = 0;
      if (curScreen === 'PLAYING') {
        setCameraPreset(preferredPlayCamera);
      } else if (curScreen === 'TITLE_MENU') {
        setCameraPreset('lobby_home');
      } else if (curScreen === 'GAME_OVER') {
        userManualOrbit = false;
        transitioningCamera = false;
      }
      prevScreen = curScreen;
    }

    // Track stone flight transitions for soft return & auto-reengage Dynamic camera on launch
    if (camFocus.phase !== prevPhase) {
      if (camFocus.phase === 'STONE_FLIGHT' || camFocus.phase === 'CLAIM_FLIGHT') {
        stoneReturnTimer = 0;
        if (activePreset === 'play') {
          userManualOrbit = false;
        }
      } else if (prevPhase === 'STONE_FLIGHT' || prevPhase === 'CLAIM_FLIGHT') {
        stoneReturnTimer = STONE_RETURN_DURATION;
      } else if (
        camFocus.phase === 'TOSS_AIM' ||
        camFocus.phase === 'CLAIM_AIM' ||
        camFocus.phase === 'PLAYER_SWITCH'
      ) {
        stoneReturnTimer = 0;
      }
      prevPhase = camFocus.phase;
    }

    // Reserve Left Mouse Button & 1-finger tap for aiming/hopping during local PLAYING turns or Traditional match; keep Right-drag & 2-finger orbit
    const lockOrbitLeft =
      !openWorldRoam &&
      ((curScreen === 'PLAYING' && !engine.isLocalInputLocked()) || sandboxRunning);
    if (lockOrbitLeft) {
      controls.mouseButtons.LEFT = null as unknown as THREE.MOUSE;
      controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
      controls.touches.ONE = null as unknown as THREE.TOUCH;
      controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
      renderer.domElement.style.cursor = 'crosshair';
    } else {
      controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
      controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
      controls.touches.ONE = THREE.TOUCH.ROTATE;
      controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
      renderer.domElement.style.cursor = 'grab';
    }

    // 2. Sync dynamic 3D court, river stone, aiming arc, puddles, lanterns & particles
    const tCourt0 = performance.now();
    const courtSync = sandboxRunning
      ? traditionalSandbox.getCourtSyncState()
      : engine.getCourtSyncState();
    court3D.sync(courtSync, elapsed, dt, camera.position);
    const tCourt1 = performance.now();

    // 3. Drive GLB characters (animations, morph blink/smile, skeleton kinematics, stone socket)
    const tChars0 = performance.now();
    const poses = sandboxRunning
      ? traditionalSandbox.getCharacterPoses(elapsed)
      : engine.getCharacterPoses(elapsed);
    const isWalkRoam = openWorldRoam && roamMode === 'walk';
    if (isWalkRoam) {
      const prevKato = poses.kato;
      poses.kato = {
        worldX: walkPos.x,
        worldZ: walkPos.z,
        zLift: 0,
        facingYaw: walkYaw,
        mode: walkIsMoving ? 'WALK_STRIDE' : 'SIDELINE_IDLE',
        emotion: 'happy',
        speechIntensity: 0,
        speechState: prevKato?.speechState,
        hopProgress: 0,
        aimPower: 0,
        aimAngleOffset: 0,
        balanceSway: 0,
        actionTimer: elapsed,
        stoneInHand: false,
        isClaimPose: false,
        activeColor: prevKato?.activeColor,
      };
      if (sunLight.castShadow) {
        applyVenueShadowFrustum(currentWorldPlace, walkPos.x, walkPos.z);
      }
    } else if (sunLight.target.position.x !== 0 || sunLight.target.position.z !== 0) {
      applyVenueShadowFrustum(currentWorldPlace, 0, 0);
    }
    glbChars.updateCharacters(elapsed, dt, poses, curScreen === 'TITLE_MENU', camera.position);
    const tChars1 = performance.now();

    // 4. Dynamic Weather Breeze, Fog/Mist Intensity, Rain Sync & Animated World Props
    const activeWeatherSpec = WEATHER_SPECS[engine.getWeatherCondition()] ?? WEATHER_SPECS.clear;
    const isEntebbe = engine.getActiveVenue() === 'entebbe_sand' || currentWorldPlace === 'entebbe_lakeside';
    const targetWetness = dynamicWeatherEnabledSetting ? activeWeatherSpec.wetness : 0;
    const targetWind = dynamicWeatherEnabledSetting ? activeWeatherSpec.windStrength : 0.04;
    const targetMist = dynamicWeatherEnabledSetting ? activeWeatherSpec.mistIntensity : 0;
    const targetRain = dynamicWeatherEnabledSetting ? activeWeatherSpec.rainIntensity : 0;
    const targetDim = dynamicWeatherEnabledSetting ? activeWeatherSpec.skyDimming : 0;

    smoothedWetness = dampTo(smoothedWetness, targetWetness, 2.8, dt);
    smoothedWindStrength = dampTo(smoothedWindStrength, targetWind, 2.6, dt);
    smoothedMistIntensity = dampTo(smoothedMistIntensity, targetMist, 2.2, dt);
    smoothedRainIntensity = dampTo(smoothedRainIntensity, targetRain, 2.8, dt);
    smoothedSkyDimming = dampTo(smoothedSkyDimming, targetDim, 2.2, dt);
    const tTerrain0 = performance.now();
    applyTerrainWeatherWetness(terrainGroup, smoothedWetness);
    const tTerrain1 = performance.now();

    const targetDirX =
      dynamicWeatherEnabledSetting && Math.abs(courtSync.windX) > 0.006
        ? THREE.MathUtils.clamp(courtSync.windX * 11.0, -0.95, 0.95)
        : 0.84;
    const targetDirZ = 0.54;
    smoothedWindDirX = dampTo(smoothedWindDirX, targetDirX, 2.0, dt);
    smoothedWindDirZ = dampTo(smoothedWindDirZ, targetDirZ, 2.0, dt);

    const windPace =
      (dynamicWeatherEnabledSetting ? 0.85 : 0.55) +
      smoothedWindStrength * 0.55 +
      (dynamicWeatherEnabledSetting && isEntebbe ? 0.16 : 0);
    accumulatedWindTime += dt * windPace;
    const visualWindStrength = dynamicWeatherEnabledSetting
      ? 0.36 + smoothedWindStrength * 0.96 + (isEntebbe ? 0.16 : 0)
      : 0.22;

    const tWind0 = performance.now();
    if (!isPerformanceStressed || frameIndex % 2 === 0) {
      updateGlobalTreeWind(accumulatedWindTime, visualWindStrength, smoothedWindDirX, smoothedWindDirZ);
      skyUniforms['uCloudTime'].value = accumulatedWindTime;
    }
    const tWind1 = performance.now();

    const tAtmo0 = performance.now();
    const isLobbyScreen = curScreen === 'TITLE_MENU';
    const hasActivePrecip = smoothedMistIntensity > 1e-4 || smoothedRainIntensity > 1e-4;
    if (
      engine.getActiveVenue() !== lastSyncVenue ||
      currentWorldPlace !== lastSyncPlace ||
      isLobbyScreen !== lastSyncIsLobby ||
      daylightOverride !== lastSyncDaylight ||
      engine.isNightForced() !== lastSyncForcedNight ||
      smoothedSkyDimming !== lastAtmoDim ||
      smoothedMistIntensity !== lastAtmoMist ||
      smoothedRainIntensity !== lastAtmoRain ||
      dustEnabledSetting !== lastAtmoDust ||
      (hasActivePrecip && SHARED_TREE_WIND_STATE.liveGust !== lastAtmoGust)
    ) {
      syncVenueAtmosphere();
    }
    const tAtmo1 = performance.now();

    const tWorldEnv0 = performance.now();
    worldEnvs.update(dt, elapsed, smoothedWetness, camera.position);
    if (pineForest.group.visible) {
      pineForest.update?.(camera.position);
    }
    if (distantWorld.group.visible) {
      distantWorld.update?.(camera.position);
    }
    const tWorldEnv1 = performance.now();

    const tPart0 = performance.now();
    if (!isPerformanceStressed || frameIndex % 2 === 0) {
      const camOriginDistSq = camera.position.x * camera.position.x + camera.position.z * camera.position.z;
      const mistActive =
        dynamicWeatherEnabledSetting && smoothedMistIntensity > 0.06 && camOriginDistSq < 46 * 46;
      mistWisps.visible = mistActive;
      if (mistActive) {
        const mAttr = mistGeo.attributes.position as THREE.BufferAttribute;
        const mArr = mAttr.array as Float32Array;
        const mistStep =
          (0.45 + visualWindStrength * 1.35) * (0.65 + 0.55 * SHARED_TREE_WIND_STATE.liveGust) * dt;
        const vx = SHARED_TREE_WIND_STATE.dirX * mistStep;
        const vz = SHARED_TREE_WIND_STATE.dirZ * mistStep;
        for (let i = 0; i < mistCount; i++) {
          const idx = i * 3;
          const spd = mistSpeedFactor[i];
          let x = mArr[idx] + vx * spd;
          let z = mArr[idx + 2] + vz * spd;
          if (x > 13) x -= 26;
          if (x < -13) x += 26;
          if (z > 13) z -= 26;
          if (z < -13) z += 26;
          mArr[idx] = x;
          mArr[idx + 1] = mistBaseY[i] + Math.sin(accumulatedWindTime * 0.6 + i * 0.7) * 0.14;
          mArr[idx + 2] = z;
        }
        mAttr.needsUpdate = true;
        mistMat.opacity = Math.min(0.28, smoothedMistIntensity * 0.24 + smoothedRainIntensity * 0.08);
        mistMat.color.copy(fog.color).lerp(_weatherSunTarget, 0.35);
      }

      if (dustMotes.visible && camOriginDistSq < 42 * 42) {
        dustMotes.position.y = Math.sin(elapsed * 0.7) * 0.06;
        dustMotes.rotation.y = elapsed * 0.02;
      }
    }
    const tPart1 = performance.now();

    const tCam0 = performance.now();

    // 5. Camera preset glide, Eye-View / Aim / Top-Down framing, & Cinematic Stone-Toss Choreography
    desiredFov = 45;
    fovLambda = 3.2;
    const isEyeViewActive =
      !openWorldRoam &&
      inGameplay &&
      activePreset === 'eye_view' &&
      !userManualOrbit;
    glbChars.setFirstPersonHiddenSlot(isEyeViewActive ? camFocus.activeSlotId : null);
    controls.minDistance = isEyeViewActive ? 0.35 : 0.85;

    if (isEyeViewActive) {
      if (!glbChars.getSlotEyeWorldPos(camFocus.activeSlotId, _eyeWorldPos)) {
        _eyeWorldPos.set(
          camFocus.playerWorldX,
          activeGroundHeightAt(camFocus.playerWorldX, camFocus.playerWorldZ) + 1.22 + camFocus.playerWorldY,
          camFocus.playerWorldZ
        );
      }
      const crouchDip =
        (camFocus.phase === 'TOSS_AIM' || camFocus.phase === 'CLAIM_AIM') && camFocus.isCharging
          ? camFocus.aimPower * 0.065
          : 0;
      const eyeX = _eyeWorldPos.x;
      const eyeY = _eyeWorldPos.y - crouchDip;
      const eyeZ = _eyeWorldPos.z;

      let lookX = camFocus.targetSquareWorldX;
      let lookY = 0.06;
      let lookZ = Math.min(eyeZ - 0.9, camFocus.targetSquareWorldZ);

      if (camFocus.phase === 'TOSS_AIM') {
        lookX = camFocus.targetSquareWorldX + camFocus.aimAngleOffset * 1.15;
        lookY = 0.06;
        lookZ = Math.min(eyeZ - 0.9, camFocus.targetSquareWorldZ);
        desiredFov = camFocus.isCharging ? 56 : 60;
      } else if (camFocus.phase === 'CLAIM_AIM') {
        lookX = 0.25 + camFocus.aimAngleOffset * 0.85;
        lookY = Math.min(eyeY - 0.2, 0.16);
        lookZ = 0.15;
        desiredFov = camFocus.isCharging ? 54 : 58;
      } else if (camFocus.phase === 'STONE_FLIGHT' || camFocus.phase === 'CLAIM_FLIGHT') {
        lookX = camFocus.stoneWorldX * 0.72 + camFocus.targetSquareWorldX * 0.28;
        lookY = Math.min(eyeY - 0.14, Math.max(0.06, camFocus.stoneWorldY * 0.55));
        lookZ = camFocus.stoneWorldZ * 0.72 + camFocus.targetSquareWorldZ * 0.28;
        desiredFov = 56;
      } else if (camFocus.phase === 'PLAYER_SWITCH') {
        lookX = 0.25;
        lookY = Math.min(eyeY - 0.22, 0.14);
        lookZ = 0.55;
        desiredFov = 58;
      } else {
        const yaw = camFocus.playerFacingYaw;
        lookX = eyeX + Math.sin(yaw) * 1.7;
        lookY = Math.min(eyeY - 0.25, 0.08);
        lookZ = eyeZ + Math.cos(yaw) * 1.7;
        desiredFov = 60;
      }

      fovLambda = 4.8;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, eyeX, 12, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, eyeY, 12, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, eyeZ, 12, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, lookX, 11, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, lookY, 11, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, lookZ, 11, dt);
      transitioningCamera = false;
    } else if (!openWorldRoam && inGameplay && activePreset === 'play' && !transitioningCamera && !userManualOrbit) {
      let targetCamX = 0.28 + (camFocus.playerWorldX - 0.25) * 0.25;
      let targetCamY = 3.05;
      let targetCamZ = 5.05 + (camFocus.playerWorldZ - 0.35) * 0.38;
      let targetLookX = 0.25 + (camFocus.playerWorldX - 0.25) * 0.25;
      let targetLookY = 0.35;
      let targetLookZ = camFocus.playerWorldZ * 0.44 - 0.22;
      let posLambda = 3.4;
      let lookLambda = 4.2;

      if (camFocus.phase === 'STONE_FLIGHT' || camFocus.phase === 'CLAIM_FLIGHT') {
        if (camFocus.stoneBounces === 0) {
          // Cinematic airborne swoop tracking the spinning river stone arc
          const lateralArc = Math.sin(elapsed * 2.1) * 0.22 + (camFocus.stoneWorldX >= 0.25 ? -0.58 : 0.58);
          targetCamX = camFocus.stoneWorldX * 0.65 + lateralArc;
          targetCamY = 1.24 + camFocus.stoneWorldY * 0.52;
          targetCamZ = camFocus.stoneWorldZ + 2.38;
          targetLookX = camFocus.stoneWorldX * 0.55 + camFocus.targetSquareWorldX * 0.45;
          targetLookY = 0.14 + camFocus.stoneWorldY * 0.38;
          targetLookZ = camFocus.stoneWorldZ * 0.52 + camFocus.targetSquareWorldZ * 0.48;
          desiredFov = 38.5;
          posLambda = 6.2;
          lookLambda = 7.5;
        } else {
          // Low impact focus on the bounce & chalk square boundary
          const sideSign = camFocus.stoneWorldX >= 0.25 ? -1 : 1;
          targetCamX = camFocus.stoneWorldX + sideSign * 0.72;
          targetCamY = 0.94;
          targetCamZ = camFocus.stoneWorldZ + 1.56;
          targetLookX = camFocus.stoneWorldX;
          targetLookY = 0.06;
          targetLookZ = camFocus.stoneWorldZ;
          desiredFov = 37;
          posLambda = 5.4;
          lookLambda = 6.8;
        }
        lastStoneCamX = targetCamX;
        lastStoneCamY = targetCamY;
        lastStoneCamZ = targetCamZ;
        lastStoneLookX = targetLookX;
        lastStoneLookZ = targetLookZ;
        fovLambda = 4.6;
      } else if (camFocus.phase === 'PLAYER_SWITCH') {
        // Gentle baseline wide shot as outgoing & incoming players walk across the courtyard
        targetCamX = 0.35;
        targetCamY = 2.55;
        targetCamZ = 6.35;
        targetLookX = 0.25;
        targetLookY = 0.72;
        targetLookZ = 2.05;
        desiredFov = 45;
        posLambda = 2.3;
        lookLambda = 2.9;
        fovLambda = 2.4;
      } else if (camFocus.phase === 'TOSS_AIM' || camFocus.phase === 'CLAIM_AIM') {
        if (camFocus.isClaimAim) {
          // Dramatic over-the-shoulder angle for blind House toss
          targetCamX = camFocus.playerWorldX + 1.32;
          targetCamY = 2.18;
          targetCamZ = camFocus.playerWorldZ + 1.48;
          targetLookX = 0.25;
          targetLookY = 0.22;
          targetLookZ = -0.15;
          desiredFov = camFocus.isCharging ? 41.5 : 44;
        } else {
          const chargePull = camFocus.isCharging ? camFocus.aimPower * 0.62 : 0;
          targetCamX = 0.28 - camFocus.aimAngleOffset * 0.45;
          targetCamY = 2.88 - chargePull * 0.48;
          targetCamZ = 5.95 - chargePull * 0.72;
          targetLookX = 0.25 + (camFocus.targetSquareWorldX - 0.25) * 0.45;
          targetLookY = 0.22;
          targetLookZ = camFocus.targetSquareWorldZ * 0.55 + 0.25;
          desiredFov = camFocus.isCharging ? 45 - camFocus.aimPower * 4.5 : 45;
        }
        posLambda = 4.2;
        lookLambda = 4.8;
      } else if (camFocus.phase === 'PICKUP_STONE') {
        targetCamX = camFocus.playerWorldX + 0.95;
        targetCamY = 1.65;
        targetCamZ = camFocus.playerWorldZ + 2.35;
        targetLookX = camFocus.playerWorldX;
        targetLookY = 0.38;
        targetLookZ = camFocus.playerWorldZ;
        desiredFov = 42;
        posLambda = 4.5;
        lookLambda = 5.5;
      } else if (camFocus.phase === 'HOP_BACK' || camFocus.phase === 'HOP_EXIT') {
        targetCamX = 0.28 + (camFocus.playerWorldX - 0.25) * 0.32;
        targetCamY = 2.75;
        targetCamZ = Math.max(4.5, camFocus.playerWorldZ + 3.35);
        targetLookX = camFocus.playerWorldX * 0.45 + 0.14;
        targetLookY = 0.55;
        targetLookZ = camFocus.playerWorldZ * 0.6;
      } else if (camFocus.phase === 'FOUL_RECOVERY') {
        targetCamX = camFocus.playerWorldX + 1.15;
        targetCamY = 1.58;
        targetCamZ = camFocus.playerWorldZ + 2.55;
        targetLookX = camFocus.playerWorldX;
        targetLookY = 0.78;
        targetLookZ = camFocus.playerWorldZ;
        desiredFov = 43;
      }

      if (
        stoneReturnTimer > 0 &&
        camFocus.phase !== 'STONE_FLIGHT' &&
        camFocus.phase !== 'CLAIM_FLIGHT' &&
        camFocus.phase !== 'TOSS_AIM' &&
        camFocus.phase !== 'CLAIM_AIM' &&
        camFocus.phase !== 'PLAYER_SWITCH'
      ) {
        stoneReturnTimer = Math.max(0, stoneReturnTimer - dt);
        const u = 1 - stoneReturnTimer / STONE_RETURN_DURATION;
        const tBlend = THREE.MathUtils.clamp((u - 0.18) / 0.82, 0, 1);
        const ease = tBlend * tBlend * (3 - 2 * tBlend);
        targetCamX = THREE.MathUtils.lerp(lastStoneCamX, targetCamX, ease);
        targetCamY = THREE.MathUtils.lerp(lastStoneCamY, targetCamY, ease);
        targetCamZ = THREE.MathUtils.lerp(lastStoneCamZ, targetCamZ, ease);
        targetLookX = THREE.MathUtils.lerp(lastStoneLookX, targetLookX, ease);
        targetLookY = THREE.MathUtils.lerp(0.08, targetLookY, ease);
        targetLookZ = THREE.MathUtils.lerp(lastStoneLookZ, targetLookZ, ease);
        desiredFov = THREE.MathUtils.lerp(38.5, desiredFov, ease);
        posLambda = THREE.MathUtils.lerp(1.35, 3.1, ease);
        lookLambda = THREE.MathUtils.lerp(1.6, 3.8, ease);
        fovLambda = 2.0;
      }

      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, posLambda, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, posLambda, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, posLambda, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, targetLookX, lookLambda, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, targetLookY, lookLambda, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, targetLookZ, lookLambda, dt);
    } else if (!openWorldRoam && inGameplay && activePreset === 'aim_target' && !userManualOrbit) {
      // Dedicated close-up Aim View slightly offset right of the player so Square 1 & 2 stay unobstructed
      const targetCamX = camFocus.playerWorldX + 0.56 - camFocus.aimAngleOffset * 0.45;
      const targetCamY = 1.98;
      const targetCamZ = Math.max(4.15, camFocus.playerWorldZ + 1.35);
      const lookX = camFocus.targetSquareWorldX;
      const lookY = 0.08;
      const lookZ = camFocus.targetSquareWorldZ;
      desiredFov = 42;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 5.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 5.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamZ, 5.2, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, lookX, 6.0, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, lookY, 6.0, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, lookZ, 6.0, dt);
      transitioningCamera = false;
    } else if (!openWorldRoam && inGameplay && activePreset === 'top_aim' && !userManualOrbit) {
      // Dedicated near-overhead view so chalk boundaries and squares are crystal clear
      const wp = CAMERA_PRESETS.top_aim;
      desiredFov = 43;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, wp.pos[0], 5.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, wp.pos[1], 5.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, wp.pos[2], 5.5, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, wp.lookAt[0], 6.0, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, wp.lookAt[1], 6.0, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, wp.lookAt[2], 6.0, dt);
      transitioningCamera = false;
    } else if ((curScreen === 'GAME_OVER' || camFocus.screen === 'GAME_OVER') && !transitioningCamera && !userManualOrbit) {
      // Celebratory front-court framing showcasing the winning character's victory dance on the right side
      desiredFov = 42;
      fovLambda = 2.6;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, -0.22, 2.6, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, 1.64, 2.6, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, 4.38, 2.6, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, 0.08, 3.2, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, 0.78, 3.2, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, 1.72, 3.2, dt);
    } else if (
      !openWorldRoam &&
      curScreen === 'TITLE_MENU' &&
      !transitioningCamera &&
      !userManualOrbit &&
      (activePreset === 'lobby_play' || activePreset === 'lobby_compete')
    ) {
      desiredFov = computeLobbyDynamicCam(activePreset);
      fovLambda = 3.6;
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _lobbyDynPos.x, 4.2, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _lobbyDynPos.y, 4.2, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _lobbyDynPos.z, 4.2, dt);
      controls.target.x = THREE.MathUtils.damp(controls.target.x, _lobbyDynLook.x, 4.8, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _lobbyDynLook.y, 4.8, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _lobbyDynLook.z, 4.8, dt);
    } else if (transitioningCamera) {
      camera.position.x = THREE.MathUtils.damp(camera.position.x, _desiredCamPos.x, 4.8, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _desiredCamPos.y, 4.8, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _desiredCamPos.z, 4.8, dt);

      controls.target.x = THREE.MathUtils.damp(controls.target.x, _desiredTarget.x, 5.4, dt);
      controls.target.y = THREE.MathUtils.damp(controls.target.y, _desiredTarget.y, 5.4, dt);
      controls.target.z = THREE.MathUtils.damp(controls.target.z, _desiredTarget.z, 5.4, dt);

      if (
        camera.position.distanceToSquared(_desiredCamPos) < 0.002 &&
        controls.target.distanceToSquared(_desiredTarget) < 0.002
      ) {
        camera.position.copy(_desiredCamPos);
        controls.target.copy(_desiredTarget);
        transitioningCamera = false;
      }
    }

    const nextFov = THREE.MathUtils.damp(camera.fov, desiredFov, fovLambda, dt);
    if (Math.abs(nextFov - camera.fov) > 0.02) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }

    // Smooth Dual-Mode Open-World Navigation:
    // 1) 'walk': Grounded 3rd-person walking avatar along murram roads & neighbor compounds
    // 2) 'drone': Unconstrained aerial camera over terraced hills, rocky ridges & dense forests
    const canRoamNow = openWorldRoam || !inGameplay;
    const isPlayerWalkActive = openWorldRoam && roamMode === 'walk';
    controls.maxDistance = isPlayerWalkActive ? 16 : 128;

    let f = roamPadFwd;
    let s = roamPadRight;
    let u = roamPadVert;
    if (pressedNavKeys.has('KeyW') || pressedNavKeys.has('ArrowUp')) f += 1;
    if (pressedNavKeys.has('KeyS') || pressedNavKeys.has('ArrowDown')) f -= 1;
    if (pressedNavKeys.has('KeyD') || pressedNavKeys.has('ArrowRight')) s += 1;
    if (pressedNavKeys.has('KeyA') || pressedNavKeys.has('ArrowLeft')) s -= 1;
    if (pressedNavKeys.has('KeyE')) u += 1;
    if (pressedNavKeys.has('KeyQ')) u -= 1;

    f = THREE.MathUtils.clamp(f, -1, 1);
    s = THREE.MathUtils.clamp(s, -1, 1);
    u = THREE.MathUtils.clamp(u, -1, 1);

    walkIsMoving = false;
    if (isPlayerWalkActive) {
      if (f !== 0 || s !== 0) {
        camera.getWorldDirection(_navForward);
        _navForward.y = 0;
        if (_navForward.lengthSq() > 1e-6) {
          _navForward.normalize();
        } else {
          _navForward.set(0, 0, -1);
        }
        _navRight.crossVectors(_navForward, _navUp).normalize();

        const isSprint = pressedNavKeys.has('ShiftLeft') || pressedNavKeys.has('ShiftRight');
        const speed = isSprint ? 7.4 : 4.2;

        _navMove.set(0, 0, 0);
        if (f !== 0) _navMove.addScaledVector(_navForward, f);
        if (s !== 0) _navMove.addScaledVector(_navRight, s);
        if (_navMove.lengthSq() > 1e-6) {
          _navMove.normalize();
          walkYaw = Math.atan2(_navMove.x, _navMove.z);
          walkIsMoving = true;

          const prevX = walkPos.x;
          const prevZ = walkPos.z;
          const prevGroundY = activeGroundHeightAt(prevX, prevZ);
          const [nextX, nextZ] = resolveWalkCollisions(
            prevX + _navMove.x * speed * dt,
            prevZ + _navMove.z * speed * dt
          );
          walkPos.x = nextX;
          walkPos.z = nextZ;

          const dxMoved = nextX - prevX;
          const dzMoved = nextZ - prevZ;
          const nextGroundY = activeGroundHeightAt(nextX, nextZ);
          const stepY = nextGroundY - prevGroundY;

          if (!transitioningCamera) {
            camera.position.x += dxMoved;
            camera.position.z += dzMoved;
            camera.position.y = Math.max(
              activeGroundHeightAt(camera.position.x, camera.position.z) + 0.55,
              camera.position.y + stepY
            );
          }
        }
      }

      if (!transitioningCamera) {
        const avatarY = activeGroundHeightAt(walkPos.x, walkPos.z) + 1.15;
        controls.target.x = THREE.MathUtils.damp(controls.target.x, walkPos.x, 12, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, avatarY, 12, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, walkPos.z, 12, dt);
      }
    } else if (canRoamNow && (f !== 0 || s !== 0 || u !== 0)) {
      camera.getWorldDirection(_navForward);
      _navForward.y = 0;
      if (_navForward.lengthSq() > 1e-6) {
        _navForward.normalize();
      } else {
        _navForward.set(0, 0, -1);
      }
      _navRight.crossVectors(_navForward, _navUp).normalize();

      const sprint = pressedNavKeys.has('ShiftLeft') || pressedNavKeys.has('ShiftRight') ? 2.3 : 1.0;
      const speed = 10.5 * sprint;

      _navMove.set(0, 0, 0);
      if (f !== 0) _navMove.addScaledVector(_navForward, f);
      if (s !== 0) _navMove.addScaledVector(_navRight, s);
      if (_navMove.lengthSq() > 1e-6) {
        _navMove.normalize().multiplyScalar(speed * dt);
      }

      const prevGroundY = activeGroundHeightAt(controls.target.x, controls.target.z);
      let nextTargetX = controls.target.x + _navMove.x;
      let nextTargetZ = controls.target.z + _navMove.z;

      const maxExploreR = 132;
      const distSq = nextTargetX * nextTargetX + nextTargetZ * nextTargetZ;
      if (distSq > maxExploreR * maxExploreR) {
        const inv = maxExploreR / Math.sqrt(distSq);
        nextTargetX *= inv;
        nextTargetZ *= inv;
      }

      const dxMoved = nextTargetX - controls.target.x;
      const dzMoved = nextTargetZ - controls.target.z;
      const nextGroundY = activeGroundHeightAt(nextTargetX, nextTargetZ);
      const terrainStepY = nextGroundY - prevGroundY;
      const vertStep = u * 8.5 * sprint * dt;

      controls.target.x = nextTargetX;
      controls.target.z = nextTargetZ;
      controls.target.y = THREE.MathUtils.clamp(
        controls.target.y + terrainStepY + vertStep,
        nextGroundY + 0.15,
        nextGroundY + 48.0
      );

      camera.position.x += dxMoved;
      camera.position.z += dzMoved;
      camera.position.y = Math.max(
        activeGroundHeightAt(camera.position.x, camera.position.z) + 0.55,
        camera.position.y + terrainStepY + vertStep
      );
    }

    controls.update();

    const floorY = activeGroundHeightAt(camera.position.x, camera.position.z) + 0.38;
    if (camera.position.y < floorY) {
      camera.position.y = floorY;
    }

    // Subtle foul camera jolt
    const shake = cameraShakeEnabledSetting ? engine.getShakeMag() : 0;
    if (shake > 0.001) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake * 0.6;
    }

    const renderT0 = performance.now();
    if (sunLight.castShadow && renderer.shadowMap.enabled) {
      const heavyShadowThrottle = !isSoftwareGl && avgRafDeltaMs > 24.0;
      const throttleShadows = !isSoftwareGl && (avgRafDeltaMs > 19.5 || avgTickCpuMs > 15.0);
      renderer.shadowMap.autoUpdate = !throttleShadows;
      const stride = heavyShadowThrottle ? 3 : 2;
      if (throttleShadows && renderSeq % stride === 0) {
        renderer.shadowMap.needsUpdate = true;
      }
    }
    renderer.render(scene, camera);
    const tickEnd = performance.now();

    const tCallout0 = performance.now();
    syncCalloutOverlay(container.clientWidth, container.clientHeight);
    const tCallout1 = performance.now();

    lastEngineMs = tEngine1 - tEngine0;
    lastCourtSyncMs = tCourt1 - tCourt0;
    lastCharUpdateMs = tChars1 - tChars0;
    lastTerrainWetnessMs = tTerrain1 - tTerrain0;
    lastWindUpdateMs = tWind1 - tWind0;
    lastAtmoSyncMs = tAtmo1 - tAtmo0;
    lastWorldEnvUpdateMs = tWorldEnv1 - tWorldEnv0;
    lastParticleUpdateMs = tPart1 - tPart0;
    lastCameraControlsMs = renderT0 - tCam0;
    lastCalloutOverlayMs = tCallout1 - tCallout0;

    lastRenderCpuMs = tickEnd - renderT0;
    lastTickCpuMs = tickEnd - now;
    tickSamples++;
    const ema = (prev: number, cur: number) => (tickSamples === 1 ? cur : prev * 0.9 + cur * 0.1);
    avgRenderCpuMs = ema(avgRenderCpuMs, lastRenderCpuMs);
    avgTickCpuMs = ema(avgTickCpuMs, lastTickCpuMs);
    avgCharUpdateMs = ema(avgCharUpdateMs, lastCharUpdateMs);
    avgWorldEnvUpdateMs = ema(avgWorldEnvUpdateMs, lastWorldEnvUpdateMs);
    avgCourtSyncMs = ema(avgCourtSyncMs, lastCourtSyncMs);
    avgWindUpdateMs = ema(avgWindUpdateMs, lastWindUpdateMs);
    avgParticleUpdateMs = ema(avgParticleUpdateMs, lastParticleUpdateMs);

    if (perfStore.isSampling() || tickSamples === 1) {
      perfStore.recordFrameSample(
        frameDeltaMs,
        lastTickCpuMs,
        lastRenderCpuMs,
        avgTickCpuMs,
        avgRenderCpuMs,
        {
          engine: +lastEngineMs.toFixed(2),
          courtSync: +lastCourtSyncMs.toFixed(2),
          charUpdate: +lastCharUpdateMs.toFixed(2),
          terrainWetness: +lastTerrainWetnessMs.toFixed(2),
          windUpdate: +lastWindUpdateMs.toFixed(2),
          atmoSync: +lastAtmoSyncMs.toFixed(2),
          worldEnvUpdate: +lastWorldEnvUpdateMs.toFixed(2),
          particleUpdate: +lastParticleUpdateMs.toFixed(2),
          cameraControls: +lastCameraControlsMs.toFixed(2),
          calloutOverlay: +lastCalloutOverlayMs.toFixed(2),
          avgCharUpdate: +avgCharUpdateMs.toFixed(2),
          avgWorldEnvUpdate: +avgWorldEnvUpdateMs.toFixed(2),
          avgCourtSync: +avgCourtSyncMs.toFixed(2),
          avgWindUpdate: +avgWindUpdateMs.toFixed(2),
          avgParticleUpdate: +avgParticleUpdateMs.toFixed(2),
        },
        {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          lines: renderer.info.render.lines,
          points: renderer.info.render.points,
          frame: renderer.info.render.frame,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          appliedPixelRatio,
          adaptiveDprCap,
          shadowMapEnabled: renderer.shadowMap.enabled,
          currentPlace: currentWorldPlace,
        }
      );
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  };

  let lastEngineMs = 0;
  let lastCourtSyncMs = 0;
  let lastCharUpdateMs = 0;
  let lastTerrainWetnessMs = 0;
  let lastWindUpdateMs = 0;
  let lastAtmoSyncMs = 0;
  let lastWorldEnvUpdateMs = 0;
  let lastParticleUpdateMs = 0;
  let lastCameraControlsMs = 0;
  let lastCalloutOverlayMs = 0;

  let lastRenderCpuMs = 0;
  let avgRenderCpuMs = 0;
  let lastTickCpuMs = 0;
  let avgTickCpuMs = 0;
  let avgCharUpdateMs = 0;
  let avgWorldEnvUpdateMs = 0;
  let avgCourtSyncMs = 0;
  let avgWindUpdateMs = 0;
  let avgParticleUpdateMs = 0;
  let tickSamples = 0;

  const _perfFrustum = new THREE.Frustum();
  const _perfProjScreenMatrix = new THREE.Matrix4();
  const _perfSphere = new THREE.Sphere();

  const inspectSceneVisibilityAndShadows = () => {
    camera.updateMatrixWorld();
    _perfProjScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _perfFrustum.setFromProjectionMatrix(_perfProjScreenMatrix);

    let activeMeshes = 0;
    let visibleInFrustumMeshes = 0;
    let culledByFrustumMeshes = 0;
    let activeInstancedBatches = 0;
    let culledInstancedBatches = 0;

    let totalGrassChunks = 0;
    let visibleGrassChunks = 0;
    let culledGrassChunks = 0;
    let totalGrassClumps = 0;
    let renderedGrassClumps = 0;
    let renderedGrassTrisApprox = 0;

    let totalTreeBatches = 0;
    let visibleTreeBatches = 0;
    let culledTreeBatches = 0;

    let casterMeshCount = 0;
    let casterInstancedCount = 0;
    let casterTotalInstances = 0;
    let casterTrianglesApprox = 0;
    let hairCoilCasterInstances = 0;
    let hairCoilTotalInstances = 0;
    let hairCoilCasterTrisApprox = 0;
    let mangoCanopyCasterInstances = 0;
    const batchTris: Array<{ name: string; count: number; trisPerInst: number; totalTris: number; inFrustum: boolean; castShadow: boolean }> = [];

    const meshGeoTris = (geo: THREE.BufferGeometry): number => {
      if (geo.index) return Math.floor(geo.index.count / 3);
      const pos = geo.getAttribute('position');
      return pos ? Math.floor(pos.count / 3) : 0;
    };

    const visit = (obj: THREE.Object3D, parentVisible: boolean, underChars: boolean, underGrass: boolean, underTrees: boolean) => {
      const isVis = parentVisible && obj.visible;
      if (!isVis) return;

      const nextChars = underChars || obj.name === 'SonkoGLBCharacters';
      const nextGrass =
        underGrass ||
        obj.name === 'GrassBiomeField' ||
        obj.name === 'ProceduralBiomeCover' ||
        obj.name.startsWith('GrassField');
      const nextTrees =
        underTrees ||
        obj.name === 'PineForestSurroundings' ||
        obj.name.startsWith('FarWorld');

      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        activeMeshes++;
        const im = obj as THREE.InstancedMesh;
        const isInst = Boolean(im.isInstancedMesh);
        const instCount = isInst ? im.count : 1;
        const trisPerInst = mesh.geometry ? meshGeoTris(mesh.geometry) : 0;

        let inFrustum = true;
        if (mesh.frustumCulled !== false) {
          if (isInst) {
            if (!im.boundingSphere) im.computeBoundingSphere();
            if (im.boundingSphere) {
              _perfSphere.copy(im.boundingSphere).applyMatrix4(im.matrixWorld);
              inFrustum = _perfFrustum.intersectsSphere(_perfSphere);
            }
          } else if ((mesh as THREE.SkinnedMesh).isSkinnedMesh && (mesh as THREE.SkinnedMesh).boundingSphere) {
            _perfSphere.copy((mesh as THREE.SkinnedMesh).boundingSphere!).applyMatrix4(mesh.matrixWorld);
            inFrustum = _perfFrustum.intersectsSphere(_perfSphere);
          } else if (mesh.geometry) {
            if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
            if (mesh.geometry.boundingSphere) {
              _perfSphere.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld);
              inFrustum = _perfFrustum.intersectsSphere(_perfSphere);
            }
          }
        }

        if (inFrustum) visibleInFrustumMeshes++;
        else culledByFrustumMeshes++;

        if (isInst) {
          activeInstancedBatches++;
          if (!inFrustum) culledInstancedBatches++;
        }

        const totalTris = instCount * trisPerInst;
        if (totalTris >= 2000) {
          batchTris.push({
            name: obj.name || '(unnamed)',
            count: instCount,
            trisPerInst,
            totalTris,
            inFrustum,
            castShadow: mesh.castShadow,
          });
        }

        const isGrassObj = nextGrass || obj.name.startsWith('GrassClumps_');
        if (isGrassObj && isInst) {
          totalGrassChunks++;
          totalGrassClumps += instCount;
          if (inFrustum) {
            visibleGrassChunks++;
            renderedGrassClumps += instCount;
            renderedGrassTrisApprox += instCount * trisPerInst;
          } else {
            culledGrassChunks++;
          }
        }

        const isTreeBatch =
          isInst &&
          (nextTrees ||
            obj.name.startsWith('FarWorldPine') ||
            obj.name.startsWith('FarWorldSapling') ||
            obj.name.startsWith('FarWorldBroadleaf') ||
            obj.name.startsWith('FarWorldUnderstory'));
        if (isTreeBatch) {
          totalTreeBatches++;
          if (inFrustum) visibleTreeBatches++;
          else culledTreeBatches++;
        }

        const isHairCoil =
          obj.name.includes('Coils') || obj.name === 'AfroWispyFlyaways';
        if (isHairCoil && isInst) {
          hairCoilTotalInstances += instCount;
        }

        if (mesh.castShadow) {
          casterMeshCount++;
          if (isInst) casterInstancedCount++;
          casterTotalInstances += instCount;
          casterTrianglesApprox += instCount * trisPerInst;
          if (isHairCoil) {
            hairCoilCasterInstances += instCount;
            hairCoilCasterTrisApprox += instCount * trisPerInst;
          }
          if (obj.name === 'MangoCanopyFoliage') {
            mangoCanopyCasterInstances += instCount;
          }
        }
      }

      const ch = obj.children;
      for (let i = 0; i < ch.length; i++) {
        visit(ch[i], isVis, nextChars, nextGrass, nextTrees);
      }
    };

    visit(scene, true, false, false, false);

    return {
      visibility: {
        activeMeshes,
        visibleInFrustumMeshes,
        culledByFrustumMeshes,
        activeInstancedBatches,
        culledInstancedBatches,
        totalGrassChunks,
        visibleGrassChunks,
        culledGrassChunks,
        totalGrassClumps,
        renderedGrassClumps,
        renderedGrassTrisApprox,
        totalTreeBatches,
        visibleTreeBatches,
        culledTreeBatches,
      },
      shadows: {
        enabled: renderer.shadowMap.enabled,
        sunCastShadow: sunLight.castShadow,
        isSoftwareGl,
        mapSize: [sunLight.shadow.mapSize.width, sunLight.shadow.mapSize.height],
        frustum: {
          left: sunLight.shadow.camera.left,
          right: sunLight.shadow.camera.right,
          top: sunLight.shadow.camera.top,
          bottom: sunLight.shadow.camera.bottom,
          near: sunLight.shadow.camera.near,
          far: sunLight.shadow.camera.far,
        },
        casterMeshCount,
        casterInstancedCount,
        casterTotalInstances,
        casterTrianglesApprox,
        hairCoilTotalInstances,
        hairCoilCasterInstances,
        hairCoilCasterTrisApprox,
        mangoCanopyCasterInstances,
      },
      topTriangleBatches: batchTris.sort((a, b) => b.totalTris - a.totalTris).slice(0, 18),
    };
  };

  (window as unknown as { __sonkoPerf?: () => unknown }).__sonkoPerf = () => {
    const sceneAudit = inspectSceneVisibilityAndShadows();
    return {
      place: currentWorldPlace,
      pendingLoads: getPendingModelLoadCount(),
      render: {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        points: renderer.info.render.points,
        lines: renderer.info.render.lines,
        frame: renderer.info.render.frame,
      },
      memory: {
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      },
      renderCpuMs: +lastRenderCpuMs.toFixed(2),
      avgRenderCpuMs: +avgRenderCpuMs.toFixed(2),
      tickCpuMs: +lastTickCpuMs.toFixed(2),
      avgTickCpuMs: +avgTickCpuMs.toFixed(2),
      subsystemsMs: {
        engine: +lastEngineMs.toFixed(2),
        courtSync: +lastCourtSyncMs.toFixed(2),
        charUpdate: +lastCharUpdateMs.toFixed(2),
        terrainWetness: +lastTerrainWetnessMs.toFixed(2),
        windUpdate: +lastWindUpdateMs.toFixed(2),
        atmoSync: +lastAtmoSyncMs.toFixed(2),
        worldEnvUpdate: +lastWorldEnvUpdateMs.toFixed(2),
        particleUpdate: +lastParticleUpdateMs.toFixed(2),
        cameraControls: +lastCameraControlsMs.toFixed(2),
        calloutOverlay: +lastCalloutOverlayMs.toFixed(2),
        avgCharUpdate: +avgCharUpdateMs.toFixed(2),
        avgWorldEnvUpdate: +avgWorldEnvUpdateMs.toFixed(2),
        avgCourtSync: +avgCourtSyncMs.toFixed(2),
        avgWindUpdate: +avgWindUpdateMs.toFixed(2),
        avgParticleUpdate: +avgParticleUpdateMs.toFixed(2),
      },
      visibility: sceneAudit.visibility,
      shadows: sceneAudit.shadows,
      hairLOD: {
        totalHairTriangles: glbChars.getTotalHairTriangles(),
        characterStats: glbChars.getHairLodStats(),
      },
      characterRenderingCost: {
        lastCharUpdateMs: +lastCharUpdateMs.toFixed(2),
        avgCharUpdateMs: +avgCharUpdateMs.toFixed(2),
      },
      fpsNormalization: {
        targetFps: 60,
        currentFps: +(1000 / Math.max(1, avgRafDeltaMs)).toFixed(1),
        avgFrameIntervalMs: +avgRafDeltaMs.toFixed(2),
        appliedPixelRatio,
        adaptiveDprCap,
        isPerformanceStressed: avgTickCpuMs > 16.6 || avgRafDeltaMs > 22.0,
      },
      customSlots: glbChars.getCustomSlotDiagnostics(),
      topTriangleBatches: sceneAudit.topTriangleBatches,
      graphicsCounters: {
        applyGraphicsSettingsCalls,
        setPixelRatioCalls,
        setSizeCalls,
        shadowTraversalCalls,
      },
      phase2Counters: {
        syncVenueAtmosphereCalls,
        applyAtmosphereCalls,
        terrainWetness: getTerrainWetnessCounters(terrainGroup),
        court: court3D.getPerfCounters(),
        frameCount: renderer.info.render.frame,
      },
      assets: getAssetLoadMetrics(),
      pf01b: perfStore.getLiveSnapshot(),
    };
  };
  (window as unknown as { __sonkoPerfReport?: () => unknown }).__sonkoPerfReport = () =>
    perfStore.buildExportReport();

  perfStore.recordSceneInitComplete(performance.now() - perfMountStartMs);
  options.onReady?.();
  tick();

  const setPose = (pose: CharacterViewportPose) => {
    glbChars.setPose(pose);
  };

  const setSpeechState = (state: SpeechState) => {
    glbChars.setSpeechState(state);
  };

  let customSurfaceTextures: THREE.Texture[] = [];
  const disposeCustomSurfaceTextures = () => {
    for (const tex of customSurfaceTextures) {
      if (!isSharedResource(tex)) tex.dispose();
    }
    customSurfaceTextures = [];
  };

  const configureRepeatingTexture = (tex: THREE.Texture, isColor: boolean) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(4, Math.max(1, maxAniso));
    tex.needsUpdate = true;
    return tex;
  };

  const loadSlotGLBFromUrl = async (
    slot: ModelSlotId,
    url: string,
    appearance?: CharacterAppearance,
    meta?: {
      assetType?: 'model' | 'surface-textures';
      textureSet?: SurfaceTextureSet;
      fileNameHint?: string;
    }
  ): Promise<{ animations: string[]; hasSkeleton: boolean }> => {
    if (slot === 'stone') {
      const gltf = await load3DModelFromUrl(url, meta?.fileNameHint);
      if (disposed) {
        disposeLoadedModel(gltf.scene);
        return { animations: [], hasSkeleton: false };
      }

      const stoneScene = gltf.scene;
      stoneScene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(stoneScene);
      const size = box.getSize(new THREE.Vector3());
      const maxSpan = Math.max(0.001, size.x, size.z, size.y);
      const scale = 0.145 / maxSpan;
      stoneScene.scale.multiplyScalar(scale);
      stoneScene.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(stoneScene);
      const center = scaledBox.getCenter(new THREE.Vector3());
      stoneScene.position.set(-center.x, -scaledBox.min.y - 0.004, -center.z);

      const wrapper = new THREE.Group();
      wrapper.add(stoneScene);
      court3D.setCustomStoneModel(wrapper);
      glbChars.setCustomHandStoneModel(wrapper);
      disposeLoadedModel(wrapper);
      return {
        animations: gltf.animations.map((c) => c.name || 'Clip'),
        hasSkeleton: false,
      };
    }

    if (slot === 'surface') {
      const texLoader = new THREE.TextureLoader();
      const loadTex = async (tUrl: string | undefined, isColor: boolean) => {
        if (!tUrl) return null;
        const t = await texLoader.loadAsync(tUrl);
        configureRepeatingTexture(t, isColor);
        return t;
      };

      if (meta?.assetType === 'surface-textures' && meta.textureSet) {
        const [albedo, normal, roughness, ao] = await Promise.all([
          loadTex(meta.textureSet.albedo, true),
          loadTex(meta.textureSet.normal, false),
          loadTex(meta.textureSet.roughness, false),
          loadTex(meta.textureSet.ao, false),
        ]);
        if (disposed) {
          albedo?.dispose();
          normal?.dispose();
          roughness?.dispose();
          ao?.dispose();
          return { animations: [], hasSkeleton: false };
        }
        disposeCustomSurfaceTextures();
        const nextList: THREE.Texture[] = [];
        for (const t of [albedo, normal, roughness, ao]) {
          if (t) nextList.push(t);
        }
        customSurfaceTextures = nextList;
        applyCompoundTerrainSurface(terrainGroup, { albedo, normal, roughness, ao });
        return { animations: [], hasSkeleton: false };
      }

      // .glb / .gltf / .usdz surface asset: extract PBR maps onto MurramCourtyardGround
      const gltf = await load3DModelFromUrl(url, meta?.fileNameHint);
      if (disposed) {
        disposeLoadedModel(gltf.scene);
        return { animations: [], hasSkeleton: false };
      }

      const extracted: CustomTerrainMaps = {};
      gltf.scene.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const m = (child as THREE.Mesh).material;
        const mat = Array.isArray(m) ? m[0] : m;
        if (mat instanceof THREE.MeshStandardMaterial) {
          if (!extracted.albedo && mat.map) extracted.albedo = configureRepeatingTexture(mat.map, true);
          if (!extracted.normal && mat.normalMap) extracted.normal = configureRepeatingTexture(mat.normalMap, false);
          if (!extracted.roughness && mat.roughnessMap) extracted.roughness = configureRepeatingTexture(mat.roughnessMap, false);
          if (!extracted.ao && mat.aoMap) extracted.ao = configureRepeatingTexture(mat.aoMap, false);
        }
      });

      disposeCustomSurfaceTextures();
      customSurfaceTextures = [extracted.albedo, extracted.normal, extracted.roughness, extracted.ao].filter(
        (t): t is THREE.Texture => Boolean(t)
      );
      if (customSurfaceTextures.length > 0) {
        applyCompoundTerrainSurface(terrainGroup, extracted);
      }
      return { animations: [], hasSkeleton: false };
    }

    if (appearance) {
      slotSavedAppearances.set(slot, appearance);
    }
    const custom = slot === 'kato' ? player0CustomColors : undefined;
    return glbChars.loadSlotFromUrl(slot, url, appearance, custom, meta?.fileNameHint);
  };

  const updateSlotAppearance = (slot: ModelSlotId, appearance: CharacterAppearance) => {
    slotSavedAppearances.set(slot, appearance);
    if (slot !== 'prop' && slot !== 'stone' && slot !== 'surface' && glbChars.isUsingBuiltIn(slot)) {
      writeBuiltInAppearance(slot, appearance);
    }
    if (slot === 'kato' && appearance.outfitStyle !== 'original') {
      // Allow Studio's fabric preset to take precedence when chosen explicitly
      player0CustomColors = undefined;
    }
    const custom = slot === 'kato' ? player0CustomColors : undefined;
    glbChars.updateAppearance(slot, appearance, custom);
  };

  const clearSlotGLB = (slot: ModelSlotId) => {
    if (slot === 'stone') {
      court3D.setCustomStoneModel(null);
      glbChars.setCustomHandStoneModel(null);
      return;
    }
    if (slot === 'surface') {
      disposeCustomSurfaceTextures();
      applyCompoundTerrainSurface(terrainGroup, null);
      return;
    }
    slotSavedAppearances.delete(slot);
    if (slot !== 'prop') {
      clearBuiltInAppearance(slot);
    }
    glbChars.clearSlot(slot, true);
    if (slot === 'kato' && player0CustomColors) {
      glbChars.updateAppearance(
        'kato',
        { skinTone: 'original', outfitStyle: 'original', shoeStyle: 'original' },
        player0CustomColors
      );
    }
  };

  const updateCosmetics = (cosmetics: EngineCosmetics) => {
    currentLobbyPreview = cosmetics.lobbyPreview;
    if (cosmetics.previewPeriod) {
      daylightOverride = cosmetics.previewPeriod;
    }
    if (cosmetics.weatherMode) {
      weatherMode = cosmetics.weatherMode;
    }
    engine.updateCosmetics(cosmetics);
    traditionalSandbox.setVenue(engine.getActiveVenue(), engine.getWeatherCondition());
    glbChars.updateHandStoneSpec(getStoneSpec(cosmetics.equippedStone));

    if (
      cosmetics.avatar.primaryColor !== lastAppliedAvatarPrimary ||
      cosmetics.avatar.accentColor !== lastAppliedAvatarAccent
    ) {
      lastAppliedAvatarPrimary = cosmetics.avatar.primaryColor;
      lastAppliedAvatarAccent = cosmetics.avatar.accentColor;
      player0CustomColors = {
        primaryColor: cosmetics.avatar.primaryColor,
        accentColor: cosmetics.avatar.accentColor,
      };
      const katoApp = slotSavedAppearances.get('kato') ?? {
        skinTone: 'original',
        outfitStyle: 'original',
        shoeStyle: 'original',
      };
      glbChars.updateAppearance('kato', katoApp, player0CustomColors);
    }

    const nextPlace: WorldPlaceId = cosmetics.previewPlace ?? 'kampala_compound';
    if (nextPlace !== currentWorldPlace) {
      currentWorldPlace = nextPlace;
      syncPlaceVisuals(nextPlace);
      applyTerrainWeatherWetness(terrainGroup, smoothedWetness);
    }

    syncVenueAtmosphere();
  };

  const hydratedBlobUrls: string[] = [];

  // Hydrate curated Blender GLB / glTF / ZIP models from server manifest AND IndexedDB fallback
  const customSlotsPromise = (async () => {
    await glbChars.builtInReadyPromise;
    if (disposed) return;
    const loadedSlots = new Set<string>();
    try {
      const res = await fetch('/api/models');
      if (res.ok && !disposed) {
        const data = (await res.json()) as {
          slots?: Partial<
            Record<
              ModelSlotId,
              {
                url?: string;
                originalName?: string;
                fileExists?: boolean;
                appearance?: CharacterAppearance;
                assetType?: 'model' | 'surface-textures';
                textureSet?: SurfaceTextureSet;
              }
            >
          >;
        };
        if (data.slots && !disposed) {
          for (const [slotKey, entry] of Object.entries(data.slots)) {
            if (entry?.url && entry.fileExists !== false) {
              try {
                await loadSlotGLBFromUrl(slotKey as ModelSlotId, entry.url, entry.appearance, {
                  assetType: entry.assetType,
                  textureSet: entry.textureSet,
                  fileNameHint: entry.originalName,
                });
                loadedSlots.add(slotKey);
              } catch {
                // Keep built-in character intact if custom file cannot be parsed
              }
            }
          }
        }
      }
    } catch {
      // Optional server hydration
    }

    if (disposed || !options.allowLocalCreatorOverrides) return;

    try {
      const idbSlots = await getAllPersistedSlotsFromIDB();
      for (const rec of idbSlots) {
        if (disposed) break;
        if (loadedSlots.has(rec.slot)) continue;
        try {
          if (rec.sourceKind === 'upload-blob' && rec.blob) {
            const objUrl = URL.createObjectURL(rec.blob);
            hydratedBlobUrls.push(objUrl);
            await loadSlotGLBFromUrl(rec.slot, objUrl, rec.appearance, {
              assetType: rec.assetType,
              fileNameHint: rec.originalName || rec.fileName,
            });
            loadedSlots.add(rec.slot);
          } else if (rec.sourceKind === 'asset-ref' && rec.assetUrl) {
            await loadSlotGLBFromUrl(rec.slot, rec.assetUrl, rec.appearance, {
              assetType: rec.assetType,
              textureSet: rec.textureSet,
              fileNameHint: rec.originalName || rec.fileName,
            });
            loadedSlots.add(rec.slot);
          }
        } catch {
          // Keep built-in character intact on error
        }
      }
    } catch {
      // Optional IDB hydration
    }
  })();

  initialAssetPromises.push(
    loadTracker.trackPromise('custom_slots', 'Loading Player Characters...', customSlotsPromise, 2.0)
  );

  let loadTimeoutId: number | null = window.setTimeout(() => {
    if (!disposed) {
      loadTracker.finish();
    }
  }, 14000);

  void Promise.allSettled(initialAssetPromises).then(async () => {
    if (loadTimeoutId !== null) {
      window.clearTimeout(loadTimeoutId);
      loadTimeoutId = null;
    }
    if (disposed) return;
    if (!isLowSpec) {
      try {
        if (typeof renderer.compileAsync === 'function') {
          await renderer.compileAsync(scene, camera);
        } else {
          renderer.compile(scene, camera);
        }
      } catch {
        try {
          renderer.compile(scene, camera);
        } catch {
          // Safe shader pre-warm fallback
        }
      }
    }
    if (disposed) return;
    loadTracker.completeTask('shader_compile');
    requestAnimationFrame(() => {
      if (!disposed) {
        loadTracker.finish();
      }
    });
  });

  const exportGLB = () =>
    new Promise<Blob>((resolve, reject) => {
      const exporter = new GLTFExporter();
      exporter.parse(
        worldGroup,
        (result) => {
          if (result instanceof ArrayBuffer) {
            resolve(new Blob([result], { type: 'model/gltf-binary' }));
          } else {
            resolve(new Blob([JSON.stringify(result)], { type: 'application/json' }));
          }
        },
        (err) => reject(err),
        { binary: true }
      );
    });

  const dispose = () => {
    const tDispose0 = performance.now();
    const geometriesBefore = renderer.info.memory.geometries;
    const texturesBefore = renderer.info.memory.textures;
    disposed = true;
    if (loadTimeoutId !== null) {
      window.clearTimeout(loadTimeoutId);
      loadTimeoutId = null;
    }
    loadTracker.dispose();
    delete (window as unknown as { __sonkoPerf?: unknown }).__sonkoPerf;
    delete (window as unknown as { __sonkoPerfReport?: unknown }).__sonkoPerfReport;
    for (const u of hydratedBlobUrls) {
      URL.revokeObjectURL(u);
    }
    hydratedBlobUrls.length = 0;
    cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
    renderer.domElement.removeEventListener('webglcontextlost', onWebglContextLost);
    renderer.domElement.removeEventListener('webglcontextrestored', onWebglContextRestored);
    renderer.domElement.removeEventListener('pointermove', onPointerMove);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onWindowBlur);
    resizeObserver.disconnect();
    engine.dispose();
    court3D.dispose();
    glbChars.dispose();
    archGroup.userData.__disposed = true;
    const archExtraTex = archGroup.userData.__extraTextures as THREE.Texture[] | undefined;
    if (archExtraTex) {
      for (const t of archExtraTex) t.dispose();
    }
    const archExtraGeos = archGroup.userData.__extraGeos as Set<THREE.BufferGeometry> | THREE.BufferGeometry[] | undefined;
    if (archExtraGeos) {
      for (const g of archExtraGeos) g.dispose();
    }
    const archExtraMats = archGroup.userData.__extraMats as Set<THREE.Material> | THREE.Material[] | undefined;
    if (archExtraMats) {
      for (const m of archExtraMats) m.dispose();
    }
    pineForest.dispose();
    vegetation.dispose();
    compoundProps.dispose();
    distantWorld.dispose();
    murramRoads.dispose();
    worldEnvs.dispose();
    (terrainGroup.userData.__stonePlazaTex as THREE.Texture | undefined)?.dispose();
    disposeCustomSurfaceTextures();
    controls.dispose();
    envTex?.dispose();
    textures.disposeAll();

    scene.traverse((obj) => {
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
    moteGeo.dispose();
    moteMat.dispose();
    mistGeo.dispose();
    mistMat.dispose();
    mistSpriteTex.dispose();
    calloutNodes.clear();
    speechNodes.clear();
    calloutHost.remove();

    renderer.dispose();
    if (renderer.domElement.parentElement === container) {
      container.removeChild(renderer.domElement);
    }
    perfStore.recordSceneDispose(performance.now() - tDispose0, geometriesBefore, texturesBefore);
  };

  return {
    engine,
    setCameraPreset,
    setDaylight,
    setWeatherMode,
    setPose,
    setSpeechState,
    applyGraphicsSettings,
    updateCosmetics,
    setGameCallbacks: (onHud, onComplete) => engine.setCallbacks(onHud, onComplete),
    exportGLB,
    loadSlotGLBFromUrl,
    updateSlotAppearance,
    clearSlotGLB,
    setOpenWorldRoam,
    setRoamMode,
    getRoamMode: () => roamMode,
    setRoamPadVector,
    interactCompanion: (slot, emotion, durationSec, emoteMode) =>
      engine.triggerCompanionReaction(slot, emotion, durationSec, emoteMode),
    traditionalSandbox,
    dispose,
  };
}

import * as THREE from 'three';
import {
  type ChalkSymbolId,
  type CourtTopologySpec,
  getRegionVisualLabelPoint,
  type KiiyambiZoneSpec,
  type Point2D,
  type TraditionalHouseMarkingSpec,
} from '../game/architecture/courtTopology';
import {
  getStoneSpec,
  WorldPlaceId,
} from '../game/progression';
import {
  CourtSize,
  CourtSquare,
  CourtVenueId,
  LandingPreviewMode,
  normalizeVenueId,
  StencilId,
  StoneId,
  WeatherCondition,
} from '../game/types';
import { WEATHER_SPECS } from '../game/weather';
import {
  type CourtSpatialContext,
  DEFAULT_COURT_TRANSFORM,
  normalizeCourtTransform,
  projectCourtLocalToWorld,
  projectCourtNormalizedToWorld,
} from './locationDefinition';
import { groundHeightAt } from './terrain';
import { SHARED_TREE_WIND_STATE } from './treeWind';
import { createWeatherTextureBundle, WeatherTextureBundle } from './weatherTextures';
import { cloneObjectWithOwnedResources, disposeLoadedModel } from './modelLoader';

export const COURT_WORLD_CENTER_X = DEFAULT_COURT_TRANSFORM.centerX;
export const COURT_WORLD_CENTER_Z = DEFAULT_COURT_TRANSFORM.centerZ;
export const COURT_WORLD_WIDTH = 2.6;
export const COURT_WORLD_LENGTH = 6.8;

export function courtNormalizedToWorld(nx: number, ny: number): { x: number; z: number } {
  return {
    x: COURT_WORLD_CENTER_X + (nx - 0.5) * COURT_WORLD_WIDTH,
    z: COURT_WORLD_CENTER_Z + (ny - 0.5) * COURT_WORLD_LENGTH,
  };
}

export function worldToCourtNormalized(wx: number, wz: number): { nx: number; ny: number } {
  return {
    nx: 0.5 + (wx - COURT_WORLD_CENTER_X) / COURT_WORLD_WIDTH,
    ny: 0.5 + (wz - COURT_WORLD_CENTER_Z) / COURT_WORLD_LENGTH,
  };
}

export interface TraditionalCourtPreviewRenderData {
  topology: CourtTopologySpec;
  regionHouses: Record<string, TraditionalHouseMarkingSpec>;
  kiiyambiZones?: KiiyambiZoneSpec[];
  highlightRegionIds?: string[];
  targetRegionId?: string | null;
  foulRegionId?: string | null;
  showStartAndExitMarkers?: boolean;
}

export interface CourtRenderSyncState {
  courtSize: CourtSize;
  venue: CourtVenueId;
  squares: CourtSquare[];
  houses: Record<number, 0 | 1>;
  playerColors: [string, string];
  playerAccents: [string, string];
  playerStencils: [StencilId, StencilId];
  puddleSquares: number[];
  targetSquareId: number;
  highlightSquareIds: number[];
  foulSquareId: number | null;
  foulFlashTimer: number;
  stoneId: StoneId;
  stoneInWorld: boolean;
  stoneNx: number;
  stoneNy: number;
  stoneZLift: number;
  stoneRot: number;
  showAimArc: boolean;
  aimStartNx: number;
  aimStartNy: number;
  aimLandNx: number;
  aimLandNy: number;
  windX: number;
  isClaimAim: boolean;
  weatherCondition?: WeatherCondition;
  aimPreviewMode?: LandingPreviewMode;
  aimArcFraction?: number;
  forceNight?: boolean;
  /** Optional polygon-based Traditional SONKO / preview overlay; leaves digital mode 100% untouched when absent */
  traditionalPreview?: TraditionalCourtPreviewRenderData | null;
}

interface DustParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: THREE.Color;
}

const MAX_DUST = 96;
const AIM_ARC_SEGMENTS = 14;
const FIREFLY_COUNT = 34;
const RAIN_COUNT = 440;
const SPLASH_COUNT = 36;

const _padBaseColor = new THREE.Color();
const _padWetDarkColor = new THREE.Color('#4a3529');

interface RainSplash {
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  scale: number;
}

export class SonkoCourt3D {
  public readonly group = new THREE.Group();

  // Textured Court Arena Pad (frames court cleanly in Park, Market, Sand & Festival worlds)
  private courtPadMesh: THREE.Mesh;
  private courtPadMat: THREE.MeshStandardMaterial;
  private courtPadRimMesh: THREE.Mesh;
  private courtPadBaseColorHex = '#9c785c';
  private padTex: THREE.Texture;
  private padAlphaTex: THREE.CanvasTexture;
  public readonly padTexReady: Promise<void>;

  // Dynamic chalk pitch canvas
  private chalkCanvas: HTMLCanvasElement;
  private chalkCtx: CanvasRenderingContext2D;
  private chalkTex: THREE.CanvasTexture;
  private chalkMat: THREE.MeshStandardMaterial;
  private chalkMesh: THREE.Mesh;

  // Explicit change-detection caches (zero JSON.stringify / per-frame heap allocs)
  private boardInitialized = false;
  private cachedBoardCourtSize: CourtSize | 0 = 0;
  private cachedBoardVenue: CourtVenueId | '' = '';
  private cachedBoardSquaresRef: CourtSquare[] | null = null;
  private cachedBoardTargetSquareId = -1;
  private cachedBoardFoulSquareId: number | null = null;
  private cachedBoardFoulActive = false;
  private cachedPlayerColors: [string, string] = ['', ''];
  private cachedPlayerAccents: [string, string] = ['', ''];
  private cachedPlayerStencils: [StencilId | '', StencilId | ''] = ['', ''];
  private cachedHouseOwners: Array<0 | 1 | undefined> = [];
  private cachedHighlightSquareIds: number[] = [];
  private cachedTraditionalSignature = '';
  private cachedTradPreviewRef: TraditionalCourtPreviewRenderData | null = null;

  private puddlesInitialized = false;
  private cachedPuddleCourtSize: CourtSize | 0 = 0;
  private cachedPuddleSquaresRef: CourtSquare[] | null = null;
  private cachedPuddleIds: number[] = [];

  // Playable 3D River Stone (Ejjinja)
  private stoneGroup = new THREE.Group();
  private stoneBodyMesh: THREE.Mesh;
  private stoneMotifMesh: THREE.Mesh;
  private customStoneNode: THREE.Object3D | null = null;
  private stoneShadowMesh: THREE.Mesh;
  private lastStoneId: StoneId | '' = '';

  // 3D Aiming Arc & Target Landing Ring
  private aimGroup = new THREE.Group();
  private aimBeads: THREE.Mesh[] = [];
  private targetRingMesh: THREE.Mesh;
  private targetRingInnerMesh: THREE.Mesh;

  // Dynamic puddles mesh group & procedural weather textures
  private weatherTextures: WeatherTextureBundle;
  private rippleTimeUniform = { value: 0 };
  private rainIntensityUniform = { value: 0 };
  private puddlesGroup = new THREE.Group();
  private puddleGeoCache: THREE.BufferGeometry;
  private puddleMat: THREE.MeshPhysicalMaterial;

  // 3D Murram dust & splash particles
  private dustParticles: DustParticle[] = [];
  private dustInstanced: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();

  // Night lanterns & fireflies (Ndere)
  private activePlace: WorldPlaceId = 'kampala_compound';
  private nightGroup = new THREE.Group();
  private nightLanternRigGroup = new THREE.Group();
  private lanternLights: THREE.PointLight[] = [];
  private lanternBulbMat: THREE.MeshStandardMaterial;
  private fireflyGeo: THREE.BufferGeometry;
  private fireflyMat: THREE.PointsMaterial;
  private fireflyPhase = new Float32Array(FIREFLY_COUNT);
  private fireflyAccum = 0;

  // Dynamic slanted rain streaks & ground splash rings
  private rainGroup = new THREE.Group();
  private rainGeo: THREE.BufferGeometry;
  private rainMat: THREE.LineBasicMaterial;
  private rainLines: THREE.LineSegments;
  private rainPos: Float32Array;
  private rainDropX = new Float32Array(RAIN_COUNT);
  private rainDropY = new Float32Array(RAIN_COUNT);
  private rainDropZ = new Float32Array(RAIN_COUNT);
  private rainVel = new Float32Array(RAIN_COUNT);
  private rainLen = new Float32Array(RAIN_COUNT);
  private splashInstanced: THREE.InstancedMesh;
  private splashMat: THREE.MeshBasicMaterial;
  private splashes: RainSplash[] = [];
  private weatherIntensitySmoothed = 0;
  private wetnessSmoothed = 0;
  private dynamicWeatherEnabled = true;

  // Per-frame dirty caches for wetness, stone, and aim arc
  private lastAppliedWetness = -1;
  private lastAppliedPadVisible = false;
  private lastAppliedPadColorHex = '';
  private lastStonePoseValid = false;
  private lastStoneNx = Number.NaN;
  private lastStoneNy = Number.NaN;
  private lastStoneZLift = Number.NaN;
  private lastStoneRot = Number.NaN;
  private lastStonePlace: WorldPlaceId | '' = '';
  private lastAimValid = false;
  private lastAimStartNx = Number.NaN;
  private lastAimStartNy = Number.NaN;
  private lastAimLandNx = Number.NaN;
  private lastAimLandNy = Number.NaN;
  private lastAimWindX = Number.NaN;
  private lastAimClaim = false;
  private lastAimPlace: WorldPlaceId | '' = '';
  private lastAimPreviewMode: LandingPreviewMode | '' = '';
  private lastAimArcFraction = Number.NaN;

  // Injected spatial context (decoupled from Kampala world center & terrain)
  private spatialContext: CourtSpatialContext = {
    transform: { ...DEFAULT_COURT_TRANSFORM },
    heightAt: groundHeightAt,
  };
  private padGeo: THREE.PlaneGeometry;
  private rimGeo: THREE.PlaneGeometry;
  private chalkGeo: THREE.PlaneGeometry;
  private padLocalXZ: Float32Array;
  private rimLocalXZ: Float32Array;
  private chalkLocalXZ: Float32Array;
  private lanternRigItems: Array<{ obj: THREE.Object3D; localX: number; localY: number; localZ: number }> = [];
  private fireflyPoints: THREE.Points | null = null;

  // Phase 2 perf counters
  private syncCalls = 0;
  private boardKeySerializations = 0;
  private boardRedraws = 0;
  private puddleRebuilds = 0;
  private wetnessMaterialWrites = 0;
  private aimArcRecomputes = 0;

  constructor(private maxAnisotropy: number, private isSoftwareGl: boolean) {
    this.group.name = 'SonkoDynamicCourt3D';
    this.weatherTextures = createWeatherTextureBundle(maxAnisotropy);

    // 0. Textured Court Arena Pad (uses uploaded ground/veranda surface texture)
    let resolvePadTex!: () => void;
    this.padTexReady = new Promise<void>((res) => {
      resolvePadTex = res;
    });
    this.padTex = new THREE.TextureLoader().load(
      '/assets/textures/veranda_surface.jpg',
      (t) => {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(1.8, 4.2);
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = Math.min(16, Math.max(1, maxAnisotropy));
        t.needsUpdate = true;
        resolvePadTex();
      },
      undefined,
      () => resolvePadTex()
    );
    const padAlphaCanvas = document.createElement('canvas');
    padAlphaCanvas.width = 256;
    padAlphaCanvas.height = 512;
    const paCtx = padAlphaCanvas.getContext('2d')!;
    paCtx.fillStyle = '#000000';
    paCtx.fillRect(0, 0, 256, 512);
    const edgeGrad = paCtx.createRadialGradient(128, 256, 70, 128, 256, 252);
    edgeGrad.addColorStop(0, '#ffffff');
    edgeGrad.addColorStop(0.72, '#ebebeb');
    edgeGrad.addColorStop(0.92, '#555555');
    edgeGrad.addColorStop(1, '#000000');
    paCtx.fillStyle = edgeGrad;
    paCtx.fillRect(0, 0, 256, 512);
    this.padAlphaTex = new THREE.CanvasTexture(padAlphaCanvas);
    this.padAlphaTex.needsUpdate = true;

    const extractLocalXZ = (geo: THREE.PlaneGeometry): Float32Array => {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const out = new Float32Array(pos.count * 2);
      for (let i = 0; i < pos.count; i++) {
        out[i * 2] = pos.getX(i);
        out[i * 2 + 1] = pos.getZ(i);
      }
      return out;
    };

    this.padGeo = new THREE.PlaneGeometry(COURT_WORLD_WIDTH + 0.85, COURT_WORLD_LENGTH + 0.85, 24, 56);
    this.padGeo.rotateX(-Math.PI / 2);
    this.padLocalXZ = extractLocalXZ(this.padGeo);

    this.courtPadMat = new THREE.MeshStandardMaterial({
      map: this.padTex,
      alphaMap: this.padAlphaTex,
      transparent: true,
      opacity: 0.94,
      color: '#9c785c',
      roughness: 0.92,
      metalness: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.courtPadMesh = new THREE.Mesh(this.padGeo, this.courtPadMat);
    this.courtPadMesh.name = 'CourtSurfacePad';
    this.courtPadMesh.receiveShadow = true;
    this.courtPadMesh.visible = false;
    this.group.add(this.courtPadMesh);

    this.rimGeo = new THREE.PlaneGeometry(COURT_WORLD_WIDTH + 0.76, COURT_WORLD_LENGTH + 0.76, 16, 40);
    this.rimGeo.rotateX(-Math.PI / 2);
    this.rimLocalXZ = extractLocalXZ(this.rimGeo);
    this.courtPadRimMesh = new THREE.Mesh(
      this.rimGeo,
      new THREE.MeshStandardMaterial({ color: '#40291b', roughness: 0.96, metalness: 0.0, visible: false })
    );
    this.courtPadRimMesh.name = 'CourtBorderFrame';
    this.courtPadRimMesh.receiveShadow = true;
    this.courtPadRimMesh.visible = false;
    this.group.add(this.courtPadRimMesh);

    // 1. Dynamic Chalk Overlay Mesh conforming above terrain & court pad
    this.chalkCanvas = document.createElement('canvas');
    this.chalkCanvas.width = isSoftwareGl ? 384 : 512;
    this.chalkCanvas.height = isSoftwareGl ? 768 : 1024;
    this.chalkCtx = this.chalkCanvas.getContext('2d')!;
    this.chalkTex = new THREE.CanvasTexture(this.chalkCanvas);
    this.chalkTex.colorSpace = THREE.SRGBColorSpace;
    this.chalkTex.anisotropy = isSoftwareGl ? 1 : Math.min(8, Math.max(1, maxAnisotropy));

    this.chalkGeo = new THREE.PlaneGeometry(COURT_WORLD_WIDTH, COURT_WORLD_LENGTH, 28, 64);
    this.chalkGeo.rotateX(-Math.PI / 2);
    this.chalkLocalXZ = extractLocalXZ(this.chalkGeo);

    this.chalkMat = new THREE.MeshStandardMaterial({
      map: this.chalkTex,
      transparent: true,
      opacity: 0.78,
      roughness: 0.94,
      metalness: 0.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.chalkMesh = new THREE.Mesh(this.chalkGeo, this.chalkMat);
    this.chalkMesh.name = 'DynamicChalkCourtMesh';
    this.chalkMesh.renderOrder = 3;
    this.chalkMesh.receiveShadow = true;
    this.group.add(this.chalkMesh);

    // 2. Sculpted 3D Ejjinja River Stone (rendered cleanly above court chalk)
    const sGeo = new THREE.CylinderGeometry(0.068, 0.074, 0.025, 22);
    sGeo.scale(1.18, 1.0, 0.94);
    this.stoneBodyMesh = new THREE.Mesh(
      sGeo,
      new THREE.MeshStandardMaterial({ color: '#8A817C', roughness: 0.56, metalness: 0.06 })
    );
    this.stoneBodyMesh.castShadow = !isSoftwareGl;
    this.stoneBodyMesh.receiveShadow = true;
    this.stoneBodyMesh.renderOrder = 5;
    this.stoneGroup.add(this.stoneBodyMesh);

    const motifGeo = new THREE.TorusGeometry(0.034, 0.0045, 8, 20);
    motifGeo.rotateX(Math.PI / 2);
    this.stoneMotifMesh = new THREE.Mesh(
      motifGeo,
      new THREE.MeshBasicMaterial({ color: '#FBBF24' })
    );
    this.stoneMotifMesh.position.y = 0.013;
    this.stoneMotifMesh.renderOrder = 5;
    this.stoneGroup.add(this.stoneMotifMesh);
    this.stoneGroup.renderOrder = 5;

    const shGeo = new THREE.CircleGeometry(0.085, 16);
    shGeo.rotateX(-Math.PI / 2);
    this.stoneShadowMesh = new THREE.Mesh(
      shGeo,
      new THREE.MeshBasicMaterial({
        color: '#190a05',
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
    this.stoneShadowMesh.renderOrder = 4;
    this.group.add(this.stoneShadowMesh);
    this.group.add(this.stoneGroup);

    // 3. 3D Aiming Beads & Predicted Landing Ring
    const beadGeo = new THREE.SphereGeometry(0.022, 10, 8);
    const beadMat = new THREE.MeshBasicMaterial({
      color: '#FDE047',
      transparent: true,
      opacity: 0.9,
    });
    for (let i = 0; i < AIM_ARC_SEGMENTS; i++) {
      const m = new THREE.Mesh(beadGeo, beadMat);
      this.aimGroup.add(m);
      this.aimBeads.push(m);
    }

    const ringGeo = new THREE.RingGeometry(0.11, 0.145, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.targetRingMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: '#FBBF24',
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.aimGroup.add(this.targetRingMesh);

    const innerRingGeo = new THREE.CircleGeometry(0.045, 20);
    innerRingGeo.rotateX(-Math.PI / 2);
    this.targetRingInnerMesh = new THREE.Mesh(
      innerRingGeo,
      new THREE.MeshBasicMaterial({
        color: '#FEF08A',
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      })
    );
    this.aimGroup.add(this.targetRingInnerMesh);
    this.group.add(this.aimGroup);

    // 4. Reflective Rain & Dew Puddles (procedural irregular alpha/normal/roughness PBR + live raindrop ripples)
    this.puddleGeoCache = new THREE.PlaneGeometry(0.92, 0.92);
    this.puddleGeoCache.rotateX(-Math.PI / 2);
    this.puddleMat = new THREE.MeshPhysicalMaterial({
      map: this.weatherTextures.puddleAlbedo,
      alphaMap: this.weatherTextures.puddleAlpha,
      normalMap: this.weatherTextures.puddleNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: this.weatherTextures.puddleRoughness,
      color: '#ffffff',
      roughness: 1.0,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.5,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const uRippleTime = this.rippleTimeUniform;
    const uRainIntensity = this.rainIntensityUniform;
    this.puddleMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRippleTime = uRippleTime;
      shader.uniforms.uRainIntensity = uRainIntensity;
      shader.vertexShader =
        `varying vec2 vPuddleUv;\n` +
        shader.vertexShader.replace(
          '#include <uv_vertex>',
          `
          #include <uv_vertex>
          vPuddleUv = uv;
          `
        );
      shader.fragmentShader =
        `varying vec2 vPuddleUv;\nuniform float uRippleTime;\nuniform float uRainIntensity;\n` +
        shader.fragmentShader.replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          if (uRainIntensity > 0.04) {
            vec2 rp1 = vPuddleUv - vec2(0.42, 0.48);
            float d1 = length(rp1);
            float ph1 = fract(uRippleTime * 0.95);
            float ring1 = sin((d1 - ph1 * 0.45) * 64.0) * exp(-abs(d1 - ph1 * 0.45) * 18.0) * (1.0 - ph1);
            vec2 rp2 = vPuddleUv - vec2(0.62, 0.38);
            float d2 = length(rp2);
            float ph2 = fract(uRippleTime * 0.95 + 0.52);
            float ring2 = sin((d2 - ph2 * 0.45) * 64.0) * exp(-abs(d2 - ph2 * 0.45) * 18.0) * (1.0 - ph2);
            vec2 dir1 = d1 > 0.001 ? rp1 / d1 : vec2(0.0);
            vec2 dir2 = d2 > 0.001 ? rp2 / d2 : vec2(0.0);
            vec2 rippleGrad = (dir1 * ring1 + dir2 * ring2) * uRainIntensity * 0.34;
            normal = normalize(normal + vec3(rippleGrad.x, 0.0, rippleGrad.y));
          }
          `
        );
    };
    this.puddleMat.customProgramCacheKey = () => 'sonko-puddle-ripple-v1';
    this.puddlesGroup.name = 'WeatherCourtPuddles';
    this.group.add(this.puddlesGroup);

    // 5. Instanced 3D Dust & Splash Particles
    const ptGeo = new THREE.DodecahedronGeometry(0.025, 0);
    const ptMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.9,
    });
    this.dustInstanced = new THREE.InstancedMesh(ptGeo, ptMat, MAX_DUST);
    this.dustInstanced.frustumCulled = false;
    for (let i = 0; i < MAX_DUST; i++) {
      this.dustParticles.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.4,
        size: 1,
        color: new THREE.Color('#D68C6B'),
      });
      this.dummy.position.set(0, -10, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.dustInstanced.setMatrixAt(i, this.dummy.matrix);
      this.dustInstanced.setColorAt(i, new THREE.Color('#D68C6B'));
    }
    this.group.add(this.dustInstanced);

    // 6. Ndere Night Lanterns & Fireflies
    this.nightGroup.name = 'NdereLanternsAndFireflies';
    this.nightLanternRigGroup.name = 'CourtVenueNightLanternRig';
    this.nightGroup.add(this.nightLanternRigGroup);
    const lanternPositions: Array<[number, number, number]> = [
      [-1.7, 1.55, 2.5],
      [2.1, 1.55, 0.2],
      [-1.7, 1.55, -2.1],
      [-4.1, 1.9, -1.8],
    ];
    this.lanternBulbMat = new THREE.MeshStandardMaterial({
      color: '#ffdf8e',
      emissive: '#ff9d2e',
      emissiveIntensity: 2.2,
      roughness: 0.25,
    });
    const postMat = new THREE.MeshStandardMaterial({ color: '#432517', roughness: 0.9 });
    const poleGeo = new THREE.CylinderGeometry(0.022, 0.028, 1.55, 8);
    const bulbGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.14, 10);

    lanternPositions.forEach(([wx, ly, wz], idx) => {
      const localX = wx - DEFAULT_COURT_TRANSFORM.centerX;
      const localZ = wz - DEFAULT_COURT_TRANSFORM.centerZ;
      if (idx < 3) {
        const pole = new THREE.Mesh(poleGeo, postMat);
        this.nightLanternRigGroup.add(pole);
        this.lanternRigItems.push({ obj: pole, localX, localY: ly * 0.5, localZ });
      }
      const bulb = new THREE.Mesh(bulbGeo, this.lanternBulbMat);
      this.nightLanternRigGroup.add(bulb);
      this.lanternRigItems.push({ obj: bulb, localX, localY: ly, localZ });
    });

    // 2 balanced warm PointLights cover the full court + surrounding yard cleanly
    // while cutting active dynamic point-light shader work in half.
    const lightConfigs: Array<{ x: number; yOffset: number; z: number; intensity: number }> = [
      { x: -1.55, yOffset: 1.85, z: 1.55, intensity: 4.3 },
      { x: 0.35, yOffset: 1.95, z: -1.45, intensity: 3.9 },
    ];
    for (const lc of lightConfigs) {
      const ptLight = new THREE.PointLight('#ffb74d', lc.intensity, 13.5, 1.45);
      ptLight.castShadow = false;
      this.nightLanternRigGroup.add(ptLight);
      this.lanternLights.push(ptLight);
      this.lanternRigItems.push({
        obj: ptLight,
        localX: lc.x - DEFAULT_COURT_TRANSFORM.centerX,
        localY: lc.yOffset,
        localZ: lc.z - DEFAULT_COURT_TRANSFORM.centerZ,
      });
    }

    this.fireflyGeo = new THREE.BufferGeometry();
    const fPos = new Float32Array(FIREFLY_COUNT * 3);
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      fPos[i * 3] = (Math.sin(i * 13.7) * 0.5) * 8.5;
      fPos[i * 3 + 1] = 0.5 + ((i * 3) % 11) * 0.18;
      fPos[i * 3 + 2] = (Math.cos(i * 17.3) * 0.5) * 9.5;
      this.fireflyPhase[i] = i * 0.77;
    }
    this.fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fPos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: '#fde047',
      size: 0.055,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.fireflyPoints = new THREE.Points(this.fireflyGeo, this.fireflyMat);
    this.nightGroup.add(this.fireflyPoints);
    this.nightGroup.visible = false;
    this.group.add(this.nightGroup);

    // 7. Dynamic Slanted Rain Streaks & Ground Splash Rings
    this.rainGroup.name = 'DynamicWeatherRain';
    this.rainGeo = new THREE.BufferGeometry();
    this.rainPos = new Float32Array(RAIN_COUNT * 2 * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainDropX[i] = (Math.random() - 0.5) * 12;
      this.rainDropY[i] = Math.random() * 6.5;
      this.rainDropZ[i] = (Math.random() - 0.5) * 12;
      this.rainVel[i] = 7.5 + Math.random() * 4.2;
      this.rainLen[i] = 0.24 + Math.random() * 0.22;
    }
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#d4ebf9',
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainGroup.add(this.rainLines);

    const splashGeo = new THREE.RingGeometry(0.022, 0.044, 16);
    splashGeo.rotateX(-Math.PI / 2);
    this.splashMat = new THREE.MeshBasicMaterial({
      color: '#dff2ff',
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.splashInstanced = new THREE.InstancedMesh(splashGeo, this.splashMat, SPLASH_COUNT);
    this.splashInstanced.frustumCulled = false;
    for (let i = 0; i < SPLASH_COUNT; i++) {
      this.splashes.push({
        x: (Math.random() - 0.5) * 6.5 + COURT_WORLD_CENTER_X,
        y: 0,
        z: (Math.random() - 0.5) * 8.5 + COURT_WORLD_CENTER_Z,
        age: Math.random() * 0.45,
        maxAge: 0.34 + Math.random() * 0.2,
        scale: 0.7 + Math.random() * 0.7,
      });
      this.dummy.position.set(0, -10, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.splashInstanced.setMatrixAt(i, this.dummy.matrix);
    }
    this.rainGroup.add(this.splashInstanced);
    this.rainGroup.visible = false;
    this.group.add(this.rainGroup);

    this.reprojectSpatialGeometry();
  }

  public setSpatialContext(ctx: CourtSpatialContext): void {
    this.spatialContext = {
      transform: normalizeCourtTransform(ctx.transform),
      heightAt: ctx.heightAt,
    };
    this.reprojectSpatialGeometry();
  }

  public getSpatialContext(): CourtSpatialContext {
    return {
      transform: { ...this.spatialContext.transform },
      heightAt: this.spatialContext.heightAt,
    };
  }

  private projectSurfaceGeometry(
    geo: THREE.PlaneGeometry,
    localXZ: Float32Array,
    yOffset: number
  ): void {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const { transform, heightAt } = this.spatialContext;
    for (let i = 0; i < pos.count; i++) {
      const lx = localXZ[i * 2];
      const lz = localXZ[i * 2 + 1];
      const w = projectCourtLocalToWorld(lx, lz, transform);
      pos.setXYZ(i, w.x, heightAt(w.x, w.z) + yOffset, w.z);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  }

  private reprojectSpatialGeometry(): void {
    const { transform, heightAt } = this.spatialContext;
    this.projectSurfaceGeometry(this.padGeo, this.padLocalXZ, 0.013);
    this.projectSurfaceGeometry(this.rimGeo, this.rimLocalXZ, 0.011);
    this.projectSurfaceGeometry(this.chalkGeo, this.chalkLocalXZ, 0.025);

    for (const item of this.lanternRigItems) {
      const w = projectCourtLocalToWorld(item.localX, item.localZ, transform);
      item.obj.position.set(w.x, heightAt(w.x, w.z) + item.localY, w.z);
    }

    const baseCenterY = heightAt(transform.centerX, transform.centerZ);
    if (this.fireflyPoints) {
      this.fireflyPoints.position.set(
        transform.centerX - DEFAULT_COURT_TRANSFORM.centerX,
        baseCenterY,
        transform.centerZ - DEFAULT_COURT_TRANSFORM.centerZ
      );
    }
    this.rainLines.position.set(transform.centerX, baseCenterY, transform.centerZ);

    this.puddlesInitialized = false;
    this.lastStonePoseValid = false;
    this.lastAimValid = false;
  }

  public setDynamicWeatherEnabled(enabled: boolean) {
    this.dynamicWeatherEnabled = enabled;
  }

  public setWorldPlace(place: WorldPlaceId) {
    this.activePlace = place;
    // All 5 worlds now provide full seamless PBR ground meshes so chalk renders directly on earth/sand/murram
    this.courtPadMesh.visible = false;
    this.courtPadRimMesh.visible = false;
  }

  private clearCustomStoneNode() {
    if (!this.customStoneNode) return;
    this.stoneGroup.remove(this.customStoneNode);
    disposeLoadedModel(this.customStoneNode);
    this.customStoneNode = null;
  }

  public setCustomStoneModel(normalizedStone: THREE.Object3D | null) {
    this.clearCustomStoneNode();

    if (normalizedStone) {
      const clone = cloneObjectWithOwnedResources(normalizedStone);
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = !this.isSoftwareGl;
          child.receiveShadow = true;
        }
      });
      this.stoneBodyMesh.visible = false;
      this.stoneMotifMesh.visible = false;
      this.customStoneNode = clone;
      this.stoneGroup.add(clone);
    } else {
      this.stoneBodyMesh.visible = true;
      this.stoneMotifMesh.visible = true;
    }
  }

  public spawnBurst(nx: number, ny: number, count: number, colorHex: string) {
    const world = projectCourtNormalizedToWorld(nx, ny, this.spatialContext.transform);
    const gy = this.spatialContext.heightAt(world.x, world.z);
    let spawned = 0;
    for (let i = 0; i < MAX_DUST && spawned < count; i++) {
      const p = this.dustParticles[i];
      if (!p.active) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 0.55 + Math.random() * 1.15;
        p.active = true;
        p.x = world.x;
        p.y = gy + 0.03;
        p.z = world.z;
        p.vx = Math.cos(ang) * spd;
        p.vy = 0.85 + Math.random() * 1.1;
        p.vz = Math.sin(ang) * spd;
        p.life = 0;
        p.maxLife = 0.34 + Math.random() * 0.25;
        p.size = 0.65 + Math.random() * 0.8;
        p.color.set(colorHex);
        spawned++;
      }
    }
  }

  private drawStencil(
    ctx: CanvasRenderingContext2D,
    sq: { x: number; y: number; w: number; h: number },
    stencil: StencilId,
    accent: string
  ) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(sq.x + 6, sq.y + 6, sq.w - 12, sq.h - 12);
    ctx.clip();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.72;
    const cx = sq.x + sq.w / 2;
    const cy = sq.y + sq.h / 2;
    const r = Math.min(sq.w, sq.h) * 0.34;

    if (stencil === 'basket_weave') {
      const step = 22;
      for (let d = -sq.h; d < sq.w + sq.h; d += step) {
        ctx.beginPath();
        ctx.moveTo(sq.x + d, sq.y);
        ctx.lineTo(sq.x + d - sq.h, sq.y + sq.h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sq.x + d, sq.y + sq.h);
        ctx.lineTo(sq.x + d - sq.h, sq.y);
        ctx.stroke();
      }
    } else if (stencil === 'sunburst') {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58);
        ctx.lineTo(cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 1.1);
        ctx.stroke();
      }
    } else if (stencil === 'royal_drums') {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.38, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.02, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      for (let row = -1; row <= 1; row++) {
        const oy = cy + row * (r * 0.55);
        ctx.beginPath();
        ctx.moveTo(cx - r * 0.75, oy + r * 0.3);
        ctx.lineTo(cx, oy - r * 0.25);
        ctx.lineTo(cx + r * 0.75, oy + r * 0.3);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private numberArraysEqual(a: number[], b: number[]): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  private copyNumberArray(src: number[], dst: number[]) {
    dst.length = src.length;
    for (let i = 0; i < src.length; i++) {
      dst[i] = src[i];
    }
  }

  private computeTraditionalSignature(
    preview: TraditionalCourtPreviewRenderData | null | undefined,
    foulActive: boolean
  ): string {
    if (!preview) return 'none';
    const houseKeys = Object.keys(preview.regionHouses).sort();
    const houseSig = houseKeys
      .map((k) => {
        const h = preview.regionHouses[k];
        return `${k}:${h.ownerId}:${h.initial}:${h.symbol}:${h.stencil ?? ''}:${h.isProtectedLoserHouse ? '1' : '0'}`;
      })
      .join('|');
    const kiiSig = (preview.kiiyambiZones ?? [])
      .map((z) => `${z.id}:${z.center.x.toFixed(3)},${z.center.y.toFixed(3)}`)
      .join('|');
    const hiSig = [...(preview.highlightRegionIds ?? [])].sort().join(',');
    return `${preview.topology.id}#${preview.targetRegionId ?? ''}#${preview.foulRegionId ?? ''}#${foulActive ? '1' : '0'}#${preview.showStartAndExitMarkers ? '1' : '0'}#${hiSig}#${houseSig}#${kiiSig}`;
  }

  private drawChalkSymbol(
    ctx: CanvasRenderingContext2D,
    symbol: ChalkSymbolId,
    cx: number,
    cy: number,
    radius: number,
    strokeColor: string
  ) {
    ctx.save();
    ctx.strokeStyle = strokeColor;
    ctx.fillStyle = strokeColor;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (symbol === 'diamond') {
      ctx.beginPath();
      ctx.moveTo(cx, cy - radius);
      ctx.lineTo(cx + radius * 0.85, cy);
      ctx.lineTo(cx, cy + radius);
      ctx.lineTo(cx - radius * 0.85, cy);
      ctx.closePath();
      ctx.stroke();
    } else if (symbol === 'sun') {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * radius * 0.62, cy + Math.sin(a) * radius * 0.62);
        ctx.lineTo(cx + Math.cos(a) * radius * 1.0, cy + Math.sin(a) * radius * 1.0);
        ctx.stroke();
      }
    } else if (symbol === 'waves') {
      for (let row = -1; row <= 1; row++) {
        const oy = cy + row * radius * 0.42;
        ctx.beginPath();
        ctx.moveTo(cx - radius * 0.8, oy);
        ctx.quadraticCurveTo(cx - radius * 0.35, oy - radius * 0.28, cx, oy);
        ctx.quadraticCurveTo(cx + radius * 0.35, oy + radius * 0.28, cx + radius * 0.8, oy);
        ctx.stroke();
      }
    } else if (symbol === 'chevron') {
      for (let row = -0.5; row <= 0.5; row += 1) {
        const oy = cy + row * radius * 0.55;
        ctx.beginPath();
        ctx.moveTo(cx - radius * 0.72, oy + radius * 0.28);
        ctx.lineTo(cx, oy - radius * 0.28);
        ctx.lineTo(cx + radius * 0.72, oy + radius * 0.28);
        ctx.stroke();
      }
    } else if (symbol === 'cross_bars') {
      ctx.beginPath();
      ctx.moveTo(cx - radius * 0.72, cy - radius * 0.25);
      ctx.lineTo(cx + radius * 0.72, cy - radius * 0.25);
      ctx.moveTo(cx - radius * 0.72, cy + radius * 0.25);
      ctx.lineTo(cx + radius * 0.72, cy + radius * 0.25);
      ctx.moveTo(cx - radius * 0.25, cy - radius * 0.72);
      ctx.lineTo(cx - radius * 0.25, cy + radius * 0.72);
      ctx.moveTo(cx + radius * 0.25, cy - radius * 0.72);
      ctx.lineTo(cx + radius * 0.25, cy + radius * 0.72);
      ctx.stroke();
    } else {
      // spiral
      ctx.beginPath();
      const turns = 2.1;
      const steps = 26;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const ang = t * Math.PI * 2 * turns;
        const r = t * radius * 0.92;
        const px = cx + Math.cos(ang) * r;
        const py = cy + Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPolygonPath(
    ctx: CanvasRenderingContext2D,
    vertices: Point2D[],
    W: number,
    H: number
  ) {
    if (vertices.length === 0) return;
    ctx.beginPath();
    ctx.moveTo(vertices[0].x * W, vertices[0].y * H);
    for (let i = 1; i < vertices.length; i++) {
      ctx.lineTo(vertices[i].x * W, vertices[i].y * H);
    }
    ctx.closePath();
  }

  private drawTraditionalChalkBoard(
    preview: TraditionalCourtPreviewRenderData,
    foulActive: boolean
  ) {
    const ctx = this.chalkCtx;
    const W = 768;
    const H = 1536;
    const scale = this.chalkCanvas.width / W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const highlightSet = new Set(preview.highlightRegionIds ?? []);

    // 1. Fill polygons (owned houses, target highlight, hop highlight, foul)
    for (const region of preview.topology.regions) {
      const house = preview.regionHouses[region.id];
      const isTarget = preview.targetRegionId === region.id;
      const isHighlight = highlightSet.has(region.id);
      const isFoul = foulActive && preview.foulRegionId === region.id;

      ctx.save();
      this.drawPolygonPath(ctx, region.vertices, W, H);
      ctx.clip();

      if (house) {
        ctx.fillStyle = house.color;
        ctx.globalAlpha = house.isProtectedLoserHouse ? 0.25 : 0.3;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Compute bounding box for chalk stencil fill
        let minX = Number.POSITIVE_INFINITY;
        let maxX = Number.NEGATIVE_INFINITY;
        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        for (const v of region.vertices) {
          if (v.x * W < minX) minX = v.x * W;
          if (v.x * W > maxX) maxX = v.x * W;
          if (v.y * H < minY) minY = v.y * H;
          if (v.y * H > maxY) maxY = v.y * H;
        }
        if (house.stencil) {
          this.drawStencil(
            ctx,
            { x: minX, y: minY, w: Math.max(20, maxX - minX), h: Math.max(20, maxY - minY) },
            house.stencil,
            house.accentColor
          );
        }

        if (house.isProtectedLoserHouse) {
          ctx.strokeStyle = house.accentColor;
          ctx.lineWidth = 3;
          ctx.setLineDash([10, 7]);
          this.drawPolygonPath(ctx, region.vertices, W, H);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else if (isTarget) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.16)';
        ctx.fill();
      } else if (isHighlight) {
        ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
        ctx.fill();
      }
      if (isFoul) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Render Kiiyambi exterior semicircular chalk outlines (temporary grants only)
    for (const zone of preview.kiiyambiZones ?? []) {
      const cx = zone.center.x * W;
      const cy = zone.center.y * H;
      const rx = zone.radiusNormX * W;
      const ry = zone.radiusNormY * H;

      ctx.save();
      ctx.beginPath();
      if (zone.outwardNormalX < 0) {
        ctx.ellipse(cx, cy, rx, ry, 0, Math.PI * 0.5, Math.PI * 1.5, false);
      } else {
        ctx.ellipse(cx, cy, rx, ry, 0, -Math.PI * 0.5, Math.PI * 0.5, false);
      }
      ctx.closePath();

      ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
      ctx.fill();

      ctx.strokeStyle = 'rgba(48, 26, 12, 0.24)';
      ctx.lineWidth = 8;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.setLineDash([12, 8]);
      ctx.lineWidth = 5.5;
      ctx.stroke();
      ctx.setLineDash([]);

      const labelX = cx + zone.outwardNormalX * rx * 0.52;
      ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(32, 16, 8, 0.38)';
      ctx.lineWidth = 2.5;
      ctx.strokeText('KIIYAMBI', labelX, cy);
      ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
      ctx.fillText('KIIYAMBI', labelX, cy);
      ctx.restore();
    }

    // 3. Draw chalk perimeter, dividers, and Central X diagonals blended naturally onto murram
    for (const seg of preview.topology.lineSegments) {
      const ax = seg.a.x * W;
      const ay = seg.a.y * H;
      const bx = seg.b.x * W;
      const by = seg.b.y * H;

      const baseW = seg.kind === 'perimeter' ? 7 : seg.kind === 'diagonal_x' ? 6 : 6;
      ctx.strokeStyle = 'rgba(48, 26, 12, 0.22)';
      ctx.lineWidth = baseW + 1.5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.strokeStyle =
        seg.kind === 'diagonal_x'
          ? 'rgba(248, 238, 218, 0.78)'
          : 'rgba(250, 242, 226, 0.82)';
      ctx.lineWidth = baseW;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Highlight active target, hop options, or foul borders cleanly
    for (const region of preview.topology.regions) {
      const isTarget = preview.targetRegionId === region.id;
      const isHighlight = highlightSet.has(region.id);
      const isFoul = foulActive && preview.foulRegionId === region.id;
      if (!isTarget && !isHighlight && !isFoul) continue;

      ctx.save();
      this.drawPolygonPath(ctx, region.vertices, W, H);
      ctx.strokeStyle = isFoul
        ? 'rgba(248, 113, 113, 0.92)'
        : isTarget
          ? 'rgba(253, 224, 71, 0.88)'
          : 'rgba(134, 239, 172, 0.82)';
      ctx.lineWidth = isTarget || isFoul ? 6.5 : 4.5;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Region labels & Individual House Chalk Markings (smaller, softly etched into murram)
    for (const region of preview.topology.regions) {
      const center = getRegionVisualLabelPoint(region);
      const cx = center.x * W;
      const cy = center.y * H;
      const house = preview.regionHouses[region.id];
      const isTriangle = region.shape === 'triangle';
      const isPair = Boolean(region.pairGroupId);

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(32, 16, 8, 0.34)';
      ctx.lineJoin = 'round';

      if (house) {
        this.drawChalkSymbol(
          ctx,
          house.symbol,
          cx,
          cy + (isTriangle ? 6 : 4),
          isTriangle ? 16 : 20,
          house.accentColor
        );
        ctx.font = `800 ${isTriangle ? 22 : 26}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
        ctx.lineWidth = 2.5;
        ctx.strokeText(house.initial, cx, cy - (isTriangle ? 10 : 12));
        ctx.fillStyle = 'rgba(255, 250, 240, 0.88)';
        ctx.fillText(house.initial, cx, cy - (isTriangle ? 10 : 12));

        ctx.font = `700 ${isTriangle ? 11 : 12}px "Plus Jakarta Sans", sans-serif`;
        const tag = house.isProtectedLoserHouse ? `${region.label} · PROT` : `${region.label}`;
        ctx.lineWidth = 2;
        ctx.strokeText(tag, cx, cy + (isTriangle ? 22 : 25));
        ctx.fillStyle = house.accentColor;
        ctx.fillText(tag, cx, cy + (isTriangle ? 22 : 25));
      } else {
        ctx.font = `700 ${isTriangle ? 22 : isPair ? 25 : 28}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
        ctx.lineWidth = 2.5;
        ctx.strokeText(region.label, cx, cy);
        ctx.fillStyle = preview.targetRegionId === region.id ? '#FEF08A' : 'rgba(250, 242, 226, 0.84)';
        ctx.fillText(region.label, cx, cy);
      }
      ctx.restore();
    }

    // 5. Subtle Start chalk orientation marker
    if (preview.showStartAndExitMarkers) {
      const startAnchor = preview.topology.anchorZones.find((z) => z.kind === 'start_zone');
      if (startAnchor) {
        const sx = startAnchor.center.x * W;
        const sy = startAnchor.center.y * H;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 13px "Plus Jakarta Sans", sans-serif';
        ctx.strokeStyle = 'rgba(250, 242, 226, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(sx - 76, sy - 20);
        ctx.lineTo(sx + 76, sy - 20);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(32, 16, 8, 0.36)';
        ctx.lineWidth = 2.5;
        ctx.strokeText('START / EXIT', sx, sy + 4);
        ctx.fillStyle = 'rgba(250, 242, 226, 0.72)';
        ctx.fillText('START / EXIT', sx, sy + 4);
        ctx.restore();
      }
    }

    this.chalkTex.needsUpdate = true;
  }

  private isBoardStateDirty(state: CourtRenderSyncState): boolean {
    if (!this.boardInitialized) return true;
    const foulActive = state.foulFlashTimer > 0.05;
    if (
      state.traditionalPreview &&
      state.traditionalPreview === this.cachedTradPreviewRef &&
      foulActive === this.cachedBoardFoulActive
    ) {
      return false;
    }
    const tradSig = this.computeTraditionalSignature(state.traditionalPreview, foulActive);
    if (tradSig !== this.cachedTraditionalSignature) {
      return true;
    }
    if (state.traditionalPreview) {
      return false;
    }
    if (
      state.courtSize !== this.cachedBoardCourtSize ||
      state.venue !== this.cachedBoardVenue ||
      state.squares !== this.cachedBoardSquaresRef ||
      state.targetSquareId !== this.cachedBoardTargetSquareId ||
      state.foulSquareId !== this.cachedBoardFoulSquareId ||
      foulActive !== this.cachedBoardFoulActive ||
      state.playerColors[0] !== this.cachedPlayerColors[0] ||
      state.playerColors[1] !== this.cachedPlayerColors[1] ||
      state.playerAccents[0] !== this.cachedPlayerAccents[0] ||
      state.playerAccents[1] !== this.cachedPlayerAccents[1] ||
      state.playerStencils[0] !== this.cachedPlayerStencils[0] ||
      state.playerStencils[1] !== this.cachedPlayerStencils[1] ||
      !this.numberArraysEqual(state.highlightSquareIds, this.cachedHighlightSquareIds)
    ) {
      return true;
    }
    if (state.squares.length !== this.cachedHouseOwners.length) {
      return true;
    }
    for (let i = 0; i < state.squares.length; i++) {
      if (state.houses[state.squares[i].id] !== this.cachedHouseOwners[i]) {
        return true;
      }
    }
    return false;
  }

  private updateBoardStateCache(state: CourtRenderSyncState) {
    this.boardInitialized = true;
    const foulActive = state.foulFlashTimer > 0.05;
    this.cachedTradPreviewRef = state.traditionalPreview ?? null;
    this.cachedTraditionalSignature = this.computeTraditionalSignature(
      state.traditionalPreview,
      foulActive
    );
    this.cachedBoardCourtSize = state.courtSize;
    this.cachedBoardVenue = state.venue;
    this.cachedBoardSquaresRef = state.squares;
    this.cachedBoardTargetSquareId = state.targetSquareId;
    this.cachedBoardFoulSquareId = state.foulSquareId;
    this.cachedBoardFoulActive = foulActive;
    this.cachedPlayerColors[0] = state.playerColors[0];
    this.cachedPlayerColors[1] = state.playerColors[1];
    this.cachedPlayerAccents[0] = state.playerAccents[0];
    this.cachedPlayerAccents[1] = state.playerAccents[1];
    this.cachedPlayerStencils[0] = state.playerStencils[0];
    this.cachedPlayerStencils[1] = state.playerStencils[1];
    this.cachedHouseOwners.length = state.squares.length;
    for (let i = 0; i < state.squares.length; i++) {
      this.cachedHouseOwners[i] = state.houses[state.squares[i].id];
    }
    this.copyNumberArray(state.highlightSquareIds, this.cachedHighlightSquareIds);
  }

  private redrawChalkCanvas(state: CourtRenderSyncState) {
    if (!this.isBoardStateDirty(state)) return;
    this.updateBoardStateCache(state);
    this.boardRedraws++;

    if (state.traditionalPreview) {
      this.drawTraditionalChalkBoard(state.traditionalPreview, state.foulFlashTimer > 0.05);
      return;
    }

    const ctx = this.chalkCtx;
    const W = 768;
    const H = 1536;
    const scale = this.chalkCanvas.width / W;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // Subtle venue-tinted chalk court border line
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const homeSq = state.squares.find((s) => s.isHome);

    for (const sq of state.squares) {
      const px = sq.x * W;
      const py = sq.y * H;
      const pw = sq.w * W;
      const ph = sq.h * H;
      const owner = state.houses[sq.id];
      const isTarget = sq.id === state.targetSquareId;
      const isNextHop = state.highlightSquareIds.includes(sq.id);
      const isFoul = state.foulFlashTimer > 0.05 && state.foulSquareId === sq.id;

      // Home arch background / shape
      if (sq.isHome) {
        const cx = px + pw * 0.5;
        const botY = py + ph;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(px, botY);
        ctx.lineTo(px, py + ph * 0.38);
        ctx.quadraticCurveTo(cx, py - ph * 0.08, px + pw, py + ph * 0.38);
        ctx.lineTo(px + pw, botY);
        ctx.closePath();

        if (isTarget) {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
          ctx.fill();
        } else if (isNextHop) {
          ctx.fillStyle = 'rgba(74, 222, 128, 0.18)';
          ctx.fill();
        } else {
          ctx.fillStyle = 'rgba(250, 243, 232, 0.05)';
          ctx.fill();
        }

        // Dark contrast chalk under-stroke + bright white/gold chalk stroke
        ctx.strokeStyle = 'rgba(20, 9, 4, 0.58)';
        ctx.lineWidth = (isTarget || isNextHop ? 14 : 11) + 5;
        ctx.stroke();

        ctx.strokeStyle = isTarget
          ? 'rgba(253, 224, 71, 0.98)'
          : isNextHop
            ? 'rgba(134, 239, 172, 0.98)'
            : 'rgba(255, 250, 242, 0.96)';
        ctx.lineWidth = isTarget || isNextHop ? 14 : 11;
        ctx.stroke();

        // EWAAKA label (crisp contrast stroke instead of expensive shadowBlur)
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(20, 9, 4, 0.74)';
        ctx.lineJoin = 'round';
        ctx.font = '800 38px "Plus Jakarta Sans", sans-serif';
        ctx.lineWidth = 5;
        ctx.strokeText('EWAAKA', cx, py + ph * 0.48);
        ctx.fillStyle = '#FFFDF8';
        ctx.fillText('EWAAKA', cx, py + ph * 0.48);
        ctx.font = '700 28px "Plus Jakarta Sans", sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(String(sq.id), cx, py + ph * 0.74);
        ctx.fillText(String(sq.id), cx, py + ph * 0.74);
        ctx.restore();
        continue;
      }

      // House owned tint & chalk stencil
      if (owner !== undefined) {
        ctx.fillStyle = owner === 0 ? 'rgba(21, 128, 61, 0.36)' : 'rgba(185, 28, 28, 0.36)';
        ctx.fillRect(px + 4, py + 4, pw - 8, ph - 8);
        this.drawStencil(
          ctx,
          { x: px, y: py, w: pw, h: ph },
          state.playerStencils[owner],
          state.playerAccents[owner]
        );
      } else if (isFoul) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.38)';
        ctx.fillRect(px + 4, py + 4, pw - 8, ph - 8);
      } else if (isTarget) {
        ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
        ctx.fillRect(px + 4, py + 4, pw - 8, ph - 8);
      } else if (isNextHop) {
        ctx.fillStyle = 'rgba(74, 222, 128, 0.24)';
        ctx.fillRect(px + 4, py + 4, pw - 8, ph - 8);
      }

      // Dark mineral border backing so chalk lines pop on every world surface
      const strokeW = isTarget || isNextHop || isFoul ? 14 : 11;
      ctx.strokeStyle = 'rgba(20, 9, 4, 0.56)';
      ctx.lineWidth = strokeW + 5;
      ctx.strokeRect(px + 4, py + 4, pw - 8, ph - 8);

      // Chalk box border
      ctx.strokeStyle = isFoul
        ? 'rgba(248, 113, 113, 0.98)'
        : isTarget
          ? 'rgba(253, 224, 71, 0.98)'
          : isNextHop
            ? 'rgba(134, 239, 172, 0.98)'
            : owner !== undefined
              ? state.playerAccents[owner]
              : 'rgba(255, 250, 242, 0.95)';
      ctx.lineWidth = strokeW;
      ctx.strokeRect(px + 4, py + 4, pw - 8, ph - 8);

      // Numeral inside square with crisp dark stroke backing
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.strokeStyle = 'rgba(20, 9, 4, 0.74)';
      ctx.lineJoin = 'round';
      ctx.font = '800 58px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif';
      ctx.lineWidth = 6;
      ctx.strokeText(String(sq.id), px + pw * 0.5, py + ph * 0.52);
      ctx.fillStyle =
        owner !== undefined
          ? '#FAF3E8'
          : isTarget
            ? '#FEF08A'
            : '#FFFDF8';
      ctx.fillText(String(sq.id), px + pw * 0.5, py + ph * 0.52);

      if (owner !== undefined) {
        ctx.font = '700 20px "Plus Jakarta Sans", sans-serif';
        ctx.lineWidth = 3.5;
        ctx.strokeText(owner === 0 ? 'HOME 1' : 'HOME 2', px + pw * 0.5, py + ph * 0.8);
        ctx.fillStyle = state.playerAccents[owner];
        ctx.fillText(owner === 0 ? 'HOME 1' : 'HOME 2', px + pw * 0.5, py + ph * 0.8);
      }
      ctx.restore();
    }

    // Baseline chalk foul line at bottom (ny = 0.89)
    const baseLineY = (homeSq ? 0.885 : 0.885) * H;
    ctx.strokeStyle = 'rgba(20, 9, 4, 0.55)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(W * 0.14, baseLineY);
    ctx.lineTo(W * 0.86, baseLineY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 250, 242, 0.92)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(W * 0.14, baseLineY);
    ctx.lineTo(W * 0.86, baseLineY);
    ctx.stroke();

    this.chalkTex.needsUpdate = true;
  }

  private syncPuddles(squares: CourtSquare[], puddleSquares: number[]) {
    this.puddleRebuilds++;
    while (this.puddlesGroup.children.length > 0) {
      this.puddlesGroup.remove(this.puddlesGroup.children[0]);
    }
    if (puddleSquares.length === 0) return;

    for (const id of puddleSquares) {
      const sq = squares.find((s) => s.id === id);
      if (!sq) continue;
      const w = projectCourtNormalizedToWorld(
        sq.x + sq.w * 0.5,
        sq.y + sq.h * 0.5,
        this.spatialContext.transform
      );
      const puddle = new THREE.Mesh(this.puddleGeoCache, this.puddleMat);
      const rotSeed = ((id * 137.5) % 360) * (Math.PI / 180);
      const scaleW = 0.92 + ((id * 17) % 5) * 0.06;
      const scaleL = 0.85 + ((id * 29) % 5) * 0.06;
      puddle.position.set(w.x, this.spatialContext.heightAt(w.x, w.z) + 0.017, w.z);
      puddle.rotation.y = rotSeed + this.spatialContext.transform.yawRad;
      puddle.scale.set(scaleW, 1, scaleL);
      puddle.renderOrder = 2;
      this.puddlesGroup.add(puddle);
    }
  }

  private syncPuddlesIfNeeded(
    courtSize: CourtSize,
    squares: CourtSquare[],
    puddleSquares: number[]
  ) {
    if (
      this.puddlesInitialized &&
      courtSize === this.cachedPuddleCourtSize &&
      squares === this.cachedPuddleSquaresRef &&
      this.numberArraysEqual(puddleSquares, this.cachedPuddleIds)
    ) {
      return;
    }
    this.puddlesInitialized = true;
    this.cachedPuddleCourtSize = courtSize;
    this.cachedPuddleSquaresRef = squares;
    this.copyNumberArray(puddleSquares, this.cachedPuddleIds);
    this.syncPuddles(squares, puddleSquares);
  }

  public getPerfCounters() {
    return {
      syncCalls: this.syncCalls,
      boardKeySerializations: this.boardKeySerializations,
      boardRedraws: this.boardRedraws,
      puddleRebuilds: this.puddleRebuilds,
      wetnessMaterialWrites: this.wetnessMaterialWrites,
      aimArcRecomputes: this.aimArcRecomputes,
    };
  }

  public sync(state: CourtRenderSyncState, elapsed: number, dt: number, camPos?: THREE.Vector3) {
    this.syncCalls++;
    const activeWeather =
      state.weatherCondition ??
      (normalizeVenueId(state.venue) === 'trading_centre' ? 'storm_shower' : 'clear');
    const weatherSpec = WEATHER_SPECS[activeWeather] ?? WEATHER_SPECS.clear;

    // 1. Update Chalk Board & Puddles only when their respective dependencies change
    this.redrawChalkCanvas(state);
    this.syncPuddlesIfNeeded(state.courtSize, state.squares, state.puddleSquares);

    // Smooth wetness & rain intensity transitions (respecting Dynamic Weather toggle)
    const targetWetness = this.dynamicWeatherEnabled
      ? weatherSpec.wetness
      : state.puddleSquares.length > 0
        ? 0.16
        : 0;
    const targetRain = this.dynamicWeatherEnabled ? weatherSpec.rainIntensity : 0;

    if (Math.abs(this.wetnessSmoothed - targetWetness) <= 1e-4) {
      this.wetnessSmoothed = targetWetness;
    } else {
      this.wetnessSmoothed = THREE.MathUtils.damp(this.wetnessSmoothed, targetWetness, 3.2, dt);
      if (Math.abs(this.wetnessSmoothed - targetWetness) <= 1e-4) {
        this.wetnessSmoothed = targetWetness;
      }
    }

    if (Math.abs(this.weatherIntensitySmoothed - targetRain) <= 1e-4) {
      this.weatherIntensitySmoothed = targetRain;
    } else {
      this.weatherIntensitySmoothed = THREE.MathUtils.damp(
        this.weatherIntensitySmoothed,
        targetRain,
        4.0,
        dt
      );
      if (Math.abs(this.weatherIntensitySmoothed - targetRain) <= 1e-4) {
        this.weatherIntensitySmoothed = targetRain;
      }
    }

    if (this.puddlesGroup.children.length > 0 && this.weatherIntensitySmoothed > 0.04) {
      this.rippleTimeUniform.value = elapsed;
    }
    if (this.rainIntensityUniform.value !== this.weatherIntensitySmoothed) {
      this.rainIntensityUniform.value = this.weatherIntensitySmoothed;
    }

    const wetnessChanged =
      this.wetnessSmoothed !== this.lastAppliedWetness ||
      (this.courtPadMesh.visible &&
        (!this.lastAppliedPadVisible ||
          this.courtPadBaseColorHex !== this.lastAppliedPadColorHex));

    if (wetnessChanged) {
      this.lastAppliedWetness = this.wetnessSmoothed;
      this.lastAppliedPadVisible = this.courtPadMesh.visible;
      this.lastAppliedPadColorHex = this.courtPadBaseColorHex;
      this.wetnessMaterialWrites++;
      this.puddleMat.opacity = 0.65 + this.wetnessSmoothed * 0.3;
      this.chalkMat.opacity = 0.78 - this.wetnessSmoothed * 0.14;
      if (this.courtPadMesh.visible) {
        this.courtPadMat.roughness = THREE.MathUtils.lerp(0.9, 0.4, this.wetnessSmoothed);
        _padBaseColor
          .set(this.courtPadBaseColorHex)
          .lerp(_padWetDarkColor, this.wetnessSmoothed * 0.28);
        this.courtPadMat.color.copy(_padBaseColor);
      }
    }

    // 2. Venue Night Lanterns/Fireflies & Dynamic Weather Rain + Splash Rings
    const { transform, heightAt } = this.spatialContext;
    const camDx = camPos ? camPos.x - transform.centerX : 0;
    const camDz = camPos ? camPos.z - transform.centerZ : 0;
    const camDistToCourtSq = camPos ? camDx * camDx + camDz * camDz : 0;

    const isNightAtmosphere =
      state.venue === 'ndere_night' ||
      this.activePlace === 'ndere_festival' ||
      Boolean(state.forceNight);
    this.nightGroup.visible = isNightAtmosphere;
    // Ndere Festival world provides its own perimeter catenary lanterns & campfire light budget
    this.nightLanternRigGroup.visible =
      (state.venue === 'ndere_night' || Boolean(state.forceNight)) &&
      this.activePlace !== 'ndere_festival';
    if (this.nightGroup.visible && camDistToCourtSq < 40 * 40) {
      this.fireflyAccum += dt;
      if (this.fireflyAccum >= 1 / 30) {
        this.fireflyAccum = 0;
        const fAttr = this.fireflyGeo.attributes.position as THREE.BufferAttribute;
        const fArr = fAttr.array as Float32Array;
        for (let i = 0; i < FIREFLY_COUNT; i++) {
          const ph = this.fireflyPhase[i];
          const idx = i * 3;
          fArr[idx] += Math.sin(elapsed * 1.4 + ph) * 0.004;
          fArr[idx + 1] = 0.65 + Math.sin(elapsed * 1.9 + ph) * 0.35 + ((i * 5) % 9) * 0.14;
        }
        fAttr.needsUpdate = true;
      }
      if (this.nightLanternRigGroup.visible) {
        const flicker = Math.sin(elapsed * 6.2);
        this.lanternBulbMat.emissiveIntensity = 2.2 + flicker * 0.16;
        if (this.lanternLights[0]) {
          this.lanternLights[0].intensity = 4.3 + Math.sin(elapsed * 6.5) * 0.28;
        }
        if (this.lanternLights[1]) {
          this.lanternLights[1].intensity = 3.9 + Math.sin(elapsed * 6.5 + 1.8) * 0.25;
        }
      }
    }

    const rainActive =
      this.dynamicWeatherEnabled &&
      this.weatherIntensitySmoothed > 0.025 &&
      camDistToCourtSq < 54 * 54;
    this.rainGroup.visible = rainActive;
    if (rainActive) {
      const { dirX, dirZ, strength: treeWindStrength, liveGust } = SHARED_TREE_WIND_STATE;
      const gustFactor = 0.72 + 0.45 * liveGust;
      const activeStreaks = Math.max(
        24,
        Math.min(RAIN_COUNT, Math.round(RAIN_COUNT * this.weatherIntensitySmoothed * (0.85 + 0.2 * liveGust)))
      );
      const speedScale = (0.78 + this.weatherIntensitySmoothed * 0.45) * (0.9 + 0.18 * liveGust);
      const windSpeedHoriz = (0.45 + treeWindStrength * 2.05 + Math.abs(state.windX) * 26.0) * gustFactor;
      const windDriftX = dirX * windSpeedHoriz;
      const windDriftZ = dirZ * windSpeedHoriz;
      const posArr = this.rainPos;

      for (let i = 0; i < activeStreaks; i++) {
        let rx = this.rainDropX[i] + windDriftX * dt;
        let rz = this.rainDropZ[i] + windDriftZ * dt;
        let ry = this.rainDropY[i] - this.rainVel[i] * speedScale * dt;
        if (ry < 0.04) {
          ry = 5.6 + (i % 7) * 0.16;
          rx = (Math.random() - 0.5) * 12;
          rz = (Math.random() - 0.5) * 12;
        }
        if (rx > 6.5) rx -= 13;
        if (rx < -6.5) rx += 13;
        if (rz > 6.5) rz -= 13;
        if (rz < -6.5) rz += 13;
        this.rainDropX[i] = rx;
        this.rainDropY[i] = ry;
        this.rainDropZ[i] = rz;

        const len = this.rainLen[i] * (0.85 + this.weatherIntensitySmoothed * 0.55);
        const invV = len / Math.max(4, this.rainVel[i]);
        const slantX = windDriftX * invV;
        const slantZ = windDriftZ * invV;
        const base = i * 6;
        posArr[base] = rx;
        posArr[base + 1] = ry;
        posArr[base + 2] = rz;
        posArr[base + 3] = rx - slantX;
        posArr[base + 4] = ry + len;
        posArr[base + 5] = rz - slantZ;
      }

      this.rainGeo.setDrawRange(0, activeStreaks * 2);
      (this.rainGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      this.rainMat.opacity = 0.24 + this.weatherIntensitySmoothed * (0.28 + 0.14 * liveGust);

      // Ground raindrop splash rings
      const activeSplashes = Math.max(
        6,
        Math.min(SPLASH_COUNT, Math.round(SPLASH_COUNT * this.weatherIntensitySmoothed))
      );
      this.splashInstanced.count = activeSplashes;
      this.splashMat.opacity = 0.28 + this.weatherIntensitySmoothed * 0.3;
      for (let i = 0; i < activeSplashes; i++) {
        const sp = this.splashes[i];
        sp.age += dt;
        if (sp.age >= sp.maxAge) {
          sp.age = 0;
          const sw = projectCourtLocalToWorld(
            (Math.random() - 0.5) * 6.5,
            (Math.random() - 0.5) * 8.5,
            transform
          );
          sp.x = sw.x;
          sp.z = sw.z;
          sp.y = heightAt(sp.x, sp.z) + 0.022;
          sp.scale = 0.7 + Math.random() * 0.85;
        }
        const t = sp.age / sp.maxAge;
        const ringScale = sp.scale * (0.45 + t * 1.9);
        this.dummy.position.set(sp.x, sp.y, sp.z);
        this.dummy.scale.set(ringScale, 1, ringScale);
        this.dummy.updateMatrix();
        this.splashInstanced.setMatrixAt(i, this.dummy.matrix);
      }
      this.splashInstanced.instanceMatrix.needsUpdate = true;
    }

    // 3. Stone Appearance & 3D World Transform
    if (state.stoneId !== this.lastStoneId) {
      this.lastStoneId = state.stoneId;
      const spec = getStoneSpec(state.stoneId);
      const bodyMat = this.stoneBodyMesh.material as THREE.MeshStandardMaterial;
      bodyMat.color.set(spec.midColor);
      bodyMat.emissive.set(spec.coreColor).multiplyScalar(0.06);
      (this.stoneMotifMesh.material as THREE.MeshBasicMaterial).color.set(spec.motifColor);
    }

    this.stoneGroup.visible = state.stoneInWorld;
    this.stoneShadowMesh.visible = state.stoneInWorld;
    if (state.stoneInWorld) {
      if (
        !this.lastStonePoseValid ||
        state.stoneNx !== this.lastStoneNx ||
        state.stoneNy !== this.lastStoneNy ||
        state.stoneZLift !== this.lastStoneZLift ||
        state.stoneRot !== this.lastStoneRot ||
        this.activePlace !== this.lastStonePlace
      ) {
        this.lastStonePoseValid = true;
        this.lastStoneNx = state.stoneNx;
        this.lastStoneNy = state.stoneNy;
        this.lastStoneZLift = state.stoneZLift;
        this.lastStoneRot = state.stoneRot;
        this.lastStonePlace = this.activePlace;
        const sw = projectCourtNormalizedToWorld(state.stoneNx, state.stoneNy, transform);
        const gy = heightAt(sw.x, sw.z);
        this.stoneGroup.position.set(sw.x, gy + 0.042 + state.stoneZLift, sw.z);
        this.stoneGroup.rotation.y = state.stoneRot + transform.yawRad;
        this.stoneShadowMesh.position.set(sw.x, gy + 0.027, sw.z);
        const sScale = Math.max(0.45, 1 - state.stoneZLift * 0.4);
        this.stoneShadowMesh.scale.setScalar(sScale);
      }
    } else {
      this.lastStonePoseValid = false;
    }

    // 4. 3D Aiming Arc + Landing Ring
    const previewMode: LandingPreviewMode = state.aimPreviewMode ?? 'full';
    const arcFraction = Math.max(0, Math.min(1, state.aimArcFraction ?? (previewMode === 'full' ? 1 : previewMode === 'partial' ? 0.45 : 0)));
    const showAimVisual = state.showAimArc && !(previewMode === 'none' && arcFraction <= 0);
    this.aimGroup.visible = showAimVisual;
    if (showAimVisual) {
      if (
        !this.lastAimValid ||
        state.aimStartNx !== this.lastAimStartNx ||
        state.aimStartNy !== this.lastAimStartNy ||
        state.aimLandNx !== this.lastAimLandNx ||
        state.aimLandNy !== this.lastAimLandNy ||
        state.windX !== this.lastAimWindX ||
        state.isClaimAim !== this.lastAimClaim ||
        this.activePlace !== this.lastAimPlace ||
        previewMode !== this.lastAimPreviewMode ||
        arcFraction !== this.lastAimArcFraction
      ) {
        this.lastAimValid = true;
        this.lastAimStartNx = state.aimStartNx;
        this.lastAimStartNy = state.aimStartNy;
        this.lastAimLandNx = state.aimLandNx;
        this.lastAimLandNy = state.aimLandNy;
        this.lastAimWindX = state.windX;
        this.lastAimClaim = state.isClaimAim;
        this.lastAimPlace = this.activePlace;
        this.lastAimPreviewMode = previewMode;
        this.lastAimArcFraction = arcFraction;
        this.aimArcRecomputes++;

        const startW = projectCourtNormalizedToWorld(state.aimStartNx, state.aimStartNy, transform);
        const landW = projectCourtNormalizedToWorld(state.aimLandNx, state.aimLandNy, transform);
        const startGy = heightAt(startW.x, startW.z) + 0.42;
        const endGy = heightAt(landW.x, landW.z) + 0.018;

        const dist = Math.hypot(landW.x - startW.x, landW.z - startW.z);
        const peakHeight = 0.55 + dist * 0.28;
        const windLocalX = state.windX * 0.25 * COURT_WORLD_WIDTH;
        const cosYaw = Math.cos(transform.yawRad);
        const sinYaw = Math.sin(transform.yawRad);
        const windWorldDx = windLocalX * cosYaw;
        const windWorldDz = -windLocalX * sinYaw;

        const visibleBeads =
          previewMode === 'full'
            ? AIM_ARC_SEGMENTS
            : Math.max(1, Math.round(AIM_ARC_SEGMENTS * arcFraction));

        for (let i = 0; i < AIM_ARC_SEGMENTS; i++) {
          const bead = this.aimBeads[i];
          if (i >= visibleBeads) {
            bead.visible = false;
            continue;
          }
          bead.visible = true;
          const u = (i + 1) / (AIM_ARC_SEGMENTS + 1);
          const px = THREE.MathUtils.lerp(startW.x, landW.x, u) + windWorldDx * u * u;
          const pz = THREE.MathUtils.lerp(startW.z, landW.z, u) + windWorldDz * u * u;
          const py = THREE.MathUtils.lerp(startGy, endGy, u) + Math.sin(u * Math.PI) * peakHeight;
          bead.position.set(px, py, pz);
          if (previewMode === 'full') {
            bead.scale.setScalar(1);
          } else {
            const taper = i >= visibleBeads - 2 ? 0.65 : 0.92;
            bead.scale.setScalar(taper);
          }
        }

        const showRing = previewMode === 'full';
        this.targetRingMesh.visible = showRing;
        this.targetRingInnerMesh.visible = showRing;
        if (showRing) {
          const ringX = landW.x + windWorldDx;
          const ringZ = landW.z + windWorldDz;
          const ringGy = heightAt(ringX, ringZ) + 0.022;
          this.targetRingMesh.position.set(ringX, ringGy, ringZ);
          this.targetRingInnerMesh.position.set(ringX, ringGy + 0.002, ringZ);

          const ringCol = state.isClaimAim ? '#34D399' : '#FBBF24';
          (this.targetRingMesh.material as THREE.MeshBasicMaterial).color.set(ringCol);
        }
      }

      if (this.targetRingMesh.visible) {
        const pulse = 0.94 + Math.sin(elapsed * 6.0) * 0.08;
        this.targetRingMesh.scale.setScalar(pulse);
      }
    } else {
      this.lastAimValid = false;
    }

    // 5. Update Dust/Splash Particles
    let anyChanged = false;
    for (let i = 0; i < MAX_DUST; i++) {
      const p = this.dustParticles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummy.position.set(0, -10, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.dustInstanced.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vy -= 4.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const fade = 1 - p.life / p.maxLife;
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.scale.setScalar(p.size * fade);
      this.dummy.updateMatrix();
      this.dustInstanced.setMatrixAt(i, this.dummy.matrix);
      this.dustInstanced.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.dustInstanced.instanceMatrix.needsUpdate = true;
      if (this.dustInstanced.instanceColor) {
        this.dustInstanced.instanceColor.needsUpdate = true;
      }
    }
  }

  public dispose() {
    this.clearCustomStoneNode();
    this.weatherTextures.dispose();
    this.padTex.dispose();
    this.padAlphaTex.dispose();
    this.chalkTex.dispose();
    this.puddleGeoCache.dispose();
    this.puddleMat.dispose();
    this.fireflyGeo.dispose();
    this.fireflyMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.splashMat.dispose();
    this.splashInstanced.geometry.dispose();
    this.splashInstanced.dispose();
    this.dustInstanced.geometry.dispose();
    (this.dustInstanced.material as THREE.Material).dispose();
    this.dustInstanced.dispose();
  }
}

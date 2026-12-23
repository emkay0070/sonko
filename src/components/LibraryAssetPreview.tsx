/**
 * Reusable SONKO Library 3D Asset Inspection Viewport (BAF-01 / BAF-02 / BAF-03).
 *
 * Reuses existing SONKO rendering & environment systems:
 *   - `load3DModelFromUrl`, `disposeLoadedModel`, `isSharedResource`
 *   - `STUDIO_LIGHTING_PRESETS` (shared with Character Studio)
 *   - `createCompoundTextures`, `buildCompoundTerrain`, `buildCompoundArchitecture`, `groundHeightAt`
 *     for the isolated Village Compound context preview (zero replacement of live gameplay).
 *   - `buildBaf03MurramGround` (isolated BAF-03 experimental red murram ground & micro-detail stage).
 *
 * Supports:
 *   - Orbit & zoom (`OrbitControls`) + camera reset
 *   - Single LOD or side-by-side LOD comparison (e.g., LOD0 vs LOD1)
 *   - Wireframe toggle (no reload)
 *   - Metric ground grid + 1.31 m Namukasa scale reference bar + 1m height ticks
 *   - Lighting presets: Neutral Dark, Studio Softbox, Kampala Morning, Sunlit Courtyard, Golden Hour
 *   - Studio Stage vs Isolated Village Compound (`Existing` | `BAF-02` | `BAF-03`)
 *   - Consistent camera viewpoints (`hero_34`, `veranda_props`, `canopy_silhouette`, `overview`)
 *   - Live measured environment benchmark totals (no fabricated GPU FPS)
 *   - Software WebGL detection, on-demand coalesced rendering, context-loss guard, full disposal
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  disposeLoadedModel,
  isSharedResource,
  load3DModelFromUrl,
} from '../scene3d/modelLoader';
import {
  STUDIO_LIGHTING_PRESETS,
  type StudioLightingPresetId,
} from '../scene3d/studioLightingPresets';
import { createCompoundTextures } from '../scene3d/pbrTextures';
import { buildCompoundTerrain, groundHeightAt } from '../scene3d/terrain';
import { buildCompoundArchitecture } from '../scene3d/compoundArchitecture';
import { getProceduralOakTreeLodPrototypes } from '../scene3d/distantWorld';
import { buildOptimizedBananaGroves, type BananaGroveRig } from '../scene3d/ugandanFlora';
import { buildBaf03MurramGround, type Baf03GroundRig } from './baf03CompoundGround';

export type LibraryStageMode = 'studio' | 'compound';
export type CompoundFloraMode = 'existing' | 'baf02' | 'baf03';
export type CompoundCameraPresetId = 'hero_34' | 'veranda_props' | 'canopy_silhouette' | 'overview';
export type ProceduralPreviewId = 'existing_banana_grove' | 'existing_broadleaf_tree';

export interface CompoundCameraPresetSpec {
  id: CompoundCameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

export const COMPOUND_CAMERA_PRESETS: CompoundCameraPresetSpec[] = [
  {
    id: 'hero_34',
    label: 'Hero 3/4',
    position: [8.8, 3.8, 9.4],
    target: [-2.8, 1.5, -0.6],
  },
  {
    id: 'veranda_props',
    label: 'Veranda & Props',
    position: [1.6, 2.0, 4.6],
    target: [-5.6, 1.15, 0.2],
  },
  {
    id: 'canopy_silhouette',
    label: 'Canopy & Silhouette',
    position: [7.2, 2.8, -6.2],
    target: [-3.4, 2.3, 2.2],
  },
  {
    id: 'overview',
    label: 'Overview',
    position: [11.8, 12.2, 13.0],
    target: [-1.4, 0.4, -0.4],
  },
];

export interface CompoundEnvironmentStats {
  activeMode: CompoundFloraMode;
  triangles: number;
  drawCalls: number;
  geometries: number;
  materials: number;
  textures: number;
  assetBytes: number;
  loadMs: number;
  isSoftwareGl: boolean;
}

export interface InspectedModelStats {
  meshes: number;
  triangles: number;
  materials: number;
  doubleSidedCount: number;
  singleSidedCount: number;
  doubleSidedNames: string[];
  cutoutCount: number;
  animations: number;
  width: number;
  height: number;
  depth: number;
  minY: number;
}

export interface LibraryPreviewTarget {
  url: string;
  label: string;
  nameHint?: string;
}

export interface CompoundClearingPlacement {
  url: string;
  label: string;
  x: number;
  z: number;
  rotY: number;
  scale: number;
}

export interface Baf03CompoundAssetMap {
  [assetKey: string]: { url: string; bytes: number; label: string } | undefined;
}

interface LibraryAssetPreviewProps {
  primaryTarget: LibraryPreviewTarget | null;
  proceduralPreviewId?: ProceduralPreviewId | null;
  compareTarget?: LibraryPreviewTarget | null;
  lightingId: StudioLightingPresetId;
  stageMode: LibraryStageMode;
  compoundFloraMode?: CompoundFloraMode;
  compoundCameraPreset?: CompoundCameraPresetId;
  baf02ClearingPlacements?: CompoundClearingPlacement[];
  baf03Assets?: Baf03CompoundAssetMap;
  wireframe: boolean;
  showScaleRef: boolean;
  turntable?: boolean;
  resetSignal?: number;
  className?: string;
  onPrimaryStats?: (stats: InspectedModelStats | null) => void;
  onCompareStats?: (stats: InspectedModelStats | null) => void;
  onCompoundStats?: (stats: CompoundEnvironmentStats | null) => void;
  onError?: (err: string | null) => void;
}

const _scratchBox = new THREE.Box3();
const _scratchSize = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function measureObjectStats(root: THREE.Object3D, animations: number): InspectedModelStats {
  root.updateMatrixWorld(true);
  _scratchBox.setFromObject(root);
  const size = _scratchBox.getSize(_scratchSize);
  let meshes = 0;
  let triangles = 0;
  let cutoutCount = 0;
  const seenMats = new Set<THREE.Material>();
  const doubleSidedNames: string[] = [];
  let doubleSidedCount = 0;
  let singleSidedCount = 0;

  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    meshes += 1;
    const g = m.geometry;
    if (g) {
      const pos = g.attributes.position;
      triangles += Math.round(g.index ? g.index.count / 3 : pos ? pos.count / 3 : 0);
    }
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat)) continue;
      seenMats.add(mat);
      const std = mat as THREE.MeshStandardMaterial;
      if (std.alphaTest > 0) cutoutCount += 1;
      if (std.side === THREE.DoubleSide) {
        doubleSidedCount += 1;
        doubleSidedNames.push(mat.name || 'unnamed');
      } else {
        singleSidedCount += 1;
      }
    }
  });

  return {
    meshes,
    triangles,
    materials: seenMats.size,
    doubleSidedCount,
    singleSidedCount,
    doubleSidedNames,
    cutoutCount,
    animations,
    width: size.x,
    height: size.y,
    depth: size.z,
    minY: _scratchBox.min.y,
  };
}

function countUniqueMaterialsInGroup(root: THREE.Object3D): number {
  const seen = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (!obj.visible) return;
    const m = obj as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (mat) seen.add(mat);
    }
  });
  return seen.size;
}

function buildScaleReferenceGroup(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'SonkoScaleReference';

  const grid = new THREE.GridHelper(10, 10, 0xd97706, 0x5c4030);
  grid.position.y = 0.004;
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.42;
  g.add(grid);

  const barMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    roughness: 0.55,
    metalness: 0.1,
  });
  const baseDiscGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.025, 20);
  const baseDisc = new THREE.Mesh(baseDiscGeo, barMat);
  baseDisc.position.set(-2.35, 0.0125, 0);
  g.add(baseDisc);

  const postGeo = new THREE.CylinderGeometry(0.032, 0.038, 1.31, 14);
  const post = new THREE.Mesh(postGeo, barMat);
  post.position.set(-2.35, 1.31 / 2, 0);
  g.add(post);

  const headGeo = new THREE.SphereGeometry(0.105, 14, 12);
  const head = new THREE.Mesh(headGeo, barMat);
  head.position.set(-2.35, 1.31 - 0.105, 0);
  g.add(head);

  const rulerMat = new THREE.MeshBasicMaterial({ color: '#FAF3E8', transparent: true, opacity: 0.55 });
  const poleGeo = new THREE.CylinderGeometry(0.012, 0.012, 4.2, 8);
  const pole = new THREE.Mesh(poleGeo, rulerMat);
  pole.position.set(2.45, 2.1, 0);
  g.add(pole);

  const tickGeo = new THREE.BoxGeometry(0.24, 0.018, 0.018);
  for (let m = 1; m <= 4; m++) {
    const tick = new THREE.Mesh(tickGeo, rulerMat);
    tick.position.set(2.33, m, 0);
    g.add(tick);
  }

  return g;
}

function disposeSubtreeNonShared(root: THREE.Object3D): void {
  const extraTextures = root.userData?.__extraTextures as THREE.Texture[] | undefined;
  if (extraTextures) {
    for (const t of extraTextures) {
      if (!isSharedResource(t)) t.dispose();
    }
  }
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh && !(obj as THREE.LineSegments).isLineSegments) return;
    if (m.geometry && !isSharedResource(m.geometry)) {
      m.geometry.dispose();
    }
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats) {
      if (!mat || isSharedResource(mat)) continue;
      mat.dispose();
    }
  });
}

// Clear courtyard inspection spot for single-specimen overlay on Existing/BAF-02 compound views
const COMPOUND_SPOT = { x: -4.2, z: 2.2 };

interface Baf03PlacementSpec {
  assetKey: string;
  x: number;
  z: number;
  yOffset?: number;
  rotY: number;
  scale?: number;
  castShadow?: boolean;
}

// Intentional Village Compound composition matching `compoundArchitecture.ts` ground-truth coords:
//   - Homestead house & veranda on West (x=-7.1, z=-1.7), veranda deck +0.30m facing East (+X)
//   - South gutter downpipe aligns with Polytank water tank (-4.05, 2.55)
//   - Central SONKO hopscotch court around (0.4, -0.2) stays 100% clear & unobstructed!
const BAF03_COMPOUND_PLACEMENTS: Baf03PlacementSpec[] = [
  // Primary architecture
  { assetKey: 'baf03_homestead_house', x: -7.1, z: -1.7, rotY: 0, scale: 1.0, castShadow: true },

  // Perimeter timber fence flanking North, South & East gate entrance corridor
  { assetKey: 'baf03_timber_fence_module', x: -5.8, z: -8.6, rotY: 0, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: -2.6, z: -8.6, rotY: 0, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 0.6, z: -8.6, rotY: 0, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 3.8, z: -8.6, rotY: 0, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 7.0, z: -8.6, rotY: 0, scale: 1.0, castShadow: true },

  { assetKey: 'baf03_timber_fence_module', x: -5.8, z: 8.2, rotY: 0, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: -2.6, z: 8.2, rotY: 0, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 0.6, z: 8.2, rotY: 0, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 3.8, z: 8.2, rotY: 0, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 7.0, z: 8.2, rotY: 0, scale: 1.0, castShadow: true },

  // East fence with generous entrance corridor gap at z ∈ [-1.6, 2.0]
  { assetKey: 'baf03_timber_fence_module', x: 8.6, z: -6.9, rotY: Math.PI / 2, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 8.6, z: -3.7, rotY: Math.PI / 2, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 8.6, z: 3.4, rotY: Math.PI / 2, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_timber_fence_module', x: 8.6, z: 6.6, rotY: Math.PI / 2, scale: 1.0, castShadow: true },

  // Household props (grounded naturally on yard or +0.30m concrete veranda deck)
  { assetKey: 'baf03_water_tank_polytank', x: -4.05, z: 2.55, rotY: 0.35, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_jerrycan_pair', x: -3.15, z: 2.75, rotY: 0.42, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_wooden_bench', x: -5.45, z: -3.75, yOffset: 0.30, rotY: Math.PI / 2, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_wooden_bench', x: -3.45, z: 5.05, rotY: 0.38, scale: 1.0, castShadow: true },
  { assetKey: 'baf03_clay_water_pot', x: -5.55, z: 0.45, yOffset: 0.30, rotY: 0.65, scale: 1.0, castShadow: true },

  // Multi-variant shade trees & banana garden (`lusuku`) framing depth around clear court
  { assetKey: 'baf03_broadleaf_shade_a', x: -4.4, z: 5.9, rotY: 0.4, scale: 1.06, castShadow: true },
  { assetKey: 'baf03_broadleaf_shade_a', x: 5.8, z: -5.7, rotY: 2.35, scale: 0.96, castShadow: true },
  { assetKey: 'baf03_broadleaf_shade_a', x: -12.4, z: -3.2, rotY: 1.25, scale: 1.15, castShadow: true },

  { assetKey: 'baf03_matooke_clump_a', x: -3.1, z: -5.5, rotY: 0.72, scale: 1.02, castShadow: true },
  { assetKey: 'baf03_matooke_clump_b', x: -0.9, z: -6.2, rotY: 2.25, scale: 0.96, castShadow: true },
  { assetKey: 'baf03_matooke_clump_a', x: -5.5, z: -7.1, rotY: -0.45, scale: 0.88, castShadow: true },
  { assetKey: 'baf03_matooke_clump_b', x: 4.9, z: 5.1, rotY: 1.48, scale: 1.05, castShadow: true },
  { assetKey: 'baf03_matooke_clump_a', x: 2.5, z: 6.3, rotY: -1.12, scale: 0.90, castShadow: true },

  // Edge grass & weeds tucked around walls, fence curbs, tank & shade roots (no shadows!)
  { assetKey: 'baf03_tropical_grass_cluster', x: -4.3, z: -4.2, rotY: 0.4, scale: 1.15, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: -3.6, z: -5.9, rotY: 1.8, scale: 1.28, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: -1.5, z: -7.6, rotY: 0.9, scale: 1.32, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: 2.1, z: -7.8, rotY: 2.5, scale: 1.20, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: 5.8, z: -7.4, rotY: 0.3, scale: 1.25, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: 7.7, z: -4.5, rotY: 1.2, scale: 1.15, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: 7.6, z: 3.9, rotY: 2.1, scale: 1.18, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: 5.2, z: 6.9, rotY: 0.7, scale: 1.32, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: 1.6, z: 7.2, rotY: 1.6, scale: 1.24, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: -2.8, z: 7.1, rotY: 2.8, scale: 1.28, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: -5.6, z: 5.6, rotY: 0.5, scale: 1.34, castShadow: false },
  { assetKey: 'baf03_tropical_grass_cluster', x: -4.9, z: 3.3, rotY: 1.9, scale: 1.05, castShadow: false },
];

export const LibraryAssetPreview: React.FC<LibraryAssetPreviewProps> = ({
  primaryTarget,
  proceduralPreviewId = null,
  compareTarget = null,
  lightingId,
  stageMode,
  compoundFloraMode = 'baf03',
  compoundCameraPreset = 'hero_34',
  baf02ClearingPlacements = [],
  baf03Assets = {},
  wireframe,
  showScaleRef,
  turntable = false,
  resetSignal = 0,
  className = '',
  onPrimaryStats,
  onCompareStats,
  onCompoundStats,
  onError,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [baf03Loading, setBaf03Loading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const onPrimaryStatsRef = useRef(onPrimaryStats);
  onPrimaryStatsRef.current = onPrimaryStats;
  const onCompareStatsRef = useRef(onCompareStats);
  onCompareStatsRef.current = onCompareStats;
  const onCompoundStatsRef = useRef(onCompoundStats);
  onCompoundStatsRef.current = onCompoundStats;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const turntableRef = useRef(turntable);
  turntableRef.current = turntable;
  const stageModeRef = useRef(stageMode);
  stageModeRef.current = stageMode;
  const compoundFloraModeRef = useRef(compoundFloraMode);
  compoundFloraModeRef.current = compoundFloraMode;
  const prevStageModeRef = useRef<LibraryStageMode>(stageMode);

  const rigRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    renderer: THREE.WebGLRenderer;
    hemi: THREE.HemisphereLight;
    key: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    studioPlinth: THREE.Mesh;
    scaleGroup: THREE.Group;
    compoundGroup: THREE.Group | null;
    compoundTextures: ReturnType<typeof createCompoundTextures> | null;
    compoundExistingTerrain: THREE.Object3D | null;
    compoundExistingArch: THREE.Object3D | null;
    compoundExistingFlora: THREE.Group;
    compoundBaf02Flora: THREE.Group;
    compoundBaf03Group: THREE.Group;
    compoundBaf03Ground: Baf03GroundRig | null;
    baf03BaseScenes: THREE.Object3D[];
    baf03LoadedBytes: number;
    baf03LoadMs: number;
    compoundExistingBananaRig: BananaGroveRig | null;
    activeProceduralDispose: (() => void) | null;
    specimenGroup: THREE.Group;
    primaryWrap: THREE.Group;
    compareWrap: THREE.Group;
    isSoftwareGl: boolean;
    requestRender: () => void;
    fitCamera: () => void;
    applyCompoundCamera: (presetId: CompoundCameraPresetId) => void;
    applyStageAndLighting: (mode: LibraryStageMode, lightId: StudioLightingPresetId, floraMode: CompoundFloraMode) => void;
    emitCompoundStats: (mode: CompoundFloraMode) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(240, container.clientWidth);
    const height = Math.max(200, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onCtxLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onCtxRestored = () => {
      setContextLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onCtxLost);
    renderer.domElement.addEventListener('webglcontextrestored', onCtxRestored);

    const scene = new THREE.Scene();
    const initialLight = STUDIO_LIGHTING_PRESETS.studio_neutral_dark;
    scene.background = new THREE.Color(initialLight.bgHex);
    scene.fog = new THREE.Fog(initialLight.bgHex, initialLight.fogNear, initialLight.fogFar);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 300);
    camera.position.set(5.2, 3.0, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.set(0, 1.8, 0);
    controls.update();

    const hemi = new THREE.HemisphereLight(
      initialLight.hemiSky,
      initialLight.hemiGround,
      initialLight.hemiIntensity
    );
    scene.add(hemi);

    const key = new THREE.DirectionalLight(initialLight.keyColor, initialLight.keyIntensity);
    key.position.set(...initialLight.keyPos).multiplyScalar(2.4);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 55;
    const d = 14;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.025;
    scene.add(key);

    const fill = new THREE.DirectionalLight(initialLight.fillColor, initialLight.fillIntensity);
    fill.position.set(-5.0, 4.0, -3.5);
    scene.add(fill);

    const rim = new THREE.DirectionalLight(initialLight.rimColor, initialLight.rimIntensity);
    rim.position.set(-3.5, 5.2, 5.0);
    scene.add(rim);

    const plinthGeo = new THREE.CylinderGeometry(7.2, 7.6, 0.08, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: initialLight.plinthHex,
      roughness: 0.9,
      metalness: 0.0,
    });
    const studioPlinth = new THREE.Mesh(plinthGeo, plinthMat);
    studioPlinth.position.y = -0.04;
    studioPlinth.receiveShadow = !isSoftwareGl;
    scene.add(studioPlinth);

    const specimenGroup = new THREE.Group();
    specimenGroup.name = 'LibrarySpecimenRoot';
    scene.add(specimenGroup);

    const primaryWrap = new THREE.Group();
    const compareWrap = new THREE.Group();
    specimenGroup.add(primaryWrap);
    specimenGroup.add(compareWrap);

    const scaleGroup = buildScaleReferenceGroup();
    specimenGroup.add(scaleGroup);

    const compoundExistingFlora = new THREE.Group();
    compoundExistingFlora.name = 'CompoundExistingFloraCompare';
    const compoundBaf02Flora = new THREE.Group();
    compoundBaf02Flora.name = 'CompoundBaf02FloraCompare';
    const compoundBaf03Group = new THREE.Group();
    compoundBaf03Group.name = 'CompoundBaf03Benchmark';

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = typeof gl.fenceSync === 'function' ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const emitCompoundStats = (mode: CompoundFloraMode) => {
      const rig = rigRef.current;
      if (!rig || stageModeRef.current !== 'compound' || !rig.compoundGroup) return;
      onCompoundStatsRef.current?.({
        activeMode: mode,
        triangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
        geometries: renderer.info.memory.geometries,
        materials: countUniqueMaterialsInGroup(rig.compoundGroup),
        textures: renderer.info.memory.textures,
        assetBytes: mode === 'baf03' ? rig.baf03LoadedBytes : 0,
        loadMs: mode === 'baf03' ? rig.baf03LoadMs : 0,
        isSoftwareGl,
      });
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        if (stageModeRef.current === 'compound') {
          emitCompoundStats(compoundFloraModeRef.current);
        }
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    let lastTime = performance.now();
    let spinRaf = 0;
    const spinTick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (
        turntableRef.current &&
        !isSoftwareGl &&
        stageModeRef.current === 'studio' &&
        primaryWrap.children.length > 0 &&
        compareWrap.children.length === 0
      ) {
        primaryWrap.rotation.y += dt * 0.42;
        requestRender();
      }
      spinRaf = requestAnimationFrame(spinTick);
    };
    spinRaf = requestAnimationFrame(spinTick);

    controls.addEventListener('change', requestRender);

    const applyCompoundCamera = (presetId: CompoundCameraPresetId) => {
      const p = COMPOUND_CAMERA_PRESETS.find((c) => c.id === presetId) ?? COMPOUND_CAMERA_PRESETS[0];
      camera.near = 0.08;
      camera.far = 260;
      camera.updateProjectionMatrix();
      camera.position.set(...p.position);
      controls.target.set(...p.target);
      controls.update();
      requestRender();
    };

    const fitCamera = () => {
      if (stageModeRef.current === 'compound') {
        applyCompoundCamera(compoundCameraPreset);
        return;
      }
      specimenGroup.updateMatrixWorld(true);
      _scratchBox.setFromObject(primaryWrap);
      if (compareWrap.children.length > 0) {
        const cmpBox = new THREE.Box3().setFromObject(compareWrap);
        if (!cmpBox.isEmpty()) _scratchBox.union(cmpBox);
      }
      if (_scratchBox.isEmpty()) {
        camera.position.set(4.8, 2.8, 5.8);
        controls.target.set(0, 1.5, 0);
        controls.update();
        requestRender();
        return;
      }
      const sphere = _scratchBox.getBoundingSphere(new THREE.Sphere());
      const center = sphere.center;
      const radius = Math.max(0.35, sphere.radius);
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov * 0.5) * Math.max(0.5, camera.aspect));
      const limitingFov = Math.min(vFov, hFov);
      const dist = (radius / Math.sin(limitingFov * 0.5)) * 1.18;
      camera.near = Math.max(0.02, radius / 120);
      camera.far = Math.max(240, dist * 20);
      camera.updateProjectionMatrix();
      controls.target.copy(center);
      camera.position.set(center.x + dist * 0.58, center.y + dist * 0.24, center.z + dist * 0.78);
      controls.update();
      requestRender();
    };

    const ensureCompoundContext = (): THREE.Group => {
      const rig = rigRef.current;
      if (rig?.compoundGroup) return rig.compoundGroup;
      const g = new THREE.Group();
      g.name = 'IsolatedVillageCompoundPreview';
      const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
      const textures = createCompoundTextures(maxAniso, isSoftwareGl);

      const terrain = buildCompoundTerrain({
        courtyardAlbedo: textures.murramAlbedo,
        courtyardNormal: textures.murramNormal,
        courtyardRoughness: textures.murramRoughness,
        courtyardAO: textures.murramAO,
        grassAlbedo: textures.grassAlbedo,
        grassNormal: textures.grassNormal,
        grassRoughness: textures.grassRoughness,
      });
      g.add(terrain);

      const arch = buildCompoundArchitecture(textures, 4, !isSoftwareGl);
      g.add(arch);

      const oakProtos = getProceduralOakTreeLodPrototypes(4).lod0;
      const oakMeshGroup = new THREE.Group();
      for (const part of oakProtos[0] ?? []) {
        const m = new THREE.Mesh(part.geometry, part.material);
        m.castShadow = !isSoftwareGl;
        m.receiveShadow = !isSoftwareGl;
        oakMeshGroup.add(m);
      }
      oakMeshGroup.position.set(-7.6, groundHeightAt(-7.6, -2.2), -2.2);
      compoundExistingFlora.add(oakMeshGroup);

      const bananaRig = buildOptimizedBananaGroves({
        clumps: [
          { x: -1.4, z: -2.4, seed: 11, scale: 1.0, rotY: 0.4 },
          { x: -6.8, z: 4.8, seed: 19, scale: 0.88, rotY: 1.8 },
        ],
        heightAt: groundHeightAt,
        textures,
        isSoftwareGl,
        shadowsEnabled: !isSoftwareGl,
        namePrefix: 'PreviewExistingCompoundBananas',
      });
      compoundExistingFlora.add(bananaRig.group);

      const baf03Ground = buildBaf03MurramGround(maxAniso, isSoftwareGl);
      compoundBaf03Group.add(baf03Ground.group);

      g.add(compoundExistingFlora);
      g.add(compoundBaf02Flora);
      g.add(compoundBaf03Group);

      scene.add(g);
      if (rig) {
        rig.compoundGroup = g;
        rig.compoundTextures = textures;
        rig.compoundExistingTerrain = terrain;
        rig.compoundExistingArch = arch;
        rig.compoundBaf03Ground = baf03Ground;
        rig.compoundExistingBananaRig = bananaRig;
      }
      return g;
    };

    const applyStageAndLighting = (
      mode: LibraryStageMode,
      lightId: StudioLightingPresetId,
      floraMode: CompoundFloraMode
    ) => {
      const preset = STUDIO_LIGHTING_PRESETS[lightId] ?? STUDIO_LIGHTING_PRESETS.studio_neutral_dark;
      const isCompound = mode === 'compound';
      const isBaf03 = isCompound && floraMode === 'baf03';

      const bgHex =
        isCompound && (lightId === 'studio_softbox' || lightId === 'studio_neutral_dark')
          ? '#B9D6EB'
          : preset.bgHex;
      scene.background = new THREE.Color(bgHex);
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.set(bgHex);
        scene.fog.near = isCompound ? 26 : preset.fogNear * 2.1;
        scene.fog.far = isCompound ? 95 : preset.fogFar * 2.3;
      }

      hemi.color.set(preset.hemiSky);
      hemi.groundColor.set(preset.hemiGround);
      hemi.intensity = preset.hemiIntensity;

      key.color.set(preset.keyColor);
      key.intensity = preset.keyIntensity;
      key.position.set(...preset.keyPos).multiplyScalar(isCompound ? 4.4 : 2.6);

      const sd = isCompound ? 14 : 8;
      if (key.shadow.camera.right !== sd) {
        key.shadow.camera.left = -sd;
        key.shadow.camera.right = sd;
        key.shadow.camera.top = sd;
        key.shadow.camera.bottom = -sd;
        key.shadow.camera.updateProjectionMatrix();
      }

      fill.color.set(preset.fillColor);
      fill.intensity = preset.fillIntensity;

      rim.color.set(preset.rimColor);
      rim.intensity = preset.rimIntensity;

      renderer.toneMappingExposure = preset.exposure;
      plinthMat.color.set(preset.plinthHex);

      if (isCompound) {
        const cg = ensureCompoundContext();
        cg.visible = true;
        studioPlinth.visible = false;
        specimenGroup.visible = !isBaf03;
        const groundY = groundHeightAt(COMPOUND_SPOT.x, COMPOUND_SPOT.z);
        specimenGroup.position.set(COMPOUND_SPOT.x, groundY, COMPOUND_SPOT.z);
        key.target.position.set(isBaf03 ? -2.2 : COMPOUND_SPOT.x, isBaf03 ? 0.5 : groundY, isBaf03 ? -0.5 : COMPOUND_SPOT.z);
        key.target.updateMatrixWorld();
      } else {
        if (rigRef.current?.compoundGroup) {
          rigRef.current.compoundGroup.visible = false;
        }
        studioPlinth.visible = true;
        specimenGroup.visible = true;
        specimenGroup.position.set(0, 0, 0);
        key.target.position.set(0, 0, 0);
        key.target.updateMatrixWorld();
      }
      requestRender();
    };

    rigRef.current = {
      scene,
      camera,
      controls,
      renderer,
      hemi,
      key,
      fill,
      rim,
      studioPlinth,
      scaleGroup,
      compoundGroup: null,
      compoundTextures: null,
      compoundExistingTerrain: null,
      compoundExistingArch: null,
      compoundExistingFlora,
      compoundBaf02Flora,
      compoundBaf03Group,
      compoundBaf03Ground: null,
      baf03BaseScenes: [],
      baf03LoadedBytes: 0,
      baf03LoadMs: 0,
      compoundExistingBananaRig: null,
      activeProceduralDispose: null,
      specimenGroup,
      primaryWrap,
      compareWrap,
      isSoftwareGl,
      requestRender,
      fitCamera,
      applyCompoundCamera,
      applyStageAndLighting,
      emitCompoundStats,
    };

    const ro = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(200, container.clientWidth);
      const h = Math.max(180, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(spinRaf);
      window.clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('webglcontextlost', onCtxLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onCtxRestored);

      if (rigRef.current?.activeProceduralDispose) {
        rigRef.current.activeProceduralDispose();
        rigRef.current.activeProceduralDispose = null;
      }
      for (const child of [...primaryWrap.children]) {
        disposeLoadedModel(child);
        primaryWrap.remove(child);
      }
      for (const child of [...compareWrap.children]) {
        disposeLoadedModel(child);
        compareWrap.remove(child);
      }
      for (const child of [...compoundBaf02Flora.children]) {
        disposeLoadedModel(child);
        compoundBaf02Flora.remove(child);
      }
      if (rigRef.current?.baf03BaseScenes.length) {
        for (const base of rigRef.current.baf03BaseScenes) {
          disposeLoadedModel(base);
        }
        rigRef.current.baf03BaseScenes = [];
      }
      compoundBaf03Group.clear();
      if (rigRef.current?.compoundBaf03Ground) {
        rigRef.current.compoundBaf03Ground.dispose();
        rigRef.current.compoundBaf03Ground = null;
      }
      if (rigRef.current?.compoundExistingBananaRig) {
        rigRef.current.compoundExistingBananaRig.dispose();
        rigRef.current.compoundExistingBananaRig = null;
      }
      disposeSubtreeNonShared(scaleGroup);
      if (rigRef.current?.compoundGroup) {
        disposeSubtreeNonShared(rigRef.current.compoundGroup);
      }
      plinthGeo.dispose();
      plinthMat.dispose();
      envTarget.dispose();
      controls.dispose();
      renderer.dispose();
      rigRef.current = null;
    };
  }, []);

  // Apply stage mode & lighting preset updates (preserve camera pose when already inside compound mode!)
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rig.applyStageAndLighting(stageMode, lightingId, compoundFloraMode);
    if (stageMode !== prevStageModeRef.current) {
      prevStageModeRef.current = stageMode;
      rig.fitCamera();
    } else if (stageMode === 'studio') {
      rig.fitCamera();
    }
  }, [stageMode, lightingId, compoundFloraMode]);

  // Apply consistent compound camera preset explicitly when user clicks a viewpoint button
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig || stageMode !== 'compound') return;
    rig.applyCompoundCamera(compoundCameraPreset);
  }, [stageMode, compoundCameraPreset]);

  // Apply Existing vs BAF-02 vs BAF-03 visibility & lazy loading inside isolated Village Compound stage
  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    const isCompound = stageMode === 'compound';
    const isExisting = isCompound && compoundFloraMode === 'existing';
    const isBaf02 = isCompound && compoundFloraMode === 'baf02';
    const isBaf03 = isCompound && compoundFloraMode === 'baf03';

    if (rig.compoundExistingTerrain) rig.compoundExistingTerrain.visible = isExisting || isBaf02;
    if (rig.compoundExistingArch) rig.compoundExistingArch.visible = isExisting || isBaf02;
    rig.compoundExistingFlora.visible = isExisting;
    rig.compoundBaf02Flora.visible = isBaf02;
    rig.compoundBaf03Group.visible = isBaf03;

    if (!isCompound) {
      onCompoundStatsRef.current?.(null);
      return;
    }

    // Lazy load BAF-02 clearing placements if needed
    if (isBaf02 && baf02ClearingPlacements.length > 0 && rig.compoundBaf02Flora.children.length === 0) {
      let cancelled = false;
      void (async () => {
        const loaded = await Promise.all(
          baf02ClearingPlacements.map(async (p) => {
            try {
              const res = await load3DModelFromUrl(p.url, p.label);
              return { p, res };
            } catch {
              return null;
            }
          })
        );
        if (cancelled) {
          for (const item of loaded) {
            if (item) disposeLoadedModel(item.res.scene);
          }
          return;
        }
        for (const item of loaded) {
          if (!item) continue;
          const { p, res } = item;
          const root = res.scene;
          root.position.set(p.x, groundHeightAt(p.x, p.z), p.z);
          root.rotation.y = p.rotY;
          root.scale.setScalar(p.scale);
          root.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            m.castShadow = !rig.isSoftwareGl;
            m.receiveShadow = !rig.isSoftwareGl;
          });
          rig.compoundBaf02Flora.add(root);
        }
        rig.requestRender();
      })();
      return () => {
        cancelled = true;
      };
    }

    // Lazy load full BAF-03 Village Compound GLBs once (shared base scenes cloned for zero VRAM bloat!)
    if (isBaf03 && rig.baf03BaseScenes.length === 0) {
      const neededKeys = Array.from(new Set(BAF03_COMPOUND_PLACEMENTS.map((p) => p.assetKey)));
      const available = neededKeys.filter((k) => Boolean(baf03Assets[k]?.url));
      if (available.length === 0) {
        rig.requestRender();
        return;
      }

      let cancelled = false;
      setBaf03Loading(true);
      const tStart = performance.now();

      void (async () => {
        const baseMap = new Map<string, THREE.Object3D>();
        let totalBytes = 0;

        const results = await Promise.all(
          available.map(async (key) => {
            const entry = baf03Assets[key]!;
            try {
              const res = await load3DModelFromUrl(entry.url, entry.label);
              return { key, scene: res.scene, bytes: entry.bytes };
            } catch {
              return null;
            }
          })
        );

        if (cancelled) {
          for (const r of results) {
            if (r) disposeLoadedModel(r.scene);
          }
          setBaf03Loading(false);
          return;
        }

        for (const r of results) {
          if (!r) continue;
          baseMap.set(r.key, r.scene);
          rig.baf03BaseScenes.push(r.scene);
          totalBytes += r.bytes;
        }

        for (const spec of BAF03_COMPOUND_PLACEMENTS) {
          const base = baseMap.get(spec.assetKey);
          if (!base) continue;
          const inst = base.clone(true);
          const gy = groundHeightAt(spec.x, spec.z) + (spec.yOffset ?? 0);
          inst.position.set(spec.x, gy, spec.z);
          inst.rotation.y = spec.rotY;
          if (spec.scale && spec.scale !== 1.0) {
            inst.scale.setScalar(spec.scale);
          }
          inst.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            m.castShadow = !rig.isSoftwareGl && Boolean(spec.castShadow);
            m.receiveShadow = !rig.isSoftwareGl;
          });
          rig.compoundBaf03Group.add(inst);
        }

        rig.baf03LoadedBytes = totalBytes;
        rig.baf03LoadMs = Math.round(performance.now() - tStart);
        setBaf03Loading(false);
        rig.requestRender();
      })();

      return () => {
        cancelled = true;
      };
    }

    rig.requestRender();
  }, [stageMode, compoundFloraMode, baf02ClearingPlacements, baf03Assets]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    rig.scaleGroup.visible = showScaleRef;
    rig.requestRender();
  }, [showScaleRef]);

  useEffect(() => {
    if (resetSignal === 0) return;
    rigRef.current?.fitCamera();
  }, [resetSignal]);

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;
    const applyWire = (group: THREE.Group) => {
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (mat && 'wireframe' in mat) {
            (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
          }
        }
      });
    };
    applyWire(rig.primaryWrap);
    applyWire(rig.compareWrap);
    applyWire(rig.compoundBaf03Group);
    rig.requestRender();
  }, [wireframe]);

  const primaryUrl = primaryTarget?.url ?? '';
  const primaryName = primaryTarget?.nameHint ?? primaryTarget?.label ?? 'model.glb';
  const compareUrl = compareTarget?.url ?? '';
  const compareName = compareTarget?.nameHint ?? compareTarget?.label ?? 'compare.glb';

  useEffect(() => {
    const rig = rigRef.current;
    if (!rig) return;

    const clearGroup = (g: THREE.Group) => {
      for (const child of [...g.children]) {
        disposeLoadedModel(child);
        g.remove(child);
      }
      g.position.set(0, 0, 0);
      g.rotation.set(0, 0, 0);
    };

    if (rig.activeProceduralDispose) {
      rig.activeProceduralDispose();
      rig.activeProceduralDispose = null;
    }
    clearGroup(rig.primaryWrap);
    clearGroup(rig.compareWrap);
    setError(null);
    onErrorRef.current?.(null);
    onPrimaryStatsRef.current?.(null);
    onCompareStatsRef.current?.(null);

    if (!primaryUrl && proceduralPreviewId) {
      setLoading(false);
      const wrap = new THREE.Group();
      if (proceduralPreviewId === 'existing_broadleaf_tree') {
        const oakLod0 = getProceduralOakTreeLodPrototypes(4).lod0[0] ?? [];
        for (const part of oakLod0) {
          const m = new THREE.Mesh(part.geometry, part.material);
          m.castShadow = !rig.isSoftwareGl;
          m.receiveShadow = !rig.isSoftwareGl;
          wrap.add(m);
        }
        rig.activeProceduralDispose = () => {
          wrap.clear();
        };
      } else if (proceduralPreviewId === 'existing_banana_grove') {
        const textures =
          rig.compoundTextures ??
          createCompoundTextures(Math.min(4, rig.renderer.capabilities.getMaxAnisotropy()), rig.isSoftwareGl);
        const ownedTextures = !rig.compoundTextures;
        const bananaRig = buildOptimizedBananaGroves({
          clumps: [{ x: 0, z: 0, seed: 7, scale: 1.0, rotY: 0.25 }],
          heightAt: () => 0,
          textures,
          isSoftwareGl: rig.isSoftwareGl,
          shadowsEnabled: !rig.isSoftwareGl,
          namePrefix: 'LibraryInspectExistingBanana',
        });
        wrap.add(bananaRig.group);
        rig.activeProceduralDispose = () => {
          bananaRig.dispose();
          if (ownedTextures) {
            textures.murramAlbedo?.dispose?.();
            textures.murramNormal?.dispose?.();
            textures.murramRoughness?.dispose?.();
            textures.murramAO?.dispose?.();
            textures.grassAlbedo?.dispose?.();
            textures.grassNormal?.dispose?.();
            textures.grassRoughness?.dispose?.();
          }
        };
      }

      wrap.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(wrap);
      const center = box.getCenter(new THREE.Vector3());
      wrap.position.set(-center.x, -box.min.y, -center.z);
      rig.primaryWrap.add(wrap);
      onPrimaryStatsRef.current?.(measureObjectStats(wrap, 0));
      rig.scaleGroup.visible = showScaleRef;
      if (stageModeRef.current === 'studio') rig.fitCamera();
      else rig.requestRender();
      return;
    }

    if (!primaryUrl) {
      setLoading(false);
      rig.requestRender();
      return;
    }

    let cancelled = false;
    setLoading(true);

    void (async () => {
      try {
        const [primaryLoaded, compareLoaded] = await Promise.all([
          load3DModelFromUrl(primaryUrl, primaryName),
          compareUrl ? load3DModelFromUrl(compareUrl, compareName) : Promise.resolve(null),
        ]);

        if (cancelled) {
          disposeLoadedModel(primaryLoaded.scene);
          if (compareLoaded) disposeLoadedModel(compareLoaded.scene);
          return;
        }

        const pRoot = primaryLoaded.scene;
        pRoot.updateMatrixWorld(true);
        const pBox = new THREE.Box3().setFromObject(pRoot);
        const pSize = pBox.getSize(new THREE.Vector3());
        const pCenter = pBox.getCenter(new THREE.Vector3());

        pRoot.position.set(-pCenter.x, -pBox.min.y, -pCenter.z);
        pRoot.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh) return;
          m.castShadow = !rig.isSoftwareGl;
          m.receiveShadow = !rig.isSoftwareGl;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (mat && 'wireframe' in mat) {
              (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
            }
          }
        });
        rig.primaryWrap.add(pRoot);

        const pStats = measureObjectStats(pRoot, primaryLoaded.animations.length);
        onPrimaryStatsRef.current?.(pStats);

        if (compareLoaded) {
          const cRoot = compareLoaded.scene;
          cRoot.updateMatrixWorld(true);
          const cBox = new THREE.Box3().setFromObject(cRoot);
          const cSize = cBox.getSize(new THREE.Vector3());
          const cCenter = cBox.getCenter(new THREE.Vector3());
          cRoot.position.set(-cCenter.x, -cBox.min.y, -cCenter.z);
          cRoot.traverse((obj) => {
            const m = obj as THREE.Mesh;
            if (!m.isMesh) return;
            m.castShadow = !rig.isSoftwareGl;
            m.receiveShadow = !rig.isSoftwareGl;
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of mats) {
              if (mat && 'wireframe' in mat) {
                (mat as THREE.MeshStandardMaterial).wireframe = wireframe;
              }
            }
          });
          rig.compareWrap.add(cRoot);

          const spacing = Math.max(3.6, (pSize.x + cSize.x) * 0.58);
          rig.primaryWrap.position.x = -spacing * 0.5;
          rig.compareWrap.position.x = spacing * 0.5;

          const cStats = measureObjectStats(cRoot, compareLoaded.animations.length);
          onCompareStatsRef.current?.(cStats);
        } else {
          rig.primaryWrap.position.x = 0;
        }

        rig.scaleGroup.visible = showScaleRef;
        if (stageModeRef.current === 'studio') rig.fitCamera();
        else rig.requestRender();
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : 'Failed to load GLB asset.';
          setError(msg);
          onErrorRef.current?.(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [primaryUrl, primaryName, compareUrl, compareName, proceduralPreviewId]);

  const busy = loading || baf03Loading;

  return (
    <div className={`relative overflow-hidden bg-[#0D0604] ${className}`}>
      <div ref={mountRef} className="absolute inset-0" />

      {contextLost && (
        <div className="absolute inset-0 bg-[#1B0A08]/95 flex flex-col items-center justify-center p-4 text-center gap-2 z-20">
          <AlertTriangle className="w-7 h-7 text-amber-300" aria-hidden="true" />
          <span className="text-sm font-semibold text-[#FAF3E8]">WebGL Context Lost</span>
          <span className="text-xs text-[#E5D3BE]/75">Waiting for browser graphics recovery...</span>
        </div>
      )}

      {busy && (
        <div className="absolute inset-0 bg-[#0D0604]/80 flex flex-col items-center justify-center gap-2 pointer-events-none z-10">
          <Loader2 className="w-6 h-6 text-amber-300 animate-spin" aria-hidden="true" />
          <span className="text-xs text-amber-200">
            {baf03Loading ? 'Assembling BAF-03 Village Compound...' : 'Loading optimized GLB...'}
          </span>
        </div>
      )}

      {error && !busy && (
        <div className="absolute inset-0 bg-[#1B0A08]/92 flex flex-col items-center justify-center p-4 text-center gap-1.5 z-10">
          <AlertTriangle className="w-6 h-6 text-red-300" aria-hidden="true" />
          <span className="text-xs font-semibold text-red-300">Preview Unavailable</span>
          <span className="text-[11px] text-[#E5D3BE]/75 max-w-sm">{error}</span>
        </div>
      )}

      {!busy && !error && (primaryTarget || proceduralPreviewId || stageMode === 'compound') && (
        <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 text-[10px]">
          <span className="px-2 py-0.5 rounded bg-black/75 text-[#E5D3BE]/90">
            Drag to orbit · Scroll to zoom · True metric scale (m)
          </span>
          {compareTarget && stageMode === 'studio' && (
            <span className="px-2 py-0.5 rounded bg-black/75 text-amber-200 font-semibold">
              L: {primaryTarget?.label} · R: {compareTarget.label}
            </span>
          )}
          {stageMode === 'compound' && (
            <span className="px-2 py-0.5 rounded bg-black/75 text-emerald-200 font-semibold">
              {compoundFloraMode === 'baf03'
                ? 'Village Compound: Experimental (BAF-03)'
                : compoundFloraMode === 'baf02'
                  ? 'Village Compound: Flora (BAF-02)'
                  : 'Village Compound: Existing (Procedural)'}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

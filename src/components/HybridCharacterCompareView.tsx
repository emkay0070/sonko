/**
 * SCE-02 Cinematic Character Art Direction Review Studio (Namukasa).
 *
 * Renders Legacy Procedural Namukasa side-by-side against the Hybrid Ara 3D Gen
 * Namukasa GLB under identical lighting, ground plane, and camera framing.
 *
 * Controls clearly distinguish:
 *   - GLB Variant (3 contemporary Ugandan outfits)
 *   - Attached Hair (4 scalp-conforming African hairstyles, instant swap)
 *   - Material (6 calibrated African skin tones, garment/hair/shoe colors)
 *   - Morph (facial expressions & manual blendshape sliders)
 *   - Scale (height & build around grounded feet)
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  Activity,
  Camera,
  ChevronDown,
  ChevronUp,
  Palette,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Smile,
  Sun,
} from 'lucide-react';
import { Link } from '../router';
import {
  applyHybridBodyProportions,
  applyHybridCharacterAppearance,
  applyHybridManualMorphs,
  applyHybridTossActionPose,
  createDefaultHybridConfig,
  disposeHybridCharacterInstance,
  extractHybridRigBones,
  getHybridCacheTelemetry,
  HybridCacheTelemetry,
  HybridCharacterAppearanceConfig,
  HybridCharacterInstance,
  HybridCharacterStats,
  HybridCharacterTier,
  HybridLodMode,
  loadHybridCharacterInstance,
  measureObject3DStats,
  NAMUKASA_OUTFITS,
  NamukasaOutfitId,
  setHybridCharacterHairstyle,
  updateHybridCharacterLOD,
  updateHybridHairColors,
} from '../scene3d/hybridCharacterAdapter';
import {
  AnimatedGLBMorphState,
  CharacterEmotion,
  createGLBMorphState,
  FacialExpressionPreview,
  SHOE_STYLE_OPTIONS,
  updateGLBMorphAndBreath,
} from '../scene3d/glbAppearance';
import {
  createCharacterAnimationRig,
  LocomotionClipName,
  stepCharacterAnimationRig,
} from '../scene3d/characterAnimations';
import { SONKO_SKIN_TONES, SonkoSkinToneId } from '../scene3d/sonkoSkinMaterial';
import {
  SONKO_AFRICAN_HAIRSTYLES,
  SonkoAfricanHairstyleId,
} from '../scene3d/sonkoHairSystem';
import { createProceduralChildCharacter } from '../scene3d/proceduralCharacter';
import { disposeLoadedModel } from '../scene3d/modelLoader';
import { CompoundTextureLibrary, createCompoundTextures } from '../scene3d/pbrTextures';
import {
  STUDIO_LIGHTING_PRESETS,
  type StudioLightingPresetId,
} from '../scene3d/studioLightingPresets';

type CompareCameraPreset =
  | 'front'
  | 'three_quarter'
  | 'side'
  | 'back'
  | 'face_closeup'
  | 'gameplay_distance'
  | 'idle_posture'
  | 'hopping_pose'
  | 'toss_pose'
  | 'pickup_pose';

type LightingPresetId = StudioLightingPresetId;

type ComparePanelTab = 'views' | 'customize' | 'face' | 'metrics';

interface CameraPresetSpec {
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
  clip?: LocomotionClipName;
  tossPose?: boolean;
}

const COMPARE_PRESETS: Record<CompareCameraPreset, CameraPresetSpec> = {
  front: {
    label: 'Front',
    pos: [0, 0.90, 2.55],
    target: [0, 0.68, 0],
    clip: 'idle',
  },
  three_quarter: {
    label: '3/4',
    pos: [1.55, 1.02, 2.15],
    target: [0, 0.68, 0],
    clip: 'idle',
  },
  side: {
    label: 'Side',
    pos: [2.55, 0.90, 0.12],
    target: [0, 0.68, 0],
    clip: 'idle',
  },
  back: {
    label: 'Back',
    pos: [0, 0.95, -2.55],
    target: [0, 0.72, 0],
    clip: 'idle',
  },
  face_closeup: {
    label: 'Face Close-up',
    pos: [0.56, 1.18, 1.08],
    target: [0.56, 1.12, 0],
    clip: 'idle',
  },
  gameplay_distance: {
    label: 'Gameplay Dist',
    pos: [0, 2.45, 5.4],
    target: [0, 0.65, 0],
    clip: 'idle',
  },
  idle_posture: {
    label: 'Idle Posture',
    pos: [0.95, 0.88, 2.05],
    target: [0.56, 0.66, 0],
    clip: 'idle',
  },
  hopping_pose: {
    label: 'Hopping',
    pos: [1.25, 0.98, 2.25],
    target: [0, 0.66, 0],
    clip: 'hop',
  },
  toss_pose: {
    label: 'Stone-Toss',
    pos: [1.35, 1.02, 2.05],
    target: [0, 0.72, 0],
    clip: 'idle',
    tossPose: true,
  },
  pickup_pose: {
    label: 'Stone Pickup',
    pos: [1.45, 0.78, 1.95],
    target: [0, 0.56, 0],
    clip: 'bend',
  },
};

interface LightingPresetSpec {
  id: LightingPresetId;
  label: string;
  bgHex: string;
  fogNear: number;
  fogFar: number;
  plinthHex: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
}

const LIGHTING_PRESETS = STUDIO_LIGHTING_PRESETS;

const EXPRESSION_OPTIONS: Array<{ id: FacialExpressionPreview; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'smile', label: 'Smile' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'blink', label: 'Blink' },
  { id: 'jawOpen', label: 'Jaw Open' },
];

const OUTFIT_SWATCHES = [
  { label: 'Default', hex: '' },
  { label: 'Cobalt', hex: '#1756CC' },
  { label: 'Terracotta', hex: '#C8561B' },
  { label: 'Teal', hex: '#0F766E' },
  { label: 'Saffron', hex: '#EAB308' },
  { label: 'Crane Red', hex: '#B91C1C' },
  { label: 'Forest', hex: '#166534' },
];

const ACCENT_SWATCHES = [
  { label: 'Default', hex: '' },
  { label: 'Gold', hex: '#FACC15' },
  { label: 'Cream', hex: '#FAF3E8' },
  { label: 'Crimson', hex: '#DC2626' },
  { label: 'Teal', hex: '#0F766E' },
];

const HAIR_TINT_SWATCHES = [
  { label: 'Natural Black', hex: '#1A1412' },
  { label: 'Deep Espresso', hex: '#281912' },
  { label: 'Warm Brown', hex: '#43281A' },
  { label: 'Auburn Tint', hex: '#63301D' },
];

const HAIR_ACCENT_SWATCHES = [
  { label: 'Gold', hex: '#EAB308' },
  { label: 'Terracotta', hex: '#C8561B' },
  { label: 'Cobalt', hex: '#2563EB' },
  { label: 'Cream', hex: '#FAF3E8' },
  { label: 'Crimson', hex: '#DC2626' },
];

interface LegacyActor {
  wrapper: THREE.Group;
  model: THREE.Object3D;
  bones: ReturnType<typeof extractHybridRigBones>['bones'];
  bindQuats: Map<THREE.Bone, THREE.Quaternion>;
  animRig: ReturnType<typeof createCharacterAnimationRig>;
  morphState: AnimatedGLBMorphState;
  stats: HybridCharacterStats;
}

const _tossEuler = new THREE.Euler();
const _tossQuat = new THREE.Quaternion();
const _tossTarget = new THREE.Quaternion();

function applyLegacyTossActionPose(
  bones: ReturnType<typeof extractHybridRigBones>['bones'],
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  dt: number
) {
  const apply = (b: THREE.Bone | undefined, rx: number, ry: number, rz: number) => {
    if (!b) return;
    const bind = bindQuats.get(b);
    if (!bind) return;
    _tossEuler.set(rx, ry, rz, 'XYZ');
    _tossQuat.setFromEuler(_tossEuler);
    _tossTarget.copy(bind).multiply(_tossQuat);
    b.quaternion.slerp(_tossTarget, 1 - Math.exp(-12 * Math.max(0.001, dt)));
  };
  apply(bones.spine, 0.16, -0.22, 0);
  apply(bones.chest, 0.08, -0.18, 0);
  apply(bones.head, -0.06, 0.25, 0);
  apply(bones.upperArmR, 0.85, 0, 0.22);
  apply(bones.foreArmR, -0.62, 0, 0);
  apply(bones.upperArmL, -0.25, 0, -0.22);
  apply(bones.foreArmL, -0.35, 0, 0);
  apply(bones.thighL, -0.24, 0, 0.04);
  apply(bones.shinL, 0.44, 0, 0);
  apply(bones.thighR, -0.14, 0, -0.04);
  apply(bones.shinR, 0.28, 0, 0);
}

interface Props {
  onExitCompare: () => void;
}

function TypeTag({ children }: { children: string }) {
  return (
    <span className="ml-1.5 px-1.5 py-0.5 rounded bg-[#FAF3E8]/8 text-[9px] uppercase tracking-wider text-amber-300/85 font-semibold">
      {children}
    </span>
  );
}

export function HybridCharacterCompareView({ onExitCompare }: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [config, setConfig] = useState<HybridCharacterAppearanceConfig>(() =>
    createDefaultHybridConfig('namukasa')
  );
  const [tier, setTier] = useState<HybridCharacterTier>('studio');
  const [lodMode, setLodMode] = useState<HybridLodMode>('auto');
  const [forceFallback, setForceFallback] = useState(false);
  const [lightingId, setLightingId] = useState<LightingPresetId>('studio_softbox');
  const [activePreset, setActivePreset] = useState<CompareCameraPreset>('front');
  const [animClip, setAnimClip] = useState<LocomotionClipName>('idle');
  const [tossPose, setTossPose] = useState(false);
  const [isPlaying, setIsPlaying] = useState(true);
  const [dockTab, setDockTab] = useState<ComparePanelTab>('views');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [loadingHybrid, setLoadingHybrid] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  const [legacyStats, setLegacyStats] = useState<HybridCharacterStats | null>(null);
  const [hybridStats, setHybridStats] = useState<HybridCharacterStats | null>(null);
  const [hybridFallbackReason, setHybridFallbackReason] = useState<string | null>(null);
  const [renderInfo, setRenderInfo] = useState<{
    calls: number;
    triangles: number;
    hybridDrawCalls: number;
    legacyDrawCalls: number;
  }>({
    calls: 0,
    triangles: 0,
    hybridDrawCalls: 0,
    legacyDrawCalls: 0,
  });
  const [lodTelemetry, setLodTelemetry] = useState<{
    activeTier: number;
    transitions: number;
    distance: number;
  }>({ activeTier: 0, transitions: 0, distance: 0 });
  const [cacheTelemetry, setCacheTelemetry] = useState<HybridCacheTelemetry>(
    getHybridCacheTelemetry()
  );

  const liveRef = useRef({
    clip: 'idle' as LocomotionClipName,
    tossPose: false,
    playing: true,
    expression: 'auto' as FacialExpressionPreview,
    manualMorphs: undefined as HybridCharacterAppearanceConfig['manualMorphWeights'],
    lodMode: 'auto' as HybridLodMode,
  });
  liveRef.current = {
    clip: animClip,
    tossPose,
    playing: isPlaying,
    expression: config.expression,
    manualMorphs: config.manualMorphWeights,
    lodMode,
  };

  const camTargetRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...COMPARE_PRESETS.front.pos),
    target: new THREE.Vector3(...COMPARE_PRESETS.front.target),
  });

  const ctxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    hemi: THREE.HemisphereLight;
    keyLight: THREE.DirectionalLight;
    fillLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    plinth: THREE.Mesh;
    stageGroup: THREE.Group;
    textures: CompoundTextureLibrary;
    isSoftwareGl: boolean;
    legacy: LegacyActor | null;
    hybrid: HybridCharacterInstance | null;
    controls: OrbitControls;
    camera: THREE.PerspectiveCamera;
  } | null>(null);

  const loadOrReloadHybrid = useCallback(async () => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    setLoadingHybrid(true);
    setHybridFallbackReason(null);

    if (ctx.hybrid) {
      disposeHybridCharacterInstance(ctx.hybrid);
      ctx.hybrid = null;
    }

    const inst = await loadHybridCharacterInstance('namukasa', config, {
      tier,
      textures: ctx.textures,
      isSoftwareGl: ctx.isSoftwareGl,
      compactMobile: false,
      phase: 1.4,
      enableSkinSSS: !ctx.isSoftwareGl,
      forceFallback,
    });

    if (!ctxRef.current) {
      disposeHybridCharacterInstance(inst);
      return;
    }

    inst.wrapper.position.set(0.56, 0, 0);
    ctx.stageGroup.add(inst.wrapper);
    ctx.hybrid = inst;
    setHybridStats({ ...inst.stats });
    setHybridFallbackReason(inst.fallbackReason ?? null);
    setCacheTelemetry(getHybridCacheTelemetry());
    setLoadingHybrid(false);
    // Intentionally reload only when GLB tier, outfit variant, or fallback flag changes.
    // Hair, skin, colors, morphs, and proportions update instantaneously in place!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier, config.outfitId, forceFallback]);

  // Mount WebGLRenderer once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    const initialLight = LIGHTING_PRESETS.studio_softbox;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = initialLight.exposure;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context paused. Reload to restore.');
    };
    const onContextRestored = () => setWebglError(null);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(initialLight.bgHex);
    scene.fog = new THREE.Fog(initialLight.bgHex, initialLight.fogNear, initialLight.fogFar);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      45
    );
    camera.position.set(...COMPARE_PRESETS.front.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...COMPARE_PRESETS.front.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.42;
    controls.maxDistance = 15;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.addEventListener('start', () => {
      camTargetRef.current.active = false;
    });

    // Matched 4-point lighting rig for fair Legacy vs Hybrid evaluation
    const hemi = new THREE.HemisphereLight(
      initialLight.hemiSky,
      initialLight.hemiGround,
      initialLight.hemiIntensity
    );
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(initialLight.keyColor, initialLight.keyIntensity);
    keyLight.position.set(...initialLight.keyPos);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(
      initialLight.fillColor,
      initialLight.fillIntensity
    );
    fillLight.position.set(-2.1, 1.8, 2.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(initialLight.rimColor, initialLight.rimIntensity);
    rimLight.position.set(-1.4, 2.5, -2.5);
    scene.add(rimLight);

    const textures = createCompoundTextures(renderer.capabilities.getMaxAnisotropy());

    const plinthGeo = new THREE.CylinderGeometry(1.75, 1.85, 0.08, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: initialLight.plinthHex,
      roughness: 0.9,
      metalness: 0.02,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.04;
    plinth.receiveShadow = true;
    scene.add(plinth);

    const dividerGeo = new THREE.PlaneGeometry(0.012, 1.7);
    dividerGeo.rotateX(-Math.PI / 2);
    const dividerMat = new THREE.MeshBasicMaterial({
      color: '#A16207',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const divider = new THREE.Mesh(dividerGeo, dividerMat);
    divider.position.y = 0.002;
    scene.add(divider);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    // Build Legacy Procedural Namukasa on the LEFT (-0.56m)
    const tLegStart = performance.now();
    const legModel = createProceduralChildCharacter('namukasa', isSoftwareGl, textures, undefined, false);
    const legLoadMs = performance.now() - tLegStart;
    const legWrapper = new THREE.Group();
    legWrapper.name = 'LegacyProceduralNamukasa';
    legWrapper.position.set(-0.56, 0, 0);
    legWrapper.add(legModel);
    stageGroup.add(legWrapper);

    const legRigData = extractHybridRigBones(legModel);
    const legAnimRig = createCharacterAnimationRig(
      legModel,
      legRigData.bones,
      legRigData.bindQuats,
      legRigData.hipsRestY
    );
    const legMorphState = createGLBMorphState(legModel, 1.4);
    const legMeasured = measureObject3DStats(legModel);
    const hc = legModel.getObjectByName('HairLODContainer');
    const h0 = hc?.getObjectByName('HairLOD0');
    const legHairTris =
      typeof h0?.userData.hairTriangles === 'number'
        ? h0.userData.hairTriangles
        : legMeasured.hairTriangles;

    const legStats: HybridCharacterStats = {
      source: 'procedural_fallback',
      tier: 'studio',
      outfitId: 'modern_kitenge',
      hairstyle: 'cornrows',
      loadMs: +legLoadMs.toFixed(2),
      meshCount: legMeasured.primitiveCount,
      primitiveCount: legMeasured.primitiveCount,
      triangleCount: legMeasured.triangleCount,
      bodyTriangles: Math.max(0, legMeasured.triangleCount - legHairTris),
      hairTriangles: legHairTris,
      boneCount: legRigData.totalBoneCount,
      mappedBoneCount: legRigData.mappedBoneCount,
      materialCount: legMeasured.materialCount,
      textureCount: legMeasured.textureCount,
      morphTargetCount: legMeasured.morphTargetCount,
      animationClipCount: legAnimRig.clips.length,
      cacheHit: false,
    };
    setLegacyStats(legStats);

    ctxRef.current = {
      renderer,
      scene,
      hemi,
      keyLight,
      fillLight,
      rimLight,
      plinth,
      stageGroup,
      textures,
      isSoftwareGl,
      legacy: {
        wrapper: legWrapper,
        model: legModel,
        bones: legRigData.bones,
        bindQuats: legRigData.bindQuats,
        animRig: legAnimRig,
        morphState: legMorphState,
        stats: legStats,
      },
      hybrid: null,
      controls,
      camera,
    };

    const onResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let telemetryAccum = 0;

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;

      const { clip, tossPose: isToss, playing, expression, manualMorphs, lodMode: lm } =
        liveRef.current;
      const simDt = playing ? rawDt : 0;
      elapsed += simDt;

      const ctx = ctxRef.current;
      if (ctx) {
        const trans = camTargetRef.current;
        if (trans.active) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, trans.pos.x, 7.5, rawDt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, trans.pos.y, 7.5, rawDt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, trans.pos.z, 7.5, rawDt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, trans.target.x, 7.5, rawDt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, trans.target.y, 7.5, rawDt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, trans.target.z, 7.5, rawDt);
          if (
            camera.position.distanceToSquared(trans.pos) < 0.0001 &&
            controls.target.distanceToSquared(trans.target) < 0.0001
          ) {
            trans.active = false;
          }
        }

        const emo: CharacterEmotion =
          clip === 'hop' ? 'cheer' : isToss || clip === 'bend' ? 'focused' : 'neutral';

        if (ctx.legacy) {
          if (isToss) {
            applyLegacyTossActionPose(ctx.legacy.bones, ctx.legacy.bindQuats, rawDt);
          } else {
            stepCharacterAnimationRig(
              ctx.legacy.animRig,
              clip,
              simDt,
              0.16,
              clip === 'hop' ? 1.15 : 1.0
            );
          }
          updateGLBMorphAndBreath(ctx.legacy.morphState, elapsed, rawDt, emo, 0, expression);
        }

        if (ctx.hybrid) {
          ctx.hybrid.handStoneSocket.visible = isToss || clip === 'bend';
          if (isToss) {
            if (ctx.hybrid.source === 'hybrid_glb') {
              applyHybridTossActionPose(ctx.hybrid.bones, ctx.hybrid.bindQuats, rawDt);
            } else {
              applyLegacyTossActionPose(ctx.hybrid.bones, ctx.hybrid.bindQuats, rawDt);
            }
          } else {
            stepCharacterAnimationRig(
              ctx.hybrid.animRig,
              clip,
              simDt,
              0.16,
              clip === 'hop' ? 1.15 : 1.0
            );
          }
          updateGLBMorphAndBreath(ctx.hybrid.morphState, elapsed, rawDt, emo, 0, expression, {
            restingSmile: ctx.hybrid.source === 'hybrid_glb' ? 0.16 : 0,
          });
          if (manualMorphs) {
            applyHybridManualMorphs(ctx.hybrid, manualMorphs);
          }

          const dist =
            lm === 'auto'
              ? ctx.hybrid.wrapper.position.distanceTo(camera.position)
              : lm === 'studio'
                ? 1.5
                : 12.5;
          const lodChanged = updateHybridCharacterLOD(ctx.hybrid, dist);

          telemetryAccum += rawDt;
          if (telemetryAccum >= 0.45 || lodChanged) {
            telemetryAccum = 0;
            const countVisibleDraws = (root: THREE.Object3D | null | undefined) => {
              if (!root) return 0;
              let draws = 0;
              root.traverse((obj) => {
                const m = obj as THREE.Mesh;
                if (!m.isMesh || !m.visible) return;
                // Walk ancestors to skip hidden LOD groups (e.g. SonkoHairLOD1)
                let cur: THREE.Object3D | null = m.parent;
                while (cur && cur !== root) {
                  if (!cur.visible) return;
                  cur = cur.parent;
                }
                draws += Array.isArray(m.material) ? m.material.length : 1;
              });
              return draws;
            };
            setLodTelemetry({
              activeTier: ctx.hybrid.activeLodTier,
              transitions: ctx.hybrid.lodTransitionCount,
              distance: +ctx.hybrid.lastLodDistance.toFixed(2),
            });
            setRenderInfo({
              calls: renderer.info.render.calls,
              triangles: renderer.info.render.triangles,
              hybridDrawCalls: countVisibleDraws(ctx.hybrid.wrapper),
              legacyDrawCalls: countVisibleDraws(ctx.legacy?.wrapper),
            });
            if (lodChanged) {
              setHybridStats({ ...ctx.hybrid.stats });
            }
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      if (ctxRef.current?.hybrid) {
        disposeHybridCharacterInstance(ctxRef.current.hybrid);
      }
      if (ctxRef.current?.legacy) {
        ctxRef.current.legacy.animRig.mixer.stopAllAction();
        disposeLoadedModel(ctxRef.current.legacy.wrapper);
      }
      plinthGeo.dispose();
      plinthMat.dispose();
      dividerGeo.dispose();
      dividerMat.dispose();
      envRT.dispose();
      textures.disposeAll();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      ctxRef.current = null;
    };
  }, []);

  // Load/reload Hybrid Namukasa when tier, outfit GLB variant, or fallback changes
  useEffect(() => {
    void loadOrReloadHybrid();
  }, [loadOrReloadHybrid]);

  // Instant in-place hairstyle swap (zero body GLB reload!)
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx?.hybrid || ctx.hybrid.source !== 'hybrid_glb') return;
    if (ctx.hybrid.attachedHair?.style !== config.hairstyle) {
      setHybridCharacterHairstyle(ctx.hybrid, config.hairstyle, {
        hairHex: config.hairTintHex,
        accentHex: config.hairAccentHex,
        castShadow: !ctx.isSoftwareGl,
      });
      setHybridStats({ ...ctx.hybrid.stats });
    } else {
      updateHybridHairColors(ctx.hybrid, config.hairTintHex, config.hairAccentHex);
    }
  }, [config.hairstyle, config.hairTintHex, config.hairAccentHex]);

  // Instant live skin/garment/shoe material, morph, and proportion updates
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx?.hybrid) return;
    if (ctx.hybrid.source === 'hybrid_glb') {
      applyHybridCharacterAppearance(ctx.hybrid.model, config, {
        enableSkinSSS: !ctx.isSoftwareGl,
      });
    }
    applyHybridBodyProportions(ctx.hybrid, config);
    if (config.manualMorphWeights) {
      applyHybridManualMorphs(ctx.hybrid, config.manualMorphWeights);
    }
  }, [config]);

  // Update lighting preset without recreating renderer or altering courtyard globally
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const lp = LIGHTING_PRESETS[lightingId];
    ctx.scene.background = new THREE.Color(lp.bgHex);
    ctx.scene.fog = new THREE.Fog(lp.bgHex, lp.fogNear, lp.fogFar);
    (ctx.plinth.material as THREE.MeshStandardMaterial).color.set(lp.plinthHex);
    ctx.hemi.color.set(lp.hemiSky);
    ctx.hemi.groundColor.set(lp.hemiGround);
    ctx.hemi.intensity = lp.hemiIntensity;
    ctx.keyLight.color.set(lp.keyColor);
    ctx.keyLight.intensity = lp.keyIntensity;
    ctx.keyLight.position.set(...lp.keyPos);
    ctx.fillLight.color.set(lp.fillColor);
    ctx.fillLight.intensity = lp.fillIntensity;
    ctx.rimLight.color.set(lp.rimColor);
    ctx.rimLight.intensity = lp.rimIntensity;
    ctx.renderer.toneMappingExposure = lp.exposure;
  }, [lightingId]);

  const applyPreset = (id: CompareCameraPreset) => {
    setActivePreset(id);
    const spec = COMPARE_PRESETS[id];
    camTargetRef.current.pos.set(...spec.pos);
    camTargetRef.current.target.set(...spec.target);
    camTargetRef.current.active = true;
    if (spec.clip) setAnimClip(spec.clip);
    setTossPose(Boolean(spec.tossPose));
  };

  const resetConfig = () => {
    setConfig(createDefaultHybridConfig('namukasa'));
    setForceFallback(false);
    setLodMode('auto');
    setLightingId('studio_softbox');
    applyPreset('front');
  };

  const activeOutfit = NAMUKASA_OUTFITS.find((o) => o.id === config.outfitId) ?? NAMUKASA_OUTFITS[0];
  const triDeltaPct =
    legacyStats && hybridStats && legacyStats.triangleCount > 0
      ? (((hybridStats.triangleCount - legacyStats.triangleCount) / legacyStats.triangleCount) * 100).toFixed(1)
      : null;
  const hairDeltaPct =
    legacyStats && hybridStats && legacyStats.hairTriangles > 0
      ? (((hybridStats.hairTriangles - legacyStats.hairTriangles) / legacyStats.hairTriangles) * 100).toFixed(1)
      : null;

  return (
    <div
      className="relative w-full h-[calc(100vh-4rem)] min-h-[600px] overflow-hidden select-none"
      style={{ backgroundColor: LIGHTING_PRESETS[lightingId].bgHex }}
    >
      <div ref={mountRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#1F100B] px-6 text-center z-30">
          <div className="max-w-md rounded-xl border border-[#FAF3E8]/15 bg-[#2A150D] p-6">
            <h1 className="font-display text-xl font-bold text-[#FAF3E8]">
              Comparison Viewport Paused
            </h1>
            <p className="text-sm text-[#E5D3BE] mt-2">{webglError}</p>
            <button
              type="button"
              onClick={onExitCompare}
              className="mt-4 px-4 py-2 rounded-lg bg-[#F59E0B] text-[#1A0B07] text-sm font-bold cursor-pointer"
            >
              Back to Studio
            </button>
          </div>
        </div>
      )}

      {/* Top Perimeter Header */}
      <div className="pointer-events-none absolute top-3 left-3 right-3 z-10 flex flex-wrap items-start justify-between gap-2.5">
        <div className="pointer-events-auto rounded-xl border border-[#FAF3E8]/18 bg-[#170B07]/95 px-4 py-2.5 shadow-xl max-w-xl">
          <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-400 tracking-wide">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>SCE-02R Creative Review · Side-by-Side</span>
          </div>
          <h1 className="font-display text-base sm:text-lg font-extrabold text-[#FAF3E8] mt-0.5 leading-tight">
            Namukasa: Legacy Procedural vs Hybrid ({activeOutfit.shortLabel})
          </h1>
          <p className="text-[11px] text-[#E5D3BE]/85 mt-0.5 font-mono-num">
            Legacy: {legacyStats?.triangleCount.toLocaleString() ?? '—'} tris ({renderInfo.legacyDrawCalls || '—'} draws) · Hybrid:{' '}
            {hybridStats?.triangleCount.toLocaleString() ?? 'loading…'} tris
            {hybridStats ? ` (hair ${hybridStats.hairTriangles.toLocaleString()}, ${renderInfo.hybridDrawCalls || '—'} draws)` : ''}
            {` · scene ${renderInfo.calls}`}
            {loadingHybrid && ' · Loading…'}
          </p>
          {hybridFallbackReason && (
            <p className="text-[11px] text-amber-300 mt-0.5">
              Fallback active: {hybridFallbackReason}
            </p>
          )}
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {/* 4 Lighting Presets */}
          <div className="flex items-center gap-1 rounded-lg border border-[#FAF3E8]/18 bg-[#170B07]/95 p-1">
            <Sun className="w-3.5 h-3.5 text-amber-300 ml-1" aria-hidden="true" />
            {(Object.keys(LIGHTING_PRESETS) as LightingPresetId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setLightingId(id)}
                className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                  lightingId === id
                    ? 'bg-[#F59E0B] text-[#1A0B07]'
                    : 'text-[#E5D3BE] hover:text-[#FAF3E8]'
                }`}
              >
                {LIGHTING_PRESETS[id].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onExitCompare}
            className="px-3 py-2 rounded-lg border border-[#FAF3E8]/20 bg-[#170B07]/95 hover:bg-[#27140D] text-xs font-bold text-[#FAF3E8] cursor-pointer"
          >
            Standard Studio
          </button>
          <Link
            to="/play?hybrid=namukasa"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#FBBF24] text-[#1A0B07] text-xs font-extrabold"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>Test in Courtyard</span>
          </Link>
        </div>
      </div>

      {/* Collapsible Bottom Dock */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(1080px,96vw)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#FAF3E8]/18 bg-[#170B07]/95 text-xs font-semibold text-[#FAF3E8] shadow-lg cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>Show Inspector</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>Hide Inspector</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full rounded-2xl border border-[#FAF3E8]/18 bg-[#170B07]/96 shadow-2xl p-3 flex flex-col gap-2.5">
            {/* Tab Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FAF3E8]/10 pb-2">
              <div className="flex items-center gap-1 bg-[#26130C] p-1 rounded-lg">
                {(
                  [
                    { id: 'views', label: 'Views & Poses', icon: Camera },
                    { id: 'customize', label: 'Style, Hair & Skin', icon: Palette },
                    { id: 'face', label: 'Face & Morphs', icon: Smile },
                    { id: 'metrics', label: 'Metrics & LOD', icon: Activity },
                  ] as const
                ).map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDockTab(t.id)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        dockTab === t.id
                          ? 'bg-[#F59E0B] text-[#1A0B07]'
                          : 'text-[#E5D3BE] hover:text-[#FAF3E8]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTier((t) => (t === 'studio' ? 'gameplay' : 'studio'))}
                  className="px-2.5 py-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 text-xs font-semibold text-amber-200 cursor-pointer"
                >
                  Tier: {tier === 'studio' ? 'Studio' : 'Gameplay'}
                </button>
                <button
                  type="button"
                  onClick={() => setForceFallback((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                    forceFallback
                      ? 'border-red-400 bg-red-500/20 text-red-200'
                      : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                  }`}
                >
                  {forceFallback ? 'Fallback Forced' : 'Test Fallback'}
                </button>
                <button
                  type="button"
                  onClick={resetConfig}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#FAF3E8]/15 bg-[#26130C] text-xs font-semibold text-[#E5D3BE] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {dockTab === 'views' && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(Object.keys(COMPARE_PRESETS) as CompareCameraPreset[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => applyPreset(id)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        activePreset === id
                          ? 'bg-[#F59E0B] text-[#1A0B07]'
                          : 'bg-[#26130C] border border-[#FAF3E8]/12 text-[#E5D3BE] hover:text-[#FAF3E8]'
                      }`}
                    >
                      {COMPARE_PRESETS[id].label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#FAF3E8]/8">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#E5D3BE]/75">Animation:</span>
                    {(['idle', 'walk', 'hop', 'bend'] as LocomotionClipName[]).map((clip) => (
                      <button
                        key={clip}
                        type="button"
                        onClick={() => {
                          setTossPose(false);
                          setAnimClip(clip);
                          setIsPlaying(true);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                          !tossPose && animClip === clip
                            ? 'bg-amber-500/25 border border-amber-400 text-amber-200'
                            : 'bg-[#26130C] border border-[#FAF3E8]/12 text-[#E5D3BE]'
                        }`}
                      >
                        {clip}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setIsPlaying((p) => !p)}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="p-1.5 rounded-md border border-[#FAF3E8]/15 bg-[#26130C] text-[#FAF3E8] cursor-pointer"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#E5D3BE]/75">Outfit:</span>
                    {NAMUKASA_OUTFITS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() =>
                          setConfig((c) => ({
                            ...c,
                            outfitId: o.id as NamukasaOutfitId,
                            primaryColor: undefined,
                            accentColor: undefined,
                          }))
                        }
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          config.outfitId === o.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {o.shortLabel}
                      </button>
                    ))}
                    <span className="text-[#E5D3BE]/40 mx-0.5">|</span>
                    <span className="text-[#E5D3BE]/75">Hair:</span>
                    {SONKO_AFRICAN_HAIRSTYLES.map((hs) => (
                      <button
                        key={hs.id}
                        type="button"
                        onClick={() =>
                          setConfig((c) => ({
                            ...c,
                            hairstyle: hs.id as SonkoAfricanHairstyleId,
                          }))
                        }
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          config.hairstyle === hs.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {hs.label.replace('Natural ', '').replace('Braided ', '')}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {dockTab === 'customize' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5 text-xs">
                <div className="flex flex-col gap-2">
                  {/* Outfit GLB Variants */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 min-w-[78px]">
                      Outfit<TypeTag>GLB</TypeTag>
                    </span>
                    {NAMUKASA_OUTFITS.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        title={o.description}
                        onClick={() =>
                          setConfig((c) => ({
                            ...c,
                            outfitId: o.id,
                            primaryColor: undefined,
                            accentColor: undefined,
                          }))
                        }
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          config.outfitId === o.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>

                  {/* African Hairstyles (Attached Hair) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 min-w-[78px]">
                      Hair<TypeTag>Mesh</TypeTag>
                    </span>
                    {SONKO_AFRICAN_HAIRSTYLES.map((hs) => (
                      <button
                        key={hs.id}
                        type="button"
                        title={hs.description}
                        onClick={() =>
                          setConfig((c) => ({
                            ...c,
                            hairstyle: hs.id as SonkoAfricanHairstyleId,
                          }))
                        }
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          config.hairstyle === hs.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {hs.label}
                      </button>
                    ))}
                  </div>

                  {/* Calibrated Skin Tones (Material) */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 min-w-[78px]">
                      Skin<TypeTag>Mat</TypeTag>
                    </span>
                    {SONKO_SKIN_TONES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        title={`${st.label} (${st.undertone} undertone)`}
                        onClick={() =>
                          setConfig((c) => ({
                            ...c,
                            sonkoSkinTone: st.id as SonkoSkinToneId,
                            skinHexOverride: undefined,
                          }))
                        }
                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded border cursor-pointer ${
                          config.sonkoSkinTone === st.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/25"
                          style={{ backgroundColor: st.swatchHex }}
                        />
                        <span>{st.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  {/* Primary / Accent Garment Colors */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 min-w-[78px]">
                      Color<TypeTag>Mat</TypeTag>
                    </span>
                    {OUTFIT_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() =>
                          setConfig((c) => ({ ...c, primaryColor: sw.hex || undefined }))
                        }
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          (config.primaryColor ?? '') === sw.hex
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {sw.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 min-w-[78px]">
                      Trim<TypeTag>Mat</TypeTag>
                    </span>
                    {ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() =>
                          setConfig((c) => ({ ...c, accentColor: sw.hex || undefined }))
                        }
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          (config.accentColor ?? '') === sw.hex
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {sw.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 min-w-[78px]">
                      Hair Col<TypeTag>Mat</TypeTag>
                    </span>
                    {HAIR_TINT_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() => setConfig((c) => ({ ...c, hairTintHex: sw.hex }))}
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          config.hairTintHex === sw.hex
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {sw.label}
                      </button>
                    ))}
                    <span className="text-[#E5D3BE]/50 mx-0.5">|</span>
                    {HAIR_ACCENT_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        title={`Beads/ties: ${sw.label}`}
                        onClick={() => setConfig((c) => ({ ...c, hairAccentHex: sw.hex }))}
                        className={`w-4 h-4 rounded-full border cursor-pointer ${
                          config.hairAccentHex === sw.hex
                            ? 'border-amber-300 ring-1 ring-amber-300'
                            : 'border-white/25'
                        }`}
                        style={{ backgroundColor: sw.hex }}
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[#E5D3BE]">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[#E5D3BE]/75 mr-1">Shoes</span>
                      {SHOE_STYLE_OPTIONS.slice(0, 4).map((fw) => (
                        <button
                          key={fw.id}
                          type="button"
                          onClick={() => setConfig((c) => ({ ...c, shoeStyle: fw.id }))}
                          className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                            config.shoeStyle === fw.id
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                          }`}
                        >
                          {fw.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5">
                        <span>H {Math.round(config.heightScale * 100)}%</span>
                        <input
                          type="range"
                          min={0.88}
                          max={1.15}
                          step={0.01}
                          value={config.heightScale}
                          onChange={(e) =>
                            setConfig((c) => ({ ...c, heightScale: parseFloat(e.target.value) }))
                          }
                          className="w-16 accent-amber-400"
                        />
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span>Build {Math.round(config.widthScale * 100)}%</span>
                        <input
                          type="range"
                          min={0.88}
                          max={1.15}
                          step={0.01}
                          value={config.widthScale}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            setConfig((c) => ({ ...c, widthScale: v, depthScale: v }));
                          }}
                          className="w-16 accent-amber-400"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {dockTab === 'face' && (
              <div className="flex flex-col gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[#E5D3BE]/75 mr-1">
                    Expression<TypeTag>Morph</TypeTag>
                  </span>
                  {EXPRESSION_OPTIONS.map((expr) => (
                    <button
                      key={expr.id}
                      type="button"
                      onClick={() =>
                        setConfig((c) => ({ ...c, expression: expr.id, manualMorphWeights: undefined }))
                      }
                      className={`px-2.5 py-1 rounded border cursor-pointer ${
                        config.expression === expr.id
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                          : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                      }`}
                    >
                      {expr.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => applyPreset('face_closeup')}
                    className="ml-auto px-2.5 py-1 rounded border border-amber-400/40 bg-amber-500/15 text-amber-200 cursor-pointer"
                  >
                    Zoom Face
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-5 text-[#E5D3BE]">
                  {(
                    [
                      { key: 'smile', label: 'Smile' },
                      { key: 'blink', label: 'Blink' },
                      { key: 'jawOpen', label: 'Jaw Open' },
                      { key: 'browInnerUp', label: 'Brow Up' },
                    ] as const
                  ).map((m) => (
                    <label key={m.key} className="flex items-center gap-2">
                      <span>{m.label}</span>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={config.manualMorphWeights?.[m.key] ?? 0}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setConfig((c) => ({
                            ...c,
                            manualMorphWeights: { ...c.manualMorphWeights, [m.key]: v },
                          }));
                        }}
                        className="w-24 accent-amber-400"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {dockTab === 'metrics' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs text-[#E5D3BE]">
                <table className="lg:col-span-2 w-full border-collapse">
                  <thead>
                    <tr className="text-left text-[#FAF3E8]/70 border-b border-[#FAF3E8]/10">
                      <th className="py-1 pr-2">Metric</th>
                      <th className="py-1 pr-2">Legacy</th>
                      <th className="py-1 pr-2">
                        Hybrid ({activeOutfit.shortLabel} / {tier})
                      </th>
                      <th className="py-1">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono-num">
                    <tr className="border-b border-[#FAF3E8]/5">
                      <td className="py-1 pr-2 font-sans">Total Triangles</td>
                      <td>{legacyStats?.triangleCount.toLocaleString() ?? '—'}</td>
                      <td>{hybridStats?.triangleCount.toLocaleString() ?? '—'}</td>
                      <td className="text-amber-300">{triDeltaPct ? `${triDeltaPct}%` : '—'}</td>
                    </tr>
                    <tr className="border-b border-[#FAF3E8]/5">
                      <td className="py-1 pr-2 font-sans">Body / Hair Tris</td>
                      <td>
                        {legacyStats?.bodyTriangles.toLocaleString() ?? '—'} /{' '}
                        {legacyStats?.hairTriangles.toLocaleString() ?? '—'}
                      </td>
                      <td>
                        {hybridStats?.bodyTriangles.toLocaleString() ?? '—'} /{' '}
                        {hybridStats?.hairTriangles.toLocaleString() ?? '—'}
                      </td>
                      <td className="text-amber-300">{hairDeltaPct ? `${hairDeltaPct}% hair` : '—'}</td>
                    </tr>
                    <tr className="border-b border-[#FAF3E8]/5">
                      <td className="py-1 pr-2 font-sans">Meshes / Prims / Morphs</td>
                      <td>
                        {legacyStats?.meshCount ?? '—'} / {legacyStats?.primitiveCount ?? '—'} /{' '}
                        {legacyStats?.morphTargetCount ?? '—'}
                      </td>
                      <td>
                        {hybridStats?.meshCount ?? '—'} / {hybridStats?.primitiveCount ?? '—'} /{' '}
                        {hybridStats?.morphTargetCount ?? '—'}
                      </td>
                      <td>{hybridStats?.mappedBoneCount ?? '—'}/{hybridStats?.boneCount ?? '—'} bones</td>
                    </tr>
                    <tr className="border-b border-[#FAF3E8]/5">
                      <td className="py-1 pr-2 font-sans">Materials / Textures</td>
                      <td>
                        {legacyStats?.materialCount ?? '—'} / {legacyStats?.textureCount ?? '—'}
                      </td>
                      <td>
                        {hybridStats?.materialCount ?? '—'} / {hybridStats?.textureCount ?? '—'}
                      </td>
                      <td>{hybridStats?.cacheHit ? 'warm hit' : `${hybridStats?.loadMs ?? '—'}ms`}</td>
                    </tr>
                    <tr className="border-b border-[#FAF3E8]/5">
                      <td className="py-1 pr-2 font-sans">Character Draw Calls</td>
                      <td>{renderInfo.legacyDrawCalls || '—'} calls</td>
                      <td>{renderInfo.hybridDrawCalls || '—'} calls (incl. hair LOD)</td>
                      <td className="text-amber-300">
                        {renderInfo.legacyDrawCalls > 0
                          ? `${(((renderInfo.hybridDrawCalls - renderInfo.legacyDrawCalls) / renderInfo.legacyDrawCalls) * 100).toFixed(0)}%`
                          : '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-1 pr-2 font-sans">Full Compare Scene</td>
                      <td colSpan={2}>
                        {renderInfo.calls} calls · {renderInfo.triangles.toLocaleString()} rendered tris (both actors + plinth + shadows)
                      </td>
                      <td className="text-amber-300">WebGL live</td>
                    </tr>
                  </tbody>
                </table>

                <div className="flex flex-col gap-2 bg-[#26130C] rounded-lg p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#FAF3E8]">LOD Override</span>
                    <div className="flex gap-1">
                      {(['auto', 'studio', 'gameplay'] as HybridLodMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setLodMode(m)}
                          className={`px-2 py-0.5 rounded capitalize cursor-pointer ${
                            lodMode === m
                              ? 'bg-[#F59E0B] text-[#1A0B07] font-bold'
                              : 'bg-[#170B07] text-[#E5D3BE]'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="font-mono-num text-[11px] space-y-0.5">
                    <div>
                      LOD tier: <span className="text-amber-300">{lodTelemetry.activeTier}</span> (
                      {lodTelemetry.distance}m) · transitions: {lodTelemetry.transitions}
                    </div>
                    <div>
                      Cache hits/misses: {cacheTelemetry.cacheHits}/{cacheTelemetry.cacheMisses} ·
                      entries: {cacheTelemetry.cachedEntries}/{cacheTelemetry.maxEntries}
                    </div>
                    <div>
                      Instances active/disposed: {cacheTelemetry.activeInstances}/
                      {cacheTelemetry.disposedInstances}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

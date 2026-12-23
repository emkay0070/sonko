import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Grid,
  Layers,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Smile,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { Link } from '../router';
import { CHARACTER_SLOTS } from '../scene3d/characters';
import {
  CharacterFootwearStyle,
  CharacterGenerator,
  CharacterHairStyle,
  StudioCharacterArchetype,
} from '../scene3d/CharacterGenerator';
import {
  AnimatedGLBMorphState,
  createGLBMorphState,
  FacialExpressionPreview,
  SkinTonePreset,
  SKIN_TONE_OPTIONS,
  updateGLBMorphAndBreath,
} from '../scene3d/glbAppearance';
import {
  CharacterAnimationRig,
  createCharacterAnimationRig,
  LocomotionClipName,
  MappedRigBones,
  stepCharacterAnimationRig,
} from '../scene3d/characterAnimations';
import { isSharedResource } from '../scene3d/modelLoader';
import { CompoundTextureLibrary, createCompoundTextures } from '../scene3d/pbrTextures';
import { HybridCharacterCompareView } from '../components/HybridCharacterCompareView';
import { AssetLibraryFile, AssetManager } from '../components/AssetManager';

type StudioFocusMode = StudioCharacterArchetype | 'lineup';
type StudioDockTab = 'cast' | 'style' | 'face' | 'camera';
type CameraPresetId = 'portrait' | 'full' | 'face' | 'macro' | 'hips' | 'lineup';
type OutfitCutMode = 'default' | 'hoodie' | 'dress' | 'trousers' | 'shorts';
type StudioBackdropMode = 'softbox' | 'courtyard';
type FrecklesMode = 'default' | 'on' | 'off';

const FACE_EXPRESSION_OPTIONS: Array<{ id: FacialExpressionPreview; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'smile', label: 'Smile' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'blink', label: 'Blink' },
  { id: 'jawOpen', label: 'Jaw Open' },
];

const SLOT_ORDER: StudioCharacterArchetype[] = [
  'reference',
  'namukasa',
  'kato',
  'auma',
  'ssemakula',
];

const SLOT_LABELS: Record<StudioCharacterArchetype, { name: string; role: string }> = {
  reference: {
    name: 'Sonko Star (Ref)',
    role: 'Fluffy Coily Afro · Freckles · Terracotta Hoodie',
  },
  namukasa: { name: 'Namukasa', role: 'Cobalt Kitenge Dress · Cornrow Braids' },
  kato: { name: 'Kato', role: 'Orange Kitenge Shirt · Full Trousers' },
  auma: { name: 'Auma', role: 'Saffron & Crimson Dress · Puff Buns' },
  ssemakula: { name: 'Ssemakula', role: 'Olive Kitenge Tunic · Coiled Afro' },
};

const ANIMATION_MODES: Array<{ id: LocomotionClipName; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'hop', label: 'Hop' },
  { id: 'bend', label: 'Bend' },
];

const HAIR_OPTIONS: Array<{ id: CharacterHairStyle; label: string }> = [
  { id: 'afro', label: 'Afro' },
  { id: 'braids', label: 'Braids' },
  { id: 'fade', label: 'Fade' },
  { id: 'puffs', label: 'Puffs' },
];

const FOOTWEAR_OPTIONS: Array<{ id: CharacterFootwearStyle; label: string }> = [
  { id: 'sandal', label: 'Sandals' },
  { id: 'sneaker', label: 'Sneakers' },
  { id: 'barefoot', label: 'Barefoot' },
];

const IRIS_SWATCHES = [
  { label: 'Default', hex: '' },
  { label: 'Slate Blue', hex: '#3A4F63' },
  { label: 'Warm Amber', hex: '#5B3014' },
  { label: 'Deep Espresso', hex: '#261308' },
];

const PRIMARY_SWATCHES = [
  { label: 'Default', hex: '' },
  { label: 'Terracotta', hex: '#C8561B' },
  { label: 'Cobalt Blue', hex: '#1756CC' },
  { label: 'Burnt Orange', hex: '#D66122' },
  { label: 'Saffron Gold', hex: '#EAB308' },
  { label: 'Olive Lime', hex: '#65A30D' },
  { label: 'Crane Red', hex: '#B91C1C' },
];

const TRIM_SWATCHES = [
  { label: 'Default', hex: '' },
  { label: 'Peach Cord', hex: '#F28B39' },
  { label: 'Sunburst Gold', hex: '#FACC15' },
  { label: 'Crimson Trim', hex: '#DC2626' },
  { label: 'Teal Accent', hex: '#0F766E' },
  { label: 'Chalk Cream', hex: '#FAF3E8' },
];

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  portrait: { label: 'Portrait Bust', pos: [0.04, 1.20, 0.68], target: [0, 1.19, 0.01] },
  full: { label: 'Full Body', pos: [0.32, 0.92, 2.28], target: [0, 0.72, 0] },
  face: { label: 'Face Close-up', pos: [0.06, 1.21, 0.44], target: [0, 1.205, 0.03] },
  macro: { label: 'Eye & Ear Macro', pos: [0.18, 1.21, 0.25], target: [0.02, 1.205, 0.02] },
  hips: { label: 'Hips & Stride', pos: [0.92, 0.62, 1.32], target: [0, 0.56, 0] },
  lineup: { label: 'Lineup Wide', pos: [0, 1.14, 3.85], target: [0, 0.68, 0] },
};

interface ActiveRigInstance {
  slot: StudioCharacterArchetype;
  group: THREE.Group;
  rig: CharacterAnimationRig;
  morphState: AnimatedGLBMorphState;
  phase: number;
}

function disposeObjectHierarchy(obj: THREE.Object3D) {
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry && !isSharedResource(mesh.geometry)) {
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
    for (const mat of mats) {
      const phys = mat as THREE.MeshPhysicalMaterial;
      const mapSlots = [
        phys.map,
        phys.normalMap,
        phys.roughnessMap,
        phys.aoMap,
        phys.bumpMap,
        phys.clearcoatNormalMap,
      ];
      for (const tex of mapSlots) {
        if (tex && !tex.userData?.__sharedCacheResource) tex.dispose();
      }
      mat.dispose();
    }
  });
}

function extractStudioRigBones(root: THREE.Object3D): {
  bones: MappedRigBones;
  bindQuats: Map<THREE.Bone, THREE.Quaternion>;
  hipsRestY: number;
} {
  const byName = new Map<string, THREE.Bone>();
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone && obj.name) {
      byName.set(obj.name, obj as THREE.Bone);
    }
  });

  const bones: MappedRigBones = {
    hips: byName.get('Hips'),
    spine: byName.get('Spine'),
    chest: byName.get('Chest'),
    neck: byName.get('Neck'),
    head: byName.get('Head'),
    shoulderL: byName.get('LeftShoulder'),
    upperArmL: byName.get('LeftUpperArm'),
    foreArmL: byName.get('LeftForeArm'),
    handL: byName.get('LeftHand'),
    shoulderR: byName.get('RightShoulder'),
    upperArmR: byName.get('RightUpperArm'),
    foreArmR: byName.get('RightForeArm'),
    handR: byName.get('RightHand'),
    thighL: byName.get('LeftUpLeg'),
    shinL: byName.get('LeftLeg'),
    footL: byName.get('LeftFoot'),
    thighR: byName.get('RightUpLeg'),
    shinR: byName.get('RightLeg'),
    footR: byName.get('RightFoot'),
  };

  const bindQuats = new Map<THREE.Bone, THREE.Quaternion>();
  for (const b of Object.values(bones)) {
    if (b) bindQuats.set(b, b.quaternion.clone());
  }

  return {
    bones,
    bindQuats,
    hipsRestY: bones.hips ? bones.hips.position.y : 0,
  };
}

export function CharacterStudioPage() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [compareNamukasa, setCompareNamukasa] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const qs = new URLSearchParams(window.location.search);
    return qs.get('compare') === 'namukasa' || qs.get('hybrid') === '1';
  });

  const [libraryView, setLibraryView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const qs = new URLSearchParams(window.location.search);
    return qs.get('view') === 'library';
  });
  const [libraryAssetId, setLibraryAssetId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const qs = new URLSearchParams(window.location.search);
    return qs.get('asset');
  });
  const [assetFolders, setAssetFolders] = useState<string[]>([]);
  const [defaultAssetFolders, setDefaultAssetFolders] = useState<string[]>([]);
  const [assetFiles, setAssetFiles] = useState<AssetLibraryFile[]>([]);
  const [libraryRequiresKey, setLibraryRequiresKey] = useState(false);
  const [libraryStudioKey, setLibraryStudioKey] = useState('');

  useEffect(() => {
    if (!libraryView) return;
    let active = true;
    void (async () => {
      try {
        const res = await fetch('/api/assets');
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          folders?: string[];
          defaultFolders?: string[];
          files?: AssetLibraryFile[];
          requiresKey?: boolean;
        };
        if (!active) return;
        if (data.folders) setAssetFolders(data.folders);
        if (data.defaultFolders) setDefaultAssetFolders(data.defaultFolders);
        if (data.files) setAssetFiles(data.files);
        setLibraryRequiresKey(Boolean(data.requiresKey));
      } catch {
        // Offline graceful fallback
      }
    })();
    return () => {
      active = false;
    };
  }, [libraryView]);

  const [focusMode, setFocusMode] = useState<StudioFocusMode>('reference');
  const [activeSlot, setActiveSlot] = useState<StudioCharacterArchetype>('reference');
  const [animClip, setAnimClip] = useState<LocomotionClipName>('idle');
  const [isPlaying, setIsPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);
  const [wireframe, setWireframe] = useState(false);

  const [skinTone, setSkinTone] = useState<SkinTonePreset>('original');
  const [hairStyle, setHairStyle] = useState<CharacterHairStyle | 'default'>('default');
  const [outfitCut, setOutfitCut] = useState<OutfitCutMode>('default');
  const [primaryColor, setPrimaryColor] = useState('');
  const [accentColor, setAccentColor] = useState('');
  const [footwear, setFootwear] = useState<CharacterFootwearStyle | 'default'>('default');
  const [irisColor, setIrisColor] = useState('');
  const [frecklesMode, setFrecklesMode] = useState<FrecklesMode>('default');
  const [studioBackdrop, setStudioBackdrop] = useState<StudioBackdropMode>('softbox');

  const [dockTab, setDockTab] = useState<StudioDockTab>('cast');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('portrait');
  const [faceExpression, setFaceExpression] = useState<FacialExpressionPreview>('auto');
  const [faceSeed, setFaceSeed] = useState<number | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Live animation / transition refs so UI updates never tear down the WebGLRenderer
  const animStateRef = useRef({
    clip: 'idle' as LocomotionClipName,
    playing: true,
    speed: 1.0,
    faceExpression: 'auto' as FacialExpressionPreview,
  });
  animStateRef.current = {
    clip: animClip,
    playing: isPlaying,
    speed: animSpeed,
    faceExpression,
  };

  const cameraTransitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.portrait.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.portrait.target),
  });

  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    hemi: THREE.HemisphereLight;
    keyLight: THREE.DirectionalLight;
    fillLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    plinth: THREE.Mesh;
    chalkRing: THREE.Mesh;
    shadowPlane: THREE.Mesh;
    stageGroup: THREE.Group;
    textures: CompoundTextureLibrary;
    isSoftwareGl: boolean;
    instances: ActiveRigInstance[];
    controls: OrbitControls;
    camera: THREE.PerspectiveCamera;
  } | null>(null);

  const rebuildActors = useCallback(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    // Cleanly dispose existing generated character meshes
    for (const inst of ctx.instances) {
      ctx.stageGroup.remove(inst.group);
      disposeObjectHierarchy(inst.group);
    }
    ctx.instances = [];

    const gen = new CharacterGenerator(ctx.textures, ctx.isSoftwareGl);
    const buildSingle = (
      slot: StudioCharacterArchetype,
      xOffset: number,
      phase: number,
      useCustom: boolean
    ) => {
      const slotMeta = CHARACTER_SLOTS.find((s) => s.id === slot);
      const hoodieOverride =
        useCustom && outfitCut !== 'default' ? outfitCut === 'hoodie' : undefined;
      const skirtOverride =
        useCustom && outfitCut !== 'default' ? outfitCut === 'dress' : undefined;
      const trousersOverride =
        useCustom && outfitCut !== 'default'
          ? outfitCut === 'trousers' || outfitCut === 'hoodie'
          : undefined;
      const frecklesOverride =
        useCustom && frecklesMode !== 'default' ? frecklesMode === 'on' : undefined;

      const group = gen.generate({
        slot,
        height: slotMeta?.height ?? 1.32,
        skinTone: useCustom ? skinTone : 'original',
        hairStyle: useCustom && hairStyle !== 'default' ? hairStyle : undefined,
        hoodie: hoodieOverride,
        skirt: skirtOverride,
        fullLengthTrousers: trousersOverride,
        primaryColor: useCustom && primaryColor ? primaryColor : undefined,
        accentColor: useCustom && accentColor ? accentColor : undefined,
        irisColor: useCustom && irisColor ? irisColor : undefined,
        freckles: frecklesOverride,
        footwear: useCustom && footwear !== 'default' ? footwear : undefined,
        facialIdentity: useCustom && faceSeed !== null ? faceSeed : undefined,
        wireframe,
      });
      group.position.set(xOffset, 0, 0);
      ctx.stageGroup.add(group);

      const { bones, bindQuats, hipsRestY } = extractStudioRigBones(group);
      const rig = createCharacterAnimationRig(group, bones, bindQuats, hipsRestY);
      const morphState = createGLBMorphState(group, phase);
      ctx.instances.push({ slot, group, rig, morphState, phase });
    };

    if (focusMode === 'lineup') {
      const order: StudioCharacterArchetype[] = [
        'reference',
        'kato',
        'auma',
        'namukasa',
        'ssemakula',
      ];
      const xs = [-1.48, -0.74, 0, 0.74, 1.48];
      order.forEach((s, i) => buildSingle(s, xs[i], i * 0.85, s === activeSlot));
    } else {
      buildSingle(focusMode, 0, 0.25, true);
    }
  }, [
    accentColor,
    activeSlot,
    faceSeed,
    focusMode,
    footwear,
    frecklesMode,
    hairStyle,
    irisColor,
    outfitCut,
    primaryColor,
    skinTone,
    wireframe,
  ]);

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

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D graphics context paused. Reload to restore.');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F2F1EF');
    scene.fog = new THREE.Fog('#F2F1EF', 7.5, 20);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      40
    );
    camera.position.set(...CAMERA_PRESETS.portrait.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_PRESETS.portrait.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.22;
    controls.maxDistance = 6.6;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.addEventListener('start', () => {
      cameraTransitionRef.current.active = false;
    });

    // Studio Softbox + Warm Courtyard 4-Point Lighting (rich luminous skin & crisp catchlights)
    const hemi = new THREE.HemisphereLight('#FFF8F0', '#A47D64', 1.12);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#FFF5EB', 2.05);
    keyLight.position.set(1.9, 2.8, 2.9);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 12;
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -2.4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#E2ECFA', 1.18);
    fillLight.position.set(-2.2, 1.7, 2.4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight('#FFE4C4', 0.95);
    rimLight.position.set(-1.6, 2.4, -2.5);
    scene.add(rimLight);

    let softboxKey: THREE.RectAreaLight | null = null;
    let softboxFill: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softboxKey = new THREE.RectAreaLight('#FFFBF6', 2.8, 1.1, 1.1);
      softboxKey.position.set(0.85, 1.52, 1.65);
      softboxKey.lookAt(0, 1.15, 0);
      scene.add(softboxKey);

      softboxFill = new THREE.RectAreaLight('#EDF4FF', 1.6, 1.1, 1.1);
      softboxFill.position.set(-1.05, 1.32, 1.55);
      softboxFill.lookAt(0, 1.15, 0);
      scene.add(softboxFill);
    }

    const textures = createCompoundTextures(renderer.capabilities.getMaxAnisotropy());

    // Sunlit red murram courtyard studio plinth & chalk ring (shown in Courtyard mode)
    const plinthGeo = new THREE.CylinderGeometry(2.3, 2.45, 0.14, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: '#B5532E',
      map: textures.murramAlbedo,
      normalMap: textures.murramNormal,
      roughnessMap: textures.murramRoughness,
      roughness: 0.92,
      metalness: 0.02,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.072;
    plinth.receiveShadow = true;
    plinth.visible = false;
    scene.add(plinth);

    const chalkRingGeo = new THREE.RingGeometry(0.68, 0.72, 48);
    chalkRingGeo.rotateX(-Math.PI / 2);
    const chalkMat = new THREE.MeshBasicMaterial({
      color: '#FAF3E8',
      transparent: true,
      opacity: 0.55,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const chalkRing = new THREE.Mesh(chalkRingGeo, chalkMat);
    chalkRing.position.y = 0.003;
    chalkRing.visible = false;
    scene.add(chalkRing);

    const shadowPlaneGeo = new THREE.PlaneGeometry(3.4, 1.7);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    const sCanvas = document.createElement('canvas');
    sCanvas.width = 128;
    sCanvas.height = 128;
    const sCtx = sCanvas.getContext('2d')!;
    const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
    sGrad.addColorStop(0, 'rgba(18, 10, 6, 0.30)');
    sGrad.addColorStop(1, 'rgba(18, 10, 6, 0.0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 128, 128);
    const shadowTex = new THREE.CanvasTexture(sCanvas);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.position.y = 0.002;
    scene.add(shadowPlane);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    sceneCtxRef.current = {
      scene,
      hemi,
      keyLight,
      fillLight,
      rimLight,
      plinth,
      chalkRing,
      shadowPlane,
      stageGroup,
      textures,
      isSoftwareGl,
      instances: [],
      controls,
      camera,
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Pre-allocated animation loop helpers (zero GC per frame)
    let rafId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        rafId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          rafId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          rafId = window.setTimeout(cb, 80);
        }
      };
      rafId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;

      const { clip, playing, speed, faceExpression: exprOverride } = animStateRef.current;
      const simDt = playing ? rawDt * speed : 0;
      elapsed += simDt;

      const ctx = sceneCtxRef.current;
      if (ctx) {
        const trans = cameraTransitionRef.current;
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

        for (const inst of ctx.instances) {
          stepCharacterAnimationRig(
            inst.rig,
            clip,
            simDt,
            0.16,
            clip === 'hop' ? 1.15 : 1.0
          );
          const emo = clip === 'hop' ? 'cheer' : clip === 'bend' ? 'focused' : 'neutral';
          updateGLBMorphAndBreath(inst.morphState, elapsed, rawDt, emo, 0, exprOverride);
        }
      }

      controls.update();
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else rafId = requestAnimationFrame(tick);
    };

    if (isSoftwareGl) afterDraw(tick);
    else rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      if (sceneCtxRef.current) {
        for (const inst of sceneCtxRef.current.instances) {
          disposeObjectHierarchy(inst.group);
        }
      }
      if (softboxKey) softboxKey.dispose();
      if (softboxFill) softboxFill.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      chalkRingGeo.dispose();
      chalkMat.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      shadowTex.dispose();
      envRT.dispose();
      textures.disposeAll();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
    };
  }, []);

  // Update studio backdrop & lighting rig seamlessly without tearing down WebGL
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const isSoftbox = studioBackdrop === 'softbox';
    const bgHex = isSoftbox ? '#F2F1EF' : '#21110B';
    ctx.scene.background = new THREE.Color(bgHex);
    ctx.scene.fog = new THREE.Fog(bgHex, isSoftbox ? 7.5 : 5.5, isSoftbox ? 20 : 16);
    ctx.plinth.visible = !isSoftbox;
    ctx.chalkRing.visible = !isSoftbox;
    ctx.hemi.groundColor.set(isSoftbox ? '#A47D64' : '#4A2416');
    ctx.hemi.intensity = isSoftbox ? 1.12 : 0.95;
    ctx.keyLight.intensity = isSoftbox ? 2.05 : 2.15;
    ctx.fillLight.intensity = isSoftbox ? 1.18 : 0.88;
    ctx.rimLight.intensity = isSoftbox ? 0.95 : 0.85;
  }, [studioBackdrop]);

  // Rebuild characters whenever customization changes
  useEffect(() => {
    rebuildActors();
  }, [rebuildActors]);

  // Keyboard shortcut 'H' to toggle HUD dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const applyCameraPreset = (presetId: CameraPresetId) => {
    setCameraPreset(presetId);
    const p = CAMERA_PRESETS[presetId];
    cameraTransitionRef.current.pos.set(...p.pos);
    cameraTransitionRef.current.target.set(...p.target);
    cameraTransitionRef.current.active = true;
  };

  const handleSelectFocus = (mode: StudioFocusMode) => {
    setFocusMode(mode);
    if (mode !== 'lineup') {
      setActiveSlot(mode);
      if (cameraPreset === 'lineup') {
        applyCameraPreset(mode === 'reference' ? 'portrait' : 'full');
      }
    } else {
      applyCameraPreset('lineup');
    }
  };

  const handleResetAppearance = () => {
    setSkinTone('original');
    setHairStyle('default');
    setOutfitCut('default');
    setPrimaryColor('');
    setAccentColor('');
    setIrisColor('');
    setFrecklesMode('default');
    setFootwear('default');
    setFaceExpression('auto');
    setFaceSeed(null);
    setWireframe(false);
  };

  const activeInfo = SLOT_LABELS[activeSlot];

  if (libraryView) {
    return (
      <AssetManager
        isOpen={true}
        fullPage={true}
        initialTab="catalog"
        initialAssetId={libraryAssetId}
        onAssetSelect={(assetId) => {
          setLibraryAssetId(assetId);
          if (typeof window !== 'undefined') {
            const url = new URL(window.location.href);
            url.searchParams.set('view', 'library');
            url.searchParams.set('asset', assetId);
            window.history.replaceState(null, '', url.pathname + url.search);
          }
        }}
        onClose={() => {
          setLibraryView(false);
          if (typeof window !== 'undefined') {
            window.history.replaceState(null, '', window.location.pathname);
          }
        }}
        folders={assetFolders}
        files={assetFiles}
        defaultFolders={defaultAssetFolders}
        requiresKey={libraryRequiresKey}
        studioKey={libraryStudioKey}
        onStudioKeyChange={setLibraryStudioKey}
        onLibraryUpdate={(nextFolders, nextFiles) => {
          setAssetFolders(nextFolders);
          setAssetFiles(nextFiles);
        }}
        headerExtra={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setLibraryView(false);
                if (typeof window !== 'undefined') {
                  window.history.replaceState(null, '', window.location.pathname);
                }
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#28150E] hover:bg-[#3A1F14] border border-[#FAF3E8]/15 text-xs font-semibold text-[#FAF3E8] cursor-pointer"
            >
              <User className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>Character Studio</span>
            </button>
            <Link
              to="/play"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#FBBF24] text-[#1A0B07] text-xs font-bold"
            >
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>Play Game</span>
            </Link>
          </div>
        }
      />
    );
  }

  if (compareNamukasa) {
    return (
      <HybridCharacterCompareView
        onExitCompare={() => {
          setCompareNamukasa(false);
          if (typeof window !== 'undefined' && window.location.search) {
            window.history.replaceState(null, '', window.location.pathname);
          }
        }}
      />
    );
  }

  return (
    <div
      className={`relative w-full h-[calc(100vh-4rem)] min-h-[580px] overflow-hidden select-none ${
        studioBackdrop === 'softbox' ? 'bg-[#F2F1EF]' : 'bg-[#21110B]'
      }`}
    >
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#1F100B] px-6 text-center z-20">
          <div className="max-w-md rounded-xl border border-[#FAF3E8]/15 bg-[#2A150D] p-6">
            <h1 className="font-display text-xl font-bold text-[#FAF3E8]">
              Character Studio Viewport Paused
            </h1>
            <p className="text-sm text-[#E5D3BE] mt-2">{webglError}</p>
            <Link
              to="/"
              className="mt-4 inline-flex items-center px-4 py-2 rounded-lg bg-[#F59E0B] text-[#1A0B07] text-sm font-bold"
            >
              Return Home
            </Link>
          </div>
        </div>
      )}

      {/* Top-Left Spec Card (No backdrop-blur over WebGL; crisp solid contrast surface) */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 z-10 flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto rounded-xl border border-[#FAF3E8]/18 bg-[#170B07]/95 px-4 py-3 shadow-xl max-w-md">
          <div className="text-[11px] font-semibold text-amber-400 tracking-wide">
            Character Generator Studio · Unified Subdivision Mesh
          </div>
          <h1 className="font-display text-lg font-extrabold text-[#FAF3E8] mt-0.5 leading-tight">
            {focusMode === 'lineup' ? 'Sonko Studio Cast (All 5)' : activeInfo.name}
          </h1>
          <p className="text-xs text-[#E5D3BE]/85 mt-0.5">
            {focusMode === 'lineup'
              ? 'Drag to orbit · Scroll to zoom · Unified whole-body rigs'
              : activeInfo.role}
          </p>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setLibraryView(true);
              if (typeof window !== 'undefined') {
                window.history.replaceState(null, '', `${window.location.pathname}?view=library`);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-emerald-400/45 bg-emerald-950/75 hover:bg-emerald-900/75 text-xs font-bold text-emerald-100 transition-colors whitespace-nowrap shadow-lg cursor-pointer"
          >
            <Layers className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            <span>SONKO Library</span>
          </button>
          <button
            type="button"
            onClick={() => setCompareNamukasa(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-amber-400/50 bg-amber-500/20 hover:bg-amber-500/30 text-xs font-bold text-amber-200 transition-colors whitespace-nowrap shadow-lg cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>Compare Hybrid Namukasa</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setStudioBackdrop((b) => (b === 'softbox' ? 'courtyard' : 'softbox'))
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#FAF3E8]/20 bg-[#170B07]/95 hover:bg-[#27140D] text-xs font-bold text-[#FAF3E8] transition-colors whitespace-nowrap shadow-lg cursor-pointer"
          >
            <Sun className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>{studioBackdrop === 'softbox' ? 'Softbox Studio' : 'Murram Courtyard'}</span>
          </button>
          <button
            type="button"
            onClick={() => applyCameraPreset(cameraPreset === 'portrait' ? 'full' : 'portrait')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#FAF3E8]/20 bg-[#170B07]/95 hover:bg-[#27140D] text-xs font-bold text-[#FAF3E8] transition-colors whitespace-nowrap shadow-lg cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>{cameraPreset === 'portrait' ? 'Full Body' : 'Portrait Bust'}</span>
          </button>
          <Link
            to="/play"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F59E0B] hover:bg-[#FBBF24] text-[#1A0B07] text-xs font-extrabold transition-colors whitespace-nowrap shadow-lg"
          >
            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            <span>Play in Courtyard</span>
          </Link>
        </div>
      </div>

      {/* Collapsible Bottom Control Dock (Zero Center Occlusion) */}
      <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(960px,94vw)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#FAF3E8]/18 bg-[#170B07]/95 hover:bg-[#27140D] text-xs font-semibold text-[#FAF3E8] transition-colors shadow-lg cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>Show Controls (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
              <span>Hide Controls (H)</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full rounded-2xl border border-[#FAF3E8]/18 bg-[#170B07]/96 shadow-2xl p-3.5 sm:p-4 flex flex-col gap-3">
            {/* Dock Tab Strip + Quick Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FAF3E8]/10 pb-2.5">
              <div className="flex items-center gap-1 bg-[#26130C] p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDockTab('cast')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    dockTab === 'cast'
                      ? 'bg-[#F59E0B] text-[#1A0B07]'
                      : 'text-[#E5D3BE] hover:text-[#FAF3E8]'
                  }`}
                >
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cast &amp; Animation</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('style')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    dockTab === 'style'
                      ? 'bg-[#F59E0B] text-[#1A0B07]'
                      : 'text-[#E5D3BE] hover:text-[#FAF3E8]'
                  }`}
                >
                  <Palette className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Body &amp; Outfit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('face')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    dockTab === 'face'
                      ? 'bg-[#F59E0B] text-[#1A0B07]'
                      : 'text-[#E5D3BE] hover:text-[#FAF3E8]'
                  }`}
                >
                  <Smile className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Face &amp; Eyes</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDockTab('camera')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    dockTab === 'camera'
                      ? 'bg-[#F59E0B] text-[#1A0B07]'
                      : 'text-[#E5D3BE] hover:text-[#FAF3E8]'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Camera &amp; Stage</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWireframe((w) => !w)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    wireframe
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#26130C] border-[#FAF3E8]/15 text-[#E5D3BE] hover:text-[#FAF3E8]'
                  }`}
                >
                  <Grid className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Wireframe</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetAppearance}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#FAF3E8]/15 bg-[#26130C] hover:bg-[#341A11] text-xs font-semibold text-[#E5D3BE] hover:text-[#FAF3E8] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Tab 1: Cast & Live AnimationMixer Playback */}
            {dockTab === 'cast' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {SLOT_ORDER.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => handleSelectFocus(slot)}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        focusMode === slot
                          ? 'bg-amber-500/25 border border-amber-400 text-amber-200'
                          : 'bg-[#26130C] border border-[#FAF3E8]/12 text-[#E5D3BE] hover:text-[#FAF3E8]'
                      }`}
                    >
                      {SLOT_LABELS[slot].name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleSelectFocus('lineup')}
                    className={`inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      focusMode === 'lineup'
                        ? 'bg-amber-500/25 border border-amber-400 text-amber-200'
                        : 'bg-[#26130C] border border-[#FAF3E8]/12 text-[#E5D3BE] hover:text-[#FAF3E8]'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>All 5 Lineup</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ANIMATION_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setAnimClip(m.id);
                        setIsPlaying(true);
                      }}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        animClip === m.id
                          ? 'bg-[#F59E0B] text-[#1A0B07]'
                          : 'bg-[#26130C] border border-[#FAF3E8]/12 text-[#E5D3BE] hover:text-[#FAF3E8]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    aria-label={isPlaying ? 'Pause animation' : 'Play animation'}
                    className="min-w-[40px] px-3 py-2 rounded-lg border border-[#FAF3E8]/15 bg-[#26130C] hover:bg-[#341A11] text-[#FAF3E8] inline-flex items-center justify-center cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setAnimSpeed((s) => (s === 1 ? 0.5 : s === 0.5 ? 1.5 : 1))
                    }
                    className="px-2.5 py-2 rounded-lg border border-[#FAF3E8]/15 bg-[#26130C] text-xs font-mono-num text-[#E5D3BE] whitespace-nowrap cursor-pointer"
                  >
                    {animSpeed}x
                  </button>
                </div>
              </div>
            )}

            {/* Tab 2: Body, Skin, Hair, Outfit Cut & Colors */}
            {dockTab === 'style' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[#E5D3BE]/75 w-16 shrink-0">Skin Tone</span>
                    {SKIN_TONE_OPTIONS.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSkinTone(st.id)}
                        title={st.label}
                        className={`px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer ${
                          skinTone === st.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[#E5D3BE]/75 w-16 shrink-0">Hairstyle</span>
                    <button
                      type="button"
                      onClick={() => setHairStyle('default')}
                      className={`px-2.5 py-1.5 rounded-md border cursor-pointer ${
                        hairStyle === 'default'
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                          : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                      }`}
                    >
                      Default
                    </button>
                    {HAIR_OPTIONS.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => setHairStyle(h.id)}
                        className={`px-2.5 py-1.5 rounded-md border cursor-pointer ${
                          hairStyle === h.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[#E5D3BE]/75 w-16 shrink-0">Outfit</span>
                    {(
                      [
                        { id: 'default', label: 'Default' },
                        { id: 'hoodie', label: 'Hoodie' },
                        { id: 'dress', label: 'Kitenge Dress' },
                        { id: 'trousers', label: 'Full Trousers' },
                        { id: 'shorts', label: 'Shorts' },
                      ] as const
                    ).map((cut) => (
                      <button
                        key={cut.id}
                        type="button"
                        onClick={() => setOutfitCut(cut.id)}
                        className={`px-2.5 py-1.5 rounded-md border cursor-pointer ${
                          outfitCut === cut.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {cut.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[#E5D3BE]/75 w-16 shrink-0">Colors</span>
                    {PRIMARY_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() => setPrimaryColor(sw.hex)}
                        title={`Primary: ${sw.label}`}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          primaryColor === sw.hex ? 'border-amber-300 scale-110' : 'border-white/25'
                        }`}
                        style={{ backgroundColor: sw.hex || '#3A2218' }}
                      />
                    ))}
                    <span className="text-[#FAF3E8]/25 mx-1">|</span>
                    {TRIM_SWATCHES.map((sw) => (
                      <button
                        key={`trim-${sw.label}`}
                        type="button"
                        onClick={() => setAccentColor(sw.hex)}
                        title={`Trim: ${sw.label}`}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          accentColor === sw.hex ? 'border-amber-300 scale-110' : 'border-white/25'
                        }`}
                        style={{ backgroundColor: sw.hex || '#3A2218' }}
                      />
                    ))}
                    <span className="text-[#FAF3E8]/25 mx-1">|</span>
                    {FOOTWEAR_OPTIONS.map((fw) => (
                      <button
                        key={fw.id}
                        type="button"
                        onClick={() => setFootwear(fw.id)}
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          footwear === fw.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {fw.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Facial Expressions, Iris, Freckles & Procedural Identity Seed */}
            {dockTab === 'face' && (
              <div className="flex flex-col gap-2.5 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 mr-1 shrink-0">Expression</span>
                    {FACE_EXPRESSION_OPTIONS.map((expr) => (
                      <button
                        key={expr.id}
                        type="button"
                        onClick={() => setFaceExpression(expr.id)}
                        className={`px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                          faceExpression === expr.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE] hover:text-[#FAF3E8]'
                        }`}
                      >
                        {expr.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 mr-1 shrink-0">Face Identity</span>
                    <button
                      type="button"
                      onClick={() => setFaceSeed(null)}
                      className={`px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        faceSeed === null
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                          : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE] hover:text-[#FAF3E8]'
                      }`}
                    >
                      Slot Default
                    </button>
                    <button
                      type="button"
                      onClick={() => setFaceSeed((s) => (s === null ? 1001 : Math.max(1, s - 1)))}
                      aria-label="Previous face seed"
                      className="px-2 py-1.5 rounded-md border border-[#FAF3E8]/15 bg-[#26130C] hover:bg-[#341A11] text-[#E5D3BE] cursor-pointer"
                    >
                      -
                    </button>
                    <span className="px-2 py-1.5 rounded-md border border-[#FAF3E8]/10 bg-[#1F0F09] font-mono-num text-[#FAF3E8] min-w-[74px] text-center">
                      {faceSeed === null ? 'Preset' : `#${faceSeed}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFaceSeed((s) => (s === null ? 1001 : s + 1))}
                      aria-label="Next face seed"
                      className="px-2 py-1.5 rounded-md border border-[#FAF3E8]/15 bg-[#26130C] hover:bg-[#341A11] text-[#E5D3BE] cursor-pointer"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => setFaceSeed(Math.floor(1 + Math.random() * 99999))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#F59E0B] hover:bg-[#FBBF24] text-[#1A0B07] font-semibold whitespace-nowrap cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      <span>Randomize Face</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#FAF3E8]/10 pt-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 mr-1 shrink-0">Eye Iris</span>
                    {IRIS_SWATCHES.map((ir) => (
                      <button
                        key={ir.label}
                        type="button"
                        onClick={() => setIrisColor(ir.hex)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                          irisColor === ir.hex
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE] hover:text-[#FAF3E8]'
                        }`}
                      >
                        {ir.hex && (
                          <span
                            className="w-3 h-3 rounded-full border border-white/30"
                            style={{ backgroundColor: ir.hex }}
                          />
                        )}
                        <span>{ir.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 mr-1 shrink-0">Freckles</span>
                    {(
                      [
                        { id: 'default', label: 'Slot Default' },
                        { id: 'on', label: 'On' },
                        { id: 'off', label: 'Off' },
                      ] as const
                    ).map((fm) => (
                      <button
                        key={fm.id}
                        type="button"
                        onClick={() => setFrecklesMode(fm.id)}
                        className={`px-2.5 py-1.5 rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                          frecklesMode === fm.id
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE] hover:text-[#FAF3E8]'
                        }`}
                      >
                        {fm.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: Camera Angles & Studio Backdrop */}
            {dockTab === 'camera' && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((pid) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => applyCameraPreset(pid)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        cameraPreset === pid
                          ? 'bg-[#F59E0B] text-[#1A0B07]'
                          : 'bg-[#26130C] border border-[#FAF3E8]/12 text-[#E5D3BE] hover:text-[#FAF3E8]'
                      }`}
                    >
                      {CAMERA_PRESETS[pid].label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setStudioBackdrop((b) => (b === 'softbox' ? 'courtyard' : 'softbox'))
                    }
                    className="px-3 py-2 rounded-lg border border-[#FAF3E8]/15 bg-[#26130C] hover:bg-[#341A11] text-xs font-semibold text-[#FAF3E8] cursor-pointer"
                  >
                    Stage: {studioBackdrop === 'softbox' ? 'Softbox' : 'Courtyard'}
                  </button>
                  <span className="text-xs text-[#E5D3BE]/75 hidden md:inline">
                    Drag to orbit · Scroll to zoom
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

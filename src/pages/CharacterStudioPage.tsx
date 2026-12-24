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
import { HairStyle } from '../game/types';
import { ChildStyle } from '../scene3d/characters';
import {
  BLENDER_CAST_REGISTRY,
  BlenderLodTier,
  extractSonkoRigBones,
  getCharacterGlbUrl,
  getCharacterSpec,
  getHairGlbUrl,
  HAIR_STYLE_LABELS,
} from '../scene3d/blenderCharacterRegistry';
import {
  AnimatedGLBMorphState,
  applyGLBCharacterAppearance,
  createGLBMorphState,
  CustomGLBColors,
  FacialExpressionPreview,
  OUTFIT_STYLE_OPTIONS,
  OutfitStylePreset,
  SHOE_STYLE_OPTIONS,
  ShoeStylePreset,
  SKIN_TONE_OPTIONS,
  SkinTonePreset,
  updateGLBMorphAndBreath,
} from '../scene3d/glbAppearance';
import {
  CharacterAnimationRig,
  createCharacterAnimationRig,
  LocomotionClipName,
  stepCharacterAnimationRig,
} from '../scene3d/characterAnimations';
import { applySonkoFacialSupportMaterials } from '../scene3d/sonkoSkinMaterial';
import { disposeLoadedModel, load3DModelFromUrl } from '../scene3d/modelLoader';
import { CompoundTextureLibrary, createCompoundTextures } from '../scene3d/pbrTextures';
import { AssetLibraryFile, AssetManager } from '../components/AssetManager';

type StudioFocusMode = ChildStyle | 'lineup';
type StudioDockTab = 'cast' | 'style' | 'face' | 'camera';
type CameraPresetId = 'portrait' | 'full' | 'face' | 'macro' | 'hips' | 'lineup';
type StudioBackdropMode = 'softbox' | 'courtyard';

const CAST_ORDER: ChildStyle[] = ['namukasa', 'kato', 'auma', 'ssemakula'];

const SLOT_LABELS: Record<ChildStyle, { name: string; role: string }> = {
  namukasa: {
    name: 'Namukasa',
    role: '1.31m · Mahogany · Rounded 4C Afro · Terracotta Tunic',
  },
  kato: {
    name: 'Kato',
    role: '1.34m · Chestnut · Cropped Fade · Burnt Orange Top',
  },
  auma: {
    name: 'Auma',
    role: '1.24m · Deep Ebony · Twin Afro Puffs · Saffron Kitenge',
  },
  ssemakula: {
    name: 'Ssemakula',
    role: '1.38m · Umber Youth · Braided Coils · Forest Tunic',
  },
};

const ANIMATION_MODES: Array<{ id: LocomotionClipName; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'walk', label: 'Walk' },
  { id: 'hop', label: 'Hop' },
  { id: 'bend', label: 'Bend' },
];

const LOD_TIERS: Array<{ id: BlenderLodTier; label: string }> = [
  { id: 'lod0', label: 'LOD0 Studio' },
  { id: 'lod1', label: 'LOD1 Game' },
  { id: 'lod2', label: 'LOD2 Far' },
];

const HAIR_OPTIONS: Array<{ id: HairStyle; label: string }> = (
  Object.keys(HAIR_STYLE_LABELS) as HairStyle[]
).map((id) => ({ id, label: HAIR_STYLE_LABELS[id] }));

const FACE_EXPRESSION_OPTIONS: Array<{ id: FacialExpressionPreview; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'smile', label: 'Smile' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'blink', label: 'Blink' },
  { id: 'jawOpen', label: 'Jaw Open' },
];

const IRIS_SWATCHES = [
  { label: 'Default', hex: '' },
  { label: 'Dark Espresso', hex: '#261308' },
  { label: 'Warm Amber', hex: '#5B3014' },
  { label: 'Slate Blue', hex: '#3A4F63' },
];

const PRIMARY_SWATCHES = [
  { label: 'Default', hex: '' },
  { label: 'Terracotta', hex: '#C8561B' },
  { label: 'Cobalt Blue', hex: '#1756CC' },
  { label: 'Burnt Orange', hex: '#D66122' },
  { label: 'Saffron Gold', hex: '#EAB308' },
  { label: 'Olive Green', hex: '#2E6C39' },
  { label: 'Crane Red', hex: '#B91C1C' },
];

const TRIM_SWATCHES = [
  { label: 'Default', hex: '' },
  { label: 'Indigo Shorts', hex: '#1F304D' },
  { label: 'Sunburst Gold', hex: '#FACC15' },
  { label: 'Crimson Trim', hex: '#DC2626' },
  { label: 'Teal Accent', hex: '#0F766E' },
  { label: 'Charcoal Slate', hex: '#2C2E33' },
];

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  portrait: { label: 'Portrait Bust', pos: [0.05, 1.21, 0.72], target: [0, 1.19, 0.01] },
  full: { label: 'Full Body', pos: [0.34, 0.92, 2.34], target: [0, 0.71, 0] },
  face: { label: 'Face Close-up', pos: [0.06, 1.21, 0.45], target: [0, 1.205, 0.03] },
  macro: { label: 'Eye & Ear Macro', pos: [0.18, 1.21, 0.27], target: [0.02, 1.205, 0.02] },
  hips: { label: 'Hips & Stride', pos: [0.92, 0.62, 1.32], target: [0, 0.56, 0] },
  lineup: { label: 'Lineup Wide', pos: [0, 1.12, 3.35], target: [0, 0.68, 0] },
};

interface ActiveRigInstance {
  slot: ChildStyle;
  wrapper: THREE.Group;
  model: THREE.Object3D;
  rig: CharacterAnimationRig;
  morphState: AnimatedGLBMorphState;
  headBone?: THREE.Bone;
  headBindWorldQuat?: THREE.Quaternion;
  modularHairPivot?: THREE.Group;
  useCustom: boolean;
  phase: number;
}

function parseInitialSlot(): ChildStyle {
  if (typeof window === 'undefined') return 'namukasa';
  const raw = new URLSearchParams(window.location.search).get('slot');
  if (raw && raw in BLENDER_CAST_REGISTRY) {
    return raw as ChildStyle;
  }
  return 'namukasa';
}

function calibrateStudioActorMaterials(root: THREE.Object3D, isSoftwareGl: boolean) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (mat instanceof THREE.MeshStandardMaterial) {
        applySonkoFacialSupportMaterials(mat);
      }
    }
  });
}

function countGroupTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !obj.visible) return;
    const geo = mesh.geometry;
    if (!geo) return;
    tris += Math.round(
      geo.index
        ? geo.index.count / 3
        : geo.attributes.position
          ? geo.attributes.position.count / 3
          : 0
    );
  });
  return tris;
}

export function CharacterStudioPage() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [libraryView, setLibraryView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('view') === 'library';
  });
  const [libraryAssetId, setLibraryAssetId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('asset');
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

  const initialSlot = useRef<ChildStyle>(parseInitialSlot());
  const [focusMode, setFocusMode] = useState<StudioFocusMode>(initialSlot.current);
  const [activeSlot, setActiveSlot] = useState<ChildStyle>(initialSlot.current);
  const [lodTier, setLodTier] = useState<BlenderLodTier>('lod0');
  const [animClip, setAnimClip] = useState<LocomotionClipName>('idle');
  const [isPlaying, setIsPlaying] = useState(true);
  const [animSpeed, setAnimSpeed] = useState(1.0);
  const [wireframe, setWireframe] = useState(false);
  const [loadingActors, setLoadingActors] = useState(true);
  const [liveTriangleCount, setLiveTriangleCount] = useState<number>(0);

  const [skinTone, setSkinTone] = useState<SkinTonePreset>('original');
  const [outfitStyle, setOutfitStyle] = useState<OutfitStylePreset>('original');
  const [shoeStyle, setShoeStyle] = useState<ShoeStylePreset>('original');
  const [hairStyle, setHairStyle] = useState<HairStyle | 'default'>('default');
  const [primaryColor, setPrimaryColor] = useState('');
  const [accentColor, setAccentColor] = useState('');
  const [irisColor, setIrisColor] = useState('');
  const [studioBackdrop, setStudioBackdrop] = useState<StudioBackdropMode>('softbox');

  const [dockTab, setDockTab] = useState<StudioDockTab>('cast');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('portrait');
  const [faceExpression, setFaceExpression] = useState<FacialExpressionPreview>('auto');
  const [webglError, setWebglError] = useState<string | null>(null);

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

  const actorLoadTokenRef = useRef(0);
  const hairLoadTokenRef = useRef(0);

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

  // Sync material appearance + wireframe instantaneously onto already-loaded GLB instances
  const syncAppearanceToInstances = useCallback(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    const customColors: CustomGLBColors | undefined =
      primaryColor || accentColor || irisColor
        ? {
            primaryColor: primaryColor || undefined,
            accentColor: accentColor || undefined,
            irisColor: irisColor || undefined,
          }
        : undefined;

    for (const inst of ctx.instances) {
      const targetAppearance = inst.useCustom
        ? { skinTone, outfitStyle, shoeStyle }
        : { skinTone: 'original' as SkinTonePreset, outfitStyle: 'original' as OutfitStylePreset, shoeStyle: 'original' as ShoeStylePreset };

      applyGLBCharacterAppearance(
        inst.model,
        targetAppearance,
        ctx.textures,
        inst.useCustom ? customColors : undefined
      );

      inst.wrapper.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial) {
            mat.wireframe = wireframe;
          }
        }
      });
    }
  }, [accentColor, irisColor, outfitStyle, primaryColor, shoeStyle, skinTone, wireframe]);

  // Swap modular Head-bone hair GLB onto customized instance without reloading character body
  const syncModularHairToInstances = useCallback(async () => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const token = ++hairLoadTokenRef.current;

    for (const inst of ctx.instances) {
      // Remove any previous modular hair mount
      if (inst.modularHairPivot && inst.headBone) {
        inst.headBone.remove(inst.modularHairPivot);
        disposeLoadedModel(inst.modularHairPivot);
        inst.modularHairPivot = undefined;
      }

      const useModular = inst.useCustom && hairStyle !== 'default';
      inst.model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && /BCF02_Hair/i.test(obj.name)) {
          obj.visible = !useModular;
        }
      });

      if (!useModular || !inst.headBone) continue;

      try {
        const hairGltf = await load3DModelFromUrl(
          getHairGlbUrl(hairStyle),
          `hair_${hairStyle}.glb`
        );
        if (hairLoadTokenRef.current !== token || !sceneCtxRef.current) {
          disposeLoadedModel(hairGltf.scene);
          return;
        }

        const spec = getCharacterSpec(inst.slot);
        const pivot = new THREE.Group();
        pivot.name = `StudioModularHairPivot_${inst.slot}`;
        if (inst.headBindWorldQuat) {
          pivot.quaternion.copy(inst.headBindWorldQuat).invert();
        }
        pivot.scale.set(
          spec.hairHeadScale[0],
          spec.hairHeadScale[1],
          spec.hairHeadScale[2]
        );
        calibrateStudioActorMaterials(hairGltf.scene, ctx.isSoftwareGl);
        pivot.add(hairGltf.scene);
        inst.headBone.add(pivot);
        inst.modularHairPivot = pivot;
      } catch (err) {
        console.warn('[CharacterStudioPage] Failed to swap modular hair GLB:', err);
      }
    }

    if (sceneCtxRef.current) {
      syncAppearanceToInstances();
      setLiveTriangleCount(countGroupTriangles(sceneCtxRef.current.stageGroup));
    }
  }, [hairStyle, syncAppearanceToInstances]);

  // Load Blender cast GLB(s) whenever focusMode, activeSlot, or lodTier changes
  const loadActors = useCallback(async () => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    const token = ++actorLoadTokenRef.current;
    setLoadingActors(true);

    const targets: Array<{ slot: ChildStyle; xOffset: number; phase: number; useCustom: boolean }> =
      focusMode === 'lineup'
        ? CAST_ORDER.map((slot, i) => ({
            slot,
            xOffset: [-1.14, -0.38, 0.38, 1.14][i],
            phase: i * 0.85,
            useCustom: slot === activeSlot,
          }))
        : [{ slot: focusMode, xOffset: 0, phase: 0.25, useCustom: true }];

    try {
      const loadedResults = await Promise.all(
        targets.map(async (target) => {
          const url = getCharacterGlbUrl(target.slot, lodTier);
          const gltf = await load3DModelFromUrl(url, `${target.slot}_${lodTier}.glb`);
          return { target, gltf };
        })
      );

      if (actorLoadTokenRef.current !== token || !sceneCtxRef.current) {
        for (const item of loadedResults) {
          disposeLoadedModel(item.gltf.scene);
        }
        return;
      }

      // Dispose previous stage instances cleanly
      for (const prev of ctx.instances) {
        prev.rig.mixer.stopAllAction();
        if (prev.modularHairPivot && prev.headBone) {
          prev.headBone.remove(prev.modularHairPivot);
          disposeLoadedModel(prev.modularHairPivot);
        }
        ctx.stageGroup.remove(prev.wrapper);
        disposeLoadedModel(prev.wrapper);
      }
      ctx.instances = [];

      for (const { target, gltf } of loadedResults) {
        const spec = getCharacterSpec(target.slot);
        const wrapper = new THREE.Group();
        wrapper.name = `StudioActor_${target.slot}`;
        wrapper.position.set(target.xOffset, 0, 0);

        const model = gltf.scene;
        model.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(model);
        const rawH = Math.max(0.01, box.max.y - box.min.y);
        const scale = spec.targetHeightMeters / rawH;
        model.scale.multiplyScalar(scale);
        model.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(model);
        model.position.y -= scaledBox.min.y;
        model.position.x -= (scaledBox.min.x + scaledBox.max.x) * 0.5;

        calibrateStudioActorMaterials(model, ctx.isSoftwareGl);
        wrapper.add(model);
        ctx.stageGroup.add(wrapper);

        const rigInfo = extractSonkoRigBones(model);
        const rig = createCharacterAnimationRig(
          model,
          rigInfo.bones,
          rigInfo.bindQuats,
          rigInfo.hipsRestY,
          gltf.animations,
          rigInfo.bindWorldQuats,
          rigInfo.armRestTuckRad
        );
        const morphState = createGLBMorphState(model, target.phase);

        ctx.instances.push({
          slot: target.slot,
          wrapper,
          model,
          rig,
          morphState,
          headBone: rigInfo.bones.head,
          headBindWorldQuat: rigInfo.bones.head
            ? rigInfo.bindWorldQuats.get(rigInfo.bones.head)?.clone()
            : undefined,
          useCustom: target.useCustom,
          phase: target.phase,
        });
      }

      await syncModularHairToInstances();
      syncAppearanceToInstances();
      setLiveTriangleCount(countGroupTriangles(ctx.stageGroup));
    } catch (err) {
      console.error('[CharacterStudioPage] Failed to load Blender GLB character:', err);
    } finally {
      if (actorLoadTokenRef.current === token) {
        setLoadingActors(false);
      }
    }
  }, [activeSlot, focusMode, lodTier, syncAppearanceToInstances, syncModularHairToInstances]);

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
          updateGLBMorphAndBreath(inst.morphState, elapsed, rawDt, emo, 0, exprOverride, {
            restingSmile: 0.08,
          });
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
      actorLoadTokenRef.current++;
      hairLoadTokenRef.current++;
      cancelAnimationFrame(rafId);
      clearTimeout(rafId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      if (sceneCtxRef.current) {
        for (const inst of sceneCtxRef.current.instances) {
          inst.rig.mixer.stopAllAction();
          if (inst.modularHairPivot && inst.headBone) {
            inst.headBone.remove(inst.modularHairPivot);
            disposeLoadedModel(inst.modularHairPivot);
          }
          disposeLoadedModel(inst.wrapper);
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

  useEffect(() => {
    void loadActors();
  }, [loadActors]);

  useEffect(() => {
    void syncModularHairToInstances();
  }, [syncModularHairToInstances]);

  useEffect(() => {
    syncAppearanceToInstances();
  }, [syncAppearanceToInstances]);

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

  const applyCameraPreset = (presetId: CameraPresetId, targetSlot?: ChildStyle) => {
    setCameraPreset(presetId);
    const p = CAMERA_PRESETS[presetId];
    const slot = targetSlot ?? activeSlot;
    const heightScale =
      presetId === 'lineup' || presetId === 'hips'
        ? 1.0
        : getCharacterSpec(slot).targetHeightMeters / 1.31;

    cameraTransitionRef.current.pos.set(
      p.pos[0],
      p.pos[1] * (presetId === 'full' ? 1 : heightScale),
      p.pos[2]
    );
    cameraTransitionRef.current.target.set(
      p.target[0],
      p.target[1] * (presetId === 'full' ? 1 : heightScale),
      p.target[2]
    );
    cameraTransitionRef.current.active = true;
  };

  const handleSelectFocus = (mode: StudioFocusMode) => {
    setFocusMode(mode);
    if (mode !== 'lineup') {
      setActiveSlot(mode);
      if (cameraPreset === 'lineup') {
        applyCameraPreset('full', mode);
      } else {
        applyCameraPreset(cameraPreset, mode);
      }
    } else {
      applyCameraPreset('lineup');
    }
  };

  const handleResetAppearance = () => {
    setSkinTone('original');
    setOutfitStyle('original');
    setShoeStyle('original');
    setHairStyle('default');
    setPrimaryColor('');
    setAccentColor('');
    setIrisColor('');
    setFaceExpression('auto');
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

      {/* Top-Left Spec Card (Zero backdrop-blur over WebGL; crisp solid contrast surface) */}
      <div className="pointer-events-none absolute top-4 left-4 right-4 z-10 flex flex-wrap items-start justify-between gap-3">
        <div className="pointer-events-auto rounded-xl border border-[#FAF3E8]/18 bg-[#170B07]/95 px-4 py-3 shadow-xl max-w-md">
          <div className="text-[11px] font-semibold text-amber-400 tracking-wide">
            SONKO Character Studio · Blender Human Foundation
          </div>
          <h1 className="font-display text-lg font-extrabold text-[#FAF3E8] mt-0.5 leading-tight">
            {focusMode === 'lineup' ? 'SONKO Cast Lineup (All 4)' : activeInfo.name}
          </h1>
          <p className="text-xs text-[#E5D3BE]/85 mt-0.5">
            {loadingActors
              ? 'Loading Meshopt GLB rig...'
              : focusMode === 'lineup'
                ? `All 4 rigged characters · ${lodTier.toUpperCase()} · ${liveTriangleCount.toLocaleString()} tris`
                : `${activeInfo.role} · ${lodTier.toUpperCase()} (${liveTriangleCount.toLocaleString()} tris)`}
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
      <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(980px,94vw)] flex flex-col items-center">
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
                  <span>Skin, Hair &amp; Kitenge</span>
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

              <div className="flex items-center gap-1.5">
                <div className="inline-flex items-center rounded-lg border border-[#FAF3E8]/15 bg-[#26130C] p-0.5">
                  {LOD_TIERS.map((tier) => (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => setLodTier(tier.id)}
                      className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        lodTier === tier.id
                          ? 'bg-amber-500/25 text-amber-200'
                          : 'text-[#E5D3BE]/75 hover:text-[#FAF3E8]'
                      }`}
                    >
                      {tier.id.toUpperCase()}
                    </button>
                  ))}
                </div>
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
                  {CAST_ORDER.map((slot) => (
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
                    <span>All 4 Lineup</span>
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

            {/* Tab 2: Skin, Modular Hair, Kitenge Print & Colors */}
            {dockTab === 'style' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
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

                  <div className="flex flex-wrap items-center gap-1.5">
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
                      Cast Default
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
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 w-16 shrink-0">Fabric</span>
                    {OUTFIT_STYLE_OPTIONS.map((os) => (
                      <button
                        key={os.id}
                        type="button"
                        onClick={() => {
                          setOutfitStyle(os.id);
                          setPrimaryColor('');
                        }}
                        className={`px-2 py-1.5 rounded-md border cursor-pointer ${
                          outfitStyle === os.id && !primaryColor
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200 font-semibold'
                            : 'border-[#FAF3E8]/15 bg-[#26130C] text-[#E5D3BE]'
                        }`}
                      >
                        {os.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[#E5D3BE]/75 w-16 shrink-0">Colors</span>
                    {PRIMARY_SWATCHES.map((sw) => (
                      <button
                        key={sw.label}
                        type="button"
                        onClick={() => setPrimaryColor(sw.hex)}
                        title={`Top: ${sw.label}`}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                          primaryColor === sw.hex ? 'border-amber-300 scale-110' : 'border-white/25'
                        }`}
                        style={{ backgroundColor: sw.hex || '#3A2218' }}
                      />
                    ))}
                    <span className="text-[#FAF3E8]/25 mx-0.5">|</span>
                    {TRIM_SWATCHES.map((sw) => (
                      <button
                        key={`trim-${sw.label}`}
                        type="button"
                        onClick={() => setAccentColor(sw.hex)}
                        title={`Shorts: ${sw.label}`}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                          accentColor === sw.hex ? 'border-amber-300 scale-110' : 'border-white/25'
                        }`}
                        style={{ backgroundColor: sw.hex || '#3A2218' }}
                      />
                    ))}
                    <span className="text-[#FAF3E8]/25 mx-0.5">|</span>
                    {SHOE_STYLE_OPTIONS.map((fw) => (
                      <button
                        key={fw.id}
                        type="button"
                        onClick={() => setShoeStyle(fw.id)}
                        className={`px-2 py-1 rounded border cursor-pointer ${
                          shoeStyle === fw.id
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

            {/* Tab 3: Facial Shape-Key Expressions & Eye Iris */}
            {dockTab === 'face' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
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

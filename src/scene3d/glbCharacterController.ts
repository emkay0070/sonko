import * as THREE from 'three';
import {
  cloneObjectWithOwnedResources,
  disposeLoadedModel,
  load3DModelFromUrl,
} from './modelLoader';
import { StoneCatalogItem, WorldPlaceId } from '../game/progression';
import { HairStyle, SpeechState } from '../game/types';
import { CHARACTER_SLOTS, ChildStyle } from './characters';
import {
  AnimatedGLBMorphState,
  applyGLBCharacterAppearance,
  CharacterAppearance,
  CharacterEmotion,
  createGLBMorphState,
  CustomGLBColors,
  updateGLBMorphAndBreath,
} from './glbAppearance';
import { autoRigHumanoidIfNeeded } from './humanoidAutoRig';
import { CompoundTextureLibrary } from './pbrTextures';
import {
  CharacterAnimationRig,
  createCharacterAnimationRig,
  LocomotionClipName,
  MappedRigBones,
  stepCharacterAnimationRig,
} from './characterAnimations';
import { activeGroundHeightAt } from './terrain';
import { readBuiltInAppearances } from '../game/modelPersistence';
import { perfStore } from './perfInstrumentation';
import {
  extractSonkoRigBones,
  getCharacterGlbUrl,
  getCharacterSpec,
  getHairGlbUrl,
} from './blenderCharacterRegistry';
import { applySonkoFacialSupportMaterials } from './sonkoSkinMaterial';

export type ModelSlotId = ChildStyle | 'prop' | 'stone' | 'surface';

export type CharacterViewportPose =
  | 'idle'
  | 'hopping'
  | 'balancing'
  | 'landing'
  | 'bending'
  | 'victory';

export type CharacterActionMode =
  | 'IDLE_AIM'
  | 'THROW_FOLLOW'
  | 'HOP_LEFT_FOOT'
  | 'HOP_RIGHT_FOOT'
  | 'HOP_TWO_FEET'
  | 'STAND_TWO_FEET'
  | 'BEND_PICKUP'
  | 'SIDELINE_IDLE'
  | 'SIDELINE_CHEER'
  | 'VICTORY_DANCE'
  | 'WALK_STRIDE'
  | 'EMOTE_LAUGH'
  | 'EMOTE_ANNOYED'
  | 'EYES_CLOSED_STEP'
  | 'PEEK_OBSERVE'
  | 'BACKWARD_THROW'
  | 'HOUSE_MARK'
  | 'SIDELINE_CLAP'
  | 'DEFEAT_SLUMP';

export interface CharacterPoseCommand {
  worldX: number;
  worldZ: number;
  zLift: number;
  facingYaw: number;
  mode: CharacterActionMode;
  emotion: CharacterEmotion;
  speechIntensity: number;
  speechState?: SpeechState;
  hopProgress: number;
  aimPower: number;
  aimAngleOffset: number;
  balanceSway: number;
  actionTimer: number;
  stoneInHand: boolean;
  isClaimPose: boolean;
  eyesClosed?: boolean;
  activeColor?: string;
  visible?: boolean;
}

interface LoadedGLBSlot {
  slot: ModelSlotId;
  wrapper: THREE.Group;
  model: THREE.Object3D;
  bones: MappedRigBones;
  bindQuats: Map<THREE.Bone, THREE.Quaternion>;
  bindWorldQuats: Map<THREE.Bone, THREE.Quaternion>;
  armRestTuckRad: number;
  isSonkoRig: boolean;
  hipsRestY: number;
  mixer?: THREE.AnimationMixer;
  animRig?: CharacterAnimationRig;
  morphState?: AnimatedGLBMorphState;
  handStoneSocket: THREE.Group;
  handStoneMesh: THREE.Mesh;
  appearance: CharacterAppearance;
  customColors?: CustomGLBColors;
  hairStyle?: HairStyle;
  modularHairPivot?: THREE.Group;
  baseRotY: number;
  modelHeight: number;
  walkBlend: number;
  distantAnimAccum?: number;
  lastGroundX?: number;
  lastGroundZ?: number;
  lastGroundY?: number;
  lastGroundPlace?: WorldPlaceId;
  isBuiltIn?: boolean;
  activeHairLod?: number;
  hairLodDistance?: number;
  lodTransitionCount?: number;
  currentHairTriangles?: number;
  fileName?: string;
  rawMaxSpan?: number;
  scaledMaxSpan?: number;
  meshCount?: number;
}

// Module-scope scratch math objects (zero GC per frame)
const _deltaEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _deltaQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();
const _worldBindInv = new THREE.Quaternion();
const _worldDelta = new THREE.Quaternion();

function applyBoneOffset(
  bone: THREE.Bone | undefined,
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  rx: number,
  ry: number,
  rz: number,
  dt = 0.016,
  lambda = 16,
  bindWorldQuats?: Map<THREE.Bone, THREE.Quaternion>
) {
  if (!bone) return;
  const bind = bindQuats.get(bone);
  if (!bind) return;
  _deltaEuler.set(rx, ry, rz, 'XYZ');
  _deltaQuat.setFromEuler(_deltaEuler);
  const wBind = bindWorldQuats?.get(bone);
  if (wBind) {
    _worldBindInv.copy(wBind).invert();
    _worldDelta.copy(_worldBindInv).multiply(_deltaQuat).multiply(wBind);
    _targetQuat.copy(bind).multiply(_worldDelta);
  } else {
    _targetQuat.copy(bind).multiply(_deltaQuat);
  }
  const alpha = 1 - Math.exp(-lambda * Math.max(0.001, dt));
  bone.quaternion.slerp(_targetQuat, alpha);
}

function measureHairTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh && obj.visible && /hair/i.test(obj.name)) {
      const geo = (obj as THREE.Mesh).geometry;
      if (geo) {
        tris += Math.round(
          geo.index
            ? geo.index.count / 3
            : geo.attributes.position
              ? geo.attributes.position.count / 3
              : 0
        );
      }
    }
  });
  return tris;
}

function calibrateModelMaterialsForRuntime(model: THREE.Object3D): void {
  model.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const rawMat of mats) {
      if (!(rawMat instanceof THREE.MeshStandardMaterial)) continue;
      applySonkoFacialSupportMaterials(rawMat);
    }
  });
}

export class GLBCharacterController {
  public readonly group = new THREE.Group();
  public readonly builtInReadyPromise: Promise<void>;
  private slots = new Map<ModelSlotId, LoadedGLBSlot>();
  private floorMarkers = new Map<ChildStyle, THREE.Group>();
  private customOverrideSlots = new Set<ModelSlotId>();
  private desiredAppearances = new Map<ChildStyle, CharacterAppearance>();
  private desiredCustomColors = new Map<ChildStyle, CustomGLBColors | undefined>();
  private desiredHairStyles = new Map<ChildStyle, HairStyle>();
  private hairLoadTokens = new Map<ChildStyle, number>();
  private builtInLoadTokens = new Map<ChildStyle, number>();
  private customHandStoneTemplate: THREE.Object3D | null = null;
  private pendingHandStoneSpec: StoneCatalogItem | null = null;
  private previewPose: CharacterViewportPose = 'idle';
  private previewSpeechState: SpeechState = 'silent';
  private firstPersonHiddenSlot: ChildStyle | null = null;
  private activeWorldPlace: WorldPlaceId = 'kampala_compound';
  private disposed = false;

  constructor(
    private textures: CompoundTextureLibrary,
    private isSoftwareGl: boolean,
    private compactMobile = false
  ) {
    this.group.name = 'SonkoGLBCharacters';
    this.initSlotFloorMarkers();
    const savedBuiltInApps = readBuiltInAppearances();
    for (const spec of CHARACTER_SLOTS) {
      const saved = savedBuiltInApps[spec.id];
      if (saved) {
        this.desiredAppearances.set(spec.id, saved);
      }
      this.desiredHairStyles.set(spec.id, getCharacterSpec(spec.id).defaultHairStyle);
    }

    const [primarySlot, ...secondarySlots] = CHARACTER_SLOTS;
    const primaryPromise = primarySlot
      ? this.loadBuiltInBlenderSlot(primarySlot.id)
      : Promise.resolve();

    this.builtInReadyPromise = (async () => {
      await primaryPromise;
      if (this.disposed) return;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => window.setTimeout(resolve, this.compactMobile ? 16 : 0))
      );
      if (this.disposed) return;
      await Promise.all(
        secondarySlots.map((spec) =>
          this.disposed ? Promise.resolve() : this.loadBuiltInBlenderSlot(spec.id)
        )
      );
    })();
  }

  public setPose(pose: CharacterViewportPose) {
    this.previewPose = pose;
  }

  public getPose(): CharacterViewportPose {
    return this.previewPose;
  }

  public setSpeechState(state: SpeechState) {
    this.previewSpeechState = state;
  }

  public getSpeechState(): SpeechState {
    return this.previewSpeechState;
  }

  private applyHandStoneMeshToSlot(entry: LoadedGLBSlot) {
    const prevCustom = entry.handStoneSocket.getObjectByName('CustomHandStone');
    if (prevCustom) {
      entry.handStoneSocket.remove(prevCustom);
    }

    if (this.customHandStoneTemplate) {
      entry.handStoneMesh.visible = false;
      const clone = this.customHandStoneTemplate.clone(true);
      clone.name = 'CustomHandStone';
      clone.scale.multiplyScalar(0.62);
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = !this.isSoftwareGl && !this.compactMobile;
          child.receiveShadow = true;
        }
      });
      entry.handStoneSocket.add(clone);
    } else {
      entry.handStoneMesh.visible = true;
    }
  }

  private clearCustomHandStoneTemplate() {
    if (!this.customHandStoneTemplate) return;
    disposeLoadedModel(this.customHandStoneTemplate);
    this.customHandStoneTemplate = null;
  }

  public setCustomHandStoneModel(normalizedStone: THREE.Object3D | null) {
    this.clearCustomHandStoneTemplate();
    this.customHandStoneTemplate = normalizedStone
      ? cloneObjectWithOwnedResources(normalizedStone)
      : null;
    for (const entry of this.slots.values()) {
      this.applyHandStoneMeshToSlot(entry);
    }
  }

  private initSlotFloorMarkers() {
    for (const spec of CHARACTER_SLOTS) {
      const marker = new THREE.Group();
      marker.name = `FloorMarker_${spec.id}`;
      const ringGeo = new THREE.RingGeometry(0.18, 0.24, 24);
      ringGeo.rotateX(-Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: spec.id === 'kato' ? '#FBBF24' : '#FAF3E8',
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      marker.add(ring);

      const arrowGeo = new THREE.ConeGeometry(0.06, 0.14, 3);
      arrowGeo.rotateX(Math.PI / 2);
      const arrow = new THREE.Mesh(arrowGeo, ringMat);
      arrow.position.set(0, 0.02, 0.26);
      marker.add(arrow);

      const gy = this.groundHeightEvaluator(spec.x, spec.z);
      marker.position.set(spec.x, gy + 0.015, spec.z);
      marker.rotation.y = Math.atan2(spec.lookTarget[0] - spec.x, spec.lookTarget[1] - spec.z);
      this.group.add(marker);
      this.floorMarkers.set(spec.id, marker);
    }
  }

  private groundHeightEvaluator: (x: number, z: number) => number = activeGroundHeightAt;

  public setGroundHeightEvaluator(fn: (x: number, z: number) => number): void {
    this.groundHeightEvaluator = fn;
    for (const entry of this.slots.values()) {
      entry.lastGroundY = undefined;
      entry.lastGroundPlace = undefined;
      entry.lastGroundX = undefined;
      entry.lastGroundZ = undefined;
    }
    for (const spec of CHARACTER_SLOTS) {
      const marker = this.floorMarkers.get(spec.id);
      if (marker) {
        marker.position.y = fn(marker.position.x, marker.position.z) + 0.015;
      }
    }
  }

  public hasLoadedSlot(slot: ModelSlotId): boolean {
    return this.slots.has(slot);
  }

  public isUsingBuiltIn(slot: ModelSlotId): boolean {
    return Boolean(this.slots.get(slot)?.isBuiltIn);
  }

  private createHandStoneSocket(
    slot: ModelSlotId,
    wrapper: THREE.Group,
    bones: MappedRigBones,
    bindWorldQuats: Map<THREE.Bone, THREE.Quaternion>,
    targetH: number
  ): { handStoneSocket: THREE.Group; handStoneMesh: THREE.Mesh } {
    const handStoneSocket = new THREE.Group();
    handStoneSocket.name = `StoneSocket_${slot}`;
    const handStoneMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.04, 0.016, 16),
      new THREE.MeshStandardMaterial({ color: '#8A817C', roughness: 0.58, metalness: 0.06 })
    );
    handStoneMesh.scale.set(1.18, 1, 0.94);
    handStoneMesh.castShadow = !this.isSoftwareGl && !this.compactMobile;
    handStoneSocket.add(handStoneMesh);

    if (bones.handR) {
      const handPivot = new THREE.Group();
      handPivot.name = `StoneHandPivot_${slot}`;
      const wBind = bindWorldQuats.get(bones.handR);
      if (wBind) {
        handPivot.quaternion.copy(wBind).invert();
      }
      bones.handR.add(handPivot);
      handPivot.add(handStoneSocket);
      // Offset in character Y-up palm coordinates (+X inward toward palm, -Y down toward fingers)
      handStoneSocket.position.set(0.024, -0.052, 0.024);
    } else {
      wrapper.add(handStoneSocket);
      handStoneSocket.position.set(-0.22, targetH * 0.48, 0.18);
    }
    handStoneSocket.visible = false;

    if (this.pendingHandStoneSpec) {
      const mat = handStoneMesh.material as THREE.MeshStandardMaterial;
      mat.color.set(this.pendingHandStoneSpec.midColor);
      mat.emissive.set(this.pendingHandStoneSpec.motifColor).multiplyScalar(0.08);
    }
    return { handStoneSocket, handStoneMesh };
  }

  private disposeSlotEntry(slot: ModelSlotId, restoreBuiltIn = false) {
    const existing = this.slots.get(slot);
    if (existing) {
      if (!existing.isBuiltIn) {
        perfStore.recordCustomSlotDispose();
      }
      existing.animRig?.mixer.stopAllAction();
      existing.mixer?.stopAllAction();
      if (existing.modularHairPivot && existing.bones.head) {
        existing.bones.head.remove(existing.modularHairPivot);
        disposeLoadedModel(existing.modularHairPivot);
        existing.modularHairPivot = undefined;
      }
      const customHandStone = existing.handStoneSocket.getObjectByName('CustomHandStone');
      if (customHandStone) {
        existing.handStoneSocket.remove(customHandStone);
      }
      this.group.remove(existing.wrapper);
      disposeLoadedModel(existing.wrapper);
      this.slots.delete(slot);
    }
    if (slot !== 'prop' && slot !== 'stone' && slot !== 'surface') {
      if (restoreBuiltIn && !this.disposed) {
        void this.loadBuiltInBlenderSlot(slot);
        return;
      }
      const marker = this.floorMarkers.get(slot);
      if (marker) marker.visible = true;
    }
  }

  public async loadBuiltInBlenderSlot(slot: ChildStyle): Promise<boolean> {
    const slotSpec = CHARACTER_SLOTS.find((s) => s.id === slot);
    if (!slotSpec || this.disposed) return false;

    const token = (this.builtInLoadTokens.get(slot) ?? 0) + 1;
    this.builtInLoadTokens.set(slot, token);

    const tLoadStart = performance.now();
    const url = getCharacterGlbUrl(slot, 'lod1');
    try {
      const gltf = await load3DModelFromUrl(url, `${slot}_lod1.glb`);
      if (
        this.disposed ||
        this.customOverrideSlots.has(slot) ||
        this.builtInLoadTokens.get(slot) !== token
      ) {
        disposeLoadedModel(gltf.scene);
        return false;
      }
      const tAfterLoad = performance.now();

      this.disposeSlotEntry(slot, false);

      const model = cloneObjectWithOwnedResources(gltf.scene);
      disposeLoadedModel(gltf.scene);

      let meshCount = 0;
      let triangleCount = 0;
      const matSet = new Set<THREE.Material>();
      model.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          meshCount++;
          const mesh = child as THREE.Mesh;
          mesh.castShadow = !this.isSoftwareGl && !this.compactMobile;
          mesh.receiveShadow = true;
          if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
            mesh.frustumCulled = false;
          }
          const geo = mesh.geometry;
          if (geo) {
            triangleCount += Math.round(
              geo.index
                ? geo.index.count / 3
                : geo.attributes.position
                  ? geo.attributes.position.count / 3
                  : 0
            );
          }
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (m) matSet.add(m);
          }
        }
      });

      const wrapper = new THREE.Group();
      wrapper.name = `BuiltInActor_${slot}`;
      wrapper.add(model);

      model.updateMatrixWorld(true);
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const rawH = Math.max(0.01, rawSize.y);
      const charSpec = getCharacterSpec(slot);
      const targetH = charSpec.targetHeightMeters;
      if (Math.abs(rawH - targetH) > 0.04) {
        model.scale.multiplyScalar(targetH / rawH);
        model.updateMatrixWorld(true);
      }
      const scaledBox = new THREE.Box3().setFromObject(model);
      const centerX = (scaledBox.min.x + scaledBox.max.x) * 0.5;
      const centerZ = (scaledBox.min.z + scaledBox.max.z) * 0.5;
      model.position.set(-centerX, -scaledBox.min.y, -centerZ);

      const gy = this.groundHeightEvaluator(slotSpec.x, slotSpec.z);
      const baseRotY = Math.atan2(slotSpec.lookTarget[0] - slotSpec.x, slotSpec.lookTarget[1] - slotSpec.z);
      wrapper.position.set(slotSpec.x, gy, slotSpec.z);
      wrapper.rotation.y = baseRotY;

      const marker = this.floorMarkers.get(slotSpec.id);
      if (marker) marker.visible = false;

      const shadowGeo = new THREE.CircleGeometry(targetH * 0.2, 24);
      shadowGeo.rotateX(-Math.PI / 2);
      const shadowMat = new THREE.MeshBasicMaterial({
        color: '#200f09',
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const contact = new THREE.Mesh(shadowGeo, shadowMat);
      contact.position.y = 0.008;
      wrapper.add(contact);

      const resolvedAppearance: CharacterAppearance =
        this.desiredAppearances.get(slot) ?? {
          skinTone: 'original',
          outfitStyle: 'original',
          shoeStyle: 'original',
        };
      const resolvedCustomColors = this.desiredCustomColors.get(slot);

      const tBeforeAppear = performance.now();
      calibrateModelMaterialsForRuntime(model);
      applyGLBCharacterAppearance(model, resolvedAppearance, this.textures, resolvedCustomColors);
      const tAfterAppear = performance.now();

      const rigInfo = extractSonkoRigBones(model);
      const morphState = createGLBMorphState(model, slotSpec.phase);
      const animRig = createCharacterAnimationRig(
        model,
        rigInfo.bones,
        rigInfo.bindQuats,
        rigInfo.hipsRestY,
        [],
        rigInfo.bindWorldQuats,
        rigInfo.armRestTuckRad
      );

      const { handStoneSocket, handStoneMesh } = this.createHandStoneSocket(
        slot,
        wrapper,
        rigInfo.bones,
        rigInfo.bindWorldQuats,
        targetH
      );

      this.group.add(wrapper);
      const newEntry: LoadedGLBSlot = {
        slot,
        wrapper,
        model,
        bones: rigInfo.bones,
        bindQuats: rigInfo.bindQuats,
        bindWorldQuats: rigInfo.bindWorldQuats,
        armRestTuckRad: rigInfo.armRestTuckRad,
        isSonkoRig: rigInfo.isSonkoRig,
        hipsRestY: rigInfo.hipsRestY,
        mixer: animRig.mixer,
        animRig,
        morphState,
        handStoneSocket,
        handStoneMesh,
        appearance: { ...resolvedAppearance },
        customColors: resolvedCustomColors ? { ...resolvedCustomColors } : undefined,
        hairStyle: charSpec.defaultHairStyle,
        baseRotY,
        modelHeight: targetH,
        walkBlend: 0,
        isBuiltIn: true,
        activeHairLod: 1,
        hairLodDistance: 0,
        lodTransitionCount: 0,
        currentHairTriangles: measureHairTriangles(model),
        fileName: `${slot}_lod1.glb`,
        meshCount,
      };
      if (this.firstPersonHiddenSlot === slot) {
        wrapper.visible = false;
      }
      this.applyHandStoneMeshToSlot(newEntry);
      this.slots.set(slot, newEntry);

      const desiredHair = this.desiredHairStyles.get(slot);
      if (desiredHair && desiredHair !== charSpec.defaultHairStyle) {
        void this.setSlotHairStyle(slot, desiredHair);
      }

      const tBuildEnd = performance.now();
      perfStore.recordCharacterBuild({
        slot,
        isBuiltIn: true,
        generationMs: +(tAfterLoad - tLoadStart).toFixed(2),
        appearanceMs: +(tAfterAppear - tBeforeAppear).toFixed(2),
        rigAssemblyMs: +(tBuildEnd - tAfterAppear).toFixed(2),
        totalAssemblyMs: +(tBuildEnd - tLoadStart).toFixed(2),
        meshCount,
        triangleCount,
        hairTriangles: newEntry.currentHairTriangles ?? 0,
        boneCount: rigInfo.mappedBoneCount,
        materialCount: matSet.size,
        timestampMs: +tBuildEnd.toFixed(1),
      });
      return true;
    } catch (err) {
      console.warn(`[GLBCharacterController] Failed loading Blender GLB for ${slot}:`, err);
      return false;
    }
  }

  public async setSlotHairStyle(slot: ChildStyle, hairStyle: HairStyle): Promise<void> {
    this.desiredHairStyles.set(slot, hairStyle);
    const entry = this.slots.get(slot);
    if (!entry || !entry.isBuiltIn || !entry.bones.head || this.disposed) return;

    const spec = getCharacterSpec(slot);
    const token = (this.hairLoadTokens.get(slot) ?? 0) + 1;
    this.hairLoadTokens.set(slot, token);

    const setBuiltinHairVisible = (vis: boolean) => {
      entry.model.traverse((obj) => {
        if (entry.modularHairPivot && obj === entry.modularHairPivot) return;
        if (/^BCF02_Hair/i.test(obj.name)) {
          let insideModular = false;
          let cur: THREE.Object3D | null = obj;
          while (cur) {
            if (entry.modularHairPivot && cur === entry.modularHairPivot) {
              insideModular = true;
              break;
            }
            cur = cur.parent;
          }
          if (!insideModular) {
            obj.visible = vis;
          }
        }
      });
    };

    if (hairStyle === spec.defaultHairStyle) {
      if (entry.modularHairPivot && entry.bones.head) {
        entry.bones.head.remove(entry.modularHairPivot);
        disposeLoadedModel(entry.modularHairPivot);
        entry.modularHairPivot = undefined;
      }
      setBuiltinHairVisible(true);
      entry.hairStyle = hairStyle;
      entry.currentHairTriangles = measureHairTriangles(entry.model);
      return;
    }

    try {
      const gltf = await load3DModelFromUrl(getHairGlbUrl(hairStyle), `hair_${hairStyle}.glb`);
      if (
        this.disposed ||
        this.hairLoadTokens.get(slot) !== token ||
        this.slots.get(slot) !== entry ||
        !entry.bones.head
      ) {
        disposeLoadedModel(gltf.scene);
        return;
      }

      const cloned = cloneObjectWithOwnedResources(gltf.scene);
      disposeLoadedModel(gltf.scene);

      cloned.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = !this.isSoftwareGl && !this.compactMobile;
          child.receiveShadow = true;
        }
      });

      if (entry.modularHairPivot) {
        entry.bones.head.remove(entry.modularHairPivot);
        disposeLoadedModel(entry.modularHairPivot);
        entry.modularHairPivot = undefined;
      }

      setBuiltinHairVisible(false);

      const pivot = new THREE.Group();
      pivot.name = `ModularHairPivot_${hairStyle}`;
      const headWorldBind = entry.bindWorldQuats.get(entry.bones.head);
      if (headWorldBind) {
        pivot.quaternion.copy(headWorldBind).invert();
      }
      pivot.scale.set(...spec.hairHeadScale);
      pivot.add(cloned);
      entry.bones.head.add(pivot);
      entry.modularHairPivot = pivot;
      entry.hairStyle = hairStyle;
      entry.currentHairTriangles = measureHairTriangles(pivot);
    } catch (err) {
      console.warn(`[GLBCharacterController] Modular hair swap failed for ${slot} (${hairStyle}):`, err);
    }
  }

  public getSlotWorldHeadPos(slot: ChildStyle, out: THREE.Vector3): boolean {
    const entry = this.slots.get(slot);
    if (!entry) return false;
    out.copy(entry.wrapper.position);
    out.y += entry.modelHeight + 0.14;
    return true;
  }

  public setFirstPersonHiddenSlot(slot: ChildStyle | null) {
    if (this.firstPersonHiddenSlot === slot) return;
    this.firstPersonHiddenSlot = slot;
    for (const [key, entry] of this.slots.entries()) {
      if (key === 'kato' || key === 'namukasa' || key === 'ssemakula' || key === 'auma') {
        entry.wrapper.visible = key !== slot;
      }
    }
  }

  public setActiveWorldPlace(place: WorldPlaceId) {
    this.activeWorldPlace = place;
    const propEntry = this.slots.get('prop');
    if (propEntry) {
      propEntry.wrapper.visible = place === 'kampala_compound';
    }
  }

  public getSlotEyeWorldPos(slot: ChildStyle, out: THREE.Vector3): boolean {
    const entry = this.slots.get(slot);
    if (!entry) return false;
    const yaw = entry.wrapper.rotation.y;
    out.set(
      entry.wrapper.position.x + Math.sin(yaw) * 0.08,
      entry.wrapper.position.y + entry.modelHeight * 0.885,
      entry.wrapper.position.z + Math.cos(yaw) * 0.08
    );
    return true;
  }

  public clearSlot(slot: ModelSlotId, restoreBuiltIn = true) {
    if (restoreBuiltIn) {
      this.customOverrideSlots.delete(slot);
    }
    this.disposeSlotEntry(slot, restoreBuiltIn);
  }

  public updateAppearance(
    slot: ModelSlotId,
    appearance: CharacterAppearance,
    customColors?: CustomGLBColors
  ) {
    if (slot === 'kato' || slot === 'namukasa' || slot === 'ssemakula' || slot === 'auma') {
      this.desiredAppearances.set(slot, { ...appearance });
      this.desiredCustomColors.set(slot, customColors ? { ...customColors } : undefined);
    }
    const entry = this.slots.get(slot);
    if (!entry) return;
    entry.appearance = { ...appearance };
    entry.customColors = customColors ? { ...customColors } : undefined;
    applyGLBCharacterAppearance(entry.model, appearance, this.textures, customColors);
  }

  public updateHandStoneSpec(stoneSpec: StoneCatalogItem) {
    this.pendingHandStoneSpec = stoneSpec;
    for (const entry of this.slots.values()) {
      const mat = entry.handStoneMesh.material as THREE.MeshStandardMaterial;
      mat.color.set(stoneSpec.midColor);
      mat.emissive.set(stoneSpec.motifColor).multiplyScalar(0.08);
    }
  }

  public async loadSlotFromUrl(
    slot: ModelSlotId,
    url: string,
    appearance?: CharacterAppearance,
    customColors?: CustomGLBColors,
    fileNameHint?: string
  ): Promise<{ animations: string[]; hasSkeleton: boolean }> {
    this.customOverrideSlots.add(slot);
    const gltf = await load3DModelFromUrl(url, fileNameHint);
    if (this.disposed) {
      disposeLoadedModel(gltf.scene);
      return { animations: [], hasSkeleton: false };
    }

    this.disposeSlotEntry(slot, false);

    const model = gltf.scene;
    let meshCount = 0;
    model.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        meshCount += 1;
        child.castShadow = !this.isSoftwareGl && !this.compactMobile;
        child.receiveShadow = true;
        if ((child as THREE.SkinnedMesh).isSkinnedMesh) {
          child.frustumCulled = false;
        }
      }
    });

    const wrapper = new THREE.Group();
    wrapper.name = `CustomActor_${slot}`;
    wrapper.add(model);

    const isDecorProp = slot === 'prop' || slot === 'stone' || slot === 'surface';
    const slotSpec = !isDecorProp ? CHARACTER_SLOTS.find((s) => s.id === slot) : undefined;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const boxSize = box.getSize(new THREE.Vector3());
    const rawH = Math.max(0.01, boxSize.y);
    const rawMaxSpan = Math.max(0.001, boxSize.x, boxSize.y, boxSize.z);
    let scaledMaxSpan = rawMaxSpan;

    let targetH = slotSpec ? slotSpec.height : 1.0;
    let baseRotY = 0;

    if (slotSpec) {
      const scale = slotSpec.height / rawH;
      model.scale.multiplyScalar(scale);
      model.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(model);
      const scaledSize = scaledBox.getSize(new THREE.Vector3());
      scaledMaxSpan = Math.max(0.001, scaledSize.x, scaledSize.y, scaledSize.z);
      const centerX = (scaledBox.min.x + scaledBox.max.x) * 0.5;
      const centerZ = (scaledBox.min.z + scaledBox.max.z) * 0.5;
      model.position.set(-centerX, -scaledBox.min.y, -centerZ);

      autoRigHumanoidIfNeeded(model);

      const gy = this.groundHeightEvaluator(slotSpec.x, slotSpec.z);
      baseRotY = Math.atan2(slotSpec.lookTarget[0] - slotSpec.x, slotSpec.lookTarget[1] - slotSpec.z);
      wrapper.position.set(slotSpec.x, gy, slotSpec.z);
      wrapper.rotation.y = baseRotY;

      const marker = this.floorMarkers.get(slotSpec.id);
      if (marker) marker.visible = false;
    } else {
      if (rawMaxSpan > 2.4 || rawMaxSpan < 0.25) {
        const clampedSpan = THREE.MathUtils.clamp(rawMaxSpan, 0.45, 2.2);
        model.scale.multiplyScalar(clampedSpan / rawMaxSpan);
        model.updateMatrixWorld(true);
        scaledMaxSpan = clampedSpan;
      }
      if (rawMaxSpan > 6 || meshCount > 24) {
        model.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = false;
          }
        });
      }
      const scaledBox = new THREE.Box3().setFromObject(model);
      const scaledSize = scaledBox.getSize(new THREE.Vector3());
      targetH = THREE.MathUtils.clamp(scaledSize.y || 1.0, 0.35, 1.8);
      const centerX = (scaledBox.min.x + scaledBox.max.x) * 0.5;
      const centerZ = (scaledBox.min.z + scaledBox.max.z) * 0.5;
      model.position.set(-centerX, -scaledBox.min.y, -centerZ);
      const gx = 2.45;
      const gz = 1.15;
      wrapper.position.set(gx, this.groundHeightEvaluator(gx, gz), gz);
      wrapper.visible = this.activeWorldPlace === 'kampala_compound';
    }

    const shadowGeo = new THREE.CircleGeometry(targetH * 0.2, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#200f09',
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const contact = new THREE.Mesh(shadowGeo, shadowMat);
    contact.position.y = 0.008;
    wrapper.add(contact);

    const resolvedAppearance: CharacterAppearance = appearance ?? {
      skinTone: slot === 'ssemakula' ? 'chestnut' : 'original',
      outfitStyle: 'original',
      shoeStyle: 'original',
    };
    if (slotSpec) {
      calibrateModelMaterialsForRuntime(model);
      applyGLBCharacterAppearance(model, resolvedAppearance, this.textures, customColors);
    }

    const rigInfo = extractSonkoRigBones(model);
    const morphState = slotSpec ? createGLBMorphState(model, slotSpec.phase) : undefined;
    const { handStoneSocket, handStoneMesh } = this.createHandStoneSocket(
      slot,
      wrapper,
      rigInfo.bones,
      rigInfo.bindWorldQuats,
      targetH
    );

    const animNames: string[] = [];
    const hasSkeleton = rigInfo.mappedBoneCount > 0;
    let animRig: CharacterAnimationRig | undefined;
    let mixer: THREE.AnimationMixer | undefined;

    if (slotSpec && hasSkeleton) {
      animRig = createCharacterAnimationRig(
        model,
        rigInfo.bones,
        rigInfo.bindQuats,
        rigInfo.hipsRestY,
        gltf.animations,
        rigInfo.bindWorldQuats,
        rigInfo.armRestTuckRad
      );
      mixer = animRig.mixer;
      for (const clip of gltf.animations) animNames.push(clip.name || 'Animation');
      for (const c of animRig.clips) {
        if (!animNames.includes(c.name)) animNames.push(c.name);
      }
    } else if (gltf.animations.length > 0) {
      mixer = new THREE.AnimationMixer(model);
      const preferred =
        gltf.animations.find((c) => /idle|stand|breath|play|wait/i.test(c.name)) ??
        gltf.animations[0];
      mixer.clipAction(preferred).play();
      for (const clip of gltf.animations) animNames.push(clip.name || 'Animation');
    }

    this.group.add(wrapper);
    const newEntry: LoadedGLBSlot = {
      slot,
      wrapper,
      model,
      bones: rigInfo.bones,
      bindQuats: rigInfo.bindQuats,
      bindWorldQuats: rigInfo.bindWorldQuats,
      armRestTuckRad: rigInfo.armRestTuckRad,
      isSonkoRig: rigInfo.isSonkoRig,
      hipsRestY: rigInfo.hipsRestY,
      mixer,
      animRig,
      morphState,
      handStoneSocket,
      handStoneMesh,
      appearance: resolvedAppearance,
      customColors,
      baseRotY,
      modelHeight: targetH,
      walkBlend: 0,
      activeHairLod: 0,
      hairLodDistance: 0,
      lodTransitionCount: 0,
      currentHairTriangles: measureHairTriangles(model),
      fileName: fileNameHint,
      rawMaxSpan,
      scaledMaxSpan,
      meshCount,
    };
    this.applyHandStoneMeshToSlot(newEntry);
    this.slots.set(slot, newEntry);
    perfStore.recordCustomSlotLoad();

    return {
      animations: animNames,
      hasSkeleton,
    };
  }

  public updateCharacters(
    elapsed: number,
    dt: number,
    poses: Partial<Record<ChildStyle, CharacterPoseCommand>>,
    applyPreviewPose = false,
    camPos?: THREE.Vector3
  ) {
    for (const slotSpec of CHARACTER_SLOTS) {
      let cmd = poses[slotSpec.id];
      const entry = this.slots.get(slotSpec.id);
      const marker = this.floorMarkers.get(slotSpec.id);

      // Apply external viewport pose override when in title/diorama preview mode
      if (applyPreviewPose && this.previewPose !== 'idle' && slotSpec.id === 'kato' && cmd) {
        const pt = elapsed + slotSpec.phase;
        if (this.previewPose === 'hopping') {
          const hopP = (pt * 2.15) % 1;
          const jumpArc = Math.sin(hopP * Math.PI) * 0.16;
          cmd = {
            ...cmd,
            mode: 'HOP_LEFT_FOOT',
            emotion: 'happy',
            hopProgress: hopP,
            zLift: jumpArc,
            balanceSway: Math.sin(pt * 2.6) * 0.18,
          };
        } else if (this.previewPose === 'balancing') {
          cmd = {
            ...cmd,
            mode: 'HOP_LEFT_FOOT',
            emotion: 'surprised',
            hopProgress: 0,
            zLift: 0,
            balanceSway: Math.sin(pt * 3.1) * 0.85,
          };
        } else if (this.previewPose === 'landing') {
          const cycle = (pt * 0.8) % 1;
          const inHop = cycle < 0.36;
          const p = inHop ? cycle / 0.36 : 0;
          cmd = {
            ...cmd,
            mode: inHop ? 'HOP_TWO_FEET' : 'STAND_TWO_FEET',
            emotion: 'happy',
            hopProgress: p,
            zLift: inHop ? Math.sin(p * Math.PI) * 0.15 : 0,
            balanceSway: 0,
          };
        } else if (this.previewPose === 'bending') {
          cmd = {
            ...cmd,
            mode: 'BEND_PICKUP',
            emotion: 'focused',
            hopProgress: 0,
            zLift: 0,
            balanceSway: 0,
            stoneInHand: false,
          };
        } else if (this.previewPose === 'victory') {
          cmd = {
            ...cmd,
            mode: 'VICTORY_DANCE',
            emotion: 'cheer',
            hopProgress: 0,
            zLift: 0,
            balanceSway: 0,
            actionTimer: elapsed,
            stoneInHand: false,
          };
        }
      }

      // Apply external viewport speechState override when in title/diorama preview mode
      if (applyPreviewPose && this.previewSpeechState !== 'silent' && slotSpec.id === 'kato' && cmd) {
        const speechModeMap: Partial<Record<SpeechState, CharacterActionMode>> = {
          laughing: 'EMOTE_LAUGH',
          annoyed: 'EMOTE_ANNOYED',
          cheering: 'SIDELINE_CHEER',
          celebrating: 'SIDELINE_CHEER',
          throwing: 'THROW_FOLLOW',
          aiming: 'IDLE_AIM',
          wobbling: 'HOP_LEFT_FOOT',
          banter: 'SIDELINE_IDLE',
        };
        const speechEmoMap: Partial<Record<SpeechState, CharacterEmotion>> = {
          laughing: 'laugh',
          annoyed: 'annoyed',
          cheering: 'cheer',
          celebrating: 'cheer',
          throwing: 'focused',
          aiming: 'focused',
          wobbling: 'surprised',
          banter: 'happy',
        };
        cmd = {
          ...cmd,
          mode: this.previewPose === 'idle' ? (speechModeMap[this.previewSpeechState] ?? cmd.mode) : cmd.mode,
          emotion: speechEmoMap[this.previewSpeechState] ?? cmd.emotion,
          speechState: this.previewSpeechState,
          speechIntensity: Math.max(cmd.speechIntensity, 0.72),
        };
      }

      const shouldShow = slotSpec.id !== this.firstPersonHiddenSlot && cmd?.visible !== false;
      if (marker) {
        marker.visible = !entry && shouldShow;
        if (cmd && marker.visible) {
          const gy = this.groundHeightEvaluator(cmd.worldX, cmd.worldZ);
          marker.position.set(cmd.worldX, gy + 0.015, cmd.worldZ);
          marker.rotation.y = cmd.facingYaw;
        }
      }

      if (!entry) continue;
      entry.wrapper.visible = shouldShow;

      if (!entry.wrapper.visible) {
        // Hidden in first-person eye view or solo showcase: keep world root synced when cmd provided, skip morph/bone work
        if (cmd) {
          entry.wrapper.position.x = cmd.worldX;
          entry.wrapper.position.z = cmd.worldZ;
          entry.wrapper.position.y = this.groundHeightEvaluator(cmd.worldX, cmd.worldZ) + cmd.zLift;
          entry.wrapper.rotation.y = cmd.facingYaw;
          entry.handStoneSocket.visible = false;
        }
        continue;
      }

      const camDistSq = camPos ? entry.wrapper.position.distanceToSquared(camPos) : 0;
      const dist = camPos ? Math.sqrt(camDistSq) : 0;
      entry.hairLodDistance = dist;

      const curLod = entry.activeHairLod ?? 0;
      let targetLod = curLod;
      if (curLod === 0) {
        if (dist > 9.0) targetLod = 1;
      } else if (curLod === 1) {
        if (dist < 7.5) targetLod = 0;
        else if (dist > 21.0) targetLod = 2;
      } else {
        if (dist < 18.0) targetLod = 1;
      }

      if (targetLod !== curLod) {
        entry.activeHairLod = targetLod;
        entry.lodTransitionCount = (entry.lodTransitionCount ?? 0) + 1;
        if (entry.currentHairTriangles === undefined || entry.currentHairTriangles === 0) {
          entry.currentHairTriangles = measureHairTriangles(entry.model);
        }
      }

      const { bones, bindQuats, bindWorldQuats } = entry;
      const idleArmOutZ = entry.armRestTuckRad < -0.1 ? entry.armRestTuckRad : 0.025;
      const t = elapsed + slotSpec.phase;

      // Throttle distant (>30m) and calm sideline (>5.5m) skeletal/morph updates while keeping active players at full rate
      let animDt = dt;
      let runSkeletalAnim = true;
      const isCalmSideline =
        !cmd ||
        (cmd.mode === 'SIDELINE_IDLE' &&
          cmd.emotion === 'neutral' &&
          (cmd.speechIntensity ?? 0) <= 0.02 &&
          !cmd.eyesClosed);
      if (camPos && camDistSq > 30 * 30) {
        const accum = (entry.distantAnimAccum ?? 0) + dt;
        if (accum < 0.066) {
          entry.distantAnimAccum = accum;
          runSkeletalAnim = false;
        } else {
          entry.distantAnimAccum = 0;
          animDt = accum;
        }
      } else if (camPos && isCalmSideline && camDistSq > 5.5 * 5.5) {
        const accum = (entry.distantAnimAccum ?? 0) + dt;
        if (accum < 0.042) {
          entry.distantAnimAccum = accum;
          runSkeletalAnim = false;
        } else {
          entry.distantAnimAccum = 0;
          animDt = accum;
        }
      } else {
        entry.distantAnimAccum = 0;
      }

      if (entry.morphState && runSkeletalAnim && (!camPos || camDistSq <= 18 * 18)) {
        updateGLBMorphAndBreath(
          entry.morphState,
          elapsed,
          animDt,
          cmd?.emotion ?? 'neutral',
          cmd?.speechIntensity ?? 0,
          cmd?.eyesClosed ? 'blink' : 'auto',
          {
            skipEyeSaccades: Boolean(camPos && camDistSq > 9 * 9) || Boolean(cmd?.eyesClosed),
            restingSmile: entry.isSonkoRig ? 0.08 : 0,
          }
        );
      }

      if (!cmd) {
        entry.handStoneSocket.visible = slotSpec.id === 'kato';
        if (runSkeletalAnim) {
          if (entry.animRig) {
            stepCharacterAnimationRig(entry.animRig, 'idle', animDt, 0.25, 1.0);
          } else if (entry.mixer) {
            entry.mixer.update(animDt);
          } else {
            applyBoneOffset(bones.spine, bindQuats, Math.sin(t * 1.4) * 0.03, 0, 0, animDt, 8, bindWorldQuats);
            applyBoneOffset(bones.head, bindQuats, 0, Math.sin(t * 0.65) * 0.09, 0, animDt, 8, bindWorldQuats);
          }
        }
        continue;
      }

      // 1. World placement + hop elevation + ground contact + natural walking between sideline & baseline
      const dxMove = cmd.worldX - entry.wrapper.position.x;
      const dzMove = cmd.worldZ - entry.wrapper.position.z;
      const moveDist = Math.hypot(dxMove, dzMove);
      const isDirectWalk = cmd.mode === 'WALK_STRIDE';
      const isSidelineOrWalk =
        isDirectWalk ||
        cmd.mode === 'SIDELINE_IDLE' ||
        cmd.mode === 'VICTORY_DANCE' ||
        (cmd.mode === 'IDLE_AIM' && moveDist > 0.08);
      const isCurrentlyWalking = isDirectWalk || (isSidelineOrWalk && moveDist > 0.06);

      const posLambda = isDirectWalk
        ? 24
        : cmd.mode === 'VICTORY_DANCE'
          ? 5.6
          : isSidelineOrWalk
            ? 4.3
            : 18;
      entry.wrapper.position.x = THREE.MathUtils.damp(entry.wrapper.position.x, cmd.worldX, posLambda, dt);
      entry.wrapper.position.z = THREE.MathUtils.damp(entry.wrapper.position.z, cmd.worldZ, posLambda, dt);
      const walkStepBounce = isCurrentlyWalking
        ? Math.abs(Math.sin(t * (isDirectWalk ? 8.6 : 7.2))) *
          (isDirectWalk ? 0.032 : 0.028 * Math.min(1, moveDist * 2.2))
        : 0;
      const curPosX = entry.wrapper.position.x;
      const curPosZ = entry.wrapper.position.z;
      let gy = entry.lastGroundY;
      if (
        gy === undefined ||
        entry.lastGroundPlace !== this.activeWorldPlace ||
        Math.abs(curPosX - (entry.lastGroundX ?? 1e9)) > 0.015 ||
        Math.abs(curPosZ - (entry.lastGroundZ ?? 1e9)) > 0.015
      ) {
        gy = this.groundHeightEvaluator(curPosX, curPosZ);
        entry.lastGroundX = curPosX;
        entry.lastGroundZ = curPosZ;
        entry.lastGroundY = gy;
        entry.lastGroundPlace = this.activeWorldPlace;
      }
      entry.wrapper.position.y = gy + cmd.zLift + walkStepBounce;

      entry.walkBlend = THREE.MathUtils.damp(
        entry.walkBlend,
        isDirectWalk ? 1 : isCurrentlyWalking ? Math.min(1, moveDist * 2.4) : 0,
        isDirectWalk ? 14 : 10,
        dt
      );

      // Face walking direction directly during player walk mode, or towards target yaw on sideline
      const desiredYaw = isDirectWalk
        ? cmd.facingYaw
        : isCurrentlyWalking && moveDist > 0.16
          ? Math.atan2(dxMove, dzMove)
          : cmd.facingYaw;
      let diffYaw = desiredYaw - entry.wrapper.rotation.y;
      while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
      while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
      entry.wrapper.rotation.y +=
        diffYaw * (1 - Math.exp(-(isDirectWalk ? 14 : isCurrentlyWalking ? 9 : 14) * dt));

      if (cmd.mode !== 'VICTORY_DANCE' && Math.abs(entry.model.rotation.y) > 0.001) {
        entry.model.rotation.y = THREE.MathUtils.damp(entry.model.rotation.y, 0, 12, dt);
      }

      entry.handStoneSocket.visible = cmd.stoneInHand;

      if (!runSkeletalAnim) {
        continue;
      }

      const hasBones = Boolean(bones.spine || bones.upperArmR || bones.thighL);
      if (!hasBones) {
        entry.mixer?.update(animDt);
        continue;
      }

      // Smooth hip vertical position damping (used by procedural emote/throw/straddle overrides)
      const setHipsOffset = (dropFrac: number) => {
        if (!bones.hips) return;
        const targetY = entry.hipsRestY * (1 - dropFrac);
        bones.hips.position.y = THREE.MathUtils.damp(bones.hips.position.y, targetY, 16, dt);
      };

      const spState = cmd.speechState ?? 'silent';
      const talkBob =
        cmd.speechIntensity > 0.05 || spState !== 'silent'
          ? Math.sin(t * 11) * (spState === 'laughing' ? 0.08 : 0.045) * Math.max(cmd.speechIntensity, 0.4)
          : 0;

      // Determine if current state is driven natively by the THREE.AnimationMixer loop
      const isWalkActive = cmd.mode === 'WALK_STRIDE' || entry.walkBlend > 0.16;
      const isHopFootActive = cmd.mode === 'HOP_LEFT_FOOT' || cmd.mode === 'HOP_RIGHT_FOOT';
      const isBendActive = cmd.mode === 'BEND_PICKUP';
      const isIdleMixerActive =
        !isWalkActive &&
        (cmd.mode === 'SIDELINE_IDLE' ||
          (cmd.mode === 'IDLE_AIM' && cmd.aimPower <= 0.06 && !cmd.isClaimPose));

      if (entry.animRig && (isWalkActive || isHopFootActive || isBendActive || isIdleMixerActive)) {
        let clipName: LocomotionClipName = 'idle';
        let fade = 0.18;
        let speed = 1.0;
        let syncHop: number | undefined;

        if (isWalkActive) {
          clipName = 'walk';
          fade = 0.14;
          speed = isDirectWalk ? 1.15 : 0.92;
        } else if (isBendActive) {
          clipName = 'bend';
          fade = 0.15;
          speed = 1.0;
        } else if (isHopFootActive) {
          clipName = cmd.mode === 'HOP_RIGHT_FOOT' ? 'hop_right' : 'hop';
          fade = 0.12;
          speed = 1.05;
          if (cmd.zLift > 0.015 && cmd.hopProgress > 0.01) {
            syncHop = THREE.MathUtils.clamp(cmd.hopProgress, 0, 1);
          }
        } else {
          clipName = 'idle';
          fade = 0.24;
          speed = 1.0;
        }

        stepCharacterAnimationRig(entry.animRig, clipName, animDt, fade, speed, syncHop);

        // Layer subtle live crosswind balance sway & talk nod smoothly over AnimationMixer pose
        if (isHopFootActive && Math.abs(cmd.balanceSway) > 0.02) {
          const sway = THREE.MathUtils.clamp(cmd.balanceSway, -1, 1);
          applyBoneOffset(bones.spine, bindQuats, 0.12, 0, sway * 0.24, animDt, 16, bindWorldQuats);
          applyBoneOffset(bones.upperArmL, bindQuats, -0.14, 0, 0.68 + sway * 0.36, animDt, 16, bindWorldQuats);
          applyBoneOffset(bones.upperArmR, bindQuats, -0.14, 0, -0.68 + sway * 0.36, animDt, 16, bindWorldQuats);
        }
        if (Math.abs(talkBob) > 0.005) {
          applyBoneOffset(bones.head, bindQuats, talkBob, 0, 0, animDt, 14, bindWorldQuats);
        }
        continue;
      }

      if (cmd.mode === 'IDLE_AIM') {
        const crouch = 0.035 + cmd.aimPower * 0.06;
        setHipsOffset(crouch);
        const windUp = cmd.aimPower * 0.72;
        const headTwist = cmd.isClaimPose ? 0.58 : 0;

        applyBoneOffset(bones.spine, bindQuats, 0.14 + windUp * 0.14, cmd.aimAngleOffset * 0.3, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.08, -windUp * 0.28, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, -0.08 + talkBob, headTwist, 0, dt, 14, bindWorldQuats);

        // Right arm draws back cleanly as throw power charges
        applyBoneOffset(bones.upperArmR, bindQuats, 0.35 + windUp * 0.92, 0, -0.22, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.48 - windUp * 0.25, 0, 0, dt, 16, bindWorldQuats);

        // Left arm relaxes forward for balance
        applyBoneOffset(bones.upperArmL, bindQuats, -0.22, 0, 0.18, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.35, 0, 0, dt, 14, bindWorldQuats);

        // Athletic knee bend ready to hop
        applyBoneOffset(bones.thighL, bindQuats, -0.22 - windUp * 0.12, 0, 0.04, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.42 + windUp * 0.22, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.18, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.15 - windUp * 0.1, 0, -0.04, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.3 + windUp * 0.2, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.14, 0, 0, dt, 14, bindWorldQuats);
      } else if (cmd.mode === 'THROW_FOLLOW') {
        setHipsOffset(0.02);
        applyBoneOffset(bones.spine, bindQuats, 0.2, 0.16, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.1, 0.2, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, -0.06, 0, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, -1.18, 0, -0.14, dt, 20, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.22, 0, 0, dt, 20, bindWorldQuats);
        applyBoneOffset(bones.upperArmL, bindQuats, 0.24, 0, 0.24, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.25, 0, 0, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.18, 0, 0.03, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.32, 0, 0, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.14, 0, 0, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, 0.06, 0, -0.03, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.12, 0, 0, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.08, 0, 0, dt, 16, bindWorldQuats);
      } else if (cmd.mode === 'HOP_TWO_FEET' || cmd.mode === 'STAND_TWO_FEET') {
        // Split / double-square straddle stance: both legs spread wide & land with bent knees!
        const isAirborne = cmd.mode === 'HOP_TWO_FEET' && cmd.zLift > 0.015;
        const p = THREE.MathUtils.clamp(cmd.hopProgress, 0, 1);
        const airArc = isAirborne ? Math.sin(p * Math.PI) : 0;
        const straddleAngle = isAirborne ? 0.26 + airArc * 0.1 : 0.30;
        const kneeFlex = isAirborne ? 0.42 + airArc * 0.34 : 0.48;
        const thighFlex = isAirborne ? -0.22 - airArc * 0.18 : -0.25;

        setHipsOffset(isAirborne ? 0.06 + airArc * 0.04 : 0.085);

        applyBoneOffset(bones.spine, bindQuats, 0.1 + airArc * 0.06, 0, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.05, 0, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, 0.04 + talkBob, 0, 0, dt, 18, bindWorldQuats);

        // Balanced symmetric arm spread on split squares
        applyBoneOffset(bones.upperArmL, bindQuats, -0.06, 0, 0.42 + airArc * 0.25, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.38, 0, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, -0.06, 0, -0.42 - airArc * 0.25, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.38, 0, 0, dt, 18, bindWorldQuats);

        // Both legs abducted symmetrically into split landing
        applyBoneOffset(bones.thighL, bindQuats, thighFlex, 0, straddleAngle, dt, 22, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, kneeFlex, 0, -straddleAngle * 0.38, dt, 22, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -kneeFlex * 0.46, 0, -straddleAngle * 0.45, dt, 22, bindWorldQuats);

        applyBoneOffset(bones.thighR, bindQuats, thighFlex, 0, -straddleAngle, dt, 22, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, kneeFlex, 0, straddleAngle * 0.38, dt, 22, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -kneeFlex * 0.46, 0, straddleAngle * 0.45, dt, 22, bindWorldQuats);
      } else if (cmd.mode === 'EMOTE_LAUGH') {
        const chuckle = Math.sin(t * 14);
        const hopBounce = Math.abs(Math.sin(t * 6.5)) * 0.05;
        entry.wrapper.position.y = gy + hopBounce;
        setHipsOffset(0.03);
        applyBoneOffset(bones.spine, bindQuats, -0.08 + chuckle * 0.05, Math.sin(t * 3.5) * 0.08, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, -0.06 + chuckle * 0.06, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, -0.16 + chuckle * 0.09, Math.sin(t * 4.2) * 0.14, 0, dt, 14, bindWorldQuats);
        // Right hand holds belly laughing, left arm waves playfully
        applyBoneOffset(bones.upperArmR, bindQuats, -0.35, 0, 0.25, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -1.15, 0, -0.35, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.upperArmL, bindQuats, -0.45 + chuckle * 0.15, 0, 0.28, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.75, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.1, 0, 0.06, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.2, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.1, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.1, 0, -0.06, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.2, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.1, 0, 0, dt, 12, bindWorldQuats);
      } else if (cmd.mode === 'EMOTE_ANNOYED') {
        const headShake = Math.sin(t * 8.5) * 0.2;
        setHipsOffset(0.02);
        applyBoneOffset(bones.spine, bindQuats, 0.05, 0, Math.sin(t * 2.4) * 0.04, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.04, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, 0.1, headShake, 0.04, dt, 14, bindWorldQuats);
        // Hands on hips / frustrated exasperation gesture
        applyBoneOffset(bones.upperArmL, bindQuats, 0.08, 0, 0.26, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.95, 0, -0.95, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, -0.55 + Math.sin(t * 7) * 0.18, 0, -0.28, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.75, 0, 0.35, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.06, 0, 0.08, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.14, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.08, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.04, 0, -0.08, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.1, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.06, 0, 0, dt, 12, bindWorldQuats);
      } else if (cmd.mode === 'VICTORY_DANCE') {
        // 3-part joyful courtyard victory dance sequence (5.4s seamless loop):
        // 1) Hands-up celebration bounce & step groove -> 2) Afro-beat shoulder/hip shimmy -> 3) 360 spin + star-jump
        const cycleDur = 5.4;
        const danceTime = cmd.actionTimer;
        const phaseT = ((danceTime % cycleDur) + cycleDur) % cycleDur;
        const circDist = (center: number) => {
          const d = Math.abs(phaseT - center);
          return Math.min(d, cycleDur - d);
        };
        const falloff = (d: number) => {
          const s = THREE.MathUtils.clamp(1 - d / 1.35, 0, 1);
          return s * s * (3 - 2 * s);
        };
        const rawW1 = falloff(circDist(0.9));
        const rawW2 = falloff(circDist(2.7));
        const rawW3 = falloff(circDist(4.5));
        const wSum = Math.max(0.001, rawW1 + rawW2 + rawW3);
        const w1 = rawW1 / wSum;
        const w2 = rawW2 / wSum;
        const w3 = rawW3 / wSum;

        const beat = danceTime * 7.2;
        const halfBeat = danceTime * 3.6;

        // Smooth 360-degree celebratory spin (3.6s..4.55s) followed by star-jump leap (4.45s..5.05s)
        const spinFrac = THREE.MathUtils.clamp((phaseT - 3.6) / 0.95, 0, 1);
        const spinEase = spinFrac * spinFrac * (3 - 2 * spinFrac);
        entry.model.rotation.y = phaseT >= 3.6 && phaseT <= 5.25 ? spinEase * Math.PI * 2 : 0;

        const jumpFrac = THREE.MathUtils.clamp((phaseT - 4.45) / 0.62, 0, 1);
        const starArc = phaseT >= 4.45 && phaseT <= 5.07 ? Math.sin(jumpFrac * Math.PI) * 0.17 : 0;
        const hopBounce = Math.abs(Math.sin(beat)) * (0.085 * w1 + 0.032 * w2);
        entry.wrapper.position.y = gy + cmd.zLift + hopBounce + starArc + walkStepBounce;

        setHipsOffset(0.045 + Math.abs(Math.sin(beat)) * 0.025 * (w1 + w2));

        // Spine & chest groove + celebratory nod
        const swayZ = Math.sin(halfBeat) * (0.09 * w1 + 0.16 * w2);
        const chestTwist = -Math.sin(halfBeat) * (0.1 * w1 + 0.2 * w2);
        applyBoneOffset(bones.spine, bindQuats, -0.05 + Math.cos(beat) * 0.06, chestTwist * 0.45, swayZ, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, -0.04 + Math.sin(beat) * 0.05, chestTwist, -swayZ * 0.45, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, -0.1 + Math.sin(beat) * 0.07 + talkBob, Math.sin(halfBeat) * 0.15, -swayZ * 0.3, dt, 16, bindWorldQuats);

        // Blended arm choreography across moves 1, 2, 3
        const armL_X =
          w1 * (-1.62 + Math.sin(beat) * 0.24) +
          w2 * (-0.58 + Math.sin(halfBeat) * 0.48) +
          w3 * (-1.45 - starArc * 1.4);
        const armR_X =
          w1 * (-1.62 + Math.cos(beat) * 0.24) +
          w2 * (-0.58 - Math.sin(halfBeat) * 0.48) +
          w3 * (-1.45 - starArc * 1.4);
        const armFlare = w1 * 0.52 + w2 * 0.36 + w3 * (0.68 + starArc * 1.5);
        const foreL_X = w1 * (-0.28 - Math.cos(beat) * 0.2) + w2 * (-0.98 + Math.sin(beat) * 0.26) + w3 * -0.16;
        const foreR_X = w1 * (-0.28 - Math.sin(beat) * 0.2) + w2 * (-0.98 - Math.sin(beat) * 0.26) + w3 * -0.16;

        applyBoneOffset(bones.upperArmL, bindQuats, armL_X, 0, armFlare, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, foreL_X, 0, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, armR_X, 0, -armFlare, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, foreR_X, 0, 0, dt, 18, bindWorldQuats);

        // Alternating step-knee groove + star-jump straddle
        const stepL = Math.max(0, Math.sin(halfBeat)) * (w1 * 0.85 + w2 * 1.0);
        const stepR = Math.max(0, -Math.sin(halfBeat)) * (w1 * 0.85 + w2 * 1.0);
        const starStraddle = w3 * (starArc > 0.02 ? 0.34 * (starArc / 0.17) : 0.08);
        const kneeBase = 0.22;

        applyBoneOffset(bones.thighL, bindQuats, -0.14 - stepL * 0.36 - starArc * 0.4, 0, 0.05 + starStraddle, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, kneeBase + stepL * 0.65 + w3 * 0.18, 0, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.1 - stepL * 0.24, 0, 0, dt, 18, bindWorldQuats);

        applyBoneOffset(bones.thighR, bindQuats, -0.14 - stepR * 0.36 - starArc * 0.4, 0, -0.05 - starStraddle, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, kneeBase + stepR * 0.65 + w3 * 0.18, 0, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.1 - stepR * 0.24, 0, 0, dt, 18, bindWorldQuats);
      } else if (cmd.mode === 'SIDELINE_CHEER') {
        const jump = Math.abs(Math.sin(t * 7.2));
        entry.wrapper.position.y = gy + jump * 0.12;
        setHipsOffset(0.02);
        applyBoneOffset(bones.spine, bindQuats, -0.06, Math.sin(t * 4.5) * 0.08, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, -0.04, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, -0.12 + talkBob, Math.sin(t * 3.1) * 0.12, 0, dt, 14, bindWorldQuats);
        // Arms lifted high in celebration
        applyBoneOffset(bones.upperArmL, bindQuats, -1.65 + Math.sin(t * 8.5) * 0.22, 0, 0.55, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.25, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, -1.65 + Math.cos(t * 8.5) * 0.22, 0, -0.55, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.25, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.12, 0, 0.04, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.24, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.12, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.12, 0, -0.04, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.24, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.12, 0, 0, dt, 14, bindWorldQuats);
      } else if (cmd.mode === 'EYES_CLOSED_STEP') {
        // Cautious spatial-memory stance: hands slightly forward, calm upright spine, poised knees
        const sway = Math.sin(t * 2.1) * 0.045;
        setHipsOffset(0.035);
        applyBoneOffset(bones.spine, bindQuats, 0.08, 0, sway, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.05, 0, -sway * 0.5, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, 0.06 + talkBob, Math.sin(t * 1.1) * 0.08, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.upperArmL, bindQuats, -0.52, 0, 0.34, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.68, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, -0.52, 0, -0.34, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.68, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.16, 0, 0.08, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.32, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.16, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.16, 0, -0.08, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.32, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.16, 0, 0, dt, 12, bindWorldQuats);
      } else if (cmd.mode === 'PEEK_OBSERVE') {
        // Temporary look-around posture during permitted OPEN / MY HOUSE / verification peek
        const scanYaw = Math.sin(t * 2.2) * 0.36;
        setHipsOffset(0.05);
        applyBoneOffset(bones.spine, bindQuats, 0.22, scanYaw * 0.35, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.12, scanYaw * 0.45, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, -0.12 + talkBob, scanYaw, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.upperArmL, bindQuats, 0.05, 0, 0.25, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.82, 0, -0.65, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, 0.05, 0, -0.25, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.82, 0, 0.65, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.18, 0, 0.12, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.36, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.18, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.18, 0, -0.12, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.36, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.18, 0, 0, dt, 12, bindWorldQuats);
      } else if (cmd.mode === 'BACKWARD_THROW') {
        // Over-the-shoulder backward house-building toss follow-through
        const tossPower = THREE.MathUtils.clamp(cmd.aimPower, 0.1, 1.2);
        setHipsOffset(0.04);
        applyBoneOffset(bones.spine, bindQuats, -0.18 - tossPower * 0.14, 0.22, 0, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, -0.12, 0.28, 0, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, -0.1 + talkBob, 0.55, 0, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, -2.05, 0, -0.25, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.32, 0, 0, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.upperArmL, bindQuats, -0.32, 0, 0.28, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.45, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.16, 0, 0.08, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.32, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.14, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, 0.08, 0, -0.08, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.18, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.1, 0, 0, dt, 14, bindWorldQuats);
      } else if (cmd.mode === 'HOUSE_MARK') {
        // Crouched chalk-drawing stroke across the earth to mark a newly conquered house
        const stroke = Math.sin(t * 9.5) * 0.28;
        setHipsOffset(0.22);
        applyBoneOffset(bones.spine, bindQuats, 0.52, stroke * 0.2, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.28, stroke * 0.3, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, 0.22 + talkBob, stroke * 0.25, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, -0.82, stroke * 0.65, -0.15, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.32, 0, 0, dt, 16, bindWorldQuats);
        applyBoneOffset(bones.upperArmL, bindQuats, -0.45, 0, 0.26, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.65, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.78, 0, 0.14, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 1.25, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.45, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.72, 0, -0.14, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 1.18, 0, 0, dt, 14, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.42, 0, 0, dt, 14, bindWorldQuats);
      } else if (cmd.mode === 'SIDELINE_CLAP') {
        // Warm spectator applause watching the active player
        const clap = Math.sin(t * 11.5);
        setHipsOffset(0.015);
        applyBoneOffset(bones.spine, bindQuats, -0.02, Math.sin(t * 2.5) * 0.06, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, -0.04 + talkBob, Math.sin(t * 2.0) * 0.08, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.upperArmL, bindQuats, -0.92, -0.25 + clap * 0.16, 0.15, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.68, 0, -0.42 + clap * 0.18, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, -0.92, 0.25 - clap * 0.16, -0.15, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.68, 0, 0.42 - clap * 0.18, dt, 18, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.08, 0, 0.04, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.16, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.08, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.06, 0, -0.04, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.14, 0, 0, dt, 12, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.08, 0, 0, dt, 12, bindWorldQuats);
      } else if (cmd.mode === 'DEFEAT_SLUMP') {
        // Gentle respectful bowed-shoulder reaction for defeat or withdrawal
        setHipsOffset(0.03);
        applyBoneOffset(bones.spine, bindQuats, 0.18, 0, Math.sin(t * 1.1) * 0.025, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.12, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, 0.24, Math.sin(t * 0.8) * 0.08, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.upperArmL, bindQuats, 0.12, 0, idleArmOutZ + 0.04, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.3, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, 0.12, 0, -idleArmOutZ - 0.04, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.3, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.08, 0, 0.05, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.16, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.08, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, -0.08, 0, -0.05, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.16, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.08, 0, 0, dt, 10, bindWorldQuats);
      } else {
        // SIDELINE_IDLE: relaxed natural stance, weight shift, animated talking gestures when speaking
        const sway = Math.sin(t * 0.95);
        const talkGesture = cmd.speechIntensity > 0.05 ? Math.sin(t * 6.5) * 0.22 * cmd.speechIntensity : 0;
        setHipsOffset(0.015);
        applyBoneOffset(bones.spine, bindQuats, 0.03, 0, sway * 0.035, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.chest, bindQuats, 0.02, 0, -sway * 0.025, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.head, bindQuats, 0.02 + talkBob, Math.sin(t * 0.55) * 0.14, 0, dt, 10, bindWorldQuats);
        // Relax arms naturally down alongside torso with slight outward clearance
        applyBoneOffset(bones.upperArmL, bindQuats, 0.05 - talkGesture * 0.6, 0, idleArmOutZ, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.foreArmL, bindQuats, -0.34 - Math.sin(t * 1.1) * 0.06 - talkGesture, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.upperArmR, bindQuats, 0.04 - talkGesture, 0, -idleArmOutZ, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.foreArmR, bindQuats, -0.3 + Math.sin(t * 1.1) * 0.06 - talkGesture * 1.2, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.thighL, bindQuats, -0.05, 0, 0.03, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.shinL, bindQuats, 0.1, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.footL, bindQuats, -0.05, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.thighR, bindQuats, 0.02, 0, -0.03, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.shinR, bindQuats, 0.06, 0, 0, dt, 10, bindWorldQuats);
        applyBoneOffset(bones.footR, bindQuats, -0.04, 0, 0, dt, 10, bindWorldQuats);
      }
    }
  }

  public dispose() {
    this.disposed = true;
    for (const slot of Array.from(this.slots.keys())) {
      this.clearSlot(slot, false);
    }
    this.clearCustomHandStoneTemplate();
  }

  public getHairLodStats() {
    const stats: Array<{ slot: string; activeLod: number; distance: number; hairTriangles: number; transitionCount: number }> = [];
    for (const [slot, entry] of this.slots.entries()) {
      stats.push({
        slot,
        activeLod: entry.activeHairLod ?? 0,
        distance: +(entry.hairLodDistance ?? 0).toFixed(1),
        hairTriangles: entry.currentHairTriangles ?? 0,
        transitionCount: entry.lodTransitionCount ?? 0,
      });
    }
    return stats;
  }

  public getTotalHairTriangles(): number {
    let total = 0;
    for (const entry of this.slots.values()) {
      total += entry.currentHairTriangles ?? 0;
    }
    return total;
  }

  public getCustomSlotDiagnostics() {
    const out: Array<{
      slot: ModelSlotId;
      fileName: string;
      rawMaxSpan: number;
      scaledMaxSpan: number;
      meshCount: number;
      visible: boolean;
    }> = [];
    for (const [slot, entry] of this.slots.entries()) {
      if (entry.isBuiltIn) continue;
      out.push({
        slot,
        fileName: entry.fileName ?? '(custom)',
        rawMaxSpan: +(entry.rawMaxSpan ?? 0).toFixed(2),
        scaledMaxSpan: +(entry.scaledMaxSpan ?? 0).toFixed(2),
        meshCount: entry.meshCount ?? 0,
        visible: entry.wrapper.visible,
      });
    }
    return out;
  }
}


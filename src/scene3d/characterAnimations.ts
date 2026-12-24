import * as THREE from 'three';

export type LocomotionClipName = 'idle' | 'walk' | 'hop' | 'hop_right' | 'bend';

export interface MappedRigBones {
  hips?: THREE.Bone;
  spine?: THREE.Bone;
  chest?: THREE.Bone;
  neck?: THREE.Bone;
  head?: THREE.Bone;
  shoulderL?: THREE.Bone;
  upperArmL?: THREE.Bone;
  foreArmL?: THREE.Bone;
  handL?: THREE.Bone;
  shoulderR?: THREE.Bone;
  upperArmR?: THREE.Bone;
  foreArmR?: THREE.Bone;
  handR?: THREE.Bone;
  thighL?: THREE.Bone;
  shinL?: THREE.Bone;
  footL?: THREE.Bone;
  thighR?: THREE.Bone;
  shinR?: THREE.Bone;
  footR?: THREE.Bone;
}

export interface CharacterAnimationRig {
  mixer: THREE.AnimationMixer;
  actions: Record<LocomotionClipName, THREE.AnimationAction>;
  activeClip: LocomotionClipName;
  clips: THREE.AnimationClip[];
  externalAction?: THREE.AnimationAction;
}

const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _qDelta = new THREE.Quaternion();
const _qOut = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _qWorldInv = new THREE.Quaternion();

function makeQuatTrack(
  bone: THREE.Bone | undefined,
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  times: number[],
  eulers: Array<[number, number, number]>,
  bindWorldQuats?: Map<THREE.Bone, THREE.Quaternion>
): THREE.QuaternionKeyframeTrack | null {
  if (!bone || !bone.name) return null;
  const bind = bindQuats.get(bone);
  if (!bind) return null;
  const wBind = bindWorldQuats?.get(bone);

  const values = new Float32Array(times.length * 4);
  for (let i = 0; i < times.length; i++) {
    const [rx, ry, rz] = eulers[i];
    _euler.set(rx, ry, rz, 'XYZ');
    _qDelta.setFromEuler(_euler);
    if (wBind) {
      // Conjugate character-space Y-up rotation into bone-local space:
      // Q_local = B_bind * (W_bind^-1 * Q_char * W_bind)
      _qWorld.copy(wBind).invert();
      _qWorldInv.copy(_qWorld).multiply(_qDelta).multiply(wBind);
      _qOut.copy(bind).multiply(_qWorldInv);
    } else {
      _qOut.copy(bind).multiply(_qDelta);
    }
    values[i * 4] = _qOut.x;
    values[i * 4 + 1] = _qOut.y;
    values[i * 4 + 2] = _qOut.z;
    values[i * 4 + 3] = _qOut.w;
  }

  const track = new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values);
  track.setInterpolation(THREE.InterpolateLinear);
  return track;
}

function makeHipsPosTrack(
  hips: THREE.Bone | undefined,
  hipsRestY: number,
  times: number[],
  dropFracs: number[],
  xSways?: number[],
  zOffsets?: number[]
): THREE.VectorKeyframeTrack | null {
  if (!hips || !hips.name) return null;
  const baseX = hips.position.x;
  const baseZ = hips.position.z;
  const values = new Float32Array(times.length * 3);
  for (let i = 0; i < times.length; i++) {
    values[i * 3] = baseX + (xSways?.[i] ?? 0);
    values[i * 3 + 1] = hipsRestY * (1 - dropFracs[i]);
    values[i * 3 + 2] = baseZ + (zOffsets?.[i] ?? 0);
  }
  const track = new THREE.VectorKeyframeTrack(`${hips.name}.position`, times, values);
  track.setInterpolation(THREE.InterpolateSmooth);
  return track;
}

function collectTracks(list: Array<THREE.KeyframeTrack | null>): THREE.KeyframeTrack[] {
  return list.filter((t): t is THREE.KeyframeTrack => t !== null);
}

/**
 * Generates seamless Three.js AnimationClips for idle, walk, single-foot hop (left & right),
 * and bending (Ejjinja stone pickup/placement) keyed relative to any rig's bind pose.
 */
export function buildCharacterAnimationClips(
  bones: MappedRigBones,
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  hipsRestY: number,
  bindWorldQuats?: Map<THREE.Bone, THREE.Quaternion>,
  armRestTuckRad = 0
): THREE.AnimationClip[] {
  // Neutral clearance for already-relaxed SONKO_Rig_v1 (~13 deg arms) vs extra tuck for T-pose uploads
  const armRestZ = armRestTuckRad < -0.1 ? armRestTuckRad : 0.025;
  const qTrack = (
    bone: THREE.Bone | undefined,
    bq: Map<THREE.Bone, THREE.Quaternion>,
    times: number[],
    eulers: Array<[number, number, number]>
  ): THREE.QuaternionKeyframeTrack | null =>
    makeQuatTrack(bone, bq, times, eulers, bindWorldQuats);

  // 1. IDLE CLIP (3.2s seamless breathing, subtle weight shift, curious glance)
  const idleTimes = [0, 0.8, 1.6, 2.4, 3.2];
  const idleClip = new THREE.AnimationClip(
    'idle',
    3.2,
    collectTracks([
      makeHipsPosTrack(bones.hips, hipsRestY, idleTimes, [0.015, 0.022, 0.015, 0.02, 0.015], [0, 0.004, 0, -0.004, 0]),
      qTrack(bones.spine, bindQuats, idleTimes, [
        [0.02, 0, 0],
        [0.045, 0.02, 0.015],
        [0.025, 0, 0],
        [0.045, -0.02, -0.015],
        [0.02, 0, 0],
      ]),
      qTrack(bones.chest, bindQuats, idleTimes, [
        [0.01, 0, 0],
        [-0.02, 0.02, 0],
        [0.01, 0, 0],
        [-0.02, -0.02, 0],
        [0.01, 0, 0],
      ]),
      qTrack(bones.head, bindQuats, idleTimes, [
        [-0.02, 0.02, 0],
        [-0.04, 0.09, 0.02],
        [-0.02, 0.0, 0],
        [-0.03, -0.08, -0.02],
        [-0.02, 0.02, 0],
      ]),
      qTrack(bones.upperArmL, bindQuats, idleTimes, [
        [0.04, 0, armRestZ],
        [0.08, 0, armRestZ + 0.015],
        [0.04, 0, armRestZ],
        [0.01, 0, armRestZ - 0.01],
        [0.04, 0, armRestZ],
      ]),
      qTrack(bones.foreArmL, bindQuats, idleTimes, [
        [-0.22, 0, 0],
        [-0.28, 0, 0],
        [-0.22, 0, 0],
        [-0.26, 0, 0],
        [-0.22, 0, 0],
      ]),
      qTrack(bones.upperArmR, bindQuats, idleTimes, [
        [0.04, 0, -armRestZ],
        [0.01, 0, -armRestZ + 0.01],
        [0.04, 0, -armRestZ],
        [0.08, 0, -armRestZ - 0.015],
        [0.04, 0, -armRestZ],
      ]),
      qTrack(bones.foreArmR, bindQuats, idleTimes, [
        [-0.22, 0, 0],
        [-0.26, 0, 0],
        [-0.22, 0, 0],
        [-0.28, 0, 0],
        [-0.22, 0, 0],
      ]),
      qTrack(bones.thighL, bindQuats, idleTimes, [
        [-0.04, 0, 0.03],
        [-0.06, 0, 0.04],
        [-0.04, 0, 0.03],
        [-0.03, 0, 0.03],
        [-0.04, 0, 0.03],
      ]),
      qTrack(bones.shinL, bindQuats, idleTimes, [
        [0.09, 0, 0],
        [0.12, 0, 0],
        [0.09, 0, 0],
        [0.07, 0, 0],
        [0.09, 0, 0],
      ]),
      qTrack(bones.footL, bindQuats, idleTimes, [
        [-0.05, 0, 0],
        [-0.06, 0, 0],
        [-0.05, 0, 0],
        [-0.04, 0, 0],
        [-0.05, 0, 0],
      ]),
      qTrack(bones.thighR, bindQuats, idleTimes, [
        [-0.03, 0, -0.03],
        [-0.02, 0, -0.03],
        [-0.03, 0, -0.03],
        [-0.06, 0, -0.04],
        [-0.03, 0, -0.03],
      ]),
      qTrack(bones.shinR, bindQuats, idleTimes, [
        [0.08, 0, 0],
        [0.06, 0, 0],
        [0.08, 0, 0],
        [0.12, 0, 0],
        [0.08, 0, 0],
      ]),
      qTrack(bones.footR, bindQuats, idleTimes, [
        [-0.05, 0, 0],
        [-0.04, 0, 0],
        [-0.05, 0, 0],
        [-0.06, 0, 0],
        [-0.05, 0, 0],
      ]),
    ])
  );

  // 2. WALK CLIP (0.92s athletic child stride with opposite-arm swing & heel-toe ankle roll)
  const walkTimes = [0, 0.23, 0.46, 0.69, 0.92];
  const walkClip = new THREE.AnimationClip(
    'walk',
    0.92,
    collectTracks([
      makeHipsPosTrack(bones.hips, hipsRestY, walkTimes, [0.038, 0.008, 0.038, 0.008, 0.038], [0.006, 0, -0.006, 0, 0.006]),
      qTrack(bones.spine, bindQuats, walkTimes, [
        [0.07, 0.05, 0.02],
        [0.05, 0, 0],
        [0.07, -0.05, -0.02],
        [0.05, 0, 0],
        [0.07, 0.05, 0.02],
      ]),
      qTrack(bones.chest, bindQuats, walkTimes, [
        [0.03, -0.08, -0.02],
        [0.02, 0, 0],
        [0.03, 0.08, 0.02],
        [0.02, 0, 0],
        [0.03, -0.08, -0.02],
      ]),
      qTrack(bones.head, bindQuats, walkTimes, [
        [-0.03, 0.03, 0],
        [-0.02, 0, 0],
        [-0.03, -0.03, 0],
        [-0.02, 0, 0],
        [-0.03, 0.03, 0],
      ]),
      qTrack(bones.upperArmL, bindQuats, walkTimes, [
        [-0.42, 0, armRestZ + 0.02],
        [0.02, 0, armRestZ + 0.01],
        [0.42, 0, armRestZ + 0.03],
        [0.02, 0, armRestZ + 0.01],
        [-0.42, 0, armRestZ + 0.02],
      ]),
      qTrack(bones.foreArmL, bindQuats, walkTimes, [
        [-0.24, 0, 0],
        [-0.36, 0, 0],
        [-0.52, 0, 0],
        [-0.34, 0, 0],
        [-0.24, 0, 0],
      ]),
      qTrack(bones.upperArmR, bindQuats, walkTimes, [
        [0.42, 0, -armRestZ - 0.03],
        [0.02, 0, -armRestZ - 0.01],
        [-0.42, 0, -armRestZ - 0.02],
        [0.02, 0, -armRestZ - 0.01],
        [0.42, 0, -armRestZ - 0.03],
      ]),
      qTrack(bones.foreArmR, bindQuats, walkTimes, [
        [-0.52, 0, 0],
        [-0.34, 0, 0],
        [-0.24, 0, 0],
        [-0.36, 0, 0],
        [-0.52, 0, 0],
      ]),
      qTrack(bones.thighL, bindQuats, walkTimes, [
        [0.36, 0, 0.03],
        [-0.04, 0, 0.03],
        [-0.46, 0, 0.03],
        [-0.18, 0, 0.03],
        [0.36, 0, 0.03],
      ]),
      qTrack(bones.shinL, bindQuats, walkTimes, [
        [0.24, 0, 0],
        [0.14, 0, 0],
        [0.22, 0, 0],
        [0.74, 0, 0],
        [0.24, 0, 0],
      ]),
      qTrack(bones.footL, bindQuats, walkTimes, [
        [0.14, 0, 0],
        [-0.06, 0, 0],
        [-0.14, 0, 0],
        [-0.18, 0, 0],
        [0.14, 0, 0],
      ]),
      qTrack(bones.thighR, bindQuats, walkTimes, [
        [-0.46, 0, -0.03],
        [-0.18, 0, -0.03],
        [0.36, 0, -0.03],
        [-0.04, 0, -0.03],
        [-0.46, 0, -0.03],
      ]),
      qTrack(bones.shinR, bindQuats, walkTimes, [
        [0.22, 0, 0],
        [0.74, 0, 0],
        [0.24, 0, 0],
        [0.14, 0, 0],
        [0.22, 0, 0],
      ]),
      qTrack(bones.footR, bindQuats, walkTimes, [
        [-0.14, 0, 0],
        [-0.18, 0, 0],
        [0.14, 0, 0],
        [-0.06, 0, 0],
        [-0.14, 0, 0],
      ]),
    ])
  );

  // 3. HOP CLIPS (0.72s authentic single-foot courtyard hop: left-planted & right-planted)
  const buildHopClip = (name: 'hop' | 'hop_right', leftPlanted: boolean): THREE.AnimationClip => {
    const hopTimes = [0, 0.16, 0.36, 0.56, 0.72];
    const plantThigh = leftPlanted ? bones.thighL : bones.thighR;
    const plantShin = leftPlanted ? bones.shinL : bones.shinR;
    const plantFoot = leftPlanted ? bones.footL : bones.footR;
    const tuckThigh = leftPlanted ? bones.thighR : bones.thighL;
    const tuckShin = leftPlanted ? bones.shinR : bones.shinL;
    const tuckFoot = leftPlanted ? bones.footR : bones.footL;
    const pSign = leftPlanted ? 1 : -1;

    return new THREE.AnimationClip(
      name,
      0.72,
      collectTracks([
        makeHipsPosTrack(bones.hips, hipsRestY, hopTimes, [0.095, 0.015, -0.035, 0.088, 0.095]),
        qTrack(bones.spine, bindQuats, hopTimes, [
          [0.16, 0, 0],
          [0.10, 0, 0],
          [0.12, 0, 0],
          [0.18, 0, 0],
          [0.16, 0, 0],
        ]),
        qTrack(bones.chest, bindQuats, hopTimes, [
          [0.05, 0, 0],
          [0.02, 0, 0],
          [0.03, 0, 0],
          [0.06, 0, 0],
          [0.05, 0, 0],
        ]),
        qTrack(bones.head, bindQuats, hopTimes, [
          [0.04, 0, 0],
          [0.0, 0, 0],
          [-0.02, 0, 0],
          [0.05, 0, 0],
          [0.04, 0, 0],
        ]),
        // Expressive balance wing arms matching landing page pose
        qTrack(bones.upperArmL, bindQuats, hopTimes, [
          [-0.08, 0, 0.52],
          [-0.22, 0, 0.74],
          [-0.18, 0, 0.84],
          [-0.06, 0, 0.62],
          [-0.08, 0, 0.52],
        ]),
        qTrack(bones.foreArmL, bindQuats, hopTimes, [
          [-0.42, 0, 0],
          [-0.28, 0, 0],
          [-0.24, 0, 0],
          [-0.45, 0, 0],
          [-0.42, 0, 0],
        ]),
        qTrack(bones.upperArmR, bindQuats, hopTimes, [
          [-0.08, 0, -0.52],
          [-0.22, 0, -0.74],
          [-0.18, 0, -0.84],
          [-0.06, 0, -0.62],
          [-0.08, 0, -0.52],
        ]),
        qTrack(bones.foreArmR, bindQuats, hopTimes, [
          [-0.42, 0, 0],
          [-0.28, 0, 0],
          [-0.24, 0, 0],
          [-0.45, 0, 0],
          [-0.42, 0, 0],
        ]),
        qTrack(plantThigh, bindQuats, hopTimes, [
          [-0.3, 0, 0.04 * pSign],
          [-0.1, 0, 0.04 * pSign],
          [-0.16, 0, 0.04 * pSign],
          [-0.34, 0, 0.04 * pSign],
          [-0.3, 0, 0.04 * pSign],
        ]),
        qTrack(plantShin, bindQuats, hopTimes, [
          [0.64, 0, 0],
          [0.24, 0, 0],
          [0.32, 0, 0],
          [0.68, 0, 0],
          [0.64, 0, 0],
        ]),
        qTrack(plantFoot, bindQuats, hopTimes, [
          [-0.28, 0, 0],
          [0.16, 0, 0],
          [0.12, 0, 0],
          [-0.3, 0, 0],
          [-0.28, 0, 0],
        ]),
        // Free leg bent neatly behind at knee (iconic Sonko posture)
        qTrack(tuckThigh, bindQuats, hopTimes, [
          [-0.28, 0, -0.07 * pSign],
          [-0.36, 0, -0.08 * pSign],
          [-0.42, 0, -0.08 * pSign],
          [-0.30, 0, -0.07 * pSign],
          [-0.28, 0, -0.07 * pSign],
        ]),
        qTrack(tuckShin, bindQuats, hopTimes, [
          [1.56, 0, 0],
          [1.72, 0, 0],
          [1.78, 0, 0],
          [1.58, 0, 0],
          [1.56, 0, 0],
        ]),
        qTrack(tuckFoot, bindQuats, hopTimes, [
          [0.22, 0, 0],
          [0.28, 0, 0],
          [0.28, 0, 0],
          [0.22, 0, 0],
          [0.22, 0, 0],
        ]),
      ])
    );
  };

  // 4. BEND CLIP (1.4s Ejjinja stone pickup / placement stoop & reach)
  const bendTimes = [0, 0.45, 0.95, 1.4];
  const bendClip = new THREE.AnimationClip(
    'bend',
    1.4,
    collectTracks([
      makeHipsPosTrack(bones.hips, hipsRestY, bendTimes, [0.145, 0.165, 0.155, 0.145], undefined, [0, -0.015, -0.01, 0]),
      qTrack(bones.spine, bindQuats, bendTimes, [
        [0.62, 0.04, 0],
        [0.72, 0.08, 0],
        [0.66, 0.06, 0],
        [0.62, 0.04, 0],
      ]),
      qTrack(bones.chest, bindQuats, bendTimes, [
        [0.34, 0.06, 0],
        [0.42, 0.1, 0],
        [0.38, 0.08, 0],
        [0.34, 0.06, 0],
      ]),
      qTrack(bones.head, bindQuats, bendTimes, [
        [-0.26, -0.04, 0],
        [-0.32, -0.06, 0],
        [-0.28, -0.05, 0],
        [-0.26, -0.04, 0],
      ]),
      // Right arm extends downward to scoop/place the Ejjinja stone
      qTrack(bones.upperArmR, bindQuats, bendTimes, [
        [-0.90, 0, 0.16],
        [-1.08, 0, 0.14],
        [-0.96, 0, 0.16],
        [-0.90, 0, 0.16],
      ]),
      qTrack(bones.foreArmR, bindQuats, bendTimes, [
        [-0.22, 0, 0],
        [-0.14, 0, 0],
        [-0.2, 0, 0],
        [-0.22, 0, 0],
      ]),
      // Left arm reaches back for single-foot balance
      qTrack(bones.upperArmL, bindQuats, bendTimes, [
        [0.36, 0, -0.24],
        [0.44, 0, -0.28],
        [0.38, 0, -0.25],
        [0.36, 0, -0.24],
      ]),
      qTrack(bones.foreArmL, bindQuats, bendTimes, [
        [-0.32, 0, 0],
        [-0.36, 0, 0],
        [-0.32, 0, 0],
        [-0.32, 0, 0],
      ]),
      // Deep supportive knee bend + raised rear leg counter-balance
      qTrack(bones.thighL, bindQuats, bendTimes, [
        [-0.38, 0, 0.05],
        [-0.46, 0, 0.05],
        [-0.41, 0, 0.05],
        [-0.38, 0, 0.05],
      ]),
      qTrack(bones.shinL, bindQuats, bendTimes, [
        [0.72, 0, 0],
        [0.86, 0, 0],
        [0.76, 0, 0],
        [0.72, 0, 0],
      ]),
      qTrack(bones.footL, bindQuats, bendTimes, [
        [-0.32, 0, 0],
        [-0.38, 0, 0],
        [-0.34, 0, 0],
        [-0.32, 0, 0],
      ]),
      qTrack(bones.thighR, bindQuats, bendTimes, [
        [-0.46, 0, -0.05],
        [-0.52, 0, -0.05],
        [-0.48, 0, -0.05],
        [-0.46, 0, -0.05],
      ]),
      qTrack(bones.shinR, bindQuats, bendTimes, [
        [1.36, 0, 0],
        [1.48, 0, 0],
        [1.4, 0, 0],
        [1.36, 0, 0],
      ]),
      qTrack(bones.footR, bindQuats, bendTimes, [
        [0.2, 0, 0],
        [0.24, 0, 0],
        [0.2, 0, 0],
        [0.2, 0, 0],
      ]),
    ])
  );

  const clips = [
    idleClip,
    walkClip,
    buildHopClip('hop', true),
    buildHopClip('hop_right', false),
    bendClip,
  ];
  for (const clip of clips) clip.optimize();
  return clips;
}

/**
 * Instantiates a THREE.AnimationMixer on a character root with idle, walk, hop, hop_right, and bend clips.
 */
export function createCharacterAnimationRig(
  model: THREE.Object3D,
  bones: MappedRigBones,
  bindQuats: Map<THREE.Bone, THREE.Quaternion>,
  hipsRestY: number,
  externalClips: THREE.AnimationClip[] = [],
  bindWorldQuats?: Map<THREE.Bone, THREE.Quaternion>,
  armRestTuckRad = 0
): CharacterAnimationRig {
  const mixer = new THREE.AnimationMixer(model);
  const generated = buildCharacterAnimationClips(
    bones,
    bindQuats,
    hipsRestY,
    bindWorldQuats,
    armRestTuckRad
  );

  const findExternal = (re: RegExp) => externalClips.find((c) => re.test(c.name));
  const idleClip = findExternal(/idle|stand|breath|wait/i) ?? generated[0];
  const walkClip = findExternal(/walk|run|stride/i) ?? generated[1];
  const hopClip = findExternal(/hop|jump/i) ?? generated[2];
  const hopRightClip = generated[3];
  const bendClip = findExternal(/bend|pickup|crouch|scoop/i) ?? generated[4];

  const idle = mixer.clipAction(idleClip);
  const walk = mixer.clipAction(walkClip);
  const hop = mixer.clipAction(hopClip);
  const hop_right = mixer.clipAction(hopRightClip);
  const bend = mixer.clipAction(bendClip);

  for (const action of [idle, walk, hop, hop_right, bend]) {
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.enabled = true;
  }

  idle.play();

  let externalAction: THREE.AnimationAction | undefined;
  if (externalClips.length > 0 && !findExternal(/idle|walk|hop|bend/i)) {
    externalAction = mixer.clipAction(externalClips[0]);
    externalAction.play();
  }

  return {
    mixer,
    actions: { idle, walk, hop, hop_right, bend },
    activeClip: 'idle',
    clips: [idleClip, walkClip, hopClip, hopRightClip, bendClip],
    externalAction,
  };
}

/**
 * Cross-fades smoothly between idle, walk, hop, hop_right, and bend AnimationActions
 * and steps the THREE.AnimationMixer.
 */
export function stepCharacterAnimationRig(
  rig: CharacterAnimationRig,
  target: LocomotionClipName,
  dt: number,
  fadeSeconds = 0.16,
  timeScale = 1.0,
  syncNormalizedTime?: number
) {
  if (rig.activeClip !== target) {
    const prev = rig.actions[rig.activeClip];
    const next = rig.actions[target];
    next.enabled = true;
    next.reset();
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();
    prev.crossFadeTo(next, fadeSeconds, true);
    rig.activeClip = target;
  } else {
    const cur = rig.actions[rig.activeClip];
    cur.setEffectiveTimeScale(timeScale);
  }

  if (typeof syncNormalizedTime === 'number' && !Number.isNaN(syncNormalizedTime)) {
    const cur = rig.actions[rig.activeClip];
    const dur = Math.max(0.05, cur.getClip().duration);
    cur.time = THREE.MathUtils.clamp(syncNormalizedTime, 0, 1) * dur;
  }

  rig.mixer.update(Math.max(0, dt));
}

import {
  buildKiiyambiZoneForHouse,
  buildTraditionalNineClassTopology,
  type CourtRegionSpec,
  type CourtTopologySpec,
  evaluateKiiyambiLanding,
  evaluateTopologyRegionHit,
  evaluateTraditionalStoneLanding,
  type KiiyambiZoneSpec,
  type Point2D,
  type TraditionalHouseMarkingSpec,
} from '../architecture/courtTopology';
import {
  DEFAULT_READY_BLOCKER_CONFIG,
  type ReadyActionOutcome,
  type ReadyBlockerConfig,
  type ReadyLastStepEvaluation,
  type ReadyOffReason,
  type ReadyOffRecord,
  type ReadyParticipantState,
  type ReadyPerceptionSnapshot,
  type ReadyScenarioSetup,
  type ReadyVerbalCall,
  type TraditionalReadyState,
} from './readyTypes';
import type { TraditionalOrdinaryState } from './types';

export const READY_START_TIER = -1;
export const READY_FAR_EXIT_TIER = 7;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getStartAnchor(topology: CourtTopologySpec): Point2D {
  return (
    topology.anchorZones.find((z) => z.kind === 'start_zone')?.center ?? {
      x: 0.5,
      y: 0.942,
    }
  );
}

function getFarExitAnchor(topology: CourtTopologySpec): Point2D {
  return (
    topology.anchorZones.find((z) => z.kind === 'far_exit_zone')?.center ?? {
      x: 0.5,
      y: 0.035,
    }
  );
}

function getTierSpec(topology: CourtTopologySpec, tierIndex: number) {
  return topology.outboundTiers.find((t) => t.tierIndex === tierIndex) ?? null;
}

export function getActiveReadyParticipant(state: TraditionalReadyState): ReadyParticipantState {
  return state.participants[state.activeParticipantIndex] ?? state.participants[0];
}

function isHouseBlocking(
  houses: Record<string, TraditionalHouseMarkingSpec>,
  regionId: string,
  participantId: string
): boolean {
  const house = houses[regionId];
  return Boolean(house && house.ownerId !== participantId);
}

function isTierFullyBlockedByOpponents(
  state: TraditionalReadyState,
  tierIndex: number,
  participantId = getActiveReadyParticipant(state).participantId
): boolean {
  const tier = getTierSpec(state.topology, tierIndex);
  if (!tier) return true;
  return tier.regionIds.every((id) => isHouseBlocking(state.houses, id, participantId));
}

function areIntermediateReadyTiersBlocked(
  state: TraditionalReadyState,
  fromTier: number,
  toTier: number,
  participantId = getActiveReadyParticipant(state).participantId
): boolean {
  if (fromTier === toTier) return true;
  for (let t = fromTier + 1; t < toTier; t++) {
    if (t >= 0 && t <= 6 && !isTierFullyBlockedByOpponents(state, t, participantId)) {
      return false;
    }
  }
  return true;
}

function getNextLegalReadyTier(
  state: TraditionalReadyState,
  fromTier: number,
  participantId = getActiveReadyParticipant(state).participantId
): number | null {
  for (let t = fromTier + 1; t <= 6; t++) {
    if (!isTierFullyBlockedByOpponents(state, t, participantId)) {
      return t;
    }
  }
  return null;
}

function buildExteriorKiiyambiZones(state: TraditionalReadyState): KiiyambiZoneSpec[] {
  const zones: KiiyambiZoneSpec[] = [];
  for (const regionId of Object.keys(state.houses)) {
    const left = buildKiiyambiZoneForHouse(state.topology, regionId, 'left');
    const right = buildKiiyambiZoneForHouse(state.topology, regionId, 'right');
    if (left) zones.push(left);
    if (right) zones.push(right);
  }
  return zones;
}

function makeCue(call: ReadyVerbalCall, text: string) {
  return { call, text, timestampMs: Date.now() };
}

function cloneState(state: TraditionalReadyState): TraditionalReadyState {
  return {
    ...state,
    config: { ...state.config },
    participants: state.participants.map((p) => ({
      ...p,
      ownedHouseIds: [...p.ownedHouseIds],
    })),
    houses: { ...state.houses },
    pendingStep: state.pendingStep ? { ...state.pendingStep, point: { ...state.pendingStep.point } } : null,
    activeDispute: state.activeDispute
      ? { ...state.activeDispute, point: { ...state.activeDispute.point } }
      : null,
    lastVerbalCue: state.lastVerbalCue ? { ...state.lastVerbalCue } : null,
    lastOffRecord: state.lastOffRecord
      ? { ...state.lastOffRecord, point: { ...state.lastOffRecord.point } }
      : null,
    validatedTierHistory: [...state.validatedTierHistory],
  };
}

export function createTraditionalReadyState(setup: ReadyScenarioSetup): TraditionalReadyState {
  const topology = buildTraditionalNineClassTopology();
  const config: ReadyBlockerConfig = {
    ...DEFAULT_READY_BLOCKER_CONFIG,
    ...(setup.config ?? {}),
  };
  const houses: Record<string, TraditionalHouseMarkingSpec> = {
    ...(setup.preconfiguredHouses ?? {}),
  };

  const participants: ReadyParticipantState[] = setup.players.map((p, idx) => ({
    ...p,
    stoneId: p.stoneId ?? 'river_pebble',
    ownedHouseIds: Object.entries(houses)
      .filter(([, h]) => h.ownerId === p.participantId)
      .map(([regId]) => regId),
    chancesRemaining:
      idx === 0 && typeof setup.initialChancesRemaining === 'number'
        ? Math.max(0, Math.min(3, setup.initialChancesRemaining))
        : config.agreedChanceAllowance,
    chancesConsumed: 0,
    readyFoulsCommitted: 0,
    falseOffDisputesSurvived: 0,
    houseBuildingPending: false,
    readyQualified: true,
    requiresReadyRestartNextTurn: false,
    withdrawn: Boolean(p.withdrawn),
  }));

  const startAnchor = getStartAnchor(topology);
  const farAnchor = getFarExitAnchor(topology);
  const initialPhase = setup.initialPhase ?? 'READY_PREP_AIM';
  const initialVisibility =
    setup.initialVisibilityMode ??
    (initialPhase === 'READY_PREP_AIM' ? 'FULL_SIGHT' : 'EYES_CLOSED');
  const playerPos = setup.initialPlayerPos ?? startAnchor;
  const stonePos = setup.initialStonePos ?? startAnchor;
  const stoneInHand = initialPhase === 'READY_PREP_AIM';

  return {
    scenarioId: setup.scenarioId,
    topology,
    config,
    participants,
    activeParticipantIndex: Math.max(
      0,
      participants.findIndex((p) => !p.withdrawn)
    ),
    phase: initialPhase,
    visibilityMode: initialVisibility,
    houses,
    stoneInHand,
    stoneX: stonePos.x,
    stoneY: stonePos.y,
    stoneZLift: 0,
    playerX: playerPos.x,
    playerY: playerPos.y,
    currentTierIndex: setup.initialTierIndex ?? READY_START_TIER,
    currentRegionId: setup.initialRegionId ?? null,
    aimAngleRad: 0,
    stepDistanceNorm: 0.125,
    prepThrowPower: 0.96,
    prepThrowAngleOffset: 0,
    pendingStep: null,
    preStepTierIndex: setup.initialTierIndex ?? READY_START_TIER,
    preStepRegionId: setup.initialRegionId ?? null,
    activeDispute: null,
    hesitationTimerSec: 0,
    readyForFinalExit: Boolean(setup.initialReadyForFinalExit),
    lastPeekKind:
      initialVisibility === 'TEMPORARY_PEEK_OPEN'
        ? 'OPEN'
        : initialVisibility === 'TEMPORARY_PEEK_MY_HOUSE'
          ? 'MY_HOUSE'
          : null,
    lastVerbalCue: null,
    lastOffRecord: null,
    validatedTierHistory:
      typeof setup.initialTierIndex === 'number' && setup.initialTierIndex >= 0
        ? [setup.initialTierIndex]
        : [],
    statusMessage:
      initialPhase === 'READY_PREP_AIM'
        ? `${participants[0].displayName} entered READY. Throw Ekyana beyond the far end to begin.`
        : initialPhase === 'READY_PEEK_OBSERVE'
          ? `Observe Ekyana and court during your permitted peek, then close your eyes before exiting.`
          : `Eyes closed! Walk using Step-and-Rest, then call READY? to verify position.`,
  };
}

/**
 * Seamless handoff from completed Phase 09C ordinary progression (READY_PENDING)
 * directly into Phase 09D READY preparation without coupling ordinary engine to READY internals.
 */
export function createReadyFromOrdinaryState(
  ordinary: TraditionalOrdinaryState,
  configOverride?: Partial<ReadyBlockerConfig>
): TraditionalReadyState {
  const active = ordinary.participants[ordinary.activeParticipantIndex] ?? ordinary.participants[0];
  const reorderedPlayers = [
    active,
    ...ordinary.participants.filter((p) => p.participantId !== active.participantId),
  ];
  return createTraditionalReadyState({
    scenarioId: 'ready_clean_court',
    players: reorderedPlayers,
    preconfiguredHouses: ordinary.houses,
    config: configOverride,
    initialPhase: 'READY_PREP_AIM',
    initialVisibilityMode: 'FULL_SIGHT',
  });
}

export function updateReadyConfig(
  state: TraditionalReadyState,
  patch: Partial<ReadyBlockerConfig>
): TraditionalReadyState {
  const next = cloneState(state);
  next.config = { ...next.config, ...patch };
  return next;
}

export function setReadyAimControls(
  state: TraditionalReadyState,
  params: {
    aimAngleRad?: number;
    stepDistanceNorm?: number;
    prepThrowPower?: number;
    prepThrowAngleOffset?: number;
  }
): TraditionalReadyState {
  const next = cloneState(state);
  if (typeof params.aimAngleRad === 'number') {
    next.aimAngleRad = clamp(params.aimAngleRad, -Math.PI * 0.45, Math.PI * 0.45);
  }
  if (typeof params.stepDistanceNorm === 'number') {
    next.stepDistanceNorm = clamp(params.stepDistanceNorm, 0.04, 0.62);
  }
  if (typeof params.prepThrowPower === 'number') {
    next.prepThrowPower = clamp(params.prepThrowPower, 0.3, 1.35);
  }
  if (typeof params.prepThrowAngleOffset === 'number') {
    next.prepThrowAngleOffset = clamp(params.prepThrowAngleOffset, -0.9, 0.9);
  }
  return next;
}

/**
 * Pure player-controlled forward displacement vector in normalized court space.
 * angle 0 = straight ahead toward far end (-Y). Negative = left (-X), positive = right (+X).
 */
export function computeReadyStepTarget(
  origin: Point2D,
  aimAngleRad: number,
  stepDistanceNorm: number
): Point2D {
  return {
    x: origin.x + Math.sin(aimAngleRad) * stepDistanceNorm,
    y: origin.y - Math.cos(aimAngleRad) * stepDistanceNorm,
  };
}

export function computeReadyPrepThrowTarget(
  topology: CourtTopologySpec,
  angleOffset: number,
  power: number
): Point2D {
  const start = getStartAnchor(topology);
  const topBound = topology.boundsNorm?.top ?? 0.09;
  const bottomBound = topology.boundsNorm?.bottom ?? 0.88;
  const spanY = bottomBound - topBound;
  // power ~ 1.0 lands cleanly past far exit (~ y = 0.035); lower power falls short inside court or line
  const y = bottomBound - power * (spanY + 0.095);
  const x = start.x + angleOffset * 0.34;
  return { x, y };
}

function handleGenuineReadyFoul(
  state: TraditionalReadyState,
  offRecord: ReadyOffRecord
): ReadyActionOutcome {
  const next = cloneState(state);
  const active = next.participants[next.activeParticipantIndex];
  active.readyFoulsCommitted += 1;
  active.chancesConsumed += 1;
  active.chancesRemaining = Math.max(0, active.chancesRemaining - 1);

  next.lastOffRecord = offRecord;
  next.activeDispute = null;
  next.pendingStep = null;
  next.hesitationTimerSec = 0;
  next.visibilityMode = 'DISPUTE_VERIFY';
  next.lastPeekKind = 'DISPUTE_VERIFY';
  next.lastVerbalCue = makeCue('OFF_CALL', `OFF! ${offRecord.message}`);

  if (active.chancesRemaining > 0) {
    // Rule 2: Restart READY at START / P1 route without repeating ordinary progression (or retry prep throw)
    const startAnchor = getStartAnchor(next.topology);
    if (next.phase === 'READY_PREP_AIM') {
      next.stoneInHand = true;
      next.stoneX = startAnchor.x;
      next.stoneY = startAnchor.y;
      next.visibilityMode = 'FULL_SIGHT';
      next.statusMessage = `OFF! (${offRecord.message}) — ${active.chancesRemaining} chance(s) left. Retry far-end Ekyana throw.`;
    } else {
      next.playerX = startAnchor.x;
      next.playerY = startAnchor.y;
      next.currentTierIndex = READY_START_TIER;
      next.currentRegionId = null;
      next.preStepTierIndex = READY_START_TIER;
      next.preStepRegionId = null;
      next.readyForFinalExit = false;
      next.validatedTierHistory = [];
      next.phase = 'READY_EYES_CLOSED_STEP';
      next.visibilityMode = 'EYES_CLOSED';
      next.statusMessage = `OFF! (${offRecord.message}) — ${active.chancesRemaining} chance(s) left. Restart READY from P1 with eyes closed.`;
    }
  } else {
    const startAnchor = getStartAnchor(next.topology);
    next.playerX = startAnchor.x;
    next.playerY = startAnchor.y;
    next.currentTierIndex = READY_START_TIER;
    next.currentRegionId = null;
    next.preStepTierIndex = READY_START_TIER;
    next.preStepRegionId = null;
    next.readyForFinalExit = false;
    next.validatedTierHistory = [];
    active.readyQualified = true;
    active.requiresReadyRestartNextTurn = true;
    next.phase = 'READY_TURN_ENDED';
    next.statusMessage = `OFF! (${offRecord.message}) — READY chances exhausted. Turn ends; restart READY from P1 on next turn.`;
  }

  return {
    state: next,
    legal: false,
    offRecord,
    verbalCall: 'OFF_CALL',
    audioCue: 'OFF_FOUL',
    message: next.statusMessage,
  };
}

export function resolveReadyPrepThrow(
  state: TraditionalReadyState,
  explicitLandingPoint?: Point2D
): ReadyActionOutcome {
  if (state.phase !== 'READY_PREP_AIM') {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'Far-end READY preparation throw is only available during READY_PREP_AIM.',
    };
  }

  const landingPoint =
    explicitLandingPoint ??
    computeReadyPrepThrowTarget(
      state.topology,
      state.prepThrowAngleOffset,
      state.prepThrowPower
    );

  const evalRes = evaluateTraditionalStoneLanding(state.topology, landingPoint, null, {
    stoneRadiusNorm: 0.011,
    isReadyExitThrow: true,
  });

  const topBound = state.topology.boundsNorm?.top ?? 0.09;
  const distBeyondTop = topBound - landingPoint.y;

  const landedState = cloneState(state);
  landedState.stoneInHand = false;
  landedState.stoneX = landingPoint.x;
  landedState.stoneY = landingPoint.y;
  landedState.stoneZLift = 0;

  let foulReason: ReadyOffReason | null = null;
  let foulMsg = '';

  if (evalRes.verdict === 'LINE_FOUL') {
    foulReason = 'PREP_THROW_LINE';
    foulMsg = 'Ekyana touched the court line instead of clearing beyond the far end.';
  } else if (evalRes.verdict !== 'FAR_EXIT_CLEAN') {
    foulReason = 'PREP_THROW_SHORT';
    foulMsg = 'Ekyana did not clear past the far end of the court.';
  } else if (
    state.config.maxPrepThrowDistanceNorm !== null &&
    distBeyondTop > state.config.maxPrepThrowDistanceNorm
  ) {
    foulReason = 'PREP_THROW_TOO_FAR';
    foulMsg = `Ekyana exceeded provisional far-end distance limit (${distBeyondTop.toFixed(2)} > ${state.config.maxPrepThrowDistanceNorm.toFixed(2)}).`;
  }

  if (foulReason) {
    const rec: ReadyOffRecord = {
      reason: foulReason,
      verbalCue: 'OFF!',
      message: foulMsg,
      isGenuine: true,
      callerLabel: 'Court Referee',
      regionId: evalRes.landedRegionId,
      point: landingPoint,
    };
    if (state.config.invalidPrepThrowMode === 'IMMEDIATE_TURN_END_BASELINE') {
      const next = cloneState(landedState);
      const active = next.participants[next.activeParticipantIndex];
      active.readyQualified = true;
      active.requiresReadyRestartNextTurn = true;
      next.lastOffRecord = rec;
      next.phase = 'READY_TURN_ENDED';
      next.lastVerbalCue = makeCue('OFF_CALL', `OFF! ${foulMsg}`);
      next.statusMessage = `OFF! (${foulMsg}) — Turn ended; restart READY from P1 on next turn.`;
      return {
        state: next,
        legal: false,
        offRecord: rec,
        verbalCall: 'OFF_CALL',
        audioCue: 'OFF_FOUL',
        message: next.statusMessage,
      };
    }
    return handleGenuineReadyFoul(landedState, rec);
  }

  const startAnchor = getStartAnchor(landedState.topology);
  landedState.playerX = startAnchor.x;
  landedState.playerY = startAnchor.y;
  landedState.currentTierIndex = READY_START_TIER;
  landedState.currentRegionId = null;
  landedState.phase = 'READY_EYES_CLOSED_STEP';
  landedState.visibilityMode = 'EYES_CLOSED';
  landedState.lastPeekKind = null;
  landedState.hesitationTimerSec = 0;
  landedState.readyForFinalExit = false;
  landedState.lastVerbalCue = makeCue(
    'EKYANA_KYANGE',
    'Ekyana rests past the far end! Close your eyes and begin Step-and-Rest.'
  );
  landedState.statusMessage =
    'Ekyana cleared the far end! Eyes closed — walk blindly into the court and call READY?';

  return {
    state: landedState,
    legal: true,
    offRecord: null,
    verbalCall: 'EKYANA_KYANGE',
    audioCue: 'STONE_THROW',
    message: landedState.statusMessage,
  };
}

function evaluateReadyLandingPosition(
  state: TraditionalReadyState,
  point: Point2D
): ReadyLastStepEvaluation {
  const active = getActiveReadyParticipant(state);
  const nextExpectedTier = getNextLegalReadyTier(state, state.currentTierIndex, active.participantId);

  // 1. Kiiyambi is strictly forbidden during READY (Section 5 & Section 8)
  const kiiZones = buildExteriorKiiyambiZones(state);
  const kiiEval = evaluateKiiyambiLanding(kiiZones, point, {
    isReadyPhase: true,
    grantedRegionIds: [],
    lineTolerance: state.topology.aspectRatioSpec.lineToleranceNorm,
  });
  if (kiiEval.isInsideArc) {
    return {
      point,
      targetRegionId: nextExpectedTier !== null ? getTierSpec(state.topology, nextExpectedTier)?.regionIds[0] ?? null : null,
      landedRegionId: kiiEval.matchedZone?.attachedRegionId ?? null,
      landedTierIndex: null,
      isOwnHouse: false,
      isOpenTier: false,
      openAvailability: 'NONE',
      isLegal: false,
      genuineOffReason: 'FORBIDDEN_KIIYAMBI_IN_READY',
      genuineOffMessage: 'Kiiyambi assistance is strictly forbidden during READY.',
      eligiblePeekCall: null,
    };
  }

  // 2. Check court polygon & line segments (with open-pair straddle check across P4/P5 or S1/S2 dividers)
  let hit = evaluateTopologyRegionHit(state.topology, point);
  if (hit.isOnLine || !hit.insideRegion) {
    const leftFootPt: Point2D = { x: point.x - 0.135, y: point.y };
    const rightFootPt: Point2D = { x: point.x + 0.135, y: point.y };
    const leftHit = evaluateTopologyRegionHit(state.topology, leftFootPt);
    const rightHit = evaluateTopologyRegionHit(state.topology, rightFootPt);
    if (
      leftHit.insideRegion &&
      !leftHit.isOnLine &&
      rightHit.insideRegion &&
      !rightHit.isOnLine &&
      leftHit.region &&
      rightHit.region &&
      leftHit.region.id !== rightHit.region.id &&
      leftHit.region.tierIndex === rightHit.region.tierIndex &&
      getTierSpec(state.topology, leftHit.region.tierIndex)?.isOpenSection
    ) {
      const leftBlocked = isHouseBlocking(state.houses, leftHit.region.id, active.participantId);
      const rightBlocked = isHouseBlocking(state.houses, rightHit.region.id, active.participantId);
      if (!leftBlocked && !rightBlocked) {
        hit = leftHit;
      } else {
        hit = leftBlocked ? leftHit : rightHit;
      }
    }
  }
  if (hit.isOnLine) {
    return {
      point,
      targetRegionId: null,
      landedRegionId: hit.region?.id ?? null,
      landedTierIndex: hit.region?.tierIndex ?? null,
      isOwnHouse: false,
      isOpenTier: false,
      openAvailability: 'NONE',
      isLegal: false,
      genuineOffReason: 'BOUNDARY_LINE_CONTACT',
      genuineOffMessage: 'OFF! Your foot touched the chalk line.',
      eligiblePeekCall: null,
    };
  }

  if (!hit.insideRegion || !hit.region) {
    return {
      point,
      targetRegionId: null,
      landedRegionId: null,
      landedTierIndex: null,
      isOwnHouse: false,
      isOpenTier: false,
      openAvailability: 'NONE',
      isLegal: false,
      genuineOffReason: 'OUTSIDE_COURT_FOUL',
      genuineOffMessage: 'Stepped outside the court perimeter during READY.',
      eligiblePeekCall: null,
    };
  }

  const region: CourtRegionSpec = hit.region;
  const house = state.houses[region.id];
  const isOwnHouse = Boolean(house && house.ownerId === active.participantId);
  const isOpponentHouse = Boolean(house && !isOwnHouse);

  if (isOpponentHouse) {
    return {
      point,
      targetRegionId: null,
      landedRegionId: region.id,
      landedTierIndex: region.tierIndex,
      isOwnHouse: false,
      isOpenTier: false,
      openAvailability: 'NONE',
      isLegal: false,
      genuineOffReason: 'ILLEGAL_HOUSE_ENTRY',
      genuineOffMessage: house?.isProtectedLoserHouse
        ? `Stepped into protected house ${region.id} (${house.ownerLabel}).`
        : `Stepped into opponent house ${region.id} (${house?.ownerLabel ?? 'rival'}).`,
      eligiblePeekCall: null,
    };
  }

  // Must advance forward along sequence without skipping unblocked tiers
  if (region.tierIndex <= state.currentTierIndex) {
    return {
      point,
      targetRegionId: null,
      landedRegionId: region.id,
      landedTierIndex: region.tierIndex,
      isOwnHouse,
      isOpenTier: false,
      openAvailability: 'NONE',
      isLegal: false,
      genuineOffReason: 'WRONG_CLASS_STEP',
      genuineOffMessage: `Stepped onto ${region.id}, which is behind or equal to your current tier.`,
      eligiblePeekCall: null,
    };
  }

  if (!areIntermediateReadyTiersBlocked(state, state.currentTierIndex, region.tierIndex, active.participantId)) {
    const skippedTier = nextExpectedTier !== null ? getTierSpec(state.topology, nextExpectedTier) : null;
    const isSkippedOpen = Boolean(skippedTier?.isOpenSection);
    return {
      point,
      targetRegionId: skippedTier?.regionIds[0] ?? null,
      landedRegionId: region.id,
      landedTierIndex: region.tierIndex,
      isOwnHouse,
      isOpenTier: false,
      openAvailability: 'NONE',
      isLegal: false,
      genuineOffReason: isSkippedOpen ? 'SKIPPED_OPEN_CLASS' : 'WRONG_CLASS_STEP',
      genuineOffMessage: isSkippedOpen
        ? `Skipped available OPEN section ${skippedTier?.regionIds.join('/')} before reaching ${region.id}.`
        : `Skipped unblocked class ${skippedTier?.regionIds.join('/')} before reaching ${region.id}.`,
      eligiblePeekCall: null,
    };
  }

  const tier = getTierSpec(state.topology, region.tierIndex);
  const isOpenTier = Boolean(tier?.isOpenSection);
  let openAvailability: ReadyLastStepEvaluation['openAvailability'] = 'NONE';
  if (isOpenTier && tier) {
    const blockedCount = tier.regionIds.filter((id) =>
      isHouseBlocking(state.houses, id, active.participantId)
    ).length;
    openAvailability =
      blockedCount === 0
        ? 'BOTH_FREE'
        : blockedCount === 1
          ? 'ONE_FREE_ONE_BLOCKED'
          : 'BOTH_BLOCKED';
  }

  let eligiblePeekCall: 'OPEN' | 'MY_HOUSE' | null = null;
  if (isOwnHouse && isOpenTier) {
    eligiblePeekCall =
      state.config.ownHouseInOpenPrecedence === 'OPEN_PRIORITY_PENDING_OWNER'
        ? 'OPEN'
        : 'MY_HOUSE';
  } else if (isOwnHouse) {
    eligiblePeekCall = 'MY_HOUSE';
  } else if (isOpenTier) {
    eligiblePeekCall = 'OPEN';
  }

  return {
    point,
    targetRegionId: region.id,
    landedRegionId: region.id,
    landedTierIndex: region.tierIndex,
    isOwnHouse,
    isOpenTier,
    openAvailability,
    isLegal: true,
    genuineOffReason: null,
    genuineOffMessage: null,
    eligiblePeekCall,
  };
}

/**
 * Perform a player-controlled blind Step-and-Rest walk movement in READY.
 * Does NOT leak the landing class while eyes remain closed — player must call READY?,
 * OPEN!, or MY HOUSE! to receive verbal confirmation or allowed temporary visibility.
 */
export function attemptReadyStep(
  state: TraditionalReadyState,
  explicitTargetPoint?: Point2D
): ReadyActionOutcome {
  if (state.phase !== 'READY_EYES_CLOSED_STEP') {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'Close your eyes and resolve any pending call before taking the next step.',
    };
  }

  const target =
    explicitTargetPoint ??
    computeReadyStepTarget(
      { x: state.playerX, y: state.playerY },
      state.aimAngleRad,
      state.stepDistanceNorm
    );

  const evaluation = evaluateReadyLandingPosition(state, target);

  const next = cloneState(state);
  next.preStepTierIndex = state.currentTierIndex;
  next.preStepRegionId = state.currentRegionId;
  next.playerX = target.x;
  next.playerY = target.y;
  next.pendingStep = evaluation;
  next.visibilityMode = 'EYES_CLOSED';
  next.phase = 'READY_AWAITING_CALL';
  next.hesitationTimerSec = 0;
  next.statusMessage =
    'Feet planted with eyes closed. Call READY?, OPEN!, or MY HOUSE! for verification.';

  return {
    state: next,
    legal: true,
    offRecord: null,
    audioCue: 'STEP',
    message: next.statusMessage,
  };
}

function commitAcceptedReadyStep(
  next: TraditionalReadyState,
  evaluation: ReadyLastStepEvaluation
) {
  next.currentTierIndex = evaluation.landedTierIndex ?? next.currentTierIndex;
  next.currentRegionId = evaluation.landedRegionId;
  next.pendingStep = null;
  if (evaluation.landedTierIndex !== null) {
    next.validatedTierHistory.push(evaluation.landedTierIndex);
  }
  // Check whether all remaining tiers ahead are blocked (or landed on final tier S1/S2)
  const furtherTier = getNextLegalReadyTier(next, next.currentTierIndex);
  if (furtherTier === null) {
    next.readyForFinalExit = true;
  }
}

/**
 * Call "READY?" while settled in READY_AWAITING_CALL.
 * Observers respond YES! if legal, or OFF! if genuinely foul.
 */
export function callReadyQuery(state: TraditionalReadyState): ReadyActionOutcome {
  if (state.phase !== 'READY_AWAITING_CALL' || !state.pendingStep) {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'Call READY? after taking a blind Step-and-Rest.',
    };
  }

  const evalStep = state.pendingStep;
  if (!evalStep.isLegal) {
    const offRecord: ReadyOffRecord = {
      reason: evalStep.genuineOffReason ?? 'WRONG_CLASS_STEP',
      verbalCue: 'OFF!',
      message: evalStep.genuineOffMessage ?? 'Invalid READY landing position.',
      isGenuine: true,
      callerLabel: 'Observers',
      regionId: evalStep.landedRegionId,
      point: evalStep.point,
    };
    return handleGenuineReadyFoul(state, offRecord);
  }

  const next = cloneState(state);
  commitAcceptedReadyStep(next, evalStep);
  next.hesitationTimerSec = 0;

  if (next.readyForFinalExit && next.config.completionVariant === 'alternative') {
    next.phase = 'READY_ALTERNATIVE_EXIT';
    next.visibilityMode =
      next.config.alternativeExitVisibility === 'EYES_OPEN_ON_EXIT_PROVISIONAL'
        ? 'FULL_SIGHT'
        : 'EYES_CLOSED';
    next.lastVerbalCue = makeCue(
      'YES_CONFIRM',
      'YES! Final tier cleared — exit and retrieve Ekyana.'
    );
    next.statusMessage = 'YES! Final tier confirmed. Exit beyond the far end to retrieve Ekyana.';
  } else {
    next.phase = next.readyForFinalExit ? 'READY_EXIT_JUMP' : 'READY_EYES_CLOSED_STEP';
    next.visibilityMode = 'EYES_CLOSED';
    next.lastVerbalCue = makeCue(
      'YES_CONFIRM',
      `YES! Safe inside ${evalStep.landedRegionId}. Keep eyes closed and continue.`
    );
    next.statusMessage = next.readyForFinalExit
      ? 'YES! Final tier reached — call OPEN! (if paired) to peek at Ekyana, or jump out blindly!'
      : 'YES! Position confirmed. Keep eyes closed and take your next Step-and-Rest.';
  }

  return {
    state: next,
    legal: true,
    offRecord: null,
    verbalCall: 'YES_CONFIRM',
    audioCue: 'YES_CHIME',
    message: next.statusMessage,
  };
}

/**
 * Call "OPEN!" at P4/P5 or S1/S2 to gain temporary eye-opening visibility.
 * Works for both BOTH_FREE (split-leg) and ONE_FREE_ONE_BLOCKED (both feet in free half).
 */
export function callReadyOpen(state: TraditionalReadyState): ReadyActionOutcome {
  if (state.phase !== 'READY_AWAITING_CALL' || !state.pendingStep) {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'OPEN! can be called when settled on a paired class (P4/P5 or S1/S2).',
    };
  }

  const evalStep = state.pendingStep;
  if (!evalStep.isLegal) {
    return handleGenuineReadyFoul(state, {
      reason: evalStep.genuineOffReason ?? 'WRONG_CLASS_STEP',
      verbalCue: 'OFF!',
      message: evalStep.genuineOffMessage ?? 'Invalid landing position.',
      isGenuine: true,
      callerLabel: 'Observers',
      regionId: evalStep.landedRegionId,
      point: evalStep.point,
    });
  }

  if (!evalStep.isOpenTier) {
    return handleGenuineReadyFoul(state, {
      reason: 'ILLEGAL_OPEN_CLAIM',
      verbalCue: 'OFF!',
      message: `OPEN! called on non-paired class ${evalStep.landedRegionId}.`,
      isGenuine: true,
      callerLabel: 'Observers',
      regionId: evalStep.landedRegionId,
      point: evalStep.point,
    });
  }

  const next = cloneState(state);
  commitAcceptedReadyStep(next, evalStep);
  next.phase = 'READY_PEEK_OBSERVE';
  next.visibilityMode = 'TEMPORARY_PEEK_OPEN';
  next.lastPeekKind = 'OPEN';
  next.hesitationTimerSec = 0;
  const openDesc =
    evalStep.openAvailability === 'BOTH_FREE'
      ? `OPEN! (${evalStep.landedRegionId} split pair) — eyes open temporarily.`
      : `OPEN! (both feet in free ${evalStep.landedRegionId}) — eyes open temporarily.`;
  next.lastVerbalCue = makeCue('OPEN', openDesc);
  next.statusMessage = next.readyForFinalExit
    ? `${openDesc} Observe Ekyana beyond the far end, then close eyes to exit.`
    : `${openDesc} Observe court layout, then close eyes before stepping on.`;

  return {
    state: next,
    legal: true,
    offRecord: null,
    verbalCall: 'OPEN',
    audioCue: 'PEEK_OPEN',
    message: next.statusMessage,
  };
}

/**
 * Call "MY HOUSE!" when landing in one's own house during READY.
 * Permits two-foot rest + temporary visibility to observe surroundings and plan next jump.
 */
export function callReadyMyHouse(state: TraditionalReadyState): ReadyActionOutcome {
  if (state.phase !== 'READY_AWAITING_CALL' || !state.pendingStep) {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'MY HOUSE! can be called when standing inside your own house.',
    };
  }

  const evalStep = state.pendingStep;
  if (!evalStep.isLegal) {
    return handleGenuineReadyFoul(state, {
      reason: evalStep.genuineOffReason ?? 'WRONG_CLASS_STEP',
      verbalCue: 'OFF!',
      message: evalStep.genuineOffMessage ?? 'Invalid landing position.',
      isGenuine: true,
      callerLabel: 'Observers',
      regionId: evalStep.landedRegionId,
      point: evalStep.point,
    });
  }

  if (!evalStep.isOwnHouse) {
    return handleGenuineReadyFoul(state, {
      reason: 'ILLEGAL_MY_HOUSE_CLAIM',
      verbalCue: 'OFF!',
      message: `MY HOUSE! called on ${evalStep.landedRegionId}, which is not your house.`,
      isGenuine: true,
      callerLabel: 'Observers',
      regionId: evalStep.landedRegionId,
      point: evalStep.point,
    });
  }

  const next = cloneState(state);
  commitAcceptedReadyStep(next, evalStep);
  next.phase = 'READY_PEEK_OBSERVE';
  next.visibilityMode = 'TEMPORARY_PEEK_MY_HOUSE';
  next.lastPeekKind = 'MY_HOUSE';
  next.hesitationTimerSec = 0;
  next.lastVerbalCue = makeCue(
    'MY_HOUSE',
    `MY HOUSE! Resting inside own house ${evalStep.landedRegionId} — eyes open to plan.`
  );
  next.statusMessage = next.readyForFinalExit
    ? `MY HOUSE! Observe Ekyana beyond far end, then close eyes before exiting.`
    : `MY HOUSE! Observe your surroundings, then close eyes before continuing.`;

  return {
    state: next,
    legal: true,
    offRecord: null,
    verbalCall: 'MY_HOUSE',
    audioCue: 'PEEK_OPEN',
    message: next.statusMessage,
  };
}

/**
 * Raise an OFF! dispute call from observers (supports both genuine and false OFF! testing).
 * Eyes open temporarily during verification (Section 5.4).
 */
export function raiseReadyOffCall(
  state: TraditionalReadyState,
  callerLabel = 'Observers'
): ReadyActionOutcome {
  if (
    state.phase !== 'READY_AWAITING_CALL' &&
    state.phase !== 'READY_EYES_CLOSED_STEP' &&
    state.phase !== 'READY_EXIT_JUMP'
  ) {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'OFF! call can only interrupt an active READY step.',
    };
  }

  const isGenuine = Boolean(state.pendingStep && !state.pendingStep.isLegal);
  const offRecord: ReadyOffRecord = {
    reason: isGenuine
      ? state.pendingStep!.genuineOffReason ?? 'WRONG_CLASS_STEP'
      : 'WRONG_CLASS_STEP',
    verbalCue: 'OFF!',
    message: isGenuine
      ? state.pendingStep!.genuineOffMessage ?? 'Step violated READY boundary or ownership rules.'
      : `False OFF! call by ${callerLabel} — position is actually legal. Inspect and resume without penalty.`,
    isGenuine,
    callerLabel,
    regionId: state.pendingStep?.landedRegionId ?? state.currentRegionId,
    point: state.pendingStep?.point ?? { x: state.playerX, y: state.playerY },
  };

  const next = cloneState(state);
  next.activeDispute = offRecord;
  next.visibilityMode = 'DISPUTE_VERIFY';
  next.lastPeekKind = 'DISPUTE_VERIFY';
  next.phase = 'READY_DISPUTE_VERIFY';
  next.hesitationTimerSec = 0;
  next.lastVerbalCue = makeCue('OFF_CALL', `OFF! raised by ${callerLabel} — open eyes to verify.`);
  next.statusMessage = `OFF! raised by ${callerLabel}. Eyes open for verification — resolve as Genuine or False OFF!`;

  return {
    state: next,
    legal: true,
    offRecord,
    verbalCall: 'OFF_CALL',
    audioCue: 'PEEK_OPEN',
    message: next.statusMessage,
  };
}

/**
 * Resolve an active OFF! dispute after eyes-open inspection (Section 5.4).
 * - Genuine OFF: consumes a chance, restarts READY at P1 (or ends turn if chances exhausted).
 * - False OFF: no chance lost, commits legal pending step if any, and resumes from exact position.
 */
export function resolveReadyDispute(state: TraditionalReadyState): ReadyActionOutcome {
  if (state.phase !== 'READY_DISPUTE_VERIFY' || !state.activeDispute) {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'No active OFF! dispute to resolve.',
    };
  }

  if (state.activeDispute.isGenuine) {
    return handleGenuineReadyFoul(state, state.activeDispute);
  }

  const next = cloneState(state);
  const active = next.participants[next.activeParticipantIndex];
  active.falseOffDisputesSurvived += 1;

  if (next.pendingStep && next.pendingStep.isLegal) {
    commitAcceptedReadyStep(next, next.pendingStep);
  }

  next.activeDispute = null;
  next.lastOffRecord = null;
  next.hesitationTimerSec = 0;
  next.visibilityMode = 'EYES_CLOSED';
  next.lastPeekKind = null;
  next.phase = next.readyForFinalExit
    ? next.config.completionVariant === 'alternative'
      ? 'READY_ALTERNATIVE_EXIT'
      : 'READY_EXIT_JUMP'
    : 'READY_EYES_CLOSED_STEP';
  next.lastVerbalCue = makeCue(
    'YES_CONFIRM',
    'False OFF! cleared — no chance lost. Eyes closed, resume from same position.'
  );
  next.statusMessage =
    'False OFF! resolved with NO penalty. Eyes closed — continue from your exact spot.';

  return {
    state: next,
    legal: true,
    offRecord: null,
    verbalCall: 'YES_CONFIRM',
    audioCue: 'EYES_CLOSE',
    message: next.statusMessage,
  };
}

/**
 * Close eyes after TEMPORARY_PEEK_OPEN or TEMPORARY_PEEK_MY_HOUSE and continue traversal.
 */
export function closeEyesAndContinue(state: TraditionalReadyState): ReadyActionOutcome {
  if (state.phase !== 'READY_PEEK_OBSERVE') {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'Eyes are already closed or not in a temporary peek state.',
    };
  }

  const next = cloneState(state);
  next.hesitationTimerSec = 0;

  if (next.readyForFinalExit) {
    if (next.config.completionVariant === 'alternative') {
      next.phase = 'READY_ALTERNATIVE_EXIT';
      next.visibilityMode =
        next.config.alternativeExitVisibility === 'EYES_OPEN_ON_EXIT_PROVISIONAL'
          ? 'FULL_SIGHT'
          : 'EYES_CLOSED';
      next.statusMessage =
        'Ready to exit! Walk past the far end and retrieve Ekyana (Alternative variant).';
    } else {
      next.phase = 'READY_EXIT_JUMP';
      next.visibilityMode = 'EYES_CLOSED';
      next.statusMessage =
        'Eyes closed! Jump beyond the far end and land on Ekyana (Original variant).';
    }
  } else {
    next.phase = 'READY_EYES_CLOSED_STEP';
    next.visibilityMode = 'EYES_CLOSED';
    next.statusMessage = 'Eyes closed again. Continue Step-and-Rest forward.';
  }

  return {
    state: next,
    legal: true,
    offRecord: null,
    audioCue: 'EYES_CLOSE',
    message: next.statusMessage,
  };
}

/**
 * Original completion jump (Section 5.5): jump blindly past the far end and contact Ekyana.
 * Missing Ekyana is a genuine READY OFF! (consumes chance, restarts P1 while chances remain).
 */
export function attemptOriginalReadyExitJump(
  state: TraditionalReadyState,
  explicitJumpPoint?: Point2D
): ReadyActionOutcome {
  if (state.phase !== 'READY_EXIT_JUMP') {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'Original exit jump is only valid after clearing the final tier with eyes closed.',
    };
  }

  const landing =
    explicitJumpPoint ??
    computeReadyStepTarget(
      { x: state.playerX, y: state.playerY },
      state.aimAngleRad,
      state.stepDistanceNorm
    );

  const distToStone = Math.hypot(landing.x - state.stoneX, landing.y - state.stoneY);
  const topBound = state.topology.boundsNorm?.top ?? 0.09;
  const clearedFarLine = landing.y < topBound;

  if (!clearedFarLine || distToStone > state.config.ekyanaLandingRadiusNorm) {
    return handleGenuineReadyFoul(state, {
      reason: 'MISSED_EKYANA_EXIT_JUMP',
      verbalCue: 'OFF!',
      message: clearedFarLine
        ? `Missed Ekyana by ${distToStone.toFixed(3)} (contact radius ${state.config.ekyanaLandingRadiusNorm.toFixed(3)}).`
        : 'Jump did not clear past the far court boundary.',
      isGenuine: true,
      callerLabel: 'Observers',
      regionId: null,
      point: landing,
    });
  }

  const next = cloneState(state);
  const active = next.participants[next.activeParticipantIndex];
  active.houseBuildingPending = true;
  next.playerX = landing.x;
  next.playerY = landing.y;
  next.currentTierIndex = READY_FAR_EXIT_TIER;
  next.currentRegionId = null;
  next.stoneInHand = true;
  next.visibilityMode = 'FULL_SIGHT';
  next.phase = 'HOUSE_BUILDING_PENDING';
  next.hesitationTimerSec = 0;
  next.lastVerbalCue = makeCue(
    'EKYANA_KYANGE',
    'Landed on Ekyana! READY complete -> HOUSE_BUILDING_PENDING.'
  );
  next.statusMessage =
    'Original READY complete! You contacted and retrieved Ekyana -> HOUSE_BUILDING_PENDING (Phase 09E).';

  return {
    state: next,
    legal: true,
    offRecord: null,
    verbalCall: 'EKYANA_KYANGE',
    audioCue: 'STONE_HIT',
    message: next.statusMessage,
  };
}

/**
 * Alternative completion (Section 5.5 siblings variant): exit court without blind landing on Ekyana,
 * walk over to Ekyana and retrieve it directly -> HOUSE_BUILDING_PENDING.
 */
export function attemptAlternativeReadyExit(
  state: TraditionalReadyState
): ReadyActionOutcome {
  if (state.phase !== 'READY_ALTERNATIVE_EXIT') {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'Alternative exit is only active when completionVariant is alternative and final tier is cleared.',
    };
  }

  const next = cloneState(state);
  const active = next.participants[next.activeParticipantIndex];
  active.houseBuildingPending = true;
  next.playerX = next.stoneX;
  next.playerY = next.stoneY;
  next.currentTierIndex = READY_FAR_EXIT_TIER;
  next.currentRegionId = null;
  next.stoneInHand = true;
  next.visibilityMode = 'FULL_SIGHT';
  next.phase = 'HOUSE_BUILDING_PENDING';
  next.hesitationTimerSec = 0;
  next.lastVerbalCue = makeCue(
    'EKYANA_KYANGE',
    'Alternative READY complete! Walked to Ekyana -> HOUSE_BUILDING_PENDING.'
  );
  next.statusMessage =
    'Alternative READY complete! Ekyana retrieved -> HOUSE_BUILDING_PENDING (Phase 09E).';

  return {
    state: next,
    legal: true,
    offRecord: null,
    verbalCall: 'EKYANA_KYANGE',
    audioCue: 'COMPLETE',
    message: next.statusMessage,
  };
}

/**
 * BUNCH hesitation timer check (Section 5.3 & 13 item 7).
 * Immediately ends the turn WITHOUT consuming a READY retry chance; next turn restarts READY from P1.
 */
export function triggerReadyBunch(
  state: TraditionalReadyState,
  message = 'Excessive hesitation during READY (BUNCH!). Turn ends immediately.'
): ReadyActionOutcome {
  if (
    state.phase === 'READY_TURN_ENDED' ||
    state.phase === 'HOUSE_BUILDING_PENDING' ||
    state.phase === 'READY_PREP_AIM'
  ) {
    return {
      state,
      legal: false,
      offRecord: state.lastOffRecord,
      message: 'BUNCH only applies during active READY traversal.',
    };
  }

  const rec: ReadyOffRecord = {
    reason: 'BUNCH_HESITATION',
    verbalCue: 'BUNCH!',
    message,
    isGenuine: true,
    callerLabel: 'Observers',
    regionId: state.currentRegionId,
    point: { x: state.playerX, y: state.playerY },
  };

  const next = cloneState(state);
  const startAnchor = getStartAnchor(next.topology);
  const active = next.participants[next.activeParticipantIndex];
  next.playerX = startAnchor.x;
  next.playerY = startAnchor.y;
  next.currentTierIndex = READY_START_TIER;
  next.currentRegionId = null;
  next.preStepTierIndex = READY_START_TIER;
  next.preStepRegionId = null;
  next.readyForFinalExit = false;
  next.validatedTierHistory = [];
  active.readyQualified = true;
  active.requiresReadyRestartNextTurn = true;
  next.lastOffRecord = rec;
  next.activeDispute = null;
  next.pendingStep = null;
  next.visibilityMode = 'FULL_SIGHT';
  next.phase = 'READY_TURN_ENDED';
  next.lastVerbalCue = makeCue('BUNCH', `BUNCH! ${message}`);
  next.statusMessage = `BUNCH! ${message} Next turn restarts READY from P1.`;

  return {
    state: next,
    legal: false,
    offRecord: rec,
    verbalCall: 'BUNCH',
    audioCue: 'BUNCH_HORN',
    message: next.statusMessage,
  };
}

export function tickReadyBunchTimer(
  state: TraditionalReadyState,
  dtSec: number
): ReadyActionOutcome | null {
  if (state.config.bunchThresholdSec === null || dtSec <= 0) return null;
  if (
    state.phase !== 'READY_EYES_CLOSED_STEP' &&
    state.phase !== 'READY_AWAITING_CALL' &&
    state.phase !== 'READY_EXIT_JUMP'
  ) {
    return null;
  }

  const nextTime = state.hesitationTimerSec + dtSec;
  if (nextTime >= state.config.bunchThresholdSec) {
    return triggerReadyBunch(
      { ...state, hesitationTimerSec: nextTime },
      `Exceeded provisional hesitation limit (${state.config.bunchThresholdSec}s).`
    );
  }

  return {
    state: { ...state, hesitationTimerSec: nextTime },
    legal: true,
    offRecord: null,
    message: state.statusMessage,
  };
}

/**
 * Strict anti-leakage perception snapshot controlling what visual information
 * the UI and 3D court renderer are permitted to reveal to the player.
 */
export function getReadyPerceptionSnapshot(
  state: TraditionalReadyState
): ReadyPerceptionSnapshot {
  const mode = state.visibilityMode;
  const areEyesClosed = mode === 'EYES_CLOSED';
  const canSee = !areEyesClosed;

  let blindSenseCue = 'Eyes open — observe court landmarks carefully.';
  if (areEyesClosed) {
    if (state.phase === 'READY_AWAITING_CALL') {
      blindSenseCue = 'Both feet planted on murram earth. Call READY?, OPEN!, or MY HOUSE!.';
    } else if (state.phase === 'READY_EXIT_JUMP') {
      blindSenseCue = 'Final tier cleared. Listen to the wind ahead and jump out toward Ekyana.';
    } else {
      blindSenseCue = `Eyes closed. Facing ${Math.round((state.aimAngleRad * 180) / Math.PI)}° · Step distance ${Math.round(state.stepDistanceNorm * 100)}%.`;
    }
  }

  return {
    visibilityMode: mode,
    areEyesClosed,
    canSeeCourtGeometry: canSee,
    canSeeHouseMarkings: canSee,
    canSeeEkyanaPosition: canSee,
    canSeeOwnFootprintMarker: canSee,
    visiblePlayerPosition: canSee ? { x: state.playerX, y: state.playerY } : null,
    visibleStonePosition: canSee ? { x: state.stoneX, y: state.stoneY } : null,
    visibleHouses: canSee ? state.houses : null,
    blindSenseCue,
  };
}

import {
  buildKiiyambiZoneForHouse,
  buildTraditionalNineClassTopology,
  type CourtRegionSpec,
  type CourtTopologySpec,
  evaluateKiiyambiLanding,
  evaluateTopologyRegionHit,
  evaluateTraditionalStoneLanding,
  getRegionVisualLabelPoint,
  type KiiyambiZoneSpec,
  type Point2D,
  type TraditionalHouseMarkingSpec,
} from '../architecture/courtTopology';
import type { ActiveKiiyambiGrant } from '../architecture/rulesetRegistry';
import type { TraditionalCourtPreviewRenderData } from '../../scene3d/sonkoCourt3D';
import {
  DEFAULT_TRADITIONAL_BLOCKER_CONFIG,
  type HopStance,
  type SupportingFoot,
  type TraditionalActionOutcome,
  type TraditionalBlockerConfig,
  type TraditionalLandingIntent,
  type TraditionalMatchSetup,
  type TraditionalOffEvent,
  type TraditionalOffReason,
  type TraditionalOrdinaryState,
  type TraditionalParticipantRuntime,
  type TraditionalStepCandidate,
  type TraditionalVerbalFeedbackId,
} from './types';

export const TRADITIONAL_CLASS_SEQUENCE = [
  'P1',
  'P2',
  'P3',
  'P4',
  'P5',
  'P6',
  'P7',
  'S1',
  'S2',
] as const;

export const START_TIER_INDEX = -1;
export const FAR_TURN_TIER_INDEX = 7;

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

export function getUnclaimedOrdinaryClasses(
  houses: Record<string, TraditionalHouseMarkingSpec>
): string[] {
  return TRADITIONAL_CLASS_SEQUENCE.filter((id) => !houses[id]);
}

export function getNextUnclaimedOrdinaryClass(
  houses: Record<string, TraditionalHouseMarkingSpec>,
  afterRegionId: string | null
): string | null {
  const startIndex = afterRegionId
    ? TRADITIONAL_CLASS_SEQUENCE.indexOf(
        afterRegionId as (typeof TRADITIONAL_CLASS_SEQUENCE)[number]
      ) + 1
    : 0;
  for (let i = Math.max(0, startIndex); i < TRADITIONAL_CLASS_SEQUENCE.length; i++) {
    const id = TRADITIONAL_CLASS_SEQUENCE[i];
    if (!houses[id]) return id;
  }
  return null;
}

function getRegionSpec(topology: CourtTopologySpec, regionId: string): CourtRegionSpec | null {
  return topology.regions.find((r) => r.id === regionId) ?? null;
}

function getTierSpec(topology: CourtTopologySpec, tierIndex: number) {
  return topology.outboundTiers.find((t) => t.tierIndex === tierIndex) ?? null;
}

export function getActiveParticipant(
  state: TraditionalOrdinaryState
): TraditionalParticipantRuntime {
  return state.participants[state.activeParticipantIndex] ?? state.participants[0];
}

function deriveActiveKiiyambiZones(
  topology: CourtTopologySpec,
  grants: ActiveKiiyambiGrant[]
): KiiyambiZoneSpec[] {
  const zones: KiiyambiZoneSpec[] = [];
  for (const grant of grants) {
    if (grant.remainingTraversals <= 0) continue;
    const zone = buildKiiyambiZoneForHouse(topology, grant.obstructingRegionId, grant.side);
    if (zone) zones.push(zone);
  }
  return zones;
}

export function isRegionBlockedForPlayer(
  state: TraditionalOrdinaryState,
  regionId: string,
  participantId = getActiveParticipant(state).participantId
): boolean {
  // Rule 4: Throughout the entire ordinary traversal (outward, return before collection,
  // stone collection, and return after collection), the target class stays forbidden.
  if (state.stone.regionId === regionId) {
    return true;
  }
  const house = state.houses[regionId];
  if (!house) return false;
  return house.ownerId !== participantId;
}

export function resolveResumedOrdinaryTarget(
  houses: Record<string, TraditionalHouseMarkingSpec>,
  completedTargets: string[],
  savedTargetId: string | null
): string | null {
  const completedSet = new Set(completedTargets);
  if (savedTargetId && !houses[savedTargetId] && !completedSet.has(savedTargetId)) {
    return savedTargetId;
  }
  const startIdx = savedTargetId
    ? Math.max(
        0,
        TRADITIONAL_CLASS_SEQUENCE.indexOf(
          savedTargetId as (typeof TRADITIONAL_CLASS_SEQUENCE)[number]
        )
      )
    : 0;
  for (let i = startIdx; i < TRADITIONAL_CLASS_SEQUENCE.length; i++) {
    const candidate = TRADITIONAL_CLASS_SEQUENCE[i];
    if (!houses[candidate] && !completedSet.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

export function isTierFullyBlockedOnCourt(
  state: TraditionalOrdinaryState,
  tierIndex: number,
  participantId = getActiveParticipant(state).participantId
): boolean {
  const tier = getTierSpec(state.topology, tierIndex);
  if (!tier) return true;
  return tier.regionIds.every((id) => isRegionBlockedForPlayer(state, id, participantId));
}

function areIntermediateTiersBlocked(
  state: TraditionalOrdinaryState,
  fromTier: number,
  toTier: number,
  participantId = getActiveParticipant(state).participantId
): boolean {
  if (fromTier === toTier) return true;
  const lo = Math.min(fromTier, toTier) + 1;
  const hi = Math.max(fromTier, toTier) - 1;
  for (let t = lo; t <= hi; t++) {
    if (t >= 0 && t <= 6 && !isTierFullyBlockedOnCourt(state, t, participantId)) {
      return false;
    }
  }
  return true;
}

function cloneState(state: TraditionalOrdinaryState): TraditionalOrdinaryState {
  return {
    ...state,
    blockerConfig: { ...state.blockerConfig },
    participants: state.participants.map((p) => ({
      ...p,
      ownedHouseIds: [...p.ownedHouseIds],
      completedTargetsThisTurn: [...p.completedTargetsThisTurn],
    })),
    houses: { ...state.houses },
    grantsByParticipant: Object.fromEntries(
      Object.entries(state.grantsByParticipant).map(([k, v]) => [k, v.map((g) => ({ ...g }))])
    ),
    activeKiiyambiZones: state.activeKiiyambiZones.map((z) => ({
      ...z,
      center: { ...z.center },
    })),
    stone: { ...state.stone },
    visitedTierHistory: [...state.visitedTierHistory],
    lastVerbalCue: state.lastVerbalCue ? { ...state.lastVerbalCue } : null,
    lastOffEvent: state.lastOffEvent ? { ...state.lastOffEvent } : null,
  };
}

function makeVerbalCue(id: TraditionalVerbalFeedbackId, text: string) {
  return {
    id,
    text,
    timestampMs: Date.now(),
  };
}

function failWithOff(
  baseState: TraditionalOrdinaryState,
  reason: TraditionalOffReason,
  message: string,
  regionId?: string | null,
  point?: Point2D
): TraditionalActionOutcome {
  const next = cloneState(baseState);
  const active = next.participants[next.activeParticipantIndex];
  active.foulsCommitted += 1;
  active.chancesConsumed += 1;
  active.chancesRemaining = Math.max(0, active.chancesRemaining - 1);
  active.changeLegArmed = false;

  // Rule 1: Preserve completed classes, currentTargetRegionId, and previously built houses.
  // Reset only temporary traversal coordinates/stone placement back to START.
  const startAnchor = getStartAnchor(next.topology);
  next.playerX = startAnchor.x;
  next.playerY = startAnchor.y;
  next.currentTierIndex = START_TIER_INDEX;
  next.currentRegionId = null;
  next.lastStance = 'TURN_EXIT';
  next.balanceSway = 0;
  next.isOpenCallAnnounced = false;
  next.visitedTierHistory = [];
  next.stone = {
    location: 'IN_HAND',
    regionId: null,
    x: startAnchor.x,
    y: startAnchor.y,
    zLift: 0,
    rot: 0,
    retrievedThisTraversal: false,
  };

  const offEvent: TraditionalOffEvent = {
    reason,
    participantId: active.participantId,
    participantName: active.displayName,
    verbalCue: 'OFF!',
    message,
    regionId: regionId ?? null,
    point,
  };

  next.lastOffEvent = offEvent;
  next.lastVerbalCue = makeVerbalCue('OFF', `OFF! ${message}`);

  if (active.chancesRemaining > 0) {
    next.phase = 'TOSS_AIM';
    next.statusMessage = `OFF! (${active.displayName}) — ${message} ${active.chancesRemaining} chance(s) left — retry ${active.currentTargetRegionId ?? 'current target'}.`;
  } else {
    next.phase = 'TURN_OFF';
    next.statusMessage = `OFF! (${active.displayName}) — ${message} Ordinary chances exhausted — turn ends.`;
  }

  return {
    state: next,
    legal: false,
    offEvent,
    message: next.statusMessage,
  };
}

export function createTraditionalOrdinaryMatch(
  setup: TraditionalMatchSetup
): TraditionalOrdinaryState {
  const topology = buildTraditionalNineClassTopology();
  const blockerConfig: TraditionalBlockerConfig = {
    ...DEFAULT_TRADITIONAL_BLOCKER_CONFIG,
    ...(setup.blockerConfig ?? {}),
  };
  const agreedChanceAllowance = setup.agreedChanceAllowance ?? 0;

  const houses: Record<string, TraditionalHouseMarkingSpec> = {
    ...(setup.preconfiguredHouses ?? {}),
  };

  const startingLeg: SupportingFoot = setup.startingSupportingLeg ?? 'LEFT';

  const participants: TraditionalParticipantRuntime[] = setup.players.map((p) => {
    const ownedHouseIds = Object.entries(houses)
      .filter(([, h]) => h.ownerId === p.participantId)
      .map(([regId]) => regId);

    const overrideTarget = setup.initialTargetOverrideByPlayer?.[p.participantId];
    const firstTarget =
      overrideTarget && !houses[overrideTarget]
        ? overrideTarget
        : getNextUnclaimedOrdinaryClass(houses, null);

    const allCleared = firstTarget === null;
    const initChances = setup.initialChancesRemainingByPlayer?.[p.participantId];
    const chancesRemaining =
      typeof initChances === 'number'
        ? Math.max(0, Math.min(3, initChances))
        : agreedChanceAllowance;

    return {
      ...p,
      stoneId: p.stoneId ?? 'river_pebble',
      ownedHouseIds,
      currentTargetRegionId: firstTarget,
      completedTargetsThisTurn: [],
      completedAllOrdinary: allCleared,
      readyPending: allCleared,
      supportingLeg: startingLeg,
      changeLegArmed: false,
      withdrawn: Boolean(p.withdrawn),
      foulsCommitted: 0,
      traversalsCompleted: 0,
      chancesRemaining,
      chancesConsumed: 0,
    };
  });

  const activeIdx = Math.max(
    0,
    participants.findIndex((p) => !p.withdrawn)
  );
  const active = participants[activeIdx];

  const grantsByParticipant: Record<string, ActiveKiiyambiGrant[]> = {};
  for (const p of participants) {
    grantsByParticipant[p.participantId] = [];
  }
  for (const item of setup.temporaryKiiyambiGrants ?? []) {
    if (!grantsByParticipant[item.beneficiaryParticipantId]) {
      grantsByParticipant[item.beneficiaryParticipantId] = [];
    }
    grantsByParticipant[item.beneficiaryParticipantId].push({ ...item.grant });
  }

  const activeGrants = grantsByParticipant[active.participantId] ?? [];
  const activeKiiyambiZones = deriveActiveKiiyambiZones(topology, activeGrants);
  const startAnchor = getStartAnchor(topology);

  const initialPhase = active.readyPending ? 'READY_PENDING' : 'TOSS_AIM';
  const targetLabel = active.currentTargetRegionId ?? 'NONE (READY PENDING)';

  return {
    scenarioId: setup.scenarioId,
    topology,
    blockerConfig,
    agreedChanceAllowance,
    participants,
    activeParticipantIndex: activeIdx,
    turnNumber: 1,
    phase: initialPhase,
    houses,
    grantsByParticipant,
    activeKiiyambiZones,
    stone: {
      location: 'IN_HAND',
      regionId: null,
      x: startAnchor.x,
      y: startAnchor.y,
      zLift: 0,
      rot: 0,
      retrievedThisTraversal: false,
    },
    playerX: startAnchor.x,
    playerY: startAnchor.y,
    currentTierIndex: START_TIER_INDEX,
    currentRegionId: null,
    lastStance: 'TURN_EXIT',
    balanceSway: 0,
    isOpenCallAnnounced: false,
    lastVerbalCue: null,
    lastOffEvent: null,
    visitedTierHistory: [],
    aimAngleOffset: 0,
    aimPower: 0.24,
    windX: 0,
    statusMessage: active.readyPending
      ? `${active.displayName} has completed ordinary classes and awaits READY (Phase 09D).`
      : `${active.displayName}'s turn — throw Ekyana into ${targetLabel}.`,
  };
}

export function updateTraditionalBlockerConfig(
  state: TraditionalOrdinaryState,
  patch: Partial<TraditionalBlockerConfig>
): TraditionalOrdinaryState {
  const next = cloneState(state);
  next.blockerConfig = {
    ...next.blockerConfig,
    ...patch,
  };
  return next;
}

export function setTraditionalAimParams(
  state: TraditionalOrdinaryState,
  params: { aimAngleOffset?: number; aimPower?: number; windX?: number }
): TraditionalOrdinaryState {
  const next = cloneState(state);
  if (typeof params.aimAngleOffset === 'number') {
    next.aimAngleOffset = clamp(params.aimAngleOffset, -1, 1);
  }
  if (typeof params.aimPower === 'number') {
    next.aimPower = clamp(params.aimPower, 0.05, 1.0);
  }
  if (typeof params.windX === 'number') {
    next.windX = clamp(params.windX, -0.35, 0.35);
  }
  return next;
}

/**
 * Deterministic power/angle/wind throw trajectory endpoint in normalized court space.
 */
export function computeTraditionalThrowPoint(
  topology: CourtTopologySpec,
  aimAngleOffset: number,
  aimPower: number,
  windX = 0
): Point2D {
  const start = getStartAnchor(topology);
  const topBound = topology.boundsNorm?.top ?? 0.09;
  const bottomBound = topology.boundsNorm?.bottom ?? 0.88;
  const spanY = Math.max(0.4, bottomBound - topBound);

  const clampedPower = clamp(aimPower, 0.04, 1.05);
  const y = bottomBound - (clampedPower - 0.04) * (spanY * 0.99);
  const x = start.x + aimAngleOffset * 0.36 + windX * clampedPower * 0.25;
  return { x, y };
}

/**
 * Recommended clean aim power/angle for any unclaimed class so manual HUD presets or tests can calibrate throws,
 * while retaining manual control error outside safe calibration.
 */
export function computeCleanAimForRegion(
  topology: CourtTopologySpec,
  regionId: string,
  windX = 0
): { aimAngleOffset: number; aimPower: number; center: Point2D } {
  const region = getRegionSpec(topology, regionId);
  const start = getStartAnchor(topology);
  const center = region ? getRegionVisualLabelPoint(region) : { x: 0.5, y: 0.8 };
  const topBound = topology.boundsNorm?.top ?? 0.09;
  const bottomBound = topology.boundsNorm?.bottom ?? 0.88;
  const spanY = Math.max(0.4, bottomBound - topBound);

  const aimPower = clamp((bottomBound - center.y) / (spanY * 0.99) + 0.04, 0.05, 1.0);
  const aimAngleOffset = clamp((center.x - start.x - windX * aimPower * 0.25) / 0.36, -1, 1);
  return { aimAngleOffset, aimPower, center };
}

export function resolveTraditionalStoneThrow(
  state: TraditionalOrdinaryState,
  explicitLandingPoint?: Point2D
): TraditionalActionOutcome {
  const active = getActiveParticipant(state);
  if (state.phase !== 'TOSS_AIM' && state.phase !== 'STONE_FLIGHT') {
    return {
      state,
      legal: false,
      offEvent: state.lastOffEvent,
      message: 'Stone throw is only valid during TOSS_AIM.',
    };
  }
  if (!active.currentTargetRegionId) {
    return {
      state,
      legal: false,
      offEvent: state.lastOffEvent,
      message: 'No unclaimed ordinary target remains; player is READY_PENDING.',
    };
  }

  const landingPoint =
    explicitLandingPoint ??
    computeTraditionalThrowPoint(state.topology, state.aimAngleOffset, state.aimPower, state.windX);

  const landing = evaluateTraditionalStoneLanding(
    state.topology,
    landingPoint,
    active.currentTargetRegionId,
    {
      stoneRadiusNorm: 0.011,
      isReadyExitThrow: false,
    }
  );

  // Move stone onto court visually even on foul so players clearly see where it landed
  const landedState = cloneState(state);
  landedState.stone = {
    location: 'IN_CLASS',
    regionId: landing.landedRegionId,
    x: landingPoint.x,
    y: landingPoint.y,
    zLift: 0,
    rot: 0.25,
    retrievedThisTraversal: false,
  };

  if (landing.verdict === 'LINE_FOUL') {
    return failWithOff(
      landedState,
      'INVALID_THROW_LINE',
      'OFF! Ekyana landed on the line.',
      landing.landedRegionId,
      landingPoint
    );
  }

  if (landing.verdict === 'OUTSIDE_FOUL') {
    return failWithOff(
      landedState,
      'INVALID_THROW_OUTSIDE',
      'Ekyana landed outside the court boundaries.',
      null,
      landingPoint
    );
  }

  if (landing.landedRegionId && landedState.houses[landing.landedRegionId]) {
    const house = landedState.houses[landing.landedRegionId];
    return failWithOff(
      landedState,
      'INVALID_THROW_CONQUERED_HOUSE',
      `Ekyana landed inside conquered house ${landing.landedRegionId} (${house.ownerLabel}).`,
      landing.landedRegionId,
      landingPoint
    );
  }

  if (landing.verdict === 'WRONG_CLASS_FOUL') {
    return failWithOff(
      landedState,
      'INVALID_THROW_WRONG_CLASS',
      `Ekyana landed in ${landing.landedRegionId ?? 'wrong region'} instead of target ${active.currentTargetRegionId}.`,
      landing.landedRegionId,
      landingPoint
    );
  }

  landedState.phase = 'HOP_OUT';
  landedState.balanceSway = 0;
  landedState.isOpenCallAnnounced = false;
  landedState.visitedTierHistory = [];
  landedState.lastOffEvent = null;
  landedState.lastVerbalCue = makeVerbalCue(
    'EKYANA_KYANGE',
    `Ekyana cleanly in ${active.currentTargetRegionId}! Hop out on ${active.supportingLeg} foot.`
  );
  landedState.statusMessage = `Ekyana landed in ${active.currentTargetRegionId}. Begin outward traversal on ${active.supportingLeg} foot.`;

  return {
    state: landedState,
    legal: true,
    offEvent: null,
    message: landedState.statusMessage,
  };
}

export function callTraditionalChangeLeg(
  state: TraditionalOrdinaryState
): TraditionalActionOutcome {
  if (
    state.phase !== 'HOP_OUT' &&
    state.phase !== 'HOP_BACK' &&
    state.phase !== 'FAR_TURNAROUND' &&
    state.phase !== 'TOSS_AIM'
  ) {
    return {
      state,
      legal: false,
      offEvent: state.lastOffEvent,
      message: 'CHANGE LEG is not available in the current phase.',
    };
  }
  const next = cloneState(state);
  const active = next.participants[next.activeParticipantIndex];
  const oppositeLeg: SupportingFoot = active.supportingLeg === 'LEFT' ? 'RIGHT' : 'LEFT';

  // If resting on both feet (START, FAR_TURNAROUND, OWN HOUSE REST, or TWO_FEET_OPEN),
  // calling CHANGE LEG prepares/selects the opposite leg cleanly; when hopping on one foot,
  // it arms the switch for the upcoming landing.
  active.changeLegArmed = true;
  if (
    next.currentTierIndex === START_TIER_INDEX ||
    next.currentTierIndex === FAR_TURN_TIER_INDEX ||
    next.lastStance === 'HOUSE_REST' ||
    next.lastStance === 'TWO_FEET_OPEN'
  ) {
    active.supportingLeg = oppositeLeg;
    active.changeLegArmed = false;
    next.lastVerbalCue = makeVerbalCue(
      'CHANGE_LEG',
      `CHANGE LEG! Standing switch ready — now on ${oppositeLeg} foot.`
    );
    next.statusMessage = `CHANGE LEG! Next hops use ${oppositeLeg} foot.`;
  } else {
    next.lastVerbalCue = makeVerbalCue(
      'CHANGE_LEG',
      `CHANGE LEG! Armed to land next hop on ${oppositeLeg} foot.`
    );
    next.statusMessage = `CHANGE LEG armed — land next single-foot hop on ${oppositeLeg} foot.`;
  }

  return {
    state: next,
    legal: true,
    offEvent: null,
    message: next.statusMessage,
  };
}

export function callTraditionalOpen(state: TraditionalOrdinaryState): TraditionalActionOutcome {
  if (state.phase !== 'HOP_OUT' && state.phase !== 'HOP_BACK') {
    return {
      state,
      legal: false,
      offEvent: state.lastOffEvent,
      message: 'OPEN call applies while approaching paired classes during traversal.',
    };
  }
  const next = cloneState(state);
  next.isOpenCallAnnounced = true;
  next.lastVerbalCue = makeVerbalCue('OPEN', 'OPEN! Two-foot landing ready for paired classes.');
  next.statusMessage = 'OPEN announced — land cleanly on the paired tier.';
  return {
    state: next,
    legal: true,
    offEvent: null,
    message: next.statusMessage,
  };
}

export function applyBalanceAdjustment(
  state: TraditionalOrdinaryState,
  deltaAxis: number
): TraditionalOrdinaryState {
  if (state.phase !== 'HOP_OUT' && state.phase !== 'HOP_BACK') return state;
  const next = cloneState(state);
  next.balanceSway = clamp(next.balanceSway + deltaAxis * 0.16, -0.98, 0.98);
  return next;
}

export function canRetrieveEkyanaHere(state: TraditionalOrdinaryState): boolean {
  if (state.stone.retrievedThisTraversal || state.stone.location !== 'IN_CLASS') return false;
  if (!state.stone.regionId) return false;
  if (state.phase !== 'FAR_TURNAROUND' && state.phase !== 'HOP_BACK') return false;

  const stoneRegion = getRegionSpec(state.topology, state.stone.regionId);
  if (!stoneRegion) return false;
  const stoneTier = stoneRegion.tierIndex;

  // Standing in the free sibling half of the same OPEN tier
  if (
    state.currentTierIndex === stoneTier &&
    state.currentRegionId !== null &&
    state.currentRegionId !== stoneRegion.id
  ) {
    return true;
  }

  // Must be on the far side of the stone tier (e.g., FAR_TURNAROUND or adjacent upper tier),
  // with no unblocked intermediate court tiers separating the player from reaching the stone.
  if (state.currentTierIndex > stoneTier) {
    return areIntermediateTiersBlocked(state, state.currentTierIndex, stoneTier);
  }

  // Also allow retrieval when returning in place from the farthest reachable class
  // (e.g. turned around inside P7 when S1 is an opponent house and S2 holds Ekyana).
  if (
    state.phase === 'HOP_BACK' &&
    state.currentTierIndex < stoneTier &&
    areIntermediateTiersBlocked(state, state.currentTierIndex, FAR_TURN_TIER_INDEX) &&
    areIntermediateTiersBlocked(state, state.currentTierIndex, stoneTier)
  ) {
    return true;
  }

  return false;
}

export function retrieveTraditionalEkyana(
  state: TraditionalOrdinaryState
): TraditionalActionOutcome {
  if (!canRetrieveEkyanaHere(state)) {
    return {
      state,
      legal: false,
      offEvent: state.lastOffEvent,
      message: 'Cannot retrieve Ekyana from this position yet; turn around and stop beside it on return.',
    };
  }

  const next = cloneState(state);
  const retrievedFrom = next.stone.regionId;
  next.stone.location = 'IN_HAND';
  next.stone.retrievedThisTraversal = true;
  next.stone.x = next.playerX;
  next.stone.y = next.playerY;
  next.stone.zLift = 0.08;
  if (next.phase === 'FAR_TURNAROUND') {
    next.phase = 'HOP_BACK';
  }
  next.lastVerbalCue = makeVerbalCue(
    'EKYANA_KYANGE',
    `Picked up Ekyana from ${retrievedFrom}! Complete your return to START.`
  );
  next.statusMessage = `Ekyana retrieved from ${retrievedFrom}. Hop back across remaining classes to START.`;

  return {
    state: next,
    legal: true,
    offEvent: null,
    message: next.statusMessage,
  };
}

export function attemptTraditionalTurnaround(
  state: TraditionalOrdinaryState
): TraditionalActionOutcome {
  if (state.phase !== 'FAR_TURNAROUND') {
    return {
      state,
      legal: false,
      offEvent: state.lastOffEvent,
      message: 'Turnaround only occurs outside the far end beyond S1/S2.',
    };
  }
  const next = cloneState(state);
  next.phase = 'HOP_BACK';
  next.balanceSway = 0;
  next.isOpenCallAnnounced = false;
  next.statusMessage = canRetrieveEkyanaHere(next)
    ? 'Turned around! Pick up Ekyana or hop down toward START.'
    : 'Turned around! Hop back down the court toward START.';
  return {
    state: next,
    legal: true,
    offEvent: null,
    message: next.statusMessage,
  };
}

function getOpenPairCenter(topology: CourtTopologySpec, regionIds: string[]): Point2D {
  const regA = regionIds[0] ? getRegionSpec(topology, regionIds[0]) : undefined;
  const regB = regionIds[1] ? getRegionSpec(topology, regionIds[1]) : undefined;
  if (regA && regB) {
    const ptA = getRegionVisualLabelPoint(regA);
    const ptB = getRegionVisualLabelPoint(regB);
    return { x: (ptA.x + ptB.x) * 0.5, y: (ptA.y + ptB.y) * 0.5 };
  }
  if (regA) return getRegionVisualLabelPoint(regA);
  return { x: 0.5, y: 0.5 };
}

/**
 * Turns the active player 180 degrees IN PLACE inside their farthest reachable court class
 * (e.g. S1/S2 or P7 when S1/S2 are blocked), beginning HOP_BACK without stepping out past S1/S2.
 */
export function turnAroundInCourt(
  state: TraditionalOrdinaryState
): TraditionalActionOutcome {
  if (state.phase === 'FAR_TURNAROUND') {
    return attemptTraditionalTurnaround(state);
  }
  if (
    state.phase !== 'HOP_OUT' ||
    !areIntermediateTiersBlocked(state, state.currentTierIndex, FAR_TURN_TIER_INDEX)
  ) {
    return {
      state,
      legal: false,
      offEvent: state.lastOffEvent,
      message: 'Reach the farthest open class before turning around.',
    };
  }
  const next = cloneState(state);
  next.phase = 'HOP_BACK';
  next.balanceSway = 0;
  next.isOpenCallAnnounced = false;
  next.statusMessage = canRetrieveEkyanaHere(next)
    ? 'Turned around inside far class! Pick up Ekyana or hop back.'
    : 'Turned around inside far class! Hop back toward START.';
  return {
    state: next,
    legal: true,
    offEvent: null,
    message: next.statusMessage,
  };
}

function finalizeReturnToStart(state: TraditionalOrdinaryState): TraditionalActionOutcome {
  const next = cloneState(state);
  const active = next.participants[next.activeParticipantIndex];
  const startAnchor = getStartAnchor(next.topology);

  active.traversalsCompleted += 1;
  if (active.currentTargetRegionId) {
    active.completedTargetsThisTurn.push(active.currentTargetRegionId);
  }

  // Decrement traversal-scoped Kiiyambi grants upon completed round-trip
  const prevGrants = next.grantsByParticipant[active.participantId] ?? [];
  const remainingGrants = prevGrants
    .map((g) =>
      g.duration === 'traversal'
        ? { ...g, remainingTraversals: g.remainingTraversals - 1 }
        : { ...g }
    )
    .filter((g) => g.remainingTraversals > 0);
  next.grantsByParticipant[active.participantId] = remainingGrants;
  next.activeKiiyambiZones = deriveActiveKiiyambiZones(next.topology, remainingGrants);

  const nextTarget = getNextUnclaimedOrdinaryClass(
    next.houses,
    active.currentTargetRegionId
  );

  next.playerX = startAnchor.x;
  next.playerY = startAnchor.y;
  next.currentTierIndex = START_TIER_INDEX;
  next.currentRegionId = null;
  next.lastStance = 'TURN_EXIT';
  next.balanceSway = 0;
  next.isOpenCallAnnounced = false;
  active.changeLegArmed = false;

  next.stone = {
    location: 'IN_HAND',
    regionId: null,
    x: startAnchor.x,
    y: startAnchor.y,
    zLift: 0,
    rot: 0,
    retrievedThisTraversal: false,
  };

  if (nextTarget === null) {
    active.currentTargetRegionId = null;
    active.completedAllOrdinary = true;
    active.readyPending = true;
    next.phase = 'READY_PENDING';
    next.lastVerbalCue = makeVerbalCue(
      'READY_PENDING',
      `${active.displayName} cleared all ordinary targets -> READY_PENDING.`
    );
    next.statusMessage = `${active.displayName} completed all unclaimed ordinary classes and entered READY_PENDING (READY awaits Phase 09D).`;
  } else {
    active.currentTargetRegionId = nextTarget;
    next.phase = 'TOSS_AIM';
    next.lastVerbalCue = makeVerbalCue(
      'EKYANA_KYANGE',
      `Traversal complete! Next target: ${nextTarget}.`
    );
    next.statusMessage = `Completed ${active.completedTargetsThisTurn[active.completedTargetsThisTurn.length - 1]}! Throw Ekyana into ${nextTarget}.`;
  }

  return {
    state: next,
    legal: true,
    offEvent: null,
    message: next.statusMessage,
  };
}

function validateAndConsumeSingleFootLeg(
  active: TraditionalParticipantRuntime,
  requestedLeg: SupportingFoot | undefined,
  point: Point2D,
  regionId: string | null,
  state: TraditionalOrdinaryState
): { ok: true; nextLeg: SupportingFoot } | { ok: false; outcome: TraditionalActionOutcome } {
  const usedLeg = requestedLeg ?? active.supportingLeg;
  if (usedLeg !== active.supportingLeg && !active.changeLegArmed) {
    return {
      ok: false,
      outcome: failWithOff(
        state,
        'UNAUTHORIZED_LEG_SWITCH',
        `Switched from ${active.supportingLeg} foot to ${usedLeg} foot without calling CHANGE LEG!`,
        regionId,
        point
      ),
    };
  }
  return { ok: true, nextLeg: usedLeg };
}

function isOutsideExitAttempt(
  topology: CourtTopologySpec,
  point: Point2D
): 'far_exit_zone' | 'start_zone' | null {
  const left = topology.boundsNorm?.left ?? 0.21;
  const right = topology.boundsNorm?.right ?? 0.79;
  const top = topology.boundsNorm?.top ?? 0.09;
  const bottom = topology.boundsNorm?.bottom ?? 0.88;
  const tol = topology.aspectRatioSpec.lineToleranceNorm ?? topology.aspectRatioSpec.lineWidthNorm;
  if (point.x >= left - 0.16 && point.x <= right + 0.16) {
    if (point.y < top - tol) return 'far_exit_zone';
    if (point.y > bottom + tol) return 'start_zone';
  }
  return null;
}

export function attemptTraditionalStep(
  state: TraditionalOrdinaryState,
  intent: TraditionalLandingIntent
): TraditionalActionOutcome {
  if (
    state.phase !== 'HOP_OUT' &&
    state.phase !== 'FAR_TURNAROUND' &&
    state.phase !== 'HOP_BACK'
  ) {
    return {
      state,
      legal: false,
      offEvent: state.lastOffEvent,
      message: 'Court steps are only evaluated during active traversal phases.',
    };
  }

  const active = getActiveParticipant(state);
  const workingPhase: 'HOP_OUT' | 'HOP_BACK' =
    state.phase === 'FAR_TURNAROUND'
      ? 'HOP_BACK'
      : state.phase;
  const movingForward = workingPhase === 'HOP_OUT';

  // 1. Check explicit or positional Kiiyambi landing outside boundaries
  const grantedRegionIds = (state.grantsByParticipant[active.participantId] ?? [])
    .filter((g) => g.remainingTraversals > 0)
    .map((g) => g.obstructingRegionId);

  const kiiyambiEval = evaluateKiiyambiLanding(state.activeKiiyambiZones, intent.point, {
    isReadyPhase: false,
    grantedRegionIds,
    lineTolerance: state.topology.aspectRatioSpec.lineToleranceNorm,
  });

  if (kiiyambiEval.isInsideArc) {
    const zone = kiiyambiEval.matchedZone!;
    if (!kiiyambiEval.isPermitted) {
      return failWithOff(
        state,
        'UNGRANTED_KIIYAMBI_STEP',
        `Stepped into exterior Kiiyambi zone beside ${zone.attachedRegionId} without an active grant.`,
        zone.attachedRegionId,
        intent.point
      );
    }

    if (intent.stance !== 'KIIYAMBI_ONE_FOOT' && intent.stance !== 'ONE_FOOT') {
      return failWithOff(
        state,
        'ILLEGAL_TWO_FOOT_LANDING',
        `Kiiyambi outside ${zone.attachedRegionId} permits single-foot landing only.`,
        zone.attachedRegionId,
        intent.point
      );
    }

    const legCheck = validateAndConsumeSingleFootLeg(
      active,
      intent.legUsed,
      intent.point,
      zone.attachedRegionId,
      state
    );
    if (!legCheck.ok) return legCheck.outcome;

    const kiiRegion = getRegionSpec(state.topology, zone.attachedRegionId);
    if (!kiiRegion) {
      return failWithOff(state, 'OUTSIDE_COURT_FOUL', 'Invalid Kiiyambi attachment.');
    }
    const targetTier = kiiRegion.tierIndex;

    const validDirection = movingForward
      ? targetTier > state.currentTierIndex
      : targetTier < state.currentTierIndex;
    if (!validDirection) {
      return failWithOff(
        state,
        'WRONG_TARGET_CLASS_STEP',
        `Cannot step onto Kiiyambi beside ${kiiRegion.id} in the wrong traversal direction.`,
        kiiRegion.id,
        intent.point
      );
    }

    if (!areIntermediateTiersBlocked(state, state.currentTierIndex, targetTier)) {
      return failWithOff(
        state,
        'WRONG_TARGET_CLASS_STEP',
        `Skipped an unblocked tier before Kiiyambi (${kiiRegion.id}).`,
        kiiRegion.id,
        intent.point
      );
    }

    // Returning past Ekyana without retrieving
    if (!movingForward && !state.stone.retrievedThisTraversal && state.stone.regionId) {
      const stoneReg = getRegionSpec(state.topology, state.stone.regionId);
      if (stoneReg && targetTier < stoneReg.tierIndex) {
        return failWithOff(
          state,
          'FORGOT_EKYANA_ON_EXIT',
          `Bypassed Ekyana in ${stoneReg.id} without retrieving it first.`,
          kiiRegion.id,
          intent.point
        );
      }
    }

    const next = cloneState(state);
    const nextActive = next.participants[next.activeParticipantIndex];
    nextActive.supportingLeg = legCheck.nextLeg;
    nextActive.changeLegArmed = false;

    const tierSpan = Math.abs(targetTier - state.currentTierIndex);
    const swayImpulse =
      tierSpan >= 2
        ? (next.windX * 0.4 + (tierSpan - 1) * 0.22) * (zone.side === 'left' ? -1 : 1)
        : next.windX * 0.25;
    next.balanceSway = next.balanceSway * 0.72 + swayImpulse;
    if (Math.abs(next.balanceSway) > 1.0) {
      return failWithOff(
        next,
        'BALANCE_FALL_OFF',
        'Lost balance landing on outside Kiiyambi foot.',
        kiiRegion.id,
        intent.point
      );
    }

    next.phase = workingPhase;
    next.currentTierIndex = targetTier;
    next.currentRegionId = kiiRegion.id;
    next.playerX = intent.point.x;
    next.playerY = intent.point.y;
    next.lastStance = 'KIIYAMBI_ONE_FOOT';
    next.isOpenCallAnnounced = false;
    next.visitedTierHistory.push(targetTier);
    next.lastVerbalCue = makeVerbalCue(
      'KIIYAMBI',
      `Used granted Kiiyambi (${legCheck.nextLeg} foot) outside ${kiiRegion.id}.`
    );
    next.statusMessage = `Kiiyambi single-foot landing beside ${kiiRegion.id} (${legCheck.nextLeg} foot).`;

    return {
      state: next,
      legal: true,
      offEvent: null,
      message: next.statusMessage,
    };
  }

  // 2. Check outside perimeter exits (FAR TURNAROUND on HOP_OUT, EXIT START on HOP_BACK)
  let hit = evaluateTopologyRegionHit(state.topology, intent.point);
  if (intent.stance === 'TWO_FEET_OPEN' && (hit.isOnLine || !hit.insideRegion)) {
    const leftFootPt: Point2D = { x: intent.point.x - 0.135, y: intent.point.y };
    const rightFootPt: Point2D = { x: intent.point.x + 0.135, y: intent.point.y };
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
      hit = isRegionBlockedForPlayer(state, rightHit.region.id) ? rightHit : leftHit;
    }
  }
  const exitZoneHit =
    !hit.insideRegion && !hit.isOnLine ? isOutsideExitAttempt(state.topology, intent.point) : null;

  if (intent.stance === 'TURN_EXIT' || exitZoneHit !== null) {
    if (movingForward && (exitZoneHit === 'far_exit_zone' || intent.intendedRegionIds?.includes('far_exit_zone'))) {
      if (!areIntermediateTiersBlocked(state, state.currentTierIndex, FAR_TURN_TIER_INDEX)) {
        return failWithOff(
          state,
          'WRONG_TARGET_CLASS_STEP',
          'Cannot exit to far turnaround while open court classes remain ahead.',
          null,
          intent.point
        );
      }

      const farAnchor = getFarExitAnchor(state.topology);
      const next = cloneState(state);
      next.phase = 'FAR_TURNAROUND';
      next.currentTierIndex = FAR_TURN_TIER_INDEX;
      next.currentRegionId = null;
      next.playerX = farAnchor.x;
      next.playerY = farAnchor.y;
      next.lastStance = 'TURN_EXIT';
      next.balanceSway = 0;
      next.isOpenCallAnnounced = false;
      next.statusMessage = canRetrieveEkyanaHere(next)
        ? 'Reached far turnaround! Retrieve Ekyana or turn around to begin return.'
        : 'Reached far turnaround! Turn around to begin your return.';
      return {
        state: next,
        legal: true,
        offEvent: null,
        message: next.statusMessage,
      };
    }

    if (!movingForward && (exitZoneHit === 'start_zone' || intent.intendedRegionIds?.includes('start_zone'))) {
      if (!state.stone.retrievedThisTraversal && state.stone.location === 'IN_CLASS') {
        return failWithOff(
          state,
          'FORGOT_EKYANA_ON_EXIT',
          `Exited the court without retrieving Ekyana from ${state.stone.regionId}.`,
          state.stone.regionId,
          intent.point
        );
      }
      if (!areIntermediateTiersBlocked(state, state.currentTierIndex, START_TIER_INDEX)) {
        return failWithOff(
          state,
          'WRONG_TARGET_CLASS_STEP',
          'Cannot exit to START while unblocked return classes remain.',
          null,
          intent.point
        );
      }
      return finalizeReturnToStart(state);
    }
  }

  // 3. Chalk boundary / diagonal line contact fouls
  if (hit.isOnLine) {
    return failWithOff(
      state,
      'BOUNDARY_LINE_CONTACT',
      `Stepped on chalk boundary line${hit.nearestSegmentId ? ` (${hit.nearestSegmentId})` : ''}.`,
      hit.region?.id ?? null,
      intent.point
    );
  }

  // 4. Outside court without granted Kiiyambi or valid exit
  if (!hit.insideRegion || !hit.region) {
    return failWithOff(
      state,
      'OUTSIDE_COURT_FOUL',
      'Landed outside the court perimeter without a valid Kiiyambi grant.',
      null,
      intent.point
    );
  }

  const region = hit.region;

  // 5. Forbidden stone target class throughout ENTIRE traversal (before AND after Ekyana pickup — Rule 4)
  if (state.stone.regionId === region.id) {
    return failWithOff(
      state,
      'STEPPED_ON_STONE_CLASS',
      state.stone.retrievedThisTraversal
        ? `Stepped inside ${region.id} after collecting Ekyana — the thrown class remains forbidden for the entire traversal.`
        : `Stepped inside ${region.id} while Ekyana is still sitting there.`,
      region.id,
      intent.point
    );
  }

  // 6. House ownership restrictions (Opponent & Withdrawn Protected Houses forbidden; Own House legal)
  const house = state.houses[region.id];
  const isOwnHouse = Boolean(house && house.ownerId === active.participantId);
  if (house && !isOwnHouse) {
    const desc = house.isProtectedLoserHouse
      ? `Protected house ${region.id} (${house.ownerLabel}) cannot be entered.`
      : `Opponent house ${region.id} (${house.ownerLabel}) cannot be entered.`;
    return failWithOff(state, 'ILLEGAL_HOUSE_ENTRY', desc, region.id, intent.point);
  }

  // 7. Validate route direction & skipped tiers
  const validDirection = movingForward
    ? region.tierIndex > state.currentTierIndex
    : region.tierIndex < state.currentTierIndex;
  if (!validDirection) {
    return failWithOff(
      state,
      'WRONG_TARGET_CLASS_STEP',
      `${region.id} (tier ${region.tierIndex}) is not ahead in the ${movingForward ? 'outward' : 'return'} sequence.`,
      region.id,
      intent.point
    );
  }

  if (!areIntermediateTiersBlocked(state, state.currentTierIndex, region.tierIndex)) {
    return failWithOff(
      state,
      'WRONG_TARGET_CLASS_STEP',
      `Skipped an open unblocked class before reaching ${region.id}.`,
      region.id,
      intent.point
    );
  }

  // On return, cannot hop past Ekyana toward START without retrieving it first
  if (!movingForward && !state.stone.retrievedThisTraversal && state.stone.regionId) {
    const stoneReg = getRegionSpec(state.topology, state.stone.regionId);
    if (stoneReg && region.tierIndex < stoneReg.tierIndex) {
      return failWithOff(
        state,
        'FORGOT_EKYANA_ON_EXIT',
        `Bypassed Ekyana in ${stoneReg.id} on return without picking it up.`,
        region.id,
        intent.point
      );
    }
  }

  // 8. Validate stance: Own-house rest, OPEN paired tier, or ordinary single-foot class
  const tierSpec = getTierSpec(state.topology, region.tierIndex);
  const isOpenTier = Boolean(tierSpec?.isOpenSection);
  const tierRegions = tierSpec?.regionIds ?? [region.id];
  const openRegionsInTier = tierRegions.filter((id) => !isRegionBlockedForPlayer(state, id));

  let resolvedStance: HopStance = intent.stance;
  let nextSupportingLeg = active.supportingLeg;
  let nextChangeLegArmed = active.changeLegArmed;
  let resetsBalance = false;
  let nextVerbal: { id: TraditionalVerbalFeedbackId; text: string } | null = null;

  if (intent.stance === 'HOUSE_REST') {
    if (!isOwnHouse) {
      return failWithOff(
        state,
        'ILLEGAL_TWO_FOOT_LANDING',
        `Cannot rest on two feet inside ${region.id} — only your own conquered house permits resting.`,
        region.id,
        intent.point
      );
    }
    resetsBalance = true;
    nextVerbal = makeVerbalCue('MY_HOUSE', `Resting safely on two feet inside own house ${region.id}.`);
  } else if (isOpenTier) {
    if (openRegionsInTier.length === 2) {
      // Unobstructed OPEN tier (P4/P5 or S1/S2): both halves open -> TWO_FEET_OPEN required unless own house allows HOUSE_REST above
      if (intent.stance === 'ONE_FOOT') {
        return failWithOff(
          state,
          'ILLEGAL_OPEN_POSTURE',
          `Paired section ${tierRegions.join('/')} is completely open and requires OPEN two-foot landing.`,
          region.id,
          intent.point
        );
      }
      if (intent.stance !== 'TWO_FEET_OPEN') {
        return failWithOff(
          state,
          'ILLEGAL_OPEN_POSTURE',
          `Unexpected posture ${intent.stance} at open pair ${tierRegions.join('/')}.`,
          region.id,
          intent.point
        );
      }
      if (
        state.blockerConfig.ordinaryOpenCallRequirement === 'REQUIRED_PENDING_OWNER' &&
        !state.isOpenCallAnnounced &&
        !intent.calledOpen
      ) {
        return failWithOff(
          state,
          'MISSING_OPEN_CALL',
          `Call OPEN! before straddling ${tierRegions.join('/')}.`,
          region.id,
          intent.point
        );
      }
      resolvedStance = 'TWO_FEET_OPEN';
      resetsBalance = true;
      nextVerbal = makeVerbalCue('OPEN', `OPEN! Straddled ${tierRegions.join(' & ')} cleanly.`);
    } else {
      // Restricted OPEN tier (1 half blocked by stone or opponent/withdrawn house) — Blocker B4 isolated toggle!
      const freeHalf = openRegionsInTier[0] ?? region.id;
      if (intent.stance === 'TWO_FEET_OPEN') {
        if (state.blockerConfig.restrictedOpenPosture === 'SINGLE_FOOT_ONLY_PROVISIONAL') {
          return failWithOff(
            state,
            'ILLEGAL_OPEN_POSTURE',
            `Restricted OPEN (${tierRegions.join('/')}) allows single-foot landing only on ${freeHalf}.`,
            region.id,
            intent.point
          );
        }
        if (
          state.blockerConfig.ordinaryOpenCallRequirement === 'REQUIRED_PENDING_OWNER' &&
          !state.isOpenCallAnnounced &&
          !intent.calledOpen
        ) {
          return failWithOff(
            state,
            'MISSING_OPEN_CALL',
            `Call OPEN! before two-foot landing on ${freeHalf}.`,
            region.id,
            intent.point
          );
        }
        resolvedStance = 'TWO_FEET_OPEN';
        resetsBalance = true;
        nextVerbal = makeVerbalCue('OPEN', `Restricted OPEN (2-foot mode) on ${freeHalf}.`);
      } else if (intent.stance === 'ONE_FOOT') {
        const legCheck = validateAndConsumeSingleFootLeg(
          active,
          intent.legUsed,
          intent.point,
          region.id,
          state
        );
        if (!legCheck.ok) return legCheck.outcome;
        nextSupportingLeg = legCheck.nextLeg;
        nextChangeLegArmed = false;
        resolvedStance = 'ONE_FOOT';
      } else {
        return failWithOff(
          state,
          'ILLEGAL_OPEN_POSTURE',
          `Invalid posture ${intent.stance} at restricted OPEN ${freeHalf}.`,
          region.id,
          intent.point
        );
      }
    }
  } else {
    // Standard single-class region (P1, P2, P3, P6, P7)
    if (intent.stance === 'TWO_FEET_OPEN') {
      return failWithOff(
        state,
        'ILLEGAL_TWO_FOOT_LANDING',
        `Two-foot OPEN landing is not allowed on single class ${region.id}.`,
        region.id,
        intent.point
      );
    }
    const legCheck = validateAndConsumeSingleFootLeg(
      active,
      intent.legUsed,
      intent.point,
      region.id,
      state
    );
    if (!legCheck.ok) return legCheck.outcome;
    nextSupportingLeg = legCheck.nextLeg;
    nextChangeLegArmed = false;
    resolvedStance = 'ONE_FOOT';
  }

  // 9. Apply consecutive-leap balance demand on single-leg hops
  const next = cloneState(state);
  const nextActive = next.participants[next.activeParticipantIndex];
  nextActive.supportingLeg = nextSupportingLeg;
  nextActive.changeLegArmed = nextChangeLegArmed;

  if (resetsBalance) {
    next.balanceSway = 0;
  } else {
    const tierSpan = Math.abs(region.tierIndex - state.currentTierIndex);
    const sideBias = region.side === 'left' ? -0.14 : region.side === 'right' ? 0.14 : 0.08;
    const leapSway =
      tierSpan >= 2 ? (tierSpan - 1) * 0.24 + sideBias + next.windX * 0.45 : next.windX * 0.28;
    next.balanceSway = next.balanceSway * 0.72 + leapSway;
    if (Math.abs(next.balanceSway) > 1.0) {
      return failWithOff(
        next,
        'BALANCE_FALL_OFF',
        `Lost single-foot balance on ${tierSpan >= 2 ? `${tierSpan}-tier leap into ` : ''}${region.id}.`,
        region.id,
        intent.point
      );
    }
  }

  const centeredOpenPt =
    resolvedStance === 'TWO_FEET_OPEN' && isOpenTier && openRegionsInTier.length === 2 && tierSpec
      ? getOpenPairCenter(state.topology, tierSpec.regionIds)
      : null;

  next.phase = workingPhase;
  next.currentTierIndex = region.tierIndex;
  next.currentRegionId = region.id;
  next.playerX = centeredOpenPt ? centeredOpenPt.x : intent.point.x;
  next.playerY = centeredOpenPt ? centeredOpenPt.y : intent.point.y;
  next.lastStance = resolvedStance;
  next.isOpenCallAnnounced = false;
  next.visitedTierHistory.push(region.tierIndex);
  next.lastOffEvent = null;
  if (nextVerbal) {
    next.lastVerbalCue = makeVerbalCue(nextVerbal.id, nextVerbal.text);
  }

  const canPick = canRetrieveEkyanaHere(next);
  next.statusMessage = canPick
    ? `Landed in ${region.id}. Retrieve Ekyana from ${next.stone.regionId} before hopping past!`
    : `Landed cleanly in ${region.id} (${resolvedStance === 'TWO_FEET_OPEN' ? '2 feet OPEN' : resolvedStance === 'HOUSE_REST' ? 'Own House 2 feet' : `${nextActive.supportingLeg} foot`}).`;

  return {
    state: next,
    legal: true,
    offEvent: null,
    message: next.statusMessage,
  };
}

export function advanceTraditionalTurn(
  state: TraditionalOrdinaryState
): TraditionalOrdinaryState {
  const next = cloneState(state);
  const leaving = next.participants[next.activeParticipantIndex];

  // Clear 'turn'-duration grants on turn end, while preserving leaving player's ordinary progression (Rule 1)
  const keptGrants = (next.grantsByParticipant[leaving.participantId] ?? []).filter(
    (g) => g.duration !== 'turn' && g.remainingTraversals > 0
  );
  next.grantsByParticipant[leaving.participantId] = keptGrants;
  leaving.changeLegArmed = false;

  const count = next.participants.length;
  let nextIdx = next.activeParticipantIndex;
  for (let offset = 1; offset <= count; offset++) {
    const candidateIdx = (next.activeParticipantIndex + offset) % count;
    if (!next.participants[candidateIdx].withdrawn) {
      nextIdx = candidateIdx;
      break;
    }
  }

  next.activeParticipantIndex = nextIdx;
  next.turnNumber += 1;

  const incoming = next.participants[nextIdx];
  incoming.chancesRemaining = next.agreedChanceAllowance;
  incoming.changeLegArmed = false;

  let resumedTarget: string | null = null;
  if (!incoming.readyPending) {
    resumedTarget = resolveResumedOrdinaryTarget(
      next.houses,
      incoming.completedTargetsThisTurn,
      incoming.currentTargetRegionId
    );
    incoming.currentTargetRegionId = resumedTarget;
    if (resumedTarget === null) {
      incoming.completedAllOrdinary = true;
      incoming.readyPending = true;
    }
  }

  const startAnchor = getStartAnchor(next.topology);
  next.playerX = startAnchor.x;
  next.playerY = startAnchor.y;
  next.currentTierIndex = START_TIER_INDEX;
  next.currentRegionId = null;
  next.lastStance = 'TURN_EXIT';
  next.balanceSway = 0;
  next.isOpenCallAnnounced = false;
  next.visitedTierHistory = [];
  next.lastOffEvent = null;

  next.stone = {
    location: 'IN_HAND',
    regionId: null,
    x: startAnchor.x,
    y: startAnchor.y,
    zLift: 0,
    rot: 0,
    retrievedThisTraversal: false,
  };

  next.activeKiiyambiZones = deriveActiveKiiyambiZones(
    next.topology,
    next.grantsByParticipant[incoming.participantId] ?? []
  );

  next.phase = incoming.readyPending ? 'READY_PENDING' : 'TOSS_AIM';
  next.statusMessage = incoming.readyPending
    ? `${incoming.displayName} awaits READY phase (Phase 09D).`
    : `${incoming.displayName}'s turn #${next.turnNumber} — resume ordinary throw at ${resumedTarget}.`;

  return next;
}

/**
 * Generates contextual step candidates (legal moves + explicit pickup/turnaround/exit options)
 * for manual dev UI controls and deterministic AI/test drivers. Does NOT auto-play moves for the player.
 */
export function getTraditionalStepCandidates(
  state: TraditionalOrdinaryState
): TraditionalStepCandidate[] {
  const candidates: TraditionalStepCandidate[] = [];
  const active = getActiveParticipant(state);

  if (state.phase === 'FAR_TURNAROUND') {
    if (canRetrieveEkyanaHere(state) && state.stone.regionId) {
      candidates.push({
        id: 'pickup_ekyana',
        label: `Retrieve Ekyana (${state.stone.regionId})`,
        kind: 'PICKUP_EKYANA',
        regionIds: [state.stone.regionId],
        tierIndex: state.currentTierIndex,
        stance: 'TURN_EXIT',
        requiresConsecutiveLeapCount: 0,
        landingPoint: { x: state.stone.x, y: state.stone.y },
        isLegal: true,
      });
    }
    const farAnchor = getFarExitAnchor(state.topology);
    candidates.push({
      id: 'far_turn_complete',
      label: 'Turn Around (Start Return)',
      kind: 'FAR_TURN',
      regionIds: [],
      tierIndex: FAR_TURN_TIER_INDEX,
      stance: 'TURN_EXIT',
      requiresConsecutiveLeapCount: 0,
      landingPoint: farAnchor,
      isLegal: true,
    });
    return candidates;
  }

  if (state.phase !== 'HOP_OUT' && state.phase !== 'HOP_BACK') {
    return candidates;
  }

  const movingForward = state.phase === 'HOP_OUT';

  if (!movingForward && canRetrieveEkyanaHere(state) && state.stone.regionId) {
    candidates.push({
      id: 'pickup_ekyana',
      label: `Retrieve Ekyana (${state.stone.regionId})`,
      kind: 'PICKUP_EKYANA',
      regionIds: [state.stone.regionId],
      tierIndex: state.currentTierIndex,
      stance: 'ONE_FOOT',
      requiresConsecutiveLeapCount: 0,
      landingPoint: { x: state.stone.x, y: state.stone.y },
      isLegal: true,
    });
  }

  // Evaluate candidate court tiers strictly ahead in current direction
  for (const tier of state.topology.outboundTiers) {
    const inDir = movingForward
      ? tier.tierIndex > state.currentTierIndex
      : tier.tierIndex < state.currentTierIndex;
    if (!inDir) continue;
    if (!areIntermediateTiersBlocked(state, state.currentTierIndex, tier.tierIndex)) {
      continue;
    }

    if (!movingForward && !state.stone.retrievedThisTraversal && state.stone.regionId) {
      const stoneReg = getRegionSpec(state.topology, state.stone.regionId);
      if (stoneReg && tier.tierIndex < stoneReg.tierIndex) continue;
    }

    const tierSpan = Math.max(0, Math.abs(tier.tierIndex - state.currentTierIndex) - 1);
    const openIds = tier.regionIds.filter((id) => !isRegionBlockedForPlayer(state, id));

    if (tier.isOpenSection) {
      if (openIds.length === 2) {
        const splitPt = getOpenPairCenter(state.topology, tier.regionIds);
        candidates.push({
          id: `open_${tier.regionIds.join('_')}`,
          label: `OPEN ${tier.regionIds.join('/')} (2 Feet)`,
          kind: 'OPEN_SPLIT',
          regionIds: [...tier.regionIds],
          tierIndex: tier.tierIndex,
          stance: 'TWO_FEET_OPEN',
          requiresConsecutiveLeapCount: tierSpan,
          landingPoint: splitPt,
          isLegal: true,
        });
      } else if (openIds.length === 1) {
        const freeId = openIds[0];
        const freeReg = getRegionSpec(state.topology, freeId);
        const pt = freeReg ? getRegionVisualLabelPoint(freeReg) : { x: 0.5, y: 0.5 };
        const isOwn = state.houses[freeId]?.ownerId === active.participantId;
        if (isOwn) {
          candidates.push({
            id: `own_rest_${freeId}`,
            label: `Rest Own House ${freeId} (2 Feet)`,
            kind: 'OWN_HOUSE_REST',
            regionIds: [freeId],
            tierIndex: tier.tierIndex,
            stance: 'HOUSE_REST',
            requiresConsecutiveLeapCount: tierSpan,
            landingPoint: pt,
            isLegal: true,
          });
        }
        const restrictedStance: HopStance =
          state.blockerConfig.restrictedOpenPosture === 'TWO_FEET_PENDING_OWNER'
            ? 'TWO_FEET_OPEN'
            : 'ONE_FOOT';
        candidates.push({
          id: `restricted_open_${freeId}`,
          label:
            restrictedStance === 'TWO_FEET_OPEN'
              ? `Restricted OPEN ${freeId} (2 Feet)`
              : `Hop ${freeId} (${active.supportingLeg} Foot)`,
          kind: 'CLASS_SINGLE',
          regionIds: [freeId],
          tierIndex: tier.tierIndex,
          stance: restrictedStance,
          requiresConsecutiveLeapCount: tierSpan,
          landingPoint: pt,
          isLegal: true,
        });
      }
      // Also surface own-house rest if player owns one half of a 2-open pair
      for (const id of openIds) {
        if (openIds.length === 2 && state.houses[id]?.ownerId === active.participantId) {
          const ownReg = getRegionSpec(state.topology, id);
          if (ownReg) {
            candidates.push({
              id: `own_rest_${id}`,
              label: `Rest Own House ${id} (2 Feet)`,
              kind: 'OWN_HOUSE_REST',
              regionIds: [id],
              tierIndex: tier.tierIndex,
              stance: 'HOUSE_REST',
              requiresConsecutiveLeapCount: tierSpan,
              landingPoint: getRegionVisualLabelPoint(ownReg),
              isLegal: true,
            });
          }
        }
      }
    } else if (openIds.length === 1) {
      const regId = openIds[0];
      const reg = getRegionSpec(state.topology, regId);
      if (reg) {
        const pt = getRegionVisualLabelPoint(reg);
        const isOwn = state.houses[regId]?.ownerId === active.participantId;
        if (isOwn) {
          candidates.push({
            id: `own_rest_${regId}`,
            label: `Rest Own House ${regId} (2 Feet)`,
            kind: 'OWN_HOUSE_REST',
            regionIds: [regId],
            tierIndex: tier.tierIndex,
            stance: 'HOUSE_REST',
            requiresConsecutiveLeapCount: tierSpan,
            landingPoint: pt,
            isLegal: true,
          });
        }
        candidates.push({
          id: `hop_${regId}`,
          label: `Hop ${regId}${tierSpan >= 1 ? ` (Skip ${tierSpan})` : ''} (${active.supportingLeg})`,
          kind: 'CLASS_SINGLE',
          regionIds: [regId],
          tierIndex: tier.tierIndex,
          stance: 'ONE_FOOT',
          requiresConsecutiveLeapCount: tierSpan,
          landingPoint: pt,
          isLegal: true,
        });
      }
    }

    // Granted Kiiyambi exterior semicircles on this tier
    for (const zone of state.activeKiiyambiZones) {
      if (!tier.regionIds.includes(zone.attachedRegionId)) continue;
      const pt: Point2D = {
        x: zone.center.x + zone.outwardNormalX * (zone.radiusNormX * 0.56),
        y: zone.center.y,
      };
      candidates.push({
        id: `kiiyambi_${zone.id}`,
        label: `Kiiyambi outside ${zone.attachedRegionId} (${active.supportingLeg})`,
        kind: 'KIIYAMBI_SIDE',
        regionIds: [zone.attachedRegionId],
        tierIndex: tier.tierIndex,
        stance: 'KIIYAMBI_ONE_FOOT',
        requiresConsecutiveLeapCount: tierSpan,
        landingPoint: pt,
        isLegal: true,
        kiiyambiZoneId: zone.id,
      });
    }
  }

  // Far exit turnaround candidate when outbound & remaining tiers ahead are blocked
  if (
    movingForward &&
    areIntermediateTiersBlocked(state, state.currentTierIndex, FAR_TURN_TIER_INDEX)
  ) {
    const farAnchor = getFarExitAnchor(state.topology);
    candidates.push({
      id: 'far_exit_turnaround',
      label: 'Exit Far End & Turn Around',
      kind: 'FAR_TURN',
      regionIds: ['far_exit_zone'],
      tierIndex: FAR_TURN_TIER_INDEX,
      stance: 'TURN_EXIT',
      requiresConsecutiveLeapCount: Math.max(0, 6 - state.currentTierIndex),
      landingPoint: farAnchor,
      isLegal: true,
    });
  }

  // Start exit candidate when returning & stone retrieved & remaining tiers down to start are blocked
  if (
    !movingForward &&
    (state.stone.retrievedThisTraversal || state.stone.location !== 'IN_CLASS') &&
    areIntermediateTiersBlocked(state, state.currentTierIndex, START_TIER_INDEX)
  ) {
    const startAnchor = getStartAnchor(state.topology);
    candidates.push({
      id: 'exit_start_complete',
      label: 'Exit Start (Complete Traversal)',
      kind: 'EXIT_START',
      regionIds: ['start_zone'],
      tierIndex: START_TIER_INDEX,
      stance: 'TURN_EXIT',
      requiresConsecutiveLeapCount: Math.max(0, state.currentTierIndex),
      landingPoint: startAnchor,
      isLegal: true,
    });
  }

  return candidates;
}

export function buildTraditionalCourtRenderData(
  state: TraditionalOrdinaryState
): TraditionalCourtPreviewRenderData {
  const active = getActiveParticipant(state);
  const candidates = getTraditionalStepCandidates(state);
  const highlightSet = new Set<string>();
  for (const c of candidates) {
    for (const id of c.regionIds) {
      if (id !== 'far_exit_zone' && id !== 'start_zone') {
        highlightSet.add(id);
      }
    }
  }

  return {
    topology: state.topology,
    regionHouses: state.houses,
    kiiyambiZones: state.activeKiiyambiZones,
    highlightRegionIds: Array.from(highlightSet),
    targetRegionId: active.currentTargetRegionId,
    showStartAndExitMarkers: true,
  };
}

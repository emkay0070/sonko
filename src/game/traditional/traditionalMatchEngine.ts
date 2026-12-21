import {
  buildKiiyambiZoneForHouse,
  buildTraditionalNineClassTopology,
  type CourtTopologySpec,
  evaluateTraditionalBackwardClaim,
  type KiiyambiZoneSpec,
  type Point2D,
  type TraditionalHouseMarkingSpec,
} from '../architecture/courtTopology';
import type { ActiveKiiyambiGrant, KiiyambiGrantDuration } from '../architecture/rulesetRegistry';
import {
  DEFAULT_MATCH_BLOCKER_CONFIG,
  type KiiyambiRequestRecord,
  type MatchActionOutcome,
  type MatchBlockerConfig,
  type MatchCompletionResult,
  type MatchParticipantRecord,
  type MatchRankingEntry,
  type TraditionalMatchScenarioSetup,
  type TraditionalMatchState,
} from './matchTypes';
import {
  createTraditionalOrdinaryMatch,
  getNextUnclaimedOrdinaryClass,
  resolveResumedOrdinaryTarget,
} from './traditionalSonkoEngine';
import { createTraditionalReadyState } from './traditionalReadyEngine';
import type { TraditionalOrdinaryState } from './types';
import type { TraditionalReadyState } from './readyTypes';

export const TOTAL_TRADITIONAL_CLASSES = 9;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getFarExitAnchor(topology: CourtTopologySpec): Point2D {
  return (
    topology.anchorZones.find((z) => z.kind === 'far_exit_zone')?.center ?? {
      x: 0.5,
      y: 0.035,
    }
  );
}

export function getActiveMatchParticipant(state: TraditionalMatchState): MatchParticipantRecord {
  return state.participants[state.activeParticipantIndex] ?? state.participants[0];
}

function syncKiiyambiZonesIntoOrdinary(
  ordinary: TraditionalOrdinaryState,
  topology: CourtTopologySpec
): TraditionalOrdinaryState {
  const active = ordinary.participants[ordinary.activeParticipantIndex] ?? ordinary.participants[0];
  const grants = ordinary.grantsByParticipant[active.participantId] ?? [];
  const zones: KiiyambiZoneSpec[] = [];
  for (const g of grants) {
    if (g.remainingTraversals <= 0) continue;
    const z = buildKiiyambiZoneForHouse(topology, g.obstructingRegionId, g.side);
    if (z) zones.push(z);
  }
  return { ...ordinary, activeKiiyambiZones: zones };
}

function buildOrdinaryForActive(
  state: Pick<
    TraditionalMatchState,
    'topology' | 'participants' | 'activeParticipantIndex' | 'houses' | 'config' | 'turnNumber'
  >,
  preservedGrants?: Record<string, ActiveKiiyambiGrant[]>
): TraditionalOrdinaryState {
  const activeMatch = state.participants[state.activeParticipantIndex];
  const ordered = [
    activeMatch,
    ...state.participants.filter((_, i) => i !== state.activeParticipantIndex),
  ];

  const ord = createTraditionalOrdinaryMatch({
    scenarioId: 'clean_court',
    players: ordered,
    preconfiguredHouses: { ...state.houses },
    agreedChanceAllowance: state.config.ordinaryChanceAllowance,
    blockerConfig: state.config.ordinaryBlockers,
  });

  const byId = new Map(state.participants.map((p) => [p.participantId, p]));
  ord.participants = ord.participants.map((op) => {
    const mp = byId.get(op.participantId);
    if (!mp) return op;
    const completed = [...mp.completedOrdinaryTargets];
    const alreadyReady = mp.completedAllOrdinary || mp.readyQualified;
    const resumedTarget = alreadyReady
      ? null
      : resolveResumedOrdinaryTarget(state.houses, completed, mp.ordinaryTargetRegionId);
    const allCleared = alreadyReady || resumedTarget === null;
    const chances =
      mp.participantId === activeMatch.participantId
        ? mp.ordinaryChancesRemaining
        : state.config.ordinaryChanceAllowance;
    return {
      ...op,
      currentTargetRegionId: resumedTarget,
      completedTargetsThisTurn: completed,
      completedAllOrdinary: allCleared,
      readyPending: allCleared,
      supportingLeg: mp.supportingLeg,
      chancesRemaining: Math.max(0, Math.min(3, chances)),
    };
  });

  const ordActive = ord.participants[ord.activeParticipantIndex] ?? ord.participants[0];
  ord.phase = ordActive.readyPending ? 'READY_PENDING' : 'TOSS_AIM';
  ord.statusMessage = ordActive.readyPending
    ? `${ordActive.displayName} has completed ordinary classes and awaits READY.`
    : `${ordActive.displayName}'s turn — throw Ekyana into ${ordActive.currentTargetRegionId}.`;

  const grantsByParticipant: Record<string, ActiveKiiyambiGrant[]> = {};
  for (const p of state.participants) {
    const existing = preservedGrants?.[p.participantId] ?? [];
    grantsByParticipant[p.participantId] = existing
      .filter((g) => g.remainingTraversals > 0)
      .map((g) => ({ ...g }));
  }

  return syncKiiyambiZonesIntoOrdinary(
    {
      ...ord,
      turnNumber: state.turnNumber,
      grantsByParticipant,
    },
    state.topology
  );
}

function buildReadyForActive(
  state: Pick<
    TraditionalMatchState,
    'topology' | 'participants' | 'activeParticipantIndex' | 'houses' | 'config'
  >
): TraditionalReadyState {
  const active = state.participants[state.activeParticipantIndex];
  const ordered = [
    active,
    ...state.participants.filter((_, i) => i !== state.activeParticipantIndex),
  ];

  return createTraditionalReadyState({
    scenarioId: 'ready_clean_court',
    players: ordered,
    preconfiguredHouses: { ...state.houses },
    config: {
      agreedChanceAllowance: state.config.agreedChanceAllowance,
      chanceAccountingMode: state.config.chanceAccountingMode,
      completionVariant: state.config.readyCompletionVariant,
      ...(state.config.readyBlockers ?? {}),
    },
    initialChancesRemaining:
      state.config.chancePoolMode === 'SHARED_POOL_PROVISIONAL'
        ? active.sharedChancesRemaining
        : active.readyChancesRemaining,
    initialPhase: 'READY_PREP_AIM',
    initialVisibilityMode: 'FULL_SIGHT',
  });
}

function cloneMatchState(state: TraditionalMatchState): TraditionalMatchState {
  return {
    ...state,
    config: { ...state.config },
    participants: state.participants.map((p) => ({
      ...p,
      ownedHouseIds: [...p.ownedHouseIds],
      completedOrdinaryTargets: [...p.completedOrdinaryTargets],
    })),
    houses: { ...state.houses },
    ordinary: {
      ...state.ordinary,
      houses: { ...state.houses },
      participants: state.ordinary.participants.map((p) => ({
        ...p,
        ownedHouseIds: [...p.ownedHouseIds],
        completedTargetsThisTurn: [...p.completedTargetsThisTurn],
      })),
      grantsByParticipant: Object.fromEntries(
        Object.entries(state.ordinary.grantsByParticipant).map(([k, v]) => [
          k,
          v.map((g) => ({ ...g })),
        ])
      ),
      activeKiiyambiZones: state.ordinary.activeKiiyambiZones.map((z) => ({
        ...z,
        center: { ...z.center },
      })),
    },
    ready: state.ready
      ? {
          ...state.ready,
          houses: { ...state.houses },
          participants: state.ready.participants.map((p) => ({
            ...p,
            ownedHouseIds: [...p.ownedHouseIds],
          })),
        }
      : null,
    houseBuilding: state.houseBuilding
      ? {
          ...state.houseBuilding,
          lastThrowPoint: state.houseBuilding.lastThrowPoint
            ? { ...state.houseBuilding.lastThrowPoint }
            : null,
        }
      : null,
    kiiyambiRequests: state.kiiyambiRequests.map((r) => ({ ...r })),
    completion: state.completion
      ? {
          ...state.completion,
          winnerIds: [...state.completion.winnerIds],
          rankings: state.completion.rankings.map((r) => ({
            ...r,
            ownedHouseIds: [...r.ownedHouseIds],
          })),
        }
      : null,
  };
}

function deriveOwnedIds(
  houses: Record<string, TraditionalHouseMarkingSpec>,
  participantId: string
): string[] {
  return Object.entries(houses)
    .filter(([, h]) => h.ownerId === participantId)
    .map(([regId]) => regId);
}

/**
 * Compute backward over-shoulder throw landing point from outside far end (y ~ 0.035)
 * back into the court (y increases toward START y ~ 0.88).
 */
export function computeBackwardHouseThrowPoint(
  topology: CourtTopologySpec,
  throwAngleOffset: number,
  throwPower: number
): Point2D {
  const far = getFarExitAnchor(topology);
  const topBound = topology.boundsNorm?.top ?? 0.09;
  const bottomBound = topology.boundsNorm?.bottom ?? 0.88;
  const spanY = bottomBound - topBound;
  const clampedPower = clamp(throwPower, 0.05, 1.25);
  const y = topBound + clampedPower * spanY;
  const x = far.x + throwAngleOffset * 0.36;
  return { x, y };
}

/**
 * Evaluate documented victory & ranking rules (Section 10):
 * 1. Only 1 eligible player remaining -> LAST_PLAYER_STANDING immediately (regardless of houses).
 * 2. All 9 houses built -> rank eligible players only by house count descending;
 *    equal highest eligible totals constitute a draw (no default tiebreaker).
 * 3. Withdrawn players are excluded from winning even if they hold the most houses.
 */
export function evaluateMatchCompletion(
  state: TraditionalMatchState
): MatchCompletionResult | null {
  const eligible = state.participants.filter((p) => !p.withdrawn);
  const totalHousesClaimed = Object.keys(state.houses).length;

  const buildRankings = (winnerSet: Set<string>): MatchRankingEntry[] => {
    const eligibleSorted = [...eligible].sort(
      (a, b) => b.ownedHouseIds.length - a.ownedHouseIds.length
    );
    const rankedEligible: MatchRankingEntry[] = [];
    let currentRank = 1;
    for (let i = 0; i < eligibleSorted.length; i++) {
      const p = eligibleSorted[i];
      if (i > 0 && p.ownedHouseIds.length < eligibleSorted[i - 1].ownedHouseIds.length) {
        currentRank = i + 1;
      }
      rankedEligible.push({
        participantId: p.participantId,
        displayName: p.displayName,
        initial: p.initial,
        color: p.color,
        houseCount: p.ownedHouseIds.length,
        ownedHouseIds: [...p.ownedHouseIds],
        eligible: true,
        withdrawn: false,
        rank: currentRank,
        isWinner: winnerSet.has(p.participantId),
      });
    }
    const withdrawnEntries: MatchRankingEntry[] = state.participants
      .filter((p) => p.withdrawn)
      .sort((a, b) => b.ownedHouseIds.length - a.ownedHouseIds.length)
      .map((p) => ({
        participantId: p.participantId,
        displayName: p.displayName,
        initial: p.initial,
        color: p.color,
        houseCount: p.ownedHouseIds.length,
        ownedHouseIds: [...p.ownedHouseIds],
        eligible: false,
        withdrawn: true,
        rank: null,
        isWinner: false,
      }));
    return [...rankedEligible, ...withdrawnEntries];
  };

  if (eligible.length === 1) {
    const sole = eligible[0];
    const winnerSet = new Set([sole.participantId]);
    return {
      reason: 'LAST_PLAYER_STANDING',
      winnerIds: [sole.participantId],
      isDraw: false,
      totalHousesClaimed,
      rankings: buildRankings(winnerSet),
      summaryMessage: `${sole.displayName} wins as the last eligible player remaining!`,
    };
  }

  if (totalHousesClaimed >= TOTAL_TRADITIONAL_CLASSES && eligible.length > 0) {
    const maxHouses = Math.max(...eligible.map((p) => p.ownedHouseIds.length));
    const topPlayers = eligible.filter((p) => p.ownedHouseIds.length === maxHouses);
    const winnerIds = topPlayers.map((p) => p.participantId);
    const isDraw = topPlayers.length > 1;
    const names = topPlayers.map((p) => p.displayName).join(' & ');
    return {
      reason: isDraw ? 'ALL_NINE_CLAIMED_DRAW' : 'ALL_NINE_CLAIMED_WINNER',
      winnerIds,
      isDraw,
      totalHousesClaimed,
      rankings: buildRankings(new Set(winnerIds)),
      summaryMessage: isDraw
        ? `All 9 houses claimed — Draw between ${names} (${maxHouses} houses each).`
        : `All 9 houses claimed — ${names} wins with ${maxHouses} eligible house(s)!`,
    };
  }

  return null;
}

export function createTraditionalMatchState(
  setup: TraditionalMatchScenarioSetup
): TraditionalMatchState {
  const topology = buildTraditionalNineClassTopology();
  const config: MatchBlockerConfig = {
    ...DEFAULT_MATCH_BLOCKER_CONFIG,
    ...(setup.config ?? {}),
  };
  const houses: Record<string, TraditionalHouseMarkingSpec> = {
    ...(setup.preconfiguredHouses ?? {}),
  };

  const initialTarget = getNextUnclaimedOrdinaryClass(houses, null);
  const participants: MatchParticipantRecord[] = setup.players.map((p) => {
    const ownedHouseIds = deriveOwnedIds(houses, p.participantId);
    const allCleared = initialTarget === null;
    return {
      ...p,
      stoneId: p.stoneId ?? 'river_pebble',
      withdrawn: Boolean(p.withdrawn),
      ownedHouseIds,
      nextTurnStartStage: allCleared ? 'READY' : 'ORDINARY',
      ordinaryTargetRegionId: initialTarget,
      completedOrdinaryTargets: [],
      completedAllOrdinary: allCleared,
      readyQualified: allCleared,
      supportingLeg: 'LEFT',
      ordinaryChancesRemaining: config.ordinaryChanceAllowance,
      readyChancesRemaining: config.agreedChanceAllowance,
      sharedChancesRemaining: config.agreedChanceAllowance,
      houseBuildingChancesRemaining:
        typeof setup.initialHouseChancesRemaining === 'number'
          ? Math.max(0, Math.min(3, setup.initialHouseChancesRemaining))
          : config.agreedChanceAllowance,
      totalHousesClaimed: ownedHouseIds.length,
      invalidBackwardThrows: 0,
    };
  });

  let activeParticipantIndex = setup.initialActivePlayerId
    ? participants.findIndex((p) => p.participantId === setup.initialActivePlayerId)
    : participants.findIndex((p) => !p.withdrawn);
  if (activeParticipantIndex < 0) activeParticipantIndex = 0;

  const active = participants[activeParticipantIndex];
  const initialStage = setup.initialStage ?? 'ORDINARY';
  if (initialStage === 'READY' || initialStage === 'HOUSE_BUILDING') {
    active.completedAllOrdinary = true;
    active.readyQualified = true;
    active.nextTurnStartStage = 'READY';
    active.ordinaryTargetRegionId = null;
  }

  const base: TraditionalMatchState = {
    scenarioId: setup.scenarioId,
    topology,
    config,
    participants,
    activeParticipantIndex,
    turnNumber: 1,
    stage: initialStage,
    houses,
    ordinary: {} as TraditionalOrdinaryState,
    ready: null,
    houseBuilding: null,
    kiiyambiRequests: [],
    nextKiiyambiRequestId: 1,
    completion: null,
    statusMessage: `${active.displayName}'s turn.`,
  };

  base.ordinary = buildOrdinaryForActive(base);
  if (initialStage === 'READY') {
    base.ready = buildReadyForActive(base);
    base.statusMessage = `${active.displayName} is in READY phase.`;
  } else if (initialStage === 'HOUSE_BUILDING') {
    const chances =
      config.chancePoolMode === 'SHARED_POOL_PROVISIONAL'
        ? active.sharedChancesRemaining
        : active.houseBuildingChancesRemaining;
    base.houseBuilding = {
      activeParticipantId: active.participantId,
      throwAngleOffset: 0,
      throwPower: 0.45,
      stoneInHand: true,
      lastThrowPoint: null,
      lastVerdict: null,
      lastRegionId: null,
      chancesRemaining: chances,
      statusMessage: `${active.displayName}: throw Ekyana backwards from far end into an unclaimed class.`,
    };
    base.statusMessage = base.houseBuilding.statusMessage;
  } else {
    const nextTarget = getNextUnclaimedOrdinaryClass(houses, null);
    base.statusMessage = nextTarget
      ? `${active.displayName}'s ordinary turn — target ${nextTarget}.`
      : `${active.displayName} has no unclaimed ordinary classes left — ready for READY.`;
  }

  return base;
}

export function updateMatchBlockerConfig(
  state: TraditionalMatchState,
  patch: Partial<MatchBlockerConfig>
): TraditionalMatchState {
  const next = cloneMatchState(state);
  next.config = { ...next.config, ...patch };
  if (patch.ordinaryChanceAllowance !== undefined) {
    const ordAllowance = next.config.ordinaryChanceAllowance;
    next.participants = next.participants.map((p) => ({
      ...p,
      ordinaryChancesRemaining: ordAllowance,
    }));
    next.ordinary = {
      ...next.ordinary,
      agreedChanceAllowance: ordAllowance,
      participants: next.ordinary.participants.map((op) => ({
        ...op,
        chancesRemaining: ordAllowance,
      })),
    };
  }
  return next;
}

export function setBackwardThrowParams(
  state: TraditionalMatchState,
  params: { throwAngleOffset?: number; throwPower?: number }
): TraditionalMatchState {
  if (state.stage !== 'HOUSE_BUILDING' || !state.houseBuilding) return state;
  const next = cloneMatchState(state);
  if (typeof params.throwAngleOffset === 'number') {
    next.houseBuilding!.throwAngleOffset = clamp(params.throwAngleOffset, -0.95, 0.95);
  }
  if (typeof params.throwPower === 'number') {
    next.houseBuilding!.throwPower = clamp(params.throwPower, 0.05, 1.2);
  }
  return next;
}

/**
 * Sync an updated Phase 09C ordinary state back into the match wrapper.
 */
export function syncOrdinaryIntoMatch(
  state: TraditionalMatchState,
  ordinary: TraditionalOrdinaryState
): TraditionalMatchState {
  const next = cloneMatchState(state);
  next.ordinary = syncKiiyambiZonesIntoOrdinary(
    { ...ordinary, houses: { ...next.houses } },
    next.topology
  );
  const byId = new Map(ordinary.participants.map((p) => [p.participantId, p]));
  const activeId = next.participants[next.activeParticipantIndex]?.participantId;
  for (const mp of next.participants) {
    const op = byId.get(mp.participantId);
    if (!op) continue;
    mp.ordinaryTargetRegionId = op.currentTargetRegionId;
    mp.completedOrdinaryTargets = [...op.completedTargetsThisTurn];
    mp.completedAllOrdinary = op.completedAllOrdinary;
    mp.supportingLeg = op.supportingLeg;
    if (mp.participantId === activeId) {
      mp.ordinaryChancesRemaining = op.chancesRemaining;
    }
    if (op.readyPending) {
      mp.readyQualified = true;
      mp.completedAllOrdinary = true;
      mp.nextTurnStartStage = 'READY';
    }
  }
  if (ordinary.phase === 'READY_PENDING') {
    next.statusMessage = `${getActiveMatchParticipant(next).displayName} cleared ordinary play — proceed to READY.`;
  } else {
    next.statusMessage = ordinary.statusMessage;
  }
  return next;
}

/**
 * Sync an updated Phase 09D READY state back into the match wrapper.
 */
export function syncReadyIntoMatch(
  state: TraditionalMatchState,
  ready: TraditionalReadyState
): TraditionalMatchState {
  const next = cloneMatchState(state);
  next.ready = { ...ready, houses: { ...next.houses } };
  const active = next.participants[next.activeParticipantIndex];
  const rActive = ready.participants[ready.activeParticipantIndex];
  if (rActive) {
    active.completedAllOrdinary = true;
    active.readyQualified = rActive.readyQualified || active.readyQualified;
    active.readyChancesRemaining = rActive.chancesRemaining;
    if (next.config.chancePoolMode === 'SHARED_POOL_PROVISIONAL') {
      active.sharedChancesRemaining = rActive.chancesRemaining;
    }
    if (
      ready.phase === 'READY_TURN_ENDED' ||
      rActive.requiresReadyRestartNextTurn ||
      ready.phase === 'HOUSE_BUILDING_PENDING'
    ) {
      active.nextTurnStartStage = 'READY';
    }
  }
  if (ready.phase === 'HOUSE_BUILDING_PENDING') {
    next.statusMessage = `${active.displayName} completed READY — proceed to backward house building!`;
  } else {
    next.statusMessage = ready.statusMessage;
  }
  return next;
}

export function transitionMatchToReady(state: TraditionalMatchState): MatchActionOutcome {
  if (state.stage === 'MATCH_COMPLETE') {
    return { state, legal: false, message: 'Match is already complete.' };
  }
  const next = cloneMatchState(state);
  const active = next.participants[next.activeParticipantIndex];
  active.completedAllOrdinary = true;
  active.readyQualified = true;
  active.nextTurnStartStage = 'READY';
  active.ordinaryTargetRegionId = null;
  next.stage = 'READY';
  next.houseBuilding = null;
  next.ready = buildReadyForActive(next);
  // Cancel any pending ordinary Kiiyambi requests since Kiiyambi is forbidden in READY
  for (const req of next.kiiyambiRequests) {
    if (req.status === 'PENDING') {
      req.status = 'CANCELLED';
      req.reason = 'Forbidden during READY';
    }
  }
  next.statusMessage = `${active.displayName} entered READY phase (no Kiiyambi permitted).`;
  return { state: next, legal: true, message: next.statusMessage };
}

export function transitionMatchToHouseBuilding(state: TraditionalMatchState): MatchActionOutcome {
  if (state.stage === 'MATCH_COMPLETE') {
    return { state, legal: false, message: 'Match is already complete.' };
  }
  const next = cloneMatchState(state);
  const active = next.participants[next.activeParticipantIndex];
  active.completedAllOrdinary = true;
  active.readyQualified = true;
  active.nextTurnStartStage = 'READY';
  const chances =
    next.config.chancePoolMode === 'SHARED_POOL_PROVISIONAL'
      ? active.sharedChancesRemaining
      : active.houseBuildingChancesRemaining;
  active.houseBuildingChancesRemaining = chances;
  next.stage = 'HOUSE_BUILDING';
  next.ready = null;
  next.houseBuilding = {
    activeParticipantId: active.participantId,
    throwAngleOffset: 0,
    throwPower: 0.45,
    stoneInHand: true,
    lastThrowPoint: null,
    lastVerdict: null,
    lastRegionId: null,
    chancesRemaining: chances,
    statusMessage: `${active.displayName}: throw Ekyana backwards from outside the far end.`,
  };
  next.statusMessage = next.houseBuilding.statusMessage;
  return { state: next, legal: true, message: next.statusMessage };
}

/**
 * Rotate turn to next eligible (non-withdrawn) player.
 * Preserves each player's ordinary progression, READY qualification, and house ownership (TRC-01 Rules 1-3).
 */
export function rotateMatchTurn(state: TraditionalMatchState): TraditionalMatchState {
  const next = cloneMatchState(state);
  const completion = evaluateMatchCompletion(next);
  if (completion) {
    next.stage = 'MATCH_COMPLETE';
    next.completion = completion;
    next.houseBuilding = null;
    next.ready = null;
    next.statusMessage = completion.summaryMessage;
    return next;
  }

  const leaving = next.participants[next.activeParticipantIndex];
  const keptGrants: Record<string, ActiveKiiyambiGrant[]> = {};
  for (const [pid, list] of Object.entries(next.ordinary.grantsByParticipant)) {
    keptGrants[pid] =
      pid === leaving.participantId
        ? list.filter((g) => g.duration !== 'turn' && g.remainingTraversals > 0)
        : list.filter((g) => g.remainingTraversals > 0);
  }

  // Find next non-withdrawn player
  let nextIdx = next.activeParticipantIndex;
  for (let offset = 1; offset <= next.participants.length; offset++) {
    const candidate = (next.activeParticipantIndex + offset) % next.participants.length;
    if (!next.participants[candidate].withdrawn) {
      nextIdx = candidate;
      break;
    }
  }

  next.activeParticipantIndex = nextIdx;
  next.turnNumber += 1;
  const incoming = next.participants[nextIdx];
  incoming.ordinaryChancesRemaining = next.config.ordinaryChanceAllowance;
  incoming.readyChancesRemaining = next.config.agreedChanceAllowance;
  incoming.sharedChancesRemaining = next.config.agreedChanceAllowance;
  incoming.houseBuildingChancesRemaining = next.config.agreedChanceAllowance;

  // Cancel stale pending Kiiyambi requests from previous turn
  for (const req of next.kiiyambiRequests) {
    if (req.status === 'PENDING') {
      req.status = 'CANCELLED';
      req.reason = 'Turn rotated';
    }
  }

  next.ordinary = buildOrdinaryForActive(next, keptGrants);
  const ordIncoming = next.ordinary.participants[0];
  if (ordIncoming) {
    incoming.ordinaryTargetRegionId = ordIncoming.currentTargetRegionId;
    incoming.completedAllOrdinary = ordIncoming.completedAllOrdinary;
    if (ordIncoming.readyPending) {
      incoming.readyQualified = true;
      incoming.nextTurnStartStage = 'READY';
    }
  }

  if (incoming.readyQualified || incoming.nextTurnStartStage === 'READY') {
    incoming.readyQualified = true;
    incoming.completedAllOrdinary = true;
    incoming.nextTurnStartStage = 'READY';
    next.stage = 'READY';
    next.ready = buildReadyForActive(next);
    next.houseBuilding = null;
    next.statusMessage = `Turn #${next.turnNumber}: ${incoming.displayName} resumes at READY from P1.`;
  } else {
    next.stage = 'ORDINARY';
    next.ready = null;
    next.houseBuilding = null;
    const target = incoming.ordinaryTargetRegionId;
    next.statusMessage = `Turn #${next.turnNumber}: ${incoming.displayName}'s ordinary turn (target: ${target ?? 'none'}).`;
  }

  return next;
}

/**
 * Backward over-the-shoulder throw from outside the far end to build a house (Section 6 + TRC-01 Rule 3).
 * - Valid landing in an unclaimed class builds a house with personal marking, resets that player's ordinary cycle, and ENDS the turn.
 * - Line, outside, or already-owned landing (including own house) is OFF:
 *   - Consumes 1 chance, preserves READY qualification & built houses, resets READY traversal.
 *   - If chances remain: immediately restarts READY from P1 (never allows direct house rethrow without repeating READY).
 *   - If chances are exhausted: ends turn; on next turn the player restarts READY from P1 (never returns to ordinary progression).
 */
export function resolveBackwardHouseThrow(
  state: TraditionalMatchState,
  explicitLandingPoint?: Point2D
): MatchActionOutcome {
  if (state.stage !== 'HOUSE_BUILDING' || !state.houseBuilding) {
    return {
      state,
      legal: false,
      message: 'Backward house-building throw is only available during HOUSE_BUILDING.',
    };
  }

  const landingPoint =
    explicitLandingPoint ??
    computeBackwardHouseThrowPoint(
      state.topology,
      state.houseBuilding.throwAngleOffset,
      state.houseBuilding.throwPower
    );

  const ownedIds = Object.keys(state.houses);
  const claimEval = evaluateTraditionalBackwardClaim(
    state.topology,
    landingPoint,
    ownedIds,
    { stoneRadiusNorm: 0.011 }
  );

  const next = cloneMatchState(state);
  const active = next.participants[next.activeParticipantIndex];
  const hb = next.houseBuilding!;
  hb.lastThrowPoint = landingPoint;
  hb.lastVerdict = claimEval.verdict;
  hb.lastRegionId = claimEval.regionId;
  hb.stoneInHand = false;

  if (claimEval.verdict === 'CLAIMABLE' && claimEval.regionId) {
    const regionId = claimEval.regionId;
    next.houses[regionId] = {
      ownerId: active.participantId,
      ownerLabel: active.displayName,
      initial: active.initial,
      symbol: active.symbol,
      stencil: active.stencil,
      color: active.color,
      accentColor: active.accentColor,
      isProtectedLoserHouse: false,
    };
    active.ownedHouseIds = deriveOwnedIds(next.houses, active.participantId);
    active.totalHousesClaimed = active.ownedHouseIds.length;
    // Completed cycle resets only this player's ordinary cycle for their future turn
    active.nextTurnStartStage = 'ORDINARY';
    active.readyQualified = false;
    active.completedAllOrdinary = false;
    active.completedOrdinaryTargets = [];
    active.ordinaryTargetRegionId = getNextUnclaimedOrdinaryClass(next.houses, null);

    const completion = evaluateMatchCompletion(next);
    if (completion) {
      next.stage = 'MATCH_COMPLETE';
      next.completion = completion;
      next.houseBuilding = null;
      next.statusMessage = `${active.displayName} claimed ${regionId}! ${completion.summaryMessage}`;
      return {
        state: next,
        legal: true,
        claimedRegionId: regionId,
        turnRotated: false,
        matchCompleted: true,
        message: next.statusMessage,
      };
    }

    const rotated = rotateMatchTurn(next);
    rotated.statusMessage = `${active.displayName} built house ${regionId}! Turn passes to ${getActiveMatchParticipant(rotated).displayName}.`;
    return {
      state: rotated,
      legal: true,
      claimedRegionId: regionId,
      turnRotated: true,
      matchCompleted: false,
      message: rotated.statusMessage,
    };
  }

  // Invalid backward throw -> OFF! Consume 1 chance, preserve READY qualification & houses
  active.invalidBackwardThrows += 1;
  const remaining = Math.max(0, hb.chancesRemaining - 1);
  hb.chancesRemaining = remaining;
  active.houseBuildingChancesRemaining = remaining;
  if (next.config.chancePoolMode === 'SHARED_POOL_PROVISIONAL') {
    active.sharedChancesRemaining = remaining;
    active.readyChancesRemaining = remaining;
  }
  active.readyQualified = true;
  active.completedAllOrdinary = true;
  active.nextTurnStartStage = 'READY';

  const foulReason =
    claimEval.verdict === 'LINE_FOUL'
      ? 'touched a chalk line'
      : claimEval.verdict === 'ALREADY_OWNED_FOUL'
        ? `landed in already-owned house ${claimEval.regionId} (${next.houses[claimEval.regionId!]?.ownerLabel})`
        : claimEval.verdict === 'UNCLAIMABLE_FOUL'
          ? 'landed in an unclaimable region'
          : 'landed outside the court';

  if (remaining > 0) {
    // TRC-01 Rule 3: Immediately restart READY from P1 (no direct house rethrow without repeating READY)
    next.houseBuilding = null;
    next.stage = 'READY';
    next.ready = buildReadyForActive(next);
    for (const req of next.kiiyambiRequests) {
      if (req.status === 'PENDING') {
        req.status = 'CANCELLED';
        req.reason = 'Restarted READY after failed house throw';
      }
    }
    const restartMsg = `OFF! Backward throw ${foulReason}. ${remaining} chance(s) left — restart READY from P1!`;
    next.ready.statusMessage = restartMsg;
    next.statusMessage = restartMsg;
    return {
      state: next,
      legal: false,
      claimedRegionId: null,
      turnRotated: false,
      message: restartMsg,
    };
  }

  // Chances exhausted — preserve READY qualification & restart READY from P1 on next turn (never ordinary P1)
  const rotated = rotateMatchTurn(next);
  rotated.statusMessage = `OFF! Backward throw ${foulReason} — no chances left. ${active.displayName} keeps READY qualification and will restart READY from P1 on next turn. Turn passes to ${getActiveMatchParticipant(rotated).displayName}.`;
  return {
    state: rotated,
    legal: false,
    claimedRegionId: null,
    turnRotated: true,
    message: rotated.statusMessage,
  };
}

/**
 * Voluntary Kiiyambi request during ordinary play (Section 8).
 * Strictly forbidden in READY, against unclaimed/own houses, or against withdrawn owners.
 */
export function requestKiiyambi(
  state: TraditionalMatchState,
  obstructingRegionId: string,
  side: 'left' | 'right',
  duration: KiiyambiGrantDuration = state.config.defaultKiiyambiDuration
): MatchActionOutcome {
  if (state.stage !== 'ORDINARY') {
    return {
      state,
      legal: false,
      message:
        state.stage === 'READY'
          ? 'Kiiyambi assistance is strictly forbidden during READY.'
          : 'Kiiyambi can only be requested during ordinary traversal.',
    };
  }

  const requester = getActiveMatchParticipant(state);
  const house = state.houses[obstructingRegionId];
  if (!house) {
    return { state, legal: false, message: `${obstructingRegionId} is not a conquered house.` };
  }
  if (house.ownerId === requester.participantId) {
    return { state, legal: false, message: `You own ${obstructingRegionId}; no Kiiyambi needed.` };
  }
  const owner = state.participants.find((p) => p.participantId === house.ownerId);
  if (!owner || owner.withdrawn || house.isProtectedLoserHouse) {
    return {
      state,
      legal: false,
      message: `Withdrawn player's protected house (${obstructingRegionId}) cannot grant Kiiyambi.`,
    };
  }

  const next = cloneMatchState(state);
  const req: KiiyambiRequestRecord = {
    id: `kii_req_${next.nextKiiyambiRequestId++}`,
    requesterParticipantId: requester.participantId,
    ownerParticipantId: owner.participantId,
    obstructingRegionId,
    side,
    duration,
    status: 'PENDING',
  };
  next.kiiyambiRequests.push(req);
  next.statusMessage = `${requester.displayName} requested Kiiyambi (${side}, ${duration}) beside ${owner.displayName}'s house ${obstructingRegionId}.`;
  return { state: next, legal: true, message: next.statusMessage };
}

/**
 * House owner responds to a pending Kiiyambi request (accept or refuse).
 */
export function respondToKiiyambiRequest(
  state: TraditionalMatchState,
  requestId: string,
  accept: boolean
): MatchActionOutcome {
  const next = cloneMatchState(state);
  const req = next.kiiyambiRequests.find((r) => r.id === requestId);
  if (!req || req.status !== 'PENDING') {
    return { state, legal: false, message: 'No matching pending Kiiyambi request found.' };
  }
  if (next.stage !== 'ORDINARY') {
    req.status = 'CANCELLED';
    req.reason = 'No longer in ordinary traversal';
    return { state: next, legal: false, message: 'Kiiyambi cannot be granted outside ordinary play.' };
  }

  const owner = next.participants.find((p) => p.participantId === req.ownerParticipantId);
  if (!owner || owner.withdrawn) {
    req.status = 'CANCELLED';
    req.reason = 'Owner has withdrawn';
    return { state: next, legal: false, message: 'Withdrawn players cannot grant Kiiyambi.' };
  }

  if (!accept) {
    req.status = 'REFUSED';
    req.reason = 'Owner declined voluntary assistance';
    next.statusMessage = `${owner.displayName} refused Kiiyambi beside ${req.obstructingRegionId}. Requester must hop the legal route or may withdraw.`;
    return { state: next, legal: true, message: next.statusMessage };
  }

  req.status = 'ACCEPTED';
  const existing = next.ordinary.grantsByParticipant[req.requesterParticipantId] ?? [];
  const grant: ActiveKiiyambiGrant = {
    grantorParticipantId: owner.participantId,
    obstructingRegionId: req.obstructingRegionId,
    side: req.side,
    duration: req.duration,
    remainingTraversals: 1,
  };
  const nextList = next.config.allowMultipleSimultaneousKiiyambi
    ? [
        ...existing.filter((g) => g.obstructingRegionId !== req.obstructingRegionId),
        grant,
      ]
    : [grant];
  next.ordinary.grantsByParticipant[req.requesterParticipantId] = nextList;
  next.ordinary = syncKiiyambiZonesIntoOrdinary(next.ordinary, next.topology);
  next.statusMessage = `${owner.displayName} GRANTED Kiiyambi (${req.side}, ${req.duration}) beside ${req.obstructingRegionId} (single-foot landing outside boundary only).`;
  return { state: next, legal: true, message: next.statusMessage };
}

/**
 * Permanent voluntary withdrawal (Section 10):
 * - Disqualifies player from winning regardless of house count
 * - Protects all of their houses as loser-marked forbidden landing zones
 * - Cancels pending Kiiyambi grants/requests from/to them
 * - Awards immediate LAST_PLAYER_STANDING victory if only 1 eligible player remains
 */
export function withdrawParticipant(
  state: TraditionalMatchState,
  participantId: string
): MatchActionOutcome {
  if (state.stage === 'MATCH_COMPLETE') {
    return { state, legal: false, message: 'Match is already complete.' };
  }
  const next = cloneMatchState(state);
  const targetIdx = next.participants.findIndex((p) => p.participantId === participantId);
  if (targetIdx < 0) {
    return { state, legal: false, message: 'Participant not found.' };
  }
  const player = next.participants[targetIdx];
  if (player.withdrawn) {
    return { state, legal: false, message: `${player.displayName} has already withdrawn.` };
  }

  player.withdrawn = true;

  // Mark all conquered houses as protected loser houses
  for (const [regId, house] of Object.entries(next.houses)) {
    if (house.ownerId === participantId) {
      next.houses[regId] = {
        ...house,
        ownerLabel: `${player.displayName} (Withdrawn)`,
        isProtectedLoserHouse: true,
      };
    }
  }

  // Cancel any pending Kiiyambi requests involving withdrawn player & strip grants granted by them
  for (const req of next.kiiyambiRequests) {
    if (
      req.status === 'PENDING' &&
      (req.ownerParticipantId === participantId || req.requesterParticipantId === participantId)
    ) {
      req.status = 'CANCELLED';
      req.reason = 'Participant withdrew permanently';
    }
  }
  for (const pid of Object.keys(next.ordinary.grantsByParticipant)) {
    next.ordinary.grantsByParticipant[pid] = next.ordinary.grantsByParticipant[pid].filter(
      (g) => g.grantorParticipantId !== participantId
    );
  }
  next.ordinary.houses = { ...next.houses };
  next.ordinary.participants = next.ordinary.participants.map((op) =>
    op.participantId === participantId ? { ...op, withdrawn: true } : op
  );
  next.ordinary = syncKiiyambiZonesIntoOrdinary(next.ordinary, next.topology);

  const completion = evaluateMatchCompletion(next);
  if (completion) {
    next.stage = 'MATCH_COMPLETE';
    next.completion = completion;
    next.houseBuilding = null;
    next.ready = null;
    next.statusMessage = `${player.displayName} withdrew. ${completion.summaryMessage}`;
    return {
      state: next,
      legal: true,
      matchCompleted: true,
      message: next.statusMessage,
    };
  }

  if (targetIdx === next.activeParticipantIndex) {
    const rotated = rotateMatchTurn(next);
    rotated.statusMessage = `${player.displayName} withdrew permanently (houses protected). Turn passes to ${getActiveMatchParticipant(rotated).displayName}.`;
    return {
      state: rotated,
      legal: true,
      turnRotated: true,
      message: rotated.statusMessage,
    };
  }

  next.statusMessage = `${player.displayName} withdrew permanently. Their ${player.ownedHouseIds.length} house(s) remain protected and forbidden.`;
  return { state: next, legal: true, message: next.statusMessage };
}

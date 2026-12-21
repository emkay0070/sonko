import type { Point2D } from '../architecture/courtTopology';
import { getRegionVisualLabelPoint } from '../architecture/courtTopology';
import { computeBackwardHouseThrowPoint } from './traditionalMatchEngine';
import type { KiiyambiRequestRecord, TraditionalMatchState } from './matchTypes';
import type { ReadyPerceptionSnapshot, ReadyPhase } from './readyTypes';
import type { TraditionalOrdinaryState, TraditionalStepCandidate } from './types';
import { computeCleanAimForRegion, getTraditionalStepCandidates } from './traditionalSonkoEngine';

/**
 * Lightweight deterministic pseudo-random helper so tests can seed bot scatter reliably.
 */
export function seededJitter(seed: number, amplitude: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  const frac = s - Math.floor(s);
  return (frac * 2 - 1) * amplitude;
}

/**
 * Rules-fair bot decision for Ordinary play:
 * Only picks from legally exposed step candidates or aims with human-like scatter.
 */
export function decideBotOrdinaryThrowAim(
  state: TraditionalOrdinaryState,
  seed: number
): { aimAngleOffset: number; aimPower: number } {
  const active = state.participants[state.activeParticipantIndex] ?? state.participants[0];
  if (!active?.currentTargetRegionId) {
    return { aimAngleOffset: 0, aimPower: 0.45 };
  }
  const clean = computeCleanAimForRegion(
    state.topology,
    active.currentTargetRegionId,
    state.windX
  );
  return {
    aimAngleOffset: Math.max(-0.9, Math.min(0.9, clean.aimAngleOffset + seededJitter(seed, 0.04))),
    aimPower: Math.max(0.08, Math.min(0.98, clean.aimPower + seededJitter(seed + 17, 0.03))),
  };
}

export function decideBotOrdinaryStep(
  state: TraditionalOrdinaryState
): TraditionalStepCandidate | null {
  const candidates = getTraditionalStepCandidates(state);
  if (candidates.length === 0) return null;
  // Prefer pickup when available, then turnaround, then forward/back progression
  return (
    candidates.find((c) => c.kind === 'PICKUP_EKYANA') ??
    candidates.find((c) => c.kind === 'FAR_TURN') ??
    candidates.find((c) => c.kind === 'EXIT_START') ??
    candidates[0]
  );
}

/**
 * STRICT PERCEPTION FAIRNESS:
 * Bot READY decision function receives ONLY the public `ReadyPerceptionSnapshot`
 * plus the high-level phase & coarse step index — NEVER `state.houses`, `state.stoneX`,
 * `state.stoneY`, or hidden target coordinates while eyes are closed.
 */
export type BotReadyIntent =
  | { action: 'PREP_THROW'; power: number; angleOffset: number }
  | { action: 'CALL_READY' }
  | { action: 'CALL_OPEN' }
  | { action: 'CALL_MY_HOUSE' }
  | { action: 'CLOSE_EYES' }
  | { action: 'STEP'; angleRad: number; distanceNorm: number }
  | { action: 'EXIT_JUMP'; angleRad: number; distanceNorm: number }
  | { action: 'ALT_EXIT' }
  | { action: 'WAIT' };

export function decideBotReadyAction(
  perception: ReadyPerceptionSnapshot,
  phase: ReadyPhase,
  seed: number,
  knownStepCount = 0
): BotReadyIntent {
  if (phase === 'READY_PREP_AIM') {
    return {
      action: 'PREP_THROW',
      power: Math.max(0.96, Math.min(1.18, 1.05 + seededJitter(seed, 0.05))),
      angleOffset: seededJitter(seed + 5, 0.08),
    };
  }
  if (phase === 'READY_PEEK_OBSERVE') {
    return { action: 'CLOSE_EYES' };
  }
  if (phase === 'READY_AWAITING_CALL') {
    // Without hidden board leakage when eyes are closed, call READY? normally
    if (perception.areEyesClosed) {
      return { action: 'CALL_READY' };
    }
    return { action: 'CALL_OPEN' };
  }
  if (phase === 'READY_EXIT_JUMP') {
    // Blind guess toward estimated far end using only coarse memory noise
    return {
      action: 'EXIT_JUMP',
      angleRad: seededJitter(seed + 31, 0.14),
      distanceNorm: Math.max(0.14, Math.min(0.28, 0.2 + seededJitter(seed + 19, 0.04))),
    };
  }
  if (phase === 'READY_ALTERNATIVE_EXIT') {
    return { action: 'ALT_EXIT' };
  }
  if (phase === 'READY_EYES_CLOSED_STEP') {
    // Pure spatial-memory dead reckoning: never reads hidden house positions or stone coords.
    // Standard tiers are ~0.13 apart; stepping into P4/P5 (after P3) and out to P6 is ~0.07.
    const isDiamondTransition = knownStepCount === 3 || knownStepCount === 4;
    const nominalDistance = isDiamondTransition ? 0.072 : 0.13;
    const slightDrift = seededJitter(seed + knownStepCount * 11, isDiamondTransition ? 0.04 : 0.07);
    const estDistance = isDiamondTransition
      ? Math.max(0.055, Math.min(0.09, nominalDistance + seededJitter(seed + knownStepCount, 0.008)))
      : Math.max(0.105, Math.min(0.155, nominalDistance + seededJitter(seed + knownStepCount, 0.012)));
    return {
      action: 'STEP',
      angleRad: slightDrift,
      distanceNorm: estDistance,
    };
  }
  return { action: 'WAIT' };
}

/**
 * Rules-fair bot decision for backward over-shoulder house-building throws.
 * Aims toward an unclaimed region's center with realistic human scatter.
 */
export function decideBotBackwardThrow(
  state: TraditionalMatchState,
  seed: number
): { throwAngleOffset: number; throwPower: number; estimatedPoint: Point2D } {
  const unclaimed = state.topology.regions.filter(
    (r) => r.claimable && !state.houses[r.id]
  );
  if (unclaimed.length === 0) {
    return {
      throwAngleOffset: 0,
      throwPower: 0.45,
      estimatedPoint: computeBackwardHouseThrowPoint(state.topology, 0, 0.45),
    };
  }
  const pickIdx = Math.abs(Math.floor(seed * 7)) % unclaimed.length;
  const chosen = unclaimed[pickIdx];
  const center = getRegionVisualLabelPoint(chosen);
  const topBound = state.topology.boundsNorm?.top ?? 0.09;
  const bottomBound = state.topology.boundsNorm?.bottom ?? 0.88;
  const basePower = (center.y - topBound) / Math.max(0.2, bottomBound - topBound);
  const baseAngle = (center.x - 0.5) / 0.36;

  const throwAngleOffset = Math.max(-0.9, Math.min(0.9, baseAngle + seededJitter(seed + 3, 0.05)));
  const throwPower = Math.max(0.08, Math.min(1.1, basePower + seededJitter(seed + 9, 0.04)));
  return {
    throwAngleOffset,
    throwPower,
    estimatedPoint: computeBackwardHouseThrowPoint(state.topology, throwAngleOffset, throwPower),
  };
}

/**
 * Lightweight voluntary Kiiyambi response policy for bot owners.
 * Never grants from withdrawn players (enforced again by the rules engine).
 */
export function decideBotKiiyambiResponse(
  request: KiiyambiRequestRecord,
  state: TraditionalMatchState
): boolean {
  const owner = state.participants.find((p) => p.participantId === request.ownerParticipantId);
  const requester = state.participants.find(
    (p) => p.participantId === request.requesterParticipantId
  );
  if (!owner || owner.withdrawn || !requester) return false;
  // Friendly courtyard sportsmanship: grant when requester is behind or tied,
  // slightly more selective when requester is already ahead in houses.
  if (requester.ownedHouseIds.length <= owner.ownedHouseIds.length) return true;
  return request.duration === 'traversal';
}

import {
  advanceTraditionalTurn,
  attemptTraditionalStep,
  attemptTraditionalTurnaround,
  callTraditionalChangeLeg,
  callTraditionalOpen,
  canRetrieveEkyanaHere,
  createTraditionalOrdinaryMatch,
  getActiveParticipant,
  resolveTraditionalStoneThrow,
  retrieveTraditionalEkyana,
  TRADITIONAL_SCENARIOS,
  updateTraditionalBlockerConfig,
  type TraditionalOrdinaryState,
} from '../src/game/traditional';
import { getRegionVisualLabelPoint } from '../src/game/architecture/courtTopology';
import { isRulesetLaunchable, listActiveRulesets } from '../src/game/architecture/rulesetRegistry';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function regionCenter(state: TraditionalOrdinaryState, id: string) {
  const reg = state.topology.regions.find((r) => r.id === id);
  assert(Boolean(reg), `Region ${id} must exist`);
  return getRegionVisualLabelPoint(reg!);
}

console.log('Running Traditional SONKO Ordinary Gameplay Tests (Phase 09C)...');

// 0. Active primary launchability check (reserved formats remain non-launchable)
assert(isRulesetLaunchable('traditional_sonko_v1'), 'traditional_sonko_v1 must be launchable');
assert(
  listActiveRulesets().some((r) => r.id === 'traditional_sonko_v1'),
  'traditional_sonko_v1 must appear in active launchable rulesets'
);
assert(!isRulesetLaunchable('kisenda_reserved'), 'kisenda_reserved must stay non-launchable');
assert(!isRulesetLaunchable('competition_reserved'), 'competition_reserved must stay non-launchable');

// 1. Clean court initialization & progression sequence
const cleanMatch = createTraditionalOrdinaryMatch(TRADITIONAL_SCENARIOS.clean_court.setup);
assert(cleanMatch.topology.id === 'traditional_sonko_9', 'Topology ID must be traditional_sonko_9');
assert(getActiveParticipant(cleanMatch).currentTargetRegionId === 'P1', 'First target must be P1');
assert(cleanMatch.phase === 'TOSS_AIM', 'Initial phase must be TOSS_AIM');

// 2. Stone throw validation (clean + foul cases)
const outsideThrow = resolveTraditionalStoneThrow(cleanMatch, { x: 0.05, y: 0.5 });
assert(!outsideThrow.legal && outsideThrow.offEvent?.reason === 'INVALID_THROW_OUTSIDE', 'Outside throw must be INVALID_THROW_OUTSIDE');

const lineThrow = resolveTraditionalStoneThrow(cleanMatch, { x: 0.5, y: cleanMatch.topology.boundsNorm!.bottom });
assert(!lineThrow.legal && lineThrow.offEvent?.reason === 'INVALID_THROW_LINE', 'Border line throw must be INVALID_THROW_LINE');

const wrongClassThrow = resolveTraditionalStoneThrow(cleanMatch, regionCenter(cleanMatch, 'P2'));
assert(!wrongClassThrow.legal && wrongClassThrow.offEvent?.reason === 'INVALID_THROW_WRONG_CLASS', 'Wrong class throw must be INVALID_THROW_WRONG_CLASS');

const throwResult = resolveTraditionalStoneThrow(cleanMatch, regionCenter(cleanMatch, 'P1'));
assert(throwResult.legal, 'Clean throw into P1 must be legal');
assert(throwResult.state.phase === 'HOP_OUT', 'Phase after clean throw must be HOP_OUT');
assert(throwResult.state.stone.regionId === 'P1', 'Stone must be registered in P1');

// 3. Persistent supporting leg, stepped-on-stone, boundary, outside & CHANGE LEG!
let s = throwResult.state;
const initialLeg = getActiveParticipant(s).supportingLeg;
const oppositeLeg = initialLeg === 'LEFT' ? 'RIGHT' : 'LEFT';

const stoneStepFoul = attemptTraditionalStep(s, {
  point: regionCenter(s, 'P1'),
  stance: 'ONE_FOOT',
  legUsed: initialLeg,
});
assert(!stoneStepFoul.legal && stoneStepFoul.offEvent?.reason === 'STEPPED_ON_STONE_CLASS', 'Stepping on stone class must trigger STEPPED_ON_STONE_CLASS');

const boundaryFoul = attemptTraditionalStep(s, {
  point: { x: s.topology.boundsNorm!.left, y: 0.68 },
  stance: 'ONE_FOOT',
  legUsed: initialLeg,
});
assert(!boundaryFoul.legal && boundaryFoul.offEvent?.reason === 'BOUNDARY_LINE_CONTACT', 'Line step must trigger BOUNDARY_LINE_CONTACT');

const outsideFoul = attemptTraditionalStep(s, {
  point: { x: 0.05, y: 0.5 },
  stance: 'ONE_FOOT',
  legUsed: initialLeg,
});
assert(!outsideFoul.legal && outsideFoul.offEvent?.reason === 'OUTSIDE_COURT_FOUL', 'Outside court step must trigger OUTSIDE_COURT_FOUL');

const twoFootSingleFoul = attemptTraditionalStep(s, {
  point: regionCenter(s, 'P2'),
  stance: 'TWO_FEET_OPEN',
  legUsed: initialLeg,
});
assert(!twoFootSingleFoul.legal && twoFootSingleFoul.offEvent?.reason === 'ILLEGAL_TWO_FOOT_LANDING', 'Two-foot landing on single class P2 must foul');

const illegalLegHop = attemptTraditionalStep(s, {
  point: regionCenter(s, 'P2'),
  stance: 'ONE_FOOT',
  legUsed: oppositeLeg,
});
assert(!illegalLegHop.legal && illegalLegHop.offEvent?.reason === 'UNAUTHORIZED_LEG_SWITCH', 'Switching leg without CHANGE LEG must trigger UNAUTHORIZED_LEG_SWITCH');

// Standing at START: CHANGE LEG! immediately switches supporting leg
const changeLegStart = callTraditionalChangeLeg(s);
assert(
  changeLegStart.legal &&
    getActiveParticipant(changeLegStart.state).supportingLeg === oppositeLeg &&
    !getActiveParticipant(changeLegStart.state).changeLegArmed,
  'Standing CHANGE LEG! at START must immediately switch supporting leg'
);
s = changeLegStart.state;

const legalHopP2 = attemptTraditionalStep(s, {
  point: regionCenter(s, 'P2'),
  stance: 'ONE_FOOT',
  legUsed: oppositeLeg,
});
assert(legalHopP2.legal, 'Hop onto P2 with switched supporting leg must be legal');
assert(getActiveParticipant(legalHopP2.state).supportingLeg === oppositeLeg, 'Supporting leg must remain opposite leg');
s = legalHopP2.state;

// Mid-traversal on one foot (P2): CHANGE LEG! must arm the switch for the next hop
const changeLegMid = callTraditionalChangeLeg(s);
assert(
  changeLegMid.legal && getActiveParticipant(changeLegMid.state).changeLegArmed,
  'CHANGE LEG! mid-traversal on P2 must arm switch for next hop'
);
s = changeLegMid.state;

// 4. Full P1 round-trip traversal including OPEN P4/P5, S1/S2, far turnaround, FORGOT_EKYANA_ON_EXIT, pickup & target advance to P2
const stepP3 = attemptTraditionalStep(s, { point: regionCenter(s, 'P3'), stance: 'ONE_FOOT', legUsed: oppositeLeg });
assert(stepP3.legal, 'Step P3 must be legal');
s = stepP3.state;

const badSingleOpen = attemptTraditionalStep(s, { point: regionCenter(s, 'P4'), stance: 'ONE_FOOT', legUsed: oppositeLeg });
assert(!badSingleOpen.legal && badSingleOpen.offEvent?.reason === 'ILLEGAL_OPEN_POSTURE', 'Single-foot on unobstructed OPEN P4/P5 must foul');

const stepOpenP45 = attemptTraditionalStep(s, { point: regionCenter(s, 'P4'), stance: 'TWO_FEET_OPEN', legUsed: oppositeLeg });
assert(stepOpenP45.legal && stepOpenP45.state.lastStance === 'TWO_FEET_OPEN', 'OPEN P4/P5 split must be legal');
s = stepOpenP45.state;

for (const id of ['P6', 'P7'] as const) {
  const res = attemptTraditionalStep(s, { point: regionCenter(s, id), stance: 'ONE_FOOT', legUsed: oppositeLeg });
  assert(res.legal, `Outbound step ${id} must be legal`);
  s = res.state;
}

const stepOpenS12 = attemptTraditionalStep(s, { point: regionCenter(s, 'S1'), stance: 'TWO_FEET_OPEN', legUsed: oppositeLeg });
assert(stepOpenS12.legal, 'OPEN S1/S2 must be legal');
s = stepOpenS12.state;

const farAnchor = s.topology.anchorZones.find((z) => z.kind === 'far_exit_zone')!.center;
const exitFar = attemptTraditionalStep(s, { point: farAnchor, stance: 'TURN_EXIT', intendedRegionIds: ['far_exit_zone'] });
assert(exitFar.legal && exitFar.state.phase === 'FAR_TURNAROUND', 'Far exit must enter FAR_TURNAROUND');
s = exitFar.state;

const turn = attemptTraditionalTurnaround(s);
assert(turn.legal && turn.state.phase === 'HOP_BACK', 'Turnaround must enter HOP_BACK');
s = turn.state;

const retS = attemptTraditionalStep(s, { point: regionCenter(s, 'S2'), stance: 'TWO_FEET_OPEN', legUsed: oppositeLeg });
assert(retS.legal, 'Return OPEN S1/S2 must be legal');
s = retS.state;

for (const id of ['P7', 'P6'] as const) {
  const res = attemptTraditionalStep(s, { point: regionCenter(s, id), stance: 'ONE_FOOT', legUsed: oppositeLeg });
  assert(res.legal, `Return step ${id} must be legal`);
  s = res.state;
}

const retP45 = attemptTraditionalStep(s, { point: regionCenter(s, 'P5'), stance: 'TWO_FEET_OPEN', legUsed: oppositeLeg });
assert(retP45.legal, 'Return OPEN P4/P5 must be legal');
s = retP45.state;

for (const id of ['P3', 'P2'] as const) {
  const res = attemptTraditionalStep(s, { point: regionCenter(s, id), stance: 'ONE_FOOT', legUsed: oppositeLeg });
  assert(res.legal, `Return step ${id} must be legal`);
  s = res.state;
}

const startAnchor = s.topology.anchorZones.find((z) => z.kind === 'start_zone')!.center;
const forgotStoneExit = attemptTraditionalStep(s, { point: startAnchor, stance: 'TURN_EXIT', intendedRegionIds: ['start_zone'] });
assert(!forgotStoneExit.legal && forgotStoneExit.offEvent?.reason === 'FORGOT_EKYANA_ON_EXIT', 'Exiting without retrieving Ekyana must foul');

assert(canRetrieveEkyanaHere(s), 'Must be able to retrieve Ekyana in P1 from P2 on return');
const pickup = retrieveTraditionalEkyana(s);
assert(pickup.legal && pickup.state.stone.retrievedThisTraversal, 'Stone pickup must succeed');
s = pickup.state;

const skipP1Exit = attemptTraditionalStep(s, { point: startAnchor, stance: 'TURN_EXIT', intendedRegionIds: ['start_zone'] });
assert(!skipP1Exit.legal && skipP1Exit.offEvent?.reason === 'WRONG_TARGET_CLASS_STEP', 'Skipping unblocked P1 after pickup must foul');

const stepBackP1 = attemptTraditionalStep(s, { point: regionCenter(s, 'P1'), stance: 'ONE_FOOT', legUsed: oppositeLeg });
assert(stepBackP1.legal, 'Hopping into cleared P1 on return must be legal');
s = stepBackP1.state;

const completeP1 = attemptTraditionalStep(s, { point: startAnchor, stance: 'TURN_EXIT', intendedRegionIds: ['start_zone'] });
assert(completeP1.legal && completeP1.state.phase === 'TOSS_AIM', 'Completing P1 must return to TOSS_AIM');
assert(getActiveParticipant(completeP1.state).currentTargetRegionId === 'P2', 'Next target after P1 must be P2');

// 5. Partially conquered court scenario (P1 conquered by opponent, P3 own house)
const conq = createTraditionalOrdinaryMatch(TRADITIONAL_SCENARIOS.partially_conquered.setup);
assert(getActiveParticipant(conq).currentTargetRegionId === 'P2', 'When P1 is conquered, first target must start at P2');
const throwConquered = resolveTraditionalStoneThrow(conq, regionCenter(conq, 'P1'));
assert(!throwConquered.legal && throwConquered.offEvent?.reason === 'INVALID_THROW_CONQUERED_HOUSE', 'Throw into conquered house P1 must foul');

// 6. Consecutive opponent houses, protected house & Blocker B4 restricted OPEN toggles
let cons = createTraditionalOrdinaryMatch(TRADITIONAL_SCENARIOS.consecutive_opponent_houses.setup);
cons = resolveTraditionalStoneThrow(cons, regionCenter(cons, 'P1')).state;
const rivalHouseStep = attemptTraditionalStep(cons, { point: regionCenter(cons, 'P2'), stance: 'ONE_FOOT', legUsed: 'LEFT' });
assert(!rivalHouseStep.legal && rivalHouseStep.offEvent?.reason === 'ILLEGAL_HOUSE_ENTRY', 'Stepping in opponent house P2 must trigger ILLEGAL_HOUSE_ENTRY');

const protectedHouseStep = attemptTraditionalStep(cons, { point: regionCenter(cons, 'P5'), stance: 'ONE_FOOT', legUsed: 'LEFT' });
assert(!protectedHouseStep.legal && protectedHouseStep.offEvent?.reason === 'ILLEGAL_HOUSE_ENTRY', 'Stepping in withdrawn protected house P5 must trigger ILLEGAL_HOUSE_ENTRY');

// Provisional restricted OPEN: single-foot legal, 2-foot foul
const restrictedTwoFootFoul = attemptTraditionalStep(cons, { point: regionCenter(cons, 'P4'), stance: 'TWO_FEET_OPEN', legUsed: 'LEFT' });
assert(!restrictedTwoFootFoul.legal && restrictedTwoFootFoul.offEvent?.reason === 'ILLEGAL_OPEN_POSTURE', 'Restricted OPEN 2-foot must foul in SINGLE_FOOT_ONLY_PROVISIONAL mode');
const restrictedSingleLegal = attemptTraditionalStep(cons, { point: regionCenter(cons, 'P4'), stance: 'ONE_FOOT', legUsed: 'LEFT' });
assert(restrictedSingleLegal.legal, 'Jumping P1+P2+P3 directly onto free P4 single foot must be legal');

// Blocker B4 toggle: TWO_FEET_PENDING_OWNER + REQUIRED_PENDING_OWNER OPEN call
const b4State = updateTraditionalBlockerConfig(cons, {
  restrictedOpenPosture: 'TWO_FEET_PENDING_OWNER',
  ordinaryOpenCallRequirement: 'REQUIRED_PENDING_OWNER',
});
const missingOpenCall = attemptTraditionalStep(b4State, { point: regionCenter(b4State, 'P4'), stance: 'TWO_FEET_OPEN', legUsed: 'LEFT' });
assert(!missingOpenCall.legal && missingOpenCall.offEvent?.reason === 'MISSING_OPEN_CALL', 'Missing OPEN call must foul when REQUIRED_PENDING_OWNER');
const calledOpen = callTraditionalOpen(b4State);
assert(calledOpen.legal, 'OPEN! call must succeed');
const allowedRestrictedTwoFoot = attemptTraditionalStep(calledOpen.state, { point: regionCenter(b4State, 'P4'), stance: 'TWO_FEET_OPEN', legUsed: 'LEFT' });
assert(allowedRestrictedTwoFoot.legal, 'Restricted OPEN 2-foot must succeed after OPEN! in TWO_FEET_PENDING_OWNER mode');

// 7. Own-house 2-foot HOUSE_REST & temporary Kiiyambi single-foot landing
let kMatch = createTraditionalOrdinaryMatch(TRADITIONAL_SCENARIOS.own_house_and_kiiyambi.setup);
kMatch = resolveTraditionalStoneThrow(kMatch, regionCenter(kMatch, 'P1')).state;
const ownRest = attemptTraditionalStep(kMatch, { point: regionCenter(kMatch, 'P2'), stance: 'HOUSE_REST', legUsed: 'LEFT' });
assert(ownRest.legal && ownRest.state.lastStance === 'HOUSE_REST', 'Own house P2 must allow 2-foot HOUSE_REST');
const badUnclaimedRest = attemptTraditionalStep(ownRest.state, { point: regionCenter(kMatch, 'P3'), stance: 'HOUSE_REST', legUsed: 'LEFT' });
assert(!badUnclaimedRest.legal && badUnclaimedRest.offEvent?.reason === 'ILLEGAL_TWO_FOOT_LANDING', 'Unclaimed P3 must reject HOUSE_REST');
let kS = attemptTraditionalStep(ownRest.state, { point: regionCenter(kMatch, 'P3'), stance: 'ONE_FOOT', legUsed: 'LEFT' }).state;

// Kiiyambi exterior landing beside rival P4
const kZone = kS.activeKiiyambiZones[0];
assert(Boolean(kZone && kZone.attachedRegionId === 'P4'), 'Temporary Kiiyambi zone beside P4 must be active');
const kPt = { x: kZone.center.x + kZone.outwardNormalX * (kZone.radiusNormX * 0.55), y: kZone.center.y };
const kTwoFootFoul = attemptTraditionalStep(kS, { point: kPt, stance: 'TWO_FEET_OPEN', legUsed: 'LEFT' });
assert(!kTwoFootFoul.legal && kTwoFootFoul.offEvent?.reason === 'ILLEGAL_TWO_FOOT_LANDING', 'Kiiyambi permits single-foot landing only');
const kStep = attemptTraditionalStep(kS, { point: kPt, stance: 'KIIYAMBI_ONE_FOOT', legUsed: 'LEFT' });
assert(kStep.legal && kStep.state.lastStance === 'KIIYAMBI_ONE_FOOT', 'Granted Kiiyambi single-foot landing must be legal');

// 8. Late progression -> READY_PENDING & traversal grant expiry
let late = createTraditionalOrdinaryMatch(TRADITIONAL_SCENARIOS.late_ordinary_s1_s2.setup);
assert(getActiveParticipant(late).currentTargetRegionId === 'S2', 'Last unclaimed target in late scenario must be S2');
late = resolveTraditionalStoneThrow(late, regionCenter(late, 'S2')).state;
// Hop straight over blocked/own sequence onto S1 (skipping own P1..P7 where allowed? No, opponent houses blocked, own houses restable)
late = attemptTraditionalStep(late, { point: regionCenter(late, 'P1'), stance: 'HOUSE_REST' }).state;
late = attemptTraditionalStep(late, { point: regionCenter(late, 'P3'), stance: 'HOUSE_REST' }).state;
late = attemptTraditionalStep(late, { point: regionCenter(late, 'P5'), stance: 'HOUSE_REST' }).state;
late = attemptTraditionalStep(late, { point: regionCenter(late, 'P7'), stance: 'HOUSE_REST' }).state;
const s1Blocked = attemptTraditionalStep(late, { point: regionCenter(late, 'S1'), stance: 'ONE_FOOT', legUsed: 'LEFT' });
assert(!s1Blocked.legal && s1Blocked.offEvent?.reason === 'ILLEGAL_HOUSE_ENTRY', 'Opponent house S1 must remain blocked');
const lateFar = late.topology.anchorZones.find((z) => z.kind === 'far_exit_zone')!.center;
late = attemptTraditionalStep(late, { point: lateFar, stance: 'TURN_EXIT', intendedRegionIds: ['far_exit_zone'] }).state;
assert(late.phase === 'FAR_TURNAROUND', 'Late scenario must reach FAR_TURNAROUND');
const latePickup = retrieveTraditionalEkyana(late);
assert(latePickup.legal, 'Should retrieve S2 Ekyana from far turnaround');
late = latePickup.state;
late = attemptTraditionalStep(late, { point: regionCenter(late, 'S2'), stance: 'ONE_FOOT', legUsed: 'LEFT' }).state;
late = attemptTraditionalStep(late, { point: regionCenter(late, 'P7'), stance: 'HOUSE_REST' }).state;
late = attemptTraditionalStep(late, { point: regionCenter(late, 'P5'), stance: 'HOUSE_REST' }).state;
late = attemptTraditionalStep(late, { point: regionCenter(late, 'P3'), stance: 'HOUSE_REST' }).state;
late = attemptTraditionalStep(late, { point: regionCenter(late, 'P1'), stance: 'HOUSE_REST' }).state;
const lateStart = late.topology.anchorZones.find((z) => z.kind === 'start_zone')!.center;
const readyPending = attemptTraditionalStep(late, { point: lateStart, stance: 'TURN_EXIT', intendedRegionIds: ['start_zone'] });
assert(readyPending.legal && readyPending.state.phase === 'READY_PENDING', 'Clearing final unclaimed class S2 must enter READY_PENDING');
assert(getActiveParticipant(readyPending.state).readyPending, 'Participant readyPending flag must be true');

// 9. Turn rotation resets target to lowest unclaimed class
const nextTurn = advanceTraditionalTurn(wrongClassThrow.state);
assert(nextTurn.turnNumber === 2 && nextTurn.phase === 'TOSS_AIM', 'advanceTraditionalTurn must increment turn and enter TOSS_AIM');
assert(getActiveParticipant(nextTurn).participantId === 'namukasa', 'Turn must pass to Namukasa');
assert(getActiveParticipant(nextTurn).currentTargetRegionId === 'P1', 'Next player restarts at lowest unclaimed class P1');

const nextTurnConq = advanceTraditionalTurn(throwConquered.state);
assert(getActiveParticipant(nextTurnConq).currentTargetRegionId === 'P2', 'Next player skips conquered P1 and starts at P2');

console.log('All Phase 09C Traditional SONKO Ordinary Gameplay Tests passed successfully!');

import {
  attemptAlternativeReadyExit,
  attemptOriginalReadyExitJump,
  attemptReadyStep,
  callReadyMyHouse,
  callReadyOpen,
  callReadyQuery,
  closeEyesAndContinue,
  createReadyFromOrdinaryState,
  createTraditionalOrdinaryMatch,
  createTraditionalReadyState,
  getActiveReadyParticipant,
  getReadyPerceptionSnapshot,
  raiseReadyOffCall,
  READY_SCENARIOS,
  resolveReadyDispute,
  resolveReadyPrepThrow,
  tickReadyBunchTimer,
  TRADITIONAL_SCENARIOS,
  triggerReadyBunch,
  updateReadyConfig,
  type TraditionalReadyState,
} from '../src/game/traditional';
import { getRegionVisualLabelPoint } from '../src/game/architecture/courtTopology';
import { isRulesetLaunchable } from '../src/game/architecture/rulesetRegistry';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function centerOf(state: TraditionalReadyState, id: string) {
  const reg = state.topology.regions.find((r) => r.id === id);
  assert(Boolean(reg), `Region ${id} must exist`);
  return getRegionVisualLabelPoint(reg!);
}

console.log('Running Traditional SONKO READY Tests (Phase 09D)...');

// 0. Active launchability check (reserved disciplines remain non-launchable)
assert(isRulesetLaunchable('traditional_sonko_v1'), 'traditional_sonko_v1 must be launchable');
assert(!isRulesetLaunchable('kisenda_reserved'), 'kisenda_reserved must stay non-launchable');
assert(!isRulesetLaunchable('competition_reserved'), 'competition_reserved must stay non-launchable');

// 1. Clean handoff from Ordinary state into READY
const ordLate = createTraditionalOrdinaryMatch(TRADITIONAL_SCENARIOS.late_ordinary_s1_s2.setup);
const fromOrd = createReadyFromOrdinaryState(ordLate);
assert(fromOrd.phase === 'READY_PREP_AIM', 'Handoff must enter READY_PREP_AIM');
assert(fromOrd.config.completionVariant === 'original', 'Original completion must be default');

// 2. Preparation throw validation (short, line, optional max distance, immediate-end mode, clean)
const shortThrow = resolveReadyPrepThrow(fromOrd, centerOf(fromOrd, 'P7'));
assert(!shortThrow.legal && shortThrow.offRecord?.reason === 'PREP_THROW_SHORT', 'Short prep throw must foul');

const lineThrow = resolveReadyPrepThrow(fromOrd, { x: 0.5, y: fromOrd.topology.boundsNorm!.top });
assert(!lineThrow.legal && lineThrow.offRecord?.reason === 'PREP_THROW_LINE', 'Line prep throw must foul');

const capped = updateReadyConfig(fromOrd, { maxPrepThrowDistanceNorm: 0.08 });
const tooFar = resolveReadyPrepThrow(capped, { x: 0.5, y: -0.05 });
assert(!tooFar.legal && tooFar.offRecord?.reason === 'PREP_THROW_TOO_FAR', 'Over-distance prep throw must foul when cap configured');

const endMode = updateReadyConfig(fromOrd, { invalidPrepThrowMode: 'IMMEDIATE_TURN_END_BASELINE' });
const endFail = resolveReadyPrepThrow(endMode, centerOf(endMode, 'P5'));
assert(!endFail.legal && endFail.state.phase === 'READY_TURN_ENDED', 'IMMEDIATE_TURN_END_BASELINE must end turn on invalid prep throw');

const cleanPrep = resolveReadyPrepThrow(fromOrd, { x: 0.5, y: 0.035 });
assert(cleanPrep.legal && cleanPrep.state.phase === 'READY_EYES_CLOSED_STEP', 'Clean far-end throw must enter READY_EYES_CLOSED_STEP');
assert(cleanPrep.state.visibilityMode === 'EYES_CLOSED', 'Eyes must close after prep throw');

// 3. Anti-leakage perception check
const blindSnap = getReadyPerceptionSnapshot(cleanPrep.state);
assert(blindSnap.areEyesClosed, 'Eyes must report closed');
assert(!blindSnap.canSeeCourtGeometry && !blindSnap.canSeeHouseMarkings && !blindSnap.canSeeEkyanaPosition, 'No court/house/stone leaks allowed when eyes are closed');
assert(blindSnap.visiblePlayerPosition === null && blindSnap.visibleStonePosition === null && blindSnap.visibleHouses === null, 'Hidden positions must be strictly null while eyes are closed');

// 4. Full clean traversal with READY? -> YES!, OPEN! peek, and Original completion
let r = resolveReadyPrepThrow(
  createTraditionalReadyState(READY_SCENARIOS.ready_clean_court.setup),
  { x: 0.5, y: 0.035 }
).state;
r = attemptReadyStep(r, centerOf(r, 'P1')).state;
assert(r.phase === 'READY_AWAITING_CALL', 'After Step-and-Rest must await call');
const q1 = callReadyQuery(r);
assert(q1.legal && q1.verbalCall === 'YES_CONFIRM' && q1.state.currentRegionId === 'P1', 'READY? on legal P1 must return YES!');
r = q1.state;

// Skipped OPEN check (trying to jump from P1 directly to P6 must foul)
let skipStep = attemptReadyStep(r, centerOf(r, 'P6')).state;
const skipRes = callReadyQuery(skipStep);
assert(!skipRes.legal && skipRes.offRecord?.reason === 'WRONG_CLASS_STEP', 'Skipping unblocked P2 must trigger OFF!');

// Illegal OPEN on non-paired class P2
let p2Step = attemptReadyStep(r, centerOf(r, 'P2')).state;
const badOpen = callReadyOpen(p2Step);
assert(!badOpen.legal && badOpen.offRecord?.reason === 'ILLEGAL_OPEN_CLAIM', 'OPEN! on single class P2 must foul');
r = callReadyQuery(p2Step).state;

// Illegal MY HOUSE on unclaimed P3
let p3Step = attemptReadyStep(r, centerOf(r, 'P3')).state;
const badMyHouse = callReadyMyHouse(p3Step);
assert(!badMyHouse.legal && badMyHouse.offRecord?.reason === 'ILLEGAL_MY_HOUSE_CLAIM', 'MY HOUSE! on unclaimed P3 must foul');
r = callReadyQuery(p3Step).state;

// OPEN! on P4/P5 grants temporary eye-opening peek
let p4Step = attemptReadyStep(r, centerOf(r, 'P4')).state;
const openP4 = callReadyOpen(p4Step);
assert(openP4.legal && openP4.state.visibilityMode === 'TEMPORARY_PEEK_OPEN', 'OPEN! at P4/P5 must grant temporary peek');
const peekSnap = getReadyPerceptionSnapshot(openP4.state);
assert(peekSnap.canSeeCourtGeometry && peekSnap.visibleStonePosition !== null, 'Peek must temporarily restore visibility');
r = closeEyesAndContinue(openP4.state).state;
assert(r.visibilityMode === 'EYES_CLOSED' && r.phase === 'READY_EYES_CLOSED_STEP', 'Closing eyes after peek must return to blind traversal');

// Complete P6 -> P7 -> S1/S2 OPEN -> Original blind exit jump
r = callReadyQuery(attemptReadyStep(r, centerOf(r, 'P6')).state).state;
r = callReadyQuery(attemptReadyStep(r, centerOf(r, 'P7')).state).state;
const s1Open = callReadyOpen(attemptReadyStep(r, centerOf(r, 'S1')).state);
assert(s1Open.legal && s1Open.state.readyForFinalExit, 'Final OPEN S1/S2 must mark readyForFinalExit');
r = closeEyesAndContinue(s1Open.state).state;
assert(r.phase === 'READY_EXIT_JUMP' && r.visibilityMode === 'EYES_CLOSED', 'Original variant must enter blind READY_EXIT_JUMP');

// Miss Ekyana -> genuine READY OFF! (consumes chance, restarts P1)
const missExit = attemptOriginalReadyExitJump(r, { x: 0.25, y: 0.02 });
assert(!missExit.legal && missExit.offRecord?.reason === 'MISSED_EKYANA_EXIT_JUMP', 'Missing Ekyana must foul');
assert(getActiveReadyParticipant(missExit.state).chancesRemaining === 2, 'Missed jump must consume 1 chance');
assert(missExit.state.currentTierIndex === -1 && missExit.state.phase === 'READY_EYES_CLOSED_STEP', 'Must restart READY at START/P1 while chances remain');

// Hit Ekyana -> HOUSE_BUILDING_PENDING
const hitExit = attemptOriginalReadyExitJump(r, { x: r.stoneX + 0.02, y: r.stoneY });
assert(hitExit.legal && hitExit.state.phase === 'HOUSE_BUILDING_PENDING', 'Contacting Ekyana must enter HOUSE_BUILDING_PENDING');
assert(getActiveReadyParticipant(hitExit.state).houseBuildingPending, 'houseBuildingPending must be set');

// 5. Alternative completion variant
let alt = createTraditionalReadyState(READY_SCENARIOS.ready_alternative_exit.setup);
alt = closeEyesAndContinue(alt).state;
assert(alt.phase === 'READY_ALTERNATIVE_EXIT', 'Alternative variant must enter READY_ALTERNATIVE_EXIT');
const altDone = attemptAlternativeReadyExit(alt);
assert(altDone.legal && altDone.state.phase === 'HOUSE_BUILDING_PENDING', 'Alternative exit must retrieve Ekyana and enter HOUSE_BUILDING_PENDING');

// 6. Restricted OPEN (P4 opponent, P5 free)
let rest = createTraditionalReadyState(READY_SCENARIOS.ready_restricted_open.setup);
const oppP4 = callReadyQuery(attemptReadyStep(rest, centerOf(rest, 'P4')).state);
assert(!oppP4.legal && oppP4.offRecord?.reason === 'ILLEGAL_HOUSE_ENTRY', 'Opponent house P4 must trigger ILLEGAL_HOUSE_ENTRY');
const freeP5Open = callReadyOpen(attemptReadyStep(rest, centerOf(rest, 'P5')).state);
assert(freeP5Open.legal && freeP5Open.state.visibilityMode === 'TEMPORARY_PEEK_OPEN', 'Free half P5 of restricted OPEN must allow OPEN! peek');

// 7. Own-house MY HOUSE! rest & peek + Kiiyambi prohibition
let own = createTraditionalReadyState(READY_SCENARIOS.ready_own_house_rest.setup);
const myHouseP2 = callReadyMyHouse(attemptReadyStep(own, centerOf(own, 'P2')).state);
assert(myHouseP2.legal && myHouseP2.state.visibilityMode === 'TEMPORARY_PEEK_MY_HOUSE', 'MY HOUSE! on own P2 must grant peek');
own = closeEyesAndContinue(myHouseP2.state).state;
assert(own.visibilityMode === 'EYES_CLOSED', 'Closing eyes after MY HOUSE! must restore blindness');

// Kiiyambi strictly forbidden in READY (step outside left edge beside Namukasa's P4 in restricted_open)
const kiiTry = callReadyQuery(attemptReadyStep(rest, { x: 0.14, y: 0.45 }).state);
assert(!kiiTry.legal && kiiTry.offRecord?.reason === 'FORBIDDEN_KIIYAMBI_IN_READY', 'Kiiyambi exterior landing must be forbidden in READY');

// 8. Protected withdrawn house in consecutive opponents scenario
let cons = createTraditionalReadyState(READY_SCENARIOS.ready_consecutive_opponents.setup);
const protP5 = callReadyQuery(attemptReadyStep(cons, centerOf(cons, 'P5')).state);
assert(!protP5.legal && protP5.offRecord?.reason === 'ILLEGAL_HOUSE_ENTRY', 'Protected withdrawn house P5 must remain forbidden');
const jumpP4 = callReadyOpen(attemptReadyStep(cons, centerOf(cons, 'P4')).state);
assert(jumpP4.legal, 'Jumping consecutive opponent houses P2 & P3 into free P4 must succeed');

// 9. False OFF! dispute vs Genuine OFF! dispute
let disp = createTraditionalReadyState(READY_SCENARIOS.ready_dispute_demo.setup);
disp = attemptReadyStep(disp, centerOf(disp, 'P2')).state;
const falseOff = raiseReadyOffCall(disp, 'Namukasa');
assert(falseOff.legal && falseOff.state.phase === 'READY_DISPUTE_VERIFY' && !falseOff.offRecord?.isGenuine, 'False OFF! must open dispute verification');
assert(falseOff.state.visibilityMode === 'DISPUTE_VERIFY', 'Eyes must open during DISPUTE_VERIFY');
const cleared = resolveReadyDispute(falseOff.state);
assert(cleared.legal && cleared.state.currentRegionId === 'P2', 'False OFF! must keep position P2');
assert(getActiveReadyParticipant(cleared.state).chancesRemaining === 3, 'False OFF! must NOT consume a chance');
assert(getActiveReadyParticipant(cleared.state).falseOffDisputesSurvived === 1, 'False OFF! counter must increment');

// 10. TRC-01 Rule 2 — READY foul preserves qualification/houses and chance exhaustion queues READY restart on next turn
let exh = createTraditionalReadyState(READY_SCENARIOS.ready_chance_exhaustion.setup);
const lastFoul = callReadyQuery(attemptReadyStep(exh, { x: exh.topology.boundsNorm!.left, y: 0.68 }).state);
assert(!lastFoul.legal && lastFoul.offRecord?.reason === 'BOUNDARY_LINE_CONTACT', 'Line touch must foul');
assert(lastFoul.state.phase === 'READY_TURN_ENDED', 'Exhausting final chance must end turn');
assert(getActiveReadyParticipant(lastFoul.state).readyQualified === true, 'READY qualification must persist on exhaustion');
assert(getActiveReadyParticipant(lastFoul.state).requiresReadyRestartNextTurn === true, 'Must mark player for READY restart from P1 next turn');

// Foul while chances remain preserves houses, readyQualified, and resets traversal to START/P1
{
  let midFoul = createTraditionalReadyState(READY_SCENARIOS.ready_own_house_rest.setup);
  const initialHouses = Object.keys(midFoul.houses).length;
  midFoul = callReadyMyHouse(attemptReadyStep(midFoul, centerOf(midFoul, 'P2')).state).state;
  midFoul = closeEyesAndContinue(midFoul).state;
  assert(midFoul.currentTierIndex === 1 && midFoul.validatedTierHistory.length >= 1, 'P2 validated before foul');
  const foulSkip = callReadyQuery(attemptReadyStep(midFoul, centerOf(midFoul, 'P6')).state);
  assert(!foulSkip.legal && foulSkip.state.phase === 'READY_EYES_CLOSED_STEP', 'Foul with chances left restarts READY immediately');
  assert(foulSkip.state.currentTierIndex === -1 && foulSkip.state.validatedTierHistory.length === 0, 'READY traversal resets to starting position');
  assert(getActiveReadyParticipant(foulSkip.state).readyQualified === true, 'READY qualification preserved on mid-READY foul');
  assert(Object.keys(foulSkip.state.houses).length === initialHouses, 'Previously built houses preserved on mid-READY foul');
}

// 11. BUNCH hesitation timer & manual trigger (does NOT consume retry chance; preserves READY qualification)
let bunch = createTraditionalReadyState(READY_SCENARIOS.ready_bunch_demo.setup);
const tickMid = tickReadyBunchTimer(bunch, 4);
assert(tickMid !== null && tickMid.legal && tickMid.state.hesitationTimerSec === 4, 'BUNCH timer must accumulate cleanly');
const tickExpire = tickReadyBunchTimer(tickMid!.state, 5);
assert(tickExpire !== null && !tickExpire.legal && tickExpire.offRecord?.reason === 'BUNCH_HESITATION', 'Exceeding BUNCH threshold must trigger BUNCH!');
assert(tickExpire!.state.phase === 'READY_TURN_ENDED', 'BUNCH! must end turn immediately');
assert(getActiveReadyParticipant(tickExpire!.state).chancesRemaining === 3, 'BUNCH! must NOT consume a READY retry chance');
assert(getActiveReadyParticipant(tickExpire!.state).readyQualified === true, 'BUNCH! preserves READY qualification');
assert(getActiveReadyParticipant(tickExpire!.state).requiresReadyRestartNextTurn === true, 'BUNCH! must schedule READY restart from P1 on next turn');

const manualBunch = triggerReadyBunch(bunch);
assert(!manualBunch.legal && manualBunch.state.phase === 'READY_TURN_ENDED', 'Manual BUNCH trigger must end turn');
assert(getActiveReadyParticipant(manualBunch.state).requiresReadyRestartNextTurn === true, 'Manual BUNCH preserves READY restart next turn');

console.log('All Phase 09D + TRC-01 Traditional SONKO READY Tests passed successfully!');


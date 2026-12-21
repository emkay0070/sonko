import {
  createTraditionalMatchState,
  createTraditionalOrdinaryMatch,
  createTraditionalReadyState,
  decideBotBackwardThrow,
  decideBotKiiyambiResponse,
  decideBotOrdinaryStep,
  decideBotOrdinaryThrowAim,
  decideBotReadyAction,
  getMatchStageLabel,
  getOrdinaryStageLabel,
  getReadyPerceptionSnapshot,
  getReadyStageLabel,
  READY_SCENARIOS,
  requestKiiyambi,
  TRADITIONAL_CALL_CATALOG,
  TRADITIONAL_MATCH_SCENARIOS,
  TRADITIONAL_ONBOARDING_TIPS,
  TRADITIONAL_SCENARIOS,
  withdrawParticipant,
} from '../src/game/traditional';
import { getRegionVisualLabelPoint } from '../src/game/architecture/courtTopology';
import { isRulesetLaunchable } from '../src/game/architecture/rulesetRegistry';
import { TraditionalSandboxDriver } from '../src/scene3d/traditionalSandboxDriver';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

console.log('Running Traditional SONKO Experience & Presentation Tests (Phase 09F)...');

// 0. Active launchability check (reserved disciplines remain non-launchable)
assert(
  isRulesetLaunchable('traditional_sonko_v1'),
  'traditional_sonko_v1 must be launchable as the primary game'
);
assert(!isRulesetLaunchable('kisenda_reserved'), 'kisenda_reserved must remain non-launchable');
assert(!isRulesetLaunchable('competition_reserved'), 'competition_reserved must remain non-launchable');

// 1. Verbal call catalog & replaceable audio slots (no unverified pronunciations claimed)
const requiredCalls = [
  'READY_QUERY',
  'YES_CONFIRM',
  'OFF',
  'OPEN',
  'CHANGE_LEG',
  'MY_HOUSE',
  'BUNCH',
  'KIIYAMBI_REQUEST',
  'KIIYAMBI_GRANT',
  'KIIYAMBI_REFUSE',
  'HOUSE_BUILT',
  'WITHDRAW',
] as const;

for (const key of requiredCalls) {
  const spec = TRADITIONAL_CALL_CATALOG[key];
  assert(Boolean(spec), `Missing call spec for ${key}`);
  assert(spec.replaceableAudioSlot.startsWith('/audio/traditional/calls/'), `${key} has replaceable audio slot`);
  assert(spec.culturallyVerified === false, `${key} must not claim unverified cultural audio`);
}

// 2. Natural player-facing stage labels (no internal enum leakage)
const forbiddenTokens = ['READY_PENDING', 'HOUSE_BUILDING_PENDING', 'TOSS_AIM', 'TURN_OFF', 'READY_EYES_CLOSED_STEP'];
const labels = [
  getOrdinaryStageLabel('TOSS_AIM'),
  getOrdinaryStageLabel('HOP_OUT'),
  getOrdinaryStageLabel('READY_PENDING'),
  getOrdinaryStageLabel('TURN_OFF'),
  getReadyStageLabel('READY_EYES_CLOSED_STEP'),
  getReadyStageLabel('HOUSE_BUILDING_PENDING'),
  getMatchStageLabel('HOUSE_BUILDING', 'TOSS_AIM', null),
  getMatchStageLabel('MATCH_COMPLETE', 'TOSS_AIM', null),
];
for (const lbl of labels) {
  for (const token of forbiddenTokens) {
    assert(!lbl.includes(token), `Player-facing label "${lbl}" must not leak internal state "${token}"`);
  }
}

// 3. Onboarding tips cover every traditional concept
const requiredTips = [
  'ordinary_throw',
  'ordinary_hop',
  'change_leg',
  'open_call',
  'ready_eyes_closed',
  'ready_my_house',
  'house_building',
  'kiiyambi',
  'off_dispute',
  'withdrawal',
] as const;
for (const tipId of requiredTips) {
  const tip = TRADITIONAL_ONBOARDING_TIPS[tipId];
  assert(Boolean(tip?.title && tip?.body), `Onboarding tip ${tipId} must have title and body`);
}

// 4. Rules-fair Bot AI checks & strict READY perception isolation
{
  const ord = createTraditionalOrdinaryMatch(TRADITIONAL_SCENARIOS.clean_court.setup);
  const aim = decideBotOrdinaryThrowAim(ord, 42);
  assert(Number.isFinite(aim.aimAngleOffset) && Number.isFinite(aim.aimPower), 'Bot ordinary aim must be finite');
  assert(aim.aimPower >= 0.05 && aim.aimPower <= 1, 'Bot ordinary throw power within legal bounds');

  const hopState = { ...ord, phase: 'HOP_OUT' as const, stone: { ...ord.stone, location: 'IN_CLASS' as const, regionId: 'P1' } };
  const botStep = decideBotOrdinaryStep(hopState);
  assert(Boolean(botStep), 'Bot selects a legal candidate during HOP_OUT');

  const readyEyesClosed = createTraditionalReadyState({
    ...READY_SCENARIOS.ready_clean_court.setup,
    initialPhase: 'READY_EYES_CLOSED_STEP',
    initialVisibilityMode: 'EYES_CLOSED',
  });
  const perception = getReadyPerceptionSnapshot(readyEyesClosed);
  assert(perception.areEyesClosed === true && perception.visibleHouses === null, 'Perception snapshot hides houses when eyes closed');
  assert(perception.canSeeEkyanaPosition === false && perception.canSeeCourtGeometry === false, 'Perception snapshot hides stone & geometry when eyes closed');

  const stepIntent = decideBotReadyAction(perception, 'READY_EYES_CLOSED_STEP', 9, 2);
  assert(stepIntent.action === 'STEP', 'Bot produces STEP intent using perception snapshot only');

  const callIntent = decideBotReadyAction(perception, 'READY_AWAITING_CALL', 9, 2);
  assert(callIntent.action === 'CALL_READY', 'Bot calls READY? when eyes closed');

  const matchHb = createTraditionalMatchState(TRADITIONAL_MATCH_SCENARIOS.match_house_building_ready.setup);
  const backThrow = decideBotBackwardThrow(matchHb, 5);
  assert(backThrow.throwPower >= 0.05 && backThrow.throwPower <= 1.2, 'Bot backward throw power bounded');

  const matchKii = createTraditionalMatchState(TRADITIONAL_MATCH_SCENARIOS.match_kiiyambi_negotiation.setup);
  const kiiReqRes = requestKiiyambi(matchKii, 'P2', 'right', 'traversal');
  const req = kiiReqRes.state.kiiyambiRequests[0];
  assert(decideBotKiiyambiResponse(req, kiiReqRes.state) === true, 'Bot fairly considers Kiiyambi request from non-withdrawn rival');
  const afterWithdraw = withdrawParticipant(kiiReqRes.state, 'namukasa');
  assert(
    decideBotKiiyambiResponse(req, afterWithdraw.state) === false,
    'Bot never grants Kiiyambi after owner withdraws'
  );
}

// 5. Character pose & animation-state synchronization via TraditionalSandboxDriver
{
  const driver = new TraditionalSandboxDriver();
  driver.setActive(true);

  // READY eyes-closed pose
  driver.loadReadyScenario('ready_clean_court');
  driver.launchReadyPrepThrow({ x: 0.5, y: 0.03 });
  const readySnap = driver.getSnapshot();
  assert(readySnap.readyPerception.areEyesClosed === true, 'READY enters eyes-closed perception after prep throw');
  const readyPosesImmediate = driver.getCharacterPoses(1.0);
  assert(readyPosesImmediate.kato!.mode === 'THROW_FOLLOW', 'Prep throw plays THROW_FOLLOW immediately');
  assert(readyPosesImmediate.kato!.eyesClosed === true, 'Character pose sets eyesClosed=true during eyes-closed READY');
  driver.update(0.6, 1.6);
  const readyPoses = driver.getCharacterPoses(1.6);
  const katoReadyPose = readyPoses.kato!;
  assert(katoReadyPose.eyesClosed === true, 'Character pose keeps eyesClosed=true after throw follow-through');
  assert(katoReadyPose.mode === 'EYES_CLOSED_STEP', 'Character pose settles into EYES_CLOSED_STEP mode');

  // House Building backward throw -> HOUSE_MARK crouch + spectator cheer + call banner
  driver.loadMatchScenario('match_house_building_ready');
  const hbPosesBefore = driver.getCharacterPoses(1.0);
  assert(hbPosesBefore.kato!.facingYaw === Math.PI, 'Active player faces away from court at far end for backward throw');
  assert(hbPosesBefore.namukasa !== undefined, 'Spectator pose generated for non-active player');

  const p2Reg = driver.getSnapshot().matchState.topology.regions.find((r) => r.id === 'P2')!;
  driver.throwBackwardHouse(getRegionVisualLabelPoint(p2Reg));
  const afterClaimSnap = driver.getSnapshot();
  assert(afterClaimSnap.matchState.houses.P2?.ownerId === 'kato', 'Valid backward throw claims P2');
  assert(afterClaimSnap.activeCallBanner?.callId === 'HOUSE_BUILT', 'HOUSE_BUILT call banner triggered');

  // Verify snapshot exposes natural stage label and no internal enum
  assert(!afterClaimSnap.stageLabel.includes('HOUSE_BUILDING_PENDING'), 'Stage label is player-facing');

  // Verify withdrawn player receives DEFEAT_SLUMP reaction
  driver.loadMatchScenario('match_withdrawal_protected');
  driver.matchWithdrawPlayer('auma');
  const postWithdrawPoses = driver.getCharacterPoses(2.0);
  assert(postWithdrawPoses.auma?.mode === 'DEFEAT_SLUMP', 'Withdrawn player displays respectful DEFEAT_SLUMP pose');

  // TRC-01 Driver Integration Checks:
  // A1) Default Ordinary Progression Chances = 0: first OFF immediately ends turn & passes to next player
  driver.loadScenario('clean_court');
  assert(
    driver.getSnapshot().state.agreedChanceAllowance === 0,
    'Default ordinary chance allowance must be 0 (optional, not mandatory)'
  );
  driver.handleCourtPointerClick(0.05, 0.5); // Outside foul -> flight + bounce + settle -> TURN_OFF -> auto rotate
  for (let i = 0; i < 14; i++) {
    driver.update(0.25, 3.0 + i * 0.25);
  }
  const afterDefaultOff = driver.getSnapshot();
  const afterDefaultActive =
    afterDefaultOff.state.participants[afterDefaultOff.state.activeParticipantIndex];
  assert(
    afterDefaultActive.participantId === 'namukasa',
    'Default ordinary OFF immediately ends Kato turn and passes to Namukasa'
  );
  driver.advanceTurn();
  const katoResumed =
    driver.getSnapshot().state.participants[driver.getSnapshot().state.activeParticipantIndex];
  assert(
    katoResumed.participantId === 'kato' && katoResumed.currentTargetRegionId === 'P1',
    'Kato resumes exact target P1 when his turn returns'
  );

  // A2) Optional Ordinary Progression Chances (when opted into 3): OFF retains turn with 2 retries left
  driver.loadScenario('clean_court');
  driver.setOrdinaryChanceAllowance(3);
  driver.handleCourtPointerClick(0.05, 0.5); // Outside foul -> consumes 1 of 3 optional chances
  for (let i = 0; i < 12; i++) {
    driver.update(0.25, 4.0 + i * 0.25);
  }
  const afterRetryWait = driver.getSnapshot();
  const activeAfterRetry = afterRetryWait.state.participants[afterRetryWait.state.activeParticipantIndex];
  assert(activeAfterRetry.participantId === 'kato', 'Kato keeps turn after OFF when optional chances remain');
  assert(afterRetryWait.state.phase === 'TOSS_AIM', 'Driver stays in TOSS_AIM to retry same target');
  assert(activeAfterRetry.currentTargetRegionId === 'P1', 'Target P1 preserved');
  assert(activeAfterRetry.chancesRemaining === 2, 'Chances decremented cleanly to 2');

  // A3) Digital-matched toss charge start power, min-hold cancel, and ballistic bounce
  driver.loadScenario('clean_court');
  driver.startTossCharge();
  assert(
    driver.getSnapshot().isChargingToss && Math.abs(driver.getSnapshot().tossChargePower - 0.02) < 0.001,
    'startTossCharge begins from AIM_CHARGE_START_POWER (0.02) matching Digital 5/10'
  );
  driver.releaseTossCharge(); // immediate release < 65ms cancels gently
  assert(
    !driver.getSnapshot().stoneInFlight && driver.getSnapshot().state.phase === 'TOSS_AIM',
    'Quick release under min-hold cancels toss gently matching Digital 5/10'
  );
  const p1CenterCheck = getRegionVisualLabelPoint(
    driver.getSnapshot().state.topology.regions.find((r) => r.id === 'P1')!
  );
  driver.launchStoneThrow(p1CenterCheck);
  let sawBounce1 = false;
  for (let i = 0; i < 40; i++) {
    driver.update(0.04, 10.0 + i * 0.04);
    if (driver.getCameraFocusState().stoneBounces === 1) sawBounce1 = true;
    if (!driver.getSnapshot().stoneInFlight) break;
  }
  assert(sawBounce1, 'Traditional stone flight performs realistic first bounce matching Digital 5/10');
  assert(
    driver.getSnapshot().state.phase === 'HOP_OUT',
    'Stone settles cleanly into P1 and transitions to HOP_OUT'
  );

  // A4) Clicking central X diagonal (0.5, 0.485) with AUTO straddles P4/P5 as TWO_FEET_OPEN instead of line foul
  const diagTopo = driver.getSnapshot().state.topology;
  const diagRegPt = (id: string) => getRegionVisualLabelPoint(diagTopo.regions.find((r) => r.id === id)!);
  for (const pt of [diagRegPt('P2'), diagRegPt('P3'), { x: 0.5, y: 0.485 }]) {
    driver.handleCourtPointerClick(pt.x, pt.y);
    driver.update(0.35, 12.0);
  }
  const afterDiagClick = driver.getSnapshot();
  assert(
    afterDiagClick.state.phase === 'HOP_OUT' &&
      afterDiagClick.state.lastStance === 'TWO_FEET_OPEN' &&
      afterDiagClick.state.currentTierIndex === 3,
    'AUTO click on central X (0.5, 0.485) cleanly straddles P4/P5 with TWO_FEET_OPEN'
  );

  // A5) READY mode central X diagonal straddle succeeds with OPEN peek call
  driver.loadReadyScenario('ready_clean_court');
  driver.launchReadyPrepThrow();
  const rTopo = driver.getSnapshot().readyState.topology;
  const rRegPt = (id: string) => getRegionVisualLabelPoint(rTopo.regions.find((r) => r.id === id)!);
  for (const id of ['P1', 'P2', 'P3'] as const) {
    driver.takeReadyStep(rRegPt(id));
    driver.readyCallQuery();
    driver.readyCloseEyes();
  }
  driver.takeReadyStep({ x: 0.5, y: 0.485 });
  const readyDiagSnap = driver.getSnapshot().readyState;
  assert(
    readyDiagSnap.phase === 'READY_AWAITING_CALL' && readyDiagSnap.pendingStep?.eligiblePeekCall === 'OPEN',
    'READY straddle across central X (0.5, 0.485) lands legally with OPEN call available'
  );

  // B) Rule 3: Failed backward throw in driver MATCH mode with chances left resets directly to READY P1
  driver.loadMatchScenario('match_invalid_backward_throw');
  driver.throwBackwardHouse({ x: 0.05, y: 0.5 });
  const afterBackMiss = driver.getSnapshot();
  assert(afterBackMiss.matchState.stage === 'READY', 'Driver matchState.stage transitions immediately to READY after failed house throw');
  assert(afterBackMiss.readyState.phase === 'READY_PREP_AIM', 'READY restarts at prep aim from P1');

  // C) Rule 4: Clicking the stone class after picking up Ekyana triggers STEPPED_ON_STONE_CLASS; skipping it to START completes P1
  driver.loadScenario('clean_court');
  const topo = afterRetryWait.state.topology;
  const regPt = (id: string) => getRegionVisualLabelPoint(topo.regions.find((r) => r.id === id)!);
  const p1Pt = regPt('P1');
  driver.handleCourtPointerClick(p1Pt.x, p1Pt.y); // throws P1
  for (let i = 0; i < 6; i++) driver.update(0.2, 5.0 + i * 0.2); // finish flight -> HOP_OUT
  const p2Pt = regPt('P2');
  const p3Pt = regPt('P3');
  const p4Pt = regPt('P4');
  const p6Pt = regPt('P6');
  const p7Pt = regPt('P7');
  const s1Pt = regPt('S1');
  const farPt = topo.anchorZones.find((z) => z.kind === 'far_exit_zone')!.center;
  void farPt;
  const startPt = topo.anchorZones.find((z) => z.kind === 'start_zone')!.center;
  // Outbound onto S1 automatically triggers turnAroundInCourt() -> HOP_BACK when hopAnim finishes
  for (const pt of [p2Pt, p3Pt, p4Pt, p6Pt, p7Pt, s1Pt]) {
    driver.handleCourtPointerClick(pt.x, pt.y);
    driver.update(0.35, 6.0);
  }
  assert(driver.getSnapshot().state.phase === 'HOP_BACK', 'Driver automatically enters HOP_BACK at S1');
  for (const pt of [p7Pt, p6Pt, p4Pt, p3Pt, p2Pt]) {
    driver.handleCourtPointerClick(pt.x, pt.y);
    driver.update(0.35, 6.8);
  }
  driver.retrieveEkyana();
  assert(driver.getSnapshot().state.stone.retrievedThisTraversal === true, 'Driver collected Ekyana from P1');
  // Clicking P1 after collecting Ekyana must trigger STEPPED_ON_STONE_CLASS (Rule 4)
  driver.handleCourtPointerClick(p1Pt.x, p1Pt.y);
  assert(
    driver.getSnapshot().state.lastOffEvent?.reason === 'STEPPED_ON_STONE_CLASS',
    'Driver click into stone class P1 after Ekyana pickup triggers STEPPED_ON_STONE_CLASS (Rule 4)'
  );
  // Clicking start exit legally completes when exiting cleanly
  driver.loadScenario('clean_court');
  driver.handleCourtPointerClick(p1Pt.x, p1Pt.y);
  for (let i = 0; i < 6; i++) driver.update(0.2, 8.0 + i * 0.2);
  for (const pt of [p2Pt, p3Pt, p4Pt, p6Pt, p7Pt, s1Pt]) {
    driver.handleCourtPointerClick(pt.x, pt.y);
    driver.update(0.35, 8.5);
  }
  for (const pt of [p7Pt, p6Pt, p4Pt, p3Pt, p2Pt]) {
    driver.handleCourtPointerClick(pt.x, pt.y);
    driver.update(0.35, 9.0);
  }
  driver.retrieveEkyana();
  driver.handleCourtPointerClick(startPt.x, startPt.y);
  const doneSnap = driver.getSnapshot();
  assert(
    doneSnap.state.participants[doneSnap.state.activeParticipantIndex].currentTargetRegionId === 'P2',
    'Skipping blocked P1 to START legally completes P1 in driver'
  );
}

console.log('ALL Traditional SONKO Experience & Presentation + TRC-01 Driver Tests (Phase 09F) PASSED.');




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
}

console.log('ALL Traditional SONKO Experience & Presentation Tests (Phase 09F) PASSED.');

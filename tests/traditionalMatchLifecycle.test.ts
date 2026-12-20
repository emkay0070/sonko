import {
  attemptTraditionalStep,
  createTraditionalMatchState,
  getActiveMatchParticipant,
  getNextUnclaimedOrdinaryClass,
  requestKiiyambi,
  resolveBackwardHouseThrow,
  respondToKiiyambiRequest,
  rotateMatchTurn,
  TRADITIONAL_MATCH_SCENARIOS,
  transitionMatchToReady,
  updateMatchBlockerConfig,
  withdrawParticipant,
  type TraditionalMatchState,
} from '../src/game/traditional';
import { getRegionVisualLabelPoint } from '../src/game/architecture/courtTopology';
import { isRulesetLaunchable } from '../src/game/architecture/rulesetRegistry';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function centerOf(state: TraditionalMatchState, id: string) {
  const reg = state.topology.regions.find((r) => r.id === id);
  assert(Boolean(reg), `Region ${id} must exist`);
  return getRegionVisualLabelPoint(reg!);
}

console.log('Running Traditional SONKO Match Lifecycle Tests (Phase 09E)...');

// 0. Active launchability check (reserved disciplines remain non-launchable)
assert(
  isRulesetLaunchable('traditional_sonko_v1'),
  'traditional_sonko_v1 must be launchable'
);
assert(!isRulesetLaunchable('kisenda_reserved'), 'kisenda_reserved must remain non-launchable');
assert(!isRulesetLaunchable('competition_reserved'), 'competition_reserved must remain non-launchable');

// 1. Backward house-building throw: valid rectangle & central X triangle claims + ends turn
{
  const m = createTraditionalMatchState(TRADITIONAL_MATCH_SCENARIOS.match_house_building_ready.setup);
  assert(m.stage === 'HOUSE_BUILDING', 'Scenario must start in HOUSE_BUILDING');
  assert(getActiveMatchParticipant(m).participantId === 'kato', 'Kato starts');

  const claimP2 = resolveBackwardHouseThrow(m, centerOf(m, 'P2'));
  assert(claimP2.legal && claimP2.claimedRegionId === 'P2', 'Clean backward throw claims P2');
  assert(claimP2.turnRotated === true, 'Successful house acquisition ends turn');
  assert(claimP2.state.houses.P2?.ownerId === 'kato', 'Kato owns P2');
  assert(claimP2.state.houses.P2?.initial === 'K', 'Personal chalk initial recorded');
  assert(
    getActiveMatchParticipant(claimP2.state).participantId === 'namukasa',
    'Turn rotates to Namukasa'
  );

  // Claim a central X triangular class (P4) directly
  const mTri = createTraditionalMatchState(
    TRADITIONAL_MATCH_SCENARIOS.match_house_building_ready.setup
  );
  const claimP4 = resolveBackwardHouseThrow(mTri, centerOf(mTri, 'P4'));
  assert(claimP4.legal && claimP4.claimedRegionId === 'P4', 'Central triangle P4 is claimable');
  assert(claimP4.state.houses.P4?.ownerId === 'kato', 'Kato owns triangle P4');
}

// 2. Invalid backward throws: line foul, outside foul, already-owned (own & opponent), retry without repeating READY
{
  const m = createTraditionalMatchState(
    TRADITIONAL_MATCH_SCENARIOS.match_invalid_backward_throw.setup
  );
  const initialChances = m.houseBuilding!.chancesRemaining;
  assert(initialChances === 3, 'Default agreed chance allowance is 3');

  // Outside court foul
  const out = resolveBackwardHouseThrow(m, { x: 0.05, y: 0.5 });
  assert(!out.legal && !out.turnRotated, 'Outside foul keeps turn while chances remain');
  assert(out.state.stage === 'HOUSE_BUILDING', 'Retry stays in HOUSE_BUILDING without repeating READY');
  assert(out.state.houseBuilding!.chancesRemaining === 2, 'Outside foul consumes 1 chance');

  // Boundary line foul
  const line = resolveBackwardHouseThrow(out.state, {
    x: 0.5,
    y: out.state.topology.boundsNorm!.top,
  });
  assert(!line.legal && line.state.houseBuilding!.lastVerdict === 'LINE_FOUL', 'Line touch is LINE_FOUL');
  assert(line.state.houseBuilding!.chancesRemaining === 1, 'Line foul consumes 1 chance');

  // Own house foul (P1 owned by Kato)
  const own = resolveBackwardHouseThrow(line.state, centerOf(line.state, 'P1'));
  assert(
    !own.legal && own.turnRotated === true,
    '3rd foul (landing on own house P1) exhausts chances and rotates turn'
  );
  const katoAfter = own.state.participants.find((p) => p.participantId === 'kato')!;
  assert(
    katoAfter.nextTurnStartStage === 'READY',
    'Default provisional houseExhaustionNextTurn queues READY'
  );

  // Opponent house foul (P3 owned by Namukasa)
  const m2 = createTraditionalMatchState(
    TRADITIONAL_MATCH_SCENARIOS.match_invalid_backward_throw.setup
  );
  const opp = resolveBackwardHouseThrow(m2, centerOf(m2, 'P3'));
  assert(
    !opp.legal && opp.state.houseBuilding!.lastVerdict === 'ALREADY_OWNED_FOUL',
    'Opponent house P3 landing is ALREADY_OWNED_FOUL'
  );
  assert(opp.state.houseBuilding!.chancesRemaining === 2, 'Opponent house foul consumes 1 chance');
}

// 3. House-building chance exhaustion under BOTH provisional configs
{
  const mReady = createTraditionalMatchState({
    ...TRADITIONAL_MATCH_SCENARIOS.match_house_chance_exhaustion.setup,
    config: { agreedChanceAllowance: 1, houseExhaustionNextTurn: 'PROVISIONAL_RETURN_TO_READY' },
  });
  const exReady = resolveBackwardHouseThrow(mReady, centerOf(mReady, 'P1'));
  assert(exReady.turnRotated === true, 'Exhaustion rotates turn');
  const katoR = exReady.state.participants.find((p) => p.participantId === 'kato')!;
  assert(katoR.nextTurnStartStage === 'READY', 'Provisional exhaustion sets next turn to READY');
  const backToKatoR = rotateMatchTurn(exReady.state);
  assert(backToKatoR.stage === 'READY', 'When Kato turn returns, stage starts at READY');

  const mOrd = createTraditionalMatchState({
    ...TRADITIONAL_MATCH_SCENARIOS.match_house_chance_exhaustion.setup,
    config: { agreedChanceAllowance: 1, houseExhaustionNextTurn: 'ORDINARY_P1_ALTERNATIVE' },
  });
  const exOrd = resolveBackwardHouseThrow(mOrd, centerOf(mOrd, 'P1'));
  const katoO = exOrd.state.participants.find((p) => p.participantId === 'kato')!;
  assert(katoO.nextTurnStartStage === 'ORDINARY', 'Alternative config sets next turn to ORDINARY');
  const backToKatoO = rotateMatchTurn(exOrd.state);
  assert(backToKatoO.stage === 'ORDINARY', 'When Kato turn returns, stage starts at ORDINARY');
}

// 4. Persistent individual house ownership affects actual ordinary gameplay (skip conquered targets, forbidden rival, own house rest)
{
  const m = createTraditionalMatchState(TRADITIONAL_MATCH_SCENARIOS.match_multiple_houses.setup);
  // Preconfigured: P1 (Namukasa), P2 (Kato), P4 (Namukasa), P6 (Kato)
  const nextTarget = getNextUnclaimedOrdinaryClass(m.houses, null);
  assert(nextTarget === 'P3', 'Conquered P1 and P2 must be skipped; next target is P3');

  // Stepping into Namukasa's rival house P1 is strictly forbidden
  const rivalStep = attemptTraditionalStep(
    { ...m.ordinary, phase: 'HOP_OUT', stone: { ...m.ordinary.stone, location: 'IN_CLASS', regionId: 'P3' } },
    { point: centerOf(m, 'P1'), stance: 'ONE_FOOT', legUsed: 'RIGHT' }
  );
  assert(!rivalStep.legal && rivalStep.offEvent?.reason === 'ILLEGAL_HOUSE_ENTRY', 'Rival house P1 forbidden');

  // Resting inside own house P2 with both feet after skipping P1 is legal
  const ownRest = attemptTraditionalStep(
    { ...m.ordinary, phase: 'HOP_OUT', stone: { ...m.ordinary.stone, location: 'IN_CLASS', regionId: 'P3' } },
    { point: centerOf(m, 'P2'), stance: 'HOUSE_REST', legUsed: 'RIGHT' }
  );
  assert(ownRest.legal, 'Own house P2 allows legal two-foot rest');

  // Ownership persists across turn rotation
  const rotated = rotateMatchTurn(m);
  assert(rotated.houses.P1?.ownerId === 'namukasa' && rotated.houses.P2?.ownerId === 'kato', 'Houses persist after turn rotation');
}

// 5. Complete voluntary Kiiyambi lifecycle: request, refuse, accept (traversal & turn), multiple simultaneous grants, turn expiry, forbidden in READY, forbidden for withdrawn owner
{
  const m = createTraditionalMatchState(TRADITIONAL_MATCH_SCENARIOS.match_kiiyambi_negotiation.setup);
  // P2 = Namukasa, P4 = Auma

  // Request on own or unclaimed fails
  const unclaimedReq = requestKiiyambi(m, 'P1', 'right', 'traversal');
  assert(!unclaimedReq.legal, 'Cannot request Kiiyambi on unclaimed class');

  // Request on Namukasa P2 -> Refuse
  const req1 = requestKiiyambi(m, 'P2', 'right', 'traversal');
  assert(req1.legal, 'Valid Kiiyambi request on Namukasa P2');
  const req1Id = req1.state.kiiyambiRequests[0].id;
  const refused = respondToKiiyambiRequest(req1.state, req1Id, false);
  assert(refused.legal && refused.state.kiiyambiRequests[0].status === 'REFUSED', 'Refusal recorded');
  assert(refused.state.ordinary.activeKiiyambiZones.length === 0, 'Refused request creates no zone');

  // Multiple independent simultaneous grants (P2 traversal + P4 turn)
  const req2 = requestKiiyambi(refused.state, 'P2', 'right', 'traversal');
  const req2Id = req2.state.kiiyambiRequests[1].id;
  const acc2 = respondToKiiyambiRequest(req2.state, req2Id, true);
  assert(acc2.state.ordinary.activeKiiyambiZones.length === 1, 'First grant activates 1 zone');

  const req3 = requestKiiyambi(acc2.state, 'P4', 'left', 'turn');
  const req3Id = req3.state.kiiyambiRequests[2].id;
  const acc3 = respondToKiiyambiRequest(req3.state, req3Id, true);
  assert(acc3.state.ordinary.activeKiiyambiZones.length === 2, 'Multiple independent simultaneous Kiiyambi grants active');

  // Turn-duration grant expires when leaving player rotates turn
  const rot1 = rotateMatchTurn(acc3.state); // Namukasa
  const katoGrantsAfterLeave = rot1.ordinary.grantsByParticipant.kato ?? [];
  assert(
    katoGrantsAfterLeave.every((g) => g.duration !== 'turn'),
    'Turn-duration Kiiyambi grant expires on turn end'
  );
  assert(
    katoGrantsAfterLeave.some((g) => g.duration === 'traversal'),
    'Traversal-duration grant stays tracked until traversal consumed'
  );

  // Disabling multiple simultaneous grants keeps only the newest grant
  const singleOnly = updateMatchBlockerConfig(acc2.state, {
    allowMultipleSimultaneousKiiyambi: false,
  });
  const req4 = requestKiiyambi(singleOnly, 'P4', 'left', 'traversal');
  const acc4 = respondToKiiyambiRequest(req4.state, req4.state.kiiyambiRequests[req4.state.kiiyambiRequests.length - 1].id, true);
  assert(acc4.state.ordinary.activeKiiyambiZones.length === 1, 'Single-grant toggle limits to 1 zone');

  // Forbidden during READY (and cancels pending requests)
  const pendingReq = requestKiiyambi(m, 'P2', 'left', 'turn');
  const inReady = transitionMatchToReady(pendingReq.state);
  assert(inReady.state.stage === 'READY', 'Transitioned into READY');
  assert(
    inReady.state.kiiyambiRequests[0].status === 'CANCELLED',
    'Pending Kiiyambi requests cancelled when entering READY'
  );
  const readyReq = requestKiiyambi(inReady.state, 'P2', 'left', 'traversal');
  assert(!readyReq.legal, 'Kiiyambi strictly forbidden during READY');
}

// 6. Permanent voluntary withdrawal & protected loser houses
{
  const m = createTraditionalMatchState(TRADITIONAL_MATCH_SCENARIOS.match_withdrawal_protected.setup);
  // Auma holds P1, P2, P3, P4 (4 houses); Kato holds P5; Namukasa holds P6
  // Kato requests Kiiyambi on Auma's P2 first (pending)
  const req = requestKiiyambi(m, 'P2', 'right', 'traversal');
  const withdrew = withdrawParticipant(req.state, 'auma');
  assert(withdrew.legal && !withdrew.matchCompleted, '2 eligible players remain so match continues');

  const aumaRec = withdrew.state.participants.find((p) => p.participantId === 'auma')!;
  assert(aumaRec.withdrawn === true, 'Auma marked permanently withdrawn');
  assert(
    ['P1', 'P2', 'P3', 'P4'].every((id) => withdrew.state.houses[id]?.isProtectedLoserHouse),
    'All withdrawn player houses become protected loser houses'
  );
  assert(
    withdrew.state.kiiyambiRequests[0].status === 'CANCELLED',
    'Pending Kiiyambi request involving withdrawn player cancelled'
  );

  // Cannot request Kiiyambi from withdrawn owner
  const afterReq = requestKiiyambi(withdrew.state, 'P2', 'right', 'traversal');
  assert(!afterReq.legal, 'Protected loser house cannot grant Kiiyambi');

  // Cannot rejoin / withdraw twice
  const reWithdraw = withdrawParticipant(withdrew.state, 'auma');
  assert(!reWithdraw.legal, 'Withdrawn player cannot withdraw again or rejoin');

  // Protected loser house remains forbidden in traversal
  const stepIntoProtected = attemptTraditionalStep(
    {
      ...withdrew.state.ordinary,
      phase: 'HOP_OUT',
      stone: { ...withdrew.state.ordinary.stone, location: 'IN_CLASS', regionId: 'P7' },
    },
    { point: centerOf(withdrew.state, 'P1'), stance: 'ONE_FOOT', legUsed: 'RIGHT' }
  );
  assert(
    !stepIntoProtected.legal && stepIntoProtected.offEvent?.reason === 'ILLEGAL_HOUSE_ENTRY',
    'Withdrawn protected house P1 remains forbidden to remaining players'
  );
}

// 7. Match completion: LAST_PLAYER_STANDING instant win (even with fewer houses)
{
  const m = createTraditionalMatchState(
    TRADITIONAL_MATCH_SCENARIOS.match_last_player_standing.setup
  );
  // Namukasa has 3 houses, Kato has 1 house
  const win = withdrawParticipant(m, 'namukasa');
  assert(win.legal && win.matchCompleted === true, 'Last remaining eligible player wins immediately');
  assert(win.state.stage === 'MATCH_COMPLETE', 'Stage transitions to MATCH_COMPLETE');
  assert(
    win.state.completion?.reason === 'LAST_PLAYER_STANDING',
    'Reason is LAST_PLAYER_STANDING'
  );
  assert(
    win.state.completion?.winnerIds.length === 1 && win.state.completion.winnerIds[0] === 'kato',
    'Kato wins despite holding fewer houses (1 vs 3)'
  );
}

// 8. Match completion: ALL_NINE_CLAIMED_WINNER (withdrawn top holder excluded) & ALL_NINE_CLAIMED_DRAW
{
  // Setup: Auma withdrawn (4 houses), Kato (2 houses), Namukasa (2 houses), only S2 unclaimed
  const mWin = createTraditionalMatchState(TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup);
  const katoClaimsS2 = resolveBackwardHouseThrow(mWin, centerOf(mWin, 'S2'));
  assert(katoClaimsS2.legal && katoClaimsS2.matchCompleted === true, 'Claiming 9th house ends match');
  assert(
    katoClaimsS2.state.completion?.reason === 'ALL_NINE_CLAIMED_WINNER',
    'Top eligible player wins'
  );
  assert(
    katoClaimsS2.state.completion?.winnerIds[0] === 'kato',
    'Kato (3 houses) beats Namukasa (2) AND withdrawn Auma (4)'
  );
  const aumaRank = katoClaimsS2.state.completion?.rankings.find((r) => r.participantId === 'auma');
  assert(
    aumaRank?.eligible === false && aumaRank.rank === null && aumaRank.isWinner === false,
    'Withdrawn Auma is excluded from winning/ranking despite holding 4 houses'
  );

  // Equal eligible totals draw (no default tiebreaker): Kato 3, Namukasa 3, Auma withdrawn 2, S2 left
  const mDraw = createTraditionalMatchState({
    scenarioId: 'match_draw_setup',
    players: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.players,
    preconfiguredHouses: {
      P1: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.preconfiguredHouses!.P1, // Auma withdrawn
      P2: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.preconfiguredHouses!.P2, // Auma withdrawn
      P3: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.preconfiguredHouses!.P5, // Kato
      P4: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.preconfiguredHouses!.P5, // Kato
      P5: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.preconfiguredHouses!.P7, // Namukasa
      P6: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.preconfiguredHouses!.P7, // Namukasa
      P7: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.preconfiguredHouses!.P7, // Namukasa
      S1: TRADITIONAL_MATCH_SCENARIOS.match_draw_setup.setup.preconfiguredHouses!.P1, // Auma withdrawn
    },
    initialStage: 'HOUSE_BUILDING',
    initialActivePlayerId: 'kato',
  });
  const drawRes = resolveBackwardHouseThrow(mDraw, centerOf(mDraw, 'S2'));
  assert(drawRes.legal && drawRes.matchCompleted === true, '9th house triggers completion');
  assert(drawRes.state.completion?.reason === 'ALL_NINE_CLAIMED_DRAW', 'Equal eligible totals (3 vs 3) draw');
  assert(drawRes.state.completion?.isDraw === true, 'isDraw flag is true');
  assert(
    Boolean(drawRes.state.completion?.winnerIds.includes('kato')) &&
      Boolean(drawRes.state.completion?.winnerIds.includes('namukasa')),
    'Both tied eligible players share draw without tiebreaker'
  );
}

console.log('ALL Traditional SONKO Match Lifecycle Tests (Phase 09E) PASSED.');

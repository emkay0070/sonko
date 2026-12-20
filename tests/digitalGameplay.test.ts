import {
  AIM_CHARGE_START_POWER,
  AIM_IDLE_POWER,
  aimPowerToDistance,
  buildCourtSquares,
  buildHopSequence,
  distanceToAimPower,
  evaluateClaimLanding,
  evaluateStoneLanding,
  getSquareCenter,
} from '../src/game/courtLayout';
import {
  CHALLENGE_MODIFIER_ORDER,
  countActiveModifiers,
  createDefaultModifiers,
  DIFFICULTY_PROFILES,
  resolveEffectiveGameplayRules,
  sanitizeChallengeModifiers,
  sanitizeDifficulty,
} from '../src/game/difficulty';
import { computeMatchRewards, getOutfitSpec, getVenueSpec } from '../src/game/progression';
import type {
  ChallengeModifiers,
  CourtSize,
  CourtVenueId,
  Difficulty,
  HudSnapshot,
  MatchRewardSummary,
  PlayerState,
  PlayMode,
} from '../src/game/types';
import { Sonko3DGameEngine, type EngineCosmetics } from '../src/scene3d/sonko3DGameEngine';
import type { SonkoCourt3D } from '../src/scene3d/sonkoCourt3D';

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function assertClose(actual: number, expected: number, eps: number, message: string) {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(`Assertion failed: ${message} (actual=${actual}, expected=${expected}, eps=${eps})`);
  }
}

function withDeterministicRandom<T>(value: number, fn: () => T): T {
  const origRandom = Math.random;
  Math.random = () => value;
  try {
    return fn();
  } finally {
    Math.random = origRandom;
  }
}

function withMockedNow<T>(startMs: number, fn: (advanceMs: (ms: number) => void) => T): T {
  const origNow = performance.now.bind(performance);
  let current = startMs;
  performance.now = () => current;
  try {
    return fn((ms: number) => {
      current += ms;
    });
  } finally {
    performance.now = origNow;
  }
}

function makeFakeCourt(): SonkoCourt3D {
  return {
    spawnBurst: () => {
      // No-op stub for headless Digital regression testing
    },
  } as unknown as SonkoCourt3D;
}

function makeCosmetics(overrides?: Partial<EngineCosmetics>): EngineCosmetics {
  const outfit = getOutfitSpec('banana_emerald');
  return {
    equippedStone: 'river_pebble',
    equippedOutfit: 'banana_emerald',
    equippedStencil: 'basket_weave',
    avatar: {
      hairStyle: 'braids',
      primaryColor: outfit.primaryColor,
      accentColor: outfit.accentColor,
    },
    previewVenue: 'kampala_murram',
    previewPlace: 'kampala_compound',
    previewCourtSize: 10,
    previewPeriod: 'midday',
    weatherMode: 'clear',
    ...overrides,
  };
}

function createHarness(cosmetics?: Partial<EngineCosmetics>) {
  let latestHud: HudSnapshot | null = null;
  const completions: Array<{
    reward: MatchRewardSummary;
    won: boolean;
    humanStats: PlayerState;
    venue: CourtVenueId;
    meta?: { mode: PlayMode; difficulty: Difficulty; modifiers: ChallengeModifiers };
  }> = [];

  const engine = new Sonko3DGameEngine(
    makeCosmetics(cosmetics),
    makeFakeCourt(),
    (snap) => {
      latestHud = snap;
    },
    (reward, won, humanStats, venue, meta) => {
      completions.push({ reward, won, humanStats, venue, meta });
    }
  );

  return {
    engine,
    getHud: () => {
      assert(latestHud !== null, 'HUD snapshot must be pushed');
      return latestHud!;
    },
    completions,
  };
}

function stepSeconds(engine: Sonko3DGameEngine, totalSec: number, dt = 0.02) {
  const steps = Math.ceil(totalSec / dt);
  for (let i = 0; i < steps; i++) {
    engine.update(dt);
  }
}

function makeKeyEvent(code: string, key = code): KeyboardEvent {
  return {
    code,
    key,
    preventDefault: () => {
      // No-op stub
    },
  } as unknown as KeyboardEvent;
}

/**
 * Forces a clean throw into the target square by calling the internal landing helper
 * deterministically via public charge/release with zero jitter (Math.random() = 0.5).
 */
function performDeterministicStoneThrow(
  engine: Sonko3DGameEngine,
  targetNx: number,
  targetNy: number,
  isClaim = false
) {
  withDeterministicRandom(0.5, () => {
    const internal = engine as unknown as {
      launchStoneWithCoords: (claim: boolean, tx: number, ty: number) => void;
    };
    internal.launchStoneWithCoords(isClaim, targetNx, targetNy);
  });
}

function flyStoneToRest(engine: Sonko3DGameEngine, getHud: () => HudSnapshot, maxSec = 2.5) {
  let elapsed = 0;
  const dt = 0.02;
  while (elapsed < maxSec) {
    withDeterministicRandom(0.5, () => engine.update(dt));
    elapsed += dt;
    const phase = getHud().phase;
    if (phase !== 'STONE_FLIGHT' && phase !== 'CLAIM_FLIGHT') return;
  }
}

console.log('Running Digital 5/10 SONKO Gameplay Regression Tests (PF-01C)...');

// ---------------------------------------------------------------------------
// 1. Court Layout Geometry (5-square and 10-square Digital courts)
// ---------------------------------------------------------------------------
{
  const sq5 = buildCourtSquares(5);
  assert(sq5.length === 5, '5-square court must contain exactly 5 squares');
  assert(sq5.filter((s) => s.isHome).length === 1, '5-square court must have 1 Home arch');
  assert(sq5.find((s) => s.id === 5)?.isHome === true, 'Square 5 must be Home');
  assert(sq5.filter((s) => s.isDouble).map((s) => s.id).join(',') === '2,3', '5-square doubles must be 2,3');

  const sq10 = buildCourtSquares(10);
  assert(sq10.length === 10, '10-square court must contain exactly 10 squares');
  assert(sq10.filter((s) => s.isHome).length === 1, '10-square court must have 1 Home arch');
  assert(sq10.find((s) => s.id === 10)?.isHome === true, 'Square 10 must be Home');
  assert(
    sq10.filter((s) => s.isDouble).map((s) => s.id).join(',') === '4,5,7,8',
    '10-square doubles must be 4,5,7,8'
  );

  // Aim power <-> distance inverse round-trip
  for (const p of [0, 0.06, 0.25, 0.5, 0.75, 1.0]) {
    const dist = aimPowerToDistance(p);
    const inv = distanceToAimPower(dist);
    assertClose(inv, p, 1e-6, `distanceToAimPower(aimPowerToDistance(${p})) must round-trip`);
  }
}

// ---------------------------------------------------------------------------
// 2. Stone Landing & House Claim Evaluation
// ---------------------------------------------------------------------------
{
  const sq10 = buildCourtSquares(10);
  const s1 = sq10.find((s) => s.id === 1)!;
  const s1Center = getSquareCenter(s1);

  const bullseye = evaluateStoneLanding(sq10, s1Center.x, s1Center.y, 1, 0.016);
  assert(bullseye.status === 'BULLSEYE' && bullseye.landedSquareId === 1, 'Center toss must be BULLSEYE');

  const clean = evaluateStoneLanding(sq10, s1.x + s1.w * 0.18, s1.y + s1.h * 0.5, 1, 0.016);
  assert(clean.status === 'CLEAN' && clean.landedSquareId === 1, 'Safe off-center toss must be CLEAN');

  const lineFoul = evaluateStoneLanding(sq10, s1.x + 0.005, s1Center.y, 1, 0.016);
  assert(lineFoul.status === 'LINE_FOUL' && lineFoul.landedSquareId === 1, 'Chalk edge toss must be LINE_FOUL');

  const s2Center = getSquareCenter(sq10.find((s) => s.id === 2)!);
  const wrongSq = evaluateStoneLanding(sq10, s2Center.x, s2Center.y, 1, 0.016);
  assert(wrongSq.status === 'OUTSIDE_FOUL' && wrongSq.landedSquareId === 2, 'Wrong square must be OUTSIDE_FOUL with landedSquareId=2');

  const miss = evaluateStoneLanding(sq10, 0.02, 0.02, 1, 0.016);
  assert(miss.status === 'OUTSIDE_FOUL' && miss.landedSquareId === null, 'Out-of-court toss must return landedSquareId=null');

  // Backward claim evaluation
  const claimOk = evaluateClaimLanding(sq10, {}, s2Center.x, s2Center.y, 0.015);
  assert(claimOk.status === 'CLAIMED' && claimOk.squareId === 2, 'Unclaimed interior square must be CLAIMED');

  const claimOwned = evaluateClaimLanding(sq10, { 2: 1 }, s2Center.x, s2Center.y, 0.015);
  assert(claimOwned.status === 'ALREADY_OWNED' && claimOwned.squareId === 2, 'Owned square must be ALREADY_OWNED');

  const claimLine = evaluateClaimLanding(sq10, {}, s1.x + 0.004, s1Center.y, 0.015);
  assert(claimLine.status === 'LINE_FOUL' && claimLine.squareId === 1, 'Chalk edge claim must be LINE_FOUL');

  const homeCenter = getSquareCenter(sq10.find((s) => s.id === 10)!);
  const claimHome = evaluateClaimLanding(sq10, {}, homeCenter.x, homeCenter.y, 0.015);
  assert(claimHome.status === 'OUTSIDE_FOUL' && claimHome.squareId === null, 'Home arch cannot be claimed as a House');
}

// ---------------------------------------------------------------------------
// 3. Hop Sequence Rules (skip stone, 2-feet doubles, own house rest, rival skip)
// ---------------------------------------------------------------------------
{
  const sq10 = buildCourtSquares(10);
  // Stone on Square 1 -> skip row 0 outbound, land 2-feet on 4-5 & 7-8, Home rest on 10, pick up stone on row 1 return (Square 2)
  const seq1 = buildHopSequence(sq10, 1, {}, 0);
  assert(!seq1.outSteps.some((st) => st.squares.includes(1)), 'Outbound must skip stone square 1');
  const dblOut = seq1.outSteps.find((st) => st.row === 3);
  assert(dblOut?.stance === 'TWO_FEET' && dblOut.squares.join(',') === '4,5', '4-5 must be TWO_FEET');
  assert(seq1.outSteps[seq1.outSteps.length - 1].stance === 'HOUSE_REST', 'Home arch must be HOUSE_REST');
  const pickupStep = seq1.backSteps.find((st) => st.triggersPickupAfterLand);
  assert(pickupStep !== undefined && pickupStep.squares.includes(2), 'Return pickup for stone 1 must trigger at Square 2');

  // Stone on double Square 4 -> player hops onto 5 (ONE_FOOT) on both outbound & return, picking up on same row return
  const seq4 = buildHopSequence(sq10, 4, {}, 0);
  const row3Out = seq4.outSteps.find((st) => st.row === 3);
  assert(row3Out?.squares.join(',') === '5' && row3Out.stance === 'ONE_FOOT', 'With stone in 4, Square 5 must be ONE_FOOT');
  const row3Back = seq4.backSteps.find((st) => st.row === 3);
  assert(row3Back?.triggersPickupAfterLand === true, 'Pickup must trigger on return step of same double row');

  // Own house grants HOUSE_REST; rival house is skipped completely
  const seqHouses = buildHopSequence(sq10, 1, { 2: 0, 3: 1 }, 0);
  assert(seqHouses.outSteps.find((st) => st.row === 1)?.stance === 'HOUSE_REST', 'Own house must grant HOUSE_REST');
  assert(!seqHouses.outSteps.some((st) => st.squares.includes(3)), 'Rival house must be skipped outbound');
  assert(!seqHouses.backSteps.some((st) => st.squares.includes(3)), 'Rival house must be skipped on return');

  // Stone in Home arch (Square 10) -> turnaround triggers pickup on last reachable outbound step
  const seqHome = buildHopSequence(sq10, 10, {}, 0);
  assert(seqHome.outSteps[seqHome.outSteps.length - 1].triggersPickupAfterLand === true, 'Stone in Home must trigger pickup at turnaround');
}

// ---------------------------------------------------------------------------
// 4. Difficulty Profiles, Modifier Sanitization & Effective Rules
// ---------------------------------------------------------------------------
{
  assert(sanitizeDifficulty('INVALID') === 'NORMAL', 'Unknown difficulty must fall back to NORMAL');
  assert(sanitizeDifficulty('MASTER') === 'MASTER', 'Valid difficulty must be preserved');

  const cleanMods = sanitizeChallengeModifiers({ no_reticle: 1, bogus: true, storm_night: true });
  assert(cleanMods.no_reticle === true && cleanMods.storm_night === true, 'Known modifiers must be coerced to boolean');
  assert(cleanMods.three_lives === false, 'Unspecified modifiers must default to false');
  assert(countActiveModifiers(cleanMods) === 2, 'Active modifier count must equal 2');
  assert(CHALLENGE_MODIFIER_ORDER.length === 8, 'Expected 8 Digital challenge modifiers');

  const easyBase = resolveEffectiveGameplayRules('EASY', createDefaultModifiers(), 'kampala_murram');
  assert(easyBase.landingPreviewMode === 'full' && easyBase.scoopMode === 'instant', 'EASY baseline rules');
  assert(easyBase.livesEnabled === false && easyBase.hopTimeLimitSec === null, 'EASY has no lives/timer by default');

  const hardStacked = resolveEffectiveGameplayRules(
    'HARD',
    {
      no_reticle: true,
      three_lives: true,
      strong_winds: true,
      strict_chalk: true,
      unstable_balance: true,
      timed_hopping: true,
      difficult_scoop: true,
      storm_night: true,
    },
    'ndere_night'
  );
  assert(hardStacked.landingPreviewMode === 'none', 'no_reticle must hide preview');
  assert(hardStacked.livesEnabled === true && hardStacked.maxLives === 3, 'three_lives must enable 3 hearts');
  assert(hardStacked.forceNight === true && hardStacked.forcedWeather === 'storm_shower', 'storm_night forces storm_shower at night');
  assert(hardStacked.lineTolerance > DIFFICULTY_PROFILES.HARD.lineTolerance, 'ndere_night + strict_chalk must tighten tolerance');
  assert(hardStacked.hopTimeLimitSec !== null && hardStacked.hopTimeLimitSec < DIFFICULTY_PROFILES.HARD.hopTimeLimitSec!, 'timed_hopping must shorten hop timer');
  assert(hardStacked.scoopSweetWidth < DIFFICULTY_PROFILES.HARD.scoopSweetWidth, 'difficult_scoop must shrink sweet spot');
  assert(hardStacked.modifierBonusMultiplier === 1.95, 'All 8 modifiers sum to 95% bonus (1.95x)');
}

// ---------------------------------------------------------------------------
// 5. Match Initialization & Mode/Court/Venue Selection
// ---------------------------------------------------------------------------
{
  const { engine, getHud } = createHarness();
  assert(getHud().screen === 'TITLE_MENU', 'Engine starts on TITLE_MENU');
  assert(engine.isLocalInputLocked() === true, 'Input must be locked on TITLE_MENU');

  engine.startGame('SOLO', 'EASY', 5, 'entebbe_sand', { weatherMode: 'breezy' });
  let hud = getHud();
  assert(hud.screen === 'PLAYING' && hud.mode === 'SOLO', 'SOLO match must enter PLAYING');
  assert(hud.courtSize === 5 && hud.venue === 'entebbe_sand', 'Court size and venue must match');
  assert(hud.players.length === 1 && !hud.players[0].isBot, 'SOLO must have 1 human player');
  assert(hud.phase === 'TOSS_AIM' && hud.turnCount === 1, 'Match begins in TOSS_AIM on turn 1');

  engine.startGame('TWO_PLAYER', 'NORMAL', 10, 'jinja_rain', { modifiers: { three_lives: true } });
  hud = getHud();
  assert(hud.players.length === 2 && hud.players.every((p) => !p.isBot), 'TWO_PLAYER must have 2 human players');
  assert(hud.livesEnabled === true && hud.maxLives === 3 && hud.teamLives[0] === 3 && hud.teamLives[1] === 3, 'three_lives initializes both teams with 3 lives');

  engine.startGame('TEAM_2V2', 'HARD', 10, 'ndere_night', { weatherMode: 'clear' });
  hud = getHud();
  assert(hud.players.length === 4, 'TEAM_2V2 must have 4 players');
  assert(hud.players[0].teamId === 0 && hud.players[1].teamId === 1 && hud.players[2].teamId === 0 && hud.players[3].teamId === 1, 'TEAM_2V2 alternates team assignments');

  engine.dispose();
}

// ---------------------------------------------------------------------------
// 6. Throwing, Minimum Hold Validation, Cancel, Pause & Invalid Actions
// ---------------------------------------------------------------------------
{
  const { engine, getHud } = createHarness();
  engine.startGame('VS_BOT', 'EASY', 5, 'kampala_murram', { weatherMode: 'clear' });

  // Pause & resume lock local input
  engine.pauseGame();
  assert(getHud().screen === 'PAUSED' && engine.isLocalInputLocked() === true, 'Pause must lock input');
  engine.startTossCharge();
  assert(getHud().isCharging === false, 'Cannot charge toss while paused');
  engine.resumeGame();
  assert(getHud().screen === 'PLAYING' && engine.isLocalInputLocked() === false, 'Resume unlocks input');

  // Keyboard Escape toggles pause/resume
  engine.handleKeyDown(makeKeyEvent('Escape', 'Escape'));
  assert(getHud().screen === 'PAUSED', 'Escape must pause PLAYING match');
  engine.handleKeyDown(makeKeyEvent('Escape', 'Escape'));
  assert(getHud().screen === 'PLAYING', 'Escape must resume PAUSED match');

  // Quick tap below AIM_MIN_HOLD_MS cancels toss instead of throwing
  withMockedNow(1000, (advance) => {
    engine.startTossCharge();
    assert(getHud().isCharging === true && getHud().aimPower === AIM_CHARGE_START_POWER, 'Charge starts at AIM_CHARGE_START_POWER');
    advance(20);
    engine.releaseTossCharge();
    assert(getHud().isCharging === false && getHud().phase === 'TOSS_AIM', 'Too-short release must stay in TOSS_AIM');
    assertClose(getHud().aimPower, AIM_IDLE_POWER, 1e-6, 'Rejected toss resets aimPower to idle');

    // Cancel clears charging cleanly
    engine.startTossCharge();
    engine.cancelTossCharge();
    assert(getHud().isCharging === false && getHud().phase === 'TOSS_AIM', 'cancelTossCharge resets charging');

    // Handle window blur resets charging and held keys
    engine.startTossCharge();
    engine.handleWindowBlur();
    assert(getHud().isCharging === false, 'handleWindowBlur clears charging');

    // Valid held toss enters STONE_FLIGHT
    engine.startTossCharge();
    advance(250);
    engine.update(0.1);
    engine.releaseTossCharge();
    assert(getHud().phase === 'STONE_FLIGHT', 'Valid held release must launch stone into STONE_FLIGHT');
  });

  // Invalid action during flight (triggerAction does nothing)
  engine.triggerAction();
  assert(getHud().phase === 'STONE_FLIGHT', 'triggerAction during STONE_FLIGHT must be ignored');

  engine.dispose();
}

// ---------------------------------------------------------------------------
// 7. Complete Digital 5-Square Round, Scoring, Hop Invalid Tap Foul & Turn Progression
// ---------------------------------------------------------------------------
{
  const { engine, getHud } = createHarness();
  engine.startGame('TWO_PLAYER', 'EASY', 5, 'kampala_murram', { weatherMode: 'clear' });
  const sq5 = buildCourtSquares(5);
  const s1Center = getSquareCenter(sq5.find((s) => s.id === 1)!);

  // Throw bullseye into Square 1
  performDeterministicStoneThrow(engine, s1Center.x, s1Center.y, false);
  flyStoneToRest(engine, getHud);
  let hud = getHud();
  assert(hud.phase === 'HOP_OUT', 'Clean/bullseye throw must enter HOP_OUT');
  assert(hud.players[0].perfectTosses === 1 && hud.players[0].score === 60, 'Bullseye awards 60 pts and increments perfectTosses');

  // Complete full outbound -> turnaround -> return -> pickup -> exit sequence
  let safety = 0;
  while (getHud().phase !== 'ROUND_CLEAR' && safety < 40) {
    safety++;
    engine.triggerAction();
    stepSeconds(engine, 0.4);
  }
  hud = getHud();
  assert(hud.phase === 'ROUND_CLEAR', 'Completing hop & scoop sequence must reach ROUND_CLEAR');
  assert(hud.players[0].roundsCleared === 1 && hud.players[0].streak === 1, 'Clearing round increments roundsCleared and streak');
  assert(hud.players[0].targetSquare === 2 && hud.teamTargets[0] === 2, 'Target advances to Square 2');
  assert(hud.teamScores[0] > 60, 'Team score increases from scoop and round clear bonuses');

  // Advance past ROUND_CLEAR -> Player 1 keeps turn in TOSS_AIM
  stepSeconds(engine, 1.0);
  hud = getHud();
  assert(hud.phase === 'TOSS_AIM' && hud.activePlayerIndex === 0, 'After clean round, active player keeps turn');

  // Invalid tap on stone square during HOP_OUT triggers foul and rotates turn to Player 2
  const s2 = sq5.find((s) => s.id === 2)!;
  const s2Center = getSquareCenter(s2);
  performDeterministicStoneThrow(engine, s2Center.x, s2Center.y, false);
  flyStoneToRest(engine, getHud);
  assert(getHud().phase === 'HOP_OUT', 'Throw into Square 2 enters HOP_OUT');
  engine.handleCourtPointerDown(s2Center.x, s2Center.y);
  hud = getHud();
  assert(hud.phase === 'FOUL_RECOVERY' && hud.players[0].fouls === 1, 'Stepping into stone square must trigger foul');
  assert(hud.players[0].streak === 0, 'Foul resets active streak');

  stepSeconds(engine, 1.6);
  hud = getHud();
  assert(hud.phase === 'PLAYER_SWITCH' && hud.activePlayerIndex === 1, 'Foul passes turn to Player 2');
  stepSeconds(engine, 1.1);
  assert(getHud().phase === 'TOSS_AIM' && getHud().activePlayerIndex === 1, 'Player 2 ready in TOSS_AIM');

  engine.dispose();
}

// ---------------------------------------------------------------------------
// 8. Three Lives Loss Condition & Reward Integration
// ---------------------------------------------------------------------------
{
  const { engine, getHud, completions } = createHarness();
  engine.startGame('SOLO', 'NORMAL', 5, 'kampala_murram', {
    weatherMode: 'clear',
    modifiers: { three_lives: true },
  });

  // Trigger 3 out-of-court foul throws
  for (let i = 1; i <= 3; i++) {
    performDeterministicStoneThrow(engine, 0.05, 0.05, false);
    flyStoneToRest(engine, getHud);
    if (i < 3) {
      assert(getHud().phase === 'FOUL_RECOVERY', `Foul ${i} enters FOUL_RECOVERY`);
      assert(getHud().teamLives[0] === 3 - i, `Lives decrement to ${3 - i}`);
      stepSeconds(engine, 1.6);
      assert(getHud().phase === 'TOSS_AIM', `Solo recovers to TOSS_AIM after foul ${i}`);
    }
  }

  const hud = getHud();
  assert(hud.screen === 'GAME_OVER', 'Third foul with three_lives must end match');
  assert(hud.winnerTeamId === 1 && hud.teamLives[0] === 0, 'SOLO out-of-lives sets winnerTeamId=1');
  assert(completions.length === 1 && completions[0].won === false, 'onMatchComplete fires once with won=false');
  const expectedLossReward = computeMatchRewards(
    completions[0].humanStats,
    false,
    'SOLO',
    'NORMAL',
    'kampala_murram',
    { three_lives: true }
  );
  assert(
    completions[0].reward.totalEarned === expectedLossReward.totalEarned &&
      hud.lastMatchReward?.totalEarned === expectedLossReward.totalEarned,
    'Loss reward must match computeMatchRewards'
  );

  engine.dispose();
}

// ---------------------------------------------------------------------------
// 9. Mid-Court House Claim (Keep Turn on Success, Pass Turn on Miss) & 5-Square Victory
// ---------------------------------------------------------------------------
{
  const { engine, getHud, completions } = createHarness();
  engine.startGame('TWO_PLAYER', 'EASY', 5, 'kampala_murram', { weatherMode: 'clear' });
  const sq5 = buildCourtSquares(5);

  const playCleanRound = (targetId: number) => {
    const c = getSquareCenter(sq5.find((s) => s.id === targetId)!);
    performDeterministicStoneThrow(engine, c.x, c.y, false);
    flyStoneToRest(engine, getHud);
    assert(getHud().phase === 'HOP_OUT', `Target ${targetId} entered HOP_OUT`);
    let guard = 0;
    while (getHud().phase !== 'ROUND_CLEAR' && getHud().screen === 'PLAYING' && guard < 40) {
      guard++;
      engine.triggerAction();
      stepSeconds(engine, 0.4);
    }
  };

  // Clear Squares 1, 2, 3 -> Square 3 triggers mid-court House claim on 5-square court
  playCleanRound(1);
  stepSeconds(engine, 1.0);
  playCleanRound(2);
  stepSeconds(engine, 1.0);
  playCleanRound(3);
  stepSeconds(engine, 1.0);
  assert(getHud().phase === 'CLAIM_AIM', 'Clearing Square 3 on 5-square court must enter CLAIM_AIM');

  // Claim Square 2 cleanly -> keeps turn and owns House 2
  const s2Center = getSquareCenter(sq5.find((s) => s.id === 2)!);
  performDeterministicStoneThrow(engine, s2Center.x, s2Center.y, true);
  flyStoneToRest(engine, getHud);
  assert(getHud().houses[2] === 0 && getHud().players[0].housesOwned.includes(2), 'Successful claim records House ownership');
  stepSeconds(engine, 1.2);
  assert(getHud().phase === 'TOSS_AIM' && getHud().activePlayerIndex === 0, 'Successful House claim keeps turn');

  // Clear Square 4 then Square 5 (Home) -> immediate victory in TWO_PLAYER
  playCleanRound(4);
  stepSeconds(engine, 1.0);
  playCleanRound(5);

  const hud = getHud();
  assert(hud.screen === 'GAME_OVER' && hud.winnerTeamId === 0, 'Clearing final Square 5 wins TWO_PLAYER match');
  assert(completions.length === 1 && completions[0].won === true, 'onMatchComplete fires once on victory');
  const venueMult = getVenueSpec('kampala_murram').cowrieMultiplier;
  assertClose(completions[0].reward.venueMultiplier, venueMult, 1e-6, 'Reward includes venue multiplier');
  assert(completions[0].reward.difficultyMultiplier === 1 && completions[0].reward.modifierBonusMultiplier === 1, 'TWO_PLAYER rewards normalize difficulty/modifier multipliers to 1');

  engine.dispose();
}

// ---------------------------------------------------------------------------
// 10. Match Restart & Return-to-Title Complete State Reset
// ---------------------------------------------------------------------------
{
  const { engine, getHud } = createHarness();
  engine.startGame('VS_BOT', 'HARD', 10, 'ndere_night', { modifiers: { three_lives: true } });
  const sq10 = buildCourtSquares(10);
  const s1Center = getSquareCenter(sq10.find((s) => s.id === 1)!);

  // Dirty state with a score, foul, and house
  performDeterministicStoneThrow(engine, s1Center.x, s1Center.y, false);
  flyStoneToRest(engine, getHud);
  assert(getHud().players[0].score > 0, 'Score accumulated before restart');

  engine.restartGame();
  let hud = getHud();
  assert(hud.screen === 'PLAYING' && hud.phase === 'TOSS_AIM', 'restartGame returns to PLAYING/TOSS_AIM');
  assert(hud.mode === 'VS_BOT' && hud.difficulty === 'HARD' && hud.courtSize === 10 && hud.venue === 'ndere_night', 'restartGame preserves mode, difficulty, courtSize, and venue');
  assert(hud.teamScores[0] === 0 && hud.teamScores[1] === 0, 'restartGame resets team scores');
  assert(hud.teamTargets[0] === 1 && hud.teamTargets[1] === 1, 'restartGame resets team targets');
  assert(hud.teamLives[0] === 3 && hud.teamLives[1] === 3, 'restartGame restores modifier lives');
  assert(Object.keys(hud.houses).length === 0, 'restartGame clears all Houses');
  assert(hud.turnCount === 1 && hud.activePlayerIndex === 0 && hud.lastMatchReward === null, 'restartGame resets turnCount, activePlayerIndex, and reward');
  assert(hud.foulReason === null && hud.winnerTeamId === null, 'restartGame clears foul/winner state');

  engine.returnToTitle();
  hud = getHud();
  assert(hud.screen === 'TITLE_MENU' && Object.keys(hud.houses).length === 0, 'returnToTitle returns to TITLE_MENU and clears Houses');
  assert(engine.getActiveCallouts().length === 0, 'returnToTitle clears active callouts');
  engine.dispose();
}

console.log('All Digital 5/10 SONKO Gameplay Regression Tests PASSED.');

import { sonkoAudio } from '../game/audio';
import { AIM_CHARGE_START_POWER, AIM_MIN_HOLD_MS } from '../game/courtLayout';
import { DIFFICULTY_PROFILES } from '../game/difficulty';
import {
  advanceTraditionalTurn,
  applyBalanceAdjustment,
  attemptAlternativeReadyExit,
  attemptOriginalReadyExitJump,
  attemptReadyStep,
  attemptTraditionalStep,
  attemptTraditionalTurnaround,
  buildTraditionalCourtRenderData,
  callReadyMyHouse,
  callReadyOpen,
  callReadyQuery,
  callTraditionalChangeLeg,
  callTraditionalOpen,
  canRetrieveEkyanaHere,
  closeEyesAndContinue,
  computeBackwardHouseThrowPoint,
  computeCleanAimForRegion,
  computeReadyPrepThrowTarget,
  computeTraditionalThrowPoint,
  createReadyFromOrdinaryState,
  createTraditionalMatchState,
  createTraditionalOrdinaryMatch,
  createTraditionalReadyState,
  decideBotBackwardThrow,
  decideBotKiiyambiResponse,
  decideBotOrdinaryStep,
  decideBotOrdinaryThrowAim,
  decideBotReadyAction,
  getActiveMatchParticipant,
  getActiveParticipant,
  getActiveReadyParticipant,
  getMatchStageLabel,
  getOrdinaryStageLabel,
  getReadyPerceptionSnapshot,
  getReadyStageLabel,
  getTraditionalStepCandidates,
  isRegionBlockedForPlayer,
  raiseReadyOffCall,
  READY_SCENARIOS,
  requestKiiyambi,
  resolveBackwardHouseThrow,
  resolveReadyDispute,
  resolveReadyPrepThrow,
  resolveTraditionalStoneThrow,
  respondToKiiyambiRequest,
  retrieveTraditionalEkyana,
  rotateMatchTurn,
  setBackwardThrowParams,
  setReadyAimControls,
  setTraditionalAimParams,
  speakTraditionalCall,
  syncOrdinaryIntoMatch,
  syncReadyIntoMatch,
  tickReadyBunchTimer,
  TRADITIONAL_CALL_CATALOG,
  TRADITIONAL_MATCH_SCENARIOS,
  TRADITIONAL_SCENARIOS,
  transitionMatchToHouseBuilding,
  transitionMatchToReady,
  triggerReadyBunch,
  turnAroundInCourt,
  updateMatchBlockerConfig,
  updateReadyConfig,
  updateTraditionalBlockerConfig,
  withdrawParticipant,
  type HopStance,
  type MatchBlockerConfig,
  type Point2D,
  type ReadyActionOutcome,
  type ReadyBlockerConfig,
  type ReadyPerceptionSnapshot,
  type ReadyScenarioId,
  type SupportingFoot,
  type TraditionalBlockerConfig,
  type TraditionalCallBanner,
  type TraditionalCallId,
  type TraditionalMatchScenarioId,
  type TraditionalMatchState,
  type TraditionalOrdinaryState,
  type TraditionalReadyState,
  type TraditionalScenarioId,
  type TraditionalStepCandidate,
  type TraditionalTipId,
} from '../game/traditional';
import type {
  AgreedChanceAllowance,
  KiiyambiGrantDuration,
} from '../game/architecture/rulesetRegistry';
import {
  evaluateTopologyRegionHit,
  getRegionVisualLabelPoint,
} from '../game/architecture/courtTopology';
import type { ChildStyle } from './characters';
import type { CharacterActionMode, CharacterPoseCommand } from './glbCharacterController';
import {
  computeCourtRelativeYaw,
  type CourtTransform,
  DEFAULT_COURT_TRANSFORM,
  normalizeCourtTransform,
  projectCourtLocalToWorld,
  projectCourtNormalizedToWorld,
} from './locationDefinition';
import type { CourtRenderSyncState } from './sonkoCourt3D';
import type { CourtVenueId, PlayMode, StencilId, StoneId, TurnPhase, WeatherCondition } from '../game/types';
import type { TraditionalPlayerSetup } from '../game/traditional/types';
import type { EngineCameraFocusState } from './sonko3DGameEngine';
import { sonkoVoice } from '../game/voiceEngine';

export interface TraditionalMatchStartOptions {
  mode: PlayMode;
  venueId: CourtVenueId;
  weatherCondition?: WeatherCondition;
  playerName?: string;
  equippedStone?: StoneId;
  equippedStencil?: StencilId;
  primaryColor?: string;
  accentColor?: string;
  /** Optional extra chances in ordinary class progression (default 0 = immediate turn end on OFF) */
  ordinaryChanceAllowance?: AgreedChanceAllowance;
}

export type ClickStanceMode = 'AUTO' | 'ONE_FOOT' | 'TWO_FEET_OPEN' | 'HOUSE_REST' | 'KIIYAMBI_ONE_FOOT';
export type SandboxDisciplineMode = 'ORDINARY' | 'READY' | 'MATCH';

export interface SandboxLogEntry {
  id: number;
  kind: 'info' | 'success' | 'foul' | 'call';
  text: string;
}

export interface TraditionalSandboxSnapshot {
  active: boolean;
  sandboxMode: SandboxDisciplineMode;
  state: TraditionalOrdinaryState;
  candidates: TraditionalStepCandidate[];
  canRetrieveEkyana: boolean;
  isChargingToss: boolean;
  tossChargePower: number;
  legIntent: 'MATCH_SUPPORTING' | SupportingFoot;
  clickStanceMode: ClickStanceMode;
  stoneInFlight: boolean;
  hopInProgress: boolean;
  readyState: TraditionalReadyState;
  readyPerception: ReadyPerceptionSnapshot;
  matchState: TraditionalMatchState;
  activeCallBanner: TraditionalCallBanner | null;
  stageLabel: string;
  activeTipId: TraditionalTipId | null;
  matchAiEnabled: boolean;
  logs: SandboxLogEntry[];
}

interface ActiveHopAnimation {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  progress: number;
  duration: number;
  mode: CharacterActionMode;
  isDouble: boolean;
  isFoulStumble: boolean;
}

interface ActiveStoneFlight {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  bounces: number;
  elapsed: number;
  maxDuration: number;
}

const SLOTS_ORDER: ChildStyle[] = ['kato', 'namukasa', 'auma', 'ssemakula'];
const TOSS_GRAVITY = 2.6;
const TOSS_FLIGHT_TIME = 0.56;
const TOSS_START_Z = 0.08;
const TOSS_CHARGE_SPEED = DIFFICULTY_PROFILES.NORMAL.chargeSpeed;
const TOSS_CHARGE_REV_MULT = DIFFICULTY_PROFILES.NORMAL.chargeReverseMultiplier;
const TOSS_CHARGE_OSC_AMP = DIFFICULTY_PROFILES.NORMAL.chargeOscillationAmp;

function toChildStyle(participantId: string): ChildStyle {
  if (participantId === 'namukasa') return 'namukasa';
  if (participantId === 'auma') return 'auma';
  if (participantId === 'ssemakula') return 'ssemakula';
  return 'kato';
}

export class TraditionalSandboxDriver {
  private active = false;
  private sandboxMode: SandboxDisciplineMode = 'ORDINARY';
  private state: TraditionalOrdinaryState;
  private readyState: TraditionalReadyState;
  private matchState: TraditionalMatchState;
  private legIntent: 'MATCH_SUPPORTING' | SupportingFoot = 'MATCH_SUPPORTING';
  private clickStanceMode: ClickStanceMode = 'AUTO';

  private isChargingToss = false;
  private tossChargeDir: 1 | -1 = 1;
  private isChargingBackward = false;
  private backwardChargeDir: 1 | -1 = 1;
  private chargeStartTime = 0;
  private preChargeAimPower = 0.25;
  private preChargeBackwardPower = 0.45;
  private touchAxis = 0;
  private heldKeys = new Set<string>();
  private balanceNudgeCooldown = 0;
  private stoneFlight: ActiveStoneFlight | null = null;
  private hopAnim: ActiveHopAnimation | null = null;
  private throwFollowTimer = 0;
  private backwardThrowTimer = 0;
  private houseMarkTimer = 0;
  private pickupAnimTimer = 0;
  private foulFlashTimer = 0;
  private foulRegionId: string | null = null;
  private autoAdvanceTurnTimer = 0;
  private spectatorReactionTimer = 0;
  private spectatorReactionKind: 'cheer' | 'clap' | 'foul' | null = null;
  private activeCallBanner: TraditionalCallBanner | null = null;
  private nextCallBannerId = 1;
  private matchAiEnabled = false;
  private botThinkTimer = 0;
  private botStepSeed = 1;
  private venueId: CourtVenueId = 'kampala_murram';
  private weatherCondition: WeatherCondition = 'clear';
  private lastMatchOptions: TraditionalMatchStartOptions | null = null;
  private logs: SandboxLogEntry[] = [];
  private nextLogId = 1;
  private lastContinuousEmitMs = 0;
  private cachedPreviewStateRef: TraditionalOrdinaryState | null = null;
  private cachedPreviewFoulRegion: string | null = null;
  private cachedPreviewData: ReturnType<typeof buildTraditionalCourtRenderData> | null = null;

  private onSnapshot?: (snap: TraditionalSandboxSnapshot) => void;
  private onDustBurst?: (nx: number, ny: number, count: number, colorHex: string) => void;
  private courtTransform: CourtTransform = { ...DEFAULT_COURT_TRANSFORM };

  constructor(options?: {
    onSnapshot?: (snap: TraditionalSandboxSnapshot) => void;
    onDustBurst?: (nx: number, ny: number, count: number, colorHex: string) => void;
  }) {
    this.onSnapshot = options?.onSnapshot;
    this.onDustBurst = options?.onDustBurst;
    this.state = createTraditionalOrdinaryMatch(TRADITIONAL_SCENARIOS.clean_court.setup);
    this.readyState = createTraditionalReadyState(READY_SCENARIOS.ready_clean_court.setup);
    this.matchState = createTraditionalMatchState(TRADITIONAL_MATCH_SCENARIOS.match_full_clean.setup);
    this.pushLog('info', 'Traditional Ordinary Sandbox initialized (Clean 9-Class Court).');
  }

  public setCourtTransform(transform?: Partial<CourtTransform> | null) {
    this.courtTransform = normalizeCourtTransform(transform);
  }

  public getCourtTransform(): CourtTransform {
    return this.courtTransform;
  }

  private projectNormalized(nx: number, ny: number): { x: number; z: number } {
    return projectCourtNormalizedToWorld(nx, ny, this.courtTransform);
  }

  private projectLocal(lx: number, lz: number): { x: number; z: number } {
    return projectCourtLocalToWorld(lx, lz, this.courtTransform);
  }

  public setCallbacks(options: {
    onSnapshot?: (snap: TraditionalSandboxSnapshot) => void;
    onDustBurst?: (nx: number, ny: number, count: number, colorHex: string) => void;
  }) {
    this.onSnapshot = options.onSnapshot;
    this.onDustBurst = options.onDustBurst;
  }

  public isActive(): boolean {
    return this.active;
  }

  public setVenue(venueId: CourtVenueId, weatherCondition?: WeatherCondition) {
    this.venueId = venueId;
    if (weatherCondition) {
      this.weatherCondition = weatherCondition;
    }
  }

  public getVenue(): CourtVenueId {
    return this.venueId;
  }

  public setActive(active: boolean, scenarioId?: TraditionalScenarioId) {
    const changed = this.active !== active;
    this.active = active;
    if (active && scenarioId && (changed || this.state.scenarioId !== scenarioId)) {
      this.loadScenario(scenarioId);
      return;
    }
    this.emitSnapshot();
  }

  public startMatch(options: TraditionalMatchStartOptions) {
    this.lastMatchOptions = { ...options };
    this.venueId = options.venueId;
    if (options.weatherCondition) {
      this.weatherCondition = options.weatherCondition;
    }

    const basePlayers = TRADITIONAL_MATCH_SCENARIOS.match_full_clean.setup.players;
    const leadBase = basePlayers[0];
    const leadName = options.playerName?.trim() || leadBase.displayName;
    const leadInitial = leadName.charAt(0).toUpperCase() || leadBase.initial;

    const leadPlayer: TraditionalPlayerSetup = {
      ...leadBase,
      displayName: leadName,
      initial: leadInitial,
      stoneId: options.equippedStone ?? leadBase.stoneId,
      stencil: options.equippedStencil ?? leadBase.stencil,
      color: options.primaryColor ?? leadBase.color,
      accentColor: options.accentColor ?? leadBase.accentColor,
      withdrawn: false,
    };

    const opponentTwo: TraditionalPlayerSetup = {
      ...basePlayers[1],
      withdrawn: false,
    };

    const opponentThree: TraditionalPlayerSetup = {
      ...basePlayers[2],
      displayName: 'Auma',
      withdrawn: false,
    };

    const players: TraditionalPlayerSetup[] =
      options.mode === 'TEAM_2V2'
        ? [leadPlayer, opponentTwo, opponentThree]
        : [leadPlayer, opponentTwo];

    this.active = true;
    this.sandboxMode = 'MATCH';
    this.stoneFlight = null;
    this.hopAnim = null;
    this.foulFlashTimer = 0;
    this.foulRegionId = null;
    this.autoAdvanceTurnTimer = 0;
    this.throwFollowTimer = 0;
    this.backwardThrowTimer = 0;
    this.houseMarkTimer = 0;
    this.pickupAnimTimer = 0;
    this.activeCallBanner = null;
    this.legIntent = 'MATCH_SUPPORTING';
    this.matchAiEnabled = options.mode === 'VS_BOT' || options.mode === 'SOLO';
    this.botThinkTimer = 0.9;

    this.matchState = createTraditionalMatchState({
      scenarioId: 'match_full_clean',
      players,
      preconfiguredHouses: {},
      initialStage: 'ORDINARY',
      config: {
        ordinaryChanceAllowance: options.ordinaryChanceAllowance ?? 0,
      },
    });
    this.state = this.matchState.ordinary;
    if (this.matchState.ready) {
      this.readyState = this.matchState.ready;
    }
    this.calibrateAimForActiveTarget();

    this.logs = [];
    const modeNote =
      options.mode === 'TWO_PLAYER'
        ? '2-Player Pass & Play'
        : options.mode === 'TEAM_2V2'
          ? '3-Player Local Match'
          : 'Match vs Namukasa (AI)';
    this.pushLog('info', `Traditional SONKO started · ${modeNote}. Throw Ekyana into P1!`);
    this.emitSnapshot();
  }

  private calibrateAimForActiveTarget() {
    const active = getActiveParticipant(this.state);
    if (active.currentTargetRegionId) {
      const clean = computeCleanAimForRegion(
        this.state.topology,
        active.currentTargetRegionId,
        this.state.windX
      );
      this.state = setTraditionalAimParams(this.state, {
        aimAngleOffset: clean.aimAngleOffset,
        aimPower: clean.aimPower,
      });
    }
  }

  public replayLastMatch() {
    if (this.lastMatchOptions) {
      this.startMatch(this.lastMatchOptions);
      return;
    }
    this.loadMatchScenario('match_full_clean');
  }

  public loadScenario(
    scenarioId: TraditionalScenarioId,
    blockerOverride?: Partial<TraditionalBlockerConfig>
  ) {
    const spec = TRADITIONAL_SCENARIOS[scenarioId] ?? TRADITIONAL_SCENARIOS.clean_court;
    this.state = createTraditionalOrdinaryMatch({
      ...spec.setup,
      blockerConfig: blockerOverride
        ? { ...this.state.blockerConfig, ...blockerOverride }
        : this.state.blockerConfig,
    });
    this.isChargingToss = false;
    this.stoneFlight = null;
    this.hopAnim = null;
    this.throwFollowTimer = 0;
    this.pickupAnimTimer = 0;
    this.foulFlashTimer = 0;
    this.foulRegionId = null;
    this.autoAdvanceTurnTimer = 0;
    this.legIntent = 'MATCH_SUPPORTING';
    this.clickStanceMode = 'AUTO';

    // Aim cleanly toward first unclaimed target initially so user sees the 3D arc
    const active = getActiveParticipant(this.state);
    if (active.currentTargetRegionId) {
      const clean = computeCleanAimForRegion(
        this.state.topology,
        active.currentTargetRegionId,
        this.state.windX
      );
      this.state = setTraditionalAimParams(this.state, {
        aimAngleOffset: clean.aimAngleOffset,
        aimPower: clean.aimPower,
      });
    }

    this.sandboxMode = 'ORDINARY';
    this.logs = [];
    this.pushLog('info', `Loaded "${spec.title}".`);
    this.emitSnapshot();
  }

  public enterReadyFromCurrentOrdinary() {
    this.sandboxMode = 'READY';
    this.stoneFlight = null;
    this.hopAnim = null;
    this.foulFlashTimer = 0;
    this.foulRegionId = null;
    this.readyState = createReadyFromOrdinaryState(this.state);
    this.logs = [];
    this.pushLog('call', 'Transitioned into Phase 09D READY preparation.');
    this.emitSnapshot();
  }

  public loadReadyScenario(scenarioId: ReadyScenarioId) {
    const spec = READY_SCENARIOS[scenarioId] ?? READY_SCENARIOS.ready_clean_court;
    this.sandboxMode = 'READY';
    this.stoneFlight = null;
    this.hopAnim = null;
    this.foulFlashTimer = 0;
    this.foulRegionId = null;
    this.autoAdvanceTurnTimer = 0;
    this.readyState = createTraditionalReadyState(spec.setup);
    this.logs = [];
    this.pushLog('info', `Loaded "${spec.title}".`);
    this.emitSnapshot();
  }

  public exitReadyToOrdinary() {
    this.sandboxMode = 'ORDINARY';
    this.foulFlashTimer = 0;
    this.foulRegionId = null;
    this.autoAdvanceTurnTimer = 0;
    this.pushLog('info', 'Returned to Ordinary Sandbox (Phase 09C).');
    this.emitSnapshot();
  }

  public loadMatchScenario(scenarioId: TraditionalMatchScenarioId) {
    const spec =
      TRADITIONAL_MATCH_SCENARIOS[scenarioId] ?? TRADITIONAL_MATCH_SCENARIOS.match_full_clean;
    this.sandboxMode = 'MATCH';
    this.stoneFlight = null;
    this.hopAnim = null;
    this.foulFlashTimer = 0;
    this.foulRegionId = null;
    this.autoAdvanceTurnTimer = 0;
    this.matchState = createTraditionalMatchState(spec.setup);
    this.state = this.matchState.ordinary;
    if (this.matchState.ready) {
      this.readyState = this.matchState.ready;
    }
    if (this.matchState.stage === 'ORDINARY') {
      this.calibrateAimForActiveTarget();
    }
    this.logs = [];
    this.pushLog('info', `Loaded "${spec.title}".`);
    this.emitSnapshot();
  }

  public setMatchConfig(patch: Partial<MatchBlockerConfig>) {
    this.matchState = updateMatchBlockerConfig(this.matchState, patch);
    if (patch.ordinaryChanceAllowance !== undefined && this.matchState.stage === 'ORDINARY') {
      this.state = this.matchState.ordinary;
    }
    this.emitSnapshot();
  }

  public setOrdinaryChanceAllowance(allowance: AgreedChanceAllowance) {
    if (this.sandboxMode === 'MATCH') {
      this.setMatchConfig({ ordinaryChanceAllowance: allowance });
      return;
    }
    this.state = {
      ...this.state,
      agreedChanceAllowance: allowance,
      participants: this.state.participants.map((p) => ({
        ...p,
        chancesRemaining: allowance,
      })),
    };
    this.emitSnapshot();
  }

  public isInChargeableTossPhase(): boolean {
    if (!this.active || this.stoneFlight || this.hopAnim) return false;
    if (
      this.sandboxMode === 'MATCH' &&
      this.matchState.stage === 'HOUSE_BUILDING' &&
      Boolean(this.matchState.houseBuilding)
    ) {
      return true;
    }
    if (
      this.sandboxMode === 'READY' ||
      (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY')
    ) {
      return false;
    }
    return this.state.phase === 'TOSS_AIM';
  }

  public setBackwardAim(params: { throwAngleOffset?: number; throwPower?: number }) {
    this.matchState = setBackwardThrowParams(this.matchState, params);
    this.emitContinuousThrottled();
  }

  public setMatchAiEnabled(enabled: boolean) {
    this.matchAiEnabled = enabled;
    this.botThinkTimer = 0.8;
    this.pushLog('info', enabled ? 'Opponent bots enabled (rules-fair AI).' : 'Opponent bots paused (manual control).');
    this.emitSnapshot();
  }

  private emitCall(slot: ChildStyle, speakerLabel: string, callId: TraditionalCallId, customText?: string) {
    const spec = speakTraditionalCall(slot, callId, customText);
    this.activeCallBanner = {
      id: this.nextCallBannerId++,
      callId,
      speakerLabel,
      speakerSlot: slot,
      text: customText ?? spec.displayLabel,
      tone: spec.tone,
      remainingSec: 2.0,
    };
  }

  public throwBackwardHouse(explicitPoint?: Point2D) {
    const actor = getActiveMatchParticipant(this.matchState);
    const actorSlot = toChildStyle(actor.participantId);
    const outcome = resolveBackwardHouseThrow(this.matchState, explicitPoint);
    this.matchState = outcome.state;
    this.state = this.matchState.ordinary;
    if (this.matchState.ready) this.readyState = this.matchState.ready;
    if (outcome.turnRotated && this.matchState.stage === 'ORDINARY') {
      this.calibrateAimForActiveTarget();
    }
    this.backwardThrowTimer = 0.65;
    sonkoAudio.playToss();
    if (outcome.legal) {
      this.houseMarkTimer = 1.4;
      this.spectatorReactionTimer = 2.0;
      this.spectatorReactionKind = 'cheer';
      sonkoAudio.playHouseClaim();
      if (outcome.matchCompleted) {
        sonkoAudio.playVictory();
      }
      if (outcome.claimedRegionId) {
        const pt = this.matchState.topology.regions.find((r) => r.id === outcome.claimedRegionId);
        if (pt) {
          const anchor = getRegionVisualLabelPoint(pt);
          this.onDustBurst?.(anchor.x, anchor.y, 16, actor.color);
        }
      }
      this.emitCall(
        actorSlot,
        actor.displayName,
        'HOUSE_BUILT',
        `${actor.displayName} built ${outcome.claimedRegionId ?? 'a house'}!`
      );
      this.pushLog('success', outcome.message);
    } else {
      this.foulFlashTimer = 1.6;
      this.foulRegionId = outcome.state.houseBuilding?.lastRegionId ?? null;
      this.spectatorReactionTimer = 1.3;
      this.spectatorReactionKind = 'foul';
      sonkoAudio.playFoul();
      this.emitCall(actorSlot, actor.displayName, 'OFF');
      this.pushLog('foul', outcome.message);
    }
    this.emitSnapshot();
  }

  public matchRequestKiiyambi(
    regionId: string,
    side: 'left' | 'right',
    duration?: KiiyambiGrantDuration
  ) {
    const requester = getActiveMatchParticipant(this.matchState);
    const outcome = requestKiiyambi(this.matchState, regionId, side, duration);
    this.matchState = outcome.state;
    this.state = this.matchState.ordinary;
    if (outcome.legal) {
      this.emitCall(
        toChildStyle(requester.participantId),
        requester.displayName,
        'KIIYAMBI_REQUEST',
        `Kiiyambi requested for ${regionId}`
      );
      // If bots enabled and owner is non-human (not Kato), auto-respond fairly
      const latestReq =
        this.matchState.kiiyambiRequests[this.matchState.kiiyambiRequests.length - 1];
      if (
        this.matchAiEnabled &&
        latestReq &&
        latestReq.status === 'PENDING' &&
        latestReq.ownerParticipantId !== 'kato'
      ) {
        const accept = decideBotKiiyambiResponse(latestReq, this.matchState);
        this.matchRespondKiiyambi(latestReq.id, accept);
        return;
      }
    }
    this.pushLog(outcome.legal ? 'call' : 'foul', outcome.message);
    this.emitSnapshot();
  }

  public matchRespondKiiyambi(requestId: string, accept: boolean) {
    const reqBefore = this.matchState.kiiyambiRequests.find((r) => r.id === requestId);
    const owner = reqBefore
      ? this.matchState.participants.find((p) => p.participantId === reqBefore.ownerParticipantId)
      : undefined;
    const outcome = respondToKiiyambiRequest(this.matchState, requestId, accept);
    this.matchState = outcome.state;
    this.state = this.matchState.ordinary;
    if (outcome.legal && owner) {
      this.spectatorReactionTimer = 1.2;
      this.spectatorReactionKind = accept ? 'clap' : null;
      this.emitCall(
        toChildStyle(owner.participantId),
        owner.displayName,
        accept ? 'KIIYAMBI_GRANT' : 'KIIYAMBI_REFUSE'
      );
    }
    this.pushLog(outcome.legal ? (accept ? 'success' : 'info') : 'foul', outcome.message);
    this.emitSnapshot();
  }

  public matchWithdrawPlayer(participantId: string) {
    const leaving = this.matchState.participants.find((p) => p.participantId === participantId);
    const outcome = withdrawParticipant(this.matchState, participantId);
    this.matchState = outcome.state;
    this.state = this.matchState.ordinary;
    if (this.matchState.ready) this.readyState = this.matchState.ready;
    if (outcome.legal && leaving) {
      this.emitCall(toChildStyle(leaving.participantId), leaving.displayName, 'WITHDRAW');
      if (outcome.matchCompleted) {
        sonkoAudio.playVictory();
        this.spectatorReactionTimer = 3.0;
        this.spectatorReactionKind = 'cheer';
      }
    }
    this.pushLog(outcome.matchCompleted ? 'success' : 'foul', outcome.message);
    this.emitSnapshot();
  }

  public matchTransitionToReady() {
    const active = getActiveMatchParticipant(this.matchState);
    const outcome = transitionMatchToReady(this.matchState);
    this.matchState = outcome.state;
    if (this.matchState.ready) this.readyState = this.matchState.ready;
    if (outcome.legal) {
      this.emitCall(toChildStyle(active.participantId), active.displayName, 'READY_QUERY', 'Entering READY');
    }
    this.pushLog('call', outcome.message);
    this.emitSnapshot();
  }

  public matchTransitionToHouseBuilding() {
    const outcome = transitionMatchToHouseBuilding(this.matchState);
    this.matchState = outcome.state;
    this.spectatorReactionTimer = 1.4;
    this.spectatorReactionKind = 'clap';
    this.pushLog('call', outcome.message);
    this.emitSnapshot();
  }

  public matchRotateTurn() {
    this.autoAdvanceTurnTimer = 0;
    this.isChargingToss = false;
    this.isChargingBackward = false;
    this.stoneFlight = null;
    this.hopAnim = null;
    this.foulFlashTimer = 0;
    this.foulRegionId = null;
    this.legIntent = 'MATCH_SUPPORTING';
    this.matchState = rotateMatchTurn(this.matchState);
    this.state = this.matchState.ordinary;
    if (this.matchState.ready) this.readyState = this.matchState.ready;
    if (this.matchState.stage === 'ORDINARY') {
      this.calibrateAimForActiveTarget();
    }
    this.botThinkTimer = 0.85;
    this.pushLog('info', this.matchState.statusMessage);
    this.emitSnapshot();
  }

  public setReadyConfig(patch: Partial<ReadyBlockerConfig>) {
    this.readyState = updateReadyConfig(this.readyState, patch);
    this.emitSnapshot();
  }

  public setReadyControls(params: {
    aimAngleRad?: number;
    stepDistanceNorm?: number;
    prepThrowPower?: number;
    prepThrowAngleOffset?: number;
  }) {
    this.readyState = setReadyAimControls(this.readyState, params);
    this.emitContinuousThrottled();
  }

  private applyReadyOutcome(outcome: ReadyActionOutcome, animateFrom?: Point2D) {
    const prevX = animateFrom?.x ?? this.readyState.playerX;
    const prevY = animateFrom?.y ?? this.readyState.playerY;
    this.readyState = outcome.state;
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY') {
      this.matchState = syncReadyIntoMatch(this.matchState, this.readyState);
    }
    const slot = toChildStyle(getActiveReadyParticipant(this.readyState).participantId);

    if (
      outcome.audioCue === 'STEP' ||
      outcome.audioCue === 'STONE_HIT' ||
      outcome.audioCue === 'COMPLETE'
    ) {
      this.hopAnim = {
        fromX: prevX,
        fromY: prevY,
        toX: this.readyState.playerX,
        toY: this.readyState.playerY,
        progress: 0,
        duration: 0.34,
        mode: 'WALK_STRIDE',
        isDouble: true,
        isFoulStumble: false,
      };
    }

    if (outcome.audioCue === 'STEP') {
      sonkoAudio.playHop(true, Math.max(0, this.readyState.currentTierIndex + 1));
    } else if (outcome.audioCue === 'STONE_THROW') {
      sonkoAudio.playToss();
      this.throwFollowTimer = 0.45;
    } else if (outcome.audioCue === 'YES_CHIME') {
      sonkoAudio.playTossSuccess(false);
      this.emitCall(
        slot,
        getActiveReadyParticipant(this.readyState).displayName,
        outcome.verbalCall === 'READY_QUERY' ? 'READY_QUERY' : 'YES_CONFIRM',
        outcome.verbalCall === 'READY_QUERY'
          ? TRADITIONAL_CALL_CATALOG.READY_QUERY.displayLabel
          : TRADITIONAL_CALL_CATALOG.YES_CONFIRM.displayLabel
      );
    } else if (outcome.audioCue === 'PEEK_OPEN') {
      sonkoAudio.playTossSuccess(false);
      const isMyHouse = outcome.verbalCall === 'MY_HOUSE';
      this.emitCall(
        slot,
        getActiveReadyParticipant(this.readyState).displayName,
        isMyHouse ? 'MY_HOUSE' : 'OPEN'
      );
    } else if (outcome.audioCue === 'OFF_FOUL' || outcome.audioCue === 'BUNCH_HORN') {
      this.foulFlashTimer = 1.6;
      this.foulRegionId = outcome.offRecord?.regionId ?? null;
      this.spectatorReactionTimer = 1.3;
      this.spectatorReactionKind = 'foul';
      sonkoAudio.playFoul();
      this.emitCall(
        slot,
        getActiveReadyParticipant(this.readyState).displayName,
        outcome.audioCue === 'BUNCH_HORN' ? 'BUNCH' : 'OFF'
      );
    } else if (outcome.audioCue === 'STONE_HIT' || outcome.audioCue === 'COMPLETE') {
      sonkoAudio.playRoundClear();
      this.spectatorReactionTimer = 2.0;
      this.spectatorReactionKind = 'cheer';
      this.emitCall(slot, getActiveReadyParticipant(this.readyState).displayName, 'YES_CONFIRM', 'READY Complete!');
    }

    if (outcome.offRecord) {
      if (this.sandboxMode === 'MATCH' && this.readyState.phase === 'READY_TURN_ENDED') {
        this.autoAdvanceTurnTimer = 1.45;
      }
      this.pushLog(
        outcome.offRecord.isGenuine ? 'foul' : 'call',
        `${outcome.offRecord.verbalCue} — ${outcome.offRecord.message}`
      );
    } else if (outcome.verbalCall) {
      this.pushLog('call', outcome.message);
    } else {
      this.pushLog(outcome.legal ? 'success' : 'info', outcome.message);
    }

    this.emitSnapshot();
  }

  public launchReadyPrepThrow(explicitTarget?: Point2D) {
    this.applyReadyOutcome(resolveReadyPrepThrow(this.readyState, explicitTarget));
  }

  public takeReadyStep(explicitTarget?: Point2D) {
    const origin = { x: this.readyState.playerX, y: this.readyState.playerY };
    this.applyReadyOutcome(attemptReadyStep(this.readyState, explicitTarget), origin);
  }

  public readyCallQuery() {
    this.applyReadyOutcome(callReadyQuery(this.readyState));
  }

  public readyCallOpen() {
    this.applyReadyOutcome(callReadyOpen(this.readyState));
  }

  public readyCallMyHouse() {
    this.applyReadyOutcome(callReadyMyHouse(this.readyState));
  }

  public readyRaiseOff(callerLabel = 'Observers') {
    this.applyReadyOutcome(raiseReadyOffCall(this.readyState, callerLabel));
  }

  public readyResolveDispute() {
    this.applyReadyOutcome(resolveReadyDispute(this.readyState));
  }

  public readyCloseEyes() {
    this.applyReadyOutcome(closeEyesAndContinue(this.readyState));
  }

  public readyOriginalExitJump(explicitTarget?: Point2D) {
    const origin = { x: this.readyState.playerX, y: this.readyState.playerY };
    this.applyReadyOutcome(attemptOriginalReadyExitJump(this.readyState, explicitTarget), origin);
  }

  public readyAlternativeExit() {
    const origin = { x: this.readyState.playerX, y: this.readyState.playerY };
    this.applyReadyOutcome(attemptAlternativeReadyExit(this.readyState), origin);
  }

  public readyTriggerBunch() {
    this.applyReadyOutcome(triggerReadyBunch(this.readyState));
  }

  public setBlockerConfig(patch: Partial<TraditionalBlockerConfig>) {
    this.state = updateTraditionalBlockerConfig(this.state, patch);
    this.pushLog(
      'info',
      `Blocker B4 updated: restricted OPEN = ${this.state.blockerConfig.restrictedOpenPosture === 'SINGLE_FOOT_ONLY_PROVISIONAL' ? 'Single-Foot (Provisional)' : 'Two-Foot (Pending Owner)'}, call = ${this.state.blockerConfig.ordinaryOpenCallRequirement === 'REQUIRED_PENDING_OWNER' ? 'Required' : 'Optional'}.`
    );
    this.emitSnapshot();
  }

  public setLegIntent(intent: 'MATCH_SUPPORTING' | SupportingFoot) {
    this.legIntent = intent;
    this.emitSnapshot();
  }

  public setClickStanceMode(mode: ClickStanceMode) {
    this.clickStanceMode = mode;
    this.emitSnapshot();
  }

  public setAimParams(params: { aimAngleOffset?: number; aimPower?: number; windX?: number }) {
    this.state = setTraditionalAimParams(this.state, params);
    this.emitSnapshot();
  }

  public nudgeAim(dir: -1 | 1) {
    if (this.state.phase !== 'TOSS_AIM') return;
    this.state = setTraditionalAimParams(this.state, {
      aimAngleOffset: this.state.aimAngleOffset + dir * 0.08,
    });
    this.emitSnapshot();
  }

  public aimAtCurrentTarget() {
    const active = getActiveParticipant(this.state);
    if (!active.currentTargetRegionId) return;
    const clean = computeCleanAimForRegion(
      this.state.topology,
      active.currentTargetRegionId,
      this.state.windX
    );
    this.state = setTraditionalAimParams(this.state, {
      aimAngleOffset: clean.aimAngleOffset,
      aimPower: clean.aimPower,
    });
    this.emitSnapshot();
  }

  public nudgeBalance(dir: -1 | 1) {
    this.state = applyBalanceAdjustment(this.state, dir);
    this.emitSnapshot();
  }

  public setTouchAxis(x: number) {
    this.touchAxis = Math.max(-1, Math.min(1, x));
  }

  private getEffectiveAxis(): number {
    let keyAxis = 0;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) keyAxis -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) keyAxis += 1;
    if (Math.abs(this.touchAxis) > 0.06) return this.touchAxis;
    return keyAxis;
  }

  public handleKeyDown(e: KeyboardEvent): boolean {
    if (!this.active) return false;
    const code = e.code;
    if (
      ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)
    ) {
      e.preventDefault();
    }

    const wasHeld = this.heldKeys.has(code);
    this.heldKeys.add(code);
    if (wasHeld) return true;

    const inMatchComplete =
      this.sandboxMode === 'MATCH' && this.matchState.stage === 'MATCH_COMPLETE';
    if (inMatchComplete) return false;

    const inHouseBuild =
      this.sandboxMode === 'MATCH' &&
      this.matchState.stage === 'HOUSE_BUILDING' &&
      Boolean(this.matchState.houseBuilding);
    const inReady =
      this.sandboxMode === 'READY' ||
      (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY');

    // Respect AI turn lock
    if (this.sandboxMode === 'MATCH' && this.matchAiEnabled) {
      const matchActive = getActiveMatchParticipant(this.matchState);
      if (matchActive.participantId !== 'kato' && !matchActive.withdrawn) {
        return true;
      }
    }

    if (code === 'Space' || code === 'Enter') {
      if (inHouseBuild) {
        this.startTossCharge();
        return true;
      }
      if (inReady) {
        if (this.readyState.phase === 'READY_PREP_AIM') {
          this.launchReadyPrepThrow();
        } else if (this.readyState.phase === 'READY_AWAITING_CALL') {
          this.readyCallQuery();
        } else if (this.readyState.phase === 'READY_EYES_CLOSED_STEP') {
          this.takeReadyStep();
        } else if (this.readyState.phase === 'READY_EXIT_JUMP') {
          this.readyOriginalExitJump();
        } else if (this.readyState.phase === 'READY_PEEK_OBSERVE') {
          this.readyCloseEyes();
        } else if (this.readyState.phase === 'READY_DISPUTE_VERIFY') {
          this.readyResolveDispute();
        } else if (this.readyState.phase === 'READY_ALTERNATIVE_EXIT') {
          this.readyAlternativeExit();
        } else if (this.readyState.phase === 'HOUSE_BUILDING_PENDING') {
          if (this.sandboxMode === 'MATCH') this.matchTransitionToHouseBuilding();
          else this.loadMatchScenario('match_house_building_ready');
        } else if (this.readyState.phase === 'READY_TURN_ENDED') {
          if (this.sandboxMode === 'MATCH') this.matchRotateTurn();
          else this.loadReadyScenario(this.readyState.scenarioId);
        }
        return true;
      }

      if (this.state.phase === 'TOSS_AIM') {
        this.startTossCharge();
        return true;
      }
      if (this.state.phase === 'TURN_OFF') {
        this.advanceTurn();
        return true;
      }
      if (this.state.phase === 'READY_PENDING') {
        if (this.sandboxMode === 'MATCH') this.matchTransitionToReady();
        else this.enterReadyFromCurrentOrdinary();
        return true;
      }
      this.executePrimaryHopAction();
      return true;
    }

    if ((code === 'KeyW' || code === 'ArrowUp') && !inHouseBuild) {
      if (inReady) {
        if (this.readyState.phase === 'READY_EYES_CLOSED_STEP') this.takeReadyStep();
        else if (this.readyState.phase === 'READY_EXIT_JUMP') this.readyOriginalExitJump();
        return true;
      }
      if (this.state.phase === 'HOP_OUT') {
        this.executePrimaryHopAction();
        return true;
      }
    }

    if ((code === 'KeyS' || code === 'ArrowDown') && !inHouseBuild && !inReady) {
      if (this.state.phase === 'HOP_BACK' || this.state.phase === 'FAR_TURNAROUND') {
        this.executePrimaryHopAction();
        return true;
      }
    }

    if (code === 'KeyE' && !inHouseBuild && !inReady && canRetrieveEkyanaHere(this.state)) {
      this.retrieveEkyana();
      return true;
    }

    return ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code);
  }

  public handleKeyUp(e: KeyboardEvent): boolean {
    const code = e.code;
    this.heldKeys.delete(code);
    if (!this.active) return false;
    if (
      code === 'Space' &&
      !(
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
    ) {
      e.preventDefault();
    }
    if ((code === 'Space' || code === 'Enter') && (this.isChargingToss || this.isChargingBackward)) {
      this.releaseTossCharge();
      return true;
    }
    return false;
  }

  public handleWindowBlur() {
    this.heldKeys.clear();
    this.touchAxis = 0;
    this.isChargingToss = false;
    this.isChargingBackward = false;
  }

  public executePrimaryHopAction() {
    if (!this.active) return;
    if (this.state.phase === 'FAR_TURNAROUND') {
      this.turnAround();
      return;
    }
    if (canRetrieveEkyanaHere(this.state)) {
      this.retrieveEkyana();
      return;
    }
    const cands = getTraditionalStepCandidates(this.state);
    if (cands.length > 0) {
      this.executeCandidate(cands[0].id);
    }
  }

  public startTossCharge() {
    if (!this.active || this.stoneFlight) return;
    if (
      this.sandboxMode === 'MATCH' &&
      this.matchState.stage === 'HOUSE_BUILDING' &&
      this.matchState.houseBuilding
    ) {
      this.preChargeBackwardPower = this.matchState.houseBuilding.throwPower;
      this.isChargingBackward = true;
      this.backwardChargeDir = 1;
      this.isChargingToss = true;
      this.chargeStartTime = performance.now();
      this.matchState = setBackwardThrowParams(this.matchState, {
        throwPower: AIM_CHARGE_START_POWER,
      });
      this.emitSnapshot();
      return;
    }
    if (
      this.sandboxMode === 'READY' ||
      (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY')
    ) {
      if (this.readyState.phase === 'READY_PREP_AIM') {
        this.launchReadyPrepThrow();
      }
      return;
    }
    if (this.state.phase !== 'TOSS_AIM') return;
    this.preChargeAimPower = this.state.aimPower;
    this.isChargingBackward = false;
    this.isChargingToss = true;
    this.tossChargeDir = 1;
    this.chargeStartTime = performance.now();
    this.state = {
      ...this.state,
      aimPower: AIM_CHARGE_START_POWER,
    };
    this.emitSnapshot();
  }

  public cancelTossCharge() {
    if (!this.isChargingToss && !this.isChargingBackward) return;
    if (this.isChargingBackward && this.matchState.houseBuilding) {
      this.matchState = setBackwardThrowParams(this.matchState, {
        throwPower: this.preChargeBackwardPower,
      });
    } else if (this.state.phase === 'TOSS_AIM') {
      this.state = {
        ...this.state,
        aimPower: this.preChargeAimPower,
      };
    }
    this.isChargingToss = false;
    this.isChargingBackward = false;
    this.emitSnapshot();
  }

  public releaseTossCharge() {
    if (!this.active) return;
    const heldMs = performance.now() - this.chargeStartTime;
    if (this.isChargingBackward) {
      this.isChargingBackward = false;
      this.isChargingToss = false;
      if (heldMs < AIM_MIN_HOLD_MS && this.matchState.houseBuilding) {
        this.matchState = setBackwardThrowParams(this.matchState, {
          throwPower: this.preChargeBackwardPower,
        });
        this.pushLog('info', 'Hold briefly, then release to throw backwards.');
        this.emitSnapshot();
        return;
      }
      this.throwBackwardHouse();
      return;
    }
    if (!this.isChargingToss || this.state.phase !== 'TOSS_AIM' || this.stoneFlight) return;
    this.isChargingToss = false;
    if (heldMs < AIM_MIN_HOLD_MS) {
      this.state = {
        ...this.state,
        aimPower: this.preChargeAimPower,
        statusMessage: 'Hold Toss briefly, then release to throw Ekyana.',
      };
      this.emitSnapshot();
      return;
    }
    this.launchStoneThrow();
  }

  public launchStoneThrow(explicitTargetPoint?: Point2D) {
    if (!this.active || this.state.phase !== 'TOSS_AIM' || this.stoneFlight) return;
    const landing =
      explicitTargetPoint ??
      computeTraditionalThrowPoint(
        this.state.topology,
        this.state.aimAngleOffset,
        this.state.aimPower,
        this.state.windX
      );
    const startX = this.state.playerX;
    const startY = this.state.playerY;
    this.stoneFlight = {
      x: startX,
      y: startY,
      z: TOSS_START_Z,
      vx: (landing.x - startX) / (TOSS_FLIGHT_TIME * 1.025),
      vy: (landing.y - startY) / (TOSS_FLIGHT_TIME * 1.025),
      vz: (0.5 * TOSS_GRAVITY * TOSS_FLIGHT_TIME * TOSS_FLIGHT_TIME - TOSS_START_Z) / TOSS_FLIGHT_TIME,
      bounces: 0,
      elapsed: 0,
      maxDuration: 3.0,
    };
    this.isChargingToss = false;
    this.state = {
      ...this.state,
      phase: 'STONE_FLIGHT',
      stone: {
        ...this.state.stone,
        location: 'IN_FLIGHT',
        x: startX,
        y: startY,
        zLift: TOSS_START_Z,
      },
      statusMessage: 'Throwing Ekyana...',
    };
    this.throwFollowTimer = 0.36;
    sonkoAudio.playToss();
    this.emitSnapshot();
  }

  public callChangeLeg() {
    const outcome = callTraditionalChangeLeg(this.state);
    this.state = outcome.state;
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'ORDINARY') {
      this.matchState = syncOrdinaryIntoMatch(this.matchState, this.state);
    }
    const active = getActiveParticipant(this.state);
    if (outcome.legal) {
      this.legIntent = active.changeLegArmed
        ? active.supportingLeg === 'LEFT'
          ? 'RIGHT'
          : 'LEFT'
        : 'MATCH_SUPPORTING';
      const slot = toChildStyle(active.participantId);
      this.emitCall(slot, active.displayName, 'CHANGE_LEG');
      this.pushLog('call', outcome.message);
    } else {
      this.legIntent = 'MATCH_SUPPORTING';
      this.pushLog('info', outcome.message);
    }
    this.emitSnapshot();
  }

  public callOpen() {
    const outcome = callTraditionalOpen(this.state);
    this.state = outcome.state;
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'ORDINARY') {
      this.matchState = syncOrdinaryIntoMatch(this.matchState, this.state);
    }
    if (outcome.legal) {
      const active = getActiveParticipant(this.state);
      this.emitCall(toChildStyle(active.participantId), active.displayName, 'OPEN');
      this.pushLog('call', outcome.message);
    } else {
      this.pushLog('info', outcome.message);
    }
    this.emitSnapshot();
  }

  public retrieveEkyana() {
    const outcome = retrieveTraditionalEkyana(this.state);
    this.state = outcome.state;
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'ORDINARY') {
      this.matchState = syncOrdinaryIntoMatch(this.matchState, this.state);
    }
    if (outcome.legal) {
      this.pickupAnimTimer = 0.48;
      sonkoAudio.playPickup();
      this.pushLog('success', outcome.message);
    } else {
      this.pushLog('info', outcome.message);
    }
    this.emitSnapshot();
  }

  public turnAround() {
    const outcome =
      this.state.phase === 'HOP_OUT'
        ? turnAroundInCourt(this.state)
        : attemptTraditionalTurnaround(this.state);
    this.state = outcome.state;
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'ORDINARY') {
      this.matchState = syncOrdinaryIntoMatch(this.matchState, this.state);
    }
    if (outcome.legal) {
      this.pushLog('info', outcome.message);
    }
    this.emitSnapshot();
  }

  public advanceTurn() {
    this.autoAdvanceTurnTimer = 0;
    this.isChargingToss = false;
    this.stoneFlight = null;
    this.hopAnim = null;
    this.foulFlashTimer = 0;
    this.foulRegionId = null;
    this.legIntent = 'MATCH_SUPPORTING';
    if (this.sandboxMode === 'MATCH') {
      this.matchRotateTurn();
      return;
    }
    this.state = advanceTraditionalTurn(this.state);

    const active = getActiveParticipant(this.state);
    if (active.currentTargetRegionId) {
      const clean = computeCleanAimForRegion(
        this.state.topology,
        active.currentTargetRegionId,
        this.state.windX
      );
      this.state = setTraditionalAimParams(this.state, {
        aimAngleOffset: clean.aimAngleOffset,
        aimPower: clean.aimPower,
      });
    }
    this.pushLog('info', this.state.statusMessage);
    this.emitSnapshot();
  }

  private getEffectiveLegForStep(): SupportingFoot {
    if (this.legIntent === 'LEFT' || this.legIntent === 'RIGHT') {
      return this.legIntent;
    }
    return getActiveParticipant(this.state).supportingLeg;
  }

  public executeCandidate(candidateId: string) {
    if (this.stoneFlight || this.hopAnim) return;
    const candidates = getTraditionalStepCandidates(this.state);
    const cand = candidates.find((c) => c.id === candidateId);
    if (!cand) return;

    if (cand.kind === 'PICKUP_EKYANA') {
      this.retrieveEkyana();
      return;
    }
    if (cand.kind === 'FAR_TURN') {
      this.turnAround();
      return;
    }

    const fromX = this.state.playerX;
    const fromY = this.state.playerY;
    const requestedLeg = this.getEffectiveLegForStep();

    const outcome = attemptTraditionalStep(this.state, {
      point: cand.landingPoint,
      stance: cand.stance,
      legUsed: requestedLeg,
      intendedRegionIds: cand.regionIds,
      kiiyambiZoneId: cand.kiiyambiZoneId,
    });

    this.applyStepOutcome(outcome, fromX, fromY, cand.landingPoint, requestedLeg);
  }

  public handleCourtPointerMove(nx: number, ny: number) {
    if (!this.active || this.stoneFlight) return;
    if (
      this.sandboxMode === 'READY' ||
      (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY')
    ) {
      if (this.readyState.phase === 'READY_PREP_AIM') {
        const top = this.readyState.topology.boundsNorm?.top ?? 0.09;
        const bottom = this.readyState.topology.boundsNorm?.bottom ?? 0.88;
        const spanY = bottom - top;
        const power = (bottom - ny) / (spanY + 0.095);
        const angleOffset = (nx - 0.5) / 0.34;
        this.setReadyControls({ prepThrowPower: power, prepThrowAngleOffset: angleOffset });
      }
      return;
    }
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'HOUSE_BUILDING') {
      const top = this.matchState.topology.boundsNorm?.top ?? 0.09;
      const bottom = this.matchState.topology.boundsNorm?.bottom ?? 0.88;
      const spanY = Math.max(0.4, bottom - top);
      const angleOffset = (nx - 0.5) / 0.36;
      if (this.isChargingBackward) {
        this.setBackwardAim({ throwAngleOffset: angleOffset });
      } else {
        const power = (ny - top) / spanY;
        this.setBackwardAim({ throwPower: power, throwAngleOffset: angleOffset });
      }
      return;
    }
    if (this.state.phase !== 'TOSS_AIM') return;
    const top = this.state.topology.boundsNorm?.top ?? 0.09;
    const bottom = this.state.topology.boundsNorm?.bottom ?? 0.88;
    const spanY = Math.max(0.4, bottom - top);
    const startX = 0.5;
    const nextAngle = (nx - startX) / 0.36;
    if (this.isChargingToss) {
      // Keep live left/right Traditional aiming while power charge oscillates (Digital 5/10 feel)
      this.state = setTraditionalAimParams(this.state, {
        aimAngleOffset: nextAngle,
      });
    } else {
      const nextPower = (bottom - ny) / (spanY * 0.99) + 0.04;
      this.state = setTraditionalAimParams(this.state, {
        aimPower: nextPower,
        aimAngleOffset: nextAngle,
      });
    }
    this.emitContinuousThrottled();
  }

  public handleCourtPointerClick(nx: number, ny: number) {
    if (!this.active || this.stoneFlight || this.hopAnim) return;

    if (this.sandboxMode === 'MATCH') {
      if (this.matchState.stage === 'HOUSE_BUILDING') {
        this.throwBackwardHouse({ x: nx, y: ny });
        return;
      }
      if (this.matchState.stage === 'READY' && this.matchState.ready) {
        this.readyState = this.matchState.ready;
        if (this.readyState.phase === 'READY_PREP_AIM') {
          this.launchReadyPrepThrow({ x: nx, y: ny });
        } else if (this.readyState.phase === 'READY_EYES_CLOSED_STEP') {
          this.takeReadyStep({ x: nx, y: ny });
        } else if (this.readyState.phase === 'READY_EXIT_JUMP') {
          this.readyOriginalExitJump({ x: nx, y: ny });
        }
        this.matchState = syncReadyIntoMatch(this.matchState, this.readyState);
        this.emitSnapshot();
        return;
      }
    }

    if (this.sandboxMode === 'READY') {
      if (this.readyState.phase === 'READY_PREP_AIM') {
        this.launchReadyPrepThrow({ x: nx, y: ny });
      } else if (this.readyState.phase === 'READY_EYES_CLOSED_STEP') {
        this.takeReadyStep({ x: nx, y: ny });
      } else if (this.readyState.phase === 'READY_EXIT_JUMP') {
        this.readyOriginalExitJump({ x: nx, y: ny });
      }
      return;
    }

    if (this.state.phase === 'TOSS_AIM') {
      this.handleCourtPointerMove(nx, ny);
      this.launchStoneThrow();
      return;
    }

    if (
      this.state.phase !== 'HOP_OUT' &&
      this.state.phase !== 'FAR_TURNAROUND' &&
      this.state.phase !== 'HOP_BACK'
    ) {
      return;
    }

    const point: Point2D = { x: nx, y: ny };
    const hit = evaluateTopologyRegionHit(this.state.topology, point);
    const requestedLeg = this.getEffectiveLegForStep();
    const active = getActiveParticipant(this.state);

    let resolvedStance: HopStance;
    if (this.clickStanceMode !== 'AUTO') {
      resolvedStance = this.clickStanceMode;
    } else {
      // Check if clicking on/near the P4/P5 central X diagonal or S1/S2 divider actually straddles an OPEN tier cleanly
      const onOpenDivider =
        hit.isOnLine &&
        (hit.nearestSegmentId === 'diag_tl_br' ||
          hit.nearestSegmentId === 'diag_tr_bl' ||
          hit.nearestSegmentId === 'div_s1_s2');
      let straddleTierOpenCount: number | null = null;
      if (hit.isOnLine || !hit.insideRegion || onOpenDivider) {
        const leftHit = evaluateTopologyRegionHit(this.state.topology, {
          x: point.x - 0.135,
          y: point.y,
        });
        const rightHit = evaluateTopologyRegionHit(this.state.topology, {
          x: point.x + 0.135,
          y: point.y,
        });
        if (
          leftHit.insideRegion &&
          !leftHit.isOnLine &&
          rightHit.insideRegion &&
          !rightHit.isOnLine &&
          leftHit.region &&
          rightHit.region &&
          leftHit.region.id !== rightHit.region.id &&
          leftHit.region.tierIndex === rightHit.region.tierIndex
        ) {
          const straddleTier = this.state.topology.outboundTiers.find(
            (t) => t.tierIndex === leftHit.region!.tierIndex
          );
          if (straddleTier?.isOpenSection) {
            straddleTierOpenCount = straddleTier.regionIds.filter(
              (id) => !isRegionBlockedForPlayer(this.state, id, active.participantId)
            ).length;
          }
        }
      }

      if (straddleTierOpenCount !== null) {
        resolvedStance =
          straddleTierOpenCount === 2
            ? 'TWO_FEET_OPEN'
            : this.state.blockerConfig.restrictedOpenPosture === 'TWO_FEET_PENDING_OWNER'
              ? 'TWO_FEET_OPEN'
              : 'ONE_FOOT';
      } else if (hit.insideRegion && hit.region) {
        const regId = hit.region.id;
        const house = this.state.houses[regId];
        const tier = this.state.topology.outboundTiers.find(
          (t) => t.tierIndex === hit.region!.tierIndex
        );
        if (house && house.ownerId === active.participantId) {
          resolvedStance = 'HOUSE_REST';
        } else if (tier?.isOpenSection) {
          // Default smart posture on open tier if both halves clear unless user explicitly overrides clickStanceMode.
          // Uses isRegionBlockedForPlayer so the stone's class stays blocked throughout the entire traversal (Rule 4).
          const openCount = tier.regionIds.filter(
            (id) => !isRegionBlockedForPlayer(this.state, id, active.participantId)
          ).length;
          resolvedStance =
            openCount === 2
              ? 'TWO_FEET_OPEN'
              : this.state.blockerConfig.restrictedOpenPosture === 'TWO_FEET_PENDING_OWNER'
                ? 'TWO_FEET_OPEN'
                : 'ONE_FOOT';
        } else {
          resolvedStance = 'ONE_FOOT';
        }
      } else {
        resolvedStance = 'TURN_EXIT';
      }
    }

    if (this.clickStanceMode === 'AUTO' && !hit.insideRegion && resolvedStance === 'TURN_EXIT') {
      // Check exterior Kiiyambi vs Start/Far Exit
      const inKiiyambi = this.state.activeKiiyambiZones.some(
        (z) =>
          Math.abs(point.y - z.center.y) <= z.radiusNormY * 1.15 &&
          (point.x - z.center.x) * z.outwardNormalX > 0 &&
          Math.abs(point.x - z.center.x) <= z.radiusNormX * 1.15
      );
      if (!inKiiyambi && this.sandboxMode === 'MATCH' && this.matchState.stage === 'ORDINARY' && point.y > 0.06 && point.y < 0.94 && (point.x < 0.1 || point.x > 0.9)) {
        const side: 'left' | 'right' = point.x < 0.5 ? 'left' : 'right';
        const matchActor = getActiveMatchParticipant(this.matchState);
        const adjacentRivalHouse = this.state.topology.regions.find((reg) => {
          const h = this.state.houses[reg.id];
          if (!h || h.ownerId === matchActor.participantId || h.isProtectedLoserHouse) return false;
          const owner = this.matchState.participants.find((p) => p.participantId === h.ownerId);
          if (!owner || owner.withdrawn) return false;
          let minY = Infinity;
          let maxY = -Infinity;
          for (const v of reg.vertices) {
            if (v.y < minY) minY = v.y;
            if (v.y > maxY) maxY = v.y;
          }
          return point.y >= minY - 0.02 && point.y <= maxY + 0.02;
        });
        if (adjacentRivalHouse) {
          this.matchRequestKiiyambi(adjacentRivalHouse.id, side, this.matchState.config.defaultKiiyambiDuration);
          return;
        }
      }
      resolvedStance = inKiiyambi ? 'KIIYAMBI_ONE_FOOT' : 'TURN_EXIT';
    }

    const fromX = this.state.playerX;
    const fromY = this.state.playerY;
    const outcome = attemptTraditionalStep(this.state, {
      point,
      stance: resolvedStance,
      legUsed: requestedLeg,
    });

    this.applyStepOutcome(outcome, fromX, fromY, point, requestedLeg);
  }

  private applyStepOutcome(
    outcome: ReturnType<typeof attemptTraditionalStep>,
    fromX: number,
    fromY: number,
    toPoint: Point2D,
    legUsed: SupportingFoot
  ) {
    this.state = outcome.state;
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'ORDINARY') {
      this.matchState = syncOrdinaryIntoMatch(this.matchState, this.state);
    }
    const active = getActiveParticipant(this.state);
    const slot = toChildStyle(active.participantId);

    if (outcome.legal) {
      const isDouble =
        this.state.lastStance === 'TWO_FEET_OPEN' ||
        this.state.lastStance === 'HOUSE_REST' ||
        this.state.lastStance === 'TURN_EXIT';

      this.hopAnim = {
        fromX,
        fromY,
        toX: this.state.playerX,
        toY: this.state.playerY,
        progress: 0,
        duration: 0.28,
        mode: isDouble
          ? 'HOP_TWO_FEET'
          : legUsed === 'LEFT'
            ? 'HOP_LEFT_FOOT'
            : 'HOP_RIGHT_FOOT',
        isDouble,
        isFoulStumble: false,
      };
      this.legIntent = 'MATCH_SUPPORTING';

      sonkoAudio.playHop(isDouble, Math.max(0, this.state.currentTierIndex + 1));
      this.onDustBurst?.(this.state.playerX, this.state.playerY, 10, '#D4A876');

      if (
        this.state.lastStance === 'TWO_FEET_OPEN' &&
        !(this.activeCallBanner?.callId === 'OPEN' && this.activeCallBanner.remainingSec > 1.1)
      ) {
        this.emitCall(slot, active.displayName, 'OPEN');
      }

      if (this.state.phase === 'READY_PENDING') {
        sonkoAudio.playRoundClear();
        sonkoVoice.triggerSpeechState(slot, 'cheering', { priority: 'high' });
        this.pushLog('success', outcome.message);
      } else {
        this.pushLog('success', outcome.message);
      }
    } else if (outcome.offEvent) {
      this.foulFlashTimer = 1.45;
      if (this.state.phase === 'TURN_OFF') {
        this.autoAdvanceTurnTimer = 1.35;
      }
      this.legIntent = 'MATCH_SUPPORTING';
      this.foulRegionId = outcome.offEvent.regionId ?? null;
      this.hopAnim = {
        fromX,
        fromY,
        toX: toPoint.x,
        toY: toPoint.y,
        progress: 0,
        duration: 0.24,
        mode: 'EMOTE_ANNOYED',
        isDouble: false,
        isFoulStumble: true,
      };
      sonkoAudio.playFoul();
      this.emitCall(slot, active.displayName, 'OFF');
      sonkoVoice.triggerSpeechState(slot, 'annoyed', { priority: 'high' });
      this.onDustBurst?.(toPoint.x, toPoint.y, 14, '#EF4444');
      this.pushLog('foul', outcome.offEvent.message);
    } else {
      this.pushLog('info', outcome.message);
    }

    this.emitSnapshot();
  }

  public update(dt: number, _elapsed: number) {
    if (!this.active) return;

    let snapshotDirty = false;
    let continuousDirty = false;

    if (this.foulFlashTimer > 0) {
      this.foulFlashTimer = Math.max(0, this.foulFlashTimer - dt);
    }
    if (this.throwFollowTimer > 0) {
      this.throwFollowTimer = Math.max(0, this.throwFollowTimer - dt);
    }
    if (this.backwardThrowTimer > 0) {
      this.backwardThrowTimer = Math.max(0, this.backwardThrowTimer - dt);
    }
    if (this.houseMarkTimer > 0) {
      this.houseMarkTimer = Math.max(0, this.houseMarkTimer - dt);
    }
    if (this.pickupAnimTimer > 0) {
      this.pickupAnimTimer = Math.max(0, this.pickupAnimTimer - dt);
    }
    if (this.spectatorReactionTimer > 0) {
      this.spectatorReactionTimer = Math.max(0, this.spectatorReactionTimer - dt);
      if (this.spectatorReactionTimer <= 0) this.spectatorReactionKind = null;
    }
    if (this.activeCallBanner) {
      this.activeCallBanner.remainingSec -= dt;
      if (this.activeCallBanner.remainingSec <= 0) {
        this.activeCallBanner = null;
        snapshotDirty = true;
      }
    }

    if (this.autoAdvanceTurnTimer > 0 && !this.hopAnim && !this.stoneFlight) {
      this.autoAdvanceTurnTimer = Math.max(0, this.autoAdvanceTurnTimer - dt);
      if (this.autoAdvanceTurnTimer <= 0) {
        this.advanceTurn();
        return;
      }
    }

    // Optional rules-fair opponent bot turns in Match mode (never reads hidden READY state)
    if (
      this.matchAiEnabled &&
      this.sandboxMode === 'MATCH' &&
      this.matchState.stage !== 'MATCH_COMPLETE' &&
      this.autoAdvanceTurnTimer <= 0 &&
      !this.stoneFlight &&
      !this.hopAnim
    ) {
      const matchActive = getActiveMatchParticipant(this.matchState);
      if (matchActive.participantId !== 'kato' && !matchActive.withdrawn) {
        this.botThinkTimer -= dt;
        if (this.botThinkTimer <= 0) {
          this.botThinkTimer = 1.05;
          this.botStepSeed += 1;
          this.runSingleBotTurnStep();
          return;
        }
      }
    }

    // Smooth virtual stick / arrow / keyboard steering across Ordinary, READY, and House Building
    const activeAxis = this.getEffectiveAxis();
    if (Math.abs(activeAxis) > 0.06 && !this.stoneFlight && !this.hopAnim) {
      const inHouseBuild =
        this.sandboxMode === 'MATCH' &&
        this.matchState.stage === 'HOUSE_BUILDING' &&
        Boolean(this.matchState.houseBuilding);
      const inReady =
        this.sandboxMode === 'READY' ||
        (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY');

      if (inHouseBuild && this.matchState.houseBuilding) {
        const nextAngle = Math.max(
          -0.95,
          Math.min(0.95, this.matchState.houseBuilding.throwAngleOffset + activeAxis * dt * 1.1)
        );
        this.matchState = setBackwardThrowParams(this.matchState, { throwAngleOffset: nextAngle });
        continuousDirty = true;
      } else if (inReady) {
        if (this.readyState.phase === 'READY_PREP_AIM') {
          this.readyState = setReadyAimControls(this.readyState, {
            prepThrowAngleOffset: this.readyState.prepThrowAngleOffset + activeAxis * dt * 1.1,
          });
          continuousDirty = true;
        } else if (
          this.readyState.phase === 'READY_EYES_CLOSED_STEP' ||
          this.readyState.phase === 'READY_EXIT_JUMP'
        ) {
          this.readyState = setReadyAimControls(this.readyState, {
            aimAngleRad: this.readyState.aimAngleRad + activeAxis * dt * 1.45,
          });
          continuousDirty = true;
        }
      } else if (this.state.phase === 'TOSS_AIM') {
        this.state = setTraditionalAimParams(this.state, {
          aimAngleOffset: this.state.aimAngleOffset + activeAxis * dt * 0.95,
        });
        continuousDirty = true;
      } else if (this.state.phase === 'HOP_OUT' || this.state.phase === 'HOP_BACK') {
        this.balanceNudgeCooldown -= dt;
        if (this.balanceNudgeCooldown <= 0) {
          this.balanceNudgeCooldown = 0.22;
          this.state = applyBalanceAdjustment(this.state, activeAxis < 0 ? -1 : 1);
          snapshotDirty = true;
        }
      }
    } else if (this.balanceNudgeCooldown > 0) {
      this.balanceNudgeCooldown = Math.max(0, this.balanceNudgeCooldown - dt);
    }

    if (this.isChargingToss && this.isChargingBackward && this.matchState.houseBuilding) {
      const waveFactor = 1 + Math.sin(_elapsed * 9.5) * TOSS_CHARGE_OSC_AMP;
      const chargeVel =
        TOSS_CHARGE_SPEED *
        (this.backwardChargeDir < 0 ? TOSS_CHARGE_REV_MULT : 1) *
        Math.max(0.45, waveFactor);
      let nextP = this.matchState.houseBuilding.throwPower + this.backwardChargeDir * chargeVel * dt;
      if (nextP >= 1) {
        nextP = 1;
        this.backwardChargeDir = -1;
      } else if (nextP <= AIM_CHARGE_START_POWER) {
        nextP = AIM_CHARGE_START_POWER;
        this.backwardChargeDir = 1;
      }
      this.matchState = setBackwardThrowParams(this.matchState, { throwPower: nextP });
      continuousDirty = true;
    } else if (this.isChargingToss && this.state.phase === 'TOSS_AIM') {
      const waveFactor = 1 + Math.sin(_elapsed * 9.5) * TOSS_CHARGE_OSC_AMP;
      const chargeVel =
        TOSS_CHARGE_SPEED *
        (this.tossChargeDir < 0 ? TOSS_CHARGE_REV_MULT : 1) *
        Math.max(0.45, waveFactor);
      let nextP = this.state.aimPower + this.tossChargeDir * chargeVel * dt;
      if (nextP >= 1) {
        nextP = 1;
        this.tossChargeDir = -1;
      } else if (nextP <= AIM_CHARGE_START_POWER) {
        nextP = AIM_CHARGE_START_POWER;
        this.tossChargeDir = 1;
      }
      this.state = {
        ...this.state,
        aimPower: nextP,
      };
      continuousDirty = true;
    }

    if (this.stoneFlight) {
      const f = this.stoneFlight;
      let remDt = Math.min(dt, 0.5);
      let rot = this.state.stone.rot;
      let settleNow = false;

      while (remDt > 1e-6 && !settleNow) {
        const stepDt = Math.min(remDt, 0.02);
        remDt -= stepDt;
        f.elapsed += stepDt;
        f.x += f.vx * stepDt;
        f.y += f.vy * stepDt;
        f.z += f.vz * stepDt;
        f.vz -= TOSS_GRAVITY * stepDt;
        rot += stepDt * 7.5;
        if (f.elapsed >= f.maxDuration) {
          settleNow = true;
        }

        if (f.z <= 0) {
          f.z = 0;
          f.bounces += 1;
          if (f.bounces === 1) {
            if (this.venueId === 'entebbe_sand') {
              sonkoAudio.playStoneBounce(0.65);
              this.onDustBurst?.(f.x, f.y, 12, '#FDE68A');
              f.vz = 0.14;
              f.vx *= 0.06;
              f.vy *= 0.06;
            } else {
              sonkoAudio.playStoneBounce(1);
              this.onDustBurst?.(f.x, f.y, 12, '#D68C6B');
              f.vz = 0.22;
              f.vx *= 0.09;
              f.vy *= 0.09;
            }
          } else {
            f.vx = 0;
            f.vy = 0;
            f.vz = 0;
            rot = this.state.stone.rot;
            settleNow = true;
          }
        }
      }

      this.state = {
        ...this.state,
        stone: {
          ...this.state.stone,
          location: 'IN_FLIGHT',
          x: f.x,
          y: f.y,
          zLift: f.z,
          rot,
        },
      };

      if (settleNow) {
        const landedPt = { x: f.x, y: f.y };
        this.stoneFlight = null;
        const outcome = resolveTraditionalStoneThrow(this.state, landedPt);
        this.state = outcome.state;
        if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'ORDINARY') {
          this.matchState = syncOrdinaryIntoMatch(this.matchState, this.state);
        }
        const active = getActiveParticipant(this.state);
        const slot = toChildStyle(active.participantId);

        if (outcome.legal) {
          sonkoAudio.playTossSuccess(false);
          this.onDustBurst?.(landedPt.x, landedPt.y, 8, '#EAD4B2');
          this.pushLog('success', outcome.message);
        } else if (outcome.offEvent) {
          this.foulFlashTimer = 1.45;
          if (this.state.phase === 'TURN_OFF') {
            this.autoAdvanceTurnTimer = 1.35;
          }
          this.legIntent = 'MATCH_SUPPORTING';
          this.foulRegionId = outcome.offEvent.regionId ?? null;
          sonkoAudio.playFoul();
          this.emitCall(slot, active.displayName, 'OFF');
          sonkoVoice.triggerSpeechState(slot, 'annoyed', { priority: 'high' });
          this.onDustBurst?.(landedPt.x, landedPt.y, 14, '#EF4444');
          this.pushLog('foul', outcome.offEvent.message);
        }
        snapshotDirty = true;
      }
    }

    if (
      this.sandboxMode === 'READY' ||
      (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY')
    ) {
      const bunchTick = tickReadyBunchTimer(this.readyState, dt);
      if (bunchTick) {
        if (bunchTick.offRecord) {
          this.applyReadyOutcome(bunchTick);
          return;
        }
        this.readyState = bunchTick.state;
        if (this.sandboxMode === 'MATCH') {
          this.matchState = syncReadyIntoMatch(this.matchState, this.readyState);
        }
        continuousDirty = true;
      }
    }

    if (this.hopAnim) {
      this.hopAnim.progress += dt / this.hopAnim.duration;
      if (this.hopAnim.progress >= 1) {
        const wasFoulStumble = this.hopAnim.isFoulStumble;
        this.hopAnim = null;
        if (!wasFoulStumble && this.state.phase === 'HOP_OUT') {
          const inCourtTurn = turnAroundInCourt(this.state);
          if (inCourtTurn.legal) {
            this.state = inCourtTurn.state;
            if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'ORDINARY') {
              this.matchState = syncOrdinaryIntoMatch(this.matchState, this.state);
            }
          }
        }
        snapshotDirty = true;
      }
    }

    if (snapshotDirty) {
      this.lastContinuousEmitMs = performance.now();
      this.emitSnapshot();
    } else if (continuousDirty) {
      const now = performance.now();
      if (now - this.lastContinuousEmitMs >= 66) {
        this.lastContinuousEmitMs = now;
        this.emitSnapshot();
      }
    }
  }

  public getCourtSyncState(): CourtRenderSyncState {
    if (this.sandboxMode === 'MATCH') {
      const active = getActiveMatchParticipant(this.matchState);
      if (this.matchState.stage === 'HOUSE_BUILDING' && this.matchState.houseBuilding) {
        const hb = this.matchState.houseBuilding;
        const aimPt = computeBackwardHouseThrowPoint(
          this.matchState.topology,
          hb.throwAngleOffset,
          hb.throwPower
        );
        return {
          courtSize: 10,
          venue: this.venueId,
          squares: [],
          houses: {},
          playerColors: [active.color, '#991B1B'],
          playerAccents: [active.accentColor, '#FDBA74'],
          playerStencils: [active.stencil, 'basket_weave'],
          puddleSquares: [],
          targetSquareId: -1,
          highlightSquareIds: [],
          foulSquareId: null,
          foulFlashTimer: this.foulFlashTimer,
          stoneId: active.stoneId ?? 'river_pebble',
          stoneInWorld: !hb.stoneInHand && Boolean(hb.lastThrowPoint),
          stoneNx: hb.lastThrowPoint?.x ?? 0.5,
          stoneNy: hb.lastThrowPoint?.y ?? 0.035,
          stoneZLift: 0,
          stoneRot: 0,
          showAimArc: true,
          aimStartNx: 0.5,
          aimStartNy: 0.035,
          aimLandNx: aimPt.x,
          aimLandNy: aimPt.y,
          windX: 0,
          isClaimAim: true,
          weatherCondition: this.weatherCondition,
          aimPreviewMode: 'full',
          aimArcFraction: 1,
          traditionalPreview: {
            topology: this.matchState.topology,
            regionHouses: this.matchState.houses,
            kiiyambiZones: [],
            highlightRegionIds: [],
            targetRegionId: null,
            foulRegionId: this.foulRegionId,
            showStartAndExitMarkers: true,
          },
        };
      }
      if (this.matchState.stage === 'MATCH_COMPLETE') {
        return {
          courtSize: 10,
          venue: this.venueId,
          squares: [],
          houses: {},
          playerColors: [active.color, '#991B1B'],
          playerAccents: [active.accentColor, '#FDBA74'],
          playerStencils: [active.stencil, 'basket_weave'],
          puddleSquares: [],
          targetSquareId: -1,
          highlightSquareIds: [],
          foulSquareId: null,
          foulFlashTimer: 0,
          stoneId: active.stoneId ?? 'river_pebble',
          stoneInWorld: false,
          stoneNx: 0.5,
          stoneNy: 0.5,
          stoneZLift: 0,
          stoneRot: 0,
          showAimArc: false,
          aimStartNx: 0.5,
          aimStartNy: 0.5,
          aimLandNx: 0.5,
          aimLandNy: 0.5,
          windX: 0,
          isClaimAim: false,
          weatherCondition: this.weatherCondition,
          aimPreviewMode: 'full',
          aimArcFraction: 1,
          traditionalPreview: {
            topology: this.matchState.topology,
            regionHouses: this.matchState.houses,
            kiiyambiZones: [],
            highlightRegionIds: [],
            targetRegionId: null,
            foulRegionId: null,
            showStartAndExitMarkers: true,
          },
        };
      }
    }

    if (
      this.sandboxMode === 'READY' ||
      (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY')
    ) {
      const active = getActiveReadyParticipant(this.readyState);
      const perception = getReadyPerceptionSnapshot(this.readyState);
      const prepTarget = computeReadyPrepThrowTarget(
        this.readyState.topology,
        this.readyState.prepThrowAngleOffset,
        this.readyState.prepThrowPower
      );
      const canShowBoard = perception.canSeeCourtGeometry;
      return {
        courtSize: 10,
        venue: this.venueId,
        squares: [],
        houses: {},
        playerColors: [active.color, '#991B1B'],
        playerAccents: [active.accentColor, '#FDBA74'],
        playerStencils: [active.stencil, 'basket_weave'],
        puddleSquares: [],
        targetSquareId: -1,
        highlightSquareIds: [],
        foulSquareId: null,
        foulFlashTimer: this.foulFlashTimer,
        stoneId: active.stoneId ?? 'river_pebble',
        stoneInWorld: canShowBoard && !this.readyState.stoneInHand,
        stoneNx: this.readyState.stoneX,
        stoneNy: this.readyState.stoneY,
        stoneZLift: this.readyState.stoneZLift,
        stoneRot: 0,
        showAimArc: this.readyState.phase === 'READY_PREP_AIM',
        aimStartNx: this.readyState.playerX,
        aimStartNy: this.readyState.playerY,
        aimLandNx: prepTarget.x,
        aimLandNy: prepTarget.y,
        windX: 0,
        isClaimAim: false,
        weatherCondition: this.weatherCondition,
        aimPreviewMode: 'full',
        aimArcFraction: 1,
        traditionalPreview: {
          topology: this.readyState.topology,
          regionHouses: perception.visibleHouses ?? {},
          kiiyambiZones: [],
          highlightRegionIds: [],
          targetRegionId: null,
          foulRegionId: canShowBoard ? this.foulRegionId : null,
          showStartAndExitMarkers: canShowBoard,
        },
      };
    }

    const active = getActiveParticipant(this.state);
    if (
      this.cachedPreviewStateRef !== this.state ||
      this.cachedPreviewFoulRegion !== this.foulRegionId ||
      !this.cachedPreviewData
    ) {
      const nextPreview = buildTraditionalCourtRenderData(this.state);
      nextPreview.foulRegionId = this.foulRegionId;
      this.cachedPreviewStateRef = this.state;
      this.cachedPreviewFoulRegion = this.foulRegionId;
      this.cachedPreviewData = nextPreview;
    }
    const preview = this.cachedPreviewData;

    const aimTarget = computeTraditionalThrowPoint(
      this.state.topology,
      this.state.aimAngleOffset,
      this.state.aimPower,
      this.state.windX
    );

    const showAim = this.state.phase === 'TOSS_AIM';
    const stoneInWorld =
      this.state.stone.location === 'IN_CLASS' || this.state.stone.location === 'IN_FLIGHT';

    return {
      courtSize: 10,
      venue: this.venueId,
      squares: [],
      houses: {},
      playerColors: [active.color, '#991B1B'],
      playerAccents: [active.accentColor, '#FDBA74'],
      playerStencils: [active.stencil, 'basket_weave'],
      puddleSquares: [],
      targetSquareId: -1,
      highlightSquareIds: [],
      foulSquareId: null,
      foulFlashTimer: this.foulFlashTimer,
      stoneId: active.stoneId,
      stoneInWorld,
      stoneNx: this.state.stone.x,
      stoneNy: this.state.stone.y,
      stoneZLift: this.state.stone.zLift,
      stoneRot: this.state.stone.rot,
      showAimArc: showAim,
      aimStartNx: this.state.playerX,
      aimStartNy: this.state.playerY,
      aimLandNx: aimTarget.x,
      aimLandNy: aimTarget.y,
      windX: this.state.windX,
      isClaimAim: false,
      weatherCondition: this.weatherCondition,
      aimPreviewMode: 'full',
      aimArcFraction: 1,
      traditionalPreview: preview,
    };
  }

  public getCameraFocusState(): EngineCameraFocusState {
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'MATCH_COMPLETE') {
      const winner = getActiveMatchParticipant(this.matchState);
      const centerW = this.projectLocal(0, 0);
      const winPos = this.projectLocal(0, 1.8);
      return {
        screen: 'GAME_OVER',
        phase: 'TOSS_AIM',
        isCharging: false,
        aimPower: 0,
        aimAngleOffset: 0,
        isClaimAim: false,
        turnCount: this.matchState.turnNumber,
        activeSlotId: toChildStyle(winner.participantId),
        playerWorldX: winPos.x,
        playerWorldY: 0,
        playerWorldZ: winPos.z,
        playerFacingYaw: computeCourtRelativeYaw(0, this.courtTransform),
        stoneInWorld: false,
        stoneWorldX: centerW.x,
        stoneWorldY: 0,
        stoneWorldZ: centerW.z,
        stoneBounces: 0,
        targetSquareWorldX: centerW.x,
        targetSquareWorldZ: centerW.z,
        predictedWorldX: centerW.x,
        predictedWorldZ: centerW.z,
        throwFollowTimer: 0,
        foulFlashTimer: 0,
        cheerTimer: 2,
      };
    }

    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'HOUSE_BUILDING' && this.matchState.houseBuilding) {
      const active = getActiveMatchParticipant(this.matchState);
      const hb = this.matchState.houseBuilding;
      const farAnchor =
        this.matchState.topology.anchorZones.find((z) => z.kind === 'far_exit_zone')?.center ?? {
          x: 0.5,
          y: 0.035,
        };
      const playerW = this.projectNormalized(farAnchor.x, farAnchor.y);
      const predNorm = computeBackwardHouseThrowPoint(
        this.matchState.topology,
        hb.throwAngleOffset,
        hb.throwPower
      );
      const predW = this.projectNormalized(predNorm.x, predNorm.y);
      const stoneNorm = hb.lastThrowPoint ?? farAnchor;
      const stoneW = this.projectNormalized(stoneNorm.x, stoneNorm.y);

      return {
        screen: 'PLAYING',
        phase: 'CLAIM_AIM',
        isCharging: this.isChargingToss,
        aimPower: hb.throwPower,
        aimAngleOffset: hb.throwAngleOffset,
        isClaimAim: true,
        turnCount: this.matchState.turnNumber,
        activeSlotId: toChildStyle(active.participantId),
        playerWorldX: playerW.x,
        playerWorldY: 0,
        playerWorldZ: playerW.z,
        playerFacingYaw: computeCourtRelativeYaw(Math.PI, this.courtTransform),
        stoneInWorld: !hb.stoneInHand && Boolean(hb.lastThrowPoint),
        stoneWorldX: stoneW.x,
        stoneWorldY: 0,
        stoneWorldZ: stoneW.z,
        stoneBounces: 0,
        targetSquareWorldX: predW.x,
        targetSquareWorldZ: predW.z,
        predictedWorldX: predW.x,
        predictedWorldZ: predW.z,
        throwFollowTimer: this.backwardThrowTimer,
        foulFlashTimer: this.foulFlashTimer,
        cheerTimer: this.houseMarkTimer,
      };
    }

    if (
      this.sandboxMode === 'READY' ||
      (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY')
    ) {
      const active = getActiveReadyParticipant(this.readyState);
      let renderNx = this.readyState.playerX;
      let renderNy = this.readyState.playerY;
      let zLift = 0;
      if (this.hopAnim) {
        const u = Math.min(1, Math.max(0, this.hopAnim.progress));
        renderNx = this.hopAnim.fromX + (this.hopAnim.toX - this.hopAnim.fromX) * u;
        renderNy = this.hopAnim.fromY + (this.hopAnim.toY - this.hopAnim.fromY) * u;
        zLift = Math.sin(u * Math.PI) * 0.08;
      }
      const playerW = this.projectNormalized(renderNx, renderNy);
      const stoneW = this.projectNormalized(this.readyState.stoneX, this.readyState.stoneY);
      const prepTarget = computeReadyPrepThrowTarget(
        this.readyState.topology,
        this.readyState.prepThrowAngleOffset,
        this.readyState.prepThrowPower
      );
      const targetW = this.projectNormalized(prepTarget.x, prepTarget.y);

      const mappedPhase: TurnPhase =
        this.readyState.phase === 'READY_PREP_AIM'
          ? 'TOSS_AIM'
          : this.readyState.phase === 'READY_TURN_ENDED'
            ? 'FOUL_RECOVERY'
            : 'HOP_OUT';

      return {
        screen: 'PLAYING',
        phase: mappedPhase,
        isCharging: false,
        aimPower: this.readyState.prepThrowPower,
        aimAngleOffset: this.readyState.prepThrowAngleOffset,
        isClaimAim: false,
        turnCount: this.matchState.turnNumber,
        activeSlotId: toChildStyle(active.participantId),
        playerWorldX: playerW.x,
        playerWorldY: zLift * 1.45,
        playerWorldZ: playerW.z,
        playerFacingYaw: computeCourtRelativeYaw(Math.PI, this.courtTransform),
        stoneInWorld: !this.readyState.stoneInHand,
        stoneWorldX: stoneW.x,
        stoneWorldY: this.readyState.stoneZLift * 2.15,
        stoneWorldZ: stoneW.z,
        stoneBounces: 0,
        targetSquareWorldX: targetW.x,
        targetSquareWorldZ: targetW.z,
        predictedWorldX: targetW.x,
        predictedWorldZ: targetW.z,
        throwFollowTimer: this.throwFollowTimer,
        foulFlashTimer: this.foulFlashTimer,
        cheerTimer: this.spectatorReactionKind === 'cheer' ? this.spectatorReactionTimer : 0,
      };
    }

    const active = getActiveParticipant(this.state);
    let renderNx = this.state.playerX;
    let renderNy = this.state.playerY;
    let zLift = 0;
    if (this.hopAnim) {
      const u = Math.min(1, Math.max(0, this.hopAnim.progress));
      renderNx = this.hopAnim.fromX + (this.hopAnim.toX - this.hopAnim.fromX) * u;
      renderNy = this.hopAnim.fromY + (this.hopAnim.toY - this.hopAnim.fromY) * u;
      zLift = Math.sin(u * Math.PI) * (this.hopAnim.isFoulStumble ? 0.14 : 0.25);
    }

    const playerW = this.projectNormalized(renderNx, renderNy);
    const stoneW = this.projectNormalized(this.state.stone.x, this.state.stone.y);
    const aimTarget = computeTraditionalThrowPoint(
      this.state.topology,
      this.state.aimAngleOffset,
      this.state.aimPower,
      this.state.windX
    );
    const predW = this.projectNormalized(aimTarget.x, aimTarget.y);

    let targetW = this.projectLocal(0, 0);
    if (active.currentTargetRegionId) {
      const reg = this.state.topology.regions.find((r) => r.id === active.currentTargetRegionId);
      if (reg) {
        const pt = getRegionVisualLabelPoint(reg);
        targetW = this.projectNormalized(pt.x, pt.y);
      }
    }

    const mappedPhase: TurnPhase =
      this.state.phase === 'TOSS_AIM'
        ? 'TOSS_AIM'
        : this.state.phase === 'STONE_FLIGHT'
          ? 'STONE_FLIGHT'
          : this.state.phase === 'TURN_OFF'
            ? 'FOUL_RECOVERY'
            : this.pickupAnimTimer > 0
              ? 'PICKUP_STONE'
              : this.state.phase === 'HOP_BACK' || this.state.phase === 'FAR_TURNAROUND'
                ? 'HOP_BACK'
                : 'HOP_OUT';

    const movingBack =
      this.state.phase === 'HOP_BACK' || this.state.phase === 'FAR_TURNAROUND';

    return {
      screen: 'PLAYING',
      phase: mappedPhase,
      isCharging: this.isChargingToss,
      aimPower: this.state.aimPower,
      aimAngleOffset: this.state.aimAngleOffset,
      isClaimAim: false,
      turnCount: this.state.turnNumber ?? 1,
      activeSlotId: toChildStyle(active.participantId),
      playerWorldX: playerW.x,
      playerWorldY: zLift * 1.45,
      playerWorldZ: playerW.z,
      playerFacingYaw: computeCourtRelativeYaw(movingBack ? 0 : Math.PI, this.courtTransform),
      stoneInWorld:
        this.state.stone.location === 'IN_CLASS' || this.state.stone.location === 'IN_FLIGHT',
      stoneWorldX: stoneW.x,
      stoneWorldY: this.state.stone.zLift * 2.15,
      stoneWorldZ: stoneW.z,
      stoneBounces: this.stoneFlight?.bounces ?? 0,
      targetSquareWorldX: targetW.x,
      targetSquareWorldZ: targetW.z,
      predictedWorldX: predW.x,
      predictedWorldZ: predW.z,
      throwFollowTimer: this.throwFollowTimer,
      foulFlashTimer: this.foulFlashTimer,
      cheerTimer: this.state.phase === 'READY_PENDING' ? 1.5 : 0,
    };
  }

  public getCharacterPoses(elapsed: number): Partial<Record<ChildStyle, CharacterPoseCommand>> {
    if (this.sandboxMode === 'MATCH' && this.matchState.stage === 'HOUSE_BUILDING') {
      const active = getActiveMatchParticipant(this.matchState);
      const activeSlot = toChildStyle(active.participantId);
      const farAnchor =
        this.matchState.topology.anchorZones.find((z) => z.kind === 'far_exit_zone')?.center ?? {
          x: 0.5,
          y: 0.035,
        };
      const world = this.projectNormalized(farAnchor.x, farAnchor.y);
      const poses: Partial<Record<ChildStyle, CharacterPoseCommand>> = {};
      poses[activeSlot] = {
        worldX: world.x,
        worldZ: world.z,
        zLift: 0,
        // Standing outside the far end facing away for backward over-shoulder throw
        facingYaw: computeCourtRelativeYaw(Math.PI, this.courtTransform),
        mode:
          this.houseMarkTimer > 0
            ? 'HOUSE_MARK'
            : this.backwardThrowTimer > 0
              ? 'BACKWARD_THROW'
              : this.foulFlashTimer > 0
                ? 'EMOTE_ANNOYED'
                : 'IDLE_AIM',
        emotion:
          this.houseMarkTimer > 0
            ? 'cheer'
            : this.foulFlashTimer > 0
              ? 'annoyed'
              : 'focused',
        speechIntensity: sonkoVoice.getLipSyncIntensity(activeSlot),
        speechState: sonkoVoice.getSpeechState(activeSlot),
        hopProgress: 0,
        aimPower: this.matchState.houseBuilding?.throwPower ?? 0.45,
        aimAngleOffset: this.matchState.houseBuilding?.throwAngleOffset ?? 0,
        balanceSway: 0,
        actionTimer: elapsed,
        stoneInHand: this.matchState.houseBuilding?.stoneInHand ?? true,
        isClaimPose: false,
        activeColor: active.color,
        visible: true,
      };
      const sideOffsets: Array<[number, number]> = [
        [-2.1, 1.8],
        [2.15, 1.1],
        [-2.15, -1.2],
      ];
      let spotIdx = 0;
      for (const slot of SLOTS_ORDER) {
        if (slot === activeSlot) continue;
        const p = this.matchState.participants.find((part) => toChildStyle(part.participantId) === slot);
        const [ox, oz] = sideOffsets[spotIdx % sideOffsets.length];
        const sideW = this.projectLocal(ox, oz);
        spotIdx++;
        const watchYaw = Math.atan2(world.x - sideW.x, world.z - sideW.z);
        poses[slot] = {
          worldX: sideW.x,
          worldZ: sideW.z,
          zLift: 0,
          facingYaw: watchYaw,
          mode: p?.withdrawn
            ? 'DEFEAT_SLUMP'
            : this.spectatorReactionKind === 'cheer'
              ? 'SIDELINE_CHEER'
              : this.spectatorReactionKind === 'clap'
                ? 'SIDELINE_CLAP'
                : this.spectatorReactionKind === 'foul'
                  ? 'EMOTE_LAUGH'
                  : 'SIDELINE_IDLE',
          emotion: p?.withdrawn
            ? 'neutral'
            : this.spectatorReactionKind === 'foul'
              ? 'laugh'
              : this.spectatorReactionKind === 'cheer'
                ? 'cheer'
                : 'happy',
          speechIntensity: sonkoVoice.getLipSyncIntensity(slot),
          speechState: sonkoVoice.getSpeechState(slot),
          hopProgress: 0,
          aimPower: 0,
          aimAngleOffset: 0,
          balanceSway: 0,
          actionTimer: elapsed + spotIdx * 0.7,
          stoneInHand: false,
          isClaimPose: false,
          activeColor: p?.color,
          visible: Boolean(p) && slot !== 'ssemakula',
        };
      }
      return poses;
    }

    if (
      this.sandboxMode === 'READY' ||
      (this.sandboxMode === 'MATCH' && this.matchState.stage === 'READY')
    ) {
      const active = getActiveReadyParticipant(this.readyState);
      const activeSlot = toChildStyle(active.participantId);
      const perception = getReadyPerceptionSnapshot(this.readyState);
      let renderNx = this.readyState.playerX;
      let renderNy = this.readyState.playerY;
      let zLift = 0;
      let hopProgress = 0;
      let mode: CharacterActionMode = perception.areEyesClosed ? 'EYES_CLOSED_STEP' : 'STAND_TWO_FEET';
      if (this.hopAnim) {
        const u = Math.min(1, Math.max(0, this.hopAnim.progress));
        renderNx = this.hopAnim.fromX + (this.hopAnim.toX - this.hopAnim.fromX) * u;
        renderNy = this.hopAnim.fromY + (this.hopAnim.toY - this.hopAnim.fromY) * u;
        zLift = Math.sin(u * Math.PI) * 0.08;
        hopProgress = u;
        mode = 'WALK_STRIDE';
      } else if (this.throwFollowTimer > 0) {
        mode = 'THROW_FOLLOW';
      } else if (this.readyState.phase === 'HOUSE_BUILDING_PENDING') {
        mode = 'VICTORY_DANCE';
      } else if (this.readyState.phase === 'READY_TURN_ENDED') {
        mode = 'EMOTE_ANNOYED';
      } else if (this.readyState.phase === 'READY_PEEK_OBSERVE') {
        mode = 'PEEK_OBSERVE';
      } else if (this.readyState.phase === 'READY_PREP_AIM') {
        mode = 'IDLE_AIM';
      }
      const activeWorld = this.projectNormalized(renderNx, renderNy);
      const poses: Partial<Record<ChildStyle, CharacterPoseCommand>> = {};
      poses[activeSlot] = {
        worldX: activeWorld.x,
        worldZ: activeWorld.z,
        zLift,
        facingYaw: computeCourtRelativeYaw(Math.PI, this.courtTransform),
        mode,
        emotion:
          this.readyState.phase === 'READY_TURN_ENDED'
            ? 'annoyed'
            : this.readyState.phase === 'HOUSE_BUILDING_PENDING'
              ? 'cheer'
              : 'focused',
        speechIntensity: sonkoVoice.getLipSyncIntensity(activeSlot),
        speechState: sonkoVoice.getSpeechState(activeSlot),
        hopProgress,
        aimPower: this.readyState.prepThrowPower,
        aimAngleOffset: this.readyState.prepThrowAngleOffset,
        balanceSway: 0,
        actionTimer: elapsed,
        stoneInHand: this.readyState.stoneInHand,
        isClaimPose: false,
        eyesClosed: perception.areEyesClosed,
        activeColor: active.color,
        visible: true,
      };
      return poses;
    }

    const active = getActiveParticipant(this.state);
    const activeSlot = toChildStyle(active.participantId);
    const poses: Partial<Record<ChildStyle, CharacterPoseCommand>> = {};

    let renderNx = this.state.playerX;
    let renderNy = this.state.playerY;
    let zLift = 0;
    let hopProgress = 0;
    let mode: CharacterActionMode;

    if (this.hopAnim) {
      const u = Math.min(1, Math.max(0, this.hopAnim.progress));
      renderNx = this.hopAnim.fromX + (this.hopAnim.toX - this.hopAnim.fromX) * u;
      renderNy = this.hopAnim.fromY + (this.hopAnim.toY - this.hopAnim.fromY) * u;
      zLift = Math.sin(u * Math.PI) * (this.hopAnim.isFoulStumble ? 0.14 : 0.25);
      hopProgress = u;
      mode = this.hopAnim.mode;
    } else if (this.pickupAnimTimer > 0) {
      mode = 'BEND_PICKUP';
    } else if (this.throwFollowTimer > 0) {
      mode = 'THROW_FOLLOW';
    } else if (this.state.phase === 'TURN_OFF') {
      mode = 'EMOTE_ANNOYED';
    } else if (this.state.phase === 'READY_PENDING') {
      mode = 'VICTORY_DANCE';
    } else if (this.state.phase === 'TOSS_AIM' || this.state.phase === 'STONE_FLIGHT') {
      mode = 'IDLE_AIM';
    } else if (
      this.state.currentTierIndex === -1 ||
      this.state.currentTierIndex === 7 ||
      this.state.lastStance === 'TWO_FEET_OPEN' ||
      this.state.lastStance === 'HOUSE_REST'
    ) {
      mode = 'STAND_TWO_FEET';
    } else {
      mode = active.supportingLeg === 'LEFT' ? 'HOP_LEFT_FOOT' : 'HOP_RIGHT_FOOT';
    }

    const activeWorld = this.projectNormalized(renderNx, renderNy);
    const movingBack =
      this.state.phase === 'HOP_BACK' || this.state.phase === 'FAR_TURNAROUND';
    const facingYaw = computeCourtRelativeYaw(movingBack ? 0 : Math.PI, this.courtTransform);

    poses[activeSlot] = {
      worldX: activeWorld.x,
      worldZ: activeWorld.z,
      zLift,
      facingYaw,
      mode,
      emotion:
        this.state.phase === 'TURN_OFF'
          ? 'annoyed'
          : this.state.phase === 'READY_PENDING'
            ? 'cheer'
            : 'happy',
      speechIntensity: 0,
      hopProgress,
      aimPower: this.state.aimPower,
      aimAngleOffset: this.state.aimAngleOffset,
      balanceSway: this.state.balanceSway,
      actionTimer: elapsed,
      stoneInHand: this.state.stone.location === 'IN_HAND',
      isClaimPose: false,
      activeColor: active.color,
      visible: true,
    };

    // Place spectator cast beside court; keep withdrawn player politely off active spots
    const sideOffsets: Array<[number, number, number]> = [
      [-2.1, 1.8, Math.PI * 0.42],
      [2.15, 1.1, -Math.PI * 0.45],
      [-2.15, -1.2, Math.PI * 0.52],
    ];
    let spotIdx = 0;
    for (const slot of SLOTS_ORDER) {
      if (slot === activeSlot) continue;
      const p = this.state.participants.find((part) => toChildStyle(part.participantId) === slot);
      const isWithdrawn = Boolean(p?.withdrawn);
      const [ox, oz] = sideOffsets[spotIdx % sideOffsets.length];
      const sideW = this.projectLocal(ox, oz);
      spotIdx++;
      const watchYaw = Math.atan2(activeWorld.x - sideW.x, activeWorld.z - sideW.z);
      poses[slot] = {
        worldX: sideW.x,
        worldZ: sideW.z,
        zLift: 0,
        facingYaw: watchYaw,
        mode: isWithdrawn
          ? 'DEFEAT_SLUMP'
          : this.state.phase === 'READY_PENDING' || this.spectatorReactionKind === 'cheer'
            ? 'SIDELINE_CHEER'
            : this.spectatorReactionKind === 'clap'
              ? 'SIDELINE_CLAP'
              : this.state.phase === 'TURN_OFF' || this.spectatorReactionKind === 'foul'
                ? 'EMOTE_LAUGH'
                : 'SIDELINE_IDLE',
        emotion: isWithdrawn
          ? 'neutral'
          : this.state.phase === 'TURN_OFF' || this.spectatorReactionKind === 'foul'
            ? 'laugh'
            : 'happy',
        speechIntensity: sonkoVoice.getLipSyncIntensity(slot),
        speechState: sonkoVoice.getSpeechState(slot),
        hopProgress: 0,
        aimPower: 0,
        aimAngleOffset: 0,
        balanceSway: 0,
        actionTimer: elapsed + spotIdx * 0.7,
        stoneInHand: false,
        isClaimPose: false,
        visible: slot !== 'ssemakula',
      };
    }

    return poses;
  }

  private runSingleBotTurnStep() {
    if (this.matchState.stage === 'ORDINARY') {
      if (this.state.phase === 'TOSS_AIM') {
        const aim = decideBotOrdinaryThrowAim(this.state, this.botStepSeed);
        this.state = setTraditionalAimParams(this.state, aim);
        this.launchStoneThrow();
      } else if (this.state.phase === 'TURN_OFF') {
        this.matchRotateTurn();
      } else if (this.state.phase === 'READY_PENDING') {
        this.matchTransitionToReady();
      } else {
        const step = decideBotOrdinaryStep(this.state);
        if (step) {
          this.executeCandidate(step.id);
        } else {
          this.matchRotateTurn();
        }
      }
      return;
    }

    if (this.matchState.stage === 'READY') {
      const perception = getReadyPerceptionSnapshot(this.readyState);
      const intent = decideBotReadyAction(
        perception,
        this.readyState.phase,
        this.botStepSeed,
        this.readyState.validatedTierHistory.length
      );
      if (intent.action === 'PREP_THROW') {
        this.setReadyControls({ prepThrowPower: intent.power, prepThrowAngleOffset: intent.angleOffset });
        this.launchReadyPrepThrow();
      } else if (intent.action === 'CALL_READY') {
        this.readyCallQuery();
      } else if (intent.action === 'CALL_OPEN') {
        this.readyCallOpen();
      } else if (intent.action === 'CLOSE_EYES') {
        this.readyCloseEyes();
      } else if (intent.action === 'STEP') {
        this.setReadyControls({ aimAngleRad: intent.angleRad, stepDistanceNorm: intent.distanceNorm });
        this.takeReadyStep();
      } else if (intent.action === 'EXIT_JUMP') {
        this.setReadyControls({ aimAngleRad: intent.angleRad, stepDistanceNorm: intent.distanceNorm });
        this.readyOriginalExitJump();
      } else if (intent.action === 'ALT_EXIT') {
        this.readyAlternativeExit();
      } else if (this.readyState.phase === 'HOUSE_BUILDING_PENDING') {
        this.matchTransitionToHouseBuilding();
      } else if (this.readyState.phase === 'READY_TURN_ENDED') {
        this.matchRotateTurn();
      }
      return;
    }

    if (this.matchState.stage === 'HOUSE_BUILDING') {
      const throwPlan = decideBotBackwardThrow(this.matchState, this.botStepSeed);
      this.setBackwardAim({
        throwAngleOffset: throwPlan.throwAngleOffset,
        throwPower: throwPlan.throwPower,
      });
      this.throwBackwardHouse(throwPlan.estimatedPoint);
    }
  }

  private resolveActiveTipId(): TraditionalTipId | null {
    if (this.sandboxMode === 'MATCH') {
      if (this.matchState.stage === 'HOUSE_BUILDING') return 'house_building';
      if (this.matchState.stage === 'READY') {
        return this.readyState.phase === 'READY_DISPUTE_VERIFY'
          ? 'off_dispute'
          : this.readyState.phase === 'READY_PEEK_OBSERVE'
            ? 'ready_my_house'
            : 'ready_eyes_closed';
      }
      if (this.matchState.participants.some((p) => p.withdrawn)) return 'withdrawal';
      if (Object.values(this.matchState.houses).some((h) => !h.isProtectedLoserHouse)) return 'kiiyambi';
    }
    if (this.sandboxMode === 'READY') {
      if (this.readyState.phase === 'READY_DISPUTE_VERIFY') return 'off_dispute';
      if (this.readyState.phase === 'READY_PEEK_OBSERVE') return 'ready_my_house';
      return 'ready_eyes_closed';
    }
    if (this.state.phase === 'TOSS_AIM') return 'ordinary_throw';
    if (this.state.phase === 'HOP_OUT' || this.state.phase === 'HOP_BACK') {
      if (this.state.currentTierIndex === 2 || this.state.currentTierIndex === 6) return 'open_call';
      return 'ordinary_hop';
    }
    return null;
  }

  public getSnapshot(): TraditionalSandboxSnapshot {
    const stageLabel =
      this.sandboxMode === 'MATCH'
        ? getMatchStageLabel(this.matchState.stage, this.state.phase, this.readyState.phase)
        : this.sandboxMode === 'READY'
          ? getReadyStageLabel(this.readyState.phase)
          : getOrdinaryStageLabel(this.state.phase);

    return {
      active: this.active,
      sandboxMode: this.sandboxMode,
      state: this.state,
      candidates: getTraditionalStepCandidates(this.state),
      canRetrieveEkyana: canRetrieveEkyanaHere(this.state),
      isChargingToss: this.isChargingToss,
      tossChargePower:
        this.sandboxMode === 'MATCH' &&
        this.matchState.stage === 'HOUSE_BUILDING' &&
        this.matchState.houseBuilding
          ? this.matchState.houseBuilding.throwPower
          : this.state.aimPower,
      legIntent: this.legIntent,
      clickStanceMode: this.clickStanceMode,
      stoneInFlight: Boolean(this.stoneFlight),
      hopInProgress: Boolean(this.hopAnim),
      readyState: this.readyState,
      readyPerception: getReadyPerceptionSnapshot(this.readyState),
      matchState: this.matchState,
      activeCallBanner: this.activeCallBanner ? { ...this.activeCallBanner } : null,
      stageLabel,
      activeTipId: this.resolveActiveTipId(),
      matchAiEnabled: this.matchAiEnabled,
      logs: [...this.logs],
    };
  }

  private pushLog(kind: SandboxLogEntry['kind'], text: string) {
    this.logs = [{ id: this.nextLogId++, kind, text }, ...this.logs].slice(0, 8);
  }

  private emitContinuousThrottled(minIntervalMs = 50) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.lastContinuousEmitMs >= minIntervalMs) {
      this.lastContinuousEmitMs = now;
      this.emitSnapshot();
    }
  }

  private emitSnapshot() {
    this.onSnapshot?.(this.getSnapshot());
  }
}

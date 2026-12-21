import type {
  CourtTopologySpec,
  Point2D,
  TraditionalHouseMarkingSpec,
} from '../architecture/courtTopology';
import type {
  AgreedChanceAllowance,
  PerceptionVisibilityMode,
  ReadyCompletionVariant,
} from '../architecture/rulesetRegistry';
import type { TraditionalPlayerSetup } from './types';

export type ReadyPhase =
  | 'READY_PREP_AIM'
  | 'READY_EYES_CLOSED_STEP'
  | 'READY_AWAITING_CALL'
  | 'READY_PEEK_OBSERVE'
  | 'READY_DISPUTE_VERIFY'
  | 'READY_EXIT_JUMP'
  | 'READY_ALTERNATIVE_EXIT'
  | 'READY_TURN_ENDED'
  | 'HOUSE_BUILDING_PENDING';

export type ReadyVerbalCall =
  | 'READY_QUERY'
  | 'YES_CONFIRM'
  | 'OFF_CALL'
  | 'OPEN'
  | 'MY_HOUSE'
  | 'BUNCH'
  | 'EKYANA_KYANGE';

export type ReadyOffReason =
  | 'PREP_THROW_SHORT'
  | 'PREP_THROW_LINE'
  | 'PREP_THROW_TOO_FAR'
  | 'BOUNDARY_LINE_CONTACT'
  | 'OUTSIDE_COURT_FOUL'
  | 'WRONG_CLASS_STEP'
  | 'ILLEGAL_HOUSE_ENTRY'
  | 'FORBIDDEN_KIIYAMBI_IN_READY'
  | 'SKIPPED_OPEN_CLASS'
  | 'ILLEGAL_OPEN_CLAIM'
  | 'ILLEGAL_MY_HOUSE_CLAIM'
  | 'MISSED_EKYANA_EXIT_JUMP'
  | 'BUNCH_HESITATION';

export interface ReadyOffRecord {
  reason: ReadyOffReason;
  verbalCue: 'OFF!' | 'BUNCH!';
  message: string;
  isGenuine: boolean;
  callerLabel: string;
  regionId: string | null;
  point: Point2D;
}

/**
 * Isolated provisional configuration for unresolved Traditional READY rules
 * (docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md Sections 5, 6, 9, 12, 13).
 * None of these provisional defaults are presented as official traditional measurements.
 */
export interface ReadyBlockerConfig {
  /** Section 5.5: Original (jump & land on Ekyana) is default; Alternative is siblings variant */
  completionVariant: ReadyCompletionVariant;
  /** Section 3 & 9: Agreed before match, max 3 */
  agreedChanceAllowance: AgreedChanceAllowance;
  /** Section 13 item 2: Pending owner clarification (attempts vs retries) */
  chanceAccountingMode: 'RETRIES_AFTER_INITIAL_PROVISIONAL' | 'TOTAL_ATTEMPTS_PROVISIONAL';
  /** Section 13 item 3: Optional max far-end prep throw distance beyond top line (null = unrestricted) */
  maxPrepThrowDistanceNorm: number | null;
  /** Section 13 item 3: Provisional handling for invalid prep throw */
  invalidPrepThrowMode: 'CONSUME_CHANCE_RETRY_PREP' | 'IMMEDIATE_TURN_END_BASELINE';
  /** Section 5.3 & 13 item 7: Digital hesitation limit in seconds (null = disabled; never an authentic rule) */
  bunchThresholdSec: number | null;
  /** Section 5.1 & 13 item 4: Precedence when player owns one half of a paired OPEN section */
  ownHouseInOpenPrecedence: 'MY_HOUSE_PRIORITY_PROVISIONAL' | 'OPEN_PRIORITY_PENDING_OWNER';
  /** Section 5.5 & 13 item 7: Visibility at instant of alternative exit */
  alternativeExitVisibility: 'EYES_CLOSED_UNTIL_EXIT_PROVISIONAL' | 'EYES_OPEN_ON_EXIT_PROVISIONAL';
  /** Provisional collision radius around Ekyana for Original blind landing jump */
  ekyanaLandingRadiusNorm: number;
}

export const DEFAULT_READY_BLOCKER_CONFIG: ReadyBlockerConfig = {
  completionVariant: 'original',
  agreedChanceAllowance: 3,
  chanceAccountingMode: 'RETRIES_AFTER_INITIAL_PROVISIONAL',
  maxPrepThrowDistanceNorm: null,
  invalidPrepThrowMode: 'CONSUME_CHANCE_RETRY_PREP',
  bunchThresholdSec: null,
  ownHouseInOpenPrecedence: 'MY_HOUSE_PRIORITY_PROVISIONAL',
  alternativeExitVisibility: 'EYES_CLOSED_UNTIL_EXIT_PROVISIONAL',
  ekyanaLandingRadiusNorm: 0.095,
};

export interface ReadyParticipantState extends TraditionalPlayerSetup {
  ownedHouseIds: string[];
  chancesRemaining: number;
  chancesConsumed: number;
  readyFoulsCommitted: number;
  falseOffDisputesSurvived: number;
  houseBuildingPending: boolean;
  /** Preserved once player completes ordinary progression and qualifies for READY */
  readyQualified: boolean;
  /** Set when READY turn ends so the player's next turn restarts READY from P1 */
  requiresReadyRestartNextTurn: boolean;
}

export interface ReadyLastStepEvaluation {
  point: Point2D;
  targetRegionId: string | null;
  landedRegionId: string | null;
  landedTierIndex: number | null;
  isOwnHouse: boolean;
  isOpenTier: boolean;
  openAvailability: 'NONE' | 'BOTH_FREE' | 'ONE_FREE_ONE_BLOCKED' | 'BOTH_BLOCKED';
  isLegal: boolean;
  genuineOffReason: ReadyOffReason | null;
  genuineOffMessage: string | null;
  /** Whether a legal peek privilege is available on this landing */
  eligiblePeekCall: 'OPEN' | 'MY_HOUSE' | null;
}

export interface TraditionalReadyState {
  scenarioId: ReadyScenarioId;
  topology: CourtTopologySpec;
  config: ReadyBlockerConfig;
  participants: ReadyParticipantState[];
  activeParticipantIndex: number;
  phase: ReadyPhase;
  visibilityMode: PerceptionVisibilityMode;
  houses: Record<string, TraditionalHouseMarkingSpec>;
  /** Ekyana placement outside far end after READY prep throw */
  stoneInHand: boolean;
  stoneX: number;
  stoneY: number;
  stoneZLift: number;
  /** Player position in normalized court space */
  playerX: number;
  playerY: number;
  /** Current validated tier index (-1 = START outside, 0..6 = tiers, 7 = FAR EXIT outside) */
  currentTierIndex: number;
  currentRegionId: string | null;
  /** Player-controlled aiming for prep throw or next blind step */
  aimAngleRad: number; // 0 = straight toward far end (-Y), negative = left (-X), positive = right (+X)
  stepDistanceNorm: number;
  prepThrowPower: number;
  prepThrowAngleOffset: number;
  /** Active landing pending READY? / YES! / OFF! / OPEN! / MY HOUSE! */
  pendingStep: ReadyLastStepEvaluation | null;
  /** Position before pending step for clean dispute context */
  preStepTierIndex: number;
  preStepRegionId: string | null;
  /** Active dispute awaiting verification / eye-close resume */
  activeDispute: ReadyOffRecord | null;
  /** Active hesitation timer (seconds) toward configurable BUNCH threshold */
  hesitationTimerSec: number;
  /** True after final tier/OPEN cleared and player is ready to exit court */
  readyForFinalExit: boolean;
  /** Memory of last observed position timestamp when peeking */
  lastPeekKind: 'OPEN' | 'MY_HOUSE' | 'DISPUTE_VERIFY' | null;
  lastVerbalCue: { call: ReadyVerbalCall; text: string; timestampMs: number } | null;
  lastOffRecord: ReadyOffRecord | null;
  /** Trail of validated tiers reached on this READY attempt (internal engine state) */
  validatedTierHistory: number[];
  statusMessage: string;
}

export interface ReadyPerceptionSnapshot {
  visibilityMode: PerceptionVisibilityMode;
  areEyesClosed: boolean;
  /** True ONLY when player is allowed to visually inspect the court layout & markers */
  canSeeCourtGeometry: boolean;
  canSeeHouseMarkings: boolean;
  canSeeEkyanaPosition: boolean;
  canSeeOwnFootprintMarker: boolean;
  /** Strictly null while eyes are closed so UI never leaks hidden spatial info */
  visiblePlayerPosition: Point2D | null;
  visibleStonePosition: Point2D | null;
  visibleHouses: Record<string, TraditionalHouseMarkingSpec> | null;
  /** Accessible non-visual audio/tactile description */
  blindSenseCue: string;
}

export interface ReadyActionOutcome {
  state: TraditionalReadyState;
  legal: boolean;
  offRecord: ReadyOffRecord | null;
  verbalCall?: ReadyVerbalCall;
  audioCue?: 'STEP' | 'READY_QUERY' | 'YES_CHIME' | 'PEEK_OPEN' | 'EYES_CLOSE' | 'OFF_FOUL' | 'BUNCH_HORN' | 'STONE_HIT' | 'STONE_THROW' | 'COMPLETE';
  message: string;
}

export type ReadyScenarioId =
  | 'ready_clean_court'
  | 'ready_partially_conquered'
  | 'ready_consecutive_opponents'
  | 'ready_restricted_open'
  | 'ready_own_house_rest'
  | 'ready_dispute_demo'
  | 'ready_bunch_demo'
  | 'ready_chance_exhaustion'
  | 'ready_original_exit'
  | 'ready_alternative_exit';

export interface ReadyScenarioSetup {
  scenarioId: ReadyScenarioId;
  players: TraditionalPlayerSetup[];
  preconfiguredHouses?: Record<string, TraditionalHouseMarkingSpec>;
  config?: Partial<ReadyBlockerConfig>;
  /** Direct starting phase so devs do not replay ordinary progression every time */
  initialPhase?: ReadyPhase;
  initialTierIndex?: number;
  initialRegionId?: string | null;
  initialPlayerPos?: Point2D;
  initialStonePos?: Point2D;
  initialChancesRemaining?: number;
  initialReadyForFinalExit?: boolean;
  initialVisibilityMode?: PerceptionVisibilityMode;
}

export interface ReadyScenarioSpec {
  id: ReadyScenarioId;
  title: string;
  subtitle: string;
  focusPoints: string[];
  setup: ReadyScenarioSetup;
}

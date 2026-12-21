import type {
  ChalkSymbolId,
  CourtTopologySpec,
  KiiyambiZoneSpec,
  Point2D,
  TraditionalHouseMarkingSpec,
} from '../architecture/courtTopology';
export type { Point2D };
import type {
  ActiveKiiyambiGrant,
  AgreedChanceAllowance,
  KiiyambiGrantDuration,
} from '../architecture/rulesetRegistry';
import type { StencilId, StoneId } from '../types';

export type SupportingFoot = 'LEFT' | 'RIGHT';
export type HopStance = 'ONE_FOOT' | 'TWO_FEET_OPEN' | 'HOUSE_REST' | 'KIIYAMBI_ONE_FOOT' | 'TURN_EXIT';

export type TraditionalTurnPhase =
  | 'TOSS_AIM'
  | 'STONE_FLIGHT'
  | 'HOP_OUT'
  | 'FAR_TURNAROUND'
  | 'HOP_BACK'
  | 'PICKUP_READY'
  | 'TURN_OFF'
  | 'READY_PENDING';

export type TraditionalOffReason =
  | 'INVALID_THROW_OUTSIDE'
  | 'INVALID_THROW_LINE'
  | 'INVALID_THROW_WRONG_CLASS'
  | 'INVALID_THROW_CONQUERED_HOUSE'
  | 'BOUNDARY_LINE_CONTACT'
  | 'OUTSIDE_COURT_FOUL'
  | 'WRONG_TARGET_CLASS_STEP'
  | 'STEPPED_ON_STONE_CLASS'
  | 'FORGOT_EKYANA_ON_EXIT'
  | 'ILLEGAL_HOUSE_ENTRY'
  | 'UNAUTHORIZED_LEG_SWITCH'
  | 'ILLEGAL_TWO_FOOT_LANDING'
  | 'ILLEGAL_OPEN_POSTURE'
  | 'MISSING_OPEN_CALL'
  | 'UNGRANTED_KIIYAMBI_STEP'
  | 'BALANCE_FALL_OFF';

export type TraditionalVerbalFeedbackId =
  | 'EKYANA_KYANGE'
  | 'CHANGE_LEG'
  | 'OPEN'
  | 'MY_HOUSE'
  | 'KIIYAMBI'
  | 'OFF'
  | 'READY_PENDING';

export interface TraditionalOffEvent {
  reason: TraditionalOffReason;
  participantId: string;
  participantName: string;
  /** Localized / descriptive label ready for Phase 09F Luganda/English voice & banners */
  verbalCue: 'OFF!';
  message: string;
  regionId?: string | null;
  point?: Point2D;
}

/**
 * Explicitly isolated unresolved cultural rule toggles (Section 13 / Blocker B4).
 * Never silently hardcoded into unchangeable core rules.
 */
export interface TraditionalBlockerConfig {
  restrictedOpenPosture: 'SINGLE_FOOT_ONLY_PROVISIONAL' | 'TWO_FEET_PENDING_OWNER';
  ordinaryOpenCallRequirement: 'OPTIONAL_VERBAL_CONFIRMED' | 'REQUIRED_PENDING_OWNER';
  wrongCallRule: 'IMMEDIATE_TURN_END_BASELINE';
}

export const DEFAULT_TRADITIONAL_BLOCKER_CONFIG: TraditionalBlockerConfig = {
  restrictedOpenPosture: 'SINGLE_FOOT_ONLY_PROVISIONAL',
  ordinaryOpenCallRequirement: 'OPTIONAL_VERBAL_CONFIRMED',
  wrongCallRule: 'IMMEDIATE_TURN_END_BASELINE',
};

export interface TraditionalPlayerSetup {
  participantId: string;
  displayName: string;
  initial: string;
  symbol: ChalkSymbolId;
  stencil: StencilId;
  color: string;
  accentColor: string;
  stoneId?: StoneId;
  withdrawn?: boolean;
}

export interface TraditionalParticipantRuntime extends TraditionalPlayerSetup {
  stoneId: StoneId;
  ownedHouseIds: string[];
  /** Persistent ordinary target across fouls and turn changes (subject to house ownership); never resets to P1 on OFF */
  currentTargetRegionId: string | null;
  /** Completed ordinary classes preserved across fouls and turn losses until ordinary progression finishes */
  completedTargetsThisTurn: string[];
  completedAllOrdinary: boolean;
  readyPending: boolean;
  supportingLeg: SupportingFoot;
  changeLegArmed: boolean;
  withdrawn: boolean;
  foulsCommitted: number;
  traversalsCompleted: number;
  chancesRemaining: number;
  chancesConsumed: number;
}

export interface TraditionalStoneState {
  location: 'IN_HAND' | 'IN_FLIGHT' | 'IN_CLASS';
  regionId: string | null;
  x: number;
  y: number;
  zLift: number;
  rot: number;
  retrievedThisTraversal: boolean;
}

export interface TraditionalStepCandidate {
  id: string;
  label: string;
  kind:
    | 'CLASS_SINGLE'
    | 'OPEN_SPLIT'
    | 'OWN_HOUSE_REST'
    | 'KIIYAMBI_SIDE'
    | 'PICKUP_EKYANA'
    | 'FAR_TURN'
    | 'EXIT_START';
  regionIds: string[];
  tierIndex: number;
  stance: HopStance;
  requiresConsecutiveLeapCount: number;
  landingPoint: Point2D;
  isLegal: boolean;
  kiiyambiZoneId?: string;
}

export interface TraditionalMatchSetup {
  scenarioId: TraditionalScenarioId;
  players: TraditionalPlayerSetup[];
  preconfiguredHouses?: Record<string, TraditionalHouseMarkingSpec>;
  /** Temporary ordinary-play Kiiyambi grants pre-seeded for scenario testing */
  temporaryKiiyambiGrants?: Array<{
    beneficiaryParticipantId: string;
    grant: ActiveKiiyambiGrant;
  }>;
  /** Optional starting target override for late-progression inspection scenarios */
  initialTargetOverrideByPlayer?: Record<string, string>;
  blockerConfig?: Partial<TraditionalBlockerConfig>;
  kiiyambiDuration?: KiiyambiGrantDuration;
  startingSupportingLeg?: SupportingFoot;
  agreedChanceAllowance?: AgreedChanceAllowance;
  initialChancesRemainingByPlayer?: Record<string, number>;
}

export interface TraditionalOrdinaryState {
  scenarioId: TraditionalScenarioId;
  topology: CourtTopologySpec;
  blockerConfig: TraditionalBlockerConfig;
  agreedChanceAllowance: AgreedChanceAllowance;
  participants: TraditionalParticipantRuntime[];
  activeParticipantIndex: number;
  turnNumber: number;
  phase: TraditionalTurnPhase;
  /** Occupied houses keyed by regionId ('P1'..'S2') */
  houses: Record<string, TraditionalHouseMarkingSpec>;
  /** Temporary Kiiyambi grants scoped to participants (deferred full UI negotiation to 09E/09F) */
  grantsByParticipant: Record<string, ActiveKiiyambiGrant[]>;
  /** Active semicircle zone geometry derived for current participant's valid grants */
  activeKiiyambiZones: KiiyambiZoneSpec[];
  stone: TraditionalStoneState;
  /** Player normalized court coordinates */
  playerX: number;
  playerY: number;
  /** Current tier index along route (-1 = START outside, 0..6 = tiers, 7 = FAR END outside) */
  currentTierIndex: number;
  currentRegionId: string | null;
  lastStance: HopStance;
  /** Balance meter in [-1, 1]; single-leg hops & multi-house leaps induce sway */
  balanceSway: number;
  isOpenCallAnnounced: boolean;
  lastVerbalCue: { id: TraditionalVerbalFeedbackId; text: string; timestampMs: number } | null;
  lastOffEvent: TraditionalOffEvent | null;
  /** Regions stepped on during current turn for trail clarity */
  visitedTierHistory: number[];
  /** Aiming parameters for Ekyana throwing skill */
  aimAngleOffset: number;
  aimPower: number;
  windX: number;
  statusMessage: string;
}

export type TraditionalScenarioId =
  | 'clean_court'
  | 'partially_conquered'
  | 'consecutive_opponent_houses'
  | 'own_house_and_kiiyambi'
  | 'late_ordinary_s1_s2';

export interface TraditionalScenarioSpec {
  id: TraditionalScenarioId;
  title: string;
  subtitle: string;
  focusPoints: string[];
  setup: TraditionalMatchSetup;
}

export interface TraditionalLandingIntent {
  /** Point in normalized court space (direct court click or chosen candidate anchor) */
  point: Point2D;
  /** Supporting leg used for single-foot actions */
  legUsed?: SupportingFoot;
  /** Posture chosen by the player */
  stance: HopStance;
  /** Optional explicit verbal OPEN call */
  calledOpen?: boolean;
  /** Optional target region ID hint for split OPEN or explicit Kiiyambi check */
  intendedRegionIds?: string[];
  kiiyambiZoneId?: string;
}

export interface TraditionalActionOutcome {
  state: TraditionalOrdinaryState;
  legal: boolean;
  offEvent: TraditionalOffEvent | null;
  message: string;
}

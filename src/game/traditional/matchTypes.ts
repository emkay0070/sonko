import type {
  CourtTopologySpec,
  Point2D,
  TraditionalHouseClaimVerdict,
  TraditionalHouseMarkingSpec,
} from '../architecture/courtTopology';
import type {
  AgreedChanceAllowance,
  KiiyambiGrantDuration,
  ReadyCompletionVariant,
} from '../architecture/rulesetRegistry';
import type {
  SupportingFoot,
  TraditionalBlockerConfig,
  TraditionalOrdinaryState,
  TraditionalPlayerSetup,
} from './types';
import type { ReadyBlockerConfig, TraditionalReadyState } from './readyTypes';

export type MatchStage = 'ORDINARY' | 'READY' | 'HOUSE_BUILDING' | 'MATCH_COMPLETE';

export type NextTurnStartStage = 'ORDINARY' | 'READY';

/**
 * Explicitly isolated provisional configuration for unresolved Traditional SONKO
 * house-building, chance-pool, and exhaustion rules (Sections 6, 8, 9, 12, 13).
 * None of these defaults are presented as settled universal traditional law.
 */
export interface MatchBlockerConfig {
  /** Ordinary class progression extra chances on OFF (default 0 = immediate turn end, resume same class next turn; optional 1–3) */
  ordinaryChanceAllowance: AgreedChanceAllowance;
  /** Section 3 & 9: READY & House-Building agreed chance allowance, max 3 */
  agreedChanceAllowance: AgreedChanceAllowance;
  /** Section 13 item 2: Pending owner decision (attempts vs retries) */
  chanceAccountingMode: 'RETRIES_AFTER_INITIAL_PROVISIONAL' | 'TOTAL_ATTEMPTS_PROVISIONAL';
  /** Section 13 item 2: Pending owner decision (shared vs independent pools) */
  chancePoolMode: 'INDEPENDENT_POOLS_PROVISIONAL' | 'SHARED_POOL_PROVISIONAL';
  /** Section 6 & TRC-01 Rule 3: exhausting house-building chances always resumes READY on next turn */
  houseExhaustionNextTurn: 'CONFIRMED_RETURN_TO_READY';
  /** Section 5.5: Original (default) vs Alternative siblings variant */
  readyCompletionVariant: ReadyCompletionVariant;
  /** Section 8: Default Kiiyambi duration offered on request */
  defaultKiiyambiDuration: KiiyambiGrantDuration;
  /** Section 8 & 13 item 5: Allow multiple independent Kiiyambi grants simultaneously */
  allowMultipleSimultaneousKiiyambi: boolean;
  /** Optional ordinary/READY sub-configs */
  ordinaryBlockers?: Partial<TraditionalBlockerConfig>;
  readyBlockers?: Partial<ReadyBlockerConfig>;
}

export const DEFAULT_MATCH_BLOCKER_CONFIG: MatchBlockerConfig = {
  ordinaryChanceAllowance: 0,
  agreedChanceAllowance: 3,
  chanceAccountingMode: 'RETRIES_AFTER_INITIAL_PROVISIONAL',
  chancePoolMode: 'INDEPENDENT_POOLS_PROVISIONAL',
  houseExhaustionNextTurn: 'CONFIRMED_RETURN_TO_READY',
  readyCompletionVariant: 'original',
  defaultKiiyambiDuration: 'traversal',
  allowMultipleSimultaneousKiiyambi: true,
};

export interface MatchParticipantRecord extends TraditionalPlayerSetup {
  withdrawn: boolean;
  ownedHouseIds: string[];
  nextTurnStartStage: NextTurnStartStage;
  /** TRC-01 Rule 1: per-player persistent ordinary target & completed classes across fouls/turns */
  ordinaryTargetRegionId: string | null;
  completedOrdinaryTargets: string[];
  completedAllOrdinary: boolean;
  /** TRC-01 Rule 2 & 3: persistent READY qualification across READY fouls, BUNCH, and failed house throws */
  readyQualified: boolean;
  supportingLeg: SupportingFoot;
  ordinaryChancesRemaining: number;
  readyChancesRemaining: number;
  sharedChancesRemaining: number;
  houseBuildingChancesRemaining: number;
  totalHousesClaimed: number;
  invalidBackwardThrows: number;
}

export interface HouseBuildingState {
  activeParticipantId: string;
  throwAngleOffset: number;
  throwPower: number;
  stoneInHand: boolean;
  lastThrowPoint: Point2D | null;
  lastVerdict: TraditionalHouseClaimVerdict | null;
  lastRegionId: string | null;
  chancesRemaining: number;
  statusMessage: string;
}

export interface KiiyambiRequestRecord {
  id: string;
  requesterParticipantId: string;
  ownerParticipantId: string;
  obstructingRegionId: string;
  side: 'left' | 'right';
  duration: KiiyambiGrantDuration;
  status: 'PENDING' | 'ACCEPTED' | 'REFUSED' | 'CANCELLED';
  reason?: string;
}

export interface MatchRankingEntry {
  participantId: string;
  displayName: string;
  initial: string;
  color: string;
  houseCount: number;
  ownedHouseIds: string[];
  eligible: boolean;
  withdrawn: boolean;
  rank: number | null;
  isWinner: boolean;
}

export type MatchCompletionReason =
  | 'LAST_PLAYER_STANDING'
  | 'ALL_NINE_CLAIMED_WINNER'
  | 'ALL_NINE_CLAIMED_DRAW';

export interface MatchCompletionResult {
  reason: MatchCompletionReason;
  winnerIds: string[];
  isDraw: boolean;
  totalHousesClaimed: number;
  rankings: MatchRankingEntry[];
  summaryMessage: string;
}

export interface TraditionalMatchState {
  scenarioId: TraditionalMatchScenarioId;
  topology: CourtTopologySpec;
  config: MatchBlockerConfig;
  participants: MatchParticipantRecord[];
  activeParticipantIndex: number;
  turnNumber: number;
  stage: MatchStage;
  /** Persistent individual house ownership shared across Ordinary, READY, and House Building */
  houses: Record<string, TraditionalHouseMarkingSpec>;
  /** Active sub-engine states kept synchronized with persistent houses & participants */
  ordinary: TraditionalOrdinaryState;
  ready: TraditionalReadyState | null;
  houseBuilding: HouseBuildingState | null;
  /** Complete voluntary Kiiyambi negotiation log & pending requests */
  kiiyambiRequests: KiiyambiRequestRecord[];
  nextKiiyambiRequestId: number;
  completion: MatchCompletionResult | null;
  statusMessage: string;
}

export interface MatchActionOutcome {
  state: TraditionalMatchState;
  legal: boolean;
  message: string;
  claimedRegionId?: string | null;
  turnRotated?: boolean;
  matchCompleted?: boolean;
}

export type TraditionalMatchScenarioId =
  | 'match_full_clean'
  | 'match_house_building_ready'
  | 'match_invalid_backward_throw'
  | 'match_house_chance_exhaustion'
  | 'match_multiple_houses'
  | 'match_kiiyambi_negotiation'
  | 'match_late_game'
  | 'match_withdrawal_protected'
  | 'match_last_player_standing'
  | 'match_draw_setup';

export interface TraditionalMatchScenarioSetup {
  scenarioId: TraditionalMatchScenarioId;
  players: TraditionalPlayerSetup[];
  preconfiguredHouses?: Record<string, TraditionalHouseMarkingSpec>;
  initialStage?: Exclude<MatchStage, 'MATCH_COMPLETE'>;
  initialActivePlayerId?: string;
  initialHouseChancesRemaining?: number;
  config?: Partial<MatchBlockerConfig>;
}

export interface TraditionalMatchScenarioSpec {
  id: TraditionalMatchScenarioId;
  title: string;
  subtitle: string;
  focusPoints: string[];
  setup: TraditionalMatchScenarioSetup;
}

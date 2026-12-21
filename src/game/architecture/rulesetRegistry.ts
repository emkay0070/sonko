import type { OnlineRoomState } from '../onlineClient';
import type { WorldPlaceId } from '../progression';
import type { PeriodPreset } from '../settings';
import type {
  ChallengeModifiers,
  CourtSize,
  CourtVenueId,
  Difficulty,
  PlayMode,
  WeatherMode,
} from '../types';
import {
  CourtTopologyId,
  GameplayDisciplineId,
  getCourtTopologySpec,
} from './courtTopology';

export type RulesetId =
  | 'digital_classic_10'
  | 'digital_quick_5'
  | 'traditional_sonko_v1'
  | 'kisenda_reserved'
  | 'competition_reserved';

export type RulesetStatus = 'ACTIVE' | 'PLANNED_FOUNDATION' | 'RESERVED_STUB';

/**
 * Layer 1: Decoupled Courtyard Environment Binding.
 * Any courtyard world may host any ruleset court topology cleanly.
 */
export interface CourtyardEnvironmentBinding {
  placeId: WorldPlaceId;
  venueId: CourtVenueId;
  period: PeriodPreset;
  weatherMode: WeatherMode;
}

/**
 * Layer 3a: Traditional SONKO configurable & pending-clarification options.
 * Unresolved options are explicitly typed so defaults are never silently hardcoded.
 */
export type ReadyCompletionVariant = 'original' | 'alternative';
export type AgreedChanceAllowance = 0 | 1 | 2 | 3;
export type KiiyambiGrantDuration = 'traversal' | 'turn';

export interface TraditionalMatchOptions {
  /** Section 5.5: Original (jump & land on Ekyana) is confirmed default; Alternative is siblings variant */
  readyCompletionVariant: ReadyCompletionVariant;
  /** Ordinary class progression extra chances on OFF (default 0 = immediate turn end, optional 1–3) */
  ordinaryChanceAllowance: AgreedChanceAllowance;
  /** Section 3 & 9: READY & House-Building agreed chance allowance, max 3 */
  agreedChanceAllowance: AgreedChanceAllowance;
  /** Section 8: One complete outward+return traversal or entire turn */
  kiiyambiDuration: KiiyambiGrantDuration;
  /** Section 13 item 2: Pending owner decision */
  chanceAccountingMode: 'UNRESOLVED_ATTEMPTS_VS_RETRIES';
  /** Section 13 item 2: Pending owner decision */
  chancePoolMode: 'UNRESOLVED_SHARED_VS_INDEPENDENT';
  /** Section 6 & 13 item 1 (TRC-01 Rule 3 confirmed): exhausting house-building chances returns to READY on next turn */
  houseExhaustionMode: 'CONFIRMED_RETURN_TO_READY';
  /** Section 2 & 13 item 6: Rectangular baseline vs future D-end variation */
  courtShapeVariant: 'rectangular_baseline' | 'rounded_d_end_provisional';
}

export const DEFAULT_TRADITIONAL_MATCH_OPTIONS: TraditionalMatchOptions = {
  readyCompletionVariant: 'original',
  ordinaryChanceAllowance: 0,
  agreedChanceAllowance: 3,
  kiiyambiDuration: 'traversal',
  chanceAccountingMode: 'UNRESOLVED_ATTEMPTS_VS_RETRIES',
  chancePoolMode: 'UNRESOLVED_SHARED_VS_INDEPENDENT',
  houseExhaustionMode: 'CONFIRMED_RETURN_TO_READY',
  courtShapeVariant: 'rectangular_baseline',
};

/**
 * Layer 3b: Ruleset Definition Registry Contract.
 */
export interface RulesetDefinition {
  id: RulesetId;
  discipline: GameplayDisciplineId;
  label: string;
  shortLabel: string;
  status: RulesetStatus;
  authoritativeDocPath: string;
  defaultTopologyId: CourtTopologyId;
  supportedTopologies: CourtTopologyId[];
  ownershipModel: 'TEAM_SHARED' | 'INDIVIDUAL_PLAYER';
  minPlayers: number;
  maxPlayers: number | null;
  turnContinuationRule:
    | 'CONTINUE_UNTIL_FOUL'
    | 'HOUSE_BUILD_ENDS_TURN_AND_FOUL_ENDS_TURN';
  legSwitchRule: 'AUTO_ALTERNATE' | 'EXPLICIT_CHANGE_LEG_CALL';
  readyMemoryPhaseSupported: boolean;
  kiiyambiSupported: boolean;
  withdrawalSupported: boolean;
  chanceModel: 'OPTIONAL_THREE_LIVES_MATCH_ELIMINATION' | 'AGREED_CHANCES_MAX_3';
  notes: string;
}

/**
 * Layer 4: Complete Match Configuration Envelope.
 */
export interface MatchConfigEnvelope {
  discipline: GameplayDisciplineId;
  rulesetId: RulesetId;
  topologyId: CourtTopologyId;
  environment: CourtyardEnvironmentBinding;
  playMode: PlayMode;
  /** Used when discipline === 'digital_sonko' */
  digitalConfig?: {
    courtSize: CourtSize;
    difficulty: Difficulty;
    modifiers: ChallengeModifiers;
  };
  /** Used when discipline === 'traditional_sonko' */
  traditionalOptions?: TraditionalMatchOptions;
}

/**
 * Layer 5: Decoupled Player & House Ownership State Contract.
 * Supports individual ownership (Traditional SONKO) AND team ownership (Digital 2v2).
 */
export type SupportingLegState = 'LEFT' | 'RIGHT' | 'BOTH';

export interface ActiveKiiyambiGrant {
  grantorParticipantId: string;
  obstructingRegionId: string;
  side: 'left' | 'right';
  duration: KiiyambiGrantDuration;
  remainingTraversals: number;
}

export interface HouseOwnershipEntry {
  regionId: string;
  ownerParticipantId: string;
  ownerTeamId: 0 | 1 | null;
  personalMarkingId: string;
  initial?: string;
  symbol?: import('./courtTopology').ChalkSymbolId;
  stencil?: 'basket_weave' | 'sunburst' | 'royal_drums' | 'crested_crown';
  isProtectedLoserHouse: boolean;
}

export interface MatchParticipantState {
  participantId: string;
  displayName: string;
  isBot: boolean;
  teamId: 0 | 1 | null;
  personalMarkingId: string;
  currentClassTargetId: string | null;
  completedClassIds: string[];
  ownedHouseIds: string[];
  supportingLeg: SupportingLegState;
  isInReadyPhase: boolean;
  isEyesClosed: boolean;
  agreedChancesRemaining: number;
  withdrawn: boolean;
  disqualifiedByWithdrawal: boolean;
  activeKiiyambiGrants: ActiveKiiyambiGrant[];
}

/**
 * Layer 6: Input, Movement & Traditional Verbal Call Commands.
 */
export type VerbalCallId =
  | 'CHANGE_LEG'
  | 'READY_QUERY'
  | 'YES_CONFIRM'
  | 'OFF_CALL'
  | 'OPEN'
  | 'MY_HOUSE'
  | 'BUNCH'
  | 'KIIYAMBI_REQUEST'
  | 'KIIYAMBI_GRANT'
  | 'KIIYAMBI_REFUSE'
  | 'WITHDRAW';

export type MovementActionCommand =
  | { kind: 'AIM_THROW'; angleOffset: number; power: number; isBackwardHouseThrow: boolean; isReadyPrepThrow: boolean }
  | { kind: 'HOP_OR_STEP'; targetRegionIds: string[]; stance: 'ONE_FOOT' | 'TWO_FEET' | 'HOUSE_REST' | 'STEP_AND_REST' | 'KIIYAMBI_OUTSIDE' }
  | { kind: 'BALANCE_LEAN'; axis: number }
  | { kind: 'RETRIEVE_EKYANA' }
  | { kind: 'VERBAL_CALL'; call: VerbalCallId; payload?: Record<string, unknown> };

/**
 * Layer 7: Animation & Perception Presentation State Contract.
 */
export type PerceptionVisibilityMode =
  | 'FULL_SIGHT'
  | 'EYES_CLOSED'
  | 'TEMPORARY_PEEK_OPEN'
  | 'TEMPORARY_PEEK_MY_HOUSE'
  | 'DISPUTE_VERIFY';

export interface PresentationCueSnapshot {
  visibilityMode: PerceptionVisibilityMode;
  activeVerbalCallout: VerbalCallId | null;
  activeLegPose: SupportingLegState;
  pendingDisputeBanner: string | null;
}

/**
 * Layer 8: Multiplayer Synchronization Envelope (extends OnlineRoomState non-destructively).
 */
export interface RulesetSyncEnvelope {
  protocolVersion: 1;
  rulesetId: RulesetId;
  topologyId: CourtTopologyId;
  baseRoomState: OnlineRoomState;
  pendingCommand?: MovementActionCommand;
  activeParticipants?: MatchParticipantState[];
  housesByRegion?: Record<string, HouseOwnershipEntry>;
}

/**
 * Ruleset Engine Interface to be implemented cleanly by Traditional SONKO (Phases 09C-09E)
 * and wrapped around existing Digital Sonko engine without rewriting it.
 */
export interface IGameplayRulesEngine<TState = unknown> {
  readonly rulesetId: RulesetId;
  initializeMatch(config: MatchConfigEnvelope): TState;
  dispatchCommand(state: TState, participantId: string, cmd: MovementActionCommand): TState;
  stepSimulation(state: TState, dtSec: number): TState;
  getPresentationCue(state: TState): PresentationCueSnapshot;
}

export const RULESET_REGISTRY: Record<RulesetId, RulesetDefinition> = {
  digital_classic_10: {
    id: 'digital_classic_10',
    discipline: 'digital_sonko',
    label: 'Digital / Competition Sonko — Classic 10',
    shortLabel: 'Digital 10-Sq',
    status: 'ACTIVE',
    authoritativeDocPath: 'docs/product/GAME_DESIGN.md',
    defaultTopologyId: 'digital_10',
    supportedTopologies: ['digital_10'],
    ownershipModel: 'TEAM_SHARED',
    minPlayers: 1,
    maxPlayers: 4,
    turnContinuationRule: 'CONTINUE_UNTIL_FOUL',
    legSwitchRule: 'AUTO_ALTERNATE',
    readyMemoryPhaseSupported: false,
    kiiyambiSupported: false,
    withdrawalSupported: false,
    chanceModel: 'OPTIONAL_THREE_LIVES_MATCH_ELIMINATION',
    notes: 'Existing active 10-square digital variant preserved intact for quick play and future competition layers.',
  },
  digital_quick_5: {
    id: 'digital_quick_5',
    discipline: 'digital_sonko',
    label: 'Digital / Competition Sonko — Quick 5',
    shortLabel: 'Digital 5-Sq',
    status: 'ACTIVE',
    authoritativeDocPath: 'docs/product/GAME_DESIGN.md',
    defaultTopologyId: 'digital_5',
    supportedTopologies: ['digital_5'],
    ownershipModel: 'TEAM_SHARED',
    minPlayers: 1,
    maxPlayers: 4,
    turnContinuationRule: 'CONTINUE_UNTIL_FOUL',
    legSwitchRule: 'AUTO_ALTERNATE',
    readyMemoryPhaseSupported: false,
    kiiyambiSupported: false,
    withdrawalSupported: false,
    chanceModel: 'OPTIONAL_THREE_LIVES_MATCH_ELIMINATION',
    notes: 'Existing active 5-square digital variant preserved intact.',
  },
  traditional_sonko_v1: {
    id: 'traditional_sonko_v1',
    discipline: 'traditional_sonko',
    label: 'Authentic Ugandan Traditional SONKO (9-Class X-Court)',
    shortLabel: 'Traditional SONKO',
    status: 'ACTIVE',
    authoritativeDocPath: 'docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md',
    defaultTopologyId: 'traditional_sonko_9',
    supportedTopologies: ['traditional_sonko_9', 'traditional_sonko_9_d_end'],
    ownershipModel: 'INDIVIDUAL_PLAYER',
    minPlayers: 2,
    maxPlayers: null,
    turnContinuationRule: 'HOUSE_BUILD_ENDS_TURN_AND_FOUL_ENDS_TURN',
    legSwitchRule: 'EXPLICIT_CHANGE_LEG_CALL',
    readyMemoryPhaseSupported: true,
    kiiyambiSupported: true,
    withdrawalSupported: true,
    chanceModel: 'AGREED_CHANCES_MAX_3',
    notes: 'Primary launchable authentic Ugandan Traditional SONKO experience (9-class X-Court) integrated into main game PLAY flow; online mode deferred.',
  },
  kisenda_reserved: {
    id: 'kisenda_reserved',
    discipline: 'kisenda',
    label: 'Traditional Kisenda (Reserved Discipline)',
    shortLabel: 'Kisenda',
    status: 'RESERVED_STUB',
    authoritativeDocPath: 'docs/planning/FEATURE_STATUS.md',
    defaultTopologyId: 'kisenda_reserved',
    supportedTopologies: ['kisenda_reserved'],
    ownershipModel: 'INDIVIDUAL_PLAYER',
    minPlayers: 2,
    maxPlayers: null,
    turnContinuationRule: 'HOUSE_BUILD_ENDS_TURN_AND_FOUL_ENDS_TURN',
    legSwitchRule: 'EXPLICIT_CHANGE_LEG_CALL',
    readyMemoryPhaseSupported: false,
    kiiyambiSupported: false,
    withdrawalSupported: false,
    chanceModel: 'AGREED_CHANCES_MAX_3',
    notes: 'Architectural slot reserved for future Kisenda specification.',
  },
  competition_reserved: {
    id: 'competition_reserved',
    discipline: 'competition_future',
    label: 'National & International Competition Format (Reserved)',
    shortLabel: 'Competition',
    status: 'RESERVED_STUB',
    authoritativeDocPath: 'docs/SONKO_TRADITIONAL_GAMEPLAY_IMPLEMENTATION_PLAN.md',
    defaultTopologyId: 'competition_reserved',
    supportedTopologies: ['competition_reserved', 'digital_10', 'traditional_sonko_9'],
    ownershipModel: 'INDIVIDUAL_PLAYER',
    minPlayers: 2,
    maxPlayers: null,
    turnContinuationRule: 'HOUSE_BUILD_ENDS_TURN_AND_FOUL_ENDS_TURN',
    legSwitchRule: 'EXPLICIT_CHANGE_LEG_CALL',
    readyMemoryPhaseSupported: true,
    kiiyambiSupported: false,
    withdrawalSupported: true,
    chanceModel: 'AGREED_CHANCES_MAX_3',
    notes: 'Reserved architectural slot; national/international rules are intentionally not hardcoded.',
  },
};

export function getRulesetDefinition(id: RulesetId): RulesetDefinition {
  return RULESET_REGISTRY[id];
}

export function isRulesetLaunchable(id: RulesetId): boolean {
  const def = RULESET_REGISTRY[id];
  const topo = getCourtTopologySpec(def.defaultTopologyId);
  return def.status === 'ACTIVE' && topo.status === 'ACTIVE';
}

export function listActiveRulesets(): RulesetDefinition[] {
  return Object.values(RULESET_REGISTRY).filter((def) => isRulesetLaunchable(def.id));
}

export function resolveDigitalRulesetId(courtSize: CourtSize): RulesetId {
  return courtSize === 5 ? 'digital_quick_5' : 'digital_classic_10';
}

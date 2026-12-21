import { TRADITIONAL_TEST_PLAYERS } from './scenarios';
import type { TraditionalHouseMarkingSpec } from '../architecture/courtTopology';
import type { TraditionalMatchScenarioId, TraditionalMatchScenarioSpec } from './matchTypes';

const [KATO, NAMUKASA, AUMA] = TRADITIONAL_TEST_PLAYERS;
const AUMA_ACTIVE = { ...AUMA, displayName: 'Auma', withdrawn: false };

function makeHouse(
  p: typeof KATO,
  isProtectedLoserHouse = false
): TraditionalHouseMarkingSpec {
  return {
    ownerId: p.participantId,
    ownerLabel: isProtectedLoserHouse ? `${p.displayName} (Withdrawn)` : p.displayName,
    initial: p.initial,
    symbol: p.symbol,
    stencil: p.stencil,
    color: p.color,
    accentColor: p.accentColor,
    isProtectedLoserHouse,
  };
}

export const TRADITIONAL_MATCH_SCENARIOS: Record<
  TraditionalMatchScenarioId,
  TraditionalMatchScenarioSpec
> = {
  match_full_clean: {
    id: 'match_full_clean',
    title: 'Full Match: Clean Start',
    subtitle: 'Complete 3-player traditional match from P1 through victory or draw',
    focusPoints: [
      'Ordinary -> READY -> House Building -> Turn Rotation -> Persistent Ownership',
      'All 9 classes (including central X triangles) are individually claimable',
    ],
    setup: {
      scenarioId: 'match_full_clean',
      players: [KATO, NAMUKASA, AUMA_ACTIVE],
      preconfiguredHouses: {},
      initialStage: 'ORDINARY',
    },
  },
  match_house_building_ready: {
    id: 'match_house_building_ready',
    title: 'House Building: Clean Throw',
    subtitle: 'Stand outside far end and throw Ekyana backwards over the shoulder',
    focusPoints: [
      'Aim angle & power decide landing class (P1–P7, S1–S2)',
      'Valid unclaimed landing claims house with personal marking & ends turn',
    ],
    setup: {
      scenarioId: 'match_house_building_ready',
      players: [KATO, NAMUKASA],
      preconfiguredHouses: {},
      initialStage: 'HOUSE_BUILDING',
    },
  },
  match_invalid_backward_throw: {
    id: 'match_invalid_backward_throw',
    title: 'House Building: Foul & READY Restart',
    subtitle: 'P1, P3 & P7 owned — test line, outside, and already-owned backward throws',
    focusPoints: [
      'Landing on an owned house (even your own) or line consumes a chance',
      'With chances remaining, immediately restarts READY from P1 before retrying house building',
    ],
    setup: {
      scenarioId: 'match_invalid_backward_throw',
      players: [KATO, NAMUKASA],
      preconfiguredHouses: {
        P1: makeHouse(KATO),
        P3: makeHouse(NAMUKASA),
        P7: makeHouse(KATO),
      },
      initialStage: 'HOUSE_BUILDING',
    },
  },
  match_house_chance_exhaustion: {
    id: 'match_house_chance_exhaustion',
    title: 'House Building: Chance Exhaustion',
    subtitle: '1 chance left — test READY preservation & next-turn READY restart on exhaustion',
    focusPoints: [
      'Miss final backward throw to exhaust chances and rotate turn',
      'READY qualification persists — returning player resumes READY from P1',
    ],
    setup: {
      scenarioId: 'match_house_chance_exhaustion',
      players: [KATO, NAMUKASA],
      preconfiguredHouses: { P1: makeHouse(NAMUKASA) },
      initialStage: 'HOUSE_BUILDING',
      initialHouseChancesRemaining: 1,
      config: { agreedChanceAllowance: 1 },
    },
  },
  match_multiple_houses: {
    id: 'match_multiple_houses',
    title: 'Ownership: Multiple Houses',
    subtitle: 'Mixed Kato/Namukasa houses dynamically reshape targets and route',
    focusPoints: [
      'Conquered classes are skipped as Ekyana targets regardless of owner',
      'Own houses allow 2-foot rest; rival houses stay strictly forbidden',
    ],
    setup: {
      scenarioId: 'match_multiple_houses',
      players: [KATO, NAMUKASA],
      preconfiguredHouses: {
        P1: makeHouse(NAMUKASA),
        P2: makeHouse(KATO),
        P4: makeHouse(NAMUKASA),
        P6: makeHouse(KATO),
      },
      initialStage: 'ORDINARY',
    },
  },
  match_kiiyambi_negotiation: {
    id: 'match_kiiyambi_negotiation',
    title: 'Kiiyambi: Request, Grant & Refuse',
    subtitle: 'Request exterior semicircular foot assistance beside Namukasa & Auma houses',
    focusPoints: [
      'Owner accepts or refuses; supports traversal vs full-turn durations',
      'Multiple independent grants allowed; strictly forbidden in READY',
    ],
    setup: {
      scenarioId: 'match_kiiyambi_negotiation',
      players: [KATO, NAMUKASA, AUMA_ACTIVE],
      preconfiguredHouses: {
        P2: makeHouse(NAMUKASA),
        P4: makeHouse(AUMA_ACTIVE),
      },
      initialStage: 'ORDINARY',
    },
  },
  match_late_game: {
    id: 'match_late_game',
    title: 'Late Game: 7/9 Claimed',
    subtitle: 'Only S1 and S2 remain unclaimed across a heavily conquered court',
    focusPoints: [
      'Difficult traversal never auto-awards or removes houses',
      'Players must keep competing until all 9 are built or someone withdraws',
    ],
    setup: {
      scenarioId: 'match_late_game',
      players: [KATO, NAMUKASA],
      preconfiguredHouses: {
        P1: makeHouse(KATO),
        P2: makeHouse(NAMUKASA),
        P3: makeHouse(KATO),
        P4: makeHouse(NAMUKASA),
        P5: makeHouse(KATO),
        P6: makeHouse(NAMUKASA),
        P7: makeHouse(KATO),
      },
      initialStage: 'ORDINARY',
    },
  },
  match_withdrawal_protected: {
    id: 'match_withdrawal_protected',
    title: 'Withdrawal & Protected Houses',
    subtitle: '3-player match — withdraw Auma (with 4 houses) to inspect loser protection',
    focusPoints: [
      'Withdrawn player leaves permanently, cannot grant Kiiyambi, and cannot win',
      'Their houses stay protected and forbidden to all remaining players',
    ],
    setup: {
      scenarioId: 'match_withdrawal_protected',
      players: [KATO, NAMUKASA, AUMA_ACTIVE],
      preconfiguredHouses: {
        P1: makeHouse(AUMA_ACTIVE),
        P2: makeHouse(AUMA_ACTIVE),
        P3: makeHouse(AUMA_ACTIVE),
        P4: makeHouse(AUMA_ACTIVE),
        P5: makeHouse(KATO),
        P6: makeHouse(NAMUKASA),
      },
      initialStage: 'ORDINARY',
    },
  },
  match_last_player_standing: {
    id: 'match_last_player_standing',
    title: 'Victory: Last Player Standing',
    subtitle: '2 eligible players — withdrawing Namukasa awards Kato instant win',
    focusPoints: [
      'Remaining eligible player wins immediately even with fewer houses',
      'Unclaimed classes do not prevent last-player-standing victory',
    ],
    setup: {
      scenarioId: 'match_last_player_standing',
      players: [KATO, NAMUKASA],
      preconfiguredHouses: {
        P1: makeHouse(NAMUKASA),
        P2: makeHouse(NAMUKASA),
        P3: makeHouse(NAMUKASA),
        P4: makeHouse(KATO),
      },
      initialStage: 'ORDINARY',
    },
  },
  match_draw_setup: {
    id: 'match_draw_setup',
    title: 'Ranking: 9th House Win / Draw',
    subtitle: '8/9 claimed; withdrawn Auma holds 4 houses — claim S2 to finalize ranking',
    focusPoints: [
      'Withdrawn Auma (4 houses) cannot win even with the most houses',
      'Kato claiming S2 gives Kato 3 vs Namukasa 2 -> Kato wins',
      'Namukasa claiming S2 gives 3 vs 2 -> Namukasa wins; equal eligible totals draw',
    ],
    setup: {
      scenarioId: 'match_draw_setup',
      players: [KATO, NAMUKASA, { ...AUMA_ACTIVE, withdrawn: true }],
      preconfiguredHouses: {
        P1: makeHouse(AUMA_ACTIVE, true),
        P2: makeHouse(AUMA_ACTIVE, true),
        P3: makeHouse(AUMA_ACTIVE, true),
        P4: makeHouse(AUMA_ACTIVE, true),
        P5: makeHouse(KATO),
        P6: makeHouse(KATO),
        P7: makeHouse(NAMUKASA),
        S1: makeHouse(NAMUKASA),
      },
      initialStage: 'HOUSE_BUILDING',
    },
  },
};

export const TRADITIONAL_MATCH_SCENARIO_LIST: TraditionalMatchScenarioSpec[] = [
  TRADITIONAL_MATCH_SCENARIOS.match_full_clean,
  TRADITIONAL_MATCH_SCENARIOS.match_house_building_ready,
  TRADITIONAL_MATCH_SCENARIOS.match_invalid_backward_throw,
  TRADITIONAL_MATCH_SCENARIOS.match_house_chance_exhaustion,
  TRADITIONAL_MATCH_SCENARIOS.match_multiple_houses,
  TRADITIONAL_MATCH_SCENARIOS.match_kiiyambi_negotiation,
  TRADITIONAL_MATCH_SCENARIOS.match_late_game,
  TRADITIONAL_MATCH_SCENARIOS.match_withdrawal_protected,
  TRADITIONAL_MATCH_SCENARIOS.match_last_player_standing,
  TRADITIONAL_MATCH_SCENARIOS.match_draw_setup,
];

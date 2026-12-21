# SONKO UGANDA 3D — Authentic Ugandan Traditional SONKO Implementation Plan (Phases 09B–09G)

**Phase:** 09A Planning & Architecture Deliverable  
**Status:** Architecture Foundation Complete (`src/game/architecture/*`); Traditional Gameplay Inactive Pending Phase 09B Authorization & Owner Clarifications  
**Authoritative Gameplay Specification:** [`docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md`](./SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md) *(preserved verbatim; never modified or superseded)*  
**Preserved Sibling Specification:** [`docs/product/GAME_DESIGN.md`](./product/GAME_DESIGN.md) *(Digital 5- & 10-Square Variant)*

---

## 1. Executive Summary & Preservation Mandate

SONKO UGANDA 3D supports multiple courtyard gameplay disciplines without destructive replacement:

1. **Digital / Competition Variant (Active, Preserved):** The existing 5-square and 10-square rectangular courts (`src/game/courtLayout.ts`, `src/scene3d/sonko3DGameEngine.ts`, `src/scene3d/sonkoCourt3D.ts`, `server.ts`) remain intact for arcade play, existing Solo/VS Bot/2P/2v2/Online 1v1 modes, and future competition formats.
2. **Authentic Ugandan Traditional SONKO (Target of Phases 09B–09G):** A distinct, skill-based nine-class `X`-court discipline (`P1`–`P7`, `S1`–`S2`) featuring `Ekyana` throwing & retrieval, single-leg hopping with explicit `CHANGE LEG!` calls, `OPEN` sections, blindfolded/eyes-closed `READY` spatial-memory traversal with `READY?`/`YES!`/`OFF!` adjudication, `MY HOUSE`, `BUNCH`, backward house-building throws, `Kiiyambi`/`Kiiya` off-court voluntary assistance, voluntary withdrawal with protected loser houses, and agreed chance allowances (`<= 3`).
3. **Reserved Disciplines:** Architectural slots are established cleanly for **Traditional Kisenda** (`kisenda_reserved`) and **National / International Competition Formats** (`competition_reserved`) without hardcoding unspecified competition rules.

Traditional SONKO matches remain **non-launchable** (`status: 'PLANNED_FOUNDATION'`) during Phase 09A. No paid advantage or generic hopscotch substitution will be introduced.

---

## 2. Documentation & Codebase Audit Findings

### 2.1 Documentation Discrepancies Identified (Preserved Without Silent Overwrite)
Several pre-Phase-09 documents and UI strings refer to the existing 10-square digital variant as "traditional Ugandan Sonko":
- [`docs/product/GAME_DESIGN.md`](./product/GAME_DESIGN.md) & [`docs/product/GAME_MODES.md`](./product/GAME_MODES.md): Document the 5-square and 10-square digital court rules (`EWAAKA` arch turnaround, mid-court blind claim toss, continue-until-foul progression).
- [`src/game/matchLabels.ts`](../src/game/matchLabels.ts): `DIFFICULTY_LABELS.NORMAL.shortDesc` reads `"Balanced traditional Ugandan Sonko court rules"`.
- [`src/pages/HowToPlayPage.tsx`](../src/pages/HowToPlayPage.tsx): Describes `"traditional Ugandan courtyard hopscotch"` with 5-square / 10-square grids, continue-until-foul turns, and Home arch turnaround.
- [`docs/planning/DOCUMENTATION_AUDIT.md`](./planning/DOCUMENTATION_AUDIT.md): Tracks earlier audit conflicts prior to Traditional SONKO v1.0 formalization.

**Resolution Strategy:** Distinguish **"Digital / Arcade SONKO (5- & 10-Square)"** from **"Authentic Traditional SONKO (9-Class X-Court)"** across UI labels and docs when Traditional SONKO enters user-facing play in later phases, keeping both rulesets intact and leaving `SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md` untouched.

---

### 2.2 Reusable Existing Systems
| Existing Module(s) | Reusable Capability | Extension Required for Traditional SONKO |
|---|---|---|
| `src/scene3d/worldEnvironments.ts`, `ugandanCompoundScene.ts`, `worldMedia.ts` | 5 decoupled 3D Ugandan courtyards, daylight presets, weather particles, wind/puddle physics | Bind courtyard visually while swapping chalk court builder by `CourtTopologyId`. |
| `src/scene3d/glbCharacterController.ts`, `characterAnimations.ts`, `characters.ts` | Distinct `HOP_LEFT_FOOT`, `HOP_RIGHT_FOOT`, `HOP_TWO_FEET`, `STAND_TWO_FEET`, `WALK_STRIDE`, `BEND_PICKUP`, `THROW_FOLLOW`, `EMOTE_*`, lip-sync & custom GLB auto-rigging | Add two-foot `Step and Rest` pacing, eyes-closed / hands-shielded / peeking cue poses, off-court `Kiiyambi` lean, backward over-shoulder stance. |
| `src/game/voiceEngine.ts`, `dialogueLoader.ts`, `audio.ts` | Procedural marimba/amadinda feedback, Web Speech API + `.txt`/audio clip playback, spatial lip-sync envelope | Add Luganda/English traditional callouts (`Ekyana kyange!`, `CHANGE LEG!`, `READY?`, `YES!`, `OPEN!`, `MY HOUSE!`, `OFF!`, `BUNCH!`, `Kiiyambi!`). |
| `server.ts`, `src/game/onlineClient.ts` | WebSocket `/ws` room creation/quickmatch, reconnect by `clientId`, cosmetics sync, turn notifications | Extend payload with `RulesetSyncEnvelope` (`rulesetId`, `topologyId`, interactive dispute/Kiiyambi prompts); remove duplicate square builder in favor of shared `src/game/architecture/` geometry. |
| `src/game/progression.ts`, `avatarLoadoutService.ts`, `leaderboard.ts`, `achievements.ts` | Per-player profile, Cowries reward loop, outfits, river stones, and `StencilId` house markings | Ensure house markings are **purely cosmetic per individual owner** (zero pay-to-win stats/chances), and add a distinct protected loser house overlay. |

---

### 2.3 Conflicting Assumptions in the Existing Gameplay Engine
Inspected across `src/game/courtLayout.ts`, `src/game/types.ts`, `src/scene3d/sonko3DGameEngine.ts`, `src/scene3d/sonkoCourt3D.ts`, and `server.ts`:

1. **Court Shape & Hit-Testing (`courtLayout.ts`, `sonkoCourt3D.ts`, `server.ts`):**
   - *Conflict:* `CourtSquare` assumes axis-aligned rectangles (`x, y, w, h`) plus arched turnaround square `#10` (`isHome: true`). `server.ts` duplicates rectangular generation in `buildServerSquares()`.
   - *Traditional Requirement:* Nine claimable classes (`P1`–`P7`, `S1`–`S2`) where the middle box is split diagonally into **four triangles** (`P3`, `P4`, `P5`, `P6`) around intersection `X` (`X` is not a class/house), and there is **no `#10` Home arch**; exit lies beyond `S1`/`S2`.
   - *Foundation Added:* `CourtTopologySpec` with polygon vertices & segment distance checks (`isPointInPolygon`, `minDistanceToPolygonEdges`) in `src/game/architecture/courtTopology.ts`.

2. **Turn Continuation & Claim Timing (`sonko3DGameEngine.ts`):**
   - *Conflict:* Active player continues onto the next square indefinitely until fouling; backward claim throws happen mid-court (after Square 5 or 3 when owning 0 houses) or end-of-cycle in Solo.
   - *Traditional Requirement:* Clear **all unclaimed targets `P1`..`S2`** in sequence -> `READY` preparation throw beyond far end -> complete eyes-closed `READY` -> throw backwards to build **one house** -> **successful claim ends the turn** -> next turn restarts progression from `P1` (skipping conquered targets).

3. **Supporting Leg Constraint & Switching (`sonko3DGameEngine.ts`):**
   - *Conflict:* Line-by-line hop logic alternates legs automatically (`stepCountTotal % 2 === 0 ? 'LEFT_FOOT' : 'RIGHT_FOOT'`).
   - *Traditional Requirement:* Must maintain **one supporting leg** throughout ordinary single-foot hopping unless explicitly announcing **`CHANGE LEG!`** before switching (`OFF` foul if unannounced).

4. **Precomputed Auto-Rail vs. Constrained Movement (`buildHopSequence`):**
   - *Conflict:* `buildHopSequence` deletes blocked rows (`valid.length === 0`) and hops seamlessly across any gap without checking jump span or manual landing choice.
   - *Traditional Requirement:* Skipping own stone, resting on own houses (2 feet), jumping over rival/withdrawn houses (including difficult consecutive houses), and distinct ordinary vs `READY` `OPEN` behaviors must be faithfully modeled.

5. **Team Ownership vs. Individual Ownership (`types.ts`, `sonko3DGameEngine.ts`):**
   - *Conflict:* `PlayerState` ties progression (`teamTargets`) and house ownership (`houses: Record<number, 0 | 1>`) to **2 teams (`teamId: 0 | 1`)** across 1–4 players (`TEAM_2V2` shares houses and `targetSquare`).
   - *Traditional Requirement:* Every player (`N >= 2`) progresses individually, owns individual houses with personal markings, can grant/refuse `Kiiyambi` individually, and can withdraw individually while their houses remain permanently protected (`loser marking`).

6. **Life/Retry Semantics (`difficulty.ts`, `sonko3DGameEngine.ts`):**
   - *Conflict:* `three_lives` modifier eliminates a team from the **entire match** on 3 fouls.
   - *Traditional Requirement:* Pre-match agreed chance allowance (**max 3**, not automatically 3) governs retries in `READY` and invalid backward house throws; ordinary fouls simply end the turn without losing match eligibility.

7. **Missing Mechanics:**
   - Entire `READY` eyes-closed spatial memory challenge (`READY?` / `YES!` / `OFF!` social adjudication, dispute verification, `OPEN!`, `MY HOUSE!`, `BUNCH`, Original blind landing vs Alternative exit retrieval).
   - Entire `Kiiyambi` / `Kiiya` request/grant/refusal negotiation & off-court semicircular 1-foot zone.
   - Voluntary withdrawal, disqualification override (winner cannot be withdrawn player even with more houses), and protected loser house state.

---

## 3. Multi-Discipline 8-Layer Architecture (Established in Phase 09A)

Implemented non-destructively in [`src/game/architecture/`](../src/game/architecture/index.ts):

1. **Courtyard Environment Layer (`CourtyardEnvironmentBinding`):** Visual stage, daylight, weather, audio ambiance (`placeId`, `venueId`, `period`, `weatherMode`).
2. **Court Geometry & Topology Layer (`courtTopology.ts`):** Polygon & line-segment definitions (`digital_5`, `digital_10`, `traditional_sonko_9`, `kisenda_reserved`, `competition_reserved`), triangle/rect hit evaluation, diagonal `X` edges, and `Kiiyambi`/exit anchors.
3. **Gameplay Ruleset Layer (`rulesetRegistry.ts`):** Declarative `RulesetDefinition` distinguishing `ACTIVE` rulesets (`digital_classic_10`, `digital_quick_5`) from `PLANNED_FOUNDATION` (`traditional_sonko_v1`) and `RESERVED_STUB` (`kisenda_reserved`, `competition_reserved`), enforcing `isRulesetLaunchable()`.
4. **Match Configuration Layer (`MatchConfigEnvelope`):** Combines ruleset, topology, courtyard, play mode, and ruleset-specific settings (`TraditionalMatchOptions` separating confirmed options like Original/Alternative `READY` from explicitly unresolved clarification flags).
5. **Player & House State Layer (`MatchParticipantState`, `HouseOwnershipEntry`):** Individual progression, individual markings, `withdrawn`/`disqualifiedByWithdrawal`, `isProtectedLoserHouse`, `supportingLeg`, `agreedChancesRemaining`, and active `Kiiyambi` grants.
6. **Input, Verbal Call & Movement Layer (`MovementActionCommand`, `VerbalCallId`):** Standardized commands covering throws, hops/steps, balance, retrieval, and explicit traditional calls (`CHANGE_LEG`, `READY_QUERY`, `YES_CONFIRM`, `OFF_CALL`, `OPEN`, `MY_HOUSE`, `BUNCH`, `KIIYAMBI_*`, `WITHDRAW`).
7. **Animation & Perception Layer (`PresentationCueSnapshot`, `PerceptionVisibilityMode`):** Clean camera/screen opacity abstraction (`FULL_SIGHT`, `EYES_CLOSED`, `TEMPORARY_PEEK_OPEN`, `TEMPORARY_PEEK_MY_HOUSE`, `DISPUTE_VERIFY`) driving character poses and voice cues.
8. **Multiplayer Synchronization Layer (`RulesetSyncEnvelope`):** Backward-compatible `/ws` room wrapper adding `rulesetId`, `topologyId`, commands, and participant/house maps without altering existing `ONLINE_1V1` protocol.

---

## 4. Rule-to-Implementation Traceability Matrix

Coverage of every clause in [`docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md`](./SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md):

| Rule ID | Authoritative Section & Clause | Target Architecture / Module(s) | Planned Phase | Reuse / Conflict Analysis | Resolution Status |
|---|---|---|---|---|---|
| **R01** | Sec. 1 — Identity, local calls, skill-based play, no generic hopscotch/paid advantages | `rulesetRegistry.ts`, `voiceEngine.ts`, `TraditionalHud` | 09A, 09F | Reuse voice/audio; ensure shop markings remain cosmetic only. | `CLEAR` |
| **R02** | Sec. 2 — Nine claimable classes (`P1`–`P7`, `S1`–`S2`), rectangles + central `X` 4 triangles (`P3`–`P6`), `X` not a class, no `#10` Home | `courtTopology.ts` (`traditional_sonko_9`), `sonkoCourt3D.ts` | 09A, 09B | Conflict: current code only supports AABB rects + `#10` Home. Triangle polygon math built in 09A. | `CLEAR` (topology) / `BLOCKED` (exact aspect ratio & D-end, see B6) |
| **R03** | Sec. 2 — Traversal route `P1→P2→P3→P4/P5 OPEN→P6→P7→S1/S2 OPEN→far end→return` | `courtTopology.ts` (`outboundTiers`), `TraditionalEngine` | 09A, 09C | Conflict: linear `row 0..maxRow` rect logic in `buildHopSequence`. | `CLEAR` |
| **R04** | Sec. 3 — `Ejjinja` / `Ekyana` (`Ekyana kyange`), distinguishable house markings | `sonkoCourt3D.ts`, `progression.ts` | 09B, 09F | Reuse existing stone meshes & stencil renderer; decouple from team `0/1` index. | `CLEAR` |
| **R05** | Sec. 3 & 9 — Pre-match turn order & chance allowance (`0..3`, NOT auto-3) | `MatchConfigEnvelope`, `MatchSetupUI` | 09A, 09E | Conflict: `three_lives` is whole-match elimination. Accounting/pool rules pending. | `BLOCKED` (see B2, B8) |
| **R06** | Sec. 4 — Ordinary start outside court, throw into first unclaimed target (`P1` initially), line/outside/conquered-house fouls | `TraditionalEngine`, `courtTopology.ts` | 09C | Reuse ballistic throw & line tolerance logic; replace `evaluateStoneLanding` with polygon check. | `CLEAR` |
| **R07** | Sec. 4 — Single-leg hopping outbound & return, skip `Ekyana` class (throughout entire traversal incl. after pickup per TRC-01 Rule 4) & rival/withdrawn houses, retrieve on return | `TraditionalEngine`, `glbCharacterController.ts` | 09C | Reuse pickup & hop poses; enforce consistent supporting leg, consecutive jump physics, and persistent `stone.regionId` blocking. | `CLEAR` |
| **R08** | Sec. 4 — Clear every remaining unclaimed target (`P1..S2`) before qualifying for `READY`; per TRC-01 Rule 1, `OFF` consumes 1 chance, preserves completed/current targets & houses, retries same target if chances remain or resumes same target next turn (subject to house ownership) | `TraditionalEngine` | 09C | Conflict: digital engine advances mid-court; Traditional preserves each player's exact ordinary target & completed list without resetting to `P1`. | `CLEAR` |
| **R09** | Sec. 4.1 — Explicit `CHANGE LEG!` call (`"changieee legee"`) required before switching supporting leg; else `OFF` | `VerbalCallId`, `TraditionalEngine`, `InputController` | 09C, 09F | Conflict: current engine auto-alternates legs silently. | `CLEAR` (input timing UX to finalize in 09F) |
| **R10** | Sec. 4.2 — Ordinary `OPEN` at `P4/P5` & `S1/S2`: split-leg both free; handle 1 occupied/owned/both blocked | `TraditionalEngine`, `sonkoCourt3D.ts` | 09C | Conflict: `buildHopSequence` merges double rows simplistically. Single-space posture needs decision. | `BLOCKED` (see B4) |
| **R11** | Sec. 5 — `READY` qualification: throw `Ekyana` beyond far end from start | `TraditionalEngine` | 09D | New mechanic; valid far landing zone bounds & fail rule need clarification. | `BLOCKED` (see B3) |
| **R12** | Sec. 5 — `READY` eyes-closed spatial memory: blindfold/eyes-closed mask, 2-foot `Step and Rest` per ordinary class (not 1-foot hop), avoid lines & jump over rival/withdrawn houses | `PerceptionVisibilityMode`, `TraditionalEngine`, `SonkoHUD` | 09D, 09F | Completely new; requires spatial memory camera/UI veil so player relies on memory. | `CLEAR` |
| **R13** | Sec. 5 — `READY?` query -> `YES!` / `OFF!` social adjudication | `VerbalCallId`, `RulesetSyncEnvelope`, Bot/Observer Referee | 09D, 09F, 09G | Requires observer/AI/multiplayer adjudication UI & rule check overlay. | `CLEAR` |
| **R14** | Sec. 5.1 — `READY OPEN`: split feet (both free) or 2 feet in free side (one opponent-owned), call `OPEN!`, temporarily open eyes, close eyes to continue; skip if both blocked; own house usable | `TraditionalEngine`, `PerceptionVisibilityMode` | 09D | Own-house + `OPEN` precedence inside a pair needs owner confirmation. | `BLOCKED` (see B4) |
| **R15** | Sec. 5.2 — `MY HOUSE!`: land 2 feet on own house, call `MY HOUSE`, open eyes, rest/plan, close eyes to continue (non-purchasable privilege) | `TraditionalEngine`, `PerceptionVisibilityMode` | 09D | Completely new; reuse own-house detection. | `CLEAR` |
| **R16** | Sec. 5.3 — `BUNCH` / `BUNCHED`: excessive hesitation ends turn immediately without losing retry chance; per TRC-01 Rule 2, `READY` qualification & houses persist and next turn restarts `READY` from `P1` | `TraditionalEngine` timer | 09D | Threshold duration & local vs online invocation need owner decision; restart stage confirmed (`READY`). | `CLEAR` (next-turn rule) / `BLOCKED` (threshold, see B7) |
| **R17** | Sec. 5.4 — `OFF` verification & disputed calls: open eyes to check; valid `OFF` costs chance, preserves `READY` qualification & houses, and restarts `READY` at `P1` (or yields turn and resumes `READY` from `P1` next turn per TRC-01 Rule 2); false `OFF` resumes same spot with no chance lost | `TraditionalEngine`, `RulesetSyncEnvelope` | 09D, 09G | Completely new dispute resolution state; `READY` qualification persists across turns. | `CLEAR` |
| **R18** | Sec. 5.5 — `READY` completion **Original (default)**: see `Ekyana` during last visibility window, close eyes, jump out & land contacting `Ekyana` (miss = `READY` `OFF`, preserving `READY` qualification) | `TraditionalEngine`, `MatchConfigEnvelope` | 09D | Original vs Alternative modeled cleanly in `TraditionalMatchOptions`. | `CLEAR` |
| **R19** | Sec. 5.5 — `READY` completion **Alternative**: exit after last `OPEN` and walk to retrieve `Ekyana` without blind landing | `TraditionalEngine`, `MatchConfigEnvelope` | 09D | Exact visibility at alternative exit instant pending confirmation. | `BLOCKED` (see B7) |
| **R20** | Sec. 6 — House building: stand at far end, throw `Ekyana` backwards over shoulder into any unclaimed class -> builds personal house -> **ends turn** | `TraditionalEngine`, `sonkoCourt3D.ts` | 09E | Reuse over-shoulder camera/pose (`CLAIM_AIM`) but enforce **turn end on claim** & no `#10` exclusion. | `CLEAR` |
| **R21** | Sec. 6 — Invalid backward throw (line/outside/any existing house incl. own) = `OFF`, consume chance, preserve `READY` qualification & houses, reset `READY` traversal, and immediately restart `READY` from `P1` while chances remain (TRC-01 Rule 3) | `TraditionalEngine` | 09E | No direct house-building rethrow without repeating `READY`. | `CLEAR` |
| **R22** | Sec. 6 & 9 — House-building chances exhausted -> end turn, preserve `READY` qualification & houses, restart `READY` from `P1` on next turn (never ordinary progression per TRC-01 Rule 3) | `TraditionalEngine` | 09E | Resolved by TRC-01 Rule 3 (`B1` closed). | `CLEAR` |
| **R23** | Sec. 7 — Personal markings per player, changing court, skip all conquered classes as targets forever, compete for even last remaining class (no auto-award) | `MatchParticipantState`, `HouseOwnershipEntry` | 09B, 09C, 09E | Conflict: digital shared teams; individual markings needed. | `CLEAR` |
| **R24** | Sec. 8 — `Kiiyambi` / `Kiiya`: request owner permission for obstructing house, grant/refuse, small off-court semicircular 1-foot landing outside beside house, duration (`traversal` or `turn`), forbidden in `READY` or by withdrawn owner | `CourtAnchorZone`, `ActiveKiiyambiGrant`, `TraditionalEngine`, `AI` | 09E, 09F, 09G | Completely new negotiation protocol & off-court zone rendering. Simultaneous grants & dimensions pending. | `BLOCKED` (see B5) |
| **R25** | Sec. 10 — Voluntary withdrawal (`WITHDRAW`): permanent for match, disqualifies withdrawer even if leading houses, locks all their houses with **loser's marking** (no stepping, no `Kiiyambi`) | `MatchParticipantState`, `HouseOwnershipEntry`, `sonkoCourt3D.ts` | 09B, 09E | Completely new surrender & protected-house system. Visual loser symbol undecided. | `CLEAR` (logic) / `PENDING` (loser emblem art) |
| **R26** | Sec. 10 — Victory & Ranking: last eligible player wins immediately; else all 9 houses built -> rank eligible players by house count (equal max = draw, no tiebreaker; withdrawn ranked lost regardless of count) | `TraditionalEngine`, `RoundSummaryModal` | 09E, 09F | Conflict: digital game wins by target square / score + `winnerTeamId`. | `CLEAR` (online disconnect/all-withdraw pending, see B8) |
| **R27** | Sec. 11 & 12 — Vocabulary (`Ekyana`, `READY?`, `YES!`, `OPEN!`, `MY HOUSE!`, `OFF!`, `BUNCH`, `Kiiyambi`, `CHANGE LEG!`), configurable settings without breaking core rules | `rulesetRegistry.ts`, `voiceEngine.ts`, `QuickMatchModal` | 09F | Reuse subtitle/voice pipeline; separate settings UI cleanly. | `CLEAR` |

---

## 5. Genuine Implementation Blockers & Clarification Register (Requiring Owner Decisions)

In compliance with [`docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md`](./SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md) Section 13 ("Keep them open until the project owner approves a clarification"), the following items **must not be invented or silently hardcoded** prior to the respective implementation phases:

### From Section 13 of Authoritative Rules Document
1. **B1 — House-building failure & exhaustion (RESOLVED by TRC-01 Rule 3):** When a backward house-building throw fails, consume 1 chance, preserve `READY` qualification and built houses, and reset `READY` traversal — immediately restarting `READY` from `P1` if chances remain, or ending turn and restarting `READY` from `P1` next turn if exhausted (never ordinary progression).
2. **B2 — Chance accounting & pool structure (blocks Phase 09D–09E):**
   - Does an agreed allowance `N <= 3` count **total attempts** (e.g. `3` = 1 initial + 2 retries) or **retries after an initial attempt** (e.g. `3` = 1 initial + 3 retries)?
   - Are `READY` and house-building allowances **independent pools**, a **shared pool**, or reset on specific milestones?
3. **B3 — Maximum `READY` preparation throw distance & invalid throw handling (blocks Phase 09D):** How far past the far boundary is valid when throwing `Ekyana` to prepare `READY`, and what happens if that preparation throw lands inside the court, on a far line, or too far away?
4. **B4 — Ordinary restricted `OPEN` and `MY HOUSE` + `OPEN` pair precedence (blocks Phase 09C–09D):**
   - During ordinary play when one half of `P4/P5` or `S1/S2` is occupied by `Ekyana` or blocked by an opponent house, must the player hop on one foot or rest two feet, and is calling `OPEN!` required?
   - During `READY OPEN`, if one half of the pair is the player's **own house**, does `MY HOUSE!` take precedence, `OPEN!`, or both?
   - *(Resolved by TRC-01 Rule 1: Ordinary `OFF` preserves completed/current targets and never resets to `P1`.)*
5. **B5 — Multiple simultaneous `Kiiyambi` grants & off-court semicircle dimensions (blocks Phase 09B geometry & Phase 09E logic):** Can two or more house owners grant simultaneous `Kiiyambi` zones on opposite sides or consecutive tiers, and what is the normalized radius relative to a class width?
6. **B6 — Court dimensions, rounded/D-end geometry & line width tolerances (blocks Phase 09B chalk mesh):** Exact width-to-length aspect ratio of the rectangular 9-class court, triangle divider proportions inside the `X` box, and exact shape specification if the D-end variation is supported later.
7. **B7 — `BUNCH` hesitation timer & Alternative `READY` exit visibility (blocks Phase 09D):** What inactivity/hesitation threshold (seconds) triggers `BUNCH` in digital Solo/Bot vs Peer/Online matches, and in **Alternative** `READY`, does the player open eyes right after exiting `S1/S2` or only after reaching `Ekyana`?
8. **B8 — Player count, turn-order setup, online abandonment & simultaneous withdrawal (blocks Phase 09E–09G):** Maximum player count supported per courtyard (`2..4` matching existing 4 character rigs, or more?), turn-order selection method (challenge/dice/toss/order), and win/forfeit resolution if an online player disconnects or all players attempt simultaneous withdrawal.
9. **B9 — Cultural attribution, Luganda audio pronunciation & protected loser house visual symbol (blocks Phase 09B/09F content):** Exact graphic symbol stamped on a withdrawn player's protected houses ("loser's marking"), standardized spellings/voice recordings, and contributor credits.

### Codebase Integration Decisions Also Confirmed Needed Before Execution
10. **B10 — Digital simulation of "Eyes Closed" in Solo / Local Pass-and-Play / Online (`READY` UX, blocks Phase 09D):** Confirm whether eyes-closed spatial memory uses an opaque/warm dark blindfold overlay preserving only court directional sound + player memory (with brief reveal flashes during `OPEN!`, `MY HOUSE!`, and `OFF!` verification), plus optional accessibility/practice toggle only outside standard competitive play.
11. **B11 — Online multi-player expansion beyond 1v1 (blocks Phase 09G):** `server.ts` currently binds `players: [Player0 | null, Player1 | null]` (strictly 2 slots). Confirm whether Phase 09G launches Traditional SONKO online as 2-player first or expands `/ws` rooms to 2–4 players.

---

## 6. Phased Implementation Roadmap (Phases 09B–09G)

### Phase 09B — Traditional 9-Class X-Court Geometry, Chalk Rendering & Personal Markings
- **Dependencies:** Owner sign-off on **B6** (proportions/line tolerance), **B9** (loser house marking symbol), **B5** (Kiiyambi arc placement).
- **Scope:**
  - Finalize `traditional_sonko_9` geometry inside `src/game/architecture/courtTopology.ts` and share the exact module with `server.ts` (replacing/decoupling duplicate geometry assumptions).
  - Add polygon/triangle rendering path (`P1`–`P7`, central `X` triangles `P3`–`P6`, `S1`–`S2`) and off-court `Kiiyambi` semicircular indicator rendering in `src/scene3d/sonkoCourt3D.ts`, keeping existing 5- & 10-square court builders untouched.
  - Refactor house marking texture layering so markings bind per individual `participantId` (with protected loser marking overlay support) while keeping shop `StencilId` assets strictly cosmetic.
- **Preservation Gate:** Existing 5- & 10-square chalk courts visually and functionally identical across all 5 courtyards.

### Phase 09C — Ordinary Progression Engine (`P1`–`S2`), Single-Leg Rule & `CHANGE LEG!`
- **Dependencies:** Phase 09B; Owner clarification **B4** (ordinary restricted `OPEN` & wrong-call exception).
- **Scope:**
  - Build `TraditionalSonkoEngine` (`IGameplayRulesEngine`) implementing ordinary turns: `Ekyana` throw into sequential unclaimed target -> single-leg hopping avoiding stone & rival/withdrawn houses -> consecutive jump challenge -> own-house 2-foot rest -> ordinary `OPEN` -> turnaround & `Ekyana` pickup -> next unclaimed target until `S2` (skipping conquered targets).
  - Replace auto-leg alternation with persistent supporting leg (`LEFT` / `RIGHT`) plus explicit `CHANGE LEG!` input/call check (switching without calling triggers immediate `OFF` turn end).
- **Preservation Gate:** Existing `sonko3DGameEngine.ts` digital hop/scoop loop untouched.

### Phase 09D — `READY` Spatial Memory Mode, Verification, `OPEN!`, `MY HOUSE!` & `BUNCH`
- **Dependencies:** Phase 09C; Owner clarifications **B2**, **B3**, **B4**, **B7**, **B10**.
- **Scope:**
  - Implement `READY` qualification throw beyond far end.
  - Build `PerceptionVisibilityMode` veil (`EYES_CLOSED` spatial memory screen + audio/tactile edge cues) and temporary visibility windows (`READY OPEN`, `MY HOUSE!`, `OFF!` dispute check).
  - Implement `Step and Rest` two-foot stepping, `READY?` -> `YES!` / `OFF!` verification state machine, dispute resolution (valid `OFF` chance loss + restart at `P1` vs false `OFF` resume), `BUNCH` hesitation timer, and Original (jump & land on `Ekyana`) vs Alternative `READY` exits.

### Phase 09E — Backward House Building, `Kiiyambi`, Withdrawal & Victory/Draw Rules
- **Dependencies:** Phase 09D; Owner clarifications **B1**, **B2**, **B5**, **B8**.
- **Scope:**
  - Implement far-end backward over-shoulder throw (`CLAIM`), individual house claim ending turn cleanly, retry loop consuming agreed chances without repeating `READY`, and clarified exhaustion rule.
  - Implement `Kiiyambi` / `Kiiya` request/grant/refusal workflow, off-court 1-foot landing anchor, duration expiry (`traversal` vs `turn`), and enforcement that `Kiiyambi` cannot be used in `READY` or granted by withdrawn players.
  - Implement voluntary withdrawal (`WITHDRAW`), permanent disqualification of withdrawn player regardless of house lead, protected loser-house locking, and exact win/draw resolution (last remaining eligible player or all 9 houses claimed).

### Phase 09F — 3D Animations, Luganda/English Voice Calls, Tactile Input, AI & Lobby Config UI
- **Dependencies:** Phase 09C–09E; Owner clarification **B9**.
- **Scope:**
  - Extend `glbCharacterController.ts` & `characterAnimations.ts` for blind/eyes-closed stepping, `CHANGE LEG!` hop transition cue, `MY HOUSE` rest posture, `Kiiyambi` side-step, and over-shoulder throw.
  - Add Traditional callout bar / radial controls (`CHANGE LEG!`, `READY?`, `OPEN!`, `MY HOUSE!`, `YES!`/`OFF!`, `Kiiyambi!`, `Withdraw`) and `voiceEngine.ts` audio call packs.
  - Implement AI bot behavior modeling memory accuracy in `READY`, strategic `Kiiyambi` granting/refusal, and honest/contestable `READY?` adjudication.
  - Expose disciplined **Ruleset Selector** in Match Prep (`Digital Classic 10` / `Digital Quick 5` / `Traditional SONKO v1.0`) with **Original vs Alternative READY**, **Agreed Chances (0–3)**, and **Kiiyambi Duration** presets, preserving existing mode selectors.

### Phase 09G — Authoritative Online Multiplayer Sync (`/ws`), Telemetry-Free QA & Balance Pass
- **Dependencies:** Phase 09F; Owner clarification **B8**, **B11**.
- **Scope:**
  - Extend `server.ts` & `onlineClient.ts` with `RulesetSyncEnvelope`, server-authoritative polygon evaluation using shared `src/game/architecture/courtTopology.ts`, interactive observer `YES!`/`OFF!` & `Kiiyambi` RPC events, and disconnect/abandonment handling.
  - Integrate non-pay-to-win progression/Cowries/achievements cleanly alongside existing Digital Sonko rewards.
  - Comprehensive unit tests (polygon hits, triangle `X` boundaries, progression skipping, chance exhaustion, withdrawal ranking) & end-to-end playtesting across all 5 courtyards.

---

## 7. Phase Gate Criteria Before Launching Any Phase
1. All blockers tagged to that phase (`B1`–`B11`) have written owner approval logged in `OPEN_DECISIONS.md` or `SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md` addendum.
2. Zero breaking regressions on Digital 5-square & 10-square courts, all 5 3D courtyards, outfits/stones/stencils, existing progression/leaderboard, and online 1v1 rooms.
3. TypeScript (`npm run lint`), production bundle (`npm run build`), and unit geometry verification pass cleanly after every phase.

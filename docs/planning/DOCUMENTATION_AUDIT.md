# Sonko — Repository & Documentation Audit (Phase 1)

> **Audit Date:** 2026-11-27  
> **Scope:** Full repository inspection across `src/`, `server.ts`, `server/`, `public/`, `data/`, `docs/`, and root configuration files.  
> **Note on Version Control:** No `.git` directory exists in the workspace (`git status` unavailable). Pre-snapshot commit history and rationale are therefore not recoverable from git and are noted where founder clarification is needed.

---

## 1. Existing Documentation Inventory

Prior to this consolidation:
- **Root `README.md`:** Did not exist (added during this consolidation to index `/docs/`).
- **Pre-existing docs (at initial audit):** Only **1** file existed (`/docs/PHOTOREALISM_WORLD_REFERENCE.md`), now superseded and migrated into [`/docs/CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md`](../CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md).

### Evaluation of Art Direction Reference (`/docs/CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md`)
- **Status:** **AUTHORITATIVE (Replaced `PHOTOREALISM_WORLD_REFERENCE.md`)**
- **Findings:** Consolidates Ugandan aesthetic principles, camera framing, material discipline, and deliberate rejection of out-of-place Western/suburban props under **Cinematic Stylized Realism** across **Village Compound**, **Primary Schoolyard**, **Trading Centre**, **Entebbe Lakeside**, and **Ndere Festival**.
- **Scope:** Cross-referenced from `/docs/README.md` and `/docs/world/WORLD_DESIGN.md`.

---

## 2. Outdated / Inaccurate Public Copy vs. Code Reality

1. **`"Jinja Rain Garden"` vs. `Trading Centre` (`HomePage.tsx`, `AboutPage.tsx`, `index.html`, `server/adsenseCompliance.ts`):**
   - Public web copy and SEO metadata describe **"Jinja Rain Garden"** as one of the 5 3D settings and never mention **Trading Centre**.
   - In actual code (`src/game/progression.ts`, `src/scene3d/worldEnvironments.ts`, `src/components/QuickMatchModal.tsx`), **Trading Centre** (`trading_centre`) replaced the Jinja garden scene and maps onto `venueId: 'jinja_rain'`. Meanwhile `TourModal.tsx` and `OnlineLobbyModal.tsx` display `VENUE_SPECS.jinja_rain.name` (**"Trading Centre"**) while using key `'jinja_rain'` (`rain_garden` achievement icon/text still says *"Jinja Monsoon Master"* / *"Rain Runner"*).
2. **"Primary Schoolyard Arrival Animation" Claim (`AboutPage.tsx`, `server/adsenseCompliance.ts`):**
   - **PF-00 / PF-00R update:** Inert arrival code stubs and the hidden overlay were removed in PF-00, and the stale *"and arrival animation"* text in `server/adsenseCompliance.ts` was removed in PF-00R. (`src/pages/AboutPage.tsx` has no arrival animation text.)
3. **"Story · Uganda Courtyard Tour" Naming (`TourModal.tsx`):**
   - Labeled `"Story"` in UI even though there is zero narrative story mode—only a 4-stop regional venue stamp tracker.

---

## 3. Duplicate & Conflicting Technical Decisions

| # | Conflict Area | Side A | Side B |
| --- | --- | --- | --- |
| **C1** | **Hosting Topology** | `vercel.json` + static HTML prerendering + `sonko-ug.vercel.app` URLs (`robots.txt`, `sitemap.xml`, `routeMeta.ts`) imply static serverless hosting. | `server.ts` relies on stateful Node Express + `/ws` WebSocket rooms + writable `/data/*.json` & `/public/models/` disk files. |
| **C2** | **AdSense Client ID vs. Dev Simulator** | `.env.example` says leave `VITE_ADSENSE_CLIENT_ID` / `ADSENSE_CLIENT_ID` blank to use Dev Ad Simulator. `adService.ts` checks `VITE_ADSENSE_CLIENT_ID`. | `index.html`, `public/ads.txt`, and `server/adsenseCompliance.ts` (`DEFAULT_ADSENSE_CLIENT_ID`) hardcode `ca-pub-8832384771899504`. |
| **C3** | **4 Venues vs. 5 Worlds** | `CourtVenueId` has **4** entries (`kampala_murram`, `entebbe_sand`, `jinja_rain`, `ndere_night`) used in Tour, Online Lobby, Leaderboard. | `WorldPlaceId` has **5** entries (`kampala_compound`, `primary_schoolyard`, `entebbe_lakeside`, `trading_centre`, `ndere_festival`). Online Lobby cannot pick `primary_schoolyard` directly. |
| **C4** | **Character Roster Names** | `characters.ts`, `public/dialogues/*.txt`, and Creator Studio define **`Kato`, `Namukasa`, `Ssemakula`, `Auma`**. | `sonko3DGameEngine.ts` names bots/teammates **`Amina (Bot)`**, **`Amina (Waves)`**, **`Kato (Cranes)`**, **`Mugisha (Waves)`**—mapping `Amina` onto `namukasa`'s slot and `Mugisha` onto `auma`'s slot. |
| **C5** | **Unused Gemini Capability** | `metadata.json` declares `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` and `.env.example` lists `GEMINI_API_KEY` (retained for AI Studio platform constraint). | **PF-00:** Unused `@google/genai` package removed from `package.json`. Zero imports or API calls exist in `src/` or `server.ts`. |
| **C6** | **2D vs. 3D Engine Files** | Active product uses Three.js (`UgandanCompoundViewport.tsx` + `sonko3DGameEngine.ts`). | **PF-00:** Unused 2D engine files `src/game/SonkoCanvas.tsx` and `src/game/courtyardRenderer.ts` deleted. |

---

## 4. Previously Undocumented Implemented Features

Until this documentation effort, **all** of the following implemented systems had zero dedicated documentation:
- Full 3D gameplay engine (`sonko3DGameEngine.ts`) including wind drift, rain puddles, balance meter, stone scooping, and blind over-the-shoulder House (*Ekizimbe*) tossing.
- Complete WebSocket `/ws` multiplayer server & authoritative toss evaluation (`server.ts`, `onlineClient.ts`).
- Offline-capable Workbox PWA setup (`vite.config.ts`, `usePWAInstall.ts`, `OfflineIndicator.tsx`, `PWAInstallButton.tsx`).
- Progression & economy systems: Cowries currency, Courtyard Stall (5 stones, 5 outfits, 4 stencils), Avatar Customizer, 17 Achievements, 7-Day Daily Streak + animated `DailyTreasureChest`, 7 rotating Daily Missions, and Global Top-10 Leaderboard (`/api/leaderboard`).
- Creator Studio & 3-Pane Asset Manager (`AssetManager.tsx`, `humanoidAutoRig.ts`, `modelLoader.ts`, `modelPersistence.ts`, IndexedDB VFS, voice `.mp3/.ogg` overrides).
- Procedural Web Audio synthesizer (`audio.ts`) and lip-synced formant/speech voice engine (`voiceEngine.ts`, `/public/dialogues/*.txt`).
- Google AdSense / H5 Games Ads service, server reward token verification (`/api/monetization/*`), Dev Ad Simulator, Consent Banner, and static SEO prerenderer.

---

## 5. Deprecated, Inert, or Orphaned Code & Assets

### Deprecated / Inert Code (PF-00 Status)
- `src/game/SonkoCanvas.tsx` & `src/game/courtyardRenderer.ts` — **Removed in PF-00** (legacy 2D Canvas hopscotch implementation; unmounted anywhere).
- `src/components/SonkoGameHeader.tsx` — **Removed in PF-00** (unused header component; zero external references).
- `_capture_auma.mjs`, `_verify_07a.mjs`, `auma_34.png`, `auma_closeup.png`, `auma_front.png`, `auma_side.png`, `ref_smile.png` — **Removed in PF-00** (temporary Playwright debug scripts and generated screenshots).
- `arrivalPlaying` / `skipArrivalSequence` / `startArrivalSequence` / `getArrivalCameraTarget` / `arrivalActive` — **Removed in PF-00** across 6 files (`worldEnvironments.ts`, `ugandanCompoundScene.ts`, `UgandanCompoundViewport.tsx`, `SonkoGameExperience.tsx`, `GameplayHud.tsx`, `GameplayToasts.tsx`).
- `src/scene3d/pineForestEnvironment.ts` — **CORRECTION (ACTIVE):** Previously flagged as deprecated for referencing `pine_forest.usdz`. Current source has zero `.usdz` references; it procedurally builds far-world pine/broadleaf groves, understory shrubs, mossy boulder outcrops, flora rings, and the trail signpost, and is actively imported by `ugandanCompoundScene.ts`.
- `src/components/hud/GameplayHud.tsx`, `src/components/hud/TouchActionPad.tsx`, `src/components/hud/VirtualJoystick.tsx` — **Removed in PF-00R** (superseded unmounted HUD components; active gameplay controls live in `VirtualGameController.tsx`, `TraditionalArcadeController.tsx`, and `GameplayToasts.tsx`).

### Orphaned / Missing Asset References Observed
Comparing `find public/assets` against active code references (PF-00 check):
- **Previously listed orphaned files in `/public/assets/` (`Trailer_Park.usdz`, `honda_odyssey_2021_low_detail_asian_market.glb`, `gislinge_viking_boat.glb`, `rock_formation_scan_2.usdz`, `Scanned_Plants_and_Grass_Free_Download.usdz`, `Low-Poly_Simple_Wooden_Crate.usdz`):** **Already absent from disk.**
- **Previously listed missing asset references (`pine_forest.usdz`, `bicycle.glb`, `bicycle_classic.glb`, `chicken_coop_free.glb`, `chicken__1_.glb`, `a_chicken_in_low_poly.glb`, `luo_hut.usdz`):** **No longer referenced in code** (procedural replacements are in use).

---

## 6. Planned Features Mentioned in Vision/Config Not Yet Implemented
- **Kisenda** (proposed traditional Ugandan game — zero occurrences in repo).
- **Narrative Story Mode** (chapters, plot, canonical character arcs, cutscenes).
- **Accounts, Friends Lists, Direct Challenges, Live Spectating, & Social Plazas.**
- **Structured Tournaments, School Cups, Parish/District/National Leagues.**
- **Practice / Training Drills & Arcade Modes.**
- **Physical-World Event Sync & Branded Sponsorship Tooling.**
- **Server-Side Gemini AI Features** (stubbed in `.env.example` / `package.json` / `metadata.json` only).

---

## 7. Missing Historical Decisions (Due to Absent Git History)
Because `.git` is absent from the workspace, the following historical rationales are inferred from code comments rather than commit logs and remain open for founder verification:
- Exact reason `Jinja Rain Garden` became `Trading Centre` while retaining `venueId: 'jinja_rain'`.
- Whether `@google/genai` was added as starter boilerplate or reserved for a planned AI feature (e.g., dynamic commentary/Story Mode/Kisenda referee).
- Whether `vercel.json` or `server.ts` reflects the intended production hosting plan.

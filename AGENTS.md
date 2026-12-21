# AGENTS.md — SONKO Uganda Engineering Governance

This document defines the permanent, mandatory engineering standards for all contributors and coding agents working in the **SONKO — Ugandan Courtyard Hopscotch** repository.

**Read this file in full before beginning any development task.**

---

## Repository Snapshot (Ground Truth)

- **Product:** Browser-native, offline-capable 3D adaptation of Uganda's traditional **Sonko** (*Ejjinja* / *Ekyana*) courtyard hopscotch game, pairing an editorial web portal (`/`) with a full 3D game hub (`/play`).
- **Core Stack:**
  - **UI & Routing:** React `^19.0.1`, TypeScript `^7.0.2`, Tailwind CSS v4 (`@tailwindcss/vite`, `@import "tailwindcss";` in `src/index.css`), `motion`, `lucide-react`, History API SPA routing (`src/App.tsx`, `src/router.tsx`).
  - **3D Rendering:** Three.js `^0.187.0` (WebGL) inside `src/scene3d/`, hosted by `src/components/UgandanCompoundViewport.tsx`.
  - **Build & PWA:** Vite `^8.3.0`, `vite-plugin-pwa` `^2.0.0` (Workbox with `registerType: 'prompt'`, live `/version.json` checks via `src/game/appUpdate.ts` & `src/components/UpdateNotification.tsx`), build-time static SEO prerendering (`src/seo/staticPrerender.ts`).
  - **Backend & Realtime:** Node.js + Express `^4.21.2` + `ws` `^8.23.0` (`server.ts`, port `3000`) serving `/api/*`, `/ws`, Vite dev middleware, and flat-file JSON persistence under `data/`.
  - **Tooling:** `tsx`, `esbuild`, `@gltf-transform/*`, `meshoptimizer`.
- **Key Layer Boundaries:**
  - `src/game/architecture/` — Unified court topology (`courtTopology.ts`), ruleset registry (`rulesetRegistry.ts`), and preview presets (`traditionalPreviewPreset.ts`).
  - `src/game/traditional/` — Pure Traditional 9-class SONKO simulation (`traditionalSonkoEngine.ts`, `traditionalReadyEngine.ts`, `traditionalMatchEngine.ts`), bot AI (`traditionalBotAI.ts`), calls (`traditionalCalls.ts`), scenarios, types, and opt-in tips (`onboardingTips.ts`).
  - `src/game/` — Shared systems: Digital 5/10 layout (`courtLayout.ts`), difficulty (`difficulty.ts`), weather (`weather.ts`), settings & quality presets (`settings.ts`), progression/economy (`progression.ts`, `achievements.ts`, `dailyMission.ts`, `dailyStreak.ts`, `leaderboard.ts`), Web Audio & voice (`audio.ts`, `voiceEngine.ts`, `dialogueLoader.ts`), online client (`onlineClient.ts`), persistence (`modelPersistence.ts`, `avatarLoadoutService.ts`), ads (`adService.ts`), and update checks (`appUpdate.ts`).
  - `src/scene3d/` — 3D world rendering (`ugandanCompoundScene.ts`, `sonkoCourt3D.ts`, `worldEnvironments.ts`, world builders), drivers (`sonko3DGameEngine.ts`, `traditionalSandboxDriver.ts`), device profiling (`deviceProfile.ts`), procedural PBR/foliage/wind (`pbrTextures.ts`, `vegetation.ts`, `treeWind.ts`, `terrain.ts`), and character rigging/animation (`characters.ts`, `CharacterGenerator.ts`, `proceduralCharacter.ts`, `glbCharacterController.ts`, `humanoidAutoRig.ts`, `modelLoader.ts`).
  - `src/components/` — Game shell (`SonkoGameExperience.tsx`), WebGL viewport (`UgandanCompoundViewport.tsx`), Traditional overlay (`TraditionalOrdinarySandboxOverlay.tsx`), HUD & touch/desktop controllers (`src/components/hud/TraditionalArcadeController.tsx`, `VirtualGameController.tsx`, `GameplayToasts.tsx`), modals, and portal pages (`src/pages/`).
  - `tests/` — Automated TypeScript tests run via `tsx` for Traditional geometry, Ordinary play, READY, Match lifecycle, Phase 09F experience, and Digital 5/10 gameplay (`tests/digitalGameplay.test.ts`).
  - `docs/` — Authoritative cultural, rules, art direction, technical, and planning documentation (index at `docs/README.md`).

### Authoritative Documentation

1. [`docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md`](docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md) — **Authoritative Traditional SONKO gameplay, rules, calls, and open clarifications register.**
2. [`docs/SONKO_TRADITIONAL_GAMEPLAY_IMPLEMENTATION_PLAN.md`](docs/SONKO_TRADITIONAL_GAMEPLAY_IMPLEMENTATION_PLAN.md) — Traditional SONKO phased implementation plan.
3. [`docs/CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md`](docs/CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md) — Authoritative art direction standard across all 3D worlds.
4. [`docs/technical/TECHNICAL_ARCHITECTURE.md`](docs/technical/TECHNICAL_ARCHITECTURE.md), [`MULTIPLAYER_AND_BACKEND.md`](docs/technical/MULTIPLAYER_AND_BACKEND.md), [`DEPLOYMENT_AND_MONETIZATION.md`](docs/technical/DEPLOYMENT_AND_MONETIZATION.md) — Technical & operational references.
5. [`docs/planning/FEATURE_STATUS.md`](docs/planning/FEATURE_STATUS.md), [`DOCUMENTATION_AUDIT.md`](docs/planning/DOCUMENTATION_AUDIT.md), [`OPEN_DECISIONS.md`](docs/planning/OPEN_DECISIONS.md) — Ground-truth status, known conflicts, and unresolved decisions.

> **Note:** Check `package.json` and live source files before relying on version numbers or status claims in older docs (see `DOCUMENTATION_AUDIT.md` and the architectural observations in your task brief).

---

## 1. Performance First

- Prioritize smooth, responsive gameplay above decorative polish.
- Target **stable 60 FPS** where hardware permits and **stable 30 FPS** on supported low-end and mobile devices.
- Prevent stuttering, freezing, shader-compilation stalls, GC spikes, and input delays (especially during touch aiming, stone tossing, hopping, and camera orbiting).
- Minimize unnecessary CPU, GPU, and memory usage across both the React tree and Three.js render loop.
- Avoid unnecessary per-frame calculations:
  - Do not allocate `THREE.Vector3`, `THREE.Matrix4`, `THREE.Quaternion`, arrays, or closures inside hot `update(dt)` / animation loops when scratch instances or dirty flags suffice.
  - Redraw dynamic canvas textures (`sonkoCourt3D.ts` chalk canvas, procedural PBR maps) only when state actually changes (`isBoardStateDirty`), never unconditionally every frame.
  - Throttle continuous React snapshot emissions (`emitContinuousThrottled`) rather than triggering full React re-renders at 60 Hz during drags, stick input, or charge animations.
- Prevent memory leaks and duplicate event listeners:
  - Pair every `addEventListener`, `requestAnimationFrame`, timer, `ResizeObserver`, WebSocket handler, and Three.js resource (`geometry`, `material`, `texture`, `renderTarget`) with deterministic cleanup/disposal on unmount or scene switch.
  - Guard WebGL context loss (`webglcontextlost` / `webglcontextrestored`) in `UgandanCompoundViewport.tsx`.
- Optimize rendering, textures, meshes, shadows, lighting, animations, and particles:
  - Respect `src/scene3d/deviceProfile.ts` (`isSoftwareGl`, `isCompactMobile`, `isLowSpec`) to scale texture resolution, shadow casting, anisotropy, and particle counts.
  - Use instancing and merged/shared materials where appropriate; keep draw calls, shadow casters, and dynamic point lights tightly budgeted.
  - Keep distant/inactive scene animations gated by camera distance or visibility.
- Use scalable graphics quality settings via `src/game/settings.ts` (`GraphicsQuality`: `low`, `medium`, `high`, `shadowsEnabled`, `dustEnabled`, `pixelRatioScale`, `dynamicWeather`). New expensive effects must scale down or disable cleanly under `low` and on `isLowSpec` devices.
- Never sacrifice gameplay performance for visual enhancements.
- **Measure performance rather than assuming it** (frame time / FPS, memory, draw calls, bundle size, and real mobile browser behavior where available).

---

## 2. Protect Existing Functionality

- Inspect existing implementations thoroughly before modifying them.
- Understand dependencies, shared contracts, and potential regressions across both Traditional (`traditional_sonko_v1`) and Digital (`digital_classic_10`, `digital_quick_5`) gameplay pipelines.
- Never remove or disable working functionality to simplify an implementation.
- Never introduce incomplete or placeholder behavior without explicit authorization.
- Test affected and related functionality after changes (including related unit tests, type-checking, build, and manual interaction paths where applicable).
- Preserve existing player progression, Cowries economy, Courtyard Stall unlocks, Avatar Customizer loadouts, achievements, daily streaks/missions, leaderboards, settings migrations (`sonko_settings_rev` in `src/game/settings.ts`), `localStorage` / IndexedDB saved data (`sonko_models_v1`), PWA update prompt (`UpdateNotification.tsx`), and all active gameplay modes (`SOLO`, `VS_BOT`, `TWO_PLAYER`, `TEAM_2V2`, Online 1v1 where supported, Tour).

---

## 3. Gameplay Integrity

- Treat [`docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md`](docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md) as the **authoritative gameplay specification** for Traditional 9-class SONKO.
- Do **not** invent, silently simplify, or modify gameplay rules. Items listed in Section 13 (**Outstanding clarification register**) must remain explicitly typed/configurable or isolated—never hardcoded as settled canon.
- Maintain strict separation between:
  - **Pure gameplay logic & validation:** `src/game/architecture/` and `src/game/traditional/` (and Digital rules in `src/game/courtLayout.ts`, `src/game/difficulty.ts`, and `server.ts` authoritative checks).
  - **3D rendering, animations, camera & audio:** `src/scene3d/`, `src/game/audio.ts`, `src/game/voiceEngine.ts`.
  - **UI presentation & input controls:** `src/components/`.
- Animation, camera framing, voice playback, lip-sync, and UI state must **reflect** validated gameplay state and must **never override** or bypass the rules engine.
- Visual or rendering failures (e.g., missing optional `.glb`/`.usdz` asset, WebGL context loss, audio/SpeechSynthesis failure) must degrade gracefully and must **not** corrupt gameplay state.
- Preserve all approved court and gameplay variations:
  - Traditional 9-class X-Court (`P1`–`P7`, `S1`–`S2`, non-claimable `X` intersection, Original and Alternative READY completion, configurable chance allowance max 3, voluntary Kiiyambi grants, withdrawal & protected houses, rectangular baseline with future D-end compatibility).
  - Digital 5-square (`digital_quick_5`) and 10-square (`digital_classic_10`) competition formats.
  - Keep reserved formats (`kisenda_reserved`, `competition_reserved`) non-launchable until explicitly authorized and specified.
  - Keep court topology and ruleset selection independent of courtyard world selection (`WorldPlaceId` / `CourtVenueId`).
- Do not fabricate Luganda pronunciations or claim synthetic/TTS voices are culturally verified; keep audio/voice cues replaceable (`sonkoVoice` / `/public/dialogues/`).

---

## 4. Architectural Integrity

- Follow existing repository conventions (TypeScript, ESM, `@/` path alias, Tailwind v4 CSS-first `@import "tailwindcss";`, modular hooks and components, Express + `vite.middlewares` in `server.ts`).
- Reuse existing components, engines, camera presets, controller layouts, services, and contracts rather than creating parallel/standalone presentation systems or sandboxes for normal play.
- Avoid duplicate implementations and competing sources of truth:
  - Use `courtTopology.ts` for geometry/hit/line-tolerance math shared by client and server.
  - Use `rulesetRegistry.ts` for ruleset metadata, status, and launchability.
  - Do not build duplicate/parallel renderers or re-introduce removed legacy modules (`SonkoCanvas.tsx`, `courtyardRenderer.ts`, inert `arrivalActive` hooks). Note that `src/scene3d/pineForestEnvironment.ts` is **active** procedural far-world biome/outcrop code (no external `.usdz` dependency).
- Avoid unnecessary dependencies and complexity. Do not add npm packages unless clearly justified and approved.
- Keep code modular, typed, reusable, and maintainable.
- Protect the existing browser edition and offline PWA behavior (`vite.config.ts` Workbox rules, `/version.json`, static SEO prerendering, `UpdateNotification.tsx`).
- Preserve compatibility with future mobile development:
  - Keep core rules pure and DOM/Three.js-free (`src/game/architecture/`, `src/game/traditional/`).
  - Keep input abstractions decoupled (`setTouchAxis`, pointer/tap handlers, keyboard bindings) so touch, virtual controller, desktop, and future native wrappers can drive the same engines.
- Never place secrets in client code or `VITE_*` variables; follow `server.ts` proxy and `SONKO_STUDIO_KEY` boundaries.

---

## 5. UI and Visual Experience

- Maintain the established **landscape-first** gameplay experience while staying usable across compact mobile viewports (`@media(max-height:520px)` safe-area handling, touch target minimums).
- Keep the 3D court unobstructed during play:
  - Keep gameplay HUD, player capsules, camera switchers, and action controls on the **perimeter** (matching the established Digital 5/10 layout in `VirtualGameController.tsx` and `TraditionalArcadeController.tsx`).
  - Do **not** introduce unsolicited center-screen popups, modal interruptions, or stacked tip/call banners over the court during active play; prefer voice/audio cues and compact perimeter indicators.
  - Keep developer/testing sliders and scenario overrides gated behind dev mode (`?dev=1` / `localStorage.sonko_dev_tools`) rather than normal player HUD.
- Keep navigation and interactions responsive (no Space/Enter hijacking unrelated UI controls; respect focused form elements).
- Avoid unnecessary React re-rendering, layout thrashing, and expensive synchronous layout reads inside animation or pointer-move loops.
- Lazy-load nonessential assets, worlds, Creator Studio assets, and heavy modals where appropriate; respect PWA precache limits (`maximumFileSizeToCacheInBytes` in `vite.config.ts`).
- Avoid expensive decorative effects (unbounded blur layers, unnecessary full-screen post-processing, excessive shadow casters or particle bursts) that hurt mobile frame rates or battery life.
- Visual quality must follow [`docs/CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md`](docs/CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md) and complement gameplay readability (e.g., Ekyana clearly visible above chalk lines, chalk lines blended cleanly onto court earth/sand).

---

## 6. Performance Regression Gate

**Before implementing a feature:**
1. Establish the relevant functional baseline (current test status, affected user flows, and existing modes).
2. Identify potential performance risks (frame-time cost, draw calls, texture/canvas allocations, listener lifecycle, React render frequency, bundle/asset size, mobile memory pressure).

**After implementing a feature:**
1. Run relevant automated tests, TypeScript check, and build:
   - `npm run test:geometry`
   - `npm run test:ordinary`
   - `npm run test:ready`
   - `npm run test:match`
   - `npm run test:experience`
   - `npm run test:digital`
   - `npm run lint` (`tsc --noEmit`)
   - `npm run build` (`vite build`)
2. Compare performance against the previous baseline where applicable (FPS/frame pacing, memory usage, bundle/asset delta, mobile browser stability).
3. Identify and resolve introduced regressions immediately.

**Strict Gate Policy:**
- Do **not** accumulate known performance problems for a future "optimization phase" without explicit approval.
- If target performance cannot be maintained, **optimize, isolate behind graphics quality/device tier, or revert** the problematic implementation.

---

## 7. Development Discipline

- Read `AGENTS.md` before beginning any development task.
- Follow approved project documentation under `docs/`.
- Work strictly within the authorized task scope.
- Make focused, incremental, minimal changes.
- Avoid unrelated refactoring, renaming, or cleanup outside the approved scope.
- Do not introduce architectural changes without explicit approval.
- Do not install, upgrade, or remove dependencies without authorization.
- Do not commit, push, or deploy without authorization.
- Do not proceed into unauthorized development phases or enable reserved/unfinished features (e.g., Kisenda, Competition formats, unfinished online Traditional sync).

---

## 8. Implementation Reporting

Every implementation report must clearly state:

1. **Completed work** — concise summary of what changed and why.
2. **Files changed** — exact paths created, modified, or removed.
3. **Existing functionality affected** — related modes, shared systems, or persisted data touched.
4. **Performance considerations** — risks checked, scaling/disposal safeguards, and optimization choices.
5. **Tests executed and their results** — exact commands run and pass/fail status.
6. **Measured performance changes** — quantitative deltas where measured, or an explicit statement if not measured.
7. **Known limitations and unresolved issues** — remaining gaps, open rule clarifications, or environment constraints.

**Never claim untested functionality has been verified.**

---

## 9. Definition of Done

A task or feature is complete **only** when all of the following are true:

- All authorized requirements are satisfied.
- Existing functionality remains intact (no unintended regressions across Traditional, Digital, progression, settings, PWA, or portal pages).
- Relevant automated tests pass (`test:geometry`, `test:ordinary`, `test:ready`, `test:match`, `test:experience`, `test:digital` as applicable) alongside `npm run lint` and `npm run build`.
- No new known critical runtime errors remain (including WebGL/context errors, console exceptions, or broken listeners).
- Performance has not materially regressed on desktop or supported low-end/mobile profiles.
- Gameplay remains strictly consistent with approved documentation and rules.

---

## 10. Governing Principle

> **Build SONKO to be played, not merely admired.**
>
> A responsive, stable, and authentic gameplay experience takes precedence over unnecessary visual complexity.

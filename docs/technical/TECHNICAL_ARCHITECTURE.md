# Sonko — Technical Architecture

> **Source of Truth:** `package.json`, `vite.config.ts`, `tsconfig.json`, `server.ts`, `src/App.tsx`, `src/router.tsx`, `src/scene3d/`, `src/game/`.

---

## 1. Technology Stack

| Layer | Technology / Library | Version / Notes |
| --- | --- | --- |
| **UI Framework** | React + React DOM | `^19.0.1` |
| **Language** | TypeScript | `^7.0.2` (`tsc --noEmit` via `npm run lint`) |
| **Build & Dev Bundler** | Vite | `^8.3.0` |
| **3D Engine** | Three.js (`three`, `@types/three`) | `^0.187.0` (WebGL + `OrbitControls`, `Sky`, `RoomEnvironment`, `GLTFLoader`, `USDZLoader`, `GLTFExporter`, `DRACOLoader`) |
| **Styling & Motion** | Tailwind CSS v4 (`@tailwindcss/vite`), `motion`, `lucide-react` | `^4.3.3`, `^12.23.24`, `^0.546.0` |
| **Backend & Realtime** | Node.js, Express (`^4.21.2`), `ws` (`^8.23.0`), `fflate` (`^0.8.3`) | Served on port `3000` via `tsx server.ts` |
| **PWA & Offline** | `vite-plugin-pwa` (`^2.0.0`), Workbox | `registerType: 'prompt'`; precache + network-first/stale-while-revalidate asset caching |
| **Server Prerendering** | Custom Vite `closeBundle` plugin (`src/seo/staticPrerender.ts`) | Generates static HTML per editorial route in `dist/` |

---

## 2. Repository Module Layout

```text
/
├── server.ts                       # Express REST APIs, WebSocket /ws server, Vite dev/prod middleware
├── server/adsenseCompliance.ts     # Editorial compliance helpers, HTML injection, /ads.txt validation
├── vite.config.ts                  # React, Tailwind v4, PWA manifest/Workbox, static SEO prerender plugin
├── data/                           # Flat-file JSON persistence (loadouts, monetization, leaderboard, contact)
├── docs/                           # Consolidated documentation + CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md
├── public/
│   ├── assets/                     # 3D models (.glb/.usdz) & textures (veranda_surface.jpg)
│   ├── dialogues/                  # Character speech banks (kato, namukasa, auma, ssemakula .txt)
│   ├── models/                     # Creator Studio uploaded overrides + manifest.json
│   └── ads.txt, robots.txt, sitemap.xml, PWA icons
└── src/
    ├── App.tsx, router.tsx         # Client History API SPA router & route metadata sync
    ├── pages/                      # Editorial pages (Home, HowToPlay, About, Privacy, Terms, Contact, 404)
    ├── components/                 # Game HUD, UgandanCompoundViewport, AssetManager, all modals
    ├── game/                       # Court math, weather, audio, voice, progression, onlineClient, ads
    ├── scene3d/                    # Three.js engine, 5 worlds, procedural/GLB rigs, PBR & wind shaders
    ├── hooks/                      # usePWAInstall.ts, useDeviceTilt.ts
    └── seo/                        # Route metadata & build-time HTML prerenderer
```

---

## 3. Gameplay Architecture: Traditional & Digital Systems

- **Unified Topology & Ruleset Registry (`src/game/architecture/`):**
  - `courtTopology.ts` — Single source of truth for court geometry, hit detection, line tolerance, and Kiiyambi bounds shared across Digital 5/10 and Traditional 9-class X-Court formats.
  - `rulesetRegistry.ts` — Metadata, launchability, and status for `traditional_sonko_v1`, `digital_classic_10`, `digital_quick_5`, and reserved non-launchable formats.
- **Traditional 9-Class SONKO (`src/game/traditional/`):**
  - Pure simulation modules (DOM/Three.js-free): `traditionalSonkoEngine.ts` (Ordinary play), `traditionalReadyEngine.ts` (Original & Alternative READY completion), `traditionalMatchEngine.ts` (full match lifecycle), `traditionalBotAI.ts`, `traditionalCalls.ts`, and opt-in `onboardingTips.ts`.
  - Driven visually by `src/scene3d/traditionalSandboxDriver.ts` and presented via `src/components/TraditionalOrdinarySandboxOverlay.tsx` + `src/components/hud/TraditionalArcadeController.tsx`.
- **Digital 5-Square & 10-Square (`src/game/courtLayout.ts`, `src/scene3d/sonko3DGameEngine.ts`):**
  - Deterministic simulation loop (`update(dt)`), turn phase state machine, stone ballistics, wind/puddle physics, balance meter, stone scooping, blind over-the-shoulder House (*Ekizimbe*) claim, AI bot decisions, and WebSocket reconciliation.
  - Presented via `src/components/SonkoGameExperience.tsx` + `src/components/hud/VirtualGameController.tsx` + `src/components/hud/GameplayToasts.tsx`.

---

## 4. 3D Rendering & Simulation Pipeline (`src/scene3d/`)

- **Scene Host (`ugandanCompoundScene.ts`):** Owns `THREE.WebGLRenderer` (`SRGBColorSpace`, `ACESFilmicToneMapping`, `PCFShadowMap`), camera presets + `OrbitControls`, `Sky` shader, hemisphere/directional shadow lighting, dust/mist/rain particles, `ResizeObserver`, 3D-projected DOM callouts, adaptive DPR cap, shadow throttling, and `window.__sonkoPerf` / `window.__sonkoPerfReport` diagnostics.
- **5 World Builders (`worldEnvironments.ts`):** Orchestrates `kampala_compound`, `primary_schoolyard` (`primarySchoolyardScene.ts`), `entebbe_lakeside` (`entebbeLakesideScene.ts`), `trading_centre` (`tradingCentreScene.ts`), and `ndere_festival` (`ndereFestivalScene.ts`). Supporting modules include `pineForestEnvironment.ts` (**active** procedural far-world pine/broadleaf groves, boulders, flora rings, and trail marker), `distantWorld.ts`, `compoundArchitecture.ts`, `compoundProps.ts`, `murramRoads.ts`, `proceduralBiomeCover.ts`, `ugandanFlora.ts`, `vegetation.ts`, `treeWind.ts`, `terrain.ts`, `environmentFoundation.ts`, and `pbrTextures.ts`.
- **Character Generation & Rigging Pipeline:**
  - `CharacterGenerator.ts` (via `proceduralCharacter.ts`) builds stylized cartoon-3D skinned child characters using `subdivisionBody.ts` (Catmull-Clark style quad subdivision meshes) and `head/canonicalHeadBase.ts`.
  - `glbCharacterController.ts` manages the 4 built-in actors (`kato`, `namukasa`, `ssemakula`, `auma`) plus optional custom slots (`prop`, `stone`, `surface`), mounting `kato` synchronously and staggering secondary slots across frames via `builtInReadyPromise`.
  - `glbAppearance.ts` applies skin tone/outfit/shoe styling and facial morph/breath state; `characterAnimations.ts` drives skeletal action rigs and `AnimationMixer`; `humanoidAutoRig.ts` normalizes/maps uploaded Mixamo/standard humanoid rigs.
  - Hair uses `HairLODContainer` / `HairLOD0` distance LOD tracking (`getHairLodStats`, `getTotalHairTriangles`).
  - `src/scene3d/modelLoader.ts` supports `.glb`, `.gltf`, `.usdz`, and `.zip` packages, shared-resource registry (`isSharedResource`), exclusive subtree cloning (`cloneObjectWithOwnedResources`), cached geometry/materials, and `.glb` export via `GLTFExporter`.
- **Device Profiles & Graphics Presets (`deviceProfile.ts`, `src/game/settings.ts`):**
  - `getRenderDeviceProfile()` detects `isSoftwareGl` (SwiftShader/llvmpipe/softpipe/Basic Render), `isCompactMobile` (mobile UA, coarse pointer `<900px`, or `<640px` + `<=4GB` `deviceMemory`), and `isLowSpec` (`isSoftwareGl || isCompactMobile || deviceMemory <= 4`).
  - First-time compact-mobile users default to `low` (`shadowsEnabled: false`, `dustEnabled: false`, `pixelRatioScale: 1`, `dynamicWeather: false`); others default to `medium`.
  - `QUALITY_PRESET_VALUES`: `low` (`0.75x`, no shadows/dust), `medium` (`1x`, shadows + dust), `high` (`1.5x`, shadows + dust). Effective DPR is additionally clamped in `ugandanCompoundScene.ts` (`<=0.85` software GL, `<=1.0` compact mobile, `<=1.5` desktop) with runtime adaptive DPR throttling.
- **Resource Lifecycle & Disposal:**
  - `ugandanCompoundScene.ts` `dispose()` cancels `rAF`/timers, revokes hydrated blob URLs, removes all DOM/WebGL listeners, disconnects `ResizeObserver`, disposes `engine`, `court3D`, `glbChars`, `pineForest`, `vegetation`, `compoundProps`, `distantWorld`, `murramRoads`, `worldEnvs`, `controls`, `envTex`, `textures`, particles, non-shared scene geometries/materials, `calloutHost`, and calls `renderer.dispose()` + removes the canvas.
  - Custom `stone` slots give `SonkoCourt3D` (`customStoneNode`) and `GLBCharacterController` (`customHandStoneTemplate`) independent owned resource clones via `cloneObjectWithOwnedResources()` and cleanly detach/dispose them on clear or unmount.
  - `UgandanCompoundViewport.tsx` guards WebGL context creation failure and `webglcontextlost`/`webglcontextrestored`.
- **Opt-In Performance Instrumentation (`perfInstrumentation.ts`, `src/components/dev/PerfDiagnosticsPanel.tsx`):**
  - Disabled by default; enabled via `?perf=1` or `localStorage.sonko_perf_overlay = '1'`. Gates basic FPS on `>= 10` valid frame samples, percentile metrics (`p50`/`p95`/`p99`/`low1PercentFps`) on `>= 30` valid frame samples, and tracks long frame stalls (`>250 ms`, `>2,000 ms`, dropped `>10,000 ms`). See [`PERFORMANCE_BASELINE.md`](./PERFORMANCE_BASELINE.md) and [`PERFORMANCE_OPTIMIZATION_PLAN.md`](./PERFORMANCE_OPTIMIZATION_PLAN.md).

---

## 5. Creator Studio & Asset Manager (`AssetManager.tsx`, `UgandanCompoundViewport.tsx`, `modelPersistence.ts`)

- **Access Control:** Unlocked in Vite dev mode (`import.meta.env.DEV`) or when `SONKO_STUDIO_KEY` allows via `?studio=1` or `Shift + U`. When `SONKO_STUDIO_KEY` is set on the server, mutating asset/model/voice routes require `x-sonko-studio-key`.
- **Capabilities:** 7 persisted slots (`kato`, `namukasa`, `ssemakula`, `auma`, `stone`, `surface`, `prop`), server disk persistence (`/public/models/`, `/data/loadouts.json`) mirrored to IndexedDB (`sonko_models_v1`), 3-pane asset explorer, and built-in character appearance presets (`avatarLoadoutService.ts`).

---

## 6. Audio & Voice Engines (`src/game/audio.ts`, `voiceEngine.ts`, `dialogueLoader.ts`)

- **Procedural Web Audio (`sonkoAudio`):** Zero-dependency Web Audio synthesizer for tosses, bounces, splashes, pentatonic hop tones, scoop chimes, fouls, House chords, and victory cues.
- **Character Voice & Lip-Sync (`sonkoVoice`):** Loads `/public/dialogues/{slot}.txt`, supports custom audio clip overrides, falls back to `SpeechSynthesis` + formant chirps, and exposes `getLipSyncIntensity()` for lip-sync.

---

## 7. PWA & Offline Capability (`vite.config.ts`, `usePWAInstall.ts`, `src/game/appUpdate.ts`, `UpdateNotification.tsx`)

- **Manifest & Registration:** `registerType: 'prompt'`, `skipWaiting: false`, `clientsClaim: true`, `cleanupOutdatedCaches: true`, standalone display, `orientation: 'any'`, icons `192x192`, `512x512`, `maskable`.
- **Workbox Caching:** Precache glob `**/*.{js,css,html,ico,png,jpg,svg,woff,woff2,txt,mp3,ogg,wav}` (`maximumFileSizeToCacheInBytes: 6 MiB`), `globIgnores: ['404.html', 'version.json', 'src/assets/**', 'assets/aistudio/**']`, `navigateFallbackDenylist` excluding `/api/*`, `/ws`, `/version.json`, `/ads.txt`, `/robots.txt`, `/sitemap.xml`, and dotted assets.
- **Live Update Flow:** `/version.json` checked via `appUpdate.ts` and surfaced non-intrusively through `UpdateNotification.tsx` (deferred during active matches/online sessions).

---

## 8. Automated Test Coverage & Known Technical Limitations

- **Automated Test Scripts (`tsx`, pure simulation/contract checks):**
  - `npm run test:geometry` (`tests/traditionalCourtGeometry.test.ts`)
  - `npm run test:ordinary` (`tests/traditionalOrdinaryGameplay.test.ts`)
  - `npm run test:ready` (`tests/traditionalReadyGameplay.test.ts`)
  - `npm run test:match` (`tests/traditionalMatchLifecycle.test.ts`)
  - `npm run test:experience` (`tests/traditionalExperiencePhase09F.test.ts`)
  - `npm run test:digital` (`tests/digitalGameplay.test.ts`)
  - `npm run lint` (`tsc --noEmit`) & `npm run build` (`vite build`).
- **Known Technical Limitations:**
  - Single production JS chunk (`~3.40 MB` raw / `~944 kB` gzip) with zero route/scene code-splitting.
  - `public/assets/aistudio/` (`~14 MB`) is excluded from Workbox precache but still copied into `dist/assets/aistudio/`.
  - `vite.config.ts:113` uses `__dirname` and `src/seo/staticPrerender.ts:1` imports `"./routeMeta"` without a file extension (native `configLoader` future warning).
  - No Chromium/Playwright binary exists inside the current build container (`/usr/bin/chromium` and `~/.cache/ms-playwright` browser binaries are absent); hardware WebGL and live browser lifecycle captures require external browser execution via `PerfDiagnosticsPanel` / `?perf=1`.
  - No `.git` directory exists in the workspace container; durable backups require external export or authorized GitHub sync.
  - See `docs/planning/OPEN_DECISIONS.md` for unresolved product/hosting conflicts (`server.ts` vs. `vercel.json`, `Trading Centre` vs. `Jinja Rain Garden` copy, AdSense client ID default).

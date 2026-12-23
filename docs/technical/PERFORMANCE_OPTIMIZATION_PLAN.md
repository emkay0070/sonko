# Sonko — Performance Optimization Plan (PF-02)

> **Status:** **`PF-02A` Implemented (Headless Scene-Graph Verified; Browser/GPU Capture Pending). `SCE-01` Hybrid Character Prototype (Namukasa ONLY) Implemented within `PF-02B`. `PF-02C`–`PF-02E` Proposed Only — NOT Implemented.**
> **Evidence Foundation:** [`PERFORMANCE_BASELINE.md`](./PERFORMANCE_BASELINE.md) (incl. Section 12 `PF-02A` audit & Section 13 `SCE-01` hybrid measurements) and [`benchmarks/pf01b/`](./benchmarks/pf01b/) (`01_startup_home_chars.json`, `02_gameplay_camera_lifecycle.json`, `03_worlds_presets_multi.json`), consolidated under **PF-01E**.
> **Strategic Guardrails:**
> 1. Preserve the approved **Hybrid Procedural Character Engine** as the long-term character architecture (optimize current runtime bottlenecks cleanly and benchmark against future hybrid character integration).
> 2. Preserve **Capacitor** as the Android deployment direction (browser bundle hygiene, asset packaging, and mobile WebView frame/memory budgets apply directly).
> 3. **Zero gameplay rule changes** (both Traditional 9-class SONKO and Digital 5/10 formats remain untouched) and **zero deliberate visual quality degradation**.

---

## 1. Executive Summary & Evidence-Based Priorities

Runtime instrumentation under SwiftShader (`PF-01B`) and static build inspection (`PF-01D`/`PF-01E`) established four primary, quantified bottlenecks plus two unverified mobile/hardware risk surfaces:

| Priority | Sub-Phase | Measured Bottleneck in PF-01 Baseline | Expected Impact |
| --- | --- | --- | --- |
| **P0 (Critical)** | **PF-02A** Environment Rendering | **`3.09M–3.57M` tris/frame** (`717` calls on `844×390`), `>1.05M` tris in top 15 visible far-world tree/sapling batches (`4,896–7,776` tris/instance) with shadows OFF | Major GPU vertex-shader & draw-call relief on desktop and mobile WebViews |
| **P0 (Critical)** | **PF-02B** Character Runtime | **`32.54 s` combined build time** (`98.4%` geometry/hair gen; `namukasa` `16.84 s`/115 meshes, `ssemakula` `13.19 s`/279,224 hair tris); **`543,224` hair tris** locked at `LOD 0` (`transitionCount: 0` at `3.0–7.2 m`) | Eliminates multi-second startup stalls & cuts per-frame character vertex load cleanly |
| **P1 (High)** | **PF-02C** Startup & Bundle | Single JS chunk **`3,403.80 kB`** (`944.06 kB` gzip) with zero route/world/studio code-splitting; `13.83 s` cold init / `36.30 s` ready in container | Faster TTI, lower ARM JS parse/compile latency on Capacitor WebView, lower peak startup RAM |
| **P1 (High)** | **PF-02D** Production Packaging | `dist/` is **`35 MB`** including **`14 MB`** `public/assets/aistudio/` dev screenshots; `src/assets/` (`9.71 MB` across 10 JPGs); **`12.40 MiB`** Workbox precache | Clean Capacitor APK/AAB footprint, lower Workbox/WebView storage pressure, lower texture VRAM |
| **P0 Gate** | **PF-02E** Performance Acceptance | Hardware FPS, `p95`/`p99`/`1% low`, shadow-map cost, and live SPA `/play -> / -> /play` disposal remain unmeasured on real GPUs | Hard numerical release gate before Hybrid Character & Capacitor milestones |

**What NOT to Waste Effort On (Non-Bottlenecks in Baseline):**
- **Courtyard Grass (`~26,486` tris):** Represents **< 1%** of frame triangles (`vegetation.ts`). Leave as-is unless draw-call batching touches shared wrappers.
- **Character Skeleton Rig Assembly (`12.2 ms` total across 4 actors):** Rigging (`0.04%`) and appearance application (`500.9 ms`, `1.5%`) are not the startup blocker — geometry/hair generation (`32,023.8 ms`, `98.4%`) is.
- **Idle Lobby Loop Churn (`phase2Counters`):** Board redraws (`1`), terrain material writes (`1`), and puddle rebuilds (`1`) are already dirty-flagged cleanly.

---

## 2. PF-02A — Environment Rendering Optimization

### Evidence & Problem Statement
- **Measured Triangles:** `3,348,070` tris (`1280×720` Home/2v2/Traditional) and `3,570,680` tris (`844×390` Compact Mobile), all with **`shadowMapEnabled: false`**.
- **Top Offenders (`01_startup_home_chars.json`):** Top 15 visible far-world batches (`FarWorldPine_*`, `FarWorldBroadleaf_*`, `FarWorldSapling_*` from `pineForestEnvironment.ts` / `distantWorld.ts`) contribute **`1,053,216` tris** at `4,896–7,776` tris/instance while sitting far outside the active court perimeter.
- **Draw Calls:** `675` desktop / `717` compact mobile (`1,210` active meshes, `669` visible, `359` instanced batches across `176` tree batches).

### Implementation Approach
1. **Far-World Foliage Geometry Decimation & Tiered LOD (`pineForestEnvironment.ts`, `distantWorld.ts`):**
   - Replace `4,896–7,776`-triangle far-world silhouettes with **2-tier geometric LODs** (mid-ring `~600–1,200` tris/tree, distant horizon silhouette cards/low-poly crowns `~120–300` tris/tree) while keeping near-courtyard hero trees crisp (`CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md`).
   - Keep `isCompactMobile` / `isLowSpec` tiers biased aggressively toward outer-ring LOD1/LOD2 without visibly altering gameplay courtyard framing.
2. **Static Architecture & Prop Batching (`compoundArchitecture.ts`, `compoundProps.ts`, `worldEnvironments.ts`):**
   - Merge static, non-animated courtyard masonry, trim, fence posts, and repeated props per material (`BufferGeometryUtils.mergeGeometries`) or promote repeated props to `THREE.InstancedMesh` to cut `675–717` draw calls roughly in half.
   - Pre-bake world transforms once per place activation (`syncPlaceVisuals`) and disable `matrixAutoUpdate` on static world hierarchies.
3. **Frustum Culling & Shadow-Caster Budgeting (`ugandanCompoundScene.ts`, `sonkoCourt3D.ts`):**
   - Ensure world chunks (`176` tree batches) group spatial sectors cleanly rather than scattering tiny instanced draw calls across overlapping bounds so frustum culling discards entire off-camera sectors in fewer calls.
   - Enforce a strict shadow-caster whitelist on `Medium`/`High` presets (actors, Ekyana stone, court perimeter posts/roof overhangs only; keep distant trees & fine grass `castShadow = false`) and validate directional shadow frustum tightness so `PCFShadowMap` stays fast on mobile GPUs.

### Risks & Safeguards
- **Risk:** Distant horizon trees look blocky or pop during camera pan/orbit (`Dynamic` ↔ `Top`/`Side`).
  - **Safeguard:** Keep near-courtyard focal flora at full detail, use hysteresis distance bands on LOD switching, and match silhouette outline/albedo palette before and after decimation with side-by-side viewport screenshots.
- **Risk:** Merging static meshes breaks per-world visibility toggling (`setWorldPlace`).
  - **Safeguard:** Merge strictly within each `WorldPlaceId` sub-group (`worldEnvs`) so world transitions continue hiding/showing cleanly.

### Measurable Acceptance Criteria (`PF-02A`)
- Total rendered triangles per frame (kampala Home & 2v2, LOD0 courtyard): **`<= 1,100,000` tris** desktop (`>= 67%` reduction from `3.35M`) and **`<= 650,000` tris** compact mobile (`>= 80%` reduction from `3.57M`). *Note: `PF-02A` headless 360° unculled Kampala environment measures **`517,120` tris**; full runtime total incl. `PF-02B` character hair LOD0 requires real browser capture.*
- Far-world tree/sapling batches visible triangle sum: **`<= 250,000` tris** (down from `1,053,216` tris). ***PF-02A Headless Measured: `52,110` tris** at `(0,0,0)` / `40,382` tris at `(0,0,80)` — **PASS** (`-95.1%`).*
- Draw calls (`renderer.info.render.calls`): **`<= 320`** desktop / **`<= 260`** compact mobile in Home/2v2/gameplay views. *Note: `PF-02A` headless 360° unculled Kampala environment measures **`336` calls** (`312` core + `24` coop/hens) prior to frustum culling; live frustum-culled WebGL `renderer.info.render.calls` (plus characters/court) remains pending browser/GPU capture.*
- Zero regression on grass, court chalk legibility, world switching, or Traditional/Digital camera presets. *(All 6 gameplay regression suites verified; visual screenshot comparison pending browser runtime.)*

---

## 3. PF-02B — Character Runtime Efficiency *(Preserving Hybrid Character Roadmap)*

### Evidence & Problem Statement
- **Measured Build Time (`01_startup_home_chars.json`):** `32,537.5 ms` combined across 4 built-in actors on container CPU (`98.4%` geometry/hair generation):
  - `namukasa`: **`16,840.8 ms`** (`115` meshes, `91,744` body tris, `15,136` hair tris)
  - `ssemakula`: **`13,189.7 ms`** (`47` meshes, `65,184` body tris, **`279,224` hair tris**)
  - `kato`: `1,645.6 ms` (`43` meshes, `104,224` hair tris)
  - `auma`: `861.4 ms` (`57` meshes, `144,640` hair tris)
- **Runtime Triangle Overhead:** `830,976` combined character tris (`543,224` from hair across `1,037` coil instances).
- **Broken Runtime Scaling:** `HairLODContainer` recorded `activeLod: 0` and **`transitionCount: 0`** on all 4 characters at `3.0–7.2 m`, proving hair LOD never stepped down at lobby, sideline, or wide gameplay camera distances.

### Implementation Approach
1. **Audit & Eliminate `namukasa` / `ssemakula` Procedural Generation Bottlenecks (`CharacterGenerator.ts`, `proceduralCharacter.ts`, `subdivisionBody.ts`):**
   - Profile which passes cause `namukasa`'s `16.84 s` / `115`-mesh outlier (excessive subdivision iterations, unmerged accessory primitives, or repeated per-vertex normal/tangents computation) and `ssemakula`'s `279k`-triangle hair coil generation (`13.19 s`).
   - Reduce redundant subdivision depth on small sub-parts (accessories/clothing trim), merge static same-material sub-meshes per body zone, and share canonical base limb/torso geometries via instancing/cloning instead of rebuilding identical subdivision topologies from scratch per actor.
   - Cache deterministic procedural `BufferGeometry` outputs by preset signature across reloads/re-mounts without altering customizability.
2. **Fix & Calibrate `HairLODContainer` Switching (`glbCharacterController.ts` / procedural hair builders):**
   - Audit why `HairLODContainer` stayed locked at `LOD 0` across `3.0–7.2 m` (camera world-space distance calculation, missing LOD1/LOD2 child levels, or overly large distance thresholds).
   - Provide distinct, smooth `LOD0` (`< 3.0 m` hero close-up), `LOD1` (`3.0–6.0 m` active court play), and `LOD2` (`> 6.0 m` sideline/wide orbit) hair representations so sideline and wide-camera actors drop `60–85%` of coil triangles transparently.
3. **Architecture Bridge to Hybrid Procedural Character Engine:**
   - Keep `CharacterBuildMetric` (`generationMs`, `appearanceMs`, `rigAssemblyMs`, `meshCount`, `triangleCount`, `hairTriangles`, `boneCount`, `materialCount`) unchanged so future **Hybrid Procedural Character Engine** work can be A/B measured apples-to-apples against the PF-01B/PF-02B baseline.
   - Do **not** replace `CharacterGenerator.ts` with static pre-baked `.glb` characters or pre-implement the Hybrid Engine inside PF-02B.

### Risks & Safeguards
- **Risk:** Aggressive hair LOD transitions cause visible silhouette popping during active camera transitions or first-person swaps.
  - **Safeguard:** Keep hero player at `LOD0`/`LOD1` appropriate for camera FOV, match outer crown silhouette/volume across LOD tiers, and apply subtle distance hysteresis (`±0.4 m`) to prevent oscillation.
- **Risk:** Mesh merging breaks bone weight skinning or `glbAppearance.ts` material slot targeting (`skin`, `outfit`, `shoe`, `hair`).
  - **Safeguard:** Merge only vertices sharing both material group **and** bone binding, and keep all `glbAppearance.ts` material tags + facial morph targets 100% intact.

### Measurable Acceptance Criteria (`PF-02B`)
- Combined 4-actor startup build time (`totalAssemblyMs` sum) in the same container/CPU class: **`<= 4,000 ms`** (`>= 87%` reduction from `32,537.5 ms`), with no single actor exceeding **`1,500 ms`**.
- Hair triangles across 4 lobby/2v2 actors (`getTotalHairTriangles()`): **`<= 180,000` tris** at default lobby framing (down from `543,224` tris) and verified active LOD transitions (`transitionCount > 0`) as camera distance crosses configured LOD thresholds (`3.0–7.2 m+`).
- Character mesh count per actor: **`<= 30` meshes** (down from `43–115` meshes) with zero loss of `AvatarCustomizer` colors, outfits, lip-sync morphs, or custom `.glb` slot overrides.

### `SCE-01` Prototype Progress *(Namukasa ONLY — Opt-In)*
- **Delivered:** Pinned local `ara3d@0.31.0` + `ara3d-data@1.4.0` (`devDependencies` only), headless Meshopt/WebP generator (`scripts/generateHybridNamukasa.ts`), `hybridCharacterAdapter.ts`, opt-in `/play?hybrid=namukasa`, and side-by-side comparison studio (`/studio?compare=namukasa`).
- **Measured vs Legacy Namukasa (`PF-01B`):** Triangles `106,880 → 26,934` gameplay (**`-74.8%`**) / `47,822` studio; hair triangles `15,136 → 5,518` (**`-63.5%`**); meshes `115 → 1` (14 primitives gameplay); runtime procedural generation (`16.84 s`) eliminated via offline export (`1,118 KB` gameplay GLB, `1,633 KB` studio GLB).
- **Remaining:** Visual sign-off, live browser load/decode & GPU FPS measurements, `Teeth` (`7,120` tris) simplification option, and subsequent migration of `Ssemakula` (`279k` hair tris / `13.2 s`), `Kato`, and `Auma` only after owner approval.

### `SCE-02` Art Direction Refinement *(Namukasa ONLY — Opt-In)*
- **Delivered:** Resolved skin double-darkening (`skinTint: '#ffffff'`, reusable `sonkoSkinMaterial.ts` with 6 warm/neutral/cool tones & matte roughness), reusable scalp-conforming African hair system (`sonkoHairSystem.ts`: 4 styles, `LOD0`/`LOD1`, `<= 8k` tris), 3 contemporary Ugandan outfits (`modern_kitenge`, `contemporary_casual`, `courtyard_active`), Ara-verified natural posture/animation clips (`buildAraAnimationClips()`), teeth simplification (`7,120 -> 1,209–1,210` tris, `-83%`, 34 morphs preserved), 4 lighting presets & live `renderer.info.render.calls` readout in `/studio?compare=namukasa`.
- **Remaining:** Visual sign-off across studio and sunlit courtyard lighting presets, hardware GPU FPS capture, and subsequent character migrations (`Ssemakula`, `Kato`, `Auma`) only after explicit approval.

---

## 4. PF-02C — Startup & Bundle Optimization *(Browser & Capacitor Readiness)*

### Evidence & Problem Statement
- **Single JS Monolith:** Production `vite build` emits one `~3.40 MB` JS chunk (`~944 kB` gzip) combining Three.js, loaders (`GLTFLoader`, `USDLoader`, `DRACOLoader`, `GLTFExporter`, `meshoptimizer`), Creator Studio (`AssetManager.tsx`), all 5 world builders, and both editorial portal pages (`/`, `/about`, `/how-to-play`, legal) plus `/play`.
- **Startup Latency:** Editorial portal visitors (`/`) download and parse Three.js + all 5 worlds even before clicking **Play**; `/play` synchronously compiles/builds all default actors + `kampala_compound` before first interactive paint.

### Implementation Approach
1. **Route-Level Code Splitting (`src/App.tsx`, `src/router.tsx`):**
   - Lazy-load `/play` (`SonkoGameExperience.tsx` + Three.js engine) via `React.lazy()` + `Suspense` so editorial routes (`/`, `/how-to-play`, `/about`, `/privacy`, `/terms`, `/contact`) load only lightweight React/UI code (`< 150 kB` gzip target).
2. **Feature & World Dynamic Imports (`SonkoGameExperience.tsx`, `ugandanCompoundScene.ts`, `worldEnvironments.ts`):**
   - Dynamically `import()` Creator Studio (`AssetManager.tsx`), heavyweight loaders (`GLTFExporter`, `USDLoader`), and non-active worlds (`primarySchoolyardScene.ts`, `entebbeLakesideScene.ts`, `tradingCentreScene.ts`, `ndereFestivalScene.ts`) on demand instead of bundling all 5 worlds synchronously into the initial `/play` entry.
   - Configure deterministic manual chunks in `vite.config.ts` (`three-core`, `three-loaders`, `game-engine`, `studio-tools`) for optimal HTTP/Workbox/Capacitor cache reuse across app updates.
3. **Non-Blocking Scene Mount & Shader Pre-Warming:**
   - Maintain immediate first frame of the active `kampala_compound` yard while staggering non-visible character builds/off-court overlays smoothly with idle/frame slices so main-thread long frames (`> 250 ms` / `> 2,000 ms`) drop sharply during startup.

### Risks & Safeguards
- **Risk:** Offline PWA / Capacitor fails when switching to a dynamically imported world or Creator Studio offline.
  - **Safeguard:** Keep all split `.js` chunks matching `vite-plugin-pwa`'s `**/*.{js,css,...}` Workbox precache pattern (verified below size ceiling) and package `dist/` intact for Capacitor `www` WebView assets so offline world switching works seamlessly.
- **Risk:** Static SEO prerender (`src/seo/staticPrerender.ts`) breaks if route components become lazy.
  - **Safeguard:** Keep `staticPrerender.ts` route HTML generation verified during `npm run build` and ensure editorial routes render cleanly without Suspense waterfall gaps.

### Measurable Acceptance Criteria (`PF-02C`)
- Editorial home route (`/`) initial JS download: **`<= 350 kB` raw** (`<= 120 kB` gzip).
- No single production JS chunk exceeding **`1,200 kB` raw** (with `three` and game/world chunks cleanly split).
- Time-to-First-Frame & Time-to-Ready on `/play?perf=1`: **`>= 50%` reduction** vs PF-01B baseline on same hardware tier, with **`0` stalls `> 2,000 ms`** after initial scene shell mount on desktop hardware.

---

## 5. PF-02D — Production Asset Packaging *(PWA & Capacitor Android)*

### Evidence & Problem Statement
- **Production `dist/` Bloat (`35 MB`):** `public/assets/aistudio/` (`14 MB` of development screenshots/uploads) is excluded from Workbox precache (`vite.config.ts` `globIgnores`) **but still copied verbatim into `dist/assets/aistudio/`**, bloating deployment uploads and any future Capacitor `android/app/src/main/assets/public` bundle.
- **Large Bundled Textures (`src/assets/` `9.71 MB` across 10 JPGs) & Workbox Precache (`12.40 MiB` across 36 entries):** Decoded texture memory (`4K`/`2K` JPGs decoded to RGBA bitmaps on GPU/CPU) hits Capacitor Android WebView memory limits quickly even when hidden from `performance.memory`.
- **Minor Config Hygiene (`vite.config.ts`, `staticPrerender.ts`):** Native Vite warning checks around `__dirname` and extensionless TS import in `staticPrerender.ts`.

### Implementation Approach
1. **Exclude Non-Runtime Development Assets from Production Builds (`public/assets/aistudio/`):**
   - Move dev-only AI Studio reference screenshots out of `public/` (or strip `dist/assets/aistudio/` cleanly via Vite build hook / asset relocation if still needed by design docs) so `dist/` drops **`14 MB`** immediately without touching runtime behavior.
2. **Texture Resolution Budgeting & Modern Compression (`src/assets/`, `public/assets/textures/`):**
   - Re-encode/downscale oversized courtyard/surface JPGs (`src/assets/` `9.71 MB`) to calibrated mobile-friendly WebP/KTX2 or capped `1024px–1536px` progressive WebP targets (keeping desktop quality crisp while cutting total asset payload `>= 50%`).
   - Load inactive world backdrop textures/assets strictly when that `WorldPlaceId` becomes active (`PF-02C` + `PF-02D` synergy) and dispose inactive world textures on switch when memory-constrained (`isLowSpec` / compact mobile).
3. **Workbox Precache & Capacitor Asset Hygiene:**
   - Keep Workbox precache under **`6.0 MiB`** total (`<= 2.5 MiB` critical shell precache + runtime `CacheFirst`/`StaleWhileRevalidate` for secondary world chunks/textures) so PWA install & Android WebView cache quota pressure stay low.
   - Ensure relative asset paths work identically under HTTP origin (web/PWA) and Capacitor's local scheme (`capacitor://localhost` / `https://localhost`).

### Risks & Safeguards
- **Risk:** Aggressive texture compression causes visible banding or blurry courtyard earth/sand surfaces.
  - **Safeguard:** Visually inspect courtyard ground (`murram`, `Entebbe sand`, `Nkuba veranda`), signage, and character outfits before & after re-encoding; keep fallback mipmaps & anisotropy scaling intact via `deviceProfile.ts`.
- **Risk:** Deleting or moving files referenced in docs breaks user-uploaded attachments.
  - **Safeguard:** Audit any markdown/HTML references to `/assets/aistudio/` before relocating or filtering during `dist/` packaging.

### Measurable Acceptance Criteria (`PF-02D`)
- Total `dist/` output size: **`<= 14 MB`** (down from **`35 MB`**; **`>= 60%` reduction**).
- `dist/assets/aistudio/` present in production/Capacitor `dist/`: **`0` bytes**.
- Total `src/assets/` + texture bundle size: **`<= 4.5 MB`** (down from `9.71 MB+`).
- Workbox initial precache (`sw.js` precache manifest): **`<= 6.5 MiB`** (down from **`12.40 MiB`**).

---

## 6. PF-02E — Performance Acceptance Criteria & Verification Protocol

No PF-02 optimization milestone is accepted without repeating real multi-second captures using `perfInstrumentation.ts` (`?perf=1`) and passing **all** functional and resource lifecycle gates below:

1. **Automated Regression & Build Gate (Mandatory Every Change):**
   - `npm run test:geometry` — PASS
   - `npm run test:ordinary` — PASS
   - `npm run test:ready` — PASS
   - `npm run test:match` — PASS
   - `npm run test:experience` — PASS
   - `npm run test:digital` — PASS
   - `npm run lint` (`tsc --noEmit`) — PASS
   - `npm run build` (`vite build`) — PASS
2. **Instrumentation Sample Validity Gate:**
   - Every FPS / percentile claim **must** meet `sufficientSamples === true` (`>= 10` valid frames) AND `sufficientPercentileSamples === true` (`>= 30` valid frames) recorded over `>= 10 s` sustained interaction per scenario (no single-sample artifacts).
   - Explicitly inspect and log `stallsOver250ms`, `longStallsOver2000ms`, `droppedSamples`, and `maxObservedDeltaMs`.
3. **Hardware Runtime Frame-Rate Targets (With Shadows Matching Default Preset):**
   - **Desktop Hardware GPU (`medium` preset, `shadowsEnabled: true`):** Average **>= 58 FPS**, `1% low FPS >= 45`, `p95FrameMs <= 18.5 ms`, `0` stalls `> 250 ms` during active gameplay / camera orbit.
   - **Mid/Budget Android Device or Mobile Emulation (`low`/`medium` preset in Chrome Android / Capacitor WebView):** Average **>= 30 FPS**, `1% low FPS >= 24`, `p95FrameMs <= 35 ms`, `0` stalls `> 2,000 ms` after startup.
4. **Resource Lifecycle & SPA Disposal Gate (`/play -> / -> /play` × 3):**
   - Must execute live browser SPA route transitions (`Kampala -> Home -> Play` × 3) plus repeated `PLAYING -> restart -> PLAYING` cycles and world transitions across all 5 `WorldPlaceId` scenes.
   - Verify `lifecycle.sceneDisposeCount === 3`, steady-state `renderer.info.memory.geometries` and `textures` return to baseline across cycles (within `<= +2` cached variance, zero upward sawtooth leak), JS heap stabilizes after GC, and `0` console warnings/errors (including `normalMap` / WebGL / context loss).
5. **Pre-Hybrid & Pre-Capacitor Readiness Sign-Off:**
   - All exported JSON reports saved alongside `docs/technical/benchmarks/` for direct before/after comparison when implementing the **Hybrid Procedural Character Engine** and **Android Capacitor** wrapper.
6. **SCE-02R Character Telemetry & Wardrobe Scalability Note:**
   - `/studio?compare=namukasa` now separates **character-only draw calls** from full comparison scene draw calls (`both actors + plinth + shadows`).
   - Future multi-outfit / multi-character expansion (SCE-03+) should transition from duplicated full-body outfit GLBs to shared anatomical base-body GLBs + modular skin-bound garment sub-assets (documented in `docs/SONKO_HYBRID_CHARACTER_ENGINE_ARCHITECTURE.md` §7.2).


# Sonko — Performance Baseline & Measurement Foundation (PF-01B)

> **Status:** **Partial Runtime Baseline Collected (Software WebGL2 — SwiftShader).**
> Three real runtime benchmark captures were recorded in Chromium Headless Shell against `http://127.0.0.1:3000/play?perf=1` and saved in `docs/technical/benchmarks/pf01b/`.
> **Important Caveat:** All runtime captures in this container ran on **SwiftShader software WebGL2** (`isSoftwareGl: true`, `isLowSpec: true`, shadows forced off). Draw calls, triangle counts, geometry/texture counts, visibility/culling counts, hair LOD stats, character build times, JS heap, and lifecycle timings are **real measured values**. However, FPS / frame pacing numbers **do NOT represent real hardware GPU performance** — hardware desktop & physical Android captures remain required.

---

## 1. Performance Targets (Goals, Not Yet Verified on Hardware)

| Tier | Target | Current Baseline Status |
| --- | --- | --- |
| **Capable hardware (desktop / modern mobile)** | Stable **60 FPS** (`<= 16.67 ms` frame budget) | **Unverified on real GPU.** Measured triangle load (`3.09M–3.57M` tris/frame) and `675` draw calls represent a high risk even on mid-tier hardware. |
| **Supported lower-end / compact mobile** | Stable **30 FPS** (`<= 33.33 ms` frame budget) | **Unverified on real GPU.** Compact mobile viewport (`844×390`) recorded `3,570,680` tris and `717` calls with shadows off. |
| **Frame pacing & responsiveness** | Minimal `> 33.4 ms` / `> 50 ms` spikes | **Unverified on real GPU.** CPU-side steady-state `tickCpuMs` varied `10.8–68.3 ms` under SwiftShader. |
| **Regression policy** | No material regressions across baseline captures | Enforce per `AGENTS.md` Section 6. |

---

## 2. Test Environment & Artifact Sources

All runtime measurements in Sections 6–8 come verbatim from the three JSON files committed under `docs/technical/benchmarks/pf01b/`:

| File | Captured At (UTC) | Scope |
| --- | --- | --- |
| `01_startup_home_chars.json` | `2026-12-20T12:16:24.039Z` | Cold startup, home/lobby (`kampala_compound`), all 4 character builds, top triangle batches, visibility, console warnings |
| `02_gameplay_camera_lifecycle.json` | `2026-12-20T12:19:39.674Z` | Home, Traditional gameplay, Solo practice, camera cycle & wheel zoom, 2× full-page reload checks |
| `03_worlds_presets_multi.json` | `2026-12-20T12:26:00.850Z` | Multi-character 2v2, match restart (`Menu → PLAY SONKO`), Low/Medium/High presets, compact mobile viewport (`844×390`) |

### Capture Environment
- **URL:** `http://127.0.0.1:3000/play?perf=1` (`PerfDiagnosticsPanel` visible, `consoleErrorCount: 0`, `pageErrorCount: 0`)
- **Browser:** `HeadlessChrome/155.0.8059.12`, Linux x86_64
- **Host Resources:** `hardwareConcurrency: 2`, `deviceMemoryGB: 4`
- **Desktop Viewport:** `1280×720`, DPR `1.0`
- **Compact Mobile Emulation Viewport:** `844×390`, `deviceScaleFactor: 2`, `isMobile: true`, `hasTouch: true`
- **WebGL Renderer:** `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` — **software WebGL2**
- **Device Profile:** `isSoftwareGl: true`, `isLowSpec: true`, `shadowMapEnabled: false` across all presets (`appliedPixelRatio: 0.85` on Medium/High, `0.75` on Low)

### Measurement Artifact Warning (`frameStats` FPS Readings)
- In `01` (`currentFps: 625`, `avgFrameMs: 1.6 ms`) and `02` (`currentFps: 666.7`, `avgFrameMs: 1.5 ms`), `frameStats.sampleCount` was **`1`** (and `03` showed `PERF 526 FPS` in the panel header).
- **Do NOT quote `526–667 FPS` as real rendering performance.** Those figures reflect a single-sample rAF delta artifact under SwiftShader pacing while actual measured CPU tick/render calls were **`10.0–68.3 ms`** steady-state (and EMA `avgTickCpuMs` was **`1,172.22–3,509.57 ms`**, heavily skewed by initial shader compilation frames).

---

## 3. Instrumentation Architecture

- **Core Store:** `src/scene3d/perfInstrumentation.ts` (`perfStore`) — zero external dependencies, pure TypeScript, pre-allocated `Float32Array` ring buffers (`300` live frames, `900` scenario frames), zero continuous `console.log`.
- **Activation Gate (Disabled by Default):** Activates **only** when URL contains `?perf=1`, `localStorage.getItem('sonko_perf_overlay') === '1'`, or a scenario recording is active.
- **Developer Overlay:** `src/components/dev/PerfDiagnosticsPanel.tsx` (mounted in `SonkoGameExperience.tsx`), polls at **2 Hz (`500 ms`)**, `pointer-events-none` outer wrapper, provides **Start Capture / Stop**, **Reset**, **Min / Off**, **Export JSON**, and **Copy JSON**.
- **Console Hooks:**
  - `window.__sonkoPerf()` — full live diagnostic snapshot (`visibility`, `shadows`, `hairLOD`, `topTriangleBatches`, `graphicsCounters`, `phase2Counters`, plus `pf01b`).
  - `window.__sonkoPerfReport()` — structured `PerfExportReport` (`schemaVersion: '1.0.0'`).
  - Both globals are deleted in `ugandanCompoundScene.ts` `dispose()`.
- **Collection Points:** `src/scene3d/glbCharacterController.ts` (per-slot build/mesh/tri/hair/bone/material metrics) and `src/scene3d/ugandanCompoundScene.ts` (lifecycle, transitions, graphics presets, CPU subsystem EMAs, `renderer.info`).

---

## 4. Available vs. Unavailable Metrics

### Available *(Captured in `pf01b/*.json`)*
- `renderer.info`: draw calls, triangles, lines, points, frame counter, tracked geometries & textures (**object counts only, NOT GPU bytes/VRAM**).
- CPU wall-clock timings: `lastTickCpuMs`, `avgTickCpuMs`, `lastRenderCpuMs`, `avgRenderCpuMs`, per-subsystem EMAs (`engine`, `courtSync`, `charUpdate`, `terrainWetness`, `windUpdate`, `atmoSync`, `worldEnvUpdate`, `particleUpdate`, `cameraControls`, `calloutOverlay`).
- Lifecycle timings: `lastSceneInitMs`, `timeToFirstFrameMs`, `timeToReadyMs`, `sceneMountCount`, `sceneDisposeCount`, `sceneTransitions[]`, `graphicsPresetChanges[]`.
- Character build timings & counts: `generationMs`, `appearanceMs`, `rigAssemblyMs`, `totalAssemblyMs`, `meshCount`, `triangleCount`, `hairTriangles`, `boneCount`, `materialCount`.
- Visibility & batch breakdown: `activeMeshes`, `visibleInFrustumMeshes`, `culledByFrustumMeshes`, `activeInstancedBatches`, `culledInstancedBatches`, grass/tree batch counts, `hairLOD`, `topTriangleBatches`.
- Chromium JS heap (`performance.memory`): `usedMB`, `totalMB`, `limitMB` (JS objects **only** — excludes VRAM, decoded image bitmaps, `AudioBuffer`s, and native RSS).

### Unavailable *(Explicitly Marked `unavailable`)*
| Metric | Status | Reason |
| --- | --- | --- |
| `gpuFrameTimeMs` | `unavailable` | `EXT_disjoint_timer_query_webgl2` disabled/unsupported across many browsers and mobile WebViews. |
| `gpuVramBytes` | `unavailable` | Standard WebGL does not expose VRAM allocations in bytes. |
| `totalNativeAppMemoryMB` | `unavailable` | Browser JS cannot inspect native process RSS, decoded image caches, or Android WebView memory. |
| **True hardware GPU FPS, 1% low, p50/p95/p99, spikes** | `unavailable (this container)` | Requires real hardware GPU capture (desktop Chrome + physical Android phone) over a multi-second capture window (`sampleCount >> 1`). |
| **Shadow-enabled (`Medium`/`High`) GPU cost** | `unavailable (this container)` | `isSoftwareGl: true` forces `shadowMapEnabled: false` across all presets. |

---

## 5. Device Profiles & Graphics Quality Presets

| Source | Profile / Preset | Settings / Thresholds |
| --- | --- | --- |
| `src/scene3d/deviceProfile.ts` | `isSoftwareGl` | `SwiftShader`, `llvmpipe`, `softpipe`, `Software`, `Basic Render` (or no WebGL2 context). |
| `src/scene3d/deviceProfile.ts` | `isCompactMobile` | Mobile UA, coarse pointer with `min(w,h) < 900`, or `min(w,h) < 640 && deviceMemory <= 4`. |
| `src/scene3d/deviceProfile.ts` | `isLowSpec` | `isSoftwareGl || isCompactMobile || deviceMemory <= 4`. |
| `src/game/settings.ts` | `low` *(compact mobile default)* | `shadowsEnabled: false`, `dustEnabled: false`, `pixelRatioScale: 0.75`, `dynamicWeather: false`. |
| `src/game/settings.ts` | `medium` *(desktop default)* | `shadowsEnabled: true`, `dustEnabled: true`, `pixelRatioScale: 1.0`. |
| `src/game/settings.ts` | `high` | `shadowsEnabled: true`, `dustEnabled: true`, `pixelRatioScale: 1.5`. |
| `ugandanCompoundScene.ts` | Runtime DPR clamps | Software GL `<= 0.85`, compact mobile `<= 1.0`, desktop `<= 1.5`, dynamic `adaptiveDprCap` (`1.0 → 0.85 → 0.75`) under sustained slow frames. |
| `ugandanCompoundScene.ts` | Shadow throttling | Disabled when `isLowSpec`; throttled to every 2–3 frames when `avgRafDeltaMs > 19.5` or `avgTickCpuMs > 15.0`. |

---

## 6. Measured Character Baseline *(Comparison Target for Future Hybrid Engine)*

Source: `docs/technical/benchmarks/pf01b/01_startup_home_chars.json` (`characterBuilds[]` & `hairLOD`). All 4 actors are built-in procedural meshes mounted at `activeLod: 0` with `transitionCount: 0`.

| Slot | Mount | Gen (ms) | Appear (ms) | Rig (ms) | Total (ms) | Body Tris | Hair Tris | Combined Tris | Meshes | Bones | Mats | Dist (m) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `kato` | Sync | `1,493.3` | `144.1` | `8.1` | **`1,645.6`** | `63,648` | `104,224` | `167,872` | `43` | `19` | `20` | `3.0` |
| `namukasa` | Staggered | `16,643.4` | `195.7` | `1.6` | **`16,840.8`** | `91,744` | `15,136` | `106,880` | `115` | `19` | `19` | `5.2` |
| `auma` | Staggered | `780.2` | `79.7` | `1.3` | **`861.4`** | `67,176` | `144,640` | `211,816` | `57` | `19` | `19` | `7.2` |
| `ssemakula` | Staggered | `13,106.9` | `81.4` | `1.2` | **`13,189.7`** | `65,184` | **`279,224`** | **`344,408`** | `47` | `19` | `20` | `3.5` |
| **Total (4 actors)** | — | **`32,023.8`** | **`500.9`** | **`12.2`** | **`32,537.5`** | **`287,752`** | **`543,224`** | **`830,976`** | **`262`** | **`76`** | **`78`** | — |

**Key Character Findings:**
- **98.4% of character build time is procedural geometry/hair generation** (`32,023.8 ms` / `32,537.5 ms`). Material/appearance setup is `500.9 ms` (1.5%); rig assembly is only `12.2 ms` (0.04%).
- **`namukasa` (`16.8 s`, `115` meshes) and `ssemakula` (`13.2 s`, `279,224` hair tris)** account for **92.3%** of total character build time!
- **All 4 characters remained locked at `activeLod: 0`** even at `3.0–7.2 m` camera distance (`transitionCount: 0` across every camera angle sampled).

---

## 7. Measured Runtime Scenario Results

### 7.1 Startup & Reload Lifecycle *(SwiftShader, Software GL)*

| Run | Source | `sceneInitMs` | `timeToFirstFrameMs` | `timeToReadyMs` | Wall-to-All-Ready | JS Heap Used |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Cold startup (`1280×720`) | `01` | `13,833.1 ms` | `18,145.5 ms` | `36,298.1 ms` | `52,008 ms` | `64.85 MB` |
| Reload cycle 1 (warm cache) | `02` | `7,905.9 ms` | `11,191.3 ms` | `30,346.6 ms` | — | `61.04 MB` |
| Reload cycle 2 (warm cache) | `02` | `7,671.7 ms` | `11,006.8 ms` | `28,498.2 ms` | — | `61.04 MB` |
| Preset reload — `low` | `03` | `78,668.1 ms` | — | `152,422.8 ms` | — | `61.04 MB` |
| Preset reload — `medium` | `03` | `96,183.7 ms` | — | `175,198.0 ms` | — | `61.04 MB` |
| Preset reload — `high` | `03` | `102,542.2 ms` | — | `179,309.0 ms` | — | `61.04 MB` |
| Compact mobile (`844×390`, DPR `0.85`) | `03` | `73,004.9 ms` | — | `118,598.1 ms` | — | `61.04 MB` |

*(Note: `03` preset and mobile reloads ran under heavy CPU contention in the 2-vCPU container; compare relative ratios rather than absolute seconds.)*

### 7.2 Renderer & Scene Stats Across Scenarios *(All `kampala_compound`, Shadows OFF)*

| Scenario | Source | Draw Calls | Triangles | Geos | Tex | Active / Vis / Culled Meshes | Hair Tris | `tickCpuMs` / `renderCpuMs` | JS Heap |
| --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| **Home / Lobby** (`1280×720`) | `01` / `02` | `675` | **`3,348,070`** | `489` | `143` | `1,210` / `669` / `541` | `543,224` | `40.1–55.0` / `39.2–53.5` | `61.04–64.85 MB` |
| **Traditional Gameplay** | `02` | `675` | **`3,348,070`** | `489` | `143` | `1,210` / `669` / `541` | `543,224` | `40.1` / `39.2` | `61.04 MB` |
| **Solo Practice** | `02` | `624` | `3,209,470` | `501` | `143` | `1,187` / `619` / `568` | `543,224` | `13.0` / `11.8` | `61.04 MB` |
| **Multi-Character 2v2** | `03` | `675` | **`3,348,070`** | `489` | `143` | `1,210` / `669` / `541` | `543,224` | `17.8` / `17.0` | `61.04 MB` |
| **Camera Cycle (Steps 1–2)** | `02` | `675` | `3,348,070` | — | — | `669` vis / `541` culled | `543,224` | `40.1` / `39.2` | — |
| **Camera Cycle (Steps 3–4)** | `02` | `476` | `3,212,092` | — | — | `471` vis / `716` culled | `543,224` | `68.3` / `63.3` | — |
| **Camera Wheel Zoom In** | `02` | `461` | `3,085,356` | — | — | `456` vis | — | `12.9` / `11.7` | — |
| **Camera Wheel Zoom Out** | `02` | `489` | `3,237,872` | — | — | `483` vis | — | `10.8` / `10.0` | — |
| **Match Restart — Before** | `03` | `675` | `3,348,070` | `489` | `143` | — | — | — | `61.04 MB` |
| **Match Restart — After** | `03` | `648` | `3,210,394` | **`503` (+14)** | `143` | — | — | — | `61.04 MB` |
| **Preset: `low`** (`DPR 0.75`) | `03` | `674` | `3,348,070` | `488` | `143` | — | — | — | `61.04 MB` |
| **Preset: `medium`** (`DPR 0.85`) | `03` | `675` | `3,348,070` | `489` | `143` | — | — | — | `61.04 MB` |
| **Preset: `high`** (`DPR 0.85`) | `03` | `675` | `3,348,070` | `489` | `143` | — | — | — | `61.04 MB` |
| **Compact Mobile (`844×390`)** | `03` | **`717`** | **`3,570,680`** | **`513`** | `142` | — | — | — | `61.04 MB` |

**Visibility / Batch Details (`kampala_compound` Home & 2v2):**
- Active instanced batches: `359` (`145` culled)
- Grass chunks: `113` total (`57` visible, `56` culled); `1,422` / `2,270` clumps rendered (`~26,486` approx tris)
- Tree batches: `176` total (`105` visible, `71` culled)
- Hair coil total instances: `1,037` (lobby/2v2) / `480` (Solo)
- Console warnings (`01`): `THREE.Material: parameter 'normalMap' has value of undefined.` (**×8**), `THREE.Material: parameter 'normalScale' has value of undefined.` (**×8**)
- Subsystem CPU snapshot (`01` steady tick): `engine: 0 ms`, `courtSync: 0.3 ms` (`avg: 8.96`), `charUpdate: 0.7 ms` (`avg: 3.31`), `worldEnvUpdate: 0 ms` (`avg: 0.08`), `windUpdate: 0 ms` (`avg: 0.08`), `cameraControls: 0.1 ms`, `calloutOverlay: 0.1 ms`
- `phase2Counters` (`01`): `syncVenueAtmosphereCalls: 4`, `applyAtmosphereCalls: 1`, `terrainWetness.materialWrites: 1`, `court.boardRedraws: 1`, `puddleRebuilds: 1`, `aimArcRecomputes: 0` (good — low churn during idle lobby)

### 7.3 Top Triangle Batches (`01_startup_home_chars.json`, `kampala_compound`)

| Batch Name | Instances | Tris / Inst | Total Tris | In Frustum | Cast Shadow |
| --- | ---: | ---: | ---: | --- | --- |
| `Afro3DCoils` | `449` | `600` | **`269,400`** | `true` | `false` |
| `PuffsCoils` | `230` | `600` | **`138,000`** | `true` | `false` |
| `FadeCoils` | `172` | `600` | **`103,200`** | `true` | `false` |
| `FarWorldPine_V1_E_P1` | `20` | `4,896` | `97,920` | `true` | `false` |
| `FarWorldPine_V1_W_P1` | `19` | `4,896` | `93,024` | `true` | `false` |
| `FarWorldPine_V3_W_P1` | `19` | `4,896` | `93,024` | `true` | `false` |
| `FarWorldPine_V0_E_P1` | `17` | `4,896` | `83,232` | `true` | `false` |
| `FarWorldPine_V0_W_P1` | `17` | `4,896` | `83,232` | `true` | `false` |
| `FarWorldPine_V2_N_P1` | `15` | `4,896` | `73,440` | `true` | `false` |
| `FarWorldPine_V0_N_P1` | `14` | `4,896` | `68,544` | `true` | `false` |
| `FarWorldPine_V3_E_P1` | `14` | `4,896` | `68,544` | `true` | `false` |
| `FarWorldPine_V2_E_P1` | `14` | `4,896` | `68,544` | `true` | `false` |
| `FarWorldPine_V3_N_P1` | `13` | `4,896` | `63,648` | `true` | `false` |
| `FarWorldBroadleaf_V0_W_P1` | `7` | `7,776` | `54,432` | `true` | `false` |
| `FarWorldPine_V2_W_P1` | `11` | `4,896` | `53,856` | `true` | `false` |
| `FarWorldPine_V1_N_P1` | `11` | `4,896` | `53,856` | `true` | `false` |
| `FarWorldSapling_V1_N_P1` | `10` | `4,896` | `48,960` | `true` | `false` |
| `FarWorldSapling_V2_S_P1` | `10` | `4,896` | `48,960` | `true` | `false` |

- **Top 3 hair coil batches alone:** **`510,600` tris** (total character hair LOD0 = **`543,224` tris**).
- **Top 15 visible far-world tree/sapling batches alone:** **`1,053,216` tris** (`900,864` pines + `54,432` broadleaf + `97,920` saplings).
- **Grass (`~26,486–27,692` tris)** is **<1%** of total triangle count — not a primary bottleneck.

### 7.4 Scenarios Still Incomplete *(Require Real Browser Capture)*

| Scenario | Status | Reason in Headless Capture |
| --- | --- | --- |
| **Digital 5/10 gameplay** | **Incomplete** | Quick Match dialog intercepted click (`digital_gameplay_error` in `02` & `03`). |
| **Scene transitions (other 4 worlds)** | **Incomplete** | World picker tab buttons (`Primary Schoolyard`, `Entebbe Lakeside`, `Trading Centre`, `Ndere`, `Kampala`) were not matched under default tab in `03`. |
| **SPA route disposal (`/play → / → /play`)** | **Incomplete** | `Sonko Home` button timed out under overlay in `03`; `sceneDisposeCount` stayed `0`. (Full reload ×2 stayed flat at `61.04 MB`, `489` geos, `143` tex.) |
| **Real hardware GPU FPS / 1% low / spikes** | **Incomplete** | Container lacks hardware GPU; `frameStats` had `sampleCount: 1`. |
| **Shadows ON (`Medium`/`High`) cost** | **Incomplete** | `isSoftwareGl: true` forced `shadowMapEnabled: false` across all presets. |

---

## 8. Confirmed Bottlenecks vs. Theoretical Risks

### A. Confirmed Bottlenecks *(Direct Runtime Evidence)*
1. **Extreme per-frame triangle count (`3.09M–3.57M` tris, shadows OFF):** Dominated by:
   - **Far-world trees & saplings** (`4,896–7,776` tris/instance; `>1.05M` tris in top 15 visible batches alone).
   - **3D procedural hair coils locked at LOD 0** (`543,224` tris across 4 actors; `1,037` coil instances on lobby/2v2; `transitionCount: 0` even at `7.2 m`).
2. **Severe procedural character generation time (`32.54 s` combined on container CPU):**
   - `namukasa` (`16.84 s`, `115` meshes) and `ssemakula` (`13.19 s`, `279,224` hair tris) represent **92.3%** of total actor build time.
   - `98.4%` of build time is mesh/hair generation (`32,023.8 ms`), not appearance (`500.9 ms`) or rigging (`12.2 ms`).
3. **High active mesh & draw-call count:** `624–717` draw calls (`717` on compact mobile `844×390`), `1,210` active meshes (`669` visible), `359` instanced batches (`145` culled).
4. **Slow cold startup & time-to-ready (software GL):** `13.8 s` scene init / `18.1 s` first frame / `36.3 s` ready (`52.0 s` wall-to-all-ready) on desktop cold start; `7.7–7.9 s` scene init / `28.5–30.3 s` ready on warm reload.
5. **Minor geometry delta on match restart (`+14` geometries):** `geos: 489 → 503` after `Menu → PLAY SONKO` (`tex: 143` and `heapMB: 61.04` stayed unchanged). Verify whether these are cached UI/court geometries or a small leak.
6. **Material parameter warnings (`×16`):** `THREE.Material: parameter 'normalMap' / 'normalScale' has value of undefined` logged 8 times each during mount.
7. **Instrumentation bug discovered in `frameStats` single-sample window:** Polling before collecting multiple frames reported `sampleCount: 1` / `625–667 FPS` in `01`/`02` while actual tick CPU was `10–68 ms`. Requires minimum-sample filtering / sustained capture verification before quoting live FPS from snapshots.

### B. Measured Static Build Facts *(Verified Post PF-00R / PF-01B)*
| Item | Measured Value |
| --- | --- |
| **Production JS bundle (`vite build`)** | Single chunk **`3,403.80 kB`** (gzip **`944.06 kB`**) post-PF-01B (`3,374.84 kB` pre-PF-01B) |
| **Production CSS (`vite build`)** | **`152.40 kB`** (gzip **`21.11 kB`**) |
| **PWA precache (36 entries)** | **`12,400.33 KiB`** |
| **Total `dist/` size** | **`35M`** (includes `14M` `dist/assets/aistudio/` copied from `public/assets/aistudio/`, excluded from Workbox precache) |
| **Largest source directories (`src/`)** | `src/assets` `9.71 MB` (10 JPGs), `src/scene3d` `1.63 MB`, `src/components` `0.94 MB`, `src/game` `0.45 MB`, `src/pages` `0.12 MB` |
| **Textures (`public/assets/textures`)** | `347 KB` |

### C. Theoretical / Android WebView Risks *(Not Yet Directly Profiled on Device)*
1. **JS parse/compile latency** from the single `3.40 MB` JS chunk on budget ARM CPUs inside Android WebView.
2. **Tile-based mobile GPU bottlenecks** (Mali/Adreno low-tier/PowerVR): vertex shading load from `3.3–3.57M` tris, `PCFShadowMap` traversal when shadows are ON (`Medium`/`High`), overdraw from transparent layers.
3. **Hidden native/VRAM memory:** 10 bundled courtyard JPGs (`9.71 MB` compressed, larger decoded) + procedural canvas PBR textures + `489–513` geometries are invisible to `performance.memory`.
4. **Capacitor APK/AAB bloat:** `public/assets/aistudio/` (`14M`) should be excluded from production/native builds.
5. **Thermal throttling & memory-pressure kills** on WebView if SPA dispose (`sceneDisposeCount`) fails to release geometries/textures across transitions.
6. **Hardware detection variance:** Mid-range Android phones reporting `deviceMemory > 4` can still thermal-throttle under `>3M` tris.

---

## 9. How to Complete the Remaining Real-Hardware Captures

Open the preview URL with **`?perf=1`** appended on both **desktop Chrome** and a **physical Android phone** (via Chrome / `chrome://inspect`):
- **Development Preview:** `https://ais-dev-di2uqislwxi3lxjam4u5mm-245243396200.europe-west2.run.app/play?perf=1`
- **Shared Preview:** `https://ais-pre-di2uqislwxi3lxjam4u5mm-245243396200.europe-west2.run.app/play?perf=1`

Steps (using the **SONKO PERF (PF-01B)** overlay at top-left):
1. Select **scenario** → click **Start Capture** → run action for **10–20 seconds** (ensures `sampleCount >> 1` for real FPS, 1% low, p95/p99, spikes) → click **Stop**.
2. Priority captures missing from headless run:
   - **Digital 5/10 gameplay** (VS Bot, 20 s).
   - **All 5 worlds** (`kampala_compound`, Primary Schoolyard, Entebbe Lakeside, Trading Centre, Ndere Night Yard).
   - **Graphics presets (`low` / `medium` / `high`)** on hardware GPU (measures real shadow-map cost).
   - **SPA route disposal:** `/play?perf=1` → `/` → `/play?perf=1` (3×), verify `sceneDisposeCount`, `geometries`, `textures`, and JS heap.
3. Click **Export JSON** (or **Copy JSON**) and share the exported `.json` file for baseline archival.
4. Click **Off** in the panel to disable the overlay.

---

## 10. Recommended Future Optimizations *(NOT Implemented — Awaiting Approval)*

Ranked by measured impact from the real runtime baseline:

1. **Decimate / add distance LOD to Far-World trees & saplings** (`>1.05M` tris in top 15 visible batches; `4,896–7,776` tris/instance for distant background silhouettes).
2. **Fix/tighten 3D hair coil LOD thresholds & coil density** (`543,224` hair tris locked at LOD 0 even at `3.0–7.2 m`; `ssemakula` alone is `279,224` hair tris and `13.2 s` build time).
3. **Investigate & optimize `namukasa` (`16.8 s`, `115` meshes) and `ssemakula` (`13.2 s`) procedural generation** — cache/memoize or precompute geometry buffers, and plan comparison against the future Hybrid Procedural Character Engine.
4. **Fix `frameStats` single-sample artifact in `perfInstrumentation.ts`** before relying on live panel badge FPS numbers (require multi-frame sampling window; distinguish rAF pacing from CPU tick cost).
5. **Audit the `+14` geometry delta on match restart** (`489 → 503`) and complete SPA disposal verification (`sceneDisposeCount`, `geometries`, `textures`).
6. **Clean up `normalMap: undefined` / `normalScale: undefined` warnings** (`×8` each on mount).
7. **Route-level & world-level code splitting** (split `/play`, Creator Studio/AssetManager, non-active worlds, `three` vendor chunk) and **exclude `public/assets/aistudio/` (`14M`)** from production/Capacitor bundles.
8. **Reduce draw calls on compact mobile** (`717` calls at `844×390`) via static mesh merging/instancing of repeated props and architectural parts.

---

## 11. PF-01C, PF-01D & PF-01E Closure Summary *(Functional Integrity, Lifecycle & Consolidated Acceptance)*

### PF-01C — Digital 5/10 Regression Suite
- Added separate Digital regression test suite: **`tests/digitalGameplay.test.ts`** (`npm run test:digital`, now registered in `AGENTS.md` Section 6 and Section 9).
- Covers: 5- & 10-square court geometry, aim power/distance inverse, stone landing & backward House claim evaluation, hop sequences (single/double/stone skip/own-house rest/rival skip/home pickup), difficulty & 8-modifier sanitization/stacking, match initialization (`SOLO`, `TWO_PLAYER`, `TEAM_2V2`, `VS_BOT`), throwing/charging/min-hold/cancel/pause/window-blur sync, valid & invalid actions, full clean round & scoring, turn progression on foul, `three_lives` loss condition, mid-court House claim & 5-square victory, `computeMatchRewards` integration, `restartGame()` / `returnToTitle()` reset, and `dispose()`.
- **Minor sync bug fixed:** `Sonko3DGameEngine.handleWindowBlur()` previously cleared `this.isCharging = false` without calling `this.pushHud(true)`, leaving the HUD stale when blurring mid-charge. Fixed without altering gameplay rules.

### PF-01D — Resource Lifecycle, `normalMap` Warnings & Geometry Delta
- **`normalMap` / `normalScale` `undefined` warnings (×8 each in `01_startup_home_chars.json`):** Fixed in `src/scene3d/ugandanFlora.ts` `makeSpriteMat()` by conditionally spreading `normalMap` and `normalScale` only when `normalMap` is non-null.
- **`489 → 503` (+14) geometry delta on match restart (`03_worlds_presets_multi.json`):** Verified as **expected Three.js lazy GPU upload** rather than a leak from `startGame()`/`restartGame()`. `Sonko3DGameEngine.startGame()`/`restartGame()` allocate zero Three.js objects; `renderer.info.memory.geometries` increments on first visible render of pre-allocated `TITLE_MENU` meshes when transitioning to `PLAYING`.
- **Confirmed unmount disposal defects fixed in `src/scene3d/sonkoCourt3D.ts`:** `padAlphaTex` and `fireflyMat` are now stored and disposed inside `SonkoCourt3D.dispose()`.

### PF-01E — Consolidated Engineering Acceptance
- **Custom stone resource ownership resolved (`modelLoader.ts`, `sonkoCourt3D.ts`, `glbCharacterController.ts`, `ugandanCompoundScene.ts`):** Added `cloneObjectWithOwnedResources()` so `SonkoCourt3D` (`customStoneNode`) and `GLBCharacterController` (`customHandStoneTemplate`) each own independent clones of non-shared geometries, materials, and textures while keeping server cache resources safe and disposing the transient `wrapper` immediately via `disposeLoadedModel(wrapper)`. `GLBCharacterController.clearSlot()` detaches `CustomHandStone` before slot disposal so clearing one actor does not dispose sibling hand-stone resources, and both `SonkoCourt3D.dispose()` and `GLBCharacterController.dispose()` deterministically clean up their custom stone nodes/templates.
- **FPS & stall integrity finalized (`perfInstrumentation.ts`, `PerfDiagnosticsPanel.tsx`):**
  - Basic live FPS (`currentFps`, `avgFps`) requires `>= 10` valid frame samples (`MIN_FPS_SAMPLE_COUNT = 10`).
  - Percentile & tail metrics (`p50FrameMs`, `p95FrameMs`, `p99FrameMs`, `low1PercentFps`) require `>= 30` valid frame samples (`MIN_PERCENTILE_SAMPLE_COUNT = 30`, exposed via `sufficientPercentileSamples`).
  - Long frame stalls are explicitly counted and reported via `stallsOver250ms` (`>250 ms`), `longStallsOver2000ms` (`>2,000 ms`), `droppedSamples` (`>10,000 ms`), and `maxObservedDeltaMs`.
- **PF-02 Optimization Plan published:** See [`PERFORMANCE_OPTIMIZATION_PLAN.md`](./PERFORMANCE_OPTIMIZATION_PLAN.md) (`PF-02A` through `PF-02E`), preserving the Hybrid Procedural Character Engine and Capacitor Android roadmap.

### Remaining Unverified Items *(External Hardware Browser Capture Needed)*
- Live graphical repeated-restart (`PLAYING → restart → PLAYING`) and SPA route disposal (`/play → / → /play`) in a browser (`sceneDisposeCount`, `geometries`, `textures`, JS heap) could not be re-run inside this container because headless Chromium / Playwright browser binaries are unavailable in the current container snapshot (`/usr/bin/chromium` missing; `/root/.cache/ms-playwright` empty).
- Real desktop GPU and physical Android WebView FPS, frame pacing, and shadow-enabled (`medium`/`high`) measurements remain pending external device capture (`?perf=1`).
- `PF-01B` raw benchmark JSON files (`docs/technical/benchmarks/pf01b/*.json`) are preserved unmodified.

---

## 12. PF-02A — Environment Rendering Optimization Results *(Headless Scene-Graph Audit)*

> **Status:** **Implemented (`PF-02A`).** Character runtime (`PF-02B`), code splitting (`PF-02C`), production packaging (`PF-02D`), and hardware GPU acceptance (`PF-02E`) remain untouched.
> **Measurement Scope:** Headless Node.js (`tsx`) scene-graph audit with stubbed 2D `<canvas>`/`Image` APIs (`shadowsEnabled: false` startup matching `PF-01B`, **no** camera frustum culling applied). Headless Chromium / Playwright binaries are unavailable in this container, so **no WebGL/GPU FPS, `1% low`, `p95`, or live frustum-culled `renderer.info.render.calls` values are claimed here**.

### 12.1 Key Architectural Changes
- **Far-world vegetation LOD (`proceduralBiomeCover.ts`, `distantWorld.ts`, `pineForestEnvironment.ts`, `worldEnvironments.ts`):**
  - Added 3-tier `LOD0` / `LOD1` / `LOD2` prototypes for pines and East African oaks (`lod1` ~420–540 tris, `lod2` ~105–125 tris), marking shared cache resources with `markAsSharedResource`.
  - Split `FAR_WORLD_BIOME` mature pines & broadleaf at `52 m` (`lod1` inside with `66 m` / `76 m` hysteresis to `lod2`; `lod2` beyond `52 m` and for saplings).
  - Updated `distantWorld.ts` mid-perimeter oaks to `lod1`/`lod2` hysteresis (`66 m` / `76 m`) and horizon rings (`r = 54..150 m`) to `lod2`.
  - Wired `pineForest.update(camera.position)` and `distantWorld.update(camera.position)` in `ugandanCompoundScene.ts` `tick()`.
  - Adaptive `quadrant` / `hemisphere` / `all` flora chunking in `ugandanFlora.ts` and density-compacted grass sectoring in `proceduralBiomeCover.ts`.
- **Shared static batching & transform freezing (`src/scene3d/staticBatching.ts`):**
  - Added `batchStaticGroupByMaterial(group, options?)` (buckets by `(material.uuid, castShadow, receiveShadow)`, preserves `__noCastShadow` / `__noReceiveShadow` / `__orig*`, skips `InstancedMesh`, `SkinnedMesh`, multi-material arrays, and `__skipStaticBatch` subtrees, enforces vertex-color compatibility per `material.uuid` via `matNeedsVertexColors`, and tracks merged geometries for clean disposal).
  - Added `freezeStaticMatrices(root, skipSelf)` to freeze static `matrixAutoUpdate = false` while leaving dynamic rigs (`__dynamicMatrix`) active.
  - Applied across Kampala (`compoundArchitecture.ts` incl. 34-picket `InstancedMesh`, `compoundProps.ts`, `murramRoads.ts`, `terrain.ts`, `vegetation.ts`, `distantWorld.ts` neighbor homesteads, `worldEnvironments.ts` Kampala coop) and all 4 non-Kampala courtyards (`entebbeLakesideScene.ts`, `primarySchoolyardScene.ts`, `tradingCentreScene.ts`, `ndereFestivalScene.ts`).
  - Consolidated shared materials with per-vertex tint baking (`__bakeTintHex`) and canonicalized structural `castShadow`/`receiveShadow` flags before batching so shadows-OFF startup preserves proper caster/receiver splits.

### 12.2 Measured Headless Scene-Graph Audit *(360° Unculled, Shadows OFF Startup)*

#### Kampala Compound (`kampala_compound`) Subsystems
| Subsystem | Calls | Instanced Meshes (Instances) | Triangles | ON Cast / Recv | NaN Bounds | Frozen / Dynamic Nodes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `terrain` | `3` | `1` (`280`) | `56,384` | — (recv `2`) | `0` | `3` / `0` |
| `murramRoads` | `1` | `0` (`0`) | `9,304` | — (recv `1`) | `0` | `1` / `0` |
| `compoundArch` | `60` | `1` (`34`) | `9,088` | `27` / `26` | `0` | `69` / `0` |
| `compoundProps` | `11` | `0` (`0`) | `3,404` | `8` / `3` | `0` | `15` / `0` |
| `courtyardVeg` | `104` | `103` (`8,851`) | `202,962` | — | `0` | `110` / `0` |
| `distantWorld` | `53` | `26` (`282`) | `31,462` | — | `0` | `74` / `0` |
| `pineForest` | `80` | `74` (`1,551`) | `203,412` | — | `0` | `106` / `0` |
| `worldEnv(kampala)` | `24` | `0` (`0`) | `1,104` | `22` / `22` | `0` | `25` / `4` |
| **Total (360° Unculled Environment)** | **`336`** | **`205` (`10,998`)** | **`517,120`** | — | **`0`** | **`403` / `4`** |

*(Comparison vs `PF-01B` baseline: baseline top 15 visible far-world tree/sapling batches alone totaled **`1,053,216` tris**, and total rendered environment + court + sky was `~2.52M` tris after excluding `830,976` character tris. Under `PF-02A`, **far-world trees/saplings/broadleaf + distant oaks** measure **`52,110` tris** across all 360° at `(0,0,0)` — a **`95.1%` reduction** vs the PF-01B top-15 tree sum and well under the `<= 250,000` target.)*

#### Far-World LOD & Hysteresis Sweep (`pineForest` + `distantWorld`)
| Camera Position | `pineForest` Calls / Tris (Trees) | `distantWorld` Calls / Tris (Trees) | Combined Tree Tris | Duplicate Visible LOD Pairs |
| --- | ---: | ---: | ---: | ---: |
| `(0, 0, 0)` | `80` / `203,412` (`42,456`) | `53` / `31,462` (`9,654`) | **`52,110`** | **`0`** |
| `(0, 0, 68)` | `80` / `194,950` (`33,994`) | `53` / `30,030` (`8,222`) | **`42,216`** | **`0`** |
| `(0, 0, 80)` | `80` / `193,116` (`32,160`) | `53` / `30,030` (`8,222`) | **`40,382`** | **`0`** |
| `(0, 0, 60)` *(hysteresis hold)* | `80` / `193,116` (`32,160`) | `53` / `30,030` (`8,222`) | **`40,382`** | **`0`** |
| `(0, 0, 0)` *(return)* | `80` / `203,412` (`42,456`) | `53` / `31,462` (`9,654`) | **`52,110`** | **`0`** |

#### All Other Courtyards *(360° Unculled, Shadows OFF Startup → ON → OFF → ON)*
| Courtyard | Calls | Instanced (Instances) | Triangles | OFF Cast / ON Cast / ON Recv | Shadow Drift (`offDiff`/`onDiff`) | NaN Bounds | Frozen / Dynamic | Notes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| `entebbeLakeside` | `71` | `49` (`3,994`) | `115,916` | `0` / `9` / `24` | `0` / `0` | `0` | `77` / `2` | `EntebbeHorizonClouds` & `EntebbeSeseFishingBoat` kept `matrixAutoUpdate=true` |
| `primarySchoolyard` | `115` | `58` (`3,998`) | `106,568` | `0` / `19` / `46` | `0` / `0` | `0` | `124` / `1` | Multi-material `nbBody` (`6` mats) & `tirePivot` preserved |
| `tradingCentre` | `128` | `48` (`3,065`) | `79,142` | `0` / `28` / `32` | `0` / `0` | `0` | `147` / `3` | `3` animated hens kept `matrixAutoUpdate=true` |
| `ndereFestival` | `74` | `38` (`1,885`) | `57,280` | `0` / `10` / `21` | `0` / `0` | `0` | `81` / `5` | `flameConeA/B`, `sparkPoints`, `2` lights kept `matrixAutoUpdate=true` |

- **Shadow Roundtrip Integrity:** `offDiff=0` and `onDiff=0` across `compoundArch`, `compoundProps`, `worldEnv(kampala)`, `entebbeLakeside`, `primarySchoolyard`, `tradingCentre`, and `ndereFestival`.
- **Disposal Verification:** All rigs disposed without error; Kampala `compoundArch` released `32` extra merged/instanced geometries, `1` extra material, and `17` extra textures cleanly.
- **Unverified (Pending Real Browser/GPU Capture):** In-frustum WebGL `renderer.info.render.calls` (with active camera frustum culling + court/characters), real desktop/Android FPS, `1% low`, `p95`, shadow-map GPU cost, visual screenshot comparisons, and live SPA `/play -> / -> /play` disposal remain unmeasured in this headless container.

---

## 13. SCE-01 — Hybrid Character Foundation & Namukasa Prototype *(PF-02B Integration)*

> **Status:** **Implemented (`SCE-01`, Namukasa prototype ONLY).** Opt-in via `/studio?compare=namukasa` and `/play?hybrid=namukasa`. Default `/play` keeps all 4 legacy procedural characters unchanged until visual review.
> **Measurement Scope:** Headless Node.js (`tsx` + `@gltf-transform/core` + `meshoptimizer`) asset/pipeline audit. **Browser GPU FPS, real WebGL decode/upload time, live shadow cost, and visual screenshot comparisons remain unmeasured in this container.**

### 13.1 Legacy Procedural Namukasa vs. Hybrid Ara 3D Gen Namukasa

| Metric | Legacy Procedural Namukasa (`PF-01B` Baseline) | Hybrid `gameplay` GLB (`low`, 512px WebP, Meshopt) | Hybrid `studio` GLB (`medium`, 1024px WebP, Meshopt) | Delta (`gameplay` vs Legacy) |
| --- | ---: | ---: | ---: | ---: |
| **Total Triangles** | `106,880` (`91,744` body + `15,136` hair) | **`26,934`** *(budget: 25k–50k)* | **`47,822`** *(budget: <=65k)* | **`-74.8%`** |
| **Hair Triangles** | `15,136` | **`5,518`** *(budget: <=8k)* | **`5,518`** *(budget: <=15k)* | **`-63.5%`** |
| **glTF Meshes / Primitives** | `115` meshes | **`1`** mesh (`14` primitives) | **`1`** mesh (`15` primitives) | **`-99.1%` meshes** |
| **Bones (Skeleton)** | `19` | `29` Mixamo bones (`19` mapped) | `29` Mixamo bones (`19` mapped) | Compatible |
| **Morph Targets** | Built-in procedural | `34` ARKit + viseme blendshapes | `34` ARKit + viseme blendshapes | Exact match |
| **Materials / Textures** | `19` mats | `14` mats / `16` WebP (`512×512`) | `15` mats / `16` WebP (`512–1024px`) | Optimized |
| **Embedded Animations** | `0` (procedural clips) | `0` (reuses `characterAnimations.ts`) | `0` (reuses `characterAnimations.ts`) | Zero CMU mocap |
| **Source → Optimized GLB** | Runtime procedural JS | `5,958 KB` → **`1,118 KB`** (`18.8%`) | `7,035 KB` → **`1,633 KB`** (`23.2%`) | **`-81.2%` / `-76.8%`** |
| **Offline Build Time (Node)** | `16,840.8 ms` *(runtime browser CPU!)* | `4,680 ms` gen + `3,514 ms` opt *(build-time only)* | `5,080 ms` gen + `5,801 ms` opt *(build-time only)* | Zero runtime generation |

### 13.2 Key Primitive Breakdown (`namukasa_gameplay.glb` / `namukasa_studio.glb`)
- `Skin`: `2,560` / `22,134` tris
- `Ankara gown` + `Flutter sleeves`: `7,172` / `7,172` tris
- `Hair` (`braid01`): `5,518` / `5,518` tris
- `Teeth`: `7,120` / `7,120` tris *(optimization candidate for future pass — 26% of gameplay tris)*
- `Sandal soles` + `Sandal straps`: `1,816` / `1,816` tris
- `Skin details`, `Eyes`, `Eyebrows`, `Eyelashes`, `Tongue`, `Briefs` (+ `Mouth` in studio): remainder

### 13.3 Dependency & Asset Hygiene
- `ara3d@0.31.0` (`11.1 MB`, MIT) and `ara3d-data@1.4.0` (`102.3 MB`, CC0 1.0) remain strictly in `devDependencies` (never bundled).
- `assets-src/characters/namukasa/` stays outside `public/`.
- Excluded from runtime: `lamejs.js` (LGPL-3.0), ONNX Runtime Web, Supertonic 3 (OpenRAIL-M), CMU mocap animations.
- See [`CHARACTER_ASSET_PROVENANCE.md`](./CHARACTER_ASSET_PROVENANCE.md) and [`../SONKO_HYBRID_CHARACTER_ENGINE_ARCHITECTURE.md`](../SONKO_HYBRID_CHARACTER_ENGINE_ARCHITECTURE.md).

---

## 14. SCE-02 — Cinematic Character Art Direction & Asset Optimization *(Namukasa ONLY)*

> **Status:** **Implemented (`SCE-02`, Namukasa ONLY).** Opt-in via `/studio?compare=namukasa` and `/play?hybrid=namukasa`. All prior `PF-01`, `PF-02A`, and `SCE-01` records above are preserved unchanged.
> **Primitive vs. Morph Reconciliation:** SCE-01 narrative text occasionally conflated `34` with primitives; actual glTF geometry carries **`14` primitives** (`gameplay`) / **`15` primitives** (`studio`) on Outfit A, and **`34` morph targets** (ARKit expressions + visemes) per primitive.

### 14.1 Refined Outfit & Teeth Simplification Summary

| Outfit (`Namukasa`) | Gameplay Size / Tris (`512px` WebP) | Studio Size / Tris (`1024px` WebP) | Teeth Simplification | Prims (G/S) | Morphs / Bones |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Modern Kitenge** (`peplum_top` + `pencil_skirt_midi` + `sandals`) | `1,113 KB` / **`17,058`** *(+ hair ~1.5–3.5k)* | `1,606 KB` / **`37,117`** | `7,120 → 1,210` (`-83.0%`) | `14 / 15` | `34 / 29` |
| **Contemporary Casual** (`oversized_tee` + `baggy_jeans` + `sneakers`) | `1,046 KB` / **`28,833`** *(+ hair)* | `1,571 KB` / **`44,113`** | `7,120 → 1,209` (`-83.0%`) | `18 / 19` | `34 / 29` |
| **Courtyard Active** (`football_shirt #7` + `resort_shorts` + `sneakers`) | `980 KB` / **`25,298`** *(+ hair)* | `1,406 KB` / **`42,241`** | `7,120 → 1,210` (`-83.0%`) | `20 / 21` | `34 / 29` |

- **Teeth optimization:** Reduced **`5,910–5,911` triangles per outfit** (`err <= 0.00091`) via `MeshoptSimplifier.simplify` index replacement while keeping **all 34 morph targets** index-aligned.
- **Skin calibration:** Exported `skinBaseColorFactor = [1, 1, 1, 1]` across all 6 GLBs (eliminating SCE-01 double-darkening); runtime matte-satin `roughness >= 0.94 * roughnessMap`, `metalness: 0`.
- **Reusable hair system:** 4 selectable scalp-conforming African styles (`cornrows`, `afro_puffs`, `braided_ponytail`, `short_afro`) attached to `Head` bone with functional `LOD0`/`LOD1` and shared canvas PBR maps (`<= 8,000` tris budget).
- **Live browser telemetry limitation:** Headless container has no hardware GPU or screenshot capture; real `renderer.info.render.calls` and `triangles` are wired live into `/studio?compare=namukasa` -> *Metrics & LOD* for owner inspection.

---

## 15. SCE-02R — Focused Creative Corrections *(Namukasa ONLY)*

> **Status:** **Implemented (`SCE-02R`, Namukasa ONLY).** Prior `PF-01`, `PF-02A`, `SCE-01`, and `SCE-02` records remain intact above.

### 15.1 Regenerated Outfit A & Hair LOD Geometry
| Asset / Hairstyle | `gameplay` / `LOD1` | `studio` / `LOD0` | Key Change / Guarantee |
| --- | ---: | ---: | --- |
| **Modern Kitenge** (`school_shirt` + `wrapper_knee`) | `975 KB` / **`16,113`** tris (`20` prims) | `1,524 KB` / **`38,390`** tris (`21` prims) | Youthful short-sleeve + knee-length Ankara wrap; `eyes: 'darkbrown'` |
| **Neat Cornrows** (`cornrows`) | **`952`** tris | **`2,752`** tris | `frontMinY(z>0.025) = 0.088 m`, **`0` face hits** |
| **Afro Puffs** (`afro_puffs`) | **`1,620`** tris | **`3,724`** tris | Multi-lobe organic puffs + root cuffs, **`0` face hits** |
| **Braided Ponytail** (`braided_ponytail`) | **`1,152`** tris | **`3,068`** tris | Raised hairline + proud crown ridges, **`0` face hits** |
| **Natural Short Afro** (`short_afro`) | **`624`** tris | **`1,502`** tris | High-framed organic coil crown, **`0` face hits** |

### 15.2 Character-Only vs. Full Compare Scene Draw-Call Reporting
- Prior `SCE-02` screenshots reported **`187–195` total WebGL calls** from the full comparison scene (both Legacy Procedural Namukasa + Hybrid Namukasa + plinth + divider + shadow pass).
- `HybridCharacterCompareView.tsx` now separates **visible character-only draw calls** (`hybridDrawCalls` vs `legacyDrawCalls`) from the **full compare scene `renderer.info.render.calls`** inside both the top HUD readout and the *Metrics & LOD* table.
- **Unverified in headless container:** Hardware GPU frame time, real WebGL render call numbers (with active shadow pass), and visual PNG screenshots of the updated hairstyles/dress remain unverified in this headless container and require owner inspection at `/studio?compare=namukasa` and `/play?hybrid=namukasa`.



# WEF-02R — Living Village Terrain & Environmental Art Refinement Report

**Status:** Complete & ready for creative review (BAF-03 visual identity and Zone 0 placements 100% preserved).

## 1. Completed Work
- **Reusable Linear-PBR Terrain Surface System (`src/scene3d/terrainSurfaceSystem.ts`):**
  - Location-agnostic multi-layer PBR terrain shader (`createMultiLayerTerrainMaterial`) adoptable by future independent locations without inheriting Village Compound layout.
  - **Root-cause terrain washout fix:** The previous inline GLSL terrain shader used sRGB-range constants (`vec3(0.57, 0.27, 0.16)`, `vec3(0.28, 0.42, 0.16)`, etc.) directly inside a linear PBR pipeline, causing footpaths to render as pale peachy-beige and grass as milky pastel green outside Zone 0. All palette hex colors (`#466126` lush grass, `#737936` warm savanna grass, `#3E572C` calm distant hills, `#9D4F31` BAF-03 reddish-brown murram, `#B8744B` worn ochre-red footpath centers, `#763822` moist laterite edge, `#633522` exposed tilled cassava soil, `#3B2F21` dark organic canopy humus) now convert through `THREE.Color` to true linear RGB shader uniforms.
  - Multi-scale domain-rotated texture sampling + `GROUND_FBM_GLSL` break-up eliminates tiling grids and uniform ribbon paths; adds subtle gravel specks, organic frayed verges, roughness stratification (`0.85–0.96` dry, `0.38` wet rain response), and seamless BAF-03 Zone 0 `uCoreAlbedo`/`uCoreRough` blending.
  - **Reusable Polar Mesh + Exact Triangle Height Sampler** (`buildPolarTerrainWithExactSampler`): Guarantees `0.000000 m` height discrepancy between GPU rasterized triangles and CPU grounding queries.
- **Root-Cause Avatar Grounding Fix (Zero Arbitrary Vertical Offsets):**
  - **Cause A (Terrain chord error):** On the previous polar mesh, radial spacing reached `~4 m` beside Homestead B's steep yard embankment (`+2.35 m` rise in `6 m`), causing rendered triangles to sit up to `+0.410 m` **above** (knee-deep sinking) or `-0.422 m` **below** (floating) the analytical heightfield (`127` quads inside `r < 70 m` exceeded `8 cm` error).
  - **Fix A:** Widened yard-pad blend radii, matched `getYardPadTargetHeight` more closely to the natural rolling hill grade (`0.68 -> 0.90`, clamped `[-0.25, 3.6]`), refined radial ring distribution across Zones 0–2, and wired `MountedLocationInstance.heightAt` to `terrainBuild.sampleHeightAt` (`0.000000 m` vs `THREE.Raycaster` across both desktop and low-spec meshes).
  - **Cause B (Unregistered height evaluator):** `livingVillageHeightAt` was not registered with `registerPlaceHeightEvaluator('kampala_compound', ...)`, so callers of `activeGroundHeightAt(x, z)` fell back to the legacy Kampala heightfield (up to `2.24 m` divergence outside Zone 0). Registered in `src/scene3d/locationAdapters.ts` (`0.000000 m` error).
- **Village Splat, Landscape Composition & Organic Variation (`src/scene3d/livingVillageCompound.ts`):**
  - Upgraded terrain splat map to **RGBA** (`384×384` desktop / `224×224` low-spec) driven from shared single-source-of-truth placement arrays:
    - `R` = swept red-murram courtyard, neighbor yards, and organic irregular footpaths
    - `G` = compacted worn ochre-red track centers & plaza/doorway wear
    - `B` = dark organic humus/mulch beneath all Zone 0/1 shade trees, *matooke* clumps, *lusuku* groves, pawpaws, and hedges
    - `A` = exposed dark reddish-brown tilled agricultural soil beneath all 6 cassava shamba beds
  - Increased far-hillside instanced agroforestry clustering with zero extra draw calls (`FarHills_CanopyTree`: `84 -> 96` desktop / `42 -> 48` low-spec; `FarHills_LusukuGrove`: `40 -> 48` desktop / `20 -> 24` low-spec) plus subtle per-instance `setColorAt` chlorophyll/warm-olive tint variation and wider scale/yaw spread.
  - Extended low-cost shared-geometry micro-scatter along East gate / Plaza / Borehole / *lusuku* edges (`Zone0_LateritePebbles`: `72 -> 112` desktop / `36 -> 56` low-spec; `Zone0_FallenBananaLeaves`: `35 -> 56` desktop / `18 -> 28` low-spec; all `castShadow = false`).
  - Zone 0 BAF-03 placements remain **100% exact and untouched**.
- **Atmosphere & Lighting (`src/scene3d/ugandanCompoundScene.ts`):**
  - Scoped subtle daylight calibration exclusively to `kampala_compound` (`morning` / `midday` / `afternoon`) with zero extra lights or post-processing: cool-natural Buganda sky-mist horizon blend (`#d8e2df` at `0.42`, hoisted `_villageMistTint` scratch `Color` for zero per-update GC), gentle `fogDensity` boost (`+0.00055`), balanced sun/fill/hemi separation for crisp contact shadows, and `exposure * 0.96`. Other four locations are completely unaffected.

## 2. Files Changed
- **Created:** `src/scene3d/terrainSurfaceSystem.ts`
- **Modified:** `src/scene3d/livingVillageCompound.ts`
- **Modified:** `src/scene3d/locationAdapters.ts`
- **Modified:** `src/scene3d/ugandanCompoundScene.ts`
- **Created:** `docs/technical/WEF_02R_REFINEMENT_REPORT.md`

## 3. Existing Functionality Affected
- `kampala_compound` terrain, yard-pad transitions, avatar/prop grounding, flora clustering, and daylight atmosphere.
- Shared `activeGroundHeightAt` registry for `kampala_compound` now accurately returns `livingVillageHeightAt`.
- Unchanged: Zone 0 BAF-03 geometry & placements, court rules/physics (`src/game/architecture/`, `src/game/traditional/`, `courtLayout.ts`, `difficulty.ts`, `server.ts`), all 56 GLB packages (`assets-src/blender-prototype/baf03-compound/`, `public/assets/worlds/`), other 4 locations, and UI.

## 4. Measured Metrics (Before → After)
| Metric | Before | After |
| --- | --- | --- |
| `activeGroundHeightAt` vs `livingVillageHeightAt` max error | up to `2.24 m` | **`0.000000 m`** |
| Avatar sampler vs rendered mesh (`THREE.Raycaster`) max error | `+0.410 m` / `-0.422 m` (desktop) | **`0.000000 m`** (desktop & low-spec) |
| Homestead B East slope (`r = 32 -> 40 m`) | `+2.35 m` steep rise | `+1.36 m` gentle rolling rise |
| Desktop terrain mesh (`angularSegs × radialRings`) | `96 × 36` (`3,457` verts) | `104 × 44` (`4,577` verts / `9,048` tris) |
| Low-spec terrain mesh | `56 × 22` (`1,233` verts) | `64 × 28` (`1,793` verts / `3,520` tris) |
| Splat texture resolution | RGB `320×320` / `192×192` | RGBA `384×384` / `224×224` |
| Far-hillside `InstancedMesh` draw-call count | 2 GLB sets (unchanged) | 2 GLB sets (unchanged) |
| GLB asset payload (`kampala_compound`) | `2,641 KB` (56 GLBs) | `2,641 KB` (56 GLBs, unchanged) |

## 5. Verification Executed
- **Automated Test Suites (all exit 0):**
  - `npm run test:geometry` — PASS
  - `npm run test:ordinary` — PASS
  - `npm run test:ready` — PASS
  - `npm run test:match` — PASS
  - `npm run test:experience` — PASS
  - `npm run test:digital` — PASS
  - `npx tsx tests/wefFoundation.test.ts` — PASS (all 8 suites)
- **Type-check & Build:**
  - `lint_applet` (`tsc --noEmit`) — PASS
  - `compile_applet` (`vite build`) — PASS
- **Unavailable Hardware Metrics:** Real-device GPU frame time (FPS), thermal throttling, and VRAM usage on physical Android / laptop GPUs cannot be measured inside this headless build container; please verify visually and for frame pacing in live browser / mobile testing.

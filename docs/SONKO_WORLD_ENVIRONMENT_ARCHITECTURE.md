# SONKO — World Environment Foundation Architecture (WEF)

> **Status:** `WEF-00` — **Architecture & Adoption Proposal (Pending Creative Director Approval)**  
> **Scope:** Evaluation, technical architecture, visual preservation contract, performance budgets, and phased roadmap (`WEF-00`–`WEF-06`). **Zero live runtime code has been altered; BAF-03 and all existing worlds remain intact.**  
> **Governing Standards:** [`AGENTS.md`](../AGENTS.md) · [`CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md`](./CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md) · [`SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md`](./SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md) · [`PERFORMANCE_OPTIMIZATION_PLAN.md`](./technical/PERFORMANCE_OPTIMIZATION_PLAN.md)

---

## 1. Executive Architectural Direction & Non-Negotiable Mandates

Following visual review of **BAF-03** (`Village Compound`, isolated inside SONKO Library), the Creative Director has established a clear architectural mandate for SONKO's next-generation 3D worlds:

1. **Adopt and Expand BAF-03 — Never Replace or Imitate It:**
   - **BAF-03 is NOT a candidate for replacement.** It remains an immutable baseline nucleus (`assets-src/blender-prototype/baf03-compound/` + `src/components/baf03CompoundGround.ts`).
   - Rather than copying BAF-03's look with an unrelated system, the next-generation **Village Compound** expands outward from the actual BAF-03 compound—building the surrounding living Ugandan village (*lusuku* banana shambas, murram lanes, neighboring homesteads, community gathering edges, and rolling Buganda hills) around it while preserving BAF-03's exact visual softness, palette, material calibration, and runtime efficiency.
2. **Retire the Existing Legacy Village Compound Only After Validation:**
   - Once the expanded BAF-03 Living Village passes visual acceptance and hardware/mobile performance gates (`PF-02E`), the legacy procedural Kampala compound (`compoundArchitecture.ts`, `vegetation.ts`, `compoundProps.ts`, `terrain.ts` inner/outer split, `pineForestEnvironment.ts`) will be cleanly retired—never before.
3. **Every Courtyard / Location Must Be Physically Independent:**
   - `Village Compound`, `Primary Schoolyard`, `Entebbe Lakeside`, `Trading Centre`, and `Ndere Festival` must **not** share one hidden courtyard geometry, shared Kampala ground heightfield (`groundHeightAt`), or identical camera rig disguised by peripheral props.
   - Locations may share underlying technology (loaders, wind injection, weather engine, PBR shader chunks, Python asset generator modules), **never** copy-pasted scene layouts.
4. **One Canonical World Per Location Across All Player Surfaces:**
   - **HOME**, **WORLD** (Courtyard Tour, Walk Exploration, Drone Exploration), **PLAY** (Traditional 9-Class & Digital 5/10), and **COMPETE** (Online 1v1, Tournaments) all operate inside the **same canonical 3D location**, separated strictly by camera framing, visibility/LOD budgets, and interaction rules.
5. **Gameplay & Performance Integrity Above All:**
   - Zero alterations to pure gameplay rules (`src/game/architecture/`, `src/game/traditional/`, Digital 5/10).
   - Smooth 60 FPS desktop / stable 30 FPS mobile & Capacitor Android WebView performance is a strict architectural gate.

---

## 2. BAF-03 Foundation Audit & Visual DNA Preservation Contract

All BAF-03 measurements below are **verified directly** from [`assets-src/blender-prototype/baf03-compound/benchmark_verification.json`](../assets-src/blender-prototype/baf03-compound/benchmark_verification.json), [`src/components/baf03CompoundGround.ts`](../src/components/baf03CompoundGround.ts), [`src/components/LibraryAssetPreview.tsx`](../src/components/LibraryAssetPreview.tsx), and [`docs/technical/BAF_03_ENVIRONMENTAL_BENCHMARK.md`](./technical/BAF_03_ENVIRONMENTAL_BENCHMARK.md).

### 2.1 Quantitative Asset & Payload Baseline

BAF-03 comprises **10 unique GLB assets** authored headlessly in `bpy 4.2.23 LTS` (Geometry Nodes + procedural NumPy PBR textures) and compressed with `@gltf-transform` (`dedup` + `prune` + `sharp` WebP + `quantize` + `meshopt`):

| Asset (`baf03-compound/*`) | Category | LOD0 Raw → Opt | LOD0 Tris | LOD1 Raw → Opt | LOD1 Tris | Height (Y) | Double-Sided Materials | Scene Clones |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `homestead-house` | Architecture | 4,022.6 → **139.7 KB** | 744 | 1,066.6 → **65.8 KB** | 636 | 4.56m | 0 (100% solid culled) | 1 |
| `timber-fence-module` | Architecture | 601.9 → **60.8 KB** | 312 | 165.3 → **27.5 KB** | 216 | 1.48m | 0 | 14 |
| `matooke-clump-a` | Vegetation | 1,727.8 → **128.4 KB** | 4,995 | 473.2 → **49.7 KB** | 1,607 | 5.10m | 1 (`MatookeLeafFoliage`) | 2 |
| `matooke-clump-b` | Vegetation | 1,676.8 → **110.2 KB** | 3,211 | 465.0 → **46.8 KB** | 1,338 | 4.22m | 1 (`MatookeLeafFoliage`) | 3 |
| `broadleaf-shade-a` | Vegetation | 1,635.3 → **86.6 KB** | 2,173 | 453.4 → **37.4 KB** | 977 | 7.35m | 1 (`BroadleafFoliage`) | 3 |
| `tropical-grass-cluster` | Vegetation | 86.5 → **19.2 KB** | 742 | 26.4 → **6.7 KB** | 175 | 0.53m | 3 (blades/stems/flowers) | 12 |
| `water-tank-polytank` | Props | 346.3 → **49.7 KB** | 816 | 102.3 → **24.9 KB** | 556 | 1.82m | 0 | 1 |
| `wooden-bench` | Props | 297.2 → **26.4 KB** | 440 | 77.7 → **9.8 KB** | 120 | 0.46m | 0 | 2 |
| `clay-water-pot` | Props | 155.9 → **16.2 KB** | 1,072 | 54.7 → **11.9 KB** | 692 | 0.67m | 0 | 1 |
| `jerrycan-pair` | Props | 44.2 → **15.0 KB** | 552 | 15.4 → **7.9 KB** | 168 | 0.44m | 0 | 1 |
| **Total (10 unique GLBs)** | **All** | **10,594.4 → 652.2 KB (6.2%)** | **15,057** | **2,900.0 → 288.6 KB (10.0%)** | **6,485** | — | **0 solid double-sided** | **40** *(39 props + 1 house)* |

*Note on actual instanced triangle total in `LibraryAssetPreview.tsx` (`BAF03_COMPOUND_PLACEMENTS`):* Cloning these 40 placements across the 10 cached bases yields **~45,000–52,000 geometry triangles** across the entire compound (vs `3,348,070` tris in `PF-01B` and `517,120` tris in `PF-02A` unculled Kampala). Zero NaN vertices exist across all 20 GLBs.

### 2.2 Texture, Shader, Ground & Lighting DNA

What makes BAF-03 feel noticeably **softer, warmer, and faster** than the legacy compound comes from five specific engineering choices:

1. **Calibrated Texture Budget (WebP + Dual Resolution):**
   - Albedo & roughness maps are generated procedurally and compressed to **`512×512` WebP (`q=82`) for LOD0** and **`256×256` WebP for LOD1**.
   - Normal maps are capped at **`256×256` WebP (`q=78`) for LOD0** and **`128×128` WebP for LOD1**.
   - Simple painted solids (`jerrycan-pair`, trim parts) use **0 image textures** (`baseColor` + calibrated roughness only), eliminating sampler overhead.
2. **Alpha-Cutout Foliage vs Solid Geometry Discipline:**
   - Every architectural wall, mabati roof, brick dado, timber beam, clay pot, and tank is strictly **single-sided opaque (`use_backface_culling = True`)**.
   - Only foliage cards (`MatookeLeafFoliage`, `BroadleafFoliage`, grass blades/flowers) use `ALPHA CLIP` (`alphaThreshold = 0.36`) instead of expensive alpha blending—avoiding overdraw sorting stalls on mobile GPUs.
3. **Swept Ugandan Murram Ground Stage (`src/components/baf03CompoundGround.ts`):**
   - **Single displaced mesh:** `28m × 28m` (`36 × 36` segments = **`2,592` triangles**), keeping the court pad centered at `(0.4, -0.2)` smoothly swept and flat while gently mounding edge verge ridges and tree root zones.
   - **Procedural 512px Canvas Albedo + Roughness (`4×4` repeat):** Layered terracotta murram tones (`#b65e3a` → `#6e311d`), sun-baked compacted court clearing, radial contact darkening beneath the homestead plinth (`x < -4.2, z < 1.5`), and organic leaf-litter/grass verges around the compound perimeter.
   - **Zero-Shadow Micro-Detail Instancing:** Up to **`72` tumbled laterite pebbles** (`IcosahedronGeometry(..., 0)`) and **`35` curled dry banana leaves** (`BufferGeometry`, curled profile), both using `THREE.InstancedMesh` with `castShadow = false` and `receiveShadow = true`.
4. **Lighting & Exposure Calibration (`src/scene3d/studioLightingPresets.ts`):**
   - Uses a clean **3-light + hemisphere** model without post-processing bloom/SSAO bloat:
     - **Kampala Morning:** Sky `#C9DCEB`, Hemi (`#E6F1FC` / `#9E6142`, `1.0`), Sun `#FFF4DF` (`2.25`), Fill `#CFE2F7` (`0.90`), Rim `#FFDDB0` (`0.65`), Exposure `1.02`.
     - **Sunlit Courtyard:** Sky `#B9D6EB`, Hemi (`#EBF5FF` / `#9D5333`, `1.05`), Sun `#FFF9EE` (`2.55`), Fill `#DCE9F7` (`0.85`), Rim `#FFDFBA` (`0.55`), Exposure `1.00`.
     - **Golden Hour:** Sky `#5C3A2C`, Hemi (`#FFD4B0` / `#6B3420`, `0.95`), Sun `#FFBC7B` (`2.45`), Fill `#B8C4E8` (`0.82`), Rim `#FFA45B` (`0.95`), Exposure `1.05`.
   - Warm terracotta ground bounce (`hemiGround`) lifts shadow undersides naturally so dark laterite earth and timber remain soft rather than muddy or black.
5. **Single-Load Asset Cloning:**
   - Each unique GLB is loaded **once**, normalized through `normalizeLoadedModelMaterials()`, and cloned (`base.clone(true)`), sharing `BufferGeometry` and `Material` instances so GPU buffer/VRAM overhead does not multiply with instance count.

### 2.3 Immutable Preservation Contract vs Parameterized Extension Rules

| Aspect | **Immutable in BAF-03 (Preserve Untouched)** | **Parameterized for Next-Gen Expansion (`WEF-01`+)** |
|---|---|---|
| **Reference Prototypes** | `assets-src/blender-prototype/baf03-compound/*` & `/api/dev/blender-prototypes` stay untouched inside SONKO Library. | Production worlds export from modular `scripts/blender/world/` generators into `public/assets/worlds/`. |
| **Core Homestead Nucleus** | House masonry/mabati/veranda identity, water tank, jerrycans, bench, *ensuwa* pot, *matooke* clumps A/B, broadleaf tree, grass tuft visual design. | Additional house variants (varying brick/limewash age, roof slope, L-plan/kitchen wing, shopfront kiosk) & flora species share the same texel scale and PBR range. |
| **Material Softness & Palette** | Single-sided matte plaster/brick/wood roughness (`0.65–0.92`), warm terracotta soil bounce, `ALPHA CLIP` foliage cutouts, no harsh metallic/plastic sheen. | Smooth radial distance fog & hemisphere tint transitions across daylight/weather without altering core soil/skin contrast. |
| **Ground & Court Integration** | Swept laterite murram clearing, pebble/dry-leaf instancing (`castShadow = false`), smooth contact shading under veranda & roots. | Replace fixed `28m × 28m` square patch with a seamless **multi-zone village heightfield terrain + blended horizon skirt** (`Zone 0` matches BAF-03 ground height & micro-finish verbatim). |

---

## 3. Existing SONKO World Audit & Concrete Coupling Evidence

Direct inspection of `src/scene3d/`, `src/components/`, and `src/pages/` uncovered **seven concrete architectural limitations** proving why the legacy system cannot scale cleanly to BAF-03 expansion or truly independent locations:

1. **Kampala Compound Hardcoded as Master Root (`src/scene3d/ugandanCompoundScene.ts:655–728`, `src/scene3d/worldEnvironments.ts:374–382`):**
   - `mountUgandanCompoundScene()` unconditionally constructs Kampala's terrain (`terrainGroup`), `archGroup`, `vegetation`, `pineForest`, `compoundProps`, `distantWorld`, and `murramRoads` at boot—even when the player starts in `entebbe_lakeside` or `ndere_festival`.
   - `syncPlaceVisuals(place)` hides Kampala subgroups (`archGroup.visible = isKampala`, etc.) and unhides `worldEnvs`'s matching child group. Unused worlds remain allocated in scene graph memory unless lazily constructed.
2. **Hardcoded Global Court Transform & Kampala Height Leakage (`src/scene3d/sonkoCourt3D.ts:13, 18–21, 283, 691, 1404, 1619, 1703–1741`):**
   - `sonkoCourt3D.ts` hardcodes `COURT_WORLD_CENTER_X = 0.25` and `COURT_WORLD_CENTER_Z = 0.35` and **imports `groundHeightAt` (Kampala's evaluator!) instead of `activeGroundHeightAt`**.
   - Court grid meshes, puddles, rain splashes, dust bursts, and stone bounce/flight arcs all sample Kampala's `groundHeightAt(x, z)`.
   - **Cascading coupling (`src/scene3d/primarySchoolyardScene.ts:526–536`, `src/scene3d/entebbeLakesideScene.ts:729, 834`):** Because `sonkoCourt3D.ts` uses Kampala's `groundHeightAt`, every non-Kampala location is forced to clamp its inner courtyard (`|x| <= 12, |z| <= 14`) to `return groundHeightAt(x, z)` so the court, stone, puddles, and `glbCharacterController` (`activeGroundHeightAt`) align—literally documented in `primarySchoolyardScene.ts:526`:
     > `Inside courtyard (|x| <= 12, |z| <= 14): seamlessly matches groundHeightAt(x, z) so chalk court, players & stone align 1:1`
   - As a result, all 5 worlds share identical central ground topography and court pad center `(0.25, 0.35)`.
3. **Missing Physical Walk Colliders Outside Kampala (`src/scene3d/ugandanCompoundScene.ts:1228–1296`):**
   - `resolveWalkCollisions(nx, nz)` checks house/fence/wall AABBs **only inside `if (currentWorldPlace === 'kampala_compound')`**. All four other locations fall back solely to an empty radial clamp (`maxWalkR = 118`), allowing players in Walk Exploration to walk straight through school classrooms, lakeside shelters, market stalls, and festival huts.
4. **Hardcoded Kampala Camera Presets & Symmetric Shadow Frustum (`src/scene3d/ugandanCompoundScene.ts:117–206, 741–768`):**
   - All 22 `CAMERA_PRESETS` (`lobby_home`, `veranda`, `gate_path`, `east_neighbor`, `terraced_hills`, etc.) use hardcoded Kampala world coordinates regardless of `currentWorldPlace`. For example, `veranda` aims at Kampala's veranda even when viewing Entebbe's shoreline.
   - `applyVenueShadowFrustum` locks directional shadow bounds (`[-12.5..12.5]` / `[-13..13]`) symmetrically around `(0, 0)` (shifting only during Kampala walk roam).
5. **Terrain & Distant Horizon Split (`src/scene3d/terrain.ts:548–617`, `src/scene3d/distantWorld.ts`):**
   - `buildCompoundTerrain()` keeps Kampala's `outerMesh` (`SurroundingKampalaHills`) active, re-tints a single shared `innerMat` (`applyWorldTerrainTheme`), and toggles subgroups inside a single monolithic `distantWorld.ts` sky/ridge rig rather than allowing each location to define its own terrain shader, road network, and horizon geometry.
6. **Public `HomePage.tsx` Disconnected From Live 3D Worlds & Stale Copy (`src/pages/HomePage.tsx:5–10, 24, 182–360`):**
   - `/` loads 5 static raster images from `src/assets/images/` (part of `9.71 MB` bundled assets) rather than cohesive captures from the canonical world system, and still carries stale copy (`"Jinja Rain Garden"` at line 315, `"Amina"` at line 24).
7. **Venue Registry Mismatch (`src/components/OnlineLobbyModal.tsx` vs `src/components/QuickMatchModal.tsx`, `src/game/progression.ts:46–170`):**
   - `QuickMatchModal` exposes 5 `WorldPlaceId` locations (`kampala_compound`, `primary_schoolyard`, `entebbe_lakeside`, `trading_centre`, `ndere_festival`), while `OnlineLobbyModal` exposes only 4 `CourtVenueId` entries (`kampala_murram`, `entebbe_sand`, `jinja_rain`, `ndere_night`), omitting `primary_schoolyard` as a distinct online venue and still labeling `trading_centre`'s venue ID `jinja_rain` (*Jinja Rainy Yard*).

---

## 4. Reusable Systems Matrix

| System / Module | Status in WEF Architecture | Required Refactoring (Minimal & Safe) |
|---|---|---|
| **Pure Gameplay Engines** (`src/game/architecture/`, `src/game/traditional/`, `courtLayout.ts`, `difficulty.ts`, `server.ts`) | **Keep 100% Untouched** | Zero changes. Court bounds/rules remain pure normalized `[0..1]` space decoupled from 3D meters. |
| **`SonkoCourt3D`** (`src/scene3d/sonkoCourt3D.ts`) | **Keep & Decouple** | Replace hardcoded `groundHeightAt` with injected location `heightAt(wx, wz)` and replace static `COURT_WORLD_CENTER_X/Z` constants with per-location `courtTransform` (`originX, originZ, yaw`). |
| **`modelLoader.ts`** (`MeshoptDecoder`, `normalizeLoadedModelMaterials`, resource tracking) | **Keep & Extend** | Add a location-scoped **Asset Cache Registry** supporting `base.clone(true)` shared buffer instantiation + reference-counted `disposeLocationCache(placeId)` on world unload. |
| **`treeWind.ts`** (`SHARED_TREE_WIND_STATE`, vertex wind shader) | **Keep & Adapt** | Extend `applyFoliageWindToMaterial(mat)` (`onBeforeCompile`) onto BAF-03/WEF foliage cutout materials (`MatookeLeafFoliage`, `BroadleafFoliage`, grass blades) using UV/height-mask gradients. |
| **`weather.ts` & `weatherTextures.ts`** | **Keep** | Drive terrain wetness uniform, rain splashes, mist wisps, wind strength, and sky dimming identically across all canonical location shaders. |
| **`deviceProfile.ts`, `settings.ts` & `perfInstrumentation.ts`** | **Keep & Enforce** | Map `low`/`medium`/`high` + `isCompactMobile` + `isLowSpec` directly to LOD selection bias (`LOD0` vs `LOD1`), grass/pebble instance density, shadow whitelist, and adaptive DPR. |
| **Hybrid Character Engine** (`SCE-01`/`SCE-02R` — `glbCharacterController.ts`, `sonkoSkinMaterial.ts`, `sonkoHairSystem.ts`) | **Keep & Align** | Characters already query `activeGroundHeightAt(x, z)`. Anchor character lobby & match staging relative to `location.courtTransform` so cast poses adapt automatically to each world. |
| **Gameplay UI & Controllers** (`TraditionalArcadeController.tsx`, `VirtualGameController.tsx`, `Lobby*`, `WorldExperienceView.tsx`) | **Keep** | Preserve unobstructed perimeter HUD, camera switchers, Walk/Drone roam pad, and progression/Wardrobe modals unchanged. |

---

## 5. Next-Gen BAF-03 Village Expansion Blueprint

Instead of inventing a generic big map or copying BAF-03's style into a separate procedural scene, the next-generation **Village Compound** treats **BAF-03 as Zone 0 (the living family compound heart)** and builds the surrounding Ugandan village outward across **four concentric spatial zones**:

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ZONE 3 (115m – 240m): Rolling Buganda Horizon Skirt & Distant Tree Ridges │
│   • Low-poly terrain ring (<3.5k tris) + mist/fog atmospheric fade        │
├────────────────────────────────────────────────────────────────────────────┤
│ ZONE 2 (48m – 115m): Village Ridges, Far Shambas & Community Edge         │
│   • LOD1/LOD2 tree belts, neighboring roofs, hill contours, footpath tails│
├────────────────────────────────────────────────────────────────────────────┤
│ ZONE 1 (14m – 48m): Walkable Living Ugandan Neighbourhood                 │
│   • Packed red murram lanes branching from East compound gate             │
│   • 2–3 distinct neighboring homesteads (varied brick/plaster/veranda)    │
│   • Lusuku (dense banana plantation) + cassava/maize plots + poultry pen    │
│   • Shaded roadside trading kiosk / water point + wooden stiles & colliders│
├────────────────────────────────────────────────────────────────────────────┤
│ ZONE 0 (0m – 14m): IMMUTABLE BAF-03 NUCLEUS                               │
│   • Exact BAF-03 homestead, veranda, polytank, jerrycans, benches, pot    │
│   • Timber paling fence, 3 shade trees, 5 matooke clumps, 12 grass tufts  │
│   • Swept red murram courtyard (0.4, -0.2) + live SONKO chalk court       │
└────────────────────────────────────────────────────────────────────────────┘
```

### Design Rules Preserving BAF-03's Visual Quality Across Expansion

1. **Seamless Ground Transition (`Zone 0 → Zone 1`):**
   - Within `r <= 14m`, the village terrain heightfield and procedural murram finish match `baf03CompoundGround.ts` verbatim—preserving the swept courtyard clearing, contact shading beneath the veranda/roots, and zero-shadow pebble + curled dry banana leaf scatter.
   - Outside the timber fence gate (`x > 10m`), the ground transitions smoothly via splat masks into packed compacted **murram foot/bicycle trails** (`terrainFbm2D`-shaped ruts + grass-verge borders) and red-earth agricultural ridges.
2. **Modular Diversity Without Cookie-Cutter Repetition:**
   - Neighboring Zone 1 homesteads are composed from a parameterized Ugandan architectural kit (`homestead-kit-v2`: limewash tint variants `#E6D8C5` / `#DFC9B0` / `#C9B59E`, terracotta brick or painted plinths, weathered zinc/painted *mabati* roofs with subtle rust patches, optional side kiosk awning or drying rack) — sharing the same texture atlases (`512px` WebP) and `<= 900` tris/building.
   - *Lusuku* banana plantations and broadleaf windbreaks alternate deterministic seeds (`clump-a`, `clump-b`, `clump-c`, `pawpaw/mango/jackfruit` silhouettes) with `±15%` scale, yaw, and vertex-color warm/olive chlorophyll variation.
3. **Unbroken Horizon & Atmospheric Softness:**
   - Zone 3 never terminates at a sharp void or cardboard cliff. A smooth **terraced Buganda hillside skirt** rises gently behind the compound (`240m` radius) blending into BAF-03's sky/fog gradient (`fogNear`/`fogFar` scaled smoothly by mode—closer for intimate `HOME`/`PLAY`, wider for `Drone Vista`).

---

## 6. Independent Courtyard & Canonical Location Architecture

To eliminate every tight-coupling hack found in Section 3, each playable place registers a self-contained **`LocationSceneDefinition`** contract loaded lazily via dynamic `import()`:

```typescript
export interface LocationSceneDefinition {
  id: WorldPlaceId;
  venueId: CourtVenueId;
  courtTransform: { x: number; z: number; yawRad: number };
  heightAt: (wx: number, wz: number) => number;
  normalAt: (wx: number, wz: number, out?: THREE.Vector3) => THREE.Vector3;
  lightingProfiles: Record<'morning' | 'midday' | 'golden' | 'night', StudioLightingPresetSpec>;
  cameraPresets: Record<CompoundCameraPreset, { pos: [number, number, number]; lookAt: [number, number, number]; fov?: number }>;
  explorationBounds: {
    walkMaxRadius: number;
    droneMaxRadius: number;
    droneMaxAltitude: number;
    colliders: WalkColliderBox[]; // Populated for EVERY location, not only Kampala!
  };
  mountLocation: (ctx: LocationMountContext) => Promise<MountedLocationInstance>;
}
```

### How All Five Ugandan Locations Stay Truly Distinct

| Location (`WorldPlaceId`) | Independent Physical Architecture (Unique Ground, Props, Lighting, Horizon) | Unified Technology Shared |
|---|---|---|
| **1. Village Compound** (`kampala_compound`) | **WEF Flagship (`WEF-01`–`WEF-04`):** BAF-03 homestead nucleus + Zone 1–3 living Ugandan village, *lusuku*, murram trails, neighboring homes, terraced Buganda hills. | `LocationSceneDefinition`, `SonkoCourt3D`, `modelLoader`, `treeWind`, `weather` |
| **2. Primary Schoolyard** (`primary_schoolyard`) | **WEF-05 Remake:** Red-earth school quadrangle framed by UPE brick classroom blocks, covered verandas, assembly bell/flagpole, savannah football pitch, mango shade—with its **own** ground heightfield & classroom colliders (removing the `groundHeightAt` clamp hack). | Same engine & Python PBR pipeline |
| **3. Entebbe Lakeside** (`entebbe_lakeside`) | **WEF-05 Remake:** Soft cushioned lakeshore sand court sloping gently toward animated Lake Victoria water ripples, reed beds, wooden fishing boats (*ssezzibwa* canoes), palm/umbrella acacia trees, lake breeze & golden twilight horizon. | Same engine & Python PBR pipeline |
| **4. Trading Centre** (`trading_centre`) | **WEF-05 Remake:** Bustling roadside murram & worn tarmac apron beside colorful Ugandan *duka* shopfronts, boda-boda shade stage, produce stalls, market umbrellas, rain-catchment puddles, and utility poles. | Same engine & Python PBR pipeline |
| **5. Ndere Festival** (`ndere_festival`) | **WEF-05 Remake:** Cultural amphitheater courtyard with thatched *kraal*/pavilion roofing, warm hanging reed lanterns, ceremonial drum stage, evening fireflies, and crisp twilight chalk visibility. | Same engine & Python PBR pipeline |

*Architectural Rule:* `CourtTopologyId` (`traditional_sonko_v1`, `digital_classic_10`, `digital_quick_5`) attaches dynamically onto `location.courtTransform` and projects onto `location.heightAt(wx, wz)`—guaranteeing **every gameplay ruleset plays authentically on every physical world**.

---

## 7. Canonical Integration Across `HOME`, `WORLD`, `PLAY`, and `COMPETE`

Inside `/play`, **one live mounted `LocationSceneDefinition` instance** powers every tab without tearing down or duplicating 3D worlds. A **Mode Director** adjusts only four layers cleanly:

| Surface | Camera Framing & Controls | LOD & Render Policy | Actor & Court State |
|---|---|---|---|
| **HOME** (`LobbyHomeOverlay`) | Curated hero 3/4 view (`cameraPresets.lobby_home`) showcasing player character, swept court, homestead veranda, and distant village ridge. Drag orbit allowed smoothly within safe cone. | `LOD0` within `22m` (Zone 0 + Zone 1 foreground), `LOD1` for Zone 2+, shadows `medium/high` whitelist on house/trees/player. | Player character idle breathing/gaze near court edge; chalk court clean or showing selected ruleset preview. |
| **WORLD — Courtyards / Explore** | Scenic vista switcher (`lobby_world`, `veranda`, `gate_path`, `terraced_hills`, `drone_vista`) + location-relative framing. | Smooth camera-distance LOD bias (`LOD0` < `24m`, `LOD1` `24–75m`, `LOD2`/impostor > `75m`). | Companions idle casually in yard/veranda; daylight & weather scrubbers live-preview atmosphere. |
| **WORLD — Walk Exploration** | 3rd-person grounded avatar camera (`Kato` / active player) following `walkPos` + per-location `colliders` across Zone 0–1 murram lanes & neighboring yards. | Dynamic directional shadow frustum follows `walkPos` (`±14m` window); distant Zone 2–3 stays `LOD1`/`LOD2` with shadows off. | Full `WALK_STRIDE` / `SIDELINE_IDLE` animation + surface step height from `location.heightAt`. |
| **WORLD — Drone Exploration** | Free aerial orbit/fly camera across Zones 0–3 up to `droneMaxRadius` (`140m`) & `droneMaxAltitude` (`48m`). | Switches foreground to `LOD1` smoothly when altitude `> 16m`, keeps vertex count bounded while showing full village composition. | Zone 0–2 simplified activity visible cleanly from above. |
| **PLAY & COMPETE** (`Traditional` / `Digital` / `Online 1v1`) | Gameplay cameras (`play`, `eye_view`, `aim_target`, `top_aim`) driven relative to `location.courtTransform`; unobstructed perimeter HUD (`<= 12%` edge footprint). | Prioritizes **60 FPS lock**: tight `±9m` shadow frustum on active court & actors, grass/pebble density scaled smoothly, background particles throttled during toss charge. | Authoritative gameplay court sync, stone flight/bounce, puddles, and 1–4 `SCE` characters. |

### Public Web Portal (`/`, `HomePage.tsx`) Integration Strategy

- Keep `/` **lightweight (`<= 350 kB` raw / `<= 120 kB` gzip JS per `PF-02C`)** and fast on low-end mobile connections by **not** booting full Three.js WebGL synchronously on the editorial landing page.
- Replace the 5 stale/heavy `9.71 MB` `src/assets/images/*.jpg` renders with **calibrated WebP captures (`<= 150 KB` each) rendered directly from the live WEF BAF-03 Village & character pipeline**, ensuring 100% visual truthfulness between `/` and `/play`, while removing stale `"Jinja Rain Garden"` and `"Amina"` copy.

---

## 8. Target Performance & Rendering Budgets

To uphold `AGENTS.md` §1 & §6 ("measure performance rather than assuming it"), the table below explicitly distinguishes **Measured** baselines (`PF-01B`, `PF-02A`, `BAF-03`, `SCE-02R`), **Target Budgets**, **Assumptions**, and **Unavailable Hardware Metrics**.

### 8.1 Baseline Reference Measurements vs WEF Target Budgets

| Profile | Draw Calls Target | Triangle Budget (Per Frame) | Decoded Texture / VRAM Ceiling *(Est.)* | Target Frame Rate | Asset Payload Strategy |
|---|---:|---:|---:|---:|---|
| **0. Existing Verified Baselines** *(Measured Reference)* | `PF-01B` Kampala: `675–717`<br>`PF-02A` Kampala (headl. 360°): `336`<br>`BAF-03` Nucleus (10 GLBs): `~45–65` *(est. w/ ground)* | `PF-01B`: **`3.35M–3.57M`** *(Measured)*<br>`PF-02A` Env: **`517,120`** *(Measured)*<br>`BAF-03` 10 unique: `15,057` (`~50k` instanced) | Legacy `src/assets/`: `9.71 MB` compressed (`~60–90 MB` decoded GPU est.) | Hardware GPU FPS: **UNAVAILABLE** *(SwiftShader container only)* | Legacy `dist/`: **`35 MB`** (`14 MB` dev `aistudio/` bloat) |
| **1. Close-Up Play** *(Desktop `medium`/`high`)* | **`<= 180` calls** | **`<= 380,000` tris** *(incl. 4 `SCE` actors `~110k–160k` + Zone 0/1 world + court)* | **`<= 96 MB` VRAM** *(Est.)* | **`>= 58 FPS`** (`1% low >= 45`, `p95 <= 18.5 ms`) | `LOD0` on Zone 0 + active characters; `LOD1` outside `26m` |
| **2. Cinematic HOME** *(Desktop `medium`/`high`)* | **`<= 200` calls** | **`<= 420,000` tris** | **`<= 110 MB` VRAM** *(Est.)* | **`>= 58 FPS`** | `LOD0` Zone 0 + hero character; `LOD1` Zone 1/2; `LOD2` Zone 3 |
| **3. Village Walk Exploration** *(Desktop)* | **`<= 240` calls** | **`<= 480,000` tris** | **`<= 128 MB` VRAM** *(Est.)* | **`>= 55 FPS`** | Dynamic distance ring swaps `LOD0`/`LOD1` around `walkPos`; sliding `±14m` shadow frustum |
| **4. Drone Exploration** *(Desktop)* | **`<= 220` calls** | **`<= 450,000` tris** | **`<= 128 MB` VRAM** *(Est.)* | **`>= 50 FPS`** | Altitude `> 16m` promotes Zone 0–1 props to `LOD1`; aggressive frustum + instanced Zone 2 groves |
| **5. Low-End Capacitor Android** *(`low` / `isCompactMobile`)* | **`<= 130` calls** | **`<= 210,000` tris** *(2 `SCE` actors `~55k` + `LOD1` village `~90k` + terrain `~25k`)* | **`<= 48 MB` VRAM** *(Est., WebP `256px` albedo / `128px` normal)* | **`>= 30 FPS`** (`1% low >= 24`, `p95 <= 35 ms`, `0` stalls `> 2s`) | Shadows `OFF`, dust/mist `OFF`, `DPR <= 1.0`, `LOD1` default for distant/outer rings, non-active worlds unloaded |

### 8.2 Explicit Epistemic Separation (What Is Measured vs Unavailable)

- **Measured (`Verified`):**
  - BAF-03 GLB sizes (`652.2 KB` LOD0 / `288.6 KB` LOD1), triangle counts (`15,057` LOD0 / `6,485` LOD1), texture pixel dimensions (`512/256`), and `0` double-sided solid materials (`benchmark_verification.json`).
  - `SCE-02R` Namukasa runtime counts (`16,113` tris Kitenge gameplay, `<= 8k` hair tris, `0` face/eye clipping).
  - `PF-01B` (`3.35M–3.57M` tris) & `PF-02A` (`517,120` tris / `336` unculled calls) headless/SwiftShader metrics (`PERFORMANCE_BASELINE.md`).
- **Estimated / Assumed (`To Be Validated`):**
  - Combined `4`-actor + expanded Village frame triangle totals (`~380k–480k` desktop / `<= 210k` mobile) assume Zone 1 modular houses/shambas use shared-material instancing (`InstancedMesh`) and `LOD1` outside `26m`.
  - Mobile VRAM ceilings (`<= 48 MB` decoded textures) assume `256×256` WebP texture bias on `isLowSpec` / `isCompactMobile` and disposal of inactive location caches upon switching worlds.
- **Unavailable (`Cannot Measure in Container`):**
  - **Real hardware GPU FPS (`avg`, `1% low`, `p95FrameMs`), actual WebGL shadow-map pass ms, GPU VRAM MB, and Capacitor Android WebView RSS memory.** These **must** be measured on desktop GPU + mid/budget Android hardware under `?perf=1` during `WEF-04` (`PF-02E` gate) before legacy retirement.

---

## 9. Repeatable Python Asset Production & Packaging Workflow

Every WEF environment asset follows the verified **BAF-03 Method B** pipeline without manual binary tweaking:

1. **Authoring (`scripts/blender/world/`):**
   - Modular Python modules using headless **`bpy 4.2.23 LTS` + Geometry Nodes + NumPy procedural PBR**:
     - `materials_uganda.py` (shared calibrated laterite plaster, terracotta brick, weathered *mabati*, eucalyptus timber, barkcloth/thatch, and vegetation shaders).
     - `village_architecture.py` (homestead variations, market kiosks, perimeter walls/gates).
     - `village_flora.py` (*matooke* variants, cassava/beans/maize shamba rows, tropical shade trees, grass clusters).
     - `village_props.py` (polytanks, jerrycans, benches, clay pots, drying racks, bicycles, borehole).
   - Every script accepts deterministic `--seed`, outputs raw `LOD0` + `LOD1` GLBs to `assets-src/worlds/<location>/raw/`, and guarantees `minY ≈ 0`, outward normals, and single-sided opaque solids.
2. **Optimization & Validation (`scripts/blender/optimizeWorldAssets.ts`):**
   - Runs `@gltf-transform/core` (`dedup` + `prune` + `sharp` WebP compression: `512px` LOD0 / `256px` LOD1 albedo+roughness, `256px` / `128px` normal maps + `quantize` + `meshopt`).
   - Runs headless Three.js `GLTFLoader` + `MeshoptDecoder` + `normalizeLoadedModelMaterials()` assertions (`0` NaN positions, bounds check, material culling check) and writes a JSON manifest directly to `public/assets/worlds/<location>/manifest.json`.
3. **Runtime Loading, Chunking & APK / Workbox Hygiene:**
   - **Lazy Per-Location Fetching:** `public/assets/worlds/village-compound/` loads only when `kampala_compound` is active (~`1.4–2.2 MB` estimated total compressed LOD0+LOD1 village kit); secondary locations (`schoolyard/`, `entebbe/`, `trading/`, `ndere/`) load strictly on demand when selected.
   - **PWA & Capacitor Alignment (`vite.config.ts`):** Update Workbox `globIgnores` so `public/assets/worlds/**` is cached dynamically (`CacheFirst` runtime cache, `maxEntries: 120`) or selectively bundled for offline Android APK builds without blowing past the `6 MiB` initial SW precache shell limit. Keep `assets-src/` and `public/assets/aistudio/` strictly **out** of `dist/` (`PF-02D`).

---

## 10. Legacy Retirement & Phased Cutover Strategy

Legacy assets and code will **never** be deleted prematurely or mid-feature:

1. **Parallel Coexistence (`WEF-01`–`WEF-04`):**
   - Existing `ugandanCompoundScene.ts` legacy builders (`compoundArchitecture.ts`, `vegetation.ts`, `compoundProps.ts`, `pineForestEnvironment.ts`, `distantWorld.ts`, `murramRoads.ts`) remain default production until the next-gen BAF-03 Village Compound reaches parity across all modes (`HOME`, `WORLD`, `PLAY`, `COMPETE`, Walk, Drone, Weather, Daylight).
   - Enable testing via explicit opt-in query/setting flag (`?world=wef` or Library toggle) without affecting default `/play`.
2. **Dual Cutover Gate Before Retirement:**
   - **Gate A (Visual Acceptance):** Creative Director approves side-by-side screenshots across **Kampala Morning**, **Sunlit Courtyard**, **Golden Hour**, **Night**, and **Rain**, plus **Walk** & **Drone** vistas—confirming BAF-03's softness and character readability (`SCE-02R`) are preserved.
   - **Gate B (Performance Acceptance `PF-02E`):** Measured desktop GPU + Capacitor/mobile browser `?perf=1` captures meet Section 8.1 budgets, including `/play -> / -> /play` × 3 resource disposal (`sceneDisposeCount === 3`, zero geometry/texture leak).
3. **Clean Retirement (`WEF-06`):**
   - Flip default `kampala_compound` loader to the validated WEF Living Village, remove the feature flag, archive/delete superseded legacy compound builders (`compoundArchitecture.ts`, `compoundProps.ts`, `pineForestEnvironment.ts`, legacy `terrain.ts` Kampung paths) only after all 5 locations run on `LocationSceneDefinition`.

---

## 11. Refined Incremental Roadmap (`WEF-00` through `WEF-06`)

| Phase | Title | Concrete Deliverables | Dependencies & Coordination | Exit Gate |
|---|---|---|---|---|
| **WEF-00** *(Active)* | **BAF-03 Adoption & World Architecture** | Complete audit, preserve BAF-03 baseline, publish this spec, update `README.md`, `PRODUCT_ROADMAP.md`, `FEATURE_STATUS.md`, `OPEN_DECISIONS.md`. | Coordinates with `PF-02`, `BAF-03`, `SCE-02R`. | **Creative Director approval of this document.** |
| **WEF-01** | **Core World Decoupling Foundations** | Refactor `SonkoCourt3D` to accept injected `heightAt` + `courtTransform` (eliminating `groundHeightAt` coupling); define `LocationSceneDefinition` registry & dynamic world loader; add universal per-location walk colliders; align `4 CourtVenueId` ↔ `5 WorldPlaceId`. | Unblocks `PF-02C` dynamic world code-splitting & `OnlineLobbyModal` 5-place parity. | All 6 gameplay test suites + `tsc` + `vite build` pass; zero visual regression on existing 5 worlds. |
| **WEF-02** | **BAF-03 Expansion Kit & Village Terrain** | Author parameterized Zone 1–3 Python asset kits (neighboring homestead variants, *lusuku* shamba clusters, murram path decals, community props, terraced skirt mesh) using `bpy 4.2.23` + WebP/Meshopt; implement seamless `Zone 0–3` village heightfield matching BAF-03 `Zone 0` 1:1. | Uses `BAF-03` generator DNA; keeps BAF-03 prototype untouched. | Headless Three.js GLB verification passes (`0` NaNs, `0` solid double-sided mats, payload `<= 2.2 MB`). |
| **WEF-03** | **Living Ugandan Village Assembly (`?world=wef`)** | Compose full Zone 0–3 BAF-03 Village inside `LocationSceneDefinition`; wire `treeWind` shader to glTF foliage, weather wetness/rain/puddles, Zone 1 walk colliders, Drone LOD transitions, and dynamic shadow frustum tracking. | Ready for `SCE-03` multi-character drop-in (`Namukasa` hybrid + remaining cast). | Side-by-side Creative Director visual check in Library & `/play?world=wef`. |
| **WEF-04** | **Mode Director & Hardware Performance Gate (`PF-02E`)** | Connect `HOME`, `WORLD` (Courtyards/Explore/Walk/Drone), `PLAY`, and `COMPETE` to canonical village; run `PF-02C`/`PF-02D` packaging cleanup (`aistudio/` removal, lazy world chunks) and execute real hardware GPU + mobile WebView `?perf=1` captures + SPA `/play -> / -> /play` leak check. | Executes `PF-02C`, `PF-02D`, `PF-02E` benchmarks. | Passes Section 8.1 budgets on real GPU & Android target + Creative Director visual sign-off. |
| **WEF-05** | **Independent Remakes of Remaining 4 Locations** | Rebuild `Primary Schoolyard`, `Entebbe Lakeside`, `Trading Centre`, and `Ndere Festival` sequentially on `LocationSceneDefinition` + Python/WebP/Meshopt pipeline—each with unique ground topology, architecture, lighting, cameras, and walk colliders. | Reuses `WEF-01`–`WEF-04` tools & shaders. | Each location passes visual review & mobile frame budget independently. |
| **WEF-06** | **Portal Alignment & Legacy Retirement** | Replace `HomePage.tsx` static JPGs with lightweight WEF Village captures & aligned copy; flip WEF locations to default; cleanly retire superseded legacy environment files. | Requires `WEF-04` + `WEF-05` complete. | Full regression pass + clean `dist/` size audit (`<= 14 MB`). |

---

## 12. Risks, Dependencies & Open Creative Director Decisions

### Key Technical & Production Risks
1. **Unverified GPU / Mobile Frame Time Until WEF-04:** Container testing uses SwiftShader software WebGL. Real overdraw cost of Zone 1 foliage alpha-cutouts and PBR shadow passes on budget Android GPUs must be profiled early in `WEF-03`/`WEF-04`.
   - *Mitigation:* Enforce strict single-sided solids, `ALPHA CLIP` foliage (no alpha blending), cap normal maps at `256px`/`128px` WebP, keep shadows off on grass/micro-pebbles/Zone 2–3, and support `LOD1`-first mode on `isCompactMobile`.
2. **Shader Compilation Stutter on World Switch:** Dynamically compiling custom `onBeforeCompile` wind/wetness shaders when entering a newly loaded location can cause 100–300 ms frame spikes on Android WebView.
   - *Mitigation:* Pre-warm shared material cache keys via `renderer.compileAsync(scene, camera)` inside `loadTracker` behind the courtyard transition veil.
3. **APK / Workbox Size Creep Across 5 Locations:** Shipping 5 full `bpy` worlds synchronously would exceed mobile download/cache limits.
   - *Mitigation:* Strict per-location lazy loading (`public/assets/worlds/<id>/`) so only the active world occupies runtime GPU VRAM and network/cache budget.

### Decisions Required From Creative Director Before Starting `WEF-01`

1. **Living Village Expansion Landmarks (`Zone 1` Scope):** Confirm desired focal features surrounding the BAF-03 homestead (e.g., 2–3 neighboring family compounds, dense *lusuku* banana plantation + garden plots, murram lane to a small village trading kiosk/borehole, livestock/poultry pen) vs keeping `Zone 1` sparser for faster Android load.
2. **Public `HomePage.tsx` Strategy:** Confirm whether `/` should showcase **curated lightweight WebP captures rendered directly from the live WEF Village** (`< 150 KB` per image, `< 120 kB` gzip JS) for instant page load, OR mount a stripped-down live 3D WebGL preview on `/` at higher initial JS weight.
3. **Packaging & Offline Ceiling:** Confirm target Capacitor Android offline asset budget (e.g., bundling Village Compound inside APK while fetching/caching the other 4 locations on demand vs bundling all 5 locations offline up to an explicit MB cap).
4. **`WorldPlaceId` ↔ `CourtVenueId` Unification:** Approve adding `primary_schoolyard` as a playable venue in Online 1v1 (`OnlineLobbyModal`) and unifying `jinja_rain` → `trading_centre` naming across UI, copy, and rules metadata.
5. **Remake Order for `WEF-05`:** Confirm the preferred build sequence after the Living Village (`Primary Schoolyard` → `Entebbe Lakeside` → `Trading Centre` → `Ndere Festival` vs an alternate priority).

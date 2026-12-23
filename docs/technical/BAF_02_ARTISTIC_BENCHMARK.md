# BAF-02 — Artistic Asset Production Benchmark

> **Status:** Technical & Pipeline Verified · **Visual Acceptance Pending Project Owner Review**
> **Scope:** Isolated build-time vegetation benchmark under `assets-src/blender-prototype/baf02-benchmark/`. Live `/play` gameplay, existing procedural vegetation, HOME page, Character Studio identities, and Android Capacitor builds remain **100% untouched**.

---

## 1. Blender Ecosystem Probe Results (Headless)

Verified directly in the isolated `/tmp/sonko-bpy-env` environment (`bpy 4.2.23 LTS`):

| Capability / Source | Status | Details |
| --- | --- | --- |
| **Blender Geometry Nodes** | ✅ Available | `190` `GeometryNode*` node types work headless (`InstanceOnPoints`, `RealizeInstances`, `SetMaterial`, `RandomValue`). |
| **Cycles CPU Renderer** | ✅ Available | Headless Cycles CPU renders real 384×384 PNG studio thumbnails (`~1.1–1.5s` each). |
| **Built-in Addons** | ✅ Available | `cycles`, `io_scene_gltf2`, `node_wrangler`, `io_curve_svg`. |
| **Sapling Tree Gen** | ⚠️ Extension | Removed from Blender 4.2 core (`extensions.blender.org/api/v1/extensions/?q=sapling` reachable, `HTTP/2 200`). Not installed unnecessarily. |
| **Poly Haven API (CC0-1.0)** | 🌐 Reachable | `api.polyhaven.com/assets?t=models` returned `HTTP/2 200`. High-poly scans require heavy decimation & network access during builds. |
| **ambientCG API (CC0-1.0)** | ⚠️ Unreachable | Did not return an HTTP response within the 6 s probe timeout from this container. |
| **Paid Services / Runtime Deps** | 🚫 None | Zero paid tools or new npm runtime packages introduced. |

---

## 2. Production Method Comparison

| Method | Strengths | Weaknesses | Verdict |
| --- | --- | --- | --- |
| **A. Pure Blender Python (`bpy`)** *(BAF-00 baseline)* | Zero external deps, tiny GLBs (`55 KB`), deterministic. | Flat/stiff silhouettes, limited foliage layering, manual math per asset. | Baseline preserved (`banana-tree/`). |
| **B. `bpy` + Geometry Nodes + Procedural PBR (Albedo/Normal/Roughness/Alpha)** | Fully offline & reproducible, clean GPL-free GLB ownership, organic multi-tier branching & realized GN sprig scattering, crisp normal/roughness variation, tight mobile LOD budgets (`6–267 KB`). | Requires authored Python/GN recipes per species; subtle Cycles fireflies at low sample counts without OpenImageDenoise. | **Selected for BAF-02 benchmark.** |
| **C. External CC0 Foundations (Poly Haven / ambientCG) Refined in Blender** | Photoreal raw textures & scans. | Network dependency, multi-MB meshes needing aggressive decimation, inconsistent stylized-realist cohesion across species. | Optional future reference only; not relied upon for reproducible builds. |

---

## 3. Experimental Vegetation Benchmark Metrics

All 4 new assets (8 GLBs) + preserved BAF-00 baseline (2 GLBs) were run through SONKO's exact build-time pipeline:
`@gltf-transform/core` + `dedup` + `prune` + `sharp` WebP (`q=84`) + `quantize` + `meshopt` (`level: 'medium'`), then verified with Three.js `GLTFLoader` + `MeshoptDecoder` + `normalizeLoadedModelMaterials()`.

| Asset | Tier | Raw KB | Opt KB (Ratio) | Tris | Meshes | Mats | Double-Sided | Textures (WebP) | Height | MinY | Opt / Parse ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Matooke — Mature** *(BAF-02)* | LOD0 | 1,971.8 | **267.4** (13.6%) | 4,381 | 9 | 6 | 1 (`MatookeLeafFoliage`) | 6 × 512 | 4.72 m | -0.006 m | 294 / 47 ms |
| **Matooke — Mature** *(BAF-02)* | LOD1 | 546.3 | **95.5** (17.5%) | 1,442 | 6 | 5 | 1 (`MatookeLeafFoliage`) | 6 × 256 | 4.76 m | -0.008 m | 69 / 8 ms |
| **Matooke — Young Sucker** *(BAF-02)* | LOD0 | 1,863.7 | **217.9** (11.7%) | 791 | 3 | 3 | 1 (`YoungBananaLeafFoliage`) | 6 × 512 | 2.54 m | -0.003 m | 146 / 4 ms |
| **Matooke — Young Sucker** *(BAF-02)* | LOD1 | 513.0 | **80.4** (15.7%) | 434 | 3 | 3 | 1 (`YoungBananaLeafFoliage`) | 6 × 256 | 2.53 m | -0.004 m | 64 / 3 ms |
| **Tropical Broadleaf Tree** *(BAF-02, GN)* | LOD0 | 1,706.1 | **247.5** (14.5%) | 2,173 | 2 | 2 | 1 (`BroadleafFoliage`) | 6 × 512 | 7.17 m | -0.037 m | 187 / 3 ms |
| **Tropical Broadleaf Tree** *(BAF-02, GN)* | LOD1 | 472.2 | **80.9** (17.1%) | 977 | 2 | 2 | 1 (`BroadleafFoliage`) | 6 × 256 | 6.54 m | -0.036 m | 65 / 3 ms |
| **Tropical Grass & Undergrowth** *(BAF-02)* | LOD0 | 91.9 | **19.8** (21.6%) | 810 | 3 | 3 | 3 (thin ribbons/petals) | 2 × 256 | 0.62 m | -0.005 m | 22 / 2 ms |
| **Tropical Grass & Undergrowth** *(BAF-02)* | LOD1 | 25.0 | **6.2** (25.0%) | 140 | 1 | 1 | 1 (`UndergrowthGrassBlade`) | 2 × 128 | 0.62 m | 0.000 m | 11 / 2 ms |
| **Banana Tree Baseline** *(BAF-00 preserved)* | LOD0 | 710.6 | **55.1** (7.8%) | 1,812 | 7 | 6 | 1 (`BananaLeafFoliage`) | WebP | 4.18 m | 0.000 m | 192 ms |
| **Banana Tree Baseline** *(BAF-00 preserved)* | LOD1 | 208.3 | **28.7** (13.8%) | 708 | 6 | 5 | 1 (`BananaLeafFoliage`) | WebP | 4.18 m | 0.000 m | 70 ms |

### Material Bug Caught & Fixed During Verification
- `src/scene3d/modelLoader.ts` previously matched `/leaf/` against `matName` unconditionally, causing solid opaque `BroadleafBark` to be coerced into `alphaTest = 0.35` + `THREE.DoubleSide`.
- Fixed with an explicit `isSolidWoodOrPart` guard (`bark|trunk|wood|limb|stalk|stem|petiole|fruit|sheath|bud|heart|root|pot|soil`) so solid trunks and stems remain strictly single-sided opaque while foliage cards remain alpha-cutout double-sided.

---

## 4. Visual Thumbnail Inspection Notes

All 5 Cycles CPU thumbnails (`assets-src/blender-prototype/**/thumb.png`) were generated and inspected directly:
- **Iteration 1 → Iteration 2 fixes performed:**
  1. Raised leaf/sprig/grass roughness to eliminate harsh plastic specular noise.
  2. Slimmed matooke dry sheath collars to hug the pseudostem organically instead of square protruding patches.
  3. Repositioned side sucker pups clear of the hanging matooke bunch & maroon flower heart (`empumumpu`).
  4. Increased broadleaf Geometry Nodes canopy density (`3 → 5` cards/anchor, `26 → 34` leaves/sprig, larger domed sprig cards) for a fuller East African umbrella silhouette.
  5. Replaced low-poly sphere buds on undergrowth with 5-petal flattened lavender blossoms on visible curved green stems.
  6. Tightened thumbnail camera framing and widened studio soft area lights.
- **Known thumbnail limitation:** Headless `bpy 4.2.23` wheel does not include OpenImageDenoise, so angled leaf surfaces in the low-sample Cycles PNG thumbnails show mild Monte Carlo grain. The real-time Three.js WebGL preview inside SONKO Library renders completely clean and noise-free.

---

## 5. SONKO Library Refinements (Reusing Existing Library)

1. **Fixed overlapping website header** on `/studio?view=library` (`AssetManager.tsx` `fullPage` raised from `z-30` to `z-50` above `SiteLayout`'s sticky `z-40` header).
2. **True bounding-sphere FOV camera framing** in `LibraryAssetPreview.tsx` so tall shade trees, wide crowns, and low undergrowth tufts all frame evenly.
3. **Neutral Dark charcoal lighting preset** (`studio_neutral_dark`, `#23262B`) added to shared `src/scene3d/studioLightingPresets.ts` for high foliage contrast.
4. **Visual asset thumbnail cards** added to `LibraryCatalogView.tsx` showing real Cycles-rendered `thumb.png` previews served strictly from the dev-only endpoint.
5. **Live read-only procedural vegetation inspection**: `Existing Matooke Clump (Procedural)` and `Existing Broadleaf Shade Tree (Procedural)` now render directly inside the Library viewport from `ugandanFlora.ts` and `distantWorld.ts`.
6. **Isolated Village Compound comparison toggle**: Switching to the `Village Compound` stage reveals an **`Existing` vs `Experimental (BAF-02)`** clearing flora toggle reusing the real Kampala compound terrain and architecture without modifying `/play`.

---

## 6. Mobile Size Optimization Opportunities & Limitations

- **Normal map size dominates LOD0 bytes:** e.g. `BroadleafBarkNormal` (`166.6 KB` of `247.5 KB`) and `MatookeStemNormal` (`135.7 KB` of `267.4 KB`). Downscaling normal maps to `256px` on LOD0 for mobile would roughly halve GLB download sizes with minimal visual loss at courtyard camera distances.
- **GPU FPS not measured:** This headless environment runs software WebGL only. Real mobile GPU frame pacing and thermal impact must be measured before approving any live courtyard promotion.
- **Bundle isolation:** All experimental `.glb` and `thumb.png` files live strictly under `assets-src/blender-prototype/` and are gated behind `NODE_ENV !== 'production'` in `server.ts`. Zero files were placed in `public/`, `dist/`, or Android builds.

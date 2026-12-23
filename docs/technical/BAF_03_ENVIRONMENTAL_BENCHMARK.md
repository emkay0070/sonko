# BAF-03 — Environmental Composition & Artistic Cohesion Benchmark

**Status:** Complete — **Pending Visual Review** (isolated inside dev-only SONKO Library; NOT approved for production deployment yet).  
**Production Baseline:** Preserved untouched (`BAF-00` `banana-tree/`, `BAF-02` `baf02-benchmark/`, live `/play` courtyards, HOME, character identities, and Capacitor Android builds).

---

## 1. Objective & Scope

Move beyond isolated asset prototypes to one cohesive, culturally authentic **Ugandan Village Compound** environment inside the existing **SONKO Library** (`/studio?view=library`), using the established **Method B** pipeline (`bpy 4.2.23 LTS` + Geometry Nodes + procedural PBR maps + `@gltf-transform` WebP + Meshopt):

- **4 Refined Vegetation Variants** (deterministic diversity, avoiding identical clones)
- **2 Modular Architectural Assets** (matching `src/scene3d/compoundArchitecture.ts` reference identity & dimensions)
- **4 Authentic Household Props**
- **Enhanced Ugandan Red Murram Ground Stage** (swept clear SONKO court, compacted footpath, grass verges, instanced pebbles & curled fallen dry banana leaves — zero shadows on micro-detail)
- **Unified SONKO Library Extensions**: `Existing` | `BAF-02` | `BAF-03` toggle, 4 shared camera viewpoints (`Hero 3/4`, `Veranda & Props`, `Canopy & Silhouette`, `Overview`), live environment benchmark totals, and consistent lighting comparison (**Kampala Morning**, **Sunlit Courtyard**, **Golden Hour**).

---

## 2. Asset Inventory & Verified Metrics

Generated headlessly via `scripts/blender/generate_baf03_flora.py` and `scripts/blender/generate_baf03_arch_props.py`, then optimized and verified through Three.js `GLTFLoader` + `MeshoptDecoder` + `normalizeLoadedModelMaterials()` via `scripts/blender/verifyBaf03Benchmark.ts`.

**Normal Map Compression Strategy:** Color/roughness maps resized to `512px` (LOD0) / `256px` (LOD1) WebP (`q=82`). Normal maps capped to `256px` (LOD0) / `128px` (LOD1) WebP (`q=78`) to keep mobile/Android payload compact.

| Asset (`baf03-compound/*`) | Category | LOD0 Raw → Opt | LOD0 Tris | LOD1 Raw → Opt | LOD1 Tris | Height / MinY | Double-Sided Mats |
|---|---|---:|---:|---:|---:|---:|---:|
| `homestead-house` | architecture | 4,022.6 → **139.7 KB** | 744 | 1,066.6 → **65.8 KB** | 636 | 4.56m / 0.000m | 0 |
| `timber-fence-module` | architecture | 601.9 → **60.8 KB** | 312 | 165.3 → **27.5 KB** | 216 | 1.48m / 0.000m | 0 |
| `matooke-clump-a` | vegetation | 1,727.8 → **128.4 KB** | 4,995 | 473.2 → **49.7 KB** | 1,607 | 5.10m / -0.007m | 1 (`MatookeLeafFoliage`) |
| `matooke-clump-b` | vegetation | 1,676.8 → **110.2 KB** | 3,211 | 465.0 → **46.8 KB** | 1,338 | 4.22m / -0.009m | 1 (`MatookeLeafFoliage`) |
| `broadleaf-shade-a` | vegetation | 1,635.3 → **86.6 KB** | 2,173 | 453.4 → **37.4 KB** | 977 | 7.35m / -0.051m | 1 (`BroadleafFoliage`) |
| `tropical-grass-cluster` | vegetation | 86.5 → **19.2 KB** | 742 | 26.4 → **6.7 KB** | 175 | 0.53m / -0.005m | 3 (blades/stems/flowers) |
| `water-tank-polytank` | props | 346.3 → **49.7 KB** | 816 | 102.3 → **24.9 KB** | 556 | 1.82m / 0.000m | 0 |
| `wooden-bench` | props | 297.2 → **26.4 KB** | 440 | 77.7 → **9.8 KB** | 120 | 0.46m / -0.001m | 0 |
| `clay-water-pot` | props | 155.9 → **16.2 KB** | 1,072 | 54.7 → **11.9 KB** | 692 | 0.67m / 0.000m | 0 |
| `jerrycan-pair` | props | 44.2 → **15.0 KB** | 552 | 15.4 → **7.9 KB** | 168 | 0.44m / 0.000m | 0 |
| **Total (10 unique assets)** | **all** | **10,594.4 → 652.2 KB (6.2%)** | **15,057** | **2,900.0 → 288.6 KB (10.0%)** | **6,485** | — | **100% solid single-sided** |

Zero NaN vertex positions across all 20 GLBs. Every solid architectural/prop/wood/brick/pot/tank material passed strict single-sided opaque backface culling assertions.

---

## 3. Visual QA Fixes Applied Before Verification

1. **House orientation alignment (`generate_baf03_arch_props.py`):** Aligned `KitchenWing` (`+Y` Blender → `-Z` North Three.js) and rainwater `Downpipe` / South gable window (`-Y` Blender → `+Z` South Three.js) to match `compoundArchitecture.ts` without negative scaling.
2. **Veranda header beam roof clipping:** Lowered `HeaderBeam` (`z=2.78 → 2.55`), `ColPost` heights, and `Rafter` placement cleanly beneath the sloped `VerandaRoof` mabati sheets.
3. **Timber grain zebra-striping:** Reoriented `create_timber_textures()` grain vertically along `X` with reduced contrast so fence palings and wooden bench legs read as natural weathered hardwood.
4. **Jerrycan carry handles:** Added closed rear vertical handle posts on both 20L yellow jerrycans so handles connect naturally back into the molded bodies.
5. **Polytank lid collar & Ensuwa clay pot curve:** Raised the molded dark `PolytankLid` rim and expanded `EnsuwaClayPot` profile rings for a smooth hand-thrown silhouette.
6. **Flora UV bug (`generate_baf03_flora.py`):** Fixed `loop[uv_layer]` → `loop[blade_uv]` inside `add_banana_blade()`.

---

## 4. Environmental Composition & Lighting

- **Reference-matched layout (`src/components/LibraryAssetPreview.tsx` + `src/components/baf03CompoundGround.ts`):**
  - `homestead-house` at `(-7.1, groundY, -1.7)` facing East (`+X`) with raised `+0.30m` concrete veranda.
  - `water-tank-polytank` at `(-4.05, groundY, 2.55)` aligned near the South downpipe with `jerrycan-pair` tucked beside the brass tap.
  - `wooden-bench` on the veranda `(-5.45, groundY + 0.30, -3.75)` and a second under the South shade tree `(-3.45, groundY, 5.05)`.
  - `clay-water-pot` (`ensuwa`) in cool veranda shade `(-5.55, groundY + 0.30, 0.45)`.
  - 14 modular `timber-fence-module` sections framing North, South, and East boundaries with an open entrance corridor (`z ∈ [-1.6, 2.0]`).
  - 3 `broadleaf-shade-a` trees, 5 alternating `matooke-clump-a` / `matooke-clump-b` banana garden (`lusuku`) clumps, and 12 perimeter `tropical-grass-cluster` tufts (`castShadow = false`).
  - **Central SONKO play court `(0.4, -0.2)` remains 100% clear and unobstructed**, highlighted by a subtle swept murram finish and faint chalk boundary guideline.
  - Ground micro-details: 72 instanced laterite pebbles + 35 curled dry fallen banana leaves (`THREE.InstancedMesh`, zero shadow casting).
- **Zero VRAM duplication:** Each of the 10 BAF-03 GLBs is loaded **once** and cloned via `base.clone(true)` sharing geometry & material buffers; unique base scenes are disposed deterministically on unmount.
- **Consistent Camera Viewpoints** (preserved when toggling `Existing` | `BAF-02` | `BAF-03` or switching lighting):
  - `Hero 3/4`: pos `[8.8, 3.8, 9.4]` → target `[-2.8, 1.5, -0.6]`
  - `Veranda & Props`: pos `[1.6, 2.0, 4.6]` → target `[-5.6, 1.15, 0.2]`
  - `Canopy & Silhouette`: pos `[7.2, 2.8, -6.2]` → target `[-3.4, 2.3, 2.2]`
  - `Overview`: pos `[11.8, 12.2, 13.0]` → target `[-1.4, 0.4, -0.4]`

---

## 5. Verification Results

- **Live Dev Endpoint (`/api/dev/blender-prototypes`):** `enabled: true`, **`15` verified prototypes** (`1` BAF-00 + `4` BAF-02 + `10` BAF-03), **`0` rejected**. Sample thumbnail (`200 image/png`) and GLB (`200 model/gltf-binary`) verified.
- **Isolation Check (`public/` & `dist/`):** `CLEAN` — zero experimental files in `public/` or `dist/`.
- **Regression Test Suites (all passed):**
  - `npm run test:geometry` — PASS
  - `npm run test:ordinary` — PASS
  - `npm run test:ready` — PASS
  - `npm run test:match` — PASS
  - `npm run test:experience` — PASS
  - `npm run test:digital` — PASS
  - `npx tsx tests/hybridCharacterSCE01.test.ts` — ALL 10 PASS
  - `npx tsx tests/hybridCharacterSCE02.test.ts` — ALL 9 PASS
- **Type Check & Production Build:**
  - `npm run lint` (`tsc --noEmit`) — PASS
  - `npm run build` (`vite build`) — PASS (`dist/assets/index-fJuapLWG.js` **3,603.77 kB**, gzip **996.17 kB**, Workbox precache 36 entries within existing 6 MiB limit)
  - Note: AI Studio's unminified `compile_applet` (`vite build --minify false`) emits a 6.29 MB unminified JS bundle which exceeds the repo's intentional 6 MiB Workbox limit. `vite.config.ts` was left untouched.

---

## 6. Known Limitations & Unmeasured Metrics

- **Hardware GPU FPS:** Not measured in this container (headless environment uses software WebGL). The SONKO Library displays live Three.js rendered triangles, draw calls, geometries, materials, textures, fetched GLB bytes, and load time with an honest software-GL disclaimer.
- **Cycles Thumbnail Grain:** Local headless `bpy` has no OpenImageDenoise; 16-sample Cycles PNG thumbnails show mild speckle on metallic/matte areas while the exported WebGL GLBs render crisply in real time.
- **Visual Acceptance:** Pending project owner visual review in the SONKO Library. No assets have been promoted to live gameplay, committed, pushed, or deployed.

---

## 7. Review Link

- **SONKO Library (select `Village Compound` → `BAF-03`):**  
  `https://ais-dev-di2uqislwxi3lxjam4u5mm-245243396200.europe-west2.run.app/studio?view=library&asset=baf03_homestead_house`

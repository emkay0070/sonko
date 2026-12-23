# Sonko — Hybrid Character Engine Architecture (SCE-01)

> **Status:** Reference prototype implemented for **Namukasa** only (`SCE-01`).
> **Next Step:** Owner visual inspection in `/studio?compare=namukasa` and `/play?hybrid=namukasa` before migrating any additional characters (`Ssemakula`, `Kato`, `Auma`).

---

## 1. Design Goals

1. **Cinematic Stylized Realism on Mobile Budgets:** Move beyond primitive-looking procedural meshes while preserving Namukasa's authentic Ugandan identity, rich melanin skin shading, braids, Kitenge/Ankara attire, and expressive ARKit-style facial animation.
2. **PF-02B Runtime Efficiency:** Replace multi-second runtime procedural mesh/hair synthesis (`16.84 s`, `115` meshes, `106,880` tris for legacy Namukasa) with pre-optimized, Meshopt-compressed runtime GLBs (`26,934` tris gameplay / `47,822` tris studio, `1` mesh, `5,518` hair tris).
3. **Zero Vendor Lock-In & Full Fallback Safety:** Decouple character appearance, asset caching, rigging, animation, LOD, and disposal from `ara3d` so the existing procedural `CharacterGenerator.ts` remains available as an automatic fallback.
4. **Offline-First & Clean Licensing:** Build assets headlessly from pinned local `ara3d@0.31.0` + `ara3d-data@1.4.0` (`CC0 1.0`), with zero runtime CDN calls, zero CMU mocap animations, and zero LGPL/OpenRAIL-M speech bundles.

---

## 2. Layer Separation

```text
assets-src/characters/namukasa/          (Non-public build sources & recipe JSON)
  ├── namukasa.recipe.json
  ├── namukasa_gameplay_src.glb          (5.96 MB unoptimized)
  └── namukasa_studio_src.glb            (7.04 MB unoptimized)
           │
           ▼  scripts/generateHybridNamukasa.ts  (Headless Node + ARA3D_DATA + @gltf-transform + meshopt + sharp)
           │
public/assets/characters/namukasa/       (Runtime assets served locally/offline)
  ├── namukasa_gameplay.glb              (1.12 MB · 26,934 tris · 5,518 hair · 512px WebP · 29 bones · 34 morphs)
  ├── namukasa_studio.glb                (1.63 MB · 47,822 tris · 5,518 hair · 1024px WebP · 29 bones · 34 morphs)
  └── manifest.json                      (Provenance, recipe hash, triangle/texture/bone/morph stats)
           │
           ▼  src/scene3d/modelLoader.ts (GLTFLoader + MeshoptDecoder + SkeletonUtils.clone + __sharedCacheResource)
           │
src/scene3d/hybridCharacterAdapter.ts    (Clean hybrid engine boundary)
  ├── HYBRID_CHARACTER_REGISTRY          (Scoped strictly to 'namukasa' in SCE-01)
  ├── HybridCharacterAppearanceConfig    (Lossless round-trip <-> CharacterAppearance / CustomGLBColors)
  ├── Bounded LRU Cache & Telemetry      (cacheHits, cacheMisses, evictions, active/disposed instances)
  ├── extractHybridRigBones()            (Maps Mixamo bones -> MappedRigBones)
  ├── applyHybridCharacterAppearance()   (PBR tuning for Skin, Ankara gown, Flutter sleeves, Hair, Sandals, Eyes, Lashes)
  ├── applyHybridBodyProportions()       (Grounded scale around y = 0)
  ├── applyHybridManualMorphs()          (Direct blendshape control for Studio close-up inspection)
  ├── resolveHybridLodTier()             (Hysteresis bands: <3.0/3.6m, 3.6–9.5/11.0m, >11.0m)
  ├── disposeHybridCharacterInstance()   (Stops mixer, detaches sockets, preserves shared cache resources)
  └── Procedural Fallback Builder        (Automatic fallback to createProceduralChildCharacter on error or opt-out)
           │
    ┌──────┴──────────────────────────────────────┐
    ▼                                             ▼
src/scene3d/glbCharacterController.ts     src/components/HybridCharacterCompareView.tsx
  (Opt-in via ?hybrid=namukasa / ?hybrid=1;  (Mounted at /studio?compare=namukasa;
   default remains legacy procedural!)        side-by-side Legacy vs Hybrid comparison)
```

---

## 3. Compatibility Contracts

- **Skeleton & Animations:** Ara's `game_lite` rig exports **29 Mixamo-named bones** (`Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head`, `Jaw`, `LeftEye`, `RightEye`, `LeftShoulder`–`LeftHand`, `RightShoulder`–`RightHand`, `LeftUpLeg`–`LeftToe_End`, `RightUpLeg`–`RightToe_End`, `WeaponR`). `extractHybridRigBones()` maps all 19 core gameplay bones into `src/scene3d/characterAnimations.ts` (`idle`, `walk`, `hop`, `hop_right`, `bend`) and attaches `handStoneSocket` to `RightHand`.
- **Facial Animation & Lip-Sync:** All **34 ARKit-style expression and viseme morph targets** exported by Ara match `src/scene3d/glbAppearance.ts` (`eyeBlinkLeft/Right`, `eyeWideLeft/Right`, `eyeSquintLeft/Right`, `browDownLeft/Right`, `browInnerUp`, `browOuterUpLeft/Right`, `jawOpen`, `mouthSmile`, `mouthFrown`, `mouthPucker`, `mouthPress`, `mouthStretch`, `noseSneerLeft/Right`, `mouthUpperUp`, `viseme_PP/SS/aa/E/I/O/U`).
- **Saved Player Customizations:** `appearanceToHybridConfig()` and `hybridConfigToAppearance()` preserve existing saved `CharacterAppearance` (`skinTone`, `outfitStyle`, `shoeStyle`) and `CustomGLBColors` (`primaryColor`, `accentColor`) losslessly.
- **PWA Packaging:** `vite.config.ts` does NOT force-precache `.glb` binaries inside `globPatterns`, keeping critical offline shell precache lean while serving `/assets/characters/namukasa/*.glb` cleanly from the same origin.

---

## 4. Reference Preview & Courtyard Opt-In

- **Side-by-Side Comparison Studio:** Open `/studio?compare=namukasa` (or click **Compare Hybrid Namukasa** inside `/studio`). Includes all 7 inspection views (`Front`, `3/4`, `Side`, `Face Close-up`, `Gameplay Dist`, `Hopping Pose`, `Stone-Toss Pose`), live customization, manual morph sliders, tier switcher (`Studio` vs `Gameplay`), `Test Fallback`, LOD override, and live telemetry table.
- **Live Courtyard Opt-In:** Open `/play?hybrid=namukasa` (or `/play?hybrid=1`). Default `/play` keeps the legacy procedural Namukasa unchanged until SCE-01 is formally approved.

---

## 5. Future Character Rollout Gate (Post-SCE-01)

Before extending to `Ssemakula` (`279,224` legacy hair tris / `13.19 s`), `Kato`, or `Auma`:
1. Owner visual review and sign-off on Namukasa's proportions, braids, Ankara gown, facial expressions, skin warmth, and animations in both studio and sunlit courtyard lighting.
2. Real hardware GPU & physical Android WebView capture (`?perf=1&hybrid=namukasa`) confirming frame-time, VRAM, draw calls, and visual parity with shadows ON.
3. Hair geometry & LOD refinement if closer inspection reveals braid alpha/silhouette artifacts.

---

## 6. SCE-02 Cinematic Character Art Direction Standards *(Namukasa ONLY)*

1. **Calibrated Reusable African Skin System (`src/scene3d/sonkoSkinMaterial.ts`):**
   - Root cause resolved: `ara3d`'s `young_african_female` albedo already encodes rich melanin (`sRGB` mean ~96,56,41). SCE-01 multiplied it by dark `skinTint: '#623421'` (`baseColorFactor` ~0.122), crushing linear red to ~1.4%, and multiplied `skin_roughness.png` (mean 0.69) by `0.62`, producing plastic gloss.
   - Standard: GLBs export `skinTint: '#ffffff'` (`baseColorFactor: [1,1,1,1]`); runtime applies 6 calibrated tones (`natural_warm`, `deep_ebony_cool`, `umber_neutral`, `mahogany_warm`, `chestnut_neutral`, `caramel_warm`) with `SRGBColorSpace` albedo, `metalness: 0`, `roughness: 0.94–0.98 * roughnessMap`, restrained `envMapIntensity: 0.30–0.38`, and lightweight wrapped-diffuse shader `sonko-skin-balanced-v1` (no multi-pass blur or global lighting changes).
2. **Reusable Scalp-Conforming African Hair System (`src/scene3d/sonkoHairSystem.ts`):**
   - Replaces heavy baked hair (`28,440` tris Ara cornrows / `19,068` tris Ara box braids) with 4 runtime styles attached to the `Head` bone (`cornrows`, `afro_puffs`, `braided_ponytail`, `short_afro`).
   - Instant in-place swapping without body GLB reload, shared procedural canvas PBR maps (`__sharedCacheResource`), functional `LOD0`/`LOD1` switching, and `<= 8,000` triangle gameplay budget.
3. **Contemporary Ugandan Wardrobe Diversity (3 Selectable Outfits):**
   - **Outfit A — Modern Kitenge:** `peplum_top` + `pencil_skirt_midi` (`ankara_floral`, `#1756CC`/`#FACC15`) + `sandals`.
   - **Outfit B — Contemporary Casual:** `oversized_tee` (`jersey`, `#D96B38`/`#FAF3E8`) + `baggy_jeans` (`denim`, `#2B4C7E`) + `sneakers`.
   - **Outfit C — Courtyard Active:** `football_shirt` (`#0F766E`/`#FACC15`, `#7`) + `resort_shorts` (`#1E293B`) + `sneakers`.
4. **Ara-Verified Natural Posture & Motion Adapter (`buildAraAnimationClips()`):**
   - Keeps Ara's internal A-pose bind/rest pose intact while applying measured local-axis offsets (`LeftArm rz = -0.52`, `RightArm rz = +0.52`, `ForeArm rx = -0.36`, backward knee bend `Leg rx < 0`) so `idle`, `walk`, `hop`, `hop_right`, `bend`, and stone-toss poses look poised and anatomically accurate in both Studio and Courtyard.
5. **Teeth Simplification & Count Reconciliation:**
   - `MeshoptSimplifier.simplify` index replacement reduces `Teeth` from `7,120` → **`1,209–1,210` tris (-83%)** while preserving all **34 morph targets** index-aligned.
   - Reconciled metric count: `14` glTF primitives (`gameplay`) / `15` (`studio`) on Outfit A; **`34`** is the **morph target count**, not primitive count.
6. **Age & Proportion Calibration:**
   - `ara3d` enforces minimum `ageYears: 12`. Combined with `proportions: 0.42`, subtle muscle softening, and runtime scaling to `1.31 m` courtyard height while preserving Namukasa's approved anatomical identity.

---

## 7. SCE-02R Creative Corrections & Scalable Wardrobe Asset Strategy

### 7.1 Focused Fixes Implemented (`SCE-02R`, Namukasa ONLY)
- **Hair Fitting Root Cause & Fix (`src/scene3d/sonkoHairSystem.ts`):** Replaced the oversized miscentered ellipsoid (`center=(0,0.068,+0.016)`, `r=(0.081,0.086,0.095)`) and broken spherical `phi` cornrow parameterization (which wrapped braids across `+Z` face/eyes) with a measured `SKULL_PROFILE` derived directly from `namukasa_gameplay_src.glb` `Head`-local vertices (`LeftEye/RightEye=[±0.0239, 0.0361, +0.0592]`, hairline `y≈0.096`, crown `y≈0.131`). Hard clearance ensures **0 vertices** cross `z > 0.025 && y < 0.080` across all 4 hairstyles (`LOD0` and `LOD1`).
- **Afro Puff & Surface Refinement:** Upgraded `afro_puffs` from smooth single spheres to multi-lobe organically displaced coil clusters with tapered root-stem transitions, coordinated fabric cuffs, parted textured crown ridges, higher matte roughness (`0.90–0.93`), and restrained `envMapIntensity` (`0.12–0.18`).
- **Youthful Modern Kitenge Redesign:** Replaced bulky `peplum_top` + `pencil_skirt_midi` + long lace sleeves with `school_shirt` (crisp cream `#FAF3E8` short-sleeve collared top) + `wrapper_knee` (`ankara` bold cobalt `#1756CC` / gold `#F59E0B` geometric wrap skirt ending cleanly at the knee) + flat `sandals`. Reduced Outfit A `gameplay` triangles to **`16,113`** (`975 KB`).
- **Eyes, Expression & Head Orientation:** Exported `eyes: 'darkbrown'` across all 6 GLBs, added subtle linear iris readability lift + crisp cornea catchlight (`roughness: 0.10`, `envMapIntensity: 0.95`), softened lash/brow alpha edges, nudged idle head pitch slightly upward for natural eye-line, and added optional subtle `restingSmile: 0.16` for Hybrid Namukasa only (preserving legacy procedural characters untouched).

### 7.2 Scalable Wardrobe Asset Strategy *(Architecture Plan — No Packaging Refactor in SCE-02R)*
Currently, each outfit variant (`modern_kitenge`, `contemporary_casual`, `courtyard_active`) ships as a self-contained GLB (`~0.98–1.57 MB`). That is ideal for **1 reference character × 3 outfits**, keeping loading single-request and deterministic. However, multiplying full body meshes + 34 morphs + 1024px skin maps across `4+` characters × `6+` outfits would scale disk/VRAM linearly as `O(N_chars × N_outfits)`.

**Target Future Architecture (for SCE-03+ when migrating additional cast/wardrobe):**
1. **Shared Anatomical Base Body GLB (`characters/<id>/base_{gameplay,studio}.glb`):** Stores skeleton (`game_lite`, 29 bones), base body skin mesh, eyes/brows/lashes/simplified teeth/tongue, all 34 facial morph targets, and skin/facial WebP textures **once per character**.
2. **Modular Skin-Bound Garment GLBs (`wardrobe/<slot>/<garment_id>.glb`):** Separate lightweight Meshopt GLBs bound to the identical Mixamo `game_lite` joint names/bind matrices, containing *only* the garment mesh + WebP pattern/normal maps (`~80–250 KB` per garment). Runtime rebinds garment `SkinnedMesh` instances directly onto the base body's `Skeleton` object (zero duplicate bone updates!).
3. **Runtime Hair & Footwear Sub-Assets:** Continue using `sonkoHairSystem.ts` attached to `Head` and lightweight shoe sub-meshes bound to foot/toe bones.
4. **Material-Slot / Region Masking:** Base body exports vertex-group or region mask metadata (`torso_covered`, `thighs_covered`) so occluded skin triangles can be culled or hidden under opaque outfits, preventing poke-through and saving fragment shading on mobile.
5. **Caching Benefit:** Swapping shirts, skirts, shoes, or hairstyles loads only the small delta asset, keeping memory bounded inside the existing LRU cache while enabling true mix-and-match Courtyard Stall customization across all playable characters.



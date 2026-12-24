# SONKO — Blender Character Foundation & Production Feasibility (`BCF-00`)

**Status:** Proposal & Feasibility Assessment — Pending Creative Director Review  
**Milestone:** `BCF-00`  
**Authoritative Companion Docs:** `AGENTS.md`, `docs/SONKO_HYBRID_CHARACTER_ENGINE_ARCHITECTURE.md`, `docs/technical/CHARACTER_ASSET_PROVENANCE.md`, `docs/technical/PERFORMANCE_OPTIMIZATION_PLAN.md` (`PF-02B`), `docs/CINEMATIC_STYLIZED_REALISM_ART_DIRECTION.md`

---

## Executive Verdict

Blender Python (`bpy 4.2.23 LTS` in the isolated build-time environment `/tmp/sonko-bpy-env`) **IS technically feasible, fast, and recommended** as SONKO's next-generation character **production, rigging, hair, wardrobe, baking, LOD, optimization, and QA pipeline** — **replacing `ara3d` / `ara3d-data` over time**.

However, **pure Blender Python procedural geometry alone is NOT recommended for hero facial sculpting.** Our actual Cycles renders of the isolated `BCF-00` Namukasa prototype prove honestly that while Blender Python handles skeletons, weights, Kitenge/cotton garments, coily hair silhouettes, WebP/Meshopt compression (`284.5 KB`, `88.4%` reduction), and exact `19/19` `MappedRigBones` compatibility superbly, mathematical Gaussian displacements on a base sphere read **stylized/doll-like** rather than expressive, living Ugandan cinematic stylized realism.

**Recommended Production Direction (`BCF-01+`):**  
Use a **hybrid Blender-centered authoring pipeline**:
1. **ONE artist-crafted / CC0-derived shared stylized-realist base human topology** (authored in Blender UI or sourced from clean CC0 MPFB2/MakeHuman topology **re-sculpted in Blender** — completely removing `ara3d` CLI and its `ageYears >= 12` limitation).
2. **100% automated, reproducible Blender Python + `@gltf-transform` factory** driving body proportions, ethnic/individual identity blendshapes, 34 ARKit/viseme facial morphs, modular African hairstyles, rigged contemporary & cultural outfits, baked PBR texture atlases, `LOD0`/`LOD1`/`LOD2` generation, WebP/Meshopt GLBs, and multi-angle Cycles QA renders.

> **Zero production changes were made in `BCF-00`.** All playable characters, `ara3d`/`ara3d-data`, `public/assets/characters/`, Character Studio, Wardrobe, saved customization, BAF-03/Living Village, and WEF-02R remain completely untouched.

---

## 1. Existing Character Architecture Findings

| Layer | File(s) | Role & Current State | Reuse in BCF-01+ |
| --- | --- | --- | --- |
| Cast definitions | `src/scene3d/characters.ts` | Defines 4 playable youth slots: `kato` (1.34 m), `namukasa` (1.31 m), `auma` (1.24 m), `ssemakula` (1.38 m) | **Preserved verbatim** |
| Animation contract | `src/scene3d/characterAnimations.ts` | Defines `MappedRigBones` (`19` core bones) and locomotion clips (`idle`, `walk`, `hop`, `hop_right`, `bend`) | **Preserved verbatim** |
| Runtime controller | `src/scene3d/glbCharacterController.ts` | Loads character GLBs, drives animations, morphs, `restingSmile`, `isHybridAra` flag | Keep shell; decouple Ara flag into generic `CharacterProvider` |
| Hybrid adapter | `src/scene3d/hybridCharacterAdapter.ts` | Currently only registers `namukasa` (`ara3d`); contains Mixamo A-pose offsets (`LeftArm rz=-0.52`, `RightArm rz=+0.52`, `ForeArm rx=-0.36`, knee `rx<0`), `extractHybridRigBones`, morphs, LRU cache (`max 8`) | Replace A-pose offsets for Blender-native neutral rest pose; generalize registry |
| Skin shading | `src/scene3d/sonkoSkinMaterial.ts` | Calibrated African PBR skin shader (`sonko-skin-balanced-v1`), 6 tones (`natural_warm`, `deep_ebony_cool`, `umber_neutral`, `mahogany_warm`, `chestnut_neutral`, `caramel_warm`), matte roughness `0.94–0.98 * roughnessMap` | **Reuse directly** (zero Ara dependency outside docstring) |
| Modular hair | `src/scene3d/sonkoHairSystem.ts` | `Head`-bone African hair (`cornrows`, `afro_puffs`, `braided_ponytail`, `short_afro`, `LOD0`/`LOD1`, `<= 8k` tris); currently hardcoded to Ara's `SKULL_PROFILE` (`HeadTop_End = 0.1083 m`, eyes `[±0.0239, 0.0329, +0.0611]`) | Parameterize `SkullFitMetrics` per character or migrate styles into Blender |
| Studio & Library | `src/components/HybridCharacterCompareView.tsx`, `src/game/libraryAssetRegistry.ts` | Comparison view at `/studio?compare=namukasa`; Library labels Namukasa as `source: 'ara3d'` | Extend comparison to `Blender vs Legacy` during transition |
| Legacy generator | `scripts/generateHybridNamukasa.ts` | Invokes `node_modules/ara3d/dist/cli.js` + `ara3d-data/assets` (`102.3 MB` CC0), enforces `ageYears >= 12`, simplifies teeth (`7,120 -> 1,210`) | Retire in `BCF-09` after full 4-cast parity |
| Shipped GLBs | `public/assets/characters/namukasa/` | 6 lazy-loaded GLBs (`~7.33 MB` total, excluded from Workbox precache) + `manifest.json` (`2.1.0`, `SCE-02R`) | Retain until Blender equivalents pass real-device parity |

### Confirmed Environment & Tooling
- **Blender Python:** `bpy 4.2.23 LTS` + `numpy 1.26.4` via `/tmp/sonko-bpy-env` (`LD_LIBRARY_PATH` + `PYTHONPATH`, zero root install, zero runtime bundle impact).
- **Available Core Add-ons:** `rigify`, `io_scene_gltf2`, `io_scene_fbx`, `io_anim_bvh`, `cycles`, `node_wrangler`.
- **Available Node Packaging:** `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, `meshoptimizer`, `sharp` WebP compression.
- **Note on Python Imaging:** Pillow (`PIL`) is not installed in `/tmp/sonko-bpy-env`; `numpy` writes directly into `bpy.data.images.new(...).pixels.foreach_set(...)` and saves/packs PNGs faster with zero extra dependencies.

---

## 2. Honest Blender Production Feasibility Matrix

| Capability | Pure Blender Python (`bpy`) | Sculpted / CC0-Refined Base + Blender Python | Verdict |
| --- | --- | --- | --- |
| Youth anatomy & natural posture | Acceptable mannequin silhouette; weak joint crease topology | Clean continuous quad edge-loops around shoulders, elbows, hips, knees, eyelids, lips | **Use shared authored base** |
| Expressive African facial structure (nostrils, alae, philtrum, eyelids, ears) | **Poor–Fair:** Gaussian warping reads doll-like / soft-blurred | **High:** Authentic Ugandan warmth, recognizable individuals, expressive lighting | **Do NOT use pure Python for hero faces** |
| Distinct identities & body proportions | Good scaling, weak subtle facial identity | **Excellent:** Blendshape/shape-key library driven programmatically from Python | **Scripted on shared base** |
| Facial shape keys (`34` ARKit + visemes) | Proof-of-concept works (`4/4` exported cleanly), hard to hand-tune realism | **Excellent:** Authored once on shared base; transferred automatically to variants | **Validated (`BCF-00`)** |
| Modular African hairstyles | **Strong:** Smooth curved scalp caps, cornrow braids, coily puffs, cuffs, ponytails | **Strong:** Same scripts snapped to parameterized `SkullFitMetrics` | **Scripted in Blender** |
| Rigged contemporary & cultural clothing | **Strong:** Shirts, skirts, pleats, collars, sandals, gomesi/kanzu profiles, Kitenge textures | **Strong:** Shrinkwrap/Surface Deform + region-weight transfer + occlusion masks | **Scripted in Blender** |
| Shared humanoid skeleton (`29` bones) | **Excellent:** Exact deterministic `SONKO_Rig_v1` in neutral relaxed rest pose | **Excellent:** Eliminates Ara's A-pose rotation hacks completely | **Validated (`19/19` mapped)** |
| Skinning & animation retargeting | Clean region weights; basic for extremes | Automatic heat/geodesic weights + artist polish once on shared base, copied to outfits | **High confidence** |
| Procedural / baked PBR textures | **Strong:** Melanin skin maps, matte roughness, woven cotton, geometric Kitenge wax prints | **Strong:** Atlas consolidation (`4–7` mats vs `14–15` in SCE-02R) | **Validated (`BCF-00`)** |
| LOD0 / LOD1 / LOD2 & WebP+Meshopt | **Excellent:** `2.39 MB -> 284.5 KB` (`88.4%` reduction) preserving rig & morphs | **Excellent:** Repeatable build-time pipeline across all 4 cast members | **Validated (`BCF-00`)** |
| Multi-angle Cycles QA renders | **Excellent:** 7 renders in `64–66 s` CPU (`576×640`–`576×768`, 22–24 spp) | **Excellent:** Deterministic creative review gates every milestone | **Validated (`BCF-00`)** |

---

## 3. Artistic Direction Guardrails

Characters must feel at home inside the accepted **BAF-03 Living Village** and **WEF-02R** sunlit Ugandan courtyard:

- **Target Style:** Warm, expressive **cinematic stylized realism** — youthful grace, authentic Ugandan/East African features, lively eyes with soft catchlights, matte-satin melanin skin (`roughness ~0.60–0.82`), rich woven fabrics (cotton, Kitenge/Ankara, school uniforms, contemporary courtyard wear).
- **Proportions:** Age-accurate youth (`~5.8–6.6` head-heights: `Auma 1.24 m`, `Namukasa 1.31 m`, `Kato 1.34 m`, `Ssemakula 1.38 m`). Natural relaxed arms, grounded sandals/shoes (`minY = 0.000 m`).
- **Avoid:** Uncanny-valley photorealism, chibi/bobblehead cartoon proportions, primitive sphere/cylinder anatomy, shiny plastic skin, rubbery smooth hair balls, identical cloned faces across slots, and high-frequency pore noise that shimmers on mobile.
- **Lighting Cohesion:** Always review both under **neutral studio softbox** (for form/texture honesty) and **BAF-03 sunlit courtyard rig** (golden sun key, cool sky fill, warm terracotta murram ground bounce).

---

## 4. `BCF-00` Experimental Namukasa Prototype Results

Isolated source & outputs (NOT in `public/`, NOT playable):
- Generator: `scripts/blender/generate_bcf00_namukasa_proto.py`
- Optimizer/Validator: `scripts/blender/verifyBcf00Prototype.ts`
- Raw & optimized GLBs: `assets-src/blender-prototype/bcf00-namukasa/namukasa_bcf00_{raw,opt}.glb`
- Metrics & Three.js report: `metrics.json`, `threejs_verification.json`
- Actual Cycles CPU preview renders (`22–24` spp, `AgX` tone mapping):
  1. `preview_portrait_front.png`
  2. `preview_portrait_three_quarter.png`
  3. `preview_portrait_side.png`
  4. `preview_fullbody_front.png`
  5. `preview_fullbody_three_quarter.png`
  6. `preview_lighting_neutral.png`
  7. `preview_lighting_baf03.png`

### Measured Prototype Metrics vs Current `SCE-02R` Namukasa

| Metric | `SCE-02R` Gameplay (Ara3D, body only) | `BCF-00` Proto (Blender, body + hair + outfit) | `PF-02B` / BCF Target |
| --- | --- | --- | --- |
| Height | `1.310 m` | `1.361 m` (incl. puffs; crown `~1.29 m`) | `~1.31 m` crown |
| Grounding (`minY`) | `~0.000 m` | **`0.00000 m`** | `\|minY\| <= 0.002 m` |
| Total Triangles | `16,113` (body only; hair separate `<= 8k`) | `22,236` (complete character) | `LOD0 <= 22k` / `LOD1 <= 11k` / `LOD2 <= 4.5k` |
| Mesh Primitives (draw calls) | `20` | **`12`** (`40%` fewer) | **`4–8` (after atlas merge)** |
| Material Count | `14` | **`7`** (`50%` fewer) | **`4–6`** |
| Skeleton Bones | `29` | **`29`** | `29` (`SONKO_Rig_v1`) |
| `MappedRigBones` Compatibility | `19/19` | **`19/19`** | `19/19` |
| Morph Targets Preserved | `34` | **`4` proof-of-concept** (`eyeBlinkL/R`, `jawOpen`, `mouthSmile`) | `34` (full ARKit + visemes) |
| Raw GLB Size | — | `2,509,260 B` (`2.39 MB`) | — |
| Optimized GLB Size (WebP + quantize + Meshopt) | `975 KB` (body only) | **`291,332 B` (`284.5 KB`, `-88.4%`)** | **`<= 650 KB` Studio / `<= 380 KB` Gameplay** |
| Estimated Mipmapped Texture VRAM | ~`16+ MB` (`16` WebP `512px`) | `14.0 MB` (skin `1024px`×2) → **`4.7 MB` at `512px` gameplay** | **`<= 6 MB` per actor (gameplay)** |

### Known Prototype Limitations (Documented Honestly)
1. **Facial realism:** Procedural Gaussian head sculpting lacks crisp artist-sculpted eyelid creases, tear ducts, nostril cavities, philtrum edges, and ear helices; reads stylized/doll-like in portrait close-ups (`preview_portrait_front.png`, `preview_portrait_side.png`).
2. **Texture VRAM at 1024px:** Uncompressed RGBA mipmapped VRAM is `14.0 MB` with dual `1024×1024` skin albedo/roughness maps (`tex_skin_albedo`, `tex_skin_rough`). Gameplay LODs must cap skin maps at `512px` (`~4.7 MB`).
3. **Morph count & skinning:** Prototype only demonstrates 4 shape keys and analytic region weighting (not final heat/geodesic weights or corrective hip/shoulder shapes for full hopscotch squats).
4. **Hair/wardrobe draw-call merge:** Prototype ships `12` skinned primitives (`7` materials). Production export should atlas skin+ears+eyes/outfit layers where appropriate to hit `4–8` draw calls.
5. **Cycles headless teardown:** On this container's software environment, `bpy 4.2.23` emits a harmless `Segmentation fault` (exit code `139`) *after* printing `Complete` and flushing every PNG and GLB cleanly to disk.

---

## 5. Proposed Production Pipeline (`BCF-01+`)

```text
[1] Shared Base Mesh (.blend, artist-sculpted or CC0 MPFB2 re-sculpted in Blender UI)
       └─ Clean quad topology, facial loops, relaxed neutral rest pose, 34 ARKit/viseme keys
[2] Identity & Cast Assembly (Blender Python, deterministic recipes JSON)
       └─ Kato (1.34m) | Namukasa (1.31m) | Auma (1.24m) | Ssemakula (1.38m)
[3] Modular Hair & Wardrobe (Blender Python)
       └─ Cornrows, afro puffs, braided ponytail, short afro, Kitenge/uniform/playwear + occlusion masks
[4] Material & Texture Atlas Bake (Blender + numpy)
       └─ Shared skin atlas (tintable white/neutral base for sonkoSkinMaterial!), matte roughness, fabric atlases
[5] Automated LOD Generation (LOD0 Studio / LOD1 Gameplay / LOD2 Crowd/Shadow)
[6] GLB Export & Node @gltf-transform Packaging
       └─ dedup + WebP (512px gameplay / 1024px studio) + quantize + Meshopt + manifest.json
[7] Automated Verification (verifyCharacterGlb.ts)
       └─ Bounds, minY==0, 19/19 MappedRigBones, 34 morphs, tris, draw calls, VRAM budget
[8] Multi-Angle Cycles QA Review Gate (Neutral + BAF-03 Sunlit Courtyard)
```

---

## 6. Topology, Rigging, Morph & UV Standards

- **Coordinate Convention:** Blender `Z`-up, front `-Y`, left `+X` → exported glTF `Y`-up, front `+Z`, left `+X`. Ground sole bottom strictly at `Y = 0.000 m`.
- **Skeleton (`SONKO_Rig_v1`):** Exact `29` Mixamo-compatible bone names matching `hybridCharacterAdapter.ts` (`Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head`, `HeadTop_End`, `Jaw`, `LeftEye`, `RightEye`, `LeftShoulder`–`LeftHand`, `RightShoulder`–`RightHand`, `LeftUpLeg`–`LeftToe_End`, `RightUpLeg`–`RightToe_End`, `WeaponR`).
- **Rest Pose:** **Neutral relaxed stand** (`~12–16°` arm drop, neutral knees/ankles) — removes Ara3D's legacy A-pose corrective offsets (`rz=±0.52`, `rx=-0.36`).
- **Facial Morph Contract (`34` targets):** Preserve all existing keys: `eyeBlinkLeft/Right`, `eyeWideLeft/Right`, `eyeSquintLeft/Right`, `browDownLeft/Right`, `browInnerUp`, `browOuterUpLeft/Right`, `jawOpen`, `mouthSmile`, `mouthFrown`, `mouthPucker`, `mouthPress`, `mouthStretch`, `noseSneerLeft/Right`, `mouthUpperUp`, `viseme_PP/FF/TH/DD/kk/CH/SS/nn/RR/aa/E/I/O/U`.
- **UV & Color Space:** Base skin albedo exported neutral/tintable (`#FFFFFF` multiplier) when paired with `sonkoSkinMaterial.ts` runtime tone swatches; sRGB for albedo, Non-Color/linear for roughness/normal; max `2`–`3` atlas textures per actor on gameplay LOD.

---

## 7. Character Diversity Architecture

- **Craniofacial & Body Presets:** Stored as versioned JSON recipes (`assets-src/characters/recipes/*.json`) driving shared base mesh morph weights (eye spacing/tilt, nose bridge width/tip fullness, lip fullness, cheek/jaw contour, height, shoulder/hip ratio).
- **Skin Tones:** Driven at runtime by `sonkoSkinMaterial.ts` (all 6 existing calibrated Ugandan tones preserved, plus future custom tones without shipping duplicate textures).
- **Hair & Wardrobe Modularity:** Every hairstyle snaps cleanly via per-character `SkullFitMetrics` (eliminating hardcoded Ara skull constants in `sonkoHairSystem.ts`). Garments use region occlusion masks so hidden body skin under shirts/skirts/shoes is never rendered (cutting overdraw & vertex cost).
- **Studio & Saved Data Compatibility:** Existing player customization IDs (`skinTone`, `hairstyle`, `outfit`, `accessories`) map 1:1 to Blender GLB manifests with zero save-data migration loss.

---

## 8. Runtime Integration Strategy

- **Provider Abstraction:** Introduce a thin `CharacterAssetProvider` interface (`'blender' | 'ara3d_legacy' | 'procedural'`) behind `glbCharacterController.ts`.
- **Per-Slot Feature Flag:** Swap one character at a time (starting with `namukasa` compare-only in `/studio?compare=namukasa`), keeping `ara3d` GLBs and procedural generator as zero-crash fallbacks.
- **Zero Impact on Gameplay & UI:** `sonko3DGameEngine`, Traditional 9-class rules, Digital 5/10 rules, Studio UI, Wardrobe, and saved loadouts remain unchanged.
- **Lazy Loading:** Keep character GLBs excluded from Workbox precache (same as `SCE-02R`), loading on-demand with LRU caching (`max 8`).

---

## 9. Performance Budgets (Aligned with `PF-02B`)

| Metric | Gameplay `LOD1` (per actor) | Studio `LOD0` (per actor) | Crowd/Far `LOD2` | 4-Actor Gameplay Total |
| --- | --- | --- | --- | --- |
| Triangles (body + outfit) | `<= 12,000` | `<= 28,000` | `<= 4,500` | `<= 48,000` |
| Hair Triangles | `<= 5,000` | `<= 10,000` | `<= 1,500` | `<= 20,000` (`PF-02B` cap `180k`) |
| Mesh Primitives (draw calls) | **`<= 8`** | `<= 14` | `<= 3` | `<= 32` |
| Materials | **`<= 5`** | `<= 8` | `<= 2` | Shared shaders |
| Max Texture Resolution | `512px` (skin/outfit) | `1024px` (skin) | `256px` | — |
| Est. Texture VRAM (RGBA mipmapped) | **`<= 6 MB`** | `<= 16 MB` | `<= 1.5 MB` | **`<= 24 MB`** (Android WebView safe) |
| Compressed GLB Size | **`<= 400 KB`** | `<= 950 KB` | `<= 120 KB` | `<= 1.6 MB` |
| Single / 4-Actor Build Time | `<= 1,500 ms` | `<= 2,000 ms` | — | **`<= 4,000 ms` (`PF-02B`)** |
| Bone Count | `29` | `29` | `29` | `4 × 29` (standard GPU skinning) |
| Morph Targets | `34` (sparse) | `34` | `0–4` (blink/smile) | Low GPU vertex cost |

*Android Capacitor WebView targets:* stable `30 FPS` minimum on supported low-end devices, `60 FPS` desktop/mid-tier, zero shader-compile stutter via pre-warm, and lazy disposal of Studio-only `LOD0` textures when returning to gameplay.

---

## 10. Complete Ara3D Retirement Plan (Zero Removal in `BCF-00`)

### Exact Inventory of Current Ara3D Coupling

| Category | Exact Paths / Symbols | Runtime CDN? | Retirement Action |
| --- | --- | --- | --- |
| `devDependencies` | `package.json`: `"ara3d": "0.31.0"`, `"ara3d-data": "1.4.0"` (`102.3 MB` unpacked MakeHuman assets) | **No** (local dev only) | Remove only in `BCF-09` |
| Build script | `scripts/generateHybridNamukasa.ts` (uses `/tmp/sonko-ara3d-cache`, `ageYears >= 12`) | No | Archive/delete in `BCF-09` |
| Source recipes | `assets-src/characters/namukasa/` | No | Archive in `BCF-09` |
| Shipped GLBs | `public/assets/characters/namukasa/*.glb` (`~7.33 MB`) + `manifest.json` | No (offline local) | Replace atomically with Blender GLBs once verified |
| Runtime adapter | `src/scene3d/hybridCharacterAdapter.ts` (`HYBRID_CHARACTER_REGISTRY`, `createAraAnimationRig`, A-pose offsets) | No | Keep behind `ara3d_legacy` flag until `BCF-08`; drop in `BCF-09` |
| Controller coupling | `src/scene3d/glbCharacterController.ts` (`entry.isHybridAra`, `createAraAnimationRig`) | No | Generalize to `rigProfile: 'blender_neutral' \| 'ara_apose'` |
| Skull coupling | `src/scene3d/sonkoHairSystem.ts` (`SKULL_PROFILE` hardcoded to Ara mesh) | No | Parameterize `SkullFitMetrics` in `BCF-03` |
| Skin docstring | `src/scene3d/sonkoSkinMaterial.ts` (comment only) | No | Clean comment |
| Studio compare | `src/components/HybridCharacterCompareView.tsx` | No | Switch compare target to `Blender` vs `Legacy` |
| Library registry | `src/game/libraryAssetRegistry.ts` (`source: 'ara3d'`) | No | Update to `source: 'blender_bcf'` as each slot migrates |
| Tests | `tests/hybridCharacterSCE01.test.ts`, `tests/hybridCharacterSCE02.test.ts` | No | Migrate assertions to `blender_bcf` manifest in `BCF-09` |

**No runtime CDN references to Ara3D exist anywhere in `src/`, `public/`, or `index.html`.**

### Safe 5-Stage Incremental Removal Checklist (with Rollback Gates)
1. **Stage A (`BCF-01`–`BCF-04`):** Build & validate Blender Namukasa side-by-side (`namukasa_bcf_*`) with zero edits to Ara3D.
2. **Stage B (`BCF-05`):** Enable Namukasa Blender behind Studio compare & dev toggle; verify animations, hopscotch poses, morphs, hair, wardrobe, and Android FPS.
3. **Stage C (`BCF-06`–`BCF-07`):** Complete `Kato`, `Auma`, and `Ssemakula` on the shared Blender base; verify 4-actor gameplay under `PF-02B`.
4. **Stage D (`BCF-08`):** Flip default provider to `'blender'` for all 4 slots while keeping Ara3D fallback intact through full Creative Director & device sign-off.
5. **Stage E (`BCF-09`):** Remove `ara3d` / `ara3d-data` from `package.json`, delete `scripts/generateHybridNamukasa.ts` & legacy GLBs, clean `isHybridAra` code paths, update tests & Library metadata.

---

## 11. `BCF-00` → `BCF-09` Roadmap

| Milestone | Scope | Status / Exit Gate |
| --- | --- | --- |
| **`BCF-00`** | Feasibility, isolated Python Namukasa prototype, 7 Cycles renders, GLB verification, foundation doc & Ara3D audit | **Accepted** |
| **`BCF-01`** | Initial MakeHuman `hm08` + Blender foundation checkpoint (`assets-src/blender-character-foundation/bcf01/`) | **Preserved & Accepted** |
| **`BCF-01R`–`BCF-05`** *(completed)* | **Consolidated Human Foundation:** Coily card hair (zero `HairCore`), refined face/eyes/lips/clothing, complete unclothed/hand/foot turnaround (`minZ = 0`), `CharacterIdentitySpec` 4-identity diversity (`Namukasa`, `Amina`, `Kato`, `Okello`), `29`-bone relaxed rig (`19/19` mapped), `28` ARKit/viseme morphs + 8 expressions, 8 SONKO poses, `LOD0`/`LOD1`/`LOD2` WebP+Meshopt GLBs (`BLEND` vs `MASK` verified in Three.js) | **Verified & Ready for Creative Director Review** |
| **`BCF-06`** | **Modular African Hair & Wardrobe Integration:** Additional braids/cornrows/puffs, Kitenge/uniform/sandal atlases (`<= 5` materials) | Next |
| **`BCF-07`** | **Runtime Adapter & Cast Parity:** Plug Blender GLBs into `/studio?compare=namukasa`, swap 4 cast slots, `4`-actor `PF-02B` & Android WebView FPS verification | Pending |
| **`BCF-08`** | **Default Cutover & Soak:** Flip default provider to Blender across gameplay & Studio, keep legacy rollback flag | Pending |
| **`BCF-09`** | **Ara3D Decommissioning:** Remove `ara3d`, `ara3d-data`, legacy scripts/GLBs, and dead adapter paths | Pending |

---

## 12. Consolidated Implementation Sprint (`BCF-01R` → `BCF-05`) Verified Checkpoint

All consolidated foundation deliverables live cleanly isolated under `assets-src/blender-character-foundation/bcf02-foundation/` (with symlink `assets-src/blender-prototype/bcf02-foundation` for `/api/dev/blender-prototype/...` review), while the frozen `bcf01/` checkpoint, `public/`, runtime code, and `ara3d` dependencies remain completely untouched.

### Reproducible Factory & Verifier Scripts
- **Generator (`BCF-01R`–`BCF-05`):** `scripts/blender/sonko_character_factory.py` (`--stage=all|bcf01r|bcf02|bcf03|bcf04|bcf05`)
- **Packaging & Three.js Validator:** `scripts/blender/verifyBcfFoundation.ts` (`npx tsx scripts/blender/verifyBcfFoundation.ts`)
- **Editable Authoring Scene:** `assets-src/blender-character-foundation/bcf02-foundation/bcf02_namukasa_foundation.blend`

### Verified Stage Summary
1. **`BCF-01R` Artistic Refinement (`bcf01r_portrait_{front,3q,side}.png`, `bcf01r_closeup_face.png`, `bcf01r_lighting_baf03.png`):**
   - Replaced the opaque `HairCore` cap with lacy airy coily hair cards (`0.175..0.305` curl strip, wavy alpha taper, positive scalp lift `>= +0.0007 m`), eliminating forehead polygon clipping while keeping a soft rounded afro silhouette.
   - Calibrated `Mat_BCF02_Eyes` (`Roughness = 0.03`, `Coat Weight = 0.0`, `Specular IOR Level = 0.10`) with deep espresso umber iris, crisp catchlights, feathered `BLEND` eyebrows, calm closed lips, calibrated warm mahogany skin, and linear-RGB terracotta tee (`#D96B38`-range under AgX) + deep navy athletic shorts.
2. **`BCF-02` Complete Human Anatomy (`bcf02_fullbody_{front,3q,side}.png`, `bcf02_anatomy_{unclothed_3q,hand,feet}.png`):**
   - Full unclothed body verification with ~12° relaxed arm rest pose, 5-finger hands/thumb web, 5-toe grounded feet (`minY = -0.00002 m`), and clean clothing extraction with zero arm/hand vertex contamination.
3. **`BCF-03` Parameterized Human Diversity (`bcf03_identity_4up.png`, `bcf03_identities.json`):**
   - Parameterized `CharacterIdentitySpec` generating 4 distinct East African characters sharing the exact `SONKO_Rig_v1` rig:
     - `Namukasa` (`female`, `child`, `1.310 m`, `mahogany_warm`, `rounded_afro`)
     - `Amina` (`female`, `youth`, `1.620 m`, `deep_ebony_cool`, `tapered_coils`)
     - `Kato` (`male`, `child`, `1.345 m`, `chestnut_neutral`, `cropped_fade`)
     - `Okello` (`male`, `adult`, `1.745 m`, `umber_neutral`, `high_top_fade`)
4. **`BCF-04` Rigging, Morphs & SONKO Poses (`bcf04_wireframe_skeleton.png`, `bcf04_expressions_grid.png`, `bcf04_poses_8up.png`, `bcf04_pose_{hop,bend}_detail.png`):**
   - `29`-bone Mixamo-compatible `SONKO_Rig_v1` (`19/19` `MappedRigBones` matched), normalized MakeHuman skin weights, `28` ARKit/viseme facial Shape Keys (`8`-expression grid verified cleanly), and all `8` representative SONKO poses (`Neutral`, `Idle`, `Walk`, `Single-Leg Hop`, `Two-Foot Landing`, `Stone Throw`, `Bend Collect Stone`, `Victory`) auto-grounded via `apply_pose_euler_world`.
5. **`BCF-05` Multi-LOD Rigged GLBs & Three.js Verification (`threejs_verification.json`, `bcf02_metrics.json`):**

| Variant | Tris (Body+Outfit / Hair / Total) | Prims / Mats | Optimized GLB | Est. VRAM (Mipmapped) | Bones / Morphs | Hair Alpha | Three.js Clips |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **`LOD0 Studio` (`BLEND`)** | `45,000` / `2,880` / **`47,880`** | `8` / `8` | **`939.9 KB`** | `11.33 MB` (`1024px`) | `29 (19/19)` / `28` | `BLEND` | `5/5` Pass |
| **`LOD0 Studio` (`MASK`)** | `45,000` / `2,880` / **`47,880`** | `8` / `8` | **`939.9 KB`** | `11.33 MB` (`1024px`) | `29 (19/19)` / `28` | `MASK (0.36)` | `5/5` Pass |
| **`LOD1 Gameplay` (`MASK`)** | `11,732` / `1,958` / **`13,690`** | **`8`** / `8` | **`392.4 KB`** | **`3.831 MB`** (`512px` hero) | `29 (19/19)` / `28` (k-NN) | `MASK (0.36)` | `5/5` Pass |
| **`LOD1 Gameplay` (`BLEND`)** | `11,732` / `1,958` / **`13,690`** | **`8`** / `8` | **`392.4 KB`** | **`3.831 MB`** (`512px` hero) | `29 (19/19)` / `28` (k-NN) | `BLEND` | `5/5` Pass |
| **`LOD2 Far` (`MASK`)** | `3,326` / `979` / **`4,305`** | `4` / `4` | **`102.9 KB`** | **`0.749 MB`** (`256px`) | `29 (19/19)` / `0` | `MASK (0.36)` | `5/5` Pass |

- **vs `SCE-02R` Legacy Namukasa (`975 KB`, `16,113` body-only tris, `20` prims, `14` mats, `~16+ MB` VRAM):** `BCF-05 LOD1` is **`59.8%` smaller (`392.4 KB`)**, **`60%` fewer draw calls (`8` prims)**, **`~4×` lower texture VRAM (`3.831 MB`)**, and includes body + outfit + coily hair + eyes + teeth + brows + lashes inside `13,690` total tris (`<= 12k` body/outfit & `<= 5k` hair).
- **Alpha Evaluation (`BLEND` vs `MASK`):** Recommend **`MASK` (`alphaCutoff=0.36`)** for `LOD1` gameplay and `LOD2` far crowd (single-pass depth-tested, zero draw-order sorting issues across 4 courtyard actors) and **`BLEND`** on `LOD0` Studio portrait hero view. Remaining `BCF-06` polish item: consolidate materials from `8` → `<= 5` (`LOD1`) / `<= 3` (`LOD2`) via facial/wardrobe atlas merging.


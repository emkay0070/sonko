# Sonko — Hybrid Character Asset Provenance & Licensing Manifest (SCE-01)

> **Status:** Active for **Namukasa** SCE-01 reference prototype ONLY.
> **Scope:** Tracks all external character generation tools, base anatomical/clothing data, licenses, excluded components, and runtime distribution permissions.
> **Verification:** Generated offline via `scripts/generateHybridNamukasa.ts` using `ARA3D_DATA=node_modules/ara3d-data/assets` (zero runtime CDN requests, zero Blender, zero paid APIs).

---

## 1. Approved & Included Dependencies / Assets

| Component / Asset | Source Repository / Package | Pinned Version | License | Included In Runtime Bundle? | Modifications & Usage | Distribution Permissions |
| --- | --- | --- | --- | --- | --- | --- |
| **Ara 3D Gen CLI** | `ara3d` (`https://github.com/olatunde85/3d-gen`) | `0.31.0` | **MIT** | **NO** (`devDependencies` build tool only) | Invoked headlessly via `scripts/generateHybridNamukasa.ts` (`export --no-animations --formats glb`). | Commercial & redistribution permitted under MIT notice. |
| **Ara Character Data** *(MakeHuman base mesh, morph targets, skeleton, `young_african_female` skin, `blackbrown` eyes, `eyebrow010`, `eyelashes01`, `teeth_base`, `tongue`, `braid01`, procedural `ankara_gown`, `sandals`)* | `ara3d-data` (MakeHuman community packs `suits01`, `dress01`, `hair01` by Margaret Toigo, Elvaerwyn, culturalibre, RehmanPolanski, aethelraed, mindfront, wdg) | `1.4.0` | **CC0 1.0 Universal** | **NO** (`devDependencies` only; 102.3 MB unpacked excluded from `public/` and `dist/`) | Exported into optimized Namukasa GLBs; textures downscaled & WebP-encoded; geometry quantized & Meshopt-compressed via `@gltf-transform/functions`. | Public domain equivalent (CC0 1.0); no attribution legally required, recorded here for governance. |
| **`namukasa_gameplay.glb`** | Generated from `assets-src/characters/namukasa/namukasa.recipe.json` (recipe hash `5f212efcb6d5fbae`) | SCE-01 | **CC0 1.0** (derived from `ara3d-data`) | **YES** (`/public/assets/characters/namukasa/namukasa_gameplay.glb`, `1,145,220` bytes / `1,118 KB`) | `detail: low`, `rig: game_lite` (29 Mixamo bones), 34 ARKit/viseme morphs, 0 animations, 512px WebP maps, Meshopt. | Safe for browser, PWA & future Capacitor APK/AAB distribution. |
| **`namukasa_studio.glb`** | Generated from `assets-src/characters/namukasa/namukasa.recipe.json` (recipe hash `5f212efcb6d5fbae`) | SCE-01 | **CC0 1.0** (derived from `ara3d-data`) | **YES** (`/public/assets/characters/namukasa/namukasa_studio.glb`, `1,671,976` bytes / `1,633 KB`) | `detail: medium`, `rig: game_lite` (29 Mixamo bones), 34 ARKit/viseme morphs, 0 animations, 1024px WebP maps, Meshopt. | Safe for browser, PWA & future Capacitor APK/AAB distribution. |
| **glTF-Transform & Meshoptimizer** | `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, `meshoptimizer` | `4.5.1` / `1.3.0` | **MIT** | Decoder only (`MeshoptDecoder` already imported by `src/scene3d/modelLoader.ts`) | Offline deduplication, pruning, texture resizing, quantization, and Meshopt encoding. | Commercial & redistribution permitted under MIT. |

---

## 2. Explicitly Excluded Third-Party Components

The following components exist inside `ara3d`'s CLI package or optional downloads and are **STRICTLY EXCLUDED** from SONKO's runtime bundle, generated GLBs, and distribution:

| Excluded Component | License | Reason Excluded | Verification |
| --- | --- | --- | --- |
| `ara3d/dist/lamejs.js` | **LGPL-3.0** | MP3 encoder used solely by `ara3d speak`. Copyleft obligations avoided entirely. | Never imported by app; `ara3d` is in `devDependencies` only. |
| `ara3d/dist/ort-wasm-simd-threaded.mjs` | **MIT** (ONNX Runtime Web 1.31.1) | Speech synthesis runtime used solely by `ara3d speak`. Unneeded; SONKO uses its own `voiceEngine.ts`. | Never imported or copied to `public/`. |
| Supertonic 3 Voice Model | **OpenRAIL-M** | On-demand external download for `ara3d speak` (~220 MB). Not installed or used. | Never downloaded; `speechComponentsIncluded: false` in `manifest.json`. |
| CMU Graphics Lab Motion Capture Database | Free commercial use (no direct resale; attribution required) | Avoided completely to eliminate animation license tracking and bloat. SONKO reuses its own procedural `src/scene3d/characterAnimations.ts`. | Exported with `--no-animations`; `animationCount: 0` verified in `manifest.json` and `tests/hybridCharacterSCE01.test.ts`. |
| `ara3d-data` raw package (`102.3 MB`) | CC0 1.0 | Far too large for mobile/PWA/Capacitor runtime distribution. | Kept in `devDependencies` only; test verifies `!public/ara3d-data`. |
| `assets-src/characters/namukasa/*` | CC0 1.0 | Unoptimized source GLBs (`5.96 MB` + `7.04 MB`) and recipe JSON. | Stored outside `public/`; never copied into `dist/`. |

---

## 3. Known Cultural & Anatomical Notes

- **Age Parameter:** `ara3d`'s character schema enforces a minimum `ageYears: 12`. Namukasa is authored with `ageYears: 12`, `height: 0.25`, `african: 0.96`, `skin: young_african_female`, `skinTint: #623421`, and scaled uniformly by the hybrid adapter to Namukasa's canonical courtyard slot height (`1.31 m`).
- **Outfit Representation:** Uses Ara's built-in procedural `ankara_gown` (`ankara_floral` pattern, cobalt `#1756CC` primary + gold `#FACC15` accent) paired with courtyard `sandals` (`#1E3A8A` identity target), matching Namukasa's baseline specification in `src/scene3d/CharacterGenerator.ts`.
- **Voice/Language Integrity:** Zero fabricated Luganda audio or synthetic voice downloads are bundled from `ara3d`.

---

## 4. SCE-02 Refined Asset Manifest (Namukasa ONLY — 3 Outfits × 2 Tiers)

All SCE-02 assets remain generated strictly offline from pinned local `ara3d@0.31.0` (MIT) + `ara3d-data@1.4.0` (CC0 1.0), exported with `skinTint: '#ffffff'`, `hair: 'none'`, `animations: false`, `teeth: 'teeth_shape01'` simplified via `MeshoptSimplifier`, and WebP/Meshopt compression:

| Asset Path (`public/assets/characters/namukasa/`) | Outfit | Tier | Optimized Size | Body Tris | Teeth (Before→After) | Prims / Morphs / Bones | Skin Factor |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| `namukasa_gameplay.glb` | Modern Kitenge | `gameplay` | `1,113 KB` | `17,058` | `7,120 → 1,210` | `14 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_studio.glb` | Modern Kitenge | `studio` | `1,606 KB` | `37,117` | `7,120 → 1,209` | `15 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_casual_gameplay.glb` | Contemporary Casual | `gameplay` | `1,046 KB` | `28,833` | `7,120 → 1,209` | `18 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_casual_studio.glb` | Contemporary Casual | `studio` | `1,571 KB` | `44,113` | `7,120 → 1,209` | `19 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_active_gameplay.glb` | Courtyard Active | `gameplay` | `980 KB` | `25,298` | `7,120 → 1,210` | `20 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_active_studio.glb` | Courtyard Active | `studio` | `1,406 KB` | `42,241` | `7,120 → 1,209` | `21 / 34 / 29` | `[1,1,1,1]` |

- **Total optional lazy-loaded character payload (all 6 GLBs):** `7,907,568` bytes (`7.54 MB`), excluded from Workbox initial precache.
- **Runtime African Hair System:** `src/scene3d/sonkoHairSystem.ts` (original procedural geometry + canvas PBR bump/mask maps, zero third-party downloads).
- **Runtime Skin Material System:** `src/scene3d/sonkoSkinMaterial.ts` (calibrated PBR + lightweight wrapped-diffuse shader).

---

## 5. SCE-02R Updated Asset Manifest (Namukasa ONLY — `eyes: 'darkbrown'`, Redesigned Outfit A)

All 6 GLBs were regenerated offline from local `ara3d@0.31.0` + `ara3d-data@1.4.0` with `eyes: 'darkbrown'`, `skinTint: '#ffffff'`, `hair: 'none'`, `animations: false`, simplified `Teeth`, and Outfit A redesigned to youthful `school_shirt` + `wrapper_knee` (`ankara`, cobalt `#1756CC` / gold `#F59E0B`) + `sandals`:

| Asset Path (`public/assets/characters/namukasa/`) | Outfit | Tier | Optimized Size | Body Tris | Teeth (Before→After) | Prims / Morphs / Bones | Skin Factor |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| `namukasa_gameplay.glb` | Modern Kitenge (`school_shirt` + `wrapper_knee`) | `gameplay` | `975 KB` | `16,113` | `7,120 → 1,209` | `20 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_studio.glb` | Modern Kitenge (`school_shirt` + `wrapper_knee`) | `studio` | `1,524 KB` | `38,390` | `7,120 → 1,210` | `21 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_casual_gameplay.glb` | Contemporary Casual | `gameplay` | `1,047 KB` | `28,833` | `7,120 → 1,209` | `18 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_casual_studio.glb` | Contemporary Casual | `studio` | `1,574 KB` | `44,113` | `7,120 → 1,209` | `19 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_active_gameplay.glb` | Courtyard Active | `gameplay` | `981 KB` | `25,298` | `7,120 → 1,210` | `20 / 34 / 29` | `[1,1,1,1]` |
| `namukasa_active_studio.glb` | Courtyard Active | `studio` | `1,409 KB` | `42,241` | `7,120 → 1,209` | `21 / 34 / 29` | `[1,1,1,1]` |

- **Total optional lazy-loaded character payload (all 6 GLBs):** `~7.33 MB` (excluded from Workbox initial precache).
- **Bundle Hygiene:** `ara3d-data` and `assets-src/` remain strictly outside `public/` and `dist/`.



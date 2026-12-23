# BAF-00 — Blender Asset Factory Feasibility Report

> **Status:** **FEASIBLE (Build-Time Development Tooling Only).** Prototype isolated under `assets-src/blender-prototype/banana-tree/`. Zero changes made to runtime rendering, `public/`, `dist/`, characters, vegetation, environments, or gameplay rules.
> **Date:** 2026-12-22
> **Scope:** Evaluates introducing **Blender Python (`bpy`)** strictly as an offline, build-time asset factory complementing Three.js, Ara 3D Gen (`ara3d`), the procedural character generator, and existing procedural courtyard builders.

---

## 1. Execution Environment Inspection

| Property | Measured Value |
| --- | --- |
| **OS / Kernel** | Debian GNU/Linux 12 (`bookworm`), `x86_64`, gVisor (`4.19.0-gvisor`) |
| **GLIBC** | `2.36` (exceeds `manylinux_2_28` requirement) |
| **CPU / RAM** | `2` vCPUs, `4.0 GiB` total RAM (`2.6 GiB` available, `0B` swap) |
| **Disk** | `504 GB` free on both `.` and `/tmp` (container mount) |
| **Execution User** | `uid=0(root)` in container; **zero-root installation method used** |
| **Python** | `/usr/bin/python3` — **Python `3.11.2`** (no `pip`, no `ensurepip`, no `uv`) |
| **Archive Tools** | `tar` present; **`xz` CLI absent** (Python stdlib `lzma`/`tarfile` used instead) |
| **Pre-installed Blender / `bpy`** | **None** (`blender: not found`, `ModuleNotFoundError: No module named 'bpy'`) |
| **Pre-installed Graphics Libs** | `libxkbcommon.so.0`, `libgbm.so.1`, `libX11.so.6`, `libXrender.so.1`, `libXi.so.6`, `libXrandr.so.2`, `libXfixes.so.3`, `libwayland-server.so.0` |
| **Missing System Libs for `bpy`** | `libSM.so.6`, `libICE.so.6` *(resolved via isolated `.deb` extraction — zero root/apt!)* |
| **Network Access** | `download.blender.org` (`HTTP/2 200`), `pypi.org` (`HTTP/2 200`), `deb.debian.org` (`HTTP/2 200`) |

---

## 2. Official Installation Candidates Investigated

| Candidate | Source | Size (Download) | Python Requirement | Verdict |
| --- | --- | ---: | --- | --- |
| **`bpy==4.2.23` LTS wheel** | PyPI (official Blender Foundation, `manylinux_2_28_x86_64`) | `334.0 MB` | `cp311` (**exact match**) | **Selected** — bundles `libembree4`, `OpenColorIO`, `OpenEXR`, `MaterialX`, `boost`, `Cycles`, and `io_scene_gltf2`. Only `libSM.so.6` & `libICE.so.6` needed outside wheel. |
| `bpy==4.5.18` LTS wheel | PyPI (`manylinux_2_28_x86_64`) | `355.5 MB` | `cp311` | Viable newer LTS alternative. |
| `bpy==5.0.1` wheel | PyPI (`manylinux_2_28_x86_64`) | `356.9 MB` | `cp311` | Viable, newer API breaking changes vs 4.2 LTS. |
| `bpy==5.3.1` wheel | PyPI | — | `==3.13.*` | Incompatible with container Python 3.11.2. |
| `blender-4.2.23-linux-x64.tar.xz` | `download.blender.org` | `334.5 MB` | Embedded Python | Viable alternative CLI binary (needs `tar` + Python `lzma` + X11/GL libs; slightly larger runtime footprint). |

---

## 3. Isolated Development-Only Installation & Reproducibility

**Script:** [`scripts/blender/setup_bpy.py`](../../scripts/blender/setup_bpy.py)

- **Zero root privileges, zero `apt-get install`, zero `pip`, zero `xz` CLI required.**
- Downloads pinned official `bpy-4.2.23-cp311-cp311-manylinux_2_28_x86_64.whl` (`SHA256: 9670c0c10b0307e518d4a6b015365a7d7adbfddf99f28889634fe12623ec95ff`) + `numpy-1.26.4` (`17.4 MB`) + two tiny Debian 12 runtime libraries (`libsm6_1.2.3-1_amd64.deb` `35 KB`, `libice6_1.0.10-1_amd64.deb` `59 KB`).
- Extracts everything using Python stdlib (`zipfile`, `ar` parser + `tarfile`) strictly into an isolated prefix outside the repository (`/tmp/sonko-bpy-env` by default).
- Never added to `package.json`, `public/`, `dist/`, or frontend bundles.

### Reproduce & Run
```bash
# 1. Establish isolated dev environment (~9.5s download + extract on cloud link)
python3 scripts/blender/setup_bpy.py --prefix /tmp/sonko-bpy-env

# 2. Generate isolated stylized Ugandan matooke banana tree (LOD0 + LOD1 raw GLBs)
LD_LIBRARY_PATH="/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu" \
PYTHONPATH="/tmp/sonko-bpy-env/site-packages" \
python3 scripts/blender/generate_banana_tree.py

# 3. Optimize with SONKO's WebP + Meshopt stack & verify via Three.js GLTFLoader
npx tsx scripts/blender/verifyBananaTreeGlb.ts
```

---

## 4. Resource Consumption & Headless Performance Measurements

| Metric | Measured Value |
| --- | ---: |
| Wheel download (`bpy 4.2.23`, `334.0 MB`) | `3.8 s` |
| Wheel extraction (`bpy`) | `5.0 s` |
| `numpy 1.26.4` download + extract (`17.4 MB`) | `0.7 s` |
| Isolated disk footprint (`/tmp/sonko-bpy-env`) | **`909 MB`** |
| Cold `import bpy` + `bmesh` | **`635.3 ms`** |
| Process peak RSS memory (after `import bpy`) | **`401.4 MB`** *(~10% of 4.0 GiB total RAM)* |
| `bpy` version / build hash | `4.2.23 LTS` / `d0cbe84903e8` |
| CPU Cycles add-on available | `True` *(for optional future AO/normal baking)* |

---

## 5. Isolated Prototype — Stylized Ugandan Banana Tree (`matooke`)

**Generator:** [`scripts/blender/generate_banana_tree.py`](../../scripts/blender/generate_banana_tree.py)
**Outputs (isolated outside `public/` & `dist/`):** `assets-src/blender-prototype/banana-tree/`

Constructed purely via `bmesh` + NumPy procedural PBR textures:
- Tapered curved **pseudostem** with fibrous vertical sheath striations, corm ground flare (`minZ = 0.0 m`), and hanging dried sheath collars (`LOD0`).
- **Arched V-trough banana leaves** (`10` leaves `LOD0`, `7` leaves `LOD1`) arranged along a golden-angle crown whorl with curved petioles, central unfurling bright chartreuse "cigar" leaf, central midrib, pinnate veins, and alpha-cutout longitudinal wind splits.
- Signature hanging **matooke cooking banana bunch** (curved rachis stalk, `4` hands × `6` fingers in `LOD0` / `2 × 4` in `LOD1`) + drooping plum-magenta flower heart (*empumumpu*).

### 5.1 Geometry, Texture, Material & Optimization Results

| Metric | `LOD0` (Near / Hero) | `LOD1` (Mid / Far) |
| --- | ---: | ---: |
| **Raw Blender GLB (`banana_tree_*_raw.glb`)** | `708.6 KB` (`725,592` B) | `208.3 KB` (`213,324` B) |
| **Optimized GLB (`WebP` + `quantize` + `Meshopt`)** | **`54.5 KB`** (`55,784` B) | **`28.7 KB`** (`29,396` B) |
| **Size Reduction** | **`-92.3%`** (`7.7%` of raw) | **`-86.2%`** (`13.8%` of raw) |
| **Total Triangles** | **`1,772`** | **`708`** |
| **Meshes / Materials** | `7` / `6` | `6` / `5` *(DrySheathCollars omitted, pruned)* |
| **Textures (Embedded → WebP)** | `4 × 512×512` (`671.8 KB` PNG → **`26.1 KB`** WebP) | `4 × 256×256` (`188.6 KB` PNG → **`11.9 KB`** WebP) |
| **Y-Up Bounds (`height`, `minY`, `width × depth`)** | `4.184 m`, `0.000 m`, `5.064 × 4.709 m` | `4.180 m`, `0.000 m`, `4.896 × 4.535 m` |
| **Blender Generation + Export Time** | **`835.7 ms`** | **`149.2 ms`** |
| **Node `@gltf-transform` Optimize Time** | **`195 ms`** | **`48 ms`** |

#### `LOD0` Per-Mesh Triangle Breakdown
- `BananaLeaves`: `770` tris (`530` verts)
- `MatookeBananas`: `432` tris (`288` verts)
- `BananaPetioles`: `240` tris (`160` verts)
- `Pseudostem`: `202` tris (`108` verts)
- `BananaFlowerBud`: `80` tris (`42` verts)
- `RachisStalk`: `40` tris (`25` verts)
- `DrySheathCollars`: `8` tris (`16` verts)

---

## 6. Three.js Loader & Pipeline Compatibility

Verified via [`scripts/blender/verifyBananaTreeGlb.ts`](../../scripts/blender/verifyBananaTreeGlb.ts) using SONKO's exact stack (`@gltf-transform` + `sharp` WebP + `meshoptimizer` + Three.js `GLTFLoader` + `MeshoptDecoder` + `normalizeLoadedModelMaterials()` from `src/scene3d/modelLoader.ts`):

- **Zero NaN vertex positions** across both tiers (`nanPositions = 0`).
- **Exact ground alignment:** `minY = 0.000 m` after Blender Z-up → glTF Y-up conversion (`export_yup=True`).
- **Alpha cutout compatibility:** `BananaLeafFoliage` automatically normalizes to `alphaTest = 0.35`, `transparent = false`, `depthWrite = true`, `DoubleSide` inside `normalizeLoadedModelMaterials()`.
- **Optimization compatibility:** `quantize` + `meshopt` (`medium`) + `sharp` WebP compress cleanly with zero decoder warnings in `GLTFLoader`.

---

## 7. Licensing Summary

| Component | License | Runtime Distribution Impact |
| --- | --- | --- |
| **Blender / `bpy` `4.2.23` LTS** | **GPL-3.0** | **Build-time tool only** (never shipped in browser/PWA/Capacitor). Under GPL FAQ / Blender licensing, **artwork and `.glb` assets produced by Blender belong solely to SONKO and carry zero GPL obligations.** |
| `numpy` `1.26.4` | BSD-3-Clause | Build-time only. |
| `libsm6`, `libice6` (Debian 12) | MIT / X11 | Build-time only (extracted in `/tmp/sonko-bpy-env/libs`). |
| Existing `meshoptimizer` & `@gltf-transform` | MIT | Unchanged. |

---

## 8. Observed Limitations, Blockers & Honest Gaps

1. **`bpy`-as-Python-module teardown segfault (exit 139):** Under gVisor/Linux, the `bpy` wheel's C++ destructor occasionally triggers a `Segmentation fault` **after** Python finishes writing all files. **Workaround verified:** calling `sys.stdout.flush(); os._exit(code)` after `main()` returns clean exit code **`0`** (`CLEAN_EXIT_0`). Using the standalone CLI binary (`blender --background --python`) is an alternative for CI pipelines.
2. **Missing Draco encoder inside `bpy` wheel:** Logs benign `ERROR Draco mesh compression is not available`. **Non-blocker:** SONKO standardizes on **Meshopt**, not Draco.
3. **Opaque meshes defaulted to `doubleSided: true`:** Blender's glTF exporter exported all `6–7` materials as `DoubleSide` because `mat.use_backface_culling` defaulted to `False` on newly created materials. **Future BAF rule:** explicitly set `mat.use_backface_culling = True` on closed opaque parts (`Pseudostem`, `MatookeGreenFruit`, `BananaFlowerHeart`, `Petioles`) to cut fragment overdraw.
4. **glTF exporter texture-node warning:** Linking one `ShaderNodeTexImage` RGBA node to both `Base Color` and `Alpha` logs a harmless `More than one shader node tex image used for a texture` warning.
5. **Ephemeral `/tmp` storage:** `/tmp/sonko-bpy-env` (`909 MB`) is intentionally outside the repository so repo/container snapshots stay lean; fresh containers re-run `setup_bpy.py` (~10 s).
6. **Unverified in this headless container:**
   - **Visual inspection / screenshots** of the rendered banana tree silhouette, leaf tearing, matooke bunch proportions, and lighting response in Three.js **have NOT been visually rendered here**.
   - **GPU frame-time / instanced draw-call FPS** on desktop or mobile hardware **have NOT been measured here**.
   - **WebGL `createImageBitmap` actual pixel decoding** (Node CLI verifier uses a stub to parse `EXT_texture_webp`; real browser testing is required before promoting any BAF asset into `public/`).

---

## 9. Recommendation

**PROCEED cautiously with an opt-in, build-time Blender Asset Factory (`BAF-01+`) — strictly for static/organic hero props and signature Ugandan flora/architecture** (e.g., *matooke* banana groves, jackfruit/mango crowns, woven baskets, jerrycans, stools, roadside stalls) where sculpted curves, clean UVs, and tiny `28–55 KB` WebP+Meshopt GLBs significantly outperform hand-coded Three.js primitives.

- **Keep existing systems in place:** Continue using **Three.js** for runtime rendering/instancing/wind shaders, **Ara 3D Gen (`ara3d`)** for character anatomy/morphs, and existing procedural generators for lightweight terrain/distant silhouettes.
- **Recommended next gated step (when authorized):** Add a single isolated preview option (e.g. `?baf=banana`) or Studio asset preview card to **visually inspect** `banana_tree_lod0_opt.glb` and `lod1_opt.glb` under Kampala lighting and measure instanced GPU cost before authoring any additional BAF assets or replacing any courtyard props.
- **Standardize in `BAF-01`:** `use_backface_culling = True` for closed solids, optional single-material **texture atlas baking** (reducing the banana tree from `6` draw calls → `2` draw calls: opaque atlas + alpha-cutout foliage!), and deterministic manifest/provenance generation mirroring `scripts/generateHybridNamukasa.ts`.

---

## 10. BAF-01 Update — SONKO Library Consolidation

- **No competing Asset Lab created:** Blender prototype inspection and unified catalog browsing are consolidated directly inside the existing **SONKO Library** (`src/components/AssetManager.tsx` + `src/components/LibraryCatalogView.tsx` + `src/components/LibraryAssetPreview.tsx`), accessible both in-game (creator tools) and at `/studio?view=library&asset=ugandan_banana_tree_matooke` inside `CharacterStudioPage.tsx`.
- **Single-sided opaque material fix completed:** `scripts/blender/generate_banana_tree.py` now sets `mat.use_backface_culling = True` on all opaque materials and builds `DrySheathCollars` as closed thin wedges (`+40` tris). Verified outputs:
  - `LOD0`: `1,812` tris (`7` meshes, `6` mats), `710.6 KB` raw → `55.1 KB` WebP/Meshopt (`-92.2%`), `doubleSided=1` (`BananaLeafFoliage` only), `singleSided=6`, `cutout=1`, `height=4.184 m`, `minY=0.000 m`.
  - `LOD1`: `708` tris (`6` meshes, `5` mats), `208.3 KB` raw → `28.7 KB` WebP/Meshopt (`-86.2%`), `doubleSided=1` (`BananaLeafFoliage` only), `singleSided=5`, `cutout=1`, `height=4.180 m`, `minY=0.000 m`.
- **Shutdown segfault workaround (retained):** `bpy 4.2.23 LTS` crashes with exit `139` during Python finalization under gVisor *after* GLB export and report JSONs finish writing. `generate_banana_tree.py` explicitly calls `sys.stdout.flush(); sys.stderr.flush(); os._exit(code)` to exit cleanly with code `0`.
- **Failed export rejection & prod exclusion:** `server.ts` serves `/api/dev/blender-prototypes` and `/api/dev/blender-prototype/:asset/:file` strictly when `NODE_ENV !== 'production'`. Missing/corrupt GLBs, missing reports, non-`verified` status, or `nanPositions > 0` are rejected and never registered as verified assets. `assets-src/` stays outside `public/`, `dist/`, and Android Capacitor builds.
- **Game screen Studio link:** Added a compact `Studio` link inside `src/components/lobby/LobbyTopBar.tsx` (in `/play` only; website `SiteLayout.tsx` remains untouched).


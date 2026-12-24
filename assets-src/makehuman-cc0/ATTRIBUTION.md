# MakeHuman CC0 1.0 Source Assets (Build-Time Only)

- **Origin:** Extracted from `MakeHuman` / `ara3d-data@1.4.0` during SONKO `BCF-06` to eliminate all `ara3d` and `ara3d-data` npm dependencies.
- **License:** CC0 1.0 Universal (Public Domain Dedication) — see `LICENSE.txt` in this folder.
- **Scope:** Strictly build-time source data for `scripts/blender/sonko_character_factory.py` and `scripts/blender/generate_bcf01_foundation.py`.
- **Runtime Hygiene:** Never copy or deploy this folder into `public/` or `dist/`. Only optimized Meshopt/WebP runtime GLBs live in `public/assets/characters/`.

## Included Files
- `base.pack`, `targets.pack` — base MakeHuman `hm08` mesh, joint indices, skin weights, and morphological targets.
- `proxies/eyes_high-poly.pack`, `eyebrows_eyebrow002.pack`, `eyebrows_eyebrow003.pack`, `eyelashes_eyelashes01.pack`, `teeth_teeth_base.pack`.
- `textures/skin_young_african_female_bare.jpg`, `skin_young_african_male_bare.jpg`, `eyes_darkbrown.png`, `hair_afro01.png`, `eyebrows_eyebrow002.png`, `eyebrows_eyebrow003.png`, `eyelashes_eyelashes01.png`, `teeth_teeth_base.png`.

# SONKO — Cinematic Stylized Realism Art Direction

**Status:** Single Authoritative Art Direction Reference (Phase 07B-V.2/V.3 onward)  
**Replaces:** `docs/PHOTOREALISM_WORLD_REFERENCE.md` (retired)

---

## 1. Guiding Artistic Mandate & Master Visual Benchmark

> **Realistic in identity. Stylized in presentation. Authentic in experience.**

SONKO UGANDA 3D adopts **Cinematic Stylized Realism** with a **high-quality 3D animated feature-film aesthetic**: authentic Ugandan environments and characters crafted to evoke childhood memories, cultural warmth, and everyday Ugandan identity.

### Master Visual Reference

- **Primary Artistic Benchmark:** `src/assets/images/hero_sonko_courtyard_play_1795599933272.jpg` is the definitive Village Compound hero image and primary artistic benchmark for the playable 3D world.
- **Target Artistic Qualities to Reproduce in Playable 3D:**
  - Expressive, appealing stylized characters.
  - Believable Ugandan architecture.
  - Rich, sculpted vegetation.
  - Warm, tactile environmental materials.
  - Cinematic lighting and natural shadows.
  - Cohesive colour palettes.
  - Emotional warmth and childhood nostalgia.
- **Explicit Rejections:** We are **not** pursuing photorealism, generic low-poly graphics, noisy high-frequency pixel textures, or photographic textures applied to basic geometry.
- **Rule & Geometry Boundary:** This visual reference defines artistic quality only—not traditional court geometry or gameplay rules. Separately documented authentic SONKO and Kisenda rules (`docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md` and traditional court specs) remain preserved and authoritative for gameplay.

### Supporting Visual Reference Anchors

Alongside the primary Village Home benchmark (`hero_sonko_courtyard_play_1795599933272.jpg`), these supporting references guide regional variety and material tone:

1. **Primary Master Benchmark — Village Home:** `src/assets/images/hero_sonko_courtyard_play_1795599933272.jpg` — Warm red-murram courtyard, believable Ugandan home veranda and corrugated *mabati* gable roofing, sculpted mango and banana vegetation, expressive stylized friends in play, cinematic sunlit shadows, and nostalgic warmth.
2. **Entebbe Lakeshore:** `src/assets/images/world_entebbe_lakeshore_1795599934486.jpg` — Golden sand, emerald-teal Lake Victoria coves, leaning palms, tropical vegetation, and calm open horizons.
3. **Ndere Festival:** `src/assets/images/world_ndere_lanterns_1795599935013.jpg` — Atmospheric dusk/night performance courtyard lit by warm amber lanterns, timber craft, woven textiles, and firelight.
4. **Ejjinja Stone Emblem:** `src/assets/images/sonko_emblem_stone_1794906695885.jpg` — Tactile carved river stone resting in rich warm laterite gravel with chalk dust texture.
5. **Courtyard & Village Mood Backdrop:** `src/assets/images/sonko_courtyard_backdrop_1794906695971.jpg` (with `sonko_launch_backdrop_1795889128307.jpg` as supplemental golden-hour mood).

---

## 2. World Emotional Identities & Visual Character

All five courtyards share **Cinematic Stylized Realism** while maintaining distinct emotional identities:

| World | Emotional Identity | Visual Character |
|---|---|---|
| **Village Compound** *(Benchmark)* | Home and nostalgia | Warm earth, lush vegetation, familiar family architecture |
| **Primary Schoolyard** | Childhood and friendship | Bright, playful, familiar primary school surroundings |
| **Entebbe Lakeside** | Freedom and tranquillity | Golden sand, reflective water, tropical coastal vegetation |
| **Trading Centre** | Community and energy | Colourful roadside shops, weathered buildings, daily social activity |
| **Ndere Festival** | Culture and celebration | Warm lanterns, timber stages, textiles, atmospheric evenings |

*(Other worlds keep their existing implementations until their dedicated Phase 07B artistic passes.)*

---

## 3. Village Compound Benchmark Standards (Three Spatial Layers)

### Layer A — Family Homestead (Immediate Play & Home Ground)
- **Architecture:** Rural Ugandan residential home with warm, subtly weathered limewashed plaster, muted masonry lower plinth, overhanging corrugated *mabati* gable/veranda roofing, timber fascia/posts, rainwater guttering feeding a household water tank, recessed barred casement windows, front concrete veranda steps, kitchen wing, kiln-fired brick compound wall, and slatted timber-and-iron gate.
- **Compound Details:** Hero Mango tree (*Omuyembe*) with bench shade, clay *ensuwa* pot, yellow 20L jerrycans, *akatebe* stool, charcoal *sigiri*, *eyeyo* broom, laundry frame, chicken coop, and Black Mamba utility bicycle—all grounded cleanly onto terrain with contact shadows.
- **Ground & Garden Composition:** Swept warm terracotta-ochre red *murram* earth (`#8a4731`–`#b46b4c`) with smooth FBM tonal breakup, bordered softly by olive-sage East African grass tufts, banana gardens, flowering bougainvillea/hibiscus/lantana shrubs, and dark-loam kitchen beds—keeping the 10-square chalk court and sightlines completely unobstructed.

### Layer B — Surrounding Village (Midground Neighborhood)
- **Homestead Diversity:** Five grounded neighbouring compounds (`east_homestead`, `northeast_ridge`, `south_valley`, `west_hillside`, `north_ridge`) conforming smoothly to natural hillside elevations via `getNeighborhoodBenchGrade` (no artificial craters or floating plinths), featuring distinct rural gable/porch archetypes, doors, shuttered windows, kitchen huts or granaries, split-rail fencing, and brick gate pillars.
- **Connectivity & Cultivation:** Crowned red-murram village lanes and curved footpath spurs (`murramRoads.ts`) feathering naturally into hillside grass, plus cultivated cassava (*muwogo*) and maize *shambas* on tilled loam mounds.

### Layer C — Regional Landscape (Far Countryside & Horizon)
- **Continuous Terrain & Ridges:** Inner terrain (`terrain.ts`), seamless regional skirt (`buildRegionalHorizonSkirt` in `environmentFoundation.ts`), and outward mountain ridge rings (`distantWorld.ts`) must maintain proper upward triangle winding, overlapping elevation floors, and zero white voids or exposed terrain undersides from ground or drone altitudes.
- **Atmospheric Horizon:** Rolling Ugandan ridges, distant pine & broadleaf groves (`pineForestEnvironment.ts`), terraced agricultural patchwork, and clustered gabled hillside hamlets stepping gracefully into cool-warm daylight horizon mist—never flat grey horizon strips.

---

## 4. Material, Foliage & Lighting Discipline

1. **Painterly PBR Surface Control:** Maintain clean multi-channel tactile cues (Albedo + Normal + Roughness/AO separation across matte plaster/earth `0.84–0.96`, foliage `0.62–0.74`, satin wood `0.72–0.82`, and softly oxidized *mabati* `0.56–0.72`), avoiding busy high-frequency speckle, harsh repeating tile stripes, or chrome-like reflections on matte organic surfaces.
2. **Organic Foliage & Zero Cutout Artifacts:** Keep foliage `envMapIntensity` low (`<= 0.25`) and roughness matte-to-satin (`0.64–0.74`) to prevent bright white studio-reflection speckles on leaf cards; use cupped `2x2` spray cards with blended outward normals and depth-varied organic greens (`#284619` interior occlusion to `#7ea33c` sunlit tips).
3. **Nostalgic Daytime & Golden Lighting:** Soft directional sunlight (`PCFSoftShadowMap`), cool equatorial sky fill balancing warm terracotta ground bounce, controlled `ACESFilmicToneMapping` exposure, and coherent `FogExp2` aerial depth integrated cleanly through existing `DaylightPreset` (`auto`, `morning`, `midday`, `golden`, `night`) and weather controls.

---

## 5. Preserved Technical, Gameplay & Performance Standards

1. **Preserve Gameplay & Camera Integrity:** Never alter traditional SONKO court geometry (`sonkoCourt3D.ts`), `groundHeightAt(x, z)` play-surface physics, GLB character rigs (`glbCharacterController.ts`), multiplayer sync, or unrestricted Walk Avatar / Drone Cam exploration and camera presets.
2. **Browser & Android-First Performance:** Shared procedural geometries & textures (`pbrTextures.ts`), quadrant-culled `InstancedMesh` vegetation/architecture batches, zero dynamic shadow casting on far horizon props, `isSoftwareGl` runtime parity, and clean `.dispose()` lifecycle management.
3. **No Unused External Dependencies or Static Fallbacks:** Environments remain 100% real-time navigable 3D scenes with zero heavy post-processing shaders.

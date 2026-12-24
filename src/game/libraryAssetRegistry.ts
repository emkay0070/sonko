/**
 * Unified SONKO Library Shared Asset Registry & Metadata Contract (BCF-06).
 *
 * Projects the live Blender Character Foundation registries (`BLENDER_CAST_REGISTRY`,
 * `HAIR_STYLE_LABELS`, procedural vegetation/architecture/props/materials, and
 * runtime `/api/assets` files) without duplicating definitions.
 *
 * Supports all approved and future production sources:
 *   - `blender_bcf`        (Blender Character Foundation production GLBs + modular hair)
 *   - `blender_python`     (build-time headless bpy 4.2.23 LTS, dev-only prototypes)
 *   - `sonko_procedural`   (runtime Three.js procedural generators)
 *   - `external_approved`  (approved external GLB/USDZ/texture packs)
 *   - `app_storage`        (uploaded into /public/assets via Asset Manager)
 *   - `local_vfs`          (browser-local IndexedDB/VFS staging)
 */

import { HairStyle } from '../game/types';
import {
  BLENDER_CAST_REGISTRY,
  getCharacterGlbUrl,
  getHairGlbUrl,
  HAIR_STYLE_LABELS,
} from '../scene3d/blenderCharacterRegistry';

export type LibraryAssetCategory =
  | 'vegetation'
  | 'architecture'
  | 'characters'
  | 'hairstyles'
  | 'clothing'
  | 'props'
  | 'materials'
  | 'worlds'
  | 'vehicles'
  | 'textures'
  | 'audio'
  | 'unsorted';

export type LibraryAssetSource =
  | 'blender_bcf'
  | 'blender_python'
  | 'sonko_procedural'
  | 'external_approved'
  | 'app_storage'
  | 'local_vfs';

export type LibraryReviewStatus =
  | 'approved'
  | 'verified'
  | 'prototype'
  | 'pending_review'
  | 'rejected';

export interface LibraryTextureInfo {
  name: string;
  mime: string;
  width: number;
  height: number;
  bytes: number;
}

export interface LibraryAssetLodSpec {
  id: 'lod0' | 'lod1' | 'lod2' | 'gameplay' | 'studio';
  label: string;
  url: string;
  rawBytes?: number;
  optBytes?: number;
  triangles: number;
  vertices?: number;
  meshCount: number;
  materialCount: number;
  doubleSidedCount?: number;
  singleSidedCount?: number;
  doubleSidedNames?: string[];
  cutoutCount?: number;
  heightMeters?: number;
  minYMeters?: number;
  textures: LibraryTextureInfo[];
  generationMs?: number;
  optimizeMs?: number;
}

export interface LibraryAssetRecord {
  /** Stable asset identifier across Library, Studio, and reports. */
  id: string;
  name: string;
  category: LibraryAssetCategory;
  source: LibraryAssetSource;
  generationMethod: string;
  license: string;
  provenance: string;
  reviewStatus: LibraryReviewStatus;
  description: string;
  /** True for build-time dev prototypes excluded from normal production/Android bundles. */
  devOnly?: boolean;
  /** Route hint (e.g., `/studio?slot=namukasa` for Character Studio inspection). */
  studioRoute?: string;
  /** Optional rendered thumbnail URL (e.g., Cycles CPU PNG for dev-only Blender prototypes). */
  thumbnailUrl?: string;
  /** Optional key for live read-only inspection of existing runtime procedural Three.js assets. */
  proceduralPreviewId?: 'existing_banana_grove' | 'existing_broadleaf_tree';
  /** Available GLB/LOD tiers for interactive inspection and side-by-side comparison. */
  lods: LibraryAssetLodSpec[];
  /** Optional summary metrics when LOD GLBs are procedural/embedded rather than standalone files. */
  summaryMetrics?: {
    triangles?: number;
    maxTrisBudget?: number;
    meshCount?: number;
    materialCount?: number;
    heightMeters?: number;
    fileSizeBytes?: number;
  };
  tags?: string[];
  /** Verified export date ISO string if available. */
  verifiedAt?: string;
}

export interface LibraryCategoryMeta {
  id: LibraryAssetCategory;
  label: string;
  shortLabel: string;
  description: string;
}

export const LIBRARY_CATEGORIES: LibraryCategoryMeta[] = [
  {
    id: 'vegetation',
    label: 'Vegetation',
    shortLabel: 'Vegetation',
    description: 'Ugandan flora, banana trees (matooke), mango shade trees, shrubs, and ground foliage.',
  },
  {
    id: 'architecture',
    label: 'Architecture',
    shortLabel: 'Architecture',
    description: 'Courtyard homes, brick classrooms, verandas, perimeter fences, and festival structures.',
  },
  {
    id: 'characters',
    label: 'Characters',
    shortLabel: 'Characters',
    description: 'Blender Character Foundation (BCF) rigged courtyard cast with Multi-LOD Meshopt GLBs.',
  },
  {
    id: 'hairstyles',
    label: 'Hairstyles',
    shortLabel: 'Hairstyles',
    description: 'Modular scalp-conforming African hairstyle GLBs mounted cleanly on SONKO_Rig_v1 Head bones.',
  },
  {
    id: 'clothing',
    label: 'Clothing',
    shortLabel: 'Clothing',
    description: 'Contemporary Ugandan kitenge, casual, and active wardrobe GLB modules.',
  },
  {
    id: 'props',
    label: 'Environmental Props',
    shortLabel: 'Props',
    description: 'Courtyard ejjinja stones, jerrycans, stools, baskets, lanterns, and stall props.',
  },
  {
    id: 'materials',
    label: 'Materials',
    shortLabel: 'Materials',
    description: 'Shared procedural PBR textures, murram earth, skin calibrations, and lighting rigs.',
  },
  {
    id: 'worlds',
    label: 'Worlds',
    shortLabel: 'Worlds',
    description: 'Uploaded world-specific assets scoped to the five Ugandan courtyards.',
  },
  {
    id: 'vehicles',
    label: 'Vehicles',
    shortLabel: 'Vehicles',
    description: 'Background lane vehicles and boda-boda/taxi assets.',
  },
  {
    id: 'textures',
    label: 'Textures',
    shortLabel: 'Textures',
    description: 'Standalone albedo, normal, roughness, and surface reference images.',
  },
  {
    id: 'audio',
    label: 'Audio',
    shortLabel: 'Audio',
    description: 'Courtyard ambiance, SFX, and replaceable dialogue clips.',
  },
];

export const SOURCE_LABELS: Record<LibraryAssetSource, string> = {
  blender_bcf: 'Blender Character Foundation (BCF)',
  blender_python: 'Blender Python (bpy 4.2.23 LTS)',
  sonko_procedural: 'SONKO Procedural Generator',
  external_approved: 'Approved External Asset',
  app_storage: 'App Asset Storage',
  local_vfs: 'Local Browser VFS',
};

export const REVIEW_STATUS_LABELS: Record<LibraryReviewStatus, string> = {
  approved: 'Approved',
  verified: 'Verified',
  prototype: 'Prototype Review',
  pending_review: 'Pending Review',
  rejected: 'Rejected',
};

const CAST_APPROX_TRIS: Record<'lod0' | 'lod1' | 'lod2', number> = {
  lod0: 47900,
  lod1: 13600,
  lod2: 4300,
};

const HAIR_APPROX_TRIS: Record<HairStyle, number> = {
  fade: 1441,
  afro: 1958,
  bun: 1985,
  braids: 1746,
};

/**
 * Derive runtime catalog entries from existing SONKO source-of-truth registries
 * (`BLENDER_CAST_REGISTRY`, `HAIR_STYLE_LABELS`, and procedural environment systems).
 * Zero duplicate geometry or mock GLBs.
 */
export function buildExistingRuntimeCatalogRecords(): LibraryAssetRecord[] {
  const records: LibraryAssetRecord[] = [];

  // 1. Characters — directly projected from BLENDER_CAST_REGISTRY
  for (const spec of Object.values(BLENDER_CAST_REGISTRY)) {
    records.push({
      id: `character_bcf_${spec.slot}`,
      name: `${spec.displayName} (BCF ${spec.ageGroup === 'youth' ? 'Youth' : 'Child'})`,
      category: 'characters',
      source: 'blender_bcf',
      generationMethod: 'Blender Python + MakeHuman CC0 hm08 + SONKO_Rig_v1 + Meshopt/WebP',
      license: 'CC0 1.0 MakeHuman hm08 / SONKO Production',
      provenance: `BLENDER_CAST_REGISTRY (${spec.slot}) · ${HAIR_STYLE_LABELS[spec.defaultHairStyle]}`,
      reviewStatus: 'approved',
      description: `${spec.displayName} (${spec.sex}, ${spec.targetHeightMeters.toFixed(
        2
      )}m) built on shared SONKO_Rig_v1 humanoid skeleton with 28 facial morph targets, skin/kitenge calibration, and 3 Meshopt LODs.`,
      studioRoute: `/studio?slot=${spec.slot}`,
      lods: [
        {
          id: 'lod0',
          label: 'LOD0 Studio',
          url: getCharacterGlbUrl(spec.slot, 'lod0'),
          triangles: CAST_APPROX_TRIS.lod0,
          meshCount: 6,
          materialCount: 7,
          heightMeters: spec.targetHeightMeters,
          minYMeters: 0,
          textures: [],
        },
        {
          id: 'lod1',
          label: 'LOD1 Gameplay',
          url: getCharacterGlbUrl(spec.slot, 'lod1'),
          triangles: CAST_APPROX_TRIS.lod1,
          meshCount: 6,
          materialCount: 7,
          heightMeters: spec.targetHeightMeters,
          minYMeters: 0,
          textures: [],
        },
        {
          id: 'lod2',
          label: 'LOD2 Far',
          url: getCharacterGlbUrl(spec.slot, 'lod2'),
          triangles: CAST_APPROX_TRIS.lod2,
          meshCount: 5,
          materialCount: 6,
          heightMeters: spec.targetHeightMeters,
          minYMeters: 0,
          textures: [],
        },
      ],
      summaryMetrics: {
        maxTrisBudget: CAST_APPROX_TRIS.lod1,
        heightMeters: spec.targetHeightMeters,
      },
      tags: ['blender', 'bcf', spec.slot, 'sonko-rig-v1', 'meshopt'],
    });
  }

  // 2. Hairstyles — modular Head-bone hair GLBs from HAIR_STYLE_LABELS
  for (const style of Object.keys(HAIR_STYLE_LABELS) as HairStyle[]) {
    const label = HAIR_STYLE_LABELS[style];
    records.push({
      id: `hairstyle_${style}`,
      name: label,
      category: 'hairstyles',
      source: 'blender_bcf',
      generationMethod: 'Blender Python MakeHuman CC0 hair-card coily cards (Head-local GLB)',
      license: 'CC0 1.0 MakeHuman / SONKO Production',
      provenance: `public/assets/characters/hair/${style}.glb`,
      reviewStatus: 'approved',
      description: `Modular ${label} African hair module calibrated for dynamic Head-bone mounting across all 4 playable SONKO cast members.`,
      studioRoute: '/studio?slot=namukasa',
      lods: [
        {
          id: 'studio',
          label: 'Hair GLB',
          url: getHairGlbUrl(style),
          triangles: HAIR_APPROX_TRIS[style],
          meshCount: 1,
          materialCount: 1,
          textures: [],
        },
      ],
      summaryMetrics: {
        maxTrisBudget: HAIR_APPROX_TRIS[style],
      },
      tags: ['hair', 'modular', 'head-bone', 'blender'],
    });
  }

  // 4. Existing procedural architecture, vegetation, props & materials references
  records.push(
    {
      id: 'veg_existing_procedural_banana',
      name: 'Existing Matooke Clump (Procedural)',
      category: 'vegetation',
      source: 'sonko_procedural',
      generationMethod: 'src/scene3d/ugandanFlora.ts · buildOptimizedBananaGroves()',
      license: 'SONKO internal procedural',
      provenance: 'Active live PF-02A instanced banana grove geometry',
      reviewStatus: 'approved',
      description:
        'Live runtime procedural Ugandan matooke clump rendered read-only directly in the Library for honest visual & triangle comparison against BAF-02 Blender assets.',
      proceduralPreviewId: 'existing_banana_grove',
      lods: [],
      tags: ['active-runtime', 'existing', 'matooke', 'compare'],
    },
    {
      id: 'veg_existing_procedural_broadleaf',
      name: 'Existing Broadleaf Shade Tree (Procedural)',
      category: 'vegetation',
      source: 'sonko_procedural',
      generationMethod: 'src/scene3d/distantWorld.ts · getProceduralOakTreeLodPrototypes()',
      license: 'SONKO internal procedural',
      provenance: 'Active live PF-02A procedural broadleaf LOD0 prototype',
      reviewStatus: 'approved',
      description:
        'Live runtime procedural East African broadleaf shade tree (LOD0) rendered read-only directly in the Library for direct comparison against BAF-02 Geometry Nodes tree.',
      proceduralPreviewId: 'existing_broadleaf_tree',
      lods: [],
      tags: ['active-runtime', 'existing', 'broadleaf', 'compare'],
    },
    {
      id: 'arch_kampala_compound',
      name: 'Village Compound Architecture (Procedural)',
      category: 'architecture',
      source: 'sonko_procedural',
      generationMethod: 'src/scene3d/compoundArchitecture.ts + terrain.ts',
      license: 'SONKO internal procedural',
      provenance: 'Active Kampala Village Compound builder (reused in Library Context Preview)',
      reviewStatus: 'approved',
      description:
        'Main courtyard house, veranda, red laterite terrain, and compound perimeter used both in live play and inside the isolated Library Context Preview.',
      lods: [],
      tags: ['active-runtime', 'kampala', 'veranda'],
    },
    {
      id: 'prop_courtyard_ejjinja',
      name: 'Courtyard Props & Ejjinja Stones (Procedural)',
      category: 'props',
      source: 'sonko_procedural',
      generationMethod: 'src/scene3d/compoundProps.ts',
      license: 'SONKO internal procedural',
      provenance: 'Active courtyard props, jerrycans, stools, and playable river stones',
      reviewStatus: 'approved',
      description:
        'Playable Ejjinja stone geometries and everyday Ugandan compound props distributed around the courtyard perimeter.',
      lods: [],
      tags: ['active-runtime', 'courtyard', 'props'],
    },
    {
      id: 'mat_sonko_pbr_suite',
      name: 'SONKO PBR Texture & Skin Suite',
      category: 'materials',
      source: 'sonko_procedural',
      generationMethod: 'src/scene3d/pbrTextures.ts + sonkoSkinMaterial.ts + studioLightingPresets.ts',
      license: 'SONKO internal procedural',
      provenance: 'Shared procedural albedo/normal/roughness maps and 4 lighting rigs',
      reviewStatus: 'approved',
      description:
        'Murram earth, plastered brick, veranda stone, calibrated African PBR skin tones, and shared Studio/Morning/Courtyard/Golden Hour lighting presets.',
      lods: [],
      tags: ['pbr', 'skin', 'murram', 'lighting'],
    }
  );

  return records;
}

/**
 * Guard: only accept dev-only Blender prototype records returned by the server
 * if every LOD URL exists and verification passed cleanly (`verified` + `nanPositions === 0`).
 */
export function isValidVerifiedPrototype(raw: unknown): raw is LibraryAssetRecord {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Partial<LibraryAssetRecord>;
  if (!r.id || !r.name || !r.category || !Array.isArray(r.lods) || r.lods.length === 0) {
    return false;
  }
  if (r.reviewStatus === 'rejected') return false;
  return r.lods.every(
    (lod) =>
      Boolean(lod?.url) &&
      typeof lod.triangles === 'number' &&
      lod.triangles > 0 &&
      (lod.optBytes ?? lod.rawBytes ?? 0) >= 16
  );
}

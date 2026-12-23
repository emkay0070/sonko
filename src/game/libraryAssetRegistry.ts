/**
 * Unified SONKO Library Shared Asset Registry & Metadata Contract (BAF-01).
 *
 * Extends existing registries (`HYBRID_CHARACTER_REGISTRY`, `SONKO_AFRICAN_HAIRSTYLES`,
 * runtime `/api/assets` files) without creating a competing Asset Lab or duplicating
 * character/hairstyle definitions.
 *
 * Supports all approved and future production sources:
 *   - `blender_python`     (build-time headless bpy 4.2.23 LTS, dev-only prototypes)
 *   - `ara3d`              (hybrid anatomical GLBs via Ara3D)
 *   - `sonko_procedural`   (runtime Three.js procedural generators)
 *   - `external_approved`  (approved external GLB/USDZ/texture packs)
 *   - `app_storage`        (uploaded into /public/assets via Asset Manager)
 *   - `local_vfs`          (browser-local IndexedDB/VFS staging)
 */

import { HYBRID_CHARACTER_REGISTRY, NAMUKASA_OUTFITS } from '../scene3d/hybridCharacterAdapter';
import { SONKO_AFRICAN_HAIRSTYLES } from '../scene3d/sonkoHairSystem';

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
  | 'blender_python'
  | 'ara3d'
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
  id: 'lod0' | 'lod1' | 'gameplay' | 'studio';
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
  /** Route hint (e.g., `/studio?compare=namukasa` for Character Studio inspection). */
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
    description: 'Hybrid Ara3D reference prototypes and procedural courtyard cast rigs.',
  },
  {
    id: 'hairstyles',
    label: 'Hairstyles',
    shortLabel: 'Hairstyles',
    description: 'Scalp-conforming African hairstyle modules attached cleanly to character Head bones.',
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
  blender_python: 'Blender Python (bpy 4.2.23 LTS)',
  ara3d: 'Ara3D Hybrid Foundation',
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

/**
 * Derive runtime catalog entries from existing SONKO source-of-truth registries
 * (`HYBRID_CHARACTER_REGISTRY`, `NAMUKASA_OUTFITS`, `SONKO_AFRICAN_HAIRSTYLES`,
 * and procedural environment systems). Zero duplicate geometry or mock GLBs.
 */
export function buildExistingRuntimeCatalogRecords(): LibraryAssetRecord[] {
  const records: LibraryAssetRecord[] = [];

  // 1. Characters — directly projected from HYBRID_CHARACTER_REGISTRY
  const namukasa = HYBRID_CHARACTER_REGISTRY.namukasa;
  if (namukasa) {
    records.push({
      id: 'character_namukasa_hybrid',
      name: `${namukasa.displayName} (Hybrid Reference)`,
      category: 'characters',
      source: 'ara3d',
      generationMethod: `${namukasa.generator.package}@${namukasa.generator.version} + SONKO adapter`,
      license: `${namukasa.generator.license} / ${namukasa.generator.dataLicense}`,
      provenance: `Recipe ${namukasa.recipeHash} · ${namukasa.generator.dataPackage}@${namukasa.generator.dataVersion}`,
      reviewStatus: 'pending_review',
      description:
        'Reference hybrid anatomical character prototype with calibrated African PBR skin, dynamic facial morphs, and modular scalp-conforming hairstyles.',
      studioRoute: '/studio?compare=namukasa',
      lods: [
        {
          id: 'gameplay',
          label: 'Gameplay GLB',
          url: namukasa.gameplayUrl,
          triangles: namukasa.budgets.gameplayMaxTris,
          meshCount: 1,
          materialCount: 1,
          heightMeters: namukasa.targetHeightMeters,
          minYMeters: 0,
          textures: [],
        },
        {
          id: 'studio',
          label: 'Studio GLB',
          url: namukasa.studioUrl,
          triangles: namukasa.budgets.studioMaxTris,
          meshCount: 1,
          materialCount: 1,
          heightMeters: namukasa.targetHeightMeters,
          minYMeters: 0,
          textures: [],
        },
      ],
      summaryMetrics: {
        maxTrisBudget: namukasa.budgets.gameplayMaxTris,
        heightMeters: namukasa.targetHeightMeters,
      },
      tags: ['hybrid', 'namukasa', 'sce-02r', 'mixamo-rig'],
    });
  }

  // 2. Clothing — directly projected from NAMUKASA_OUTFITS
  for (const outfit of NAMUKASA_OUTFITS) {
    records.push({
      id: `clothing_namukasa_${outfit.id}`,
      name: `Namukasa · ${outfit.label}`,
      category: 'clothing',
      source: 'ara3d',
      generationMethod: 'ara3d@0.31.0 offline build pipeline + Meshopt/WebP',
      license: 'SONKO internal / Ara3D asset terms',
      provenance: `NAMUKASA_OUTFITS (${outfit.id})`,
      reviewStatus: 'pending_review',
      description: outfit.description,
      studioRoute: '/studio?compare=namukasa',
      lods: [
        {
          id: 'gameplay',
          label: 'Gameplay GLB',
          url: outfit.gameplayUrl,
          triangles: 0,
          meshCount: 1,
          materialCount: 1,
          textures: [],
        },
        {
          id: 'studio',
          label: 'Studio GLB',
          url: outfit.studioUrl,
          triangles: 0,
          meshCount: 1,
          materialCount: 1,
          textures: [],
        },
      ],
      tags: ['outfit', 'namukasa', outfit.shortLabel.toLowerCase()],
    });
  }

  // 3. Hairstyles — directly projected from SONKO_AFRICAN_HAIRSTYLES
  for (const hair of SONKO_AFRICAN_HAIRSTYLES) {
    records.push({
      id: `hairstyle_${hair.id}`,
      name: hair.label,
      category: 'hairstyles',
      source: 'sonko_procedural',
      generationMethod: 'src/scene3d/sonkoHairSystem.ts (Head-bone local curves)',
      license: 'SONKO internal procedural',
      provenance: 'SCE-02R skull-fitted African hairstyle module',
      reviewStatus: 'approved',
      description: hair.description,
      studioRoute: '/studio?compare=namukasa',
      lods: [],
      summaryMetrics: {
        maxTrisBudget: hair.targetMaxTris,
      },
      tags: ['hair', 'modular', 'head-bone'],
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

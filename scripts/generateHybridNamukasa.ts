/**
 * Headless Hybrid Character Generator for Namukasa (SCE-02).
 *
 * Uses pinned local `ara3d@0.31.0` + `ara3d-data@1.4.0` (CC0 MakeHuman data)
 * exclusively via ARA3D_DATA — zero external CDN requests, zero Blender,
 * zero CMU motion capture animations, zero LGPL/OpenRAIL-M speech bundles.
 *
 * SCE-02 Refinements (Namukasa ONLY):
 *   1. Eliminates SCE-01 skin double-darkening by exporting `skinTint: '#ffffff'`
 *      so calibrated runtime African skin tones (`sonkoSkinMaterial.ts`) multiply
 *      directly over native `skin_young_african_female` albedo without crushing melanin.
 *   2. Exports `hair: 'none'` so scalp-conforming African hairstyles (`sonkoHairSystem.ts`)
 *      attach dynamically to the `Head` bone with LOD0/LOD1 and zero body reload.
 *   3. Simplifies excessive `Teeth` geometry (7,120 tris -> ~1,140 tris via
 *      `MeshoptSimplifier.simplify` index replacement) while preserving all 34 morph targets.
 *   4. Generates 3 contemporary Ugandan outfits x 2 tiers (gameplay 512px / studio 1024px):
 *        - Outfit A: `modern_kitenge`      -> namukasa_{gameplay,studio}.glb
 *        - Outfit B: `contemporary_casual` -> namukasa_casual_{gameplay,studio}.glb
 *        - Outfit C: `courtyard_active`    -> namukasa_active_{gameplay,studio}.glb
 *   5. Reconciles manifest telemetry: `primitiveCount` (glTF primitives) vs
 *      `morphTargetCount` (34 blendshapes), plus per-outfit teeth & budget stats.
 *
 * Usage:
 *   npx tsx scripts/generateHybridNamukasa.ts
 */

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import { NodeIO, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

export type NamukasaOutfitVariantId =
  | 'modern_kitenge'
  | 'contemporary_casual'
  | 'courtyard_active';

interface OutfitRecipeSpec {
  id: NamukasaOutfitVariantId;
  label: string;
  filePrefix: string;
  description: string;
  garmentParams: Record<string, unknown>;
}

interface TierStats {
  outfitId: NamukasaOutfitVariantId;
  tier: 'gameplay' | 'studio';
  detail: 'low' | 'medium';
  sourceBytes: number;
  optimizedBytes: number;
  compressionRatio: number;
  generationMs: number;
  optimizeMs: number;
  triangleCount: number;
  hairTriangles: number;
  teethTrianglesBefore: number;
  teethTrianglesAfter: number;
  meshCount: number;
  primitiveCount: number;
  boneCount: number;
  boneNames: string[];
  materialCount: number;
  materialNames: string[];
  textureCount: number;
  morphTargetCount: number;
  morphTargetNames: string[];
  animationCount: number;
  skinBaseColorFactor: number[];
  primitiveTriangles: Array<{ material: string; triangles: number; morphTargets: number }>;
  textures: Array<{
    name: string;
    mimeType: string;
    width: number;
    height: number;
    bytes: number;
  }>;
  compression: {
    quantized: boolean;
    meshopt: boolean;
    teethSimplified: boolean;
    textureFormat: string;
    maxTextureDim: number;
  };
  outputPath: string;
}

const ROOT = process.cwd();
const ARA3D_CLI = path.resolve(ROOT, 'node_modules/ara3d/dist/cli.js');
const ARA3D_DATA_DIR = path.resolve(ROOT, 'node_modules/ara3d-data/assets');
const SRC_DIR = path.resolve(ROOT, 'assets-src/characters/namukasa');
const OUT_DIR = path.resolve(ROOT, 'public/assets/characters/namukasa');
const TMP_CACHE = path.join(os.tmpdir(), 'sonko-ara3d-cache');

/**
 * Shared base anatomy & identity parameters for Namukasa (SCE-02).
 * Note: ara3d's schema enforces minimum `ageYears = 12`. We pair `ageYears: 12`
 * with subtle youthful `proportions: 0.42` and gentle cheek/chin fullness while
 * preserving Namukasa's approved anatomical identity from SCE-01.
 * The runtime adapter scales the skeleton cleanly to 1.31m slot height.
 */
const NAMUKASA_BASE_PARAMS: Record<string, unknown> = {
  name: 'namukasa',
  gender: 0,
  ageYears: 12,
  height: 0.25,
  weight: 0.42,
  muscle: 0.40,
  proportions: 0.42,
  african: 0.96,
  asian: 0.02,
  caucasian: 0.02,
  skin: 'young_african_female',
  // CRITICAL (SCE-02): Export neutral white multiplier so native melanin albedo
  // is never double-darkened inside the GLB. Runtime tones are calibrated by sonkoSkinMaterial.ts.
  skinTint: '#ffffff',
  eyes: 'blackbrown',
  eyebrows: 'eyebrow010',
  eyelashes: 'eyelashes01',
  // CRITICAL (SCE-02): Hair attaches dynamically via `sonkoHairSystem.ts` (4 selectable African styles).
  hair: 'none',
  hairColor: '#1A1412',
  outfit: 'none',
  rig: 'game_lite',
  restPose: 'A',
  faceBones: true,
  expression: 'neutral',
  faceShapes: true,
  speechShapes: true,
  teeth: 'teeth_shape01',
  tongue: true,
  animations: false,
};

const OUTFIT_SPECS: OutfitRecipeSpec[] = [
  {
    id: 'modern_kitenge',
    label: 'Modern Kitenge',
    filePrefix: 'namukasa',
    description:
      'Contemporary tailored peplum top and knee-length pencil skirt in cobalt/gold Ankara floral with flat sandals.',
    garmentParams: {
      top: 'peplum_top',
      bottom: 'pencil_skirt_midi',
      garmentStyles: {
        peplum_top: {
          pattern: 'ankara_floral',
          color: '#1756CC',
          color2: '#FACC15',
        },
        pencil_skirt_midi: {
          pattern: 'ankara_floral',
          color: '#1756CC',
          color2: '#FACC15',
        },
      },
      shoes: 'sandals',
    },
  },
  {
    id: 'contemporary_casual',
    label: 'Contemporary Casual',
    filePrefix: 'namukasa_casual',
    description:
      'Everyday Kampala youth style: relaxed terracotta jersey tee, dark-wash baggy denim jeans, and courtyard sneakers.',
    garmentParams: {
      top: 'oversized_tee',
      bottom: 'baggy_jeans',
      garmentStyles: {
        oversized_tee: {
          pattern: 'jersey',
          color: '#D96B38',
          color2: '#FAF3E8',
        },
        baggy_jeans: {
          pattern: 'denim',
          color: '#2B4C7E',
        },
      },
      shoes: 'sneakers',
    },
  },
  {
    id: 'courtyard_active',
    label: 'Courtyard Active',
    filePrefix: 'namukasa_active',
    description:
      'Athletic hopscotch play outfit: teal/gold jersey shirt (#7), dark slate resort shorts, and flexible sneakers.',
    garmentParams: {
      top: 'football_shirt',
      bottom: 'resort_shorts',
      garmentStyles: {
        football_shirt: {
          pattern: 'jersey',
          color: '#0F766E',
          color2: '#FACC15',
          number: 7,
        },
        resort_shorts: {
          pattern: 'solid',
          color: '#1E293B',
        },
      },
      shoes: 'sneakers',
    },
  },
];

function computeHash(obj: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

/**
 * Simplifies high-poly `Teeth` primitive index buffer ONLY (leaving vertex count
 * and all 34 morph target attribute arrays 100% intact and index-aligned!).
 */
function simplifyTeethInPlace(doc: Document): { before: number; after: number } {
  let before = 0;
  let after = 0;

  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const matName = prim.getMaterial()?.getName() || '';
      if (!/^teeth$/i.test(matName)) continue;

      const idxAcc = prim.getIndices();
      const posAcc = prim.getAttribute('POSITION');
      if (!idxAcc || !posAcc) continue;

      const srcIdx = idxAcc.getArray();
      const srcPos = posAcc.getArray();
      if (!srcIdx || !srcPos) continue;

      before = Math.round(srcIdx.length / 3);
      if (before <= 1600) {
        after = before;
        continue;
      }

      const indicesU32 =
        srcIdx instanceof Uint32Array ? srcIdx : new Uint32Array(srcIdx);
      const posF32 =
        srcPos instanceof Float32Array ? srcPos : new Float32Array(srcPos);

      // Target ~1,200 triangles (83% reduction from 7,120) with tight 0.001 error cap
      const targetIndexCount = Math.max(900, Math.floor((indicesU32.length * 0.17) / 3) * 3);
      const [simplifiedIdx, achievedErr] = MeshoptSimplifier.simplify(
        indicesU32,
        posF32,
        3,
        targetIndexCount,
        0.0015
      );

      // Keep index buffer element type compatible with vertex count
      const fitsU16 = posAcc.getCount() <= 65535;
      const newArr = fitsU16
        ? new Uint16Array(simplifiedIdx)
        : new Uint32Array(simplifiedIdx);
      idxAcc.setArray(newArr);
      after = Math.round(simplifiedIdx.length / 3);

      console.log(
        `    [teeth] Simplified ${before} -> ${after} tris (err=${achievedErr.toFixed(5)}, morphTargets=${prim.listTargets().length})`
      );
    }
  }

  return { before, after };
}

function inspectDocument(
  doc: Document
): Omit<
  TierStats,
  | 'outfitId'
  | 'tier'
  | 'detail'
  | 'sourceBytes'
  | 'optimizedBytes'
  | 'compressionRatio'
  | 'generationMs'
  | 'optimizeMs'
  | 'teethTrianglesBefore'
  | 'teethTrianglesAfter'
  | 'compression'
  | 'outputPath'
> {
  const root = doc.getRoot();
  const primitiveTriangles: Array<{
    material: string;
    triangles: number;
    morphTargets: number;
  }> = [];
  let triangleCount = 0;
  let hairTriangles = 0;
  let primitiveCount = 0;
  const morphTargetNames: string[] = [];

  for (const mesh of root.listMeshes()) {
    const extras = mesh.getExtras() as { targetNames?: string[] } | undefined;
    if (extras?.targetNames && morphTargetNames.length === 0) {
      morphTargetNames.push(...extras.targetNames);
    }
    for (const prim of mesh.listPrimitives()) {
      primitiveCount += 1;
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      const tris = Math.round(
        idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0
      );
      triangleCount += tris;
      const matName = prim.getMaterial()?.getName() || 'Unnamed';
      primitiveTriangles.push({
        material: matName,
        triangles: tris,
        morphTargets: prim.listTargets().length,
      });
      if (/hair|braid|afro|curl|loc/i.test(matName)) {
        hairTriangles += tris;
      }
    }
  }

  const skinMat = root.listMaterials().find((m) => /^skin$/i.test(m.getName()));
  const skinBaseColorFactor = skinMat ? skinMat.getBaseColorFactor() : [1, 1, 1, 1];

  const skin = root.listSkins()[0];
  const boneNames = skin ? skin.listJoints().map((j) => j.getName()) : [];
  const materialNames = root.listMaterials().map((m) => m.getName());
  const textures = root.listTextures().map((tex) => {
    const size = tex.getSize() ?? [0, 0];
    return {
      name: tex.getName() || 'texture',
      mimeType: tex.getMimeType() || 'application/octet-stream',
      width: size[0],
      height: size[1],
      bytes: tex.getImage()?.byteLength ?? 0,
    };
  });

  return {
    triangleCount,
    hairTriangles,
    meshCount: root.listMeshes().length,
    primitiveCount,
    boneCount: boneNames.length,
    boneNames,
    materialCount: materialNames.length,
    materialNames,
    textureCount: textures.length,
    morphTargetCount: morphTargetNames.length,
    morphTargetNames,
    animationCount: root.listAnimations().length,
    skinBaseColorFactor: skinBaseColorFactor.map((v) => +v.toFixed(4)),
    primitiveTriangles,
    textures,
  };
}

async function tryLoadSharp(): Promise<unknown | null> {
  try {
    const mod = await import('sharp');
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

async function optimizeGlb(
  srcPath: string,
  outPath: string,
  opts: { maxTexDim: number; quality: number; sharpEncoder: unknown | null }
): Promise<{
  optimizeMs: number;
  quantized: boolean;
  meshoptApplied: boolean;
  teethSimplified: boolean;
  teethTrianglesBefore: number;
  teethTrianglesAfter: number;
  textureFormat: string;
  stats: ReturnType<typeof inspectDocument>;
}> {
  const t0 = Date.now();
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
    });

  const doc = await io.read(srcPath);
  const skinsBefore = doc.getRoot().listSkins().length;

  // Simplify Teeth BEFORE quantization so float32 positions feed MeshoptSimplifier cleanly
  const teethStats = simplifyTeethInPlace(doc);

  // Clean duplicate resources & unreferenced nodes before compression
  await doc.transform(dedup(), prune({ keepLeaves: true }));

  // Ensure Skin material baseColorFactor stays strictly white [1,1,1,1] (no double-darkening)
  for (const mat of doc.getRoot().listMaterials()) {
    if (/^skin$/i.test(mat.getName())) {
      mat.setBaseColorFactor([1, 1, 1, 1]);
      mat.setMetallicFactor(0);
    }
  }

  let textureFormat = 'original';
  if (opts.sharpEncoder) {
    await doc.transform(
      textureCompress({
        encoder: opts.sharpEncoder,
        targetFormat: 'webp',
        resize: [opts.maxTexDim, opts.maxTexDim],
        quality: opts.quality,
      })
    );
    textureFormat = 'webp';
  }

  // Apply safe quantization + Meshopt compression while preserving skin joints/weights & morph targets
  await doc.transform(
    quantize({
      quantizePosition: 14,
      quantizeNormal: 10,
      quantizeTexcoord: 12,
      quantizeColor: 8,
      quantizeGeneric: 12,
      normalizeWeights: true,
    }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  );

  // Ensure zero CMU animations slipped in
  for (const anim of doc.getRoot().listAnimations()) {
    anim.dispose();
  }

  const outBinary = await io.writeBinary(doc);
  fs.writeFileSync(outPath, outBinary);

  // Re-read written GLB to guarantee self-contained integrity
  const verifyDoc = await io.read(outPath);
  const stats = inspectDocument(verifyDoc);
  if (skinsBefore > 0 && stats.boneCount === 0) {
    throw new Error(`Optimization lost skeleton (skinsBefore=${skinsBefore}, bonesAfter=0)`);
  }

  return {
    optimizeMs: Date.now() - t0,
    quantized: true,
    meshoptApplied: true,
    teethSimplified: teethStats.after < teethStats.before,
    teethTrianglesBefore: teethStats.before,
    teethTrianglesAfter: teethStats.after,
    textureFormat,
    stats,
  };
}

function generateSourceGlb(
  tag: string,
  detail: 'low' | 'medium',
  recipeFile: string,
  destPath: string
): number {
  const tierOutDir = path.join(TMP_CACHE, `out-${tag}`);
  fs.rmSync(tierOutDir, { recursive: true, force: true });
  fs.mkdirSync(tierOutDir, { recursive: true });

  const t0 = Date.now();
  execFileSync(
    'node',
    [
      ARA3D_CLI,
      'export',
      '--params',
      recipeFile,
      '--detail',
      detail,
      '--no-animations',
      '--formats',
      'glb',
      '--out',
      tierOutDir,
    ],
    {
      env: {
        ...process.env,
        ARA3D_DATA: ARA3D_DATA_DIR,
        ARA3D_CACHE: TMP_CACHE,
      },
      stdio: 'pipe',
    }
  );
  const genMs = Date.now() - t0;

  const glbFile = fs.readdirSync(tierOutDir).find((f) => f.endsWith('.glb'));
  if (!glbFile) {
    throw new Error(`ara3d did not emit a GLB for ${tag}`);
  }
  fs.copyFileSync(path.join(tierOutDir, glbFile), destPath);
  return genMs;
}

async function main() {
  if (!fs.existsSync(ARA3D_CLI) || !fs.existsSync(ARA3D_DATA_DIR)) {
    throw new Error('ara3d@0.31.0 or ara3d-data@1.4.0 missing in node_modules');
  }

  fs.mkdirSync(SRC_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(TMP_CACHE, { recursive: true });

  const sharpEncoder = await tryLoadSharp();
  console.log(`[SCE-02] Using local ARA3D_DATA=${ARA3D_DATA_DIR}`);
  console.log(
    `[SCE-02] Texture encoder: ${sharpEncoder ? 'sharp (webp resize)' : 'none (preserving source textures)'}`
  );

  const tiers: Array<{
    tier: 'gameplay' | 'studio';
    detail: 'low' | 'medium';
    maxTexDim: number;
    quality: number;
  }> = [
    { tier: 'gameplay', detail: 'low', maxTexDim: 512, quality: 82 },
    { tier: 'studio', detail: 'medium', maxTexDim: 1024, quality: 86 },
  ];

  const outfitManifest: Record<
    string,
    {
      id: NamukasaOutfitVariantId;
      label: string;
      description: string;
      recipeHash: string;
      tiers: { gameplay?: TierStats; studio?: TierStats };
    }
  > = {};

  for (const outfit of OUTFIT_SPECS) {
    const araInput = {
      kind: 'ara-character' as const,
      version: 1 as const,
      params: {
        ...NAMUKASA_BASE_PARAMS,
        ...outfit.garmentParams,
      },
    };
    const recipeFile = path.join(SRC_DIR, `${outfit.filePrefix}.recipe.json`);
    fs.writeFileSync(recipeFile, JSON.stringify(araInput, null, 2) + '\n', 'utf8');
    const recipeHash = computeHash(araInput);

    const outfitResult: {
      id: NamukasaOutfitVariantId;
      label: string;
      description: string;
      recipeHash: string;
      tiers: { gameplay?: TierStats; studio?: TierStats };
    } = {
      id: outfit.id,
      label: outfit.label,
      description: outfit.description,
      recipeHash,
      tiers: {},
    };

    for (const cfg of tiers) {
      const tag = `${outfit.filePrefix}_${cfg.tier}`;
      const srcGlb = path.join(SRC_DIR, `${tag}_src.glb`);
      const outGlb = path.join(OUT_DIR, `${tag}.glb`);

      console.log(`[SCE-02] Generating ${outfit.id} / ${cfg.tier} (${cfg.detail})...`);
      const generationMs = generateSourceGlb(tag, cfg.detail, recipeFile, srcGlb);
      const sourceBytes = fs.statSync(srcGlb).size;

      console.log(`[SCE-02] Optimizing ${tag} (maxTex=${cfg.maxTexDim}, meshopt, teeth-simplify)...`);
      const opt = await optimizeGlb(srcGlb, outGlb, {
        maxTexDim: cfg.maxTexDim,
        quality: cfg.quality,
        sharpEncoder,
      });
      const optimizedBytes = fs.statSync(outGlb).size;

      const entry: TierStats = {
        outfitId: outfit.id,
        tier: cfg.tier,
        detail: cfg.detail,
        sourceBytes,
        optimizedBytes,
        compressionRatio: +(optimizedBytes / Math.max(1, sourceBytes)).toFixed(3),
        generationMs,
        optimizeMs: opt.optimizeMs,
        teethTrianglesBefore: opt.teethTrianglesBefore,
        teethTrianglesAfter: opt.teethTrianglesAfter,
        ...opt.stats,
        compression: {
          quantized: opt.quantized,
          meshopt: opt.meshoptApplied,
          teethSimplified: opt.teethSimplified,
          textureFormat: opt.textureFormat,
          maxTextureDim: cfg.maxTexDim,
        },
        outputPath: `/assets/characters/namukasa/${tag}.glb`,
      };
      outfitResult.tiers[cfg.tier] = entry;

      console.log(
        `[SCE-02] ${tag}: ${(sourceBytes / 1024).toFixed(0)} KB -> ${(optimizedBytes / 1024).toFixed(0)} KB ` +
          `(${(entry.compressionRatio * 100).toFixed(1)}%), tris=${entry.triangleCount}, ` +
          `teeth=${entry.teethTrianglesBefore}->${entry.teethTrianglesAfter}, ` +
          `prims=${entry.primitiveCount}, morphs=${entry.morphTargetCount}, bones=${entry.boneCount}, ` +
          `skinFactor=[${entry.skinBaseColorFactor.join(',')}]`
      );
    }

    outfitManifest[outfit.id] = outfitResult;
  }

  const defaultOutfit = outfitManifest.modern_kitenge;
  const manifest = {
    schemaVersion: '2.0.0',
    milestone: 'SCE-02',
    characterId: 'namukasa',
    displayName: 'Namukasa',
    targetHeightMeters: 1.31,
    recipeHash: defaultOutfit.recipeHash,
    ageSchemaLimit: {
      configuredAgeYears: 12,
      araMinimumAgeYears: 12,
      youthfulProportionsApplied: 0.42,
      note: 'ara3d schema enforces ageYears >= 12; adapter scales skeleton cleanly to 1.31m courtyard height.',
    },
    skinCalibration: {
      exportedSkinTint: '#ffffff',
      baseColorFactorWhite: true,
      runtimeMaterialSystem: 'src/scene3d/sonkoSkinMaterial.ts',
    },
    hairSystem: {
      embeddedInGlb: false,
      runtimeHairSystem: 'src/scene3d/sonkoHairSystem.ts',
      selectableStyles: ['cornrows', 'afro_puffs', 'braided_ponytail', 'short_afro'],
      gameplayMaxTris: 8000,
    },
    generator: {
      package: 'ara3d',
      version: '0.31.0',
      license: 'MIT',
      dataPackage: 'ara3d-data',
      dataVersion: '1.4.0',
      dataLicense: 'CC0-1.0',
      offlineLocalAssets: true,
      cmuAnimationsIncluded: false,
      speechComponentsIncluded: false,
    },
    // Backwards-compatible top-level `tiers` mirroring default `modern_kitenge` outfit
    tiers: {
      gameplay: defaultOutfit.tiers.gameplay,
      studio: defaultOutfit.tiers.studio,
    },
    outfits: outfitManifest,
  };

  fs.writeFileSync(
    path.join(OUT_DIR, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
    'utf8'
  );
  console.log(`[SCE-02] Wrote manifest -> ${path.join(OUT_DIR, 'manifest.json')}`);
}

main().catch((err) => {
  console.error('[SCE-02] Generation failed:', err);
  process.exit(1);
});

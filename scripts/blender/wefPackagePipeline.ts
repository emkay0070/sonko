/**
 * WEF-01 / WEF-02 / WEF-05 — World Asset Optimization & Location Package Manifest Pipeline.
 *
 * Provides repeatable build-time optimization (`dedup` + `prune` + WebP texture
 * compression + `quantize` + `meshopt`), Three.js bounds/origin/material validation,
 * and Decision 16 versioned package manifests for all 5 SONKO World Locations:
 *   - kampala_compound (bundled_offline)
 *   - primary_schoolyard (on_demand_cached)
 *   - entebbe_lakeside (on_demand_cached)
 *   - trading_centre (on_demand_cached)
 *   - ndere_festival (on_demand_cached)
 *
 * Usage:
 *   npx tsx scripts/blender/wefPackagePipeline.ts --dry-run
 *   npx tsx scripts/blender/wefPackagePipeline.ts --generate-manifests
 *   npx tsx scripts/blender/wefPackagePipeline.ts --package-all
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { normalizeLoadedModelMaterials } from '../../src/scene3d/modelLoader';
import type { WorldPlaceId } from '../../src/game/progression';

export interface LocationPackageAssetEntry {
  assetId: string;
  tier: 'lod0' | 'lod1' | 'lod2';
  relativeUrl: string;
  bytes: number;
  sha256: string;
  triangles: number;
  boundsMinY: number;
  boundsHeight: number;
}

export interface LocationPackageManifest {
  schemaVersion: '1.0.0';
  milestone: 'WEF-02';
  packageId: WorldPlaceId;
  version: string;
  storageTier: 'bundled_offline' | 'on_demand_cached';
  assetPipeline: 'blender_wef' | 'procedural_legacy';
  estimatedDownloadMb: number;
  generatedAt: string;
  polygonBudgets: {
    lod0MaxTris: number;
    lod1MaxTris: number;
    lod2MaxTris: number;
  };
  assets: LocationPackageAssetEntry[];
}

export interface OptimizeAssetOptions {
  rawGlbPath: string;
  outGlbPath: string;
  tier: 'lod0' | 'lod1' | 'lod2';
  maxTriangles: number;
  minHeightMeters?: number;
  maxHeightMeters?: number;
  allowedDoubleSided?: string[];
}

export interface OptimizeAssetResult {
  rawBytes: number;
  optBytes: number;
  triangles: number;
  meshCount: number;
  minY: number;
  height: number;
  sha256: string;
}

const PLACES: WorldPlaceId[] = [
  'kampala_compound',
  'primary_schoolyard',
  'entebbe_lakeside',
  'trading_centre',
  'ndere_festival',
];

const TIER_MAX_TRIS: Record<'lod0' | 'lod1' | 'lod2', number> = {
  lod0: 16000,
  lod1: 6500,
  lod2: 2400,
};

const PACKAGE_DEFAULTS: Record<
  WorldPlaceId,
  {
    storageTier: 'bundled_offline' | 'on_demand_cached';
    assetPipeline: 'blender_wef' | 'procedural_legacy';
    estimatedDownloadMb: number;
  }
> = {
  kampala_compound: {
    storageTier: 'bundled_offline',
    assetPipeline: 'blender_wef',
    estimatedDownloadMb: 0,
  },
  primary_schoolyard: {
    storageTier: 'on_demand_cached',
    assetPipeline: 'blender_wef',
    estimatedDownloadMb: 0.2,
  },
  entebbe_lakeside: {
    storageTier: 'on_demand_cached',
    assetPipeline: 'blender_wef',
    estimatedDownloadMb: 0.2,
  },
  trading_centre: {
    storageTier: 'on_demand_cached',
    assetPipeline: 'blender_wef',
    estimatedDownloadMb: 0.2,
  },
  ndere_festival: {
    storageTier: 'on_demand_cached',
    assetPipeline: 'blender_wef',
    estimatedDownloadMb: 0.2,
  },
};

function ensureHeadlessDomPolyfills(): void {
  const g = globalThis as Record<string, unknown>;
  if (!g.self) g.self = globalThis;
  if (!g.createImageBitmap) {
    g.createImageBitmap = async () => ({ width: 512, height: 512, close: () => {} });
  }
  if (!g.document) {
    g.document = {
      createElementNS: () => ({
        addEventListener: () => {},
        removeEventListener: () => {},
        set src(_v: string) {},
      }),
    };
  }
}

export function createLocationPackageManifest(
  packageId: WorldPlaceId,
  assets: LocationPackageAssetEntry[] = [],
  version = '1.0.0'
): LocationPackageManifest {
  const cfg = PACKAGE_DEFAULTS[packageId];
  const totalBytes = assets.reduce((acc, a) => acc + a.bytes, 0);
  const estMb =
    cfg.storageTier === 'bundled_offline'
      ? 0
      : assets.length > 0
        ? Math.max(0.05, Math.round((totalBytes / (1024 * 1024)) * 100) / 100)
        : cfg.estimatedDownloadMb;
  return {
    schemaVersion: '1.0.0',
    milestone: 'WEF-02',
    packageId,
    version,
    storageTier: cfg.storageTier,
    assetPipeline: cfg.assetPipeline,
    estimatedDownloadMb: estMb,
    generatedAt: new Date().toISOString(),
    polygonBudgets: {
      lod0MaxTris: TIER_MAX_TRIS.lod0,
      lod1MaxTris: TIER_MAX_TRIS.lod1,
      lod2MaxTris: TIER_MAX_TRIS.lod2,
    },
    assets,
  };
}

async function inspectGlbStats(
  glbPath: string,
  allowedDoubleSided?: string[]
): Promise<{
  bytes: number;
  sha256: string;
  triangles: number;
  meshCount: number;
  minY: number;
  height: number;
}> {
  ensureHeadlessDomPolyfills();
  await MeshoptDecoder.ready;

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const optBuf = fs.readFileSync(glbPath);
  const arrayBuf = optBuf.buffer.slice(optBuf.byteOffset, optBuf.byteOffset + optBuf.byteLength);
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(arrayBuf, '', resolve, reject);
  });

  normalizeLoadedModelMaterials(gltf.scene, 4);
  gltf.scene.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3());

  let meshCount = 0;
  let triangles = 0;
  gltf.scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    triangles += Math.round(geo.index ? geo.index.count / 3 : pos ? pos.count / 3 : 0);
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const std = m as THREE.MeshStandardMaterial;
      if (std.side === THREE.DoubleSide) {
        const name = std.name || '';
        const allowed =
          allowedDoubleSided?.includes(name) ||
          /leaf|foliage|grass|blade|weed|bloom|flower|frond|papyrus|lusuku|pawpaw|cassava|thatch|reed/i.test(
            name
          );
        if (!allowed) {
          throw new Error(`Disallowed double-sided material on ${glbPath}: ${name}`);
        }
      }
    }
  });

  const sha256 = crypto.createHash('sha256').update(optBuf).digest('hex');
  return {
    bytes: optBuf.byteLength,
    sha256,
    triangles,
    meshCount,
    minY: +box.min.y.toFixed(3),
    height: +size.y.toFixed(3),
  };
}

export async function optimizeAndValidateWefAsset(
  opts: OptimizeAssetOptions
): Promise<OptimizeAssetResult> {
  ensureHeadlessDomPolyfills();
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);

  let sharpEncoder: unknown | null = null;
  try {
    const mod = await import('sharp');
    sharpEncoder = mod.default ?? mod;
  } catch {
    sharpEncoder = null;
  }

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
    });

  const rawBytes = fs.statSync(opts.rawGlbPath).size;
  const doc = await io.read(opts.rawGlbPath);
  await doc.transform(dedup(), prune({ keepLeaves: true }));

  if (sharpEncoder && doc.getRoot().listTextures().length > 0) {
    const baseMax = opts.tier === 'lod0' ? 512 : opts.tier === 'lod1' ? 256 : 128;
    const normalMax = opts.tier === 'lod0' ? 256 : 128;
    await doc.transform(
      textureCompress({
        encoder: sharpEncoder,
        targetFormat: 'webp',
        slots: /^(?!normalTexture).*$/,
        resize: [baseMax, baseMax],
        quality: 82,
      }),
      textureCompress({
        encoder: sharpEncoder,
        targetFormat: 'webp',
        slots: /^normalTexture$/,
        resize: [normalMax, normalMax],
        quality: 78,
      })
    );
  }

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

  const optBin = await io.writeBinary(doc);
  fs.mkdirSync(path.dirname(opts.outGlbPath), { recursive: true });
  fs.writeFileSync(opts.outGlbPath, optBin);

  const stats = await inspectGlbStats(opts.outGlbPath, opts.allowedDoubleSided);

  if (stats.triangles > opts.maxTriangles) {
    throw new Error(
      `${opts.outGlbPath} exceeds ${opts.tier} budget: ${stats.triangles} > ${opts.maxTriangles}`
    );
  }
  if (stats.minY < -0.15 || stats.minY > 0.15) {
    throw new Error(`${opts.outGlbPath} origin not grounded: minY=${stats.minY}`);
  }
  if (opts.minHeightMeters !== undefined && stats.height < opts.minHeightMeters) {
    throw new Error(`${opts.outGlbPath} below min height: ${stats.height}`);
  }
  if (opts.maxHeightMeters !== undefined && stats.height > opts.maxHeightMeters) {
    throw new Error(`${opts.outGlbPath} above max height: ${stats.height}`);
  }

  return {
    rawBytes,
    optBytes: stats.bytes,
    triangles: stats.triangles,
    meshCount: stats.meshCount,
    minY: stats.minY,
    height: stats.height,
    sha256: stats.sha256,
  };
}

async function copyBaf03FoundationToKampala(outKampalaDir: string): Promise<number> {
  const bafRoot = path.resolve(process.cwd(), 'assets-src/blender-prototype/baf03-compound');
  if (!fs.existsSync(bafRoot)) return 0;

  let copied = 0;
  fs.mkdirSync(outKampalaDir, { recursive: true });
  for (const entry of fs.readdirSync(bafRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const assetDir = path.join(bafRoot, entry.name);
    for (const tier of ['lod0', 'lod1'] as const) {
      const srcOpt = path.join(assetDir, `${entry.name}_${tier}_opt.glb`);
      const srcPlain = path.join(assetDir, `${entry.name}_${tier}.glb`);
      const srcGlb = fs.existsSync(srcOpt) ? srcOpt : fs.existsSync(srcPlain) ? srcPlain : null;
      if (srcGlb) {
        const destGlb = path.join(outKampalaDir, `${entry.name}_${tier}.glb`);
        fs.copyFileSync(srcGlb, destGlb);
        copied++;
      }
    }
  }
  return copied;
}

async function optimizeRawWorldAssets(): Promise<number> {
  const rawRoot = path.resolve(process.cwd(), 'assets-src/worlds');
  const outRoot = path.resolve(process.cwd(), 'public/assets/worlds');
  let processed = 0;

  for (const placeId of PLACES) {
    const rawDir = path.join(rawRoot, placeId, 'raw');
    if (!fs.existsSync(rawDir)) continue;
    const outDir = path.join(outRoot, placeId);
    fs.mkdirSync(outDir, { recursive: true });

    const rawFiles = fs
      .readdirSync(rawDir)
      .filter((f) => f.endsWith('_raw.glb'))
      .sort();

    for (const file of rawFiles) {
      const m = /^(.+)_(lod0|lod1|lod2)_raw\.glb$/.exec(file);
      if (!m) continue;
      const [, assetId, tierStr] = m;
      const tier = tierStr as 'lod0' | 'lod1' | 'lod2';
      const rawGlbPath = path.join(rawDir, file);
      const outGlbPath = path.join(outDir, `${assetId}_${tier}.glb`);
      const res = await optimizeAndValidateWefAsset({
        rawGlbPath,
        outGlbPath,
        tier,
        maxTriangles: TIER_MAX_TRIS[tier],
      });
      processed++;
      console.log(
        `[wefPackagePipeline] ${placeId}/${assetId}_${tier}.glb: ` +
          `${(res.rawBytes / 1024).toFixed(1)}KB -> ${(res.optBytes / 1024).toFixed(1)}KB ` +
          `(${res.triangles} tris, h=${res.height}m)`
      );
    }
  }
  return processed;
}

async function buildAndWriteAllManifests(): Promise<void> {
  const outRoot = path.resolve(process.cwd(), 'public/assets/worlds');
  for (const placeId of PLACES) {
    const dir = path.join(outRoot, placeId);
    fs.mkdirSync(dir, { recursive: true });

    const glbFiles = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.glb'))
      .sort();

    const entries: LocationPackageAssetEntry[] = [];
    for (const file of glbFiles) {
      const m = /^(.+)_(lod0|lod1|lod2)\.glb$/.exec(file);
      if (!m) continue;
      const [, assetId, tierStr] = m;
      const tier = tierStr as 'lod0' | 'lod1' | 'lod2';
      const fullPath = path.join(dir, file);
      const stats = await inspectGlbStats(fullPath);
      entries.push({
        assetId,
        tier,
        relativeUrl: `/assets/worlds/${placeId}/${file}`,
        bytes: stats.bytes,
        sha256: stats.sha256,
        triangles: stats.triangles,
        boundsMinY: stats.minY,
        boundsHeight: stats.height,
      });
    }

    const manifest = createLocationPackageManifest(placeId, entries);
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    const totalKb = Math.round(entries.reduce((s, e) => s + e.bytes, 0) / 1024);
    console.log(
      `[wefPackagePipeline] Manifest ${placeId}: ${entries.length} GLBs (${totalKb} KB total, pipeline=${manifest.assetPipeline})`
    );
  }
}

function isExecutedDirectly(): boolean {
  const entry = process.argv[1];
  return Boolean(entry && entry.includes('wefPackagePipeline'));
}

async function runCli(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const outRoot = path.resolve(process.cwd(), 'public/assets/worlds');

  if (args.has('--package-all')) {
    const bafCount = await copyBaf03FoundationToKampala(path.join(outRoot, 'kampala_compound'));
    console.log(`[wefPackagePipeline] Copied ${bafCount} immutable BAF-03 foundation GLBs into kampala_compound/`);
    const optCount = await optimizeRawWorldAssets();
    console.log(`[wefPackagePipeline] Optimized & validated ${optCount} new WEF raw GLBs.`);
    await buildAndWriteAllManifests();
    return;
  }

  if (args.has('--generate-manifests')) {
    await buildAndWriteAllManifests();
    return;
  }

  const manifests = PLACES.map((p) => createLocationPackageManifest(p));
  console.log(
    `[wefPackagePipeline] Dry-run validated ${manifests.length} package specs: ` +
      manifests.map((m) => `${m.packageId}:${m.storageTier}`).join(', ')
  );
}

if (isExecutedDirectly()) {
  runCli().catch((err) => {
    console.error('[wefPackagePipeline] Failed:', err);
    process.exit(1);
  });
}

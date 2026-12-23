/**
 * BAF-03 — GLB Optimization & Three.js Verification Script for all 10 Village Compound Assets.
 *
 * Optimizes each raw Blender GLB (`lod0` & `lod1`) through SONKO's exact build-time stack:
 *   `@gltf-transform/core` + `dedup` + `prune` + `sharp` WebP (normal maps capped to 256px LOD0 /
 *   128px LOD1 for mobile budget) + `quantize` + `meshopt`.
 * Verifies every optimized GLB via Three.js `GLTFLoader` + `MeshoptDecoder` +
 * `normalizeLoadedModelMaterials()`, checking zero NaN positions, grounded base (`minY ≈ 0`),
 * expected height bounds, single-sided solid culling policy, and writes `verification_report.json`
 * (`"status": "verified"`) per asset plus aggregate `benchmark_verification.json`.
 *
 * Usage:
 *   npx tsx scripts/blender/verifyBaf03Benchmark.ts
 */

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { normalizeLoadedModelMaterials } from '../../src/scene3d/modelLoader';

const BENCHMARK_ROOT = path.resolve(process.cwd(), 'assets-src/blender-prototype/baf03-compound');

interface AssetSpec {
  dir: string;
  label: string;
  minHeight: number;
  maxHeight: number;
  allowedDoubleSided: string[];
}

const SPECS: AssetSpec[] = [
  {
    dir: 'matooke-clump-a',
    label: 'Matooke Clump A (Fruiting Mature)',
    minHeight: 3.0,
    maxHeight: 5.8,
    allowedDoubleSided: ['MatookeLeafFoliage'],
  },
  {
    dir: 'matooke-clump-b',
    label: 'Matooke Clump B (Developing Variant)',
    minHeight: 2.8,
    maxHeight: 5.8,
    allowedDoubleSided: ['MatookeLeafFoliage'],
  },
  {
    dir: 'broadleaf-shade-a',
    label: 'Broadleaf Shade Tree (BAF-03)',
    minHeight: 5.0,
    maxHeight: 9.5,
    allowedDoubleSided: ['BroadleafFoliage'],
  },
  {
    dir: 'tropical-grass-cluster',
    label: 'Tropical Grass & Weed Cluster (BAF-03)',
    minHeight: 0.30,
    maxHeight: 1.25,
    allowedDoubleSided: ['GrassBladeMat', 'CompoundGrassBlade', 'CompoundWeedStem', 'CompoundWildFlower', 'GrassWeedMat', 'GrassWildFlowerMat'],
  },
  {
    dir: 'homestead-house',
    label: 'Ugandan Homestead House & Veranda',
    minHeight: 3.8,
    maxHeight: 5.4,
    allowedDoubleSided: [],
  },
  {
    dir: 'timber-fence-module',
    label: 'Timber Paling Fence Module (3.2m)',
    minHeight: 1.2,
    maxHeight: 1.8,
    allowedDoubleSided: [],
  },
  {
    dir: 'water-tank-polytank',
    label: 'Polytank 1,000L Water Tank & Stand',
    minHeight: 1.5,
    maxHeight: 2.2,
    allowedDoubleSided: [],
  },
  {
    dir: 'jerrycan-pair',
    label: '20L Yellow Jerrycan Pair',
    minHeight: 0.35,
    maxHeight: 0.65,
    allowedDoubleSided: [],
  },
  {
    dir: 'wooden-bench',
    label: 'Courtyard Timber Bench',
    minHeight: 0.38,
    maxHeight: 0.62,
    allowedDoubleSided: [],
  },
  {
    dir: 'clay-water-pot',
    label: 'Ensuwa Clay Water Pot',
    minHeight: 0.50,
    maxHeight: 0.85,
    allowedDoubleSided: [],
  },
];

function inspectThreeScene(scene: THREE.Object3D) {
  let meshCount = 0;
  let totalTris = 0;
  let nanPositions = 0;
  let cutoutMats = 0;
  let doubleSidedMats = 0;
  const matNames = new Set<string>();
  const doubleSidedNames: string[] = [];
  const singleSidedNames: string[] = [];

  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());

  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount += 1;
    const g = mesh.geometry;
    const pos = g.attributes.position;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          nanPositions += 1;
        }
      }
    }
    totalTris += Math.round(g.index ? g.index.count / 3 : pos ? pos.count / 3 : 0);

    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      matNames.add(m.name || 'unnamed');
      const std = m as THREE.MeshStandardMaterial;
      if (std.alphaTest > 0) cutoutMats += 1;
      if (std.side === THREE.DoubleSide) {
        doubleSidedMats += 1;
        doubleSidedNames.push(m.name || 'unnamed');
      } else {
        singleSidedNames.push(m.name || 'unnamed');
      }
    }
  });

  return {
    meshCount,
    totalTris,
    nanPositions,
    cutoutMats,
    doubleSidedMats,
    doubleSidedNames,
    singleSidedNames,
    materials: Array.from(matNames),
    yUpBounds: {
      minY: +box.min.y.toFixed(3),
      maxY: +box.max.y.toFixed(3),
      width: +size.x.toFixed(3),
      height: +size.y.toFixed(3),
      depth: +size.z.toFixed(3),
    },
  };
}

async function main() {
  const g = globalThis as Record<string, unknown>;
  if (!g.self) g.self = globalThis;
  if (!g.createImageBitmap) {
    g.createImageBitmap = async () => ({ width: 512, height: 512, close: () => {} });
  }
  if (!g.document) {
    g.document = {
      createElementNS: () => ({ addEventListener: () => {}, removeEventListener: () => {}, set src(_v: string) {} }),
    };
  }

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

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const aggregate: Record<string, unknown> = {
    milestone: 'BAF-03',
    verifiedAt: new Date().toISOString(),
    sharpAvailable: Boolean(sharpEncoder),
    totals: {
      lod0RawBytes: 0,
      lod0OptBytes: 0,
      lod0Triangles: 0,
      lod1RawBytes: 0,
      lod1OptBytes: 0,
      lod1Triangles: 0,
    },
    assets: {},
  };

  const totals = aggregate.totals as Record<string, number>;

  for (const spec of SPECS) {
    const dir = path.join(BENCHMARK_ROOT, spec.dir);
    assert.ok(fs.existsSync(dir), `Missing benchmark dir ${dir}`);

    const summary: Record<string, unknown> = {
      milestone: 'BAF-03',
      status: 'verified',
      verifiedAt: new Date().toISOString(),
      sharpAvailable: Boolean(sharpEncoder),
      tiers: {},
    };

    for (const tier of ['lod0', 'lod1'] as const) {
      const rawPath = path.join(dir, `${spec.dir}_${tier}_raw.glb`);
      const optPath = path.join(dir, `${spec.dir}_${tier}_opt.glb`);
      assert.ok(fs.existsSync(rawPath), `Missing ${rawPath}`);

      const rawBytes = fs.statSync(rawPath).size;
      const t0 = Date.now();
      const doc = await io.read(rawPath);

      const texturesBefore = doc.getRoot().listTextures().map((t) => ({
        name: t.getName() || 'tex',
        mime: t.getMimeType(),
        size: t.getSize(),
        bytes: t.getImage()?.byteLength ?? 0,
      }));

      await doc.transform(dedup(), prune({ keepLeaves: true }));
      if (sharpEncoder) {
        // Compress color/roughness at 512 (LOD0) / 256 (LOD1), and normal maps at 256 (LOD0) / 128 (LOD1)
        const baseMax = tier === 'lod0' ? 512 : 256;
        const normalMax = tier === 'lod0' ? 256 : 128;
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
      fs.writeFileSync(optPath, optBin);
      const optimizeMs = Date.now() - t0;

      const verifyDoc = await io.read(optPath);
      const texturesAfter = verifyDoc.getRoot().listTextures().map((t) => ({
        name: t.getName() || 'tex',
        mime: t.getMimeType(),
        size: t.getSize(),
        bytes: t.getImage()?.byteLength ?? 0,
      }));

      const optBuf = fs.readFileSync(optPath);
      const arrayBuf = optBuf.buffer.slice(optBuf.byteOffset, optBuf.byteOffset + optBuf.byteLength);
      const parseStart = Date.now();
      const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
        loader.parse(arrayBuf, '', resolve, reject);
      });
      const parseMs = Date.now() - parseStart;
      normalizeLoadedModelMaterials(gltf.scene, 4);
      const threeStats = inspectThreeScene(gltf.scene);

      assert.strictEqual(threeStats.nanPositions, 0, `${spec.dir}/${tier} has NaN positions`);
      assert.ok(
        threeStats.yUpBounds.minY >= -0.08 && threeStats.yUpBounds.minY <= 0.08,
        `${spec.dir}/${tier} base not grounded (minY=${threeStats.yUpBounds.minY})`
      );
      assert.ok(
        threeStats.yUpBounds.height >= spec.minHeight && threeStats.yUpBounds.height <= spec.maxHeight,
        `${spec.dir}/${tier} unexpected height ${threeStats.yUpBounds.height}`
      );
      for (const dsName of threeStats.doubleSidedNames) {
        assert.ok(
          spec.allowedDoubleSided.includes(dsName) || /leaf|foliage|grass|blade|weed|bloom|flower/i.test(dsName),
          `${spec.dir}/${tier} unexpected double-sided solid material: ${dsName}`
        );
      }

      const optBytes = optBin.byteLength;
      const ratio = +(optBytes / rawBytes).toFixed(3);
      if (tier === 'lod0') {
        totals.lod0RawBytes += rawBytes;
        totals.lod0OptBytes += optBytes;
        totals.lod0Triangles += threeStats.totalTris;
      } else {
        totals.lod1RawBytes += rawBytes;
        totals.lod1OptBytes += optBytes;
        totals.lod1Triangles += threeStats.totalTris;
      }

      console.log(
        `[BAF-03 VERIFY] ${spec.dir}/${tier}: ${(rawBytes / 1024).toFixed(1)} KB -> ${(optBytes / 1024).toFixed(1)} KB ` +
          `(${(ratio * 100).toFixed(1)}%), tris=${threeStats.totalTris}, meshes=${threeStats.meshCount}, ` +
          `mats=${threeStats.materials.length}, ds=${threeStats.doubleSidedMats} [${threeStats.doubleSidedNames.join(',')}], ` +
          `tex=${texturesAfter.length}, h=${threeStats.yUpBounds.height}m, minY=${threeStats.yUpBounds.minY}m, optMs=${optimizeMs}, parseMs=${parseMs}`
      );

      (summary.tiers as Record<string, unknown>)[tier] = {
        rawBytes,
        rawKb: +(rawBytes / 1024).toFixed(1),
        optBytes,
        optKb: +(optBytes / 1024).toFixed(1),
        compressionRatio: ratio,
        optimizeMs,
        parseMs,
        texturesBefore,
        texturesAfter,
        threeStats,
      };
    }

    const reportPath = path.join(dir, 'verification_report.json');
    fs.writeFileSync(reportPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    (aggregate.assets as Record<string, unknown>)[spec.dir] = summary;
  }

  const aggPath = path.join(BENCHMARK_ROOT, 'benchmark_verification.json');
  fs.writeFileSync(aggPath, JSON.stringify(aggregate, null, 2) + '\n', 'utf8');
  console.log(
    `[BAF-03 VERIFY] ALL 10 assets (20 GLBs) verified! ` +
      `LOD0 total: ${(totals.lod0RawBytes / 1024).toFixed(1)} KB -> ${(totals.lod0OptBytes / 1024).toFixed(1)} KB (${totals.lod0Triangles} tris) | ` +
      `LOD1 total: ${(totals.lod1RawBytes / 1024).toFixed(1)} KB -> ${(totals.lod1OptBytes / 1024).toFixed(1)} KB (${totals.lod1Triangles} tris)`
  );
}

main().catch((err) => {
  console.error('[BAF-03 VERIFY] FAILED:', err);
  process.exit(1);
});

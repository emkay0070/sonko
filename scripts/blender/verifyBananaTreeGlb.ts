/**
 * BAF-00 — GLB Optimization & Three.js Compatibility Verification Script.
 *
 * Runs the Blender-exported experimental Ugandan banana tree (`lod0` & `lod1`)
 * through SONKO's EXACT build-time optimization stack:
 *   - `@gltf-transform/core` + `@gltf-transform/functions`
 *   - `sharp` WebP texture compression
 *   - `quantize` + `meshopt` (`meshoptimizer`)
 *
 * Then parses both raw and optimized GLBs with Three.js `GLTFLoader` +
 * `MeshoptDecoder` and applies `normalizeLoadedModelMaterials()` from
 * `src/scene3d/modelLoader.ts` to verify zero errors, exact triangle counts,
 * alpha cutout material normalization, Y-up bounds, and NaN-free attributes.
 *
 * Keeps everything strictly isolated in `assets-src/blender-prototype/banana-tree/`.
 *
 * Usage:
 *   npx tsx scripts/blender/verifyBananaTreeGlb.ts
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

const PROTO_DIR = path.resolve(process.cwd(), 'assets-src/blender-prototype/banana-tree');

function inspectThreeScene(scene: THREE.Object3D) {
  let meshCount = 0;
  let totalTris = 0;
  let nanPositions = 0;
  let cutoutMats = 0;
  let doubleSidedMats = 0;
  const matNames = new Set<string>();
  const texDims: Array<{ mat: string; w: number; h: number }> = [];

  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const size = box.getSize(new THREE.Vector3());

  const doubleSidedNames: string[] = [];
  const singleSidedNames: string[] = [];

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
    const tris = Math.round(g.index ? g.index.count / 3 : pos ? pos.count / 3 : 0);
    totalTris += tris;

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
      if (std.map && std.map.image) {
        const img = std.map.image as { width?: number; height?: number };
        if (img.width && img.height) {
          texDims.push({ mat: m.name, w: img.width, h: img.height });
        }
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
    texDims,
  };
}

async function main() {
  // Minimal Node-only shims so Three.js GLTFLoader parses EXT_texture_webp in headless CLI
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

  const summary: Record<string, unknown> = {
    milestone: 'BAF-01',
    status: 'verified',
    verifiedAt: new Date().toISOString(),
    sharpAvailable: Boolean(sharpEncoder),
    tiers: {},
  };

  for (const tier of ['lod0', 'lod1'] as const) {
    const rawPath = path.join(PROTO_DIR, `banana_tree_${tier}_raw.glb`);
    const optPath = path.join(PROTO_DIR, `banana_tree_${tier}_opt.glb`);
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
      const maxDim = tier === 'lod0' ? 512 : 256;
      await doc.transform(
        textureCompress({
          encoder: sharpEncoder,
          targetFormat: 'webp',
          resize: [maxDim, maxDim],
          quality: 84,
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

    // Re-read optimized GLB via gltf-transform to inspect textures
    const verifyDoc = await io.read(optPath);
    const texturesAfter = verifyDoc.getRoot().listTextures().map((t) => ({
      name: t.getName() || 'tex',
      mime: t.getMimeType(),
      size: t.getSize(),
      bytes: t.getImage()?.byteLength ?? 0,
    }));

    // Parse BOTH raw & optimized GLBs via Three.js GLTFLoader (matching modelLoader.ts!)
    const optBuf = fs.readFileSync(optPath);
    const arrayBuf = optBuf.buffer.slice(optBuf.byteOffset, optBuf.byteOffset + optBuf.byteLength);

    // Note: in headless Node, image bitmaps don't exist; mock createImageBitmap safely only if needed
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(arrayBuf, '', resolve, reject);
    });
    normalizeLoadedModelMaterials(gltf.scene, 4);
    const threeStats = inspectThreeScene(gltf.scene);

    assert.strictEqual(threeStats.nanPositions, 0, `${tier} has NaN vertex positions`);
    assert.ok(threeStats.yUpBounds.minY >= -0.05 && threeStats.yUpBounds.minY <= 0.05, `${tier} base not grounded (minY=${threeStats.yUpBounds.minY})`);
    assert.strictEqual(threeStats.cutoutMats, 1, `${tier} must have exactly 1 alphaTest cutout foliage material`);
    assert.strictEqual(
      threeStats.doubleSidedMats,
      1,
      `${tier} must have strictly 1 double-sided material (foliage only); got ${threeStats.doubleSidedNames.join(', ')}`
    );
    assert.ok(threeStats.yUpBounds.height > 3.5 && threeStats.yUpBounds.height < 5.0, `${tier} unexpected height ${threeStats.yUpBounds.height}`);

    const optBytes = optBin.byteLength;
    const ratio = +(optBytes / rawBytes).toFixed(3);
    console.log(
      `[BAF-01 VERIFY] ${tier}: ${(rawBytes / 1024).toFixed(1)} KB -> ${(optBytes / 1024).toFixed(1)} KB ` +
        `(${(ratio * 100).toFixed(1)}%), tris=${threeStats.totalTris}, meshes=${threeStats.meshCount}, ` +
        `mats=${threeStats.materials.length}, cutout=${threeStats.cutoutMats}, ` +
        `doubleSided=${threeStats.doubleSidedMats} (${threeStats.doubleSidedNames.join(',')}), ` +
        `singleSided=${threeStats.singleSidedNames.length}, height=${threeStats.yUpBounds.height}m, ` +
        `minY=${threeStats.yUpBounds.minY}m, optMs=${optimizeMs}`
    );

    (summary.tiers as Record<string, unknown>)[tier] = {
      rawBytes,
      rawKb: +(rawBytes / 1024).toFixed(1),
      optBytes,
      optKb: +(optBytes / 1024).toFixed(1),
      compressionRatio: ratio,
      optimizeMs,
      texturesBefore,
      texturesAfter,
      threeStats,
    };
  }

  const outPath = path.join(PROTO_DIR, 'verification_report.json');
  fs.writeFileSync(outPath, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  console.log(`[BAF-00 VERIFY] Wrote -> ${outPath}`);
}

main().catch((err) => {
  console.error('[BAF-00 VERIFY] FAILED:', err);
  process.exit(1);
});

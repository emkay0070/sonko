/**
 * BCF-06 — Build, Optimize & Verify SONKO Production Blender Character GLBs.
 *
 * Transforms Blender raw multi-LOD exports from:
 *   assets-src/blender-character-foundation/runtime-raw/<castId>/
 *   assets-src/blender-character-foundation/runtime-raw/hair/
 *
 * Into optimized WebP + Meshopt runtime assets under:
 *   public/assets/characters/<castId>/{<castId>_lod0.glb,<castId>_lod1.glb,<castId>_lod2.glb,manifest.json}
 *   public/assets/characters/hair/{afro,braids,bun,fade}.glb
 *   public/assets/characters/manifest.json
 *
 * Run: npx tsx scripts/blender/buildRuntimeCharacters.ts
 */

import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, quantize, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const RAW_DIR = path.resolve('assets-src/blender-character-foundation/runtime-raw');
const PUBLIC_CHARS_DIR = path.resolve('public/assets/characters');

const CAST_IDS = ['kato', 'namukasa', 'auma', 'ssemakula'] as const;
const HAIR_IDS = ['afro', 'braids', 'bun', 'fade'] as const;

type LodTier = 'lod0' | 'lod1' | 'lod2';

interface TierConfig {
  tier: LodTier;
  maxTextureSize: number;
  webpQuality: number;
  hairAlphaMode: 'BLEND' | 'MASK';
  expectMorphCount: number;
}

const TIER_CONFIGS: TierConfig[] = [
  { tier: 'lod0', maxTextureSize: 1024, webpQuality: 80, hairAlphaMode: 'BLEND', expectMorphCount: 28 },
  { tier: 'lod1', maxTextureSize: 512, webpQuality: 76, hairAlphaMode: 'MASK', expectMorphCount: 28 },
  { tier: 'lod2', maxTextureSize: 256, webpQuality: 76, hairAlphaMode: 'MASK', expectMorphCount: 0 },
];

function setupHeadlessBrowserShims() {
  const g = globalThis as any;
  if (typeof g.self === 'undefined') g.self = g;
  if (typeof g.createImageBitmap === 'undefined') {
    g.createImageBitmap = async () => ({ width: 512, height: 512, close: () => {} });
  }
  if (typeof g.URL !== 'undefined' && !g.URL.createObjectURL) {
    g.URL.createObjectURL = () => 'blob:node-headless';
    g.URL.revokeObjectURL = () => {};
  }
}

async function parseGlbScene(filePath: string) {
  const buf = fs.readFileSync(filePath);
  const arrayBuf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return await new Promise<any>((resolve, reject) => {
    loader.parse(arrayBuf, '', resolve, reject);
  });
}

async function optimizeCastTier(castId: string, cfg: TierConfig, io: NodeIO) {
  const rawPath = path.join(RAW_DIR, castId, `${castId}_${cfg.tier}_raw.glb`);
  if (!fs.existsSync(rawPath)) {
    throw new Error(`Missing raw cast GLB: ${rawPath}`);
  }
  const outDir = path.join(PUBLIC_CHARS_DIR, castId);
  fs.mkdirSync(outDir, { recursive: true });
  const optPath = path.join(outDir, `${castId}_${cfg.tier}.glb`);

  const rawBytes = fs.statSync(rawPath).size;
  const doc = await io.read(rawPath);

  for (const mat of doc.getRoot().listMaterials()) {
    // Blender 4.2 glTF exporter writes default white sheenColorFactor [1,1,1] whenever
    // Sheen Weight > 0, turning black 4C hair silver/grey and washing out cotton shirts.
    for (const ext of [...mat.listExtensions()]) {
      if (ext.extensionName === 'KHR_materials_sheen') {
        ext.dispose();
      }
    }
    if (mat.getName().includes('HairCards')) {
      mat.setRoughnessFactor(0.88);
      if (cfg.hairAlphaMode === 'MASK') {
        mat.setAlphaMode('MASK');
        mat.setAlphaCutoff(0.36);
      } else {
        mat.setAlphaMode('BLEND');
      }
    }
  }
  for (const ext of [...doc.getRoot().listExtensionsUsed()]) {
    if (ext.extensionName === 'KHR_materials_sheen') {
      ext.dispose();
    }
  }

  await doc.transform(
    dedup(),
    textureCompress({
      targetFormat: 'webp',
      resize: [cfg.maxTextureSize, cfg.maxTextureSize],
      quality: cfg.webpQuality,
    })
  );

  if (cfg.tier === 'lod0' || cfg.tier === 'lod1') {
    const isLod0 = cfg.tier === 'lod0';
    for (const tex of doc.getRoot().listTextures()) {
      const tname = tex.getName() || '';
      const img = tex.getImage();
      if (!img) continue;
      let targetDim: number | null = null;
      if (/rough/i.test(tname)) targetDim = isLod0 ? 256 : 128;
      else if (/teeth/i.test(tname)) targetDim = isLod0 ? 256 : 128;
      else if (/eyebrow|eyelash/i.test(tname)) targetDim = isLod0 ? 512 : 256;
      if (targetDim) {
        const resized = await sharp(Buffer.from(img))
          .resize(targetDim, targetDim, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: cfg.webpQuality })
          .toBuffer();
        tex.setImage(new Uint8Array(resized));
        tex.setMimeType('image/webp');
      }
    }
  }

  await doc.transform(quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(optPath, doc);
  const optBytes = fs.statSync(optPath).size;

  // Verify in Three.js
  const gltf = await parseGlbScene(optPath);
  const scene = gltf.scene as THREE.Group;
  scene.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  box.getSize(size);

  let triangles = 0;
  let vertices = 0;
  let hairTriangles = 0;
  let primitives = 0;
  const boneNames = new Set<string>();
  const morphNames = new Set<string>();
  const materialNames = new Set<string>();

  scene.traverse((obj: any) => {
    if (obj.isBone) boneNames.add(obj.name);
    if (obj.isMesh) {
      primitives += 1;
      const geo = obj.geometry as THREE.BufferGeometry;
      const idx = geo.getIndex();
      const pos = geo.getAttribute('position');
      const v = pos ? pos.count : 0;
      const t = Math.round(idx ? idx.count / 3 : pos ? pos.count / 3 : 0);
      vertices += v;
      triangles += t;
      if (/hair/i.test(obj.name)) hairTriangles += t;
      if (obj.morphTargetDictionary) {
        Object.keys(obj.morphTargetDictionary).forEach((k) => morphNames.add(k));
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m: any) => {
        if (m?.name) materialNames.add(m.name);
      });
    }
  });

  if (morphNames.size !== cfg.expectMorphCount) {
    throw new Error(
      `${castId}/${cfg.tier} morph count mismatch: got ${morphNames.size}, expected ${cfg.expectMorphCount}`
    );
  }
  if (boneNames.size !== 29) {
    throw new Error(`${castId}/${cfg.tier} bone count mismatch: got ${boneNames.size}, expected 29`);
  }

  const vramMb = doc
    .getRoot()
    .listTextures()
    .reduce((sum, t) => {
      const sz = t.getSize();
      return sum + (sz ? (sz[0] * sz[1] * 4 * 1.333) / (1024 * 1024) : 0);
    }, 0);

  return {
    file: `${castId}_${cfg.tier}.glb`,
    tier: cfg.tier,
    rawBytes,
    bytes: optBytes,
    kb: Number((optBytes / 1024).toFixed(1)),
    triangles,
    hairTriangles,
    bodyAndOutfitTriangles: triangles - hairTriangles,
    vertices,
    primitives,
    materials: materialNames.size,
    bones: boneNames.size,
    morphTargets: morphNames.size,
    heightMeters: Number(size.y.toFixed(4)),
    boundsMinYMeters: Number(box.min.y.toFixed(5)),
    estimatedVramMb: Number(vramMb.toFixed(2)),
    hairAlphaMode: cfg.hairAlphaMode,
  };
}

async function optimizeHairVariant(hairId: string, io: NodeIO) {
  const rawPath = path.join(RAW_DIR, 'hair', `${hairId}_raw.glb`);
  if (!fs.existsSync(rawPath)) {
    throw new Error(`Missing raw hair GLB: ${rawPath}`);
  }
  const hairOutDir = path.join(PUBLIC_CHARS_DIR, 'hair');
  fs.mkdirSync(hairOutDir, { recursive: true });
  const optPath = path.join(hairOutDir, `${hairId}.glb`);

  const doc = await io.read(rawPath);
  for (const mat of doc.getRoot().listMaterials()) {
    for (const ext of [...mat.listExtensions()]) {
      if (ext.extensionName === 'KHR_materials_sheen') {
        ext.dispose();
      }
    }
    if (mat.getName().includes('HairCards')) {
      mat.setRoughnessFactor(0.88);
      mat.setAlphaMode('MASK');
      mat.setAlphaCutoff(0.36);
    }
  }
  for (const ext of [...doc.getRoot().listExtensionsUsed()]) {
    if (ext.extensionName === 'KHR_materials_sheen') {
      ext.dispose();
    }
  }

  await doc.transform(
    dedup(),
    textureCompress({
      targetFormat: 'webp',
      resize: [512, 512],
      quality: 78,
    }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' })
  );
  await io.write(optPath, doc);

  const gltf = await parseGlbScene(optPath);
  let tris = 0;
  gltf.scene.traverse((obj: any) => {
    if (obj.isMesh) {
      const geo = obj.geometry as THREE.BufferGeometry;
      const idx = geo.getIndex();
      const pos = geo.getAttribute('position');
      tris += Math.round(idx ? idx.count / 3 : pos ? pos.count / 3 : 0);
    }
  });

  return {
    id: hairId,
    file: `hair/${hairId}.glb`,
    bytes: fs.statSync(optPath).size,
    kb: Number((fs.statSync(optPath).size / 1024).toFixed(1)),
    triangles: tris,
  };
}

async function main() {
  setupHeadlessBrowserShims();
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;

  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
    });

  const castManifests: Record<string, any> = {};

  for (const castId of CAST_IDS) {
    const buildMetaPath = path.join(RAW_DIR, castId, 'cast_build_meta.json');
    const buildMeta = fs.existsSync(buildMetaPath)
      ? JSON.parse(fs.readFileSync(buildMetaPath, 'utf-8'))
      : {};

    const lods: Record<string, any> = {};
    for (const cfg of TIER_CONFIGS) {
      lods[cfg.tier] = await optimizeCastTier(castId, cfg, io);
    }

    const castManifest = {
      id: castId,
      displayName: buildMeta.displayName ?? castId,
      pipeline: 'blender-bcf-v1',
      baseAnatomySource: 'MakeHuman CC0 1.0 Public Domain (hm08)',
      rigName: 'SONKO_Rig_v1',
      sex: buildMeta.sex,
      ageGroup: buildMeta.ageGroup,
      targetHeightMeters: buildMeta.heightMeters,
      skinTone: buildMeta.skinTone,
      hairStyle: buildMeta.hairStyle,
      headPivotLocalZ: buildMeta.headPivotLocalZ,
      skullWidthMeters: buildMeta.skullWidthMeters,
      skullDepthMeters: buildMeta.skullDepthMeters,
      lods,
      generatedAt: new Date().toISOString(),
    };

    fs.writeFileSync(
      path.join(PUBLIC_CHARS_DIR, castId, 'manifest.json'),
      JSON.stringify(castManifest, null, 2)
    );
    castManifests[castId] = castManifest;
    console.log(
      `[BCF-BUILD] ${castId}: LOD0 ${lods.lod0.kb}KB (${lods.lod0.triangles}t) | LOD1 ${lods.lod1.kb}KB (${lods.lod1.triangles}t) | LOD2 ${lods.lod2.kb}KB (${lods.lod2.triangles}t)`
    );
  }

  const hairManifests: Record<string, any> = {};
  for (const hairId of HAIR_IDS) {
    hairManifests[hairId] = await optimizeHairVariant(hairId, io);
    console.log(
      `[BCF-BUILD] hair/${hairId}: ${hairManifests[hairId].kb}KB (${hairManifests[hairId].triangles}t)`
    );
  }

  const rootManifest = {
    pipeline: 'SONKO Blender Character Foundation (BCF)',
    license: 'MakeHuman CC0 1.0 Public Domain + SONKO Original Blender Assets',
    cast: castManifests,
    modularHair: hairManifests,
    generatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(path.join(PUBLIC_CHARS_DIR, 'manifest.json'), JSON.stringify(rootManifest, null, 2));
  console.log('[BCF-BUILD] Runtime character assets built cleanly under public/assets/characters/');
}

main().catch((err) => {
  console.error('[BCF-BUILD] FAILED:', err);
  process.exit(1);
});

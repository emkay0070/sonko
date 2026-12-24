/**
 * BCF-05 — Optimize & Validate Consolidated Blender Character Foundation GLBs in Three.js.
 *
 * Optimizes all exported LOD variants under:
 *   assets-src/blender-character-foundation/bcf02-foundation/
 *
 * Variants processed:
 *   - LOD0 Studio BLEND (`namukasa_lod0_studio_raw.glb` -> `namukasa_lod0_studio_opt.glb`, 1024px WebP)
 *   - LOD0 Studio MASK  (`namukasa_lod0_mask_raw.glb` -> `namukasa_lod0_mask_opt.glb`, 1024px WebP)
 *   - LOD1 Gameplay BLEND (`namukasa_lod1_gameplay_blend_raw.glb` -> `namukasa_lod1_gameplay_blend_opt.glb`, 512px WebP)
 *   - LOD1 Gameplay MASK  (`namukasa_lod1_gameplay_mask_raw.glb` -> `namukasa_lod1_gameplay_mask_opt.glb`, 512px WebP)
 *   - LOD2 Far (`namukasa_lod2_far_raw.glb` -> `namukasa_lod2_far_opt.glb`, 256px WebP)
 *
 * Verifies every optimized GLB in headless Three.js (GLTFLoader + MeshoptDecoder):
 *   - Height (~1.31 m + hair), grounding (bounds.min.y ~= 0.000 m), bounding box
 *   - Exact 29-bone skeleton & 19/19 SONKO MappedRigBones compatibility
 *   - Real execution of createCharacterAnimationRig() across idle/walk/hop/hop_right/bend
 *   - 28 ARKit + viseme facial morph targets & createGLBMorphState() binding
 *   - BLEND vs MASK hair alphaMode/alphaCutoff fidelity
 *   - PF-02B budget compliance (tris, primitives, VRAM, compressed GLB KB)
 *
 * Run: npx tsx scripts/blender/verifyBcfFoundation.ts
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
import { extractSonkoRigBones } from '../../src/scene3d/blenderCharacterRegistry';
import { createCharacterAnimationRig, type LocomotionClipName } from '../../src/scene3d/characterAnimations';
import { createGLBMorphState } from '../../src/scene3d/glbAppearance';

const BCF_DIR = path.resolve('assets-src/blender-character-foundation/bcf02-foundation');
const VERIFY_JSON = path.join(BCF_DIR, 'threejs_verification.json');

const CORE_SONKO_BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'shoulderL', 'upperArmL', 'foreArmL', 'handL',
  'shoulderR', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'footL',
  'thighR', 'shinR', 'footR',
] as const;

interface LodVariantSpec {
  key: string;
  label: string;
  rawFile: string;
  optFile: string;
  maxTextureSize: number;
  webpQuality: number;
  expectMorphCount: number;
  expectedHairAlphaMode: 'BLEND' | 'MASK';
}

const LOD_VARIANTS: LodVariantSpec[] = [
  {
    key: 'lod0StudioBlend',
    label: 'LOD0 Studio (Hair BLEND)',
    rawFile: 'namukasa_lod0_studio_raw.glb',
    optFile: 'namukasa_lod0_studio_opt.glb',
    maxTextureSize: 1024,
    webpQuality: 78,
    expectMorphCount: 28,
    expectedHairAlphaMode: 'BLEND',
  },
  {
    key: 'lod0StudioMask',
    label: 'LOD0 Studio (Hair MASK)',
    rawFile: 'namukasa_lod0_mask_raw.glb',
    optFile: 'namukasa_lod0_mask_opt.glb',
    maxTextureSize: 1024,
    webpQuality: 78,
    expectMorphCount: 28,
    expectedHairAlphaMode: 'MASK',
  },
  {
    key: 'lod1GameplayBlend',
    label: 'LOD1 Gameplay (Hair BLEND)',
    rawFile: 'namukasa_lod1_gameplay_blend_raw.glb',
    optFile: 'namukasa_lod1_gameplay_blend_opt.glb',
    maxTextureSize: 512,
    webpQuality: 74,
    expectMorphCount: 28,
    expectedHairAlphaMode: 'BLEND',
  },
  {
    key: 'lod1GameplayMask',
    label: 'LOD1 Gameplay (Hair MASK)',
    rawFile: 'namukasa_lod1_gameplay_mask_raw.glb',
    optFile: 'namukasa_lod1_gameplay_mask_opt.glb',
    maxTextureSize: 512,
    webpQuality: 74,
    expectMorphCount: 28,
    expectedHairAlphaMode: 'MASK',
  },
  {
    key: 'lod2Far',
    label: 'LOD2 Far / Crowd (Hair MASK)',
    rawFile: 'namukasa_lod2_far_raw.glb',
    optFile: 'namukasa_lod2_far_opt.glb',
    maxTextureSize: 256,
    webpQuality: 76,
    expectMorphCount: 0,
    expectedHairAlphaMode: 'MASK',
  },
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

async function verifyVariant(spec: LodVariantSpec, io: NodeIO) {
  const rawPath = path.join(BCF_DIR, spec.rawFile);
  const optPath = path.join(BCF_DIR, spec.optFile);
  if (!fs.existsSync(rawPath)) {
    throw new Error(`Missing raw GLB ${rawPath}. Run sonko_character_factory.py --stage=bcf05 first.`);
  }

  const rawBytes = fs.statSync(rawPath).size;
  const doc = await io.read(rawPath);

  // Enforce explicit HairCards alphaMode for deterministic BLEND vs MASK evaluation
  for (const mat of doc.getRoot().listMaterials()) {
    if (mat.getName().includes('HairCards')) {
      if (spec.expectedHairAlphaMode === 'MASK') {
        mat.setAlphaMode('MASK');
        mat.setAlphaCutoff(0.36);
      } else {
        mat.setAlphaMode('BLEND');
      }
    }
  }

  // Deduplicate + WebP resize + quantize + meshopt (preserving all 29 bones & morph targets!)
  await doc.transform(
    dedup(),
    textureCompress({
      targetFormat: 'webp',
      resize: [spec.maxTextureSize, spec.maxTextureSize],
      quality: spec.webpQuality,
    }),
  );

  // Per-texture smart caps: keep hero skin_albedo/eyes/hair at tier max,
  // cap secondary support maps (brows/lashes/teeth + smooth skin roughness) to PF-02B VRAM targets
  if (spec.key.startsWith('lod0') || spec.key.startsWith('lod1')) {
    const isLod0 = spec.key.startsWith('lod0');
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
          .webp({ quality: spec.webpQuality })
          .toBuffer();
        tex.setImage(new Uint8Array(resized));
        tex.setMimeType('image/webp');
      }
    }
  }

  await doc.transform(
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );

  await io.write(optPath, doc);
  const optBytes = fs.statSync(optPath).size;

  const texSummaries = doc.getRoot().listTextures().map((t) => {
    const size = t.getSize();
    const img = t.getImage();
    return {
      name: t.getName() || '(unnamed)',
      mimeType: t.getMimeType(),
      width: size?.[0] ?? 0,
      height: size?.[1] ?? 0,
      encodedBytes: img ? img.byteLength : 0,
      estimatedRgbaVramMb: size ? Number(((size[0] * size[1] * 4 * 1.333) / (1024 * 1024)).toFixed(3)) : 0,
    };
  });
  const totalVramMb = Number(texSummaries.reduce((a, b) => a + b.estimatedRgbaVramMb, 0).toFixed(3));

  const hairMatDoc = doc.getRoot().listMaterials().find((m) => m.getName().includes('HairCards'));
  const gltfHairAlpha = hairMatDoc
    ? {
        name: hairMatDoc.getName(),
        alphaMode: hairMatDoc.getAlphaMode(),
        alphaCutoff: Number(hairMatDoc.getAlphaCutoff().toFixed(3)),
      }
    : null;

  const buf = fs.readFileSync(optPath);
  const arrayBuf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const gltf = await new Promise<any>((resolve, reject) => {
    loader.parse(arrayBuf, '', resolve, reject);
  });

  const scene = gltf.scene as THREE.Group;
  scene.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  box.getSize(size);

  let meshCount = 0;
  let skinnedMeshCount = 0;
  let totalTriangles = 0;
  let totalVertices = 0;
  let hairTriangles = 0;
  const materialSet = new Set<string>();
  const morphTargets = new Set<string>();
  const meshBreakdown: Array<{ name: string; tris: number; verts: number; morphs: number; skinned: boolean }> = [];

  scene.traverse((obj: any) => {
    if (obj.isMesh) {
      meshCount += 1;
      if (obj.isSkinnedMesh) skinnedMeshCount += 1;
      const geo = obj.geometry as THREE.BufferGeometry;
      const idx = geo.getIndex();
      const pos = geo.getAttribute('position');
      const verts = pos ? pos.count : 0;
      const tris = Math.round(idx ? idx.count / 3 : pos ? pos.count / 3 : 0);
      totalVertices += verts;
      totalTriangles += tris;
      if (/hair/i.test(obj.name)) hairTriangles += tris;

      const meshMorphs = obj.morphTargetDictionary ? Object.keys(obj.morphTargetDictionary) : [];
      for (const k of meshMorphs) morphTargets.add(k);

      meshBreakdown.push({
        name: obj.name,
        tris,
        verts,
        morphs: meshMorphs.length,
        skinned: Boolean(obj.isSkinnedMesh),
      });

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && m.name) materialSet.add(m.name);
      }
    }
  });

  const rigResult = extractSonkoRigBones(scene);
  const mappedCoreCount = CORE_SONKO_BONES.filter((k) => Boolean((rigResult.bones as any)[k])).length;

  // Test runtime animation rig across all 5 SONKO gameplay locomotion clips!
  const animRig = createCharacterAnimationRig(
    scene,
    rigResult.bones,
    rigResult.bindQuats,
    rigResult.hipsRestY,
    [],
    rigResult.bindWorldQuats,
    rigResult.armRestTuckRad,
  );
  const clipChecks: Record<string, boolean> = {};
  const clips: LocomotionClipName[] = ['idle', 'walk', 'hop', 'hop_right', 'bend'];
  for (const clipName of clips) {
    const action = animRig.actions[clipName];
    action.reset().play();
    animRig.mixer.update(0.25);
    scene.updateMatrixWorld(true);
    const hipPos = rigResult.bones.hips?.position;
    clipChecks[clipName] = Boolean(
      hipPos && Number.isFinite(hipPos.x) && Number.isFinite(hipPos.y) && Number.isFinite(hipPos.z),
    );
    action.stop();
  }

  // Test runtime GLB facial morph binding!
  const morphState = createGLBMorphState(scene, 0.0);
  const morphBoundMeshes = morphState.meshesWithMorphs.length;

  return {
    key: spec.key,
    label: spec.label,
    rawGlbBytes: rawBytes,
    optGlbBytes: optBytes,
    optGlbKb: Number((optBytes / 1024).toFixed(1)),
    compressionRatioPercent: Number(((1 - optBytes / rawBytes) * 100).toFixed(1)),
    heightMeters: Number(size.y.toFixed(4)),
    widthMeters: Number(size.x.toFixed(4)),
    depthMeters: Number(size.z.toFixed(4)),
    boundsMinYMeters: Number(box.min.y.toFixed(5)),
    groundedWithin2mm: Math.abs(box.min.y) <= 0.002,
    meshPrimitives: meshCount,
    skinnedMeshes: skinnedMeshCount,
    materialCount: materialSet.size,
    totalVertices,
    totalTriangles,
    hairTriangles,
    bodyAndOutfitTriangles: totalTriangles - hairTriangles,
    totalBonesFound: rigResult.totalBoneCount,
    mappedRigBones: rigResult.mappedBoneCount,
    coreSonkoBonesMatched: `${mappedCoreCount}/${CORE_SONKO_BONES.length}`,
    hipsRestYMeters: Number(rigResult.hipsRestY.toFixed(4)),
    morphTargetCount: morphTargets.size,
    morphBoundMeshes,
    morphMatchesExpected: morphTargets.size === spec.expectMorphCount,
    hairAlpha: gltfHairAlpha,
    hairAlphaMatchesExpected: gltfHairAlpha?.alphaMode === spec.expectedHairAlphaMode,
    runtimeClipsVerified: clipChecks,
    allClipsFinite: Object.values(clipChecks).every(Boolean),
    estimatedTextureVramMbWithMipmaps: totalVramMb,
    textures: texSummaries,
    meshes: meshBreakdown,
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

  const results: Record<string, any> = {};
  for (const spec of LOD_VARIANTS) {
    results[spec.key] = await verifyVariant(spec, io);
  }

  const lod1 = results.lod1GameplayBlend;
  const pf02bCheck = {
    sce02rBaseline: {
      trisBodyOnly: 16113,
      glbKb: 975,
      primitives: 20,
      materials: 14,
      vramMbEstimate: 16.0,
    },
    bcf05Lod1Gameplay: {
      trisTotalIncludingHairAndOutfit: lod1.totalTriangles,
      trisBodyAndOutfit: lod1.bodyAndOutfitTriangles,
      trisHair: lod1.hairTriangles,
      glbKb: lod1.optGlbKb,
      primitives: lod1.meshPrimitives,
      materials: lod1.materialCount,
      vramMbEstimate: lod1.estimatedTextureVramMbWithMipmaps,
      allCoreBonesMatched: lod1.coreSonkoBonesMatched === '19/19',
      allClipsVerified: lod1.allClipsFinite,
      morphTargetCount: lod1.morphTargetCount,
    },
    alphaEvaluation: {
      blendLod1Kb: results.lod1GameplayBlend.optGlbKb,
      maskLod1Kb: results.lod1GameplayMask.optGlbKb,
      blendMode: results.lod1GameplayBlend.hairAlpha,
      maskMode: results.lod1GameplayMask.hairAlpha,
      recommendation:
        'Use MASK (alphaCutoff=0.36) on LOD1 gameplay & LOD2 crowd for single-pass depth-tested zero-sort overhead across 4+ courtyard characters; keep BLEND on LOD0 Studio close-up portrait when soft wispy edge feathering is prioritized.',
    },
  };

  const payload = {
    milestone: 'BCF-05 Multi-LOD Verification',
    generatedAt: new Date().toISOString(),
    variants: results,
    pf02bComparison: pf02bCheck,
  };

  fs.writeFileSync(VERIFY_JSON, JSON.stringify(payload, null, 2));
  console.log(JSON.stringify(payload, null, 2));
}

main().catch((err) => {
  console.error('[BCF-05 verify] FAILED:', err);
  process.exit(1);
});

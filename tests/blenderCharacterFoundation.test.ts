/**
 * BCF-06 — Blender Character Foundation Production Verification Suite.
 *
 * Verifies:
 *   1. Complete Ara3D & legacy procedural retirement (package.json, node_modules, src, public/)
 *   2. MakeHuman CC0 build-time isolation (`assets-src/makehuman-cc0/`, zero raw packs in `public/`)
 *   3. All 4 playable cast GLBs (`kato`, `namukasa`, `auma`, `ssemakula`) across LOD0/LOD1/LOD2
 *   4. All 4 modular Head-bone hair GLBs (`afro`, `braids`, `bun`, `fade`)
 *   5. 29-bone `SONKO_Rig_v1`, 19/19 `extractSonkoRigBones` mapping, zero NaNs, grounded feet
 *   6. Real Three.js `createCharacterAnimationRig()` kinematics (`idle` relaxed arms, `bend` forward lean, `hop`)
 *   7. 28 ARKit+viseme morph targets on LOD0/LOD1 & `applyGLBCharacterAppearance` material calibration
 *   8. `buildExistingRuntimeCatalogRecords()` uses `blender_bcf` exclusively with zero legacy routes
 *
 * Run: npm run test:characters
 */

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { MeshoptDecoder } from 'meshoptimizer';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  BLENDER_CAST_REGISTRY,
  extractSonkoRigBones,
  getCharacterGlbUrl,
  getHairGlbUrl,
  HAIR_STYLE_LABELS,
} from '../src/scene3d/blenderCharacterRegistry';
import {
  createCharacterAnimationRig,
  type LocomotionClipName,
  stepCharacterAnimationRig,
} from '../src/scene3d/characterAnimations';
import {
  applyGLBCharacterAppearance,
  createGLBMorphState,
  updateGLBMorphAndBreath,
} from '../src/scene3d/glbAppearance';
import { buildExistingRuntimeCatalogRecords } from '../src/game/libraryAssetRegistry';
import type { CompoundTextureLibrary } from '../src/scene3d/pbrTextures';
import type { ChildStyle } from '../src/scene3d/characters';
import type { HairStyle } from '../src/game/types';

const ROOT = path.resolve(import.meta.dirname, '..');

function setupHeadlessShims() {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.self === 'undefined') g.self = g;
  if (typeof g.createImageBitmap === 'undefined') {
    g.createImageBitmap = async () => ({ width: 512, height: 512, close: () => {} });
  }
  if (typeof g.URL !== 'undefined' && !(g.URL as { createObjectURL?: unknown }).createObjectURL) {
    (g.URL as { createObjectURL: () => string }).createObjectURL = () => 'blob:node-headless';
    (g.URL as { revokeObjectURL: () => void }).revokeObjectURL = () => {};
  }
}

async function parseGlb(relPublicUrl: string) {
  const absPath = path.join(ROOT, 'public', relPublicUrl.replace(/^\//, ''));
  assert.ok(fs.existsSync(absPath), `Missing GLB file: ${absPath}`);
  const buf = fs.readFileSync(absPath);
  const arrayBuf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return await new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>(
    (resolve, reject) => {
      loader.parse(arrayBuf, '', resolve, reject);
    }
  );
}

function measureScene(scene: THREE.Object3D) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  let triangles = 0;
  let meshCount = 0;
  let nanPositions = 0;
  let maxMorphCount = 0;
  let hairMaskCount = 0;
  const boneNames = new Set<string>();

  scene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone && obj.name) {
      boneNames.add(obj.name);
    }
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshCount++;
    const pos = mesh.geometry?.attributes?.position;
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
          nanPositions++;
        }
      }
      triangles += Math.round(
        mesh.geometry.index ? mesh.geometry.index.count / 3 : pos.count / 3
      );
    }
    if (mesh.morphTargetDictionary) {
      maxMorphCount = Math.max(maxMorphCount, Object.keys(mesh.morphTargetDictionary).length);
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (mat && mat.name.includes('HairCards') && mat.alphaTest > 0) {
        hairMaskCount++;
      }
    }
  });

  return { box, triangles, meshCount, nanPositions, maxMorphCount, hairMaskCount, boneNames };
}

function makeDummyTextureLib(): CompoundTextureLibrary {
  const tex = new THREE.DataTexture(new Uint8Array([200, 120, 80, 255]), 1, 1);
  tex.needsUpdate = true;
  return {
    murramAlbedo: tex,
    murramNormal: tex,
    murramRoughness: tex,
    chalkAlbedo: tex,
    clayWallAlbedo: tex,
    clayWallNormal: tex,
    barkAlbedo: tex,
    barkNormal: tex,
    bananaLeafAlbedo: tex,
    bananaLeafNormal: tex,
    stoneAlbedo: tex,
    stoneNormal: tex,
    skinAlbedo: tex,
    skinRoughness: tex,
    skinNormal: tex,
    kitengePattern: tex,
    plaidPattern: tex,
    skinAlbedoByTone: {},
    disposeAll: () => tex.dispose(),
  } as unknown as CompoundTextureLibrary;
}

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error('       ', err);
    failed++;
  }
}

async function main() {
  setupHeadlessShims();
  await MeshoptDecoder.ready;

  console.log('\nBCF-06 Blender Character Foundation Test Suite\n');

  await test('Legacy procedural engines, compare UI, and Ara3D packages are retired', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    assert.ok(!pkg.dependencies?.ara3d && !pkg.devDependencies?.ara3d, 'ara3d must not exist in package.json');
    assert.ok(!pkg.dependencies?.['ara3d-data'] && !pkg.devDependencies?.['ara3d-data'], 'ara3d-data must not exist in package.json');
    assert.ok(!fs.existsSync(path.join(ROOT, 'node_modules/ara3d')), 'node_modules/ara3d must be uninstalled');
    assert.ok(!fs.existsSync(path.join(ROOT, 'node_modules/ara3d-data')), 'node_modules/ara3d-data must be uninstalled');

    const retiredPaths = [
      'src/scene3d/CharacterGenerator.ts',
      'src/scene3d/proceduralCharacter.ts',
      'src/scene3d/subdivisionBody.ts',
      'src/scene3d/quadMeshCore.ts',
      'src/scene3d/head',
      'src/scene3d/hybridCharacterAdapter.ts',
      'src/scene3d/sonkoHairSystem.ts',
      'src/components/HybridCharacterCompareView.tsx',
      'scripts/generateHybridNamukasa.ts',
      'scripts/buildCanonicalHead.ts',
      'tests/hybridCharacterSCE01.test.ts',
      'tests/hybridCharacterSCE02.test.ts',
      'public/ara3d-data',
      'public/assets-src',
    ];
    for (const rel of retiredPaths) {
      assert.ok(!fs.existsSync(path.join(ROOT, rel)), `Retired artifact still exists: ${rel}`);
    }
    assert.ok(fs.existsSync(path.join(ROOT, 'assets-src/makehuman-cc0/LICENSE.txt')), 'CC0 MakeHuman attribution must remain under assets-src');
  });

  await test('All 4 cast GLBs (LOD0/LOD1/LOD2) parse cleanly within budgets and preserve height diversity', async () => {
    const slots: ChildStyle[] = ['kato', 'namukasa', 'auma', 'ssemakula'];
    const heights = new Map<ChildStyle, number>();

    for (const slot of slots) {
      const spec = BLENDER_CAST_REGISTRY[slot];
      for (const tier of ['lod0', 'lod1', 'lod2'] as const) {
        const gltf = await parseGlb(getCharacterGlbUrl(slot, tier));
        const m = measureScene(gltf.scene);

        assert.strictEqual(m.nanPositions, 0, `${slot} ${tier} has NaN vertices`);
        assert.ok(m.meshCount >= 4, `${slot} ${tier} expected >= 4 meshes, got ${m.meshCount}`);
        assert.ok(m.box.min.y > -0.025 && m.box.min.y < 0.025, `${slot} ${tier} not grounded: minY=${m.box.min.y}`);

        const h = m.box.max.y - m.box.min.y;
        assert.ok(
          Math.abs(h - spec.targetHeightMeters) < 0.12,
          `${slot} ${tier} height ${h.toFixed(3)}m drifted from target ${spec.targetHeightMeters}m`
        );
        if (tier === 'lod1') heights.set(slot, h);

        if (tier === 'lod0') {
          assert.ok(m.triangles <= 50000, `${slot} lod0 exceeded 50k studio tris: ${m.triangles}`);
          assert.strictEqual(m.maxMorphCount, 28, `${slot} lod0 expected 28 morphs, got ${m.maxMorphCount}`);
        } else if (tier === 'lod1') {
          assert.ok(m.triangles <= 16500, `${slot} lod1 exceeded 16.5k tris: ${m.triangles}`);
          assert.strictEqual(m.maxMorphCount, 28, `${slot} lod1 expected 28 morphs, got ${m.maxMorphCount}`);
          assert.ok(m.hairMaskCount >= 1, `${slot} lod1 HairCards should use alpha MASK`);
        } else {
          assert.ok(m.triangles <= 8500, `${slot} lod2 exceeded 8.5k tris: ${m.triangles}`);
        }

        const rig = extractSonkoRigBones(gltf.scene);
        assert.strictEqual(rig.totalBoneCount, 29, `${slot} ${tier} bone count ${rig.totalBoneCount} !== 29`);
        assert.strictEqual(rig.mappedBoneCount, 19, `${slot} ${tier} mapped bones ${rig.mappedBoneCount} !== 19`);
        assert.strictEqual(rig.isSonkoRig, true, `${slot} ${tier} should identify as SONKO_Rig_v1`);
        assert.strictEqual(rig.armRestTuckRad, 0, `${slot} ${tier} arms should already be relaxed`);
      }
    }

    assert.ok((heights.get('auma') ?? 0) < (heights.get('namukasa') ?? 0), 'Auma must be shorter than Namukasa');
    assert.ok((heights.get('namukasa') ?? 0) < (heights.get('kato') ?? 0), 'Namukasa must be shorter than Kato');
    assert.ok((heights.get('kato') ?? 0) < (heights.get('ssemakula') ?? 0), 'Kato must be shorter than Ssemakula');
  });

  await test('Modular Head-bone hair GLBs parse cleanly and stay lightweight', async () => {
    for (const style of Object.keys(HAIR_STYLE_LABELS) as HairStyle[]) {
      const gltf = await parseGlb(getHairGlbUrl(style));
      const m = measureScene(gltf.scene);
      assert.strictEqual(m.nanPositions, 0, `hair ${style} has NaN vertices`);
      assert.ok(m.meshCount >= 1, `hair ${style} has no mesh`);
      assert.ok(m.triangles > 100 && m.triangles <= 5000, `hair ${style} tris out of range: ${m.triangles}`);
    }
  });

  await test('Animation rig executes idle/walk/hop/hop_right/bend cleanly with valid limb kinematics', async () => {
    for (const slot of ['namukasa', 'kato'] as ChildStyle[]) {
      const gltf = await parseGlb(getCharacterGlbUrl(slot, 'lod1'));
      const model = gltf.scene;
      const rigInfo = extractSonkoRigBones(model);
      const animRig = createCharacterAnimationRig(
        model,
        rigInfo.bones,
        rigInfo.bindQuats,
        rigInfo.hipsRestY,
        gltf.animations,
        rigInfo.bindWorldQuats,
        rigInfo.armRestTuckRad
      );

      for (const clip of ['idle', 'walk', 'hop', 'hop_right', 'bend'] as LocomotionClipName[]) {
        stepCharacterAnimationRig(animRig, clip, 0.25, 0.0, 1.0);
      }

      // Check relaxed idle arms hang downward and clear hips
      stepCharacterAnimationRig(animRig, 'idle', 0.4, 0.0, 1.0);
      model.updateMatrixWorld(true);
      const pShL = new THREE.Vector3();
      const pElL = new THREE.Vector3();
      const pShR = new THREE.Vector3();
      const pElR = new THREE.Vector3();
      rigInfo.bones.upperArmL!.getWorldPosition(pShL);
      rigInfo.bones.foreArmL!.getWorldPosition(pElL);
      rigInfo.bones.upperArmR!.getWorldPosition(pShR);
      rigInfo.bones.foreArmR!.getWorldPosition(pElR);
      assert.ok(pElL.y < pShL.y - 0.12, `${slot} idle LeftArm must hang down`);
      assert.ok(pElR.y < pShR.y - 0.12, `${slot} idle RightArm must hang down`);
      assert.ok(pElL.x > pShL.x - 0.02, `${slot} idle LeftArm must clear torso outward`);
      assert.ok(pElR.x < pShR.x + 0.02, `${slot} idle RightArm must clear torso outward`);

      // Check bend pickup leans torso/head forward (+Z)
      stepCharacterAnimationRig(animRig, 'bend', 0.45, 0.0, 1.0);
      model.updateMatrixWorld(true);
      const pHips = new THREE.Vector3();
      const pHead = new THREE.Vector3();
      rigInfo.bones.hips!.getWorldPosition(pHips);
      rigInfo.bones.head!.getWorldPosition(pHead);
      assert.ok(pHead.z > pHips.z + 0.08, `${slot} bend must pitch torso/head forward (+Z)`);
    }
  });

  await test('Morph targets and appearance customization calibrate skinned materials without breaking siblings', async () => {
    const texLib = makeDummyTextureLib();
    const a = await parseGlb(getCharacterGlbUrl('namukasa', 'lod1'));
    const b = await parseGlb(getCharacterGlbUrl('kato', 'lod1'));

    const morphState = createGLBMorphState(a.scene, 0.2);
    updateGLBMorphAndBreath(morphState, 0.4, 0.016, 'happy', 0.5, 'smile', { restingSmile: 0.08 });

    applyGLBCharacterAppearance(
      a.scene,
      { skinTone: 'ebony', outfitStyle: 'kitenge', shoeStyle: 'brown_leather' },
      texLib,
      { primaryColor: '#1756CC', accentColor: '#FACC15', irisColor: '#5B3014' }
    );

    const findMat = (root: THREE.Object3D, prefix: string): THREE.MeshStandardMaterial | null => {
      let found: THREE.MeshStandardMaterial | null = null;
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial && m.name.startsWith(prefix)) found = m;
        }
      });
      return found;
    };

    const aTop = findMat(a.scene, 'Mat_BCF02_CottonTop');
    const bTop = findMat(b.scene, 'Mat_BCF02_CottonTop');
    assert.ok(aTop && bTop, 'Both characters should expose Mat_BCF02_CottonTop');
    assert.notStrictEqual(
      aTop!.color.getHexString(),
      bTop!.color.getHexString(),
      'Appearance change on Namukasa must not mutate Kato'
    );
    texLib.disposeAll();
  });

  await test('Library catalog projects only Blender BCF characters and modular hairstyles with zero legacy routes', () => {
    const records = buildExistingRuntimeCatalogRecords();
    const charRecs = records.filter((r) => r.category === 'characters');
    const hairRecs = records.filter((r) => r.category === 'hairstyles');
    assert.strictEqual(charRecs.length, 4, 'Expected 4 character catalog records');
    assert.strictEqual(hairRecs.length, 4, 'Expected 4 hairstyle catalog records');
    for (const r of records) {
      assert.notStrictEqual((r.source as string), 'ara3d', `Legacy source ara3d on ${r.id}`);
      assert.ok(!r.studioRoute?.includes('compare='), `Legacy compare route on ${r.id}`);
    }
  });

  console.log(`\nResult: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

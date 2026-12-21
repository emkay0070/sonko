/**
 * Focused SCE-01 Hybrid Character Engine & Namukasa Reference Prototype Test Suite.
 *
 * Covers:
 *   1. Registry scoping (Namukasa ONLY in SCE-01; other slots stay procedural)
 *   2. Runtime GLB integrity & PF-02B/SCE-01 budget verification (gameplay + studio)
 *   3. Manifest provenance & license gates (no CMU mocap, no speech/LGPL bundles)
 *   4. Appearance config round-trip & deterministic hashing
 *   5. Mixamo bone mapping & AnimationClip compatibility against actual Namukasa bones
 *   6. PBR material customization & clone isolation
 *   7. Distance LOD hysteresis & deadband stability
 *   8. Opt-in query gating & asset hygiene (no ara3d-data / assets-src in public/)
 *   9. Shared resource ownership & safe disposal
 *
 * Run:
 *   npx tsx tests/hybridCharacterSCE01.test.ts
 */

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import {
  appearanceToHybridConfig,
  applyHybridCharacterAppearance,
  createDefaultHybridConfig,
  extractHybridRigBones,
  getHybridAssetSpec,
  hashHybridConfig,
  HYBRID_CHARACTER_REGISTRY,
  hybridConfigToAppearance,
  isHybridModeEnabledByQuery,
  isHybridSlotSupported,
  resolveHybridLodTier,
} from '../src/scene3d/hybridCharacterAdapter';
import { createCharacterAnimationRig } from '../src/scene3d/characterAnimations';
import {
  disposeLoadedModel,
  isSharedResource,
  markAsSharedResource,
} from '../src/scene3d/modelLoader';

const ROOT = process.cwd();
const OUT_DIR = path.resolve(ROOT, 'public/assets/characters/namukasa');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const GAMEPLAY_GLB = path.join(OUT_DIR, 'namukasa_gameplay.glb');
const STUDIO_GLB = path.join(OUT_DIR, 'namukasa_studio.glb');

let passed = 0;
function test(name: string, fn: () => void | Promise<void>) {
  return Promise.resolve()
    .then(fn)
    .then(() => {
      passed += 1;
      console.log(`  PASS  ${name}`);
    });
}

async function run() {
  console.log('\n=== SCE-01 Hybrid Character Engine Test Suite ===\n');

  await test('Registry scopes SCE-01 strictly to Namukasa', () => {
    assert.strictEqual(isHybridSlotSupported('namukasa'), true);
    assert.strictEqual(isHybridSlotSupported('ssemakula'), false);
    assert.strictEqual(isHybridSlotSupported('kato'), false);
    assert.strictEqual(isHybridSlotSupported('auma'), false);
    assert.deepStrictEqual(Object.keys(HYBRID_CHARACTER_REGISTRY), ['namukasa']);
  });

  await test('Runtime GLBs exist and public/ excludes ara3d-data & assets-src', () => {
    assert.ok(fs.existsSync(GAMEPLAY_GLB), 'namukasa_gameplay.glb must exist');
    assert.ok(fs.existsSync(STUDIO_GLB), 'namukasa_studio.glb must exist');
    assert.ok(fs.existsSync(MANIFEST_PATH), 'manifest.json must exist');
    assert.ok(!fs.existsSync(path.resolve(ROOT, 'public/ara3d-data')), 'ara3d-data must not be in public/');
    assert.ok(!fs.existsSync(path.resolve(ROOT, 'public/assets-src')), 'assets-src must not be in public/');
    assert.ok(
      fs.existsSync(path.resolve(ROOT, 'assets-src/characters/namukasa/namukasa.recipe.json')),
      'source recipe must live outside public/'
    );
  });

  await test('Manifest provenance excludes CMU mocap & LGPL/speech bundles', () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    assert.ok(manifest.milestone === 'SCE-01' || manifest.milestone === 'SCE-02');
    assert.strictEqual(manifest.characterId, 'namukasa');
    assert.strictEqual(manifest.generator.package, 'ara3d');
    assert.strictEqual(manifest.generator.version, '0.31.0');
    assert.strictEqual(manifest.generator.license, 'MIT');
    assert.strictEqual(manifest.generator.dataPackage, 'ara3d-data');
    assert.strictEqual(manifest.generator.dataVersion, '1.4.0');
    assert.strictEqual(manifest.generator.dataLicense, 'CC0-1.0');
    assert.strictEqual(manifest.generator.offlineLocalAssets, true);
    assert.strictEqual(manifest.generator.cmuAnimationsIncluded, false);
    assert.strictEqual(manifest.generator.speechComponentsIncluded, false);
  });

  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const spec = getHybridAssetSpec('namukasa')!;

  let gameplayBoneNames: string[] = [];
  await test('namukasa_gameplay.glb meets mobile/gameplay triangle, hair, bone, morph & anim budgets', async () => {
    const doc = await io.read(GAMEPLAY_GLB);
    const root = doc.getRoot();
    let totalTris = 0;
    let hairTris = 0;
    let morphCount = 0;
    for (const m of root.listMeshes()) {
      const extras = m.getExtras() as { targetNames?: string[] } | undefined;
      if (extras?.targetNames) morphCount = Math.max(morphCount, extras.targetNames.length);
      for (const p of m.listPrimitives()) {
        const idx = p.getIndices();
        const pos = p.getAttribute('POSITION');
        const tris = Math.round(idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0);
        totalTris += tris;
        if (/hair|braid/i.test(p.getMaterial()?.getName() || '')) hairTris += tris;
      }
    }
    const skin = root.listSkins()[0];
    assert.ok(skin, 'gameplay GLB must include a skin');
    gameplayBoneNames = skin.listJoints().map((j) => j.getName());
    assert.strictEqual(root.listAnimations().length, 0, 'must contain zero CMU animations');
    assert.ok(totalTris >= 15_000 && totalTris <= spec.budgets.gameplayMaxTris, `gameplay tris=${totalTris}`);
    assert.ok(hairTris <= spec.budgets.gameplayMaxHairTris, `gameplay hairTris=${hairTris}`);
    assert.ok(morphCount >= 20, `expected ARKit/viseme morphs, got ${morphCount}`);
    assert.ok(gameplayBoneNames.length >= 20, `expected Mixamo-compatible bones, got ${gameplayBoneNames.length}`);
    assert.ok(fs.statSync(GAMEPLAY_GLB).size < 2.5 * 1024 * 1024, 'gameplay GLB should stay compact (<2.5 MB)');
  });

  await test('namukasa_studio.glb meets studio close-up budget and has higher detail than gameplay', async () => {
    const gDoc = await io.read(GAMEPLAY_GLB);
    const sDoc = await io.read(STUDIO_GLB);
    const countTris = (d: Awaited<ReturnType<typeof io.read>>) => {
      let total = 0;
      let hair = 0;
      for (const m of d.getRoot().listMeshes()) {
        for (const p of m.listPrimitives()) {
          const idx = p.getIndices();
          const pos = p.getAttribute('POSITION');
          const tris = Math.round(idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0);
          total += tris;
          if (/hair|braid/i.test(p.getMaterial()?.getName() || '')) hair += tris;
        }
      }
      return { total, hair };
    };
    const g = countTris(gDoc);
    const s = countTris(sDoc);
    assert.strictEqual(sDoc.getRoot().listAnimations().length, 0);
    assert.ok(s.total > g.total, `studio (${s.total}) should exceed gameplay (${g.total})`);
    assert.ok(s.total <= spec.budgets.studioMaxTris, `studio tris=${s.total}`);
    assert.ok(s.hair <= spec.budgets.studioMaxHairTris, `studio hairTris=${s.hair}`);
  });

  await test('Saved SONKO CharacterAppearance round-trips losslessly & hashes deterministically', () => {
    const savedApp = { skinTone: 'mahogany' as const, outfitStyle: 'kitenge' as const, shoeStyle: 'brown_leather' as const };
    const savedColors = { primaryColor: '#1756CC', accentColor: '#FACC15' };
    const hyb = appearanceToHybridConfig('namukasa', savedApp, savedColors);
    const back = hybridConfigToAppearance(hyb);
    assert.deepStrictEqual(back.appearance, savedApp);
    assert.deepStrictEqual(back.customColors, savedColors);

    const h1 = hashHybridConfig(hyb);
    const h2 = hashHybridConfig({ ...hyb });
    const h3 = hashHybridConfig({ ...hyb, primaryColor: '#DC2626' });
    assert.strictEqual(h1, h2);
    assert.notStrictEqual(h1, h3);
  });

  await test('Actual Namukasa GLB Mixamo bones map cleanly into SONKO characterAnimations.ts', () => {
    const root = new THREE.Group();
    const boneObjs: THREE.Bone[] = gameplayBoneNames.map((name) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.y = name === 'Hips' ? 0.72 : 0.08;
      root.add(b);
      return b;
    });
    assert.ok(boneObjs.length >= 20);
    const mapped = extractHybridRigBones(root);
    assert.ok(mapped.bones.hips, 'hips must map');
    assert.ok(mapped.bones.spine, 'spine must map');
    assert.ok(mapped.bones.chest, 'chest must map');
    assert.ok(mapped.bones.neck, 'neck must map');
    assert.ok(mapped.bones.head, 'head must map');
    assert.ok(mapped.bones.upperArmL && mapped.bones.upperArmR, 'arms must map');
    assert.ok(mapped.bones.handL && mapped.bones.handR, 'hands must map');
    assert.ok(mapped.bones.thighL && mapped.bones.thighR, 'thighs must map');
    assert.ok(mapped.bones.shinL && mapped.bones.shinR, 'shins must map');
    assert.ok(mapped.bones.footL && mapped.bones.footR, 'feet must map');
    assert.ok(mapped.mappedBoneCount >= 18, `expected >=18 mapped bones, got ${mapped.mappedBoneCount}`);

    const rig = createCharacterAnimationRig(root, mapped.bones, mapped.bindQuats, mapped.hipsRestY);
    const names = rig.clips.map((c) => c.name);
    for (const req of ['idle', 'walk', 'hop', 'hop_right', 'bend']) {
      assert.ok(names.includes(req), `missing clip ${req}`);
    }
    rig.mixer.stopAllAction();
  });

  await test('Hybrid appearance tuning updates materials independently without cross-instance mutation', () => {
    const makeActor = () => {
      const g = new THREE.Group();
      const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
      markAsSharedResource(geo);
      for (const matName of ['Skin', 'Ankara gown', 'Flutter sleeves', 'Hair', 'Eyebrows', 'Sandal straps']) {
        const m = new THREE.MeshStandardMaterial({ name: matName, color: '#888888' });
        g.add(new THREE.Mesh(geo, m));
      }
      return { g, geo };
    };
    const a = makeActor();
    const b = makeActor();
    const cfgA = { ...createDefaultHybridConfig('namukasa'), primaryColor: '#1756CC', accentColor: '#FACC15' };
    const cfgB = { ...createDefaultHybridConfig('namukasa'), primaryColor: '#B91C1C', hairTintHex: '#3D2518' };
    applyHybridCharacterAppearance(a.g, cfgA, { enableSkinSSS: false });
    applyHybridCharacterAppearance(b.g, cfgB, { enableSkinSSS: false });

    const getColorHex = (root: THREE.Object3D, matName: string) => {
      let hex = '';
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && (mesh.material as THREE.Material).name === matName) {
          hex = '#' + (mesh.material as THREE.MeshStandardMaterial).color.getHexString();
        }
      });
      return hex;
    };

    assert.strictEqual(getColorHex(a.g, 'Ankara gown'), '#1756cc');
    assert.strictEqual(getColorHex(a.g, 'Flutter sleeves'), '#facc15');
    assert.strictEqual(getColorHex(b.g, 'Ankara gown'), '#b91c1c');
    assert.strictEqual(getColorHex(b.g, 'Hair'), '#3d2518');

    // Dispose actor A: shared geometry must NOT be disposed
    let geoDisposed = false;
    a.geo.dispose = () => {
      geoDisposed = true;
    };
    assert.strictEqual(isSharedResource(a.geo), true);
    disposeLoadedModel(a.g);
    assert.strictEqual(geoDisposed, false, 'shared template geometry must survive instance disposal');
  });

  await test('LOD tier switching enforces hysteresis deadbands cleanly', () => {
    let tier: 0 | 1 | 2 = 0;
    assert.strictEqual((tier = resolveHybridLodTier(2.5, tier)), 0);
    assert.strictEqual((tier = resolveHybridLodTier(3.4, tier)), 0, 'stays 0 inside [3.0,3.6] deadband');
    assert.strictEqual((tier = resolveHybridLodTier(3.8, tier)), 1, 'transitions 0->1 above 3.6m');
    assert.strictEqual((tier = resolveHybridLodTier(3.2, tier)), 1, 'stays 1 inside [3.0,3.6] deadband');
    assert.strictEqual((tier = resolveHybridLodTier(10.5, tier)), 1, 'stays 1 inside [9.5,11.0] deadband');
    assert.strictEqual((tier = resolveHybridLodTier(12.0, tier)), 2, 'transitions 1->2 above 11.0m');
    assert.strictEqual((tier = resolveHybridLodTier(10.0, tier)), 2, 'stays 2 inside [9.5,11.0] deadband');
    assert.strictEqual((tier = resolveHybridLodTier(8.0, tier)), 1, 'transitions 2->1 below 9.5m');
    assert.strictEqual((tier = resolveHybridLodTier(2.5, tier)), 0, 'transitions 1->0 below 3.0m');
  });

  await test('Hybrid opt-in query gating defaults OFF and respects explicit flags', () => {
    assert.strictEqual(isHybridModeEnabledByQuery(''), false);
    assert.strictEqual(isHybridModeEnabledByQuery('?perf=1'), false);
    assert.strictEqual(isHybridModeEnabledByQuery('?hybrid=0'), false);
    assert.strictEqual(isHybridModeEnabledByQuery('?hybrid=false'), false);
    assert.strictEqual(isHybridModeEnabledByQuery('?hybrid=1'), true);
    assert.strictEqual(isHybridModeEnabledByQuery('?hybrid=namukasa'), true);
    assert.strictEqual(isHybridModeEnabledByQuery('?perf=1&hybrid=namukasa'), true);
  });

  console.log(`\nALL ${passed} SCE-01 TESTS PASSED.\n`);
}

run().catch((err) => {
  console.error('\nSCE-01 TEST FAILURE:', err);
  process.exit(1);
});

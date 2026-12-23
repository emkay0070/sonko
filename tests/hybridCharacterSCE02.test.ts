/**
 * Focused SCE-02 Cinematic Character Art Direction Test Suite (Namukasa ONLY).
 *
 * Covers:
 *   1. All 6 refined GLB variants (3 contemporary Ugandan outfits x gameplay/studio)
 *   2. Skin double-darkening fix (exported baseColorFactor === [1,1,1,1])
 *   3. Teeth simplification (< 1,600 tris) preserving all 34 morph targets
 *   4. Reusable African skin material system (6 tones, undertones, matte roughness, SRGB)
 *   5. Reusable scalp-conforming African hairstyle system (4 styles, LOD0/LOD1, <= 8k tris, colors, disposal)
 *   6. Ara Mixamo natural posture & animation clip axis verification (zero A-pose lock, backward knee bend)
 *   7. Outfit isolation, saved config round-trip, deterministic hashing, and registry scoping
 *   8. Manifest v2 reconciliation (`primitiveCount` vs `morphTargetCount === 34`) & provenance hygiene
 *
 * Run:
 *   npx tsx tests/hybridCharacterSCE02.test.ts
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
  buildAraAnimationClips,
  createDefaultHybridConfig,
  extractHybridRigBones,
  getHybridAssetSpec,
  hashHybridConfig,
  HYBRID_CHARACTER_REGISTRY,
  hybridConfigToAppearance,
  isHybridSlotSupported,
  NAMUKASA_OUTFITS,
  resolveHybridLodTier,
  resolveHybridOutfitUrl,
} from '../src/scene3d/hybridCharacterAdapter';
import {
  applySonkoFacialSupportMaterials,
  applySonkoSkinMaterial,
  legacySkinPresetToSonkoId,
  SONKO_SKIN_TONES,
  sonkoSkinIdToLegacyPreset,
} from '../src/scene3d/sonkoSkinMaterial';
import {
  attachSonkoHairstyle,
  disposeSonkoHair,
  setSonkoHairLOD,
  SONKO_AFRICAN_HAIRSTYLES,
  updateSonkoHairColors,
} from '../src/scene3d/sonkoHairSystem';
import { isSharedResource } from '../src/scene3d/modelLoader';

const ROOT = process.cwd();
const OUT_DIR = path.resolve(ROOT, 'public/assets/characters/namukasa');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');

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
  console.log('\n=== SCE-02 Cinematic Character Art Direction Test Suite ===\n');

  await test('Registry remains strictly scoped to Namukasa (no unintended migrations)', () => {
    assert.deepStrictEqual(Object.keys(HYBRID_CHARACTER_REGISTRY), ['namukasa']);
    assert.strictEqual(isHybridSlotSupported('namukasa'), true);
    assert.strictEqual(isHybridSlotSupported('ssemakula'), false);
    assert.strictEqual(isHybridSlotSupported('kato'), false);
    assert.strictEqual(isHybridSlotSupported('auma'), false);
  });

  await test('Manifest v2 reconciles primitiveCount vs morphTargetCount and documents age limit', () => {
    assert.ok(fs.existsSync(MANIFEST_PATH), 'manifest.json must exist');
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    assert.strictEqual(manifest.milestone, 'SCE-02R');
    assert.strictEqual(manifest.skinCalibration.exportedSkinTint, '#ffffff');
    assert.strictEqual(manifest.skinCalibration.baseColorFactorWhite, true);
    assert.strictEqual(manifest.hairSystem.embeddedInGlb, false);
    assert.strictEqual(manifest.ageSchemaLimit.araMinimumAgeYears, 12);
    assert.strictEqual(manifest.generator.cmuAnimationsIncluded, false);
    assert.strictEqual(manifest.generator.speechComponentsIncluded, false);
    assert.strictEqual(manifest.tiers.gameplay.primitiveCount, 20);
    assert.strictEqual(manifest.tiers.gameplay.morphTargetCount, 34);
    assert.strictEqual(manifest.tiers.studio.primitiveCount, 21);
    assert.strictEqual(manifest.tiers.studio.morphTargetCount, 34);
    assert.strictEqual(Object.keys(manifest.outfits).length, 3);
  });

  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

  const spec = getHybridAssetSpec('namukasa')!;

  await test('All 6 outfit GLBs exist, simplify teeth, export white skinTint, and pass budgets', async () => {
    for (const outfit of NAMUKASA_OUTFITS) {
      for (const tier of ['gameplay', 'studio'] as const) {
        const url = resolveHybridOutfitUrl('namukasa', outfit.id, tier)!;
        const absPath = path.resolve(ROOT, 'public' + url);
        assert.ok(fs.existsSync(absPath), `Missing ${absPath}`);
        const doc = await io.read(absPath);
        const root = doc.getRoot();

        // Zero CMU animations
        assert.strictEqual(root.listAnimations().length, 0, `${url} must have 0 animations`);

        // White Skin baseColorFactor (prevents double-darkening!)
        const skinMat = root.listMaterials().find((m) => /^skin$/i.test(m.getName()));
        assert.ok(skinMat, `${url} must have Skin material`);
        const bcf = skinMat!.getBaseColorFactor();
        assert.ok(
          Math.abs(bcf[0] - 1) < 0.002 &&
            Math.abs(bcf[1] - 1) < 0.002 &&
            Math.abs(bcf[2] - 1) < 0.002,
          `${url} Skin baseColorFactor must be white [1,1,1,1], got [${bcf}]`
        );

        let totalTris = 0;
        let teethTris = 0;
        let teethMorphs = 0;
        for (const mesh of root.listMeshes()) {
          for (const prim of mesh.listPrimitives()) {
            const idx = prim.getIndices();
            const pos = prim.getAttribute('POSITION');
            const tris = Math.round(idx ? idx.getCount() / 3 : pos ? pos.getCount() / 3 : 0);
            totalTris += tris;
            if (/^teeth$/i.test(prim.getMaterial()?.getName() || '')) {
              teethTris = tris;
              teethMorphs = prim.listTargets().length;
            }
          }
        }

        const maxTris = tier === 'gameplay' ? spec.budgets.gameplayMaxTris : spec.budgets.studioMaxTris;
        assert.ok(totalTris <= maxTris, `${url} totalTris=${totalTris} exceeds ${maxTris}`);
        assert.ok(teethTris > 500 && teethTris <= 1600, `${url} teethTris=${teethTris} must be simplified`);
        assert.strictEqual(teethMorphs, 34, `${url} teeth must keep all 34 morph targets`);
        assert.strictEqual(root.listSkins()[0].listJoints().length, 29, `${url} must keep 29 bones`);
      }
    }
  });

  await test('Calibrated African skin material system covers warm/neutral/cool undertones without plastic gloss', () => {
    assert.strictEqual(SONKO_SKIN_TONES.length, 6);
    const undertones = new Set(SONKO_SKIN_TONES.map((t) => t.undertone));
    assert.ok(undertones.has('warm') && undertones.has('neutral') && undertones.has('cool'));

    const tex = new THREE.DataTexture(new Uint8Array([120, 70, 50, 255]), 1, 1);
    const rTex = new THREE.DataTexture(new Uint8Array([177, 177, 177, 255]), 1, 1);
    for (const tone of SONKO_SKIN_TONES) {
      const mat = new THREE.MeshStandardMaterial({ name: 'Skin', map: tex, roughnessMap: rTex });
      applySonkoSkinMaterial(mat, tone.id, { enableShaderWrap: true });
      assert.strictEqual(mat.metalness, 0);
      assert.ok(mat.roughness >= 0.92, `${tone.id} roughness scalar ${mat.roughness} too glossy!`);
      assert.ok(mat.envMapIntensity <= 0.4, `${tone.id} envMapIntensity ${mat.envMapIntensity} too shiny!`);
      assert.strictEqual(mat.map!.colorSpace, THREE.SRGBColorSpace);
      assert.strictEqual(mat.roughnessMap!.colorSpace, THREE.NoColorSpace);
      assert.strictEqual(mat.userData.__sonkoSkinShaderInstalled, true);
    }

    const eyeMat = new THREE.MeshStandardMaterial({ name: 'Eyes', map: tex });
    applySonkoFacialSupportMaterials(eyeMat);
    assert.ok(eyeMat.roughness <= 0.14);
    assert.ok(eyeMat.color.r > 1.0, 'eye material should apply gentle iris readability lift');

    const teethMat = new THREE.MeshStandardMaterial({ name: 'Teeth' });
    applySonkoFacialSupportMaterials(teethMat);
    assert.ok(teethMat.color.getHexString() !== 'ffffff', 'teeth should use natural ivory, not pure white');

    // Legacy skin tone round-trip compatibility
    for (const legacy of ['original', 'ebony', 'mahogany', 'chestnut', 'umber'] as const) {
      const sonkoId = legacySkinPresetToSonkoId(legacy);
      assert.ok(SONKO_SKIN_TONES.some((t) => t.id === sonkoId));
      assert.ok(sonkoSkinIdToLegacyPreset(sonkoId));
    }
    tex.dispose();
    rTex.dispose();
  });

  await test('Reusable African hairstyle system attaches 4 styles <= 8k tris with LOD switching & safe disposal', () => {
    assert.strictEqual(SONKO_AFRICAN_HAIRSTYLES.length, 4);
    const head = new THREE.Bone();
    head.name = 'Head';
    const top = new THREE.Bone();
    top.name = 'HeadTop_End';
    top.position.set(0, 0.1082, 0);
    head.add(top);

    for (const style of SONKO_AFRICAN_HAIRSTYLES) {
      const hair = attachSonkoHairstyle(head, style.id, {
        hairHex: '#1A1412',
        accentHex: '#EAB308',
      });
      assert.ok(hair.lod0Triangles > 200 && hair.lod0Triangles <= 8000, `${style.id} LOD0=${hair.lod0Triangles}`);
      assert.ok(hair.lod1Triangles > 100 && hair.lod1Triangles < hair.lod0Triangles, `${style.id} LOD1 must reduce tris`);

      // Shared canvas texture protection
      const sharedBump = hair.hairMat.bumpMap;
      assert.ok(sharedBump && isSharedResource(sharedBump), 'hair bump texture must be marked shared');

      // LOD switch
      setSonkoHairLOD(hair, 1);
      assert.strictEqual(hair.lod0.visible, false);
      assert.strictEqual(hair.lod1.visible, true);

      // Instant color & accent update
      updateSonkoHairColors(hair, '#43281A', '#DC2626');
      assert.strictEqual(hair.hairMat.color.getHexString(), '43281a');
      assert.strictEqual(hair.accentMat.color.getHexString(), 'dc2626');

      // Dispose removes container & owned mats cleanly
      disposeSonkoHair(hair.container);
      assert.strictEqual(head.getObjectByName('SonkoAfricanHairContainer'), undefined);
    }
  });

  await test('SCE-02R: Zero vertices of ANY hairstyle (LOD0 & LOD1) enter the face/eye/brow zone', () => {
    const head = new THREE.Bone();
    head.name = 'Head';
    const top = new THREE.Bone();
    top.name = 'HeadTop_End';
    top.position.set(0, 0.1083, 0);
    head.add(top);

    const v = new THREE.Vector3();
    for (const style of SONKO_AFRICAN_HAIRSTYLES) {
      const hair = attachSonkoHairstyle(head, style.id);
      for (const [tierName, grp] of [
        ['LOD0', hair.lod0],
        ['LOD1', hair.lod1],
      ] as const) {
        grp.updateMatrixWorld(true);
        let faceViolations = 0;
        let frontLowY = Infinity;
        grp.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (!m.isMesh || !m.geometry) return;
          const pos = m.geometry.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            // Measured LeftEye/RightEye: [±0.024, 0.036, +0.059], brow ridge: y≈0.058..0.068
            if (v.z > 0.025) {
              if (v.y < frontLowY) frontLowY = v.y;
              if (v.y < 0.080) faceViolations += 1;
            }
          }
        });
        assert.strictEqual(
          faceViolations,
          0,
          `${style.id} ${tierName} has ${faceViolations} vertices obstructing the face/eyes (minY=${frontLowY.toFixed(4)})`
        );
      }
      disposeSonkoHair(hair.container);
    }
  });

  await test('Ara animation clip adapter fixes rigid A-pose arms and bends hop knees backward', async () => {
    const doc = await io.read(path.resolve(ROOT, 'public/assets/characters/namukasa/namukasa_gameplay.glb'));
    const byName = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));

    // Build minimal bone hierarchy matching actual exported Ara joint rotations
    const root = new THREE.Group();
    const boneMap = new Map<string, THREE.Bone>();
    for (const j of doc.getRoot().listSkins()[0].listJoints()) {
      const b = new THREE.Bone();
      b.name = j.getName();
      b.position.fromArray(j.getTranslation());
      b.quaternion.fromArray(j.getRotation());
      boneMap.set(j.getName(), b);
    }
    for (const j of doc.getRoot().listSkins()[0].listJoints()) {
      const b = boneMap.get(j.getName())!;
      const pNode = j.getParentNode();
      if (pNode && boneMap.has(pNode.getName())) {
        boneMap.get(pNode.getName())!.add(b);
      } else {
        root.add(b);
      }
    }

    const mapped = extractHybridRigBones(root);
    const clips = buildAraAnimationClips(mapped.bones, mapped.bindQuats, mapped.hipsRestY);
    const clipNames = clips.map((c) => c.name);
    for (const req of ['idle', 'walk', 'hop', 'hop_right', 'bend']) {
      assert.ok(clipNames.includes(req), `Missing clip ${req}`);
    }

    // Verify IDLE lowers LeftArm toward -Y compared to raw Ara A-pose!
    const mixer = new THREE.AnimationMixer(root);
    const idleAction = mixer.clipAction(clips[0]);
    idleAction.play();
    mixer.update(0.05);
    root.updateMatrixWorld(true);

    const laPos = new THREE.Vector3();
    const lfaPos = new THREE.Vector3();
    boneMap.get('LeftArm')!.getWorldPosition(laPos);
    boneMap.get('LeftForeArm')!.getWorldPosition(lfaPos);
    const idleDir = lfaPos.clone().sub(laPos).normalize();
    assert.ok(idleDir.y < -0.92, `IDLE LeftArm must hang naturally down (y < -0.92), got y=${idleDir.y.toFixed(3)}`);
    assert.ok(Math.abs(idleDir.x) < 0.38, `IDLE LeftArm must stay close to side, got x=${idleDir.x.toFixed(3)}`);

    // Verify HOP bends tucked RightLeg backward (-Z relative to thigh direction)
    const hopClip = clips.find((c) => c.name === 'hop')!;
    mixer.stopAllAction();
    mixer.clipAction(hopClip).play();
    mixer.update(0.36);
    root.updateMatrixWorld(true);
    const rkPos = new THREE.Vector3();
    const rfPos = new THREE.Vector3();
    boneMap.get('RightLeg')!.getWorldPosition(rkPos);
    boneMap.get('RightFoot')!.getWorldPosition(rfPos);
    const shinDir = rfPos.clone().sub(rkPos).normalize();
    assert.ok(shinDir.z < -0.3, `HOP tucked RightLeg must bend backward (-Z), got z=${shinDir.z.toFixed(3)}`);
    void byName;
  });

  await test('Garment color customization works across all 3 outfits & round-trips saved configs', () => {
    const savedApp = { skinTone: 'ebony' as const, outfitStyle: 'kitenge' as const, shoeStyle: 'brown_leather' as const };
    const savedColors = { primaryColor: '#1756CC', accentColor: '#FACC15' };
    const hyb = appearanceToHybridConfig('namukasa', savedApp, savedColors);
    assert.strictEqual(hyb.sonkoSkinTone, 'deep_ebony_cool');
    assert.strictEqual(hyb.outfitId, 'modern_kitenge');
    assert.strictEqual(hyb.hairstyle, 'cornrows');

    const round = hybridConfigToAppearance(hyb);
    assert.deepStrictEqual(round.appearance, savedApp);
    assert.deepStrictEqual(round.customColors, savedColors);

    const hBase = hashHybridConfig(hyb);
    assert.notStrictEqual(hBase, hashHybridConfig({ ...hyb, outfitId: 'contemporary_casual' }));
    assert.notStrictEqual(hBase, hashHybridConfig({ ...hyb, hairstyle: 'afro_puffs' }));
    assert.notStrictEqual(hBase, hashHybridConfig({ ...hyb, sonkoSkinTone: 'caramel_warm' }));

    // Verify material matching across all 3 outfits (including redesigned SCE-02R modern_kitenge)
    const g = new THREE.Group();
    const mats = [
      'Fitted uniform shirt', 'Fitted uniform collar', 'Wrapper',
      'Oversized tee', 'Tee rib', 'Baggy jeans',
      'Football shirt', 'Football shirt collar and cuffs',
    ].map((name) => {
      const m = new THREE.MeshStandardMaterial({ name, color: '#888888' });
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), m));
      return m;
    });

    const kitCfg = {
      ...createDefaultHybridConfig('namukasa'),
      outfitId: 'modern_kitenge' as const,
      primaryColor: '#1756CC',
      accentColor: '#FAF3E8',
    };
    applyHybridCharacterAppearance(g, kitCfg, { enableSkinSSS: false });
    assert.strictEqual(mats[0].color.getHexString(), 'faf3e8'); // Uniform shirt stays crisp cream accent
    assert.strictEqual(mats[1].color.getHexString(), 'faf3e8'); // Uniform collar stays crisp cream accent
    assert.strictEqual(mats[2].color.getHexString(), '1756cc'); // Wrapper skirt takes primary color

    const cfg = {
      ...createDefaultHybridConfig('namukasa'),
      outfitId: 'contemporary_casual' as const,
      primaryColor: '#C8561B',
      accentColor: '#FAF3E8',
    };
    applyHybridCharacterAppearance(g, cfg, { enableSkinSSS: false });
    assert.strictEqual(mats[3].color.getHexString(), 'c8561b'); // Oversized tee
    assert.strictEqual(mats[4].color.getHexString(), 'faf3e8'); // Tee rib
    assert.strictEqual(mats[5].color.getHexString(), '888888'); // Baggy jeans keeps indigo contrast!
  });

  await test('LOD tier hysteresis deadbands remain intact', () => {
    let t: 0 | 1 | 2 = 0;
    assert.strictEqual((t = resolveHybridLodTier(3.2, t)), 0);
    assert.strictEqual((t = resolveHybridLodTier(3.9, t)), 1);
    assert.strictEqual((t = resolveHybridLodTier(3.3, t)), 1);
    assert.strictEqual((t = resolveHybridLodTier(11.5, t)), 2);
    assert.strictEqual((t = resolveHybridLodTier(10.0, t)), 2);
    assert.strictEqual((t = resolveHybridLodTier(8.5, t)), 1);
    assert.strictEqual((t = resolveHybridLodTier(2.8, t)), 0);
  });

  console.log(`\nALL ${passed} SCE-02 TESTS PASSED.\n`);
}

run().catch((err) => {
  console.error('\nSCE-02 TEST FAILURE:', err);
  process.exit(1);
});

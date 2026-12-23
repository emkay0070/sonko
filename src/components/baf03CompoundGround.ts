/**
 * BAF-03 — Isolated Experimental Ugandan Red Murram Ground & Courtyard Micro-Details.
 *
 * Used strictly inside the dev SONKO Library Village Compound preview (`LibraryAssetPreview.tsx`)
 * when `compoundFloraMode === 'baf03'`. Never imported by live `/play`, HOME, or Android builds.
 *
 * Features:
 *   - Procedural 512px Ugandan red murram albedo + roughness + subtle bump maps
 *   - Swept, compacted, high-readability clear SONKO play pitch centered around (0, 0)
 *     with faint chalk court boundary guideline (proves gameplay unobstructedness)
 *   - Natural compacted footpath connecting veranda steps -> court -> East gate corridor
 *   - Organic mossy-grass verge around perimeter walls and fence curbs
 *   - Instanced laterite pebbles & curled fallen dry banana leaves (zero shadow casting)
 */

import * as THREE from 'three';
import {
  buildSharedCurledLeafGeometry,
  buildSharedMurramHeightDisplacedPlane,
  createDeterministicMulberry32,
  DEFAULT_BAF03_LEAF_ANCHORS,
  generateSharedFallenLeafPlacements,
  generateSharedLateritePebblePlacements,
  generateSharedMurramCanvasTextures,
} from '../scene3d/sharedMurramSurface';
import { groundHeightAt } from '../scene3d/terrain';

export interface Baf03GroundRig {
  group: THREE.Group;
  dispose: () => void;
}

export function buildBaf03MurramGround(
  maxAniso: number,
  isSoftwareGl: boolean
): Baf03GroundRig {
  const group = new THREE.Group();
  group.name = 'Baf03MurramGroundStage';

  const { albedoTex, roughTex } = generateSharedMurramCanvasTextures(maxAniso, isSoftwareGl, {
    seed: 3031,
    size: 512,
    worldSpanMeters: 28,
    courtCenterX: 0.4,
    courtCenterZ: -0.2,
    showCourtGuide: true,
  });

  const planeGeo = buildSharedMurramHeightDisplacedPlane(28, 36, 36, groundHeightAt);
  const planeMat = new THREE.MeshStandardMaterial({
    map: albedoTex,
    roughnessMap: roughTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const plane = new THREE.Mesh(planeGeo, planeMat);
  plane.receiveShadow = !isSoftwareGl;
  group.add(plane);

  // Share the single deterministic PRNG sequence (seed 4409) across pebbles then leaves
  const rng = createDeterministicMulberry32(4409);

  const pebbleGeo = new THREE.DodecahedronGeometry(0.055, 0);
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: '#8E4930',
    roughness: 0.92,
    metalness: 0.0,
  });
  const pebblePlacements = generateSharedLateritePebblePlacements({
    count: 72,
    maxAttempts: 260,
    rng,
    heightAt: groundHeightAt,
  });
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebblePlacements.length);
  pebbles.castShadow = false;
  pebbles.receiveShadow = !isSoftwareGl;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < pebblePlacements.length; i++) {
    const p = pebblePlacements[i];
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(p.rotX, p.rotY, p.rotZ);
    dummy.scale.set(p.scaleX, p.scaleY, p.scaleZ);
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    tint.setHSL(p.hue, p.sat, p.light);
    pebbles.setColorAt(i, tint);
  }
  pebbles.count = pebblePlacements.length;
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  pebbles.computeBoundingSphere();
  group.add(pebbles);

  const leafGeo = buildSharedCurledLeafGeometry();
  const leafMat = new THREE.MeshStandardMaterial({
    color: '#7A5B36',
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const leafPlacements = generateSharedFallenLeafPlacements({
    count: 35,
    anchors: DEFAULT_BAF03_LEAF_ANCHORS,
    rng,
    heightAt: groundHeightAt,
  });
  const fallen = new THREE.InstancedMesh(leafGeo, leafMat, leafPlacements.length);
  fallen.castShadow = false;
  fallen.receiveShadow = false;
  for (let i = 0; i < leafPlacements.length; i++) {
    const l = leafPlacements[i];
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(l.rotX, l.rotY, l.rotZ);
    dummy.scale.set(l.scale, l.scale, l.scale);
    dummy.updateMatrix();
    fallen.setMatrixAt(i, dummy.matrix);
    tint.setHSL(l.hue, l.sat, l.light);
    fallen.setColorAt(i, tint);
  }
  fallen.instanceMatrix.needsUpdate = true;
  if (fallen.instanceColor) fallen.instanceColor.needsUpdate = true;
  fallen.computeBoundingSphere();
  group.add(fallen);

  return {
    group,
    dispose: () => {
      albedoTex.dispose();
      roughTex.dispose();
      planeGeo.dispose();
      planeMat.dispose();
      pebbleGeo.dispose();
      pebbleMat.dispose();
      leafGeo.dispose();
      leafMat.dispose();
    },
  };
}

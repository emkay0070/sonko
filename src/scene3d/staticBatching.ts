import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isSharedResource } from './modelLoader';

export interface StaticBatchOptions {
  /** Tracks newly created merged geometries for deterministic disposal on unmount */
  trackedGeos?: Set<THREE.BufferGeometry>;
  /** Geometries to keep alive (not disposed when merged) */
  preserveGeometries?: Set<THREE.BufferGeometry>;
  /** Name prefix for generated merged meshes */
  namePrefix?: string;
}

function hasSkippedAncestor(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== stopAt) {
    if (cur.userData?.__skipStaticBatch) return true;
    cur = cur.parent;
  }
  return false;
}

function ensureNonIndexedForMerge(
  src: THREE.BufferGeometry,
  worldInGroupMatrix: THREE.Matrix4,
  requireColorAttr: boolean,
  bakeTint: THREE.Color | null
): THREE.BufferGeometry | null {
  const posAttr = src.getAttribute('position');
  if (!posAttr || posAttr.count === 0) return null;

  const g = src.index ? src.toNonIndexed() : src.clone();
  g.applyMatrix4(worldInGroupMatrix);

  if (!g.getAttribute('normal')) {
    g.computeVertexNormals();
  }

  const count = g.getAttribute('position').count;
  if (!g.getAttribute('uv')) {
    const emptyUv = new Float32Array(count * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(emptyUv, 2));
  }

  if (requireColorAttr) {
    const existingCol = g.getAttribute('color');
    const cols = new Float32Array(count * 3);
    const tr = bakeTint ? bakeTint.r : 1;
    const tg = bakeTint ? bakeTint.g : 1;
    const tb = bakeTint ? bakeTint.b : 1;
    if (existingCol) {
      for (let i = 0; i < count; i++) {
        cols[i * 3] = existingCol.getX(i) * tr;
        cols[i * 3 + 1] = existingCol.getY(i) * tg;
        cols[i * 3 + 2] = existingCol.getZ(i) * tb;
      }
    } else {
      for (let i = 0; i < count; i++) {
        cols[i * 3] = tr;
        cols[i * 3 + 1] = tg;
        cols[i * 3 + 2] = tb;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  } else if (g.getAttribute('color')) {
    g.deleteAttribute('color');
  }

  // Keep canonical attribute set so heterogeneous primitives (Box, Cylinder, Lathe, Extrude) merge cleanly
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
      g.deleteAttribute(attrName);
    }
  }

  return g;
}

/**
 * Merges static child Meshes within `group` into one BufferGeometry mesh per
 * `(material, castShadow, receiveShadow)` bucket while preserving exact world-local
 * transforms, material bindings, and shadow-caster flags.
 */
export function batchStaticGroupByMaterial(
  group: THREE.Group,
  options: StaticBatchOptions = {}
): THREE.Mesh[] {
  group.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  interface MeshEntry {
    mesh: THREE.Mesh;
    relMatrix: THREE.Matrix4;
  }
  interface Bucket {
    material: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    noCastShadow: boolean;
    noReceiveShadow: boolean;
    entries: MeshEntry[];
  }

  const buckets = new Map<string, Bucket>();

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((obj as THREE.InstancedMesh).isInstancedMesh) return;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (Array.isArray(mesh.material) || !mesh.material) return;
    if (hasSkippedAncestor(obj, group)) return;

    const castShadow = Boolean(mesh.castShadow) && !mesh.userData?.__noCastShadow;
    const receiveShadow = Boolean(mesh.receiveShadow) && !mesh.userData?.__noReceiveShadow;
    const key = `${mesh.material.uuid}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mesh.material,
        castShadow,
        receiveShadow,
        noCastShadow: !castShadow,
        noReceiveShadow: !receiveShadow,
        entries: [],
      };
      buckets.set(key, bucket);
    }
    relMatrix.multiplyMatrices(invRoot, mesh.matrixWorld);
    bucket.entries.push({ mesh, relMatrix: relMatrix.clone() });
  });

  const createdMeshes: THREE.Mesh[] = [];
  const tmpColor = new THREE.Color();
  let bucketIdx = 0;

  const matNeedsVertexColors = new Set<string>();
  for (const bucket of buckets.values()) {
    if (
      Boolean((bucket.material as THREE.MeshStandardMaterial).vertexColors) ||
      bucket.entries.some((e) => Boolean(e.mesh.userData?.__bakeTintHex))
    ) {
      matNeedsVertexColors.add(bucket.material.uuid);
    }
  }

  for (const bucket of buckets.values()) {
    if (bucket.entries.length <= 1) {
      if (bucket.entries.length === 1) {
        const single = bucket.entries[0].mesh;
        single.matrixAutoUpdate = false;
        single.updateMatrix();
      }
      continue;
    }

    const useVertexColors = matNeedsVertexColors.has(bucket.material.uuid);
    const stdMat = bucket.material as THREE.MeshStandardMaterial;
    if (useVertexColors && !stdMat.vertexColors) {
      stdMat.vertexColors = true;
      stdMat.needsUpdate = true;
    }

    const parts: THREE.BufferGeometry[] = [];
    for (const entry of bucket.entries) {
      const tintHex = entry.mesh.userData?.__bakeTintHex as string | undefined;
      const tint = tintHex ? tmpColor.set(tintHex) : null;
      const prep = ensureNonIndexedForMerge(
        entry.mesh.geometry,
        entry.relMatrix,
        useVertexColors,
        tint
      );
      if (prep) parts.push(prep);
    }

    if (parts.length === 0) continue;
    const mergedGeo = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!mergedGeo) continue;

    mergedGeo.computeBoundingBox();
    mergedGeo.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.name = `${options.namePrefix ?? (group.name || 'BatchedStatic')}_B${bucketIdx++}`;
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.userData.__noCastShadow = bucket.noCastShadow;
    mergedMesh.userData.__noReceiveShadow = bucket.noReceiveShadow;
    mergedMesh.userData.__origCastShadow = bucket.castShadow;
    mergedMesh.userData.__origReceiveShadow = bucket.receiveShadow;
    mergedMesh.matrixAutoUpdate = false;
    mergedMesh.updateMatrix();

    group.add(mergedMesh);
    createdMeshes.push(mergedMesh);

    if (options.trackedGeos) {
      options.trackedGeos.add(mergedGeo);
    } else {
      const extraGeos = (group.userData.__extraGeos as THREE.BufferGeometry[] | undefined) ?? [];
      extraGeos.push(mergedGeo);
      group.userData.__extraGeos = extraGeos;
    }

    for (const entry of bucket.entries) {
      const origGeo = entry.mesh.geometry;
      entry.mesh.parent?.remove(entry.mesh);
      if (
        origGeo &&
        !isSharedResource(origGeo) &&
        !options.preserveGeometries?.has(origGeo)
      ) {
        origGeo.dispose();
      }
    }
  }

  // Prune empty non-skipped child groups left behind after removing merged meshes
  const pruneEmptyGroups = (node: THREE.Object3D) => {
    for (const child of [...node.children]) {
      pruneEmptyGroups(child);
      if (
        child !== group &&
        child.children.length === 0 &&
        !(child as THREE.Mesh).isMesh &&
        !(child as THREE.Light).isLight &&
        !child.userData?.__skipStaticBatch
      ) {
        node.remove(child);
      }
    }
  };
  pruneEmptyGroups(group);

  return createdMeshes;
}

/**
 * Freezes `matrixAutoUpdate = false` on static scene-graph nodes after updating
 * their local transform matrix, skipping anything marked `userData.__dynamicMatrix = true`.
 */
export function freezeStaticMatrices(root: THREE.Object3D, skipSelf = true): void {
  root.traverse((obj) => {
    if (skipSelf && obj === root) return;
    if (obj.userData?.__dynamicMatrix) return;
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });
}

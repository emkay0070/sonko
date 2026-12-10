/**
 * Sonko — Offline Canonical Head Asset Conversion & Validation Utility
 *
 * Converts a Blender-exported canonical neutral head JSON/GLTF dump + facial vertex-group
 * mask export into a validated `CanonicalHeadBase` asset bundle matching the Canonical Head
 * Asset Specification (48-vert neck seam @ ny=0.834, pure quads, pelt UVs, FacialDNA masks).
 *
 * Usage (offline during asset authoring; zero runtime dependency):
 *   npx tsx scripts/buildCanonicalHead.ts [--check-runtime | <canonical_head.json>]
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  CANONICAL_NECK_SEAM_COUNT,
  CANONICAL_NECK_Y,
  getCanonicalHeadBase,
  getCanonicalNeckSeamPositions,
} from '../src/scene3d/head/canonicalHeadBase';
import { DnaMaskKey } from '../src/scene3d/head/headTypes';

export interface BlenderHeadExportJSON {
  positions: number[]; // flat xyz (N * 3) in Sonko H=1.0 Three.js space (+Y up, +Z front)
  uvs: number[]; // flat uv (N * 2)
  quads: number[][]; // 4-index quads [a,b,c,d]
  interiorQuads?: number[]; // quad indices belonging to MouthInterior
  neckSeamIndices: number[]; // 48 ordered indices starting at back -Z moving -X -> +Z -> +X
  vertexGroups?: Partial<Record<DnaMaskKey, number[]>>;
}

export interface ValidationReport {
  ok: boolean;
  vertexCount: number;
  renderVertexCount: number;
  triangleCount: number;
  neckSeamMaxPosError: number;
  nonZeroNeckMaskCount: number;
  errors: string[];
}

export function validateRuntimeCanonicalHeadBase(): ValidationReport {
  const base = getCanonicalHeadBase();
  const exactNeck = getCanonicalNeckSeamPositions(1.0);
  const errors: string[] = [];

  if (base.neckSeamBaseIndices.length !== CANONICAL_NECK_SEAM_COUNT) {
    errors.push(
      `Expected ${CANONICAL_NECK_SEAM_COUNT} neck seam vertices, got ${base.neckSeamBaseIndices.length}`
    );
  }

  let maxErr = 0;
  let nonLocked = 0;
  for (let s = 0; s < base.neckSeamBaseIndices.length; s++) {
    const vi = base.neckSeamBaseIndices[s];
    const dx = Math.abs(base.basePositions[vi * 3] - exactNeck[s * 3]);
    const dy = Math.abs(base.basePositions[vi * 3 + 1] - exactNeck[s * 3 + 1]);
    const dz = Math.abs(base.basePositions[vi * 3 + 2] - exactNeck[s * 3 + 2]);
    const dist = Math.hypot(dx, dy, dz);
    if (dist > maxErr) maxErr = dist;
    if (base.dnaMasks.neck_lock[vi] < 0.999) nonLocked++;
  }
  if (maxErr > 1e-5) {
    errors.push(`Neck seam coordinate deviation ${maxErr.toExponential(3)} exceeds 1e-5`);
  }
  if (nonLocked > 0) {
    errors.push(`${nonLocked} neck seam vertices lack neck_lock=1.0`);
  }

  const requiredLandmarks = [
    'upperLidMarginL',
    'upperLidMarginR',
    'lowerLidMarginL',
    'lowerLidMarginR',
    'browPathL',
    'browPathR',
    'noseTip',
    'mouthCornerL',
    'mouthCornerR',
  ] as const;
  for (const k of requiredLandmarks) {
    if (!base.landmarks[k] || base.landmarks[k].length === 0) {
      errors.push(`Missing landmark vertex set: ${k}`);
    }
  }

  return {
    ok: errors.length === 0,
    vertexCount: base.vertexCount,
    renderVertexCount: base.renderVertexCount,
    triangleCount: base.indices.length / 3,
    neckSeamMaxPosError: maxErr,
    nonZeroNeckMaskCount: nonLocked,
    errors,
  };
}

export function validateBlenderHeadJSON(data: BlenderHeadExportJSON): string[] {
  const errs: string[] = [];
  const vCount = Math.floor(data.positions.length / 3);
  if (data.positions.length !== vCount * 3) errs.push('positions length must be divisible by 3');
  if (data.uvs.length !== vCount * 2) errs.push('uvs length must equal vertexCount * 2');
  if (data.neckSeamIndices.length !== CANONICAL_NECK_SEAM_COUNT) {
    errs.push(`neckSeamIndices must contain exactly ${CANONICAL_NECK_SEAM_COUNT} vertices`);
  }
  for (let q = 0; q < data.quads.length; q++) {
    if (data.quads[q].length !== 4) {
      errs.push(`Face ${q} is not a quad (arity ${data.quads[q].length})`);
      break;
    }
  }
  const exactNeck = getCanonicalNeckSeamPositions(1.0);
  for (let s = 0; s < Math.min(CANONICAL_NECK_SEAM_COUNT, data.neckSeamIndices.length); s++) {
    const vi = data.neckSeamIndices[s];
    const dist = Math.hypot(
      data.positions[vi * 3] - exactNeck[s * 3],
      data.positions[vi * 3 + 1] - exactNeck[s * 3 + 1],
      data.positions[vi * 3 + 2] - exactNeck[s * 3 + 2]
    );
    if (dist > 5e-4 || Math.abs(data.positions[vi * 3 + 1] - CANONICAL_NECK_Y) > 5e-4) {
      errs.push(`Neck seam index slot ${s} (v=${vi}) deviates by ${dist.toFixed(5)} from body contract`);
      break;
    }
  }
  return errs;
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('buildCanonicalHead.ts')) {
  const arg = process.argv[2] ?? '--check-runtime';
  if (arg === '--check-runtime') {
    const rep = validateRuntimeCanonicalHeadBase();
    console.log(JSON.stringify(rep, null, 2));
    if (!rep.ok) process.exit(1);
  } else {
    const fullPath = path.resolve(process.cwd(), arg);
    const json = JSON.parse(fs.readFileSync(fullPath, 'utf8')) as BlenderHeadExportJSON;
    const errs = validateBlenderHeadJSON(json);
    if (errs.length > 0) {
      console.error('Blender canonical head validation failed:', errs);
      process.exit(1);
    }
    console.log(
      `Validated Blender canonical head export (${json.positions.length / 3} verts, ${json.quads.length} quads).`
    );
  }
}

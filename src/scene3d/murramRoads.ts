import * as THREE from 'three';
import { GROUND_FBM_GLSL, terrainFbm2D } from './environmentFoundation';
import { CompoundTextureLibrary } from './pbrTextures';
import { batchStaticGroupByMaterial, freezeStaticMatrices } from './staticBatching';

export interface MurramRoadPathSpec {
  id: string;
  label: string;
  halfWidth: number;
  points: Array<[number, number]>;
}

export interface NeighborhoodCompoundSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  rotY: number;
  cleanRadius: number;
  yardRadius: number;
  benchY: number;
  wallColor: string;
  roofColor: string;
  warmLit: boolean;
}

export const MAIN_COMPOUND_CLEAN_BOX = {
  minX: -10.55,
  maxX: 7.72,
  minZ: -8.68,
  maxZ: 9.75,
};

export const MAIN_COMPOUND_GATE_CORRIDOR = {
  minX: 7.3,
  maxX: 10.6,
  minZ: 2.1,
  maxZ: 5.6,
};

export const MAIN_COMPOUND_CLEAN_RADIUS = 10.2;
export const MAIN_COMPOUND_TREE_MIN_RADIUS = 19.5;

export const NEIGHBORHOOD_COMPOUNDS: NeighborhoodCompoundSpec[] = [
  {
    id: 'east_homestead',
    name: "Ssalongo's Homestead",
    x: 38.5,
    z: 10.5,
    rotY: -2.28,
    cleanRadius: 8.6,
    yardRadius: 5.8,
    benchY: 1.55,
    wallColor: '#e8d8c3',
    roofColor: '#8f3b28',
    warmLit: true,
  },
  {
    id: 'northeast_ridge',
    name: "Nakato's Ridge Home",
    x: 47.0,
    z: -26.5,
    rotY: -1.12,
    cleanRadius: 8.4,
    yardRadius: 5.6,
    benchY: 2.35,
    wallColor: '#dfd0bc',
    roofColor: '#6f777a',
    warmLit: true,
  },
  {
    id: 'south_valley',
    name: "Kiggundu's Compound",
    x: -14.0,
    z: 48.0,
    rotY: 2.82,
    cleanRadius: 8.8,
    yardRadius: 6.0,
    benchY: 2.05,
    wallColor: '#e5d5bf',
    roofColor: '#7c3222',
    warmLit: true,
  },
  {
    id: 'west_hillside',
    name: "Musoke's Hilltop",
    x: -46.5,
    z: 16.0,
    rotY: 1.38,
    cleanRadius: 8.4,
    yardRadius: 5.7,
    benchY: 2.65,
    wallColor: '#d8c5ae',
    roofColor: '#8f3b28',
    warmLit: false,
  },
  {
    id: 'north_ridge',
    name: "Namono's Terrace",
    x: -18.0,
    z: -46.5,
    rotY: 0.34,
    cleanRadius: 8.4,
    yardRadius: 5.6,
    benchY: 2.45,
    wallColor: '#e8d8c3',
    roofColor: '#6f777a',
    warmLit: true,
  },
];

export const MURRAM_ROAD_PATHS: MurramRoadPathSpec[] = [
  {
    id: 'village_spine',
    label: 'Village Murram Spine',
    halfWidth: 1.72,
    points: [
      [6.8, 3.85],
      [11.5, 4.1],
      [18.5, 5.2],
      [26.5, 7.6],
      [34.2, 9.8],
      [42.2, 6.2],
      [47.0, -5.0],
      [45.0, -21.0],
      [35.0, -37.0],
      [15.0, -48.0],
      [-16.0, -41.5],
      [-36.0, -31.0],
    ],
  },
  {
    id: 'south_loop',
    label: 'South Homestead Loop',
    halfWidth: 1.62,
    points: [
      [22.5, 6.4],
      [24.0, 18.0],
      [17.5, 32.5],
      [3.0, 43.0],
      [-12.5, 43.5],
      [-28.0, 38.5],
      [-40.0, 27.5],
      [-42.5, 16.0],
      [-41.5, -6.0],
      [-36.0, -24.0],
      [-36.0, -31.0],
    ],
  },
  {
    id: 'east_ridge_spur',
    label: 'East Hills Track',
    halfWidth: 1.42,
    points: [
      [42.2, 6.2],
      [56.0, 9.5],
      [74.0, 14.0],
      [94.0, 18.5],
      [116.0, 23.0],
      [136.0, 27.5],
    ],
  },
  {
    id: 'west_ridge_spur',
    label: 'West Hills Track',
    halfWidth: 1.42,
    points: [
      [-42.5, 16.0],
      [-58.0, 18.0],
      [-76.0, 22.0],
      [-94.0, 26.0],
      [-116.0, 31.0],
      [-136.0, 36.0],
    ],
  },
  {
    id: 'south_hills_spur',
    label: 'South Valley Track',
    halfWidth: 1.42,
    points: [
      [-12.5, 43.5],
      [-12.0, 62.0],
      [-8.0, 84.0],
      [-2.5, 108.0],
      [4.0, 134.0],
    ],
  },
  {
    id: 'north_ridge_spur',
    label: 'North Ridge Track',
    halfWidth: 1.32,
    points: [
      [15.0, -48.0],
      [16.5, -68.0],
      [19.0, -92.0],
      [22.5, -124.0],
    ],
  },
  // Connecting village footpaths into every neighboring homestead yard
  {
    id: 'footpath_east_homestead',
    label: 'Path to Ssalongo Yard',
    halfWidth: 0.72,
    points: [
      [29.8, 8.6],
      [33.2, 7.6],
      [35.4, 7.9],
    ],
  },
  {
    id: 'footpath_northeast_ridge',
    label: 'Path to Nakato Yard',
    halfWidth: 0.72,
    points: [
      [45.0, -21.0],
      [44.4, -23.1],
      [44.6, -25.1],
    ],
  },
  {
    id: 'footpath_south_valley',
    label: 'Path to Kiggundu Yard',
    halfWidth: 0.72,
    points: [
      [-12.5, 43.5],
      [-12.7, 44.4],
      [-13.0, 45.4],
    ],
  },
  {
    id: 'footpath_west_hillside',
    label: 'Path to Musoke Yard',
    halfWidth: 0.72,
    points: [
      [-42.5, 16.0],
      [-41.8, 16.8],
      [-41.2, 17.0],
    ],
  },
  {
    id: 'footpath_north_ridge',
    label: 'Path to Namono Yard',
    halfWidth: 0.72,
    points: [
      [-16.0, -41.5],
      [-16.1, -41.6],
      [-16.2, -41.4],
    ],
  },
];

// Pre-sampled dense polyline segments for O(1)-fast exact distance checks & spline grading
interface DensePath {
  halfWidth: number;
  samples: Array<[number, number]>;
}

const DENSE_ROADS: DensePath[] = MURRAM_ROAD_PATHS.map((road) => {
  const curve = new THREE.CatmullRomCurve3(
    road.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
    0.45
  );
  const segs = Math.max(24, road.points.length * 8);
  const pts = curve.getPoints(segs);
  return {
    halfWidth: road.halfWidth,
    samples: pts.map((p) => [p.x, p.z]),
  };
});

function distToSegSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

/**
 * Returns shortest edge clearance (negative inside road surface) and nearest halfWidth.
 */
export function distanceToMurramRoad(x: number, z: number): {
  dist: number;
  halfWidth: number;
  edgeDist: number;
} {
  let bestDist = 9999;
  let bestHalfW = 1.6;
  let bestEdge = 9999;

  for (const road of DENSE_ROADS) {
    let minSq = 999999;
    const pts = road.samples;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dSq = distToSegSq(x, z, ax, az, bx, bz);
      if (dSq < minSq) minSq = dSq;
    }
    const d = Math.sqrt(minSq);
    const edge = d - road.halfWidth;
    if (edge < bestEdge) {
      bestEdge = edge;
      bestDist = d;
      bestHalfW = road.halfWidth;
    }
  }
  return { dist: bestDist, halfWidth: bestHalfW, edgeDist: bestEdge };
}

export function isOnMurramRoad(x: number, z: number, extraPad = 0): boolean {
  return distanceToMurramRoad(x, z).edgeDist < extraPad;
}

/**
 * True if (x, z) lies inside the clean swept compound/perimeter of the main home or any neighbor homestead.
 */
export function isInsideAnyCleanCompound(x: number, z: number, extraPad = 0): boolean {
  if (
    x >= MAIN_COMPOUND_CLEAN_BOX.minX - extraPad &&
    x <= MAIN_COMPOUND_CLEAN_BOX.maxX + extraPad &&
    z >= MAIN_COMPOUND_CLEAN_BOX.minZ - extraPad &&
    z <= MAIN_COMPOUND_CLEAN_BOX.maxZ + extraPad
  ) {
    return true;
  }
  if (
    x >= MAIN_COMPOUND_GATE_CORRIDOR.minX - extraPad * 0.5 &&
    x <= MAIN_COMPOUND_GATE_CORRIDOR.maxX + extraPad * 0.5 &&
    z >= MAIN_COMPOUND_GATE_CORRIDOR.minZ - extraPad * 0.5 &&
    z <= MAIN_COMPOUND_GATE_CORRIDOR.maxZ + extraPad * 0.5
  ) {
    return true;
  }
  if (extraPad > 1.2) {
    const rMain = MAIN_COMPOUND_CLEAN_RADIUS + extraPad;
    if (x * x + z * z < rMain * rMain) {
      return true;
    }
  }
  for (const h of NEIGHBORHOOD_COMPOUNDS) {
    const dx = x - h.x;
    const dz = z - h.z;
    const rr = h.cleanRadius + extraPad;
    if (dx * dx + dz * dz < rr * rr) {
      return true;
    }
  }
  return false;
}

/**
 * Computes neighborhood yard blend (weight 0..1 and target bench height) for flat homestead pads
 * seamlessly conforming to the surrounding hillside elevation (avoiding artificial pits or mesas).
 */
export function getNeighborhoodBenchGrade(
  x: number,
  z: number,
  rawHillSampler?: (hx: number, hz: number) => number
): {
  weight: number;
  benchY: number;
  yardWeight: number;
} {
  let maxW = 0;
  let maxYardW = 0;
  let targetY = 0;
  for (const h of NEIGHBORHOOD_COMPOUNDS) {
    const d = Math.hypot(x - h.x, z - h.z);
    const outerGradeR = h.cleanRadius + 9.0;
    if (d < outerGradeR) {
      const innerR = h.yardRadius * 0.9;
      const w =
        d <= innerR
          ? 1
          : Math.max(0, 1 - THREE.MathUtils.smoothstep(d, innerR, outerGradeR));
      if (w > maxW) {
        maxW = w;
        targetY = rawHillSampler ? rawHillSampler(h.x, h.z) : h.benchY;
      }
      const noiseEdge = (terrainFbm2D(x * 0.24 + 4.7, z * 0.24 - 2.9, 2, 319) - 0.5) * 2.0;
      const edgeR = h.yardRadius * 0.88 + noiseEdge;
      const yw =
        d <= edgeR * 0.58
          ? 1
          : Math.max(0, 1 - THREE.MathUtils.smoothstep(d, edgeR * 0.58, edgeR + 2.2));
      if (yw > maxYardW) {
        maxYardW = yw;
      }
    }
  }
  return { weight: maxW, benchY: targetY, yardWeight: maxYardW };
}

export interface MurramRoadRig {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Builds crisp textured red-laterite murram road ribbons and swept neighbor homestead pads
 * conforming cleanly to groundHeightAt(x, z) across the open-world hillsides.
 */
export function buildMurramRoadSystem(
  tex: CompoundTextureLibrary,
  heightAt: (x: number, z: number) => number
): MurramRoadRig {
  const group = new THREE.Group();
  group.name = 'KampalaMurramRoadNetwork';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const roadAlbedo = tex.murramAlbedo.clone();
  roadAlbedo.repeat.set(1.2, 1.2);
  roadAlbedo.needsUpdate = true;

  const roadNormal = tex.murramNormal.clone();
  roadNormal.repeat.set(1.2, 1.2);
  roadNormal.needsUpdate = true;

  const roadRough = tex.murramRoughness.clone();
  roadRough.repeat.set(1.2, 1.2);
  roadRough.needsUpdate = true;

  const roadMat = new THREE.MeshStandardMaterial({
    map: roadAlbedo,
    normalMap: roadNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: roadRough,
    roughness: 0.94,
    metalness: 0.02,
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -1.5,
    polygonOffsetUnits: -2,
  });
  roadMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec3 vRoadWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vRoadWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );
    shader.fragmentShader =
      `varying vec3 vRoadWorldPos;\n` +
      GROUND_FBM_GLSL +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float rFbm = sFbm3(vRoadWorldPos.xz * 0.18 + vec2(1.4, -2.9));
        float rDet = sNoise2D(vRoadWorldPos.xz * 0.65 - vec2(3.1, 1.7));
        vec3 dryTrack = vec3(1.06, 1.03, 0.96);
        vec3 dampRut = vec3(0.86, 0.80, 0.76);
        diffuseColor.rgb *= mix(dryTrack, dampRut, smoothstep(0.3, 0.75, rFbm * 0.65 + rDet * 0.35) * 0.52);
        `
      );
  };
  roadMat.customProgramCacheKey = () => 'sonko-murram-road-fbm-v1';
  mats.push(roadMat);

  const cRoadCenter = new THREE.Color('#c57d5a'); // Compacted warm laterite crown
  const cRoadRut = new THREE.Color('#a45b3e'); // Worn darker wheel/foot tracks
  const cRoadShoulder = new THREE.Color('#7f6043'); // Soft grass-edge dusty soil transition
  const cTmp = new THREE.Color();

  // 1. Build continuous terrain-conforming road ribbons (5 cross-section verts for crowned wheel ruts!)
  for (const road of MURRAM_ROAD_PATHS) {
    const curve = new THREE.CatmullRomCurve3(
      road.points.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'centripetal',
      0.45
    );
    const totalLen = curve.getLength();
    const steps = Math.max(36, Math.round(totalLen * 1.45));
    const crossOffsets = [-1.22, -0.58, 0.0, 0.58, 1.22];
    const colsPerRow = crossOffsets.length;

    const positions = new Float32Array((steps + 1) * colsPerRow * 3);
    const uvs = new Float32Array((steps + 1) * colsPerRow * 2);
    const colors = new Float32Array((steps + 1) * colsPerRow * 3);
    const indices: number[] = [];

    const p = new THREE.Vector3();
    const tan = new THREE.Vector3();
    const side = new THREE.Vector3();

    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      curve.getPointAt(u, p);
      curve.getTangentAt(u, tan);
      tan.y = 0;
      if (tan.lengthSq() < 1e-6) tan.set(1, 0, 0);
      tan.normalize();
      side.set(-tan.z, 0, tan.x);

      const distAlong = u * totalLen;
      // Fade start slightly past main compound gate threshold so inner compound stays seamless
      const gateFade = road.id === 'village_spine' && distAlong < 1.2 ? distAlong / 1.2 : 1.0;

      for (let c = 0; c < colsPerRow; c++) {
        const frac = crossOffsets[c];
        const wx = p.x + side.x * road.halfWidth * frac;
        const wz = p.z + side.z * road.halfWidth * frac;
        const gy = heightAt(wx, wz);

        // Outer shoulder tucks smoothly below turf plane (-0.032m) so edges dissolve without hard ribbons
        const edgeSink = Math.abs(frac) > 1.0 ? -0.032 : frac === 0 ? 0.024 : 0.014;
        const wy = gy + edgeSink * gateFade;

        const vIdx = i * colsPerRow + c;
        positions[vIdx * 3] = wx;
        positions[vIdx * 3 + 1] = wy;
        positions[vIdx * 3 + 2] = wz;

        uvs[vIdx * 2] = (frac + 1.22) * 0.62;
        uvs[vIdx * 2 + 1] = distAlong * 0.42;

        if (Math.abs(frac) > 1.0) {
          cTmp.copy(cRoadShoulder);
        } else if (Math.abs(Math.abs(frac) - 0.58) < 0.05) {
          cTmp.copy(cRoadRut);
        } else {
          cTmp.copy(cRoadCenter);
        }
        colors[vIdx * 3] = cTmp.r;
        colors[vIdx * 3 + 1] = cTmp.g;
        colors[vIdx * 3 + 2] = cTmp.b;
      }
    }

    for (let i = 0; i < steps; i++) {
      const r0 = i * colsPerRow;
      const r1 = (i + 1) * colsPerRow;
      for (let c = 0; c < colsPerRow - 1; c++) {
        indices.push(r0 + c, r1 + c, r0 + c + 1);
        indices.push(r0 + c + 1, r1 + c, r1 + c + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geos.push(geo);

    const mesh = new THREE.Mesh(geo, roadMat);
    mesh.name = `MurramRoad_${road.id}`;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    group.add(mesh);
  }

  const mergedGeoSet = new Set<THREE.BufferGeometry>();
  batchStaticGroupByMaterial(group, {
    trackedGeos: mergedGeoSet,
    namePrefix: 'MurramRoads',
  });
  for (const mg of mergedGeoSet) geos.push(mg);
  freezeStaticMatrices(group, true);

  // Note: Neighboring homestead clean murram yards are now blended organically directly inside
  // the terrain & perimeter skirt splatting shaders (zero separate red circle overlays).

  return {
    group,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      roadAlbedo.dispose();
      roadNormal.dispose();
      roadRough.dispose();
    },
  };
}

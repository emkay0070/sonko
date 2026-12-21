import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildStratifiedRockGeometry } from './environmentFoundation';
import { markAsSharedResource } from './modelLoader';
import { groundHeightAt, groundNormalAt } from './terrain';
import { applyNaturalWindShader, SHARED_TREE_WIND_UNIFORMS } from './treeWind';

export interface BiomeTreePart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  isFoliage: boolean;
}

export type BiomeTreePrototype = BiomeTreePart[];

export interface BiomeTreeLodSet {
  lod0: BiomeTreePrototype[];
  lod1: BiomeTreePrototype[];
  lod2: BiomeTreePrototype[];
}

export type GrassVariantWeights =
  | [number, number, number]
  | [number, number, number, number]
  | [number, number, number, number, number, number, number];

export interface GrassZoneCircle {
  cx: number;
  cz: number;
  innerRadius?: number;
  outerRadius: number;
  count: number;
  /** [shortLawn, meadow, woodland, tallSavanna] (or legacy 3-tuple [short, meadow, tall]) */
  variantWeights: GrassVariantWeights;
  minScale?: number;
  maxScale?: number;
  drynessBias?: number;
}

export interface GrassZoneBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  count: number;
  variantWeights: GrassVariantWeights;
  minScale?: number;
  maxScale?: number;
  drynessBias?: number;
  noFeather?: boolean;
}

export interface GrassExclusionCircle {
  cx: number;
  cz: number;
  radius: number;
}

export interface GrassExclusionBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface GrassPathPolyline {
  points: Array<[number, number]>;
  halfWidth: number;
}

export interface GrassFieldConfig {
  seed?: number;
  isSoftwareGl?: boolean;
  receiveShadow?: boolean;
  heightAt?: (x: number, z: number) => number;
  normalAt?: (x: number, z: number, out: THREE.Vector3) => THREE.Vector3;
  fadeStartM?: number;
  fadeEndM?: number;
  softwareDensityScale?: number;
  circles?: GrassZoneCircle[];
  boxes?: GrassZoneBox[];
  excludeCircles?: GrassExclusionCircle[];
  excludeBoxes?: GrassExclusionBox[];
  excludePaths?: GrassPathPolyline[];
  tallGrassExcludeBoxes?: GrassExclusionBox[];
  minTallGrassRadius?: number;
  customExclude?: (x: number, z: number) => boolean;
}

export interface GrassFieldRig {
  group: THREE.Group;
  totalClumps: number;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function distToSegmentSq(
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

// ============================================================================
// 1. REAL 3D MULTI-BLADE GRASS CLUMP GEOMETRY & INSTANCED MEADOW BUILDER
// ============================================================================

/**
 * Builds a single arched 3D V-folded tapered grass blade strip with baked
 * root-to-tip AO + sunlit chlorophyll gradient vertex colors and UV.y = height fraction.
 */
function buildSingleGrassBlade(
  height: number,
  baseWidth: number,
  bend: number,
  yaw: number,
  offsetX: number,
  offsetZ: number,
  tiltOut: number,
  segments: number,
  cRoot: THREE.Color,
  cMid: THREE.Color,
  cTip: THREE.Color,
  withSeedPlume = false,
  colsPerRow = 3
): THREE.BufferGeometry {
  const rows = segments + 1;
  const vertCount = rows * colsPerRow;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const tmpCol = new THREE.Color();

  for (let r = 0; r < rows; r++) {
    const t = r / segments;
    // Smooth painterly botanical leaf profile with soft rounded tip (zero needle-sharp polygon spikes)
    const widthFactor = withSeedPlume
      ? t > 0.72
        ? (1 - (t - 0.72) / 0.28) * 1.32 + 0.18
        : Math.max(0.28, 1 - t * 0.62)
      : Math.max(0.22, (1 - t * 0.38) * (1 - 0.74 * Math.pow(t, 2.55)));
    const halfW = baseWidth * 0.5 * widthFactor;

    // Gentle gravity-weighted arch
    const forwardArch = Math.pow(t, 1.85) * bend + t * tiltOut;
    const y = height * t * (1 - 0.18 * Math.pow(t, 2.05) * Math.min(1.6, bend / Math.max(0.14, height)));
    const creaseDepth = halfW * 0.28;

    if (t < 0.45) {
      tmpCol.copy(cRoot).lerp(cMid, t / 0.45);
    } else {
      tmpCol.copy(cMid).lerp(cTip, (t - 0.45) / 0.55);
    }

    for (let c = 0; c < colsPerRow; c++) {
      const side = colsPerRow === 2 ? (c === 0 ? -1 : 1) : c - 1;
      const lx = side * halfW;
      const lz = forwardArch + (colsPerRow === 3 ? (c === 1 ? -creaseDepth : creaseDepth * 0.45) : 0);

      const wx = offsetX + lx * cosY + lz * sinY;
      const wz = offsetZ - lx * sinY + lz * cosY;

      const vIdx = r * colsPerRow + c;
      positions[vIdx * 3] = wx;
      positions[vIdx * 3 + 1] = y;
      positions[vIdx * 3 + 2] = wz;

      uvs[vIdx * 2] = (side + 1) * 0.5;
      uvs[vIdx * 2 + 1] = t;

      // Gentle soft crease gradient
      const creaseMul = colsPerRow === 3 ? (c === 1 ? 1.04 : 0.96) : 1.0;
      colors[vIdx * 3] = Math.min(1, tmpCol.r * creaseMul);
      colors[vIdx * 3 + 1] = Math.min(1, tmpCol.g * creaseMul);
      colors[vIdx * 3 + 2] = Math.min(1, tmpCol.b * creaseMul);
    }
  }

  for (let r = 0; r < segments; r++) {
    const row0 = r * colsPerRow;
    const row1 = (r + 1) * colsPerRow;
    if (colsPerRow === 2) {
      indices.push(row0, row0 + 1, row1);
      indices.push(row0 + 1, row1 + 1, row1);
    } else {
      // Left half-strip
      indices.push(row0, row0 + 1, row1);
      indices.push(row0 + 1, row1 + 1, row1);
      // Right half-strip
      indices.push(row0 + 1, row0 + 2, row1 + 1);
      indices.push(row0 + 2, row1 + 2, row1 + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

type GrassVariantKey =
  | 'microCreep'
  | 'shortLawn'
  | 'meadow'
  | 'woodland'
  | 'tallSavanna'
  | 'elephantGrass'
  | 'broadleafWeed';

function buildGrassClumpGeometry(variant: GrassVariantKey, isFarLod = false): THREE.BufferGeometry {
  const seedMap: Record<GrassVariantKey, number> = {
    microCreep: 911,
    shortLawn: 1103,
    meadow: 2417,
    woodland: 3191,
    tallSavanna: 3881,
    elephantGrass: 4423,
    broadleafWeed: 5189,
  };
  const rng = mulberry32(seedMap[variant]);
  const blades: THREE.BufferGeometry[] = [];

  const cRoot = new THREE.Color(
    variant === 'microCreep'
      ? '#214015'
      : variant === 'woodland'
        ? '#1f3814'
        : variant === 'shortLawn'
          ? '#264817'
          : '#253c16'
  );
  const cMid = new THREE.Color(
    variant === 'microCreep'
      ? '#4b7e28'
      : variant === 'shortLawn'
        ? '#55872b'
        : variant === 'woodland'
          ? '#467225'
          : variant === 'broadleafWeed'
            ? '#5c822f'
            : '#5c862e'
  );
  const cTip = new THREE.Color(
    variant === 'microCreep'
      ? '#7cae3e'
      : variant === 'shortLawn'
        ? '#8bb63f'
        : variant === 'woodland'
          ? '#729b38'
          : variant === 'tallSavanna'
            ? '#abc056'
            : variant === 'elephantGrass'
              ? '#95ba49'
              : variant === 'broadleafWeed'
                ? '#8bb244'
                : '#90b646'
  );
  const cPlumeTip = new THREE.Color('#cbb66a');

  const bladeCount = isFarLod
    ? 4
    : variant === 'microCreep'
      ? 6
      : variant === 'shortLawn'
        ? 7
        : 6;
  const colsPerRow = isFarLod ? 2 : 3;
  const bladeSegments = isFarLod ? 1 : 2;

  for (let i = 0; i < bladeCount; i++) {
    const yaw = (i / bladeCount) * Math.PI * 2 + (rng() - 0.5) * 0.45;
    const ringR =
      (variant === 'microCreep'
        ? 0.012 + rng() * 0.048
        : variant === 'shortLawn'
          ? 0.016 + rng() * 0.068
          : variant === 'meadow'
            ? 0.018 + rng() * 0.082
            : variant === 'woodland'
              ? 0.02 + rng() * 0.088
              : variant === 'elephantGrass'
                ? 0.028 + rng() * 0.072
                : variant === 'broadleafWeed'
                  ? 0.022 + rng() * 0.062
                  : 0.02 + rng() * 0.095) * (isFarLod ? 1.35 : 1.0);
    const ox = Math.cos(yaw) * ringR;
    const oz = Math.sin(yaw) * ringR;

    const height =
      variant === 'microCreep'
        ? 0.055 + rng() * 0.042
        : variant === 'shortLawn'
          ? 0.095 + rng() * 0.072
          : variant === 'meadow'
            ? 0.155 + rng() * 0.115
            : variant === 'woodland'
              ? 0.21 + rng() * 0.15
              : variant === 'elephantGrass'
                ? 0.82 + rng() * 0.44
                : variant === 'broadleafWeed'
                  ? 0.075 + rng() * 0.08
                  : 0.38 + rng() * 0.28;
    const width =
      (variant === 'microCreep'
        ? 0.02 + rng() * 0.008
        : variant === 'shortLawn'
          ? 0.024 + rng() * 0.01
          : variant === 'meadow'
            ? 0.026 + rng() * 0.011
            : variant === 'woodland'
              ? 0.028 + rng() * 0.012
              : variant === 'elephantGrass'
                ? 0.036 + rng() * 0.014
                : variant === 'broadleafWeed'
                  ? 0.038 + rng() * 0.016
                  : 0.028 + rng() * 0.012) * (isFarLod ? 1.55 : 1.24);
    const bend =
      variant === 'microCreep'
        ? height * (0.45 + rng() * 0.35)
        : variant === 'shortLawn'
          ? height * (0.55 + rng() * 0.35)
          : height * (0.42 + rng() * 0.32);
    const tiltOut = ringR * 0.75 + rng() * 0.05;

    blades.push(
      buildSingleGrassBlade(
        height,
        width,
        bend,
        yaw + (rng() - 0.5) * 0.32,
        ox,
        oz,
        tiltOut,
        bladeSegments,
        cRoot,
        cMid,
        cTip,
        false,
        colsPerRow
      )
    );
  }

  if (variant === 'tallSavanna') {
    const plumeCount = isFarLod ? 1 : 2;
    for (let p = 0; p < plumeCount; p++) {
      const pyaw = rng() * Math.PI * 2;
      blades.push(
        buildSingleGrassBlade(
          0.62 + rng() * 0.28,
          isFarLod ? 0.022 : 0.018,
          0.22 + rng() * 0.12,
          pyaw,
          Math.cos(pyaw) * 0.025,
          Math.sin(pyaw) * 0.025,
          0.032,
          isFarLod ? 1 : 3,
          cRoot,
          cMid,
          cPlumeTip,
          true,
          colsPerRow
        )
      );
    }
  }

  const merged = mergeGeometries(blades, false);
  for (const b of blades) b.dispose();

  // Sculpt soft hemispherical clump normals so every grass tuft shades like one velvety mound
  const mPos = merged.attributes.position as THREE.BufferAttribute;
  const mNrm = merged.attributes.normal as THREE.BufferAttribute;
  const domeNrm = new THREE.Vector3();
  for (let vi = 0; vi < mPos.count; vi++) {
    const px = mPos.getX(vi);
    const py = mPos.getY(vi);
    const pz = mPos.getZ(vi);
    domeNrm.set(px * 2.2, 0.92 + py * 1.8, pz * 2.2).normalize();
    mNrm.setXYZ(vi, domeNrm.x, domeNrm.y, domeNrm.z);
  }

  merged.computeBoundingSphere();
  return merged;
}

function createGrassFieldMaterial(
  fadeStartM: number,
  fadeEndM: number
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.80,
    metalness: 0.01,
    envMapIntensity: 0.18,
    side: THREE.DoubleSide,
  });

  applyNaturalWindShader(mat, {
    swayScaleM: 0.095,
    flutterScaleM: 0.026,
    heightMode: 'uv',
    bendExponent: 1.7,
  });

  const prevWindCompile = mat.onBeforeCompile;
  const prevWindKey = mat.customProgramCacheKey;

  mat.onBeforeCompile = (shader, renderer) => {
    prevWindCompile?.call(mat, shader, renderer);
    shader.uniforms.uGrassFadeStart = { value: fadeStartM };
    shader.uniforms.uGrassFadeEnd = { value: Math.max(fadeStartM + 2.0, fadeEndM) };

    shader.vertexShader =
      `varying float vGrassBladeH;\nvarying vec2 vGrassWorldXZ;\nuniform float uGrassFadeStart;\nuniform float uGrassFadeEnd;\n` +
      shader.vertexShader
        .replace(
          '#include <uv_vertex>',
          `
          #include <uv_vertex>
          vGrassBladeH = clamp(uv.y, 0.0, 1.0);
          `
        )
        .replace(
          '#include <project_vertex>',
          `
          vec3 _gRootWorld = modelMatrix[3].xyz;
          #ifdef USE_INSTANCING
            _gRootWorld = (modelMatrix * instanceMatrix)[3].xyz;
          #endif
          float _gDist = distance(cameraPosition, _gRootWorld);
          float _gFade = 1.0 - smoothstep(uGrassFadeStart, uGrassFadeEnd, _gDist);
          transformed *= _gFade;
          vGrassWorldXZ = _gRootWorld.xz;
          #include <project_vertex>
          if (_gFade <= 0.002) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          }
          `
        );

    shader.fragmentShader =
      `varying float vGrassBladeH;\nvarying vec2 vGrassWorldXZ;\n` +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          #ifdef DOUBLE_SIDED
            normal *= faceDirection;
          #endif
          `
        )
        .replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          float _gMacro = sin(vGrassWorldXZ.x * 0.14 + cos(vGrassWorldXZ.y * 0.11)) * 0.5 + 0.5;
          float _gMacro2 = cos(vGrassWorldXZ.y * 0.23 - sin(vGrassWorldXZ.x * 0.19)) * 0.5 + 0.5;
          diffuseColor.rgb *= mix(vec3(0.88, 0.92, 0.82), vec3(1.14, 1.10, 0.92), _gMacro * 0.6 + _gMacro2 * 0.4);
          float rootSoilBlend = 1.0 - smoothstep(0.0, 0.22, vGrassBladeH);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.31, 0.11), rootSoilBlend * 0.42);
          `
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          float tipTranslucency = smoothstep(0.25, 1.0, vGrassBladeH);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.14, 0.16, 0.05) * tipTranslucency;
          `
        );
  };
  mat.customProgramCacheKey = () => {
    const base = prevWindKey ? prevWindKey.call(mat) : '';
    return `${base}|sonko-3d-grass-field-v4-${Math.round(fadeStartM)}-${Math.round(fadeEndM)}`;
  };
  return mat;
}

/**
 * Builds a multi-instance 3D grass field using actual V-folded tapered 3D grass blade clumps
 * aligned to terrain normals & heights, excluding paths/courtyard footprints.
 */
export function buildGrassCoverField(config: GrassFieldConfig): GrassFieldRig {
  const group = new THREE.Group();
  group.name = 'ProceduralGrassCoverField';

  const densityScale = config.isSoftwareGl ? (config.softwareDensityScale ?? 0.34) : 1.0;
  const rng = mulberry32(config.seed ?? 7391);
  const receiveShadow = config.receiveShadow ?? true;
  const fadeStartM = config.isSoftwareGl
    ? Math.min(config.fadeStartM ?? 28, 28)
    : (config.fadeStartM ?? 38);
  const fadeEndM = config.isSoftwareGl
    ? Math.min(config.fadeEndM ?? 44, 44)
    : (config.fadeEndM ?? 60);
  const sampleHeight = config.heightAt ?? groundHeightAt;
  const sampleNormal =
    config.normalAt ??
    ((x: number, z: number, out: THREE.Vector3) => {
      if (config.heightAt) {
        const eps = 0.1;
        const hL = config.heightAt(x - eps, z);
        const hR = config.heightAt(x + eps, z);
        const hD = config.heightAt(x, z - eps);
        const hU = config.heightAt(x, z + eps);
        return out.set(hL - hR, 2 * eps, hD - hU).normalize();
      }
      return groundNormalAt(x, z, out);
    });

  const clumpGeosLod0: Record<GrassVariantKey, THREE.BufferGeometry> = {
    microCreep: buildGrassClumpGeometry('microCreep', false),
    shortLawn: buildGrassClumpGeometry('shortLawn', false),
    meadow: buildGrassClumpGeometry('meadow', false),
    woodland: buildGrassClumpGeometry('woodland', false),
    tallSavanna: buildGrassClumpGeometry('tallSavanna', false),
    elephantGrass: buildGrassClumpGeometry('elephantGrass', false),
    broadleafWeed: buildGrassClumpGeometry('broadleafWeed', false),
  };
  const clumpGeosLod1: Record<GrassVariantKey, THREE.BufferGeometry> = {
    microCreep: buildGrassClumpGeometry('microCreep', true),
    shortLawn: buildGrassClumpGeometry('shortLawn', true),
    meadow: buildGrassClumpGeometry('meadow', true),
    woodland: buildGrassClumpGeometry('woodland', true),
    tallSavanna: buildGrassClumpGeometry('tallSavanna', true),
    elephantGrass: buildGrassClumpGeometry('elephantGrass', true),
    broadleafWeed: buildGrassClumpGeometry('broadleafWeed', true),
  };
  const grassMat = createGrassFieldMaterial(fadeStartM, fadeEndM);

  const isExcluded = (x: number, z: number): boolean => {
    if (config.customExclude?.(x, z)) return true;
    if (config.excludeCircles) {
      for (const ec of config.excludeCircles) {
        const dx = x - ec.cx;
        const dz = z - ec.cz;
        if (dx * dx + dz * dz < ec.radius * ec.radius) return true;
      }
    }
    if (config.excludeBoxes) {
      for (const eb of config.excludeBoxes) {
        if (x >= eb.minX && x <= eb.maxX && z >= eb.minZ && z <= eb.maxZ) return true;
      }
    }
    if (config.excludePaths) {
      for (const path of config.excludePaths) {
        const hwSq = path.halfWidth * path.halfWidth;
        for (let i = 0; i < path.points.length - 1; i++) {
          const [ax, az] = path.points[i];
          const [bx, bz] = path.points[i + 1];
          if (distToSegmentSq(x, z, ax, az, bx, bz) < hwSq) return true;
        }
      }
    }
    return false;
  };

  const minTallRSq =
    typeof config.minTallGrassRadius === 'number'
      ? config.minTallGrassRadius * config.minTallGrassRadius
      : 0;

  const isTallDisallowed = (x: number, z: number): boolean => {
    if (minTallRSq > 0 && x * x + z * z < minTallRSq) return true;
    if (config.tallGrassExcludeBoxes) {
      for (const tb of config.tallGrassExcludeBoxes) {
        if (x >= tb.minX && x <= tb.maxX && z >= tb.minZ && z <= tb.maxZ) return true;
      }
    }
    return false;
  };

  interface GrassInstanceData {
    x: number;
    z: number;
    scaleX: number;
    scaleY: number;
    rotY: number;
    dryness: number;
  }

  const buckets: Record<GrassVariantKey, GrassInstanceData[]> = {
    microCreep: [],
    shortLawn: [],
    meadow: [],
    woodland: [],
    tallSavanna: [],
    elephantGrass: [],
    broadleafWeed: [],
  };

  const pushSample = (
    x: number,
    z: number,
    weights: GrassVariantWeights,
    minScale: number,
    maxScale: number,
    drynessBias: number
  ) => {
    if (isExcluded(x, z)) return;
    const vList: GrassVariantKey[] = [
      'microCreep',
      'shortLawn',
      'meadow',
      'woodland',
      'tallSavanna',
      'elephantGrass',
      'broadleafWeed',
    ];
    let sumW = 0;
    const resolvedWeights = vList.map((_, idx) => {
      let w = 0;
      if (idx < weights.length) {
        w = weights[idx] as number;
      } else if (weights.length === 3) {
        w = ([weights[0], weights[1], weights[2], 0, 0, 0, 0] as number[])[idx];
      } else if (weights.length === 4) {
        w = ([0, weights[0], weights[1], weights[2], weights[3], 0, 0] as number[])[idx];
      }
      sumW += w;
      return sumW;
    });
    const roll = rng() * Math.max(0.0001, sumW);
    let kind: GrassVariantKey = 'meadow';
    for (let i = 0; i < vList.length; i++) {
      if (roll < resolvedWeights[i]) {
        kind = vList[i];
        break;
      }
    }

    if ((kind === 'tallSavanna' || kind === 'elephantGrass') && isTallDisallowed(x, z)) {
      kind = 'meadow';
    }

    // Coherent world-space botanical patch clumping & bare-earth footpath gaps
    const patch = valueNoise2D(x * 0.19 + 11.4, z * 0.19 - 7.1);
    const driftPatch = valueNoise2D(x * 0.085 - 4.2, z * 0.085 + 9.3);
    const finePatch = valueNoise2D(x * 0.54 - 3.2, z * 0.54 + 5.7);
    const clusterScore = patch * 0.62 + driftPatch * 0.38;
    if (clusterScore < 0.29 && rng() > 0.24) return;
    if ((kind === 'meadow' || kind === 'woodland') && clusterScore < 0.42 && rng() < 0.45) {
      kind = 'shortLawn';
    }
    const sc = THREE.MathUtils.lerp(minScale, maxScale, rng()) * (0.68 + clusterScore * 0.54);

    buckets[kind].push({
      x,
      z,
      scaleX: sc * (0.86 + rng() * 0.26),
      scaleY: sc * (0.76 + finePatch * 0.42),
      rotY: rng() * Math.PI * 2,
      dryness: THREE.MathUtils.clamp(drynessBias + (patch - 0.5) * 0.58 + (rng() - 0.5) * 0.22, 0, 1),
    });
  };

  if (config.circles) {
    for (const zone of config.circles) {
      const target = Math.max(1, Math.round(zone.count * densityScale));
      const innerR = zone.innerRadius ?? 0;
      const minS = zone.minScale ?? 0.8;
      const maxS = zone.maxScale ?? 1.3;
      const dry = zone.drynessBias ?? 0.32;
      const featherBand = Math.min(8.5, Math.max(2.2, (zone.outerRadius - innerR) * 0.24));
      let attempts = 0;
      let placedHere = 0;
      while (placedHere < target && attempts < target * 5) {
        attempts++;
        const u = rng();
        const r = Math.sqrt(THREE.MathUtils.lerp(innerR * innerR, zone.outerRadius * zone.outerRadius, u));
        const a = rng() * Math.PI * 2;
        const x = zone.cx + Math.cos(a) * r;
        const z = zone.cz + Math.sin(a) * r;
        if (isExcluded(x, z)) continue;

        // Organic noise-warped edge taper so grass carpets never end on a hard ring circumference
        const edgeJitter = (valueNoise2D(x * 0.19 + 4.3, z * 0.19 - 2.1) - 0.5) * 2.4;
        const distFromEdge = zone.outerRadius - (r + edgeJitter);
        if (distFromEdge < featherBand && rng() > THREE.MathUtils.clamp(distFromEdge / featherBand, 0.08, 1)) {
          continue;
        }

        pushSample(x, z, zone.variantWeights, minS, maxS, dry);
        placedHere++;
      }
    }
  }

  if (config.boxes) {
    for (const box of config.boxes) {
      const target = Math.max(1, Math.round(box.count * densityScale));
      const minS = box.minScale ?? 0.85;
      const maxS = box.maxScale ?? 1.35;
      const dry = box.drynessBias ?? 0.34;
      const spanX = Math.max(1, box.maxX - box.minX);
      const spanZ = Math.max(1, box.maxZ - box.minZ);
      const featherMargin = Math.min(3.8, Math.min(spanX, spanZ) * 0.22);
      let attempts = 0;
      let placedHere = 0;
      while (placedHere < target && attempts < target * 5) {
        attempts++;
        const x = THREE.MathUtils.lerp(box.minX, box.maxX, rng());
        const z = THREE.MathUtils.lerp(box.minZ, box.maxZ, rng());
        if (isExcluded(x, z)) continue;

        if (!box.noFeather) {
          // Organic noise-modulated box perimeter fade to eliminate harsh rectangular grass cutoffs
          const warp = (valueNoise2D(x * 0.23 - 6.1, z * 0.23 + 3.4) - 0.5) * 1.9;
          const clearance = Math.min(x - box.minX, box.maxX - x, z - box.minZ, box.maxZ - z) + warp;
          if (clearance < featherMargin && rng() > THREE.MathUtils.clamp(clearance / featherMargin, 0.06, 1)) {
            continue;
          }
        }

        pushSample(x, z, box.variantWeights, minS, maxS, dry);
        placedHere++;
      }
    }
  }

  const instancedMeshes: THREE.InstancedMesh[] = [];
  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const surfNrm = new THREE.Vector3();
  const blendNrm = new THREE.Vector3();
  const qSlope = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  const cLush = new THREE.Color('#4e8228');
  const cMid = new THREE.Color('#77a638');
  const cDry = new THREE.Color('#b0a050');
  const cInst = new THREE.Color();

  interface PreparedGrassChunkItem {
    matrix: THREE.Matrix4;
    color: THREE.Color;
  }

  // Partition grass into radial distance tiers (near < 10.5m LOD0, mid 10.5-30m LOD1, far >= 30m LOD1)
  // AND compact sectors by density so rare species/tiers don't spawn tiny 1-clump draw calls.
  type GrassTier = 'near' | 'mid' | 'far';
  const preparedByKindTier = new Map<
    string,
    {
      kind: GrassVariantKey;
      tier: GrassTier;
      items: Array<{ x: number; z: number; matrix: THREE.Matrix4; color: THREE.Color }>;
    }
  >();

  let totalClumps = 0;
  for (const kind of [
    'microCreep',
    'shortLawn',
    'meadow',
    'woodland',
    'tallSavanna',
    'elephantGrass',
    'broadleafWeed',
  ] as const) {
    const items = buckets[kind];
    if (items.length === 0) continue;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const gy = sampleHeight(it.x, it.z);
      sampleNormal(it.x, it.z, surfNrm);
      const slope = Math.hypot(surfNrm.x, surfNrm.z);
      // Leave very steep earthen terrace risers / craggy rock slopes partly exposed for natural terracing
      if (slope > 0.5 && (i % 5) !== 0) {
        continue;
      }
      blendNrm.copy(up).lerp(surfNrm, 0.55).normalize();

      dummy.position.set(it.x, gy - 0.015, it.z);
      qSlope.setFromUnitVectors(up, blendNrm);
      qSpin.setFromAxisAngle(up, it.rotY);
      dummy.quaternion.copy(qSlope).multiply(qSpin);
      dummy.scale.set(it.scaleX, it.scaleY, it.scaleX);
      dummy.updateMatrix();

      if (it.dryness < 0.5) {
        cInst.copy(cLush).lerp(cMid, it.dryness * 2);
      } else {
        cInst.copy(cMid).lerp(cDry, (it.dryness - 0.5) * 2);
      }

      const rSq = it.x * it.x + it.z * it.z;
      const tier: GrassTier = rSq < 10.5 * 10.5 ? 'near' : rSq < 30 * 30 ? 'mid' : 'far';
      const ktKey = `${kind}_${tier}`;
      let ktBucket = preparedByKindTier.get(ktKey);
      if (!ktBucket) {
        ktBucket = { kind, tier, items: [] };
        preparedByKindTier.set(ktKey, ktBucket);
      }
      ktBucket.items.push({ x: it.x, z: it.z, matrix: dummy.matrix.clone(), color: cInst.clone() });
      totalClumps++;
    }
  }

  const chunkBuckets = new Map<
    string,
    {
      kind: GrassVariantKey;
      tier: GrassTier;
      sector: number;
      items: PreparedGrassChunkItem[];
    }
  >();

  for (const kt of preparedByKindTier.values()) {
    const count = kt.items.length;
    const nSectors =
      kt.tier === 'near'
        ? count >= 96
          ? 4
          : count >= 32
            ? 2
            : 1
        : kt.tier === 'mid'
          ? count >= 180
            ? 4
            : count >= 48
              ? 2
              : 1
          : count >= 80
            ? 2
            : 1;

    for (const item of kt.items) {
      let sector = 0;
      if (nSectors === 2) {
        sector = item.z <= 0 ? 0 : 1;
      } else if (nSectors > 2) {
        const angNorm = (Math.atan2(item.z, item.x) + Math.PI) / (Math.PI * 2);
        sector = Math.min(nSectors - 1, Math.max(0, Math.floor(angNorm * nSectors)));
      }
      const chunkKey = `${kt.kind}_${kt.tier}_S${sector}`;
      let chunk = chunkBuckets.get(chunkKey);
      if (!chunk) {
        chunk = { kind: kt.kind, tier: kt.tier, sector, items: [] };
        chunkBuckets.set(chunkKey, chunk);
      }
      chunk.items.push({ matrix: item.matrix, color: item.color });
    }
  }

  for (const chunk of chunkBuckets.values()) {
    if (chunk.items.length === 0) continue;
    const isLod1 = chunk.tier !== 'near';
    const geo = isLod1 ? clumpGeosLod1[chunk.kind] : clumpGeosLod0[chunk.kind];
    const im = new THREE.InstancedMesh(geo, grassMat, chunk.items.length);
    const lodTag = isLod1 ? 'LOD1' : 'LOD0';
    im.name = `GrassField_${chunk.kind}_${lodTag}_${chunk.tier}_S${chunk.sector}`;
    im.castShadow = false;
    im.userData.__noCastShadow = true;
    im.userData.__noReceiveShadow = true;
    im.receiveShadow = false;
    im.matrixAutoUpdate = false;
    im.updateMatrix();

    for (let i = 0; i < chunk.items.length; i++) {
      im.setMatrixAt(i, chunk.items[i].matrix);
      im.setColorAt(i, chunk.items[i].color);
    }

    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    if (im.boundingSphere) im.boundingSphere.radius += 0.45;
    group.add(im);
    instancedMeshes.push(im);
  }

  return {
    group,
    totalClumps,
    setShadowsEnabled: (enabled: boolean) => {
      const active = !config.isSoftwareGl && enabled;
      for (const im of instancedMeshes) {
        im.receiveShadow = active && !im.userData.__noReceiveShadow;
      }
    },
    dispose: () => {
      for (const im of instancedMeshes) im.dispose();
      instancedMeshes.length = 0;
      for (const g of Object.values(clumpGeosLod0)) g.dispose();
      for (const g of Object.values(clumpGeosLod1)) g.dispose();
      grassMat.dispose();
    },
  };
}

// ============================================================================
// 2. PHOTOREALISTIC PROCEDURAL EAST AFRICAN PINE / CYPRESS PROTOTYPES
// ============================================================================

function buildNormalFromHeights(
  heights: Float32Array,
  w: number,
  h: number,
  strength: number,
  maxAniso: number
): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const dx = (heights[y * w + xm] - heights[y * w + xp]) * strength;
      const dy = (heights[ym * w + x] - heights[yp * w + x]) * strength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (y * w + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function buildPineBarkTextures(maxAniso: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const plate = Math.sin(u * Math.PI * 16 + Math.sin(v * Math.PI * 8) * 1.1) * 0.5 + 0.5;
      const fissure = Math.abs(Math.sin(u * Math.PI * 8 + v * Math.PI * 4)) < 0.14 ? 0.25 : 0.72;
      const flake = valueNoise2D(u * 18, v * 28) * 0.35;
      const h = plate * 0.45 + fissure * 0.35 + flake * 0.2;
      heights[y * size + x] = h;

      // Ugandan Pinus patula bark: warm reddish-sienna bark plates with deep charcoal crevices
      const base = 54 + h * 64;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, Math.round(base * 1.18));
      img.data[idx + 1] = Math.min(255, Math.round(base * 0.84));
      img.data[idx + 2] = Math.min(255, Math.round(base * 0.62));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const albedoMap = new THREE.CanvasTexture(canvas);
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  albedoMap.needsUpdate = true;

  return {
    albedoMap,
    normalMap: buildNormalFromHeights(heights, size, size, 3.1, maxAniso),
  };
}

function buildPineNeedleClusterTextures(maxAniso: number) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rng = mulberry32(6823);

  // Woody central twig & fine lateral branchlets
  ctx.strokeStyle = '#4e3927';
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.quadraticCurveTo(size * 0.48, size * 0.55, size * 0.51, size * 0.2);
  ctx.stroke();

  const shootNodes: Array<[number, number, number]> = [
    [size * 0.5, size * 0.8, 0],
    [size * 0.34, size * 0.66, -0.55],
    [size * 0.66, size * 0.64, 0.58],
    [size * 0.26, size * 0.45, -0.78],
    [size * 0.74, size * 0.43, 0.74],
    [size * 0.38, size * 0.28, -0.42],
    [size * 0.62, size * 0.27, 0.44],
    [size * 0.5, size * 0.19, 0],
  ];

  ctx.lineWidth = 4;
  for (const [nx, ny] of shootNodes) {
    ctx.beginPath();
    ctx.moveTo(size * 0.5, ny + size * 0.11);
    ctx.lineTo(nx, ny);
    ctx.stroke();
  }

  // Paint dense radiating pine needle fascicles in dark-core to sunlit-tip layers so mipmaps stay full
  for (const [nx, ny, baseAng] of shootNodes) {
    // Soft evergreen foliage core under needle tufts so distant mips never punch holes
    ctx.fillStyle = 'rgba(42, 68, 30, 0.52)';
    ctx.beginPath();
    ctx.arc(nx, ny, size * 0.088, 0, Math.PI * 2);
    ctx.fill();

    const needlesHere = 76;
    for (let i = 0; i < needlesHere; i++) {
      const fanAng = baseAng - Math.PI * 0.5 + (rng() - 0.5) * 2.25;
      const len = size * (0.12 + rng() * 0.14);
      const sx = nx + (rng() - 0.5) * 20;
      const sy = ny + (rng() - 0.5) * 20;
      const ex = sx + Math.cos(fanAng) * len;
      const ey = sy + Math.sin(fanAng) * len;
      const ctrlX = (sx + ex) * 0.5 + (rng() - 0.5) * 10;
      const ctrlY = (sy + ey) * 0.5 + 8 + rng() * 10; // Slight drooping Pinus patula needle arch

      const grad = ctx.createLinearGradient(sx, sy, ex, ey);
      const tone = rng();
      grad.addColorStop(0, tone < 0.4 ? '#223819' : '#2c4620');
      grad.addColorStop(0.55, tone < 0.4 ? '#365827' : '#466c2f');
      grad.addColorStop(1, tone < 0.5 ? '#5b8337' : '#739a45');

      ctx.strokeStyle = grad;
      ctx.lineWidth = 3.1 + rng() * 1.9;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(ctrlX, ctrlY, ex, ey);
      ctx.stroke();
    }
  }

  const imgData = ctx.getImageData(0, 0, size, size);
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const r = imgData.data[i * 4];
    const g = imgData.data[i * 4 + 1];
    const b = imgData.data[i * 4 + 2];
    const a = imgData.data[i * 4 + 3] / 255;
    if (a > 0.1) {
      const lum = (r * 0.25 + g * 0.6 + b * 0.15) / 255;
      heights[i] = lum * 0.85;
      rough[i] = g > r * 1.08 ? 0.64 : 0.88;
    } else {
      heights[i] = 0;
      rough[i] = 0.78;
    }
  }

  const albedoMap = new THREE.CanvasTexture(canvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  albedoMap.needsUpdate = true;

  const normalMap = buildNormalFromHeights(heights, size, size, 2.3, maxAniso);
  const roughData = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(rough[i] * 255)));
    roughData[i * 4] = v;
    roughData[i * 4 + 1] = v;
    roughData[i * 4 + 2] = v;
    roughData[i * 4 + 3] = 255;
  }
  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  roughnessMap.needsUpdate = true;

  return { albedoMap, normalMap, roughnessMap };
}

function buildTaperedLimbGeo(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  radialSegs: number,
  tubularSegs: number,
  flareBase = 1.0
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, rStart, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const vert = new THREE.Vector3();
  const vertsPerRing = radialSegs + 1;

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    const baseScale = THREE.MathUtils.lerp(1.0, rEnd / rStart, t);
    const collar = flareBase > 1.0 && t < 0.26 ? 1.0 + (flareBase - 1.0) * Math.pow(1 - t / 0.26, 1.55) : 1.0;
    const scale = baseScale * collar;
    for (let j = 0; j < vertsPerRing; j++) {
      const idx = i * vertsPerRing + j;
      vert.fromBufferAttribute(pos, idx);
      vert.sub(center).multiplyScalar(scale).add(center);
      pos.setXYZ(idx, vert.x, vert.y, vert.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function makeCuppedSprayCard(w: number, h: number, bulge = 0.12): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 2, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / Math.max(0.01, w * 0.5);
    const ny = y / Math.max(0.01, h * 0.5);
    const edgeDistSq = Math.min(1.5, nx * nx + ny * ny);
    pos.setZ(i, (1.0 - edgeDistSq * 0.65) * bulge);
  }
  g.computeVertexNormals();
  return g;
}

function buildCrossedPineSprayGeometry(): THREE.BufferGeometry {
  const p1 = makeCuppedSprayCard(1.0, 1.0, 0.11);
  p1.rotateX(-0.32);
  p1.translate(0, 0, 0.06);
  const p2 = makeCuppedSprayCard(1.0, 1.0, 0.11);
  p2.rotateY(Math.PI * 0.5);
  p2.rotateX(-0.32);
  p2.translate(0.06, 0, 0);
  const p3 = makeCuppedSprayCard(0.92, 0.92, 0.1);
  p3.rotateX(Math.PI * 0.42);
  p3.rotateY(0.6);
  p3.translate(0, 0.06, 0);
  const p4 = makeCuppedSprayCard(0.88, 0.88, 0.1);
  p4.rotateX(-Math.PI * 0.44);
  p4.rotateY(-0.52);
  p4.translate(0, -0.04, 0.04);
  const merged = mergeGeometries([p1, p2, p3, p4], false);
  p1.dispose();
  p2.dispose();
  p3.dispose();
  p4.dispose();
  return merged;
}

function buildCrossedPineSprayLod1Geometry(): THREE.BufferGeometry {
  // 2 crossed single-quad planes (4 tris vs 32 tris at LOD0) preserving alpha-cutout needle cluster volume
  const p1 = new THREE.PlaneGeometry(1.04, 1.04, 1, 1);
  p1.rotateX(-0.28);
  const p2 = new THREE.PlaneGeometry(1.02, 1.02, 1, 1);
  p2.rotateY(Math.PI * 0.5);
  p2.rotateX(-0.28);
  const merged = mergeGeometries([p1, p2], false);
  p1.dispose();
  p2.dispose();
  return merged;
}

let cachedPineLodSet: BiomeTreeLodSet | null = null;
const persistentBiomeGeos = new Set<THREE.BufferGeometry>();
const persistentBiomeMats = new Set<THREE.Material>();
const persistentBiomeTexs = new Set<THREE.Texture>();

export function getProceduralPinePrototypes(maxAnisotropy: number): BiomeTreePrototype[] {
  return getProceduralPineLodPrototypes(maxAnisotropy).lod0;
}

/**
 * Generates multi-tier procedural Pinus patula conifer prototypes:
 * - LOD0 (4 full-detail variants, ~4.9k tris): near hero inspection if needed
 * - LOD1 (2 canonical variants, ~420 tris): mid-perimeter trees (22m..52m) with real boughs + needle sprays
 * - LOD2 (2 canonical variants, ~105 tris): far-world ridges (>52m) & saplings using tiered conical needle cards
 */
export function getProceduralPineLodPrototypes(maxAnisotropy: number): BiomeTreeLodSet {
  if (cachedPineLodSet) return cachedPineLodSet;

  const aniso = Math.min(4, Math.max(1, maxAnisotropy));
  const barkTex = buildPineBarkTextures(aniso);
  const needleTex = buildPineNeedleClusterTextures(aniso);
  persistentBiomeTexs.add(barkTex.albedoMap);
  persistentBiomeTexs.add(barkTex.normalMap);
  persistentBiomeTexs.add(needleTex.albedoMap);
  persistentBiomeTexs.add(needleTex.normalMap);
  persistentBiomeTexs.add(needleTex.roughnessMap);

  const barkMat = new THREE.MeshStandardMaterial({
    map: barkTex.albedoMap,
    normalMap: barkTex.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.92,
    metalness: 0.02,
  });
  applyNaturalWindShader(barkMat, {
    swayScaleM: 0.088,
    flutterScaleM: 0,
    heightMode: 'worldMeters',
    heightBaseM: 0.2,
    refHeightM: 5.5,
    useModelRoot: false,
    bendExponent: 1.6,
  });

  const foliageMat = new THREE.MeshStandardMaterial({
    map: needleTex.albedoMap,
    normalMap: needleTex.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: needleTex.roughnessMap,
    roughness: 0.76,
    metalness: 0.01,
    envMapIntensity: 0.16,
    alphaTest: 0.30,
    side: THREE.DoubleSide,
    depthWrite: true,
    vertexColors: true,
  });
  foliageMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec2 vPineUv;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vPineUv = uv;
        `
      );
    shader.fragmentShader =
      `varying vec2 vPineUv;\n` +
      shader.fragmentShader
        .replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          #ifdef DOUBLE_SIDED
            normal *= faceDirection;
          #endif
          `
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
          #include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * 0.08 * smoothstep(0.22, 0.95, vPineUv.y);
          `
        );
  };
  foliageMat.customProgramCacheKey = () => 'procedural-pine-foliage-v4';
  applyNaturalWindShader(foliageMat, {
    swayScaleM: 0.088,
    flutterScaleM: 0.022,
    heightMode: 'worldMeters',
    heightBaseM: 0.2,
    refHeightM: 5.5,
    useModelRoot: false,
    bendExponent: 1.6,
  });

  persistentBiomeMats.add(barkMat);
  persistentBiomeMats.add(foliageMat);

  const baseSpray = buildCrossedPineSprayGeometry();
  const prototypes: BiomeTreePrototype[] = [];
  const tmpMat = new THREE.Matrix4();
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const cCore = new THREE.Color('#3d542b');
  const cSun = new THREE.Color('#99b864');
  const cVert = new THREE.Color();

  // Normalized height ~1.25m so placement scale ~3.5-4.4 produces realistic 4.4-5.5m highland pines
  for (let v = 0; v < 4; v++) {
    const rng = mulberry32(4720 + v * 211);
    const branchGeos: THREE.BufferGeometry[] = [];
    const foliageGeos: THREE.BufferGeometry[] = [];

    const leanX = (rng() - 0.5) * 0.07;
    const leanZ = (rng() - 0.5) * 0.07;
    const topY = 1.24 + rng() * 0.14;

    // 1. Gently curved tapered pine trunk with flared root collar anchoring into earth
    const trunkPts = [
      new THREE.Vector3(0, -0.1, 0),
      new THREE.Vector3(leanX * 0.35, topY * 0.34, leanZ * 0.35),
      new THREE.Vector3(leanX * 0.72, topY * 0.68, leanZ * 0.72),
      new THREE.Vector3(leanX, topY * 0.96, leanZ),
    ];
    branchGeos.push(buildTaperedLimbGeo(trunkPts, 0.052, 0.012, 7, 9, 1.48));

    // Root flare buttresses anchored smoothly into soil
    for (let r = 0; r < 5; r++) {
      const a = (r / 5) * Math.PI * 2 + rng() * 0.45;
      branchGeos.push(
        buildTaperedLimbGeo(
          [
            new THREE.Vector3(Math.cos(a) * 0.022, 0.08, Math.sin(a) * 0.022),
            new THREE.Vector3(Math.cos(a) * 0.068, 0.01, Math.sin(a) * 0.068),
            new THREE.Vector3(Math.cos(a) * 0.115, -0.06, Math.sin(a) * 0.115),
          ],
          0.024,
          0.008,
          5,
          3
        )
      );
    }

    // 2. Whorls of ascending curved lateral boughs from 32% height up to crown apex
    const whorlHeights = [0.32, 0.44, 0.56, 0.67, 0.78, 0.89, 0.99];
    const sprayTargets: Array<{ pos: THREE.Vector3; radius: number; hFrac: number }> = [];

    for (let w = 0; w < whorlHeights.length; w++) {
      const hFrac = whorlHeights[w];
      const yBase = topY * hFrac;
      const crownRadius = (0.48 - hFrac * 0.29) * (0.92 + rng() * 0.22);
      const limbsInWhorl = w < 4 ? 4 : 3;

      for (let b = 0; b < limbsInWhorl; b++) {
        const az = (b / limbsInWhorl) * Math.PI * 2 + w * 0.78 + (rng() - 0.5) * 0.42;
        const reach = crownRadius * (0.85 + rng() * 0.3);
        const start = new THREE.Vector3(leanX * hFrac, yBase, leanZ * hFrac);
        const mid = new THREE.Vector3(
          start.x + Math.cos(az) * reach * 0.52,
          yBase + 0.02 + rng() * 0.03,
          start.z + Math.sin(az) * reach * 0.52
        );
        const tip = new THREE.Vector3(
          start.x + Math.cos(az) * reach,
          yBase + 0.07 + hFrac * 0.06 + (rng() - 0.5) * 0.03,
          start.z + Math.sin(az) * reach
        );
        branchGeos.push(buildTaperedLimbGeo([start, mid, tip], 0.021 * (1 - hFrac * 0.45), 0.005, 4, 4));
        sprayTargets.push({ pos: mid, radius: 0.19, hFrac });
        sprayTargets.push({ pos: tip, radius: 0.24, hFrac });
      }
    }
    // Crown apex tufts
    sprayTargets.push({ pos: new THREE.Vector3(leanX, topY * 0.98, leanZ), radius: 0.2, hFrac: 1.0 });

    const barkGeo = mergeGeometries(branchGeos, false);
    for (const bg of branchGeos) bg.dispose();

    // 3. Clustered needle sprays along bough mids & tips with rich internal AO shading
    for (const target of sprayTargets) {
      const countHere = 3;
      for (let k = 0; k < countHere; k++) {
        tmpPos.set(
          target.pos.x + (rng() - 0.5) * target.radius * 0.72,
          target.pos.y + (rng() - 0.38) * 0.11,
          target.pos.z + (rng() - 0.5) * target.radius * 0.72
        );
        tmpEuler.set((rng() - 0.5) * 0.65, rng() * Math.PI * 2, (rng() - 0.5) * 0.65);
        tmpQuat.setFromEuler(tmpEuler);
        const sc = (0.37 - target.hFrac * 0.12) * (0.85 + rng() * 0.4);
        tmpScale.set(sc, sc * 0.88, sc);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);

        const spray = baseSpray.clone();
        spray.applyMatrix4(tmpMat);

        const radialDist = Math.hypot(tmpPos.x, tmpPos.z);
        const expose = THREE.MathUtils.clamp(target.hFrac * 0.56 + radialDist * 1.25, 0.08, 1.0);
        cVert.copy(cCore).lerp(cSun, expose);
        const vCount = spray.attributes.position.count;
        const cols = new Float32Array(vCount * 3);
        for (let vi = 0; vi < vCount; vi++) {
          cols[vi * 3] = cVert.r;
          cols[vi * 3 + 1] = cVert.g;
          cols[vi * 3 + 2] = cVert.b;
        }
        spray.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        foliageGeos.push(spray);
      }
    }

    const foliageGeo = mergeGeometries(foliageGeos, false);
    for (const fg of foliageGeos) fg.dispose();

    // Blend vertex normals radially outward from crown center to soften crossed card lighting creases
    const fPos = foliageGeo.attributes.position as THREE.BufferAttribute;
    const fNrm = foliageGeo.attributes.normal as THREE.BufferAttribute;
    const crownCtr = new THREE.Vector3(leanX * 0.7, topY * 0.68, leanZ * 0.7);
    const outDir = new THREE.Vector3();
    const curNrm = new THREE.Vector3();
    for (let vi = 0; vi < fPos.count; vi++) {
      outDir.set(fPos.getX(vi) - crownCtr.x, fPos.getY(vi) - crownCtr.y, fPos.getZ(vi) - crownCtr.z);
      if (outDir.lengthSq() > 1e-5) outDir.normalize();
      else outDir.set(0, 1, 0);
      curNrm.fromBufferAttribute(fNrm, vi);
      curNrm.lerp(outDir, 0.64).normalize();
      fNrm.setXYZ(vi, curNrm.x, curNrm.y, curNrm.z);
    }

    barkGeo.computeBoundingSphere();
    foliageGeo.computeBoundingSphere();
    persistentBiomeGeos.add(barkGeo);
    persistentBiomeGeos.add(foliageGeo);

    prototypes.push([
      { geometry: barkGeo, material: barkMat, isFoliage: false },
      { geometry: foliageGeo, material: foliageMat, isFoliage: true },
    ]);
  }

  baseSpray.dispose();

  // Build LOD1 (mid-range 22m..52m, ~420 tris) & LOD2 (far ridge >52m & saplings, ~105 tris)
  const lod1Spray = buildCrossedPineSprayLod1Geometry();
  const lod1Protos: BiomeTreePrototype[] = [];
  const lod2Protos: BiomeTreePrototype[] = [];

  for (let v = 0; v < 2; v++) {
    const rng1 = mulberry32(5720 + v * 211);
    const b1: THREE.BufferGeometry[] = [];
    const f1: THREE.BufferGeometry[] = [];
    const leanX = (rng1() - 0.5) * 0.065;
    const leanZ = (rng1() - 0.5) * 0.065;
    const topY = v === 0 ? 1.32 : 1.24;

    b1.push(
      buildTaperedLimbGeo(
        [
          new THREE.Vector3(0, -0.08, 0),
          new THREE.Vector3(leanX * 0.5, topY * 0.48, leanZ * 0.5),
          new THREE.Vector3(leanX, topY * 0.96, leanZ),
        ],
        0.052,
        0.012,
        5,
        4,
        1.42
      )
    );

    const lod1Whorls = [0.34, 0.5, 0.66, 0.82, 0.97];
    const targets1: Array<{ pos: THREE.Vector3; sc: number; hFrac: number }> = [];
    for (let w = 0; w < lod1Whorls.length; w++) {
      const hFrac = lod1Whorls[w];
      const yBase = topY * hFrac;
      const radius = (0.47 - hFrac * 0.28) * (v === 0 ? 0.95 : 1.08);
      const limbs = w < 3 ? 3 : 2;
      for (let b = 0; b < limbs; b++) {
        const az = (b / limbs) * Math.PI * 2 + w * 0.92 + (rng1() - 0.5) * 0.35;
        const start = new THREE.Vector3(leanX * hFrac, yBase, leanZ * hFrac);
        const tip = new THREE.Vector3(
          start.x + Math.cos(az) * radius,
          yBase + 0.065 + hFrac * 0.05,
          start.z + Math.sin(az) * radius
        );
        b1.push(buildTaperedLimbGeo([start, tip], 0.019 * (1 - hFrac * 0.42), 0.005, 3, 1));
        targets1.push({ pos: start.clone().lerp(tip, 0.55), sc: 0.42 - hFrac * 0.12, hFrac });
        targets1.push({ pos: tip, sc: 0.45 - hFrac * 0.14, hFrac });
      }
    }
    targets1.push({ pos: new THREE.Vector3(leanX, topY * 0.99, leanZ), sc: 0.34, hFrac: 1.0 });

    const barkGeo1 = mergeGeometries(b1, false);
    for (const bg of b1) bg.dispose();

    for (const t of targets1) {
      for (let k = 0; k < 2; k++) {
        tmpPos.set(
          t.pos.x + (rng1() - 0.5) * 0.12,
          t.pos.y + (rng1() - 0.4) * 0.07,
          t.pos.z + (rng1() - 0.5) * 0.12
        );
        tmpEuler.set((rng1() - 0.5) * 0.55, rng1() * Math.PI * 2, (rng1() - 0.5) * 0.55);
        tmpQuat.setFromEuler(tmpEuler);
        const sc = t.sc * (0.9 + rng1() * 0.28);
        tmpScale.set(sc, sc * 0.9, sc);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);
        const spray = lod1Spray.clone();
        spray.applyMatrix4(tmpMat);

        const radialDist = Math.hypot(tmpPos.x, tmpPos.z);
        const expose = THREE.MathUtils.clamp(t.hFrac * 0.56 + radialDist * 1.25, 0.08, 1.0);
        cVert.copy(cCore).lerp(cSun, expose);
        const vCount = spray.attributes.position.count;
        const cols = new Float32Array(vCount * 3);
        for (let vi = 0; vi < vCount; vi++) {
          cols[vi * 3] = cVert.r;
          cols[vi * 3 + 1] = cVert.g;
          cols[vi * 3 + 2] = cVert.b;
        }
        spray.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        f1.push(spray);
      }
    }
    const foliageGeo1 = mergeGeometries(f1, false);
    for (const fg of f1) fg.dispose();

    const fPos1 = foliageGeo1.attributes.position as THREE.BufferAttribute;
    const fNrm1 = foliageGeo1.attributes.normal as THREE.BufferAttribute;
    const ctr1 = new THREE.Vector3(leanX * 0.7, topY * 0.68, leanZ * 0.7);
    const out1 = new THREE.Vector3();
    const cur1 = new THREE.Vector3();
    for (let vi = 0; vi < fPos1.count; vi++) {
      out1.set(fPos1.getX(vi) - ctr1.x, fPos1.getY(vi) - ctr1.y, fPos1.getZ(vi) - ctr1.z);
      if (out1.lengthSq() > 1e-5) out1.normalize();
      else out1.set(0, 1, 0);
      cur1.fromBufferAttribute(fNrm1, vi).lerp(out1, 0.64).normalize();
      fNrm1.setXYZ(vi, cur1.x, cur1.y, cur1.z);
    }

    barkGeo1.computeBoundingSphere();
    foliageGeo1.computeBoundingSphere();
    persistentBiomeGeos.add(barkGeo1);
    persistentBiomeGeos.add(foliageGeo1);
    lod1Protos.push([
      { geometry: barkGeo1, material: barkMat, isFoliage: false },
      { geometry: foliageGeo1, material: foliageMat, isFoliage: true },
    ]);

    // LOD2: Tapered 4-sided trunk + 5 conical tiers of crossed single-quad pine cards (~100 tris)
    const barkGeo2 = buildTaperedLimbGeo(
      [
        new THREE.Vector3(0, -0.08, 0),
        new THREE.Vector3(leanX * 0.5, topY * 0.5, leanZ * 0.5),
        new THREE.Vector3(leanX, topY * 0.96, leanZ),
      ],
      0.052,
      0.012,
      4,
      2,
      1.32
    );

    const rng2 = mulberry32(6720 + v * 179);
    const f2: THREE.BufferGeometry[] = [];
    const tierFrac = [0.34, 0.5, 0.65, 0.8, 0.93];
    const singleQuad = new THREE.PlaneGeometry(1, 1, 1, 1);

    for (let tIdx = 0; tIdx < tierFrac.length; tIdx++) {
      const hFrac = tierFrac[tIdx];
      const tierY = topY * hFrac;
      const tierSpan = (0.72 - hFrac * 0.42) * (v === 0 ? 0.94 : 1.08);
      const cardCount = tIdx < 3 ? 6 : 4;
      for (let c = 0; c < cardCount; c++) {
        const az = (c / cardCount) * Math.PI * 2 + tIdx * 0.62;
        const rad = tierSpan * 0.34;
        tmpPos.set(
          leanX * hFrac + Math.cos(az) * rad,
          tierY,
          leanZ * hFrac + Math.sin(az) * rad
        );
        tmpEuler.set(-0.34, az, (rng2() - 0.5) * 0.2);
        tmpQuat.setFromEuler(tmpEuler);
        const w = tierSpan * 0.88;
        const h = tierSpan * 0.78;
        tmpScale.set(w, h, w);
        tmpMat.compose(tmpPos, tmpQuat, tmpScale);

        const card = singleQuad.clone();
        card.applyMatrix4(tmpMat);
        const expose = THREE.MathUtils.clamp(hFrac * 0.72 + (c % 2) * 0.14, 0.12, 0.98);
        cVert.copy(cCore).lerp(cSun, expose);
        const vCount = card.attributes.position.count;
        const cols = new Float32Array(vCount * 3);
        for (let vi = 0; vi < vCount; vi++) {
          cols[vi * 3] = cVert.r;
          cols[vi * 3 + 1] = cVert.g;
          cols[vi * 3 + 2] = cVert.b;
        }
        card.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        f2.push(card);
      }
    }
    // Apex crossed spire cards
    for (let a = 0; a < 2; a++) {
      tmpPos.set(leanX, topY * 1.0, leanZ);
      tmpEuler.set(0, a * Math.PI * 0.5 + 0.4, 0);
      tmpQuat.setFromEuler(tmpEuler);
      tmpScale.set(0.34, 0.38, 0.34);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      const card = singleQuad.clone();
      card.applyMatrix4(tmpMat);
      cVert.copy(cSun);
      const cols = new Float32Array(card.attributes.position.count * 3);
      for (let vi = 0; vi < card.attributes.position.count; vi++) {
        cols[vi * 3] = cVert.r;
        cols[vi * 3 + 1] = cVert.g;
        cols[vi * 3 + 2] = cVert.b;
      }
      card.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      f2.push(card);
    }
    singleQuad.dispose();

    const foliageGeo2 = mergeGeometries(f2, false);
    for (const fg of f2) fg.dispose();

    const fPos2 = foliageGeo2.attributes.position as THREE.BufferAttribute;
    const fNrm2 = foliageGeo2.attributes.normal as THREE.BufferAttribute;
    const ctr2 = new THREE.Vector3(leanX * 0.7, topY * 0.66, leanZ * 0.7);
    const out2 = new THREE.Vector3();
    for (let vi = 0; vi < fPos2.count; vi++) {
      out2.set(fPos2.getX(vi) - ctr2.x, fPos2.getY(vi) - ctr2.y, fPos2.getZ(vi) - ctr2.z);
      if (out2.lengthSq() > 1e-5) out2.normalize();
      else out2.set(0, 1, 0);
      fNrm2.setXYZ(vi, out2.x, out2.y, out2.z);
    }

    barkGeo2.computeBoundingSphere();
    foliageGeo2.computeBoundingSphere();
    persistentBiomeGeos.add(barkGeo2);
    persistentBiomeGeos.add(foliageGeo2);
    lod2Protos.push([
      { geometry: barkGeo2, material: barkMat, isFoliage: false },
      { geometry: foliageGeo2, material: foliageMat, isFoliage: true },
    ]);
  }

  lod1Spray.dispose();

  for (const g of persistentBiomeGeos) markAsSharedResource(g);
  for (const m of persistentBiomeMats) markAsSharedResource(m);
  for (const t of persistentBiomeTexs) markAsSharedResource(t);

  cachedPineLodSet = { lod0: prototypes, lod1: lod1Protos, lod2: lod2Protos };
  return cachedPineLodSet;
}

// ============================================================================
// 3. WOODLAND UNDERSTORY FERNS / SHRUBS & MOSSY LATERITE BOULDERS
// ============================================================================

export function buildWoodlandShrubGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(9912);
  const fronds: THREE.BufferGeometry[] = [];
  const cRoot = new THREE.Color('#1c2e12');
  const cMid = new THREE.Color('#3c6322');
  const cTip = new THREE.Color('#739c3a');

  const frondCount = 18;
  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.34;
    const isOuter = i % 2 === 0;
    const h = isOuter ? 0.38 + rng() * 0.22 : 0.54 + rng() * 0.24;
    const w = isOuter ? 0.11 : 0.088;
    const bend = isOuter ? 0.38 + rng() * 0.16 : 0.24 + rng() * 0.12;
    fronds.push(
      buildSingleGrassBlade(
        h,
        w,
        bend,
        yaw,
        Math.cos(yaw) * (isOuter ? 0.06 : 0.025),
        Math.sin(yaw) * (isOuter ? 0.06 : 0.025),
        isOuter ? 0.14 : 0.05,
        4,
        cRoot,
        cMid,
        cTip,
        false
      )
    );
  }
  const merged = mergeGeometries(fronds, false);
  for (const f of fronds) f.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export function createWoodlandShrubMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.64,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      #ifdef DOUBLE_SIDED
        normal *= faceDirection;
      #endif
      `
    );
  };
  mat.customProgramCacheKey = () => 'sonko-woodland-shrub-v2';
  applyNaturalWindShader(mat, {
    swayScaleM: 0.055,
    flutterScaleM: 0.022,
    heightMode: 'uv',
    bendExponent: 1.5,
  });
  return mat;
}

export function buildMossyLateriteBoulderGeometry(): THREE.BufferGeometry {
  return buildStratifiedRockGeometry({
    radius: 0.45,
    detail: 2,
    seed: 523,
    baseHex: '#5a4337',
    warmHex: '#846958',
    mossHex: '#526932',
    squashY: 0.68,
    mossAmount: 0.64,
  });
}

export function buildFloweringBougainvilleaGeometry(flowerColorHex = '#c42875'): THREE.BufferGeometry {
  const rng = mulberry32(7733);
  const parts: THREE.BufferGeometry[] = [];
  const cLeaf = new THREE.Color('#386224');
  const cFlower = new THREE.Color(flowerColorHex);

  const sphereGeo = new THREE.SphereGeometry(0.35, 8, 7);
  for (let i = 0; i < 9; i++) {
    const s = sphereGeo.clone();
    const x = (rng() - 0.5) * 0.7;
    const y = 0.2 + rng() * 0.6;
    const z = (rng() - 0.5) * 0.7;
    const sc = 0.5 + rng() * 0.6;
    s.scale(sc, sc * 0.82, sc);
    s.translate(x, y, z);
    const vCount = s.attributes.position.count;
    const cols = new Float32Array(vCount * 3);
    const col = i % 3 === 0 ? cFlower : cLeaf;
    for (let k = 0; k < vCount; k++) {
      cols[k * 3] = col.r;
      cols[k * 3 + 1] = col.g;
      cols[k * 3 + 2] = col.b;
    }
    s.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(s);
  }
  sphereGeo.dispose();
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export function buildTropicalCropGeometry(): THREE.BufferGeometry {
  const rng = mulberry32(8844);
  const fronds: THREE.BufferGeometry[] = [];
  const cRoot = new THREE.Color('#3a5f22');
  const cTip = new THREE.Color('#78a83d');

  for (let i = 0; i < 8; i++) {
    const yaw = (i / 8) * Math.PI * 2 + rng() * 0.3;
    const h = 0.6 + rng() * 0.4;
    const w = 0.12 + rng() * 0.06;
    const bend = 0.4 + rng() * 0.25;
    fronds.push(
      buildSingleGrassBlade(
        h,
        w,
        bend,
        yaw,
        Math.cos(yaw) * 0.05,
        Math.sin(yaw) * 0.05,
        0.18,
        3,
        cRoot,
        cRoot,
        cTip,
        false,
        2
      )
    );
  }
  const merged = mergeGeometries(fronds, false);
  for (const f of fronds) f.dispose();
  merged.computeBoundingSphere();
  return merged;
}

export function getSharedBiomeWindTimeUniform() {
  return SHARED_TREE_WIND_UNIFORMS.uWindTime;
}

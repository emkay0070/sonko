import * as THREE from 'three';
import { WorldPlaceId } from '../game/progression';
import {
  activeGroundHeightAt,
  activeGroundNormalAt,
  buildRegionalHorizonSkirt,
  getActiveTerrainPlace,
  GROUND_FBM_GLSL,
  heightAtForPlace,
  normalAtForPlace,
  registerDefaultTerrainHeightEvaluator,
  registerPlaceHeightEvaluator,
  setActiveTerrainPlace,
  terrainFbm2D,
} from './environmentFoundation';
import {
  distanceToMurramRoad,
  getNeighborhoodBenchGrade,
  MAIN_COMPOUND_CLEAN_BOX,
  MAIN_COMPOUND_GATE_CORRIDOR,
  NEIGHBORHOOD_COMPOUNDS,
} from './murramRoads';
import { freezeStaticMatrices } from './staticBatching';

export {
  activeGroundHeightAt,
  activeGroundNormalAt,
  getActiveTerrainPlace,
  heightAtForPlace,
  normalAtForPlace,
  registerPlaceHeightEvaluator,
  setActiveTerrainPlace,
};

const rawHillCache = new Map<string, number>();

function computeRawHillHeight(x: number, z: number): number {
  const nx = x / 8.5;
  const nz = z / 9.5;
  const radial = Math.sqrt(nx * nx + nz * nz);
  if (radial <= 1.1) return 0;

  const beyond = Math.max(0, radial - 1.1);
  const hillMask = Math.min(1, beyond * 0.2);
  const distCenter = Math.hypot(x, z);

  let baseHill =
    (Math.sin(x * 0.052 + 0.85) * Math.cos(z * 0.048 - 0.45) * 4.4 +
      Math.sin(x * 0.024 - z * 0.029) * 5.8 +
      (terrainFbm2D(x * 0.022 + 3.7, z * 0.022 - 2.1, 3, 709) - 0.5) * 3.4 +
      Math.max(0, distCenter - 22) * 0.085) *
    hillMask;

  // Gentle agricultural & hillside contour benches beyond r > 26m (suppressed smoothly along murram roads)
  if (distCenter > 26) {
    const roadInfo = distanceToMurramRoad(x, z);
    const roadSuppress = THREE.MathUtils.smoothstep(roadInfo.edgeDist, 0.3, 4.8);
    const terraceBlend =
      THREE.MathUtils.smoothstep(distCenter, 26, 48) * 0.42 * roadSuppress;
    if (terraceBlend > 0.01) {
      const stepH = 2.05;
      const q = baseHill / stepH;
      const f = q - Math.floor(q);
      const terraced = (Math.floor(q) + THREE.MathUtils.smoothstep(f, 0.42, 0.94)) * stepH;
      baseHill = THREE.MathUtils.lerp(baseHill, terraced, terraceBlend);
    }
  }

  // Keep the sunlit East gateway road corridor gentle & inviting just outside the slatted gate
  const dGateCorridor = Math.hypot(x - 16.5, z - 4.6);
  if (dGateCorridor < 7.2) {
    const clearWeight = Math.pow(1 - dGateCorridor / 7.2, 1.5);
    baseHill = THREE.MathUtils.lerp(
      baseHill,
      0.32 + Math.sin(x * 0.2) * 0.06,
      clearWeight * 0.72
    );
  }

  return baseHill;
}

function sampleRawHillCached(hx: number, hz: number): number {
  const key = `${hx.toFixed(2)}_${hz.toFixed(2)}`;
  let val = rawHillCache.get(key);
  if (val === undefined) {
    val = computeRawHillHeight(hx, hz);
    rawHillCache.set(key, val);
  }
  return val;
}

/**
 * Deterministic heightfield for the Ugandan compound and surrounding village hills.
 * Courtyard center (where Sonko chalk court sits) is compact, gently swept red murram soil
 * with subtle realistic foot-wear undulations (±1.5cm), grading smoothly into terraced hills & roads outside.
 */
export function groundHeightAt(x: number, z: number): number {
  // Distance from active courtyard oval
  const nx = x / 8.5;
  const nz = z / 9.5;
  const radial = Math.sqrt(nx * nx + nz * nz);

  // Subtle courtyard micro-undulation, rain runoff rill & mango root heave
  const micro =
    Math.sin(x * 0.72 + 0.4) * Math.cos(z * 0.65 - 0.2) * 0.016 +
    Math.sin(x * 1.9 - z * 1.4) * 0.008 +
    Math.cos(x * 3.4 + z * 2.9) * 0.004;

  // Compacted foot-worn hopscotch path depression along the Sonko pitch
  const pitchMask =
    Math.exp(-((x - 0.25) * (x - 0.25)) / 2.6) * Math.exp(-((z - 0.35) * (z - 0.35)) / 13.0);
  const sweptDip = -0.022 * pitchMask;

  // Subtle organic soil heave around mango tree roots (-5.4, 4.4)
  const dRoot = Math.hypot(x - -5.4, z - 4.4);
  const rootHeave = dRoot < 2.2 ? Math.pow(1 - dRoot / 2.2, 2) * 0.11 : 0;

  if (radial <= 1.1) {
    return micro + sweptDip + rootHeave;
  }

  let baseHill = computeRawHillHeight(x, z);

  // Smoothly level hillside terraces for neighboring homesteads flush with surrounding hills
  const bench = getNeighborhoodBenchGrade(x, z, sampleRawHillCached);
  if (bench.weight > 0.001) {
    baseHill = THREE.MathUtils.lerp(baseHill, bench.benchY, bench.weight);
  }

  return micro * (1 - bench.weight * 0.75) + rootHeave + baseHill;
}

registerDefaultTerrainHeightEvaluator(groundHeightAt);

/**
 * Computes surface normal at (x, z) for aligning scattered stones, pebbles, and grass tufts.
 */
export function groundNormalAt(x: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
  const eps = 0.08;
  const hL = groundHeightAt(x - eps, z);
  const hR = groundHeightAt(x + eps, z);
  const hD = groundHeightAt(x, z - eps);
  const hU = groundHeightAt(x, z + eps);
  return out.set(hL - hR, 2 * eps, hD - hU).normalize();
}

export interface TerrainTextures {
  courtyardAlbedo: THREE.Texture;
  courtyardNormal: THREE.Texture;
  courtyardRoughness: THREE.Texture;
  courtyardAO: THREE.Texture;
  grassAlbedo?: THREE.Texture;
  grassNormal?: THREE.Texture;
  grassRoughness?: THREE.Texture;
  chalkOverlay?: THREE.Texture;
}

/**
 * Builds the continuous terrain geometry:
 * 1) High-detail compound terrain (56m x 56m, 104x104 grid) with world-space macro compacted clay variation
 *    on top of 1024x1024 pebble/soil PBR maps + AO cavities, keeping home perimeters clean red murram.
 * 2) High-resolution terraced hillside horizon ring (27.5m -> 162m) with terrace risers & murram road beds.
 * 3) Embedded 3D murram gravel pebbles.
 */
export function buildCompoundTerrain(textures: TerrainTextures): THREE.Group {
  const group = new THREE.Group();
  group.name = 'UgandanCompoundTerrain';

  // 1. Inner High-Resolution Compound & Clean Perimeter Mesh (56m x 56m, 80x80 grid)
  const innerSize = 56;
  const innerSegs = 80;
  const innerGeo = new THREE.PlaneGeometry(innerSize, innerSize, innerSegs, innerSegs);
  innerGeo.rotateX(-Math.PI / 2);

  const pos = innerGeo.attributes.position as THREE.BufferAttribute;
  const uv = innerGeo.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const vegMasks = new Float32Array(pos.count);

  const cCenter = new THREE.Color('#ffffff');
  const cWear = new THREE.Color('#f5dfcd'); // Sunlit compacted dust along court
  const cLeafAO = new THREE.Color('#8e5d46'); // Warm umber leaf-litter shade under mango tree
  const cWallAO = new THREE.Color('#8c604a'); // Warm contact shadow along veranda & brick walls
  const cMeadowTint = new THREE.Color('#e8f4cc'); // Plush sunlit modulation where emerald lawn turf splats
  const cForestFloor = new THREE.Color('#b0cc8c'); // Soft mossy shade under outer canopy trees
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z);
    pos.setY(i, y);

    // Tight 2.35m repeat so pebbles & soil grains stay razor sharp up close
    uv.setXY(i, (x + innerSize * 0.5) / 2.35, (z + innerSize * 0.5) / 2.35);

    tmpColor.copy(cCenter);

    // Worn Sonko footpath strip
    const pitchInfluence =
      Math.exp(-((x - 0.25) * (x - 0.25)) / 3.4) * Math.exp(-((z - 0.35) * (z - 0.35)) / 16.0);
    tmpColor.lerp(cWear, pitchInfluence * 0.42);

    // Mango tree root & organic litter zone around (-5.4, 4.4)
    const dTree = Math.hypot(x - -5.4, z - 4.4);
    if (dTree < 4.6) {
      const treeFactor = Math.pow(1 - dTree / 4.6, 1.45);
      tmpColor.lerp(cLeafAO, treeFactor * 0.58);
    }

    // Veranda foundation contact zone
    if (x < -4.2 && x > -8.6 && z > -6.5 && z < 2.4) {
      const edgeDist = Math.abs(x - -4.5);
      if (edgeDist < 1.35) {
        tmpColor.lerp(cWallAO, (1 - edgeDist / 1.35) * 0.5);
      }
    }

    // Brick wall perimeter shadow/damp base
    const dRightWall = Math.abs(x - 7.6);
    const dBackWall = Math.abs(z - -8.6);
    if (dRightWall < 1.15) {
      tmpColor.lerp(cWallAO, (1 - dRightWall / 1.15) * 0.46);
    }
    if (dBackWall < 1.15) {
      tmpColor.lerp(cWallAO, (1 - dBackWall / 1.15) * 0.46);
    }

    // Keep inner compound & gate threshold swept murram; feather grass organically outside brick walls
    let vegFactor = 0;
    const outEast = x - MAIN_COMPOUND_CLEAN_BOX.maxX;
    const outWest = MAIN_COMPOUND_CLEAN_BOX.minX - x;
    const outNorth = MAIN_COMPOUND_CLEAN_BOX.minZ - z;
    const outSouth = z - MAIN_COMPOUND_CLEAN_BOX.maxZ;
    const outEdge = Math.max(outEast, outWest, outNorth, outSouth);
    if (outEdge > 0) {
      vegFactor = Math.min(1, outEdge / 1.65);
      // Keep gate corridor outside the slatted gate swept murram leading onto village_spine
      const gateDistX = Math.max(
        MAIN_COMPOUND_GATE_CORRIDOR.minX - x,
        x - MAIN_COMPOUND_GATE_CORRIDOR.maxX,
        0
      );
      const gateDistZ = Math.max(
        MAIN_COMPOUND_GATE_CORRIDOR.minZ - z,
        z - MAIN_COMPOUND_GATE_CORRIDOR.maxZ,
        0
      );
      const gateClear = Math.hypot(gateDistX, gateDistZ);
      if (gateClear < 1.35) {
        vegFactor *= THREE.MathUtils.smoothstep(gateClear, 0.2, 1.35);
      }
      // Keep murram road network warm laterite soil
      const roadInfo = distanceToMurramRoad(x, z);
      if (roadInfo.edgeDist < 1.35) {
        vegFactor *= THREE.MathUtils.smoothstep(roadInfo.edgeDist, 0.2, 1.35);
      }
      // Keep neighboring homestead yards clean murram
      const bench = getNeighborhoodBenchGrade(x, z, sampleRawHillCached);
      if (bench.yardWeight > 0) {
        vegFactor *= 1 - bench.yardWeight;
      }
      const deepForest = Math.min(1, Math.max(0, (Math.hypot(x, z) - 16.0) / 10));
      tmpColor.lerp(cMeadowTint, vegFactor * 0.78);
      tmpColor.lerp(cForestFloor, vegFactor * deepForest * 0.30);
    }

    vegMasks[i] = vegFactor;
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  innerGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  innerGeo.setAttribute('aVegMask', new THREE.BufferAttribute(vegMasks, 1));
  innerGeo.setAttribute('uv2', uv);
  innerGeo.computeVertexNormals();

  const innerMat = new THREE.MeshStandardMaterial({
    map: textures.courtyardAlbedo,
    normalMap: textures.courtyardNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: textures.courtyardRoughness,
    roughness: 0.95,
    metalness: 0.02,
    aoMap: textures.courtyardAO,
    aoMapIntensity: 0.58,
    vertexColors: true,
  });

  const weatherWetnessUniform = { value: 0 };
  const hasGrassSplat = Boolean(textures.grassAlbedo && textures.grassNormal);

  // World-space macro breakup + grass turf PBR splatting outside the swept red-murram yard
  innerMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWeatherWetness = weatherWetnessUniform;
    if (hasGrassSplat) {
      shader.uniforms.uGrassAlbedo = { value: textures.grassAlbedo };
      shader.uniforms.uGrassNormal = { value: textures.grassNormal };
    }
    shader.vertexShader =
      `attribute float aVegMask;\nvarying float vVegMask;\nvarying vec3 vMurramWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vVegMask = aVegMask;
        vMurramWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );
    shader.fragmentShader =
      `varying float vVegMask;\nvarying vec3 vMurramWorldPos;\nuniform float uWeatherWetness;\n` +
      (hasGrassSplat ? `uniform sampler2D uGrassAlbedo;\nuniform sampler2D uGrassNormal;\n` : '') +
      GROUND_FBM_GLSL +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          float _kFbm = sFbm3(vMurramWorldPos.xz * 0.16 + vec2(2.3, -4.1));
          float _kDet = sNoise2D(vMurramWorldPos.xz * 0.62 - vec2(1.7, 3.3));
          float compactedZone = smoothstep(0.28, 0.74, _kFbm * 0.68 + _kDet * 0.32);
          vec3 dryOchre = vec3(1.06, 0.98, 0.91);
          vec3 richIronClay = vec3(0.89, 0.80, 0.76);
          diffuseColor.rgb *= mix(dryOchre, richIronClay, compactedZone * 0.56);
          float _kGrassMask = 0.0;
          ${
            hasGrassSplat
              ? `
          float edgeNoise = (_kFbm - 0.5) * 0.24 + (_kDet - 0.5) * 0.14;
          _kGrassMask = clamp(smoothstep(0.06, 0.64, vVegMask + edgeNoise), 0.0, 1.0);
          if (_kGrassMask > 0.01) {
            vec3 grassTurf = texture2D(uGrassAlbedo, vMurramWorldPos.xz * 0.30).rgb;
            grassTurf *= mix(vec3(0.88, 0.96, 0.84), vec3(1.12, 1.12, 0.95), _kFbm * 0.65 + _kDet * 0.35);
            // Warm dark soil rim right along grass/clay border
            float soilBorder = _kGrassMask * (1.0 - _kGrassMask) * 4.0;
            diffuseColor.rgb *= mix(1.0, 0.86, soilBorder * 0.38);
            #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
            grassTurf *= vColor.rgb;
            #endif
            diffuseColor.rgb = mix(diffuseColor.rgb, grassTurf, _kGrassMask);
          }
          `
              : ''
          }
          float dampPatch = smoothstep(0.26, 0.82, _kDet * 0.45 + _kFbm * 0.55);
          float dampMix = uWeatherWetness * mix(0.55, 1.0, dampPatch);
          diffuseColor.rgb *= mix(1.0, 0.66, dampMix);
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          ${
            hasGrassSplat
              ? `
          if (_kGrassMask > 0.02) {
            vec3 gN = texture2D(uGrassNormal, vMurramWorldPos.xz * 0.30).xyz * 2.0 - 1.0;
            normal = normalize(mix(normal, normalize(normal + vec3(gN.x, 0.0, gN.y) * 0.42), _kGrassMask));
          }
          `
              : ''
          }
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor - smoothstep(0.45, 0.85, _kFbm) * 0.12, 0.52, 0.99);
          ${
            hasGrassSplat
              ? `
          roughnessFactor = mix(roughnessFactor, 0.86, _kGrassMask);
          `
              : ''
          }
          float wetSlickSpot = smoothstep(0.36, 0.86, _kFbm * 0.55 + _kDet * 0.45);
          float wetTargetRough = mix(0.48, 0.18, wetSlickSpot);
          roughnessFactor = mix(roughnessFactor, min(roughnessFactor, wetTargetRough), uWeatherWetness);
          `
        );
  };
  innerMat.customProgramCacheKey = () =>
    hasGrassSplat ? 'sonko-murram-grass-splat-v8-opt' : 'sonko-murram-macro-v6-opt';

  const innerMesh = new THREE.Mesh(innerGeo, innerMat);
  innerMesh.name = 'MurramCourtyardGround';
  innerMesh.receiveShadow = true;
  group.add(innerMesh);

  // 2. Seamless Terraced Hills Skirt stitched cleanly along the ±28m square border out to 190m
  //    (eliminates inner/outer mesh overlap & grid seams while preserving organic road & neighbor yard blends)
  const kampalaSkirt = buildRegionalHorizonSkirt({
    name: 'SurroundingKampalaHills',
    bounds: {
      minX: -innerSize * 0.5,
      maxX: innerSize * 0.5,
      minZ: -innerSize * 0.5,
      maxZ: innerSize * 0.5,
    },
    outerRadius: 202,
    angularSegments: 96,
    radialRings: 18,
    heightAt: groundHeightAt,
    normalAt: groundNormalAt,
    vegBlendAt: (x, z) => {
      const dist = Math.hypot(x, z);
      const baseVeg = Math.min(1, Math.max(0, (dist - 16) / 8));
      const bench = getNeighborhoodBenchGrade(x, z, sampleRawHillCached);
      return bench.yardWeight > 0 ? baseVeg * (1 - bench.yardWeight) : baseVeg;
    },
    roadSuppressAt: (x, z) => {
      const roadInfo = distanceToMurramRoad(x, z);
      return roadInfo.edgeDist < 1.5
        ? 1 - THREE.MathUtils.smoothstep(roadInfo.edgeDist, 0.12, 1.5)
        : 0;
    },
    cleanYardZones: NEIGHBORHOOD_COMPOUNDS.map((h) => ({ x: h.x, z: h.z, radius: h.yardRadius })),
    hillsidePatchwork: true,
    dryEarthColor: '#bf7c5b',
    slopeClayColor: '#ad6d4e',
    grassTintColor: '#e2efc4',
    farHazeColor: '#98bc7c',
    murramAlbedo: textures.courtyardAlbedo,
    murramNormal: textures.courtyardNormal,
    grassAlbedo: textures.grassAlbedo,
    grassNormal: textures.grassNormal,
    wetnessUniform: weatherWetnessUniform,
    customCacheKey: hasGrassSplat ? 'sonko-kampala-hills-splat-v6' : 'sonko-kampala-hills-v4',
  });
  const outerMesh = kampalaSkirt.mesh;
  group.add(outerMesh);

  const courtOffsetX = 0.25;
  const courtOffsetZ = 0.35;

  // 3. Embedded 3D Laterite Gravel Pebbles & Hardened Murram Clods (280 instances grounded flush)
  const pebbleGeo = new THREE.DodecahedronGeometry(0.036, 1);
  pebbleGeo.scale(1.25, 0.5, 1.0);
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    normalMap: textures.courtyardNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    roughness: 0.78,
    metalness: 0.04,
  });

  const pebbleCount = 280;
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbles.name = 'EmbeddedMurramPebbles';
  pebbles.castShadow = false;
  pebbles.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const nrm = new THREE.Vector3();
  const cTint = new THREE.Color();

  const hash = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };

  let placed = 0;
  for (let i = 0; i < 420 && placed < pebbleCount; i++) {
    const px = (hash(i * 3 + 1) - 0.5) * 14.8;
    const pz = (hash(i * 3 + 2) - 0.5) * 16.4;
    const inChalkBox = Math.abs(px - courtOffsetX) < 1.15 && Math.abs(pz - courtOffsetZ) < 3.4;
    if (inChalkBox && hash(i * 29) > 0.14) continue;
    if (px < -4.6 && pz > -6.1 && pz < 2.2) continue;

    const py = groundHeightAt(px, pz);
    groundNormalAt(px, pz, nrm);
    const sc = inChalkBox ? 0.32 + hash(i * 7 + 3) * 0.38 : 0.48 + hash(i * 7 + 3) * 1.35;

    dummy.position.set(px, py + 0.004 * sc, pz);
    dummy.quaternion.setFromUnitVectors(up, nrm);
    dummy.rotateY(hash(i * 5 + 4) * Math.PI * 2);
    dummy.scale.set(
      sc * (0.85 + hash(i * 11) * 0.4),
      sc * (0.55 + hash(i * 13) * 0.45),
      sc * (0.85 + hash(i * 17) * 0.4)
    );
    dummy.updateMatrix();
    pebbles.setMatrixAt(placed, dummy.matrix);

    const v = hash(i * 19 + 9);
    if (v < 0.48) {
      cTint.set('#6b331f').lerp(new THREE.Color('#8f4a2e'), hash(i * 23));
    } else if (v < 0.82) {
      cTint.set('#7c6c5d').lerp(new THREE.Color('#9c8c7c'), hash(i * 31));
    } else {
      cTint.set('#bda994');
    }
    pebbles.setColorAt(placed, cTint);
    placed++;
  }
  pebbles.count = placed;
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  pebbles.computeBoundingSphere();
  group.add(pebbles);

  group.userData.__surfaceMaterial = innerMat;
  group.userData.__innerMesh = innerMesh;
  group.userData.__outerMesh = outerMesh;
  group.userData.__pebbles = pebbles;
  group.userData.__defaultTextures = { ...textures };
  group.userData.__hasCustomSurface = false;
  group.userData.__activePlace = 'kampala_compound';
  group.userData.__weatherWetnessUniform = weatherWetnessUniform;
  group.userData.__basePlaceColorHex = '#ffffff';
  group.userData.__basePlaceRoughness = 0.96;
  freezeStaticMatrices(group, true);

  return group;
}

export interface CustomTerrainMaps {
  albedo?: THREE.Texture | null;
  normal?: THREE.Texture | null;
  roughness?: THREE.Texture | null;
  ao?: THREE.Texture | null;
}

function getOrLoadStonePlazaTexture(terrainGroup: THREE.Group, maxAniso: number): THREE.Texture {
  const existing = terrainGroup.userData.__stonePlazaTex as THREE.Texture | undefined;
  if (existing) return existing;

  const tex = new THREE.TextureLoader().load('/assets/textures/veranda_surface.jpg', (loaded) => {
    loaded.wrapS = THREE.RepeatWrapping;
    loaded.wrapT = THREE.RepeatWrapping;
    loaded.colorSpace = THREE.SRGBColorSpace;
    loaded.anisotropy = Math.min(16, Math.max(1, maxAniso));
    loaded.needsUpdate = true;
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(16, Math.max(1, maxAniso));
  terrainGroup.userData.__stonePlazaTex = tex;
  return tex;
}

export function applyWorldTerrainTheme(
  terrainGroup: THREE.Group,
  place: WorldPlaceId,
  maxAnisotropy = 8
): void {
  terrainGroup.userData.__activePlace = place;
  terrainGroup.userData.__themeVersion =
    ((terrainGroup.userData.__themeVersion as number | undefined) ?? 0) + 1;
  terrainGroup.userData.__lastAppliedWetness = undefined;
  const mat = terrainGroup.userData.__surfaceMaterial as THREE.MeshStandardMaterial | undefined;
  const defaults = terrainGroup.userData.__defaultTextures as TerrainTextures | undefined;
  const innerMesh = terrainGroup.userData.__innerMesh as THREE.Mesh | undefined;
  const pebbles = terrainGroup.userData.__pebbles as THREE.InstancedMesh | undefined;
  if (!mat || !defaults) return;

  if (pebbles) {
    pebbles.visible = place === 'kampala_compound';
  }

  // Keep inner terrain exclusive to Kampala Compound (Entebbe, Schoolyard, Ndere & Market build dedicated 72m terrains)
  if (innerMesh) {
    innerMesh.visible = place === 'kampala_compound';
  }

  if (terrainGroup.userData.__hasCustomSurface) {
    return;
  }

  if (place === 'kampala_compound') {
    mat.map = defaults.courtyardAlbedo;
    mat.color.set('#ffffff');
    mat.vertexColors = true;
    mat.roughness = 0.96;
    terrainGroup.userData.__basePlaceColorHex = '#ffffff';
    terrainGroup.userData.__basePlaceRoughness = 0.96;
  } else if (place === 'trading_centre') {
    // Sunlit stone-and-laterite bustling market plaza using uploaded veranda stone texture
    const stoneTex = getOrLoadStonePlazaTexture(terrainGroup, maxAnisotropy);
    mat.map = stoneTex;
    mat.color.set('#b9977a');
    mat.vertexColors = false;
    mat.roughness = 0.88;
    terrainGroup.userData.__basePlaceColorHex = '#b9977a';
    terrainGroup.userData.__basePlaceRoughness = 0.88;
  } else if (place === 'primary_schoolyard') {
    // Lush grass lawn continuous with procedural schoolyard pitches
    mat.map = null;
    mat.color.set('#5c7c41');
    mat.vertexColors = false;
    mat.roughness = 0.95;
    terrainGroup.userData.__basePlaceColorHex = '#5c7c41';
    terrainGroup.userData.__basePlaceRoughness = 0.95;
  } else if (place === 'ndere_festival') {
    // Swept dark festival earth & warm terracotta plaza
    mat.map = defaults.courtyardAlbedo;
    mat.color.set('#6d4d3e');
    mat.vertexColors = false;
    mat.roughness = 0.94;
    terrainGroup.userData.__basePlaceColorHex = '#6d4d3e';
    terrainGroup.userData.__basePlaceRoughness = 0.94;
  } else if (place === 'entebbe_lakeside') {
    mat.map = null;
    mat.color.set('#c9a66b');
    mat.vertexColors = false;
    mat.roughness = 0.92;
    terrainGroup.userData.__basePlaceColorHex = '#c9a66b';
    terrainGroup.userData.__basePlaceRoughness = 0.92;
  }
  mat.needsUpdate = true;
}

const _wetBaseColor = new THREE.Color();
const _wetDarkColor = new THREE.Color('#47352c');

export function getTerrainWetnessCounters(terrainGroup: THREE.Group): {
  calls: number;
  materialWrites: number;
} {
  let c = terrainGroup.userData.__wetnessCounters as
    | { calls: number; materialWrites: number }
    | undefined;
  if (!c) {
    c = { calls: 0, materialWrites: 0 };
    terrainGroup.userData.__wetnessCounters = c;
  }
  return c;
}

export function applyTerrainWeatherWetness(terrainGroup: THREE.Group, wetness: number): void {
  const counters = getTerrainWetnessCounters(terrainGroup);
  counters.calls++;
  const clamped = Math.max(0, Math.min(1, wetness));
  const themeVersion = (terrainGroup.userData.__themeVersion as number | undefined) ?? 0;
  const lastThemeVersion = terrainGroup.userData.__lastAppliedThemeVersion as number | undefined;
  const lastWetness = terrainGroup.userData.__lastAppliedWetness as number | undefined;

  const sameWetness =
    lastWetness !== undefined &&
    (clamped === lastWetness ||
      (clamped !== 0 && clamped !== 1 && Math.abs(clamped - lastWetness) < 1e-4));

  if (lastThemeVersion === themeVersion && sameWetness) {
    return;
  }

  const mat = terrainGroup.userData.__surfaceMaterial as THREE.MeshStandardMaterial | undefined;
  if (!mat) return;

  terrainGroup.userData.__lastAppliedThemeVersion = themeVersion;
  terrainGroup.userData.__lastAppliedWetness = clamped;
  counters.materialWrites++;

  const u = terrainGroup.userData.__weatherWetnessUniform as { value: number } | undefined;
  if (u) {
    u.value = clamped;
  }
  const baseRoughness = (terrainGroup.userData.__basePlaceRoughness as number | undefined) ?? 0.95;
  mat.roughness = THREE.MathUtils.lerp(baseRoughness, Math.min(baseRoughness, 0.42), clamped);

  const activePlace = (terrainGroup.userData.__activePlace as WorldPlaceId) ?? 'kampala_compound';
  if (activePlace !== 'kampala_compound' && !terrainGroup.userData.__hasCustomSurface) {
    const baseHex = (terrainGroup.userData.__basePlaceColorHex as string | undefined) ?? '#ffffff';
    _wetBaseColor.set(baseHex).lerp(_wetDarkColor, clamped * 0.22);
    mat.color.copy(_wetBaseColor);
  }
}

export function applyCompoundTerrainSurface(terrainGroup: THREE.Group, maps: CustomTerrainMaps | null) {
  const mat = terrainGroup.userData.__surfaceMaterial as THREE.MeshStandardMaterial | undefined;
  const defaults = terrainGroup.userData.__defaultTextures as TerrainTextures | undefined;
  if (!mat || !defaults) return;

  terrainGroup.userData.__themeVersion =
    ((terrainGroup.userData.__themeVersion as number | undefined) ?? 0) + 1;
  terrainGroup.userData.__lastAppliedWetness = undefined;

  if (!maps) {
    terrainGroup.userData.__hasCustomSurface = false;
    mat.map = defaults.courtyardAlbedo;
    mat.normalMap = defaults.courtyardNormal;
    mat.roughnessMap = defaults.courtyardRoughness;
    mat.aoMap = defaults.courtyardAO;
    mat.needsUpdate = true;
    const place = (terrainGroup.userData.__activePlace as WorldPlaceId) ?? 'kampala_compound';
    applyWorldTerrainTheme(terrainGroup, place);
    return;
  }

  terrainGroup.userData.__hasCustomSurface = true;
  mat.map = maps.albedo ?? defaults.courtyardAlbedo;
  mat.normalMap = maps.normal ?? defaults.courtyardNormal;
  mat.roughnessMap = maps.roughness ?? defaults.courtyardRoughness;
  mat.aoMap = maps.ao ?? defaults.courtyardAO;
  mat.color.set('#ffffff');
  terrainGroup.userData.__basePlaceColorHex = '#ffffff';
  terrainGroup.userData.__basePlaceRoughness = 0.94;
  mat.needsUpdate = true;
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  buildRegionalHorizonSkirt,
  GROUND_FBM_GLSL,
  regionalRollingHillsY,
  registerPlaceHeightEvaluator,
} from './environmentFoundation';
import { CompoundTextureLibrary } from './pbrTextures';
import { buildGrassCoverField } from './proceduralBiomeCover';
import { groundHeightAt } from './terrain';
import {
  buildInstancedPawpawTrees,
  buildOptimizedBananaGroves,
  buildUgandanEcosystemLayer,
  FloraPlacement,
} from './ugandanFlora';
import { batchStaticGroupByMaterial, freezeStaticMatrices } from './staticBatching';

export interface TradingCentreRig {
  group: THREE.Group;
  update: (elapsed: number, wetness: number, camPos?: THREE.Vector3) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoiseTile(u: number, v: number, freq: number, seed: number): number {
  const fx = u * freq;
  const fy = v * freq;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2D(ix, iy, freq, seed);
  const b = hash2D(ix + 1, iy, freq, seed);
  const c = hash2D(ix, iy + 1, freq, seed);
  const d = hash2D(ix + 1, iy + 1, freq, seed);
  return a + (b - a) * sx + (c + (d - c) * sx - (a + (b - a) * sx)) * sy;
}

function fbmTile(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += smoothNoiseTile(u, v, freq, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function buildNormalFromHeight(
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

function buildRoughnessFromField(
  field: Float32Array,
  w: number,
  h: number,
  maxAniso: number
): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = Math.max(0, Math.min(255, Math.round(field[i] * 255)));
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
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

/**
 * Weathered Ugandan Tarmac + Red-Murram Roadside Dust + Tire-Track Polish PBR Set
 */
function buildAsphaltRoadTextures(maxAniso: number) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size; // across road width
    const shoulderMask = Math.max(0, 1 - Math.min(v, 1 - v) * 7.5);
    const tireTrack =
      Math.exp(-Math.pow((v - 0.34) / 0.08, 2)) + Math.exp(-Math.pow((v - 0.66) / 0.08, 2));
    for (let x = 0; x < size; x++) {
      const u = x / size; // along road length
      const agg = smoothNoiseTile(u * 4, v * 2, 72, 311);
      const patch = fbmTile(u * 2, v, 8, 3, 337);
      const crackSig = Math.abs(fbmTile(u * 2, v, 10, 3, 373) - 0.5);
      const crack = crackSig < 0.014 ? (0.014 - crackSig) * 35 : 0;

      const idxPix = y * size + x;
      height[idxPix] = agg * 0.48 + patch * 0.36 - crack * 0.55;
      rough[idxPix] = THREE.MathUtils.clamp(
        0.84 - tireTrack * 0.24 + shoulderMask * 0.14 + crack * 0.15,
        0.46,
        0.97
      );

      let r = 64 + (agg - 0.5) * 28 + (patch - 0.5) * 20;
      let g = 60 + (agg - 0.5) * 26 + (patch - 0.5) * 18;
      let b = 57 + (agg - 0.5) * 24 + (patch - 0.5) * 16;

      // Subtle faded broken yellow center line (v near 0.5)
      if (Math.abs(v - 0.5) < 0.016 && (u * 3) % 1 < 0.48) {
        r = r * 0.45 + 196 * 0.55;
        g = g * 0.45 + 158 * 0.55;
        b = b * 0.45 + 72 * 0.55;
      }

      // Red laterite murram dust blown onto road shoulders
      const dustMix = Math.min(0.88, shoulderMask * (0.65 + patch * 0.35));
      if (dustMix > 0.02) {
        r = r * (1 - dustMix) + 142 * dustMix;
        g = g * (1 - dustMix) + 84 * dustMix;
        b = b * (1 - dustMix) + 56 * dustMix;
      }

      if (crack > 0.08) {
        r *= 0.6;
        g *= 0.6;
        b *= 0.6;
      }

      const idx = idxPix * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const albedoMap = new THREE.CanvasTexture(canvas);
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  albedoMap.needsUpdate = true;

  return {
    albedoMap,
    normalMap: buildNormalFromHeight(height, size, size, 3.6, maxAniso),
    roughnessMap: buildRoughnessFromField(rough, size, size, maxAniso),
  };
}

/**
 * Woven Burlap Posho/Maize Grain Sack Texture Set
 */
function buildBurlapTextures(maxAniso: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = Math.sin(u * Math.PI * 64) * 0.5 + 0.5;
      const weft = Math.sin(v * Math.PI * 64) * 0.5 + 0.5;
      const weave = warp * 0.5 + weft * 0.5;
      const dirt = fbmTile(u, v, 8, 3, 419);
      height[y * size + x] = weave * 0.7 + dirt * 0.3;

      const stripe = Math.abs(v - 0.5) < 0.06 ? 1 : 0;
      const r = stripe ? 148 : 168 + (weave - 0.5) * 32 - dirt * 22;
      const g = stripe ? 52 : 138 + (weave - 0.5) * 28 - dirt * 20;
      const b = stripe ? 38 : 96 + (weave - 0.5) * 22 - dirt * 16;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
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
    normalMap: buildNormalFromHeight(height, size, size, 3.0, maxAniso),
  };
}

/**
 * Hand-Painted Ugandan Duka Shopfront Signboard Texture
 */
function buildShopSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  textHex: string,
  maxAniso: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 144;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, w, 14);
  ctx.fillRect(0, h - 14, w, 14);

  // Subtle sun-fade / dust mottling
  for (let i = 0; i < 220; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(90,50,25,0.07)';
    ctx.fillRect(hash(i * 7) * w, hash(i * 11) * h, 10 + hash(i * 3) * 18, 6 + hash(i * 5) * 10);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textHex;
  ctx.font = '800 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(title, w * 0.5, h * 0.42);
  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = accentHex;
  ctx.fillText(subtitle, w * 0.5, h * 0.72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

export function tradingGroundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const roadZone = Math.abs(z + 10.9) < 5.5
    ? 1 - THREE.MathUtils.smoothstep(Math.abs(z + 10.9), 2.8, 5.5)
    : 0;

  let localY: number;
  if (z < -7.6) {
    localY = groundHeightAt(x, -7.6) * 0.2;
  } else if (r <= 11.5) {
    return groundHeightAt(x, z);
  } else {
    const edge = Math.min(1, (r - 11.5) / 14);
    localY = groundHeightAt(x, z) * (1 - edge * 0.72);
  }

  // Smoothly blend outer peri-urban edges (beyond r > 22m) into gentle surrounding Kampala valley hills
  const outerRamp = THREE.MathUtils.smoothstep(r, 22, 42);
  if (outerRamp <= 0.0001) return localY;
  const valleyHill = regionalRollingHillsY(x, z, 28, 0.74) * (1 - roadZone * 0.85);
  return THREE.MathUtils.lerp(localY, localY * 0.25 + valleyHill, outerRamp);
}

registerPlaceHeightEvaluator('trading_centre', tradingGroundHeightAt);

export function buildTradingCentreEnvironment(options: {
  textures: CompoundTextureLibrary;
  isSoftwareGl: boolean;
  shadowsEnabled: () => boolean;
  maxAnisotropy: number;
}): TradingCentreRig {
  const group = new THREE.Group();
  group.name = 'TradingCentreEnvironment';
  const staticBatchGroup = new THREE.Group();
  staticBatchGroup.name = 'TradingCentreStaticProps';
  group.add(staticBatchGroup);

  const trackedGeos = new Set<THREE.BufferGeometry>();
  const trackedMats = new Set<THREE.Material>();
  const trackedTexs = new Set<THREE.Texture>();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.add(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.add(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    trackedTexs.add(t);
    return t;
  };

  const shadowsActive = () => !options.isSoftwareGl && options.shadowsEnabled();
  const aniso = Math.min(4, Math.max(1, options.maxAnisotropy));

  const asphaltTex = buildAsphaltRoadTextures(aniso);
  trackTex(asphaltTex.albedoMap);
  trackTex(asphaltTex.normalMap);
  trackTex(asphaltTex.roughnessMap);

  const burlapTex = buildBurlapTextures(aniso);
  trackTex(burlapTex.albedoMap);
  trackTex(burlapTex.normalMap);

  // Clone base library PBR maps with crisp shopfront tiling
  const plasterMap = trackTex(options.textures.plasterAlbedo.clone());
  plasterMap.repeat.set(2.0, 1.0);
  plasterMap.needsUpdate = true;
  const plasterNorm = trackTex(options.textures.plasterNormal.clone());
  plasterNorm.repeat.set(2.0, 1.0);
  plasterNorm.needsUpdate = true;

  const brickMap = trackTex(options.textures.brickAlbedo.clone());
  brickMap.repeat.set(2.8, 1.3);
  brickMap.needsUpdate = true;
  const brickNorm = trackTex(options.textures.brickNormal.clone());
  brickNorm.repeat.set(2.8, 1.3);
  brickNorm.needsUpdate = true;
  const brickRough = trackTex(options.textures.brickRoughness.clone());
  brickRough.repeat.set(2.8, 1.3);
  brickRough.needsUpdate = true;

  const mabatiMap = trackTex(options.textures.mabatiAlbedo.clone());
  mabatiMap.repeat.set(3.2, 1.6);
  mabatiMap.needsUpdate = true;
  const mabatiNorm = trackTex(options.textures.mabatiNormal.clone());
  mabatiNorm.repeat.set(3.2, 1.6);
  mabatiNorm.needsUpdate = true;
  const mabatiRough = trackTex(options.textures.mabatiRoughness.clone());
  mabatiRough.repeat.set(3.2, 1.6);
  mabatiRough.needsUpdate = true;

  // =========================================================================
  // 1. SEAMLESS MARKET PLAZA PBR GROUND + ASPHALT ROAD + CURB (72m x 72m)
  // =========================================================================
  const groundSize = 72;
  const groundSegs = 64;
  const groundGeo = trackGeo(new THREE.PlaneGeometry(groundSize, groundSize, groundSegs, groundSegs));
  groundGeo.rotateX(-Math.PI / 2);

  const gPos = groundGeo.attributes.position as THREE.BufferAttribute;
  const gUv = groundGeo.attributes.uv as THREE.BufferAttribute;
  const gCols = new Float32Array(gPos.count * 3);
  const cPlaza = new THREE.Color('#c79f84');
  const cWear = new THREE.Color('#d8b89e');
  const cStallAO = new THREE.Color('#7a5946');
  const cTmp = new THREE.Color();

  const stallPads: Array<[number, number, number]> = [
    [-4.45, -1.1, 1.65],
    [-4.65, 2.85, 1.65],
    [5.15, -1.65, 1.65],
    [0.35, -6.15, 1.9],
    [-4.15, -5.1, 1.45],
    [5.05, 2.55, 1.45],
    [-3.3, 2.1, 0.95],
    [4.1, 1.85, 0.95],
  ];

  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i);
    const z = gPos.getZ(i);
    gPos.setY(i, tradingGroundHeightAt(x, z));
    gUv.setXY(i, (x + groundSize * 0.5) / 2.4, (z + groundSize * 0.5) / 2.4);

    cTmp.copy(cPlaza);
    const centerPath = Math.exp(-((x - 0.25) * (x - 0.25)) / 5.5) * Math.exp(-((z - 0.1) * (z - 0.1)) / 24.0);
    cTmp.lerp(cWear, centerPath * 0.45);

    for (const [sx, sz, rad] of stallPads) {
      const d = Math.hypot(x - sx, z - sz);
      if (d < rad) {
        cTmp.lerp(cStallAO, (1 - d / rad) * 0.55);
      }
    }
    if (Math.abs(z - -8.1) < 1.1) {
      cTmp.lerp(cStallAO, 0.32);
    }

    gCols[i * 3] = cTmp.r;
    gCols[i * 3 + 1] = cTmp.g;
    gCols[i * 3 + 2] = cTmp.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gCols, 3));
  groundGeo.setAttribute('uv2', gUv);
  groundGeo.computeVertexNormals();

  const wetnessUniform = { value: 0 };
  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: options.textures.murramAlbedo,
      normalMap: options.textures.murramNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: options.textures.murramRoughness,
      roughness: 0.9,
      metalness: 0.02,
      aoMap: options.textures.murramAO,
      aoMapIntensity: 0.68,
      vertexColors: true,
    })
  );
  groundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWeatherWetness = wetnessUniform;
    shader.uniforms.uGrassAlbedo = { value: options.textures.grassAlbedo };
    shader.uniforms.uGrassNormal = { value: options.textures.grassNormal };
    shader.vertexShader =
      `varying vec3 vTradeWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vTradeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );
    shader.fragmentShader =
      `
      varying vec3 vTradeWorldPos;
      uniform float uWeatherWetness;
      uniform sampler2D uGrassAlbedo;
      uniform sampler2D uGrassNormal;

      ` +
      GROUND_FBM_GLSL +
      `
      float tradingGrassMaskAt(vec3 wp, float warp) {
        float outSide = smoothstep(10.6, 14.2, abs(wp.x) + warp * 0.85);
        float outSouth = smoothstep(7.4, 10.8, wp.z + warp * 0.85);
        float outNorth = smoothstep(13.2, 16.2, -wp.z + warp * 0.75);
        float rawMask = clamp(max(outSide, max(outSouth, outNorth)), 0.0, 1.0);
        // Keep the East-West tarmac avenue (-13.3 .. -9.2) clear
        float roadClear = 1.0 - smoothstep(1.5, 2.4, abs(wp.z + 11.1));
        return rawMask * (1.0 - roadClear);
      }
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          float _tFbm = sFbm3(vTradeWorldPos.xz * 0.16 + vec2(3.4, -2.1));
          float _tDet = sNoise2D(vTradeWorldPos.xz * 0.65 - vec2(1.8, 4.7));
          diffuseColor.rgb *= mix(vec3(0.90, 0.86, 0.83), vec3(1.08, 1.04, 0.99), _tFbm * 0.62 + _tDet * 0.38);
          float _tGrassMask = tradingGrassMaskAt(vTradeWorldPos, (_tFbm - 0.5) * 2.1 + (_tDet - 0.5) * 1.1);
          if (_tGrassMask > 0.01) {
            vec3 tgTurf = texture2D(uGrassAlbedo, vTradeWorldPos.xz * 0.28).rgb *
              mix(vec3(0.86, 0.91, 0.78), vec3(1.12, 1.07, 0.92), _tFbm);
            diffuseColor.rgb = mix(diffuseColor.rgb, tgTurf, _tGrassMask * 0.94);
          }
          float dampMask = smoothstep(0.26, 0.84, _tFbm * 0.55 + _tDet * 0.45);
          diffuseColor.rgb *= mix(1.0, 0.66, uWeatherWetness * mix(0.55, 1.0, dampMask));
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          if (_tGrassMask > 0.02) {
            vec3 tgN = texture2D(uGrassNormal, vTradeWorldPos.xz * 0.28).xyz * 2.0 - 1.0;
            normal = normalize(mix(normal, normalize(normal + vec3(tgN.x, 0.0, tgN.y) * 0.55), _tGrassMask));
          }
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.85, _tGrassMask);
          roughnessFactor = mix(roughnessFactor, mix(0.42, 0.16, _tFbm), uWeatherWetness);
          `
        );
  };
  groundMat.customProgramCacheKey = () => 'trading-centre-plaza-grass-v4-opt';

  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.name = 'TradingCentreGround';
  groundMesh.userData.__skipStaticBatch = true;
  groundMesh.userData.__noCastShadow = true;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Seamless Peri-Urban Valley Horizon Skirt stitched cleanly to Trading Centre's ±36m border out to 190m
  const tradingSkirt = buildRegionalHorizonSkirt({
    name: 'TradingCentreValleySkirt',
    bounds: { minX: -36, maxX: 36, minZ: -36, maxZ: 36, centerX: 0, centerZ: 0 },
    outerRadius: 190,
    angularSegments: 88,
    radialRings: 16,
    heightAt: tradingGroundHeightAt,
    vegBlendAt: (x, z) => {
      // Keep the East-West avenue shoulder earth warm murram transitioning out along z = -10.9
      const dRoad = Math.abs(z + 10.9);
      return dRoad < 3.6 ? THREE.MathUtils.smoothstep(dRoad, 1.8, 3.6) : 0.94;
    },
    roadSuppressAt: (x, z) => {
      const dRoad = Math.abs(z + 10.9);
      return dRoad < 3.2 ? (1 - THREE.MathUtils.smoothstep(dRoad, 1.6, 3.2)) * 0.85 : 0;
    },
    dryEarthColor: '#b98365',
    slopeClayColor: '#a76e52',
    grassTintColor: '#f5f7e2',
    farHazeColor: '#9fb484',
    murramAlbedo: options.textures.murramAlbedo,
    murramNormal: options.textures.murramNormal,
    grassAlbedo: options.textures.grassAlbedo,
    grassNormal: options.textures.grassNormal,
    wetnessUniform,
    customCacheKey: 'sonko-trading-skirt-v1',
  });
  trackGeo(tradingSkirt.geometry);
  trackMat(tradingSkirt.material);
  tradingSkirt.mesh.userData.__skipStaticBatch = true;
  tradingSkirt.mesh.userData.__noCastShadow = true;
  tradingSkirt.mesh.userData.__noReceiveShadow = true;
  group.add(tradingSkirt.mesh);

  // Weathered Asphalt Avenue along rear (z ~ -10.9), extending across corridor & tapering smoothly into murram shoulders
  const roadAlbedo = trackTex(asphaltTex.albedoMap.clone());
  roadAlbedo.repeat.set(16.0, 1.0);
  roadAlbedo.needsUpdate = true;
  const roadNorm = trackTex(asphaltTex.normalMap.clone());
  roadNorm.repeat.set(16.0, 1.0);
  roadNorm.needsUpdate = true;
  const roadRough = trackTex(asphaltTex.roughnessMap.clone());
  roadRough.repeat.set(16.0, 1.0);
  roadRough.needsUpdate = true;

  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: roadAlbedo,
      normalMap: roadNorm,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: roadRough,
      roughness: 0.85,
      metalness: 0.04,
      transparent: true,
    })
  );
  roadMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWeatherWetness = wetnessUniform;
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
      `varying vec3 vRoadWorldPos;\nuniform float uWeatherWetness;\n` +
      GROUND_FBM_GLSL +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          float roadEdgeN = sNoise2D(vRoadWorldPos.xz * 0.45);
          // Feathered murram shoulder transition at road ends (|x| > 36m) & roadside dust lip
          float endFade = 1.0 - smoothstep(38.0, 62.0, abs(vRoadWorldPos.x) + (roadEdgeN - 0.5) * 4.0);
          float sideFade = 1.0 - smoothstep(2.15, 2.7, abs(vRoadWorldPos.z + 10.9) + (roadEdgeN - 0.5) * 0.35);
          diffuseColor.a *= clamp(endFade * sideFade, 0.0, 1.0);
          diffuseColor.rgb *= mix(1.0, 0.62, uWeatherWetness);
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.18, uWeatherWetness);
          `
        );
  };
  roadMat.customProgramCacheKey = () => 'trading-asphalt-wet-feather-v2';

  const roadGeo = trackGeo(new THREE.PlaneGeometry(128, 5.5, 64, 4));
  roadGeo.rotateX(-Math.PI / 2);
  const rPos = roadGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const rx = rPos.getX(i);
    const rz = rPos.getZ(i) - 10.9;
    rPos.setXYZ(i, rx, tradingGroundHeightAt(rx, rz) + 0.025, rz);
  }
  roadGeo.computeVertexNormals();
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.userData.__skipStaticBatch = true;
  roadMesh.userData.__noCastShadow = true;
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Segmented Weathered Concrete Sidewalk Curb along z = -8.1
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8f8276',
      normalMap: options.textures.murramNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  const curbGeo = trackGeo(new THREE.BoxGeometry(2.35, 0.16, 0.46));
  for (let cx = -18; cx <= 18; cx += 2.42) {
    const block = new THREE.Mesh(curbGeo, curbMat);
    block.position.set(cx, tradingGroundHeightAt(cx, -8.1) + 0.05, -8.1);
    block.rotation.y = (hash(cx * 7) - 0.5) * 0.02;
    block.receiveShadow = true;
    block.castShadow = true;
    staticBatchGroup.add(block);
  }

  // Roadside Utility Pole + Overhead Cables grounded to local elevation
  const timberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: options.textures.timberAlbedo,
      normalMap: options.textures.timberNormal,
      roughness: 0.82,
      metalness: 0.02,
    })
  );
  const wireMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1b1d20', roughness: 0.55 }));
  for (const px of [-9.4, 9.6]) {
    const pyBase = tradingGroundHeightAt(px, -8.3);
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 6.4, 10)), timberMat);
    pole.position.set(px, pyBase + 3.12, -8.3);
    pole.castShadow = true;
    staticBatchGroup.add(pole);

    const xArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.1, 1.35)), timberMat);
    xArm.position.set(px, pyBase + 5.92, -8.3);
    xArm.userData.__noCastShadow = true;
    staticBatchGroup.add(xArm);
  }
  for (const dz of [-0.45, 0.45]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-9.4, 6.02, -8.3 + dz),
      new THREE.Vector3(0.1, 5.45, -8.3 + dz),
      new THREE.Vector3(9.6, 6.02, -8.3 + dz),
    ]);
    const wire = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 18, 0.012, 5, false)), wireMat);
    wire.userData.__noCastShadow = true;
    staticBatchGroup.add(wire);
  }

  // =========================================================================
  // 2. PHOTOREALISTIC UGANDAN DUKA SHOPFRONTS (PBR Brick, Plaster, Mabati, Signs)
  // =========================================================================
  const brickMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: brickMap,
      normalMap: brickNorm,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: brickRough,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const concretePlinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#766f68',
      normalMap: options.textures.murramNormal,
      roughness: 0.9,
    })
  );
  const splashSkirtMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a3829',
      roughness: 0.94,
    })
  );
  const casementMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#272b2f', roughness: 0.45, metalness: 0.72 })
  );
  const shopGlassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b262e', roughness: 0.12, metalness: 0.2 })
  );
  const dukaWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plasterMap,
      normalMap: plasterNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
    })
  );
  const dukaRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: mabatiMap,
      normalMap: mabatiNorm,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: mabatiRough,
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.58,
      metalness: 0.68,
      side: THREE.DoubleSide,
    })
  );
  const dukaDoorMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: options.textures.timberAlbedo,
      color: '#2b5978',
      roughness: 0.68,
    })
  );

  interface DukaSpec {
    x: number;
    z: number;
    rotY: number;
    wallTint: string;
    roofTint: string;
    useBrickBody?: boolean;
    title: string;
    subtitle: string;
    signBg: string;
    signAccent: string;
    signText: string;
  }

  const buildMarketDuka = (spec: DukaSpec) => {
    const duka = new THREE.Group();
    duka.name = 'TradingCentreDuka';
    const gy = tradingGroundHeightAt(spec.x, spec.z);
    duka.position.set(spec.x, gy, spec.z);
    duka.rotation.y = spec.rotY;

    // Concrete foundation slab & step
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.1, 0.34, 4.9)), concretePlinthMat);
    plinth.position.set(0, 0.12, 0.5);
    plinth.receiveShadow = true;
    plinth.castShadow = true;
    duka.add(plinth);

    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.14, 0.42)), concretePlinthMat);
    step.position.set(0, 0.04, 3.08);
    step.userData.__noCastShadow = true;
    duka.add(step);

    // Main masonry wall (either weathered painted plaster or kiln brick)
    const body = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(4.7, 3.05, 3.55)),
      spec.useBrickBody ? brickMat : dukaWallMat
    );
    if (!spec.useBrickBody) body.userData.__bakeTintHex = spec.wallTint;
    body.position.set(0, 0.29 + 1.525, -0.1);
    body.castShadow = true;
    body.receiveShadow = true;
    duka.add(body);

    // Rain-splash mud band along bottom wall
    const skirt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.74, 0.28, 3.59)), splashSkirtMat);
    skirt.position.set(0, 0.29 + 0.14, -0.1);
    skirt.userData.__noCastShadow = true;
    duka.add(skirt);

    // Corner masonry pilasters framing shopfront facade
    const pilasterGeo = trackGeo(new THREE.BoxGeometry(0.24, 3.08, 0.22));
    for (const px of [-2.28, 2.28]) {
      const pil = new THREE.Mesh(pilasterGeo, concretePlinthMat);
      pil.position.set(px, 0.29 + 1.54, 1.62);
      pil.castShadow = true;
      duka.add(pil);
    }

    // Stepped shopfront parapet band cleanly framing wall top above awning
    const parapet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.84, 0.32, 0.16)), concretePlinthMat);
    parapet.position.set(0, 3.44, 1.65);
    parapet.castShadow = true;
    duka.add(parapet);

    // Corrugated Mabati roof (cleared cleanly above wall top) + slanted front veranda canopy
    const mainRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.06, 4.15)), dukaRoofMat);
    mainRoof.userData.__bakeTintHex = spec.roofTint;
    mainRoof.position.set(0, 3.58, -0.05);
    mainRoof.rotation.x = 0.08;
    mainRoof.castShadow = true;
    mainRoof.receiveShadow = true;
    duka.add(mainRoof);

    const awning = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.05, 0.05, 1.55)), dukaRoofMat);
    awning.userData.__bakeTintHex = spec.roofTint;
    awning.position.set(0, 2.52, 2.38);
    awning.rotation.x = 0.24;
    awning.castShadow = true;
    duka.add(awning);

    // Timber veranda posts, front fascia beam & rainwater downpipe
    const postGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.065, 2.15, 8));
    for (const px of [-2.25, 2.25]) {
      const post = new THREE.Mesh(postGeo, timberMat);
      post.position.set(px, 0.29 + 1.075, 2.82);
      post.castShadow = true;
      duka.add(post);
    }
    const fascia = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.05, 0.18, 0.08)), timberMat);
    fascia.position.set(0, 2.38, 2.98);
    fascia.userData.__noCastShadow = true;
    duka.add(fascia);

    const downpipe = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 2.25, 8)),
      casementMat
    );
    downpipe.position.set(2.42, 1.38, 2.88);
    downpipe.userData.__noCastShadow = true;
    duka.add(downpipe);

    // Wooden shop door w/ transom vent + barred casement window
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.02, 2.08, 0.08)), dukaDoorMat);
    door.position.set(-1.1, 0.29 + 1.04, 1.69);
    door.userData.__noCastShadow = true;
    duka.add(door);

    const lockBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.08, 0.045, 0.05)), casementMat);
    lockBar.position.set(-1.1, 1.18, 1.74);
    lockBar.userData.__noCastShadow = true;
    duka.add(lockBar);

    const winPane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.25, 0.98)), shopGlassMat);
    winPane.position.set(1.05, 0.29 + 1.48, 1.69);
    winPane.userData.__noCastShadow = true;
    duka.add(winPane);
    for (const wx of [0.43, 1.05, 1.67]) {
      const mullion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.045, 1.02, 0.07)), casementMat);
      mullion.position.set(wx, 0.29 + 1.48, 1.71);
      mullion.userData.__noCastShadow = true;
      duka.add(mullion);
    }
    for (const wy of [1.55, 1.77, 1.99]) {
      const bar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.26, 0.025, 0.05)), casementMat);
      bar.position.set(1.05, wy, 1.72);
      bar.userData.__noCastShadow = true;
      duka.add(bar);
    }

    // Hand-Painted Ugandan Duka Signboard mounted cleanly onto veranda fascia beam (zero awning clipping!)
    const signTex = trackTex(
      buildShopSignTexture(spec.title, spec.subtitle, spec.signBg, spec.signAccent, spec.signText, aniso)
    );
    const signBoard = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.65, 0.62, 0.08)),
      trackMat(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.66 }))
    );
    signBoard.position.set(0, 2.74, 3.04);
    signBoard.castShadow = true;
    duka.add(signBoard);

    staticBatchGroup.add(duka);
  };

  buildMarketDuka({
    x: -9.8,
    z: -4.4,
    rotY: Math.PI * 0.44,
    wallTint: '#f2e0c4',
    roofTint: '#a6533c',
    title: 'KIKANDWA STORES',
    subtitle: 'GENERAL MERCHANDISE • COLD SODAS',
    signBg: '#164e3f',
    signAccent: '#f5b82e',
    signText: '#ffffff',
  });
  buildMarketDuka({
    x: 10.2,
    z: -4.1,
    rotY: -Math.PI * 0.44,
    wallTint: '#d8e3d2',
    roofTint: '#94a3a8',
    useBrickBody: true,
    title: 'MUKASA HARDWARE',
    subtitle: 'CEMENT • MABATI • FARM TOOLS',
    signBg: '#8c231c',
    signAccent: '#f7d154',
    signText: '#fff8ec',
  });
  buildMarketDuka({
    x: -9.9,
    z: 4.5,
    rotY: Math.PI * 0.54,
    wallTint: '#edd8b9',
    roofTint: '#b85a3a',
    title: 'KYEBANDO TELECOM',
    subtitle: 'MOBILE MONEY • AIRTIME • AGENTS',
    signBg: '#e8a81c',
    signAccent: '#132842',
    signText: '#141820',
  });
  buildMarketDuka({
    x: 10.4,
    z: 4.9,
    rotY: -Math.PI * 0.54,
    wallTint: '#e3dcd0',
    roofTint: '#7a8a90',
    title: 'NALONGO PRODUCE',
    subtitle: 'MATOOKE • POSHO • BEANS',
    signBg: '#1d4d2c',
    signAccent: '#e8c448',
    signText: '#ffffff',
  });

  // =========================================================================
  // 3. WOVEN BURLAP GRAIN SACKS, CARGO BICYCLE & FORAGING HENS (Zero 404s)
  // =========================================================================
  const burlapMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: burlapTex.albedoMap,
      normalMap: burlapTex.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughness: 0.94,
    })
  );
  const sackGeo = trackGeo(new THREE.SphereGeometry(0.24, 14, 12));
  sackGeo.scale(1.0, 1.48, 0.82);

  const sackSpots = [
    { x: -3.75, z: -0.35, rotY: 0.3, tilt: 0.14 },
    { x: -3.98, z: -0.68, rotY: -0.4, tilt: -0.1 },
    { x: 4.55, z: -1.15, rotY: 0.8, tilt: 0.12 },
    { x: 4.78, z: -1.48, rotY: 0.1, tilt: -0.08 },
    { x: -3.85, z: 3.15, rotY: -0.6, tilt: 0.1 },
  ];
  for (const sp of sackSpots) {
    const sack = new THREE.Mesh(sackGeo, burlapMat);
    sack.position.set(sp.x, tradingGroundHeightAt(sp.x, sp.z) + 0.28, sp.z);
    sack.rotation.set(sp.tilt, sp.rotY, sp.tilt * 0.6);
    sack.castShadow = true;
    sack.receiveShadow = true;
    staticBatchGroup.add(sack);
  }

  // Procedural East African Cargo Bicycle ("Black Mamba" + wooden rack) near (4.1, 4.6)
  const bike = new THREE.Group();
  bike.name = 'TradingCentreCargoBike';
  const bikeX = 4.1;
  const bikeZ = 4.6;
  bike.position.set(bikeX, tradingGroundHeightAt(bikeX, bikeZ), bikeZ);
  bike.rotation.y = -0.82;
  bike.rotation.x = 0.09; // propped slightly on kickstand

  const bikeFrameMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b2024', roughness: 0.38, metalness: 0.78 })
  );
  const tireMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1e1c1a', roughness: 0.88 }));
  const rimMat = trackMat(new THREE.MeshStandardMaterial({ color: '#bfc5cb', roughness: 0.28, metalness: 0.85 }));

  const wheelGeo = trackGeo(new THREE.TorusGeometry(0.32, 0.032, 8, 22));
  const rimGeo = trackGeo(new THREE.TorusGeometry(0.285, 0.012, 6, 20));
  for (const wx of [-0.52, 0.52]) {
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.position.set(wx, 0.35, 0);
    tire.castShadow = true;
    bike.add(tire);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.position.set(wx, 0.35, 0);
    rim.userData.__noCastShadow = true;
    bike.add(rim);
  }
  const addTube = (p1: THREE.Vector3, p2: THREE.Vector3, rad = 0.016) => {
    const dist = p1.distanceTo(p2);
    const mesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(rad, rad, dist, 6)),
      bikeFrameMat
    );
    mesh.position.copy(p1).lerp(p2, 0.5);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      p2.clone().sub(p1).normalize()
    );
    mesh.castShadow = true;
    bike.add(mesh);
  };
  addTube(new THREE.Vector3(-0.52, 0.35, 0), new THREE.Vector3(-0.08, 0.36, 0));
  addTube(new THREE.Vector3(-0.08, 0.36, 0), new THREE.Vector3(-0.22, 0.78, 0));
  addTube(new THREE.Vector3(-0.22, 0.78, 0), new THREE.Vector3(0.38, 0.78, 0));
  addTube(new THREE.Vector3(-0.08, 0.36, 0), new THREE.Vector3(0.38, 0.78, 0));
  addTube(new THREE.Vector3(0.34, 0.96, 0), new THREE.Vector3(0.52, 0.35, 0));
  // Rear cargo rack + saddle + handlebars
  const rack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.03, 0.24)), bikeFrameMat);
  rack.position.set(-0.46, 0.72, 0);
  rack.userData.__noCastShadow = true;
  bike.add(rack);
  const saddle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.05, 0.14)), timberMat);
  saddle.position.set(-0.24, 0.85, 0);
  saddle.userData.__noCastShadow = true;
  bike.add(saddle);
  const handlebar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.44, 6)), rimMat);
  handlebar.rotation.x = Math.PI / 2;
  handlebar.position.set(0.34, 0.96, 0);
  handlebar.userData.__noCastShadow = true;
  bike.add(handlebar);
  staticBatchGroup.add(bike);

  // Procedural Foraging Market Hens
  const hens: Array<{ grp: THREE.Group; phase: number; baseRotY: number }> = [];
  const henWhiteMat = trackMat(new THREE.MeshStandardMaterial({ color: '#d9cbb6', roughness: 0.85 }));
  const henBrownMat = trackMat(new THREE.MeshStandardMaterial({ color: '#8f4729', roughness: 0.85 }));
  const beakMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e59f24', roughness: 0.55 }));
  const combMat = trackMat(new THREE.MeshStandardMaterial({ color: '#b5241c', roughness: 0.72 }));

  const henSpots = [
    { x: 3.6, z: -3.2, rotY: -1.2, brown: true },
    { x: 4.15, z: -3.55, rotY: 0.65, brown: false },
    { x: -3.8, z: -2.9, rotY: 1.85, brown: true },
  ];
  henSpots.forEach((hs, idx) => {
    const hGrp = new THREE.Group();
    hGrp.userData.__skipStaticBatch = true;
    hGrp.userData.__dynamicMatrix = true;
    const gy = tradingGroundHeightAt(hs.x, hs.z);
    hGrp.position.set(hs.x, gy, hs.z);
    hGrp.rotation.y = hs.rotY;

    const fMat = hs.brown ? henBrownMat : henWhiteMat;
    const body = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.13, 10, 8)), fMat);
    body.scale.set(0.85, 0.88, 1.28);
    body.position.set(0, 0.2, 0);
    body.castShadow = true;
    hGrp.add(body);

    const head = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.065, 8, 8)), fMat);
    head.position.set(0, 0.34, 0.14);
    head.userData.__noCastShadow = true;
    hGrp.add(head);

    const beak = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.022, 0.055, 6)), beakMat);
    beak.rotation.x = Math.PI * 0.5;
    beak.position.set(0, 0.33, 0.21);
    beak.userData.__noCastShadow = true;
    hGrp.add(beak);

    const comb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.04, 0.055)), combMat);
    comb.position.set(0, 0.4, 0.14);
    comb.userData.__noCastShadow = true;
    hGrp.add(comb);

    for (const lx of [-0.04, 0.04]) {
      const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 5)), beakMat);
      leg.position.set(lx, 0.06, 0);
      leg.userData.__noCastShadow = true;
      hGrp.add(leg);
    }
    group.add(hGrp);
    hens.push({ grp: hGrp, phase: idx * 2.1, baseRotY: hs.rotY });
  });

  // =========================================================================
  // 4. INSTANCED MATOOKE GROVES, PAWPAWS, DUKA FLORA & ROADSIDE VEGETATION
  // =========================================================================
  const bananaStemMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#5b6b34', roughness: 0.8 })
  );

  const tradingBananaGroves = buildOptimizedBananaGroves({
    clumps: [
      { x: -8.6, z: -7.2, seed: 901, scale: 0.94, rotY: 0.3 },
      { x: 8.8, z: -7.1, seed: 902, scale: 0.94, rotY: 2.2 },
      { x: -12.6, z: 0.1, seed: 903, scale: 0.9, rotY: 1.1 },
      { x: 12.8, z: 0.4, seed: 904, scale: 0.92, rotY: 2.7 },
    ],
    heightAt: tradingGroundHeightAt,
    textures: options.textures,
    isSoftwareGl: options.isSoftwareGl,
    shadowsEnabled: shadowsActive(),
    namePrefix: 'TradingCentreMatookeGroves',
  });
  group.add(tradingBananaGroves.group);

  const tradingPawpaws = buildInstancedPawpawTrees({
    trees: [
      { x: -11.8, z: -2.0, height: 3.1, seed: 911 },
      { x: 12.0, z: -1.6, height: 3.25, seed: 912 },
      { x: 12.4, z: 7.4, height: 3.0, seed: 913 },
    ],
    heightAt: tradingGroundHeightAt,
    maxAnisotropy: options.maxAnisotropy,
    isSoftwareGl: options.isSoftwareGl,
    shadowsEnabled: shadowsActive(),
    namePrefix: 'TradingCentrePawpawTrees',
  });
  group.add(tradingPawpaws.group);

  const tradingFloraSpots: FloraPlacement[] = [
    // Ornamental Bougainvillea & Hibiscus beside duka corners & behind wooden kiosks
    { species: 'bougainvillea', x: -7.5, z: -6.8, scale: 1.08 },
    { species: 'bougainvillea', x: 7.8, z: -6.8, scale: 1.06 },
    { species: 'bougainvillea', x: -8.1, z: 6.9, scale: 1.1 },
    { species: 'bougainvillea', x: 8.4, z: 7.2, scale: 1.08 },
    { species: 'hibiscus', x: -11.4, z: -6.4, scale: 1.02 },
    { species: 'hibiscus', x: 11.4, z: -6.2, scale: 1.02 },
    { species: 'hibiscus', x: -7.9, z: 0.15, scale: 0.96 },
    // Aloe vera planters beside verandah steps & utility poles
    { species: 'aloe', x: -9.05, z: -7.8, scale: 0.85 },
    { species: 'aloe', x: 9.25, z: -7.8, scale: 0.85 },
    { species: 'aloe', x: -6.85, z: 2.35, scale: 0.82 },
    { species: 'aloe', x: 7.6, z: 2.75, scale: 0.84 },
    // Broadleaf & ferns shaded under rear banana clumps
    { species: 'fern', x: -8.3, z: -6.7, scale: 0.85 },
    { species: 'broadleaf', x: -9.1, z: -6.9, scale: 0.92 },
    { species: 'fern', x: 8.5, z: -6.7, scale: 0.85 },
    { species: 'broadleaf', x: 9.2, z: -6.8, scale: 0.92 },
  ];

  // Outer tarmac shoulder lantana & roadside bush hedgerows (north edge z ~ -14.2..-16.5)
  for (let i = 0; i < 16; i++) {
    const rx = -18 + i * 2.4 + (hash(i * 11) - 0.5) * 0.9;
    const rz = -14.1 - hash(i * 17) * 2.2;
    tradingFloraSpots.push({
      species: i % 3 === 0 ? 'lantana' : 'wildBush',
      x: rx,
      z: rz,
      scale: 0.92 + hash(i * 23) * 0.45,
    });
  }

  // Under-tree ferns, fallen leaves & dry twigs beneath the 4 outer Trading Centre oaks
  for (const [ox, oz] of [
    [-12.4, -9.8],
    [12.6, -9.5],
    [-12.2, 8.8],
    [11.8, 8.6],
  ]) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + ox * 0.2;
      const rad = 0.85 + (k % 2) * 0.75;
      tradingFloraSpots.push({
        species: k < 2 ? (k === 0 ? 'fern' : 'wildBush') : k === 2 ? 'fallenLeaves' : 'fallenTwig',
        x: ox + Math.cos(a) * rad,
        z: oz + Math.sin(a) * rad,
        scale: 0.95 + (k % 2) * 0.25,
      });
    }
  }

  const tradingFloraLayer = buildUgandanEcosystemLayer({
    name: 'TradingCentreUgandanFlora',
    placements: tradingFloraSpots,
    heightAt: tradingGroundHeightAt,
    maxAnisotropy: options.maxAnisotropy,
    isSoftwareGl: options.isSoftwareGl,
    shadowsEnabled: shadowsActive(),
    textures: options.textures,
    chunkByQuadrant: true,
    castShadowsOnShrubs: false,
  });
  group.add(tradingFloraLayer.group);

  const tradingGrassCarpet = buildGrassCoverField({
    seed: 202651,
    isSoftwareGl: options.isSoftwareGl,
    receiveShadow: false,
    heightAt: tradingGroundHeightAt,
    fadeStartM: 34,
    fadeEndM: 52,
    softwareDensityScale: 0.3,
    minTallGrassRadius: 15.0,
    customExclude: (x, z) => {
      if (Math.abs(x) < 11.4 && z > -9.2 && z < 8.4) return true;
      if (z > -13.6 && z < -8.8) return true; // Keep asphalt road & shop fronts clear
      return false;
    },
    boxes: [
      {
        minX: -30,
        maxX: -11.4,
        minZ: -26,
        maxZ: 24,
        count: 950,
        variantWeights: [0.18, 0.36, 0.26, 0.1, 0.04, 0.0, 0.06],
        minScale: 0.9,
        maxScale: 1.48,
        drynessBias: 0.3,
      },
      {
        minX: 11.4,
        maxX: 30,
        minZ: -26,
        maxZ: 24,
        count: 950,
        variantWeights: [0.18, 0.36, 0.26, 0.1, 0.04, 0.0, 0.06],
        minScale: 0.9,
        maxScale: 1.48,
        drynessBias: 0.3,
      },
      {
        minX: -28,
        maxX: 28,
        minZ: -28,
        maxZ: -13.7,
        count: 700,
        variantWeights: [0.14, 0.32, 0.3, 0.12, 0.06, 0.0, 0.06],
        minScale: 0.95,
        maxScale: 1.55,
        drynessBias: 0.32,
      },
      {
        minX: -22,
        maxX: 22,
        minZ: 8.6,
        maxZ: 24,
        count: 550,
        variantWeights: [0.18, 0.36, 0.26, 0.1, 0.04, 0.0, 0.06],
        minScale: 0.92,
        maxScale: 1.48,
        drynessBias: 0.3,
      },
    ],
  });
  group.add(tradingGrassCarpet.group);

  // =========================================================================
  // 5. PROCEDURAL MARKET STALLS, KIOSKS, CRATES, MATOOKE & ROADSIDE VEHICLES
  // =========================================================================
  const buildCanvasStripeTexture = (primaryHex: string, stripeHex: string) => {
    const w = 128;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = primaryHex;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = stripeHex;
    for (let x = 0; x < w; x += 32) {
      ctx.fillRect(x, 0, 14, h);
    }
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(40,25,15,0.08)';
      ctx.fillRect(hash(i * 5) * w, hash(i * 9) * h, 10, 6);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    return trackTex(tex);
  };

  const buildMatatuBodyTexture = () => {
    const w = 256;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ebe6da';
    ctx.fillRect(0, 0, w, h);
    // Iconic Kampala taxi blue checkered beltline band
    ctx.fillStyle = '#18549c';
    ctx.fillRect(0, h * 0.44, w, h * 0.22);
    ctx.fillStyle = '#f4f1ea';
    for (let x = 0; x < w; x += 16) {
      ctx.fillRect(x, h * 0.51, 8, h * 0.08);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = aniso;
    tex.needsUpdate = true;
    return trackTex(tex);
  };

  const produceRedMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c43222', roughness: 0.42 }));
  const produceOrangeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#de7d1e', roughness: 0.52 }));
  const produceGreenMat = trackMat(new THREE.MeshStandardMaterial({ color: '#4f7f29', roughness: 0.54 }));
  const produceRipeBananaMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e6b828', roughness: 0.48 }));
  const jerrycanMat = trackMat(new THREE.MeshStandardMaterial({ color: '#e0a91f', roughness: 0.36 }));
  const basketMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: options.textures.reedMatAlbedo,
      normalMap: options.textures.reedMatNormal,
      roughness: 0.9,
    })
  );
  const produceSphereGeo = trackGeo(new THREE.SphereGeometry(0.068, 8, 7));
  const bowlGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.16, 0.12, 12));
  const jerryGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.36, 0.18));

  const addProducePile = (
    parent: THREE.Group,
    px: number,
    py: number,
    pz: number,
    pMat: THREE.Material
  ) => {
    const bowl = new THREE.Mesh(bowlGeo, basketMat);
    bowl.position.set(px, py + 0.06, pz);
    parent.add(bowl);
    for (let k = 0; k < 7; k++) {
      const ang = (k / 6) * Math.PI * 2;
      const rad = k === 6 ? 0 : 0.1;
      const item = new THREE.Mesh(produceSphereGeo, pMat);
      item.position.set(px + Math.cos(ang) * rad, py + 0.13 + (k === 6 ? 0.04 : 0), pz + Math.sin(ang) * rad);
      parent.add(item);
    }
  };

  const buildMarketStall = (
    sx: number,
    sz: number,
    rotY: number,
    width: number,
    primaryHex: string,
    stripeHex: string
  ) => {
    const stall = new THREE.Group();
    stall.name = 'TradingCentreMarketStall';
    const gy = tradingGroundHeightAt(sx, sz);
    stall.position.set(sx, gy, sz);
    stall.rotation.y = rotY;

    const depth = 1.45;
    const hw = width * 0.5;
    const hd = depth * 0.5;

    // 4 timber corner posts (front slightly taller for forward rain slope)
    const postFGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 2.38, 7));
    const postBGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 2.08, 7));
    for (const px of [-hw + 0.08, hw - 0.08]) {
      const pf = new THREE.Mesh(postFGeo, timberMat);
      pf.position.set(px, 1.19, hd - 0.08);
      pf.castShadow = true;
      stall.add(pf);

      const pb = new THREE.Mesh(postBGeo, timberMat);
      pb.position.set(px, 1.04, -hd + 0.08);
      pb.castShadow = true;
      stall.add(pb);
    }

    // Timber counter table + lower storage shelf
    const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width, 0.07, depth - 0.18)), timberMat);
    counter.position.set(0, 0.84, 0);
    counter.castShadow = true;
    counter.receiveShadow = true;
    stall.add(counter);

    const skirtBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width - 0.12, 0.42, 0.04)), timberMat);
    skirtBoard.position.set(0, 0.58, hd - 0.1);
    skirtBoard.userData.__noCastShadow = true;
    stall.add(skirtBoard);

    const lowerShelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width - 0.18, 0.05, depth - 0.36)), timberMat);
    lowerShelf.position.set(0, 0.3, 0);
    lowerShelf.userData.__noCastShadow = true;
    stall.add(lowerShelf);

    // Striped tarpaulin awning canopy + side valance
    const canopyMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: buildCanvasStripeTexture(primaryHex, stripeHex),
        roughness: 0.86,
        side: THREE.DoubleSide,
      })
    );
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(width + 0.42, 0.04, depth + 0.65)), canopyMat);
    roof.position.set(0, 2.26, 0.08);
    roof.rotation.x = 0.18;
    roof.castShadow = true;
    roof.receiveShadow = true;
    stall.add(roof);

    // Display produce bowls & cooking oil jerrycans
    const slots = Math.max(2, Math.floor(width / 0.72));
    const pMats = [produceRedMat, produceOrangeMat, produceGreenMat, produceRipeBananaMat];
    for (let i = 0; i < slots; i++) {
      const ox = -hw + 0.42 + (i / Math.max(1, slots - 1)) * (width - 0.84);
      addProducePile(stall, ox, 0.875, 0.14, pMats[i % pMats.length]);
    }
    const jCan = new THREE.Mesh(jerryGeo, jerrycanMat);
    jCan.position.set(-hw + 0.32, 0.2, hd - 0.26);
    jCan.userData.__noCastShadow = true;
    stall.add(jCan);

    staticBatchGroup.add(stall);
  };

  buildMarketStall(-4.45, -1.1, Math.PI * 0.44, 2.55, '#b64228', '#ede0cc');
  buildMarketStall(-4.65, 2.85, Math.PI * 0.54, 2.45, '#256047', '#f0dec2');
  buildMarketStall(5.15, -1.65, -Math.PI * 0.46, 2.55, '#1f4f75', '#e9d6b3');
  buildMarketStall(0.35, -6.15, 0, 3.35, '#c97f26', '#f6ead2');

  const kioskDarkIntMat = trackMat(new THREE.MeshStandardMaterial({ color: '#17191c', roughness: 0.9 }));
  const crateBlueMat = trackMat(new THREE.MeshStandardMaterial({ color: '#1f4f94', roughness: 0.56 }));
  const crateRedMat = trackMat(new THREE.MeshStandardMaterial({ color: '#b52924', roughness: 0.56 }));
  const crateBoxGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.28, 0.32));

  // Roadside Beverage & Mobile Money Kiosks
  const buildRoadsideKiosk = (
    kx: number,
    kz: number,
    rotY: number,
    bodyHex: string,
    title: string,
    subtitle: string,
    signBg: string,
    signAccent: string
  ) => {
    const kiosk = new THREE.Group();
    kiosk.name = 'TradingCentreKiosk';
    const gy = tradingGroundHeightAt(kx, kz);
    kiosk.position.set(kx, gy, kz);
    kiosk.rotation.y = rotY;

    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 0.14, 1.85)), concretePlinthMat);
    plinth.position.y = 0.07;
    plinth.receiveShadow = true;
    plinth.userData.__noCastShadow = true;
    kiosk.add(plinth);

    // Lower solid cabin + side/back walls around serving window
    const lowerWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 1.05, 1.62)), dukaWallMat);
    lowerWall.userData.__bakeTintHex = bodyHex;
    lowerWall.position.set(0, 0.66, 0);
    lowerWall.castShadow = true;
    lowerWall.receiveShadow = true;
    kiosk.add(lowerWall);

    const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 1.2, 0.2)), dukaWallMat);
    backWall.userData.__bakeTintHex = bodyHex;
    backWall.position.set(0, 1.78, -0.71);
    backWall.castShadow = true;
    kiosk.add(backWall);

    for (const sx of [-0.88, 0.88]) {
      const sideWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 1.2, 1.62)), dukaWallMat);
      sideWall.userData.__bakeTintHex = bodyHex;
      sideWall.position.set(sx, 1.78, 0);
      sideWall.castShadow = true;
      kiosk.add(sideWall);
    }

    const headerWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 0.38, 0.14)), dukaWallMat);
    headerWall.userData.__bakeTintHex = bodyHex;
    headerWall.position.set(0, 2.19, 0.74);
    headerWall.userData.__noCastShadow = true;
    kiosk.add(headerWall);

    // Dark interior cavity + serving hatch security bars + timber ledge
    const darkInt = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.62, 0.85)), kioskDarkIntMat);
    darkInt.position.set(0, 1.6, 0.72);
    darkInt.userData.__noCastShadow = true;
    kiosk.add(darkInt);

    const counterLedge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.98, 0.06, 0.38)), timberMat);
    counterLedge.position.set(0, 1.19, 0.86);
    counterLedge.userData.__noCastShadow = true;
    kiosk.add(counterLedge);

    for (let b = -0.6; b <= 0.6; b += 0.3) {
      const bar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.025, 0.84, 0.025)), casementMat);
      bar.position.set(b, 1.6, 0.78);
      bar.userData.__noCastShadow = true;
      kiosk.add(bar);
    }

    // Sloped corrugated mabati roof
    const roof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.35, 0.06, 2.25)), dukaRoofMat);
    roof.userData.__bakeTintHex = '#88949a';
    roof.position.set(0, 2.48, 0.08);
    roof.rotation.x = 0.12;
    roof.castShadow = true;
    kiosk.add(roof);

    // Signboard above hatch
    const kSignTex = trackTex(
      buildShopSignTexture(title, subtitle, signBg, signAccent, '#ffffff', aniso)
    );
    const kSign = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.86, 0.42, 0.06)),
      trackMat(new THREE.MeshStandardMaterial({ map: kSignTex, roughness: 0.62 }))
    );
    kSign.position.set(0, 2.22, 0.84);
    kSign.userData.__noCastShadow = true;
    kiosk.add(kSign);

    // Stacked plastic beverage crates beside kiosk
    for (let c = 0; c < 2; c++) {
      const cr = new THREE.Mesh(crateBoxGeo, c === 0 ? crateRedMat : crateBlueMat);
      cr.position.set(1.16, 0.14 + c * 0.28, 0.32);
      cr.rotation.y = c * 0.12;
      cr.userData.__noCastShadow = true;
      kiosk.add(cr);
    }

    staticBatchGroup.add(kiosk);
  };

  buildRoadsideKiosk(
    -4.15,
    -5.1,
    Math.PI * 0.25,
    '#b8382c',
    'COLD SODAS',
    'WATER • JUICE • SNACKS',
    '#8f1c16',
    '#ffd24c'
  );
  buildRoadsideKiosk(
    5.05,
    2.55,
    -Math.PI * 0.58,
    '#e3ae1e',
    'MOBILE MONEY',
    'DEPOSIT • WITHDRAW • DATA',
    '#142b47',
    '#f5c42e'
  );

  // Slatted Wooden Produce Crates
  const buildWoodenCrate = (cx: number, cz: number, rotY: number) => {
    const crate = new THREE.Group();
    crate.name = 'TradingCentreWoodenCrate';
    crate.position.set(cx, tradingGroundHeightAt(cx, cz), cz);
    crate.rotation.y = rotY;

    const postG = trackGeo(new THREE.BoxGeometry(0.05, 0.48, 0.05));
    for (const [px, pz] of [
      [-0.26, -0.2],
      [0.26, -0.2],
      [-0.26, 0.2],
      [0.26, 0.2],
    ]) {
      const p = new THREE.Mesh(postG, timberMat);
      p.position.set(px, 0.24, pz);
      p.userData.__noCastShadow = true;
      crate.add(p);
    }
    const slatFBGeo = trackGeo(new THREE.BoxGeometry(0.58, 0.1, 0.025));
    const slatLRGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.1, 0.46));
    for (const sy of [0.09, 0.24, 0.39]) {
      for (const sz of [-0.21, 0.21]) {
        const s = new THREE.Mesh(slatFBGeo, timberMat);
        s.position.set(0, sy, sz);
        s.userData.__noCastShadow = true;
        crate.add(s);
      }
      for (const sx of [-0.27, 0.27]) {
        const s = new THREE.Mesh(slatLRGeo, timberMat);
        s.position.set(sx, sy, 0);
        s.userData.__noCastShadow = true;
        crate.add(s);
      }
    }
    const floorBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.03, 0.42)), timberMat);
    floorBoard.position.y = 0.03;
    floorBoard.userData.__noCastShadow = true;
    crate.add(floorBoard);

    // Mound of fresh green & golden mangoes inside crate
    for (let i = 0; i < 6; i++) {
      const item = new THREE.Mesh(produceSphereGeo, i % 2 === 0 ? produceOrangeMat : produceGreenMat);
      item.position.set(((i % 3) - 1) * 0.14, 0.36 + (i >= 3 ? 0.06 : 0), (Math.floor(i / 3) - 0.5) * 0.16);
      item.userData.__noCastShadow = true;
      crate.add(item);
    }

    staticBatchGroup.add(crate);
  };

  buildWoodenCrate(-3.3, 2.0, 0.25);
  buildWoodenCrate(-3.55, 2.62, -0.3);
  buildWoodenCrate(4.1, 1.85, 0.6);

  // Fresh Matooke & Ripe Banana Bunches on Woven Mats
  const buildBananaBunchDisplay = (bx: number, bz: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.name = 'TradingCentreBananaBunch';
    grp.position.set(bx, tradingGroundHeightAt(bx, bz), bz);
    grp.rotation.y = rotY;

    const matDisk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.48, 0.5, 0.025, 16)), basketMat);
    matDisk.position.y = 0.012;
    matDisk.receiveShadow = true;
    matDisk.userData.__noCastShadow = true;
    grp.add(matDisk);

    // Central rachis stalk tilted gracefully
    const stalk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.045, 0.68, 7)), bananaStemMat);
    stalk.position.set(0, 0.34, 0);
    stalk.rotation.z = 0.14;
    stalk.userData.__noCastShadow = true;
    grp.add(stalk);

    const fingerBase = new THREE.CapsuleGeometry(0.024, 0.11, 4, 6);
    const greenFingers: THREE.BufferGeometry[] = [];
    const ripeFingers: THREE.BufferGeometry[] = [];
    const fMat4 = new THREE.Matrix4();
    const fEuler = new THREE.Euler();
    const fQuat = new THREE.Quaternion();
    const fPos = new THREE.Vector3();
    const fScl = new THREE.Vector3(1, 1, 1);

    for (let tier = 0; tier < 4; tier++) {
      const yTier = 0.16 + tier * 0.12;
      const fingers = 7;
      for (let f = 0; f < fingers; f++) {
        const ang = (f / fingers) * Math.PI * 2 + tier * 0.45;
        const fg = fingerBase.clone();
        fPos.set(Math.cos(ang) * 0.095, yTier, Math.sin(ang) * 0.095);
        fEuler.set(0, -ang, 0.85);
        fQuat.setFromEuler(fEuler);
        fMat4.compose(fPos, fQuat, fScl);
        fg.applyMatrix4(fMat4);
        if (tier === 3) ripeFingers.push(fg);
        else greenFingers.push(fg);
      }
    }
    fingerBase.dispose();

    const mergedGreen = trackGeo(mergeGeometries(greenFingers, false));
    for (const g of greenFingers) g.dispose();
    const mergedRipe = trackGeo(mergeGeometries(ripeFingers, false));
    for (const g of ripeFingers) g.dispose();

    grp.add(new THREE.Mesh(mergedGreen, produceGreenMat));
    grp.add(new THREE.Mesh(mergedRipe, produceRipeBananaMat));

    staticBatchGroup.add(grp);
  };

  buildBananaBunchDisplay(-3.2, -0.45, 0.4);
  buildBananaBunchDisplay(3.95, -0.7, -0.75);

  // Procedural Ugandan Roadside Vehicles along Asphalt Avenue
  const tireMatV = trackMat(new THREE.MeshStandardMaterial({ color: '#1b1d1f', roughness: 0.88 }));
  const rimMatV = trackMat(new THREE.MeshStandardMaterial({ color: '#bcc4cc', roughness: 0.28, metalness: 0.82 }));
  const glassMatV = trackMat(
    new THREE.MeshStandardMaterial({ color: '#17232b', roughness: 0.08, metalness: 0.32 })
  );
  const bumperMatV = trackMat(new THREE.MeshStandardMaterial({ color: '#26282b', roughness: 0.68 }));
  const headLampMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#f2f0df', emissive: '#ffe9b0', emissiveIntensity: 0.06, roughness: 0.2 })
  );
  const tailLampMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#9e1c1c', emissive: '#781111', emissiveIntensity: 0.05, roughness: 0.3 })
  );
  const shadowPatchMat = trackMat(
    new THREE.MeshBasicMaterial({ color: '#141210', transparent: true, opacity: 0.44, depthWrite: false })
  );

  const vTireGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 16));
  vTireGeo.rotateX(Math.PI * 0.5);
  const vRimGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.23, 12));
  vRimGeo.rotateX(Math.PI * 0.5);

  const addVehicleWheels = (
    veh: THREE.Group,
    wheelBaseHalfX: number,
    trackHalfZ: number,
    wheelRadScale = 1
  ) => {
    for (const wx of [-wheelBaseHalfX, wheelBaseHalfX]) {
      for (const wz of [-trackHalfZ, trackHalfZ]) {
        const tire = new THREE.Mesh(vTireGeo, tireMatV);
        tire.position.set(wx, 0.32 * wheelRadScale, wz);
        tire.scale.setScalar(wheelRadScale);
        veh.add(tire);
        const rim = new THREE.Mesh(vRimGeo, rimMatV);
        rim.position.set(wx, 0.32 * wheelRadScale, wz);
        rim.scale.setScalar(wheelRadScale);
        veh.add(rim);
      }
    }
  };

  // 1) Kampala Matatu Minibus Taxi at (-5.2, -10.5)
  const buildMatatuTaxi = () => {
    const taxi = new THREE.Group();
    taxi.name = 'TradingCentreMatatuTaxi';
    taxi.position.set(-5.2, tradingGroundHeightAt(-5.2, -10.5) + 0.025, -10.5);
    taxi.rotation.y = Math.PI * 0.5;

    const shadow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.7, 2.0)), shadowPatchMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    shadow.userData.__noCastShadow = true;
    shadow.userData.__noReceiveShadow = true;
    taxi.add(shadow);

    const matatuBodyMat = trackMat(
      new THREE.MeshStandardMaterial({ map: buildMatatuBodyTexture(), roughness: 0.34, metalness: 0.14 })
    );
    const body = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.35, 1.56, 1.72)), matatuBodyMat);
    body.position.set(0, 1.06, 0);
    body.castShadow = false;
    body.userData.__noCastShadow = true;
    body.receiveShadow = true;
    taxi.add(body);

    // Nose & windshield
    const nose = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.92, 1.68)), matatuBodyMat);
    nose.position.set(2.26, 0.76, 0);
    nose.userData.__noCastShadow = true;
    taxi.add(nose);

    const windshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.62, 1.54)), glassMatV);
    windshield.position.set(2.14, 1.48, 0);
    windshield.rotation.z = 0.28;
    windshield.userData.__noCastShadow = true;
    taxi.add(windshield);

    // Side passenger windows
    for (const sz of [-0.865, 0.865]) {
      const sideGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.35, 0.56, 0.04)), glassMatV);
      sideGlass.position.set(-0.22, 1.44, sz);
      sideGlass.userData.__noCastShadow = true;
      taxi.add(sideGlass);
    }

    // Bumpers & lamps
    for (const bx of [2.46, -2.18]) {
      const bmp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.2, 1.76)), bumperMatV);
      bmp.position.set(bx, 0.38, 0);
      bmp.userData.__noCastShadow = true;
      taxi.add(bmp);
    }
    for (const lz of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.16, 0.24)), headLampMat);
      hl.position.set(2.48, 0.74, lz);
      hl.userData.__noCastShadow = true;
      taxi.add(hl);
      const tl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.22, 0.18)), tailLampMat);
      tl.position.set(-2.18, 0.84, lz);
      tl.userData.__noCastShadow = true;
      taxi.add(tl);
    }

    // Roof luggage carrier + lashed burlap bundle
    const rackFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.08, 1.45)), bumperMatV);
    rackFrame.position.set(-0.3, 1.9, 0);
    rackFrame.userData.__noCastShadow = true;
    taxi.add(rackFrame);
    const cargo = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.28, 0.95)), burlapMat);
    cargo.position.set(-0.45, 2.04, 0);
    cargo.userData.__noCastShadow = true;
    taxi.add(cargo);

    // Side wing mirrors & luggage rack rails
    for (const mz of [-0.94, 0.94]) {
      const mirror = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.16, 0.08)), bumperMatV);
      mirror.position.set(1.96, 1.24, mz);
      mirror.userData.__noCastShadow = true;
      taxi.add(mirror);
    }

    addVehicleWheels(taxi, 1.38, 0.84, 1.04);
    staticBatchGroup.add(taxi);
  };
  buildMatatuTaxi();

  const carPaintMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.24,
      metalness: 0.58,
    })
  );

  // 2) Silver Family MPV / Station Wagon at (1.4, -10.75)
  const buildRoadsideCar = (
    cx: number,
    cz: number,
    rotY: number,
    paintHex: string,
    isWagon: boolean
  ) => {
    const car = new THREE.Group();
    car.name = isWagon ? 'TradingCentreMPV' : 'TradingCentreCoupe';
    car.position.set(cx, tradingGroundHeightAt(cx, cz) + 0.025, cz);
    car.rotation.y = rotY;

    const shadow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.5, 1.95)), shadowPatchMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.015;
    shadow.userData.__noCastShadow = true;
    shadow.userData.__noReceiveShadow = true;
    car.add(shadow);

    const lowerBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.25, 0.64, 1.72)), carPaintMat);
    lowerBody.userData.__bakeTintHex = paintHex;
    lowerBody.position.set(0, 0.58, 0);
    lowerBody.userData.__noCastShadow = true;
    lowerBody.receiveShadow = true;
    car.add(lowerBody);

    const cabinLen = isWagon ? 2.55 : 1.95;
    const cabinX = isWagon ? -0.38 : -0.18;
    const cabinH = isWagon ? 0.62 : 0.48;
    const cabin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(cabinLen, cabinH, 1.52)), carPaintMat);
    cabin.userData.__bakeTintHex = paintHex;
    cabin.position.set(cabinX, 0.9 + cabinH * 0.5, 0);
    cabin.userData.__noCastShadow = true;
    car.add(cabin);

    const sideWin = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(cabinLen - 0.18, cabinH - 0.12, 1.55)),
      glassMatV
    );
    sideWin.position.set(cabinX, 0.9 + cabinH * 0.48, 0);
    sideWin.userData.__noCastShadow = true;
    car.add(sideWin);

    const fWindshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, cabinH * 0.95, 1.44)), glassMatV);
    fWindshield.position.set(cabinX + cabinLen * 0.5 + 0.12, 0.9 + cabinH * 0.45, 0);
    fWindshield.rotation.z = 0.55;
    fWindshield.userData.__noCastShadow = true;
    car.add(fWindshield);

    const rWindshield = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, cabinH * 0.92, 1.42)), glassMatV);
    rWindshield.position.set(cabinX - cabinLen * 0.5 - 0.1, 0.9 + cabinH * 0.45, 0);
    rWindshield.rotation.z = isWagon ? -0.25 : -0.62;
    rWindshield.userData.__noCastShadow = true;
    car.add(rWindshield);

    for (const mz of [-0.88, 0.88]) {
      const mirror = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.1, 0.12)), carPaintMat);
      mirror.userData.__bakeTintHex = paintHex;
      mirror.position.set(cabinX + cabinLen * 0.42, 0.96, mz);
      mirror.userData.__noCastShadow = true;
      car.add(mirror);
    }

    for (const bx of [2.14, -2.14]) {
      const bmp = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, 0.2, 1.74)), bumperMatV);
      bmp.position.set(bx, 0.36, 0);
      bmp.userData.__noCastShadow = true;
      car.add(bmp);
    }
    for (const lz of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.14, 0.28)), headLampMat);
      hl.position.set(2.14, 0.64, lz);
      hl.userData.__noCastShadow = true;
      car.add(hl);
      const tl = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.14, 0.28)), tailLampMat);
      tl.position.set(-2.14, 0.66, lz);
      tl.userData.__noCastShadow = true;
      car.add(tl);
    }

    addVehicleWheels(car, 1.32, 0.84, 0.95);
    staticBatchGroup.add(car);
  };

  buildRoadsideCar(1.4, -10.75, Math.PI * 0.5, '#b6c0c8', true);
  buildRoadsideCar(6.4, -11.1, -Math.PI * 0.5, '#7a2026', false);

  // Roadside Shade Parasols beside Mobile Money & Beverage Kiosks (iconic Ugandan trading centre detail)
  const addMarketUmbrella = (ux: number, uz: number, hexA: string, hexB: string) => {
    const umb = new THREE.Group();
    umb.name = 'TradingCentreShadeUmbrella';
    umb.position.set(ux, tradingGroundHeightAt(ux, uz), uz);

    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 2.35, 8)), casementMat);
    pole.position.y = 1.15;
    pole.userData.__noCastShadow = true;
    umb.add(pole);

    const dome = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(1.18, 0.44, 8)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: buildCanvasStripeTexture(hexA, hexB),
          roughness: 0.78,
          side: THREE.DoubleSide,
        })
      )
    );
    dome.position.y = 2.28;
    dome.castShadow = true;
    umb.add(dome);

    // Timber market vendor stool tucked under umbrella
    const stoolTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 10)), timberMat);
    stoolTop.position.set(0.28, 0.42, 0.15);
    stoolTop.userData.__noCastShadow = true;
    umb.add(stoolTop);
    const stoolLeg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.12, 0.42, 8)), timberMat);
    stoolLeg.position.set(0.28, 0.21, 0.15);
    stoolLeg.userData.__noCastShadow = true;
    umb.add(stoolLeg);

    staticBatchGroup.add(umb);
  };
  addMarketUmbrella(4.35, 3.85, '#e8a81c', '#18365c');
  addMarketUmbrella(-4.2, -6.5, '#b82a22', '#f2eadc');

  batchStaticGroupByMaterial(staticBatchGroup, {
    trackedGeos,
    namePrefix: 'TradingCentreStatic',
  });

  let lastWetness = -1;
  const update = (elapsed: number, wetness: number, camPos?: THREE.Vector3) => {
    if (wetness !== lastWetness) {
      lastWetness = wetness;
      wetnessUniform.value = wetness;
    }
    if (!camPos || camPos.x * camPos.x + camPos.z * camPos.z < 40 * 40) {
      for (const h of hens) {
        const peck = Math.max(0, Math.sin(elapsed * 2.8 + h.phase));
        h.grp.rotation.x = peck * 0.32;
        h.grp.rotation.y = h.baseRotY + Math.sin(elapsed * 0.7 + h.phase) * 0.28;
      }
    }
  };

  const setShadowsEnabled = (enabled: boolean) => {
    const active = !options.isSoftwareGl && enabled;
    const subRigRoots = new Set<THREE.Object3D>([
      tradingBananaGroves.group,
      tradingPawpaws.group,
      tradingFloraLayer.group,
      tradingGrassCarpet.group,
    ]);
    const walk = (obj: THREE.Object3D) => {
      if (subRigRoots.has(obj)) return;
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        if (mesh.userData.__origCastShadow === undefined) {
          mesh.userData.__origCastShadow = mesh.castShadow;
        }
        if (mesh.userData.__origReceiveShadow === undefined) {
          mesh.userData.__origReceiveShadow = mesh.receiveShadow;
        }
        mesh.castShadow =
          active && !mesh.userData.__noCastShadow && Boolean(mesh.userData.__origCastShadow);
        mesh.receiveShadow =
          active &&
          !mesh.userData.__noReceiveShadow &&
          Boolean(mesh.userData.__origReceiveShadow);
      }
      for (const child of obj.children) walk(child);
    };
    walk(group);
    tradingBananaGroves.setShadowsEnabled(enabled);
    tradingPawpaws.setShadowsEnabled(enabled);
    tradingFloraLayer.setShadowsEnabled(enabled);
    tradingGrassCarpet.setShadowsEnabled(enabled);
  };
  setShadowsEnabled(options.shadowsEnabled());
  freezeStaticMatrices(group, true);

  const dispose = () => {
    tradingBananaGroves.dispose();
    tradingPawpaws.dispose();
    tradingFloraLayer.dispose();
    tradingGrassCarpet.dispose();
    for (const g of trackedGeos) g.dispose();
    for (const t of trackedTexs) t.dispose();
    for (const m of trackedMats) m.dispose();
    trackedGeos.clear();
    trackedTexs.clear();
    trackedMats.clear();
  };

  return { group, update, setShadowsEnabled, dispose };
}

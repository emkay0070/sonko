import * as THREE from 'three';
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
  buildOptimizedBananaGroves,
  buildUgandanEcosystemLayer,
  FloraPlacement,
} from './ugandanFlora';
import { batchStaticGroupByMaterial, freezeStaticMatrices } from './staticBatching';

export interface NdereFestivalRig {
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
 * Procedural Ugandan Layered Grass-Thatch Roof PBR Texture Set (Albedo + Normal + Roughness)
 */
function buildThatchTextures(maxAniso: number) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Layered horizontal overlapping reed bundles along V
    const tierPhase = (v * 9.0) % 1.0;
    const tierStep = Math.pow(1.0 - tierPhase, 0.45) * 0.42;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const stalk = Math.sin(u * Math.PI * 2 * 64 + smoothNoiseTile(u, v, 14, 17) * 5.0) * 0.5 + 0.5;
      const coarse = fbmTile(u * 2.5, v * 0.8, 12, 3, 41);
      const grime = fbmTile(u, v, 6, 3, 83);
      const h = stalk * 0.45 + coarse * 0.25 + tierStep;
      const idxPix = y * size + x;
      height[idxPix] = h;
      rough[idxPix] = THREE.MathUtils.clamp(0.84 + (1 - stalk) * 0.1 + grime * 0.05, 0.8, 0.98);

      const shadowTier = tierPhase > 0.86 ? 0.62 : 1.0;
      const r = (132 + stalk * 44 + (coarse - 0.5) * 28 - grime * 22) * shadowTier;
      const g = (104 + stalk * 34 + (coarse - 0.5) * 22 - grime * 18) * shadowTier;
      const b = (62 + stalk * 20 + (coarse - 0.5) * 14 - grime * 14) * shadowTier;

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
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  albedoMap.needsUpdate = true;

  const normalMap = buildNormalFromHeight(height, size, size, 3.8, maxAniso);
  const roughnessMap = buildRoughnessFromField(rough, size, size, maxAniso);

  return { albedoMap, normalMap, roughnessMap };
}

/**
 * Stretched Goat/Cowhide Drumhead PBR Set (Albedo + Normal + Roughness)
 */
function buildDrumHideTextures(maxAniso: number) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const height = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grain = fbmTile(u, v, 14, 3, 223);
      const pore = smoothNoiseTile(u, v, 56, 257);
      const wearCenter = Math.hypot(u - 0.5, v - 0.5);
      const patina = Math.max(0, 1 - wearCenter * 2.1);
      const idxPix = y * size + x;
      height[idxPix] = grain * 0.55 + pore * 0.45;
      rough[idxPix] = THREE.MathUtils.clamp(0.76 - patina * 0.24 + (1 - pore) * 0.08, 0.48, 0.88);

      const r = 198 + (grain - 0.5) * 38 - patina * 26;
      const g = 166 + (grain - 0.5) * 34 - patina * 28;
      const b = 122 + (grain - 0.5) * 28 - patina * 24;
      const idx = idxPix * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const albedoMap = new THREE.CanvasTexture(canvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = Math.min(4, Math.max(1, maxAniso));
  albedoMap.needsUpdate = true;

  return {
    albedoMap,
    normalMap: buildNormalFromHeight(height, size, size, 2.1, maxAniso),
    roughnessMap: buildRoughnessFromField(rough, size, size, maxAniso),
  };
}

/**
 * Carved Hardwood "NDERE" Signboard Texture
 */
function buildNdereSignTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#5a331a');
  grad.addColorStop(0.5, '#6d3e20');
  grad.addColorStop(1, '#4c2914');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Horizontal wood grain streaks
  for (let y = 0; y < h; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(32, 16, 6, 0.22)' : 'rgba(130, 82, 46, 0.14)';
    ctx.fillRect(0, y, w, 2);
  }

  // Carved border groove
  ctx.strokeStyle = '#d9a441';
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = 'rgba(20, 8, 2, 0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(17, 17, w - 34, h - 34);

  // Carved engraved title
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 66px Georgia, serif';
  ctx.fillStyle = 'rgba(24, 10, 3, 0.85)';
  ctx.fillText('NDERE', w * 0.5 + 2, h * 0.45 + 3);
  ctx.fillStyle = '#f5c76b';
  ctx.fillText('NDERE', w * 0.5, h * 0.45);

  ctx.font = '700 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#e7cfb0';
  ctx.fillText('CULTURAL PAVILION', w * 0.5, h * 0.78);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Crescent Moon + Soft Equatorial Glow Texture
 */
function buildCrescentMoonTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Outer moonlight halo
  const halo = ctx.createRadialGradient(128, 128, 28, 128, 128, 124);
  halo.addColorStop(0, 'rgba(220, 234, 255, 0.42)');
  halo.addColorStop(0.42, 'rgba(170, 200, 245, 0.14)');
  halo.addColorStop(1, 'rgba(120, 160, 230, 0.0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  // Offscreen moon cutout so halo stays soft
  const mCan = document.createElement('canvas');
  mCan.width = size;
  mCan.height = size;
  const mCtx = mCan.getContext('2d')!;
  mCtx.fillStyle = '#f8f5e6';
  mCtx.beginPath();
  mCtx.arc(128, 128, 44, 0, Math.PI * 2);
  mCtx.fill();

  mCtx.globalCompositeOperation = 'destination-out';
  mCtx.beginPath();
  mCtx.arc(146, 114, 38, 0, Math.PI * 2);
  mCtx.fill();

  ctx.drawImage(mCan, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

export function ndereGroundHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= 10.5) {
    return groundHeightAt(x, z);
  }
  const edge = Math.min(1, (r - 10.5) / 14);
  const gentleRoll =
    (Math.sin(x * 0.08 + 0.5) * Math.cos(z * 0.07 - 0.3) * 0.45 + edge * 0.35) * edge;
  const localY = groundHeightAt(x, z) * (1 - edge * 0.65) + gentleRoll;
  const outerRamp = THREE.MathUtils.smoothstep(r, 24, 46);
  if (outerRamp <= 0.0001) return localY;
  return THREE.MathUtils.lerp(localY, localY * 0.35 + regionalRollingHillsY(x, z, 30, 0.78), outerRamp);
}

registerPlaceHeightEvaluator('ndere_festival', ndereGroundHeightAt);

export function buildNdereFestivalEnvironment(options: {
  textures: CompoundTextureLibrary;
  isSoftwareGl: boolean;
  shadowsEnabled: () => boolean;
  maxAnisotropy: number;
}): NdereFestivalRig {
  const group = new THREE.Group();
  group.name = 'NdereFestivalEnvironment';
  const staticBatchGroup = new THREE.Group();
  staticBatchGroup.name = 'NdereStaticProps';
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

  // Procedural PBR textures dedicated to Ndere Festival
  const thatchTex = buildThatchTextures(aniso);
  trackTex(thatchTex.albedoMap);
  trackTex(thatchTex.normalMap);
  trackTex(thatchTex.roughnessMap);

  const hideTex = buildDrumHideTextures(aniso);
  trackTex(hideTex.albedoMap);
  trackTex(hideTex.normalMap);
  trackTex(hideTex.roughnessMap);

  const ndereSignTex = trackTex(buildNdereSignTexture(aniso));
  const moonTex = trackTex(buildCrescentMoonTexture(aniso));

  // Clone repeating textures with world-appropriate repeats
  const timberMap = trackTex(options.textures.timberAlbedo.clone());
  timberMap.repeat.set(2.5, 1.5);
  timberMap.needsUpdate = true;
  const timberNorm = trackTex(options.textures.timberNormal.clone());
  timberNorm.repeat.set(2.5, 1.5);
  timberNorm.needsUpdate = true;

  const plasterMap = trackTex(options.textures.plasterAlbedo.clone());
  plasterMap.repeat.set(3.2, 1.0);
  plasterMap.needsUpdate = true;
  const plasterNorm = trackTex(options.textures.plasterNormal.clone());
  plasterNorm.repeat.set(3.2, 1.0);
  plasterNorm.needsUpdate = true;

  const thatchRoofAlbedo = trackTex(thatchTex.albedoMap.clone());
  thatchRoofAlbedo.repeat.set(4.5, 2.2);
  thatchRoofAlbedo.needsUpdate = true;
  const thatchRoofNorm = trackTex(thatchTex.normalMap.clone());
  thatchRoofNorm.repeat.set(4.5, 2.2);
  thatchRoofNorm.needsUpdate = true;
  const thatchRoofRough = trackTex(thatchTex.roughnessMap.clone());
  thatchRoofRough.repeat.set(4.5, 2.2);
  thatchRoofRough.needsUpdate = true;

  const reedMap = trackTex(options.textures.reedMatAlbedo.clone());
  reedMap.repeat.set(1.2, 1.6);
  reedMap.needsUpdate = true;
  const reedNorm = trackTex(options.textures.reedMatNormal.clone());
  reedNorm.repeat.set(1.2, 1.6);
  reedNorm.needsUpdate = true;

  // =========================================================================
  // 1. ATMOSPHERIC NIGHT SKY DOME, TWINKLING STARFIELD & CRESCENT MOON
  // =========================================================================
  const skyDomeGeo = trackGeo(new THREE.SphereGeometry(205, 32, 20));
  const skyDomeMat = trackMat(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {},
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, 0.0, 1.0);
          vec3 horizon = vec3(0.082, 0.094, 0.161);
          vec3 midSky = vec3(0.045, 0.075, 0.175);
          vec3 zenith = vec3(0.018, 0.032, 0.092);
          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
          col = mix(col, zenith, smoothstep(0.24, 0.85, h));
          // Subtle warm horizon ember wash behind cultural pavilion
          float warmWash = exp(-h * 11.0) * 0.06;
          col += vec3(0.45, 0.22, 0.09) * warmWash;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.name = 'NdereNightSkyDome';
  skyDome.renderOrder = -2;
  skyDome.userData.__skipStaticBatch = true;
  skyDome.userData.__noCastShadow = true;
  skyDome.userData.__noReceiveShadow = true;
  group.add(skyDome);

  // Twinkling Starfield
  const starCount = 280;
  const starGeo = trackGeo(new THREE.BufferGeometry());
  const starPos = new Float32Array(starCount * 3);
  const starCols = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = hash(i * 11 + 3) * Math.PI * 2;
    const phi = 0.12 + hash(i * 17 + 7) * 1.18;
    const rad = 185;
    starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * rad;
    starPos[i * 3 + 1] = Math.sin(phi) * rad;
    starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * rad;
    const warmTint = hash(i * 29);
    starCols[i * 3] = warmTint > 0.7 ? 1.0 : 0.85;
    starCols[i * 3 + 1] = 0.88 + warmTint * 0.08;
    starCols[i * 3 + 2] = warmTint < 0.35 ? 1.0 : 0.88;
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(starCols, 3));
  const starMat = trackMat(
    new THREE.PointsMaterial({
      size: 1.45,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
      fog: false,
    })
  );
  const starField = new THREE.Points(starGeo, starMat);
  starField.name = 'NdereStarfield';
  starField.userData.__skipStaticBatch = true;
  group.add(starField);

  // Glowing Crescent Moon over festival treeline
  const moonGeo = trackGeo(new THREE.PlaneGeometry(17, 17));
  const moonMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: moonTex,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
      fog: false,
    })
  );
  const moonMesh = new THREE.Mesh(moonGeo, moonMat);
  moonMesh.name = 'NdereCrescentMoon';
  moonMesh.position.set(-24, 34, -118);
  moonMesh.lookAt(0, 2, 0);
  moonMesh.userData.__skipStaticBatch = true;
  moonMesh.userData.__noCastShadow = true;
  moonMesh.userData.__noReceiveShadow = true;
  group.add(moonMesh);

  // =========================================================================
  // 2. SWEPT DARK FESTIVAL EARTH PBR GROUND (72m x 72m, Light-Pooled + Wetness)
  // =========================================================================
  const groundSize = 72;
  const groundSegs = 68;
  const groundGeo = trackGeo(new THREE.PlaneGeometry(groundSize, groundSize, groundSegs, groundSegs));
  groundGeo.rotateX(-Math.PI / 2);

  const gPos = groundGeo.attributes.position as THREE.BufferAttribute;
  const gUv = groundGeo.attributes.uv as THREE.BufferAttribute;
  const gCols = new Float32Array(gPos.count * 3);
  const cEarth = new THREE.Color('#66483b');
  const cPath = new THREE.Color('#775647');
  const cShade = new THREE.Color('#432e24');
  const cTmp = new THREE.Color();

  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i);
    const z = gPos.getZ(i);
    gPos.setY(i, ndereGroundHeightAt(x, z));
    gUv.setXY(i, (x + groundSize * 0.5) / 2.45, (z + groundSize * 0.5) / 2.45);

    cTmp.copy(cEarth);
    // Swept central hopscotch & stage walkway compaction
    const centerWear =
      Math.exp(-((x - 0.25) * (x - 0.25)) / 4.2) * Math.exp(-((z - 0.1) * (z - 0.1)) / 24.0);
    cTmp.lerp(cPath, centerWear * 0.52);

    // Contact darkening under left pavilion & rear stage & huts
    if (x < -4.0 && z > -5.2 && z < 4.0) {
      const edge = Math.max(0, 1 - Math.abs(x + 5.6) / 2.4);
      cTmp.lerp(cShade, edge * 0.58);
    }
    if (z < -8.2 && Math.abs(x) < 4.5) {
      cTmp.lerp(cShade, 0.45);
    }
    if (Math.hypot(x - -6.5, z - -7.8) < 2.8 || Math.hypot(x - 6.6, z - -7.4) < 2.8) {
      cTmp.lerp(cShade, 0.5);
    }
    const r = Math.hypot(x, z);
    if (r > 12) {
      cTmp.lerp(cShade, Math.min(0.65, (r - 12) / 18));
    }

    gCols[i * 3] = cTmp.r;
    gCols[i * 3 + 1] = cTmp.g;
    gCols[i * 3 + 2] = cTmp.b;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gCols, 3));
  groundGeo.setAttribute('uv2', gUv);
  groundGeo.computeVertexNormals();

  const wetnessUniform = { value: 0 };
  const emberPulseUniform = { value: 1.0 };

  const groundMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: options.textures.murramAlbedo,
      normalMap: options.textures.murramNormal,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: options.textures.murramRoughness,
      roughness: 0.94,
      metalness: 0.02,
      aoMap: options.textures.murramAO,
      aoMapIntensity: 0.72,
      vertexColors: true,
    })
  );
  groundMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWeatherWetness = wetnessUniform;
    shader.uniforms.uEmberPulse = emberPulseUniform;
    shader.uniforms.uGrassAlbedo = { value: options.textures.grassAlbedo };
    shader.uniforms.uGrassNormal = { value: options.textures.grassNormal };
    shader.vertexShader =
      `varying vec3 vNdereWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vNdereWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );
    shader.fragmentShader =
      `
      varying vec3 vNdereWorldPos;
      uniform float uWeatherWetness;
      uniform float uEmberPulse;
      uniform sampler2D uGrassAlbedo;
      uniform sampler2D uGrassNormal;
      ` +
      GROUND_FBM_GLSL +
      `
      float ndereGrassMaskAt(vec3 wp, float warp) {
        float radial = smoothstep(9.2, 13.6, length(wp.xz) + warp * 1.4);
        // Keep central pavilion, stage & thatched hut pads clean swept earth
        float pavPad = 1.0 - smoothstep(1.2, 2.6, length(wp.xz - vec2(-5.8, -0.6)));
        float stagePad = 1.0 - smoothstep(2.2, 3.8, length(wp.xz - vec2(0.25, -9.6)));
        float hutLPad = 1.0 - smoothstep(1.8, 3.1, length(wp.xz - vec2(-6.5, -7.8)));
        float hutRPad = 1.0 - smoothstep(1.8, 3.1, length(wp.xz - vec2(6.6, -7.4)));
        float keepClean = max(max(pavPad, stagePad), max(hutLPad, hutRPad));
        return clamp(radial * (1.0 - keepClean), 0.0, 1.0);
      }
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          float _nFbm = sFbm3(vNdereWorldPos.xz * 0.16 + vec2(2.6, -3.4));
          float _nDet = sNoise2D(vNdereWorldPos.xz * 0.62 - vec2(4.1, 1.5));
          diffuseColor.rgb *= mix(vec3(0.88, 0.84, 0.82), vec3(1.06, 1.02, 0.97), _nFbm * 0.65 + _nDet * 0.35);

          float _nGrassMask = ndereGrassMaskAt(vNdereWorldPos, (_nFbm - 0.5) * 2.1 + (_nDet - 0.5) * 1.1);
          if (_nGrassMask > 0.01) {
            vec3 ngTurf = texture2D(uGrassAlbedo, vNdereWorldPos.xz * 0.28).rgb *
              mix(vec3(0.78, 0.86, 0.74), vec3(1.04, 1.0, 0.88), _nFbm);
            diffuseColor.rgb = mix(diffuseColor.rgb, ngTurf, _nGrassMask * 0.94);
          }

          // Warm amber lantern pools along court edges + rear campfire pool
          float lp1 = exp(-dot(vNdereWorldPos.xz - vec2(-3.25, -3.5), vNdereWorldPos.xz - vec2(-3.25, -3.5)) * 0.16);
          float lp2 = exp(-dot(vNdereWorldPos.xz - vec2(3.75, -3.5), vNdereWorldPos.xz - vec2(3.75, -3.5)) * 0.16);
          float lp3 = exp(-dot(vNdereWorldPos.xz - vec2(-3.25, 0.4), vNdereWorldPos.xz - vec2(-3.25, 0.4)) * 0.16);
          float lp4 = exp(-dot(vNdereWorldPos.xz - vec2(3.75, 0.4), vNdereWorldPos.xz - vec2(3.75, 0.4)) * 0.16);
          float lp5 = exp(-dot(vNdereWorldPos.xz - vec2(-3.25, 4.1), vNdereWorldPos.xz - vec2(-3.25, 4.1)) * 0.16);
          float lp6 = exp(-dot(vNdereWorldPos.xz - vec2(3.75, 4.1), vNdereWorldPos.xz - vec2(3.75, 4.1)) * 0.16);
          float firePool = exp(-dot(vNdereWorldPos.xz - vec2(2.6, -5.8), vNdereWorldPos.xz - vec2(2.6, -5.8)) * 0.14) * uEmberPulse;
          float warmPools = clamp(lp1 + lp2 + lp3 + lp4 + lp5 + lp6, 0.0, 1.25) * 0.36 + firePool * 0.55;
          diffuseColor.rgb += vec3(0.28, 0.14, 0.04) * warmPools;

          // Rain dampness darkening
          float dampMask = smoothstep(0.25, 0.85, _nFbm * 0.55 + _nDet * 0.45);
          diffuseColor.rgb *= mix(1.0, 0.62, uWeatherWetness * mix(0.6, 1.0, dampMask));
          `
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          if (_nGrassMask > 0.02) {
            vec3 ngN = texture2D(uGrassNormal, vNdereWorldPos.xz * 0.28).xyz * 2.0 - 1.0;
            normal = normalize(mix(normal, normalize(normal + vec3(ngN.x, 0.0, ngN.y) * 0.55), _nGrassMask));
          }
          `
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
          #include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.86, _nGrassMask);
          roughnessFactor = mix(roughnessFactor, mix(0.45, 0.18, _nFbm), uWeatherWetness);
          `
        );
  };
  groundMat.customProgramCacheKey = () => 'ndere-festival-earth-grass-v4-opt';

  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.name = 'NdereFestivalGround';
  groundMesh.userData.__skipStaticBatch = true;
  groundMesh.userData.__noCastShadow = true;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Seamless Nocturnal Countryside Skirt stitched cleanly to Ndere ±36m border out to 190m
  const ndereSkirt = buildRegionalHorizonSkirt({
    name: 'NdereNocturnalHillsSkirt',
    bounds: { minX: -36, maxX: 36, minZ: -36, maxZ: 36, centerX: 0, centerZ: 0 },
    outerRadius: 190,
    angularSegments: 88,
    radialRings: 16,
    heightAt: ndereGroundHeightAt,
    vegBlendAt: () => 0.94,
    dryEarthColor: '#48342b',
    slopeClayColor: '#3a2921',
    grassTintColor: '#566945',
    farHazeColor: '#364538',
    murramAlbedo: options.textures.murramAlbedo,
    murramNormal: options.textures.murramNormal,
    grassAlbedo: options.textures.grassAlbedo,
    grassNormal: options.textures.grassNormal,
    wetnessUniform,
    customCacheKey: 'sonko-ndere-skirt-v1',
  });
  trackGeo(ndereSkirt.geometry);
  trackMat(ndereSkirt.material);
  ndereSkirt.mesh.userData.__skipStaticBatch = true;
  ndereSkirt.mesh.userData.__noCastShadow = true;
  ndereSkirt.mesh.userData.__noReceiveShadow = true;
  group.add(ndereSkirt.mesh);

  // Shared Architectural Materials
  const timberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: timberMap,
      normalMap: timberNorm,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughness: 0.78,
      metalness: 0.02,
    })
  );
  const darkTimberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: timberMap,
      normalMap: timberNorm,
      color: '#6b4a33',
      roughness: 0.84,
      metalness: 0.02,
    })
  );
  const thatchMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: thatchRoofAlbedo,
      normalMap: thatchRoofNorm,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: thatchRoofRough,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  const plasterMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plasterMap,
      normalMap: plasterNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: '#dfd0ba',
      roughness: 0.89,
      metalness: 0.02,
    })
  );
  const stonePlinthMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a4438',
      normalMap: options.textures.murramNormal,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const wroughtIronMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#222428',
      roughness: 0.42,
      metalness: 0.78,
    })
  );
  const ropeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8f724d',
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const lanternCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffdf92',
      emissive: '#ff9624',
      emissiveIntensity: 2.3,
      roughness: 0.22,
      metalness: 0.0,
    })
  );

  // =========================================================================
  // 3. HERO TIMBER NDERE PAVILION / VERANDA STAGE (Left Flank)
  // =========================================================================
  const pavilion = new THREE.Group();
  pavilion.name = 'NdereTimberPavilion';
  const pavX = -5.7;
  const pavZ = -0.6;
  const pavBaseY = ndereGroundHeightAt(pavX, pavZ);
  pavilion.position.set(pavX, pavBaseY, pavZ);

  // Foundation masonry skirt & raised hardwood deck
  const pavSkirt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.45, 0.36, 7.6)), stonePlinthMat);
  pavSkirt.position.set(0, 0.14, 0);
  pavSkirt.receiveShadow = true;
  pavSkirt.userData.__noCastShadow = true;
  pavilion.add(pavSkirt);

  const pavDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.35, 0.12, 7.48)), timberMat);
  pavDeck.position.set(0.04, 0.36, 0);
  pavDeck.castShadow = true;
  pavDeck.receiveShadow = true;
  pavilion.add(pavDeck);

  // Timber entry steps stepping down toward courtyard (+X)
  for (let s = 0; s < 2; s++) {
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.14, 2.2)), timberMat);
    step.position.set(1.85 + s * 0.32, 0.24 - s * 0.13, 0);
    step.castShadow = true;
    step.receiveShadow = true;
    pavilion.add(step);
  }

  // Timber columns & balustrade along pavilion front/rear (leaving center step opening clear)
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.085, 2.55, 10));
  for (const pz of [-3.45, -1.25, 1.25, 3.45]) {
    const frontPost = new THREE.Mesh(postGeo, darkTimberMat);
    frontPost.position.set(1.52, 0.42 + 1.275, pz);
    frontPost.castShadow = true;
    pavilion.add(frontPost);

    const backPost = new THREE.Mesh(postGeo, darkTimberMat);
    backPost.position.set(-1.42, 0.42 + 1.475, pz);
    backPost.scale.y = 1.15;
    backPost.userData.__noCastShadow = true;
    pavilion.add(backPost);
  }

  // Left & Right front railings
  for (const rz of [-2.35, 2.35]) {
    const topRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.07, 2.15)), timberMat);
    topRail.position.set(1.52, 1.26, rz);
    topRail.userData.__noCastShadow = true;
    pavilion.add(topRail);
    for (let b = -0.85; b <= 0.85; b += 0.34) {
      const baluster = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.8, 6)), darkTimberMat);
      baluster.position.set(1.52, 0.84, rz + b);
      baluster.userData.__noCastShadow = true;
      pavilion.add(baluster);
    }
  }

  // Partial rear timber wall + woven Kitenge wall hangings
  const backWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.75, 7.2)), darkTimberMat);
  backWall.position.set(-1.48, 0.42 + 1.375, 0);
  backWall.receiveShadow = true;
  backWall.userData.__noCastShadow = true;
  pavilion.add(backWall);

  const tapestryMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: options.textures.kitengeSkirtAlbedo,
      normalMap: options.textures.cottonNormal,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.86,
    })
  );
  for (const tz of [-2.2, 0.0, 2.2]) {
    const hanging = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 1.55, 1.35)), tapestryMat);
    hanging.position.set(-1.38, 1.85, tz);
    hanging.userData.__noCastShadow = true;
    pavilion.add(hanging);
  }

  // Pitched Dual-Slope Grass-Thatch Roof with Woven Ridge Crown & Exposed Rafters
  const headerBeam = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.18, 7.6)), darkTimberMat);
  headerBeam.position.set(1.52, 2.95, 0);
  headerBeam.userData.__noCastShadow = true;
  pavilion.add(headerBeam);

  for (let rz = -3.4; rz <= 3.4; rz += 1.13) {
    const rafter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.75, 0.09, 0.075)), darkTimberMat);
    rafter.position.set(0.28, 3.16, rz);
    rafter.rotation.z = -0.2;
    rafter.userData.__noCastShadow = true;
    pavilion.add(rafter);
  }

  const pavFrontSlope = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.55, 0.16, 8.2)), thatchMat);
  pavFrontSlope.position.set(0.95, 3.32, 0);
  pavFrontSlope.rotation.z = -0.32;
  pavFrontSlope.castShadow = true;
  pavFrontSlope.receiveShadow = true;
  pavilion.add(pavFrontSlope);

  const pavBackSlope = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.16, 8.2)), thatchMat);
  pavBackSlope.position.set(-1.05, 3.38, 0);
  pavBackSlope.rotation.z = 0.32;
  pavBackSlope.castShadow = true;
  pavBackSlope.receiveShadow = true;
  pavilion.add(pavBackSlope);

  const pavRidgeCrown = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 8.32, 10)),
    thatchMat
  );
  pavRidgeCrown.rotation.x = Math.PI * 0.5;
  pavRidgeCrown.position.set(-0.08, 3.68, 0);
  pavRidgeCrown.userData.__noCastShadow = true;
  pavilion.add(pavRidgeCrown);

  // Shaded Hardwood Spectator Bench tucked along rear pavilion deck
  const pavBenchSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.06, 2.2)), timberMat);
  pavBenchSeat.position.set(-0.72, 0.84, 2.05);
  pavBenchSeat.userData.__noCastShadow = true;
  pavilion.add(pavBenchSeat);
  for (const bz of [1.15, 2.95]) {
    const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.42, 0.08)), darkTimberMat);
    leg.position.set(-0.72, 0.62, bz);
    leg.userData.__noCastShadow = true;
    pavilion.add(leg);
  }

  // Carved Wooden "NDERE" Signboard mounted on front fascia facing court
  const signMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: ndereSignTex,
      normalMap: options.textures.timberNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.68,
    })
  );
  const signBoard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.68, 2.25)), signMat);
  signBoard.position.set(1.74, 2.58, 0);
  signBoard.castShadow = true;
  pavilion.add(signBoard);

  // Clay water pots & coiled wicker baskets beside steps
  const clayPotMat = trackMat(new THREE.MeshStandardMaterial({ color: '#783c28', roughness: 0.82 }));
  const basketMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: reedMap,
      normalMap: reedNorm,
      roughness: 0.88,
    })
  );
  const potProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.13, 0.02),
    new THREE.Vector2(0.24, 0.18),
    new THREE.Vector2(0.16, 0.36),
    new THREE.Vector2(0.11, 0.44),
    new THREE.Vector2(0.15, 0.48),
  ];
  const potGeo = trackGeo(new THREE.LatheGeometry(potProfile, 20));
  const pot1 = new THREE.Mesh(potGeo, clayPotMat);
  pot1.position.set(1.92, 0.02, -1.65);
  pot1.castShadow = true;
  pavilion.add(pot1);

  const basketGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.16, 0.22, 16, 1, true));
  const basket1 = new THREE.Mesh(basketGeo, basketMat);
  basket1.position.set(1.95, 0.11, 1.55);
  basket1.userData.__noCastShadow = true;
  pavilion.add(basket1);

  staticBatchGroup.add(pavilion);

  // =========================================================================
  // 4. REAR COVERED PERFORMANCE STAGE (z ~ -9.6)
  // =========================================================================
  const rearStage = new THREE.Group();
  rearStage.name = 'NdereRearStage';
  const rsY = ndereGroundHeightAt(0.25, -9.6);
  rearStage.position.set(0.25, rsY, -9.6);

  const rsSkirt = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.6, 0.38, 3.0)), stonePlinthMat);
  rsSkirt.position.y = 0.16;
  rsSkirt.userData.__noCastShadow = true;
  rearStage.add(rsSkirt);
  const rsDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.5, 0.1, 2.9)), timberMat);
  rsDeck.position.y = 0.38;
  rsDeck.receiveShadow = true;
  rsDeck.userData.__noCastShadow = true;
  rearStage.add(rsDeck);

  const stageSpeakerMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b1918', roughness: 0.72 })
  );
  for (const sx of [-3.0, 3.0]) {
    for (const sz of [-1.25, 1.25]) {
      const col = new THREE.Mesh(postGeo, darkTimberMat);
      col.position.set(sx, 0.42 + 1.35, sz);
      col.scale.y = 1.08;
      col.userData.__noCastShadow = true;
      rearStage.add(col);
    }
    // Speaker cabinets flanking stage
    const spk = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, 0.92, 0.46)), stageSpeakerMat);
    spk.position.set(sx * 0.84, 0.88, 0.65);
    spk.userData.__noCastShadow = true;
    rearStage.add(spk);
  }
  // Rear Timber Stage Screen + Gabled Thatch Canopy + Traditional Crest Plaque
  const rsBackScreen = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.1, 2.25, 0.1)), darkTimberMat);
  rsBackScreen.position.set(0, 1.56, -1.24);
  rsBackScreen.receiveShadow = true;
  rsBackScreen.userData.__noCastShadow = true;
  rearStage.add(rsBackScreen);

  const rsFrontSlope = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.18, 2.05)), thatchMat);
  rsFrontSlope.position.set(0, 3.24, 0.85);
  rsFrontSlope.rotation.x = 0.28;
  rsFrontSlope.castShadow = true;
  rearStage.add(rsFrontSlope);

  const rsBackSlope = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.18, 2.05)), thatchMat);
  rsBackSlope.position.set(0, 3.24, -0.85);
  rsBackSlope.rotation.x = -0.28;
  rsBackSlope.castShadow = true;
  rearStage.add(rsBackSlope);

  const rsRidge = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.17, 0.21, 7.32, 10)),
    thatchMat
  );
  rsRidge.rotation.z = Math.PI * 0.5;
  rsRidge.position.set(0, 3.52, 0);
  rsRidge.userData.__noCastShadow = true;
  rearStage.add(rsRidge);

  const crestPlaque = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.45, 0.08)), tapestryMat);
  crestPlaque.position.set(0, 2.22, -1.16);
  crestPlaque.userData.__noCastShadow = true;
  rearStage.add(crestPlaque);

  // Warm stage canopy string bulbs
  for (let b = -2.6; b <= 2.6; b += 0.65) {
    const sBulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 8, 6)), lanternCoreMat);
    sBulb.position.set(b, 2.86, 1.48);
    sBulb.userData.__noCastShadow = true;
    rearStage.add(sBulb);
  }
  staticBatchGroup.add(rearStage);

  // =========================================================================
  // 5. TRADITIONAL UGANDAN ROUND THATCHED VILLAGE HUTS (Procedural Multi-Part PBR)
  // =========================================================================
  const hutWarmInteriorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffb95e',
      emissive: '#f5921d',
      emissiveIntensity: 0.92,
      roughness: 0.4,
    })
  );
  const buildThatchedHut = (hx: number, hz: number, scale: number, rotY: number) => {
    const hut = new THREE.Group();
    hut.name = 'NdereVillageHut';
    const gy = ndereGroundHeightAt(hx, hz);
    hut.position.set(hx, gy, hz);
    hut.rotation.y = rotY;
    hut.scale.setScalar(scale);

    const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.05, 2.15, 0.22, 24)), stonePlinthMat);
    plinth.position.y = 0.08;
    plinth.receiveShadow = true;
    plinth.userData.__noCastShadow = true;
    hut.add(plinth);

    const wall = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.78, 1.82, 2.05, 24)), plasterMat);
    wall.position.y = 1.12;
    wall.castShadow = true;
    wall.receiveShadow = true;
    hut.add(wall);

    // Recessed warm lantern doorway opening with carved timber jambs
    const doorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 1.62, 0.24)), darkTimberMat);
    doorFrame.position.set(0, 0.94, 1.71);
    doorFrame.userData.__noCastShadow = true;
    hut.add(doorFrame);

    const warmInterior = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.68, 1.42)),
      hutWarmInteriorMat
    );
    warmInterior.position.set(0, 0.9, 1.84);
    warmInterior.userData.__noCastShadow = true;
    hut.add(warmInterior);

    // Perimeter timber veranda poles supporting deep thatched eaves
    const eavePostGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.055, 1.95, 8));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.35;
      const ep = new THREE.Mesh(eavePostGeo, darkTimberMat);
      ep.position.set(Math.sin(a) * 2.12, 1.04, Math.cos(a) * 2.12);
      ep.userData.__noCastShadow = true;
      hut.add(ep);
    }

    // Two-tier conical grass-thatch roof + woven rope collar ring + finial crown
    const lowerRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.68, 1.38, 24)), thatchMat);
    lowerRoof.position.y = 2.66;
    lowerRoof.castShadow = true;
    hut.add(lowerRoof);

    const collarRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.75, 0.06, 8, 24)), ropeMat);
    collarRing.rotation.x = Math.PI * 0.5;
    collarRing.position.y = 2.72;
    collarRing.userData.__noCastShadow = true;
    hut.add(collarRing);

    const upperRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.75, 1.15, 20)), thatchMat);
    upperRoof.position.y = 3.22;
    upperRoof.userData.__noCastShadow = true;
    hut.add(upperRoof);

    const finial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.28, 10)), darkTimberMat);
    finial.position.y = 3.84;
    finial.userData.__noCastShadow = true;
    hut.add(finial);

    staticBatchGroup.add(hut);
  };

  buildThatchedHut(-6.6, -7.8, 1.0, 0.48);
  buildThatchedHut(6.6, -7.2, 0.94, -0.58);
  buildThatchedHut(7.6, 5.2, 0.9, -1.95);

  // =========================================================================
  // 6. CATENARY ROPE CABLES & WROUGHT-IRON AMBER LANTERN CAGES (Strict Light Budget)
  // =========================================================================
  const postCoords: Array<[number, number, number]> = [
    [-3.25, -3.5, 3.05],
    [3.75, -3.5, 3.05],
    [-3.25, 0.4, 3.05],
    [3.75, 0.4, 3.05],
    [-3.25, 4.1, 3.05],
    [3.75, 4.1, 3.05],
    [-3.25, -6.5, 3.25],
    [3.75, -6.5, 3.25],
  ];

  const lanternCapGeo = trackGeo(new THREE.ConeGeometry(0.16, 0.11, 8));
  const lanternCollarGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.1, 0.045, 8));
  const lanternCoreGeo = trackGeo(new THREE.CylinderGeometry(0.085, 0.072, 0.22, 10));
  const lanternRibGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.25, 5));

  const createLanternCage = (x: number, y: number, z: number) => {
    const lGrp = new THREE.Group();
    lGrp.position.set(x, y, z);

    const hook = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.01, 0.01, 0.14, 6)), wroughtIronMat);
    hook.position.y = 0.18;
    hook.userData.__noCastShadow = true;
    lGrp.add(hook);

    const cap = new THREE.Mesh(lanternCapGeo, wroughtIronMat);
    cap.position.y = 0.09;
    cap.userData.__noCastShadow = true;
    lGrp.add(cap);

    const core = new THREE.Mesh(lanternCoreGeo, lanternCoreMat);
    core.position.y = -0.05;
    core.userData.__noCastShadow = true;
    lGrp.add(core);

    const bot = new THREE.Mesh(lanternCollarGeo, wroughtIronMat);
    bot.position.y = -0.18;
    bot.userData.__noCastShadow = true;
    lGrp.add(bot);

    for (let r = 0; r < 4; r++) {
      const a = (r / 4) * Math.PI * 2 + 0.4;
      const rib = new THREE.Mesh(lanternRibGeo, wroughtIronMat);
      rib.position.set(Math.cos(a) * 0.11, -0.05, Math.sin(a) * 0.11);
      rib.userData.__noCastShadow = true;
      lGrp.add(rib);
    }
    staticBatchGroup.add(lGrp);
  };

  const tallPostTops: THREE.Vector3[] = [];
  for (const [px, pz, h] of postCoords) {
    const gy = ndereGroundHeightAt(px, pz);
    const pGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.075, h, 8));
    const post = new THREE.Mesh(pGeo, darkTimberMat);
    post.position.set(px, gy + h * 0.5, pz);
    post.castShadow = true;
    staticBatchGroup.add(post);

    // Timber cross-arm bracket pointing inward toward court
    const dir = px < 0 ? 1 : -1;
    const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.45, 0.06, 0.06)), darkTimberMat);
    arm.position.set(px + dir * 0.2, gy + h - 0.15, pz);
    arm.userData.__noCastShadow = true;
    staticBatchGroup.add(arm);

    createLanternCage(px + dir * 0.36, gy + h - 0.36, pz);
    tallPostTops.push(new THREE.Vector3(px, gy + h - 0.06, pz));
  }

  const addCatenarySpan = (a: THREE.Vector3, b: THREE.Vector3, sag: number, lanternCount: number) => {
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= sag;
    const curve = new THREE.CatmullRomCurve3([a, mid, b]);
    const cableGeo = trackGeo(new THREE.TubeGeometry(curve, 18, 0.015, 6, false));
    const cable = new THREE.Mesh(cableGeo, ropeMat);
    cable.userData.__noCastShadow = true;
    staticBatchGroup.add(cable);

    for (let k = 1; k <= lanternCount; k++) {
      const t = k / (lanternCount + 1);
      const pt = curve.getPointAt(t);
      createLanternCage(pt.x, pt.y - 0.22, pt.z);
    }
  };

  // Longitudinal side catenaries + overhead festival cross-spans
  addCatenarySpan(tallPostTops[6], tallPostTops[0], 0.26, 1);
  addCatenarySpan(tallPostTops[0], tallPostTops[2], 0.28, 1);
  addCatenarySpan(tallPostTops[2], tallPostTops[4], 0.28, 1);
  addCatenarySpan(tallPostTops[7], tallPostTops[1], 0.26, 1);
  addCatenarySpan(tallPostTops[1], tallPostTops[3], 0.28, 1);
  addCatenarySpan(tallPostTops[3], tallPostTops[5], 0.28, 1);
  // High overhead cross-spans (well above camera/players)
  addCatenarySpan(tallPostTops[6], tallPostTops[7], 0.32, 2);
  addCatenarySpan(tallPostTops[0], tallPostTops[1], 0.34, 2);

  // Strict Light Budget: ONLY 2 non-shadow-casting PointLights total (1 warm overhead festival fill + 1 campfire flicker)
  const warmLanternFill = new THREE.PointLight('#ffaa3b', 4.4, 16.0, 1.45);
  warmLanternFill.position.set(0.25, 3.1, -0.4);
  warmLanternFill.castShadow = false;
  warmLanternFill.userData.__dynamicMatrix = true;
  group.add(warmLanternFill);

  // =========================================================================
  // 7. STONE-RINGED COURTYARD CAMPFIRE, SPARK MOTES & FESTIVAL BENCHES
  // =========================================================================
  const fireGrp = new THREE.Group();
  fireGrp.name = 'NdereCampfirePlaza';
  const fx = 2.6;
  const fz = -5.8;
  const fy = ndereGroundHeightAt(fx, fz);
  fireGrp.position.set(fx, fy, fz);

  const stoneGeo = trackGeo(new THREE.DodecahedronGeometry(0.16, 1));
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#635952',
      normalMap: options.textures.murramNormal,
      roughness: 0.9,
    })
  );
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const st = new THREE.Mesh(stoneGeo, stoneMat);
    st.position.set(Math.cos(a) * 0.56, 0.08, Math.sin(a) * 0.56);
    st.scale.set(1.2, 0.72, 0.95);
    st.rotation.y = a;
    st.userData.__noCastShadow = true;
    fireGrp.add(st);
  }

  const emberBed = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.46, 0.48, 0.06, 16)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2c150c',
        emissive: '#ff4d00',
        emissiveIntensity: 1.75,
        roughness: 0.9,
      })
    )
  );
  emberBed.position.y = 0.03;
  emberBed.userData.__noCastShadow = true;
  fireGrp.add(emberBed);

  const logMat = trackMat(new THREE.MeshStandardMaterial({ color: '#2b1b13', roughness: 0.94 }));
  const logGeo = trackGeo(new THREE.CylinderGeometry(0.065, 0.075, 0.85, 8));
  for (let l = 0; l < 4; l++) {
    const lg = new THREE.Mesh(logGeo, logMat);
    lg.position.set(Math.cos(l * 1.4) * 0.08, 0.14, Math.sin(l * 1.4) * 0.08);
    lg.rotation.z = Math.PI * 0.41;
    lg.rotation.y = l * 0.82;
    lg.userData.__noCastShadow = true;
    fireGrp.add(lg);
  }

  const flameMatOuter = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ff6a00',
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  );
  const flameMatInner = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffd166',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  const flameConeA = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.22, 0.65, 8)), flameMatOuter);
  flameConeA.position.y = 0.42;
  flameConeA.userData.__skipStaticBatch = true;
  flameConeA.userData.__dynamicMatrix = true;
  flameConeA.userData.__noCastShadow = true;
  const flameConeB = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.14, 0.48, 8)), flameMatInner);
  flameConeB.position.set(0.04, 0.36, -0.02);
  flameConeB.userData.__skipStaticBatch = true;
  flameConeB.userData.__dynamicMatrix = true;
  flameConeB.userData.__noCastShadow = true;
  fireGrp.add(flameConeA, flameConeB);

  const campfireLight = new THREE.PointLight('#ff8424', 5.2, 12.5, 1.5);
  campfireLight.position.set(0, 0.85, 0);
  campfireLight.castShadow = false;
  campfireLight.userData.__dynamicMatrix = true;
  fireGrp.add(campfireLight);

  // Rising campfire spark motes
  const sparkCount = 28;
  const sparkGeo = trackGeo(new THREE.BufferGeometry());
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkPhase = new Float32Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    sparkPhase[i] = i / sparkCount;
    const ang = hash(i * 19) * Math.PI * 2;
    const rad = 0.06 + hash(i * 23) * 0.24;
    sparkPos[i * 3] = Math.cos(ang) * rad;
    sparkPos[i * 3 + 1] = 0.25 + sparkPhase[i] * 2.1;
    sparkPos[i * 3 + 2] = Math.sin(ang) * rad;
  }
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = trackMat(
    new THREE.PointsMaterial({
      color: '#ffb74d',
      size: 0.06,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    })
  );
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.userData.__skipStaticBatch = true;
  sparkPoints.userData.__dynamicMatrix = true;
  fireGrp.add(sparkPoints);
  staticBatchGroup.add(fireGrp);

  // Festival Timber Benches around campfire & right court edge
  const addBench = (bx: number, bz: number, rotY: number) => {
    const bGrp = new THREE.Group();
    const gy = ndereGroundHeightAt(bx, bz);
    bGrp.position.set(bx, gy, bz);
    bGrp.rotation.y = rotY;
    for (const lz of [-0.62, 0.62]) {
      const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.38, 0.1)), darkTimberMat);
      leg.position.set(0, 0.19, lz);
      leg.castShadow = true;
      bGrp.add(leg);
    }
    const plank = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.06, 1.65)), timberMat);
    plank.position.y = 0.41;
    plank.castShadow = true;
    plank.receiveShadow = true;
    bGrp.add(plank);
    staticBatchGroup.add(bGrp);
  };
  addBench(1.2, -5.6, 0.45);
  addBench(4.1, -5.2, -0.55);
  addBench(4.35, 1.6, Math.PI * 0.04);

  // =========================================================================
  // 8. NGOMA DRUMS ON WOVEN REED MATS (Right Flank)
  // =========================================================================
  const reedMatMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      map: reedMap,
      normalMap: reedNorm,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const matSpots = [
    { x: 3.65, z: -0.35, rotY: 0.08, w: 1.25, l: 2.0 },
    { x: 3.65, z: 2.05, rotY: -0.06, w: 1.2, l: 1.7 },
  ];
  for (const ms of matSpots) {
    const mMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(ms.w, 0.018, ms.l)), reedMatMaterial);
    mMesh.position.set(ms.x, ndereGroundHeightAt(ms.x, ms.z) + 0.012, ms.z);
    mMesh.rotation.y = ms.rotY;
    mMesh.receiveShadow = true;
    mMesh.userData.__noCastShadow = true;
    staticBatchGroup.add(mMesh);
  }

  const drumWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: timberMap,
      normalMap: timberNorm,
      color: '#7a4526',
      roughness: 0.66,
      metalness: 0.03,
    })
  );
  const drumHideMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: hideTex.albedoMap,
      normalMap: hideTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: hideTex.roughnessMap,
      roughness: 0.72,
      metalness: 0.0,
    })
  );
  const laceCordMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c4a678', roughness: 0.88 }));

  const drumProfile = [
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.10, 0.12),
    new THREE.Vector2(0.135, 0.28),
    new THREE.Vector2(0.195, 0.44),
    new THREE.Vector2(0.215, 0.56),
    new THREE.Vector2(0.21, 0.58),
  ];
  const drumShellGeo = trackGeo(new THREE.LatheGeometry(drumProfile, 22));
  const drumHeadGeo = trackGeo(new THREE.CylinderGeometry(0.212, 0.216, 0.024, 22));
  const laceGeo = trackGeo(new THREE.CylinderGeometry(0.007, 0.007, 0.44, 5));

  const drumSpecs = [
    { x: 3.45, z: -0.7, sc: 1.08, tiltZ: 0.06 },
    { x: 3.72, z: -0.15, sc: 0.92, tiltZ: -0.05 },
    { x: 3.48, z: 0.4, sc: 0.78, tiltZ: 0.08 },
  ];
  for (const ds of drumSpecs) {
    const dGrp = new THREE.Group();
    dGrp.position.set(ds.x, ndereGroundHeightAt(ds.x, ds.z) + 0.02, ds.z);
    dGrp.scale.setScalar(ds.sc);
    dGrp.rotation.z = ds.tiltZ;

    const shell = new THREE.Mesh(drumShellGeo, drumWoodMat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    dGrp.add(shell);

    const head = new THREE.Mesh(drumHeadGeo, drumHideMat);
    head.position.y = 0.575;
    head.receiveShadow = true;
    head.userData.__noCastShadow = true;
    dGrp.add(head);

    for (let c = 0; c < 10; c++) {
      const a = (c / 10) * Math.PI * 2;
      const cord = new THREE.Mesh(laceGeo, laceCordMat);
      cord.position.set(Math.cos(a) * 0.165, 0.34, Math.sin(a) * 0.165);
      cord.rotation.z = (c % 2 === 0 ? 1 : -1) * 0.22;
      cord.rotation.y = -a;
      cord.userData.__noCastShadow = true;
      dGrp.add(cord);
    }
    staticBatchGroup.add(dGrp);
  }

  // Drumsticks resting on front reed mat
  const stickGeo = trackGeo(new THREE.CylinderGeometry(0.011, 0.015, 0.34, 6));
  for (let s = 0; s < 2; s++) {
    const stick = new THREE.Mesh(stickGeo, timberMat);
    stick.position.set(3.55 + s * 0.12, ndereGroundHeightAt(3.6, 1.7) + 0.032, 1.7 + s * 0.08);
    stick.rotation.z = Math.PI * 0.5;
    stick.rotation.y = 0.4 + s * 0.55;
    stick.userData.__noCastShadow = true;
    staticBatchGroup.add(stick);
  }

  // Ugandan Adungu Bow Harp + Amadinda Xylophone on Second Woven Reed Mat (3.65, 2.05)
  const adungu = new THREE.Group();
  adungu.name = 'NdereAdunguBowHarp';
  adungu.position.set(3.72, ndereGroundHeightAt(3.72, 2.38) + 0.025, 2.38);
  adungu.rotation.y = -0.75;

  const soundBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.16, 0.42)), drumWoodMat);
  soundBox.scale.set(1.0, 1.0, 1.0);
  soundBox.position.set(0, 0.08, 0);
  soundBox.castShadow = true;
  adungu.add(soundBox);

  const hideTop = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.22, 0.38)), drumHideMat);
  hideTop.rotation.x = -Math.PI * 0.5;
  hideTop.position.set(0, 0.162, 0);
  hideTop.userData.__noCastShadow = true;
  adungu.add(hideTop);

  const bowNeckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.12, -0.14),
    new THREE.Vector3(0, 0.55, -0.22),
    new THREE.Vector3(0, 0.88, -0.02),
    new THREE.Vector3(0, 0.96, 0.24),
  ]);
  const bowNeck = new THREE.Mesh(
    trackGeo(new THREE.TubeGeometry(bowNeckCurve, 14, 0.022, 7, false)),
    darkTimberMat
  );
  bowNeck.userData.__noCastShadow = true;
  adungu.add(bowNeck);

  for (let s = 0; s < 5; s++) {
    const t = 0.32 + s * 0.16;
    const topPt = bowNeckCurve.getPointAt(Math.min(0.98, t));
    const botPt = new THREE.Vector3(0, 0.16, -0.06 + s * 0.055);
    const len = topPt.distanceTo(botPt);
    const harpStr = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.0028, 0.0028, len, 4)),
      laceCordMat
    );
    harpStr.position.copy(botPt).lerp(topPt, 0.5);
    harpStr.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      topPt.clone().sub(botPt).normalize()
    );
    harpStr.userData.__noCastShadow = true;
    adungu.add(harpStr);
  }
  staticBatchGroup.add(adungu);

  // Compact Amadinda Hardwood Xylophone on Reed Mat (3.42, 1.98)
  const amadinda = new THREE.Group();
  amadinda.name = 'NdereAmadindaXylophone';
  amadinda.position.set(3.42, ndereGroundHeightAt(3.42, 2.02) + 0.025, 2.02);
  amadinda.rotation.y = 0.12;
  for (const bx of [-0.14, 0.14]) {
    const rail = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.042, 0.045, 0.72, 8)),
      darkTimberMat
    );
    rail.rotation.x = Math.PI * 0.5;
    rail.position.set(bx, 0.045, 0);
    rail.userData.__noCastShadow = true;
    amadinda.add(rail);
  }
  for (let k = 0; k < 7; k++) {
    const barW = 0.44 - k * 0.022;
    const key = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(barW, 0.026, 0.068)), timberMat);
    key.position.set(0, 0.095, -0.27 + k * 0.09);
    key.userData.__noCastShadow = true;
    amadinda.add(key);
  }
  staticBatchGroup.add(amadinda);

  batchStaticGroupByMaterial(staticBatchGroup, {
    trackedGeos,
    namePrefix: 'NdereStatic',
  });

  // =========================================================================
  // 9. MOONLIT CULTURAL VILLAGE FLORA (Matooke, Hibiscus, Bougainvillea & Ferns)
  // =========================================================================
  const ndereBananaGroves = buildOptimizedBananaGroves({
    clumps: [
      { x: -9.6, z: -7.4, seed: 951, scale: 0.96, rotY: 0.6 },
      { x: 9.8, z: -6.8, seed: 952, scale: 0.94, rotY: 2.1 },
      { x: -8.6, z: -11.4, seed: 953, scale: 1.0, rotY: 1.4 },
      { x: 10.6, z: 5.8, seed: 954, scale: 0.92, rotY: 2.9 },
    ],
    heightAt: ndereGroundHeightAt,
    textures: options.textures,
    isSoftwareGl: options.isSoftwareGl,
    shadowsEnabled: shadowsActive(),
    namePrefix: 'NdereMatookeGroves',
  });
  group.add(ndereBananaGroves.group);

  const ndereFloraPlacements: FloraPlacement[] = [
    // Flowering Bougainvillea & Hibiscus framing the pavilion steps, stage wings & village huts
    { species: 'bougainvillea', x: -3.6, z: -4.9, scale: 1.12 },
    { species: 'bougainvillea', x: -3.6, z: 3.7, scale: 1.12 },
    { species: 'bougainvillea', x: -4.1, z: -9.8, scale: 1.08 },
    { species: 'bougainvillea', x: 4.3, z: -9.6, scale: 1.08 },
    { species: 'hibiscus', x: -8.8, z: -5.2, scale: 1.05 },
    { species: 'hibiscus', x: 8.8, z: -4.6, scale: 1.05 },
    { species: 'hibiscus', x: 6.2, z: 7.4, scale: 1.02 },
    // Aloe vera beside thatched hut plinths & pavilion stairs
    { species: 'aloe', x: -4.6, z: -7.1, scale: 0.88 },
    { species: 'aloe', x: 4.7, z: -6.4, scale: 0.88 },
    { species: 'aloe', x: 5.5, z: 5.0, scale: 0.88 },
    { species: 'aloe', x: -3.5, z: 1.2, scale: 0.84 },
    // Broadleaf colcoasia/ebibombo & ferns around hut shade and rear pavilion
    { species: 'broadleaf', x: -9.1, z: -8.4, scale: 1.0 },
    { species: 'broadleaf', x: 9.2, z: -7.8, scale: 1.0 },
    { species: 'fern', x: -7.9, z: 2.8, scale: 0.95 },
    { species: 'fern', x: -7.9, z: -3.4, scale: 0.95 },
    { species: 'fern', x: 8.2, z: 2.9, scale: 0.95 },
    // Stacked firewood / fallen twigs beside campfire clearing
    { species: 'fallenTwig', x: 1.85, z: -6.6, scale: 1.15 },
    { species: 'fallenTwig', x: 3.45, z: -6.4, scale: 1.1 },
  ];

  // Outer festival perimeter wild bushes, lantana, ferns & ground litter under outer oak trees
  for (const [ox, oz] of [
    [-11.4, -9.2],
    [11.6, -8.8],
    [-11.8, 3.8],
    [11.4, 4.2],
    [-8.8, 9.8],
    [9.0, 9.6],
  ]) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + ox * 0.15;
      const rad = 0.85 + (k % 2) * 0.7;
      ndereFloraPlacements.push({
        species: k === 0 ? 'fern' : k === 1 ? 'lantana' : k === 2 ? 'wildBush' : 'fallenLeaves',
        x: ox + Math.cos(a) * rad,
        z: oz + Math.sin(a) * rad,
        scale: 0.95 + (k % 2) * 0.25,
      });
    }
  }

  const ndereFloraLayer = buildUgandanEcosystemLayer({
    name: 'NdereUgandanFlora',
    placements: ndereFloraPlacements,
    heightAt: ndereGroundHeightAt,
    maxAnisotropy: options.maxAnisotropy,
    isSoftwareGl: options.isSoftwareGl,
    shadowsEnabled: shadowsActive(),
    textures: options.textures,
    chunkByQuadrant: true,
    castShadowsOnShrubs: false,
  });
  group.add(ndereFloraLayer.group);

  const ndereGrassCarpet = buildGrassCoverField({
    seed: 202661,
    isSoftwareGl: options.isSoftwareGl,
    receiveShadow: false,
    heightAt: ndereGroundHeightAt,
    fadeStartM: 30,
    fadeEndM: 48,
    softwareDensityScale: 0.3,
    minTallGrassRadius: 14.5,
    customExclude: (x, z) => {
      if (Math.hypot(x, z) < 9.8) return true;
      if (Math.hypot(x - -5.8, z - -0.6) < 3.4) return true; // Pavilion
      if (Math.hypot(x - 0.25, z - -9.6) < 4.5) return true; // Rear stage
      if (Math.hypot(x - -6.5, z - -7.8) < 3.6) return true; // Left hut
      if (Math.hypot(x - 6.6, z - -7.4) < 3.6) return true; // Right hut
      if (Math.hypot(x - 2.6, z - -5.8) < 2.2) return true; // Campfire
      return false;
    },
    circles: [
      {
        cx: 0,
        cz: 0,
        innerRadius: 9.8,
        outerRadius: 28.0,
        count: 1850,
        variantWeights: [0.16, 0.34, 0.28, 0.12, 0.04, 0.0, 0.06],
        minScale: 0.98,
        maxScale: 1.6,
        drynessBias: 0.26,
      },
    ],
  });
  group.add(ndereGrassCarpet.group);

  let lastWetness = -1;
  // Zero-GC animation updates
  const update = (elapsed: number, wetness: number, camPos?: THREE.Vector3) => {
    if (wetness !== lastWetness) {
      lastWetness = wetness;
      wetnessUniform.value = wetness;
    }

    // Gentle firelight flicker + lantern warm breathing
    const fireFlicker =
      0.88 + Math.sin(elapsed * 8.2) * 0.07 + Math.sin(elapsed * 14.7) * 0.05;
    emberPulseUniform.value = fireFlicker;
    campfireLight.intensity = 4.9 * fireFlicker;
    warmLanternFill.intensity = 4.3 + Math.sin(elapsed * 2.4) * 0.18;
    lanternCoreMat.emissiveIntensity = 2.25 + Math.sin(elapsed * 4.5) * 0.16;

    flameConeA.scale.set(
      0.95 + Math.sin(elapsed * 9.5) * 0.08,
      0.92 + Math.sin(elapsed * 12.1) * 0.14,
      0.95 + Math.cos(elapsed * 8.4) * 0.08
    );
    flameConeB.scale.set(
      0.94 + Math.cos(elapsed * 11.2) * 0.09,
      0.9 + Math.cos(elapsed * 13.8) * 0.16,
      0.94 + Math.sin(elapsed * 10.1) * 0.09
    );

    // Subtle twinkling stars
    starMat.opacity = 0.78 + Math.sin(elapsed * 1.4) * 0.12;

    // Rising campfire spark motes (in-place buffer update, distance-gated beyond 42m)
    if (!camPos || camPos.x * camPos.x + camPos.z * camPos.z < 42 * 42) {
      const sAttr = sparkGeo.attributes.position as THREE.BufferAttribute;
      const sArr = sAttr.array as Float32Array;
      for (let i = 0; i < sparkCount; i++) {
        const ph = (sparkPhase[i] + elapsed * 0.34) % 1.0;
        const ang = i * 2.1 + elapsed * 1.4;
        const rad = 0.08 + ph * 0.28;
        sArr[i * 3] = Math.cos(ang) * rad;
        sArr[i * 3 + 1] = 0.22 + ph * 2.15;
        sArr[i * 3 + 2] = Math.sin(ang) * rad;
      }
      sAttr.needsUpdate = true;
    }
  };

  const setShadowsEnabled = (enabled: boolean) => {
    const active = !options.isSoftwareGl && enabled;
    const subRigRoots = new Set<THREE.Object3D>([
      ndereBananaGroves.group,
      ndereFloraLayer.group,
      ndereGrassCarpet.group,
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
    ndereBananaGroves.setShadowsEnabled(enabled);
    ndereFloraLayer.setShadowsEnabled(enabled);
    ndereGrassCarpet.setShadowsEnabled(enabled);
  };
  setShadowsEnabled(options.shadowsEnabled());
  freezeStaticMatrices(group, true);

  const dispose = () => {
    ndereBananaGroves.dispose();
    ndereFloraLayer.dispose();
    ndereGrassCarpet.dispose();
    for (const g of trackedGeos) g.dispose();
    for (const t of trackedTexs) t.dispose();
    for (const m of trackedMats) m.dispose();
    trackedGeos.clear();
    trackedTexs.clear();
    trackedMats.clear();
  };

  return { group, update, setShadowsEnabled, dispose };
}

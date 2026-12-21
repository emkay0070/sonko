import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildStratifiedRockGeometry } from './environmentFoundation';
import { markAsSharedResource } from './modelLoader';
import { CompoundTextureLibrary } from './pbrTextures';
import { freezeStaticMatrices } from './staticBatching';
import { applyNaturalWindShader } from './treeWind';

// ============================================================================
// DETERMINISTIC PRNG & PROCEDURAL NORMAL HELPER
// ============================================================================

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

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function buildNormalFromHeights(
  heights: Float32Array,
  w: number,
  h: number,
  strength: number,
  maxAniso: number
): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(w - 1, x + 1);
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
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = Math.min(4, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// PROCEDURAL EAST AFRICAN BOTANICAL TEXTURE ATLASES (Zero External URLs)
// ============================================================================

export interface UgandanFloraTextureSet {
  bougainvilleaMap: THREE.CanvasTexture;
  bougainvilleaNormal: THREE.DataTexture;
  hibiscusMap: THREE.CanvasTexture;
  hibiscusNormal: THREE.DataTexture;
  lantanaMap: THREE.CanvasTexture;
  lantanaNormal: THREE.DataTexture;
  pawpawLeafMap: THREE.CanvasTexture;
  pawpawBarkMap: THREE.CanvasTexture;
  fernFrondMap: THREE.CanvasTexture;
  broadleafPlantMap: THREE.CanvasTexture;
  cassavaLeafMap: THREE.CanvasTexture;
  maizeLeafMap: THREE.CanvasTexture;
  papyrusHeadMap: THREE.CanvasTexture;
  wildBushMap: THREE.CanvasTexture;
  leafLitterMap: THREE.CanvasTexture;
}

function finalizeSpriteTexture(
  canvas: HTMLCanvasElement,
  strength: number,
  maxAniso: number
): { map: THREE.CanvasTexture; normal: THREE.DataTexture } {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.getImageData(0, 0, w, h).data;
  const heights = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = img[i * 4 + 3] / 255;
    if (a > 0.08) {
      const lum = (img[i * 4] * 0.28 + img[i * 4 + 1] * 0.57 + img[i * 4 + 2] * 0.15) / 255;
      heights[i] = 0.25 + lum * 0.75;
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, Math.max(1, maxAniso));
  map.needsUpdate = true;
  markAsSharedResource(map);

  const normal = buildNormalFromHeights(heights, w, h, strength, maxAniso);
  markAsSharedResource(normal);
  return { map, normal };
}

function drawOvateLeaf(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  ang: number,
  len: number,
  wid: number,
  cBase: string,
  cTip: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  const grad = ctx.createLinearGradient(0, -len * 0.5, 0, len * 0.5);
  grad.addColorStop(0, cBase);
  grad.addColorStop(0.65, cTip);
  grad.addColorStop(1, cTip);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.52);
  ctx.bezierCurveTo(wid * 0.92, -len * 0.22, wid * 0.85, len * 0.24, 0, len * 0.52);
  ctx.bezierCurveTo(-wid * 0.85, len * 0.24, -wid * 0.92, -len * 0.22, 0, -len * 0.52);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(182, 214, 114, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.44);
  ctx.lineTo(0, len * 0.44);
  ctx.stroke();
  ctx.restore();
}

function buildBougainvilleaTexture(maxAniso: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(5101);
  const cxCenter = size * 0.5;
  const cyCenter = size * 0.54;

  // Dense golden-angle shingled foliage puff (no harsh brown sticks)
  const leafCount = 64;
  for (let i = 0; i < leafCount; i++) {
    const t = i / (leafCount - 1);
    const r = Math.sqrt(t) * size * 0.36;
    const theta = i * 2.399963 + (rng() - 0.5) * 0.18;
    const cx = cxCenter + Math.cos(theta) * r;
    const cy = cyCenter + Math.sin(theta) * r * 0.94;
    const ang = theta + Math.PI * 0.5 + (rng() - 0.5) * 0.55;
    const isOuter = r > size * 0.2;
    drawOvateLeaf(
      ctx,
      cx,
      cy,
      ang,
      (isOuter ? 24 : 28) + rng() * 11,
      (isOuter ? 12 : 14) + rng() * 5,
      isOuter ? '#2a561e' : '#1b3d14',
      isOuter ? '#5c9338' : '#3a6c25'
    );
  }

  // Abundant 3-bract papery bougainvillea clusters nested across the outer foliage dome
  for (let i = 0; i < 28; i++) {
    const r = (0.14 + Math.sqrt(rng()) * 0.84) * size * 0.35;
    const theta = i * 2.399963 + 0.7 + (rng() - 0.5) * 0.28;
    const cx = cxCenter + Math.cos(theta) * r;
    const cy = cyCenter - 8 + Math.sin(theta) * r * 0.92;
    const rotBase = rng() * Math.PI * 2;
    const bractTone = rng();
    const colA = bractTone < 0.45 ? '#e298ce' : bractTone < 0.8 ? '#f2c0e5' : '#d26cb6';
    const colB = bractTone < 0.45 ? '#fce4f6' : '#ffffff';
    for (let b = 0; b < 3; b++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotBase + (b / 3) * Math.PI * 2);
      const len = 13 + rng() * 7;
      const wid = len * 0.74;
      const grad = ctx.createLinearGradient(0, 0, 0, len);
      grad.addColorStop(0, colA);
      grad.addColorStop(1, colB);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(wid, len * 0.3, wid * 0.78, len * 0.92, 0, len);
      ctx.bezierCurveTo(-wid * 0.78, len * 0.92, -wid, len * 0.3, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#fff5d0';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeSpriteTexture(c, 1.8, maxAniso);
}

function buildHibiscusTexture(maxAniso: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(5209);
  const cxCenter = size * 0.5;
  const cyCenter = size * 0.54;

  // Lush shingled dark-emerald hibiscus foliage cluster (zero exposed stick lines)
  const leafCount = 62;
  for (let i = 0; i < leafCount; i++) {
    const t = i / (leafCount - 1);
    const r = Math.sqrt(t) * size * 0.36;
    const theta = i * 2.399963 + (rng() - 0.5) * 0.2;
    const cx = cxCenter + Math.cos(theta) * r;
    const cy = cyCenter + Math.sin(theta) * r * 0.94;
    const ang = theta + Math.PI * 0.5 + (rng() - 0.5) * 0.6;
    const isOuter = r > size * 0.19;
    drawOvateLeaf(
      ctx,
      cx,
      cy,
      ang,
      (isOuter ? 26 : 30) + rng() * 12,
      (isOuter ? 14 : 16) + rng() * 5,
      isOuter ? '#204b19' : '#143510',
      isOuter ? '#4d8a32' : '#2e5f1e'
    );
  }

  // Iconic 5-petal tropical Hibiscus flowers + projecting staminal column
  for (let f = 0; f < 11; f++) {
    const r = (0.16 + Math.sqrt((f + 0.5) / 11) * 0.78) * size * 0.31;
    const theta = f * 2.399963 + 1.1;
    const fx = cxCenter + Math.cos(theta) * r;
    const fy = cyCenter - 6 + Math.sin(theta) * r * 0.88;
    const rPetal = 13 + rng() * 5;
    const rot = rng() * Math.PI * 2;
    for (let p = 0; p < 5; p++) {
      ctx.save();
      ctx.translate(fx, fy);
      ctx.rotate(rot + (p / 5) * Math.PI * 2);
      const grad = ctx.createRadialGradient(0, rPetal * 0.18, 2, 0, rPetal * 0.55, rPetal);
      grad.addColorStop(0, '#5a0c10');
      grad.addColorStop(0.32, '#c82020');
      grad.addColorStop(1, '#ea4c3e');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(rPetal * 0.7, rPetal * 0.25, rPetal * 0.65, rPetal, 0, rPetal);
      ctx.bezierCurveTo(-rPetal * 0.65, rPetal, -rPetal * 0.7, rPetal * 0.25, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = '#f2d068';
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(rot) * rPetal * 0.68, fy + Math.sin(rot) * rPetal * 0.68);
    ctx.stroke();
    ctx.fillStyle = '#ffe578';
    ctx.beginPath();
    ctx.arc(fx + Math.cos(rot) * rPetal * 0.68, fy + Math.sin(rot) * rPetal * 0.68, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeSpriteTexture(c, 1.85, maxAniso);
}

function buildLantanaTexture(maxAniso: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(5317);
  const cxCenter = size * 0.5;
  const cyCenter = size * 0.54;

  // Dense crinkled golden-angle lantana foliage puff
  const leafCount = 72;
  for (let i = 0; i < leafCount; i++) {
    const t = i / (leafCount - 1);
    const r = Math.sqrt(t) * size * 0.36;
    const theta = i * 2.399963 + (rng() - 0.5) * 0.22;
    const cx = cxCenter + Math.cos(theta) * r;
    const cy = cyCenter + Math.sin(theta) * r * 0.94;
    const isOuter = r > size * 0.2;
    drawOvateLeaf(
      ctx,
      cx,
      cy,
      theta + Math.PI * 0.5 + (rng() - 0.5) * 0.7,
      (isOuter ? 20 : 24) + rng() * 9,
      (isOuter ? 10 : 12) + rng() * 4,
      isOuter ? '#2d531e' : '#1d3c13',
      isOuter ? '#5d8a34' : '#3d6824'
    );
  }

  // Bi-color Lantana camara flower umbels (warm tangerine outer florets + sunny gold center)
  for (let u = 0; u < 18; u++) {
    const r = (0.14 + Math.sqrt((u + 0.5) / 18) * 0.82) * size * 0.33;
    const theta = u * 2.399963 + 0.5;
    const ux = cxCenter + Math.cos(theta) * r;
    const uy = cyCenter - 6 + Math.sin(theta) * r * 0.88;
    for (let fl = 0; fl < 9; fl++) {
      const a = (fl / 9) * Math.PI * 2 + rng() * 0.3;
      const rad = fl === 0 ? 0 : 6.2 + rng() * 2.4;
      ctx.fillStyle = fl < 3 ? '#f4c83c' : fl < 6 ? '#ea7a28' : '#d6442a';
      ctx.beginPath();
      ctx.arc(ux + Math.cos(a) * rad, uy + Math.sin(a) * rad, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finalizeSpriteTexture(c, 1.8, maxAniso);
}

function buildWildBushTexture(maxAniso: number) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(5419);
  const cxCenter = size * 0.5;
  const cyCenter = size * 0.54;

  // Plush multi-layer leaf cloud tinted dynamically by instanceColor for multi-species shrubs
  const leafCount = 74;
  for (let i = 0; i < leafCount; i++) {
    const t = i / (leafCount - 1);
    const r = Math.sqrt(t) * size * 0.37;
    const theta = i * 2.399963 + (rng() - 0.5) * 0.2;
    const cx = cxCenter + Math.cos(theta) * r;
    const cy = cyCenter + Math.sin(theta) * r * 0.94;
    const isOuter = r > size * 0.2;
    const shade = rng();
    drawOvateLeaf(
      ctx,
      cx,
      cy,
      theta + Math.PI * 0.5 + (rng() - 0.5) * 0.65,
      (isOuter ? 24 : 28) + rng() * 11,
      (isOuter ? 12 : 14) + rng() * 5,
      isOuter ? (shade < 0.45 ? '#355c24' : '#436e2c') : '#244419',
      isOuter ? (shade < 0.45 ? '#729f46' : '#8ab656') : '#517d33'
    );
  }

  // Subtle wildflower cream/gold buds on outer tips
  for (let w = 0; w < 11; w++) {
    const r = (0.38 + rng() * 0.55) * size * 0.32;
    const theta = w * 2.399963 + 1.4;
    const wx = cxCenter + Math.cos(theta) * r;
    const wy = cyCenter - 6 + Math.sin(theta) * r * 0.88;
    ctx.fillStyle = w % 2 === 0 ? '#f0e9bc' : '#e4be4c';
    ctx.beginPath();
    ctx.arc(wx, wy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeSpriteTexture(c, 1.9, maxAniso).map;
}

function buildPawpawLeafTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const cx = size * 0.5;
  const cy = size * 0.56;
  // Petiole stem entry
  ctx.strokeStyle = '#788e3f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.95);
  ctx.lineTo(cx, cy);
  ctx.stroke();

  // 7 deeply incised palmate lobes (signature Carica papaya silhouette)
  const lobeAngles = [-1.95, -1.32, -0.68, 0, 0.68, 1.32, 1.95];
  const lobeLens = [0.24, 0.34, 0.44, 0.48, 0.44, 0.34, 0.24];
  for (let i = 0; i < lobeAngles.length; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(lobeAngles[i]);
    const len = size * lobeLens[i];
    const w = len * 0.32;
    const grad = ctx.createLinearGradient(0, 0, 0, -len);
    grad.addColorStop(0, '#3e6d24');
    grad.addColorStop(0.55, '#53862f');
    grad.addColorStop(1, '#71a33d');
    ctx.fillStyle = grad;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-w * 0.4, -len * 0.32, -w, -len * 0.58);
    ctx.quadraticCurveTo(-w * 0.5, -len * 0.85, 0, -len);
    ctx.quadraticCurveTo(w * 0.5, -len * 0.85, w, -len * 0.58);
    ctx.quadraticCurveTo(w * 0.4, -len * 0.32, 0, 0);
    ctx.fill();

    // Cream-yellow main rib vein
    ctx.strokeStyle = '#a8c362';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -len * 0.88);
    ctx.stroke();
    ctx.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, maxAniso);
  map.needsUpdate = true;
  markAsSharedResource(map);
  return map;
}

function buildPawpawBarkTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(5521);

  ctx.fillStyle = '#8b8373';
  ctx.fillRect(0, 0, size, size);

  // Characteristic diamond leaf-scar rings along Carica papaya trunk
  for (let y = 8; y < size; y += 16) {
    ctx.fillStyle = 'rgba(62, 54, 42, 0.34)';
    ctx.fillRect(0, y, size, 3);
    for (let x = (y % 32 === 8 ? 10 : 26); x < size; x += 36) {
      ctx.fillStyle = '#625747';
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 11, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#a59b89';
      ctx.beginPath();
      ctx.ellipse(x, y + 8, 7, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,238,0.06)' : 'rgba(35,30,24,0.07)';
    ctx.fillRect(rng() * size, rng() * size, 4, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, maxAniso);
  tex.needsUpdate = true;
  markAsSharedResource(tex);
  return tex;
}

function buildFernFrondTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.strokeStyle = '#3d5e22';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.lineTo(size * 0.5, size * 0.06);
  ctx.stroke();

  // 16 pairs of tapering feathery fern pinnae
  const pairs = 17;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const y = size * (0.9 - t * 0.8);
    const span = size * (0.14 + Math.sin(t * Math.PI * 0.88) * 0.3) * (1 - t * 0.45);
    for (const side of [-1, 1]) {
      const grad = ctx.createLinearGradient(size * 0.5, y, size * 0.5 + side * span, y - 8);
      grad.addColorStop(0, '#2e581e');
      grad.addColorStop(0.55, '#4c802e');
      grad.addColorStop(1, '#75a643');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(size * 0.5, y + 3);
      ctx.quadraticCurveTo(size * 0.5 + side * span * 0.55, y - 9, size * 0.5 + side * span, y - 7);
      ctx.quadraticCurveTo(size * 0.5 + side * span * 0.5, y + 5, size * 0.5, y - 3);
      ctx.closePath();
      ctx.fill();
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, maxAniso);
  map.needsUpdate = true;
  markAsSharedResource(map);
  return map;
}

function buildBroadleafGroundTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Heart-shaped arrowleaf / wild taro (Colocasia) blade
  ctx.strokeStyle = '#6e933b';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.lineTo(size * 0.5, size * 0.14);
  ctx.stroke();

  const grad = ctx.createLinearGradient(0, size * 0.1, 0, size * 0.88);
  grad.addColorStop(0, '#6a983a');
  grad.addColorStop(0.5, '#467427');
  grad.addColorStop(1, '#2b4f18');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.1);
  ctx.bezierCurveTo(size * 0.92, size * 0.34, size * 0.9, size * 0.88, size * 0.52, size * 0.72);
  ctx.lineTo(size * 0.5, size * 0.64);
  ctx.lineTo(size * 0.48, size * 0.72);
  ctx.bezierCurveTo(size * 0.1, size * 0.88, size * 0.08, size * 0.34, size * 0.5, size * 0.1);
  ctx.fill();

  // Prominent pale midrib & radiating lateral veins
  ctx.strokeStyle = 'rgba(176, 210, 102, 0.52)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.66);
  ctx.lineTo(size * 0.5, size * 0.14);
  for (let v = 0; v < 5; v++) {
    const vy = size * (0.24 + v * 0.09);
    const vx = size * (0.15 + v * 0.03);
    ctx.moveTo(size * 0.5, vy);
    ctx.quadraticCurveTo(size * 0.5 + vx * 0.55, vy + 6, size * 0.5 + vx, vy + 12);
    ctx.moveTo(size * 0.5, vy);
    ctx.quadraticCurveTo(size * 0.5 - vx * 0.55, vy + 6, size * 0.5 - vx, vy + 12);
  }
  ctx.stroke();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, maxAniso);
  map.needsUpdate = true;
  markAsSharedResource(map);
  return map;
}

function buildCassavaTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const cx = size * 0.5;
  const cy = size * 0.56;
  // Signature reddish-pinkish cassava leaf petiole
  ctx.strokeStyle = '#8b4636';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, size * 0.94);
  ctx.lineTo(cx, cy);
  ctx.stroke();

  // 7 slender digitate lance-shaped leaflets radiating from central point
  const angles = [-2.0, -1.35, -0.68, 0, 0.68, 1.35, 2.0];
  const lens = [0.22, 0.34, 0.42, 0.46, 0.42, 0.34, 0.22];
  for (let i = 0; i < angles.length; i++) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angles[i]);
    const len = size * lens[i];
    const w = len * 0.17;
    const grad = ctx.createLinearGradient(0, 0, 0, -len);
    grad.addColorStop(0, '#2e571e');
    grad.addColorStop(0.55, '#477b2b');
    grad.addColorStop(1, '#689c3b');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-w, -len * 0.35, -w * 0.85, -len * 0.72, 0, -len);
    ctx.bezierCurveTo(w * 0.85, -len * 0.72, w, -len * 0.35, 0, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(170, 204, 102, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -len * 0.92);
    ctx.stroke();
    ctx.restore();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, maxAniso);
  map.needsUpdate = true;
  markAsSharedResource(map);
  return map;
}

function buildMaizeRibbonTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, size, 0, 0);
  grad.addColorStop(0, '#3e6220');
  grad.addColorStop(0.55, '#628e2f');
  grad.addColorStop(1, '#84ad42');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(size * 0.42, size);
  ctx.quadraticCurveTo(size * 0.28, size * 0.5, size * 0.5, 8);
  ctx.quadraticCurveTo(size * 0.72, size * 0.5, size * 0.58, size);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#c4d884';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size);
  ctx.lineTo(size * 0.5, 16);
  ctx.stroke();

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, maxAniso);
  map.needsUpdate = true;
  markAsSharedResource(map);
  return map;
}

function buildPapyrusHeadTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(5699);

  // Crown bract collar
  ctx.fillStyle = '#4e6f29';
  ctx.beginPath();
  ctx.arc(size * 0.5, size * 0.56, 12, 0, Math.PI * 2);
  ctx.fill();

  // Radial sweeping golden-emerald umbel rays (Cyperus papyrus)
  for (let r = 0; r < 58; r++) {
    const a = (r / 58) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    const len = size * (0.28 + rng() * 0.16);
    const ex = size * 0.5 + Math.cos(a) * len;
    const ey = size * 0.56 + Math.sin(a) * len + len * 0.22; // gentle fountain droop
    const cx = size * 0.5 + Math.cos(a) * len * 0.55;
    const cy = size * 0.56 + Math.sin(a) * len * 0.35 - 18;
    const grad = ctx.createLinearGradient(size * 0.5, size * 0.56, ex, ey);
    grad.addColorStop(0, '#446a22');
    grad.addColorStop(0.7, '#7ca23e');
    grad.addColorStop(1, '#baa652');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, size * 0.56);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, maxAniso);
  map.needsUpdate = true;
  markAsSharedResource(map);
  return map;
}

function buildLeafLitterTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = mulberry32(5791);

  const palettes = [
    ['#6b4822', '#895e2d'],
    ['#875e29', '#a67638'],
    ['#54371d', '#704b27'],
    ['#75632f', '#957e3e'],
  ];
  for (let i = 0; i < 24; i++) {
    const px = size * (0.15 + rng() * 0.7);
    const py = size * (0.15 + rng() * 0.7);
    if (Math.hypot(px - size * 0.5, py - size * 0.5) > size * 0.44) continue;
    const pal = palettes[i % palettes.length];
    drawOvateLeaf(ctx, px, py, rng() * Math.PI * 2, 22 + rng() * 20, 8 + rng() * 7, pal[0], pal[1]);
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(4, maxAniso);
  map.needsUpdate = true;
  markAsSharedResource(map);
  return map;
}

let cachedFloraTextures: UgandanFloraTextureSet | null = null;

export function getUgandanFloraTextures(maxAnisotropy: number): UgandanFloraTextureSet {
  if (cachedFloraTextures) return cachedFloraTextures;
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  const boug = buildBougainvilleaTexture(aniso);
  const hib = buildHibiscusTexture(aniso);
  const lant = buildLantanaTexture(aniso);

  cachedFloraTextures = {
    bougainvilleaMap: boug.map,
    bougainvilleaNormal: boug.normal,
    hibiscusMap: hib.map,
    hibiscusNormal: hib.normal,
    lantanaMap: lant.map,
    lantanaNormal: lant.normal,
    pawpawLeafMap: buildPawpawLeafTexture(aniso),
    pawpawBarkMap: buildPawpawBarkTexture(aniso),
    fernFrondMap: buildFernFrondTexture(aniso),
    broadleafPlantMap: buildBroadleafGroundTexture(aniso),
    cassavaLeafMap: buildCassavaTexture(aniso),
    maizeLeafMap: buildMaizeRibbonTexture(aniso),
    papyrusHeadMap: buildPapyrusHeadTexture(aniso),
    wildBushMap: buildWildBushTexture(aniso),
    leafLitterMap: buildLeafLitterTexture(aniso),
  };
  return cachedFloraTextures;
}

// ============================================================================
// REUSABLE BOTANICAL GEOMETRY PROTOTYPES
// ============================================================================

function mergePartList(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Volumetric multi-puff bush cluster geometry (for Bougainvillea, Hibiscus, Lantana, Wild Bushes)
 * 12–14 smaller tilted, cupped foliage rosettes arranged as a rounded shrub dome with soft outward normals.
 */
function buildLayeredBushClusterGeo(rosetteCount = 13, radius = 0.56, height = 0.85, seed = 101): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const planes: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scale = new THREE.Vector3(1, 1, 1);

  const count = Math.max(10, Math.min(16, rosetteCount < 8 ? rosetteCount * 2 + 2 : rosetteCount));
  const cShadow = new THREE.Color('#4a5a38');
  const cSun = new THREE.Color('#ffffff');
  const cTmp = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const tierFrac = i / Math.max(1, count - 1);
    const yaw = i * 2.399963 + (rng() - 0.5) * 0.42;
    const isCrown = tierFrac > 0.72;
    const isCollar = tierFrac < 0.42;

    const pw = radius * (isCrown ? 1.05 : isCollar ? 1.18 : 1.12) * (0.86 + rng() * 0.24);
    const ph = height * (isCrown ? 0.62 : isCollar ? 0.74 : 0.68) * (0.88 + rng() * 0.22);
    const p = new THREE.PlaneGeometry(pw, ph, 2, 2);
    const pRaw = p.attributes.position as THREE.BufferAttribute;
    const bulge = Math.min(pw, ph) * 0.16;
    for (let v = 0; v < pRaw.count; v++) {
      const vx = pRaw.getX(v);
      const vy = pRaw.getY(v);
      const nx = vx / Math.max(0.01, pw * 0.5);
      const ny = vy / Math.max(0.01, ph * 0.5);
      pRaw.setZ(v, (1.0 - Math.min(1.4, nx * nx + ny * ny) * 0.68) * bulge);
    }
    p.translate(0, ph * 0.42, 0);
    p.computeVertexNormals();

    const radialOff = isCrown ? radius * (0.04 + rng() * 0.12) : radius * (0.14 + (1 - tierFrac) * 0.22);
    const tiltOut = isCrown ? 0.22 + rng() * 0.34 : isCollar ? 0.76 + rng() * 0.36 : 0.46 + rng() * 0.34;
    const baseY = isCrown ? height * (0.36 + rng() * 0.14) : isCollar ? 0.02 + rng() * 0.08 : height * (0.16 + rng() * 0.12);

    pos.set(Math.sin(yaw) * radialOff, baseY, Math.cos(yaw) * radialOff);
    euler.set(tiltOut, yaw, (rng() - 0.5) * 0.35, 'YXZ');
    quat.setFromEuler(euler);
    mat4.compose(pos, quat, scale);
    p.applyMatrix4(mat4);

    // Inner-core to outer-crown soft botanical AO gradient
    const vCount = p.attributes.position.count;
    const cols = new Float32Array(vCount * 3);
    const pPos = p.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < vCount; v++) {
      const px = pPos.getX(v);
      const py = pPos.getY(v);
      const pz = pPos.getZ(v);
      const radialT = THREE.MathUtils.clamp(Math.hypot(px, pz) / Math.max(0.15, radius * 1.15), 0, 1);
      const heightT = THREE.MathUtils.clamp(py / Math.max(0.2, height), 0, 1);
      const ao = THREE.MathUtils.clamp(0.26 + heightT * 0.56 + radialT * 0.26, 0.26, 1.0);
      cTmp.copy(cShadow).lerp(cSun, ao);
      cols[v * 3] = cTmp.r;
      cols[v * 3 + 1] = cTmp.g;
      cols[v * 3 + 2] = cTmp.b;
    }
    p.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    planes.push(p);
  }

  const merged = mergePartList(planes);
  // Blend rosette normals toward a smooth outward shrub dome so overlapping puffs shade like soft 3D foliage
  const mPos = merged.attributes.position as THREE.BufferAttribute;
  const mNrm = merged.attributes.normal as THREE.BufferAttribute;
  const out = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const midY = height * 0.38;
  for (let i = 0; i < mPos.count; i++) {
    out.set(mPos.getX(i), mPos.getY(i) - midY, mPos.getZ(i));
    if (out.lengthSq() > 1e-5) out.normalize();
    else out.set(0, 1, 0);
    nrm.fromBufferAttribute(mNrm, i).lerp(out, 0.84).normalize();
    mNrm.setXYZ(i, nrm.x, nrm.y, nrm.z);
  }
  return merged;
}

/**
 * 3D Arched Pinnate Fern / Broadleaf Rosette Geometry (10 arching fanned fronds with vertex AO)
 */
function buildFernRosetteGeo(frondCount = 10, height = 0.58, spread = 0.62, seed = 202): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const cRoot = new THREE.Color('#5a6d48');
  const cTip = new THREE.Color('#ffffff');
  const cTmp = new THREE.Color();

  for (let i = 0; i < frondCount; i++) {
    const yaw = (i / frondCount) * Math.PI * 2 + (rng() - 0.5) * 0.32;
    const isOuter = i % 2 === 0;
    const fLen = spread * (isOuter ? 1.05 : 0.82) * (0.85 + rng() * 0.3);
    const fW = fLen * 0.56;
    const g = new THREE.PlaneGeometry(fW, fLen, 2, 4);
    g.translate(0, fLen * 0.5, 0);

    const pos = g.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const droop = isOuter ? 0.58 : 0.34;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let v = 0; v < pos.count; v++) {
      const lx = pos.getX(v);
      const ly = pos.getY(v);
      const t = THREE.MathUtils.clamp(ly / fLen, 0, 1);
      const archY = Math.sin(t * Math.PI * 0.68) * height * (isOuter ? 0.85 : 1.05) + Math.abs(lx) * 0.14;
      const archZ = t * t * fLen * droop + t * 0.12;
      const wx = lx * cosY + archZ * sinY;
      const wz = -lx * sinY + archZ * cosY;
      pos.setXYZ(v, wx, archY, wz);

      cTmp.copy(cRoot).lerp(cTip, 0.25 + t * 0.75);
      cols[v * 3] = cTmp.r;
      cols[v * 3 + 1] = cTmp.g;
      cols[v * 3 + 2] = cTmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = mergePartList(parts);
  const mPos = merged.attributes.position as THREE.BufferAttribute;
  const mNrm = merged.attributes.normal as THREE.BufferAttribute;
  const out = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  for (let i = 0; i < mPos.count; i++) {
    out.set(mPos.getX(i) * 1.4, 0.75 + mPos.getY(i), mPos.getZ(i) * 1.4).normalize();
    nrm.fromBufferAttribute(mNrm, i).lerp(out, 0.65).normalize();
    mNrm.setXYZ(i, nrm.x, nrm.y, nrm.z);
  }
  return merged;
}

/**
 * 3D Succulent Aloe Vera Rosette Geometry (double-whorl curved fleshy spiked blades, zero texture needed)
 */
function buildAloeRosetteGeo(seed = 303): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const cCore = new THREE.Color('#284b2c');
  const cMid = new THREE.Color('#4a7d47');
  const cTip = new THREE.Color('#98b470');
  const cTmp = new THREE.Color();

  const bladeCount = 12;
  for (let i = 0; i < bladeCount; i++) {
    const outer = i < 7;
    const yaw = (i / (outer ? 7 : 5)) * Math.PI * 2 + (outer ? 0 : 0.4) + (rng() - 0.5) * 0.22;
    const len = outer ? 0.42 + rng() * 0.1 : 0.28 + rng() * 0.08;
    const pitch = outer ? 0.68 + rng() * 0.18 : 0.28 + rng() * 0.14;
    const segs = 4;

    const verts: number[] = [];
    const uvs: number[] = [];
    const cols: number[] = [];
    const idx: number[] = [];

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const hw = (1 - t * 0.88) * (outer ? 0.048 : 0.036);
      const rForward = Math.sin(pitch) * len * t + t * t * 0.06;
      const yVal = Math.cos(pitch) * len * t;
      const thick = (1 - t) * 0.022;

      if (t < 0.5) cTmp.copy(cCore).lerp(cMid, t * 2);
      else cTmp.copy(cMid).lerp(cTip, (t - 0.5) * 2);

      // Left edge, curved concave spine, Right edge
      const pts: Array<[number, number, number]> = [
        [-hw, rForward, yVal + thick * 0.4],
        [0, rForward + thick * 0.7, yVal],
        [hw, rForward, yVal + thick * 0.4],
      ];
      for (let k = 0; k < 3; k++) {
        const [lx, lz, ly] = pts[k];
        const wx = lx * cosY + lz * sinY;
        const wz = -lx * sinY + lz * cosY;
        verts.push(wx, ly, wz);
        uvs.push(k * 0.5, t);
        const shade = k === 1 ? 0.92 : 1.05;
        cols.push(Math.min(1, cTmp.r * shade), Math.min(1, cTmp.g * shade), Math.min(1, cTmp.b * shade));
      }
    }

    for (let s = 0; s < segs; s++) {
      const r0 = s * 3;
      const r1 = (s + 1) * 3;
      idx.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
      idx.push(r0 + 1, r0 + 2, r1 + 1, r0 + 2, r1 + 2, r1 + 1);
    }

    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    bGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    bGeo.setIndex(idx);
    bGeo.computeVertexNormals();
    parts.push(bGeo);
  }
  return mergePartList(parts);
}

/**
 * Ugandan Maize Stalk (Jointed culm + arching leaves + golden tassel + green-husked cob!)
 * Separated into leaf part & stalk/cob part cleanly via vertexColors in one compact mesh.
 */
function buildMaizeStalkParts(seed = 404): { stalkGeo: THREE.BufferGeometry; bladeGeo: THREE.BufferGeometry } {
  const rng = mulberry32(seed);
  const stalkParts: THREE.BufferGeometry[] = [];
  const bladeParts: THREE.BufferGeometry[] = [];

  const stalkH = 1.85 + rng() * 0.35;
  const stem = new THREE.CylinderGeometry(0.016, 0.032, stalkH, 6);
  stem.translate(0, stalkH * 0.5, 0);
  const stemPos = stem.attributes.position as THREE.BufferAttribute;
  const stemCol = new Float32Array(stemPos.count * 3);
  const cStemBot = new THREE.Color('#667432');
  const cStemTop = new THREE.Color('#809e40');
  const cTmp = new THREE.Color();
  for (let i = 0; i < stemPos.count; i++) {
    cTmp.copy(cStemBot).lerp(cStemTop, THREE.MathUtils.clamp(stemPos.getY(i) / stalkH, 0, 1));
    stemCol[i * 3] = cTmp.r;
    stemCol[i * 3 + 1] = cTmp.g;
    stemCol[i * 3 + 2] = cTmp.b;
  }
  stem.setAttribute('color', new THREE.BufferAttribute(stemCol, 3));
  stalkParts.push(stem);

  // Two ripening maize ears/cobs angled off the mid-stalk
  for (let e = 0; e < 2; e++) {
    const cob = new THREE.CylinderGeometry(0.022, 0.038, 0.24, 6);
    const ea = e * 2.6 + rng();
    cob.rotateZ(0.45);
    cob.rotateY(ea);
    cob.translate(Math.cos(ea) * 0.055, stalkH * (0.48 + e * 0.14), Math.sin(ea) * 0.055);
    const cPos = cob.attributes.position as THREE.BufferAttribute;
    const cCol = new Float32Array(cPos.count * 3);
    const cCob = new THREE.Color(e === 0 ? '#7ba23d' : '#c4b856');
    for (let v = 0; v < cPos.count; v++) {
      cCol[v * 3] = cCob.r;
      cCol[v * 3 + 1] = cCob.g;
      cCol[v * 3 + 2] = cCob.b;
    }
    cob.setAttribute('color', new THREE.BufferAttribute(cCol, 3));
    stalkParts.push(cob);
  }

  // Sunlit pale-straw flower tassel spikes at top
  for (let t = 0; t < 4; t++) {
    const ta = (t / 4) * Math.PI * 2 + rng();
    const spike = new THREE.ConeGeometry(0.018, 0.24, 4);
    spike.rotateZ(t === 0 ? 0 : 0.38);
    spike.rotateY(ta);
    spike.translate(t === 0 ? 0 : Math.cos(ta) * 0.035, stalkH + 0.09, t === 0 ? 0 : Math.sin(ta) * 0.035);
    const sPos = spike.attributes.position as THREE.BufferAttribute;
    const sCol = new Float32Array(sPos.count * 3);
    const cTas = new THREE.Color('#d2bc6e');
    for (let v = 0; v < sPos.count; v++) {
      sCol[v * 3] = cTas.r;
      sCol[v * 3 + 1] = cTas.g;
      sCol[v * 3 + 2] = cTas.b;
    }
    spike.setAttribute('color', new THREE.BufferAttribute(sCol, 3));
    stalkParts.push(spike);
  }

  // 7 Long arching maize ribbon blades spiraling up the stalk
  for (let l = 0; l < 7; l++) {
    const ly = stalkH * (0.24 + (l / 7) * 0.66);
    const yaw = l * 2.25 + rng() * 0.4;
    const bLen = 0.56 + (1 - Math.abs(l / 6 - 0.5)) * 0.26;
    const g = new THREE.PlaneGeometry(0.14, bLen, 1, 3);
    g.translate(0, bLen * 0.5, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (let v = 0; v < pos.count; v++) {
      const lx = pos.getX(v);
      const fy = pos.getY(v);
      const frac = fy / bLen;
      const archY = ly + Math.sin(frac * Math.PI * 0.6) * 0.26 - frac * frac * 0.18;
      const archZ = frac * bLen * 0.88;
      pos.setXYZ(v, lx * cosY + archZ * sinY, archY, -lx * sinY + archZ * cosY);
      cols[v * 3] = 0.92 + frac * 0.08;
      cols[v * 3 + 1] = 0.96;
      cols[v * 3 + 2] = 0.85;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.computeVertexNormals();
    bladeParts.push(g);
  }

  return {
    stalkGeo: mergePartList(stalkParts),
    bladeGeo: mergePartList(bladeParts),
  };
}

/**
 * Ugandan Cassava Bush (*Muwogo* — woody branching forked stems + radiating palmate leaf sprays)
 */
function buildCassavaParts(seed = 505): { stemGeo: THREE.BufferGeometry; crownGeo: THREE.BufferGeometry } {
  const rng = mulberry32(seed);
  const stems: THREE.BufferGeometry[] = [];
  const crowns: THREE.BufferGeometry[] = [];

  const forkAngles = [0, 2.1, 4.2];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);

  for (let b = 0; b < forkAngles.length; b++) {
    const az = forkAngles[b] + (rng() - 0.5) * 0.4;
    const stemH = 1.05 + rng() * 0.35;
    const reach = 0.22 + rng() * 0.14;
    const topX = Math.cos(az) * reach;
    const topZ = Math.sin(az) * reach;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.03, 0),
      new THREE.Vector3(topX * 0.45, stemH * 0.5, topZ * 0.45),
      new THREE.Vector3(topX, stemH, topZ),
    ]);
    stems.push(new THREE.TubeGeometry(curve, 5, 0.022, 5, false));

    // Umbrella of 5 radiating palmate cassava leaf sprays at each fork tip
    for (let l = 0; l < 5; l++) {
      const laz = (l / 5) * Math.PI * 2 + b * 0.7;
      const spray = new THREE.PlaneGeometry(0.42, 0.42);
      spray.rotateX(-0.95 + (l % 2) * 0.25);
      pos.set(topX + Math.cos(laz) * 0.14, stemH + (l % 2) * 0.08, topZ + Math.sin(laz) * 0.14);
      euler.set(0, laz, 0);
      quat.setFromEuler(euler);
      mat4.compose(pos, quat, scl);
      spray.applyMatrix4(mat4);
      crowns.push(spray);
    }
  }

  return {
    stemGeo: mergePartList(stems),
    crownGeo: mergePartList(crowns),
  };
}

/**
 * Fallen Crooked Branch / Dry Twig Litter Cluster Geometry (ground detail, 1 draw call instanced!)
 */
function buildFallenTwigClusterGeo(): THREE.BufferGeometry {
  const twigs: THREE.BufferGeometry[] = [];
  const curveA = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.012, -0.04),
    new THREE.Vector3(-0.04, 0.024, 0.03),
    new THREE.Vector3(0.22, 0.014, -0.02),
  ]);
  twigs.push(new THREE.TubeGeometry(curveA, 5, 0.013, 4, false));

  const curveB = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.03, 0.018, 0.02),
    new THREE.Vector3(0.08, 0.032, 0.15),
  ]);
  twigs.push(new THREE.TubeGeometry(curveB, 3, 0.008, 4, false));
  return mergePartList(twigs);
}

/**
 * Curved Papyrus Stem + Umbel Head Prototypes
 */
function buildPapyrusClumpGeos(seed = 606): { stemGeo: THREE.BufferGeometry; headGeo: THREE.BufferGeometry } {
  const rng = mulberry32(seed);
  const stems: THREE.BufferGeometry[] = [];
  const heads: THREE.BufferGeometry[] = [];
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng() * 0.45;
    const h = 1.45 + rng() * 0.65;
    const lean = 0.22 + rng() * 0.28;
    const ox = Math.cos(a) * 0.14;
    const oz = Math.sin(a) * 0.14;
    const tx = ox + Math.cos(a) * lean;
    const tz = oz + Math.sin(a) * lean;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(ox, -0.04, oz),
      new THREE.Vector3(ox + Math.cos(a) * lean * 0.4, h * 0.55, oz + Math.sin(a) * lean * 0.4),
      new THREE.Vector3(tx, h, tz),
    ]);
    stems.push(new THREE.TubeGeometry(curve, 5, 0.016, 4, false));

    // Crossed umbel spray planes at top of culm
    for (let c = 0; c < 2; c++) {
      const card = new THREE.PlaneGeometry(0.46, 0.46);
      pos.set(tx, h + 0.04, tz);
      euler.set(0.28, a + c * Math.PI * 0.5, 0);
      quat.setFromEuler(euler);
      mat4.compose(pos, quat, scl);
      card.applyMatrix4(mat4);
      heads.push(card);
    }
  }
  return { stemGeo: mergePartList(stems), headGeo: mergePartList(heads) };
}

// ============================================================================
// 1. OPTIMIZED INSTANCED MATOOKE / BANANA GROVES (5 Draw Calls Total!)
//    Eliminates ~160+ individual Mesh draw calls per clump cluster.
// ============================================================================

export interface BananaClumpSpec {
  x: number;
  z: number;
  seed: number;
  scale?: number;
  rotY?: number;
}

export interface BananaGroveRig {
  group: THREE.Group;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

function buildCurvedBananaBladeProto(length: number, width: number, droop: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 4, 9);
  geo.translate(0, length * 0.5, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const t = vy / length;
    const arcZ = t * t * length * droop;
    const archY = Math.sin(t * Math.PI * 0.72) * length * 0.86;
    const vFold = Math.abs(vx) * 0.16;
    pos.setXYZ(i, vx, archY + vFold, arcZ);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Merges a complete hanging Matooke Banana Bunch + Empumumpu Bell into ONE static geometry
 * so every fruiting clump renders its bunch in an InstancedMesh (1 draw call for all fingers!).
 */
function buildMergedMatookeBunchGeos(): { fruitGeo: THREE.BufferGeometry; bellGeo: THREE.BufferGeometry } {
  const fingerTemplate = new THREE.CylinderGeometry(0.024, 0.018, 0.15, 6);
  const stalkTemplate = new THREE.CylinderGeometry(0.024, 0.016, 0.42, 7);
  stalkTemplate.translate(0, -0.18, 0);

  const greenParts: THREE.BufferGeometry[] = [stalkTemplate];
  const mat4 = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3(1, 1, 1);

  for (let hand = 0; hand < 4; hand++) {
    const ringY = -0.04 - hand * 0.095;
    const handCount = 7 - hand;
    const ringRad = 0.082 - hand * 0.011;
    for (let f = 0; f < handCount; f++) {
      const ang = (f / handCount) * Math.PI * 2 + hand * 0.35;
      const g = fingerTemplate.clone();
      pos.set(Math.cos(ang) * ringRad, ringY, Math.sin(ang) * ringRad);
      euler.set(Math.sin(ang) * 0.55, 0, -Math.cos(ang) * 0.55);
      quat.setFromEuler(euler);
      mat4.compose(pos, quat, scl);
      g.applyMatrix4(mat4);
      greenParts.push(g);
    }
  }
  fingerTemplate.dispose();

  const bellGeo = new THREE.SphereGeometry(0.055, 9, 7);
  bellGeo.scale(0.82, 1.45, 0.82);
  bellGeo.translate(0, -0.45, 0);

  return {
    fruitGeo: mergePartList(greenParts),
    bellGeo,
  };
}

export function buildOptimizedBananaGroves(options: {
  clumps: BananaClumpSpec[];
  heightAt: (x: number, z: number) => number;
  textures: CompoundTextureLibrary;
  isSoftwareGl: boolean;
  shadowsEnabled: boolean;
  namePrefix?: string;
}): BananaGroveRig {
  const group = new THREE.Group();
  group.name = `${options.namePrefix ?? 'MatookeGroves'}`;

  if (options.clumps.length === 0) {
    return { group, setShadowsEnabled: () => {}, dispose: () => {} };
  }

  const sh = !options.isSoftwareGl && options.shadowsEnabled;
  const stemGeo = new THREE.CylinderGeometry(0.095, 0.145, 1.0, 9);
  stemGeo.translate(0, 0.5, 0);

  const sheathGeo = new THREE.CylinderGeometry(0.155, 0.165, 1.0, 8);
  sheathGeo.translate(0, 0.5, 0);

  const bladeGeo = buildCurvedBananaBladeProto(1.68, 0.5, 0.56);
  const { fruitGeo, bellGeo } = buildMergedMatookeBunchGeos();

  const bananaStemMat = new THREE.MeshStandardMaterial({
    color: '#5f6f36',
    roughness: 0.78,
    metalness: 0.02,
  });
  const bananaSheathMat = new THREE.MeshStandardMaterial({
    color: '#6b5336',
    roughness: 0.94,
    metalness: 0.01,
  });
  const matookeFruitMat = new THREE.MeshStandardMaterial({
    color: '#5e8428',
    roughness: 0.62,
    metalness: 0.02,
  });
  const empumumpuMat = new THREE.MeshStandardMaterial({
    color: '#4e1624',
    roughness: 0.56,
    metalness: 0.04,
  });
  const bananaLeafMat = new THREE.MeshStandardMaterial({
    map: options.textures.bananaLeafMap,
    normalMap: options.textures.bananaLeafNormal,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughnessMap: options.textures.bananaLeafRoughness,
    alphaTest: 0.30,
    side: THREE.DoubleSide,
    roughness: 0.64,
    metalness: 0.01,
    envMapIntensity: 0.22,
  });
  bananaLeafMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec2 vLeafUv;\n` +
      shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
        #include <uv_vertex>
        vLeafUv = uv;
        `
      );
    shader.fragmentShader =
      `varying vec2 vLeafUv;\n` +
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
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.11, 0.14, 0.04) * smoothstep(0.18, 0.95, vLeafUv.y);
          `
        );
  };
  bananaLeafMat.customProgramCacheKey = () => 'sonko-instanced-banana-v5';
  applyNaturalWindShader(bananaLeafMat, {
    swayScaleM: 0.088,
    flutterScaleM: 0.026,
    heightMode: 'uv',
    bendExponent: 1.45,
  });

  const stemMatrices: THREE.Matrix4[] = [];
  const stemColors: THREE.Color[] = [];
  const sheathMatrices: THREE.Matrix4[] = [];
  const leafMatrices: THREE.Matrix4[] = [];
  const leafColors: THREE.Color[] = [];
  const bunchMatrices: THREE.Matrix4[] = [];

  const clumpDummy = new THREE.Object3D();
  const stemDummy = new THREE.Object3D();
  const partDummy = new THREE.Object3D();
  const cLeaf = new THREE.Color();
  const cStem = new THREE.Color();

  const pseudostemTemplates = [
    { dx: 0.0, dz: 0.0, h: 2.65, rad: 1.0, leanX: -0.05, leanZ: 0.06, leaves: 7, hasFruit: true },
    { dx: -0.62, dz: 0.35, h: 2.15, rad: 0.82, leanX: -0.1, leanZ: 0.12, leaves: 6, hasFruit: false },
    { dx: 0.55, dz: 0.48, h: 1.85, rad: 0.74, leanX: 0.11, leanZ: 0.09, leaves: 5, hasFruit: false },
    { dx: -0.25, dz: -0.52, h: 1.35, rad: 0.62, leanX: -0.06, leanZ: -0.08, leaves: 4, hasFruit: false },
  ];

  for (const cl of options.clumps) {
    const rng = mulberry32(cl.seed);
    const sc = cl.scale ?? 1.0;
    const gy = options.heightAt(cl.x, cl.z);
    clumpDummy.position.set(cl.x, gy - 0.03, cl.z);
    clumpDummy.rotation.set(0, cl.rotY ?? hash(cl.seed) * Math.PI * 2, 0);
    clumpDummy.scale.setScalar(sc);
    clumpDummy.updateMatrix();

    pseudostemTemplates.forEach((st, idx) => {
      stemDummy.position.set(st.dx, 0, st.dz);
      stemDummy.rotation.set(st.leanZ, idx * 0.9 + cl.seed * 0.13, -st.leanX);
      stemDummy.scale.set(1, 1, 1);
      stemDummy.updateMatrix();
      const stemWorld = new THREE.Matrix4().multiplyMatrices(clumpDummy.matrix, stemDummy.matrix);

      // Trunk matrix
      partDummy.position.set(0, 0, 0);
      partDummy.rotation.set(0, 0, 0);
      partDummy.scale.set(st.rad, st.h, st.rad);
      partDummy.updateMatrix();
      stemMatrices.push(new THREE.Matrix4().multiplyMatrices(stemWorld, partDummy.matrix));
      cStem.set('#ffffff').lerp(new THREE.Color('#ced8ad'), rng() * 0.35);
      stemColors.push(cStem.clone());

      // Dry lower sheath matrix
      partDummy.position.set(0, 0, 0);
      partDummy.rotation.set(0, 0, 0);
      partDummy.scale.set(st.rad, st.h * 0.25, st.rad);
      partDummy.updateMatrix();
      sheathMatrices.push(new THREE.Matrix4().multiplyMatrices(stemWorld, partDummy.matrix));

      // Fruit bunch + bell matrix
      if (st.hasFruit) {
        partDummy.position.set(0.14 * st.rad * 1.45, st.h * 0.82, 0.14 * st.rad * 0.65);
        partDummy.rotation.set(0, 0, -0.22);
        partDummy.scale.setScalar(1.0);
        partDummy.updateMatrix();
        bunchMatrices.push(new THREE.Matrix4().multiplyMatrices(stemWorld, partDummy.matrix));
      }

      // Crown leaves
      for (let l = 0; l < st.leaves; l++) {
        const a = (l / st.leaves) * Math.PI * 2 + rng() * 0.48;
        const bLenScale = 0.86 + rng() * 0.32;
        const bWidScale = 0.88 + rng() * 0.24;
        partDummy.position.set(0, st.h * 0.95, 0);
        partDummy.rotation.set(0, a, 0);
        partDummy.rotateX(0.24 + (l % 2) * 0.22);
        partDummy.scale.set(bWidScale, bLenScale, bLenScale);
        partDummy.updateMatrix();
        leafMatrices.push(new THREE.Matrix4().multiplyMatrices(stemWorld, partDummy.matrix));

        cLeaf.set('#e2f0ba').lerp(new THREE.Color('#b6d66c'), rng() * 0.65);
        leafColors.push(cLeaf.clone());
      }
    });
  }

  const insts: THREE.InstancedMesh[] = [];
  const makeInst = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[],
    cols: THREE.Color[] | null,
    castShadow: boolean,
    receiveShadow: boolean
  ) => {
    if (mats.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    im.name = name;
    mats.forEach((m, i) => {
      im.setMatrixAt(i, m);
      if (cols) im.setColorAt(i, cols[i]);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    if (im.boundingSphere) im.boundingSphere.radius += 0.9;
    im.userData.__noCastShadow = !castShadow;
    im.userData.__noReceiveShadow = !receiveShadow;
    im.castShadow = sh && castShadow;
    im.receiveShadow = sh && receiveShadow;
    group.add(im);
    insts.push(im);
  };

  makeInst(`${group.name}_Trunks`, stemGeo, bananaStemMat, stemMatrices, stemColors, true, true);
  makeInst(`${group.name}_Sheaths`, sheathGeo, bananaSheathMat, sheathMatrices, null, false, true);
  makeInst(`${group.name}_LeafBlades`, bladeGeo, bananaLeafMat, leafMatrices, leafColors, false, false);
  makeInst(`${group.name}_MatookeBunches`, fruitGeo, matookeFruitMat, bunchMatrices, null, false, false);
  makeInst(`${group.name}_EmpumumpuBells`, bellGeo, empumumpuMat, bunchMatrices, null, false, false);
  freezeStaticMatrices(group, true);

  return {
    group,
    setShadowsEnabled: (enabled: boolean) => {
      const active = !options.isSoftwareGl && enabled;
      for (const im of insts) {
        im.castShadow = active && !im.userData.__noCastShadow;
        im.receiveShadow = active && !im.userData.__noReceiveShadow;
      }
    },
    dispose: () => {
      for (const im of insts) im.dispose();
      stemGeo.dispose();
      sheathGeo.dispose();
      bladeGeo.dispose();
      fruitGeo.dispose();
      bellGeo.dispose();
      bananaStemMat.dispose();
      bananaSheathMat.dispose();
      matookeFruitMat.dispose();
      empumumpuMat.dispose();
      bananaLeafMat.dispose();
    },
  };
}

// ============================================================================
// 2. INSTANCED EAST AFRICAN PAWPAW TREES (*CARICA PAPAYA*)
// ============================================================================

export interface PawpawTreeSpec {
  x: number;
  z: number;
  height?: number;
  seed: number;
}

export interface PawpawGroveRig {
  group: THREE.Group;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export function buildInstancedPawpawTrees(options: {
  trees: PawpawTreeSpec[];
  heightAt: (x: number, z: number) => number;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  shadowsEnabled: boolean;
  namePrefix?: string;
}): PawpawGroveRig {
  const group = new THREE.Group();
  group.name = options.namePrefix ?? 'UgandanPawpawTrees';
  if (options.trees.length === 0) {
    return { group, setShadowsEnabled: () => {}, dispose: () => {} };
  }

  const floraTex = getUgandanFloraTextures(options.maxAnisotropy);
  const sh = !options.isSoftwareGl && options.shadowsEnabled;

  // Ringed tapering pawpaw trunk with natural upward swell
  const trunkGeo = new THREE.CylinderGeometry(0.085, 0.155, 1.0, 9);
  trunkGeo.translate(0, 0.5, 0);

  // Palmate leaf spray crown blade (radiates upward and arches outward on long petiole)
  const leafCrownGeo = new THREE.PlaneGeometry(1.05, 1.32, 2, 4);
  leafCrownGeo.translate(0, 0.72, 0);
  const lPos = leafCrownGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < lPos.count; i++) {
    const lx = lPos.getX(i);
    const ly = lPos.getY(i);
    const t = ly / 1.32;
    const archZ = t * t * 0.75 + t * 0.25;
    const archY = Math.sin(t * Math.PI * 0.66) * 0.74 + Math.abs(lx) * 0.08;
    lPos.setXYZ(i, lx, archY, archZ);
  }
  leafCrownGeo.computeVertexNormals();
  const lNrm = leafCrownGeo.attributes.normal as THREE.BufferAttribute;
  const lOut = new THREE.Vector3();
  const lTmp = new THREE.Vector3();
  for (let i = 0; i < lPos.count; i++) {
    lOut.set(lPos.getX(i) * 0.9, 0.85 + lPos.getY(i) * 0.8, lPos.getZ(i) * 0.9).normalize();
    lTmp.fromBufferAttribute(lNrm, i).lerp(lOut, 0.55).normalize();
    lNrm.setXYZ(i, lTmp.x, lTmp.y, lTmp.z);
  }

  // Ovoid papaya fruit geometry
  const fruitGeo = new THREE.SphereGeometry(0.11, 9, 7);
  fruitGeo.scale(0.84, 1.32, 0.84);

  const trunkMat = new THREE.MeshStandardMaterial({
    map: floraTex.pawpawBarkMap,
    roughness: 0.9,
    metalness: 0.01,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    map: floraTex.pawpawLeafMap,
    alphaTest: 0.30,
    side: THREE.DoubleSide,
    roughness: 0.68,
    metalness: 0.01,
    envMapIntensity: 0.18,
  });
  leafMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying float vPawpawH;\n` +
      shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\nvPawpawH = uv.y;`);
    shader.fragmentShader =
      `varying float vPawpawH;\n` +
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
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.11, 0.14, 0.04) * smoothstep(0.2, 0.95, vPawpawH);
          `
        );
  };
  leafMat.customProgramCacheKey = () => 'sonko-pawpaw-foliage-v2';
  applyNaturalWindShader(leafMat, {
    swayScaleM: 0.068,
    flutterScaleM: 0.025,
    heightMode: 'uv',
    bendExponent: 1.4,
  });

  const fruitMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.52,
    metalness: 0.02,
  });

  const trunkMatrices: THREE.Matrix4[] = [];
  const leafMatrices: THREE.Matrix4[] = [];
  const leafColors: THREE.Color[] = [];
  const fruitMatrices: THREE.Matrix4[] = [];
  const fruitColors: THREE.Color[] = [];

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  for (const t of options.trees) {
    const rng = mulberry32(t.seed);
    const h = t.height ?? 3.1 + rng() * 0.85;
    const gy = options.heightAt(t.x, t.z) - 0.04;
    const leanX = (rng() - 0.5) * 0.06;
    const leanZ = (rng() - 0.5) * 0.06;

    dummy.position.set(t.x, gy, t.z);
    dummy.rotation.set(leanX, rng() * Math.PI * 2, leanZ);
    dummy.scale.set(h / 3.4, h, h / 3.4);
    dummy.updateMatrix();
    trunkMatrices.push(dummy.matrix.clone());

    const crownY = gy + h * 0.94;
    const leafCount = 13;
    for (let l = 0; l < leafCount; l++) {
      const tier = l < 6 ? 0 : 1;
      const az = (l / leafCount) * Math.PI * 2 + rng() * 0.35;
      dummy.position.set(t.x, crownY + (tier === 1 ? 0.14 : -0.04), t.z);
      dummy.rotation.set(0, az, 0);
      dummy.rotateX(tier === 1 ? -0.18 + rng() * 0.16 : 0.24 + rng() * 0.22);
      const sc = (0.85 + rng() * 0.32) * (h / 3.4);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      leafMatrices.push(dummy.matrix.clone());
      cTmp.set(tier === 1 ? '#cfe09c' : '#b5cc72').lerp(new THREE.Color('#c4d88c'), rng() * 0.5);
      leafColors.push(cTmp.clone());
    }

    // Ring of clustered green & golden-ripening papayas nested right below leaf crown
    const fruitCount = 6;
    for (let f = 0; f < fruitCount; f++) {
      const fa = (f / fruitCount) * Math.PI * 2 + rng() * 0.4;
      const fy = crownY - 0.22 - (f % 2) * 0.17;
      dummy.position.set(t.x + Math.cos(fa) * 0.21, fy, t.z + Math.sin(fa) * 0.21);
      dummy.rotation.set(Math.sin(fa) * 0.25, fa, -Math.cos(fa) * 0.25);
      const fs = 0.85 + rng() * 0.38;
      dummy.scale.setScalar(fs);
      dummy.updateMatrix();
      fruitMatrices.push(dummy.matrix.clone());
      cTmp.set(f % 3 === 0 ? '#d89a2c' : '#6c9c2c').lerp(new THREE.Color('#a4b634'), rng() * 0.45);
      fruitColors.push(cTmp.clone());
    }
  }

  const insts: THREE.InstancedMesh[] = [];
  const makeInst = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[],
    cols: THREE.Color[] | null,
    castShadow: boolean
  ) => {
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    im.name = name;
    mats.forEach((m, i) => {
      im.setMatrixAt(i, m);
      if (cols) im.setColorAt(i, cols[i]);
    });
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    if (im.boundingSphere) im.boundingSphere.radius += 0.9;
    im.userData.__noCastShadow = !castShadow;
    im.castShadow = sh && castShadow;
    im.receiveShadow = sh;
    group.add(im);
    insts.push(im);
  };

  makeInst(`${group.name}_Trunks`, trunkGeo, trunkMat, trunkMatrices, null, true);
  makeInst(`${group.name}_PalmateCrowns`, leafCrownGeo, leafMat, leafMatrices, leafColors, false);
  makeInst(`${group.name}_Papayas`, fruitGeo, fruitMat, fruitMatrices, fruitColors, false);
  freezeStaticMatrices(group, true);

  return {
    group,
    setShadowsEnabled: (enabled: boolean) => {
      const active = !options.isSoftwareGl && enabled;
      for (const im of insts) {
        im.castShadow = active && !im.userData.__noCastShadow;
        im.receiveShadow = active;
      }
    },
    dispose: () => {
      for (const im of insts) im.dispose();
      trunkGeo.dispose();
      leafCrownGeo.dispose();
      fruitGeo.dispose();
      trunkMat.dispose();
      leafMat.dispose();
      fruitMat.dispose();
    },
  };
}

// ============================================================================
// 3. UNIFIED MULTI-SPECIES UGANDAN ECOSYSTEM LAYER BUILDER
//    (Bougainvillea, Hibiscus, Lantana, Wild Bushes, Ferns, Broadleaf Plants,
//     Aloe, Cassava, Maize, Papyrus, Fallen Leaves, Twigs & Mossy Rocks)
// ============================================================================

export type FloraSpeciesId =
  | 'bougainvillea'
  | 'hibiscus'
  | 'lantana'
  | 'wildBush'
  | 'fern'
  | 'broadleaf'
  | 'aloe'
  | 'cassava'
  | 'maize'
  | 'papyrus'
  | 'fallenLeaves'
  | 'fallenTwig'
  | 'rock';

export interface FloraPlacement {
  species: FloraSpeciesId;
  x: number;
  z: number;
  scale?: number;
  rotY?: number;
  tintHex?: string;
  alignSlope?: boolean;
  sink?: number;
}

export interface UgandanEcosystemRig {
  group: THREE.Group;
  totalInstances: number;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export function buildUgandanEcosystemLayer(options: {
  name: string;
  placements: FloraPlacement[];
  heightAt: (x: number, z: number) => number;
  normalAt?: (x: number, z: number, out: THREE.Vector3) => THREE.Vector3;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  shadowsEnabled: boolean;
  textures: CompoundTextureLibrary;
  chunkByQuadrant?: boolean;
  castShadowsOnShrubs?: boolean;
}): UgandanEcosystemRig {
  const group = new THREE.Group();
  group.name = options.name;

  if (options.placements.length === 0) {
    return { group, totalInstances: 0, setShadowsEnabled: () => {}, dispose: () => {} };
  }

  const floraTex = getUgandanFloraTextures(options.maxAnisotropy);
  const sh = !options.isSoftwareGl && options.shadowsEnabled;
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const insts: THREE.InstancedMesh[] = [];

  const regGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Helper to attach wind + crisp alpha + DoubleSide backface normal stabilization
  const makeSpriteMat = (
    map: THREE.Texture,
    normalMap: THREE.DataTexture | null,
    windSway: number,
    windFlutter: number,
    roughness = 0.72,
    heightRef = 0.85,
    emissiveLift = 0.05
  ) => {
    const m = new THREE.MeshStandardMaterial({
      map,
      ...(normalMap
        ? {
            normalMap,
            normalScale: new THREE.Vector2(0.55, 0.55),
          }
        : {}),
      alphaTest: 0.30,
      side: THREE.DoubleSide,
      roughness: Math.max(0.68, roughness),
      metalness: 0.01,
      envMapIntensity: 0.18,
      vertexColors: false,
    });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader =
        `varying float vFloraH;\n` +
        shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\nvFloraH = uv.y;`);
      let frag =
        `varying float vFloraH;\n` +
        shader.fragmentShader.replace(
          '#include <normal_fragment_maps>',
          `
          #include <normal_fragment_maps>
          #ifdef DOUBLE_SIDED
            normal *= faceDirection;
          #endif
          `
        );
      if (emissiveLift > 0) {
        frag = frag.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.05, 1.15, 0.55) * ${emissiveLift.toFixed(3)} * smoothstep(0.22, 0.95, vFloraH);`
        );
      }
      shader.fragmentShader = frag;
    };
    m.customProgramCacheKey = () => `ug-flora-lit-v2-${normalMap ? 'nm' : 'flat'}-${emissiveLift.toFixed(3)}`;
    if (windSway > 0) {
      applyNaturalWindShader(m, {
        swayScaleM: windSway,
        flutterScaleM: windFlutter,
        heightMode: 'uv',
        refHeightM: heightRef,
        bendExponent: 1.5,
      });
    }
    return regMat(m);
  };

  // Lazy per-species geometry + material pairs created ONLY if placed in this world
  const usedSpecies = new Set(options.placements.map((p) => p.species));

  const specConfig: Partial<
    Record<
      FloraSpeciesId,
      Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; tinted: boolean }>
    >
  > = {};

  if (usedSpecies.has('bougainvillea')) {
    const geo = regGeo(buildLayeredBushClusterGeo(13, 0.62, 1.05, 701));
    const mat = makeSpriteMat(floraTex.bougainvilleaMap, floraTex.bougainvilleaNormal, 0.055, 0.022, 0.56, 1.05, 0.08);
    mat.vertexColors = true;
    specConfig.bougainvillea = [{ geo, mat, castShadow: Boolean(options.castShadowsOnShrubs), receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('hibiscus')) {
    const geo = regGeo(buildLayeredBushClusterGeo(13, 0.58, 0.98, 719));
    const mat = makeSpriteMat(floraTex.hibiscusMap, floraTex.hibiscusNormal, 0.052, 0.02, 0.48, 0.98, 0.07);
    mat.vertexColors = true;
    specConfig.hibiscus = [{ geo, mat, castShadow: Boolean(options.castShadowsOnShrubs), receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('lantana')) {
    const geo = regGeo(buildLayeredBushClusterGeo(12, 0.54, 0.72, 733));
    const mat = makeSpriteMat(floraTex.lantanaMap, floraTex.lantanaNormal, 0.048, 0.018, 0.58, 0.72, 0.07);
    mat.vertexColors = true;
    specConfig.lantana = [{ geo, mat, castShadow: Boolean(options.castShadowsOnShrubs), receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('wildBush')) {
    const geo = regGeo(buildLayeredBushClusterGeo(14, 0.66, 0.95, 751));
    const mat = makeSpriteMat(floraTex.wildBushMap, null, 0.055, 0.02, 0.64, 0.95, 0.065);
    mat.vertexColors = true;
    specConfig.wildBush = [{ geo, mat, castShadow: false, receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('fern')) {
    const geo = regGeo(buildFernRosetteGeo(10, 0.52, 0.6, 769));
    const mat = makeSpriteMat(floraTex.fernFrondMap, null, 0.045, 0.018, 0.62, 0.55, 0.065);
    mat.vertexColors = true;
    specConfig.fern = [{ geo, mat, castShadow: false, receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('broadleaf')) {
    const geo = regGeo(buildFernRosetteGeo(8, 0.65, 0.55, 787));
    const mat = makeSpriteMat(floraTex.broadleafPlantMap, null, 0.05, 0.016, 0.46, 0.65, 0.08);
    mat.vertexColors = true;
    specConfig.broadleaf = [{ geo, mat, castShadow: false, receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('aloe')) {
    const geo = regGeo(buildAloeRosetteGeo(809));
    const aloeMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.03,
      side: THREE.DoubleSide,
    });
    aloeMat.onBeforeCompile = (shader) => {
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
    aloeMat.customProgramCacheKey = () => 'sonko-aloe-doublesided-v1';
    const mat = regMat(aloeMat);
    specConfig.aloe = [{ geo, mat, castShadow: false, receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('cassava')) {
    const { stemGeo, crownGeo } = buildCassavaParts(823);
    regGeo(stemGeo);
    regGeo(crownGeo);
    const stemMat = regMat(new THREE.MeshStandardMaterial({ color: '#7a6450', roughness: 0.88 }));
    const crownMat = makeSpriteMat(floraTex.cassavaLeafMap, null, 0.06, 0.024, 0.52, 1.25, 0.07);
    specConfig.cassava = [
      { geo: stemGeo, mat: stemMat, castShadow: false, receiveShadow: true, tinted: false },
      { geo: crownGeo, mat: crownMat, castShadow: false, receiveShadow: false, tinted: true },
    ];
  }
  if (usedSpecies.has('maize')) {
    const { stalkGeo, bladeGeo } = buildMaizeStalkParts(839);
    regGeo(stalkGeo);
    regGeo(bladeGeo);
    const stalkMat = regMat(
      new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.72 })
    );
    applyNaturalWindShader(stalkMat, {
      swayScaleM: 0.075,
      flutterScaleM: 0.01,
      heightMode: 'worldMeters',
      heightBaseM: 0.05,
      refHeightM: 2.0,
      useModelRoot: false,
      bendExponent: 1.5,
    });
    const bladeMat = makeSpriteMat(floraTex.maizeLeafMap, null, 0.078, 0.028, 0.58, 1.9, 0.06);
    bladeMat.vertexColors = true;
    specConfig.maize = [
      { geo: stalkGeo, mat: stalkMat, castShadow: false, receiveShadow: true, tinted: false },
      { geo: bladeGeo, mat: bladeMat, castShadow: false, receiveShadow: false, tinted: true },
    ];
  }
  if (usedSpecies.has('papyrus')) {
    const { stemGeo, headGeo } = buildPapyrusClumpGeos(857);
    regGeo(stemGeo);
    regGeo(headGeo);
    const stemMat = regMat(new THREE.MeshStandardMaterial({ color: '#53732c', roughness: 0.74 }));
    applyNaturalWindShader(stemMat, {
      swayScaleM: 0.09,
      flutterScaleM: 0.01,
      heightMode: 'worldMeters',
      heightBaseM: 0.05,
      refHeightM: 1.9,
      useModelRoot: false,
      bendExponent: 1.5,
    });
    const headMat = makeSpriteMat(floraTex.papyrusHeadMap, null, 0.092, 0.032, 0.62, 1.9, 0.08);
    specConfig.papyrus = [
      { geo: stemGeo, mat: stemMat, castShadow: false, receiveShadow: false, tinted: true },
      { geo: headGeo, mat: headMat, castShadow: false, receiveShadow: false, tinted: true },
    ];
  }
  if (usedSpecies.has('fallenLeaves')) {
    const geo = regGeo(new THREE.PlaneGeometry(0.95, 0.95));
    geo.rotateX(-Math.PI * 0.5);
    const mat = regMat(
      new THREE.MeshStandardMaterial({
        map: floraTex.leafLitterMap,
        alphaTest: 0.28,
        roughness: 0.9,
        metalness: 0.01,
        depthWrite: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    specConfig.fallenLeaves = [{ geo, mat, castShadow: false, receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('fallenTwig')) {
    const geo = regGeo(buildFallenTwigClusterGeo());
    const mat = regMat(
      new THREE.MeshStandardMaterial({
        map: options.textures.barkAlbedo,
        normalMap: options.textures.barkNormal,
        color: '#6e523a',
        roughness: 0.92,
      })
    );
    specConfig.fallenTwig = [{ geo, mat, castShadow: false, receiveShadow: true, tinted: true }];
  }
  if (usedSpecies.has('rock')) {
    const geo = buildStratifiedRockGeometry({
      radius: 0.44,
      detail: 2,
      seed: 191,
      baseHex: '#664c3d',
      warmHex: '#8d715e',
      mossHex: '#4c652c',
      squashY: 0.65,
      mossAmount: 0.52,
    });
    regGeo(geo);
    const mat = regMat(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        vertexColors: true,
        normalMap: options.textures.murramNormal,
        normalScale: new THREE.Vector2(1.1, 1.1),
        roughness: 0.9,
        metalness: 0.03,
      })
    );
    specConfig.rock = [{ geo, mat, castShadow: false, receiveShadow: true, tinted: true }];
  }

  // Group placements by (species, optional quadrant sector) for clean frustum culling & batching
  const defaultTint = (sp: FloraSpeciesId, idx: number): string => {
    const r = hash(idx * 31.7 + sp.length);
    switch (sp) {
      case 'bougainvillea':
        return r < 0.45 ? '#e8b6dc' : r < 0.8 ? '#f4c8d8' : '#d2a2f0';
      case 'hibiscus':
        return r < 0.6 ? '#f4e6e2' : '#fce4b8';
      case 'lantana':
        return r < 0.5 ? '#f6efe0' : '#ebd4b0';
      case 'wildBush':
        return r < 0.35 ? '#c6d692' : r < 0.7 ? '#b0ca7c' : '#96b664';
      case 'fern':
        return r < 0.5 ? '#d8e8a8' : '#b4cf7e';
      case 'broadleaf':
        return r < 0.5 ? '#e0eec0' : '#c0d68e';
      case 'aloe':
        return r < 0.5 ? '#eef4e0' : '#ceddb8';
      case 'fallenLeaves':
        return r < 0.4 ? '#b8946e' : r < 0.75 ? '#d2ab7e' : '#9a7a54';
      case 'fallenTwig':
        return r < 0.5 ? '#9c8266' : '#7a624a';
      default:
        return '#ffffff';
    }
  };

  const bySpecies = new Map<FloraSpeciesId, FloraPlacement[]>();
  for (const p of options.placements) {
    const arr = bySpecies.get(p.species) ?? [];
    arr.push(p);
    bySpecies.set(p.species, arr);
  }

  const buckets = new Map<string, { sp: FloraSpeciesId; items: FloraPlacement[] }>();
  for (const [sp, spItems] of bySpecies.entries()) {
    const mode: 'quadrant' | 'hemisphere' | 'all' = !options.chunkByQuadrant
      ? 'all'
      : spItems.length >= 24
        ? 'quadrant'
        : spItems.length >= 12
          ? 'hemisphere'
          : 'all';
    for (const p of spItems) {
      const sector =
        mode === 'quadrant'
          ? p.z <= 0
            ? p.x >= 0
              ? 'NE'
              : 'NW'
            : p.x >= 0
              ? 'SE'
              : 'SW'
          : mode === 'hemisphere'
            ? p.z <= 0
              ? 'N'
              : 'S'
            : 'ALL';
      const key = `${sp}_${sector}`;
      let b = buckets.get(key);
      if (!b) {
        b = { sp, items: [] };
        buckets.set(key, b);
      }
      b.items.push(p);
    }
  }

  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const nrm = new THREE.Vector3();
  const cTmp = new THREE.Color();
  let totalInstances = 0;

  for (const [key, { sp, items }] of buckets.entries()) {
    const parts = specConfig[sp];
    if (!parts) continue;
    totalInstances += items.length;

    for (let pIdx = 0; pIdx < parts.length; pIdx++) {
      const part = parts[pIdx];
      const im = new THREE.InstancedMesh(part.geo, part.mat, items.length);
      im.name = `${options.name}_${key}_P${pIdx}`;
      im.userData.__noCastShadow = !part.castShadow;
      im.userData.__noReceiveShadow = !part.receiveShadow;
      im.castShadow = sh && part.castShadow;
      im.receiveShadow = sh && part.receiveShadow;
      im.matrixAutoUpdate = false;
      im.updateMatrix();

      items.forEach((it, i) => {
        const sc = it.scale ?? 1.0;
        const defaultSink =
          sp === 'fallenLeaves' ? -0.012 : sp === 'rock' ? 0.17 * sc : 0.025;
        const gy = options.heightAt(it.x, it.z) - (it.sink ?? defaultSink);
        dummy.position.set(it.x, gy, it.z);
        if (it.alignSlope && options.normalAt) {
          options.normalAt(it.x, it.z, nrm);
          dummy.quaternion.setFromUnitVectors(up, nrm);
          dummy.rotateY(it.rotY ?? hash(i * 19 + sp.length) * Math.PI * 2);
        } else {
          dummy.rotation.set(0, it.rotY ?? hash(i * 19 + sp.length) * Math.PI * 2, 0);
        }
        dummy.scale.set(sc, sc * (0.92 + hash(i * 13) * 0.16), sc);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        if (part.tinted) {
          cTmp.set(it.tintHex ?? defaultTint(sp, i));
          im.setColorAt(i, cTmp);
        }
      });

      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      if (im.boundingSphere) im.boundingSphere.radius += 0.75;
      group.add(im);
      insts.push(im);
    }
  }
  freezeStaticMatrices(group, true);

  return {
    group,
    totalInstances,
    setShadowsEnabled: (enabled: boolean) => {
      const active = !options.isSoftwareGl && enabled;
      for (const im of insts) {
        im.castShadow = active && !im.userData.__noCastShadow;
        im.receiveShadow = active && !im.userData.__noReceiveShadow;
      }
    },
    dispose: () => {
      for (const im of insts) im.dispose();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

import * as THREE from 'three';
import { CHARACTER_SLOTS, ChildStyle } from './characters';
import {
  applyGLBCharacterAppearance,
  applyPixarSkinSSSShader,
  OutfitStylePreset,
  ShoeStylePreset,
  SKIN_TONE_OPTIONS,
  SkinTonePreset,
} from './glbAppearance';
import { markAsSharedResource } from './modelLoader';
import { CompoundTextureLibrary } from './pbrTextures';
import {
  buildProceduralHeadGeometry,
  FacialDNA,
  FacialIdentityDNA,
  HEAD_EXPRESSION_MORPH_NAMES,
  resolveFacialDNA,
} from './head';
import { createHeadSkinTextures } from './head/headSkinTexture';
import {
  buildLandmarkEyesAndBrows,
  buildLandmarkHairstyle,
  buildLandmarkMouthAssembly,
} from './head/headFeaturesBuilder';
import {
  buildUnifiedHoodieAndPantsGeometry,
  buildUnifiedKitengeDressGeometry,
  buildUnifiedShirtAndTrousersGeometry,
  buildUnifiedWholeBodyGeometry,
  normalizeSkinWeights,
  RIG_BONE_IDX,
  SkinWeightPair,
} from './subdivisionBody';

export { applyPixarSkinSSSShader };

export type StudioCharacterArchetype = ChildStyle | 'reference';
export type CharacterHairStyle = 'fade' | 'braids' | 'puffs' | 'afro';
export type CharacterPatternStyle =
  | 'hoodie_mottled'
  | 'kitenge_cobalt'
  | 'kitenge_orange'
  | 'kitenge_gold'
  | 'kitenge_lime'
  | 'stripes'
  | 'kitenge'
  | 'polka'
  | 'jersey';
export type CharacterFootwearStyle = 'sandal' | 'sneaker' | 'barefoot';

export interface CharacterVisualSpec {
  skinHex: string;
  lipHex: string;
  shirtHex: string;
  bottomHex: string;
  trimHex: string;
  secondaryPrintHex: string;
  shoeHex: string;
  hairStyle: CharacterHairStyle;
  hairHex: string;
  irisHex: string;
  skirt: boolean;
  hoodie?: boolean;
  freckles?: boolean;
  fullLengthTrousers: boolean;
  barefoot: boolean;
  footwear: CharacterFootwearStyle;
  pattern: CharacterPatternStyle;
  buildScale: number;
}

export interface CharacterGeneratorOptions {
  slot?: StudioCharacterArchetype;
  height?: number;
  skinTone?: SkinTonePreset | string;
  outfitStyle?: OutfitStylePreset;
  shoeStyle?: ShoeStylePreset;
  hairStyle?: CharacterHairStyle;
  primaryColor?: string;
  accentColor?: string;
  irisColor?: string;
  freckles?: boolean;
  hoodie?: boolean;
  skirt?: boolean;
  fullLengthTrousers?: boolean;
  barefoot?: boolean;
  footwear?: CharacterFootwearStyle;
  facialIdentity?: Partial<FacialIdentityDNA> | string | number;
  facialDna?: Partial<FacialDNA> | string | number;
  wireframe?: boolean;
  isSoftwareGl?: boolean;
  compactMobile?: boolean;
  textures?: CompoundTextureLibrary;
}

// Styled after the Sonko portrait reference + Kampala Compound cast
const CHARACTER_SPECS: Record<StudioCharacterArchetype, CharacterVisualSpec> = {
  reference: {
    skinHex: '#5C3320', // Rich deep golden-chestnut cocoa skin tone
    lipHex: '#66342A', // Warm natural rose-cocoa lips
    shirtHex: '#6B240D', // Rich deep burnt-terracotta hoodie
    bottomHex: '#232832', // Charcoal courtyard joggers
    trimHex: '#A64119', // Warm terracotta drawstrings & neckline accent
    secondaryPrintHex: '#461506', // Inner layered deep terracotta collar
    shoeHex: '#2A211D', // Warm canvas trainers
    hairStyle: 'afro',
    hairHex: '#100B09',
    irisHex: '#2A1810', // Deep natural warm espresso-brown iris
    skirt: false,
    hoodie: true,
    freckles: true,
    fullLengthTrousers: true,
    barefoot: false,
    footwear: 'sneaker',
    pattern: 'hoodie_mottled',
    buildScale: 0.96,
  },
  kato: {
    skinHex: '#683926',
    lipHex: '#5e3226',
    shirtHex: '#D66122', // Burnt orange Kitenge collared button shirt
    bottomHex: '#2A3342', // Full-length slate-indigo play trousers (as in artwork)
    trimHex: '#FBBF24', // Marigold gold Kitenge diamond & collar trim
    secondaryPrintHex: '#0F766E', // Deep teal Kitenge print
    shoeHex: '#59331F', // Brown leather courtyard sandals
    hairStyle: 'fade',
    hairHex: '#15100E',
    irisHex: '#351b0c',
    skirt: false,
    freckles: false,
    fullLengthTrousers: true,
    barefoot: false,
    footwear: 'sandal',
    pattern: 'kitenge_orange',
    buildScale: 1.0,
  },
  namukasa: {
    skinHex: '#623421',
    lipHex: '#5a2d24',
    shirtHex: '#1756CC', // Vibrant cobalt blue one-piece Kitenge dress
    bottomHex: '#1756CC',
    trimHex: '#FACC15', // Sunburst gold collar, sash & medallion trim
    secondaryPrintHex: '#DC2626', // Crimson & white sunburst medallions
    shoeHex: '#1E3A8A', // Striped cobalt/red/gold sandals
    hairStyle: 'braids',
    hairHex: '#130F0D',
    irisHex: '#30180b',
    skirt: true,
    freckles: false,
    fullLengthTrousers: false,
    barefoot: false,
    footwear: 'sandal',
    pattern: 'kitenge_cobalt',
    buildScale: 0.97,
  },
  auma: {
    skinHex: '#4C2518',
    lipHex: '#49241b',
    shirtHex: '#EAB308', // Saffron-gold Kitenge dress with coral-crimson bodice & waistband
    bottomHex: '#EAB308',
    trimHex: '#DC2626', // Crimson bodice & puff hair ties
    secondaryPrintHex: '#B91C1C', // Rich red & espresso sunbursts
    shoeHex: '#E11D48', // Coral-red courtyard sandals
    hairStyle: 'puffs',
    hairHex: '#14100E',
    irisHex: '#2b1509',
    skirt: true,
    freckles: false,
    fullLengthTrousers: false,
    barefoot: false,
    footwear: 'sandal',
    pattern: 'kitenge_gold',
    buildScale: 0.95,
  },
  ssemakula: {
    skinHex: '#422015',
    lipHex: '#422018',
    shirtHex: '#65A30D', // Fresh olive-lime Kitenge tunic
    bottomHex: '#1F2937', // Charcoal courtyard shorts
    trimHex: '#FDE047', // Gold & cream Kitenge highlights
    secondaryPrintHex: '#14532D', // Forest green wax print rings
    shoeHex: '#2A211D', // Warm canvas trainers
    hairStyle: 'afro',
    hairHex: '#120E0C',
    irisHex: '#261308',
    skirt: false,
    freckles: false,
    fullLengthTrousers: false,
    barefoot: false,
    footwear: 'sneaker',
    pattern: 'kitenge_lime',
    buildScale: 1.02,
  },
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-9) return x >= edge1 ? 1 : 0;
  const t = THREE.MathUtils.clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const bodySkinTexCache = new Map<string, THREE.CanvasTexture>();
const irisScleraTexCache = new Map<string, { albedo: THREE.CanvasTexture; normalMap: THREE.DataTexture }>();
const outfitFabricTexCache = new Map<string, THREE.CanvasTexture>();

function applySafeSkinnedCulling(mesh: THREE.SkinnedMesh, H: number): void {
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.56 * H, 0), 0.95 * H);
  mesh.frustumCulled = true;
}

/**
 * Clean 512x512 body skin texture aligned smoothly with HeadSkin across the ny=0.834 neck collar.
 * Facial anatomy (lips, nostrils, cheeks, freckles, brows) is handled by dedicated HeadSkin UV texture.
 */
function createUnifiedWholeBodySkinTexture(
  spec: CharacterVisualSpec,
  anisotropy: number,
  compactMobile = false
): THREE.CanvasTexture {
  const size = compactMobile ? 256 : 512;
  const key = `${spec.skinHex}|${anisotropy}|${size}`;
  const cached = bodySkinTexCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(spec.skinHex);
  const baseSrgb = { r: 0, g: 0, b: 0 };
  base.getRGB(baseSrgb, THREE.SRGBColorSpace);
  const br = baseSrgb.r * 255;
  const bg = baseSrgb.g * 255;
  const bb = baseSrgb.b * 255;

  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  for (let y = 0; y < size; y++) {
    const v = 1 - y / size;
    const palmLight = v < 0.048 ? smoothstep(0.048, 0.004, v) * 18 : 0;
    const kneeElbow = v > 0.08 && v < 0.34 ? Math.sin(v * 32) * -3.0 : 0;
    // Fade micro-variation softly near upper neck collar (v > 0.42) so seam matches HeadSkin v < 0.07
    const neckCollarFade = 1 - smoothstep(0.42, 0.56, v);
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const macro =
        (Math.sin(x * 0.044 + y * 0.038) * 1.6 + Math.cos(x * 0.11 - y * 0.096) * 1.1) *
        (0.35 + 0.65 * neckCollarFade);
      const micro = (hash2(x, y) - 0.5) * 2.1;
      const n = macro + micro + palmLight + kneeElbow;
      const idx = (rowOff + x) * 4;
      data[idx] = THREE.MathUtils.clamp(Math.round(br + n * 1.12), 10, 248);
      data[idx + 1] = THREE.MathUtils.clamp(Math.round(bg + n * 0.88), 8, 242);
      data[idx + 2] = THREE.MathUtils.clamp(Math.round(bb + n * 0.66), 6, 236);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  markAsSharedResource(tex);
  if (bodySkinTexCache.size > 24) bodySkinTexCache.clear();
  bodySkinTexCache.set(key, tex);
  return tex;
}

/**
 * Generates anatomical Sclera + Iris Albedo AND matching Iris Stroma Normal Map.
 */
function createRealIrisAndScleraMaps(
  irisHex: string,
  anisotropy: number,
  compactMobile = false
): { albedo: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
  const size = compactMobile ? 256 : 512;
  const key = `${irisHex}|${anisotropy}|${size}`;
  const cached = irisScleraTexCache.get(key);
  if (cached) return cached;

  const scaleF = size / 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size * 0.5;

  // 1. Natural warm-ivory sclera (gentle vascular shading toward corners)
  const sclGrad = ctx.createRadialGradient(c, c, size * 0.16, c, c, size * 0.5);
  sclGrad.addColorStop(0, '#f7f2ec');
  sclGrad.addColorStop(0.55, '#efe6dc');
  sclGrad.addColorStop(0.86, '#dfcec2');
  sclGrad.addColorStop(1, '#cab4a8');
  ctx.fillStyle = sclGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    for (let v = 0; v < 6; v++) {
      const baseAng = (side === 1 ? 0 : Math.PI) + (hash2(v, side + 5) - 0.5) * 0.75;
      const startR = size * 0.47;
      const endR = size * (0.31 + hash2(v * 3, 17) * 0.07);
      ctx.strokeStyle = `rgba(176, 78, 72, ${(0.05 + hash2(v, 31) * 0.05).toFixed(3)})`;
      ctx.lineWidth = 0.7 + hash2(v, 47) * 0.5;
      ctx.beginPath();
      const x0 = c + Math.cos(baseAng) * startR;
      const y0 = c + Math.sin(baseAng) * startR;
      const midAng = baseAng + (hash2(v, 71) - 0.5) * 0.15;
      const x1 = c + Math.cos(midAng) * ((startR + endR) * 0.5);
      const y1 = c + Math.sin(midAng) * ((startR + endR) * 0.5);
      const x2 = c + Math.cos(baseAng + (hash2(v, 83) - 0.5) * 0.2) * endR;
      const y2 = c + Math.sin(baseAng + (hash2(v, 83) - 0.5) * 0.2) * endR;
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x1, y1, x2, y2);
      ctx.stroke();
    }
  }

  // Natural upper eyelid occlusion shadow across top sclera
  const lidAO = ctx.createLinearGradient(0, c - size * 0.34, 0, c - size * 0.02);
  lidAO.addColorStop(0, 'rgba(32, 16, 12, 0.22)');
  lidAO.addColorStop(1, 'rgba(32, 16, 12, 0.0)');
  ctx.fillStyle = lidAO;
  ctx.fillRect(0, 0, size, c);

  // 2. Multi-layered Iris Stroma + Limbal Ring + Collarette + Pupil
  const irisCol = new THREE.Color(irisHex);
  const isCoolIris = irisCol.b > irisCol.r * 1.08;
  const irisR = 132 * scaleF;
  const pupilR = 48 * scaleF;
  const irisGrad = ctx.createRadialGradient(c, c, pupilR * 0.75, c, c, irisR);
  irisGrad.addColorStop(0, '#050404');
  irisGrad.addColorStop(0.39, isCoolIris ? '#0E1620' : '#120704');
  irisGrad.addColorStop(0.47, irisHex);
  irisGrad.addColorStop(0.67, isCoolIris ? '#506E88' : '#783f18');
  irisGrad.addColorStop(0.84, irisHex);
  irisGrad.addColorStop(0.93, isCoolIris ? '#0E1721' : '#160904');
  irisGrad.addColorStop(0.985, isCoolIris ? '#090F15' : '#100703');
  irisGrad.addColorStop(1, 'rgba(18, 12, 10, 0)');
  ctx.fillStyle = irisGrad;
  ctx.beginPath();
  ctx.arc(c, c, irisR, 0, Math.PI * 2);
  ctx.fill();

  const heightField = new Float32Array(size * size);
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2 + (hash2(i, 11) - 0.5) * 0.04;
    const warm = isCoolIris
      ? i % 3 === 0
        ? 'rgba(154, 188, 216, 0.34)'
        : i % 2 === 0
          ? 'rgba(102, 134, 162, 0.28)'
          : 'rgba(16, 24, 34, 0.36)'
      : i % 3 === 0
        ? 'rgba(218, 138, 66, 0.34)'
        : i % 2 === 0
          ? 'rgba(168, 92, 36, 0.28)'
          : 'rgba(28, 12, 6, 0.34)';
    ctx.strokeStyle = warm;
    ctx.lineWidth = (1.3 + hash2(i, 23) * 1.3) * scaleF;
    const r0 = pupilR + (4 + hash2(i, 37) * 6) * scaleF;
    const r1 = irisR - (8 + hash2(i, 43) * 8) * scaleF;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.quadraticCurveTo(
      c + Math.cos(a + 0.03) * ((r0 + r1) * 0.52),
      c + Math.sin(a + 0.03) * ((r0 + r1) * 0.52),
      c + Math.cos(a) * r1,
      c + Math.sin(a) * r1
    );
    ctx.stroke();
  }

  ctx.strokeStyle = isCoolIris ? 'rgba(168, 196, 218, 0.34)' : 'rgba(226, 152, 78, 0.38)';
  ctx.lineWidth = Math.max(1, 2.0 * scaleF);
  ctx.beginPath();
  for (let k = 0; k <= 64; k++) {
    const a = (k / 64) * Math.PI * 2;
    const rr = (80 + Math.sin(a * 14) * 3.5 + (hash2(k, 61) - 0.5) * 3) * scaleF;
    const px = c + Math.cos(a) * rr;
    const py = c + Math.sin(a) * rr;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = '#040203';
  ctx.beginPath();
  ctx.arc(c, c, pupilR, 0, Math.PI * 2);
  ctx.fill();

  const irisLidShadow = ctx.createLinearGradient(0, c - irisR, 0, c - irisR * 0.3);
  irisLidShadow.addColorStop(0, 'rgba(8, 5, 5, 0.16)');
  irisLidShadow.addColorStop(1, 'rgba(8, 5, 5, 0.0)');
  ctx.fillStyle = irisLidShadow;
  ctx.beginPath();
  ctx.arc(c, c, irisR, 0, Math.PI * 2);
  ctx.fill();

  // Compute radial iris stroma normal map (flipY=false DataTexture -> map v directly)
  for (let y = 0; y < size; y++) {
    const dy = (size - 1 - y) - c;
    for (let x = 0; x < size; x++) {
      const dx = x - c;
      const r = Math.hypot(dx, dy);
      if (r > pupilR && r < irisR) {
        const ang = Math.atan2(dy, dx);
        const fiber = Math.sin(ang * 76 + Math.sin((r / scaleF) * 0.18) * 1.6) * 0.5 + 0.5;
        const rNorm = r / scaleF;
        const coll = Math.exp(-((rNorm - 82) * (rNorm - 82)) / 36) * 0.65;
        const limbalSlope = smoothstep(irisR - 14 * scaleF, irisR, r) * 0.45;
        heightField[y * size + x] = fiber * 0.55 + coll + limbalSlope;
      } else {
        heightField[y * size + x] = 0.5;
      }
    }
  }
  const nData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(size - 1, y + 1);
    for (let x = 0; x < size; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(size - 1, x + 1);
      const gx = (heightField[y * size + xm] - heightField[y * size + xp]) * 2.4;
      const gy = (heightField[ym * size + x] - heightField[yp * size + x]) * 2.4;
      const inv = 1 / Math.sqrt(gx * gx + gy * gy + 1);
      const idx = (y * size + x) * 4;
      nData[idx] = Math.round((gx * inv * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((gy * inv * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;
    }
  }
  const normalMap = new THREE.DataTexture(nData, size, size, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.anisotropy = anisotropy;
  normalMap.needsUpdate = true;

  const albedo = new THREE.CanvasTexture(canvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = anisotropy;
  albedo.needsUpdate = true;
  markAsSharedResource(albedo);
  markAsSharedResource(normalMap);
  const bundle = { albedo, normalMap };
  if (irisScleraTexCache.size > 16) irisScleraTexCache.clear();
  irisScleraTexCache.set(key, bundle);
  return bundle;
}

// Procedural eyeball/cornea geometry & eyelid shells are now built cleanly via canonicalHeadBase + headFeaturesBuilder.ts.

function drawKitengeSunburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  petalCol: string,
  centerCol: string,
  ringCol: string
) {
  ctx.fillStyle = ringCol;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(
      cx + Math.cos(a) * (radius * 1.05),
      cy + Math.sin(a) * (radius * 1.05),
      radius * 0.1,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }

  ctx.fillStyle = petalCol;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(radius * 0.56, 0, radius * 0.34, radius * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.strokeStyle = '#140d0a';
  ctx.lineWidth = Math.max(1.5, radius * 0.08);
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.42, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = centerCol;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.32, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FAF3E8';
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.12, 0, Math.PI * 2);
  ctx.fill();
}

function createOutfitFabricTexture(
  spec: CharacterVisualSpec,
  compactMobile = false
): THREE.CanvasTexture {
  const size = compactMobile ? 256 : 512;
  const key = `${spec.pattern}|${spec.shirtHex}|${spec.trimHex}|${spec.secondaryPrintHex}|${size}`;
  const cached = outfitFabricTexCache.get(key);
  if (cached) return cached;

  const logicalSize = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const isMottled = spec.pattern === 'hoodie_mottled';
  if (!isMottled && size !== logicalSize) {
    ctx.scale(size / logicalSize, size / logicalSize);
  }
  const drawSize = isMottled ? size : logicalSize;

  ctx.fillStyle = spec.shirtHex;
  ctx.fillRect(0, 0, drawSize, drawSize);

  if (spec.pattern === 'kitenge_cobalt' || spec.pattern === 'kitenge' || spec.pattern === 'kitenge_gold') {
    const cell = 128;
    for (let gy = 0; gy < drawSize; gy += cell) {
      for (let gx = 0; gx < drawSize; gx += cell) {
        const cx = gx + cell * 0.5;
        const cy = gy + cell * 0.5;
        ctx.strokeStyle = 'rgba(250, 243, 232, 0.34)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx, gy + 8);
        ctx.lineTo(gx + cell - 8, cy);
        ctx.lineTo(cx, gy + cell - 8);
        ctx.lineTo(gx + 8, cy);
        ctx.closePath();
        ctx.stroke();

        drawKitengeSunburst(
          ctx,
          cx,
          cy,
          44,
          spec.trimHex,
          spec.secondaryPrintHex,
          '#FAF3E8'
        );

        ctx.fillStyle = spec.secondaryPrintHex;
        ctx.beginPath();
        ctx.arc(gx, gy, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = spec.trimHex;
        ctx.beginPath();
        ctx.arc(gx, gy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // For Auma's sundress: vivid coral-crimson bodice upper half matching the artwork!
    if (spec.pattern === 'kitenge_gold') {
      ctx.fillStyle = '#DC2626';
      ctx.fillRect(0, 0, drawSize, drawSize * 0.45);
      ctx.fillStyle = spec.shirtHex;
      ctx.fillRect(0, drawSize * 0.44, drawSize, 12);
    }

    const drawBorder = (yPos: number, h: number) => {
      ctx.fillStyle = spec.secondaryPrintHex;
      ctx.fillRect(0, yPos, drawSize, h);
      ctx.fillStyle = spec.trimHex;
      ctx.fillRect(0, yPos + 4, drawSize, 5);
      ctx.fillRect(0, yPos + h - 9, drawSize, 5);
      ctx.fillStyle = '#FAF3E8';
      for (let x = 16; x < drawSize; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, yPos + h * 0.25);
        ctx.lineTo(x + 10, yPos + h * 0.5);
        ctx.lineTo(x, yPos + h * 0.75);
        ctx.lineTo(x - 10, yPos + h * 0.5);
        ctx.closePath();
        ctx.fill();
      }
    };
    drawBorder(drawSize - 56, 48);
    drawBorder(drawSize * 0.44, 34);
    drawBorder(18, 30);
  } else if (spec.pattern === 'kitenge_orange') {
    const step = 64;
    for (let y = 0; y < drawSize; y += step) {
      for (let x = 0; x < drawSize; x += step) {
        const cx = x + step * 0.5;
        const cy = y + step * 0.5;
        ctx.fillStyle = spec.secondaryPrintHex;
        ctx.beginPath();
        ctx.moveTo(cx, y + 6);
        ctx.lineTo(x + step - 6, cy);
        ctx.lineTo(cx, y + step - 6);
        ctx.lineTo(x + 6, cy);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = spec.trimHex;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#FAF3E8';
        ctx.beginPath();
        ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = spec.secondaryPrintHex;
    ctx.fillRect(drawSize * 0.5 - 12, 0, 24, drawSize);
    ctx.fillStyle = '#FAF3E8';
    for (let by = 70; by < drawSize - 40; by += 72) {
      ctx.beginPath();
      ctx.arc(drawSize * 0.5, by, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (spec.pattern === 'kitenge_lime') {
    const step = 96;
    for (let y = 0; y < drawSize; y += step) {
      for (let x = 0; x < drawSize; x += step) {
        drawKitengeSunburst(
          ctx,
          x + step * 0.5,
          y + step * 0.5,
          34,
          spec.trimHex,
          spec.secondaryPrintHex,
          '#FAF3E8'
        );
      }
    }
  } else if (spec.pattern === 'hoodie_mottled') {
    // Organic mottled burnt-terracotta fleece fabric without horizontal stripes
    const img = ctx.createImageData(size, size);
    const baseC = new THREE.Color(spec.shirtHex);
    const darkC = baseC.clone().multiplyScalar(0.80);
    const lightC = baseC.clone().lerp(new THREE.Color('#9E3B16'), 0.34);
    const baseS = { r: 0, g: 0, b: 0 };
    const darkS = { r: 0, g: 0, b: 0 };
    const lightS = { r: 0, g: 0, b: 0 };
    baseC.getRGB(baseS, THREE.SRGBColorSpace);
    darkC.getRGB(darkS, THREE.SRGBColorSpace);
    lightC.getRGB(lightS, THREE.SRGBColorSpace);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const m1 = Math.sin(u * Math.PI * 4 + v * Math.PI * 2 + 0.6) * 0.5 + 0.5;
        const m2 = Math.cos(u * Math.PI * 6 - v * Math.PI * 4) * 0.5 + 0.5;
        const grain = (hash2(x, y) - 0.5) * 0.08;
        const blend = THREE.MathUtils.clamp(m1 * 0.55 + m2 * 0.35 + 0.05 + grain, 0, 1);
        let cr: number;
        let cg: number;
        let cb: number;
        if (blend < 0.45) {
          const t = blend / 0.45;
          cr = THREE.MathUtils.lerp(darkS.r, baseS.r, t);
          cg = THREE.MathUtils.lerp(darkS.g, baseS.g, t);
          cb = THREE.MathUtils.lerp(darkS.b, baseS.b, t);
        } else {
          const t = (blend - 0.45) / 0.55;
          cr = THREE.MathUtils.lerp(baseS.r, lightS.r, t);
          cg = THREE.MathUtils.lerp(baseS.g, lightS.g, t);
          cb = THREE.MathUtils.lerp(baseS.b, lightS.b, t);
        }
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.round(THREE.MathUtils.clamp(cr * 255, 0, 255));
        img.data[idx + 1] = Math.round(THREE.MathUtils.clamp(cg * 255, 0, 255));
        img.data[idx + 2] = Math.round(THREE.MathUtils.clamp(cb * 255, 0, 255));
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  } else {
    ctx.fillStyle = spec.trimHex;
    ctx.fillRect(0, 76, drawSize, 28);
  }

  if (spec.pattern !== 'hoodie_mottled') {
    ctx.fillStyle = 'rgba(0,0,0,0.035)';
    for (let y = 0; y < drawSize; y += 4) {
      ctx.fillRect(0, y, drawSize, 1);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  markAsSharedResource(tex);
  if (outfitFabricTexCache.size > 24) outfitFabricTexCache.clear();
  outfitFabricTexCache.set(key, tex);
  return tex;
}

/**
 * Lightweight Loft tube builder for sculpted sandals and trainers.
 */
interface LoftRing {
  center: THREE.Vector3;
  axisX: THREE.Vector3;
  axisZ: THREE.Vector3;
  rx: number;
  rz: number;
  v: number;
  weights: SkinWeightPair[];
}

function buildSkinnedTubeFromRings(
  rings: LoftRing[],
  radialSegs: number,
  capStart = false,
  capEnd = false
): THREE.BufferGeometry {
  const cols = radialSegs + 1;
  const rows = rings.length;
  const vertCount = rows * cols + (capStart ? 1 : 0) + (capEnd ? 1 : 0);

  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const skinIndices = new Uint16Array(vertCount * 4);
  const skinWeights = new Float32Array(vertCount * 4);

  const writeSkin = (vi: number, pairs: SkinWeightPair[]) => {
    const nw = normalizeSkinWeights(pairs);
    for (let k = 0; k < 4; k++) {
      skinIndices[vi * 4 + k] = nw[k]?.[0] ?? 0;
      skinWeights[vi * 4 + k] = nw[k]?.[1] ?? 0;
    }
  };

  for (let r = 0; r < rows; r++) {
    const ring = rings[r];
    for (let c = 0; c < cols; c++) {
      const u = c / radialSegs;
      const theta = u * Math.PI * 2;
      const lx = Math.sin(theta) * ring.rx;
      const lz = Math.cos(theta) * ring.rz;
      const vi = r * cols + c;
      positions[vi * 3] = ring.center.x + ring.axisX.x * lx + ring.axisZ.x * lz;
      positions[vi * 3 + 1] = ring.center.y + ring.axisX.y * lx + ring.axisZ.y * lz;
      positions[vi * 3 + 2] = ring.center.z + ring.axisX.z * lx + ring.axisZ.z * lz;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = ring.v;
      writeSkin(vi, ring.weights);
    }
  }

  const dCenter =
    rows > 1 ? rings[rows - 1].center.clone().sub(rings[0].center) : new THREE.Vector3(0, 1, 0);
  const refRing = rings[0];
  const sideCross = refRing.axisX.clone().cross(dCenter);
  const flipSideWinding = sideCross.dot(refRing.axisZ) < 0;

  const indices: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < radialSegs; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + (c + 1);
      const e = r * cols + (c + 1);
      if (flipSideWinding) {
        indices.push(a, b, e, e, b, d);
      } else {
        indices.push(a, e, b, e, d, b);
      }
    }
  }

  const capBaseNormal = refRing.axisZ.clone().cross(refRing.axisX);
  const flipStartCap = capBaseNormal.dot(dCenter) > 0;
  let capOffset = rows * cols;
  if (capStart) {
    const first = rings[0];
    positions[capOffset * 3] = first.center.x;
    positions[capOffset * 3 + 1] = first.center.y;
    positions[capOffset * 3 + 2] = first.center.z;
    uvs[capOffset * 2] = 0.5;
    uvs[capOffset * 2 + 1] = first.v;
    writeSkin(capOffset, first.weights);
    for (let c = 0; c < radialSegs; c++) {
      if (flipStartCap) indices.push(capOffset, c + 1, c);
      else indices.push(capOffset, c, c + 1);
    }
    capOffset++;
  }
  if (capEnd) {
    const last = rings[rows - 1];
    const lastRowStart = (rows - 1) * cols;
    positions[capOffset * 3] = last.center.x;
    positions[capOffset * 3 + 1] = last.center.y;
    positions[capOffset * 3 + 2] = last.center.z;
    uvs[capOffset * 2] = 0.5;
    uvs[capOffset * 2 + 1] = last.v;
    writeSkin(capOffset, last.weights);
    for (let c = 0; c < radialSegs; c++) {
      if (flipStartCap) indices.push(capOffset, lastRowStart + c, lastRowStart + c + 1);
      else indices.push(capOffset, lastRowStart + c + 1, lastRowStart + c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function mergeSkinnedGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const g of geos) {
    totalVerts += g.getAttribute('position').count;
    totalIdx += g.index ? g.index.count : g.getAttribute('position').count;
  }
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const sIdx = new Uint16Array(totalVerts * 4);
  const sWgt = new Float32Array(totalVerts * 4);
  const idxArr = new Uint32Array(totalIdx);

  let vOff = 0;
  let iOff = 0;
  for (const g of geos) {
    const pAttr = g.getAttribute('position');
    const nAttr = g.getAttribute('normal');
    const uAttr = g.getAttribute('uv');
    const siAttr = g.getAttribute('skinIndex');
    const swAttr = g.getAttribute('skinWeight');
    const count = pAttr.count;
    pos.set(pAttr.array as Float32Array, vOff * 3);
    if (nAttr) norm.set(nAttr.array as Float32Array, vOff * 3);
    if (uAttr) uv.set(uAttr.array as Float32Array, vOff * 2);
    if (siAttr) sIdx.set(siAttr.array as Uint16Array, vOff * 4);
    if (swAttr) sWgt.set(swAttr.array as Float32Array, vOff * 4);
    if (g.index) {
      const idxData = g.index.array;
      for (let k = 0; k < idxData.length; k++) idxArr[iOff + k] = idxData[k] + vOff;
      iOff += idxData.length;
    } else {
      for (let k = 0; k < count; k++) idxArr[iOff + k] = vOff + k;
      iOff += count;
    }
    vOff += count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWgt, 4));
  out.setIndex(new THREE.BufferAttribute(idxArr, 1));
  return out;
}

// Legacy facial morph helpers, detached ears, and non-landmark mouth assembly moved into src/scene3d/head/*.



function buildSculptedSkinnedShoe(
  isLeft: boolean,
  H: number,
  anklePos: THREE.Vector3,
  isStrappedShoe: boolean,
  shoeMat: THREE.Material,
  soleMat: THREE.Material,
  trimMat: THREE.Material,
  skeleton: THREE.Skeleton
): THREE.SkinnedMesh[] {
  const idxShin = isLeft ? RIG_BONE_IDX.shinL : RIG_BONE_IDX.shinR;
  const idxFoot = isLeft ? RIG_BONE_IDX.footL : RIG_BONE_IDX.footR;
  const axX = new THREE.Vector3(1, 0, 0);
  const axY = new THREE.Vector3(0, 1, 0);

  const upperRings: LoftRing[] = [
    { center: new THREE.Vector3(anklePos.x, 0.036 * H, anklePos.z - 0.036 * H), axisX: axX, axisZ: axY, rx: 0.025 * H, rz: 0.024 * H, v: 0.1, weights: [[idxFoot, 0.85], [idxShin, 0.15]] },
    { center: new THREE.Vector3(anklePos.x, 0.04 * H, anklePos.z - 0.005 * H), axisX: axX, axisZ: axY, rx: 0.03 * H, rz: 0.028 * H, v: 0.35, weights: [[idxFoot, 0.8], [idxShin, 0.2]] },
    { center: new THREE.Vector3(anklePos.x, 0.032 * H, anklePos.z + 0.036 * H), axisX: axX, axisZ: axY, rx: 0.032 * H, rz: 0.021 * H, v: 0.65, weights: [[idxFoot, 1.0]] },
    { center: new THREE.Vector3(anklePos.x, 0.024 * H, anklePos.z + 0.078 * H), axisX: axX, axisZ: axY, rx: 0.0315 * H, rz: 0.0155 * H, v: 0.88, weights: [[idxFoot, 1.0]] },
    { center: new THREE.Vector3(anklePos.x, 0.018 * H, anklePos.z + 0.106 * H), axisX: axX, axisZ: axY, rx: 0.019 * H, rz: 0.0105 * H, v: 0.98, weights: [[idxFoot, 1.0]] },
  ];
  const upperMesh = new THREE.SkinnedMesh(buildSkinnedTubeFromRings(upperRings, 20, true, true), shoeMat);
  upperMesh.name = `${isLeft ? 'Left' : 'Right'}ShoeUpper`;
  applySafeSkinnedCulling(upperMesh, H);
  upperMesh.bind(skeleton, new THREE.Matrix4());

  const soleRings: LoftRing[] = [
    { center: new THREE.Vector3(anklePos.x, 0.008 * H, anklePos.z - 0.038 * H), axisX: axX, axisZ: axY, rx: 0.027 * H, rz: 0.008 * H, v: 0.1, weights: [[idxFoot, 1.0]] },
    { center: new THREE.Vector3(anklePos.x, 0.0075 * H, anklePos.z + 0.036 * H), axisX: axX, axisZ: axY, rx: 0.0345 * H, rz: 0.0075 * H, v: 0.55, weights: [[idxFoot, 1.0]] },
    { center: new THREE.Vector3(anklePos.x, 0.0075 * H, anklePos.z + 0.086 * H), axisX: axX, axisZ: axY, rx: 0.0325 * H, rz: 0.0075 * H, v: 0.85, weights: [[idxFoot, 1.0]] },
    { center: new THREE.Vector3(anklePos.x, 0.009 * H, anklePos.z + 0.111 * H), axisX: axX, axisZ: axY, rx: 0.018 * H, rz: 0.0065 * H, v: 0.98, weights: [[idxFoot, 1.0]] },
  ];
  const soleMesh = new THREE.SkinnedMesh(buildSkinnedTubeFromRings(soleRings, 20, true, true), soleMat);
  soleMesh.name = `${isLeft ? 'Left' : 'Right'}ShoeSole`;
  applySafeSkinnedCulling(soleMesh, H);
  soleMesh.bind(skeleton, new THREE.Matrix4());

  const accentParts: THREE.BufferGeometry[] = [];
  for (let l = 0; l < 3; l++) {
    const lz = anklePos.z + (0.024 + l * 0.017) * H;
    const ly = (0.047 - l * 0.005) * H;
    const laceRings: LoftRing[] = [
      { center: new THREE.Vector3(anklePos.x - 0.015 * H, ly, lz), axisX: new THREE.Vector3(0, 0, 1), axisZ: axY, rx: 0.003 * H, rz: 0.0024 * H, v: 0.2, weights: [[idxFoot, 1.0]] },
      { center: new THREE.Vector3(anklePos.x, ly + 0.003 * H, lz + 0.002 * H), axisX: new THREE.Vector3(0, 0, 1), axisZ: axY, rx: 0.003 * H, rz: 0.0024 * H, v: 0.5, weights: [[idxFoot, 1.0]] },
      { center: new THREE.Vector3(anklePos.x + 0.015 * H, ly, lz), axisX: new THREE.Vector3(0, 0, 1), axisZ: axY, rx: 0.003 * H, rz: 0.0024 * H, v: 0.8, weights: [[idxFoot, 1.0]] },
    ];
    accentParts.push(buildSkinnedTubeFromRings(laceRings, 8, true, true));
  }
  const laceMerged = mergeSkinnedGeometries(accentParts);
  for (const g of accentParts) g.dispose();
  const laceMesh = new THREE.SkinnedMesh(laceMerged, isStrappedShoe ? trimMat : soleMat);
  laceMesh.name = `${isLeft ? 'Left' : 'Right'}ShoeDetail`;
  applySafeSkinnedCulling(laceMesh, H);
  laceMesh.bind(skeleton, new THREE.Matrix4());

  return [upperMesh, soleMesh, laceMesh];
}

function buildSculptedSkinnedSandal(
  isLeft: boolean,
  H: number,
  anklePos: THREE.Vector3,
  strapMat: THREE.Material,
  soleMat: THREE.Material,
  trimMat: THREE.Material,
  skeleton: THREE.Skeleton
): THREE.SkinnedMesh[] {
  const idxFoot = isLeft ? RIG_BONE_IDX.footL : RIG_BONE_IDX.footR;
  const axX = new THREE.Vector3(1, 0, 0);
  const axY = new THREE.Vector3(0, 1, 0);

  const soleRings: LoftRing[] = [
    { center: new THREE.Vector3(anklePos.x, 0.0045 * H, anklePos.z - 0.032 * H), axisX: axX, axisZ: axY, rx: 0.025 * H, rz: 0.0045 * H, v: 0.1, weights: [[idxFoot, 1.0]] },
    { center: new THREE.Vector3(anklePos.x, 0.0042 * H, anklePos.z + 0.032 * H), axisX: axX, axisZ: axY, rx: 0.031 * H, rz: 0.0042 * H, v: 0.50, weights: [[idxFoot, 1.0]] },
    { center: new THREE.Vector3(anklePos.x, 0.0042 * H, anklePos.z + 0.076 * H), axisX: axX, axisZ: axY, rx: 0.030 * H, rz: 0.0042 * H, v: 0.80, weights: [[idxFoot, 1.0]] },
    { center: new THREE.Vector3(anklePos.x, 0.0044 * H, anklePos.z + 0.101 * H), axisX: axX, axisZ: axY, rx: 0.022 * H, rz: 0.0042 * H, v: 0.95, weights: [[idxFoot, 1.0]] },
  ];
  const soleMesh = new THREE.SkinnedMesh(buildSkinnedTubeFromRings(soleRings, 18, true, true), soleMat);
  soleMesh.name = `${isLeft ? 'Left' : 'Right'}SandalSole`;
  applySafeSkinnedCulling(soleMesh, H);
  soleMesh.bind(skeleton, new THREE.Matrix4());

  const makeStrap = (zPos: number, yPeak: number, width: number, thick: number) => {
    const rings: LoftRing[] = [
      { center: new THREE.Vector3(anklePos.x - width, 0.006 * H, anklePos.z + zPos), axisX: new THREE.Vector3(0, 0, 1), axisZ: axY, rx: thick, rz: 0.003 * H, v: 0.1, weights: [[idxFoot, 1.0]] },
      { center: new THREE.Vector3(anklePos.x, yPeak, anklePos.z + zPos + 0.003 * H), axisX: new THREE.Vector3(0, 0, 1), axisZ: axY, rx: thick, rz: 0.0032 * H, v: 0.5, weights: [[idxFoot, 1.0]] },
      { center: new THREE.Vector3(anklePos.x + width, 0.006 * H, anklePos.z + zPos), axisX: new THREE.Vector3(0, 0, 1), axisZ: axY, rx: thick, rz: 0.003 * H, v: 0.9, weights: [[idxFoot, 1.0]] },
    ];
    return buildSkinnedTubeFromRings(rings, 10, true, true);
  };

  const frontStrap = new THREE.SkinnedMesh(makeStrap(0.052 * H, 0.0255 * H, 0.0295 * H, 0.009 * H), strapMat);
  frontStrap.name = `${isLeft ? 'Left' : 'Right'}SandalFrontStrap`;
  applySafeSkinnedCulling(frontStrap, H);
  frontStrap.bind(skeleton, new THREE.Matrix4());

  const midStrap = new THREE.SkinnedMesh(makeStrap(0.031 * H, 0.039 * H, 0.0285 * H, 0.0065 * H), trimMat);
  midStrap.name = `${isLeft ? 'Left' : 'Right'}SandalMidStrap`;
  applySafeSkinnedCulling(midStrap, H);
  midStrap.bind(skeleton, new THREE.Matrix4());

  const ankleStrap = new THREE.SkinnedMesh(makeStrap(0.011 * H, 0.041 * H, 0.0255 * H, 0.0065 * H), strapMat);
  ankleStrap.name = `${isLeft ? 'Left' : 'Right'}SandalAnkleStrap`;
  applySafeSkinnedCulling(ankleStrap, H);
  ankleStrap.bind(skeleton, new THREE.Matrix4());

  return [soleMesh, frontStrap, midStrap, ankleStrap];
}

export class CharacterGenerator {
  constructor(
    private textures?: CompoundTextureLibrary,
    private isSoftwareGl = false,
    private compactMobile = false
  ) {}

  public static resolveSkinToneHex(skinTone?: SkinTonePreset | string, fallback = '#683926'): string {
    if (!skinTone || skinTone === 'original') return fallback;
    const preset = SKIN_TONE_OPTIONS.find((s) => s.id === skinTone);
    return preset ? preset.hex : skinTone;
  }

  public generateChildSlot(
    slot: ChildStyle,
    overrides?: Partial<CharacterGeneratorOptions>
  ): THREE.Group {
    return this.generate({ ...overrides, slot });
  }

  public generate(options: CharacterGeneratorOptions = {}): THREE.Group {
    const slot: StudioCharacterArchetype = options.slot ?? 'kato';
    const slotSpec =
      CHARACTER_SLOTS.find((s) => s.id === slot) ??
      CHARACTER_SLOTS.find((s) => s.id === 'namukasa') ??
      CHARACTER_SLOTS[0];
    const baseVis = CHARACTER_SPECS[slot];

    const customSkin = Boolean(options.skinTone && options.skinTone !== 'original');
    const resolvedSkinHex = CharacterGenerator.resolveSkinToneHex(options.skinTone, baseVis.skinHex);
    const lipColor = new THREE.Color(resolvedSkinHex).multiplyScalar(0.84);
    lipColor.r = Math.min(1, lipColor.r + 0.075);
    lipColor.g = Math.min(1, lipColor.g + 0.025);

    const resolvedFootwear: CharacterFootwearStyle = options.barefoot
      ? 'barefoot'
      : options.footwear ?? baseVis.footwear;

    const vis: CharacterVisualSpec = {
      ...baseVis,
      skinHex: resolvedSkinHex,
      lipHex: customSkin ? `#${lipColor.getHexString()}` : baseVis.lipHex,
      hairStyle: options.hairStyle ?? baseVis.hairStyle,
      shirtHex: options.primaryColor ?? baseVis.shirtHex,
      trimHex: options.accentColor ?? baseVis.trimHex,
      irisHex: options.irisColor ?? baseVis.irisHex,
      freckles: options.freckles ?? baseVis.freckles,
      hoodie: options.hoodie ?? baseVis.hoodie,
      skirt: options.skirt ?? baseVis.skirt,
      fullLengthTrousers: options.fullLengthTrousers ?? baseVis.fullLengthTrousers,
      barefoot: resolvedFootwear === 'barefoot',
      footwear: resolvedFootwear,
    };

    const H = options.height ?? slotSpec.height;
    const build = vis.buildScale;
    const isSoftwareGl = options.isSoftwareGl ?? this.isSoftwareGl;
    const compactMobile = options.compactMobile ?? this.compactMobile;
    const isLowSpec = isSoftwareGl || compactMobile;
    const textures = options.textures ?? this.textures;
    const wf = Boolean(options.wireframe);

    const root = new THREE.Group();
    root.name = `ProceduralChild_${slot}`;

    const facialDna = resolveFacialDNA(
      slot,
      options.facialDna ?? options.facialIdentity,
      vis.freckles
    );

    const aniso = isLowSpec ? 1 : 8;
    const skinTex = createUnifiedWholeBodySkinTexture(vis, aniso, compactMobile);
    const headSkinBundle = createHeadSkinTextures(
      vis.skinHex,
      vis.lipHex,
      facialDna,
      aniso,
      isSoftwareGl,
      compactMobile
    );
    const outfitTex = createOutfitFabricTexture(vis, compactMobile);
    const { albedo: irisTex, normalMap: irisNormalTex } = createRealIrisAndScleraMaps(
      vis.irisHex,
      aniso,
      compactMobile
    );

    const wholeBodySkinMat = new THREE.MeshStandardMaterial({
      name: 'Skin',
      color: '#ffffff',
      map: skinTex,
      normalMap: textures?.skinNormal ?? null,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughnessMap: textures?.skinRoughness ?? null,
      roughness: textures?.skinRoughness ? 1.0 : 0.66,
      metalness: 0.0,
      envMapIntensity: 0.36,
      wireframe: wf,
    });
    const skinSheenCol = new THREE.Color('#b85236');

    const headSkinMat = new THREE.MeshPhysicalMaterial({
      name: 'HeadSkin',
      color: '#ffffff',
      map: headSkinBundle.albedoMap,
      normalMap: headSkinBundle.normalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughnessMap: headSkinBundle.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      sheen: 0.14,
      sheenRoughness: 0.84,
      sheenColor: skinSheenCol,
      clearcoat: 0.0,
      envMapIntensity: 0.36,
      wireframe: wf,
    });
    applyPixarSkinSSSShader(headSkinMat);

    const mouthInteriorMat = new THREE.MeshStandardMaterial({
      name: 'MouthInterior',
      color: '#180505',
      roughness: 0.92,
      wireframe: wf,
    });

    const outfitMat = new THREE.MeshStandardMaterial({
      name: 'Outfit',
      color: '#ffffff',
      map: outfitTex,
      normalMap: textures?.cottonNormal ?? null,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.90,
      metalness: 0.01,
      envMapIntensity: vis.hoodie ? 0.24 : 0.55,
      wireframe: wf,
    });

    const bottomsMat = new THREE.MeshStandardMaterial({
      name: 'Bottoms',
      color: vis.bottomHex,
      normalMap: textures?.cottonNormal ?? null,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.85,
      metalness: 0.01,
      envMapIntensity: 0.65,
      wireframe: wf,
    });

    const trimMat = new THREE.MeshStandardMaterial({
      name: 'Trim',
      color: vis.trimHex,
      roughness: 0.58,
      metalness: 0.06,
      wireframe: wf,
    });

    const shoeMat = new THREE.MeshStandardMaterial({
      name: vis.barefoot ? 'Skin' : 'Shoes',
      color: vis.barefoot ? '#ffffff' : vis.shoeHex,
      map: vis.barefoot ? skinTex : null,
      roughness: vis.barefoot ? 0.68 : 0.46,
      metalness: vis.barefoot ? 0.0 : 0.05,
      envMapIntensity: vis.barefoot ? 0.46 : 1.0,
      wireframe: wf,
    });

    const soleMat = new THREE.MeshStandardMaterial({
      name: 'ShoeSole',
      color: '#EFE7DA',
      roughness: 0.82,
      wireframe: wf,
    });

    const hairMat = new THREE.MeshStandardMaterial({
      name: 'Hair',
      color: vis.hairHex,
      normalMap: textures?.hairNormal ?? null,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.12,
      wireframe: wf,
    });

    const hairCapMat = new THREE.MeshStandardMaterial({
      name: 'HairScalpCap',
      color: '#0E0907',
      roughness: 1.0,
      metalness: 0.0,
      envMapIntensity: 0.02,
      wireframe: wf,
    });

    const hairCoilInstMat = new THREE.MeshStandardMaterial({
      name: 'HairCoilyInstanced',
      color: '#ffffff',
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.12,
      wireframe: wf,
    });

    const lashMat = new THREE.MeshStandardMaterial({
      name: 'LashesAndBrows',
      color: '#110B09',
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.18,
      wireframe: wf,
    });

    const eyeInnerMat = new THREE.MeshStandardMaterial({
      name: 'EyeScleraIris',
      color: '#ffffff',
      map: irisTex,
      normalMap: irisNormalTex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.20,
      metalness: 0.0,
      envMapIntensity: 0.85,
      wireframe: wf,
    });

    const corneaMat = new THREE.MeshStandardMaterial({
      name: 'EyeCornea',
      color: '#ffffff',
      transparent: true,
      opacity: 0.09,
      roughness: 0.04,
      metalness: 0.05,
      envMapIntensity: 1.25,
      depthWrite: false,
      wireframe: wf,
    });

    const caruncleMat = new THREE.MeshStandardMaterial({
      name: 'EyeCaruncle',
      color: '#5b2f2b',
      roughness: 0.36,
      metalness: 0.0,
      envMapIntensity: 1.0,
      wireframe: wf,
    });

    const tearMeniscusMat = new THREE.MeshStandardMaterial({
      name: 'TearMeniscus',
      color: '#f5eae0',
      transparent: true,
      opacity: 0.26,
      roughness: 0.04,
      metalness: 0.05,
      envMapIntensity: 1.5,
      depthWrite: false,
      wireframe: wf,
    });

    const waterlineMat = new THREE.MeshStandardMaterial({
      name: 'EyelidWaterline',
      color: '#6b3630',
      roughness: 0.22,
      metalness: 0.02,
      envMapIntensity: 1.1,
      wireframe: wf,
    });

    // 19-bone humanoid skeleton hierarchy
    const boneList: THREE.Bone[] = [];
    const makeBone = (
      name: string,
      parent: THREE.Bone | null,
      x: number,
      y: number,
      z: number
    ) => {
      const b = new THREE.Bone();
      b.name = name;
      b.position.set(x, y, z);
      if (parent) parent.add(b);
      else root.add(b);
      boneList.push(b);
      return b;
    };

    const hips = makeBone('Hips', null, 0, 0.510 * H, 0.008 * H);
    const spine = makeBone('Spine', hips, 0, 0.075 * H, 0);
    const chest = makeBone('Chest', spine, 0, 0.110 * H, 0.002 * H);
    const neck = makeBone('Neck', chest, 0, 0.105 * H, 0.002 * H);
    const head = makeBone('Head', neck, 0, 0.068 * H, 0.004 * H);

    const shoulderL = makeBone('LeftShoulder', chest, 0.074 * H * build, 0.088 * H, 0);
    const upperArmL = makeBone('LeftUpperArm', shoulderL, 0.044 * H * build, -0.006 * H, 0);
    upperArmL.rotation.z = 0.26;
    const foreArmL = makeBone('LeftForeArm', upperArmL, 0, -0.168 * H, 0);
    foreArmL.rotation.x = -0.1;
    const handL = makeBone('LeftHand', foreArmL, 0, -0.150 * H, 0);

    const shoulderR = makeBone('RightShoulder', chest, -0.074 * H * build, 0.088 * H, 0);
    const upperArmR = makeBone('RightUpperArm', shoulderR, -0.044 * H * build, -0.006 * H, 0);
    upperArmR.rotation.z = -0.26;
    const foreArmR = makeBone('RightForeArm', upperArmR, 0, -0.168 * H, 0);
    foreArmR.rotation.x = -0.1;
    const handR = makeBone('RightHand', foreArmR, 0, -0.150 * H, 0);

    const thighL = makeBone('LeftUpLeg', hips, 0.065 * H * build, -0.024 * H, 0.002 * H);
    const shinL = makeBone('LeftLeg', thighL, 0, -0.214 * H, 0);
    const footL = makeBone('LeftFoot', shinL, 0, -0.224 * H, -0.004 * H);

    const thighR = makeBone('RightUpLeg', hips, -0.065 * H * build, -0.024 * H, 0.002 * H);
    const shinR = makeBone('RightLeg', thighR, 0, -0.214 * H, 0);
    const footR = makeBone('RightFoot', shinR, 0, -0.224 * H, -0.004 * H);

    root.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(boneList);
    skeleton.calculateInverses();

    // 1. BODY MESH (Watertight Catmull-Clark Body terminating cleanly at 48-vert ny=0.834 neck seam)
    const showToes = vis.footwear !== 'sneaker';
    const wholeBodyGeo = buildUnifiedWholeBodyGeometry(
      H,
      build,
      showToes,
      upperArmL,
      foreArmL,
      handL,
      upperArmR,
      foreArmR,
      handR,
      thighL,
      shinL,
      footL,
      thighR,
      shinR,
      footR
    );

    const wholeBodyMesh = new THREE.SkinnedMesh(wholeBodyGeo, wholeBodySkinMat);
    wholeBodyMesh.name = 'UnifiedWholeBody';
    applySafeSkinnedCulling(wholeBodyMesh, H);
    wholeBodyMesh.bind(skeleton, new THREE.Matrix4());
    root.add(wholeBodyMesh);

    const headWorld = new THREE.Vector3();
    head.getWorldPosition(headWorld);

    // 2. CANONICAL PROCEDURAL HEAD MESH (True Facial Loops, Integrated Eyelids, Nostrils, Ears & Oral Vestibule)
    // Identity DNA baked directly into rest vertices; neck seam normals matched identically to BodyMesh!
    const bodyNeckNormals = wholeBodyGeo.userData.neckSeamNormals as Float32Array | undefined;
    const { geometry: headGeo, landmarks } = buildProceduralHeadGeometry(
      H,
      facialDna,
      headWorld,
      bodyNeckNormals
    );
    const headMesh = new THREE.SkinnedMesh(headGeo, [headSkinMat, mouthInteriorMat]);
    headMesh.name = 'HeadMesh';
    applySafeSkinnedCulling(headMesh, H);
    headMesh.updateMorphTargets();
    if (!headMesh.morphTargetDictionary) headMesh.morphTargetDictionary = {};
    HEAD_EXPRESSION_MORPH_NAMES.forEach((name, idx) => {
      if (headMesh.morphTargetDictionary![name] === undefined) {
        headMesh.morphTargetDictionary![name] = idx;
      }
    });
    if (
      !headMesh.morphTargetInfluences ||
      headMesh.morphTargetInfluences.length !== HEAD_EXPRESSION_MORPH_NAMES.length
    ) {
      headMesh.morphTargetInfluences = new Array(HEAD_EXPRESSION_MORPH_NAMES.length).fill(0);
    }
    headMesh.bind(skeleton, new THREE.Matrix4());
    root.add(headMesh);

    root.userData.headLandmarks = landmarks;
    root.userData.facialDna = facialDna;

    // 3. Landmark-Driven Eyes, Tear Meniscus, Eyelashes & 46-Strand 3D Feathered Brows
    buildLandmarkEyesAndBrows(head, landmarks, facialDna, {
      eyeInnerMat,
      corneaMat,
      caruncleMat,
      tearMeniscusMat,
      waterlineMat,
      lashMat,
    });

    // 4. Landmark-Driven Inner Mouth Assembly (Palatal Dome, Scalloped Gums, 10+10 Teeth & TMJ Tongue)
    head.add(buildLandmarkMouthAssembly(landmarks, aniso, wf, mouthInteriorMat));

    // 5. Scalp-Conforming 3D Coily Hairstyles (Fade, Afro, Dual Puffs, Cornrow Braids)
    buildLandmarkHairstyle(
      head,
      vis.hairStyle,
      landmarks,
      {
        hairMat,
        hairCapMat,
        hairCoilInstMat,
        lashMat,
        trimMat,
      },
      isLowSpec
    );

    // 6. UNIFIED SEAMLESS CLOTHING (Mottled Hoodie + Inner Collar, One-Piece Dress, OR Collared Shirt + Trousers/Shorts)
    if (vis.hoodie) {
      const { hoodieGeo, innerCollarGeo, trousersGeo, trimGeo } = buildUnifiedHoodieAndPantsGeometry(
        H,
        build,
        upperArmL,
        upperArmR,
        thighL,
        shinL,
        footL,
        thighR,
        shinR,
        footR
      );
      const hoodieMesh = new THREE.SkinnedMesh(hoodieGeo, outfitMat);
      hoodieMesh.name = 'UnifiedTerracottaHoodie';
      applySafeSkinnedCulling(hoodieMesh, H);
      hoodieMesh.bind(skeleton, new THREE.Matrix4());

      const innerCollarMat = new THREE.MeshStandardMaterial({
        name: 'InnerCollar',
        color: vis.secondaryPrintHex || '#461506',
        normalMap: textures?.cottonNormal ?? null,
        normalScale: new THREE.Vector2(0.35, 0.35),
        roughness: 0.90,
        metalness: 0.01,
        envMapIntensity: 0.24,
        wireframe: wf,
      });
      const innerMesh = new THREE.SkinnedMesh(innerCollarGeo, innerCollarMat);
      innerMesh.name = 'UnifiedInnerCollar';
      applySafeSkinnedCulling(innerMesh, H);
      innerMesh.bind(skeleton, new THREE.Matrix4());

      const trousersMesh = new THREE.SkinnedMesh(trousersGeo, bottomsMat);
      trousersMesh.name = 'UnifiedTrousers';
      applySafeSkinnedCulling(trousersMesh, H);
      trousersMesh.bind(skeleton, new THREE.Matrix4());

      const trimMesh = new THREE.SkinnedMesh(trimGeo, trimMat);
      trimMesh.name = 'UnifiedHoodieDrawstrings';
      applySafeSkinnedCulling(trimMesh, H);
      trimMesh.bind(skeleton, new THREE.Matrix4());

      root.add(hoodieMesh, innerMesh, trousersMesh, trimMesh);
    } else if (vis.skirt) {
      const { dressGeo, trimGeo } = buildUnifiedKitengeDressGeometry(H, build, upperArmL, upperArmR);
      const dressMesh = new THREE.SkinnedMesh(dressGeo, outfitMat);
      dressMesh.name = 'UnifiedKitengeDress';
      applySafeSkinnedCulling(dressMesh, H);
      dressMesh.bind(skeleton, new THREE.Matrix4());

      const trimMesh = new THREE.SkinnedMesh(trimGeo, trimMat);
      trimMesh.name = 'UnifiedDressTrim';
      applySafeSkinnedCulling(trimMesh, H);
      trimMesh.bind(skeleton, new THREE.Matrix4());

      root.add(dressMesh, trimMesh);
    } else {
      const { shirtGeo, trousersGeo, trimGeo } = buildUnifiedShirtAndTrousersGeometry(
        H,
        build,
        vis.fullLengthTrousers,
        upperArmL,
        upperArmR,
        thighL,
        shinL,
        footL,
        thighR,
        shinR,
        footR
      );
      const shirtMesh = new THREE.SkinnedMesh(shirtGeo, outfitMat);
      shirtMesh.name = 'UnifiedKitengeShirt';
      applySafeSkinnedCulling(shirtMesh, H);
      shirtMesh.bind(skeleton, new THREE.Matrix4());

      const trousersMesh = new THREE.SkinnedMesh(trousersGeo, bottomsMat);
      trousersMesh.name = vis.fullLengthTrousers ? 'UnifiedTrousers' : 'UnifiedShorts';
      applySafeSkinnedCulling(trousersMesh, H);
      trousersMesh.bind(skeleton, new THREE.Matrix4());

      const collarMesh = new THREE.SkinnedMesh(trimGeo, trimMat);
      collarMesh.name = 'UnifiedCollarTrim';
      applySafeSkinnedCulling(collarMesh, H);
      collarMesh.bind(skeleton, new THREE.Matrix4());

      root.add(shirtMesh, trousersMesh, collarMesh);
    }

    // 7. Cultural Wristband on Left Wrist
    const bracelet = new THREE.Mesh(
      new THREE.TorusGeometry(0.0175 * H, 0.003 * H, 8, 16),
      trimMat
    );
    bracelet.name = 'WristBracelet';
    bracelet.rotation.x = Math.PI / 2;
    bracelet.position.set(0, -0.138 * H, 0);
    bracelet.castShadow = false;
    bracelet.userData.__noCastShadow = true;
    foreArmL.add(bracelet);

    // 8. Courtyard Sandals or Sneakers
    if (vis.footwear === 'sandal') {
      const footPosL = new THREE.Vector3();
      footL.getWorldPosition(footPosL);
      const footPosR = new THREE.Vector3();
      footR.getWorldPosition(footPosR);
      for (const m of buildSculptedSkinnedSandal(true, H, footPosL, shoeMat, soleMat, trimMat, skeleton)) {
        root.add(m);
      }
      for (const m of buildSculptedSkinnedSandal(false, H, footPosR, shoeMat, soleMat, trimMat, skeleton)) {
        root.add(m);
      }
    } else if (vis.footwear === 'sneaker') {
      const footPosL = new THREE.Vector3();
      footL.getWorldPosition(footPosL);
      const footPosR = new THREE.Vector3();
      footR.getWorldPosition(footPosR);
      const isStrapped = vis.skirt;
      for (const m of buildSculptedSkinnedShoe(true, H, footPosL, isStrapped, shoeMat, soleMat, trimMat, skeleton)) {
        root.add(m);
      }
      for (const m of buildSculptedSkinnedShoe(false, H, footPosR, isStrapped, shoeMat, soleMat, trimMat, skeleton)) {
        root.add(m);
      }
    }

    if (
      textures &&
      ((options.outfitStyle && options.outfitStyle !== 'original') ||
        (options.shoeStyle && options.shoeStyle !== 'original'))
    ) {
      applyGLBCharacterAppearance(
        root,
        {
          skinTone: 'original',
          outfitStyle: options.outfitStyle ?? 'original',
          shoeStyle: options.shoeStyle ?? 'original',
        },
        textures,
        options.primaryColor || options.accentColor
          ? { primaryColor: options.primaryColor, accentColor: options.accentColor }
          : undefined
      );
    }

    const mouthRoot = head.getObjectByName('OralCavityAssembly');
    if (mouthRoot) {
      mouthRoot.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = false;
          child.userData.__noCastShadow = true;
        }
      });
    }

    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const noCast =
          Boolean(obj.userData.__noCastShadow) ||
          obj.name.includes('Coils') ||
          obj.name === 'AfroWispyFlyaways' ||
          obj.name === 'EyeCornea' ||
          obj.name.endsWith('TearMeniscus');
        obj.castShadow = !isLowSpec && !noCast;
        obj.receiveShadow = obj.name !== 'EyeCornea' && !obj.name.endsWith('TearMeniscus');
      }
    });

    return root;
  }
}

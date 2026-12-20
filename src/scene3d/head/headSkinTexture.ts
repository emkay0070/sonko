import * as THREE from 'three';
import { markAsSharedResource } from '../modelLoader';
import { FacialDNA } from './headTypes';
import {
  CANONICAL_EYE_X,
  CANONICAL_EYE_Y,
  CANONICAL_EYE_Z,
  CANONICAL_MOUTH_Y,
  CANONICAL_MOUTH_Z,
} from './canonicalHeadBase';

const headSkinTextureCache = new Map<string, HeadSkinTextureBundle>();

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

function smoothNoiseTile(u: number, v: number, scale: number, seed: number): number {
  const sx = u * scale;
  const sy = v * scale;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const fx = sx - ix;
  const fy = sy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const wrap = (k: number) => ((k % scale) + scale) % scale;
  const x0 = wrap(ix);
  const x1 = wrap(ix + 1);
  const y0 = wrap(iy);
  const y1 = wrap(iy + 1);
  const a = hash2(x0 + seed * 31, y0 + seed * 17);
  const b = hash2(x1 + seed * 31, y0 + seed * 17);
  const c = hash2(x0 + seed * 31, y1 + seed * 17);
  const d = hash2(x1 + seed * 31, y1 + seed * 17);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

/**
 * Exact replica of evalCanonicalFacePeltUV in canonicalHeadBase.ts so facial
 * paintings, freckles, lip gradients, micro-pores, and neck blending align to sub-pixel accuracy.
 */
export function canonicalWorldToPeltUV(
  x: number,
  y: number,
  z: number,
  earBlend = 0,
  earSide: -1 | 0 | 1 = 0
): [number, number] {
  const cz = 0.004;
  const angleFromFront = Math.atan2(x, z - cz);
  const absA = Math.abs(angleFromFront);
  const signA = Math.sign(angleFromFront || 1);

  let u: number;
  if (absA <= 0.92) {
    u = 0.5 + (angleFromFront / 0.92) * 0.28;
  } else {
    const tBack = (absA - 0.92) / (Math.PI - 0.92);
    u = 0.5 + signA * (0.28 + Math.pow(tBack, 0.9) * 0.22);
  }

  if (earBlend > 0 && earSide !== 0) {
    u = THREE.MathUtils.lerp(u, earSide > 0 ? 0.87 : 0.13, earBlend * 0.42);
  }

  const yNorm = THREE.MathUtils.clamp((y - 0.834) / (1.0 - 0.834), 0, 1);
  let v: number;
  if (yNorm < 0.12) {
    v = (yNorm / 0.12) * 0.12;
  } else if (yNorm < 0.68) {
    const tf = (yNorm - 0.12) / (0.68 - 0.12);
    v = 0.12 + tf * 0.64;
  } else {
    const tc = (yNorm - 0.68) / (1.0 - 0.68);
    v = 0.76 + tc * 0.22;
  }

  return [THREE.MathUtils.clamp(u, 0.001, 0.999), THREE.MathUtils.clamp(v, 0.02, 0.985)];
}

export interface HeadSkinTextureBundle {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

/**
 * Generates dedicated 1024x1024 (or 512x512 on software WebGL) HeadSkin textures
 * in canonical face pelt UV space:
 * - Rich melanin dermis matching BodyMesh base skinHex identically across neck seam (v < 0.08)
 * - Soft hemoglobin warmth on cheeks, nose bridge/tip, chin, forehead, and outer ears
 * - Gentle natural two-tone vermilion lip gradient without hard outlines
 * - Delicate organic freckles across nose bridge and upper cheeks + upper-lip beauty mark
 * - Fine facial micro-pore dermal normal map & zone-aware satin-matte roughness map
 */
export function createHeadSkinTextures(
  skinHex: string,
  lipHex: string,
  dna: FacialDNA,
  anisotropy: number,
  isSoftwareGl = false,
  compactMobile = false
): HeadSkinTextureBundle {
  const texTier = compactMobile ? 256 : 512;
  const cacheKey = `${skinHex}|${lipHex}|${dna.undertoneWarmth.toFixed(3)}|${dna.cheekFlush.toFixed(3)}|${dna.freckleDensity.toFixed(3)}|${dna.lipPigmentDepth.toFixed(3)}|${anisotropy}|${isSoftwareGl ? 1 : 0}|${texTier}`;
  const cached = headSkinTextureCache.get(cacheKey);
  if (cached) return cached;

  const size = texTier;
  const scaleF = size / 1024;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const base = new THREE.Color(skinHex);
  const lip = new THREE.Color(lipHex);
  const baseSrgb = { r: 0, g: 0, b: 0 };
  const lipSrgb = { r: 0, g: 0, b: 0 };
  base.getRGB(baseSrgb, THREE.SRGBColorSpace);
  lip.getRGB(lipSrgb, THREE.SRGBColorSpace);
  const br = baseSrgb.r * 255;
  const bg = baseSrgb.g * 255;
  const bb = baseSrgb.b * 255;
  const warmth = THREE.MathUtils.clamp(dna.undertoneWarmth, 0.05, 0.95);

  const uvToCanvasX = (u: number) => u * size;
  const uvToCanvasY = (v: number) => (1 - v) * size;
  const worldToCanvas = (x: number, y: number, z: number, earBlend = 0, earSide: -1 | 0 | 1 = 0): [number, number] => {
    const [u, v] = canonicalWorldToPeltUV(x, y, z, earBlend, earSide);
    return [uvToCanvasX(u), uvToCanvasY(v)];
  };

  // 1. Base Organic Melanin Skin Field (seamless neck border v < 0.08)
  const imgData = ctx.createImageData(size, size);
  const data = imgData.data;
  for (let py = 0; py < size; py++) {
    const v = 1 - py / size;
    const faceFade = smoothstep(0.06, 0.14, v);
    const rowOff = py * size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const macro =
        Math.sin(u * Math.PI * 14 + v * Math.PI * 12) * 0.9 +
        Math.cos(u * Math.PI * 30 - v * Math.PI * 26) * 0.55;
      const micro = (hash2(px, py) - 0.5) * (1.2 + faceFade * 0.45);
      const warmTint = (warmth - 0.5) * 4.5 * faceFade;
      const n = macro + micro;
      const idx = (rowOff + px) * 4;
      data[idx] = THREE.MathUtils.clamp(Math.round(br + n * 1.12 + warmTint), 10, 248);
      data[idx + 1] = THREE.MathUtils.clamp(Math.round(bg + n * 0.88 + warmTint * 0.45), 8, 242);
      data[idx + 2] = THREE.MathUtils.clamp(Math.round(bb + n * 0.66 - warmTint * 0.35), 6, 236);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const [cx, mouthY] = worldToCanvas(0, CANONICAL_MOUTH_Y, CANONICAL_MOUTH_Z);

  // Helper ensuring elliptical radial gradients fade smoothly to zero alpha before boundary (no clipped ovals!)
  const fillScaledRadial = (
    cxPos: number,
    cyPos: number,
    rx: number,
    ry: number,
    rotRad: number,
    stops: Array<[number, string]>
  ) => {
    ctx.save();
    ctx.translate(cxPos, cyPos);
    if (rotRad !== 0) ctx.rotate(rotRad);
    ctx.scale(1, ry / Math.max(1e-4, rx));
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    for (const [stop, col] of stops) grad.addColorStop(stop, col);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // 2. Soft Subsurface Hemoglobin & Melanin Luminance Gradients
  const flushAmp = THREE.MathUtils.clamp(0.38 + dna.cheekFlush * 0.72, 0.22, 1.05);

  // Forehead center soft radiance (feathered smoothly without clipping edge!)
  const [fhX, fhY] = worldToCanvas(0, 0.948, 0.056);
  fillScaledRadial(fhX, fhY, 132 * scaleF, 74 * scaleF, 0, [
    [0, `rgba(228, 150, 102, ${(0.075 * (0.7 + warmth * 0.6)).toFixed(3)})`],
    [0.55, `rgba(228, 150, 102, ${(0.032 * (0.7 + warmth * 0.6)).toFixed(3)})`],
    [1, 'rgba(228, 150, 102, 0.0)'],
  ]);

  // Cheekbone & malar apple warmth
  for (const side of [-1, 1]) {
    const [chX, chY] = worldToCanvas(side * 0.0285, 0.896, 0.054);
    fillScaledRadial(chX, chY, 88 * scaleF, 74 * scaleF, 0, [
      [0, `rgba(196, 76, 48, ${(0.11 * flushAmp).toFixed(3)})`],
      [0.56, `rgba(190, 72, 46, ${(0.045 * flushAmp).toFixed(3)})`],
      [1, 'rgba(190, 72, 46, 0.0)'],
    ]);
  }

  // Nose bridge & nasal tip glow
  const [nbX, nbY] = worldToCanvas(0, 0.908, 0.068);
  fillScaledRadial(nbX, nbY, 22 * scaleF, 48 * scaleF, 0, [
    [0, 'rgba(230, 152, 104, 0.09)'],
    [0.58, 'rgba(230, 152, 104, 0.035)'],
    [1, 'rgba(230, 152, 104, 0.0)'],
  ]);

  const [ntX, ntY] = worldToCanvas(0, 0.8945, 0.072);
  fillScaledRadial(ntX, ntY, 34 * scaleF, 30 * scaleF, 0, [
    [0, `rgba(220, 122, 82, ${(0.10 * flushAmp).toFixed(3)})`],
    [1, 'rgba(220, 122, 82, 0.0)'],
  ]);

  // Gentle periorbital eye socket depth
  for (const side of [-1, 1]) {
    const [ex, ey] = worldToCanvas(side * CANONICAL_EYE_X, CANONICAL_EYE_Y, CANONICAL_EYE_Z);
    fillScaledRadial(ex, ey, 62 * scaleF, 40 * scaleF, 0, [
      [0, 'rgba(28, 11, 7, 0.09)'],
      [0.62, 'rgba(32, 13, 8, 0.04)'],
      [1, 'rgba(32, 13, 8, 0.0)'],
    ]);
  }

  // Chin center soft radiance (gentle matte warmth without bright circular highlight)
  const [chinX, chinY] = worldToCanvas(0, 0.849, 0.056);
  fillScaledRadial(chinX, chinY, 34 * scaleF, 28 * scaleF, 0, [
    [0, 'rgba(218, 134, 92, 0.025)'],
    [1, 'rgba(218, 134, 92, 0.0)'],
  ]);

  // Soft mentolabial groove shadow directly beneath lower lip
  const [mlX, mlY] = worldToCanvas(0, 0.8595, 0.062);
  fillScaledRadial(mlX, mlY, 34 * scaleF, 11 * scaleF, 0, [
    [0, 'rgba(22, 8, 5, 0.11)'],
    [0.62, 'rgba(22, 8, 5, 0.04)'],
    [1, 'rgba(22, 8, 5, 0.0)'],
  ]);

  // 3. Soft Underside Nostril Shadow (strictly tucked at vestibule UV spot so outer nose wings stay clean)
  for (const side of [-1, 1]) {
    const [nx, ny] = worldToCanvas(side * 0.0074, 0.8852, 0.0672);
    fillScaledRadial(nx, ny, 7.2 * scaleF, 4.4 * scaleF, side * 0.12, [
      [0, 'rgba(18, 7, 4, 0.42)'],
      [0.58, 'rgba(26, 10, 6, 0.14)'],
      [1, 'rgba(26, 10, 6, 0.0)'],
    ]);
  }

  // 4. Subtle Concha Depth & Helix Rim Warmth (no dark circular hole spot!)
  for (const side of [-1, 1] as const) {
    const [erX, erY] = worldToCanvas(side * 0.0568, 0.9025, -0.0045, 0.56, side);
    fillScaledRadial(erX, erY, 19 * scaleF, 26 * scaleF, 0, [
      [0, 'rgba(26, 10, 6, 0.15)'],
      [0.58, 'rgba(30, 12, 7, 0.06)'],
      [1, 'rgba(30, 12, 7, 0.0)'],
    ]);
    const [hxX, hxY] = worldToCanvas(side * 0.062, 0.905, -0.012, 0.54, side);
    fillScaledRadial(hxX, hxY, 34 * scaleF, 52 * scaleF, 0, [
      [0, 'rgba(218, 92, 56, 0.03)'],
      [0.56, 'rgba(218, 92, 56, 0.10)'],
      [1, 'rgba(218, 92, 56, 0.0)'],
    ]);
  }

  // 5. Youthful Freckles across nose bridge & upper malar cheeks + signature beauty mark
  const fDens = THREE.MathUtils.clamp(dna.freckleDensity, 0, 1);
  if (fDens > 0.04) {
    const freckleCount = Math.round(18 + fDens * 86);
    for (let i = 0; i < freckleCount; i++) {
      const rx = (hash2(i * 13 + 7, 19) - 0.5) * (0.042 + fDens * 0.024);
      const ry = 0.8925 + (hash2(i * 29 + 3, 41) - 0.5) * 0.023;
      const [sx, sy] = worldToCanvas(rx, ry, 0.064);
      const rad = (0.7 + hash2(i, 97) * 1.35) * scaleF;
      const alpha = (0.08 + hash2(i, 53) * 0.16) * (0.45 + fDens * 0.65);
      ctx.fillStyle = `rgba(34, 14, 8, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    if (fDens > 0.55) {
      const [bmX, bmY] = worldToCanvas(-0.0155, 0.8805, 0.062);
      ctx.fillStyle = 'rgba(24, 9, 6, 0.52)';
      ctx.beginPath();
      ctx.arc(bmX, bmY, 1.9 * scaleF, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 6. Soft Natural Rose-Cocoa Lips (strictly bounded within vermilion borders with feathered edge)
  const lr = Math.round(THREE.MathUtils.lerp(br, lipSrgb.r * 255, 0.72));
  const lg = Math.round(THREE.MathUtils.lerp(bg, lipSrgb.g * 255, 0.72));
  const lb = Math.round(THREE.MathUtils.lerp(bb, lipSrgb.b * 255, 0.72));
  const lipPigment = THREE.MathUtils.clamp(0.50 + dna.lipPigmentDepth * 0.44, 0.40, 0.92);
  const [, upperBorderY] = worldToCanvas(0, CANONICAL_MOUTH_Y + 0.0054, CANONICAL_MOUTH_Z + 0.003);
  const [, lowerBorderY] = worldToCanvas(0, CANONICAL_MOUTH_Y - 0.0064, CANONICAL_MOUTH_Z + 0.003);
  const [lipL_x] = worldToCanvas(0.0165, CANONICAL_MOUTH_Y, 0.064);
  const [lipR_x] = worldToCanvas(-0.0165, CANONICAL_MOUTH_Y, 0.064);
  const lipHalfW = Math.abs(lipL_x - cx);

  ctx.save();
  ctx.filter = `blur(${(4.2 * scaleF).toFixed(1)}px)`;

  const upperMidY = (upperBorderY + mouthY) * 0.5;
  const upperGrad = ctx.createRadialGradient(cx, upperMidY, 4 * scaleF, cx, upperMidY, lipHalfW * 1.02);
  upperGrad.addColorStop(
    0,
    `rgba(${Math.max(16, lr - 22)},${Math.max(8, lg - 18)},${Math.max(8, lb - 16)}, ${(0.82 * lipPigment).toFixed(3)})`
  );
  upperGrad.addColorStop(
    0.72,
    `rgba(${Math.max(18, lr - 10)},${Math.max(10, lg - 10)},${Math.max(10, lb - 8)}, ${(0.45 * lipPigment).toFixed(3)})`
  );
  upperGrad.addColorStop(1, `rgba(${lr},${lg},${lb}, 0.0)`);
  ctx.fillStyle = upperGrad;
  ctx.beginPath();
  ctx.moveTo(lipR_x, mouthY);
  ctx.quadraticCurveTo(cx - lipHalfW * 0.48, upperBorderY + 2 * scaleF, cx - lipHalfW * 0.22, upperBorderY + 2 * scaleF);
  ctx.quadraticCurveTo(cx, upperBorderY + 5 * scaleF, cx + lipHalfW * 0.22, upperBorderY + 2 * scaleF);
  ctx.quadraticCurveTo(cx + lipHalfW * 0.48, upperBorderY + 2 * scaleF, lipL_x, mouthY);
  ctx.quadraticCurveTo(cx, mouthY + 4 * scaleF, lipR_x, mouthY);
  ctx.closePath();
  ctx.fill();

  const lowerMidY = (mouthY + lowerBorderY) * 0.5;
  const lowerRx = lipHalfW * 0.94;
  const lowerRy = Math.max(10 * scaleF, Math.abs(lowerBorderY - mouthY) * 0.58);
  fillScaledRadial(cx, lowerMidY, lowerRx, lowerRy, 0, [
    [
      0,
      `rgba(${Math.max(18, lr - 4)},${Math.max(10, lg - 8)},${Math.max(10, lb - 8)}, ${(0.76 * lipPigment).toFixed(3)})`,
    ],
    [0.68, `rgba(${lr},${lg},${lb}, ${(0.42 * lipPigment).toFixed(3)})`],
    [1, `rgba(${lr},${lg},${lb}, 0.0)`],
  ]);

  ctx.restore();

  // Soft natural mouth contact crease
  ctx.strokeStyle = 'rgba(24, 9, 6, 0.22)';
  ctx.lineWidth = 1.6 * scaleF;
  ctx.beginPath();
  ctx.moveTo(lipR_x + 4 * scaleF, mouthY);
  ctx.quadraticCurveTo(cx, mouthY + 0.8 * scaleF, lipL_x - 4 * scaleF, mouthY);
  ctx.stroke();

  // Soft feathered brow follicle shading behind 3D tapered brow strands
  for (const side of [-1, 1]) {
    const [bMidX, bMidY] = worldToCanvas(side * 0.0245, 0.9332, 0.058);
    fillScaledRadial(bMidX, bMidY, 44 * scaleF, 13.5 * scaleF, side * -0.06, [
      [0, 'rgba(18, 9, 6, 0.30)'],
      [0.58, 'rgba(18, 9, 6, 0.13)'],
      [1, 'rgba(18, 9, 6, 0.0)'],
    ]);
  }

  // Strictly blend neck border v < 0.07 back to exact BodyMesh base skinHex for zero seam
  const neckBlendPx = Math.round(0.07 * size);
  const yStart = size - neckBlendPx;
  const bandData = ctx.getImageData(0, yStart, size, neckBlendPx);
  const bd = bandData.data;
  for (let row = 0; row < neckBlendPx; row++) {
    const py = yStart + row;
    const v = 1 - py / size;
    const keep = smoothstep(0.015, 0.07, v);
    const rOff = row * size;
    for (let px = 0; px < size; px++) {
      const idx = (rOff + px) * 4;
      bd[idx] = Math.round(br * (1 - keep) + bd[idx] * keep);
      bd[idx + 1] = Math.round(bg * (1 - keep) + bd[idx + 1] * keep);
      bd[idx + 2] = Math.round(bb * (1 - keep) + bd[idx + 2] * keep);
    }
  }
  ctx.putImageData(bandData, 0, yStart);

  const albedoMap = new THREE.CanvasTexture(canvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = anisotropy;
  albedoMap.needsUpdate = true;

  // 7. Dedicated Facial Micro-Pore Normal Map & Zone Roughness Map (DataTexture flipY = false -> row y matches UV v)
  const skHeight = new Float32Array(size * size);
  const skRough = new Float32Array(size * size);

  const [, uvMouthV] = canonicalWorldToPeltUV(0, CANONICAL_MOUTH_Y, CANONICAL_MOUTH_Z);
  const [, uvUpLipV] = canonicalWorldToPeltUV(0, CANONICAL_MOUTH_Y + 0.0044, CANONICAL_MOUTH_Z);
  const [, uvLoLipV] = canonicalWorldToPeltUV(0, CANONICAL_MOUTH_Y - 0.0048, CANONICAL_MOUTH_Z);
  const [, uvNoseTipV] = canonicalWorldToPeltUV(0, 0.8945, 0.072);
  const [, uvNoseBridgeV] = canonicalWorldToPeltUV(0, 0.909, 0.067);
  const [, uvEyeV] = canonicalWorldToPeltUV(CANONICAL_EYE_X, CANONICAL_EYE_Y, CANONICAL_EYE_Z);
  const [uvEyeLU] = canonicalWorldToPeltUV(CANONICAL_EYE_X, CANONICAL_EYE_Y, CANONICAL_EYE_Z);
  const [uvEyeRU] = canonicalWorldToPeltUV(-CANONICAL_EYE_X, CANONICAL_EYE_Y, CANONICAL_EYE_Z);
  const [, uvCheekV] = canonicalWorldToPeltUV(0.0285, 0.895, 0.054);
  const [uvCheekLU] = canonicalWorldToPeltUV(0.0285, 0.895, 0.054);
  const [uvCheekRU] = canonicalWorldToPeltUV(-0.0285, 0.895, 0.054);
  const [, uvForeheadV] = canonicalWorldToPeltUV(0, 0.948, 0.055);

  const [, uvChinV] = canonicalWorldToPeltUV(0, 0.850, 0.058);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const seamFade = smoothstep(0.02, 0.10, v);
    const dvMouth = v - uvMouthV;
    const dvUpLip = v - uvUpLipV;
    const dvLoLip = v - uvLoLipV;
    const dvChin = v - uvChinV;
    const dvNoseTip = v - uvNoseTipV;
    const dvNoseBridge = v - uvNoseBridgeV;
    const dvEye = v - uvEyeV;
    const dvCheek = v - uvCheekV;
    const dvForehead = v - uvForeheadV;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const duCenter = u - 0.5;

      const poreFine = smoothNoiseTile(u, v, 190, 2101);
      const poreMid = smoothNoiseTile(u, v, 96, 2113);
      const microGrain = smoothNoiseTile(u * 1.2, v * 0.9, 44, 2129);
      const cell = smoothNoiseTile(u, v, 22, 2141);

      let hVal = poreFine * 0.28 + poreMid * 0.20 + microGrain * 0.12 + cell * 0.08 + 0.16;
      // Velvety matte-satin skin avoiding plastic or orange-peel speculars
      let rVal = THREE.MathUtils.lerp(0.66, 0.62 + cell * 0.06 + (1 - poreMid) * 0.04, seamFade);

      // Vertical vermilion lip micro-furrows + subtle natural lip satin
      const lipW = Math.exp(-(duCenter * duCenter) / (0.068 * 0.068));
      const upLipMask = lipW * Math.exp(-(dvUpLip * dvUpLip) / (0.022 * 0.022));
      const loLipMask = lipW * Math.exp(-(dvLoLip * dvLoLip) / (0.026 * 0.026));
      const lipMask = Math.min(1, upLipMask + loLipMask) * seamFade;
      if (lipMask > 0.02) {
        const lipCrease =
          Math.sin(duCenter * 380 + smoothNoiseTile(u, v, 48, 2161) * 2.4) * 0.5 + 0.5;
        hVal = hVal * (1 - lipMask * 0.45) + lipCrease * lipMask * 0.48;
        const innerWet = Math.exp(-(dvMouth * dvMouth) / (0.011 * 0.011)) * lipW;
        const targetLipRough = 0.60 - innerWet * 0.04;
        rVal = rVal * (1 - lipMask) + targetLipRough * lipMask;
      }

      // Soft matte chin roughness so overhead key light doesn't leave a bright specular dot
      const chinMatte =
        Math.exp(-(duCenter * duCenter) / (0.065 * 0.065)) *
        Math.exp(-(dvChin * dvChin) / (0.042 * 0.042));
      rVal += chinMatte * 0.065 * seamFade;

      // Nose & cheek pore crispness + gentle T-zone sheen
      const noseTipMask =
        Math.exp(-(duCenter * duCenter) / (0.038 * 0.038)) *
        Math.exp(-(dvNoseTip * dvNoseTip) / (0.034 * 0.034));
      const noseBridgeMask =
        Math.exp(-(duCenter * duCenter) / (0.024 * 0.024)) *
        Math.exp(-(dvNoseBridge * dvNoseBridge) / (0.056 * 0.056));
      const foreheadMask =
        Math.exp(-(duCenter * duCenter) / (0.14 * 0.14)) *
        Math.exp(-(dvForehead * dvForehead) / (0.058 * 0.058));
      const cheekSheen =
        (Math.exp(-((u - uvCheekLU) * (u - uvCheekLU)) / (0.055 * 0.055)) +
          Math.exp(-((u - uvCheekRU) * (u - uvCheekRU)) / (0.055 * 0.055))) *
        Math.exp(-(dvCheek * dvCheek) / (0.048 * 0.048));
      const eyeSheen =
        (Math.exp(-((u - uvEyeLU) * (u - uvEyeLU)) / (0.044 * 0.044)) +
          Math.exp(-((u - uvEyeRU) * (u - uvEyeRU)) / (0.044 * 0.044))) *
        Math.exp(-(dvEye * dvEye) / (0.034 * 0.034));

      hVal += (noseTipMask * 0.35 + cheekSheen * 0.20) * (poreFine - 0.5) * 0.24 * seamFade;
      const satinBoost = Math.min(
        1,
        noseTipMask * 0.85 + noseBridgeMask * 0.65 + foreheadMask * 0.45 + cheekSheen * 0.55 + eyeSheen * 0.35
      );
      rVal -= satinBoost * 0.068 * seamFade;

      const idx = y * size + x;
      skHeight[idx] = THREE.MathUtils.lerp(0.5, hVal, seamFade);
      skRough[idx] = THREE.MathUtils.clamp(rVal, 0.46, 0.76);
    }
  }

  const nData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(size - 1, y + 1);
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (skHeight[y * size + xm] - skHeight[y * size + xp]) * 0.58;
      const dy = (skHeight[ym * size + x] - skHeight[yp * size + x]) * 0.58;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (y * size + x) * 4;
      nData[idx] = Math.round((dx * inv * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((dy * inv * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;
    }
  }
  const normalMap = new THREE.DataTexture(nData, size, size, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.anisotropy = anisotropy;
  normalMap.needsUpdate = true;

  const rData = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const val = Math.max(0, Math.min(255, Math.round(skRough[i] * 255)));
    rData[i * 4] = val;
    rData[i * 4 + 1] = val;
    rData[i * 4 + 2] = val;
    rData[i * 4 + 3] = 255;
  }
  const roughnessMap = new THREE.DataTexture(rData, size, size, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.anisotropy = anisotropy;
  roughnessMap.needsUpdate = true;

  markAsSharedResource(albedoMap);
  markAsSharedResource(normalMap);
  markAsSharedResource(roughnessMap);

  const bundle = { albedoMap, normalMap, roughnessMap };
  if (headSkinTextureCache.size > 24) headSkinTextureCache.clear();
  headSkinTextureCache.set(cacheKey, bundle);
  return bundle;
}

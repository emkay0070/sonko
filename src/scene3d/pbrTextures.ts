import * as THREE from 'three';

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

  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sy;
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

function configureTexture<T extends THREE.Texture>(
  tex: T,
  maxAnisotropy: number,
  isColor: boolean,
  repeat = true
): T {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  tex.userData.__sharedCacheResource = true;
  tex.needsUpdate = true;
  return tex;
}

function buildNormalFromHeight(
  heights: Float32Array,
  size: number,
  strength: number,
  maxAnisotropy: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hU = heights[ym * size + x];
      const hD = heights[yp * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return configureTexture(tex, maxAnisotropy, false, true);
}

function buildRoughnessFromField(
  field: Float32Array,
  size: number,
  maxAnisotropy: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(field[i] * 255)));
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return configureTexture(tex, maxAnisotropy, false, true);
}

export interface CompoundTextureLibrary {
  murramAlbedo: THREE.CanvasTexture;
  murramNormal: THREE.DataTexture;
  murramRoughness: THREE.DataTexture;
  murramAO: THREE.DataTexture;
  chalkOverlay: THREE.CanvasTexture;
  plasterAlbedo: THREE.CanvasTexture;
  plasterNormal: THREE.DataTexture;
  brickAlbedo: THREE.CanvasTexture;
  brickNormal: THREE.DataTexture;
  brickRoughness: THREE.DataTexture;
  mabatiAlbedo: THREE.CanvasTexture;
  mabatiNormal: THREE.DataTexture;
  mabatiRoughness: THREE.DataTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkNormal: THREE.DataTexture;
  timberAlbedo: THREE.CanvasTexture;
  timberNormal: THREE.DataTexture;
  reedMatAlbedo: THREE.CanvasTexture;
  reedMatNormal: THREE.DataTexture;
  mangoLeafMap: THREE.CanvasTexture;
  bananaLeafMap: THREE.CanvasTexture;
  bananaLeafNormal: THREE.DataTexture;
  bananaLeafRoughness: THREE.DataTexture;
  grassTuftMap: THREE.CanvasTexture;
  grassTuftNormal: THREE.DataTexture;
  grassAlbedo: THREE.CanvasTexture;
  grassNormal: THREE.DataTexture;
  grassRoughness: THREE.DataTexture;
  skinNormal: THREE.DataTexture;
  skinRoughness: THREE.DataTexture;
  hairNormal: THREE.DataTexture;
  cottonNormal: THREE.DataTexture;
  kitengeSkirtAlbedo: THREE.CanvasTexture;
  plaidDressAlbedo: THREE.CanvasTexture;
  redJerseyAlbedo: THREE.CanvasTexture;
  disposeAll: () => void;
}

const compoundTextureCache = new Map<string, CompoundTextureLibrary>();

export function createCompoundTextures(
  maxAnisotropy: number,
  compactMobile = false
): CompoundTextureLibrary {
  const cachedKey = `${Math.min(4, Math.max(1, Math.round(maxAnisotropy)))}_${compactMobile ? 1 : 0}`;
  const cachedLib = compoundTextureCache.get(cachedKey);
  if (cachedLib) {
    return cachedLib;
  }

  const created: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    t.userData.__sharedCacheResource = true;
    created.push(t);
    return t;
  };

  // 1. Ugandan Laterite Red Murram Soil (256x256 on mobile, 512x512 on desktop)
  const mSize = compactMobile ? 256 : 512;
  const mCanvas = document.createElement('canvas');
  mCanvas.width = mSize;
  mCanvas.height = mSize;
  const mCtx = mCanvas.getContext('2d')!;
  const mImg = mCtx.createImageData(mSize, mSize);
  const mHeight = new Float32Array(mSize * mSize);
  const mRough = new Float32Array(mSize * mSize);
  const mAOField = new Float32Array(mSize * mSize);
  const mRng = mulberry32(4102);

  for (let y = 0; y < mSize; y++) {
    const v = y / mSize;
    for (let x = 0; x < mSize; x++) {
      const u = x / mSize;
      const macro = fbmTile(u, v, 4, 3, 11);
      const mid = fbmTile(u, v, 16, 2, 47);
      const grit = smoothNoiseTile(u, v, 96, 93);
      const fine = smoothNoiseTile(u, v, 192, 173);

      // Compacted clay mask (smooth foot-tamped patches) vs looser powdery soil
      const compactMask = Math.max(0, Math.min(1, (0.54 - macro) * 2.4));

      // Subtle hand-swept yard broom striations on dry topsoil
      const sweepWave =
        Math.sin((u * 4.0 + Math.sin(v * Math.PI * 2) * 0.18 + (mid - 0.5) * 0.25) * Math.PI * 26) *
          0.5 +
        0.5;
      const sweep = sweepWave * (1 - compactMask * 0.65) * 0.045;

      // Subtle baked-earth desiccation hairline cracks (softened for painterly stylized realism)
      const crackSignal = Math.abs(fbmTile(u, v, 8, 3, 211) - 0.5);
      const crack = crackSignal < 0.010 ? (0.010 - crackSignal) * 20 : 0;

      const h =
        macro * 0.36 +
        mid * 0.28 +
        grit * 0.16 +
        fine * 0.08 +
        sweep -
        crack * 0.22;

      const idxPix = y * mSize + x;
      mHeight[idxPix] = h;

      // Compacted clay has smoother sheen (0.72-0.80); loose dusty clay & cracks stay matte (0.88-0.96)
      const baseRough = 0.88 - compactMask * 0.14 + (0.5 - mid) * 0.08 + crack * 0.14;
      mRough[idxPix] = Math.min(0.96, Math.max(0.70, baseRough));
      mAOField[idxPix] = Math.max(0.68, 1.0 - crack * 0.24 - (1 - mid) * 0.05);

      // Authentic Ugandan laterite tones: velvety warm terracotta-sienna clay & sunlit ochre dust
      const dustMix = Math.max(0, macro - 0.48) * 1.35;
      const compactedDark = compactMask * 0.22;
      const speckle = (mRng() - 0.5) * 1.5;

      let r = 158 + (mid - 0.5) * 18 + dustMix * 24 - compactedDark * 18 + speckle;
      let g = 76 + (mid - 0.5) * 11 + dustMix * 17 - compactedDark * 12 + speckle * 0.6;
      let b = 43 + (mid - 0.5) * 7 + dustMix * 10 - compactedDark * 8 + speckle * 0.4;

      if (crack > 0.08) {
        const cr = Math.min(0.16, crack * 0.24);
        r *= 1 - cr;
        g *= 1 - cr;
        b *= 1 - cr;
      }

      const idx = idxPix * 4;
      mImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      mImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      mImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      mImg.data[idx + 3] = 255;
    }
  }

  // Stamp 420 soft embedded laterite clods & warm quartz pebbles (avoids busy noisy grit speckle)
  const pebbleTones: Array<[number, number, number, number]> = [
    [112, 54, 34, 0.72],
    [134, 66, 42, 0.74],
    [96, 56, 42, 0.68],
    [166, 138, 114, 0.62],
    [142, 86, 56, 0.76],
  ];

  const mScale = mSize / 512;
  for (let p = 0; p < (compactMobile ? 220 : 420); p++) {
    const cx = mRng() * mSize;
    const cy = mRng() * mSize;
    const tier = p < 70 ? 2 : p < 220 ? 1 : 0;
    const rx =
      (tier === 2
        ? 4.0 + mRng() * 4.4
        : tier === 1
          ? 2.2 + mRng() * 2.2
          : 1.2 + mRng() * 1.2) *
      0.56 *
      mScale;
    const ry = rx * (0.68 + mRng() * 0.42);
    const rot = mRng() * Math.PI;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const [pr, pg, pb, pRough] = pebbleTones[Math.floor(mRng() * pebbleTones.length)];
    const bound = Math.ceil(Math.max(rx + 2.0, ry + 2.0));

    for (let dy = -bound; dy <= bound; dy++) {
      const py = (((Math.floor(cy) + dy) % mSize) + mSize) % mSize;
      for (let dx = -bound; dx <= bound; dx++) {
        const px = (((Math.floor(cx) + dx) % mSize) + mSize) % mSize;
        const lx = dx * cosR + dy * sinR;
        const ly = -dx * sinR + dy * cosR;
        const distNorm = Math.sqrt((lx / rx) * (lx / rx) + (ly / ry) * (ly / ry));
        const pixIdx = py * mSize + px;

        if (distNorm <= 1.0) {
          const dome = Math.sqrt(Math.max(0, 1 - distNorm * distNorm));
          const edgeBlend = (distNorm > 0.6 ? (1 - distNorm) / 0.4 : 1.0) * 0.78;
          mHeight[pixIdx] += dome * (tier === 2 ? 0.36 : tier === 1 ? 0.24 : 0.14);
          mRough[pixIdx] = mRough[pixIdx] * (1 - edgeBlend) + pRough * edgeBlend;
          mAOField[pixIdx] = Math.min(1, mAOField[pixIdx] * (0.9 + dome * 0.14));

          const shade = 0.92 + dome * 0.15;
          const idx = pixIdx * 4;
          mImg.data[idx] = Math.max(
            0,
            Math.min(255, Math.round(mImg.data[idx] * (1 - edgeBlend) + pr * shade * edgeBlend))
          );
          mImg.data[idx + 1] = Math.max(
            0,
            Math.min(255, Math.round(mImg.data[idx + 1] * (1 - edgeBlend) + pg * shade * edgeBlend))
          );
          mImg.data[idx + 2] = Math.max(
            0,
            Math.min(255, Math.round(mImg.data[idx + 2] * (1 - edgeBlend) + pb * shade * edgeBlend))
          );
        } else if (distNorm <= 1.35) {
          const moat = 1 - (distNorm - 1.0) / 0.35;
          mHeight[pixIdx] -= moat * 0.04;
          mAOField[pixIdx] *= 1 - moat * 0.12;
        }
      }
    }
  }

  mCtx.putImageData(mImg, 0, 0);

  const murramAlbedo = track(configureTexture(new THREE.CanvasTexture(mCanvas), maxAnisotropy, true, true));
  const murramNormal = track(buildNormalFromHeight(mHeight, mSize, 2.85, maxAnisotropy));
  const murramRoughness = track(buildRoughnessFromField(mRough, mSize, maxAnisotropy));
  const murramAO = track(buildRoughnessFromField(mAOField, mSize, maxAnisotropy));

  // 2. Hand-Drawn Dusty Chalk Sonko Court Overlay (512x1024 RGBA)
  const chW = 512;
  const chH = 1024;
  const chCanvas = document.createElement('canvas');
  chCanvas.width = chW;
  chCanvas.height = chH;
  const chCtx = chCanvas.getContext('2d')!;
  const chRng = mulberry32(9021);

  const drawChalkStroke = (x1: number, y1: number, x2: number, y2: number, width = 9) => {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(12, Math.floor(dist / 2.2));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      // Subtle hand tremor
      const wobbleX = (Math.sin(t * 21 + x1 * 0.1) + (chRng() - 0.5) * 0.8) * 1.5;
      const wobbleY = (Math.cos(t * 17 + y1 * 0.1) + (chRng() - 0.5) * 0.8) * 1.5;
      const px = x1 + (x2 - x1) * t + wobbleX;
      const py = y1 + (y2 - y1) * t + wobbleY;

      // Occasional foot-scuffed chalk breaks so lines feel played-on
      const scuff = Math.sin(t * 13 + x1 * 0.05) * Math.cos(t * 7 + y2 * 0.04);
      const alpha = scuff > 0.68 ? 0.14 : 0.58 + chRng() * 0.34;
      const rad = width * (0.42 + chRng() * 0.25);

      chCtx.fillStyle = `rgba(244, 236, 222, ${alpha.toFixed(3)})`;
      chCtx.beginPath();
      chCtx.arc(px, py, rad, 0, Math.PI * 2);
      chCtx.fill();

      // Powdery dust halo beside main chalk stroke
      if (chRng() > 0.45) {
        chCtx.fillStyle = `rgba(238, 226, 206, ${(alpha * 0.28).toFixed(3)})`;
        chCtx.beginPath();
        chCtx.arc(
          px + (chRng() - 0.5) * width * 1.3,
          py + (chRng() - 0.5) * width * 1.3,
          rad * 0.55,
          0,
          Math.PI * 2
        );
        chCtx.fill();
      }
    }
  };

  const drawChalkBox = (x: number, y: number, w: number, h: number, label: string) => {
    drawChalkStroke(x, y, x + w, y);
    drawChalkStroke(x + w, y, x + w, y + h);
    drawChalkStroke(x + w, y + h, x, y + h);
    drawChalkStroke(x, y + h, x, y);

    // Chalk numeral inside box (rough chalk brush feel)
    chCtx.save();
    chCtx.font = 'bold 46px Georgia, serif';
    chCtx.textAlign = 'center';
    chCtx.textBaseline = 'middle';
    chCtx.fillStyle = 'rgba(242, 232, 216, 0.54)';
    chCtx.fillText(label, x + w * 0.5, y + h * 0.52);
    chCtx.restore();
  };

  // Classic 10-square Ugandan Sonko layout from bottom (Square 1) up to Ewaaka (10)
  const sqW = 148;
  const sqH = 104;
  const cx = chW * 0.5;
  const baseBottom = chH - 54;
  const yRow = (r: number) => baseBottom - (r + 1) * sqH;

  drawChalkBox(cx - sqW * 0.5, yRow(0), sqW, sqH, '1');
  drawChalkBox(cx - sqW * 0.5, yRow(1), sqW, sqH, '2');
  drawChalkBox(cx - sqW * 0.5, yRow(2), sqW, sqH, '3');
  drawChalkBox(cx - sqW, yRow(3), sqW, sqH, '4');
  drawChalkBox(cx, yRow(3), sqW, sqH, '5');
  drawChalkBox(cx - sqW * 0.5, yRow(4), sqW, sqH, '6');
  drawChalkBox(cx - sqW, yRow(5), sqW, sqH, '7');
  drawChalkBox(cx, yRow(5), sqW, sqH, '8');
  drawChalkBox(cx - sqW * 0.5, yRow(6), sqW, sqH, '9');

  // Ewaaka (10) rounded top arch
  const homeY = yRow(7);
  drawChalkBox(cx - sqW * 0.78, homeY, sqW * 1.56, sqH, '10');
  // Subtle rounded chalk semi-circle crown above 10
  const crownSteps = 36;
  for (let i = 0; i < crownSteps; i++) {
    const a1 = Math.PI + (i / crownSteps) * Math.PI;
    const a2 = Math.PI + ((i + 1) / crownSteps) * Math.PI;
    const rx = sqW * 0.78;
    const ry = 38;
    drawChalkStroke(
      cx + Math.cos(a1) * rx,
      homeY + Math.sin(a1) * ry,
      cx + Math.cos(a2) * rx,
      homeY + Math.sin(a2) * ry,
      7
    );
  }

  const chalkOverlay = track(
    configureTexture(new THREE.CanvasTexture(chCanvas), maxAnisotropy, true, false)
  );

  // 3. Village Homestead Soft Limewash Plaster (256x256 seamless — 4x faster startup)
  const pSize = 256;
  const pCanvas = document.createElement('canvas');
  pCanvas.width = pSize;
  pCanvas.height = pSize;
  const pCtx = pCanvas.getContext('2d')!;
  const pImg = pCtx.createImageData(pSize, pSize);
  const pHeight = new Float32Array(pSize * pSize);

  for (let y = 0; y < pSize; y++) {
    const v = y / pSize;
    for (let x = 0; x < pSize; x++) {
      const u = x / pSize;
      const stucco = fbmTile(u, v, 10, 4, 501);
      const broadWash = fbmTile(u, v, 4, 2, 541);
      const streak = smoothNoiseTile(u * 2.0, v * 0.45, 6, 513);
      const fine = smoothNoiseTile(u, v, 48, 521);

      pHeight[y * pSize + x] = stucco * 0.72 + fine * 0.28;

      // Soft, warm sun-baked sand-cream limewash plaster with subtle painterly patina
      const r = 228 + (stucco - 0.5) * 16 + (broadWash - 0.5) * 11 - streak * 7;
      const g = 206 + (stucco - 0.5) * 15 + (broadWash - 0.5) * 10 - streak * 8;
      const b = 174 + (stucco - 0.5) * 14 + (broadWash - 0.5) * 9 - streak * 8;

      const idx = (y * pSize + x) * 4;
      pImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      pImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      pImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      pImg.data[idx + 3] = 255;
    }
  }
  pCtx.putImageData(pImg, 0, 0);
  const plasterAlbedo = track(
    configureTexture(new THREE.CanvasTexture(pCanvas), maxAnisotropy, true, true)
  );
  const plasterNormal = track(buildNormalFromHeight(pHeight, pSize, 1.45, maxAnisotropy));

  // 4. Kiln-Fired Ugandan Clay Brick Compound Wall (256x256 on mobile, 512x512 on desktop)
  const bSize = compactMobile ? 256 : 512;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = bSize;
  bCanvas.height = bSize;
  const bCtx = bCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(bSize, bSize);
  const bHeight = new Float32Array(bSize * bSize);
  const bRough = new Float32Array(bSize * bSize);

  const brickRows = 12;
  const brickCols = 6;
  const rowH = bSize / brickRows;
  const colW = bSize / brickCols;
  const mortarPx = compactMobile ? 3 : 5;

  for (let y = 0; y < bSize; y++) {
    const row = Math.floor(y / rowH);
    const localY = y - row * rowH;
    const isHorizMortar = localY < mortarPx * 0.5 || localY > rowH - mortarPx * 0.5;
    const stagger = (row % 2) * (colW * 0.5);

    for (let x = 0; x < bSize; x++) {
      const sx = (x + stagger) % bSize;
      const col = Math.floor(sx / colW);
      const localX = sx - col * colW;
      const isVertMortar = localX < mortarPx * 0.5 || localX > colW - mortarPx * 0.5;
      const u = x / bSize;
      const v = y / bSize;
      const grit = fbmTile(u, v, 24, 3, 601);

      const idx = (y * bSize + x) * 4;
      if (isHorizMortar || isVertMortar) {
        // Warm sandy-buff lime mortar
        bHeight[y * bSize + x] = 0.16 + grit * 0.14;
        bRough[y * bSize + x] = 0.94;
        const m = 176 + (grit - 0.5) * 26;
        bImg.data[idx] = Math.max(0, Math.min(255, Math.round(m)));
        bImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(m - 14)));
        bImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(m - 32)));
        bImg.data[idx + 3] = 255;
      } else {
        // Kiln-fired handmade terracotta brick with warm animated-film tone harmony
        const bh = hash2D(col, row, 16, 619);
        const kilnDark = bh > 0.85 ? 0.84 : bh < 0.16 ? 1.07 : 0.97;
        bHeight[y * bSize + x] = 0.68 + grit * 0.32;
        bRough[y * bSize + x] = 0.84 + (grit - 0.5) * 0.1;

        const r = (164 + (bh - 0.5) * 20 + (grit - 0.5) * 16) * kilnDark;
        const g = (78 + (bh - 0.5) * 11 + (grit - 0.5) * 11) * kilnDark;
        const b = (48 + (bh - 0.5) * 8 + (grit - 0.5) * 9) * kilnDark;
        bImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
        bImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
        bImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
        bImg.data[idx + 3] = 255;
      }
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  const brickAlbedo = track(
    configureTexture(new THREE.CanvasTexture(bCanvas), maxAnisotropy, true, true)
  );
  const brickNormal = track(buildNormalFromHeight(bHeight, bSize, 3.0, maxAnisotropy));
  const brickRoughness = track(buildRoughnessFromField(bRough, bSize, maxAnisotropy));

  // 5. Corrugated Galvanized Mabati Iron Roof Sheet (256x256 sinusoidal normal + oxidized patina)
  const rSize = 256;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = rSize;
  rCanvas.height = rSize;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(rSize, rSize);
  const rHeight = new Float32Array(rSize * rSize);
  const rRough = new Float32Array(rSize * rSize);

  const ridges = 18;
  for (let y = 0; y < rSize; y++) {
    const v = y / rSize;
    for (let x = 0; x < rSize; x++) {
      const u = x / rSize;
      const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * ridges);
      const streak = fbmTile(u * 2, v * 0.4, 8, 3, 701);
      const rustMask = Math.max(0, fbmTile(u, v, 7, 3, 733) - 0.64) * 2.1;
      const sheetSeam = Math.abs(v - 0.5) < 0.012 ? 1 : 0;

      rHeight[y * rSize + x] = wave * 0.85 + (streak - 0.5) * 0.06 - sheetSeam * 0.1;
      rRough[y * rSize + x] = Math.min(0.88, 0.36 + rustMask * 0.42 + (1 - wave) * 0.08);

      // Sun-weathered zinc-grey steel + soft terracotta-rust patina in valleys & seams
      let r = 158 + wave * 24 - (streak - 0.5) * 18;
      let g = 160 + wave * 24 - (streak - 0.5) * 18;
      let b = 162 + wave * 24 - (streak - 0.5) * 16;

      if (rustMask > 0.05 || sheetSeam) {
        const rm = Math.min(0.7, rustMask + sheetSeam * 0.35);
        r = r * (1 - rm) + 132 * rm;
        g = g * (1 - rm) + 76 * rm;
        b = b * (1 - rm) + 52 * rm;
      }

      const idx = (y * rSize + x) * 4;
      rImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      rImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      rImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      rImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  const mabatiAlbedo = track(
    configureTexture(new THREE.CanvasTexture(rCanvas), maxAnisotropy, true, true)
  );
  const mabatiNormal = track(buildNormalFromHeight(rHeight, rSize, 3.2, maxAnisotropy));
  const mabatiRoughness = track(buildRoughnessFromField(rRough, rSize, maxAnisotropy));

  // 6. Mango Tree Fissured Bark (256x256)
  const kSize = 256;
  const kCanvas = document.createElement('canvas');
  kCanvas.width = kSize;
  kCanvas.height = kSize;
  const kCtx = kCanvas.getContext('2d')!;
  const kImg = kCtx.createImageData(kSize, kSize);
  const kHeight = new Float32Array(kSize * kSize);

  for (let y = 0; y < kSize; y++) {
    const v = y / kSize;
    for (let x = 0; x < kSize; x++) {
      const u = x / kSize;
      const furrow = fbmTile(u * 2.4, v * 0.45, 10, 4, 809);
      const ridge = Math.sin(u * 46 + furrow * 5.2) * 0.5 + 0.5;
      const lichen = Math.max(0, fbmTile(u, v, 8, 3, 827) - 0.64) * 2.5;
      kHeight[y * kSize + x] = ridge * 0.65 + furrow * 0.35;

      let r = 68 + ridge * 30 + furrow * 20;
      let g = 55 + ridge * 24 + furrow * 16;
      let b = 45 + ridge * 18 + furrow * 12;

      if (lichen > 0.1) {
        const lm = Math.min(0.65, lichen * 0.7);
        r = r * (1 - lm) + 124 * lm;
        g = g * (1 - lm) + 132 * lm;
        b = b * (1 - lm) + 98 * lm;
      }

      const idx = (y * kSize + x) * 4;
      kImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      kImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      kImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      kImg.data[idx + 3] = 255;
    }
  }
  kCtx.putImageData(kImg, 0, 0);
  const barkAlbedo = track(
    configureTexture(new THREE.CanvasTexture(kCanvas), maxAnisotropy, true, true)
  );
  const barkNormal = track(buildNormalFromHeight(kHeight, kSize, 4.6, maxAnisotropy));

  // 7. Weathered Hardwood Timber (256x256)
  const tSize = 256;
  const tCanvas = document.createElement('canvas');
  tCanvas.width = tSize;
  tCanvas.height = tSize;
  const tCtx = tCanvas.getContext('2d')!;
  const tImg = tCtx.createImageData(tSize, tSize);
  const tHeight = new Float32Array(tSize * tSize);

  for (let y = 0; y < tSize; y++) {
    const v = y / tSize;
    for (let x = 0; x < tSize; x++) {
      const u = x / tSize;
      const grain = smoothNoiseTile(u * 3.2, v * 0.2, 12, 901);
      const ring = 0.5 + 0.5 * Math.sin((u * 36 + grain * 4.5) * Math.PI);
      tHeight[y * tSize + x] = ring * 0.5 + grain * 0.5;

      const r = 104 + ring * 24 + (grain - 0.5) * 18;
      const g = 69 + ring * 18 + (grain - 0.5) * 14;
      const b = 45 + ring * 12 + (grain - 0.5) * 10;

      const idx = (y * tSize + x) * 4;
      tImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      tImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      tImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      tImg.data[idx + 3] = 255;
    }
  }
  tCtx.putImageData(tImg, 0, 0);
  const timberAlbedo = track(
    configureTexture(new THREE.CanvasTexture(tCanvas), maxAnisotropy, true, true)
  );
  const timberNormal = track(buildNormalFromHeight(tHeight, tSize, 2.4, maxAnisotropy));

  // 8. Woven Papyrus Reed Veranda Mat (256x256 on mobile, 512x512 on desktop)
  const rmSize = compactMobile ? 256 : 512;
  const rmScale = rmSize / 512;
  const rmCanvas = document.createElement('canvas');
  rmCanvas.width = rmSize;
  rmCanvas.height = rmSize;
  const rmCtx = rmCanvas.getContext('2d')!;
  if (rmScale !== 1) rmCtx.scale(rmScale, rmScale);
  rmCtx.fillStyle = '#b9965c';
  rmCtx.fillRect(0, 0, 512, 512);
  const rmRng = mulberry32(951);
  for (let y = 0; y < 512; y += 8) {
    const tone = 165 + Math.round((rmRng() - 0.5) * 28);
    rmCtx.fillStyle = `rgb(${tone}, ${Math.round(tone * 0.81)}, ${Math.round(tone * 0.5)})`;
    rmCtx.fillRect(0, y, 512, 6);
    rmCtx.fillStyle = 'rgba(72, 46, 22, 0.25)';
    rmCtx.fillRect(0, y + 6, 512, 2);
  }
  for (let x = 24; x < 512; x += 64) {
    rmCtx.fillStyle = 'rgba(84, 52, 24, 0.42)';
    rmCtx.fillRect(x, 0, 3, 512);
  }
  // Subtle geometric Ugandan border band
  rmCtx.fillStyle = '#7b281c';
  rmCtx.fillRect(0, 14, 512, 18);
  rmCtx.fillRect(0, 512 - 32, 512, 18);
  const reedMatAlbedo = track(
    configureTexture(new THREE.CanvasTexture(rmCanvas), maxAnisotropy, true, true)
  );

  // Matching woven papyrus reed slat normal map
  const rmHeight = new Float32Array(rmSize * rmSize);
  const rmStep = Math.max(2, Math.round(8 * rmScale));
  const rmReedFill = Math.max(1, Math.round(6 * rmScale));
  const rmStitchPeriod = Math.max(8, Math.round(64 * rmScale));
  const rmStitchOff = Math.round(40 * rmScale);
  const rmStitchW = Math.max(1, Math.round(3 * rmScale));
  for (let y = 0; y < rmSize; y++) {
    const reedSlot = y % rmStep;
    const reedDome = reedSlot < rmReedFill ? Math.sin((reedSlot / rmReedFill) * Math.PI) * 0.72 : 0.08;
    for (let x = 0; x < rmSize; x++) {
      const stitch = (x + rmStitchOff) % rmStitchPeriod < rmStitchW ? 0.25 : 0;
      const micro = smoothNoiseTile(x / rmSize, y / rmSize, 48, 959) * 0.14;
      rmHeight[y * rmSize + x] = reedDome + stitch + micro;
    }
  }
  const reedMatNormal = track(buildNormalFromHeight(rmHeight, rmSize, 3.2, maxAnisotropy));

  // 9. Stylized Animated-Film Mango Canopy Puff (256x256 alpha cutout — 40 shingled overlapping leaves)
  const mlCanvas = document.createElement('canvas');
  mlCanvas.width = 256;
  mlCanvas.height = 256;
  const mlCtx = mlCanvas.getContext('2d')!;
  mlCtx.clearRect(0, 0, 256, 256);

  const drawMangoLeaf = (
    cx: number,
    cy: number,
    angle: number,
    len: number,
    wid: number,
    shadeStart: string,
    shadeEnd: string,
    tipColor: string,
    midribColor: string
  ) => {
    mlCtx.save();
    mlCtx.translate(cx, cy);
    mlCtx.rotate(angle);
    const grad = mlCtx.createLinearGradient(0, -len * 0.45, 0, len * 0.45);
    grad.addColorStop(0, shadeStart);
    grad.addColorStop(0.58, shadeEnd);
    grad.addColorStop(1, tipColor);
    mlCtx.fillStyle = grad;
    mlCtx.beginPath();
    mlCtx.moveTo(0, -len * 0.5);
    mlCtx.bezierCurveTo(wid * 0.92, -len * 0.24, wid * 0.88, len * 0.24, 0, len * 0.52);
    mlCtx.bezierCurveTo(-wid * 0.88, len * 0.24, -wid * 0.92, -len * 0.24, 0, -len * 0.5);
    mlCtx.closePath();
    mlCtx.fill();

    // Soft central vein & warm leaf rib
    mlCtx.strokeStyle = midribColor;
    mlCtx.lineWidth = 1.3;
    mlCtx.beginPath();
    mlCtx.moveTo(0, -len * 0.42);
    mlCtx.lineTo(0, len * 0.42);
    mlCtx.stroke();
    mlCtx.restore();
  };

  // Shingle 42 lush sculpted mango leaves from deep shadowed center outward to sunlit scalloped edges
  const mlRng = mulberry32(4821);
  for (let i = 0; i < 42; i++) {
    const ringT = i / 41;
    const rad = Math.sqrt(ringT) * 76;
    const angPos = i * 2.39996 + (mlRng() - 0.5) * 0.35; // golden-angle spiral distribution
    const lx = 128 + Math.cos(angPos) * rad;
    const ly = 128 + Math.sin(angPos) * rad;
    const leafAng = angPos + Math.PI * 0.5 + (mlRng() - 0.5) * 0.8;
    const len = 54 + (1 - ringT * 0.35) * 28 + mlRng() * 14;
    const wid = len * (0.40 + mlRng() * 0.14);

    if (ringT < 0.34) {
      drawMangoLeaf(lx, ly, leafAng, len, wid, '#1e4214', '#2e5c1b', '#417424', 'rgba(120, 165, 62, 0.35)');
    } else if (ringT < 0.72) {
      drawMangoLeaf(lx, ly, leafAng, len, wid, '#285419', '#487b26', '#6ca134', 'rgba(155, 198, 78, 0.42)');
    } else {
      drawMangoLeaf(lx, ly, leafAng, len, wid, '#34661e', '#5b922e', '#86ba3e', 'rgba(182, 222, 92, 0.48)');
    }
  }

  const mangoLeafMap = track(
    configureTexture(new THREE.CanvasTexture(mlCanvas), maxAnisotropy, true, false)
  );

  // 10. Broad East African Banana Leaf with lush emerald-to-chartreuse warmth & subtle wind notches (256x256 RGBA)
  const blCanvas = document.createElement('canvas');
  blCanvas.width = 256;
  blCanvas.height = 256;
  const blCtx = blCanvas.getContext('2d')!;
  blCtx.clearRect(0, 0, 256, 256);

  const blGrad = blCtx.createLinearGradient(0, 256, 256, 0);
  blGrad.addColorStop(0, '#366f20');
  blGrad.addColorStop(0.5, '#59942d');
  blGrad.addColorStop(1, '#8bc13d');
  blCtx.fillStyle = blGrad;

  blCtx.beginPath();
  blCtx.moveTo(128, 252);
  blCtx.bezierCurveTo(30, 202, 16, 89, 118, 7);
  blCtx.lineTo(138, 7);
  blCtx.bezierCurveTo(240, 89, 226, 202, 128, 252);
  blCtx.closePath();
  blCtx.fill();

  // Central thick warm chartreuse midrib
  blCtx.strokeStyle = '#b4d05c';
  blCtx.lineWidth = 6;
  blCtx.beginPath();
  blCtx.moveTo(128, 254);
  blCtx.lineTo(128, 9);
  blCtx.stroke();

  // Parallel veins + gentle narrow curved wind slits along leaf margin
  blCtx.strokeStyle = 'rgba(170, 208, 86, 0.42)';
  blCtx.lineWidth = 1.2;
  for (let y = 25; y < 235; y += 9) {
    blCtx.beginPath();
    blCtx.moveTo(128, y);
    blCtx.lineTo(24, y - 7);
    blCtx.moveTo(128, y);
    blCtx.lineTo(232, y - 7);
    blCtx.stroke();
  }
  blCtx.save();
  blCtx.globalCompositeOperation = 'destination-out';
  const splits = [
    [22, 67, 86, 74],
    [16, 129, 78, 134],
    [234, 89, 170, 96],
    [228, 163, 174, 169],
  ];
  for (const [x1, y1, x2, y2] of splits) {
    blCtx.beginPath();
    blCtx.moveTo(x1, y1 - 1.3);
    blCtx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.5 - 1.8, x2, y2);
    blCtx.quadraticCurveTo((x1 + x2) * 0.5, (y1 + y2) * 0.5 + 1.8, x1, y1 + 1.8);
    blCtx.closePath();
    blCtx.fill();
  }
  blCtx.restore();

  const bananaLeafMap = track(
    configureTexture(new THREE.CanvasTexture(blCanvas), maxAnisotropy, true, false)
  );

  // Normal & waxy cuticle roughness maps for Banana Leaf (256x256 matching bananaLeafMap)
  const blW = 256;
  const blH = 256;
  const blHeight = new Float32Array(blW * blH);
  const blRough = new Float32Array(blW * blH);
  for (let y = 0; y < blH; y++) {
    const v = y / blH;
    for (let x = 0; x < blW; x++) {
      const u = x / blW;
      const dxMid = Math.abs(u - 0.5);
      const midrib = Math.exp(-(dxMid * dxMid) / 0.00085) * 0.85;
      const veinCoord = v * 32 - dxMid * 3.5;
      const vein = Math.pow(Math.abs(Math.sin(veinCoord * Math.PI)), 10) * 0.22;
      const ripple = smoothNoiseTile(u, v, 18, 991) * 0.12;
      blHeight[y * blW + x] = midrib + vein + ripple;
      // Waxy glossy tropical leaf blade (0.38–0.52), matte midrib (0.64)
      blRough[y * blW + x] = Math.min(0.68, 0.39 + ripple * 0.65 + midrib * 0.22);
    }
  }
  const blNormData = new Uint8Array(blW * blH * 4);
  for (let y = 0; y < blH; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(blH - 1, y + 1);
    for (let x = 0; x < blW; x++) {
      const xm = Math.max(0, x - 1);
      const xp = Math.min(blW - 1, x + 1);
      const dx = (blHeight[y * blW + xm] - blHeight[y * blW + xp]) * 3.2;
      const dy = (blHeight[ym * blW + x] - blHeight[yp * blW + x]) * 3.2;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (y * blW + x) * 4;
      blNormData[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      blNormData[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      blNormData[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      blNormData[idx + 3] = 255;
    }
  }
  const blNormTex = new THREE.DataTexture(blNormData, blW, blH, THREE.RGBAFormat);
  blNormTex.generateMipmaps = true;
  blNormTex.minFilter = THREE.LinearMipmapLinearFilter;
  blNormTex.magFilter = THREE.LinearFilter;
  const bananaLeafNormal = track(configureTexture(blNormTex, maxAnisotropy, false, false));

  const blRoughData = new Uint8Array(blW * blH * 4);
  for (let i = 0; i < blW * blH; i++) {
    const val = Math.max(0, Math.min(255, Math.round(blRough[i] * 255)));
    blRoughData[i * 4] = val;
    blRoughData[i * 4 + 1] = val;
    blRoughData[i * 4 + 2] = val;
    blRoughData[i * 4 + 3] = 255;
  }
  const blRoughTex = new THREE.DataTexture(blRoughData, blW, blH, THREE.RGBAFormat);
  blRoughTex.generateMipmaps = true;
  blRoughTex.minFilter = THREE.LinearMipmapLinearFilter;
  blRoughTex.magFilter = THREE.LinearFilter;
  const bananaLeafRoughness = track(configureTexture(blRoughTex, maxAnisotropy, false, false));

  // 11. Ugandan Savannah / Compound Edge Grass Tuft (256x256 RGBA)
  const grCanvas = document.createElement('canvas');
  grCanvas.width = 256;
  grCanvas.height = 256;
  const grCtx = grCanvas.getContext('2d')!;
  grCtx.clearRect(0, 0, 256, 256);
  const grRng = mulberry32(7731);
  for (let i = 0; i < 42; i++) {
    const bx = 42 + grRng() * 172;
    const h = 110 + grRng() * 120;
    const lean = (grRng() - 0.5) * 95;
    const isDry = grRng() > 0.56;
    const gr = grCtx.createLinearGradient(bx, 256, bx + lean, 256 - h);
    gr.addColorStop(0, isDry ? '#5e4b2b' : '#3a4f23');
    gr.addColorStop(1, isDry ? '#bfa15c' : '#6f873a');
    grCtx.strokeStyle = gr;
    grCtx.lineWidth = 3 + grRng() * 3.5;
    grCtx.lineCap = 'round';
    grCtx.beginPath();
    grCtx.moveTo(bx, 255);
    grCtx.quadraticCurveTo(bx + lean * 0.35, 256 - h * 0.55, bx + lean, 256 - h);
    grCtx.stroke();
  }
  const grassTuftMap = track(
    configureTexture(new THREE.CanvasTexture(grCanvas), maxAnisotropy, true, false)
  );
  const grPix = grCtx.getImageData(0, 0, 256, 256).data;
  const grHeight = new Float32Array(256 * 256);
  for (let i = 0; i < 256 * 256; i++) {
    const a = grPix[i * 4 + 3] / 255;
    const lum = (grPix[i * 4] * 0.3 + grPix[i * 4 + 1] * 0.59 + grPix[i * 4 + 2] * 0.11) / 255;
    grHeight[i] = a * (0.4 + lum * 0.6);
  }
  const grassTuftNormal = track(buildNormalFromHeight(grHeight, 256, 2.8, maxAnisotropy));

  // 11B. Seamless Lush Emerald Turf PBR Set (256x256 on mobile, 512x512 on desktop)
  const tgSize = compactMobile ? 256 : 512;
  const tgScale = tgSize / 512;
  const tgCanvas = document.createElement('canvas');
  tgCanvas.width = tgSize;
  tgCanvas.height = tgSize;
  const tgCtx = tgCanvas.getContext('2d')!;
  const tgImg = tgCtx.createImageData(tgSize, tgSize);
  const tgHeight = new Float32Array(tgSize * tgSize);
  const tgRough = new Float32Array(tgSize * tgSize);
  const tgRng = mulberry32(8821);

  for (let y = 0; y < tgSize; y++) {
    const v = y / tgSize;
    for (let x = 0; x < tgSize; x++) {
      const u = x / tgSize;
      const macro = fbmTile(u, v, 4, 3, 503);
      const clump = fbmTile(u, v, 12, 3, 541);
      const weaveA = smoothNoiseTile(u * 2.0, v * 0.85, 48, 577);
      const weaveB = smoothNoiseTile(u * 0.85, v * 2.0, 48, 613);
      const warmSun = fbmTile(u, v, 8, 2, 647);

      const blade = weaveA * 0.52 + weaveB * 0.48;
      const sunPatch = Math.max(0, Math.min(1, (warmSun - 0.52) * 2.2));

      const idxPix = y * tgSize + x;
      tgHeight[idxPix] = clump * 0.36 + blade * 0.46 + macro * 0.18;
      tgRough[idxPix] = THREE.MathUtils.clamp(0.82 + sunPatch * 0.05 + (1 - blade) * 0.06, 0.74, 0.94);

      const microJitter = (tgRng() - 0.5) * 1.4;
      // Plush emerald-to-chartreuse stylized lawn turf harmonized directly with 3D grass clumps
      const r = 48 + macro * 18 + clump * 22 + blade * 16 + sunPatch * 22 + microJitter;
      const g = 98 + macro * 22 + clump * 28 + blade * 20 + sunPatch * 18 + microJitter;
      const b = 26 + macro * 9 + clump * 11 + blade * 7 + sunPatch * 6 + microJitter * 0.5;

      const idx = idxPix * 4;
      tgImg.data[idx] = Math.max(0, Math.min(255, Math.round(r)));
      tgImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      tgImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      tgImg.data[idx + 3] = 255;
    }
  }
  tgCtx.putImageData(tgImg, 0, 0);

  // Overdraw soft painterly emerald & sunlit chartreuse blade strokes for plush ground depth
  for (let i = 0; i < (compactMobile ? 320 : 650); i++) {
    const bx = tgRng() * tgSize;
    const by = tgRng() * tgSize;
    const len = (7 + tgRng() * 11) * tgScale;
    const ang = tgRng() * Math.PI * 2;
    const sunlit = tgRng() > 0.64;
    tgCtx.strokeStyle = sunlit
      ? 'rgba(138, 188, 60, 0.34)'
      : tgRng() > 0.38
        ? 'rgba(84, 146, 44, 0.32)'
        : 'rgba(38, 76, 20, 0.28)';
    tgCtx.lineWidth = Math.max(0.8, (1.3 + tgRng() * 1.2) * tgScale);
    const dx = Math.cos(ang) * len;
    const dy = Math.sin(ang) * len;
    for (const ox of [-tgSize, 0, tgSize]) {
      for (const oy of [-tgSize, 0, tgSize]) {
        if (bx + ox < -16 || bx + ox > tgSize + 16 || by + oy < -16 || by + oy > tgSize + 16) continue;
        tgCtx.beginPath();
        tgCtx.moveTo(bx + ox, by + oy);
        tgCtx.lineTo(bx + ox + dx, by + oy + dy);
        tgCtx.stroke();
      }
    }
  }

  const grassAlbedo = track(
    configureTexture(new THREE.CanvasTexture(tgCanvas), maxAnisotropy, true, true)
  );
  const grassNormal = track(buildNormalFromHeight(tgHeight, tgSize, 1.35, maxAnisotropy));
  const grassRoughness = track(buildRoughnessFromField(tgRough, tgSize, maxAnisotropy));

  // 12. Anatomical 256x256 Body Skin Micro-Pore Normal & Roughness Maps (matches HeadSkin neck seam = 0.62)
  const skSize = 256;
  const skHeight = new Float32Array(skSize * skSize);
  const skRough = new Float32Array(skSize * skSize);

  for (let y = 0; y < skSize; y++) {
    const v = y / skSize;
    const collarCalm = 1 - THREE.MathUtils.smoothstep(v, 0.40, 0.56);
    for (let x = 0; x < skSize; x++) {
      const u = x / skSize;
      const poreFine = smoothNoiseTile(u, v, 140, 1201);
      const poreMid = smoothNoiseTile(u, v, 72, 1217);
      const microCrease = smoothNoiseTile(u * 1.4, v * 0.7, 36, 1229);
      const cell = smoothNoiseTile(u, v, 18, 1237);

      const heightVal = poreFine * 0.36 + poreMid * 0.28 + microCrease * 0.22 + cell * 0.14;
      const roughRaw = 0.58 + cell * 0.06 + (1 - poreMid) * 0.05;
      const roughVal = THREE.MathUtils.lerp(0.62, roughRaw, collarCalm);

      const idxPix = y * skSize + x;
      skHeight[idxPix] = THREE.MathUtils.lerp(0.5, heightVal, 0.35 + 0.65 * collarCalm);
      skRough[idxPix] = Math.max(0.48, Math.min(0.72, roughVal));
    }
  }
  const skinNormal = track(buildNormalFromHeight(skHeight, skSize, 1.55, maxAnisotropy));
  const skinRoughness = track(buildRoughnessFromField(skRough, skSize, maxAnisotropy));

  // 13. Natural Type-4 Tightly Coiled Hair Normal Map (256x256 seamless)
  const hrSize = 256;
  const hrHeight = new Float32Array(hrSize * hrSize);
  for (let y = 0; y < hrSize; y++) {
    const v = y / hrSize;
    for (let x = 0; x < hrSize; x++) {
      const u = x / hrSize;
      const coilX = Math.sin(u * Math.PI * 52 + smoothNoiseTile(u, v, 24, 1301) * 4.5);
      const coilY = Math.cos(v * Math.PI * 52 + smoothNoiseTile(u, v, 24, 1319) * 4.5);
      const tuft = fbmTile(u, v, 32, 3, 1361);
      hrHeight[y * hrSize + x] = (coilX * coilY * 0.5 + 0.5) * 0.6 + tuft * 0.4;
    }
  }
  const hairNormal = track(buildNormalFromHeight(hrHeight, hrSize, 4.2, maxAnisotropy));

  // 14. Woven Cotton / Twill Normal Map (256x256 seamless)
  const ctSize = 256;
  const ctHeight = new Float32Array(ctSize * ctSize);
  for (let y = 0; y < ctSize; y++) {
    const v = y / ctSize;
    for (let x = 0; x < ctSize; x++) {
      const u = x / ctSize;
      const warp = Math.sin(u * Math.PI * 128) * 0.5 + 0.5;
      const weft = Math.sin(v * Math.PI * 128 + ((x + y) % 4) * 0.45) * 0.5 + 0.5;
      const slub = smoothNoiseTile(u, v, 16, 1409);
      ctHeight[y * ctSize + x] = warp * 0.42 + weft * 0.42 + slub * 0.16;
    }
  }
  const cottonNormal = track(buildNormalFromHeight(ctHeight, ctSize, 2.4, maxAnisotropy));

  // 15. East African Wax-Print Kitenge Skirt Fabric (256x256 on mobile, 512x512 on desktop)
  const ktSize = compactMobile ? 256 : 512;
  const fabricScale = ktSize / 512;
  const ktCanvas = document.createElement('canvas');
  ktCanvas.width = ktSize;
  ktCanvas.height = ktSize;
  const ktCtx = ktCanvas.getContext('2d')!;
  if (fabricScale !== 1) ktCtx.scale(fabricScale, fabricScale);
  ktCtx.fillStyle = '#8b2419';
  ktCtx.fillRect(0, 0, 512, 512);
  const ktRng = mulberry32(1501);
  // Concentric sunburst Kitenge medallions & warm ochre/indigo geometry
  for (let gy = 64; gy < 512; gy += 128) {
    for (let gx = 64; gx < 512; gx += 128) {
      ktCtx.strokeStyle = '#e8a832';
      ktCtx.lineWidth = 6;
      ktCtx.beginPath();
      ktCtx.arc(gx, gy, 44, 0, Math.PI * 2);
      ktCtx.stroke();

      ktCtx.fillStyle = '#172b45';
      ktCtx.beginPath();
      ktCtx.arc(gx, gy, 24, 0, Math.PI * 2);
      ktCtx.fill();

      ktCtx.fillStyle = '#f2dec0';
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        ktCtx.beginPath();
        ktCtx.arc(gx + Math.cos(a) * 34, gy + Math.sin(a) * 34, 4.5, 0, Math.PI * 2);
        ktCtx.fill();
      }
    }
  }
  // Subtle wax crackle & sun-fade cotton wear
  for (let i = 0; i < (compactMobile ? 300 : 600); i++) {
    ktCtx.fillStyle = ktRng() > 0.5 ? 'rgba(255,235,205,0.06)' : 'rgba(25,10,5,0.07)';
    ktCtx.fillRect(ktRng() * 512, ktRng() * 512, 2 + ktRng() * 4, 2 + ktRng() * 4);
  }
  const kitengeSkirtAlbedo = track(
    configureTexture(new THREE.CanvasTexture(ktCanvas), maxAnisotropy, true, true)
  );

  // 16. Kampala Primary School Plaid Pinafore Dress
  const plSize = ktSize;
  const plCanvas = document.createElement('canvas');
  plCanvas.width = plSize;
  plCanvas.height = plSize;
  const plCtx = plCanvas.getContext('2d')!;
  if (fabricScale !== 1) plCtx.scale(fabricScale, fabricScale);
  plCtx.fillStyle = '#1c3554';
  plCtx.fillRect(0, 0, 512, 512);
  for (let p = 0; p < 512; p += 64) {
    plCtx.fillStyle = 'rgba(22, 102, 74, 0.42)';
    plCtx.fillRect(p, 0, 26, 512);
    plCtx.fillRect(0, p, 512, 26);
    plCtx.fillStyle = 'rgba(228, 178, 56, 0.65)';
    plCtx.fillRect(p + 34, 0, 4, 512);
    plCtx.fillRect(0, p + 34, 512, 4);
    plCtx.fillStyle = 'rgba(235, 228, 214, 0.45)';
    plCtx.fillRect(p + 46, 0, 2, 512);
    plCtx.fillRect(0, p + 46, 512, 2);
  }
  const plaidDressAlbedo = track(
    configureTexture(new THREE.CanvasTexture(plCanvas), maxAnisotropy, true, true)
  );

  // 17. Sun-Faded Red Play T-Shirt Knit with Subtle Dust Scuffs
  const rjSize = ktSize;
  const rjCanvas = document.createElement('canvas');
  rjCanvas.width = rjSize;
  rjCanvas.height = rjSize;
  const rjCtx = rjCanvas.getContext('2d')!;
  if (fabricScale !== 1) rjCtx.scale(fabricScale, fabricScale);
  rjCtx.fillStyle = '#a82820';
  rjCtx.fillRect(0, 0, 512, 512);
  const rjRng = mulberry32(1611);
  for (let i = 0; i < (compactMobile ? 600 : 1600); i++) {
    rjCtx.fillStyle = rjRng() > 0.5 ? 'rgba(255,215,190,0.04)' : 'rgba(40,8,5,0.05)';
    rjCtx.fillRect(rjRng() * 512, rjRng() * 512, 3, 2);
  }
  // Yellow neck/sleeve stripe accent band along lower V edge
  rjCtx.fillStyle = '#dca228';
  rjCtx.fillRect(0, 512 - 26, 512, 12);
  const redJerseyAlbedo = track(
    configureTexture(new THREE.CanvasTexture(rjCanvas), maxAnisotropy, true, true)
  );

  const lib: CompoundTextureLibrary = {
    murramAlbedo,
    murramNormal,
    murramRoughness,
    murramAO,
    chalkOverlay,
    plasterAlbedo,
    plasterNormal,
    brickAlbedo,
    brickNormal,
    brickRoughness,
    mabatiAlbedo,
    mabatiNormal,
    mabatiRoughness,
    barkAlbedo,
    barkNormal,
    timberAlbedo,
    timberNormal,
    reedMatAlbedo,
    reedMatNormal,
    mangoLeafMap,
    bananaLeafMap,
    bananaLeafNormal,
    bananaLeafRoughness,
    grassTuftMap,
    grassTuftNormal,
    grassAlbedo,
    grassNormal,
    grassRoughness,
    skinNormal,
    skinRoughness,
    hairNormal,
    cottonNormal,
    kitengeSkirtAlbedo,
    plaidDressAlbedo,
    redJerseyAlbedo,
    disposeAll: () => {
      // Cached globally with __sharedCacheResource=true so remounts reuse CPU/canvas buffers cleanly.
    },
  };
  compoundTextureCache.set(cachedKey, lib);
  return lib;
}

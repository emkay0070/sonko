import * as THREE from 'three';

export interface MurramCanvasPaintOptions {
  size?: number;
  worldSpanMeters?: number;
  seed?: number;
  courtCenterX?: number;
  courtCenterZ?: number;
  showCourtGuide?: boolean;
}

export interface LateritePebbleTransform {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  hue: number;
  sat: number;
  light: number;
}

export interface FallenLeafAnchor {
  x: number;
  z: number;
  r: number;
}

export interface FallenLeafTransform {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  scale: number;
  hue: number;
  sat: number;
  light: number;
}

export const DEFAULT_BAF03_LEAF_ANCHORS: readonly FallenLeafAnchor[] = [
  { x: -3.2, z: -5.4, r: 2.2 },
  { x: -0.9, z: -6.1, r: 2.1 },
  { x: -5.4, z: -6.6, r: 2.0 },
  { x: 5.0, z: 5.1, r: 2.2 },
  { x: -4.2, z: 5.6, r: 2.6 },
];

export function createDeterministicMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSharedMurramHeightDisplacedPlane(
  worldSpanMeters: number,
  segmentsX: number,
  segmentsZ: number,
  heightAt: (x: number, z: number) => number
): THREE.BufferGeometry {
  const planeGeo = new THREE.PlaneGeometry(worldSpanMeters, worldSpanMeters, segmentsX, segmentsZ);
  planeGeo.rotateX(-Math.PI / 2);
  const pos = planeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, heightAt(x, z));
  }
  planeGeo.computeVertexNormals();
  return planeGeo;
}

export function buildSharedCurledLeafGeometry(): THREE.BufferGeometry {
  const leafGeo = new THREE.PlaneGeometry(0.46, 0.14, 3, 1);
  leafGeo.rotateX(-Math.PI / 2);
  const lPos = leafGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < lPos.count; i++) {
    const lx = lPos.getX(i);
    const lz = lPos.getZ(i);
    lPos.setY(i, 0.018 * (lx * lx * 8.0) + Math.abs(lz) * 0.14);
  }
  leafGeo.computeVertexNormals();
  return leafGeo;
}

export function paintSharedMurramCanvases(
  actx: CanvasRenderingContext2D,
  rctx: CanvasRenderingContext2D,
  options: MurramCanvasPaintOptions = {}
): void {
  const size = options.size ?? 512;
  const span = options.worldSpanMeters ?? 28;
  const halfSpan = span * 0.5;
  const rng = createDeterministicMulberry32(options.seed ?? 3031);
  const courtCx = options.courtCenterX ?? 0.4;
  const courtCz = options.courtCenterZ ?? -0.2;
  const showCourtGuide = options.showCourtGuide ?? true;

  actx.fillStyle = '#9D4F31';
  actx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#E0E0E0';
  rctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 44;
    const warm = rng();
    const color =
      warm > 0.62
        ? 'rgba(182, 108, 66, 0.14)'
        : warm > 0.3
          ? 'rgba(138, 64, 38, 0.14)'
          : 'rgba(108, 52, 32, 0.12)';
    const g = actx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(157, 79, 49, 0)');
    actx.fillStyle = g;
    actx.beginPath();
    actx.arc(x, y, r, 0, Math.PI * 2);
    actx.fill();
  }

  const wx = (x: number) => ((x + halfSpan) / span) * size;
  const wz = (z: number) => ((z + halfSpan) / span) * size;

  const paintVergeBlob = (x: number, z: number, rx: number, rz: number, alpha: number) => {
    actx.save();
    actx.translate(wx(x), wz(z));
    actx.scale(1, rz / rx);
    const pr = (rx / span) * size;
    const grad = actx.createRadialGradient(0, 0, pr * 0.15, 0, 0, pr);
    grad.addColorStop(0, `rgba(74, 102, 48, ${alpha})`);
    grad.addColorStop(0.58, `rgba(88, 104, 52, ${alpha * 0.68})`);
    grad.addColorStop(1, 'rgba(88, 104, 52, 0)');
    actx.fillStyle = grad;
    actx.beginPath();
    actx.arc(0, 0, pr, 0, Math.PI * 2);
    actx.fill();
    actx.restore();
  };

  paintVergeBlob(-1.5, -7.8, 9.2, 4.0, 0.85);
  paintVergeBlob(3.8, 6.9, 7.6, 3.6, 0.82);
  paintVergeBlob(-4.8, 6.6, 5.2, 3.4, 0.78);
  paintVergeBlob(-10.5, -2.5, 5.4, 9.6, 0.86);
  paintVergeBlob(9.8, -6.4, 4.6, 4.2, 0.8);
  paintVergeBlob(9.8, 5.8, 4.6, 4.2, 0.8);
  paintVergeBlob(-0.8, 10.6, 12.0, 4.2, 0.86);
  paintVergeBlob(-0.8, -10.8, 12.0, 4.2, 0.86);
  paintVergeBlob(11.6, 0.0, 3.8, 12.0, 0.84);

  actx.save();
  actx.lineCap = 'round';
  actx.lineJoin = 'round';
  actx.strokeStyle = 'rgba(186, 126, 86, 0.42)';
  actx.lineWidth = (1.65 / span) * size;
  actx.beginPath();
  actx.moveTo(wx(-4.1), wz(-1.7));
  actx.quadraticCurveTo(wx(-1.2), wz(-1.6), wx(1.2), wz(-0.8));
  actx.quadraticCurveTo(wx(4.8), wz(0.0), wx(10.2), wz(0.2));
  actx.stroke();
  actx.restore();

  const puddleG = actx.createRadialGradient(
    wx(-3.55),
    wz(2.55),
    1,
    wx(-3.55),
    wz(2.55),
    (1.15 / span) * size
  );
  puddleG.addColorStop(0, 'rgba(92, 44, 28, 0.55)');
  puddleG.addColorStop(1, 'rgba(92, 44, 28, 0)');
  actx.fillStyle = puddleG;
  actx.beginPath();
  actx.arc(wx(-3.55), wz(2.55), (1.15 / span) * size, 0, Math.PI * 2);
  actx.fill();

  rctx.fillStyle = 'rgba(105, 105, 105, 0.65)';
  rctx.beginPath();
  rctx.arc(wx(-3.55), wz(2.55), (0.85 / span) * size, 0, Math.PI * 2);
  rctx.fill();

  const courtGrad = actx.createRadialGradient(
    wx(courtCx),
    wz(courtCz),
    (1.2 / span) * size,
    wx(courtCx),
    wz(courtCz),
    (4.1 / span) * size
  );
  courtGrad.addColorStop(0, 'rgba(182, 118, 78, 0.46)');
  courtGrad.addColorStop(0.75, 'rgba(170, 102, 66, 0.28)');
  courtGrad.addColorStop(1, 'rgba(157, 79, 49, 0)');
  actx.fillStyle = courtGrad;
  actx.beginPath();
  actx.arc(wx(courtCx), wz(courtCz), (4.1 / span) * size, 0, Math.PI * 2);
  actx.fill();

  if (showCourtGuide) {
    actx.save();
    actx.strokeStyle = 'rgba(244, 234, 214, 0.34)';
    actx.lineWidth = 2.0;
    const rx0 = wx(courtCx - 1.05);
    const rz0 = wz(courtCz - 1.65);
    const rw = (2.1 / span) * size;
    const rh = (3.3 / span) * size;
    actx.strokeRect(rx0, rz0, rw, rh);
    actx.beginPath();
    actx.moveTo(rx0, rz0 + rh * 0.33);
    actx.lineTo(rx0 + rw, rz0 + rh * 0.33);
    actx.moveTo(rx0, rz0 + rh * 0.66);
    actx.lineTo(rx0 + rw, rz0 + rh * 0.66);
    actx.moveTo(rx0 + rw * 0.5, rz0);
    actx.lineTo(rx0 + rw * 0.5, rz0 + rh);
    actx.stroke();
    actx.restore();
  }

  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 1.4;
    actx.fillStyle = rng() > 0.5 ? 'rgba(218, 160, 120, 0.14)' : 'rgba(72, 30, 16, 0.16)';
    actx.fillRect(x, y, s, s);
  }
}

export function generateSharedMurramCanvasTextures(
  maxAniso: number,
  isSoftwareGl: boolean,
  options?: MurramCanvasPaintOptions
): { albedoTex: THREE.CanvasTexture; roughTex: THREE.CanvasTexture } {
  const size = options?.size ?? (isSoftwareGl ? 512 : 512);
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  paintSharedMurramCanvases(actx, rctx, { ...options, size });

  const albedoTex = new THREE.CanvasTexture(albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.anisotropy = Math.min(4, maxAniso);

  const roughTex = new THREE.CanvasTexture(roughCanvas);
  roughTex.colorSpace = THREE.NoColorSpace;
  roughTex.anisotropy = Math.min(4, maxAniso);

  return { albedoTex, roughTex };
}

export function generateSharedLateritePebblePlacements(options: {
  count?: number;
  maxAttempts?: number;
  rng?: () => number;
  seed?: number;
  heightAt: (x: number, z: number) => number;
  exclusionFilter?: (x: number, z: number) => boolean;
}): LateritePebbleTransform[] {
  const count = options.count ?? 72;
  const maxAttempts = options.maxAttempts ?? 260;
  const rng = options.rng ?? createDeterministicMulberry32(options.seed ?? 4409);
  const shouldSkip =
    options.exclusionFilter ??
    ((x: number, z: number) =>
      (Math.abs(x - 0.4) < 2.2 && Math.abs(z + 0.2) < 2.6) ||
      (x < -4.2 && x > -10.2 && z > -7.2 && z < 2.8));

  const out: LateritePebbleTransform[] = [];
  for (let attempt = 0; attempt < maxAttempts && out.length < count; attempt++) {
    const x = (rng() - 0.5) * 18.0;
    const z = (rng() - 0.5) * 15.0;
    if (shouldSkip(x, z)) continue;
    const y = options.heightAt(x, z);
    const s = 0.55 + rng() * 1.15;
    out.push({
      x,
      y: y + 0.015 * s,
      z,
      rotX: rng() * 0.4,
      rotY: rng() * Math.PI * 2,
      rotZ: rng() * 0.4,
      scaleX: s * (0.9 + rng() * 0.5),
      scaleY: s * 0.48,
      scaleZ: s * (0.85 + rng() * 0.5),
      hue: 0.04 + rng() * 0.03,
      sat: 0.36 + rng() * 0.16,
      light: 0.26 + rng() * 0.16,
    });
  }
  return out;
}

export function generateSharedFallenLeafPlacements(options: {
  count?: number;
  anchors?: readonly FallenLeafAnchor[];
  rng?: () => number;
  seed?: number;
  heightAt: (x: number, z: number) => number;
}): FallenLeafTransform[] {
  const count = options.count ?? 35;
  const anchors = options.anchors ?? DEFAULT_BAF03_LEAF_ANCHORS;
  const rng = options.rng ?? createDeterministicMulberry32(4409);
  const out: FallenLeafTransform[] = [];
  for (let i = 0; i < count; i++) {
    const a = anchors[i % anchors.length];
    const ang = rng() * Math.PI * 2;
    const rad = 0.4 + rng() * a.r;
    const x = a.x + Math.cos(ang) * rad;
    const z = a.z + Math.sin(ang) * rad;
    const y = options.heightAt(x, z);
    const s = 0.72 + rng() * 0.75;
    out.push({
      x,
      y: y + 0.014,
      z,
      rotX: 0.05 * (rng() - 0.5),
      rotY: rng() * Math.PI * 2,
      rotZ: 0.06 * (rng() - 0.5),
      scale: s,
      hue: 0.08 + rng() * 0.04,
      sat: 0.34 + rng() * 0.14,
      light: 0.25 + rng() * 0.14,
    });
  }
  return out;
}

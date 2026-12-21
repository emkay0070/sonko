import * as THREE from 'three';
import { CompoundTextureLibrary } from './pbrTextures';
import { batchStaticGroupByMaterial, freezeStaticMatrices } from './staticBatching';
import { groundHeightAt } from './terrain';

interface SharedArchHelperMats {
  jerrycanPlastic: THREE.MeshStandardMaterial;
  jerrycanCap: THREE.MeshStandardMaterial;
  jerrycanDust: THREE.MeshStandardMaterial;
  potBody: THREE.MeshStandardMaterial;
  potBand: THREE.MeshStandardMaterial;
  potLid: THREE.MeshStandardMaterial;
  stoolWood: THREE.MeshStandardMaterial;
  sigiriMetal: THREE.MeshStandardMaterial;
  sigiriAsh: THREE.MeshStandardMaterial;
  winWood: THREE.MeshStandardMaterial;
  winIron: THREE.MeshStandardMaterial;
  winGlass: THREE.MeshStandardMaterial;
  winRecess: THREE.MeshStandardMaterial;
  winSill: THREE.MeshStandardMaterial;
  gateFrame: THREE.MeshStandardMaterial;
}

function createSharedArchHelperMats(tex: CompoundTextureLibrary): SharedArchHelperMats {
  return {
    jerrycanPlastic: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.02,
    }),
    jerrycanCap: new THREE.MeshStandardMaterial({
      color: '#1e1d1b',
      roughness: 0.52,
      metalness: 0.04,
    }),
    jerrycanDust: new THREE.MeshStandardMaterial({
      color: '#8f523a',
      roughness: 0.96,
      transparent: true,
      opacity: 0.42,
    }),
    potBody: new THREE.MeshStandardMaterial({
      color: '#8b3e24',
      roughness: 0.78,
      metalness: 0.03,
    }),
    potBand: new THREE.MeshStandardMaterial({
      color: '#3f2017',
      roughness: 0.94,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
    }),
    potLid: new THREE.MeshStandardMaterial({ color: '#8f6942', roughness: 0.84 }),
    stoolWood: new THREE.MeshStandardMaterial({
      map: tex.timberAlbedo,
      normalMap: tex.timberNormal,
      roughness: 0.78,
      metalness: 0.02,
    }),
    sigiriMetal: new THREE.MeshStandardMaterial({
      color: '#46494c',
      roughness: 0.58,
      metalness: 0.65,
    }),
    sigiriAsh: new THREE.MeshStandardMaterial({ color: '#2b2928', roughness: 0.96 }),
    winWood: new THREE.MeshStandardMaterial({
      map: tex.timberAlbedo,
      normalMap: tex.timberNormal,
      color: '#8f643e',
      roughness: 0.7,
      metalness: 0.04,
    }),
    winIron: new THREE.MeshStandardMaterial({
      color: '#222427',
      roughness: 0.45,
      metalness: 0.72,
    }),
    winGlass: new THREE.MeshStandardMaterial({
      color: '#1b2830',
      roughness: 0.14,
      metalness: 0.18,
      envMapIntensity: 0.72,
    }),
    winRecess: new THREE.MeshStandardMaterial({ color: '#2c1f16', roughness: 0.9 }),
    winSill: new THREE.MeshStandardMaterial({ color: '#9b9184', roughness: 0.88 }),
    gateFrame: new THREE.MeshStandardMaterial({
      color: '#282a2c',
      roughness: 0.48,
      metalness: 0.72,
    }),
  };
}

function buildJerrycan(
  yellowTone: string,
  mats: SharedArchHelperMats,
  dustCoat = false
): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'YellowJerrycan20L';

  const shape = new THREE.Shape();
  const w = 0.25;
  const d = 0.19;
  const r = 0.03;
  shape.moveTo(-w * 0.5 + r, -d * 0.5);
  shape.lineTo(w * 0.5 - r, -d * 0.5);
  shape.quadraticCurveTo(w * 0.5, -d * 0.5, w * 0.5, -d * 0.5 + r);
  shape.lineTo(w * 0.5, d * 0.5 - r);
  shape.quadraticCurveTo(w * 0.5, d * 0.5, w * 0.5 - r, d * 0.5);
  shape.lineTo(-w * 0.5 + r, d * 0.5);
  shape.quadraticCurveTo(-w * 0.5, d * 0.5, -w * 0.5, d * 0.5 - r);
  shape.lineTo(-w * 0.5, -d * 0.5 + r);
  shape.quadraticCurveTo(-w * 0.5, -d * 0.5, -w * 0.5 + r, -d * 0.5);

  const bodyGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 3,
  });
  bodyGeo.rotateX(-Math.PI / 2);

  const body = new THREE.Mesh(bodyGeo, mats.jerrycanPlastic);
  body.userData.__bakeTintHex = yellowTone;
  body.position.y = 0.018;
  body.castShadow = true;
  body.receiveShadow = true;
  grp.add(body);

  const ribGeo = new THREE.BoxGeometry(w + 0.032, 0.014, d + 0.032);
  for (const ry of [0.13, 0.25]) {
    const rib = new THREE.Mesh(ribGeo, mats.jerrycanPlastic);
    rib.userData.__bakeTintHex = yellowTone;
    rib.position.y = ry;
    rib.castShadow = false;
    rib.userData.__noCastShadow = true;
    grp.add(rib);
  }

  const topShoulder = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.06, 0.14),
    mats.jerrycanPlastic
  );
  topShoulder.userData.__bakeTintHex = yellowTone;
  topShoulder.position.set(-0.04, 0.38, 0);
  topShoulder.castShadow = false;
  topShoulder.userData.__noCastShadow = true;
  grp.add(topShoulder);

  const handleBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.13, 10),
    mats.jerrycanPlastic
  );
  handleBar.userData.__bakeTintHex = yellowTone;
  handleBar.rotation.z = Math.PI / 2;
  handleBar.position.set(0.055, 0.405, 0);
  handleBar.castShadow = false;
  handleBar.userData.__noCastShadow = true;
  grp.add(handleBar);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.03, 0.032, 14),
    mats.jerrycanCap
  );
  cap.position.set(-0.065, 0.415, 0);
  cap.castShadow = false;
  cap.userData.__noCastShadow = true;
  grp.add(cap);

  if (dustCoat) {
    const dustRing = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.03, 0.045, d + 0.03),
      mats.jerrycanDust
    );
    dustRing.position.y = 0.024;
    dustRing.castShadow = false;
    dustRing.userData.__noCastShadow = true;
    grp.add(dustRing);
  }

  return grp;
}

function buildClayWaterPot(mats: SharedArchHelperMats): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'EnsuwaClayPot';

  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.01),
    new THREE.Vector2(0.21, 0.14),
    new THREE.Vector2(0.23, 0.25),
    new THREE.Vector2(0.16, 0.36),
    new THREE.Vector2(0.105, 0.43),
    new THREE.Vector2(0.135, 0.47),
    new THREE.Vector2(0.12, 0.49),
    new THREE.Vector2(0.095, 0.45),
    new THREE.Vector2(0.09, 0.36),
  ];
  const geo = new THREE.LatheGeometry(profile, 28);
  const pot = new THREE.Mesh(geo, mats.potBody);
  pot.castShadow = true;
  pot.receiveShadow = true;
  grp.add(pot);

  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.228, 0.215, 0.08, 24, 1, true),
    mats.potBand
  );
  band.position.y = 0.18;
  band.castShadow = false;
  band.userData.__noCastShadow = true;
  grp.add(band);

  const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.135, 0.018, 20), mats.potLid);
  lid.position.y = 0.498;
  lid.castShadow = false;
  lid.userData.__noCastShadow = true;
  grp.add(lid);

  return grp;
}

function buildWoodenStool(mats: SharedArchHelperMats): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'AkatebeWoodenStool';

  const seatPts = [
    new THREE.Vector2(0.0, 0.255),
    new THREE.Vector2(0.15, 0.262),
    new THREE.Vector2(0.195, 0.275),
    new THREE.Vector2(0.2, 0.235),
    new THREE.Vector2(0.0, 0.235),
  ];
  const seat = new THREE.Mesh(new THREE.LatheGeometry(seatPts, 24), mats.stoolWood);
  seat.castShadow = true;
  seat.receiveShadow = true;
  grp.add(seat);

  const legGeo = new THREE.CylinderGeometry(0.022, 0.017, 0.26, 10);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const leg = new THREE.Mesh(legGeo, mats.stoolWood);
    leg.position.set(Math.cos(a) * 0.125, 0.125, Math.sin(a) * 0.125);
    leg.rotation.z = -Math.cos(a) * 0.14;
    leg.rotation.x = Math.sin(a) * 0.14;
    leg.castShadow = true;
    grp.add(leg);
  }
  return grp;
}

function buildCharcoalSigiri(mats: SharedArchHelperMats): THREE.Group {
  const grp = new THREE.Group();
  grp.name = 'CharcoalSigiriStove';

  const bodyPts = [
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.115, 0.09),
    new THREE.Vector2(0.095, 0.11),
    new THREE.Vector2(0.155, 0.24),
    new THREE.Vector2(0.145, 0.245),
    new THREE.Vector2(0.09, 0.12),
    new THREE.Vector2(0.0, 0.12),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(bodyPts, 20), mats.sigiriMetal);
  body.castShadow = true;
  body.receiveShadow = true;
  grp.add(body);

  const ash = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.025, 16), mats.sigiriAsh);
  ash.position.y = 0.15;
  ash.castShadow = false;
  ash.userData.__noCastShadow = true;
  grp.add(ash);

  const prongGeo = new THREE.BoxGeometry(0.032, 0.024, 0.016);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const prong = new THREE.Mesh(prongGeo, mats.sigiriMetal);
    prong.position.set(Math.cos(a) * 0.135, 0.252, Math.sin(a) * 0.135);
    prong.rotation.y = -a;
    prong.castShadow = false;
    prong.userData.__noCastShadow = true;
    grp.add(prong);
  }

  return grp;
}

function buildWindowUnit(mats: SharedArchHelperMats): THREE.Group {
  const grp = new THREE.Group();

  const recessBox = new THREE.Mesh(new THREE.BoxGeometry(1.24, 1.1, 0.04), mats.winRecess);
  recessBox.position.z = 0.002;
  recessBox.castShadow = false;
  recessBox.userData.__noCastShadow = true;
  grp.add(recessBox);

  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 1.05), mats.winGlass);
  pane.position.z = 0.024;
  pane.castShadow = false;
  pane.userData.__noCastShadow = true;
  grp.add(pane);

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.085, 0.13), mats.winWood);
  topBar.position.set(0, 0.545, 0.055);
  topBar.castShadow = false;
  topBar.userData.__noCastShadow = true;
  grp.add(topBar);

  const sill = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.075, 0.19), mats.winSill);
  sill.position.set(0, -0.55, 0.075);
  sill.castShadow = false;
  sill.userData.__noCastShadow = true;
  sill.receiveShadow = true;
  grp.add(sill);

  for (const sx of [-0.61, 0, 0.61]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.065, 1.08, 0.11), mats.winWood);
    post.position.set(sx, 0, 0.05);
    post.castShadow = false;
    post.userData.__noCastShadow = true;
    grp.add(post);
  }

  for (const bx of [-0.42, -0.21, 0.21, 0.42]) {
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.04, 8), mats.winIron);
    bar.position.set(bx, 0, 0.055);
    bar.castShadow = false;
    bar.userData.__noCastShadow = true;
    grp.add(bar);
  }
  for (const by of [-0.26, 0.26]) {
    const hbar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.18, 8), mats.winIron);
    hbar.rotation.z = Math.PI / 2;
    hbar.position.set(0, by, 0.055);
    hbar.castShadow = false;
    hbar.userData.__noCastShadow = true;
    grp.add(hbar);
  }

  return grp;
}

export function setCompoundArchitectureShadows(root: THREE.Group, enabled: boolean): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      if (obj.userData.__origCastShadow === undefined) {
        obj.userData.__origCastShadow = obj.castShadow;
        obj.userData.__origReceiveShadow = obj.receiveShadow;
      }
      obj.castShadow = enabled && !obj.userData.__noCastShadow && Boolean(obj.userData.__origCastShadow);
      obj.receiveShadow = enabled && !obj.userData.__noReceiveShadow && Boolean(obj.userData.__origReceiveShadow);
    }
  });
}

export function buildCompoundArchitecture(
  tex: CompoundTextureLibrary,
  maxAnisotropy = 8,
  shadowsEnabled = true
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'UgandanCompoundArchitecture';
  const extraTextures: THREE.Texture[] = [];
  const extraGeos = new Set<THREE.BufferGeometry>();
  const extraMats = new Set<THREE.Material>();
  root.userData.__extraTextures = extraTextures;
  root.userData.__extraGeos = extraGeos;
  root.userData.__extraMats = extraMats;
  root.userData.__disposed = false;
  const helperMats = createSharedArchHelperMats(tex);

  const cloneTexRepeat = (base: THREE.Texture, rx: number, ry: number) => {
    const t = base.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    extraTextures.push(t);
    return t;
  };

  // Clone repeating textures cleanly per scale
  const plasterMap = cloneTexRepeat(tex.plasterAlbedo, 2.4, 1);
  const plasterNorm = cloneTexRepeat(tex.plasterNormal, 2.4, 1);

  const brickMap = cloneTexRepeat(tex.brickAlbedo, 5, 1.4);
  const brickNorm = cloneTexRepeat(tex.brickNormal, 5, 1.4);
  const brickRough = cloneTexRepeat(tex.brickRoughness, 5, 1.4);

  const gableBrickMap = cloneTexRepeat(tex.brickAlbedo, 0.45, 0.45);
  const gableBrickNorm = cloneTexRepeat(tex.brickNormal, 0.45, 0.45);
  const gableBrickRough = cloneTexRepeat(tex.brickRoughness, 0.45, 0.45);

  const pierBrickMap = cloneTexRepeat(tex.brickAlbedo, 0.25, 1.5);
  const pierBrickNorm = cloneTexRepeat(tex.brickNormal, 0.25, 1.5);
  const pierBrickRough = cloneTexRepeat(tex.brickRoughness, 0.25, 1.5);

  const plinthBrickMap = cloneTexRepeat(tex.brickAlbedo, 2.8, 0.24);
  const plinthBrickNorm = cloneTexRepeat(tex.brickNormal, 2.8, 0.24);
  const plinthBrickRough = cloneTexRepeat(tex.brickRoughness, 2.8, 0.24);

  const mabatiMap = cloneTexRepeat(tex.mabatiAlbedo, 6, 2.5);
  const mabatiNorm = cloneTexRepeat(tex.mabatiNormal, 6, 2.5);
  const mabatiRough = cloneTexRepeat(tex.mabatiRoughness, 6, 2.5);

  const plasterMat = new THREE.MeshStandardMaterial({
    color: '#faf0df',
    map: plasterMap,
    normalMap: plasterNorm,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.9,
    metalness: 0.01,
    envMapIntensity: 0.36,
  });

  const screedMat = new THREE.MeshStandardMaterial({
    color: '#7d7770',
    normalMap: tex.murramNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.86,
    metalness: 0.03,
  });

  const verandaDeckMat = new THREE.MeshStandardMaterial({
    color: '#888279',
    normalMap: tex.murramNormal,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughness: 0.84,
    metalness: 0.03,
  });

  const verandaStepMat = new THREE.MeshStandardMaterial({
    color: '#857f76',
    normalMap: tex.murramNormal,
    normalScale: new THREE.Vector2(0.26, 0.26),
    roughness: 0.86,
    metalness: 0.03,
  });

  const verandaPlinthMat = new THREE.MeshStandardMaterial({
    color: '#827c74',
    normalMap: tex.murramNormal,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughness: 0.86,
    metalness: 0.03,
  });

  // Apply the extracted Playground surface finish ONLY onto the veranda deck, steps & column plinths
  const aniso = Math.min(16, Math.max(1, maxAnisotropy));
  root.userData.__verandaReadyPromise = new Promise<void>((resolveVerandaTex) => {
    new THREE.TextureLoader().load(
      '/assets/textures/veranda_surface.jpg',
      (baseTex) => {
        if (root.userData.__disposed) {
          baseTex.dispose();
          resolveVerandaTex();
          return;
        }
        baseTex.wrapS = THREE.RepeatWrapping;
        baseTex.wrapT = THREE.RepeatWrapping;
        baseTex.colorSpace = THREE.SRGBColorSpace;
        baseTex.anisotropy = aniso;
        baseTex.repeat.set(3.2, 4.9);
        baseTex.needsUpdate = true;

        const stepTex = baseTex.clone();
        stepTex.repeat.set(0.55, 1.45);
        stepTex.needsUpdate = true;

        const plinthTex = baseTex.clone();
        plinthTex.repeat.set(0.45, 0.45);
        plinthTex.needsUpdate = true;

        extraTextures.push(baseTex, stepTex, plinthTex);

        verandaDeckMat.map = baseTex;
        verandaDeckMat.color.set('#ebe5db');
        verandaDeckMat.needsUpdate = true;

        verandaStepMat.map = stepTex;
        verandaStepMat.color.set('#e6e0d5');
        verandaStepMat.needsUpdate = true;

        verandaPlinthMat.map = plinthTex;
        verandaPlinthMat.color.set('#dfd8ce');
        verandaPlinthMat.needsUpdate = true;
        resolveVerandaTex();
      },
      undefined,
      () => {
        // Retain screed fallback if texture is unavailable
        resolveVerandaTex();
      }
    );
  });

  const timberMat = new THREE.MeshStandardMaterial({
    map: tex.timberAlbedo,
    normalMap: tex.timberNormal,
    roughness: 0.78,
    metalness: 0.02,
  });

  const mabatiMat = new THREE.MeshStandardMaterial({
    color: '#dcd2c6',
    map: mabatiMap,
    normalMap: mabatiNorm,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: mabatiRough,
    roughness: 0.56,
    metalness: 0.62,
    envMapIntensity: 0.62,
    side: THREE.DoubleSide,
  });

  const brickMat = new THREE.MeshStandardMaterial({
    color: '#f5e1d0',
    map: brickMap,
    normalMap: brickNorm,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: brickRough,
    roughness: 0.88,
    metalness: 0.01,
    envMapIntensity: 0.36,
  });

  const houseGableBrickMat = new THREE.MeshStandardMaterial({
    color: '#f5e1d0',
    map: gableBrickMap,
    normalMap: gableBrickNorm,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: gableBrickRough,
    roughness: 0.88,
    metalness: 0.01,
    envMapIntensity: 0.36,
  });

  const housePierBrickMat = new THREE.MeshStandardMaterial({
    color: '#f5e1d0',
    map: pierBrickMap,
    normalMap: pierBrickNorm,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: pierBrickRough,
    roughness: 0.88,
    metalness: 0.01,
    envMapIntensity: 0.36,
  });

  const housePlinthBrickMat = new THREE.MeshStandardMaterial({
    color: '#f0dac7',
    map: plinthBrickMap,
    normalMap: plinthBrickNorm,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: plinthBrickRough,
    roughness: 0.89,
    metalness: 0.01,
    envMapIntensity: 0.34,
  });

  // =========================================================================
  // 1. UGANDAN HOMESTEAD HOUSE & VERANDA (West side: x in [-9.6, -4.5], z in [-5.6, 2.2])
  // =========================================================================
  const house = new THREE.Group();
  house.name = 'HomesteadHouseAndVeranda';
  const baseGroundY = groundHeightAt(-5.4, -1.7);

  // Raised concrete-screed veranda deck + house floor foundation
  const verandaDeck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.42, 8.0), verandaDeckMat);
  verandaDeck.position.set(-7.1, baseGroundY + 0.09, -1.7);
  verandaDeck.receiveShadow = true;
  verandaDeck.castShadow = true;
  house.add(verandaDeck);

  // Dark waterproof cement skirting apron around veranda edge
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(5.26, 0.11, 8.06),
    new THREE.MeshStandardMaterial({ color: '#58534e', roughness: 0.92 })
  );
  apron.position.set(-7.1, baseGroundY - 0.04, -1.7);
  apron.receiveShadow = true;
  apron.userData.__noCastShadow = true;
  house.add(apron);

  // Broad concrete steps stepping down onto murram courtyard
  const step1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 2.1), verandaStepMat);
  step1.position.set(-4.35, baseGroundY + 0.06, -1.5);
  step1.castShadow = true;
  step1.receiveShadow = true;
  house.add(step1);

  const step2 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 2.2), verandaStepMat);
  step2.position.set(-4.1, baseGroundY + 0.01, -1.5);
  step2.castShadow = true;
  step2.receiveShadow = true;
  house.add(step2);

  // Main Homestead Plastered Block
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.95, 7.6), plasterMat);
  mainBody.position.set(-8.0, baseGroundY + 0.3 + 1.475, -1.7);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  house.add(mainBody);

  // Warm terracotta brick dado plinth & subtle damp splash trim along bottom of cream limewash block
  const brickWainscot = new THREE.Mesh(
    new THREE.BoxGeometry(3.43, 0.36, 7.63),
    housePlinthBrickMat
  );
  brickWainscot.position.set(-8.0, baseGroundY + 0.3 + 0.18, -1.7);
  brickWainscot.castShadow = true;
  brickWainscot.receiveShadow = true;
  house.add(brickWainscot);

  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(3.45, 0.09, 7.65),
    new THREE.MeshStandardMaterial({ color: '#5b3c2e', roughness: 0.92 })
  );
  skirt.position.set(-8.0, baseGroundY + 0.3 + 0.045, -1.7);
  skirt.receiveShadow = true;
  skirt.userData.__noCastShadow = true;
  house.add(skirt);

  // Masonry Kiln-Brick Corner Pilasters & Stone Caps for crisp animated-film warmth
  const pilasterCapMat = new THREE.MeshStandardMaterial({ color: '#e6dac8', roughness: 0.88 });
  for (const px of [-9.68, -6.32]) {
    for (const pz of [-5.48, 2.08]) {
      const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.98, 0.24), housePierBrickMat);
      pilaster.position.set(px, baseGroundY + 0.3 + 1.49, pz);
      pilaster.castShadow = true;
      pilaster.receiveShadow = true;
      house.add(pilaster);

      const pCap = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.28), pilasterCapMat);
      pCap.position.set(px, baseGroundY + 0.3 + 2.97, pz);
      pCap.castShadow = false;
      pCap.userData.__noCastShadow = true;
      house.add(pCap);
    }
  }

  // Front Hardwood Panel Door (centered toward steps) with glass fanlight transom
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.34, 1.08), timberMat);
  doorFrame.position.set(-6.28, baseGroundY + 0.3 + 1.17, -1.5);
  doorFrame.castShadow = true;
  house.add(doorFrame);

  const doorLeaf = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 1.94, 0.94),
    new THREE.MeshStandardMaterial({
      map: tex.timberAlbedo,
      normalMap: tex.timberNormal,
      color: '#8f603e',
      roughness: 0.68,
    })
  );
  doorLeaf.position.set(-6.25, baseGroundY + 0.3 + 0.97, -1.5);
  house.add(doorLeaf);

  const transomGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.28, 0.92),
    new THREE.MeshStandardMaterial({ color: '#1b262c', roughness: 0.1, metalness: 0.22 })
  );
  transomGlass.position.set(-6.25, baseGroundY + 0.3 + 2.14, -1.5);
  house.add(transomGlass);

  const doorHandle = new THREE.Mesh(
    new THREE.SphereGeometry(0.028, 12, 12),
    new THREE.MeshStandardMaterial({ color: '#c49d46', roughness: 0.28, metalness: 0.85 })
  );
  doorHandle.position.set(-6.21, baseGroundY + 0.3 + 0.98, -1.86);
  doorHandle.userData.__noCastShadow = true;
  house.add(doorHandle);

  // Front, Side & Rear Recessed Security-Barred Windows so 360° orbit feels complete
  for (const wz of [-3.95, 0.65]) {
    const win = buildWindowUnit(helperMats);
    win.rotation.y = Math.PI / 2;
    win.position.set(-6.29, baseGroundY + 0.3 + 1.55, wz);
    house.add(win);
  }
  // South gable window facing garden & approach
  const southWin = buildWindowUnit(helperMats);
  southWin.position.set(-8.0, baseGroundY + 0.3 + 1.55, 2.11);
  house.add(southWin);
  // Rear (West) bedroom & sitting-room windows
  for (const wz of [-3.55, 0.35]) {
    const rearWin = buildWindowUnit(helperMats);
    rearWin.rotation.y = -Math.PI / 2;
    rearWin.position.set(-9.71, baseGroundY + 0.3 + 1.55, wz);
    house.add(rearWin);
  }

  // Veranda Support Columns (concrete bases + turned timber posts + header beam)
  const beamY = baseGroundY + 0.3 + 2.46;
  for (const pz of [-5.25, -2.65, -0.35, 1.85]) {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.24), verandaPlinthMat);
    plinth.position.set(-4.72, baseGroundY + 0.3 + 0.17, pz);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    house.add(plinth);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 2.12, 12), timberMat);
    post.position.set(-4.72, baseGroundY + 0.3 + 0.34 + 1.06, pz);
    post.castShadow = true;
    post.receiveShadow = true;
    house.add(post);
  }

  const headerBeam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 7.6), timberMat);
  headerBeam.position.set(-4.72, beamY, -1.7);
  headerBeam.castShadow = true;
  house.add(headerBeam);

  // Exposed Eucalyptus Rafters under stepped veranda eaves
  for (let rz = -5.4; rz <= 2.1; rz += 0.68) {
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.08, 0.06), timberMat);
    rafter.position.set(-5.32, beamY + 0.14, rz);
    rafter.rotation.z = -0.25;
    rafter.castShadow = true;
    house.add(rafter);
  }

  // =========================================================================
  // Pitched Gabled Mabati Main Roof + Stepped Lower Veranda Roof
  // =========================================================================
  const wallTopY = baseGroundY + 3.25;
  const ridgeY = baseGroundY + 4.35;
  const roofLenZ = 8.48;
  const slopeAngle = Math.atan2(ridgeY - wallTopY, 1.72); // ~0.57 rad (~32.6°)
  const slopeSpan = Math.hypot(2.26, (ridgeY - wallTopY) * 1.24); // Covers ridge out to 0.54m eaves overhang

  const gableShape = new THREE.Shape();
  gableShape.moveTo(-1.7, 0);
  gableShape.lineTo(1.7, 0);
  gableShape.lineTo(0, ridgeY - wallTopY);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 7.6, bevelEnabled: false });
  gableGeo.translate(0, 0, -3.8);
  const gablePrism = new THREE.Mesh(gableGeo, houseGableBrickMat);
  gablePrism.position.set(-8.0, wallTopY, -1.7);
  gablePrism.castShadow = true;
  gablePrism.receiveShadow = true;
  house.add(gablePrism);

  // West (rear) roof slope
  const roofWest = new THREE.Mesh(new THREE.BoxGeometry(slopeSpan, 0.045, roofLenZ), mabatiMat);
  roofWest.position.set(-8.0 - Math.cos(slopeAngle) * (slopeSpan * 0.5), ridgeY - Math.sin(slopeAngle) * (slopeSpan * 0.5), -1.7);
  roofWest.rotation.z = slopeAngle;
  roofWest.castShadow = true;
  roofWest.receiveShadow = true;
  house.add(roofWest);

  // East (front) upper gable slope
  const roofEast = new THREE.Mesh(new THREE.BoxGeometry(slopeSpan, 0.045, roofLenZ), mabatiMat);
  roofEast.position.set(-8.0 + Math.cos(slopeAngle) * (slopeSpan * 0.5), ridgeY - Math.sin(slopeAngle) * (slopeSpan * 0.5), -1.7);
  roofEast.rotation.z = -slopeAngle;
  roofEast.castShadow = true;
  roofEast.receiveShadow = true;
  house.add(roofEast);

  // Galvanized ridge cap & eaves flashing
  const ridgeCap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.075, roofLenZ + 0.06), mabatiMat);
  ridgeCap.position.set(-8.0, ridgeY + 0.035, -1.7);
  ridgeCap.castShadow = true;
  house.add(ridgeCap);

  // Stepped lower veranda porch pitch (joining front house wall below main eaves)
  const verandaSlopeLen = 2.48;
  const verandaRoof = new THREE.Mesh(new THREE.BoxGeometry(verandaSlopeLen, 0.042, 8.38), mabatiMat);
  verandaRoof.position.set(-5.26, baseGroundY + 2.89, -1.7);
  verandaRoof.rotation.z = -0.26;
  verandaRoof.castShadow = true;
  verandaRoof.receiveShadow = true;
  house.add(verandaRoof);

  // Timber fascia & bargeboards framing main gable & veranda eaves
  const trimWoodMat = new THREE.MeshStandardMaterial({ color: '#593c28', roughness: 0.78 });
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 8.4), trimWoodMat);
  fascia.position.set(-4.08, baseGroundY + 2.53, -1.7);
  fascia.castShadow = true;
  house.add(fascia);

  const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, roofLenZ + 0.02), trimWoodMat);
  rearFascia.position.set(-10.22, wallTopY - 0.34, -1.7);
  rearFascia.castShadow = true;
  house.add(rearFascia);

  // Subtle exposed purlin/rafter tails tucked under front & rear main gable eaves
  for (let pz = -5.45; pz <= 2.15; pz += 0.95) {
    for (const side of [-1, 1]) {
      const eaveTail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.065, 0.055), trimWoodMat);
      eaveTail.position.set(
        -8.0 + side * Math.cos(slopeAngle) * (slopeSpan - 0.12),
        ridgeY - Math.sin(slopeAngle) * (slopeSpan - 0.12) - 0.04,
        pz
      );
      eaveTail.rotation.z = -side * slopeAngle;
      eaveTail.castShadow = false;
      eaveTail.userData.__noCastShadow = true;
      house.add(eaveTail);
    }
  }

  // Gable end bargeboards (North & South)
  const bargeSpan = slopeSpan;
  for (const bz of [-5.95, 2.55]) {
    for (const side of [-1, 1]) {
      const barge = new THREE.Mesh(new THREE.BoxGeometry(bargeSpan, 0.13, 0.04), trimWoodMat);
      barge.position.set(
        -8.0 + side * Math.cos(slopeAngle) * (bargeSpan * 0.5),
        ridgeY - Math.sin(slopeAngle) * (bargeSpan * 0.5) - 0.04,
        bz
      );
      barge.rotation.z = -side * slopeAngle;
      house.add(barge);
    }
  }

  const gutterMat = new THREE.MeshStandardMaterial({
    color: '#888c8f',
    roughness: 0.48,
    metalness: 0.68,
  });
  const gutter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 8.42, 12, 1, false, 0, Math.PI),
    gutterMat
  );
  gutter.rotation.x = Math.PI / 2;
  gutter.rotation.z = Math.PI;
  gutter.position.set(-4.0, baseGroundY + 2.46, -1.7);
  house.add(gutter);

  // Rainwater downpipe at front-south corner feeding into Polytank rainwater tank
  const downpipe = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.86, 10), gutterMat);
  downpipe.position.set(-4.06, baseGroundY + 2.02, 2.38);
  downpipe.castShadow = true;
  house.add(downpipe);

  const feederPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.62, 10), gutterMat);
  feederPipe.rotation.x = Math.PI * 0.42;
  feederPipe.rotation.z = 0.45;
  feederPipe.position.set(-4.26, baseGroundY + 1.56, 2.58);
  house.add(feederPipe);

  // Brick masonry stand + ribbed dark-green 1,000L Rainwater Tank (Polytank)
  const tankX = -4.58;
  const tankZ = 2.86;
  const tankStandY = groundHeightAt(tankX, tankZ);
  const tankStand = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.44, 1.18), brickMat);
  tankStand.position.set(tankX, tankStandY + 0.19, tankZ);
  tankStand.castShadow = true;
  tankStand.receiveShadow = true;
  house.add(tankStand);

  const tankCap = new THREE.Mesh(
    new THREE.BoxGeometry(1.24, 0.06, 1.24),
    new THREE.MeshStandardMaterial({ color: '#7d776f', roughness: 0.9 })
  );
  tankCap.position.set(tankX, tankStandY + 0.43, tankZ);
  tankCap.receiveShadow = true;
  house.add(tankCap);

  const polyTankMat = new THREE.MeshStandardMaterial({
    color: '#1e4a2f',
    roughness: 0.44,
    metalness: 0.05,
  });
  const tankBody = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.52, 1.08, 24), polyTankMat);
  tankBody.position.set(tankX, tankStandY + 0.46 + 0.54, tankZ);
  tankBody.castShadow = true;
  tankBody.receiveShadow = true;
  house.add(tankBody);

  const tankShoulder = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.5, 0.14, 24), polyTankMat);
  tankShoulder.position.set(tankX, tankStandY + 0.46 + 1.15, tankZ);
  tankShoulder.castShadow = true;
  house.add(tankShoulder);

  const tankLid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.19, 0.06, 18),
    new THREE.MeshStandardMaterial({ color: '#14261c', roughness: 0.5 })
  );
  tankLid.position.set(tankX, tankStandY + 0.46 + 1.24, tankZ);
  house.add(tankLid);

  for (const ringOff of [0.68, 0.96, 1.24]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.515, 0.014, 8, 24), polyTankMat);
    rib.rotation.x = Math.PI / 2;
    rib.position.set(tankX, tankStandY + ringOff, tankZ);
    house.add(rib);
  }

  const tankTap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.12, 8),
    new THREE.MeshStandardMaterial({ color: '#b58d3d', roughness: 0.35, metalness: 0.78 })
  );
  tankTap.rotation.z = Math.PI / 2;
  tankTap.position.set(tankX + 0.54, tankStandY + 0.55, tankZ);
  house.add(tankTap);

  // =========================================================================
  // Attached Secondary Kitchen & Store Wing (North-West rear: x in [-10.35, -6.95], z in [-8.1, -5.55])
  // =========================================================================
  const kitchenWing = new THREE.Group();
  kitchenWing.name = 'HomesteadKitchenWing';
  const kBaseY = groundHeightAt(-8.6, -6.8);

  const kitchenPlinth = new THREE.Mesh(new THREE.BoxGeometry(3.48, 0.36, 2.58), verandaPlinthMat);
  kitchenPlinth.position.set(-8.65, kBaseY + 0.06, -6.82);
  kitchenPlinth.receiveShadow = true;
  kitchenPlinth.castShadow = true;
  kitchenWing.add(kitchenPlinth);

  const kitchenBody = new THREE.Mesh(new THREE.BoxGeometry(3.32, 2.38, 2.44), plasterMat);
  kitchenBody.position.set(-8.65, kBaseY + 0.24 + 1.19, -6.82);
  kitchenBody.castShadow = true;
  kitchenBody.receiveShadow = true;
  kitchenWing.add(kitchenBody);

  const kitchenSkirt = new THREE.Mesh(
    new THREE.BoxGeometry(3.35, 0.22, 2.47),
    new THREE.MeshStandardMaterial({ color: '#53372c', roughness: 0.92 })
  );
  kitchenSkirt.position.set(-8.65, kBaseY + 0.24 + 0.11, -6.82);
  kitchenWing.add(kitchenSkirt);

  // Mono-pitch kitchen mabati roof sloping gently away toward the north-west garden (clears wall top 2.62m)
  const kitchenRoof = new THREE.Mesh(new THREE.BoxGeometry(3.78, 0.04, 2.92), mabatiMat);
  kitchenRoof.position.set(-8.68, kBaseY + 2.92, -6.85);
  kitchenRoof.rotation.x = -0.17;
  kitchenRoof.castShadow = true;
  kitchenRoof.receiveShadow = true;
  kitchenWing.add(kitchenRoof);

  const kitchenFascia = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.13, 0.045), trimWoodMat);
  kitchenFascia.position.set(-8.68, kBaseY + 2.64, -8.29);
  kitchenWing.add(kitchenFascia);

  // West exterior kitchen casement window
  const kitchenWestWin = buildWindowUnit(helperMats);
  kitchenWestWin.rotation.y = -Math.PI / 2;
  kitchenWestWin.position.set(-10.32, kBaseY + 1.46, -6.82);
  kitchenWing.add(kitchenWestWin);

  // Kitchen plank door facing east courtyard side + small threshold step
  const kDoor = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 1.88, 0.86),
    new THREE.MeshStandardMaterial({ map: tex.timberAlbedo, color: '#6e472b', roughness: 0.78 })
  );
  kDoor.position.set(-6.98, kBaseY + 0.24 + 0.94, -6.85);
  kitchenWing.add(kDoor);

  const kStep = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.14, 1.05), verandaStepMat);
  kStep.position.set(-6.75, kBaseY + 0.07, -6.85);
  kStep.receiveShadow = true;
  kitchenWing.add(kStep);

  // Masonry ventilation grille & galvanized kitchen stovepipe chimney
  const ventFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.34, 0.06),
    new THREE.MeshStandardMaterial({ color: '#58534e', roughness: 0.9 })
  );
  ventFrame.position.set(-8.6, kBaseY + 2.02, -8.05);
  ventFrame.userData.__noCastShadow = true;
  kitchenWing.add(ventFrame);

  const chimneyPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 1.15, 12), gutterMat);
  chimneyPipe.position.set(-9.55, kBaseY + 3.2, -7.25);
  chimneyPipe.castShadow = true;
  kitchenWing.add(chimneyPipe);

  const chimneyCap = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.12, 14), gutterMat);
  chimneyCap.position.set(-9.55, kBaseY + 3.83, -7.25);
  chimneyCap.userData.__noCastShadow = true;
  kitchenWing.add(chimneyCap);

  house.add(kitchenWing);

  // Woven Papyrus Mat + Akatebe Stool + Ensuwa Water Pot + Charcoal Sigiri on shaded veranda
  const mat = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.014, 2.3),
    new THREE.MeshStandardMaterial({
      map: tex.reedMatAlbedo,
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  mat.position.set(-5.38, baseGroundY + 0.308, -3.2);
  mat.receiveShadow = true;
  house.add(mat);

  const stool = buildWoodenStool(helperMats);
  stool.position.set(-5.32, baseGroundY + 0.3, -2.55);
  house.add(stool);

  const clayPot = buildClayWaterPot(helperMats);
  clayPot.position.set(-5.78, baseGroundY + 0.3, 1.35);
  house.add(clayPot);

  const sigiri = buildCharcoalSigiri(helperMats);
  sigiri.position.set(-5.68, baseGroundY + 0.3, 0.35);
  house.add(sigiri);

  // Traditional Eyeyo yard broom leaning neatly against south veranda corner post
  const broomGroup = new THREE.Group();
  broomGroup.name = 'EyeyoYardBroom';
  const broomStrawMat = new THREE.MeshStandardMaterial({ color: '#9f834a', roughness: 0.92 });
  const broomCore = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.72, 10), broomStrawMat);
  broomCore.position.y = 0.36;
  broomCore.castShadow = true;
  broomGroup.add(broomCore);
  const broomTie = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.052, 0.14, 10),
    new THREE.MeshStandardMaterial({ color: '#4d301d', roughness: 0.85 })
  );
  broomTie.position.y = 0.68;
  broomTie.userData.__noCastShadow = true;
  broomGroup.add(broomTie);
  broomGroup.position.set(-4.95, baseGroundY + 0.3, 1.98);
  broomGroup.rotation.z = -0.22;
  broomGroup.rotation.x = 0.14;
  house.add(broomGroup);

  // Pair of Yellow 20L Jerrycans beside veranda steps on the red murram dirt
  const j1 = buildJerrycan('#d49b1a', helperMats, true);
  const j1y = groundHeightAt(-4.48, 0.45);
  j1.position.set(-4.48, j1y, 0.45);
  j1.rotation.y = 0.35;
  house.add(j1);

  const j2 = buildJerrycan('#dfb12d', helperMats, true);
  const j2y = groundHeightAt(-4.52, 0.82);
  j2.position.set(-4.52, j2y, 0.82);
  j2.rotation.y = -0.45;
  house.add(j2);

  batchStaticGroupByMaterial(house, {
    trackedGeos: extraGeos,
    namePrefix: 'HomesteadHouse',
  });
  root.add(house);

  // =========================================================================
  // 2. KILN-FIRED BRICK PERIMETER COMPOUND WALLS & WOODEN SLATTED GATE
  // =========================================================================
  const walls = new THREE.Group();
  walls.name = 'BrickPerimeterWalls';

  const copingMat = new THREE.MeshStandardMaterial({ color: '#8a8278', roughness: 0.88 });

  const addWallSegment = (x1: number, z1: number, x2: number, z2: number, height = 1.85) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const midX = (x1 + x2) * 0.5;
    const midZ = (z1 + z2) * 0.5;
    const baseY = Math.min(groundHeightAt(x1, z1), groundHeightAt(x2, z2)) - 0.15;

    const segGroup = new THREE.Group();
    segGroup.position.set(midX, baseY, midZ);
    segGroup.rotation.y = angle;

    const wallMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, height + 0.15, len), brickMat);
    wallMesh.position.y = (height + 0.15) * 0.5;
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    segGroup.add(wallMesh);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, len + 0.04), copingMat);
    cap.position.y = height + 0.18;
    cap.castShadow = true;
    cap.receiveShadow = true;
    segGroup.add(cap);

    // Brick piers every ~3.4m
    const pierCount = Math.max(2, Math.round(len / 3.4) + 1);
    for (let i = 0; i < pierCount; i++) {
      const zOff = -len * 0.5 + (i / (pierCount - 1)) * len;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.38, height + 0.28, 0.38), brickMat);
      pier.position.set(0, (height + 0.28) * 0.5, zOff);
      pier.castShadow = true;
      pier.receiveShadow = true;
      segGroup.add(pier);

      const pierCap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.46), copingMat);
      pierCap.position.set(0, height + 0.31, zOff);
      pierCap.castShadow = false;
      pierCap.userData.__noCastShadow = true;
      segGroup.add(pierCap);
    }

    walls.add(segGroup);
  };

  // Back brick wall framing rear of compound (z = -8.6), meeting kitchen wing cleanly at x = -6.95
  addWallSegment(-6.95, -8.6, 7.6, -8.6, 1.9);
  // Right brick wall from rear corner down to gate opening
  addWallSegment(7.6, -8.6, 7.6, 2.6, 1.85);
  // Right brick wall continuing after the compound gate
  addWallSegment(7.6, 5.1, 7.6, 9.8, 1.85);

  // Wooden & Iron Slatted Compound Gate (partially ajar at x = 7.6, z in [2.6, 5.1])
  const buildGateLeaf = (width: number) => {
    const leaf = new THREE.Group();
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, width), helperMats.gateFrame);
    topRail.position.set(0, 1.62, width * 0.5);
    topRail.userData.__noCastShadow = true;
    leaf.add(topRail);
    const botRail = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, width), helperMats.gateFrame);
    botRail.position.set(0, 0.16, width * 0.5);
    botRail.userData.__noCastShadow = true;
    leaf.add(botRail);

    const slats = 7;
    for (let i = 0; i < slats; i++) {
      const sz = 0.09 + (i / (slats - 1)) * (width - 0.18);
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.032, 1.48, 0.11), timberMat);
      slat.position.set(0, 0.89, sz);
      slat.castShadow = true;
      leaf.add(slat);
    }
    return leaf;
  };

  const gateY = groundHeightAt(7.6, 3.8);
  const leafA = buildGateLeaf(1.2);
  leafA.position.set(7.6, gateY, 2.65);
  leafA.rotation.y = 0.42; // Partially ajar welcoming sunlight
  walls.add(leafA);

  const leafB = buildGateLeaf(1.2);
  leafB.position.set(7.6, gateY, 5.05);
  leafB.rotation.y = Math.PI - 0.12;
  walls.add(leafB);

  batchStaticGroupByMaterial(walls, {
    trackedGeos: extraGeos,
    namePrefix: 'PerimeterWalls',
  });
  root.add(walls);

  // Subtle weathered wooden garden bench tucked under the mango tree shade
  const bench = new THREE.Group();
  bench.name = 'ShadedCompoundBench';
  const bx = -3.85;
  const bz = 4.65;
  const by = groundHeightAt(bx, bz);
  bench.position.set(bx, by, bz);
  bench.rotation.y = 0.52;

  for (const lz of [-0.55, 0.55]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.08), timberMat);
    leg.position.set(0, 0.19, lz);
    leg.castShadow = true;
    leg.receiveShadow = true;
    bench.add(leg);
  }
  for (const sx of [-0.1, 0.1]) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 1.42), timberMat);
    plank.position.set(sx, 0.4, 0);
    plank.castShadow = true;
    plank.receiveShadow = true;
    bench.add(plank);
  }
  batchStaticGroupByMaterial(bench, {
    trackedGeos: extraGeos,
    namePrefix: 'GardenBench',
  });
  root.add(bench);

  // =========================================================================
  // 3. RUSTIC SLATTED WOODEN GARDEN FENCE (South-West Border: z=8.95, x in [-6.9, 0.2])
  // =========================================================================
  const gardenFence = new THREE.Group();
  gardenFence.name = 'WoodGardenFence';
  const fenceStartX = -6.9;
  const fenceEndX = 0.2;
  const fenceZ = 8.95;
  const fenceLen = fenceEndX - fenceStartX;

  const fencePostGeo = new THREE.CylinderGeometry(0.052, 0.062, 1.06, 8);
  const fencePostCount = 6;
  for (let i = 0; i < fencePostCount; i++) {
    const px = fenceStartX + (i / (fencePostCount - 1)) * fenceLen;
    const pz = fenceZ + Math.sin(i * 1.9) * 0.02;
    const py = groundHeightAt(px, pz);
    const post = new THREE.Mesh(fencePostGeo, timberMat);
    post.position.set(px, py + 0.44, pz);
    post.rotation.z = Math.sin(i * 2.7) * 0.03;
    post.rotation.y = i * 0.9;
    post.castShadow = true;
    post.receiveShadow = true;
    gardenFence.add(post);
  }

  // Two horizontal cross rails spanning between posts (following slope between ends)
  const fenceY0 = groundHeightAt(fenceStartX, fenceZ);
  const fenceY1 = groundHeightAt(fenceEndX, fenceZ);
  const fenceSlope = Math.atan2(fenceY1 - fenceY0, fenceLen);
  const railGeo = new THREE.BoxGeometry(fenceLen + 0.16, 0.055, 0.042);
  for (const ry of [0.28, 0.66]) {
    const rail = new THREE.Mesh(railGeo, timberMat);
    rail.position.set((fenceStartX + fenceEndX) * 0.5, (fenceY0 + fenceY1) * 0.5 + ry, fenceZ - 0.03);
    rail.rotation.z = fenceSlope;
    rail.castShadow = true;
    rail.receiveShadow = true;
    gardenFence.add(rail);
  }

  // Batch fence posts & cross rails cleanly before attaching InstancedMesh pickets
  batchStaticGroupByMaterial(gardenFence, {
    trackedGeos: extraGeos,
    namePrefix: 'WoodGardenFence',
  });

  // Hand-split wooden garden pickets with natural rustic height & tilt variation (1 InstancedMesh)
  const slatTones = ['#8f623d', '#7d5434', '#9c6d45', '#875c39'];
  const picketMat = new THREE.MeshStandardMaterial({
    map: tex.timberAlbedo,
    normalMap: tex.timberNormal,
    color: '#ffffff',
    roughness: 0.82,
    metalness: 0.02,
  });
  extraMats.add(picketMat);
  const slatCount = 34;
  const slatGeo = new THREE.BoxGeometry(0.105, 0.8, 0.024);
  extraGeos.add(slatGeo);
  const picketInst = new THREE.InstancedMesh(slatGeo, picketMat, slatCount);
  picketInst.name = 'WoodGardenFence_Pickets';
  const picketDummy = new THREE.Object3D();
  const picketCol = new THREE.Color();
  for (let i = 0; i < slatCount; i++) {
    const t = i / (slatCount - 1);
    const sx = fenceStartX + 0.14 + t * (fenceLen - 0.28);
    const sz = fenceZ + 0.015 + Math.sin(i * 3.1) * 0.008;
    const sy = groundHeightAt(sx, sz);
    const hScale = 0.92 + ((i * 7) % 5) * 0.035;
    picketDummy.position.set(sx, sy + 0.43 * hScale, sz);
    picketDummy.scale.set(1, hScale, 1);
    picketDummy.rotation.set(Math.cos(i * 2.1) * 0.02, 0, Math.sin(i * 4.3) * 0.045);
    picketDummy.updateMatrix();
    picketInst.setMatrixAt(i, picketDummy.matrix);
    picketInst.setColorAt(i, picketCol.set(slatTones[i % slatTones.length]));
  }
  picketInst.instanceMatrix.needsUpdate = true;
  if (picketInst.instanceColor) picketInst.instanceColor.needsUpdate = true;
  picketInst.computeBoundingSphere();
  picketInst.castShadow = false;
  picketInst.userData.__noCastShadow = true;
  picketInst.receiveShadow = true;
  gardenFence.add(picketInst);
  root.add(gardenFence);

  freezeStaticMatrices(root, true);
  setCompoundArchitectureShadows(root, shadowsEnabled);
  return root;
}

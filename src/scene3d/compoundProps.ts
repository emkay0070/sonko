import * as THREE from 'three';
import { isSharedResource } from './modelLoader';
import { groundHeightAt } from './terrain';

export interface CompoundPropsRig {
  group: THREE.Group;
  readyPromise: Promise<void>;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export function buildCompoundProps(options: {
  isSoftwareGl: boolean;
  shadowsEnabled: () => boolean;
  maxAnisotropy: number;
}): CompoundPropsRig {
  const group = new THREE.Group();
  group.name = 'UgandanCompoundProps';

  const trackedGeos = new Set<THREE.BufferGeometry>();
  const trackedMats = new Set<THREE.Material>();
  const shadowsActive = !options.isSoftwareGl && options.shadowsEnabled();

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.add(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.add(m);
    return m;
  };

  // Multi-part procedural Kampala "Black Mamba" utility bicycle propped beside the slatted gate
  const buildBlackMambaBicycle = () => {
    const bike = new THREE.Group();
    bike.name = 'BlackMambaBicycle';

    const frameMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#1b2025', roughness: 0.38, metalness: 0.72 })
    );
    const chromeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#c4ccd4', roughness: 0.24, metalness: 0.9 })
    );
    const tireMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#1f1d1c', roughness: 0.9, metalness: 0.03 })
    );
    const leatherMat = trackMat(
      new THREE.MeshStandardMaterial({ color: '#4d2b18', roughness: 0.68, metalness: 0.05 })
    );

    const wheelRadius = 0.34;
    const tireGeo = trackGeo(new THREE.TorusGeometry(wheelRadius, 0.028, 10, 28));
    const rimGeo = trackGeo(new THREE.TorusGeometry(wheelRadius - 0.028, 0.012, 8, 28));
    const hubGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.075, 10));
    hubGeo.rotateX(Math.PI / 2);
    const spokeGeo = trackGeo(new THREE.CylinderGeometry(0.003, 0.003, wheelRadius * 1.9, 5));

    const makeWheel = (wx: number) => {
      const w = new THREE.Group();
      w.position.set(wx, wheelRadius, 0);
      const tire = new THREE.Mesh(tireGeo, tireMat);
      tire.castShadow = shadowsActive;
      w.add(tire);
      const rim = new THREE.Mesh(rimGeo, chromeMat);
      w.add(rim);
      const hub = new THREE.Mesh(hubGeo, chromeMat);
      w.add(hub);
      for (let s = 0; s < 6; s++) {
        const sp = new THREE.Mesh(spokeGeo, chromeMat);
        sp.rotation.z = (s / 6) * Math.PI;
        w.add(sp);
      }
      return w;
    };

    bike.add(makeWheel(-0.56));
    bike.add(makeWheel(0.56));

    const addTube = (p1: THREE.Vector3, p2: THREE.Vector3, r: number, mat: THREE.Material) => {
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      const mesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r, r, len, 8)), mat);
      mesh.position.copy(p1).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      mesh.castShadow = shadowsActive;
      bike.add(mesh);
    };

    const pRear = new THREE.Vector3(-0.56, wheelRadius, 0);
    const pBB = new THREE.Vector3(-0.08, 0.31, 0);
    const pSeatTop = new THREE.Vector3(-0.24, 0.84, 0);
    const pHeadTop = new THREE.Vector3(0.38, 0.82, 0);
    const pHeadBot = new THREE.Vector3(0.44, 0.65, 0);
    const pFront = new THREE.Vector3(0.56, wheelRadius, 0);

    addTube(pRear, pBB, 0.015, frameMat);
    addTube(pRear, pSeatTop, 0.013, frameMat);
    addTube(pBB, pSeatTop, 0.017, frameMat);
    addTube(pBB, pHeadBot, 0.019, frameMat);
    addTube(pSeatTop, pHeadTop, 0.017, frameMat);
    addTube(pHeadTop, pHeadBot, 0.02, frameMat);
    addTube(pHeadBot, pFront, 0.016, frameMat);

    // Classic upright handlebars + rubber grips
    const stemTop = new THREE.Vector3(0.35, 0.99, 0);
    addTube(pHeadTop, stemTop, 0.013, chromeMat);
    const barL = new THREE.Vector3(0.28, 1.0, 0.24);
    const barR = new THREE.Vector3(0.28, 1.0, -0.24);
    addTube(stemTop, barL, 0.011, chromeMat);
    addTube(stemTop, barR, 0.011, chromeMat);
    for (const gp of [barL, barR]) {
      const grip = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.09, 8)), tireMat);
      grip.rotation.z = Math.PI * 0.45;
      grip.position.copy(gp);
      bike.add(grip);
    }

    // Sprung leather saddle
    const saddlePost = new THREE.Vector3(-0.26, 0.91, 0);
    addTube(pSeatTop, saddlePost, 0.013, chromeMat);
    const saddle = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.055, 0.14)), leatherMat);
    saddle.position.copy(saddlePost).add(new THREE.Vector3(-0.02, 0.025, 0));
    saddle.castShadow = shadowsActive;
    bike.add(saddle);

    // Heavy-duty Black Mamba rear carrier rack
    const rackTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.02, 0.16)), frameMat);
    rackTop.position.set(-0.52, 0.72, 0);
    rackTop.castShadow = shadowsActive;
    bike.add(rackTop);
    addTube(pRear, new THREE.Vector3(-0.66, 0.72, 0), 0.01, frameMat);

    // Chainring & pedal crank
    const ring = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 0.016, 16)), chromeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.copy(pBB).setZ(0.03);
    bike.add(ring);

    return bike;
  };

  const leanPivot = new THREE.Group();
  leanPivot.add(buildBlackMambaBicycle());
  leanPivot.rotation.x = 0.14; // +Z leans subtly into +X brick wall

  const bikeWrapper = new THREE.Group();
  bikeWrapper.name = 'CompoundBicycle';
  const bx = 7.26;
  const bz = 1.48;
  bikeWrapper.position.set(bx, groundHeightAt(bx, bz) - 0.01, bz);
  bikeWrapper.rotation.y = Math.PI * 0.5 - 0.08;
  bikeWrapper.add(leanPivot);
  group.add(bikeWrapper);

  // Woven Ekibbo winnowing basket & hand pump leaning cleanly beside bike
  const ekibboMat = trackMat(new THREE.MeshStandardMaterial({ color: '#c49d64', roughness: 0.9 }));
  const ekibboProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.01),
    new THREE.Vector2(0.28, 0.075),
    new THREE.Vector2(0.27, 0.085),
    new THREE.Vector2(0.17, 0.022),
    new THREE.Vector2(0.0, 0.014),
  ];
  const ekibboMesh = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(ekibboProfile, 20)), ekibboMat);
  const ekX = 6.96;
  const ekZ = 0.72;
  ekibboMesh.position.set(ekX, groundHeightAt(ekX, ekZ) + 0.005, ekZ);
  ekibboMesh.castShadow = shadowsActive;
  ekibboMesh.receiveShadow = shadowsActive;
  group.add(ekibboMesh);

  // Household Timber-Post Laundry Clothesline along quiet north brick garden border (clear of court & banana clumps)
  const lineGroup = new THREE.Group();
  lineGroup.name = 'HomesteadClothesline';
  const postWoodMat = trackMat(new THREE.MeshStandardMaterial({ color: '#5b3f28', roughness: 0.88 }));
  const wireMat = trackMat(new THREE.MeshStandardMaterial({ color: '#3b3d3f', roughness: 0.5, metalness: 0.6 }));

  const postA = new THREE.Vector3(-2.1, groundHeightAt(-2.1, -7.85), -7.85);
  const postB = new THREE.Vector3(2.8, groundHeightAt(2.8, -7.85), -7.85);
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.048, 0.056, 2.02, 10));
  const crossGeo = trackGeo(new THREE.BoxGeometry(0.05, 0.06, 0.34));

  for (const p of [postA, postB]) {
    const pole = new THREE.Mesh(postGeo, postWoodMat);
    pole.position.set(p.x, p.y + 0.96, p.z);
    pole.castShadow = shadowsActive;
    pole.receiveShadow = shadowsActive;
    lineGroup.add(pole);

    const tee = new THREE.Mesh(crossGeo, postWoodMat);
    tee.position.set(p.x, p.y + 1.9, p.z);
    tee.castShadow = shadowsActive;
    lineGroup.add(tee);
  }

  const lineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(postA.x, postA.y + 1.88, postA.z),
    new THREE.Vector3((postA.x + postB.x) * 0.5, (postA.y + postB.y) * 0.5 + 1.72, -7.85),
    new THREE.Vector3(postB.x, postB.y + 1.88, postB.z),
  ]);
  const wireMesh = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(lineCurve, 18, 0.006, 5, false)), wireMat);
  lineGroup.add(wireMesh);

  const garmentSpecs = [
    { t: 0.22, w: 0.58, h: 0.72, color: '#d8cfb8' }, // Cream cotton sheet/towel
    { t: 0.42, w: 0.46, h: 0.56, color: '#a84f34' }, // Warm terracotta kitenge cloth
    { t: 0.64, w: 0.44, h: 0.52, color: '#39556e' }, // Indigo school uniform shirt
    { t: 0.82, w: 0.52, h: 0.64, color: '#c48f3e' }, // Warm ochre lesu
  ];
  for (const g of garmentSpecs) {
    const pt = lineCurve.getPoint(g.t);
    const clothMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: g.color,
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
      })
    );
    const clothGeo = trackGeo(new THREE.BoxGeometry(g.w, g.h, 0.025));
    const cloth = new THREE.Mesh(clothGeo, clothMat);
    cloth.position.set(pt.x, pt.y - g.h * 0.5 + 0.02, pt.z);
    cloth.rotation.x = 0.05;
    cloth.castShadow = shadowsActive;
    cloth.receiveShadow = shadowsActive;
    lineGroup.add(cloth);
  }
  group.add(lineGroup);

  const setShadowsEnabled = (enabled: boolean) => {
    const active = !options.isSoftwareGl && enabled;
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = active;
        obj.receiveShadow = active;
      }
    });
  };

  const dispose = () => {
    for (const g of trackedGeos) {
      if (!isSharedResource(g)) g.dispose();
    }
    for (const m of trackedMats) {
      if (!isSharedResource(m)) m.dispose();
    }
    trackedGeos.clear();
    trackedMats.clear();
  };

  return { group, readyPromise: Promise.resolve(), setShadowsEnabled, dispose };
}


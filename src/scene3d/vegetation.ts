import * as THREE from 'three';
import { isInsideAnyCleanCompound, isOnMurramRoad } from './murramRoads';
import { CompoundTextureLibrary } from './pbrTextures';
import { buildGrassCoverField } from './proceduralBiomeCover';
import { groundHeightAt } from './terrain';
import { applyNaturalWindShader, SHARED_TREE_WIND_UNIFORMS } from './treeWind';

function buildTaperedBranch(
  points: THREE.Vector3[],
  rStart: number,
  rEnd: number,
  radialSegs: number,
  tubularSegs: number
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, rStart, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringCount = tubularSegs + 1;
  const vertsPerRing = radialSegs + 1;
  const center = new THREE.Vector3();
  const vert = new THREE.Vector3();

  for (let i = 0; i < ringCount; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, center);
    const radiusScale = THREE.MathUtils.lerp(1.0, rEnd / rStart, t);
    for (let j = 0; j < vertsPerRing; j++) {
      const idx = i * vertsPerRing + j;
      vert.fromBufferAttribute(pos, idx);
      vert.sub(center).multiplyScalar(radiusScale).add(center);
      pos.setXYZ(idx, vert.x, vert.y, vert.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface VegetationRig {
  group: THREE.Group;
  updateWind: (timeSec: number) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

export function buildUgandanVegetation(
  tex: CompoundTextureLibrary,
  options?: { isSoftwareGl?: boolean; shadowsEnabled?: boolean; maxAnisotropy?: number }
): VegetationRig {
  const group = new THREE.Group();
  group.name = 'UgandanCompoundVegetation';
  const isSoftwareGl = Boolean(options?.isSoftwareGl);
  const shadowsActive = !isSoftwareGl && (options?.shadowsEnabled ?? true);
  const maxAniso = options?.maxAnisotropy ?? 4;

  // =========================================================================
  // 1. HERO MATURE UGANDAN MANGO TREE (*OMUYEMBE*) AT (-5.4, 4.4)
  // =========================================================================
  const mango = new THREE.Group();
  mango.name = 'HeroMangoTree';
  const mx = -5.4;
  const mz = 4.4;
  const my = groundHeightAt(mx, mz);
  mango.position.set(mx, my, mz);

  const barkMap = tex.barkAlbedo.clone();
  barkMap.repeat.set(2.2, 5.5);
  barkMap.needsUpdate = true;
  const barkNorm = tex.barkNormal.clone();
  barkNorm.repeat.set(2.2, 5.5);
  barkNorm.needsUpdate = true;

  const barkMat = new THREE.MeshStandardMaterial({
    map: barkMap,
    normalMap: barkNorm,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.92,
    metalness: 0.01,
  });
  // Keep trunk & root buttresses firmly planted (<=1.5m), flex upper scaffold limbs with crown
  applyNaturalWindShader(barkMat, {
    swayScaleM: 0.072,
    flutterScaleM: 0,
    heightMode: 'worldMeters',
    heightBaseM: 1.5,
    refHeightM: 4.3,
    useModelRoot: true,
    bendExponent: 1.75,
  });

  // Main gnarled trunk curving organically upward
  const trunkPts = [
    new THREE.Vector3(0, -0.15, 0),
    new THREE.Vector3(0.08, 0.85, -0.05),
    new THREE.Vector3(0.24, 1.85, -0.12),
    new THREE.Vector3(0.32, 2.65, -0.04),
  ];
  const trunkMesh = new THREE.Mesh(buildTaperedBranch(trunkPts, 0.44, 0.27, 14, 18), barkMat);
  trunkMesh.castShadow = shadowsActive;
  trunkMesh.receiveShadow = shadowsActive;
  mango.add(trunkMesh);

  // Exposed surface root buttresses gripping red murram soil
  for (let r = 0; r < 5; r++) {
    const a = (r / 5) * Math.PI * 2 + 0.3;
    const rootPts = [
      new THREE.Vector3(Math.cos(a) * 0.22, 0.35, Math.sin(a) * 0.22),
      new THREE.Vector3(Math.cos(a) * 0.56, 0.08, Math.sin(a) * 0.56),
      new THREE.Vector3(Math.cos(a) * 0.95, -0.08, Math.sin(a) * 0.95),
    ];
    const rootMesh = new THREE.Mesh(buildTaperedBranch(rootPts, 0.14, 0.035, 8, 10), barkMat);
    rootMesh.castShadow = shadowsActive;
    rootMesh.receiveShadow = shadowsActive;
    mango.add(rootMesh);
  }

  // Scaffold limbs & secondary branches supporting dense canopy sprays
  const crownTips: THREE.Vector3[] = [];
  const limbTargets = [
    new THREE.Vector3(2.3, 4.35, -0.95),
    new THREE.Vector3(1.85, 4.55, 1.45),
    new THREE.Vector3(-0.35, 4.95, 2.05),
    new THREE.Vector3(-1.95, 4.45, 0.35),
    new THREE.Vector3(-1.2, 4.6, -1.75),
    new THREE.Vector3(0.55, 5.45, -0.15),
  ];

  const rng = mulberry(2026);
  limbTargets.forEach((tip, i) => {
    const start = new THREE.Vector3(0.28, 2.35 + (i % 2) * 0.25, -0.05);
    const mid = start.clone().lerp(tip, 0.52);
    mid.y += 0.35;
    mid.x += (rng() - 0.5) * 0.4;
    const limb = new THREE.Mesh(buildTaperedBranch([start, mid, tip], 0.21, 0.075, 10, 14), barkMat);
    limb.castShadow = shadowsActive;
    limb.receiveShadow = shadowsActive;
    mango.add(limb);

    crownTips.push(tip.clone());

    // 3 secondary branches splitting from each primary scaffold limb
    for (let s = 0; s < 3; s++) {
      const branchOrigin = start.clone().lerp(tip, 0.58 + s * 0.16);
      const subTip = tip
        .clone()
        .add(new THREE.Vector3((rng() - 0.5) * 2.1, 0.25 + rng() * 0.9, (rng() - 0.5) * 2.1));
      const subMid = branchOrigin.clone().lerp(subTip, 0.5);
      subMid.y += 0.18;
      const subMesh = new THREE.Mesh(
        buildTaperedBranch([branchOrigin, subMid, subTip], 0.085, 0.028, 7, 10),
        barkMat
      );
      subMesh.castShadow = shadowsActive;
      subMesh.receiveShadow = shadowsActive;
      mango.add(subMesh);
      crownTips.push(subTip);
    }
  });

  // Crossed Leaf Cluster Spray Geometry (2 crossed cards per spray for 3D volumetric silhouette)
  const cardA = new THREE.PlaneGeometry(0.76, 0.76);
  const cardB = new THREE.PlaneGeometry(0.76, 0.76);
  cardB.rotateY(Math.PI * 0.5);
  cardB.rotateZ(0.22);

  // Merge cardA + cardB into one 2-quad spray geometry cleanly
  const mergeQuads = (g1: THREE.BufferGeometry, g2: THREE.BufferGeometry) => {
    const p1 = g1.attributes.position.array as Float32Array;
    const p2 = g2.attributes.position.array as Float32Array;
    const n1 = g1.attributes.normal.array as Float32Array;
    const n2 = g2.attributes.normal.array as Float32Array;
    const u1 = g1.attributes.uv.array as Float32Array;
    const u2 = g2.attributes.uv.array as Float32Array;
    const i1 = g1.index!.array;
    const i2 = g2.index!.array;

    const merged = new THREE.BufferGeometry();
    const pos = new Float32Array(p1.length + p2.length);
    pos.set(p1, 0);
    pos.set(p2, p1.length);
    const nrm = new Float32Array(n1.length + n2.length);
    nrm.set(n1, 0);
    nrm.set(n2, n1.length);
    const uvs = new Float32Array(u1.length + u2.length);
    uvs.set(u1, 0);
    uvs.set(u2, u1.length);

    const vOffset = p1.length / 3;
    const idx = new Uint16Array(i1.length + i2.length);
    idx.set(i1, 0);
    for (let k = 0; k < i2.length; k++) idx[i1.length + k] = i2[k] + vOffset;

    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    merged.setIndex(new THREE.BufferAttribute(idx, 1));
    g1.dispose();
    g2.dispose();
    return merged;
  };

  const sprayGeo = mergeQuads(cardA, cardB);
  const mangoLeafMat = new THREE.MeshStandardMaterial({
    map: tex.mangoLeafMap,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.56,
    metalness: 0.02,
  });
  // Exact same macro bend + model root as barkMat so canopy sprays stay locked to branches, plus delicate leaf flutter
  applyNaturalWindShader(mangoLeafMat, {
    swayScaleM: 0.072,
    flutterScaleM: 0.028,
    heightMode: 'worldMeters',
    heightBaseM: 1.5,
    refHeightM: 4.3,
    useModelRoot: true,
    bendExponent: 1.75,
  });

  const spraysPerTip = 24;
  const totalSprays = crownTips.length * spraysPerTip;
  const canopyInst = new THREE.InstancedMesh(sprayGeo, mangoLeafMat, totalSprays);
  canopyInst.name = 'MangoCanopyFoliage';
  canopyInst.castShadow = false;
  canopyInst.receiveShadow = false;
  canopyInst.userData.__noCastShadow = true;
  canopyInst.userData.__noReceiveShadow = true;

  const dummy = new THREE.Object3D();
  const cLeaf = new THREE.Color();
  let sIdx = 0;

  for (const tip of crownTips) {
    for (let k = 0; k < spraysPerTip; k++) {
      const rDist = 0.25 + Math.pow(rng(), 0.7) * 1.15;
      const theta = rng() * Math.PI * 2;
      const phi = (rng() - 0.35) * Math.PI * 0.85;
      const px = tip.x + Math.cos(theta) * Math.cos(phi) * rDist;
      const py = tip.y + Math.sin(phi) * rDist * 0.68;
      const pz = tip.z + Math.sin(theta) * Math.cos(phi) * rDist;

      dummy.position.set(px, py, pz);
      dummy.rotation.set(
        (rng() - 0.5) * 1.1,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 1.1
      );
      const sc = 0.85 + rng() * 0.65;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(sIdx, dummy.matrix);

      // Sunlit upper canopy slightly brighter warm olive; lower shaded interior darker green
      const heightTint = THREE.MathUtils.clamp((py - 3.6) / 2.6, 0, 1);
      cLeaf.set('#304c1c').lerp(new THREE.Color('#64882e'), heightTint * (0.4 + rng() * 0.6));
      canopyInst.setColorAt(sIdx, cLeaf);
      sIdx++;
    }
  }
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  canopyInst.computeBoundingSphere();
  mango.add(canopyInst);
  group.add(mango);

  // =========================================================================
  // 2. EAST AFRICAN BANANA / MATOOKE CLUMPS (*EKITOOKE*)
  // =========================================================================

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

  // Curved arched banana leaf blade geometry (arching outward & drooping gracefully)
  const makeBananaBladeGeo = (length: number, width: number, droop: number) => {
    const geo = new THREE.PlaneGeometry(width, length, 4, 10);
    // Shift pivot to base of leaf petiole (bottom y = 0)
    geo.translate(0, length * 0.5, 0);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const t = vy / length;
      // Arched parabolic droop forward along +Z + slight V-fold across central midrib
      const arcZ = t * t * length * droop;
      const archY = Math.sin(t * Math.PI * 0.72) * length * 0.86;
      const vFold = Math.abs(vx) * 0.16;
      pos.setXYZ(i, vx, archY + vFold, arcZ);
    }
    geo.computeVertexNormals();
    return geo;
  };

  const bananaLeafMat = new THREE.MeshStandardMaterial({
    map: tex.bananaLeafMap,
    normalMap: tex.bananaLeafNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: tex.bananaLeafRoughness,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.52,
    metalness: 0.03,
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
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.10 * smoothstep(0.2, 0.95, vLeafUv.y);
        `
      );
  };
  bananaLeafMat.customProgramCacheKey = () => 'sonko-banana-translucency-v1';

  applyNaturalWindShader(bananaLeafMat, {
    swayScaleM: 0.085,
    flutterScaleM: 0.024,
    heightMode: 'uv',
    bendExponent: 1.45,
  });

  const fingerGeo = new THREE.CylinderGeometry(0.024, 0.018, 0.15, 7);
  const peduncleGeo = new THREE.CylinderGeometry(0.024, 0.016, 0.42, 8);
  const bellGeo = new THREE.SphereGeometry(0.055, 10, 8);
  bellGeo.scale(0.82, 1.45, 0.82);

  const spawnMatookeClump = (bx: number, bz: number, seed: number, scaleFactor = 1.0) => {
    const clumpRng = mulberry(seed);
    const bananaClump = new THREE.Group();
    bananaClump.name = `MatookeBananaClump_${seed}`;
    bananaClump.position.set(bx, groundHeightAt(bx, bz), bz);
    bananaClump.scale.setScalar(scaleFactor);

    const pseudostems = [
      { dx: 0.0, dz: 0.0, h: 2.65, rad: 0.14, leanX: -0.05, leanZ: 0.06, leaves: 7, hasFruit: true },
      { dx: -0.62, dz: 0.35, h: 2.15, rad: 0.11, leanX: -0.1, leanZ: 0.12, leaves: 6, hasFruit: false },
      { dx: 0.55, dz: 0.48, h: 1.85, rad: 0.1, leanX: 0.11, leanZ: 0.09, leaves: 5, hasFruit: false },
      { dx: -0.25, dz: -0.52, h: 1.35, rad: 0.08, leanX: -0.06, leanZ: -0.08, leaves: 4, hasFruit: false },
    ];

    pseudostems.forEach((st, idx) => {
      const stemGrp = new THREE.Group();
      stemGrp.position.set(st.dx, 0, st.dz);
      stemGrp.rotation.set(st.leanZ, idx * 0.9 + seed * 0.13, -st.leanX);

      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(st.rad * 0.76, st.rad * 1.15, st.h, 12),
        bananaStemMat
      );
      trunk.position.y = st.h * 0.5;
      trunk.castShadow = shadowsActive;
      trunk.receiveShadow = shadowsActive;
      stemGrp.add(trunk);

      // Dry brownish peeled leaf sheath near lower stalk base
      const sheath = new THREE.Mesh(
        new THREE.CylinderGeometry(st.rad * 1.18, st.rad * 1.24, st.h * 0.25, 10),
        bananaSheathMat
      );
      sheath.position.y = st.h * 0.12;
      sheath.userData.__noCastShadow = true;
      stemGrp.add(sheath);

      // Hanging green matooke banana bunch + dark purple banana bell (empumumpu) on primary pseudostem
      if (st.hasFruit) {
        const bunchGrp = new THREE.Group();
        bunchGrp.position.set(st.rad * 1.45, st.h * 0.82, st.rad * 0.65);
        bunchGrp.rotation.z = -0.22;

        const stalk = new THREE.Mesh(peduncleGeo, bananaStemMat);
        stalk.position.y = -0.18;
        stalk.castShadow = shadowsActive;
        bunchGrp.add(stalk);

        for (let hand = 0; hand < 4; hand++) {
          const ringY = -0.04 - hand * 0.095;
          const handCount = 7 - hand;
          const ringRad = 0.082 - hand * 0.011;
          for (let f = 0; f < handCount; f++) {
            const ang = (f / handCount) * Math.PI * 2 + hand * 0.35;
            const finger = new THREE.Mesh(fingerGeo, matookeFruitMat);
            finger.position.set(Math.cos(ang) * ringRad, ringY, Math.sin(ang) * ringRad);
            finger.rotation.z = -Math.cos(ang) * 0.55;
            finger.rotation.x = Math.sin(ang) * 0.55;
            finger.castShadow = false;
            finger.userData.__noCastShadow = true;
            bunchGrp.add(finger);
          }
        }

        const bell = new THREE.Mesh(bellGeo, empumumpuMat);
        bell.position.y = -0.45;
        bell.castShadow = false;
        bell.userData.__noCastShadow = true;
        bunchGrp.add(bell);

        stemGrp.add(bunchGrp);
      }

      const crown = new THREE.Group();
      crown.position.y = st.h * 0.95;

      for (let l = 0; l < st.leaves; l++) {
        const a = (l / st.leaves) * Math.PI * 2 + clumpRng() * 0.45;
        const bladeLen = 1.45 + clumpRng() * 0.55;
        const bladeW = 0.44 + clumpRng() * 0.12;
        const droop = 0.45 + (l % 3) * 0.18;
        const blade = new THREE.Mesh(makeBananaBladeGeo(bladeLen, bladeW, droop), bananaLeafMat);
        blade.rotation.y = a;
        blade.rotation.x = 0.25 + (l % 2) * 0.22;
        blade.castShadow = false;
        blade.receiveShadow = false;
        blade.userData.__noCastShadow = true;
        blade.userData.__noReceiveShadow = true;
        crown.add(blade);
      }
      stemGrp.add(crown);
      bananaClump.add(stemGrp);
    });

    group.add(bananaClump);
  };

  // Primary Matooke clump + rear-left corner clump + inner corner clump (all neatly inside clean compound walls)
  spawnMatookeClump(5.9, -6.9, 3101, 1.0);
  spawnMatookeClump(-5.7, -7.8, 3207, 0.92);
  spawnMatookeClump(5.95, 8.15, 3319, 0.86);

  // =========================================================================
  // 3. FAR-WORLD MULTI-INSTANCE 3D GRASS COVER (Clean Compounds & Roads Preserved!)
  //    - Main compound & neighbor homestead perimeters remain swept red murram free of grass & forest
  //    - Murram road network stays completely clear of grass
  //    - Dense 15,000+ instanced 3D clumps carpet terraced hills, valleys & far woodlands (r = 18m .. 120m)
  // =========================================================================
  const grassField = buildGrassCoverField({
    seed: 202608,
    isSoftwareGl,
    receiveShadow: false,
    minTallGrassRadius: 23.0,
    customExclude: (x, z) =>
      isInsideAnyCleanCompound(x, z, 2.2) || isOnMurramRoad(x, z, 0.45),
    circles: [
      // Outer meadow transition beyond clean home perimeter (18.5m - 34m)
      {
        cx: 0,
        cz: 0,
        innerRadius: 18.5,
        outerRadius: 34.0,
        count: 1800,
        variantWeights: [0.06, 0.46, 0.22, 0.26],
        minScale: 0.95,
        maxScale: 1.5,
        drynessBias: 0.34,
      },
      // Rolling terraced hillsides & savanna groves (34m - 62m)
      {
        cx: 0,
        cz: 0,
        innerRadius: 34.0,
        outerRadius: 62.0,
        count: 2800,
        variantWeights: [0.02, 0.34, 0.22, 0.42],
        minScale: 1.15,
        maxScale: 1.78,
        drynessBias: 0.38,
      },
      // Far hillside slopes, ridge terraces & forest floor (62m - 92m)
      {
        cx: 0,
        cz: 0,
        innerRadius: 62.0,
        outerRadius: 92.0,
        count: 2000,
        variantWeights: [0, 0.28, 0.24, 0.48],
        minScale: 1.38,
        maxScale: 2.08,
        drynessBias: 0.42,
      },
      // Outer horizon highland grass sweep for drone flights (92m - 120m)
      {
        cx: 0,
        cz: 0,
        innerRadius: 92.0,
        outerRadius: 120.0,
        count: 1100,
        variantWeights: [0, 0.22, 0.22, 0.56],
        minScale: 1.55,
        maxScale: 2.35,
        drynessBias: 0.46,
      },
    ],
  });
  group.add(grassField.group);

  // =========================================================================
  // 3B. FALLEN DRIED MANGO LEAVES (Ground scatter under tree, veranda & walls)
  // =========================================================================
  const fallenLeafGeo = new THREE.PlaneGeometry(0.11, 0.042, 2, 1);
  fallenLeafGeo.rotateX(-Math.PI / 2);
  const flPos = fallenLeafGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < flPos.count; i++) {
    const lx = flPos.getX(i);
    const lz = flPos.getZ(i);
    flPos.setY(i, Math.abs(lx) * 0.18 + Math.abs(lz) * 0.14);
  }
  fallenLeafGeo.computeVertexNormals();

  const fallenLeafMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.88,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });

  const leafSpots: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < 110; i++) {
    const a = rng() * Math.PI * 2;
    const r = 0.45 + Math.pow(rng(), 0.72) * 3.1;
    leafSpots.push({ x: -5.4 + Math.cos(a) * r, z: 4.4 + Math.sin(a) * r });
  }
  for (let i = 0; i < 32; i++) {
    leafSpots.push({ x: -4.45 + (rng() - 0.5) * 0.65, z: -5.8 + rng() * 8.0 });
  }
  for (let i = 0; i < 22; i++) {
    leafSpots.push({ x: -5.2 + rng() * 12.2, z: -8.15 + (rng() - 0.5) * 0.75 });
  }
  for (let i = 0; i < 20; i++) {
    leafSpots.push({ x: 7.05 + (rng() - 0.5) * 0.75, z: -7.5 + rng() * 16.0 });
  }

  const fallenLeavesInst = new THREE.InstancedMesh(fallenLeafGeo, fallenLeafMat, leafSpots.length);
  fallenLeavesInst.name = 'FallenDriedMangoLeaves';
  fallenLeavesInst.castShadow = false;
  fallenLeavesInst.userData.__noCastShadow = true;
  fallenLeavesInst.receiveShadow = shadowsActive;

  const dryPalettes = ['#7c5628', '#8d642e', '#a47738', '#684522', '#956a32'];
  leafSpots.forEach((ls, idx) => {
    const ly = groundHeightAt(ls.x, ls.z);
    dummy.position.set(ls.x, ly + 0.008, ls.z);
    dummy.rotation.set((rng() - 0.5) * 0.24, rng() * Math.PI * 2, (rng() - 0.5) * 0.24);
    const sc = 0.75 + rng() * 0.75;
    dummy.scale.set(sc, sc, sc * (0.85 + rng() * 0.4));
    dummy.updateMatrix();
    fallenLeavesInst.setMatrixAt(idx, dummy.matrix);
    cLeaf.set(dryPalettes[idx % dryPalettes.length]);
    fallenLeavesInst.setColorAt(idx, cLeaf);
  });
  fallenLeavesInst.instanceMatrix.needsUpdate = true;
  if (fallenLeavesInst.instanceColor) fallenLeavesInst.instanceColor.needsUpdate = true;
  fallenLeavesInst.computeBoundingSphere();
  group.add(fallenLeavesInst);

  return {
    group,
    updateWind: (timeSec: number) => {
      SHARED_TREE_WIND_UNIFORMS.uWindTime.value = timeSec;
    },
    setShadowsEnabled: (enabled: boolean) => {
      const active = !isSoftwareGl && enabled;
      group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = active && !obj.userData.__noCastShadow;
          obj.receiveShadow = active && !obj.userData.__noReceiveShadow;
        }
      });
      grassField.setShadowsEnabled(enabled);
    },
    dispose: () => {
      grassField.dispose();
      fallenLeavesInst.dispose();
      fallenLeafGeo.dispose();
      fallenLeafMat.dispose();
      canopyInst.dispose();
      sprayGeo.dispose();
      mangoLeafMat.dispose();
      barkMap.dispose();
      barkNorm.dispose();
      barkMat.dispose();
      bananaStemMat.dispose();
      bananaSheathMat.dispose();
      matookeFruitMat.dispose();
      empumumpuMat.dispose();
      bananaLeafMat.dispose();
      fingerGeo.dispose();
      peduncleGeo.dispose();
      bellGeo.dispose();
    },
  };
}

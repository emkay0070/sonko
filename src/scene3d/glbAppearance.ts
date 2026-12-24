import * as THREE from 'three';
import { CompoundTextureLibrary } from './pbrTextures';

export type SkinTonePreset = 'original' | 'ebony' | 'mahogany' | 'chestnut' | 'umber';
export type OutfitStylePreset =
  | 'original'
  | 'kitenge'
  | 'plaid'
  | 'red_jersey'
  | 'mustard'
  | 'indigo'
  | 'forest';
export type ShoeStylePreset = 'original' | 'brown_leather' | 'black_bata' | 'dusty_canvas';

export interface CharacterAppearance {
  skinTone: SkinTonePreset;
  outfitStyle: OutfitStylePreset;
  shoeStyle: ShoeStylePreset;
}

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  skinTone: 'original',
  outfitStyle: 'original',
  shoeStyle: 'original',
};

export const SKIN_TONE_OPTIONS: Array<{ id: SkinTonePreset; label: string; hex: string }> = [
  { id: 'original', label: 'Original', hex: '#c8b8ad' },
  { id: 'ebony', label: 'Deep Ebony', hex: '#381e15' },
  { id: 'mahogany', label: 'Mahogany', hex: '#4d291c' },
  { id: 'chestnut', label: 'Chestnut', hex: '#683926' },
  { id: 'umber', label: 'Golden Umber', hex: '#814c33' },
];

export const OUTFIT_STYLE_OPTIONS: Array<{
  id: OutfitStylePreset;
  label: string;
  hex: string;
}> = [
  { id: 'original', label: 'Original', hex: '#c7c1b8' },
  { id: 'kitenge', label: 'Kitenge Print', hex: '#94281b' },
  { id: 'plaid', label: 'School Plaid', hex: '#1e3c5c' },
  { id: 'red_jersey', label: 'Cranes Red', hex: '#a82820' },
  { id: 'mustard', label: 'Sunlit Ochre', hex: '#cf9532' },
  { id: 'indigo', label: 'Kampala Blue', hex: '#284a6e' },
  { id: 'forest', label: 'Bush Green', hex: '#2a5636' },
];

export const SHOE_STYLE_OPTIONS: Array<{ id: ShoeStylePreset; label: string; hex: string }> = [
  { id: 'original', label: 'Original', hex: '#a89f96' },
  { id: 'brown_leather', label: 'Brown Bata', hex: '#4b2b1a' },
  { id: 'black_bata', label: 'Black Bata', hex: '#1a1919' },
  { id: 'dusty_canvas', label: 'Murram Canvas', hex: '#8b5e49' },
];

/**
 * Samples average linear luminance of a texture once so melanin skin remapping preserves
 * pores, cheek/lip gradients, and knuckle detail cleanly regardless of base texture brightness.
 */
function sampleTextureLinearLum(tex: THREE.Texture | null): number {
  if (!tex || !tex.image) return 0.25;
  const cached = tex.userData.__avgLinearLum as number | undefined;
  if (typeof cached === 'number') return cached;

  try {
    const img = tex.image as CanvasImageSource & { width?: number; height?: number };
    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 0.25;
    ctx.drawImage(img, 0, 0, 24, 24);
    const data = ctx.getImageData(0, 0, 24, 24).data;
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 20) continue;
      const lr = Math.pow(data[i] / 255, 2.2);
      const lg = Math.pow(data[i + 1] / 255, 2.2);
      const lb = Math.pow(data[i + 2] / 255, 2.2);
      const l = lr * 0.299 + lg * 0.587 + lb * 0.114;
      if (l > 0.01 && l < 0.92) {
        sum += l;
        count++;
      }
    }
    const avg = count > 0 ? Math.max(0.04, Math.min(0.7, sum / count)) : 0.25;
    tex.userData.__avgLinearLum = avg;
    return avg;
  } catch {
    return 0.25;
  }
}

function snapshotMaterialDefaults(mat: THREE.MeshStandardMaterial) {
  if (mat.userData.__snapshotSaved) return;
  mat.userData.__snapshotSaved = true;
  mat.userData.__origColor = mat.color.clone();
  mat.userData.__origRoughness = mat.roughness;
  mat.userData.__origOpacity = mat.opacity;
  mat.userData.__origNormalScale = mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1);
}

/**
 * Applies live customizable skin tone, outfit fabric/pattern, and shoe finish
 * directly to a loaded Blender GLB character without losing baked creases, pores, or normal maps.
 */
export interface CustomGLBColors {
  primaryColor?: string;
  accentColor?: string;
  irisColor?: string;
  hairColor?: string;
}

/**
 * Attaches Pixar-style Pre-Integrated Skin Subsurface Scattering (RGB wrap diffuse +
 * warm hemoglobin shadow-terminator bloom + backlit thin-tissue rim translucency)
 * to any MeshStandardMaterial/MeshPhysicalMaterial via Three.js r187 RE_Direct_Physical injection.
 */
export function applyPixarSkinSSSShader(
  mat: THREE.MeshStandardMaterial,
  customToneUniforms?: {
    uTargetSkinColor: { value: THREE.Color };
    uSkinBaseLum: { value: number };
  }
) {
  const hasCustom = Boolean(customToneUniforms);
  mat.onBeforeCompile = (shader) => {
    if (customToneUniforms) {
      shader.uniforms.uTargetSkinColor = customToneUniforms.uTargetSkinColor;
      shader.uniforms.uSkinBaseLum = customToneUniforms.uSkinBaseLum;
      shader.fragmentShader =
        `uniform vec3 uTargetSkinColor;\nuniform float uSkinBaseLum;\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
          #include <color_fragment>
          float skLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          float relDetail = clamp(skLum / max(uSkinBaseLum, 0.04), 0.42, 1.48);
          vec3 warmShadow = uTargetSkinColor * vec3(0.92, 0.84, 0.80);
          vec3 skinCalibrated = mix(warmShadow, uTargetSkinColor * 1.08, smoothstep(0.42, 1.35, relDetail)) * relDetail;
          diffuseColor.rgb = mix(diffuseColor.rgb, skinCalibrated, 0.92);
          `
        );
    }

    const physicalParsPatch = THREE.ShaderChunk.lights_physical_pars_fragment.replace(
      'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
      `
      reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );
      float rawNL_sss = dot( geometryNormal, directLight.direction );
      vec3 sssRgbWrap = vec3(
        smoothstep( -0.46, 0.72, rawNL_sss ),
        smoothstep( -0.22, 0.86, rawNL_sss ),
        smoothstep( -0.08, 0.94, rawNL_sss )
      );
      vec3 sssWrapAdd = max( vec3( 0.0 ), sssRgbWrap - vec3( dotNL ) ) * directLight.color * vec3( 0.42, 0.15, 0.085 );
      float backTrans_sss = pow( saturate( dot( geometryViewDir, -directLight.direction ) * 0.5 + 0.5 ), 2.8 ) * ( 1.0 - saturate( rawNL_sss ) );
      vec3 sssRimAdd = backTrans_sss * directLight.color * vec3( 0.19, 0.055, 0.030 );
      reflectedLight.directDiffuse += ( sssWrapAdd + sssRimAdd ) * material.diffuseContribution * RECIPROCAL_PI;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_pars_fragment>',
      physicalParsPatch
    );
  };
  mat.customProgramCacheKey = () =>
    hasCustom ? 'sonko-pixar-skin-sss-custom-v4' : 'sonko-pixar-skin-sss-v4';
  mat.needsUpdate = true;
}

export function applyGLBCharacterAppearance(
  model: THREE.Object3D,
  appearance: CharacterAppearance,
  textures: CompoundTextureLibrary,
  customColors?: CustomGLBColors
) {
  const skinSpec = SKIN_TONE_OPTIONS.find((s) => s.id === appearance.skinTone);
  const outfitSpec = OUTFIT_STYLE_OPTIONS.find((o) => o.id === appearance.outfitStyle);
  const shoeSpec = SHOE_STYLE_OPTIONS.find((s) => s.id === appearance.shoeStyle);

  // Measure outfit and skin texture baseline luminance once if needed
  let outfitAvgLum = 0.35;
  let skinAvgLum = 0.22;
  let headSkinAvgLum = 0.22;
  let earAvgLum = 0.22;

  const isSkinMat = (n: string) =>
    n === 'Skin' || n === 'HeadSkin' || n === 'EarSkin' || /^Mat_BCF02_Skin/i.test(n);
  const isTopMat = (n: string) => n === 'Outfit' || /^Mat_BCF02_CottonTop/i.test(n);
  const isBottomsMat = (n: string) => /^Mat_BCF02_Shorts/i.test(n);
  const isHairMat = (n: string) => /^Mat_BCF02_Hair/i.test(n);
  const isEyeMat = (n: string) => n === 'Eyes' || n === 'Eye' || /^Mat_BCF02_Eyes/i.test(n);

  model.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const rawMat of mats) {
      if (!(rawMat instanceof THREE.MeshStandardMaterial)) continue;
      if ((rawMat.name === 'Skin' || /^Mat_BCF02_Skin/i.test(rawMat.name)) && rawMat.map) {
        skinAvgLum = sampleTextureLinearLum(rawMat.map);
      } else if (rawMat.name === 'HeadSkin' && rawMat.map) {
        headSkinAvgLum = sampleTextureLinearLum(rawMat.map);
      } else if (rawMat.name === 'EarSkin' && rawMat.map) {
        earAvgLum = sampleTextureLinearLum(rawMat.map);
      } else if (isTopMat(rawMat.name) && rawMat.map) {
        outfitAvgLum = sampleTextureLinearLum(rawMat.map);
      }
    }
  });

  model.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (!(mat instanceof THREE.MeshStandardMaterial)) continue;
      snapshotMaterialDefaults(mat);

      const mName = mat.name;

      // 1. Skin, HeadSkin, EarSkin, Mat_BCF02_Skin & Skin details
      if (isSkinMat(mName)) {
        const baseLum =
          mName === 'HeadSkin' ? headSkinAvgLum : mName === 'EarSkin' ? earAvgLum : skinAvgLum;
        if (appearance.skinTone === 'original' || !skinSpec) {
          mat.color.copy(mat.userData.__origColor as THREE.Color);
          mat.userData.__skinUniform = null;
          applyPixarSkinSSSShader(mat);
        } else {
          const targetLinear = new THREE.Color(skinSpec.hex);
          mat.color.set('#ffffff');
          const uniforms = (mat.userData.__skinUniform as {
            uTargetSkinColor: { value: THREE.Color };
            uSkinBaseLum: { value: number };
          }) ?? {
            uTargetSkinColor: { value: targetLinear.clone() },
            uSkinBaseLum: { value: baseLum },
          };
          uniforms.uTargetSkinColor.value.copy(targetLinear);
          uniforms.uSkinBaseLum.value = baseLum;
          mat.userData.__skinUniform = uniforms;
          applyPixarSkinSSSShader(mat, uniforms);
        }
      } else if (mName === 'Skin details') {
        if (appearance.skinTone === 'original' || !skinSpec) {
          mat.color.copy(mat.userData.__origColor as THREE.Color);
          mat.opacity = mat.userData.__origOpacity as number;
        } else {
          mat.color.set(skinSpec.hex).lerp(new THREE.Color('#2a150e'), 0.25);
          mat.opacity = 0.52;
        }
        mat.needsUpdate = true;
      }

      // 2. Top / Kitenge Fabrics & Solid Dyes (preserving cloth folds & normal maps!)
      else if (isTopMat(mName)) {
        const hasCustomPrimary = Boolean(customColors?.primaryColor);
        if (!hasCustomPrimary && (appearance.outfitStyle === 'original' || !outfitSpec)) {
          mat.color.copy(mat.userData.__origColor as THREE.Color);
          mat.roughness = mat.userData.__origRoughness as number;
          mat.onBeforeCompile = () => {};
          mat.customProgramCacheKey = () => 'glb-outfit-orig';
          mat.needsUpdate = true;
        } else {
          const isPattern =
            !hasCustomPrimary &&
            (appearance.outfitStyle === 'kitenge' ||
              appearance.outfitStyle === 'plaid' ||
              appearance.outfitStyle === 'red_jersey');

          const patternTex =
            appearance.outfitStyle === 'kitenge'
              ? textures.kitengeSkirtAlbedo
              : appearance.outfitStyle === 'plaid'
                ? textures.plaidDressAlbedo
                : textures.redJerseyAlbedo;

          const dyeCol = new THREE.Color(customColors?.primaryColor ?? outfitSpec?.hex ?? '#15803D');
          const accCol = new THREE.Color(customColors?.accentColor ?? '#FBBF24');
          mat.color.set('#ffffff');
          mat.roughness = 0.86;

          const uniforms = (mat.userData.__outfitUniform as {
            uPatternMap: { value: THREE.Texture };
            uUsePattern: { value: number };
            uDyeColor: { value: THREE.Color };
            uAccentColor: { value: THREE.Color };
            uHasAccentStripe: { value: number };
            uOutfitBaseLum: { value: number };
          }) ?? {
            uPatternMap: { value: patternTex },
            uUsePattern: { value: isPattern ? 1.0 : 0.0 },
            uDyeColor: { value: dyeCol.clone() },
            uAccentColor: { value: accCol.clone() },
            uHasAccentStripe: { value: customColors?.accentColor ? 1.0 : 0.0 },
            uOutfitBaseLum: { value: outfitAvgLum },
          };

          uniforms.uPatternMap.value = patternTex;
          uniforms.uUsePattern.value = isPattern ? 1.0 : 0.0;
          uniforms.uDyeColor.value.copy(dyeCol);
          uniforms.uAccentColor.value.copy(accCol);
          uniforms.uHasAccentStripe.value = customColors?.accentColor ? 1.0 : 0.0;
          uniforms.uOutfitBaseLum.value = outfitAvgLum;
          mat.userData.__outfitUniform = uniforms;

          mat.onBeforeCompile = (shader) => {
            shader.uniforms.uPatternMap = uniforms.uPatternMap;
            shader.uniforms.uUsePattern = uniforms.uUsePattern;
            shader.uniforms.uDyeColor = uniforms.uDyeColor;
            shader.uniforms.uAccentColor = uniforms.uAccentColor;
            shader.uniforms.uHasAccentStripe = uniforms.uHasAccentStripe;
            shader.uniforms.uOutfitBaseLum = uniforms.uOutfitBaseLum;

            shader.fragmentShader =
              `uniform sampler2D uPatternMap;\nuniform float uUsePattern;\nuniform vec3 uDyeColor;\nuniform vec3 uAccentColor;\nuniform float uHasAccentStripe;\nuniform float uOutfitBaseLum;\n` +
              shader.fragmentShader.replace(
                '#include <color_fragment>',
                `
                #include <color_fragment>
                float clLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
                float foldShade = clamp(clLum / max(uOutfitBaseLum, 0.05), 0.34, 1.38);
                #ifdef USE_MAP
                  vec3 patSrgb = texture2D(uPatternMap, fract(vMapUv * 4.5)).rgb;
                  vec3 patLinear = pow(patSrgb, vec3(2.2));
                  float weaveDiamond = step(0.84, fract(vMapUv.x * 16.0 + vMapUv.y * 16.0)) * 0.45;
                #else
                  vec3 patLinear = uDyeColor;
                  float weaveDiamond = 0.0;
                #endif
                vec3 baseTarget = mix(uDyeColor, patLinear, uUsePattern);
                vec3 targetCloth = mix(baseTarget, uAccentColor, uHasAccentStripe * weaveDiamond * (1.0 - uUsePattern));
                diffuseColor.rgb = targetCloth * foldShade;
                `
              );
          };
          mat.customProgramCacheKey = () => 'glb-outfit-custom-v2';
          mat.needsUpdate = true;
        }
      }

      // 2b. Blender BCF Shorts / Skirt Bottoms coordination
      else if (isBottomsMat(mName)) {
        if (customColors?.accentColor) {
          mat.color.set(customColors.accentColor).lerp(new THREE.Color('#161A26'), 0.62);
          mat.roughness = 0.88;
        } else if (appearance.outfitStyle !== 'original' && outfitSpec) {
          mat.color.set(outfitSpec.hex).lerp(new THREE.Color('#161A26'), 0.66);
          mat.roughness = 0.88;
        } else {
          mat.color.copy(mat.userData.__origColor as THREE.Color);
          mat.roughness = mat.userData.__origRoughness as number;
        }
        mat.needsUpdate = true;
      }

      // 2c. Eye Iris tint calibration (Studio)
      else if (isEyeMat(mName)) {
        if (customColors?.irisColor) {
          mat.color.set(customColors.irisColor).lerp(new THREE.Color('#ffffff'), 0.42);
        } else {
          mat.color.copy(mat.userData.__origColor as THREE.Color);
        }
        mat.needsUpdate = true;
      }

      // 2d. Hair cards optional tint
      else if (isHairMat(mName)) {
        if (customColors?.hairColor) {
          mat.color.set(customColors.hairColor);
        } else {
          mat.color.copy(mat.userData.__origColor as THREE.Color);
        }
        mat.needsUpdate = true;
      }

      // 3. Shoes
      else if (mName === 'Shoes') {
        if (customColors?.accentColor && appearance.shoeStyle === 'original') {
          mat.color.set(customColors.accentColor).lerp(new THREE.Color('#2d1b12'), 0.55);
          mat.roughness = 0.55;
        } else if (appearance.shoeStyle === 'original' || !shoeSpec) {
          mat.color.copy(mat.userData.__origColor as THREE.Color);
          mat.roughness = 0.55;
        } else {
          mat.color.set(shoeSpec.hex);
          mat.roughness = appearance.shoeStyle === 'dusty_canvas' ? 0.88 : 0.48;
        }
        mat.needsUpdate = true;
      }
    }
  });
}

export type CharacterEmotion =
  | 'neutral'
  | 'focused'
  | 'happy'
  | 'laugh'
  | 'annoyed'
  | 'surprised'
  | 'cheer';

interface MorphTargetBinding {
  mesh: THREE.Mesh;
  blinkL?: number;
  blinkR?: number;
  wideL?: number;
  wideR?: number;
  squintL?: number;
  squintR?: number;
  browDownL?: number;
  browDownR?: number;
  browInnerUp?: number;
  browOuterL?: number;
  browOuterR?: number;
  jawOpen?: number;
  smile?: number;
  frown?: number;
  pucker?: number;
  press?: number;
  stretch?: number;
  sneerL?: number;
  sneerR?: number;
  upperUp?: number;
  visemeAa?: number;
  visemeE?: number;
  visemeI?: number;
  visemeO?: number;
  visemeU?: number;
  visemePP?: number;
  visemeSS?: number;
}

const _eyeEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _eyeQChar = new THREE.Quaternion();
const _eyeQLocal = new THREE.Quaternion();
const _eyeQWInv = new THREE.Quaternion();

export interface AnimatedGLBMorphState {
  meshesWithMorphs: MorphTargetBinding[];
  eyePivotL: THREE.Object3D | null;
  eyePivotR: THREE.Object3D | null;
  baseEyeQuatL: THREE.Quaternion | null;
  baseEyeQuatR: THREE.Quaternion | null;
  eyeWorldQuatL: THREE.Quaternion | null;
  eyeWorldQuatR: THREE.Quaternion | null;
  eyeSaccadeYaw: number;
  eyeSaccadePitch: number;
  model: THREE.Object3D;
  baseScaleY: number;
  blinkTimer: number;
  blinkInterval: number;
  phase: number;
  morphsNeutralSettled?: boolean;
  currentWeights: {
    smile: number;
    frown: number;
    press: number;
    stretch: number;
    jawOpen: number;
    browDown: number;
    browInnerUp: number;
    browOuterUp: number;
    squint: number;
    wide: number;
    sneer: number;
  };
}

export function createGLBMorphState(model: THREE.Object3D, phase: number): AnimatedGLBMorphState {
  const meshesWithMorphs: MorphTargetBinding[] = [];

  model.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    const dict = mesh.morphTargetDictionary;
    const inf = mesh.morphTargetInfluences;
    if (!dict || !inf) return;

    meshesWithMorphs.push({
      mesh,
      blinkL: dict['eyeBlinkLeft'],
      blinkR: dict['eyeBlinkRight'],
      wideL: dict['eyeWideLeft'],
      wideR: dict['eyeWideRight'],
      squintL: dict['eyeSquintLeft'],
      squintR: dict['eyeSquintRight'],
      browDownL: dict['browDownLeft'],
      browDownR: dict['browDownRight'],
      browInnerUp: dict['browInnerUp'],
      browOuterL: dict['browOuterUpLeft'],
      browOuterR: dict['browOuterUpRight'],
      jawOpen: dict['jawOpen'],
      smile: dict['mouthSmile'],
      frown: dict['mouthFrown'],
      pucker: dict['mouthPucker'],
      press: dict['mouthPress'],
      stretch: dict['mouthStretch'],
      sneerL: dict['noseSneerLeft'],
      sneerR: dict['noseSneerRight'],
      upperUp: dict['mouthUpperUp'],
      visemeAa: dict['viseme_aa'],
      visemeE: dict['viseme_E'],
      visemeI: dict['viseme_I'],
      visemeO: dict['viseme_O'],
      visemeU: dict['viseme_U'],
      visemePP: dict['viseme_PP'],
      visemeSS: dict['viseme_SS'],
    });
  });

  model.updateMatrixWorld(true);
  const rootWorldInv = new THREE.Quaternion();
  model.getWorldQuaternion(rootWorldInv).invert();

  const eyePivotL = model.getObjectByName('LeftRealEye') ?? model.getObjectByName('LeftEye') ?? null;
  const eyePivotR = model.getObjectByName('RightRealEye') ?? model.getObjectByName('RightEye') ?? null;

  let eyeWorldQuatL: THREE.Quaternion | null = null;
  let eyeWorldQuatR: THREE.Quaternion | null = null;
  if (eyePivotL) {
    eyeWorldQuatL = new THREE.Quaternion();
    eyePivotL.getWorldQuaternion(eyeWorldQuatL).premultiply(rootWorldInv).normalize();
  }
  if (eyePivotR) {
    eyeWorldQuatR = new THREE.Quaternion();
    eyePivotR.getWorldQuaternion(eyeWorldQuatR).premultiply(rootWorldInv).normalize();
  }

  return {
    meshesWithMorphs,
    eyePivotL,
    eyePivotR,
    baseEyeQuatL: eyePivotL ? eyePivotL.quaternion.clone() : null,
    baseEyeQuatR: eyePivotR ? eyePivotR.quaternion.clone() : null,
    eyeWorldQuatL,
    eyeWorldQuatR,
    eyeSaccadeYaw: 0,
    eyeSaccadePitch: 0,
    model,
    baseScaleY: model.scale.y,
    blinkTimer: (phase * 1.7) % 3.4,
    blinkInterval: 2.7 + (phase % 2.1),
    phase,
    currentWeights: {
      smile: 0,
      frown: 0,
      press: 0,
      stretch: 0,
      jawOpen: 0,
      browDown: 0,
      browInnerUp: 0,
      browOuterUp: 0,
      squint: 0,
      wide: 0,
      sneer: 0,
    },
  };
}

export type FacialExpressionPreview =
  | 'auto'
  | 'smile'
  | 'laugh'
  | 'surprised'
  | 'blink'
  | 'jawOpen';

export function updateGLBMorphAndBreath(
  state: AnimatedGLBMorphState,
  elapsed: number,
  dt: number,
  emotion: CharacterEmotion = 'neutral',
  speechIntensity = 0,
  expressionOverride: FacialExpressionPreview = 'auto',
  options?: { skipEyeSaccades?: boolean; restingSmile?: number }
) {
  const t = elapsed + state.phase;

  // Natural blinking across face, eyelashes & brows simultaneously
  state.blinkTimer += dt;
  let blinkVal = 0;
  if (expressionOverride === 'blink') {
    blinkVal = 1.0;
  } else if (state.blinkTimer >= state.blinkInterval) {
    const over = state.blinkTimer - state.blinkInterval;
    if (over < 0.15) {
      blinkVal = Math.sin((over / 0.15) * Math.PI);
    } else {
      state.blinkTimer = 0;
    }
  }

  // Calm relaxed neutral baseline; callers may opt into a subtle warm resting smile
  const baseSmile =
    expressionOverride === 'auto' && emotion === 'neutral'
      ? Math.max(0, Math.min(0.35, options?.restingSmile ?? 0))
      : 0;
  let tSmile = baseSmile;
  let tFrown = 0;
  let tPress = 0;
  let tStretch = 0;
  let tJaw = 0;
  let tBrowDown = 0;
  let tBrowInnerUp = 0;
  let tBrowOuterUp = 0;
  let tSquint = 0;
  let tWide = 0;
  let tSneer = 0;

  if (expressionOverride === 'smile') {
    tSmile = 0.85;
    tStretch = 0.22;
    tSquint = 0.34;
    tBrowOuterUp = 0.24;
    tJaw = 0.14;
  } else if (expressionOverride === 'laugh') {
    const laughPulse = 0.5 + 0.5 * Math.sin(t * 17.5);
    tSmile = 0.94;
    tStretch = 0.38;
    tJaw = 0.30 + laughPulse * 0.45;
    tSquint = 0.70;
    tBrowOuterUp = 0.40;
    tBrowInnerUp = 0.25;
  } else if (expressionOverride === 'surprised') {
    tSmile = 0.06;
    tWide = 0.82;
    tSquint = 0;
    tBrowInnerUp = 0.78;
    tBrowOuterUp = 0.64;
    tJaw = 0.48;
  } else if (expressionOverride === 'jawOpen') {
    tSmile = 0.08;
    tJaw = 0.96;
    tSquint = 0.04;
  } else if (expressionOverride === 'blink') {
    tSmile = 0.22;
    tSquint = 0.18;
    tJaw = 0.02;
  } else if (emotion === 'laugh') {
    const laughPulse = 0.5 + 0.5 * Math.sin(t * 17.5);
    tSmile = 0.92;
    tStretch = 0.36;
    tJaw = 0.24 + laughPulse * 0.42;
    tSquint = 0.68;
    tBrowOuterUp = 0.38;
    tBrowInnerUp = 0.25;
  } else if (emotion === 'annoyed') {
    tSmile = 0;
    tFrown = 0.74;
    tPress = 0.48;
    tBrowDown = 0.82;
    tBrowInnerUp = 0;
    tBrowOuterUp = 0;
    tSquint = 0.44;
    tSneer = 0.42;
    tJaw = 0;
  } else if (emotion === 'focused') {
    tSmile = 0.08;
    tPress = 0.22;
    tBrowDown = 0.28;
    tSquint = 0.24;
    tJaw = 0;
  } else if (emotion === 'surprised') {
    tSmile = 0.08;
    tWide = 0.75;
    tSquint = 0;
    tBrowInnerUp = 0.72;
    tBrowOuterUp = 0.58;
    tJaw = 0.36;
  } else if (emotion === 'happy' || emotion === 'cheer') {
    tSmile = emotion === 'cheer' ? 0.86 : 0.68;
    tStretch = 0.22;
    tSquint = 0.36;
    tBrowOuterUp = 0.28;
    tJaw = emotion === 'cheer' ? 0.26 : 0.095;
  }

  // Smooth exponential damping for facial transitions
  const cw = state.currentWeights;
  const spd = 12;
  const dampSnap = (cur: number, target: number, s: number) => {
    if (cur === target) return target;
    const next = THREE.MathUtils.damp(cur, target, s, dt);
    return target === 0 && Math.abs(next) < 1e-4 ? 0 : next;
  };
  cw.smile = dampSnap(cw.smile, tSmile, spd);
  cw.frown = dampSnap(cw.frown, tFrown, spd);
  cw.press = dampSnap(cw.press, tPress, spd);
  cw.stretch = dampSnap(cw.stretch, tStretch, spd);
  cw.jawOpen = dampSnap(cw.jawOpen, tJaw, 15);
  cw.browDown = dampSnap(cw.browDown, tBrowDown, spd);
  cw.browInnerUp = dampSnap(cw.browInnerUp, tBrowInnerUp, spd);
  cw.browOuterUp = dampSnap(cw.browOuterUp, tBrowOuterUp, spd);
  cw.squint = dampSnap(cw.squint, tSquint, spd);
  cw.wide = dampSnap(cw.wide, tWide, spd);
  cw.sneer = dampSnap(cw.sneer, tSneer, spd);

  // Real-time speech lip-sync syllable & viseme cycle
  const talk = THREE.MathUtils.clamp(speechIntensity, 0, 1);
  const isNeutralIdleFace =
    emotion === 'neutral' &&
    expressionOverride === 'auto' &&
    blinkVal === 0 &&
    talk < 0.01 &&
    cw.smile === 0 &&
    cw.frown === 0 &&
    cw.press === 0 &&
    cw.stretch === 0 &&
    cw.jawOpen === 0 &&
    cw.browDown === 0 &&
    cw.browInnerUp === 0 &&
    cw.browOuterUp === 0 &&
    cw.squint === 0 &&
    cw.wide === 0 &&
    cw.sneer === 0;

  if (isNeutralIdleFace && state.morphsNeutralSettled) {
    // Morph targets are already zeroed; skip iterating meshesWithMorphs
  } else {
    state.morphsNeutralSettled = isNeutralIdleFace;
    const syllable = talk > 0.02 ? 0.5 + 0.5 * Math.sin(t * 21.0 + Math.sin(t * 7.3) * 1.4) : 0;
    const talkJaw = talk * (0.14 + syllable * 0.42);
    const vPhase = (t * 8.5) % 6;
    const vAa = talk * Math.max(0, 1 - Math.abs(vPhase - 0.8)) * 0.58;
    const vE = talk * Math.max(0, 1 - Math.abs(vPhase - 1.8)) * 0.52;
    const vI = talk * Math.max(0, 1 - Math.abs(vPhase - 2.6)) * 0.48;
    const vO = talk * Math.max(0, 1 - Math.abs(vPhase - 3.5)) * 0.55;
    const vU = talk * Math.max(0, 1 - Math.abs(vPhase - 4.3)) * 0.48;
    const vPP = talk * Math.max(0, 1 - Math.abs(vPhase - 5.0)) * 0.45;
    const vSS = talk * Math.max(0, 1 - Math.abs(vPhase - 5.6)) * 0.42;

    const jawCap = expressionOverride === 'jawOpen' ? 1.0 : 0.85;
    for (const item of state.meshesWithMorphs) {
      const inf = item.mesh.morphTargetInfluences;
      if (!inf) continue;
      if (item.blinkL !== undefined) inf[item.blinkL] = blinkVal;
      if (item.blinkR !== undefined) inf[item.blinkR] = blinkVal;
      if (item.wideL !== undefined) inf[item.wideL] = cw.wide;
      if (item.wideR !== undefined) inf[item.wideR] = cw.wide;
      if (item.squintL !== undefined) inf[item.squintL] = cw.squint;
      if (item.squintR !== undefined) inf[item.squintR] = cw.squint;
      if (item.browDownL !== undefined) inf[item.browDownL] = cw.browDown;
      if (item.browDownR !== undefined) inf[item.browDownR] = cw.browDown;
      if (item.browInnerUp !== undefined) inf[item.browInnerUp] = cw.browInnerUp;
      if (item.browOuterL !== undefined) inf[item.browOuterL] = cw.browOuterUp;
      if (item.browOuterR !== undefined) inf[item.browOuterR] = cw.browOuterUp;
      if (item.jawOpen !== undefined) inf[item.jawOpen] = Math.min(jawCap, Math.max(cw.jawOpen, talkJaw));
      if (item.smile !== undefined) inf[item.smile] = cw.smile * (1 - talk * 0.35);
      if (item.frown !== undefined) inf[item.frown] = cw.frown * (1 - talk * 0.35);
      if (item.pucker !== undefined) inf[item.pucker] = Math.max(vO * 0.4, vU * 0.65);
      if (item.press !== undefined) inf[item.press] = cw.press * (1 - talk * 0.65);
      if (item.stretch !== undefined) inf[item.stretch] = cw.stretch;
      if (item.sneerL !== undefined) inf[item.sneerL] = cw.sneer;
      if (item.sneerR !== undefined) inf[item.sneerR] = cw.sneer;
      if (item.upperUp !== undefined) inf[item.upperUp] = Math.max(cw.sneer * 0.4, cw.smile * 0.28);
      if (item.visemeAa !== undefined) inf[item.visemeAa] = vAa;
      if (item.visemeE !== undefined) inf[item.visemeE] = vE;
      if (item.visemeI !== undefined) inf[item.visemeI] = vI;
      if (item.visemeO !== undefined) {
        inf[item.visemeO] =
          emotion === 'surprised' || expressionOverride === 'surprised' ? Math.max(0.35, vO) : vO;
      }
      if (item.visemeU !== undefined) inf[item.visemeU] = vU;
      if (item.visemePP !== undefined) inf[item.visemePP] = vPP;
      if (item.visemeSS !== undefined) inf[item.visemeSS] = vSS;
    }
  }

  // Subtle living eye gaze micro-saccades (bindWorldQuat-calibrated so eyes never roll or cross)
  if (
    !options?.skipEyeSaccades &&
    state.eyePivotL &&
    state.eyePivotR &&
    state.baseEyeQuatL &&
    state.baseEyeQuatR
  ) {
    const yawSaccade =
      Math.sin(t * 0.65) * 0.018 + Math.sin(t * 2.3) * 0.008 * Math.max(0, Math.sin(t * 0.4));
    const pitchSaccade = Math.cos(t * 0.52) * 0.010;
    state.eyeSaccadeYaw = THREE.MathUtils.damp(state.eyeSaccadeYaw, yawSaccade, 10, dt);
    state.eyeSaccadePitch = THREE.MathUtils.damp(state.eyeSaccadePitch, pitchSaccade, 10, dt);

    _eyeEuler.set(state.eyeSaccadePitch, state.eyeSaccadeYaw, 0, 'XYZ');
    _eyeQChar.setFromEuler(_eyeEuler);

    if (state.eyeWorldQuatL) {
      _eyeQWInv.copy(state.eyeWorldQuatL).invert();
      _eyeQLocal.copy(_eyeQWInv).multiply(_eyeQChar).multiply(state.eyeWorldQuatL);
      state.eyePivotL.quaternion.copy(state.baseEyeQuatL).multiply(_eyeQLocal);
    }
    if (state.eyeWorldQuatR) {
      _eyeQWInv.copy(state.eyeWorldQuatR).invert();
      _eyeQLocal.copy(_eyeQWInv).multiply(_eyeQChar).multiply(state.eyeWorldQuatR);
      state.eyePivotR.quaternion.copy(state.baseEyeQuatR).multiply(_eyeQLocal);
    }
  }

  // Subtle calm breathing & tiny natural weight balance
  const breathSpeed = emotion === 'laugh' ? 6.5 : emotion === 'annoyed' ? 3.2 : 2.05;
  const breathAmp = emotion === 'laugh' ? 0.011 : 0.0045;
  const breath = Math.sin(t * breathSpeed);
  state.model.scale.y = state.baseScaleY * (1 + breath * breathAmp);
  state.model.rotation.z = Math.sin(t * 0.65) * 0.007;
}


/**
 * Reusable SONKO African Skin Material System (BCF / SCE-02).
 *
 * Designed for Cinematic Stylized Realism across both Studio softbox and
 * sunlit East African courtyard lighting — zero plastic gloss, zero double-darkening,
 * zero artificial orange shift, and zero crushed facial shadows.
 *
 * Melanin albedo textures already carry rich baked sRGB detail; multiplying them by
 * a dark factor crushes linear diffuse into wet-plastic specular highlights, so
 * this module calibrates linear multipliers, matte roughness, and subtle warm wrap.
 */

import * as THREE from 'three';
import { SkinTonePreset } from './glbAppearance';

export type SonkoSkinUndertone = 'warm' | 'neutral' | 'cool';

export type SonkoSkinToneId =
  | 'natural_warm'
  | 'deep_ebony_cool'
  | 'mahogany_warm'
  | 'chestnut_neutral'
  | 'caramel_warm'
  | 'umber_neutral';

export interface SonkoSkinToneSpec {
  id: SonkoSkinToneId;
  label: string;
  swatchHex: string;
  undertone: SonkoSkinUndertone;
  /** Multiplier applied over native `skin_young_african_female.jpg` (linear-calibrated). */
  rgbMultiplier: [number, number, number];
  /** Gentle diffuse lift in deep shadows via shader wrap (0 = off, subtle 0.14–0.22). */
  warmWrapStrength: number;
  roughnessScalar: number;
  envMapIntensity: number;
  description: string;
}

/**
 * Reusable African skin palette covering deep cool ebony through warm caramel.
 * All tones preserve native baked MakeHuman pores, eyelids, cheeks, and lip gradients.
 */
export const SONKO_SKIN_TONES: SonkoSkinToneSpec[] = [
  {
    id: 'natural_warm',
    label: 'Natural Warm',
    swatchHex: '#7A4933',
    undertone: 'warm',
    rgbMultiplier: [1.0, 1.0, 1.0],
    warmWrapStrength: 0.18,
    roughnessScalar: 0.96,
    envMapIntensity: 0.34,
    description: 'Native young_african_female melanin albedo without double-darkening.',
  },
  {
    id: 'deep_ebony_cool',
    label: 'Deep Ebony',
    swatchHex: '#4E3127',
    undertone: 'cool',
    rgbMultiplier: [0.68, 0.72, 0.82],
    warmWrapStrength: 0.22,
    roughnessScalar: 0.94,
    envMapIntensity: 0.38,
    description: 'Rich deep ebony complexion with subtle cool-plum undertone.',
  },
  {
    id: 'umber_neutral',
    label: 'Deep Umber',
    swatchHex: '#613D2E',
    undertone: 'neutral',
    rgbMultiplier: [0.80, 0.82, 0.84],
    warmWrapStrength: 0.19,
    roughnessScalar: 0.96,
    envMapIntensity: 0.35,
    description: 'Balanced deep umber with natural neutral shadow response.',
  },
  {
    id: 'mahogany_warm',
    label: 'Mahogany',
    swatchHex: '#844830',
    undertone: 'warm',
    rgbMultiplier: [1.08, 0.94, 0.86],
    warmWrapStrength: 0.18,
    roughnessScalar: 0.97,
    envMapIntensity: 0.33,
    description: 'Luminous reddish-brown mahogany with gentle sunlit warmth.',
  },
  {
    id: 'chestnut_neutral',
    label: 'Chestnut',
    swatchHex: '#8E5A3E',
    undertone: 'neutral',
    rgbMultiplier: [1.14, 1.09, 1.03],
    warmWrapStrength: 0.15,
    roughnessScalar: 0.98,
    envMapIntensity: 0.32,
    description: 'Medium neutral chestnut keeping crisp eyelid and cheek planes.',
  },
  {
    id: 'caramel_warm',
    label: 'Golden Caramel',
    swatchHex: '#AB714B',
    undertone: 'warm',
    rgbMultiplier: [1.28, 1.20, 1.05],
    warmWrapStrength: 0.14,
    roughnessScalar: 0.98,
    envMapIntensity: 0.30,
    description: 'Warm sunlit caramel complexion with restrained specular roll-off.',
  },
];

export function getSonkoSkinToneSpec(id: SonkoSkinToneId): SonkoSkinToneSpec {
  return SONKO_SKIN_TONES.find((t) => t.id === id) ?? SONKO_SKIN_TONES[0];
}

/** Lossless bridge from legacy saved SONKO `SkinTonePreset` to calibrated `SonkoSkinToneId`. */
export function legacySkinPresetToSonkoId(preset: SkinTonePreset): SonkoSkinToneId {
  switch (preset) {
    case 'ebony':
      return 'deep_ebony_cool';
    case 'mahogany':
      return 'mahogany_warm';
    case 'chestnut':
      return 'chestnut_neutral';
    case 'umber':
      return 'caramel_warm';
    case 'original':
    default:
      return 'natural_warm';
  }
}

export function sonkoSkinIdToLegacyPreset(id: SonkoSkinToneId): SkinTonePreset {
  switch (id) {
    case 'deep_ebony_cool':
      return 'ebony';
    case 'mahogany_warm':
      return 'mahogany';
    case 'chestnut_neutral':
    case 'umber_neutral':
      return 'chestnut';
    case 'caramel_warm':
      return 'umber';
    case 'natural_warm':
    default:
      return 'original';
  }
}

/**
 * Lightweight, mobile-friendly wrapped-diffuse skin shader (no expensive
 * multi-pass blur or screen-space SSS). Softens harsh terminator shadows across
 * African complexions and adds restrained rim bounce so facial features remain
 * readable without flattening planes or introducing orange clipping.
 */
function attachBalancedSkinWrapShader(mat: THREE.MeshStandardMaterial, wrapStrength: number): void {
  const uniforms = (mat.userData.__sonkoSkinUniforms as {
    uWrapStrength: { value: number };
  }) ?? {
    uWrapStrength: { value: wrapStrength },
  };
  uniforms.uWrapStrength.value = wrapStrength;
  mat.userData.__sonkoSkinUniforms = uniforms;

  if (mat.userData.__sonkoSkinShaderInstalled) return;
  mat.userData.__sonkoSkinShaderInstalled = true;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWrapStrength = uniforms.uWrapStrength;
    shader.fragmentShader =
      `uniform float uWrapStrength;\n` +
      shader.fragmentShader.replace(
        '#include <lights_physical_pars_fragment>',
        THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
          `
          reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );
          float skRawNL = dot( geometryNormal, directLight.direction );
          vec3 skWrap = vec3(
            smoothstep( -0.42, 0.72, skRawNL ),
            smoothstep( -0.28, 0.84, skRawNL ),
            smoothstep( -0.18, 0.92, skRawNL )
          );
          vec3 skLift = max( vec3( 0.0 ), skWrap - vec3( dotNL ) ) * directLight.color * vec3( 0.34, 0.16, 0.10 ) * uWrapStrength;
          float skBack = pow( saturate( dot( geometryViewDir, -directLight.direction ) * 0.5 + 0.5 ), 3.2 ) * ( 1.0 - saturate( skRawNL ) );
          vec3 skRim = skBack * directLight.color * vec3( 0.16, 0.08, 0.05 ) * uWrapStrength;
          reflectedLight.directDiffuse += ( skLift + skRim ) * material.diffuseContribution * RECIPROCAL_PI;
          `
        )
      );
  };
  mat.customProgramCacheKey = () => 'sonko-skin-balanced-v1';
}

export interface ApplySkinOptions {
  enableShaderWrap?: boolean;
  /** Optional custom hex tint overriding preset (still keeps matte roughness!). */
  customHex?: string;
}

/**
 * Applies SONKO's calibrated PBR skin standard directly onto a character's skin
 * material (`Skin`, `HeadSkin`, `EarSkin`, `Mouth`, `Skin details`).
 */
export function applySonkoSkinMaterial(
  mat: THREE.MeshStandardMaterial,
  toneId: SonkoSkinToneId,
  options?: ApplySkinOptions
): void {
  const spec = getSonkoSkinToneSpec(toneId);
  const name = (mat.name || '').toLowerCase();

  if (name === 'skin details') {
    mat.roughness = 0.78;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.25;
    mat.transparent = true;
    mat.depthWrite = false;
    mat.opacity = 0.42;
    mat.color.setRGB(1, 1, 1);
    mat.needsUpdate = true;
    return;
  }

  if (name === 'mouth') {
    mat.roughness = 0.52;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.35;
    mat.needsUpdate = true;
    return;
  }

  // Ensure albedo texture uses SRGBColorSpace so dark skin never double-gammas into crushed black
  if (mat.map) {
    mat.map.colorSpace = THREE.SRGBColorSpace;
  }
  if (mat.roughnessMap) {
    mat.roughnessMap.colorSpace = THREE.NoColorSpace;
  }
  if (mat.normalMap) {
    mat.normalMap.colorSpace = THREE.NoColorSpace;
    mat.normalScale.set(0.55, 0.55);
  }

  mat.metalness = 0.0;
  // Critical: multiply roughnessMap (mean 0.69, min 0.51) by ~0.96 -> natural satin-matte skin
  mat.roughness = mat.roughnessMap ? spec.roughnessScalar : Math.max(0.68, spec.roughnessScalar * 0.72);
  mat.envMapIntensity = spec.envMapIntensity;

  if (options?.customHex) {
    // Gently blend toward custom hex around natural mid-brown reference to avoid crushing luminance
    const custom = new THREE.Color(options.customHex);
    const ref = new THREE.Color('#7A4933');
    mat.color.setRGB(
      THREE.MathUtils.clamp(custom.r / Math.max(0.08, ref.r), 0.45, 1.45),
      THREE.MathUtils.clamp(custom.g / Math.max(0.06, ref.g), 0.45, 1.45),
      THREE.MathUtils.clamp(custom.b / Math.max(0.05, ref.b), 0.45, 1.45)
    );
  } else {
    mat.color.setRGB(spec.rgbMultiplier[0], spec.rgbMultiplier[1], spec.rgbMultiplier[2]);
  }

  if (options?.enableShaderWrap !== false) {
    attachBalancedSkinWrapShader(mat, spec.warmWrapStrength);
  }
  mat.needsUpdate = true;
}

/**
 * Calibrates supporting facial materials (eyes, brows, lashes, teeth, tongue)
 * for natural, cohesive Cinematic Stylized Realism across Blender BCF and custom GLBs.
 */
export function applySonkoFacialSupportMaterials(mat: THREE.MeshStandardMaterial): void {
  const name = (mat.name || '').toLowerCase();

  if (name === 'eyes' || name === 'eye' || /^mat_bcf02_eyes/i.test(name)) {
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    // Gentle linear lift keeps warm dark-brown irises readable without white-out glare
    mat.color.setRGB(1.06, 1.04, 1.01);
    mat.roughness = 0.08;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.95;
    mat.needsUpdate = true;
    return;
  }

  if (
    name === 'eyebrows' ||
    name === 'eyelashes' ||
    /^mat_bcf02_eyebrows/i.test(name) ||
    /^mat_bcf02_eyelashes/i.test(name)
  ) {
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.side = THREE.DoubleSide;
    mat.transparent = true;
    const isLash = name.includes('lash');
    mat.alphaTest = isLash ? 0.16 : 0.12;
    mat.depthWrite = false;
    mat.color.set(isLash ? '#1A1210' : '#261914');
    mat.roughness = 0.78;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.18;
    mat.needsUpdate = true;
    return;
  }

  if (name === 'teeth' || /^mat_bcf02_teeth/i.test(name)) {
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.color.set('#E6DDD2');
    mat.roughness = 0.36;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.4;
    mat.needsUpdate = true;
    return;
  }

  if (name === 'tongue') {
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    mat.roughness = 0.56;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.25;
    mat.needsUpdate = true;
    return;
  }

  if (/^mat_bcf02_hair/i.test(name)) {
    if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
    if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      const phys = mat as THREE.MeshPhysicalMaterial;
      phys.sheen = 0;
      phys.sheenRoughness = 1;
    }
    mat.roughness = 0.88;
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.22;
    mat.needsUpdate = true;
    return;
  }

  if (/^mat_bcf02_(cottontop|shorts)/i.test(name)) {
    if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) {
      const phys = mat as THREE.MeshPhysicalMaterial;
      phys.sheen = 0;
      phys.sheenRoughness = 1;
    }
    mat.roughness = Math.max(0.84, mat.roughness);
    mat.metalness = 0.0;
    mat.envMapIntensity = 0.35;
    mat.needsUpdate = true;
  }
}

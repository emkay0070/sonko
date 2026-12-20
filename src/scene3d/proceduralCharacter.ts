import * as THREE from 'three';
import { ChildStyle } from './characters';
import { CharacterGenerator, CharacterGeneratorOptions } from './CharacterGenerator';
import { CompoundTextureLibrary } from './pbrTextures';

export { CharacterGenerator };
export type {
  CharacterGeneratorOptions,
  CharacterHairStyle,
  CharacterPatternStyle,
  CharacterVisualSpec,
} from './CharacterGenerator';

/**
 * Generates a stylized cartoon-3D skinned child character for a given slot
 * via CharacterGenerator as the single source of truth.
 */
export function createProceduralChildCharacter(
  slot: ChildStyle,
  isSoftwareGl: boolean,
  textures?: CompoundTextureLibrary,
  overrides?: Partial<CharacterGeneratorOptions>,
  compactMobile = false
): THREE.Group {
  const generator = new CharacterGenerator(textures, isSoftwareGl, compactMobile);
  return generator.generateChildSlot(slot, overrides);
}

/**
 * Shared lighting preset definitions reused across Character Studio
 * (`HybridCharacterCompareView`) and the unified SONKO Library asset preview.
 *
 * Matches the Afro-Cinematic Stylized Realism palette:
 *   - Studio Softbox
 *   - Kampala Morning
 *   - Sunlit Courtyard
 *   - Golden Hour
 */

export type StudioLightingPresetId =
  | 'studio_neutral_dark'
  | 'studio_softbox'
  | 'kampala_morning'
  | 'sunlit_courtyard'
  | 'golden_hour';

export interface StudioLightingPresetSpec {
  id: StudioLightingPresetId;
  label: string;
  bgHex: string;
  fogNear: number;
  fogFar: number;
  plinthHex: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  rimColor: string;
  rimIntensity: number;
  exposure: number;
}

export const STUDIO_LIGHTING_PRESETS: Record<StudioLightingPresetId, StudioLightingPresetSpec> = {
  studio_neutral_dark: {
    id: 'studio_neutral_dark',
    label: 'Neutral Dark',
    bgHex: '#23262B',
    fogNear: 12,
    fogFar: 32,
    plinthHex: '#1B1D22',
    hemiSky: '#DCE6F2',
    hemiGround: '#3E3A34',
    hemiIntensity: 0.92,
    keyColor: '#FFF5E4',
    keyIntensity: 2.35,
    keyPos: [2.3, 3.2, 2.7],
    fillColor: '#C5D8F2',
    fillIntensity: 0.95,
    rimColor: '#FFE1B8',
    rimIntensity: 1.05,
    exposure: 1.08,
  },
  studio_softbox: {
    id: 'studio_softbox',
    label: 'Studio Softbox',
    bgHex: '#EAE6E1',
    fogNear: 9,
    fogFar: 24,
    plinthHex: '#D6CEC3',
    hemiSky: '#FFFBF5',
    hemiGround: '#A98A74',
    hemiIntensity: 1.05,
    keyColor: '#FFF8F0',
    keyIntensity: 2.05,
    keyPos: [1.9, 3.1, 2.8],
    fillColor: '#E5EEF9',
    fillIntensity: 1.15,
    rimColor: '#FFE8CC',
    rimIntensity: 0.75,
    exposure: 1.04,
  },
  kampala_morning: {
    id: 'kampala_morning',
    label: 'Kampala Morning',
    bgHex: '#C9DCEB',
    fogNear: 10,
    fogFar: 26,
    plinthHex: '#B66F4B',
    hemiSky: '#E6F1FC',
    hemiGround: '#9E6142',
    hemiIntensity: 1.0,
    keyColor: '#FFF4DF',
    keyIntensity: 2.25,
    keyPos: [2.8, 2.4, 2.5],
    fillColor: '#CFE2F7',
    fillIntensity: 0.9,
    rimColor: '#FFDDB0',
    rimIntensity: 0.65,
    exposure: 1.02,
  },
  sunlit_courtyard: {
    id: 'sunlit_courtyard',
    label: 'Sunlit Courtyard',
    bgHex: '#B9D6EB',
    fogNear: 10,
    fogFar: 26,
    plinthHex: '#A85232',
    hemiSky: '#EBF5FF',
    hemiGround: '#9D5333',
    hemiIntensity: 1.05,
    keyColor: '#FFF9EE',
    keyIntensity: 2.55,
    keyPos: [1.6, 4.4, 2.3],
    fillColor: '#DCE9F7',
    fillIntensity: 0.85,
    rimColor: '#FFDFBA',
    rimIntensity: 0.55,
    exposure: 1.0,
  },
  golden_hour: {
    id: 'golden_hour',
    label: 'Golden Hour',
    bgHex: '#5C3A2C',
    fogNear: 8,
    fogFar: 22,
    plinthHex: '#8E4326',
    hemiSky: '#FFD4B0',
    hemiGround: '#6B3420',
    hemiIntensity: 0.95,
    keyColor: '#FFBC7B',
    keyIntensity: 2.45,
    keyPos: [3.2, 1.8, 2.1],
    fillColor: '#B8C4E8',
    fillIntensity: 0.82,
    rimColor: '#FFA45B',
    rimIntensity: 0.95,
    exposure: 1.05,
  },
};

export const STUDIO_LIGHTING_PRESET_LIST: StudioLightingPresetSpec[] = [
  STUDIO_LIGHTING_PRESETS.studio_neutral_dark,
  STUDIO_LIGHTING_PRESETS.studio_softbox,
  STUDIO_LIGHTING_PRESETS.kampala_morning,
  STUDIO_LIGHTING_PRESETS.sunlit_courtyard,
  STUDIO_LIGHTING_PRESETS.golden_hour,
];

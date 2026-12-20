import { detectCompactMobileDevice } from '../scene3d/deviceProfile';

export type GraphicsQuality = 'low' | 'medium' | 'high';
export type DefaultMatchCamera = 'play' | 'eye_view' | 'aim_target' | 'top_aim';
export type PeriodPreset = 'auto' | 'morning' | 'midday' | 'golden' | 'night';
export type TouchControlsMode = 'auto' | 'always' | 'off';
export type TouchControllerLayout = 'analog' | 'arrows';
export type InstructionToastMode = 'idle_30s' | 'always' | 'off';
export type DialogToastMode = 'toast' | 'bubbles' | 'off';

export type AdPersonalizationConsent = 'unset' | 'personalized' | 'non_personalized';

export interface SonkoSettings {
  sfxVolume: number;
  voiceVolume: number;
  subtitlesEnabled: boolean;
  dialogToastMode: DialogToastMode;
  instructionToastMode: InstructionToastMode;
  graphicsQuality: GraphicsQuality;
  shadowsEnabled: boolean;
  dustEnabled: boolean;
  pixelRatioScale: number;
  defaultCamera: DefaultMatchCamera;
  cameraShake: boolean;
  dynamicWeather: boolean;
  touchControlsMode: TouchControlsMode;
  touchControllerLayout: TouchControllerLayout;
  tiltEnabled: boolean;
  tiltSensitivity: number;
  tiltSmoothing: number;
  tiltInvert: boolean;
  adPersonalizationConsent: AdPersonalizationConsent;
}

const SETTINGS_STORAGE_KEY = 'sonko_settings_v1';
const SETTINGS_REVISION_KEY = 'sonko_settings_rev';
const CURRENT_SETTINGS_REVISION = 2;

export const QUALITY_PRESET_VALUES: Record<
  GraphicsQuality,
  { shadowsEnabled: boolean; dustEnabled: boolean; pixelRatioScale: number }
> = {
  low: { shadowsEnabled: false, dustEnabled: false, pixelRatioScale: 0.75 },
  medium: { shadowsEnabled: true, dustEnabled: true, pixelRatioScale: 1 },
  high: { shadowsEnabled: true, dustEnabled: true, pixelRatioScale: 1.5 },
};

export const DEFAULT_SETTINGS: SonkoSettings = {
  sfxVolume: 0.85,
  voiceVolume: 0.9,
  subtitlesEnabled: false,
  dialogToastMode: 'off',
  instructionToastMode: 'off',
  graphicsQuality: 'medium',
  shadowsEnabled: true,
  dustEnabled: true,
  pixelRatioScale: 1,
  defaultCamera: 'play',
  cameraShake: true,
  dynamicWeather: true,
  touchControlsMode: 'auto',
  touchControllerLayout: 'analog',
  tiltEnabled: false,
  tiltSensitivity: 1.0,
  tiltSmoothing: 0.65,
  tiltInvert: false,
  adPersonalizationConsent: 'non_personalized',
};

function clamp01(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, val));
}

function clampRange(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

export function loadSettings(): SonkoSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return detectCompactMobileDevice()
        ? {
            ...DEFAULT_SETTINGS,
            graphicsQuality: 'low',
            shadowsEnabled: false,
            dustEnabled: false,
            pixelRatioScale: 1,
            dynamicWeather: false,
          }
        : { ...DEFAULT_SETTINGS };
    }
    const parsed = JSON.parse(raw) as Partial<SonkoSettings>;
    const graphicsQuality: GraphicsQuality =
      parsed.graphicsQuality === 'low' ||
      parsed.graphicsQuality === 'medium' ||
      parsed.graphicsQuality === 'high'
        ? parsed.graphicsQuality
        : DEFAULT_SETTINGS.graphicsQuality;
    const defaultCamera: DefaultMatchCamera =
      parsed.defaultCamera === 'play' ||
      parsed.defaultCamera === 'eye_view' ||
      parsed.defaultCamera === 'aim_target' ||
      parsed.defaultCamera === 'top_aim'
        ? parsed.defaultCamera
        : DEFAULT_SETTINGS.defaultCamera;
    const pixelRatioScale =
      typeof parsed.pixelRatioScale === 'number' &&
      [0.75, 1, 1.25, 1.5, 2].includes(parsed.pixelRatioScale)
        ? parsed.pixelRatioScale
        : DEFAULT_SETTINGS.pixelRatioScale;

    const touchControlsMode: TouchControlsMode =
      parsed.touchControlsMode === 'auto' ||
      parsed.touchControlsMode === 'always' ||
      parsed.touchControlsMode === 'off'
        ? parsed.touchControlsMode
        : DEFAULT_SETTINGS.touchControlsMode;

    const touchControllerLayout: TouchControllerLayout =
      parsed.touchControllerLayout === 'analog' || parsed.touchControllerLayout === 'arrows'
        ? parsed.touchControllerLayout
        : DEFAULT_SETTINGS.touchControllerLayout;

    const savedRev = Number(window.localStorage.getItem(SETTINGS_REVISION_KEY) ?? '1');
    const needsPopupCleanupMigration = !Number.isFinite(savedRev) || savedRev < CURRENT_SETTINGS_REVISION;

    const instructionToastMode: InstructionToastMode =
      needsPopupCleanupMigration && parsed.instructionToastMode === 'idle_30s'
        ? 'off'
        : parsed.instructionToastMode === 'idle_30s' ||
            parsed.instructionToastMode === 'always' ||
            parsed.instructionToastMode === 'off'
          ? parsed.instructionToastMode
          : DEFAULT_SETTINGS.instructionToastMode;

    const dialogToastMode: DialogToastMode =
      needsPopupCleanupMigration && parsed.dialogToastMode === 'toast'
        ? 'off'
        : parsed.dialogToastMode === 'toast' ||
            parsed.dialogToastMode === 'bubbles' ||
            parsed.dialogToastMode === 'off'
          ? parsed.dialogToastMode
          : DEFAULT_SETTINGS.dialogToastMode;

    const subtitlesEnabled =
      dialogToastMode !== 'off' &&
      (typeof parsed.subtitlesEnabled === 'boolean'
        ? parsed.subtitlesEnabled
        : DEFAULT_SETTINGS.subtitlesEnabled);

    const adPersonalizationConsent: AdPersonalizationConsent =
      needsPopupCleanupMigration && parsed.adPersonalizationConsent === 'unset'
        ? 'non_personalized'
        : parsed.adPersonalizationConsent === 'personalized' ||
            parsed.adPersonalizationConsent === 'non_personalized'
          ? parsed.adPersonalizationConsent
          : DEFAULT_SETTINGS.adPersonalizationConsent;

    if (needsPopupCleanupMigration) {
      window.localStorage.setItem(SETTINGS_REVISION_KEY, String(CURRENT_SETTINGS_REVISION));
    }

    return {
      sfxVolume: clamp01(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume),
      voiceVolume: clamp01(parsed.voiceVolume, DEFAULT_SETTINGS.voiceVolume),
      subtitlesEnabled: dialogToastMode !== 'off',
      dialogToastMode,
      instructionToastMode,
      graphicsQuality,
      shadowsEnabled:
        typeof parsed.shadowsEnabled === 'boolean'
          ? parsed.shadowsEnabled
          : DEFAULT_SETTINGS.shadowsEnabled,
      dustEnabled:
        typeof parsed.dustEnabled === 'boolean'
          ? parsed.dustEnabled
          : DEFAULT_SETTINGS.dustEnabled,
      pixelRatioScale,
      defaultCamera,
      cameraShake:
        typeof parsed.cameraShake === 'boolean'
          ? parsed.cameraShake
          : DEFAULT_SETTINGS.cameraShake,
      dynamicWeather:
        typeof parsed.dynamicWeather === 'boolean'
          ? parsed.dynamicWeather
          : DEFAULT_SETTINGS.dynamicWeather,
      touchControlsMode,
      touchControllerLayout,
      tiltEnabled:
        typeof parsed.tiltEnabled === 'boolean'
          ? parsed.tiltEnabled
          : DEFAULT_SETTINGS.tiltEnabled,
      tiltSensitivity: clampRange(
        parsed.tiltSensitivity,
        0.5,
        2.0,
        DEFAULT_SETTINGS.tiltSensitivity
      ),
      tiltSmoothing: clampRange(
        parsed.tiltSmoothing,
        0.15,
        0.95,
        DEFAULT_SETTINGS.tiltSmoothing
      ),
      tiltInvert:
        typeof parsed.tiltInvert === 'boolean'
          ? parsed.tiltInvert
          : DEFAULT_SETTINGS.tiltInvert,
      adPersonalizationConsent,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: SonkoSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    window.localStorage.setItem(SETTINGS_REVISION_KEY, String(CURRENT_SETTINGS_REVISION));
  } catch {
    // Ignore storage quota errors
  }
}

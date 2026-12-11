import React from 'react';
import {
  Camera,
  CloudRain,
  Crosshair,
  ExternalLink,
  Gamepad2,
  Monitor,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Volume2,
} from 'lucide-react';
import { applyAppUpdate, useAppUpdate } from '../game/appUpdate';
import { TiltStatus } from '../hooks/useDeviceTilt';
import { Link } from '../router';
import {
  DEFAULT_SETTINGS,
  DefaultMatchCamera,
  DialogToastMode,
  GraphicsQuality,
  InstructionToastMode,
  QUALITY_PRESET_VALUES,
  SonkoSettings,
  TouchControllerLayout,
  TouchControlsMode,
} from '../game/settings';
import {
  ModalFooter,
  ModalHeader,
  ModalShell,
  SectionHeader,
  SegmentedControl,
  SwitchControl,
  UI_BORDER,
  UI_CONTROL,
  UI_TEXT,
} from './ui';

interface SettingsModalProps {
  settings: SonkoSettings;
  onUpdateSettings: (patch: Partial<SonkoSettings>) => void;
  onResetDefaults: () => void;
  onClose: () => void;
  tiltSupported?: boolean;
  tiltStatus?: TiltStatus;
  onRequestTiltEnable?: () => Promise<boolean>;
  onCalibrateTilt?: () => void;
  canUpdateNow?: boolean;
}

const PIXEL_DENSITY_OPTIONS: Array<{ id: number; label: string }> = [
  { id: 0.75, label: '0.75x Saver' },
  { id: 1, label: '1.0x Standard' },
  { id: 1.25, label: '1.25x Crisp' },
  { id: 2, label: '2.0x Ultra' },
];

const QUALITY_OPTIONS: Array<{ id: GraphicsQuality; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const CAMERA_OPTIONS: Array<{ id: DefaultMatchCamera; label: string; desc: string }> = [
  { id: 'play', label: 'Dynamic', desc: 'Follows hops & stone throws smoothly' },
  { id: 'eye_view', label: 'Eye View', desc: 'Real first-person eyes view from player model' },
  { id: 'aim_target', label: 'Aim Focus', desc: 'Offset shoulder view at target square' },
  { id: 'top_aim', label: 'Top-Down', desc: 'Overhead court & chalk boundary view' },
];

const TOUCH_MODE_OPTIONS: Array<{ id: TouchControlsMode; label: string; desc: string }> = [
  { id: 'auto', label: 'Auto', desc: 'Visible on small screens, hidden on desktop' },
  { id: 'always', label: 'Always On', desc: 'Show virtual controller on desktop too' },
  { id: 'off', label: 'Off', desc: 'Keyboard & mouse / direct tap only' },
];

const CONTROLLER_LAYOUT_OPTIONS: Array<{ id: TouchControllerLayout; label: string; desc: string }> = [
  { id: 'analog', label: 'Analog Stick', desc: 'Football-style floating radial stick' },
  { id: 'arrows', label: 'Arrow Buttons', desc: 'Translucent left & right arrow buttons' },
];

const INSTRUCTION_TOAST_OPTIONS: Array<{ id: InstructionToastMode; label: string; desc: string }> = [
  { id: 'idle_30s', label: 'After 30s Idle', desc: 'Show hint toast once if idle 30s' },
  { id: 'always', label: 'Every Turn', desc: 'Brief prompt toast on each step' },
  { id: 'off', label: 'Off', desc: 'Hide turn instruction prompts' },
];

const DIALOG_TOAST_OPTIONS: Array<{ id: DialogToastMode; label: string; desc: string }> = [
  { id: 'toast', label: 'Animated Toast', desc: 'Clean floating subtitle card' },
  { id: 'bubbles', label: '3D Head Bubbles', desc: 'Floating bubbles above characters' },
  { id: 'off', label: 'Off', desc: 'Hide spoken dialogue text' },
];

export function SettingsModal({
  settings,
  onUpdateSettings,
  onResetDefaults,
  onClose,
  tiltSupported = true,
  tiltStatus = 'disabled',
  onRequestTiltEnable,
  onCalibrateTilt,
  canUpdateNow = true,
}: SettingsModalProps) {
  const { currentBuild, updateAvailable, isApplyingUpdate } = useAppUpdate();
  const handleQualityPreset = (quality: GraphicsQuality) => {
    const preset = QUALITY_PRESET_VALUES[quality];
    onUpdateSettings({
      graphicsQuality: quality,
      shadowsEnabled: preset.shadowsEnabled,
      dustEnabled: preset.dustEnabled,
      pixelRatioScale: preset.pixelRatioScale,
    });
  };

  return (
    <ModalShell
      ariaLabel="Game Settings"
      onClose={onClose}
      zIndexClass="z-50"
    >
      {/* Header */}
      <ModalHeader
        title="Settings"
        subtitle="Audio, 3D courtyard performance, camera behavior, and controls"
        rightSlot={
          <button
            type="button"
            onClick={onResetDefaults}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#E5D3BE] hover:text-white ${UI_CONTROL.secondaryButton}`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            <span>Reset</span>
          </button>
        }
        onClose={onClose}
        closeAriaLabel="Close Settings"
      />

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-6">
          {/* 1. Audio & Voices */}
          <section className={`bg-white/[0.045] border ${UI_BORDER.subtle} rounded-2xl p-4 sm:p-5 flex flex-col gap-4`}>
            <SectionHeader
              variant="heading"
              icon={<Volume2 className="w-4 h-4 text-amber-300" aria-hidden="true" />}
              title="Audio & Voices"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#E5D3BE]">Sound Effects Volume</span>
                  <span className={`${UI_TEXT.monoNum} text-amber-300 font-semibold`}>
                    {Math.round(settings.sfxVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(settings.sfxVolume * 100)}
                  onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) / 100 })}
                  className="accent-[#F59E0B] cursor-pointer"
                />
              </label>

              <label className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#E5D3BE]">Voice &amp; Dialogue Volume</span>
                  <span className="font-mono-num text-amber-300 font-semibold">
                    {Math.round(settings.voiceVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(settings.voiceVolume * 100)}
                  onChange={(e) => onUpdateSettings({ voiceVolume: Number(e.target.value) / 100 })}
                  className="accent-[#F59E0B] cursor-pointer"
                />
              </label>
            </div>

            <div className="pt-2 border-t border-[#FAF3E8]/10 flex flex-col gap-2">
              <div>
                <div className="text-sm font-medium text-[#FAF3E8]">Character Dialog Text</div>
                <div className="text-xs text-[#E5D3BE]/65">
                  Choose how character dialogue appears during matches
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {DIALOG_TOAST_OPTIONS.map((opt) => {
                  const active = settings.dialogToastMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          dialogToastMode: opt.id,
                          subtitlesEnabled: opt.id !== 'off',
                        })
                      }
                      className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500/18 border-amber-400 text-[#FAF3E8]'
                          : 'bg-black/35 border-white/12 text-[#E5D3BE]/80 hover:border-white/30'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#FAF3E8]">{opt.label}</div>
                      <div className="text-[11px] text-[#E5D3BE]/65 mt-0.5">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 2. Graphics & Performance */}
          <section className={`bg-white/[0.045] border ${UI_BORDER.subtle} rounded-2xl p-4 sm:p-5 flex flex-col gap-4`}>
            <SectionHeader
              variant="heading"
              icon={<Monitor className="w-4 h-4 text-amber-300" aria-hidden="true" />}
              title="Graphics & Performance"
            />

            <div>
              <SectionHeader variant="label" title="Quality Preset" className="mb-2" />
              <SegmentedControl
                options={QUALITY_OPTIONS}
                value={settings.graphicsQuality}
                onChange={handleQualityPreset}
                ariaLabel="Quality Preset"
                variant="action"
                containerClassName="grid-cols-3 gap-2 bg-[#120805]"
                buttonClassName="px-3"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="flex items-center justify-between gap-3 bg-black/35 border border-white/10 rounded-lg px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-[#FAF3E8]">Sunlight Shadows</div>
                  <div className="text-[11px] text-[#E5D3BE]/60">Soft ground &amp; character shadows</div>
                </div>
                <SwitchControl
                  size="sm"
                  checked={settings.shadowsEnabled}
                  onToggle={() => onUpdateSettings({ shadowsEnabled: !settings.shadowsEnabled })}
                  ariaLabel="Sunlight Shadows"
                />
              </div>

              <div className="flex items-center justify-between gap-3 bg-black/35 border border-white/10 rounded-lg px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-[#FAF3E8]">Courtyard Dust Motes</div>
                  <div className="text-[11px] text-[#E5D3BE]/60">Floating sun-lit dust particles</div>
                </div>
                <SwitchControl
                  size="sm"
                  checked={settings.dustEnabled}
                  onToggle={() => onUpdateSettings({ dustEnabled: !settings.dustEnabled })}
                  ariaLabel="Courtyard Dust Motes"
                />
              </div>

              <div className="sm:col-span-2 flex items-center justify-between gap-3 bg-black/35 border border-white/10 rounded-lg px-3.5 py-2.5">
                <div className="flex items-start gap-2.5">
                  <CloudRain className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="text-xs font-semibold text-[#FAF3E8]">Dynamic Weather</div>
                    <div className="text-[11px] text-[#E5D3BE]/60">
                      Scale rain intensity, fog density, mist &amp; synced tree wind from match weather conditions
                    </div>
                  </div>
                </div>
                <SwitchControl
                  size="sm"
                  checked={settings.dynamicWeather}
                  onToggle={() => onUpdateSettings({ dynamicWeather: !settings.dynamicWeather })}
                  ariaLabel="Dynamic Weather"
                />
              </div>
            </div>

            <div>
              <SectionHeader variant="label" title="Pixel Density / Scaling" className="mb-2" />
              <SegmentedControl
                options={PIXEL_DENSITY_OPTIONS}
                value={settings.pixelRatioScale}
                onChange={(val) => onUpdateSettings({ pixelRatioScale: val })}
                ariaLabel="Pixel Density / Scaling"
                variant="light"
                size="sm"
                containerClassName="grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#120805]"
                buttonClassName="font-medium"
              />
            </div>
          </section>

          {/* 3. Gameplay & Camera */}
          <section className={`bg-white/[0.045] border ${UI_BORDER.subtle} rounded-2xl p-4 sm:p-5 flex flex-col gap-4`}>
            <SectionHeader
              variant="heading"
              icon={<Camera className="w-4 h-4 text-amber-300" aria-hidden="true" />}
              title="Gameplay & Camera"
            />

            <div>
              <div className="text-xs font-medium text-[#E5D3BE]/80 mb-2">
                Default Match Camera
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {CAMERA_OPTIONS.map((cam) => {
                  const active = settings.defaultCamera === cam.id;
                  return (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onUpdateSettings({ defaultCamera: cam.id })}
                      className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500/18 border-amber-400 text-[#FAF3E8]'
                          : 'bg-black/35 border-white/12 text-[#E5D3BE]/80 hover:border-white/30'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#FAF3E8]">{cam.label}</div>
                      <div className="text-[11px] text-[#E5D3BE]/65 mt-0.5">{cam.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1 border-t border-[#FAF3E8]/10">
              <div>
                <div className="text-sm font-medium text-[#FAF3E8]">Camera Shake on Fouls</div>
                <div className="text-xs text-[#E5D3BE]/65">
                  Subtle impact jolt when stepping on a line or losing balance
                </div>
              </div>
              <SwitchControl
                checked={settings.cameraShake}
                onToggle={() => onUpdateSettings({ cameraShake: !settings.cameraShake })}
                ariaLabel="Camera Shake on Fouls"
              />
            </div>

            {/* Touch & Motion Tilt Controls */}
            <div className="pt-3 border-t border-[#FAF3E8]/10 flex flex-col gap-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Touch &amp; Device Tilt Controls</span>
              </div>

              <div>
                <div className="text-xs font-medium text-[#E5D3BE]/80 mb-2">
                  On-Screen Game Controller
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {TOUCH_MODE_OPTIONS.map((opt) => {
                    const active = settings.touchControlsMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ touchControlsMode: opt.id })}
                        className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500/18 border-amber-400 text-[#FAF3E8]'
                            : 'bg-black/35 border-white/12 text-[#E5D3BE]/80 hover:border-white/30'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#FAF3E8]">{opt.label}</div>
                        <div className="text-[11px] text-[#E5D3BE]/65 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {settings.touchControlsMode !== 'off' && (
                <div>
                  <div className="text-xs font-medium text-[#E5D3BE]/80 mb-2">
                    Directional Controller Style
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {CONTROLLER_LAYOUT_OPTIONS.map((opt) => {
                      const active = settings.touchControllerLayout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onUpdateSettings({ touchControllerLayout: opt.id })}
                          className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                            active
                              ? 'bg-amber-500/18 border-amber-400 text-[#FAF3E8]'
                              : 'bg-black/35 border-white/12 text-[#E5D3BE]/80 hover:border-white/30'
                          }`}
                        >
                          <div className="text-xs font-semibold text-[#FAF3E8]">{opt.label}</div>
                          <div className="text-[11px] text-[#E5D3BE]/65 mt-0.5">{opt.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <div className="text-xs font-medium text-[#E5D3BE]/80 mb-2">
                  Gameplay Instruction Prompts
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {INSTRUCTION_TOAST_OPTIONS.map((opt) => {
                    const active = settings.instructionToastMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateSettings({ instructionToastMode: opt.id })}
                        className={`text-left p-2.5 rounded-xl border transition-colors cursor-pointer ${
                          active
                            ? 'bg-amber-500/18 border-amber-400 text-[#FAF3E8]'
                            : 'bg-black/35 border-white/12 text-[#E5D3BE]/80 hover:border-white/30'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#FAF3E8]">{opt.label}</div>
                        <div className="text-[11px] text-[#E5D3BE]/65 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 bg-black/35 border border-white/10 rounded-lg px-3.5 py-3">
                <div>
                  <div className="text-sm font-medium text-[#FAF3E8]">
                    Device Tilt Steering (Optional)
                  </div>
                  <div className="text-xs text-[#E5D3BE]/65">
                    Tilt phone left or right to balance on one foot &amp; fine-tune aim
                  </div>
                  {settings.tiltEnabled &&
                    (tiltStatus === 'denied' || tiltStatus === 'unsupported' || !tiltSupported) && (
                      <div className="text-[11px] text-amber-300 mt-1">
                        Motion sensor unavailable or permission denied — falling back cleanly to touch controls.
                      </div>
                    )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {settings.tiltEnabled && tiltStatus === 'active' && onCalibrateTilt && (
                    <button
                      type="button"
                      onClick={onCalibrateTilt}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#26140D] hover:bg-[#381E14] border border-amber-400/35 text-xs font-semibold text-amber-200 transition-colors cursor-pointer whitespace-nowrap ${UI_CONTROL.focusRing}`}
                    >
                      <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Calibrate</span>
                    </button>
                  )}
                  <SwitchControl
                    checked={settings.tiltEnabled}
                    onToggle={() => {
                      if (settings.tiltEnabled) {
                        onUpdateSettings({ tiltEnabled: false });
                      } else if (onRequestTiltEnable) {
                        void onRequestTiltEnable().then((ok) => {
                          onUpdateSettings({ tiltEnabled: ok });
                        });
                      } else {
                        onUpdateSettings({ tiltEnabled: true });
                      }
                    }}
                    ariaLabel="Device Tilt Steering"
                  />
                </div>
              </div>

              {settings.tiltEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-black/35 border border-white/10 rounded-lg px-3.5 py-3">
                  <label className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#E5D3BE]">Tilt Sensitivity</span>
                      <span className="font-mono-num text-amber-300 font-semibold">
                        {settings.tiltSensitivity.toFixed(1)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.1}
                      value={settings.tiltSensitivity}
                      onChange={(e) =>
                        onUpdateSettings({ tiltSensitivity: Number(e.target.value) })
                      }
                      className="accent-[#F59E0B] cursor-pointer"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#E5D3BE]">Tilt Smoothing</span>
                      <span className="font-mono-num text-amber-300 font-semibold">
                        {Math.round(settings.tiltSmoothing * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.15}
                      max={0.95}
                      step={0.05}
                      value={settings.tiltSmoothing}
                      onChange={(e) =>
                        onUpdateSettings({ tiltSmoothing: Number(e.target.value) })
                      }
                      className="accent-[#F59E0B] cursor-pointer"
                    />
                  </label>

                  <div className="sm:col-span-2 flex items-center justify-between gap-4 pt-2 border-t border-[#FAF3E8]/10">
                    <span className="text-xs font-medium text-[#E5D3BE]">
                      Invert Left / Right Tilt
                    </span>
                    <SwitchControl
                      size="sm"
                      checked={settings.tiltInvert}
                      onToggle={() => onUpdateSettings({ tiltInvert: !settings.tiltInvert })}
                      onLabel="Inverted"
                      offLabel="Standard"
                      ariaLabel="Invert Left / Right Tilt"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Controls Reference */}
            <div className="pt-2 border-t border-[#FAF3E8]/10">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200 mb-2.5">
                <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Controls Reference</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {[
                  { action: 'Aim & Charge Toss', keys: 'Hold Click / Space or Touch Pad' },
                  { action: 'Hop Squares', keys: 'Click Tile, Space, W/S, or Tap Hop' },
                  { action: 'Steer Aim / Balance', keys: 'A/D, Arrows, Stick, or Tilt' },
                  { action: 'Scoop River Stone', keys: 'E, Enter, Space, Click, or Tap Scoop' },
                  { action: 'Switch Match Camera', keys: 'C Key or Camera Button' },
                  { action: 'Orbit / View Dock', keys: 'Right-Drag / 2-Finger · H Key' },
                ].map((item) => (
                  <div
                    key={item.action}
                    className="flex items-center justify-between gap-2 bg-black/35 border border-white/10 rounded-lg px-3 py-2"
                  >
                    <span className="text-[#E5D3BE]/80">{item.action}</span>
                    <span className="font-mono-num text-[11px] font-semibold text-amber-200 text-right">
                      {item.keys}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 4. Privacy, Ads & Information */}
          <section className={`bg-white/[0.045] border ${UI_BORDER.subtle} rounded-2xl p-4 sm:p-5 flex flex-col gap-4`}>
            <SectionHeader
              variant="heading"
              icon={<ShieldCheck className="w-4 h-4 text-amber-300" aria-hidden="true" />}
              title="Privacy, Ads & Information"
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-black/35 border border-white/10 rounded-lg px-3.5 py-3">
              <div>
                <div className="text-xs font-semibold text-[#FAF3E8]">Google Ad Personalization</div>
                <div className="text-[11px] text-[#E5D3BE]/65">
                  Choose whether optional sponsor spots &amp; breaks may use ad personalization cookies
                </div>
              </div>
              <SegmentedControl
                variant="action"
                size="sm"
                ariaLabel="Google Ad Personalization"
                value={
                  settings.adPersonalizationConsent === 'non_personalized'
                    ? 'non_personalized'
                    : 'personalized'
                }
                onChange={(val) => onUpdateSettings({ adPersonalizationConsent: val })}
                options={[
                  { id: 'personalized', label: 'Personalized' },
                  { id: 'non_personalized', label: 'Non-Personalized' },
                ]}
                containerClassName="grid-cols-2 shrink-0"
                buttonClassName="px-3"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {[
                { href: '/how-to-play', label: 'How to Play' },
                { href: '/about', label: 'About Sonko' },
                { href: '/privacy', label: 'Privacy Policy' },
                { href: '/terms', label: 'Terms of Use' },
                { href: '/contact', label: 'Contact Us' },
              ].map((link) => (
                <Link
                  key={link.href}
                  to={link.href}
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/35 hover:bg-white/[0.08] border border-white/14 text-amber-200 hover:text-amber-100 font-medium transition-colors"
                >
                  <span>{link.label}</span>
                  <ExternalLink className="w-3 h-3 opacity-75" aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <ModalFooter className="py-3.5 text-xs text-[#E5D3BE]/70">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              Saved automatically ·{' '}
              {settings.graphicsQuality === DEFAULT_SETTINGS.graphicsQuality &&
              settings.shadowsEnabled === DEFAULT_SETTINGS.shadowsEnabled &&
              settings.dynamicWeather === DEFAULT_SETTINGS.dynamicWeather
                ? 'Ready for play'
                : 'Custom profile active'}
            </span>
            {currentBuild.buildId && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-[11px] text-[#E5D3BE]/55">
                  Build {currentBuild.buildId}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {updateAvailable && canUpdateNow && (
              <button
                type="button"
                onClick={() => void applyAppUpdate()}
                disabled={isApplyingUpdate}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap disabled:opacity-65 ${UI_CONTROL.secondaryButton}`}
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-amber-300 ${isApplyingUpdate ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{isApplyingUpdate ? 'Updating...' : 'Update Sonko'}</span>
              </button>
            )}
            {updateAvailable && !canUpdateNow && (
              <span className="text-[11px] text-amber-300/90 whitespace-nowrap">
                Update queued until match ends
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`px-5 py-2 rounded-lg text-xs whitespace-nowrap ${UI_CONTROL.amberAction}`}
            >
              Done
            </button>
          </div>
        </ModalFooter>
    </ModalShell>
  );
}

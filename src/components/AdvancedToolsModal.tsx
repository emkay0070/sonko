import React from 'react';
import { Camera, Eye, Sliders, X } from 'lucide-react';
import { CompoundCameraPreset, CharacterViewportPose, SpeechState } from './UgandanCompoundViewport';
import { SectionHeader, UI_BORDER, UI_SURFACE } from './ui';

export interface AdvancedToolsModalProps {
  open: boolean;
  onClose: () => void;
  cameraPreset: CompoundCameraPreset;
  onSelectCamera: (cam: CompoundCameraPreset) => void;
  characterPose: CharacterViewportPose;
  onSelectPose: (pose: CharacterViewportPose) => void;
  characterSpeech: SpeechState;
  onSelectSpeech: (speech: SpeechState) => void;
  onInspectFullYard: () => void;
}

const WORLD_CAMERAS: Array<{ id: CompoundCameraPreset; label: string }> = [
  { id: 'lobby_home', label: 'Hero Stage' },
  { id: 'lobby_world', label: 'Wide Yard' },
  { id: 'characters', label: 'Cast Lineup' },
  { id: 'courtyard', label: 'Courtyard' },
  { id: 'gate_path', label: 'Gate Trail' },
  { id: 'east_clearing', label: 'East Clearing' },
  { id: 'drone_vista', label: 'Drone Vista' },
  { id: 'overhead', label: 'Overhead' },
];

const POSE_OPTIONS: Array<{ id: CharacterViewportPose; label: string }> = [
  { id: 'idle', label: 'Idle Rest' },
  { id: 'hopping', label: 'Hopping' },
  { id: 'balancing', label: 'Balancing' },
  { id: 'landing', label: 'Two-Foot Landing' },
  { id: 'victory', label: 'Victory Celebration' },
];

const SPEECH_OPTIONS: Array<{ id: SpeechState; label: string }> = [
  { id: 'silent', label: 'Silent' },
  { id: 'cheering', label: 'Cheer' },
  { id: 'laughing', label: 'Laugh' },
  { id: 'banter', label: 'Banter' },
];

export function AdvancedToolsModal({
  open,
  onClose,
  cameraPreset,
  onSelectCamera,
  characterPose,
  onSelectPose,
  characterSpeech,
  onSelectSpeech,
  onInspectFullYard,
}: AdvancedToolsModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Advanced 3D & Studio Tools"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
    >
      <div className={`w-full max-w-lg ${UI_SURFACE.modal} border ${UI_BORDER.modal} rounded-2xl p-6 shadow-2xl flex flex-col gap-5 text-left`}>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#F5ECDD]/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-4 h-4 text-[#EFB342]" aria-hidden="true" />
            <h2 className="font-display font-bold text-base text-[#F5ECDD]">
              Advanced 3D &amp; Studio Tools
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Advanced Tools"
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 text-[#F5ECDD] flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera Framing */}
        <div>
          <SectionHeader
            title="Camera Framing & Viewport Angle"
            icon={<Camera className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />}
            variant="label"
            className="mb-2 text-[#F5ECDD]/80 font-semibold"
          />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {WORLD_CAMERAS.map((cam) => {
              const active = cameraPreset === cam.id;
              return (
                <button
                  key={cam.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectCamera(cam.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer text-center truncate ${
                    active
                      ? 'bg-[#EFB342]/20 border-[#EFB342] text-[#F5ECDD] font-bold'
                      : 'bg-white/[0.04] border-[#F5ECDD]/10 text-[#F5ECDD]/75 hover:bg-white/[0.08]'
                  }`}
                >
                  {cam.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Actor Pose */}
        <div>
          <SectionHeader title="Actor 3D Pose" variant="label" className="mb-2 text-[#F5ECDD]/80 font-semibold" />
          <div className="flex flex-wrap gap-1.5">
            {POSE_OPTIONS.map((p) => {
              const active = characterPose === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectPose(p.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#EFB342]/20 border-[#EFB342] text-[#F5ECDD]'
                      : 'bg-white/[0.04] border-[#F5ECDD]/10 text-[#F5ECDD]/75 hover:bg-white/[0.08]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Expression */}
        <div>
          <SectionHeader title="Facial Expression & Speech" variant="label" className="mb-2 text-[#F5ECDD]/80 font-semibold" />
          <div className="flex flex-wrap gap-1.5">
            {SPEECH_OPTIONS.map((sp) => {
              const active = characterSpeech === sp.id;
              return (
                <button
                  key={sp.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectSpeech(sp.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#EFB342]/20 border-[#EFB342] text-[#F5ECDD]'
                      : 'bg-white/[0.04] border-[#F5ECDD]/10 text-[#F5ECDD]/75 hover:bg-white/[0.08]'
                  }`}
                >
                  {sp.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick Roam Link */}
        <div className="pt-2 border-t border-[#F5ECDD]/10 flex justify-between items-center">
          <button
            type="button"
            onClick={() => {
              onClose();
              onInspectFullYard();
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#EFB342] hover:underline cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Launch Free Roam Camera</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-[#F5ECDD] text-xs font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

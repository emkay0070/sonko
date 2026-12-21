import React from 'react';
import {
  Bot,
  Camera,
  EyeOff,
  Home,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import type { TouchControllerLayout, TouchControlsMode } from '../game/settings';
import { TraditionalArcadeController } from './hud/TraditionalArcadeController';
import { UI_BORDER, UI_CONTROL, UI_SURFACE } from './ui';
import { sonkoAudio } from '../game/audio';
import { sonkoVoice } from '../game/voiceEngine';
import {
  getActiveMatchParticipant,
  getActiveParticipant,
  getActiveReadyParticipant,
  getUnclaimedOrdinaryClasses,
  READY_SCENARIO_LIST,
  TRADITIONAL_MATCH_SCENARIO_LIST,
  TRADITIONAL_SCENARIO_LIST,
  type ReadyScenarioId,
  type TraditionalMatchScenarioId,
  type TraditionalScenarioId,
} from '../game/traditional';
import type {
  ClickStanceMode,
  TraditionalSandboxDriver,
  TraditionalSandboxSnapshot,
} from '../scene3d/traditionalSandboxDriver';
import type { CompoundCameraPreset } from './UgandanCompoundViewport';

export interface TraditionalOrdinarySandboxOverlayProps {
  snapshot: TraditionalSandboxSnapshot;
  driver: TraditionalSandboxDriver | null;
  cameraPreset: CompoundCameraPreset;
  touchControlsMode?: TouchControlsMode;
  controllerLayout?: TouchControllerLayout;
  onSelectCamera: (cam: CompoundCameraPreset) => void;
  onExit: () => void;
}

const CLICK_STANCE_OPTIONS: Array<{ id: ClickStanceMode; label: string }> = [
  { id: 'AUTO', label: 'Auto' },
  { id: 'ONE_FOOT', label: '1 Foot' },
  { id: 'TWO_FEET_OPEN', label: '2 Feet OPEN' },
  { id: 'HOUSE_REST', label: 'House Rest' },
  { id: 'KIIYAMBI_ONE_FOOT', label: 'Kiiyambi 1-Ft' },
];

const CAMERA_CYCLE: CompoundCameraPreset[] = ['play', 'eye_view', 'aim_target', 'top_aim', 'courtyard'];
const CAMERA_LABELS: Partial<Record<CompoundCameraPreset, string>> = {
  play: 'Dynamic',
  eye_view: 'Eye View',
  aim_target: 'Aim',
  top_aim: 'Top',
  courtyard: 'Side',
};

export function TraditionalOrdinarySandboxOverlay({
  snapshot,
  driver,
  cameraPreset,
  touchControlsMode = 'auto',
  controllerLayout = 'analog',
  onSelectCamera,
  onExit,
}: TraditionalOrdinarySandboxOverlayProps) {
  const {
    sandboxMode,
    state,
    candidates,
    canRetrieveEkyana,
    isChargingToss,
    tossChargePower,
    legIntent,
    clickStanceMode,
    readyState,
    readyPerception,
    matchState,
    activeCallBanner,
    stageLabel,
    matchAiEnabled,
    logs,
  } = snapshot;

  const active = getActiveParticipant(state);
  const readyActive = getActiveReadyParticipant(readyState);
  const matchActive = getActiveMatchParticipant(matchState);
  const unclaimed = getUnclaimedOrdinaryClasses(state.houses);

  const isMatchMode = sandboxMode === 'MATCH';
  const isReadyMode = sandboxMode === 'READY';
  const isReadyView = isReadyMode || (isMatchMode && matchState.stage === 'READY');
  const isHouseBuildView = isMatchMode && matchState.stage === 'HOUSE_BUILDING' && Boolean(matchState.houseBuilding);
  const isMatchCompleteView = isMatchMode && matchState.stage === 'MATCH_COMPLETE' && Boolean(matchState.completion);
  const isOrdinaryPlayView = !isReadyView && !isHouseBuildView && !isMatchCompleteView;

  const matchHousesClaimed = Object.keys(matchState.houses).length;
  const activePlayerName = isMatchMode
    ? matchActive.displayName
    : isReadyMode
      ? readyActive.displayName
      : active.displayName;
  const activePlayerColor = isMatchMode
    ? matchActive.color
    : isReadyMode
      ? readyActive.color
      : active.color;

  // UI state (clean player view by default; dev tools hidden in normal matches unless ?dev=1)
  const showDevToolsTrigger =
    !isMatchMode ||
    (typeof window !== 'undefined' &&
      (new URLSearchParams(window.location.search).get('dev') === '1' ||
        window.localStorage.getItem('sonko_dev_tools') === '1'));
  const [devToolsOpen, setDevToolsOpen] = React.useState(false);
  const [muted, setMuted] = React.useState(() => sonkoAudio.isMuted());

  const rivalGrantableHouses = Object.entries(matchState.houses).filter(([, h]) => {
    if (h.ownerId === matchActive.participantId || h.isProtectedLoserHouse) return false;
    const owner = matchState.participants.find((p) => p.participantId === h.ownerId);
    return Boolean(owner && !owner.withdrawn);
  });

  const pendingKiiyambiRequests = matchState.kiiyambiRequests.filter((r) => r.status === 'PENDING');

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    sonkoAudio.setMuted(next);
    sonkoVoice.setMuted(next);
  };

  const cycleCamera = () => {
    const idx = CAMERA_CYCLE.indexOf(cameraPreset);
    onSelectCamera(CAMERA_CYCLE[(idx + 1) % CAMERA_CYCLE.length]);
  };

  const toggleAimCamera = () => {
    onSelectCamera(cameraPreset === 'eye_view' ? 'play' : 'eye_view');
  };

  const sanitizePlayerText = (raw: string) =>
    raw
      .replace(/\s*\((?:div|diag|outer)_[a-z0-9_]+\)/gi, '')
      .replace(/\s*\[[A-Z0-9_]+\]/g, '')
      .trim();

  const hasOffAlert =
    (isOrdinaryPlayView && state.phase === 'TURN_OFF') ||
    (isReadyView && readyState.phase === 'READY_DISPUTE_VERIFY' && Boolean(readyState.activeDispute));

  const isBotTurnNow =
    isMatchMode && matchAiEnabled && matchActive.participantId !== 'kato' && !matchActive.withdrawn && !isMatchCompleteView;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2.5 sm:p-4 overflow-hidden">
      {/* Eyes-Closed Perception Veil (Phase 09D/09F — zero hidden spatial leakage) */}
      {isReadyView && readyPerception.areEyesClosed && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-0 -z-10 flex items-center justify-center bg-[#060908]/95 transition-opacity duration-200"
        >
          <div className="flex flex-col items-center gap-2 text-center px-6">
            <EyeOff className="w-10 h-10 text-sky-300/75" aria-hidden="true" />
            <p className="text-sm font-bold uppercase tracking-widest text-sky-200/90">
              Eyes Closed
            </p>
            <p className="max-w-sm text-xs text-[#F5ECDD]/70">
              Walk from memory. Listen for YES! before each step.
            </p>
          </div>
        </div>
      )}

      {/* Top Perimeter Clusters — Matched to Digital 10/5 HUD */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        {/* Top-Left: Minimal Player Avatar Capsules with Houses Count */}
        <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
          {isMatchMode ? (
            matchState.participants.map((p) => {
              const isTurn = p.participantId === matchActive.participantId && !isMatchCompleteView;
              const houseCount = p.ownedHouseIds.length;
              const isSpeaker =
                activeCallBanner &&
                activeCallBanner.speakerLabel.toLowerCase() === p.displayName.toLowerCase();
              const ownerPendingReqs = pendingKiiyambiRequests.filter(
                (r) => r.ownerParticipantId === p.participantId
              );
              const showRedOffCapsule = isTurn && hasOffAlert;
              return (
                <div
                  key={p.participantId}
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-2xl border transition-all ${UI_SURFACE.hudGlass} ${
                    p.withdrawn
                      ? 'border-white/10 opacity-50'
                      : showRedOffCapsule
                        ? 'border-red-400/85 shadow-[0_0_20px_-6px_rgba(248,113,113,0.55)]'
                        : isTurn
                          ? 'border-amber-400/80 shadow-[0_0_20px_-6px_rgba(245,158,11,0.45)]'
                          : 'border-white/12 opacity-80'
                  }`}
                >
                  <div
                    className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center font-display font-extrabold text-sm text-white shrink-0 border-2 ${
                      showRedOffCapsule
                        ? 'border-red-300'
                        : isTurn
                          ? 'border-amber-300'
                          : 'border-white/25'
                    }`}
                    style={{ backgroundColor: p.color }}
                  >
                    {p.initial}
                  </div>
                  <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] sm:text-xs font-semibold text-[#FAF3E8] truncate max-w-[92px]">
                        {p.displayName}
                      </span>
                      {isTurn && isBotTurnNow && (
                        <Bot className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono-num text-[#E5D3BE]/75">
                      {p.withdrawn ? (
                        <span>Out</span>
                      ) : showRedOffCapsule ? (
                        <span className="text-red-300 font-bold truncate max-w-[130px]">
                          OFF!
                        </span>
                      ) : isSpeaker && activeCallBanner ? (
                        <span className="text-amber-300 font-bold truncate max-w-[125px]">
                          {sanitizePlayerText(activeCallBanner.text)}
                        </span>
                      ) : isTurn ? (
                        <>
                          <span className="text-amber-200 truncate max-w-[110px]">
                            {isOrdinaryPlayView && active.currentTargetRegionId
                              ? `Class ${active.currentTargetRegionId}`
                              : stageLabel}
                          </span>
                          {isOrdinaryPlayView &&
                            state.phase !== 'TOSS_AIM' &&
                            state.phase !== 'STONE_FLIGHT' && (
                              <span className="text-emerald-300/90">
                                · {active.supportingLeg === 'LEFT' ? 'L' : 'R'}
                              </span>
                            )}
                          {isReadyView && (
                            <span className="text-amber-300">
                              · {readyActive.chancesRemaining}/{readyState.config.agreedChanceAllowance}
                            </span>
                          )}
                          {isHouseBuildView && matchState.houseBuilding && (
                            <span className="text-purple-300">
                              · {matchState.houseBuilding.chancesRemaining}/{matchState.config.agreedChanceAllowance}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 text-[#E5D3BE]/65">
                          <Home className="w-2.5 h-2.5" aria-hidden="true" />
                          <span>{houseCount}</span>
                        </span>
                      )}
                    </div>
                    {ownerPendingReqs.length > 0 && (
                      <div className="flex items-center gap-1 mt-1">
                        {ownerPendingReqs.map((req) => (
                          <React.Fragment key={req.id}>
                            <button
                              type="button"
                              onClick={() => driver?.matchRespondKiiyambi(req.id, true)}
                              className="px-1.5 py-0.5 rounded bg-emerald-400 text-[#071810] text-[10px] font-bold cursor-pointer"
                            >
                              Allow {req.obstructingRegionId}
                            </button>
                            <button
                              type="button"
                              onClick={() => driver?.matchRespondKiiyambi(req.id, false)}
                              className="px-1.5 py-0.5 rounded bg-red-500/30 border border-red-400/50 text-red-100 text-[10px] font-bold cursor-pointer"
                            >
                              No
                            </button>
                          </React.Fragment>
                        ))}
                      </div>
                    )}
                  </div>
                  <div
                    className={`pl-1.5 font-display font-extrabold font-mono-num tabular-nums text-base sm:text-lg leading-none ${
                      isTurn ? 'text-amber-300' : 'text-[#FAF3E8]'
                    }`}
                    title="Houses owned"
                  >
                    {houseCount}
                  </div>
                </div>
              );
            })
          ) : (
            <div
              className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-2xl border ${UI_SURFACE.hudGlass} ${
                hasOffAlert
                  ? 'border-red-400/85 shadow-[0_0_20px_-6px_rgba(248,113,113,0.55)]'
                  : 'border-amber-400/80 shadow-[0_0_20px_-6px_rgba(245,158,11,0.45)]'
              }`}
            >
              <div
                className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center font-display font-extrabold text-sm text-white shrink-0 border-2 ${
                  hasOffAlert ? 'border-red-300' : 'border-amber-300'
                }`}
                style={{ backgroundColor: activePlayerColor }}
              >
                {activePlayerName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-[11px] sm:text-xs font-semibold text-[#FAF3E8]">
                  {activePlayerName}
                </div>
                <div className={`text-[10px] font-mono-num ${hasOffAlert ? 'text-red-300 font-bold' : 'text-amber-200'}`}>
                  {hasOffAlert
                    ? 'OFF!'
                    : activeCallBanner
                      ? sanitizePlayerText(activeCallBanner.text)
                      : `${stageLabel}${
                          isOrdinaryPlayView && active.currentTargetRegionId
                            ? ` · Class ${active.currentTargetRegionId}`
                            : ''
                        }`}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: Minimal Action Controls Matching Digital 10/5 */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          {isMatchMode && (
            <button
              type="button"
              onClick={() => driver?.setMatchAiEnabled(!matchAiEnabled)}
              title={matchAiEnabled ? 'Opponent AI On' : 'Opponent AI Off (Pass & Play)'}
              aria-label={matchAiEnabled ? 'Disable opponent AI' : 'Enable opponent AI'}
              className={`min-w-[44px] min-h-[44px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                matchAiEnabled
                  ? 'bg-sky-500/22 border-sky-400/55 text-sky-200'
                  : `${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border-white/14 text-[#FAF3E8]`
              }`}
            >
              <Bot className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">{matchAiEnabled ? 'AI' : '2P'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={cycleCamera}
            aria-label="Switch camera angle"
            title={`Camera: ${CAMERA_LABELS[cameraPreset] ?? cameraPreset}`}
            className={`lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl ${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border border-white/14 text-[#FAF3E8] transition-colors cursor-pointer`}
          >
            <Camera className="w-4 h-4 text-amber-300" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl ${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border border-white/14 text-[#FAF3E8] transition-colors cursor-pointer`}
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-amber-300" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-amber-300" aria-hidden="true" />
            )}
          </button>
          {showDevToolsTrigger && (
            <button
              type="button"
              onClick={() => setDevToolsOpen((v) => !v)}
              title="Developer Testing Tools"
              aria-label="Toggle developer tools"
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer ${
                devToolsOpen
                  ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                  : `${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border-white/14 text-[#E5D3BE]/80 hover:text-white`
              }`}
            >
              <Wrench className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit match"
            className={`min-w-[44px] min-h-[44px] px-3 flex items-center gap-1.5 rounded-xl ${UI_SURFACE.hudGlass} hover:bg-white/[0.14] border border-white/14 text-xs font-medium text-[#FAF3E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
          >
            <X className="w-4 h-4 text-amber-300" aria-hidden="true" />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>

      {/* Middle Area: Keeps 3D courtyard unobstructed (zero floating call/foul/tip popovers) */}
      <div className="flex-1 flex items-center justify-end py-2 min-h-0">
        {showDevToolsTrigger && devToolsOpen && (
          <div className="pointer-events-auto w-[min(350px,92vw)] max-h-full overflow-y-auto rounded-2xl bg-[#121D18]/96 border border-[#F5ECDD]/20 p-3.5 flex flex-col gap-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#EFB342]">
                Development Controls
              </span>
              <button
                type="button"
                onClick={() => setDevToolsOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-[#F5ECDD]/70 cursor-pointer"
                aria-label="Close dev controls"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/15 bg-black/35 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => driver?.exitReadyToOrdinary()}
                className={`py-1 rounded-md cursor-pointer ${
                  sandboxMode === 'ORDINARY'
                    ? 'bg-[#EFB342] text-[#18251F]'
                    : 'text-[#F5ECDD]/70 hover:text-white'
                }`}
              >
                Ordinary
              </button>
              <button
                type="button"
                onClick={() => driver?.loadReadyScenario(readyState.scenarioId)}
                className={`py-1 rounded-md cursor-pointer ${
                  isReadyMode ? 'bg-sky-400 text-[#071520]' : 'text-[#F5ECDD]/70 hover:text-white'
                }`}
              >
                READY
              </button>
              <button
                type="button"
                onClick={() => driver?.loadMatchScenario(matchState.scenarioId)}
                className={`py-1 rounded-md cursor-pointer ${
                  isMatchMode
                    ? 'bg-emerald-400 text-[#071810]'
                    : 'text-[#F5ECDD]/70 hover:text-white'
                }`}
              >
                Full Match
              </button>
            </div>

            {/* Scenario Picker + Reset */}
            <div className="flex items-center gap-1.5">
              {isMatchMode ? (
                <select
                  aria-label="Match Scenario"
                  value={matchState.scenarioId}
                  onChange={(e) =>
                    driver?.loadMatchScenario(e.target.value as TraditionalMatchScenarioId)
                  }
                  className="flex-1 min-h-[30px] px-2 py-1 rounded-lg bg-[#0D1511] border border-white/20 text-xs text-[#F5ECDD]"
                >
                  {TRADITIONAL_MATCH_SCENARIO_LIST.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.title}
                    </option>
                  ))}
                </select>
              ) : isReadyMode ? (
                <select
                  aria-label="READY Scenario"
                  value={readyState.scenarioId}
                  onChange={(e) => driver?.loadReadyScenario(e.target.value as ReadyScenarioId)}
                  className="flex-1 min-h-[30px] px-2 py-1 rounded-lg bg-[#0D1511] border border-white/20 text-xs text-[#F5ECDD]"
                >
                  {READY_SCENARIO_LIST.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.title}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  aria-label="Ordinary Scenario"
                  value={state.scenarioId}
                  onChange={(e) => driver?.loadScenario(e.target.value as TraditionalScenarioId)}
                  className="flex-1 min-h-[30px] px-2 py-1 rounded-lg bg-[#0D1511] border border-white/20 text-xs text-[#F5ECDD]"
                >
                  {TRADITIONAL_SCENARIO_LIST.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.title}
                    </option>
                  ))}
                </select>
              )}
              <button
                type="button"
                onClick={() =>
                  isMatchMode
                    ? driver?.loadMatchScenario(matchState.scenarioId)
                    : isReadyMode
                      ? driver?.loadReadyScenario(readyState.scenarioId)
                      : driver?.loadScenario(state.scenarioId)
                }
                className="min-h-[30px] px-2 rounded-lg border border-white/15 bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#F5ECDD] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Raw Sliders & Testing Overrides */}
            {isOrdinaryPlayView && (state.phase === 'TOSS_AIM' || state.phase === 'STONE_FLIGHT') && (
              <div className="grid grid-cols-2 gap-2 text-[11px] text-[#F5ECDD]/80">
                <label className="flex flex-col gap-0.5">
                  <span>Aim ({state.aimAngleOffset.toFixed(2)})</span>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={state.aimAngleOffset}
                    onChange={(e) =>
                      driver?.setAimParams({ aimAngleOffset: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Power ({Math.round(tossChargePower * 100)}%)</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.01}
                    value={tossChargePower}
                    onChange={(e) => driver?.setAimParams({ aimPower: Number(e.target.value) })}
                  />
                </label>
              </div>
            )}

            {isOrdinaryPlayView &&
              (state.phase === 'HOP_OUT' ||
                state.phase === 'FAR_TURNAROUND' ||
                state.phase === 'HOP_BACK') && (
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-3 gap-1 text-[10px]">
                    {(
                      [
                        { id: 'MATCH_SUPPORTING', label: `Auto (${active.supportingLeg})` },
                        { id: 'LEFT', label: 'Left Foot' },
                        { id: 'RIGHT', label: 'Right Foot' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => driver?.setLegIntent(opt.id)}
                        className={`py-1 rounded border font-semibold cursor-pointer ${
                          legIntent === opt.id
                            ? 'bg-[#EFB342]/25 border-[#EFB342] text-[#FDE68A]'
                            : 'bg-black/25 border-white/12 text-[#F5ECDD]/75'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1 text-[10px]">
                    {CLICK_STANCE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => driver?.setClickStanceMode(opt.id)}
                        className={`px-2 py-0.5 rounded border cursor-pointer ${
                          clickStanceMode === opt.id
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                            : 'bg-black/25 border-white/12 text-[#F5ECDD]/75'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {isHouseBuildView && matchState.houseBuilding && (
              <div className="grid grid-cols-2 gap-2 text-[11px] text-[#F5ECDD]/80">
                <label className="flex flex-col gap-0.5">
                  <span>Back Angle ({matchState.houseBuilding.throwAngleOffset.toFixed(2)})</span>
                  <input
                    type="range"
                    min={-0.95}
                    max={0.95}
                    step={0.02}
                    value={matchState.houseBuilding.throwAngleOffset}
                    onChange={(e) =>
                      driver?.setBackwardAim({ throwAngleOffset: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span>Back Power ({Math.round(matchState.houseBuilding.throwPower * 100)}%)</span>
                  <input
                    type="range"
                    min={0.05}
                    max={1.2}
                    step={0.01}
                    value={matchState.houseBuilding.throwPower}
                    onChange={(e) =>
                      driver?.setBackwardAim({ throwPower: Number(e.target.value) })
                    }
                  />
                </label>
              </div>
            )}

            {isReadyView && (
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => driver?.readyRaiseOff('Observer')}
                  className="py-1 rounded-lg bg-red-500/20 border border-red-400/45 text-red-100 font-bold cursor-pointer"
                >
                  Simulate OFF!
                </button>
                <button
                  type="button"
                  onClick={() => driver?.readyTriggerBunch()}
                  className="py-1 rounded-lg bg-red-500/15 border border-red-400/35 text-red-200 font-bold cursor-pointer"
                >
                  Trigger BUNCH!
                </button>
                <button
                  type="button"
                  onClick={() =>
                    driver?.setReadyConfig({
                      completionVariant:
                        readyState.config.completionVariant === 'original'
                          ? 'alternative'
                          : 'original',
                    })
                  }
                  className="col-span-2 py-1 rounded-lg border border-white/15 bg-black/30 text-[#F5ECDD]/85 font-semibold cursor-pointer"
                >
                  READY Exit Variant: {readyState.config.completionVariant}
                </button>
              </div>
            )}

            {/* Match Roster & Withdrawal */}
            {isMatchMode && (
              <div className="flex flex-col gap-1 border-t border-white/10 pt-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#F5ECDD]/60">
                  Match Players ({matchHousesClaimed}/9 Houses)
                </span>
                {matchState.participants.map((p) => (
                  <div
                    key={p.participantId}
                    className="flex items-center justify-between gap-1 rounded-lg bg-black/25 border border-white/10 px-2 py-1 text-[11px]"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="truncate font-semibold">{p.displayName}</span>
                      <span className="text-[#F5ECDD]/55">{p.ownedHouseIds.length}h</span>
                      {p.withdrawn && (
                        <span className="text-[9px] px-1 rounded bg-red-500/20 text-red-200">
                          Withdrawn
                        </span>
                      )}
                    </div>
                    {!p.withdrawn && !isMatchCompleteView && (
                      <button
                        type="button"
                        onClick={() => driver?.matchWithdrawPlayer(p.participantId)}
                        className="px-1.5 py-0.5 rounded bg-red-500/15 border border-red-400/35 text-[10px] font-bold text-red-200 cursor-pointer"
                      >
                        Step Out
                      </button>
                    )}
                  </div>
                ))}
                {matchState.stage === 'ORDINARY' && (
                  <div className="grid grid-cols-2 gap-1 mt-1">
                    <button
                      type="button"
                      onClick={() => driver?.matchTransitionToReady()}
                      className="py-1 rounded-lg bg-sky-400/20 border border-sky-400/40 text-[10px] font-bold text-sky-200 cursor-pointer"
                    >
                      Jump to READY
                    </button>
                    <button
                      type="button"
                      onClick={() => driver?.matchRotateTurn()}
                      className="py-1 rounded-lg bg-white/10 border border-white/15 text-[10px] font-bold text-[#F5ECDD] cursor-pointer"
                    >
                      Next Turn
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Provisional Unresolved Rules Configs */}
            <div className="border-t border-white/10 pt-2 flex flex-col gap-1.5">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#F5ECDD]/60">
                <SlidersHorizontal className="w-3 h-3 text-[#EFB342]" aria-hidden="true" />
                <span>Provisional Rule Settings</span>
              </div>
              <div className="grid grid-cols-2 gap-1 text-[10px]">
                <button
                  type="button"
                  onClick={() =>
                    driver?.setBlockerConfig({
                      restrictedOpenPosture:
                        state.blockerConfig.restrictedOpenPosture === 'SINGLE_FOOT_ONLY_PROVISIONAL'
                          ? 'TWO_FEET_PENDING_OWNER'
                          : 'SINGLE_FOOT_ONLY_PROVISIONAL',
                    })
                  }
                  className="px-2 py-1 rounded border border-white/14 bg-black/30 text-left cursor-pointer"
                >
                  Restr. OPEN:{' '}
                  <strong className="text-[#EFB342]">
                    {state.blockerConfig.restrictedOpenPosture === 'SINGLE_FOOT_ONLY_PROVISIONAL'
                      ? '1-Ft'
                      : '2-Ft'}
                  </strong>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    driver?.setBlockerConfig({
                      ordinaryOpenCallRequirement:
                        state.blockerConfig.ordinaryOpenCallRequirement ===
                        'OPTIONAL_VERBAL_CONFIRMED'
                          ? 'REQUIRED_PENDING_OWNER'
                          : 'OPTIONAL_VERBAL_CONFIRMED',
                    })
                  }
                  className="px-2 py-1 rounded border border-white/14 bg-black/30 text-left cursor-pointer"
                >
                  OPEN Call:{' '}
                  <strong className="text-[#EFB342]">
                    {state.blockerConfig.ordinaryOpenCallRequirement === 'OPTIONAL_VERBAL_CONFIRMED'
                      ? 'Optional'
                      : 'Required'}
                  </strong>
                </button>
                <div className="px-2 py-1 rounded border border-white/10 bg-black/25 text-left text-[#F5ECDD]/70">
                  House Fail:{' '}
                  <strong className="text-emerald-300">READY P1</strong>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    driver?.setMatchConfig({
                      chancePoolMode:
                        matchState.config.chancePoolMode === 'INDEPENDENT_POOLS_PROVISIONAL'
                          ? 'SHARED_POOL_PROVISIONAL'
                          : 'INDEPENDENT_POOLS_PROVISIONAL',
                    })
                  }
                  className="px-2 py-1 rounded border border-white/14 bg-black/30 text-left cursor-pointer"
                >
                  Chances:{' '}
                  <strong className="text-[#EFB342]">
                    {matchState.config.chancePoolMode === 'INDEPENDENT_POOLS_PROVISIONAL'
                      ? 'Separate'
                      : 'Shared'}
                  </strong>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const current = isMatchMode
                      ? matchState.config.ordinaryChanceAllowance
                      : state.agreedChanceAllowance;
                    const next = ((current + 1) % 4) as 0 | 1 | 2 | 3;
                    driver?.setOrdinaryChanceAllowance(next);
                  }}
                  className="col-span-2 px-2 py-1 rounded border border-white/14 bg-black/30 text-left cursor-pointer"
                >
                  Ord. Chances:{' '}
                  <strong className="text-[#EFB342]">
                    {(isMatchMode
                      ? matchState.config.ordinaryChanceAllowance
                      : state.agreedChanceAllowance) === 0
                      ? 'Off (default)'
                      : `${
                          isMatchMode
                            ? matchState.config.ordinaryChanceAllowance
                            : state.agreedChanceAllowance
                        } retry`}
                  </strong>
                </button>
              </div>
            </div>

            {/* Compact Rule Log */}
            <div className="border-t border-white/10 pt-2 flex flex-col gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#F5ECDD]/55">
                Event Log ({unclaimed.length} open)
              </span>
              <div className="max-h-24 overflow-y-auto flex flex-col gap-1 text-[10px] leading-snug">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className={
                      entry.kind === 'foul'
                        ? 'text-red-300'
                        : entry.kind === 'success'
                          ? 'text-emerald-300'
                          : entry.kind === 'call'
                            ? 'text-sky-300'
                            : 'text-[#F5ECDD]/70'
                    }
                  >
                    {entry.text}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Match Complete Podium — Matched to Digital 10/5 Modal Design */}
      {isMatchCompleteView && matchState.completion && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Traditional Sonko Match Results"
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
        >
          <div
            className={`pointer-events-auto w-full max-w-md ${UI_SURFACE.modal} border ${UI_BORDER.modal} rounded-2xl p-6 flex flex-col gap-5 shadow-2xl`}
          >
            <div>
              <div className="text-xs font-semibold text-amber-300">
                Traditional SONKO · {matchHousesClaimed}/9 Houses
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FAF3E8] mt-1">
                {matchState.completion.isDraw ? 'Match Drawn!' : 'Victory!'}
              </h2>
              <p className="text-sm text-[#E5D3BE]/85 mt-1">
                {matchState.completion.summaryMessage}
              </p>
            </div>
            <div className="border-t border-b border-[#FAF3E8]/12 py-3 flex flex-col gap-2.5">
              {matchState.completion.rankings.map((entry) => (
                <div key={entry.participantId} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono-num text-xs font-bold text-amber-300 w-7">
                      {entry.rank !== null ? `#${entry.rank}` : 'Out'}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full border border-white/40"
                      style={{ backgroundColor: entry.color }}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-[#FAF3E8]">{entry.displayName}</span>
                  </div>
                  <span className="font-mono-num text-xs text-[#E5D3BE]/85">
                    {entry.houseCount} {entry.houseCount === 1 ? 'House' : 'Houses'}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onExit}
                className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-medium ${UI_CONTROL.secondaryButton}`}
              >
                Main Menu
              </button>
              <button
                type="button"
                onClick={() => driver?.replayLastMatch()}
                className={`flex-1 py-2.5 px-4 rounded-xl text-sm font-bold ${UI_CONTROL.amberAction}`}
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sleek Digital-Matched Gameplay Controls (Desktop Slim Bar + Mobile Translucent Controller) */}
      <TraditionalArcadeController
        snapshot={snapshot}
        driver={driver}
        touchControlsMode={touchControlsMode}
        controllerLayout={controllerLayout}
        cameraPreset={cameraPreset}
        onSelectCamera={onSelectCamera}
        onToggleAimCamera={toggleAimCamera}
        isMatchMode={isMatchMode}
        isReadyView={isReadyView}
        isHouseBuildView={isHouseBuildView}
        isOrdinaryPlayView={isOrdinaryPlayView}
        isMatchCompleteView={isMatchCompleteView}
        isBotTurnNow={isBotTurnNow}
        canAskKiiyambi={rivalGrantableHouses.length > 0}
        targetRegionLabel={active.currentTargetRegionId}
        changeLegArmed={active.changeLegArmed}
        openCallAnnounced={state.isOpenCallAnnounced}
      />
    </div>
  );
}

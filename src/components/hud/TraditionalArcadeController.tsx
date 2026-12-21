import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Eye,
  EyeOff,
  Footprints,
  Hand,
  Home,
  RotateCw,
  Target,
} from 'lucide-react';
import type { TouchControllerLayout, TouchControlsMode } from '../../game/settings';
import type {
  TraditionalSandboxDriver,
  TraditionalSandboxSnapshot,
} from '../../scene3d/traditionalSandboxDriver';
import type { CompoundCameraPreset } from '../UgandanCompoundViewport';
import { UI_SURFACE } from '../ui';

const TOSS_RING_R = 35;
const TOSS_RING_C = 2 * Math.PI * TOSS_RING_R;
const STICK_MAX_R = 34;

function AimReticleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3.5 2.5" />
      <circle cx="12" cy="12" r="2.1" fill="currentColor" />
      <path d="M12 2.5V5.5M12 18.5V21.5M2.5 12H5.5M18.5 12H21.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

function HopLeapIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4.5 17.5C6.5 10.5 11.5 6.5 17 6.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M13.5 4.2L17.6 6.5L15.3 10.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 19.5H20.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.65" />
    </svg>
  );
}

function ScoopStoneIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <ellipse cx="12" cy="8.5" rx="4.2" ry="3" stroke="currentColor" strokeWidth="1.9" />
      <path d="M6.5 14.5C8 17.8 10.5 19 12 19C13.5 19 16 17.8 17.5 14.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <path d="M12 12V16.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function TossArcIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M4 18C6.8 9.5 13.5 6 19.5 7" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeDasharray="2.5 2.5" />
      <circle cx="18.5" cy="7.5" r="3" fill="currentColor" />
      <path d="M4 19.5H9.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.55" />
    </svg>
  );
}

function ArrowGlyph({ dir, className }: { dir: 'left' | 'right' | 'up'; className?: string }) {
  const rotation = dir === 'left' ? 'rotate-180' : dir === 'up' ? '-rotate-90' : '';
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`${className ?? ''} ${rotation}`} aria-hidden="true">
      <path d="M5 12H18M18 12L12.5 6.5M18 12L12.5 17.5" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

interface TraditionalArcadeControllerProps {
  snapshot: TraditionalSandboxSnapshot;
  driver: TraditionalSandboxDriver | null;
  touchControlsMode: TouchControlsMode;
  controllerLayout: TouchControllerLayout;
  cameraPreset: CompoundCameraPreset;
  onSelectCamera: (cam: CompoundCameraPreset) => void;
  onToggleAimCamera: () => void;
  isMatchMode: boolean;
  isReadyView: boolean;
  isHouseBuildView: boolean;
  isOrdinaryPlayView: boolean;
  isMatchCompleteView: boolean;
  isBotTurnNow: boolean;
  canAskKiiyambi: boolean;
  targetRegionLabel: string | null;
  changeLegArmed: boolean;
  openCallAnnounced: boolean;
}

const CAMERA_OPTIONS: Array<{ id: CompoundCameraPreset; label: string }> = [
  { id: 'play', label: 'Dynamic' },
  { id: 'eye_view', label: 'Eye View' },
  { id: 'aim_target', label: 'Aim' },
  { id: 'top_aim', label: 'Top' },
  { id: 'courtyard', label: 'Side' },
];

export function TraditionalArcadeController({
  snapshot,
  driver,
  touchControlsMode,
  controllerLayout,
  cameraPreset,
  onSelectCamera,
  onToggleAimCamera,
  isMatchMode,
  isReadyView,
  isHouseBuildView,
  isOrdinaryPlayView,
  isMatchCompleteView,
  isBotTurnNow,
  canAskKiiyambi,
  targetRegionLabel,
  changeLegArmed,
  openCallAnnounced,
}: TraditionalArcadeControllerProps) {
  const {
    state,
    candidates,
    canRetrieveEkyana,
    isChargingToss,
    tossChargePower,
    readyState,
    matchState,
  } = snapshot;

  const padRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const chargePointerIdRef = useRef<number | null>(null);
  const [stickOffset, setStickOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickEngaged, setStickEngaged] = useState(false);
  const [pressedArrow, setPressedArrow] = useState<'left' | 'right' | null>(null);

  const resetStick = useCallback(() => {
    stickPointerIdRef.current = null;
    setStickEngaged(false);
    setStickOffset({ x: 0, y: 0 });
    driver?.setTouchAxis(0);
  }, [driver]);

  useEffect(() => {
    return () => {
      driver?.setTouchAxis(0);
    };
  }, [driver]);

  const isAimPhase =
    (isOrdinaryPlayView && (state.phase === 'TOSS_AIM' || state.phase === 'STONE_FLIGHT')) ||
    (isReadyView && readyState.phase === 'READY_PREP_AIM') ||
    isHouseBuildView;

  const isChargeableToss =
    !isBotTurnNow &&
    !isMatchCompleteView &&
    ((isOrdinaryPlayView && state.phase === 'TOSS_AIM') || isHouseBuildView);

  const isTapThrow = !isBotTurnNow && isReadyView && readyState.phase === 'READY_PREP_AIM';
  const tossEnabled = isChargeableToss || isTapThrow;

  const isHopPhase =
    isOrdinaryPlayView &&
    (state.phase === 'HOP_OUT' ||
      state.phase === 'FAR_TURNAROUND' ||
      state.phase === 'HOP_BACK');

  const isReadyWalk =
    isReadyView &&
    (readyState.phase === 'READY_EYES_CLOSED_STEP' || readyState.phase === 'READY_EXIT_JUMP');

  const canUseDirectional = !isBotTurnNow && !isMatchCompleteView && (isAimPhase || isHopPhase || isReadyWalk);

  useEffect(() => {
    if (!canUseDirectional) {
      resetStick();
      setPressedArrow(null);
    }
  }, [canUseDirectional, resetStick]);

  // Strict rules-driven contextual action visibility
  const hasOpenCandidate = candidates.some((c) => c.stance === 'TWO_FEET_OPEN');
  const showOpenOrdinary =
    isOrdinaryPlayView &&
    isHopPhase &&
    (hasOpenCandidate ||
      openCallAnnounced ||
      state.currentTierIndex === 3 ||
      state.currentTierIndex === 6);

  const isSingleLegActive =
    state.currentTierIndex >= 0 &&
    state.lastStance !== 'TWO_FEET_OPEN' &&
    state.lastStance !== 'HOUSE_REST' &&
    state.phase !== 'FAR_TURNAROUND';
  const showChangeLeg =
    isOrdinaryPlayView &&
    (state.phase === 'HOP_OUT' || state.phase === 'HOP_BACK') &&
    (isSingleLegActive || changeLegArmed);

  const showKiiyambiChip = isMatchMode && isOrdinaryPlayView && isHopPhase && canAskKiiyambi;
  const nextKiiyambiHouseId = React.useMemo(() => {
    if (!showKiiyambiChip) return null;
    const requesterId = matchState.participants[matchState.activeParticipantIndex]?.participantId;
    const grantable = Object.entries(matchState.houses)
      .filter(([, h]) => {
        if (h.ownerId === requesterId || h.isProtectedLoserHouse) return false;
        const owner = matchState.participants.find((p) => p.participantId === h.ownerId);
        return Boolean(owner && !owner.withdrawn);
      })
      .map(([regId]) => state.topology.regions.find((r) => r.id === regId))
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
    if (grantable.length === 0) return null;
    const dir = state.phase === 'HOP_BACK' ? -1 : 1;
    const ahead = grantable
      .filter((r) => (dir > 0 ? r.tierIndex > state.currentTierIndex : r.tierIndex < state.currentTierIndex))
      .sort((a, b) => Math.abs(a.tierIndex - state.currentTierIndex) - Math.abs(b.tierIndex - state.currentTierIndex));
    return (ahead[0] ?? grantable[0]).id;
  }, [showKiiyambiChip, matchState.houses, matchState.participants, matchState.activeParticipantIndex, state.topology.regions, state.phase, state.currentTierIndex]);

  const showReadyOpen =
    isReadyView &&
    readyState.phase === 'READY_AWAITING_CALL' &&
    Boolean(readyState.pendingStep?.eligiblePeekCall === 'OPEN' || readyState.pendingStep?.isOpenTier);

  const showReadyMyHouse =
    isReadyView &&
    readyState.phase === 'READY_AWAITING_CALL' &&
    Boolean(readyState.pendingStep?.eligiblePeekCall === 'MY_HOUSE' || readyState.pendingStep?.isOwnHouse);

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const scale = dist > STICK_MAX_R ? STICK_MAX_R / dist : 1;
    const clampedX = dx * scale;
    const clampedY = dy * scale;

    setStickOffset({ x: clampedX, y: clampedY });
    const normX = clampedX / STICK_MAX_R;
    driver?.setTouchAxis(Math.abs(normX) < 0.08 ? 0 : Math.max(-1, Math.min(1, normX)));
  };

  // Resolve smart primary circular satellite button (Center-Upper, emerald glow)
  let primarySatLabel = 'Hop';
  let primarySatEnabled = false;
  let primarySatIcon: React.ReactNode = <HopLeapIcon className="w-6 h-6" />;
  let primarySatAction: () => void = () => {};

  if (!isBotTurnNow && !isMatchCompleteView) {
    if (isOrdinaryPlayView) {
      if (state.phase === 'TURN_OFF') {
        primarySatLabel = 'Next';
        primarySatEnabled = true;
        primarySatAction = () => driver?.advanceTurn();
      } else if (state.phase === 'READY_PENDING') {
        primarySatLabel = 'READY';
        primarySatEnabled = true;
        primarySatIcon = <EyeOff className="w-5 h-5" aria-hidden="true" />;
        primarySatAction = () =>
          isMatchMode ? driver?.matchTransitionToReady() : driver?.enterReadyFromCurrentOrdinary();
      } else if (canRetrieveEkyana) {
        primarySatLabel = 'Pick';
        primarySatEnabled = true;
        primarySatIcon = <ScoopStoneIcon className="w-6 h-6" />;
        primarySatAction = () => driver?.retrieveEkyana();
      } else if (state.phase === 'FAR_TURNAROUND') {
        primarySatLabel = 'Turn';
        primarySatEnabled = true;
        primarySatIcon = <RotateCw className="w-5 h-5" aria-hidden="true" />;
        primarySatAction = () => driver?.turnAround();
      } else if (isHopPhase && candidates.length > 0) {
        const onlyFarTurn = candidates.length === 1 && candidates[0].kind === 'FAR_TURN';
        primarySatLabel = onlyFarTurn ? 'Turn' : 'Hop';
        primarySatEnabled = true;
        if (onlyFarTurn) {
          primarySatIcon = <RotateCw className="w-5 h-5" aria-hidden="true" />;
        }
        primarySatAction = () => driver?.executePrimaryHopAction();
      }
    } else if (isReadyView) {
      if (readyState.phase === 'READY_AWAITING_CALL') {
        primarySatLabel = 'READY?';
        primarySatEnabled = true;
        primarySatIcon = <EyeOff className="w-5 h-5" aria-hidden="true" />;
        primarySatAction = () => driver?.readyCallQuery();
      } else if (readyState.phase === 'READY_EYES_CLOSED_STEP') {
        primarySatLabel = 'Step';
        primarySatEnabled = true;
        primarySatIcon = <Footprints className="w-5 h-5" aria-hidden="true" />;
        primarySatAction = () => driver?.takeReadyStep();
      } else if (readyState.phase === 'READY_EXIT_JUMP') {
        primarySatLabel = 'Jump';
        primarySatEnabled = true;
        primarySatAction = () => driver?.readyOriginalExitJump();
      } else if (readyState.phase === 'READY_PEEK_OBSERVE') {
        primarySatLabel = 'Close';
        primarySatEnabled = true;
        primarySatIcon = <Eye className="w-5 h-5" aria-hidden="true" />;
        primarySatAction = () => driver?.readyCloseEyes();
      } else if (readyState.phase === 'READY_DISPUTE_VERIFY') {
        primarySatLabel = 'OK';
        primarySatEnabled = true;
        primarySatIcon = <AlertTriangle className="w-5 h-5" aria-hidden="true" />;
        primarySatAction = () => driver?.readyResolveDispute();
      } else if (readyState.phase === 'READY_ALTERNATIVE_EXIT') {
        primarySatLabel = 'Exit';
        primarySatEnabled = true;
        primarySatIcon = <Hand className="w-5 h-5" aria-hidden="true" />;
        primarySatAction = () => driver?.readyAlternativeExit();
      } else if (readyState.phase === 'HOUSE_BUILDING_PENDING') {
        primarySatLabel = 'Build';
        primarySatEnabled = true;
        primarySatIcon = <Home className="w-5 h-5" aria-hidden="true" />;
        primarySatAction = () =>
          isMatchMode
            ? driver?.matchTransitionToHouseBuilding()
            : driver?.loadMatchScenario('match_house_building_ready');
      } else if (readyState.phase === 'READY_TURN_ENDED') {
        primarySatLabel = isMatchMode ? 'Next' : 'Retry';
        primarySatEnabled = true;
        primarySatAction = () =>
          isMatchMode
            ? driver?.matchRotateTurn()
            : driver?.loadReadyScenario(readyState.scenarioId);
      }
    }
  }

  const clampedPower = Math.max(
    0,
    Math.min(
      1,
      isHouseBuildView && matchState.houseBuilding
        ? matchState.houseBuilding.throwPower
        : tossChargePower
    )
  );
  const dashOffset = TOSS_RING_C * (1 - clampedPower);

  const stickCaption = isAimPhase
    ? isHouseBuildView
      ? 'Back Aim'
      : 'Steer'
    : isReadyWalk
      ? 'Turn'
      : isHopPhase
        ? 'Balance'
        : 'Stick';

  const tossCaption = isChargingToss
    ? 'Release'
    : isHouseBuildView
      ? 'Back'
      : isTapThrow
        ? 'Launch'
        : 'Toss';

  const showPowerBar = tossEnabled && !isTapThrow;
  const touchVisibleClass =
    touchControlsMode === 'off' ? 'hidden' : touchControlsMode === 'auto' ? 'lg:hidden' : '';

  const contextualChips =
    !isBotTurnNow && !isMatchCompleteView ? (
      <div className="flex flex-wrap items-center justify-end gap-1.5 pointer-events-none">
        {isOrdinaryPlayView && state.phase === 'TOSS_AIM' && targetRegionLabel && (
          <button
            type="button"
            onClick={() => driver?.aimAtCurrentTarget()}
            className="pointer-events-auto min-h-[30px] px-2.5 rounded-full bg-black/68 border border-amber-400/50 text-[11px] font-semibold text-amber-200 hover:bg-black/82 hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors shadow-lg"
          >
            <Target className="w-3 h-3" aria-hidden="true" />
            <span>Center {targetRegionLabel}</span>
          </button>
        )}

        {showChangeLeg && (
          <button
            type="button"
            onClick={() => driver?.callChangeLeg()}
            className={`pointer-events-auto min-h-[30px] px-2.5 rounded-full border text-[11px] font-bold cursor-pointer transition-colors shadow-lg ${
              changeLegArmed
                ? 'bg-sky-400 border-sky-200 text-[#071520]'
                : 'bg-black/68 border-sky-400/55 text-sky-200 hover:bg-sky-500/30'
            }`}
          >
            CHANGE LEG!
          </button>
        )}

        {showOpenOrdinary && (
          <button
            type="button"
            onClick={() => {
              driver?.callOpen();
              const openCand = candidates.find((c) => c.stance === 'TWO_FEET_OPEN');
              if (openCand) {
                driver?.executeCandidate(openCand.id);
              }
            }}
            className={`pointer-events-auto min-h-[30px] px-2.5 rounded-full border text-[11px] font-bold cursor-pointer transition-colors shadow-lg ${
              openCallAnnounced
                ? 'bg-amber-400 border-amber-200 text-[#18251F]'
                : 'bg-black/68 border-amber-400/55 text-amber-200 hover:bg-amber-500/30'
            }`}
          >
            OPEN!
          </button>
        )}

        {showKiiyambiChip && nextKiiyambiHouseId && (
          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/68 border border-amber-400/50 px-1.5 py-0.5 shadow-lg">
            <span className="text-[10px] font-bold text-amber-200 px-1">
              Kiiyambi {nextKiiyambiHouseId}
            </span>
            {(['left', 'right'] as const).map((side) => {
              const alreadyGranted = state.activeKiiyambiZones.some(
                (z) => z.attachedRegionId === nextKiiyambiHouseId && z.side === side
              );
              const pending = matchState.kiiyambiRequests.some(
                (r) =>
                  r.status === 'PENDING' &&
                  r.obstructingRegionId === nextKiiyambiHouseId &&
                  r.side === side
              );
              return (
                <button
                  key={side}
                  type="button"
                  disabled={alreadyGranted || pending}
                  onClick={() => driver?.matchRequestKiiyambi(nextKiiyambiHouseId, side)}
                  className={`min-h-[24px] px-2 rounded-full text-[10px] font-bold transition-colors ${
                    alreadyGranted
                      ? 'bg-emerald-400/30 text-emerald-200 cursor-default'
                      : pending
                        ? 'bg-amber-400/25 text-amber-200 cursor-default'
                        : 'bg-amber-400/85 hover:bg-amber-300 text-[#18251F] cursor-pointer'
                  }`}
                >
                  {side === 'left' ? 'L' : 'R'}
                </button>
              );
            })}
          </div>
        )}

        {isOrdinaryPlayView &&
          isHopPhase &&
          candidates.length > 1 &&
          candidates.slice(1, 3).map((cand) => (
            <button
              key={cand.id}
              type="button"
              onClick={() => driver?.executeCandidate(cand.id)}
              className="pointer-events-auto min-h-[30px] px-2.5 rounded-full bg-black/68 border border-emerald-400/50 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer transition-colors shadow-lg"
            >
              {cand.label}
            </button>
          ))}

        {showReadyOpen && (
          <button
            type="button"
            onClick={() => driver?.readyCallOpen()}
            className="pointer-events-auto min-h-[30px] px-3 rounded-full bg-black/72 border border-amber-400/60 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 cursor-pointer shadow-lg"
          >
            OPEN!
          </button>
        )}

        {showReadyMyHouse && (
          <button
            type="button"
            onClick={() => driver?.readyCallMyHouse()}
            className="pointer-events-auto min-h-[30px] px-3 rounded-full bg-black/72 border border-sky-400/60 text-[11px] font-bold text-sky-200 hover:bg-sky-500/30 cursor-pointer shadow-lg"
          >
            MY HOUSE!
          </button>
        )}

        {isReadyWalk && (
          <div className="pointer-events-auto flex items-center gap-1 p-0.5 rounded-full bg-black/68 border border-white/22 shadow-lg">
            {(
              [
                { label: 'Half', dist: 0.07 },
                { label: 'Short', dist: 0.13 },
                { label: 'Med', dist: 0.19 },
                { label: 'Long', dist: 0.27 },
              ] as const
            ).map((s) => {
              const active = Math.abs(readyState.stepDistanceNorm - s.dist) < 0.03;
              return (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => driver?.setReadyControls({ stepDistanceNorm: s.dist })}
                  className={`min-h-[26px] px-2.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                    active ? 'bg-sky-400 text-[#071520]' : 'text-[#F5ECDD]/85 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        )}

        {isHouseBuildView && matchState.houseBuilding && (
          <div className="pointer-events-auto flex items-center gap-1 p-0.5 rounded-full bg-black/68 border border-white/22 shadow-lg">
            {(
              [
                { label: 'Near', power: 0.26 },
                { label: 'Mid', power: 0.52 },
                { label: 'Far', power: 0.8 },
              ] as const
            ).map((opt) => {
              const active = Math.abs(matchState.houseBuilding!.throwPower - opt.power) < 0.14;
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => driver?.setBackwardAim({ throwPower: opt.power })}
                  className={`min-h-[26px] px-2.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                    active
                      ? 'bg-purple-400 text-[#140A1E]'
                      : 'text-[#F5ECDD]/85 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    ) : null;

  return (
    <div
      aria-label="Traditional Sonko Game Controls"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col gap-2 px-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] [@media(max-height:520px)]:pb-2 select-none"
    >
      {/* Contextual Call / Posture Chips — Bottom-Right Perimeter (never centered over court) */}
      <div className="flex justify-end">{contextualChips}</div>

      {/* Desktop Slim Bar — Matches Digital 5/10 Exact Layout */}
      <div className="hidden lg:flex items-end justify-between gap-4">
        {touchControlsMode === 'always' ? (
          <div className="w-36" aria-hidden="true" />
        ) : (
          <div
            role="group"
            aria-label="Quick match camera angle"
            className={`pointer-events-auto flex items-center gap-1 p-1 ${UI_SURFACE.hudGlass} border border-white/18 rounded-xl shadow-lg`}
          >
            <Camera className="w-3.5 h-3.5 text-amber-300 ml-1.5 mr-0.5" aria-hidden="true" />
            {CAMERA_OPTIONS.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSelectCamera(cam.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  cameraPreset === cam.id
                    ? 'bg-[#F59E0B] text-[#140B06] font-semibold'
                    : 'text-[#E5D3BE]/90 hover:text-white hover:bg-white/12'
                }`}
              >
                {cam.label}
              </button>
            ))}
            <span className="text-[10px] text-[#E5D3BE]/60 px-1.5 font-mono-num">C</span>
          </div>
        )}

        {showPowerBar ? (
          <div
            className={`${UI_SURFACE.hudGlass} border border-white/18 rounded-2xl px-4 py-2 flex items-center gap-3 w-64 shadow-lg`}
          >
            <span className="text-[11px] font-semibold text-amber-200 whitespace-nowrap">
              {isHouseBuildView ? 'BACK POWER' : 'TOSS POWER'}
            </span>
            <div className="flex-1 h-2.5 bg-black/60 rounded-full overflow-hidden border border-white/20">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(clampedPower * 100)}%`,
                  backgroundColor: isChargingToss ? '#FBBF24' : '#D97706',
                }}
              />
            </div>
            <span className="font-mono-num text-xs text-[#FAF3E8] w-9 text-right">
              {Math.round(clampedPower * 100)}%
            </span>
          </div>
        ) : (
          <div className="w-36" aria-hidden="true" />
        )}

        {/* Desktop Compact Primary Action Buttons (when touch overlay is hidden) */}
        {touchControlsMode !== 'always' && !isBotTurnNow && !isMatchCompleteView ? (
          <div className="pointer-events-auto flex items-center gap-2">
            {primarySatEnabled && (
              <button
                type="button"
                onClick={primarySatAction}
                className={`min-h-[38px] px-4 rounded-xl border border-emerald-300/65 bg-emerald-900/72 hover:bg-emerald-800/80 text-xs font-bold text-emerald-100 inline-flex items-center gap-1.5 cursor-pointer shadow-lg transition-colors`}
              >
                {primarySatIcon}
                <span>{primarySatLabel}</span>
              </button>
            )}
            {tossEnabled && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (isTapThrow) {
                    driver?.launchReadyPrepThrow();
                    return;
                  }
                  driver?.startTossCharge();
                }}
                onPointerUp={() => {
                  if (!isTapThrow) driver?.releaseTossCharge();
                }}
                onPointerLeave={() => {
                  if (!isTapThrow && isChargingToss) driver?.cancelTossCharge();
                }}
                className={`min-h-[38px] px-4 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-lg transition-colors ${
                  isChargingToss
                    ? 'bg-amber-400 border-amber-200 text-[#140B06]'
                    : 'bg-black/68 hover:bg-amber-500/35 border-amber-300/70 text-amber-100'
                }`}
              >
                <TossArcIcon className="w-4 h-4" />
                <span>{isTapThrow ? 'Throw Beyond' : isChargingToss ? 'Release' : isHouseBuildView ? 'Hold Back Toss' : 'Hold Toss'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="w-36" aria-hidden="true" />
        )}
      </div>

      {/* Touch / Mobile Football-2026 Translucent Virtual Controller — Matches VirtualGameController.tsx */}
      <div className={`${touchVisibleClass} flex items-end justify-between gap-3`}>
        {/* BOTTOM-LEFT: Translucent Virtual Stick OR Directional Arrow Cluster */}
        <div className="pointer-events-auto flex items-end">
          {controllerLayout === 'analog' ? (
            <div className="flex flex-col items-center gap-1">
              <div
                ref={padRef}
                role="slider"
                aria-label={stickCaption}
                aria-valuemin={-100}
                aria-valuemax={100}
                aria-valuenow={Math.round((stickOffset.x / STICK_MAX_R) * 100)}
                onPointerDown={(e) => {
                  if (!canUseDirectional) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (stickPointerIdRef.current !== null) return;
                  stickPointerIdRef.current = e.pointerId;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // Ignore
                  }
                  setStickEngaged(true);
                  updateStickFromClient(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (stickPointerIdRef.current !== e.pointerId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  updateStickFromClient(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  if (stickPointerIdRef.current !== e.pointerId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  try {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                  } catch {
                    // Ignore
                  }
                  resetStick();
                }}
                onPointerCancel={(e) => {
                  if (stickPointerIdRef.current !== e.pointerId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  resetStick();
                }}
                className={`relative w-24 h-24 sm:w-28 sm:h-28 [@media(max-height:520px)]:w-22 [@media(max-height:520px)]:h-22 rounded-full touch-none select-none flex items-center justify-center border shadow-lg transition-colors ${
                  !canUseDirectional
                    ? 'bg-black/38 border-white/15 opacity-45 cursor-default'
                    : stickEngaged
                      ? 'bg-black/72 border-amber-300/65 shadow-[0_0_24px_rgba(245,158,11,0.25)] cursor-grabbing'
                      : 'bg-black/58 border-white/25 cursor-grab'
                }`}
              >
                <div aria-hidden="true" className="absolute inset-3 rounded-full border border-white/15 pointer-events-none" />
                <span aria-hidden="true" className="absolute left-2 text-[10px] font-bold text-white/45 pointer-events-none">‹</span>
                <span aria-hidden="true" className="absolute right-2 text-[10px] font-bold text-white/45 pointer-events-none">›</span>
                <div aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-white/35 pointer-events-none" />
                <div
                  aria-hidden="true"
                  style={{
                    transform: `translate3d(${stickOffset.x.toFixed(1)}px, ${stickOffset.y.toFixed(1)}px, 0)`,
                  }}
                  className={`absolute w-11 h-11 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-full border transition-colors pointer-events-none flex items-center justify-center ${
                    stickEngaged
                      ? 'bg-amber-400/75 border-amber-200/90 shadow-lg'
                      : 'bg-white/30 border-white/45'
                  }`}
                >
                  <span className={`w-2.5 h-2.5 rounded-full ${stickEngaged ? 'bg-white' : 'bg-white/85'}`} />
                </div>
              </div>
              <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {stickCaption}
              </span>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              {primarySatEnabled && (isHopPhase || isReadyWalk) && (
                <button
                  type="button"
                  aria-label={`${primarySatLabel} forward`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    primarySatAction();
                  }}
                  className="w-12 h-12 rounded-full bg-black/60 hover:bg-black/74 active:bg-amber-400/50 border border-white/25 text-white/95 flex items-center justify-center transition-transform active:scale-92 touch-none cursor-pointer shadow-lg"
                >
                  <ArrowGlyph dir="up" className="w-5 h-5" />
                </button>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canUseDirectional}
                  aria-label={`${stickCaption} left`}
                  onPointerDown={(e) => {
                    if (!canUseDirectional) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setPressedArrow('left');
                    driver?.setTouchAxis(-1);
                  }}
                  onPointerUp={() => {
                    setPressedArrow(null);
                    driver?.setTouchAxis(0);
                  }}
                  onPointerCancel={() => {
                    setPressedArrow(null);
                    driver?.setTouchAxis(0);
                  }}
                  onPointerLeave={() => {
                    if (pressedArrow === 'left') {
                      setPressedArrow(null);
                      driver?.setTouchAxis(0);
                    }
                  }}
                  className={`w-13 h-13 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full border shadow-lg flex items-center justify-center transition-all active:scale-92 touch-none ${
                    !canUseDirectional
                      ? 'bg-black/38 border-white/15 text-white/30 opacity-45 cursor-default'
                      : pressedArrow === 'left'
                        ? 'bg-amber-400/65 border-amber-200/85 text-white cursor-pointer'
                        : 'bg-black/60 hover:bg-black/74 border-white/25 text-white/95 cursor-pointer'
                  }`}
                >
                  <ArrowGlyph dir="left" className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  disabled={!canUseDirectional}
                  aria-label={`${stickCaption} right`}
                  onPointerDown={(e) => {
                    if (!canUseDirectional) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setPressedArrow('right');
                    driver?.setTouchAxis(1);
                  }}
                  onPointerUp={() => {
                    setPressedArrow(null);
                    driver?.setTouchAxis(0);
                  }}
                  onPointerCancel={() => {
                    setPressedArrow(null);
                    driver?.setTouchAxis(0);
                  }}
                  onPointerLeave={() => {
                    if (pressedArrow === 'right') {
                      setPressedArrow(null);
                      driver?.setTouchAxis(0);
                    }
                  }}
                  className={`w-13 h-13 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full border shadow-lg flex items-center justify-center transition-all active:scale-92 touch-none ${
                    !canUseDirectional
                      ? 'bg-black/38 border-white/15 text-white/30 opacity-45 cursor-default'
                      : pressedArrow === 'right'
                        ? 'bg-amber-400/65 border-amber-200/85 text-white cursor-pointer'
                        : 'bg-black/60 hover:bg-black/74 border-white/25 text-white/95 cursor-pointer'
                  }`}
                >
                  <ArrowGlyph dir="right" className="w-5 h-5" />
                </button>
              </div>
              <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                {stickCaption}
              </span>
            </div>
          )}
        </div>

        {/* BOTTOM-RIGHT: Translucent Circular Action Cluster (AIM · HOP/STEP · TOSS) */}
        <div className="pointer-events-auto relative flex items-end gap-2.5 sm:gap-3">
          {/* Left Satellite: AIM Camera Focus (Eye View <-> Dynamic, identical to Digital 5/10) */}
          <div className="flex flex-col items-center gap-0.5 mb-2">
            <button
              type="button"
              aria-pressed={cameraPreset === 'eye_view'}
              aria-label={cameraPreset === 'eye_view' ? 'Switch back to dynamic camera' : 'Switch to first-person eye view'}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onToggleAimCamera();
              }}
              className={`w-13 h-13 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full border shadow-lg flex items-center justify-center transition-all active:scale-92 touch-none cursor-pointer ${
                cameraPreset === 'eye_view'
                  ? 'bg-amber-400/60 border-amber-200/85 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.35)]'
                  : 'bg-black/60 hover:bg-black/74 border-white/25 text-white/95'
              }`}
            >
              <AimReticleIcon className="w-5 h-5" />
            </button>
            <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
              Aim
            </span>
          </div>

          {/* Center-Upper Satellite: HOP / TURN / PICK / READY? / STEP */}
          <div className="flex flex-col items-center gap-0.5 mb-8 [@media(max-height:520px)]:mb-5">
            <button
              type="button"
              disabled={!primarySatEnabled}
              aria-label={primarySatLabel}
              onPointerDown={(e) => {
                if (!primarySatEnabled) return;
                e.preventDefault();
                e.stopPropagation();
                primarySatAction();
              }}
              className={`w-15 h-15 [@media(max-height:520px)]:w-13 [@media(max-height:520px)]:h-13 rounded-full border shadow-lg flex items-center justify-center transition-all touch-none ${
                primarySatEnabled
                  ? 'bg-black/64 hover:bg-black/78 active:scale-92 active:bg-emerald-400/50 border-emerald-300/75 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.28)] cursor-pointer'
                  : 'bg-black/38 border-white/15 text-white/35 opacity-45 cursor-default'
              }`}
            >
              {primarySatIcon}
            </button>
            <span
              className={`text-[9px] font-semibold uppercase tracking-[0.14em] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] ${
                primarySatEnabled ? 'text-emerald-200' : 'text-white/45'
              }`}
            >
              {primarySatLabel}
            </span>
          </div>

          {/* Primary Right Anchor: TOSS (Hold to Charge + Radial SVG Power Ring) */}
          <div className="flex flex-col items-center gap-0.5">
            <button
              type="button"
              disabled={!tossEnabled}
              aria-label={tossCaption}
              onPointerDown={(e) => {
                if (!tossEnabled) return;
                e.preventDefault();
                e.stopPropagation();
                if (isTapThrow) {
                  driver?.launchReadyPrepThrow();
                  return;
                }
                if (chargePointerIdRef.current !== null) return;
                chargePointerIdRef.current = e.pointerId;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                driver?.startTossCharge();
              }}
              onPointerUp={(e) => {
                if (chargePointerIdRef.current !== e.pointerId) return;
                e.preventDefault();
                e.stopPropagation();
                chargePointerIdRef.current = null;
                try {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                } catch {
                  // Ignore
                }
                driver?.releaseTossCharge();
              }}
              onPointerCancel={(e) => {
                if (chargePointerIdRef.current !== e.pointerId) return;
                e.preventDefault();
                e.stopPropagation();
                chargePointerIdRef.current = null;
                driver?.cancelTossCharge();
              }}
              className={`relative w-20 h-20 sm:w-22 sm:h-22 [@media(max-height:520px)]:w-17 [@media(max-height:520px)]:h-17 rounded-full border shadow-lg flex flex-col items-center justify-center transition-all touch-none ${
                tossEnabled
                  ? isChargingToss
                    ? 'bg-amber-400/60 border-amber-200/95 text-amber-100 scale-95 shadow-[0_0_26px_rgba(245,158,11,0.45)] cursor-pointer'
                    : 'bg-black/64 hover:bg-black/78 active:scale-95 border-amber-300/75 text-white/95 cursor-pointer'
                  : 'bg-black/38 border-white/15 text-white/35 opacity-45 cursor-default'
              }`}
            >
              {tossEnabled && (
                <svg
                  viewBox="0 0 80 80"
                  className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                  aria-hidden="true"
                >
                  <circle
                    cx="40"
                    cy="40"
                    r={TOSS_RING_R}
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="40"
                    cy="40"
                    r={TOSS_RING_R}
                    fill="none"
                    stroke={isChargingToss ? '#FCD34D' : 'rgba(245,158,11,0.85)'}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={TOSS_RING_C}
                    strokeDashoffset={dashOffset}
                  />
                </svg>
              )}
              <TossArcIcon className="w-6 h-6" />
              {tossEnabled && isChargingToss && (
                <span className="font-mono-num text-[10px] font-bold text-amber-100 leading-none mt-0.5">
                  {Math.round(clampedPower * 100)}%
                </span>
              )}
            </button>
            <span
              className={`text-[9px] font-semibold uppercase tracking-[0.14em] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] ${
                tossEnabled ? 'text-amber-200' : 'text-white/45'
              }`}
            >
              {tossCaption}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

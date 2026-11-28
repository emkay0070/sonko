import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TouchControllerLayout, TouchControlsMode } from '../../game/settings';
import { TurnPhase } from '../../game/types';

interface VirtualGameControllerProps {
  touchControlsMode: TouchControlsMode;
  controllerLayout: TouchControllerLayout;
  phase: TurnPhase;
  aimPower: number;
  isCharging: boolean;
  hopNextStepLabel: 'Hop' | 'Land 2-Feet' | 'Leap' | 'Scoop' | null;
  aimFocused: boolean;
  onAxisChange: (x: number) => void;
  onStartAimCharge: () => void;
  onReleaseAimCharge: () => void;
  onCancelAimCharge: () => void;
  onTriggerAction: () => void;
  onToggleAimCamera: () => void;
  onUserActivity?: () => void;
}

const TOSS_RING_R = 35;
const TOSS_RING_C = 2 * Math.PI * TOSS_RING_R;
const STICK_MAX_R = 34;

/** Custom gaming action icon pack (Football-2026 style crisp SVG strokes) */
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
      <path
        d="M4.5 17.5C6.5 10.5 11.5 6.5 17 6.5"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M13.5 4.2L17.6 6.5L15.3 10.6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15 19.5H20.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeOpacity="0.65"
      />
    </svg>
  );
}

function ScoopStoneIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <ellipse cx="12" cy="8.5" rx="4.2" ry="3" stroke="currentColor" strokeWidth="1.9" />
      <path
        d="M6.5 14.5C8 17.8 10.5 19 12 19C13.5 19 16 17.8 17.5 14.5"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
      <path d="M12 12V16.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function TossArcIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M4 18C6.8 9.5 13.5 6 19.5 7"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeDasharray="2.5 2.5"
      />
      <circle cx="18.5" cy="7.5" r="3" fill="currentColor" />
      <path d="M4 19.5H9.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.55" />
    </svg>
  );
}

function ArrowGlyph({ dir, className }: { dir: 'left' | 'right' | 'up'; className?: string }) {
  const rotation =
    dir === 'left' ? 'rotate-180' : dir === 'up' ? '-rotate-90' : '';
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`${className ?? ''} ${rotation}`} aria-hidden="true">
      <path
        d="M5 12H18M18 12L12.5 6.5M18 12L12.5 17.5"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function VirtualGameController({
  touchControlsMode,
  controllerLayout,
  phase,
  aimPower,
  isCharging,
  hopNextStepLabel,
  aimFocused,
  onAxisChange,
  onStartAimCharge,
  onReleaseAimCharge,
  onCancelAimCharge,
  onTriggerAction,
  onToggleAimCamera,
  onUserActivity,
}: VirtualGameControllerProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const chargePointerIdRef = useRef<number | null>(null);
  const onAxisChangeRef = useRef(onAxisChange);
  onAxisChangeRef.current = onAxisChange;

  const [stickOffset, setStickOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickEngaged, setStickEngaged] = useState(false);
  const [pressedArrow, setPressedArrow] = useState<'left' | 'right' | null>(null);

  const isAimPhase = phase === 'TOSS_AIM' || phase === 'CLAIM_AIM';
  const isHopOrScoop =
    phase === 'HOP_OUT' ||
    phase === 'HOP_BACK' ||
    phase === 'HOP_EXIT' ||
    phase === 'PICKUP_STONE';

  const resetStick = useCallback(() => {
    stickPointerIdRef.current = null;
    setStickEngaged(false);
    setStickOffset({ x: 0, y: 0 });
    onAxisChangeRef.current(0);
  }, []);

  useEffect(() => {
    return () => {
      onAxisChangeRef.current(0);
    };
  }, []);

  useEffect(() => {
    if (!isAimPhase && !isHopOrScoop) {
      resetStick();
      setPressedArrow(null);
    }
  }, [isAimPhase, isHopOrScoop, resetStick]);

  if (touchControlsMode === 'off') {
    return null;
  }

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
    const outX = Math.abs(normX) < 0.08 ? 0 : Math.max(-1, Math.min(1, normX));
    onAxisChangeRef.current(outX);
    onUserActivity?.();
  };

  // Hidden on desktop (lg+) when 'auto', always shown when 'always'
  const visibilityClass = touchControlsMode === 'auto' ? 'lg:hidden' : '';

  const clampedPower = Math.max(0, Math.min(1, aimPower));
  const dashOffset = TOSS_RING_C * (1 - clampedPower);
  const isScoop = phase === 'PICKUP_STONE';
  const hopLabel = hopNextStepLabel ?? (isScoop ? 'Scoop' : phase === 'HOP_EXIT' ? 'Leap' : 'Hop');

  return (
    <div
      aria-label="Virtual Game Controller"
      className={`${visibilityClass} pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between px-3 sm:px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] [@media(max-height:520px)]:pb-2 select-none`}
    >
      {/* BOTTOM-LEFT DIRECTIONAL CONTROL (Analog Stick OR Arrow Icon Buttons) */}
      <div className="pointer-events-auto flex items-end">
        {controllerLayout === 'analog' ? (
          <div className="flex flex-col items-center gap-1">
            <div
              ref={padRef}
              role="slider"
              aria-label={isAimPhase ? 'Analog Aim Stick' : 'Analog Balance Stick'}
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round((stickOffset.x / STICK_MAX_R) * 100)}
              onPointerDown={(e) => {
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
              className={`relative w-26 h-26 sm:w-28 sm:h-28 [@media(max-height:520px)]:w-22 [@media(max-height:520px)]:h-22 rounded-full touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center backdrop-blur-[6px] border transition-colors ${
                stickEngaged
                  ? 'bg-black/28 border-amber-300/45 shadow-[0_0_24px_rgba(245,158,11,0.16)]'
                  : 'bg-black/14 border-white/16'
              }`}
            >
              {/* Faint inner orbit & directional ticks */}
              <div
                aria-hidden="true"
                className="absolute inset-3 rounded-full border border-white/10 pointer-events-none"
              />
              <span
                aria-hidden="true"
                className="absolute left-2 text-[10px] font-bold text-white/30 pointer-events-none"
              >
                ‹
              </span>
              <span
                aria-hidden="true"
                className="absolute right-2 text-[10px] font-bold text-white/30 pointer-events-none"
              >
                ›
              </span>
              <div
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full bg-white/25 pointer-events-none"
              />

              {/* Floating Translucent Puck */}
              <div
                aria-hidden="true"
                style={{
                  transform: `translate3d(${stickOffset.x.toFixed(1)}px, ${stickOffset.y.toFixed(1)}px, 0)`,
                }}
                className={`absolute w-11 h-11 [@media(max-height:520px)]:w-9 [@media(max-height:520px)]:h-9 rounded-full backdrop-blur-md border transition-colors pointer-events-none flex items-center justify-center ${
                  stickEngaged
                    ? 'bg-amber-400/55 border-amber-200/80 shadow-lg'
                    : 'bg-white/18 border-white/32'
                }`}
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    stickEngaged ? 'bg-white' : 'bg-white/75'
                  }`}
                />
              </div>
            </div>

            <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/55 drop-shadow">
              {isAimPhase ? 'Steer' : isHopOrScoop ? 'Balance' : 'Stick'}
            </span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-1.5">
            {isHopOrScoop && (
              <button
                type="button"
                aria-label={`${hopLabel} forward`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onUserActivity?.();
                  onTriggerAction();
                }}
                className="w-12 h-12 rounded-full bg-black/18 hover:bg-black/30 active:bg-amber-400/35 backdrop-blur-[6px] border border-white/18 text-white/85 flex items-center justify-center transition-transform active:scale-92 touch-none cursor-pointer"
              >
                <ArrowGlyph dir="up" className="w-5 h-5" />
              </button>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={isAimPhase ? 'Steer aim left' : 'Lean balance left'}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setPressedArrow('left');
                  onUserActivity?.();
                  onAxisChangeRef.current(-1);
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setPressedArrow(null);
                  onAxisChangeRef.current(0);
                }}
                onPointerCancel={() => {
                  setPressedArrow(null);
                  onAxisChangeRef.current(0);
                }}
                onPointerLeave={() => {
                  if (pressedArrow === 'left') {
                    setPressedArrow(null);
                    onAxisChangeRef.current(0);
                  }
                }}
                className={`w-13 h-13 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full backdrop-blur-[6px] border flex items-center justify-center transition-all active:scale-92 touch-none cursor-pointer ${
                  pressedArrow === 'left'
                    ? 'bg-amber-400/38 border-amber-200/70 text-white'
                    : 'bg-black/18 hover:bg-black/30 border-white/18 text-white/85'
                }`}
              >
                <ArrowGlyph dir="left" className="w-5 h-5" />
              </button>

              <button
                type="button"
                aria-label={isAimPhase ? 'Steer aim right' : 'Lean balance right'}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setPressedArrow('right');
                  onUserActivity?.();
                  onAxisChangeRef.current(1);
                }}
                onPointerUp={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setPressedArrow(null);
                  onAxisChangeRef.current(0);
                }}
                onPointerCancel={() => {
                  setPressedArrow(null);
                  onAxisChangeRef.current(0);
                }}
                onPointerLeave={() => {
                  if (pressedArrow === 'right') {
                    setPressedArrow(null);
                    onAxisChangeRef.current(0);
                  }
                }}
                className={`w-13 h-13 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full backdrop-blur-[6px] border flex items-center justify-center transition-all active:scale-92 touch-none cursor-pointer ${
                  pressedArrow === 'right'
                    ? 'bg-amber-400/38 border-amber-200/70 text-white'
                    : 'bg-black/18 hover:bg-black/30 border-white/18 text-white/85'
                }`}
              >
                <ArrowGlyph dir="right" className="w-5 h-5" />
              </button>
            </div>
            <span className="text-[9px] font-semibold uppercase tracking-[0.16em] text-white/55 drop-shadow">
              {isAimPhase ? 'Steer' : isHopOrScoop ? 'Balance' : 'Move'}
            </span>
          </div>
        )}
      </div>

      {/* BOTTOM-RIGHT FOOTBALL-2026 ACTION CLUSTER (AIM · HOP · TOSS) */}
      <div className="pointer-events-auto relative flex items-end gap-2.5 sm:gap-3">
        {/* Left/Upper Satellite: AIM Camera Focus */}
        <div className="flex flex-col items-center gap-0.5 mb-2">
          <button
            type="button"
            aria-pressed={aimFocused}
            aria-label={aimFocused ? 'Switch back to dynamic camera' : 'Switch to first-person eye view'}
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onUserActivity?.();
              onToggleAimCamera();
            }}
            className={`w-13 h-13 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full backdrop-blur-[6px] border flex items-center justify-center transition-all active:scale-92 touch-none cursor-pointer ${
              aimFocused
                ? 'bg-amber-400/32 border-amber-300/70 text-amber-100 shadow-[0_0_18px_rgba(245,158,11,0.28)]'
                : 'bg-black/16 hover:bg-black/28 border-white/18 text-white/85'
            }`}
          >
            <AimReticleIcon className="w-5 h-5" />
          </button>
          <span className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/60 drop-shadow">
            Aim
          </span>
        </div>

        {/* Center-Upper Satellite: HOP / SCOOP */}
        <div className="flex flex-col items-center gap-0.5 mb-8 [@media(max-height:520px)]:mb-5">
          <button
            type="button"
            disabled={!isHopOrScoop}
            aria-label={isScoop ? 'Scoop river stone' : `Perform ${hopLabel}`}
            onPointerDown={(e) => {
              if (!isHopOrScoop) return;
              e.preventDefault();
              e.stopPropagation();
              onUserActivity?.();
              onTriggerAction();
            }}
            className={`w-15 h-15 [@media(max-height:520px)]:w-13 [@media(max-height:520px)]:h-13 rounded-full backdrop-blur-[6px] border flex items-center justify-center transition-all touch-none ${
              isHopOrScoop
                ? 'bg-black/22 hover:bg-black/34 active:scale-92 active:bg-emerald-400/35 border-emerald-300/60 text-emerald-200 shadow-[0_0_20px_rgba(16,185,129,0.22)] cursor-pointer'
                : 'bg-black/10 border-white/10 text-white/35 opacity-45 cursor-default'
            }`}
          >
            {isScoop ? (
              <ScoopStoneIcon className="w-6 h-6" />
            ) : (
              <HopLeapIcon className="w-6 h-6" />
            )}
          </button>
          <span
            className={`text-[9px] font-semibold uppercase tracking-[0.14em] drop-shadow ${
              isHopOrScoop ? 'text-emerald-200/90' : 'text-white/40'
            }`}
          >
            {isScoop ? 'Scoop' : hopLabel === 'Land 2-Feet' ? 'Land' : hopLabel}
          </span>
        </div>

        {/* Primary Right Anchor: TOSS (Hold to Charge + Radial Power Gauge) */}
        <div className="flex flex-col items-center gap-0.5">
          <button
            type="button"
            disabled={!isAimPhase}
            aria-label={isCharging ? 'Release to toss river stone' : 'Hold to charge toss'}
            onPointerDown={(e) => {
              if (!isAimPhase) return;
              e.preventDefault();
              e.stopPropagation();
              if (chargePointerIdRef.current !== null) return;
              chargePointerIdRef.current = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              onUserActivity?.();
              onStartAimCharge();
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
              onUserActivity?.();
              onReleaseAimCharge();
            }}
            onPointerCancel={(e) => {
              if (chargePointerIdRef.current !== e.pointerId) return;
              e.preventDefault();
              e.stopPropagation();
              chargePointerIdRef.current = null;
              onCancelAimCharge();
            }}
            className={`relative w-20 h-20 sm:w-22 sm:h-22 [@media(max-height:520px)]:w-17 [@media(max-height:520px)]:h-17 rounded-full backdrop-blur-[6px] border flex flex-col items-center justify-center transition-all touch-none ${
              isAimPhase
                ? isCharging
                  ? 'bg-amber-400/35 border-amber-200/85 text-amber-100 scale-95 shadow-[0_0_26px_rgba(245,158,11,0.4)] cursor-pointer'
                  : 'bg-black/22 hover:bg-black/32 active:scale-95 border-amber-300/55 text-white/90 cursor-pointer'
                : 'bg-black/10 border-white/10 text-white/35 opacity-45 cursor-default'
            }`}
          >
            {isAimPhase && (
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
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="3.5"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={TOSS_RING_R}
                  fill="none"
                  stroke={isCharging ? '#FCD34D' : 'rgba(245,158,11,0.75)'}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={TOSS_RING_C}
                  strokeDashoffset={dashOffset}
                />
              </svg>
            )}
            <TossArcIcon className="w-6 h-6" />
            {isAimPhase && isCharging && (
              <span className="font-mono-num text-[10px] font-bold text-amber-100 leading-none mt-0.5">
                {Math.round(clampedPower * 100)}%
              </span>
            )}
          </button>
          <span
            className={`text-[9px] font-semibold uppercase tracking-[0.14em] drop-shadow ${
              isAimPhase ? 'text-amber-200/90' : 'text-white/40'
            }`}
          >
            {isAimPhase && isCharging ? 'Release' : phase === 'CLAIM_AIM' ? 'Blind' : 'Toss'}
          </span>
        </div>
      </div>
    </div>
  );
}

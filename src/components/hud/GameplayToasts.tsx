import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Lightbulb, MessageSquareQuote, X } from 'lucide-react';
import { DialogToastMode, InstructionToastMode } from '../../game/settings';
import { HudSnapshot } from '../../game/types';
import { sonkoVoice } from '../../game/voiceEngine';
import { UI_SURFACE } from '../ui';

interface GameplayToastsProps {
  hud: HudSnapshot;
  isLocalTurn: boolean;
  arrivalPlaying: boolean;
  instructionToastMode: InstructionToastMode;
  dialogToastMode: DialogToastMode;
  lastUserActivityAt: number;
}

interface ActiveDialogToast {
  id: string;
  speaker: string;
  text: string;
  emotion: string;
}

const IDLE_TRIGGER_MS = 30_000;

export function GameplayToasts({
  hud,
  isLocalTurn,
  arrivalPlaying,
  instructionToastMode,
  dialogToastMode,
  lastUserActivityAt,
}: GameplayToastsProps) {
  const [instructionToast, setInstructionToast] = useState<{
    key: number;
    text: string;
    tone: 'hint' | 'foul';
  } | null>(null);

  const [dialogToast, setDialogToast] = useState<ActiveDialogToast | null>(null);

  const idleShownTurnKeyRef = useRef<string>('');
  const lastPhaseKeyRef = useRef<string>('');
  const lastFoulRef = useRef<string | null>(null);
  const instructionHideTimerRef = useRef<number | null>(null);
  const dialogHideTimerRef = useRef<number | null>(null);

  const activePlayer = hud.players[hud.activePlayerIndex] ?? hud.players[0];
  const isWaitingForLocalAction =
    hud.screen === 'PLAYING' &&
    !arrivalPlaying &&
    isLocalTurn &&
    (hud.phase === 'TOSS_AIM' ||
      hud.phase === 'CLAIM_AIM' ||
      hud.phase === 'HOP_OUT' ||
      hud.phase === 'HOP_BACK' ||
      hud.phase === 'PICKUP_STONE' ||
      hud.phase === 'HOP_EXIT');

  // Clear instruction toast immediately if player begins charging or leaves active play
  useEffect(() => {
    if (hud.screen !== 'PLAYING' || hud.isCharging || arrivalPlaying) {
      setInstructionToast((prev) => (prev?.tone === 'hint' ? null : prev));
    }
  }, [hud.screen, hud.isCharging, arrivalPlaying]);

  // Brief foul toast whenever a new foul occurs
  useEffect(() => {
    if (hud.screen !== 'PLAYING') {
      lastFoulRef.current = null;
      return;
    }
    if (hud.foulReason && hud.foulReason !== lastFoulRef.current) {
      lastFoulRef.current = hud.foulReason;
      if (instructionHideTimerRef.current) {
        window.clearTimeout(instructionHideTimerRef.current);
      }
      setInstructionToast({
        key: Date.now(),
        text: hud.foulReason,
        tone: 'foul',
      });
      instructionHideTimerRef.current = window.setTimeout(() => {
        setInstructionToast((prev) => (prev?.tone === 'foul' ? null : prev));
      }, 2800);
    } else if (!hud.foulReason) {
      lastFoulRef.current = null;
    }
  }, [hud.foulReason, hud.screen]);

  // Animated instruction toast: 'idle_30s' (once after ~30s without tossing/acting), 'always', or 'off'
  useEffect(() => {
    if (!isWaitingForLocalAction || instructionToastMode === 'off') {
      return;
    }

    const turnKey = `${hud.turnCount}-${hud.activePlayerIndex}`;
    const phaseKey = `${turnKey}-${hud.phase}`;

    if (instructionToastMode === 'always') {
      if (phaseKey !== lastPhaseKeyRef.current) {
        lastPhaseKeyRef.current = phaseKey;
        if (instructionHideTimerRef.current) {
          window.clearTimeout(instructionHideTimerRef.current);
        }
        setInstructionToast({
          key: Date.now(),
          text: hud.statusBanner,
          tone: 'hint',
        });
        instructionHideTimerRef.current = window.setTimeout(() => {
          setInstructionToast((prev) => (prev?.tone === 'hint' ? null : prev));
        }, 4200);
      }
      return;
    }

    // 'idle_30s': Show ONCE if player waits ~30s on their turn without tossing/acting
    if (idleShownTurnKeyRef.current === turnKey) {
      return;
    }

    const elapsed = Date.now() - lastUserActivityAt;
    const remainingMs = Math.max(0, IDLE_TRIGGER_MS - elapsed);

    const idleTimer = window.setTimeout(() => {
      if (idleShownTurnKeyRef.current === turnKey) return;
      idleShownTurnKeyRef.current = turnKey;
      if (instructionHideTimerRef.current) {
        window.clearTimeout(instructionHideTimerRef.current);
      }
      const targetSq = activePlayer?.targetSquare ?? 1;
      const hintText =
        hud.phase === 'TOSS_AIM'
          ? `Hold Toss & release inside Square ${targetSq} (steer with Stick or A/D)`
          : hud.phase === 'CLAIM_AIM'
            ? 'Hold Toss & release blindly over the shoulder to claim a House'
            : hud.statusBanner;

      setInstructionToast({
        key: Date.now(),
        text: hintText,
        tone: 'hint',
      });
      instructionHideTimerRef.current = window.setTimeout(() => {
        setInstructionToast((prev) => (prev?.tone === 'hint' ? null : prev));
      }, 5500);
    }, remainingMs);

    return () => {
      window.clearTimeout(idleTimer);
    };
  }, [
    isWaitingForLocalAction,
    instructionToastMode,
    hud.turnCount,
    hud.activePlayerIndex,
    hud.phase,
    hud.statusBanner,
    activePlayer?.targetSquare,
    lastUserActivityAt,
  ]);

  // Subscribe to character voice lines for animated dialog text toast
  useEffect(() => {
    const syncSpeechToast = () => {
      if (dialogToastMode !== 'toast' || hud.screen !== 'PLAYING') {
        setDialogToast(null);
        return;
      }
      const latest = sonkoVoice.getLatestActiveSpeech();
      if (!latest) {
        setDialogToast(null);
        return;
      }
      const id = `${latest.character}-${Math.round(latest.startedAt)}`;
      setDialogToast((prev) =>
        prev?.id === id
          ? prev
          : {
              id,
              speaker: latest.speakerLabel,
              text: latest.text,
              emotion: latest.emotion,
            }
      );

      if (dialogHideTimerRef.current) {
        window.clearTimeout(dialogHideTimerRef.current);
      }
      const remaining = Math.max(800, latest.durationMs - (performance.now() - latest.startedAt));
      dialogHideTimerRef.current = window.setTimeout(() => {
        setDialogToast((prev) => (prev?.id === id ? null : prev));
      }, remaining);
    };

    syncSpeechToast();
    const unsub = sonkoVoice.subscribeSpeech(syncSpeechToast);
    return () => {
      unsub();
    };
  }, [dialogToastMode, hud.screen]);

  useEffect(() => {
    return () => {
      if (instructionHideTimerRef.current) window.clearTimeout(instructionHideTimerRef.current);
      if (dialogHideTimerRef.current) window.clearTimeout(dialogHideTimerRef.current);
    };
  }, []);

  if (hud.screen !== 'PLAYING' || arrivalPlaying) {
    return null;
  }

  const speakerDotClass =
    dialogToast?.emotion === 'annoyed'
      ? 'bg-red-400'
      : dialogToast?.emotion === 'cheer'
        ? 'bg-emerald-400'
        : 'bg-amber-400';

  const speakerTextClass =
    dialogToast?.emotion === 'annoyed'
      ? 'text-red-300'
      : dialogToast?.emotion === 'cheer'
        ? 'text-emerald-300'
        : 'text-amber-300';

  return (
    <>
      {/* Animated Character Dialog Toast (Top-Center, unobtrusive) */}
      {dialogToast && dialogToastMode === 'toast' && (
        <div
          key={dialogToast.id}
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 top-16 sm:top-18 [@media(max-height:520px)]:top-13 z-20 flex justify-center px-4"
        >
          <div
            className={`animate-sonko-toast max-w-md ${UI_SURFACE.hudGlass} border border-white/14 rounded-2xl px-3.5 py-2 shadow-xl flex items-center gap-2.5`}
          >
            <MessageSquareQuote className={`w-3.5 h-3.5 shrink-0 ${speakerTextClass}`} aria-hidden="true" />
            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${speakerDotClass}`} aria-hidden="true" />
            <p className="text-xs sm:text-[13px] text-[#FAF3E8] leading-snug">
              <span className={`font-bold mr-1.5 ${speakerTextClass}`}>{dialogToast.speaker}:</span>
              <span>{dialogToast.text}</span>
            </p>
          </div>
        </div>
      )}

      {/* Animated Gameplay Instruction / Foul Toast (Triggered after 30s idle once, or brief foul) */}
      {instructionToast && (
        <div
          key={instructionToast.key}
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed inset-x-0 bottom-28 sm:bottom-24 [@media(max-height:520px)]:bottom-20 z-20 flex justify-center px-4"
        >
          <div
            className={`animate-sonko-toast pointer-events-auto max-w-md ${UI_SURFACE.hudGlass} rounded-2xl px-4 py-2.5 shadow-2xl flex items-center gap-2.5 border ${
              instructionToast.tone === 'foul'
                ? 'border-red-400/50 text-red-200'
                : 'border-amber-400/40 text-[#FAF3E8]'
            }`}
          >
            {instructionToast.tone === 'foul' ? (
              <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" aria-hidden="true" />
            ) : (
              <Lightbulb className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            )}
            <span className="text-xs sm:text-sm font-medium leading-snug">
              {instructionToast.text}
            </span>
            <button
              type="button"
              onClick={() => setInstructionToast(null)}
              aria-label="Dismiss hint"
              className="ml-1 p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

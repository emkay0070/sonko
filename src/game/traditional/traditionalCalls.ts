import type { ChildStyle } from '../../scene3d/characters';
import type { CharacterEmotion } from '../../scene3d/glbAppearance';
import type { SpeechState } from '../types';
import { sonkoVoice } from '../voiceEngine';
import type { MatchStage } from './matchTypes';
import type { ReadyPhase } from './readyTypes';
import type { TraditionalTurnPhase } from './types';

export type TraditionalCallId =
  | 'READY_QUERY'
  | 'YES_CONFIRM'
  | 'OFF'
  | 'OPEN'
  | 'CHANGE_LEG'
  | 'MY_HOUSE'
  | 'BUNCH'
  | 'KIIYAMBI_REQUEST'
  | 'KIIYAMBI_GRANT'
  | 'KIIYAMBI_REFUSE'
  | 'HOUSE_BUILT'
  | 'WITHDRAW';

export interface TraditionalCallSpec {
  id: TraditionalCallId;
  /** Player-facing call label shown in the courtyard call banner */
  displayLabel: string;
  /** Placeholder English spoken text for TTS fallback — replaceable with recorded audio */
  spokenCue: string;
  /** Optional path where authentic recorded audio can be dropped in without changing game code */
  replaceableAudioSlot: string;
  /** Explicit cultural verification flag (false until authentic human recordings are supplied) */
  culturallyVerified: boolean;
  emotion: CharacterEmotion;
  speechState: Exclude<SpeechState, 'silent'>;
  tone: 'neutral' | 'positive' | 'foul' | 'request';
}

export const TRADITIONAL_CALL_CATALOG: Record<TraditionalCallId, TraditionalCallSpec> = {
  READY_QUERY: {
    id: 'READY_QUERY',
    displayLabel: 'READY?',
    spokenCue: 'Ready?',
    replaceableAudioSlot: '/audio/traditional/calls/ready_query.ogg',
    culturallyVerified: false,
    emotion: 'focused',
    speechState: 'aiming',
    tone: 'request',
  },
  YES_CONFIRM: {
    id: 'YES_CONFIRM',
    displayLabel: 'YES!',
    spokenCue: 'Yes!',
    replaceableAudioSlot: '/audio/traditional/calls/yes_confirm.ogg',
    culturallyVerified: false,
    emotion: 'cheer',
    speechState: 'cheering',
    tone: 'positive',
  },
  OFF: {
    id: 'OFF',
    displayLabel: 'OFF!',
    spokenCue: 'Off!',
    replaceableAudioSlot: '/audio/traditional/calls/off_foul.ogg',
    culturallyVerified: false,
    emotion: 'annoyed',
    speechState: 'annoyed',
    tone: 'foul',
  },
  OPEN: {
    id: 'OPEN',
    displayLabel: 'OPEN!',
    spokenCue: 'Open!',
    replaceableAudioSlot: '/audio/traditional/calls/open_call.ogg',
    culturallyVerified: false,
    emotion: 'cheer',
    speechState: 'cheering',
    tone: 'positive',
  },
  CHANGE_LEG: {
    id: 'CHANGE_LEG',
    displayLabel: 'CHANGE LEG!',
    spokenCue: 'Change leg!',
    replaceableAudioSlot: '/audio/traditional/calls/change_leg.ogg',
    culturallyVerified: false,
    emotion: 'focused',
    speechState: 'banter',
    tone: 'neutral',
  },
  MY_HOUSE: {
    id: 'MY_HOUSE',
    displayLabel: 'MY HOUSE!',
    spokenCue: 'My house!',
    replaceableAudioSlot: '/audio/traditional/calls/my_house.ogg',
    culturallyVerified: false,
    emotion: 'happy',
    speechState: 'cheering',
    tone: 'positive',
  },
  BUNCH: {
    id: 'BUNCH',
    displayLabel: 'BUNCH!',
    spokenCue: 'Bunch!',
    replaceableAudioSlot: '/audio/traditional/calls/bunch_call.ogg',
    culturallyVerified: false,
    emotion: 'annoyed',
    speechState: 'annoyed',
    tone: 'foul',
  },
  KIIYAMBI_REQUEST: {
    id: 'KIIYAMBI_REQUEST',
    displayLabel: 'Kiiyambi Request',
    spokenCue: 'May I ask for Kiiyambi?',
    replaceableAudioSlot: '/audio/traditional/calls/kiiyambi_request.ogg',
    culturallyVerified: false,
    emotion: 'focused',
    speechState: 'banter',
    tone: 'request',
  },
  KIIYAMBI_GRANT: {
    id: 'KIIYAMBI_GRANT',
    displayLabel: 'Kiiyambi Granted',
    spokenCue: 'Kiiyambi granted.',
    replaceableAudioSlot: '/audio/traditional/calls/kiiyambi_grant.ogg',
    culturallyVerified: false,
    emotion: 'happy',
    speechState: 'cheering',
    tone: 'positive',
  },
  KIIYAMBI_REFUSE: {
    id: 'KIIYAMBI_REFUSE',
    displayLabel: 'Kiiyambi Declined',
    spokenCue: 'Not this time.',
    replaceableAudioSlot: '/audio/traditional/calls/kiiyambi_refuse.ogg',
    culturallyVerified: false,
    emotion: 'neutral',
    speechState: 'banter',
    tone: 'neutral',
  },
  HOUSE_BUILT: {
    id: 'HOUSE_BUILT',
    displayLabel: 'House Built!',
    spokenCue: 'House built!',
    replaceableAudioSlot: '/audio/traditional/calls/house_built.ogg',
    culturallyVerified: false,
    emotion: 'cheer',
    speechState: 'celebrating',
    tone: 'positive',
  },
  WITHDRAW: {
    id: 'WITHDRAW',
    displayLabel: 'Player Withdrew',
    spokenCue: 'I am stepping out.',
    replaceableAudioSlot: '/audio/traditional/calls/withdraw.ogg',
    culturallyVerified: false,
    emotion: 'neutral',
    speechState: 'banter',
    tone: 'neutral',
  },
};

export interface TraditionalCallBanner {
  id: number;
  callId: TraditionalCallId;
  speakerLabel: string;
  speakerSlot: ChildStyle;
  text: string;
  tone: TraditionalCallSpec['tone'];
  remainingSec: number;
}

/**
 * Triggers a traditional call through the existing voice/lip-sync engine.
 * Uses replaceable placeholder English speech; authentic Luganda/regional recordings
 * should be wired to `replaceableAudioSlot` without inventing pronunciations.
 */
export function speakTraditionalCall(
  speaker: ChildStyle,
  callId: TraditionalCallId,
  customText?: string
): TraditionalCallSpec {
  const spec = TRADITIONAL_CALL_CATALOG[callId];
  sonkoVoice.triggerSpeechState(speaker, spec.speechState, {
    priority: 'high',
    customText: customText ?? spec.spokenCue,
  });
  return spec;
}

/**
 * Converts internal Ordinary state-machine phases into warm, player-facing labels.
 */
export function getOrdinaryStageLabel(phase: TraditionalTurnPhase): string {
  switch (phase) {
    case 'TOSS_AIM':
      return 'Aim & Throw Ekyana';
    case 'STONE_FLIGHT':
      return 'Ekyana in Flight';
    case 'HOP_OUT':
      return 'Hop Out';
    case 'FAR_TURNAROUND':
      return 'Turn Around';
    case 'HOP_BACK':
      return 'Return Home';
    case 'PICKUP_READY':
      return 'Pick Up Ekyana';
    case 'TURN_OFF':
      return 'Turn Ended';
    case 'READY_PENDING':
      return 'Ready for READY';
    default:
      return 'Ordinary Play';
  }
}

/**
 * Converts internal READY state-machine phases into player-facing labels.
 */
export function getReadyStageLabel(phase: ReadyPhase): string {
  switch (phase) {
    case 'READY_PREP_AIM':
      return 'Throw Beyond Far End';
    case 'READY_EYES_CLOSED_STEP':
      return 'Step with Eyes Closed';
    case 'READY_AWAITING_CALL':
      return 'Call Before Next Step';
    case 'READY_PEEK_OBSERVE':
      return 'Quick Look';
    case 'READY_DISPUTE_VERIFY':
      return 'Check the Call';
    case 'READY_EXIT_JUMP':
      return 'Blind Exit Jump';
    case 'READY_ALTERNATIVE_EXIT':
      return 'Exit & Collect Ekyana';
    case 'HOUSE_BUILDING_PENDING':
      return 'Ready to Build a House';
    case 'READY_TURN_ENDED':
      return 'Turn Ended';
    default:
      return 'READY';
  }
}

/**
 * Converts internal Match stages into natural player-facing titles.
 */
export function getMatchStageLabel(
  stage: MatchStage,
  ordinaryPhase: TraditionalTurnPhase,
  readyPhase: ReadyPhase | null
): string {
  if (stage === 'MATCH_COMPLETE') return 'Match Complete';
  if (stage === 'HOUSE_BUILDING') return 'Build a House';
  if (stage === 'READY') return readyPhase ? getReadyStageLabel(readyPhase) : 'READY';
  return getOrdinaryStageLabel(ordinaryPhase);
}

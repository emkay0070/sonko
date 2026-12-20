export type TraditionalTipId =
  | 'ordinary_throw'
  | 'ordinary_hop'
  | 'change_leg'
  | 'open_call'
  | 'ready_eyes_closed'
  | 'ready_my_house'
  | 'house_building'
  | 'kiiyambi'
  | 'off_dispute'
  | 'withdrawal';

export interface TraditionalOnboardingTip {
  id: TraditionalTipId;
  title: string;
  body: string;
}

export const TRADITIONAL_ONBOARDING_TIPS: Record<TraditionalTipId, TraditionalOnboardingTip> = {
  ordinary_throw: {
    id: 'ordinary_throw',
    title: 'Throw Ekyana',
    body: 'Toss your flat stone cleanly inside the next open class. Keep it off chalk lines and out of conquered houses.',
  },
  ordinary_hop: {
    id: 'ordinary_hop',
    title: 'Single-Leg Hopping',
    body: 'Stay on the same hopping foot out and back. Skip the class holding Ekyana, then pick it up on your way home.',
  },
  change_leg: {
    id: 'change_leg',
    title: 'CHANGE LEG!',
    body: 'Call CHANGE LEG! before switching your hopping foot mid-turn — switching silently counts as OFF!',
  },
  open_call: {
    id: 'open_call',
    title: 'OPEN! Split Landing',
    body: 'Use both feet across paired regions when both halves are free. You may call OPEN! for rhythm.',
  },
  ready_eyes_closed: {
    id: 'ready_eyes_closed',
    title: 'READY · Eyes Closed',
    body: 'Walk step-by-step from memory with eyes closed. Call READY? and wait for YES! before each step.',
  },
  ready_my_house: {
    id: 'ready_my_house',
    title: 'MY HOUSE! Rest & Look',
    body: 'Inside your own house you may rest on both feet, call MY HOUSE!, look around, then close your eyes again.',
  },
  house_building: {
    id: 'house_building',
    title: 'Backward House Throw',
    body: 'Stand outside the far end and toss Ekyana back over your shoulder. Any clean unclaimed class becomes your house!',
  },
  kiiyambi: {
    id: 'kiiyambi',
    title: 'Kiiyambi Assistance',
    body: 'If a rival house blocks your path, you may politely ask the owner for a temporary side step — they can accept or decline.',
  },
  off_dispute: {
    id: 'off_dispute',
    title: 'Checking an OFF! Call',
    body: 'You may open your eyes to verify any OFF! call. A false call lets you continue with no penalty.',
  },
  withdrawal: {
    id: 'withdrawal',
    title: 'Withdrawn Player Houses',
    body: 'If a player steps out permanently, their houses stay protected and forbidden for everyone else.',
  },
};

const STORAGE_KEY_DISMISSED = 'sonko.traditional.tipsDismissed';
const STORAGE_KEY_DISABLED = 'sonko.traditional.tipsDisabled';

export function readDismissedTips(): Set<TraditionalTipId> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_DISMISSED);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed as TraditionalTipId[]);
  } catch {
    return new Set();
  }
}

export function saveDismissedTip(id: TraditionalTipId): void {
  if (typeof window === 'undefined') return;
  try {
    const set = readDismissedTips();
    set.add(id);
    window.localStorage.setItem(STORAGE_KEY_DISMISSED, JSON.stringify([...set]));
  } catch {
    // Ignore storage quota errors
  }
}

export function readTipsDisabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY_DISABLED) !== '0';
  } catch {
    return true;
  }
}

export function saveTipsDisabled(disabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY_DISABLED, disabled ? '1' : '0');
  } catch {
    // Ignore storage quota errors
  }
}

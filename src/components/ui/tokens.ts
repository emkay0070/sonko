/**
 * Shared UI surface, border, typography, and control conventions.
 * Obsidian-glass atmospheric layering lets the 3D Ugandan courtyard breathe
 * through UI chrome while preserving warm marigold-amber and cream accents.
 */

export const UI_SURFACE = {
  /** Recessed wells, inputs, progress tracks, segmented control tracks */
  recessed: 'bg-black/45',
  /** Recessed subtle card / roadmap note */
  recessedSoft: 'bg-black/35',
  /** Standard card surface inside drawers/modals */
  card: 'bg-white/[0.045]',
  /** Elevated translucent card surface inside drawers */
  cardWarm: 'bg-white/[0.055]',
  /** Elevated / selected card surface with subtle warm ambient tint */
  selected:
    'bg-gradient-to-br from-amber-500/18 via-amber-500/8 to-white/[0.04] shadow-[0_0_24px_-8px_rgba(245,158,11,0.4)]',
  /** Top navigation bar & overlay header shell */
  bar: 'bg-[#0D0A09]/76 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]',
  /** Docked side drawer shell */
  drawer: 'bg-[#0E0B0A]/80 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]',
  /** Modal dialog shell */
  modal: 'bg-[#0F0C0B]/88 backdrop-blur-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]',
  /** Modal / drawer header & footer band */
  modalHeader: 'bg-black/30',
  /** Completed emerald card tint */
  completed: 'bg-emerald-950/35',
  /** Active gameplay floating glass capsule */
  hudGlass: 'bg-[#0C0A09]/72 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]',
} as const;

export const UI_BORDER = {
  subtle: 'border-white/10',
  default: 'border-white/14',
  modal: 'border-white/16',
  hover: 'hover:border-white/28',
  active: 'border-amber-400/85',
  activeSoft: 'border-amber-400/50',
  complete: 'border-emerald-400/45',
} as const;

export const UI_TEXT = {
  eyebrow: 'text-[11px] font-bold uppercase tracking-[0.12em] text-amber-300',
  eyebrowCompact: 'text-[10px] font-bold uppercase tracking-wider text-amber-300',
  heading: 'font-display font-bold text-[#FAF3E8]',
  monoNum: 'font-mono-num tabular-nums',
  muted: 'text-[#E5D3BE]/75',
  dim: 'text-[#E5D3BE]/60',
} as const;

export const UI_CONTROL = {
  primaryCta:
    'bg-gradient-to-b from-[#F59E0B] to-[#D97706] hover:from-[#FBBF24] hover:to-[#EA8A1A] active:translate-y-px border border-amber-300/70 text-[#140B06] font-display font-bold shadow-[0_8px_24px_-6px_rgba(245,158,11,0.45)] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300',
  amberAction:
    'bg-[#F59E0B] hover:bg-[#FBBF24] text-[#140B06] font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300',
  secondaryButton:
    'bg-white/[0.08] hover:bg-white/[0.14] border border-white/14 text-[#FAF3E8] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400',
  subtleButton:
    'bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[#E5D3BE] hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400',
  iconClose:
    'w-10 h-10 flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/14 text-[#FAF3E8] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400',
  focusRing: 'focus-visible:outline-2 focus-visible:outline-amber-400',
} as const;

export const UI_PROGRESS = {
  track: 'w-full rounded-full bg-black/50 border border-white/10 overflow-hidden',
  fillActive: 'h-full bg-[#F59E0B] transition-[width] duration-300',
  fillComplete: 'h-full bg-emerald-400 transition-[width] duration-300',
} as const;

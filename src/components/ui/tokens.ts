/**
 * SONKO Design System Tokens — Phase 01: Modern Cinematic Gaming & Authentic Ugandan Warmth
 * 
 * Palette:
 * - Forest ink: #18251F (Deep warm natural dark ground)
 * - Ivory:      #F5ECDD (Crisp warm text and high-contrast labels)
 * - Sun gold:   #EFB342 (Radiant primary action, highlights & currency)
 * - Terracotta: #B96D47 (Authentic red-murram earth and secondary warmth)
 * - Sage:       #819A76 (Natural vegetation, calm secondary indicators)
 * 
 * Typography:
 * - Headings: Space Grotesk
 * - Body:     Manrope
 * - Figures:  JetBrains Mono (tabular-nums)
 */

export const SONKO_THEME = {
  forestInk: '#18251F',
  ivory: '#F5ECDD',
  sunGold: '#EFB342',
  terracotta: '#B96D47',
  sage: '#819A76',
} as const;

export const UI_SURFACE = {
  /** Lightweight, game-native floating header and navigation dock (no backdrop-blur over WebGL) */
  lobbyNav: 'bg-[#18251F]/92 border border-[#F5ECDD]/14 shadow-lg shadow-black/30',
  /** Compact utility pill */
  utilityPill: 'bg-[#18251F]/85 hover:bg-[#18251F]/95 border border-[#F5ECDD]/14 transition-all',
  /** Recessed wells, inputs, progress tracks, segmented control tracks */
  recessed: 'bg-black/45',
  /** Recessed subtle card */
  recessedSoft: 'bg-black/35',
  /** Standard card surface inside drawers/modals */
  card: 'bg-white/[0.045]',
  /** Elevated translucent card surface inside drawers */
  cardWarm: 'bg-white/[0.055]',
  /** Elevated / selected card surface with subtle warm ambient tint */
  selected:
    'bg-gradient-to-br from-[#EFB342]/18 via-[#EFB342]/8 to-white/[0.04] shadow-[0_0_24px_-8px_rgba(239,179,66,0.35)]',
  /** Top navigation bar & overlay header shell */
  bar: 'bg-[#18251F]/92 border-b border-[#F5ECDD]/10 shadow-lg',
  /** Docked side drawer shell */
  drawer: 'bg-[#18251F]/96 border-l border-[#F5ECDD]/12 shadow-2xl',
  /** Modal dialog shell */
  modal: 'bg-[#18251F]/96 border border-[#F5ECDD]/14 shadow-2xl',
  /** Modal / drawer header & footer band */
  modalHeader: 'bg-black/35 border-b border-[#F5ECDD]/10',
  /** Completed emerald/sage card tint */
  completed: 'bg-emerald-950/55',
  /** Active gameplay floating capsule (no backdrop-blur over WebGL) */
  hudGlass: 'bg-[#18251F]/92 border border-[#F5ECDD]/14 shadow-md',
} as const;

export const UI_BORDER = {
  subtle: 'border-[#F5ECDD]/10',
  default: 'border-[#F5ECDD]/14',
  modal: 'border-[#F5ECDD]/16',
  hover: 'hover:border-[#F5ECDD]/30',
  active: 'border-[#EFB342]',
  activeSoft: 'border-[#EFB342]/50',
  complete: 'border-emerald-400/45',
} as const;

export const UI_TEXT = {
  eyebrow: 'text-[11px] font-bold uppercase tracking-[0.14em] text-[#EFB342]',
  eyebrowCompact: 'text-[10px] font-bold uppercase tracking-wider text-[#EFB342]',
  heading: 'font-display font-bold text-[#F5ECDD]',
  monoNum: 'font-mono-num tabular-nums',
  ivory: 'text-[#F5ECDD]',
  sunGold: 'text-[#EFB342]',
  terracotta: 'text-[#B96D47]',
  sage: 'text-[#819A76]',
  muted: 'text-[#F5ECDD]/75',
  dim: 'text-[#F5ECDD]/55',
} as const;

export const UI_CONTROL = {
  /** The single dominant primary action button for Play Match */
  primaryPlay:
    'bg-[#EFB342] hover:bg-[#F3BE58] active:translate-y-px text-[#18251F] font-display font-extrabold shadow-[0_10px_25px_-5px_rgba(239,179,66,0.35)] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EFB342]',
  primaryCta:
    'bg-[#EFB342] hover:bg-[#F3BE58] active:translate-y-px text-[#18251F] font-display font-bold shadow-[0_8px_20px_-5px_rgba(239,179,66,0.35)] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EFB342]',
  amberAction:
    'bg-[#EFB342] hover:bg-[#F3BE58] text-[#18251F] font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EFB342]',
  secondaryAction:
    'bg-[#18251F]/70 hover:bg-[#18251F]/95 border border-[#F5ECDD]/16 hover:border-[#F5ECDD]/35 text-[#F5ECDD] font-medium transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EFB342]',
  secondaryButton:
    'bg-white/[0.08] hover:bg-white/[0.14] border border-[#F5ECDD]/14 text-[#F5ECDD] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EFB342]',
  subtleButton:
    'bg-[#18251F]/60 hover:bg-[#18251F]/90 border border-[#F5ECDD]/12 text-[#F5ECDD]/85 hover:text-[#F5ECDD] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#EFB342]',
  iconClose:
    'w-10 h-10 flex items-center justify-center rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-[#F5ECDD]/14 text-[#F5ECDD] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#EFB342]',
  focusRing: 'focus-visible:outline-2 focus-visible:outline-[#EFB342]',
} as const;

export const UI_PROGRESS = {
  track: 'w-full rounded-full bg-black/50 border border-[#F5ECDD]/10 overflow-hidden',
  fillActive: 'h-full bg-[#EFB342] transition-[width] duration-300',
  fillComplete: 'h-full bg-[#819A76] transition-[width] duration-300',
} as const;

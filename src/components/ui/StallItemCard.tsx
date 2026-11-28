import React from 'react';
import { Check, Lock } from 'lucide-react';
import { CowrieIcon } from './CowrieIcon';
import { UI_BORDER, UI_CONTROL, UI_SURFACE, UI_TEXT } from './tokens';

export interface StallItemCardProps {
  name: string;
  description: string;
  price: number;
  unlocked: boolean;
  equipped: boolean;
  canAfford: boolean;
  onAction: () => void;
  preview: React.ReactNode;
  layout?: 'vertical' | 'horizontal';
}

export function StallItemCard({
  name,
  description,
  price,
  unlocked,
  equipped,
  canAfford,
  onAction,
  preview,
  layout = 'vertical',
}: StallItemCardProps) {
  return (
    <div
      className={`flex flex-col justify-between gap-4 p-4 sm:p-5 rounded-2xl border transition-colors ${
        equipped
          ? `${UI_SURFACE.selected} border-amber-400/75`
          : `${UI_SURFACE.card} ${UI_BORDER.subtle} hover:bg-white/[0.065]`
      }`}
    >
      <div className={layout === 'horizontal' ? 'flex items-center gap-4' : 'flex flex-col gap-3.5'}>
        {preview}
        <div className="min-w-0">
          <h3 className={`${UI_TEXT.heading} text-base leading-snug`}>{name}</h3>
          <p className={`text-xs ${UI_TEXT.muted} mt-1 leading-relaxed`}>{description}</p>
        </div>
      </div>

      <button
        type="button"
        disabled={!unlocked && !canAfford}
        onClick={onAction}
        className={`w-full py-2.5 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${UI_CONTROL.focusRing} ${
          equipped
            ? 'bg-emerald-600/30 text-emerald-100 border border-emerald-400/45 cursor-default'
            : unlocked
              ? 'bg-[#FAF3E8] hover:bg-white text-[#140B06] cursor-pointer'
              : canAfford
                ? UI_CONTROL.amberAction
                : 'bg-white/[0.04] text-[#E5D3BE]/40 border border-white/10 cursor-not-allowed'
        }`}
      >
        {equipped ? (
          <>
            <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Equipped</span>
          </>
        ) : unlocked ? (
          <span>Equip</span>
        ) : (
          <>
            <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Unlock</span>
            <span aria-hidden="true" className="opacity-50">·</span>
            <CowrieIcon className="w-3.5 h-3.5 shrink-0" />
            <span className={UI_TEXT.monoNum}>{price}</span>
          </>
        )}
      </button>
    </div>
  );
}

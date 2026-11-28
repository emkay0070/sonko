import React, { useState } from 'react';
import { Palette } from 'lucide-react';
import {
  OUTFIT_CATALOG,
  ProgressionData,
  STENCIL_CATALOG,
  STONE_CATALOG,
} from '../game/progression';
import { OutfitId, StencilId, StoneId } from '../game/types';
import {
  ModalHeader,
  ModalShell,
  RewardIndicator,
  SegmentedControl,
  StallItemCard,
  UI_CONTROL,
} from './ui';

export { CowrieIcon } from './ui/CowrieIcon';

interface CourtyardStallModalProps {
  progression: ProgressionData;
  docked?: boolean;
  onClose: () => void;
  onOpenWardrobe?: () => void;
  onBuyOrEquipStone: (id: StoneId) => void;
  onBuyOrEquipOutfit: (id: OutfitId) => void;
  onBuyOrEquipStencil: (id: StencilId) => void;
}

type StallTab = 'STONES' | 'OUTFITS' | 'STENCILS';

export function CourtyardStallModal({
  progression,
  docked = false,
  onClose,
  onOpenWardrobe,
  onBuyOrEquipStone,
  onBuyOrEquipOutfit,
  onBuyOrEquipStencil,
}: CourtyardStallModalProps) {
  const [tab, setTab] = useState<StallTab>('STONES');

  return (
    <ModalShell
      ariaLabel="Courtyard Stall"
      onClose={onClose}
      variant={docked ? 'docked' : 'modal'}
      maxWidthClass="max-w-3xl"
      dockedWidthClass="md:w-[min(520px,48vw)]"
      panelClassName={docked ? '' : 'max-h-[88vh]'}
    >
      {/* Header */}
      <ModalHeader
        title="Courtyard Stall"
        subtitle="Unlock carved stones, Kitenge outfits, and House chalk stencils with Cowries"
        variant={docked ? 'drawer' : 'modal'}
        rightSlot={
          <>
            <RewardIndicator
              amount={progression.cowries}
              prefix=""
              suffix="Cowries"
              variant="inline"
              iconClassName="w-5 h-5"
              className="gap-2 text-sm text-amber-200"
            />
            {onOpenWardrobe && (
              <button
                type="button"
                onClick={onOpenWardrobe}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border-amber-400/30 text-xs font-semibold text-amber-200 whitespace-nowrap ${UI_CONTROL.secondaryButton}`}
              >
                <Palette className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                <span className="hidden sm:inline">Avatar Wardrobe</span>
                <span className="sm:hidden">Wardrobe</span>
              </button>
            )}
          </>
        }
        onClose={onClose}
        closeAriaLabel="Close Courtyard Stall"
      />

      {/* Category Tabs */}
      <div className="px-5 sm:px-6 pt-4 pb-2">
        <SegmentedControl
          mode="tabs"
          variant="action"
          ariaLabel="Stall categories"
          value={tab}
          onChange={setTab}
          options={[
            { id: 'STONES', label: 'River Stones' },
            { id: 'OUTFITS', label: 'Kitenge Outfits' },
            { id: 'STENCILS', label: 'House Stencils' },
          ]}
          containerClassName="inline-grid grid-cols-3 gap-1.5"
          buttonClassName="px-3.5 text-xs sm:text-sm"
        />
      </div>

        {/* Items Grid */}
        <div className="flex-1 overflow-y-auto p-6">
          {tab === 'STONES' && (
            <div className={docked ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'}>
              {STONE_CATALOG.map((item) => (
                <StallItemCard
                  key={item.id}
                  name={item.name}
                  description={item.description}
                  price={item.price}
                  unlocked={progression.unlockedStones.includes(item.id)}
                  equipped={progression.equippedStone === item.id}
                  canAfford={progression.cowries >= item.price}
                  onAction={() => onBuyOrEquipStone(item.id)}
                  preview={
                    <div className="h-20 rounded-xl bg-black/40 border border-white/10 flex items-center justify-center">
                      <svg viewBox="0 0 80 60" className="w-20 h-14">
                        <ellipse cx="42" cy="34" rx="22" ry="16" fill="rgba(20,8,4,0.45)" />
                        <ellipse
                          cx="40"
                          cy="30"
                          rx="22"
                          ry="16"
                          fill={item.midColor}
                          stroke={item.edgeColor}
                          strokeWidth="2.5"
                        />
                        <ellipse cx="36" cy="26" rx="12" ry="7" fill={item.coreColor} opacity="0.55" />
                        {item.motif === 'circle' && (
                          <circle cx="40" cy="30" r="7" fill="none" stroke={item.motifColor} strokeWidth="2" />
                        )}
                        {item.motif === 'spiral' && (
                          <path
                            d="M40 30 C43 30, 44 26, 40 25 C34 24, 33 34, 40 35 C47 36, 49 24, 41 21"
                            fill="none"
                            stroke={item.motifColor}
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                        )}
                        {item.motif === 'ember' && (
                          <ellipse
                            cx="40"
                            cy="30"
                            rx="19"
                            ry="13"
                            fill="none"
                            stroke={item.motifColor}
                            strokeWidth="2"
                          />
                        )}
                        {item.motif === 'cowrie' && (
                          <g fill={item.motifColor}>
                            <circle cx="40" cy="21" r="2.2" />
                            <circle cx="48" cy="25" r="2.2" />
                            <circle cx="48" cy="35" r="2.2" />
                            <circle cx="40" cy="39" r="2.2" />
                            <circle cx="32" cy="35" r="2.2" />
                            <circle cx="32" cy="25" r="2.2" />
                          </g>
                        )}
                        {item.motif === 'sunburst' && (
                          <g stroke={item.motifColor} strokeWidth="1.8" strokeLinecap="round">
                            <circle cx="40" cy="30" r="4.5" fill="none" />
                            <line x1="40" y1="20" x2="40" y2="23" />
                            <line x1="40" y1="37" x2="40" y2="40" />
                            <line x1="30" y1="30" x2="33" y2="30" />
                            <line x1="47" y1="30" x2="50" y2="30" />
                          </g>
                        )}
                      </svg>
                    </div>
                  }
                />
              ))}
            </div>
          )}

          {tab === 'OUTFITS' && (
            <div className={docked ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'}>
              {OUTFIT_CATALOG.map((item) => (
                <StallItemCard
                  key={item.id}
                  name={item.name}
                  description={item.description}
                  price={item.price}
                  unlocked={progression.unlockedOutfits.includes(item.id)}
                  equipped={progression.equippedOutfit === item.id}
                  canAfford={progression.cowries >= item.price}
                  onAction={() => onBuyOrEquipOutfit(item.id)}
                  preview={
                    <div className="h-28 rounded-xl bg-black/40 border border-white/10 flex items-center justify-center">
                      <svg viewBox="0 0 80 86" className="w-24 h-24">
                        <ellipse cx="40" cy="79" rx="14" ry="4" fill="rgba(20,8,4,0.45)" />
                        <line x1="35" y1="53" x2="33" y2="76" stroke="#6B3A24" strokeWidth="4.5" strokeLinecap="round" />
                        <line x1="45" y1="53" x2="47" y2="76" stroke="#6B3A24" strokeWidth="4.5" strokeLinecap="round" />
                        <ellipse cx="33" cy="77" rx="4.5" ry="2.2" fill="#3E2723" />
                        <ellipse cx="47" cy="77" rx="4.5" ry="2.2" fill="#3E2723" />
                        <rect x="30" y="48" width="20" height="9" rx="2" fill="#291711" />
                        <line x1="29" y1="31" x2="21" y2="45" stroke="#6B3A24" strokeWidth="3.8" strokeLinecap="round" />
                        <line x1="51" y1="31" x2="59" y2="45" stroke="#6B3A24" strokeWidth="3.8" strokeLinecap="round" />
                        <polygon
                          points="28,28 52,28 55,50 25,50"
                          fill={item.primaryColor}
                          stroke="#180B07"
                          strokeWidth="1.6"
                        />
                        <rect x="26" y="44.5" width="28" height="3.5" fill={item.accentColor} />
                        <polygon points="40,31 44,36 40,41 36,36" fill="none" stroke={item.accentColor} strokeWidth="1.4" />
                        <rect x="34" y="13" width="3" height="12" rx="1.5" fill="#1E110B" />
                        <rect x="43" y="13" width="3" height="12" rx="1.5" fill="#1E110B" />
                        <circle cx="40" cy="18" r="8" fill="#6B3A24" stroke="#180B07" strokeWidth="1.4" />
                        <path d="M32 16 A8 8 0 0 1 48 16 Z" fill="#1E110B" />
                        <path d="M33 14.5 Q40 12 47 14.5" fill="none" stroke={item.accentColor} strokeWidth="2.5" strokeLinecap="round" />
                      </svg>
                    </div>
                  }
                />
              ))}
            </div>
          )}

          {tab === 'STENCILS' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {STENCIL_CATALOG.map((item) => (
                <StallItemCard
                  key={item.id}
                  layout="horizontal"
                  name={item.name}
                  description={item.description}
                  price={item.price}
                  unlocked={progression.unlockedStencils.includes(item.id)}
                  equipped={progression.equippedStencil === item.id}
                  canAfford={progression.cowries >= item.price}
                  onAction={() => onBuyOrEquipStencil(item.id)}
                  preview={
                    <div className="w-20 h-20 rounded-xl bg-black/45 border border-white/15 flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 60 60" className="w-16 h-16">
                        <rect
                          x="6"
                          y="6"
                          width="48"
                          height="48"
                          fill="rgba(22,163,74,0.22)"
                          stroke="#FAF3E8"
                          strokeWidth="2.5"
                        />
                        <g stroke="#86EFAC" strokeWidth="1.6" fill="none" opacity="0.85">
                          {item.id === 'basket_weave' && (
                            <>
                              <line x1="6" y1="22" x2="22" y2="6" />
                              <line x1="6" y1="42" x2="42" y2="6" />
                              <line x1="18" y1="54" x2="54" y2="18" />
                              <line x1="38" y1="54" x2="54" y2="38" />
                              <line x1="6" y1="38" x2="22" y2="54" />
                              <line x1="6" y1="18" x2="42" y2="54" />
                              <line x1="18" y1="6" x2="54" y2="42" />
                            </>
                          )}
                          {item.id === 'sunburst' && (
                            <>
                              <circle cx="30" cy="30" r="8" />
                              <line x1="30" y1="10" x2="30" y2="18" />
                              <line x1="30" y1="42" x2="30" y2="50" />
                              <line x1="10" y1="30" x2="18" y2="30" />
                              <line x1="42" y1="30" x2="50" y2="30" />
                              <line x1="15" y1="15" x2="22" y2="22" />
                              <line x1="38" y1="38" x2="45" y2="45" />
                              <line x1="45" y1="15" x2="38" y2="22" />
                              <line x1="22" y1="38" x2="15" y2="45" />
                            </>
                          )}
                          {item.id === 'royal_drums' && (
                            <>
                              <circle cx="30" cy="30" r="7" />
                              <circle cx="30" cy="30" r="14" />
                              <circle cx="30" cy="30" r="20" />
                              <rect x="12" y="12" width="36" height="36" />
                            </>
                          )}
                          {item.id === 'crested_crown' && (
                            <>
                              <polyline points="12,24 30,14 48,24" />
                              <polyline points="12,34 30,24 48,34" />
                              <polyline points="12,44 30,34 48,44" />
                              <circle cx="30" cy="14" r="2.5" />
                            </>
                          )}
                        </g>
                      </svg>
                    </div>
                  }
                />
              ))}
            </div>
          )}
        </div>
    </ModalShell>
  );
}

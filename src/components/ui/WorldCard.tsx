import React from 'react';
import { Check, MapPin, Play, Trophy } from 'lucide-react';
import { UI_BORDER, UI_CONTROL, UI_TEXT } from './tokens';

export interface WorldCardProps {
  title: string;
  region: string;
  tag: string;
  description?: string;
  imageSrc?: string;
  swatchTop: string;
  swatchBottom: string;
  accentHex?: string;
  multiplier?: number;
  wins?: number;
  isNextTarget?: boolean;
  stopNumber?: number;
  selected: boolean;
  onSelect: () => void;
  actionLabel?: string;
  onAction?: () => void;
  variant?: 'grid' | 'row' | 'tour';
  className?: string;
}

export function WorldCard({
  title,
  region,
  tag,
  description,
  imageSrc,
  swatchTop,
  swatchBottom,
  accentHex = '#F59E0B',
  multiplier,
  wins = 0,
  isNextTarget = false,
  stopNumber,
  selected,
  onSelect,
  actionLabel,
  onAction,
  variant = 'grid',
  className = '',
}: WorldCardProps) {
  if (variant === 'row') {
    return (
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={`group text-left p-2.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3.5 ${UI_CONTROL.focusRing} ${
          selected
            ? 'bg-gradient-to-r from-amber-500/18 via-white/[0.06] to-white/[0.04] border-amber-400/85 text-[#FAF3E8] shadow-[0_6px_24px_-8px_rgba(245,158,11,0.4)]'
            : `bg-white/[0.04] hover:bg-white/[0.08] ${UI_BORDER.subtle} text-[#E5D3BE]/90 ${UI_BORDER.hover}`
        } ${className}`}
      >
        <div className="flex items-center gap-3.5 min-w-0 flex-1">
          <div
            aria-hidden="true"
            className="relative w-24 h-14 rounded-xl border border-white/15 shrink-0 overflow-hidden"
            style={{
              background: `linear-gradient(135deg, ${swatchTop}, ${swatchBottom})`,
            }}
          >
            {imageSrc && (
              <img
                src={imageSrc}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
            <span
              className="absolute inset-x-0 bottom-0 h-[2.5px]"
              style={{ backgroundColor: selected ? '#FBBF24' : accentHex }}
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300/90 truncate">
              <MapPin className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{region}</span>
            </div>
            <div className="font-display font-bold text-sm text-[#FAF3E8] truncate mt-0.5">
              {title}
            </div>
            <div className="text-[11px] text-[#E5D3BE]/65 truncate mt-0.5">{tag}</div>
          </div>
        </div>

        <div className="shrink-0 pr-1">
          {selected ? (
            <span className="w-6 h-6 rounded-full bg-amber-400 text-[#140B06] inline-flex items-center justify-center shadow">
              <Check className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            </span>
          ) : (
            <span className="w-6 h-6 rounded-full border border-white/15 bg-black/25 inline-flex items-center justify-center text-transparent group-hover:border-white/35 transition-colors" />
          )}
        </div>
      </button>
    );
  }

  if (variant === 'tour') {
    return (
      <div
        onClick={onSelect}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        className={`group rounded-2xl border overflow-hidden transition-all cursor-pointer flex flex-col justify-between ${UI_CONTROL.focusRing} ${
          selected
            ? 'bg-gradient-to-b from-amber-500/14 via-white/[0.06] to-black/35 border-amber-400/90 shadow-[0_12px_32px_-12px_rgba(245,158,11,0.45)]'
            : `bg-white/[0.04] hover:bg-white/[0.07] ${UI_BORDER.subtle} ${UI_BORDER.hover}`
        } ${className}`}
      >
        <div>
          {/* Scenic 16:9 World Banner */}
          <div
            className="relative h-32 sm:h-36 w-full overflow-hidden border-b border-white/10"
            style={{
              background: `linear-gradient(135deg, ${swatchTop}, ${swatchBottom})`,
            }}
          >
            {imageSrc && (
              <img
                src={imageSrc}
                alt={title}
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#0E0B0A] via-black/30 to-black/15" />

            <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
              <span className={`px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md border border-white/15 text-[10px] ${UI_TEXT.monoNum} font-semibold text-[#FAF3E8]`}>
                {stopNumber !== undefined ? `STOP ${stopNumber}` : region}
              </span>
              {multiplier !== undefined && (
                <span className={`px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md border border-amber-400/35 ${UI_TEXT.monoNum} text-[11px] font-bold text-amber-300`}>
                  {multiplier.toFixed(2).replace(/\.00$/, '.0')}x Cowries
                </span>
              )}
            </div>

            <div className="absolute bottom-2.5 left-4 right-4 flex items-end justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90 truncate">
                  {region}
                </div>
                <h3 className="font-display font-bold text-lg text-[#FAF3E8] truncate leading-tight">
                  {title}
                </h3>
              </div>
              {wins > 0 ? (
                <span className={`inline-flex items-center gap-1 text-[11px] ${UI_TEXT.monoNum} text-emerald-300 font-semibold shrink-0`}>
                  <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{wins}W</span>
                </span>
              ) : isNextTarget ? (
                <span className="text-[11px] font-bold text-amber-300 shrink-0">
                  Next Stop
                </span>
              ) : null}
            </div>
          </div>

          {/* Card Details */}
          <div className="p-4 sm:p-5 flex flex-col gap-2">
            <div className="text-xs font-semibold text-amber-300/90">{tag}</div>
            {description && (
              <p className="text-xs text-[#E5D3BE]/75 leading-relaxed">{description}</p>
            )}
          </div>
        </div>

        {actionLabel && onAction && (
          <div className="px-4 sm:px-5 pb-4 sm:pb-5 flex items-center justify-end">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAction();
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                selected ? UI_CONTROL.amberAction : UI_CONTROL.secondaryButton
              }`}
            >
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
              <span>{actionLabel}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSelect}
      title={description}
      aria-pressed={selected}
      className={`group relative text-left rounded-2xl border overflow-hidden transition-all cursor-pointer flex flex-col ${UI_CONTROL.focusRing} ${
        selected
          ? 'border-amber-400 shadow-[0_10px_28px_-10px_rgba(245,158,11,0.5)] ring-1 ring-amber-400/50'
          : `${UI_BORDER.subtle} ${UI_BORDER.hover}`
      } ${className}`}
    >
      {/* Scenic 16:9 World Artwork */}
      <div
        className="relative aspect-[16/10] w-full overflow-hidden"
        style={{
          background: `linear-gradient(135deg, ${swatchTop}, ${swatchBottom})`,
        }}
      >
        {imageSrc && (
          <img
            src={imageSrc}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-black/15" />

        {/* Top Corner Status */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          {wins > 0 && (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md border border-emerald-400/35 text-[10px] ${UI_TEXT.monoNum} font-semibold text-emerald-300`}>
              <Trophy className="w-2.5 h-2.5" aria-hidden="true" />
              <span>{wins}W</span>
            </span>
          )}
          {selected && (
            <span className="w-5 h-5 rounded-full bg-amber-400 text-[#140B06] inline-flex items-center justify-center shadow">
              <Check className="w-3 h-3 stroke-[2.75]" aria-hidden="true" />
            </span>
          )}
        </div>

        {/* Bottom Scrim Overlay Text */}
        <div className="absolute inset-x-0 bottom-0 p-3.5 flex flex-col gap-0.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/95 truncate">
            {region}
          </div>
          <div className="font-display font-bold text-sm sm:text-base text-[#FAF3E8] truncate leading-tight">
            {title}
          </div>
          <div className="text-[11px] text-[#E5D3BE]/80 truncate">{tag}</div>
        </div>
      </div>
    </button>
  );
}

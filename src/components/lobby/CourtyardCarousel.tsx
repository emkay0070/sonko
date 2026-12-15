import React from 'react';
import { Check, Trophy } from 'lucide-react';
import {
  COURT_VENUES,
  getPlaceSpec,
  getVenueSpec,
  ProgressionData,
  WORLD_PLACES,
  WorldPlaceId,
} from '../../game/progression';
import { getWorldPlaceImage } from '../../game/worldMedia';
import { HorizontalCarousel, UI_CONTROL, UI_TEXT } from '../ui';

interface CourtyardCarouselProps {
  selectedPlace: WorldPlaceId;
  onSelectPlace: (place: WorldPlaceId) => void;
  progression: ProgressionData;
  headerKicker?: string;
  headerRight?: React.ReactNode;
  ariaLabel?: string;
}

export function CourtyardCarousel({
  selectedPlace,
  onSelectPlace,
  progression,
  headerKicker,
  headerRight,
  ariaLabel = 'Courtyards',
}: CourtyardCarouselProps) {
  const activePlaceSpec = getPlaceSpec(selectedPlace);
  const activeVenueSpec = getVenueSpec(activePlaceSpec.venueId);
  const activePlaceIndex = Math.max(
    0,
    WORLD_PLACES.findIndex((p) => p.id === selectedPlace)
  );
  const nextTourVenue =
    COURT_VENUES.find((v) => (progression.tourWins[v.id] ?? 0) === 0) ?? COURT_VENUES[0];

  return (
    <div className="flex flex-col gap-2 [@media(max-height:540px)]:gap-1">
      {/* Compact Venue Header Row */}
      <div className="px-4 sm:px-8 lg:px-12 flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] text-shadow-world truncate">
            {headerKicker ?? `Live 3D Sync · ${activePlaceSpec.region}`}
          </p>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl lg:text-3xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight text-shadow-world truncate">
            {activePlaceSpec.name}
          </h2>
        </div>

        <div className="shrink-0 flex items-center gap-3">
          {headerRight ?? (
            <div
              className={`hidden sm:flex items-center gap-2 text-xs text-[#F5ECDD]/85 text-shadow-world ${UI_TEXT.monoNum}`}
            >
              <span>
                {activeVenueSpec.cowrieMultiplier.toFixed(2).replace(/\.00$/, '.0')}x Cowries
              </span>
              <span aria-hidden="true" className="text-[#F5ECDD]/35">
                ·
              </span>
              <span className="font-sans text-[#A7C29B]">{activePlaceSpec.tag}</span>
            </div>
          )}
        </div>
      </div>

      {/* Horizontal 5-Courtyard Venue Carousel */}
      <HorizontalCarousel
        ariaLabel={ariaLabel}
        itemCount={WORLD_PLACES.length}
        activeIndex={activePlaceIndex}
        itemLabels={WORLD_PLACES.map((p) => p.name)}
        onActiveIndexChange={(idx) => {
          const nextPlace = WORLD_PLACES[idx];
          if (nextPlace) onSelectPlace(nextPlace.id);
        }}
      >
        {WORLD_PLACES.map((place, idx) => {
          const venue = getVenueSpec(place.venueId);
          const wins = progression.tourWins[place.venueId] ?? 0;
          const isSelected = place.id === selectedPlace;
          const isNextTour =
            nextTourVenue.id === place.venueId &&
            wins === 0 &&
            place.id !== 'primary_schoolyard';
          const imgSrc = getWorldPlaceImage(place.id);
          const multText = `${venue.cowrieMultiplier.toFixed(2).replace(/\.00$/, '.0')}x Cowries`;

          return (
            <div
              key={place.id}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              onClick={() => onSelectPlace(place.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectPlace(place.id);
                }
              }}
              className={`group relative snap-center shrink-0 w-[266px] sm:w-[316px] lg:w-[352px] h-[214px] sm:h-[252px] lg:h-[272px] [@media(max-height:540px)]:w-[248px] [@media(max-height:540px)]:h-[160px] rounded-2xl overflow-hidden border text-left transition-all duration-200 cursor-pointer flex flex-col justify-end ${UI_CONTROL.focusRing} ${
                isSelected
                  ? 'border-[#EFB342] ring-1 ring-[#EFB342]/70 shadow-[0_20px_40px_-12px_rgba(239,179,66,0.45)] -translate-y-1.5 scale-[1.02]'
                  : 'border-[#F5ECDD]/16 opacity-80 scale-[0.98] hover:opacity-100 hover:border-[#F5ECDD]/35'
              }`}
            >
              {/* Fallback Swatch + Venue Artwork */}
              <div
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(135deg, ${venue.swatchTop}, ${venue.swatchBottom})`,
                }}
              >
                <img
                  src={imgSrc}
                  alt={place.name}
                  loading={idx < 3 ? 'eager' : 'lazy'}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
              </div>

              {/* Measured Contrast Scrim */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#0D1612] via-[#121D18]/60 to-black/20"
              />

              {/* Subtle Selected Top Light */}
              {isSelected && (
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-[#EFB342]/15 via-transparent to-transparent pointer-events-none"
                />
              )}

              {/* Top Venue Identity & Progression */}
              <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#EFB342] text-shadow-world truncate">
                  {place.region}
                </span>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-[11px] font-bold ${
                      wins > 0 ? 'text-[#A7C29B]' : 'text-[#F5ECDD]/80'
                    } text-shadow-world ${UI_TEXT.monoNum}`}
                  >
                    {wins > 0
                      ? `${wins} ${wins === 1 ? 'Win' : 'Wins'}`
                      : isNextTour
                        ? 'Next Tour'
                        : 'Open'}
                  </span>
                  {isSelected && (
                    <span className="w-6 h-6 rounded-full bg-[#EFB342] text-[#18251F] inline-flex items-center justify-center shadow">
                      <Check className="w-3.5 h-3.5 stroke-[2.75]" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </div>

              {/* Venue Details */}
              <div className="relative z-10 p-4 sm:p-5 [@media(max-height:540px)]:p-3.5 flex flex-col gap-1.5">
                <div
                  className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold text-[#E5D3BE] ${UI_TEXT.monoNum}`}
                >
                  <span className="font-sans text-[#EFB342]">{place.tag}</span>
                  <span aria-hidden="true" className="text-[#F5ECDD]/35">
                    ·
                  </span>
                  <span>{multText}</span>
                  <span aria-hidden="true" className="text-[#F5ECDD]/35">
                    ·
                  </span>
                  <span className="font-sans capitalize">{place.defaultPeriod}</span>
                </div>

                <h3 className="font-display font-extrabold text-lg sm:text-xl [@media(max-height:540px)]:text-base text-[#F5ECDD] leading-tight">
                  {place.name}
                </h3>

                <p className="text-xs text-[#F5ECDD]/82 leading-snug line-clamp-2 [@media(max-height:540px)]:hidden">
                  {place.description}
                </p>

                {wins > 0 && (
                  <div className="pt-0.5 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#A7C29B]">
                    <Trophy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Regional Courtyard Conquered</span>
                  </div>
                )}
              </div>

              {/* Bottom Courtyard Accent Line */}
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[3px]"
                style={{ backgroundColor: isSelected ? '#EFB342' : venue.accentHex }}
              />
            </div>
          );
        })}
      </HorizontalCarousel>
    </div>
  );
}

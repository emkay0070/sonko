import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Camera,
  CloudRain,
  Compass,
  Play,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Swords,
} from 'lucide-react';
import { Link } from '../../router';
import {
  getPlaceSpec,
  getVenueSpec,
  ProgressionData,
  WORLD_PLACES,
  WorldPlaceId,
} from '../../game/progression';
import { PeriodPreset } from '../../game/settings';
import { WeatherMode } from '../../game/types';
import { WEATHER_MODE_OPTIONS } from '../../game/weather';
import { CompoundCameraPreset } from '../UgandanCompoundViewport';
import { HorizontalCarousel, SegmentedControl, UI_BORDER, UI_CONTROL, UI_TEXT } from '../ui';
import { CourtyardCarousel } from './CourtyardCarousel';

import compoundBackdropImg from '../../assets/images/sonko_courtyard_backdrop_1794906695971.jpg';
import stoneEmblemImg from '../../assets/images/sonko_emblem_stone_1794906695885.jpg';
import ndereWorldImg from '../../assets/images/world_ndere_lanterns_1795599935013.jpg';
import launchBackdropImg from '../../assets/images/sonko_launch_backdrop_1795889128307.jpg';

export type WorldSubView = 'COURTYARDS' | 'EXPLORE' | 'HERITAGE';

interface HeritageCard {
  id: string;
  kicker: string;
  status: string;
  title: string;
  description: string;
  image: string;
  rulesLink?: boolean;
}

interface WorldExperienceViewProps {
  selectedPlace: WorldPlaceId;
  onSelectPlace: (place: WorldPlaceId) => void;
  selectedPeriod: PeriodPreset;
  onSelectPeriod: (period: PeriodPreset) => void;
  selectedWeatherMode: WeatherMode;
  onSelectWeatherMode: (weather: WeatherMode) => void;
  cameraPreset: CompoundCameraPreset;
  onSelectCamera: (cam: CompoundCameraPreset) => void;
  weatherLabel: string;
  progression: ProgressionData;
  studioAvailable: boolean;
  onOpenStudio: () => void;
  onOpenAdvancedTools: () => void;
  onExploreWorld: () => void;
  onPlayHere: () => void;
}

const PERIOD_OPTIONS: Array<{ id: PeriodPreset; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'morning', label: 'Morning' },
  { id: 'midday', label: 'Midday' },
  { id: 'golden', label: 'Golden' },
  { id: 'night', label: 'Night' },
];

const QUICK_VISTAS: Array<{ id: CompoundCameraPreset; label: string }> = [
  { id: 'lobby_world', label: 'Wide Yard' },
  { id: 'courtyard', label: 'Court Focus' },
  { id: 'gate_path', label: 'Gate Trail' },
  { id: 'drone_vista', label: 'Drone Vista' },
];

const HERITAGE_CARDS: HeritageCard[] = [
  {
    id: 'ejjinja_craft',
    kicker: 'Living Courtyard Game',
    status: 'Playable Now',
    title: 'Ejjinja & Hopscotch',
    description:
      'Sonko adapts East African stone-toss hopscotch onto a live 3D courtyard, pairing single-foot balance with House claims and river-stone precision.',
    image: compoundBackdropImg,
    rulesLink: true,
  },
  {
    id: 'murram_craft',
    kicker: 'Visual & Tactile Craft',
    status: '5 Playable Yards',
    title: 'Murram, Chalk & Stencils',
    description:
      'Red-earth surfaces, hand-drawn chalk squares, and custom court stencils shape every compound from neighborhood schools to lakeside stages.',
    image: stoneEmblemImg,
  },
  {
    id: 'kisenda_preview',
    kicker: 'Future Traditional Mode',
    status: 'Upcoming Season',
    title: 'Kisenda — Preview Space',
    description:
      'A planned traditional East African mode reserved for upcoming Sonko seasons. Rules and playable courts are not yet active.',
    image: ndereWorldImg,
  },
  {
    id: 'cultural_archive',
    kicker: 'Cultural Discovery',
    status: 'In Development',
    title: 'Regional Courtyard Notes',
    description:
      'Space reserved for verified regional field notes, courtyard traditions, and audio liner credits in future updates.',
    image: launchBackdropImg,
  },
];

function formatPeriodLabel(period: PeriodPreset): string {
  if (period === 'golden') return 'Golden Hour';
  if (period === 'auto') return 'Venue Auto';
  return period.charAt(0).toUpperCase() + period.slice(1);
}

export function WorldExperienceView({
  selectedPlace,
  onSelectPlace,
  selectedPeriod,
  onSelectPeriod,
  selectedWeatherMode,
  onSelectWeatherMode,
  cameraPreset,
  onSelectCamera,
  weatherLabel,
  progression,
  studioAvailable,
  onOpenStudio,
  onOpenAdvancedTools,
  onExploreWorld,
  onPlayHere,
}: WorldExperienceViewProps) {
  const [subView, setSubView] = useState<WorldSubView>('COURTYARDS');
  const [heritageIndex, setHeritageIndex] = useState(0);

  const activePlaceSpec = getPlaceSpec(selectedPlace);
  const activeVenueSpec = getVenueSpec(activePlaceSpec.venueId);
  const activeWeatherOpt = useMemo(
    () => WEATHER_MODE_OPTIONS.find((w) => w.id === selectedWeatherMode) ?? WEATHER_MODE_OPTIONS[0],
    [selectedWeatherMode]
  );
  const activeHeritage = HERITAGE_CARDS[heritageIndex] ?? HERITAGE_CARDS[0];

  return (
    <div className="relative flex-1 flex flex-col justify-between overflow-hidden pointer-events-none">
      {/* Subtle Feathered Edge Scrims — Keeps live 3D environment visible */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 h-36 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,25,21,0.78) 0%, rgba(16,25,21,0.32) 60%, rgba(16,25,21,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-[58vh] -z-10"
        style={{
          background:
            'linear-gradient(0deg, rgba(13,21,17,0.94) 0%, rgba(18,29,24,0.68) 55%, rgba(18,29,24,0) 100%)',
        }}
      />

      {/* TOP WORLD HORIZONTAL STRUCTURE RAIL */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pt-2 sm:pt-3 [@media(max-height:540px)]:pt-1 flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="World Discovery Sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#121D18]/90 border border-[#F5ECDD]/14 shadow-lg"
        >
          {(
            [
              { id: 'COURTYARDS', label: 'Courtyards', Icon: Compass },
              { id: 'EXPLORE', label: 'Explore', Icon: Camera },
              { id: 'HERITAGE', label: 'Heritage', Icon: BookOpen },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = subView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubView(id)}
                className={`min-h-[36px] [@media(max-height:540px)]:min-h-[32px] px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-display font-bold tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${UI_CONTROL.focusRing} ${
                  active
                    ? 'bg-[#EFB342] text-[#18251F] shadow-sm'
                    : 'text-[#F5ECDD]/80 hover:text-[#F5ECDD] hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden sm:flex items-center gap-2 text-xs text-[#F5ECDD]/88 text-shadow-world">
          <span className="font-semibold text-[#EFB342]">World · Discover</span>
          <span aria-hidden="true" className="text-[#F5ECDD]/35">
            ·
          </span>
          <span className="text-[#A7C29B]">{weatherLabel}</span>
        </div>
      </div>

      {/* CENTER / LOWER STAGE CONTENT */}
      <div className="flex-1 flex flex-col justify-end pb-2 [@media(max-height:540px)]:pb-1 min-h-0">
        {subView === 'COURTYARDS' && (
          <section aria-label="Discover Ugandan Courtyards" className="pointer-events-auto">
            <CourtyardCarousel
              selectedPlace={selectedPlace}
              onSelectPlace={onSelectPlace}
              progression={progression}
              headerKicker={`World Discovery · ${activePlaceSpec.region}`}
            />
          </section>
        )}

        {subView === 'EXPLORE' && (
          <section
            aria-label="Explore Courtyard & Live Atmosphere"
            className="pointer-events-auto flex flex-col gap-2.5 [@media(max-height:540px)]:gap-1.5 px-4 sm:px-8 lg:px-12"
          >
            <div className="flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] text-shadow-world">
                  Open World Roam · Live Environment
                </p>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight text-shadow-world truncate">
                  {activePlaceSpec.name}
                </h2>
              </div>
              <span className="hidden md:inline text-xs text-[#F5ECDD]/78 text-shadow-world">
                Swipe cards on mobile · Changes preview live in 3D
              </span>
            </div>

            <div className="flex md:grid md:grid-cols-3 gap-3.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar rounded-2xl border border-[#F5ECDD]/14 bg-[#121D18]/92 p-4 sm:p-5 [@media(max-height:540px)]:p-3 shadow-2xl">
              {/* Panel 1: Open World Roam */}
              <div className="w-[82vw] sm:w-[310px] md:w-auto shrink-0 snap-center rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 [@media(max-height:540px)]:p-2.5 flex flex-col justify-between gap-2.5">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                      <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open World Roam</span>
                    </span>
                    <span className="text-[11px] text-[#A7C29B]">{activePlaceSpec.tag}</span>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 mb-2">
                    {WORLD_PLACES.map((pl) => {
                      const active = pl.id === selectedPlace;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSelectPlace(pl.id)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                            active
                              ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                              : 'bg-black/30 border-[#F5ECDD]/12 text-[#F5ECDD]/80 hover:text-[#F5ECDD]'
                          }`}
                        >
                          {pl.shortName}
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-xs text-[#F5ECDD]/78 leading-snug [@media(max-height:540px)]:hidden">
                    Walk the red-murram yard with WASD or touch stick, switch drone vistas, and inspect every corner of {activePlaceSpec.shortName}.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onExploreWorld}
                  className={`w-full min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 ${UI_CONTROL.primaryPlay}`}
                >
                  <Compass className="w-4 h-4" aria-hidden="true" />
                  <span>Explore Courtyard</span>
                </button>
              </div>

              {/* Panel 2: Daylight & Weather Preview */}
              <div className="w-[82vw] sm:w-[310px] md:w-auto shrink-0 snap-center rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 [@media(max-height:540px)]:p-2.5 flex flex-col justify-between gap-2.5">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                      <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Daylight &amp; Sky</span>
                    </span>
                    {(selectedPeriod !== 'auto' || selectedWeatherMode !== 'auto') && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectPeriod('auto');
                          onSelectWeatherMode('auto');
                        }}
                        className="text-[11px] font-semibold text-[#EFB342] hover:underline cursor-pointer"
                      >
                        Reset Auto
                      </button>
                    )}
                  </div>

                  <SegmentedControl
                    options={PERIOD_OPTIONS}
                    value={selectedPeriod}
                    onChange={onSelectPeriod}
                    ariaLabel="Time of Day"
                    variant="light"
                    size="sm"
                    containerClassName="grid-cols-3 sm:grid-cols-5"
                    buttonClassName="px-1 text-[11px]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-sky-300">
                      <CloudRain className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Weather</span>
                    </span>
                    <span className="text-[#F5ECDD]/70 truncate">{activeWeatherOpt.hint}</span>
                  </div>
                  <div
                    role="group"
                    aria-label="Courtyard Weather"
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
                  >
                    {WEATHER_MODE_OPTIONS.map((opt) => {
                      const active = selectedWeatherMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.hint}
                          aria-pressed={active}
                          onClick={() => onSelectWeatherMode(opt.id)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                            active
                              ? 'bg-sky-300 border-sky-200 text-[#071520]'
                              : 'bg-black/30 border-[#F5ECDD]/12 text-[#F5ECDD]/80 hover:text-[#F5ECDD]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Panel 3: Camera Vistas, Advanced Tools & Creator Studio */}
              <div className="w-[82vw] sm:w-[310px] md:w-auto shrink-0 snap-center rounded-xl bg-white/[0.04] border border-[#F5ECDD]/10 p-3.5 [@media(max-height:540px)]:p-2.5 flex flex-col justify-between gap-2.5">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                      <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Camera Vistas</span>
                    </span>
                    <span className="text-[11px] text-[#F5ECDD]/70">Live 3D</span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {QUICK_VISTAS.map((vista) => {
                      const active = cameraPreset === vista.id;
                      return (
                        <button
                          key={vista.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onSelectCamera(vista.id)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold truncate transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                            active
                              ? 'bg-[#EFB342]/18 border-[#EFB342] text-[#F5ECDD]'
                              : 'bg-black/30 border-[#F5ECDD]/12 text-[#F5ECDD]/80 hover:bg-white/[0.06]'
                          }`}
                        >
                          {vista.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenAdvancedTools}
                    className={`flex-1 min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${UI_CONTROL.secondaryAction}`}
                  >
                    <Sliders className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                    <span>Framing &amp; Poses</span>
                  </button>

                  {studioAvailable && (
                    <button
                      type="button"
                      onClick={onOpenStudio}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border ${UI_BORDER.activeSoft} text-xs font-semibold text-[#EFB342] inline-flex items-center gap-1.5 whitespace-nowrap ${UI_CONTROL.secondaryAction}`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Studio</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {subView === 'HERITAGE' && (
          <section
            aria-label="Cultural Heritage & Future Discovery"
            className="pointer-events-auto flex flex-col gap-2 [@media(max-height:540px)]:gap-1"
          >
            <div className="px-4 sm:px-8 lg:px-12 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#EFB342] text-shadow-world">
                  Cultural Context · {activeHeritage.status}
                </p>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl lg:text-3xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight text-shadow-world truncate">
                  Courtyard Roots &amp; Upcoming Traditions
                </h2>
              </div>
              <span className="hidden md:inline text-xs text-[#F5ECDD]/78 text-shadow-world">
                Swipe, drag, or use ← → keys
              </span>
            </div>

            <HorizontalCarousel
              ariaLabel="Heritage Discovery"
              itemCount={HERITAGE_CARDS.length}
              activeIndex={heritageIndex}
              itemLabels={HERITAGE_CARDS.map((h) => h.title)}
              onActiveIndexChange={setHeritageIndex}
            >
              {HERITAGE_CARDS.map((card, idx) => {
                const isSelected = idx === heritageIndex;
                return (
                  <div
                    key={card.id}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    onClick={() => setHeritageIndex(idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setHeritageIndex(idx);
                      }
                    }}
                    className={`group relative snap-center shrink-0 w-[276px] sm:w-[332px] lg:w-[368px] h-[226px] sm:h-[272px] lg:h-[298px] [@media(max-height:540px)]:w-[258px] [@media(max-height:540px)]:h-[168px] rounded-2xl overflow-hidden border text-left transition-all duration-200 cursor-pointer flex flex-col justify-end ${UI_CONTROL.focusRing} ${
                      isSelected
                        ? 'border-[#EFB342] ring-1 ring-[#EFB342]/70 shadow-[0_20px_40px_-12px_rgba(239,179,66,0.4)] -translate-y-1.5 scale-[1.02]'
                        : 'border-[#F5ECDD]/16 opacity-80 scale-[0.98] hover:opacity-100 hover:border-[#F5ECDD]/35'
                    }`}
                  >
                    <div className="absolute inset-0 bg-gradient-to-br from-[#23362D] to-[#141E19]">
                      <img
                        src={card.image}
                        alt={card.title}
                        loading={idx < 3 ? 'eager' : 'lazy'}
                        referrerPolicy="no-referrer"
                        draggable={false}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      />
                    </div>

                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#0D1612] via-[#121D18]/65 to-black/20"
                    />

                    <div className="absolute top-3 left-3.5 right-3.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#EFB342] text-shadow-world truncate">
                        {card.kicker}
                      </span>
                      <span className="text-[11px] font-semibold text-[#A7C29B] text-shadow-world shrink-0">
                        {card.status}
                      </span>
                    </div>

                    <div className="relative z-10 p-4 sm:p-5 [@media(max-height:540px)]:p-3.5 flex flex-col gap-1.5">
                      <h3 className="font-display font-extrabold text-lg sm:text-xl [@media(max-height:540px)]:text-base text-[#F5ECDD] leading-tight">
                        {card.title}
                      </h3>
                      <p className="text-xs text-[#F5ECDD]/82 leading-snug line-clamp-3 [@media(max-height:540px)]:line-clamp-2">
                        {card.description}
                      </p>
                      {card.rulesLink && isSelected && (
                        <div className="pt-1">
                          <Link
                            to="/how-to-play"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#EFB342] hover:text-[#F3BE58]"
                          >
                            <span>Read Gameplay Rules</span>
                            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      )}
                    </div>

                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 bottom-0 h-[3px] bg-[#EFB342]"
                      />
                    )}
                  </div>
                );
              })}
            </HorizontalCarousel>
          </section>
        )}
      </div>

      {/* CONTEXTUAL WORLD ACTION BAR */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pb-[max(4.4rem,calc(env(safe-area-inset-bottom)+3.8rem))] md:pb-4 [@media(max-height:540px)]:pb-[max(3.6rem,env(safe-area-inset-bottom))] md:[@media(max-height:540px)]:pb-2">
        <div className="rounded-2xl bg-[#121D18]/94 border border-[#F5ECDD]/14 px-3.5 sm:px-5 py-2.5 [@media(max-height:540px)]:py-2 flex items-center justify-between gap-3 shadow-2xl">
          {/* Left: Active Courtyard Summary */}
          <div className="min-w-0 flex items-center gap-3">
            <div className="hidden sm:flex w-9 h-9 [@media(max-height:540px)]:w-8 [@media(max-height:540px)]:h-8 rounded-xl bg-[#EFB342]/15 border border-[#EFB342]/35 items-center justify-center text-[#EFB342] shrink-0">
              {subView === 'HERITAGE' ? (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Compass className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-[#F5ECDD] truncate">
                <span className="truncate">{activePlaceSpec.name}</span>
                <span aria-hidden="true" className="text-[#F5ECDD]/30">
                  ·
                </span>
                <span className="text-[#EFB342] truncate">{activePlaceSpec.region}</span>
              </div>
              <div className={`text-[11px] text-[#F5ECDD]/78 truncate ${UI_TEXT.monoNum}`}>
                {activePlaceSpec.tag} · {activeVenueSpec.cowrieMultiplier.toFixed(1)}x Cowries ·{' '}
                {formatPeriodLabel(selectedPeriod)} · {activeWeatherOpt.label}
              </div>
            </div>
          </div>

          {/* Right: Explore Courtyard + Play Here */}
          <div className="flex items-center gap-2 shrink-0">
            {subView === 'HERITAGE' ? (
              <button
                type="button"
                onClick={() => setSubView('COURTYARDS')}
                className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-4 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
              >
                <Compass className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                <span>Courtyards</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onExploreWorld}
                className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-4 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
              >
                <Compass className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                <span className="hidden sm:inline">Explore Courtyard</span>
                <span className="sm:hidden">Explore</span>
              </button>
            )}

            <button
              type="button"
              onClick={onPlayHere}
              className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-4 sm:px-6 rounded-xl text-xs sm:text-sm whitespace-nowrap inline-flex items-center gap-2 ${UI_CONTROL.primaryPlay}`}
            >
              <Swords className="w-4 h-4 hidden sm:inline" aria-hidden="true" />
              <Play className="w-4 h-4 fill-current sm:hidden" aria-hidden="true" />
              <span>Play Here</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Compass,
  Eye,
  Footprints,
  Grid,
  MapPin,
  Play,
  Sliders,
  Sparkles,
  Sun,
  Swords,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TraditionalCourtPreviewMode } from '../../game/architecture/traditionalPreviewPreset';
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
import { WEATHER_MODE_OPTIONS, WEATHER_SPECS } from '../../game/weather';
import { getWorldPlaceImage } from '../../game/worldMedia';
import { CompoundCameraPreset } from '../UgandanCompoundViewport';
import { SegmentedControl, UI_BORDER, UI_CONTROL, UI_TEXT } from '../ui';
import { CourtyardCarousel } from './CourtyardCarousel';

import compoundBackdropImg from '../../assets/images/sonko_courtyard_backdrop_1794906695971.jpg';
import stoneEmblemImg from '../../assets/images/sonko_emblem_stone_1794906695885.jpg';
import ndereWorldImg from '../../assets/images/world_ndere_lanterns_1795599935013.jpg';
import launchBackdropImg from '../../assets/images/sonko_launch_backdrop_1795889128307.jpg';

export type WorldSubView = 'COURTYARDS' | 'EXPLORE' | 'HERITAGE';

type ExploreTrayMode = 'none' | 'places' | 'atmosphere';

interface HeritageEntry {
  id: string;
  indexLabel: string;
  shortTitle: string;
  kicker: string;
  basisLabel: string;
  title: string;
  lead: string;
  adaptationNoteLabel: string;
  adaptationNote: string;
  image: string;
  imageCaption: string;
  relatedPlaceId: WorldPlaceId;
  relatedPlaceLabel: string;
  rulesLink?: boolean;
  isUpcomingOrUnverified?: boolean;
}

interface WorldExperienceViewProps {
  subView: WorldSubView;
  onSubViewChange: (view: WorldSubView) => void;
  selectedPlace: WorldPlaceId;
  onSelectPlace: (place: WorldPlaceId) => void;
  selectedPeriod: PeriodPreset;
  onSelectPeriod: (period: PeriodPreset) => void;
  selectedWeatherMode: WeatherMode;
  onSelectWeatherMode: (weather: WeatherMode) => void;
  cameraPreset: CompoundCameraPreset;
  onSelectCamera: (cam: CompoundCameraPreset) => void;
  weatherLabel: string;
  muted: boolean;
  onToggleMute: () => void;
  progression: ProgressionData;
  traditionalPreviewMode: TraditionalCourtPreviewMode;
  onTraditionalPreviewModeChange: (mode: TraditionalCourtPreviewMode) => void;
  onOpenTraditionalSandbox?: () => void;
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

const SCENIC_VISTAS: Array<{ id: CompoundCameraPreset; label: string; note: string }> = [
  { id: 'lobby_world', label: 'Wide Yard', note: 'Overview of compound & court' },
  { id: 'courtyard', label: 'Court Focus', note: 'Packed murram & chalk grid' },
  { id: 'veranda', label: 'Veranda', note: 'View from the shaded porch' },
  { id: 'ground_low', label: 'Low Murram', note: 'Eye-level red earth angle' },
  { id: 'gate_path', label: 'Gate Trail', note: 'Compound entrance & lane' },
  { id: 'east_clearing', label: 'East Clearing', note: 'Surrounding trees & yard edge' },
  { id: 'terraced_hills', label: 'Terraced Hills', note: 'Elevated Uganda hills horizon' },
  { id: 'drone_vista', label: 'Drone Vista', note: 'High aerial look across the valley' },
];

const HERITAGE_ENTRIES: HeritageEntry[] = [
  {
    id: 'sonko_tradition',
    indexLabel: '01',
    shortTitle: 'The Game of Sonko',
    kicker: 'Playable Courtyard Practice · Digital Adaptation',
    basisLabel: 'Living Inspiration',
    title: 'The Game of Sonko',
    lead:
      'Drawn in white chalk on packed red laterite earth, courtyard hopscotch brings Ugandan schoolmates and neighborhood households together around steady aim, single-foot balance, and rhythmic turns.',
    adaptationNoteLabel: 'In SONKO',
    adaptationNote:
      'SONKO adapts traditional square-by-square stone tossing and hopping onto a 3D court with physical throw arcs, wind drift, and 5-square or 10-square layouts.',
    image: getWorldPlaceImage('primary_schoolyard'),
    imageCaption: 'Primary Schoolyard — chalk squares beside brick classrooms and mango shade',
    relatedPlaceId: 'primary_schoolyard',
    relatedPlaceLabel: 'Primary Schoolyard',
    rulesLink: true,
  },
  {
    id: 'ejjinja_stone',
    indexLabel: '02',
    shortTitle: 'Ejjinja (The Stone)',
    kicker: 'Tactile Practice · Creative Stone Craft',
    basisLabel: 'Traditional Object',
    title: 'Ejjinja — The River Stone',
    lead:
      'Every turn begins with choosing a flat stone—Ejjinja—that can land cleanly inside a chalk box without bouncing or rolling over the line.',
    adaptationNoteLabel: 'SONKO Interpretation',
    adaptationNote:
      'Players start with the classic Nile River Pebble and can unlock carved regional stones such as Kisii Soapstone, Entebbe Basalt, Cowrie-Inlaid Stone, and Royal Sunstone.',
    image: stoneEmblemImg,
    imageCaption: 'Carved river-stone emblem paired with warm red murram soil',
    relatedPlaceId: 'kampala_compound',
    relatedPlaceLabel: 'Village Compound',
    rulesLink: true,
  },
  {
    id: 'murram_chalk',
    indexLabel: '03',
    shortTitle: 'Murram & Stencils',
    kicker: 'Surface Craft · Environmental Physics',
    basisLabel: 'Playable World',
    title: 'Murram, Chalk & Court Stencils',
    lead:
      'The surface beneath the chalk shapes every match—from firm Kampala murram to damp rain puddles near market squares and soft shoreline sand near Lake Victoria.',
    adaptationNoteLabel: 'Creative Stencils',
    adaptationNote:
      'SONKO pairs live ground physics with four decorative House stencil patterns (Sunburst, Royal Drums, Basket Weave, and Crested Crown) drawn inside claimed squares.',
    image: compoundBackdropImg,
    imageCaption: 'Hand-drawn chalk court across swept red-earth murram',
    relatedPlaceId: 'trading_centre',
    relatedPlaceLabel: 'Trading Centre',
  },
  {
    id: 'house_ekizimbe',
    indexLabel: '04',
    shortTitle: 'Houses (Ekizimbe)',
    kicker: 'Match Mastery · Digital Ruleset',
    basisLabel: 'Gameplay Rule',
    title: 'Claiming a House (Ekizimbe)',
    lead:
      'After clearing a full run from Square 1 to Home and back, a player turns away from the grid and tosses the stone blindly over one shoulder to claim a House.',
    adaptationNoteLabel: 'Tactical Effect',
    adaptationNote:
      'In SONKO, owning an Ekizimbe lets you rest both feet on that square while opponents must leap cleanly over it—making stamina and lane spacing decisive in tight twilight rounds.',
    image: ndereWorldImg,
    imageCaption: 'Evening court lines lit by compound lanterns at Ndere Festival',
    relatedPlaceId: 'ndere_festival',
    relatedPlaceLabel: 'Ndere Festival',
    rulesLink: true,
  },
  {
    id: 'ugandan_courtyards',
    indexLabel: '05',
    shortTitle: 'Five Courtyards',
    kicker: 'Environmental Storytelling · Creative World',
    basisLabel: 'Artistic Setting',
    title: 'Five Ugandan Courtyards',
    lead:
      'SONKO connects five regional spaces—Village Compound, Primary Schoolyard, Entebbe Lakeside, Trading Centre, and Ndere Festival—each reflecting distinct daily light, foliage, and playing conditions.',
    adaptationNoteLabel: 'Design Transparency',
    adaptationNote:
      'These environments are artistic 3D interpretations created for atmosphere and gameplay variety rather than exact architectural reconstructions of specific historical locations.',
    image: getWorldPlaceImage('entebbe_lakeside'),
    imageCaption: 'Entebbe Lakeside — golden shoreline breeze and cushioned sand',
    relatedPlaceId: 'entebbe_lakeside',
    relatedPlaceLabel: 'Entebbe Lakeside',
  },
  {
    id: 'kisenda_archive',
    indexLabel: '06',
    shortTitle: 'Kisenda & Archive',
    kicker: 'Upcoming Mode · Unverified Notes',
    basisLabel: 'Future Research',
    title: 'Kisenda & Regional Field Archive',
    lead:
      'Space is reserved here for Kisenda, a planned future East African traditional game mode, as well as verified regional histories, naming notes, and cultural credits.',
    adaptationNoteLabel: 'Honest Status',
    adaptationNote:
      'Historical timelines, regional provenance claims, and Kisenda rulesets are not yet populated in this build and await verified cultural documentation.',
    image: launchBackdropImg,
    imageCaption: 'Preview space reserved for upcoming cultural research and Kisenda',
    relatedPlaceId: 'ndere_festival',
    relatedPlaceLabel: 'Ndere Festival',
    isUpcomingOrUnverified: true,
  },
];

function formatPeriodLabel(period: PeriodPreset): string {
  if (period === 'golden') return 'Golden Hour';
  if (period === 'auto') return 'Venue Auto';
  return period.charAt(0).toUpperCase() + period.slice(1);
}

export function WorldExperienceView({
  subView,
  onSubViewChange,
  selectedPlace,
  onSelectPlace,
  selectedPeriod,
  onSelectPeriod,
  selectedWeatherMode,
  onSelectWeatherMode,
  cameraPreset,
  onSelectCamera,
  weatherLabel,
  muted,
  onToggleMute,
  progression,
  traditionalPreviewMode,
  onTraditionalPreviewModeChange,
  onOpenTraditionalSandbox,
  onOpenAdvancedTools,
  onExploreWorld,
  onPlayHere,
}: WorldExperienceViewProps) {
  const [heritageIndex, setHeritageIndex] = useState(0);
  const [exploreTray, setExploreTray] = useState<ExploreTrayMode>('none');

  const activePlaceSpec = getPlaceSpec(selectedPlace);
  const activeVenueSpec = getVenueSpec(activePlaceSpec.venueId);
  const activeWeatherOpt = useMemo(
    () => WEATHER_MODE_OPTIONS.find((w) => w.id === selectedWeatherMode) ?? WEATHER_MODE_OPTIONS[0],
    [selectedWeatherMode]
  );
  const activeWeatherSummary = useMemo(() => {
    if (selectedWeatherMode === 'random') {
      return {
        label: activeWeatherOpt.label,
        description: activeWeatherOpt.hint,
      };
    }
    if (selectedWeatherMode !== 'auto') {
      return WEATHER_SPECS[selectedWeatherMode];
    }
    if (activePlaceSpec.venueId === 'entebbe_sand') return WEATHER_SPECS.breezy;
    if (activePlaceSpec.venueId === 'jinja_rain') return WEATHER_SPECS.light_rain;
    if (activePlaceSpec.venueId === 'ndere_night') return WEATHER_SPECS.misty_dew;
    return WEATHER_SPECS.clear;
  }, [selectedWeatherMode, activePlaceSpec.venueId, activeWeatherOpt.label, activeWeatherOpt.hint]);

  const activeVista = useMemo(
    () => SCENIC_VISTAS.find((v) => v.id === cameraPreset) ?? SCENIC_VISTAS[0],
    [cameraPreset]
  );

  const activeHeritage = HERITAGE_ENTRIES[heritageIndex] ?? HERITAGE_ENTRIES[0];

  const handleChangeSubView = (nextView: WorldSubView) => {
    if (subView === 'EXPLORE' && nextView !== 'EXPLORE' && cameraPreset !== 'lobby_world') {
      onSelectCamera('lobby_world');
    }
    if (nextView !== 'EXPLORE') {
      setExploreTray('none');
    }
    onSubViewChange(nextView);
  };

  const handleToggleTray = (mode: Exclude<ExploreTrayMode, 'none'>) => {
    setExploreTray((prev) => (prev === mode ? 'none' : mode));
  };

  const handlePreviewHeritagePlace = (placeId: WorldPlaceId) => {
    onSelectPlace(placeId);
    onSubViewChange('EXPLORE');
    onSelectCamera('lobby_world');
  };

  const stepHeritage = (delta: number) => {
    setHeritageIndex((prev) => {
      const next = prev + delta;
      if (next < 0) return HERITAGE_ENTRIES.length - 1;
      if (next >= HERITAGE_ENTRIES.length) return 0;
      return next;
    });
  };

  return (
    <div className="relative flex-1 flex flex-col justify-between overflow-hidden pointer-events-none">
      {/* Subtle Feathered Edge Scrims — Keeps live 3D environment unobstructed, especially in Explore */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 top-0 -z-10 transition-opacity duration-300 ${
          subView === 'EXPLORE' ? 'h-28 opacity-85' : 'h-36 opacity-100'
        }`}
        style={{
          background:
            'linear-gradient(180deg, rgba(16,25,21,0.78) 0%, rgba(16,25,21,0.32) 60%, rgba(16,25,21,0) 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed inset-x-0 bottom-0 -z-10 transition-all duration-300 ${
          subView === 'EXPLORE' ? 'h-[34vh]' : 'h-[58vh]'
        }`}
        style={{
          background:
            subView === 'EXPLORE'
              ? 'linear-gradient(0deg, rgba(13,21,17,0.88) 0%, rgba(18,29,24,0.42) 55%, rgba(18,29,24,0) 100%)'
              : 'linear-gradient(0deg, rgba(13,21,17,0.94) 0%, rgba(18,29,24,0.68) 55%, rgba(18,29,24,0) 100%)',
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
                onClick={() => handleChangeSubView(id)}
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
      <div
        className={`flex-1 flex flex-col pb-2 [@media(max-height:540px)]:pb-1 min-h-0 ${
          subView === 'EXPLORE' ? 'justify-between pt-2 sm:pt-3' : 'justify-end'
        }`}
      >
        {/* 1. COURTYARDS — DISCOVER (Phase 02B Carousel Preserved) */}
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

        {/* 2. EXPLORE — EXPERIENCE THE 3D ENVIRONMENT (Unobstructed Scenic HUD) */}
        {subView === 'EXPLORE' && (
          <>
            {/* Upper-left minimal scenic atmosphere caption — center 3D scene stays wide open */}
            <div className="px-4 sm:px-8 lg:px-12 flex items-start justify-between gap-4">
              <div className="pointer-events-auto max-w-md rounded-2xl bg-[#121D18]/78 border border-[#F5ECDD]/12 px-4 py-3 [@media(max-height:540px)]:py-2 shadow-xl">
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#EFB342]">
                  {activePlaceSpec.region} · {activeVenueSpec.mechanicTag}
                </p>
                <h2 className="mt-0.5 font-display font-extrabold text-lg sm:text-xl [@media(max-height:540px)]:text-base text-[#F5ECDD] tracking-tight leading-tight">
                  {activePlaceSpec.name}
                </h2>
                <p className="mt-1 text-xs text-[#F5ECDD]/82 leading-snug [@media(max-height:540px)]:hidden">
                  {activePlaceSpec.description}
                </p>
                <p className="mt-1.5 text-[11px] text-[#A7C29B] leading-snug">
                  {formatPeriodLabel(selectedPeriod)} · {activeWeatherSummary.label} ({activeWeatherSummary.description})
                </p>
              </div>

              {/* Compact Audio & Framing utilities on right side without blocking yard */}
              <div className="pointer-events-auto hidden md:flex items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  title="Toggle game sound effects"
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl bg-[#121D18]/85 border border-[#F5ECDD]/14 text-xs font-semibold text-[#F5ECDD]/88 hover:text-[#F5ECDD] hover:border-[#F5ECDD]/30 inline-flex items-center gap-1.5 transition-colors cursor-pointer ${UI_CONTROL.focusRing}`}
                >
                  {muted ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#B96D47]" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#A7C29B]" aria-hidden="true" />
                  )}
                  <span>{muted ? 'Sound Off' : 'Sound On'}</span>
                </button>
              </div>
            </div>

            {/* Lower-edge slim scenic dock — toggles keep 3D environment visible */}
            <section
              aria-label="Scenic Viewpoints and Courtyard Atmosphere"
              className="pointer-events-auto px-4 sm:px-8 lg:px-12 flex flex-col gap-2"
            >
              {/* Expandable slim drawer (Courtyard Switcher OR Time/Weather) */}
              {exploreTray === 'places' && (
                <div
                  role="region"
                  aria-label="Switch Courtyard"
                  className="rounded-xl bg-[#121D18]/92 border border-[#F5ECDD]/14 px-3.5 py-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar shadow-xl"
                >
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342] whitespace-nowrap shrink-0 pr-1">
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Courtyards</span>
                  </span>
                  {WORLD_PLACES.map((pl) => {
                    const active = pl.id === selectedPlace;
                    return (
                      <button
                        key={pl.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectPlace(pl.id)}
                        className={`min-h-[32px] px-3 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                          active
                            ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                            : 'bg-black/30 border-[#F5ECDD]/14 text-[#F5ECDD]/85 hover:text-[#F5ECDD] hover:border-[#F5ECDD]/30'
                        }`}
                      >
                        {pl.shortName}
                      </button>
                    );
                  })}
                </div>
              )}

              {exploreTray === 'atmosphere' && (
                <div
                  role="region"
                  aria-label="Time of Day and Weather Preview"
                  className="rounded-xl bg-[#121D18]/92 border border-[#F5ECDD]/14 px-3.5 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 shadow-xl"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342] shrink-0">
                      <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Daylight</span>
                    </span>
                    <SegmentedControl
                      options={PERIOD_OPTIONS}
                      value={selectedPeriod}
                      onChange={onSelectPeriod}
                      ariaLabel="Time of Day"
                      variant="light"
                      size="sm"
                      containerClassName="grid-cols-5"
                      buttonClassName="px-2 text-[11px]"
                    />
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300 shrink-0">
                      <CloudRain className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Weather</span>
                    </span>
                    {WEATHER_MODE_OPTIONS.map((opt) => {
                      const active = selectedWeatherMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          title={opt.hint}
                          aria-pressed={active}
                          onClick={() => onSelectWeatherMode(opt.id)}
                          className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                            active
                              ? 'bg-sky-300 border-sky-200 text-[#071520]'
                              : 'bg-black/30 border-[#F5ECDD]/14 text-[#F5ECDD]/82 hover:text-[#F5ECDD]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                    {(selectedPeriod !== 'auto' || selectedWeatherMode !== 'auto') && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectPeriod('auto');
                          onSelectWeatherMode('auto');
                        }}
                        className={`px-2.5 py-1 text-[11px] font-semibold text-[#EFB342] hover:underline whitespace-nowrap shrink-0 cursor-pointer ${UI_CONTROL.focusRing}`}
                      >
                        Reset Auto
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Isolated Traditional 9-Class X-Court Preview Tray (Village Compound Only) */}
              {selectedPlace === 'kampala_compound' && traditionalPreviewMode !== 'off' && (
                <div
                  role="region"
                  aria-label="Traditional SONKO X-Court Isolated Preview"
                  className="rounded-xl bg-[#121D18]/94 border border-[#EFB342]/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-xl"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342]">
                      <Grid className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Traditional 9-Class X-Court Preview</span>
                    </span>
                    <span className="text-[11px] text-[#F5ECDD]/78">
                      P1–P7 &amp; S1–S2 · Polygon X · Foundation Only (Non-Launchable)
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      aria-pressed={traditionalPreviewMode === 'clean'}
                      onClick={() => onTraditionalPreviewModeChange('clean')}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${UI_CONTROL.focusRing} ${
                        traditionalPreviewMode === 'clean'
                          ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                          : 'bg-black/30 border-[#F5ECDD]/16 text-[#F5ECDD]/85 hover:text-[#F5ECDD]'
                      }`}
                    >
                      Clean Chalk Court
                    </button>
                    <button
                      type="button"
                      aria-pressed={traditionalPreviewMode === 'sample_features'}
                      onClick={() => onTraditionalPreviewModeChange('sample_features')}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${UI_CONTROL.focusRing} ${
                        traditionalPreviewMode === 'sample_features'
                          ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                          : 'bg-black/30 border-[#F5ECDD]/16 text-[#F5ECDD]/85 hover:text-[#F5ECDD]'
                      }`}
                    >
                      Houses &amp; Kiiyambi Sample
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectCamera('overhead')}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg border border-[#F5ECDD]/16 bg-black/30 text-[11px] font-semibold text-[#F5ECDD]/88 hover:text-[#F5ECDD] cursor-pointer transition-colors ${UI_CONTROL.focusRing}`}
                    >
                      Overhead View
                    </button>
                    {onOpenTraditionalSandbox && (
                      <button
                        type="button"
                        onClick={onOpenTraditionalSandbox}
                        className={`min-h-[30px] px-2.5 py-1 rounded-lg border border-emerald-400/50 bg-emerald-500/20 hover:bg-emerald-500/30 text-[11px] font-bold text-emerald-100 cursor-pointer transition-colors ${UI_CONTROL.focusRing}`}
                      >
                        Test Ordinary Play (Dev)
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onTraditionalPreviewModeChange('off')}
                      className={`min-h-[30px] px-2.5 py-1 rounded-lg border border-[#F5ECDD]/16 bg-white/[0.06] text-[11px] font-semibold text-[#F5ECDD]/85 hover:text-[#F5ECDD] cursor-pointer transition-colors ${UI_CONTROL.focusRing}`}
                    >
                      Exit Preview
                    </button>
                  </div>
                </div>
              )}

              {/* Primary slim scenic strip: Camera Vistas + Quick Toggles */}
              <div className="rounded-2xl bg-[#121D18]/88 border border-[#F5ECDD]/14 px-3 py-2 [@media(max-height:540px)]:py-1.5 flex items-center justify-between gap-2 shadow-xl">
                <div
                  role="group"
                  aria-label="Scenic Camera Presets"
                  className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1 min-w-0"
                >
                  <span className="inline-flex items-center gap-1.5 px-1.5 text-[11px] font-bold uppercase tracking-wider text-[#EFB342] whitespace-nowrap shrink-0">
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Vistas</span>
                  </span>
                  {SCENIC_VISTAS.map((vista) => {
                    const active = cameraPreset === vista.id;
                    return (
                      <button
                        key={vista.id}
                        type="button"
                        title={vista.note}
                        aria-pressed={active}
                        onClick={() => onSelectCamera(vista.id)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                          active
                            ? 'bg-[#EFB342]/20 border-[#EFB342] text-[#F5ECDD]'
                            : 'bg-black/25 border-[#F5ECDD]/12 text-[#F5ECDD]/80 hover:text-[#F5ECDD] hover:bg-white/[0.06]'
                        }`}
                      >
                        {vista.label}
                      </button>
                    );
                  })}
                </div>

                {/* Compact secondary toggles */}
                <div className="flex items-center gap-1.5 shrink-0 border-l border-[#F5ECDD]/12 pl-2">
                  {selectedPlace === 'kampala_compound' && (
                    <button
                      type="button"
                      aria-pressed={traditionalPreviewMode !== 'off'}
                      onClick={() => {
                        if (traditionalPreviewMode === 'off') {
                          onTraditionalPreviewModeChange('clean');
                          onSelectCamera('courtyard');
                        } else {
                          onTraditionalPreviewModeChange('off');
                        }
                      }}
                      title="Inspect Traditional 9-Class X-Court geometry on Village Compound"
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${UI_CONTROL.focusRing} ${
                        traditionalPreviewMode !== 'off'
                          ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                          : 'bg-white/[0.05] border-[#F5ECDD]/14 text-[#F5ECDD]/88 hover:bg-white/[0.1]'
                      }`}
                    >
                      <Grid className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden md:inline">Traditional X-Court</span>
                    </button>
                  )}

                  <button
                    type="button"
                    aria-expanded={exploreTray === 'places'}
                    onClick={() => handleToggleTray('places')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${UI_CONTROL.focusRing} ${
                      exploreTray === 'places'
                        ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                        : 'bg-white/[0.05] border-[#F5ECDD]/14 text-[#F5ECDD]/88 hover:bg-white/[0.1]'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden md:inline">Switch Yard</span>
                  </button>

                  <button
                    type="button"
                    aria-expanded={exploreTray === 'atmosphere'}
                    onClick={() => handleToggleTray('atmosphere')}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${UI_CONTROL.focusRing} ${
                      exploreTray === 'atmosphere'
                        ? 'bg-[#EFB342] border-[#EFB342] text-[#18251F]'
                        : 'bg-white/[0.05] border-[#F5ECDD]/14 text-[#F5ECDD]/88 hover:bg-white/[0.1]'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden md:inline">Sky &amp; Weather</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenAdvancedTools}
                    title="Courtyard Camera Framing"
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${UI_CONTROL.secondaryAction}`}
                  >
                    <Sliders className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                    <span className="hidden lg:inline">Framing</span>
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {/* 3. HERITAGE — EDITORIAL CULTURAL DISCOVERY SPREAD */}
        {subView === 'HERITAGE' && (
          <section
            aria-label="Cultural Heritage & Courtyard Stories"
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') {
                e.preventDefault();
                stepHeritage(1);
              } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                stepHeritage(-1);
              }
            }}
            className="pointer-events-auto px-4 sm:px-8 lg:px-12 flex flex-col gap-2.5 [@media(max-height:540px)]:gap-1.5 min-h-0"
          >
            {/* Chapter index rail — editorial index rather than a card carousel */}
            <div className="flex items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="Heritage Chapters"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1 min-w-0"
              >
                {HERITAGE_ENTRIES.map((entry, idx) => {
                  const active = idx === heritageIndex;
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setHeritageIndex(idx)}
                      className={`min-h-[34px] [@media(max-height:540px)]:min-h-[30px] px-3 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${UI_CONTROL.focusRing} ${
                        active
                          ? 'bg-[#EFB342]/18 border-[#EFB342] text-[#F5ECDD]'
                          : 'bg-[#121D18]/80 border-[#F5ECDD]/12 text-[#F5ECDD]/72 hover:text-[#F5ECDD] hover:border-[#F5ECDD]/28'
                      }`}
                    >
                      <span className={`${UI_TEXT.monoNum} text-[11px] font-bold text-[#EFB342]`}>
                        {entry.indexLabel}
                      </span>
                      <span>{entry.shortTitle}</span>
                    </button>
                  );
                })}
              </div>

              <span className={`hidden lg:inline text-xs text-[#F5ECDD]/70 shrink-0 ${UI_TEXT.monoNum}`}>
                Use ← → keys or select a chapter
              </span>
            </div>

            {/* Editorial two-column spread */}
            <article className="rounded-2xl bg-[#121D18]/94 border border-[#F5ECDD]/14 shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
              {/* Left Visual Plate */}
              <div className="relative md:col-span-5 h-36 sm:h-44 md:h-[268px] [@media(max-height:540px)]:hidden bg-[#16231D]">
                <img
                  src={activeHeritage.image}
                  alt={activeHeritage.title}
                  draggable={false}
                  className="w-full h-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0E1713] via-[#0E1713]/35 to-transparent"
                />
                <div className="absolute bottom-3 left-4 right-4 flex flex-col gap-0.5">
                  <span className={`text-[11px] font-bold uppercase tracking-[0.14em] text-[#EFB342] ${UI_TEXT.monoNum}`}>
                    Chapter {activeHeritage.indexLabel} · {activeHeritage.basisLabel}
                  </span>
                  <p className="text-xs text-[#F5ECDD]/88 leading-snug line-clamp-2">
                    {activeHeritage.imageCaption}
                  </p>
                </div>
              </div>

              {/* Right Editorial Story Column */}
              <div className="md:col-span-7 p-4 sm:p-6 [@media(max-height:540px)]:p-3.5 flex flex-col justify-between gap-3">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#EFB342]">
                      {activeHeritage.kicker}
                    </span>
                    <span
                      className={`text-[11px] font-semibold ${
                        activeHeritage.isUpcomingOrUnverified ? 'text-amber-300/90' : 'text-[#A7C29B]'
                      }`}
                    >
                      {activeHeritage.basisLabel}
                    </span>
                  </div>

                  <h2 className="font-display font-extrabold text-xl sm:text-2xl [@media(max-height:540px)]:text-lg text-[#F5ECDD] tracking-tight leading-tight">
                    {activeHeritage.title}
                  </h2>

                  <p className="text-xs sm:text-sm text-[#F5ECDD]/88 leading-relaxed [@media(max-height:540px)]:line-clamp-2">
                    {activeHeritage.lead}
                  </p>

                  <div className="pt-2 border-t border-[#F5ECDD]/10">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#A7C29B] mb-0.5">
                      {activeHeritage.adaptationNoteLabel}
                    </p>
                    <p className="text-xs text-[#F5ECDD]/78 leading-relaxed [@media(max-height:540px)]:line-clamp-2">
                      {activeHeritage.adaptationNote}
                    </p>
                  </div>
                </div>

                {/* Contextual Links grounded in existing places & gameplay guide */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePreviewHeritagePlace(activeHeritage.relatedPlaceId)}
                      className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${UI_CONTROL.secondaryAction}`}
                    >
                      <Compass className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                      <span>Preview {activeHeritage.relatedPlaceLabel} in 3D</span>
                    </button>

                    {activeHeritage.rulesLink && (
                      <Link
                        to="/how-to-play"
                        className={`min-h-[34px] px-3 py-1.5 rounded-lg border border-[#F5ECDD]/14 text-xs font-semibold text-[#EFB342] hover:bg-white/[0.06] inline-flex items-center gap-1.5 transition-colors ${UI_CONTROL.focusRing}`}
                      >
                        <span>How to Play</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </Link>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      aria-label="Previous heritage chapter"
                      onClick={() => stepHeritage(-1)}
                      className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${UI_CONTROL.secondaryAction}`}
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next heritage chapter"
                      onClick={() => stepHeritage(1)}
                      className={`w-8 h-8 rounded-lg inline-flex items-center justify-center cursor-pointer ${UI_CONTROL.secondaryAction}`}
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          </section>
        )}
      </div>

      {/* CONTEXTUAL WORLD ACTION BAR */}
      <div className="pointer-events-auto px-4 sm:px-8 lg:px-12 pb-[max(4.4rem,calc(env(safe-area-inset-bottom)+3.8rem))] md:pb-4 [@media(max-height:540px)]:pb-[max(3.6rem,env(safe-area-inset-bottom))] md:[@media(max-height:540px)]:pb-2">
        <div className="rounded-2xl bg-[#121D18]/94 border border-[#F5ECDD]/14 px-3.5 sm:px-5 py-2.5 [@media(max-height:540px)]:py-2 flex items-center justify-between gap-3 shadow-2xl">
          {/* Left: Context Summary */}
          <div className="min-w-0 flex items-center gap-3">
            <div className="hidden sm:flex w-9 h-9 [@media(max-height:540px)]:w-8 [@media(max-height:540px)]:h-8 rounded-xl bg-[#EFB342]/15 border border-[#EFB342]/35 items-center justify-center text-[#EFB342] shrink-0">
              {subView === 'HERITAGE' ? (
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              ) : subView === 'EXPLORE' ? (
                <Eye className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Compass className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              {subView === 'HERITAGE' ? (
                <>
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-[#F5ECDD] truncate">
                    <span className="truncate">{activeHeritage.title}</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">{activeHeritage.basisLabel}</span>
                  </div>
                  <div className={`text-[11px] text-[#F5ECDD]/78 truncate ${UI_TEXT.monoNum}`}>
                    Chapter {activeHeritage.indexLabel} / 06 · Active Yard: {activePlaceSpec.shortName}
                  </div>
                </>
              ) : subView === 'EXPLORE' ? (
                <>
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold text-[#F5ECDD] truncate">
                    <span className="truncate">{activePlaceSpec.name}</span>
                    <span aria-hidden="true" className="text-[#F5ECDD]/30">
                      ·
                    </span>
                    <span className="text-[#EFB342] truncate">{activeVista.label}</span>
                  </div>
                  <div className={`text-[11px] text-[#F5ECDD]/78 truncate ${UI_TEXT.monoNum}`}>
                    {activePlaceSpec.tag} · {formatPeriodLabel(selectedPeriod)} · {activeWeatherOpt.label}
                  </div>
                </>
              ) : (
                <>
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
                </>
              )}
            </div>
          </div>

          {/* Right: Contextual World Navigation & Play Transition */}
          <div className="flex items-center gap-2 shrink-0">
            {subView === 'COURTYARDS' && (
              <button
                type="button"
                onClick={() => handleChangeSubView('EXPLORE')}
                className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-4 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
              >
                <Compass className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                <span className="hidden sm:inline">Explore Courtyard</span>
                <span className="sm:hidden">Explore</span>
              </button>
            )}

            {subView === 'EXPLORE' && (
              <>
                <button
                  type="button"
                  onClick={() => handleChangeSubView('COURTYARDS')}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  <span className="hidden sm:inline">Return to Courtyards</span>
                  <span className="sm:hidden">Courtyards</span>
                </button>
                <button
                  type="button"
                  onClick={onExploreWorld}
                  className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
                >
                  <Footprints className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                  <span className="hidden md:inline">Walk &amp; Drone Roam</span>
                  <span className="md:hidden">Roam</span>
                </button>
              </>
            )}

            {subView === 'HERITAGE' && (
              <button
                type="button"
                onClick={() => handleChangeSubView('COURTYARDS')}
                className={`min-h-[40px] [@media(max-height:540px)]:min-h-[34px] px-3 sm:px-4 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 ${UI_CONTROL.secondaryAction}`}
              >
                <Compass className="w-3.5 h-3.5 text-[#EFB342]" aria-hidden="true" />
                <span>Courtyards</span>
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

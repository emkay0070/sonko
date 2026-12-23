/**
 * Unified SONKO Library Catalog & Prototype Inspector View (BAF-01).
 *
 * Lives INSIDE the existing SONKO Library (`AssetManager.tsx`) — NOT a separate Asset Lab.
 * Consolidates:
 *   - Existing runtime registries (`HYBRID_CHARACTER_REGISTRY`, `NAMUKASA_OUTFITS`,
 *     `SONKO_AFRICAN_HAIRSTYLES`, procedural vegetation/architecture/props/materials)
 *   - Verified dev-only Blender Asset Factory prototypes (`/api/dev/blender-prototypes`)
 *   - Reusable `LibraryAssetPreview` (orbit/zoom, LOD0/LOD1 switch, side-by-side compare,
 *     wireframe, metric scale reference, 4 shared lighting presets, isolated Village Compound preview)
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Columns2,
  ExternalLink,
  Grid,
  Layers,
  RotateCcw,
  Ruler,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trees,
} from 'lucide-react';
import { Link } from '../router';
import {
  buildExistingRuntimeCatalogRecords,
  isValidVerifiedPrototype,
  LIBRARY_CATEGORIES,
  LibraryAssetCategory,
  LibraryAssetLodSpec,
  LibraryAssetRecord,
  REVIEW_STATUS_LABELS,
  SOURCE_LABELS,
} from '../game/libraryAssetRegistry';
import {
  STUDIO_LIGHTING_PRESET_LIST,
  type StudioLightingPresetId,
} from '../scene3d/studioLightingPresets';
import {
  Baf03CompoundAssetMap,
  COMPOUND_CAMERA_PRESETS,
  CompoundCameraPresetId,
  CompoundClearingPlacement,
  CompoundEnvironmentStats,
  CompoundFloraMode,
  InspectedModelStats,
  LibraryAssetPreview,
  LibraryStageMode,
} from './LibraryAssetPreview';

interface RejectedPrototypeEntry {
  assetDir: string;
  reason: string;
}

interface LibraryCatalogViewProps {
  initialAssetId?: string | null;
  onAssetSelect?: (assetId: string) => void;
  /** Optional count of uploaded files in /public/assets for subtle cross-tab hint. */
  uploadedFileCount?: number;
  onJumpToFiles?: () => void;
}

const CATALOG_CATEGORY_FILTERS: Array<{ id: 'all' | LibraryAssetCategory; label: string }> = [
  { id: 'all', label: 'All' },
  ...LIBRARY_CATEGORIES.filter((c) =>
    ['vegetation', 'architecture', 'characters', 'hairstyles', 'clothing', 'props', 'materials'].includes(
      c.id
    )
  ).map((c) => ({ id: c.id, label: c.shortLabel })),
];

function fmtBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function statusBadgeClasses(status: LibraryAssetRecord['reviewStatus']): string {
  switch (status) {
    case 'approved':
    case 'verified':
      return 'bg-emerald-950/90 text-emerald-200 border-emerald-400/35';
    case 'prototype':
      return 'bg-amber-950/90 text-amber-200 border-amber-400/45';
    case 'pending_review':
      return 'bg-sky-950/90 text-sky-200 border-sky-400/35';
    case 'rejected':
      return 'bg-red-950/90 text-red-200 border-red-400/40';
  }
}

export const LibraryCatalogView: React.FC<LibraryCatalogViewProps> = ({
  initialAssetId,
  onAssetSelect,
  uploadedFileCount = 0,
  onJumpToFiles,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | LibraryAssetCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [devPrototypes, setDevPrototypes] = useState<LibraryAssetRecord[]>([]);
  const [rejectedPrototypes, setRejectedPrototypes] = useState<RejectedPrototypeEntry[]>([]);
  const [devEndpointEnabled, setDevEndpointEnabled] = useState(false);

  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(initialAssetId ?? null);
  const [activeLodId, setActiveLodId] = useState<LibraryAssetLodSpec['id']>('lod0');
  const [compareSideBySide, setCompareSideBySide] = useState(false);
  const [lightingId, setLightingId] = useState<StudioLightingPresetId>('studio_neutral_dark');
  const [stageMode, setStageMode] = useState<LibraryStageMode>('studio');
  const [compoundFloraMode, setCompoundFloraMode] = useState<CompoundFloraMode>('baf03');
  const [compoundCameraPreset, setCompoundCameraPreset] = useState<CompoundCameraPresetId>('hero_34');
  const [wireframe, setWireframe] = useState(false);
  const [showScaleRef, setShowScaleRef] = useState(true);
  const [turntable, setTurntable] = useState(false);
  const [resetSignal, setResetSignal] = useState(0);

  const [primaryStats, setPrimaryStats] = useState<InspectedModelStats | null>(null);
  const [compareStats, setCompareStats] = useState<InspectedModelStats | null>(null);
  const [compoundStats, setCompoundStats] = useState<CompoundEnvironmentStats | null>(null);

  const runtimeRecords = useMemo(() => buildExistingRuntimeCatalogRecords(), []);

  // Load verified dev-only Blender prototypes (returns empty/disabled in production)
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch('/api/dev/blender-prototypes');
        if (!res.ok || !active) return;
        const data = (await res.json()) as {
          enabled?: boolean;
          prototypes?: unknown[];
          rejected?: RejectedPrototypeEntry[];
        };
        if (!active) return;
        setDevEndpointEnabled(Boolean(data.enabled));
        const valid = (data.prototypes ?? []).filter(isValidVerifiedPrototype);
        setDevPrototypes(valid);
        setRejectedPrototypes(Array.isArray(data.rejected) ? data.rejected : []);
      } catch {
        // Offline or prod static host: gracefully omit dev prototypes
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const allRecords = useMemo<LibraryAssetRecord[]>(() => {
    return [...devPrototypes, ...runtimeRecords];
  }, [devPrototypes, runtimeRecords]);

  // Honor initialAssetId or default cleanly to first GLB-backed record
  useEffect(() => {
    if (initialAssetId && allRecords.some((r) => r.id === initialAssetId)) {
      setSelectedAssetId(initialAssetId);
      return;
    }
    if (!selectedAssetId && allRecords.length > 0) {
      const firstGlb = allRecords.find((r) => r.lods.length > 0) ?? allRecords[0];
      setSelectedAssetId(firstGlb.id);
    }
  }, [allRecords, initialAssetId, selectedAssetId]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRecords.filter((rec) => {
      if (categoryFilter !== 'all' && rec.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        rec.name.toLowerCase().includes(q) ||
        rec.id.toLowerCase().includes(q) ||
        rec.category.toLowerCase().includes(q) ||
        rec.description.toLowerCase().includes(q) ||
        (rec.tags ?? []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [allRecords, categoryFilter, searchQuery]);

  const selectedAsset = useMemo(
    () => allRecords.find((r) => r.id === selectedAssetId) ?? filteredRecords[0] ?? null,
    [allRecords, filteredRecords, selectedAssetId]
  );

  // Sync active LOD when switching assets
  useEffect(() => {
    if (!selectedAsset || selectedAsset.lods.length === 0) {
      setCompareSideBySide(false);
      return;
    }
    if (!selectedAsset.lods.some((l) => l.id === activeLodId)) {
      setActiveLodId(selectedAsset.lods[0].id);
    }
    if (selectedAsset.lods.length < 2) {
      setCompareSideBySide(false);
    }
  }, [selectedAsset, activeLodId]);

  const primaryLod = useMemo(() => {
    if (!selectedAsset || selectedAsset.lods.length === 0) return null;
    if (compareSideBySide && selectedAsset.lods.length >= 2) {
      return selectedAsset.lods[0];
    }
    return selectedAsset.lods.find((l) => l.id === activeLodId) ?? selectedAsset.lods[0];
  }, [selectedAsset, activeLodId, compareSideBySide]);

  const compareLod = useMemo(() => {
    if (!compareSideBySide || !selectedAsset || selectedAsset.lods.length < 2) return null;
    return selectedAsset.lods[1];
  }, [selectedAsset, compareSideBySide]);

  const baf02ClearingPlacements = useMemo<CompoundClearingPlacement[]>(() => {
    const findUrl = (id: string) =>
      devPrototypes.find((p) => p.id === id)?.lods.find((l) => l.id === 'lod0')?.url ??
      devPrototypes.find((p) => p.id === id)?.lods[0]?.url;

    const specs: Array<{ id: string; label: string; x: number; z: number; rotY: number; scale: number }> = [
      { id: 'baf02_tropical_broadleaf', label: 'Broadleaf Shade Tree', x: -7.8, z: -2.0, rotY: 0.45, scale: 1.0 },
      { id: 'baf02_matooke_mature', label: 'Matooke Mature', x: -1.4, z: -2.6, rotY: 0.85, scale: 1.0 },
      { id: 'baf02_matooke_young', label: 'Matooke Young', x: -0.4, z: -1.3, rotY: 2.1, scale: 1.0 },
      { id: 'baf02_tropical_undergrowth', label: 'Undergrowth A', x: -2.6, z: -1.5, rotY: 0.2, scale: 1.15 },
      { id: 'baf02_tropical_undergrowth', label: 'Undergrowth B', x: -6.2, z: -0.4, rotY: 1.7, scale: 1.25 },
      { id: 'baf02_matooke_mature', label: 'Matooke Side Clump', x: -7.0, z: 4.5, rotY: -0.65, scale: 0.92 },
    ];

    const out: CompoundClearingPlacement[] = [];
    for (const s of specs) {
      const url = findUrl(s.id);
      if (url) out.push({ url, label: s.label, x: s.x, z: s.z, rotY: s.rotY, scale: s.scale });
    }
    return out;
  }, [devPrototypes]);

  const baf03Assets = useMemo<Baf03CompoundAssetMap>(() => {
    const map: Baf03CompoundAssetMap = {};
    for (const p of devPrototypes) {
      if (!p.id.startsWith('baf03_')) continue;
      const lod0 = p.lods.find((l) => l.id === 'lod0') ?? p.lods[0];
      if (!lod0) continue;
      map[p.id] = { url: lod0.url, bytes: lod0.optBytes ?? 0, label: p.name };
    }
    return map;
  }, [devPrototypes]);

  const hasBaf03 = Object.keys(baf03Assets).length > 0;

  const handleSelectAsset = (id: string) => {
    setSelectedAssetId(id);
    setPrimaryStats(null);
    setCompareStats(null);
    onAssetSelect?.(id);
  };

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[310px_1fr] bg-[#160C08]">
      {/* LEFT RAIL: Unified Category Filters + Catalog List */}
      <aside className="border-b lg:border-b-0 lg:border-r border-[#FAF3E8]/12 bg-[#120906] flex flex-col min-h-0 max-h-[42vh] lg:max-h-none">
        <div className="p-3 border-b border-[#FAF3E8]/10 flex flex-col gap-2">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#E5D3BE]/50 absolute left-2.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search catalog assets..."
              className="w-full bg-[#0C0604] border border-[#FAF3E8]/15 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#FAF3E8] outline-none placeholder:text-[#E5D3BE]/40 focus:border-amber-400/55"
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {CATALOG_CATEGORY_FILTERS.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D97706] border-amber-400 text-[#1A0B07] font-bold'
                      : 'bg-[#1B0F0A] border-[#FAF3E8]/10 text-[#E5D3BE]/80 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1.5">
          {filteredRecords.map((rec) => {
            const active = selectedAsset?.id === rec.id;
            return (
              <button
                key={rec.id}
                type="button"
                onClick={() => handleSelectAsset(rec.id)}
                className={`w-full text-left rounded-xl border p-2 transition-colors cursor-pointer flex items-center gap-2.5 ${
                  active
                    ? 'bg-[#2A170F] border-amber-400/80'
                    : 'bg-[#170C08] border-[#FAF3E8]/10 hover:border-amber-400/35 hover:bg-[#1F100B]'
                }`}
              >
                {/* Visual thumbnail frame (real Cycles PNG for BAF prototypes, clean icon tile otherwise) */}
                <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-[#23262B] border border-white/10 flex items-center justify-center">
                  {rec.thumbnailUrl ? (
                    <img
                      src={rec.thumbnailUrl}
                      alt={rec.name}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  ) : rec.category === 'vegetation' ? (
                    <Trees className="w-6 h-6 text-emerald-300/75" aria-hidden="true" />
                  ) : (
                    <Box className="w-5 h-5 text-amber-200/65" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1 flex flex-col gap-1">
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-xs font-semibold text-[#FAF3E8] leading-snug line-clamp-2">
                      {rec.name}
                    </span>
                    {rec.devOnly && (
                      <span className="shrink-0 px-1 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-[9px] font-mono font-bold text-amber-200 uppercase">
                        Dev
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 text-[10px]">
                    <span className="px-1.5 py-0.5 rounded bg-black/40 border border-white/10 text-[#E5D3BE]/80 uppercase font-mono">
                      {rec.category}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border font-medium ${statusBadgeClasses(
                        rec.reviewStatus
                      )}`}
                    >
                      {REVIEW_STATUS_LABELS[rec.reviewStatus]}
                    </span>
                    {rec.lods.length > 0 && (
                      <span className="text-amber-200/85 font-mono">
                        {rec.lods.length} {rec.lods.length === 1 ? 'LOD' : 'LODs'}
                      </span>
                    )}
                  </div>

                  <div className="text-[10px] text-[#E5D3BE]/60 truncate">
                    {SOURCE_LABELS[rec.source]}
                  </div>
                </div>
              </button>
            );
          })}

          {filteredRecords.length === 0 && (
            <div className="p-4 text-center text-xs text-[#E5D3BE]/55">
              No catalog entries match this filter.
            </div>
          )}

          {rejectedPrototypes.length > 0 && (
            <div className="mt-2 p-2.5 rounded-lg bg-red-950/40 border border-red-400/30 text-[10px] text-red-200 flex flex-col gap-1">
              <div className="font-semibold flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>Rejected Incomplete Exports ({rejectedPrototypes.length})</span>
              </div>
              {rejectedPrototypes.map((rej) => (
                <div key={rej.assetDir} className="text-red-200/80">
                  {rej.assetDir}: {rej.reason}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-2.5 border-t border-[#FAF3E8]/10 bg-[#170C08] flex items-center justify-between text-[10px] text-[#E5D3BE]/65">
          <span>
            {allRecords.length} catalog · {devEndpointEnabled ? `${devPrototypes.length} BAF dev` : 'Prod mode'}
          </span>
          {onJumpToFiles && (
            <button
              type="button"
              onClick={onJumpToFiles}
              className="text-amber-300 hover:underline font-medium cursor-pointer"
            >
              Files ({uploadedFileCount})
            </button>
          )}
        </div>
      </aside>

      {/* RIGHT STAGE: Interactive 3D Viewport + Provenance / Material Metrics */}
      <section className="flex flex-col min-h-0 overflow-y-auto">
        {!selectedAsset ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-2 text-[#E5D3BE]/60">
            <Box className="w-10 h-10 text-amber-300/40" aria-hidden="true" />
            <span className="text-sm font-medium">Select an asset from the SONKO Library catalog</span>
          </div>
        ) : (
          <div className="flex flex-col gap-3 p-3.5 sm:p-4">
            {/* Asset Header */}
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-bold text-base sm:text-lg text-[#FAF3E8]">
                    {selectedAsset.name}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${statusBadgeClasses(
                      selectedAsset.reviewStatus
                    )}`}
                  >
                    {REVIEW_STATUS_LABELS[selectedAsset.reviewStatus]}
                  </span>
                  {selectedAsset.devOnly && (
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-[10px] font-mono text-amber-200">
                      Excluded from Prod/Android
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#E5D3BE]/75 mt-0.5 max-w-3xl leading-relaxed">
                  {selectedAsset.description}
                </p>
              </div>

              {selectedAsset.studioRoute && (
                <Link
                  to={selectedAsset.studioRoute}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D97706] hover:bg-[#EA8A1A] text-[#1A0B07] text-xs font-bold whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open in Character Studio</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </Link>
              )}
            </div>

            {/* Interactive 3D Viewport (GLB-backed OR live read-only procedural vegetation) */}
            {primaryLod || selectedAsset.proceduralPreviewId ? (
              <div className="flex flex-col gap-2">
                {/* Inspection Toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-[#1D100A] border border-[#FAF3E8]/12">
                  {/* LOD + Compare Controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!compareSideBySide && primaryLod &&
                      selectedAsset.lods.map((lod) => {
                        const active = primaryLod.id === lod.id;
                        return (
                          <button
                            key={lod.id}
                            type="button"
                            onClick={() => setActiveLodId(lod.id)}
                            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                              active
                                ? 'bg-[#D97706] border-amber-400 text-[#1A0B07]'
                                : 'bg-[#120906] border-[#FAF3E8]/15 text-[#E5D3BE]/85 hover:text-white'
                            }`}
                          >
                            {lod.label} · {lod.triangles.toLocaleString()} tris
                          </button>
                        );
                      })}
                    {!primaryLod && selectedAsset.proceduralPreviewId && (
                      <span className="px-2.5 py-1 rounded-md text-[11px] font-semibold border bg-emerald-950/70 border-emerald-400/40 text-emerald-200">
                        Live Procedural (Read-Only)
                      </span>
                    )}

                    {selectedAsset.lods.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => setCompareSideBySide((v) => !v)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                          compareSideBySide
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                            : 'bg-[#120906] border-[#FAF3E8]/15 text-[#E5D3BE]/85 hover:text-white'
                        }`}
                      >
                        <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Compare LODs</span>
                      </button>
                    )}
                  </div>

                  {/* Stage & Display Controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex rounded-md bg-[#120906] border border-[#FAF3E8]/15 p-0.5">
                      <button
                        type="button"
                        onClick={() => setStageMode('studio')}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                          stageMode === 'studio'
                            ? 'bg-[#D97706] text-[#1A0B07] font-bold'
                            : 'text-[#E5D3BE]/80 hover:text-white'
                        }`}
                      >
                        Studio
                      </button>
                      <button
                        type="button"
                        onClick={() => setStageMode('compound')}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                          stageMode === 'compound'
                            ? 'bg-emerald-500/80 text-[#0B1710] font-bold'
                            : 'text-[#E5D3BE]/80 hover:text-white'
                        }`}
                      >
                        <Trees className="w-3 h-3" aria-hidden="true" />
                        <span>Village Compound</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setWireframe((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border cursor-pointer ${
                        wireframe
                          ? 'bg-[#D97706] border-amber-400 text-[#1A0B07] font-bold'
                          : 'bg-[#120906] border-[#FAF3E8]/15 text-[#E5D3BE]/85'
                      }`}
                    >
                      <Grid className="w-3 h-3" aria-hidden="true" />
                      <span>Wireframe</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowScaleRef((v) => !v)}
                      title="Toggle metric grid & 1.31m human reference bar"
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border cursor-pointer ${
                        showScaleRef
                          ? 'bg-[#D97706] border-amber-400 text-[#1A0B07] font-bold'
                          : 'bg-[#120906] border-[#FAF3E8]/15 text-[#E5D3BE]/85'
                      }`}
                    >
                      <Ruler className="w-3 h-3" aria-hidden="true" />
                      <span>Scale</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTurntable((v) => !v)}
                      disabled={compareSideBySide}
                      className={`px-2 py-1 rounded-md text-[11px] border cursor-pointer disabled:opacity-45 ${
                        turntable && !compareSideBySide
                          ? 'bg-[#D97706] border-amber-400 text-[#1A0B07] font-bold'
                          : 'bg-[#120906] border-[#FAF3E8]/15 text-[#E5D3BE]/85'
                      }`}
                    >
                      Spin
                    </button>

                    <button
                      type="button"
                      onClick={() => setResetSignal((n) => n + 1)}
                      title="Reset camera framing"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border bg-[#120906] border-[#FAF3E8]/15 text-[#E5D3BE] hover:text-white cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>
                </div>

                {/* Lighting Presets Row */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-[#E5D3BE]/65 mr-1">
                    <Sun className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                    <span>Lighting:</span>
                  </span>
                  {STUDIO_LIGHTING_PRESET_LIST.map((preset) => {
                    const active = lightingId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setLightingId(preset.id)}
                        className={`px-2.5 py-1 rounded-md border font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#FAF3E8] border-[#FAF3E8] text-[#1A0B07] font-bold'
                            : 'bg-[#1A0E09] border-[#FAF3E8]/15 text-[#E5D3BE]/85 hover:text-white'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                  {stageMode === 'compound' && (
                    <div className="ml-auto inline-flex items-center gap-1 rounded-md bg-[#120906] border border-emerald-400/35 p-0.5">
                      <span className="px-1.5 text-[10px] text-[#E5D3BE]/70">Scene:</span>
                      <button
                        type="button"
                        onClick={() => setCompoundFloraMode('existing')}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          compoundFloraMode === 'existing'
                            ? 'bg-[#FAF3E8] text-[#1A0B07]'
                            : 'text-[#E5D3BE]/80 hover:text-white'
                        }`}
                      >
                        Existing
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompoundFloraMode('baf02')}
                        disabled={baf02ClearingPlacements.length === 0}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer disabled:opacity-40 ${
                          compoundFloraMode === 'baf02'
                            ? 'bg-emerald-500 text-[#0B1710]'
                            : 'text-[#E5D3BE]/80 hover:text-white'
                        }`}
                      >
                        BAF-02
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompoundFloraMode('baf03')}
                        disabled={!hasBaf03}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer disabled:opacity-40 ${
                          compoundFloraMode === 'baf03'
                            ? 'bg-[#D97706] text-[#1A0B07]'
                            : 'text-[#E5D3BE]/80 hover:text-white'
                        }`}
                      >
                        BAF-03
                      </button>
                    </div>
                  )}
                </div>

                {/* Consistent Compound Camera Viewpoints */}
                {stageMode === 'compound' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-[#E5D3BE]/65 mr-1">Viewpoint:</span>
                    {COMPOUND_CAMERA_PRESETS.map((cam) => {
                      const active = compoundCameraPreset === cam.id;
                      return (
                        <button
                          key={cam.id}
                          type="button"
                          onClick={() => setCompoundCameraPreset(cam.id)}
                          className={`px-2.5 py-1 rounded-md border font-medium cursor-pointer transition-colors ${
                            active
                              ? 'bg-emerald-500/90 border-emerald-300 text-[#0B1710] font-bold'
                              : 'bg-[#1A0E09] border-[#FAF3E8]/15 text-[#E5D3BE]/85 hover:text-white'
                          }`}
                        >
                          {cam.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Live Three.js Inspection Canvas */}
                <LibraryAssetPreview
                  primaryTarget={
                    primaryLod
                      ? {
                          url: primaryLod.url,
                          label: primaryLod.label,
                          nameHint: `${selectedAsset.id}_${primaryLod.id}.glb`,
                        }
                      : null
                  }
                  proceduralPreviewId={primaryLod ? null : selectedAsset.proceduralPreviewId ?? null}
                  compareTarget={
                    compareLod
                      ? {
                          url: compareLod.url,
                          label: compareLod.label,
                          nameHint: `${selectedAsset.id}_${compareLod.id}.glb`,
                        }
                      : null
                  }
                  lightingId={lightingId}
                  stageMode={stageMode}
                  compoundFloraMode={compoundFloraMode}
                  compoundCameraPreset={compoundCameraPreset}
                  baf02ClearingPlacements={baf02ClearingPlacements}
                  baf03Assets={baf03Assets}
                  wireframe={wireframe}
                  showScaleRef={showScaleRef}
                  turntable={turntable}
                  resetSignal={resetSignal}
                  className="h-[380px] sm:h-[460px] w-full rounded-xl border border-[#FAF3E8]/15"
                  onPrimaryStats={setPrimaryStats}
                  onCompareStats={setCompareStats}
                  onCompoundStats={setCompoundStats}
                />

                {/* Live Measured Environment Benchmark Totals (Compound Stage) */}
                {stageMode === 'compound' && compoundStats && (
                  <div className="rounded-xl bg-[#16100C] border border-emerald-400/25 p-3 flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-emerald-300">
                        Village Compound Benchmark Totals —{' '}
                        {compoundStats.activeMode === 'baf03'
                          ? 'Experimental (BAF-03)'
                          : compoundStats.activeMode === 'baf02'
                            ? 'Flora (BAF-02)'
                            : 'Existing (Procedural)'}
                      </span>
                      {compoundStats.isSoftwareGl && (
                        <span className="text-[10px] font-mono text-amber-200/90">
                          Software WebGL detected — GPU FPS unmeasured
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5 text-[11px]">
                      <div className="bg-[#0F0A07] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                        <div className="text-[10px] text-[#E5D3BE]/55">Rendered Tris</div>
                        <div className="font-mono font-semibold text-[#FAF3E8]">
                          {compoundStats.triangles.toLocaleString()}
                        </div>
                      </div>
                      <div className="bg-[#0F0A07] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                        <div className="text-[10px] text-[#E5D3BE]/55">Draw Calls</div>
                        <div className="font-mono font-semibold text-[#FAF3E8]">{compoundStats.drawCalls}</div>
                      </div>
                      <div className="bg-[#0F0A07] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                        <div className="text-[10px] text-[#E5D3BE]/55">Geometries</div>
                        <div className="font-mono font-semibold text-[#FAF3E8]">{compoundStats.geometries}</div>
                      </div>
                      <div className="bg-[#0F0A07] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                        <div className="text-[10px] text-[#E5D3BE]/55">Materials</div>
                        <div className="font-mono font-semibold text-[#FAF3E8]">{compoundStats.materials}</div>
                      </div>
                      <div className="bg-[#0F0A07] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                        <div className="text-[10px] text-[#E5D3BE]/55">Textures</div>
                        <div className="font-mono font-semibold text-[#FAF3E8]">{compoundStats.textures}</div>
                      </div>
                      <div className="bg-[#0F0A07] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                        <div className="text-[10px] text-[#E5D3BE]/55">GLB / Load</div>
                        <div className="font-mono font-semibold text-[#FAF3E8]">
                          {compoundStats.assetBytes > 0
                            ? `${fmtBytes(compoundStats.assetBytes)} · ${compoundStats.loadMs}ms`
                            : 'Procedural'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Live Geometry & Material Comparison Readout */}
                {primaryLod ? (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                  {[
                    { label: primaryLod.label, spec: primaryLod, live: primaryStats },
                    ...(compareLod ? [{ label: compareLod.label, spec: compareLod, live: compareStats }] : []),
                  ].map(({ label, spec, live }) => (
                    <div
                      key={spec.id}
                      className="rounded-xl bg-[#1A0E09] border border-[#FAF3E8]/12 p-3 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-amber-300 inline-flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{label}</span>
                        </span>
                        <span className="text-[10px] font-mono text-[#E5D3BE]/70">
                          {spec.rawBytes ? `${fmtBytes(spec.rawBytes)} raw → ` : ''}
                          {fmtBytes(spec.optBytes)} opt
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                        <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                          <div className="text-[10px] text-[#E5D3BE]/55">Triangles</div>
                          <div className="font-mono font-semibold text-[#FAF3E8]">
                            {(live?.triangles ?? spec.triangles).toLocaleString()}
                          </div>
                        </div>
                        <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                          <div className="text-[10px] text-[#E5D3BE]/55">Meshes</div>
                          <div className="font-mono font-semibold text-[#FAF3E8]">
                            {live?.meshes ?? spec.meshCount}
                          </div>
                        </div>
                        <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                          <div className="text-[10px] text-[#E5D3BE]/55">Materials</div>
                          <div className="font-mono font-semibold text-[#FAF3E8]">
                            {live?.materials ?? spec.materialCount}
                          </div>
                        </div>
                        <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                          <div className="text-[10px] text-[#E5D3BE]/55">Height / MinY</div>
                          <div className="font-mono text-[#FAF3E8]">
                            {(live?.height ?? spec.heightMeters ?? 0).toFixed(2)}m /{' '}
                            {(live?.minY ?? spec.minYMeters ?? 0).toFixed(2)}m
                          </div>
                        </div>
                      </div>

                      {/* Material Culling Audit */}
                      <div className="flex flex-wrap items-center gap-2 text-[10px] text-[#E5D3BE]/80">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-400/25 text-emerald-200 font-mono">
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                          Single-sided opaque: {live?.singleSidedCount ?? spec.singleSidedCount ?? '—'}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10 font-mono">
                          Double-sided: {live?.doubleSidedCount ?? spec.doubleSidedCount ?? '—'}
                          {(live?.doubleSidedNames ?? spec.doubleSidedNames)?.length
                            ? ` (${(live?.doubleSidedNames ?? spec.doubleSidedNames)?.join(', ')})`
                            : ''}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-black/40 border border-white/10 font-mono">
                          Alpha cutout: {live?.cutoutCount ?? spec.cutoutCount ?? 0}
                        </span>
                      </div>

                      {spec.textures.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#FAF3E8]/8">
                          {spec.textures.map((t) => (
                            <span
                              key={t.name}
                              className="px-2 py-0.5 rounded bg-[#110805] border border-[#FAF3E8]/10 text-[10px] font-mono text-[#E5D3BE]/80"
                            >
                              {t.name}: {t.width}×{t.height} {t.mime.replace('image/', '')} ({fmtBytes(t.bytes)})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                ) : primaryStats ? (
                  <div className="rounded-xl bg-[#1A0E09] border border-[#FAF3E8]/12 p-3 grid grid-cols-2 sm:grid-cols-5 gap-1.5 text-[11px]">
                    <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                      <div className="text-[10px] text-[#E5D3BE]/55">Triangles</div>
                      <div className="font-mono font-semibold text-[#FAF3E8]">{primaryStats.triangles.toLocaleString()}</div>
                    </div>
                    <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                      <div className="text-[10px] text-[#E5D3BE]/55">Meshes</div>
                      <div className="font-mono font-semibold text-[#FAF3E8]">{primaryStats.meshes}</div>
                    </div>
                    <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                      <div className="text-[10px] text-[#E5D3BE]/55">Materials</div>
                      <div className="font-mono font-semibold text-[#FAF3E8]">{primaryStats.materials}</div>
                    </div>
                    <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                      <div className="text-[10px] text-[#E5D3BE]/55">Double-sided</div>
                      <div className="font-mono font-semibold text-[#FAF3E8]">{primaryStats.doubleSidedCount}</div>
                    </div>
                    <div className="bg-[#110805] rounded-lg px-2 py-1.5 border border-[#FAF3E8]/8">
                      <div className="text-[10px] text-[#E5D3BE]/55">Height / MinY</div>
                      <div className="font-mono text-[#FAF3E8]">
                        {primaryStats.height.toFixed(2)}m / {primaryStats.minY.toFixed(2)}m
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              /* Non-GLB / Procedural Module Summary Card */
              <div className="rounded-xl border border-[#FAF3E8]/12 bg-[#1A0E09] p-5 flex flex-col gap-2">
                <div className="text-xs font-semibold text-amber-300 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Active Runtime Procedural Asset</span>
                </div>
                <p className="text-xs text-[#E5D3BE]/80 leading-relaxed">
                  Generated procedurally in TypeScript/Three.js at runtime rather than stored as a standalone GLB file.
                  Use the provenance card below or open Character Studio to inspect modular character assets live.
                </p>
                {selectedAsset.summaryMetrics?.maxTrisBudget && (
                  <div className="text-[11px] font-mono text-amber-200 mt-1">
                    Triangle budget: ≤ {selectedAsset.summaryMetrics.maxTrisBudget.toLocaleString()} tris
                  </div>
                )}
              </div>
            )}

            {/* Provenance, Source, License & Metadata Grid */}
            <div className="rounded-xl bg-[#1A0E09] border border-[#FAF3E8]/12 p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-[11px]">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#E5D3BE]/50">Asset ID</div>
                <div className="font-mono text-amber-200 break-all">{selectedAsset.id}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#E5D3BE]/50">Source</div>
                <div className="text-[#FAF3E8] font-medium">{SOURCE_LABELS[selectedAsset.source]}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#E5D3BE]/50">Category</div>
                <div className="text-[#FAF3E8] capitalize">{selectedAsset.category}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#E5D3BE]/50">Generation Method</div>
                <div className="text-[#E5D3BE]/90">{selectedAsset.generationMethod}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#E5D3BE]/50">Provenance</div>
                <div className="text-[#E5D3BE]/90 break-words">{selectedAsset.provenance}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#E5D3BE]/50">License</div>
                <div className="text-[#E5D3BE]/90">{selectedAsset.license}</div>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

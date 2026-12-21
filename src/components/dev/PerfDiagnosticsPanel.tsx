import React, { useEffect, useState } from 'react';
import {
  BENCHMARK_SCENARIOS,
  BenchmarkScenarioId,
  isPerfDiagnosticsEnabled,
  PerfLiveSnapshot,
  perfStore,
  setPerfDiagnosticsEnabled,
} from '../../scene3d/perfInstrumentation';

const POLL_INTERVAL_MS = 500;

/**
 * Developer-only, opt-in performance diagnostics overlay (PF-01B).
 * Disabled by default — enable via `?perf=1` or `localStorage.sonko_perf_overlay = '1'`.
 * Polls at 2 Hz to avoid per-frame React updates or gameplay interference.
 */
export function PerfDiagnosticsPanel() {
  const [enabled, setEnabled] = useState<boolean>(() => isPerfDiagnosticsEnabled());
  const [expanded, setExpanded] = useState(true);
  const [selectedScenario, setSelectedScenario] = useState<BenchmarkScenarioId>('home_courtyard');
  const [snapshot, setSnapshot] = useState<PerfLiveSnapshot | null>(() =>
    isPerfDiagnosticsEnabled() ? perfStore.getLiveSnapshot() : null
  );
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    setSnapshot(perfStore.getLiveSnapshot());
    const id = window.setInterval(() => {
      setSnapshot(perfStore.getLiveSnapshot());
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [enabled]);

  if (!enabled || !snapshot) {
    return null;
  }

  const activeScenarioSpec = BENCHMARK_SCENARIOS.find((s) => s.id === selectedScenario);
  const isRecording = snapshot.recordingScenarioId !== null;

  const handleToggleRecording = () => {
    if (isRecording) {
      perfStore.stopScenarioRecording();
    } else {
      perfStore.startScenarioRecording(selectedScenario);
    }
    setSnapshot(perfStore.getLiveSnapshot());
  };

  const handleExportJson = () => {
    const json = JSON.stringify(perfStore.buildExportReport(), null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sonko-perf-baseline-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopyJson = async () => {
    try {
      const json = JSON.stringify(perfStore.buildExportReport(), null, 2);
      await navigator.clipboard.writeText(json);
      setCopyStatus('Copied');
      window.setTimeout(() => setCopyStatus(null), 1800);
    } catch {
      setCopyStatus('Copy failed');
      window.setTimeout(() => setCopyStatus(null), 1800);
    }
  };

  const handleDisable = () => {
    if (isRecording) {
      perfStore.stopScenarioRecording();
    }
    setPerfDiagnosticsEnabled(false);
    setEnabled(false);
  };

  const fs = snapshot.frameStats;
  const r = snapshot.renderer;

  return (
    <div className="pointer-events-none fixed left-2 top-2 z-[90] font-mono text-[10px] leading-tight text-[#FAF3E8]">
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="pointer-events-auto rounded-lg border border-amber-400/50 bg-[#120A07]/90 px-2.5 py-1.5 font-semibold text-amber-300 shadow-lg hover:bg-[#1E100B]"
        >
          PERF {fs.sufficientSamples ? `${fs.avgFps.toFixed(0)} FPS` : `Sampling (${fs.sampleCount}/${fs.minSampleCount})`} · {r.calls} calls
        </button>
      ) : (
        <div className="pointer-events-auto w-[310px] max-w-[calc(100vw-16px)] max-h-[calc(100vh-16px)] overflow-y-auto rounded-xl border border-amber-400/40 bg-[#120A07]/92 p-2.5 shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1.5 mb-2">
            <div className="flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-full bg-amber-400" />
              <span className="font-bold text-amber-300 tracking-wide">SONKO PERF (PF-01B)</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="rounded border border-white/15 bg-white/5 px-1.5 py-0.5 hover:bg-white/15"
              >
                Min
              </button>
              <button
                type="button"
                onClick={handleDisable}
                className="rounded border border-red-400/30 bg-red-500/15 px-1.5 py-0.5 text-red-200 hover:bg-red-500/25"
              >
                Off
              </button>
            </div>
          </div>

          {/* Device */}
          <div className="mb-2 space-y-0.5 rounded bg-black/35 p-1.5">
            <div className="text-[9px] uppercase tracking-wider text-amber-200/80">Device / View</div>
            <div>
              {snapshot.viewport.width}x{snapshot.viewport.height} · DPR {snapshot.viewport.devicePixelRatio.toFixed(2)} (applied {r.appliedPixelRatio.toFixed(2)})
            </div>
            <div>
              SW-GL:{String(snapshot.deviceProfile.isSoftwareGl)} · Mobile:{String(snapshot.deviceProfile.isCompactMobile)} · Low:{String(snapshot.deviceProfile.isLowSpec)}
            </div>
            <div className="truncate text-[#E5D3BE]/75" title={snapshot.gpuRendererString}>
              GPU: {snapshot.gpuRendererString}
            </div>
          </div>

          {/* CPU / rAF Frame Pacing */}
          <div className="mb-2 space-y-0.5 rounded bg-black/35 p-1.5">
            <div className="text-[9px] uppercase tracking-wider text-amber-200/80">
              Frame Pacing (CPU / rAF Wall-Clock)
            </div>
            {fs.sufficientSamples ? (
              <div className="grid grid-cols-3 gap-1">
                <div>Cur: <span className="font-bold text-white">{fs.currentFps}</span></div>
                <div>Avg: <span className="font-bold text-white">{fs.avgFps}</span></div>
                <div>
                  1%L:{' '}
                  <span className="font-bold text-amber-300">
                    {fs.sufficientPercentileSamples ? fs.low1PercentFps : `${fs.sampleCount}/${fs.minPercentileSampleCount}`}
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-amber-200/90">
                Insufficient samples for FPS ({fs.sampleCount}/{fs.minSampleCount})
                {fs.droppedSamples > 0 ? ` · dropped >10s: ${fs.droppedSamples}` : ''}
              </div>
            )}
            {fs.sufficientPercentileSamples ? (
              <div className="grid grid-cols-3 gap-1 text-[#E5D3BE]/85">
                <div>p50: {fs.p50FrameMs}ms</div>
                <div>p95: {fs.p95FrameMs}ms</div>
                <div>p99: {fs.p99FrameMs}ms</div>
              </div>
            ) : (
              <div className="text-[#E5D3BE]/75">
                Percentiles pending ({fs.sampleCount}/{fs.minPercentileSampleCount} valid frames)
              </div>
            )}
            <div className="text-[#E5D3BE]/85">
              Max: {fs.maxFrameMs}ms · &gt;33ms: {fs.spikesOver33ms} · &gt;50ms: {fs.spikesOver50ms}
            </div>
            <div className="text-[#E5D3BE]/85">
              Stalls &gt;250ms: {fs.stallsOver250ms} · &gt;2s: {fs.longStallsOver2000ms} · Drop(&gt;10s): {fs.droppedSamples}
              {fs.longStallsOver2000ms > 0 ? ` (max ${fs.maxObservedDeltaMs}ms)` : ''}
            </div>
            <div className="text-[#E5D3BE]/85">
              Tick CPU: {fs.avgTickCpuMs}ms · Render CPU: {fs.avgRenderCpuMs}ms
            </div>
          </div>

          {/* Renderer Info */}
          <div className="mb-2 space-y-0.5 rounded bg-black/35 p-1.5">
            <div className="text-[9px] uppercase tracking-wider text-amber-200/80">
              Renderer Stats (renderer.info)
            </div>
            <div className="grid grid-cols-2 gap-1">
              <div>Calls: <span className="text-white">{r.calls}</span></div>
              <div>Tris: <span className="text-white">{r.triangles.toLocaleString()}</span></div>
              <div>Geos*: <span className="text-white">{r.geometries}</span></div>
              <div>Tex*: <span className="text-white">{r.textures}</span></div>
            </div>
            <div className="text-[9px] text-[#E5D3BE]/65">
              *Object counts only, not VRAM bytes. Place: {r.currentPlace}
            </div>
          </div>

          {/* Memory & Unavailable */}
          <div className="mb-2 space-y-0.5 rounded bg-black/35 p-1.5">
            <div className="text-[9px] uppercase tracking-wider text-amber-200/80">
              Memory &amp; GPU Timing
            </div>
            {snapshot.jsHeap.status === 'available' ? (
              <div>
                JS Heap**: {snapshot.jsHeap.usedMB} / {snapshot.jsHeap.totalMB} MB (lim {snapshot.jsHeap.limitMB} MB)
              </div>
            ) : (
              <div className="text-amber-200/80">JS Heap: unavailable</div>
            )}
            <div className="text-[#E5D3BE]/70">GPU Frame Time: unavailable</div>
            <div className="text-[#E5D3BE]/70">GPU VRAM Bytes: unavailable</div>
            <div className="text-[9px] text-[#E5D3BE]/60">
              **JS heap excludes WebGL VRAM, images, AudioBuffers &amp; native WebView memory.
            </div>
          </div>

          {/* Subsystems */}
          <div className="mb-2 space-y-0.5 rounded bg-black/35 p-1.5">
            <div className="text-[9px] uppercase tracking-wider text-amber-200/80">
              Subsystems (CPU EMA ms)
            </div>
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[#E5D3BE]/85">
              <div>Chars: {snapshot.subsystemsMs.avgCharUpdate}ms</div>
              <div>WorldEnv: {snapshot.subsystemsMs.avgWorldEnvUpdate}ms</div>
              <div>Court: {snapshot.subsystemsMs.avgCourtSync}ms</div>
              <div>Wind: {snapshot.subsystemsMs.avgWindUpdate}ms</div>
              <div>Particles: {snapshot.subsystemsMs.avgParticleUpdate}ms</div>
              <div>Camera: {snapshot.subsystemsMs.cameraControls}ms</div>
            </div>
          </div>

          {/* Lifecycle */}
          <div className="mb-2 space-y-0.5 rounded bg-black/35 p-1.5">
            <div className="text-[9px] uppercase tracking-wider text-amber-200/80">
              Lifecycle
            </div>
            <div className="text-[#E5D3BE]/85">
              Init: {snapshot.lifecycle.lastSceneInitMs ?? '—'}ms · 1st frame: {snapshot.lifecycle.timeToFirstFrameMs ?? '—'}ms · Ready: {snapshot.lifecycle.timeToReadyMs ?? '—'}ms
            </div>
            <div className="text-[#E5D3BE]/85">
              Mounts: {snapshot.lifecycle.sceneMountCount} · Disposes: {snapshot.lifecycle.sceneDisposeCount} · Transitions: {snapshot.transitions.length}
            </div>
          </div>

          {/* Characters */}
          <div className="mb-2 space-y-0.5 rounded bg-black/35 p-1.5">
            <div className="text-[9px] uppercase tracking-wider text-amber-200/80">
              Character Build Baseline ({snapshot.characters.length})
            </div>
            {snapshot.characters.length === 0 ? (
              <div className="text-[#E5D3BE]/65">Waiting for actors…</div>
            ) : (
              <div className="space-y-0.5 text-[9px] text-[#E5D3BE]/90">
                {snapshot.characters.map((c) => (
                  <div key={c.slot} className="flex justify-between gap-1">
                    <span className="font-semibold text-white">{c.slot}</span>
                    <span>
                      {c.totalAssemblyMs}ms ({c.generationMs}/{c.appearanceMs}/{c.rigAssemblyMs}) · {c.triangleCount}t · {c.meshCount}m
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Scenario Recorder & Export */}
          <div className="space-y-1.5 rounded bg-black/45 p-1.5 border border-amber-400/20">
            <div className="text-[9px] uppercase tracking-wider text-amber-200/80">
              Benchmark Recorder ({snapshot.recordedScenarios.length} saved)
            </div>
            <select
              value={selectedScenario}
              onChange={(e) => setSelectedScenario(e.target.value as BenchmarkScenarioId)}
              disabled={isRecording}
              className="w-full rounded border border-white/15 bg-[#1B100C] px-1.5 py-1 text-[10px] text-[#FAF3E8]"
            >
              {BENCHMARK_SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            {activeScenarioSpec && (
              <div className="text-[9px] text-[#E5D3BE]/75">{activeScenarioSpec.procedure}</div>
            )}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={handleToggleRecording}
                className={`flex-1 rounded px-2 py-1 font-semibold ${
                  isRecording
                    ? 'bg-red-500 text-white hover:bg-red-600'
                    : 'bg-amber-500 text-[#140A06] hover:bg-amber-400'
                }`}
              >
                {isRecording ? `Stop (${snapshot.recordingElapsedSec}s)` : 'Start Capture'}
              </button>
              <button
                type="button"
                onClick={() => {
                  perfStore.resetFrames();
                  setSnapshot(perfStore.getLiveSnapshot());
                }}
                className="rounded border border-white/15 bg-white/10 px-2 py-1 hover:bg-white/20"
              >
                Reset
              </button>
            </div>
            <div className="flex gap-1">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex-1 rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-amber-200 hover:bg-amber-500/25"
              >
                Export JSON
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="flex-1 rounded border border-white/15 bg-white/10 px-2 py-1 hover:bg-white/20"
              >
                {copyStatus ?? 'Copy JSON'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

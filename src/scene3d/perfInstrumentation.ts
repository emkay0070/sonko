import { getRenderDeviceProfile, RenderDeviceProfile } from './deviceProfile';

export const PERF_STORAGE_KEY = 'sonko_perf_overlay';
const FRAME_RING_CAPACITY = 300;
const TRANSITION_RING_CAPACITY = 20;
const PRESET_RING_CAPACITY = 12;
export const MIN_FPS_SAMPLE_COUNT = 10;
export const MIN_PERCENTILE_SAMPLE_COUNT = 30;
export const STALL_THRESHOLD_MS = 250;
export const LONG_STALL_THRESHOLD_MS = 2000;
export const MAX_VALID_FRAME_DELTA_MS = 10000;

export type BenchmarkScenarioId =
  | 'cold_startup'
  | 'home_courtyard'
  | 'character_generation'
  | 'solo_practice'
  | 'traditional_gameplay'
  | 'digital_gameplay'
  | 'multi_character_render'
  | 'camera_movement_zoom'
  | 'match_restart'
  | 'scene_transitions'
  | 'graphics_presets'
  | 'repeated_load_disposal';

export interface BenchmarkScenarioSpec {
  id: BenchmarkScenarioId;
  label: string;
  procedure: string;
  recommendedDurationSec: number;
}

export const BENCHMARK_SCENARIOS: BenchmarkScenarioSpec[] = [
  {
    id: 'cold_startup',
    label: '1. Application Cold Startup',
    procedure: 'Open /play?perf=1 on a fresh reload and wait until the loading screen clears.',
    recommendedDurationSec: 15,
  },
  {
    id: 'home_courtyard',
    label: '2. Home Screen & Courtyard',
    procedure: 'Remain idle on the lobby screen with the default Kampala Compound courtyard visible.',
    recommendedDurationSec: 10,
  },
  {
    id: 'character_generation',
    label: '3. Character Gen & Assembly',
    procedure: 'Capture immediately after startup; inspect per-slot generation, appearance, and rig times.',
    recommendedDurationSec: 5,
  },
  {
    id: 'solo_practice',
    label: '4. Solo Practice',
    procedure: 'Start a Digital Solo match, aim, toss Ekyana, and complete one hop sequence.',
    recommendedDurationSec: 15,
  },
  {
    id: 'traditional_gameplay',
    label: '5. Traditional Gameplay',
    procedure: 'Launch Traditional 9-class SONKO, throw Ekyana, hop through P1-S2, and trigger context action.',
    recommendedDurationSec: 20,
  },
  {
    id: 'digital_gameplay',
    label: '6. Digital Gameplay (VS Bot / 10-Sq)',
    procedure: 'Play a Digital 10-square VS Bot turn including stone flight, balance, and camera transitions.',
    recommendedDurationSec: 20,
  },
  {
    id: 'multi_character_render',
    label: '7. Multiple-Character Rendering',
    procedure: 'Frame all 4 built-in characters simultaneously (e.g., 2v2 or lobby wide view).',
    recommendedDurationSec: 10,
  },
  {
    id: 'camera_movement_zoom',
    label: '8. Camera Movement & Zoom',
    procedure: 'Cycle Dynamic / Eye View / Aim / Top / Side presets and manually orbit + pinch/wheel zoom.',
    recommendedDurationSec: 12,
  },
  {
    id: 'match_restart',
    label: '9. Match Restart',
    procedure: 'Restart an active match from the pause menu twice and observe frame spikes and heap delta.',
    recommendedDurationSec: 12,
  },
  {
    id: 'scene_transitions',
    label: '10. Courtyard & Scene Transitions',
    procedure: 'Switch across Kampala, Schoolyard, Entebbe, Trading Centre, and Ndere Night Yard.',
    recommendedDurationSec: 20,
  },
  {
    id: 'graphics_presets',
    label: '11. Graphics Quality Presets',
    procedure: 'Capture separately on Low, Medium, and High presets from the same courtyard view.',
    recommendedDurationSec: 10,
  },
  {
    id: 'repeated_load_disposal',
    label: '12. Repeated Load & Disposal',
    procedure: 'Navigate /play -> / -> /play 3 times (or reload) and compare geometries, textures, and JS heap.',
    recommendedDurationSec: 15,
  },
];

export interface CharacterBuildMetric {
  slot: string;
  isBuiltIn: boolean;
  generationMs: number;
  appearanceMs: number;
  rigAssemblyMs: number;
  totalAssemblyMs: number;
  meshCount: number;
  triangleCount: number;
  hairTriangles: number;
  boneCount: number;
  materialCount: number;
  timestampMs: number;
}

export interface SceneTransitionMetric {
  fromPlace: string;
  toPlace: string;
  durationMs: number;
  timestampMs: number;
}

export interface GraphicsPresetMetric {
  shadowsEnabled: boolean;
  dustEnabled: boolean;
  dynamicWeather: boolean;
  pixelRatioScale: number;
  durationMs: number;
  timestampMs: number;
}

export interface FrameDistributionStats {
  sampleCount: number;
  minSampleCount: number;
  minPercentileSampleCount: number;
  sufficientSamples: boolean;
  sufficientPercentileSamples: boolean;
  droppedSamples: number;
  currentFps: number;
  avgFps: number;
  low1PercentFps: number;
  avgFrameMs: number;
  p50FrameMs: number;
  p95FrameMs: number;
  p99FrameMs: number;
  maxFrameMs: number;
  maxObservedDeltaMs: number;
  spikesOver33ms: number;
  spikesOver50ms: number;
  stallsOver250ms: number;
  longStallsOver2000ms: number;
  avgTickCpuMs: number;
  avgRenderCpuMs: number;
  lastTickCpuMs: number;
  lastRenderCpuMs: number;
}

export interface RendererInfoSnapshot {
  calls: number;
  triangles: number;
  lines: number;
  points: number;
  frame: number;
  geometries: number;
  textures: number;
  appliedPixelRatio: number;
  adaptiveDprCap: number;
  shadowMapEnabled: boolean;
  currentPlace: string;
}

export interface JsHeapMetric {
  status: 'available' | 'unavailable';
  note: string;
  usedMB: number | null;
  totalMB: number | null;
  limitMB: number | null;
}

export interface ResourceLifecycleMetrics {
  sceneMountCount: number;
  sceneDisposeCount: number;
  lastSceneInitMs: number | null;
  timeToReadyMs: number | null;
  timeToFirstFrameMs: number | null;
  lastDisposeMs: number | null;
  lastGeometriesBeforeDispose: number | null;
  lastTexturesBeforeDispose: number | null;
  customSlotLoadCount: number;
  customSlotDisposeCount: number;
  activePlaceId: string | null;
  locationMountCount: number;
  locationDisposeCount: number;
  cancelledLocationMountCount: number;
}

export interface UnavailableMetricInfo {
  metric: string;
  status: 'unavailable';
  reason: string;
}

export interface SubsystemTimingSnapshot {
  engine: number;
  courtSync: number;
  charUpdate: number;
  terrainWetness: number;
  windUpdate: number;
  atmoSync: number;
  worldEnvUpdate: number;
  particleUpdate: number;
  cameraControls: number;
  calloutOverlay: number;
  avgCharUpdate: number;
  avgWorldEnvUpdate: number;
  avgCourtSync: number;
  avgWindUpdate: number;
  avgParticleUpdate: number;
}

export interface RecordedScenarioResult {
  scenarioId: BenchmarkScenarioId;
  scenarioLabel: string;
  startedAtIso: string;
  durationSec: number;
  place: string;
  frameStats: FrameDistributionStats;
  renderer: RendererInfoSnapshot;
  jsHeap: JsHeapMetric;
  subsystemsMs: SubsystemTimingSnapshot;
  deviceProfile: RenderDeviceProfile;
  userAgent: string;
  viewport: { width: number; height: number; devicePixelRatio: number };
}

export interface PerfLiveSnapshot {
  enabled: boolean;
  recordingScenarioId: BenchmarkScenarioId | null;
  recordingElapsedSec: number;
  deviceProfile: RenderDeviceProfile;
  gpuRendererString: string;
  viewport: { width: number; height: number; devicePixelRatio: number };
  frameStats: FrameDistributionStats;
  renderer: RendererInfoSnapshot;
  jsHeap: JsHeapMetric;
  subsystemsMs: SubsystemTimingSnapshot;
  characters: CharacterBuildMetric[];
  transitions: SceneTransitionMetric[];
  presetChanges: GraphicsPresetMetric[];
  lifecycle: ResourceLifecycleMetrics;
  recordedScenarios: RecordedScenarioResult[];
  unavailableMetrics: UnavailableMetricInfo[];
}

export interface PerfExportReport {
  schemaVersion: '1.0.0';
  milestone: 'PF-01B';
  exportedAtIso: string;
  environment: {
    userAgent: string;
    platform: string;
    hardwareConcurrency: number | null;
    deviceMemoryGB: number | null;
    viewport: { width: number; height: number; devicePixelRatio: number };
    deviceProfile: RenderDeviceProfile;
    gpuRendererString: string;
  };
  metricDisclaimers: string[];
  unavailableMetrics: UnavailableMetricInfo[];
  liveSnapshot: {
    frameStats: FrameDistributionStats;
    renderer: RendererInfoSnapshot;
    jsHeap: JsHeapMetric;
    subsystemsMs: SubsystemTimingSnapshot;
  };
  lifecycle: ResourceLifecycleMetrics;
  characterBuilds: CharacterBuildMetric[];
  sceneTransitions: SceneTransitionMetric[];
  graphicsPresetChanges: GraphicsPresetMetric[];
  recordedScenarios: RecordedScenarioResult[];
}

interface PerformanceMemoryLike {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

const UNAVAILABLE_METRICS: UnavailableMetricInfo[] = [
  {
    metric: 'gpuFrameTimeMs',
    status: 'unavailable',
    reason: 'WebGL timer queries (EXT_disjoint_timer_query_webgl2) are disabled or unsupported across many browsers and mobile WebViews.',
  },
  {
    metric: 'gpuVramBytes',
    status: 'unavailable',
    reason: 'Standard WebGL does not expose actual VRAM/GPU memory allocation in bytes; renderer.info.memory counts Three.js objects only.',
  },
  {
    metric: 'totalNativeAppMemoryMB',
    status: 'unavailable',
    reason: 'Browser JavaScript cannot inspect native process RSS, decoded image buffers, AudioBuffers, or Android WebView memory.',
  },
];

const METRIC_DISCLAIMERS = [
  'FPS and frame-time percentiles are CPU/rAF wall-clock intervals, not hardware GPU frame execution times.',
  `Basic FPS metrics (currentFps, avgFps) require at least ${MIN_FPS_SAMPLE_COUNT} valid samples; percentile metrics (p50, p95, p99, 1% low FPS) require at least ${MIN_PERCENTILE_SAMPLE_COUNT} valid samples.`,
  `Frame deltas > ${MAX_VALID_FRAME_DELTA_MS} ms are excluded from FPS/percentiles (tab-suspend protection) and reported explicitly via stallsOver250ms, longStallsOver2000ms, droppedSamples, and maxObservedDeltaMs.`,
  'renderer.info.memory.geometries and textures report Three.js tracked object counts, not GPU byte size.',
  'JS heap readings (when available) come from Chromium performance.memory and exclude GPU VRAM, decoded images, AudioBuffers, and native WebView overhead.',
  'No continuous console logging is emitted; instrumentation samples only when explicitly enabled (?perf=1, localStorage.sonko_perf_overlay=1, or active scenario recording).',
];

export function readJsHeapMetric(): JsHeapMetric {
  if (typeof performance === 'undefined') {
    return {
      status: 'unavailable',
      note: 'performance API unavailable',
      usedMB: null,
      totalMB: null,
      limitMB: null,
    };
  }
  const mem = (performance as Performance & { memory?: PerformanceMemoryLike }).memory;
  if (!mem || typeof mem.usedJSHeapSize !== 'number') {
    return {
      status: 'unavailable',
      note: 'JS heap metric (performance.memory) not exposed by this browser engine.',
      usedMB: null,
      totalMB: null,
      limitMB: null,
    };
  }
  const toMB = (bytes: number) => +(bytes / (1024 * 1024)).toFixed(2);
  return {
    status: 'available',
    note: 'Chromium JS heap only (excludes GPU VRAM, decoded images, and native WebView memory).',
    usedMB: toMB(mem.usedJSHeapSize),
    totalMB: toMB(mem.totalJSHeapSize),
    limitMB: toMB(mem.jsHeapSizeLimit),
  };
}

let cachedGpuString: string | null = null;
export function getGpuRendererString(): string {
  if (cachedGpuString !== null) return cachedGpuString;
  if (typeof document === 'undefined') return 'unavailable';
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedGpuString = 'unavailable (no WebGL context)';
      return cachedGpuString;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    cachedGpuString = String(gl.getParameter(param) ?? 'unknown');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return cachedGpuString;
  } catch {
    cachedGpuString = 'unavailable';
    return cachedGpuString;
  }
}

export function isPerfDiagnosticsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('perf') === '1') return true;
    return window.localStorage.getItem(PERF_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPerfDiagnosticsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      window.localStorage.setItem(PERF_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(PERF_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export class FrameRingBuffer {
  private readonly buf: Float32Array;
  private head = 0;
  private count = 0;
  public spikesOver33ms = 0;
  public spikesOver50ms = 0;
  public stallsOver250ms = 0;
  public longStallsOver2000ms = 0;
  public droppedSamples = 0;
  public maxObservedDeltaMs = 0;

  constructor(private readonly capacity: number) {
    this.buf = new Float32Array(capacity);
  }

  public push(deltaMs: number): void {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
      return;
    }
    if (deltaMs > this.maxObservedDeltaMs) {
      this.maxObservedDeltaMs = deltaMs;
    }
    if (deltaMs > STALL_THRESHOLD_MS) {
      this.stallsOver250ms++;
    }
    if (deltaMs > LONG_STALL_THRESHOLD_MS) {
      this.longStallsOver2000ms++;
    }
    if (deltaMs > MAX_VALID_FRAME_DELTA_MS) {
      this.droppedSamples++;
      return;
    }
    this.buf[this.head] = deltaMs;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    if (deltaMs > 33.4) this.spikesOver33ms++;
    if (deltaMs > 50.0) this.spikesOver50ms++;
  }

  public reset(): void {
    this.head = 0;
    this.count = 0;
    this.spikesOver33ms = 0;
    this.spikesOver50ms = 0;
    this.stallsOver250ms = 0;
    this.longStallsOver2000ms = 0;
    this.droppedSamples = 0;
    this.maxObservedDeltaMs = 0;
  }

  public compute(
    lastTickCpuMs: number,
    lastRenderCpuMs: number,
    avgTickCpuMs: number,
    avgRenderCpuMs: number
  ): FrameDistributionStats {
    const sufficientSamples = this.count >= MIN_FPS_SAMPLE_COUNT;
    const sufficientPercentileSamples = this.count >= MIN_PERCENTILE_SAMPLE_COUNT;
    if (this.count === 0) {
      return {
        sampleCount: 0,
        minSampleCount: MIN_FPS_SAMPLE_COUNT,
        minPercentileSampleCount: MIN_PERCENTILE_SAMPLE_COUNT,
        sufficientSamples: false,
        sufficientPercentileSamples: false,
        droppedSamples: this.droppedSamples,
        currentFps: 0,
        avgFps: 0,
        low1PercentFps: 0,
        avgFrameMs: 0,
        p50FrameMs: 0,
        p95FrameMs: 0,
        p99FrameMs: 0,
        maxFrameMs: 0,
        maxObservedDeltaMs: +this.maxObservedDeltaMs.toFixed(2),
        spikesOver33ms: this.spikesOver33ms,
        spikesOver50ms: this.spikesOver50ms,
        stallsOver250ms: this.stallsOver250ms,
        longStallsOver2000ms: this.longStallsOver2000ms,
        avgTickCpuMs: +avgTickCpuMs.toFixed(2),
        avgRenderCpuMs: +avgRenderCpuMs.toFixed(2),
        lastTickCpuMs: +lastTickCpuMs.toFixed(2),
        lastRenderCpuMs: +lastRenderCpuMs.toFixed(2),
      };
    }

    const values: number[] = new Array(this.count);
    let sum = 0;
    for (let i = 0; i < this.count; i++) {
      const v = this.buf[i];
      values[i] = v;
      sum += v;
    }
    const lastIdx = (this.head - 1 + this.capacity) % this.capacity;
    const latestMs = this.buf[lastIdx];
    values.sort((a, b) => a - b);

    const avgMs = sum / this.count;
    const p50 = sufficientPercentileSamples ? percentile(values, 50) : 0;
    const p95 = sufficientPercentileSamples ? percentile(values, 95) : 0;
    const p99 = sufficientPercentileSamples ? percentile(values, 99) : 0;
    const max = values[values.length - 1];

    // 1% low FPS: average of the slowest 1% frames (gated on adequate percentile sample count)
    let low1PercentFps = 0;
    if (sufficientPercentileSamples) {
      const slowCount = Math.max(1, Math.ceil(values.length * 0.01));
      let slowSum = 0;
      for (let i = values.length - slowCount; i < values.length; i++) {
        slowSum += values[i];
      }
      const slowAvgMs = slowSum / slowCount;
      low1PercentFps = +(1000 / Math.max(1, slowAvgMs)).toFixed(1);
    }

    return {
      sampleCount: this.count,
      minSampleCount: MIN_FPS_SAMPLE_COUNT,
      minPercentileSampleCount: MIN_PERCENTILE_SAMPLE_COUNT,
      sufficientSamples,
      sufficientPercentileSamples,
      droppedSamples: this.droppedSamples,
      currentFps: sufficientSamples ? +(1000 / Math.max(1, latestMs)).toFixed(1) : 0,
      avgFps: sufficientSamples ? +(1000 / Math.max(1, avgMs)).toFixed(1) : 0,
      low1PercentFps,
      avgFrameMs: +avgMs.toFixed(2),
      p50FrameMs: +p50.toFixed(2),
      p95FrameMs: +p95.toFixed(2),
      p99FrameMs: +p99.toFixed(2),
      maxFrameMs: +max.toFixed(2),
      maxObservedDeltaMs: +this.maxObservedDeltaMs.toFixed(2),
      spikesOver33ms: this.spikesOver33ms,
      spikesOver50ms: this.spikesOver50ms,
      stallsOver250ms: this.stallsOver250ms,
      longStallsOver2000ms: this.longStallsOver2000ms,
      avgTickCpuMs: +avgTickCpuMs.toFixed(2),
      avgRenderCpuMs: +avgRenderCpuMs.toFixed(2),
      lastTickCpuMs: +lastTickCpuMs.toFixed(2),
      lastRenderCpuMs: +lastRenderCpuMs.toFixed(2),
    };
  }
}

class SonkoPerfStore {
  private readonly liveFrames = new FrameRingBuffer(FRAME_RING_CAPACITY);
  private readonly scenarioFrames = new FrameRingBuffer(900);
  private readonly characters = new Map<string, CharacterBuildMetric>();
  private readonly transitions: SceneTransitionMetric[] = [];
  private readonly presetChanges: GraphicsPresetMetric[] = [];
  private readonly recordedScenarios: RecordedScenarioResult[] = [];

  private activeRecording: {
    id: BenchmarkScenarioId;
    startedAtIso: string;
    startedAtMs: number;
    tickCpuSum: number;
    renderCpuSum: number;
    cpuSamples: number;
  } | null = null;

  private lastTickCpuMs = 0;
  private lastRenderCpuMs = 0;
  private avgTickCpuMs = 0;
  private avgRenderCpuMs = 0;
  private subsystemsMs: SubsystemTimingSnapshot = {
    engine: 0,
    courtSync: 0,
    charUpdate: 0,
    terrainWetness: 0,
    windUpdate: 0,
    atmoSync: 0,
    worldEnvUpdate: 0,
    particleUpdate: 0,
    cameraControls: 0,
    calloutOverlay: 0,
    avgCharUpdate: 0,
    avgWorldEnvUpdate: 0,
    avgCourtSync: 0,
    avgWindUpdate: 0,
    avgParticleUpdate: 0,
  };
  private renderer: RendererInfoSnapshot = {
    calls: 0,
    triangles: 0,
    lines: 0,
    points: 0,
    frame: 0,
    geometries: 0,
    textures: 0,
    appliedPixelRatio: 1,
    adaptiveDprCap: 1,
    shadowMapEnabled: false,
    currentPlace: 'kampala_compound',
  };
  private lifecycle: ResourceLifecycleMetrics = {
    sceneMountCount: 0,
    sceneDisposeCount: 0,
    lastSceneInitMs: null,
    timeToReadyMs: null,
    timeToFirstFrameMs: null,
    lastDisposeMs: null,
    lastGeometriesBeforeDispose: null,
    lastTexturesBeforeDispose: null,
    customSlotLoadCount: 0,
    customSlotDisposeCount: 0,
    activePlaceId: null,
    locationMountCount: 0,
    locationDisposeCount: 0,
    cancelledLocationMountCount: 0,
  };
  private firstFrameRecorded = false;
  private mountStartMs: number | null = null;

  public isSampling(): boolean {
    return this.activeRecording !== null || isPerfDiagnosticsEnabled();
  }

  public recordSceneMountStart(): number {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.lifecycle.sceneMountCount++;
    this.mountStartMs = now;
    this.firstFrameRecorded = false;
    return now;
  }

  public recordSceneInitComplete(initDurationMs: number): void {
    this.lifecycle.lastSceneInitMs = +initDurationMs.toFixed(2);
  }

  public recordSceneReady(): void {
    if (this.mountStartMs === null || typeof performance === 'undefined') return;
    this.lifecycle.timeToReadyMs = +(performance.now() - this.mountStartMs).toFixed(2);
  }

  public recordSceneDispose(
    disposeMs: number,
    geometriesBefore: number,
    texturesBefore: number
  ): void {
    this.lifecycle.sceneDisposeCount++;
    this.lifecycle.lastDisposeMs = +disposeMs.toFixed(2);
    this.lifecycle.lastGeometriesBeforeDispose = geometriesBefore;
    this.lifecycle.lastTexturesBeforeDispose = texturesBefore;
  }

  public recordLocationLifecycle(stats: {
    activePlaceId: string | null;
    mountCount: number;
    disposeCount: number;
    cancelledMountCount: number;
  }): void {
    this.lifecycle.activePlaceId = stats.activePlaceId;
    this.lifecycle.locationMountCount = stats.mountCount;
    this.lifecycle.locationDisposeCount = stats.disposeCount;
    this.lifecycle.cancelledLocationMountCount = stats.cancelledMountCount;
  }

  public recordCustomSlotLoad(): void {
    this.lifecycle.customSlotLoadCount++;
  }

  public recordCustomSlotDispose(): void {
    this.lifecycle.customSlotDisposeCount++;
  }

  public recordCharacterBuild(metric: CharacterBuildMetric): void {
    this.characters.set(metric.slot, metric);
  }

  public recordSceneTransition(fromPlace: string, toPlace: string, durationMs: number): void {
    this.transitions.push({
      fromPlace,
      toPlace,
      durationMs: +durationMs.toFixed(2),
      timestampMs: typeof performance !== 'undefined' ? +performance.now().toFixed(1) : Date.now(),
    });
    if (this.transitions.length > TRANSITION_RING_CAPACITY) {
      this.transitions.shift();
    }
  }

  public recordGraphicsPresetChange(metric: GraphicsPresetMetric): void {
    this.presetChanges.push({
      ...metric,
      durationMs: +metric.durationMs.toFixed(2),
    });
    if (this.presetChanges.length > PRESET_RING_CAPACITY) {
      this.presetChanges.shift();
    }
  }

  public recordFrameSample(
    frameDeltaMs: number,
    tickCpuMs: number,
    renderCpuMs: number,
    avgTickCpuMs: number,
    avgRenderCpuMs: number,
    subsystemsMs: SubsystemTimingSnapshot,
    renderer: RendererInfoSnapshot
  ): void {
    if (!this.firstFrameRecorded && this.mountStartMs !== null && typeof performance !== 'undefined') {
      this.firstFrameRecorded = true;
      this.lifecycle.timeToFirstFrameMs = +(performance.now() - this.mountStartMs).toFixed(2);
    }

    if (!this.isSampling()) return;

    this.liveFrames.push(frameDeltaMs);
    this.lastTickCpuMs = tickCpuMs;
    this.lastRenderCpuMs = renderCpuMs;
    this.avgTickCpuMs = avgTickCpuMs;
    this.avgRenderCpuMs = avgRenderCpuMs;
    this.subsystemsMs = subsystemsMs;
    this.renderer = renderer;

    if (this.activeRecording) {
      this.scenarioFrames.push(frameDeltaMs);
      this.activeRecording.tickCpuSum += tickCpuMs;
      this.activeRecording.renderCpuSum += renderCpuMs;
      this.activeRecording.cpuSamples++;
    }
  }

  public startScenarioRecording(scenarioId: BenchmarkScenarioId): void {
    this.scenarioFrames.reset();
    this.activeRecording = {
      id: scenarioId,
      startedAtIso: new Date().toISOString(),
      startedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      tickCpuSum: 0,
      renderCpuSum: 0,
      cpuSamples: 0,
    };
  }

  public stopScenarioRecording(): RecordedScenarioResult | null {
    if (!this.activeRecording) return null;
    const rec = this.activeRecording;
    this.activeRecording = null;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const durationSec = +Math.max(0.01, (now - rec.startedAtMs) / 1000).toFixed(2);
    const spec = BENCHMARK_SCENARIOS.find((s) => s.id === rec.id);
    const avgTick = rec.cpuSamples > 0 ? rec.tickCpuSum / rec.cpuSamples : this.avgTickCpuMs;
    const avgRender = rec.cpuSamples > 0 ? rec.renderCpuSum / rec.cpuSamples : this.avgRenderCpuMs;

    const result: RecordedScenarioResult = {
      scenarioId: rec.id,
      scenarioLabel: spec?.label ?? rec.id,
      startedAtIso: rec.startedAtIso,
      durationSec,
      place: this.renderer.currentPlace,
      frameStats: this.scenarioFrames.compute(
        this.lastTickCpuMs,
        this.lastRenderCpuMs,
        avgTick,
        avgRender
      ),
      renderer: { ...this.renderer },
      jsHeap: readJsHeapMetric(),
      subsystemsMs: { ...this.subsystemsMs },
      deviceProfile: getRenderDeviceProfile(),
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
      viewport:
        typeof window !== 'undefined'
          ? {
              width: window.innerWidth,
              height: window.innerHeight,
              devicePixelRatio: window.devicePixelRatio || 1,
            }
          : { width: 0, height: 0, devicePixelRatio: 1 },
    };
    this.recordedScenarios.push(result);
    return result;
  }

  public resetFrames(): void {
    this.liveFrames.reset();
  }

  public getLiveSnapshot(): PerfLiveSnapshot {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      enabled: isPerfDiagnosticsEnabled(),
      recordingScenarioId: this.activeRecording?.id ?? null,
      recordingElapsedSec: this.activeRecording
        ? +Math.max(0, (now - this.activeRecording.startedAtMs) / 1000).toFixed(1)
        : 0,
      deviceProfile: getRenderDeviceProfile(),
      gpuRendererString: getGpuRendererString(),
      viewport:
        typeof window !== 'undefined'
          ? {
              width: window.innerWidth,
              height: window.innerHeight,
              devicePixelRatio: window.devicePixelRatio || 1,
            }
          : { width: 0, height: 0, devicePixelRatio: 1 },
      frameStats: this.liveFrames.compute(
        this.lastTickCpuMs,
        this.lastRenderCpuMs,
        this.avgTickCpuMs,
        this.avgRenderCpuMs
      ),
      renderer: { ...this.renderer },
      jsHeap: readJsHeapMetric(),
      subsystemsMs: { ...this.subsystemsMs },
      characters: Array.from(this.characters.values()),
      transitions: [...this.transitions],
      presetChanges: [...this.presetChanges],
      lifecycle: { ...this.lifecycle },
      recordedScenarios: [...this.recordedScenarios],
      unavailableMetrics: UNAVAILABLE_METRICS,
    };
  }

  public buildExportReport(): PerfExportReport {
    const live = this.getLiveSnapshot();
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number })
        : undefined;
    return {
      schemaVersion: '1.0.0',
      milestone: 'PF-01B',
      exportedAtIso: new Date().toISOString(),
      environment: {
        userAgent: nav?.userAgent ?? 'unknown',
        platform: nav?.platform ?? 'unknown',
        hardwareConcurrency:
          typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
        deviceMemoryGB: typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : null,
        viewport: live.viewport,
        deviceProfile: live.deviceProfile,
        gpuRendererString: live.gpuRendererString,
      },
      metricDisclaimers: METRIC_DISCLAIMERS,
      unavailableMetrics: UNAVAILABLE_METRICS,
      liveSnapshot: {
        frameStats: live.frameStats,
        renderer: live.renderer,
        jsHeap: live.jsHeap,
        subsystemsMs: live.subsystemsMs,
      },
      lifecycle: live.lifecycle,
      characterBuilds: live.characters,
      sceneTransitions: live.transitions,
      graphicsPresetChanges: live.presetChanges,
      recordedScenarios: live.recordedScenarios,
    };
  }
}

export const perfStore = new SonkoPerfStore();

import * as THREE from 'three';
import { WorldPlaceId } from '../game/progression';
import { CourtVenueId } from '../game/types';
import { CompoundTextureLibrary } from './pbrTextures';
import { CustomTerrainMaps } from './terrain';

export const COURT_WORLD_WIDTH = 2.6;
export const COURT_WORLD_LENGTH = 6.8;

export interface CourtTransform {
  centerX: number;
  centerZ: number;
  yawRad: number;
}

export const DEFAULT_COURT_TRANSFORM: CourtTransform = {
  centerX: 0.25,
  centerZ: 0.35,
  yawRad: 0,
};

export interface CourtSpatialContext {
  transform: CourtTransform;
  heightAt: (x: number, z: number) => number;
}

export function normalizeCourtTransform(transform?: Partial<CourtTransform> | null): CourtTransform {
  return {
    centerX: transform?.centerX ?? DEFAULT_COURT_TRANSFORM.centerX,
    centerZ: transform?.centerZ ?? DEFAULT_COURT_TRANSFORM.centerZ,
    yawRad: transform?.yawRad ?? DEFAULT_COURT_TRANSFORM.yawRad,
  };
}

/**
 * Projects court-local meters (lx in [-W/2, W/2], lz in [-L/2, L/2]) into world XZ
 * using standard Three.js right-handed rotation around the Y axis by `yawRad`.
 */
export function projectCourtLocalToWorld(
  lx: number,
  lz: number,
  transform: CourtTransform = DEFAULT_COURT_TRANSFORM
): { x: number; z: number } {
  if (transform.yawRad === 0) {
    return {
      x: transform.centerX + lx,
      z: transform.centerZ + lz,
    };
  }
  const cos = Math.cos(transform.yawRad);
  const sin = Math.sin(transform.yawRad);
  return {
    x: transform.centerX + lx * cos + lz * sin,
    z: transform.centerZ - lx * sin + lz * cos,
  };
}

/**
 * Inverse projection: converts world XZ back into court-local meters around `transform`.
 */
export function projectWorldToCourtLocal(
  wx: number,
  wz: number,
  transform: CourtTransform = DEFAULT_COURT_TRANSFORM
): { lx: number; lz: number } {
  const dx = wx - transform.centerX;
  const dz = wz - transform.centerZ;
  if (transform.yawRad === 0) {
    return { lx: dx, lz: dz };
  }
  const cos = Math.cos(transform.yawRad);
  const sin = Math.sin(transform.yawRad);
  return {
    lx: dx * cos - dz * sin,
    lz: dx * sin + dz * cos,
  };
}

/**
 * Projects normalized court coordinates [0..1] x [0..1] into world XZ around `transform`.
 */
export function projectCourtNormalizedToWorld(
  nx: number,
  ny: number,
  transform: CourtTransform = DEFAULT_COURT_TRANSFORM
): { x: number; z: number } {
  const lx = (nx - 0.5) * COURT_WORLD_WIDTH;
  const lz = (ny - 0.5) * COURT_WORLD_LENGTH;
  return projectCourtLocalToWorld(lx, lz, transform);
}

/**
 * Converts world XZ back into normalized court coordinates [0..1] x [0..1].
 */
export function projectWorldToCourtNormalized(
  wx: number,
  wz: number,
  transform: CourtTransform = DEFAULT_COURT_TRANSFORM
): { nx: number; ny: number } {
  const { lx, lz } = projectWorldToCourtLocal(wx, wz, transform);
  return {
    nx: 0.5 + lx / COURT_WORLD_WIDTH,
    ny: 0.5 + lz / COURT_WORLD_LENGTH,
  };
}

/**
 * Transforms an offset vector (dx, dy, dz) defined in Kampala-baseline space
 * (or court-local offset around (0.25, 0, 0.35)) into the target court transform.
 */
export function transformCourtOffset(
  dx: number,
  dy: number,
  dz: number,
  transform: CourtTransform = DEFAULT_COURT_TRANSFORM,
  groundOffsetY = 0
): [number, number, number] {
  const { x, z } = projectCourtLocalToWorld(dx, dz, transform);
  return [x, groundOffsetY + dy, z];
}

export function computeCourtRelativeYaw(
  localYaw: number,
  transform: CourtTransform = DEFAULT_COURT_TRANSFORM
): number {
  return localYaw + transform.yawRad;
}

export type CompoundCameraPreset =
  | 'lobby_home'
  | 'lobby_identity'
  | 'lobby_wardrobe'
  | 'lobby_world'
  | 'lobby_play'
  | 'lobby_compete'
  | 'play'
  | 'eye_view'
  | 'aim_target'
  | 'top_aim'
  | 'courtyard'
  | 'characters'
  | 'ground_low'
  | 'veranda'
  | 'overhead'
  | 'gate_path'
  | 'east_clearing'
  | 'east_neighbor'
  | 'terraced_hills'
  | 'forest_ridge'
  | 'far_overlook'
  | 'drone_vista';

export interface CameraWaypoint {
  pos: [number, number, number];
  lookAt: [number, number, number];
  fov?: number;
}

interface RawCameraPreset {
  pos: [number, number, number];
  lookAt: [number, number, number];
  fov?: number;
}

const BASE_COURT_RELATIVE_CAMERAS: Record<CompoundCameraPreset, RawCameraPreset> = {
  lobby_home: {
    pos: [1.85, 1.32, 5.6],
    lookAt: [-0.08, 0.88, 2.2],
  },
  lobby_identity: {
    pos: [-0.45, 1.24, 5.18],
    lookAt: [-0.32, 0.88, 3.38],
  },
  lobby_wardrobe: {
    pos: [1.22, 1.18, 5.02],
    lookAt: [0.85, 0.86, 3.38],
  },
  lobby_world: {
    pos: [3.65, 2.55, 7.45],
    lookAt: [0.35, 0.82, -0.25],
  },
  lobby_play: {
    pos: [2.45, 1.72, 5.95],
    lookAt: [0.55, 0.68, 1.45],
  },
  lobby_compete: {
    pos: [2.6, 1.55, 5.75],
    lookAt: [0.52, 0.78, 1.65],
  },
  play: {
    pos: [0.32, 3.05, 6.25],
    lookAt: [0.25, 0.35, 0.25],
  },
  eye_view: {
    pos: [0.25, 1.24, 2.25],
    lookAt: [0.25, 0.06, 0.45],
  },
  aim_target: {
    pos: [0.8, 1.98, 4.35],
    lookAt: [0.25, 0.08, 0.25],
  },
  top_aim: {
    pos: [0.25, 7.45, 0.88],
    lookAt: [0.25, 0.05, 0.25],
  },
  courtyard: {
    pos: [5.4, 2.55, 7.6],
    lookAt: [-0.8, 0.9, -0.6],
  },
  characters: {
    pos: [2.85, 1.38, 6.15],
    lookAt: [-0.15, 0.88, 1.95],
  },
  ground_low: {
    pos: [0.72, 0.54, 4.45],
    lookAt: [-0.2, 0.22, -0.3],
  },
  veranda: {
    pos: [-4.9, 1.68, -3.7],
    lookAt: [1.5, 1.05, 1.2],
  },
  overhead: {
    pos: [6.8, 10.5, 9.8],
    lookAt: [-0.5, 0.4, -0.8],
  },
  gate_path: {
    pos: [4.6, 1.85, 3.85],
    lookAt: [17.5, 1.05, 5.2],
  },
  east_clearing: {
    pos: [12.5, 2.35, 7.6],
    lookAt: [24.0, 1.35, 7.4],
  },
  east_neighbor: {
    pos: [30.2, 3.25, 14.8],
    lookAt: [38.5, 2.45, 10.5],
  },
  terraced_hills: {
    pos: [52.0, 14.5, 44.0],
    lookAt: [16.0, 2.8, 8.0],
  },
  forest_ridge: {
    pos: [-38.0, 14.2, -34.0],
    lookAt: [-12.0, 2.6, -12.0],
  },
  far_overlook: {
    pos: [64.0, 22.0, 26.0],
    lookAt: [6.0, 2.4, 4.0],
  },
  drone_vista: {
    pos: [4.0, 32.0, 74.0],
    lookAt: [4.0, 2.8, 0.0],
  },
};

export function createDefaultCourtRelativeCameras(
  transform: CourtTransform,
  heightAt: (x: number, z: number) => number,
  overrides?: Partial<Record<CompoundCameraPreset, CameraWaypoint>>
): Record<CompoundCameraPreset, CameraWaypoint> {
  const isBaseline =
    Math.abs(transform.centerX - DEFAULT_COURT_TRANSFORM.centerX) < 1e-4 &&
    Math.abs(transform.centerZ - DEFAULT_COURT_TRANSFORM.centerZ) < 1e-4 &&
    Math.abs(transform.yawRad) < 1e-4;
  const baseY = isBaseline ? 0 : heightAt(transform.centerX, transform.centerZ);

  const result = {} as Record<CompoundCameraPreset, CameraWaypoint>;
  for (const key of Object.keys(BASE_COURT_RELATIVE_CAMERAS) as CompoundCameraPreset[]) {
    if (overrides?.[key]) {
      result[key] = overrides[key]!;
      continue;
    }
    const base = BASE_COURT_RELATIVE_CAMERAS[key];
    if (isBaseline) {
      result[key] = {
        pos: [...base.pos] as [number, number, number],
        lookAt: [...base.lookAt] as [number, number, number],
        fov: base.fov ?? 45,
      };
    } else {
      result[key] = {
        pos: transformCourtOffset(
          base.pos[0] - DEFAULT_COURT_TRANSFORM.centerX,
          base.pos[1],
          base.pos[2] - DEFAULT_COURT_TRANSFORM.centerZ,
          transform,
          baseY
        ),
        lookAt: transformCourtOffset(
          base.lookAt[0] - DEFAULT_COURT_TRANSFORM.centerX,
          base.lookAt[1],
          base.lookAt[2] - DEFAULT_COURT_TRANSFORM.centerZ,
          transform,
          baseY
        ),
        fov: base.fov ?? 45,
      };
    }
  }
  return result;
}

export interface WalkColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface WalkColliderCylinder {
  x: number;
  z: number;
  radius: number;
}

export interface WalkBoundsSpec {
  maxRadius: number;
  spawn: { x: number; z: number; yaw: number };
  boxes: WalkColliderBox[];
  cylinders: WalkColliderCylinder[];
  clampPoint?: (x: number, z: number) => [number, number];
  presetTargets?: Partial<
    Record<'gate_path' | 'east_clearing' | 'east_neighbor' | 'courtyard', { x: number; z: number; yaw: number }>
  >;
}

export function resolveLocationWalkCollisions(
  bounds: WalkBoundsSpec,
  px: number,
  pz: number,
  playerRadius = 0.42
): [number, number] {
  let x = px;
  let z = pz;

  for (const b of bounds.boxes) {
    const cx = Math.max(b.minX, Math.min(b.maxX, x));
    const cz = Math.max(b.minZ, Math.min(b.maxZ, z));
    const dx = x - cx;
    const dz = z - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < playerRadius * playerRadius) {
      const d = Math.sqrt(dSq);
      if (d > 1e-4) {
        const push = playerRadius - d;
        x += (dx / d) * push;
        z += (dz / d) * push;
      } else {
        const dL = Math.abs(x - b.minX);
        const dR = Math.abs(b.maxX - x);
        const dT = Math.abs(z - b.minZ);
        const dB = Math.abs(b.maxZ - z);
        const m = Math.min(dL, dR, dT, dB);
        if (m === dR) x = b.maxX + playerRadius;
        else if (m === dL) x = b.minX - playerRadius;
        else if (m === dB) z = b.maxZ + playerRadius;
        else z = b.minZ - playerRadius;
      }
    }
  }

  for (const c of bounds.cylinders) {
    const dx = x - c.x;
    const dz = z - c.z;
    const minR = c.radius + playerRadius;
    const dSq = dx * dx + dz * dz;
    if (dSq < minR * minR && dSq > 1e-6) {
      const d = Math.sqrt(dSq);
      x = c.x + (dx / d) * minR;
      z = c.z + (dz / d) * minR;
    }
  }

  if (bounds.clampPoint) {
    [x, z] = bounds.clampPoint(x, z);
  }

  const maxWalkR = bounds.maxRadius;
  const distSq = x * x + z * z;
  if (distSq > maxWalkR * maxWalkR) {
    const inv = maxWalkR / Math.sqrt(distSq);
    x *= inv;
    z *= inv;
  }

  return [x, z];
}

export interface LocationLightingProfile {
  defaultAtmosphere: 'morning' | 'midday' | 'afternoon' | 'golden' | 'overcast' | 'night' | 'lakeside';
  lobbyAtmosphere: 'morning' | 'midday' | 'afternoon' | 'golden' | 'overcast' | 'night' | 'lakeside';
  shadowHalfExtent: number;
  shadowFar: number;
  isNightDefault: boolean;
  dustEnabled: boolean;
}

export interface LocationLodPolicy {
  maxShadowDistanceM: number;
  grassFadeStartM: number;
  grassFadeEndM: number;
  lodSwitchDistanceM: number;
  maxParticleScale: number;
}

export interface LocationAssetPackageMeta {
  packageId: WorldPlaceId;
  version: string;
  storageTier: 'bundled_offline' | 'on_demand_cached';
  manifestUrl: string;
  estimatedDownloadMb: number;
  assetPipeline: 'blender_wef' | 'procedural_legacy';
}

export interface LocationRenderContext {
  textures: CompoundTextureLibrary;
  maxAnisotropy: number;
  isSoftwareGl: boolean;
  isLowSpec: boolean;
  compactMobile: boolean;
  shadowsEnabled: () => boolean;
}

export interface MountedLocationInstance {
  placeId: WorldPlaceId;
  group: THREE.Group;
  heightAt: (x: number, z: number) => number;
  normalAt: (x: number, z: number, out?: THREE.Vector3) => THREE.Vector3;
  courtTransform: CourtTransform;
  readyPromise: Promise<void>;
  verandaReadyPromise?: Promise<void>;
  distantReadyPromise?: Promise<void>;
  propsReadyPromise?: Promise<void>;
  pineForestReadyPromise?: Promise<void>;
  extrasReadyPromise?: Promise<void>;
  update: (dt: number, elapsed: number, wetness: number, camPos?: THREE.Vector3) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  applyWeatherWetness?: (wetness: number) => void;
  applyCustomSurfaceTextures?: (maps: CustomTerrainMaps | null) => void;
  getWetnessCounters?: () => { calls: number; materialWrites: number };
  dispose: () => void;
}

export interface LocationSceneDefinition {
  placeId: WorldPlaceId;
  label: string;
  canonicalVenueId: CourtVenueId;
  assetPackage: LocationAssetPackageMeta;
  courtTransform: CourtTransform;
  heightAt: (x: number, z: number) => number;
  normalAt: (x: number, z: number, out?: THREE.Vector3) => THREE.Vector3;
  lighting: LocationLightingProfile;
  walkBounds: WalkBoundsSpec;
  lodPolicy: LocationLodPolicy;
  resolveCameraPreset: (preset: CompoundCameraPreset) => CameraWaypoint;
  mount: (ctx: LocationRenderContext) => Promise<MountedLocationInstance>;
}

import { WorldPlaceId } from '../game/progression';
import { GameScreen } from '../game/types';
import {
  CameraWaypoint,
  CompoundCameraPreset,
  CourtTransform,
  DEFAULT_COURT_TRANSFORM,
  LocationLightingProfile,
  LocationLodPolicy,
  LocationSceneDefinition,
  projectCourtLocalToWorld,
  transformCourtOffset,
} from './locationDefinition';
import type { LobbyPreviewState } from './sonko3DGameEngine';
import type { RoamNavMode } from './ugandanCompoundScene';

export type SceneMode =
  | 'HOME'
  | 'WORLD_EXPLORE'
  | 'WORLD_WALK'
  | 'WORLD_DRONE'
  | 'PLAY'
  | 'COMPETE';

export interface SceneModeOrbitBounds {
  minDistance: number;
  maxDistance: number;
  maxPolarAngle: number;
}

export interface LobbyDynamicCameraResult {
  pos: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
}

export class SceneModeDirector {
  private mode: SceneMode = 'HOME';
  private activeDefinition: LocationSceneDefinition;
  private groundHeightAt: (x: number, z: number) => number;

  constructor(
    initialDefinition: LocationSceneDefinition,
    groundHeightAt?: (x: number, z: number) => number
  ) {
    this.activeDefinition = initialDefinition;
    this.groundHeightAt = groundHeightAt ?? initialDefinition.heightAt;
  }

  public setActiveLocation(
    definition: LocationSceneDefinition,
    groundHeightAt?: (x: number, z: number) => number
  ): void {
    this.activeDefinition = definition;
    this.groundHeightAt = groundHeightAt ?? definition.heightAt;
  }

  public getActiveDefinition(): LocationSceneDefinition {
    return this.activeDefinition;
  }

  public getActivePlaceId(): WorldPlaceId {
    return this.activeDefinition.placeId;
  }

  public getCourtTransform(): CourtTransform {
    return this.activeDefinition.courtTransform;
  }

  public getLightingProfile(): LocationLightingProfile {
    return this.activeDefinition.lighting;
  }

  public getLodPolicy(): LocationLodPolicy {
    return this.activeDefinition.lodPolicy;
  }

  public setMode(mode: SceneMode): void {
    this.mode = mode;
  }

  public getMode(): SceneMode {
    return this.mode;
  }

  public syncFromEngineState(params: {
    screen: GameScreen;
    sandboxRunning: boolean;
    openWorldRoam: boolean;
    roamMode: RoamNavMode;
    lobbyPreview?: LobbyPreviewState;
    activePreset?: CompoundCameraPreset;
  }): SceneMode {
    if (params.openWorldRoam) {
      this.mode = params.roamMode === 'walk' ? 'WORLD_WALK' : 'WORLD_DRONE';
    } else if (params.screen === 'PLAYING' || params.sandboxRunning) {
      this.mode = 'PLAY';
    } else if (
      params.activePreset === 'lobby_compete' ||
      params.lobbyPreview?.lobbyTab === 'COMPETE'
    ) {
      this.mode = 'COMPETE';
    } else if (
      params.activePreset === 'lobby_world' ||
      params.lobbyPreview?.lobbyTab === 'WORLD'
    ) {
      this.mode = 'WORLD_EXPLORE';
    } else {
      this.mode = 'HOME';
    }
    return this.mode;
  }

  public resolveCameraPreset(preset: CompoundCameraPreset): CameraWaypoint {
    return this.activeDefinition.resolveCameraPreset(preset);
  }

  public computeLobbyDynamicCamera(
    preset: 'lobby_play' | 'lobby_compete',
    lp?: LobbyPreviewState
  ): LobbyDynamicCameraResult {
    const transform = this.activeDefinition.courtTransform;
    const isBaseline =
      Math.abs(transform.centerX - DEFAULT_COURT_TRANSFORM.centerX) < 1e-4 &&
      Math.abs(transform.centerZ - DEFAULT_COURT_TRANSFORM.centerZ) < 1e-4 &&
      Math.abs(transform.yawRad) < 1e-4;
    const baseY = isBaseline ? 0 : this.groundHeightAt(transform.centerX, transform.centerZ);

    const projectBaseline = (
      bx: number,
      by: number,
      bz: number
    ): [number, number, number] => {
      if (isBaseline) return [bx, by, bz];
      return transformCourtOffset(
        bx - DEFAULT_COURT_TRANSFORM.centerX,
        by,
        bz - DEFAULT_COURT_TRANSFORM.centerZ,
        transform,
        baseY
      );
    };

    if (preset === 'lobby_play') {
      if (lp?.playSubView === 'PREP') {
        return {
          pos: projectBaseline(0.65, 2.52, 5.65),
          lookAt: projectBaseline(0.25, 0.25, 0.45),
          fov: 44,
        };
      }
      switch (lp?.playExperienceId) {
        case 'solo_practice':
          return {
            pos: projectBaseline(1.45, 1.48, 5.35),
            lookAt: projectBaseline(0.25, 0.72, 1.55),
            fov: 43,
          };
        case 'team_2v2':
          return {
            pos: projectBaseline(2.85, 1.88, 6.45),
            lookAt: projectBaseline(0.35, 0.74, 1.45),
            fov: 46,
          };
        case 'uganda_tour':
        case 'kisenda':
          return {
            pos: projectBaseline(3.15, 2.08, 6.65),
            lookAt: projectBaseline(0.35, 0.78, 0.85),
            fov: 46,
          };
        case 'online_1v1':
          return {
            pos: projectBaseline(2.05, 1.62, 5.85),
            lookAt: projectBaseline(0.45, 0.7, 1.45),
            fov: 45,
          };
        case 'local_multi':
          return {
            pos: projectBaseline(2.35, 1.72, 5.95),
            lookAt: projectBaseline(0.35, 0.72, 1.55),
            fov: 45,
          };
        case 'quick_match':
        default: {
          const wp = this.resolveCameraPreset('lobby_play');
          return { pos: wp.pos, lookAt: wp.lookAt, fov: wp.fov ?? 45 };
        }
      }
    }

    if (lp?.competeViewState === 'ARENA') {
      return {
        pos: projectBaseline(2.45, 1.62, 5.65),
        lookAt: projectBaseline(0.42, 0.75, 1.65),
        fov: 45,
      };
    }
    if (lp?.competeViewState === 'CHALLENGES' || lp?.competeViewState === 'LEADERBOARDS') {
      return {
        pos: projectBaseline(2.85, 1.72, 6.15),
        lookAt: projectBaseline(0.45, 0.72, 1.25),
        fov: 45,
      };
    }
    const wp = this.resolveCameraPreset('lobby_compete');
    return { pos: wp.pos, lookAt: wp.lookAt, fov: wp.fov ?? 45 };
  }

  public resolveWalkTargetPreset(
    preset: CompoundCameraPreset
  ): { x: number; z: number; yaw: number } | null {
    const targets = this.activeDefinition.walkBounds.presetTargets;
    if (
      preset === 'gate_path' ||
      preset === 'east_clearing' ||
      preset === 'east_neighbor' ||
      preset === 'courtyard'
    ) {
      const explicit = targets?.[preset];
      if (explicit) return explicit;
      if (preset === 'courtyard') {
        const p = projectCourtLocalToWorld(2.15, 2.75, this.activeDefinition.courtTransform);
        return {
          x: p.x,
          z: p.z,
          yaw: -Math.PI * 0.45 + this.activeDefinition.courtTransform.yawRad,
        };
      }
    }
    return null;
  }

  public getOrbitBounds(isEyeViewActive: boolean): SceneModeOrbitBounds {
    if (this.mode === 'WORLD_WALK') {
      return { minDistance: 0.85, maxDistance: 16, maxPolarAngle: Math.PI * 0.485 };
    }
    if (this.mode === 'PLAY') {
      return {
        minDistance: isEyeViewActive ? 0.35 : 0.85,
        maxDistance: 128,
        maxPolarAngle: Math.PI * 0.485,
      };
    }
    return { minDistance: 0.85, maxDistance: 128, maxPolarAngle: Math.PI * 0.485 };
  }
}

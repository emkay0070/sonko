import * as THREE from 'three';
import { WorldPlaceId } from '../game/progression';
import { setActiveTerrainPlace } from './environmentFoundation';
import {
  LocationRenderContext,
  LocationSceneDefinition,
  MountedLocationInstance,
} from './locationDefinition';
import { CustomTerrainMaps } from './terrain';

export interface LocationMountResult {
  definition: LocationSceneDefinition;
  instance: MountedLocationInstance;
}

export interface LocationLifecycleDiagnostics {
  activePlaceId: WorldPlaceId | null;
  mountGeneration: number;
  mountCount: number;
  disposeCount: number;
  cancelledMountCount: number;
  isMounting: boolean;
}

/**
 * Coordinates lazy construction, rapid-switch async cancellation, and deterministic
 * disposal of active LocationSceneDefinition instances inside the host worldGroup.
 */
export class LocationLifecycleManager {
  private readonly hostGroup: THREE.Group;
  private readonly definitions: Record<WorldPlaceId, LocationSceneDefinition>;
  private activePlaceId: WorldPlaceId | null = null;
  private activeDefinition: LocationSceneDefinition | null = null;
  private mountedInstance: MountedLocationInstance | null = null;
  private mountGeneration = 0;
  private mountCount = 0;
  private disposeCount = 0;
  private cancelledMountCount = 0;
  private isMounting = false;
  private disposed = false;

  constructor(
    hostGroup: THREE.Group,
    definitions: Record<WorldPlaceId, LocationSceneDefinition>
  ) {
    this.hostGroup = hostGroup;
    this.definitions = definitions;
  }

  public getActivePlaceId(): WorldPlaceId | null {
    return this.activePlaceId;
  }

  public getActiveDefinition(): LocationSceneDefinition | null {
    return this.activeDefinition;
  }

  public getMountedInstance(): MountedLocationInstance | null {
    return this.mountedInstance;
  }

  public getMountGeneration(): number {
    return this.mountGeneration;
  }

  public getDiagnostics(): LocationLifecycleDiagnostics {
    return {
      activePlaceId: this.activePlaceId,
      mountGeneration: this.mountGeneration,
      mountCount: this.mountCount,
      disposeCount: this.disposeCount,
      cancelledMountCount: this.cancelledMountCount,
      isMounting: this.isMounting,
    };
  }

  public async mountLocation(
    placeId: WorldPlaceId,
    renderContext: LocationRenderContext
  ): Promise<LocationMountResult | null> {
    if (this.disposed) return null;

    const definition = this.definitions[placeId] ?? this.definitions.kampala_compound;
    const gen = ++this.mountGeneration;
    this.isMounting = true;

    let instance: MountedLocationInstance;
    try {
      instance = await definition.mount(renderContext);
    } catch (err) {
      if (gen === this.mountGeneration) {
        this.isMounting = false;
      }
      throw err;
    }

    if (this.disposed || gen !== this.mountGeneration) {
      this.cancelledMountCount++;
      try {
        instance.dispose();
        this.disposeCount++;
      } catch {
        // Ignore teardown errors on cancelled mounts
      }
      return null;
    }

    const previous = this.mountedInstance;
    if (previous) {
      this.hostGroup.remove(previous.group);
      try {
        previous.dispose();
      } finally {
        this.disposeCount++;
      }
      this.mountedInstance = null;
    }

    this.activePlaceId = definition.placeId;
    this.activeDefinition = definition;
    this.mountedInstance = instance;
    this.mountCount++;
    this.isMounting = false;

    setActiveTerrainPlace(definition.placeId);
    this.hostGroup.add(instance.group);

    return { definition, instance };
  }

  public update(dt: number, elapsed: number, wetness: number, camPos?: THREE.Vector3): void {
    this.mountedInstance?.update(dt, elapsed, wetness, camPos);
  }

  public setShadowsEnabled(enabled: boolean): void {
    this.mountedInstance?.setShadowsEnabled(enabled);
  }

  public applyWeatherWetness(wetness: number): void {
    this.mountedInstance?.applyWeatherWetness?.(wetness);
  }

  public applyCustomSurfaceTextures(maps: CustomTerrainMaps | null): void {
    this.mountedInstance?.applyCustomSurfaceTextures?.(maps);
  }

  public getWetnessCounters(): { calls: number; materialWrites: number } {
    return this.mountedInstance?.getWetnessCounters?.() ?? { calls: 0, materialWrites: 0 };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mountGeneration++;
    this.isMounting = false;

    if (this.mountedInstance) {
      this.hostGroup.remove(this.mountedInstance.group);
      try {
        this.mountedInstance.dispose();
      } finally {
        this.disposeCount++;
      }
      this.mountedInstance = null;
    }
    this.activeDefinition = null;
    this.activePlaceId = null;
  }
}

import type { TraditionalCourtPreviewRenderData } from '../../scene3d/sonkoCourt3D';
import {
  buildKiiyambiZoneForHouse,
  buildTraditionalNineClassTopology,
  type KiiyambiZoneSpec,
  type TraditionalHouseMarkingSpec,
} from './courtTopology';

export type TraditionalCourtPreviewMode = 'off' | 'clean' | 'sample_features';

/**
 * Isolated visual inspection payload for the Village Compound (Phase 09B).
 * Demonstrates rectangular 9-class geometry (P1–P7, S1–S2, central X),
 * individual non-color house markings, protected withdrawn house indicator,
 * and temporary Kiiyambi semicircular assistance geometry without activating gameplay.
 */
export function buildTraditionalCompoundPreviewData(
  mode: Exclude<TraditionalCourtPreviewMode, 'off'>
): TraditionalCourtPreviewRenderData {
  const topology = buildTraditionalNineClassTopology();

  if (mode === 'clean') {
    return {
      topology,
      regionHouses: {},
      kiiyambiZones: [],
      highlightRegionIds: [],
      targetRegionId: null,
      showStartAndExitMarkers: true,
    };
  }

  const regionHouses: Record<string, TraditionalHouseMarkingSpec> = {
    P2: {
      ownerId: 'preview_kato',
      ownerLabel: 'Kato',
      initial: 'K',
      symbol: 'sun',
      stencil: 'sunburst',
      color: '#166534',
      accentColor: '#FDE047',
      isProtectedLoserHouse: false,
    },
    P4: {
      ownerId: 'preview_namukasa',
      ownerLabel: 'Namukasa',
      initial: 'N',
      symbol: 'waves',
      stencil: 'basket_weave',
      color: '#991B1B',
      accentColor: '#FDBA74',
      isProtectedLoserHouse: false,
    },
    P6: {
      ownerId: 'preview_auma_withdrawn',
      ownerLabel: 'Auma (Withdrawn)',
      initial: 'A',
      symbol: 'diamond',
      stencil: 'crested_crown',
      color: '#475569',
      accentColor: '#E2E8F0',
      isProtectedLoserHouse: true,
    },
  };

  const kiiyambiZones: KiiyambiZoneSpec[] = [
    buildKiiyambiZoneForHouse(topology, 'P2', 'left'),
    buildKiiyambiZoneForHouse(topology, 'P4', 'left'),
  ].filter((z): z is KiiyambiZoneSpec => z !== null);

  return {
    topology,
    regionHouses,
    kiiyambiZones,
    highlightRegionIds: ['P3', 'P5'],
    targetRegionId: 'S1',
    showStartAndExitMarkers: true,
  };
}

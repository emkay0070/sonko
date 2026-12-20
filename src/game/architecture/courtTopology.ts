import { buildCourtSquares } from '../courtLayout';
import type { CourtSize, CourtSquare } from '../types';

/**
 * Normalized 2D court coordinates in [0, 1] x [0, 1] space
 * unless extended beyond boundaries (e.g., READY exit throws or Kiiyambi arcs).
 * Convention follows existing courtyard layout:
 * - y = 1.0 edge is START / baseline end
 * - y = 0.0 edge is FAR END / EXIT
 * - x = 0.0 is LEFT, x = 1.0 is RIGHT
 */
export interface Point2D {
  x: number;
  y: number;
}

export type GameplayDisciplineId =
  | 'digital_sonko'
  | 'traditional_sonko'
  | 'kisenda'
  | 'competition_future';

export type CourtTopologyId =
  | 'digital_5'
  | 'digital_10'
  | 'traditional_sonko_9'
  | 'traditional_sonko_9_d_end'
  | 'kisenda_reserved'
  | 'competition_reserved';

export type TopologyStatus = 'ACTIVE' | 'PLANNED_FOUNDATION' | 'RESERVED_STUB';

export type CourtRegionShape = 'rectangle' | 'triangle' | 'polygon';

export type ChalkSymbolId = 'diamond' | 'sun' | 'spiral' | 'chevron' | 'cross_bars' | 'waves';

export interface TraditionalHouseMarkingSpec {
  ownerId: string;
  ownerLabel: string;
  initial: string;
  symbol: ChalkSymbolId;
  /** Compatible existing cosmetic chalk stencil pattern */
  stencil?: 'basket_weave' | 'sunburst' | 'royal_drums' | 'crested_crown';
  color: string;
  accentColor: string;
  /** Subtle indicator when preserved after owner's withdrawal */
  isProtectedLoserHouse?: boolean;
}

export interface TraditionalCourtRowWeights {
  p1: number;
  p2: number;
  centralX: number;
  p7: number;
  sPair: number;
}

/**
 * Configurable geometric proportions for Traditional SONKO X-Court.
 * Official physical yard measurements are intentionally NOT invented;
 * all normalized ratios and boundary tolerances may be calibrated centrally.
 */
export interface TraditionalCourtDimensionsConfig {
  leftMarginNorm: number;
  rightMarginNorm: number;
  topMarginNorm: number;
  bottomMarginNorm: number;
  rowWeights: TraditionalCourtRowWeights;
  lineWidthNorm: number;
  lineToleranceNorm: number;
  startZoneOffsetNorm: number;
  farExitZoneOffsetNorm: number;
  /** Physical width-to-length court footprint ratio (width / length) for isotropic arcs */
  footprintWidthToLength: number;
  defaultKiiyambiRadiusNormX: number;
}

export const DEFAULT_TRADITIONAL_COURT_CONFIG: TraditionalCourtDimensionsConfig = {
  leftMarginNorm: 0.21,
  rightMarginNorm: 0.79,
  topMarginNorm: 0.09,
  bottomMarginNorm: 0.88,
  rowWeights: {
    p1: 0.165,
    p2: 0.165,
    centralX: 0.34,
    p7: 0.165,
    sPair: 0.165,
  },
  lineWidthNorm: 0.014,
  lineToleranceNorm: 0.014,
  startZoneOffsetNorm: 0.062,
  farExitZoneOffsetNorm: 0.055,
  footprintWidthToLength: 2.6 / 6.8,
  defaultKiiyambiRadiusNormX: 0.13,
};

export interface CourtRegionSpec {
  /** Stable identifier (e.g., 'P1'..'P7', 'S1', 'S2', or 'sq_1'..'sq_10') */
  id: string;
  /** Target progression rank (1..N); null for non-target/home turnaround regions */
  progressionOrder: number | null;
  /** Display label rendered on chalk / HUD */
  label: string;
  shape: CourtRegionShape;
  /** Ordered polygon vertices (clockwise or counter-clockwise) in normalized court space */
  vertices: Point2D[];
  /** Traversal tier from start (0) toward far end */
  tierIndex: number;
  side: 'center' | 'left' | 'right' | 'start_side' | 'far_side';
  /** Whether a player can claim this region as a House */
  claimable: boolean;
  /** True for non-claimable turnaround/home arch in Digital variants */
  isHomeTurnaround?: boolean;
  /** Shared identifier for paired OPEN sections (e.g. P4/P5, S1/S2, or digital double rows) */
  pairGroupId?: string;
}

export interface CourtLineSegment {
  id: string;
  a: Point2D;
  b: Point2D;
  kind: 'perimeter' | 'divider' | 'diagonal_x';
}

export interface CourtAnchorZone {
  id: string;
  kind: 'start_zone' | 'far_exit_zone' | 'kiiyambi_slot';
  attachedRegionId?: string;
  side?: 'left' | 'right';
  center: Point2D;
  radiusNorm?: number;
  radiusNormY?: number;
  /** Semicircle half-space outward normal direction for Kiiyambi slots */
  outwardNormalX?: -1 | 1;
  dimensionStatus: 'DEFINED' | 'PROVISIONAL_UNSPECIFIED';
}

export interface KiiyambiZoneSpec {
  id: string;
  attachedRegionId: string;
  side: 'left' | 'right';
  /** Anchor midpoint along the exterior court boundary beside the obstructing house */
  center: Point2D;
  /** Horizontal half-axis in normalized X space (single-foot landing width) */
  radiusNormX: number;
  /** Vertical half-axis in normalized Y space (aspect-corrected to stay circular in 3D) */
  radiusNormY: number;
  /** Outward direction from boundary edge (-1 = left outside court, +1 = right outside court) */
  outwardNormalX: -1 | 1;
  /** Architectural status: never permanently active */
  activationModel: 'TEMPORARY_GRANT_ONLY';
}

export interface TraversalTierSpec {
  tierIndex: number;
  regionIds: string[];
  pairGroupId?: string;
  isOpenSection: boolean;
}

export interface CourtTopologySpec {
  id: CourtTopologyId;
  label: string;
  discipline: GameplayDisciplineId;
  status: TopologyStatus;
  shapeVariant: 'rectangular' | 'rounded_d_end_provisional';
  /** Traditional central X intersection is a structural intersection, never a claimable class */
  hasCentralXIntersection: boolean;
  centralXCenter?: Point2D;
  boundsNorm?: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  aspectRatioSpec: {
    widthToLengthRatio: number | null;
    lineWidthNorm: number;
    lineToleranceNorm?: number;
    dimensionStatus: 'DEFINED' | 'UNSPECIFIED_PENDING_OWNER';
  };
  regions: CourtRegionSpec[];
  lineSegments: CourtLineSegment[];
  anchorZones: CourtAnchorZone[];
  outboundTiers: TraversalTierSpec[];
}

export interface PolygonRegionHitResult {
  region: CourtRegionSpec | null;
  insideRegion: boolean;
  minEdgeDistance: number;
  minSegmentDistance: number;
  nearestSegmentId: string | null;
  nearestSegmentKind: CourtLineSegment['kind'] | null;
  isOnLine: boolean;
  isOutsideCourt: boolean;
}

export type TraditionalStoneLandingVerdict =
  | 'CLEAN'
  | 'FAR_EXIT_CLEAN'
  | 'LINE_FOUL'
  | 'WRONG_CLASS_FOUL'
  | 'OUTSIDE_FOUL';

export interface TraditionalStoneLandingResult {
  verdict: TraditionalStoneLandingVerdict;
  landedRegionId: string | null;
  hit: PolygonRegionHitResult;
  effectiveClearance: number;
}

export type TraditionalHouseClaimVerdict =
  | 'CLAIMABLE'
  | 'LINE_FOUL'
  | 'ALREADY_OWNED_FOUL'
  | 'UNCLAIMABLE_FOUL'
  | 'OUTSIDE_FOUL';

export interface TraditionalHouseClaimResult {
  verdict: TraditionalHouseClaimVerdict;
  regionId: string | null;
  hit: PolygonRegionHitResult;
}

export interface KiiyambiEvaluationResult {
  isInsideArc: boolean;
  isPermitted: boolean;
  matchedZone: KiiyambiZoneSpec | null;
  reason: 'GRANT_MATCHED' | 'FORBIDDEN_DURING_READY' | 'NO_GRANT_FOR_ZONE' | 'OUTSIDE_SEMICIRCLE';
}

/**
 * Ray-casting point-in-polygon check supporting rectangles, triangles, and arbitrary polygons.
 */
export function isPointInPolygon(p: Point2D, vertices: Point2D[]): boolean {
  if (vertices.length < 3) return false;
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].x;
    const yi = vertices[i].y;
    const xj = vertices[j].x;
    const yj = vertices[j].y;

    const intersects =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/**
 * Shortest Euclidean distance from point `p` to finite segment `a -> b`.
 */
export function distancePointToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 1e-12) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projX = a.x + t * dx;
  const projY = a.y + t * dy;
  return Math.hypot(p.x - projX, p.y - projY);
}

/**
 * Minimum distance from point `p` to any boundary edge of a polygon region
 * (handles diagonal X edges accurately as well as rectangular edges).
 */
export function minDistanceToPolygonEdges(p: Point2D, vertices: Point2D[]): number {
  if (vertices.length < 2) return Number.POSITIVE_INFINITY;
  let minDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const d = distancePointToSegment(p, a, b);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export function getPolygonCentroid(vertices: Point2D[]): Point2D {
  if (vertices.length === 0) return { x: 0.5, y: 0.5 };
  let sx = 0;
  let sy = 0;
  for (const v of vertices) {
    sx += v.x;
    sy += v.y;
  }
  return { x: sx / vertices.length, y: sy / vertices.length };
}

/**
 * Compute incenter/visual label anchor inside a polygon (better centered than vertex mean for triangles).
 */
export function getRegionVisualLabelPoint(region: CourtRegionSpec): Point2D {
  if (region.shape === 'triangle' && region.vertices.length === 3) {
    const [a, b, c] = region.vertices;
    const lenA = Math.hypot(b.x - c.x, b.y - c.y);
    const lenB = Math.hypot(a.x - c.x, a.y - c.y);
    const lenC = Math.hypot(a.x - b.x, a.y - b.y);
    const perim = lenA + lenB + lenC;
    if (perim > 1e-6) {
      return {
        x: (lenA * a.x + lenB * b.x + lenC * c.x) / perim,
        y: (lenA * a.y + lenB * b.y + lenC * c.y) / perim,
      };
    }
  }
  return getPolygonCentroid(region.vertices);
}

/**
 * Geometry-agnostic hit evaluation suitable for both client and server validation.
 * Checks ALL chalk line segments (perimeter, dividers, X diagonals, and shared vertices)
 * against `lineTolerance` before returning a clean interior region hit.
 */
export function evaluateTopologyRegionHit(
  topology: CourtTopologySpec,
  point: Point2D,
  lineTolerance = topology.aspectRatioSpec.lineToleranceNorm ?? topology.aspectRatioSpec.lineWidthNorm
): PolygonRegionHitResult {
  let minSegmentDistance = Number.POSITIVE_INFINITY;
  let nearestSegmentId: string | null = null;
  let nearestSegmentKind: CourtLineSegment['kind'] | null = null;

  for (const seg of topology.lineSegments) {
    const segDist = distancePointToSegment(point, seg.a, seg.b);
    if (segDist < minSegmentDistance) {
      minSegmentDistance = segDist;
      nearestSegmentId = seg.id;
      nearestSegmentKind = seg.kind;
    }
  }

  let matchedRegion: CourtRegionSpec | null = null;
  let matchedRegionEdgeDistance = Number.POSITIVE_INFINITY;

  for (const region of topology.regions) {
    if (isPointInPolygon(point, region.vertices)) {
      matchedRegion = region;
      matchedRegionEdgeDistance = minDistanceToPolygonEdges(point, region.vertices);
      break;
    }
  }

  const effectiveEdgeDist = Number.isFinite(minSegmentDistance)
    ? Math.min(matchedRegionEdgeDistance, minSegmentDistance)
    : matchedRegionEdgeDistance;

  const isOnLine = effectiveEdgeDist <= lineTolerance;

  // If no explicit line segment matched closer than edges (e.g., degenerate polygon), track closest edge
  if (matchedRegion === null && !Number.isFinite(minSegmentDistance)) {
    for (const region of topology.regions) {
      const d = minDistanceToPolygonEdges(point, region.vertices);
      if (d < effectiveEdgeDist) {
        minSegmentDistance = d;
      }
    }
  }

  return {
    region: matchedRegion,
    insideRegion: matchedRegion !== null,
    minEdgeDistance: effectiveEdgeDist,
    minSegmentDistance: Number.isFinite(minSegmentDistance) ? minSegmentDistance : effectiveEdgeDist,
    nearestSegmentId,
    nearestSegmentKind,
    isOnLine,
    isOutsideCourt: matchedRegion === null && !isOnLine,
  };
}

/**
 * Evaluate Ekyana stone landing in Traditional SONKO (client & server shared).
 * Supports configurable `stoneRadiusNorm` and `lineToleranceNorm`, plus far-end exit during READY.
 */
export function evaluateTraditionalStoneLanding(
  topology: CourtTopologySpec,
  point: Point2D,
  targetRegionId: string | null,
  options?: {
    lineToleranceNorm?: number;
    stoneRadiusNorm?: number;
    isReadyExitThrow?: boolean;
  }
): TraditionalStoneLandingResult {
  const baseTol =
    options?.lineToleranceNorm ??
    topology.aspectRatioSpec.lineToleranceNorm ??
    topology.aspectRatioSpec.lineWidthNorm;
  const stoneRadius = Math.max(0, options?.stoneRadiusNorm ?? 0);
  const effectiveClearance = baseTol + stoneRadius;

  const hit = evaluateTopologyRegionHit(topology, point, effectiveClearance);

  if (options?.isReadyExitThrow) {
    const topBound = topology.boundsNorm?.top ?? 0.09;
    const leftBound = topology.boundsNorm?.left ?? 0.21;
    const rightBound = topology.boundsNorm?.right ?? 0.79;
    // Far-exit READY throw must clear far end beyond outer top line without resting on border
    if (
      point.y < topBound - effectiveClearance &&
      point.x >= leftBound - 0.14 &&
      point.x <= rightBound + 0.14 &&
      !hit.isOnLine
    ) {
      return {
        verdict: 'FAR_EXIT_CLEAN',
        landedRegionId: 'far_exit_zone',
        hit,
        effectiveClearance,
      };
    }
  }

  if (hit.isOnLine) {
    return {
      verdict: 'LINE_FOUL',
      landedRegionId: hit.region?.id ?? null,
      hit,
      effectiveClearance,
    };
  }

  if (!hit.insideRegion || !hit.region) {
    return {
      verdict: 'OUTSIDE_FOUL',
      landedRegionId: null,
      hit,
      effectiveClearance,
    };
  }

  if (targetRegionId && hit.region.id !== targetRegionId) {
    return {
      verdict: 'WRONG_CLASS_FOUL',
      landedRegionId: hit.region.id,
      hit,
      effectiveClearance,
    };
  }

  return {
    verdict: 'CLEAN',
    landedRegionId: hit.region.id,
    hit,
    effectiveClearance,
  };
}

/**
 * Evaluate backward over-shoulder stone throw for claiming a House (B9 / Sections 6 & 10).
 * In Traditional SONKO, all 9 classes (P1..P7, S1, S2) are claimable unless already owned or on a line.
 */
export function evaluateTraditionalBackwardClaim(
  topology: CourtTopologySpec,
  point: Point2D,
  ownedRegionIds: Iterable<string>,
  options?: {
    lineToleranceNorm?: number;
    stoneRadiusNorm?: number;
  }
): TraditionalHouseClaimResult {
  const baseTol =
    options?.lineToleranceNorm ??
    topology.aspectRatioSpec.lineToleranceNorm ??
    topology.aspectRatioSpec.lineWidthNorm;
  const stoneRadius = Math.max(0, options?.stoneRadiusNorm ?? 0);
  const hit = evaluateTopologyRegionHit(topology, point, baseTol + stoneRadius);

  if (hit.isOnLine) {
    return {
      verdict: 'LINE_FOUL',
      regionId: hit.region?.id ?? null,
      hit,
    };
  }

  if (!hit.insideRegion || !hit.region) {
    return {
      verdict: 'OUTSIDE_FOUL',
      regionId: null,
      hit,
    };
  }

  if (!hit.region.claimable) {
    return {
      verdict: 'UNCLAIMABLE_FOUL',
      regionId: hit.region.id,
      hit,
    };
  }

  const ownedSet = ownedRegionIds instanceof Set ? ownedRegionIds : new Set(ownedRegionIds);
  if (ownedSet.has(hit.region.id)) {
    return {
      verdict: 'ALREADY_OWNED_FOUL',
      regionId: hit.region.id,
      hit,
    };
  }

  return {
    verdict: 'CLAIMABLE',
    regionId: hit.region.id,
    hit,
  };
}

/**
 * Build an optional Kiiyambi semicircular assistance slot adjacent to the given house region
 * outside the left or right court boundary. Never activated by default.
 */
export function buildKiiyambiZoneForHouse(
  topology: CourtTopologySpec,
  regionId: string,
  side: 'left' | 'right',
  radiusNormX = DEFAULT_TRADITIONAL_COURT_CONFIG.defaultKiiyambiRadiusNormX,
  footprintWidthToLength = DEFAULT_TRADITIONAL_COURT_CONFIG.footprintWidthToLength
): KiiyambiZoneSpec | null {
  const region = topology.regions.find((r) => r.id === regionId);
  if (!region || !region.claimable) return null;

  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const v of region.vertices) {
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }

  const courtLeft = topology.boundsNorm?.left ?? DEFAULT_TRADITIONAL_COURT_CONFIG.leftMarginNorm;
  const courtRight = topology.boundsNorm?.right ?? DEFAULT_TRADITIONAL_COURT_CONFIG.rightMarginNorm;

  const anchorX = side === 'left' ? courtLeft : courtRight;
  const anchorY = (minY + maxY) * 0.5;
  const outwardNormalX: -1 | 1 = side === 'left' ? -1 : 1;

  return {
    id: `kiiyambi_${region.id}_${side}`,
    attachedRegionId: region.id,
    side,
    center: { x: anchorX, y: anchorY },
    radiusNormX,
    radiusNormY: radiusNormX * footprintWidthToLength,
    outwardNormalX,
    activationModel: 'TEMPORARY_GRANT_ONLY',
  };
}

/**
 * Check whether a foot landing point lies strictly inside the exterior Kiiyambi semicircle
 * (half-disk outside the court perimeter edge, keeping clear of the chalk perimeter stroke).
 */
export function isPointInKiiyambiZone(
  zone: KiiyambiZoneSpec,
  point: Point2D,
  lineTolerance = DEFAULT_TRADITIONAL_COURT_CONFIG.lineToleranceNorm
): boolean {
  const dx = point.x - zone.center.x;
  const dy = point.y - zone.center.y;
  // Must step OUTSIDE the court boundary edge into the outward half-plane
  const outwardDepth = dx * zone.outwardNormalX;
  if (outwardDepth <= lineTolerance * 0.5) return false;
  const normDist = Math.hypot(dx / Math.max(1e-6, zone.radiusNormX), dy / Math.max(1e-6, zone.radiusNormY));
  return normDist <= 1.0;
}

/**
 * Evaluate multiple independent temporary Kiiyambi grants for a player's outside single-foot step.
 * Enforces Section 8 & B5: Kiiyambi is never allowed during READY and is never permanently active.
 */
export function evaluateKiiyambiLanding(
  zones: KiiyambiZoneSpec[],
  point: Point2D,
  options: {
    isReadyPhase: boolean;
    grantedRegionIds: Iterable<string>;
    lineTolerance?: number;
  }
): KiiyambiEvaluationResult {
  const matchedZone =
    zones.find((z) => isPointInKiiyambiZone(z, point, options.lineTolerance)) ?? null;

  if (!matchedZone) {
    return {
      isInsideArc: false,
      isPermitted: false,
      matchedZone: null,
      reason: 'OUTSIDE_SEMICIRCLE',
    };
  }

  if (options.isReadyPhase) {
    return {
      isInsideArc: true,
      isPermitted: false,
      matchedZone,
      reason: 'FORBIDDEN_DURING_READY',
    };
  }

  const grantSet =
    options.grantedRegionIds instanceof Set
      ? options.grantedRegionIds
      : new Set(options.grantedRegionIds);

  if (!grantSet.has(matchedZone.attachedRegionId)) {
    return {
      isInsideArc: true,
      isPermitted: false,
      matchedZone,
      reason: 'NO_GRANT_FOR_ZONE',
    };
  }

  return {
    isInsideArc: true,
    isPermitted: true,
    matchedZone,
    reason: 'GRANT_MATCHED',
  };
}

function rectToVertices(x: number, y: number, w: number, h: number): Point2D[] {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

function rectSegments(idPrefix: string, x: number, y: number, w: number, h: number): CourtLineSegment[] {
  const tl = { x, y };
  const tr = { x: x + w, y };
  const br = { x: x + w, y: y + h };
  const bl = { x, y: y + h };
  return [
    { id: `${idPrefix}_top`, a: tl, b: tr, kind: 'divider' },
    { id: `${idPrefix}_right`, a: tr, b: br, kind: 'perimeter' },
    { id: `${idPrefix}_bottom`, a: br, b: bl, kind: 'divider' },
    { id: `${idPrefix}_left`, a: bl, b: tl, kind: 'perimeter' },
  ];
}

/**
 * Non-destructive adapter wrapping existing Digital 5-square & 10-square courts
 * into the unified CourtTopologySpec model without altering courtLayout.ts.
 */
export function legacySquaresToTopology(courtSize: CourtSize): CourtTopologySpec {
  const squares: CourtSquare[] = buildCourtSquares(courtSize);
  const regions: CourtRegionSpec[] = squares.map((sq) => ({
    id: `sq_${sq.id}`,
    progressionOrder: sq.isHome ? null : sq.id,
    label: sq.isHome ? `${sq.id}` : `${sq.id}`,
    shape: 'rectangle',
    vertices: rectToVertices(sq.x, sq.y, sq.w, sq.h),
    tierIndex: sq.row,
    side: sq.side,
    claimable: !sq.isHome,
    isHomeTurnaround: sq.isHome,
    pairGroupId: sq.isDouble ? `digital_row_${sq.row}` : undefined,
  }));

  const lineSegments: CourtLineSegment[] = squares.flatMap((sq) =>
    rectSegments(`sq_${sq.id}`, sq.x, sq.y, sq.w, sq.h)
  );

  const tierMap = new Map<number, CourtRegionSpec[]>();
  for (const reg of regions) {
    const list = tierMap.get(reg.tierIndex) ?? [];
    list.push(reg);
    tierMap.set(reg.tierIndex, list);
  }

  const outboundTiers: TraversalTierSpec[] = Array.from(tierMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([tierIndex, regs]) => ({
      tierIndex,
      regionIds: regs.map((r) => r.id),
      pairGroupId: regs[0]?.pairGroupId,
      isOpenSection: regs.length > 1,
    }));

  return {
    id: courtSize === 5 ? 'digital_5' : 'digital_10',
    label: courtSize === 5 ? 'Quick 5-Square (Digital)' : 'Classic 10-Square (Digital)',
    discipline: 'digital_sonko',
    status: 'ACTIVE',
    shapeVariant: 'rectangular',
    hasCentralXIntersection: false,
    aspectRatioSpec: {
      widthToLengthRatio: null,
      lineWidthNorm: 0.016,
      lineToleranceNorm: 0.016,
      dimensionStatus: 'DEFINED',
    },
    regions,
    lineSegments,
    anchorZones: [
      {
        id: 'digital_start',
        kind: 'start_zone',
        center: { x: 0.5, y: 0.945 },
        dimensionStatus: 'DEFINED',
      },
    ],
    outboundTiers,
  };
}

/**
 * Configurable rectangular 9-class Traditional SONKO X-Court builder (P1–P7, S1–S2).
 * Exact physical yard measurements and D-end variation remain pending owner clarification
 * per docs/SONKO_TRADITIONAL_GAMEPLAY_RULES_V1.0.md (Sections 2 & 13).
 *
 * Orientation (from START y ~ 0.94 toward FAR END y ~ 0.03):
 * - Tier 0 (closest start): P1 (rectangle)
 * - Tier 1: P2 (rectangle)
 * - Central X box divided by 2 diagonals into 4 actual polygon triangles:
 *   - P3 (start_side triangle)
 *   - P4 (left triangle) + P5 (right triangle) [OPEN]
 *   - P6 (far_side triangle)
 * - Tier 5: P7 (rectangle)
 * - Tier 6 (closest far exit): S1 (left) + S2 (right) [OPEN]
 */
export function buildTraditionalNineClassTopology(
  overrides?: Partial<TraditionalCourtDimensionsConfig>
): CourtTopologySpec {
  const rowWeights: TraditionalCourtRowWeights = {
    ...DEFAULT_TRADITIONAL_COURT_CONFIG.rowWeights,
    ...(overrides?.rowWeights ?? {}),
  };
  const cfg: TraditionalCourtDimensionsConfig = {
    ...DEFAULT_TRADITIONAL_COURT_CONFIG,
    ...overrides,
    rowWeights,
  };

  const left = cfg.leftMarginNorm;
  const right = cfg.rightMarginNorm;
  const midX = (left + right) * 0.5;
  const totalSpanY = Math.max(0.2, cfg.bottomMarginNorm - cfg.topMarginNorm);
  const weightSum =
    rowWeights.sPair + rowWeights.p7 + rowWeights.centralX + rowWeights.p2 + rowWeights.p1;

  const hS = (rowWeights.sPair / weightSum) * totalSpanY;
  const hP7 = (rowWeights.p7 / weightSum) * totalSpanY;
  const hX = (rowWeights.centralX / weightSum) * totalSpanY;
  const hP2 = (rowWeights.p2 / weightSum) * totalSpanY;
  const hP1 = (rowWeights.p1 / weightSum) * totalSpanY;

  const ySTop = cfg.topMarginNorm;
  const ySBottom = ySTop + hS;
  const yXTop = ySBottom + hP7;
  const yXBottom = yXTop + hX;
  const yXMid = (yXTop + yXBottom) * 0.5;
  const yP2Bottom = yXBottom + hP2;
  const yP1Bottom = yP2Bottom + hP1;

  const regions: CourtRegionSpec[] = [
    {
      id: 'P1',
      progressionOrder: 1,
      label: 'P1',
      shape: 'rectangle',
      vertices: rectToVertices(left, yP2Bottom, right - left, yP1Bottom - yP2Bottom),
      tierIndex: 0,
      side: 'center',
      claimable: true,
    },
    {
      id: 'P2',
      progressionOrder: 2,
      label: 'P2',
      shape: 'rectangle',
      vertices: rectToVertices(left, yXBottom, right - left, yP2Bottom - yXBottom),
      tierIndex: 1,
      side: 'center',
      claimable: true,
    },
    {
      id: 'P3',
      progressionOrder: 3,
      label: 'P3',
      shape: 'triangle',
      vertices: [
        { x: left, y: yXBottom },
        { x: right, y: yXBottom },
        { x: midX, y: yXMid },
      ],
      tierIndex: 2,
      side: 'start_side',
      claimable: true,
    },
    {
      id: 'P4',
      progressionOrder: 4,
      label: 'P4',
      shape: 'triangle',
      vertices: [
        { x: left, y: yXTop },
        { x: midX, y: yXMid },
        { x: left, y: yXBottom },
      ],
      tierIndex: 3,
      side: 'left',
      claimable: true,
      pairGroupId: 'OPEN_CENTRAL_P4_P5',
    },
    {
      id: 'P5',
      progressionOrder: 5,
      label: 'P5',
      shape: 'triangle',
      vertices: [
        { x: right, y: yXTop },
        { x: right, y: yXBottom },
        { x: midX, y: yXMid },
      ],
      tierIndex: 3,
      side: 'right',
      claimable: true,
      pairGroupId: 'OPEN_CENTRAL_P4_P5',
    },
    {
      id: 'P6',
      progressionOrder: 6,
      label: 'P6',
      shape: 'triangle',
      vertices: [
        { x: left, y: yXTop },
        { x: right, y: yXTop },
        { x: midX, y: yXMid },
      ],
      tierIndex: 4,
      side: 'far_side',
      claimable: true,
    },
    {
      id: 'P7',
      progressionOrder: 7,
      label: 'P7',
      shape: 'rectangle',
      vertices: rectToVertices(left, ySBottom, right - left, yXTop - ySBottom),
      tierIndex: 5,
      side: 'center',
      claimable: true,
    },
    {
      id: 'S1',
      progressionOrder: 8,
      label: 'S1',
      shape: 'rectangle',
      vertices: rectToVertices(left, ySTop, midX - left, ySBottom - ySTop),
      tierIndex: 6,
      side: 'left',
      claimable: true,
      pairGroupId: 'OPEN_FAR_S1_S2',
    },
    {
      id: 'S2',
      progressionOrder: 9,
      label: 'S2',
      shape: 'rectangle',
      vertices: rectToVertices(midX, ySTop, right - midX, ySBottom - ySTop),
      tierIndex: 6,
      side: 'right',
      claimable: true,
      pairGroupId: 'OPEN_FAR_S1_S2',
    },
  ];

  const lineSegments: CourtLineSegment[] = [
    // Outer rectangle
    { id: 'outer_top', a: { x: left, y: ySTop }, b: { x: right, y: ySTop }, kind: 'perimeter' },
    { id: 'outer_right', a: { x: right, y: ySTop }, b: { x: right, y: yP1Bottom }, kind: 'perimeter' },
    { id: 'outer_bottom', a: { x: right, y: yP1Bottom }, b: { x: left, y: yP1Bottom }, kind: 'perimeter' },
    { id: 'outer_left', a: { x: left, y: yP1Bottom }, b: { x: left, y: ySTop }, kind: 'perimeter' },
    // Horizontal dividers
    { id: 'div_s_p7', a: { x: left, y: ySBottom }, b: { x: right, y: ySBottom }, kind: 'divider' },
    { id: 'div_p7_x', a: { x: left, y: yXTop }, b: { x: right, y: yXTop }, kind: 'divider' },
    { id: 'div_x_p2', a: { x: left, y: yXBottom }, b: { x: right, y: yXBottom }, kind: 'divider' },
    { id: 'div_p2_p1', a: { x: left, y: yP2Bottom }, b: { x: right, y: yP2Bottom }, kind: 'divider' },
    // S1 | S2 center divider
    { id: 'div_s1_s2', a: { x: midX, y: ySTop }, b: { x: midX, y: ySBottom }, kind: 'divider' },
    // Central X diagonals (borders only — intersection is not an independent class)
    { id: 'diag_tl_br', a: { x: left, y: yXTop }, b: { x: right, y: yXBottom }, kind: 'diagonal_x' },
    { id: 'diag_tr_bl', a: { x: right, y: yXTop }, b: { x: left, y: yXBottom }, kind: 'diagonal_x' },
  ];

  const anchorZones: CourtAnchorZone[] = [
    {
      id: 'traditional_start_end',
      kind: 'start_zone',
      center: { x: midX, y: Math.min(0.985, yP1Bottom + cfg.startZoneOffsetNorm) },
      dimensionStatus: 'PROVISIONAL_UNSPECIFIED',
    },
    {
      id: 'traditional_far_exit',
      kind: 'far_exit_zone',
      center: { x: midX, y: Math.max(0.015, ySTop - cfg.farExitZoneOffsetNorm) },
      dimensionStatus: 'PROVISIONAL_UNSPECIFIED',
    },
  ];

  const outboundTiers: TraversalTierSpec[] = [
    { tierIndex: 0, regionIds: ['P1'], isOpenSection: false },
    { tierIndex: 1, regionIds: ['P2'], isOpenSection: false },
    { tierIndex: 2, regionIds: ['P3'], isOpenSection: false },
    {
      tierIndex: 3,
      regionIds: ['P4', 'P5'],
      pairGroupId: 'OPEN_CENTRAL_P4_P5',
      isOpenSection: true,
    },
    { tierIndex: 4, regionIds: ['P6'], isOpenSection: false },
    { tierIndex: 5, regionIds: ['P7'], isOpenSection: false },
    {
      tierIndex: 6,
      regionIds: ['S1', 'S2'],
      pairGroupId: 'OPEN_FAR_S1_S2',
      isOpenSection: true,
    },
  ];

  return {
    id: 'traditional_sonko_9',
    label: 'Traditional Nine-Class X-Court (P1–P7, S1–S2)',
    discipline: 'traditional_sonko',
    status: 'ACTIVE',
    shapeVariant: 'rectangular',
    hasCentralXIntersection: true,
    centralXCenter: { x: midX, y: yXMid },
    boundsNorm: { left, right, top: ySTop, bottom: yP1Bottom },
    aspectRatioSpec: {
      widthToLengthRatio: null,
      lineWidthNorm: cfg.lineWidthNorm,
      lineToleranceNorm: cfg.lineToleranceNorm,
      dimensionStatus: 'UNSPECIFIED_PENDING_OWNER',
    },
    regions,
    lineSegments,
    anchorZones,
    outboundTiers,
  };
}

/**
 * Future D-end variation preserved architecturally per Section 2 & Blocker B6.
 * Keeps rectangular court baseline separate until owner clarifies rounded D-end placement.
 */
function buildTraditionalNineClassDEndProvisional(): CourtTopologySpec {
  const base = buildTraditionalNineClassTopology();
  return {
    ...base,
    id: 'traditional_sonko_9_d_end',
    label: 'Traditional Nine-Class X-Court (D-End Variation — Provisional)',
    status: 'RESERVED_STUB',
    shapeVariant: 'rounded_d_end_provisional',
  };
}

export const COURT_TOPOLOGY_REGISTRY: Record<CourtTopologyId, CourtTopologySpec> = {
  digital_5: legacySquaresToTopology(5),
  digital_10: legacySquaresToTopology(10),
  traditional_sonko_9: buildTraditionalNineClassTopology(),
  traditional_sonko_9_d_end: buildTraditionalNineClassDEndProvisional(),
  kisenda_reserved: {
    id: 'kisenda_reserved',
    label: 'Kisenda Court (Reserved)',
    discipline: 'kisenda',
    status: 'RESERVED_STUB',
    shapeVariant: 'rectangular',
    hasCentralXIntersection: false,
    aspectRatioSpec: {
      widthToLengthRatio: null,
      lineWidthNorm: 0.015,
      lineToleranceNorm: 0.015,
      dimensionStatus: 'UNSPECIFIED_PENDING_OWNER',
    },
    regions: [],
    lineSegments: [],
    anchorZones: [],
    outboundTiers: [],
  },
  competition_reserved: {
    id: 'competition_reserved',
    label: 'National & International Competition Court (Reserved)',
    discipline: 'competition_future',
    status: 'RESERVED_STUB',
    shapeVariant: 'rectangular',
    hasCentralXIntersection: false,
    aspectRatioSpec: {
      widthToLengthRatio: null,
      lineWidthNorm: 0.016,
      lineToleranceNorm: 0.016,
      dimensionStatus: 'UNSPECIFIED_PENDING_OWNER',
    },
    regions: [],
    lineSegments: [],
    anchorZones: [],
    outboundTiers: [],
  },
};

export function getCourtTopologySpec(id: CourtTopologyId): CourtTopologySpec {
  return COURT_TOPOLOGY_REGISTRY[id];
}

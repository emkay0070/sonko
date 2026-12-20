import assert from 'node:assert/strict';
import {
  buildKiiyambiZoneForHouse,
  buildTraditionalNineClassTopology,
  evaluateKiiyambiLanding,
  evaluateTopologyRegionHit,
  evaluateTraditionalBackwardClaim,
  evaluateTraditionalStoneLanding,
  getCourtTopologySpec,
  getRegionVisualLabelPoint,
  isPointInKiiyambiZone,
  isPointInPolygon,
} from '../src/game/architecture/courtTopology.ts';
import { isRulesetLaunchable } from '../src/game/architecture/rulesetRegistry.ts';

function runTest(name: string, fn: () => void) {
  fn();
  console.log(`PASS: ${name}`);
}

runTest('Traditional 9-class topology has exact claimable classes P1-P7 & S1-S2 and non-claimable X intersection', () => {
  const topo = buildTraditionalNineClassTopology();
  assert.equal(topo.regions.length, 9);
  assert.deepEqual(
    topo.regions.map((r) => r.id),
    ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'S1', 'S2']
  );
  assert.ok(topo.regions.every((r) => r.claimable === true));
  assert.equal(topo.hasCentralXIntersection, true);
  assert.ok(topo.centralXCenter);
  assert.equal(isRulesetLaunchable('traditional_sonko_v1'), true);
  assert.equal(isRulesetLaunchable('digital_classic_10'), true);
  assert.equal(isRulesetLaunchable('digital_quick_5'), true);
  assert.equal(isRulesetLaunchable('kisenda_reserved'), false);
  assert.equal(isRulesetLaunchable('competition_reserved'), false);
});

runTest('D-end variation is preserved and custom dimensions configure geometry cleanly', () => {
  const dEnd = getCourtTopologySpec('traditional_sonko_9_d_end');
  assert.equal(dEnd.shapeVariant, 'rounded_d_end_provisional');
  assert.equal(dEnd.status, 'RESERVED_STUB');

  const custom = buildTraditionalNineClassTopology({
    leftMarginNorm: 0.18,
    rightMarginNorm: 0.82,
    lineToleranceNorm: 0.02,
  });
  assert.equal(custom.boundsNorm?.left, 0.18);
  assert.equal(custom.boundsNorm?.right, 0.82);
  assert.equal(custom.aspectRatioSpec.lineToleranceNorm, 0.02);

  const startZone = custom.anchorZones.find((z) => z.kind === 'start_zone');
  const exitZone = custom.anchorZones.find((z) => z.kind === 'far_exit_zone');
  assert.ok(startZone && startZone.center.y > custom.boundsNorm!.bottom);
  assert.ok(exitZone && exitZone.center.y < custom.boundsNorm!.top);
});

runTest('All 4 central triangles (P3-P6) and rectangles (P1, P2, P7, S1, S2) detect cleanly at interior points', () => {
  const topo = buildTraditionalNineClassTopology();
  for (const region of topo.regions) {
    const pt = getRegionVisualLabelPoint(region);
    assert.equal(isPointInPolygon(pt, region.vertices), true, `Incenter should be inside ${region.id}`);
    const hit = evaluateTopologyRegionHit(topo, pt);
    assert.equal(hit.region?.id, region.id, `Expected ${region.id}, got ${hit.region?.id}`);
    assert.equal(hit.isOnLine, false, `${region.id} center should not be on a line`);
    assert.equal(hit.isOutsideCourt, false);
  }

  // Verify points inside acute pockets near left/right sides of central X triangles
  const p4 = topo.regions.find((r) => r.id === 'P4')!;
  const p5 = topo.regions.find((r) => r.id === 'P5')!;
  const left = topo.boundsNorm!.left;
  const right = topo.boundsNorm!.right;
  const midY = topo.centralXCenter!.y;

  const deepP4 = { x: left + 0.05, y: midY };
  const deepP5 = { x: right - 0.05, y: midY };
  assert.equal(isPointInPolygon(deepP4, p4.vertices), true);
  assert.equal(isPointInPolygon(deepP5, p5.vertices), true);
  assert.equal(evaluateTopologyRegionHit(topo, deepP4).region?.id, 'P4');
  assert.equal(evaluateTopologyRegionHit(topo, deepP5).region?.id, 'P5');
});

runTest('Diagonal X boundaries trigger LINE_FOUL accurately', () => {
  const topo = buildTraditionalNineClassTopology();
  const diag1 = topo.lineSegments.find((s) => s.id === 'diag_tl_br')!;
  const diag2 = topo.lineSegments.find((s) => s.id === 'diag_tr_bl')!;

  const onDiag1 = {
    x: diag1.a.x + (diag1.b.x - diag1.a.x) * 0.25,
    y: diag1.a.y + (diag1.b.y - diag1.a.y) * 0.25,
  };
  const hit1 = evaluateTopologyRegionHit(topo, onDiag1);
  assert.equal(hit1.isOnLine, true);
  assert.equal(hit1.nearestSegmentKind, 'diagonal_x');
  assert.equal(evaluateTraditionalStoneLanding(topo, onDiag1, 'P4').verdict, 'LINE_FOUL');

  const nearDiag2 = {
    x: diag2.a.x + (diag2.b.x - diag2.a.x) * 0.72 + 0.004,
    y: diag2.a.y + (diag2.b.y - diag2.a.y) * 0.72,
  };
  const hit2 = evaluateTopologyRegionHit(topo, nearDiag2);
  assert.equal(hit2.isOnLine, true);
  assert.equal(evaluateTraditionalStoneLanding(topo, nearDiag2, 'P3').verdict, 'LINE_FOUL');
});

runTest('Shared vertices and court dividers register as LINE_FOUL', () => {
  const topo = buildTraditionalNineClassTopology();
  const centerVertex = topo.centralXCenter!;
  const centerHit = evaluateTopologyRegionHit(topo, centerVertex);
  assert.equal(centerHit.isOnLine, true);
  assert.equal(evaluateTraditionalStoneLanding(topo, centerVertex, 'P3').verdict, 'LINE_FOUL');

  // Shared corner vertex between P7, P4, P6 (top-left of X box)
  const diagTlBr = topo.lineSegments.find((s) => s.id === 'diag_tl_br')!;
  const tlVertex = diagTlBr.a;
  assert.equal(evaluateTopologyRegionHit(topo, tlVertex).isOnLine, true);
  assert.equal(evaluateTraditionalStoneLanding(topo, tlVertex, 'P6').verdict, 'LINE_FOUL');

  // S1 | S2 center divider
  const divS1S2 = topo.lineSegments.find((s) => s.id === 'div_s1_s2')!;
  const midS1S2 = {
    x: (divS1S2.a.x + divS1S2.b.x) * 0.5,
    y: (divS1S2.a.y + divS1S2.b.y) * 0.5,
  };
  const divHit = evaluateTopologyRegionHit(topo, midS1S2);
  assert.equal(divHit.isOnLine, true);
  assert.equal(divHit.nearestSegmentId, 'div_s1_s2');
});

runTest('Outer court boundaries, outside misses, and READY far-end exits evaluate properly', () => {
  const topo = buildTraditionalNineClassTopology();
  const bounds = topo.boundsNorm!;

  // Exactly on outer right perimeter
  const onOuterRight = { x: bounds.right, y: (bounds.top + bounds.bottom) * 0.5 };
  assert.equal(evaluateTopologyRegionHit(topo, onOuterRight).isOnLine, true);
  assert.equal(evaluateTraditionalStoneLanding(topo, onOuterRight, 'P5').verdict, 'LINE_FOUL');

  // Strictly outside left & bottom
  const offLeft = { x: bounds.left - 0.08, y: 0.5 };
  assert.equal(evaluateTopologyRegionHit(topo, offLeft).isOutsideCourt, true);
  assert.equal(evaluateTraditionalStoneLanding(topo, offLeft, 'P4').verdict, 'OUTSIDE_FOUL');

  const behindStart = { x: 0.5, y: bounds.bottom + 0.06 };
  assert.equal(evaluateTraditionalStoneLanding(topo, behindStart, 'P1').verdict, 'OUTSIDE_FOUL');

  // Beyond far top edge: OUTSIDE_FOUL normally, FAR_EXIT_CLEAN during READY exit throw
  const beyondFar = { x: 0.5, y: bounds.top - 0.05 };
  assert.equal(evaluateTraditionalStoneLanding(topo, beyondFar, 'S1').verdict, 'OUTSIDE_FOUL');
  assert.equal(
    evaluateTraditionalStoneLanding(topo, beyondFar, null, { isReadyExitThrow: true }).verdict,
    'FAR_EXIT_CLEAN'
  );
});

runTest('Stone landing radius clearance and backward house claims work across rectangles & triangles', () => {
  const topo = buildTraditionalNineClassTopology();
  const p6Center = getRegionVisualLabelPoint(topo.regions.find((r) => r.id === 'P6')!);

  assert.equal(evaluateTraditionalStoneLanding(topo, p6Center, 'P6').verdict, 'CLEAN');
  assert.equal(evaluateTraditionalStoneLanding(topo, p6Center, 'P3').verdict, 'WRONG_CLASS_FOUL');

  // Point slightly inside P3 near diagonal X edge: clean for zero-radius point, LINE_FOUL with realistic stone radius
  const diag = topo.lineSegments.find((s) => s.id === 'diag_tl_br')!;
  const nearEdgeInsideP3 = { x: diag.b.x - 0.08, y: diag.b.y - 0.018 };
  const rawHit = evaluateTopologyRegionHit(topo, nearEdgeInsideP3);
  if (!rawHit.isOnLine && rawHit.region?.id === 'P3') {
    assert.equal(
      evaluateTraditionalStoneLanding(topo, nearEdgeInsideP3, 'P3', { stoneRadiusNorm: 0.025 }).verdict,
      'LINE_FOUL'
    );
  }

  // Backward House claimability across all 9 classes (triangles & S1/S2 included)
  const owned = new Set<string>(['P2']);
  const p4Center = getRegionVisualLabelPoint(topo.regions.find((r) => r.id === 'P4')!);
  const s2Center = getRegionVisualLabelPoint(topo.regions.find((r) => r.id === 'S2')!);
  const p2Center = getRegionVisualLabelPoint(topo.regions.find((r) => r.id === 'P2')!);

  assert.equal(evaluateTraditionalBackwardClaim(topo, p4Center, owned).verdict, 'CLAIMABLE');
  assert.equal(evaluateTraditionalBackwardClaim(topo, s2Center, owned).verdict, 'CLAIMABLE');
  assert.equal(evaluateTraditionalBackwardClaim(topo, p2Center, owned).verdict, 'ALREADY_OWNED_FOUL');
  assert.equal(
    evaluateTraditionalBackwardClaim(topo, topo.centralXCenter!, owned).verdict,
    'LINE_FOUL'
  );
});

runTest('Kiiyambi semicircular assistance geometry enforces outward bounds, multiple independent grants, and READY prohibition', () => {
  const topo = buildTraditionalNineClassTopology();
  const kP2Left = buildKiiyambiZoneForHouse(topo, 'P2', 'left')!;
  const kP5Right = buildKiiyambiZoneForHouse(topo, 'P5', 'right')!;
  assert.ok(kP2Left && kP5Right);
  assert.equal(kP2Left.activationModel, 'TEMPORARY_GRANT_ONLY');

  // Inside left semicircle outside court edge
  const validLeftStep = { x: kP2Left.center.x - 0.05, y: kP2Left.center.y };
  assert.equal(isPointInKiiyambiZone(kP2Left, validLeftStep), true);

  // Inside court on opposite side of anchor line -> must NOT match
  const insideCourtPoint = { x: kP2Left.center.x + 0.05, y: kP2Left.center.y };
  assert.equal(isPointInKiiyambiZone(kP2Left, insideCourtPoint), false);

  // Outside semicircle radius -> must NOT match
  const tooFarLeft = { x: kP2Left.center.x - kP2Left.radiusNormX - 0.03, y: kP2Left.center.y };
  assert.equal(isPointInKiiyambiZone(kP2Left, tooFarLeft), false);

  // Multiple independent grants coexisting
  const validRightStep = { x: kP5Right.center.x + 0.05, y: kP5Right.center.y };
  const bothZones = [kP2Left, kP5Right];

  const evalGrantedBoth1 = evaluateKiiyambiLanding(bothZones, validLeftStep, {
    isReadyPhase: false,
    grantedRegionIds: ['P2', 'P5'],
  });
  assert.equal(evalGrantedBoth1.isPermitted, true);
  assert.equal(evalGrantedBoth1.matchedZone?.attachedRegionId, 'P2');

  const evalGrantedBoth2 = evaluateKiiyambiLanding(bothZones, validRightStep, {
    isReadyPhase: false,
    grantedRegionIds: ['P2', 'P5'],
  });
  assert.equal(evalGrantedBoth2.isPermitted, true);
  assert.equal(evalGrantedBoth2.matchedZone?.attachedRegionId, 'P5');

  // Refused / ungranted zone
  const evalDenied = evaluateKiiyambiLanding(bothZones, validRightStep, {
    isReadyPhase: false,
    grantedRegionIds: ['P2'],
  });
  assert.equal(evalDenied.isInsideArc, true);
  assert.equal(evalDenied.isPermitted, false);
  assert.equal(evalDenied.reason, 'NO_GRANT_FOR_ZONE');

  // Strictly forbidden during READY
  const evalReady = evaluateKiiyambiLanding(bothZones, validLeftStep, {
    isReadyPhase: true,
    grantedRegionIds: ['P2', 'P5'],
  });
  assert.equal(evalReady.isPermitted, false);
  assert.equal(evalReady.reason, 'FORBIDDEN_DURING_READY');
});

runTest('Existing Digital 5-square and 10-square topologies remain intact', () => {
  const d5 = getCourtTopologySpec('digital_5');
  const d10 = getCourtTopologySpec('digital_10');
  assert.equal(d5.status, 'ACTIVE');
  assert.equal(d5.regions.length, 5);
  assert.equal(d5.regions.filter((r) => r.isHomeTurnaround).length, 1);

  assert.equal(d10.status, 'ACTIVE');
  assert.equal(d10.regions.length, 10);
  assert.equal(d10.regions.filter((r) => r.isHomeTurnaround).length, 1);
});

console.log('ALL TRADITIONAL COURT GEOMETRY TESTS PASSED');

import { describe, expect, it } from 'vitest';
import {
  advanceStrokeWithCollision,
  canStartStrokeAt,
  EFFECTIVE_DRAW_RADIUS,
  isSegmentClear,
  queryClearance,
  resolveStartStrokePoint,
  type DrawBlockerSet,
  type Point
} from '../src/game/drawCollision';
import { createOrientedBox, PlatformPrefabs } from '../src/game/platformFactory';
import { STAGES } from '../src/game/levels';

function makeTestBlockers(): DrawBlockerSet {
  const ground = createOrientedBox(
    PlatformPrefabs.ground('ground', 360, 860, 560, 80)
  );
  const pillar = createOrientedBox(
    PlatformPrefabs.pillar('pillar', 240, 740, 44, 160)
  );
  const slope = createOrientedBox(
    PlatformPrefabs.slope('slope', 460, 520, 260, 32, 28)
  );

  return {
    obbs: [ground, pillar, slope],
    circles: [
      { id: 'hero', kind: 'hero', x: 360, y: 780, radius: 38 }
    ],
    bounds: { minX: 16, maxX: 704, minY: 140, maxY: 1064 }
  };
}

describe('drawCollision — strict no-draw over ground, platforms, obstacles & hero', () => {
  it('blocks starting a stroke inside ground, pillar, slope, or hero hitbox', () => {
    const blockers = makeTestBlockers();

    // Inside ground (top at y = 820)
    expect(canStartStrokeAt({ x: 360, y: 850 }, blockers).blocked).toBe(true);
    // Too close to ground top (within EFFECTIVE_DRAW_RADIUS = 10.5)
    expect(canStartStrokeAt({ x: 360, y: 814 }, blockers).blocked).toBe(true);
    // Inside thin vertical pillar
    expect(canStartStrokeAt({ x: 240, y: 740 }, blockers).blocked).toBe(true);
    // Inside rotated slope OBB
    expect(canStartStrokeAt({ x: 460, y: 520 }, blockers).blocked).toBe(true);
    // Inside Mochi hero circle
    expect(canStartStrokeAt({ x: 360, y: 780 }, blockers).blocked).toBe(true);

    // Clear sky point above ground & hero
    expect(canStartStrokeAt({ x: 360, y: 600 }, blockers).blocked).toBe(false);
  });

  it('prevents dragging a line straight down through the ground', () => {
    const blockers = makeTestBlockers();
    const start: Point = { x: 160, y: 740 };
    const targetInsideGround: Point = { x: 160, y: 920 };

    const res = advanceStrokeWithCollision(
      start,
      targetInsideGround,
      blockers,
      600
    );

    expect(res.blocked).toBe(true);
    expect(res.blockedBy).toBe('ground');

    const pts = [start, ...res.acceptedPoints];
    for (const pt of pts) {
      // Ground top is y=820; every emitted vertex must stay strictly above 820 - EFFECTIVE_DRAW_RADIUS
      expect(pt.y).toBeLessThanOrEqual(820 - EFFECTIVE_DRAW_RADIUS + 0.01);
      expect(queryClearance(pt, blockers).blocked).toBe(false);
    }
    for (let i = 1; i < pts.length; i++) {
      expect(isSegmentClear(pts[i - 1], pts[i], blockers)).toBe(true);
    }
  });

  it('never tunnels across a thin vertical pillar even on a fast horizontal flick', () => {
    const blockers = makeTestBlockers();
    // Pillar spans x: 218..262, y: 660..820
    const leftOfPillar: Point = { x: 150, y: 740 };
    const farRightOfPillar: Point = { x: 480, y: 740 };

    const res = advanceStrokeWithCollision(
      leftOfPillar,
      farRightOfPillar,
      blockers,
      900
    );

    expect(res.blocked).toBe(true);
    expect(res.blockedBy).toBe('pillar');

    const pts = [leftOfPillar, ...res.acceptedPoints];
    for (const pt of pts) {
      // Must stay strictly on the left side of the pillar!
      expect(pt.x).toBeLessThanOrEqual(218 - EFFECTIVE_DRAW_RADIUS + 0.01);
    }
    for (let i = 1; i < pts.length; i++) {
      expect(isSegmentClear(pts[i - 1], pts[i], blockers)).toBe(true);
    }
  });

  it('blocks crossing a rotated sloped ramp while allowing smooth surface hugging', () => {
    const blockers = makeTestBlockers();
    // Start above left end of the 28-deg slope and drag obliquely downward into it
    const start: Point = { x: 380, y: 430 };
    const targetThroughSlope: Point = { x: 540, y: 600 };

    const res = advanceStrokeWithCollision(
      start,
      targetThroughSlope,
      blockers,
      900
    );

    expect(res.blocked).toBe(true);
    const pts = [start, ...res.acceptedPoints];
    expect(pts.length).toBeGreaterThan(2);

    // Every emitted vertex and connecting segment must remain strictly clear of the slope
    for (const pt of pts) {
      expect(queryClearance(pt, blockers).blocked).toBe(false);
    }
    for (let i = 1; i < pts.length; i++) {
      expect(isSegmentClear(pts[i - 1], pts[i], blockers)).toBe(true);
    }
  });

  it('snaps mobile fingertip grazes cleanly outside surface rims while still blocking deep terrain taps', () => {
    const blockers = makeTestBlockers();

    // Grazing 5px inside the top edge of ground (top is y=820; valid clearance starts <= 809.5)
    const rimTap = resolveStartStrokePoint({ x: 160, y: 816 }, blockers);
    expect(rimTap.allowed).toBe(true);
    expect(rimTap.snapped).toBe(true);
    expect(rimTap.point.y).toBeLessThanOrEqual(820 - EFFECTIVE_DRAW_RADIUS);
    expect(queryClearance(rimTap.point, blockers).blocked).toBe(false);

    // Deep tap inside the middle of the ground MUST remain strictly blocked!
    const deepTap = resolveStartStrokePoint({ x: 160, y: 865 }, blockers);
    expect(deepTap.allowed).toBe(false);
    expect(deepTap.blockedBy).toBe('ground');
  });

  it('verifies all 15 stages hint paths are 100% clear of all platforms and hitboxes', () => {
    expect(STAGES.length).toBe(15);
    for (const stage of STAGES) {
      const blockers: DrawBlockerSet = {
        obbs: stage.platforms
          .filter((p) => p.blocksDraw !== false)
          .map((p) => createOrientedBox(p)),
        circles: [
          {
            id: 'hero',
            kind: 'hero',
            x: stage.heroSpawn.x,
            y: stage.heroSpawn.y,
            radius: 38
          },
          ...stage.hives.map((h) => ({
            id: h.id,
            kind: 'hive' as const,
            x: h.x,
            y: h.y,
            radius: 38
          })),
          ...stage.boulders.map((b) => ({
            id: b.id,
            kind: 'boulder' as const,
            x: b.x,
            y: b.y,
            radius: b.radius + 4
          }))
        ],
        bounds: { minX: 16, maxX: 704, minY: 140, maxY: 1064 }
      };

      expect(stage.hintPath.length).toBeGreaterThanOrEqual(2);
      for (let i = 1; i < stage.hintPath.length; i++) {
        expect(
          isSegmentClear(stage.hintPath[i - 1], stage.hintPath[i], blockers),
          `Stage ${stage.id} hint segment ${i - 1}->${i} must be clear`
        ).toBe(true);
      }
    }
  });
});

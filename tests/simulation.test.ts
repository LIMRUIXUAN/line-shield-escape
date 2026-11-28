import { describe, expect, it } from 'vitest';
import Matter from 'matter-js';
import { DrawShieldWorld } from '../src/game/drawPhysics';
import { STAGES } from '../src/game/levels';
import { getWorldThemePreset } from '../src/game/platformThemes';
import { isSegmentClear } from '../src/game/drawCollision';

function simulateToCompletion(world: DrawShieldWorld, maxSeconds = 8.6): void {
  const frameDt = 1 / 60;
  const totalFrames = Math.ceil(maxSeconds / frameDt);
  for (let i = 0; i < totalFrames; i++) {
    if (world.phase !== 'simulate') break;
    world.update(frameDt, false);
  }
}

describe('DrawShieldWorld — end-to-end 15-stage physics verification', () => {
  it('strictly blocks starting or dragging strokes over ground, pillars, and hero inside live world', () => {
    const world = new DrawShieldWorld();
    const stage2 = STAGES[1]; // Pillar Lean-To
    world.loadStage(stage2, getWorldThemePreset(stage2.worldTheme));

    // Trying to start deep inside ground, stone pillar, or hero must be rejected
    expect(world.beginStroke({ x: 360, y: 876 })).toBe(false);
    expect(world.beginStroke({ x: 248, y: 766 })).toBe(false);
    expect(world.beginStroke({ x: 372, y: 804 })).toBe(false); // Hero center

    // Start in open air left of the stone pillar, drag straight across pillar toward hero
    expect(world.beginStroke({ x: 140, y: 766 })).toBe(true);
    world.extendStroke({ x: 460, y: 766 });
    expect(world.blockedFeedback).not.toBeNull();
    expect(world.blockedFeedback?.blockerId).toBe('s2-pillar');

    // Every accepted stroke segment stays strictly outside all blockers
    const blockers = world.getBlockerSet();
    for (let i = 1; i < world.draftStroke.length; i++) {
      expect(
        isSegmentClear(
          world.draftStroke[i - 1],
          world.draftStroke[i],
          blockers
        )
      ).toBe(true);
    }

    world.destroyWorld();
  });

  it('proves all 15 stages are solvable with their protective hint shield (8s full Matter.js simulation)', () => {
    expect(STAGES.length).toBe(15);
    const failures: string[] = [];

    for (const stage of STAGES) {
      const world = new DrawShieldWorld();
      world.loadStage(stage, getWorldThemePreset(stage.worldTheme));

      const pts = stage.hintPath;
      expect(
        world.beginStroke(pts[0]),
        `Stage ${stage.id} (${stage.name}) should allow starting at hintPath[0]`
      ).toBe(true);

      for (let i = 1; i < pts.length; i++) {
        world.extendStroke(pts[i]);
      }
      world.endStroke();

      expect(
        world.phase,
        `Stage ${stage.id} should enter simulate phase after drawing shield`
      ).toBe('simulate');

      const startY = world.shield!.body.position.y;
      const mass = world.shield!.body.mass;
      let maxLift = 0;
      let maxAngle = 0;

      for (let f = 0; f < Math.ceil((stage.surviveSeconds + 0.5) * 60); f++) {
        if (world.phase !== 'simulate') break;
        world.update(1 / 60, false);
        if (world.shield) {
          maxLift = Math.max(maxLift, startY - world.shield.body.position.y);
          maxAngle = Math.max(maxAngle, Math.abs(world.shield.body.angle));
        }
      }

      if (world.phase !== 'win') {
        failures.push(
          `Stage ${stage.id} (${stage.name}): ${world.phase} (${world.failReason}) at t=${world.simElapsedSec.toFixed(2)}s | mass=${mass.toFixed(1)} maxLift=${maxLift.toFixed(1)}px maxAngle=${(maxAngle * 57.3).toFixed(1)}deg prys=${world.swarmTelemetry.pryImpulseCount} rams=${world.swarmTelemetry.ramImpulseCount}`
        );
      } else {
        expect(world.earnedStars).toBeGreaterThanOrEqual(1);
      }

      world.destroyWorld();
    }

    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('supports multiple distinct low-ink creative solutions on Stage 1 (peaked tent AND flat-top box bunker)', () => {
    // Stage 1 Alternate Solution B: peaked triangular A-frame tent (~330px ink!)
    const s1Tri = new DrawShieldWorld();
    s1Tri.loadStage(STAGES[0], getWorldThemePreset(STAGES[0].worldTheme));
    const triTent = [
      { x: 244, y: 808 },
      { x: 288, y: 726 },
      { x: 360, y: 684 },
      { x: 432, y: 726 },
      { x: 476, y: 808 }
    ];
    expect(s1Tri.beginStroke(triTent[0])).toBe(true);
    for (let i = 1; i < triTent.length; i++) s1Tri.extendStroke(triTent[i]);
    s1Tri.endStroke();
    simulateToCompletion(s1Tri, 8.6);
    expect(s1Tri.phase).toBe('win');
    s1Tri.destroyWorld();

    // Stage 1 Alternate Solution C: crisp flat-roofed square bunker wedged between curbs (~385px ink!)
    const s1Box = new DrawShieldWorld();
    s1Box.loadStage(STAGES[0], getWorldThemePreset(STAGES[0].worldTheme));
    const flatBox = [
      { x: 246, y: 808 },
      { x: 246, y: 716 },
      { x: 474, y: 716 },
      { x: 474, y: 808 }
    ];
    expect(s1Box.beginStroke(flatBox[0])).toBe(true);
    for (let i = 1; i < flatBox.length; i++) s1Box.extendStroke(flatBox[i]);
    s1Box.endStroke();
    simulateToCompletion(s1Box, 8.6);
    expect(s1Box.phase).toBe('win');
    s1Box.destroyWorld();
  });

  it('pushes a loose unanchored lid UP off Mochi so bees slip underneath and touch Mochi', () => {
    const world = new DrawShieldWorld();
    const stage1 = STAGES[0];
    world.loadStage(stage1, getWorldThemePreset(stage1.worldTheme));

    // Loose unbraced small hat sitting loosely above Mochi (not braced against the wooden curbs!)
    const looseHat = [
      { x: 292, y: 766 },
      { x: 304, y: 716 },
      { x: 360, y: 706 },
      { x: 416, y: 716 },
      { x: 428, y: 766 }
    ];
    expect(world.beginStroke(looseHat[0])).toBe(true);
    for (let i = 1; i < looseHat.length; i++) {
      world.extendStroke(looseHat[i]);
    }
    world.endStroke();
    expect(world.phase).toBe('simulate');

    // Track lowest settled Y first, then verify bees actively lift/push it UP and tilt it off Mochi!
    let settledMaxY = world.shield!.body.position.y;
    let maxUpwardRebound = 0;
    let maxTilt = 0;

    for (let i = 0; i < 510; i++) {
      if (world.phase !== 'simulate') break;
      world.update(1 / 60, false);
      if (world.shield) {
        const y = world.shield.body.position.y;
        if (y > settledMaxY) settledMaxY = y;
        maxUpwardRebound = Math.max(maxUpwardRebound, settledMaxY - y);
        maxTilt = Math.max(maxTilt, Math.abs(world.shield.body.angle));
      }
    }

    // Bees MUST genuinely push/lift & tilt the loose unbraced hat and breach Mochi!
    expect(world.swarmTelemetry.pryImpulseCount + world.swarmTelemetry.ramImpulseCount).toBeGreaterThan(0);
    expect(maxUpwardRebound + maxTilt * 60).toBeGreaterThan(14);
    expect(world.phase).toBe('fail');
    expect(world.failReason).toBe('bee');

    world.destroyWorld();
  });

  it('actively pries, torques, and breaches a flimsy shallow lid instead of stalling on top', () => {
    const world = new DrawShieldWorld();
    const stage1 = STAGES[0];
    world.loadStage(stage1, getWorldThemePreset(stage1.worldTheme));

    const flimsyLid = [
      { x: 288, y: 752 },
      { x: 312, y: 712 },
      { x: 360, y: 704 },
      { x: 408, y: 712 },
      { x: 432, y: 752 }
    ];
    expect(world.beginStroke(flimsyLid[0])).toBe(true);
    for (let i = 1; i < flimsyLid.length; i++) {
      world.extendStroke(flimsyLid[i]);
    }
    world.endStroke();
    expect(world.phase).toBe('simulate');

    let maxTilt = 0;
    for (let i = 0; i < 510; i++) {
      if (world.phase !== 'simulate') break;
      world.update(1 / 60, false);
      if (world.shield) {
        maxTilt = Math.max(maxTilt, Math.abs(world.shield.body.angle));
      }
    }

    expect(
      world.swarmTelemetry.pryImpulseCount + world.swarmTelemetry.ramImpulseCount
    ).toBeGreaterThan(0);
    expect(maxTilt).toBeGreaterThan(0.15);
    expect(world.phase).toBe('fail');
    expect(world.failReason).toBe('bee');

    world.destroyWorld();
  });

  it('lifts and flips a tiny narrow lightweight hood on Stage 1 (forces smart anchoring)', () => {
    const world = new DrawShieldWorld();
    const stage1 = STAGES[0];
    world.loadStage(stage1, getWorldThemePreset(stage1.worldTheme));

    expect(world.beginStroke({ x: 265, y: 708 })).toBe(true);
    world.extendStroke({ x: 360, y: 708 });
    world.extendStroke({ x: 455, y: 708 });
    world.endStroke();
    expect(world.phase).toBe('simulate');

    simulateToCompletion(world, 8.6);
    expect(world.phase).toBe('fail');
    expect(world.failReason).toBe('bee');

    world.destroyWorld();
  });

  it('triggers fail when Mochi is left unguarded against bees', () => {
    const world = new DrawShieldWorld();
    const stage1 = STAGES[0];
    world.loadStage(stage1, getWorldThemePreset(stage1.worldTheme));

    // Draw a tiny decoy line far off to the upper-left corner so Mochi is exposed
    expect(world.beginStroke({ x: 80, y: 340 })).toBe(true);
    world.extendStroke({ x: 150, y: 340 });
    world.endStroke();
    expect(world.phase).toBe('simulate');

    simulateToCompletion(world, 8.6);
    expect(world.phase).toBe('fail');
    expect(world.failReason).toBe('bee');

    world.destroyWorld();
  });

  it('routes bees cleanly around floating platforms and pillars via Flow Field instead of getting stuck underneath', () => {
    const world = new DrawShieldWorld();
    const stage1 = STAGES[0];
    world.loadStage(stage1, getWorldThemePreset(stage1.worldTheme));

    // Put a real shield dome over Mochi so the round keeps running while we test a bee placed UNDER the floating ground!
    const pts = stage1.hintPath;
    expect(world.beginStroke(pts[0])).toBe(true);
    for (let i = 1; i < pts.length; i++) world.extendStroke(pts[i]);
    world.endStroke();

    // Advance until first bee spawns, then teleport it directly UNDERNEATH the floating grass slab (y=942)!
    for (let i = 0; i < 25; i++) world.update(1 / 60, false);
    expect(world.bees.length).toBeGreaterThan(0);
    const trappedBee = world.bees[0];
    Matter.Body.setPosition(trappedBee.body, { x: 360, y: 942 });
    Matter.Body.setVelocity(trappedBee.body, { x: 0, y: 0 });

    // Within 2.8 seconds, the Dijkstra Flow Field must route it out around the slab's edge and back above y=805!
    let escapedAboveGround = false;
    for (let i = 0; i < 180; i++) {
      world.update(1 / 60, false);
      if (trappedBee.body.position.y < 805) {
        escapedAboveGround = true;
        break;
      }
      if (world.phase !== 'simulate') break;
    }

    expect(escapedAboveGround).toBe(true);
    world.destroyWorld();
  });

  it('re-themes platforms in-place cleanly without resetting active stage state', () => {
    const world = new DrawShieldWorld();
    const stage1 = STAGES[0];
    world.loadStage(stage1, getWorldThemePreset('meadow-day'));
    expect(world.platforms[0].theme.id).toBe('grass-meadow');

    world.applyWorldTheme(getWorldThemePreset('sakura-dusk'));
    expect(world.platforms[0].theme.id).toBe('sakura-stone');
    expect(world.phase).toBe('draw');

    world.applyWorldTheme(getWorldThemePreset('sketchbook-cream'));
    expect(world.platforms[0].theme.id).toBe('wood-plank');

    world.destroyWorld();
  });
});

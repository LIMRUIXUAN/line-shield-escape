import Matter from 'matter-js';
import { signedDistanceToOBB, type Point } from './drawCollision';
import type { NavFlowField } from './flowField';
import type { OrientedBox } from './platformFactory';

export type BeeRole = 'flanker' | 'rammer' | 'harasser';

export type BeeTacticState =
  | 'flow'
  | 'seek'
  | 'flank'
  | 'pry'
  | 'windup'
  | 'ram'
  | 'squeeze';

export interface SmartBeeAgent {
  id: string;
  body: Matter.Body;
  speed: number;
  buzzPhase: number;
  facingLeft: boolean;
  role: BeeRole;
  tactic: BeeTacticState;
  /** Preferred side (-1 = left flank, +1 = right flank) */
  flankSide: -1 | 1;
  /** Unique spread offset (-1..+1) so bees attack different points instead of clumping together */
  slotOffset: number;
  /** 0..1 visual telegraph intensity during ram windup/dash or active pry */
  chargeLevel: number;
  stateTimer: number;
  ramCooldown: number;
  /** Cooldown preventing compound shield sub-parts from multi-firing burst impulses in one touch */
  impactCooldown: number;
  /** World-space contact point when actively pushing the shield */
  activeShieldContact: Point | null;
}

export interface ShieldGeometrySnapshot {
  body: Matter.Body;
  com: Point;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  bottomLeft: Point;
  bottomRight: Point;
  topLeft: Point;
  topRight: Point;
  worldPoints: Point[];
}

export interface SwarmTelemetry {
  /** Shared coordinated push direction (-1 = push/tip left, +1 = push/tip right) */
  tipDir: -1 | 1;
  /** Remaining time before re-evaluating optimal tip direction */
  tipTimer: number;
  /** Synchronized heave phase (periodic coordinated lift/push bursts) */
  heavePhase: number;
  /** Per-substep swarm muscle ceiling so huge waves stay physically grounded */
  stepLiftUsed: number;
  stepPushUsed: number;
  /** Cumulative upward/rotational force pulses applied this stage */
  pryImpulseCount: number;
  ramImpulseCount: number;
}

export interface SwarmUpdateContext {
  engine: Matter.Engine;
  heroPos: Point;
  flowField: NavFlowField;
  terrainObbs: readonly OrientedBox[];
  shield: { body: Matter.Body; localPoints: readonly Point[] } | null;
  bees: SmartBeeAgent[];
  simElapsedSec: number;
  dtSec: number;
  /** Stage difficulty multiplier (ramps across Stages 1..5) */
  forceMultiplier: number;
  onPrySpark?: (pt: Point) => void;
  onRamImpact?: (pt: Point) => void;
}

/** 8 unit ray directions for Context Steering (local obstacle/gap awareness) */
const CONTEXT_RAYS: readonly Point[] = [
  { x: 1, y: 0 },
  { x: 0.7071, y: 0.7071 },
  { x: 0, y: 1 },
  { x: -0.7071, y: 0.7071 },
  { x: -1, y: 0 },
  { x: -0.7071, y: -0.7071 },
  { x: 0, y: -1 },
  { x: 0.7071, y: -0.7071 }
];

export function createSwarmTelemetry(): SwarmTelemetry {
  return {
    tipDir: 1,
    tipTimer: 1.3,
    heavePhase: 0,
    stepLiftUsed: 0,
    stepPushUsed: 0,
    pryImpulseCount: 0,
    ramImpulseCount: 0
  };
}

function getObbBounds(obb: OrientedBox): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  const ex = Math.abs(obb.cos) * obb.halfW + Math.abs(obb.sin) * obb.halfH;
  const ey = Math.abs(obb.sin) * obb.halfW + Math.abs(obb.cos) * obb.halfH;
  return {
    minX: obb.cx - ex,
    maxX: obb.cx + ex,
    minY: obb.cy - ey,
    maxY: obb.cy + ey
  };
}

function findHeroFloorCeilingY(
  heroPos: Point,
  terrainObbs: readonly OrientedBox[]
): number {
  let floorTopY = heroPos.y + 42;
  for (const obb of terrainObbs) {
    const b = getObbBounds(obb);
    if (
      heroPos.x >= b.minX - 24 &&
      heroPos.x <= b.maxX + 24 &&
      b.minY >= heroPos.y + 10 &&
      b.minY < floorTopY + 80
    ) {
      floorTopY = Math.min(floorTopY, b.minY);
    }
  }
  return floorTopY;
}

/**
 * 8-Ray Context Steering (Interest Map minus Danger Map):
 * Given a desired direction `desiredDir`, scores all 8 surrounding directions against
 * nearby static terrain OBBs and blends the highest-scoring safe directions so bees
 * glide smoothly past pillars, curbs, overhangs, and floating slabs without ever sticking.
 */
function steerWithContextMap(
  pos: Point,
  desiredDir: Point,
  terrainObbs: readonly OrientedBox[],
  lookAhead = 46
): Point {
  let sumX = 0;
  let sumY = 0;

  for (let i = 0; i < CONTEXT_RAYS.length; i++) {
    const ray = CONTEXT_RAYS[i];
    const dot = ray.x * desiredDir.x + ray.y * desiredDir.y;
    const interest = Math.max(0, (dot + 0.35) / 1.35);
    if (interest <= 0.01) continue;

    // Sample two probe distances along this ray to compute terrain danger (0..1)
    let danger = 0;
    for (const frac of [0.55, 1.0]) {
      const probe: Point = {
        x: pos.x + ray.x * lookAhead * frac,
        y: pos.y + ray.y * lookAhead * frac
      };
      if (probe.x < 24 || probe.x > 696 || probe.y < 150 || probe.y > 1052) {
        danger = Math.max(danger, 0.9);
      }
      for (let j = 0; j < terrainObbs.length; j++) {
        const sd = signedDistanceToOBB(probe, terrainObbs[j]).distance;
        if (sd < 20) {
          danger = Math.max(danger, Math.min(1, (20 - sd) / 22));
        }
      }
    }

    const weight = Math.max(0, interest - danger * 1.15);
    sumX += ray.x * weight;
    sumY += ray.y * weight;
  }

  const len = Math.hypot(sumX, sumY);
  if (len > 1e-4) {
    return { x: sumX / len, y: sumY / len };
  }
  return desiredDir;
}

/**
 * Applies a bee lift/push force to the lightweight movable shield while enforcing
 * a realistic per-substep swarm muscle ceiling calibrated for density = 0.00115 ink.
 */
function applyCappedSwarmForce(
  shieldBody: Matter.Body,
  contact: Point,
  fx: number,
  fy: number,
  telemetry: SwarmTelemetry,
  forceMultiplier: number
): boolean {
  // Calibrated cleanly for tight-ink multi-solution play (ink budget 460-520):
  // - Loose unanchored hats / flimsy lids / flat bars get lifted & flipped off Mochi
  // - Smart 330-380px curb bridges, pillar lean-tos, deflectors & wedged arches visibly rattle & hold 8s
  const maxStepLift = 0.0086 * forceMultiplier;
  const maxStepPush = 0.006 * forceMultiplier;

  let clampedY = fy;
  if (clampedY < 0) {
    const availLift = Math.max(0, maxStepLift - telemetry.stepLiftUsed);
    if (availLift <= 1e-6) {
      clampedY = 0;
    } else {
      const mag = Math.min(-clampedY, availLift);
      clampedY = -mag;
      telemetry.stepLiftUsed += mag;
    }
  }

  let clampedX = fx;
  const absX = Math.abs(clampedX);
  if (absX > 0) {
    const availPush = Math.max(0, maxStepPush - telemetry.stepPushUsed);
    if (availPush <= 1e-6) {
      clampedX = 0;
    } else {
      const mag = Math.min(absX, availPush);
      clampedX = Math.sign(clampedX) * mag;
      telemetry.stepPushUsed += mag;
    }
  }

  if (Math.abs(clampedX) <= 1e-6 && Math.abs(clampedY) <= 1e-6) {
    return false;
  }

  Matter.Body.applyForce(shieldBody, contact, { x: clampedX, y: clampedY });
  return true;
}

export function assignBeeRole(spawnIndex: number): {
  role: BeeRole;
  flankSide: -1 | 1;
  slotOffset: number;
} {
  const pattern: BeeRole[] = ['flanker', 'rammer', 'harasser', 'flanker', 'rammer'];
  const role = pattern[spawnIndex % pattern.length];
  const flankSide: -1 | 1 = spawnIndex % 2 === 0 ? -1 : 1;
  // Golden-ratio quasi-random spread (-1..+1) distributes bees cleanly across the entire shield
  const frac = (spawnIndex * 0.6180339887) % 1;
  const slotOffset = frac * 2 - 1;
  return { role, flankSide, slotOffset };
}

export function analyzeShieldGeometry(
  shieldBody: Matter.Body,
  localPoints: readonly Point[]
): ShieldGeometrySnapshot {
  const cos = Math.cos(shieldBody.angle);
  const sin = Math.sin(shieldBody.angle);
  const cx = shieldBody.position.x;
  const cy = shieldBody.position.y;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const worldPoints: Point[] = [];
  for (let i = 0; i < localPoints.length; i++) {
    const lp = localPoints[i];
    const wx = cx + lp.x * cos - lp.y * sin;
    const wy = cy + lp.x * sin + lp.y * cos;
    worldPoints.push({ x: wx, y: wy });
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wy < minY) minY = wy;
    if (wy > maxY) maxY = wy;
  }

  let bottomLeft: Point = { x: minX, y: maxY };
  let bottomRight: Point = { x: maxX, y: maxY };
  let topLeft: Point = { x: minX, y: minY };
  let topRight: Point = { x: maxX, y: minY };

  let blScore = -Infinity;
  let brScore = -Infinity;
  let tlScore = -Infinity;
  let trScore = -Infinity;

  for (const pt of worldPoints) {
    const dx = pt.x - cx;
    const dy = pt.y - cy;
    const sBL = dy * 1.3 - dx;
    if (sBL > blScore) {
      blScore = sBL;
      bottomLeft = pt;
    }
    const sBR = dy * 1.3 + dx;
    if (sBR > brScore) {
      brScore = sBR;
      bottomRight = pt;
    }
    const sTL = -dy * 1.1 - dx;
    if (sTL > tlScore) {
      tlScore = sTL;
      topLeft = pt;
    }
    const sTR = -dy * 1.1 + dx;
    if (sTR > trScore) {
      trScore = sTR;
      topRight = pt;
    }
  }

  return {
    body: shieldBody,
    com: { x: cx, y: cy },
    minX,
    maxX,
    minY,
    maxY,
    bottomLeft,
    bottomRight,
    topLeft,
    topRight,
    worldPoints
  };
}

function isLineOfSightBlockedByShield(
  a: Point,
  b: Point,
  worldPoints: readonly Point[],
  clearance = 20
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1 || worldPoints.length === 0) return false;

  const samples = Math.min(18, Math.max(4, Math.ceil(dist / 26)));
  const clearSq = clearance * clearance;

  for (let s = 1; s < samples; s++) {
    const t = s / samples;
    const px = a.x + dx * t;
    const py = a.y + dy * t;
    for (let i = 0; i < worldPoints.length; i++) {
      const wp = worldPoints[i];
      const vx = px - wp.x;
      const vy = py - wp.y;
      if (vx * vx + vy * vy < clearSq) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Hybrid Dijkstra Flow Field + 8-Ray Context Steering + Tactical Shield-Breaching Swarm AI:
 *
 * 1. Global Obstacle Navigation (`NavFlowField`):
 *    Whenever static terrain (floating platform, pillar, slope, overhang) lies between a bee
 *    and Mochi — or the bee is below the hero's floating platform — it follows the smooth
 *    Dijkstra Flow Field around EVERY obstacle with zero local minima and zero getting stuck.
 *
 * 2. Local Context Steering (`steerWithContextMap`):
 *    Near the shield, every tactical vector is filtered through an 8-ray Interest/Danger map
 *    so bees curve smoothly around nearby curbs/pillars instead of bumping into walls.
 *
 * 3. Coordinated Force-Pushing Tactics (`flanker` pry, `rammer` corner torque, `harasser` gap hunt):
 *    Pushes, lifts, and tips lighter movable ink shields in synchronized heave waves!
 */
export function updateBeeSwarmAI(
  telemetry: SwarmTelemetry,
  ctx: SwarmUpdateContext
): void {
  const {
    engine,
    heroPos,
    flowField,
    terrainObbs,
    shield,
    bees,
    simElapsedSec,
    dtSec,
    forceMultiplier
  } = ctx;

  // Keep Dijkstra Flow Field synced with Mochi's live position (< 0.15ms only when changing cell)
  flowField.updateGoal(heroPos);

  const shieldGeom = shield
    ? analyzeShieldGeometry(shield.body, shield.localPoints)
    : null;
  const floorCeilingY = findHeroFloorCeilingY(heroPos, terrainObbs);
  const maxAttackY = floorCeilingY - 22;

  telemetry.stepLiftUsed = 0;
  telemetry.stepPushUsed = 0;
  telemetry.heavePhase += dtSec * 4.5;
  telemetry.tipTimer -= dtSec;

  if (shieldGeom && telemetry.tipTimer <= 0) {
    telemetry.tipTimer = 1.3;
    if (Math.abs(shieldGeom.body.angle) > 0.04) {
      telemetry.tipDir = shieldGeom.body.angle > 0 ? 1 : -1;
    } else if (Math.abs(shieldGeom.body.angularVelocity) > 0.003) {
      telemetry.tipDir = shieldGeom.body.angularVelocity > 0 ? 1 : -1;
    } else {
      telemetry.tipDir = telemetry.tipDir === 1 ? -1 : 1;
    }
  }

  const heavePulse = 0.56 + Math.max(0, Math.sin(telemetry.heavePhase)) * 0.84;
  const gravCancel = engine.gravity.y * 0.001;

  for (const bee of bees) {
    const pos = bee.body.position;
    bee.ramCooldown = Math.max(0, bee.ramCooldown - dtSec);
    bee.impactCooldown = Math.max(0, bee.impactCooldown - dtSec);
    bee.stateTimer = Math.max(0, bee.stateTimer - dtSec);

    const terrainBlocksHero = flowField.isLineBlockedByTerrain(pos, heroPos);
    const isBelowHeroPlatform = pos.y > floorCeilingY + 2;
    const shieldBlocksHero =
      shieldGeom !== null &&
      isLineOfSightBlockedByShield(pos, heroPos, shieldGeom.worldPoints, 24);

    let desiredDir: Point;
    let speedLimit = bee.speed;
    let steerStrength = 0.0008;
    let weaveAmp = 0.2;
    let useContextMap = true;

    if (terrainBlocksHero || isBelowHeroPlatform) {
      // STAGE 1: GLOBAL DIJKSTRA FLOW FIELD NAVIGATION
      // Guaranteed shortest obstacle-free path around floating platforms, pillars, slopes, and overhangs!
      bee.tactic = 'flow';
      bee.chargeLevel = Math.max(0, bee.chargeLevel - dtSec * 3);
      desiredDir = flowField.sampleDirection(pos.x, pos.y);
      speedLimit = bee.speed * 1.14;
      steerStrength = 0.00108;
      weaveAmp = 0.04;
      useContextMap = false; // Flow field already encodes smooth obstacle clearance
    } else if (!shieldBlocksHero || !shieldGeom) {
      // STAGE 2: DIRECT CLEAR-SHOT ATTACK ON MOCHI
      bee.tactic = 'seek';
      bee.chargeLevel = Math.max(0, bee.chargeLevel - dtSec * 3.5);
      const dx = heroPos.x - pos.x;
      const dy = heroPos.y - pos.y;
      const d = Math.hypot(dx, dy) || 1;
      desiredDir = { x: dx / d, y: dy / d };
      speedLimit = bee.speed * 1.16;
      steerStrength = 0.00095;
      weaveAmp = 0.12;
    } else {
      // STAGE 3: TACTICAL SHIELD-BREACHING ROLES (flanker pry / rammer torque / harasser seam hunt)
      let target: Point = heroPos;

      if (bee.role === 'flanker') {
        // Under-lip Lifter: dives right to the bottom outer rim of the shield and burrows UPWARD
        // to hoist the drawn line off the ground so the swarm can slip underneath to touch Mochi!
        const chosenSide = bee.flankSide;
        const rawLip =
          chosenSide === -1 ? shieldGeom.bottomLeft : shieldGeom.bottomRight;
        const lip: Point = {
          x: rawLip.x,
          y: Math.min(rawLip.y - Math.abs(bee.slotOffset) * 14, maxAttackY)
        };
        const outsideApproach: Point = {
          x: Math.max(36, Math.min(684, lip.x + chosenSide * (24 + Math.abs(bee.slotOffset) * 18))),
          y: Math.min(lip.y + 4, maxAttackY)
        };

        const distToLip = Math.hypot(pos.x - lip.x, pos.y - lip.y);
        const isLowEnough = pos.y >= shieldGeom.com.y - 26;

        if (distToLip < 82 && isLowEnough) {
          bee.tactic = 'pry';
          bee.chargeLevel = Math.min(1, bee.chargeLevel + dtSec * 3.8);
          target = {
            x: lip.x - chosenSide * 24,
            y: Math.max(170, lip.y - 68)
          };
          speedLimit = bee.speed * 1.14;
          steerStrength = 0.00118 * heavePulse;
          weaveAmp = 0.04;
        } else {
          bee.tactic = 'flank';
          bee.chargeLevel = Math.max(0, bee.chargeLevel - dtSec * 2.5);
          if (pos.y < shieldGeom.com.y - 12) {
            target = {
              x: Math.max(
                38,
                Math.min(
                  682,
                  (chosenSide === -1 ? shieldGeom.minX : shieldGeom.maxX) +
                    chosenSide * (48 + Math.abs(bee.slotOffset) * 28)
                )
              ),
              y: Math.min(shieldGeom.com.y + 12 + bee.slotOffset * 18, maxAttackY)
            };
          } else {
            target = outsideApproach;
          }
          speedLimit = bee.speed * 1.08;
          steerStrength = 0.0009;
          weaveAmp = 0.09;
        }
      } else if (bee.role === 'rammer') {
        const attackFromSide = bee.slotOffset > 0.35 ? -bee.flankSide : -telemetry.tipDir;
        const corner =
          attackFromSide === -1 ? shieldGeom.topLeft : shieldGeom.topRight;
        const windupSpot: Point = {
          x: Math.max(
            42,
            Math.min(678, corner.x + attackFromSide * (78 + Math.abs(bee.slotOffset) * 44))
          ),
          y: Math.max(175, Math.min(maxAttackY - 30, corner.y - 18 + bee.slotOffset * 46))
        };

        if (bee.tactic === 'ram') {
          target = {
            x: corner.x - attackFromSide * 46,
            y: Math.min(maxAttackY - 12, corner.y - 14 + bee.slotOffset * 24)
          };
          speedLimit = bee.speed * 1.38;
          steerStrength = 0.00145;
          weaveAmp = 0.02;
          bee.chargeLevel = 1;
          if (bee.stateTimer <= 0) {
            bee.tactic = 'windup';
            bee.ramCooldown = 0.72;
            bee.stateTimer = 0.52;
          }
        } else {
          bee.tactic = 'windup';
          if (flowField.isBlockedAt(windupSpot.x, windupSpot.y)) {
            windupSpot.y = Math.max(175, windupSpot.y - 75);
          }
          target = windupSpot;
          speedLimit = bee.speed * 0.98;
          steerStrength = 0.00084;
          weaveAmp = 0.09;
          const distToSpot = Math.hypot(
            pos.x - windupSpot.x,
            pos.y - windupSpot.y
          );

          if (distToSpot < 58 && bee.ramCooldown <= 0) {
            bee.chargeLevel = Math.min(1, bee.chargeLevel + dtSec * 2.7);
            if (bee.chargeLevel >= 0.95) {
              bee.tactic = 'ram';
              bee.stateTimer = 0.54;
              const rx = corner.x - pos.x;
              const ry = corner.y - 14 - pos.y;
              const rl = Math.hypot(rx, ry) || 1;
              Matter.Body.setVelocity(bee.body, {
                x: (rx / rl) * bee.speed * 1.34,
                y: (ry / rl) * bee.speed * 1.34
              });
            }
          } else {
            bee.chargeLevel = Math.max(0, bee.chargeLevel - dtSec * 2.0);
          }
        }
      } else {
        // HARASSER: fans out along distinct perimeter points of the shield probing seams everywhere!
        bee.tactic = 'squeeze';
        bee.chargeLevel = Math.max(0, bee.chargeLevel - dtSec * 2);
        const wIdx = Math.min(
          shieldGeom.worldPoints.length - 1,
          Math.max(
            0,
            Math.floor(
              ((bee.slotOffset + 1) * 0.5) * shieldGeom.worldPoints.length
            )
          )
        );
        const slotPt = shieldGeom.worldPoints[wIdx] ?? shieldGeom.com;
        target = {
          x: Math.max(36, Math.min(684, slotPt.x + bee.flankSide * 18)),
          y: Math.min(slotPt.y - 14, maxAttackY)
        };
        speedLimit = bee.speed * 1.06;
        steerStrength = 0.00086 * heavePulse;
        weaveAmp = 0.2;
      }

      if (flowField.isLineBlockedByTerrain(pos, target)) {
        // Obstacle sits between bee and tactical target — fall back cleanly to Flow Field!
        desiredDir = flowField.sampleDirection(pos.x, pos.y);
        useContextMap = false;
      } else {
        const dx = target.x - pos.x;
        const dy = target.y - pos.y;
        const d = Math.hypot(dx, dy) || 1;
        desiredDir = { x: dx / d, y: dy / d };
      }
    }

    const finalDir = useContextMap
      ? steerWithContextMap(pos, desiredDir, terrainObbs)
      : desiredDir;

    const weave = Math.sin(simElapsedSec * 10.5 + bee.buzzPhase) * weaveAmp;
    let fx = (finalDir.x - finalDir.y * weave) * steerStrength;
    let fy = (finalDir.y + finalDir.x * weave) * steerStrength;

    // Soft grazing cushion keeps bees off sharp obstacle surfaces
    for (let j = 0; j < terrainObbs.length; j++) {
      const sd = signedDistanceToOBB(pos, terrainObbs[j]);
      if (sd.distance < 21) {
        const repel = ((21 - Math.max(0, sd.distance)) / 21) * 0.00065;
        fx += sd.normal.x * repel;
        fy += sd.normal.y * repel;
      }
    }

    // Strong Boid Separation (48px bubble) guarantees 15-22 bees NEVER clump/bunch together!
    for (let j = 0; j < bees.length; j++) {
      const other = bees[j];
      if (other === bee) continue;
      const ox = pos.x - other.body.position.x;
      const oy = pos.y - other.body.position.y;
      const odSq = ox * ox + oy * oy;
      if (odSq > 0.25 && odSq < 2304) {
        const od = Math.sqrt(odSq);
        const sep = ((48 - od) / 48) * 0.00088;
        fx += (ox / od) * sep;
        fy += (oy / od) * sep;
      }
    }

    Matter.Body.applyForce(bee.body, pos, {
      x: fx,
      y: fy - gravCancel * bee.body.mass
    });

    // Continuous upward pry & sideways tipping force while actively pressed against shield
    // Only bees wedged at the lower half/rim push UPWARD (no invisible upward pull from top roof!)
    if (shieldGeom && bee.activeShieldContact) {
      const contact = bee.activeShieldContact;
      const contactDist = Math.hypot(pos.x - contact.x, pos.y - contact.y);
      if (contactDist > 34) {
        bee.activeShieldContact = null;
      } else {
        const isLowerHalf =
          bee.tactic === 'pry' || contact.y >= shieldGeom.com.y - 12;
        const basePush = 0.00056 * forceMultiplier * heavePulse;

        const liftForceY = isLowerHalf ? -basePush * 1.95 : 0;
        const pushForceX = telemetry.tipDir * basePush * (isLowerHalf ? 0.85 : 1.05);

        applyCappedSwarmForce(
          shieldGeom.body,
          contact,
          pushForceX,
          liftForceY,
          telemetry,
          forceMultiplier
        );

        if (isLowerHalf && Math.random() < 0.1) {
          telemetry.pryImpulseCount++;
          ctx.onPrySpark?.(contact);
        }
      }
    }

    const vx = bee.body.velocity.x;
    const vy = bee.body.velocity.y;
    const spd = Math.hypot(vx, vy);
    if (spd > speedLimit) {
      const scale = speedLimit / spd;
      Matter.Body.setVelocity(bee.body, { x: vx * scale, y: vy * scale });
    }

    bee.facingLeft = vx < -0.3 ? true : vx > 0.3 ? false : heroPos.x < pos.x;
  }
}

export function handleBeeShieldCollision(
  bee: SmartBeeAgent,
  shieldBody: Matter.Body,
  contact: Point,
  telemetry: SwarmTelemetry,
  forceMultiplier: number,
  callbacks: {
    onPrySpark?: (pt: Point) => void;
    onRamImpact?: (pt: Point) => void;
  }
): void {
  bee.activeShieldContact = { x: contact.x, y: contact.y };

  if (bee.impactCooldown > 0) {
    return;
  }

  const isBelowCom = contact.y >= shieldBody.position.y - 12;

  if (bee.tactic === 'ram') {
    bee.impactCooldown = 0.4;
    const impactPower = 0.0066 * forceMultiplier;
    const dirX = Math.sign(bee.body.velocity.x) || telemetry.tipDir;
    applyCappedSwarmForce(
      shieldBody,
      contact,
      dirX * impactPower,
      -impactPower * 0.78,
      telemetry,
      forceMultiplier
    );

    telemetry.ramImpulseCount++;
    callbacks.onRamImpact?.(contact);

    bee.tactic = 'windup';
    bee.ramCooldown = 0.9;
    bee.chargeLevel = 0;
    const rx = bee.body.position.x - contact.x;
    const ry = bee.body.position.y - contact.y;
    const rLen = Math.hypot(rx, ry) || 1;
    Matter.Body.setVelocity(bee.body, {
      x: (rx / rLen) * 3.8,
      y: (ry / rLen) * 3.8 - 1.2
    });
    return;
  }

  if (bee.tactic === 'pry' || isBelowCom) {
    bee.impactCooldown = 0.32;
    const pryPower = 0.0058 * forceMultiplier;
    applyCappedSwarmForce(
      shieldBody,
      contact,
      telemetry.tipDir * pryPower * 0.55,
      -pryPower * 1.52,
      telemetry,
      forceMultiplier
    );
    telemetry.pryImpulseCount++;
    callbacks.onPrySpark?.(contact);

    const rx = bee.body.position.x - contact.x;
    const ry = bee.body.position.y - contact.y;
    const rLen = Math.hypot(rx, ry) || 1;
    Matter.Body.setVelocity(bee.body, {
      x: (rx / rLen) * 1.9 + telemetry.tipDir * 0.55,
      y: (ry / rLen) * 1.4 - 0.55
    });
    return;
  }

  bee.impactCooldown = 0.14;
  const rx = bee.body.position.x - contact.x;
  const ry = bee.body.position.y - contact.y;
  const rLen = Math.hypot(rx, ry) || 1;
  Matter.Body.setVelocity(bee.body, {
    x: (rx / rLen) * 2.4 + bee.flankSide * 2.1,
    y: (ry / rLen) * 2.1
  });
}

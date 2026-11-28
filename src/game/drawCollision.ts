import type { OrientedBox } from './platformFactory';

export interface Point {
  x: number;
  y: number;
}

export interface DrawBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface DrawCircleBlocker {
  id: string;
  kind: 'hero' | 'hive' | 'boulder';
  x: number;
  y: number;
  radius: number;
}

export interface DrawBlockerSet {
  obbs: readonly OrientedBox[];
  circles: readonly DrawCircleBlocker[];
  bounds: DrawBounds;
}

export interface ClearanceResult {
  blocked: boolean;
  /** Signed clearance margin: >= 0 is clear, < 0 is penetrating */
  minMargin: number;
  blockerId: string | null;
  blockerKind: 'terrain' | 'circle' | 'bounds' | null;
  /** Outward unit normal pointing away from the closest surface */
  normal: Point;
}

export interface StrokeAdvanceResult {
  acceptedPoints: Point[];
  inkUsed: number;
  blocked: boolean;
  blockedPoint: Point | null;
  blockedBy: string | null;
  hitInkLimit: boolean;
}

/** Visual & physics thickness of drawn shield strokes (px in 720x1080 logical space) */
export const LINE_THICKNESS = 16;
export const LINE_RADIUS = LINE_THICKNESS * 0.5;
/** Extra buffer so drawn lines never overlap platform rims or spawn interpenetrating bodies */
export const DRAW_CLEARANCE_PAD = 2.5;
export const EFFECTIVE_DRAW_RADIUS = LINE_RADIUS + DRAW_CLEARANCE_PAD;
export const STROKE_SAMPLE_SPACING = 14;
export const MIN_STROKE_LENGTH = 36;

/**
 * Exact signed distance from a point to an Oriented Bounding Box (OBB),
 * along with the outward unit normal in world coordinates.
 * Negative distance means inside the OBB; positive means outside.
 */
export function signedDistanceToOBB(
  p: Point,
  obb: OrientedBox
): { distance: number; normal: Point } {
  const dx = p.x - obb.cx;
  const dy = p.y - obb.cy;

  // Transform point into OBB local frame (OBB rotated clockwise by angleRad)
  const lx = dx * obb.cos + dy * obb.sin;
  const ly = -dx * obb.sin + dy * obb.cos;

  const qx = Math.abs(lx) - obb.halfW;
  const qy = Math.abs(ly) - obb.halfH;

  const outX = Math.max(qx, 0);
  const outY = Math.max(qy, 0);
  const outsideDist = Math.hypot(outX, outY);
  const insideDist = Math.min(Math.max(qx, qy), 0);
  const distance = outsideDist + insideDist;

  let lnx = 0;
  let lny = 0;

  if (outsideDist > 1e-6) {
    lnx = (lx < 0 ? -1 : 1) * (outX / outsideDist);
    lny = (ly < 0 ? -1 : 1) * (outY / outsideDist);
  } else if (qx > qy) {
    lnx = lx >= 0 ? 1 : -1;
    lny = 0;
  } else {
    lnx = 0;
    lny = ly >= 0 ? 1 : -1;
  }

  // Rotate local outward normal back into world space
  const nx = lnx * obb.cos - lny * obb.sin;
  const ny = lnx * obb.sin + lny * obb.cos;

  return { distance, normal: { x: nx, y: ny } };
}

/**
 * Exact signed distance from a point to a circular blocker (hero, beehive, boulder).
 */
export function signedDistanceToCircle(
  p: Point,
  circle: DrawCircleBlocker
): { distance: number; normal: Point } {
  const dx = p.x - circle.x;
  const dy = p.y - circle.y;
  const dist = Math.hypot(dx, dy);
  const distance = dist - circle.radius;

  if (dist > 1e-6) {
    return { distance, normal: { x: dx / dist, y: dy / dist } };
  }
  return { distance, normal: { x: 0, y: -1 } };
}

/**
 * Evaluates whether a point `p` with stroke radius `radius` is strictly clear
 * of all playfield bounds, ground/platform/obstacle OBBs, and circular hitboxes.
 */
export function queryClearance(
  p: Point,
  blockers: DrawBlockerSet,
  radius = EFFECTIVE_DRAW_RADIUS
): ClearanceResult {
  let minMargin = Infinity;
  let blockerId: string | null = null;
  let blockerKind: ClearanceResult['blockerKind'] = null;
  let normal: Point = { x: 0, y: -1 };

  const { bounds } = blockers;
  const leftMargin = p.x - (bounds.minX + radius);
  if (leftMargin < minMargin) {
    minMargin = leftMargin;
    blockerId = 'bounds:left';
    blockerKind = 'bounds';
    normal = { x: 1, y: 0 };
  }
  const rightMargin = bounds.maxX - radius - p.x;
  if (rightMargin < minMargin) {
    minMargin = rightMargin;
    blockerId = 'bounds:right';
    blockerKind = 'bounds';
    normal = { x: -1, y: 0 };
  }
  const topMargin = p.y - (bounds.minY + radius);
  if (topMargin < minMargin) {
    minMargin = topMargin;
    blockerId = 'bounds:top';
    blockerKind = 'bounds';
    normal = { x: 0, y: 1 };
  }
  const bottomMargin = bounds.maxY - radius - p.y;
  if (bottomMargin < minMargin) {
    minMargin = bottomMargin;
    blockerId = 'bounds:bottom';
    blockerKind = 'bounds';
    normal = { x: 0, y: -1 };
  }

  for (const obb of blockers.obbs) {
    const res = signedDistanceToOBB(p, obb);
    const margin = res.distance - radius;
    if (margin < minMargin) {
      minMargin = margin;
      blockerId = obb.id;
      blockerKind = 'terrain';
      normal = res.normal;
    }
  }

  for (const circle of blockers.circles) {
    const res = signedDistanceToCircle(p, circle);
    const margin = res.distance - radius;
    if (margin < minMargin) {
      minMargin = margin;
      blockerId = circle.id;
      blockerKind = 'circle';
      normal = res.normal;
    }
  }

  return {
    blocked: minMargin < 0,
    minMargin,
    blockerId,
    blockerKind,
    normal
  };
}

/**
 * Checks whether a stroke can begin at `p` without overlapping ground,
 * obstacles, hazards, or character hitboxes.
 */
export function canStartStrokeAt(
  p: Point,
  blockers: DrawBlockerSet,
  radius = EFFECTIVE_DRAW_RADIUS
): ClearanceResult {
  return queryClearance(p, blockers, radius);
}

/**
 * Mobile-friendly stroke start helper:
 * - If `p` is already clear, returns `p` directly.
 * - If a fingertip slightly grazes the outer rim of ground/curb/pillar (`-maxSnapPx <= minMargin < 0`),
 *   projects cleanly outward along the surface normal to the nearest 100% clear point so thumb drawing
 *   right next to terrain feels effortless while STILL strictly guaranteeing zero overlap.
 * - If `p` is deep inside terrain/obstacles (`minMargin < -maxSnapPx`) or jammed in a tight corner,
 *   rejects the start cleanly so drawing over obstacles remains impossible.
 */
export function resolveStartStrokePoint(
  p: Point,
  blockers: DrawBlockerSet,
  radius = EFFECTIVE_DRAW_RADIUS,
  maxSnapPx = 22
): { allowed: boolean; point: Point; snapped: boolean; blockedBy: string | null } {
  const initial = queryClearance(p, blockers, radius);
  if (!initial.blocked) {
    return { allowed: true, point: p, snapped: false, blockedBy: null };
  }

  if (initial.minMargin < -maxSnapPx) {
    return {
      allowed: false,
      point: p,
      snapped: false,
      blockedBy: initial.blockerId
    };
  }

  const pushDist = -initial.minMargin + 1.5;
  const candidate: Point = {
    x: p.x + initial.normal.x * pushDist,
    y: p.y + initial.normal.y * pushDist
  };

  const recheck = queryClearance(candidate, blockers, radius);
  if (!recheck.blocked) {
    return { allowed: true, point: candidate, snapped: true, blockedBy: null };
  }

  return {
    allowed: false,
    point: p,
    snapped: false,
    blockedBy: initial.blockerId
  };
}

/**
 * Verifies that every point along segment A -> B maintains strict clearance
 * from all OBBs, circles, and playfield bounds (prevents thin-wall tunneling).
 */
export function isSegmentClear(
  a: Point,
  b: Point,
  blockers: DrawBlockerSet,
  radius = EFFECTIVE_DRAW_RADIUS,
  stepPx = 2
): boolean {
  const dist = Math.hypot(b.x - a.x, b.y - a.y);
  const steps = Math.max(1, Math.ceil(dist / stepPx));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const pt = {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t
    };
    if (queryClearance(pt, blockers, radius).blocked) {
      return false;
    }
  }
  return true;
}

/**
 * Continuously marches the drawing nib from `lastPoint` toward `targetPoint`
 * using small swept steps (`<= 2px`).
 *
 * Guarantees:
 * 1. The line NEVER enters or crosses over ground, sloped platforms, pillars,
 *    obstacles, lava pits, or character/hazard hitboxes.
 * 2. Fast pointer flicks cannot tunnel across thin walls or platforms.
 * 3. Dragging obliquely against a surface slides cleanly along the outer edge
 *    while reporting `blocked: true` for visual/audio feedback.
 * 4. Every emitted segment `[p_i, p_{i+1}]` is verified clear along its entire length.
 */
export function advanceStrokeWithCollision(
  lastPoint: Point,
  targetPoint: Point,
  blockers: DrawBlockerSet,
  remainingInk: number,
  options: {
    radius?: number;
    sampleSpacing?: number;
    marchStep?: number;
  } = {}
): StrokeAdvanceResult {
  const radius = options.radius ?? EFFECTIVE_DRAW_RADIUS;
  const sampleSpacing = options.sampleSpacing ?? STROKE_SAMPLE_SPACING;
  const marchStep = options.marchStep ?? 2;

  if (remainingInk <= 0.5) {
    return {
      acceptedPoints: [],
      inkUsed: 0,
      blocked: false,
      blockedPoint: null,
      blockedBy: null,
      hitInkLimit: true
    };
  }

  const totalDist = Math.hypot(
    targetPoint.x - lastPoint.x,
    targetPoint.y - lastPoint.y
  );
  if (totalDist < 0.5) {
    return {
      acceptedPoints: [],
      inkUsed: 0,
      blocked: false,
      blockedPoint: null,
      blockedBy: null,
      hitInkLimit: false
    };
  }

  const acceptedPoints: Point[] = [];
  let inkLeft = remainingInk;
  let inkUsed = 0;
  let blocked = false;
  let blockedPoint: Point | null = null;
  let blockedBy: string | null = null;
  let hitInkLimit = false;

  let lastEmitted: Point = { x: lastPoint.x, y: lastPoint.y };
  let curr: Point = { x: lastPoint.x, y: lastPoint.y };
  let prevClear: Point = { x: lastPoint.x, y: lastPoint.y };

  // Cap micro-steps so even extreme flicks stay bounded & fast per frame
  const maxSteps = Math.min(480, Math.ceil(totalDist / marchStep) + 12);

  for (let step = 0; step < maxSteps; step++) {
    const remX = targetPoint.x - curr.x;
    const remY = targetPoint.y - curr.y;
    const remDist = Math.hypot(remX, remY);
    if (remDist < 0.4) break;

    const stepDist = Math.min(marchStep, remDist);
    const stepVx = (remX / remDist) * stepDist;
    const stepVy = (remY / remDist) * stepDist;
    const candidate: Point = {
      x: curr.x + stepVx,
      y: curr.y + stepVy
    };

    const hit = queryClearance(candidate, blockers, radius);
    let nextPt: Point | null = null;

    if (!hit.blocked) {
      nextPt = candidate;
    } else {
      blocked = true;
      blockedPoint = candidate;
      blockedBy = hit.blockerId;

      // Attempt safe tangential slide strictly outside the blocker surface
      const nx = hit.normal.x;
      const ny = hit.normal.y;
      const inwardDot = stepVx * nx + stepVy * ny;

      if (inwardDot < 0) {
        const slideVx = stepVx - inwardDot * nx;
        const slideVy = stepVy - inwardDot * ny;
        const slideLen = Math.hypot(slideVx, slideVy);

        if (slideLen > 0.35) {
          // Slight outward bias prevents getting pinned on curved/sloped facets
          const slideCandidate: Point = {
            x: curr.x + slideVx + nx * 0.08,
            y: curr.y + slideVy + ny * 0.08
          };
          const progressDot = slideVx * remX + slideVy * remY;

          if (
            progressDot > 0 &&
            !queryClearance(slideCandidate, blockers, radius).blocked &&
            isSegmentClear(curr, slideCandidate, blockers, radius, 1.5)
          ) {
            nextPt = slideCandidate;
          }
        }
      }

      if (!nextPt) {
        // Hard stop against surface — never penetrate or jump over an obstacle
        break;
      }
    }

    // Check whether chord from lastEmitted -> nextPt would clip a tight corner
    if (!isSegmentClear(lastEmitted, nextPt, blockers, radius, 1.8)) {
      const cornerSegLen = Math.hypot(
        prevClear.x - lastEmitted.x,
        prevClear.y - lastEmitted.y
      );
      if (cornerSegLen >= 2) {
        if (cornerSegLen > inkLeft) {
          hitInkLimit = true;
          break;
        }
        acceptedPoints.push(prevClear);
        inkUsed += cornerSegLen;
        inkLeft -= cornerSegLen;
        lastEmitted = prevClear;
      } else {
        break;
      }
    }

    prevClear = curr;
    curr = nextPt;

    const segDist = Math.hypot(curr.x - lastEmitted.x, curr.y - lastEmitted.y);
    if (segDist >= sampleSpacing) {
      if (segDist > inkLeft) {
        // Clamp final segment smoothly to exact remaining ink
        const ratio = inkLeft / segDist;
        const clamped: Point = {
          x: lastEmitted.x + (curr.x - lastEmitted.x) * ratio,
          y: lastEmitted.y + (curr.y - lastEmitted.y) * ratio
        };
        if (
          inkLeft >= 2 &&
          !queryClearance(clamped, blockers, radius).blocked &&
          isSegmentClear(lastEmitted, clamped, blockers, radius, 1.8)
        ) {
          acceptedPoints.push(clamped);
          inkUsed += inkLeft;
          inkLeft = 0;
        }
        hitInkLimit = true;
        break;
      }

      acceptedPoints.push({ x: curr.x, y: curr.y });
      inkUsed += segDist;
      inkLeft -= segDist;
      lastEmitted = curr;
    }
  }

  return {
    acceptedPoints,
    inkUsed,
    blocked,
    blockedPoint,
    blockedBy,
    hitInkLimit
  };
}

/** Computes total polyline length in logical pixels */
export function computeStrokeLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

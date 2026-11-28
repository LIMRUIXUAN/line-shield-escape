import Matter from 'matter-js';
import {
  assignBeeRole,
  createSwarmTelemetry,
  handleBeeShieldCollision,
  updateBeeSwarmAI,
  type SmartBeeAgent,
  type SwarmTelemetry
} from './beeAI';
import {
  advanceStrokeWithCollision,
  computeStrokeLength,
  EFFECTIVE_DRAW_RADIUS,
  LINE_RADIUS,
  LINE_THICKNESS,
  MIN_STROKE_LENGTH,
  resolveStartStrokePoint,
  type DrawBlockerSet,
  type DrawCircleBlocker,
  type Point
} from './drawCollision';
import { NavFlowField } from './flowField';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  type HiveSpawn,
  type StageDefinition
} from './levels';
import {
  buildPlatformEntity,
  type PlatformEntity
} from './platformFactory';
import {
  getPlatformTheme,
  type WorldThemePreset
} from './platformThemes';

export type GamePhase = 'boot' | 'draw' | 'simulate' | 'win' | 'fail';

export type FailReason = 'bee' | 'boulder' | 'lava' | 'fall' | null;

export type BeeAgent = SmartBeeAgent;

export interface BoulderAgent {
  id: string;
  body: Matter.Body;
  radius: number;
}

export interface ShieldRuntime {
  body: Matter.Body;
  /** Polyline vertices relative to body.position at creation (angle = 0) */
  localPoints: Point[];
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  shape: 'circle' | 'star' | 'ring';
}

export interface BlockedFeedback {
  point: Point;
  blockerId: string | null;
  timer: number;
}

export interface PhysicsCallbacks {
  onPhaseChange?: (phase: GamePhase) => void;
  onInkTick?: () => void;
  onBlockedBump?: () => void;
  onShieldDrop?: () => void;
  onBeeHitShield?: () => void;
  onBounce?: () => void;
  onCountdownWholeSecond?: (secLeft: number) => void;
  onWin?: (stars: number, inkRatio: number) => void;
  onFail?: (reason: FailReason) => void;
}

const CAT_TERRAIN = 0x0001;
const CAT_HERO = 0x0002;
const CAT_SHIELD = 0x0004;
const CAT_BEE = 0x0008;
const CAT_BOULDER = 0x0010;
const CAT_HAZARD = 0x0020;

export const HERO_RADIUS = 34;
export const THREE_STAR_INK_RATIO = 0.48;
export const TWO_STAR_INK_RATIO = 0.22;
const HERO_DRAW_BLOCK_RADIUS = 38;
const HIVE_DRAW_BLOCK_RADIUS = 38;
const BOULDER_DRAW_BLOCK_PAD = 4;

/** Fixed physics sub-step (120Hz = 2 sub-steps per 60Hz render frame) */
const PHYSICS_SUBSTEP_MS = 1000 / 120;

/**
 * Core deterministic physics & draw-shield engine for Line Shield Escape.
 * Guarantees explicit Matter.js cleanup on every retry/stage change.
 */
export class DrawShieldWorld {
  public phase: GamePhase = 'boot';
  public stage!: StageDefinition;
  public worldTheme!: WorldThemePreset;

  public platforms: PlatformEntity[] = [];
  public heroBody!: Matter.Body;
  public shield: ShieldRuntime | null = null;
  public bees: BeeAgent[] = [];
  public boulders: BoulderAgent[] = [];
  public particles: Particle[] = [];

  public draftStroke: Point[] = [];
  public isDrawing = false;
  public inkUsed = 0;
  public surviveRemaining = 8;
  public earnedStars = 0;
  public failReason: FailReason = null;
  public showHint = false;
  public elapsedSec = 0;
  public simElapsedSec = 0;
  public blockedFeedback: BlockedFeedback | null = null;
  public swarmTelemetry: SwarmTelemetry = createSwarmTelemetry();

  private engine: Matter.Engine | null = null;
  private blockerSet!: DrawBlockerSet;
  private flowField!: NavFlowField;
  private totalBeesSpawned = 0;
  private hiveQueues: Array<{
    hive: HiveSpawn;
    spawned: number;
    nextSpawnAt: number;
  }> = [];
  private callbacks: PhysicsCallbacks;
  private accumulatorMs = 0;
  private lastWholeCountdown = 8;
  private lastBlockedSoundAt = -1;
  private lastInkSoundAt = -1;
  private lastBounceSoundAt = -1;
  private lastBeeTapSoundAt = -1;

  constructor(callbacks: PhysicsCallbacks = {}) {
    this.callbacks = callbacks;
  }

  /** Load or cleanly reload a stage with zero residual Matter.js bodies */
  loadStage(
    stage: StageDefinition,
    worldTheme: WorldThemePreset,
    options: { keepHint?: boolean } = {}
  ): void {
    this.destroyWorld();

    this.stage = stage;
    this.worldTheme = worldTheme;
    this.phase = 'draw';
    this.draftStroke = [];
    this.isDrawing = false;
    this.inkUsed = 0;
    this.surviveRemaining = stage.surviveSeconds;
    this.lastWholeCountdown = Math.ceil(stage.surviveSeconds);
    this.earnedStars = 0;
    this.failReason = null;
    this.shield = null;
    this.bees = [];
    this.boulders = [];
    this.particles = [];
    this.simElapsedSec = 0;
    this.accumulatorMs = 0;
    this.blockedFeedback = null;
    this.showHint = Boolean(options.keepHint);
    this.swarmTelemetry = createSwarmTelemetry();
    this.totalBeesSpawned = 0;

    this.engine = Matter.Engine.create({
      gravity: { x: 0, y: 1.05, scale: 0.001 },
      positionIterations: 8,
      velocityIterations: 6
    });

    const world = this.engine.world;

    // 1. Build reusable platform entities (single source of truth for visuals, Matter, & draw-block)
    this.platforms = stage.platforms.map((spec) =>
      buildPlatformEntity(spec, worldTheme, {
        terrain: CAT_TERRAIN,
        hazard: CAT_HAZARD
      })
    );
    Matter.Composite.add(
      world,
      this.platforms.map((p) => p.body)
    );

    // 2. Build Mochi hero body (dynamic body — Matter.Engine only ticks during 'simulate')
    this.heroBody = Matter.Bodies.circle(
      stage.heroSpawn.x,
      stage.heroSpawn.y,
      HERO_RADIUS,
      {
        isStatic: false,
        density: 0.0022,
        friction: 0.72,
        frictionStatic: 0.92,
        restitution: 0.12,
        label: 'hero',
        collisionFilter: {
          category: CAT_HERO,
          mask: CAT_TERRAIN | CAT_SHIELD | CAT_BEE | CAT_BOULDER | CAT_HAZARD
        }
      }
    );
    Matter.Composite.add(world, this.heroBody);

    // 3. Build stage boulders (dynamic bodies — held frozen until 'simulate' ticks engine)
    for (const bSpec of stage.boulders) {
      const bBody = Matter.Bodies.circle(bSpec.x, bSpec.y, bSpec.radius, {
        isStatic: false,
        density: 0.0018,
        friction: 0.35,
        frictionAir: 0.004,
        restitution: 0.42,
        label: `boulder:${bSpec.id}`,
        collisionFilter: {
          category: CAT_BOULDER,
          mask: CAT_TERRAIN | CAT_HERO | CAT_SHIELD | CAT_BEE | CAT_BOULDER | CAT_HAZARD
        }
      });
      Matter.Composite.add(world, bBody);
      this.boulders.push({
        id: bSpec.id,
        body: bBody,
        radius: bSpec.radius
      });
    }

    // 4. Prepare hive spawn queues
    this.hiveQueues = stage.hives.map((hive) => ({
      hive,
      spawned: 0,
      nextSpawnAt: 0.12
    }));

    // 5. Build draw-blocking geometry set & Dijkstra obstacle-avoiding Flow Field for bees
    this.rebuildBlockerSet();
    this.flowField = new NavFlowField(this.platforms.map((p) => p.obb));
    this.flowField.updateGoal(stage.heroSpawn);

    // 6. Wire collision events
    Matter.Events.on(this.engine, 'collisionStart', (ev) => {
      this.handleCollisions(ev.pairs);
    });

    this.callbacks.onPhaseChange?.(this.phase);
  }

  /**
   * Re-theme all platforms in-place (instant platform redesign!) without
   * interrupting the current stage or losing player progress.
   */
  applyWorldTheme(worldTheme: WorldThemePreset): void {
    this.worldTheme = worldTheme;
    for (const entity of this.platforms) {
      const baseThemeId =
        entity.spec.theme ??
        (entity.spec.kind === 'lava'
          ? 'hazard-lava'
          : entity.spec.kind === 'bouncy-pad'
            ? 'bouncy-slime'
            : entity.spec.kind === 'ledge'
              ? 'wood-plank'
              : entity.spec.kind === 'ground'
                ? 'grass-meadow'
                : 'stone-ruin');
      entity.theme = getPlatformTheme(baseThemeId, worldTheme);
    }
  }

  getRemainingInk(): number {
    return Math.max(0, this.stage.inkBudget - this.inkUsed);
  }

  getInkRatio(): number {
    if (!this.stage || this.stage.inkBudget <= 0) return 1;
    return Math.max(0, Math.min(1, this.getRemainingInk() / this.stage.inkBudget));
  }

  getBlockerSet(): DrawBlockerSet {
    return this.blockerSet;
  }

  /** Begin drawing a protective shield stroke at logical point `pt` (mobile thumb-snap aware) */
  beginStroke(pt: Point, options: { allowEdgeSnap?: boolean } = {}): boolean {
    if (this.phase !== 'draw') return false;

    const maxSnap = options.allowEdgeSnap === false ? 0 : 20;
    const resolved = resolveStartStrokePoint(
      pt,
      this.blockerSet,
      EFFECTIVE_DRAW_RADIUS,
      maxSnap
    );
    if (!resolved.allowed) {
      this.triggerBlockedFeedback(pt, resolved.blockedBy);
      return false;
    }

    this.isDrawing = true;
    this.draftStroke = [{ x: resolved.point.x, y: resolved.point.y }];
    this.inkUsed = 0;
    return true;
  }

  /** Extend the current stroke while strictly blocking ground, platforms & obstacles */
  extendStroke(pt: Point): void {
    if (this.phase !== 'draw' || !this.isDrawing || this.draftStroke.length === 0) {
      return;
    }

    const lastPt = this.draftStroke[this.draftStroke.length - 1];
    const result = advanceStrokeWithCollision(
      lastPt,
      pt,
      this.blockerSet,
      this.getRemainingInk()
    );

    if (result.acceptedPoints.length > 0) {
      this.draftStroke.push(...result.acceptedPoints);
      this.inkUsed += result.inkUsed;

      if (this.elapsedSec - this.lastInkSoundAt > 0.055) {
        this.lastInkSoundAt = this.elapsedSec;
        this.callbacks.onInkTick?.();
      }
    }

    if (result.blocked && result.blockedPoint) {
      this.triggerBlockedFeedback(result.blockedPoint, result.blockedBy);
    }
  }

  /** Finish stroke on pointerup and release physics simulation! */
  endStroke(): void {
    if (this.phase !== 'draw' || !this.isDrawing) return;
    this.isDrawing = false;

    const length = computeStrokeLength(this.draftStroke);
    if (this.draftStroke.length < 2 || length < MIN_STROKE_LENGTH) {
      // Accidental tap or tiny dot — reset smoothly without punishing the player
      this.draftStroke = [];
      this.inkUsed = 0;
      return;
    }

    this.startSimulation();
  }

  /** Cancel an in-progress draft stroke cleanly */
  cancelDraftStroke(): void {
    if (this.phase !== 'draw') return;
    this.isDrawing = false;
    this.draftStroke = [];
    this.inkUsed = 0;
  }

  /** Advance visual timers & fixed-timestep physics simulation */
  update(dtSec: number, paused: boolean): void {
    const safeDt = Math.min(Math.max(dtSec, 0), 0.05);
    this.elapsedSec += safeDt;

    if (this.blockedFeedback) {
      this.blockedFeedback.timer -= safeDt;
      if (this.blockedFeedback.timer <= 0) {
        this.blockedFeedback = null;
      }
    }

    this.updateParticles(safeDt);

    if (paused || !this.engine) return;

    if (this.phase === 'simulate') {
      // Clamp frame delta <= 16.67ms per YouTube Playables stability spec
      const clampedMs = Math.min(safeDt * 1000, 16.67);
      this.accumulatorMs += clampedMs;

      while (this.accumulatorMs >= PHYSICS_SUBSTEP_MS && this.phase === 'simulate') {
        this.stepSimulation(PHYSICS_SUBSTEP_MS / 1000);
        this.accumulatorMs -= PHYSICS_SUBSTEP_MS;
      }
    }
  }

  destroyWorld(): void {
    if (this.engine) {
      Matter.Events.off(this.engine, 'collisionStart');
      Matter.World.clear(this.engine.world, false);
      Matter.Engine.clear(this.engine);
      this.engine = null;
    }
  }

  private rebuildBlockerSet(): void {
    const circles: DrawCircleBlocker[] = [
      {
        id: 'hero',
        kind: 'hero',
        x: this.stage.heroSpawn.x,
        y: this.stage.heroSpawn.y,
        radius: HERO_DRAW_BLOCK_RADIUS
      },
      ...this.stage.hives.map((h) => ({
        id: h.id,
        kind: 'hive' as const,
        x: h.x,
        y: h.y,
        radius: HIVE_DRAW_BLOCK_RADIUS
      })),
      ...this.stage.boulders.map((b) => ({
        id: b.id,
        kind: 'boulder' as const,
        x: b.x,
        y: b.y,
        radius: b.radius + BOULDER_DRAW_BLOCK_PAD
      }))
    ];

    this.blockerSet = {
      obbs: this.platforms.filter((p) => p.blocksDraw).map((p) => p.obb),
      circles,
      bounds: {
        minX: 16,
        maxX: LOGICAL_WIDTH - 16,
        minY: 140,
        maxY: LOGICAL_HEIGHT - 16
      }
    };
  }

  private triggerBlockedFeedback(point: Point, blockerId: string | null): void {
    this.blockedFeedback = {
      point: { x: point.x, y: point.y },
      blockerId,
      timer: 0.24
    };

    if (this.elapsedSec - this.lastBlockedSoundAt > 0.14) {
      this.lastBlockedSoundAt = this.elapsedSec;
      this.callbacks.onBlockedBump?.();
      this.spawnBurst(point.x, point.y, '#FF5C5C', 4, 'circle');
    }
  }

  private startSimulation(): void {
    if (!this.engine) return;

    this.phase = 'simulate';
    this.showHint = false;
    this.simElapsedSec = 0;
    this.surviveRemaining = this.stage.surviveSeconds;
    this.lastWholeCountdown = Math.ceil(this.stage.surviveSeconds);

    // 1. Convert validated polyline into a 16px-thick rigid Matter.js compound shield
    const shieldBody = this.buildShieldCompoundBody(this.draftStroke);
    const originX = shieldBody.position.x;
    const originY = shieldBody.position.y;
    const localPoints = this.draftStroke.map((pt) => ({
      x: pt.x - originX,
      y: pt.y - originY
    }));

    this.shield = { body: shieldBody, localPoints };
    Matter.Composite.add(this.engine.world, shieldBody);

    // 2. Initialize Mochi & boulder starting velocities for simulation
    Matter.Body.setVelocity(this.heroBody, { x: 0, y: 0 });
    Matter.Body.setAngularVelocity(this.heroBody, 0);

    for (let i = 0; i < this.boulders.length; i++) {
      const b = this.boulders[i];
      const spec = this.stage.boulders[i];
      if (spec?.initialVx) {
        Matter.Body.setVelocity(b.body, { x: spec.initialVx, y: 0 });
      }
    }

    this.callbacks.onShieldDrop?.();
    this.callbacks.onPhaseChange?.(this.phase);
  }

  private buildShieldCompoundBody(points: readonly Point[]): Matter.Body {
    const shieldFilter = {
      category: CAT_SHIELD,
      mask: CAT_TERRAIN | CAT_HERO | CAT_BEE | CAT_BOULDER | CAT_HAZARD
    };
    // Lighter, more movable ink physics (~38% lighter than heavy static-feeling ink):
    // bees visibly rock, slide, and lift unanchored lines, rewarding smart bracing!
    const partDensity = 0.00138;
    const parts: Matter.Body[] = [];

    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;

      const angle = Math.atan2(dy, dx);
      parts.push(
        Matter.Bodies.rectangle(
          (a.x + b.x) * 0.5,
          (a.y + b.y) * 0.5,
          len,
          LINE_THICKNESS,
          {
            angle,
            density: partDensity,
            label: 'shield-seg',
            collisionFilter: { ...shieldFilter }
          }
        )
      );
    }

    // Rounded joint caps prevent gaps or sharp polygon snags at vertices
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      parts.push(
        Matter.Bodies.circle(p.x, p.y, LINE_RADIUS, {
          density: partDensity,
          label: 'shield-cap',
          collisionFilter: { ...shieldFilter }
        })
      );
    }

    return Matter.Body.create({
      parts,
      density: partDensity,
      friction: 0.5,
      frictionStatic: 0.62,
      frictionAir: 0.012,
      restitution: 0.14,
      label: 'shield',
      collisionFilter: shieldFilter
    });
  }

  private stepSimulation(subDtSec: number): void {
    if (!this.engine) return;

    this.simElapsedSec += subDtSec;
    this.surviveRemaining = Math.max(
      0,
      this.stage.surviveSeconds - this.simElapsedSec
    );

    const wholeSec = Math.ceil(this.surviveRemaining);
    if (wholeSec < this.lastWholeCountdown && wholeSec > 0) {
      this.lastWholeCountdown = wholeSec;
      this.callbacks.onCountdownWholeSecond?.(wholeSec);
    }

    // Spawn angry bees from hives
    for (const q of this.hiveQueues) {
      if (
        q.spawned < q.hive.beeCount &&
        this.simElapsedSec >= q.nextSpawnAt
      ) {
        this.spawnBee(q.hive, q.spawned);
        q.spawned++;
        q.nextSpawnAt = this.simElapsedSec + q.hive.spawnInterval;
      }
    }

    // Run Dijkstra Flow Field + Context Steering + Tactical Shield-Breaching bee swarm AI
    updateBeeSwarmAI(this.swarmTelemetry, {
      engine: this.engine,
      heroPos: this.heroBody.position,
      flowField: this.flowField,
      terrainObbs: this.platforms.map((p) => p.obb),
      shield: this.shield,
      bees: this.bees,
      simElapsedSec: this.simElapsedSec,
      dtSec: subDtSec,
      forceMultiplier: this.stage.beeForceScale,
      onPrySpark: (pt) => {
        this.spawnBurst(pt.x, pt.y, '#FFB703', 3, 'circle');
      },
      onRamImpact: (pt) => {
        this.spawnBurst(pt.x, pt.y, '#FF5C5C', 6, 'star');
      }
    });

    Matter.Engine.update(this.engine, subDtSec * 1000);

    // Out-of-bounds hero check (fell off island/platform)
    if (
      this.heroBody.position.y > LOGICAL_HEIGHT + 70 ||
      this.heroBody.position.x < -80 ||
      this.heroBody.position.x > LOGICAL_WIDTH + 80
    ) {
      this.triggerFail('fall');
      return;
    }

    // Check win timer!
    if (this.surviveRemaining <= 0 && this.phase === 'simulate') {
      this.triggerWin();
    }
  }

  private spawnBee(hive: HiveSpawn, idx: number): void {
    if (!this.engine) return;
    const angle = (idx / Math.max(1, hive.beeCount)) * Math.PI * 2;
    const ox = Math.cos(angle) * 20;
    const oy = Math.sin(angle) * 14 + 26;

    const { role, flankSide, slotOffset } = assignBeeRole(this.totalBeesSpawned++);
    const beeBody = Matter.Bodies.circle(hive.x + ox, hive.y + oy, 14, {
      density: 0.00072,
      friction: 0.08,
      frictionAir: 0.024,
      restitution: 0.65,
      label: `bee:${hive.id}:${idx}`,
      collisionFilter: {
        category: CAT_BEE,
        // Exclude CAT_BEE so large 15-22 bee swarms never lock/clump into rigid traffic jams;
        // smooth boid separation + individual attack slots fan them cleanly across the entire shield!
        mask: CAT_TERRAIN | CAT_HERO | CAT_SHIELD | CAT_BOULDER
      }
    });

    const spreadAngle = -Math.PI * 0.15 + ((idx % 9) / 8) * Math.PI * 1.3;
    Matter.Body.setVelocity(beeBody, {
      x: Math.cos(spreadAngle) * 3.8 + flankSide * 1.4,
      y: Math.sin(spreadAngle) * 2.2
    });
    Matter.Composite.add(this.engine.world, beeBody);

    this.bees.push({
      id: `${hive.id}:${idx}`,
      body: beeBody,
      speed: hive.beeSpeed,
      buzzPhase: idx * 1.618,
      facingLeft: flankSide < 0,
      role,
      tactic: role === 'rammer' ? 'windup' : 'flank',
      flankSide,
      slotOffset,
      chargeLevel: 0,
      stateTimer: 0.25 + (idx % 4) * 0.12,
      ramCooldown: 0.28 + (idx % 5) * 0.22,
      impactCooldown: 0,
      activeShieldContact: null
    });

    this.spawnBurst(hive.x + ox, hive.y + oy, '#FFD43B', 4, 'circle');
  }

  private handleCollisions(pairs: Matter.Pair[]): void {
    if (this.phase !== 'simulate') return;

    for (const pair of pairs) {
      const a = pair.bodyA.parent ?? pair.bodyA;
      const b = pair.bodyB.parent ?? pair.bodyB;
      const la = a.label;
      const lb = b.label;

      const isHeroA = la === 'hero';
      const isHeroB = lb === 'hero';

      if (isHeroA || isHeroB) {
        const other = isHeroA ? lb : la;
        if (other.startsWith('bee:')) {
          this.triggerFail('bee');
          return;
        }
        if (other.startsWith('boulder:')) {
          this.triggerFail('boulder');
          return;
        }
        if (other.startsWith('lava:')) {
          this.triggerFail('lava');
          return;
        }
      }

      // Bee engaging shield -> tactical prying lift / torque ram impulse!
      const isBeeA = la.startsWith('bee:');
      const isBeeB = lb.startsWith('bee:');
      if ((isBeeA && lb === 'shield') || (isBeeB && la === 'shield')) {
        const beeBody = isBeeA ? a : b;
        const shieldBody = isBeeA ? b : a;
        const contact = pair.collision.supports[0] ?? {
          x: beeBody.position.x,
          y: beeBody.position.y
        };
        const beeAgent = this.bees.find((item) => item.body === beeBody);
        if (beeAgent) {
          handleBeeShieldCollision(
            beeAgent,
            shieldBody,
            contact,
            this.swarmTelemetry,
            this.stage.beeForceScale,
            {
              onPrySpark: (pt) => this.spawnBurst(pt.x, pt.y, '#FFB703', 4, 'circle'),
              onRamImpact: (pt) => this.spawnBurst(pt.x, pt.y, '#FF5C5C', 6, 'star')
            }
          );
        }
        if (this.elapsedSec - this.lastBeeTapSoundAt > 0.08) {
          this.lastBeeTapSoundAt = this.elapsedSec;
          this.callbacks.onBeeHitShield?.();
          this.spawnBurst(contact.x, contact.y, '#5EEAD4', 3, 'circle');
        }
      }

      // Bouncy slime pad energetic spring launch!
      const isBouncyA = la.startsWith('bouncy:');
      const isBouncyB = lb.startsWith('bouncy:');
      if (isBouncyA || isBouncyB) {
        const otherBody = isBouncyA ? b : a;
        if (!otherBody.isStatic) {
          const pad = isBouncyA ? a : b;
          const upX = Math.sin(pad.angle);
          const upY = -Math.cos(pad.angle);
          Matter.Body.setVelocity(otherBody, {
            x: otherBody.velocity.x * 0.75 + upX * 11.5,
            y: Math.min(-8.5, upY * 12.2)
          });
          if (this.elapsedSec - this.lastBounceSoundAt > 0.14) {
            this.lastBounceSoundAt = this.elapsedSec;
            this.callbacks.onBounce?.();
            this.spawnBurst(
              otherBody.position.x,
              otherBody.position.y + 18,
              '#6EF2B2',
              7,
              'circle'
            );
          }
        }
      }
    }
  }

  private triggerWin(): void {
    this.phase = 'win';
    const ratio = this.getInkRatio();
    this.earnedStars =
      ratio >= THREE_STAR_INK_RATIO ? 3 : ratio >= TWO_STAR_INK_RATIO ? 2 : 1;

    // Celebratory star burst around Mochi!
    this.spawnBurst(
      this.heroBody.position.x,
      this.heroBody.position.y - 20,
      '#FFD43B',
      18,
      'star'
    );
    this.spawnBurst(
      this.heroBody.position.x,
      this.heroBody.position.y - 10,
      '#38D9C5',
      12,
      'circle'
    );

    this.callbacks.onWin?.(this.earnedStars, ratio);
    this.callbacks.onPhaseChange?.(this.phase);
  }

  private triggerFail(reason: FailReason): void {
    if (this.phase !== 'simulate') return;
    this.phase = 'fail';
    this.failReason = reason;

    this.spawnBurst(
      this.heroBody.position.x,
      this.heroBody.position.y,
      '#FF6B6B',
      14,
      'circle'
    );

    this.callbacks.onFail?.(reason);
    this.callbacks.onPhaseChange?.(this.phase);
  }

  public spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    shape: Particle['shape']
  ): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const spd = 70 + Math.random() * 170;
      const life = 0.35 + Math.random() * 0.45;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 45,
        radius: shape === 'star' ? 7 + Math.random() * 5 : 4 + Math.random() * 4,
        color,
        life,
        maxLife: life,
        shape
      });
    }
  }

  private updateParticles(dtSec: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtSec;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      p.vy += 320 * dtSec;
    }
  }
}

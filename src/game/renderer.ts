import { LINE_THICKNESS, type Point } from './drawCollision';
import { HERO_RADIUS, type DrawShieldWorld } from './drawPhysics';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './levels';
import { renderPlatformEntity } from './platformFactory';
import type { StickerLibrary, BuiltinStickerId } from './stickers';

export interface ViewportMetrics {
  cssWidth: number;
  cssHeight: number;
  dpr: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Responsive 720x1080 Logical-Space Canvas Renderer.
 * Expands sky/notebook scenery seamlessly on 16:9 desktops and tall 9:16 mobile screens
 * without letterboxing or resetting physics/strokes on resize.
 */
export class GameRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private metrics: ViewportMetrics = {
    cssWidth: 720,
    cssHeight: 1080,
    dpr: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D canvas context.');
    }
    this.ctx = ctx;
    this.resize();
  }

  /** Recompute canvas backing resolution & scale cleanly without touching gameplay state */
  resize(): ViewportMetrics {
    const cssWidth = Math.max(320, window.innerWidth);
    const cssHeight = Math.max(320, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(cssWidth * dpr);
    this.canvas.height = Math.round(cssHeight * dpr);
    this.canvas.style.width = `${cssWidth}px`;
    this.canvas.style.height = `${cssHeight}px`;

    const scale = Math.min(cssWidth / LOGICAL_WIDTH, cssHeight / LOGICAL_HEIGHT);
    const offsetX = (cssWidth - LOGICAL_WIDTH * scale) * 0.5;
    const offsetY = (cssHeight - LOGICAL_HEIGHT * scale) * 0.5;

    this.metrics = { cssWidth, cssHeight, dpr, scale, offsetX, offsetY };
    return this.metrics;
  }

  getMetrics(): ViewportMetrics {
    return this.metrics;
  }

  screenToLogical(clientX: number, clientY: number): Point {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left - this.metrics.offsetX) / this.metrics.scale;
    const y = (clientY - rect.top - this.metrics.offsetY) / this.metrics.scale;
    return { x, y };
  }

  render(world: DrawShieldWorld, stickers: StickerLibrary): void {
    const { ctx } = this;
    const { cssWidth, cssHeight, dpr, scale, offsetX, offsetY } = this.metrics;
    const theme = world.worldTheme;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Full-bleed sky & anime notebook grid backdrop (zero black bars!)
    this.drawFullBleedBackdrop(ctx, cssWidth, cssHeight, world);

    // 2. Transform into logical 720x1080 playfield space
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Subtle soft side guides on wide landscape screens so draw boundaries feel intentional
    if (offsetX > 24) {
      ctx.save();
      ctx.strokeStyle = theme.gridColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 10]);
      ctx.strokeRect(14, 138, LOGICAL_WIDTH - 28, LOGICAL_HEIGHT - 154);
      ctx.restore();
    }

    // 3. Draw decorative clouds & rolling distant hills inside logical frame
    this.drawPlayfieldDecor(ctx, world);

    // 4. Draw hint / tutorial dashed curve (under stickers & stroke)
    const shouldShowTutorial =
      world.phase === 'draw' &&
      !world.isDrawing &&
      world.draftStroke.length === 0 &&
      (Boolean(world.stage.showTutorialHand) || world.showHint);

    if (shouldShowTutorial && world.stage.hintPath.length >= 2) {
      this.drawHintCurve(
        ctx,
        world.stage.hintPath,
        stickers,
        world.elapsedSec,
        theme.inkStrokeColor
      );
    }

    // 5. Render all reusable platforms & obstacles
    for (const platform of world.platforms) {
      renderPlatformEntity(ctx, platform, stickers, world.elapsedSec);
    }

    // 6. Highlight exact blocked surface if player just hit ground/obstacle while drawing
    if (world.blockedFeedback && world.blockedFeedback.blockerId) {
      this.drawBlockedSurfaceGlow(ctx, world);
    }

    // 7. Draw beehives
    for (const hive of world.stage.hives) {
      const wobble =
        world.phase === 'simulate'
          ? Math.sin(world.elapsedSec * 28 + hive.x) * 0.09
          : Math.sin(world.elapsedSec * 2.2 + hive.x) * 0.035;
      // Cute branch stem holding hive from above
      ctx.save();
      ctx.strokeStyle = '#6D4C41';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hive.x, hive.y - 42);
      ctx.lineTo(hive.x, hive.y - 68);
      ctx.stroke();
      ctx.restore();

      stickers.draw(ctx, 'hive', hive.x, hive.y, 98, 98, { angle: wobble });
    }

    // 8. Draw grumpy boulders
    for (const boulder of world.boulders) {
      const size = boulder.radius * 2.65;
      stickers.draw(
        ctx,
        'boulder',
        boulder.body.position.x,
        boulder.body.position.y,
        size,
        size,
        { angle: boulder.body.angle }
      );
    }

    // 9. Draw Mochi hero anime sticker with live expression & gentle bob
    this.drawHero(ctx, world, stickers);

    // 10. Draw active or draft ink shield stroke
    if (world.phase === 'draw' && world.draftStroke.length >= 1) {
      this.drawInkPolyline(
        ctx,
        world.draftStroke,
        theme.inkStrokeColor,
        theme.inkHighlightColor,
        true,
        world.getInkRatio(),
        world.elapsedSec
      );
    } else if (world.shield) {
      const { body, localPoints } = world.shield;
      ctx.save();
      ctx.translate(body.position.x, body.position.y);
      ctx.rotate(body.angle);
      this.drawInkPolyline(
        ctx,
        localPoints,
        theme.inkStrokeColor,
        theme.inkHighlightColor,
        false,
        1,
        world.elapsedSec
      );
      ctx.restore();
    }

    // 11. Draw angry bees with tactical charge/pry telegraph aura
    for (const bee of world.bees) {
      const bx = bee.body.position.x;
      const by = bee.body.position.y;
      const isRamming = bee.tactic === 'ram';
      const isPrying = bee.tactic === 'pry';

      if (bee.chargeLevel > 0.2 || isRamming || isPrying) {
        const auraAlpha = Math.min(0.75, 0.25 + bee.chargeLevel * 0.5);
        const auraRadius = isRamming ? 27 : 23 + Math.sin(world.elapsedSec * 24) * 2.5;
        ctx.save();
        ctx.translate(bx, by);
        ctx.fillStyle = isRamming
          ? `rgba(255, 72, 72, ${(auraAlpha * 0.45).toFixed(3)})`
          : `rgba(255, 183, 3, ${(auraAlpha * 0.4).toFixed(3)})`;
        ctx.strokeStyle = isRamming
          ? `rgba(255, 59, 78, ${auraAlpha.toFixed(3)})`
          : `rgba(245, 158, 11, ${auraAlpha.toFixed(3)})`;
        ctx.lineWidth = isRamming ? 3.2 : 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, auraRadius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      const flutter = 1 + Math.sin(world.elapsedSec * 42 + bee.buzzPhase) * 0.07;
      const shakeX =
        bee.tactic === 'windup' && bee.chargeLevel > 0.35
          ? Math.sin(world.elapsedSec * 55 + bee.buzzPhase) * 2.2
          : 0;
      const ramScale = isRamming ? 1.12 : 1;

      stickers.draw(ctx, 'bee_angry', bx + shakeX, by, 48 * ramScale, 48 * ramScale, {
        flipX: bee.facingLeft,
        scaleX: flutter,
        scaleY: 2 - flutter,
        angle: isPrying
          ? -0.28 * (bee.facingLeft ? -1 : 1)
          : Math.sin(world.elapsedSec * 16 + bee.buzzPhase) * 0.12
      });
    }

    // 12. Draw crisp blocked-nib indicator ("can't draw over ground/obstacle!")
    if (world.blockedFeedback) {
      this.drawBlockedIndicator(ctx, world.blockedFeedback.point, world.blockedFeedback.timer);
    }

    // 13. Draw particles (sparks, bounce blobs, victory stars)
    this.drawParticles(ctx, world);

    ctx.restore();
  }

  private drawFullBleedBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    world: DrawShieldWorld
  ): void {
    const theme = world.worldTheme;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, theme.skyTop);
    grad.addColorStop(1, theme.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Soft anime notebook graph grid
    const gridGap = 36;
    ctx.save();
    ctx.strokeStyle = theme.gridColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += gridGap) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
    }
    for (let y = 0; y <= h; y += gridGap) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
    }
    ctx.stroke();
    ctx.restore();

    // Distant soft rolling hills anchored cleanly near bottom edge
    ctx.save();
    ctx.fillStyle = theme.hillBack;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.78);
    ctx.quadraticCurveTo(w * 0.25, h * 0.69, w * 0.52, h * 0.78);
    ctx.quadraticCurveTo(w * 0.78, h * 0.86, w, h * 0.75);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = theme.hillFront;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.86);
    ctx.quadraticCurveTo(w * 0.32, h * 0.8, w * 0.64, h * 0.88);
    ctx.quadraticCurveTo(w * 0.84, h * 0.92, w, h * 0.84);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawPlayfieldDecor(
    ctx: CanvasRenderingContext2D,
    world: DrawShieldWorld
  ): void {
    const t = world.elapsedSec;
    const cloudColor = world.worldTheme.cloudColor;

    const clouds = [
      { baseX: 110, y: 215, s: 1.0, speed: 6 },
      { baseX: 540, y: 245, s: 0.82, speed: 4.5 },
      { baseX: 330, y: 410, s: 0.68, speed: 3.5 }
    ];

    ctx.save();
    ctx.fillStyle = cloudColor;
    ctx.globalAlpha = 0.72;
    for (const c of clouds) {
      const x = ((c.baseX + t * c.speed) % (LOGICAL_WIDTH + 160)) - 80;
      ctx.save();
      ctx.translate(x, c.y);
      ctx.scale(c.s, c.s);
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.arc(24, -6, 30, 0, Math.PI * 2);
      ctx.arc(52, 2, 22, 0, Math.PI * 2);
      ctx.arc(-22, 6, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  private drawHero(
    ctx: CanvasRenderingContext2D,
    world: DrawShieldWorld,
    stickers: StickerLibrary
  ): void {
    let stickerId: BuiltinStickerId = 'hero_calm';
    if (world.phase === 'win') {
      stickerId = 'hero_happy';
    } else if (world.phase === 'fail') {
      stickerId = 'hero_bonked';
    } else if (world.phase === 'simulate') {
      stickerId = 'hero_panic';
    }

    const breathe =
      world.phase === 'draw'
        ? Math.sin(world.elapsedSec * 3.6) * 0.035
        : world.phase === 'win'
          ? Math.abs(Math.sin(world.elapsedSec * 7.5)) * 0.08
          : 0;

    const bounceY =
      world.phase === 'win'
        ? -Math.abs(Math.sin(world.elapsedSec * 7.5)) * 14
        : 0;

    const size = HERO_RADIUS * 2.95;
    stickers.draw(
      ctx,
      stickerId,
      world.heroBody.position.x,
      world.heroBody.position.y - 4 + bounceY,
      size,
      size,
      {
        angle: world.heroBody.angle,
        scaleX: 1 - breathe * 0.65,
        scaleY: 1 + breathe
      }
    );
  }

  private drawInkPolyline(
    ctx: CanvasRenderingContext2D,
    points: readonly Point[],
    strokeColor: string,
    highlightColor: string,
    showNib: boolean,
    inkRatio = 1,
    elapsedSec = 0
  ): void {
    if (points.length === 0) return;

    const tracePath = () => {
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      if (points.length === 1) {
        ctx.lineTo(points[0].x + 0.1, points[0].y);
        return;
      }
      for (let i = 1; i < points.length - 1; i++) {
        const midX = (points[i].x + points[i + 1].x) * 0.5;
        const midY = (points[i].y + points[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(points[i].x, points[i].y, midX, midY);
      }
      const last = points[points.length - 1];
      ctx.lineTo(last.x, last.y);
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Die-cut white sticker rim around the drawn ink shield
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    tracePath();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = LINE_THICKNESS + 7;
    ctx.stroke();
    ctx.restore();

    // 2. Dark anime cel-outline
    tracePath();
    ctx.strokeStyle = '#1E233A';
    ctx.lineWidth = LINE_THICKNESS + 3;
    ctx.stroke();

    // 3. Saturated ink core
    tracePath();
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = LINE_THICKNESS - 3;
    ctx.stroke();

    // 4. Glossy inner anime highlight
    tracePath();
    ctx.strokeStyle = highlightColor;
    ctx.lineWidth = 4.5;
    ctx.globalAlpha = 0.75;
    ctx.stroke();

    // 5. High-visibility mobile touch nib halo + live ink ring while drawing
    if (showNib) {
      const tip = points[points.length - 1];
      const pulse = 1 + Math.sin(elapsedSec * 12) * 0.08;
      const ringColor =
        inkRatio < 0.22 ? '#EF4444' : inkRatio < 0.48 ? '#F59E0B' : strokeColor;

      ctx.globalAlpha = 0.26;
      ctx.fillStyle = ringColor;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 26 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Radial ink arc around the fingertip so remaining ink is visible without looking up
      ctx.globalAlpha = 0.92;
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(
        tip.x,
        tip.y,
        24,
        -Math.PI * 0.5,
        -Math.PI * 0.5 + Math.PI * 2 * Math.max(0.02, inkRatio)
      );
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#1E233A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, LINE_THICKNESS * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawHintCurve(
    ctx: CanvasRenderingContext2D,
    hintPath: readonly Point[],
    stickers: StickerLibrary,
    elapsedSec: number,
    accentColor: string
  ): void {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Soft dashed guide path
    ctx.strokeStyle = accentColor;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 10;
    ctx.setLineDash([16, 16]);
    ctx.lineDashOffset = -elapsedSec * 42;
    ctx.beginPath();
    ctx.moveTo(hintPath[0].x, hintPath[0].y);
    for (let i = 1; i < hintPath.length; i++) {
      ctx.lineTo(hintPath[i].x, hintPath[i].y);
    }
    ctx.stroke();

    // Animate reusable anime ghost_hand smoothly along the guide path
    const totalSegments = hintPath.length - 1;
    const cycle = (elapsedSec * 0.52) % 1.25;
    const t = Math.min(1, cycle);
    const scaled = t * totalSegments;
    const idx = Math.min(totalSegments - 1, Math.floor(scaled));
    const localT = scaled - idx;
    const a = hintPath[idx];
    const b = hintPath[idx + 1];
    const hx = a.x + (b.x - a.x) * localT;
    const hy = a.y + (b.y - a.y) * localT;

    const fadeAlpha = cycle > 1 ? Math.max(0, 1 - (cycle - 1) * 4) : 0.92;
    stickers.draw(ctx, 'ghost_hand', hx + 18, hy + 24, 72, 72, {
      alpha: fadeAlpha,
      angle: -0.18
    });

    ctx.restore();
  }

  private drawBlockedSurfaceGlow(
    ctx: CanvasRenderingContext2D,
    world: DrawShieldWorld
  ): void {
    const fb = world.blockedFeedback;
    if (!fb || !fb.blockerId) return;

    const alpha = Math.min(1, fb.timer / 0.24) * 0.65;
    const hitPlatform = world.platforms.find((p) => p.spec.id === fb.blockerId);
    if (hitPlatform) {
      const { obb, spec } = hitPlatform;
      ctx.save();
      ctx.translate(obb.cx, obb.cy);
      if (obb.angleRad !== 0) ctx.rotate(obb.angleRad);
      ctx.strokeStyle = `rgba(255, 77, 94, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 7;
      ctx.strokeRect(
        -spec.width * 0.5 - 3,
        -spec.height * 0.5 - 3,
        spec.width + 6,
        spec.height + 6
      );
      ctx.restore();
      return;
    }

    const hitCircle = world
      .getBlockerSet()
      .circles.find((c) => c.id === fb.blockerId);
    if (hitCircle) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 77, 94, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 6;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.arc(hitCircle.x, hitCircle.y, hitCircle.radius + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBlockedIndicator(
    ctx: CanvasRenderingContext2D,
    point: Point,
    timer: number
  ): void {
    const alpha = Math.min(1, timer / 0.22);
    const pulse = 1 + (1 - alpha) * 0.45;
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.scale(pulse, pulse);
    ctx.globalAlpha = alpha;

    ctx.fillStyle = 'rgba(255, 92, 108, 0.22)';
    ctx.strokeStyle = '#FF3B4E';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Crisp X mark inside blocked ring
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.lineTo(6, 6);
    ctx.moveTo(6, -6);
    ctx.lineTo(-6, 6);
    ctx.stroke();
    ctx.restore();
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    world: DrawShieldWorld
  ): void {
    for (const p of world.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.fillStyle = p.color;

      if (p.shape === 'star') {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? p.radius : p.radius * 0.48;
          const a = (Math.PI * i) / 5 - Math.PI * 0.5;
          const sx = Math.cos(a) * r;
          const sy = Math.sin(a) * r;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#1E233A';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

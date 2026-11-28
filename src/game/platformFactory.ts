import Matter from 'matter-js';
import {
  getPlatformTheme,
  type PlatformTheme,
  type PlatformThemeId,
  type WorldThemePreset
} from './platformThemes';
import type { StickerLibrary } from './stickers';

export type PlatformKind =
  | 'ground'
  | 'slope'
  | 'pillar'
  | 'ledge'
  | 'wall'
  | 'lava'
  | 'bouncy-pad';

/**
 * Reusable Platform / Obstacle Descriptor.
 * Shared across visual renderer, Matter.js physics, AND draw-collision blocker
 * so redesigning or repositioning a platform can never drift out of sync.
 */
export interface PlatformSpec {
  id: string;
  kind: PlatformKind;
  /** Center X in 720x1080 logical space */
  x: number;
  /** Center Y in 720x1080 logical space */
  y: number;
  width: number;
  height: number;
  /** Rotation angle in degrees (clockwise) */
  angleDeg?: number;
  theme?: PlatformThemeId;
  /** Whether drawing a shield line over this surface is forbidden (default true) */
  blocksDraw?: boolean;
  /** Optional physical overrides */
  friction?: number;
  restitution?: number;
}

/** Exact Oriented Bounding Box (OBB) for swept segment & point draw collision */
export interface OrientedBox {
  id: string;
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  angleRad: number;
  cos: number;
  sin: number;
}

export interface PlatformEntity {
  spec: PlatformSpec;
  theme: PlatformTheme;
  obb: OrientedBox;
  body: Matter.Body;
  isHazard: boolean;
  isBouncy: boolean;
  blocksDraw: boolean;
}

const DEFAULT_THEME_BY_KIND: Record<PlatformKind, PlatformThemeId> = {
  ground: 'grass-meadow',
  slope: 'stone-ruin',
  pillar: 'stone-ruin',
  ledge: 'wood-plank',
  wall: 'stone-ruin',
  lava: 'hazard-lava',
  'bouncy-pad': 'bouncy-slime'
};

/**
 * Reusable helper builders so stage definitions stay compact, readable, and easy to remix.
 */
export const PlatformPrefabs = {
  ground(
    id: string,
    x: number,
    y: number,
    width: number,
    height = 76,
    theme: PlatformThemeId = 'grass-meadow'
  ): PlatformSpec {
    return { id, kind: 'ground', x, y, width, height, theme, blocksDraw: true };
  },

  slope(
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    angleDeg: number,
    theme: PlatformThemeId = 'stone-ruin'
  ): PlatformSpec {
    return {
      id,
      kind: 'slope',
      x,
      y,
      width,
      height,
      angleDeg,
      theme,
      blocksDraw: true
    };
  },

  pillar(
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    theme: PlatformThemeId = 'stone-ruin'
  ): PlatformSpec {
    return { id, kind: 'pillar', x, y, width, height, theme, blocksDraw: true };
  },

  ledge(
    id: string,
    x: number,
    y: number,
    width: number,
    height = 30,
    theme: PlatformThemeId = 'wood-plank'
  ): PlatformSpec {
    return { id, kind: 'ledge', x, y, width, height, theme, blocksDraw: true };
  },

  lavaPit(id: string, x: number, y: number, width: number, height = 56): PlatformSpec {
    return {
      id,
      kind: 'lava',
      x,
      y,
      width,
      height,
      theme: 'hazard-lava',
      blocksDraw: true
    };
  },

  bouncyPad(
    id: string,
    x: number,
    y: number,
    width = 136,
    height = 34,
    angleDeg = 0
  ): PlatformSpec {
    return {
      id,
      kind: 'bouncy-pad',
      x,
      y,
      width,
      height,
      angleDeg,
      theme: 'bouncy-slime',
      blocksDraw: true,
      restitution: 1.18
    };
  }
};

export function createOrientedBox(spec: PlatformSpec): OrientedBox {
  const angleRad = ((spec.angleDeg ?? 0) * Math.PI) / 180;
  return {
    id: spec.id,
    cx: spec.x,
    cy: spec.y,
    halfW: spec.width * 0.5,
    halfH: spec.height * 0.5,
    angleRad,
    cos: Math.cos(angleRad),
    sin: Math.sin(angleRad)
  };
}

/**
 * Instantiate a PlatformEntity (Matter.js body + OBB collider + visual theme)
 * from a declarative PlatformSpec.
 */
export function buildPlatformEntity(
  spec: PlatformSpec,
  worldPreset: WorldThemePreset,
  collisionCategories: {
    terrain: number;
    hazard: number;
  }
): PlatformEntity {
  const baseThemeId = spec.theme ?? DEFAULT_THEME_BY_KIND[spec.kind];
  const theme = getPlatformTheme(baseThemeId, worldPreset);
  const obb = createOrientedBox(spec);
  const isHazard = spec.kind === 'lava';
  const isBouncy = spec.kind === 'bouncy-pad';

  const body = Matter.Bodies.rectangle(spec.x, spec.y, spec.width, spec.height, {
    isStatic: true,
    angle: obb.angleRad,
    friction: spec.friction ?? theme.friction,
    restitution: spec.restitution ?? theme.restitution,
    label: isHazard
      ? `lava:${spec.id}`
      : isBouncy
        ? `bouncy:${spec.id}`
        : `platform:${spec.id}`,
    collisionFilter: {
      category: isHazard
        ? collisionCategories.hazard
        : collisionCategories.terrain
    }
  });

  return {
    spec,
    theme,
    obb,
    body,
    isHazard,
    isBouncy,
    blocksDraw: spec.blocksDraw ?? true
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w * 0.45, h * 0.45);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders any PlatformEntity with die-cut sticker rim, cel-shaded material pattern,
 * and animated details (lava bubbles, slime cushion sticker, grass tufts, stone bricks).
 */
export function renderPlatformEntity(
  ctx: CanvasRenderingContext2D,
  entity: PlatformEntity,
  stickers: StickerLibrary,
  elapsedSec: number
): void {
  const { spec, theme, obb } = entity;
  const w = spec.width;
  const h = spec.height;
  const x = -w * 0.5;
  const y = -h * 0.5;

  ctx.save();
  ctx.translate(obb.cx, obb.cy);
  if (obb.angleRad !== 0) ctx.rotate(obb.angleRad);

  // Special bouncy slime sticker pad rendering
  if (entity.isBouncy) {
    const bounceWave = 1 + Math.sin(elapsedSec * 5.2) * 0.03;
    stickers.draw(ctx, 'slime_pad', 0, -2, w * 1.12, h * 1.75, {
      scaleX: bounceWave,
      scaleY: 2 - bounceWave
    });
    ctx.restore();
    return;
  }

  // 1. Soft sticker drop shadow + die-cut white vinyl sticker rim
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.16)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 5;
  drawRoundedRectPath(ctx, x, y, w, h, theme.cornerRadius);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = theme.stickerRimColor;
  ctx.lineWidth = theme.stickerRimWidth * 2;
  ctx.stroke();
  ctx.restore();

  // 2. Clipped cel-shaded interior + surface pattern
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, theme.cornerRadius);
  ctx.clip();

  const bodyGrad = ctx.createLinearGradient(0, y, 0, y + h);
  bodyGrad.addColorStop(0, theme.bodyTopColor);
  bodyGrad.addColorStop(1, theme.bodyBottomColor);
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(x, y, w, h);

  // Pattern details inside body
  if (theme.pattern === 'wood') {
    ctx.strokeStyle = theme.detailColor;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.35;
    for (let py = y + 12; py < y + h - 4; py += 14) {
      ctx.beginPath();
      ctx.moveTo(x + 6, py);
      ctx.bezierCurveTo(x + w * 0.33, py - 3, x + w * 0.66, py + 3, x + w - 6, py);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Wooden bolt studs
    ctx.fillStyle = theme.detailColor;
    const boltOffset = Math.min(18, w * 0.14);
    for (const bx of [x + boltOffset, x + w - boltOffset]) {
      ctx.beginPath();
      ctx.arc(bx, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (theme.pattern === 'stone' || theme.pattern === 'sakura') {
    ctx.strokeStyle = theme.detailColor;
    ctx.lineWidth = 2.2;
    ctx.globalAlpha = 0.3;
    const brickW = 46;
    const brickH = 24;
    for (let row = 0; row * brickH < h; row++) {
      const by = y + theme.capHeight + row * brickH;
      ctx.beginPath();
      ctx.moveTo(x, by);
      ctx.lineTo(x + w, by);
      ctx.stroke();
      const offset = row % 2 === 0 ? 0 : brickW * 0.5;
      for (let bx = x + offset; bx < x + w; bx += brickW) {
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by + brickH);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  } else if (theme.pattern === 'grass') {
    // Soil pebbles
    ctx.fillStyle = theme.detailColor;
    ctx.globalAlpha = 0.3;
    const step = 36;
    for (let px = x + 18; px < x + w - 12; px += step) {
      ctx.beginPath();
      ctx.ellipse(px, y + h * 0.58, 7, 4, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px + 15, y + h * 0.78, 4.5, 3, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (theme.pattern === 'lava') {
    // Glowing animated magma waves & rising bubbles
    ctx.fillStyle = theme.detailColor;
    const waveStep = 28;
    ctx.beginPath();
    ctx.moveTo(x, y + 14);
    for (let wx = x; wx <= x + w + waveStep; wx += waveStep) {
      const wy = y + 12 + Math.sin(elapsedSec * 4.2 + wx * 0.06) * 4;
      ctx.lineTo(wx, wy);
    }
    ctx.lineTo(x + w, y);
    ctx.lineTo(x, y);
    ctx.closePath();
    ctx.fill();

    // Lava bubbles
    ctx.fillStyle = '#FFE066';
    const bubbleCount = Math.max(2, Math.floor(w / 52));
    for (let i = 0; i < bubbleCount; i++) {
      const phase = (elapsedSec * 1.1 + i * 0.67) % 1;
      const bx = x + ((i + 0.5) / bubbleCount) * w;
      const by = y + h * 0.78 - phase * (h * 0.55);
      const br = Math.sin(phase * Math.PI) * 7.5;
      if (br > 1) {
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Top cap strip (grass overhang, sakura blossom trim, bevel cap, magma crust)
  if (theme.capHeight > 0 && h >= 22) {
    const capH = Math.min(theme.capHeight, h * 0.48);
    ctx.fillStyle = theme.capColor;
    if (theme.pattern === 'grass' || theme.pattern === 'sakura') {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w, y + capH);
      const scallopW = 24;
      for (let sx = x + w; sx >= x; sx -= scallopW) {
        ctx.quadraticCurveTo(
          sx - scallopW * 0.5,
          y + capH + 7,
          sx - scallopW,
          y + capH
        );
      }
      ctx.closePath();
      ctx.fill();

      // Subtle trim underside line
      ctx.strokeStyle = theme.outlineColor;
      ctx.lineWidth = 2.4;
      ctx.globalAlpha = 0.55;
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      ctx.fillRect(x, y, w, capH);
    }

    // Glossy anime top highlight bar
    ctx.fillStyle = theme.capHighlight;
    ctx.globalAlpha = 0.75;
    ctx.fillRect(x + 8, y + 3, Math.max(0, w - 16), Math.max(3, capH * 0.28));
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // 3. Crisp dark anime ink outline
  drawRoundedRectPath(ctx, x, y, w, h, theme.cornerRadius);
  ctx.strokeStyle = theme.outlineColor;
  ctx.lineWidth = theme.outlineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

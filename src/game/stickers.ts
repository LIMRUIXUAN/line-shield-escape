import heroCalmPng from '../assets/stickers/hero_calm.png';
import heroPanicPng from '../assets/stickers/hero_panic.png';
import heroHappyPng from '../assets/stickers/hero_happy.png';
import heroBonkedPng from '../assets/stickers/hero_bonked.png';
import beeAngryPng from '../assets/stickers/bee_angry.png';
import hivePng from '../assets/stickers/hive.png';
import boulderPng from '../assets/stickers/boulder.png';
import slimePadPng from '../assets/stickers/slime_pad.png';
import ghostHandPng from '../assets/stickers/ghost_hand.png';

export type BuiltinStickerId =
  | 'hero_calm'
  | 'hero_panic'
  | 'hero_happy'
  | 'hero_bonked'
  | 'bee_angry'
  | 'hive'
  | 'boulder'
  | 'slime_pad'
  | 'ghost_hand';

export type StickerId = BuiltinStickerId | (string & {});

export interface HeroStickerSkin {
  id: string;
  label: string;
  swatch: string;
  /** Target hue in degrees (0..360) applied selectively to Mochi's mint-teal hoodie */
  targetHueDeg: number | null;
  /** Saturation multiplier for the recolored hoodie */
  satScale: number;
  /** Lightness offset (-0.2..+0.2) for the recolored hoodie */
  lightOffset: number;
}

/**
 * Reusable anime hero skin presets — selectively recolor Mochi's mint-teal hoodie
 * on an offscreen bitmap while preserving eyes, skin tone, scarf, ink lines, and
 * pure-white die-cut sticker rim (no duplicated PNG assets needed!).
 */
export const HERO_STICKER_SKINS: readonly HeroStickerSkin[] = [
  {
    id: 'mochi-mint',
    label: 'Mochi Mint',
    swatch: '#18C4B0',
    targetHueDeg: null,
    satScale: 1,
    lightOffset: 0
  },
  {
    id: 'sakura-berry',
    label: 'Sakura Berry',
    swatch: '#F472B6',
    targetHueDeg: 334,
    satScale: 1.05,
    lightOffset: 0.04
  },
  {
    id: 'midnight-neko',
    label: 'Midnight Neko',
    swatch: '#6366F1',
    targetHueDeg: 236,
    satScale: 1.05,
    lightOffset: -0.02
  }
];

export interface DrawStickerOptions {
  angle?: number;
  scaleX?: number;
  scaleY?: number;
  alpha?: number;
  flipX?: boolean;
}

const DEFAULT_STICKER_URLS: Record<BuiltinStickerId, string> = {
  hero_calm: heroCalmPng,
  hero_panic: heroPanicPng,
  hero_happy: heroHappyPng,
  hero_bonked: heroBonkedPng,
  bee_angry: beeAngryPng,
  hive: hivePng,
  boulder: boulderPng,
  slime_pad: slimePadPng,
  ghost_hand: ghostHandPng
};

const HERO_STICKER_SET = new Set<string>([
  'hero_calm',
  'hero_panic',
  'hero_happy',
  'hero_bonked'
]);

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [
    Math.round(hue2rgb(h + 1 / 3) * 255),
    Math.round(hue2rgb(h) * 255),
    Math.round(hue2rgb(h - 1 / 3) * 255)
  ];
}

/**
 * Reusable Illustrated Anime PNG Sticker Library.
 * - Loads bundled local PNG stickers (zero SVG stickers, zero external URLs).
 * - Pre-bakes high-DPI offscreen canvases for 60fps Canvas rendering.
 * - Supports registering custom PNG/WebP anime stickers via `registerSticker(id, url)`.
 * - Supports reusable skin palette remapping on hero PNG stickers without extra files.
 */
export class StickerLibrary {
  private readonly assetUrls = new Map<string, string>();
  private readonly baseImages = new Map<string, HTMLImageElement>();
  private readonly bitmapCache = new Map<string, HTMLCanvasElement>();
  private readonly dataUrlCache = new Map<string, string>();
  private activeSkin: HeroStickerSkin = HERO_STICKER_SKINS[0];

  constructor() {
    for (const [id, url] of Object.entries(DEFAULT_STICKER_URLS)) {
      this.assetUrls.set(id, url);
    }
  }

  /** Register or replace any anime sticker using a bundled or runtime PNG/WebP URL */
  registerSticker(id: StickerId, imageUrl: string): void {
    this.assetUrls.set(id, imageUrl);
    this.baseImages.delete(id);
    for (const key of Array.from(this.bitmapCache.keys())) {
      if (key.startsWith(`${id}::`)) this.bitmapCache.delete(key);
    }
    for (const key of Array.from(this.dataUrlCache.keys())) {
      if (key.startsWith(`${id}::`)) this.dataUrlCache.delete(key);
    }
  }

  getSkin(): HeroStickerSkin {
    return this.activeSkin;
  }

  setSkin(skinId: string): void {
    const found = HERO_STICKER_SKINS.find((s) => s.id === skinId);
    if (found) {
      this.activeSkin = found;
    }
  }

  /** Returns a reusable image URL / baked PNG data URL for DOM cards & badges */
  getDataUrl(id: StickerId, skinId = this.activeSkin.id): string {
    const effectiveSkin = HERO_STICKER_SET.has(id) ? skinId : 'mochi-mint';
    const key = `${id}::${effectiveSkin}`;
    const cachedUrl = this.dataUrlCache.get(key);
    if (cachedUrl) return cachedUrl;

    const sprite = this.bitmapCache.get(key);
    if (sprite) {
      const url = sprite.toDataURL('image/png');
      this.dataUrlCache.set(key, url);
      return url;
    }

    return this.assetUrls.get(id) ?? '';
  }

  /** Preload all illustrated anime PNG stickers for crisp 60fps canvas rendering */
  async preloadAll(skinId = this.activeSkin.id): Promise<void> {
    const ids = Array.from(this.assetUrls.keys());
    await Promise.all(ids.map((id) => this.loadBitmap(id, skinId)));
  }

  async preloadSkin(skinId: string): Promise<void> {
    await Promise.all(
      Array.from(HERO_STICKER_SET).map((id) => this.loadBitmap(id, skinId))
    );
  }

  /** Draw a reusable illustrated anime PNG sticker centered at (x, y) */
  draw(
    ctx: CanvasRenderingContext2D,
    id: StickerId,
    x: number,
    y: number,
    width: number,
    height: number,
    opts: DrawStickerOptions = {}
  ): void {
    const effectiveSkin = HERO_STICKER_SET.has(id) ? this.activeSkin.id : 'mochi-mint';
    const key = `${id}::${effectiveSkin}`;
    const sprite = this.bitmapCache.get(key);

    if (!sprite) {
      void this.loadBitmap(id, this.activeSkin.id);
      return;
    }

    const { angle = 0, scaleX = 1, scaleY = 1, alpha = 1, flipX = false } = opts;

    ctx.save();
    ctx.translate(x, y);
    if (angle !== 0) ctx.rotate(angle);
    const sx = flipX ? -scaleX : scaleX;
    if (sx !== 1 || scaleY !== 1) ctx.scale(sx, scaleY);
    if (alpha !== 1) ctx.globalAlpha *= alpha;

    ctx.drawImage(sprite, -width * 0.5, -height * 0.5, width, height);
    ctx.restore();
  }

  private loadBaseImage(id: string): Promise<HTMLImageElement | null> {
    const existing = this.baseImages.get(id);
    if (existing) return Promise.resolve(existing);

    const url = this.assetUrls.get(id);
    if (!url) return Promise.resolve(null);

    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.baseImages.set(id, img);
        resolve(img);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  private async loadBitmap(id: string, skinId: string): Promise<void> {
    const effectiveSkin = HERO_STICKER_SET.has(id) ? skinId : 'mochi-mint';
    const key = `${id}::${effectiveSkin}`;
    if (this.bitmapCache.has(key)) return;

    const img = await this.loadBaseImage(id);
    if (!img) return;

    const w = img.naturalWidth || 256;
    const h = img.naturalHeight || 256;
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const offCtx = off.getContext('2d');
    if (!offCtx) return;

    offCtx.drawImage(img, 0, 0, w, h);

    // Apply selective mint-teal hoodie recolor when baking alternate hero skins
    const skin = HERO_STICKER_SKINS.find((s) => s.id === effectiveSkin);
    if (skin && skin.targetHueDeg !== null && HERO_STICKER_SET.has(id)) {
      const imgData = offCtx.getImageData(0, 0, w, h);
      const data = imgData.data;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 20) continue;
        const [hue, sat, light] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
        // Only shift mint/cyan/teal hoodie pixels (130..208 deg) so eyes, skin, coral scarf & white rim stay untouched
        if (hue >= 130 && hue <= 208 && sat > 0.16 && light > 0.15 && light < 0.92) {
          // Smooth feather near range edges to prevent banding
          const distFromCenter = Math.abs(hue - 168);
          const blend = distFromCenter <= 24 ? 1 : Math.max(0, 1 - (distFromCenter - 24) / 16);
          const shiftedHue = skin.targetHueDeg + (hue - 168) * 0.45;
          const newSat = Math.min(1, sat * skin.satScale);
          const newLight = Math.max(0.08, Math.min(0.95, light + skin.lightOffset));
          const [nr, ng, nb] = hslToRgb(shiftedHue, newSat, newLight);
          data[i] = Math.round(data[i] * (1 - blend) + nr * blend);
          data[i + 1] = Math.round(data[i + 1] * (1 - blend) + ng * blend);
          data[i + 2] = Math.round(data[i + 2] * (1 - blend) + nb * blend);
        }
      }
      offCtx.putImageData(imgData, 0, 0);
    }

    this.bitmapCache.set(key, off);
    if (effectiveSkin === 'mochi-mint') {
      this.dataUrlCache.set(key, this.assetUrls.get(id) ?? off.toDataURL('image/png'));
    } else {
      this.dataUrlCache.set(key, off.toDataURL('image/png'));
    }
  }
}

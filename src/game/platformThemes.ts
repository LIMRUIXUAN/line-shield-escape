export type PlatformThemeId =
  | 'grass-meadow'
  | 'wood-plank'
  | 'stone-ruin'
  | 'sakura-stone'
  | 'volcanic-rock'
  | 'hazard-lava'
  | 'bouncy-slime';

export type PlatformSurfacePattern =
  | 'grass'
  | 'wood'
  | 'stone'
  | 'sakura'
  | 'lava'
  | 'slime';

/**
 * Declarative Platform Theme Token Set.
 * Redesigning any platform's visuals or physical feel only requires editing
 * or registering a PlatformTheme — no physics or stage logic changes needed.
 */
export interface PlatformTheme {
  id: PlatformThemeId | (string & {});
  name: string;
  bodyTopColor: string;
  bodyBottomColor: string;
  capColor: string;
  capHighlight: string;
  capHeight: number;
  outlineColor: string;
  outlineWidth: number;
  stickerRimColor: string;
  stickerRimWidth: number;
  detailColor: string;
  cornerRadius: number;
  pattern: PlatformSurfacePattern;
  /** Matter.js physical defaults */
  friction: number;
  restitution: number;
}

export interface WorldThemePreset {
  id: string;
  name: string;
  swatch: string;
  skyTop: string;
  skyBottom: string;
  gridColor: string;
  hillBack: string;
  hillFront: string;
  cloudColor: string;
  inkStrokeColor: string;
  inkHighlightColor: string;
  /** Optional platform remap to restyle all terrain across every stage at once */
  platformOverride?: Partial<Record<PlatformThemeId, PlatformThemeId>>;
}

const PLATFORM_THEME_MAP = new Map<string, PlatformTheme>([
  [
    'grass-meadow',
    {
      id: 'grass-meadow',
      name: 'Meadow Turf',
      bodyTopColor: '#C58A54',
      bodyBottomColor: '#996033',
      capColor: '#43C767',
      capHighlight: '#8BF09C',
      capHeight: 16,
      outlineColor: '#1E233A',
      outlineWidth: 4,
      stickerRimColor: '#FFFFFF',
      stickerRimWidth: 7,
      detailColor: '#7B4A23',
      cornerRadius: 14,
      pattern: 'grass',
      friction: 0.72,
      restitution: 0.1
    }
  ],
  [
    'wood-plank',
    {
      id: 'wood-plank',
      name: 'Craft Wood',
      bodyTopColor: '#E0A45C',
      bodyBottomColor: '#BA7C38',
      capColor: '#F4C47A',
      capHighlight: '#FFE4B3',
      capHeight: 10,
      outlineColor: '#1E233A',
      outlineWidth: 4,
      stickerRimColor: '#FFFFFF',
      stickerRimWidth: 6,
      detailColor: '#8A5622',
      cornerRadius: 10,
      pattern: 'wood',
      friction: 0.62,
      restitution: 0.15
    }
  ],
  [
    'stone-ruin',
    {
      id: 'stone-ruin',
      name: 'Temple Stone',
      bodyTopColor: '#98A4BC',
      bodyBottomColor: '#6D7A94',
      capColor: '#C6D1E5',
      capHighlight: '#E7EEF9',
      capHeight: 12,
      outlineColor: '#1E233A',
      outlineWidth: 4,
      stickerRimColor: '#FFFFFF',
      stickerRimWidth: 6,
      detailColor: '#4F5A73',
      cornerRadius: 12,
      pattern: 'stone',
      friction: 0.55,
      restitution: 0.15
    }
  ],
  [
    'sakura-stone',
    {
      id: 'sakura-stone',
      name: 'Sakura Shrine',
      bodyTopColor: '#9E8AA8',
      bodyBottomColor: '#715D7D',
      capColor: '#FF9EC7',
      capHighlight: '#FFD4E7',
      capHeight: 15,
      outlineColor: '#1E233A',
      outlineWidth: 4,
      stickerRimColor: '#FFFFFF',
      stickerRimWidth: 7,
      detailColor: '#564362',
      cornerRadius: 14,
      pattern: 'sakura',
      friction: 0.65,
      restitution: 0.12
    }
  ],
  [
    'volcanic-rock',
    {
      id: 'volcanic-rock',
      name: 'Basalt Cliff',
      bodyTopColor: '#5B596E',
      bodyBottomColor: '#3A384A',
      capColor: '#8B7B94',
      capHighlight: '#B6A7BF',
      capHeight: 11,
      outlineColor: '#191926',
      outlineWidth: 4,
      stickerRimColor: '#FFFFFF',
      stickerRimWidth: 6,
      detailColor: '#282636',
      cornerRadius: 11,
      pattern: 'stone',
      friction: 0.68,
      restitution: 0.12
    }
  ],
  [
    'hazard-lava',
    {
      id: 'hazard-lava',
      name: 'Magma Pool',
      bodyTopColor: '#FF5E1A',
      bodyBottomColor: '#C92A1D',
      capColor: '#FFD43B',
      capHighlight: '#FFF3BF',
      capHeight: 10,
      outlineColor: '#3D1010',
      outlineWidth: 4,
      stickerRimColor: '#FFF5F0',
      stickerRimWidth: 5,
      detailColor: '#FF922B',
      cornerRadius: 10,
      pattern: 'lava',
      friction: 0.2,
      restitution: 0.1
    }
  ],
  [
    'bouncy-slime',
    {
      id: 'bouncy-slime',
      name: 'Bouncy Slime',
      bodyTopColor: '#4EE69E',
      bodyBottomColor: '#16A870',
      capColor: '#9BF9CA',
      capHighlight: '#E3FFF1',
      capHeight: 10,
      outlineColor: '#1E233A',
      outlineWidth: 4,
      stickerRimColor: '#FFFFFF',
      stickerRimWidth: 6,
      detailColor: '#0E7D52',
      cornerRadius: 16,
      pattern: 'slime',
      friction: 0.25,
      restitution: 1.15
    }
  ]
]);

export const WORLD_THEME_PRESETS: readonly WorldThemePreset[] = [
  {
    id: 'meadow-day',
    name: 'Meadow Day',
    swatch: '#43C767',
    skyTop: '#CBEFFF',
    skyBottom: '#F5FBFF',
    gridColor: 'rgba(56, 134, 178, 0.08)',
    hillBack: '#BCE8C8',
    hillFront: '#96DCA8',
    cloudColor: '#FFFFFF',
    inkStrokeColor: '#0D9488',
    inkHighlightColor: '#5EEAD4'
  },
  {
    id: 'sakura-dusk',
    name: 'Sakura Shrine',
    swatch: '#FF8AC6',
    skyTop: '#FFD9EB',
    skyBottom: '#FFF6FA',
    gridColor: 'rgba(180, 82, 136, 0.08)',
    hillBack: '#F5C4DD',
    hillFront: '#E7A3C9',
    cloudColor: '#FFF9FC',
    inkStrokeColor: '#2563EB',
    inkHighlightColor: '#93C5FD',
    platformOverride: {
      'grass-meadow': 'sakura-stone',
      'stone-ruin': 'sakura-stone'
    }
  },
  {
    id: 'sketchbook-cream',
    name: 'Anime Notebook',
    swatch: '#E0A45C',
    skyTop: '#FFF9EC',
    skyBottom: '#F6EBD4',
    gridColor: 'rgba(130, 110, 82, 0.13)',
    hillBack: '#EEDDBB',
    hillFront: '#E3CCA1',
    cloudColor: '#FFFDF7',
    inkStrokeColor: '#0F766E',
    inkHighlightColor: '#2DD4BF',
    platformOverride: {
      'grass-meadow': 'wood-plank',
      'sakura-stone': 'wood-plank'
    }
  }
];

export function registerPlatformTheme(theme: PlatformTheme): void {
  PLATFORM_THEME_MAP.set(theme.id, theme);
}

export function getPlatformTheme(
  id: PlatformThemeId | string,
  worldPreset?: WorldThemePreset
): PlatformTheme {
  const mappedId =
    worldPreset?.platformOverride?.[id as PlatformThemeId] ?? id;
  return (
    PLATFORM_THEME_MAP.get(mappedId) ??
    PLATFORM_THEME_MAP.get('grass-meadow')!
  );
}

export function getWorldThemePreset(presetId: string): WorldThemePreset {
  return (
    WORLD_THEME_PRESETS.find((p) => p.id === presetId) ?? WORLD_THEME_PRESETS[0]
  );
}

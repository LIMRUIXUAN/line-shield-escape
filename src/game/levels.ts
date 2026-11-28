import type { Point } from './drawCollision';
import { PlatformPrefabs, type PlatformSpec } from './platformFactory';

export interface HiveSpawn {
  id: string;
  x: number;
  y: number;
  beeCount: number;
  spawnInterval: number;
  beeSpeed: number;
}

export interface BoulderSpawn {
  id: string;
  x: number;
  y: number;
  radius: number;
  initialVx?: number;
}

/**
 * Data-driven Stage Blueprint (logical 720x1080 space).
 * Add Stages 16..100 by appending new StageDefinition entries using PlatformPrefabs.
 */
export interface StageDefinition {
  id: number;
  name: string;
  subtitle: string;
  worldTheme: 'meadow-day' | 'sakura-dusk' | 'sketchbook-cream';
  inkBudget: number;
  surviveSeconds: number;
  /** Bee swarm prying & ramming force multiplier (ramps difficulty across stages) */
  beeForceScale: number;
  heroSpawn: Point;
  platforms: PlatformSpec[];
  hives: HiveSpawn[];
  boulders: BoulderSpawn[];
  /** Verified clear guide curve used for the Stage 1 tutorial & Rewarded Hint */
  hintPath: Point[];
  showTutorialHand?: boolean;
}

export const LOGICAL_WIDTH = 720;
export const LOGICAL_HEIGHT = 1080;
export const DEFAULT_SURVIVE_SECONDS = 8;

/**
 * 15 Handcrafted Stages across 3 Acts using constraint-funnel puzzle design:
 * Act I  (1–5)  : Meadow Valley — curbs, pillar lean-to, meteor ramp, magma pit, bouncy canyon
 * Act II (6–10) : Craftworks & Funnels — low ceiling, twin meteors, cliff overhang, slime pinball, twin towers
 * Act III(11–15): Sakura & Magma Citadel — magma ceiling, double gauntlet, slime volcano, triple siege, grand finale
 */
export const STAGES: readonly StageDefinition[] = [
  // =========================================================================
  // ACT I — MEADOW VALLEY (Stages 1–5)
  // =========================================================================
  {
    id: 1,
    name: 'Meadow Nook',
    subtitle: 'Wedge a snug dome, triangle tent, or box between the wooden curbs!',
    worldTheme: 'meadow-day',
    inkBudget: 460,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 0.9,
    heroSpawn: { x: 360, y: 786 },
    platforms: [
      PlatformPrefabs.ground('s1-ground', 360, 858, 360, 68, 'grass-meadow'),
      PlatformPrefabs.pillar('s1-curb-l', 206, 790, 44, 72, 'wood-plank'),
      PlatformPrefabs.pillar('s1-curb-r', 514, 790, 44, 72, 'wood-plank')
    ],
    hives: [
      {
        id: 's1-hive',
        x: 360,
        y: 295,
        beeCount: 15,
        spawnInterval: 0.14,
        beeSpeed: 6.5
      }
    ],
    boulders: [],
    hintPath: [
      { x: 244, y: 808 },
      { x: 256, y: 734 },
      { x: 312, y: 702 },
      { x: 360, y: 696 },
      { x: 408, y: 702 },
      { x: 464, y: 734 },
      { x: 476, y: 808 }
    ],
    showTutorialHand: true
  },
  {
    id: 2,
    name: 'Pillar Lean-To',
    subtitle: 'Use the stone pillar and right step to brace your shelter against twin hives!',
    worldTheme: 'meadow-day',
    inkBudget: 480,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 0.95,
    heroSpawn: { x: 372, y: 804 },
    platforms: [
      PlatformPrefabs.ground('s2-ground', 360, 876, 440, 68, 'grass-meadow'),
      PlatformPrefabs.pillar('s2-pillar', 248, 766, 52, 152, 'stone-ruin'),
      PlatformPrefabs.pillar('s2-step-r', 494, 804, 48, 76, 'stone-ruin')
    ],
    hives: [
      {
        id: 's2-hive-l',
        x: 168,
        y: 315,
        beeCount: 10,
        spawnInterval: 0.16,
        beeSpeed: 6.7
      },
      {
        id: 's2-hive-r',
        x: 552,
        y: 330,
        beeCount: 10,
        spawnInterval: 0.16,
        beeSpeed: 6.7
      }
    ],
    boulders: [],
    hintPath: [
      { x: 286, y: 828 },
      { x: 292, y: 738 },
      { x: 340, y: 704 },
      { x: 404, y: 706 },
      { x: 452, y: 742 },
      { x: 458, y: 828 }
    ]
  },
  {
    id: 3,
    name: 'Meteor Deflector',
    subtitle: 'Brace a deflector against the temple wall to shed the boulder & 16 bees!',
    worldTheme: 'sketchbook-cream',
    inkBudget: 500,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 0.98,
    heroSpawn: { x: 472, y: 798 },
    platforms: [
      PlatformPrefabs.slope('s3-ramp', 168, 515, 300, 32, 24, 'stone-ruin'),
      PlatformPrefabs.ground('s3-floor', 456, 870, 360, 68, 'grass-meadow'),
      PlatformPrefabs.pillar('s3-curb-l', 330, 804, 40, 64, 'stone-ruin'),
      PlatformPrefabs.pillar('s3-wall-r', 598, 766, 48, 140, 'stone-ruin')
    ],
    hives: [
      {
        id: 's3-hive',
        x: 545,
        y: 295,
        beeCount: 16,
        spawnInterval: 0.14,
        beeSpeed: 6.8
      }
    ],
    boulders: [
      {
        id: 's3-boulder',
        x: 92,
        y: 398,
        radius: 36,
        initialVx: 2.3
      }
    ],
    hintPath: [
      { x: 366, y: 820 },
      { x: 374, y: 734 },
      { x: 432, y: 700 },
      { x: 508, y: 702 },
      { x: 558, y: 742 },
      { x: 560, y: 820 }
    ]
  },
  {
    id: 4,
    name: 'Magma Sanctuary',
    subtitle: 'Anchor a compact bunker between the basalt curbs high above the lava!',
    worldTheme: 'sakura-dusk',
    inkBudget: 500,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 1.0,
    heroSpawn: { x: 360, y: 734 },
    platforms: [
      PlatformPrefabs.ground('s4-island', 360, 806, 286, 68, 'volcanic-rock'),
      PlatformPrefabs.pillar('s4-curb-l', 238, 740, 40, 66, 'volcanic-rock'),
      PlatformPrefabs.pillar('s4-curb-r', 482, 740, 40, 66, 'volcanic-rock'),
      PlatformPrefabs.lavaPit('s4-lava', 360, 960, 620, 64),
      PlatformPrefabs.ledge('s4-ledge-l', 112, 636, 92, 26, 'wood-plank'),
      PlatformPrefabs.ledge('s4-ledge-r', 608, 636, 92, 26, 'wood-plank')
    ],
    hives: [
      {
        id: 's4-hive-l',
        x: 180,
        y: 305,
        beeCount: 11,
        spawnInterval: 0.15,
        beeSpeed: 7.0
      },
      {
        id: 's4-hive-r',
        x: 540,
        y: 305,
        beeCount: 11,
        spawnInterval: 0.15,
        beeSpeed: 7.0
      }
    ],
    boulders: [],
    hintPath: [
      { x: 274, y: 756 },
      { x: 274, y: 690 },
      { x: 316, y: 660 },
      { x: 360, y: 652 },
      { x: 404, y: 660 },
      { x: 446, y: 690 },
      { x: 446, y: 756 }
    ]
  },
  {
    id: 5,
    name: 'Bouncy Canyon',
    subtitle: 'Hook a sakura roof over the left pillar against the bouncing boulder & swarm!',
    worldTheme: 'sakura-dusk',
    inkBudget: 520,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 1.02,
    heroSpawn: { x: 292, y: 774 },
    platforms: [
      PlatformPrefabs.ground('s5-home', 292, 846, 286, 68, 'sakura-stone'),
      PlatformPrefabs.pillar('s5-pillar-l', 176, 756, 44, 114, 'sakura-stone'),
      PlatformPrefabs.pillar('s5-curb-r', 410, 780, 42, 66, 'sakura-stone'),
      PlatformPrefabs.lavaPit('s5-lava', 572, 956, 236, 62),
      PlatformPrefabs.bouncyPad('s5-slime', 120, 540, 134, 34, 24),
      PlatformPrefabs.ledge('s5-overhang', 518, 558, 136, 30, 'stone-ruin')
    ],
    hives: [
      {
        id: 's5-hive',
        x: 548,
        y: 300,
        beeCount: 20,
        spawnInterval: 0.13,
        beeSpeed: 7.2
      }
    ],
    boulders: [
      {
        id: 's5-boulder',
        x: 112,
        y: 286,
        radius: 36,
        initialVx: 0.9
      }
    ],
    hintPath: [
      { x: 212, y: 796 },
      { x: 214, y: 726 },
      { x: 248, y: 690 },
      { x: 292, y: 682 },
      { x: 336, y: 690 },
      { x: 370, y: 726 },
      { x: 372, y: 796 }
    ]
  },

  // =========================================================================
  // ACT II — CRAFTWORKS & FUNNELS (Stages 6–10)
  // =========================================================================
  {
    id: 6,
    name: 'Low Ceiling',
    subtitle: 'The low wooden beam blocks tall domes — thread a sleek flat bunker underneath!',
    worldTheme: 'sketchbook-cream',
    inkBudget: 460,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 0.96,
    heroSpawn: { x: 360, y: 792 },
    platforms: [
      PlatformPrefabs.ground('s6-ground', 360, 864, 380, 68, 'grass-meadow'),
      PlatformPrefabs.pillar('s6-curb-l', 216, 796, 42, 68, 'wood-plank'),
      PlatformPrefabs.pillar('s6-curb-r', 504, 796, 42, 68, 'wood-plank'),
      PlatformPrefabs.ledge('s6-ceiling', 360, 680, 224, 28, 'wood-plank')
    ],
    hives: [
      {
        id: 's6-hive-l',
        x: 152,
        y: 340,
        beeCount: 9,
        spawnInterval: 0.15,
        beeSpeed: 6.8
      },
      {
        id: 's6-hive-r',
        x: 568,
        y: 340,
        beeCount: 9,
        spawnInterval: 0.15,
        beeSpeed: 6.8
      }
    ],
    boulders: [],
    hintPath: [
      { x: 254, y: 814 },
      { x: 254, y: 718 },
      { x: 360, y: 714 },
      { x: 466, y: 718 },
      { x: 466, y: 814 }
    ]
  },
  {
    id: 7,
    name: 'Twin Meteors',
    subtitle: 'Two boulders roll from both sides! Build a peaked wedge to deflect both!',
    worldTheme: 'meadow-day',
    inkBudget: 500,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 0.88,
    heroSpawn: { x: 360, y: 798 },
    platforms: [
      PlatformPrefabs.slope('s7-ramp-l', 114, 492, 224, 30, 28, 'stone-ruin'),
      PlatformPrefabs.slope('s7-ramp-r', 606, 492, 224, 30, -28, 'stone-ruin'),
      PlatformPrefabs.ground('s7-ground', 360, 870, 360, 68, 'grass-meadow'),
      PlatformPrefabs.pillar('s7-curb-l', 208, 788, 40, 96, 'stone-ruin'),
      PlatformPrefabs.pillar('s7-curb-r', 512, 788, 40, 96, 'stone-ruin')
    ],
    hives: [
      {
        id: 's7-hive',
        x: 360,
        y: 285,
        beeCount: 16,
        spawnInterval: 0.14,
        beeSpeed: 6.8
      }
    ],
    boulders: [
      {
        id: 's7-boulder-l',
        x: 72,
        y: 386,
        radius: 32,
        initialVx: 1.5
      },
      {
        id: 's7-boulder-r',
        x: 648,
        y: 386,
        radius: 32,
        initialVx: -1.5
      }
    ],
    hintPath: [
      { x: 244, y: 820 },
      { x: 246, y: 734 },
      { x: 296, y: 690 },
      { x: 360, y: 668 },
      { x: 424, y: 690 },
      { x: 474, y: 734 },
      { x: 476, y: 820 }
    ]
  },
  {
    id: 8,
    name: 'Cliffside Overhang',
    subtitle: 'Protect Mochi on the high ledge without slipping left into the magma pit!',
    worldTheme: 'sakura-dusk',
    inkBudget: 480,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 0.98,
    heroSpawn: { x: 468, y: 750 },
    platforms: [
      PlatformPrefabs.ground('s8-ledge', 474, 822, 316, 68, 'sakura-stone'),
      PlatformPrefabs.pillar('s8-wall-l', 336, 738, 42, 102, 'stone-ruin'),
      PlatformPrefabs.pillar('s8-curb-r', 610, 756, 40, 66, 'sakura-stone'),
      PlatformPrefabs.lavaPit('s8-lava', 148, 954, 264, 62),
      PlatformPrefabs.ledge('s8-overhang', 240, 560, 144, 28, 'wood-plank')
    ],
    hives: [
      {
        id: 's8-hive-l',
        x: 158,
        y: 315,
        beeCount: 10,
        spawnInterval: 0.15,
        beeSpeed: 7.0
      },
      {
        id: 's8-hive-r',
        x: 540,
        y: 295,
        beeCount: 10,
        spawnInterval: 0.15,
        beeSpeed: 7.0
      }
    ],
    boulders: [],
    hintPath: [
      { x: 372, y: 772 },
      { x: 374, y: 696 },
      { x: 420, y: 660 },
      { x: 474, y: 652 },
      { x: 528, y: 660 },
      { x: 572, y: 696 },
      { x: 574, y: 772 }
    ]
  },
  {
    id: 9,
    name: 'Slime Pinball',
    subtitle: 'Twin bouncy slimes ping-pong the boulder! Anchor your dome inside the curbs!',
    worldTheme: 'meadow-day',
    inkBudget: 500,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 0.92,
    heroSpawn: { x: 360, y: 794 },
    platforms: [
      PlatformPrefabs.ground('s9-ground', 360, 866, 360, 68, 'grass-meadow'),
      PlatformPrefabs.pillar('s9-curb-l', 208, 794, 40, 78, 'wood-plank'),
      PlatformPrefabs.pillar('s9-curb-r', 512, 794, 40, 78, 'wood-plank'),
      PlatformPrefabs.bouncyPad('s9-slime-l', 124, 540, 134, 34, 24),
      PlatformPrefabs.bouncyPad('s9-slime-r', 596, 540, 134, 34, -24)
    ],
    hives: [
      {
        id: 's9-hive',
        x: 540,
        y: 295,
        beeCount: 18,
        spawnInterval: 0.14,
        beeSpeed: 6.9
      }
    ],
    boulders: [
      {
        id: 's9-boulder',
        x: 118,
        y: 286,
        radius: 35,
        initialVx: 0.9
      }
    ],
    hintPath: [
      { x: 244, y: 816 },
      { x: 246, y: 734 },
      { x: 298, y: 696 },
      { x: 360, y: 686 },
      { x: 422, y: 696 },
      { x: 474, y: 734 },
      { x: 476, y: 816 }
    ]
  },
  {
    id: 10,
    name: 'Twin Towers Gate',
    subtitle: 'Ultra-tight ink! Both stone towers guard the sides — seal the top cleanly!',
    worldTheme: 'sketchbook-cream',
    inkBudget: 480,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 1.0,
    heroSpawn: { x: 360, y: 804 },
    platforms: [
      PlatformPrefabs.ground('s10-ground', 360, 876, 420, 68, 'stone-ruin'),
      PlatformPrefabs.pillar('s10-tower-l', 216, 774, 48, 138, 'stone-ruin'),
      PlatformPrefabs.pillar('s10-tower-r', 504, 774, 48, 138, 'stone-ruin')
    ],
    hives: [
      {
        id: 's10-hive-l',
        x: 162,
        y: 310,
        beeCount: 11,
        spawnInterval: 0.15,
        beeSpeed: 7.0
      },
      {
        id: 's10-hive-r',
        x: 558,
        y: 310,
        beeCount: 11,
        spawnInterval: 0.15,
        beeSpeed: 7.0
      }
    ],
    boulders: [],
    hintPath: [
      { x: 256, y: 826 },
      { x: 258, y: 744 },
      { x: 306, y: 712 },
      { x: 360, y: 706 },
      { x: 414, y: 712 },
      { x: 462, y: 744 },
      { x: 464, y: 826 }
    ]
  },

  // =========================================================================
  // ACT III — SAKURA & MAGMA CITADEL (Stages 11–15)
  // =========================================================================
  {
    id: 11,
    name: 'Magma Ceiling',
    subtitle: 'Thread a compact bunker below the basalt ceiling block above bubbling lava!',
    worldTheme: 'sakura-dusk',
    inkBudget: 480,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 1.0,
    heroSpawn: { x: 360, y: 742 },
    platforms: [
      PlatformPrefabs.ground('s11-island', 360, 814, 290, 68, 'volcanic-rock'),
      PlatformPrefabs.pillar('s11-curb-l', 236, 748, 40, 66, 'volcanic-rock'),
      PlatformPrefabs.pillar('s11-curb-r', 484, 748, 40, 66, 'volcanic-rock'),
      PlatformPrefabs.ledge('s11-ceiling', 360, 624, 176, 28, 'volcanic-rock'),
      PlatformPrefabs.lavaPit('s11-lava', 360, 960, 640, 64)
    ],
    hives: [
      {
        id: 's11-hive-l',
        x: 158,
        y: 315,
        beeCount: 11,
        spawnInterval: 0.14,
        beeSpeed: 7.1
      },
      {
        id: 's11-hive-r',
        x: 562,
        y: 315,
        beeCount: 11,
        spawnInterval: 0.14,
        beeSpeed: 7.1
      }
    ],
    boulders: [],
    hintPath: [
      { x: 272, y: 764 },
      { x: 272, y: 666 },
      { x: 360, y: 660 },
      { x: 448, y: 666 },
      { x: 448, y: 764 }
    ]
  },
  {
    id: 12,
    name: 'Rolling Gauntlet',
    subtitle: 'Two staggered boulders barrel down the steep slope — brace tight to the wall!',
    worldTheme: 'sketchbook-cream',
    inkBudget: 500,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 1.0,
    heroSpawn: { x: 486, y: 798 },
    platforms: [
      PlatformPrefabs.slope('s12-ramp', 166, 496, 316, 30, 27, 'stone-ruin'),
      PlatformPrefabs.ground('s12-floor', 474, 870, 344, 68, 'grass-meadow'),
      PlatformPrefabs.pillar('s12-curb-l', 346, 804, 40, 66, 'stone-ruin'),
      PlatformPrefabs.pillar('s12-wall-r', 612, 766, 46, 140, 'stone-ruin')
    ],
    hives: [
      {
        id: 's12-hive',
        x: 520,
        y: 290,
        beeCount: 18,
        spawnInterval: 0.14,
        beeSpeed: 7.0
      }
    ],
    boulders: [
      {
        id: 's12-boulder-1',
        x: 118,
        y: 386,
        radius: 34,
        initialVx: 2.3
      },
      {
        id: 's12-boulder-2',
        x: 68,
        y: 266,
        radius: 32,
        initialVx: 1.5
      }
    ],
    hintPath: [
      { x: 382, y: 820 },
      { x: 394, y: 734 },
      { x: 484, y: 696 },
      { x: 568, y: 736 },
      { x: 574, y: 820 }
    ]
  },
  {
    id: 13,
    name: 'Slime Volcano',
    subtitle: 'Bouncy slime launches a boulder from the right while twin hives siege your volcanic nook!',
    worldTheme: 'sakura-dusk',
    inkBudget: 520,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 0.94,
    heroSpawn: { x: 274, y: 774 },
    platforms: [
      PlatformPrefabs.ground('s13-home', 274, 846, 346, 68, 'volcanic-rock'),
      PlatformPrefabs.pillar('s13-curb-l', 122, 770, 42, 84, 'volcanic-rock'),
      PlatformPrefabs.pillar('s13-pillar-r', 424, 744, 44, 138, 'volcanic-rock'),
      PlatformPrefabs.bouncyPad('s13-slime', 594, 548, 134, 34, -22),
      PlatformPrefabs.lavaPit('s13-lava', 576, 956, 228, 62)
    ],
    hives: [
      {
        id: 's13-hive-l',
        x: 152,
        y: 310,
        beeCount: 9,
        spawnInterval: 0.14,
        beeSpeed: 7.0
      },
      {
        id: 's13-hive-r',
        x: 438,
        y: 290,
        beeCount: 9,
        spawnInterval: 0.14,
        beeSpeed: 7.0
      }
    ],
    boulders: [
      {
        id: 's13-boulder',
        x: 598,
        y: 270,
        radius: 34,
        initialVx: -0.6
      }
    ],
    hintPath: [
      { x: 156, y: 796 },
      { x: 158, y: 718 },
      { x: 214, y: 682 },
      { x: 274, y: 672 },
      { x: 334, y: 682 },
      { x: 388, y: 718 },
      { x: 390, y: 796 }
    ]
  },
  {
    id: 14,
    name: 'Triple Hive Siege',
    subtitle: '24 angry bees swarm from 3 hives at once — seal every seam tightly!',
    worldTheme: 'meadow-day',
    inkBudget: 500,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 1.02,
    heroSpawn: { x: 360, y: 786 },
    platforms: [
      PlatformPrefabs.ground('s14-ground', 360, 858, 360, 68, 'grass-meadow'),
      PlatformPrefabs.pillar('s14-curb-l', 208, 792, 42, 68, 'stone-ruin'),
      PlatformPrefabs.pillar('s14-curb-r', 512, 792, 42, 68, 'stone-ruin'),
      PlatformPrefabs.ledge('s14-ledge-l', 110, 620, 96, 26, 'wood-plank'),
      PlatformPrefabs.ledge('s14-ledge-r', 610, 620, 96, 26, 'wood-plank')
    ],
    hives: [
      {
        id: 's14-hive-l',
        x: 136,
        y: 320,
        beeCount: 8,
        spawnInterval: 0.15,
        beeSpeed: 7.1
      },
      {
        id: 's14-hive-c',
        x: 360,
        y: 270,
        beeCount: 8,
        spawnInterval: 0.15,
        beeSpeed: 7.1
      },
      {
        id: 's14-hive-r',
        x: 584,
        y: 320,
        beeCount: 8,
        spawnInterval: 0.15,
        beeSpeed: 7.1
      }
    ],
    boulders: [],
    hintPath: [
      { x: 244, y: 808 },
      { x: 248, y: 734 },
      { x: 300, y: 698 },
      { x: 360, y: 690 },
      { x: 420, y: 698 },
      { x: 472, y: 734 },
      { x: 476, y: 808 }
    ]
  },
  {
    id: 15,
    name: 'Sakura Citadel Finale',
    subtitle: 'Final Stage! Survive 24 fast bees, bouncing boulder, overhang & magma sea!',
    worldTheme: 'sakura-dusk',
    inkBudget: 520,
    surviveSeconds: DEFAULT_SURVIVE_SECONDS,
    beeForceScale: 1.04,
    heroSpawn: { x: 360, y: 758 },
    platforms: [
      PlatformPrefabs.ground('s15-shrine', 360, 830, 304, 68, 'sakura-stone'),
      PlatformPrefabs.pillar('s15-pillar-l', 232, 740, 44, 114, 'sakura-stone'),
      PlatformPrefabs.pillar('s15-curb-r', 488, 764, 42, 66, 'sakura-stone'),
      PlatformPrefabs.ledge('s15-beam', 360, 628, 170, 26, 'wood-plank'),
      PlatformPrefabs.bouncyPad('s15-slime', 112, 540, 130, 34, 24),
      PlatformPrefabs.lavaPit('s15-lava', 360, 968, 640, 62)
    ],
    hives: [
      {
        id: 's15-hive-l',
        x: 196,
        y: 286,
        beeCount: 12,
        spawnInterval: 0.14,
        beeSpeed: 7.2
      },
      {
        id: 's15-hive-r',
        x: 544,
        y: 298,
        beeCount: 12,
        spawnInterval: 0.14,
        beeSpeed: 7.2
      }
    ],
    boulders: [
      {
        id: 's15-boulder',
        x: 108,
        y: 280,
        radius: 34,
        initialVx: 0.9
      }
    ],
    hintPath: [
      { x: 270, y: 780 },
      { x: 272, y: 676 },
      { x: 360, y: 664 },
      { x: 448, y: 676 },
      { x: 452, y: 780 }
    ]
  }
];

export function getStageById(stageId: number): StageDefinition {
  return STAGES.find((s) => s.id === stageId) ?? STAGES[0];
}

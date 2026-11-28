import './styles.css';
import { SoundEngine } from './game/audio';
import { DrawShieldWorld } from './game/drawPhysics';
import { getStageById, STAGES } from './game/levels';
import { getWorldThemePreset } from './game/platformThemes';
import { GameRenderer } from './game/renderer';
import { StickerLibrary } from './game/stickers';
import { GameUI, type AdOverlayState } from './game/ui';
import {
  createDefaultSaveData,
  YTPlayablesBridge,
  type SaveDataPayload
} from './sdk/ytBridge';

async function bootstrap(): Promise<void> {
  const appShell = document.getElementById('app');
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLElement | null;
  if (!canvas || !hudRoot) {
    throw new Error('Missing #game-canvas or #hud-root mount elements.');
  }

  const ytBridge = new YTPlayablesBridge();
  if (ytBridge.isPlayablesEnv && appShell) {
    appShell.classList.add('is-playables');
  }
  const vibrate = (pattern: number | number[]) => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Safe no-op on unsupported browsers
    }
  };
  const stickers = new StickerLibrary();
  const audio = new SoundEngine();
  const renderer = new GameRenderer(canvas);

  audio.setEnabled(ytBridge.isAudioEnabled());
  ytBridge.onAudioEnabledChange((enabled) => {
    audio.setEnabled(enabled);
  });

  let saveData: SaveDataPayload = createDefaultSaveData();
  let currentStageId = 1;
  let activeThemeOverride: string | null = null;
  let paused = false;
  let activePointerId: number | null = null;
  let hintUnlockedForStage = false;
  let failCountOnStage = 0;
  let adOverlay: AdOverlayState | null = null;
  let adInFlight = false;

  const resolveThemeForStage = (stageId: number) => {
    const stage = getStageById(stageId);
    return getWorldThemePreset(activeThemeOverride ?? stage.worldTheme);
  };

  const persistProgress = () => {
    void ytBridge.saveData(saveData);
  };

  const computeTotalScore = (): number => {
    const totalStars = Object.values(saveData.starsByStage).reduce(
      (sum, stars) => sum + stars,
      0
    );
    return totalStars * 1000 + saveData.highestStage * 250;
  };

  const world = new DrawShieldWorld({
    onInkTick: () => audio.playInkTick(),
    onBlockedBump: () => {
      audio.playBlockedBump();
      vibrate(10);
    },
    onShieldDrop: () => audio.playShieldDrop(),
    onBeeHitShield: () => audio.playBeeHitShield(),
    onBounce: () => audio.playBounce(),
    onCountdownWholeSecond: (secLeft) => audio.playCountdownTick(secLeft),
    onWin: (stars) => {
      audio.playWin();
      vibrate([15, 25, 20]);
      failCountOnStage = 0;
      const prevStars = saveData.starsByStage[currentStageId] ?? 0;
      if (stars > prevStars) {
        saveData.starsByStage[currentStageId] = stars;
      }
      const nextUnlocked = Math.min(STAGES.length, currentStageId + 1);
      if (nextUnlocked > saveData.highestStage) {
        saveData.highestStage = nextUnlocked;
      }
      const score = computeTotalScore();
      if (score > saveData.bestScore) {
        saveData.bestScore = score;
        void ytBridge.sendScore(score);
      }
      persistProgress();
    },
    onFail: () => {
      failCountOnStage++;
      audio.playFail();
      vibrate(32);
    }
  });

  const loadStageById = (
    stageId: number,
    options: { resetStageTracking?: boolean; keepHint?: boolean } = {}
  ) => {
    const clampedId = Math.max(1, Math.min(STAGES.length, stageId));
    const changedStage = clampedId !== currentStageId || options.resetStageTracking;
    currentStageId = clampedId;
    paused = false;
    activePointerId = null;

    if (changedStage) {
      hintUnlockedForStage = false;
      failCountOnStage = 0;
    }

    const showHint = Boolean(options.keepHint ?? hintUnlockedForStage);
    const stage = getStageById(currentStageId);
    world.loadStage(stage, resolveThemeForStage(currentStageId), {
      keepHint: showHint
    });
  };

  // Local-dev Rewarded Ad preview simulator (auto-bypassed inside real YouTube Playables)
  ytBridge.setLocalRewardedAdSimulator((rewardId) => {
    const title =
      rewardId === 'skip-level-v1'
        ? 'Skip Stage Rewarded Ad'
        : 'Hint Path Rewarded Ad';
    const description =
      'Simulating a YouTube Playables Google AdSense rewarded ad (audio & physics paused).';

    return new Promise<boolean>((resolve) => {
      const durationMs = 1500;
      const startedAt = performance.now();
      adOverlay = { title, description, remainingSec: durationMs / 1000 };

      const tick = window.setInterval(() => {
        const leftMs = Math.max(0, durationMs - (performance.now() - startedAt));
        if (leftMs <= 0) {
          window.clearInterval(tick);
          adOverlay = null;
          resolve(true);
        } else if (adOverlay) {
          adOverlay = { ...adOverlay, remainingSec: leftMs / 1000 };
        }
      }, 100);
    });
  });

  const runRewardedAd = async (rewardId: string): Promise<boolean> => {
    if (adInFlight) return false;
    adInFlight = true;
    world.cancelDraftStroke();

    const wasAudioEnabled = ytBridge.isAudioEnabled();
    audio.setEnabled(false);

    try {
      const res = await ytBridge.requestRewardedAd(rewardId);
      if (!res.rewarded && res.reason) {
        ui.showToast(res.reason);
      }
      return res.rewarded;
    } finally {
      adOverlay = null;
      adInFlight = false;
      audio.setEnabled(wasAudioEnabled && ytBridge.isAudioEnabled());
    }
  };

  const ui = new GameUI(
    hudRoot,
    stickers,
    {
      onRestart: () => {
        if (adInFlight) return;
        audio.unlock();
        audio.playUiTap();
        loadStageById(currentStageId, { keepHint: hintUnlockedForStage });
      },
      onRequestHint: () => {
        if (adInFlight) return;
        audio.unlock();
        audio.playUiTap();

        if (hintUnlockedForStage) {
          if (world.phase !== 'draw') {
            loadStageById(currentStageId, { keepHint: true });
          } else {
            world.showHint = !world.showHint;
            ui.showToast(
              world.showHint ? 'Hint path shown!' : 'Hint path hidden'
            );
          }
          return;
        }

        void runRewardedAd('hint-path-v1').then((rewarded) => {
          if (!rewarded) return;
          hintUnlockedForStage = true;
          if (world.phase !== 'draw') {
            loadStageById(currentStageId, { keepHint: true });
          } else {
            world.showHint = true;
          }
          ui.showToast('Hint path unlocked!');
        });
      },
      onRequestSkipStage: () => {
        if (adInFlight || currentStageId >= STAGES.length) return;
        audio.unlock();
        audio.playUiTap();

        void runRewardedAd('skip-level-v1').then((rewarded) => {
          if (!rewarded) return;
          loadStageById(currentStageId + 1, { resetStageTracking: true });
          ui.showToast('Stage skipped!');
        });
      },
      onTogglePause: () => {
        if (adInFlight) return;
        audio.unlock();
        audio.playUiTap();
        if (world.phase === 'win' || world.phase === 'fail') return;
        paused = !paused;
        if (paused) world.cancelDraftStroke();
      },
      onResume: () => {
        audio.unlock();
        audio.playUiTap();
        paused = false;
      },
      onNextStage: () => {
        if (adInFlight) return;
        audio.unlock();
        audio.playUiTap();
        loadStageById(currentStageId + 1, { resetStageTracking: true });
      },
      onReplayAll: () => {
        if (adInFlight) return;
        audio.unlock();
        audio.playUiTap();
        loadStageById(1, { resetStageTracking: true });
      },
      onSelectStage: (stageId) => {
        if (adInFlight) return;
        audio.unlock();
        audio.playUiTap();
        loadStageById(stageId, { resetStageTracking: true });
      },
      onSelectWorldTheme: (themeId) => {
        audio.unlock();
        audio.playUiTap();
        activeThemeOverride = themeId;
        saveData.selectedWorldTheme = themeId;
        world.applyWorldTheme(getWorldThemePreset(themeId));
        persistProgress();
      },
      onSelectHeroSkin: (skinId) => {
        audio.unlock();
        audio.playUiTap();
        stickers.setSkin(skinId);
        void stickers.preloadSkin(skinId);
        saveData.selectedHeroSkin = skinId;
        persistProgress();
      }
    },
    ytBridge.isPlayablesEnv
  );

  // YouTube Playables system pause / resume hooks (never relies on Page Visibility API)
  ytBridge.onPause(() => {
    paused = true;
    world.cancelDraftStroke();
  });
  ytBridge.onResume(() => {
    paused = false;
  });

  // Boot sequence: preload illustrated anime PNG stickers -> firstFrameReady -> loadData -> gameReady
  await stickers.preloadAll();
  loadStageById(1);
  renderer.render(world, stickers);
  ytBridge.firstFrameReady();

  saveData = await ytBridge.loadData();
  if (saveData.selectedHeroSkin) {
    stickers.setSkin(saveData.selectedHeroSkin);
    await stickers.preloadSkin(saveData.selectedHeroSkin);
  }
  if (saveData.selectedWorldTheme && saveData.selectedWorldTheme !== 'meadow-day') {
    activeThemeOverride = saveData.selectedWorldTheme;
  }

  // Resume on Stage 1 (or highest unlocked stage if returning player had cleared earlier stages)
  const startStage = Math.min(STAGES.length, Math.max(1, saveData.highestStage));
  loadStageById(startStage);
  ytBridge.gameReady();

  // Unified pointer input (mouse, touch, stylus) with capture for fast strokes
  canvas.addEventListener('pointerdown', (e: PointerEvent) => {
    if (paused || adInFlight || ui.isStageMapOpen() || world.phase !== 'draw') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    audio.unlock();
    ui.closeStudio();

    const pt = renderer.screenToLogical(e.clientX, e.clientY);
    if (world.beginStroke(pt, { allowEdgeSnap: true })) {
      activePointerId = e.pointerId;
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if synthetic event lacks capture support
      }
    }
  });

  canvas.addEventListener('pointermove', (e: PointerEvent) => {
    if (paused || adInFlight || activePointerId !== e.pointerId || !world.isDrawing) return;
    const pt = renderer.screenToLogical(e.clientX, e.clientY);
    world.extendStroke(pt);
  });

  const finishPointer = (e: PointerEvent) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    try {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Safe no-op
    }
    world.endStroke();
  };

  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', (e: PointerEvent) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    world.cancelDraftStroke();
  });

  // Resize preserves active strokes and simulation state (Playables stability requirement)
  window.addEventListener('resize', () => {
    renderer.resize();
  });

  // Keyboard support: Escape closes modal/drawer WITHOUT preventDefault() (Playables rule)
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (adInFlight) return;
    if (e.key === 'Escape') {
      if (ui.isStageMapOpen()) {
        ui.closeStageMap();
      } else if (ui.isStudioOpen()) {
        ui.closeStudio();
      } else if (paused) {
        paused = false;
      } else if (world.phase === 'draw' || world.phase === 'simulate') {
        paused = true;
        world.cancelDraftStroke();
      }
      return;
    }

    if ((e.key === 'r' || e.key === 'R') && !paused) {
      loadStageById(currentStageId, { keepHint: hintUnlockedForStage });
    }
  });

  // Main render & physics loop
  let lastFrameMs = performance.now();
  const loop = (nowMs: number) => {
    const dtSec = (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;

    world.update(dtSec, paused || adInFlight);
    renderer.render(world, stickers);
    ui.sync({
      stage: world.stage,
      phase: world.phase,
      paused,
      inkRatio: world.getInkRatio(),
      surviveRemaining: world.surviveRemaining,
      earnedStars: world.earnedStars,
      failReason: world.failReason,
      showHint: world.showHint,
      hintUnlocked: hintUnlockedForStage,
      failCountOnStage,
      adOverlay,
      isDrawing: world.isDrawing,
      hasDraftStroke: world.draftStroke.length > 0,
      starsByStage: saveData.starsByStage,
      activeWorldTheme: world.worldTheme,
      activeHeroSkinId: stickers.getSkin().id
    });

    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

void bootstrap();

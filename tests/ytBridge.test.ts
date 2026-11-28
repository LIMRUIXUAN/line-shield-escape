import { describe, expect, it, vi } from 'vitest';
import {
  createDefaultSaveData,
  YTPlayablesBridge
} from '../src/sdk/ytBridge';

describe('YTPlayablesBridge — YouTube Playables certification invariants', () => {
  it('refuses saveData() before loadData() resolves to prevent cloud-save wipes', async () => {
    const saveMock = vi.fn().mockResolvedValue(undefined);
    const loadMock = vi.fn().mockResolvedValue(
      JSON.stringify({
        ...createDefaultSaveData(),
        highestStage: 3,
        starsByStage: { 1: 3, 2: 2 }
      })
    );

    const bridge = new YTPlayablesBridge({
      IN_PLAYABLES_ENV: true,
      game: { loadData: loadMock, saveData: saveMock }
    });

    // Attempting to save before loadData() MUST be blocked
    const earlySaved = await bridge.saveData(createDefaultSaveData());
    expect(earlySaved).toBe(false);
    expect(saveMock).not.toHaveBeenCalled();

    // After loadData() completes, hydrated data is returned & saveData() works
    const loaded = await bridge.loadData();
    expect(loaded.highestStage).toBe(3);
    expect(loaded.starsByStage[1]).toBe(3);

    const afterLoadSaved = await bridge.saveData({
      ...loaded,
      highestStage: 4
    });
    expect(afterLoadSaved).toBe(true);
    expect(saveMock).toHaveBeenCalledTimes(1);
  });

  it('degrades gracefully when ads are unavailable in sandbox mode', async () => {
    const bridge = new YTPlayablesBridge({});
    const adRes = await bridge.requestRewardedAd('hint-path-v1');
    expect(adRes.shown).toBe(false);
    expect(adRes.rewarded).toBe(false);
    expect(adRes.reason).toBeTruthy();
  });

  it('forwards rewardId to ytgame.ads.requestRewardedAd and supports local preview simulator outside Playables', async () => {
    const sdkAdMock = vi.fn().mockResolvedValue(true);
    const prodBridge = new YTPlayablesBridge({
      IN_PLAYABLES_ENV: true,
      ads: { requestRewardedAd: sdkAdMock }
    });
    const prodRes = await prodBridge.requestRewardedAd('hint-path-v1');
    expect(sdkAdMock).toHaveBeenCalledWith('hint-path-v1');
    expect(prodRes).toEqual({ shown: true, rewarded: true });

    // Local preview simulator runs only when outside Playables environment
    const simMock = vi.fn().mockResolvedValue(true);
    const devBridge = new YTPlayablesBridge({});
    devBridge.setLocalRewardedAdSimulator(simMock);
    const devRes = await devBridge.requestRewardedAd('skip-level-v1');
    expect(simMock).toHaveBeenCalledWith('skip-level-v1');
    expect(devRes).toEqual({ shown: true, rewarded: true });
  });

  it('invokes firstFrameReady() and gameReady() at most once', () => {
    const firstFrameReady = vi.fn();
    const gameReady = vi.fn();
    const bridge = new YTPlayablesBridge({
      firstFrameReady,
      gameReady
    });

    bridge.firstFrameReady();
    bridge.firstFrameReady();
    bridge.gameReady();
    bridge.gameReady();

    expect(firstFrameReady).toHaveBeenCalledTimes(1);
    expect(gameReady).toHaveBeenCalledTimes(1);
  });
});

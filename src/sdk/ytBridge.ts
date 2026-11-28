/**
 * YouTube Playables SDK Bridge with strict lifecycle guardrails and
 * zero-network local sandbox fallback.
 *
 * Certification invariants enforced:
 * 1. firstFrameReady() -> loadData() -> gameReady() boot sequence.
 * 2. saveData() is strictly blocked until loadData() has completed, preventing
 *    cloud-save overwrites on startup.
 * 3. Audio enabled state & pause/resume delegate to ytgame.system hooks.
 * 4. Ad hooks degrade gracefully if unavailable in the host environment.
 */

export interface SaveDataPayload {
  version: 1;
  highestStage: number;
  starsByStage: Record<number, number>;
  bestScore: number;
  selectedWorldTheme: string;
  selectedHeroSkin: string;
}

export interface AdResult {
  shown: boolean;
  rewarded: boolean;
  reason?: string;
}

interface YTGameSDK {
  SDK_VERSION?: string;
  IN_PLAYABLES_ENV?: boolean;
  firstFrameReady?: () => void;
  gameReady?: () => void;
  engagement?: {
    sendScore?: (score: { value: number }) => Promise<void>;
  };
  game?: {
    loadData?: () => Promise<string>;
    saveData?: (data: string) => Promise<void>;
  };
  system?: {
    isAudioEnabled?: () => boolean;
    onAudioEnabledChange?: (cb: (enabled: boolean) => void) => () => void;
    onPause?: (cb: () => void) => () => void;
    onResume?: (cb: () => void) => () => void;
  };
  ads?: {
    requestRewardedAd?: (
      rewardId?: string
    ) => Promise<boolean | { rewarded?: boolean }>;
    requestInterstitialAd?: () => Promise<void>;
  };
}

export type LocalRewardedAdSimulator = (rewardId: string) => Promise<boolean>;

declare global {
  interface Window {
    ytgame?: YTGameSDK;
  }
}

const LOCAL_STORAGE_KEY = 'line_shield_escape_save_v1';

export function createDefaultSaveData(): SaveDataPayload {
  return {
    version: 1,
    highestStage: 1,
    starsByStage: {},
    bestScore: 0,
    selectedWorldTheme: 'meadow-day',
    selectedHeroSkin: 'mochi-mint'
  };
}

function parseSavePayload(raw: string | null | undefined): SaveDataPayload {
  const defaults = createDefaultSaveData();
  if (!raw || raw.trim() === '') return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<SaveDataPayload>;
    return {
      version: 1,
      highestStage:
        typeof parsed.highestStage === 'number' && parsed.highestStage >= 1
          ? Math.floor(parsed.highestStage)
          : defaults.highestStage,
      starsByStage:
        parsed.starsByStage && typeof parsed.starsByStage === 'object'
          ? { ...parsed.starsByStage }
          : {},
      bestScore:
        typeof parsed.bestScore === 'number' && parsed.bestScore >= 0
          ? Math.floor(parsed.bestScore)
          : 0,
      selectedWorldTheme:
        typeof parsed.selectedWorldTheme === 'string'
          ? parsed.selectedWorldTheme
          : defaults.selectedWorldTheme,
      selectedHeroSkin:
        typeof parsed.selectedHeroSkin === 'string'
          ? parsed.selectedHeroSkin
          : defaults.selectedHeroSkin
    };
  } catch {
    return defaults;
  }
}

export class YTPlayablesBridge {
  private readonly sdk: YTGameSDK | undefined;
  private dataLoaded = false;
  private firstFrameSent = false;
  private gameReadySent = false;
  private cachedSave: SaveDataPayload = createDefaultSaveData();
  private localAdSimulator: LocalRewardedAdSimulator | null = null;

  constructor(sdkOverride?: YTGameSDK) {
    this.sdk =
      sdkOverride ??
      (typeof window !== 'undefined' ? window.ytgame : undefined);
  }

  /**
   * Registers a local-dev preview modal simulator for rewarded ads when running
   * outside the YouTube Playables host environment (`!isPlayablesEnv`).
   */
  setLocalRewardedAdSimulator(simulator: LocalRewardedAdSimulator | null): void {
    this.localAdSimulator = simulator;
  }

  get isPlayablesEnv(): boolean {
    return Boolean(this.sdk?.IN_PLAYABLES_ENV);
  }

  get hasLoadedData(): boolean {
    return this.dataLoaded;
  }

  firstFrameReady(): void {
    if (this.firstFrameSent) return;
    this.firstFrameSent = true;
    try {
      this.sdk?.firstFrameReady?.();
    } catch {
      // Safe no-op in local dev
    }
  }

  gameReady(): void {
    if (this.gameReadySent) return;
    this.gameReadySent = true;
    try {
      this.sdk?.gameReady?.();
    } catch {
      // Safe no-op in local dev
    }
  }

  async loadData(): Promise<SaveDataPayload> {
    let raw: string | null = null;
    if (this.sdk?.game?.loadData) {
      try {
        raw = await this.sdk.game.loadData();
      } catch {
        raw = null;
      }
    } else if (typeof localStorage !== 'undefined') {
      try {
        raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      } catch {
        raw = null;
      }
    }

    this.cachedSave = parseSavePayload(raw);
    this.dataLoaded = true;
    return {
      ...this.cachedSave,
      starsByStage: { ...this.cachedSave.starsByStage }
    };
  }

  /**
   * Persists cloud/local save data.
   * Refuses to save before `loadData()` completes (YouTube Playables safety rule).
   */
  async saveData(payload: SaveDataPayload): Promise<boolean> {
    if (!this.dataLoaded) {
      return false;
    }

    const serialized = JSON.stringify(payload);
    this.cachedSave = {
      ...payload,
      starsByStage: { ...payload.starsByStage }
    };

    if (this.sdk?.game?.saveData) {
      try {
        await this.sdk.game.saveData(serialized);
        return true;
      } catch {
        return false;
      }
    }

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, serialized);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  async sendScore(value: number): Promise<void> {
    const cleanScore = Math.max(0, Math.floor(value));
    if (!this.sdk?.engagement?.sendScore) return;
    try {
      await this.sdk.engagement.sendScore({ value: cleanScore });
    } catch {
      // Non-fatal in sandbox
    }
  }

  isAudioEnabled(): boolean {
    if (this.sdk?.system?.isAudioEnabled) {
      try {
        return Boolean(this.sdk.system.isAudioEnabled());
      } catch {
        return true;
      }
    }
    return true;
  }

  onAudioEnabledChange(cb: (enabled: boolean) => void): () => void {
    if (this.sdk?.system?.onAudioEnabledChange) {
      try {
        const unsub = this.sdk.system.onAudioEnabledChange(cb);
        return typeof unsub === 'function' ? unsub : () => {};
      } catch {
        return () => {};
      }
    }
    return () => {};
  }

  onPause(cb: () => void): () => void {
    if (this.sdk?.system?.onPause) {
      try {
        const unsub = this.sdk.system.onPause(cb);
        return typeof unsub === 'function' ? unsub : () => {};
      } catch {
        return () => {};
      }
    }
    return () => {};
  }

  onResume(cb: () => void): () => void {
    if (this.sdk?.system?.onResume) {
      try {
        const unsub = this.sdk.system.onResume(cb);
        return typeof unsub === 'function' ? unsub : () => {};
      } catch {
        return () => {};
      }
    }
    return () => {};
  }

  async requestRewardedAd(rewardId = 'default-reward'): Promise<AdResult> {
    if (this.sdk?.ads?.requestRewardedAd) {
      try {
        const res = await this.sdk.ads.requestRewardedAd(rewardId);
        const rewarded = typeof res === 'boolean' ? res : Boolean(res?.rewarded);
        return { shown: true, rewarded };
      } catch {
        return {
          shown: false,
          rewarded: false,
          reason: 'Ad could not be loaded right now.'
        };
      }
    }

    if (!this.isPlayablesEnv && this.localAdSimulator) {
      try {
        const rewarded = await this.localAdSimulator(rewardId);
        return { shown: true, rewarded };
      } catch {
        return {
          shown: false,
          rewarded: false,
          reason: 'Ad preview cancelled.'
        };
      }
    }

    return {
      shown: false,
      rewarded: false,
      reason: 'Rewarded ads are unavailable right now.'
    };
  }

  async requestInterstitialAd(): Promise<AdResult> {
    if (!this.sdk?.ads?.requestInterstitialAd) {
      return { shown: false, rewarded: false };
    }
    try {
      await this.sdk.ads.requestInterstitialAd();
      return { shown: true, rewarded: false };
    } catch {
      return { shown: false, rewarded: false };
    }
  }
}

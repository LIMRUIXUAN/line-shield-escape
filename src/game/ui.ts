import { STAGES, type StageDefinition } from './levels';
import {
  THREE_STAR_INK_RATIO,
  TWO_STAR_INK_RATIO,
  type FailReason,
  type GamePhase
} from './drawPhysics';
import {
  WORLD_THEME_PRESETS,
  type WorldThemePreset
} from './platformThemes';
import {
  HERO_STICKER_SKINS,
  type StickerLibrary
} from './stickers';

export interface UIHandlers {
  onRestart: () => void;
  onRequestHint: () => void;
  onRequestSkipStage: () => void;
  onTogglePause: () => void;
  onResume: () => void;
  onNextStage: () => void;
  onReplayAll: () => void;
  onSelectStage: (stageId: number) => void;
  onSelectWorldTheme: (themeId: string) => void;
  onSelectHeroSkin: (skinId: string) => void;
}

export interface AdOverlayState {
  title: string;
  description: string;
  remainingSec: number;
}

export interface UISnapshot {
  stage: StageDefinition;
  phase: GamePhase;
  paused: boolean;
  inkRatio: number;
  surviveRemaining: number;
  earnedStars: number;
  failReason: FailReason;
  showHint: boolean;
  hintUnlocked: boolean;
  failCountOnStage: number;
  adOverlay: AdOverlayState | null;
  isDrawing: boolean;
  hasDraftStroke: boolean;
  starsByStage: Record<number, number>;
  activeWorldTheme: WorldThemePreset;
  activeHeroSkinId: string;
}

const FAIL_COPY: Record<Exclude<FailReason, null>, { title: string; detail: string }> = {
  bee: {
    title: 'Buzzed by Bees!',
    detail: 'Seal every gap around Mochi so the angry swarm stays outside.'
  },
  boulder: {
    title: 'Bonked by Meteor!',
    detail: 'Build a sturdy angled dome to deflect the rolling boulder.'
  },
  lava: {
    title: 'Too Spicy!',
    detail: 'Keep Mochi anchored safely away from the bubbling magma.'
  },
  fall: {
    title: 'Tumbled Off!',
    detail: 'Support Mochi securely on the platform before the bees push.'
  }
};

/**
 * YouTube Playables-compliant HUD & Modal Controller.
 * - Reserves top 68px safe zone for YouTube host controls.
 * - All buttons are >= 48x48px with >= 8px gaps.
 * - Zero overall mute button or quit button in HUD.
 * - Compact Remix Studio drawer (Theme / Skin / Stage switcher) is hidden
 *   automatically when running inside YouTube Playables (`isPlayablesEnv`).
 */
export class GameUI {
  private readonly root: HTMLElement;
  private readonly stickers: StickerLibrary;
  private readonly handlers: UIHandlers;
  private readonly isPlayablesEnv: boolean;

  private stageNumEl!: HTMLElement;
  private stageNameEl!: HTMLElement;
  private stageStarsEl!: HTMLElement;
  private inkFillEl!: HTMLElement;
  private hintBtnEl!: HTMLButtonElement;
  private hintAdTagEl!: HTMLElement;
  private countdownWrapEl!: HTMLElement;
  private countdownNumEl!: HTMLElement;
  private countdownRingEl!: HTMLElement;
  private bottomTipEl!: HTMLElement;
  private toastEl!: HTMLElement;
  private modalBackdropEl!: HTMLElement;
  private studioDrawerEl: HTMLElement | null = null;
  private studioOpen = false;
  private stageMapOpen = false;
  private modalUnlockAt = 0;
  private lastModalKey = '';
  private toastTimer: number | null = null;

  constructor(
    root: HTMLElement,
    stickers: StickerLibrary,
    handlers: UIHandlers,
    isPlayablesEnv: boolean
  ) {
    this.root = root;
    this.stickers = stickers;
    this.handlers = handlers;
    this.isPlayablesEnv = isPlayablesEnv;
    this.mount();
  }

  isStudioOpen(): boolean {
    return this.studioOpen;
  }

  closeStudio(): void {
    if (!this.studioOpen) return;
    this.studioOpen = false;
    this.studioDrawerEl?.classList.remove('is-open');
  }

  isStageMapOpen(): boolean {
    return this.stageMapOpen;
  }

  closeStageMap(): void {
    this.stageMapOpen = false;
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, 2300);
  }

  private mount(): void {
    this.root.innerHTML = `
      <header class="hud-top" aria-label="Game status and controls">
        <button type="button" class="hud-stage-pill" data-action="open-stage-map" aria-label="Open stage map" title="Choose Stage (1–${STAGES.length})">
          <div class="hud-stage-row">
            <span class="hud-stage-num" data-el="stage-num">STAGE 1 / ${STAGES.length}</span>
            <span class="hud-stage-stars" data-el="stage-stars" aria-label="Best stars"></span>
          </div>
          <div class="hud-stage-name" data-el="stage-name">Meadow Nook</div>
        </button>

        <div class="hud-ink-wrap" aria-label="Remaining shield ink">
          <div class="hud-ink-label">
            <span>INK</span>
            <span class="hud-ink-star-hint">3★</span>
          </div>
          <div class="hud-ink-track">
            <div class="hud-ink-fill" data-el="ink-fill"></div>
            <span class="hud-ink-notch" style="left: ${Math.round(TWO_STAR_INK_RATIO * 100)}%" title="2-star mark"></span>
            <span class="hud-ink-notch is-gold" style="left: ${Math.round(THREE_STAR_INK_RATIO * 100)}%" title="3-star mark"></span>
          </div>
        </div>

        <div class="hud-actions">
          <button type="button" class="sticker-btn" data-action="restart" aria-label="Restart stage" title="Restart (R)">
            <span aria-hidden="true">↻</span>
          </button>
          <button type="button" class="sticker-btn is-hint" data-action="hint" aria-label="Show hint path (Rewarded Ad)" title="Hint Path (Rewarded Ad)">
            <span aria-hidden="true">💡</span>
            <span class="ad-tag" data-el="hint-ad-tag">AD</span>
          </button>
          ${
            !this.isPlayablesEnv
              ? `<button type="button" class="sticker-btn is-accent" data-action="studio" aria-label="Remix platforms and anime skins" title="Remix Studio">
                   <span aria-hidden="true">✦</span>
                 </button>`
              : ''
          }
          <button type="button" class="sticker-btn" data-action="pause" aria-label="Pause game" title="Pause (Esc)">
            <span aria-hidden="true">❚❚</span>
          </button>
        </div>
      </header>

      <div class="hud-countdown is-hidden" data-el="countdown-wrap" aria-live="polite">
        <div class="countdown-ring" data-el="countdown-ring">
          <span class="countdown-num" data-el="countdown-num">8.0</span>
        </div>
        <span class="countdown-caption">HOLD ON!</span>
      </div>

      <div class="hud-toast" data-el="toast" role="status" aria-live="polite"></div>

      <div class="hud-bottom-tip" data-el="bottom-tip">
        Draw a shield above the terrain — lines cannot cross ground or obstacles!
      </div>

      <div class="modal-backdrop is-hidden" data-el="modal-backdrop" role="dialog" aria-modal="true"></div>
      ${
        !this.isPlayablesEnv
          ? `<aside class="studio-drawer" data-el="studio-drawer" aria-label="Platform and Sticker Remix Studio"></aside>`
          : ''
      }
    `;

    this.stageNumEl = this.root.querySelector('[data-el="stage-num"]')!;
    this.stageNameEl = this.root.querySelector('[data-el="stage-name"]')!;
    this.stageStarsEl = this.root.querySelector('[data-el="stage-stars"]')!;
    this.inkFillEl = this.root.querySelector('[data-el="ink-fill"]')!;
    this.hintBtnEl = this.root.querySelector('[data-action="hint"]')!;
    this.hintAdTagEl = this.root.querySelector('[data-el="hint-ad-tag"]')!;
    this.countdownWrapEl = this.root.querySelector('[data-el="countdown-wrap"]')!;
    this.countdownNumEl = this.root.querySelector('[data-el="countdown-num"]')!;
    this.countdownRingEl = this.root.querySelector('[data-el="countdown-ring"]')!;
    this.bottomTipEl = this.root.querySelector('[data-el="bottom-tip"]')!;
    this.toastEl = this.root.querySelector('[data-el="toast"]')!;
    this.modalBackdropEl = this.root.querySelector('[data-el="modal-backdrop"]')!;
    this.studioDrawerEl = this.root.querySelector('[data-el="studio-drawer"]');

    this.root.addEventListener('click', (e) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target) return;

      const action = target.dataset.action;
      if (!action) return;

      // 0.3s anti-misclick guard on Win/Fail modal buttons
      if (
        (action === 'next' ||
          action === 'retry-modal' ||
          action === 'hint-modal' ||
          action === 'skip-modal' ||
          action === 'replay-all') &&
        performance.now() < this.modalUnlockAt
      ) {
        return;
      }

      switch (action) {
        case 'restart':
        case 'retry-modal':
          this.handlers.onRestart();
          break;
        case 'hint':
        case 'hint-modal':
          this.handlers.onRequestHint();
          break;
        case 'skip-modal':
          this.handlers.onRequestSkipStage();
          break;
        case 'pause':
          this.handlers.onTogglePause();
          break;
        case 'resume':
          this.handlers.onResume();
          break;
        case 'next':
          this.handlers.onNextStage();
          break;
        case 'replay-all':
          this.handlers.onReplayAll();
          break;
        case 'open-stage-map':
          this.closeStudio();
          this.stageMapOpen = !this.stageMapOpen;
          break;
        case 'close-stage-map':
          this.stageMapOpen = false;
          break;
        case 'studio':
          this.stageMapOpen = false;
          this.studioOpen = !this.studioOpen;
          this.studioDrawerEl?.classList.toggle('is-open', this.studioOpen);
          break;
        case 'close-studio':
          this.closeStudio();
          break;
        case 'pick-stage': {
          const id = Number(target.dataset.value);
          if (Number.isFinite(id)) {
            this.handlers.onSelectStage(id);
            this.closeStudio();
            this.stageMapOpen = false;
          }
          break;
        }
        case 'pick-theme': {
          const themeId = target.dataset.value;
          if (themeId) this.handlers.onSelectWorldTheme(themeId);
          break;
        }
        case 'pick-skin': {
          const skinId = target.dataset.value;
          if (skinId) this.handlers.onSelectHeroSkin(skinId);
          break;
        }
      }
    });
  }

  /** Sync lightweight HUD bars & modals each frame */
  sync(snap: UISnapshot): void {
    this.stageNumEl.textContent = `STAGE ${snap.stage.id} / ${STAGES.length}`;
    this.stageNameEl.textContent = snap.stage.name;

    const bestStars = snap.starsByStage[snap.stage.id] ?? 0;
    this.stageStarsEl.textContent =
      '★'.repeat(bestStars) + '☆'.repeat(Math.max(0, 3 - bestStars));

    // Ink gauge width & color state synced to exact 2-star / 3-star thresholds
    const pct = Math.max(0, Math.min(100, snap.inkRatio * 100));
    const twoStarPct = TWO_STAR_INK_RATIO * 100;
    const threeStarPct = THREE_STAR_INK_RATIO * 100;
    this.inkFillEl.style.width = `${pct.toFixed(1)}%`;
    this.inkFillEl.classList.toggle('is-low', pct < twoStarPct);
    this.inkFillEl.classList.toggle('is-mid', pct >= twoStarPct && pct < threeStarPct);

    this.hintBtnEl.classList.toggle('is-active', snap.showHint);
    this.hintAdTagEl.classList.toggle('is-hidden', snap.hintUnlocked);

    // Simulation countdown badge
    const showCountdown =
      snap.phase === 'simulate' && !snap.paused && !snap.adOverlay;
    this.countdownWrapEl.classList.toggle('is-hidden', !showCountdown);
    if (showCountdown) {
      this.countdownNumEl.textContent = snap.surviveRemaining.toFixed(1);
      const progressDeg = Math.max(
        0,
        Math.min(360, (snap.surviveRemaining / snap.stage.surviveSeconds) * 360)
      );
      this.countdownRingEl.style.setProperty('--ring-deg', `${progressDeg.toFixed(1)}deg`);
    }

    // Bottom rule/tip pill — fades out cleanly as soon as the player draws or simulates
    const showTip =
      snap.phase === 'draw' &&
      !snap.isDrawing &&
      !snap.hasDraftStroke &&
      !snap.paused &&
      !snap.adOverlay;
    this.bottomTipEl.classList.toggle('is-hidden', !showTip);
    if (showTip) {
      this.bottomTipEl.textContent = snap.stage.subtitle;
    }

    // Refresh Remix Studio drawer contents only when open or theme/skin/stage changed
    if (this.studioDrawerEl) {
      this.syncStudioDrawer(snap);
    }

    // Modal state rendering (only rebuild DOM when modal identity changes)
    const modalKey = snap.adOverlay
      ? `ad:${snap.adOverlay.title}:${snap.adOverlay.remainingSec.toFixed(1)}`
      : this.stageMapOpen
        ? `map:${snap.stage.id}:${JSON.stringify(snap.starsByStage)}`
        : snap.paused
          ? `pause:${snap.stage.id}:${snap.activeHeroSkinId}`
          : snap.phase === 'win'
            ? `win:${snap.stage.id}:${snap.earnedStars}:${snap.activeHeroSkinId}`
            : snap.phase === 'fail'
              ? `fail:${snap.stage.id}:${snap.failReason}:${snap.hintUnlocked}:${snap.failCountOnStage}:${snap.activeHeroSkinId}`
              : '';

    if (modalKey !== this.lastModalKey) {
      this.lastModalKey = modalKey;
      this.renderModal(snap);
    }
  }

  private renderModal(snap: UISnapshot): void {
    if (
      !snap.adOverlay &&
      !this.stageMapOpen &&
      !snap.paused &&
      snap.phase !== 'win' &&
      snap.phase !== 'fail'
    ) {
      this.modalBackdropEl.classList.add('is-hidden');
      this.modalBackdropEl.innerHTML = '';
      return;
    }

    // Guard against accidental release-click right when win/fail pops up
    if (
      !snap.adOverlay &&
      !this.stageMapOpen &&
      !snap.paused &&
      (snap.phase === 'win' || snap.phase === 'fail')
    ) {
      this.modalUnlockAt = performance.now() + 300;
    } else {
      this.modalUnlockAt = 0;
    }

    this.modalBackdropEl.classList.remove('is-hidden');

    if (snap.adOverlay) {
      this.modalBackdropEl.innerHTML = `
        <div class="sticker-card is-ad-preview">
          <div class="card-badge">YOUTUBE REWARDED AD PREVIEW</div>
          <h2 class="card-title">${snap.adOverlay.title}</h2>
          <p class="card-subtitle">${snap.adOverlay.description}</p>
          <div class="ad-countdown-pill">Reward in ${Math.max(0, snap.adOverlay.remainingSec).toFixed(1)}s...</div>
        </div>
      `;
      return;
    }

    if (this.stageMapOpen) {
      const totalStars = STAGES.reduce(
        (acc, s) => acc + (snap.starsByStage[s.id] ?? 0),
        0
      );
      const maxStars = STAGES.length * 3;
      const cells = STAGES.map((s) => {
        const stars = snap.starsByStage[s.id] ?? 0;
        const active = s.id === snap.stage.id ? 'is-current' : '';
        const starStr =
          stars > 0
            ? '★'.repeat(stars) + '☆'.repeat(3 - stars)
            : '☆☆☆';
        return `
          <button type="button" class="stage-tile ${active}" data-action="pick-stage" data-value="${s.id}" title="Stage ${s.id}: ${s.name}">
            <span class="stage-tile-num">${s.id}</span>
            <span class="stage-tile-stars">${starStr}</span>
          </button>
        `;
      }).join('');

      this.modalBackdropEl.innerHTML = `
        <div class="sticker-card is-stage-map">
          <div class="card-badge">STAGES 1 – ${STAGES.length} • ★ ${totalStars} / ${maxStars}</div>
          <h2 class="card-title">Select Stage</h2>
          <div class="stage-map-grid">${cells}</div>
          <div class="card-actions">
            <button type="button" class="cta-btn is-primary" data-action="close-stage-map">Back to Game</button>
          </div>
        </div>
      `;
      return;
    }

    if (snap.paused) {
      const heroImg = this.stickers.getDataUrl('hero_calm');
      this.modalBackdropEl.innerHTML = `
        <div class="sticker-card">
          <img class="card-sticker" src="${heroImg}" alt="Mochi paused" />
          <h2 class="card-title">Paused</h2>
          <p class="card-subtitle">Stage ${snap.stage.id}: ${snap.stage.name}</p>
          <div class="card-actions">
            <button type="button" class="cta-btn is-primary" data-action="resume">Resume</button>
            <button type="button" class="cta-btn" data-action="restart">Restart Stage</button>
          </div>
        </div>
      `;
      return;
    }

    if (snap.phase === 'fail') {
      const heroImg = this.stickers.getDataUrl('hero_bonked');
      const copy = FAIL_COPY[snap.failReason ?? 'bee'];
      const canSkipStage =
        snap.failCountOnStage >= 2 && snap.stage.id < STAGES.length;
      const hintBtnLabel = snap.hintUnlocked
        ? '💡 Retry with Hint Path'
        : '💡 Watch Ad for Hint Path';
      this.modalBackdropEl.innerHTML = `
        <div class="sticker-card is-fail">
          <img class="card-sticker" src="${heroImg}" alt="Mochi bonked" />
          <h2 class="card-title">${copy.title}</h2>
          <p class="card-subtitle">${copy.detail}</p>
          <div class="card-actions">
            <button type="button" class="cta-btn is-primary" data-action="retry-modal">Try Again</button>
            <button type="button" class="cta-btn ${snap.hintUnlocked ? '' : 'is-ad'}" data-action="hint-modal">${hintBtnLabel}</button>
            ${
              canSkipStage
                ? `<button type="button" class="cta-btn" data-action="skip-modal">⏭ Watch Ad to Skip Stage</button>`
                : ''
            }
          </div>
        </div>
      `;
      return;
    }

    // Win modal (or Prototype Complete 5/5!)
    const isFinalStage = snap.stage.id >= STAGES.length;
    const heroImg = this.stickers.getDataUrl('hero_happy');
    const starHtml = [1, 2, 3]
      .map(
        (n) =>
          `<span class="big-star ${n <= snap.earnedStars ? 'is-lit' : ''}" aria-hidden="true">★</span>`
      )
      .join('');

    const needThreeStar = snap.earnedStars < 3;
    const threeStarGoalPct = Math.round(THREE_STAR_INK_RATIO * 100);
    const threeStarPromptHtml = needThreeStar
      ? `<div class="star-challenge-pill">Want 3★? Retry using less ink (keep ≥ ${threeStarGoalPct}% left)!</div>`
      : `<div class="star-challenge-pill is-perfect">★ Perfect 3-Star Shield! ★</div>`;

    if (isFinalStage) {
      const totalStars = STAGES.reduce(
        (acc, s) => acc + (snap.starsByStage[s.id] ?? 0),
        0
      );
      const maxStars = STAGES.length * 3;
      this.modalBackdropEl.innerHTML = `
        <div class="sticker-card is-win">
          <img class="card-sticker" src="${heroImg}" alt="Mochi celebrating" />
          <div class="card-badge">ALL ${STAGES.length} STAGES CLEARED!</div>
          <div class="big-stars" aria-label="${snap.earnedStars} out of 3 stars">${starHtml}</div>
          <h2 class="card-title">Stage ${STAGES.length} Mastered!</h2>
          ${threeStarPromptHtml}
          <p class="card-subtitle">
            Total Stars: <strong>${totalStars} / ${maxStars} ★</strong><br />
            ${
              totalStars < maxStars
                ? `Can you collect all ${maxStars}★ with tighter shields?`
                : `Amazing! Full ${maxStars} / ${maxStars} ★ mastery!`
            }
          </p>
          <div class="card-actions">
            <button type="button" class="cta-btn ${needThreeStar ? 'is-gold' : ''}" data-action="retry-modal">${needThreeStar ? 'Retry for 3★' : `Replay Stage ${STAGES.length}`}</button>
            <button type="button" class="cta-btn is-primary" data-action="replay-all">Play Again (Stage 1)</button>
          </div>
        </div>
      `;
      return;
    }

    this.modalBackdropEl.innerHTML = `
      <div class="sticker-card is-win">
        <img class="card-sticker" src="${heroImg}" alt="Mochi happy" />
        <div class="big-stars" aria-label="${snap.earnedStars} out of 3 stars">${starHtml}</div>
        <h2 class="card-title">Stage ${snap.stage.id} Clear!</h2>
        ${threeStarPromptHtml}
        <p class="card-subtitle">Ink left: ${Math.round(snap.inkRatio * 100)}% — Mochi is safe!</p>
        <div class="card-actions">
          <button type="button" class="cta-btn ${needThreeStar ? 'is-gold' : ''}" data-action="retry-modal">${needThreeStar ? 'Retry for 3★' : 'Retry'}</button>
          <button type="button" class="cta-btn is-primary" data-action="next">Next Stage →</button>
        </div>
      </div>
    `;
  }

  private lastStudioSig = '';

  private syncStudioDrawer(snap: UISnapshot): void {
    if (!this.studioDrawerEl) return;
    const sig = `${snap.stage.id}|${snap.activeWorldTheme.id}|${snap.activeHeroSkinId}|${JSON.stringify(snap.starsByStage)}`;
    if (sig === this.lastStudioSig) return;
    this.lastStudioSig = sig;

    const stageButtons = STAGES.map((s) => {
      const stars = snap.starsByStage[s.id] ?? 0;
      const active = s.id === snap.stage.id ? 'is-selected' : '';
      return `
        <button type="button" class="studio-chip ${active}" data-action="pick-stage" data-value="${s.id}">
          <span>Stage ${s.id}</span>
          <small>${'★'.repeat(stars) || 'New'}</small>
        </button>
      `;
    }).join('');

    const themeButtons = WORLD_THEME_PRESETS.map((t) => {
      const active = t.id === snap.activeWorldTheme.id ? 'is-selected' : '';
      return `
        <button type="button" class="studio-chip ${active}" data-action="pick-theme" data-value="${t.id}">
          <span class="swatch-dot" style="background:${t.swatch}"></span>
          <span>${t.name}</span>
        </button>
      `;
    }).join('');

    const skinButtons = HERO_STICKER_SKINS.map((k) => {
      const active = k.id === snap.activeHeroSkinId ? 'is-selected' : '';
      return `
        <button type="button" class="studio-chip ${active}" data-action="pick-skin" data-value="${k.id}">
          <span class="swatch-dot" style="background:${k.swatch}"></span>
          <span>${k.label}</span>
        </button>
      `;
    }).join('');

    this.studioDrawerEl.innerHTML = `
      <div class="studio-header">
        <strong>Remix Studio (Dev Preview)</strong>
        <button type="button" class="studio-close" data-action="close-studio" aria-label="Close studio">✕</button>
      </div>
      <div class="studio-section">
        <div class="studio-label">Jump Stage (1–${STAGES.length})</div>
        <div class="studio-grid is-stages">${stageButtons}</div>
      </div>
      <div class="studio-section">
        <div class="studio-label">Redesign Platforms & World Theme</div>
        <div class="studio-grid">${themeButtons}</div>
      </div>
      <div class="studio-section">
        <div class="studio-label">Reusable Anime Hero Sticker Skin</div>
        <div class="studio-grid">${skinButtons}</div>
      </div>
    `;
  }
}

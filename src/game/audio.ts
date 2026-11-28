/**
 * Lightweight zero-asset procedural Web Audio SFX engine.
 * Strictly obeys YouTube Playables host audio state (`isAudioEnabled`) and
 * unlocks safely on first user gesture (required for iOS/Safari WebViews).
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!this.ctx) return;
    if (!enabled && this.ctx.state === 'running') {
      void this.ctx.suspend();
    } else if (enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.enabled && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  playInkTick(): void {
    this.playTone({
      freqStart: 620 + Math.random() * 90,
      freqEnd: 740,
      duration: 0.032,
      gain: 0.045,
      type: 'triangle'
    });
  }

  playBlockedBump(): void {
    this.playTone({
      freqStart: 190,
      freqEnd: 115,
      duration: 0.075,
      gain: 0.12,
      type: 'square'
    });
  }

  playShieldDrop(): void {
    this.playTone({
      freqStart: 320,
      freqEnd: 540,
      duration: 0.12,
      gain: 0.11,
      type: 'sine'
    });
  }

  playBeeHitShield(): void {
    this.playTone({
      freqStart: 460 + Math.random() * 140,
      freqEnd: 290,
      duration: 0.045,
      gain: 0.06,
      type: 'triangle'
    });
  }

  playBounce(): void {
    this.playTone({
      freqStart: 240,
      freqEnd: 680,
      duration: 0.18,
      gain: 0.14,
      type: 'sine'
    });
  }

  playCountdownTick(secLeft: number): void {
    const step = Math.max(0, 8 - secLeft);
    const pitch = 470 + step * 52;
    this.playTone({
      freqStart: pitch,
      freqEnd: pitch * 1.05,
      duration: 0.06,
      gain: 0.075,
      type: 'sine'
    });
  }

  playUiTap(): void {
    this.playTone({
      freqStart: 540,
      freqEnd: 680,
      duration: 0.045,
      gain: 0.07,
      type: 'sine'
    });
  }

  playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      this.playTone({
        freqStart: freq,
        freqEnd: freq * 1.02,
        duration: 0.18,
        gain: 0.11,
        type: 'triangle',
        delay: i * 0.075
      });
    });
  }

  playFail(): void {
    this.playTone({
      freqStart: 310,
      freqEnd: 130,
      duration: 0.28,
      gain: 0.13,
      type: 'sawtooth'
    });
  }

  private playTone(opts: {
    freqStart: number;
    freqEnd: number;
    duration: number;
    gain: number;
    type: OscillatorType;
    delay?: number;
  }): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + (opts.delay ?? 0);
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(opts.freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.freqEnd),
      now + opts.duration
    );

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(opts.gain, now + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + opts.duration);

    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + opts.duration + 0.015);
  }
}

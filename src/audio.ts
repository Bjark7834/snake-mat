export type SfxName =
  | "click"
  | "correct"
  | "wrong"
  | "ginger"
  | "scissors"
  | "grow"
  | "over"
  | "cleared";

export interface Volumes {
  master: number;
  music: number;
  effects: number;
}

/** All sound is generated with WebAudio; no audio files are loaded. */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private fxGain: GainNode | null = null;
  private volumes: Volumes = { master: 0.8, music: 0.35, effects: 0.8 };
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicRunning = false;

  setVolumes(volumes: Volumes): void {
    this.volumes = volumes;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    if (this.masterGain) this.masterGain.gain.value = this.volumes.master;
    if (this.musicGain) this.musicGain.gain.value = this.volumes.music * 0.5;
    if (this.fxGain) this.fxGain.gain.value = this.volumes.effects;
  }

  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return this.ctx;
    }
    try {
      const Ctor: typeof AudioContext =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.volumes.master;
      master.connect(ctx.destination);
      const music = ctx.createGain();
      music.gain.value = this.volumes.music * 0.5;
      music.connect(master);
      const fx = ctx.createGain();
      fx.gain.value = this.volumes.effects;
      fx.connect(master);
      this.ctx = ctx;
      this.masterGain = master;
      this.musicGain = music;
      this.fxGain = fx;
      return ctx;
    } catch {
      return null;
    }
  }

  private tone(
    freq: number,
    start: number,
    duration: number,
    type: OscillatorType,
    peak: number,
    target: GainNode | null,
    slideTo?: number,
  ): void {
    const ctx = this.ctx;
    if (!ctx || !target) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo !== undefined) osc.frequency.linearRampToValueAtTime(slideTo, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(target);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  play(name: SfxName): void {
    if (this.volumes.effects <= 0 || this.volumes.master <= 0) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + 0.005;
    const fx = this.fxGain;
    switch (name) {
      case "click":
        this.tone(520, now, 0.07, "triangle", 0.22, fx);
        break;
      case "correct":
        this.tone(660, now, 0.09, "triangle", 0.3, fx);
        this.tone(990, now + 0.09, 0.12, "triangle", 0.28, fx);
        break;
      case "grow":
        this.tone(880, now, 0.1, "sine", 0.26, fx);
        this.tone(1320, now + 0.1, 0.14, "sine", 0.22, fx);
        break;
      case "wrong":
        this.tone(180, now, 0.28, "sawtooth", 0.24, fx, 120);
        break;
      case "ginger":
        this.tone(420, now, 0.18, "sine", 0.24, fx, 780);
        break;
      case "scissors":
        this.tone(1200, now, 0.06, "square", 0.16, fx);
        this.tone(900, now + 0.07, 0.08, "square", 0.14, fx);
        break;
      case "over":
        this.tone(440, now, 0.16, "triangle", 0.3, fx);
        this.tone(330, now + 0.16, 0.18, "triangle", 0.28, fx);
        this.tone(220, now + 0.34, 0.34, "triangle", 0.26, fx);
        break;
      case "cleared":
        for (let i = 0; i < 5; i++) {
          this.tone(523 * Math.pow(2, i / 6), now + i * 0.11, 0.16, "triangle", 0.26, fx);
        }
        break;
    }
  }

  startMusic(): void {
    if (this.volumes.music <= 0 || this.volumes.master <= 0) return;
    if (this.musicRunning) return;
    const ctx = this.ensure();
    if (!ctx) return;
    this.musicRunning = true;
    this.musicStep = 0;
    const scale = [261.63, 329.63, 392.0, 440.0, 523.25, 440.0, 392.0, 329.63];
    const tick = () => {
      if (!this.musicRunning) return;
      const c = this.ctx;
      if (!c) return;
      const note = scale[this.musicStep % scale.length];
      this.musicStep++;
      this.tone(note, c.currentTime + 0.02, 0.34, "sine", 0.14, this.musicGain);
      if (this.musicStep % 4 === 0) {
        this.tone(note / 2, c.currentTime + 0.02, 0.5, "sine", 0.1, this.musicGain);
      }
    };
    tick();
    this.musicTimer = window.setInterval(tick, 430);
  }

  stopMusic(): void {
    this.musicRunning = false;
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

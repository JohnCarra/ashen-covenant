export type SoundId =
  | "ui_click"
  | "footstep"
  | "melee_hit"
  | "melee_swing"
  | "ranged_shoot"
  | "crit_hit"
  | "actor_death"
  | "spell_fire"
  | "spell_arcane"
  | "heal"
  | "shape"
  | "loot"
  | "level_up"
  | "turn_end"
  | "travel"
  | "door_open"
  | "door_locked"
  | "lever_pull"
  | "trap_detect"
  | "trap_disarm"
  | "trap_trigger"
  | "forge_craft"
  | "status_acid"
  | "status_stun"
  | "status_snare"
  | "enemy_alert"
  | "town_rest"
  | "train_skill"
  | "crime_alert"
  | "construct_level_up"
  | "construct_dismiss"
  | "leadership_success";

const MUTE_STORAGE_KEY = "ashen_covenant_sfx_muted_v1";

type AudioContextCtor = typeof AudioContext;

function readInitialMuted(): boolean {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return false;
    }
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(muted: boolean): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage errors (private mode, quotas, headless).
  }
}

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Zero-asset procedural Web Audio synthesizer for dark-fantasy retro CRPG SFX.
 * Lazily unlocks on first user gesture and safely no-ops in headless/test runtimes.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private unlocked = false;

  constructor() {
    this.muted = readInitialMuted();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    writeMuted(muted);
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setValueAtTime(
          muted ? 0 : 0.34,
          this.ctx.currentTime
        );
      } catch {
        // Ignore scheduling errors.
      }
    }
  }

  public toggleMute(): boolean {
    const next = !this.muted;
    this.setMuted(next);
    if (!next) {
      this.unlock();
      this.play("ui_click");
    }
    return next;
  }

  public unlock(): void {
    if (this.unlocked && this.ctx && this.ctx.state === "running") {
      return;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      return;
    }
    try {
      if (!this.ctx) {
        this.ctx = new Ctor();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.34;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => undefined);
      }
      this.unlocked = true;
    } catch {
      this.ctx = null;
      this.masterGain = null;
    }
  }

  public play(id: SoundId): void {
    if (this.muted) {
      return;
    }
    if (!this.ctx || !this.masterGain) {
      this.unlock();
    }
    const ctx = this.ctx;
    const out = this.masterGain;
    if (!ctx || !out || ctx.state === "closed") {
      return;
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }

    const now = ctx.currentTime;
    try {
      switch (id) {
        case "ui_click":
          this.synthUiClick(ctx, out, now);
          break;
        case "footstep":
          this.synthFootstep(ctx, out, now);
          break;
        case "melee_hit":
          this.synthMeleeHit(ctx, out, now);
          break;
        case "melee_swing":
          this.synthMeleeSwing(ctx, out, now);
          break;
        case "ranged_shoot":
          this.synthRangedShoot(ctx, out, now);
          break;
        case "crit_hit":
          this.synthCritHit(ctx, out, now);
          break;
        case "actor_death":
          this.synthActorDeath(ctx, out, now);
          break;
        case "spell_fire":
          this.synthSpellFire(ctx, out, now);
          break;
        case "spell_arcane":
          this.synthSpellArcane(ctx, out, now);
          break;
        case "heal":
          this.synthHeal(ctx, out, now);
          break;
        case "shape":
          this.synthShape(ctx, out, now);
          break;
        case "loot":
          this.synthLoot(ctx, out, now);
          break;
        case "level_up":
          this.synthLevelUp(ctx, out, now);
          break;
        case "turn_end":
        case "travel":
          this.synthFrameDrum(ctx, out, now, id === "travel" ? 1.15 : 1.0);
          break;
        case "door_open":
          this.synthDoorOpen(ctx, out, now);
          break;
        case "door_locked":
          this.synthDoorLocked(ctx, out, now);
          break;
        case "lever_pull":
          this.synthLeverPull(ctx, out, now);
          break;
        case "trap_detect":
          this.synthTrapDetect(ctx, out, now);
          break;
        case "trap_disarm":
          this.synthTrapDisarm(ctx, out, now);
          break;
        case "trap_trigger":
          this.synthTrapTrigger(ctx, out, now);
          break;
        case "forge_craft":
          this.synthForgeCraft(ctx, out, now);
          break;
        case "status_acid":
          this.synthStatusAcid(ctx, out, now);
          break;
        case "status_stun":
          this.synthStatusStun(ctx, out, now);
          break;
        case "status_snare":
          this.synthStatusSnare(ctx, out, now);
          break;
        case "enemy_alert":
          this.synthEnemyAlert(ctx, out, now);
          break;
        case "town_rest":
          this.synthTownRest(ctx, out, now);
          break;
        case "train_skill":
          this.synthTrainSkill(ctx, out, now);
          break;
        case "crime_alert":
          this.synthCrimeAlert(ctx, out, now);
          break;
        case "construct_level_up":
          this.synthConstructLevelUp(ctx, out, now);
          break;
        case "construct_dismiss":
          this.synthConstructDismiss(ctx, out, now);
          break;
        case "leadership_success":
          this.synthLeadershipSuccess(ctx, out, now);
          break;
      }
    } catch {
      // Safe no-op on any Web Audio driver quirk.
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.max(1, Math.floor(ctx.sampleRate * 0.45));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic-feeling gritty noise burst
    let seed = 0x51a7b3d;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(
    ctx: AudioContext,
    out: AudioNode,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        startTime + duration
      );
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private noiseBurst(
    ctx: AudioContext,
    out: AudioNode,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    q: number,
    startTime: number,
    duration: number,
    peakGain: number
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, startFreq), startTime);
    if (endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, endFreq),
        startTime + duration
      );
    }
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  private synthUiClick(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 760, 420, now, 0.045, 0.14);
  }

  private synthFootstep(ctx: AudioContext, out: AudioNode, now: number): void {
    const pitchJitter = 0.92 + ((now * 97) % 1) * 0.16;
    this.noiseBurst(
      ctx,
      out,
      "lowpass",
      520 * pitchJitter,
      200 * pitchJitter,
      1.8,
      now,
      0.06,
      0.16
    );
    this.tone(ctx, out, "sine", 130 * pitchJitter, 68, now, 0.05, 0.1);
  }

  private synthMeleeHit(ctx: AudioContext, out: AudioNode, now: number): void {
    // Low punch + metallic clang
    this.tone(ctx, out, "triangle", 170, 52, now, 0.13, 0.34);
    this.tone(ctx, out, "square", 640, 290, now, 0.065, 0.1);
    this.noiseBurst(ctx, out, "bandpass", 1500, 650, 2.2, now, 0.09, 0.22);
  }

  private synthMeleeSwing(ctx: AudioContext, out: AudioNode, now: number): void {
    // Crisp weapon whoosh on lunge
    this.noiseBurst(ctx, out, "bandpass", 920, 340, 1.5, now, 0.085, 0.16);
    this.tone(ctx, out, "triangle", 260, 110, now, 0.07, 0.08);
  }

  private synthRangedShoot(ctx: AudioContext, out: AudioNode, now: number): void {
    // Taut crossbow string twang + bolt zip
    this.tone(ctx, out, "triangle", 520, 180, now, 0.09, 0.18);
    this.noiseBurst(ctx, out, "highpass", 2200, 900, 1.4, now, 0.065, 0.16);
  }

  private synthCritHit(ctx: AudioContext, out: AudioNode, now: number): void {
    // Heavy steel crunch + resonant accent chime
    this.tone(ctx, out, "triangle", 145, 42, now, 0.18, 0.4);
    this.tone(ctx, out, "square", 880, 440, now, 0.1, 0.14);
    this.noiseBurst(ctx, out, "bandpass", 1900, 520, 2.0, now, 0.13, 0.28);
  }

  private synthActorDeath(ctx: AudioContext, out: AudioNode, now: number): void {
    // Low descending collapse thud
    this.tone(ctx, out, "sine", 140, 46, now, 0.24, 0.28);
    this.noiseBurst(ctx, out, "lowpass", 460, 140, 1.2, now + 0.04, 0.16, 0.16);
  }

  private synthSpellFire(ctx: AudioContext, out: AudioNode, now: number): void {
    // Filtered whoosh + cinder crackle
    this.noiseBurst(ctx, out, "bandpass", 1400, 260, 1.4, now, 0.28, 0.28);
    this.tone(ctx, out, "sawtooth", 240, 95, now, 0.2, 0.1);
    this.noiseBurst(ctx, out, "highpass", 2400, 1200, 1.0, now + 0.05, 0.14, 0.11);
  }

  private synthSpellArcane(ctx: AudioContext, out: AudioNode, now: number): void {
    // Resonant dark chime shimmer
    this.tone(ctx, out, "sine", 494, 587, now, 0.24, 0.16);
    this.tone(ctx, out, "triangle", 740, 988, now + 0.04, 0.22, 0.12);
    this.tone(ctx, out, "sine", 1175, 880, now + 0.08, 0.26, 0.08);
  }

  private synthHeal(ctx: AudioContext, out: AudioNode, now: number): void {
    // Warm ascending harmonic triad (D major)
    const notes = [293.66, 369.99, 440.0, 587.33];
    notes.forEach((freq, i) => {
      this.tone(ctx, out, "sine", freq, freq * 1.005, now + i * 0.06, 0.26, 0.14);
    });
  }

  private synthShape(ctx: AudioContext, out: AudioNode, now: number): void {
    // Deep resonant hum + bright binding spark
    this.tone(ctx, out, "sawtooth", 82, 110, now, 0.36, 0.16);
    this.tone(ctx, out, "triangle", 164, 220, now, 0.34, 0.12);
    this.tone(ctx, out, "sine", 660, 1046, now + 0.14, 0.2, 0.14);
  }

  private synthLoot(ctx: AudioContext, out: AudioNode, now: number): void {
    // Crisp coin/latch chime
    this.tone(ctx, out, "triangle", 987.77, 987.77, now, 0.09, 0.17);
    this.tone(ctx, out, "sine", 1318.51, 1318.51, now + 0.065, 0.22, 0.18);
  }

  private synthLevelUp(ctx: AudioContext, out: AudioNode, now: number): void {
    // Medieval brass/bell fanfare
    const chord = [
      { freq: 293.66, t: 0.0, d: 0.16 },
      { freq: 369.99, t: 0.11, d: 0.16 },
      { freq: 440.0, t: 0.22, d: 0.18 },
      { freq: 587.33, t: 0.34, d: 0.42 },
    ];
    for (const note of chord) {
      this.tone(ctx, out, "triangle", note.freq, note.freq, now + note.t, note.d, 0.17);
      this.tone(ctx, out, "sine", note.freq * 2, note.freq * 2, now + note.t, note.d * 0.85, 0.07);
    }
  }

  private synthFrameDrum(
    ctx: AudioContext,
    out: AudioNode,
    now: number,
    scale: number
  ): void {
    this.tone(ctx, out, "sine", 118, 46, now, 0.22 * scale, 0.32);
    this.noiseBurst(ctx, out, "lowpass", 340, 120, 1.2, now, 0.1 * scale, 0.14);
  }

  private synthDoorOpen(ctx: AudioContext, out: AudioNode, now: number): void {
    // Heavy iron gate / stone grind + solid latch release
    this.noiseBurst(ctx, out, "bandpass", 420, 190, 2.0, now, 0.28, 0.22);
    this.tone(ctx, out, "sawtooth", 110, 74, now, 0.26, 0.12);
    this.tone(ctx, out, "triangle", 540, 320, now + 0.04, 0.07, 0.11);
  }

  private synthDoorLocked(ctx: AudioContext, out: AudioNode, now: number): void {
    // Double dull iron latch rattle
    this.tone(ctx, out, "square", 210, 145, now, 0.055, 0.12);
    this.noiseBurst(ctx, out, "bandpass", 920, 520, 2.8, now, 0.05, 0.14);
    this.tone(ctx, out, "square", 190, 130, now + 0.085, 0.06, 0.12);
    this.noiseBurst(ctx, out, "bandpass", 840, 480, 2.8, now + 0.085, 0.05, 0.14);
  }

  private synthLeverPull(ctx: AudioContext, out: AudioNode, now: number): void {
    // Mechanical iron ratchet click + heavy lock throw
    this.tone(ctx, out, "triangle", 420, 680, now, 0.055, 0.15);
    this.noiseBurst(ctx, out, "bandpass", 1100, 380, 2.2, now + 0.04, 0.11, 0.18);
    this.tone(ctx, out, "sine", 140, 62, now + 0.08, 0.14, 0.24);
  }

  private synthTrapDetect(ctx: AudioContext, out: AudioNode, now: number): void {
    // Crisp cautionary glint chime
    this.tone(ctx, out, "sine", 880, 1174.66, now, 0.09, 0.13);
    this.tone(ctx, out, "triangle", 1318.51, 1318.51, now + 0.07, 0.14, 0.11);
  }

  private synthTrapDisarm(ctx: AudioContext, out: AudioNode, now: number): void {
    // Precision spring click + relieved soft chime
    this.tone(ctx, out, "triangle", 940, 520, now, 0.05, 0.13);
    this.tone(ctx, out, "sine", 587.33, 880, now + 0.06, 0.16, 0.14);
  }

  private synthTrapTrigger(ctx: AudioContext, out: AudioNode, now: number): void {
    // Sharp snap + explosive blast crunch
    this.tone(ctx, out, "sawtooth", 260, 54, now, 0.24, 0.28);
    this.tone(ctx, out, "square", 720, 190, now, 0.09, 0.15);
    this.noiseBurst(ctx, out, "bandpass", 1800, 240, 1.3, now, 0.28, 0.34);
  }

  private synthForgeCraft(ctx: AudioContext, out: AudioNode, now: number): void {
    // Ringing hammer-on-anvil strike + brief quench steam hiss
    this.tone(ctx, out, "triangle", 1046.5, 987.77, now, 0.26, 0.22);
    this.tone(ctx, out, "sine", 2093, 1975.5, now, 0.22, 0.12);
    this.tone(ctx, out, "square", 523.25, 392, now, 0.08, 0.1);
    this.noiseBurst(ctx, out, "highpass", 2400, 900, 1.4, now + 0.1, 0.18, 0.15);
  }

  private synthStatusAcid(ctx: AudioContext, out: AudioNode, now: number): void {
    // Caustic bubbling hiss + descending corrosive sizzle
    this.noiseBurst(ctx, out, "bandpass", 2200, 820, 2.4, now, 0.24, 0.22);
    this.tone(ctx, out, "sawtooth", 340, 140, now + 0.03, 0.18, 0.1);
  }

  private synthStatusStun(ctx: AudioContext, out: AudioNode, now: number): void {
    // Heavy percussive shock thud + disorienting metallic ring
    this.tone(ctx, out, "triangle", 190, 62, now, 0.16, 0.3);
    this.tone(ctx, out, "sine", 780, 620, now + 0.03, 0.26, 0.14);
    this.tone(ctx, out, "sine", 830, 660, now + 0.05, 0.24, 0.11);
  }

  private synthStatusSnare(ctx: AudioContext, out: AudioNode, now: number): void {
    // Iron jaw / chain cinch snap
    this.tone(ctx, out, "square", 520, 180, now, 0.07, 0.18);
    this.noiseBurst(ctx, out, "bandpass", 1700, 740, 3.0, now + 0.02, 0.12, 0.2);
  }

  private synthEnemyAlert(ctx: AudioContext, out: AudioNode, now: number): void {
    // Crisp two-tone patrol warning sting
    this.tone(ctx, out, "triangle", 523.25, 523.25, now, 0.09, 0.2);
    this.tone(ctx, out, "sawtooth", 783.99, 740, now + 0.085, 0.16, 0.18);
  }

  private synthTownRest(ctx: AudioContext, out: AudioNode, now: number): void {
    // Warm sunlit hearth chord (gentle harp-like ascending fifth + octave)
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, i) => {
      this.tone(ctx, out, "sine", freq, freq, now + i * 0.075, 0.34, 0.13);
      this.tone(ctx, out, "triangle", freq * 2, freq * 2, now + i * 0.075, 0.22, 0.045);
    });
  }

  private synthTrainSkill(ctx: AudioContext, out: AudioNode, now: number): void {
    // Crisp martial-scholarly mastery chime
    this.tone(ctx, out, "triangle", 440.0, 440.0, now, 0.12, 0.16);
    this.tone(ctx, out, "triangle", 554.37, 554.37, now + 0.08, 0.14, 0.16);
    this.tone(ctx, out, "sine", 659.25, 880.0, now + 0.16, 0.28, 0.18);
    this.tone(ctx, out, "sine", 1318.51, 1318.51, now + 0.2, 0.22, 0.08);
  }

  private synthCrimeAlert(ctx: AudioContext, out: AudioNode, now: number): void {
    // Urgent town-watch alarm horn double-blast
    this.tone(ctx, out, "sawtooth", 311.13, 293.66, now, 0.18, 0.22);
    this.tone(ctx, out, "square", 622.25, 587.33, now, 0.16, 0.11);
    this.tone(ctx, out, "sawtooth", 277.18, 233.08, now + 0.2, 0.26, 0.24);
    this.noiseBurst(ctx, out, "bandpass", 1200, 480, 2.0, now + 0.18, 0.18, 0.14);
  }

  private synthConstructLevelUp(
    ctx: AudioContext,
    out: AudioNode,
    now: number
  ): void {
    // Crystalline forge resonance + ascending arcane chime
    const notes = [329.63, 440.0, 554.37, 659.25];
    notes.forEach((freq, i) => {
      this.tone(ctx, out, "triangle", freq, freq * 1.01, now + i * 0.075, 0.24, 0.15);
      this.tone(ctx, out, "sine", freq * 2, freq * 2, now + i * 0.075, 0.2, 0.065);
    });
  }

  private synthConstructDismiss(
    ctx: AudioContext,
    out: AudioNode,
    now: number
  ): void {
    // Descending ethereal dissolution chime + soft Soul-Breath reclaim whoosh
    this.tone(ctx, out, "sine", 587.33, 293.66, now, 0.26, 0.15);
    this.tone(ctx, out, "triangle", 440.0, 220.0, now + 0.05, 0.24, 0.11);
    this.noiseBurst(ctx, out, "bandpass", 1400, 380, 1.8, now + 0.02, 0.22, 0.13);
  }

  private synthLeadershipSuccess(
    ctx: AudioContext,
    out: AudioNode,
    now: number
  ): void {
    // Commanding noble brass-bell triad (confident authority chord)
    this.tone(ctx, out, "triangle", 261.63, 261.63, now, 0.22, 0.18);
    this.tone(ctx, out, "triangle", 392.0, 392.0, now + 0.07, 0.24, 0.18);
    this.tone(ctx, out, "sine", 523.25, 523.25, now + 0.15, 0.34, 0.19);
    this.tone(ctx, out, "sine", 783.99, 783.99, now + 0.15, 0.28, 0.08);
  }
}

export const soundEngine = new SoundEngine();

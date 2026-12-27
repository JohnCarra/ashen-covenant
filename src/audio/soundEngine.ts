import rawAudioManifest from "../../data/audio.json";
import {
  DEFAULT_AUDIO_VOLUMES,
  clampVolume,
  computeJitterMultiplier,
  createAudioManifest,
  selectVariantIndex,
  type AudioFilterType,
  type AudioManifest,
  type AudioVolumeSettings,
} from "./audioManifest";

export type SoundId =
  | "ui_click"
  | "footstep"
  | "melee_hit"
  | "melee_swing"
  | "ranged_shoot"
  | "crossbow_fire"
  | "crossbow_hit"
  | "crossbow_armor_hit"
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
const AUDIO_SETTINGS_STORAGE_KEY = "ashen_covenant_audio_settings_v1";
const PROCEDURAL_FALLBACK_GAIN = 0.42;

type AudioContextCtor = typeof AudioContext;

interface ActiveAmbienceHandle {
  readonly file: string;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
  readonly baseVolume: number;
}

const DEFAULT_MANIFEST: AudioManifest = createAudioManifest(rawAudioManifest);

function resolveAudioUrl(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, "");
  const base =
    typeof import.meta !== "undefined" &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === "string"
      ? import.meta.env.BASE_URL
      : "/";
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  return `${normalizedBase}${clean}`;
}

function readInitialAudioSettings(): AudioVolumeSettings {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return { ...DEFAULT_AUDIO_VOLUMES };
    }
    const legacyMuted = window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
    const raw = window.localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_AUDIO_VOLUMES,
        muted: legacyMuted,
      };
    }
    const parsed = JSON.parse(raw) as Partial<AudioVolumeSettings>;
    return {
      master: clampVolume(Number(parsed.master), DEFAULT_AUDIO_VOLUMES.master),
      sfx: clampVolume(Number(parsed.sfx), DEFAULT_AUDIO_VOLUMES.sfx),
      ambience: clampVolume(
        Number(parsed.ambience),
        DEFAULT_AUDIO_VOLUMES.ambience
      ),
      muted: typeof parsed.muted === "boolean" ? parsed.muted : legacyMuted,
    };
  } catch {
    return { ...DEFAULT_AUDIO_VOLUMES };
  }
}

function writeAudioSettings(settings: AudioVolumeSettings): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return;
    }
    window.localStorage.setItem(
      AUDIO_SETTINGS_STORAGE_KEY,
      JSON.stringify(settings)
    );
    window.localStorage.setItem(MUTE_STORAGE_KEY, settings.muted ? "1" : "0");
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
 * File-backed Web Audio engine driven by `data/audio.json`, with multi-variant
 * selection, subtle pitch/gain jitter, smooth zone ambience crossfading,
 * persisted Master/SFX/Ambience volumes, and seamless procedural synth fallback
 * for unmapped or still-decoding cues. Safely no-ops in headless/test runtimes.
 */
export class SoundEngine {
  private readonly manifest: AudioManifest;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private proceduralGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly bufferCache = new Map<string, AudioBuffer>();
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>();
  private readonly lastVariantByCue = new Map<string, number>();
  private activeAmbience: ActiveAmbienceHandle | null = null;
  private desiredAmbienceZoneId: string | null = null;
  private ambienceTransitionSeq = 0;
  private preloadedCatalog = false;
  private volumes: AudioVolumeSettings;
  private unlocked = false;

  constructor(manifest: AudioManifest = DEFAULT_MANIFEST) {
    this.manifest = manifest;
    this.volumes = readInitialAudioSettings();
  }

  public getManifest(): AudioManifest {
    return this.manifest;
  }

  public hasFileCue(id: SoundId): boolean {
    const cue = this.manifest.sfx[id];
    return Boolean(cue && cue.files.length > 0);
  }

  public getZoneAmbiencePath(zoneId: string): string | null {
    return this.manifest.ambience[zoneId]?.file ?? null;
  }

  public getCurrentAmbienceZoneId(): string | null {
    return this.desiredAmbienceZoneId;
  }

  public getVolumes(): AudioVolumeSettings {
    return { ...this.volumes };
  }

  public isMuted(): boolean {
    return this.volumes.muted;
  }

  public setMuted(muted: boolean): void {
    this.volumes = { ...this.volumes, muted };
    writeAudioSettings(this.volumes);
    this.applyGainValues();
  }

  public setMasterVolume(value: number): void {
    const master = clampVolume(value, this.volumes.master);
    this.volumes = { ...this.volumes, master };
    writeAudioSettings(this.volumes);
    this.applyGainValues();
  }

  public setSfxVolume(value: number): void {
    const sfx = clampVolume(value, this.volumes.sfx);
    this.volumes = { ...this.volumes, sfx };
    writeAudioSettings(this.volumes);
    this.applyGainValues();
  }

  public setAmbienceVolume(value: number): void {
    const ambience = clampVolume(value, this.volumes.ambience);
    this.volumes = { ...this.volumes, ambience };
    writeAudioSettings(this.volumes);
    this.applyGainValues();
  }

  public toggleMute(): boolean {
    const next = !this.volumes.muted;
    this.setMuted(next);
    if (!next) {
      this.unlock();
      this.play("ui_click");
    }
    return next;
  }

  public unlock(): void {
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      return;
    }
    try {
      if (!this.ctx) {
        this.ctx = new Ctor();
        this.masterGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();
        this.ambienceGain = this.ctx.createGain();
        this.proceduralGain = this.ctx.createGain();

        this.proceduralGain.gain.value = PROCEDURAL_FALLBACK_GAIN;
        this.proceduralGain.connect(this.sfxGain);
        this.sfxGain.connect(this.masterGain);
        this.ambienceGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.applyGainValues();
      }
      if (this.ctx.state === "suspended") {
        void this.ctx
          .resume()
          .then(() => {
            if (this.desiredAmbienceZoneId && !this.activeAmbience) {
              void this.transitionAmbience(this.desiredAmbienceZoneId);
            }
          })
          .catch(() => undefined);
      } else if (this.desiredAmbienceZoneId && !this.activeAmbience) {
        void this.transitionAmbience(this.desiredAmbienceZoneId);
      }
      this.unlocked = true;
      if (!this.preloadedCatalog) {
        this.preloadedCatalog = true;
        this.warmCommonSfx();
      }
    } catch {
      this.ctx = null;
      this.masterGain = null;
      this.sfxGain = null;
      this.ambienceGain = null;
      this.proceduralGain = null;
    }
  }

  public setZoneAmbience(zoneId: string | null): void {
    this.desiredAmbienceZoneId = zoneId;
    if (!this.ctx || !this.ambienceGain || this.ctx.state === "closed") {
      return;
    }
    void this.transitionAmbience(zoneId);
  }

  public stopAmbience(fadeMs = 450): void {
    this.desiredAmbienceZoneId = null;
    this.ambienceTransitionSeq += 1;
    this.fadeOutActiveAmbience(fadeMs);
  }

  public play(id: SoundId): void {
    if (this.volumes.muted || this.volumes.master <= 0 || this.volumes.sfx <= 0) {
      return;
    }
    if (!this.ctx || !this.sfxGain || !this.proceduralGain) {
      this.unlock();
    }
    const ctx = this.ctx;
    const sfxOut = this.sfxGain;
    const procOut = this.proceduralGain;
    if (!ctx || !sfxOut || !procOut || ctx.state === "closed") {
      return;
    }
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }

    const cue = this.manifest.sfx[id];
    if (cue && cue.files.length > 0) {
      const idx = selectVariantIndex(
        cue.files.length,
        this.lastVariantByCue.get(id),
        Math.random()
      );
      this.lastVariantByCue.set(id, idx);
      const chosenFile = cue.files[idx];
      let buffer = this.bufferCache.get(chosenFile);
      if (!buffer) {
        void this.loadAudioBuffer(chosenFile);
        for (const fallbackFile of cue.files) {
          const cached = this.bufferCache.get(fallbackFile);
          if (cached) {
            buffer = cached;
            break;
          }
        }
      }
      if (buffer) {
        this.playDecodedSfx(ctx, sfxOut, buffer, {
          volume: cue.volume,
          pitchJitter: cue.pitchJitter,
          gainJitter: cue.gainJitter,
          playbackRate: cue.playbackRate,
          filterType: cue.filterType,
          filterFreq: cue.filterFreq,
          filterQ: cue.filterQ,
        });
        return;
      }
    }

    // Graceful procedural fallback for unmapped cues or cold-cache first shot
    this.playProceduralFallback(id, ctx, procOut);
  }

  private applyGainValues(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambienceGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const masterVal = this.volumes.muted ? 0 : this.volumes.master;
    try {
      this.masterGain.gain.setTargetAtTime(masterVal, now, 0.02);
      this.sfxGain.gain.setTargetAtTime(this.volumes.sfx, now, 0.02);
      this.ambienceGain.gain.setTargetAtTime(this.volumes.ambience, now, 0.03);
    } catch {
      try {
        this.masterGain.gain.setValueAtTime(masterVal, now);
        this.sfxGain.gain.setValueAtTime(this.volumes.sfx, now);
        this.ambienceGain.gain.setValueAtTime(this.volumes.ambience, now);
      } catch {
        // Ignore scheduling errors.
      }
    }
  }

  private warmCommonSfx(): void {
    const priorityCues: readonly SoundId[] = [
      "ui_click",
      "footstep",
      "melee_swing",
      "melee_hit",
      "ranged_shoot",
      "crossbow_fire",
      "crossbow_hit",
      "crossbow_armor_hit",
      "spell_fire",
      "spell_arcane",
      "door_open",
      "loot",
    ];
    for (const cueId of priorityCues) {
      const cue = this.manifest.sfx[cueId];
      if (!cue) continue;
      for (const file of cue.files) {
        void this.loadAudioBuffer(file);
      }
    }
  }

  private async loadAudioBuffer(relativePath: string): Promise<AudioBuffer | null> {
    const existing = this.bufferCache.get(relativePath);
    if (existing) {
      return existing;
    }
    const pending = this.pendingLoads.get(relativePath);
    if (pending) {
      return pending;
    }
    const ctx = this.ctx;
    if (!ctx || typeof fetch !== "function") {
      return null;
    }

    const promise = (async () => {
      try {
        const response = await fetch(resolveAudioUrl(relativePath));
        if (!response.ok) {
          return null;
        }
        const rawBytes = await response.arrayBuffer();
        const decoded = await ctx.decodeAudioData(rawBytes);
        this.bufferCache.set(relativePath, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.pendingLoads.delete(relativePath);
      }
    })();

    this.pendingLoads.set(relativePath, promise);
    return promise;
  }

  private playDecodedSfx(
    ctx: AudioContext,
    out: GainNode,
    buffer: AudioBuffer,
    options: {
      readonly volume: number;
      readonly pitchJitter: number;
      readonly gainJitter: number;
      readonly playbackRate?: number;
      readonly filterType?: AudioFilterType;
      readonly filterFreq?: number;
      readonly filterQ?: number;
    }
  ): void {
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const baseRate = options.playbackRate ?? 1;
      src.playbackRate.value =
        baseRate * computeJitterMultiplier(options.pitchJitter, Math.random());

      const shotGain = ctx.createGain();
      shotGain.gain.value = Math.max(
        0,
        options.volume * computeJitterMultiplier(options.gainJitter, Math.random())
      );

      if (options.filterType && options.filterFreq && typeof ctx.createBiquadFilter === "function") {
        const filter = ctx.createBiquadFilter();
        filter.type = options.filterType;
        filter.frequency.value = options.filterFreq;
        filter.Q.value = options.filterQ ?? 1;
        src.connect(filter);
        filter.connect(shotGain);
      } else {
        src.connect(shotGain);
      }

      shotGain.connect(out);
      src.start(ctx.currentTime);
    } catch {
      // Safe no-op on Web Audio driver quirk.
    }
  }

  private fadeOutActiveAmbience(fadeMs: number): void {
    const active = this.activeAmbience;
    this.activeAmbience = null;
    if (!active || !this.ctx) {
      return;
    }
    const now = this.ctx.currentTime;
    const fadeSec = Math.max(0.05, fadeMs / 1000);
    try {
      active.gain.gain.cancelScheduledValues(now);
      active.gain.gain.setValueAtTime(
        Math.max(0.0001, active.gain.gain.value),
        now
      );
      active.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      active.source.stop(now + fadeSec + 0.05);
    } catch {
      try {
        active.source.stop();
      } catch {
        // Ignore already-stopped source.
      }
    }
  }

  private async transitionAmbience(zoneId: string | null): Promise<void> {
    const seq = ++this.ambienceTransitionSeq;
    const fadeMs =
      (zoneId ? this.manifest.ambience[zoneId]?.crossfadeMs : undefined) ??
      this.manifest.defaultCrossfadeMs;

    if (!zoneId) {
      this.fadeOutActiveAmbience(fadeMs);
      return;
    }

    const entry = this.manifest.ambience[zoneId];
    if (!entry) {
      this.fadeOutActiveAmbience(fadeMs);
      return;
    }

    // Seamless continuation if the neighboring zone shares the exact same bed
    if (this.activeAmbience && this.activeAmbience.file === entry.file) {
      if (this.ctx) {
        const now = this.ctx.currentTime;
        try {
          this.activeAmbience.gain.gain.cancelScheduledValues(now);
          this.activeAmbience.gain.gain.setTargetAtTime(entry.volume, now, 0.25);
        } catch {
          // Ignore scheduling quirks.
        }
      }
      return;
    }

    const buffer = await this.loadAudioBuffer(entry.file);
    if (seq !== this.ambienceTransitionSeq) {
      return;
    }
    const ctx = this.ctx;
    const ambOut = this.ambienceGain;
    if (!buffer || !ctx || !ambOut || ctx.state === "closed") {
      return;
    }

    this.fadeOutActiveAmbience(fadeMs);

    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = entry.loop;

      const gain = ctx.createGain();
      const now = ctx.currentTime;
      const fadeSec = Math.max(0.05, fadeMs / 1000);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(Math.max(0.0001, entry.volume), now + fadeSec);

      source.connect(gain);
      gain.connect(ambOut);
      source.start(now);

      this.activeAmbience = {
        file: entry.file,
        source,
        gain,
        baseVolume: entry.volume,
      };
    } catch {
      // Safe no-op if browser blocks playback prior to gesture.
    }
  }

  private playProceduralFallback(
    id: SoundId,
    ctx: AudioContext,
    out: AudioNode
  ): void {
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
        case "crossbow_fire":
          this.synthCrossbowFire(ctx, out, now);
          break;
        case "crossbow_hit":
          this.synthCrossbowHit(ctx, out, now);
          break;
        case "crossbow_armor_hit":
          this.synthCrossbowArmorHit(ctx, out, now);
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
    gain.gain.linearRampToValueAtTime(
      peakGain,
      startTime + Math.min(0.015, duration * 0.25)
    );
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
    this.tone(ctx, out, "triangle", 170, 52, now, 0.13, 0.34);
    this.tone(ctx, out, "square", 640, 290, now, 0.065, 0.1);
    this.noiseBurst(ctx, out, "bandpass", 1500, 650, 2.2, now, 0.09, 0.22);
  }

  private synthMeleeSwing(ctx: AudioContext, out: AudioNode, now: number): void {
    this.noiseBurst(ctx, out, "bandpass", 920, 340, 1.5, now, 0.085, 0.16);
    this.tone(ctx, out, "triangle", 260, 110, now, 0.07, 0.08);
  }

  private synthCrossbowFire(ctx: AudioContext, out: AudioNode, now: number): void {
    // Dry mechanical latch click + taut bowstring release snap
    this.noiseBurst(ctx, out, "bandpass", 2400, 1200, 1.8, now, 0.038, 0.22);
    this.tone(ctx, out, "triangle", 360, 140, now + 0.008, 0.055, 0.16);
  }

  private synthCrossbowHit(ctx: AudioContext, out: AudioNode, now: number): void {
    // Tight, dry piercing thud (no hollow wood knock or ringing sword clang)
    this.tone(ctx, out, "sine", 190, 68, now, 0.075, 0.3);
    this.noiseBurst(ctx, out, "lowpass", 1800, 520, 1.1, now, 0.055, 0.2);
  }

  private synthCrossbowArmorHit(ctx: AudioContext, out: AudioNode, now: number): void {
    // Short crisp metallic deflect / glancing ricochet
    this.tone(ctx, out, "triangle", 1320, 740, now, 0.055, 0.14);
    this.noiseBurst(ctx, out, "highpass", 2200, 1100, 1.6, now, 0.045, 0.18);
  }

  private synthCritHit(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 145, 42, now, 0.18, 0.4);
    this.tone(ctx, out, "square", 880, 440, now, 0.1, 0.14);
    this.noiseBurst(ctx, out, "bandpass", 1900, 520, 2.0, now, 0.13, 0.28);
  }

  private synthActorDeath(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "sine", 140, 46, now, 0.24, 0.28);
    this.noiseBurst(ctx, out, "lowpass", 460, 140, 1.2, now + 0.04, 0.16, 0.16);
  }

  private synthSpellFire(ctx: AudioContext, out: AudioNode, now: number): void {
    this.noiseBurst(ctx, out, "bandpass", 1400, 260, 1.4, now, 0.28, 0.28);
    this.tone(ctx, out, "sawtooth", 240, 95, now, 0.2, 0.1);
    this.noiseBurst(ctx, out, "highpass", 2400, 1200, 1.0, now + 0.05, 0.14, 0.11);
  }

  private synthSpellArcane(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "sine", 494, 587, now, 0.24, 0.16);
    this.tone(ctx, out, "triangle", 740, 988, now + 0.04, 0.22, 0.12);
    this.tone(ctx, out, "sine", 1175, 880, now + 0.08, 0.26, 0.08);
  }

  private synthHeal(ctx: AudioContext, out: AudioNode, now: number): void {
    const notes = [293.66, 369.99, 440.0, 587.33];
    notes.forEach((freq, i) => {
      this.tone(ctx, out, "sine", freq, freq * 1.005, now + i * 0.06, 0.26, 0.14);
    });
  }

  private synthShape(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "sawtooth", 82, 110, now, 0.36, 0.16);
    this.tone(ctx, out, "triangle", 164, 220, now, 0.34, 0.12);
    this.tone(ctx, out, "sine", 660, 1046, now + 0.14, 0.2, 0.14);
  }

  private synthLoot(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 987.77, 987.77, now, 0.09, 0.17);
    this.tone(ctx, out, "sine", 1318.51, 1318.51, now + 0.065, 0.22, 0.18);
  }

  private synthLevelUp(ctx: AudioContext, out: AudioNode, now: number): void {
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
    this.noiseBurst(ctx, out, "bandpass", 420, 190, 2.0, now, 0.28, 0.22);
    this.tone(ctx, out, "sawtooth", 110, 74, now, 0.26, 0.12);
    this.tone(ctx, out, "triangle", 540, 320, now + 0.04, 0.07, 0.11);
  }

  private synthDoorLocked(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "square", 210, 145, now, 0.055, 0.12);
    this.noiseBurst(ctx, out, "bandpass", 920, 520, 2.8, now, 0.05, 0.14);
    this.tone(ctx, out, "square", 190, 130, now + 0.085, 0.06, 0.12);
    this.noiseBurst(ctx, out, "bandpass", 840, 480, 2.8, now + 0.085, 0.05, 0.14);
  }

  private synthLeverPull(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 420, 680, now, 0.055, 0.15);
    this.noiseBurst(ctx, out, "bandpass", 1100, 380, 2.2, now + 0.04, 0.11, 0.18);
    this.tone(ctx, out, "sine", 140, 62, now + 0.08, 0.14, 0.24);
  }

  private synthTrapDetect(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "sine", 880, 1174.66, now, 0.09, 0.13);
    this.tone(ctx, out, "triangle", 1318.51, 1318.51, now + 0.07, 0.14, 0.11);
  }

  private synthTrapDisarm(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 940, 520, now, 0.05, 0.13);
    this.tone(ctx, out, "sine", 587.33, 880, now + 0.06, 0.16, 0.14);
  }

  private synthTrapTrigger(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "sawtooth", 260, 54, now, 0.24, 0.28);
    this.tone(ctx, out, "square", 720, 190, now, 0.09, 0.15);
    this.noiseBurst(ctx, out, "bandpass", 1800, 240, 1.3, now, 0.28, 0.34);
  }

  private synthForgeCraft(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 1046.5, 987.77, now, 0.26, 0.22);
    this.tone(ctx, out, "sine", 2093, 1975.5, now, 0.22, 0.12);
    this.tone(ctx, out, "square", 523.25, 392, now, 0.08, 0.1);
    this.noiseBurst(ctx, out, "highpass", 2400, 900, 1.4, now + 0.1, 0.18, 0.15);
  }

  private synthStatusAcid(ctx: AudioContext, out: AudioNode, now: number): void {
    this.noiseBurst(ctx, out, "bandpass", 2200, 820, 2.4, now, 0.24, 0.22);
    this.tone(ctx, out, "sawtooth", 340, 140, now + 0.03, 0.18, 0.1);
  }

  private synthStatusStun(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 190, 62, now, 0.16, 0.3);
    this.tone(ctx, out, "sine", 780, 620, now + 0.03, 0.26, 0.14);
    this.tone(ctx, out, "sine", 830, 660, now + 0.05, 0.24, 0.11);
  }

  private synthStatusSnare(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "square", 520, 180, now, 0.07, 0.18);
    this.noiseBurst(ctx, out, "bandpass", 1700, 740, 3.0, now + 0.02, 0.12, 0.2);
  }

  private synthEnemyAlert(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 523.25, 523.25, now, 0.09, 0.2);
    this.tone(ctx, out, "sawtooth", 783.99, 740, now + 0.085, 0.16, 0.18);
  }

  private synthTownRest(ctx: AudioContext, out: AudioNode, now: number): void {
    const notes = [261.63, 329.63, 392.0, 523.25];
    notes.forEach((freq, i) => {
      this.tone(ctx, out, "sine", freq, freq, now + i * 0.075, 0.34, 0.13);
      this.tone(ctx, out, "triangle", freq * 2, freq * 2, now + i * 0.075, 0.22, 0.045);
    });
  }

  private synthTrainSkill(ctx: AudioContext, out: AudioNode, now: number): void {
    this.tone(ctx, out, "triangle", 440.0, 440.0, now, 0.12, 0.16);
    this.tone(ctx, out, "triangle", 554.37, 554.37, now + 0.08, 0.14, 0.16);
    this.tone(ctx, out, "sine", 659.25, 880.0, now + 0.16, 0.28, 0.18);
    this.tone(ctx, out, "sine", 1318.51, 1318.51, now + 0.2, 0.22, 0.08);
  }

  private synthCrimeAlert(ctx: AudioContext, out: AudioNode, now: number): void {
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
    this.tone(ctx, out, "sine", 587.33, 293.66, now, 0.26, 0.15);
    this.tone(ctx, out, "triangle", 440.0, 220.0, now + 0.05, 0.24, 0.11);
    this.noiseBurst(ctx, out, "bandpass", 1400, 380, 1.8, now + 0.02, 0.22, 0.13);
  }

  private synthLeadershipSuccess(
    ctx: AudioContext,
    out: AudioNode,
    now: number
  ): void {
    this.tone(ctx, out, "triangle", 261.63, 261.63, now, 0.22, 0.18);
    this.tone(ctx, out, "triangle", 392.0, 392.0, now + 0.07, 0.24, 0.18);
    this.tone(ctx, out, "sine", 523.25, 523.25, now + 0.15, 0.34, 0.19);
    this.tone(ctx, out, "sine", 783.99, 783.99, now + 0.15, 0.28, 0.08);
  }
}

export const soundEngine = new SoundEngine();

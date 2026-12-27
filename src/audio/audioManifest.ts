import { z } from "zod";

const AUDIO_PATH_PATTERN = /^assets\/audio\/[A-Za-z0-9_/-]+\.(?:ogg|mp3|wav)$/;

export const AudioPathSchema = z
  .string()
  .trim()
  .regex(
    AUDIO_PATH_PATTERN,
    'Audio path must be a safe relative path under "assets/audio/" ending in .ogg, .mp3, or .wav'
  );

export const AudioFilterTypeSchema = z.enum(["lowpass", "highpass", "bandpass"]);
export type AudioFilterType = z.infer<typeof AudioFilterTypeSchema>;

export const SfxCueEntrySchema = z.object({
  files: z.array(AudioPathSchema).min(1, "SFX cue must list at least one audio file"),
  volume: z.number().min(0).max(1.5).default(0.8),
  pitchJitter: z.number().min(0).max(0.25).default(0.05),
  gainJitter: z.number().min(0).max(0.25).default(0.05),
  playbackRate: z.number().min(0.5).max(2.0).optional(),
  filterType: AudioFilterTypeSchema.optional(),
  filterFreq: z.number().min(80).max(18000).optional(),
  filterQ: z.number().min(0.1).max(12).optional(),
});

export const AmbienceEntrySchema = z.object({
  file: AudioPathSchema,
  volume: z.number().min(0).max(1).default(0.35),
  loop: z.boolean().default(true),
  crossfadeMs: z.number().int().min(0).max(5000).optional(),
});

export const AudioManifestSchema = z.object({
  version: z.number().int().min(1).default(1),
  defaultCrossfadeMs: z.number().int().min(0).max(5000).default(900),
  sfx: z.record(z.string().trim().min(1), SfxCueEntrySchema),
  ambience: z.record(z.string().trim().min(1), AmbienceEntrySchema),
});

export type SfxCueEntry = z.infer<typeof SfxCueEntrySchema>;
export type AmbienceEntry = z.infer<typeof AmbienceEntrySchema>;
export type AudioManifest = z.infer<typeof AudioManifestSchema>;

export interface AudioVolumeSettings {
  readonly master: number;
  readonly sfx: number;
  readonly ambience: number;
  readonly muted: boolean;
}

export const DEFAULT_AUDIO_VOLUMES: AudioVolumeSettings = Object.freeze({
  master: 0.75,
  sfx: 0.85,
  ambience: 0.55,
  muted: false,
});

export function clampVolume(value: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

export function createAudioManifest(
  rawManifest: unknown,
  knownZoneIds?: readonly string[]
): AudioManifest {
  const parsed = AudioManifestSchema.parse(rawManifest);

  if (knownZoneIds) {
    const knownSet = new Set(knownZoneIds);
    for (const zoneId of knownZoneIds) {
      if (!Object.hasOwn(parsed.ambience, zoneId)) {
        throw new Error(`Missing data/audio.json ambience entry for zone "${zoneId}"`);
      }
    }
    for (const zoneId of Object.keys(parsed.ambience)) {
      if (!knownSet.has(zoneId)) {
        throw new Error(
          `data/audio.json ambience entry references unknown zone "${zoneId}"`
        );
      }
    }
  }

  return parsed;
}

export function getAllManifestAudioPaths(manifest: AudioManifest): readonly string[] {
  const unique = new Set<string>();
  for (const cue of Object.values(manifest.sfx)) {
    for (const file of cue.files) {
      unique.add(file);
    }
  }
  for (const bed of Object.values(manifest.ambience)) {
    unique.add(bed.file);
  }
  return [...unique].sort();
}

/**
 * Picks a variant index cleanly while avoiding repeating the exact last-played index
 * when 2+ variants exist.
 */
export function selectVariantIndex(
  variantCount: number,
  lastIndex: number | undefined,
  randomUnit: number
): number {
  if (variantCount <= 1) {
    return 0;
  }
  const safeRand = Math.max(0, Math.min(0.999999, Number.isFinite(randomUnit) ? randomUnit : 0));
  if (lastIndex === undefined || lastIndex < 0 || lastIndex >= variantCount) {
    return Math.floor(safeRand * variantCount);
  }
  const offset = 1 + Math.floor(safeRand * (variantCount - 1));
  return (lastIndex + offset) % variantCount;
}

/**
 * Computes subtle symmetric jitter factor around 1.0 (e.g. jitter = 0.05 -> [0.95, 1.05]).
 */
export function computeJitterMultiplier(jitter: number, randomUnit: number): number {
  const clampedJitter = Math.max(0, Math.min(0.25, Number.isFinite(jitter) ? jitter : 0));
  const safeRand = Math.max(0, Math.min(1, Number.isFinite(randomUnit) ? randomUnit : 0.5));
  return 1 + (safeRand * 2 - 1) * clampedJitter;
}

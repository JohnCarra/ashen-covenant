import { z } from "zod";
import { NonBlankStringSchema, type GameSessionState, type ZoneCatalog } from "./sessionShared";

export const PrologueSlideSchema = z.object({
  id: NonBlankStringSchema,
  kicker: NonBlankStringSchema,
  title: NonBlankStringSchema,
  paragraphs: z.array(NonBlankStringSchema).min(1),
  classLines: z.record(NonBlankStringSchema, NonBlankStringSchema).optional(),
});

export const StoryActSchema = z.object({
  id: NonBlankStringSchema,
  number: z.number().int().min(1),
  title: NonBlankStringSchema,
  subtitle: NonBlankStringSchema,
  summary: NonBlankStringSchema,
  zones: z.array(NonBlankStringSchema).min(1),
});

export const StoryDefinitionSchema = z.object({
  prologue: z.array(PrologueSlideSchema).min(1),
  acts: z.array(StoryActSchema).min(1),
});

export const ZoneTransitionSchema = z.object({
  zoneId: NonBlankStringSchema,
  title: NonBlankStringSchema,
  actId: NonBlankStringSchema,
  subtitle: NonBlankStringSchema,
  blurb: NonBlankStringSchema,
});

export const ZoneTransitionListSchema = z.array(ZoneTransitionSchema).min(1);

export type PrologueSlide = z.infer<typeof PrologueSlideSchema>;
export type StoryAct = z.infer<typeof StoryActSchema>;
export type StoryDefinition = z.infer<typeof StoryDefinitionSchema>;
export type ZoneTransitionDefinition = z.infer<typeof ZoneTransitionSchema>;

export interface ResolvedPrologueSlide {
  readonly id: string;
  readonly kicker: string;
  readonly title: string;
  readonly paragraphs: readonly string[];
  readonly classLine: string | null;
}

export interface StoryCatalog {
  readonly prologue: readonly PrologueSlide[];
  readonly acts: readonly StoryAct[];
  readonly actsById: Readonly<Record<string, StoryAct>>;
}

export interface TransitionCatalog {
  readonly list: readonly ZoneTransitionDefinition[];
  readonly byZoneId: Readonly<Record<string, ZoneTransitionDefinition>>;
}

export function createStoryCatalog(rawStory: unknown): StoryCatalog {
  const parsed = StoryDefinitionSchema.parse(rawStory);

  const seenSlideIds = new Set<string>();
  for (const slide of parsed.prologue) {
    if (seenSlideIds.has(slide.id)) {
      throw new Error(`Duplicate prologue slide id: "${slide.id}"`);
    }
    seenSlideIds.add(slide.id);
  }

  const actsById: Record<string, StoryAct> = {};
  for (const act of parsed.acts) {
    if (Object.hasOwn(actsById, act.id)) {
      throw new Error(`Duplicate story act id: "${act.id}"`);
    }
    actsById[act.id] = act;
  }

  return Object.freeze({
    prologue: Object.freeze(parsed.prologue),
    acts: Object.freeze(parsed.acts),
    actsById: Object.freeze(actsById),
  });
}

export function createTransitionCatalog(
  rawTransitions: unknown,
  zoneCatalog?: ZoneCatalog,
  storyCatalog?: StoryCatalog
): TransitionCatalog {
  const parsed = ZoneTransitionListSchema.parse(rawTransitions);
  const byZoneId: Record<string, ZoneTransitionDefinition> = {};

  for (const entry of parsed) {
    if (Object.hasOwn(byZoneId, entry.zoneId)) {
      throw new Error(`Duplicate transition entry for zoneId: "${entry.zoneId}"`);
    }
    if (storyCatalog && !Object.hasOwn(storyCatalog.actsById, entry.actId)) {
      throw new Error(
        `Transition for zone "${entry.zoneId}" references unknown actId "${entry.actId}"`
      );
    }
    if (zoneCatalog && !Object.hasOwn(zoneCatalog, entry.zoneId)) {
      throw new Error(
        `Transition entry references unknown zoneId "${entry.zoneId}"`
      );
    }
    byZoneId[entry.zoneId] = entry;
  }

  if (zoneCatalog) {
    for (const zoneId of Object.keys(zoneCatalog)) {
      if (!Object.hasOwn(byZoneId, zoneId)) {
        throw new Error(
          `Missing zone transition metadata in data/transitions.json for zone "${zoneId}"`
        );
      }
    }
  }

  return Object.freeze({
    list: Object.freeze(parsed),
    byZoneId: Object.freeze(byZoneId),
  });
}

export function getPrologueSlides(
  storyCatalog: StoryCatalog,
  playerClassId?: string
): readonly ResolvedPrologueSlide[] {
  return storyCatalog.prologue.map((slide) => {
    const classLine =
      playerClassId &&
      slide.classLines &&
      Object.hasOwn(slide.classLines, playerClassId)
        ? slide.classLines[playerClassId]
        : null;
    return {
      id: slide.id,
      kicker: slide.kicker,
      title: slide.title,
      paragraphs: slide.paragraphs,
      classLine,
    };
  });
}

export function getZoneTransition(
  transitionCatalog: TransitionCatalog,
  zoneId: string
): ZoneTransitionDefinition | null {
  return Object.hasOwn(transitionCatalog.byZoneId, zoneId)
    ? transitionCatalog.byZoneId[zoneId]
    : null;
}

export function getActForZone(
  storyCatalog: StoryCatalog,
  transitionCatalog: TransitionCatalog,
  zoneId: string
): StoryAct | null {
  const transition = getZoneTransition(transitionCatalog, zoneId);
  if (transition && Object.hasOwn(storyCatalog.actsById, transition.actId)) {
    return storyCatalog.actsById[transition.actId];
  }
  return (
    storyCatalog.acts.find((act) => act.zones.includes(zoneId)) ?? null
  );
}

/**
 * Returns true when entering `zoneId` is a first visit (show readable transition
 * with Continue button), or false on repeat visits (fast auto-fade).
 */
export function shouldShowFullZoneTransition(
  session: Pick<GameSessionState, "visitedZones">,
  zoneId: string
): boolean {
  return !session.visitedZones.includes(zoneId);
}

export function markPrologueSeen(session: GameSessionState): GameSessionState {
  if (session.seenPrologue) {
    return session;
  }
  return {
    ...session,
    seenPrologue: true,
  };
}

export function markZoneVisited(
  session: GameSessionState,
  zoneId: string
): GameSessionState {
  if (session.visitedZones.includes(zoneId)) {
    return session;
  }
  return {
    ...session,
    visitedZones: [...session.visitedZones, zoneId],
  };
}

import { z } from "zod";
import { resolveCampaignEnding, type CampaignEnding } from "./endings";
import {
  formatAshCorruptionTier,
  getAshCorruptionTier,
  type AshCorruptionTier,
} from "./relics";
import { NonBlankStringSchema, type GameSessionState } from "./sessionShared";

export const EpilogueSlideTemplateSchema = z.object({
  kicker: NonBlankStringSchema,
  title: NonBlankStringSchema,
  assetKey: NonBlankStringSchema,
  accentColor: NonBlankStringSchema,
  body: NonBlankStringSchema,
});

export const EpilogueCatalogSchema = z.object({
  allegianceSlides: z.object({
    iron_covenant: EpilogueSlideTemplateSchema,
    ashbound: EpilogueSlideTemplateSchema,
    free_artificers: EpilogueSlideTemplateSchema,
    unaligned: EpilogueSlideTemplateSchema,
  }),
  indentureSlides: z.object({
    pardoned: EpilogueSlideTemplateSchema,
    shattered: EpilogueSlideTemplateSchema,
    bought_out: EpilogueSlideTemplateSchema,
    still_bound: EpilogueSlideTemplateSchema,
  }),
  corruptionSlides: z.object({
    unblemished: EpilogueSlideTemplateSchema,
    ashen: EpilogueSlideTemplateSchema,
    frayed: EpilogueSlideTemplateSchema,
    consumed: EpilogueSlideTemplateSchema,
  }),
  marchesSlides: z.object({
    order_restored: EpilogueSlideTemplateSchema,
    ashbound_uprising: EpilogueSlideTemplateSchema,
    guild_roads: EpilogueSlideTemplateSchema,
    frontier_truce: EpilogueSlideTemplateSchema,
  }),
  relicLegacySlides: z.object({
    absorbed_majority: EpilogueSlideTemplateSchema,
    sealed_majority: EpilogueSlideTemplateSchema,
    balanced_relics: EpilogueSlideTemplateSchema,
  }),
});

export type EpilogueSlideTemplate = z.infer<typeof EpilogueSlideTemplateSchema>;
export type EpilogueCatalog = z.infer<typeof EpilogueCatalogSchema>;

export type EpilogueAllegianceKey =
  | "iron_covenant"
  | "ashbound"
  | "free_artificers"
  | "unaligned";

export type IndentureFateId =
  | "pardoned"
  | "shattered"
  | "bought_out"
  | "still_bound";

export type MarchesOutcomeId =
  | "order_restored"
  | "ashbound_uprising"
  | "guild_roads"
  | "frontier_truce";

export type RelicLegacyId =
  | "absorbed_majority"
  | "sealed_majority"
  | "balanced_relics"
  | "untouched";

export interface EpilogueSlide {
  readonly id: string;
  readonly category:
    | "allegiance"
    | "indenture"
    | "corruption"
    | "marches"
    | "relics";
  readonly kicker: string;
  readonly title: string;
  readonly assetKey: string;
  readonly accentColor: string;
  readonly body: string;
  readonly detailLine: string | null;
}

export interface ModularEpilogue {
  readonly ending: CampaignEnding;
  readonly allegianceKey: EpilogueAllegianceKey;
  readonly indentureFate: IndentureFateId;
  readonly corruptionTier: AshCorruptionTier;
  readonly marchesOutcome: MarchesOutcomeId;
  readonly relicLegacy: RelicLegacyId;
  readonly slides: readonly EpilogueSlide[];
}

export function createEpilogueCatalog(rawEpilogue: unknown): EpilogueCatalog {
  return Object.freeze(EpilogueCatalogSchema.parse(rawEpilogue));
}

export function resolveAllegianceKey(
  session: Pick<GameSessionState, "factions">
): EpilogueAllegianceKey {
  const allegiance = session.factions.allegiance;
  if (
    allegiance === "iron_covenant" ||
    allegiance === "ashbound" ||
    allegiance === "free_artificers"
  ) {
    return allegiance;
  }
  return "unaligned";
}

export function resolveIndentureFate(
  session: Pick<GameSessionState, "factions">
): IndentureFateId {
  const allegiance = session.factions.allegiance;
  const flags = session.factions.flags ?? {};
  if (
    allegiance === "iron_covenant" ||
    flags.decreed_vigil_order === true ||
    flags.indenture_pardoned === true
  ) {
    return "pardoned";
  }
  if (
    allegiance === "ashbound" ||
    flags.decreed_hearth_rebellion === true ||
    flags.indenture_shattered === true
  ) {
    return "shattered";
  }
  if (
    allegiance === "free_artificers" ||
    flags.ledger_charter_signed === true ||
    flags.indenture_bought_out === true
  ) {
    return "bought_out";
  }
  return "still_bound";
}

export function resolveMarchesOutcome(
  session: Pick<GameSessionState, "factions">
): MarchesOutcomeId {
  const allegiance = session.factions.allegiance;
  const orderAxis = session.factions.orderAxis ?? 0;
  const standings = session.factions.standings;
  const covenantRep = standings.iron_covenant?.reputation ?? 0;
  const ashboundRep = standings.ashbound?.reputation ?? 0;
  const artificersRep = standings.free_artificers?.reputation ?? 0;

  if (
    allegiance === "iron_covenant" ||
    (allegiance === null && orderAxis >= 20 && covenantRep >= ashboundRep)
  ) {
    return "order_restored";
  }
  if (
    allegiance === "ashbound" ||
    (allegiance === null && orderAxis <= -20 && ashboundRep >= covenantRep)
  ) {
    return "ashbound_uprising";
  }
  if (
    allegiance === "free_artificers" ||
    (allegiance === null &&
      artificersRep >= 15 &&
      artificersRep >= covenantRep &&
      artificersRep >= ashboundRep)
  ) {
    return "guild_roads";
  }
  return "frontier_truce";
}

export function resolveRelicLegacy(
  session: Pick<GameSessionState, "consumedRelics" | "sealedRelics">
): RelicLegacyId {
  const absorbed = session.consumedRelics.length;
  const sealed = session.sealedRelics.length;
  if (absorbed === 0 && sealed === 0) {
    return "untouched";
  }
  if (absorbed > sealed) {
    return "absorbed_majority";
  }
  if (sealed > absorbed) {
    return "sealed_majority";
  }
  return "balanced_relics";
}

/**
 * Pure headless Modular Epilogue assembler: dynamically constructs a 4–5 slide
 * epilogue sequence from sworn faction allegiance, Indenture Seal fate,
 * Corruption tier, Marches outcomes, and Unstable Ash Relic choices.
 */
export function assembleModularEpilogue(
  session: GameSessionState,
  catalog: EpilogueCatalog
): ModularEpilogue {
  const ending = resolveCampaignEnding(session);
  const allegianceKey = resolveAllegianceKey(session);
  const indentureFate = resolveIndentureFate(session);
  const corruptionTier = getAshCorruptionTier(session.factions.corruption);
  const marchesOutcome = resolveMarchesOutcome(session);
  const relicLegacy = resolveRelicLegacy(session);

  const allegianceTpl = catalog.allegianceSlides[allegianceKey];
  const indentureTpl = catalog.indentureSlides[indentureFate];
  const corruptionTpl = catalog.corruptionSlides[corruptionTier];
  const marchesTpl = catalog.marchesSlides[marchesOutcome];

  const absorbedCount = session.consumedRelics.length;
  const sealedCount = session.sealedRelics.length;
  const visitedCount = new Set([
    ...session.visitedZones,
    ...Object.keys(session.zoneStatesById),
    session.zoneId,
  ]).size;

  const slides: EpilogueSlide[] = [
    {
      id: `allegiance_${allegianceKey}`,
      category: "allegiance",
      kicker: allegianceTpl.kicker,
      title: allegianceTpl.title,
      assetKey: allegianceTpl.assetKey,
      accentColor: allegianceTpl.accentColor,
      body: allegianceTpl.body,
      detailLine: `Final Decree: ${ending.title}`,
    },
    {
      id: `indenture_${indentureFate}`,
      category: "indenture",
      kicker: indentureTpl.kicker,
      title: indentureTpl.title,
      assetKey: indentureTpl.assetKey,
      accentColor: indentureTpl.accentColor,
      body: indentureTpl.body,
      detailLine: `Order Alignment: ${session.factions.orderAxis >= 0 ? "+" : ""}${session.factions.orderAxis}`,
    },
    {
      id: `corruption_${corruptionTier}`,
      category: "corruption",
      kicker: corruptionTpl.kicker,
      title: corruptionTpl.title,
      assetKey: corruptionTpl.assetKey,
      accentColor: corruptionTpl.accentColor,
      body: corruptionTpl.body,
      detailLine: `Corruption Tier: ${formatAshCorruptionTier(corruptionTier)} (${session.factions.corruption} / 100)`,
    },
    {
      id: `marches_${marchesOutcome}`,
      category: "marches",
      kicker: marchesTpl.kicker,
      title: marchesTpl.title,
      assetKey: marchesTpl.assetKey,
      accentColor: marchesTpl.accentColor,
      body: marchesTpl.body,
      detailLine: `Day ${session.day} · ${visitedCount} Zones Explored · ${session.completedQuestIds.length} Quests Completed`,
    },
  ];

  if (relicLegacy !== "untouched") {
    const relicTpl = catalog.relicLegacySlides[relicLegacy];
    slides.push({
      id: `relics_${relicLegacy}`,
      category: "relics",
      kicker: relicTpl.kicker,
      title: relicTpl.title,
      assetKey: relicTpl.assetKey,
      accentColor: relicTpl.accentColor,
      body: relicTpl.body,
      detailLine: `Ash Relics: ${absorbedCount} Absorbed · ${sealedCount} Sealed`,
    });
  }

  return {
    ending,
    allegianceKey,
    indentureFate,
    corruptionTier,
    marchesOutcome,
    relicLegacy,
    slides,
  };
}

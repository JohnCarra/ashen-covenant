import { setWorldFlag } from "./factions";
import { appendLog, type GameSessionState } from "./sessionShared";

export const CORRUPTION_TAINTED_THRESHOLD = 25;
export const CORRUPTION_CLAIM_THRESHOLD = 40;
export const CORRUPTION_ASCENDANCY_THRESHOLD = 50;
export const FACTION_DOMINANCE_MIN_REP = 20;
export const FINAL_DECREE_FLAG = "final_decree_confirmed";

export type CampaignEndingId =
  | "ash_tyrant"
  | "loyalist_restoration"
  | "construct_liberation"
  | "guild_compact"
  | "unbound_balance";

export type CorruptionTier = "pure" | "tainted" | "corrupted";

export interface EndingConsequenceSlide {
  readonly heading: string;
  readonly body: string;
}

export interface CampaignEnding {
  readonly id: CampaignEndingId;
  readonly title: string;
  readonly subtitle: string;
  readonly crest: string;
  readonly accentColor: string;
  readonly bannerSummary: string;
  readonly dominantFactionId: string | null;
  readonly corruptionTier: CorruptionTier;
  readonly slides: readonly EndingConsequenceSlide[];
}

export function getCorruptionTier(corruption: number): CorruptionTier {
  const safe = Number.isFinite(corruption) ? Math.max(0, Math.floor(corruption)) : 0;
  if (safe >= CORRUPTION_ASCENDANCY_THRESHOLD) {
    return "corrupted";
  }
  if (safe >= CORRUPTION_TAINTED_THRESHOLD) {
    return "tainted";
  }
  return "pure";
}

function getStandingRep(session: GameSessionState, factionId: string): number {
  return session.factions.standings[factionId]?.reputation ?? 0;
}

function isFactionHostile(session: GameSessionState, factionId: string): boolean {
  return session.factions.standings[factionId]?.hostile === true;
}

function taintedNote(tier: CorruptionTier): string {
  return tier === "tainted"
    ? " Yet quiet rumors still linger about the Forbidden Vials you opened along the way."
    : "";
}

export function resolveCampaignEnding(session: GameSessionState): CampaignEnding {
  const corruption = session.factions.corruption ?? 0;
  const corruptionTier = getCorruptionTier(corruption);
  const flags = session.factions.flags ?? {};

  const vigilRep = getStandingRep(session, "crowns_vigil");
  const hearthRep = getStandingRep(session, "free_hearth");
  const ledgerRep = getStandingRep(session, "silver_ledger");

  const vigilHostile = isFactionHostile(session, "crowns_vigil");
  const hearthHostile = isFactionHostile(session, "free_hearth");
  const ledgerHostile = isFactionHostile(session, "silver_ledger");

  // 1. High Corruption Override — Ash Tyrant / Corrupted Ascendancy
  if (
    corruption >= CORRUPTION_ASCENDANCY_THRESHOLD ||
    (flags.ash_tyrant_claimed === true && corruption >= CORRUPTION_CLAIM_THRESHOLD)
  ) {
    return {
      id: "ash_tyrant",
      title: "Ash Tyrant — Corrupted Ascendancy",
      subtitle: "Forbidden Vial Dominion over The Crucible Sanctum",
      crest: "❖  ❖  ❖",
      accentColor: "#c44dff",
      bannerSummary:
        "Arch-Warden Malakor falls, yet the Crucible does not cool. Saturated with Forbidden Vial ash, you seize the Sanctum's core and bend the entire Foundry to your own will.",
      dominantFactionId: "red_tithe",
      corruptionTier,
      slides: [
        {
          heading: "Fate of the Foundry",
          body: "The Ash-Foundry's great chimneys roar brighter than ever under a violet pall. Both Crown garrisons and rebel militias scatter as your sealed reliquary vaults supply an endless tide of marrow-ash.",
        },
        {
          heading: "Fate of the Constructs",
          body: "Hounds, Wisps, Boars, and towering Ash Golems answer no guild charter or village hearth — their bound breath locks directly into your amplified lungs, marching as an unbreakable sovereign host.",
        },
        {
          heading: "Fate of Your Covenant",
          body: "Red Tithe zealots kneel before the new Ash Sovereign while the marches whisper your name in dread. You ended the civil war not by choosing a side, but by making every side irrelevant.",
        },
      ],
    };
  }

  // 2. Loyalist Restoration — Crown's Vigil
  const loyalistDecree = flags.decreed_vigil_order === true && !vigilHostile;
  const loyalistStanding =
    !flags.decreed_hearth_rebellion &&
    !flags.unbound_covenant_vowed &&
    !vigilHostile &&
    vigilRep >= FACTION_DOMINANCE_MIN_REP &&
    vigilRep > hearthRep &&
    vigilRep >= ledgerRep;

  if (loyalistDecree || loyalistStanding) {
    return {
      id: "loyalist_restoration",
      title: "Loyalist Restoration — The Iron Decree",
      subtitle: "Crown's Vigil Order Restored Across The Ashen Marches",
      crest: "⚔  ✦  ⚔",
      accentColor: "#d9b45b",
      bannerSummary:
        "With Malakor's rogue cabal broken, you deliver the Crucible Sanctum into the hands of Warden-Envoy Brenna and the Crown's Vigil.",
      dominantFactionId: "crowns_vigil",
      corruptionTier,
      slides: [
        {
          heading: "Fate of the Foundry",
          body: "Royal engineers quench the illicit kilns and seal every Forbidden Vial chamber behind stamped iron doors. Trade resumes along the fortified roads under strict Vigil watchtowers.",
        },
        {
          heading: "Fate of the Constructs",
          body: "Unregistered shaping is outlawed once more. Every clay hound and ash golem is stamped with a Crown binding seal, pressed into border patrols to hold back smugglers and zealots.",
        },
        {
          heading: "Fate of Your Covenant",
          body: `Hailed as High Artificer of the Restoration, you secure an iron peace for the realm — though Free-Hearth homesteads quietly resent the levies that keep the roads safe.${taintedNote(corruptionTier)}`,
        },
      ],
    };
  }

  // 3. Construct Liberation / Rebel Covenant — Free-Hearth
  const rebelDecree = flags.decreed_hearth_rebellion === true && !hearthHostile;
  const rebelStanding =
    !flags.decreed_vigil_order &&
    !flags.unbound_covenant_vowed &&
    !hearthHostile &&
    hearthRep >= FACTION_DOMINANCE_MIN_REP &&
    hearthRep > vigilRep &&
    hearthRep >= ledgerRep;

  if (rebelDecree || rebelStanding) {
    return {
      id: "construct_liberation",
      title: "Construct Liberation — The Free-Hearth Covenant",
      subtitle: "Chains Broken Across the Foundry and Villages",
      crest: "❧  ✦  ❧",
      accentColor: "#62c486",
      bannerSummary:
        "Malakor's fall shatters the Crown's monopoly on Shaping. Alongside Hearth-Keeper Maren, you open the Foundry gates to the villages of the Ashen Marches.",
      dominantFactionId: "free_hearth",
      corruptionTier,
      slides: [
        {
          heading: "Fate of the Foundry",
          body: "The iron lockboxes and warden barracks are dismantled stone by stone. Clean cistern water flows back into the valley fields, and the courtyard becomes a shared hall for common smiths.",
        },
        {
          heading: "Fate of the Constructs",
          body: "No longer forged as disposable noble war-beasts, shaped creatures are bound through mutual pact rather than iron collars. Unbound constructs watch over village hearths and harvest roads.",
        },
        {
          heading: "Fate of Your Covenant",
          body: `Ballads name you Breaker of the Kiln. Crown banners still glare from across the river, yet for the first time in a century the marches answer to their own people.${taintedNote(corruptionTier)}`,
        },
      ],
    };
  }

  // 4. Silver Charter / Guild Compact — Silver Ledger
  const ledgerDecree = flags.ledger_charter_signed === true && !ledgerHostile;
  const ledgerStanding =
    !flags.unbound_covenant_vowed &&
    !ledgerHostile &&
    ledgerRep >= FACTION_DOMINANCE_MIN_REP &&
    ledgerRep > vigilRep &&
    ledgerRep > hearthRep;

  if (ledgerDecree || ledgerStanding) {
    return {
      id: "guild_compact",
      title: "The Silver Compact — Charter of the Bridges",
      subtitle: "Pragmatic Guild Law Brokered Over the Civil War",
      crest: "⚖  ✦  ⚖",
      accentColor: "#76b8e8",
      bannerSummary:
        "Neither royal decree nor village rebellion claims the Sanctum. Under Factor Cassian's Silver Charter, you place the Crucible under neutral guild arbitration.",
      dominantFactionId: "silver_ledger",
      corruptionTier,
      slides: [
        {
          heading: "Fate of the Foundry",
          body: "The Ash-Foundry reopens as a chartered free-port of alchemy. Tollgates are repaired, Crow's Toll raiders are driven from the hollow, and caravans roll day and night across the river.",
        },
        {
          heading: "Fate of the Constructs",
          body: "Shaping is governed by transparent contracts instead of blood oaths. Licensed Artificers lease clay hounds and golems to dredge aqueducts, haul timber, and escort travelers.",
        },
        {
          heading: "Fate of Your Covenant",
          body: `You proved that ink and coin can halt a civil war where halberds fail — earning a permanent seat on the Silver Ledger council while zealots fume in the shadows.${taintedNote(corruptionTier)}`,
        },
      ],
    };
  }

  // 5. Independent Balance / Unbound Path
  return {
    id: "unbound_balance",
    title: "The Unbound Path — Balance of the Marches",
    subtitle: "Independent Covenant Free of Any Faction Banner",
    crest: "✦  ✦  ✦",
    accentColor: "#e6a95c",
    bannerSummary:
      "Arch-Warden Malakor lies defeated, and you refuse to hand the Crucible Sanctum to Crown, rebel, or guild. The inner kiln cools in silence under your sole watch.",
    dominantFactionId: null,
    corruptionTier,
    slides: [
      {
        heading: "Fate of the Foundry",
        body: "With the Sanctum sealed and its forbidden canisters buried beneath collapsed masonry, no warlord can turn the Foundry's kilns into an engine of conquest again.",
      },
      {
        heading: "Fate of the Constructs",
        body: "Your remaining constructs walk beside you out of the smoke — neither property of the Crown nor tools of an uprising, bound only by disciplined Soul-Breath.",
      },
      {
        heading: "Fate of Your Covenant",
        body: `Crown's Vigil, Free-Hearth, and the Silver Ledger are left to negotiate an uneasy truce on equal footing while you vanish into the frontier, unbound and unbroken.${taintedNote(corruptionTier)}`,
      },
    ],
  };
}

/**
 * Returns true once Chapter 2 (The Crucible Sanctum / Arch-Warden Malakor) has
 * been overcome, unlocking Chapter 3's Outlands and making the explicit Final
 * Decree endgame choice available when the player chooses to conclude their run.
 */
export function isFinalDecreeAvailable(
  session: Pick<
    GameSessionState,
    | "zoneId"
    | "completedQuestIds"
    | "clearedBonusZones"
    | "zoneStatesById"
    | "combat"
  >
): boolean {
  if (
    session.completedQuestIds.includes("shatter_the_crucible") ||
    session.clearedBonusZones.includes("crucible_sanctum")
  ) {
    return true;
  }
  if (session.zoneId === "crucible_sanctum") {
    const malakor = session.combat.units.find(
      (u) => u.id === "arch_warden_malakor"
    );
    if (malakor && malakor.hp <= 0) {
      return true;
    }
  }
  const sanctumSnap = session.zoneStatesById.crucible_sanctum;
  if (sanctumSnap) {
    const malakor = sanctumSnap.enemies.find(
      (u) => u.id === "arch_warden_malakor"
    );
    if (malakor && malakor.hp <= 0) {
      return true;
    }
  }
  return false;
}

/**
 * Completing Chapter 1 or Chapter 2 quests (including `shatter_the_crucible`)
 * must NEVER force the Campaign Ending prematurely — Chapter 2 transitions
 * cleanly into Chapter 3 (Ashfall Outpost & the Daylight Outlands).
 */
export function shouldAutoTriggerEndingOnQuestComplete(
  _questId: string
): boolean {
  return false;
}

/**
 * Returns true ONLY when the player has explicitly confirmed their Final Decree
 * (late-game climax choice) and has not already dismissed the epilogue to
 * continue exploring.
 */
export function canTriggerCampaignEnding(
  session: Pick<
    GameSessionState,
    "factions" | "endingTriggered" | "continueAfterEnding"
  >
): boolean {
  if (session.continueAfterEnding) {
    return false;
  }
  if (session.endingTriggered) {
    return false;
  }
  return session.factions.flags[FINAL_DECREE_FLAG] === true;
}

/**
 * Explicitly triggers the Campaign Ending resolution on the session state,
 * recording the resolved ending ID and Chronicle entry.
 */
export function triggerCampaignEnding(session: GameSessionState): {
  readonly session: GameSessionState;
  readonly ending: CampaignEnding;
} {
  const flagged = setWorldFlag(session.factions, FINAL_DECREE_FLAG, true);
  const nextFactions = flagged.ok ? flagged.state : session.factions;
  const prepared: GameSessionState = {
    ...session,
    factions: nextFactions,
  };
  const ending = resolveCampaignEnding(prepared);
  return {
    ending,
    session: {
      ...prepared,
      endingTriggered: true,
      continueAfterEnding: false,
      resolvedEndingId: ending.id,
      activeDialogue: null,
      log: appendLog(
        prepared.log,
        `Final Decree Proclaimed: ${ending.title}.`
      ),
    },
  };
}

/**
 * Dismisses the Campaign Ending cleanly so the player can keep roaming towns,
 * side zones, and unfinished quests on the same save without re-triggering the
 * epilogue modal.
 */
export function continueExploringAfterEnding(
  session: GameSessionState
): GameSessionState {
  if (session.continueAfterEnding) {
    return session;
  }
  return {
    ...session,
    endingTriggered: true,
    continueAfterEnding: true,
    activeDialogue: null,
    log: appendLog(
      session.log,
      "Epilogue closed — continuing your journey across The Ashen Marches."
    ),
  };
}

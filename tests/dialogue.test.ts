import { describe, expect, it } from "vitest";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import {
  createDialogueCatalog,
  createFactionCatalog,
  createFactionState,
  evaluateCondition,
  evaluateDialogueChoices,
  getLikelihoodLabel,
  getSkillCheckChance,
  selectDialogueChoice,
} from "../src/core";

const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const checkpoint = dialogueCatalog.vigil_checkpoint;

describe("createDialogueCatalog", () => {
  it("loads and validates data/dialogue.json against data/factions.json", () => {
    expect(Object.keys(dialogueCatalog)).toEqual([
      "vigil_checkpoint",
      "foundry_veylan",
      "envoy_vigil_brenna",
      "envoy_hearth_maren",
      "envoy_ledger_cassian",
      "ashfall_trainer_torin",
      "ashfall_smith_brann",
      "ashfall_quartermaster_elara",
      "ashfall_envoy_kaelen",
      "ashfall_guard_watch",
      "ashfall_townsfolk_mira",
      "ashfall_townsfolk_owen",
      "ash_gate_merchant_cora",
      "ash_gate_smith_hal",
      "ash_gate_guard_dorn",
      "ash_gate_survivor_tessa",
      "ash_gate_survivor_bren",
      "foundry_taskmaster_brann",
      "ashbound_garrison_guard",
      "ashbound_pyre_reaver",
      "frontier_garrison_guard",
      "frontier_ward_mastiff",
      "covenant_honor_automaton",
    ]);
    expect(checkpoint.startNodeId).toBe("gate_arrival");
    expect(Object.isFrozen(dialogueCatalog)).toBe(true);
    expect(Object.isFrozen(checkpoint.nodes)).toBe(true);
    expect(JSON.parse(JSON.stringify(dialogueCatalog))).toEqual(dialogueCatalog);
  });

  it("rejects dead-end non-terminal nodes, dangling refs, duplicate IDs, and unknown factions", () => {
    expect(() =>
      createDialogueCatalog(
        [
          {
            id: "dead_end",
            startNodeId: "start",
            nodes: [
              { id: "start", speaker: "NPC", text: "Oops", isTerminal: false, choices: [] },
            ],
          },
        ],
        factionCatalog
      )
    ).toThrow(/dead end/);

    expect(() =>
      createDialogueCatalog(
        [
          {
            id: "dangling",
            startNodeId: "start",
            nodes: [
              {
                id: "start",
                speaker: "NPC",
                text: "Go",
                choices: [{ id: "c1", text: "Nowhere", nextNodeId: "missing" }],
              },
            ],
          },
        ],
        factionCatalog
      )
    ).toThrow(/missing nextNodeId "missing"/);

    expect(() =>
      createDialogueCatalog(
        [
          {
            id: "bad_faction",
            startNodeId: "start",
            nodes: [
              {
                id: "start",
                speaker: "NPC",
                text: "Hi",
                choices: [
                  {
                    id: "c1",
                    text: "Favor",
                    nextNodeId: "end",
                    effects: [{ type: "reputation", factionId: "ghosts", delta: 5 }],
                  },
                ],
              },
              { id: "end", speaker: "NPC", text: "Bye", isTerminal: true, choices: [] },
            ],
          },
        ],
        factionCatalog
      )
    ).toThrow(/unknown faction "ghosts"/);

    expect(() =>
      createDialogueCatalog([rawDialogue[0], rawDialogue[0]], factionCatalog)
    ).toThrow(/Duplicate dialogue tree id/);

    expect(() =>
      createDialogueCatalog(
        [
          {
            id: "dup_choice",
            startNodeId: "start",
            nodes: [
              {
                id: "start",
                speaker: "NPC",
                text: "Hi",
                choices: [
                  { id: "same", text: "A", nextNodeId: "end" },
                  { id: "same", text: "B", nextNodeId: "end" },
                ],
              },
              { id: "end", speaker: "NPC", text: "Bye", isTerminal: true, choices: [] },
            ],
          },
        ],
        factionCatalog
      )
    ).toThrow(/Duplicate choice id/);

    expect(() =>
      createDialogueCatalog(
        [
          {
            id: "bad_start",
            startNodeId: "nope",
            nodes: [{ id: "end", speaker: "NPC", text: "Bye", isTerminal: true, choices: [] }],
          },
        ],
        factionCatalog
      )
    ).toThrow(/does not exist/);
  });
});

describe("skill check chance and likelihood labels", () => {
  it("clamps chancePercent to [5, 95] and maps likelihood labels", () => {
    expect(getSkillCheckChance(4, 4)).toBe(50);
    expect(getSkillCheckChance(7, 4)).toBe(80);
    expect(getSkillCheckChance(20, 4)).toBe(95);
    expect(getSkillCheckChance(1, 4)).toBe(20);
    expect(getSkillCheckChance(0, 20)).toBe(5);

    expect(getLikelihoodLabel(95)).toBe("very_likely");
    expect(getLikelihoodLabel(80)).toBe("very_likely");
    expect(getLikelihoodLabel(65)).toBe("likely");
    expect(getLikelihoodLabel(50)).toBe("even");
    expect(getLikelihoodLabel(25)).toBe("unlikely");
    expect(getLikelihoodLabel(5)).toBe("very_unlikely");
  });
});

describe("evaluateCondition and evaluateDialogueChoices", () => {
  it("evaluates all flat condition types", () => {
    const context = {
      factionState: createFactionState(factionCatalog, {
        initialReputations: { crowns_vigil: 25, red_tithe: -60 },
        corruption: 40,
        flags: { has_silver_seal: true },
      }),
      skills: { lore: 5 },
      rngState: 1,
    };

    expect(
      evaluateCondition(
        { type: "flag", flag: "has_silver_seal", equals: true },
        context,
        factionCatalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "skill", skill: "lore", min: 5, max: 7 },
        context,
        factionCatalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "reputation", factionId: "crowns_vigil", min: 20 },
        context,
        factionCatalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "standing", factionId: "crowns_vigil", oneOf: ["friendly", "allied"] },
        context,
        factionCatalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "corruption", min: 30, max: 50 },
        context,
        factionCatalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "hostile", factionId: "red_tithe", equals: true },
        context,
        factionCatalog
      ).passed
    ).toBe(true);
    expect(
      evaluateCondition(
        { type: "skill", skill: "persuasion", min: 3 },
        context,
        factionCatalog
      ).passed
    ).toBe(false);
  });

  it("exposes locked choices with failedReasons and omits hideWhenLocked choices", () => {
    const context = {
      factionState: createFactionState(factionCatalog),
      skills: { persuasion: 6 },
      rngState: 42,
    };

    const evaluated = evaluateDialogueChoices(
      checkpoint,
      "gate_arrival",
      context,
      factionCatalog
    );
    expect(evaluated.ok).toBe(true);
    if (!evaluated.ok) return;

    const ids = evaluated.choices.map((item) => item.choice.id);
    expect(ids).toContain("show_silver_seal");
    expect(ids).not.toContain("vial_threat");

    const sealChoice = evaluated.choices.find(
      (item) => item.choice.id === "show_silver_seal"
    );
    expect(sealChoice?.available).toBe(false);
    expect(sealChoice?.failedReasons[0]).toContain("has_silver_seal");

    const persuadeChoice = evaluated.choices.find(
      (item) => item.choice.id === "persuade_entry"
    );
    expect(persuadeChoice?.available).toBe(true);
    expect(persuadeChoice?.skillCheckPreview).toEqual({
      skill: "persuasion",
      difficulty: 4,
      chancePercent: 70,
      likelihood: "likely",
    });
  });
});

describe("selectDialogueChoice", () => {
  it("applies faction reputation spillover and sets world flags", () => {
    const context = {
      factionState: createFactionState(factionCatalog),
      skills: {},
      rngState: 1,
    };

    const res = selectDialogueChoice(
      checkpoint,
      "gate_arrival",
      "pledge_vigil",
      context,
      factionCatalog
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.nextNodeId).toBe("vigil_oath_taken");
    expect(res.isTerminal).toBe(true);
    expect(res.skillCheckResult).toBeNull();
    expect(res.factionState.standings.crowns_vigil.reputation).toBe(20);
    expect(res.factionState.standings.free_hearth.reputation).toBe(-10);
    expect(res.factionState.standings.red_tithe.reputation).toBe(-10);
    expect(res.factionState.flags.pledged_vigil).toBe(true);
    expect(res.shifts).toHaveLength(3);
  });

  it("blocks locked choices and reveals corruption ending choice when corruption >= 40", () => {
    const lowContext = {
      factionState: createFactionState(factionCatalog),
      skills: {},
      rngState: 1,
    };
    expect(
      selectDialogueChoice(
        checkpoint,
        "gate_arrival",
        "show_silver_seal",
        lowContext,
        factionCatalog
      )
    ).toMatchObject({
      ok: false,
      error: { code: "CHOICE_LOCKED" },
    });

    const highCorruption = {
      factionState: createFactionState(factionCatalog, { corruption: 45 }),
      skills: {},
      rngState: 1,
    };
    const res = selectDialogueChoice(
      checkpoint,
      "gate_arrival",
      "vial_threat",
      highCorruption,
      factionCatalog
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.nextNodeId).toBe("checkpoint_hostile");
    expect(res.factionState.corruption).toBe(55);
    expect(res.factionState.standings.crowns_vigil.hostile).toBe(true);
    expect(res.factionState.standings.crowns_vigil.hostileLocked).toBe(true);
  });

  it("resolves Witcher-style skillCheck deterministically for both success and failure", () => {
    let sawSuccess = false;
    let sawFailure = false;

    for (let seed = 1; seed <= 50 && !(sawSuccess && sawFailure); seed++) {
      const context = {
        factionState: createFactionState(factionCatalog),
        skills: { persuasion: 4 },
        rngState: seed,
      };
      const res = selectDialogueChoice(
        checkpoint,
        "gate_arrival",
        "persuade_entry",
        context,
        factionCatalog
      );
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.skillCheckResult?.chancePercent).toBe(50);
      expect(res.skillCheckResult?.likelihood).toBe("even");
      expect(res.rngState).not.toBe(seed);

      if (res.skillCheckResult?.outcome === "success") {
        sawSuccess = true;
        expect(res.nextNodeId).toBe("entry_granted");
        expect(res.factionState.standings.crowns_vigil.reputation).toBe(10);
        expect(res.factionState.flags.checkpoint_persuaded).toBe(true);
      } else {
        sawFailure = true;
        expect(res.nextNodeId).toBe("entry_refused");
        expect(res.factionState.standings.crowns_vigil.reputation).toBe(-10);
      }
    }

    expect(sawSuccess).toBe(true);
    expect(sawFailure).toBe(true);
  });

  it("rejects unknown nodes, unknown choices, and choices on terminal nodes", () => {
    const context = {
      factionState: createFactionState(factionCatalog),
      skills: {},
      rngState: 1,
    };

    expect(
      selectDialogueChoice(checkpoint, "missing", "walk_away", context, factionCatalog)
    ).toMatchObject({ ok: false, error: { code: "UNKNOWN_NODE" } });
    expect(
      selectDialogueChoice(checkpoint, "gate_arrival", "missing", context, factionCatalog)
    ).toMatchObject({ ok: false, error: { code: "UNKNOWN_CHOICE" } });
    expect(
      selectDialogueChoice(checkpoint, "farewell", "walk_away", context, factionCatalog)
    ).toMatchObject({ ok: false, error: { code: "NODE_IS_TERMINAL" } });
  });

  it("does not mutate input context", () => {
    const context = {
      factionState: createFactionState(factionCatalog),
      skills: { persuasion: 5 },
      rngState: 10,
    };
    const before = structuredClone(context);

    const res = selectDialogueChoice(
      checkpoint,
      "gate_arrival",
      "pledge_vigil",
      context,
      factionCatalog
    );
    expect(res.ok).toBe(true);
    expect(context).toEqual(before);
  });
});

import { describe, expect, it } from "vitest";
import rawConstructs from "../data/constructs.json";
import { createConstructCatalog } from "../src/core";

const baseTemplate = {
  id: "test_golem",
  name: "Test Golem",
  tier: 1,
  bindingCost: 15,
  maxHp: 30,
  ap: 5,
  attack: { type: "melee", damage: "1d6", range: 1 },
  tags: ["construct"],
  lore: "A test fixture.",
};

describe("createConstructCatalog", () => {
  it("loads and validates data/constructs.json", () => {
    const catalog = createConstructCatalog(rawConstructs);

    expect(Object.keys(catalog)).toEqual([
      "clay_hound",
      "lantern_wisp",
      "ironback_boar",
      "ash_golem",
      "obsidian_sentinel",
      "cinder_weaver",
      "forge_warden_automaton",
      "hearth_ward_mastiff",
      "pyre_reaver",
    ]);
    expect(catalog.clay_hound.bindingCost).toBe(25);
    expect(catalog.clay_hound.ap).toBe(9);
    expect(catalog.clay_hound.attack.apCost).toBe(3);
    expect(catalog.lantern_wisp.bindingCost).toBe(30);
    expect(catalog.lantern_wisp.ap).toBe(8);
    expect(catalog.lantern_wisp.attack.apCost).toBe(3);
    expect(catalog.ironback_boar.bindingCost).toBe(50);
    expect(catalog.ironback_boar.ap).toBe(8);
    expect(catalog.ironback_boar.attack.apCost).toBe(4);
    expect(catalog.ironback_boar.armor).toBe(2);
    expect(catalog.ash_golem.bindingCost).toBe(65);
    expect(catalog.ash_golem.unlockLevel).toBe(2);
    expect(catalog.ash_golem.maxHp).toBe(115);
    expect(catalog.ash_golem.ap).toBe(8);
    expect(catalog.ash_golem.armor).toBe(3);
    expect(catalog.ash_golem.attack.apCost).toBe(4);
  });

  it("accepts flexible custom templates including zero cost and arbitrary damage strings", () => {
    const catalog = createConstructCatalog([
      {
        ...baseTemplate,
        id: "scout_mote",
        bindingCost: 0,
        ap: 0,
        attack: { type: "support", damage: "none", range: 0 },
        tags: [],
        lore: "",
      },
    ]);

    expect(catalog.scout_mote.bindingCost).toBe(0);
    expect(catalog.scout_mote.attack.type).toBe("support");
    expect(catalog.scout_mote.attack.damage).toBe("none");
  });

  it("returns a frozen, JSON-serializable plain object", () => {
    const catalog = createConstructCatalog([baseTemplate]);

    expect(Object.isFrozen(catalog)).toBe(true);
    expect(JSON.parse(JSON.stringify(catalog))).toEqual(catalog);
  });

  it("rejects duplicate template IDs", () => {
    expect(() =>
      createConstructCatalog([baseTemplate, { ...baseTemplate, name: "Dup" }])
    ).toThrow(/Duplicate construct template id: "test_golem"/);
  });

  it("rejects negative or non-integer bindingCost", () => {
    expect(() =>
      createConstructCatalog([{ ...baseTemplate, bindingCost: -1 }])
    ).toThrow();
    expect(() =>
      createConstructCatalog([{ ...baseTemplate, bindingCost: 12.5 }])
    ).toThrow();
  });

  it("rejects blank strings for required fields", () => {
    expect(() =>
      createConstructCatalog([{ ...baseTemplate, id: "   " }])
    ).toThrow();
    expect(() =>
      createConstructCatalog([{ ...baseTemplate, name: "" }])
    ).toThrow();
    expect(() =>
      createConstructCatalog([
        {
          ...baseTemplate,
          attack: { ...baseTemplate.attack, damage: "   " },
        },
      ])
    ).toThrow();
    expect(() =>
      createConstructCatalog([
        {
          ...baseTemplate,
          attack: { ...baseTemplate.attack, type: "" },
        },
      ])
    ).toThrow();
  });

  it("rejects invalid tier, maxHp, ap, range, and non-array inputs", () => {
    expect(() =>
      createConstructCatalog([{ ...baseTemplate, tier: 0 }])
    ).toThrow();
    expect(() =>
      createConstructCatalog([{ ...baseTemplate, maxHp: 0 }])
    ).toThrow();
    expect(() =>
      createConstructCatalog([{ ...baseTemplate, ap: -2 }])
    ).toThrow();
    expect(() =>
      createConstructCatalog([
        {
          ...baseTemplate,
          attack: { ...baseTemplate.attack, range: -1 },
        },
      ])
    ).toThrow();
    expect(() => createConstructCatalog({})).toThrow();
  });
});

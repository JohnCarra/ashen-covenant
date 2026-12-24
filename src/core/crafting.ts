import { z } from "zod";
import { getCombatOutcome } from "./combat";
import { manhattanDistance, type Position } from "./grid";
import {
  addItemToInventory,
  formatItemBonusSummary,
  getItemQuantity,
  removeItemFromInventory,
  type ItemCatalog,
  type ItemDefinition,
} from "./items";
import {
  NonBlankStringSchema,
  appendLog,
  fail,
  type GameSessionState,
  type SessionResult,
  type ZoneForge,
} from "./sessionShared";
import { formatGoldLabel } from "./trade";

export const RecipeIngredientSchema = z.object({
  itemId: NonBlankStringSchema,
  quantity: z.number().int().min(1),
});

export const CraftingRecipeSchema = z
  .object({
    id: NonBlankStringSchema,
    name: NonBlankStringSchema,
    description: NonBlankStringSchema,
    ingredients: z.array(RecipeIngredientSchema).min(1),
    goldCost: z.number().int().min(0).default(0),
    outputItemId: NonBlankStringSchema,
    outputQuantity: z.number().int().min(1).default(1),
  })
  .superRefine((recipe, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < recipe.ingredients.length; i++) {
      const id = recipe.ingredients[i].itemId;
      if (seen.has(id)) {
        ctx.addIssue({
          code: "custom",
          path: ["ingredients", i, "itemId"],
          message: `Duplicate ingredient itemId "${id}" in recipe "${recipe.id}"`,
        });
      }
      seen.add(id);
    }
  });

export const RecipeListSchema = z.array(CraftingRecipeSchema);

export type RecipeIngredient = z.infer<typeof RecipeIngredientSchema>;
export type CraftingRecipe = z.infer<typeof CraftingRecipeSchema>;

export interface RecipeCatalog {
  readonly list: readonly CraftingRecipe[];
  readonly byId: Readonly<Record<string, CraftingRecipe>>;
}

export interface RecipeIngredientStatus {
  readonly itemId: string;
  readonly itemName: string;
  readonly required: number;
  readonly owned: number;
  readonly missing: number;
}

export interface RecipeAvailability {
  readonly recipe: CraftingRecipe;
  readonly outputItem: ItemDefinition;
  readonly outputSummary: string;
  readonly ingredients: readonly RecipeIngredientStatus[];
  readonly goldCost: number;
  readonly missingGold: number;
  readonly canCraft: boolean;
  readonly reason: string | null;
}

export function createRecipeCatalog(
  rawRecipes: unknown,
  itemCatalog?: ItemCatalog
): RecipeCatalog {
  const recipes = RecipeListSchema.parse(rawRecipes);
  const byId: Record<string, CraftingRecipe> = {};

  for (const recipe of recipes) {
    if (Object.hasOwn(byId, recipe.id)) {
      throw new Error(`Duplicate recipe id: "${recipe.id}"`);
    }
    if (itemCatalog) {
      if (!Object.hasOwn(itemCatalog, recipe.outputItemId)) {
        throw new Error(
          `Recipe "${recipe.id}" references unknown outputItemId "${recipe.outputItemId}"`
        );
      }
      for (const ingredient of recipe.ingredients) {
        if (!Object.hasOwn(itemCatalog, ingredient.itemId)) {
          throw new Error(
            `Recipe "${recipe.id}" references unknown ingredient itemId "${ingredient.itemId}"`
          );
        }
      }
    }
    byId[recipe.id] = recipe;
  }

  return Object.freeze({
    list: Object.freeze([...recipes]),
    byId: Object.freeze(byId),
  });
}

export function getForgeAt(
  session: GameSessionState,
  pos: Position
): ZoneForge | undefined {
  return session.forges.find((forge) => forge.x === pos.x && forge.y === pos.y);
}

export function isPlayerNearForge(
  session: GameSessionState,
  forgeId?: string
): boolean {
  const player = session.combat.units.find(
    (unit) => unit.isPlayer === true && unit.hp > 0
  );
  if (!player) {
    return false;
  }
  const candidates =
    forgeId !== undefined
      ? session.forges.filter((f) => f.id === forgeId)
      : session.forges;
  return candidates.some(
    (forge) => manhattanDistance(player.position, { x: forge.x, y: forge.y }) <= 1
  );
}

export function describeForgeTooltip(forge: ZoneForge): string {
  return `${forge.name} · Click to Forge Gear & Bombs`;
}

export function getAvailableRecipes(
  session: GameSessionState,
  recipeCatalog: RecipeCatalog,
  itemCatalog: ItemCatalog
): readonly RecipeAvailability[] {
  const isDefeated = getCombatOutcome(session.combat) === "defeat";
  const inCombat = session.mode !== "exploration";
  const results: RecipeAvailability[] = [];

  for (const recipe of recipeCatalog.list) {
    if (!Object.hasOwn(itemCatalog, recipe.outputItemId)) {
      continue;
    }
    const outputItem = itemCatalog[recipe.outputItemId];
    const ingredients: RecipeIngredientStatus[] = recipe.ingredients.map(
      (ing) => {
        const owned = getItemQuantity(session.inventory, ing.itemId);
        const missing = Math.max(0, ing.quantity - owned);
        const itemName = Object.hasOwn(itemCatalog, ing.itemId)
          ? itemCatalog[ing.itemId].name
          : ing.itemId;
        return {
          itemId: ing.itemId,
          itemName,
          required: ing.quantity,
          owned,
          missing,
        };
      }
    );

    const missingGold = Math.max(0, recipe.goldCost - session.gold);
    const firstMissingIng = ingredients.find((ing) => ing.missing > 0);

    let reason: string | null = null;
    if (isDefeated) {
      reason = "Cannot craft while defeated.";
    } else if (inCombat) {
      reason = "Forging is only available in Peace Mode.";
    } else if (firstMissingIng) {
      reason = `Need ${firstMissingIng.missing} more ${firstMissingIng.itemName}`;
    } else if (missingGold > 0) {
      reason = `Need ${formatGoldLabel(missingGold)} more`;
    }

    results.push({
      recipe,
      outputItem,
      outputSummary: formatItemBonusSummary(outputItem),
      ingredients,
      goldCost: recipe.goldCost,
      missingGold,
      canCraft: reason === null,
      reason,
    });
  }

  return results;
}

export function craftRecipe(
  session: GameSessionState,
  recipeId: string,
  recipeCatalog: RecipeCatalog,
  itemCatalog: ItemCatalog
): SessionResult<{
  readonly session: GameSessionState;
  readonly recipe: CraftingRecipe;
  readonly craftedItem: ItemDefinition;
  readonly quantity: number;
}> {
  if (getCombatOutcome(session.combat) === "defeat") {
    return fail("UNIT_DEAD", "Cannot craft while defeated.");
  }
  if (session.mode !== "exploration") {
    return fail(
      "NOT_EXPLORATION_MODE",
      "Forging is only available in Peace Mode."
    );
  }
  if (!Object.hasOwn(recipeCatalog.byId, recipeId)) {
    return fail("UNKNOWN_RECIPE", `Unknown recipe "${recipeId}".`);
  }

  const recipe = recipeCatalog.byId[recipeId];
  if (!Object.hasOwn(itemCatalog, recipe.outputItemId)) {
    return fail(
      "UNKNOWN_ITEM",
      `Recipe "${recipe.id}" outputs unknown item "${recipe.outputItemId}".`
    );
  }

  // Validate ALL ingredients and Gold up front for atomic failure semantics
  for (const ing of recipe.ingredients) {
    const owned = getItemQuantity(session.inventory, ing.itemId);
    if (owned < ing.quantity) {
      const ingName = Object.hasOwn(itemCatalog, ing.itemId)
        ? itemCatalog[ing.itemId].name
        : ing.itemId;
      return fail(
        "MISSING_INGREDIENTS",
        `Need ${ing.quantity} ${ingName} (carry ${owned}).`
      );
    }
  }

  if (session.gold < recipe.goldCost) {
    return fail(
      "INSUFFICIENT_GOLD",
      `Need ${formatGoldLabel(recipe.goldCost)} (${formatGoldLabel(session.gold)} carried).`
    );
  }

  let nextInventory = session.inventory;
  for (const ing of recipe.ingredients) {
    nextInventory = removeItemFromInventory(
      nextInventory,
      ing.itemId,
      ing.quantity
    );
  }
  nextInventory = addItemToInventory(
    nextInventory,
    recipe.outputItemId,
    recipe.outputQuantity
  );

  const craftedItem = itemCatalog[recipe.outputItemId];
  const qtyTag = recipe.outputQuantity > 1 ? ` ×${recipe.outputQuantity}` : "";
  const goldTag =
    recipe.goldCost > 0 ? ` (-${formatGoldLabel(recipe.goldCost)})` : "";

  return {
    ok: true,
    recipe,
    craftedItem,
    quantity: recipe.outputQuantity,
    session: {
      ...session,
      gold: session.gold - recipe.goldCost,
      inventory: nextInventory,
      log: appendLog(
        session.log,
        `Forged ${craftedItem.name}${qtyTag} at the anvil${goldTag}.`
      ),
    },
  };
}

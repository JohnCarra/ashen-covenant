import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import {
  createFactionCatalog,
  createGameSession,
  createZoneCatalog,
  markPrologueSeen,
  serializeSession,
  type GameSessionState,
} from "../../src/core";

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(TEST_DIR, "../../data");
const SAVE_STORAGE_KEY = "ashen_covenant_save_v2";

// Must match src/render/isoProjection.ts (BASE_TILE_W = 72, BASE_TILE_H = 36, DEFAULT_ZOOM = 1.0).
const HALF_TILE_W = 36;
const HALF_TILE_H = 18;
const VIEWPORT_W = 1280;
const VIEWPORT_H = 720;

function readJson(relPath: string): unknown {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, relPath), "utf8"));
}

const factionCatalog = createFactionCatalog(readJson("factions.json"));
const smokeZoneCatalog = createZoneCatalog([
  readJson("zones/foundry_cellar.json"),
  readJson("zones/ash_gate_camp.json"),
  readJson("zones/ashfall_outpost.json"),
]);

/**
 * Projects a target tile to viewport pixel coordinates when the camera is centered on
 * `cameraCenterTile` at default zoom (1.0) inside a 1280x720 viewport.
 */
function tileToViewportPoint(
  cameraCenterTile: { readonly x: number; readonly y: number },
  targetTile: { readonly x: number; readonly y: number }
): { readonly x: number; readonly y: number } {
  const camWx = (cameraCenterTile.x - cameraCenterTile.y) * HALF_TILE_W;
  const camWy = (cameraCenterTile.x + cameraCenterTile.y) * HALF_TILE_H;
  const targetWx = (targetTile.x - targetTile.y) * HALF_TILE_W;
  const targetWy = (targetTile.x + targetTile.y) * HALF_TILE_H;
  return {
    x: VIEWPORT_W / 2 + (targetWx - camWx),
    y: VIEWPORT_H / 2 + (targetWy - camWy),
  };
}

function createClearedCellarNearExitGateSave(): string {
  const base = markPrologueSeen(
    createGameSession(smokeZoneCatalog.foundry_cellar, factionCatalog)
  );
  const prepared: GameSessionState = {
    ...base,
    visitedZones: ["foundry_quarters", "foundry_cellar"],
    combat: {
      ...base.combat,
      units: base.combat.units.map((u) => {
        if (u.isPlayer) {
          return { ...u, position: { x: 26, y: 15 } };
        }
        return u.faction === "enemy" ? { ...u, hp: 0 } : u;
      }),
    },
  };
  return serializeSession(prepared);
}

function createAshGateCampSave(): string {
  const base = markPrologueSeen(
    createGameSession(smokeZoneCatalog.ash_gate_camp, factionCatalog)
  );
  const prepared: GameSessionState = {
    ...base,
    visitedZones: [
      "foundry_quarters",
      "foundry_cellar",
      "foundry_courtyard",
      "ash_gate_camp",
    ],
  };
  return serializeSession(prepared);
}

function createAshfallOutpostSave(): string {
  const base = markPrologueSeen(
    createGameSession(smokeZoneCatalog.ashfall_outpost, factionCatalog)
  );
  const prepared: GameSessionState = {
    ...base,
    visitedZones: [
      "foundry_quarters",
      "foundry_cellar",
      "foundry_courtyard",
      "wardens_gate",
      "ashfall_outpost",
    ],
  };
  return serializeSession(prepared);
}

interface RuntimeDiagnostics {
  readonly pageErrors: string[];
  readonly consoleErrors: string[];
  readonly maskWarnings: string[];
  readonly failedRequests: string[];
}

function attachDiagnostics(page: Page): RuntimeDiagnostics {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const maskWarnings: string[] = [];
  const failedRequests: string[] = [];

  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    } else if (msg.type() === "warning" && /mask|destroy/i.test(msg.text())) {
      maskWarnings.push(msg.text());
    }
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && !response.url().includes("favicon")) {
      failedRequests.push(`${response.status()} ${response.url()}`);
    }
  });

  return { pageErrors, consoleErrors, maskWarnings, failedRequests };
}

function assertCleanDiagnostics(diag: RuntimeDiagnostics): void {
  expect(diag.pageErrors, "Expected zero uncaught pageerror events").toEqual([]);
  expect(diag.consoleErrors, "Expected zero console.error messages").toEqual([]);
  expect(diag.maskWarnings, "Expected zero PixiJS mask/destroy warnings").toEqual([]);
  expect(diag.failedRequests, "Expected zero failed HTTP asset/module requests").toEqual([]);
}

test.describe("Ashen Covenant — Browser E2E Smoke Suite", () => {
  test("new game -> character creation -> prologue -> Apprentice Quarters -> descend into Cellar", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);

    await page.goto("/");

    // 1. Title screen
    await expect(page.getByRole("heading", { name: "Ashen Covenant" })).toBeVisible();
    const newGameBtn = page.getByRole("button", { name: "New Game" });
    await expect(newGameBtn).toBeVisible();
    await newGameBtn.click();

    // 2. Character creation
    await expect(page.getByRole("heading", { name: "Create Your Character" })).toBeVisible();
    await page.locator(".crpg-input").fill("Vaelen");
    await page.getByRole("button", { name: "Increase Vitality" }).click();
    await page.getByRole("button", { name: "Increase Soul-Breath" }).click();
    await page.getByRole("button", { name: "Increase Power" }).click();
    await expect(page.getByText("0 / 3 left")).toBeVisible();

    const beginBtn = page.getByRole("button", { name: "Begin Descent" });
    await expect(beginBtn).toBeEnabled();
    await beginBtn.click();

    // 3. 3-Slide Prologue overlay
    const prologueDialog = page.getByRole("dialog");
    await expect(prologueDialog).toBeVisible();
    await expect(prologueDialog.getByText("The Debt & The Seal")).toBeVisible();
    await expect(prologueDialog.getByText("1 / 3")).toBeVisible();
    await expect(prologueDialog.getByText(/Vaelen — Indentured/)).toBeVisible();

    await page.getByRole("button", { name: "Next" }).click();
    await expect(prologueDialog.getByText("The Foundry Indenture")).toBeVisible();
    await expect(prologueDialog.getByText("2 / 3")).toBeVisible();

    await page.getByRole("button", { name: "Next" }).click();
    await expect(prologueDialog.getByText("The Night the Kilns Broke")).toBeVisible();
    await expect(prologueDialog.getByText("3 / 3")).toBeVisible();

    await page.getByRole("button", { name: "Enter Apprentice Quarters" }).click();

    // 4. First-visit Zone Transition card for Apprentice Quarters
    const quartersCard = page.getByRole("dialog", { name: "Apprentice Quarters" });
    await expect(quartersCard).toBeVisible();
    await expect(quartersCard.getByText("Act I: The Broken Kilns")).toBeVisible();
    await quartersCard.getByRole("button", { name: "Continue" }).click();
    await expect(quartersCard).toBeHidden();

    // 5. Verify live canvas & HUD rendered cleanly in foundry_quarters
    const gameCanvas = page.locator("#game-canvas");
    await expect(gameCanvas).toBeVisible();
    const canvasBox = await gameCanvas.boundingBox();
    expect(canvasBox).not.toBeNull();
    expect(canvasBox!.width).toBeGreaterThanOrEqual(800);
    expect(canvasBox!.height).toBeGreaterThanOrEqual(500);

    await expect(page.locator(".roster-title")).toHaveText("Party");
    await expect(page.getByRole("button", { name: "Journal [J]" })).toBeVisible();

    // Verify PARTY header, [Q/E] badge, and selected portrait card fit cleanly without left-edge clipping
    const rosterStackBox = await page.locator(".roster-stack").boundingBox();
    const rosterHeaderBox = await page.locator(".roster-header").boundingBox();
    const rosterHintBox = await page.locator(".roster-hint").boundingBox();
    const selectedPortraitBox = await page.locator(".portrait-card.selected").boundingBox();
    expect(rosterStackBox).not.toBeNull();
    expect(rosterHeaderBox).not.toBeNull();
    expect(rosterHintBox).not.toBeNull();
    expect(selectedPortraitBox).not.toBeNull();
    expect(rosterHintBox!.x + rosterHintBox!.width).toBeLessThanOrEqual(
      rosterHeaderBox!.x + rosterHeaderBox!.width + 1
    );
    expect(selectedPortraitBox!.x).toBeGreaterThanOrEqual(rosterStackBox!.x + 3);
    expect(selectedPortraitBox!.x + selectedPortraitBox!.width).toBeLessThanOrEqual(
      rosterStackBox!.x + rosterStackBox!.width + 1
    );

    // Verify compact idle HUD bottom dock height and collapsible Combat Log
    const bottomDock = page.locator(".bottom-dock");
    const idleDockBox = await bottomDock.boundingBox();
    expect(idleDockBox).not.toBeNull();
    expect(idleDockBox!.height).toBeLessThan(165);
    await expect(page.locator(".chronicle-box")).toHaveClass(/chronicle-collapsed/);

    await page.getByRole("button", { name: "Expand Combat Log" }).click();
    await expect(page.locator(".chronicle-box")).toHaveClass(/chronicle-expanded/);
    await page.getByRole("button", { name: "Collapse Combat Log" }).click();
    await expect(page.locator(".chronicle-box")).toHaveClass(/chronicle-collapsed/);

    // Verify crisp pixel-friendly zoom presets (100% -> 150% -> 200% -> 150% -> 100%)
    const zoomResetBtn = page.locator(".minimap-zoom-reset");
    await expect(zoomResetBtn).toHaveText("100%");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(zoomResetBtn).toHaveText("150%");
    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(zoomResetBtn).toHaveText("200%");
    await page.getByRole("button", { name: "Zoom out" }).click();
    await expect(zoomResetBtn).toHaveText("150%");
    await zoomResetBtn.click();
    await expect(zoomResetBtn).toHaveText("100%");

    // Verify System Menu drawer consolidates Save/Load/New, Effects toggle & Audio sliders
    await page.getByRole("button", { name: "System Menu" }).click();
    const sysDialog = page.getByRole("dialog", { name: "System Menu" });
    await expect(sysDialog).toBeVisible();
    await expect(sysDialog.getByRole("button", { name: "Save" })).toBeVisible();
    await expect(sysDialog.getByRole("button", { name: "Load" })).toBeVisible();
    await expect(sysDialog.getByRole("button", { name: "New Game" })).toBeVisible();
    const effectsToggle = sysDialog.getByRole("button", { name: /Effects:/ });
    await expect(effectsToggle).toHaveText("Effects: High");
    await effectsToggle.click();
    await expect(effectsToggle).toHaveText("Effects: Reduced");
    await effectsToggle.click();
    await expect(effectsToggle).toHaveText("Effects: High");
    await sysDialog.getByRole("button", { name: "Close System Menu" }).click();
    await expect(sysDialog).toBeHidden();

    // Verify current zone via Journal modal, then close it
    await page.getByRole("button", { name: "Journal [J]" }).click();
    const journalModal = page.getByRole("dialog", { name: "Journal, Quests and Factions" });
    await expect(journalModal).toBeVisible();
    await expect(journalModal.getByText(/Apprentice Quarters/)).toBeVisible();
    await journalModal.getByRole("button", { name: "Close Journal" }).click();
    await expect(journalModal).toBeHidden();

    // 6. Walk past Taskmaster Brann to (8, 5), recenter camera, then click the eastern exit (11, 6)
    const midPoint = tileToViewportPoint({ x: 2, y: 6 }, { x: 8, y: 5 });
    await page.mouse.click(midPoint.x, midPoint.y);
    await page.waitForTimeout(1800);
    await page.getByRole("button", { name: "Center (C)" }).click();

    const exitPoint = tileToViewportPoint({ x: 8, y: 5 }, { x: 11, y: 6 });
    await page.mouse.click(exitPoint.x, exitPoint.y);

    const cellarCard = page.getByRole("dialog", { name: "The Ash-Foundry Cellar" });
    await expect(cellarCard).toBeVisible({ timeout: 10_000 });
    await cellarCard.getByRole("button", { name: "Continue" }).click();
    await expect(cellarCard).toBeHidden();

    // Confirm Journal now reflects The Ash-Foundry Cellar
    await page.getByRole("button", { name: "Journal [J]" }).click();
    await expect(journalModal).toBeVisible();
    await expect(journalModal.getByText(/The Ash-Foundry Cellar/)).toBeVisible();
    await journalModal.getByRole("button", { name: "Close Journal" }).click();

    assertCleanDiagnostics(diag);
  });

  test("foundry_cellar Exit Gate (29, 15) transitions cleanly into Foundry Courtyard", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    const cellarSave = createClearedCellarNearExitGateSave();

    await page.addInitScript(
      ({ key, value }) => {
        window.localStorage.setItem(key, value);
      },
      { key: SAVE_STORAGE_KEY, value: cellarSave }
    );

    await page.goto("/");

    const continueBtn = page.getByRole("button", { name: "Continue" });
    await expect(continueBtn).toBeVisible();
    await continueBtn.click();

    // Verify we loaded into The Ash-Foundry Cellar
    await expect(page.locator("#game-canvas")).toBeVisible();
    await page.getByRole("button", { name: "Journal [J]" }).click();
    const journalModal = page.getByRole("dialog", { name: "Journal, Quests and Factions" });
    await expect(journalModal.getByText(/The Ash-Foundry Cellar/)).toBeVisible();
    await journalModal.getByRole("button", { name: "Close Journal" }).click();
    await expect(journalModal).toBeHidden();

    // Click the restored Exit Gate at (29, 15) from player position (26, 15)
    const exitGatePoint = tileToViewportPoint({ x: 26, y: 15 }, { x: 29, y: 15 });
    await page.mouse.click(exitGatePoint.x, exitGatePoint.y);

    const courtyardCard = page.getByRole("dialog", { name: "Foundry Courtyard" });
    await expect(courtyardCard).toBeVisible({ timeout: 10_000 });
    await courtyardCard.getByRole("button", { name: "Continue" }).click();
    await expect(courtyardCard).toBeHidden();

    // Confirm Journal now reflects Foundry Courtyard
    await page.getByRole("button", { name: "Journal [J]" }).click();
    await expect(journalModal.getByText(/Foundry Courtyard/)).toBeVisible();
    await journalModal.getByRole("button", { name: "Close Journal" }).click();

    assertCleanDiagnostics(diag);
  });

  test("Ash-Gate Camp stays responsive under Peace-mode town AI with bounded DOM node count", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    const campSave = createAshGateCampSave();

    await page.addInitScript(
      ({ key, value }) => {
        window.localStorage.setItem(key, value);
      },
      { key: SAVE_STORAGE_KEY, value: campSave }
    );

    await page.goto("/");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator("#game-canvas")).toBeVisible();

    // Confirm loaded into Ash-Gate Camp
    await page.getByRole("button", { name: "Journal [J]" }).click();
    const journalModal = page.getByRole("dialog", { name: "Journal, Quests and Factions" });
    await expect(journalModal.getByText(/Ash-Gate Camp/)).toBeVisible();
    await journalModal.getByRole("button", { name: "Close Journal" }).click();
    await expect(journalModal).toBeHidden();

    const initialDomCount = await page.evaluate(() => document.querySelectorAll("*").length);

    // Click a nearby walkable tile in camp to drive exploration movement and town NPC ticks
    const campStart = smokeZoneCatalog.ash_gate_camp.playerStart;
    const stepPoint = tileToViewportPoint(campStart, {
      x: campStart.x,
      y: campStart.y - 2,
    });
    await page.mouse.click(stepPoint.x, stepPoint.y);

    // Verify requestAnimationFrame loop remains responsive over ~1.2s without runaway DOM growth
    const metrics = await page.evaluate(
      () =>
        new Promise<{ frames: number; domCount: number }>((resolve) => {
          let frames = 0;
          const start = performance.now();
          function tick(now: number): void {
            frames++;
            if (now - start >= 1200) {
              resolve({ frames, domCount: document.querySelectorAll("*").length });
              return;
            }
            window.requestAnimationFrame(tick);
          }
          window.requestAnimationFrame(tick);
        })
    );

    expect(metrics.frames, "Render loop should stay responsive in town/camp").toBeGreaterThanOrEqual(
      15
    );
    expect(metrics.domCount, "Total DOM nodes should stay tightly bounded").toBeLessThan(500);
    expect(
      Math.abs(metrics.domCount - initialDomCount),
      "Peace-mode town rendering should not accumulate DOM nodes"
    ).toBeLessThanOrEqual(25);

    assertCleanDiagnostics(diag);
  });

  test("Ashfall Outpost renders cleanly in dedicated daylight mode with Effects toggle and zero warnings", async ({
    page,
  }) => {
    const diag = attachDiagnostics(page);
    const outpostSave = createAshfallOutpostSave();

    await page.addInitScript(
      ({ key, value }) => {
        window.localStorage.setItem(key, value);
      },
      { key: SAVE_STORAGE_KEY, value: outpostSave }
    );

    await page.goto("/");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.locator("#game-canvas")).toBeVisible();

    // Confirm loaded into Ashfall Outpost (daylight hub town)
    await page.getByRole("button", { name: "Journal [J]" }).click();
    const journalModal = page.getByRole("dialog", { name: "Journal, Quests and Factions" });
    await expect(journalModal.locator(".modal-text").getByText(/Ashfall Outpost/)).toBeVisible();
    await journalModal.getByRole("button", { name: "Close Journal" }).click();
    await expect(journalModal).toBeHidden();

    // Toggle Effects: High -> Reduced -> High in daylight mode (exercises cloud shadow & filter bypass)
    await page.getByRole("button", { name: "System Menu" }).click();
    const sysDialog = page.getByRole("dialog", { name: "System Menu" });
    const effectsToggle = sysDialog.getByRole("button", { name: /Effects:/ });
    await effectsToggle.click();
    await expect(effectsToggle).toHaveText("Effects: Reduced");
    await page.waitForTimeout(250);
    await effectsToggle.click();
    await expect(effectsToggle).toHaveText("Effects: High");
    await sysDialog.getByRole("button", { name: "Close System Menu" }).click();

    // Walk in town and verify smooth frame loop
    const outpostStart = smokeZoneCatalog.ashfall_outpost.playerStart;
    const walkTarget = tileToViewportPoint(outpostStart, {
      x: outpostStart.x,
      y: outpostStart.y - 2,
    });
    await page.mouse.click(walkTarget.x, walkTarget.y);
    const frames = await page.evaluate(
      () =>
        new Promise<number>((resolve) => {
          let count = 0;
          const start = performance.now();
          function tick(now: number): void {
            count++;
            if (now - start >= 600) {
              resolve(count);
              return;
            }
            window.requestAnimationFrame(tick);
          }
          window.requestAnimationFrame(tick);
        })
    );
    expect(frames).toBeGreaterThanOrEqual(8);

    assertCleanDiagnostics(diag);
  });
});

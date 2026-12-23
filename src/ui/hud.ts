import { getReservedSoulBreath } from "../core/binding";
import { getCombatOutcome } from "../core/combat";
import type { ConstructCatalog } from "../core/constructs";
import {
  evaluateDialogueChoices,
  type DialogueCatalog,
} from "../core/dialogue";
import { getStandingTier, type FactionCatalog } from "../core/factions";
import type { GameSessionState } from "../core/session";
import { inferFigureKind, renderPortraitCanvas } from "../render/sprites";

export interface HudCallbacks {
  readonly onSelectUnit: (unitId: string) => void;
  readonly onShape: (templateId: string) => void;
  readonly onUnbind: (instanceId: string) => void;
  readonly onToggleShapeMenu: () => void;
  readonly onToggleJournal: () => void;
  readonly onToggleMode: () => void;
  readonly onEndTurn: () => void;
  readonly onRecenter: () => void;
  readonly onSave: () => void;
  readonly onLoad: () => void;
  readonly onNewGame: () => void;
  readonly onChooseDialogue: (choiceId: string) => void;
  readonly onCloseDialogue: () => void;
  readonly onDrinkPedestal: () => void;
  readonly onClosePedestal: () => void;
}

export interface HudViewState {
  readonly session: GameSessionState;
  readonly constructCatalog: ConstructCatalog;
  readonly factionCatalog: FactionCatalog;
  readonly dialogueCatalog: DialogueCatalog;
  readonly hasSave: boolean;
  readonly shapeMenuOpen: boolean;
  readonly journalOpen: boolean;
  readonly zoom: number;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export interface HudRoots {
  readonly layer: HTMLDivElement;
  readonly roster: HTMLDivElement;
  readonly minimapFrame: HTMLDivElement;
  readonly minimapCanvas: HTMLCanvasElement;
  readonly minimapZoomLabel: HTMLSpanElement;
  readonly bannerSlot: HTMLDivElement;
  readonly bottomDock: HTMLDivElement;
  readonly modalSlot: HTMLDivElement;
}

export function createHudRoots(onRecenter: () => void): HudRoots {
  const layer = el("div", "hud-layer");

  const roster = el("div", "roster-stack hud-interactive");

  const minimapFrame = el("div", "minimap-frame crpg-frame hud-interactive");
  const mmHeader = el("div", "minimap-header");
  mmHeader.appendChild(el("span", undefined, "Area Map"));
  const centerBtn = el("button", "crpg-btn crpg-btn-sm", "Center (C)");
  centerBtn.onclick = onRecenter;
  mmHeader.appendChild(centerBtn);

  const minimapCanvas = el("canvas");
  minimapCanvas.id = "minimap-canvas";
  minimapCanvas.width = 156;
  minimapCanvas.height = 156;

  const mmFooter = el("div", "minimap-footer");
  mmFooter.appendChild(el("span", undefined, "Click/Drag to Pan"));
  const minimapZoomLabel = el("span", undefined, "1.0×");
  mmFooter.appendChild(minimapZoomLabel);

  minimapFrame.append(mmHeader, minimapCanvas, mmFooter);

  const bannerSlot = el("div");
  const bottomDock = el("div", "bottom-dock hud-interactive");
  const modalSlot = el("div");

  layer.append(roster, minimapFrame, bannerSlot, bottomDock, modalSlot);

  return {
    layer,
    roster,
    minimapFrame,
    minimapCanvas,
    minimapZoomLabel,
    bannerSlot,
    bottomDock,
    modalSlot,
  };
}

export function renderHud(
  roots: HudRoots,
  view: HudViewState,
  callbacks: HudCallbacks
): void {
  const { session, constructCatalog, factionCatalog, dialogueCatalog } = view;
  const binding = session.combat.bindingState;
  const reserved = getReservedSoulBreath(binding);
  const outcome = getCombatOutcome(session.combat);

  roots.minimapZoomLabel.textContent = `${view.zoom.toFixed(2)}×`;

  // --- Top-Left Roster ---
  roots.roster.replaceChildren();
  const partyUnits = session.combat.units.filter(
    (u) => u.faction === "player" && u.hp > 0
  );

  for (const unit of partyUnits) {
    const card = el(
      "div",
      `portrait-card crpg-frame${unit.id === session.selectedUnitId ? " selected" : ""}`
    );
    card.onclick = () => callbacks.onSelectUnit(unit.id);

    const pCanvas = el("canvas", "portrait-canvas");
    pCanvas.width = 48;
    pCanvas.height = 54;
    renderPortraitCanvas(
      pCanvas,
      inferFigureKind(unit.name, { isPlayer: unit.isPlayer })
    );
    card.appendChild(pCanvas);

    const vbars = el("div", "vbars");
    const hpBar = el("div", "vbar");
    hpBar.title = `HP ${unit.hp}/${unit.maxHp}`;
    const hpFill = el("div", "vbar-fill vbar-hp");
    hpFill.style.height = `${Math.max(0, Math.min(100, (unit.hp / unit.maxHp) * 100))}%`;
    hpBar.appendChild(hpFill);
    vbars.appendChild(hpBar);

    if (unit.isPlayer) {
      const sbBar = el("div", "vbar");
      sbBar.title = `Soul-Breath ${binding.currentSoulBreath} avail / ${reserved} locked / ${binding.maxSoulBreath} max`;
      const denom = Math.max(1, binding.maxSoulBreath);
      const resFill = el("div", "vbar-fill vbar-res");
      resFill.style.height = `${Math.max(0, Math.min(100, (reserved / denom) * 100))}%`;
      const availFill = el("div", "vbar-fill vbar-sb");
      availFill.style.height = `${Math.max(0, Math.min(100, (binding.currentSoulBreath / denom) * 100))}%`;
      sbBar.append(resFill, availFill);
      vbars.appendChild(sbBar);
    }
    card.appendChild(vbars);

    const meta = el("div", "portrait-meta");
    meta.appendChild(el("div", "portrait-name", unit.name));
    meta.appendChild(
      el("div", "portrait-stat", `HP ${unit.hp}/${unit.maxHp}`)
    );

    if (unit.isPlayer) {
      meta.appendChild(
        el(
          "div",
          "portrait-stat",
          `SB ${binding.currentSoulBreath}/${binding.maxSoulBreath}`
        )
      );
      meta.appendChild(
        el(
          "div",
          "portrait-stat",
          session.mode === "combat"
            ? `AP ${unit.currentAp}/${unit.maxAp}`
            : `Corrupt ${session.factions.corruption}`
        )
      );
    } else {
      meta.appendChild(
        el(
          "div",
          "portrait-stat",
          session.mode === "combat"
            ? `AP ${unit.currentAp}/${unit.maxAp}`
            : `${unit.attack.damage} rng ${unit.attack.range}`
        )
      );
      if (unit.boundInstanceId) {
        const unbindBtn = el("button", "portrait-unbind", "Unbind");
        unbindBtn.onclick = (event) => {
          event.stopPropagation();
          callbacks.onUnbind(unit.boundInstanceId!);
        };
        meta.appendChild(unbindBtn);
      }
    }

    card.appendChild(meta);
    roots.roster.appendChild(card);
  }

  // --- Top-Center Status Banner ---
  roots.bannerSlot.replaceChildren();
  if (outcome === "defeat") {
    const banner = el("div", "zone-banner crpg-frame zone-banner-defeat hud-interactive");
    banner.appendChild(el("span", undefined, "Your Artificer fell in the Foundry."));
    const retry = el("button", "crpg-btn crpg-btn-sm", "New Game");
    retry.onclick = callbacks.onNewGame;
    banner.appendChild(retry);
    roots.bannerSlot.appendChild(banner);
  } else if (session.zoneCleared) {
    const banner = el("div", "zone-banner crpg-frame zone-banner-victory hud-interactive");
    const msg =
      session.zoneClearReason === "exit_reached"
        ? "Foundry Exit Gate reached — Zone Cleared!"
        : "Foundry guards defeated — head east to the Gate!";
    banner.appendChild(el("span", undefined, msg));
    const saveNow = el("button", "crpg-btn crpg-btn-sm", "Save");
    saveNow.onclick = callbacks.onSave;
    banner.appendChild(saveNow);
    roots.bannerSlot.appendChild(banner);
  }

  // --- Bottom-Center Chronicle & Hotbar ---
  roots.bottomDock.replaceChildren();

  const chronicle = el("div", "chronicle-box crpg-frame");
  const recent = [...session.log].reverse().slice(0, 12);
  for (const entry of recent) {
    chronicle.appendChild(el("div", "chronicle-entry", entry));
  }
  roots.bottomDock.appendChild(chronicle);

  const hotbar = el("div", "hotbar crpg-frame");

  // Shape menu popover
  if (view.shapeMenuOpen) {
    const pop = el("div", "shape-popover crpg-frame");
    const title = el("div", "shape-popover-title");
    title.appendChild(el("span", undefined, "Shape Construct"));
    title.appendChild(
      el(
        "span",
        "shape-meta",
        `${binding.currentSoulBreath} SB · ${binding.boundConstructs.length}/${binding.maxBoundConstructs}`
      )
    );
    pop.appendChild(title);

    for (const template of Object.values(constructCatalog)) {
      const btn = el("button", "crpg-btn shape-row-btn");
      const canAfford =
        binding.currentSoulBreath >= template.bindingCost &&
        binding.boundConstructs.length < binding.maxBoundConstructs &&
        outcome !== "defeat" &&
        (session.mode !== "combat" || session.combat.activeSide === "player");
      btn.disabled = !canAfford;

      const left = el("div");
      left.appendChild(el("div", undefined, template.name));
      left.appendChild(
        el(
          "div",
          "shape-meta",
          `${template.maxHp} HP · ${template.attack.damage} · rng ${template.attack.range}`
        )
      );
      btn.appendChild(left);
      btn.appendChild(el("span", "choice-tag", `${template.bindingCost} SB`));
      btn.onclick = () => callbacks.onShape(template.id);
      pop.appendChild(btn);
    }

    hotbar.appendChild(pop);
  }

  const shapeBtn = el("button", "crpg-btn", "Shape");
  shapeBtn.onclick = callbacks.onToggleShapeMenu;

  const journalBtn = el("button", "crpg-btn", "Journal");
  journalBtn.onclick = callbacks.onToggleJournal;

  const modeBtn = el(
    "button",
    `crpg-btn mode-medallion ${session.mode === "combat" ? "mode-combat" : "mode-peace"}`,
    session.mode === "combat"
      ? `Combat · R${session.combat.round}`
      : "Peace Mode"
  );
  modeBtn.title = "Toggle Peace / Combat Mode (Space)";
  modeBtn.onclick = callbacks.onToggleMode;

  const endTurnBtn = el("button", "crpg-btn", "End Turn");
  endTurnBtn.disabled =
    session.mode !== "combat" ||
    session.combat.activeSide !== "player" ||
    outcome !== "ongoing";
  endTurnBtn.onclick = callbacks.onEndTurn;

  const saveBtn = el("button", "crpg-btn crpg-btn-sm", "Save");
  saveBtn.onclick = callbacks.onSave;

  const loadBtn = el("button", "crpg-btn crpg-btn-sm", "Load");
  loadBtn.disabled = !view.hasSave;
  loadBtn.onclick = callbacks.onLoad;

  const newBtn = el("button", "crpg-btn crpg-btn-sm", "New");
  newBtn.onclick = callbacks.onNewGame;

  hotbar.append(
    shapeBtn,
    journalBtn,
    modeBtn,
    endTurnBtn,
    saveBtn,
    loadBtn,
    newBtn
  );
  roots.bottomDock.appendChild(hotbar);

  // --- Modals ---
  roots.modalSlot.replaceChildren();

  if (session.activeDialogue) {
    const tree = dialogueCatalog[session.activeDialogue.dialogueId];
    if (tree) {
      const evaluated = evaluateDialogueChoices(
        tree,
        session.activeDialogue.nodeId,
        {
          factionState: session.factions,
          skills: session.skills,
          rngState: session.combat.rngState,
        },
        factionCatalog
      );
      if (evaluated.ok) {
        const backdrop = el("div", "modal-backdrop");
        const modal = el("div", "modal crpg-frame");
        modal.appendChild(el("h3", "modal-title", evaluated.node.speaker));
        modal.appendChild(el("p", "modal-text", evaluated.node.text));

        const list = el("div", "modal-list");
        if (evaluated.node.isTerminal) {
          const close = el("button", "crpg-btn", "Close");
          close.onclick = callbacks.onCloseDialogue;
          list.appendChild(close);
        } else {
          for (const item of evaluated.choices) {
            const btn = el("button", "crpg-btn choice-btn");
            btn.disabled = !item.available;
            if (item.skillCheckPreview) {
              const sc = item.skillCheckPreview;
              btn.appendChild(
                el(
                  "span",
                  "choice-tag",
                  `[${sc.skill.toUpperCase()} · ${sc.chancePercent}% ${sc.likelihood.replace("_", " ")}]`
                )
              );
            }
            btn.appendChild(el("span", undefined, item.choice.text));
            if (!item.available && item.failedReasons.length > 0) {
              btn.appendChild(
                el("span", "choice-reason", item.failedReasons.join(" · "))
              );
            }
            btn.onclick = () => callbacks.onChooseDialogue(item.choice.id);
            list.appendChild(btn);
          }
          const back = el("button", "crpg-btn crpg-btn-sm", "Step Away");
          back.onclick = callbacks.onCloseDialogue;
          list.appendChild(back);
        }
        modal.appendChild(list);
        backdrop.appendChild(modal);
        roots.modalSlot.appendChild(backdrop);
      }
    }
  } else if (session.activePedestal) {
    const backdrop = el("div", "modal-backdrop");
    const modal = el("div", "modal crpg-frame");
    modal.appendChild(
      el("h3", "modal-title modal-vial-title", session.activePedestal.label)
    );
    modal.appendChild(
      el(
        "p",
        "modal-text",
        "A sealed glass reliquary hums atop the soot-stained plinth. Inside swirls luminescent Marrow-ash — forbidden by the Crown, yet humming straight into your lungs."
      )
    );

    const list = el("div", "modal-list");
    const drink = el("button", "crpg-btn btn-vial choice-btn");
    drink.appendChild(el("span", undefined, "Drink the Forbidden Vial"));
    drink.appendChild(
      el(
        "span",
        "choice-tag",
        "+40 Max & Current Soul-Breath · +25 Corruption · -15 Crown's Vigil"
      )
    );
    drink.onclick = callbacks.onDrinkPedestal;

    const leave = el("button", "crpg-btn choice-btn");
    leave.appendChild(el("span", undefined, "Leave It Untouched"));
    leave.appendChild(
      el("span", "shape-meta", "The vial remains glowing if you return later.")
    );
    leave.onclick = callbacks.onClosePedestal;

    list.append(drink, leave);
    modal.appendChild(list);
    backdrop.appendChild(modal);
    roots.modalSlot.appendChild(backdrop);
  } else if (view.journalOpen) {
    const backdrop = el("div", "modal-backdrop");
    const modal = el("div", "modal crpg-frame");
    modal.appendChild(el("h3", "modal-title", "Chronicle & Five-Way Factions"));
    modal.appendChild(
      el(
        "p",
        "modal-text",
        `Corruption: ${session.factions.corruption} / 100 · Soul-Breath: ${binding.currentSoulBreath} avail / ${reserved} locked / ${binding.maxSoulBreath} max`
      )
    );

    const list = el("div", "modal-list");
    for (const faction of Object.values(factionCatalog)) {
      const standing = session.factions.standings[faction.id];
      const tier = getStandingTier(standing.reputation);
      const row = el("div", "faction-row");
      row.appendChild(el("span", undefined, faction.name));
      row.appendChild(
        el(
          "span",
          `tier-${standing.hostile ? "hostile" : tier}`,
          `${standing.reputation >= 0 ? "+" : ""}${standing.reputation} (${standing.hostile ? "HOSTILE" : tier})`
        )
      );
      list.appendChild(row);
    }

    const activeFlags = Object.entries(session.factions.flags)
      .filter(([, val]) => val)
      .map(([key]) => key);
    if (activeFlags.length > 0) {
      list.appendChild(
        el("div", "shape-meta", `World Flags: ${activeFlags.join(", ")}`)
      );
    }

    const closeBtn = el("button", "crpg-btn", "Close Journal");
    closeBtn.onclick = callbacks.onToggleJournal;
    list.appendChild(closeBtn);
    modal.appendChild(list);
    backdrop.appendChild(modal);
    roots.modalSlot.appendChild(backdrop);
  }
}

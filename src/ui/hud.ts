import {
  getEffectiveMaxSoulBreath,
  getReservedSoulBreath,
} from "../core/binding";
import { getCombatOutcome } from "../core/combat";
import type { ConstructCatalog } from "../core/constructs";
import {
  evaluateDialogueChoices,
  type DialogueCatalog,
} from "../core/dialogue";
import { getStandingTier, type FactionCatalog } from "../core/factions";
import type { GameSessionState } from "../core/session";

export interface HudCallbacks {
  readonly onShape: (templateId: string) => void;
  readonly onUnbind: (instanceId: string) => void;
  readonly onSelectUnit: (unitId: string) => void;
  readonly onTalkNpc: (npcId: string) => void;
  readonly onEndTurn: () => void;
  readonly onSave: () => void;
  readonly onLoad: () => void;
  readonly onNewGame: () => void;
  readonly onChooseDialogue: (choiceId: string) => void;
  readonly onCloseDialogue: () => void;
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

export function renderHud(
  sidebar: HTMLElement,
  topbar: HTMLElement,
  bannerSlot: HTMLElement,
  modalSlot: HTMLElement,
  session: GameSessionState,
  constructCatalog: ConstructCatalog,
  factionCatalog: FactionCatalog,
  dialogueCatalog: DialogueCatalog,
  hasSave: boolean,
  callbacks: HudCallbacks
): void {
  const outcome = getCombatOutcome(session.combat);
  const binding = session.combat.bindingState;
  const reserved = getReservedSoulBreath(binding);
  const effectiveMax = getEffectiveMaxSoulBreath(binding);
  const player = session.combat.units.find((u) => u.isPlayer === true);
  const selected =
    session.combat.units.find((u) => u.id === session.selectedUnitId) ?? player;

  // --- Top bar ---
  topbar.replaceChildren();
  const brand = el("div", "brand");
  brand.appendChild(el("h1", undefined, "Ashen Covenant"));
  brand.appendChild(
    el("div", "subtitle", `${session.zoneName} · Round ${session.combat.round}`)
  );
  topbar.appendChild(brand);

  const actions = el("div", "topbar-actions");
  actions.appendChild(
    el(
      "span",
      "badge badge-turn",
      session.combat.activeSide === "player" ? "Your Turn" : "Enemy Turn"
    )
  );
  actions.appendChild(
    el("span", "badge badge-corrupt", `Corruption: ${session.factions.corruption}`)
  );

  const saveBtn = el("button", "btn btn-sm", "Save");
  saveBtn.onclick = callbacks.onSave;
  const loadBtn = el("button", "btn btn-sm", "Load");
  loadBtn.disabled = !hasSave;
  loadBtn.onclick = callbacks.onLoad;
  const newBtn = el("button", "btn btn-sm", "New Game");
  newBtn.onclick = callbacks.onNewGame;
  actions.append(saveBtn, loadBtn, newBtn);
  topbar.appendChild(actions);

  // --- Banner ---
  bannerSlot.replaceChildren();
  if (outcome === "defeat") {
    const banner = el("div", "banner banner-defeat");
    banner.appendChild(
      el("span", undefined, "Defeated — Your Artificer fell in the Foundry.")
    );
    const restart = el("button", "btn btn-sm", "Try Again");
    restart.onclick = callbacks.onNewGame;
    banner.appendChild(restart);
    bannerSlot.appendChild(banner);
  } else if (session.zoneCleared) {
    const banner = el("div", "banner banner-victory");
    const reason =
      session.zoneClearReason === "exit_reached"
        ? "Exit gate reached!"
        : "Foundry guards defeated!";
    banner.appendChild(
      el(
        "span",
        undefined,
        `Foundry Cleared — ${reason} Save your run or keep exploring.`
      )
    );
    const saveNow = el("button", "btn btn-sm", "Save Progress");
    saveNow.onclick = callbacks.onSave;
    banner.appendChild(saveNow);
    bannerSlot.appendChild(banner);
  }

  // --- Sidebar ---
  sidebar.replaceChildren();

  // Selected Unit & Soul-Breath Panel
  const statusPanel = el("div", "panel");
  const statusHead = el("h2", undefined, selected ? selected.name : "No Unit");
  if (selected) {
    statusHead.appendChild(
      el("span", "muted", `AP ${selected.currentAp}/${selected.maxAp}`)
    );
  }
  statusPanel.appendChild(statusHead);

  if (selected) {
    const hpRow = el("div", "row muted");
    hpRow.appendChild(
      el("span", undefined, `HP ${selected.hp} / ${selected.maxHp}`)
    );
    hpRow.appendChild(
      el(
        "span",
        undefined,
        `${selected.attack.damage} · rng ${selected.attack.range} · ${selected.attack.apCost ?? 5} AP`
      )
    );
    statusPanel.appendChild(hpRow);

    const hpMeter = el("div", "meter");
    const hpFill = el("div", "meter-fill meter-hp");
    hpFill.style.width = `${Math.max(0, Math.min(100, (selected.hp / selected.maxHp) * 100))}%`;
    hpMeter.appendChild(hpFill);
    statusPanel.appendChild(hpMeter);
  }

  const sbRow = el("div", "row muted");
  sbRow.appendChild(el("span", undefined, "Soul-Breath"));
  sbRow.appendChild(
    el(
      "span",
      undefined,
      `${binding.currentSoulBreath} avail · ${reserved} locked · ${binding.maxSoulBreath} max`
    )
  );
  statusPanel.appendChild(sbRow);

  const sbMeter = el("div", "meter");
  const denom = Math.max(1, binding.maxSoulBreath);
  const availFill = el("div", "meter-fill meter-soul");
  availFill.style.width = `${Math.max(0, Math.min(100, (binding.currentSoulBreath / denom) * 100))}%`;
  const spentPct = Math.max(
    0,
    ((effectiveMax - binding.currentSoulBreath) / denom) * 100
  );
  const gapSpacer = el("div", "meter-fill");
  gapSpacer.style.width = `${spentPct}%`;
  gapSpacer.style.background = "transparent";
  const resFill = el("div", "meter-fill meter-reserved");
  resFill.style.width = `${Math.max(0, Math.min(100, (reserved / denom) * 100))}%`;
  sbMeter.append(availFill, gapSpacer, resFill);
  statusPanel.appendChild(sbMeter);

  const actionRow = el("div", "row");
  const endTurnBtn = el("button", "btn btn-primary", "End Turn");
  endTurnBtn.disabled =
    session.combat.activeSide !== "player" || outcome !== "ongoing";
  endTurnBtn.onclick = callbacks.onEndTurn;
  actionRow.appendChild(endTurnBtn);

  const firstNpc = session.npcs[0];
  if (firstNpc) {
    const talkBtn = el("button", "btn", `Talk: ${firstNpc.name}`);
    talkBtn.onclick = () => callbacks.onTalkNpc(firstNpc.id);
    actionRow.appendChild(talkBtn);
  }
  statusPanel.appendChild(actionRow);
  sidebar.appendChild(statusPanel);

  // Shape & Bindings Panel
  const shapePanel = el("div", "panel");
  const shapeHead = el("h2", undefined, "Shape Constructs");
  shapeHead.appendChild(
    el(
      "span",
      "muted",
      `${binding.boundConstructs.length}/${binding.maxBoundConstructs}`
    )
  );
  shapePanel.appendChild(shapeHead);

  const shapeGrid = el("div", "shape-grid");
  for (const template of Object.values(constructCatalog)) {
    const btn = el("button", "btn shape-btn");
    const canAfford =
      binding.currentSoulBreath >= template.bindingCost &&
      binding.boundConstructs.length < binding.maxBoundConstructs &&
      session.combat.activeSide === "player" &&
      outcome !== "defeat";
    btn.disabled = !canAfford;
    btn.appendChild(el("span", undefined, `${template.name}`));
    btn.appendChild(
      el(
        "span",
        "muted",
        `${template.bindingCost} SB · ${template.maxHp} HP · rng ${template.attack.range}`
      )
    );
    btn.onclick = () => callbacks.onShape(template.id);
    shapeGrid.appendChild(btn);
  }
  shapePanel.appendChild(shapeGrid);

  if (binding.boundConstructs.length > 0) {
    const list = el("div", "construct-list");
    for (const bound of binding.boundConstructs) {
      const unit = session.combat.units.find(
        (u) => u.boundInstanceId === bound.instanceId
      );
      const item = el(
        "div",
        `construct-item${unit && unit.id === session.selectedUnitId ? " selected" : ""}`
      );
      if (unit && unit.hp > 0) {
        item.onclick = () => callbacks.onSelectUnit(unit.id);
      }

      const info = el("div");
      info.appendChild(
        el(
          "div",
          undefined,
          `${unit?.name ?? bound.templateId} (${bound.lockedCost} SB)`
        )
      );
      info.appendChild(
        el(
          "div",
          "muted",
          unit ? `HP ${unit.hp}/${unit.maxHp} · AP ${unit.currentAp}/${unit.maxAp}` : "Offline"
        )
      );
      item.appendChild(info);

      const unbindBtn = el("button", "btn btn-sm btn-danger", "Unbind");
      unbindBtn.onclick = (event) => {
        event.stopPropagation();
        callbacks.onUnbind(bound.instanceId);
      };
      item.appendChild(unbindBtn);
      list.appendChild(item);
    }
    shapePanel.appendChild(list);
  }
  sidebar.appendChild(shapePanel);

  // Factions Panel
  const factionPanel = el("div", "panel");
  factionPanel.appendChild(el("h2", undefined, "Factions"));
  const fGrid = el("div", "factions-grid");
  for (const faction of Object.values(factionCatalog)) {
    const standing = session.factions.standings[faction.id];
    const tier = getStandingTier(standing.reputation);
    const row = el("div", "faction-row");
    row.appendChild(el("span", undefined, faction.name));
    const right = el(
      "span",
      `tier-${standing.hostile ? "hostile" : tier}`,
      `${standing.reputation >= 0 ? "+" : ""}${standing.reputation} ${standing.hostile ? "HOSTILE" : tier}`
    );
    row.appendChild(right);
    fGrid.appendChild(row);
  }
  factionPanel.appendChild(fGrid);
  sidebar.appendChild(factionPanel);

  // Combat Log Panel
  const logPanel = el("div", "panel");
  logPanel.appendChild(el("h2", undefined, "Chronicle"));
  const logBox = el("div", "log-box");
  const recent = [...session.log].reverse();
  for (const entry of recent) {
    logBox.appendChild(el("div", "log-entry", entry));
  }
  logPanel.appendChild(logBox);
  sidebar.appendChild(logPanel);

  // --- Dialogue Modal ---
  modalSlot.replaceChildren();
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
        const modal = el("div", "modal");
        modal.appendChild(el("h3", "modal-speaker", evaluated.node.speaker));
        modal.appendChild(el("p", "modal-text", evaluated.node.text));

        const choiceList = el("div", "choice-list");
        if (evaluated.node.isTerminal) {
          const closeBtn = el("button", "btn btn-primary", "Close");
          closeBtn.onclick = callbacks.onCloseDialogue;
          choiceList.appendChild(closeBtn);
        } else {
          for (const item of evaluated.choices) {
            const btn = el("button", "btn choice-btn");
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
            choiceList.appendChild(btn);
          }
          const dismiss = el("button", "btn btn-sm", "Step Away");
          dismiss.onclick = callbacks.onCloseDialogue;
          choiceList.appendChild(dismiss);
        }
        modal.appendChild(choiceList);
        backdrop.appendChild(modal);
        modalSlot.appendChild(backdrop);
      }
    }
  }
}

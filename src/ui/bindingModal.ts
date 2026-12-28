import {
  getEffectiveMaxSoulBreath,
  getReservedSoulBreath,
} from "../core/binding";
import { getCombatOutcome } from "../core/combat";
import {
  CONSTRUCT_CATEGORIES,
  evaluateConstructUnlock,
  type ConstructCatalog,
  type ConstructCategory,
  type ConstructTemplate,
} from "../core/constructs";
import type { FactionCatalog } from "../core/factions";
import type { GameSessionState } from "../core/session";
import { formatDiceAsRange, formatRangeLabel } from "../core/skills";
import { getAsset } from "../render/assetLoader";
import {
  inferFigureKind,
  renderPortraitCanvas,
  resolveEntitySprite,
} from "../render/sprites";

export interface BindingModalCallbacks {
  readonly onShape: (templateId: string) => void;
  readonly onClose: () => void;
}

const CATEGORY_META: Readonly<
  Record<ConstructCategory, { readonly label: string; readonly subtitle: string }>
> = {
  vanguard: {
    label: "Vanguard",
    subtitle: "Frontline beasts, iron boars & siege automatons",
  },
  cinder: {
    label: "Cinder",
    subtitle: "Furnace golems, caustic weavers & ember spirits",
  },
  aether: {
    label: "Aether",
    subtitle: "Lantern spirits, ward mastiffs & obsidian sentinels",
  },
};

let persistedSelectedTemplateId: string | null = null;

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

function drawConstructPreview(
  canvas: HTMLCanvasElement,
  template: ConstructTemplate
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const kind = inferFigureKind(template.name);
  const spec = resolveEntitySprite(kind, "se", false);
  const img = getAsset(spec.key);
  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    const pad = Math.max(4, Math.round(canvas.width * 0.08));
    const maxW = canvas.width - pad * 2;
    const maxH = canvas.height - pad * 2;
    const scale = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
    const drawW = Math.max(1, Math.round(img.naturalWidth * scale));
    const drawH = Math.max(1, Math.round(img.naturalHeight * scale));
    const dx = Math.round((canvas.width - drawW) / 2);
    const dy = Math.round(canvas.height - drawH - pad);
    ctx.drawImage(img, dx, dy, drawW, drawH);
    return;
  }
  renderPortraitCanvas(canvas, kind);
}

function formatStatusTrait(template: ConstructTemplate): string | null {
  const effect = template.attack.statusEffect;
  if (!effect) return null;
  if (effect.kind === "stun") {
    return `Stagger Strike (${effect.chance}% chance to Stun for ${effect.durationRounds} turn${effect.durationRounds === 1 ? "" : "s"})`;
  }
  if (effect.kind === "acid") {
    return `Caustic Burn (${effect.damagePerTurn} damage/turn, -${effect.armorReduction} Armor for ${effect.durationRounds} turns)`;
  }
  return `Snare (${effect.chance}% chance to root for ${effect.durationRounds} turn${effect.durationRounds === 1 ? "" : "s"})`;
}

export function renderBindingModal(
  session: GameSessionState,
  constructCatalog: ConstructCatalog,
  factionCatalog: FactionCatalog,
  callbacks: BindingModalCallbacks
): HTMLDivElement {
  const templates = Object.values(constructCatalog);
  const binding = session.combat.bindingState;
  const reserved = getReservedSoulBreath(binding);
  const effectiveMax = getEffectiveMaxSoulBreath(binding);
  const outcome = getCombatOutcome(session.combat);

  const unlockById = new Map<string, ReturnType<typeof evaluateConstructUnlock>>();
  let unlockedCount = 0;
  for (const tpl of templates) {
    const status = evaluateConstructUnlock(tpl, {
      level: session.level,
      factions: session.factions,
      factionCatalog,
    });
    unlockById.set(tpl.id, status);
    if (status.unlocked) unlockedCount += 1;
  }

  let selectedId =
    persistedSelectedTemplateId &&
    Object.hasOwn(constructCatalog, persistedSelectedTemplateId)
      ? persistedSelectedTemplateId
      : (templates.find((t) => unlockById.get(t.id)?.unlocked)?.id ??
        templates[0]?.id ??
        "");
  persistedSelectedTemplateId = selectedId;

  const backdrop = el("div", "modal-backdrop");
  backdrop.onclick = (event) => {
    if (event.target === backdrop) callbacks.onClose();
  };

  const modal = el("div", "binding-modal crpg-frame");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Construct Binding");

  // Header bar
  const header = el("div", "binding-modal-header");
  const titleWrap = el("div", "binding-title-wrap");
  titleWrap.appendChild(el("div", "binding-modal-title", "Construct Binding"));
  titleWrap.appendChild(
    el(
      "div",
      "binding-modal-subtitle",
      `Shape bound allies from your Soul-Breath reserve · ${binding.boundConstructs.length} / ${binding.maxBoundConstructs} Active`
    )
  );
  const closeBtn = el("button", "shape-close-btn binding-close-btn", "×");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close Construct Binding");
  closeBtn.onclick = callbacks.onClose;
  header.append(titleWrap, closeBtn);
  modal.appendChild(header);

  // Split body: Left detail inspector + Right categorized visual blueprint grid
  const split = el("div", "binding-split");
  const detailPane = el("div", "binding-detail-pane");
  const rosterPane = el("div", "binding-roster-pane");
  split.append(detailPane, rosterPane);
  modal.appendChild(split);

  const renderDetailAndGrid = (): void => {
    const selectedTemplate =
      constructCatalog[selectedId] ?? templates[0];
    if (!selectedTemplate) return;
    const unlock = unlockById.get(selectedTemplate.id)!;

    // --- Left Pane: Selected Construct Preview, Soul-Breath Breakdown, Stats, Lock Banner & Bind Button ---
    detailPane.replaceChildren();

    const previewStage = el("div", "binding-preview-stage");
    const previewCanvas = el("canvas", "binding-preview-canvas");
    previewCanvas.width = 112;
    previewCanvas.height = 112;
    drawConstructPreview(previewCanvas, selectedTemplate);
    if (!unlock.unlocked) {
      previewCanvas.classList.add("binding-preview-locked");
    }
    previewStage.appendChild(previewCanvas);

    const previewHead = el("div", "binding-preview-head");
    previewHead.appendChild(el("h3", "binding-detail-name", selectedTemplate.name));
    const badgeRow = el("div", "binding-badge-row");
    const catMeta = CATEGORY_META[selectedTemplate.category];
    badgeRow.appendChild(
      el(
        "span",
        `binding-cat-pill binding-cat-${selectedTemplate.category}`,
        catMeta.label
      )
    );
    badgeRow.appendChild(
      el("span", "binding-tier-pill", `Tier ${selectedTemplate.tier}`)
    );
    if (selectedTemplate.requiredFactionId) {
      const fDef = factionCatalog[selectedTemplate.requiredFactionId];
      if (fDef) {
        const fPill = el(
          "span",
          "binding-faction-pill",
          `${fDef.crest} ${fDef.name}`
        );
        fPill.style.borderColor = fDef.color;
        fPill.style.color = fDef.color;
        badgeRow.appendChild(fPill);
      }
    }
    previewHead.appendChild(badgeRow);
    previewStage.appendChild(previewHead);
    detailPane.appendChild(previewStage);

    // Soul-Breath Status Block
    const breathBox = el("div", "binding-breath-box");
    breathBox.appendChild(el("div", "binding-section-label", "Soul-Breath Capacity"));

    const breathGrid = el("div", "binding-breath-grid");
    const addBreathMetric = (
      label: string,
      value: string,
      toneClass?: string
    ): void => {
      const cell = el("div", "binding-breath-cell");
      cell.appendChild(el("span", "binding-breath-label", label));
      cell.appendChild(
        el(
          "span",
          toneClass ? `binding-breath-val ${toneClass}` : "binding-breath-val",
          value
        )
      );
      breathGrid.appendChild(cell);
    };

    const enoughBreath = binding.currentSoulBreath >= selectedTemplate.bindingCost;
    addBreathMetric("Available Breath", `${binding.currentSoulBreath}`, "tone-avail");
    addBreathMetric("Locked in Constructs", `${reserved}`, "tone-locked");
    addBreathMetric("Max Capacity", `${binding.maxSoulBreath}`, "tone-max");
    addBreathMetric(
      "Creation Cost",
      `${selectedTemplate.bindingCost}`,
      enoughBreath ? "tone-cost-ok" : "tone-cost-short"
    );
    breathBox.appendChild(breathGrid);

    const meter = el("div", "binding-breath-meter");
    meter.title = `Available ${binding.currentSoulBreath} / ${effectiveMax} · Locked ${reserved} / ${binding.maxSoulBreath} Max`;
    const denom = Math.max(1, binding.maxSoulBreath);
    const lockedPct = Math.max(0, Math.min(100, (reserved / denom) * 100));
    const availPct = Math.max(
      0,
      Math.min(100 - lockedPct, (binding.currentSoulBreath / denom) * 100)
    );
    const availSeg = el("div", "binding-meter-avail");
    availSeg.style.width = `${availPct}%`;
    const lockedSeg = el("div", "binding-meter-locked");
    lockedSeg.style.width = `${lockedPct}%`;
    meter.append(availSeg, lockedSeg);
    breathBox.appendChild(meter);
    detailPane.appendChild(breathBox);

    // Plain-English Combat Stats & Abilities
    const statsBox = el("div", "binding-stats-box");
    const attackAp = selectedTemplate.attack.apCost ?? 4;
    const addStat = (label: string, val: string): void => {
      const row = el("div", "binding-stat-row");
      row.appendChild(el("span", "binding-stat-key", label));
      row.appendChild(el("span", "binding-stat-val", val));
      statsBox.appendChild(row);
    };
    addStat("Health", `${selectedTemplate.maxHp} HP`);
    addStat("Armor", `${selectedTemplate.armor ?? 0}`);
    addStat("Action Points", `${selectedTemplate.ap} AP (${attackAp} AP per strike)`);
    addStat(
      "Strike Damage",
      `${formatDiceAsRange(selectedTemplate.attack.damage)} (${formatRangeLabel(selectedTemplate.attack.range)})`
    );
    const trait = formatStatusTrait(selectedTemplate);
    if (trait) {
      statsBox.appendChild(el("div", "binding-trait-line", trait));
    }
    detailPane.appendChild(statsBox);

    detailPane.appendChild(el("p", "binding-lore", selectedTemplate.lore));

    // Prominent Lock Banner if Level-Locked or Faction-Standing Locked
    if (!unlock.unlocked) {
      const lockBanner = el(
        "div",
        unlock.factionLocked
          ? "binding-lock-banner binding-lock-faction"
          : "binding-lock-banner binding-lock-level"
      );
      const lockTitle = unlock.factionLocked
        ? "Faction Standing Required"
        : "Blueprint Locked";
      lockBanner.appendChild(el("div", "binding-lock-heading", lockTitle));
      lockBanner.appendChild(
        el(
          "div",
          "binding-lock-copy",
          unlock.reason ?? "This construct blueprint is currently locked."
        )
      );
      if (unlock.factionLocked && unlock.levelLocked) {
        lockBanner.appendChild(
          el(
            "div",
            "binding-lock-sub",
            `Also requires Character Level ${unlock.requiredLevel} (current: Level ${session.level}).`
          )
        );
      }
      detailPane.appendChild(lockBanner);
    }

    // Bind Construct CTA button
    const isPlayersTurn =
      session.mode !== "combat" || session.combat.activeSide === "player";
    const underCap = binding.boundConstructs.length < binding.maxBoundConstructs;
    const canBind =
      unlock.unlocked &&
      enoughBreath &&
      underCap &&
      outcome !== "defeat" &&
      isPlayersTurn;

    const bindBtn = el(
      "button",
      "crpg-btn binding-confirm-btn",
      unlock.unlocked
        ? `Bind Construct (${selectedTemplate.bindingCost} Breath)`
        : "Blueprint Locked"
    );
    bindBtn.type = "button";
    bindBtn.disabled = !canBind;
    if (!canBind) {
      if (!unlock.unlocked && unlock.reason) {
        bindBtn.title = unlock.reason;
      } else if (!enoughBreath) {
        bindBtn.title = `Need ${selectedTemplate.bindingCost} available Soul-Breath (currently ${binding.currentSoulBreath}).`;
      } else if (!underCap) {
        bindBtn.title = `Active construct limit (${binding.maxBoundConstructs}) reached.`;
      } else if (!isPlayersTurn) {
        bindBtn.title = "Wait for your turn in combat.";
      }
    }
    bindBtn.onclick = () => {
      if (!canBind) return;
      callbacks.onShape(selectedTemplate.id);
    };
    detailPane.appendChild(bindBtn);

    // --- Right Pane: 3 Categorized Horizontal Rows (Vanguard, Cinder, Aether) ---
    rosterPane.replaceChildren();

    const rosterHead = el("div", "binding-roster-head");
    rosterHead.appendChild(el("span", "binding-section-label", "Construct Blueprints"));
    rosterHead.appendChild(
      el("span", "binding-roster-count", `${unlockedCount} / ${templates.length} Unlocked`)
    );
    rosterPane.appendChild(rosterHead);

    for (const category of CONSTRUCT_CATEGORIES) {
      const groupTemplates = templates
        .filter((t) => t.category === category)
        .sort((a, b) => {
          const aFaction = a.requiredFactionId ? 1 : 0;
          const bFaction = b.requiredFactionId ? 1 : 0;
          if (aFaction !== bFaction) return aFaction - bFaction;
          return a.tier - b.tier || a.bindingCost - b.bindingCost;
        });

      const section = el("div", "binding-cat-section");
      const catHead = el("div", "binding-cat-header");
      catHead.appendChild(
        el("span", `binding-cat-name binding-cat-text-${category}`, CATEGORY_META[category].label)
      );
      catHead.appendChild(
        el("span", "binding-cat-sub", CATEGORY_META[category].subtitle)
      );
      section.appendChild(catHead);

      const row = el("div", "binding-cat-grid");
      for (const tpl of groupTemplates) {
        const st = unlockById.get(tpl.id)!;
        const isSelected = tpl.id === selectedTemplate.id;
        const cardClasses = [
          "binding-icon-card",
          isSelected ? "binding-card-selected" : "",
          !st.unlocked ? "binding-card-locked" : "",
          tpl.requiredFactionId ? "binding-card-faction" : "",
        ]
          .filter(Boolean)
          .join(" ");

        const card = el("button", cardClasses);
        card.type = "button";
        card.setAttribute("aria-pressed", isSelected ? "true" : "false");
        card.title = st.unlocked
          ? `${tpl.name} · Locks ${tpl.bindingCost} Soul-Breath`
          : (st.reason ?? `${tpl.name} (Locked)`);

        const iconWrap = el("div", "binding-icon-wrap");
        const iconCanvas = el("canvas", "binding-icon-canvas");
        iconCanvas.width = 64;
        iconCanvas.height = 64;
        drawConstructPreview(iconCanvas, tpl);
        iconWrap.appendChild(iconCanvas);

        if (!st.unlocked) {
          const lockBadgeText = st.factionLocked
            ? (factionCatalog[tpl.requiredFactionId ?? ""]?.crest ?? "Locked")
            : `Lv ${st.requiredLevel}`;
          iconWrap.appendChild(
            el(
              "span",
              st.factionLocked
                ? "binding-card-lock-badge binding-lock-badge-faction"
                : "binding-card-lock-badge",
              lockBadgeText
            )
          );
        } else if (tpl.requiredFactionId) {
          const fDef = factionCatalog[tpl.requiredFactionId];
          if (fDef) {
            const crestPip = el("span", "binding-card-crest-pip", fDef.crest);
            crestPip.style.color = fDef.color;
            crestPip.style.borderColor = fDef.color;
            iconWrap.appendChild(crestPip);
          }
        }

        const costBadge = el(
          "span",
          "binding-card-cost",
          `${tpl.bindingCost}`
        );
        iconWrap.appendChild(costBadge);
        card.appendChild(iconWrap);

        card.appendChild(el("span", "binding-card-label", tpl.name));

        card.onclick = () => {
          selectedId = tpl.id;
          persistedSelectedTemplateId = tpl.id;
          renderDetailAndGrid();
        };
        row.appendChild(card);
      }

      section.appendChild(row);
      rosterPane.appendChild(section);
    }
  };

  renderDetailAndGrid();
  backdrop.appendChild(modal);
  return backdrop;
}

import {
  getBoundConstruct,
  getEffectiveMaxSoulBreath,
  getReservedSoulBreath,
} from "../core/binding";
import { getCombatOutcome, type Combatant } from "../core/combat";
import type { ConstructCatalog } from "../core/constructs";
import {
  evaluateDialogueChoices,
  type DialogueCatalog,
} from "../core/dialogue";
import {
  assembleModularEpilogue,
  type EpilogueCatalog,
} from "../core/epilogue";
import {
  formatAshCorruptionTier,
  getAshCorruptionTierInfo,
  type RelicCatalog,
} from "../core/relics";
import {
  formatReputationTier,
  getFactionVendorTerms,
  getMajorFactions,
  getOrderAxisLabel,
  getReputationTier,
  getStandingTier,
  type FactionCatalog,
} from "../core/factions";
import {
  formatItemBonusSummary,
  getItemQuantity,
  type EquipmentSlot,
  type ItemCatalog,
} from "../core/items";
import type { AttributeKey } from "../core/classes";
import type { QuestCatalog } from "../core/quests";
import {
  canUseSkill,
  getAvailableRecipes,
  getFriendlyUnitsWithRemainingAp,
  getPlayerLeadership,
  getPlayerMechanics,
  getQuestStates,
  getSessionDialogueSkills,
  getTrainerSkillOffers,
  getUnitSkills,
  getUnlockedZoneIds,
  getZoneLockReason,
  isTownHostile,
  type GameSessionState,
  type RecipeCatalog,
  type ZoneForge,
  type ZoneNpc,
} from "../core/session";
import {
  formatDebuffTooltip,
  formatDiceAsRange,
  formatRangeLabel,
  getUnitSkillDamageBonus,
  type ActiveDebuff,
  type SkillCatalog,
  type SkillDefinition,
} from "../core/skills";
import type { ZoneCatalog } from "../core/session";
import {
  ELDER_NPC_SPRITE_KEY,
  FACTION_CONSTRUCT_SPRITE_KEYS,
  FACTION_GUARD_SPRITE_KEYS,
  NPC_SPRITE_KEYS,
  getAssetPath,
  getNpcSpriteOverrideKey,
  getSkillIconKey,
  isKnownNpcSpriteId,
} from "../render/assetLoader";
import {
  inferFigureKind,
  inferNpcRole,
  renderPortraitCanvas,
} from "../render/sprites";
import { renderInventoryModal } from "./inventoryModal";
import type { AudioVolumeSettings } from "../audio/audioManifest";
import {
  DEFAULT_AUDIO_VOLUMES,
} from "../audio/audioManifest";
import type { EffectsQuality } from "../render/pixiEffects";
import { renderShopModal, type ShopTab } from "./shopModal";

export type JournalTab = "quests" | "factions";

export interface HudCallbacks {
  readonly onSelectUnit: (unitId: string) => void;
  readonly onSelectSkill: (skillId: string) => void;
  readonly onHoverSkill: (skillId: string | null) => void;
  readonly onShape: (templateId: string) => void;
  readonly onCancelSummonPlacement: () => void;
  readonly onUnbind: (instanceId: string) => void;
  readonly onToggleShapeMenu: () => void;
  readonly onCloseShapeMenu: () => void;
  readonly onToggleJournal: () => void;
  readonly onSwitchJournalTab: (tab: JournalTab) => void;
  readonly onToggleInventory: () => void;
  readonly onOpenShop: (factionId?: string) => void;
  readonly onCloseShop: () => void;
  readonly onSwitchShopTab: (tab: ShopTab) => void;
  readonly onBuyItem: (itemId: string) => void;
  readonly onSellItem: (itemId: string) => void;
  readonly onToggleMute: () => void;
  readonly onToggleAudioMenu?: () => void;
  readonly onCloseAudioMenu?: () => void;
  readonly onToggleSystemMenu?: () => void;
  readonly onCloseSystemMenu?: () => void;
  readonly onToggleChronicle?: () => void;
  readonly onSetMasterVolume?: (value: number) => void;
  readonly onSetSfxVolume?: (value: number) => void;
  readonly onSetAmbienceVolume?: (value: number) => void;
  readonly onToggleEffectsQuality: () => void;
  readonly onToggleWorldMap: () => void;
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
  readonly onAbsorbRelic: (relicId: string) => void;
  readonly onSealRelic: (relicId: string) => void;
  readonly onCloseRelic: () => void;
  readonly onSpendAttribute: (key: AttributeKey) => void;
  readonly onEquipItem: (itemId: string) => void;
  readonly onUnequipSlot: (slot: EquipmentSlot) => void;
  readonly onUsePotion: (itemId: string) => void;
  readonly onArmTacticalItem: (itemId: string) => void;
  readonly onCancelTacticalItem: () => void;
  readonly onCraftRecipe: (recipeId: string) => void;
  readonly onCloseForge: () => void;
  readonly onTrainSkill: (npcId: string, skillId: string) => void;
  readonly onOpenTrainerFromDialogue: (npcId: string) => void;
  readonly onTalkToTrainer: (npcId: string) => void;
  readonly onCloseTrainer: () => void;
  readonly onEpiloguePrev: () => void;
  readonly onEpilogueNext: () => void;
  readonly onEpilogueSelectSlide: (index: number) => void;
  readonly onCloseCampaignVictory: () => void;
}

export interface HudViewState {
  readonly session: GameSessionState;
  readonly constructCatalog: ConstructCatalog;
  readonly factionCatalog: FactionCatalog;
  readonly dialogueCatalog: DialogueCatalog;
  readonly skillCatalog: SkillCatalog;
  readonly itemCatalog: ItemCatalog;
  readonly recipeCatalog: RecipeCatalog;
  readonly questCatalog: QuestCatalog;
  readonly zoneCatalog: ZoneCatalog;
  readonly relicCatalog: RelicCatalog;
  readonly epilogueCatalog: EpilogueCatalog;
  readonly epilogueSlideIndex: number;
  readonly armedSkillId: string | null;
  readonly armedBombId: string | null;
  readonly pendingSummonName: string | null;
  readonly endTurnConfirmActive: boolean;
  readonly hasSave: boolean;
  readonly shapeMenuOpen: boolean;
  readonly journalOpen: boolean;
  readonly journalTab: JournalTab;
  readonly inventoryOpen: boolean;
  readonly shopOpen: boolean;
  readonly shopTab: ShopTab;
  readonly shopFactionId: string;
  readonly activeForge: ZoneForge | null;
  readonly activeTrainer: ZoneNpc | null;
  readonly campaignVictoryOpen: boolean;
  readonly sfxMuted: boolean;
  readonly audioMenuOpen?: boolean;
  readonly systemMenuOpen?: boolean;
  readonly chronicleExpanded?: boolean;
  readonly audioVolumes?: AudioVolumeSettings;
  readonly effectsQuality: EffectsQuality;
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
  readonly minimapZoomResetBtn: HTMLButtonElement;
  readonly minimapZoomLabel: HTMLSpanElement;
  readonly bannerSlot: HTMLDivElement;
  readonly bottomDock: HTMLDivElement;
  readonly modalSlot: HTMLDivElement;
  readonly tacticalPill: HTMLDivElement;
}

export interface TacticalPillState {
  readonly text: string;
  readonly tone: "offensive" | "support" | "inspect";
  readonly clientX: number;
  readonly clientY: number;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

/** Plain-English preview pill label for an armed skill hovering a valid target. */
export function formatSkillPreviewPill(
  skill: SkillDefinition,
  caster: Combatant
): string {
  if (skill.targetType === "ally") {
    const parts = [skill.name];
    if ((skill.healAmount ?? 0) > 0) {
      parts.push(`+${skill.healAmount} HP`);
    }
    if (skill.buff) {
      parts.push(`-${skill.buff.damageReduction} Dmg Taken`);
    }
    parts.push(`${skill.apCost} AP`);
    return parts.join(" · ");
  }
  const bonus = getUnitSkillDamageBonus(caster, skill);
  const dmgText = skill.damage ? formatDiceAsRange(skill.damage, bonus) : "0 Dmg";
  return `${skill.name} · ${dmgText} · ${skill.apCost} AP`;
}

/** Plain-English inspect pill label for hovering a hostile unit in Combat Mode. */
export function formatEnemyInspectPill(
  unit: Combatant,
  debuffs?: readonly ActiveDebuff[]
): string {
  const rawArmor = Math.max(0, (unit.armor ?? 0) + (unit.bonusArmor ?? 0));
  const totalArmor = Math.max(0, rawArmor - Math.max(0, unit.armorPenalty ?? 0));
  const dmgText = formatDiceAsRange(unit.attack.damage, unit.bonusDamage ?? 0);
  const base = `${unit.name} · ${unit.hp}/${unit.maxHp} HP · ${totalArmor} Armor · ${dmgText}`;
  if (!debuffs || debuffs.length === 0) {
    return base;
  }
  const statusList = debuffs
    .map((d) => `${d.name} ${d.remainingRounds}t`)
    .join(", ");
  return `${base} · [${statusList}]`;
}

/** Lightweight O(1) pill updater used on mousemove to avoid full HUD re-renders. */
export function updateTacticalPill(
  roots: HudRoots,
  state: TacticalPillState | null
): void {
  const pill = roots.tacticalPill;
  if (!state) {
    if (!pill.hidden) {
      pill.hidden = true;
    }
    return;
  }

  const nextClass = `tactical-pill crpg-frame tactical-pill-${state.tone}`;
  if (pill.className !== nextClass) {
    pill.className = nextClass;
  }
  if (pill.textContent !== state.text) {
    pill.textContent = state.text;
  }
  if (pill.hidden) {
    pill.hidden = false;
  }

  const pad = 12;
  const estW = Math.min(360, Math.max(150, state.text.length * 7.2 + 28));
  const estH = 30;
  let x = state.clientX + 16;
  let y = state.clientY - 40;
  if (x + estW + pad > state.viewportWidth) {
    x = Math.max(pad, state.clientX - estW - 14);
  }
  if (y < pad) {
    y = Math.min(state.viewportHeight - estH - pad, state.clientY + 20);
  }
  if (y + estH + pad > state.viewportHeight) {
    y = Math.max(pad, state.viewportHeight - estH - pad);
  }
  const nextLeft = `${Math.round(x)}px`;
  const nextTop = `${Math.round(y)}px`;
  if (pill.style.left !== nextLeft) {
    pill.style.left = nextLeft;
  }
  if (pill.style.top !== nextTop) {
    pill.style.top = nextTop;
  }
}

export interface MinimapZoomControls {
  readonly onZoomOut: () => void;
  readonly onZoomReset: () => void;
  readonly onZoomIn: () => void;
}

export function createHudRoots(
  onRecenter: () => void,
  zoomControls?: MinimapZoomControls
): HudRoots {
  const layer = el("div", "hud-layer");

  const roster = el("div", "roster-stack hud-interactive");

  const minimapFrame = el("div", "minimap-frame crpg-frame hud-interactive");
  const mmHeader = el("div", "minimap-header");
  const mmHeaderTop = el("div", "minimap-header-top");
  mmHeaderTop.appendChild(el("span", undefined, "Area Map"));
  const centerBtn = el("button", "crpg-btn crpg-btn-sm", "Center (C)");
  centerBtn.type = "button";
  centerBtn.onclick = onRecenter;
  mmHeaderTop.appendChild(centerBtn);
  mmHeader.appendChild(mmHeaderTop);

  const mmZoomControls = el("div", "minimap-zoom-controls");
  const zoomOutBtn = el("button", "crpg-btn crpg-btn-sm minimap-zoom-btn", "−");
  zoomOutBtn.type = "button";
  zoomOutBtn.title = "Zoom out";
  zoomOutBtn.setAttribute("aria-label", "Zoom out");
  if (zoomControls) zoomOutBtn.onclick = zoomControls.onZoomOut;

  const minimapZoomResetBtn = el(
    "button",
    "crpg-btn crpg-btn-sm minimap-zoom-btn minimap-zoom-reset",
    "100%"
  );
  minimapZoomResetBtn.type = "button";
  minimapZoomResetBtn.title = "Reset zoom to 100%";
  minimapZoomResetBtn.setAttribute("aria-label", "Reset zoom to 100 percent");
  if (zoomControls) minimapZoomResetBtn.onclick = zoomControls.onZoomReset;

  const zoomInBtn = el("button", "crpg-btn crpg-btn-sm minimap-zoom-btn", "+");
  zoomInBtn.type = "button";
  zoomInBtn.title = "Zoom in";
  zoomInBtn.setAttribute("aria-label", "Zoom in");
  if (zoomControls) zoomInBtn.onclick = zoomControls.onZoomIn;

  mmZoomControls.append(zoomOutBtn, minimapZoomResetBtn, zoomInBtn);
  mmHeader.appendChild(mmZoomControls);

  const minimapCanvas = el("canvas");
  minimapCanvas.id = "minimap-canvas";
  minimapCanvas.width = 156;
  minimapCanvas.height = 156;

  const mmFooter = el("div", "minimap-footer");
  mmFooter.appendChild(el("span", undefined, "Drag / Wheel"));
  const minimapZoomLabel = el("span", undefined, "1.00×");
  mmFooter.appendChild(minimapZoomLabel);

  minimapFrame.append(mmHeader, minimapCanvas, mmFooter);

  const bannerSlot = el("div");
  const bottomDock = el("div", "bottom-dock hud-interactive");
  const modalSlot = el("div");
  const tacticalPill = el("div", "tactical-pill crpg-frame");
  tacticalPill.hidden = true;
  tacticalPill.setAttribute("role", "status");

  layer.append(
    roster,
    minimapFrame,
    bannerSlot,
    bottomDock,
    modalSlot,
    tacticalPill
  );

  return {
    layer,
    roster,
    minimapFrame,
    minimapCanvas,
    minimapZoomResetBtn,
    minimapZoomLabel,
    bannerSlot,
    bottomDock,
    modalSlot,
    tacticalPill,
  };
}

function getPlayerPortraitPath(playerClassId: string): string {
  const byClass: Readonly<Record<string, string>> = {
    artificer: "sprites/artificer_front_left.png",
    iron_warden: "sprites/iron_warden_front_left.png",
    ash_hexer: "sprites/ash_hexer_front_left.png",
  };
  return getAssetPath(
    byClass[playerClassId] ?? "sprites/artificer_front_left.png"
  );
}

export interface DialoguePortraitRequest {
  readonly speakerId: string;
  readonly speakerName: string;
  readonly npc?: Pick<
    ZoneNpc,
    "id" | "name" | "title" | "role" | "spriteId" | "trainer"
  >;
  readonly customPortrait?: string;
}

function normalizeCustomPortraitKey(raw: string): string {
  return raw
    .trim()
    .replace(/^\.\/assets\//, "")
    .replace(/^\/+assets\//, "")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "");
}

/**
 * Resolves a dialogue speaker's portrait asset key in priority order:
 * (a) explicit custom portrait or bespoke character/prop artwork if present,
 * (b) the NPC's pixel-art sprite at `public/assets/npcs/<spriteId>.png` (or `<role>.png`),
 * (c) fallback to the existing pixel-art elder PNG (`sprites/magister_veylan.png`) — never blank.
 */
export function resolveSpeakerPortraitKey(
  request: DialoguePortraitRequest
): string {
  if (request.customPortrait && request.customPortrait.trim().length > 0) {
    return normalizeCustomPortraitKey(request.customPortrait);
  }

  const key = `${request.speakerId} ${request.speakerName}`.toLowerCase();
  if (key.includes("veylan")) {
    return ELDER_NPC_SPRITE_KEY;
  }
  if (
    key.includes("malakor") ||
    key.includes("arch-warden") ||
    key.includes("arch warden")
  ) {
    return "sprites/arch_warden_malakor.png";
  }
  if (key.includes("varek")) {
    return "sprites/gate_captain_varek.png";
  }
  if (key.includes("arbalest")) {
    return "sprites/guard_vigil_arbalest.png";
  }
  if (
    key.includes("vial") ||
    key.includes("pedestal") ||
    key.includes("reliquary")
  ) {
    return "tiles/prop_vial_glowing.png";
  }

  const npc = request.npc;
  if (npc) {
    const rawSpriteId = npc.spriteId?.trim();
    if (rawSpriteId) {
      const clean = rawSpriteId.replace(/^\/+/, "").replace(/\.png$/i, "");
      if (clean === "elder" || clean === "magister_veylan") {
        return ELDER_NPC_SPRITE_KEY;
      }
      if (Object.hasOwn(FACTION_GUARD_SPRITE_KEYS, clean)) {
        return FACTION_GUARD_SPRITE_KEYS[clean as keyof typeof FACTION_GUARD_SPRITE_KEYS];
      }
      if (Object.hasOwn(FACTION_CONSTRUCT_SPRITE_KEYS, clean)) {
        return FACTION_CONSTRUCT_SPRITE_KEYS[clean as keyof typeof FACTION_CONSTRUCT_SPRITE_KEYS];
      }
      if (isKnownNpcSpriteId(clean)) {
        return NPC_SPRITE_KEYS[clean];
      }
      return getNpcSpriteOverrideKey(clean);
    }

    const role = npc.role ?? inferNpcRole(npc);
    if (role === "elder") {
      return ELDER_NPC_SPRITE_KEY;
    }
    if (isKnownNpcSpriteId(role)) {
      return NPC_SPRITE_KEYS[role];
    }
    return ELDER_NPC_SPRITE_KEY;
  }

  if (key.includes("pyre reaver") || key.includes("pyre_reaver")) {
    return FACTION_CONSTRUCT_SPRITE_KEYS.pyre_reaver;
  }
  if (key.includes("hearth-ward") || key.includes("mastiff")) {
    return FACTION_CONSTRUCT_SPRITE_KEYS.hearth_ward_mastiff;
  }
  if (key.includes("forge-warden") || key.includes("automaton")) {
    return FACTION_CONSTRUCT_SPRITE_KEYS.forge_warden_automaton;
  }
  if (key.includes("frontier ranger") || key.includes("frontier_garrison")) {
    return FACTION_GUARD_SPRITE_KEYS.faction_guard_frontier;
  }
  if (key.includes("ashbound sentinel") || key.includes("ashbound_garrison")) {
    return FACTION_GUARD_SPRITE_KEYS.faction_guard_rebel;
  }
  if (key.includes("order sentinel") || key.includes("covenant sentinel")) {
    return FACTION_GUARD_SPRITE_KEYS.faction_guard_order;
  }

  if (key.includes("taskmaster")) {
    return NPC_SPRITE_KEYS.guard_captain;
  }
  if (
    key.includes("guard") ||
    key.includes("warden") ||
    key.includes("vigil") ||
    key.includes("sentinel") ||
    key.includes("captain") ||
    key.includes("aldric")
  ) {
    return "sprites/guard_iron_warden.png";
  }
  if (key.includes("alchemist")) return NPC_SPRITE_KEYS.alchemist;
  if (key.includes("artisan")) return NPC_SPRITE_KEYS.artisan;
  if (key.includes("blacksmith") || key.includes("smith")) {
    return NPC_SPRITE_KEYS.blacksmith;
  }
  if (key.includes("merchant") || key.includes("quartermaster")) {
    return NPC_SPRITE_KEYS.merchant;
  }
  if (key.includes("trainer")) return NPC_SPRITE_KEYS.trainer;
  if (key.includes("envoy")) return NPC_SPRITE_KEYS.envoy;
  if (key.includes("townsfolk")) return NPC_SPRITE_KEYS.townsfolk;

  return ELDER_NPC_SPRITE_KEY;
}

export function resolveSpeakerPortraitPath(
  request: DialoguePortraitRequest
): string {
  return getAssetPath(resolveSpeakerPortraitKey(request));
}

function getSpeakerSubtitle(speakerId: string, speakerName: string): string {
  const key = `${speakerId} ${speakerName}`.toLowerCase();
  if (key.includes("veylan")) return "Arch-Foundry Magister";
  if (key.includes("brenna")) return "Crown's Vigil Justiciar";
  if (key.includes("maren")) return "Free-Hearth Emissary";
  if (key.includes("cassian")) return "Silver Ledger Arbiter";
  if (key.includes("kaelen")) return "Border Faction Envoy";
  if (key.includes("torin")) return "Outpost Skill Trainer";
  if (key.includes("taskmaster")) return "Iron Covenant Overseer";
  if (key.includes("brann") || key.includes("smith") || key.includes("hal")) {
    return "Frontier Blacksmith";
  }
  if (key.includes("elara") || key.includes("cora") || key.includes("quartermaster")) {
    return "Quartermaster";
  }
  if (key.includes("dorn") || key.includes("garret") || key.includes("lyra")) {
    return "Town Watch";
  }
  if (key.includes("mira") || key.includes("owen") || key.includes("tessa")) {
    return "Frontier Resident";
  }
  if (key.includes("bren")) return "Ash-Scavenger Elder";
  if (key.includes("malakor")) return "Crucible Sanctum Commander";
  if (key.includes("varek")) return "Warden's Gate Commander";
  if (
    key.includes("vial") ||
    key.includes("pedestal") ||
    key.includes("reliquary")
  ) {
    return "Forbidden Reliquary";
  }
  if (key.includes("guard") || key.includes("warden") || key.includes("vigil")) {
    return "Crown's Vigil";
  }
  return "Speaking";
}

function createDialoguePortraitCard(options: {
  readonly side: "player" | "npc";
  readonly src: string;
  readonly name: string;
  readonly subtitle: string;
  readonly isProp?: boolean;
  readonly isNpcSprite?: boolean;
}): HTMLElement {
  const card = el(
    "div",
    `dialogue-portrait-card dialogue-portrait-${options.side}`
  );
  const frame = el(
    "div",
    `dialogue-portrait-frame${options.isProp ? " dialogue-portrait-prop" : ""}`
  );

  const img = document.createElement("img");
  const imgClasses = ["dialogue-portrait-img"];
  if (options.isProp) {
    imgClasses.push("dialogue-portrait-img-prop");
  } else if (options.isNpcSprite) {
    imgClasses.push("dialogue-portrait-img-npc");
  }
  img.className = imgClasses.join(" ");
  img.src = options.src;
  img.alt = options.name;
  img.decoding = "async";
  img.draggable = false;
  const elderFallbackSrc = getAssetPath(ELDER_NPC_SPRITE_KEY);
  img.onerror = () => {
    if (
      options.side === "npc" &&
      !options.isProp &&
      img.dataset.elderFallback !== "1" &&
      img.getAttribute("src") !== elderFallbackSrc
    ) {
      img.dataset.elderFallback = "1";
      img.classList.remove("dialogue-portrait-img-npc");
      img.src = elderFallbackSrc;
      return;
    }
    const emblem = el(
      "div",
      "dialogue-portrait-fallback",
      options.name.slice(0, 2).toUpperCase()
    );
    img.replaceWith(emblem);
  };
  frame.appendChild(img);

  const meta = el("div", "dialogue-portrait-meta");
  meta.appendChild(el("div", "dialogue-portrait-name", options.name));
  meta.appendChild(el("div", "dialogue-portrait-sub", options.subtitle));
  card.append(frame, meta);
  return card;
}

function createDialoguePortraitStage(options: {
  readonly playerName: string;
  readonly playerClassId: string;
  readonly playerClassName: string;
  readonly speakerId: string;
  readonly speakerName: string;
  readonly speakerSubtitle: string;
  readonly speakerNpc?: Pick<
    ZoneNpc,
    "id" | "name" | "title" | "role" | "spriteId" | "trainer"
  >;
  readonly speakerIsProp?: boolean;
  readonly customPortrait?: string;
}): HTMLElement {
  const stage = el("div", "dialogue-portrait-stage");
  stage.dataset.activeSpeaker = "npc";

  const playerCard = createDialoguePortraitCard({
    side: "player",
    src: getPlayerPortraitPath(options.playerClassId),
    name: options.playerName,
    subtitle: options.playerClassName,
  });

  const divider = el("div", "dialogue-portrait-divider");
  divider.appendChild(el("span", "dialogue-portrait-glyph", "⇄"));

  const speakerPortraitKey = resolveSpeakerPortraitKey({
    speakerId: options.speakerId,
    speakerName: options.speakerName,
    npc: options.speakerNpc,
    customPortrait: options.customPortrait,
  });
  const npcCard = createDialoguePortraitCard({
    side: "npc",
    src: getAssetPath(speakerPortraitKey),
    name: options.speakerName,
    subtitle: options.speakerSubtitle,
    isProp: options.speakerIsProp,
    isNpcSprite: speakerPortraitKey.startsWith("npcs/"),
  });

  stage.append(playerCard, divider, npcCard);
  return stage;
}

function wireChoiceSpeakerFocus(
  button: HTMLButtonElement,
  stage: HTMLElement
): void {
  button.onmouseenter = () => {
    stage.dataset.activeSpeaker = "player";
  };
  button.onmouseleave = () => {
    stage.dataset.activeSpeaker = "npc";
  };
  button.onfocus = () => {
    stage.dataset.activeSpeaker = "player";
  };
  button.onblur = () => {
    stage.dataset.activeSpeaker = "npc";
  };
}

function getSkillGlyph(skill: SkillDefinition): string {
  if (skill.vfx === "ember_bolt") return "✹";
  if (skill.vfx === "heal_shimmer") return "✚";
  if (skill.vfx === "arcane_pulse") return "◈";
  if (skill.vfx === "ward_shield") return "⛨";
  if (skill.vfx === "blight_dart") return "✦";
  return "⚔";
}

function createSkillIconNode(
  skill: SkillDefinition,
  className = "skill-icon-img"
): HTMLElement {
  const iconKey = getSkillIconKey(skill.id, skill.vfx);
  if (!iconKey) {
    return el("span", "skill-glyph", getSkillGlyph(skill));
  }
  const img = document.createElement("img");
  img.className = className;
  img.src = getAssetPath(iconKey);
  img.width = 48;
  img.height = 48;
  img.alt = "";
  img.decoding = "async";
  img.draggable = false;
  img.onerror = () => {
    const fallback = el("span", "skill-glyph", getSkillGlyph(skill));
    img.replaceWith(fallback);
  };
  return img;
}

function getSkillEffectSummary(
  skill: SkillDefinition,
  caster: Combatant | undefined
): string {
  if (skill.targetType === "ally") {
    const parts: string[] = [];
    if ((skill.healAmount ?? 0) > 0) {
      parts.push(`Heals ${skill.healAmount} HP (self or ally construct)`);
    }
    if (skill.buff) {
      parts.push(
        `Grants ${skill.buff.name} (-${skill.buff.damageReduction} incoming dmg, ${skill.buff.durationRounds}r)`
      );
    }
    return parts.join(" · ");
  }

  const bonus = caster ? getUnitSkillDamageBonus(caster, skill) : 0;
  const dmgText = skill.damage ? formatDiceAsRange(skill.damage, bonus) : "? Dmg";
  const kind = skill.damageType ? ` ${skill.damageType}` : "";

  if (skill.targetType === "tile_aoe") {
    const cross =
      skill.aoeRadius === 1 ? "5-tile cross" : `area`;
    const debuffText = skill.debuff
      ? ` + ${skill.debuff.name} (+${skill.debuff.bonusDamageTaken} dmg taken, ${skill.debuff.durationRounds}r)`
      : "";
    return `${dmgText}${kind} · ${cross}${debuffText}`;
  }
  return `${dmgText}${kind}${skill.requiresLoS ? " (LoS)" : ""}`;
}

export function renderHud(
  roots: HudRoots,
  view: HudViewState,
  callbacks: HudCallbacks
): void {
  const {
    session,
    constructCatalog,
    factionCatalog,
    dialogueCatalog,
    skillCatalog,
  } = view;
  const binding = session.combat.bindingState;
  const reserved = getReservedSoulBreath(binding);
  const effectiveMax = getEffectiveMaxSoulBreath(binding);
  const outcome = getCombatOutcome(session.combat);
  const canEndTurn =
    session.mode === "combat" &&
    session.combat.activeSide === "player" &&
    outcome === "ongoing";
  const apRemainingUnits =
    view.endTurnConfirmActive && canEndTurn
      ? getFriendlyUnitsWithRemainingAp(session)
      : [];
  const apRemainingUnitIds = new Set(apRemainingUnits.map((u) => u.id));

  roots.minimapZoomLabel.textContent = `${view.zoom.toFixed(2)}×`;
  roots.minimapZoomResetBtn.textContent = `${Math.round(view.zoom * 100)}%`;

  // --- Top-Left Roster ---
  roots.roster.replaceChildren();
  const rosterHeader = el("div", "roster-header crpg-frame");
  rosterHeader.appendChild(el("span", "roster-title", "Party"));
  rosterHeader.appendChild(el("span", "roster-hint", "[Q/E]"));
  roots.roster.appendChild(rosterHeader);

  const partyUnits = session.combat.units.filter(
    (u) => u.faction === "player" && u.hp > 0
  );

  for (const unit of partyUnits) {
    const isApPending = apRemainingUnitIds.has(unit.id);
    const cardClasses = [
      "portrait-card",
      "crpg-frame",
      unit.id === session.selectedUnitId ? "selected" : "",
      isApPending ? "ap-pending" : "",
    ]
      .filter(Boolean)
      .join(" ");
    const card = el("div", cardClasses);
    card.onclick = () => callbacks.onSelectUnit(unit.id);

    const pCanvas = el("canvas", "portrait-canvas");
    pCanvas.width = 48;
    pCanvas.height = 54;
    renderPortraitCanvas(
      pCanvas,
      inferFigureKind(unit.name, {
        isPlayer: unit.isPlayer,
        playerClassId: session.playerClassId,
      })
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
      const sbBar = el("div", `vbar${reserved > 0 ? " vbar-breath" : ""}`);
      sbBar.title =
        reserved > 0
          ? `Breath ${binding.currentSoulBreath}/${effectiveMax} available (${reserved} Locked of ${binding.maxSoulBreath} max)`
          : `Breath ${binding.currentSoulBreath}/${binding.maxSoulBreath}`;
      const denom = Math.max(1, binding.maxSoulBreath);
      const resPct = Math.max(0, Math.min(100, (reserved / denom) * 100));
      const availPct = Math.max(
        0,
        Math.min(100 - resPct, (binding.currentSoulBreath / denom) * 100)
      );
      if (reserved > 0) {
        const resFill = el("div", "vbar-fill vbar-res");
        resFill.style.height = `${resPct}%`;
        sbBar.appendChild(resFill);
      }
      const availFill = el("div", "vbar-fill vbar-sb");
      availFill.style.height = `${availPct}%`;
      sbBar.appendChild(availFill);
      vbars.appendChild(sbBar);
    }
    card.appendChild(vbars);

    const meta = el("div", "portrait-meta");
    meta.appendChild(el("div", "portrait-name", unit.name));
    meta.appendChild(
      el("div", "portrait-stat", `HP ${unit.hp}/${unit.maxHp}`)
    );

    if (unit.isPlayer) {
      const levelText =
        session.unspentAttributePoints > 0
          ? `Lv ${session.level} (+${session.unspentAttributePoints} pts)`
          : `Lv ${session.level}`;
      meta.appendChild(
        el(
          "div",
          `portrait-stat${session.unspentAttributePoints > 0 ? " portrait-stat-levelup" : ""}`,
          levelText
        )
      );
      const breathLabel =
        reserved > 0
          ? `Breath ${binding.currentSoulBreath}/${effectiveMax} (${reserved} Locked)`
          : `Breath ${binding.currentSoulBreath}/${binding.maxSoulBreath}`;
      meta.appendChild(el("div", "portrait-stat portrait-stat-breath", breathLabel));
      meta.appendChild(
        el(
          "div",
          `portrait-stat${session.mode === "combat" && isApPending ? " portrait-stat-ap-pending" : ""}`,
          session.mode === "combat"
            ? `AP ${unit.currentAp}/${unit.maxAp}`
            : `Corrupt ${session.factions.corruption}`
        )
      );
    } else {
      const boundInfo = unit.boundInstanceId
        ? getBoundConstruct(binding, unit.boundInstanceId)
        : undefined;
      if (boundInfo) {
        const levelRow = el("div", "portrait-construct-level-row");
        levelRow.appendChild(
          el("span", "portrait-level-pill", `Lv ${boundInfo.level}`)
        );
        levelRow.appendChild(
          el(
            "span",
            "portrait-xp-label",
            `XP ${boundInfo.xp}/${boundInfo.xpToNextLevel}`
          )
        );
        meta.appendChild(levelRow);

        const xpTrack = el("div", "portrait-xp-track");
        xpTrack.title = `Level ${boundInfo.level} · XP ${boundInfo.xp}/${boundInfo.xpToNextLevel} · +${boundInfo.attack} Attack · ${boundInfo.defense} Armor`;
        const xpFill = el("div", "portrait-xp-fill");
        const xpPct = Math.max(
          0,
          Math.min(
            100,
            (boundInfo.xp / Math.max(1, boundInfo.xpToNextLevel)) * 100
          )
        );
        xpFill.style.width = `${xpPct}%`;
        xpTrack.appendChild(xpFill);
        meta.appendChild(xpTrack);
      }

      meta.appendChild(
        el(
          "div",
          `portrait-stat${session.mode === "combat" && isApPending ? " portrait-stat-ap-pending" : ""}`,
          session.mode === "combat"
            ? `AP ${unit.currentAp}/${unit.maxAp}`
            : `${formatDiceAsRange(unit.attack.damage, unit.bonusDamage ?? 0)} · ${formatRangeLabel(unit.attack.range)}`
        )
      );
      if (unit.boundInstanceId) {
        const refundText = boundInfo ? ` (+${boundInfo.lockedCost})` : "";
        const reabsorbBtn = el(
          "button",
          "portrait-unbind portrait-reabsorb",
          `Re-absorb${refundText}`
        );
        reabsorbBtn.type = "button";
        reabsorbBtn.title = boundInfo
          ? `Re-absorb ${unit.name} and reclaim ${boundInfo.lockedCost} locked Soul-Breath`
          : `Re-absorb ${unit.name} to reclaim locked Soul-Breath`;
        reabsorbBtn.onclick = (event) => {
          event.stopPropagation();
          callbacks.onUnbind(unit.boundInstanceId!);
        };
        meta.appendChild(reabsorbBtn);
      }
    }

    const activeBuffs = session.buffsByUnitId[unit.id];
    const activeDebuffs = session.debuffsByUnitId[unit.id];
    if (
      (activeBuffs && activeBuffs.length > 0) ||
      (activeDebuffs && activeDebuffs.length > 0)
    ) {
      const tagRow = el("div", "portrait-buff-row");
      for (const buff of activeBuffs ?? []) {
        const pill = el(
          "span",
          "status-pill status-pill-buff",
          `${buff.name} ${buff.remainingRounds}t`
        );
        pill.title = `${buff.name} (-${buff.damageReduction} incoming damage, ${buff.remainingRounds} turns)`;
        tagRow.appendChild(pill);
      }
      for (const debuff of activeDebuffs ?? []) {
        const toneClass =
          debuff.statusKind === "acid"
            ? "status-pill-acid"
            : debuff.statusKind === "stun"
              ? "status-pill-stun"
              : debuff.statusKind === "snare"
                ? "status-pill-snare"
                : "status-pill-debuff";
        const pill = el(
          "span",
          `status-pill ${toneClass}`,
          `${debuff.name} ${debuff.remainingRounds}t`
        );
        pill.title = formatDebuffTooltip(debuff);
        tagRow.appendChild(pill);
      }
      meta.appendChild(tagRow);
    }

    card.appendChild(meta);
    roots.roster.appendChild(card);
  }

  // --- Top-Center Status Banner ---
  roots.bannerSlot.replaceChildren();
  if (outcome === "defeat") {
    const banner = el(
      "div",
      "zone-banner crpg-frame zone-banner-defeat hud-interactive"
    );
    banner.appendChild(
      el("span", undefined, `Your ${session.playerClassName} fell in ${session.zoneName}.`)
    );
    const retry = el("button", "crpg-btn crpg-btn-sm", "New Game");
    retry.type = "button";
    retry.onclick = callbacks.onNewGame;
    banner.appendChild(retry);
    roots.bannerSlot.appendChild(banner);
  } else if (view.pendingSummonName) {
    const banner = el(
      "div",
      "zone-banner crpg-frame zone-banner-summon hud-interactive"
    );
    banner.appendChild(
      el(
        "span",
        undefined,
        `Choose spawn tile for ${view.pendingSummonName} · Right-click or Esc to cancel`
      )
    );
    const cancelBtn = el("button", "crpg-btn crpg-btn-sm", "Cancel");
    cancelBtn.type = "button";
    cancelBtn.onclick = callbacks.onCancelSummonPlacement;
    banner.appendChild(cancelBtn);
    roots.bannerSlot.appendChild(banner);
  } else if (view.armedBombId && Object.hasOwn(view.itemCatalog, view.armedBombId)) {
    const bombDef = view.itemCatalog[view.armedBombId];
    const banner = el(
      "div",
      "zone-banner crpg-frame zone-banner-summon hud-interactive"
    );
    banner.appendChild(
      el(
        "span",
        undefined,
        `Throw ${bombDef.name} — Click a hostile in range · Right-click or Esc to cancel`
      )
    );
    const cancelBtn = el("button", "crpg-btn crpg-btn-sm", "Cancel");
    cancelBtn.type = "button";
    cancelBtn.onclick = callbacks.onCancelTacticalItem;
    banner.appendChild(cancelBtn);
    roots.bannerSlot.appendChild(banner);
  } else if (session.zoneCleared) {
    const banner = el(
      "div",
      "zone-banner crpg-frame zone-banner-victory hud-interactive"
    );
    const msg =
      session.zoneClearReason === "exit_reached"
        ? `${session.zoneName} Exit Gate reached — Zone Cleared!`
        : `${session.zoneName} guards defeated — head to the Exit Gate!`;
    banner.appendChild(el("span", undefined, msg));
    if (session.mode === "exploration") {
      const openMap = el("button", "crpg-btn crpg-btn-sm", "Map [M]");
      openMap.type = "button";
      openMap.onclick = callbacks.onToggleWorldMap;
      banner.appendChild(openMap);
    }
    const saveNow = el("button", "crpg-btn crpg-btn-sm", "Save");
    saveNow.type = "button";
    saveNow.onclick = callbacks.onSave;
    banner.appendChild(saveNow);
    roots.bannerSlot.appendChild(banner);
  }

  // --- Bottom-Center Chronicle & Hotbar ---
  roots.bottomDock.replaceChildren();

  // Shape Construct popover anchored cleanly ABOVE the entire bottom dock
  if (view.shapeMenuOpen) {
    const pop = el("div", "shape-popover crpg-frame");
    const title = el("div", "shape-popover-title");
    title.appendChild(el("span", "shape-popover-heading", "Shape Construct"));

    const titleRight = el("div", "shape-popover-right");
    titleRight.appendChild(
      el(
        "span",
        "shape-meta",
        `${binding.currentSoulBreath} Breath · ${binding.boundConstructs.length} / ${binding.maxBoundConstructs} Bound`
      )
    );
    const closeBtn = el("button", "shape-close-btn", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close Shape Construct menu");
    closeBtn.onclick = (event) => {
      event.stopPropagation();
      callbacks.onCloseShapeMenu();
    };
    titleRight.appendChild(closeBtn);
    title.appendChild(titleRight);
    pop.appendChild(title);

    for (const template of Object.values(constructCatalog)) {
      const btn = el("button", "crpg-btn shape-row-btn");
      btn.type = "button";
      const requiredLevel = template.unlockLevel ?? 1;
      const isLocked = session.level < requiredLevel;
      const canAfford =
        !isLocked &&
        binding.currentSoulBreath >= template.bindingCost &&
        binding.boundConstructs.length < binding.maxBoundConstructs &&
        outcome !== "defeat" &&
        (session.mode !== "combat" || session.combat.activeSide === "player");
      btn.disabled = !canAfford;

      const identity = el("div", "shape-row-identity");
      const sCanvas = el("canvas", "shape-portrait-canvas");
      sCanvas.width = 42;
      sCanvas.height = 42;
      renderPortraitCanvas(sCanvas, inferFigureKind(template.name));
      identity.appendChild(sCanvas);

      const left = el("div", "shape-row-left");
      const nameRow = el("div", "shape-row-name");
      nameRow.textContent = template.name;
      left.appendChild(nameRow);
      const armorText =
        (template.armor ?? 0) > 0 ? ` · +${template.armor} Armor` : "";
      const attackAp = template.attack.apCost ?? 5;
      const statusTrait = template.attack.statusEffect
        ? template.attack.statusEffect.kind === "acid"
          ? " · Acid"
          : template.attack.statusEffect.kind === "stun"
            ? " · Stun"
            : " · Snare"
        : "";
      left.appendChild(
        el(
          "div",
          "shape-meta",
          `${template.maxHp} HP${armorText} · ${template.ap} AP (${attackAp} AP atk) · ${formatDiceAsRange(template.attack.damage)} · ${formatRangeLabel(template.attack.range)}${statusTrait}`
        )
      );
      identity.appendChild(left);
      btn.appendChild(identity);
      btn.appendChild(
        el(
          "span",
          `choice-tag shape-cost-pill${isLocked ? " shape-locked-pill" : ""}`,
          isLocked ? `Unlocks Lv ${requiredLevel}` : `Locks ${template.bindingCost} Breath`
        )
      );
      btn.onclick = () => callbacks.onShape(template.id);
      pop.appendChild(btn);
    }

    roots.bottomDock.appendChild(pop);
  }

  if (view.systemMenuOpen || view.audioMenuOpen) {
    const volumes = view.audioVolumes ?? {
      ...DEFAULT_AUDIO_VOLUMES,
      muted: view.sfxMuted,
    };
    const isReducedEffects = view.effectsQuality === "reduced";
    const sysPop = el("div", "system-popover crpg-frame");
    sysPop.setAttribute("role", "dialog");
    sysPop.setAttribute("aria-label", "System Menu");

    const titleRow = el("div", "shape-popover-title");
    titleRow.appendChild(el("span", "shape-popover-heading", "System & Settings"));
    const closeBtn = el("button", "shape-close-btn", "×");
    closeBtn.type = "button";
    closeBtn.title = "Close System Menu";
    closeBtn.setAttribute("aria-label", "Close System Menu");
    closeBtn.onclick = () => {
      callbacks.onCloseSystemMenu?.();
      callbacks.onCloseAudioMenu?.();
    };
    titleRow.appendChild(closeBtn);
    sysPop.appendChild(titleRow);

    const sessionSection = el("div", "system-section");
    sessionSection.appendChild(el("div", "system-section-label", "Session"));
    const sessionRow = el("div", "system-btn-row");
    const saveBtn = el("button", "crpg-btn crpg-btn-sm", "Save");
    saveBtn.type = "button";
    saveBtn.onclick = callbacks.onSave;

    const loadBtn = el("button", "crpg-btn crpg-btn-sm", "Load");
    loadBtn.type = "button";
    loadBtn.disabled = !view.hasSave;
    loadBtn.onclick = callbacks.onLoad;

    const newBtn = el("button", "crpg-btn crpg-btn-sm", "New Game");
    newBtn.type = "button";
    newBtn.onclick = callbacks.onNewGame;
    sessionRow.append(saveBtn, loadBtn, newBtn);
    sessionSection.appendChild(sessionRow);
    sysPop.appendChild(sessionSection);

    const visualSection = el("div", "system-section");
    visualSection.appendChild(el("div", "system-section-label", "Visuals"));
    const effectsBtn = el(
      "button",
      `crpg-btn crpg-btn-sm effects-toggle-btn${isReducedEffects ? " effects-reduced" : ""}`,
      isReducedEffects ? "Effects: Reduced" : "Effects: High"
    );
    effectsBtn.type = "button";
    effectsBtn.setAttribute("aria-pressed", isReducedEffects ? "true" : "false");
    effectsBtn.title =
      "Visual Effects Quality — High enables full lighting, shimmer, bloom, and ambient particles; Reduced lightens ambient darkness, disables post-processing filters, and trims particles.";
    effectsBtn.onclick = callbacks.onToggleEffectsQuality;
    visualSection.appendChild(effectsBtn);
    sysPop.appendChild(visualSection);

    const audioSection = el("div", "system-section");
    const audioHeader = el("div", "system-audio-header");
    audioHeader.appendChild(el("span", "system-section-label", "Audio"));
    const popMuteBtn = el(
      "button",
      `crpg-btn crpg-btn-sm sfx-toggle-btn${volumes.muted ? " sfx-muted" : ""}`,
      volumes.muted ? "Muted" : "Mute All"
    );
    popMuteBtn.type = "button";
    popMuteBtn.setAttribute("aria-pressed", volumes.muted ? "true" : "false");
    popMuteBtn.onclick = callbacks.onToggleMute;
    audioHeader.appendChild(popMuteBtn);
    audioSection.appendChild(audioHeader);

    const buildSliderRow = (
      labelText: string,
      value: number,
      onChange?: (next: number) => void
    ): HTMLElement => {
      const row = el("label", "audio-slider-row");
      const label = el("span", "audio-slider-label", labelText);
      const slider = el("input", "audio-slider");
      slider.type = "range";
      slider.min = "0";
      slider.max = "100";
      slider.step = "1";
      slider.value = String(Math.round(value * 100));
      slider.setAttribute("aria-label", `${labelText} Volume`);
      const pct = el("span", "audio-slider-value", `${Math.round(value * 100)}%`);
      slider.addEventListener("input", () => {
        const rawPct = Number(slider.value);
        pct.textContent = `${rawPct}%`;
        onChange?.(rawPct / 100);
      });
      row.append(label, slider, pct);
      return row;
    };

    audioSection.append(
      buildSliderRow("Master", volumes.master, callbacks.onSetMasterVolume),
      buildSliderRow("SFX", volumes.sfx, callbacks.onSetSfxVolume),
      buildSliderRow("Ambience", volumes.ambience, callbacks.onSetAmbienceVolume)
    );
    sysPop.appendChild(audioSection);

    roots.bottomDock.appendChild(sysPop);
  }

  const chronicleExpanded = Boolean(view.chronicleExpanded);
  const recent = [...session.log].reverse().slice(0, 16);
  const latestLine = recent[0] ?? "Ready.";
  const chronicle = el(
    "div",
    `chronicle-box crpg-frame ${chronicleExpanded ? "chronicle-expanded" : "chronicle-collapsed"}`
  );
  if (chronicleExpanded) {
    const header = el("div", "chronicle-header");
    header.appendChild(el("span", "chronicle-title", "Combat Log"));
    const toggleBtn = el("button", "chronicle-toggle-btn", "Hide ▾");
    toggleBtn.type = "button";
    toggleBtn.setAttribute("aria-expanded", "true");
    toggleBtn.setAttribute("aria-label", "Collapse Combat Log");
    toggleBtn.onclick = () => callbacks.onToggleChronicle?.();
    header.appendChild(toggleBtn);
    chronicle.appendChild(header);

    const list = el("div", "chronicle-entries");
    for (const entry of recent) {
      list.appendChild(el("div", "chronicle-entry", entry));
    }
    chronicle.appendChild(list);
  } else {
    const bar = el("div", "chronicle-bar");
    bar.appendChild(el("div", "chronicle-latest", latestLine));
    const toggleBtn = el("button", "chronicle-toggle-btn", "Log ▴");
    toggleBtn.type = "button";
    toggleBtn.setAttribute("aria-expanded", "false");
    toggleBtn.setAttribute("aria-label", "Expand Combat Log");
    toggleBtn.onclick = (event) => {
      event.stopPropagation();
      callbacks.onToggleChronicle?.();
    };
    bar.onclick = () => callbacks.onToggleChronicle?.();
    bar.appendChild(toggleBtn);
    chronicle.appendChild(bar);
  }
  roots.bottomDock.appendChild(chronicle);

  if (apRemainingUnits.length > 0) {
    const unitList = apRemainingUnits
      .map((u) => `${u.name} (${u.currentAp} AP)`)
      .join(", ");
    const warnBanner = el("div", "end-turn-warning crpg-frame");
    warnBanner.setAttribute("role", "status");
    warnBanner.appendChild(
      el(
        "span",
        "end-turn-warning-text",
        `AP remaining: ${unitList} — press Space again to End Turn`
      )
    );
    roots.bottomDock.appendChild(warnBanner);
  }

  // --- Ability Hotbar (Slots 1-4) with selected-unit label ---
  const activeUnitId = session.selectedUnitId;
  const activeUnit = activeUnitId
    ? session.combat.units.find((u) => u.id === activeUnitId)
    : undefined;
  const isConstructSelected = Boolean(activeUnit && !activeUnit.isPlayer);
  const activeSkills = activeUnitId
    ? getUnitSkills(session, activeUnitId, skillCatalog)
    : [];
  const skillsBySlot = new Map<number, SkillDefinition>();
  for (const skill of activeSkills) {
    skillsBySlot.set(skill.slot, skill);
  }

  const skillPanel = el("div", "skill-bar-panel crpg-frame");
  const skillBarHeader = el("div", "skill-bar-header");
  skillBarHeader.appendChild(
    el(
      "span",
      "skill-bar-owner",
      activeUnit ? `${activeUnit.name} — Skills` : "Skills"
    )
  );
  if (activeUnit) {
    skillBarHeader.appendChild(
      el(
        "span",
        "skill-bar-ap",
        session.mode === "combat"
          ? `${activeUnit.currentAp}/${activeUnit.maxAp} AP`
          : `Ready · ${activeUnit.maxAp} AP/turn`
      )
    );
  }
  skillPanel.appendChild(skillBarHeader);

  const skillBar = el(
    "div",
    `skill-bar${isConstructSelected ? " skill-bar-construct" : ""}`
  );
  skillBar.onmouseleave = () => callbacks.onHoverSkill(null);
  for (let slot = 1; slot <= 4; slot++) {
    const wrap = el("div", "skill-slot-wrap");
    const skill = skillsBySlot.get(slot);
    if (!skill || !activeUnitId) {
      const empty = el(
        "div",
        `skill-slot skill-slot-empty${isConstructSelected ? " skill-slot-construct-empty" : ""}`
      );
      empty.appendChild(el("span", "skill-hotkey", String(slot)));
      empty.appendChild(el("span", "skill-empty-label", "—"));
      wrap.appendChild(empty);
      skillBar.appendChild(wrap);
      continue;
    }

    const usability = canUseSkill(session, activeUnitId, skill.id, skillCatalog);
    const isArmed = view.armedSkillId === skill.id;
    const classes = [
      "skill-slot",
      `skill-vfx-${skill.vfx}`,
      isArmed ? "skill-armed" : "",
      !usability.ok ? "skill-disabled" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const btn = el("button", classes);
    btn.type = "button";
    btn.setAttribute("aria-disabled", usability.ok ? "false" : "true");
    btn.onclick = () => callbacks.onSelectSkill(skill.id);
    btn.onmouseenter = () => callbacks.onHoverSkill(skill.id);
    btn.onmouseleave = () => callbacks.onHoverSkill(null);
    btn.onfocus = () => callbacks.onHoverSkill(skill.id);
    btn.onblur = () => callbacks.onHoverSkill(null);

    btn.appendChild(el("span", "skill-hotkey", String(slot)));
    btn.appendChild(createSkillIconNode(skill));

    const textCol = el("div", "skill-text");
    textCol.appendChild(el("div", "skill-name", skill.name));
    const costParts = [`${skill.apCost} AP`];
    if (skill.sbCost > 0) costParts.push(`${skill.sbCost} Breath`);
    textCol.appendChild(el("div", "skill-cost", costParts.join(" · ")));
    btn.appendChild(textCol);

    if (usability.cooldownRemaining > 0) {
      btn.appendChild(
        el("span", "skill-cd-badge", `CD ${usability.cooldownRemaining}`)
      );
    }

    const tooltip = el("div", "skill-tooltip crpg-frame");
    const tipHeader = el("div", "skill-tip-header");
    tipHeader.appendChild(el("span", "skill-tip-name", skill.name));
    tipHeader.appendChild(el("span", "skill-tip-slot", `[${slot}]`));
    tooltip.appendChild(tipHeader);

    const tipStats = el("div", "skill-tip-stats");
    tipStats.appendChild(el("span", undefined, `${skill.apCost} AP`));
    tipStats.appendChild(
      el("span", undefined, skill.sbCost > 0 ? `${skill.sbCost} Breath` : "Free")
    );
    tipStats.appendChild(el("span", undefined, formatRangeLabel(skill.range)));
    tipStats.appendChild(
      el(
        "span",
        undefined,
        skill.cooldown > 0 ? `Cooldown: ${skill.cooldown}t` : "No cooldown"
      )
    );
    tooltip.appendChild(tipStats);

    tooltip.appendChild(
      el("div", "skill-tip-effect", getSkillEffectSummary(skill, activeUnit))
    );
    tooltip.appendChild(el("div", "skill-tip-desc", skill.description));

    if (!usability.ok && usability.reason) {
      tooltip.appendChild(el("div", "skill-tip-blocked", usability.reason));
    }

    wrap.append(btn, tooltip);
    skillBar.appendChild(wrap);
  }
  skillPanel.appendChild(skillBar);
  roots.bottomDock.appendChild(skillPanel);

  const hotbar = el("div", "hotbar crpg-frame");

  const shapeBtn = el(
    "button",
    `crpg-btn shape-toggle-btn${view.shapeMenuOpen ? " btn-active" : ""}`,
    "Shape"
  );
  shapeBtn.type = "button";
  shapeBtn.setAttribute("aria-expanded", view.shapeMenuOpen ? "true" : "false");
  shapeBtn.onclick = callbacks.onToggleShapeMenu;

  const gearBtn = el(
    "button",
    `crpg-btn gear-toggle-btn${view.inventoryOpen ? " btn-active" : ""}`,
    "Gear [I]"
  );
  gearBtn.type = "button";
  gearBtn.title = "Open Character & Gear (I)";
  gearBtn.onclick = callbacks.onToggleInventory;
  if (session.unspentAttributePoints > 0) {
    gearBtn.appendChild(
      el("span", "gear-badge", String(session.unspentAttributePoints))
    );
  }

  const playerUnit = session.combat.units.find((u) => u.isPlayer === true);
  const canUseQuickPotion = (itemId: string): boolean => {
    const def = view.itemCatalog[itemId];
    if (!def || def.kind !== "consumable") return false;
    const qty = getItemQuantity(session.inventory, itemId);
    if (qty <= 0 || !playerUnit || playerUnit.hp <= 0) return false;
    if (session.mode === "combat") {
      return (
        outcome === "ongoing" &&
        session.combat.activeSide === "player" &&
        playerUnit.currentAp >= def.effect.combatApCost
      );
    }
    return true;
  };

  const crimsonQty = getItemQuantity(session.inventory, "crimson_draught");
  const crimsonDef = view.itemCatalog.crimson_draught;
  const crimsonBtn = el(
    "button",
    "crpg-btn crpg-btn-sm quick-potion-btn quick-potion-hp",
    `Crimson (${crimsonQty})`
  );
  crimsonBtn.type = "button";
  crimsonBtn.disabled = !canUseQuickPotion("crimson_draught");
  crimsonBtn.title = crimsonDef
    ? `${crimsonDef.name} — ${formatItemBonusSummary(crimsonDef)}`
    : "Crimson Draught";
  crimsonBtn.onclick = () => callbacks.onUsePotion("crimson_draught");

  const aetherQty = getItemQuantity(session.inventory, "aether_vial");
  const aetherDef = view.itemCatalog.aether_vial;
  const aetherBtn = el(
    "button",
    "crpg-btn crpg-btn-sm quick-potion-btn quick-potion-sb",
    `Aether (${aetherQty})`
  );
  aetherBtn.type = "button";
  aetherBtn.disabled = !canUseQuickPotion("aether_vial");
  aetherBtn.title = aetherDef
    ? `${aetherDef.name} — ${formatItemBonusSummary(aetherDef)}`
    : "Aether Vial";
  aetherBtn.onclick = () => callbacks.onUsePotion("aether_vial");

  const journalBtn = el("button", "crpg-btn", "Journal [J]");
  journalBtn.type = "button";
  journalBtn.title = "Open Quests & Journal (J)";
  journalBtn.onclick = callbacks.onToggleJournal;

  const goldBtn = el(
    "button",
    "crpg-btn crpg-btn-sm gold-pill-btn",
    `${session.gold}g`
  );
  goldBtn.type = "button";
  goldBtn.disabled = session.mode !== "exploration" || outcome === "defeat";
  goldBtn.title = "Gold carried — click to open Supply Exchange (Peace Mode only)";
  goldBtn.onclick = () => callbacks.onOpenShop();

  const unlockedZoneIds = getUnlockedZoneIds(session);
  const courtyardLocked = !unlockedZoneIds.has("foundry_courtyard");
  const courtyardLockReason = getZoneLockReason(session, "foundry_courtyard");
  const mapBtn = el(
    "button",
    `crpg-btn${courtyardLocked ? " map-btn-locked" : ""}`,
    courtyardLocked ? "Map [M] 🔒" : "Map [M]"
  );
  mapBtn.type = "button";
  mapBtn.disabled = session.mode !== "exploration" || outcome === "defeat";
  mapBtn.title = courtyardLocked
    ? (courtyardLockReason ?? "Locked — clear the previous zone to unlock.")
    : "Open Overworld Map (M, Peace Mode only)";
  mapBtn.onclick = callbacks.onToggleWorldMap;

  const modeBtn = el(
    "button",
    `crpg-btn mode-medallion ${session.mode === "combat" ? "mode-combat" : "mode-peace"}`,
    session.mode === "combat"
      ? `Combat · R${session.combat.round} [F]`
      : "Peace Mode [F]"
  );
  modeBtn.type = "button";
  modeBtn.title = "Toggle Peace / Combat Mode (F)";
  modeBtn.onclick = callbacks.onToggleMode;

  const isConfirmingEndTurn = apRemainingUnits.length > 0;
  const endTurnBtn = el(
    "button",
    `crpg-btn${isConfirmingEndTurn ? " end-turn-confirm" : ""}`,
    isConfirmingEndTurn ? "Confirm End [Space]" : "End Turn [Space]"
  );
  endTurnBtn.type = "button";
  endTurnBtn.title = "End Turn (Space, combat only)";
  endTurnBtn.disabled = !canEndTurn;
  endTurnBtn.onclick = callbacks.onEndTurn;

  const isSystemOpen = Boolean(view.systemMenuOpen || view.audioMenuOpen);
  const menuBtn = el(
    "button",
    `crpg-btn crpg-btn-sm system-menu-btn${isSystemOpen ? " btn-active" : ""}`,
    "Menu"
  );
  menuBtn.type = "button";
  menuBtn.setAttribute("aria-label", "System Menu");
  menuBtn.setAttribute("aria-expanded", isSystemOpen ? "true" : "false");
  menuBtn.title = "System Menu — Save, Load, New Game, Effects & Audio Mixer";
  menuBtn.onclick =
    callbacks.onToggleSystemMenu ??
    callbacks.onToggleAudioMenu ??
    callbacks.onToggleMute;

  hotbar.append(
    shapeBtn,
    gearBtn,
    crimsonBtn,
    aetherBtn,
    journalBtn,
    goldBtn,
    mapBtn,
    modeBtn,
    endTurnBtn,
    menuBtn
  );
  roots.bottomDock.appendChild(hotbar);

  // --- Modals ---
  roots.modalSlot.replaceChildren();

  if (view.campaignVictoryOpen) {
    const modular = assembleModularEpilogue(session, view.epilogueCatalog);
    const ending = modular.ending;
    const slides = modular.slides;
    const safeIdx = Math.max(
      0,
      Math.min(slides.length - 1, view.epilogueSlideIndex)
    );
    const activeSlide = slides[safeIdx];
    const isFirstSlide = safeIdx === 0;
    const isLastSlide = safeIdx === slides.length - 1;
    const corruptionInfo = getAshCorruptionTierInfo(session.factions.corruption);

    const backdrop = el("div", "modal-backdrop");
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-label", ending.title);

    const modal = el(
      "div",
      `modal campaign-victory-modal epilogue-deck-modal ending-theme-${ending.id} crpg-frame`
    );
    modal.style.setProperty("--ending-accent", activeSlide.accentColor);

    const deckTop = el("div", "epilogue-deck-header");
    deckTop.appendChild(el("span", "epilogue-kicker", activeSlide.kicker));
    deckTop.appendChild(
      el("span", "epilogue-counter", `Slide ${safeIdx + 1} of ${slides.length}`)
    );
    modal.appendChild(deckTop);

    modal.appendChild(el("div", "title-crest ending-crest", ending.crest));
    modal.appendChild(
      el("h2", "modal-title campaign-victory-title", activeSlide.title)
    );
    modal.appendChild(
      el("div", "ending-subtitle", `${ending.title} · ${ending.subtitle}`)
    );

    const slideStage = el("div", "epilogue-slide-stage");
    const artWrap = el("div", "epilogue-art-wrap");
    const artImg = document.createElement("img");
    artImg.className = "epilogue-art-img";
    artImg.src = getAssetPath(activeSlide.assetKey);
    artImg.alt = activeSlide.title;
    artWrap.appendChild(artImg);

    const textWrap = el("div", "epilogue-text-wrap");
    textWrap.appendChild(
      el("p", "modal-text epilogue-slide-copy", activeSlide.body)
    );
    if (activeSlide.detailLine) {
      textWrap.appendChild(
        el("div", "epilogue-detail-pill", activeSlide.detailLine)
      );
    }
    slideStage.append(artWrap, textWrap);
    modal.appendChild(slideStage);

    const dotsRow = el("div", "epilogue-dots");
    for (let i = 0; i < slides.length; i++) {
      const dotBtn = el(
        "button",
        `epilogue-dot${i === safeIdx ? " epilogue-dot-active" : ""}`
      );
      dotBtn.type = "button";
      dotBtn.setAttribute(
        "aria-label",
        `Slide ${i + 1}: ${slides[i].title}`
      );
      dotBtn.title = slides[i].title;
      dotBtn.onclick = () => callbacks.onEpilogueSelectSlide(i);
      dotsRow.appendChild(dotBtn);
    }
    modal.appendChild(dotsRow);

    if (isLastSlide) {
      const statsGrid = el("div", "campaign-victory-stats");
      const completedCount = session.completedQuestIds.length;
      const totalQuests = view.questCatalog.list.length;
      const summaryPairs: readonly [string, string][] = [
        ["Class", session.playerClassName],
        ["Level", `Level ${session.level}`],
        ["Day", `Day ${session.day}`],
        ["Quests", `${completedCount} / ${totalQuests}`],
        [
          "Corruption",
          `${session.factions.corruption} (${corruptionInfo.label})`,
        ],
        [
          "Ash Relics",
          `${session.consumedRelics.length} Absorbed · ${session.sealedRelics.length} Sealed`,
        ],
      ];
      for (const [label, value] of summaryPairs) {
        const cell = el("div", "campaign-victory-stat");
        cell.appendChild(el("span", "campaign-victory-stat-label", label));
        cell.appendChild(el("span", "campaign-victory-stat-value", value));
        statsGrid.appendChild(cell);
      }
      modal.appendChild(statsGrid);
    }

    const actions = el("div", "campaign-victory-actions epilogue-nav-actions");
    const prevBtn = el("button", "crpg-btn", "Previous");
    prevBtn.type = "button";
    prevBtn.disabled = isFirstSlide;
    prevBtn.onclick = callbacks.onEpiloguePrev;

    const nextBtn = el(
      "button",
      "crpg-btn title-primary-btn",
      isLastSlide ? "Continue Exploring" : "Next Slide"
    );
    nextBtn.type = "button";
    nextBtn.onclick = isLastSlide
      ? callbacks.onCloseCampaignVictory
      : callbacks.onEpilogueNext;

    const returnBtn = el("button", "crpg-btn", "Return to Title");
    returnBtn.type = "button";
    returnBtn.onclick = callbacks.onNewGame;

    if (!isLastSlide) {
      const skipBtn = el("button", "crpg-btn crpg-btn-sm", "Continue Exploring");
      skipBtn.type = "button";
      skipBtn.onclick = callbacks.onCloseCampaignVictory;
      actions.append(prevBtn, nextBtn, skipBtn, returnBtn);
    } else {
      actions.append(prevBtn, nextBtn, returnBtn);
    }
    modal.appendChild(actions);
    backdrop.appendChild(modal);
    roots.modalSlot.appendChild(backdrop);
  } else if (session.activeDialogue) {
    const tree = dialogueCatalog[session.activeDialogue.dialogueId];
    if (tree) {
      const evaluated = evaluateDialogueChoices(
        tree,
        session.activeDialogue.nodeId,
        {
          factionState: session.factions,
          skills: getSessionDialogueSkills(session),
          rngState: session.combat.rngState,
          playerClassId: session.playerClassId,
        },
        factionCatalog
      );
      if (evaluated.ok) {
        const backdrop = el("div", "modal-backdrop");
        const modal = el("div", "modal dialogue-modal crpg-frame");
        const speakerKey = `${session.activeDialogue.npcId} ${session.activeDialogue.dialogueId}`;
        const activeNpc = session.npcs.find(
          (npc) => npc.id === session.activeDialogue?.npcId
        );
        const portraitStage = createDialoguePortraitStage({
          playerName: playerUnit?.name ?? session.playerClassName,
          playerClassId: session.playerClassId,
          playerClassName: session.playerClassName,
          speakerId: speakerKey,
          speakerName: evaluated.node.speaker,
          speakerSubtitle:
            activeNpc?.title ??
            getSpeakerSubtitle(speakerKey, evaluated.node.speaker),
          speakerNpc: activeNpc,
        });
        modal.appendChild(portraitStage);
        modal.appendChild(el("h3", "modal-title", evaluated.node.speaker));
        modal.appendChild(el("p", "modal-text", evaluated.resolvedText));

        const list = el("div", "modal-list");
        if (activeNpc?.trainer && !isTownHostile(session, session.zoneId)) {
          const trainShortcutBtn = el(
            "button",
            "crpg-btn title-primary-btn",
            `Train Skills with ${activeNpc.name}`
          );
          trainShortcutBtn.type = "button";
          trainShortcutBtn.onclick = () =>
            callbacks.onOpenTrainerFromDialogue(activeNpc.id);
          list.appendChild(trainShortcutBtn);
        }
        if (evaluated.node.isTerminal) {
          const close = el("button", "crpg-btn", "Close");
          close.type = "button";
          close.onclick = callbacks.onCloseDialogue;
          list.appendChild(close);
        } else {
          for (const item of evaluated.choices) {
            const btn = el(
              "button",
              `crpg-btn choice-btn${item.hijacked ? " choice-btn-hijacked" : ""}${item.leadershipRequirement ? (item.leadershipRequirement.met ? " choice-btn-leadership-met" : " choice-btn-leadership-unmet") : ""}`
            );
            btn.type = "button";
            btn.disabled = !item.available;
            if (item.hijacked) {
              const hijackBadge = el(
                "span",
                "choice-hijack-tag",
                `[${item.hijackTag ?? "Ash-Warped"}]`
              );
              hijackBadge.title =
                "High Corruption warped your intended calm response into a volatile outburst.";
              btn.appendChild(hijackBadge);
            }
            if (item.leadershipRequirement) {
              const req = item.leadershipRequirement;
              const badge = el(
                "span",
                `choice-leadership-tag ${req.met ? "choice-leadership-met" : "choice-leadership-unmet"}`,
                `[Leadership ${req.required}]`
              );
              badge.title = req.met
                ? `Leadership requirement met (${req.current}/${req.required})`
                : `Requires Leadership ${req.required} (current: ${req.current})`;
              btn.appendChild(badge);
            }
            if (item.requirementTags.length > 0) {
              for (const reqTag of item.requirementTags) {
                btn.appendChild(
                  el(
                    "span",
                    `choice-faction-req ${reqTag.met ? "choice-faction-req-met" : "choice-faction-req-unmet"}`,
                    `[${reqTag.label}]`
                  )
                );
              }
            }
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
            if (item.consequenceTags.length > 0) {
              const shiftRow = el("span", "choice-shift-row");
              for (const tag of item.consequenceTags) {
                const tagClass =
                  tag.kind === "corruption"
                    ? "choice-shift-tag choice-shift-corrupt"
                    : tag.kind === "gold"
                      ? "choice-shift-tag choice-shift-gold"
                      : tag.kind === "xp"
                        ? "choice-shift-tag choice-shift-xp"
                        : tag.kind === "order"
                          ? "choice-shift-tag choice-shift-order"
                          : tag.kind === "allegiance"
                            ? "choice-shift-tag choice-shift-allegiance"
                            : tag.positive
                              ? "choice-shift-tag choice-shift-pos"
                              : "choice-shift-tag choice-shift-neg";
                shiftRow.appendChild(el("span", tagClass, tag.label));
              }
              btn.appendChild(shiftRow);
            }
            if (!item.available && item.failedReasons.length > 0) {
              btn.appendChild(
                el("span", "choice-reason", item.failedReasons.join(" · "))
              );
            }
            wireChoiceSpeakerFocus(btn, portraitStage);
            btn.onclick = () => callbacks.onChooseDialogue(item.choice.id);
            list.appendChild(btn);
          }
          if (
            session.activeDialogue.dialogueId === "foundry_veylan" ||
            session.activeDialogue.dialogueId === "envoy_ledger_cassian" ||
            session.activeDialogue.dialogueId === "ashfall_quartermaster_elara" ||
            session.activeDialogue.dialogueId === "ash_gate_merchant_cora"
          ) {
            const tradeBtn = el("button", "crpg-btn choice-btn trade-choice-btn");
            tradeBtn.type = "button";
            tradeBtn.disabled = session.mode !== "exploration";
            tradeBtn.appendChild(el("span", undefined, "Trade Supplies"));
            tradeBtn.appendChild(
              el(
                "span",
                "choice-tag",
                session.mode === "exploration"
                  ? `Buy / Sell · ${session.gold} Gold`
                  : "Peace Mode only"
              )
            );
            wireChoiceSpeakerFocus(tradeBtn, portraitStage);
            tradeBtn.onclick = () => callbacks.onOpenShop(activeNpc?.factionId);
            list.appendChild(tradeBtn);
          }
          const back = el("button", "crpg-btn crpg-btn-sm", "Step Away");
          back.type = "button";
          wireChoiceSpeakerFocus(back, portraitStage);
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
    const modal = el("div", "modal dialogue-modal crpg-frame");
    const portraitStage = createDialoguePortraitStage({
      playerName: playerUnit?.name ?? session.playerClassName,
      playerClassId: session.playerClassId,
      playerClassName: session.playerClassName,
      speakerId: `pedestal_vial_${session.activePedestal.propId}`,
      speakerName: session.activePedestal.label,
      speakerSubtitle: "Forbidden Reliquary",
      speakerIsProp: true,
    });
    modal.appendChild(portraitStage);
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
    drink.type = "button";
    drink.appendChild(el("span", undefined, "Drink the Forbidden Vial"));
    drink.appendChild(
      el(
        "span",
        "choice-tag",
        "+40 Max & Current Breath · +25 Corruption · -15 Crown's Vigil"
      )
    );
    wireChoiceSpeakerFocus(drink, portraitStage);
    drink.onclick = callbacks.onDrinkPedestal;

    const leave = el("button", "crpg-btn choice-btn");
    leave.type = "button";
    leave.appendChild(el("span", undefined, "Leave It Untouched"));
    leave.appendChild(
      el("span", "shape-meta", "The vial remains glowing if you return later.")
    );
    wireChoiceSpeakerFocus(leave, portraitStage);
    leave.onclick = callbacks.onClosePedestal;

    list.append(drink, leave);
    modal.appendChild(list);
    backdrop.appendChild(modal);
    roots.modalSlot.appendChild(backdrop);
  } else if (
    session.activeRelicId &&
    Object.hasOwn(view.relicCatalog.byId, session.activeRelicId)
  ) {
    const relic = view.relicCatalog.byId[session.activeRelicId];
    const currentCorruption = session.factions.corruption;
    const currentTierInfo = getAshCorruptionTierInfo(currentCorruption);
    const projectedCorruption = Math.min(
      100,
      currentCorruption + relic.corruptionGain
    );
    const projectedTierInfo = getAshCorruptionTierInfo(projectedCorruption);

    const backdrop = el("div", "modal-backdrop");
    backdrop.onclick = (event) => {
      if (event.target === backdrop) callbacks.onCloseRelic();
    };
    const modal = el("div", "modal dialogue-modal relic-modal crpg-frame");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", relic.name);

    const portraitStage = createDialoguePortraitStage({
      playerName: playerUnit?.name ?? session.playerClassName,
      playerClassId: session.playerClassId,
      playerClassName: session.playerClassName,
      speakerId: `relic_${relic.id}`,
      speakerName: relic.name,
      speakerSubtitle: relic.title,
      speakerIsProp: true,
      customPortrait:
        relic.propSprite === "brazier"
          ? "tiles/prop_brazier.png"
          : "tiles/prop_vial_glowing.png",
    });
    modal.appendChild(portraitStage);
    modal.appendChild(
      el("h3", "modal-title modal-vial-title", relic.name)
    );

    const tierStrip = el("div", "relic-corruption-strip");
    const curPill = el(
      "span",
      "relic-tier-pill",
      `Corruption: ${currentCorruption} / 100 (${currentTierInfo.label})`
    );
    curPill.style.borderColor = currentTierInfo.accentColor;
    curPill.style.color = currentTierInfo.accentColor;
    tierStrip.appendChild(curPill);
    const projPill = el(
      "span",
      "relic-tier-pill relic-tier-projected",
      `If Absorbed: ${projectedCorruption} (${formatAshCorruptionTier(projectedTierInfo.tier)})`
    );
    tierStrip.appendChild(projPill);
    modal.appendChild(tierStrip);

    modal.appendChild(el("p", "modal-text", relic.description));
    modal.appendChild(
      el("p", "modal-text relic-whisper", `"${relic.whisper}"`)
    );

    const list = el("div", "modal-list");
    const absorbBtn = el("button", "crpg-btn btn-vial choice-btn");
    absorbBtn.type = "button";
    absorbBtn.appendChild(el("span", undefined, "Absorb the Ash-Core"));
    absorbBtn.appendChild(
      el(
        "span",
        "choice-tag",
        `${relic.absorbReward.summary} · +${relic.corruptionGain} Corruption`
      )
    );
    wireChoiceSpeakerFocus(absorbBtn, portraitStage);
    absorbBtn.onclick = () => callbacks.onAbsorbRelic(relic.id);

    const sealBtn = el("button", "crpg-btn choice-btn relic-seal-btn");
    sealBtn.type = "button";
    sealBtn.appendChild(el("span", undefined, "Seal Behind a Restraint Ward"));
    sealBtn.appendChild(
      el("span", "choice-tag", relic.sealReward.summary)
    );
    wireChoiceSpeakerFocus(sealBtn, portraitStage);
    sealBtn.onclick = () => callbacks.onSealRelic(relic.id);

    const leaveBtn = el("button", "crpg-btn crpg-btn-sm", "Step Away");
    leaveBtn.type = "button";
    wireChoiceSpeakerFocus(leaveBtn, portraitStage);
    leaveBtn.onclick = callbacks.onCloseRelic;

    list.append(absorbBtn, sealBtn, leaveBtn);
    modal.appendChild(list);
    backdrop.appendChild(modal);
    roots.modalSlot.appendChild(backdrop);
  } else if (view.activeForge) {
    const backdrop = el("div", "modal-backdrop");
    backdrop.onclick = (event) => {
      if (event.target === backdrop) callbacks.onCloseForge();
    };
    const modal = el("div", "modal forge-modal crpg-frame");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", view.activeForge.name);

    const header = el("div", "gear-header");
    const titleWrap = el("div", "gear-title-wrap");
    titleWrap.appendChild(el("h3", "modal-title", view.activeForge.name));
    titleWrap.appendChild(
      el(
        "div",
        "shape-meta",
        "Combine foundry reagents, base gear, and Gold at the anvil to forge upgraded equipment and tactical bombs."
      )
    );
    const headerRight = el("div", "shop-header-right");
    headerRight.appendChild(
      el("span", "shop-gold-pill", `${session.gold} Gold`)
    );
    const closeBtn = el("button", "crpg-btn crpg-btn-sm", "Close [Esc]");
    closeBtn.type = "button";
    closeBtn.onclick = callbacks.onCloseForge;
    headerRight.appendChild(closeBtn);
    header.append(titleWrap, headerRight);
    modal.appendChild(header);

    if (session.mode !== "exploration") {
      modal.appendChild(
        el(
          "div",
          "shop-warning",
          "Forging is locked during Combat Mode. Clear nearby hostiles or return to Peace Mode."
        )
      );
    }

    const recipeList = el("div", "forge-recipe-list");
    const recipes = getAvailableRecipes(
      session,
      view.recipeCatalog,
      view.itemCatalog
    );
    for (const entry of recipes) {
      const card = el(
        "div",
        `forge-recipe-card${entry.canCraft ? " forge-recipe-ready" : ""}`
      );
      const info = el("div", "forge-recipe-info");
      const nameRow = el("div", "gear-item-name-row");
      const qtyLabel =
        entry.recipe.outputQuantity > 1
          ? ` ×${entry.recipe.outputQuantity}`
          : "";
      nameRow.appendChild(
        el("span", "gear-item-name", `${entry.outputItem.name}${qtyLabel}`)
      );
      nameRow.appendChild(
        el(
          "span",
          `gear-tier gear-tier-${entry.outputItem.tier}`,
          entry.outputItem.tier
        )
      );
      const kindLabel =
        entry.outputItem.kind === "equipment"
          ? entry.outputItem.slot.charAt(0).toUpperCase() +
            entry.outputItem.slot.slice(1)
          : entry.outputItem.kind === "consumable"
            ? "Bomb"
            : "Reagent";
      nameRow.appendChild(el("span", "gear-slot-pill", kindLabel));
      info.appendChild(nameRow);

      info.appendChild(el("div", "gear-item-bonus", entry.outputSummary));
      info.appendChild(
        el("div", "forge-recipe-desc", entry.recipe.description)
      );

      const ingRow = el("div", "forge-ingredients");
      for (const ing of entry.ingredients) {
        const met = ing.missing === 0;
        ingRow.appendChild(
          el(
            "span",
            `forge-ing-pill ${met ? "forge-ing-ok" : "forge-ing-missing"}`,
            `${ing.itemName}: ${ing.owned}/${ing.required}`
          )
        );
      }
      if (entry.goldCost > 0) {
        const goldOk = entry.missingGold === 0;
        ingRow.appendChild(
          el(
            "span",
            `forge-ing-pill ${goldOk ? "forge-ing-ok" : "forge-ing-missing"}`,
            `${entry.goldCost} Gold`
          )
        );
      }
      info.appendChild(ingRow);

      const actionCol = el("div", "forge-recipe-action");
      const craftBtn = el("button", "crpg-btn crpg-btn-sm", "Forge");
      craftBtn.type = "button";
      craftBtn.disabled = !entry.canCraft;
      if (entry.reason) {
        craftBtn.title = entry.reason;
      }
      craftBtn.onclick = () => callbacks.onCraftRecipe(entry.recipe.id);
      actionCol.appendChild(craftBtn);
      if (entry.reason) {
        actionCol.appendChild(el("div", "forge-reason", entry.reason));
      }

      card.append(info, actionCol);
      recipeList.appendChild(card);
    }
    modal.appendChild(recipeList);
    backdrop.appendChild(modal);
    roots.modalSlot.appendChild(backdrop);
  } else if (view.activeTrainer) {
    const trainer = view.activeTrainer;
    const backdrop = el("div", "modal-backdrop");
    backdrop.onclick = (event) => {
      if (event.target === backdrop) callbacks.onCloseTrainer();
    };
    const modal = el("div", "modal trainer-modal crpg-frame");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", `${trainer.name} Skill Training`);

    const header = el("div", "gear-header");
    const titleWrap = el("div", "gear-title-wrap");
    titleWrap.appendChild(
      el("h3", "modal-title", `${trainer.name} · Skill Training`)
    );
    titleWrap.appendChild(
      el(
        "div",
        "shape-meta",
        `${trainer.title} · Spend Gold to permanently increase your skill ranks`
      )
    );

    const headerRight = el("div", "shop-header-right");
    headerRight.appendChild(
      el("span", "shop-gold-pill", `${session.gold} Gold`)
    );
    const talkBtn = el("button", "crpg-btn crpg-btn-sm", "Speak");
    talkBtn.type = "button";
    talkBtn.onclick = () => callbacks.onTalkToTrainer(trainer.id);
    const closeBtn = el("button", "crpg-btn crpg-btn-sm", "Close [Esc]");
    closeBtn.type = "button";
    closeBtn.onclick = callbacks.onCloseTrainer;
    headerRight.append(talkBtn, closeBtn);
    header.append(titleWrap, headerRight);
    modal.appendChild(header);

    if (session.mode !== "exploration") {
      modal.appendChild(
        el(
          "div",
          "shop-warning",
          "Skill training is only available in Peace Mode."
        )
      );
    } else if (isTownHostile(session, session.zoneId)) {
      modal.appendChild(
        el(
          "div",
          "shop-warning",
          `${session.zoneName} is hostile — trainers refuse to instruct you.`
        )
      );
    }

    const trainerFactionId = trainer.trainer?.factionId ?? trainer.factionId;
    if (trainerFactionId && Object.hasOwn(factionCatalog, trainerFactionId)) {
      const terms = getFactionVendorTerms(session.factions, trainerFactionId);
      const factionName = factionCatalog[trainerFactionId].name;
      const tone = terms.refusesService
        ? "shop-standing-hostile"
        : terms.percentDelta < 0
          ? "shop-standing-discount"
          : terms.percentDelta > 0
            ? "shop-standing-markup"
            : "shop-standing-neutral";
      modal.appendChild(
        el(
          "div",
          `shop-standing-banner ${tone}`,
          `${factionName} Standing: ${terms.label}`
        )
      );
    }

    const trainerStatsStrip = el("div", "trainer-stats-strip");
    trainerStatsStrip.appendChild(
      el("span", "trainer-stat-pill", `Mechanics: ${getPlayerMechanics(session)}`)
    );
    trainerStatsStrip.appendChild(
      el(
        "span",
        "trainer-stat-pill trainer-stat-pill-leadership",
        `Leadership: ${getPlayerLeadership(session)}`
      )
    );
    modal.appendChild(trainerStatsStrip);

    const offerList = el("div", "trainer-skill-list");
    const offers = getTrainerSkillOffers(session, trainer.id);
    for (const offer of offers) {
      const card = el(
        "div",
        `trainer-skill-card${offer.canTrain ? " trainer-skill-ready" : ""}`
      );
      const info = el("div", "trainer-skill-info");
      const nameRow = el("div", "gear-item-name-row");
      nameRow.appendChild(el("span", "gear-item-name", offer.label));
      const maxed = offer.currentRank >= offer.maxRank;
      nameRow.appendChild(
        el(
          "span",
          `trainer-rank-pill${maxed ? " trainer-rank-maxed" : ""}`,
          maxed
            ? `Rank ${offer.currentRank}/${offer.maxRank} (Max)`
            : `Rank ${offer.currentRank}/${offer.maxRank}`
        )
      );
      if (offer.factionRequirementLabel) {
        nameRow.appendChild(
          el("span", "shop-faction-tag", offer.factionRequirementLabel)
        );
      }
      info.appendChild(nameRow);
      info.appendChild(el("div", "forge-recipe-desc", offer.description));

      const actionCol = el("div", "trainer-skill-action");
      actionCol.appendChild(
        el(
          "span",
          `shop-price${session.gold >= offer.costPerRank && !maxed ? "" : " shop-price-short"}`,
          maxed ? "Mastered" : `${offer.costPerRank} Gold`
        )
      );
      if (!maxed && offer.costPerRank !== offer.baseCostPerRank) {
        actionCol.appendChild(
          el("span", "shop-price-base", `Base ${offer.baseCostPerRank}g`)
        );
      }
      const trainBtn = el(
        "button",
        "crpg-btn crpg-btn-sm",
        maxed ? "Maxed" : "Train"
      );
      trainBtn.type = "button";
      trainBtn.disabled = !offer.canTrain;
      if (offer.reason) {
        trainBtn.title = offer.reason;
      }
      trainBtn.onclick = () => callbacks.onTrainSkill(trainer.id, offer.skillId);
      actionCol.appendChild(trainBtn);
      if (offer.reason && !maxed) {
        actionCol.appendChild(el("div", "forge-reason", offer.reason));
      }

      card.append(info, actionCol);
      offerList.appendChild(card);
    }
    modal.appendChild(offerList);
    backdrop.appendChild(modal);
    roots.modalSlot.appendChild(backdrop);
  } else if (view.shopOpen) {
    roots.modalSlot.appendChild(
      renderShopModal(
        session,
        view.itemCatalog,
        view.shopTab,
        {
          onSwitchTab: callbacks.onSwitchShopTab,
          onBuy: callbacks.onBuyItem,
          onSell: callbacks.onSellItem,
          onClose: callbacks.onCloseShop,
        },
        view.shopFactionId,
        factionCatalog
      )
    );
  } else if (view.inventoryOpen) {
    roots.modalSlot.appendChild(
      renderInventoryModal(session, view.itemCatalog, {
        onClose: callbacks.onToggleInventory,
        onOpenShop: () => callbacks.onOpenShop(),
        onSpendAttribute: callbacks.onSpendAttribute,
        onEquipItem: callbacks.onEquipItem,
        onUnequipSlot: callbacks.onUnequipSlot,
        onUsePotion: callbacks.onUsePotion,
        onArmTacticalItem: callbacks.onArmTacticalItem,
      })
    );
  } else if (view.journalOpen) {
    const backdrop = el("div", "modal-backdrop");
    backdrop.onclick = (event) => {
      if (event.target === backdrop) callbacks.onToggleJournal();
    };
    const modal = el("div", "modal journal-modal crpg-frame");
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-label", "Journal, Quests and Factions");

    const jHeader = el("div", "gear-header");
    jHeader.appendChild(el("h3", "modal-title", "Journal, Quests & Factions"));
    const headerCloseBtn = el("button", "crpg-btn crpg-btn-sm", "Close [Esc]");
    headerCloseBtn.type = "button";
    headerCloseBtn.onclick = callbacks.onToggleJournal;
    jHeader.appendChild(headerCloseBtn);
    modal.appendChild(jHeader);

    const breathSummary =
      reserved > 0
        ? `${binding.currentSoulBreath}/${effectiveMax} (${reserved} Locked of ${binding.maxSoulBreath} Max)`
        : `${binding.currentSoulBreath}/${binding.maxSoulBreath}`;
    const journalCorruptTier = getAshCorruptionTierInfo(
      session.factions.corruption
    );
    modal.appendChild(
      el(
        "p",
        "modal-text",
        `Day ${session.day} · ${session.zoneName} · Gold: ${session.gold}g · Class: ${session.playerClassName} · Corruption: ${session.factions.corruption} / 100 (${journalCorruptTier.label}) · Ash Relics: ${session.consumedRelics.length} Absorbed, ${session.sealedRelics.length} Sealed · Breath: ${breathSummary}`
      )
    );
    modal.appendChild(
      el(
        "div",
        "shape-meta",
        `Combat Breath Regen: +${session.combatBreathRegen}/turn · Persuasion ${session.skills.persuasion ?? 0} · Lore ${session.skills.lore ?? 0} · Mechanics ${getPlayerMechanics(session)} · Leadership ${getPlayerLeadership(session)}`
      )
    );

    const journalTabs = el("div", "shop-tabs journal-tabs");
    const questsTabBtn = el(
      "button",
      `crpg-btn crpg-btn-sm shop-tab-btn${view.journalTab === "quests" ? " btn-active" : ""}`,
      "Quests"
    );
    questsTabBtn.type = "button";
    questsTabBtn.onclick = () => callbacks.onSwitchJournalTab("quests");

    const factionsTabBtn = el(
      "button",
      `crpg-btn crpg-btn-sm shop-tab-btn${view.journalTab === "factions" ? " btn-active" : ""}`,
      "Factions & Allegiance"
    );
    factionsTabBtn.type = "button";
    factionsTabBtn.onclick = () => callbacks.onSwitchJournalTab("factions");

    journalTabs.append(questsTabBtn, factionsTabBtn);
    modal.appendChild(journalTabs);

    if (view.journalTab === "quests") {
      const questStates = getQuestStates(
        session,
        view.questCatalog,
        view.zoneCatalog,
        view.itemCatalog
      );
      const questSection = el("div", "journal-section");
      questSection.appendChild(
        el("div", "gear-section-title", "Quests & Faction Decrees")
      );
      for (const qs of questStates) {
        const rowStateClass = qs.completed
          ? " quest-row-done"
          : qs.failed
            ? " quest-row-failed"
            : "";
        const progressStateClass = qs.completed
          ? " quest-progress-done"
          : qs.failed
            ? " quest-progress-failed"
            : "";
        const mainClass = qs.quest.category === "main" ? " quest-row-main" : "";
        const card = el("div", `quest-row${mainClass}${rowStateClass}`);
        const top = el("div", "quest-row-top");
        const titleGroup = el("span", "quest-title-group");
        if (qs.quest.category === "main") {
          const actRoman =
            qs.quest.act === 1 ? "I" : qs.quest.act === 2 ? "II" : qs.quest.act === 3 ? "III" : "";
          titleGroup.appendChild(
            el(
              "span",
              "quest-main-pill",
              actRoman ? `Main Story · Act ${actRoman}` : "Main Story"
            )
          );
        }
        titleGroup.appendChild(el("span", "quest-title", qs.quest.title));
        if (qs.quest.factionId && Object.hasOwn(factionCatalog, qs.quest.factionId)) {
          titleGroup.appendChild(
            el(
              "span",
              "quest-faction-pill",
              factionCatalog[qs.quest.factionId].name
            )
          );
        }
        top.appendChild(titleGroup);
        top.appendChild(
          el("span", `quest-progress${progressStateClass}`, qs.progressLabel)
        );
        card.appendChild(top);
        card.appendChild(el("div", "quest-desc", qs.quest.description));
        if (qs.stages && qs.stages.length > 0) {
          const stageList = el("div", "quest-stage-list");
          for (const stage of qs.stages) {
            stageList.appendChild(
              el(
                "div",
                stage.completed
                  ? "quest-stage-item quest-stage-done"
                  : "quest-stage-item",
                `${stage.completed ? "✓" : "○"} ${stage.label}`
              )
            );
          }
          card.appendChild(stageList);
        }
        if (qs.failed && qs.lockoutReason) {
          card.appendChild(el("div", "quest-lockout-reason", qs.lockoutReason));
        } else {
          card.appendChild(
            el("div", "quest-reward", `Reward: ${qs.rewardLabel}`)
          );
        }
        questSection.appendChild(card);
      }
      modal.appendChild(questSection);
    } else {
      const factionsPanel = el("div", "factions-panel");

      // 1. Sworn Allegiance Badge Card
      const allegianceId = session.factions.allegiance;
      const allegianceFaction =
        allegianceId && Object.hasOwn(factionCatalog, allegianceId)
          ? factionCatalog[allegianceId]
          : null;
      const allegianceCard = el(
        "div",
        `allegiance-banner${allegianceFaction ? " allegiance-banner-sworn" : ""}`
      );
      if (allegianceFaction) {
        allegianceCard.style.setProperty(
          "--allegiance-color",
          allegianceFaction.color
        );
      }
      const allegianceLeft = el("div", "allegiance-banner-info");
      allegianceLeft.appendChild(
        el("div", "allegiance-banner-kicker", "Formal Allegiance")
      );
      allegianceLeft.appendChild(
        el(
          "div",
          "allegiance-banner-title",
          allegianceFaction
            ? `${allegianceFaction.crest} ${allegianceFaction.name}`
            : "Unaligned"
        )
      );
      allegianceLeft.appendChild(
        el(
          "div",
          "allegiance-banner-sub",
          allegianceFaction
            ? "Formal oath locked — rival factions are permanently Hostile."
            : "Earn Trusted standing (15+) and speak with Envoy Kaelen in Ashfall Outpost to swear a binding oath."
        )
      );
      allegianceCard.appendChild(allegianceLeft);
      allegianceCard.appendChild(
        el(
          "span",
          `allegiance-pill${allegianceFaction ? " allegiance-pill-locked" : ""}`,
          allegianceFaction ? "Sworn" : "Unaligned"
        )
      );
      factionsPanel.appendChild(allegianceCard);

      // 2. Order vs Rebel Alignment Meter
      const orderAxis = session.factions.orderAxis ?? 0;
      const orderLabel = getOrderAxisLabel(orderAxis);
      const orderCard = el("div", "order-axis-card");
      const orderHead = el("div", "order-axis-head");
      orderHead.appendChild(
        el("span", "gear-section-title", "Order vs. Rebel Alignment")
      );
      orderHead.appendChild(
        el(
          "span",
          "order-axis-value",
          `${orderLabel} (${orderAxis >= 0 ? "+" : ""}${orderAxis})`
        )
      );
      orderCard.appendChild(orderHead);

      const orderTrack = el("div", "standing-bar-track order-axis-track");
      orderTrack.appendChild(el("div", "standing-bar-zero"));
      const orderFill = el(
        "div",
        `standing-bar-fill ${orderAxis >= 0 ? "order-fill-positive" : "order-fill-negative"}`
      );
      const orderHalfWidth = Math.min(50, Math.abs(orderAxis) / 2);
      orderFill.style.width = `${orderHalfWidth}%`;
      orderFill.style.left = orderAxis >= 0 ? "50%" : `${50 - orderHalfWidth}%`;
      orderTrack.appendChild(orderFill);
      orderCard.appendChild(orderTrack);

      const orderScale = el("div", "order-axis-scale");
      orderScale.appendChild(el("span", undefined, "Rebel (-100)"));
      orderScale.appendChild(el("span", undefined, "Balanced (0)"));
      orderScale.appendChild(el("span", undefined, "Order (+100)"));
      orderCard.appendChild(orderScale);
      factionsPanel.appendChild(orderCard);

      // 3. Three Major Faction Cards
      const majorList = el("div", "major-factions-list");
      majorList.appendChild(
        el("div", "gear-section-title", "Major Powers of The Ashen Marches")
      );
      for (const faction of getMajorFactions(factionCatalog)) {
        const standing = session.factions.standings[faction.id] ?? {
          reputation: 0,
          hostile: false,
          hostileLocked: false,
        };
        const tier = getReputationTier(standing.reputation, standing.hostile);
        const tierLabel = formatReputationTier(tier);
        const vendorTerms = getFactionVendorTerms(session.factions, faction.id);
        const isSworn = session.factions.allegiance === faction.id;

        const card = el(
          "div",
          `faction-card${isSworn ? " faction-card-sworn" : ""}`
        );
        card.style.setProperty("--faction-accent", faction.color);

        const cardTop = el("div", "faction-card-top");
        const nameWrap = el("div", "faction-card-identity");
        const crestBadge = el("span", "faction-crest-badge", faction.crest);
        crestBadge.style.borderColor = faction.color;
        crestBadge.style.color = faction.color;
        nameWrap.appendChild(crestBadge);
        nameWrap.appendChild(el("span", "faction-card-name", faction.name));
        if (isSworn) {
          nameWrap.appendChild(
            el("span", "allegiance-pill allegiance-pill-locked", "Sworn")
          );
        }
        cardTop.appendChild(nameWrap);

        const scoreWrap = el("div", "faction-card-score");
        scoreWrap.appendChild(
          el("span", `faction-tier-pill tier-${tier}`, tierLabel)
        );
        scoreWrap.appendChild(
          el(
            "span",
            "faction-rep-num",
            `${standing.reputation >= 0 ? "+" : ""}${standing.reputation}`
          )
        );
        cardTop.appendChild(scoreWrap);
        card.appendChild(cardTop);

        const track = el("div", "standing-bar-track");
        track.appendChild(el("div", "standing-bar-zero"));
        const fill = el("div", `standing-bar-fill standing-fill-${tier}`);
        const halfPct = Math.min(50, Math.abs(standing.reputation) / 2);
        fill.style.width = `${halfPct}%`;
        fill.style.left =
          standing.reputation >= 0 ? "50%" : `${50 - halfPct}%`;
        track.appendChild(fill);
        card.appendChild(track);

        card.appendChild(
          el("div", "faction-philosophy", faction.philosophy || faction.description)
        );
        card.appendChild(
          el("div", "faction-terms-note", `Trade & Training: ${vendorTerms.label}`)
        );
        majorList.appendChild(card);
      }
      factionsPanel.appendChild(majorList);

      // 4. Compact Regional Houses Summary
      const regionalFactions = Object.values(factionCatalog).filter(
        (f) => f.category !== "major"
      );
      if (regionalFactions.length > 0) {
        const regionalBox = el("div", "regional-factions-box");
        regionalBox.appendChild(
          el("div", "gear-section-title", "Regional Civil-War Houses")
        );
        for (const faction of regionalFactions) {
          const standing = session.factions.standings[faction.id];
          if (!standing) continue;
          const tier = getStandingTier(standing.reputation);
          const row = el("div", "faction-row");
          row.appendChild(el("span", undefined, faction.name));
          row.appendChild(
            el(
              "span",
              `tier-${standing.hostile ? "hostile" : tier}`,
              `${standing.reputation >= 0 ? "+" : ""}${standing.reputation} (${standing.hostile ? "Hostile" : tier.charAt(0).toUpperCase() + tier.slice(1)})`
            )
          );
          regionalBox.appendChild(row);
        }
        factionsPanel.appendChild(regionalBox);
      }

      const activeFlags = Object.entries(session.factions.flags)
        .filter(([, val]) => val)
        .map(([key]) => key);
      if (activeFlags.length > 0) {
        factionsPanel.appendChild(
          el("div", "shape-meta", `World Flags: ${activeFlags.join(", ")}`)
        );
      }

      modal.appendChild(factionsPanel);
    }

    const closeBtn = el("button", "crpg-btn", "Close Journal");
    closeBtn.type = "button";
    closeBtn.onclick = callbacks.onToggleJournal;
    modal.appendChild(closeBtn);
    backdrop.appendChild(modal);
    roots.modalSlot.appendChild(backdrop);
  }
}

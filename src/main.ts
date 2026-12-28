import rawClasses from "../data/classes.json";
import rawConstructs from "../data/constructs.json";
import rawDialogue from "../data/dialogue.json";
import rawEpilogue from "../data/epilogue.json";
import rawFactions from "../data/factions.json";
import rawItems from "../data/items.json";
import rawLighting from "../data/lighting.json";
import rawQuests from "../data/quests.json";
import rawRecipes from "../data/recipes.json";
import rawRelics from "../data/relics.json";
import rawSkills from "../data/skills.json";
import rawStory from "../data/story.json";
import rawTransitions from "../data/transitions.json";
import rawWorldMap from "../data/worldMap.json";
import { rawZones } from "./data/zoneData";
import { soundEngine } from "./audio/soundEngine";
import {
  STARTING_ATTRIBUTE_POINTS,
  STARTING_SKILL_COUNT,
  MERCHANT_FACTION_ID,
  MAX_ACTIVE_NPC_BARKS,
  NPC_BARK_DURATION_MS,
  absorbAshRelicInSession,
  advanceTownNpcs,
  assembleModularEpilogue,
  buyMerchantItem,
  canTriggerCampaignEnding,
  canUseSkill,
  chooseDialogueOptionInSession,
  closeAshRelicInSession,
  closeDialogueInSession,
  closePedestalInSession,
  continueExploringAfterEnding,
  craftRecipe,
  createClassCatalog,
  createConstructCatalog,
  createDialogueCatalog,
  createEmptyBarkThrottleState,
  createEpilogueCatalog,
  createFactionCatalog,
  createGameSession,
  createItemCatalog,
  createLightingCatalog,
  createQuestCatalog,
  createRecipeCatalog,
  createRelicCatalog,
  createSkillCatalog,
  createStoryCatalog,
  createTransitionCatalog,
  createWorldMapCatalog,
  createZoneCatalog,
  describeDoorTooltip,
  describeExitTooltip,
  describeForgeTooltip,
  describeLeverTooltip,
  describeOwnedChestTooltip,
  describeRelicTooltip,
  describeTrainerTooltip,
  describeTrapTooltip,
  deserializeSession,
  disarmTrap,
  dismissConstruct,
  drinkVialPedestalInSession,
  equipItem,
  filterThrottledNpcBarks,
  findExplorationPath,
  formatAshCorruptionTier,
  getAttributePointsSpent,
  getAttackableTargets,
  getChestFlagId,
  getCombatOutcome,
  getDetectedTrapAt,
  getDoorAt,
  getExitAt,
  getForgeAt,
  getFriendlyUnitsWithRemainingAp,
  getItemQuantity,
  getLeverAt,
  getNpcQuestMarker,
  getPlayerMechanics,
  getPrologueSlides,
  getQuestStates,
  getReachableTiles,
  getRelicAt,
  getRelicResolution,
  getRelicsInZone,
  getSkillRangeTiles,
  getUnitSkills,
  getValidSkillTargets,
  getValidSummonTiles,
  getWorldMapState,
  getZoneLightingPreset,
  getZoneTransition,
  getActForZone,
  interactWithDoor,
  interactWithLever,
  isCurrentTownFriendly,
  isTownHostile,
  manhattanDistance,
  markPrologueSeen,
  moveUnitInSession,
  openAshRelicInSession,
  openLootChest,
  openPedestalInSession,
  positionsEqual,
  runEnemyTurn,
  sanitizeCharacterName,
  sealAshRelicInSession,
  selectUnitInSession,
  sellInventoryItem,
  serializeSession,
  shapeConstructInSession,
  shouldAutoTriggerEndingOnQuestComplete,
  spendAttributePoint,
  startDialogueInSession,
  stepUnitInExploration,
  toggleCombatMode,
  trainSkill,
  travelToZone,
  travelViaExit,
  triggerCampaignEnding,
  unequipSlot,
  usePotion,
  useSkill,
  useTacticalItem,
  type AttributeKey,
  type CombatVisualEvent,
  type EquipmentSlot,
  type GameSessionState,
  type NpcBarkEvent,
  type NpcQuestMarker,
  type Position,
  type ReachableTile,
  type SkillDefinition,
  type SkillEffectSummary,
  type SkillRangeTile,
  type ZoneForge,
  type ZoneNpc,
  type ZoneTrap,
} from "./core";
import { startAssetPreload } from "./render/assetLoader";
import {
  DEFAULT_ZOOM,
  PAN_SPEED_PX_PER_SEC,
  beginPointerDrag,
  centerCameraOnWorldPoint,
  clampCameraToBounds,
  createIdleDragState,
  getZoneWorldBounds,
  normalizeWheelDelta,
  panCamera,
  panCameraByDirection,
  stepCameraZoomPreset,
  updatePointerDrag,
  zoomCameraAtScreenPoint,
  type CameraDragState,
  type CameraState,
  type WorldBounds,
} from "./render/camera";
import { configurePixelArtDefaults } from "./render/pixiTextures";
import {
  type ActionAnimState,
  type FloatingNpcBark,
  type FloatingText,
  type HudExclusionRect,
  type SpellVfxEvent,
} from "./render/canvasRenderer";
import {
  loadEffectsQuality,
  saveEffectsQuality,
  toggleEffectsQuality,
  type EffectsQuality,
} from "./render/pixiEffects";
import { createPixiIsometricRenderer } from "./render/pixiRenderer";
import {
  advanceCombatAnimations,
  clearCombatAnimations,
  createCombatAnimationTimeline,
  enqueueCombatEvent,
  enqueueCombatEvents,
  enqueueConstructBurst,
  enqueueFloatingPopup,
  flushCombatAnimations,
  isHitStopActive,
  resolveCombatAudioSoundId,
  setCombatEffectsReduced,
  type CombatAudioCue,
} from "./render/combatAnimations";
import { WalkMotionSystem, clampDeltaSeconds } from "./render/walkMotion";
import { gridToWorld, screenToTile } from "./render/isoProjection";
import {
  minimapPointerToGrid,
  renderMinimapCanvas,
} from "./render/minimapRenderer";
import {
  inferFigureKind,
  renderPortraitCanvas,
  type FigureKind,
} from "./render/sprites";
import "./styles.css";
import {
  createHudRoots,
  formatEnemyInspectPill,
  formatSkillPreviewPill,
  renderHud,
  updateTacticalPill,
  type JournalTab,
} from "./ui/hud";
import type { ShopTab } from "./ui/shopModal";
import {
  createInitialCreationDraft,
  draftToCreationConfig,
  renderTitleFlow,
  type AppScreen,
  type CreationDraftState,
} from "./ui/titleFlow";
import {
  REPEAT_TRANSITION_AUTO_FADE_MS,
  renderZoneTransitionOverlay,
  type ZoneTransitionOverlayState,
} from "./ui/transitionOverlay";
import {
  renderChapterVictoryModal,
  renderWorldMapOverlay,
} from "./ui/worldMap";

const SAVE_STORAGE_KEY = "ashen_covenant_save_v2";
const EXPLORATION_STEP_MS = 160;
const END_TURN_CONFIRM_MS = 3500;

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const skillCatalog = createSkillCatalog(rawSkills);
const itemCatalog = createItemCatalog(rawItems);
const recipeCatalog = createRecipeCatalog(rawRecipes, itemCatalog);
const questCatalog = createQuestCatalog(rawQuests);
const classCatalog = createClassCatalog(rawClasses, skillCatalog);
const zoneCatalog = createZoneCatalog(rawZones);
const lightingCatalog = createLightingCatalog(
  rawLighting,
  Object.keys(zoneCatalog)
);
const relicCatalog = createRelicCatalog(rawRelics, zoneCatalog);
const epilogueCatalog = createEpilogueCatalog(rawEpilogue);
const storyCatalog = createStoryCatalog(rawStory);
const transitionCatalog = createTransitionCatalog(
  rawTransitions,
  zoneCatalog,
  storyCatalog
);
const worldMapCatalog = createWorldMapCatalog(rawWorldMap, zoneCatalog);
const startingZone = zoneCatalog[worldMapCatalog.startZoneId];

let appScreen: AppScreen = "title";
let prologueSlideIndex = 0;
let activeTransition: ZoneTransitionOverlayState | null = null;
let transitionAutoFadeTimer: number | null = null;
let creationDraft: CreationDraftState = createInitialCreationDraft(classCatalog);
let session: GameSessionState = createGameSession(startingZone, factionCatalog, {
  creation: draftToCreationConfig(creationDraft),
  classCatalog,
  skillCatalog,
});
let hoveredTile: Position | null = null;
let lastMouseClientX = 0;
let lastMouseClientY = 0;
let armedSkillId: string | null = null;
let armedBombId: string | null = null;
let hoveredSkillId: string | null = null;
let pendingSummonTemplateId: string | null = null;
let shapeMenuOpen = false;
let systemMenuOpen = false;
let chronicleExpanded = false;
let journalOpen = false;
let journalTab: JournalTab = "factions";
let inventoryOpen = false;
let shopOpen = false;
let shopTab: ShopTab = "buy";
let shopFactionId: string = MERCHANT_FACTION_ID;
let activeForge: ZoneForge | null = null;
let activeTrainer: ZoneNpc | null = null;
let worldMapOpen = false;
let worldMapSelectedZoneId: string = startingZone.id;
let chapterVictoryOpen = false;
let campaignVictoryOpen = false;
let epilogueSlideIndex = 0;
let effectsQuality: EffectsQuality = loadEffectsQuality();
let walkPath: Position[] = [];
let pendingInteraction:
  | { readonly type: "npc"; readonly id: string }
  | { readonly type: "pedestal"; readonly id: string }
  | { readonly type: "relic"; readonly id: string }
  | { readonly type: "chest"; readonly id: string }
  | { readonly type: "door"; readonly id: string }
  | { readonly type: "lever"; readonly id: string }
  | { readonly type: "trap"; readonly id: string }
  | { readonly type: "forge"; readonly id: string }
  | null = null;
let stepAccumMs = 0;

let cameraFollow = true;
let cameraFocusUnitId: string | null = null;
let endTurnConfirmActive = false;
let endTurnConfirmDeadlineMs = 0;
let endTurnConfirmTimer: number | null = null;
const initialPlayer = session.combat.units.find((u) => u.isPlayer === true)!;
const initialWorld = gridToWorld(
  initialPlayer.position.x,
  initialPlayer.position.y
);
let camera: CameraState = {
  x: initialWorld.wx,
  y: initialWorld.wy,
  zoom: DEFAULT_ZOOM,
};

const keysHeld = new Set<string>();
let dragState: CameraDragState = createIdleDragState();
let capturedPointerId: number | null = null;
let suppressNextCanvasClick = false;
let suppressNextContextMenu = false;
let minimapDragging = false;

const unitRenderPos = new Map<string, { x: number; y: number }>();
for (const unit of session.combat.units) {
  unitRenderPos.set(unit.id, { x: unit.position.x, y: unit.position.y });
}
const npcRenderPos = new Map<string, { x: number; y: number }>();
for (const npc of session.npcs) {
  npcRenderPos.set(npc.id, { x: npc.position.x, y: npc.position.y });
}
const walkMotion = new WalkMotionSystem();
walkMotion.syncPositionsImmediate(
  session.combat.units,
  session.npcs,
  session.facingByUnitId
);

let floatingTexts: FloatingText[] = [];
let npcBarks: FloatingNpcBark[] = [];
let npcBarkThrottle = createEmptyBarkThrottleState();
let spellVfx: SpellVfxEvent[] = [];
let nextBarkBubbleId = 1;
let townIdleAccumMs = 0;
let townWalkAccumMs = 0;
const TOWN_IDLE_TICK_MS = 3000;
const TOWN_WALK_TICK_MS = 1100;
const cachedNpcQuestMarkers = new Map<string, NpcQuestMarker>();
let lastQuestMarkerSession: GameSessionState | null = null;
const actionAnimByUnitId = new Map<string, ActionAnimState>();
const combatAnim = createCombatAnimationTimeline();
setCombatEffectsReduced(combatAnim, effectsQuality === "reduced");
let animClockMs = 0;
let toastTimer: number | null = null;

// Cached viewport size & per-state overlay/minimap caches to eliminate rAF allocations
let viewportW = Math.max(1, window.innerWidth || 1280);
let viewportH = Math.max(1, window.innerHeight || 720);
let cachedHudExclusionRects: HudExclusionRect[] = [];
let hudExclusionRectsDirty = true;
let lastOverlaySession: GameSessionState | null = null;
let lastOverlayArmedSkillId: string | null = null;
let lastOverlayHoveredSkillId: string | null = null;
let lastOverlayPendingSummonId: string | null = null;
let cachedActiveArmedSkill: SkillDefinition | null = null;
let cachedPreviewSkill: SkillDefinition | null = null;
let cachedSkillRangeTiles: readonly SkillRangeTile[] = [];
let cachedReachableTiles: readonly ReachableTile[] = [];
let cachedAttackableIds: readonly string[] = [];
let cachedAttackableSet = new Set<string>();
let cachedSkillTargetTiles: readonly Position[] = [];
let cachedSkillTargetTileKeys = new Set<string>();
let cachedSkillTargetUnitIds = new Set<string>();
let cachedPreviewSkillUnitIds = new Set<string>();
let cachedSummonValidTiles: readonly Position[] = [];
let cachedSummonValidTileKeys = new Set<string>();
let cachedSummonPreviewKind: FigureKind | null = null;
let lastMinimapSession: GameSessionState | null = null;
let lastMinimapCamX = Number.NaN;
let lastMinimapCamY = Number.NaN;
let lastMinimapZoom = Number.NaN;
let lastMinimapVw = -1;
let lastMinimapVh = -1;

function invalidateFrameCaches(): void {
  lastOverlaySession = null;
  lastMinimapSession = null;
}

function pruneExpiredInPlace<T extends { readonly startedAt: number; readonly durationMs: number }>(
  list: T[],
  nowMs: number
): void {
  let write = 0;
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (nowMs - item.startedAt <= item.durationMs) {
      if (write !== i) list[write] = item;
      write++;
    }
  }
  list.length = write;
}

function playCombatAudioCues(cues: readonly CombatAudioCue[]): void {
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    let targetArmor = 0;
    if (cue.targetIds && cue.targetIds.length > 0) {
      for (let t = 0; t < cue.targetIds.length; t++) {
        const unit = session.combat.units.find((u) => u.id === cue.targetIds![t]);
        if (unit) {
          const totalArmor = (unit.armor ?? 0) + (unit.bonusArmor ?? 0);
          if (totalArmor > targetArmor) {
            targetArmor = totalArmor;
          }
        }
      }
    }
    soundEngine.play(resolveCombatAudioSoundId(cue, { targetArmor }));
  }
}

function pushFloatingText(
  text: string,
  pos: Position,
  color: string,
  durationMs = 1100
): void {
  enqueueFloatingPopup(
    combatAnim,
    {
      kind: "system",
      text,
      gx: pos.x,
      gy: pos.y,
      color,
      durationMs,
    },
    performance.now()
  );
}

function playStatusAudioForEvents(events: readonly CombatVisualEvent[]): void {
  const played = new Set<string>();
  for (const ev of events) {
    if (ev.skillKey === "status_acid" && !played.has("acid")) {
      soundEngine.play("status_acid");
      played.add("acid");
    } else if (ev.skillKey === "status_stun" && !played.has("stun")) {
      soundEngine.play("status_stun");
      played.add("stun");
    } else if (ev.skillKey === "status_snare" && !played.has("snare")) {
      soundEngine.play("status_snare");
      played.add("snare");
    }
    for (const t of ev.targets) {
      for (const statusName of t.appliedStatuses) {
        const lower = statusName.toLowerCase();
        if (lower.includes("acid") && !played.has("acid")) {
          soundEngine.play("status_acid");
          played.add("acid");
        } else if (lower.includes("stun") && !played.has("stun")) {
          soundEngine.play("status_stun");
          played.add("stun");
        } else if (lower.includes("snare") && !played.has("snare")) {
          soundEngine.play("status_snare");
          played.add("snare");
        }
      }
    }
  }
}

function emitSkillEffectFeedback(
  effect: SkillEffectSummary,
  _skill: SkillDefinition,
  prevSession?: GameSessionState,
  combatEvent?: CombatVisualEvent
): void {
  if (combatEvent) {
    enqueueCombatEvent(combatAnim, combatEvent, {
      nowMs: animClockMs,
      playerClassId: session.playerClassId,
      facingByUnitId: session.facingByUnitId,
      lockInput: true,
    });
    playStatusAudioForEvents([combatEvent]);
  }

  if (prevSession) {
    emitProgressFeedback(prevSession, session, effect.targetPosition);
  }
}

function emitProgressFeedback(
  prev: GameSessionState,
  next: GameSessionState,
  dropPos: Position
): void {
  const player = next.combat.units.find((u) => u.isPlayer === true);
  const xpDelta = next.xp - prev.xp;
  if (xpDelta > 0) {
    pushFloatingText(
      `+${xpDelta} XP`,
      { x: dropPos.x, y: dropPos.y - 0.4 },
      "#9ce8ff",
      1500
    );
  }

  const goldDelta = next.gold - prev.gold;
  if (goldDelta > 0) {
    pushFloatingText(
      `+${goldDelta} Gold`,
      { x: dropPos.x, y: dropPos.y - (xpDelta > 0 ? 0.65 : 0.4) },
      "#ffd966",
      1550
    );
  }

  // Diff newly gained items (from enemy drops or quest rewards)
  const prevCounts = new Map<string, number>();
  for (const entry of prev.inventory) {
    prevCounts.set(entry.itemId, entry.quantity);
  }
  let offset = goldDelta > 0 && xpDelta > 0 ? 1 : 0;
  for (const entry of next.inventory) {
    const before = prevCounts.get(entry.itemId) ?? 0;
    const gained = entry.quantity - before;
    if (gained > 0 && Object.hasOwn(itemCatalog, entry.itemId)) {
      const name = itemCatalog[entry.itemId].name;
      pushFloatingText(
        gained > 1 ? `+${name} ×${gained}` : `+${name}`,
        { x: dropPos.x, y: dropPos.y - 0.65 - offset * 0.28 },
        "#ffe08a",
        1750
      );
      offset++;
    }
  }

  // Newly completed quests (auto-triggered without double-firing)
  const prevCompleted = new Set(prev.completedQuestIds);
  const newlyCompleted = next.completedQuestIds.filter(
    (id) => !prevCompleted.has(id)
  );
  if (newlyCompleted.length > 0) {
    soundEngine.play("loot");
    if (player) {
      pushFloatingText(
        "QUEST COMPLETE!",
        { x: player.position.x, y: player.position.y - 0.9 },
        "#ffe28a",
        2400
      );
    }
    const firstTitle =
      questCatalog.byId[newlyCompleted[0]]?.title ?? newlyCompleted[0];
    if (next.level <= prev.level) {
      showToast(`Quest Complete: ${firstTitle}!`);
    }
    if (
      newlyCompleted.includes("shatter_the_crucible") &&
      !shouldAutoTriggerEndingOnQuestComplete("shatter_the_crucible")
    ) {
      showToast(
        "Chapter 2 Complete! Ashfall Outpost & the Daylight Outlands are now unlocked on the World Map (M)."
      );
    }
  }

  // Detect construct level-ups across all combat & XP paths
  const prevLevelByInstance = new Map<string, number>();
  for (const bound of prev.combat.bindingState.boundConstructs) {
    prevLevelByInstance.set(bound.instanceId, bound.level);
  }
  const leveledConstructs: { name: string; level: number; position: Position }[] = [];
  for (const bound of next.combat.bindingState.boundConstructs) {
    const beforeLv = prevLevelByInstance.get(bound.instanceId);
    if (beforeLv !== undefined && bound.level > beforeLv) {
      const unit = next.combat.units.find(
        (u) => u.boundInstanceId === bound.instanceId
      );
      if (unit) {
        leveledConstructs.push({
          name: unit.name,
          level: bound.level,
          position: { x: unit.position.x, y: unit.position.y },
        });
      }
    }
  }
  if (leveledConstructs.length > 0) {
    soundEngine.play("construct_level_up");
    for (const entry of leveledConstructs) {
      enqueueConstructBurst(combatAnim, {
        kind: "level_up",
        gx: entry.position.x,
        gy: entry.position.y,
        label: `LEVEL UP! Lv ${entry.level}`,
        nowMs: animClockMs,
      });
    }
    if (next.level <= prev.level) {
      const summary = leveledConstructs
        .map((c) => `${c.name} (Lv ${c.level})`)
        .join(", ");
      showToast(`Construct Level Up: ${summary}!`);
    }
  }

  if (next.level > prev.level && player) {
    soundEngine.play("level_up");
    pushFloatingText(
      "LEVEL UP!",
      { x: player.position.x, y: player.position.y - 0.55 },
      "#ffd966",
      2200
    );
    const unlockParts: string[] = [];
    if (prev.level < 2 && next.level >= 2) {
      unlockParts.push("Ash Golem unlocked!");
    }
    if (prev.level < 3 && next.level >= 3) {
      unlockParts.push("Obsidian Sentinel & Cinder Weaver unlocked!");
    }
    const unlockNote = unlockParts.length > 0 ? ` ${unlockParts.join(" ")}` : "";
    const gainedPts = (next.level - prev.level) * 2;
    showToast(
      `Level ${next.level}! +${gainedPts} Attribute Points (press I).${unlockNote}`
    );
  }
}

function maybeTriggerExplicitCampaignEnding(): void {
  if (!canTriggerCampaignEnding(session)) {
    return;
  }
  const triggered = triggerCampaignEnding(session);
  session = triggered.session;
  epilogueSlideIndex = 0;
  showToast(`Ending Unlocked: ${triggered.ending.title}`);
  campaignVictoryOpen = true;
}

function pushNpcBarks(events: readonly NpcBarkEvent[]): void {
  if (events.length === 0) return;
  const now = performance.now();
  pruneExpiredInPlace(npcBarks, now);
  const player = session.combat.units.find(
    (u) => u.isPlayer === true && u.hp > 0
  );
  const filtered = filterThrottledNpcBarks(events, npcBarkThrottle, {
    nowMs: now,
    playerPosition: player ? player.position : null,
    activeBarks: npcBarks,
    maxActiveBarks: MAX_ACTIVE_NPC_BARKS,
    tick: session.townTick,
  });
  npcBarkThrottle = filtered.state;
  for (const ev of filtered.accepted) {
    npcBarks.push({
      id: nextBarkBubbleId++,
      npcId: ev.npcId,
      text: ev.text,
      gx: ev.x,
      gy: ev.y,
      startedAt: now,
      durationMs: NPC_BARK_DURATION_MS,
    });
  }
}

function didExplorationStepChangeHud(
  prev: GameSessionState,
  next: GameSessionState
): boolean {
  if (
    prev.mode !== next.mode ||
    prev.zoneCleared !== next.zoneCleared ||
    prev.zoneClearReason !== next.zoneClearReason ||
    prev.log !== next.log ||
    prev.gold !== next.gold ||
    prev.xp !== next.xp ||
    prev.level !== next.level ||
    prev.completedQuestIds !== next.completedQuestIds ||
    prev.combat.bindingState.currentSoulBreath !==
      next.combat.bindingState.currentSoulBreath
  ) {
    return true;
  }
  if (prev.combat.units.length !== next.combat.units.length) {
    return true;
  }
  for (let i = 0; i < next.combat.units.length; i++) {
    const a = prev.combat.units[i];
    const b = next.combat.units[i];
    if (a.hp !== b.hp || a.currentAp !== b.currentAp) {
      return true;
    }
  }
  return false;
}

function syncNpcRenderPositionsImmediate(): void {
  npcRenderPos.clear();
  for (const npc of session.npcs) {
    npcRenderPos.set(npc.id, { x: npc.position.x, y: npc.position.y });
  }
  walkMotion.syncPositionsImmediate(
    session.combat.units,
    session.npcs,
    session.facingByUnitId
  );
  npcBarks = [];
  npcBarkThrottle = createEmptyBarkThrottleState();
  townIdleAccumMs = 0;
  townWalkAccumMs = 0;
}

function refreshNpcQuestMarkers(): ReadonlyMap<string, NpcQuestMarker> {
  if (lastQuestMarkerSession === session) {
    return cachedNpcQuestMarkers;
  }
  lastQuestMarkerSession = session;
  cachedNpcQuestMarkers.clear();
  for (const npc of session.npcs) {
    const marker = getNpcQuestMarker(
      session,
      npc,
      questCatalog,
      dialogueCatalog
    );
    if (marker) {
      cachedNpcQuestMarkers.set(npc.id, marker);
    }
  }
  return cachedNpcQuestMarkers;
}

function clearEndTurnConfirm(shouldSync = false): void {
  const wasActive = endTurnConfirmActive;
  endTurnConfirmActive = false;
  endTurnConfirmDeadlineMs = 0;
  if (endTurnConfirmTimer !== null) {
    window.clearTimeout(endTurnConfirmTimer);
    endTurnConfirmTimer = null;
  }
  if (wasActive && shouldSync) {
    syncHud();
  }
}

function armEndTurnConfirm(): void {
  clearEndTurnConfirm(false);
  endTurnConfirmActive = true;
  endTurnConfirmDeadlineMs = performance.now() + END_TURN_CONFIRM_MS;
  endTurnConfirmTimer = window.setTimeout(() => {
    clearEndTurnConfirm(true);
  }, END_TURN_CONFIRM_MS);
  syncHud();
}

function handleToggleMode(): void {
  if (combatAnim.inputLocked) return;
  clearEndTurnConfirm(false);
  const res = toggleCombatMode(session);
  if (!res.ok) {
    showToast(res.error.message);
    syncHud();
    return;
  }
  session = res.session;
  armedSkillId = null;
  hoveredSkillId = null;
  pendingSummonTemplateId = null;
  walkPath = [];
  pendingInteraction = null;
  if (session.mode === "exploration") {
    cameraFocusUnitId = null;
    flushCombatAnimations(combatAnim, animClockMs);
  }
  syncHud();
}

function handleEndTurn(): void {
  if (combatAnim.inputLocked) {
    return;
  }
  if (
    session.mode !== "combat" ||
    session.combat.activeSide !== "player" ||
    getCombatOutcome(session.combat) !== "ongoing"
  ) {
    clearEndTurnConfirm(false);
    return;
  }

  const remaining = getFriendlyUnitsWithRemainingAp(session);
  const confirmStillValid =
    endTurnConfirmActive && performance.now() < endTurnConfirmDeadlineMs;

  if (remaining.length > 0 && !confirmStillValid) {
    armEndTurnConfirm();
    return;
  }

  clearEndTurnConfirm(false);
  soundEngine.play("turn_end");
  const prev = session;
  const res = runEnemyTurn(session, itemCatalog, questCatalog);
  if (!res.ok) {
    showToast(res.error.message);
    syncHud();
    return;
  }
  session = res.session;
  armedSkillId = null;
  armedBombId = null;
  hoveredSkillId = null;
  pendingSummonTemplateId = null;
  if (res.events.length > 0) {
    enqueueCombatEvents(combatAnim, res.events, {
      nowMs: animClockMs,
      playerClassId: session.playerClassId,
      facingByUnitId: session.facingByUnitId,
      lockInput: true,
    });
    playStatusAudioForEvents(res.events);
  }
  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (player) {
    emitProgressFeedback(prev, session, player.position);
  }
  syncHud();
}

function handleSelectSkill(skillId: string): void {
  if (combatAnim.inputLocked) return;
  clearEndTurnConfirm(false);
  const unitId = session.selectedUnitId;
  if (!unitId) {
    syncHud();
    return;
  }
  if (armedSkillId === skillId) {
    armedSkillId = null;
    syncHud();
    return;
  }
  const check = canUseSkill(session, unitId, skillId, skillCatalog);
  if (!check.ok) {
    showToast(check.reason ?? "Cannot use that skill right now.");
    syncHud();
    return;
  }
  armedSkillId = skillId;
  armedBombId = null;
  hoveredSkillId = null;
  pendingSummonTemplateId = null;
  walkPath = [];
  pendingInteraction = null;
  clearCombatAnimations(combatAnim);
  shapeMenuOpen = false;
  soundEngine.play("ui_click");
  syncHud();
}

function handleCycleUnit(reverse = false): void {
  if (combatAnim.inputLocked) return;
  const party = session.combat.units
    .filter((u) => u.faction === "player" && u.hp > 0)
    .sort((a, b) => Number(Boolean(b.isPlayer)) - Number(Boolean(a.isPlayer)));
  if (party.length === 0) return;
  clearEndTurnConfirm(false);
  const currentIdx = party.findIndex((u) => u.id === session.selectedUnitId);
  const nextIdx =
    currentIdx === -1
      ? 0
      : (currentIdx + (reverse ? -1 : 1) + party.length) % party.length;
  const targetUnit = party[nextIdx];
  const res = selectUnitInSession(session, targetUnit.id);
  if (res.ok) {
    session = res.session;
    armedSkillId = null;
    hoveredSkillId = null;
    pendingSummonTemplateId = null;
    cameraFollow = true;
    cameraFocusUnitId = targetUnit.isPlayer ? null : targetUnit.id;
    syncHud();
  }
}

function getActiveArmedSkill(): SkillDefinition | null {
  if (!armedSkillId || !session.selectedUnitId) {
    return null;
  }
  const check = canUseSkill(
    session,
    session.selectedUnitId,
    armedSkillId,
    skillCatalog
  );
  return check.ok && check.skill ? check.skill : null;
}

const app = document.getElementById("app");
if (!app) {
  throw new Error("Missing #app container");
}

const canvas = document.createElement("canvas");
canvas.id = "game-canvas";
configurePixelArtDefaults();
const isoRenderer = createPixiIsometricRenderer(canvas);
void isoRenderer.init(viewportW, viewportH);
window.addEventListener("beforeunload", () => {
  isoRenderer.dispose();
});

function getActiveZoneBounds(): WorldBounds {
  return getZoneWorldBounds(
    session.combat.grid.width,
    session.combat.grid.height
  );
}

function getCanvasViewportMetrics(): {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
} {
  const rect = canvas.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width > 0 ? rect.width : viewportW,
    height: rect.height > 0 ? rect.height : viewportH,
  };
}

function releaseCanvasPointerCapture(pointerId: number | null): void {
  if (pointerId === null) return;
  try {
    if (canvas.hasPointerCapture(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore if pointer capture is already released or unsupported
  }
}

function clearInteractionInputs(): void {
  releaseCanvasPointerCapture(capturedPointerId);
  capturedPointerId = null;
  dragState = createIdleDragState();
  suppressNextCanvasClick = false;
  suppressNextContextMenu = false;
  minimapDragging = false;
  keysHeld.clear();
  canvas.classList.remove("camera-dragging");
}

function syncCanvasDisplaySize(): void {
  viewportW = Math.max(1, window.innerWidth || 1280);
  viewportH = Math.max(1, window.innerHeight || 720);
  canvas.style.width = `${viewportW}px`;
  canvas.style.height = `${viewportH}px`;
  isoRenderer.resize(viewportW, viewportH);
  camera = clampCameraToBounds(camera, getActiveZoneBounds());
  invalidateFrameCaches();
  hudExclusionRectsDirty = true;
  if (worldMapOpen) {
    syncWorldMapOverlay();
  }
}
syncCanvasDisplaySize();
window.addEventListener("resize", syncCanvasDisplaySize);

const toastEl = document.createElement("div");
toastEl.className = "toast";
toastEl.hidden = true;

function syncZoomUi(): void {
  hudRoots.minimapZoomLabel.textContent = `${camera.zoom.toFixed(2)}×`;
  hudRoots.minimapZoomResetBtn.textContent = `${Math.round(camera.zoom * 100)}%`;
}

function recenterCamera(resetZoom = true): void {
  cameraFollow = true;
  const selectedFriendly = session.selectedUnitId
    ? session.combat.units.find(
        (u) =>
          u.id === session.selectedUnitId && u.faction === "player" && u.hp > 0
      )
    : undefined;
  const activeUnit =
    selectedFriendly ?? session.combat.units.find((u) => u.isPlayer === true);
  cameraFocusUnitId =
    activeUnit && !activeUnit.isPlayer ? activeUnit.id : null;
  if (activeUnit) {
    const target = gridToWorld(activeUnit.position.x, activeUnit.position.y);
    camera = centerCameraOnWorldPoint(camera, target.wx, target.wy, {
      zoom: resetZoom ? DEFAULT_ZOOM : camera.zoom,
      bounds: getActiveZoneBounds(),
    });
  } else if (resetZoom) {
    camera = clampCameraToBounds(
      { ...camera, zoom: DEFAULT_ZOOM },
      getActiveZoneBounds()
    );
  }
  syncZoomUi();
}

function zoomCameraByButton(direction: -1 | 0 | 1): void {
  if (appScreen !== "playing" || modalIsOpen()) return;
  const metrics = getCanvasViewportMetrics();
  const bounds = getActiveZoneBounds();
  if (direction === 0) {
    camera = zoomCameraAtScreenPoint(
      camera,
      DEFAULT_ZOOM,
      metrics.width / 2,
      metrics.height / 2,
      metrics.width,
      metrics.height,
      bounds
    );
  } else {
    camera = stepCameraZoomPreset(
      camera,
      direction,
      metrics.width,
      metrics.height,
      bounds
    );
  }
  syncZoomUi();
}

const hudRoots = createHudRoots(() => recenterCamera(true), {
  onZoomOut: () => zoomCameraByButton(-1),
  onZoomReset: () => zoomCameraByButton(0),
  onZoomIn: () => zoomCameraByButton(1),
});
const worldMapLayer = document.createElement("div");
worldMapLayer.className = "world-map-layer";
const transitionLayer = document.createElement("div");
transitionLayer.className = "transition-layer";
transitionLayer.hidden = true;
const flowLayer = document.createElement("div");
flowLayer.className = "flow-layer";
app.append(canvas, hudRoots.layer, worldMapLayer, transitionLayer, flowLayer, toastEl);

function dismissZoneTransition(): void {
  if (transitionAutoFadeTimer !== null) {
    window.clearTimeout(transitionAutoFadeTimer);
    transitionAutoFadeTimer = null;
  }
  if (!activeTransition) {
    return;
  }
  activeTransition = null;
  renderZoneTransitionOverlay(transitionLayer, null, dismissZoneTransition);
}

function showZoneTransition(
  zoneId: string,
  isFirstVisit: boolean,
  prevActId: string | null
): void {
  const transition = getZoneTransition(transitionCatalog, zoneId);
  if (!transition) {
    dismissZoneTransition();
    return;
  }
  if (transitionAutoFadeTimer !== null) {
    window.clearTimeout(transitionAutoFadeTimer);
    transitionAutoFadeTimer = null;
  }
  const act = getActForZone(storyCatalog, transitionCatalog, zoneId);
  const isActReveal = Boolean(act && prevActId !== act.id && isFirstVisit);
  const ctrlFactionId =
    worldMapCatalog.nodesById[zoneId]?.controllingFactionId ??
    zoneCatalog[zoneId]?.controllingFactionId ??
    null;
  const ctrlFaction =
    ctrlFactionId && Object.hasOwn(factionCatalog, ctrlFactionId)
      ? factionCatalog[ctrlFactionId]
      : null;
  activeTransition = {
    transition,
    act,
    isFirstVisit,
    isActReveal,
    controllingFaction: ctrlFaction
      ? {
          id: ctrlFaction.id,
          name: ctrlFaction.name,
          crest: ctrlFaction.crest,
          color: ctrlFaction.color,
        }
      : null,
  };
  renderZoneTransitionOverlay(
    transitionLayer,
    activeTransition,
    dismissZoneTransition
  );
  if (!isFirstVisit) {
    transitionAutoFadeTimer = window.setTimeout(() => {
      transitionAutoFadeTimer = null;
      dismissZoneTransition();
    }, REPEAT_TRANSITION_AUTO_FADE_MS);
  }
}

function syncWorldMapOverlay(): void {
  if (appScreen !== "playing") {
    worldMapLayer.replaceChildren();
    return;
  }

  if (chapterVictoryOpen) {
    const mapState = getWorldMapState(session, worldMapCatalog, zoneCatalog);
    const player = session.combat.units.find((u) => u.isPlayer === true);
    renderChapterVictoryModal(
      worldMapLayer,
      {
        characterName: player?.name ?? session.playerClassName,
        className: session.playerClassName,
        day: session.day,
        zonesCleared: mapState.nodes.filter((n) => n.cleared).length,
        totalZones: mapState.nodes.length,
        corruption: session.factions.corruption,
        boundConstructCount: session.combat.bindingState.boundConstructs.length,
      },
      {
        onOpenWorldMap() {
          chapterVictoryOpen = false;
          worldMapSelectedZoneId = session.zoneId;
          worldMapOpen = true;
          syncWorldMapOverlay();
        },
        onNewGame: returnToTitle,
      }
    );
    return;
  }

  if (!worldMapOpen) {
    worldMapLayer.replaceChildren();
    return;
  }

  const mapState = getWorldMapState(session, worldMapCatalog, zoneCatalog);
  const activeQuests = getQuestStates(
    session,
    questCatalog,
    zoneCatalog,
    itemCatalog
  ).filter((questView) => questView.status === "active");
  renderWorldMapOverlay(
    worldMapLayer,
    mapState,
    worldMapSelectedZoneId,
    {
      onSelectNode(zoneId) {
        soundEngine.play("ui_click");
        worldMapSelectedZoneId = zoneId;
        syncWorldMapOverlay();
      },
      onTravel(zoneId) {
        handleTravelToZone(zoneId);
      },
      onOpenTrade() {
        openShop();
      },
      onClose() {
        soundEngine.play("ui_click");
        worldMapOpen = false;
        syncWorldMapOverlay();
      },
    },
    activeQuests,
    factionCatalog
  );
}

function resolveDefaultShopFactionId(explicitFactionId?: string): string {
  if (explicitFactionId && Object.hasOwn(factionCatalog, explicitFactionId)) {
    return explicitFactionId;
  }
  if (session.activeDialogue) {
    const activeNpc = session.npcs.find(
      (npc) => npc.id === session.activeDialogue?.npcId
    );
    if (
      activeNpc?.factionId &&
      Object.hasOwn(factionCatalog, activeNpc.factionId)
    ) {
      return activeNpc.factionId;
    }
  }
  const zoneMerchant = session.npcs.find(
    (npc) =>
      npc.role === "merchant" &&
      npc.factionId &&
      Object.hasOwn(factionCatalog, npc.factionId)
  );
  return zoneMerchant?.factionId ?? MERCHANT_FACTION_ID;
}

function openShop(tab: ShopTab = "buy", explicitFactionId?: string): void {
  if (appScreen !== "playing") return;
  if (getCombatOutcome(session.combat) === "defeat") {
    showToast("Cannot trade while defeated.");
    return;
  }
  if (session.mode !== "exploration") {
    showToast("Return to Peace Mode to trade supplies.");
    return;
  }
  shopFactionId = resolveDefaultShopFactionId(explicitFactionId);
  clearEndTurnConfirm(false);
  if (session.activeDialogue) {
    session = closeDialogueInSession(session);
  }
  worldMapOpen = false;
  shapeMenuOpen = false;
  systemMenuOpen = false;
  journalOpen = false;
  inventoryOpen = false;
  activeForge = null;
  activeTrainer = null;
  armedSkillId = null;
  armedBombId = null;
  pendingSummonTemplateId = null;
  walkPath = [];
  pendingInteraction = null;
  clearInteractionInputs();
  shopTab = tab;
  shopOpen = true;
  soundEngine.play("ui_click");
  syncWorldMapOverlay();
  syncHud();
}

function openWorldMap(): void {
  if (appScreen !== "playing") return;
  if (getCombatOutcome(session.combat) === "defeat") {
    showToast("Cannot open the Overworld Map while defeated.");
    return;
  }
  if (session.mode !== "exploration") {
    showToast("Return to Peace Mode before opening the Overworld Map.");
    return;
  }
  clearEndTurnConfirm(false);
  shapeMenuOpen = false;
  systemMenuOpen = false;
  journalOpen = false;
  inventoryOpen = false;
  shopOpen = false;
  activeForge = null;
  activeTrainer = null;
  chapterVictoryOpen = false;
  campaignVictoryOpen = false;
  armedSkillId = null;
  pendingSummonTemplateId = null;
  walkPath = [];
  pendingInteraction = null;
  clearInteractionInputs();
  worldMapSelectedZoneId = session.zoneId;
  worldMapOpen = true;
  soundEngine.play("ui_click");
  syncHud();
  syncWorldMapOverlay();
}

function handleToggleWorldMap(): void {
  if (worldMapOpen) {
    soundEngine.play("ui_click");
    worldMapOpen = false;
    syncWorldMapOverlay();
    return;
  }
  if (
    session.activeDialogue ||
    session.activePedestal ||
    journalOpen ||
    inventoryOpen ||
    shopOpen ||
    Boolean(activeForge) ||
    Boolean(activeTrainer) ||
    chapterVictoryOpen ||
    campaignVictoryOpen
  ) {
    return;
  }
  openWorldMap();
}

function applyZoneArrival(
  nextSession: GameSessionState,
  townRested: boolean,
  viaExit: boolean,
  isFirstVisit: boolean,
  prevActId: string | null
): void {
  session = nextSession;
  worldMapOpen = false;
  chapterVictoryOpen = false;
  campaignVictoryOpen = false;
  worldMapSelectedZoneId = session.zoneId;
  clearEndTurnConfirm(false);
  armedSkillId = null;
  armedBombId = null;
  hoveredSkillId = null;
  pendingSummonTemplateId = null;
  walkPath = [];
  pendingInteraction = null;
  hoveredTile = null;
  spellVfx = [];
  floatingTexts = [];
  actionAnimByUnitId.clear();
  clearCombatAnimations(combatAnim);
  isoRenderer.onZoneTransition(session.zoneId);
  soundEngine.setZoneAmbience(session.zoneId);
  invalidateFrameCaches();
  shapeMenuOpen = false;
  systemMenuOpen = false;
  journalOpen = false;
  inventoryOpen = false;
  shopOpen = false;
  activeForge = null;
  activeTrainer = null;
  cameraFocusUnitId = null;
  clearInteractionInputs();
  unitRenderPos.clear();
  for (const unit of session.combat.units) {
    unitRenderPos.set(unit.id, { x: unit.position.x, y: unit.position.y });
  }
  syncNpcRenderPositionsImmediate();
  recenterCamera();
  if (townRested) {
    soundEngine.play("town_rest");
    const player = session.combat.units.find((u) => u.isPlayer === true);
    if (player) {
      pushFloatingText("TOWN RESTED", player.position, "#ffe28a", 1800);
    }
    showToast(`${session.zoneName} — Rested (HP & Soul-Breath restored).`);
  } else {
    soundEngine.play("travel");
    showToast(
      viaExit ? `Entered ${session.zoneName}` : `Day ${session.day} — ${session.zoneName}`
    );
  }
  syncHud();
  syncWorldMapOverlay();
  showZoneTransition(session.zoneId, isFirstVisit, prevActId);
}

function handleTravelToZone(targetZoneId: string): void {
  const prevActId =
    getActForZone(storyCatalog, transitionCatalog, session.zoneId)?.id ?? null;
  const res = travelToZone(
    session,
    targetZoneId,
    worldMapCatalog,
    zoneCatalog,
    {
      questCatalog,
      itemCatalog,
      factionCatalog,
    }
  );
  if (!res.ok) {
    showToast(res.error.message);
    return;
  }
  applyZoneArrival(res.session, res.townRested, false, res.isFirstVisit, prevActId);
}

function handleTravelViaExit(exitId: string): void {
  const prevActId =
    getActForZone(storyCatalog, transitionCatalog, session.zoneId)?.id ?? null;
  const res = travelViaExit(
    session,
    exitId,
    worldMapCatalog,
    zoneCatalog,
    {
      questCatalog,
      itemCatalog,
      factionCatalog,
    }
  );
  if (!res.ok) {
    showToast(res.error.message);
    return;
  }
  applyZoneArrival(res.session, res.townRested, true, res.isFirstVisit, prevActId);
}

function showToast(message: string): void {
  toastEl.textContent = message;
  toastEl.hidden = false;
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
    toastTimer = null;
  }, 2400);
}

function hasSavedGame(): boolean {
  try {
    return window.localStorage.getItem(SAVE_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

function loadSavedRun(): boolean {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) {
      showToast("No saved game found.");
      return false;
    }
    const loaded = deserializeSession(raw);
    if (!loaded.ok) {
      showToast(loaded.error.message);
      return false;
    }
    session = loaded.session;
    clearEndTurnConfirm(false);
    armedSkillId = null;
    hoveredSkillId = null;
    pendingSummonTemplateId = null;
    walkPath = [];
    pendingInteraction = null;
    spellVfx = [];
    floatingTexts = [];
    actionAnimByUnitId.clear();
    clearCombatAnimations(combatAnim);
    shapeMenuOpen = false;
    systemMenuOpen = false;
    journalOpen = false;
    inventoryOpen = false;
    shopOpen = false;
    activeForge = null;
    activeTrainer = null;
    armedBombId = null;
    worldMapOpen = false;
    chapterVictoryOpen = false;
    campaignVictoryOpen = false;
    dismissZoneTransition();
    worldMapSelectedZoneId = session.zoneId;
    soundEngine.setZoneAmbience(session.zoneId);
    unitRenderPos.clear();
    for (const unit of session.combat.units) {
      unitRenderPos.set(unit.id, { ...unit.position });
    }
    syncNpcRenderPositionsImmediate();
    recenterCamera();
    syncWorldMapOverlay();
    showToast("Saved game loaded.");
    return true;
  } catch {
    showToast("Could not load saved game.");
    return false;
  }
}

function returnToTitle(): void {
  appScreen = "title";
  prologueSlideIndex = 0;
  dismissZoneTransition();
  clearEndTurnConfirm(false);
  armedSkillId = null;
  hoveredSkillId = null;
  pendingSummonTemplateId = null;
  walkPath = [];
  pendingInteraction = null;
  clearCombatAnimations(combatAnim);
  shapeMenuOpen = false;
  systemMenuOpen = false;
  journalOpen = false;
  inventoryOpen = false;
  shopOpen = false;
  activeForge = null;
  activeTrainer = null;
  armedBombId = null;
  worldMapOpen = false;
  chapterVictoryOpen = false;
  campaignVictoryOpen = false;
  clearInteractionInputs();
  soundEngine.stopAmbience();
  creationDraft = createInitialCreationDraft(classCatalog);
  syncHud();
  syncWorldMapOverlay();
  syncFlow();
}

function finishPrologue(): void {
  session = markPrologueSeen(session);
  appScreen = "playing";
  soundEngine.setZoneAmbience(session.zoneId);
  syncHud();
  syncFlow();
  showZoneTransition(session.zoneId, true, null);
}

function syncFlow(): void {
  const player = session.combat.units.find((u) => u.isPlayer === true);
  hudRoots.layer.hidden = appScreen !== "playing";
  hudExclusionRectsDirty = true;
  const prologueSlides = getPrologueSlides(storyCatalog, session.playerClassId);

  renderTitleFlow(
    flowLayer,
    {
      screen: appScreen,
      hasSave: hasSavedGame(),
      classCatalog,
      skillCatalog,
      draft: creationDraft,
      selectedCharacterName: player?.name ?? session.playerClassName,
      selectedClassName: session.playerClassName,
      prologueSlides,
      prologueSlideIndex,
    },
    {
      onOpenCreate() {
        creationDraft = createInitialCreationDraft(classCatalog);
        appScreen = "create";
        syncFlow();
      },
      onContinue() {
        if (loadSavedRun()) {
          appScreen = "playing";
          syncHud();
          syncFlow();
        }
      },
      onBackToTitle() {
        appScreen = "title";
        syncFlow();
      },
      onSelectClass(classId) {
        const cls = classCatalog[classId];
        if (!cls) return;
        creationDraft = {
          ...creationDraft,
          classId,
          skillIds: [...cls.defaultSkills],
        };
        syncFlow();
      },
      onChangeName(name) {
        creationDraft = { ...creationDraft, name };
        const cls = classCatalog[creationDraft.classId];
        const pill = flowLayer.querySelector(".summary-pill-name");
        if (pill && cls) {
          pill.textContent = sanitizeCharacterName(name, cls.name);
        }
      },
      onAdjustAttribute(key: AttributeKey, delta: 1 | -1) {
        const current = creationDraft.attributes[key];
        const spent = getAttributePointsSpent(creationDraft.attributes);
        if (delta === 1 && spent >= STARTING_ATTRIBUTE_POINTS) return;
        if (delta === -1 && current <= 0) return;
        creationDraft = {
          ...creationDraft,
          attributes: {
            ...creationDraft.attributes,
            [key]: current + delta,
          },
        };
        syncFlow();
      },
      onToggleSkill(skillId) {
        const idx = creationDraft.skillIds.indexOf(skillId);
        if (idx !== -1) {
          creationDraft = {
            ...creationDraft,
            skillIds: creationDraft.skillIds.filter((id) => id !== skillId),
          };
          syncFlow();
          return;
        }
        if (creationDraft.skillIds.length >= STARTING_SKILL_COUNT) {
          return;
        }
        creationDraft = {
          ...creationDraft,
          skillIds: [...creationDraft.skillIds, skillId],
        };
        syncFlow();
      },
      onConfirmCreate() {
        if (creationDraft.skillIds.length !== STARTING_SKILL_COUNT) {
          showToast(`Choose exactly ${STARTING_SKILL_COUNT} starting skills.`);
          return;
        }
        session = createGameSession(startingZone, factionCatalog, {
          seed: Date.now() & 0xfffffff,
          creation: draftToCreationConfig(creationDraft),
          classCatalog,
          skillCatalog,
        });
        prologueSlideIndex = 0;
        dismissZoneTransition();
        clearEndTurnConfirm(false);
        armedSkillId = null;
        pendingSummonTemplateId = null;
        walkPath = [];
        pendingInteraction = null;
        spellVfx = [];
        floatingTexts = [];
        actionAnimByUnitId.clear();
        clearCombatAnimations(combatAnim);
        shapeMenuOpen = false;
        journalOpen = false;
        inventoryOpen = false;
        shopOpen = false;
        worldMapOpen = false;
        chapterVictoryOpen = false;
        campaignVictoryOpen = false;
        worldMapSelectedZoneId = session.zoneId;
        unitRenderPos.clear();
        for (const unit of session.combat.units) {
          unitRenderPos.set(unit.id, { ...unit.position });
        }
        syncNpcRenderPositionsImmediate();
        recenterCamera();
        appScreen = "intro";
        syncHud();
        syncWorldMapOverlay();
        syncFlow();
      },
      onProloguePrev() {
        if (prologueSlideIndex > 0) {
          prologueSlideIndex -= 1;
          syncFlow();
        }
      },
      onPrologueNext() {
        if (prologueSlideIndex + 1 < prologueSlides.length) {
          prologueSlideIndex += 1;
          syncFlow();
        } else {
          finishPrologue();
        }
      },
      onPrologueSelectSlide(index: number) {
        if (index >= 0 && index < prologueSlides.length) {
          prologueSlideIndex = index;
          syncFlow();
        }
      },
      onEnterFoundry() {
        finishPrologue();
      },
    }
  );
}

function refreshHudExclusionRects(): void {
  hudExclusionRectsDirty = false;
  if (hudRoots.layer.hidden) {
    cachedHudExclusionRects = [];
    return;
  }
  const panels = hudRoots.layer.querySelectorAll<HTMLElement>(
    ".bottom-dock, .roster-stack, .minimap-frame, .zone-banner"
  );
  const rects: HudExclusionRect[] = [];
  for (let i = 0; i < panels.length; i++) {
    const el = panels[i];
    if (el.hidden) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 1 && r.height > 1) {
      rects.push({
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
      });
    }
  }
  cachedHudExclusionRects = rects;
}

function syncHud(): void {
  hudExclusionRectsDirty = true;
  renderHud(
    hudRoots,
    {
      session,
      constructCatalog,
      factionCatalog,
      dialogueCatalog,
      skillCatalog,
      itemCatalog,
      recipeCatalog,
      questCatalog,
      zoneCatalog,
      relicCatalog,
      epilogueCatalog,
      epilogueSlideIndex,
      armedSkillId,
      armedBombId,
      pendingSummonName: pendingSummonTemplateId
        ? (constructCatalog[pendingSummonTemplateId]?.name ?? null)
        : null,
      endTurnConfirmActive,
      hasSave: hasSavedGame(),
      shapeMenuOpen,
      journalOpen,
      journalTab,
      inventoryOpen,
      shopOpen,
      shopTab,
      shopFactionId,
      activeForge,
      activeTrainer,
      campaignVictoryOpen,
      sfxMuted: soundEngine.isMuted(),
      systemMenuOpen,
      chronicleExpanded,
      audioVolumes: soundEngine.getVolumes(),
      effectsQuality,
      zoom: camera.zoom,
    },
    {
      onSelectUnit(unitId) {
        const res = selectUnitInSession(session, unitId);
        if (res.ok) {
          clearEndTurnConfirm(false);
          session = res.session;
          armedSkillId = null;
          hoveredSkillId = null;
          pendingSummonTemplateId = null;
          const targetUnit = session.combat.units.find((u) => u.id === unitId);
          cameraFollow = true;
          cameraFocusUnitId = targetUnit && !targetUnit.isPlayer ? unitId : null;
          soundEngine.play("ui_click");
          syncHud();
        }
      },
      onSelectSkill: handleSelectSkill,
      onHoverSkill(skillId) {
        if (hoveredSkillId === skillId) return;
        hoveredSkillId = skillId;
        lastOverlaySession = null;
      },
      onShape(templateId) {
        const template = constructCatalog[templateId];
        if (!template) {
          showToast("Unknown construct template.");
          return;
        }
        if (session.mode === "combat" && session.combat.activeSide !== "player") {
          showToast("Cannot shape constructs during the enemy turn.");
          return;
        }
        if (getCombatOutcome(session.combat) === "defeat") {
          showToast("Cannot shape constructs after defeat.");
          return;
        }
        const requiredLevel = template.unlockLevel ?? 1;
        if (session.level < requiredLevel) {
          showToast(`${template.name} unlocks at Level ${requiredLevel}.`);
          return;
        }
        const binding = session.combat.bindingState;
        if (binding.boundConstructs.length >= binding.maxBoundConstructs) {
          showToast("Bound construct limit reached.");
          return;
        }
        if (binding.currentSoulBreath < template.bindingCost) {
          showToast("Not enough Soul-Breath to shape that construct.");
          return;
        }
        const validTiles = getValidSummonTiles(session);
        if (validTiles.length === 0) {
          showToast("No open tile within range to summon that construct.");
          return;
        }
        clearEndTurnConfirm(false);
        armedSkillId = null;
        hoveredSkillId = null;
        walkPath = [];
        pendingInteraction = null;
        shapeMenuOpen = false;
        pendingSummonTemplateId = templateId;
        soundEngine.play("ui_click");
        syncHud();
      },
      onCancelSummonPlacement() {
        if (!pendingSummonTemplateId) return;
        pendingSummonTemplateId = null;
        soundEngine.play("ui_click");
        syncHud();
      },
      onUnbind(instanceId) {
        const res = dismissConstruct(session, instanceId);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        clearEndTurnConfirm(false);
        session = res.session;
        armedSkillId = null;
        pendingSummonTemplateId = null;
        if (cameraFocusUnitId === instanceId) {
          cameraFocusUnitId = null;
        }
        unitRenderPos.delete(instanceId);
        soundEngine.play("construct_dismiss");
        if (res.constructPosition) {
          enqueueConstructBurst(combatAnim, {
            kind: "dismiss",
            gx: res.constructPosition.x,
            gy: res.constructPosition.y,
            label:
              res.refunded > 0
                ? `+${res.refunded} BREATH`
                : "RE-ABSORBED",
            nowMs: animClockMs,
          });
        }
        showToast(
          `Re-absorbed ${res.constructName} (+${res.refunded} Soul-Breath reclaimed).`
        );
        syncHud();
      },
      onToggleShapeMenu() {
        shapeMenuOpen = !shapeMenuOpen;
        if (shapeMenuOpen) {
          pendingSummonTemplateId = null;
          systemMenuOpen = false;
          journalOpen = false;
          inventoryOpen = false;
          shopOpen = false;
        }
        soundEngine.play("ui_click");
        syncHud();
      },
      onCloseShapeMenu() {
        if (!shapeMenuOpen) return;
        shapeMenuOpen = false;
        soundEngine.play("ui_click");
        syncHud();
      },
      onToggleJournal() {
        journalOpen = !journalOpen;
        if (journalOpen) {
          pendingSummonTemplateId = null;
          shapeMenuOpen = false;
          systemMenuOpen = false;
          inventoryOpen = false;
          shopOpen = false;
        }
        soundEngine.play("ui_click");
        syncHud();
      },
      onSwitchJournalTab(tab) {
        journalTab = tab;
        soundEngine.play("ui_click");
        syncHud();
      },
      onToggleInventory() {
        inventoryOpen = !inventoryOpen;
        if (inventoryOpen) {
          pendingSummonTemplateId = null;
          shapeMenuOpen = false;
          systemMenuOpen = false;
          journalOpen = false;
          shopOpen = false;
        }
        soundEngine.play("ui_click");
        syncHud();
      },
      onOpenShop(factionId) {
        openShop("buy", factionId);
      },
      onCloseShop() {
        shopOpen = false;
        soundEngine.play("ui_click");
        syncHud();
      },
      onSwitchShopTab(tab) {
        shopTab = tab;
        soundEngine.play("ui_click");
        syncHud();
      },
      onBuyItem(itemId) {
        const res = buyMerchantItem(
          session,
          itemId,
          itemCatalog,
          shopFactionId
        );
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("loot");
        const boughtName = itemCatalog[itemId]?.name ?? itemId;
        showToast(`Bought ${boughtName} (-${res.cost} Gold).`);
        syncHud();
      },
      onSellItem(itemId) {
        const res = sellInventoryItem(
          session,
          itemId,
          itemCatalog,
          shopFactionId
        );
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("loot");
        const soldName = itemCatalog[itemId]?.name ?? itemId;
        showToast(`Sold ${soldName} (+${res.goldEarned} Gold).`);
        syncHud();
      },
      onToggleMute() {
        const muted = soundEngine.toggleMute();
        showToast(muted ? "Audio muted." : "Audio enabled.");
        syncHud();
      },
      onToggleSystemMenu() {
        systemMenuOpen = !systemMenuOpen;
        if (systemMenuOpen) {
          shapeMenuOpen = false;
        }
        soundEngine.play("ui_click");
        syncHud();
      },
      onCloseSystemMenu() {
        if (!systemMenuOpen) return;
        systemMenuOpen = false;
        syncHud();
      },
      onToggleChronicle() {
        chronicleExpanded = !chronicleExpanded;
        soundEngine.play("ui_click");
        syncHud();
      },
      onSetMasterVolume(value) {
        soundEngine.setMasterVolume(value);
      },
      onSetSfxVolume(value) {
        soundEngine.setSfxVolume(value);
      },
      onSetAmbienceVolume(value) {
        soundEngine.setAmbienceVolume(value);
      },
      onToggleEffectsQuality() {
        effectsQuality = toggleEffectsQuality(effectsQuality);
        saveEffectsQuality(effectsQuality);
        setCombatEffectsReduced(combatAnim, effectsQuality === "reduced");
        soundEngine.play("ui_click");
        showToast(
          effectsQuality === "reduced"
            ? "Effects: Reduced (filters disabled, trimmed particles)."
            : "Effects: High (full lighting, bloom, and filters)."
        );
        syncHud();
      },
      onSpendAttribute(key) {
        const res = spendAttributePoint(session, key);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("ui_click");
        syncHud();
      },
      onEquipItem(itemId) {
        const prev = session;
        const res = equipItem(session, itemId, itemCatalog, questCatalog);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("ui_click");
        const player = session.combat.units.find((u) => u.isPlayer === true);
        if (player) {
          emitProgressFeedback(prev, session, player.position);
        }
        maybeTriggerExplicitCampaignEnding();
        syncHud();
      },
      onUnequipSlot(slot) {
        const res = unequipSlot(session, slot, itemCatalog);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("ui_click");
        syncHud();
      },
      onUsePotion(itemId) {
        const res = usePotion(session, itemId, itemCatalog);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        clearEndTurnConfirm(false);
        session = res.session;
        soundEngine.play("heal");
        const player = session.combat.units.find((u) => u.isPlayer === true);
        if (player) {
          if (res.healedHp > 0) {
            pushFloatingText(`+${res.healedHp} HP`, player.position, "#7dff9e", 1300);
          }
          if (res.restoredBreath > 0) {
            pushFloatingText(
              `+${res.restoredBreath} BREATH`,
              player.position,
              "#7ee6e0",
              1300
            );
          }
        }
        syncHud();
      },
      onArmTacticalItem(itemId) {
        const def = itemCatalog[itemId];
        if (!def || def.kind !== "consumable") return;
        inventoryOpen = false;
        armedSkillId = null;
        pendingSummonTemplateId = null;
        armedBombId = itemId;
        walkPath = [];
        pendingInteraction = null;
        soundEngine.play("ui_click");
        showToast(`Click a hostile within Range ${def.effect.range} to throw ${def.name}.`);
        syncHud();
      },
      onCancelTacticalItem() {
        if (!armedBombId) return;
        armedBombId = null;
        soundEngine.play("ui_click");
        syncHud();
      },
      onCraftRecipe(recipeId) {
        const res = craftRecipe(session, recipeId, recipeCatalog, itemCatalog);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("forge_craft");
        if (activeForge) {
          pushFloatingText(
            `FORGED ${res.craftedItem.name.toUpperCase()}!`,
            { x: activeForge.x, y: activeForge.y },
            "#ffd966",
            1700
          );
        }
        showToast(`Forged ${res.craftedItem.name}!`);
        syncHud();
      },
      onCloseForge() {
        activeForge = null;
        soundEngine.play("ui_click");
        syncHud();
      },
      onTrainSkill(npcId, skillId) {
        const res = trainSkill(session, npcId, skillId);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("train_skill");
        const player = session.combat.units.find((u) => u.isPlayer === true);
        if (player) {
          pushFloatingText(
            `RANK ${res.newRank}!`,
            player.position,
            "#ffe28a",
            1500
          );
        }
        showToast(session.log[session.log.length - 1] ?? "Skill trained!");
        syncHud();
      },
      onOpenTrainerFromDialogue(npcId) {
        const npc = session.npcs.find((n) => n.id === npcId);
        if (!npc || !npc.trainer) return;
        session = closeDialogueInSession(session);
        activeTrainer = npc;
        soundEngine.play("ui_click");
        syncHud();
      },
      onTalkToTrainer(npcId) {
        const res = startDialogueInSession(session, npcId, dialogueCatalog);
        activeTrainer = null;
        if (res.ok) {
          session = res.session;
        }
        soundEngine.play("ui_click");
        syncHud();
      },
      onCloseTrainer() {
        activeTrainer = null;
        soundEngine.play("ui_click");
        syncHud();
      },
      onToggleWorldMap: handleToggleWorldMap,
      onToggleMode: handleToggleMode,
      onEndTurn: handleEndTurn,
      onRecenter: () => recenterCamera(true),
      onSave() {
        try {
          window.localStorage.setItem(
            SAVE_STORAGE_KEY,
            serializeSession(session)
          );
          soundEngine.play("ui_click");
          showToast("Game saved to browser.");
          syncHud();
        } catch {
          showToast("Could not save to localStorage.");
        }
      },
      onLoad() {
        if (loadSavedRun()) {
          soundEngine.play("ui_click");
          appScreen = "playing";
          syncHud();
          syncFlow();
        }
      },
      onNewGame: returnToTitle,
      onChooseDialogue(choiceId) {
        const prev = session;
        const res = chooseDialogueOptionInSession(
          session,
          choiceId,
          dialogueCatalog,
          factionCatalog,
          questCatalog,
          itemCatalog
        );
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        if (res.leadershipSucceeded) {
          soundEngine.play("leadership_success");
        } else {
          soundEngine.play("ui_click");
        }
        const player = session.combat.units.find((u) => u.isPlayer);
        if (res.leadershipSucceeded && player) {
          pushFloatingText(
            "LEADERSHIP!",
            { x: player.position.x, y: player.position.y - 0.65 },
            "#ffe082",
            1700
          );
        }
        if (res.skillCheckResult && player) {
          pushFloatingText(
            res.skillCheckResult.outcome.toUpperCase(),
            player.position,
            res.skillCheckResult.outcome === "success" ? "#8ce8a5" : "#ff8888"
          );
        }
        if (player) {
          emitProgressFeedback(prev, session, player.position);
        }
        maybeTriggerExplicitCampaignEnding();
        syncHud();
      },
      onCloseDialogue() {
        session = closeDialogueInSession(session);
        soundEngine.play("ui_click");
        syncHud();
      },
      onDrinkPedestal() {
        const prev = session;
        const res = drinkVialPedestalInSession(
          session,
          factionCatalog,
          questCatalog,
          itemCatalog
        );
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("spell_arcane");
        const player = session.combat.units.find((u) => u.isPlayer);
        if (player) {
          pushFloatingText("+40 MAX BREATH", player.position, "#c785ff", 1600);
          emitProgressFeedback(prev, session, player.position);
        }
        syncHud();
      },
      onClosePedestal() {
        session = closePedestalInSession(session);
        soundEngine.play("ui_click");
        syncHud();
      },
      onAbsorbRelic(relicId) {
        const prev = session;
        const res = absorbAshRelicInSession(session, relicId, relicCatalog, {
          questCatalog,
          itemCatalog,
          factionCatalog,
          zoneCatalog,
        });
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("spell_arcane");
        const player = session.combat.units.find((u) => u.isPlayer);
        if (player) {
          pushFloatingText(
            `+${res.relic.corruptionGain} CORRUPTION`,
            player.position,
            "#d580ff",
            1700
          );
          emitProgressFeedback(prev, session, player.position);
        }
        const tierMsg =
          res.tierAfter !== res.tierBefore
            ? ` Corruption tier: ${formatAshCorruptionTier(res.tierAfter)}!`
            : "";
        showToast(
          `Absorbed ${res.relic.name} (${res.relic.absorbReward.summary}).${tierMsg}`
        );
        syncHud();
      },
      onSealRelic(relicId) {
        const prev = session;
        const res = sealAshRelicInSession(session, relicId, relicCatalog, {
          factionCatalog,
          questCatalog,
          itemCatalog,
          zoneCatalog,
        });
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        soundEngine.play("heal");
        const player = session.combat.units.find((u) => u.isPlayer);
        if (player) {
          pushFloatingText("RELIC SEALED", player.position, "#7de0a8", 1600);
          emitProgressFeedback(prev, session, player.position);
        }
        showToast(`Sealed ${res.relic.name} (${res.relic.sealReward.summary}).`);
        syncHud();
      },
      onCloseRelic() {
        session = closeAshRelicInSession(session);
        soundEngine.play("ui_click");
        syncHud();
      },
      onEpiloguePrev() {
        if (epilogueSlideIndex > 0) {
          epilogueSlideIndex -= 1;
          soundEngine.play("ui_click");
          syncHud();
        }
      },
      onEpilogueNext() {
        const total = assembleModularEpilogue(session, epilogueCatalog).slides.length;
        if (epilogueSlideIndex + 1 < total) {
          epilogueSlideIndex += 1;
          soundEngine.play("ui_click");
          syncHud();
        }
      },
      onEpilogueSelectSlide(index) {
        const total = assembleModularEpilogue(session, epilogueCatalog).slides.length;
        if (index >= 0 && index < total) {
          epilogueSlideIndex = index;
          soundEngine.play("ui_click");
          syncHud();
        }
      },
      onCloseCampaignVictory() {
        session = continueExploringAfterEnding(session);
        campaignVictoryOpen = false;
        epilogueSlideIndex = 0;
        soundEngine.play("ui_click");
        showToast("Continuing your journey across The Ashen Marches.");
        syncHud();
      },
    }
  );
}

function handleMoveTrapFeedback(feedback: {
  readonly detectedTraps?: readonly ZoneTrap[];
  readonly trapEvent?: CombatVisualEvent | null;
}): void {
  if (feedback.detectedTraps && feedback.detectedTraps.length > 0) {
    soundEngine.play("trap_detect");
    for (const trap of feedback.detectedTraps) {
      pushFloatingText("TRAP SPOTTED!", { x: trap.x, y: trap.y }, "#ffbe5c", 1600);
    }
    walkPath = [];
    pendingInteraction = null;
    showToast(
      `Trap spotted: ${feedback.detectedTraps[0].name} — click to disarm!`
    );
  }
  if (feedback.trapEvent) {
    soundEngine.play("trap_trigger");
    walkPath = [];
    pendingInteraction = null;
    enqueueCombatEvent(combatAnim, feedback.trapEvent, {
      nowMs: animClockMs,
      playerClassId: session.playerClassId,
      facingByUnitId: session.facingByUnitId,
      lockInput: false,
    });
    showToast(`Triggered ${feedback.trapEvent.actorName}!`);
  }
}

function tryOpenPendingInteraction(): boolean {
  if (!pendingInteraction) return false;
  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (!player) {
    pendingInteraction = null;
    return false;
  }

  if (pendingInteraction.type === "npc") {
    const npc = session.npcs.find((n) => n.id === pendingInteraction!.id);
    if (npc && manhattanDistance(player.position, npc.position) <= 2) {
      pendingInteraction = null;
      walkPath = [];
      if (npc.trainer && !isTownHostile(session, session.zoneId)) {
        shapeMenuOpen = false;
        journalOpen = false;
        inventoryOpen = false;
        shopOpen = false;
        activeForge = null;
        activeTrainer = npc;
        soundEngine.play("ui_click");
        syncHud();
        return true;
      }
      const res = startDialogueInSession(session, npc.id, dialogueCatalog);
      if (res.ok) {
        session = res.session;
        syncHud();
        return true;
      }
    }
  } else if (pendingInteraction.type === "pedestal") {
    const prop = session.props.find((p) => p.id === pendingInteraction!.id);
    if (prop && manhattanDistance(player.position, prop.position) <= 2) {
      const res = openPedestalInSession(session, prop.id);
      pendingInteraction = null;
      walkPath = [];
      if (res.ok) {
        session = res.session;
        syncHud();
        return true;
      }
      showToast(res.error.message);
    }
  } else if (pendingInteraction.type === "relic") {
    const relic = relicCatalog.byId[pendingInteraction.id];
    if (relic && manhattanDistance(player.position, relic.position) <= 2) {
      const res = openAshRelicInSession(session, relic.id, relicCatalog);
      pendingInteraction = null;
      walkPath = [];
      if (res.ok) {
        session = res.session;
        soundEngine.play("ui_click");
        syncHud();
        return true;
      }
      showToast(res.error.message);
    }
  } else if (pendingInteraction.type === "chest") {
    const prop = session.props.find((p) => p.id === pendingInteraction!.id);
    if (prop && manhattanDistance(player.position, prop.position) <= 2) {
      const prev = session;
      const res = openLootChest(
        session,
        prop.id,
        itemCatalog,
        questCatalog,
        factionCatalog
      );
      pendingInteraction = null;
      walkPath = [];
      if (res.ok) {
        session = res.session;
        if (res.theftDetected) {
          soundEngine.play("crime_alert");
          pushFloatingText(
            "CRIME! TOWN HOSTILE!",
            prop.position,
            "#ff6b6b",
            2200
          );
          showToast(
            `Caught stealing from ${prop.label ?? "owned chest"}! ${session.zoneName} turned hostile!`
          );
        } else {
          soundEngine.play("loot");
          showToast(
            res.stolenUnseen
              ? `Quietly pilfered ${prop.label ?? "Owned Chest"} unseen.`
              : res.itemsLooted.length > 0 || res.goldLooted > 0
                ? `Looted ${prop.label ?? "Chest"} — press I for Gear.`
                : `${prop.label ?? "Chest"} was empty.`
          );
        }
        emitProgressFeedback(prev, session, prop.position);
        syncHud();
        return true;
      }
      showToast(res.error.message);
    }
  } else if (pendingInteraction.type === "door") {
    const door = session.doors.find((d) => d.id === pendingInteraction!.id);
    if (door && manhattanDistance(player.position, { x: door.x, y: door.y }) <= 1) {
      const prevMode = session.mode;
      const res = interactWithDoor(session, door.id, itemCatalog);
      pendingInteraction = null;
      walkPath = [];
      if (res.ok) {
        session = res.session;
        const pos = { x: door.x, y: door.y };
        if (
          res.outcome === "opened" ||
          res.outcome === "closed" ||
          res.outcome === "unlocked_key" ||
          res.outcome === "unlocked_mechanics"
        ) {
          soundEngine.play("door_open");
          pushFloatingText(
            res.outcome === "closed"
              ? "CLOSED"
              : res.outcome === "opened"
                ? "OPENED"
                : "UNLOCKED!",
            pos,
            "#8ce8a5",
            1200
          );
          if (prevMode === "exploration" && session.mode === "combat") {
            showToast("Hostile spotted beyond the door — Combat Mode engaged!");
          } else {
            showToast(session.log[session.log.length - 1] ?? `${door.name} opened.`);
          }
        } else {
          soundEngine.play("door_locked");
          pushFloatingText("LOCKED", pos, "#ff9e66", 1200);
          showToast(session.log[session.log.length - 1] ?? `${door.name} is locked.`);
        }
        syncHud();
        return true;
      }
      showToast(res.error.message);
    }
  } else if (pendingInteraction.type === "lever") {
    const lever = session.levers.find((l) => l.id === pendingInteraction!.id);
    if (lever && manhattanDistance(player.position, { x: lever.x, y: lever.y }) <= 1) {
      const prevMode = session.mode;
      const res = interactWithLever(session, lever.id);
      pendingInteraction = null;
      walkPath = [];
      if (res.ok) {
        session = res.session;
        soundEngine.play("lever_pull");
        if (res.targetDoor) {
          soundEngine.play("door_open");
          pushFloatingText(
            res.doorOpened ? "GATE OPENED!" : "GATE CLOSED",
            { x: res.targetDoor.x, y: res.targetDoor.y },
            res.doorOpened ? "#7ef0c8" : "#e8b468",
            1400
          );
        }
        pushFloatingText(
          res.lever.pulled ? "LEVER PULLED" : "LEVER RESET",
          { x: lever.x, y: lever.y },
          "#7ee6e0",
          1100
        );
        if (prevMode === "exploration" && session.mode === "combat") {
          showToast("Hostile spotted beyond the gate — Combat Mode engaged!");
        } else {
          showToast(session.log[session.log.length - 1] ?? `${lever.name} toggled.`);
        }
        syncHud();
        return true;
      }
      showToast(res.error.message);
    }
  } else if (pendingInteraction.type === "trap") {
    const trap = session.traps.find((t) => t.id === pendingInteraction!.id);
    if (trap && manhattanDistance(player.position, { x: trap.x, y: trap.y }) <= 1) {
      const prev = session;
      const res = disarmTrap(session, trap.id, questCatalog, itemCatalog);
      pendingInteraction = null;
      walkPath = [];
      if (res.ok) {
        session = res.session;
        const trapPos = { x: trap.x, y: trap.y };
        if (res.disarmed) {
          soundEngine.play("trap_disarm");
          pushFloatingText("DISARMED!", trapPos, "#8ce8a5", 1300);
          emitProgressFeedback(prev, session, trapPos);
          showToast(
            `Disarmed ${trap.name} (+${res.xpAwarded} XP).`
          );
        } else {
          soundEngine.play("trap_trigger");
          if (res.combatEvent) {
            enqueueCombatEvent(combatAnim, res.combatEvent, {
              nowMs: animClockMs,
              playerClassId: session.playerClassId,
              facingByUnitId: session.facingByUnitId,
              lockInput: false,
            });
          }
          showToast(`Disarm failed — ${trap.name} detonated!`);
        }
        syncHud();
        return true;
      }
      showToast(res.error.message);
    }
  } else if (pendingInteraction.type === "forge") {
    const forge = session.forges.find((f) => f.id === pendingInteraction!.id);
    if (forge && manhattanDistance(player.position, { x: forge.x, y: forge.y }) <= 1) {
      pendingInteraction = null;
      walkPath = [];
      if (session.mode !== "exploration") {
        showToast("Return to Peace Mode to use the Forge.");
        return true;
      }
      shapeMenuOpen = false;
      journalOpen = false;
      inventoryOpen = false;
      shopOpen = false;
      armedSkillId = null;
      armedBombId = null;
      activeForge = forge;
      soundEngine.play("ui_click");
      syncHud();
      return true;
    }
  }
  return false;
}

function walkPlayerToAdjacent(
  targetPos: Position,
  interaction:
    | { readonly type: "npc"; readonly id: string }
    | { readonly type: "pedestal"; readonly id: string }
    | { readonly type: "relic"; readonly id: string }
    | { readonly type: "chest"; readonly id: string }
    | { readonly type: "door"; readonly id: string }
    | { readonly type: "lever"; readonly id: string }
    | { readonly type: "trap"; readonly id: string }
    | { readonly type: "forge"; readonly id: string }
): void {
  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (!player) return;

  pendingInteraction = interaction;
  if (tryOpenPendingInteraction()) {
    return;
  }

  if (session.mode !== "exploration") {
    pendingInteraction = null;
    showToast("Move closer in Combat Mode to interact.");
    return;
  }

  const dirs: readonly Position[] = [
    { x: 0, y: 1 },
    { x: 1, y: 0 },
    { x: -1, y: 0 },
    { x: 0, y: -1 },
  ];
  let best: readonly Position[] | null = null;
  for (const dir of dirs) {
    const adj = { x: targetPos.x + dir.x, y: targetPos.y + dir.y };
    const path = findExplorationPath(session, "player", adj);
    if (path && (best === null || path.length < best.length)) {
      best = path;
    }
  }

  if (best && best.length > 0) {
    walkPath = [...best];
    stepAccumMs = EXPLORATION_STEP_MS;
  } else {
    pendingInteraction = null;
    showToast("Cannot reach that spot.");
  }
}

function modalIsOpen(): boolean {
  return (
    appScreen !== "playing" ||
    Boolean(activeTransition) ||
    worldMapOpen ||
    chapterVictoryOpen ||
    campaignVictoryOpen ||
    Boolean(
      session.activeDialogue ||
        session.activePedestal ||
        session.activeRelicId ||
        journalOpen ||
        inventoryOpen ||
        shopOpen ||
        activeForge ||
        activeTrainer
    )
  );
}

// Lazy Web Audio unlock & click-outside dismiss for HUD popovers
document.addEventListener(
  "pointerdown",
  (event) => {
    soundEngine.unlock();
    if (appScreen !== "playing" || (!shapeMenuOpen && !systemMenuOpen)) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    let changed = false;
    if (
      shapeMenuOpen &&
      !target.closest(".shape-popover") &&
      !target.closest(".shape-toggle-btn")
    ) {
      shapeMenuOpen = false;
      changed = true;
    }
    if (
      systemMenuOpen &&
      !target.closest(".system-popover") &&
      !target.closest(".system-menu-btn")
    ) {
      systemMenuOpen = false;
      changed = true;
    }
    if (changed) {
      syncHud();
    }
  },
  { passive: true }
);

// --- Pointer events on main isometric canvas (360° drag-pan + cursor-anchored zoom) ---
function captureDragPointer(pointerId: number): void {
  if (capturedPointerId === pointerId) return;
  try {
    canvas.setPointerCapture(pointerId);
    capturedPointerId = pointerId;
  } catch {
    // Ignore if browser rejects pointer capture
  }
}

function endPointerDrag(event: PointerEvent): void {
  if (event.button === 0) {
    minimapDragging = false;
  }
  if (!dragState.active || dragState.pointerId !== event.pointerId) {
    return;
  }
  const dragged = dragState.movedPastDeadzone;
  const button = dragState.button;
  releaseCanvasPointerCapture(capturedPointerId);
  capturedPointerId = null;
  dragState = createIdleDragState();
  canvas.classList.remove("camera-dragging");
  if (event.type === "pointerup" && dragged) {
    if (button === 0) {
      suppressNextCanvasClick = true;
    } else if (button === 2) {
      suppressNextContextMenu = true;
    }
  }
}

canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
  if (event.button === 1) {
    event.preventDefault();
  }
  if (appScreen !== "playing" || modalIsOpen()) return;
  suppressNextCanvasClick = false;
  dragState = beginPointerDrag(
    event.pointerId,
    event.button,
    event.clientX,
    event.clientY
  );
  if (event.button === 1 || event.button === 2) {
    captureDragPointer(event.pointerId);
  }
});

canvas.addEventListener("pointermove", (event) => {
  lastMouseClientX = event.clientX;
  lastMouseClientY = event.clientY;
  const metrics = getCanvasViewportMetrics();
  const sx = event.clientX - metrics.left;
  const sy = event.clientY - metrics.top;

  if (
    dragState.active &&
    dragState.pointerId === event.pointerId &&
    appScreen === "playing" &&
    !modalIsOpen()
  ) {
    const updated = updatePointerDrag(
      dragState,
      event.pointerId,
      event.clientX,
      event.clientY
    );
    dragState = updated.state;
    if (dragState.movedPastDeadzone) {
      captureDragPointer(event.pointerId);
      canvas.classList.add("camera-dragging");
      if (dragState.button === 0) {
        suppressNextCanvasClick = true;
      } else if (dragState.button === 2) {
        suppressNextContextMenu = true;
      }
      if (updated.shouldPan) {
        cameraFollow = false;
        camera = panCamera(
          camera,
          updated.dx,
          updated.dy,
          getActiveZoneBounds()
        );
      }
      updateTacticalPill(hudRoots, null);
      return;
    }
  }

  hoveredTile = screenToTile(
    sx,
    sy,
    camera,
    metrics.width,
    metrics.height,
    session.combat.grid.width,
    session.combat.grid.height
  );
});

canvas.addEventListener("pointerleave", () => {
  hoveredTile = null;
  if (!dragState.active) {
    updateTacticalPill(hudRoots, null);
  }
});

canvas.addEventListener("pointerup", endPointerDrag);
canvas.addEventListener("pointercancel", (event) => {
  endPointerDrag(event);
  clearInteractionInputs();
});

window.addEventListener("pointerup", endPointerDrag);
window.addEventListener("pointercancel", () => {
  clearInteractionInputs();
});
window.addEventListener("blur", clearInteractionInputs);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    clearInteractionInputs();
  }
});

let wheelZoomAccum = 0;
let lastWheelZoomMs = 0;

canvas.addEventListener(
  "wheel",
  (event) => {
    if (appScreen !== "playing") return;
    if (modalIsOpen()) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
      }
      return;
    }
    event.preventDefault();
    const metrics = getCanvasViewportMetrics();
    const sx = event.clientX - metrics.left;
    const sy = event.clientY - metrics.top;
    const deltaPx = normalizeWheelDelta(
      event.deltaY,
      event.deltaMode,
      metrics.height
    );
    if (deltaPx === 0) return;

    const now = performance.now();
    if (
      now - lastWheelZoomMs > 240 ||
      (wheelZoomAccum !== 0 && Math.sign(wheelZoomAccum) !== Math.sign(deltaPx))
    ) {
      wheelZoomAccum = 0;
    }
    lastWheelZoomMs = now;
    wheelZoomAccum += deltaPx;
    if (Math.abs(wheelZoomAccum) < 40) return;

    const direction: 1 | -1 = wheelZoomAccum < 0 ? 1 : -1;
    wheelZoomAccum = 0;

    camera = stepCameraZoomPreset(
      camera,
      direction,
      metrics.width,
      metrics.height,
      getActiveZoneBounds(),
      sx,
      sy
    );
    hoveredTile = screenToTile(
      sx,
      sy,
      camera,
      metrics.width,
      metrics.height,
      session.combat.grid.width,
      session.combat.grid.height
    );
    syncZoomUi();
  },
  { passive: false }
);

canvas.addEventListener("contextmenu", (event) => {
  if (suppressNextContextMenu) {
    suppressNextContextMenu = false;
    event.preventDefault();
    return;
  }
  if (pendingSummonTemplateId !== null) {
    event.preventDefault();
    pendingSummonTemplateId = null;
    soundEngine.play("ui_click");
    syncHud();
    return;
  }
  if (armedBombId !== null) {
    event.preventDefault();
    armedBombId = null;
    soundEngine.play("ui_click");
    syncHud();
    return;
  }
  if (armedSkillId !== null) {
    event.preventDefault();
    armedSkillId = null;
    syncHud();
  }
});

canvas.addEventListener("click", (event) => {
  if (suppressNextCanvasClick) {
    suppressNextCanvasClick = false;
    return;
  }
  if (event.button !== 0 || modalIsOpen() || combatAnim.inputLocked) return;
  shapeMenuOpen = false;

  const metrics = getCanvasViewportMetrics();
  const tile = screenToTile(
    event.clientX - metrics.left,
    event.clientY - metrics.top,
    camera,
    metrics.width,
    metrics.height,
    session.combat.grid.width,
    session.combat.grid.height
  );
  if (!tile) return;

  // Clicking unexplored black fog cancels placement mode cleanly or does nothing
  if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) {
    if (pendingSummonTemplateId !== null) {
      pendingSummonTemplateId = null;
      soundEngine.play("ui_click");
      showToast("Summon placement cancelled.");
      syncHud();
    }
    return;
  }

  // -1. If Summon Placement Mode is active, place at valid clicked tile or cancel cleanly
  if (pendingSummonTemplateId !== null) {
    const validTiles = getValidSummonTiles(session);
    const isValid = validTiles.some((t) => positionsEqual(t, tile));
    if (!isValid) {
      pendingSummonTemplateId = null;
      soundEngine.play("ui_click");
      showToast("Summon placement cancelled.");
      syncHud();
      return;
    }

    const templateId = pendingSummonTemplateId;
    const prev = session;
    const res = shapeConstructInSession(
      session,
      constructCatalog,
      templateId,
      questCatalog,
      itemCatalog,
      tile,
      factionCatalog
    );
    pendingSummonTemplateId = null;
    if (!res.ok) {
      showToast(res.error.message);
      syncHud();
      return;
    }
    clearEndTurnConfirm(false);
    session = res.session;
    armedSkillId = null;
    walkPath = [];
    pendingInteraction = null;
    const shaped = session.combat.units.find((u) => u.id === res.unitId);
    if (shaped) {
      unitRenderPos.set(shaped.id, { ...shaped.position });
      enqueueCombatEvent(combatAnim, res.combatEvent, {
        nowMs: animClockMs,
        playerClassId: session.playerClassId,
        facingByUnitId: session.facingByUnitId,
        lockInput: false,
      });
      emitProgressFeedback(prev, session, shaped.position);
    }
    syncHud();
    return;
  }

  const clickedUnit = session.combat.units.find(
    (u) => u.hp > 0 && positionsEqual(u.position, tile)
  );

  // -0.5. If a tactical bomb is armed, throw it at the clicked hostile enemy
  if (armedBombId !== null) {
    if (!clickedUnit || clickedUnit.faction !== "enemy") {
      showToast("Click a hostile unit in range to throw (Esc/Right-click to cancel).");
      return;
    }
    const bombId = armedBombId;
    const prev = session;
    const res = useTacticalItem(
      session,
      bombId,
      clickedUnit.id,
      itemCatalog,
      questCatalog
    );
    if (!res.ok) {
      showToast(res.error.message);
      return;
    }
    session = res.session;
    armedBombId = null;
    clearEndTurnConfirm(false);
    walkPath = [];
    pendingInteraction = null;
    enqueueCombatEvent(combatAnim, res.combatEvent, {
      nowMs: animClockMs,
      playerClassId: session.playerClassId,
      facingByUnitId: session.facingByUnitId,
      lockInput: true,
    });
    playStatusAudioForEvents([res.combatEvent]);
    emitProgressFeedback(prev, session, clickedUnit.position);
    syncHud();
    return;
  }

  // 0. If a skill is currently armed, resolve skill targeting first
  const armedSkill = getActiveArmedSkill();
  if (armedSkill && session.selectedUnitId) {
    if (armedSkill.targetType === "tile_aoe") {
      const prev = session;
      const res = useSkill(
        session,
        session.selectedUnitId,
        armedSkill.id,
        { position: tile },
        skillCatalog,
        itemCatalog,
        questCatalog
      );
      if (!res.ok) {
        showToast(res.error.message);
        return;
      }
      session = res.session;
      clearEndTurnConfirm(false);
      armedSkillId = null;
      walkPath = [];
      pendingInteraction = null;
      emitSkillEffectFeedback(res.effect, res.skill, prev, res.combatEvent);
      syncHud();
      return;
    }

    if (armedSkill.targetType === "ally") {
      if (!clickedUnit || clickedUnit.faction !== "player") {
        showToast("Click yourself or an allied construct (Esc/Right-click to cancel).");
        return;
      }
      const prev = session;
      const res = useSkill(
        session,
        session.selectedUnitId,
        armedSkill.id,
        { unitId: clickedUnit.id },
        skillCatalog,
        itemCatalog,
        questCatalog
      );
      if (!res.ok) {
        showToast(res.error.message);
        return;
      }
      session = res.session;
      clearEndTurnConfirm(false);
      armedSkillId = null;
      walkPath = [];
      pendingInteraction = null;
      emitSkillEffectFeedback(res.effect, res.skill, prev, res.combatEvent);
      syncHud();
      return;
    }

    // enemy-targeted skill
    if (clickedUnit && clickedUnit.faction === "player") {
      const res = selectUnitInSession(session, clickedUnit.id);
      if (res.ok) {
        clearEndTurnConfirm(false);
        session = res.session;
        armedSkillId = null;
        cameraFollow = true;
        cameraFocusUnitId = clickedUnit.isPlayer ? null : clickedUnit.id;
        syncHud();
      }
      return;
    }
    if (!clickedUnit || clickedUnit.faction !== "enemy") {
      showToast("Click a hostile unit in range (Esc/Right-click to cancel).");
      return;
    }
    const prev = session;
    const res = useSkill(
      session,
      session.selectedUnitId,
      armedSkill.id,
      { unitId: clickedUnit.id },
      skillCatalog,
      itemCatalog,
      questCatalog
    );
    if (!res.ok) {
      showToast(res.error.message);
      return;
    }
    session = res.session;
    clearEndTurnConfirm(false);
    armedSkillId = null;
    walkPath = [];
    pendingInteraction = null;
    emitSkillEffectFeedback(res.effect, res.skill, prev, res.combatEvent);
    syncHud();
    return;
  }

  // 1. NPC click → talk (or auto-walk into range in Peace Mode)
  const npc = session.npcs.find((item) => positionsEqual(item.position, tile));
  if (npc) {
    walkPlayerToAdjacent(npc.position, { type: "npc", id: npc.id });
    return;
  }

  // 2. Forbidden Vial pedestal click → open choice modal (or auto-walk)
  const pedestal = session.props.find(
    (p) => p.type === "vial_pedestal" && positionsEqual(p.position, tile)
  );
  if (pedestal) {
    walkPlayerToAdjacent(pedestal.position, {
      type: "pedestal",
      id: pedestal.id,
    });
    return;
  }

  // 2.25. Unstable Ash Relic click → open Ash Relic choice modal (or auto-walk)
  const clickedRelic = getRelicAt(relicCatalog, session.zoneId, tile);
  if (clickedRelic) {
    const status = getRelicResolution(session, clickedRelic.id);
    if (status === "absorbed") {
      showToast(`${clickedRelic.name} has already been drained.`);
      return;
    }
    if (status === "sealed") {
      showToast(`${clickedRelic.name} rests quietly beneath your ward.`);
      return;
    }
    walkPlayerToAdjacent(clickedRelic.position, {
      type: "relic",
      id: clickedRelic.id,
    });
    return;
  }

  // 2.5. Loot chest click → open chest (or auto-walk)
  const chest = session.props.find(
    (p) => p.type === "chest" && positionsEqual(p.position, tile)
  );
  if (chest) {
    walkPlayerToAdjacent(chest.position, {
      type: "chest",
      id: chest.id,
    });
    return;
  }

  // 2.6. Closed door click → open/unlock (or auto-walk adjacent)
  const door = getDoorAt(session, tile);
  if (door && !door.isOpen) {
    walkPlayerToAdjacent({ x: door.x, y: door.y }, {
      type: "door",
      id: door.id,
    });
    return;
  }

  // 2.7. Lever click → pull/reset (or auto-walk adjacent)
  const lever = getLeverAt(session, tile);
  if (lever) {
    walkPlayerToAdjacent({ x: lever.x, y: lever.y }, {
      type: "lever",
      id: lever.id,
    });
    return;
  }

  // 2.8. Detected armed trap click → disarm (or auto-walk adjacent)
  const detectedTrap = getDetectedTrapAt(session, tile);
  if (detectedTrap && detectedTrap.armed) {
    walkPlayerToAdjacent({ x: detectedTrap.x, y: detectedTrap.y }, {
      type: "trap",
      id: detectedTrap.id,
    });
    return;
  }

  // 2.9. Forge click → walk adjacent and open Forge Crafting modal
  const forge = getForgeAt(session, tile);
  if (forge) {
    walkPlayerToAdjacent({ x: forge.x, y: forge.y }, {
      type: "forge",
      id: forge.id,
    });
    return;
  }

  // 2.95. Exit Gate click → walk directly onto exit (or trigger immediately if already standing on it)
  const clickedNamedExit = getExitAt(session, tile);
  const clickedLegacyExit =
    !clickedNamedExit &&
    !session.isTown &&
    positionsEqual(session.exitTile, tile);
  if (clickedNamedExit || clickedLegacyExit) {
    const player = session.combat.units.find(
      (u) => u.isPlayer === true && u.hp > 0
    );
    if (session.mode === "exploration" && player) {
      if (positionsEqual(player.position, tile)) {
        walkPath = [];
        pendingInteraction = null;
        keysHeld.clear();
        if (clickedNamedExit) {
          handleTravelViaExit(clickedNamedExit.id);
        } else {
          worldMapSelectedZoneId = session.zoneId;
          worldMapOpen = true;
          syncHud();
          syncWorldMapOverlay();
        }
        return;
      }
      clearEndTurnConfirm(false);
      pendingInteraction = null;
      const path = findExplorationPath(session, "player", tile);
      if (path && path.length > 0) {
        walkPath = [...path];
        stepAccumMs = EXPLORATION_STEP_MS;
        cameraFollow = true;
        cameraFocusUnitId = null;
        return;
      }
      showToast("Cannot reach the Exit Gate from here.");
      return;
    }
  }

  // 3. Clicking a living player unit selects it
  if (clickedUnit && clickedUnit.faction === "player") {
    const res = selectUnitInSession(session, clickedUnit.id);
    if (res.ok) {
      clearEndTurnConfirm(false);
      session = res.session;
      armedSkillId = null;
      cameraFollow = true;
      cameraFocusUnitId = clickedUnit.isPlayer ? null : clickedUnit.id;
      syncHud();
    }
    return;
  }

  // 4. Clicking a visible enemy with no skill armed defaults to Slot 1 skill
  if (clickedUnit && clickedUnit.faction === "enemy") {
    const attackerId = session.selectedUnitId ?? "player";
    const primarySkill = getUnitSkills(session, attackerId, skillCatalog)[0];
    if (!primarySkill) {
      showToast("No primary attack available.");
      return;
    }
    const prev = session;
    const res = useSkill(
      session,
      attackerId,
      primarySkill.id,
      { unitId: clickedUnit.id },
      skillCatalog,
      itemCatalog,
      questCatalog
    );
    if (!res.ok) {
      showToast(res.error.message);
      return;
    }
    clearEndTurnConfirm(false);
    session = res.session;
    walkPath = [];
    pendingInteraction = null;
    emitSkillEffectFeedback(res.effect, res.skill, prev, res.combatEvent);
    syncHud();
    return;
  }

  // 5. Exploration real-time walking vs Combat AP move
  if (session.mode === "exploration") {
    clearEndTurnConfirm(false);
    pendingInteraction = null;
    const path = findExplorationPath(session, "player", tile);
    if (!path) {
      showToast("Cannot walk there.");
      return;
    }
    walkPath = [...path];
    stepAccumMs = EXPLORATION_STEP_MS;
    cameraFollow = true;
    cameraFocusUnitId = null;
    return;
  }

  const unitId = session.selectedUnitId;
  if (!unitId) return;
  const res = moveUnitInSession(session, unitId, tile);
  if (!res.ok) {
    showToast(res.error.message);
    return;
  }
  clearEndTurnConfirm(false);
  session = res.session;
  handleMoveTrapFeedback(res);
  syncHud();
});

// --- Mini-map click & drag pan ---
function panCameraToMinimapPointer(clientX: number, clientY: number): void {
  const pos = minimapPointerToGrid(
    hudRoots.minimapCanvas,
    clientX,
    clientY,
    session.combat.grid.width,
    session.combat.grid.height
  );
  if (!pos) return;
  const world = gridToWorld(pos.gx, pos.gy);
  cameraFollow = false;
  camera = centerCameraOnWorldPoint(camera, world.wx, world.wy, {
    bounds: getActiveZoneBounds(),
  });
}

hudRoots.minimapCanvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  minimapDragging = true;
  panCameraToMinimapPointer(event.clientX, event.clientY);
});

window.addEventListener("pointermove", (event) => {
  if (!minimapDragging) return;
  panCameraToMinimapPointer(event.clientX, event.clientY);
});

// --- Keyboard controls (Space end turn, F toggle mode, Q/E & Tab cycle party, 1-4 skills, Esc cancel, WASD/Arrows pan, C re-center) ---
window.addEventListener("keydown", (event) => {
  soundEngine.unlock();
  const key = event.key.toLowerCase();
  const activeEl = document.activeElement as HTMLElement | null;
  const activeTag = (activeEl?.tagName ?? "").toLowerCase();
  const typingInInput =
    activeTag === "input" ||
    activeTag === "textarea" ||
    activeTag === "select" ||
    Boolean(activeEl?.isContentEditable);

  if (appScreen !== "playing") {
    if (typingInInput) {
      return;
    }
    if (appScreen === "intro") {
      if (key === "escape") {
        event.preventDefault();
        finishPrologue();
      } else if (key === "enter" || key === " " || key === "arrowright") {
        event.preventDefault();
        const slides = getPrologueSlides(storyCatalog, session.playerClassId);
        if (prologueSlideIndex + 1 < slides.length) {
          prologueSlideIndex += 1;
          syncFlow();
        } else {
          finishPrologue();
        }
      } else if (key === "arrowleft" && prologueSlideIndex > 0) {
        event.preventDefault();
        prologueSlideIndex -= 1;
        syncFlow();
      }
    } else if (appScreen === "create" && key === "escape") {
      event.preventDefault();
      appScreen = "title";
      syncFlow();
    }
    return;
  }
  if (typingInInput) {
    keysHeld.clear();
    return;
  }

  if (activeTransition) {
    if (key === "enter" || key === " " || key === "escape") {
      event.preventDefault();
      dismissZoneTransition();
    }
    return;
  }

  if (key === "escape") {
    clearEndTurnConfirm(false);
    if (worldMapOpen) {
      worldMapOpen = false;
      syncWorldMapOverlay();
      return;
    }
    if (chapterVictoryOpen) {
      chapterVictoryOpen = false;
      syncWorldMapOverlay();
      return;
    }
    if (campaignVictoryOpen) {
      session = continueExploringAfterEnding(session);
      campaignVictoryOpen = false;
      epilogueSlideIndex = 0;
      syncHud();
      return;
    }
    if (modalIsOpen()) {
      shapeMenuOpen = false;
      journalOpen = false;
      inventoryOpen = false;
      shopOpen = false;
      activeForge = null;
      activeTrainer = null;
      if (session.activeDialogue) session = closeDialogueInSession(session);
      if (session.activePedestal) session = closePedestalInSession(session);
      if (session.activeRelicId) session = closeAshRelicInSession(session);
      syncHud();
      return;
    }
    if (
      armedSkillId !== null ||
      armedBombId !== null ||
      shapeMenuOpen ||
      systemMenuOpen ||
      pendingSummonTemplateId !== null
    ) {
      armedSkillId = null;
      armedBombId = null;
      shapeMenuOpen = false;
      systemMenuOpen = false;
      pendingSummonTemplateId = null;
    }
    syncHud();
    return;
  }

  if (key === "i") {
    if (inventoryOpen) {
      event.preventDefault();
      inventoryOpen = false;
      soundEngine.play("ui_click");
      syncHud();
      return;
    }
    if (modalIsOpen()) return;
    event.preventDefault();
    shapeMenuOpen = false;
    journalOpen = false;
    shopOpen = false;
    inventoryOpen = true;
    soundEngine.play("ui_click");
    syncHud();
    return;
  }

  if (key === "j") {
    if (journalOpen) {
      event.preventDefault();
      journalOpen = false;
      soundEngine.play("ui_click");
      syncHud();
      return;
    }
    if (modalIsOpen()) return;
    event.preventDefault();
    shapeMenuOpen = false;
    inventoryOpen = false;
    shopOpen = false;
    journalOpen = true;
    soundEngine.play("ui_click");
    syncHud();
    return;
  }

  if (key === "m") {
    if (worldMapOpen) {
      event.preventDefault();
      worldMapOpen = false;
      syncWorldMapOverlay();
      return;
    }
    if (modalIsOpen()) return;
    event.preventDefault();
    handleToggleWorldMap();
    return;
  }

  if (campaignVictoryOpen) {
    if (key === "arrowleft" && epilogueSlideIndex > 0) {
      event.preventDefault();
      epilogueSlideIndex -= 1;
      syncHud();
    } else if (key === "arrowright") {
      event.preventDefault();
      const total = assembleModularEpilogue(session, epilogueCatalog).slides.length;
      if (epilogueSlideIndex + 1 < total) {
        epilogueSlideIndex += 1;
        syncHud();
      }
    }
    return;
  }

  if (modalIsOpen()) return;

  if (key === " ") {
    event.preventDefault();
    if (
      session.mode === "combat" &&
      session.combat.activeSide === "player" &&
      getCombatOutcome(session.combat) === "ongoing"
    ) {
      handleEndTurn();
    }
    return;
  }

  if (key === "f") {
    event.preventDefault();
    handleToggleMode();
    return;
  }

  if (key === "q") {
    event.preventDefault();
    handleCycleUnit(true);
    return;
  }

  if (key === "e") {
    event.preventDefault();
    handleCycleUnit(false);
    return;
  }

  if (key === "tab") {
    event.preventDefault();
    handleCycleUnit(event.shiftKey);
    return;
  }

  if (key === "1" || key === "2" || key === "3" || key === "4") {
    const slot = Number(key);
    if (!session.selectedUnitId) return;
    const skill = getUnitSkills(
      session,
      session.selectedUnitId,
      skillCatalog
    ).find((s) => s.slot === slot);
    if (!skill) {
      showToast(`No skill in slot ${slot}.`);
      return;
    }
    handleSelectSkill(skill.id);
    return;
  }

  if (key === "c") {
    recenterCamera(true);
    return;
  }

  if (
    ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(
      key
    )
  ) {
    keysHeld.add(key);
  }
});

window.addEventListener("keyup", (event) => {
  keysHeld.delete(event.key.toLowerCase());
});

// --- Main animation loop ---
let lastFrameMs = performance.now();

function frame(nowMs: number): void {
  const rawDeltaMs = Math.max(0, nowMs - lastFrameMs);
  const dtSec = clampDeltaSeconds(rawDeltaMs);
  lastFrameMs = nowMs;
  animClockMs += dtSec * 1000;

  const isModalActive = modalIsOpen();
  const activeEl = document.activeElement as HTMLElement | null;
  const activeTag = (activeEl?.tagName ?? "").toLowerCase();
  const typingInInput =
    activeTag === "input" ||
    activeTag === "textarea" ||
    activeTag === "select" ||
    Boolean(activeEl?.isContentEditable);

  // Manual 360° keyboard camera pan (suppressed in modals/inputs; edge panning OFF)
  if (isModalActive || typingInInput) {
    keysHeld.clear();
  } else {
    let panX = 0;
    let panY = 0;
    if (keysHeld.has("w") || keysHeld.has("arrowup")) panY -= 1;
    if (keysHeld.has("s") || keysHeld.has("arrowdown")) panY += 1;
    if (keysHeld.has("a") || keysHeld.has("arrowleft")) panX -= 1;
    if (keysHeld.has("d") || keysHeld.has("arrowright")) panX += 1;
    if (panX !== 0 || panY !== 0) {
      cameraFollow = false;
      camera = panCameraByDirection(
        camera,
        panX,
        panY,
        PAN_SPEED_PX_PER_SEC,
        dtSec,
        getActiveZoneBounds()
      );
    }
  }

  // Real-time exploration path stepping
  if (session.mode === "exploration" && walkPath.length > 0 && !modalIsOpen()) {
    stepAccumMs += dtSec * 1000;
    townWalkAccumMs += dtSec * 1000;
    if (stepAccumMs >= EXPLORATION_STEP_MS) {
      stepAccumMs -= EXPLORATION_STEP_MS;
      const nextStep = walkPath.shift()!;
      const prevSession = session;
      const prevMode = session.mode;
      const prevPlayer = session.combat.units.find((u) => u.isPlayer === true);
      const wasOnExit = Boolean(
        prevPlayer && positionsEqual(prevPlayer.position, session.exitTile)
      );
      const shouldAdvanceTown = townWalkAccumMs >= TOWN_WALK_TICK_MS;
      if (shouldAdvanceTown) {
        townWalkAccumMs -= TOWN_WALK_TICK_MS;
      }
      const res = stepUnitInExploration(session, "player", nextStep, {
        advanceTown: shouldAdvanceTown,
      });
      if (!res.ok) {
        walkPath = [];
        pendingInteraction = null;
      } else {
        session = res.session;
        handleMoveTrapFeedback(res);
        pushNpcBarks(res.npcBarks);
        townIdleAccumMs = 0;
        const player = session.combat.units.find((u) => u.isPlayer === true);
        const steppedExit =
          player && session.exits.length > 0
            ? getExitAt(session, player.position)
            : undefined;
        const exitTileHasNamed = session.exits.some(
          (ex) => ex.x === session.exitTile.x && ex.y === session.exitTile.y
        );
        const nowOnExit = Boolean(
          player &&
            !steppedExit &&
            !session.isTown &&
            !exitTileHasNamed &&
            positionsEqual(player.position, session.exitTile)
        );
        if (prevMode === "exploration" && session.mode === "combat") {
          walkPath = [];
          pendingInteraction = null;
          soundEngine.play("enemy_alert");
          if (res.alertedEnemyIds.length > 0) {
            for (const eid of res.alertedEnemyIds) {
              const spotter = session.combat.units.find((u) => u.id === eid);
              if (spotter) {
                pushFloatingText(
                  "! SPOTTED",
                  spotter.position,
                  "#ff7878",
                  1400
                );
              }
            }
          } else if (player) {
            pushFloatingText("HOSTILE!", player.position, "#ff7878", 1300);
          }
          showToast(
            session.log[session.log.length - 1] ??
              "Hostile spotted — Combat Mode engaged!"
          );
          syncHud();
        } else if (steppedExit && session.mode === "exploration") {
          walkPath = [];
          pendingInteraction = null;
          keysHeld.clear();
          handleTravelViaExit(steppedExit.id);
        } else if (
          !wasOnExit &&
          nowOnExit &&
          session.mode === "exploration"
        ) {
          walkPath = [];
          pendingInteraction = null;
          keysHeld.clear();
          const currentNode = worldMapCatalog.nodesById[session.zoneId];
          const malakorAlive = session.combat.units.some(
            (u) => u.id === "arch_warden_malakor" && u.hp > 0
          );
          if (currentNode?.isVictoryZone && malakorAlive) {
            showToast("Arch-Warden Malakor still holds The Crucible Sanctum!");
          } else if (currentNode?.isVictoryZone && !malakorAlive) {
            showToast("Ashfall Outpost & the Daylight Outlands await on the World Map!");
          }
          worldMapSelectedZoneId = session.zoneId;
          worldMapOpen = true;
          syncHud();
          syncWorldMapOverlay();
        } else if (walkPath.length === 0) {
          if (
            !tryOpenPendingInteraction() &&
            didExplorationStepChangeHud(prevSession, session)
          ) {
            syncHud();
          }
        } else if (didExplorationStepChangeHud(prevSession, session)) {
          syncHud();
        }
      }
    }
  }

  // Gentle ambient town life tick while idling in a friendly town (paused in modals/combat)
  if (
    appScreen === "playing" &&
    session.mode === "exploration" &&
    walkPath.length === 0 &&
    !isModalActive &&
    isCurrentTownFriendly(session) &&
    session.npcs.length > 0
  ) {
    townIdleAccumMs += dtSec * 1000;
    if (townIdleAccumMs >= TOWN_IDLE_TICK_MS) {
      townIdleAccumMs -= TOWN_IDLE_TICK_MS;
      const townStep = advanceTownNpcs(session);
      session = townStep.session;
      pushNpcBarks(townStep.barks);
    }
  } else {
    townIdleAccumMs = 0;
  }

  // Smooth tile-to-tile path-walk interpolation driven strictly by clamped deltaMS / 1000
  const walkUpdate = walkMotion.update({
    deltaMS: rawDeltaMs,
    units: session.combat.units,
    npcs: session.npcs,
    facingByUnitId: session.facingByUnitId,
    unitRenderPos,
    npcRenderPos,
    effectsReduced: effectsQuality === "reduced",
    frozen: isHitStopActive(combatAnim),
  });
  if (walkUpdate.footstepTriggered) {
    soundEngine.play("footstep");
  }

  // Smooth camera follow on active party focus unit (defaults to player)
  if (cameraFollow) {
    let focusUnit = undefined;
    if (cameraFocusUnitId) {
      for (let i = 0; i < session.combat.units.length; i++) {
        const u = session.combat.units[i];
        if (u.id === cameraFocusUnitId && u.faction === "player" && u.hp > 0) {
          focusUnit = u;
          break;
        }
      }
    }
    if (!focusUnit) {
      for (let i = 0; i < session.combat.units.length; i++) {
        const u = session.combat.units[i];
        if (u.isPlayer === true) {
          focusUnit = u;
          break;
        }
      }
    }
    if (focusUnit) {
      const visual = unitRenderPos.get(focusUnit.id) ?? focusUnit.position;
      const target = gridToWorld(visual.x, visual.y);
      const dx = target.wx - camera.x;
      const dy = target.wy - camera.y;
      if (Math.abs(dx) >= 0.05 || Math.abs(dy) >= 0.05) {
        const camAlpha = 1 - Math.exp(-6.5 * dtSec);
        camera = clampCameraToBounds(
          {
            x: camera.x + dx * camAlpha,
            y: camera.y + dy * camAlpha,
            zoom: camera.zoom,
          },
          getActiveZoneBounds()
        );
      }
    }
  }

  // Advance combat animation timeline, triggers, particles, popups & micro-shake
  // strictly via clamped deltaMS / 1000 so tab-switch spikes never skip choreography
  const audioCues = advanceCombatAnimations(combatAnim, animClockMs, dtSec * 1000);
  if (audioCues.length > 0) {
    playCombatAudioCues(audioCues);
  }

  // Drop expired legacy floating texts, NPC barks, spell VFX & action poses in place
  pruneExpiredInPlace(floatingTexts, nowMs);
  pruneExpiredInPlace(npcBarks, nowMs);
  pruneExpiredInPlace(spellVfx, nowMs);
  if (actionAnimByUnitId.size > 0) {
    for (const [uid, anim] of actionAnimByUnitId) {
      if (nowMs - anim.startedAt > anim.durationMs) {
        actionAnimByUnitId.delete(uid);
      }
    }
  }

  // Recompute targeting/movement overlays only when session, armed skill, or hovered skill changes
  if (isModalActive && hoveredSkillId !== null) {
    hoveredSkillId = null;
  }

  if (
    lastOverlaySession !== session ||
    lastOverlayArmedSkillId !== armedSkillId ||
    lastOverlayHoveredSkillId !== hoveredSkillId ||
    lastOverlayPendingSummonId !== pendingSummonTemplateId
  ) {
    const selectedId = session.selectedUnitId;
    cachedActiveArmedSkill = getActiveArmedSkill();
    if (armedSkillId !== null && cachedActiveArmedSkill === null) {
      armedSkillId = null;
    }

    cachedSummonValidTileKeys.clear();
    if (!isModalActive && pendingSummonTemplateId) {
      const pendingTemplate = constructCatalog[pendingSummonTemplateId];
      if (!pendingTemplate) {
        pendingSummonTemplateId = null;
        cachedSummonValidTiles = [];
        cachedSummonPreviewKind = null;
      } else {
        cachedSummonValidTiles = getValidSummonTiles(session);
        for (let i = 0; i < cachedSummonValidTiles.length; i++) {
          const t = cachedSummonValidTiles[i];
          cachedSummonValidTileKeys.add(`${t.x},${t.y}`);
        }
        cachedSummonPreviewKind = inferFigureKind(pendingTemplate.name);
      }
    } else {
      cachedSummonValidTiles = [];
      cachedSummonPreviewKind = null;
    }

    cachedPreviewSkill = null;
    if (!isModalActive && selectedId && hoveredSkillId) {
      cachedPreviewSkill =
        getUnitSkills(session, selectedId, skillCatalog).find(
          (s) => s.id === hoveredSkillId
        ) ?? null;
    }

    cachedSkillTargetTileKeys.clear();
    cachedSkillTargetUnitIds.clear();
    cachedPreviewSkillUnitIds.clear();

    const displayRangeSkill = cachedPreviewSkill ?? cachedActiveArmedSkill;
    if (selectedId && displayRangeSkill) {
      cachedSkillRangeTiles = getSkillRangeTiles(
        session,
        selectedId,
        displayRangeSkill.id,
        skillCatalog
      );
    } else {
      cachedSkillRangeTiles = [];
    }

    if (selectedId && cachedPreviewSkill) {
      const validKeys = new Set<string>();
      for (let i = 0; i < cachedSkillRangeTiles.length; i++) {
        const t = cachedSkillRangeTiles[i];
        if (t.hasLineOfSight && t.isValidTarget) {
          validKeys.add(`${t.x},${t.y}`);
        }
      }
      const isSupportPreview = cachedPreviewSkill.targetType === "ally";
      const casterUnit = session.combat.units.find((u) => u.id === selectedId);
      if (casterUnit) {
        for (let i = 0; i < session.combat.units.length; i++) {
          const u = session.combat.units[i];
          if (u.hp <= 0) continue;
          const matchesFaction = isSupportPreview
            ? u.faction === casterUnit.faction
            : u.faction !== casterUnit.faction;
          if (
            matchesFaction &&
            validKeys.has(`${u.position.x},${u.position.y}`)
          ) {
            cachedPreviewSkillUnitIds.add(u.id);
          }
        }
      }
    }

    if (pendingSummonTemplateId !== null && cachedSummonValidTiles.length > 0) {
      cachedSkillTargetTiles = [];
      cachedReachableTiles = [];
      cachedAttackableIds = [];
      cachedAttackableSet.clear();
    } else if (selectedId && cachedActiveArmedSkill) {
      const validTargets = getValidSkillTargets(
        session,
        selectedId,
        cachedActiveArmedSkill.id,
        skillCatalog
      );
      cachedSkillTargetTiles = validTargets.tiles;
      for (let i = 0; i < validTargets.tiles.length; i++) {
        const t = validTargets.tiles[i];
        cachedSkillTargetTileKeys.add(`${t.x},${t.y}`);
      }
      for (let i = 0; i < validTargets.unitIds.length; i++) {
        cachedSkillTargetUnitIds.add(validTargets.unitIds[i]);
      }
      cachedReachableTiles = [];
      cachedAttackableIds = [];
      cachedAttackableSet.clear();
    } else {
      cachedSkillTargetTiles = [];
      cachedReachableTiles =
        selectedId && session.mode === "combat"
          ? getReachableTiles(session, selectedId)
          : [];
      cachedAttackableIds =
        selectedId && session.mode === "combat"
          ? getAttackableTargets(session, selectedId)
          : [];
      cachedAttackableSet.clear();
      for (let i = 0; i < cachedAttackableIds.length; i++) {
        cachedAttackableSet.add(cachedAttackableIds[i]);
      }
    }

    lastOverlaySession = session;
    lastOverlayArmedSkillId = armedSkillId;
    lastOverlayHoveredSkillId = hoveredSkillId;
    lastOverlayPendingSummonId = pendingSummonTemplateId;
  }

  // Update floating plain-English preview / enemy inspect pill (O(1), no full HUD re-render)
  if (
    isModalActive ||
    pendingSummonTemplateId !== null ||
    !hoveredTile ||
    (session.fog[hoveredTile.y]?.[hoveredTile.x] ?? 0) === 0
  ) {
    updateTacticalPill(hudRoots, null);
  } else if (cachedActiveArmedSkill && session.selectedUnitId && !cachedPreviewSkill) {
    const caster = session.combat.units.find(
      (u) => u.id === session.selectedUnitId
    );
    const hoveredVis = session.fog[hoveredTile.y]?.[hoveredTile.x] ?? 0;
    const hoveredUnit = session.combat.units.find(
      (u) => u.hp > 0 && positionsEqual(u.position, hoveredTile!)
    );
    let showPreview = false;
    if (caster) {
      if (cachedActiveArmedSkill.targetType === "tile_aoe") {
        showPreview = cachedSkillTargetTileKeys.has(
          `${hoveredTile.x},${hoveredTile.y}`
        );
      } else if (hoveredUnit && cachedSkillTargetUnitIds.has(hoveredUnit.id)) {
        showPreview =
          cachedActiveArmedSkill.targetType === "ally" || hoveredVis === 2;
      }
    }
    if (showPreview && caster) {
      updateTacticalPill(hudRoots, {
        text: formatSkillPreviewPill(cachedActiveArmedSkill, caster),
        tone:
          cachedActiveArmedSkill.targetType === "ally"
            ? "support"
            : "offensive",
        clientX: lastMouseClientX,
        clientY: lastMouseClientY,
        viewportWidth: viewportW,
        viewportHeight: viewportH,
      });
    } else {
      updateTacticalPill(hudRoots, null);
    }
  } else if (!cachedActiveArmedSkill && !cachedPreviewSkill) {
    const hoveredVis = session.fog[hoveredTile.y]?.[hoveredTile.x] ?? 0;
    const hoveredEnemy =
      session.mode === "combat" && hoveredVis === 2
        ? session.combat.units.find(
            (u) =>
              u.hp > 0 &&
              u.faction === "enemy" &&
              positionsEqual(u.position, hoveredTile!)
          )
        : undefined;
    if (hoveredEnemy) {
      updateTacticalPill(hudRoots, {
        text: formatEnemyInspectPill(
          hoveredEnemy,
          session.debuffsByUnitId[hoveredEnemy.id]
        ),
        tone: "inspect",
        clientX: lastMouseClientX,
        clientY: lastMouseClientY,
        viewportWidth: viewportW,
        viewportHeight: viewportH,
      });
    } else {
      const hoveredDoor = getDoorAt(session, hoveredTile);
      const hoveredLever = getLeverAt(session, hoveredTile);
      const hoveredTrap = getDetectedTrapAt(session, hoveredTile);
      const hoveredForge = getForgeAt(session, hoveredTile);
      const hoveredExit = getExitAt(session, hoveredTile);
      const hoveredChest = session.props.find(
        (p) =>
          p.type === "chest" &&
          positionsEqual(p.position, hoveredTile!) &&
          session.factions.flags[getChestFlagId(p)] !== true
      );
      const hoveredTrainer = session.npcs.find(
        (n) => Boolean(n.trainer) && positionsEqual(n.position, hoveredTile!)
      );
      const hoveredRelic = getRelicAt(relicCatalog, session.zoneId, hoveredTile);
      const mechanics = getPlayerMechanics(session);

      if (hoveredTrainer) {
        updateTacticalPill(hudRoots, {
          text: describeTrainerTooltip(hoveredTrainer),
          tone: "support",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else if (hoveredRelic) {
        const relicStatus = getRelicResolution(session, hoveredRelic.id);
        updateTacticalPill(hudRoots, {
          text: describeRelicTooltip(hoveredRelic, relicStatus),
          tone: relicStatus === "unclaimed" ? "offensive" : "inspect",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else if (hoveredChest) {
        updateTacticalPill(hudRoots, {
          text: describeOwnedChestTooltip(hoveredChest),
          tone: hoveredChest.isOwned ? "offensive" : "support",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else if (hoveredExit) {
        updateTacticalPill(hudRoots, {
          text: describeExitTooltip(
            hoveredExit,
            zoneCatalog[hoveredExit.targetZoneId]?.name
          ),
          tone: "support",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else if (
        !session.isTown &&
        positionsEqual(session.exitTile, hoveredTile)
      ) {
        updateTacticalPill(hudRoots, {
          text: "Exit Gate → Overworld Map",
          tone: "support",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else if (hoveredForge) {
        updateTacticalPill(hudRoots, {
          text: describeForgeTooltip(hoveredForge),
          tone: "support",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else if (hoveredDoor) {
        const hasKey =
          Boolean(hoveredDoor.keyItemId) &&
          getItemQuantity(session.inventory, hoveredDoor.keyItemId!) > 0;
        const keyName =
          hoveredDoor.keyItemId &&
          Object.hasOwn(itemCatalog, hoveredDoor.keyItemId)
            ? itemCatalog[hoveredDoor.keyItemId].name
            : hoveredDoor.keyItemId;
        updateTacticalPill(hudRoots, {
          text: describeDoorTooltip(hoveredDoor, mechanics, hasKey, keyName),
          tone: "inspect",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else if (hoveredLever) {
        const linkedDoor = session.doors.find(
          (d) => d.id === hoveredLever.targetDoorId
        );
        updateTacticalPill(hudRoots, {
          text: describeLeverTooltip(hoveredLever, linkedDoor),
          tone: "inspect",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else if (hoveredTrap) {
        updateTacticalPill(hudRoots, {
          text: describeTrapTooltip(hoveredTrap, mechanics),
          tone: hoveredTrap.armed ? "offensive" : "inspect",
          clientX: lastMouseClientX,
          clientY: lastMouseClientY,
          viewportWidth: viewportW,
          viewportHeight: viewportH,
        });
      } else {
        updateTacticalPill(hudRoots, null);
      }
    }
  } else {
    updateTacticalPill(hudRoots, null);
  }

  if (hudExclusionRectsDirty) {
    refreshHudExclusionRects();
  }

  isoRenderer.render(session, {
    camera,
    reachableTiles: cachedReachableTiles,
    attackableIds: cachedAttackableIds,
    attackableSet: cachedAttackableSet,
    armedSkill: cachedActiveArmedSkill,
    previewSkill: cachedPreviewSkill,
    skillRangeTiles: cachedSkillRangeTiles,
    skillTargetTileKeys: cachedSkillTargetTileKeys,
    skillTargetTiles: cachedSkillTargetTiles,
    skillTargetUnitIds: cachedPreviewSkill
      ? cachedPreviewSkillUnitIds
      : cachedSkillTargetUnitIds,
    summonValidTiles: cachedSummonValidTiles,
    summonValidTileKeys: cachedSummonValidTileKeys,
    summonPreviewKind: cachedSummonPreviewKind,
    hoveredTile,
    walkPath,
    unitRenderPos,
    npcRenderPos,
    walkMotion,
    npcQuestMarkers: refreshNpcQuestMarkers(),
    npcBarks,
    relics: getRelicsInZone(relicCatalog, session.zoneId),
    lightingPreset: getZoneLightingPreset(lightingCatalog, session.zoneId),
    effectsQuality,
    actionAnimByUnitId,
    spellVfx,
    floatingTexts,
    combatAnim,
    hudExclusionRects: cachedHudExclusionRects,
    timeSeconds: nowMs / 1000,
    nowMs,
    viewportWidth: viewportW,
    viewportHeight: viewportH,
  });

  if (
    lastMinimapSession !== session ||
    Math.abs(camera.x - lastMinimapCamX) > 0.5 ||
    Math.abs(camera.y - lastMinimapCamY) > 0.5 ||
    camera.zoom !== lastMinimapZoom ||
    viewportW !== lastMinimapVw ||
    viewportH !== lastMinimapVh
  ) {
    renderMinimapCanvas(
      hudRoots.minimapCanvas,
      session,
      camera,
      viewportW,
      viewportH
    );
    lastMinimapSession = session;
    lastMinimapCamX = camera.x;
    lastMinimapCamY = camera.y;
    lastMinimapZoom = camera.zoom;
    lastMinimapVw = viewportW;
    lastMinimapVh = viewportH;
  }

  window.requestAnimationFrame(frame);
}

syncHud();
syncFlow();
void startAssetPreload(() => {
  syncHud();
  const activeTag = (document.activeElement?.tagName ?? "").toLowerCase();
  if (appScreen === "create" && activeTag === "input") {
    const canvases = flowLayer.querySelectorAll<HTMLCanvasElement>(
      ".class-portrait-canvas"
    );
    canvases.forEach((pCanvas) => {
      const classId = pCanvas.dataset.classId;
      const cls = classId ? classCatalog[classId] : undefined;
      if (!cls) return;
      renderPortraitCanvas(
        pCanvas,
        inferFigureKind(cls.name, { isPlayer: true, playerClassId: cls.id })
      );
    });
    return;
  }
  syncFlow();
});
window.requestAnimationFrame(frame);

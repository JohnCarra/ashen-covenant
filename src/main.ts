import rawConstructs from "../data/constructs.json";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawZones from "../data/zones.json";
import {
  attackUnitInSession,
  chooseDialogueOptionInSession,
  closeDialogueInSession,
  createConstructCatalog,
  createDialogueCatalog,
  createFactionCatalog,
  createGameSession,
  createZoneCatalog,
  deserializeSession,
  getAttackableTargets,
  getReachableTiles,
  moveUnitInSession,
  positionsEqual,
  runEnemyTurn,
  selectUnitInSession,
  serializeSession,
  shapeConstructInSession,
  startDialogueInSession,
  unbindConstructInSession,
  type GameSessionState,
  type Position,
} from "./core";
import { getTileFromPointer, renderGameCanvas } from "./render/canvasRenderer";
import "./styles.css";
import { renderHud } from "./ui/hud";

const SAVE_STORAGE_KEY = "ashen_covenant_save_v1";

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const zoneCatalog = createZoneCatalog(rawZones);
const startingZone = zoneCatalog.foundry_cellar;

let session: GameSessionState = createGameSession(startingZone, factionCatalog);
let hoveredTile: Position | null = null;
let toastTimer: number | null = null;

const app = document.getElementById("app");
if (!app) {
  throw new Error("Missing #app container");
}

const shell = document.createElement("div");
shell.className = "app-shell";

const topbar = document.createElement("header");
topbar.className = "topbar";

const bannerSlot = document.createElement("div");

const workspace = document.createElement("div");
workspace.className = "workspace";

const boardCard = document.createElement("div");
boardCard.className = "board-card";

const canvasWrap = document.createElement("div");
canvasWrap.className = "canvas-wrap";

const canvas = document.createElement("canvas");
canvas.id = "game-canvas";
canvasWrap.appendChild(canvas);

const legend = document.createElement("div");
legend.className = "legend";
const legendTokens: readonly { readonly color: string; readonly label: string }[] = [
  { color: "#9ad3ff", label: "Artificer" },
  { color: "#6ec7c2", label: "Construct" },
  { color: "#eb7878", label: "Guard" },
  { color: "#e3c067", label: "NPC (Click to Talk)" },
];
for (const entry of legendTokens) {
  const item = document.createElement("span");
  item.className = "legend-item";
  const dot = document.createElement("span");
  dot.className = "dot";
  dot.style.background = entry.color;
  item.append(dot, document.createTextNode(entry.label));
  legend.appendChild(item);
}
const hint = document.createElement("span");
hint.className = "legend-item";
hint.textContent =
  "Click unit to select · Click teal tile to move · Click red-ringed foe to attack";
legend.appendChild(hint);

boardCard.append(canvasWrap, legend);

const sidebar = document.createElement("aside");
sidebar.className = "sidebar";

workspace.append(boardCard, sidebar);

const modalSlot = document.createElement("div");
const toastEl = document.createElement("div");
toastEl.className = "toast";
toastEl.hidden = true;

shell.append(topbar, bannerSlot, workspace);
app.append(shell, modalSlot, toastEl);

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

function draw(): void {
  const activeUnitId = session.selectedUnitId;
  const reachableTiles = activeUnitId
    ? getReachableTiles(session, activeUnitId)
    : [];
  const attackableIds = activeUnitId
    ? getAttackableTargets(session, activeUnitId)
    : [];

  renderGameCanvas(canvas, session, {
    reachableTiles,
    attackableIds,
    hoveredTile,
  });

  renderHud(
    sidebar,
    topbar,
    bannerSlot,
    modalSlot,
    session,
    constructCatalog,
    factionCatalog,
    dialogueCatalog,
    hasSavedGame(),
    {
      onShape(templateId) {
        const res = shapeConstructInSession(
          session,
          constructCatalog,
          templateId
        );
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        draw();
      },
      onUnbind(instanceId) {
        const res = unbindConstructInSession(session, instanceId);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        draw();
      },
      onSelectUnit(unitId) {
        const res = selectUnitInSession(session, unitId);
        if (res.ok) {
          session = res.session;
          draw();
        }
      },
      onTalkNpc(npcId) {
        const res = startDialogueInSession(session, npcId, dialogueCatalog);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        draw();
      },
      onEndTurn() {
        const res = runEnemyTurn(session);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        draw();
      },
      onSave() {
        try {
          window.localStorage.setItem(
            SAVE_STORAGE_KEY,
            serializeSession(session)
          );
          showToast("Game saved to browser.");
          draw();
        } catch {
          showToast("Could not save to localStorage.");
        }
      },
      onLoad() {
        try {
          const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
          if (!raw) {
            showToast("No saved game found.");
            return;
          }
          const loaded = deserializeSession(raw);
          if (!loaded.ok) {
            showToast(loaded.error.message);
            return;
          }
          session = loaded.session;
          showToast("Saved game loaded.");
          draw();
        } catch {
          showToast("Could not load saved game.");
        }
      },
      onNewGame() {
        session = createGameSession(startingZone, factionCatalog, {
          seed: Date.now() & 0xfffffff,
        });
        showToast("Started new game.");
        draw();
      },
      onChooseDialogue(choiceId) {
        const res = chooseDialogueOptionInSession(
          session,
          choiceId,
          dialogueCatalog,
          factionCatalog
        );
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        draw();
      },
      onCloseDialogue() {
        session = closeDialogueInSession(session);
        draw();
      },
    }
  );
}

canvas.addEventListener("mousemove", (event) => {
  const tile = getTileFromPointer(
    canvas,
    event.clientX,
    event.clientY,
    session.combat.grid.width,
    session.combat.grid.height
  );
  const changed =
    tile?.x !== hoveredTile?.x || tile?.y !== hoveredTile?.y;
  if (changed) {
    hoveredTile = tile;
    draw();
  }
});

canvas.addEventListener("mouseleave", () => {
  if (hoveredTile !== null) {
    hoveredTile = null;
    draw();
  }
});

canvas.addEventListener("click", (event) => {
  if (session.activeDialogue) {
    return;
  }
  const tile = getTileFromPointer(
    canvas,
    event.clientX,
    event.clientY,
    session.combat.grid.width,
    session.combat.grid.height
  );
  if (!tile) {
    return;
  }

  // 1. Clicking an NPC starts dialogue
  const npc = session.npcs.find((item) => positionsEqual(item.position, tile));
  if (npc) {
    const res = startDialogueInSession(session, npc.id, dialogueCatalog);
    if (res.ok) {
      session = res.session;
      draw();
    }
    return;
  }

  // 2. Clicking a living player unit selects it
  const clickedUnit = session.combat.units.find(
    (unit) => unit.hp > 0 && positionsEqual(unit.position, tile)
  );
  if (clickedUnit && clickedUnit.faction === "player") {
    const res = selectUnitInSession(session, clickedUnit.id);
    if (res.ok) {
      session = res.session;
      draw();
    }
    return;
  }

  const selectedId = session.selectedUnitId;
  if (!selectedId) {
    return;
  }

  // 3. Clicking a living enemy attempts attack
  if (clickedUnit && clickedUnit.faction === "enemy") {
    const attackRes = attackUnitInSession(session, selectedId, clickedUnit.id);
    if (!attackRes.ok) {
      showToast(attackRes.error.message);
      return;
    }
    session = attackRes.session;
    draw();
    return;
  }

  // 4. Clicking an open tile attempts movement
  const moveRes = moveUnitInSession(session, selectedId, tile);
  if (!moveRes.ok) {
    showToast(moveRes.error.message);
    return;
  }
  session = moveRes.session;
  draw();
});

window.addEventListener("resize", () => draw());

// Support auto-loading saved state gracefully? Start fresh so first-time & repeat visits are clear; Load button restores saves!
draw();

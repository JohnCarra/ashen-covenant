import rawConstructs from "../data/constructs.json";
import rawDialogue from "../data/dialogue.json";
import rawFactions from "../data/factions.json";
import rawZones from "../data/zones.json";
import {
  attackUnitInSession,
  chooseDialogueOptionInSession,
  closeDialogueInSession,
  closePedestalInSession,
  createConstructCatalog,
  createDialogueCatalog,
  createFactionCatalog,
  createGameSession,
  createZoneCatalog,
  deserializeSession,
  drinkVialPedestalInSession,
  findExplorationPath,
  getAttackableTargets,
  getReachableTiles,
  manhattanDistance,
  moveUnitInSession,
  openPedestalInSession,
  positionsEqual,
  runEnemyTurn,
  selectUnitInSession,
  serializeSession,
  shapeConstructInSession,
  startDialogueInSession,
  stepUnitInExploration,
  toggleCombatMode,
  unbindConstructInSession,
  type GameSessionState,
  type Position,
} from "./core";
import {
  renderIsometricCanvas,
  type FloatingText,
} from "./render/canvasRenderer";
import {
  DEFAULT_ZOOM,
  clampZoom,
  gridToWorld,
  screenToTile,
  type CameraState,
} from "./render/isoProjection";
import {
  minimapPointerToGrid,
  renderMinimapCanvas,
} from "./render/minimapRenderer";
import "./styles.css";
import { createHudRoots, renderHud } from "./ui/hud";

const SAVE_STORAGE_KEY = "ashen_covenant_save_v2";
const EXPLORATION_STEP_MS = 160;
const PAN_SPEED_PX_PER_SEC = 480;

const constructCatalog = createConstructCatalog(rawConstructs);
const factionCatalog = createFactionCatalog(rawFactions);
const dialogueCatalog = createDialogueCatalog(rawDialogue, factionCatalog);
const zoneCatalog = createZoneCatalog(rawZones);
const startingZone = zoneCatalog.foundry_cellar;

let session: GameSessionState = createGameSession(startingZone, factionCatalog);
let hoveredTile: Position | null = null;
let shapeMenuOpen = false;
let journalOpen = false;
let walkPath: Position[] = [];
let pendingInteraction:
  | { readonly type: "npc"; readonly id: string }
  | { readonly type: "pedestal"; readonly id: string }
  | null = null;
let stepAccumMs = 0;

let cameraFollow = true;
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
let middleDragging = false;
let lastMouseX = 0;
let lastMouseY = 0;
let minimapDragging = false;

const unitRenderPos = new Map<string, Position>();
for (const unit of session.combat.units) {
  unitRenderPos.set(unit.id, { x: unit.position.x, y: unit.position.y });
}

let floatingTexts: FloatingText[] = [];
let nextFloatingId = 1;
let toastTimer: number | null = null;

function pushFloatingText(
  text: string,
  pos: Position,
  color: string,
  durationMs = 1100
): void {
  floatingTexts.push({
    id: nextFloatingId++,
    text,
    gx: pos.x,
    gy: pos.y,
    color,
    startedAt: performance.now(),
    durationMs,
  });
}

const app = document.getElementById("app");
if (!app) {
  throw new Error("Missing #app container");
}

const canvas = document.createElement("canvas");
canvas.id = "game-canvas";

function syncCanvasDisplaySize(): void {
  canvas.style.width = `${Math.max(1, window.innerWidth)}px`;
  canvas.style.height = `${Math.max(1, window.innerHeight)}px`;
}
syncCanvasDisplaySize();
window.addEventListener("resize", syncCanvasDisplaySize);

const toastEl = document.createElement("div");
toastEl.className = "toast";
toastEl.hidden = true;

function recenterCamera(): void {
  cameraFollow = true;
  const player = session.combat.units.find((u) => u.isPlayer === true);
  if (player) {
    const target = gridToWorld(player.position.x, player.position.y);
    camera = { ...camera, x: target.wx, y: target.wy };
  }
}

const hudRoots = createHudRoots(recenterCamera);
app.append(canvas, hudRoots.layer, toastEl);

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

function syncHud(): void {
  renderHud(
    hudRoots,
    {
      session,
      constructCatalog,
      factionCatalog,
      dialogueCatalog,
      hasSave: hasSavedGame(),
      shapeMenuOpen,
      journalOpen,
      zoom: camera.zoom,
    },
    {
      onSelectUnit(unitId) {
        const res = selectUnitInSession(session, unitId);
        if (res.ok) {
          session = res.session;
          syncHud();
        }
      },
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
        const shaped = session.combat.units.find((u) => u.id === res.unitId);
        if (shaped) {
          unitRenderPos.set(shaped.id, { ...shaped.position });
          pushFloatingText("BOUND", shaped.position, "#6ee8e0", 900);
        }
        shapeMenuOpen = false;
        syncHud();
      },
      onUnbind(instanceId) {
        const res = unbindConstructInSession(session, instanceId);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        unitRenderPos.delete(instanceId);
        syncHud();
      },
      onToggleShapeMenu() {
        shapeMenuOpen = !shapeMenuOpen;
        if (shapeMenuOpen) journalOpen = false;
        syncHud();
      },
      onToggleJournal() {
        journalOpen = !journalOpen;
        if (journalOpen) shapeMenuOpen = false;
        syncHud();
      },
      onToggleMode() {
        const res = toggleCombatMode(session);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        walkPath = [];
        pendingInteraction = null;
        syncHud();
      },
      onEndTurn() {
        const beforeHp = new Map(session.combat.units.map((u) => [u.id, u.hp]));
        const res = runEnemyTurn(session);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        for (const unit of session.combat.units) {
          const prev = beforeHp.get(unit.id);
          if (prev !== undefined && unit.hp < prev) {
            pushFloatingText(`-${prev - unit.hp}`, unit.position, "#ff7878");
          }
        }
        syncHud();
      },
      onRecenter: recenterCamera,
      onSave() {
        try {
          window.localStorage.setItem(
            SAVE_STORAGE_KEY,
            serializeSession(session)
          );
          showToast("Game saved to browser.");
          syncHud();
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
          walkPath = [];
          pendingInteraction = null;
          unitRenderPos.clear();
          for (const unit of session.combat.units) {
            unitRenderPos.set(unit.id, { ...unit.position });
          }
          recenterCamera();
          showToast("Saved game loaded.");
          syncHud();
        } catch {
          showToast("Could not load saved game.");
        }
      },
      onNewGame() {
        session = createGameSession(startingZone, factionCatalog, {
          seed: Date.now() & 0xfffffff,
        });
        walkPath = [];
        pendingInteraction = null;
        shapeMenuOpen = false;
        journalOpen = false;
        unitRenderPos.clear();
        for (const unit of session.combat.units) {
          unitRenderPos.set(unit.id, { ...unit.position });
        }
        recenterCamera();
        showToast("Started a new run.");
        syncHud();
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
        if (res.skillCheckResult) {
          const player = session.combat.units.find((u) => u.isPlayer);
          if (player) {
            pushFloatingText(
              res.skillCheckResult.outcome.toUpperCase(),
              player.position,
              res.skillCheckResult.outcome === "success" ? "#8ce8a5" : "#ff8888"
            );
          }
        }
        syncHud();
      },
      onCloseDialogue() {
        session = closeDialogueInSession(session);
        syncHud();
      },
      onDrinkPedestal() {
        const res = drinkVialPedestalInSession(session, factionCatalog);
        if (!res.ok) {
          showToast(res.error.message);
          return;
        }
        session = res.session;
        const player = session.combat.units.find((u) => u.isPlayer);
        if (player) {
          pushFloatingText("+40 MAX SB", player.position, "#c785ff", 1600);
        }
        syncHud();
      },
      onClosePedestal() {
        session = closePedestalInSession(session);
        syncHud();
      },
    }
  );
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
      const res = startDialogueInSession(session, npc.id, dialogueCatalog);
      pendingInteraction = null;
      walkPath = [];
      if (res.ok) {
        session = res.session;
        syncHud();
        return true;
      }
    }
  } else {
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
  }
  return false;
}

function walkPlayerToAdjacent(
  targetPos: Position,
  interaction:
    | { readonly type: "npc"; readonly id: string }
    | { readonly type: "pedestal"; readonly id: string }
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
  return Boolean(session.activeDialogue || session.activePedestal || journalOpen);
}

// --- Pointer events on main isometric canvas ---
canvas.addEventListener("mousemove", (event) => {
  if (middleDragging) {
    const dx = event.clientX - lastMouseX;
    const dy = event.clientY - lastMouseY;
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
    cameraFollow = false;
    camera = {
      ...camera,
      x: camera.x - dx / camera.zoom,
      y: camera.y - dy / camera.zoom,
    };
    return;
  }

  hoveredTile = screenToTile(
    event.clientX,
    event.clientY,
    camera,
    window.innerWidth,
    window.innerHeight,
    session.combat.grid.width,
    session.combat.grid.height
  );
});

canvas.addEventListener("mouseleave", () => {
  hoveredTile = null;
  middleDragging = false;
});

canvas.addEventListener("mousedown", (event) => {
  if (event.button === 1) {
    event.preventDefault();
    middleDragging = true;
    lastMouseX = event.clientX;
    lastMouseY = event.clientY;
  }
});

window.addEventListener("mouseup", (event) => {
  if (event.button === 1) middleDragging = false;
  if (event.button === 0) minimapDragging = false;
});

canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.1 : 0.9;
    camera = { ...camera, zoom: clampZoom(camera.zoom * factor) };
    hudRoots.minimapZoomLabel.textContent = `${camera.zoom.toFixed(2)}×`;
  },
  { passive: false }
);

canvas.addEventListener("click", (event) => {
  if (event.button !== 0 || modalIsOpen()) return;
  shapeMenuOpen = false;

  const tile = screenToTile(
    event.clientX,
    event.clientY,
    camera,
    window.innerWidth,
    window.innerHeight,
    session.combat.grid.width,
    session.combat.grid.height
  );
  if (!tile) return;

  // Clicking unexplored black fog does nothing
  if ((session.fog[tile.y]?.[tile.x] ?? 0) === 0) {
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

  // 3. Clicking a living player unit selects it
  const clickedUnit = session.combat.units.find(
    (u) => u.hp > 0 && positionsEqual(u.position, tile)
  );
  if (clickedUnit && clickedUnit.faction === "player") {
    const res = selectUnitInSession(session, clickedUnit.id);
    if (res.ok) {
      session = res.session;
      syncHud();
    }
    return;
  }

  // 4. Clicking a visible enemy attempts attack (auto-enters combat if needed)
  if (clickedUnit && clickedUnit.faction === "enemy") {
    const attackerId = session.selectedUnitId ?? "player";
    const beforeHp = clickedUnit.hp;
    const res = attackUnitInSession(session, attackerId, clickedUnit.id);
    if (!res.ok) {
      showToast(res.error.message);
      return;
    }
    session = res.session;
    walkPath = [];
    pendingInteraction = null;
    const after = session.combat.units.find((u) => u.id === clickedUnit.id);
    if (after) {
      if (after.hp < beforeHp) {
        pushFloatingText(`-${beforeHp - after.hp}`, after.position, "#ffde7a");
      } else {
        pushFloatingText("MISS", after.position, "#c9c4b8");
      }
    }
    syncHud();
    return;
  }

  // 5. Exploration real-time walking vs Combat AP move
  if (session.mode === "exploration") {
    pendingInteraction = null;
    const path = findExplorationPath(session, "player", tile);
    if (!path) {
      showToast("Cannot walk there.");
      return;
    }
    walkPath = [...path];
    stepAccumMs = EXPLORATION_STEP_MS;
    cameraFollow = true;
    return;
  }

  const unitId = session.selectedUnitId;
  if (!unitId) return;
  const res = moveUnitInSession(session, unitId, tile);
  if (!res.ok) {
    showToast(res.error.message);
    return;
  }
  session = res.session;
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
  camera = { ...camera, x: world.wx, y: world.wy };
}

hudRoots.minimapCanvas.addEventListener("mousedown", (event) => {
  if (event.button !== 0) return;
  minimapDragging = true;
  panCameraToMinimapPointer(event.clientX, event.clientY);
});

window.addEventListener("mousemove", (event) => {
  if (!minimapDragging) return;
  panCameraToMinimapPointer(event.clientX, event.clientY);
});

// --- Keyboard controls (WASD/Arrows pan, C re-center, Space toggle mode) ---
window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (key === "escape") {
    shapeMenuOpen = false;
    journalOpen = false;
    if (session.activeDialogue) session = closeDialogueInSession(session);
    if (session.activePedestal) session = closePedestalInSession(session);
    syncHud();
    return;
  }
  if (modalIsOpen()) return;

  if (key === " ") {
    event.preventDefault();
    const res = toggleCombatMode(session);
    if (!res.ok) {
      showToast(res.error.message);
      return;
    }
    session = res.session;
    walkPath = [];
    pendingInteraction = null;
    syncHud();
    return;
  }

  if (key === "c") {
    recenterCamera();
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
  const dtSec = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  // Manual keyboard camera pan (edge panning intentionally OFF)
  let panX = 0;
  let panY = 0;
  if (keysHeld.has("w") || keysHeld.has("arrowup")) panY -= 1;
  if (keysHeld.has("s") || keysHeld.has("arrowdown")) panY += 1;
  if (keysHeld.has("a") || keysHeld.has("arrowleft")) panX -= 1;
  if (keysHeld.has("d") || keysHeld.has("arrowright")) panX += 1;
  if (panX !== 0 || panY !== 0) {
    cameraFollow = false;
    const len = Math.hypot(panX, panY);
    camera = {
      ...camera,
      x: camera.x + ((panX / len) * PAN_SPEED_PX_PER_SEC * dtSec) / camera.zoom,
      y: camera.y + ((panY / len) * PAN_SPEED_PX_PER_SEC * dtSec) / camera.zoom,
    };
  }

  // Real-time exploration path stepping
  if (session.mode === "exploration" && walkPath.length > 0 && !modalIsOpen()) {
    stepAccumMs += dtSec * 1000;
    if (stepAccumMs >= EXPLORATION_STEP_MS) {
      stepAccumMs -= EXPLORATION_STEP_MS;
      const nextStep = walkPath.shift()!;
      const prevMode = session.mode;
      const res = stepUnitInExploration(session, "player", nextStep);
      if (!res.ok) {
        walkPath = [];
        pendingInteraction = null;
      } else {
        session = res.session;
        if (prevMode === "exploration" && session.mode === "combat") {
          walkPath = [];
          pendingInteraction = null;
          const player = session.combat.units.find((u) => u.isPlayer);
          if (player) {
            pushFloatingText("HOSTILE!", player.position, "#ff7878", 1300);
          }
          showToast("Hostile spotted — Combat Mode engaged!");
          syncHud();
        } else if (walkPath.length === 0) {
          if (!tryOpenPendingInteraction()) {
            syncHud();
          }
        } else {
          syncHud();
        }
      }
    }
  }

  // Smooth interpolation of unit visual positions
  const lerpAlpha = 1 - Math.exp(-14 * dtSec);
  for (const unit of session.combat.units) {
    const cur = unitRenderPos.get(unit.id);
    if (!cur) {
      unitRenderPos.set(unit.id, { x: unit.position.x, y: unit.position.y });
    } else {
      unitRenderPos.set(unit.id, {
        x: cur.x + (unit.position.x - cur.x) * lerpAlpha,
        y: cur.y + (unit.position.y - cur.y) * lerpAlpha,
      });
    }
  }

  // Smooth camera follow on Artificer
  if (cameraFollow) {
    const player = session.combat.units.find((u) => u.isPlayer === true);
    if (player) {
      const visual = unitRenderPos.get(player.id) ?? player.position;
      const target = gridToWorld(visual.x, visual.y);
      const camAlpha = 1 - Math.exp(-6.5 * dtSec);
      camera = {
        ...camera,
        x: camera.x + (target.wx - camera.x) * camAlpha,
        y: camera.y + (target.wy - camera.y) * camAlpha,
      };
    }
  }

  // Drop expired floating texts
  floatingTexts = floatingTexts.filter(
    (ft) => nowMs - ft.startedAt <= ft.durationMs
  );

  const selectedId = session.selectedUnitId;
  const reachableTiles =
    selectedId && session.mode === "combat"
      ? getReachableTiles(session, selectedId)
      : [];
  const attackableIds =
    selectedId && session.mode === "combat"
      ? getAttackableTargets(session, selectedId)
      : [];

  renderIsometricCanvas(canvas, session, {
    camera,
    reachableTiles,
    attackableIds,
    hoveredTile,
    walkPath,
    unitRenderPos,
    floatingTexts,
    timeSeconds: nowMs / 1000,
    nowMs,
  });

  renderMinimapCanvas(
    hudRoots.minimapCanvas,
    session,
    camera,
    window.innerWidth,
    window.innerHeight
  );

  window.requestAnimationFrame(frame);
}

syncHud();
window.requestAnimationFrame(frame);

import type { FactionCatalog } from "../core/factions";
import type { QuestProgressView } from "../core/quests";
import type { WorldMapNodeView, WorldMapStateView } from "../core/worldMap";
import { getAssetPath } from "../render/assetLoader";

export interface WorldMapCallbacks {
  readonly onSelectNode: (zoneId: string) => void;
  readonly onTravel: (zoneId: string) => void;
  readonly onOpenTrade: () => void;
  readonly onClose: () => void;
}

export interface WorldMapQuestLink {
  readonly questId: string;
  readonly title: string;
  readonly objectiveText: string;
  readonly isMain: boolean;
}

export interface ChapterVictoryView {
  readonly characterName: string;
  readonly className: string;
  readonly day: number;
  readonly zonesCleared: number;
  readonly totalZones: number;
  readonly corruption: number;
  readonly boundConstructCount: number;
}

export interface ChapterVictoryCallbacks {
  readonly onOpenWorldMap: () => void;
  readonly onNewGame: () => void;
}

export const WORLD_MAP_IMAGE_KEY = "maps/ashen_marches.jpg";
const MAP_WORLD_W = 1600;
const MAP_WORLD_H = 900;
const MAX_MAP_ZOOM = 2.15;
const ZOOM_STEP = 0.24;
const DRAG_THRESHOLD_PX = 5;

interface ViewportTransformState {
  panX: number;
  panY: number;
  zoom: number;
  initialized: boolean;
}

const persistedViewport: ViewportTransformState = {
  panX: 0,
  panY: 0,
  zoom: 1,
  initialized: false,
};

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

function createLockSvg(): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "17");
  svg.setAttribute("height", "17");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "wm-seal-icon");

  const shackle = document.createElementNS(svgNs, "path");
  shackle.setAttribute("d", "M7 11V8a5 5 0 0 1 10 0v3");
  shackle.setAttribute("fill", "none");
  shackle.setAttribute("stroke", "currentColor");
  shackle.setAttribute("stroke-width", "2.2");
  shackle.setAttribute("stroke-linecap", "round");

  const body = document.createElementNS(svgNs, "rect");
  body.setAttribute("x", "5");
  body.setAttribute("y", "11");
  body.setAttribute("width", "14");
  body.setAttribute("height", "10");
  body.setAttribute("rx", "2");
  body.setAttribute("fill", "currentColor");

  const keyhole = document.createElementNS(svgNs, "circle");
  keyhole.setAttribute("cx", "12");
  keyhole.setAttribute("cy", "15.8");
  keyhole.setAttribute("r", "1.4");
  keyhole.setAttribute("fill", "#1d1b18");

  svg.append(shackle, body, keyhole);
  return svg;
}

function createTownEmblemSvg(): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "wm-seal-icon");

  const roof = document.createElementNS(svgNs, "path");
  roof.setAttribute("d", "M4 11.5L12 5l8 6.5");
  roof.setAttribute("fill", "none");
  roof.setAttribute("stroke", "currentColor");
  roof.setAttribute("stroke-width", "2.2");
  roof.setAttribute("stroke-linecap", "round");
  roof.setAttribute("stroke-linejoin", "round");

  const walls = document.createElementNS(svgNs, "path");
  walls.setAttribute("d", "M6.5 10.5V19h11v-8.5");
  walls.setAttribute("fill", "none");
  walls.setAttribute("stroke", "currentColor");
  walls.setAttribute("stroke-width", "2");
  walls.setAttribute("stroke-linejoin", "round");

  const door = document.createElementNS(svgNs, "rect");
  door.setAttribute("x", "10.2");
  door.setAttribute("y", "13.2");
  door.setAttribute("width", "3.6");
  door.setAttribute("height", "5.8");
  door.setAttribute("fill", "currentColor");

  svg.append(roof, walls, door);
  return svg;
}

function createSealEmblemSvg(cleared: boolean): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "18");
  svg.setAttribute("height", "18");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "wm-seal-icon");

  if (cleared) {
    const check = document.createElementNS(svgNs, "path");
    check.setAttribute("d", "M5.5 12.6l4.2 4.2L18.5 7.8");
    check.setAttribute("fill", "none");
    check.setAttribute("stroke", "currentColor");
    check.setAttribute("stroke-width", "2.6");
    check.setAttribute("stroke-linecap", "round");
    check.setAttribute("stroke-linejoin", "round");
    svg.appendChild(check);
  } else {
    const blade1 = document.createElementNS(svgNs, "path");
    blade1.setAttribute("d", "M6 6l12 12M18 6L6 18");
    blade1.setAttribute("fill", "none");
    blade1.setAttribute("stroke", "currentColor");
    blade1.setAttribute("stroke-width", "2.2");
    blade1.setAttribute("stroke-linecap", "round");
    const core = document.createElementNS(svgNs, "circle");
    core.setAttribute("cx", "12");
    core.setAttribute("cy", "12");
    core.setAttribute("r", "2.2");
    core.setAttribute("fill", "currentColor");
    svg.append(blade1, core);
  }
  return svg;
}

function textMentionsZone(text: string, node: WorldMapNodeView): boolean {
  const hay = text.toLowerCase();
  const nameLower = node.name.toLowerCase();
  if (hay.includes(nameLower)) return true;
  if (nameLower.startsWith("the ") && hay.includes(nameLower.slice(4))) {
    return true;
  }
  return false;
}

/**
 * Pure helper linking active Journal quest objectives to a specific World Map zone.
 */
export function resolveZoneQuestLinks(
  node: WorldMapNodeView,
  activeQuests: readonly QuestProgressView[]
): readonly WorldMapQuestLink[] {
  const results: WorldMapQuestLink[] = [];
  const seenKeys = new Set<string>();

  const pushLink = (
    questId: string,
    title: string,
    objectiveText: string,
    isMain: boolean
  ): void => {
    const dedup = `${questId}::${objectiveText}`;
    if (seenKeys.has(dedup)) return;
    seenKeys.add(dedup);
    results.push({ questId, title, objectiveText, isMain });
  };

  for (const view of activeQuests) {
    if (view.status !== "active") continue;
    const { quest } = view;
    const isMain = quest.category === "main";
    const obj = quest.objective;

    if (
      obj.type === "clear_zone" ||
      obj.type === "defeat_enemy" ||
      obj.type === "visit_zone"
    ) {
      if (obj.zoneId === node.id) {
        pushLink(quest.id, quest.title, quest.description, isMain);
      }
      continue;
    }

    if (obj.type === "stages") {
      const stageViews = view.stages ?? [];
      for (let i = 0; i < obj.stages.length; i++) {
        const stage = obj.stages[i];
        const stageStatus = stageViews[i];
        if (stageStatus?.completed) continue;
        const cond = stage.condition;
        const directMatch =
          (cond.type === "clear_zone" && cond.zoneId === node.id) ||
          (cond.type === "visit_zone" && cond.zoneId === node.id) ||
          (cond.type === "any_zone_visited" && cond.zoneIds.includes(node.id));
        const textMatch =
          !directMatch &&
          (cond.type === "flag" ||
            cond.type === "any_flag" ||
            cond.type === "any_allegiance") &&
          textMentionsZone(stage.label, node);

        if (directMatch || textMatch) {
          pushLink(quest.id, quest.title, stage.label, isMain);
        }
      }
      continue;
    }

    if (textMentionsZone(quest.description, node)) {
      pushLink(quest.id, quest.title, quest.description, isMain);
    }
  }

  return results;
}

function getNodeStatusText(node: WorldMapNodeView): string {
  if (!node.unlocked) return "Locked";
  if (node.isTown) {
    if (node.isHostileTown) {
      return node.isCurrent ? "Current · Hostile Town" : "Hostile Town";
    }
    return node.isCurrent ? "Current · Town" : "Town";
  }
  if (node.isCurrent) {
    return node.cleared
      ? "Current · Cleared"
      : `Current · ${node.hostileCount} Hostile${node.hostileCount === 1 ? "" : "s"}`;
  }
  if (node.cleared) return "Cleared";
  return `${node.hostileCount} Hostile${node.hostileCount === 1 ? "" : "s"}`;
}

function getShortStatusBadge(node: WorldMapNodeView): {
  readonly text: string;
  readonly tone: "town" | "cleared" | "hostile" | "locked";
} {
  if (!node.unlocked) return { text: "Locked", tone: "locked" };
  if (node.isTown && !node.isHostileTown) return { text: "Town", tone: "town" };
  if (node.cleared) return { text: "Cleared", tone: "cleared" };
  return { text: "Active", tone: "hostile" };
}

function createRoutesSvg(state: WorldMapStateView): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("viewBox", `0 0 ${MAP_WORLD_W} ${MAP_WORLD_H}`);
  svg.setAttribute("class", "wm-routes-svg");
  svg.setAttribute("aria-hidden", "true");

  const nodesById = new Map<string, WorldMapNodeView>();
  for (const node of state.nodes) {
    nodesById.set(node.id, node);
  }
  const drawnEdges = new Set<string>();

  for (const node of state.nodes) {
    for (const neighborId of node.neighbors) {
      const other = nodesById.get(neighborId);
      if (!other) continue;
      const edgeKey = [node.id, other.id].sort().join("::");
      if (drawnEdges.has(edgeKey)) continue;
      drawnEdges.add(edgeKey);

      const x1 = node.x * MAP_WORLD_W;
      const y1 = node.y * MAP_WORLD_H;
      const x2 = other.x * MAP_WORLD_W;
      const y2 = other.y * MAP_WORLD_H;
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const curveOffset = Math.min(44, dist * 0.14);
      const cx = mx + nx * curveOffset;
      const cy = my + ny * curveOffset;
      const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;

      const bothUnlocked = node.unlocked && other.unlocked;

      const shadowPath = document.createElementNS(svgNs, "path");
      shadowPath.setAttribute("d", d);
      shadowPath.setAttribute("fill", "none");
      shadowPath.setAttribute(
        "class",
        bothUnlocked ? "wm-route-casing wm-route-unlocked" : "wm-route-casing wm-route-locked"
      );

      const linePath = document.createElementNS(svgNs, "path");
      linePath.setAttribute("d", d);
      linePath.setAttribute("fill", "none");
      linePath.setAttribute(
        "class",
        bothUnlocked ? "wm-route-line wm-route-unlocked" : "wm-route-line wm-route-locked"
      );

      svg.append(shadowPath, linePath);
    }
  }

  return svg;
}

function createFactionControlBadge(
  factionId: string | null | undefined,
  factionCatalog?: FactionCatalog
): HTMLElement | null {
  if (!factionId || !factionCatalog || !Object.hasOwn(factionCatalog, factionId)) {
    return null;
  }
  const faction = factionCatalog[factionId];
  const badge = el("span", "wm-faction-badge");
  badge.style.borderColor = faction.color;
  badge.style.color = faction.color;
  const dot = el("span", "wm-faction-dot");
  dot.style.backgroundColor = faction.color;
  badge.append(dot, el("span", undefined, `${faction.crest} ${faction.name}`));
  return badge;
}

export function renderWorldMapOverlay(
  container: HTMLElement,
  state: WorldMapStateView,
  selectedZoneId: string,
  callbacks: WorldMapCallbacks,
  activeQuests: readonly QuestProgressView[] = [],
  factionCatalog?: FactionCatalog
): void {
  const isFreshOpen = container.childElementCount === 0;
  if (isFreshOpen) {
    persistedViewport.initialized = false;
  }

  container.replaceChildren();

  const backdrop = el("div", "wm-backdrop");
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", `${state.regionName} Overworld Map`);

  const stage = el("div", "wm-stage");
  const viewport = el("div", "wm-viewport");
  const mapWorld = el("div", "wm-map-world");

  const mapImg = document.createElement("img");
  mapImg.className = "wm-map-image";
  mapImg.src = getAssetPath(WORLD_MAP_IMAGE_KEY);
  mapImg.alt = `${state.regionName} illustrated relief map`;
  mapImg.draggable = false;
  mapWorld.appendChild(mapImg);

  mapWorld.appendChild(createRoutesSvg(state));

  // Precompute quest links per node
  const questLinksByZoneId = new Map<string, readonly WorldMapQuestLink[]>();
  for (const node of state.nodes) {
    questLinksByZoneId.set(node.id, resolveZoneQuestLinks(node, activeQuests));
  }

  // Dark floating hover/focus tooltip card (clamped inside stage)
  const hoverTooltip = el("div", "wm-node-tooltip wm-tooltip-hidden");
  hoverTooltip.setAttribute("role", "tooltip");

  const showNodeTooltip = (node: WorldMapNodeView, anchorEl: HTMLElement): void => {
    hoverTooltip.replaceChildren();

    const header = el("div", "wm-tooltip-header");
    header.appendChild(el("span", "wm-tooltip-title", node.name));

    const badge = getShortStatusBadge(node);
    const badgeEl = el("span", `wm-status-badge wm-badge-${badge.tone}`, badge.text);
    header.appendChild(badgeEl);
    hoverTooltip.appendChild(header);

    const subRow = el("div", "wm-tooltip-sub");
    subRow.appendChild(el("span", "wm-tooltip-region", node.regionLabel));
    if (node.isCurrent) {
      subRow.appendChild(el("span", "wm-tooltip-current-pill", "Current Location"));
    } else if (node.unlocked && !node.isTown && !node.cleared) {
      subRow.appendChild(
        el(
          "span",
          "wm-tooltip-hostiles",
          `${node.hostileCount} Hostile${node.hostileCount === 1 ? "" : "s"}`
        )
      );
    }
    hoverTooltip.appendChild(subRow);

    const factionBadge = createFactionControlBadge(
      node.controllingFactionId,
      factionCatalog
    );
    if (factionBadge) {
      const factionRow = el("div", "wm-tooltip-faction-row");
      factionRow.appendChild(el("span", "wm-tooltip-faction-label", "Territory"));
      factionRow.appendChild(factionBadge);
      hoverTooltip.appendChild(factionRow);
    }

    const quests = questLinksByZoneId.get(node.id) ?? [];
    if (quests.length > 0) {
      const questSection = el("div", "wm-tooltip-quests");
      questSection.appendChild(el("div", "wm-tooltip-quests-label", "Active Quests"));
      for (const q of quests.slice(0, 3)) {
        const row = el("div", "wm-tooltip-quest-row");
        row.appendChild(
          el("span", q.isMain ? "wm-quest-diamond wm-quest-main" : "wm-quest-diamond", "◆")
        );
        const copy = el("div", "wm-tooltip-quest-copy");
        copy.appendChild(el("div", "wm-tooltip-quest-title", q.title));
        copy.appendChild(el("div", "wm-tooltip-quest-obj", q.objectiveText));
        row.appendChild(copy);
        questSection.appendChild(row);
      }
      hoverTooltip.appendChild(questSection);
    } else if (!node.unlocked && node.lockReason) {
      hoverTooltip.appendChild(el("div", "wm-tooltip-lock", node.lockReason));
    }

    hoverTooltip.classList.remove("wm-tooltip-hidden");

    const stageRect = stage.getBoundingClientRect();
    const anchorRect = anchorEl.getBoundingClientRect();
    const tipRect = hoverTooltip.getBoundingClientRect();
    const pad = 12;

    let left = anchorRect.left - stageRect.left + anchorRect.width * 0.5 - tipRect.width * 0.5;
    let top = anchorRect.top - stageRect.top - tipRect.height - 14;
    if (top < 64) {
      top = anchorRect.bottom - stageRect.top + 12;
    }
    left = Math.max(pad, Math.min(stageRect.width - tipRect.width - pad, left));
    top = Math.max(pad, Math.min(stageRect.height - tipRect.height - 130, top));

    hoverTooltip.style.left = `${Math.round(left)}px`;
    hoverTooltip.style.top = `${Math.round(top)}px`;
  };

  const hideNodeTooltip = (): void => {
    hoverTooltip.classList.add("wm-tooltip-hidden");
  };

  // Pan & Zoom state + helpers
  const zoomReadout = el("span", "wm-zoom-readout", "100%");

  const getMinZoom = (): number => {
    const rect = viewport.getBoundingClientRect();
    const vw = rect.width || 960;
    const vh = rect.height || 600;
    return Math.max(0.55, Math.min(1.0, Math.max(vw / MAP_WORLD_W, vh / MAP_WORLD_H)));
  };

  const clampPan = (): void => {
    const rect = viewport.getBoundingClientRect();
    const vw = rect.width || 960;
    const vh = rect.height || 600;
    const scaledW = MAP_WORLD_W * persistedViewport.zoom;
    const scaledH = MAP_WORLD_H * persistedViewport.zoom;

    if (scaledW <= vw) {
      persistedViewport.panX = (vw - scaledW) * 0.5;
    } else {
      persistedViewport.panX = Math.max(vw - scaledW, Math.min(0, persistedViewport.panX));
    }
    if (scaledH <= vh) {
      persistedViewport.panY = (vh - scaledH) * 0.5;
    } else {
      persistedViewport.panY = Math.max(vh - scaledH, Math.min(0, persistedViewport.panY));
    }
  };

  const applyTransform = (): void => {
    clampPan();
    mapWorld.style.transform = `translate3d(${persistedViewport.panX.toFixed(1)}px, ${persistedViewport.panY.toFixed(1)}px, 0) scale(${persistedViewport.zoom.toFixed(4)})`;
    zoomReadout.textContent = `${Math.round(persistedViewport.zoom * 100)}%`;
  };

  const focusNodeInViewport = (focusNode: WorldMapNodeView | undefined, zoomVal?: number): void => {
    const rect = viewport.getBoundingClientRect();
    const vw = rect.width || 960;
    const vh = rect.height || 600;
    const minZoom = getMinZoom();
    persistedViewport.zoom = Math.max(
      minZoom,
      Math.min(MAX_MAP_ZOOM, zoomVal ?? Math.max(minZoom, Math.min(1.02, minZoom * 1.12)))
    );

    const targetX = (focusNode?.x ?? 0.5) * MAP_WORLD_W;
    const targetY = (focusNode?.y ?? 0.5) * MAP_WORLD_H;
    persistedViewport.panX = vw * 0.5 - targetX * persistedViewport.zoom;
    persistedViewport.panY = vh * 0.44 - targetY * persistedViewport.zoom;
    persistedViewport.initialized = true;
    applyTransform();
  };

  const zoomAroundPoint = (newZoom: number, viewX: number, viewY: number): void => {
    const minZoom = getMinZoom();
    const clampedZoom = Math.max(minZoom, Math.min(MAX_MAP_ZOOM, newZoom));
    const oldZoom = persistedViewport.zoom;
    if (Math.abs(clampedZoom - oldZoom) < 0.0005) return;

    const worldX = (viewX - persistedViewport.panX) / oldZoom;
    const worldY = (viewY - persistedViewport.panY) / oldZoom;
    persistedViewport.zoom = clampedZoom;
    persistedViewport.panX = viewX - worldX * clampedZoom;
    persistedViewport.panY = viewY - worldY * clampedZoom;
    hideNodeTooltip();
    applyTransform();
  };

  // Drag-to-pan pointer handlers
  let isDragging = false;
  let movedPastThreshold = false;
  let activePointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let panStartX = 0;
  let panStartY = 0;

  viewport.addEventListener("pointerdown", (event: PointerEvent) => {
    if (event.button !== 0) return;
    isDragging = true;
    movedPastThreshold = false;
    activePointerId = event.pointerId;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    panStartX = persistedViewport.panX;
    panStartY = persistedViewport.panY;
  });

  viewport.addEventListener("pointermove", (event: PointerEvent) => {
    if (!isDragging || event.pointerId !== activePointerId) return;
    const dx = event.clientX - dragStartX;
    const dy = event.clientY - dragStartY;
    if (!movedPastThreshold && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      movedPastThreshold = true;
      viewport.classList.add("wm-viewport-dragging");
      hideNodeTooltip();
      try {
        viewport.setPointerCapture(event.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported in synthetic test events
      }
    }
    if (movedPastThreshold) {
      persistedViewport.panX = panStartX + dx;
      persistedViewport.panY = panStartY + dy;
      applyTransform();
    }
  });

  const endDrag = (event: PointerEvent): void => {
    if (!isDragging || event.pointerId !== activePointerId) return;
    isDragging = false;
    activePointerId = null;
    viewport.classList.remove("wm-viewport-dragging");
    try {
      if (viewport.hasPointerCapture(event.pointerId)) {
        viewport.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore synthetic pointer cleanup
    }
  };

  viewport.addEventListener("pointerup", endDrag);
  viewport.addEventListener("pointercancel", endDrag);

  viewport.addEventListener(
    "wheel",
    (event: WheelEvent) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const vx = event.clientX - rect.left;
      const vy = event.clientY - rect.top;
      const delta = event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      zoomAroundPoint(persistedViewport.zoom + delta, vx, vy);
    },
    { passive: false }
  );

  // Clickable status nodes positioned inside the 1600x900 painted map coordinate space
  const nodesLayer = el("div", "wm-nodes-layer");
  const selectedNode =
    state.nodes.find((node) => node.id === selectedZoneId) ??
    state.nodes.find((node) => node.isCurrent) ??
    state.nodes[0];
  const currentNode =
    state.nodes.find((node) => node.isCurrent) ?? selectedNode;

  for (const node of state.nodes) {
    const isSelected = selectedNode?.id === node.id;
    const linkedQuests = questLinksByZoneId.get(node.id) ?? [];
    const classes = [
      "wm-node",
      node.isCurrent ? "wm-node-current" : "",
      isSelected ? "wm-node-selected" : "",
      !node.unlocked ? "wm-node-locked" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const btn = el("button", classes);
    btn.type = "button";
    btn.style.left = `${(node.x * MAP_WORLD_W).toFixed(1)}px`;
    btn.style.top = `${(node.y * MAP_WORLD_H).toFixed(1)}px`;
    btn.setAttribute("aria-label", `${node.name} (${getNodeStatusText(node)})`);
    btn.onclick = () => {
      if (movedPastThreshold) {
        movedPastThreshold = false;
        return;
      }
      callbacks.onSelectNode(node.id);
    };
    btn.addEventListener("mouseenter", () => {
      if (!isDragging) showNodeTooltip(node, btn);
    });
    btn.addEventListener("mouseleave", hideNodeTooltip);
    btn.addEventListener("focus", () => showNodeTooltip(node, btn));
    btn.addEventListener("blur", hideNodeTooltip);

    const isFriendlyTown = node.isTown && !node.isHostileTown;
    const sealClasses = [
      "wm-seal",
      !node.unlocked
        ? "wm-seal-locked"
        : isFriendlyTown
          ? "wm-seal-town"
          : node.cleared
            ? "wm-seal-cleared"
            : "wm-seal-hostile",
    ].join(" ");
    const seal = el("span", sealClasses);
    seal.appendChild(
      !node.unlocked
        ? createLockSvg()
        : isFriendlyTown
          ? createTownEmblemSvg()
          : createSealEmblemSvg(node.cleared)
    );

    if (linkedQuests.length > 0 && node.unlocked) {
      const questPip = el("span", "wm-node-quest-pip", "!");
      questPip.setAttribute("aria-hidden", "true");
      seal.appendChild(questPip);
    }

    const plaque = el("span", "wm-node-plaque");
    plaque.appendChild(el("span", "wm-node-name", node.name));
    const metaTone = !node.unlocked
      ? "wm-meta-locked"
      : isFriendlyTown
        ? "wm-meta-town"
        : node.cleared
          ? "wm-meta-cleared"
          : "wm-meta-hostile";
    plaque.appendChild(el("span", `wm-node-meta ${metaTone}`, getNodeStatusText(node)));

    btn.append(seal, plaque);
    nodesLayer.appendChild(btn);
  }

  mapWorld.appendChild(nodesLayer);
  viewport.appendChild(mapWorld);
  stage.appendChild(viewport);

  // Top-left banner: Region title + Current Zone · Day N
  const banner = el("div", "wm-top-banner");
  banner.appendChild(el("span", "wm-top-banner-region", state.regionName));
  banner.appendChild(
    el("span", "wm-top-banner-text", `${state.currentZoneName} · Day ${state.day}`)
  );
  stage.appendChild(banner);

  // Top-right HUD cluster: Status legend + Zoom controls
  const topRight = el("div", "wm-top-right");

  const legend = el("div", "wm-legend");
  const safeItem = el("span", "wm-legend-item");
  safeItem.appendChild(el("span", "wm-legend-dot wm-dot-cleared"));
  safeItem.appendChild(el("span", undefined, "Town / Cleared"));

  const sep0 = el("span", "wm-legend-sep", "·");

  const hostileItem = el("span", "wm-legend-item");
  hostileItem.appendChild(el("span", "wm-legend-dot wm-dot-hostile"));
  hostileItem.appendChild(el("span", undefined, "Hostile"));

  const sep1 = el("span", "wm-legend-sep", "·");

  const currentItem = el("span", "wm-legend-item");
  currentItem.appendChild(el("span", "wm-legend-dot wm-dot-current"));
  currentItem.appendChild(el("span", undefined, "Current"));

  legend.append(safeItem, sep0, hostileItem, sep1, currentItem);

  const zoomControls = el("div", "wm-zoom-controls");
  const zoomOutBtn = el("button", "wm-zoom-btn", "−");
  zoomOutBtn.type = "button";
  zoomOutBtn.setAttribute("aria-label", "Zoom out map");
  zoomOutBtn.onclick = () => {
    const rect = viewport.getBoundingClientRect();
    zoomAroundPoint(persistedViewport.zoom - ZOOM_STEP, rect.width * 0.5, rect.height * 0.5);
  };

  const zoomInBtn = el("button", "wm-zoom-btn", "+");
  zoomInBtn.type = "button";
  zoomInBtn.setAttribute("aria-label", "Zoom in map");
  zoomInBtn.onclick = () => {
    const rect = viewport.getBoundingClientRect();
    zoomAroundPoint(persistedViewport.zoom + ZOOM_STEP, rect.width * 0.5, rect.height * 0.5);
  };

  const resetBtn = el("button", "wm-zoom-btn wm-zoom-reset", "Reset");
  resetBtn.type = "button";
  resetBtn.setAttribute("aria-label", "Reset map view");
  resetBtn.onclick = () => {
    hideNodeTooltip();
    focusNodeInViewport(currentNode);
  };

  zoomControls.append(zoomOutBtn, zoomReadout, zoomInBtn, resetBtn);
  topRight.append(legend, zoomControls);
  stage.appendChild(topRight);

  stage.appendChild(hoverTooltip);

  // Bottom selected-node card & Travel / Trade / Return controls
  if (selectedNode) {
    const card = el("div", "wm-info-card");
    const infoLeft = el("div", "wm-info-left");

    const metaRow = el("div", "wm-info-meta-row");
    metaRow.appendChild(el("span", "wm-info-region", selectedNode.regionLabel));
    const selectedIsFriendlyTown =
      selectedNode.isTown && !selectedNode.isHostileTown;
    const badgeClass = !selectedNode.unlocked
      ? "wm-status-badge wm-badge-locked"
      : selectedIsFriendlyTown
        ? "wm-status-badge wm-badge-town"
        : selectedNode.cleared
          ? "wm-status-badge wm-badge-cleared"
          : "wm-status-badge wm-badge-hostile";
    metaRow.appendChild(el("span", badgeClass, getNodeStatusText(selectedNode)));

    if (selectedNode.isTown && selectedNode.unlocked) {
      metaRow.appendChild(
        el(
          "span",
          `wm-status-badge ${selectedNode.isHostileTown ? "wm-badge-hostile" : "wm-badge-town"}`,
          selectedNode.isHostileTown ? "Town · Hostile" : "Hub Town · Auto-Rest"
        )
      );
    } else if (selectedNode.cleared && selectedNode.unlocked) {
      metaRow.appendChild(el("span", "wm-status-badge wm-badge-cleared", "Zone Cleared"));
    }
    if (selectedNode.isVictoryZone && selectedNode.unlocked) {
      metaRow.appendChild(el("span", "wm-status-badge wm-badge-finale", "Chapter Finale"));
    }
    const selectedFactionBadge = createFactionControlBadge(
      selectedNode.controllingFactionId,
      factionCatalog
    );
    if (selectedFactionBadge) {
      metaRow.appendChild(selectedFactionBadge);
    }

    infoLeft.appendChild(metaRow);
    infoLeft.appendChild(el("h3", "wm-info-title", selectedNode.name));
    infoLeft.appendChild(el("p", "wm-info-desc", selectedNode.description));

    const selectedQuests = questLinksByZoneId.get(selectedNode.id) ?? [];
    if (selectedQuests.length > 0) {
      const questList = el("div", "wm-info-quests");
      for (const q of selectedQuests.slice(0, 2)) {
        const qLine = el("div", "wm-info-quest-item");
        qLine.appendChild(
          el("span", q.isMain ? "wm-quest-diamond wm-quest-main" : "wm-quest-diamond", "◆")
        );
        qLine.appendChild(el("span", "wm-info-quest-text", `${q.title}: ${q.objectiveText}`));
        questList.appendChild(qLine);
      }
      infoLeft.appendChild(questList);
    }

    const noteText =
      !state.canTravel && state.travelBlockedReason
        ? state.travelBlockedReason
        : !selectedNode.unlocked
          ? (selectedNode.lockReason ?? "Clear the previous zone to unlock this location.")
          : selectedNode.isCurrent
            ? "Your party is currently encamped here. Drag map to pan or scroll to zoom."
            : `Travel takes 1 day (Day ${state.day} → Day ${state.day + 1}) and restores HP & available Soul-Breath.`;
    infoLeft.appendChild(el("div", "wm-info-note", noteText));

    const actions = el("div", "wm-info-actions");
    const travelBtn = el("button", "wm-btn wm-btn-travel", "Travel");
    travelBtn.type = "button";
    const canTravelToNode =
      state.canTravel && selectedNode.unlocked && !selectedNode.isCurrent;
    travelBtn.disabled = !canTravelToNode;
    travelBtn.onclick = () => callbacks.onTravel(selectedNode.id);

    const tradeBtn = el("button", "wm-btn wm-btn-trade", "Camp Supply / Trade");
    tradeBtn.type = "button";
    tradeBtn.disabled = !state.canTravel;
    tradeBtn.onclick = callbacks.onOpenTrade;

    const returnBtn = el("button", "wm-btn wm-btn-return", "Return (Esc)");
    returnBtn.type = "button";
    returnBtn.onclick = callbacks.onClose;

    actions.append(travelBtn, tradeBtn, returnBtn);
    card.append(infoLeft, actions);
    stage.appendChild(card);
  }

  backdrop.appendChild(stage);
  container.appendChild(backdrop);

  const syncInitialTransform = (): void => {
    if (!viewport.isConnected) return;
    if (!persistedViewport.initialized) {
      focusNodeInViewport(currentNode);
    } else {
      applyTransform();
    }
  };

  syncInitialTransform();
  window.requestAnimationFrame(syncInitialTransform);
}

export function renderChapterVictoryModal(
  container: HTMLElement,
  view: ChapterVictoryView,
  callbacks: ChapterVictoryCallbacks
): void {
  const backdrop = el("div", "modal-backdrop wm-victory-backdrop");
  backdrop.setAttribute("role", "dialog");
  backdrop.setAttribute("aria-modal", "true");
  backdrop.setAttribute("aria-label", "Chapter 1 Victory");

  const modal = el("div", "modal crpg-frame wm-victory-modal");
  modal.appendChild(el("div", "title-crest", "✦  ✦  ✦"));
  modal.appendChild(el("h2", "modal-title wm-victory-title", "Chapter 1 Victory"));
  modal.appendChild(
    el(
      "p",
      "modal-text wm-victory-text",
      `Gate-Captain Varek lies fallen before the moat bridge. As the iron portcullis groans upward, cold frontier wind sweeps through the Freedom Gate—${view.characterName} and every surviving construct step beyond The Ashen Marches.`
    )
  );

  const statsGrid = el("div", "wm-victory-stats");
  const statPairs: readonly [string, string][] = [
    ["Hero", `${view.characterName} (${view.className})`],
    ["Days Elapsed", `Day ${view.day}`],
    ["Zones Cleared", `${view.zonesCleared} / ${view.totalZones}`],
    ["Corruption", `${view.corruption} / 100`],
    ["Bound Constructs", String(view.boundConstructCount)],
  ];
  for (const [label, value] of statPairs) {
    const cell = el("div", "wm-victory-stat");
    cell.appendChild(el("span", "wm-victory-stat-label", label));
    cell.appendChild(el("span", "wm-victory-stat-value", value));
    statsGrid.appendChild(cell);
  }
  modal.appendChild(statsGrid);

  const actions = el("div", "wm-victory-actions");
  const mapBtn = el(
    "button",
    "crpg-btn title-primary-btn",
    "Keep Exploring (World Map)"
  );
  mapBtn.type = "button";
  mapBtn.onclick = callbacks.onOpenWorldMap;

  const newGameBtn = el("button", "crpg-btn", "New Game");
  newGameBtn.type = "button";
  newGameBtn.onclick = callbacks.onNewGame;

  actions.append(mapBtn, newGameBtn);
  modal.appendChild(actions);

  backdrop.appendChild(modal);
  container.appendChild(backdrop);
}

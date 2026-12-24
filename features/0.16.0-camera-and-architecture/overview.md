# 0.16.0 — 360° Camera & Zoom Overhaul + Core Architecture & Save Hardening

## Initial Vibe
Eliminate camera zoom lockups and endless downward scroll drift with a rock-solid 360° omnidirectional pan/zoom camera controller, while splitting the monolithic `src/core/session.ts` into focused domain modules, hardening save loading with full Zod schema validation, unifying world-map unlock rules, and cleaning up hardcoded zone log strings.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Robust 360° Omnidirectional Pan & Zoom Camera (`src/render/camera.ts`, `src/render/canvasRenderer.ts`, `src/main.ts`, `src/ui/hud.ts`)
- **Pure Camera Math Module (`src/render/camera.ts`):** Extract camera state and math (`clampZoom`, `normalizeWheelDelta`, `zoomCameraAtScreenPoint`, `panCamera`, `clampCameraToBounds`, `centerCameraOnWorldPoint`) into a pure, DOM-free module so it is deterministic and unit-testable.
- **Fix Stuck Zoom & Downward Drift:**
  - Attach the canvas `wheel` listener with `{ passive: false }` and call `e.preventDefault()` so the browser never hijacks zoom or scrolls the page.
  - Normalize `WheelEvent.deltaMode` (`DOM_DELTA_LINE` and `DOM_DELTA_PAGE` converted to pixels) and clamp per-event delta steps so high-resolution trackpads and stepped mouse wheels both zoom smoothly in and out without overshooting or locking.
  - Anchor zoom strictly to the cursor's position inside `canvas.getBoundingClientRect()` (compute world point before zoom, clamp zoom strictly to `[0.65, 2.0]`, solve exact new camera offset so that world point stays pinned under the cursor—zero vertical or downward drift).
  - Support trackpad pinch (`e.ctrlKey || e.metaKey`) cleanly for zoom, and ensure normal mouse wheel zooms smoothly in/out without getting stuck at either bound.
- **360° Omnidirectional Panning & Stuck-State Guards:**
  - Smooth 360° drag-to-pan (left-click drag past a small pixel deadzone so normal clicks still move/attack/interact, plus right-click or middle-click drag) and smooth `WASD` / Arrow key panning (suppressed when any modal or text input is open).
  - Release active drag state reliably on `pointerup`, `pointercancel`, `window.blur`, and `document.visibilitychange` so panning can never get stuck or drift continuously when leaving the canvas/window.
- **Strict World-Bounds Clamping & Escape Hatches:**
  - Compute the active zone's projected isometric bounding box and clamp camera offsets strictly within those bounds (+ a modest visual margin) so the viewport can never drift endlessly off-map.
  - Keep `C` (and minimap `Center [C]`) snapping cleanly to the active actor and resetting zoom to `1.0x`, and add compact `-`, `100%`, and `+` zoom buttons in the minimap header (zero `innerHTML`) for trackpad/accessibility players.

### 2. Core Architecture Split (`src/core/`)
- Refactor `src/core/session.ts` into focused, pure-TypeScript domain modules while preserving **100% backward-compatible re-exports** from `src/core/session.ts` and `src/core/index.ts` (so existing imports across `src/` and `tests/` continue working seamlessly):
  - `src/core/progression.ts` — XP awards, level-ups, attribute point spending, equipment/stat bonuses, potions, loot chests, and enemy drops.
  - `src/core/quests.ts` (extend existing) — quest state evaluation (`getQuestStates`, `evaluateQuests`) and auto-reward application.
  - `src/core/trade.ts` — Gold helpers, `getMerchantStock`, `buyMerchantItem`, `sellInventoryItem`.
  - `src/core/travel.ts` — zone state transitions, `getUnlockedZoneIds`, `getZoneLockReason`, `canTravelToZone`, `travelToZone`.
  - `src/core/persistence.ts` — `serializeSession`, `deserializeSession`, Zod save schema, and legacy save migration.
- Keep `src/core/` **100% pure headless TypeScript** (zero DOM, Canvas, `window`, `localStorage`, or `AudioContext` imports). Do NOT read or modify `data/zones.json`.

### 3. Full Zod Save Schema Validation (`src/core/persistence.ts`)
- Replace shallow manual validation in `deserializeSession` with a strict Zod schema using `safeParse`.
- Validate structure, types, and invariants for save metadata, player/construct state, stats, inventory/equipment, gold, completed quests, world flags, faction standings, and per-zone persisted state.
- Preserve full **legacy save migration** (pre-0.11 through pre-0.15 saves missing newer optional fields such as `gold`, `completedQuestIds`, `equipment`, `potions`, `xp`, `level`, or `unspentAttributePoints` normalize cleanly via schema defaults).
- Reject corrupted, malformed, or type-invalid payloads cleanly with a clear error message rather than throwing uncaught exceptions or returning partially broken state.

### 4. Unified World-Map Unlock Rules & Dynamic Zone Log Strings (`data/worldMap.json`, `src/core/worldMap.ts`, `src/core/travel.ts`, `src/core/session.ts`)
- Define zone unlock prerequisites and human-readable lock reasons once in `data/worldMap.json` (validated in `src/core/worldMap.ts`) and have `getUnlockedZoneIds`, `getZoneLockReason`, and `canTravelToZone` read from that single source of truth—removing duplicated hardcoded zone-order logic while preserving legacy visited-zone unlock compatibility.
- Audit and replace any remaining zone-specific hardcoded victory/defeat Chronicle strings (such as cellar-only text appearing in later zones) with dynamic zone-aware messages using the active zone's display name.
# 0.17.0 — Custom Boss/Golem Sprites & Targeted Construct Summon Placement

## Initial Vibe
Replace the last two placeholder sprites (**Ash Golem** and **Arch-Warden Malakor**) with bespoke pixel art already committed under `public/assets/sprites/`, and give players full tactical control over where newly shaped constructs spawn instead of randomly spawning behind the player and blocking movement.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Wire Custom Sprites (`src/render/assetLoader.ts`, `src/render/sprites.ts`, `src/render/canvasRenderer.ts`, `src/ui/hud.ts`)
- Preload and wire `sprites/ash_golem.png` and `sprites/arch_warden_malakor.png` (already in `public/assets/manifest.json`).
- **Ash Golem:** Render `ash_golem.png` on the isometric canvas (boss/large scale `~72px * zoom`, flipped horizontally by facing direction) and in the Shape menu / Roster portrait instead of the silhouette fallback.
- **Arch-Warden Malakor:** Map Malakor's actor/boss ID to `arch_warden_malakor.png` (boss scale `~74px * zoom`) on the isometric canvas and in Dialogue/Inspect portraits instead of reusing `gate_captain_varek.png`.

### 2. Targeted Construct Summon Placement (`src/core/`, `src/render/canvasRenderer.ts`, `src/main.ts`, `src/ui/hud.ts`)
- **Pure Core Placement Helpers (`src/core/session.ts` or `src/core/binding.ts`, exported from `src/core/index.ts`):**
  - Add pure `getValidSummonTiles(session, range = 2)` returning all in-bounds, walkable, unoccupied tiles within `range` tiles of the player (default Chebyshev/Manhattan `<= 2`, requiring clear Line of Sight so constructs cannot be summoned through solid walls).
  - Update `shapeConstructInSession` to accept an optional `targetTile?: { x: number; y: number }`:
    - When `targetTile` is provided, validate that it is in `getValidSummonTiles(session)` (returning a clean error code if invalid/occupied/blocked) and spawn the construct at that exact coordinate.
    - When `targetTile` is omitted, preserve existing fallback auto-spawn behavior so all existing unit tests remain 100% backward-compatible.
- **Interactive Placement Mode (`src/main.ts`, `src/render/canvasRenderer.ts`, `src/ui/hud.ts`):**
  - Clicking a construct in the **Shape** menu closes the Shape menu and enters **Summon Placement Mode** (arming `pendingSummonTemplateId`) instead of instantly spawning at a random tile.
  - While in Summon Placement Mode:
    - Render a crisp **amber/gold isometric diamond grid** over every tile returned by `getValidSummonTiles(session)` (matching the teal movement / crimson attack grid style).
    - Hovering a valid tile highlights it brightly and draws a **translucent ghost preview (`globalAlpha = 0.65`)** of the construct's sprite on that tile.
    - Show a compact plain-English HUD banner/pill: `Choose spawn tile for [Construct Name] · Right-click or Esc to cancel`.
    - Left-clicking a valid tile summons the construct at that exact tile, plays the `shape` SFX, emits floating feedback, and exits placement mode.
    - Right-clicking, pressing `Esc`, or clicking an invalid tile/Cancel exits placement mode cleanly without spending Soul-Breath or AP.
- Keep `src/core/` 100% pure headless TypeScript and zero `innerHTML` / raw dice notation in `src/ui/`.
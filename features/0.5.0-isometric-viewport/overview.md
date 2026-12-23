# 0.5.0 — Isometric Viewport

## Initial Vibe
Overhaul the `src/render/` and `src/ui/` layers from `0.4.0` (while preserving all `src/core/` systems and tests) so Ashen Covenant looks and plays like a true full-screen 2D Isometric CRPG—NOT a dark-mode web dashboard.

### Visual & Layout Requirements
- **Full-Viewport Canvas (`100vw x 100vh`):** Remove the CSS sidebar cards completely. The isometric world fills the entire browser window with smooth camera follow on the player (plus WASD / arrow-key / edge panning).
- **2:1 Isometric Tilemap & Depth Sorting:** Render diamond floor tiles (cobblestone, flagstones, ash, water), extruded 3D stone walls, doorways, torches/braziers, pillars, and a glowing Forbidden Vial pedestal sorted properly back-to-front (painter's algorithm).
- **No Lettered Circles:** Build a clean procedural pixel/shaded isometric renderer (or load PNG sprites from `public/assets/` with rich layered medieval silhouettes as fallback) so the Artificer, Hound of Clay, Lantern Wisp, Ironback Boar, Veylan, and Guards look like actual tabletop/CRPG figures standing on tiles with drop shadows and facing directions.
- **Larger Multi-Room Zone + Fog of War:** Expand The Ash-Foundry Cellar into a 30x30 multi-room dungeon (holding cell, stone hall, side storeroom with a Forbidden Vial, courtyard/guard hall, and an Exit Gate tile that will later hook into the 0.6.0 World Map). Unexplored tiles are black; explored tiles out of sight are dimmed.
- **Real-Time Exploration + Seamless Turn-Based Combat:** Out of combat, clicking a walkable tile pathfinds and walks the player smoothly in real time while bound constructs follow behind. Spotting a hostile enemy—or clicking the central Peace/Combat toggle button (or pressing Space)—snaps cleanly into our existing `src/core/` AP turn-based combat.
- **Floating Medieval CRPG HUD (Wrought-Iron & Parchment Theme — Original Art Style):**
  - **Top-Left (Roster):** Stacked portrait cards for the Artificer and active constructs with vertical HP and Soul-Breath bars plus quick-select/Unbind buttons.
  - **Top-Right (Area Map):** Live mini-map reflecting Fog of War, walls, exits, NPCs, enemies, and a white camera-viewport box.
  - **Bottom-Center (Chronicle & Action Bar):** Compact scrollable combat/dialogue log docked directly above a classic RPG hotbar containing: Shape Construct menu, Factions/Journal modal, Save/Load, End Turn, and a prominent central **Peace / Combat Mode** toggle.

## Decisions (Folded in from questions.md)

### Forbidden Vial Pedestal (Geneforge Canister Style)
- Clicking or interacting with the glowing Forbidden Vial pedestal in the north side storeroom opens a **choice modal**:
  - **Drink immediately:** `+40` Max Soul-Breath (and restores `+40` current), `+25` Corruption, `-15` `crowns_vigil` reputation (no automatic locked hostility on the first hidden vial), sets a persistent world flag, logs atmospheric text, and dims/drains the pedestal prop permanently.
  - **Leave it untouched:** Closes modal and leaves the pedestal glowing so the player can return later.

### Camera, Zoom & Controls
- **Full-viewport `100vw × 100vh` Canvas 2D** with 2:1 isometric projection, smooth player-follow camera, and **mouse-wheel zoom (`0.75×` to `2.0×`, default `1.0×`)**.
- **Edge panning OFF by default** so hovering near the Top-Left Roster, Top-Right Mini-Map, or Bottom Hotbar never accidentally moves the camera.
- Manual camera panning via **WASD / Arrow keys**, **Middle-Mouse drag**, and **clicking/dragging inside the Top-Right Area Mini-Map**.
- **`C` key** snaps the camera back to follow the player.

### Fog of War & Seamless Real-Time ↔ Combat Transitions
- **Vision radius:** `VISION_RADIUS = 7` tiles with Bresenham wall line-of-sight blocking.
- **Shared vision:** Both the Artificer and all active bound constructs reveal Fog of War around themselves.
- **Tri-state FoW:** Unexplored (`0`, black), Explored out-of-sight (`1`, dimmed), Visible (`2`, fully lit). Stored cleanly on JSON-serializable session state so saves remember explored rooms.
- **Mode (`"exploration" | "combat"`):**
  - Out of combat (Peace Mode), clicking any walkable tile smoothly walks the player along a BFS path in real time while bound constructs follow behind (zero AP cost).
  - **Auto-combat trigger:** As soon as any living hostile guard enters line of sight (`<= 7` tiles + clear wall LoS) of the player or any active construct, mode snaps into `"combat"`, refreshes AP, and logs *"Hostile spotted — entering Combat Mode."*
  - **Manual toggle (`Space` or central Peace/Combat button):** Players can enter Combat Mode early anytime (e.g., to position an ambush at a doorway). Returning to Peace Mode is allowed once no living hostile enemies are in sight.

### 30×30 Multi-Room Foundry Cellar & Data Model
- Expanded `data/zones.json` `foundry_cellar` to **30×30** with:
  - Holding Cell (player start + Magister Veylan)
  - Central Stone Hall (pillars, flagstones, shallow water cistern edge)
  - Side Storeroom (glowing Forbidden Vial pedestal)
  - East Courtyard / Guard Hall (choke-point doorways, ash patches, 3 hostile guards)
  - Eastern Exit Gate (`exitTile`) ready for the `0.6.0` World Map
- Backwards-compatible optional fields on `ZoneDefinitionSchema`: `surfaces` (`cobblestone`, `flagstone`, `ash`, `water`), `props` (`brazier`, `pillar`, `vial_pedestal`, `doorway`), `facing` on units.

### Isometric Renderer & Floating Wrought-Iron / Parchment HUD
- **2:1 isometric tilemap** with painter's-algorithm depth sorting (`x + y`), extruded 3D stone walls, flickering braziers, glowing/drained vial pedestal, iron exit gate, and crisp drop shadows.
- **Procedural medieval CRPG figures (no lettered circles):** Layered shaded silhouettes for Artificer, Hound of Clay, Lantern Wisp, Ironback Boar, Magister Veylan, Iron Warden, and Vigil Arbalest with facing directions and subtle idle motion.
- **Floating HUD (zero CSS sidebar):**
  - **Top-Left Roster:** Stacked portrait cards for Artificer + active constructs with vertical HP & Soul-Breath bars, quick-select, and Unbind buttons.
  - **Top-Right Area Mini-Map:** Live `<canvas>` mini-map with FoW, walls, exit, NPCs, visible enemies, player/construct markers, and draggable white camera-viewport box.
  - **Bottom-Center Chronicle & Action Bar:** Compact scrollable log docked above hotbar: Shape Construct popover (all 3 constructs), Factions/Journal modal, Save/Load/New, End Turn, and central **Peace / Combat Mode** toggle (`Space`).
- Zero DOM/Canvas imports in `src/core/`; zero `innerHTML`; preserves strict CSP and SHA-256 CI/Pages workflows.

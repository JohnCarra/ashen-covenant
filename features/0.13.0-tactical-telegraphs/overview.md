# 0.13.0 — Tactical Range Grids, Target Previews & Tall Occlusion-Fading Walls

## Initial Vibe
Make combat positioning effortless to read before spending AP (full red/emerald isometric skill range grids + hotbar hover previews + plain-English target previews), and upgrade dungeon architecture by stacking wall tiles vertically to match actor height with automatic cutaway opacity whenever an actor walks behind them.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Pure Core Range & LoS Helper (`src/core/skills.ts`)
- Add a pure helper `getSkillRangeTiles(session, casterId, skillId)` that returns all in-bounds walkable/occupiable tiles within the skill's range from the caster, each tagged with:
  - `inRange: true`
  - `hasLineOfSight: boolean` (using the exact same LoS check that casting uses, so the visual grid never lies)
  - `isValidTarget: boolean` (e.g., hostile for offensive skills, ally/self for support skills)
- Export from `src/core/index.ts`. Zero DOM/Canvas imports in `src/core/`.

### 2. Full Isometric Range Grid & Hotbar Hover Preview (`src/render/canvasRenderer.ts`, `src/main.ts`, `src/ui/hud.ts`)
- **Armed Skill Grid:** When a skill is armed (`1`–`4` or clicked), render the full isometric diamond range grid around the active unit (matching the crisp diamond style of the teal movement grid):
  - **Offensive skills** (`melee_strike`, `cinder_bolt`, `shatter_hex`, `blight_dart`, construct attacks): **Crimson/Red** fill & border for clear-LoS tiles; **muted dark-red / dashed** tint for tiles in range but blocked by walls/pillars; **bright highlight** on valid target tiles.
  - **Support skills** (`mend_construct`, `war_ward`): **Emerald/Green** fill & border for clear-LoS tiles.
- **Hotbar Hover Preview:** Hovering over any skill button (`1`–`4`) in the HUD temporarily renders that skill's range grid on the canvas (even before clicking to arm), clearing cleanly on `mouseleave` so players can check reach prior to moving.
- **Keep Existing Movement Grid:** When no skill is armed or hovered, keep the teal movement grid behavior unchanged.

### 3. Target Damage Preview & Enemy Hover Inspect (`src/ui/hud.ts`, `src/main.ts`)
- When a skill is armed and the cursor hovers a valid target in range, show a compact floating plain-English preview pill near the cursor or top of the hotbar (e.g., `Cinder Bolt · 6–14 Dmg · 3 AP` or `Mend Construct · +18–26 HP · 3 AP`; zero raw dice notation, zero `innerHTML`).
- When hovering any hostile unit in Combat Mode (with no skill armed), show a compact enemy inspect pill (`Iron Warden · 45/45 HP · 2 Armor · 5–11 Dmg`).

### 4. Stacked Tall Walls, Floor Underlay & Actor Occlusion Fade (`src/render/canvasRenderer.ts`)
- **Floor Underlay Under Walls:** Ensure the pre-baked static floor layer draws a stone floor diamond underneath wall tiles too (eliminating black void cutouts visible beneath wall bases).
- **2-Tier Stacked Wall Height:** Render wall tiles as 2 vertical tiers using the existing wall PNG sprites—drawing the base tier and stacking a second tier shifted vertically upward by the brick-face height (e.g., ~`Math.round(wallSprite.height * 0.42 * zoom)` so the upper tier sits seamlessly over the lower wall cap without floating gaps)—bringing dungeon walls up to full actor height.
- **Automatic Occlusion Opacity Fade:** Before drawing any wall tile at `(wx, wy)`, check if any living actor (player, bound construct, NPC, or visible enemy) is positioned behind it in isometric painter's order (`ax + ay < wx + wy`, within `0 <= wx - ax <= 2` and `0 <= wy - ay <= 2` or overlapping the tall wall's screen bounding box). If occluded, draw that wall with reduced opacity (`ctx.globalAlpha = 0.35`, restoring `1.0` immediately after) so obscured actors remain clearly visible and clickable.
- Keep viewport frustum culling, offscreen static floor caching, and `Math.floor()` coordinate snapping intact so performance stays locked at 60 FPS.
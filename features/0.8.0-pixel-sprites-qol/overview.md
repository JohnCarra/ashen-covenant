# 0.8.0 — Crisp Pixel Sprites, Class Models & Combat QoL

## Initial Vibe
Upgrade unit visuals to charming, crisp retro 16x16 pixel-art sprites (RotMG / Stoneshard inspired: chunky silhouettes, 1px dark outlines, bold outlined combat popups) with **distinct visual models for each playable class**, and add two high-impact combat QoL upgrades: **`Q` / `E` party cycling** and an **Unused-AP End-Turn reminder**.

## Finalized Decisions (Locked — Ready to Implement)

### 1. Crisp 16x16 Pixel-Art Sprites (`src/render/sprites.ts`)
- Replace vector/shape figures with cached offscreen **16x16 pixel-grid sprites** rendered with `ctx.imageSmoothingEnabled = false` and crisp 1px dark outlines so silhouettes pop cleanly against isometric stone tiles.
- **Distinct Player Class Models (both on the isometric map AND in the Top-Left Roster portrait):**
  - `artificer`: Indigo hooded cloak, amber trim, glowing teal shaping staff.
  - `iron_warden`: Steel visored knight helm, crimson tabard/cloak, kite shield, broadsword.
  - `ash_hexer`: Dark hooded cowl with pale mask/horns, violet mantle, glowing arcane rune blade.
- **Upgraded Pixel-Art Sprites** for all other units: `Hound of Clay` (chunky terracotta hound with glowing eyes), `Lantern Wisp` (floating brass lantern + bright flame spirit), `Ironback Boar` (armored tusker), `Magister Veylan` (ornate crimson/gold robe & crook), `Iron Warden` guard (halberd/shield), and `Vigil Arbalest` (hooded crossbowman).
- **Punchy Combat Popups (`src/render/canvasRenderer.ts`):** Render floating damage, heal, and status text (`-14`, `+18`, `SHATTERED`, `WARDED`) with bold pixelated/thick black stroke outlines and high-contrast fill so hits feel impactful.

### 2. Party Cycling with `Q` and `E`
- Bind **`Q`** (previous friendly unit) and **`E`** (next friendly unit) to cycle through the player and active bound constructs (keep `Tab` / `Shift+Tab` working too).
- Smoothly nudge/focus the camera or highlight ring onto the newly selected unit, and suppress `Q`/`E` whenever a modal, Title Screen, or text input is active.
- Show a subtle `[Q/E]` hint on the Top-Left Roster header.

### 3. Unused-AP End-Turn Reminder (Double-Tap Guard)
- In Combat Mode, if the player clicks **End Turn** or presses **`Space`** while **any living friendly unit** (the player or any bound construct) still has `ap > 0`:
  - **First press does NOT end the turn.** Instead, it enters a 3.5-second confirmation state: shows a prominent amber banner above the hotbar listing who still has AP (e.g., `"AP remaining: Artificer (4 AP), Hound of Clay (6 AP) — press Space again to End Turn"`), pulses the **End Turn** button amber (`Confirm End [Space]`), and highlights units with remaining AP on the Roster.
  - **Second press** of `Space` or **End Turn** within 3.5 seconds immediately ends the turn.
  - Performing any action (moving, casting, attacking, shaping, or switching units with `Q`/`E`) or letting the timer expire automatically clears the confirmation state.
  - If all friendly units have `0 AP`, End Turn executes immediately on the first press.
- **Architecture:** Keep `src/core/` 100% pure TypeScript (expose a small pure helper like `getFriendlyUnitsWithRemainingAp(session)` in `src/core/session.ts` for unit testing) and zero `innerHTML` in `src/ui/`.
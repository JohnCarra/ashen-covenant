# 0.6.0 — Skills & Spells Hotbar

## Initial Vibe
Make combat feel intuitive and tactical like Geneforge by adding a data-driven **Skills & Spells system** (`data/skills.json` + headless `src/core/` logic) and a **clickable Ability Hotbar (`1`–`4`)** with crisp hover tooltips in the bottom HUD.

## Finalized Decisions (Locked — Ready to Implement)
- **Player Skills (`data/skills.json`, validated with Zod):**
  1. `melee_strike` — **Melee Strike**: Range 1, 4 AP, 0 SB, 0 cooldown. Deals `1d8+3` physical damage to 1 hostile unit.
  2. `cinder_bolt` — **Cinder Bolt**: Range 5, 4 AP, 8 SB, 0 cooldown. Requires line of sight. Deals `2d6+2` fire damage to 1 hostile unit.
  3. `mend_construct` — **Mend Construct**: Range 4, 4 AP, 10 SB, 0 cooldown. Heals self or 1 allied construct for `18` HP (clamped to `maxHp`).
  4. `shatter_hex` — **Shatter Hex**: Range 4, 5 AP, 15 SB, 2-turn cooldown. Targets any tile/unit in range; hits all hostile units within Manhattan distance `<= 1` (5-tile cross) for `1d8+2` arcane damage and applies a **Shattered** debuff (`+3` bonus damage taken from all attacks for 2 rounds).
- **Constructs:** Selecting an allied construct updates the hotbar to show its primary attack in Slot `1` (derived from `data/constructs.json`) with a working hover tooltip.
- **Soul-Breath Spending & Regen:**
  - Shaping constructs continues to *lock* Max Soul-Breath (`lockedBreath`).
  - Casting spells spends from a spendable `currentBreath` pool (capped at `maxBreath - lockedBreath`).
  - `currentBreath` regenerates `+8` at the start of each player turn in combat (clamped to `max - locked`) and automatically restores to `max - locked` out of combat (`exploration` mode).
- **Targeting & Controls:**
  - Click a hotbar slot or press `1`–`4` to arm a skill. `Esc` or right-click cancels targeting.
  - While armed, valid target tiles/units highlight on the isometric canvas (crimson for enemy attacks, emerald/gold for heals, plus a 5-tile AoE preview ring on hover for `shatter_hex`).
  - Clicking a hostile unit with no skill manually armed still defaults to Slot `1` (primary attack).
- **Hover Tooltip & Visual Effects:**
  - Hovering any skill slot displays a medieval-framed tooltip above the hotbar showing Name, AP Cost, SB Cost, Range, Cooldown, Damage/Effect summary, and a clear disabled reason if AP/SB/cooldown blocks use.
  - Add lightweight canvas spell VFX (ember projectile streak for Cinder Bolt, arcane pulse ring for Shatter Hex, green shimmer for Mend Construct) + floating damage/heal numbers.
- **Architecture:** All skill schemas, targeting/LoS checks, damage/heal/debuff math, cooldown ticking, and `currentBreath` regen live purely in `src/core/` (zero DOM/Canvas imports). Zero `innerHTML` in `src/ui/`.
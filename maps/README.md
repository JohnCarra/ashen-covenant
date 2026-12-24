# Tiled Map Sources (`maps/`)

Source maps authored in [Tiled](https://www.mapeditor.org/) (isometric, JSON `.tmj`) and converted to
`data/zones/<zoneId>.json` by `scripts/import-tiled.mjs`:

```powershell
npm run import:tiled -- maps/smugglers_alcove.tmj smugglers_alcove            # write + register
npm run import:tiled -- maps/smugglers_alcove.tmj smugglers_alcove --dry-run  # validate only
```

The importer validates against the game's Zod `ZoneDefinitionSchema`, writes UTF-8 (no BOM), and appends
the zone to `data/zones/index.json`. Re-run it after every edit — never hand-edit generated zone files.
To make a new zone reachable in-game, also add a node for it to `data/worldMap.json`.

## Map Requirements

- **Orientation:** `isometric`, fixed size (not infinite), tile layer format **CSV** (no base64/compression).
- **Map properties (optional):** `name`, `description`, `theme` (`foundry_interior` | `historic_daylight`).
- **Tileset:** exactly one tileset named `ashen_terrain` (embedded or `ashen_terrain.tsx`/`.tsj`).
  The tileset image is a placeholder — only tile IDs matter.

## `ashen_terrain` Tile Mapping

| Local ID | GID (firstgid 1) | Layer   | Meaning                   |
| -------- | ---------------- | ------- | ------------------------- |
| 0        | 1                | ground  | Plain floor (no surface)  |
| 1        | 2                | ground  | `cobblestone` surface     |
| 2        | 3                | ground  | `flagstone` surface       |
| 3        | 4                | ground  | `ash` surface             |
| 4        | 5                | ground  | `water` surface           |
| 5        | 6                | walls   | Wall (blocks movement/LoS)|
| 6        | 7                | props   | `brazier` prop            |
| 7        | 8                | props   | `pillar` prop             |
| 8        | 9                | props   | `doorway` prop            |

GID `0` (empty) is allowed on every layer. Placing a tile on the wrong layer, or any unmapped GID, fails the import.
Forbidden Vial pedestals are narrative-bound (world flags/endings) and are hand-authored, not tile-mapped.

## Object Layers

Object tile position = `floor(center / tileheight)` on both axes (Tiled's isometric object coordinates).

| Layer     | Objects                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------- |
| `spawns`  | Exactly one `player_start` and one `exit` (object class/type, or name).                              |
| `npcs`    | Name = display name. Properties: `id`, `title`, `dialogueId`.                                        |
| `chests`  | Name = label. Properties: `id`, `gold?`, `loot?` (`"itemId:2, itemId"`), `flagId?`, `label?`.        |
| `enemies` | Name = display name. Properties: `id`, `hp`, `maxHp?`, `maxAp`, `initiative?`, `armor?`, `accuracy?`, `evasion?`, `critChance?`, `critMultiplier?`, `aggroRadius?` (int >= 1), `patrolRoute?` (`"x,y;x,y"` walkable waypoints), `attackType`, `attackDamage`, `attackRange`, `attackApCost?`, `ignoresWalls?`, `attackStatusKind?` (`"acid"` \| `"stun"` \| `"snare"`), `attackStatusDuration?`, `attackStatusDamage?`, `attackStatusArmorReduction?`, `attackStatusChance?`. |
| `doors`   | Name = display name. Properties: `id`, `locked?`, `lockDifficulty?`, `linkedLeverId?`, `keyItemId?`, `isOpen?`. |
| `levers`  | Name = display name. Properties: `id`, `targetDoorId`, `pulled?`.                                    |
| `traps`   | Name = display name. Properties: `id`, `armed?`, `detected?`, `disarmDifficulty?`, `detectDifficulty?`, `damage?`, `effect?` (`"burn"` \| `"poison"` \| `"snare"` \| `"blast"`). |
| `forges`  | Name = display name. Properties: `id` (usable anvil/forge tile for Peace-mode crafting).             |

Unknown layers or properties, missing spawns, out-of-bounds objects, entities or patrol waypoints on walls, invalid lever/door links,
and duplicate IDs are rejected with descriptive errors. `tests/zoneIntegrity.test.ts` additionally runs an
unlock-aware BFS flood-fill over every zone to guarantee all levers, doors, forges, NPCs, chests, enemies, and the exit
are reachable from the player spawn.

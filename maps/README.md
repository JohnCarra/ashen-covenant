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
- **Map properties (optional):** `name`, `description`, `theme` (`foundry_interior` | `historic_daylight`), `isTown` (`bool`), `lighting` (`dungeon` | `daylight` | `twilight`).
- **Tileset:** exactly one tileset named `ashen_terrain` (embedded or `ashen_terrain.tsx`/`.tsj`).
  The tileset image is a placeholder — only tile IDs matter.

## `ashen_terrain` Tile Mapping

| Local ID | GID (firstgid 1) | Layer   | Meaning                                     |
| -------- | ---------------- | ------- | ------------------------------------------- |
| 0        | 1                | ground  | Plain floor (no surface)                    |
| 1        | 2                | ground  | `cobblestone` surface                       |
| 2        | 3                | ground  | `flagstone` surface                         |
| 3        | 4                | ground  | `ash` surface                               |
| 4        | 5                | ground  | `water` surface                             |
| 5        | 6                | walls   | Wall (blocks movement/LoS)                  |
| 6        | 7                | props   | `brazier` prop                              |
| 7        | 8                | props   | `pillar` prop                               |
| 8        | 9                | props   | `doorway` prop                              |
| 9        | 10               | ground  | `grass` surface (daylight/outlands)         |
| 10       | 11               | ground  | `dirt_road` surface (daylight/outlands)     |
| 11       | 12               | walls   | `ruined_wall` (blocks movement/LoS + style) |
| 12       | 13               | walls   | `timber_wall` (blocks movement/LoS + style) |
| 13       | 14               | props   | `ash_tree` blocking prop                    |
| 14       | 15               | props   | `boulder` blocking prop                     |
| 15       | 16               | props   | `market_stall` blocking prop                |
| 16       | 17               | props   | `bonfire` blocking prop                     |
| 17       | 18               | props   | `supply_crates` blocking prop               |
| 18       | 19               | props   | `town_gate` decorative gateway prop         |

GID `0` (empty) is allowed on every layer. Placing a tile on the wrong layer, or any unmapped GID, fails the import.
Forbidden Vial pedestals are narrative-bound (world flags/endings) and are hand-authored, not tile-mapped.

## Object Layers

Object tile position = `floor(center / tileheight)` on both axes (Tiled's isometric object coordinates).

| Layer     | Objects                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------- |
| `spawns`  | Exactly one `player_start`, one `exit` (optional if `exits` layer is present), and any number of named `spawn` objects (property `id` or object name). |
| `exits`   | Name = display name. Properties: `id`, `targetZoneId`, `targetSpawnId?`, `requiresFlag?`.            |
| `npcs`    | Name = display name. Properties: `id`, `title`, `dialogueId`, `role?` (`"blacksmith"` \| `"merchant"` \| `"trainer"` \| `"guard"` \| `"envoy"` \| `"townsfolk"` \| `"elder"`), `spriteId?`, `townRoutine?` (`"x,y;x,y"` walkable waypoints), `pauseTurns?` (int >= 0, requires `townRoutine`), `wanderRadius?` (int >= 0), `barks?` (`"Line 1\|Line 2"` pipe-separated ambient lines), `trainerSkills?` (JSON array of `{ skillId, label, description, costPerRank, maxRank }`). |
| `chests`  | Name = label. Properties: `id`, `gold?`, `loot?` (`"itemId:2, itemId"`), `flagId?`, `label?`, `isOwned?` (`bool`), `ownerFaction?`. |
| `enemies` | Name = display name. Properties: `id`, `hp`, `maxHp?`, `maxAp`, `initiative?`, `armor?`, `accuracy?`, `evasion?`, `critChance?`, `critMultiplier?`, `aggroRadius?` (int >= 1), `patrolRoute?` (`"x,y;x,y"` walkable waypoints), `attackType`, `attackDamage`, `attackRange`, `attackApCost?`, `ignoresWalls?`, `attackStatusKind?` (`"acid"` \| `"stun"` \| `"snare"`), `attackStatusDuration?`, `attackStatusDamage?`, `attackStatusArmorReduction?`, `attackStatusChance?`. |
| `doors`   | Name = display name. Properties: `id`, `locked?`, `lockDifficulty?`, `linkedLeverId?`, `keyItemId?`, `isOpen?`. |
| `levers`  | Name = display name. Properties: `id`, `targetDoorId`, `pulled?`.                                    |
| `traps`   | Name = display name. Properties: `id`, `armed?`, `detected?`, `disarmDifficulty?`, `detectDifficulty?`, `damage?`, `effect?` (`"burn"` \| `"poison"` \| `"snare"` \| `"blast"`). |
| `forges`  | Name = display name. Properties: `id` (usable anvil/forge tile for Peace-mode crafting).             |

Unknown layers or properties, missing spawns, out-of-bounds objects, entities or patrol waypoints on walls, invalid lever/door links,
and duplicate IDs are rejected with descriptive errors. `tests/zoneIntegrity.test.ts` additionally runs an
unlock-aware BFS flood-fill over every zone to guarantee all levers, doors, forges, NPCs, chests, enemies, and the exit
are reachable from the player spawn.

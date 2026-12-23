# Open Questions — 0.5.0-isometric-viewport

*Agent: Append all implementation questions here. Do not ask them in chat.*
*User: Write answers directly below each question, then tell the agent to fold them in.*

## Round 1

1. **Forbidden Vial Pedestal Interaction:**
   When you walk up to / click the glowing Forbidden Vial pedestal in the side storeroom, should it open a **choice modal** (drink immediately for `+40` Max Soul-Breath, `+25` Corruption, and locked `crowns_vigil` hostility — or leave it), OR store a usable vial flag/charge for later?
   **Answer 1:**
Open a **choice modal** right at the pedestal (classic Geneforge canister style):
- **Drink immediately:** Grants `+40` Max Soul-Breath, `+25` Corruption, `-15` Crown's Vigil reputation (let high total Corruption or later faction choices trigger full hostility rather than hard-locking them on the very first hidden vial), sets a world flag, logs atmospheric flavor text, and marks the pedestal as drained/dimmed.
- **Leave it untouched:** Closes the modal and leaves the pedestal glowing so the player can always walk back and drink it later.
*(No inventory item needed for this feature.)*

2. **Camera Zoom & Edge Panning:**
   - Do you want mouse-wheel zoom (e.g., `0.75×`–`2.0×`)?
   - For **edge panning**, should it be **disabled near HUD corners / gentle** (or **off by default**, toggled with a key/button) so reaching the Top-Left Roster, Top-Right Mini-Map, or Bottom Hotbar doesn't accidentally drag the camera?
**Answer 2:**
- **Mouse-wheel zoom:** Yes, support `0.75×` to `2.0×` (default `1.0×`).
- **Edge panning:** **Off by default** so mousing over the Top-Left Roster, Top-Right Mini-Map, or Bottom Hotbar never accidentally drags the camera. Instead, default to **camera follow on the player**, allow manual panning with **WASD / Arrow keys**, **Middle-Mouse drag**, or **clicking/dragging inside the Top-Right Mini-Map**, and add a **`C` key** shortcut to snap the camera back to the player.
3. **Fog of War Vision & Combat Trigger:**
   Is a **7-tile** sight radius (blocked by walls for realistic dungeon exploration) good for Fog of War? And when you spot a living hostile guard within sight, should it **auto-snap into turn-based combat** right away (with a log message), or stay in Peace mode until you attack or press Space / the Combat toggle?
**Answer 3:**
- **Sight radius:** Yes, **7 tiles** with wall/door line-of-sight blocking is ideal. Also let the player's active constructs share vision so they reveal Fog of War around themselves too.
- **Combat trigger:** **Auto-snap into turn-based combat** as soon as a living hostile guard enters line of sight (with a clear Chronicle message like *"Hostile spotted — entering Combat Mode."*). Keep **Space** / the central Peace-Combat toggle working so the player can manually enter Combat Mode early to set up an ambush before opening a door, and allow returning to Peace Mode once no hostile enemies are in sight/aggroed.
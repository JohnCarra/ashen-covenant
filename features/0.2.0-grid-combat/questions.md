# Open Questions — 0.2.0-grid-combat

*Agent: Append all implementation questions here. Do not ask them in chat.*
*User: Write answers directly below each question, then tell the agent to fold them in.*

## Round 1

1. **Grid Movement & Diagonal Corner Rules:**
   Should units move on **4-directional** (orthogonal only, Manhattan distance) or **8-directional** (diagonals allowed)? Note: 4-directional makes a single `ironback_boar` cleanly block a 1-tile doorway; if 8-directional, should walls block diagonal corner-cutting?
    Answer: I think 4 directional is easier to understand. if I block the door im blocking it you have to take m eout or something to get around me.
2. **Attack AP Cost & Remaining AP (Geneforge AP is 5–7 in `data/constructs.json`):**
   Look at the existing AP values (`ironback_boar`: 5, `clay_hound`: 6, `lantern_wisp`: 7). Should each attack cost a fixed AP (e.g., `4` AP, leaving room to step 1–3 tiles and still attack — configurable per unit later), OR should attacking work like Geneforge (fixed e.g. `5` AP, or consumes remaining AP to end that unit's action)? And does moving 1 tile cost `1` AP?
   Answer: I think it should be a fixed amount if I have 5 AP and use all 5 AP on an attack im done for my turn.

3. **Turn Order:**
   Should turn order be **side-based** (player + bound constructs act in any order during the player turn, then all enemies act) or **individual initiative queue** (one unit acts at a time, sorted by AP/initiative)?
    Answer: I think side based should be the way to go and whatever side has the advnagate stat wise can go first but we must ensure player side will have times hwere it is the advantage side not just let an AI team start beacuse its stats read differently. 
4. **Line of Sight (LoS) for Ranged Attacks:**
   Should ranged attacks (e.g., `lantern_wisp`, range 5) require clear Line of Sight blocked by walls/obstacles? Should other units block LoS, or only walls?
    Answer: I think it depends on the attack type if it sphysical and hits a wall and that wall cant be destroyed then its stopped right same for phyiscal magic but I think some things with magic and such can trascend physical objects to manifest and hit the intended target.
5. **Hit Resolution & Armor:**
   For 0.2.0, should attacks always hit and roll straight template damage (e.g., `1d8+2`, `2d6+4`), or include hit chance / armor mitigation / critical hits right now?
    Answer: I think hit chance armor reducuction and crits are good atleast at a basic level if balanced.
6. **Friendly Fire & Defeat Condition:**
   Should friendly fire (attacking same-faction units) be blocked by default? And does combat end in `"defeat"` as soon as the **player's** HP hits `0` (even if bound constructs are still alive), and `"victory"` when all enemies hit `0` HP?
    Answer: Not sure I think some stuff can damage right if its a wide thing but with 4 tiles a ranged unit cant hit its enemees with a melee buffer in front if I use a creation as a meat shield then I need to be able to snipe things but if I summon a massive area damage and my guys get in cross fire they get hit it should be realsitic to where I know this will hit the entire area so move my guys out and open it to do a AOE hit if that makes sense.
# Open Questions — 0.3.0-dialogue-factions

*Agent: Append all implementation questions here. Do not ask them in chat.*
*User: Write answers directly below each question, then tell the agent to fold them in.*

## Round 1

1. **Reputation Scale & Standing Tiers:**
   What numeric range should faction reputation use (e.g., `-100` to `+100`, starting at `0`), and do you want named standing tiers (e.g., `hostile` ≤ `-50`, `unfriendly` ≤ `-20`, `neutral` `-19..19`, `friendly` ≥ `20`, `allied` ≥ `50`)?
   Answer: yeah startat 0 unless something has to be negative right like agro NPCS or something like that. Yeah hostile unfriendly neutral friendly and allied is good.
2. **Rival Faction Spillover vs. Explicit Deltas:**
   When a dialogue choice boosts one faction (e.g., `+20` Crown's Vigil), should `data/factions.json` automatically apply a rivalry penalty to opposing factions, OR should each dialogue choice explicitly list every faction delta it applies?
   Answer: yeah if I join one and one hates it then yeah take a hit.
3. **Unmet Choice Requirements (Hidden vs. Locked):**
   When a choice fails a condition (e.g., Persuasion too low, corruption too high, missing flag), should the evaluator **hide** it from available choices, or **include it flagged as unavailable** with a reason (or support a per-choice `hideWhenLocked` override)?
   Answer: no if its for a stat just chance it so like If i want them to do something nad use persuasion I like it like witcher or other games it says persuasion then the line and if I fail it should say fail. Ideally a % to show cahnce of sucess too or likely very likely unlikely etc. 
4. **Hostility & Corruption Behavior:**
   - Once a faction becomes hostile (by dropping to the `hostile` threshold or via a dialogue effect), should it stay hostile even if reputation ticks back up slightly until explicitly cleared?
   - For Forbidden Vial corruption, is a clamped integer (`0..100`, starting at `0`) sufficient for locking/unlocking choices and ending flags in 0.3.0?
   Answer: it should be hostile until it hits a threshold right if im -75 but I getback up to -25 and havent attacked anyone first in that session they maybe dont auto attack butsay -50 and above they do whtever is best practice.
5. **Condition Complexity:**
   Is a flat AND-list of conditions (checking `skills`, `corruption`, `reputation`, `flags`, and `hostile`) enough for 0.3.0, or do you need nested `any` (OR) / `not` groups right away?
   Answer: i think flat is easiest for now whatever is best practices tob uild upon later.
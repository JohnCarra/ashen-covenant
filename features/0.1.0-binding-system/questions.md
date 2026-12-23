# Open Questions — 0.1.0-binding-system

*Agent: Append all implementation questions here. Do not ask them in chat.*
*User: Write answers directly below each question, then tell the agent to fold them in.*

## Round 1

1. **Soul-Breath pool model (reserved-only vs. also spendable):**
   In 0.1.0, should available Soul-Breath be strictly derived (`maxSoulBreath - reservedSoulBreath`), or should state also track a separate spendable `currentSoulBreath` (like Geneforge 5 Essence, where active constructs lower the usable cap and spells temporarily spend from the remaining pool)?
   - *Options:* (a) Derived-only (`available = max - reserved`), or (b) Track both `reservedSoulBreath` and spendable `currentSoulBreath` (with spend/restore helpers now). 
   Answer: Option A? I think what I am looking for is my max energy is say 200 and creating something takes away 40 so now I am 160 as its binded right?

2. **Starting `maxSoulBreath` & numeric bounds:**
   What is the default starting `maxSoulBreath` (e.g., `100`)? Must `maxSoulBreath` and `bindingCost` be non-negative integers, and is a `0`-cost construct allowed or must `bindingCost` be strictly `> 0`?
   Answer: I think 100 is fair simple system to scale from rather than 1000 or higher. The idea is not to be able to go negative you go to 0 and you are done or even say 10 if you cant do anything you didnt balance stuff right so thats your fault it should never go below 0 as 0 energy means I cannot really do anything in combat.

3. **Reducing `maxSoulBreath` below reserved:**
   If a future effect lowers `maxSoulBreath` below the currently locked `reservedSoulBreath`, how should `setMaxSoulBreath` (or equivalent) handle it?
   - *Options:* (a) Reject with an error, (b) Allow it and clamp reported `availableSoulBreath` to `0` (keeping constructs alive and tracking the deficit internally), or (c) Allow negative `availableSoulBreath` directly, or (d) Auto-unbind constructs until within budget.
   Answer: 0 is the absolute floor I do not want to go into negative numbers so we are going to be at 0 for all scenarios if I have 10 and someone hits me with something to take my energy im down to 0 and any regen has to go up from 0. 
4. **Cost & cap modifiers:**
   Should `bindingCost` and `maxSoulBreath` be flat values in 0.1.0 (reading directly from `data/constructs.json`), or should we include modifier parameters/hooks now (e.g., Shaping skill discounts, Forbidden Vial penalties, faction bonuses)?
   Answer: I think we can maybe incude some class discounts right certain people have less cost to do the same skills I dont think we should peneazlie anyone jsut yet as a balancing mechanic righ a knight melee class shouldnt be worse to make something that costs 20 points but  awizard via education and stuf should in theory do it something like 50% more efficienctly as their time equipment or wahtever scales it up.
5. **Active construct count cap & duplicates:**
   Is available Soul-Breath the sole limit on summoning, or should there also be a hard cap on total active constructs (e.g., max 7)? Can the player bind multiple copies of the same construct template (e.g., two `clay_hound`s)?
   Answer: Soul breath should be what you can build right so if I have a wizard type of class that has insane 1000 energy or wahtever and each one costs 10 I can summon them right but I understand maybe 10 10 values dont equate to the quality of 10 100 values and I guess a cap would be space dependent I think as a person no more then 10 for now is good thats a huge swarm 
6. **Tier / tag / prerequisite gating:**
   For 0.1.0, can any construct in `data/constructs.json` be bound as long as the player can afford it, or should `tier` (e.g., `ironback_boar` is tier 2) or `tags` enforce any restrictions now?
   Answer: I think its a tier thing and learned thing right as someone gets better they can summon say tier 3 4 or 5 monster or something that maybe a knight can only summon with tier 2 and my idea is certain ones can be learned a baseline level of skill but after that its class specific unless something freak crazy allows a knight to do level 5 monsters or something.
7. **Unbind vs. Death refund rules:**
   Does **Unbinding** reclaim 100% of the construct's locked Soul-Breath? Does **Death** also reclaim 100%, or should it differ (e.g., partial refund or permanent loss)? Either way, should `unbindConstruct` and `killConstruct` be separate functions so their rules/events can diverge later?
   Answer: Yes it should be a full refund so to speak if reclaimed if it dies it unlocks it but that enrgy isnt restored autoamtically right thats my thoughts.
8. **Snapshotting `lockedCost`:**
   Should each bound construct instance store the exact `lockedCost` paid at bind time (so unbind/death always refunds that exact amount even if template costs or modifiers change later)?
   Answer: well I think the limit is the limit so if it cost me 20 and I get 20 back but my max is 200 then I cant exceed 200 anyways so its a mute point it should be what we spent when we first made it and if we make it more efficinetly later say monster 1 cost 20 mosnter two cost us 15 then we get 20 for 1 and 15 for 2. long term id like the ability to beef up the creatues and make them more efficient or they gain more experience skills so to speak if we decide to spend mor energy ont hem later.
9. **Bound construct instance shape & HP boundary:**
   What fields belong on a bound construct in 0.1.0?
   - *Options:* (a) Minimal binding fields only (`instanceId`, `templateId`, `lockedCost`), or (b) Also snapshot `currentHp` / `maxHp` (and optional `name`).
   - Also: should death only be triggered explicitly (e.g., `killConstruct`), or do you want a `damageConstruct` helper that automatically triggers death/reclaim when HP hits `0`?
   Answer: only the minimunm needed to track the totals right if i have 100 energy and use 10 to make it as long as my current is 10 I can reduce my max to 90.
10. **Deterministic `instanceId` generation:**
    How should new bound construct `instanceId`s be generated so `src/core/` stays pure, deterministic, and easy to test?
    - *Options:* (a) Monotonic counter on state (e.g., `nextInstanceId: 1` → `"construct_1"`), (b) Caller-supplied `instanceId`, or (c) Something else.
   Answer: yeah deterministic is easy to test I want this to be easy to test and develop onto.
11. **Catalog loading & Zod validation:**
    Since `zod` is already installed, should we define Zod schemas to validate `data/constructs.json` and fail on duplicate template IDs? For `attack.damage` (e.g., `"1d8+2"`), should we validate strict dice notation now or leave it as a non-empty string until combat is built? And should core simulation functions accept the construct catalog as an argument (for clean unit testing of missing/custom/edge-case templates)?
   Answer: I dont want to limit what is built later so anything that is built now should be flexible as we build features out.
12. **Immutability & JSON-serializable state:**
    Confirm that all `src/core/` transitions should be pure and immutable (returning new state objects without mutating inputs) and that the state shape should be strictly plain JSON-serializable data (objects/arrays, no `Map`/`Set`/class instances) for future save/load and renderer snapshots?
   Answer: Yes if thats best practice in your expert opinion.
13. **Error handling contract:**
    When a transition fails (e.g., unknown template ID, insufficient Soul-Breath, construct instance ID not found, duplicate ID, cap reached, invalid numeric bounds), how should functions report it?
    - *Options:* (a) Discriminated union result (`{ ok: true, state, ... } | { ok: false, error: { code, message } }`) — preferred for game state transitions, or (b) Throw typed errors.
   Answer: A is best if you think so so do that.
14. **Extra helpers & module layout:**
    - Should we include an `unbindAll` helper in 0.1.0, and explicitly defer construct stat-upgrading/essence infusion to a later version?
    - Any preference on file layout under `src/core/` and `tests/` (e.g., `src/core/constructs.ts`, `src/core/binding.ts`, `src/core/index.ts`, `tests/constructs.test.ts`, `tests/binding.test.ts`)?
    Answer: whatever is best to build as we add more features is what you do.
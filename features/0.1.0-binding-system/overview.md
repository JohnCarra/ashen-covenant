# 0.1.0 — Binding System (Soul-Breath Economy)

## Initial Vibe
Capacity-locking alchemical resource economy themed as medieval **Soul-Breath**.
Every living construct (e.g., Hound of Clay, Lantern Wisp, Ironback Boar) the player shapes permanently reserves a chunk of their Max Soul-Breath until the construct dies or the player Unbinds (reclaims) it.
This feature lives purely in `src/core/` with zero UI yet, so we can prove the math works before rendering anything.

## Decisions (Folded in from questions.md)

### Soul-Breath Pool Model (Capacity-Locking)
- **Single source of truth:** State stores `maxSoulBreath`, `currentSoulBreath`, `maxBoundConstructs`, `nextInstanceId`, and `boundConstructs`.
- **Derived values (not stored):**
  - `reservedSoulBreath` = sum of `lockedCost` across all `boundConstructs`.
  - `effectiveMaxSoulBreath` = `Math.max(0, maxSoulBreath - reservedSoulBreath)`.
- **Hard floor & ceiling invariant:** `0 <= currentSoulBreath <= effectiveMaxSoulBreath` at all times. Energy **never** goes negative.
- **Defaults & bounds:** `DEFAULT_MAX_SOUL_BREATH = 100`. All Soul-Breath values and costs must be finite non-negative integers (`>= 0`). `0`-cost constructs are valid.
- **Lowering `maxSoulBreath` below reserved:** Allowed without auto-unbinding existing constructs; `effectiveMaxSoulBreath` floors at `0` and `currentSoulBreath` clamps to `[0, effectiveMaxSoulBreath]`. Regeneration must climb up from `0` (once capacity exists).

### Binding, Cost Discounts, Caps & Gating
- **Active construct cap:** `DEFAULT_MAX_BOUND_CONSTRUCTS = 10` (configurable on state). Duplicate templates are allowed (e.g., multiple `clay_hound`s) up to the cap and available Soul-Breath.
- **Efficiency discounts (no penalties yet):** `bindConstruct` accepts an optional `costDiscount` in `[0, 1]` (e.g., `0.5` for a 50% wizard efficiency discount). Negative discounts (penalties) are rejected for now. Effective cost uses `Math.ceil(baseCost * (1 - costDiscount))` so small positive costs stay positive unless discounted by `100%`.
- **Tier & learned gating (flexible hooks):** `bindConstruct` accepts optional `maxTier` and `knownTemplateIds`. When omitted, any construct in the catalog can be bound if affordable (so baseline content like `ironback_boar` works immediately). When provided, both checks are enforced.
- **Snapshotted `lockedCost`:** Each bound construct stores the exact `lockedCost` paid at bind time, so later cost/discount changes never affect existing constructs' refunds.

### Unbinding, Death & Energy Transitions
- **Minimal `BoundConstruct` shape:** `{ instanceId, templateId, lockedCost }`. HP tracking and combat damage are deferred to later features; death is triggered explicitly via `killConstruct`.
- **Deterministic IDs:** `nextInstanceId` starts at `1` on state and increments monotonically (`"construct_1"`, `"construct_2"`, ...). IDs are never reused.
- **`unbindConstruct` (player reclaims):** Removes the construct (lowering `reservedSoulBreath`) and **refunds** its `lockedCost` into `currentSoulBreath`, clamped to the new `effectiveMaxSoulBreath`.
- **`unbindAll`:** Convenience helper that unbinds all active constructs and refunds their combined `lockedCost`, clamped to the new `effectiveMaxSoulBreath`.
- **`killConstruct` (construct dies):** Separate function from `unbindConstruct` so rules/events can diverge later. Removes the construct (unlocking capacity back toward `maxSoulBreath`) **without** auto-restoring `currentSoulBreath`; energy must regenerate back up into the unlocked cap.
- **Pool helpers:**
  - `spendSoulBreath(state, amount)` — voluntary spend; fails with `INSUFFICIENT_SOUL_BREATH` if `amount > currentSoulBreath` (never goes negative).
  - `drainSoulBreath(state, amount)` — forced drain/enemy hit; subtracts and floors `currentSoulBreath` at `0`.
  - `restoreSoulBreath(state, amount)` — regeneration/restore; adds and caps `currentSoulBreath` at `effectiveMaxSoulBreath`.
  - `setMaxSoulBreath(state, newMax)` — updates `maxSoulBreath` (`>= 0` integer) and clamps `currentSoulBreath` into `[0, effectiveMaxSoulBreath]` without unbinding constructs.

### Example Flow (`maxSoulBreath = 100`)
1. Start: `reserved = 0`, `effectiveMax = 100`, `current = 100`.
2. Bind `clay_hound` (cost `25`): `reserved = 25`, `effectiveMax = 75`, `current = 75`.
3. Drain `20`: `reserved = 25`, `effectiveMax = 75`, `current = 55`.
4. **If Unbound:** `reserved = 0`, `effectiveMax = 100`, `current = 80` (`55 + 25` refunded).
5. **If Killed instead:** `reserved = 0`, `effectiveMax = 100`, `current = 55` (unlocked, not restored).

### Architecture & Best Practices
- **Catalog validation (`src/core/constructs.ts`):** Use `zod` to validate construct templates and build a `ConstructCatalog` (`Record<string, ConstructTemplate>`), rejecting duplicate template IDs and negative/non-integer `bindingCost`. Keep `attack.damage` as a flexible non-empty string until combat defines dice parsing. Core functions accept the catalog as a parameter (not a hardcoded global import).
- **Pure, immutable, JSON-serializable:** All `src/core/` functions are pure (zero DOM/Canvas/PixiJS imports, zero input mutation) and state uses only plain objects/arrays (no `Map`/`Set`/class instances).
- **Error contract:** State transitions return a discriminated union `{ ok: true, state, ... } | { ok: false, error: { code, message } }` with explicit error codes (`UNKNOWN_TEMPLATE`, `INSUFFICIENT_SOUL_BREATH`, `CONSTRUCT_CAP_REACHED`, `TIER_LOCKED`, `TEMPLATE_NOT_KNOWN`, `CONSTRUCT_NOT_FOUND`, `INVALID_AMOUNT`, `INVALID_DISCOUNT`).
- **Module layout:** `src/core/constructs.ts`, `src/core/binding.ts`, `src/core/index.ts`, `tests/constructs.test.ts`, `tests/binding.test.ts`.
- **Deferred to later versions:** Construct HP/damage/auto-death, construct stat-upgrading/experience/essence infusion, Forbidden Vial corruption modifiers, class definitions & UI.
# Todos — 0.16.0-camera-and-architecture

*Agent: Full end-to-end autonomous execution is pre-approved. Do NOT open or read `data/zones.json`. Execute all phases in order without stopping, validate after every item, check off `[x]`, commit per phase, and push the branch at the end. Do NOT merge to `main`.*

## Phase 1: Pure Camera Controller & 360° Pan/Zoom Overhaul (`src/render/`, `src/main.ts`, `src/ui/`)
- [x] Create pure `src/render/camera.ts` with cursor-anchored zoom clamping (`0.65`–`2.0`), `WheelEvent.deltaMode` normalization & delta clamping, 360° pan math, and strict isometric zone-bounds clamping
  - Validation: `npx tsc --noEmit`
- [x] Wire `src/render/camera.ts` into `src/render/canvasRenderer.ts`, `src/main.ts`, and `src/ui/hud.ts`: `{ passive: false }` wheel listener with `preventDefault()`, drag-to-pan (left-drag deadzone + right/middle drag) with `pointerup`/`pointercancel`/`blur`/`visibilitychange` release guards, `WASD`/Arrow panning (suppressed in modals/inputs), `C` center+reset, and compact `-` / `100%` / `+` minimap zoom buttons (zero `innerHTML`)
  - Validation: `npx tsc --noEmit` and `npm run build`

## Phase 2: Core Domain Split, Unified Unlock Rules & Zone-Aware Logs (`src/core/`, `data/worldMap.json`)
- [ ] Unify zone unlock prerequisites and lock reasons in `data/worldMap.json` & `src/core/worldMap.ts`, and split `src/core/session.ts` into pure domain modules (`src/core/progression.ts`, `src/core/quests.ts`, `src/core/trade.ts`, `src/core/travel.ts`) while keeping all existing exports re-exported from `src/core/session.ts` and `src/core/index.ts`
  - Validation: `npx tsc --noEmit` and `npm test`; verify zero DOM/Canvas imports in `src/core/`
- [ ] Clean up any remaining hardcoded zone-specific victory/defeat Chronicle log strings to dynamically use the active zone name
  - Validation: `npx tsc --noEmit` and `npm test`

## Phase 3: Full Zod Save Validation (`src/core/persistence.ts`)
- [ ] Extract `serializeSession` / `deserializeSession` into `src/core/persistence.ts` (re-exported from `src/core/session.ts` & `src/core/index.ts`) with full Zod `safeParse` validation covering all session fields, legacy save migration defaults (pre-0.11 through pre-0.15), and clean rejection of corrupted/malformed save payloads
  - Validation: `npx tsc --noEmit`, `npm test`, and `npm run build`

## Phase 4: Unit Tests & Push
- [ ] Add unit tests in `tests/cameraAndPersistence.test.ts` covering: cursor-anchored zoom invariance (zero drift over repeated in/out cycles), zoom clamping, `deltaMode` normalization, 360° pan bounds clamping, Zod save round-trip, corrupted payload rejection, legacy save migration defaults, unified `worldMap.json` unlock consistency, and dynamic zone victory/defeat log strings
  - Validation: `npm test`, `npx tsc --noEmit`, `npm run build` all pass cleanly
- [ ] Verify clean `git status` on `0.16.0-camera-and-architecture`, push to `origin`, and print PR link, summary, and playtest checklist. **STOP here — do NOT merge.**
  - Validation: `npm test` and `npm run build` green on final commit
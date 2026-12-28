#!/usr/bin/env python3
"""Deterministic 2D idle animation strip baker for Ashen Covenant.

Scans sliced actor PNGs under `public/assets/` (playable classes including
directional poses, constructs, enemies, bosses, and town NPCs), bakes crisp
foot-anchored 4-frame horizontal idle PNG strips into
`public/assets/sprites/anim/`, and populates `data/animations.json`.

Design constraints:
- 100% pixel-crisp integer shifts (zero bilinear blur or palette muddying).
- Grounded actors shift only the upper ~65% of their visible sprite bounding box
  down 1 pixel on exhale frames while pinning lower legs/feet to bottom-center.
- Hovering actors (`lantern_wisp`, `cinder_weaver`) apply a smooth 1-2px
  vertical float cycle across the 4 frames.
- Auto-detected bright emissive pixels (fire/orange/yellow, arcane cyan/violet,
  caustic green) receive a subtle +-12% brightness shimmer across the 4 frames.
- Fully idempotent: repeated runs produce identical strips and JSON output.
"""

from __future__ import annotations

import colorsys
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT / "public"
ASSETS_DIR = PUBLIC_DIR / "assets"
ANIM_OUT_DIR = ASSETS_DIR / "sprites" / "anim"
ANIMATIONS_JSON_PATH = ROOT / "data" / "animations.json"

FRAME_COUNT = 4
GROUNDED_DY_CYCLE = (0, 0, 1, 1)
HOVER_DY_CYCLE = (0, -1, -2, -1)
EMISSIVE_SHIMMER_SCALES = (1.0, 1.08, 1.12, 0.90)
UPPER_TORSO_RATIO = 0.65

HOVER_ACTOR_STEMS = frozenset({"lantern_wisp", "cinder_weaver", "pyre_reaver"})

# Explicit mappings from source PNG relative key (under public/assets/) to
# canonical registry entity keys, fps, and optional action-pose clips.
PLAYABLE_CLASSES = (
    {
        "entity_prefix": "artificer",
        "file_prefix": "artificer",
        "idle_fps": 6,
        "action_state": "cast",
        "action_sheet": "assets/sprites/artificer_cast.png",
        "action_fps": 10,
    },
    {
        "entity_prefix": "player_iron_warden",
        "file_prefix": "iron_warden",
        "idle_fps": 6,
        "action_state": "attack",
        "action_sheet": "assets/sprites/iron_warden_attack.png",
        "action_fps": 12,
    },
    {
        "entity_prefix": "ash_hexer",
        "file_prefix": "ash_hexer",
        "idle_fps": 6,
        "action_state": "attack",
        "action_sheet": "assets/sprites/ash_hexer_attack.png",
        "action_fps": 12,
    },
)

SPRITE_ACTOR_MAP: Dict[str, Tuple[str, float]] = {
    "clay_hound": ("clay_hound", 6.0),
    "lantern_wisp": ("lantern_wisp", 6.0),
    "ironback_boar": ("ironback_boar", 5.0),
    "ash_golem": ("ash_golem", 4.5),
    "gate_captain_varek": ("gate_captain_varek", 5.0),
    "arch_warden_malakor": ("arch_warden_malakor", 5.0),
    "guard_iron_warden": ("iron_warden", 5.5),
    "guard_vigil_arbalest": ("vigil_arbalest", 5.5),
    "magister_veylan": ("veylan", 5.0),
    "faction_guard_order": ("faction_guard_order", 5.5),
    "faction_guard_frontier": ("faction_guard_frontier", 5.5),
    "faction_guard_rebel": ("faction_guard_rebel", 5.5),
}

CREATURE_ACTOR_FPS: Dict[str, float] = {
    "obsidian_sentinel": 4.5,
    "cinder_weaver": 6.0,
    "ash_stalker": 6.0,
    "outlands_raider": 5.5,
    "bile_crawler": 6.0,
    "forge_warden_automaton": 4.5,
    "hearth_ward_mastiff": 6.0,
    "pyre_reaver": 6.0,
}

# Action-only source sprites that should never be baked into idle loops.
ACTION_ONLY_STEMS = frozenset(
    {"artificer_cast", "iron_warden_attack", "ash_hexer_attack"}
)

# Dedicated single-frame action-pose clips keyed by canonical entity_key.
# Each entry maps entity_key -> (action_state, relative_sheet_under_public, fps).
ACTOR_ACTION_CLIPS: Dict[str, Tuple[str, str, float]] = {
    "iron_warden": ("attack", "assets/sprites/guard_iron_warden_attack.png", 12.0),
    "vigil_arbalest": ("attack", "assets/sprites/guard_vigil_arbalest_attack.png", 12.0),
    "outlands_raider": ("attack", "assets/sprites/outlands_raider_attack.png", 12.0),
    "gate_captain_varek": ("attack", "assets/sprites/gate_captain_varek_attack.png", 10.0),
    "arch_warden_malakor": ("attack", "assets/sprites/arch_warden_malakor_attack.png", 10.0),
    "clay_hound": ("attack", "assets/sprites/clay_hound_attack.png", 12.0),
    "lantern_wisp": ("cast", "assets/sprites/lantern_wisp_attack.png", 10.0),
    "ironback_boar": ("attack", "assets/sprites/ironback_boar_attack.png", 12.0),
    "ash_golem": ("attack", "assets/sprites/ash_golem_attack.png", 10.0),
    "obsidian_sentinel": ("attack", "assets/sprites/obsidian_sentinel_attack.png", 10.0),
    "cinder_weaver": ("cast", "assets/sprites/cinder_weaver_attack.png", 10.0),
    "ash_stalker": ("attack", "assets/sprites/ash_stalker_attack.png", 12.0),
    "bile_crawler": ("cast", "assets/sprites/bile_crawler_attack.png", 10.0),
    "town_guard": ("attack", "assets/sprites/town_guard_attack.png", 12.0),
    "npc_guard": ("attack", "assets/sprites/town_guard_attack.png", 12.0),
    "npc_guard_captain": ("attack", "assets/sprites/town_guard_attack.png", 12.0),
    "faction_guard_order": ("attack", "assets/sprites/faction_guard_order_attack.png", 12.0),
    "faction_guard_frontier": ("attack", "assets/sprites/faction_guard_frontier_attack.png", 12.0),
    "faction_guard_rebel": ("attack", "assets/sprites/faction_guard_rebel_attack.png", 12.0),
    "forge_warden_automaton": ("attack", "assets/creatures/forge_warden_automaton_attack.png", 10.0),
    "hearth_ward_mastiff": ("attack", "assets/creatures/hearth_ward_mastiff_attack.png", 12.0),
    "pyre_reaver": ("cast", "assets/creatures/pyre_reaver_attack.png", 10.0),
}


def is_action_pose_stem(stem: str) -> bool:
    """Return True for dedicated _attack / _cast sprites that must not be baked as idle loops."""
    return (
        stem in ACTION_ONLY_STEMS
        or stem.endswith("_attack")
        or stem.endswith("_cast")
    )


@dataclass(frozen=True)
class BakeJob:
    entity_key: str
    source_path: Path
    out_filename: str
    fps: float
    hover: bool
    action_state: Optional[str] = None
    action_sheet: Optional[str] = None
    action_fps: Optional[float] = None


def is_emissive_pixel(r: int, g: int, b: int, a: int) -> bool:
    """Detect bright high-saturation fire, arcane cyan/violet, or caustic pixels."""
    if a < 180:
        return False
    h, s, v = colorsys.rgb_to_hsv(r / 255.0, g / 255.0, b / 255.0)
    deg = h * 360.0

    # High-saturation bright fire / orange / gold-yellow
    if (deg <= 54.0 or deg >= 350.0) and s >= 0.65 and v >= 0.78:
        return True
    # Bright arcane cyan / electric teal-blue
    if 160.0 <= deg <= 220.0 and s >= 0.48 and v >= 0.70:
        return True
    # Bright arcane violet / magenta
    if 260.0 <= deg <= 325.0 and s >= 0.45 and v >= 0.56:
        return True
    # Bright caustic / alchemical green
    if 80.0 <= deg <= 145.0 and s >= 0.58 and v >= 0.72:
        return True
    return False


def shimmer_rgba(
    rgba: Tuple[int, int, int, int], scale: float
) -> Tuple[int, int, int, int]:
    """Apply subtle +-12% brightness/glow shimmer to an emissive pixel."""
    r, g, b, a = rgba
    if abs(scale - 1.0) < 1e-4:
        return rgba
    if scale > 1.0:
        boost = (scale - 1.0) * 24.0
        nr = min(255, int(round(r * scale + boost)))
        ng = min(255, int(round(g * scale + boost * 0.85)))
        nb = min(255, int(round(b * scale + boost * 0.75)))
    else:
        nr = max(0, int(round(r * scale)))
        ng = max(0, int(round(g * scale)))
        nb = max(0, int(round(b * scale)))
    return (nr, ng, nb, a)


def bake_grounded_frame(
    src: Image.Image,
    split_y: int,
    dy: int,
    emissive_mask: List[List[bool]],
    shimmer_scale: float,
) -> Image.Image:
    """Shift only the upper ~65% of the visible sprite down by `dy` pixels.

    Lower legs, boots, paws, and baked shadows at `y >= split_y` remain strictly
    pinned to the bottom-center anchor so sprites breathe with zero foot wobble.
    """
    w, h = src.size
    frame = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    src_px = src.load()
    dst_px = frame.load()

    # 1. Pin lower body (feet/legs) strictly in place.
    for y in range(split_y, h):
        for x in range(w):
            px = src_px[x, y]
            if px[3] > 0:
                dst_px[x, y] = (
                    shimmer_rgba(px, shimmer_scale) if emissive_mask[y][x] else px
                )

    # 2. Shift upper torso down by `dy` pixels (pure integer copy, no resampling).
    for y in range(0, split_y):
        ny = y + dy
        if ny < 0 or ny >= h:
            continue
        for x in range(w):
            px = src_px[x, y]
            if px[3] > 0:
                dst_px[x, ny] = (
                    shimmer_rgba(px, shimmer_scale) if emissive_mask[y][x] else px
                )

    return frame


def bake_hover_frame(
    src: Image.Image,
    dy: int,
    emissive_mask: List[List[bool]],
    shimmer_scale: float,
) -> Image.Image:
    """Apply a crisp integer vertical float offset for hovering units."""
    w, h = src.size
    frame = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    src_px = src.load()
    dst_px = frame.load()

    for y in range(h):
        ny = y + dy
        if ny < 0 or ny >= h:
            continue
        for x in range(w):
            px = src_px[x, y]
            if px[3] > 0:
                dst_px[x, ny] = (
                    shimmer_rgba(px, shimmer_scale) if emissive_mask[y][x] else px
                )

    return frame


def bake_idle_strip(source_path: Path, out_path: Path, hover: bool) -> Tuple[int, int, int]:
    """Generate a 4-frame horizontal idle PNG strip and return (fw, fh, emissive_count)."""
    with Image.open(source_path) as raw:
        src = raw.convert("RGBA")

    w, h = src.size
    bbox = src.getbbox()
    if bbox is None:
        top, bottom = 0, h
    else:
        _, top, _, bottom = bbox

    visible_h = max(1, bottom - top)
    split_y = min(h - 1, max(top + 1, top + int(round(visible_h * UPPER_TORSO_RATIO))))

    src_px = src.load()
    emissive_mask: List[List[bool]] = []
    emissive_count = 0
    for y in range(h):
        row_mask: List[bool] = []
        for x in range(w):
            r, g, b, a = src_px[x, y]
            flag = is_emissive_pixel(r, g, b, a)
            if flag:
                emissive_count += 1
            row_mask.append(flag)
        emissive_mask.append(row_mask)

    strip = Image.new("RGBA", (w * FRAME_COUNT, h), (0, 0, 0, 0))

    for frame_idx in range(FRAME_COUNT):
        shimmer_scale = EMISSIVE_SHIMMER_SCALES[frame_idx]
        if hover:
            raw_dy = HOVER_DY_CYCLE[frame_idx]
            # Clamp hover offset so the sprite never clips past top/bottom edges.
            min_dy = -top
            max_dy = h - bottom
            dy = max(min_dy, min(max_dy, raw_dy))
            frame = bake_hover_frame(src, dy, emissive_mask, shimmer_scale)
        else:
            dy = GROUNDED_DY_CYCLE[frame_idx]
            frame = bake_grounded_frame(src, split_y, dy, emissive_mask, shimmer_scale)
        strip.paste(frame, (frame_idx * w, 0))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    strip.save(out_path, format="PNG", optimize=True)
    return (w, h, emissive_count)


def collect_bake_jobs() -> List[BakeJob]:
    """Discover all actor PNGs under public/assets/ in deterministic order."""
    jobs: List[BakeJob] = []
    seen_stems = set()

    # 1. Playable classes (front_left as primary key + front_right & back_left directional keys)
    for cls in PLAYABLE_CLASSES:
        entity_prefix = str(cls["entity_prefix"])
        file_prefix = str(cls["file_prefix"])
        idle_fps = float(cls["idle_fps"])
        action_state = str(cls["action_state"])
        action_sheet = str(cls["action_sheet"])
        action_fps = float(cls["action_fps"])

        directional_specs = (
            ("front_left", entity_prefix),
            ("front_right", f"{entity_prefix}_front_right"),
            ("back_left", f"{entity_prefix}_back_left"),
        )
        for pose_suffix, entity_key in directional_specs:
            stem = f"{file_prefix}_{pose_suffix}"
            src_path = ASSETS_DIR / "sprites" / f"{stem}.png"
            if not src_path.exists():
                continue
            seen_stems.add(stem)
            jobs.append(
                BakeJob(
                    entity_key=entity_key,
                    source_path=src_path,
                    out_filename=f"{stem}_idle.png",
                    fps=idle_fps,
                    hover=False,
                    action_state=action_state,
                    action_sheet=action_sheet,
                    action_fps=action_fps,
                )
            )

    # 2. Constructs, enemies, bosses, and Elder Veylan under public/assets/sprites/
    sprites_dir = ASSETS_DIR / "sprites"
    for png_path in sorted(sprites_dir.glob("*.png")):
        stem = png_path.stem
        if stem in seen_stems or is_action_pose_stem(stem):
            continue
        if stem in SPRITE_ACTOR_MAP:
            entity_key, fps = SPRITE_ACTOR_MAP[stem]
        else:
            entity_key, fps = (stem, 5.5)
        seen_stems.add(stem)
        act = ACTOR_ACTION_CLIPS.get(entity_key)
        jobs.append(
            BakeJob(
                entity_key=entity_key,
                source_path=png_path,
                out_filename=f"{stem}_idle.png",
                fps=fps,
                hover=stem in HOVER_ACTOR_STEMS,
                action_state=act[0] if act else None,
                action_sheet=act[1] if act else None,
                action_fps=act[2] if act else None,
            )
        )

    # 3. Creatures and late-game constructs under public/assets/creatures/
    creatures_dir = ASSETS_DIR / "creatures"
    for png_path in sorted(creatures_dir.glob("*.png")):
        stem = png_path.stem
        if is_action_pose_stem(stem):
            continue
        fps = CREATURE_ACTOR_FPS.get(stem, 5.5)
        act = ACTOR_ACTION_CLIPS.get(stem)
        jobs.append(
            BakeJob(
                entity_key=stem,
                source_path=png_path,
                out_filename=f"{stem}_idle.png",
                fps=fps,
                hover=stem in HOVER_ACTOR_STEMS,
                action_state=act[0] if act else None,
                action_sheet=act[1] if act else None,
                action_fps=act[2] if act else None,
            )
        )

    # 4. Town NPCs under public/assets/npcs/
    npcs_dir = ASSETS_DIR / "npcs"
    for png_path in sorted(npcs_dir.glob("*.png")):
        stem = png_path.stem
        if is_action_pose_stem(stem):
            continue
        entity_key = f"npc_{stem}"
        act = ACTOR_ACTION_CLIPS.get(entity_key)
        jobs.append(
            BakeJob(
                entity_key=entity_key,
                source_path=png_path,
                out_filename=f"npc_{stem}_idle.png",
                fps=5.0,
                hover=False,
                action_state=act[0] if act else None,
                action_sheet=act[1] if act else None,
                action_fps=act[2] if act else None,
            )
        )

    # 5. Combat-ready Town Guard alias backed by npc_guard idle + town_guard_attack pose
    guard_npc_path = npcs_dir / "guard.png"
    if guard_npc_path.exists():
        act = ACTOR_ACTION_CLIPS.get("town_guard")
        jobs.append(
            BakeJob(
                entity_key="town_guard",
                source_path=guard_npc_path,
                out_filename="npc_guard_idle.png",
                fps=5.0,
                hover=False,
                action_state=act[0] if act else None,
                action_sheet=act[1] if act else None,
                action_fps=act[2] if act else None,
            )
        )

    return jobs


def main() -> None:
    jobs = collect_bake_jobs()
    entities: Dict[str, dict] = {}
    baked_count = 0
    emissive_actors = 0

    for job in jobs:
        out_path = ANIM_OUT_DIR / job.out_filename
        fw, fh, emissive_px = bake_idle_strip(job.source_path, out_path, job.hover)
        baked_count += 1
        if emissive_px > 0:
            emissive_actors += 1

        states: Dict[str, dict] = {
            "idle": {
                "sheet": f"assets/sprites/anim/{job.out_filename}",
                "frameWidth": fw,
                "frameHeight": fh,
                "frameCount": FRAME_COUNT,
                "row": 0,
                "startCol": 0,
                "fps": int(job.fps) if job.fps.is_integer() else job.fps,
                "loop": True,
            }
        }

        if job.action_state and job.action_sheet and job.action_fps is not None:
            action_file = PUBLIC_DIR / job.action_sheet
            if action_file.exists():
                with Image.open(action_file) as act_img:
                    afw, afh = act_img.size
                states[job.action_state] = {
                    "sheet": job.action_sheet,
                    "frameWidth": afw,
                    "frameHeight": afh,
                    "frameCount": 1,
                    "row": 0,
                    "startCol": 0,
                    "fps": int(job.action_fps)
                    if job.action_fps.is_integer()
                    else job.action_fps,
                    "loop": False,
                }

        entities[job.entity_key] = {
            "anchorX": 0.5,
            "anchorY": 1,
            "states": states,
        }

    registry = {
        "version": 1,
        "entities": entities,
    }

    # Write UTF-8 without BOM with deterministic formatting
    serialized = json.dumps(registry, indent=2) + "\n"
    ANIMATIONS_JSON_PATH.write_text(serialized, encoding="utf-8", newline="\n")

    print(
        f"Baked {baked_count} 4-frame idle strips into public/assets/sprites/anim/ "
        f"({emissive_actors} with emissive shimmer) and updated data/animations.json "
        f"({len(entities)} entities)."
    )


if __name__ == "__main__":
    main()

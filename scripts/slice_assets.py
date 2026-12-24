from collections import deque
import json
from pathlib import Path
from PIL import Image

RAW_DIR = Path("raw_assets")
OUT_DIR = Path("public/assets")

# Wide enough for swords/fire without squishing; all poses of a class share one scale
CHAR_SIZE = (128, 104)
IDLE_BODY_H = 84
QUAD_SIZE = (104, 80)   # Hound of Clay & Ironback Boar
BOSS_SIZE = (128, 120)  # Gate-Captain Varek
TILE_WIDTH = 64
ICON_SIZE = (48, 48)
VFX_SIZE = (64, 64)


def find_input_file(stem: str) -> Path:
    for ext in (".png", ".webp", ".jpg", ".jpeg"):
        p = RAW_DIR / f"{stem}{ext}"
        if p.exists():
            return p
    raise FileNotFoundError(f"Missing raw_assets/{stem}.png (or .webp/.jpg)")


def ensure_transparent_bg(img: Image.Image, white_thresh: int = 240) -> Image.Image:
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    corners = [px[0, 0][3], px[w - 1, 0][3], px[0, h - 1][3], px[w - 1, h - 1][3]]
    if any(a < 20 for a in corners):
        return rgba

    visited = [[False] * w for _ in range(h)]
    q = deque()

    def is_bg(r: int, g: int, b: int, a: int) -> bool:
        return a < 20 or (r >= white_thresh and g >= white_thresh and b >= white_thresh)

    for x in range(w):
        for y in (0, h - 1):
            if is_bg(*px[x, y]):
                visited[y][x] = True
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            if not visited[y][x] and is_bg(*px[x, y]):
                visited[y][x] = True
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h and not visited[ny][nx]:
                if is_bg(*px[nx, ny]):
                    visited[ny][nx] = True
                    q.append((nx, ny))

    return rgba


def find_bands(occupancy: list[bool], expected_count: int) -> list[tuple[int, int]]:
    occupied = [i for i, v in enumerate(occupancy) if v]
    if not occupied:
        return []
    start, end = occupied[0], occupied[-1] + 1
    if expected_count <= 1:
        return [(start, end)]

    gaps: list[tuple[int, int, int]] = []
    i = start
    while i < end:
        if not occupancy[i]:
            g_start = i
            while i < end and not occupancy[i]:
                i += 1
            gaps.append((i - g_start, g_start, i))
        else:
            i += 1

    if len(gaps) < expected_count - 1:
        step = (end - start) / expected_count
        return [
            (int(start + k * step), int(start + (k + 1) * step))
            for k in range(expected_count)
        ]

    top_gaps = sorted(gaps, key=lambda g: g[0], reverse=True)[: expected_count - 1]
    cuts = sorted((g[1] + g[2]) // 2 for g in top_gaps)
    edges = [start] + cuts + [end]
    return [(edges[k], edges[k + 1]) for k in range(expected_count)]


def trim_alpha(img: Image.Image, alpha_thresh: int = 18) -> Image.Image:
    alpha = img.getchannel("A")
    mask = alpha.point(lambda a: 255 if a > alpha_thresh else 0)
    bbox = mask.getbbox()
    return img.crop(bbox) if bbox else img


def slice_grid(img: Image.Image, row_counts: list[int], alpha_thresh: int = 18) -> list[list[Image.Image]]:
    w, h = img.size
    alpha = img.getchannel("A")
    raw = alpha.tobytes()

    row_occ = [
        any(raw[y * w + x] > alpha_thresh for x in range(w))
        for y in range(h)
    ]
    row_bands = find_bands(row_occ, len(row_counts))

    result: list[list[Image.Image]] = []
    for (y0, y1), cols in zip(row_bands, row_counts):
        col_occ = [
            any(raw[y * w + x] > alpha_thresh for y in range(y0, y1))
            for x in range(w)
        ]
        col_bands = find_bands(col_occ, cols)
        row_imgs = [trim_alpha(img.crop((x0, y0, x1, y1)), alpha_thresh) for x0, x1 in col_bands]
        result.append(row_imgs)
    return result


def fit_canvas(
    img: Image.Image,
    target_w: int,
    target_h: int,
    anchor: str = "bottom",
    pad: int = 2,
    fixed_scale: float | None = None,
) -> Image.Image:
    max_w = target_w - pad * 2
    max_h = target_h - pad * 2
    scale = fixed_scale if fixed_scale is not None else min(max_w / img.width, max_h / img.height)
    new_w = max(1, round(img.width * scale))
    new_h = max(1, round(img.height * scale))
    resized = img.resize((new_w, new_h), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    dx = (target_w - new_w) // 2
    dy = (target_h - new_h - pad) if anchor == "bottom" else (target_h - new_h) // 2
    canvas.paste(resized, (dx, dy), resized)
    return canvas


def scale_by_factor(img: Image.Image, factor: float) -> Image.Image:
    new_w = max(1, round(img.width * factor))
    new_h = max(1, round(img.height * factor))
    return img.resize((new_w, new_h), Image.Resampling.LANCZOS)


def save_asset(img: Image.Image, rel_path: str, manifest: dict) -> None:
    out_path = OUT_DIR / rel_path
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "PNG")
    manifest[rel_path] = {"width": img.width, "height": img.height}
    print(f"  saved {out_path} ({img.width}x{img.height})")


def main() -> None:
    manifest: dict[str, dict[str, int]] = {}

    # 1. Playable Classes (shared row_scale per class so body height NEVER changes across poses)
    print("Slicing playable_classes...")
    classes_img = ensure_transparent_bg(Image.open(find_input_file("playable_classes")))
    class_names = [
        ["artificer_front_left", "artificer_front_right", "artificer_back_left", "artificer_cast"],
        ["iron_warden_front_left", "iron_warden_front_right", "iron_warden_back_left", "iron_warden_attack"],
        ["ash_hexer_front_left", "ash_hexer_front_right", "ash_hexer_back_left", "ash_hexer_attack"],
    ]
    class_rows = slice_grid(classes_img, [4, 4, 4])
    max_w = CHAR_SIZE[0] - 4
    max_h = CHAR_SIZE[1] - 4
    for names, imgs in zip(class_names, class_rows):
        row_scale = min(
            IDLE_BODY_H / max(spr.height for spr in imgs[:3]),
            min(max_w / spr.width for spr in imgs),
            min(max_h / spr.height for spr in imgs),
        )
        for name, spr in zip(names, imgs):
            save_asset(
                fit_canvas(spr, *CHAR_SIZE, anchor="bottom", fixed_scale=row_scale),
                f"sprites/{name}.png",
                manifest,
            )

    # 2. Constructs, NPCs & Enemies (humanoids matched to the same 84px body height inside 128x104)
    print("Slicing npcs_constructs...")
    npcs_img = ensure_transparent_bg(Image.open(find_input_file("npcs_constructs")))
    npc_spec = [
        [("clay_hound", QUAD_SIZE, None), ("lantern_wisp", CHAR_SIZE, IDLE_BODY_H), ("ironback_boar", QUAD_SIZE, None), ("magister_veylan", CHAR_SIZE, IDLE_BODY_H)],
        [("gate_captain_varek", BOSS_SIZE, 108), ("guard_iron_warden", CHAR_SIZE, IDLE_BODY_H), ("guard_vigil_arbalest", CHAR_SIZE, IDLE_BODY_H)],
    ]
    npc_rows = slice_grid(npcs_img, [4, 3])
    for specs, imgs in zip(npc_spec, npc_rows):
        for (name, size, body_h), spr in zip(specs, imgs):
            fixed = min((size[0] - 4) / spr.width, body_h / spr.height) if body_h else None
            save_asset(
                fit_canvas(spr, *size, anchor="bottom", fixed_scale=fixed),
                f"sprites/{name}.png",
                manifest,
            )

    # 2b. Bosses & Heavy Constructs (Ash Golem & Arch-Warden Malakor)
    if (RAW_DIR / "bosses_golem.png").exists():
        print("Slicing bosses_golem...")
        boss_img = ensure_transparent_bg(Image.open(find_input_file("bosses_golem")))
        boss_rows = slice_grid(boss_img, [2])
        for name, spr in zip(("ash_golem", "arch_warden_malakor"), boss_rows[0]):
            fixed = min((BOSS_SIZE[0] - 4) / spr.width, 108 / spr.height)
            save_asset(
                fit_canvas(spr, *BOSS_SIZE, anchor="bottom", fixed_scale=fixed),
                f"sprites/{name}.png",
                manifest,
            )

    # 3. Isometric Tiles, Walls & Props
    print("Slicing dungeon_tiles_props...")
    tiles_img = ensure_transparent_bg(Image.open(find_input_file("dungeon_tiles_props")))
    tile_rows = slice_grid(tiles_img, [5, 4, 5])
    avg_floor_w = sum(im.width for im in tile_rows[0]) / len(tile_rows[0])
    world_scale = TILE_WIDTH / avg_floor_w

    tile_names = [
        ["tiles/floor_cobble", "tiles/floor_flagstone", "tiles/floor_ash", "tiles/floor_water", "tiles/floor_doorway"],
        ["tiles/wall_straight", "tiles/wall_corner_outer", "tiles/wall_corner_inner", "tiles/wall_cross"],
        ["tiles/prop_pillar", "tiles/prop_brazier", "tiles/prop_vial_glowing", "tiles/prop_vial_drained", "tiles/prop_exit_archway"],
    ]
    for names, imgs in zip(tile_names, tile_rows):
        for name, spr in zip(names, imgs):
            save_asset(scale_by_factor(spr, world_scale), f"{name}.png", manifest)

    # 4. Skill Icons & Spell VFX
    print("Slicing skills_vfx...")
    vfx_img = ensure_transparent_bg(Image.open(find_input_file("skills_vfx")))
    vfx_rows = slice_grid(vfx_img, [6, 6])
    icon_names = [
        "icon_melee_strike", "icon_cinder_bolt", "icon_mend_construct",
        "icon_shatter_hex", "icon_war_ward", "icon_blight_dart",
    ]
    effect_names = [
        "vfx_cinder_bolt", "vfx_fire_burst", "vfx_shatter_hex",
        "vfx_mend_construct", "vfx_war_ward", "vfx_blight_dart",
    ]
    for name, spr in zip(icon_names, vfx_rows[0]):
        save_asset(fit_canvas(spr, *ICON_SIZE, anchor="center", pad=0), f"icons/{name}.png", manifest)
    for name, spr in zip(effect_names, vfx_rows[1]):
        save_asset(fit_canvas(spr, *VFX_SIZE, anchor="center", pad=2), f"vfx/{name}.png", manifest)

    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"\nDone! Extracted {len(manifest)} normalized PNGs + {manifest_path}")


if __name__ == "__main__":
    main()
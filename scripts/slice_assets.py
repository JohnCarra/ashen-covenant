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
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = RAW_DIR / f"{stem}{ext}"
        if p.exists():
            return p
    raise FileNotFoundError(f"Missing raw_assets/{stem}.png (or .jpg/.jpeg/.webp)")


def find_optional_input_file(stem: str) -> Path | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = RAW_DIR / f"{stem}{ext}"
        if p.exists():
            return p
    return None


def remove_white_bg_clean(
    img: Image.Image,
    white_thresh: int = 232,
    chroma_tol: int = 26,
    clear_interior_pockets: bool = True,
    min_pocket_area: int = 100,
) -> Image.Image:
    """Border flood-fill white background removal with enclosed-pocket and anti-halo cleanup.

    Preserves bright interior highlights (eyes, teeth, steel glints, flame cores) by
    only clearing interior white pockets that are large (>= min_pocket_area) and
    strictly pure neutral white, and only defringing neutral matte pixels bordering alpha==0.
    """
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    corners = [px[0, 0][3], px[w - 1, 0][3], px[0, h - 1][3], px[w - 1, h - 1][3]]
    if any(a < 20 for a in corners):
        return rgba

    def is_bg(r: int, g: int, b: int, a: int) -> bool:
        if a < 20:
            return True
        return (
            r >= white_thresh
            and g >= white_thresh
            and b >= white_thresh
            and (max(r, g, b) - min(r, g, b)) <= chroma_tol
        )

    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx] and is_bg(*px[x, y]):
                visited[idx] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx] and is_bg(*px[x, y]):
                visited[idx] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx] and is_bg(*px[nx, ny]):
                    visited[nidx] = 1
                    q.append((nx, ny))

    # Remove enclosed pure-white background loops (e.g., crossbow bowstrings, arm/shaft gaps)
    # without touching small interior highlights (eyes, teeth, steel glints, flame cores).
    if clear_interior_pockets and min_pocket_area > 0:
        seen = bytearray(w * h)
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                idx = y * w + x
                if visited[idx] or seen[idx]:
                    continue
                r, g, b, a = px[x, y]
                if a > 0 and r >= 238 and g >= 238 and b >= 238 and (max(r, g, b) - min(r, g, b)) <= 22:
                    comp: list[tuple[int, int]] = []
                    cq: deque[tuple[int, int]] = deque([(x, y)])
                    seen[idx] = 1
                    while cq:
                        cx, cy = cq.popleft()
                        comp.append((cx, cy))
                        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                            if 0 <= nx < w and 0 <= ny < h:
                                nidx = ny * w + nx
                                if not visited[nidx] and not seen[nidx]:
                                    nr, ng, nb, na = px[nx, ny]
                                    if (
                                        na > 0
                                        and nr >= 228
                                        and ng >= 228
                                        and nb >= 228
                                        and (max(nr, ng, nb) - min(nr, ng, nb)) <= 28
                                    ):
                                        seen[nidx] = 1
                                        cq.append((nx, ny))
                    if len(comp) >= min_pocket_area:
                        for cx, cy in comp:
                            px[cx, cy] = (0, 0, 0, 0)
                            visited[cy * w + cx] = 1

    # 2-pass anti-halo cleanup for neutral light fringes touching transparency
    for thresh, ctol in ((208, 28), (192, 22)):
        to_clear: list[tuple[int, int]] = []
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                if r >= thresh and g >= thresh and b >= thresh and (max(r, g, b) - min(r, g, b)) <= ctol:
                    if (
                        px[x - 1, y][3] == 0
                        or px[x + 1, y][3] == 0
                        or px[x, y - 1][3] == 0
                        or px[x, y + 1][3] == 0
                    ):
                        to_clear.append((x, y))
        for x, y in to_clear:
            px[x, y] = (0, 0, 0, 0)

    return rgba


def detect_horizontal_spans(
    rgba: Image.Image,
    expected_count: int,
    alpha_thresh: int = 20,
    min_col_px: int = 3,
) -> list[tuple[int, int]]:
    """Detect exact expected_count horizontal sprite spans via occupancy & gap merging."""
    w, h = rgba.size
    alpha = rgba.getchannel("A")
    raw = alpha.tobytes()

    col_counts = [0] * w
    for x in range(w):
        count = 0
        for y in range(h):
            if raw[y * w + x] > alpha_thresh:
                count += 1
        col_counts[x] = count

    spans: list[list[int]] = []
    in_span = False
    start = 0
    for x, c in enumerate(col_counts):
        if c >= min_col_px and not in_span:
            start = x
            in_span = True
        elif c < min_col_px and in_span:
            spans.append([start, x - 1])
            in_span = False
    if in_span:
        spans.append([start, w - 1])

    if not spans:
        return []

    if expected_count <= 1:
        return [(spans[0][0], spans[-1][1])]

    # Drop isolated tiny corner noise while keeping nearby particles/flames
    areas = [sum(col_counts[x] for x in range(s[0], s[1] + 1)) for s in spans]
    max_area = max(areas) if areas else 1
    filtered: list[list[int]] = []
    for i, (s, area) in enumerate(zip(spans, areas)):
        if area >= max_area * 0.015:
            filtered.append(s)
            continue
        near_left = i > 0 and (s[0] - spans[i - 1][1]) < int(w * 0.03)
        near_right = i + 1 < len(spans) and (spans[i + 1][0] - s[1]) < int(w * 0.03)
        if near_left or near_right:
            filtered.append(s)

    # Merge smallest gaps first (e.g., floating wisp flame tendrils or detached sparks)
    while len(filtered) > expected_count:
        best_idx = 0
        best_gap = 10**9
        for i in range(len(filtered) - 1):
            gap = filtered[i + 1][0] - filtered[i][1]
            if gap < best_gap:
                best_gap = gap
                best_idx = i
        filtered[best_idx][1] = filtered[best_idx + 1][1]
        filtered.pop(best_idx + 1)

    # Safety fallback if two sprites touch: split widest span at its thinnest valley
    while len(filtered) < expected_count:
        widest_idx = max(range(len(filtered)), key=lambda i: filtered[i][1] - filtered[i][0])
        x0, x1 = filtered[widest_idx]
        span_w = x1 - x0 + 1
        if span_w < 10:
            break
        margin = max(2, int(span_w * 0.2))
        split_x = min(range(x0 + margin, x1 - margin + 1), key=lambda x: col_counts[x])
        filtered[widest_idx : widest_idx + 1] = [[x0, split_x - 1], [split_x + 1, x1]]

    return [(s[0], s[1]) for s in filtered]


def slice_attack_sheet(
    stem: str,
    specs: list[tuple[str, tuple[int, int], int | None]],
    manifest: dict[str, dict[str, int]],
) -> None:
    sheet_path = find_optional_input_file(stem)
    if sheet_path is None:
        print(f"Skipping {stem} (not found in raw_assets/)")
        return

    print(f"Slicing {sheet_path.name} ({len(specs)} attack poses)...")
    rgba = remove_white_bg_clean(Image.open(sheet_path))
    spans = detect_horizontal_spans(rgba, expected_count=len(specs))
    if len(spans) != len(specs):
        raise RuntimeError(
            f"{sheet_path.name}: expected {len(specs)} sprites, detected {len(spans)}"
        )

    h = rgba.height
    for (name, size, body_h), (x0, x1) in zip(specs, spans):
        spr = trim_alpha(rgba.crop((x0, 0, x1 + 1, h)), alpha_thresh=18)
        fixed = (
            min((size[0] - 4) / spr.width, body_h / spr.height)
            if body_h is not None
            else None
        )
        save_asset(
            fit_canvas(spr, *size, anchor="bottom", pad=2, fixed_scale=fixed),
            f"sprites/{name}.png",
            manifest,
        )


def merge_existing_subfolders(manifest: dict[str, dict[str, int]]) -> None:
    """Keep manifest entries for overhaul subfolders (npcs, props, creatures) in sync."""
    for folder in ("npcs", "props", "creatures"):
        sub = OUT_DIR / folder
        if not sub.exists():
            continue
        for png in sorted(sub.glob("*.png")):
            rel = f"{folder}/{png.name}"
            if rel not in manifest:
                with Image.open(png) as im:
                    manifest[rel] = {"width": im.width, "height": im.height}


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
    if find_optional_input_file("bosses_golem") is not None:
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

    # 2c. Dedicated Enemy, Construct, Creature & Town Guard Attack Poses (14 sprites)
    slice_attack_sheet(
        "enemy_attacks",
        [
            ("guard_iron_warden_attack", CHAR_SIZE, IDLE_BODY_H),
            ("guard_vigil_arbalest_attack", CHAR_SIZE, IDLE_BODY_H),
            ("outlands_raider_attack", (96, 96), 92),
            ("gate_captain_varek_attack", BOSS_SIZE, 116),
            ("arch_warden_malakor_attack", BOSS_SIZE, 114),
        ],
        manifest,
    )
    slice_attack_sheet(
        "construct_attacks",
        [
            ("clay_hound_attack", QUAD_SIZE, None),
            ("lantern_wisp_attack", CHAR_SIZE, 90),
            ("ironback_boar_attack", QUAD_SIZE, None),
            ("ash_golem_attack", BOSS_SIZE, 108),
        ],
        manifest,
    )
    slice_attack_sheet(
        "creature_attacks",
        [
            ("obsidian_sentinel_attack", (96, 96), 92),
            ("cinder_weaver_attack", (96, 96), 92),
            ("ash_stalker_attack", (128, 96), 68),
            ("bile_crawler_attack", (128, 96), 78),
        ],
        manifest,
    )
    slice_attack_sheet(
        "town_guard_attack",
        [
            ("town_guard_attack", (128, 96), 92),
        ],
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

    merge_existing_subfolders(manifest)
    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"\nDone! Extracted {len(manifest)} normalized PNGs + {manifest_path}")


if __name__ == "__main__":
    main()
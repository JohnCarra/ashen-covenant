import argparse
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
FLOOR_DIAMOND_HEIGHT = 32
FLOOR_LIP_HEIGHT = 5
PROP_SIZE = (96, 96)
ICON_SIZE = (48, 48)
ITEM_ICON_SIZE = (64, 64)
OVERWORLD_MAP_MAX_WIDTH = 1600
OVERWORLD_MAP_JPEG_QUALITY = 86
VFX_SIZE = (64, 64)


def find_input_file(stem: str) -> Path:
    for ext in (".png", ".jpg", ".jpeg", ".webp", ""):
        p = RAW_DIR / f"{stem}{ext}"
        if p.is_file():
            return p
    raise FileNotFoundError(f"Missing raw_assets/{stem}.png (or .jpg/.jpeg/.webp)")


def find_optional_input_file(stem: str) -> Path | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp", ""):
        p = RAW_DIR / f"{stem}{ext}"
        if p.is_file():
            return p
    return None


def remove_trapped_interior_white(
    img: Image.Image,
    white_thresh: int = 244,
    chroma_tol: int = 10,
    alpha_thresh: int = 200,
    min_area: int = 3,
    fringe_thresh: int = 210,
    fringe_chroma_tol: int = 18,
) -> tuple[Image.Image, int]:
    """Strip trapped flat pure/near-pure white background pockets inside closed loops.

    Finds 4-connected opaque neutral pure-white components (size >= min_area) and clears
    them to transparent, followed by a 1px anti-halo defringe on bright neutral pixels
    directly bordering a newly cleared hole. Preserves small 1-2px eye/metal specular
    highlights, shaded off-white pixel art (skulls, beards, awning stripes), and white-hot
    emissive flame/arcane cores bordered by bright saturated glow.
    """
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_pure_white(r: int, g: int, b: int, a: int) -> bool:
        return (
            a >= alpha_thresh
            and min(r, g, b) >= white_thresh
            and (max(r, g, b) - min(r, g, b)) <= chroma_tol
        )

    def is_emissive_border(r: int, g: int, b: int, a: int) -> bool:
        return a >= 120 and max(r, g, b) >= 180 and (max(r, g, b) - min(r, g, b)) >= 24

    seen = bytearray(w * h)
    cleared_pixels: set[tuple[int, int]] = set()

    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if seen[idx]:
                continue
            if not is_pure_white(*px[x, y]):
                continue
            comp: list[tuple[int, int]] = []
            q: deque[tuple[int, int]] = deque([(x, y)])
            seen[idx] = 1
            while q:
                cx, cy = q.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        nidx = ny * w + nx
                        if not seen[nidx] and is_pure_white(*px[nx, ny]):
                            seen[nidx] = 1
                            q.append((nx, ny))

            if len(comp) < min_area:
                continue

            comp_set = set(comp)
            border_total = 0
            border_emissive = 0
            for cx, cy in comp:
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if 0 <= nx < w and 0 <= ny < h and (nx, ny) not in comp_set:
                        border_total += 1
                        if is_emissive_border(*px[nx, ny]):
                            border_emissive += 1

            # Keep intentional white-hot flame / arcane cores surrounded by saturated glow
            if border_total > 0 and (border_emissive / border_total) >= 0.4:
                continue

            for cx, cy in comp:
                px[cx, cy] = (0, 0, 0, 0)
                cleared_pixels.add((cx, cy))

    fringe_cleared = 0
    if cleared_pixels:
        to_defringe: list[tuple[int, int]] = []
        checked_fringe: set[tuple[int, int]] = set()
        for cx, cy in cleared_pixels:
            for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                if (
                    0 <= nx < w
                    and 0 <= ny < h
                    and (nx, ny) not in cleared_pixels
                    and (nx, ny) not in checked_fringe
                ):
                    checked_fringe.add((nx, ny))
                    r, g, b, a = px[nx, ny]
                    if (
                        a > 0
                        and min(r, g, b) >= fringe_thresh
                        and (max(r, g, b) - min(r, g, b)) <= fringe_chroma_tol
                    ):
                        to_defringe.append((nx, ny))
        for fx, fy in to_defringe:
            px[fx, fy] = (0, 0, 0, 0)
            fringe_cleared += 1

    return rgba, len(cleared_pixels) + fringe_cleared


def clean_existing_sliced_assets(out_dir: Path = OUT_DIR) -> tuple[int, int]:
    """Run trapped interior-white cleanup across props/, sprites/, creatures/, and npcs/.

    Excludes tiles/, icons/, vfx/, and sprites/anim/ (which is regenerated via bake:anims).
    Returns (files_modified, total_pixels_cleared).
    """
    target_dirs = ("props", "sprites", "creatures", "npcs")
    files_modified = 0
    total_cleared = 0

    for folder in target_dirs:
        sub = out_dir / folder
        if not sub.exists():
            continue
        for png in sorted(sub.glob("*.png")):
            with Image.open(png) as raw:
                cleaned, cleared = remove_trapped_interior_white(raw)
            if cleared > 0:
                cleaned.save(png, "PNG")
                files_modified += 1
                total_cleared += cleared
                print(f"  cleaned {folder}/{png.name}: cleared {cleared} trapped white/fringe px")

    print(
        f"Interior-white cleanup complete: updated {files_modified} PNG(s), "
        f"cleared {total_cleared} px total."
    )
    return files_modified, total_cleared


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

    if clear_interior_pockets:
        rgba, _ = remove_trapped_interior_white(rgba)

    return rgba


def remove_foliage_white_bg(
    img: Image.Image,
    outer_white_thresh: int = 230,
    interior_white_thresh: int = 225,
    interior_chroma_tol: int = 22,
) -> Image.Image:
    """White-background removal tailored for foliage/tree sprites.

    Clears BOTH outer border-connected white background AND every enclosed interior
    low-saturation near-white pocket trapped inside closed branch/leaf loops (of any
    area >= 1px), then defringes 1px neutral anti-halo edges bordering transparency.
    """
    rgba = remove_white_bg_clean(
        img,
        white_thresh=outer_white_thresh,
        chroma_tol=26,
        clear_interior_pockets=False,
    )
    w, h = rgba.size
    px = rgba.load()

    # 1. Seed every interior low-saturation near-white pocket pixel and flood-fill
    #    outward into immediately adjacent anti-aliased neutral fringe pixels.
    q: deque[tuple[int, int]] = deque()
    queued = bytearray(w * h)
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if (
                a > 0
                and min(r, g, b) >= interior_white_thresh
                and (max(r, g, b) - min(r, g, b)) <= interior_chroma_tol
            ):
                px[x, y] = (0, 0, 0, 0)
                queued[y * w + x] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if queued[nidx]:
                    continue
                nr, ng, nb, na = px[nx, ny]
                if (
                    na > 0
                    and min(nr, ng, nb) >= 208
                    and (max(nr, ng, nb) - min(nr, ng, nb)) <= 26
                ):
                    px[nx, ny] = (0, 0, 0, 0)
                    queued[nidx] = 1
                    q.append((nx, ny))

    # 2. Two-pass 1px anti-halo defringing on newly exposed transparent edges.
    for thresh, ctol, clear_fully in ((198, 28, True), (178, 22, False)):
        flagged: list[tuple[int, int]] = []
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                if min(r, g, b) >= thresh and (max(r, g, b) - min(r, g, b)) <= ctol:
                    if (
                        px[x - 1, y][3] == 0
                        or px[x + 1, y][3] == 0
                        or px[x, y - 1][3] == 0
                        or px[x, y + 1][3] == 0
                    ):
                        flagged.append((x, y))
        for x, y in flagged:
            if clear_fully:
                px[x, y] = (0, 0, 0, 0)
            else:
                r, g, b, a = px[x, y]
                if min(r, g, b) >= 192:
                    px[x, y] = (0, 0, 0, 0)
                else:
                    # Soften remaining light neutral rim pixel so canopy edges stay crisp
                    px[x, y] = (int(r * 0.72), int(g * 0.72), int(b * 0.72), int(a * 0.45))

    return rgba


def normalize_floor_diamond_tile(
    spr: Image.Image,
    target_w: int = TILE_WIDTH,
    diamond_h: int = FLOOR_DIAMOND_HEIGHT,
    lip_h: int = FLOOR_LIP_HEIGHT,
) -> Image.Image:
    """Normalize a flat isometric floor sprite to exact 64x37 (64x32 diamond + 5px lip).

    Matches existing floor_cobble/floor_flagstone geometry pixel-for-pixel so adjacent
    isometric floor diamonds tessellate cleanly with zero 1px seams or padding gaps.
    """
    w, h = spr.size
    a_px = spr.getchannel("A").load()
    mid_x = w // 2
    probe_xs = [x for x in (mid_x - 1, mid_x, mid_x + 1) if 0 <= x < w]
    top_candidates = [
        y
        for x in probe_xs
        for y in range(h)
        if a_px[x, y] > 128
    ]
    bot_candidates = [
        y
        for x in probe_xs
        for y in range(h - 1, -1, -1)
        if a_px[x, y] > 128
    ]
    top_y = min(top_candidates) if top_candidates else 0
    bot_y = max(bot_candidates) if bot_candidates else h - 1
    diamond_crop = spr.crop((0, top_y, w, bot_y + 1))

    resized = diamond_crop.resize((target_w, diamond_h), Image.Resampling.LANCZOS)
    rpx = resized.load()

    # Enforce an exact solid 2:1 diamond mask with opaque perimeter pixels so
    # adjacent diamonds never expose 1px anti-aliased background seams.
    half_w = target_w / 2.0
    half_h = diamond_h / 2.0
    for y in range(diamond_h):
        for x in range(target_w):
            dist = abs((x + 0.5) - half_w) / half_w + abs((y + 0.5) - half_h) / half_h
            r, g, b, a = rpx[x, y]
            if dist <= 1.0 + 1e-6:
                if a < 255:
                    step_x = 1 if x < half_w else -1
                    step_y = 1 if y < half_h else -1
                    best_rgb = (r, g, b)
                    best_a = a
                    for dx, dy in (
                        (step_x, 0),
                        (0, step_y),
                        (step_x, step_y),
                        (step_x * 2, 0),
                        (0, step_y * 2),
                    ):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < target_w and 0 <= ny < diamond_h:
                            nr, ng, nb, na = rpx[nx, ny]
                            if na > best_a:
                                best_rgb = (nr, ng, nb)
                                best_a = na
                                if na == 255:
                                    break
                    rpx[x, y] = (*best_rgb, 255)
            else:
                rpx[x, y] = (0, 0, 0, 0)

    canvas = Image.new("RGBA", (target_w, diamond_h + lip_h), (0, 0, 0, 0))
    canvas.paste(resized, (0, 0), resized)
    cpx = canvas.load()

    # Extrude a subtle 5px shaded earthen/turf lip below the bottom-left and bottom-right
    # edges (matching floor_cobble/floor_flagstone 64x37 slab thickness and sealing seams).
    for x in range(target_w):
        bot = -1
        for y in range(diamond_h - 1, -1, -1):
            if cpx[x, y][3] > 200:
                bot = y
                break
        if bot < 0:
            continue
        r0, g0, b0, _ = cpx[x, bot]
        if bot > 0 and cpx[x, bot - 1][3] > 200:
            r1, g1, b1, _ = cpx[x, bot - 1]
            br, bg, bb = (r0 + r1) // 2, (g0 + g1) // 2, (b0 + b1) // 2
        else:
            br, bg, bb = r0, g0, b0
        shade = 0.72 if x < target_w // 2 else 0.56
        for dy in range(1, lip_h + 1):
            ty = bot + dy
            if ty < diamond_h + lip_h:
                depth = 1.0 - (dy - 1) * 0.05
                cpx[x, ty] = (
                    max(0, int(br * shade * depth)),
                    max(0, int(bg * shade * depth)),
                    max(0, int(bb * shade * depth)),
                    255,
                )

    return canvas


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


def slice_outdoor_terrain(manifest: dict[str, dict[str, int]]) -> None:
    """Slice raw_assets/outdoor_terrain.* into 4 normalized outdoor terrain tiles."""
    sheet_path = find_optional_input_file("outdoor_terrain")
    if sheet_path is None:
        print("Skipping outdoor_terrain (not found in raw_assets/)")
        return

    print(f"Slicing {sheet_path.name} (4 outdoor terrain tiles)...")
    rgba = remove_white_bg_clean(
        Image.open(sheet_path),
        white_thresh=232,
        chroma_tol=26,
        clear_interior_pockets=True,
        min_pocket_area=12,
    )
    spans = detect_horizontal_spans(rgba, expected_count=4)
    if len(spans) != 4:
        raise RuntimeError(
            f"{sheet_path.name}: expected 4 terrain tiles, detected {len(spans)}"
        )

    h = rgba.height
    raw_sprites = [
        trim_alpha(rgba.crop((x0, 0, x1 + 1, h)), alpha_thresh=18)
        for x0, x1 in spans
    ]
    grass_raw, dirt_raw, timber_raw, ruined_raw = raw_sprites

    # Normalize grass & dirt_road to exact 64x37 seamless 2:1 diamond tiles
    save_asset(normalize_floor_diamond_tile(grass_raw), "tiles/grass.png", manifest)
    save_asset(normalize_floor_diamond_tile(dirt_raw), "tiles/dirt_road.png", manifest)

    # Calibrate wall blocks to the shared isometric diamond width so adjacent blocks lock
    # together cleanly with zero gaps and bottom-center isometric anchoring.
    diamond_ref_w = (grass_raw.width + dirt_raw.width + ruined_raw.width) / 3.0
    world_scale = TILE_WIDTH / diamond_ref_w
    save_asset(scale_by_factor(timber_raw, world_scale), "tiles/timber_wall.png", manifest)
    save_asset(scale_by_factor(ruined_raw, world_scale), "tiles/ruined_wall.png", manifest)


def slice_outdoor_trees(manifest: dict[str, dict[str, int]]) -> None:
    """Slice raw_assets/outdoor_trees.* into 4 transparency-fixed 96x96 tree props."""
    sheet_path = find_optional_input_file("outdoor_trees")
    if sheet_path is None:
        print("Skipping outdoor_trees (not found in raw_assets/)")
        return

    print(f"Slicing {sheet_path.name} (4 transparency-fixed outdoor trees)...")
    rgba = remove_foliage_white_bg(Image.open(sheet_path))
    spans = detect_horizontal_spans(rgba, expected_count=4)
    if len(spans) != 4:
        raise RuntimeError(
            f"{sheet_path.name}: expected 4 tree sprites, detected {len(spans)}"
        )

    h = rgba.height
    tree_names = ["ash_tree", "pine_tree", "oak_tree", "cinder_snag"]
    trimmed = [
        trim_alpha(rgba.crop((x0, 0, x1 + 1, h)), alpha_thresh=18)
        for x0, x1 in spans
    ]

    # Share a unified scale across all 4 tree species so relative canopy heights
    # (tall pine, broad oak, gnarled ash, shorter dead snag) stay consistent in-world.
    max_w = max(spr.width for spr in trimmed)
    max_h = max(spr.height for spr in trimmed)
    usable_w = PROP_SIZE[0] - 4
    usable_h = PROP_SIZE[1] - 4
    shared_scale = min(usable_w / max_w, usable_h / max_h)

    for name, spr in zip(tree_names, trimmed):
        fitted = fit_canvas(
            spr,
            *PROP_SIZE,
            anchor="bottom",
            pad=2,
            fixed_scale=shared_scale,
        )
        # Post-resize safeguard: remove any residual near-white pixels introduced by resampling
        fpx = fitted.load()
        for y in range(fitted.height):
            for x in range(fitted.width):
                r, g, b, a = fpx[x, y]
                if a > 0 and min(r, g, b) >= 225 and (max(r, g, b) - min(r, g, b)) <= 22:
                    fpx[x, y] = (0, 0, 0, 0)
        save_asset(fitted, f"props/{name}.png", manifest)


def process_overworld_map(manifest: dict[str, dict[str, int]]) -> None:
    """Resize raw_assets/overworld_map.* (preserving aspect ratio, <= 1600px wide) to JPEG."""
    src_path = find_optional_input_file("overworld_map")
    if src_path is None:
        print("Skipping overworld_map (not found in raw_assets/)")
        return

    print(f"Processing {src_path.name} -> maps/ashen_marches.jpg...")
    with Image.open(src_path) as raw:
        rgb = raw.convert("RGB")
        if rgb.width > OVERWORLD_MAP_MAX_WIDTH:
            scale = OVERWORLD_MAP_MAX_WIDTH / rgb.width
            new_size = (OVERWORLD_MAP_MAX_WIDTH, max(1, round(rgb.height * scale)))
            rgb = rgb.resize(new_size, Image.Resampling.LANCZOS)

    rel_path = "maps/ashen_marches.jpg"
    out_path = OUT_DIR / rel_path
    out_path.parent.mkdir(parents=True, exist_ok=True)
    rgb.save(
        out_path,
        "JPEG",
        quality=OVERWORLD_MAP_JPEG_QUALITY,
        optimize=True,
        progressive=True,
    )
    manifest[rel_path] = {"width": rgb.width, "height": rgb.height}
    print(f"  saved {out_path} ({rgb.width}x{rgb.height})")


def slice_item_icons(manifest: dict[str, dict[str, int]]) -> None:
    """Slice 4x3 raw_assets/item_icons.* into 12 transparent 64x64 PNGs in public/assets/icons/."""
    sheet_path = find_optional_input_file("item_icons")
    if sheet_path is None:
        print("Skipping item_icons (not found in raw_assets/)")
        return

    print(f"Slicing {sheet_path.name} (12 inventory item icons)...")
    with Image.open(sheet_path) as raw:
        # Remove outer white background first, then strip enclosed flat pure-white pockets
        # (min(r,g,b) >= 244, spread <= 10, area >= 3px + 1px anti-halo defringing)
        # while keeping bright specular/glass highlights inside potions and blades.
        rgba = remove_white_bg_clean(
            raw,
            white_thresh=236,
            chroma_tol=20,
            clear_interior_pockets=False,
        )
        rgba, cleared = remove_trapped_interior_white(
            rgba,
            white_thresh=244,
            chroma_tol=10,
            min_area=3,
        )
        print(f"  interior pure-white cleanup cleared {cleared} px on item_icons sheet")

    icon_rows = slice_grid(rgba, [4, 4, 4], alpha_thresh=18)
    item_icon_names = [
        ["item_helm", "item_shield", "item_armor", "item_boots"],
        ["item_sword", "item_runed_blade", "item_halberd", "item_relic"],
        ["item_potion_hp", "item_potion_breath", "item_reagent_cinder", "item_salvage_pouch"],
    ]
    for names, row_imgs in zip(item_icon_names, icon_rows):
        if len(row_imgs) != len(names):
            raise RuntimeError(
                f"{sheet_path.name}: expected {len(names)} icons in row, detected {len(row_imgs)}"
            )
        for name, spr in zip(names, row_imgs):
            fitted = fit_canvas(spr, *ITEM_ICON_SIZE, anchor="center", pad=3)
            save_asset(fitted, f"icons/{name}.png", manifest)


def unmatte_smoke_and_white_bg(
    img: Image.Image,
    white_thresh: int = 244,
    chroma_tol: int = 12,
    smoke_min_luma: int = 148,
    smoke_chroma_tol: int = 22,
    smoke_base_rgb: tuple[int, int, int] = (72, 70, 78),
) -> Image.Image:
    """Remove outer pure-white background, strip trapped pure-white holes, and convert
    faint grey smoke/steam wisps composited over white into clean semi-transparent alpha.

    Flood-fills outward from transparent pixels only through neutral light-grey wisp
    pixels (min >= smoke_min_luma, spread <= smoke_chroma_tol) so dark pixel-art
    outlines and saturated armor/flame cores stay 100% crisp and untouched.
    """
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()

    def is_pure_white_bg(r: int, g: int, b: int, a: int) -> bool:
        if a < 20:
            return True
        return (
            min(r, g, b) >= white_thresh
            and (max(r, g, b) - min(r, g, b)) <= chroma_tol
        )

    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()
    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx] and is_pure_white_bg(*px[x, y]):
                visited[idx] = 1
                q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx] and is_pure_white_bg(*px[x, y]):
                visited[idx] = 1
                q.append((x, y))

    while q:
        cx, cy = q.popleft()
        px[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx] and is_pure_white_bg(*px[nx, ny]):
                    visited[nidx] = 1
                    q.append((nx, ny))

    # Strip any enclosed pure-white holes (>= 3px) before wisp un-matting
    rgba, _ = remove_trapped_interior_white(
        rgba,
        white_thresh=244,
        chroma_tol=10,
        min_area=3,
    )
    px = rgba.load()

    # Seed BFS on neutral light-grey wisp pixels bordering transparency
    def is_wisp_pixel(r: int, g: int, b: int, a: int) -> bool:
        return (
            a > 0
            and min(r, g, b) >= smoke_min_luma
            and (max(r, g, b) - min(r, g, b)) <= smoke_chroma_tol
        )

    wisp_seen = bytearray(w * h)
    wq: deque[tuple[int, int]] = deque()
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = px[x, y]
            if not is_wisp_pixel(r, g, b, a):
                continue
            if (
                px[x - 1, y][3] == 0
                or px[x + 1, y][3] == 0
                or px[x, y - 1][3] == 0
                or px[x, y + 1][3] == 0
            ):
                idx = y * w + x
                wisp_seen[idx] = 1
                wq.append((x, y))

    sb_r, sb_g, sb_b = smoke_base_rgb
    sb_luma = (sb_r + sb_g + sb_b) / 3.0
    denom = max(1.0, 250.0 - sb_luma)

    while wq:
        cx, cy = wq.popleft()
        r, g, b, a = px[cx, cy]
        luma = (r + g + b) / 3.0
        if luma >= 244.0:
            px[cx, cy] = (0, 0, 0, 0)
        else:
            alpha_f = max(0.0, min(0.86, (250.0 - luma) / denom))
            new_a = int(round(alpha_f * a))
            if new_a <= 6:
                px[cx, cy] = (0, 0, 0, 0)
            else:
                # Subtle tint preservation around smoke_base_rgb with zero white halo
                dr = int(round((r - luma) * 0.6))
                dg = int(round((g - luma) * 0.6))
                db = int(round((b - luma) * 0.6))
                nr = max(38, min(145, sb_r + dr))
                ng = max(38, min(145, sb_g + dg))
                nb = max(38, min(155, sb_b + db))
                px[cx, cy] = (nr, ng, nb, new_a)

        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not wisp_seen[nidx] and is_wisp_pixel(*px[nx, ny]):
                    wisp_seen[nidx] = 1
                    wq.append((nx, ny))

    return rgba


def extract_connected_sprites(
    rgba: Image.Image,
    expected_count: int,
    alpha_thresh: int = 18,
    scale_div: int = 4,
) -> list[Image.Image]:
    """Separate overlapping-X sprites via 2D connected components on a coarse grid.

    Keeps full-resolution RGBA pixels strictly per-component so wide weapons
    (e.g. an extended halberd above a neighbor's lower cloak) never bleed into
    an adjacent sprite's bounding box. Detached sparks/particles are merged into
    their nearest primary character component.
    """
    w, h = rgba.size
    gw = max(1, (w + scale_div - 1) // scale_div)
    gh = max(1, (h + scale_div - 1) // scale_div)
    alpha_bytes = rgba.getchannel("A").tobytes()

    # Build coarse occupancy grid (any pixel > alpha_thresh in cell marks cell occupied)
    occ = bytearray(gw * gh)
    for y in range(h):
        gy = y // scale_div
        row_off = y * w
        grow_off = gy * gw
        for x in range(w):
            if alpha_bytes[row_off + x] > alpha_thresh:
                occ[grow_off + (x // scale_div)] = 1

    comp_id = [-1] * (gw * gh)
    comps: list[dict] = []

    for gy in range(gh):
        for gx in range(gw):
            idx = gy * gw + gx
            if not occ[idx] or comp_id[idx] != -1:
                continue
            cid = len(comps)
            q: deque[tuple[int, int]] = deque([(gx, gy)])
            comp_id[idx] = cid
            cells: list[tuple[int, int]] = []
            min_x = max_x = gx
            min_y = max_y = gy
            sum_x = 0
            while q:
                cx, cy = q.popleft()
                cells.append((cx, cy))
                sum_x += cx
                if cx < min_x:
                    min_x = cx
                if cx > max_x:
                    max_x = cx
                if cy < min_y:
                    min_y = cy
                if cy > max_y:
                    max_y = cy
                for dy in (-1, 0, 1):
                    ny = cy + dy
                    if 0 <= ny < gh:
                        n_row = ny * gw
                        for dx in (-1, 0, 1):
                            if dx == 0 and dy == 0:
                                continue
                            nx = cx + dx
                            if 0 <= nx < gw:
                                nidx = n_row + nx
                                if occ[nidx] and comp_id[nidx] == -1:
                                    comp_id[nidx] = cid
                                    q.append((nx, ny))
            comps.append(
                {
                    "id": cid,
                    "area": len(cells),
                    "cx": sum_x / max(1, len(cells)),
                    "bbox": (min_x, min_y, max_x, max_y),
                    "cells": cells,
                }
            )

    if len(comps) < expected_count:
        # Fallback to horizontal spans if characters touch
        spans = detect_horizontal_spans(rgba, expected_count=expected_count, alpha_thresh=alpha_thresh)
        return [trim_alpha(rgba.crop((x0, 0, x1 + 1, h)), alpha_thresh=alpha_thresh) for x0, x1 in spans]

    # Top expected_count components by area are the primary characters, sorted left-to-right
    primaries = sorted(
        sorted(comps, key=lambda c: c["area"], reverse=True)[:expected_count],
        key=lambda c: c["cx"],
    )
    primary_map = {c["id"]: i for i, c in enumerate(primaries)}

    # Sample coarse cells of each primary for fast nearest-distance assignment of detached sparks/flames
    primary_samples: list[list[tuple[int, int]]] = []
    for p in primaries:
        step = max(1, len(p["cells"]) // 250)
        primary_samples.append(p["cells"][::step])

    comp_to_group: dict[int, int] = dict(primary_map)
    for c in comps:
        cid = c["id"]
        if cid in comp_to_group:
            continue
        # Ignore tiny isolated specks far from all primary figures
        bx0, by0, bx1, by1 = c["bbox"]
        bcx = (bx0 + bx1) * 0.5
        bcy = (by0 + by1) * 0.5
        best_g = 0
        best_d2 = 10**18
        for g_idx, samples in enumerate(primary_samples):
            for sx, sy in samples:
                d2 = (sx - bcx) * (sx - bcx) + (sy - bcy) * (sy - bcy)
                if d2 < best_d2:
                    best_d2 = d2
                    best_g = g_idx
        comp_to_group[cid] = best_g

    # Build per-group coarse pixel mask + full-res cropped sprites
    results: list[Image.Image] = []
    src_px = rgba.load()
    for g_idx in range(expected_count):
        g_cells = [
            cell
            for c in comps
            if comp_to_group.get(c["id"]) == g_idx
            for cell in c["cells"]
        ]
        min_gx = min(cx for cx, _ in g_cells)
        max_gx = max(cx for cx, _ in g_cells)
        min_gy = min(cy for _, cy in g_cells)
        max_gy = max(cy for _, cy in g_cells)

        x0 = max(0, min_gx * scale_div)
        y0 = max(0, min_gy * scale_div)
        x1 = min(w, (max_gx + 1) * scale_div)
        y1 = min(h, (max_gy + 1) * scale_div)

        sub = Image.new("RGBA", (x1 - x0, y1 - y0), (0, 0, 0, 0))
        sub_px = sub.load()
        for y in range(y0, y1):
            gy = y // scale_div
            grow = gy * gw
            for x in range(x0, x1):
                cid = comp_id[grow + (x // scale_div)]
                if cid != -1 and comp_to_group.get(cid) == g_idx:
                    sub_px[x - x0, y - y0] = src_px[x, y]
        results.append(trim_alpha(sub, alpha_thresh=alpha_thresh))

    return results


def slice_faction_sheets(manifest: dict[str, dict[str, int]]) -> None:
    """Slice all 5 horizontal 3-column faction sheets into 15 normalized PNGs.

    Sheets:
    - faction_guards -> sprites/faction_guard_{order,frontier,rebel}.png
    - faction_guard_attacks -> sprites/faction_guard_{order,frontier,rebel}_attack.png
    - faction_constructs -> creatures/{forge_warden_automaton,hearth_ward_mastiff,pyre_reaver}.png
    - faction_construct_attacks -> creatures/{forge_warden_automaton,hearth_ward_mastiff,pyre_reaver}_attack.png
    - faction_banners -> props/faction_banner_{order,frontier,rebel}.png
    """

    def process_guard_sheet(
        stem: str,
        specs: list[tuple[str, tuple[int, int], int]],
    ) -> None:
        sheet_path = find_optional_input_file(stem)
        if sheet_path is None:
            print(f"Skipping {stem} (not found in raw_assets/)")
            return
        print(f"Slicing {sheet_path.name} ({len(specs)} faction guards)...")
        with Image.open(sheet_path) as raw:
            rgba = remove_white_bg_clean(
                raw,
                white_thresh=236,
                chroma_tol=22,
                clear_interior_pockets=True,
                min_pocket_area=8,
            )
            rgba, cleared = remove_trapped_interior_white(
                rgba,
                white_thresh=244,
                chroma_tol=10,
                min_area=3,
            )
            print(f"  interior pure-white cleanup cleared {cleared} px on {sheet_path.name}")

        sprites = extract_connected_sprites(rgba, expected_count=len(specs), alpha_thresh=18)
        if len(sprites) != len(specs):
            raise RuntimeError(
                f"{sheet_path.name}: expected {len(specs)} sprites, detected {len(sprites)}"
            )

        for (rel_path, size, body_h), spr in zip(specs, sprites):
            fixed = min((size[0] - 4) / spr.width, body_h / spr.height)
            fitted = fit_canvas(spr, *size, anchor="bottom", pad=2, fixed_scale=fixed)
            fitted, _ = remove_trapped_interior_white(
                fitted,
                white_thresh=244,
                chroma_tol=10,
                min_area=3,
            )
            save_asset(fitted, rel_path, manifest)

    def process_construct_sheet(
        stem: str,
        specs: list[tuple[str, tuple[int, int], int | None, bool]],
    ) -> None:
        sheet_path = find_optional_input_file(stem)
        if sheet_path is None:
            print(f"Skipping {stem} (not found in raw_assets/)")
            return
        print(f"Slicing {sheet_path.name} ({len(specs)} faction constructs)...")
        with Image.open(sheet_path) as raw:
            # First detect the 3 horizontal spans cleanly on a white-removed probe
            probe = remove_white_bg_clean(
                raw,
                white_thresh=240,
                chroma_tol=16,
                clear_interior_pockets=False,
            )
            spans = detect_horizontal_spans(probe, expected_count=len(specs))
            if len(spans) != len(specs):
                raise RuntimeError(
                    f"{sheet_path.name}: expected {len(specs)} sprites, detected {len(spans)}"
                )

            raw_rgba = raw.convert("RGBA")
            w, h = raw_rgba.size
            for idx, ((rel_path, size, body_h, has_smoke), (x0, x1)) in enumerate(
                zip(specs, spans)
            ):
                # Pad crop slightly into the white gutter so border flood-fill reaches all sides
                pad_l = 0 if idx == 0 else max(0, (x0 - spans[idx - 1][1]) // 2)
                pad_r = 0 if idx + 1 == len(spans) else max(0, (spans[idx + 1][0] - x1) // 2)
                cx0 = max(0, x0 - min(24, pad_l if idx > 0 else x0))
                cx1 = min(w - 1, x1 + min(24, pad_r if idx + 1 < len(spans) else (w - 1 - x1)))
                cell = raw_rgba.crop((cx0, 0, cx1 + 1, h))
                if has_smoke:
                    cleaned = unmatte_smoke_and_white_bg(cell)
                else:
                    cleaned = remove_white_bg_clean(
                        cell,
                        white_thresh=236,
                        chroma_tol=22,
                        clear_interior_pockets=True,
                        min_pocket_area=8,
                    )
                    cleaned, _ = remove_trapped_interior_white(
                        cleaned,
                        white_thresh=244,
                        chroma_tol=10,
                        min_area=3,
                    )

                spr = trim_alpha(cleaned, alpha_thresh=14 if has_smoke else 18)
                fixed = (
                    min((size[0] - 4) / spr.width, body_h / spr.height)
                    if body_h is not None
                    else None
                )
                fitted = fit_canvas(spr, *size, anchor="bottom", pad=2, fixed_scale=fixed)
                fitted, _ = remove_trapped_interior_white(
                    fitted,
                    white_thresh=244,
                    chroma_tol=10,
                    min_area=3,
                )
                save_asset(fitted, rel_path, manifest)

    def process_banner_sheet(stem: str) -> None:
        sheet_path = find_optional_input_file(stem)
        if sheet_path is None:
            print(f"Skipping {stem} (not found in raw_assets/)")
            return
        print(f"Slicing {sheet_path.name} (3 faction banners)...")
        with Image.open(sheet_path) as raw:
            rgba = remove_white_bg_clean(
                raw,
                white_thresh=236,
                chroma_tol=22,
                clear_interior_pockets=True,
                min_pocket_area=6,
            )
            rgba, cleared = remove_trapped_interior_white(
                rgba,
                white_thresh=244,
                chroma_tol=10,
                min_area=3,
            )
            print(f"  interior pure-white cleanup cleared {cleared} px on {sheet_path.name}")

        spans = detect_horizontal_spans(rgba, expected_count=3)
        if len(spans) != 3:
            raise RuntimeError(
                f"{sheet_path.name}: expected 3 banners, detected {len(spans)}"
            )
        h = rgba.height
        banner_names = [
            "props/faction_banner_order.png",
            "props/faction_banner_frontier.png",
            "props/faction_banner_rebel.png",
        ]
        trimmed = [
            trim_alpha(rgba.crop((x0, 0, x1 + 1, h)), alpha_thresh=18)
            for x0, x1 in spans
        ]
        max_w = max(spr.width for spr in trimmed)
        max_h = max(spr.height for spr in trimmed)
        shared_scale = min((PROP_SIZE[0] - 4) / max_w, (PROP_SIZE[1] - 4) / max_h)
        for rel_path, spr in zip(banner_names, trimmed):
            fitted = fit_canvas(
                spr,
                *PROP_SIZE,
                anchor="bottom",
                pad=2,
                fixed_scale=shared_scale,
            )
            fitted, _ = remove_trapped_interior_white(
                fitted,
                white_thresh=244,
                chroma_tol=10,
                min_area=3,
            )
            save_asset(fitted, rel_path, manifest)

    process_guard_sheet(
        "faction_guards",
        [
            ("sprites/faction_guard_order.png", CHAR_SIZE, IDLE_BODY_H),
            ("sprites/faction_guard_frontier.png", CHAR_SIZE, IDLE_BODY_H),
            ("sprites/faction_guard_rebel.png", CHAR_SIZE, IDLE_BODY_H),
        ],
    )
    process_guard_sheet(
        "faction_guard_attacks",
        [
            ("sprites/faction_guard_order_attack.png", CHAR_SIZE, IDLE_BODY_H),
            ("sprites/faction_guard_frontier_attack.png", CHAR_SIZE, IDLE_BODY_H),
            ("sprites/faction_guard_rebel_attack.png", CHAR_SIZE, IDLE_BODY_H),
        ],
    )
    process_construct_sheet(
        "faction_constructs",
        [
            ("creatures/forge_warden_automaton.png", BOSS_SIZE, 108, True),
            ("creatures/hearth_ward_mastiff.png", QUAD_SIZE, None, False),
            ("creatures/pyre_reaver.png", BOSS_SIZE, 108, True),
        ],
    )
    process_construct_sheet(
        "faction_construct_attacks",
        [
            ("creatures/forge_warden_automaton_attack.png", BOSS_SIZE, 112, True),
            ("creatures/hearth_ward_mastiff_attack.png", QUAD_SIZE, None, False),
            ("creatures/pyre_reaver_attack.png", BOSS_SIZE, 112, True),
        ],
    )
    process_banner_sheet("faction_banners")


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

    rgba, _ = remove_trapped_interior_white(rgba)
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

    # 3b. Outdoor Terrain Tiles (grass, dirt_road, timber_wall, ruined_wall)
    slice_outdoor_terrain(manifest)

    # 3c. Transparency-Fixed Outdoor Tree Props (ash_tree, pine_tree, oak_tree, cinder_snag)
    slice_outdoor_trees(manifest)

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

    # 5. Illustrated Overworld Map & Inventory Item Icons
    process_overworld_map(manifest)
    slice_item_icons(manifest)

    # 6. Faction Guards, Faction Constructs & Standing Banners (15 sprites)
    slice_faction_sheets(manifest)

    merge_existing_subfolders(manifest)
    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"\nDone! Extracted {len(manifest)} normalized assets + {manifest_path}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Slice raw_assets into normalized public/assets PNGs or clean existing sliced sprites."
    )
    parser.add_argument(
        "--clean-existing",
        action="store_true",
        help="Clean trapped interior pure-white background pockets across existing public/assets/{props,sprites,creatures,npcs}/ PNGs without touching tiles/ or icons/.",
    )
    parser.add_argument(
        "--faction-only",
        action="store_true",
        help="Re-slice only the 5 faction sheets and update public/assets/manifest.json.",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    if args.clean_existing:
        clean_existing_sliced_assets()
    elif args.faction_only:
        manifest_path = OUT_DIR / "manifest.json"
        manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {}
        slice_faction_sheets(manifest)
        manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        print(f"Updated faction assets in {manifest_path}")
    else:
        main()

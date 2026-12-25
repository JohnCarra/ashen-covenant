#!/usr/bin/env python3
"""
Slice raw AI-generated horizontal sprite sheets into normalized,
transparent, bottom-center-aligned PNGs for Ashen Covenant.
"""

from __future__ import annotations

import argparse
import sys
from collections import deque
from pathlib import Path
from typing import Dict, List, Tuple

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = REPO_ROOT / "raw_assets"
ASSETS_DIR = REPO_ROOT / "public" / "assets"

SHEETS: Dict[str, Dict[str, object]] = {
    "npcs": {
        "stem": "npcs_sheet",
        "out_dir": ASSETS_DIR / "npcs",
        "default_size": (64, 96),
        "names": [
            "blacksmith",
            "merchant",
            "trainer",
            "guard",
            "envoy",
            "artisan",
            "alchemist",
            "guard_captain",
            "townsfolk",
            "townsfolk_2",
        ],
    },
    "props": {
        "stem": "town_props_sheet",
        "out_dir": ASSETS_DIR / "props",
        "default_size": (96, 96),
        "names": [
            "forge",
            "market_stall",
            "bonfire",
            "ash_tree",
            "boulder",
            "supply_crates",
            "town_gate",
        ],
    },
    "creatures": {
        "stem": "creatures_sheet",
        "out_dir": ASSETS_DIR / "creatures",
        "default_size": (96, 96),
        "names": [
            "obsidian_sentinel",
            "cinder_weaver",
            "ash_stalker",
            "outlands_raider",
            "bile_crawler",
        ],
    },
}


def find_sheet_file(stem: str) -> Path | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        candidate = RAW_DIR / f"{stem}{ext}"
        if candidate.exists():
            return candidate
    return None


def parse_size(raw: str) -> Tuple[int, int]:
    parts = raw.lower().split("x")
    if len(parts) != 2:
        raise argparse.ArgumentTypeError(f"Invalid size '{raw}'. Use WxH (e.g. 64x96).")
    return int(parts[0]), int(parts[1])


def remove_white_background(img: Image.Image, threshold: int = 226) -> Image.Image:
    """Flood-fill near-white background from outer edges (tolerant of JPEG artifacts)."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    pixels = rgba.load()

    def is_bg(r: int, g: int, b: int, a: int) -> bool:
        if a < 10:
            return True
        return r >= threshold and g >= threshold and b >= threshold and (max(r, g, b) - min(r, g, b)) <= 30

    visited = bytearray(w * h)
    queue: deque[Tuple[int, int]] = deque()

    for x in range(w):
        for y in (0, h - 1):
            idx = y * w + x
            if not visited[idx] and is_bg(*pixels[x, y]):
                visited[idx] = 1
                queue.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            idx = y * w + x
            if not visited[idx] and is_bg(*pixels[x, y]):
                visited[idx] = 1
                queue.append((x, y))

    while queue:
        cx, cy = queue.popleft()
        pixels[cx, cy] = (0, 0, 0, 0)
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if not visited[nidx] and is_bg(*pixels[nx, ny]):
                    visited[nidx] = 1
                    queue.append((nx, ny))

    # 1-pixel defringe for JPEG white halos touching transparency
    to_clear: List[Tuple[int, int]] = []
    for y in range(1, h - 1):
        for x in range(1, w - 1):
            r, g, b, a = pixels[x, y]
            if a == 0:
                continue
            if r > 205 and g > 205 and b > 205 and (max(r, g, b) - min(r, g, b)) <= 28:
                if (
                    pixels[x - 1, y][3] == 0
                    or pixels[x + 1, y][3] == 0
                    or pixels[x, y - 1][3] == 0
                    or pixels[x, y + 1][3] == 0
                ):
                    to_clear.append((x, y))
    for x, y in to_clear:
        pixels[x, y] = (0, 0, 0, 0)

    return rgba


def detect_horizontal_spans(rgba: Image.Image, expected_count: int) -> List[Tuple[int, int]]:
    """
    Find exact expected_count horizontal spans without over-merging tight rows.
    """
    w, h = rgba.size
    pixels = rgba.load()

    col_counts = [0] * w
    for x in range(w):
        count = 0
        for y in range(h):
            if pixels[x, y][3] > 20:
                count += 1
        col_counts[x] = count

    # Treat columns with <= 2 opaque pixels as empty (filters stray JPEG speckles)
    min_col_px = 3
    spans: List[List[int]] = []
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

    # Drop isolated tiny noise spans (e.g., far-off corner marks) while keeping close particles
    areas = [sum(col_counts[x] for x in range(s[0], s[1] + 1)) for s in spans]
    max_area = max(areas) if areas else 1
    filtered: List[List[int]] = []
    for i, (s, a) in enumerate(zip(spans, areas)):
        if a >= max_area * 0.02:
            filtered.append(s)
            continue
        # Keep tiny fragments only if they sit close (< 2.5% width) to a real sprite
        near_left = i > 0 and (s[0] - spans[i - 1][1]) < int(w * 0.025)
        near_right = i + 1 < len(spans) and (spans[i + 1][0] - s[1]) < int(w * 0.025)
        if near_left or near_right:
            filtered.append(s)

    # Merge the smallest gaps first (e.g., Forge+Anvil or floating embers) down to expected_count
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

    # Safety fallback: if two sprites barely touched, split the widest span at its thinnest valley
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


def normalize_sprite(
    sprite: Image.Image,
    target_size: Tuple[int, int],
    pad_x: int = 2,
    pad_bottom: int = 2,
    nearest: bool = False,
) -> Image.Image:
    bbox = sprite.getbbox()
    if bbox is None:
        return Image.new("RGBA", target_size, (0, 0, 0, 0))

    cropped = sprite.crop(bbox)
    cw, ch = cropped.size
    tw, th = target_size

    avail_w = max(1, tw - pad_x * 2)
    avail_h = max(1, th - pad_bottom - pad_x)
    scale = min(avail_w / cw, avail_h / ch)

    new_w = max(1, int(round(cw * scale)))
    new_h = max(1, int(round(ch * scale)))

    resample = Image.Resampling.NEAREST if nearest else Image.Resampling.LANCZOS
    resized = cropped.resize((new_w, new_h), resample)

    canvas = Image.new("RGBA", target_size, (0, 0, 0, 0))
    paste_x = (tw - new_w) // 2
    paste_y = th - pad_bottom - new_h
    canvas.paste(resized, (paste_x, paste_y), resized)
    return canvas


def process_sheet(key: str, target_size: Tuple[int, int], threshold: int, nearest: bool) -> bool:
    cfg = SHEETS[key]
    stem = str(cfg["stem"])
    out_dir = Path(cfg["out_dir"])
    names: List[str] = list(cfg["names"])  # type: ignore[arg-type]

    sheet_path = find_sheet_file(stem)
    if sheet_path is None:
        print(f"[SKIP] {key}: raw_assets/{stem}.(png|jpg|webp) not found")
        return False

    print(f"[PROC] {key}: {sheet_path.name} -> {out_dir.relative_to(REPO_ROOT)} ({target_size[0]}x{target_size[1]})")
    img = Image.open(sheet_path)
    rgba = remove_white_background(img, threshold=threshold)

    spans = detect_horizontal_spans(rgba, expected_count=len(names))
    if len(spans) != len(names):
        print(f"[WARN] {key}: detected {len(spans)} sprites, expected {len(names)}.")
        return False

    out_dir.mkdir(parents=True, exist_ok=True)
    h = rgba.height
    for name, (x0, x1) in zip(names, spans):
        raw_slice = rgba.crop((x0, 0, x1 + 1, h))
        final_sprite = normalize_sprite(raw_slice, target_size, nearest=nearest)
        dest = out_dir / f"{name}.png"
        final_sprite.save(dest, "PNG")
        print(f"       saved {dest.relative_to(REPO_ROOT)}")

    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Slice Ashen Covenant sprite sheets.")
    parser.add_argument("--only", choices=list(SHEETS.keys()))
    parser.add_argument("--npc-size", type=parse_size, default=None)
    parser.add_argument("--prop-size", type=parse_size, default=None)
    parser.add_argument("--creature-size", type=parse_size, default=None)
    parser.add_argument("--threshold", type=int, default=226)
    parser.add_argument("--nearest", action="store_true")
    args = parser.parse_args()

    size_overrides = {
        "npcs": args.npc_size,
        "props": args.prop_size,
        "creatures": args.creature_size,
    }

    keys = [args.only] if args.only else list(SHEETS.keys())
    any_ok = False
    for key in keys:
        size = size_overrides[key] or SHEETS[key]["default_size"]  # type: ignore[assignment]
        if process_sheet(key, size, threshold=args.threshold, nearest=args.nearest):
            any_ok = True

    return 0 if any_ok else 1


if __name__ == "__main__":
    sys.exit(main())
#!/usr/bin/env python3
"""
Convert a rendered spritesheet PNG into a compact, high-quality WebP (lossy alpha-safe Q92)
and update sheet.json meta.image accordingly.

Usage:
    python tools/3d-pipeline/optimize_sheet.py packages/client/public/assets/characters/tagi
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image


def optimize_folder(folder: Path, quality: int = 94) -> None:
    png_path = folder / "sheet.png"
    webp_path = folder / "sheet.webp"
    json_path = folder / "sheet.json"

    if not png_path.exists():
        raise FileNotFoundError(f"Missing {png_path}")
    if not json_path.exists():
        raise FileNotFoundError(f"Missing {json_path}")

    png_size = png_path.stat().st_size
    with Image.open(png_path) as img:
        rgba = img.convert("RGBA")
        rgba.save(webp_path, format="WEBP", quality=quality, method=6, alpha_quality=100)

    webp_size = webp_path.stat().st_size
    payload = json.loads(json_path.read_text(encoding="utf-8"))
    payload.setdefault("meta", {})["image"] = "sheet.webp"
    payload["meta"]["format"] = "RGBA8888"
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    png_path.unlink()
    ratio = (1.0 - webp_size / max(1, png_size)) * 100.0
    print(f"[OK] {png_path.name} ({png_size/1024:.0f} KB) -> {webp_path.name} ({webp_size/1024:.0f} KB, -{ratio:.1f}%)")


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python tools/3d-pipeline/optimize_sheet.py <character_assets_folder> [quality]")
        sys.exit(1)
    folder = Path(sys.argv[1]).resolve()
    quality = int(sys.argv[2]) if len(sys.argv) >= 3 else 94
    optimize_folder(folder, quality=quality)


if __name__ == "__main__":
    main()

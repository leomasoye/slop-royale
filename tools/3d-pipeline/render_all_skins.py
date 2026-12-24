#!/usr/bin/env python3
"""
Batch render all 7 Slop Royale 3D character skin spritesheets using Blender 5.3 headless
and convert the output PNG atlases to optimized RGBA WebP.

Usage:
    python tools/3d-pipeline/render_all_skins.py
    python tools/3d-pipeline/render_all_skins.py --only aleix_dark_arc,yso_shadow_panther
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")

SKINS = [
    ("aleix_dark_arc", "aleix", "greatsword"),
    ("viktor_unhooded", "viktor", "daggers"),
    ("elza_silver_frost", "elza", "none"),
    ("saasha_scarlet", "saasha", "bow"),
    ("pauwl_abyssal_pirate", "pauwl", "dual_axes"),
    ("al_homeland_bastion", "al", "none"),
    ("yso_shadow_panther", "yso", "none"),
]


def main() -> None:
    parser = argparse.ArgumentParser(description="Batch render 3D skin spritesheets.")
    parser.add_argument(
        "--only",
        default=None,
        help="Comma-separated list of skin IDs to render (default: all 7)",
    )
    parser.add_argument("--frame-size", type=int, default=256)
    parser.add_argument("--outline-px", type=int, default=2)
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    render_script = repo_root / "tools" / "3d-pipeline" / "render_spritesheet.py"
    optimize_script = repo_root / "tools" / "3d-pipeline" / "optimize_sheet.py"

    if not BLENDER_EXE.exists():
        print(f"[ERROR] Blender not found at {BLENDER_EXE}", file=sys.stderr)
        sys.exit(1)

    selected = None
    if args.only:
        selected = {s.strip().lower() for s in args.only.split(",") if s.strip()}

    targets = [t for t in SKINS if selected is None or t[0] in selected]
    if not targets:
        print("[ERROR] No matching skins selected.", file=sys.stderr)
        sys.exit(1)

    total_t0 = time.time()
    for idx, (skin_id, char_id, weapon) in enumerate(targets, 1):
        model_dir = repo_root / "tools" / "3d-pipeline" / "models" / char_id
        assets_dir = (
            repo_root
            / "packages"
            / "client"
            / "public"
            / "assets"
            / "characters"
            / char_id
            / "skins"
            / skin_id
        )
        preview_dir = repo_root / "tools" / "3d-pipeline" / "output" / f"{char_id}_{skin_id}"
        print(f"\n[{idx}/{len(targets)}] Rendering skin {skin_id} (char={char_id}, weapon={weapon}) ...", flush=True)
        t0 = time.time()

        cmd_render = [
            str(BLENDER_EXE),
            "--background",
            "--python",
            str(render_script),
            "--",
            "--id",
            char_id,
            "--skin",
            skin_id,
            "--input",
            str(model_dir),
            "--out-assets",
            str(assets_dir),
            "--out-preview",
            str(preview_dir),
            "--weapon",
            weapon,
            "--frame-size",
            str(args.frame_size),
            "--outline-px",
            str(args.outline_px),
        ]
        res = subprocess.run(cmd_render, cwd=str(repo_root))
        if res.returncode != 0:
            print(f"[FAIL] Blender render failed for {skin_id} (exit {res.returncode})", file=sys.stderr)
            sys.exit(res.returncode)

        cmd_opt = [sys.executable, str(optimize_script), str(assets_dir)]
        res_opt = subprocess.run(cmd_opt, cwd=str(repo_root))
        if res_opt.returncode != 0:
            print(f"[FAIL] WebP optimization failed for {skin_id} (exit {res_opt.returncode})", file=sys.stderr)
            sys.exit(res_opt.returncode)

        print(f"[DONE] {skin_id} finished in {time.time() - t0:.1f}s", flush=True)

    print(f"\n[ALL OK] Rendered {len(targets)} skin(s) in {time.time() - total_t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()

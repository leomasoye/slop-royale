#!/usr/bin/env python3
"""
Batch re-render all 14 Slop Royale 3D characters using Blender 5.3 headless
and convert the output PNG atlases to optimized RGBA WebP.

Usage:
    python tools/3d-pipeline/render_all_characters.py
    python tools/3d-pipeline/render_all_characters.py --only al,elza,drogon
"""

from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")

ROSTER = [
    ("tagi", "none"),
    ("leoy", "sword"),
    ("aleix", "greatsword"),
    ("viktor", "daggers"),
    ("drogon", "none"),
    ("saasha", "bow"),
    ("antonn", "spear"),
    ("al", "none"),
    ("lantoin", "staff"),
    ("elza", "none"),
    ("yso", "none"),
    ("pauwl", "dual_axes"),
    ("eeve", "none"),
    ("batys", "kunai"),
    ("samael", "none"),
]


def main() -> None:
    parser = argparse.ArgumentParser(description="Batch render 3D character spritesheets.")
    parser.add_argument(
        "--only",
        default=None,
        help="Comma-separated list of character IDs to render (default: all 14)",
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

    targets = [(cid, w) for cid, w in ROSTER if selected is None or cid in selected]
    if not targets:
        print("[ERROR] No matching characters selected.", file=sys.stderr)
        sys.exit(1)

    total_t0 = time.time()
    for idx, (cid, weapon) in enumerate(targets, 1):
        model_dir = repo_root / "tools" / "3d-pipeline" / "models" / cid
        assets_dir = repo_root / "packages" / "client" / "public" / "assets" / "characters" / cid
        print(f"\n[{idx}/{len(targets)}] Rendering {cid} (weapon={weapon}) ...", flush=True)
        t0 = time.time()

        cmd_render = [
            str(BLENDER_EXE),
            "--background",
            "--python",
            str(render_script),
            "--",
            "--id",
            cid,
            "--input",
            str(model_dir),
            "--weapon",
            weapon,
            "--frame-size",
            str(args.frame_size),
            "--outline-px",
            str(args.outline_px),
        ]
        res = subprocess.run(cmd_render, cwd=str(repo_root))
        if res.returncode != 0:
            print(f"[FAIL] Blender render failed for {cid} (exit {res.returncode})", file=sys.stderr)
            sys.exit(res.returncode)

        cmd_opt = [sys.executable, str(optimize_script), str(assets_dir)]
        res_opt = subprocess.run(cmd_opt, cwd=str(repo_root))
        if res_opt.returncode != 0:
            print(f"[FAIL] WebP optimization failed for {cid} (exit {res_opt.returncode})", file=sys.stderr)
            sys.exit(res_opt.returncode)

        print(f"[DONE] {cid} finished in {time.time() - t0:.1f}s", flush=True)

    print(f"\n[ALL OK] Rendered {len(targets)} character(s) in {time.time() - total_t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()

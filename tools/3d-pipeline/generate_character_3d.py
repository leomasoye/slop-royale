#!/usr/bin/env python3
"""
Memory-safe 3-subprocess orchestrator for local Hunyuan3D-2 character generation.

For each character ID:
  1. hy3d_shape_worker.py  (venv Python) -> output/<id>/ref_cutout.png + raw_shape.glb
  2. hy3d_paint_worker.py  (venv Python) -> output/<id>/raw_textured.glb
  3. prepare_mixamo_fbx.py (Blender 5.3) -> models/<id>/<id>.glb + <id>-for-mixamo.fbx + model_turnaround.png

Usage:
    python tools/3d-pipeline/generate_character_3d.py --ids leoy
    python tools/3d-pipeline/generate_character_3d.py --all-missing
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from pathlib import Path

PROTECTED_LIVE_IDS = {"tagi", "aleix", "antonn"}
MISSING_ROSTER_IDS = [
    "leoy",
    "pauwl",
    "saasha",
    "batys",
    "al",
    "lantoin",
    "elza",
    "eeve",
    "drogon",
    "yso",
]
DEFAULT_BLENDER = r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe"


def run_step(label: str, cmd: list[str], env: dict[str, str]) -> None:
    print(f"\n=== [{label}] ===")
    print(" ".join(cmd), flush=True)
    t0 = time.time()
    proc = subprocess.run(cmd, env=env)
    dt = time.time() - t0
    if proc.returncode != 0:
        raise RuntimeError(f"Step '{label}' failed with exit code {proc.returncode} after {dt:.1f}s")
    print(f"=== [{label}] DONE in {dt:.1f}s ===", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate 3D character GLB + Mixamo FBX locally via Hunyuan3D-2.")
    parser.add_argument("--ids", nargs="+", default=[], help="Character IDs to generate")
    parser.add_argument("--all-missing", action="store_true", help="Generate all 10 characters missing 3D models")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--yaw-fix", type=float, default=0.0, help="Z yaw fix in degrees for Blender export")
    parser.add_argument("--cutout-mode", choices=["auto", "floodfill", "rembg"], default="floodfill")
    parser.add_argument("--octree-res", type=int, default=320)
    parser.add_argument("--shape-steps", type=int, default=16)
    parser.add_argument("--paint-steps", type=int, default=16)
    parser.add_argument("--skip-shape", action="store_true")
    parser.add_argument("--skip-paint", action="store_true")
    parser.add_argument("--blender", default=DEFAULT_BLENDER)
    parser.add_argument("--allow-protected", action="store_true")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parents[2]
    pipeline_dir = repo_root / "tools" / "3d-pipeline"
    engine_dir = pipeline_dir / ".engine"
    venv_python = engine_dir / "venv" / "Scripts" / "python.exe"

    if not venv_python.exists():
        raise FileNotFoundError(f"Pipeline venv not found: {venv_python}")
    if not Path(args.blender).exists():
        raise FileNotFoundError(f"Blender executable not found: {args.blender}")

    target_ids = list(args.ids)
    if args.all_missing:
        for cid in MISSING_ROSTER_IDS:
            if cid not in target_ids:
                target_ids.append(cid)
    if not target_ids:
        parser.error("Provide --ids <id...> or --all-missing")

    for cid in target_ids:
        if cid in PROTECTED_LIVE_IDS and not args.allow_protected:
            raise ValueError(f"Refusing to overwrite live animated character '{cid}' (pass --allow-protected to override).")

    env = os.environ.copy()
    env["HF_HOME"] = str(engine_dir / "hf_cache")
    env["HUGGINGFACE_HUB_CACHE"] = str(engine_dir / "hf_cache" / "hub")
    env["U2NET_HOME"] = str(engine_dir / "u2net")
    env["HF_HUB_OFFLINE"] = "1"
    env["TRANSFORMERS_OFFLINE"] = "1"
    env["PYTHONUNBUFFERED"] = "1"

    for cid in target_ids:
        ref_path = pipeline_dir / "refs" / f"{cid}-apose-front.png"
        if not ref_path.exists():
            raise FileNotFoundError(f"Missing A-pose reference image: {ref_path}")

        out_dir = pipeline_dir / "output" / cid
        out_dir.mkdir(parents=True, exist_ok=True)
        raw_shape = out_dir / "raw_shape.glb"
        raw_textured = out_dir / "raw_textured.glb"
        cutout = out_dir / "ref_cutout.png"

        print(f"\n##################################################")
        print(f"# Generating 3D character: {cid}")
        print(f"##################################################", flush=True)

        if not args.skip_shape:
            run_step(
                f"{cid}:1-shape",
                [
                    str(venv_python),
                    str(pipeline_dir / "hy3d_shape_worker.py"),
                    "--id", cid,
                    "--ref", str(ref_path),
                    "--cutout-out", str(cutout),
                    "--mesh-out", str(raw_shape),
                    "--cutout-mode", args.cutout_mode,
                    "--octree-res", str(args.octree_res),
                    "--steps", str(args.shape_steps),
                    "--seed", str(args.seed),
                ],
                env=env,
            )

        if not args.skip_paint:
            run_step(
                f"{cid}:2-paint",
                [
                    str(venv_python),
                    str(pipeline_dir / "hy3d_paint_worker.py"),
                    "--id", cid,
                    "--image", str(cutout),
                    "--mesh-in", str(raw_shape),
                    "--mesh-out", str(raw_textured),
                    "--steps", str(args.paint_steps),
                    "--seed", str(args.seed),
                ],
                env=env,
            )

        run_step(
            f"{cid}:3-blender-export",
            [
                args.blender,
                "--background",
                "--python", str(pipeline_dir / "prepare_mixamo_fbx.py"),
                "--",
                "--id", cid,
                "--input", str(raw_textured),
                "--yaw-fix", str(args.yaw_fix),
            ],
            env=env,
        )

    print(f"\n[ALL DONE] Generated {len(target_ids)} character(s): {', '.join(target_ids)}")


if __name__ == "__main__":
    main()

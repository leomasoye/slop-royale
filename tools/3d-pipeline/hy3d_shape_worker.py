#!/usr/bin/env python3
"""
Isolated subprocess worker for Hunyuan3D-2mini-turbo shape generation.
Uses meta-device instantiation + safetensors assign=True so model loading allocates
~0 extra CPU RAM and stays well under 4.5 GB VRAM on 6 GB VRAM / 16 GB RAM Windows machines.
"""

from __future__ import annotations

import argparse
import gc
import os
from pathlib import Path

import numpy as np
import torch
import yaml
from PIL import Image


def floodfill_white_cutout(img_rgb: Image.Image, white_thresh: int = 28) -> Image.Image:
    import cv2

    rgb = np.array(img_rgb.convert("RGB"))
    h, w, _ = rgb.shape

    diff = 255.0 - rgb.astype(np.float32)
    dist_white = np.sqrt(np.sum(diff * diff, axis=2))
    is_near_white = (dist_white < float(white_thresh)).astype(np.uint8)

    _, labels = cv2.connectedComponents(is_near_white, connectivity=4)
    border_labels = set()
    border_labels.update(labels[0, :].tolist())
    border_labels.update(labels[h - 1, :].tolist())
    border_labels.update(labels[:, 0].tolist())
    border_labels.update(labels[:, w - 1].tolist())
    border_labels.discard(0)

    is_bg = np.isin(labels, list(border_labels))
    alpha = np.where(is_bg, 0, 255).astype(np.uint8)

    kernel = np.ones((3, 3), np.uint8)
    eroded = cv2.erode(alpha, kernel, iterations=1)
    edge_zone = (alpha > 0) & (eroded == 0)
    bright_edge = edge_zone & (dist_white < 120.0)
    alpha[bright_edge] = np.clip((dist_white[bright_edge] / 120.0) * 255.0, 0, 255).astype(np.uint8)

    rgba = np.dstack([rgb, alpha])
    return Image.fromarray(rgba, mode="RGBA")


def remove_background(ref_path: Path, mode: str) -> Image.Image:
    # CRITICAL: Always convert to RGB first — Slop Royale RGBA refs have opaque white [255,255,255,255] backgrounds!
    img_rgb = Image.open(ref_path).convert("RGB")

    if mode == "rembg":
        from hy3dgen.rembg import BackgroundRemover
        rembg = BackgroundRemover()
        out = rembg(img_rgb)
        del rembg
        gc.collect()
        return out

    arr = np.array(img_rgb)
    corners = [arr[2, 2], arr[2, -3], arr[-3, 2], arr[-3, -3]]
    if np.mean(corners) > 235.0:
        return floodfill_white_cutout(img_rgb)

    from hy3dgen.rembg import BackgroundRemover
    rembg = BackgroundRemover()
    out = rembg(img_rgb)
    del rembg
    gc.collect()
    return out


def pad_square_cutout(rgba: Image.Image, border_ratio: float = 0.10) -> Image.Image:
    arr = np.array(rgba)
    ys, xs = np.where(arr[:, :, 3] > 16)
    if ys.size == 0:
        raise ValueError("Cutout image is fully transparent!")
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    crop = rgba.crop((x0, y0, x1, y1))
    cw, ch = crop.size
    side = int(max(cw, ch) * (1.0 + 2.0 * border_ratio))
    canvas = Image.new("RGBA", (side, side), (255, 255, 255, 0))
    canvas.paste(crop, ((side - cw) // 2, (side - ch) // 2))
    return canvas


def load_pipeline_meta_fp16(model_id: str, subfolder: str, dtype: torch.dtype):
    import huggingface_hub
    import safetensors.torch
    from hy3dgen.shapegen.pipelines import Hunyuan3DDiTFlowMatchingPipeline, instantiate_from_config

    snap_dir = huggingface_hub.snapshot_download(
        repo_id=model_id,
        allow_patterns=[f"{subfolder}/*"],
        local_files_only=True,
    )
    config_path = os.path.join(snap_dir, subfolder, "config.yaml")
    ckpt_path = os.path.join(snap_dir, subfolder, "model.fp16.safetensors")

    with open(config_path, "r") as f:
        config = yaml.safe_load(f)

    # Zero-RAM meta instantiation (no FP32 random weight init on CPU!)
    with torch.device("meta"):
        model = instantiate_from_config(config["model"])
        conditioner = instantiate_from_config(config["conditioner"])

    image_processor = instantiate_from_config(config["image_processor"])
    scheduler = instantiate_from_config(config["scheduler"])

    # Stream tensors directly from safetensors into modules
    st = safetensors.torch.load_file(ckpt_path, device="cpu")
    model_sd, cond_sd = {}, {}
    for k, v in st.items():
        prefix, rest = k.split(".", 1)
        if prefix == "model":
            model_sd[rest] = v
        elif prefix == "conditioner":
            cond_sd[rest] = v
    del st

    model.load_state_dict(model_sd, assign=True)
    del model_sd
    gc.collect()
    model.to(device="cuda", dtype=dtype)
    torch.cuda.empty_cache()

    if cond_sd:
        conditioner.load_state_dict(cond_sd, assign=True)
        del cond_sd
    conditioner.to(device="cpu", dtype=dtype)
    gc.collect()

    # Move conditioner to CUDA only for its single image-encoding pass, then back to CPU
    def _cond_pre_hook(mod, inputs):
        mod.to("cuda")
        return tuple(a.to("cuda") if torch.is_tensor(a) else a for a in inputs)

    def _cond_post_hook(mod, inputs, output):
        mod.to("cpu")
        torch.cuda.empty_cache()
        return output

    conditioner.register_forward_pre_hook(_cond_pre_hook)
    conditioner.register_forward_hook(_cond_post_hook)

    # Load turbo ShapeVAE directly (replaces unused encoder VAE from main ckpt)
    from hy3dgen.shapegen.models.autoencoders import ShapeVAE
    vae = ShapeVAE.from_pretrained(
        model_id,
        subfolder="hunyuan3d-vae-v2-mini-turbo",
        use_safetensors=True,
        device="cuda",
    )
    vae.to(dtype=dtype)

    # Instantiate without calling self.to("cuda") which would pin conditioner in VRAM
    pipe = Hunyuan3DDiTFlowMatchingPipeline.__new__(Hunyuan3DDiTFlowMatchingPipeline)
    pipe.vae = vae
    pipe.model = model
    pipe.scheduler = scheduler
    pipe.conditioner = conditioner
    pipe.image_processor = image_processor
    pipe.device = torch.device("cuda")
    pipe.dtype = dtype
    pipe.kwargs = dict(
        from_pretrained_kwargs=dict(
            model_path=model_id,
            subfolder=subfolder,
            use_safetensors=True,
            variant="fp16",
            dtype=dtype,
            device="cuda",
        )
    )
    return pipe


def main() -> None:
    parser = argparse.ArgumentParser(description="Hunyuan3D-2mini-turbo shape worker")
    parser.add_argument("--id", required=True)
    parser.add_argument("--ref", required=True)
    parser.add_argument("--cutout-out", required=True)
    parser.add_argument("--mesh-out", required=True)
    parser.add_argument("--cutout-mode", choices=["auto", "floodfill", "rembg"], default="floodfill")
    parser.add_argument("--octree-res", type=int, default=256)
    parser.add_argument("--steps", type=int, default=8)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--max-faces", type=int, default=18000)
    parser.add_argument("--model-id", default="tencent/Hunyuan3D-2mini")
    parser.add_argument("--subfolder", default="hunyuan3d-dit-v2-mini-turbo")
    args = parser.parse_args()

    ref_path = Path(args.ref)
    cutout_out = Path(args.cutout_out)
    mesh_out = Path(args.mesh_out)
    cutout_out.parent.mkdir(parents=True, exist_ok=True)
    mesh_out.parent.mkdir(parents=True, exist_ok=True)

    print(f"[SHAPE] {args.id}: cutting out background (mode={args.cutout_mode}) from {ref_path}", flush=True)
    cutout = remove_background(ref_path, args.cutout_mode)
    cutout = pad_square_cutout(cutout, border_ratio=0.10)
    cutout.save(cutout_out)
    print(f"[SHAPE] {args.id}: saved cutout {cutout.size} -> {cutout_out}", flush=True)

    print(f"[SHAPE] {args.id}: loading {args.model_id}/{args.subfolder} (meta+fp16)...", flush=True)
    pipeline = load_pipeline_meta_fp16(args.model_id, args.subfolder, torch.float16)
    pipeline.enable_flashvdm(enabled=True, mc_algo="mc", replace_vae=False)
    pipeline.vae.to(dtype=torch.float16)

    print(f"[SHAPE] {args.id}: generating mesh (steps={args.steps}, octree={args.octree_res}, seed={args.seed})...", flush=True)
    generator = torch.Generator(device="cuda").manual_seed(args.seed)
    mesh = pipeline(
        image=cutout,
        num_inference_steps=args.steps,
        octree_resolution=args.octree_res,
        num_chunks=20000,
        generator=generator,
        output_type="trimesh",
    )[0]

    del pipeline
    gc.collect()
    torch.cuda.empty_cache()

    print(f"[SHAPE] {args.id}: raw mesh verts={len(mesh.vertices)} faces={len(mesh.faces)}", flush=True)

    try:
        import trimesh
        # Keep only the single largest connected body component
        # (eliminates stray floating blobs BEFORE decimation & xatlas UV wrap!)
        parts = mesh.split(only_watertight=False)
        if len(parts) > 1:
            parts.sort(key=lambda m: len(m.faces), reverse=True)
            removed = len(parts) - 1
            mesh = parts[0]
            print(f"[SHAPE] {args.id}: removed {removed} floating island(s), kept main body ({len(mesh.faces)} faces)", flush=True)

        from hy3dgen.shapegen import DegenerateFaceRemover, FaceReducer, FloaterRemover
        mesh = FloaterRemover()(mesh)
        mesh = DegenerateFaceRemover()(mesh)
        mesh = FaceReducer()(mesh, max_facenum=args.max_faces)
        print(f"[SHAPE] {args.id}: pymeshlab cleaned verts={len(mesh.vertices)} faces={len(mesh.faces)}", flush=True)
    except Exception as e:
        print(f"[SHAPE] {args.id}: pymeshlab cleanup skipped ({e}); keeping trimesh output", flush=True)

    mesh.export(str(mesh_out))
    print(f"[SHAPE] {args.id}: saved {mesh_out} ({mesh_out.stat().st_size / 1024:.0f} KB)", flush=True)


if __name__ == "__main__":
    main()

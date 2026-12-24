#!/usr/bin/env python3
"""
Isolated subprocess worker for Hunyuan3D-Paint-v2-0-turbo texturing.

Memory-safe loader for 6 GB VRAM / 16 GB RAM Windows machines:
  - Skips the 1.3B Delight model and unused text_encoder / image_encoder
  - Loads unet/diffusion_pytorch_model.safetensors (3.55 GB fp16) directly on meta device
    (avoids the 7.0 GB FP32 .bin + 7.0 GB deepcopy crash)
  - Keeps unet.unet on CUDA (~1.77 GB VRAM) and hooks unet.unet_dual to CPU (~1.77 GB RAM)
    except during its single step-0 reference pass
  - Preserves RGBA mode so HunyuanPaintPipeline composites onto its training mid-gray bg
"""

from __future__ import annotations

import argparse
import gc
import json
import os
from pathlib import Path

import numpy as np
import torch
import trimesh
from PIL import Image


def recenter_rgba(image: Image.Image, border_ratio: float = 0.2) -> Image.Image:
    image = image.convert("RGBA")
    alpha = np.array(image)[:, :, 3]
    non_zero = np.argwhere(alpha > 0)
    if non_zero.size == 0:
        raise ValueError("Cutout image is fully transparent")
    min_row, min_col = non_zero.min(axis=0)
    max_row, max_col = non_zero.max(axis=0)
    cropped = image.crop((min_col, min_row, max_col + 1, max_row + 1))

    w, h = cropped.size
    bw = int(w * border_ratio)
    bh = int(h * border_ratio)
    nw, nh = w + 2 * bw, h + 2 * bh
    sq = max(nw, nh)
    canvas = Image.new("RGBA", (sq, sq), (255, 255, 255, 0))
    canvas.paste(cropped, ((sq - nw) // 2 + bw, (sq - nh) // 2 + bh))
    return canvas


def main() -> None:
    parser = argparse.ArgumentParser(description="Hunyuan3D-Paint-v2-0-turbo texture worker")
    parser.add_argument("--id", required=True)
    parser.add_argument("--image", required=True, help="Clean RGBA cutout image")
    parser.add_argument("--mesh-in", required=True, help="Input untextured GLB")
    parser.add_argument("--mesh-out", required=True, help="Output textured GLB")
    parser.add_argument("--steps", type=int, default=16)
    parser.add_argument("--render-size", type=int, default=512)
    parser.add_argument("--texture-size", type=int, default=1024)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--model-id", default="tencent/Hunyuan3D-2")
    parser.add_argument("--subfolder", default="hunyuan3d-paint-v2-0-turbo")
    args = parser.parse_args()

    mesh_out = Path(args.mesh_out)
    mesh_out.parent.mkdir(parents=True, exist_ok=True)

    import huggingface_hub
    import safetensors.torch
    from diffusers import AutoencoderKL, LCMScheduler, UNet2DConditionModel
    from transformers import CLIPImageProcessor

    from hy3dgen.texgen.differentiable_renderer.mesh_render import MeshRender
    from hy3dgen.texgen.hunyuanpaint.pipeline import HunyuanPaintPipeline
    from hy3dgen.texgen.hunyuanpaint.unet.modules import UNet2p5DConditionModel
    from hy3dgen.texgen.pipelines import Hunyuan3DTexGenConfig
    from hy3dgen.texgen.utils.uv_warp_utils import mesh_uv_wrap

    snapshot_dir = huggingface_hub.snapshot_download(
        repo_id=args.model_id,
        allow_patterns=[f"{args.subfolder}/*"],
        local_files_only=True,
    )
    ckpt_dir = os.path.join(snapshot_dir, args.subfolder)
    print(f"[PAINT] {args.id}: using cached weights {ckpt_dir}", flush=True)

    # 1) Load UNet2p5DConditionModel from fp16 safetensors via meta device (zero FP32 init)
    print(f"[PAINT] {args.id}: loading UNet2p5D (meta + fp16 safetensors)...", flush=True)
    with open(os.path.join(ckpt_dir, "unet", "config.json"), "r", encoding="utf-8") as f:
        unet_cfg = json.load(f)
    with torch.device("meta"):
        base_unet = UNet2DConditionModel(**unet_cfg)
        unet = UNet2p5DConditionModel(base_unet)

    st_path = os.path.join(ckpt_dir, "unet", "diffusion_pytorch_model.safetensors")
    st = safetensors.torch.load_file(st_path, device="cpu")
    # Drop unused IP-Adapter keys present in the turbo safetensors export
    st = {k: v for k, v in st.items() if "image_proj_model" not in k and "to_k_ip" not in k and "to_v_ip" not in k}
    missing, unexpected = unet.load_state_dict(st, strict=False, assign=True)
    if missing:
        raise RuntimeError(f"Missing UNet2p5D weights: {missing[:10]}")
    if unexpected:
        print(f"[PAINT] {args.id}: ignored {len(unexpected)} extra keys: {unexpected[:4]}", flush=True)
    del st
    gc.collect()

    # Keep main denoising stream on CUDA (~1.77 GB VRAM), keep unet_dual on CPU (~1.77 GB RAM)
    unet.unet.to("cuda", dtype=torch.float16)
    unet.unet_dual.to("cpu", dtype=torch.float16)
    torch.cuda.empty_cache()

    def _dual_pre_hook(mod, inputs, kwargs):
        mod.to("cuda")
        new_args = tuple(a.to("cuda") if torch.is_tensor(a) else a for a in inputs)
        new_kwargs = {k: (v.to("cuda") if torch.is_tensor(v) else v) for k, v in kwargs.items()}
        return new_args, new_kwargs

    def _dual_post_hook(mod, inputs, output):
        mod.to("cpu")
        torch.cuda.empty_cache()
        return output

    unet.unet_dual.register_forward_pre_hook(_dual_pre_hook, with_kwargs=True)
    unet.unet_dual.register_forward_hook(_dual_post_hook)

    # 2) Load VAE (~160 MB VRAM), scheduler, and feature extractor (skip unused text/image encoders)
    print(f"[PAINT] {args.id}: loading VAE + scheduler...", flush=True)
    vae = AutoencoderKL.from_pretrained(
        os.path.join(ckpt_dir, "vae"),
        torch_dtype=torch.float16,
        low_cpu_mem_usage=True,
    ).to("cuda")
    if hasattr(vae, "enable_slicing"):
        vae.enable_slicing()
    if hasattr(vae, "enable_tiling"):
        vae.enable_tiling()

    scheduler = LCMScheduler.from_pretrained(
        os.path.join(ckpt_dir, "scheduler"),
        timestep_spacing="trailing",
    )
    feature_extractor = CLIPImageProcessor.from_pretrained(
        os.path.join(ckpt_dir, "feature_extractor"),
    )

    pipe = HunyuanPaintPipeline(
        vae=vae,
        text_encoder=None,
        tokenizer=None,
        unet=unet,
        scheduler=scheduler,
        feature_extractor=feature_extractor,
    )
    pipe.set_turbo(True)
    pipe.set_progress_bar_config(disable=True)
    # Ensure _execution_device stays 'cuda' even though unet_dual rests on CPU
    type(pipe)._execution_device = property(lambda self: torch.device("cuda"))

    # 3) Render multiview normal & position conditioning maps
    config = Hunyuan3DTexGenConfig("", ckpt_dir, args.subfolder)
    config.render_size = args.render_size
    config.texture_size = args.texture_size

    render = MeshRender(
        default_resolution=config.render_size,
        texture_size=config.texture_size,
    )

    print(f"[PAINT] {args.id}: loading & UV-wrapping {args.mesh_in}...", flush=True)
    mesh = trimesh.load(args.mesh_in, force="mesh")
    mesh = mesh_uv_wrap(mesh)
    render.load_mesh(mesh)

    elevs = config.candidate_camera_elevs
    azims = config.candidate_camera_azims
    weights = config.candidate_view_weights

    print(f"[PAINT] {args.id}: rendering {len(azims)} normal & position maps at {args.render_size}px...", flush=True)
    normal_maps = [render.render_normal(e, a, use_abs_coor=True, return_type="pl") for e, a in zip(elevs, azims)]
    position_maps = [render.render_position(e, a, return_type="pl") for e, a in zip(elevs, azims)]

    # Keep RGBA so HunyuanPaintPipeline composites onto its training mid-gray (127,127,127) background!
    ref_rgba = Image.open(args.image).convert("RGBA")
    ref_rgba_512 = recenter_rgba(ref_rgba, border_ratio=0.2).resize((512, 512), Image.Resampling.LANCZOS)

    normal_imgs = [[m.resize((512, 512)) for m in normal_maps]]
    position_imgs = [[m.resize((512, 512)) for m in position_maps]]

    camera_info = [
        (((azim // 30) + 9) % 12) // {-20: 1, 0: 1, 20: 1, -90: 3, 90: 3}[elev]
        + {-20: 0, 0: 12, 20: 24, -90: 36, 90: 40}[elev]
        for azim, elev in zip(azims, elevs)
    ]

    torch.manual_seed(args.seed)
    gen = torch.Generator(device="cuda").manual_seed(args.seed)

    print(f"[PAINT] {args.id}: running multiview diffusion (turbo 10 LCM steps, 6 views @ 512px)...", flush=True)
    multiviews = pipe(
        [ref_rgba_512],
        num_inference_steps=args.steps,
        generator=gen,
        width=512,
        height=512,
        num_in_batch=len(azims),
        camera_info_gen=[camera_info],
        camera_info_ref=[[0]],
        normal_imgs=normal_imgs,
        position_imgs=position_imgs,
    ).images

    del pipe, unet, vae
    gc.collect()
    torch.cuda.empty_cache()

    print(f"[PAINT] {args.id}: baking {len(multiviews)} views into {args.texture_size}x{args.texture_size} texture...", flush=True)
    proj_textures, proj_cos_maps = [], []
    for view, elev, azim, w in zip(multiviews, elevs, azims, weights):
        view_resized = view.resize((config.render_size, config.render_size))
        tex, cos_map, _ = render.back_project(view_resized, elev, azim)
        cos_map = w * (cos_map ** config.bake_exp)
        proj_textures.append(tex)
        proj_cos_maps.append(cos_map)

    texture, trust_map = render.fast_bake_texture(proj_textures, proj_cos_maps)
    mask_np = ((trust_map > 1e-8).squeeze(-1).cpu().numpy() * 255).astype(np.uint8)

    print(f"[PAINT] {args.id}: inpainting seams & UV margins...", flush=True)
    texture_np = render.uv_inpaint(texture, mask_np)
    texture_t = torch.tensor(texture_np / 255.0).float().to(texture.device)
    render.set_texture(texture_t)
    textured_mesh = render.save_mesh()
    textured_mesh.export(str(mesh_out))
    print(f"[PAINT] {args.id}: saved {mesh_out} ({mesh_out.stat().st_size / 1024:.0f} KB)", flush=True)


if __name__ == "__main__":
    main()

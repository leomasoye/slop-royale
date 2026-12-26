#!/usr/bin/env python3
"""
Procedurally sculpt and render Slop Royale's 3D Royal Keep towers
(tower-blue.png, tower-red.png, tower-training.png) in Blender 5.3 headless
using the exact same golden-hour lighting, AgX color pipeline, and 42° camera
as the 3D character spritesheets.

Usage:
    blender --background --python-exit-code 1 --python tools/3d-pipeline/render_3d_towers.py
"""

from __future__ import annotations

import math
import tempfile
from pathlib import Path
from typing import List, Tuple

import bpy
import numpy as np
from mathutils import Euler, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "packages" / "client" / "public" / "assets" / "arena"
FRAME_W, FRAME_H = 1024, 1280
OUT_W, OUT_H = 768, 960


def _resize_axis_lanczos(arr: np.ndarray, axis: int, dst_n: int, a: int = 3) -> np.ndarray:
    """Fast O(N * taps) separable Lanczos-3 resize along a single axis (pure numpy)."""
    src_n = arr.shape[axis]
    if src_n == dst_n:
        return arr
    scale = max(1.0, src_n / float(dst_n))
    support = a * scale
    half_k = int(math.ceil(support))
    centers = (np.arange(dst_n, dtype=np.float64) + 0.5) * (src_n / float(dst_n)) - 0.5
    base = np.floor(centers).astype(np.int32)
    offsets = np.arange(-half_k + 1, half_k + 1, dtype=np.int32)
    idxs = base[:, None] + offsets[None, :]
    d = (idxs - centers[:, None]) / scale
    mask = np.abs(d) < a
    w = np.zeros_like(d, dtype=np.float64)
    w[mask & (np.abs(d) <= 1e-8)] = 1.0
    nz = mask & (np.abs(d) > 1e-8)
    px = np.pi * d[nz]
    w[nz] = (np.sin(px) / px) * (np.sin(px / a) / (px / a))
    w_sum = np.sum(w, axis=1, keepdims=True)
    w = (w / np.where(w_sum > 1e-8, w_sum, 1.0)).astype(np.float32)
    idxs = np.clip(idxs, 0, src_n - 1)

    if axis == 1:
        out = np.zeros((arr.shape[0], dst_n, arr.shape[2]), dtype=np.float32)
        for k in range(idxs.shape[1]):
            out += arr[:, idxs[:, k], :] * w[None, :, k, None]
        return out
    else:
        out = np.zeros((dst_n, arr.shape[1], arr.shape[2]), dtype=np.float32)
        for k in range(idxs.shape[1]):
            out += arr[idxs[:, k], :, :] * w[:, k, None, None]
        return out


def downscale_lanczos_rgba(rgba: np.ndarray, dst_w: int, dst_h: int) -> np.ndarray:
    """Premultiplied-alpha fast separable Lanczos-3 downscale (pure numpy)."""
    src_h, src_w, _ = rgba.shape
    if src_w == dst_w and src_h == dst_h:
        return rgba
    alpha = np.clip(rgba[:, :, 3:4], 0.0, 1.0)
    premult = np.concatenate([rgba[:, :, :3] * alpha, alpha], axis=-1).astype(np.float32)
    tmp = _resize_axis_lanczos(premult, axis=1, dst_n=dst_w, a=3)
    res = _resize_axis_lanczos(tmp, axis=0, dst_n=dst_h, a=3)
    out_a = np.clip(res[:, :, 3:4], 0.0, 1.0)
    safe_a = np.where(out_a > 1e-5, out_a, 1.0)
    out_rgb = np.where(out_a > 1e-5, np.clip(res[:, :, :3] / safe_a, 0.0, 1.0), 0.0)
    return np.concatenate([out_rgb, out_a], axis=-1).astype(np.float32)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(
    name: str,
    color: Tuple[float, float, float, float],
    roughness: float = 0.65,
    metallic: float = 0.0,
    noise_scale: float = 14.0,
    noise_var: float = 0.08,
    bump_strength: float = 0.14,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    spec = bsdf.inputs.get("Specular IOR Level") or bsdf.inputs.get("Specular")
    if spec:
        spec.default_value = 0.30

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = noise_scale
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])

    noise_hi = nt.nodes.new("ShaderNodeTexNoise")
    noise_hi.inputs["Scale"].default_value = noise_scale * 3.0
    noise_hi.inputs["Detail"].default_value = 6.0
    nt.links.new(tex_coord.outputs["Object"], noise_hi.inputs["Vector"])

    noise_mix = nt.nodes.new("ShaderNodeMix")
    noise_mix.data_type = "FLOAT"
    noise_mix.inputs["Factor"].default_value = 0.35
    nt.links.new(noise.outputs["Fac"], noise_mix.inputs[2])
    nt.links.new(noise_hi.outputs["Fac"], noise_mix.inputs[3])

    c_dark = (max(0.0, color[0] * (1.0 - noise_var)), max(0.0, color[1] * (1.0 - noise_var)), max(0.0, color[2] * (1.0 - noise_var)), 1.0)
    c_light = (min(1.0, color[0] * (1.0 + noise_var)), min(1.0, color[1] * (1.0 + noise_var)), min(1.0, color[2] * (1.0 + noise_var)), 1.0)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = c_dark
    mix.inputs[7].default_value = c_light
    nt.links.new(noise_mix.outputs[0], mix.inputs[0])

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = 0.45
    ao_mix = nt.nodes.new("ShaderNodeMix")
    ao_mix.data_type = "RGBA"
    ao_mix.blend_type = "MULTIPLY"
    ao_mix.inputs["Factor"].default_value = 0.48
    nt.links.new(mix.outputs[2], ao_mix.inputs[6])
    nt.links.new(ao.outputs["Color"], ao_mix.inputs[7])
    nt.links.new(ao_mix.outputs[2], bsdf.inputs["Base Color"])

    if bump_strength > 0.0:
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.025
        nt.links.new(noise_mix.outputs[0], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_beveled_box(
    name: str,
    size: Tuple[float, float, float],
    loc: Tuple[float, float, float],
    mat: bpy.types.Material,
    bevel_w: float = 0.04,
    rot: Tuple[float, float, float] = (0.0, 0.0, 0.0),
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_w > 0.0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel_w
        bev.segments = 2
    obj.data.materials.append(mat)
    return obj


def build_royal_tower(variant: str) -> None:
    if variant == "blue":
        roof_col = (0.06, 0.22, 0.78, 1.0)
        roof_hi = (0.11, 0.34, 0.92, 1.0)
        banner_col = (0.10, 0.30, 0.82, 1.0)
        trim_col = (0.86, 0.64, 0.16, 1.0)
        stone_base = (0.48, 0.50, 0.54, 1.0)
        stone_dark = (0.34, 0.36, 0.40, 1.0)
        wood_col = (0.34, 0.19, 0.09, 1.0)
    elif variant == "red":
        roof_col = (0.68, 0.08, 0.11, 1.0)
        roof_hi = (0.84, 0.15, 0.16, 1.0)
        banner_col = (0.72, 0.12, 0.14, 1.0)
        trim_col = (0.82, 0.56, 0.18, 1.0)
        stone_base = (0.44, 0.42, 0.42, 1.0)
        stone_dark = (0.30, 0.28, 0.30, 1.0)
        wood_col = (0.28, 0.15, 0.08, 1.0)
    else:  # training
        roof_col = (0.36, 0.38, 0.42, 1.0)
        roof_hi = (0.50, 0.44, 0.32, 1.0)
        banner_col = (0.78, 0.44, 0.10, 1.0)
        trim_col = (0.76, 0.54, 0.18, 1.0)
        stone_base = (0.52, 0.48, 0.40, 1.0)
        stone_dark = (0.38, 0.34, 0.28, 1.0)
        wood_col = (0.42, 0.25, 0.12, 1.0)

    mat_stone = make_pbr_mat("Stone", stone_base, roughness=0.82, noise_scale=9.0, noise_var=0.14, bump_strength=0.22)
    mat_stone_dk = make_pbr_mat("StoneDark", stone_dark, roughness=0.86, noise_scale=8.0, noise_var=0.12, bump_strength=0.20)
    mat_wood = make_pbr_mat("Wood", wood_col, roughness=0.76, noise_scale=18.0, noise_var=0.16, bump_strength=0.18)
    mat_iron = make_pbr_mat("Iron", (0.14, 0.16, 0.20, 1.0), roughness=0.45, metallic=0.65, noise_scale=20.0, bump_strength=0.06)
    mat_gold = make_pbr_mat("Gold", trim_col, roughness=0.34, metallic=0.72, noise_scale=16.0, noise_var=0.06, bump_strength=0.04)
    mat_roof = make_pbr_mat("Roof", roof_col, roughness=0.52, metallic=0.08, noise_scale=15.0, noise_var=0.12, bump_strength=0.16)
    mat_roof_hi = make_pbr_mat("RoofHi", roof_hi, roughness=0.48, metallic=0.10, noise_scale=15.0, noise_var=0.10, bump_strength=0.14)
    mat_banner = make_pbr_mat("Banner", banner_col, roughness=0.72, metallic=0.0, noise_scale=12.0, noise_var=0.10, bump_strength=0.06)

    # 1. Stepped chamfered stone plinth
    add_beveled_box("PlinthBase", (2.68, 2.68, 0.26), (0.0, 0.0, 0.13), mat_stone_dk, bevel_w=0.06)
    add_beveled_box("PlinthMid", (2.42, 2.42, 0.24), (0.0, 0.0, 0.36), mat_stone, bevel_w=0.05)

    # 2. Main stone keep body
    add_beveled_box("KeepCore", (2.10, 2.10, 1.62), (0.0, 0.0, 1.24), mat_stone, bevel_w=0.06)

    # Horizontal masonry course band
    add_beveled_box("StoneBand", (2.20, 2.20, 0.14), (0.0, 0.0, 1.15), mat_stone_dk, bevel_w=0.03)

    # 4 corner stone buttresses / quoins
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            add_beveled_box(
                f"Buttress_{sx}_{sy}",
                (0.52, 0.52, 1.82),
                (sx * 0.96, sy * 0.96, 1.18),
                mat_stone_dk,
                bevel_w=0.05,
            )
            add_beveled_box(
                f"ButtressCap_{sx}_{sy}",
                (0.58, 0.58, 0.14),
                (sx * 0.96, sy * 0.96, 2.10),
                mat_stone,
                bevel_w=0.03,
            )

    # 3. Arched oak door with stone surround (facing -Y South)
    add_beveled_box("DoorFrameL", (0.18, 0.18, 0.80), (-0.42, -1.07, 0.86), mat_stone_dk, bevel_w=0.03)
    add_beveled_box("DoorFrameR", (0.18, 0.18, 0.80), (0.42, -1.07, 0.86), mat_stone_dk, bevel_w=0.03)
    add_beveled_box("DoorArchTop", (1.06, 0.20, 0.22), (0.0, -1.07, 1.26), mat_stone_dk, bevel_w=0.05)
    add_beveled_box("DoorOak", (0.70, 0.12, 0.78), (0.0, -1.04, 0.84), mat_wood, bevel_w=0.02)
    add_beveled_box("DoorStrap1", (0.68, 0.14, 0.06), (0.0, -1.05, 0.68), mat_iron, bevel_w=0.01)
    add_beveled_box("DoorStrap2", (0.68, 0.14, 0.06), (0.0, -1.05, 1.00), mat_iron, bevel_w=0.01)
    add_beveled_box("DoorRing", (0.12, 0.08, 0.12), (0.0, -1.11, 0.84), mat_gold, bevel_w=0.02)

    # Royal heraldic banner hanging on front wall above door
    add_beveled_box("BannerRod", (0.88, 0.08, 0.08), (0.0, -1.12, 1.88), mat_gold, bevel_w=0.02)
    add_beveled_box("BannerCloth", (0.64, 0.05, 0.44), (0.0, -1.11, 1.66), mat_banner, bevel_w=0.015)
    add_beveled_box("BannerEmblem", (0.22, 0.06, 0.22), (0.0, -1.12, 1.68), mat_gold, bevel_w=0.02, rot=(0.0, math.pi / 4, 0.0))

    # 4. Sculpted timber hoarding / battlement gallery
    add_beveled_box("TimberDeck", (2.46, 2.46, 0.28), (0.0, 0.0, 2.18), mat_wood, bevel_w=0.03)
    for i in range(-2, 3):
        off = i * 0.48
        add_beveled_box(f"CorbelF_{i}", (0.12, 0.28, 0.20), (off, -1.12, 2.02), mat_wood, bevel_w=0.02)
        add_beveled_box(f"CorbelB_{i}", (0.12, 0.28, 0.20), (off, 1.12, 2.02), mat_wood, bevel_w=0.02)
        add_beveled_box(f"CorbelL_{i}", (0.28, 0.12, 0.20), (-1.12, off, 2.02), mat_wood, bevel_w=0.02)
        add_beveled_box(f"CorbelR_{i}", (0.28, 0.12, 0.20), (1.12, off, 2.02), mat_wood, bevel_w=0.02)

    # Crenellated stone merlons around the walkway
    add_beveled_box("ParapetCore", (2.36, 2.36, 0.24), (0.0, 0.0, 2.40), mat_stone_dk, bevel_w=0.03)
    for pos in (-0.98, -0.34, 0.34, 0.98):
        add_beveled_box(f"MerlonF_{pos}", (0.40, 0.24, 0.32), (pos, -1.10, 2.66), mat_stone, bevel_w=0.035)
        add_beveled_box(f"MerlonB_{pos}", (0.40, 0.24, 0.32), (pos, 1.10, 2.66), mat_stone, bevel_w=0.035)
    for pos in (-0.34, 0.34):
        add_beveled_box(f"MerlonL_{pos}", (0.24, 0.40, 0.32), (-1.10, pos, 2.66), mat_stone, bevel_w=0.035)
        add_beveled_box(f"MerlonR_{pos}", (0.24, 0.40, 0.32), (1.10, pos, 2.66), mat_stone, bevel_w=0.035)

    # 5. Stepped tiled royal pyramidal roof + golden ridge trims
    tiers = [
        (2.14, 0.28, 2.74, mat_roof),
        (1.74, 0.28, 2.98, mat_roof_hi),
        (1.34, 0.28, 3.22, mat_roof),
        (0.94, 0.28, 3.46, mat_roof_hi),
        (0.56, 0.26, 3.68, mat_roof),
    ]
    for idx, (w, h, z, mat) in enumerate(tiers):
        bpy.ops.mesh.primitive_cone_add(
            vertices=4,
            radius1=w * 0.72,
            radius2=w * 0.56,
            depth=h,
            location=(0.0, 0.0, z),
            rotation=(0.0, 0.0, math.pi / 4),
        )
        t_obj = bpy.context.active_object
        t_obj.name = f"RoofTier_{idx}"
        bev = t_obj.modifiers.new("Bevel", "BEVEL")
        bev.width = 0.025
        bev.segments = 2
        t_obj.data.materials.append(mat)

    # Golden roof hip trim bars
    for k in range(4):
        ang = math.radians(45.0 + k * 90.0)
        bpy.ops.mesh.primitive_cylinder_add(
            vertices=8,
            radius=0.048,
            depth=1.70,
            location=(math.cos(ang) * 0.62, math.sin(ang) * 0.62, 3.26),
        )
        bar = bpy.context.active_object
        bar.rotation_euler = Euler((math.sin(ang) * math.radians(42.0), -math.cos(ang) * math.radians(42.0), 0.0), "XYZ")
        bar.data.materials.append(mat_gold)

    # 6. Sculpted golden royal crown finial on top (or target emblem for training)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.34, depth=0.14, location=(0.0, 0.0, 3.90))
    crown_base = bpy.context.active_object
    crown_base.data.materials.append(mat_gold)
    bpy.ops.mesh.primitive_torus_add(major_segments=20, minor_segments=8, major_radius=0.35, minor_radius=0.055, location=(0.0, 0.0, 3.84))
    crown_rim = bpy.context.active_object
    crown_rim.data.materials.append(mat_gold)
    for k in range(6):
        ang = (math.pi * 2.0 * k) / 6.0
        px, py = math.cos(ang) * 0.30, math.sin(ang) * 0.30
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.10, radius2=0.02, depth=0.34, location=(px, py, 4.10))
        sp = bpy.context.active_object
        sp.data.materials.append(mat_gold)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.058, location=(px, py, 4.28))
        orb = bpy.context.active_object
        orb.data.materials.append(mat_banner if variant != "training" else mat_roof_hi)


def configure_scene(scene: bpy.types.Scene) -> None:
    scene.render.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in scene.render.bl_rna.properties["engine"].enum_items.keys() else "BLENDER_EEVEE"
    scene.render.resolution_x = FRAME_W
    scene.render.resolution_y = FRAME_H
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 48
    scene.render.filter_size = 1.1
    for vt in ("AgX", "Filmic", "Standard"):
        try:
            scene.view_settings.view_transform = vt
            scene.view_settings.look = "AgX - Punchy" if vt == "AgX" else "None"
            scene.view_settings.exposure = 0.10
            break
        except Exception:
            continue

    world = bpy.data.worlds.new("TowerWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.80, 0.88, 0.98, 1.0)
        bg.inputs["Strength"].default_value = 0.24

    def add_light(name, ltype, loc, rot_deg, color, energy, size=3.0):
        data = bpy.data.lights.new(name=name, type=ltype)
        data.color = color
        data.energy = energy
        if ltype == "AREA" and hasattr(data, "size"):
            data.size = size
        elif ltype == "SUN" and hasattr(data, "angle"):
            data.angle = math.radians(4.5)
        obj = bpy.data.objects.new(name=name, object_data=data)
        obj.location = loc
        obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        scene.collection.objects.link(obj)

    add_light("KeySun", "SUN", (-5.0, -5.0, 8.0), (42.0, 0.0, -35.0), (1.0, 0.93, 0.78), 3.1)
    add_light("SkyFill", "AREA", (5.5, -4.5, 4.5), (65.0, 0.0, 50.0), (0.82, 0.90, 1.0), 45.0, size=6.0)
    add_light("FrontBounce", "AREA", (-1.0, -6.0, 3.0), (76.0, 0.0, -10.0), (1.0, 0.94, 0.86), 22.0, size=5.5)
    add_light("GoldenRim", "AREA", (0.5, 5.5, 5.5), (-58.0, 0.0, 175.0), (1.0, 0.88, 0.56), 72.0, size=4.0)

    cam_data = bpy.data.cameras.new("TowerCam")
    cam_data.lens = 85.0
    cam_obj = bpy.data.objects.new("TowerCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    pitch_rad = math.radians(38.0)
    dist = 12.4
    target = Vector((0.0, 0.0, 2.02))
    cam_pos = Vector((0.0, -dist * math.cos(pitch_rad), target.z + dist * math.sin(pitch_rad)))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (target - cam_pos).to_track_quat("-Z", "Y").to_euler()


def post_process(rgba: np.ndarray, outline_px: int = 3) -> np.ndarray:
    out = rgba.copy()
    rgb = np.clip((out[:, :, :3] - 0.5) * 1.12 + 0.49, 0.0, 1.0)
    rgb = np.where(rgb > 0.78, 0.78 + (rgb - 0.78) * 0.62, rgb)
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2])[:, :, None]
    sat_est = np.max(rgb, axis=2, keepdims=True) - np.min(rgb, axis=2, keepdims=True)
    rgb = np.clip(lum + (rgb - lum) * (1.24 + 0.24 * (1.0 - sat_est)), 0.0, 1.0)

    # Crisp 3x3 unsharp mask strictly inside opaque pixels
    alpha = out[:, :, 3]
    padded = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
    blur = (
        padded[:-2, :-2] + padded[:-2, 1:-1] + padded[:-2, 2:]
        + padded[1:-1, :-2] + padded[1:-1, 1:-1] * 2.0 + padded[1:-1, 2:]
        + padded[2:, :-2] + padded[2:, 1:-1] + padded[2:, 2:]
    ) / 10.0
    sharpened = np.clip(rgb + (rgb - blur) * 0.55, 0.0, 1.0)
    a_pad = np.pad(alpha, ((1, 1), (1, 1)), mode="constant", constant_values=0.0)
    interior = (
        (a_pad[:-2, 1:-1] > 0.85)
        & (a_pad[2:, 1:-1] > 0.85)
        & (a_pad[1:-1, :-2] > 0.85)
        & (a_pad[1:-1, 2:] > 0.85)
        & (alpha > 0.05)
    )
    out[:, :, :3] = np.where(interior[:, :, None], sharpened, np.where(alpha[:, :, None] > 0.05, rgb, 0.0))

    h, w, _ = out.shape
    alpha = out[:, :, 3]
    dilated = alpha.copy()
    r2 = outline_px * outline_px
    for dy in range(-outline_px, outline_px + 1):
        for dx in range(-outline_px, outline_px + 1):
            if (dx == 0 and dy == 0) or (dx * dx + dy * dy > r2 + 0.5):
                continue
            sy0, sy1 = max(0, -dy), min(h, h - dy)
            dy0, dy1 = max(0, dy), min(h, h + dy)
            sx0, sx1 = max(0, -dx), min(w, w - dx)
            dx0, dx1 = max(0, dx), min(w, w + dx)
            dilated[dy0:dy1, dx0:dx1] = np.maximum(dilated[dy0:dy1, dx0:dx1], alpha[sy0:sy1, sx0:sx1])
    bg_a = np.clip((dilated - 0.15) * 1.4, 0.0, 1.0)
    out_a = alpha + bg_a * (1.0 - alpha)
    safe_a = np.where(out_a > 1e-5, out_a, 1.0)
    outline_rgb = (0.102, 0.059, 0.027)
    res_rgb = np.empty((h, w, 3), dtype=np.float32)
    for c in range(3):
        res_rgb[:, :, c] = (out[:, :, c] * alpha + outline_rgb[c] * bg_a * (1.0 - alpha)) / safe_a
    final = np.empty_like(out)
    final[:, :, :3] = np.where(out_a[:, :, None] > 1e-5, res_rgb, 0.0)
    final[:, :, 3] = out_a
    return final


def render_variant(variant: str, filename: str) -> None:
    clear_scene()
    scene = bpy.context.scene
    configure_scene(scene)
    build_royal_tower(variant)

    with tempfile.TemporaryDirectory() as tmp:
        tmp_png = Path(tmp) / filename
        scene.render.filepath = str(tmp_png)
        bpy.ops.render.render(write_still=True)

        img = bpy.data.images.load(str(tmp_png), check_existing=False)
        w, h = img.size[0], img.size[1]
        arr = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        bpy.data.images.remove(img)
        rgba = np.flipud(arr.reshape((h, w, 4))).copy()

    rgba = downscale_lanczos_rgba(rgba, OUT_W, OUT_H)
    rgba = post_process(rgba, outline_px=3)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / filename
    out_img = bpy.data.images.new(name=filename, width=OUT_W, height=OUT_H, alpha=True, float_buffer=False)
    out_img.pixels.foreach_set(np.flipud(np.clip(rgba, 0.0, 1.0)).ravel())
    out_img.filepath_raw = str(out_path)
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)
    print(f"[OK] Rendered 3D tower {OUT_W}x{OUT_H} -> {out_path}")


def main() -> None:
    render_variant("blue", "tower-blue.png")
    render_variant("red", "tower-red.png")
    render_variant("training", "tower-training.png")


if __name__ == "__main__":
    main()

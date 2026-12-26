#!/usr/bin/env python3
"""
Procedurally build and render Slop Royale's 3D Royal Courtyard arena ground
(arena-ground.png, 1080x1680) and 3D wooden/stone bridge (bridge.png, 256x256)
in Blender 5.3 headless, aligned PIXEL-FOR-PIXEL with gameplay coordinates (540x840):
  - River moat: y in [390, 450]
  - Bridges: x=110 (w=76) & x=430 (w=76)
  - Towers: (270, 95) & (270, 745)

Usage:
    blender --background --python-exit-code 1 --python tools/3d-pipeline/render_3d_arena.py
"""

from __future__ import annotations

import math
import tempfile
from pathlib import Path
from typing import Tuple

import bpy
import numpy as np
from mathutils import Euler

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "packages" / "client" / "public" / "assets" / "arena"

ARENA_W, ARENA_H = 540.0, 840.0
SCALE = 0.01  # 100 px = 1 Blender unit -> 5.40 x 8.40 m


def px_to_world(x_px: float, y_px: float) -> Tuple[float, float]:
    """Map top-left-origin arena px coords to centered Blender XY (+Y up, -Y down)."""
    return ((x_px - ARENA_W * 0.5) * SCALE, (ARENA_H * 0.5 - y_px) * SCALE)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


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


def apply_unsharp_mask(rgba: np.ndarray, strength: float = 0.50) -> np.ndarray:
    """Crisp 3x3 unsharp mask strictly inside opaque pixels to avoid edge halos."""
    out = rgba.copy()
    rgb = out[:, :, :3]
    alpha = out[:, :, 3]
    padded = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
    blur = (
        padded[:-2, :-2] + padded[:-2, 1:-1] + padded[:-2, 2:]
        + padded[1:-1, :-2] + padded[1:-1, 1:-1] * 2.0 + padded[1:-1, 2:]
        + padded[2:, :-2] + padded[2:, 1:-1] + padded[2:, 2:]
    ) / 10.0
    sharpened = np.clip(rgb + (rgb - blur) * strength, 0.0, 1.0)
    a_pad = np.pad(alpha, ((1, 1), (1, 1)), mode="constant", constant_values=0.0)
    interior = (
        (a_pad[:-2, 1:-1] > 0.85)
        & (a_pad[2:, 1:-1] > 0.85)
        & (a_pad[1:-1, :-2] > 0.85)
        & (a_pad[1:-1, 2:] > 0.85)
        & (alpha > 0.05)
    )
    out[:, :, :3] = np.where(interior[:, :, None], sharpened, np.where(alpha[:, :, None] > 0.05, rgb, 0.0))
    return out


def make_pbr_mat(
    name: str,
    color: Tuple[float, float, float, float],
    roughness: float = 0.78,
    metallic: float = 0.0,
    noise_scale: float = 18.0,
    noise_var: float = 0.09,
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
        spec.default_value = 0.22

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = noise_scale
    noise.inputs["Detail"].default_value = 4.5
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    noise_hi = nt.nodes.new("ShaderNodeTexNoise")
    noise_hi.inputs["Scale"].default_value = noise_scale * 3.2
    noise_hi.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], noise_hi.inputs["Vector"])

    noise_mix = nt.nodes.new("ShaderNodeMix")
    noise_mix.data_type = "FLOAT"
    noise_mix.inputs["Factor"].default_value = 0.35
    nt.links.new(noise.outputs["Fac"], noise_mix.inputs[2])
    nt.links.new(noise_hi.outputs["Fac"], noise_mix.inputs[3])

    c0 = (max(0.0, color[0] * (1.0 - noise_var)), max(0.0, color[1] * (1.0 - noise_var)), max(0.0, color[2] * (1.0 - noise_var)), 1.0)
    c1 = (min(1.0, color[0] * (1.0 + noise_var)), min(1.0, color[1] * (1.0 + noise_var)), min(1.0, color[2] * (1.0 + noise_var)), 1.0)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs[6].default_value = c0
    mix.inputs[7].default_value = c1
    nt.links.new(noise_mix.outputs[0], mix.inputs[0])

    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.inputs["Distance"].default_value = 0.30
    ao_mix = nt.nodes.new("ShaderNodeMix")
    ao_mix.data_type = "RGBA"
    ao_mix.blend_type = "MULTIPLY"
    ao_mix.inputs["Factor"].default_value = 0.50
    nt.links.new(mix.outputs[2], ao_mix.inputs[6])
    nt.links.new(ao.outputs["Color"], ao_mix.inputs[7])
    nt.links.new(ao_mix.outputs[2], bsdf.inputs["Base Color"])

    if bump_strength > 0.0:
        bump = nt.nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = bump_strength
        bump.inputs["Distance"].default_value = 0.015
        nt.links.new(noise_mix.outputs[0], bump.inputs["Height"])
        nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat


def add_box(name, size, loc, mat, bevel_w=0.015):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel_w > 0.0:
        bev = o.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel_w
        bev.segments = 2
    o.data.materials.append(mat)
    return o


def add_cyl(name, radius, depth, loc, mat, verts=32, bevel_w=0.015):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc)
    o = bpy.context.active_object
    o.name = name
    if bevel_w > 0.0:
        bev = o.modifiers.new("Bevel", "BEVEL")
        bev.width = bevel_w
        bev.segments = 2
    o.data.materials.append(mat)
    return o


def setup_lighting(scene: bpy.types.Scene) -> None:
    engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in scene.render.bl_rna.properties["engine"].enum_items.keys() else "BLENDER_EEVEE"
    scene.render.engine = engine
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 48
    scene.render.filter_size = 1.1
    for vt in ("AgX", "Filmic", "Standard"):
        try:
            scene.view_settings.view_transform = vt
            scene.view_settings.look = "AgX - Punchy" if vt == "AgX" else "None"
            scene.view_settings.exposure = 0.08
            break
        except Exception:
            continue

    world = bpy.data.worlds.new("ArenaWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.78, 0.88, 0.96, 1.0)
        bg.inputs["Strength"].default_value = 0.24

    sun = bpy.data.lights.new("KeySun", type="SUN")
    sun.color = (1.0, 0.94, 0.80)
    sun.energy = 3.0
    sun.angle = math.radians(4.0)
    sun_obj = bpy.data.objects.new("KeySun", sun)
    sun_obj.location = (-4.0, 4.0, 8.0)
    sun_obj.rotation_euler = Euler((math.radians(38.0), 0.0, math.radians(-35.0)), "XYZ")
    scene.collection.objects.link(sun_obj)

    fill = bpy.data.lights.new("SkyFill", type="AREA")
    fill.color = (0.82, 0.92, 1.0)
    fill.energy = 42.0
    fill.size = 10.0
    fill_obj = bpy.data.objects.new("SkyFill", fill)
    fill_obj.location = (4.0, -3.0, 6.5)
    scene.collection.objects.link(fill_obj)


def save_post(
    tmp_png: Path,
    out_path: Path,
    dst_size: Tuple[int, int],
    boost_sat: float = 1.24,
    with_alpha: bool = True,
) -> None:
    img = bpy.data.images.load(str(tmp_png), check_existing=False)
    w, h = img.size[0], img.size[1]
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    rgba = np.flipud(arr.reshape((h, w, 4))).copy()

    dst_w, dst_h = dst_size
    if w != dst_w or h != dst_h:
        rgba = downscale_lanczos_rgba(rgba, dst_w, dst_h)

    rgb = np.clip((rgba[:, :, :3] - 0.5) * 1.12 + 0.49, 0.0, 1.0)
    rgb = np.where(rgb > 0.78, 0.78 + (rgb - 0.78) * 0.65, rgb)
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2])[:, :, None]
    rgb = np.clip(lum + (rgb - lum) * boost_sat, 0.0, 1.0)
    rgba[:, :, :3] = np.where(rgba[:, :, 3:4] > 0.05, rgb, 0.0)
    rgba = apply_unsharp_mask(rgba, strength=0.50)

    out_img = bpy.data.images.new(name=out_path.name, width=dst_w, height=dst_h, alpha=with_alpha, float_buffer=False)
    if with_alpha:
        out_img.pixels.foreach_set(np.flipud(np.clip(rgba, 0.0, 1.0)).ravel())
    else:
        opaque = np.clip(rgba.copy(), 0.0, 1.0)
        opaque[:, :, 3] = 1.0
        out_img.pixels.foreach_set(np.flipud(opaque).ravel())
    out_img.filepath_raw = str(out_path)
    out_img.file_format = "PNG"
    bpy.context.scene.render.image_settings.color_mode = "RGBA" if with_alpha else "RGB"
    bpy.context.scene.render.image_settings.compression = 100
    out_img.save_render(str(out_path)) if False else out_img.save()
    bpy.data.images.remove(out_img)
    print(f"[OK] Saved {dst_w}x{dst_h} -> {out_path}")


def render_royal_courtyard() -> None:
    clear_scene()
    scene = bpy.context.scene
    setup_lighting(scene)
    scene.render.resolution_x = 2160
    scene.render.resolution_y = 3360
    scene.render.film_transparent = False

    mat_grass_a = make_pbr_mat("GrassA", (0.24, 0.50, 0.14, 1.0), roughness=0.90, noise_scale=24.0, noise_var=0.14, bump_strength=0.16)
    mat_grass_b = make_pbr_mat("GrassB", (0.19, 0.42, 0.11, 1.0), roughness=0.90, noise_scale=24.0, noise_var=0.14, bump_strength=0.16)
    mat_stone = make_pbr_mat("Stone", (0.54, 0.52, 0.48, 1.0), roughness=0.82, noise_scale=10.0, noise_var=0.14, bump_strength=0.22)
    mat_stone_dk = make_pbr_mat("StoneDk", (0.38, 0.37, 0.35, 1.0), roughness=0.86, noise_scale=10.0, noise_var=0.12, bump_strength=0.20)
    mat_path = make_pbr_mat("PathStone", (0.64, 0.59, 0.48, 1.0), roughness=0.78, noise_scale=14.0, noise_var=0.12, bump_strength=0.18)
    mat_gold = make_pbr_mat("Gold", (0.86, 0.64, 0.18, 1.0), roughness=0.36, metallic=0.68, noise_scale=18.0, bump_strength=0.05)
    mat_blue = make_pbr_mat("BlueBanner", (0.10, 0.32, 0.84, 1.0), roughness=0.72, noise_scale=16.0, bump_strength=0.06)
    mat_red = make_pbr_mat("RedBanner", (0.72, 0.12, 0.14, 1.0), roughness=0.72, noise_scale=16.0, bump_strength=0.06)
    mat_water_bed = make_pbr_mat("WaterBed", (0.04, 0.24, 0.30, 1.0), roughness=0.65, noise_scale=12.0, bump_strength=0.12)

    # 1. Mowed royal lawn checkerboard (12x18 grid, pixel-aligned)
    tile_px = 45.0
    cols, rows = 12, 18
    for r in range(rows):
        y_px = (r + 0.5) * (ARENA_H / rows)
        if 392 < y_px < 448:
            continue
        for c in range(cols):
            x_px = (c + 0.5) * tile_px
            wx, wy = px_to_world(x_px, y_px)
            mat = mat_grass_a if (r + c) % 2 == 0 else mat_grass_b
            add_box(f"Lawn_{r}_{c}", (tile_px * SCALE, (ARENA_H / rows) * SCALE, 0.08), (wx, wy, -0.04), mat, bevel_w=0.0)

    # 2. Recessed moat basin under y in [390, 450] with chamfered stone quay walls
    wx_m, wy_m = px_to_world(270.0, 420.0)
    add_box("MoatBed", (ARENA_W * SCALE, 62.0 * SCALE, 0.10), (wx_m, wy_m, -0.22), mat_water_bed, bevel_w=0.0)
    for y_bank in (388.0, 452.0):
        bx, by = px_to_world(270.0, y_bank)
        add_box(f"QuayWall_{y_bank}", (ARENA_W * SCALE, 12.0 * SCALE, 0.26), (bx, by, -0.08), mat_stone_dk, bevel_w=0.025)
        add_box(f"QuayCap_{y_bank}", (ARENA_W * SCALE, 14.0 * SCALE, 0.06), (bx, by, 0.04), mat_stone, bevel_w=0.015)

    # 3. Cobblestone walkways connecting towers (270,95 & 270,745) seamlessly to bridges (110 & 430)
    def add_path_slabs(prefix, x0_px, y0_px, x1_px, y1_px, nx, ny):
        dx = (x1_px - x0_px) / nx
        dy = (y1_px - y0_px) / ny
        gap = 2.2
        for iy in range(ny):
            for ix in range(nx):
                cx, cy = px_to_world(x0_px + (ix + 0.5) * dx, y0_px + (iy + 0.5) * dy)
                mat = mat_path if (ix + iy) % 2 == 0 else mat_stone
                add_box(f"{prefix}_{ix}_{iy}", ((dx - gap) * SCALE, (dy - gap) * SCALE, 0.048), (cx, cy, 0.014), mat, bevel_w=0.010)

    for (tx, y_start, y_end) in [(110.0, 95.0, 386.0), (430.0, 95.0, 386.0), (110.0, 454.0, 745.0), (430.0, 454.0, 745.0)]:
        add_path_slabs(f"Lane_{tx}_{y_start}", tx - 26.0, y_start, tx + 26.0, y_end, 2, 10)
    add_path_slabs("CrossN", 84.0, 73.0, 456.0, 119.0, 12, 2)
    add_path_slabs("CrossS", 84.0, 721.0, 456.0, 767.0, 12, 2)

    # 4. Raised sculpted circular royal tower plinths at (270, 95) and (270, 745)
    for team, ty_px in [(1, 95.0), (0, 745.0)]:
        px, py = px_to_world(270.0, ty_px)
        add_cyl(f"PlinthOuter_{team}", 0.58, 0.06, (px, py, 0.03), mat_stone_dk, verts=32, bevel_w=0.015)
        add_cyl(f"PlinthInner_{team}", 0.49, 0.08, (px, py, 0.05), mat_path, verts=32, bevel_w=0.015)
        add_cyl(f"PlinthGold_{team}", 0.44, 0.09, (px, py, 0.046), mat_gold, verts=32, bevel_w=0.008)
        # Decorative flanking royal stone braziers/pillars
        for side in (-1.0, 1.0):
            add_box(f"Pillar_{team}_{side}", (0.16, 0.16, 0.28), (px + side * 0.72, py, 0.14), mat_stone, bevel_w=0.025)
            add_box(f"PillarCap_{team}_{side}", (0.20, 0.20, 0.06), (px + side * 0.72, py, 0.29), mat_gold if team == 0 else mat_red, bevel_w=0.015)

    # 5. Medieval 3D stone perimeter walls + corner turrets + team banners
    wall_h = 0.44
    wall_w = 0.24
    for side_x, tag in [(-ARENA_W * 0.5 * SCALE + 0.08, "L"), (ARENA_W * 0.5 * SCALE - 0.08, "R")]:
        add_box(f"Wall_{tag}", (wall_w, ARENA_H * SCALE, wall_h), (side_x, 0.0, wall_h * 0.5), mat_stone_dk, bevel_w=0.02)
        # Individual chamfered battlements along wall top
        for i in range(18):
            y_px = 24.0 + i * 46.0
            if 382 < y_px < 458:
                continue
            _, wy = px_to_world(0.0, y_px)
            add_box(f"Merlon_{tag}_{i}", (0.26, 0.24, 0.14), (side_x, wy, wall_h + 0.07), mat_stone, bevel_w=0.02)
            if i in (3, 14):
                bmat = mat_red if y_px < 420.0 else mat_blue
                inward = 0.14 if tag == "L" else -0.14
                add_box(f"Banner_{tag}_{i}", (0.04, 0.28, 0.18), (side_x + inward, wy, 0.26), bmat, bevel_w=0.008)

    for wy_px, tag in [(10.0, "N"), (830.0, "S")]:
        _, wy = px_to_world(270.0, wy_px)
        add_box(f"Wall_{tag}", (ARENA_W * SCALE, 0.22, wall_h), (0.0, wy, wall_h * 0.5), mat_stone_dk, bevel_w=0.02)
        add_box(f"WallCap_{tag}", (ARENA_W * SCALE, 0.26, 0.10), (0.0, wy, wall_h + 0.05), mat_stone, bevel_w=0.02)

    # 4 corner stone turrets
    for cx_px in (14.0, 526.0):
        for cy_px in (14.0, 826.0):
            wx, wy = px_to_world(cx_px, cy_px)
            add_cyl(f"Turret_{cx_px}_{cy_px}", 0.26, 0.62, (wx, wy, 0.31), mat_stone, verts=16, bevel_w=0.025)
            add_cyl(f"TurretTop_{cx_px}_{cy_px}", 0.29, 0.10, (wx, wy, 0.63), mat_gold, verts=16, bevel_w=0.018)

    # Orthographic top-down camera aligned pixel-for-pixel to [0..540] x [0..840]
    cam_data = bpy.data.cameras.new("ArenaOrtho")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ARENA_H * SCALE
    cam_obj = bpy.data.objects.new("ArenaOrtho", cam_data)
    cam_obj.location = (0.0, 0.0, 10.0)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_png = Path(tmp) / "arena-ground.png"
        scene.render.filepath = str(tmp_png)
        bpy.ops.render.render(write_still=True)
        save_post(tmp_png, OUT_DIR / "arena-ground.png", dst_size=(1620, 2520), boost_sat=1.24, with_alpha=False)


def render_bridge() -> None:
    clear_scene()
    scene = bpy.context.scene
    setup_lighting(scene)
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 1024
    scene.render.film_transparent = True

    mat_wood = make_pbr_mat("BridgeWood", (0.44, 0.25, 0.11, 1.0), roughness=0.76, noise_scale=22.0, noise_var=0.16, bump_strength=0.22)
    mat_stone = make_pbr_mat("BridgeStone", (0.56, 0.54, 0.50, 1.0), roughness=0.82, noise_scale=12.0, noise_var=0.14, bump_strength=0.20)
    mat_iron = make_pbr_mat("BridgeIron", (0.14, 0.16, 0.20, 1.0), roughness=0.45, metallic=0.65, noise_scale=18.0, bump_strength=0.06)

    # 8 thick beveled oak planks across X
    for i in range(8):
        py = -0.385 + i * 0.11
        add_box(f"Plank_{i}", (0.76, 0.098, 0.08), (0.0, py, 0.04), mat_wood, bevel_w=0.012)
        for sx in (-0.30, 0.30):
            add_cyl(f"Nail_{i}_{sx}", 0.016, 0.02, (sx, py, 0.085), mat_iron, verts=8, bevel_w=0.002)

    # Side sculpted stone parapets + corner bollards
    for sx in (-0.42, 0.42):
        add_box(f"Rail_{sx}", (0.12, 0.90, 0.18), (sx, 0.0, 0.09), mat_stone, bevel_w=0.022)
        for sy in (-0.44, 0.44):
            add_box(f"Bollard_{sx}_{sy}", (0.16, 0.16, 0.24), (sx, sy, 0.12), mat_stone, bevel_w=0.028)

    cam_data = bpy.data.cameras.new("BridgeOrtho")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 1.06
    cam_obj = bpy.data.objects.new("BridgeOrtho", cam_data)
    cam_obj.location = (0.0, 0.0, 5.0)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_png = Path(tmp) / "bridge.png"
        scene.render.filepath = str(tmp_png)
        bpy.ops.render.render(write_still=True)
        save_post(tmp_png, OUT_DIR / "bridge.png", dst_size=(512, 512), boost_sat=1.20, with_alpha=True)


def main() -> None:
    render_royal_courtyard()
    render_bridge()


if __name__ == "__main__":
    main()

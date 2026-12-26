#!/usr/bin/env python3
"""
Automated Blender headless renderer for Slop Royale 3D-to-2D Clash Royale spritesheets.

Zero external dependencies (uses Blender's built-in Python + numpy + bpy.data.images).

Example:
    blender --background --python tools/3d-pipeline/render_spritesheet.py -- \
        --id tagi --input tools/3d-pipeline/models/tagi
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector

TARGET_HEIGHT = 1.80
TARGET_CENTER_Z = 0.82
ANGLES_5 = [("S", 0.0), ("SE", 45.0), ("E", 90.0), ("NE", 135.0), ("N", 180.0)]
ANGLES_2 = [("S", 0.0), ("N", 180.0)]
SUPPORTED_EXTS = (".glb", ".gltf", ".fbx")
ANIM_ORDER = ("idle", "walk", "attack", "ult", "death")
LOOPING_ANIMS = ("idle", "walk")


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(
        description="Render animated 3D character into a Clash Royale style PixiJS spritesheet."
    )
    parser.add_argument("--id", required=True, help="Character ID (e.g. tagi)")
    parser.add_argument(
        "--input",
        required=True,
        help="Folder containing idle/walk/attack (.glb/.gltf/.fbx) OR single 3D file",
    )
    parser.add_argument(
        "--out-assets",
        default=None,
        help="Output folder for sheet.png & sheet.json (default: packages/client/public/assets/characters/<id>)",
    )
    parser.add_argument(
        "--out-preview",
        default=None,
        help="Output folder for preview.png (default: tools/3d-pipeline/output/<id>)",
    )
    parser.add_argument("--frame-size", type=int, default=256, help="Square frame size in pixels")
    parser.add_argument("--angles", type=int, choices=[2, 5], default=5, help="5 (S,SE,E,NE,N) or 2 (S,N)")
    parser.add_argument("--idle-frames", type=int, default=6)
    parser.add_argument("--walk-frames", type=int, default=12)
    parser.add_argument("--attack-frames", type=int, default=9)
    parser.add_argument("--ult-frames", type=int, default=10)
    parser.add_argument("--death-frames", type=int, default=8)
    parser.add_argument("--pitch", type=float, default=42.0, help="Camera downward pitch in degrees")
    parser.add_argument(
        "--cam-dist",
        default="auto",
        help="Camera distance from target ('auto' to fit all poses with margin, or a float like 7.5)",
    )
    parser.add_argument(
        "--yaw-offset",
        type=float,
        default=0.0,
        help="Extra Z rotation in degrees applied to model to face -Y (South)",
    )
    parser.add_argument(
        "--attack-yaw-offset",
        type=float,
        default=0.0,
        help="Extra Z rotation in degrees applied only to the attack animation",
    )
    parser.add_argument(
        "--ult-yaw-offset",
        type=float,
        default=0.0,
        help="Extra Z rotation in degrees applied only to the ult animation",
    )
    parser.add_argument(
        "--attack-release-ratio",
        type=float,
        default=0.50,
        help="Normalized frame ratio (0..1) where attack impact/release occurs",
    )
    parser.add_argument(
        "--ult-release-ratio",
        type=float,
        default=0.52,
        help="Normalized frame ratio (0..1) where ult impact/release occurs",
    )
    parser.add_argument("--outline-px", type=int, default=3, help="Ink outline radius in pixels (0 to disable)")
    parser.add_argument("--outline-color", default="#1A0F07", help="Ink outline hex color")
    parser.add_argument(
        "--matte-clamp",
        type=float,
        default=0.62,
        help="Minimum roughness for Principled BSDF materials (prevents plastic shine)",
    )
    parser.add_argument(
        "--weapon",
        default="none",
        choices=["none", "spear", "greatsword", "sword", "kunai", "bow", "daggers", "dual_axes", "staff", "auto"],
        help="Attach stylized rigid weapon(s) to hand bone(s) (or 'auto' = weapon.glb)",
    )
    parser.add_argument(
        "--skin",
        default="",
        help="Optional 3D skin ID to apply procedural texture/shader/weapon recoloring",
    )
    parser.add_argument(
        "--style",
        default="standard",
        choices=["standard", "clash"],
        help="Rendering style: 'standard' PBR or 'clash' (Clash Royale chibi proportions + 3-tone cel shader)",
    )
    return parser.parse_args(argv)


def parse_hex_rgb(hex_str: str) -> Tuple[float, float, float]:
    clean = hex_str.strip().lstrip("#")
    if len(clean) != 6:
        return (0.102, 0.059, 0.027)
    r = int(clean[0:2], 16) / 255.0
    g = int(clean[2:4], 16) / 255.0
    b = int(clean[4:6], 16) / 255.0
    return (r, g, b)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def pick_render_engine(scene: bpy.types.Scene) -> str:
    enum_items = scene.render.bl_rna.properties["engine"].enum_items.keys()
    for candidate in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        if candidate in enum_items:
            return candidate
    return enum_items[0]


def configure_render(scene: bpy.types.Scene, frame_size: int) -> None:
    engine = pick_render_engine(scene)
    scene.render.engine = engine
    scene.render.resolution_x = frame_size
    scene.render.resolution_y = frame_size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"

    if engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 40
    elif engine == "CYCLES":
        scene.cycles.samples = 32
        scene.cycles.use_denoising = True
    scene.render.filter_size = 1.10

    for vt in ("AgX", "Filmic", "Standard"):
        try:
            scene.view_settings.view_transform = vt
            if vt == "AgX":
                for lk in ("AgX - Punchy", "AgX - Medium High Contrast", "None"):
                    try:
                        scene.view_settings.look = lk
                        break
                    except Exception:
                        continue
            else:
                scene.view_settings.look = "None"
            scene.view_settings.exposure = 0.15
            break
        except Exception:
            continue


def setup_world_and_lights(scene: bpy.types.Scene) -> None:
    world = bpy.data.worlds.new("RoyalCourtyardWorld")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    nodes = world.node_tree.nodes
    bg = nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.80, 0.88, 0.98, 1.0)
        bg.inputs["Strength"].default_value = 0.26

    def add_light(name: str, ltype: str, loc: Tuple[float, float, float], rot_deg: Tuple[float, float, float], color, energy: float, size: float = 3.0):
        data = bpy.data.lights.new(name=name, type=ltype)
        data.color = color
        data.energy = energy
        if ltype == "AREA" and hasattr(data, "size"):
            data.size = size
        elif ltype == "SUN" and hasattr(data, "angle"):
            data.angle = math.radians(5.0)
        obj = bpy.data.objects.new(name=name, object_data=data)
        obj.location = loc
        obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        scene.collection.objects.link(obj)
        return obj

    # Warm golden-hour key sun from top-left-front (balanced to preserve albedo saturation)
    add_light("KeySun", "SUN", (-4.0, -4.0, 6.0), (42.0, 0.0, -35.0), (1.0, 0.93, 0.78), 3.1)
    # Cool sky fill from front-right for warm/cool separation without washing out colors
    add_light("SkyFill", "AREA", (4.2, -3.5, 3.2), (65.0, 0.0, 50.0), (0.82, 0.90, 1.0), 36.0, size=5.2)
    # Soft front bounce fill so faces & torsos stay warm and readable without chalky washout
    add_light("FrontBounce", "AREA", (-1.0, -5.0, 2.2), (76.0, 0.0, -10.0), (1.0, 0.94, 0.86), 20.0, size=5.0)
    # Golden rim from back-top to pop silhouette off green grass
    add_light("GoldenRim", "AREA", (0.5, 4.2, 4.0), (-58.0, 0.0, 175.0), (1.0, 0.88, 0.56), 64.0, size=3.0)


def setup_camera(scene: bpy.types.Scene, pitch_deg: float, dist: float = 5.8) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new("ClashCam")
    cam_data.lens = 85.0
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.05
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("ClashCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # Framing distance (default 5.8; larger e.g. 7.2 gives extra margin for raised greatswords)
    pitch_rad = math.radians(pitch_deg)
    target = Vector((0.0, 0.0, TARGET_CENTER_Z))
    cam_pos = Vector((
        0.0,
        -dist * math.cos(pitch_rad),
        target.z + dist * math.sin(pitch_rad),
    ))
    cam_obj.location = cam_pos
    direction = target - cam_pos
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    return cam_obj


def is_renderable_mesh(obj: bpy.types.Object) -> bool:
    """Return True only for visible, scene-linked mesh objects (excludes glTF_not_exported Icosphere)."""
    if obj.type != "MESH" or not obj.data:
        return False
    if obj.hide_render or obj.hide_viewport:
        return False
    cols = list(obj.users_collection)
    if not cols:
        return False
    if all(c.name == "glTF_not_exported" for c in cols):
        return False
    return True


def import_model_file(filepath: Path) -> List[bpy.types.Object]:
    before = set(bpy.data.objects)
    ext = filepath.suffix.lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(filepath))
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(filepath), automatic_bone_orientation=True)
    else:
        raise ValueError(f"Unsupported 3D format: {filepath}")
    after = set(bpy.data.objects)
    new_objs = list(after - before)
    kept: List[bpy.types.Object] = []
    for obj in new_objs:
        cols = list(obj.users_collection)
        if cols and all(c.name == "glTF_not_exported" for c in cols):
            if obj.name in bpy.data.objects:
                bpy.data.objects.remove(obj, do_unlink=True)
            continue
        if obj.name in bpy.context.scene.objects:
            kept.append(obj)
    return kept


def apply_matte_clamp(objects: List[bpy.types.Object], min_roughness: float) -> None:
    seen_mats = set()
    for obj in objects:
        if not is_renderable_mesh(obj):
            continue
        for mat in obj.data.materials:
            if not mat or mat.name in seen_mats or not mat.node_tree:
                continue
            seen_mats.add(mat.name)
            for node in mat.node_tree.nodes:
                if node.type == "BSDF_PRINCIPLED":
                    rough_inp = node.inputs.get("Roughness")
                    if rough_inp and not rough_inp.is_linked:
                        rough_inp.default_value = max(float(rough_inp.default_value), min(min_roughness, 0.58))
                    spec_inp = node.inputs.get("Specular IOR Level") or node.inputs.get("Specular")
                    if spec_inp and not spec_inp.is_linked:
                        spec_inp.default_value = min(float(spec_inp.default_value), 0.32)


def compute_world_bounds(scene: bpy.types.Scene, objects: List[bpy.types.Object]) -> Tuple[Vector, Vector]:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))
    found = False

    for obj in objects:
        if not is_renderable_mesh(obj):
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        if not mesh or len(mesh.vertices) == 0:
            eval_obj.to_mesh_clear()
            continue
        mat = eval_obj.matrix_world
        for v in mesh.vertices:
            co = mat @ v.co
            min_v.x = min(min_v.x, co.x)
            min_v.y = min(min_v.y, co.y)
            min_v.z = min(min_v.z, co.z)
            max_v.x = max(max_v.x, co.x)
            max_v.y = max(max_v.y, co.y)
            max_v.z = max(max_v.z, co.z)
            found = True
        eval_obj.to_mesh_clear()

    if not found:
        return Vector((-0.5, -0.5, 0.0)), Vector((0.5, 0.5, 1.8))
    return min_v, max_v


def normalize_root(
    scene: bpy.types.Scene,
    imported: List[bpy.types.Object],
    yaw_offset_deg: float,
    fixed_scale: Optional[float] = None,
) -> Tuple[bpy.types.Object, float]:
    root = bpy.data.objects.new("MODEL_ROOT", None)
    scene.collection.objects.link(root)

    imported_set = set(imported)
    for obj in imported:
        if obj.parent is None or obj.parent not in imported_set:
            obj.parent = root

    root.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_offset_deg)), "XYZ")
    bpy.context.view_layer.update()

    min_v, max_v = compute_world_bounds(scene, imported)
    raw_height = max(0.001, max_v.z - min_v.z)
    scale = fixed_scale if fixed_scale is not None else (TARGET_HEIGHT / raw_height)

    root.scale = (scale, scale, scale)
    bpy.context.view_layer.update()

    min_v2, max_v2 = compute_world_bounds(scene, imported)
    cx = (min_v2.x + max_v2.x) * 0.5
    cy = (min_v2.y + max_v2.y) * 0.5
    root.location = Vector((-cx, -cy, -min_v2.z))
    bpy.context.view_layer.update()

    return root, scale


def get_armatures(objects: List[bpy.types.Object]) -> List[bpy.types.Object]:
    return [obj for obj in objects if obj.type == "ARMATURE"]


def get_action_frame_range(scene: bpy.types.Scene, armatures: List[bpy.types.Object], action: Optional[bpy.types.Action] = None) -> Tuple[float, float]:
    if action is not None:
        r = action.frame_range
        if r[1] > r[0]:
            return float(r[0]), float(r[1])
    for arm in armatures:
        if arm.animation_data and arm.animation_data.action:
            r = arm.animation_data.action.frame_range
            if r[1] > r[0]:
                return float(r[0]), float(r[1])
    return float(scene.frame_start), float(max(scene.frame_start + 1, scene.frame_end))


def load_png_as_numpy(path: Path) -> np.ndarray:
    img = bpy.data.images.load(str(path), check_existing=False)
    w, h = img.size[0], img.size[1]
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    # Blender stores bottom-to-top; flip vertically to standard top-to-bottom image coords
    return np.flipud(arr.reshape((h, w, 4))).copy()


def save_numpy_as_png(rgba: np.ndarray, path: Path) -> None:
    h, w, _ = rgba.shape
    path.parent.mkdir(parents=True, exist_ok=True)
    img = bpy.data.images.new(name=path.name, width=w, height=h, alpha=True, float_buffer=False)
    flipped = np.flipud(np.clip(rgba, 0.0, 1.0)).astype(np.float32)
    img.pixels.foreach_set(flipped.ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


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


def apply_unsharp_mask(rgba: np.ndarray, strength: float = 0.30) -> np.ndarray:
    """Crisp 3x3 unsharp mask strictly inside opaque sprite pixels to avoid edge halos."""
    if strength <= 0.0:
        return rgba
    out = rgba.copy()
    rgb = out[:, :, :3]
    alpha = out[:, :, 3]
    mask = alpha > 0.05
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
        & mask
    )
    out[:, :, :3] = np.where(interior[:, :, None], sharpened, np.where(mask[:, :, None], rgb, 0.0))
    return out


def trim_frame_rgba(rgba: np.ndarray, alpha_thresh: float = 0.01) -> Tuple[int, int, int, int, np.ndarray]:
    """Crop frame tightly to non-transparent bbox; returns (x, y, w, h, cropped_rgba)."""
    h, w, _ = rgba.shape
    mask = rgba[:, :, 3] > alpha_thresh
    ys = np.where(np.any(mask, axis=1))[0]
    if len(ys) == 0:
        return 0, 0, 1, 1, np.zeros((1, 1, 4), dtype=np.float32)
    xs = np.where(np.any(mask, axis=0))[0]
    y0, y1 = int(ys[0]), int(ys[-1]) + 1
    x0, x1 = int(xs[0]), int(xs[-1]) + 1
    return x0, y0, x1 - x0, y1 - y0, rgba[y0:y1, x0:x1, :]


def pack_frames_shelf(
    items: List[Tuple[str, str, int, int, int, int, np.ndarray]],
    padding: int = 4,
    max_dim: int = 4096,
) -> Optional[Tuple[int, int, Dict[str, Tuple[int, int]]]]:
    """
    Shelf bin-packer sorted by descending height.
    items: list of (anim_key, frame_key, tx, ty, tw, th, crop_rgba).
    Returns (atlas_w, atlas_h, {frame_key: (gx, gy)}) or None if it exceeds max_dim x max_dim.
    """
    if not items:
        return 4, 4, {}
    total_area = sum((it[4] + padding) * (it[5] + padding) for it in items)
    max_item_w = max(it[4] for it in items) + padding * 2
    target_side = max(max_item_w, int(math.ceil(math.sqrt(total_area * 1.12))))
    target_side = ((target_side + 3) // 4) * 4

    order = sorted(items, key=lambda it: (it[5], it[4]), reverse=True)

    # Try ascending atlas widths up to max_dim to keep atlas compact and square-ish
    candidate_widths = []
    w_try = min(max_dim, target_side)
    while w_try <= max_dim:
        candidate_widths.append(w_try)
        if w_try == max_dim:
            break
        w_try = min(max_dim, w_try + 256)

    for max_w in candidate_widths:
        cur_x = padding
        cur_y = padding
        shelf_h = 0
        used_w = 0
        placements: Dict[str, Tuple[int, int]] = {}
        fits = True
        for _, fkey, _, _, tw, th, _ in order:
            if tw + padding * 2 > max_w:
                fits = False
                break
            if cur_x + tw + padding > max_w:
                cur_x = padding
                cur_y += shelf_h + padding
                shelf_h = 0
            if cur_y + th + padding > max_dim:
                fits = False
                break
            placements[fkey] = (cur_x, cur_y)
            cur_x += tw + padding
            used_w = max(used_w, cur_x)
            shelf_h = max(shelf_h, th)
        if fits:
            used_h = cur_y + shelf_h + padding
            atlas_w = ((max(4, used_w) + 3) // 4) * 4
            atlas_h = ((max(4, used_h) + 3) // 4) * 4
            if atlas_w <= max_dim and atlas_h <= max_dim:
                return atlas_w, atlas_h, placements
    return None


def enhance_supercell_look(rgba: np.ndarray, unsharp_strength: float = 0.45) -> np.ndarray:
    """Balanced contrast, smart vibrance, subtle warm tint, and 3x3 unsharp mask to match painted arenas."""
    out = rgba.copy()
    rgb = out[:, :, :3]
    alpha = out[:, :, 3]
    mask = alpha > 0.05

    # Clean centered contrast curve (no gamma washout or white lift)
    rgb = np.clip((rgb - 0.5) * 1.12 + 0.50, 0.0, 1.0)
    # Soft highlight rolloff above 0.78 to keep steel blades & bright robes rich
    rgb = np.where(rgb > 0.78, 0.78 + (rgb - 0.78) * 0.62, rgb)
    # Smart vibrance boost (pushes desaturated tones more without clipping vibrant colors)
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2])[:, :, None]
    sat_est = np.max(rgb, axis=2, keepdims=True) - np.min(rgb, axis=2, keepdims=True)
    vib_factor = 1.26 + 0.28 * (1.0 - sat_est)
    rgb = np.clip(lum + (rgb - lum) * vib_factor, 0.0, 1.0)
    # Subtle golden-hour warmth
    rgb[:, :, 0] = np.clip(rgb[:, :, 0] * 1.02, 0.0, 1.0)
    rgb[:, :, 1] = np.clip(rgb[:, :, 1] * 1.005, 0.0, 1.0)
    rgb[:, :, 2] = np.clip(rgb[:, :, 2] * 0.985, 0.0, 1.0)

    out[:, :, :3] = np.where(mask[:, :, None], rgb, 0.0)
    return apply_unsharp_mask(out, strength=unsharp_strength)


def apply_ink_outline(rgba: np.ndarray, radius_px: int, outline_rgb: Tuple[float, float, float]) -> np.ndarray:
    if radius_px <= 0:
        return rgba
    h, w, _ = rgba.shape
    alpha = rgba[:, :, 3]

    # Build circular dilation mask via shifted slices (pure numpy, zero scipy dependency)
    dilated = alpha.copy()
    r2 = radius_px * radius_px
    for dy in range(-radius_px, radius_px + 1):
        for dx in range(-radius_px, radius_px + 1):
            if dx == 0 and dy == 0:
                continue
            if dx * dx + dy * dy > r2 + 0.5:
                continue
            src_y0 = max(0, -dy)
            src_y1 = min(h, h - dy)
            dst_y0 = max(0, dy)
            dst_y1 = min(h, h + dy)
            src_x0 = max(0, -dx)
            src_x1 = min(w, w - dx)
            dst_x0 = max(0, dx)
            dst_x1 = min(w, w + dx)
            dilated[dst_y0:dst_y1, dst_x0:dst_x1] = np.maximum(
                dilated[dst_y0:dst_y1, dst_x0:dst_x1],
                alpha[src_y0:src_y1, src_x0:src_x1],
            )

    # Crisp outline alpha behind sprite using alpha-over compositing
    bg_a = np.clip((dilated - 0.15) * 1.4, 0.0, 1.0)
    fg_a = alpha
    out_a = fg_a + bg_a * (1.0 - fg_a)
    safe_out_a = np.where(out_a > 1e-5, out_a, 1.0)

    out_rgb = np.empty((h, w, 3), dtype=np.float32)
    for c in range(3):
        fg_c = rgba[:, :, c]
        bg_c = outline_rgb[c]
        out_rgb[:, :, c] = (fg_c * fg_a + bg_c * bg_a * (1.0 - fg_a)) / safe_out_a

    out = np.empty_like(rgba)
    out[:, :, :3] = np.where(out_a[:, :, None] > 1e-5, out_rgb, 0.0)
    out[:, :, 3] = out_a
    return out


def find_input_sources(input_path: Path) -> Tuple[str, Dict[str, Path]]:
    if input_path.is_file():
        return ("single", {"single": input_path})
    if not input_path.is_dir():
        raise FileNotFoundError(f"Input path does not exist: {input_path}")

    found: Dict[str, Path] = {}
    for anim in ANIM_ORDER:
        for ext in SUPPORTED_EXTS:
            candidate = input_path / f"{anim}{ext}"
            if candidate.exists():
                found[anim] = candidate
                break

    if found:
        return ("multi_file", found)

    # Fallback: single model file inside directory
    files = sorted([p for p in input_path.iterdir() if p.is_file() and p.suffix.lower() in SUPPORTED_EXTS])
    if files:
        return ("single", {"single": files[0]})

    raise FileNotFoundError(f"No .glb/.gltf/.fbx files found in {input_path}")


def classify_action_name(name: str) -> Optional[str]:
    low = name.lower()
    if any(k in low for k in ("ult", "ultimate", "super", "special")):
        return "ult"
    if any(k in low for k in ("death", "die", "dead", "fall")):
        return "death"
    if any(k in low for k in ("attack", "cast", "spell", "slash", "hit", "punch")):
        return "attack"
    if any(k in low for k in ("walk", "run", "move", "locomotion")):
        return "walk"
    if any(k in low for k in ("idle", "stand", "breath", "wait")):
        return "idle"
    return None


def ensure_base_color_textures(objects: List[bpy.types.Object], search_dir: Path, char_id: str = "") -> None:
    """Ensure every mesh material has a valid TEX_IMAGE linked to Base Color; re-bind from sibling .glb if missing/disconnected."""
    missing = []
    for obj in objects:
        if not is_renderable_mesh(obj):
            continue
        for mat in obj.data.materials:
            if not mat or not mat.node_tree:
                continue
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            # Harden Alpha & Metallic on imported body meshes so FBX exports never look translucent or chrome-black
            alpha_inp = bsdf.inputs.get("Alpha")
            if alpha_inp and not alpha_inp.is_linked:
                alpha_inp.default_value = 1.0
            metal_inp = bsdf.inputs.get("Metallic")
            if metal_inp and not metal_inp.is_linked:
                metal_inp.default_value = 0.0
            base_inp = bsdf.inputs.get("Base Color")
            has_linked_tex = False
            if base_inp and base_inp.is_linked:
                src = base_inp.links[0].from_node
                if src.type == "TEX_IMAGE" and src.image is not None and src.image.size[0] > 0:
                    try:
                        src.image.colorspace_settings.name = "sRGB"
                    except Exception:
                        pass
                    has_linked_tex = True
            if not has_linked_tex:
                missing.append((mat, bsdf))

    if not missing or not search_dir.is_dir():
        return

    preferred = search_dir / f"{char_id}.glb" if char_id else None
    if preferred and preferred.exists():
        glb_files = [preferred]
    else:
        glb_files = sorted([p for p in search_dir.iterdir() if p.is_file() and p.suffix.lower() in (".glb", ".gltf")])
    if not glb_files:
        return

    before_objs = set(bpy.data.objects)
    before_imgs = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=str(glb_files[0]))
    ref_objs = [o for o in (set(bpy.data.objects) - before_objs)]
    ref_imgs = [i for i in (set(bpy.data.images) - before_imgs) if i.size[0] > 0]
    fallback_img = ref_imgs[0] if ref_imgs else None
    for obj in ref_objs:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    if not fallback_img:
        return

    for mat, bsdf in missing:
        existing_tex = next(
            (n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image is not None and n.image.size[0] > 0),
            None,
        )
        if existing_tex is None:
            existing_tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
            existing_tex.image = fallback_img
        base_inp = bsdf.inputs.get("Base Color")
        if base_inp:
            for link in list(base_inp.links):
                mat.node_tree.links.remove(link)
            mat.node_tree.links.new(existing_tex.outputs["Color"], base_inp)


def sample_frame_numbers(start: float, end: float, count: int, loop: bool, anim_name: str = "") -> List[float]:
    if count <= 1 or end <= start:
        return [start]
    # For long idle clips (> 90 frames, e.g. 5-10s Mixamo breathing), sample a smooth ping-pong loop
    if anim_name == "idle" and (end - start) > 90.0:
        span = 54.0
        if count == 6:
            ratios = [0.0, 0.30, 0.65, 1.0, 0.65, 0.30]
        else:
            half = max(1, count // 2)
            ratios = [i / half for i in range(half)] + [1.0 - (i / max(1, count - half)) for i in range(count - half)]
        return [start + span * r for r in ratios]
    if loop:
        return [start + (end - start) * (i / count) for i in range(count)]
    return [start + (end - start) * (i / (count - 1)) for i in range(count)]


def make_stylized_material(
    name: str,
    base_color: Tuple[float, float, float, float],
    metallic: float = 0.0,
    roughness: float = 0.45,
    emission_color: Optional[Tuple[float, float, float, float]] = None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_color
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if emission_color is not None and emission_strength > 0:
            em_inp = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
            if em_inp:
                em_inp.default_value = emission_color
            em_str = bsdf.inputs.get("Emission Strength")
            if em_str:
                em_str.default_value = emission_strength
    return mat


def build_olympus_spear(scene: bpy.types.Scene) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build a stylized Clash Royale golden Olympus lightning spear aligned along local +Z."""
    weapon_root = bpy.data.objects.new("WEAPON_ROOT", None)
    scene.collection.objects.link(weapon_root)
    parts: List[bpy.types.Object] = []

    gold_mat = make_stylized_material("SpearGold", (0.84, 0.62, 0.16, 1.0), metallic=0.65, roughness=0.36)
    grip_mat = make_stylized_material("SpearGrip", (0.34, 0.19, 0.10, 1.0), metallic=0.05, roughness=0.72)
    blade_mat = make_stylized_material(
        "SpearBladeGold",
        (0.90, 0.72, 0.24, 1.0),
        metallic=0.75,
        roughness=0.28,
        emission_color=(0.35, 0.86, 1.0, 1.0),
        emission_strength=0.2,
    )
    cyan_mat = make_stylized_material(
        "SpearLightningCore",
        (0.25, 0.90, 1.0, 1.0),
        metallic=0.1,
        roughness=0.2,
        emission_color=(0.15, 0.88, 1.0, 1.0),
        emission_strength=2.0,
    )

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
        obj.parent = weapon_root
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
        parts.append(obj)
        return obj

    # Shaft (centered so z=0 is grip position inside fist)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.032, depth=1.95, location=(0.0, 0.0, 0.26))
    add_part(bpy.context.active_object, gold_mat)

    # Leather grip wrap around hand
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.041, depth=0.38, location=(0.0, 0.0, 0.02))
    add_part(bpy.context.active_object, grip_mat)

    # Butt cap spike at bottom
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.052, radius2=0.008, depth=0.18, location=(0.0, 0.0, -0.78), rotation=(math.pi, 0.0, 0.0))
    add_part(bpy.context.active_object, gold_mat)

    # Guard collar rings below spearhead
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.068, depth=0.06, location=(0.0, 0.0, 1.18))
    add_part(bpy.context.active_object, gold_mat)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.054, depth=0.09, location=(0.0, 0.0, 1.25))
    add_part(bpy.context.active_object, cyan_mat)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.088, depth=0.06, location=(0.0, 0.0, 1.32))
    add_part(bpy.context.active_object, gold_mat)

    # Broad faceted diamond Olympus spearhead (Clash Royale chunky readable silhouette)
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.17, radius2=0.0, depth=0.52, location=(0.0, 0.0, 1.60), rotation=(0.0, 0.0, math.pi / 4))
    head = bpy.context.active_object
    head.scale = (1.0, 0.36, 1.0)
    add_part(head, blade_mat)

    # Lower barbed flare on spearhead
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.17, radius2=0.04, depth=0.16, location=(0.0, 0.0, 1.29), rotation=(math.pi, 0.0, math.pi / 4))
    barb = bpy.context.active_object
    barb.scale = (1.0, 0.36, 1.0)
    add_part(barb, gold_mat)

    # Glowing lightning ring encircling collar
    bpy.ops.mesh.primitive_torus_add(major_segments=16, minor_segments=6, major_radius=0.11, minor_radius=0.016, location=(0.0, 0.0, 1.25))
    add_part(bpy.context.active_object, cyan_mat)

    # Chunkier Clash Royale proportions (0.76x length along Z, keep wide readable tip)
    for p in parts:
        p.location.z *= 0.76
        p.scale.z *= 0.76

    return weapon_root, parts


def build_aleix_greatsword(scene: bpy.types.Scene, skin_id: str = "") -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build Aleix's chunky Clash Royale steel-and-gold greatsword aligned along local +Z."""
    import bmesh

    weapon_root = bpy.data.objects.new("WEAPON_ROOT", None)
    scene.collection.objects.link(weapon_root)
    parts: List[bpy.types.Object] = []

    if skin_id == "aleix_dark_arc":
        steel_mat = make_stylized_material("SwordObsidian", (0.07, 0.07, 0.09, 1.0), metallic=0.45, roughness=0.42)
        edge_mat = make_stylized_material(
            "SwordCrimsonEdge",
            (0.95, 0.10, 0.22, 1.0),
            metallic=0.25,
            roughness=0.26,
            emission_color=(0.95, 0.10, 0.22, 1.0),
            emission_strength=2.2,
        )
        gold_mat = make_stylized_material("SwordDarkIron", (0.28, 0.07, 0.09, 1.0), metallic=0.42, roughness=0.38)
        grip_mat = make_stylized_material("SwordDarkGrip", (0.12, 0.06, 0.07, 1.0), metallic=0.0, roughness=0.76)
    else:
        steel_mat = make_stylized_material("SwordSteel", (0.20, 0.27, 0.37, 1.0), metallic=0.32, roughness=0.48)
        edge_mat = make_stylized_material("SwordEdge", (0.45, 0.54, 0.65, 1.0), metallic=0.35, roughness=0.36)
        gold_mat = make_stylized_material("SwordGold", (0.80, 0.52, 0.10, 1.0), metallic=0.32, roughness=0.42)
        grip_mat = make_stylized_material("SwordGrip", (0.28, 0.14, 0.06, 1.0), metallic=0.0, roughness=0.78)

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
        obj.parent = weapon_root
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
        parts.append(obj)
        return obj

    # Handle wrapped around z=0 (grip center inside fist)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.044, depth=0.44, location=(0.0, 0.0, -0.02))
    add_part(bpy.context.active_object, grip_mat)

    # Leather grip rings
    for rz in (-0.16, -0.06, 0.04, 0.14):
        bpy.ops.mesh.primitive_torus_add(major_segments=12, minor_segments=6, major_radius=0.046, minor_radius=0.008, location=(0.0, 0.0, rz))
        add_part(bpy.context.active_object, gold_mat)

    # Round golden pommel
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.072, location=(0.0, 0.0, -0.27))
    add_part(bpy.context.active_object, gold_mat)

    # Chunky beveled rectangular gold crossguard (signature look from card-aleix.png)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.22))
    guard = bpy.context.active_object
    guard.scale = (0.48, 0.15, 0.12)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bev = guard.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.022
    bev.segments = 2
    add_part(guard, gold_mat)

    # Broad faceted diamond-cross-section greatsword blade (custom bmesh for crisp Supercell bevels!)
    mesh = bpy.data.meshes.new("AleixBladeMesh")
    bm = bmesh.new()
    # Cross-section profile: wide X (cutting edge), thinner Y (spine thickness)
    sections = [
        (0.28, 0.17, 0.056),  # base at guard
        (0.55, 0.18, 0.054),
        (1.05, 0.19, 0.050),
        (1.36, 0.185, 0.044), # shoulder before tip
    ]
    rings = []
    for z, hw, ht in sections:
        v_l = bm.verts.new((-hw, 0.0, z))
        v_f = bm.verts.new((0.0, ht, z))
        v_r = bm.verts.new((hw, 0.0, z))
        v_b = bm.verts.new((0.0, -ht, z))
        rings.append((v_l, v_f, v_r, v_b))
    for i in range(len(rings) - 1):
        a = rings[i]
        b = rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    # Bottom cap & sharp angled tip
    bm.faces.new(rings[0][::-1])
    tip = bm.verts.new((0.0, 0.0, 1.66))
    top = rings[-1]
    for k in range(4):
        kn = (k + 1) % 4
        bm.faces.new((top[k], top[kn], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    blade_obj = bpy.data.objects.new("AleixBlade", mesh)
    scene.collection.objects.link(blade_obj)
    add_part(blade_obj, steel_mat)

    # Raised bright center ridge strip along blade for strong visual pop
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.80))
    ridge = bpy.context.active_object
    ridge.scale = (0.048, 0.105, 0.96)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add_part(ridge, edge_mat)

    # Chunkier Clash Royale proportions (0.80x length along Z, keep broad readable blade)
    for p in parts:
        p.location.z *= 0.80
        p.scale.z *= 0.80

    return weapon_root, parts


def build_leoy_sword(scene: bpy.types.Scene, clash_style: bool = False) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build Leoy's chunky Clash Royale steel-and-gold (or Hextech cyan runesword) aligned along local +Z."""
    import bmesh

    weapon_root = bpy.data.objects.new("WEAPON_SWORD", None)
    scene.collection.objects.link(weapon_root)
    parts: List[bpy.types.Object] = []

    if clash_style:
        steel_mat = make_stylized_material(
            "LeoyHextechBlade",
            (0.08, 0.56, 0.98, 1.0),
            metallic=0.18,
            roughness=0.24,
            emission_color=(0.12, 0.68, 1.0, 1.0),
            emission_strength=1.55,
        )
        edge_mat = make_stylized_material(
            "LeoyHextechCore",
            (0.65, 0.97, 1.0, 1.0),
            metallic=0.08,
            roughness=0.18,
            emission_color=(0.60, 0.96, 1.0, 1.0),
            emission_strength=3.0,
        )
        gold_mat = make_stylized_material("LeoyGold", (0.86, 0.60, 0.14, 1.0), metallic=0.40, roughness=0.36)
        grip_mat = make_stylized_material("LeoyObsidianGrip", (0.09, 0.10, 0.14, 1.0), metallic=0.05, roughness=0.72)
    else:
        # Luminous electric sky-blue enchanted blade matching card-leoy.png
        steel_mat = make_stylized_material(
            "LeoyAzureBlade",
            (0.08, 0.52, 0.96, 1.0),
            metallic=0.22,
            roughness=0.26,
            emission_color=(0.10, 0.64, 1.0, 1.0),
            emission_strength=1.45,
        )
        edge_mat = make_stylized_material(
            "LeoyPlasmaCore",
            (0.68, 0.97, 1.0, 1.0),
            metallic=0.08,
            roughness=0.16,
            emission_color=(0.62, 0.96, 1.0, 1.0),
            emission_strength=3.0,
        )
        gold_mat = make_stylized_material("LeoyGold", (0.86, 0.60, 0.14, 1.0), metallic=0.42, roughness=0.34)
        grip_mat = make_stylized_material("LeoyGrip", (0.08, 0.14, 0.28, 1.0), metallic=0.05, roughness=0.68)

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
        obj.parent = weapon_root
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
        parts.append(obj)
        return obj

    if clash_style:
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.042, depth=0.32, location=(0.0, 0.0, -0.02))
        add_part(bpy.context.active_object, grip_mat)
        for rz in (-0.11, -0.02, 0.07):
            bpy.ops.mesh.primitive_torus_add(major_segments=12, minor_segments=6, major_radius=0.044, minor_radius=0.009, location=(0.0, 0.0, rz))
            add_part(bpy.context.active_object, gold_mat)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.064, location=(0.0, 0.0, -0.21))
        add_part(bpy.context.active_object, gold_mat)

        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.15))
        guard = bpy.context.active_object
        guard.scale = (0.42, 0.13, 0.095)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bev = guard.modifiers.new("Bevel", "BEVEL")
        bev.width = 0.018
        bev.segments = 2
        add_part(guard, gold_mat)

        sections = [(0.19, 0.135, 0.044), (0.48, 0.142, 0.042), (0.82, 0.125, 0.036)]
        tip_z = 1.04
        ridge_loc_z = 0.54
        ridge_scale = (0.044, 0.088, 0.66)
    else:
        bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.036, depth=0.30, location=(0.0, 0.0, -0.02))
        add_part(bpy.context.active_object, grip_mat)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.058, location=(0.0, 0.0, -0.20))
        add_part(bpy.context.active_object, gold_mat)

        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.15))
        guard = bpy.context.active_object
        guard.scale = (0.34, 0.11, 0.085)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bev = guard.modifiers.new("Bevel", "BEVEL")
        bev.width = 0.016
        bev.segments = 2
        add_part(guard, gold_mat)

        sections = [(0.19, 0.105, 0.036), (0.48, 0.098, 0.034), (0.86, 0.085, 0.028)]
        tip_z = 1.12
        ridge_loc_z = 0.56
        ridge_scale = (0.032, 0.068, 0.68)

    mesh = bpy.data.meshes.new("LeoyBladeMesh")
    bm = bmesh.new()
    rings = []
    for z, hw, ht in sections:
        rings.append((
            bm.verts.new((-hw, 0.0, z)),
            bm.verts.new((0.0, ht, z)),
            bm.verts.new((hw, 0.0, z)),
            bm.verts.new((0.0, -ht, z)),
        ))
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    bm.faces.new(rings[0][::-1])
    tip = bm.verts.new((0.0, 0.0, tip_z))
    for k in range(4):
        kn = (k + 1) % 4
        bm.faces.new((rings[-1][k], rings[-1][kn], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    blade = bpy.data.objects.new("LeoyBlade", mesh)
    scene.collection.objects.link(blade)
    add_part(blade, steel_mat)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, ridge_loc_z))
    ridge = bpy.context.active_object
    ridge.scale = ridge_scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add_part(ridge, edge_mat)

    # Glowing sky-blue Hextech crystal gem set into the crossguard center
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.048, location=(0.0, 0.0, 0.15))
    gem = bpy.context.active_object
    gem.scale = (1.0, 1.35, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add_part(gem, edge_mat)

    return weapon_root, parts


def build_lantoin_staff(scene: bpy.types.Scene) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build Lantoin's sculpted Sanctuary Golden Lantern Magic Staff aligned along local +Z (matching card-lantoin.png)."""
    weapon_root = bpy.data.objects.new("WEAPON_STAFF", None)
    scene.collection.objects.link(weapon_root)
    parts: List[bpy.types.Object] = []

    wood_mat = make_stylized_material("LantoinStaffWood", (0.28, 0.16, 0.08, 1.0), metallic=0.0, roughness=0.66)
    gold_mat = make_stylized_material("LantoinStaffGold", (0.88, 0.64, 0.16, 1.0), metallic=0.48, roughness=0.30)
    jade_orb_mat = make_stylized_material(
        "LantoinLanternEmerald",
        (0.18, 0.92, 0.54, 1.0),
        metallic=0.05,
        roughness=0.18,
        emission_color=(0.24, 0.98, 0.58, 1.0),
        emission_strength=2.8,
    )
    core_mat = make_stylized_material(
        "LantoinLanternCore",
        (0.98, 0.96, 0.68, 1.0),
        metallic=0.0,
        roughness=0.12,
        emission_color=(1.0, 0.95, 0.64, 1.0),
        emission_strength=3.6,
    )

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
        obj.parent = weapon_root
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
        parts.append(obj)
        return obj

    # Hand grip is at z=0.0; shaft extends downward to z=-0.52 and upward to lantern collar at z=+0.74
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.036, depth=1.24, location=(0.0, 0.0, 0.10))
    add_part(bpy.context.active_object, wood_mat)

    # Golden butt-cap & decorative grip bands
    bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=0.046, radius2=0.014, depth=0.12, location=(0.0, 0.0, -0.56))
    cap = bpy.context.active_object
    cap.rotation_euler = Euler((math.pi, 0.0, 0.0), "XYZ")
    add_part(cap, gold_mat)

    for rz in (-0.18, 0.18, 0.56):
        bpy.ops.mesh.primitive_torus_add(
            major_segments=12,
            minor_segments=6,
            major_radius=0.044,
            minor_radius=0.011,
            location=(0.0, 0.0, rz),
        )
        add_part(bpy.context.active_object, gold_mat)

    # Flared forged-gold lantern cradle base (z=0.72..0.82)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.052, radius2=0.155, depth=0.14, location=(0.0, 0.0, 0.74))
    add_part(bpy.context.active_object, gold_mat)

    # Glowing emerald-jade lantern crystal orb + bright golden inner core (z=0.95)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.112, location=(0.0, 0.0, 0.95))
    orb = bpy.context.active_object
    orb.scale = (1.0, 1.0, 1.18)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add_part(orb, jade_orb_mat)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.064, location=(0.0, 0.0, 0.95))
    add_part(bpy.context.active_object, core_mat)

    # 4 golden vertical lantern cage pillars framing the glowing emerald orb
    for i in range(4):
        ang = math.radians(45.0 + i * 90.0)
        px = math.cos(ang) * 0.132
        py = math.sin(ang) * 0.132
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.018, depth=0.30, location=(px, py, 0.96))
        add_part(bpy.context.active_object, gold_mat)

    # Golden lantern upper eaves & pointed roof spire (z=1.12..1.34)
    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.175, radius2=0.036, depth=0.16, location=(0.0, 0.0, 1.18))
    add_part(bpy.context.active_object, gold_mat)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=0.044, location=(0.0, 0.0, 1.29))
    add_part(bpy.context.active_object, gold_mat)

    bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.032, radius2=0.005, depth=0.11, location=(0.0, 0.0, 1.36))
    add_part(bpy.context.active_object, gold_mat)

    # Scale cleanly to match Lantoin's heroic proportions
    for p in parts:
        p.location *= 0.88
        p.scale *= 0.88

    return weapon_root, parts


def build_batys_kunai(scene: bpy.types.Scene) -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build Batys's oversized readable ninja kunai aligned along local +Z."""
    weapon_root = bpy.data.objects.new("WEAPON_KUNAI", None)
    scene.collection.objects.link(weapon_root)
    parts: List[bpy.types.Object] = []

    blade_mat = make_stylized_material("KunaiSteel", (0.24, 0.28, 0.36, 1.0), metallic=0.45, roughness=0.35)
    wrap_mat = make_stylized_material("KunaiWrap", (0.72, 0.14, 0.14, 1.0), metallic=0.0, roughness=0.72)
    gold_mat = make_stylized_material("KunaiRing", (0.88, 0.66, 0.18, 1.0), metallic=0.5, roughness=0.35)

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
        obj.parent = weapon_root
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
        parts.append(obj)
        return obj

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.030, depth=0.28, location=(0.0, 0.0, 0.0))
    add_part(bpy.context.active_object, wrap_mat)

    bpy.ops.mesh.primitive_torus_add(major_segments=14, minor_segments=6, major_radius=0.070, minor_radius=0.016, location=(0.0, 0.0, -0.20), rotation=(math.pi / 2, 0.0, 0.0))
    add_part(bpy.context.active_object, gold_mat)

    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.145, radius2=0.0, depth=0.42, location=(0.0, 0.0, 0.34), rotation=(0.0, 0.0, math.pi / 4))
    head = bpy.context.active_object
    head.scale = (1.0, 0.34, 1.0)
    add_part(head, blade_mat)

    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.145, radius2=0.03, depth=0.14, location=(0.0, 0.0, 0.13), rotation=(math.pi, 0.0, math.pi / 4))
    base = bpy.context.active_object
    base.scale = (1.0, 0.34, 1.0)
    add_part(base, blade_mat)

    return weapon_root, parts


def build_saasha_bow(scene: bpy.types.Scene, skin_id: str = "") -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build Saasha's curved royal hunter bow held in LeftHand (vertical arch along local Z, facing +X/-Y)."""
    weapon_root = bpy.data.objects.new("WEAPON_BOW", None)
    scene.collection.objects.link(weapon_root)
    parts: List[bpy.types.Object] = []

    if skin_id == "saasha_scarlet":
        wood_mat = make_stylized_material("BowObsidian", (0.10, 0.08, 0.10, 1.0), metallic=0.18, roughness=0.52)
        gold_mat = make_stylized_material("BowRuby", (0.78, 0.10, 0.14, 1.0), metallic=0.42, roughness=0.34)
        string_mat = make_stylized_material(
            "BowCrimsonString",
            (1.0, 0.18, 0.24, 1.0),
            metallic=0.0,
            roughness=0.35,
            emission_color=(1.0, 0.18, 0.24, 1.0),
            emission_strength=1.8,
        )
    else:
        wood_mat = make_stylized_material("BowWood", (0.42, 0.23, 0.10, 1.0), metallic=0.0, roughness=0.66)
        gold_mat = make_stylized_material("BowGold", (0.88, 0.64, 0.18, 1.0), metallic=0.48, roughness=0.34)
        string_mat = make_stylized_material("BowString", (0.94, 0.96, 1.0, 1.0), metallic=0.0, roughness=0.45, emission_color=(0.75, 0.92, 1.0, 1.0), emission_strength=0.45)

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
        obj.parent = weapon_root
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
        parts.append(obj)
        return obj

    # Curved bow limbs built as a smooth segmented curve along Z, arching out toward +Y
    curve_data = bpy.data.curves.new("BowCurve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = 0.032
    curve_data.bevel_resolution = 4
    spline = curve_data.splines.new("POLY")
    pts = [
        (0.0, -0.18, -0.68),
        (0.0, 0.05, -0.46),
        (0.0, 0.12, -0.20),
        (0.0, 0.08, 0.0),
        (0.0, 0.12, 0.20),
        (0.0, 0.05, 0.46),
        (0.0, -0.18, 0.68),
    ]
    spline.points.add(len(pts) - 1)
    for idx, (x, y, z) in enumerate(pts):
        spline.points[idx].co = (x, y, z, 1.0)
    bow_obj = bpy.data.objects.new("BowLimbs", curve_data)
    scene.collection.objects.link(bow_obj)
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = bow_obj
    bow_obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    bow_obj = bpy.context.active_object
    bow_obj.select_set(False)
    add_part(bow_obj, wood_mat)

    # Gold riser grip at center (0, 0.08, 0) shifted so hand grips (0,0,0)
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.044, depth=0.22, location=(0.0, 0.08, 0.0))
    add_part(bpy.context.active_object, gold_mat)

    # Gold tip caps
    for sz in (-0.68, 0.68):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=0.044, location=(0.0, -0.18, sz))
        add_part(bpy.context.active_object, gold_mat)

    # Taut bowstring connecting top and bottom tips
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.008, depth=1.36, location=(0.0, -0.18, 0.0))
    add_part(bpy.context.active_object, string_mat)

    # Offset slightly so grip rests at local origin
    for p in parts:
        p.location.y -= 0.08

    return weapon_root, parts


def build_shadow_dagger(scene: bpy.types.Scene, name: str, skin_id: str = "") -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build Viktor's dark shadow-steel assassin dagger aligned along local +Z."""
    import bmesh

    weapon_root = bpy.data.objects.new(name, None)
    scene.collection.objects.link(weapon_root)
    parts: List[bpy.types.Object] = []

    if skin_id == "viktor_unhooded":
        blade_mat = make_stylized_material(f"{name}_LilacSteel", (0.52, 0.48, 0.68, 1.0), metallic=0.45, roughness=0.34)
        edge_mat = make_stylized_material(
            f"{name}_AmethystEdge",
            (0.72, 0.30, 0.98, 1.0),
            metallic=0.2,
            roughness=0.26,
            emission_color=(0.72, 0.30, 0.98, 1.0),
            emission_strength=1.4,
        )
        gold_mat = make_stylized_material(f"{name}_SilverGuard", (0.64, 0.62, 0.78, 1.0), metallic=0.45, roughness=0.36)
        grip_mat = make_stylized_material(f"{name}_Grip", (0.18, 0.14, 0.24, 1.0), metallic=0.0, roughness=0.72)
    else:
        blade_mat = make_stylized_material(f"{name}_Steel", (0.14, 0.18, 0.26, 1.0), metallic=0.45, roughness=0.38)
        edge_mat = make_stylized_material(f"{name}_Edge", (0.34, 0.88, 0.48, 1.0), metallic=0.2, roughness=0.30, emission_color=(0.20, 0.85, 0.42, 1.0), emission_strength=0.45)
        gold_mat = make_stylized_material(f"{name}_Gold", (0.76, 0.56, 0.18, 1.0), metallic=0.45, roughness=0.40)
        grip_mat = make_stylized_material(f"{name}_Grip", (0.16, 0.12, 0.18, 1.0), metallic=0.0, roughness=0.76)

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
        obj.parent = weapon_root
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
        parts.append(obj)
        return obj

    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.030, depth=0.24, location=(0.0, 0.0, 0.0))
    add_part(bpy.context.active_object, grip_mat)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.13))
    guard = bpy.context.active_object
    guard.scale = (0.20, 0.08, 0.055)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add_part(guard, gold_mat)

    mesh = bpy.data.meshes.new(f"{name}_BladeMesh")
    bm = bmesh.new()
    rings = [
        (0.15, 0.075, 0.028),
        (0.36, 0.068, 0.024),
        (0.55, 0.044, 0.018),
    ]
    bm_rings = []
    for z, hw, ht in rings:
        bm_rings.append((
            bm.verts.new((-hw, 0.0, z)),
            bm.verts.new((0.0, ht, z)),
            bm.verts.new((hw, 0.0, z)),
            bm.verts.new((0.0, -ht, z)),
        ))
    for i in range(len(bm_rings) - 1):
        a, b = bm_rings[i], bm_rings[i + 1]
        for k in range(4):
            kn = (k + 1) % 4
            bm.faces.new((a[k], a[kn], b[kn], b[k]))
    bm.faces.new(bm_rings[0][::-1])
    tip = bm.verts.new((0.04, 0.0, 0.72))
    for k in range(4):
        kn = (k + 1) % 4
        bm.faces.new((bm_rings[-1][k], bm_rings[-1][kn], tip))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    blade = bpy.data.objects.new(f"{name}_Blade", mesh)
    scene.collection.objects.link(blade)
    add_part(blade, blade_mat)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.36))
    ridge = bpy.context.active_object
    ridge.scale = (0.022, 0.052, 0.38)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add_part(ridge, edge_mat)

    return weapon_root, parts


def build_berserker_axe(scene: bpy.types.Scene, name: str, skin_id: str = "") -> Tuple[bpy.types.Object, List[bpy.types.Object]]:
    """Build Pauwl's chunky berserker battle-axe aligned along local +Z."""
    weapon_root = bpy.data.objects.new(name, None)
    scene.collection.objects.link(weapon_root)
    parts: List[bpy.types.Object] = []

    if skin_id == "pauwl_abyssal_pirate":
        wood_mat = make_stylized_material(f"{name}_Mahogany", (0.22, 0.12, 0.06, 1.0), metallic=0.0, roughness=0.70)
        steel_mat = make_stylized_material(
            f"{name}_CyanRune",
            (0.28, 0.78, 0.98, 1.0),
            metallic=0.28,
            roughness=0.26,
            emission_color=(0.15, 0.78, 1.0, 1.0),
            emission_strength=1.8,
        )
        red_mat = make_stylized_material(f"{name}_GoldTrim", (0.82, 0.60, 0.16, 1.0), metallic=0.48, roughness=0.36)
    else:
        wood_mat = make_stylized_material(f"{name}_Wood", (0.32, 0.17, 0.08, 1.0), metallic=0.0, roughness=0.76)
        steel_mat = make_stylized_material(f"{name}_Steel", (0.26, 0.30, 0.38, 1.0), metallic=0.36, roughness=0.44)
        red_mat = make_stylized_material(f"{name}_Trim", (0.72, 0.14, 0.12, 1.0), metallic=0.1, roughness=0.58)

    def add_part(obj: bpy.types.Object, mat: bpy.types.Material) -> bpy.types.Object:
        obj.parent = weapon_root
        if obj.data.materials:
            obj.data.materials[0] = mat
        else:
            obj.data.materials.append(mat)
        parts.append(obj)
        return obj

    # Thick wooden haft (compact lower stub below fist at z=0 so it never pokes through forearm)
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.036, depth=0.76, location=(0.0, 0.0, 0.24))
    add_part(bpy.context.active_object, wood_mat)

    # Red binding rings
    for rz in (-0.10, 0.14, 0.40):
        bpy.ops.mesh.primitive_torus_add(major_segments=10, minor_segments=6, major_radius=0.042, minor_radius=0.011, location=(0.0, 0.0, rz))
        add_part(bpy.context.active_object, red_mat)

    # Heavy axe collar
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.50))
    collar = bpy.context.active_object
    collar.scale = (0.14, 0.10, 0.14)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    add_part(collar, steel_mat)

    # Chunky flared axe blade head
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.22, radius2=0.08, depth=0.28, location=(0.18, 0.0, 0.50), rotation=(0.0, -math.pi / 2, math.pi / 4))
    blade = bpy.context.active_object
    blade.scale = (1.0, 0.24, 1.0)
    add_part(blade, steel_mat)

    # Back spike counterweight
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.075, radius2=0.0, depth=0.18, location=(-0.14, 0.0, 0.50), rotation=(0.0, math.pi / 2, math.pi / 4))
    spike = bpy.context.active_object
    spike.scale = (1.0, 0.35, 1.0)
    add_part(spike, red_mat)

    for p in parts:
        p.location *= 0.84
        p.scale *= 0.84

    return weapon_root, parts


def build_or_load_weapon(
    scene: bpy.types.Scene,
    weapon_mode: str,
    search_dir: Path,
    skin_id: str = "",
    clash_style: bool = False,
) -> Tuple[List[Tuple[bpy.types.Object, str]], List[bpy.types.Object]]:
    if weapon_mode == "none":
        return [], []
    if weapon_mode == "spear":
        r, p = build_olympus_spear(scene)
        return [(r, "RightHand")], p
    if weapon_mode == "greatsword":
        r, p = build_aleix_greatsword(scene, skin_id=skin_id)
        return [(r, "RightHand")], p
    if weapon_mode == "sword":
        r, p = build_leoy_sword(scene, clash_style=clash_style)
        return [(r, "RightHand")], p
    if weapon_mode == "kunai":
        r, p = build_batys_kunai(scene)
        return [(r, "RightHand")], p
    if weapon_mode == "bow":
        r, p = build_saasha_bow(scene, skin_id=skin_id)
        return [(r, "LeftHand")], p
    if weapon_mode == "daggers":
        r1, p1 = build_shadow_dagger(scene, "WEAPON_DAGGER_R", skin_id=skin_id)
        r2, p2 = build_shadow_dagger(scene, "WEAPON_DAGGER_L", skin_id=skin_id)
        return [(r1, "RightHand"), (r2, "LeftHand")], p1 + p2
    if weapon_mode == "dual_axes":
        r1, p1 = build_berserker_axe(scene, "WEAPON_AXE_R", skin_id=skin_id)
        r2, p2 = build_berserker_axe(scene, "WEAPON_AXE_L", skin_id=skin_id)
        return [(r1, "RightHand"), (r2, "LeftHand")], p1 + p2
    if weapon_mode == "staff":
        r, p = build_lantoin_staff(scene)
        return [(r, "RightHand")], p
    if weapon_mode == "auto" and search_dir.is_dir():
        glb = search_dir / "weapon.glb"
        if glb.exists():
            root = bpy.data.objects.new("WEAPON_ROOT", None)
            scene.collection.objects.link(root)
            imported = import_model_file(glb)
            imported_set = set(imported)
            for obj in imported:
                if obj.parent is None or obj.parent not in imported_set:
                    obj.parent = root
            return [(root, "RightHand")], imported
    return [], []


def update_weapons_transforms(
    weapon_mounts: List[Tuple[bpy.types.Object, str]],
    armatures: List[bpy.types.Object],
    anim_name: str = "idle",
    weapon_mode: str = "none",
    root: Optional[bpy.types.Object] = None,
) -> None:
    for weapon_root, bone_suffix in weapon_mounts:
        update_weapon_transform(
            weapon_root,
            armatures,
            bone_suffix=bone_suffix,
            anim_name=anim_name,
            weapon_mode=weapon_mode,
            root=root,
        )


def delete_weapon_mounts(
    weapon_objs: List[bpy.types.Object],
    weapon_mounts: List[Tuple[bpy.types.Object, str]],
) -> None:
    to_remove = list(weapon_objs)
    for root, _ in weapon_mounts:
        if root and root not in to_remove:
            to_remove.append(root)
    for obj in to_remove:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)


def update_weapon_transform(
    weapon_root: Optional[bpy.types.Object],
    armatures: List[bpy.types.Object],
    bone_suffix: str = "RightHand",
    anim_name: str = "idle",
    weapon_mode: str = "none",
    root: Optional[bpy.types.Object] = None,
) -> None:
    """Place weapon cleanly inside the hand bone with normalized unit scale (immune to Mixamo 0.01 scale)."""
    if weapon_root is None or not armatures:
        return
    arm = armatures[0]
    hand = next((b for b in arm.pose.bones if b.name.endswith(bone_suffix)), None)
    if hand is None:
        return

    world_head = arm.matrix_world @ hand.head
    world_tail = arm.matrix_world @ hand.tail
    side = bone_suffix[:-4]
    forearm = hand.parent if hand.parent else next((b for b in arm.pose.bones if b.name.endswith(f"{side}ForeArm")), None)
    forearm_head = (arm.matrix_world @ forearm.head) if forearm is not None else (world_head + Vector((0.0, 0.20, 0.0)))
    forearm_len = max(0.05, (world_head - forearm_head).length)
    forearm_dir = (world_head - forearm_head).normalized()

    mid_bone = next((b for b in arm.pose.bones if b.name.endswith(f"{side}HandMiddle1")), None)
    idx_bone = next((b for b in arm.pose.bones if b.name.endswith(f"{side}HandIndex1")), None)
    if weapon_mode == "dual_axes" and idx_bone is not None:
        grip_pos = world_head.lerp(arm.matrix_world @ idx_bone.head, 0.45)
    elif mid_bone is not None:
        grip_pos = (world_head + (arm.matrix_world @ mid_bone.head)) * 0.5
    elif (world_tail - world_head).length <= forearm_len * 0.85:
        grip_pos = world_head.lerp(world_tail, 0.5)
    else:
        # glTF 2.0 does not store leaf bone tails; Blender assigns ~3m dummy tails on import.
        grip_pos = world_head + forearm_dir * (forearm_len * (0.14 if weapon_mode == "dual_axes" else 0.16))

    from mathutils import Matrix

    # Extract real anatomical fist grip axis: from ring/pinky knuckle toward index knuckle (thumb side = tip)
    # Bypass unstable finger knuckle vectors on dual_axes (Pauwl) and sword (Leoy) so weapons never clip torso
    ring_bone = next((b for b in arm.pose.bones if b.name.endswith(f"{side}HandRing1")), None)
    if weapon_mode not in ("dual_axes", "sword", "staff") and idx_bone is not None and ring_bone is not None:
        spear_z = ((arm.matrix_world @ idx_bone.head) - (arm.matrix_world @ ring_bone.head)).normalized()
        bone_mat = arm.matrix_world @ hand.matrix
        up_ref = bone_mat.to_3x3().normalized().col[2].copy()
        if abs(spear_z.dot(up_ref)) > 0.92:
            up_ref = Vector((0.0, 0.0, 1.0)) if abs(spear_z.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        spear_x = up_ref.cross(spear_z).normalized()
        spear_y = spear_z.cross(spear_x).normalized()
        rot_mat = Matrix((
            (spear_x.x, spear_y.x, spear_z.x),
            (spear_x.y, spear_y.y, spear_z.y),
            (spear_x.z, spear_y.z, spear_z.z),
        ))
        final_mat = rot_mat.to_4x4()
    elif weapon_mode in ("sword", "dual_axes", "daggers", "staff"):
        # Anatomically safe weapon orientation with anti-penetration guard away from torso/shoulders
        chest_bone = next((b for b in arm.pose.bones if b.name.endswith("Spine2")), None) or next((b for b in arm.pose.bones if b.name.endswith("Spine1")), None) or next((b for b in arm.pose.bones if b.name.endswith("Hips")), None)
        chest_pos = (arm.matrix_world @ chest_bone.head) if chest_bone is not None else Vector((0.0, 0.0, world_head.z))
        to_body_xy = Vector((chest_pos.x - world_head.x, chest_pos.y - world_head.y, 0.0))
        if to_body_xy.length < 1e-4:
            to_body_xy = Vector((1.0, 0.0, 0.0)) if bone_suffix.startswith("Right") else Vector((-1.0, 0.0, 0.0))
        to_body_xy.normalize()
        out_xy = -to_body_xy

        yaw = root.rotation_euler.z if root is not None else 0.0
        forward_dir = (Euler((0.0, 0.0, yaw), "XYZ").to_matrix() @ Vector((0.0, -1.0, 0.0))).normalized()

        if weapon_mode == "dual_axes":
            up_ref = Vector((0.0, 0.0, 1.0))
            up_perp = up_ref - forearm_dir * up_ref.dot(forearm_dir)
            if up_perp.length < 1e-4:
                up_perp = out_xy.copy()
            else:
                up_perp.normalize()
            if anim_name in ("idle", "walk"):
                # Upright & angled naturally forward from fist; rotates smoothly with arm swing
                blade_z = (up_perp * 0.78 + forearm_dir * 0.48 + out_xy * 0.22).normalized()
            elif anim_name == "death":
                blade_z = (up_perp * 0.45 + forearm_dir * 0.88).normalized()
            else:
                # Attack / ult slash: coupled to forearm swing with anti-torso clearance
                blade_z = (up_perp * 0.58 + forearm_dir * 0.68 + out_xy * 0.24).normalized()
                if blade_z.dot(to_body_xy) > 0.05:
                    blade_z = (blade_z - to_body_xy * (blade_z.dot(to_body_xy) + 0.25) + out_xy * 0.35).normalized()
            # Orient cutting edge (+X of build_berserker_axe) forward along forearm swing direction
            edge_pref = (forearm_dir * 0.80 + out_xy * 0.35).normalized()
            edge_ortho = edge_pref - blade_z * edge_pref.dot(blade_z)
            if edge_ortho.length < 1e-4:
                edge_ortho = out_xy - blade_z * out_xy.dot(blade_z)
            blade_x = edge_ortho.normalized()
            blade_y = blade_z.cross(blade_x).normalized()
            blade_x = blade_y.cross(blade_z).normalized()
        elif weapon_mode == "staff":
            up_z = Vector((0.0, 0.0, 1.0))
            if anim_name in ("idle", "walk"):
                # Held gracefully upright & angled slightly forward-outward so the glowing lantern shines clearly
                blade_z = (up_z * 0.88 + forward_dir * 0.34 + out_xy * 0.24).normalized()
                grip_pos = grip_pos + out_xy * 0.03 + forward_dir * 0.02
            elif anim_name == "ult":
                # Follows the forearm dynamically skyward on summon, then sweeps forward on release
                blade_z = (up_z * 0.56 + forearm_dir * 0.72 + forward_dir * 0.24 + out_xy * 0.14).normalized()
                grip_pos = grip_pos + out_xy * 0.02
            elif anim_name == "death":
                blade_z = (forearm_dir * 0.85 + out_xy * 0.35).normalized()
            else:
                # Attack cast: follows forearm sweep cleanly forward-upward so the lantern aims straight at the target
                blade_z = (up_z * 0.42 + forearm_dir * 0.78 + forward_dir * 0.28 + out_xy * 0.16).normalized()
                if blade_z.dot(to_body_xy) > 0.08:
                    blade_z = (blade_z - to_body_xy * (blade_z.dot(to_body_xy) + 0.20) + out_xy * 0.28).normalized()
                grip_pos = grip_pos + out_xy * 0.025
            ref_vec = forward_dir if abs(blade_z.dot(forward_dir)) < 0.90 else up_z
            blade_x = ref_vec.cross(blade_z).normalized()
            blade_y = blade_z.cross(blade_x).normalized()
        else:
            if anim_name in ("idle", "walk"):
                blade_z = (forearm_dir * 0.45 + forward_dir * 0.65 + out_xy * 0.50).normalized()
                grip_pos = grip_pos + out_xy * 0.025
            elif anim_name == "ult":
                blade_z = (forearm_dir * 0.45 + forward_dir * 0.50 + out_xy * 0.25 + Vector((0.0, 0.0, 0.48))).normalized()
            elif anim_name == "death":
                blade_z = forearm_dir.copy()
            else:
                blade_z = (forearm_dir * 0.62 + forward_dir * 0.35 + out_xy * 0.25).normalized()
                if blade_z.dot(to_body_xy) > 0.12:
                    blade_z = (blade_z - to_body_xy * (blade_z.dot(to_body_xy) + 0.25) + out_xy * 0.35).normalized()
            up_ref = Vector((0.0, 0.0, 1.0)) if abs(blade_z.z) < 0.92 else Vector((1.0, 0.0, 0.0))
            blade_x = up_ref.cross(blade_z).normalized()
            blade_y = blade_z.cross(blade_x).normalized()

        rot_mat = Matrix((
            (blade_x.x, blade_y.x, blade_z.x),
            (blade_x.y, blade_y.y, blade_z.y),
            (blade_x.z, blade_y.z, blade_z.z),
        ))
        final_mat = rot_mat.to_4x4()
    else:
        bone_mat = arm.matrix_world @ hand.matrix
        rot_mat = bone_mat.to_3x3().normalized()
        tilt_deg = -90.0 if bone_suffix.startswith("Left") else 90.0
        local_tilt = Euler((0.0, math.radians(tilt_deg), 0.0), "XYZ").to_matrix()
        final_mat = (rot_mat @ local_tilt).to_4x4()

    final_mat.translation = grip_pos
    weapon_root.matrix_world = final_mat


def delete_objects_tree(objects: List[bpy.types.Object], root: Optional[bpy.types.Object]) -> None:
    to_remove = list(objects)
    if root and root not in to_remove:
        to_remove.append(root)
    for obj in to_remove:
        if obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)


def make_checker_preview(sheet: np.ndarray, tile: int = 16) -> np.ndarray:
    h, w, _ = sheet.shape
    ys = (np.arange(h) // tile)[:, None]
    xs = (np.arange(w) // tile)[None, :]
    dark = ((ys + xs) % 2) == 0
    bg = np.where(dark[:, :, None], 0.16, 0.22).astype(np.float32)
    bg_rgb = np.repeat(bg, 3, axis=2)

    a = sheet[:, :, 3:4]
    out = np.empty_like(sheet)
    out[:, :, :3] = sheet[:, :, :3] * a + bg_rgb * (1.0 - a)
    out[:, :, 3] = 1.0
    return out


def find_hips_bone(armatures: List[bpy.types.Object]) -> Tuple[Optional[bpy.types.Object], Optional[bpy.types.PoseBone]]:
    for arm in armatures:
        if not arm.pose:
            continue
        for b in arm.pose.bones:
            if "hips" in b.name.lower():
                return arm, b
    return None, None


def get_anim_yaw_offset(args: argparse.Namespace, anim_name: str) -> float:
    if anim_name == "ult":
        return args.yaw_offset + args.ult_yaw_offset
    if anim_name == "attack":
        return args.yaw_offset + args.attack_yaw_offset
    return args.yaw_offset


def detect_walk_hips_recenter(
    scene: bpy.types.Scene,
    root: bpy.types.Object,
    armatures: List[bpy.types.Object],
    fnums: List[float],
    base_loc: Vector,
    base_yaw: float,
) -> bool:
    hips_arm, hips_bone = find_hips_bone(armatures)
    if hips_arm is None or hips_bone is None or len(fnums) < 2:
        return False
    root.rotation_euler = Euler((0.0, 0.0, base_yaw), "XYZ")
    root.location = base_loc
    pts = []
    for f in (fnums[0], fnums[len(fnums) // 2], fnums[-1]):
        fi = int(math.floor(f))
        scene.frame_set(fi, subframe=f - fi)
        bpy.context.view_layer.update()
        hw = hips_arm.matrix_world @ hips_bone.head
        pts.append(Vector((hw.x, hw.y, 0.0)))
    max_drift = max((p - pts[0]).length for p in pts[1:])
    return max_drift > 0.01


def required_cam_dist_for_vertices(
    scene: bpy.types.Scene,
    body_objs: List[bpy.types.Object],
    weapon_objs: List[bpy.types.Object],
    pitch_deg: float,
    margin: float,
    lens: float = 85.0,
    sensor_width: float = 36.0,
) -> float:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    pitch_rad = math.radians(pitch_deg)
    target = Vector((0.0, 0.0, TARGET_CENTER_Z))
    right = Vector((1.0, 0.0, 0.0))
    forward = Vector((0.0, math.cos(pitch_rad), -math.sin(pitch_rad)))
    up = Vector((0.0, math.sin(pitch_rad), math.cos(pitch_rad)))
    fov_scale = lens / sensor_width
    half_span = max(0.05, 0.5 - margin)

    all_objs = body_objs + weapon_objs if weapon_objs else body_objs
    needed = 4.6
    for obj in all_objs:
        if not is_renderable_mesh(obj):
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        if not mesh or len(mesh.vertices) == 0:
            eval_obj.to_mesh_clear()
            continue
        mat = eval_obj.matrix_world
        for v in mesh.vertices:
            d = (mat @ v.co) - target
            x = d.dot(right)
            y = d.dot(up)
            z = d.dot(forward)
            req = (max(abs(x), abs(y)) * fov_scale / half_span) - z
            if req > needed:
                needed = req
        eval_obj.to_mesh_clear()
    return needed


def apply_anim_recenter(
    scene: bpy.types.Scene,
    anim_name: str,
    root: bpy.types.Object,
    imported_objs: List[bpy.types.Object],
    base_loc: Vector,
    hips_arm: Optional[bpy.types.Object],
    hips_bone: Optional[bpy.types.PoseBone],
    hips0_world: Optional[Vector],
    recenter_walk_hips: bool,
) -> None:
    root.location = base_loc
    bpy.context.view_layer.update()
    if anim_name == "walk" and recenter_walk_hips and hips_arm is not None and hips_bone is not None and hips0_world is not None:
        hw = hips_arm.matrix_world @ hips_bone.head
        root.location = Vector((
            base_loc.x - (hw.x - hips0_world.x),
            base_loc.y - (hw.y - hips0_world.y),
            base_loc.z,
        ))
    elif anim_name in ("attack", "ult") and hips_arm is not None and hips_bone is not None and hips0_world is not None:
        hw = hips_arm.matrix_world @ hips_bone.head
        damp = 0.85
        root.location = Vector((
            base_loc.x - (hw.x - hips0_world.x) * damp,
            base_loc.y - (hw.y - hips0_world.y) * damp,
            base_loc.z,
        ))
    elif anim_name == "death":
        min_d, max_d = compute_world_bounds(scene, imported_objs)
        cx = (min_d.x + max_d.x) * 0.5
        cy = (min_d.y + max_d.y) * 0.5
        dz = -min_d.z if min_d.z < 0.0 else 0.0
        root.location = Vector((
            root.location.x - cx,
            root.location.y - cy,
            root.location.z + dz,
        ))
    bpy.context.view_layer.update()


def main() -> None:
    args = parse_args()
    repo_root = Path(__file__).resolve().parents[2]
    input_path = Path(args.input)
    if not input_path.is_absolute():
        input_path = (repo_root / input_path).resolve()

    out_assets = (
        Path(args.out_assets)
        if args.out_assets
        else repo_root / "packages" / "client" / "public" / "assets" / "characters" / args.id
    )
    out_preview = (
        Path(args.out_preview)
        if args.out_preview
        else repo_root / "tools" / "3d-pipeline" / "output" / args.id
    )
    out_assets.mkdir(parents=True, exist_ok=True)
    out_preview.mkdir(parents=True, exist_ok=True)

    angles = ANGLES_5 if args.angles == 5 else ANGLES_2
    outline_rgb = parse_hex_rgb(args.outline_color)
    frame_counts = {
        "idle": max(1, args.idle_frames),
        "walk": max(1, args.walk_frames),
        "attack": max(1, args.attack_frames),
        "ult": max(1, args.ult_frames),
        "death": max(1, args.death_frames),
    }

    fs = args.frame_size
    cam_dist_arg = str(args.cam_dist).strip().lower()
    auto_cam_dist = cam_dist_arg == "auto"
    fixed_cam_dist = 5.8 if auto_cam_dist else float(cam_dist_arg)

    mode, sources = find_input_sources(input_path)
    tex_search_dir = input_path if input_path.is_dir() else input_path.parent

    clear_scene()
    scene = bpy.context.scene
    configure_render(scene, fs)
    setup_world_and_lights(scene)

    rendered_rows: List[Tuple[str, str, List[np.ndarray]]] = []
    anim_durations: Dict[str, float] = {}
    base_scale: Optional[float] = None
    margin = 0.035 + (args.outline_px + 2) / max(1, fs)

    use_clash = args.style == "clash"
    if use_clash:
        script_dir = str(Path(__file__).resolve().parent)
        if script_dir not in sys.path:
            sys.path.insert(0, script_dir)
        from clash_style import (
            apply_clash_chibi_proportions,
            apply_clash_toon_materials,
            apply_clash_walk_bounce,
            sample_clash_frames,
        )

    def _sample_frames(start_f: float, end_f: float, count: int, loop: bool, anim_name: str) -> List[float]:
        if use_clash:
            return sample_clash_frames(start_f, end_f, count, loop, anim_name=anim_name)
        return sample_frame_numbers(start_f, end_f, count, loop, anim_name=anim_name)

    def measure_anim_cam_dist(
        anim_name: str,
        root: bpy.types.Object,
        imported_objs: List[bpy.types.Object],
        armatures: List[bpy.types.Object],
        weapon_mounts: List[Tuple[bpy.types.Object, str]],
        weapon_objs: List[bpy.types.Object],
        start_f: float,
        end_f: float,
    ) -> float:
        loop = anim_name in LOOPING_ANIMS
        fnums = _sample_frames(start_f, end_f, frame_counts[anim_name], loop, anim_name=anim_name)
        base_yaw = math.radians(get_anim_yaw_offset(args, anim_name))
        base_loc = root.location.copy()
        recenter_walk = anim_name == "walk" and detect_walk_hips_recenter(scene, root, armatures, fnums, base_loc, base_yaw)
        hips_arm, hips_bone = find_hips_bone(armatures)

        needed = 4.6
        for _, angle_deg in angles:
            root.rotation_euler = Euler((0.0, 0.0, base_yaw + math.radians(angle_deg)), "XYZ")
            root.location = base_loc
            hips0_world = None
            if hips_arm is not None and hips_bone is not None:
                f0 = fnums[0]
                scene.frame_set(int(math.floor(f0)), subframe=f0 - int(math.floor(f0)))
                bpy.context.view_layer.update()
                hips0_world = (hips_arm.matrix_world @ hips_bone.head).copy()

            for f in fnums:
                fi = int(math.floor(f))
                scene.frame_set(fi, subframe=f - fi)
                apply_anim_recenter(
                    scene,
                    anim_name,
                    root,
                    imported_objs,
                    base_loc,
                    hips_arm,
                    hips_bone,
                    hips0_world,
                    recenter_walk,
                )
                update_weapons_transforms(weapon_mounts, armatures, anim_name=anim_name, weapon_mode=args.weapon, root=root)
                bpy.context.view_layer.update()
                needed = max(
                    needed,
                    required_cam_dist_for_vertices(scene, imported_objs, weapon_objs, args.pitch, margin),
                )
        return needed

    if auto_cam_dist:
        computed_dist = 4.6
        pass1_scale: Optional[float] = None
        if mode == "multi_file":
            ordered_anims = [a for a in ANIM_ORDER if a in sources]
            for anim_name in ordered_anims:
                imported = import_model_file(sources[anim_name])
                ensure_base_color_textures(imported, tex_search_dir, args.id)
                armatures = get_armatures(imported)
                if use_clash:
                    apply_clash_chibi_proportions(armatures)
                start_f, end_f = get_action_frame_range(scene, armatures)
                scene.frame_set(int(start_f))
                root, scale = normalize_root(scene, imported, get_anim_yaw_offset(args, anim_name), fixed_scale=pass1_scale)
                if pass1_scale is None:
                    pass1_scale = scale
                weapon_mounts, weapon_objs = build_or_load_weapon(scene, args.weapon, tex_search_dir, clash_style=use_clash)
                d = measure_anim_cam_dist(anim_name, root, imported, armatures, weapon_mounts, weapon_objs, start_f, end_f)
                computed_dist = max(computed_dist, d)
                delete_weapon_mounts(weapon_objs, weapon_mounts)
                delete_objects_tree(imported, root)
        else:
            imported = import_model_file(sources["single"])
            ensure_base_color_textures(imported, tex_search_dir, args.id)
            armatures = get_armatures(imported)
            if use_clash:
                apply_clash_chibi_proportions(armatures)
            root, pass1_scale = normalize_root(scene, imported, args.yaw_offset, fixed_scale=None)
            weapon_mounts, weapon_objs = build_or_load_weapon(scene, args.weapon, tex_search_dir, clash_style=use_clash)
            matched_actions: Dict[str, bpy.types.Action] = {}
            for act in bpy.data.actions:
                kind = classify_action_name(act.name)
                if kind and kind not in matched_actions:
                    matched_actions[kind] = act
            if matched_actions:
                for anim_name in ANIM_ORDER:
                    act = matched_actions.get(anim_name)
                    if not act:
                        continue
                    for arm in armatures:
                        if not arm.animation_data:
                            arm.animation_data_create()
                        arm.animation_data.action = act
                    start_f, end_f = get_action_frame_range(scene, armatures, act)
                    d = measure_anim_cam_dist(anim_name, root, imported, armatures, weapon_mounts, weapon_objs, start_f, end_f)
                    computed_dist = max(computed_dist, d)
            else:
                start_f, end_f = get_action_frame_range(scene, armatures)
                computed_dist = max(computed_dist, measure_anim_cam_dist("idle", root, imported, armatures, weapon_mounts, weapon_objs, start_f, end_f))
            delete_weapon_mounts(weapon_objs, weapon_mounts)
            delete_objects_tree(imported, root)

        chosen_cam_dist = round(max(4.6, min(12.5, computed_dist)), 3)
        print(f"[INFO] Auto-fit camera distance: {chosen_cam_dist} (raw needed: {computed_dist:.3f})")
    else:
        chosen_cam_dist = fixed_cam_dist

    render_fs = max(fs, 640 if chosen_cam_dist >= 9.2 else 512)
    configure_render(scene, render_fs)
    print(f"[INFO] Supersampling render_fs={render_fs} (camDist={chosen_cam_dist})")

    cam_obj = setup_camera(scene, args.pitch, chosen_cam_dist)

    with tempfile.TemporaryDirectory(prefix=f"sr_{args.id}_") as tmp_dir:
        tmp_path = Path(tmp_dir)

        def render_anim_for_angles(
            anim_name: str,
            root: bpy.types.Object,
            imported_objs: List[bpy.types.Object],
            armatures: List[bpy.types.Object],
            weapon_mounts: List[Tuple[bpy.types.Object, str]],
            start_f: float,
            end_f: float,
        ) -> None:
            loop = anim_name in LOOPING_ANIMS
            fnums = _sample_frames(start_f, end_f, frame_counts[anim_name], loop, anim_name=anim_name)
            fps = max(1.0, float(scene.render.fps) / max(1.0, float(scene.render.fps_base)))
            if anim_name == "idle" and (end_f - start_f) > 90.0:
                anim_durations[anim_name] = round(min(2.6, max(1.8, (54.0 / fps) * 1.4)), 3)
            else:
                anim_durations[anim_name] = round(max(0.25, (end_f - start_f) / fps), 3)

            base_yaw = math.radians(get_anim_yaw_offset(args, anim_name))
            base_loc = root.location.copy()

            # Detect root-motion drift on walk using Hips bone (immune to swinging weapons!)
            recenter_walk_hips = anim_name == "walk" and detect_walk_hips_recenter(
                scene, root, armatures, fnums, base_loc, base_yaw
            )
            hips_arm, hips_bone = find_hips_bone(armatures)

            for angle_label, angle_deg in angles:
                root.rotation_euler = Euler((0.0, 0.0, base_yaw + math.radians(angle_deg)), "XYZ")
                root.location = base_loc
                bpy.context.view_layer.update()
                hips0_world = None
                if hips_arm is not None and hips_bone is not None:
                    f0 = fnums[0]
                    scene.frame_set(int(math.floor(f0)), subframe=f0 - int(math.floor(f0)))
                    bpy.context.view_layer.update()
                    hips0_world = (hips_arm.matrix_world @ hips_bone.head).copy()

                frames_np: List[np.ndarray] = []

                for idx, f in enumerate(fnums):
                    fi = int(math.floor(f))
                    scene.frame_set(fi, subframe=f - fi)
                    if use_clash:
                        apply_clash_walk_bounce(root, base_scale or 1.0, idx, len(fnums), anim_name)
                    apply_anim_recenter(
                        scene,
                        anim_name,
                        root,
                        imported_objs,
                        base_loc,
                        hips_arm,
                        hips_bone,
                        hips0_world,
                        recenter_walk_hips,
                    )
                    update_weapons_transforms(weapon_mounts, armatures, anim_name=anim_name, weapon_mode=args.weapon, root=root)
                    bpy.context.view_layer.update()
                    png_file = tmp_path / f"{anim_name}_{angle_label}_{idx}.png"
                    scene.render.filepath = str(png_file)
                    bpy.ops.render.render(write_still=True)

                    arr = load_png_as_numpy(png_file)
                    if not use_clash:
                        arr = enhance_supercell_look(arr, unsharp_strength=0.45)
                    frames_np.append(arr)

                rendered_rows.append((anim_name, angle_label, frames_np))

        if mode == "multi_file":
            ordered_anims = [a for a in ANIM_ORDER if a in sources]
            for anim_name in ordered_anims:
                imported = import_model_file(sources[anim_name])
                ensure_base_color_textures(imported, tex_search_dir, args.id)
                apply_matte_clamp(imported, args.matte_clamp)
                if args.skin:
                    script_dir = str(Path(__file__).resolve().parent)
                    if script_dir not in sys.path:
                        sys.path.insert(0, script_dir)
                    from skin_materials import apply_skin_materials
                    apply_skin_materials(imported, args.skin)
                if use_clash:
                    apply_clash_toon_materials(imported)
                armatures = get_armatures(imported)
                if use_clash:
                    apply_clash_chibi_proportions(armatures)
                start_f, end_f = get_action_frame_range(scene, armatures)
                scene.frame_set(int(start_f))
                root, scale = normalize_root(scene, imported, get_anim_yaw_offset(args, anim_name), fixed_scale=base_scale)
                if base_scale is None:
                    base_scale = scale
                weapon_mounts, weapon_objs = build_or_load_weapon(scene, args.weapon, tex_search_dir, skin_id=args.skin, clash_style=use_clash)
                render_anim_for_angles(anim_name, root, imported, armatures, weapon_mounts, start_f, end_f)
                delete_weapon_mounts(weapon_objs, weapon_mounts)
                delete_objects_tree(imported, root)
        else:
            imported = import_model_file(sources["single"])
            ensure_base_color_textures(imported, tex_search_dir, args.id)
            apply_matte_clamp(imported, args.matte_clamp)
            if args.skin:
                script_dir = str(Path(__file__).resolve().parent)
                if script_dir not in sys.path:
                    sys.path.insert(0, script_dir)
                from skin_materials import apply_skin_materials
                apply_skin_materials(imported, args.skin)
            if use_clash:
                apply_clash_toon_materials(imported)
            armatures = get_armatures(imported)
            if use_clash:
                apply_clash_chibi_proportions(armatures)
            root, base_scale = normalize_root(scene, imported, args.yaw_offset, fixed_scale=None)
            weapon_mounts, weapon_objs = build_or_load_weapon(scene, args.weapon, tex_search_dir, skin_id=args.skin, clash_style=use_clash)

            matched_actions: Dict[str, bpy.types.Action] = {}
            for act in bpy.data.actions:
                kind = classify_action_name(act.name)
                if kind and kind not in matched_actions:
                    matched_actions[kind] = act

            if matched_actions:
                for anim_name in ANIM_ORDER:
                    act = matched_actions.get(anim_name)
                    if not act:
                        continue
                    for arm in armatures:
                        if not arm.animation_data:
                            arm.animation_data_create()
                        arm.animation_data.action = act
                    start_f, end_f = get_action_frame_range(scene, armatures, act)
                    render_anim_for_angles(anim_name, root, imported, armatures, weapon_mounts, start_f, end_f)
            else:
                start_f, end_f = get_action_frame_range(scene, armatures)
                render_anim_for_angles("idle", root, imported, armatures, weapon_mounts, start_f, end_f)

            delete_weapon_mounts(weapon_objs, weapon_mounts)
            delete_objects_tree(imported, root)

    if not rendered_rows:
        raise RuntimeError("No frames were rendered.")

    # Measure actual rendered pixel height & foot anchor from idle_S frames (median across frames, at render_fs)
    idle_s_frames = next(
        (frames_np for anim_name, angle_label, frames_np in rendered_rows if anim_name == "idle" and angle_label == "S"),
        rendered_rows[0][2],
    )
    measured_heights: List[int] = []
    measured_bottoms: List[int] = []
    for frame_arr in idle_s_frames:
        ys = np.where(frame_arr[:, :, 3] > 0.2)[0]
        if len(ys) > 0:
            raw_h = max(1, int(ys.max() - ys.min() + 1))
            bottom_y = max(0, int(ys.max()))
            measured_heights.append(raw_h)
            measured_bottoms.append(bottom_y)
    if measured_heights:
        content_height_ratio = round(max(0.1, float(np.median(measured_heights)) / render_fs), 4)
        foot_anchor_y = round(min(0.95, max(0.55, float(np.median(measured_bottoms)) / render_fs)), 4)
    else:
        bpy.context.view_layer.update()
        uv_foot = world_to_camera_view(scene, cam_obj, Vector((0.0, 0.0, 0.0)))
        uv_top = world_to_camera_view(scene, cam_obj, Vector((0.0, 0.0, TARGET_HEIGHT)))
        foot_anchor_y = round(1.0 - float(uv_foot.y), 4)
        content_height_ratio = round(max(0.1, abs(float(uv_top.y) - float(uv_foot.y))), 4)

    # 1) Downscale (Lanczos-3), apply scaled ink outline, trim tightly, and shelf-pack into <= 4096x4096
    candidates = [512, 448, 384, 320, 256] if content_height_ratio < 0.46 else [384, 320, 256]
    chosen_out_fs: Optional[int] = None
    chosen_pack: Optional[Tuple[int, int, Dict[str, Tuple[int, int]]]] = None
    chosen_items: List[Tuple[str, str, int, int, int, int, np.ndarray]] = []
    chosen_outlined_rows: List[Tuple[str, str, List[np.ndarray]]] = []

    for cand_fs in candidates:
        scaled_outline_px = max(2, int(round(args.outline_px * cand_fs / 256.0))) if args.outline_px > 0 else 0
        cand_items: List[Tuple[str, str, int, int, int, int, np.ndarray]] = []
        cand_outlined_rows: List[Tuple[str, str, List[np.ndarray]]] = []
        for anim_name, angle_label, frames_np in rendered_rows:
            anim_key = f"{anim_name}_{angle_label}"
            out_frames_for_row: List[np.ndarray] = []
            for col_idx, frame_arr in enumerate(frames_np):
                resized = downscale_lanczos_rgba(frame_arr, cand_fs, cand_fs)
                if cand_fs != render_fs:
                    resized = apply_unsharp_mask(resized, strength=0.30)
                outlined = apply_ink_outline(resized, scaled_outline_px, outline_rgb)
                tx, ty, tw, th, crop_arr = trim_frame_rgba(outlined)
                cand_items.append((anim_key, f"{anim_key}_{col_idx}", tx, ty, tw, th, crop_arr))
                out_frames_for_row.append(outlined)
            cand_outlined_rows.append((anim_name, angle_label, out_frames_for_row))

        packed = pack_frames_shelf(cand_items, padding=4, max_dim=4096)
        if packed is not None:
            chosen_out_fs = cand_fs
            chosen_pack = packed
            chosen_items = cand_items
            chosen_outlined_rows = cand_outlined_rows
            print(f"[INFO] Packed trimmed atlas at out_fs={cand_fs} (outline={scaled_outline_px}px) -> {packed[0]}x{packed[1]}")
            break
        print(f"[INFO] Trimmed atlas too large at out_fs={cand_fs}; trying smaller...")

    if chosen_out_fs is None or chosen_pack is None:
        raise RuntimeError("Failed to pack trimmed spritesheet within 4096x4096 even at out_fs=256.")

    out_fs = chosen_out_fs
    atlas_w, atlas_h, placements = chosen_pack
    atlas = np.zeros((atlas_h, atlas_w, 4), dtype=np.float32)

    frames_json: Dict[str, dict] = {}
    animations_json: Dict[str, List[str]] = {}

    for anim_key, frame_key, tx, ty, tw, th, crop_arr in chosen_items:
        gx, gy = placements[frame_key]
        atlas[gy : gy + th, gx : gx + tw, :] = crop_arr
        animations_json.setdefault(anim_key, []).append(frame_key)
        frames_json[frame_key] = {
            "frame": {"x": gx, "y": gy, "w": tw, "h": th},
            "rotated": False,
            "trimmed": True,
            "spriteSourceSize": {"x": tx, "y": ty, "w": tw, "h": th},
            "sourceSize": {"w": out_fs, "h": out_fs},
            "anchor": {"x": 0.5, "y": foot_anchor_y},
        }

    # 2) Build compact human-readable contact sheet preview (144x144 cells)
    preview_cell = min(144, out_fs)
    preview_cols = max(len(frames) for _, _, frames in chosen_outlined_rows)
    preview_rows = len(chosen_outlined_rows)
    preview_sheet = np.zeros((preview_rows * preview_cell, preview_cols * preview_cell, 4), dtype=np.float32)
    for row_idx, (_, _, frames_np) in enumerate(chosen_outlined_rows):
        py = row_idx * preview_cell
        for col_idx, frame_arr in enumerate(frames_np):
            px = col_idx * preview_cell
            cell_arr = downscale_lanczos_rgba(frame_arr, preview_cell, preview_cell)
            preview_sheet[py : py + preview_cell, px : px + preview_cell, :] = cell_arr

    # Compatibility aliases matching Slop Royale UnitSpriteFactory conventions
    alias_map = {
        "idle": "idle_S",
        "walkDown": "walk_S",
        "walkUp": "walk_N",
        "attackDown": "attack_S",
        "attackUp": "attack_N",
        "ultDown": "ult_S",
        "ultUp": "ult_N",
        "deathDown": "death_S",
        "deathUp": "death_N",
    }
    for alias, src_key in alias_map.items():
        if src_key in animations_json:
            animations_json[alias] = list(animations_json[src_key])

    sheet_png_path = out_assets / "sheet.png"
    sheet_json_path = out_assets / "sheet.json"
    preview_png_path = out_preview / "preview.png"

    save_numpy_as_png(atlas, sheet_png_path)
    save_numpy_as_png(make_checker_preview(preview_sheet), preview_png_path)

    meta_payload = {
        "frames": frames_json,
        "animations": animations_json,
        "meta": {
            "app": "slop-royale-3d-pipeline",
            "version": "1.3",
            "image": "sheet.png",
            "format": "RGBA8888",
            "size": {"w": atlas_w, "h": atlas_h},
            "scale": 1,
            "frameSize": out_fs,
            "contentHeightRatio": content_height_ratio,
            "footAnchorY": foot_anchor_y,
            "pitch": args.pitch,
            "camDist": chosen_cam_dist,
            "attackReleaseRatio": round(args.attack_release_ratio, 3),
            "ultReleaseRatio": round(args.ult_release_ratio, 3),
            "animDurations": anim_durations,
            "angles": [a[0] for a in angles],
        },
    }
    sheet_json_path.write_text(json.dumps(meta_payload, indent=2), encoding="utf-8")

    print(f"[OK] Rendered {len(frames_json)} frames ({atlas_w}x{atlas_h}) camDist={chosen_cam_dist} footAnchorY={foot_anchor_y} contentHeightRatio={content_height_ratio}")
    print(f"     Spritesheet : {sheet_png_path}")
    print(f"     Atlas JSON  : {sheet_json_path}")
    print(f"     Preview     : {preview_png_path}")


if __name__ == "__main__":
    main()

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
    parser.add_argument("--frame-size", type=int, default=224, help="Square frame size in pixels")
    parser.add_argument("--angles", type=int, choices=[2, 5], default=5, help="5 (S,SE,E,NE,N) or 2 (S,N)")
    parser.add_argument("--idle-frames", type=int, default=6)
    parser.add_argument("--walk-frames", type=int, default=8)
    parser.add_argument("--attack-frames", type=int, default=8)
    parser.add_argument("--ult-frames", type=int, default=10)
    parser.add_argument("--death-frames", type=int, default=8)
    parser.add_argument("--pitch", type=float, default=42.0, help="Camera downward pitch in degrees")
    parser.add_argument(
        "--yaw-offset",
        type=float,
        default=0.0,
        help="Extra Z rotation in degrees applied to model to face -Y (South)",
    )
    parser.add_argument("--outline-px", type=int, default=3, help="Ink outline radius in pixels (0 to disable)")
    parser.add_argument("--outline-color", default="#1A0F07", help="Ink outline hex color")
    parser.add_argument(
        "--matte-clamp",
        type=float,
        default=0.62,
        help="Minimum roughness for Principled BSDF materials (prevents plastic shine)",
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
            scene.eevee.taa_render_samples = 32
    elif engine == "CYCLES":
        scene.cycles.samples = 32
        scene.cycles.use_denoising = True

    try:
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.48
    except Exception:
        pass


def setup_world_and_lights(scene: bpy.types.Scene) -> None:
    world = bpy.data.worlds.new("RoyalCourtyardWorld")
    scene.world = world
    if world.node_tree is None:
        world.use_nodes = True
    nodes = world.node_tree.nodes
    bg = nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.86, 0.92, 1.0, 1.0)
        bg.inputs["Strength"].default_value = 1.05

    def add_light(name: str, ltype: str, loc: Tuple[float, float, float], rot_deg: Tuple[float, float, float], color, energy: float, size: float = 3.0):
        data = bpy.data.lights.new(name=name, type=ltype)
        data.color = color
        data.energy = energy
        if ltype == "AREA" and hasattr(data, "size"):
            data.size = size
        elif ltype == "SUN" and hasattr(data, "angle"):
            data.angle = math.radians(10.0)
        obj = bpy.data.objects.new(name=name, object_data=data)
        obj.location = loc
        obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        scene.collection.objects.link(obj)
        return obj

    # Warm golden-hour key sun from top-left-front (matches sunlit arena walls & shadows)
    add_light("KeySun", "SUN", (-4.0, -4.0, 6.0), (42.0, 0.0, -35.0), (1.0, 0.945, 0.80), 5.4)
    # Bright cool sky fill from front-right for Supercell warm/cool separation
    add_light("SkyFill", "AREA", (4.2, -3.5, 3.2), (65.0, 0.0, 50.0), (0.82, 0.91, 1.0), 155.0, size=4.8)
    # Crisp golden rim from back-top to pop silhouette off green grass
    add_light("GoldenRim", "AREA", (0.5, 4.2, 4.0), (-58.0, 0.0, 175.0), (1.0, 0.90, 0.60), 210.0, size=3.2)


def setup_camera(scene: bpy.types.Scene, pitch_deg: float) -> bpy.types.Object:
    cam_data = bpy.data.cameras.new("ClashCam")
    cam_data.lens = 85.0
    cam_data.sensor_width = 36.0
    cam_data.clip_start = 0.05
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new("ClashCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # Tighter framing so character occupies ~70-74% of frame height with headroom for ult & death
    pitch_rad = math.radians(pitch_deg)
    dist = 5.8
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
    return [obj for obj in (after - before) if obj.name in bpy.context.scene.objects]


def apply_matte_clamp(objects: List[bpy.types.Object], min_roughness: float) -> None:
    seen_mats = set()
    for obj in objects:
        if obj.type != "MESH" or not obj.data:
            continue
        for mat in obj.data.materials:
            if not mat or mat.name in seen_mats or not mat.node_tree:
                continue
            seen_mats.add(mat.name)
            for node in mat.node_tree.nodes:
                if node.type == "BSDF_PRINCIPLED":
                    rough_inp = node.inputs.get("Roughness")
                    if rough_inp and not rough_inp.is_linked:
                        rough_inp.default_value = max(float(rough_inp.default_value), min_roughness)
                    spec_inp = node.inputs.get("Specular IOR Level") or node.inputs.get("Specular")
                    if spec_inp and not spec_inp.is_linked:
                        spec_inp.default_value = min(float(spec_inp.default_value), 0.35)


def compute_world_bounds(scene: bpy.types.Scene, objects: List[bpy.types.Object]) -> Tuple[Vector, Vector]:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))
    found = False

    for obj in objects:
        if obj.type != "MESH":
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


def enhance_supercell_look(rgba: np.ndarray) -> np.ndarray:
    """Subtle warm vibrance, contrast punch, and 3x3 unsharp mask to match painted 2D arenas."""
    out = rgba.copy()
    rgb = out[:, :, :3]
    alpha = out[:, :, 3]
    mask = alpha > 0.05

    # Slight contrast S-curve around midtone + warm golden tint
    rgb = np.clip((rgb - 0.5) * 1.12 + 0.51, 0.0, 1.0)
    # Mild vibrance boost (saturation pushed more on less-saturated tones)
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2])[:, :, None]
    sat_diff = rgb - lum
    rgb = np.clip(lum + sat_diff * 1.24, 0.0, 1.0)
    # Gentle golden-hour warmth
    rgb[:, :, 0] = np.clip(rgb[:, :, 0] * 1.03, 0.0, 1.0)
    rgb[:, :, 1] = np.clip(rgb[:, :, 1] * 1.01, 0.0, 1.0)

    # Lightweight 3x3 unsharp mask (only inside opaque sprite region to prevent edge halos)
    padded = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
    blur = (
        padded[:-2, :-2] + padded[:-2, 1:-1] + padded[:-2, 2:]
        + padded[1:-1, :-2] + padded[1:-1, 1:-1] * 2.0 + padded[1:-1, 2:]
        + padded[2:, :-2] + padded[2:, 1:-1] + padded[2:, 2:]
    ) / 10.0
    sharpened = np.clip(rgb + (rgb - blur) * 0.55, 0.0, 1.0)

    # Only sharpen strictly interior pixels so alpha edges stay clean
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


def ensure_base_color_textures(objects: List[bpy.types.Object], search_dir: Path) -> None:
    """If an FBX loses its base color image texture, re-bind from a sibling .glb/.gltf if present."""
    missing = []
    for obj in objects:
        if obj.type != "MESH" or not obj.data:
            continue
        for mat in obj.data.materials:
            if not mat or not mat.node_tree:
                continue
            has_valid_tex = any(
                n.type == "TEX_IMAGE" and n.image is not None and n.image.size[0] > 0
                for n in mat.node_tree.nodes
            )
            if not has_valid_tex:
                missing.append(mat)

    if not missing or not search_dir.is_dir():
        return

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

    for mat in missing:
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        tex_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex_node.image = fallback_img
        mat.node_tree.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])


def sample_frame_numbers(start: float, end: float, count: int, loop: bool) -> List[float]:
    if count <= 1 or end <= start:
        return [start]
    if loop:
        return [start + (end - start) * (i / count) for i in range(count)]
    return [start + (end - start) * (i / (count - 1)) for i in range(count)]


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

    mode, sources = find_input_sources(input_path)
    tex_search_dir = input_path if input_path.is_dir() else input_path.parent

    clear_scene()
    scene = bpy.context.scene
    configure_render(scene, args.frame_size)
    setup_world_and_lights(scene)
    setup_camera(scene, args.pitch)

    rendered_rows: List[Tuple[str, str, List[np.ndarray]]] = []
    base_scale: Optional[float] = None

    with tempfile.TemporaryDirectory(prefix=f"sr_{args.id}_") as tmp_dir:
        tmp_path = Path(tmp_dir)

        def render_anim_for_angles(
            anim_name: str,
            root: bpy.types.Object,
            imported_objs: List[bpy.types.Object],
            start_f: float,
            end_f: float,
        ) -> None:
            loop = anim_name in LOOPING_ANIMS
            fnums = sample_frame_numbers(start_f, end_f, frame_counts[anim_name], loop)
            base_yaw = math.radians(args.yaw_offset)
            base_loc = root.location.copy()

            # Detect root-motion drift on walk if "In Place" was not checked in Mixamo
            recenter_walk_xy = False
            if anim_name == "walk" and len(fnums) >= 2:
                root.rotation_euler = Euler((0.0, 0.0, base_yaw), "XYZ")
                root.location = base_loc
                scene.frame_set(int(math.floor(fnums[0])))
                bpy.context.view_layer.update()
                min0, max0 = compute_world_bounds(scene, imported_objs)
                c0 = Vector(((min0.x + max0.x) * 0.5, (min0.y + max0.y) * 0.5, 0.0))
                mid_f = fnums[len(fnums) // 2]
                scene.frame_set(int(math.floor(mid_f)), subframe=mid_f - int(math.floor(mid_f)))
                bpy.context.view_layer.update()
                minm, maxm = compute_world_bounds(scene, imported_objs)
                cm = Vector(((minm.x + maxm.x) * 0.5, (minm.y + maxm.y) * 0.5, 0.0))
                if (cm - c0).length > 0.15:
                    recenter_walk_xy = True

            for angle_label, angle_deg in angles:
                root.rotation_euler = Euler((0.0, 0.0, base_yaw + math.radians(angle_deg)), "XYZ")
                root.location = base_loc
                bpy.context.view_layer.update()
                frames_np: List[np.ndarray] = []

                for idx, f in enumerate(fnums):
                    fi = int(math.floor(f))
                    scene.frame_set(fi, subframe=f - fi)
                    if recenter_walk_xy:
                        root.location = base_loc
                        bpy.context.view_layer.update()
                        min_b, max_b = compute_world_bounds(scene, imported_objs)
                        cx = (min_b.x + max_b.x) * 0.5
                        cy = (min_b.y + max_b.y) * 0.5
                        root.location = Vector((base_loc.x - cx, base_loc.y - cy, base_loc.z))
                    bpy.context.view_layer.update()
                    png_file = tmp_path / f"{anim_name}_{angle_label}_{idx}.png"
                    scene.render.filepath = str(png_file)
                    bpy.ops.render.render(write_still=True)

                    arr = load_png_as_numpy(png_file)
                    arr = enhance_supercell_look(arr)
                    arr = apply_ink_outline(arr, args.outline_px, outline_rgb)
                    frames_np.append(arr)

                rendered_rows.append((anim_name, angle_label, frames_np))

        if mode == "multi_file":
            ordered_anims = [a for a in ANIM_ORDER if a in sources]
            for anim_name in ordered_anims:
                imported = import_model_file(sources[anim_name])
                ensure_base_color_textures(imported, tex_search_dir)
                apply_matte_clamp(imported, args.matte_clamp)
                armatures = get_armatures(imported)
                start_f, end_f = get_action_frame_range(scene, armatures)
                scene.frame_set(int(start_f))
                root, scale = normalize_root(scene, imported, args.yaw_offset, fixed_scale=base_scale)
                if base_scale is None:
                    base_scale = scale
                render_anim_for_angles(anim_name, root, imported, start_f, end_f)
                delete_objects_tree(imported, root)
        else:
            imported = import_model_file(sources["single"])
            ensure_base_color_textures(imported, tex_search_dir)
            apply_matte_clamp(imported, args.matte_clamp)
            armatures = get_armatures(imported)
            root, base_scale = normalize_root(scene, imported, args.yaw_offset, fixed_scale=None)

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
                    render_anim_for_angles(anim_name, root, imported, start_f, end_f)
            else:
                start_f, end_f = get_action_frame_range(scene, armatures)
                render_anim_for_angles("idle", root, imported, start_f, end_f)

            delete_objects_tree(imported, root)

    if not rendered_rows:
        raise RuntimeError("No frames were rendered.")

    fs = args.frame_size

    # Measure contentHeightRatio & footAnchorY from idle_S_0 (or first frame)
    ref_frame = next(
        (frames[0] for anim_name, angle_label, frames in rendered_rows if anim_name == "idle" and angle_label == "S"),
        rendered_rows[0][2][0],
    )
    ys_non_empty = np.where(ref_frame[:, :, 3] > 0.1)[0]
    if len(ys_non_empty) > 0:
        min_y = int(ys_non_empty.min())
        max_y = int(ys_non_empty.max())
        content_height_ratio = round((max_y - min_y + 1) / fs, 4)
        foot_anchor_y = round((max_y + 1) / fs, 4)
    else:
        content_height_ratio = 0.76
        foot_anchor_y = 0.88

    # 1) Build compact square grid atlas for WebGL mobile compatibility (<= 4096x4096)
    all_frames_flat: List[Tuple[str, str, int, np.ndarray]] = []
    for anim_name, angle_label, frames_np in rendered_rows:
        anim_key = f"{anim_name}_{angle_label}"
        for col_idx, frame_arr in enumerate(frames_np):
            all_frames_flat.append((anim_key, f"{anim_key}_{col_idx}", col_idx, frame_arr))

    total_frames = len(all_frames_flat)
    grid_cols = max(1, math.ceil(math.sqrt(total_frames)))
    grid_rows = max(1, math.ceil(total_frames / grid_cols))
    atlas_w = grid_cols * fs
    atlas_h = grid_rows * fs
    atlas = np.zeros((atlas_h, atlas_w, 4), dtype=np.float32)

    frames_json: Dict[str, dict] = {}
    animations_json: Dict[str, List[str]] = {}

    for flat_idx, (anim_key, frame_key, _, frame_arr) in enumerate(all_frames_flat):
        gx = (flat_idx % grid_cols) * fs
        gy = (flat_idx // grid_cols) * fs
        atlas[gy : gy + fs, gx : gx + fs, :] = frame_arr
        animations_json.setdefault(anim_key, []).append(frame_key)
        frames_json[frame_key] = {
            "frame": {"x": gx, "y": gy, "w": fs, "h": fs},
            "rotated": False,
            "trimmed": False,
            "spriteSourceSize": {"x": 0, "y": 0, "w": fs, "h": fs},
            "sourceSize": {"w": fs, "h": fs},
            "anchor": {"x": 0.5, "y": foot_anchor_y},
        }

    # 2) Build human-readable contact sheet preview (1 row per anim + angle)
    preview_cols = max(len(frames) for _, _, frames in rendered_rows)
    preview_rows = len(rendered_rows)
    preview_sheet = np.zeros((preview_rows * fs, preview_cols * fs, 4), dtype=np.float32)
    for row_idx, (_, _, frames_np) in enumerate(rendered_rows):
        py = row_idx * fs
        for col_idx, frame_arr in enumerate(frames_np):
            px = col_idx * fs
            preview_sheet[py : py + fs, px : px + fs, :] = frame_arr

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
            "version": "1.1",
            "image": "sheet.png",
            "format": "RGBA8888",
            "size": {"w": atlas_w, "h": atlas_h},
            "scale": 1,
            "frameSize": fs,
            "contentHeightRatio": content_height_ratio,
            "footAnchorY": foot_anchor_y,
            "pitch": args.pitch,
            "angles": [a[0] for a in angles],
        },
    }
    sheet_json_path.write_text(json.dumps(meta_payload, indent=2), encoding="utf-8")

    print(f"[OK] Rendered {len(frames_json)} frames ({atlas_w}x{atlas_h})")
    print(f"     Spritesheet : {sheet_png_path}")
    print(f"     Atlas JSON  : {sheet_json_path}")
    print(f"     Preview     : {preview_png_path}")


if __name__ == "__main__":
    main()

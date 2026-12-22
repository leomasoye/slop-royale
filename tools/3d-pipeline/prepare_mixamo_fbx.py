#!/usr/bin/env python3
"""
Blender 5.3 headless post-processor for Slop Royale 3D character models.

Normalizes raw generated GLB -> game-ready GLB + Mixamo-ready FBX (embedded 1024x1024 PNG)
+ 4-angle turnaround preview (S/Front, SE, E, N/Back) on a dark checker background.

Usage:
    blender --background --python tools/3d-pipeline/prepare_mixamo_fbx.py -- \
        --id leoy --input tools/3d-pipeline/output/leoy/raw_textured.glb [--yaw-fix 0]
"""

from __future__ import annotations

import argparse
import math
import sys
import tempfile
from pathlib import Path
from typing import List, Tuple

import bpy
import numpy as np
from mathutils import Euler, Vector


ANGLES_4 = [("S", 0.0), ("SE", 45.0), ("E", 90.0), ("N", 180.0)]


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    argv = argv[argv.index("--") + 1 :] if "--" in argv else []
    p = argparse.ArgumentParser(description="Normalize GLB and export Mixamo FBX + turnaround preview.")
    p.add_argument("--id", required=True, help="Character ID (e.g. leoy)")
    p.add_argument("--input", required=True, help="Input textured .glb/.obj path")
    p.add_argument("--out-models", default=None, help="Override models/<id> output folder")
    p.add_argument("--out-preview", default=None, help="Override output/<id>/model_turnaround.png path")
    p.add_argument("--yaw-fix", type=float, default=0.0, help="Z rotation in degrees so character faces -Y (South)")
    p.add_argument("--max-faces", type=int, default=0, help="Optional target face count via Decimate modifier (0 = skip)")
    p.add_argument("--panel-size", type=int, default=256, help="Turnaround panel size in px")
    p.add_argument("--tex-size", type=int, default=1024, help="Ensure embedded texture is at most tex-size x tex-size")
    p.add_argument("--no-export", action="store_true", help="Only render turnaround preview without writing GLB/FBX")
    return p.parse_args(argv)


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def compute_bounds(objects: List[bpy.types.Object]) -> Tuple[Vector, Vector]:
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))
    found = False
    for obj in objects:
        if obj.type != "MESH" or not obj.data or len(obj.data.vertices) == 0:
            continue
        mat = obj.matrix_world
        for v in obj.data.vertices:
            co = mat @ v.co
            min_v.x = min(min_v.x, co.x)
            min_v.y = min(min_v.y, co.y)
            min_v.z = min(min_v.z, co.z)
            max_v.x = max(max_v.x, co.x)
            max_v.y = max(max_v.y, co.y)
            max_v.z = max(max_v.z, co.z)
            found = True
    if not found:
        return Vector((-0.3, -0.2, -0.5)), Vector((0.3, 0.2, 0.5))
    return min_v, max_v


def clean_and_merge_meshes(scene: bpy.types.Scene, objs: List[bpy.types.Object], max_faces: int) -> bpy.types.Object:
    meshes = [o for o in objs if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("No mesh objects found in input file.")

    bpy.ops.object.select_all(action="DESELECT")
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    mesh_obj = bpy.context.view_layer.objects.active
    mesh_obj.name = "geometry_0"

    # Unparent while keeping world transform
    mw = mesh_obj.matrix_world.copy()
    mesh_obj.parent = None
    mesh_obj.matrix_world = mw

    # Remove non-mesh empties/helpers
    for o in list(bpy.data.objects):
        if o != mesh_obj and o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # Ensure Euler XYZ rotation mode (glTF importer often defaults to QUATERNION!)
    mesh_obj.rotation_mode = "XYZ"

    # Remove strictly loose vertices/edges (never delete UV islands post-xatlas!)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.delete_loose(use_verts=True, use_edges=True, use_faces=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Optional decimation if raw mesh exceeds budget
    if max_faces > 0 and len(mesh_obj.data.polygons) > max_faces:
        ratio = max(0.05, min(1.0, max_faces / float(len(mesh_obj.data.polygons))))
        mod = mesh_obj.modifiers.new("Decimate", "DECIMATE")
        mod.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=mod.name)

    return mesh_obj


def normalize_mesh_transform(mesh_obj: bpy.types.Object, yaw_fix_deg: float) -> None:
    mesh_obj.rotation_mode = "XYZ"
    # Apply existing transforms first
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    if abs(yaw_fix_deg) > 1e-4:
        mesh_obj.rotation_euler = Euler((0.0, 0.0, math.radians(yaw_fix_deg)), "XYZ")
        bpy.context.view_layer.update()
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    min_v, max_v = compute_bounds([mesh_obj])
    height = max(1e-4, max_v.z - min_v.z)
    scale = 1.0 / height
    mesh_obj.scale = (scale, scale, scale)
    bpy.context.view_layer.update()

    min_v2, max_v2 = compute_bounds([mesh_obj])
    cx = (min_v2.x + max_v2.x) * 0.5
    cy = (min_v2.y + max_v2.y) * 0.5
    cz = (min_v2.z + max_v2.z) * 0.5
    mesh_obj.location = Vector((-cx, -cy, -cz))
    bpy.context.view_layer.update()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def normalize_materials(mesh_obj: bpy.types.Object, tex_size: int) -> None:
    # Find primary base color image
    base_img = None
    for mat in mesh_obj.data.materials:
        if not mat or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if bsdf:
            inp = bsdf.inputs.get("Base Color")
            if inp and inp.is_linked:
                src = inp.links[0].from_node
                if src.type == "TEX_IMAGE" and src.image is not None:
                    base_img = src.image
                    break
        for n in mat.node_tree.nodes:
            if n.type == "TEX_IMAGE" and n.image is not None and n.image.size[0] > 0:
                base_img = n.image
                break
        if base_img is not None:
            break

    if base_img is None:
        for img in bpy.data.images:
            if img.size[0] > 0 and img.size[1] > 0:
                base_img = img
                break

    if base_img is not None:
        w, h = base_img.size[0], base_img.size[1]
        if w != tex_size or h != tex_size:
            base_img.scale(tex_size, tex_size)
        base_img.pack()

    mat = bpy.data.materials.new(name="Material_0")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out_node = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 1.0
    bsdf.inputs["Metallic"].default_value = 0.0
    spec_inp = bsdf.inputs.get("Specular IOR Level") or bsdf.inputs.get("Specular")
    if spec_inp:
        spec_inp.default_value = 0.25

    if base_img is not None:
        tex_node = nodes.new("ShaderNodeTexImage")
        tex_node.image = base_img
        links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])

    links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    mesh_obj.data.materials.clear()
    mesh_obj.data.materials.append(mat)


def pick_render_engine(scene: bpy.types.Scene) -> str:
    enum_items = scene.render.bl_rna.properties["engine"].enum_items.keys()
    for candidate in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES"):
        if candidate in enum_items:
            return candidate
    return enum_items[0]


def setup_turnaround_scene(scene: bpy.types.Scene, panel_size: int) -> bpy.types.Object:
    engine = pick_render_engine(scene)
    scene.render.engine = engine
    scene.render.resolution_x = panel_size
    scene.render.resolution_y = panel_size
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    if engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        if hasattr(scene.eevee, "taa_render_samples"):
            scene.eevee.taa_render_samples = 24
    try:
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = 0.35
    except Exception:
        pass

    world = bpy.data.worlds.new("TurnaroundWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.86, 0.92, 1.0, 1.0)
        bg.inputs["Strength"].default_value = 1.1

    def add_light(name, ltype, loc, rot_deg, color, energy, size=3.0):
        data = bpy.data.lights.new(name=name, type=ltype)
        data.color = color
        data.energy = energy
        if ltype == "AREA" and hasattr(data, "size"):
            data.size = size
        obj = bpy.data.objects.new(name=name, object_data=data)
        obj.location = loc
        obj.rotation_euler = Euler(tuple(math.radians(a) for a in rot_deg), "XYZ")
        scene.collection.objects.link(obj)

    add_light("KeySun", "SUN", (-3.0, -3.0, 4.0), (48.0, 0.0, -35.0), (1.0, 0.95, 0.85), 3.8)
    add_light("SkyFill", "AREA", (3.2, -2.5, 2.0), (70.0, 0.0, 50.0), (0.88, 0.93, 1.0), 85.0, size=4.0)
    add_light("FrontFill", "AREA", (0.0, -4.0, 1.0), (80.0, 0.0, 0.0), (1.0, 0.97, 0.92), 60.0, size=4.0)
    add_light("RimLight", "AREA", (0.0, 3.5, 2.5), (-60.0, 0.0, 180.0), (1.0, 0.92, 0.70), 95.0, size=3.0)

    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    dist = 2.05
    target = Vector((0.0, 0.0, 0.0))
    cam_pos = Vector((0.0, -dist, 0.18))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (target - cam_pos).to_track_quat("-Z", "Y").to_euler()
    return cam_obj


def load_png_np(path: Path) -> np.ndarray:
    img = bpy.data.images.load(str(path), check_existing=False)
    w, h = img.size[0], img.size[1]
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    bpy.data.images.remove(img)
    return np.flipud(arr.reshape((h, w, 4))).copy()


def save_png_np(rgba: np.ndarray, path: Path) -> None:
    h, w, _ = rgba.shape
    path.parent.mkdir(parents=True, exist_ok=True)
    img = bpy.data.images.new(name=path.name, width=w, height=h, alpha=True, float_buffer=False)
    img.pixels.foreach_set(np.flipud(np.clip(rgba, 0.0, 1.0)).astype(np.float32).ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def render_turnaround(scene: bpy.types.Scene, mesh_obj: bpy.types.Object, out_path: Path, panel_size: int) -> None:
    setup_turnaround_scene(scene, panel_size)
    mesh_obj.rotation_mode = "XYZ"
    panels = []
    with tempfile.TemporaryDirectory(prefix="sr_turn_") as td:
        td_path = Path(td)
        for label, deg in ANGLES_4:
            mesh_obj.rotation_euler = Euler((0.0, 0.0, math.radians(deg)), "XYZ")
            bpy.context.view_layer.update()
            pf = td_path / f"{label}.png"
            scene.render.filepath = str(pf)
            bpy.ops.render.render(write_still=True)
            panels.append(load_png_np(pf))
    mesh_obj.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")

    strip = np.concatenate(panels, axis=1)
    h, w, _ = strip.shape
    tile = 16
    ys = (np.arange(h) // tile)[:, None]
    xs = (np.arange(w) // tile)[None, :]
    dark = ((ys + xs) % 2) == 0
    bg = np.repeat(np.where(dark[:, :, None], 0.16, 0.22).astype(np.float32), 3, axis=2)
    a = strip[:, :, 3:4]
    comp = np.empty_like(strip)
    comp[:, :, :3] = strip[:, :, :3] * a + bg * (1.0 - a)
    comp[:, :, 3] = 1.0
    save_png_np(comp, out_path)


def main() -> None:
    args = parse_args()
    repo_root = Path(__file__).resolve().parents[2]
    in_path = Path(args.input)
    if not in_path.is_absolute():
        in_path = (repo_root / in_path).resolve()

    out_models = Path(args.out_models) if args.out_models else (repo_root / "tools" / "3d-pipeline" / "models" / args.id)
    if not out_models.is_absolute():
        out_models = (repo_root / out_models).resolve()
    out_preview = Path(args.out_preview) if args.out_preview else (repo_root / "tools" / "3d-pipeline" / "output" / args.id / "model_turnaround.png")
    if not out_preview.is_absolute():
        out_preview = (repo_root / out_preview).resolve()
    out_models.mkdir(parents=True, exist_ok=True)
    out_preview.parent.mkdir(parents=True, exist_ok=True)

    clear_scene()
    scene = bpy.context.scene
    ext = in_path.suffix.lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(in_path))
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(in_path))
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=str(in_path))
    else:
        raise ValueError(f"Unsupported format: {in_path}")

    mesh_obj = clean_and_merge_meshes(scene, list(bpy.data.objects), args.max_faces)
    normalize_mesh_transform(mesh_obj, args.yaw_fix)
    normalize_materials(mesh_obj, args.tex_size)

    min_v, max_v = compute_bounds([mesh_obj])
    print(
        f"[INFO] {args.id}: verts={len(mesh_obj.data.vertices)} faces={len(mesh_obj.data.polygons)} "
        f"bbox_min={[round(x, 3) for x in min_v]} bbox_max={[round(x, 3) for x in max_v]}"
    )

    if not args.no_export:
        glb_path = out_models / f"{args.id}.glb"
        fbx_path = out_models / f"{args.id}-for-mixamo.fbx"
        bpy.ops.object.select_all(action="DESELECT")
        mesh_obj.select_set(True)
        bpy.context.view_layer.objects.active = mesh_obj
        bpy.ops.export_scene.gltf(
            filepath=str(glb_path),
            use_selection=True,
            export_format="GLB",
            export_materials="EXPORT",
            export_texcoords=True,
            export_normals=True,
            export_yup=True,
        )
        bpy.ops.export_scene.fbx(
            filepath=str(fbx_path),
            use_selection=False,
            object_types={"MESH"},
            path_mode="COPY",
            embed_textures=True,
            add_leaf_bones=False,
            axis_forward="-Z",
            axis_up="Y",
        )
        print(f"[OK] Exported GLB: {glb_path}")
        print(f"[OK] Exported FBX: {fbx_path}")

    render_turnaround(scene, mesh_obj, out_preview, args.panel_size)
    print(f"[OK] Turnaround preview: {out_preview}")


if __name__ == "__main__":
    main()

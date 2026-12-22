#!/usr/bin/env python3
"""
Procedurally rig and animate the 2 non-humanoid creatures in Slop Royale:
- drogon: winged bipedal dragon (custom symmetrical armature + spatial wing isolation)
- yso: quadruped cat (custom feline armature + diagonal trot + pounce leap)

Outputs idle.glb, walk.glb, attack.glb, ult.glb, death.glb inside models/<id>/.

Usage:
    blender --background --python-exit-code 1 --python tools/3d-pipeline/animate_creatures.py
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Tuple

import bpy
from mathutils import Euler, Vector


REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "tools" / "3d-pipeline" / "models"


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_world_bounds(mesh_obj: bpy.types.Object) -> Tuple[Vector, Vector]:
    mw = mesh_obj.matrix_world
    pts = [mw @ v.co for v in mesh_obj.data.vertices]
    min_v = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    max_v = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return min_v, max_v


def harden_materials(mesh_obj: bpy.types.Object) -> None:
    if not mesh_obj.data:
        return
    for mat in mesh_obj.data.materials:
        if not mat or not mat.node_tree:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        a = bsdf.inputs.get("Alpha")
        if a and not a.is_linked:
            a.default_value = 1.0
        m = bsdf.inputs.get("Metallic")
        if m and not m.is_linked:
            m.default_value = 0.0


def load_static_mesh(glb_path: Path) -> bpy.types.Object:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    objs = [o for o in (set(bpy.data.objects) - before) if o.name in bpy.context.scene.objects]
    meshes = [o for o in objs if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh in {glb_path}")
    mesh_obj = meshes[0]
    mesh_obj.rotation_mode = "XYZ"
    harden_materials(mesh_obj)
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return mesh_obj


def voxel_bind_mesh(mesh_obj: bpy.types.Object, arm: bpy.types.Object, voxel_ratio: float) -> None:
    m_min, m_max = mesh_world_bounds(mesh_obj)
    m_h = max(0.01, m_max.z - m_min.z)

    proxy = mesh_obj.copy()
    proxy.data = mesh_obj.data.copy()
    bpy.context.scene.collection.objects.link(proxy)
    proxy.vertex_groups.clear()

    remesh = proxy.modifiers.new("VoxelProxy", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = max(0.009, m_h * voxel_ratio)
    remesh.use_smooth_shade = True
    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    bpy.context.view_layer.objects.active = proxy
    bpy.ops.object.modifier_apply(modifier=remesh.name)

    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    mesh_obj.vertex_groups.clear()
    dt = mesh_obj.modifiers.new("TransferWeights", "DATA_TRANSFER")
    dt.object = proxy
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.datalayout_transfer(modifier=dt.name)
    bpy.ops.object.modifier_apply(modifier=dt.name)
    bpy.data.objects.remove(proxy, do_unlink=True)

    mesh_obj.parent = arm
    mesh_obj.matrix_parent_inverse = arm.matrix_world.inverted()
    arm_mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = arm


def finalize_weights(mesh_obj: bpy.types.Object) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.45, repeat=3)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")


def export_action_glb(mesh_obj: bpy.types.Object, arm: bpy.types.Object, out_glb: Path) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    out_glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        use_selection=True,
        export_format="GLB",
        export_animations=True,
        export_yup=True,
        export_apply=False,
        export_force_sampling=True,
        export_nla_strips=False,
    )


def set_pose_euler(arm: bpy.types.Object, bone_name: str, frame: int, rx: float = 0.0, ry: float = 0.0, rz: float = 0.0) -> None:
    pb = arm.pose.bones.get(bone_name)
    if pb is None:
        return
    pb.rotation_mode = "XYZ"
    pb.rotation_euler = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ")
    pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def set_pose_loc(arm: bpy.types.Object, bone_name: str, frame: int, lx: float = 0.0, ly: float = 0.0, lz: float = 0.0) -> None:
    pb = arm.pose.bones.get(bone_name)
    if pb is None:
        return
    pb.location = Vector((lx, ly, lz))
    pb.keyframe_insert(data_path="location", frame=frame)


def clear_pose(arm: bpy.types.Object) -> None:
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
        pb.location = Vector((0.0, 0.0, 0.0))


# ---------------------------------------------------------------------------
# DROGON (winged bipedal dragon)
# ---------------------------------------------------------------------------

def build_drogon_armature(mesh_obj: bpy.types.Object) -> bpy.types.Object:
    m_min, m_max = mesh_world_bounds(mesh_obj)
    cx = (m_min.x + m_max.x) * 0.5
    cy = (m_min.y + m_max.y) * 0.5
    h = max(0.01, m_max.z - m_min.z)
    w = max(0.01, m_max.x - m_min.x)

    def pt(nx: float, ny: float, nz: float) -> Vector:
        return Vector((cx + nx * w * 0.5, cy + ny * h, m_min.z + nz * h))

    arm_data = bpy.data.armatures.new("DrogonRig")
    arm = bpy.data.objects.new("DrogonArmature", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_b(name: str, head: Vector, tail: Vector, parent: str | None = None):
        b = eb.new(name)
        b.head = head
        b.tail = tail
        if parent:
            b.parent = eb[parent]
        return b

    # Facing -Y (front), +Y is back/tail
    add_b("Hips", pt(0.0, 0.0, 0.36), pt(0.0, -0.02, 0.50))
    add_b("Chest", pt(0.0, -0.02, 0.50), pt(0.0, -0.05, 0.68), "Hips")
    add_b("Neck", pt(0.0, -0.05, 0.68), pt(0.0, -0.10, 0.80), "Chest")
    add_b("Head", pt(0.0, -0.10, 0.80), pt(0.0, -0.18, 0.92), "Neck")

    add_b("Tail1", pt(0.0, 0.06, 0.34), pt(0.0, 0.16, 0.22), "Hips")
    add_b("Tail2", pt(0.0, 0.16, 0.22), pt(0.0, 0.28, 0.10), "Tail1")

    add_b("WingL_1", pt(0.22, 0.05, 0.62), pt(0.56, 0.10, 0.72), "Chest")
    add_b("WingL_2", pt(0.56, 0.10, 0.72), pt(0.92, 0.14, 0.64), "WingL_1")
    add_b("WingR_1", pt(-0.22, 0.05, 0.62), pt(-0.56, 0.10, 0.72), "Chest")
    add_b("WingR_2", pt(-0.56, 0.10, 0.72), pt(-0.92, 0.14, 0.64), "WingR_1")

    add_b("ArmL", pt(0.18, -0.08, 0.56), pt(0.28, -0.14, 0.42), "Chest")
    add_b("ArmR", pt(-0.18, -0.08, 0.56), pt(-0.28, -0.14, 0.42), "Chest")

    add_b("LegL", pt(0.14, -0.01, 0.34), pt(0.16, -0.02, 0.06), "Hips")
    add_b("LegR", pt(-0.14, -0.01, 0.34), pt(-0.16, -0.02, 0.06), "Hips")

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def isolate_drogon_wing_weights(mesh_obj: bpy.types.Object) -> None:
    m_min, m_max = mesh_world_bounds(mesh_obj)
    cx = (m_min.x + m_max.x) * 0.5
    h = max(0.01, m_max.z - m_min.z)
    w = max(0.01, m_max.x - m_min.x)
    mw = mesh_obj.matrix_world

    wl1 = mesh_obj.vertex_groups.get("WingL_1") or mesh_obj.vertex_groups.new(name="WingL_1")
    wl2 = mesh_obj.vertex_groups.get("WingL_2") or mesh_obj.vertex_groups.new(name="WingL_2")
    wr1 = mesh_obj.vertex_groups.get("WingR_1") or mesh_obj.vertex_groups.new(name="WingR_1")
    wr2 = mesh_obj.vertex_groups.get("WingR_2") or mesh_obj.vertex_groups.new(name="WingR_2")
    non_wing_names = {"ArmL", "ArmR", "LegL", "LegR", "Neck", "Head", "Tail1", "Tail2"}

    for v in mesh_obj.data.vertices:
        p = mw @ v.co
        nx = (p.x - cx) / max(0.01, w * 0.5)
        nz = (p.z - m_min.z) / h
        if nz > 0.38 and abs(nx) > 0.28:
            old_groups = [g.group for g in v.groups]
            t_outer = min(1.0, max(0.0, (abs(nx) - 0.52) / 0.25))
            if nx > 0:
                wl1.add([v.index], 1.0 - t_outer, "REPLACE")
                wl2.add([v.index], t_outer, "REPLACE")
            else:
                wr1.add([v.index], 1.0 - t_outer, "REPLACE")
                wr2.add([v.index], t_outer, "REPLACE")
            for g_idx in old_groups:
                gname = mesh_obj.vertex_groups[g_idx].name
                if gname in non_wing_names or gname in ("Hips", "Chest"):
                    mesh_obj.vertex_groups[g_idx].remove([v.index])


def assign_distance_weights_fallback(mesh_obj: bpy.types.Object, arm: bpy.types.Object) -> None:
    """Guarantee every vertex has smooth distance-based bone weights if heat weighting failed."""
    unweighted = [v for v in mesh_obj.data.vertices if not v.groups]
    if len(unweighted) < len(mesh_obj.data.vertices) * 0.05:
        return
    print(f"  [WeightsFallback] {len(unweighted)}/{len(mesh_obj.data.vertices)} verts unweighted — applying smooth segment-distance weights")
    mw = mesh_obj.matrix_world
    arm_mw = arm.matrix_world
    bones_info = []
    for b in arm.data.bones:
        vg = mesh_obj.vertex_groups.get(b.name) or mesh_obj.vertex_groups.new(name=b.name)
        bones_info.append((vg, arm_mw @ b.head_local, arm_mw @ b.tail_local))

    def dist_to_seg(p: Vector, a: Vector, b: Vector) -> float:
        ab = b - a
        l2 = ab.length_squared
        if l2 < 1e-8:
            return (p - a).length
        t = max(0.0, min(1.0, (p - a).dot(ab) / l2))
        return (p - (a + ab * t)).length

    for v in unweighted:
        p = mw @ v.co
        scored = [(vg, 1.0 / max(0.008, dist_to_seg(p, a, b)) ** 3.2) for vg, a, b in bones_info]
        scored.sort(key=lambda x: x[1], reverse=True)
        top = scored[:4]
        total = sum(w for _, w in top)
        for vg, w in top:
            vg.add([v.index], w / total, "REPLACE")


def animate_drogon(char_dir: Path) -> None:
    glb = char_dir / "drogon.glb"
    specs = [
        ("idle", 36),
        ("walk", 28),
        ("attack", 28),
        ("ult", 36),
        ("death", 32),
    ]
    for anim_name, num_f in specs:
        clear_scene()
        scene = bpy.context.scene
        mesh_obj = load_static_mesh(glb)
        arm = build_drogon_armature(mesh_obj)
        voxel_bind_mesh(mesh_obj, arm, voxel_ratio=0.022)
        assign_distance_weights_fallback(mesh_obj, arm)
        isolate_drogon_wing_weights(mesh_obj)
        finalize_weights(mesh_obj)

        act = bpy.data.actions.new(name=f"drogon_{anim_name}")
        arm.animation_data_create()
        arm.animation_data.action = act
        scene.frame_start = 1
        scene.frame_end = num_f

        for f in range(1, num_f + 1):
            t = (f - 1) / max(1, num_f - 1)
            clear_pose(arm)
            if anim_name == "idle":
                s = math.sin(t * math.pi * 2.0)
                set_pose_loc(arm, "Hips", f, 0.0, 0.0, s * 0.025)
                set_pose_euler(arm, "Chest", f, rx=s * 3.5)
                set_pose_euler(arm, "Neck", f, rx=-s * 3.0, ry=math.sin(t * math.pi * 2.0) * 5.0)
                set_pose_euler(arm, "Head", f, rx=-s * 2.0)
                set_pose_euler(arm, "WingL_1", f, ry=s * 14.0)
                set_pose_euler(arm, "WingL_2", f, ry=s * 10.0)
                set_pose_euler(arm, "WingR_1", f, ry=-s * 14.0)
                set_pose_euler(arm, "WingR_2", f, ry=-s * 10.0)
                set_pose_euler(arm, "Tail1", f, rz=s * 8.0)
                set_pose_euler(arm, "Tail2", f, rz=math.sin((t - 0.15) * math.pi * 2.0) * 12.0)
            elif anim_name == "walk":
                s = math.sin(t * math.pi * 2.0)
                c = math.cos(t * math.pi * 2.0)
                set_pose_loc(arm, "Hips", f, 0.0, 0.0, abs(s) * 0.035)
                set_pose_euler(arm, "Hips", f, rx=8.0)
                set_pose_euler(arm, "Chest", f, rx=5.0 + c * 4.0)
                set_pose_euler(arm, "Neck", f, rx=-6.0)
                set_pose_euler(arm, "WingL_1", f, ry=s * 24.0)
                set_pose_euler(arm, "WingL_2", f, ry=c * 16.0)
                set_pose_euler(arm, "WingR_1", f, ry=-s * 24.0)
                set_pose_euler(arm, "WingR_2", f, ry=-c * 16.0)
                set_pose_euler(arm, "LegL", f, rx=s * 22.0)
                set_pose_euler(arm, "LegR", f, rx=-s * 22.0)
                set_pose_euler(arm, "Tail1", f, rz=s * 12.0)
            elif anim_name == "attack":
                # 0..0.38 windup, 0.38..0.55 lunge breath/bite, 0.55..1.0 recover
                if t < 0.38:
                    k = math.sin((t / 0.38) * math.pi * 0.5)
                    set_pose_euler(arm, "Chest", f, rx=-14.0 * k)
                    set_pose_euler(arm, "Neck", f, rx=-16.0 * k)
                    set_pose_euler(arm, "WingL_1", f, ry=28.0 * k)
                    set_pose_euler(arm, "WingR_1", f, ry=-28.0 * k)
                elif t < 0.58:
                    k = (t - 0.38) / 0.20
                    set_pose_loc(arm, "Hips", f, 0.0, -0.05 * math.sin(k * math.pi), 0.02 * math.sin(k * math.pi))
                    set_pose_euler(arm, "Chest", f, rx=-14.0 + 36.0 * k)
                    set_pose_euler(arm, "Neck", f, rx=-16.0 + 38.0 * k)
                    set_pose_euler(arm, "Head", f, rx=16.0 * k)
                    set_pose_euler(arm, "WingL_1", f, ry=28.0 - 52.0 * k)
                    set_pose_euler(arm, "WingR_1", f, ry=-28.0 + 52.0 * k)
                else:
                    k = 1.0 - (t - 0.58) / 0.42
                    set_pose_euler(arm, "Chest", f, rx=22.0 * k)
                    set_pose_euler(arm, "Neck", f, rx=22.0 * k)
                    set_pose_euler(arm, "Head", f, rx=16.0 * k)
                    set_pose_euler(arm, "WingL_1", f, ry=-24.0 * k)
                    set_pose_euler(arm, "WingR_1", f, ry=24.0 * k)
            elif anim_name == "ult":
                # Hover high, rapid wing beats, roaring breath sweep
                rise = math.sin(min(1.0, t / 0.75) * math.pi)
                flap = math.sin(t * math.pi * 6.0)
                sweep = math.sin(t * math.pi * 2.0) * 18.0
                set_pose_loc(arm, "Hips", f, 0.0, 0.0, rise * 0.14)
                set_pose_euler(arm, "Chest", f, rx=14.0 * rise)
                set_pose_euler(arm, "Neck", f, rx=18.0 * rise, rz=sweep)
                set_pose_euler(arm, "Head", f, rx=12.0 * rise, rz=sweep * 0.5)
                set_pose_euler(arm, "WingL_1", f, ry=18.0 + flap * 26.0)
                set_pose_euler(arm, "WingL_2", f, ry=flap * 18.0)
                set_pose_euler(arm, "WingR_1", f, ry=-18.0 - flap * 26.0)
                set_pose_euler(arm, "WingR_2", f, ry=-flap * 18.0)
                set_pose_euler(arm, "Tail1", f, rx=-12.0 * rise)
            elif anim_name == "death":
                k = t * t
                set_pose_loc(arm, "Hips", f, 0.0, 0.04 * k, -0.24 * k)
                set_pose_euler(arm, "Hips", f, rx=72.0 * k)
                set_pose_euler(arm, "Neck", f, rx=-18.0 * k)
                set_pose_euler(arm, "WingL_1", f, ry=-36.0 * k)
                set_pose_euler(arm, "WingR_1", f, ry=36.0 * k)
                set_pose_euler(arm, "LegL", f, rx=-30.0 * k)
                set_pose_euler(arm, "LegR", f, rx=-25.0 * k)

        out_glb = char_dir / f"{anim_name}.glb"
        export_action_glb(mesh_obj, arm, out_glb)
        print(f"[OK] drogon/{anim_name}.glb ({num_f} frames)")


# ---------------------------------------------------------------------------
# YSO (quadruped cat)
# ---------------------------------------------------------------------------

def build_yso_armature(mesh_obj: bpy.types.Object) -> bpy.types.Object:
    m_min, m_max = mesh_world_bounds(mesh_obj)
    cx = (m_min.x + m_max.x) * 0.5
    cy = (m_min.y + m_max.y) * 0.5
    h = max(0.01, m_max.z - m_min.z)
    w = max(0.01, m_max.x - m_min.x)
    d = max(0.01, m_max.y - m_min.y)

    def pt(nx: float, ny: float, nz: float) -> Vector:
        return Vector((cx + nx * w * 0.5, cy + ny * d * 0.5, m_min.z + nz * h))

    arm_data = bpy.data.armatures.new("YsoRig")
    arm = bpy.data.objects.new("YsoArmature", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones

    def add_b(name: str, head: Vector, tail: Vector, parent: str | None = None):
        b = eb.new(name)
        b.head = head
        b.tail = tail
        if parent:
            b.parent = eb[parent]
        return b

    # Facing -Y (front), +Y is back/tail
    add_b("Hips", pt(0.0, 0.25, 0.44), pt(0.0, 0.0, 0.46))
    add_b("Spine", pt(0.0, 0.0, 0.46), pt(0.0, -0.25, 0.50), "Hips")
    add_b("Chest", pt(0.0, -0.25, 0.50), pt(0.0, -0.45, 0.58), "Spine")
    add_b("Neck", pt(0.0, -0.45, 0.58), pt(0.0, -0.56, 0.72), "Chest")
    add_b("Head", pt(0.0, -0.56, 0.72), pt(0.0, -0.76, 0.84), "Neck")

    add_b("Tail1", pt(0.0, 0.32, 0.48), pt(0.0, 0.58, 0.64), "Hips")
    add_b("Tail2", pt(0.0, 0.58, 0.64), pt(0.0, 0.74, 0.82), "Tail1")

    add_b("FrontLegL_1", pt(0.32, -0.32, 0.44), pt(0.34, -0.34, 0.22), "Chest")
    add_b("FrontLegL_2", pt(0.34, -0.34, 0.22), pt(0.34, -0.36, 0.04), "FrontLegL_1")
    add_b("FrontLegR_1", pt(-0.32, -0.32, 0.44), pt(-0.34, -0.34, 0.22), "Chest")
    add_b("FrontLegR_2", pt(-0.34, -0.34, 0.22), pt(-0.34, -0.36, 0.04), "FrontLegR_1")

    add_b("BackLegL_1", pt(0.34, 0.22, 0.40), pt(0.36, 0.26, 0.20), "Hips")
    add_b("BackLegL_2", pt(0.36, 0.26, 0.20), pt(0.36, 0.24, 0.04), "BackLegL_1")
    add_b("BackLegR_1", pt(-0.34, 0.22, 0.40), pt(-0.36, 0.26, 0.20), "Hips")
    add_b("BackLegR_2", pt(-0.36, 0.26, 0.20), pt(-0.36, 0.24, 0.04), "BackLegR_1")

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def animate_yso(char_dir: Path) -> None:
    glb = char_dir / "yso.glb"
    specs = [
        ("idle", 36),
        ("walk", 24),
        ("attack", 24),
        ("ult", 30),
        ("death", 28),
    ]
    for anim_name, num_f in specs:
        clear_scene()
        scene = bpy.context.scene
        mesh_obj = load_static_mesh(glb)
        arm = build_yso_armature(mesh_obj)
        voxel_bind_mesh(mesh_obj, arm, voxel_ratio=0.018)
        finalize_weights(mesh_obj)

        act = bpy.data.actions.new(name=f"yso_{anim_name}")
        arm.animation_data_create()
        arm.animation_data.action = act
        scene.frame_start = 1
        scene.frame_end = num_f

        for f in range(1, num_f + 1):
            t = (f - 1) / max(1, num_f - 1)
            clear_pose(arm)
            if anim_name == "idle":
                s = math.sin(t * math.pi * 2.0)
                set_pose_loc(arm, "Hips", f, 0.0, 0.0, s * 0.015)
                set_pose_euler(arm, "Chest", f, rx=s * 2.5)
                set_pose_euler(arm, "Head", f, rx=-s * 2.0, rz=math.sin(t * math.pi * 2.0) * 6.0)
                set_pose_euler(arm, "Tail1", f, rz=s * 16.0)
                set_pose_euler(arm, "Tail2", f, rz=math.sin((t - 0.18) * math.pi * 2.0) * 20.0)
            elif anim_name == "walk":
                s = math.sin(t * math.pi * 2.0)
                set_pose_loc(arm, "Hips", f, 0.0, 0.0, abs(s) * 0.025)
                set_pose_euler(arm, "Spine", f, rx=s * 4.0)
                set_pose_euler(arm, "FrontLegL_1", f, rx=s * 28.0)
                set_pose_euler(arm, "BackLegR_1", f, rx=s * 28.0)
                set_pose_euler(arm, "FrontLegR_1", f, rx=-s * 28.0)
                set_pose_euler(arm, "BackLegL_1", f, rx=-s * 28.0)
                set_pose_euler(arm, "Tail1", f, rz=s * 12.0)
            elif anim_name == "attack":
                if t < 0.35:
                    k = t / 0.35
                    set_pose_loc(arm, "Hips", f, 0.0, 0.03 * k, -0.05 * k)
                    set_pose_euler(arm, "Spine", f, rx=-8.0 * k)
                    set_pose_euler(arm, "FrontLegR_1", f, rx=-35.0 * k)
                elif t < 0.60:
                    k = (t - 0.35) / 0.25
                    set_pose_loc(arm, "Hips", f, 0.0, -0.08 * math.sin(k * math.pi), 0.04 * math.sin(k * math.pi))
                    set_pose_euler(arm, "Spine", f, rx=16.0 * math.sin(k * math.pi))
                    set_pose_euler(arm, "FrontLegR_1", f, rx=-35.0 + 95.0 * k)
                    set_pose_euler(arm, "Head", f, rx=10.0 * math.sin(k * math.pi))
                else:
                    k = 1.0 - (t - 0.60) / 0.40
                    set_pose_euler(arm, "FrontLegR_1", f, rx=40.0 * k)
            elif anim_name == "ult":
                # Crouch -> explosive pounce leap -> landing squash
                if t < 0.25:
                    k = t / 0.25
                    set_pose_loc(arm, "Hips", f, 0.0, 0.04 * k, -0.08 * k)
                    set_pose_euler(arm, "Spine", f, rx=-12.0 * k)
                elif t < 0.78:
                    k = (t - 0.25) / 0.53
                    arc = math.sin(k * math.pi)
                    set_pose_loc(arm, "Hips", f, 0.0, -0.10 * arc, 0.28 * arc)
                    set_pose_euler(arm, "Hips", f, rx=22.0 * math.cos(k * math.pi))
                    set_pose_euler(arm, "FrontLegL_1", f, rx=48.0 * arc)
                    set_pose_euler(arm, "FrontLegR_1", f, rx=48.0 * arc)
                    set_pose_euler(arm, "BackLegL_1", f, rx=-42.0 * arc)
                    set_pose_euler(arm, "BackLegR_1", f, rx=-42.0 * arc)
                    set_pose_euler(arm, "Tail1", f, rx=-28.0 * arc)
                else:
                    k = (t - 0.78) / 0.22
                    sq = math.sin(k * math.pi)
                    set_pose_loc(arm, "Hips", f, 0.0, 0.0, -0.06 * sq)
            elif anim_name == "death":
                k = t * t
                set_pose_loc(arm, "Hips", f, 0.0, 0.0, -0.16 * k)
                set_pose_euler(arm, "Hips", f, ry=82.0 * k)
                set_pose_euler(arm, "Head", f, rx=-16.0 * k)
                set_pose_euler(arm, "Tail1", f, rx=-24.0 * k)
                set_pose_euler(arm, "FrontLegL_1", f, rx=-25.0 * k)
                set_pose_euler(arm, "BackLegL_1", f, rx=25.0 * k)

        out_glb = char_dir / f"{anim_name}.glb"
        export_action_glb(mesh_obj, arm, out_glb)
        print(f"[OK] yso/{anim_name}.glb ({num_f} frames)")


def main() -> None:
    animate_drogon(MODELS_DIR / "drogon")
    animate_yso(MODELS_DIR / "yso")
    print("\n[DONE] Both procedural creatures completed (drogon, yso).")


if __name__ == "__main__":
    main()

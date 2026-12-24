#!/usr/bin/env python3
"""
Auto-rig and animate the 4 unrigged humanoids (viktor, pauwl, lantoin, elza) using
Voxel-Proxy heat-weight skinning + DATA_TRANSFER + anti-bleed robe clamping +
scale-invariant world-space rest-delta quaternion retargeting in Blender 5.3.

Usage:
    blender --background --python-exit-code 1 --python tools/3d-pipeline/autorig_and_animate_humanoids.py
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
from mathutils import Matrix, Quaternion, Vector


REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "tools" / "3d-pipeline" / "models"

CHAR_SPECS = [
    {
        "id": "viktor",
        "donor": MODELS_DIR / "batys" / "Fight Idle.fbx",
        "robed": True,
        "anims": {
            "idle": MODELS_DIR / "batys" / "Fight Idle.fbx",
            "walk": MODELS_DIR / "batys" / "Run.fbx",
            "attack": MODELS_DIR / "leoy" / "attackk.fbx",
            "ult": MODELS_DIR / "batys" / "ultPray.fbx",
            "death": MODELS_DIR / "batys" / "Standing Death Left 01.fbx",
        },
    },
    {
        "id": "pauwl",
        "donor": MODELS_DIR / "batys" / "Fight Idle.fbx",
        "robed": False,
        "anims": {
            "idle": MODELS_DIR / "batys" / "Fight Idle.fbx",
            "walk": MODELS_DIR / "batys" / "Run.fbx",
            "attack": MODELS_DIR / "leoy" / "attackk.fbx",
            "ult": MODELS_DIR / "aleix" / "attack.fbx",
            "death": MODELS_DIR / "leoy" / "sworddeath.fbx",
        },
    },
    {
        "id": "lantoin",
        "donor": MODELS_DIR / "tagi" / "idle.fbx",
        "robed": True,
        "anims": {
            "idle": MODELS_DIR / "tagi" / "idle.fbx",
            "walk": MODELS_DIR / "tagi" / "walk.fbx",
            "attack": MODELS_DIR / "eeve" / "Magic Heal.fbx",
            "ult": MODELS_DIR / "tagi" / "ult.fbx",
            "death": MODELS_DIR / "tagi" / "death.fbx",
        },
    },
    {
        "id": "elza",
        "donor": MODELS_DIR / "tagi" / "idle.fbx",
        "robed": True,
        "anims": {
            "idle": MODELS_DIR / "tagi" / "idle.fbx",
            "walk": MODELS_DIR / "tagi" / "walk.fbx",
            "attack": MODELS_DIR / "tagi" / "attack.fbx",
            "ult": MODELS_DIR / "tagi" / "ult.fbx",
            "death": MODELS_DIR / "tagi" / "death.fbx",
        },
    },
]


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_world_bounds(mesh_obj: bpy.types.Object) -> Tuple[Vector, Vector]:
    mw = mesh_obj.matrix_world
    pts = [mw @ v.co for v in mesh_obj.data.vertices]
    min_v = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    max_v = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return min_v, max_v


def arm_world_bounds(arm: bpy.types.Object) -> Tuple[Vector, Vector]:
    mw = arm.matrix_world
    pts = []
    for b in arm.data.bones:
        pts.append(mw @ b.head_local)
        pts.append(mw @ b.tail_local)
    min_v = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    max_v = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return min_v, max_v


def get_bone_hierarchy_order(arm: bpy.types.Object) -> List[str]:
    ordered: List[str] = []
    visited = set()

    def visit(b: bpy.types.Bone) -> None:
        if b.name in visited:
            return
        if b.parent is not None:
            visit(b.parent)
        visited.add(b.name)
        ordered.append(b.name)

    for b in arm.data.bones:
        visit(b)
    return ordered


def clear_armature_pose(arm: bpy.types.Object) -> None:
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.scale = Vector((1.0, 1.0, 1.0))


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


def clamp_robe_arm_bleed(mesh_obj: bpy.types.Object, min_v: Vector, max_v: Vector) -> None:
    """Prevent arm bones from pulling robes/capes/lower skirts on robed humanoids."""
    h = max(0.01, max_v.z - min_v.z)
    cx = (min_v.x + max_v.x) * 0.5
    mw = mesh_obj.matrix_world

    left_arm_keys = ("LeftArm", "LeftForeArm", "LeftHand")
    right_arm_keys = ("RightArm", "RightForeArm", "RightHand")

    vgs = mesh_obj.vertex_groups
    left_vgs = [vg for vg in vgs if any(vg.name.endswith(k) for k in left_arm_keys)]
    right_vgs = [vg for vg in vgs if any(vg.name.endswith(k) for k in right_arm_keys)]
    all_arm_vgs = left_vgs + right_vgs

    if not all_arm_vgs:
        return

    removed = 0
    for v in mesh_obj.data.vertices:
        p = mw @ v.co
        nx = (p.x - cx) / h
        nz = (p.z - min_v.z) / h  # 0 at feet, 1 at top of head

        # Lower skirt / legs: zero out ALL arm weights
        if nz < 0.42:
            for vg in all_arm_vgs:
                vg.remove([v.index])
            removed += 1
            continue

        # Central torso core: zero out arm weights inside narrow trunk cylinder
        if abs(nx) < 0.095 and nz < 0.72:
            for vg in all_arm_vgs:
                vg.remove([v.index])
            removed += 1
            continue

        # Zero out opposite-side arm weights
        if nx > 0.04:
            for vg in right_vgs:
                vg.remove([v.index])
        elif nx < -0.04:
            for vg in left_vgs:
                vg.remove([v.index])

    # Renormalize vertex groups
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    print(f"  [AntiBleed] Cleared arm weights on {removed} torso/skirt verts")


def autorig_mesh_with_donor(
    char_id: str,
    glb_path: Path,
    donor_fbx: Path,
    robed: bool,
) -> Tuple[bpy.types.Object, bpy.types.Object]:
    """Import static GLB mesh, fit donor Mixamo armature, and bind via Voxel-Proxy heat weights."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    glb_objs = [o for o in (set(bpy.data.objects) - before) if o.name in bpy.context.scene.objects]
    meshes = [o for o in glb_objs if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh in {glb_path}")
    mesh_obj = meshes[0]
    mesh_obj.rotation_mode = "XYZ"
    harden_materials(mesh_obj)

    # Ensure single clean mesh world transform
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Import donor Mixamo FBX for skeleton only
    before_d = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(donor_fbx), automatic_bone_orientation=True)
    donor_objs = [o for o in (set(bpy.data.objects) - before_d) if o.name in bpy.context.scene.objects]
    donor_arms = [o for o in donor_objs if o.type == "ARMATURE"]
    if not donor_arms:
        raise RuntimeError(f"No armature in donor {donor_fbx}")
    tgt_arm = donor_arms[0]
    for o in donor_objs:
        if o != tgt_arm and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    clear_armature_pose(tgt_arm)
    bpy.context.view_layer.update()

    # Uniformly fit donor armature to match target mesh height & feet center
    m_min, m_max = mesh_world_bounds(mesh_obj)
    m_h = max(0.01, m_max.z - m_min.z)
    m_cx = (m_min.x + m_max.x) * 0.5
    m_cy = (m_min.y + m_max.y) * 0.5

    a_min, a_max = arm_world_bounds(tgt_arm)
    a_h = max(0.01, a_max.z - a_min.z)
    scale_factor = (m_h * 0.96) / a_h
    tgt_arm.scale = tgt_arm.scale * scale_factor
    bpy.context.view_layer.update()

    a_min2, a_max2 = arm_world_bounds(tgt_arm)
    a_cx = (a_min2.x + a_max2.x) * 0.5
    a_cy = (a_min2.y + a_max2.y) * 0.5
    tgt_arm.location += Vector((m_cx - a_cx, m_cy - a_cy, m_min.z - a_min2.z))
    bpy.context.view_layer.update()

    # Build watertight Voxel-Proxy for rock-solid bone heat weighting
    proxy = mesh_obj.copy()
    proxy.data = mesh_obj.data.copy()
    bpy.context.scene.collection.objects.link(proxy)
    proxy.vertex_groups.clear()

    remesh = proxy.modifiers.new("VoxelProxy", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = max(0.008, m_h * 0.014)
    remesh.use_smooth_shade = True
    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    bpy.context.view_layer.objects.active = proxy
    bpy.ops.object.modifier_apply(modifier=remesh.name)

    # Bind proxy to armature with automatic heat weights
    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    tgt_arm.select_set(True)
    bpy.context.view_layer.objects.active = tgt_arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    # Transfer vertex groups from proxy back to original high-res UV'd mesh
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

    # Remove proxy
    bpy.data.objects.remove(proxy, do_unlink=True)

    # Parent original mesh cleanly to armature
    mesh_obj.parent = tgt_arm
    mesh_obj.matrix_parent_inverse = tgt_arm.matrix_world.inverted()
    arm_mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = tgt_arm

    # Smooth & limit vertex influences (glTF max 4) — Blender 5.3 requires WEIGHT_PAINT mode for vertex_group_smooth
    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.45, repeat=3)
    bpy.ops.object.mode_set(mode="OBJECT")
    if robed:
        clamp_robe_arm_bleed(mesh_obj, m_min, m_max)
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    weighted = sum(1 for vg in mesh_obj.vertex_groups if any(v.groups and any(g.group == vg.index and g.weight > 0.01 for g in v.groups) for v in mesh_obj.data.vertices))
    print(f"[AutoRig] {char_id}: {weighted}/{len(tgt_arm.data.bones)} weighted bone groups ({len(mesh_obj.data.vertices)} verts)")
    return mesh_obj, tgt_arm


def retarget_and_export(
    char_id: str,
    anim_name: str,
    glb_path: Path,
    donor_fbx: Path,
    src_fbx: Path,
    robed: bool,
    out_glb: Path,
) -> None:
    clear_scene()
    scene = bpy.context.scene

    mesh_obj, tgt_arm = autorig_mesh_with_donor(char_id, glb_path, donor_fbx, robed)

    # Import source Mixamo animation FBX
    before_s = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(src_fbx), automatic_bone_orientation=True)
    src_objs = [o for o in (set(bpy.data.objects) - before_s) if o.name in bpy.context.scene.objects]
    src_arms = [o for o in src_objs if o.type == "ARMATURE"]
    if not src_arms:
        raise RuntimeError(f"No armature in source anim {src_fbx}")
    src_arm = src_arms[0]

    s_start, s_end = 1, 30
    if src_arm.animation_data and src_arm.animation_data.action:
        r = src_arm.animation_data.action.frame_range
        s_start = int(math.floor(r[0]))
        s_end = max(s_start + 1, int(math.ceil(r[1])))
    if anim_name == "idle" and (s_end - s_start) > 90:
        s_end = s_start + 89

    out_frames = list(range(s_start, s_end + 1))
    scene.frame_start = 1
    scene.frame_end = len(out_frames)

    scene.frame_set(s_start)
    bpy.context.view_layer.update()

    _, s_max = arm_world_bounds(src_arm)
    s_min, _ = arm_world_bounds(src_arm)
    _, t_max = arm_world_bounds(tgt_arm)
    t_min, _ = arm_world_bounds(tgt_arm)
    height_ratio = max(0.01, t_max.z - t_min.z) / max(0.01, s_max.z - s_min.z)

    src_rot_arm = src_arm.matrix_world.to_3x3().normalized()
    tgt_rot_arm = tgt_arm.matrix_world.to_3x3().normalized()
    src_rest_w = {b.name: (src_rot_arm @ b.matrix_local.to_3x3()).normalized() for b in src_arm.data.bones}
    tgt_rest_w = {b.name: (tgt_rot_arm @ b.matrix_local.to_3x3()).normalized() for b in tgt_arm.data.bones}
    tgt_rest_l = {b.name: b.matrix_local.to_3x3().normalized() for b in tgt_arm.data.bones}

    bone_order = get_bone_hierarchy_order(tgt_arm)
    src_by_suffix = {b.name.split(":")[-1]: b.name for b in src_arm.data.bones}
    src_hips_name = next((b.name for b in src_arm.data.bones if b.name.endswith("Hips")), None)
    tgt_hips_name = next((b.name for b in tgt_arm.data.bones if b.name.endswith("Hips")), None)
    src_hips_rest = (src_arm.matrix_world @ src_arm.data.bones[src_hips_name].head_local) if src_hips_name else Vector()
    tgt_arm_scale = max(1e-5, tgt_arm.matrix_world.to_scale().x)

    act = bpy.data.actions.new(name=f"{char_id}_{anim_name}")
    if not tgt_arm.animation_data:
        tgt_arm.animation_data_create()
    tgt_arm.animation_data.action = act

    prev_quats: Dict[str, Quaternion] = {}

    for out_idx, src_f in enumerate(out_frames, start=1):
        scene.frame_set(src_f)
        bpy.context.view_layer.update()

        computed_w: Dict[str, Matrix] = {}
        for bname in bone_order:
            pb = tgt_arm.pose.bones[bname]
            pb.rotation_mode = "QUATERNION"
            suffix = bname.split(":")[-1]
            src_name = src_by_suffix.get(suffix)
            if src_name is None:
                if pb.parent and pb.parent.name in computed_w:
                    rel = tgt_rest_w[pb.parent.name].inverted() @ tgt_rest_w[bname]
                    computed_w[bname] = computed_w[pb.parent.name] @ rel
                else:
                    computed_w[bname] = tgt_rest_w[bname].copy()
                continue

            src_pb = src_arm.pose.bones[src_name]
            src_pose_w = (src_rot_arm @ src_pb.matrix.to_3x3()).normalized()
            delta_w = src_pose_w @ src_rest_w[src_name].inverted()
            desired_w = (delta_w @ tgt_rest_w[bname]).normalized()

            if pb.parent is not None:
                pn = pb.parent.name
                p_pose_w = computed_w.get(pn, tgt_rest_w[pn])
                rest_rel = tgt_rest_w[bname].inverted() @ tgt_rest_w[pn] @ p_pose_w.inverted()
                basis_mat = (rest_rel @ desired_w).normalized()
            else:
                basis_mat = (tgt_rest_w[bname].inverted() @ desired_w).normalized()

            q = basis_mat.to_quaternion().normalized()
            if bname in prev_quats and prev_quats[bname].dot(q) < 0.0:
                q = -q
            prev_quats[bname] = q.copy()
            computed_w[bname] = desired_w

            pb.rotation_quaternion = q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=out_idx)

            if bname == tgt_hips_name and src_hips_name is not None:
                src_hw = src_arm.matrix_world @ src_arm.pose.bones[src_hips_name].head
                delta_hw = (src_hw - src_hips_rest) * height_ratio
                tgt_hips_rm = tgt_rot_arm @ tgt_rest_l[bname]
                pb.location = (tgt_hips_rm.inverted() @ delta_hw) / tgt_arm_scale
                pb.keyframe_insert(data_path="location", frame=out_idx)

    # Remove source objects and export target only
    for o in src_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    tgt_arm.select_set(True)
    bpy.context.view_layer.objects.active = tgt_arm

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
    print(f"[OK] {char_id}/{anim_name}.glb <- {src_fbx.name} ({len(out_frames)} frames)")


def main() -> None:
    for spec in CHAR_SPECS:
        cid = spec["id"]
        cdir = MODELS_DIR / cid
        glb_path = cdir / f"{cid}.glb"
        if not glb_path.exists():
            raise FileNotFoundError(f"Missing {glb_path}")
        for anim_name, src_fbx in spec["anims"].items():
            retarget_and_export(
                char_id=cid,
                anim_name=anim_name,
                glb_path=glb_path,
                donor_fbx=spec["donor"],
                src_fbx=src_fbx,
                robed=spec["robed"],
                out_glb=cdir / f"{anim_name}.glb",
            )
    print("\n[DONE] All 4 auto-rigged humanoids completed (viktor, pauwl, lantoin, elza).")


if __name__ == "__main__":
    main()

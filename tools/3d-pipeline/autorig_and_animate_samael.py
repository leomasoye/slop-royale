#!/usr/bin/env python3
"""
Auto-rig and craft bespoke aesthetic 3D animations for Samaël (Geomancer Colossus)
in Blender 5.3 using Voxel-Proxy heat-weight skinning + stone-skirt anti-bleed.

- idle  : Retargeted from leoy/Idle (1).fbx (tall, commanding upright warrior stance)
- walk  : Retargeted from leoy/Walking.fbx (authoritative heavy stride)
- attack: Exact aim-vector choreographed Geomancer Stone-Hurl (aim + windup coil -> explosive straight-forward hurl -> follow-through)
- ult   : Exact aim-vector choreographed Meteor Ascension (power crouch -> mid-air levitation & high skyward summon -> double-arm meteor slam -> hover)
- death : Retargeted from aleix/death.fbx (weighty heroic collapse)

Outputs:
  tools/3d-pipeline/models/samael/{idle,walk,attack,ult,death}.glb
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector


REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "tools" / "3d-pipeline" / "models"
SAMAEL_DIR = MODELS_DIR / "samael"
SAMAEL_GLB = SAMAEL_DIR / "samael.glb"
DONOR_FBX = MODELS_DIR / "batys" / "Fight Idle.fbx"


def smoothstep(t: float) -> float:
    x = max(0.0, min(1.0, t))
    return x * x * (3.0 - 2.0 * x)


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


def clamp_stone_skirt_arm_bleed(mesh_obj: bpy.types.Object, min_v: Vector, max_v: Vector) -> None:
    """Prevent arm bones from pulling Samaël's carved stone battle-skirt or torso core."""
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
        nz = (p.z - min_v.z) / h

        # Only strip arm weights inside the central skirt/legs column (never touch outer arms/hands!)
        if nz < 0.46 and abs(nx) < 0.185:
            for vg in all_arm_vgs:
                vg.remove([v.index])
            removed += 1
            continue

        if abs(nx) < 0.105 and nz < 0.74:
            for vg in all_arm_vgs:
                vg.remove([v.index])
            removed += 1
            continue

        if nx > 0.04:
            for vg in right_vgs:
                vg.remove([v.index])
        elif nx < -0.04:
            for vg in left_vgs:
                vg.remove([v.index])

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    print(f"  [AntiBleed] Cleared arm weights on {removed} stone-skirt/torso verts")


def autorig_samael() -> Tuple[bpy.types.Object, bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(SAMAEL_GLB))
    glb_objs = [o for o in (set(bpy.data.objects) - before) if o.name in bpy.context.scene.objects]
    meshes = [o for o in glb_objs if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh in {SAMAEL_GLB}")
    mesh_obj = meshes[0]
    mesh_obj.rotation_mode = "XYZ"
    harden_materials(mesh_obj)

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    before_d = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(DONOR_FBX), automatic_bone_orientation=True)
    donor_objs = [o for o in (set(bpy.data.objects) - before_d) if o.name in bpy.context.scene.objects]
    donor_arms = [o for o in donor_objs if o.type == "ARMATURE"]
    if not donor_arms:
        raise RuntimeError(f"No armature in donor {DONOR_FBX}")
    tgt_arm = donor_arms[0]
    for o in donor_objs:
        if o != tgt_arm and o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    clear_armature_pose(tgt_arm)
    for old_act in list(bpy.data.actions):
        bpy.data.actions.remove(old_act)
    bpy.context.view_layer.update()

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

    proxy = mesh_obj.copy()
    proxy.data = mesh_obj.data.copy()
    bpy.context.scene.collection.objects.link(proxy)
    proxy.vertex_groups.clear()

    remesh = proxy.modifiers.new("VoxelProxy", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = max(0.008, m_h * 0.013)
    remesh.use_smooth_shade = True
    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    bpy.context.view_layer.objects.active = proxy
    bpy.ops.object.modifier_apply(modifier=remesh.name)

    bpy.ops.object.select_all(action="DESELECT")
    proxy.select_set(True)
    tgt_arm.select_set(True)
    bpy.context.view_layer.objects.active = tgt_arm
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

    mesh_obj.parent = tgt_arm
    mesh_obj.matrix_parent_inverse = tgt_arm.matrix_world.inverted()
    arm_mod = mesh_obj.modifiers.new("Armature", "ARMATURE")
    arm_mod.object = tgt_arm

    bpy.ops.object.select_all(action="DESELECT")
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_smooth(group_select_mode="ALL", factor=0.45, repeat=3)
    bpy.ops.object.mode_set(mode="OBJECT")
    clamp_stone_skirt_arm_bleed(mesh_obj, m_min, m_max)
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    return mesh_obj, tgt_arm


def export_samael_glb(mesh_obj: bpy.types.Object, tgt_arm: bpy.types.Object, out_glb: Path) -> None:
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


KeySpec = Tuple[
    float,
    Dict[str, Tuple[float, float, float]],  # Euler world deltas for torso/head/legs
    Dict[str, Tuple[float, float, float]],  # Exact world-space target aim vectors for arms/forearms
    Tuple[float, float, float],             # Hips world translation offset
]


def eval_keyframe_track(
    t: float,
    keys: List[KeySpec],
) -> Tuple[Dict[str, Tuple[float, float, float]], Dict[str, Vector], Vector]:
    if t <= keys[0][0]:
        return (
            keys[0][1],
            {k: Vector(v).normalized() for k, v in keys[0][2].items()},
            Vector(keys[0][3]),
        )
    if t >= keys[-1][0]:
        return (
            keys[-1][1],
            {k: Vector(v).normalized() for k, v in keys[-1][2].items()},
            Vector(keys[-1][3]),
        )

    for i in range(len(keys) - 1):
        t0, r0, a0, h0 = keys[i]
        t1, r1, a1, h1 = keys[i + 1]
        if t0 <= t <= t1:
            u = smoothstep((t - t0) / max(1e-6, t1 - t0))
            out_r: Dict[str, Tuple[float, float, float]] = {}
            for bn in set(r0.keys()) | set(r1.keys()):
                ea = r0.get(bn, (0.0, 0.0, 0.0))
                eb = r1.get(bn, (0.0, 0.0, 0.0))
                out_r[bn] = (
                    ea[0] + (eb[0] - ea[0]) * u,
                    ea[1] + (eb[1] - ea[1]) * u,
                    ea[2] + (eb[2] - ea[2]) * u,
                )
            out_a: Dict[str, Vector] = {}
            for bn in set(a0.keys()) | set(a1.keys()):
                va = Vector(a0[bn]).normalized()
                vb = Vector(a1[bn]).normalized()
                # Spherical-like smooth interpolation of direction vectors
                q_diff = va.rotation_difference(vb)
                q_step = Quaternion((1.0, 0.0, 0.0, 0.0)).slerp(q_diff, u)
                out_a[bn] = (q_step @ va).normalized()
            hv = Vector((
                h0[0] + (h1[0] - h0[0]) * u,
                h0[1] + (h1[1] - h0[1]) * u,
                h0[2] + (h1[2] - h0[2]) * u,
            ))
            return out_r, out_a, hv
    return {}, {}, Vector()


def build_choreographed_anim(
    anim_name: str,
    n_frames: int,
    keys: List[KeySpec],
    out_glb: Path,
) -> None:
    """
    Build a 100% twist-free, anatomically exact animation on Samaël's skeleton:
      - Torso/Head/Legs use hierarchical world-space Euler composition.
      - Arms/ForeArms/Hands use exact world-space target aim vectors (shortest-arc
        rotation_difference from rest bone direction to target direction) so limbs
        ALWAYS point cleanly overhead, forward, or wide with ZERO reversed elbows!
    """
    clear_scene()
    scene = bpy.context.scene
    mesh_obj, tgt_arm = autorig_samael()

    scene.frame_start = 1
    scene.frame_end = n_frames

    tgt_rot_arm = tgt_arm.matrix_world.to_3x3().normalized()
    tgt_rest_w = {b.name: (tgt_rot_arm @ b.matrix_local.to_3x3()).normalized() for b in tgt_arm.data.bones}
    tgt_rest_l = {b.name: b.matrix_local.to_3x3().normalized() for b in tgt_arm.data.bones}
    # Rest bone unit directions in world space (head -> tail)
    tgt_rest_dir_w = {
        b.name: ((tgt_arm.matrix_world @ b.tail_local) - (tgt_arm.matrix_world @ b.head_local)).normalized()
        for b in tgt_arm.data.bones
    }
    tgt_arm_scale = max(1e-5, tgt_arm.matrix_world.to_scale().x)
    bone_order = get_bone_hierarchy_order(tgt_arm)
    tgt_hips_name = next((b.name for b in tgt_arm.data.bones if b.name.endswith("Hips")), None)

    act = bpy.data.actions.new(name=f"samael_{anim_name}")
    if not tgt_arm.animation_data:
        tgt_arm.animation_data_create()
    tgt_arm.animation_data.action = act

    prev_quats: Dict[str, Quaternion] = {}

    for f in range(1, n_frames + 1):
        t_norm = (f - 1) / max(1, n_frames - 1)
        bone_rots, aim_dirs, hips_world_offset = eval_keyframe_track(t_norm, keys)

        world_delta: Dict[str, Matrix] = {}
        computed_w: Dict[str, Matrix] = {}

        for bname in bone_order:
            pb = tgt_arm.pose.bones[bname]
            pb.rotation_mode = "QUATERNION"
            suffix = bname.split(":")[-1]
            parent_delta = world_delta[pb.parent.name] if (pb.parent and pb.parent.name in world_delta) else Matrix.Identity(3)

            if suffix in aim_dirs:
                # Shortest-arc swing from parent-carried bone direction to exact desired world aim vector
                cur_dir = (parent_delta @ tgt_rest_dir_w[bname]).normalized()
                target_dir = aim_dirs[suffix]
                swing_q = cur_dir.rotation_difference(target_dir)
                cur_delta = (swing_q.to_matrix() @ parent_delta).normalized()
            else:
                rx, ry, rz = bone_rots.get(suffix, (0.0, 0.0, 0.0))
                local_add_w = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_matrix()
                cur_delta = (parent_delta @ local_add_w).normalized()

            world_delta[bname] = cur_delta
            desired_w = (cur_delta @ tgt_rest_w[bname]).normalized()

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
            pb.keyframe_insert(data_path="rotation_quaternion", frame=f)

            if bname == tgt_hips_name:
                tgt_hips_rm = tgt_rot_arm @ tgt_rest_l[bname]
                pb.location = (tgt_hips_rm.inverted() @ hips_world_offset) / tgt_arm_scale
                pb.keyframe_insert(data_path="location", frame=f)

    export_samael_glb(mesh_obj, tgt_arm, out_glb)
    print(f"[OK] samael/{anim_name}.glb <- choreographed ({n_frames} frames)")


def retarget_clean_mixamo(
    anim_name: str,
    src_fbx: Path,
    out_glb: Path,
    max_frames: Optional[int] = None,
) -> None:
    clear_scene()
    scene = bpy.context.scene
    mesh_obj, tgt_arm = autorig_samael()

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
    if max_frames is not None and (s_end - s_start) > max_frames:
        s_end = s_start + max_frames

    out_frames = list(range(s_start, s_end + 1))
    n_frames = len(out_frames)
    scene.frame_start = 1
    scene.frame_end = n_frames

    scene.frame_set(s_start)
    bpy.context.view_layer.update()

    s_min, s_max = arm_world_bounds(src_arm)
    t_min, t_max = arm_world_bounds(tgt_arm)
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

    act = bpy.data.actions.new(name=f"samael_{anim_name}")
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

    for o in src_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    export_samael_glb(mesh_obj, tgt_arm, out_glb)
    print(f"[OK] samael/{anim_name}.glb <- {src_fbx.name} ({n_frames} frames)")


# World axes: character faces -Y (South), +X = Left, -X = Right, +Z = Up.

READY_EULER: Dict[str, Tuple[float, float, float]] = {
    "Hips": (4.0, 0.0, -6.0),
    "Spine": (2.0, 0.0, 2.0),
    "Spine1": (2.0, 0.0, 2.0),
    "Spine2": (2.0, 0.0, 2.0),
    "Head": (-4.0, 0.0, 0.0),
    "LeftUpLeg": (-10.0, 0.0, 4.0),
    "LeftLeg": (16.0, 0.0, 0.0),
    "LeftFoot": (-6.0, 0.0, 0.0),
    "RightUpLeg": (8.0, 0.0, -4.0),
    "RightLeg": (12.0, 0.0, 0.0),
    "RightFoot": (-8.0, 0.0, 0.0),
}

READY_ARMS: Dict[str, Tuple[float, float, float]] = {
    "LeftArm": (0.45, -0.45, -0.76),
    "LeftForeArm": (0.20, -0.92, -0.32),
    "RightArm": (-0.48, -0.38, -0.78),
    "RightForeArm": (-0.22, -0.90, -0.36),
}

# --- ATTACK: Heroic Geomancer Stone-Hurl (crisp wide silhouette from every 42-deg camera angle!) ---
ATTACK_KEYS: List[KeySpec] = [
    # 0.00: Combat ready
    (0.00, READY_EULER, READY_ARMS, (0.0, 0.0, -0.02)),
    # 0.30: Dramatic windup — torso coils right, left arm aims straight forward (-Y), right arm draws wide & HIGH back gathering stone!
    (
        0.30,
        {
            "Hips": (6.0, 0.0, -24.0),
            "Spine": (-3.0, 0.0, -10.0),
            "Spine1": (-5.0, 0.0, -10.0),
            "Spine2": (-4.0, 0.0, -8.0),
            "Head": (8.0, 0.0, 46.0),
            "LeftUpLeg": (-20.0, 0.0, 6.0),
            "LeftLeg": (30.0, 0.0, 0.0),
            "LeftFoot": (-10.0, 0.0, 0.0),
            "RightUpLeg": (14.0, 0.0, -8.0),
            "RightLeg": (24.0, 0.0, 0.0),
            "RightFoot": (-14.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.28, -0.94, 0.16),
            "LeftForeArm": (0.10, -0.98, 0.14),
            "RightArm": (-0.72, 0.50, 0.48),
            "RightForeArm": (-0.36, 0.25, 0.90),
        },
        (0.0, 0.04, -0.045),
    ),
    # 0.48: Explosive straight-forward stone hurl — right arm fully extended forward (-Y), torso whips forward-left!
    (
        0.48,
        {
            "Hips": (10.0, 0.0, 16.0),
            "Spine": (8.0, 0.0, 8.0),
            "Spine1": (8.0, 0.0, 8.0),
            "Spine2": (6.0, 0.0, 6.0),
            "Head": (-16.0, 0.0, -32.0),
            "LeftUpLeg": (-22.0, 0.0, 6.0),
            "LeftLeg": (26.0, 0.0, 0.0),
            "LeftFoot": (-6.0, 0.0, 0.0),
            "RightUpLeg": (18.0, 0.0, -6.0),
            "RightLeg": (16.0, 0.0, 0.0),
            "RightFoot": (-12.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.68, 0.45, -0.58),
            "LeftForeArm": (0.58, 0.25, -0.78),
            "RightArm": (-0.14, -0.98, 0.12),
            "RightForeArm": (-0.06, -0.99, 0.08),
        },
        (0.0, -0.055, -0.03),
    ),
    # 0.68: Commanding follow-through hold (super readable silhouette!)
    (
        0.68,
        {
            "Hips": (8.0, 0.0, 12.0),
            "Spine": (5.0, 0.0, 6.0),
            "Spine1": (5.0, 0.0, 6.0),
            "Spine2": (4.0, 0.0, 4.0),
            "Head": (-12.0, 0.0, -22.0),
            "LeftUpLeg": (-18.0, 0.0, 5.0),
            "LeftLeg": (22.0, 0.0, 0.0),
            "LeftFoot": (-6.0, 0.0, 0.0),
            "RightUpLeg": (14.0, 0.0, -5.0),
            "RightLeg": (14.0, 0.0, 0.0),
            "RightFoot": (-10.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.60, 0.22, -0.76),
            "LeftForeArm": (0.45, -0.15, -0.88),
            "RightArm": (-0.18, -0.96, -0.18),
            "RightForeArm": (-0.12, -0.94, -0.32),
        },
        (0.0, -0.04, -0.025),
    ),
    # 1.00: Smooth return to combat ready
    (1.00, READY_EULER, READY_ARMS, (0.0, 0.0, -0.02)),
]

# --- ULT: Meteor Ascension (power crouch -> mid-air skyward V-summon -> double-arm meteor slam -> regal hover) ---
# Kept Hips Z-lift sleek (+0.13 max) so camera stays close (~6.4) & sprite stays ultra-crisp, while PixiJS adds full aerial altitude!
ULT_KEYS: List[KeySpec] = [
    # 0.00: Grounded deep power gather crouch (arms drawn tight in front of chest)
    (
        0.00,
        {
            "Hips": (12.0, 0.0, 0.0),
            "Spine": (8.0, 0.0, 0.0),
            "Spine1": (8.0, 0.0, 0.0),
            "Spine2": (6.0, 0.0, 0.0),
            "Head": (-10.0, 0.0, 0.0),
            "LeftUpLeg": (-32.0, 0.0, 8.0),
            "LeftLeg": (54.0, 0.0, 0.0),
            "LeftFoot": (-18.0, 0.0, 0.0),
            "RightUpLeg": (-28.0, 0.0, -8.0),
            "RightLeg": (50.0, 0.0, 0.0),
            "RightFoot": (-18.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.32, -0.78, -0.54),
            "LeftForeArm": (-0.35, -0.88, 0.32),
            "RightArm": (-0.32, -0.78, -0.54),
            "RightForeArm": (0.35, -0.88, 0.32),
        },
        (0.0, 0.0, -0.075),
    ),
    # 0.24: Liftoff! Arms fling WIDE outward like wings of stone as he rises off the earth
    (
        0.24,
        {
            "Hips": (-4.0, 0.0, 0.0),
            "Spine": (-4.0, 0.0, 0.0),
            "Spine1": (-5.0, 0.0, 0.0),
            "Spine2": (-4.0, 0.0, 0.0),
            "Head": (-8.0, 0.0, 0.0),
            "LeftUpLeg": (-20.0, 0.0, 6.0),
            "LeftLeg": (42.0, 0.0, 0.0),
            "LeftFoot": (24.0, 0.0, 0.0),
            "RightUpLeg": (10.0, 0.0, -6.0),
            "RightLeg": (20.0, 0.0, 0.0),
            "RightFoot": (26.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.92, -0.18, 0.34),
            "LeftForeArm": (0.78, -0.30, 0.55),
            "RightArm": (-0.92, -0.18, 0.34),
            "RightForeArm": (-0.78, -0.30, 0.55),
        },
        (0.0, 0.01, 0.06),
    ),
    # 0.46: Peak Skyward Meteor Call! Floating proudly, BOTH arms raised HIGH in a dramatic celestial V!
    (
        0.46,
        {
            "Hips": (-7.0, 0.0, 0.0),
            "Spine": (-6.0, 0.0, 0.0),
            "Spine1": (-8.0, 0.0, 0.0),
            "Spine2": (-7.0, 0.0, 0.0),
            "Head": (-14.0, 0.0, 0.0),
            "LeftUpLeg": (-32.0, 0.0, 8.0),
            "LeftLeg": (56.0, 0.0, 0.0),
            "LeftFoot": (28.0, 0.0, 0.0),
            "RightUpLeg": (14.0, 0.0, -8.0),
            "RightLeg": (26.0, 0.0, 0.0),
            "RightFoot": (30.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.58, -0.22, 0.78),
            "LeftForeArm": (0.34, -0.34, 0.88),
            "RightArm": (-0.58, -0.22, 0.78),
            "RightForeArm": (-0.34, -0.34, 0.88),
        },
        (0.0, 0.025, 0.13),
    ),
    # 0.64: Explosive Double-Arm Meteor Slam! Staying airborne, BOTH arms slam fiercely forward-downward!
    (
        0.64,
        {
            "Hips": (10.0, 0.0, 0.0),
            "Spine": (8.0, 0.0, 0.0),
            "Spine1": (9.0, 0.0, 0.0),
            "Spine2": (8.0, 0.0, 0.0),
            "Head": (-16.0, 0.0, 0.0),
            "LeftUpLeg": (-26.0, 0.0, 6.0),
            "LeftLeg": (46.0, 0.0, 0.0),
            "LeftFoot": (24.0, 0.0, 0.0),
            "RightUpLeg": (18.0, 0.0, -6.0),
            "RightLeg": (28.0, 0.0, 0.0),
            "RightFoot": (28.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.28, -0.90, -0.32),
            "LeftForeArm": (0.14, -0.88, -0.45),
            "RightArm": (-0.28, -0.90, -0.32),
            "RightForeArm": (-0.14, -0.88, -0.45),
        },
        (0.0, -0.05, 0.11),
    ),
    # 0.80: Shockwave recoil hold
    (
        0.80,
        {
            "Hips": (6.0, 0.0, 0.0),
            "Spine": (4.0, 0.0, 0.0),
            "Spine1": (4.0, 0.0, 0.0),
            "Spine2": (3.0, 0.0, 0.0),
            "Head": (-10.0, 0.0, 0.0),
            "LeftUpLeg": (-24.0, 0.0, 6.0),
            "LeftLeg": (42.0, 0.0, 0.0),
            "LeftFoot": (24.0, 0.0, 0.0),
            "RightUpLeg": (12.0, 0.0, -6.0),
            "RightLeg": (22.0, 0.0, 0.0),
            "RightFoot": (26.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.48, -0.78, -0.40),
            "LeftForeArm": (0.34, -0.84, -0.42),
            "RightArm": (-0.48, -0.78, -0.40),
            "RightForeArm": (-0.34, -0.84, -0.42),
        },
        (0.0, -0.02, 0.10),
    ),
    # 1.00: Regal floating hover stance (arms poised wide-forward, legs hovering)
    (
        1.00,
        {
            "Hips": (-2.0, 0.0, 0.0),
            "Spine": (-1.0, 0.0, 0.0),
            "Spine1": (-2.0, 0.0, 0.0),
            "Spine2": (-1.0, 0.0, 0.0),
            "Head": (4.0, 0.0, 0.0),
            "LeftUpLeg": (-22.0, 0.0, 6.0),
            "LeftLeg": (38.0, 0.0, 0.0),
            "LeftFoot": (24.0, 0.0, 0.0),
            "RightUpLeg": (10.0, 0.0, -6.0),
            "RightLeg": (18.0, 0.0, 0.0),
            "RightFoot": (24.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.76, -0.46, -0.46),
            "LeftForeArm": (0.58, -0.76, -0.28),
            "RightArm": (-0.76, -0.46, -0.46),
            "RightForeArm": (-0.58, -0.76, -0.28),
        },
        (0.0, 0.0, 0.09),
    ),
]


def main() -> None:
    if not SAMAEL_GLB.exists():
        raise FileNotFoundError(f"Missing {SAMAEL_GLB}")

    retarget_clean_mixamo("idle", MODELS_DIR / "leoy" / "Idle (1).fbx", SAMAEL_DIR / "idle.glb", max_frames=72)
    retarget_clean_mixamo("walk", MODELS_DIR / "leoy" / "Walking.fbx", SAMAEL_DIR / "walk.glb")
    retarget_clean_mixamo("death", MODELS_DIR / "aleix" / "death.fbx", SAMAEL_DIR / "death.glb")

    build_choreographed_anim("attack", 36, ATTACK_KEYS, SAMAEL_DIR / "attack.glb")
    build_choreographed_anim("ult", 48, ULT_KEYS, SAMAEL_DIR / "ult.glb")

    print("\n[DONE] Samaël auto-rigged & animated with exact aim-vector attack & meteor-ascension ult.")


if __name__ == "__main__":
    main()

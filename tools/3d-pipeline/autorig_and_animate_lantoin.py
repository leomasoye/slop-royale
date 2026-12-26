#!/usr/bin/env python3
"""
Auto-rig and craft clean, graceful Sanctuary Lantern Staff animations for Lantoin
in Blender 5.3 with fixed central-only robe anti-bleed (never strips hand/sleeve weights!).

- idle  : Graceful poised sage stance holding his golden sanctuary staff upright
- walk  : Smooth robed stride carrying the magic staff cleanly forward
- attack: Sweeping magic staff cast (raise & gather emerald energy -> crisp forward lantern thrust -> graceful follow-through)
- ult   : Sanctuary Vortex invocation (lift staff high overhead with both hands -> radiant forward sweep)
- death : Clean Mixamo collapse (tagi/death.fbx)

Outputs:
  tools/3d-pipeline/models/lantoin/{idle,walk,attack,ult,death}.glb
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector


REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "tools" / "3d-pipeline" / "models"
LANTOIN_DIR = MODELS_DIR / "lantoin"
LANTOIN_GLB = LANTOIN_DIR / "lantoin.glb"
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


def clamp_robe_arm_bleed_safe(mesh_obj: bpy.types.Object, min_v: Vector, max_v: Vector) -> None:
    """Clear arm weights ONLY inside the central robe/skirt column — never touch outer sleeves or hands!"""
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

        # Central lower robe & legs only (preserve sleeves & hands on outer sides)
        if nz < 0.44 and abs(nx) < 0.175:
            for vg in all_arm_vgs:
                vg.remove([v.index])
            removed += 1
            continue

        # Narrow central torso core
        if abs(nx) < 0.10 and nz < 0.72:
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
    print(f"  [AntiBleed] Cleared arm weights on {removed} central robe/torso verts")


def autorig_lantoin() -> Tuple[bpy.types.Object, bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(LANTOIN_GLB))
    glb_objs = [o for o in (set(bpy.data.objects) - before) if o.name in bpy.context.scene.objects]
    meshes = [o for o in glb_objs if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No mesh in {LANTOIN_GLB}")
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
    clamp_robe_arm_bleed_safe(mesh_obj, m_min, m_max)
    bpy.ops.object.mode_set(mode="WEIGHT_PAINT")
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    return mesh_obj, tgt_arm


def export_glb(mesh_obj: bpy.types.Object, tgt_arm: bpy.types.Object, out_glb: Path) -> None:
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
    Dict[str, Tuple[float, float, float]],
    Dict[str, Tuple[float, float, float]],
    Tuple[float, float, float],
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
    clear_scene()
    scene = bpy.context.scene
    mesh_obj, tgt_arm = autorig_lantoin()

    scene.frame_start = 1
    scene.frame_end = n_frames

    tgt_rot_arm = tgt_arm.matrix_world.to_3x3().normalized()
    tgt_rest_w = {b.name: (tgt_rot_arm @ b.matrix_local.to_3x3()).normalized() for b in tgt_arm.data.bones}
    tgt_rest_l = {b.name: b.matrix_local.to_3x3().normalized() for b in tgt_arm.data.bones}
    tgt_rest_dir_w = {
        b.name: ((tgt_arm.matrix_world @ b.tail_local) - (tgt_arm.matrix_world @ b.head_local)).normalized()
        for b in tgt_arm.data.bones
    }
    tgt_arm_scale = max(1e-5, tgt_arm.matrix_world.to_scale().x)
    bone_order = get_bone_hierarchy_order(tgt_arm)
    tgt_hips_name = next((b.name for b in tgt_arm.data.bones if b.name.endswith("Hips")), None)

    act = bpy.data.actions.new(name=f"lantoin_{anim_name}")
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

    export_glb(mesh_obj, tgt_arm, out_glb)
    print(f"[OK] lantoin/{anim_name}.glb <- choreographed ({n_frames} frames)")


def retarget_clean_mixamo(
    anim_name: str,
    src_fbx: Path,
    out_glb: Path,
    max_frames: Optional[int] = None,
) -> None:
    clear_scene()
    scene = bpy.context.scene
    mesh_obj, tgt_arm = autorig_lantoin()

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

    act = bpy.data.actions.new(name=f"lantoin_{anim_name}")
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

    export_glb(mesh_obj, tgt_arm, out_glb)
    print(f"[OK] lantoin/{anim_name}.glb <- {src_fbx.name} ({n_frames} frames)")


# --- Choreographed Sanctuary Staff Animations for Lantoin ---

SAGE_READY_EULER: Dict[str, Tuple[float, float, float]] = {
    "Hips": (2.0, 0.0, -5.0),
    "Spine": (2.0, 0.0, 2.0),
    "Spine1": (2.0, 0.0, 2.0),
    "Spine2": (2.0, 0.0, 2.0),
    "Head": (-3.0, 0.0, 0.0),
    "LeftUpLeg": (-6.0, 0.0, 3.0),
    "LeftLeg": (10.0, 0.0, 0.0),
    "LeftFoot": (-4.0, 0.0, 0.0),
    "RightUpLeg": (5.0, 0.0, -3.0),
    "RightLeg": (8.0, 0.0, 0.0),
    "RightFoot": (-5.0, 0.0, 0.0),
}

# Right hand holds the golden lantern staff slightly forward & clear of the body
SAGE_READY_ARMS: Dict[str, Tuple[float, float, float]] = {
    "LeftArm": (0.48, -0.35, -0.80),
    "LeftForeArm": (0.28, -0.84, -0.46),
    "RightArm": (-0.52, -0.52, -0.68),
    "RightForeArm": (-0.28, -0.94, 0.18),
}

# Smooth breathing idle holding staff gracefully
IDLE_KEYS: List[KeySpec] = [
    (0.00, SAGE_READY_EULER, SAGE_READY_ARMS, (0.0, 0.0, 0.0)),
    (
        0.50,
        {
            **SAGE_READY_EULER,
            "Spine1": (-1.0, 0.0, 2.0),
            "Spine2": (-1.0, 0.0, 2.0),
            "Head": (1.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.50, -0.38, -0.78),
            "LeftForeArm": (0.26, -0.86, -0.42),
            "RightArm": (-0.54, -0.54, -0.64),
            "RightForeArm": (-0.26, -0.92, 0.28),
        },
        (0.0, 0.0, 0.012),
    ),
    (1.00, SAGE_READY_EULER, SAGE_READY_ARMS, (0.0, 0.0, 0.0)),
]

# Magic staff cast: lift lantern staff back-up to gather emerald glow -> sweep & thrust lantern forward toward target!
ATTACK_KEYS: List[KeySpec] = [
    (0.00, SAGE_READY_EULER, SAGE_READY_ARMS, (0.0, 0.0, 0.0)),
    # 0.32: Windup — torso opens slightly right, right arm lifts staff high-back gathering sanctuary light, left hand channels forward
    (
        0.32,
        {
            "Hips": (4.0, 0.0, -18.0),
            "Spine": (-3.0, 0.0, -8.0),
            "Spine1": (-5.0, 0.0, -8.0),
            "Spine2": (-4.0, 0.0, -6.0),
            "Head": (6.0, 0.0, 34.0),
            "LeftUpLeg": (-12.0, 0.0, 4.0),
            "LeftLeg": (18.0, 0.0, 0.0),
            "LeftFoot": (-6.0, 0.0, 0.0),
            "RightUpLeg": (10.0, 0.0, -5.0),
            "RightLeg": (16.0, 0.0, 0.0),
            "RightFoot": (-8.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.35, -0.90, 0.24),
            "LeftForeArm": (0.16, -0.95, 0.26),
            "RightArm": (-0.68, 0.22, 0.70),
            "RightForeArm": (-0.34, -0.22, 0.91),
        },
        (0.0, 0.025, -0.02),
    ),
    # 0.48: Release! Torso drives forward, right hand sweeps the lantern staff cleanly forward aimed at target!
    (
        0.48,
        {
            "Hips": (8.0, 0.0, 12.0),
            "Spine": (6.0, 0.0, 6.0),
            "Spine1": (6.0, 0.0, 6.0),
            "Spine2": (5.0, 0.0, 5.0),
            "Head": (-12.0, 0.0, -24.0),
            "LeftUpLeg": (-14.0, 0.0, 4.0),
            "LeftLeg": (20.0, 0.0, 0.0),
            "LeftFoot": (-6.0, 0.0, 0.0),
            "RightUpLeg": (14.0, 0.0, -5.0),
            "RightLeg": (14.0, 0.0, 0.0),
            "RightFoot": (-10.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.66, 0.34, -0.66),
            "LeftForeArm": (0.52, -0.18, -0.83),
            "RightArm": (-0.28, -0.94, 0.18),
            "RightForeArm": (-0.14, -0.97, 0.20),
        },
        (0.0, -0.04, -0.015),
    ),
    # 0.70: Graceful glowing follow-through
    (
        0.70,
        {
            "Hips": (6.0, 0.0, 8.0),
            "Spine": (4.0, 0.0, 4.0),
            "Spine1": (4.0, 0.0, 4.0),
            "Spine2": (3.0, 0.0, 3.0),
            "Head": (-8.0, 0.0, -16.0),
            "LeftUpLeg": (-10.0, 0.0, 4.0),
            "LeftLeg": (16.0, 0.0, 0.0),
            "LeftFoot": (-6.0, 0.0, 0.0),
            "RightUpLeg": (10.0, 0.0, -4.0),
            "RightLeg": (12.0, 0.0, 0.0),
            "RightFoot": (-8.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.56, -0.10, -0.82),
            "LeftForeArm": (0.36, -0.62, -0.70),
            "RightArm": (-0.36, -0.88, 0.05),
            "RightForeArm": (-0.20, -0.95, 0.22),
        },
        (0.0, -0.025, -0.01),
    ),
    (1.00, SAGE_READY_EULER, SAGE_READY_ARMS, (0.0, 0.0, 0.0)),
]

# Sanctuary Vortex Ultimate: lift lantern staff high overhead channeling golden-emerald energy -> radiant slam-sweep forward!
ULT_KEYS: List[KeySpec] = [
    (0.00, SAGE_READY_EULER, SAGE_READY_ARMS, (0.0, 0.0, 0.0)),
    # 0.38: Peak invocation — chest lifts proudly, right arm thrusts glowing lantern staff HIGH skyward, left arm rises wide!
    (
        0.38,
        {
            "Hips": (-4.0, 0.0, -10.0),
            "Spine": (-5.0, 0.0, -4.0),
            "Spine1": (-7.0, 0.0, -4.0),
            "Spine2": (-6.0, 0.0, -4.0),
            "Head": (-12.0, 0.0, 14.0),
            "LeftUpLeg": (-10.0, 0.0, 5.0),
            "LeftLeg": (14.0, 0.0, 0.0),
            "LeftFoot": (-4.0, 0.0, 0.0),
            "RightUpLeg": (8.0, 0.0, -5.0),
            "RightLeg": (12.0, 0.0, 0.0),
            "RightFoot": (-6.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.72, -0.25, 0.65),
            "LeftForeArm": (0.48, -0.35, 0.80),
            "RightArm": (-0.52, -0.24, 0.82),
            "RightForeArm": (-0.24, -0.32, 0.92),
        },
        (0.0, 0.02, 0.03),
    ),
    # 0.56: Vortex release! Sweeps staff dramatically forward-downward unleashing the giant vortex orb!
    (
        0.56,
        {
            "Hips": (10.0, 0.0, 14.0),
            "Spine": (8.0, 0.0, 8.0),
            "Spine1": (8.0, 0.0, 8.0),
            "Spine2": (6.0, 0.0, 6.0),
            "Head": (-14.0, 0.0, -24.0),
            "LeftUpLeg": (-16.0, 0.0, 5.0),
            "LeftLeg": (24.0, 0.0, 0.0),
            "LeftFoot": (-8.0, 0.0, 0.0),
            "RightUpLeg": (14.0, 0.0, -5.0),
            "RightLeg": (18.0, 0.0, 0.0),
            "RightFoot": (-10.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.42, -0.84, -0.34),
            "LeftForeArm": (0.24, -0.92, -0.30),
            "RightArm": (-0.24, -0.96, 0.14),
            "RightForeArm": (-0.12, -0.98, 0.12),
        },
        (0.0, -0.05, -0.03),
    ),
    # 0.78: Follow-through hold
    (
        0.78,
        {
            "Hips": (6.0, 0.0, 8.0),
            "Spine": (4.0, 0.0, 4.0),
            "Spine1": (4.0, 0.0, 4.0),
            "Spine2": (3.0, 0.0, 3.0),
            "Head": (-8.0, 0.0, -14.0),
            "LeftUpLeg": (-10.0, 0.0, 4.0),
            "LeftLeg": (16.0, 0.0, 0.0),
            "LeftFoot": (-6.0, 0.0, 0.0),
            "RightUpLeg": (10.0, 0.0, -4.0),
            "RightLeg": (14.0, 0.0, 0.0),
            "RightFoot": (-8.0, 0.0, 0.0),
        },
        {
            "LeftArm": (0.50, -0.55, -0.66),
            "LeftForeArm": (0.30, -0.82, -0.48),
            "RightArm": (-0.36, -0.88, 0.08),
            "RightForeArm": (-0.20, -0.94, 0.26),
        },
        (0.0, -0.025, -0.015),
    ),
    (1.00, SAGE_READY_EULER, SAGE_READY_ARMS, (0.0, 0.0, 0.0)),
]


def main() -> None:
    if not LANTOIN_GLB.exists():
        raise FileNotFoundError(f"Missing {LANTOIN_GLB}")

    build_choreographed_anim("idle", 36, IDLE_KEYS, LANTOIN_DIR / "idle.glb")
    retarget_clean_mixamo("walk", MODELS_DIR / "leoy" / "Walking.fbx", LANTOIN_DIR / "walk.glb")
    build_choreographed_anim("attack", 36, ATTACK_KEYS, LANTOIN_DIR / "attack.glb")
    build_choreographed_anim("ult", 44, ULT_KEYS, LANTOIN_DIR / "ult.glb")
    retarget_clean_mixamo("death", MODELS_DIR / "aleix" / "death.fbx", LANTOIN_DIR / "death.glb")

    print("\n[DONE] Lantoin auto-rigged & animated with Sanctuary Magic Lantern Staff poses.")


if __name__ == "__main__":
    main()

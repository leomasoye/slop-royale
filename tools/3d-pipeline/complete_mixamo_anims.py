#!/usr/bin/env python3
"""
Complete missing animations for all 5 user-rigged Mixamo characters (batys, leoy, al, saasha, eeve)
using scale-invariant world-space rest-delta quaternion retargeting inside Blender 5.3.

Never deletes or modifies the user's originally named Mixamo .fbx files.

Usage:
    blender --background --python tools/3d-pipeline/complete_mixamo_anims.py
"""

from __future__ import annotations

import math
import shutil
import sys
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector


REPO_ROOT = Path(__file__).resolve().parents[2]
MODELS_DIR = REPO_ROOT / "tools" / "3d-pipeline" / "models"


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def import_fbx(path: Path) -> Tuple[List[bpy.types.Object], bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(path), automatic_bone_orientation=True)
    new_objs = [o for o in (set(bpy.data.objects) - before) if o.name in bpy.context.scene.objects]
    arms = [o for o in new_objs if o.type == "ARMATURE"]
    if not arms:
        raise RuntimeError(f"No armature found in {path}")
    return new_objs, arms[0]


def get_action_range(arm: bpy.types.Object) -> Tuple[int, int]:
    if arm.animation_data and arm.animation_data.action:
        r = arm.animation_data.action.frame_range
        return int(math.floor(r[0])), max(int(math.floor(r[0])) + 1, int(math.ceil(r[1])))
    return 1, 30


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


def compute_armature_world_height(arm: bpy.types.Object) -> float:
    zs = []
    for b in arm.data.bones:
        zs.append((arm.matrix_world @ b.head_local).z)
        zs.append((arm.matrix_world @ b.tail_local).z)
    if not zs:
        return 1.0
    return max(0.01, max(zs) - min(zs))


def ensure_embedded_texture(target_objs: List[bpy.types.Object], char_dir: Path, char_id: str) -> None:
    """Re-bind Base Color texture from <char_id>.glb if missing or unlinked."""
    missing = []
    for obj in target_objs:
        if obj.type != "MESH" or not obj.data:
            continue
        for mat in obj.data.materials:
            if not mat or not mat.node_tree:
                continue
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            alpha_inp = bsdf.inputs.get("Alpha")
            if alpha_inp and not alpha_inp.is_linked:
                alpha_inp.default_value = 1.0
            metal_inp = bsdf.inputs.get("Metallic")
            if metal_inp and not metal_inp.is_linked:
                metal_inp.default_value = 0.0
            base_inp = bsdf.inputs.get("Base Color")
            has_tex = False
            if base_inp and base_inp.is_linked:
                src = base_inp.links[0].from_node
                if src.type == "TEX_IMAGE" and src.image is not None and src.image.size[0] > 0:
                    has_tex = True
            if not has_tex:
                missing.append((mat, bsdf))
    if not missing:
        return
    glb = char_dir / f"{char_id}.glb"
    if not glb.exists():
        return
    before_objs = set(bpy.data.objects)
    before_imgs = set(bpy.data.images)
    bpy.ops.import_scene.gltf(filepath=str(glb))
    ref_objs = [o for o in (set(bpy.data.objects) - before_objs)]
    ref_imgs = [i for i in (set(bpy.data.images) - before_imgs) if i.size[0] > 0]
    for o in ref_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)
    if not ref_imgs:
        return
    img = ref_imgs[0]
    for mat, bsdf in missing:
        tex = next((n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image is not None and n.image.size[0] > 0), None)
        if tex is None:
            tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
            tex.image = img
        base_inp = bsdf.inputs.get("Base Color")
        if base_inp:
            for lk in list(base_inp.links):
                mat.node_tree.links.remove(lk)
            mat.node_tree.links.new(tex.outputs["Color"], base_inp)


def clear_action_on_armature(arm: bpy.types.Object) -> None:
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.scale = Vector((1.0, 1.0, 1.0))


def retarget_animation(
    src_fbx: Path,
    tgt_fbx: Path,
    out_glb: Path,
    char_id: str,
    frame_range_override: Optional[Tuple[int, int]] = None,
    add_wings: bool = False,
    wing_anim_kind: str = "idle",
) -> None:
    """Retarget animation from src_fbx onto tgt_fbx's mesh+skeleton, saving as out_glb."""
    clear_scene()
    scene = bpy.context.scene

    tgt_objs, tgt_arm = import_fbx(tgt_fbx)
    src_objs, src_arm = import_fbx(src_fbx)
    ensure_embedded_texture(tgt_objs, tgt_fbx.parent, char_id)

    # Clear target's old animation so rest pose is clean
    clear_action_on_armature(tgt_arm)
    bpy.context.view_layer.update()

    # Optional wing bones for eeve
    if add_wings:
        add_eeve_wing_bones(tgt_objs, tgt_arm)

    s_start, s_end = get_action_range(src_arm)
    if frame_range_override is not None:
        s_start = max(s_start, frame_range_override[0])
        s_end = min(s_end, frame_range_override[1])
        if s_end <= s_start:
            s_start, s_end = get_action_range(src_arm)

    out_frames = list(range(s_start, s_end + 1))
    scene.frame_start = 1
    scene.frame_end = len(out_frames)

    # Measure rest world rotations and height ratio
    bpy.context.scene.frame_set(s_start)
    bpy.context.view_layer.update()

    src_h = compute_armature_world_height(src_arm)
    tgt_h = compute_armature_world_height(tgt_arm)
    height_ratio = tgt_h / max(0.01, src_h)

    src_rot_arm = src_arm.matrix_world.to_3x3().normalized()
    tgt_rot_arm = tgt_arm.matrix_world.to_3x3().normalized()

    src_rest_world: Dict[str, Matrix] = {}
    tgt_rest_world: Dict[str, Matrix] = {}
    for b in src_arm.data.bones:
        src_rest_world[b.name] = (src_rot_arm @ b.matrix_local.to_3x3()).normalized()
    for b in tgt_arm.data.bones:
        tgt_rest_world[b.name] = (tgt_rot_arm @ b.matrix_local.to_3x3()).normalized()

    bone_order = get_bone_hierarchy_order(tgt_arm)
    src_hips_name = next((b.name for b in src_arm.data.bones if b.name.endswith("Hips")), None)
    tgt_hips_name = next((b.name for b in tgt_arm.data.bones if b.name.endswith("Hips")), None)

    src_hips_rest_w = (src_arm.matrix_world @ src_arm.data.bones[src_hips_name].head_local) if src_hips_name else Vector()
    tgt_hips_rest_w = (tgt_arm.matrix_world @ tgt_arm.data.bones[tgt_hips_name].head_local) if tgt_hips_name else Vector()

    # Map bone names by suffix after ':'
    src_by_suffix = {b.name.split(":")[-1]: b.name for b in src_arm.data.bones}

    # Create fresh action on target
    act = bpy.data.actions.new(name=f"{char_id}_{out_glb.stem}")
    if not tgt_arm.animation_data:
        tgt_arm.animation_data_create()
    tgt_arm.animation_data.action = act

    prev_quats: Dict[str, Quaternion] = {}
    tgt_arm_scale = max(1e-5, tgt_arm.matrix_world.to_scale().x)

    # Pre-cache target rest pose local rotation matrices for world-space delta solve
    tgt_rest_local_3: Dict[str, Matrix] = {
        b.name: b.matrix_local.to_3x3().normalized() for b in tgt_arm.data.bones
    }

    for out_idx, src_f in enumerate(out_frames, start=1):
        scene.frame_set(src_f)
        bpy.context.view_layer.update()

        # Apply parent-before-child world-space rest-delta quaternion retargeting
        computed_world_rot: Dict[str, Matrix] = {}

        for bname in bone_order:
            pb = tgt_arm.pose.bones[bname]
            pb.rotation_mode = "QUATERNION"
            suffix = bname.split(":")[-1]

            if bname in ("WingL", "WingR") and add_wings:
                q_wing = compute_wing_flap_quat(bname, out_idx - 1, max(1, len(out_frames) - 1), wing_anim_kind)
                pb.rotation_quaternion = q_wing
                pb.keyframe_insert(data_path="rotation_quaternion", frame=out_idx)
                continue

            src_name = src_by_suffix.get(suffix)
            if src_name is None:
                # Keep rest rotation for unmapped bones (e.g. extra finger bones)
                parent = pb.parent
                if parent and parent.name in computed_world_rot:
                    parent_rest = tgt_rest_world[parent.name]
                    rel_rest = parent_rest.inverted() @ tgt_rest_world[bname]
                    computed_world_rot[bname] = computed_world_rot[parent.name] @ rel_rest
                else:
                    computed_world_rot[bname] = tgt_rest_world[bname].copy()
                continue

            src_pb = src_arm.pose.bones[src_name]
            src_pose_w = (src_rot_arm @ src_pb.matrix.to_3x3()).normalized()
            # World-space rotation delta from source rest pose
            delta_w = src_pose_w @ src_rest_world[src_name].inverted()
            desired_tgt_w = (delta_w @ tgt_rest_world[bname]).normalized()

            # Compute desired local pose rotation relative to parent's current world rotation & bone rest local matrix
            if pb.parent is not None:
                p_name = pb.parent.name
                p_pose_w = computed_world_rot.get(p_name, tgt_rest_world[p_name])
                p_rest_w = tgt_rest_world[p_name]
                # basis_rot = (p_pose_w * p_rest_w^-1 * tgt_rest_w)^-1 * desired_tgt_w
                # Equivalent in bone local frame:
                rest_rel = tgt_rest_world[bname].inverted() @ p_rest_w @ p_pose_w.inverted()
                basis_mat = (rest_rel @ desired_tgt_w).normalized()
            else:
                basis_mat = (tgt_rest_world[bname].inverted() @ desired_tgt_w).normalized()

            q = basis_mat.to_quaternion().normalized()
            if bname in prev_quats and prev_quats[bname].dot(q) < 0.0:
                q = -q
            prev_quats[bname] = q.copy()
            computed_world_rot[bname] = desired_tgt_w

            pb.rotation_quaternion = q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=out_idx)

            # Scale-invariant Hips translation
            if bname == tgt_hips_name and src_hips_name is not None:
                src_hips_pb = src_arm.pose.bones[src_hips_name]
                src_hips_w = src_arm.matrix_world @ src_hips_pb.head
                delta_hips_w = (src_hips_w - src_hips_rest_w) * height_ratio
                # Convert world translation delta into Hips bone local basis space
                tgt_hips_rest_mat = tgt_rot_arm @ tgt_rest_local_3[bname]
                local_delta = (tgt_hips_rest_mat.inverted() @ delta_hips_w) / tgt_arm_scale
                pb.location = local_delta
                pb.keyframe_insert(data_path="location", frame=out_idx)

    # Remove source objects before exporting target only
    for o in src_objs:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    # Select only target objects and export GLB
    bpy.ops.object.select_all(action="DESELECT")
    for o in tgt_objs:
        if o.name in bpy.data.objects:
            o.select_set(True)
    if tgt_arm.name in bpy.data.objects:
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
    print(f"[OK] Retargeted {src_fbx.name} -> {out_glb.relative_to(REPO_ROOT)} ({len(out_frames)} frames)")


def trim_and_export_glb(
    src_fbx: Path,
    out_glb: Path,
    char_id: str,
    start_f: int,
    end_f: int,
) -> None:
    """Trim an existing Mixamo FBX cleanly by retargeting onto itself over [start_f..end_f]."""
    retarget_animation(
        src_fbx=src_fbx,
        tgt_fbx=src_fbx,
        out_glb=out_glb,
        char_id=char_id,
        frame_range_override=(start_f, end_f),
    )


def add_eeve_wing_bones(tgt_objs: List[bpy.types.Object], tgt_arm: bpy.types.Object) -> None:
    """Add WingL and WingR bones to eeve's armature and isolate wing vertex weights from arms/spine."""
    meshes = [o for o in tgt_objs if o.type == "MESH"]
    if not meshes:
        return

    # Find Spine2 rest world position and height bounds
    spine2_name = next((b.name for b in tgt_arm.data.bones if b.name.endswith("Spine2")), None)
    if spine2_name is None:
        spine2_name = next((b.name for b in tgt_arm.data.bones if b.name.endswith("Spine1")), None)
    if spine2_name is None:
        return

    arm_mw = tgt_arm.matrix_world
    arm_mw_inv = arm_mw.inverted()

    bpy.ops.object.select_all(action="DESELECT")
    tgt_arm.select_set(True)
    bpy.context.view_layer.objects.active = tgt_arm
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = tgt_arm.data.edit_bones
    parent_eb = ebones[spine2_name]
    s_head_w = arm_mw @ parent_eb.head

    # Place symmetrical wing roots slightly behind Spine2 in local space (+Y is back when facing -Y)
    wing_l = ebones.new("WingL")
    wing_l.parent = parent_eb
    wing_l.head = arm_mw_inv @ (s_head_w + Vector((0.06, 0.08, 0.06)))
    wing_l.tail = arm_mw_inv @ (s_head_w + Vector((0.36, 0.22, 0.24)))

    wing_r = ebones.new("WingR")
    wing_r.parent = parent_eb
    wing_r.head = arm_mw_inv @ (s_head_w + Vector((-0.06, 0.08, 0.06)))
    wing_r.tail = arm_mw_inv @ (s_head_w + Vector((-0.36, 0.22, 0.24)))

    bpy.ops.object.mode_set(mode="OBJECT")

    # Measure normalized mesh bounds so wing thresholds adapt to any import scale
    for mesh_obj in meshes:
        mw = mesh_obj.matrix_world
        pts = [mw @ v.co for v in mesh_obj.data.vertices]
        if not pts:
            continue
        min_z = min(p.z for p in pts)
        max_z = max(p.z for p in pts)
        h = max(0.01, max_z - min_z)
        mid_z = (min_z + max_z) * 0.5
        mid_x = (min(p.x for p in pts) + max(p.x for p in pts)) * 0.5

        vg_wl = mesh_obj.vertex_groups.get("WingL") or mesh_obj.vertex_groups.new(name="WingL")
        vg_wr = mesh_obj.vertex_groups.get("WingR") or mesh_obj.vertex_groups.new(name="WingR")

        wl_count = 0
        wr_count = 0
        for v in mesh_obj.data.vertices:
            pw = mw @ v.co
            nx = (pw.x - mid_x) / h
            ny = pw.y / h
            nz = (pw.z - mid_z) / h
            # Wing region: behind torso (ny > 0.045), upper half (nz > 0.02), laterally outside spine
            if ny > 0.045 and nz > 0.02 and abs(nx) > 0.09:
                # Snapshot existing group memberships BEFORE mutating (Blender reallocates v.groups in C++)
                old_groups = [(g.group, g.weight) for g in v.groups]
                # Smooth ramp along depth behind torso so wing roots blend cleanly
                blend = min(1.0, max(0.0, (ny - 0.045) / 0.06))
                if nx > 0:
                    vg_wl.add([v.index], blend, "REPLACE")
                    wl_count += 1
                else:
                    vg_wr.add([v.index], blend, "REPLACE")
                    wr_count += 1
                # Subtract wing blend from other bone groups so arms/spine don't pull the wings
                for g_idx, g_w in old_groups:
                    gname = mesh_obj.vertex_groups[g_idx].name
                    if gname in ("WingL", "WingR"):
                        continue
                    new_w = g_w * (1.0 - blend)
                    if new_w < 0.001:
                        mesh_obj.vertex_groups[g_idx].remove([v.index])
                    else:
                        mesh_obj.vertex_groups[g_idx].add([v.index], new_w, "REPLACE")
        print(f"  [Wings] {mesh_obj.name}: WingL={wl_count} verts, WingR={wr_count} verts")


def compute_wing_flap_quat(bone_name: str, frame_idx: int, max_idx: int, anim_kind: str) -> Quaternion:
    t = frame_idx / max(1, max_idx)
    sign = 1.0 if bone_name == "WingL" else -1.0
    if anim_kind == "idle":
        amp = math.radians(16.0)
        angle = math.sin(t * math.pi * 2.0) * amp
    elif anim_kind == "walk":
        amp = math.radians(22.0)
        angle = math.sin(t * math.pi * 2.0) * amp
    elif anim_kind == "attack":
        amp = math.radians(22.0)
        angle = math.sin(t * math.pi * 2.0) * amp
    elif anim_kind == "ult":
        amp = math.radians(28.0)
        angle = math.sin(t * math.pi * 4.0) * amp
    elif anim_kind == "death":
        # Gradually fold wings down and back
        angle = -math.radians(38.0) * (t * t)
    else:
        angle = 0.0
    return Euler((0.0, 0.0, sign * angle), "XYZ").to_quaternion()


def copy_direct(src: Path, dst: Path) -> None:
    if not src.exists():
        raise FileNotFoundError(f"Missing source animation: {src}")
    shutil.copy2(src, dst)
    print(f"[OK] Copied {src.name} -> {dst.relative_to(REPO_ROOT)}")


def main() -> None:
    # 1. batys (5/5 complete user Mixamo animations)
    batys = MODELS_DIR / "batys"
    copy_direct(batys / "Fight Idle.fbx", batys / "idle.fbx")
    copy_direct(batys / "Run.fbx", batys / "walk.fbx")
    copy_direct(batys / "Frisbee Throw.fbx", batys / "attack.fbx")
    copy_direct(batys / "ultPray.fbx", batys / "ult.fbx")
    copy_direct(batys / "Standing Death Left 01.fbx", batys / "death.fbx")

    # 2. leoy (4/5 user + retarget antonn/ult.fbx)
    leoy = MODELS_DIR / "leoy"
    copy_direct(leoy / "Idle (1).fbx", leoy / "idle.fbx")
    copy_direct(leoy / "Walking.fbx", leoy / "walk.fbx")
    copy_direct(leoy / "attackk.fbx", leoy / "attack.fbx")
    copy_direct(leoy / "sworddeath.fbx", leoy / "death.fbx")
    retarget_animation(MODELS_DIR / "batys" / "ultPray.fbx", leoy / "Idle (1).fbx", leoy / "ult.glb", "leoy")

    # 3. al (4/5 user + retarget aleix/death.fbx)
    al = MODELS_DIR / "al"
    copy_direct(al / "Happy Idle.fbx", al / "idle.fbx")
    copy_direct(al / "Walking.fbx", al / "walk.fbx")
    copy_direct(al / "Mutant Punch.fbx", al / "attack.fbx")
    copy_direct(al / "Mutant Jumping.fbx", al / "ult.fbx")
    retarget_animation(MODELS_DIR / "aleix" / "death.fbx", al / "Happy Idle.fbx", al / "death.glb", "al")

    # 4. saasha (1/5 user Shooting Arrow.fbx + trim + retarget 3 others)
    saasha = MODELS_DIR / "saasha"
    retarget_animation(leoy / "Idle (1).fbx", saasha / "Shooting Arrow.fbx", saasha / "idle.glb", "saasha", frame_range_override=(1, 90))
    retarget_animation(batys / "Run.fbx", saasha / "Shooting Arrow.fbx", saasha / "walk.glb", "saasha")
    trim_and_export_glb(saasha / "Shooting Arrow.fbx", saasha / "attack.glb", "saasha", 24, 136)
    trim_and_export_glb(saasha / "Shooting Arrow.fbx", saasha / "ult.glb", "saasha", 18, 140)
    retarget_animation(batys / "Standing Death Left 01.fbx", saasha / "Shooting Arrow.fbx", saasha / "death.glb", "saasha")

    # 5. eeve (1/5 user Magic Heal.fbx + wing bones & procedural flap on all 5)
    eeve = MODELS_DIR / "eeve"
    tagi = MODELS_DIR / "tagi"
    retarget_animation(tagi / "idle.fbx", eeve / "Magic Heal.fbx", eeve / "idle.glb", "eeve", frame_range_override=(1, 90), add_wings=True, wing_anim_kind="idle")
    retarget_animation(tagi / "walk.fbx", eeve / "Magic Heal.fbx", eeve / "walk.glb", "eeve", add_wings=True, wing_anim_kind="walk")
    retarget_animation(eeve / "Magic Heal.fbx", eeve / "Magic Heal.fbx", eeve / "attack.glb", "eeve", add_wings=True, wing_anim_kind="attack")
    retarget_animation(tagi / "ult.fbx", eeve / "Magic Heal.fbx", eeve / "ult.glb", "eeve", add_wings=True, wing_anim_kind="ult")
    retarget_animation(tagi / "death.fbx", eeve / "Magic Heal.fbx", eeve / "death.glb", "eeve", add_wings=True, wing_anim_kind="death")

    print("\n[DONE] All 5 Mixamo-rigged characters completed (batys, leoy, al, saasha, eeve).")


if __name__ == "__main__":
    main()

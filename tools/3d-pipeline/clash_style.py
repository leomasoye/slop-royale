#!/usr/bin/env python3
"""
Clash Royale / Supercell stylized 3D-to-2D rendering module for Blender 5.3.

Opt-in via `--style clash` in render_spritesheet.py so heroes can be upgraded
one by one without affecting existing standard renders.

Provides:
  - apply_clash_chibi_proportions(): stylized toybox bone scaling (big head, chunky fists/boots, compact legs)
  - apply_clash_toon_materials(): saturated hand-painted albedo lift + 3-band cel shading + golden rim + subtle inverted-hull creases
  - sample_clash_frames(): anticipation / fast strike snap / impact settle time-warping for attack & ult
  - apply_clash_walk_bounce(): playful subtle squash & stretch on walk cycle
"""

from __future__ import annotations

import math
from typing import Dict, List

import bpy
import numpy as np


# Mixamo bone local Y is longitudinal axis; X and Z are radial/thickness axes.
CLASH_CHIBI_SCALES: Dict[str, tuple[float, float, float]] = {
    "Head": (1.46, 1.46, 1.46),
    "Neck": (1.18, 0.84, 1.18),
    "Spine1": (1.16, 0.95, 1.16),
    "Spine2": (1.16, 0.95, 1.16),
    "LeftArm": (1.15, 0.94, 1.15),
    "RightArm": (1.15, 0.94, 1.15),
    "LeftForeArm": (1.18, 0.95, 1.18),
    "RightForeArm": (1.18, 0.95, 1.18),
    "LeftHand": (1.32, 1.32, 1.32),
    "RightHand": (1.32, 1.32, 1.32),
    "LeftUpLeg": (1.15, 0.78, 1.15),
    "RightUpLeg": (1.15, 0.78, 1.15),
    "LeftLeg": (1.15, 0.80, 1.15),
    "RightLeg": (1.15, 0.80, 1.15),
    "LeftFoot": (1.24, 1.18, 1.24),
    "RightFoot": (1.24, 1.18, 1.24),
}


def _strip_scale_fcurves_from_action(action: bpy.types.Action) -> None:
    """Remove all bone scale keyframes from legacy or Blender 5.x slotted actions."""
    if action is None:
        return
    if hasattr(action, "fcurves") and action.fcurves is not None:
        for fc in list(action.fcurves):
            if "scale" in fc.data_path:
                action.fcurves.remove(fc)
    if hasattr(action, "layers"):
        for layer in action.layers:
            for strip in getattr(layer, "strips", []):
                for bag in getattr(strip, "channelbags", []):
                    fcs = getattr(bag, "fcurves", None)
                    if fcs is None:
                        continue
                    for fc in list(fcs):
                        if "scale" in fc.data_path:
                            fcs.remove(fc)


def apply_clash_chibi_proportions(armatures: List[bpy.types.Object]) -> None:
    """Apply Clash Royale toybox proportions to Mixamo armatures without losing animation playback."""
    seen_actions = set()
    for arm in armatures:
        if arm.type != "ARMATURE" or not arm.pose:
            continue

        # Purge scale fcurves on active action and any NLA actions so frame_set() keeps chibi scales
        if arm.animation_data:
            if arm.animation_data.action and arm.animation_data.action.name not in seen_actions:
                seen_actions.add(arm.animation_data.action.name)
                _strip_scale_fcurves_from_action(arm.animation_data.action)
            for track in arm.animation_data.nla_tracks:
                for strip in track.strips:
                    if strip.action and strip.action.name not in seen_actions:
                        seen_actions.add(strip.action.name)
                        _strip_scale_fcurves_from_action(strip.action)

        # Also clean any action already loaded in bpy.data.actions to be completely safe
        for act in bpy.data.actions:
            if act.name not in seen_actions:
                seen_actions.add(act.name)
                _strip_scale_fcurves_from_action(act)

        # Prevent non-uniform parent scale shear (keep fingers on FULL so they inherit Hand's uniform scale)
        for bone in arm.data.bones:
            suffix = bone.name.split(":")[-1]
            if suffix in CLASH_CHIBI_SCALES:
                try:
                    bone.inherit_scale = "NONE"
                except Exception:
                    pass

        for pb in arm.pose.bones:
            suffix = pb.name.split(":")[-1]
            if suffix in CLASH_CHIBI_SCALES:
                pb.scale = CLASH_CHIBI_SCALES[suffix]

    bpy.context.view_layer.update()


def _is_renderable_mesh(obj: bpy.types.Object) -> bool:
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


def _boost_albedo_image(src_img: bpy.types.Image, suffix: str) -> bpy.types.Image:
    """Boost saturation and lift dark midtones for a vibrant hand-painted Clash Royale look."""
    w, h = src_img.size[0], src_img.size[1]
    arr = np.empty(w * h * 4, dtype=np.float32)
    src_img.pixels.foreach_get(arr)
    rgba = arr.reshape((h, w, 4)).copy()

    rgb = np.clip(rgba[:, :, :3], 0.0, 1.0)
    alpha = rgba[:, :, 3:4]

    # Lift dark midtones gently so dark coats/uniforms keep sculpted folds and golden trim pops
    rgb = np.clip((rgb - 0.35) * 1.12 + 0.38, 0.0, 0.95)
    # Vibrance / saturation push around luminance
    lum = (0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2])[:, :, None]
    rgb = np.clip(lum + (rgb - lum) * 1.28, 0.0, 0.96)

    out_rgba = np.ascontiguousarray(np.concatenate([rgb, alpha], axis=-1), dtype=np.float32)
    new_img = bpy.data.images.new(name=f"clash_{src_img.name}_{suffix}", width=w, height=h, alpha=True)
    try:
        new_img.colorspace_settings.name = "sRGB"
    except Exception:
        pass
    new_img.pixels.foreach_set(out_rgba.ravel())
    new_img.update()
    try:
        new_img.pack()
    except Exception:
        pass
    return new_img


def _get_or_create_ink_crease_material() -> bpy.types.Material:
    mat_name = "ClashInkCrease"
    existing = bpy.data.materials.get(mat_name)
    if existing is not None:
        return existing

    mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    if hasattr(mat, "use_backface_culling_shadow"):
        mat.use_backface_culling_shadow = True

    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)

    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    mix_sh.location = (220, 0)

    lp = nt.nodes.new("ShaderNodeLightPath")
    lp.location = (-40, 220)

    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.location = (-40, 20)

    em = nt.nodes.new("ShaderNodeEmission")
    em.location = (-40, -120)
    em.inputs["Color"].default_value = (0.025, 0.014, 0.006, 1.0)
    em.inputs["Strength"].default_value = 1.0

    nt.links.new(lp.outputs["Is Camera Ray"], mix_sh.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
    nt.links.new(em.outputs["Emission"], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
    return mat


def _convert_material_to_clash_toon(mat: bpy.types.Material, idx: int) -> None:
    if not mat.node_tree:
        return
    nt = mat.node_tree

    # Find linked Base Color texture if present
    src_img = None
    base_color_val = (0.7, 0.7, 0.7, 1.0)
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is not None:
        base_inp = bsdf.inputs.get("Base Color")
        if base_inp:
            base_color_val = tuple(base_inp.default_value)
            if base_inp.is_linked:
                src_node = base_inp.links[0].from_node
                if src_node.type == "TEX_IMAGE" and src_node.image and src_node.image.size[0] > 0:
                    src_img = src_node.image

    boosted_img = _boost_albedo_image(src_img, f"{idx}") if src_img is not None else None

    nt.nodes.clear()

    # Albedo source
    if boosted_img is not None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.location = (-420, 260)
        tex_node.image = boosted_img
        albedo_socket = tex_node.outputs["Color"]
    else:
        rgb_node = nt.nodes.new("ShaderNodeRGB")
        rgb_node.location = (-420, 260)
        rgb_node.outputs[0].default_value = base_color_val
        albedo_socket = rgb_node.outputs[0]

    # Diffuse -> ShaderToRGB -> 3-tone Clash Royale ColorRamp
    diff = nt.nodes.new("ShaderNodeBsdfDiffuse")
    diff.location = (-560, -60)
    diff.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    diff.inputs["Roughness"].default_value = 0.0

    s2rgb = nt.nodes.new("ShaderNodeShaderToRGB")
    s2rgb.location = (-360, -60)

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.location = (-160, -60)
    cr = ramp.color_ramp
    cr.interpolation = "LINEAR"
    cr.elements[0].position = 0.26
    cr.elements[0].color = (0.40, 0.38, 0.56, 1.0)  # cool royal indigo-plum shadow
    cr.elements[1].position = 0.38
    cr.elements[1].color = (0.96, 0.95, 0.96, 1.0)  # crisp midtone
    e2 = cr.elements.new(0.74)
    e2.color = (0.98, 0.97, 0.96, 1.0)              # midtone hold
    e3 = cr.elements.new(0.84)
    e3.color = (1.00, 0.98, 0.92, 1.0)              # warm sunlit highlight

    # Multiply Albedo * Toon Ramp
    mul_mix = nt.nodes.new("ShaderNodeMix")
    mul_mix.location = (110, 120)
    mul_mix.data_type = "RGBA"
    mul_mix.blend_type = "MULTIPLY"
    mul_mix.inputs["Factor"].default_value = 1.0

    # Soft specular / highlight pop when ShaderToRGB > 0.78
    spec_ramp = nt.nodes.new("ShaderNodeValToRGB")
    spec_ramp.location = (-160, -280)
    scr = spec_ramp.color_ramp
    scr.interpolation = "LINEAR"
    scr.elements[0].position = 0.78
    scr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    scr.elements[1].position = 0.90
    scr.elements[1].color = (0.10, 0.09, 0.06, 1.0)

    # Golden-hour Fresnel rim
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.location = (-380, -440)
    lw.inputs["Blend"].default_value = 0.24

    rim_ramp = nt.nodes.new("ShaderNodeValToRGB")
    rim_ramp.location = (-160, -460)
    rcr = rim_ramp.color_ramp
    rcr.interpolation = "LINEAR"
    rcr.elements[0].position = 0.62
    rcr.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    rcr.elements[1].position = 0.84
    rcr.elements[1].color = (0.24, 0.22, 0.16, 1.0)

    # Add specular pop + golden rim
    add_rim = nt.nodes.new("ShaderNodeMix")
    add_rim.location = (110, -240)
    add_rim.data_type = "RGBA"
    add_rim.blend_type = "ADD"
    add_rim.inputs["Factor"].default_value = 0.85

    add_final = nt.nodes.new("ShaderNodeMix")
    add_final.location = (320, 40)
    add_final.data_type = "RGBA"
    add_final.blend_type = "ADD"
    add_final.inputs["Factor"].default_value = 1.0

    # Pure Emission output (immune to plastic specular washout)
    em_out = nt.nodes.new("ShaderNodeEmission")
    em_out.location = (520, 40)
    em_out.inputs["Strength"].default_value = 1.0

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (700, 40)

    nt.links.new(diff.outputs["BSDF"], s2rgb.inputs["Shader"])
    nt.links.new(s2rgb.outputs["Color"], ramp.inputs["Fac"])
    nt.links.new(s2rgb.outputs["Color"], spec_ramp.inputs["Fac"])
    nt.links.new(lw.outputs["Facing"], rim_ramp.inputs["Fac"])

    nt.links.new(albedo_socket, mul_mix.inputs[6])       # A
    nt.links.new(ramp.outputs["Color"], mul_mix.inputs[7])  # B

    nt.links.new(spec_ramp.outputs["Color"], add_rim.inputs[6])
    nt.links.new(rim_ramp.outputs["Color"], add_rim.inputs[7])

    nt.links.new(mul_mix.outputs[2], add_final.inputs[6])
    nt.links.new(add_rim.outputs[2], add_final.inputs[7])

    nt.links.new(add_final.outputs[2], em_out.inputs["Color"])
    nt.links.new(em_out.outputs["Emission"], out.inputs["Surface"])


def apply_clash_toon_materials(objects: List[bpy.types.Object]) -> None:
    """Convert renderable mesh materials to 3-band Clash Royale cel shading + subtle inverted-hull creases."""
    seen_mats = set()
    mat_idx = 0
    for obj in objects:
        if not _is_renderable_mesh(obj):
            continue
        for mat in obj.data.materials:
            if not mat or mat.name in seen_mats or mat.name == "ClashInkCrease":
                continue
            seen_mats.add(mat.name)
            _convert_material_to_clash_toon(mat, mat_idx)
            mat_idx += 1

    # Add subtle scale-invariant inverted-hull interior crease outline (camera rays only)
    ink_mat = _get_or_create_ink_crease_material()
    for obj in objects:
        if not _is_renderable_mesh(obj):
            continue
        verts = obj.data.vertices
        if not verts:
            continue
        zs = [v.co.z for v in verts]
        ys = [v.co.y for v in verts]
        local_h = max(0.01, max(max(zs) - min(zs), max(ys) - min(ys)))
        thickness = local_h * 0.0045

        if ink_mat.name not in [m.name for m in obj.data.materials if m]:
            obj.data.materials.append(ink_mat)
        mat_offset = len(obj.data.materials) - 1

        mod = obj.modifiers.get("ClashInkHull")
        if mod is None:
            mod = obj.modifiers.new(name="ClashInkHull", type="SOLIDIFY")
        mod.thickness = thickness
        mod.offset = 1.0
        mod.use_flip_normals = True
        mod.use_rim = False
        mod.material_offset = mat_offset


def sample_clash_frames(
    start: float,
    end: float,
    count: int,
    loop: bool,
    anim_name: str = "",
) -> List[float]:
    """Sample frames with anticipation + fast strike snap + impact settle on attack/ult."""
    if count <= 1 or end <= start:
        return [start]
    if anim_name == "idle" and (end - start) > 90.0:
        span = 54.0
        if count == 6:
            ratios = [0.0, 0.30, 0.65, 1.0, 0.65, 0.30]
        else:
            half = max(1, count // 2)
            ratios = [i / half for i in range(half)] + [
                1.0 - (i / max(1, count - half)) for i in range(count - half)
            ]
        return [start + span * r for r in ratios]

    if anim_name in ("attack", "ult") and count >= 5:
        out: List[float] = []
        for i in range(count):
            t = i / (count - 1)
            if t < 0.38:
                warped = 0.34 * ((t / 0.38) ** 0.85)
            elif t < 0.62:
                warped = 0.34 + 0.44 * ((t - 0.38) / 0.24)
            else:
                warped = 0.78 + 0.22 * (((t - 0.62) / 0.38) ** 1.35)
            out.append(start + (end - start) * max(0.0, min(1.0, warped)))
        return out

    if loop:
        return [start + (end - start) * (i / count) for i in range(count)]
    return [start + (end - start) * (i / (count - 1)) for i in range(count)]


def apply_clash_walk_bounce(
    root: bpy.types.Object,
    base_scale: float,
    frame_idx: int,
    frame_count: int,
    anim_name: str,
) -> None:
    """Apply subtle lively toybox squash & stretch during walk cycles (2 steps per cycle)."""
    if anim_name == "walk" and frame_count > 1:
        phase = (frame_idx / max(1, frame_count)) * math.pi * 4.0
        stretch = math.sin(phase) * 0.032
        sx = base_scale * (1.0 - stretch * 0.45)
        sz = base_scale * (1.0 + stretch)
        root.scale = (sx, sx, sz)
    else:
        root.scale = (base_scale, base_scale, base_scale)

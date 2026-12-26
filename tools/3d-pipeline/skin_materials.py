#!/usr/bin/env python3
"""
Procedural 3D texture & shader customization for Slop Royale skins.

Uses a fast UV-space spatial map (z_norm, y_norm, r_xy) rasterized from the mesh
triangles to recolor hair, outfit, armor, skin, runes, and glowing markings cleanly
on each character's base albedo image (1024x1024) without bleeding across parts.

Zero external dependencies beyond Blender's built-in Python + numpy.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Tuple

import bpy
import numpy as np


def _rgb_to_hsv_np(rgb: np.ndarray) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    cmax = np.maximum(np.maximum(r, g), b)
    cmin = np.minimum(np.minimum(r, g), b)
    delta = cmax - cmin

    h = np.zeros_like(cmax)
    nz = delta > 1e-5
    mr = nz & (cmax == r)
    mg = nz & (cmax == g)
    mb = nz & (cmax == b)

    h[mr] = ((g[mr] - b[mr]) / delta[mr]) % 6.0
    h[mg] = ((b[mg] - r[mg]) / delta[mg]) + 2.0
    h[mb] = ((r[mb] - g[mb]) / delta[mb]) + 4.0
    h = (h / 6.0) % 1.0

    s = np.where(cmax > 1e-5, delta / np.maximum(cmax, 1e-5), 0.0)
    v = cmax
    return h, s, v


def _smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-5, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _rasterize_uv_spatial_maps(
    objects: List[bpy.types.Object],
    res: int = 128,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Return (z_norm, y_norm, r_xy) maps of shape (res, res) in Blender bottom-to-top UV order."""
    z_sum = np.zeros((res, res), dtype=np.float32)
    y_sum = np.zeros((res, res), dtype=np.float32)
    r_sum = np.zeros((res, res), dtype=np.float32)
    w_sum = np.zeros((res, res), dtype=np.float32)

    all_z = []
    all_y = []
    all_r = []
    mesh_list = []

    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in objects:
        if obj.type != "MESH" or not obj.data or obj.hide_render or obj.hide_viewport:
            continue
        cols = list(obj.users_collection)
        if cols and all(c.name == "glTF_not_exported" for c in cols):
            continue
        if not obj.data.uv_layers:
            continue
        mesh_list.append(obj)
        mat = obj.matrix_world
        for v in obj.data.vertices:
            co = mat @ v.co
            all_z.append(co.z)
            all_y.append(co.y)
            all_r.append(math.hypot(co.x, co.y))

    if not mesh_list or not all_z:
        return (
            np.full((res, res), 0.5, dtype=np.float32),
            np.zeros((res, res), dtype=np.float32),
            np.zeros((res, res), dtype=np.float32),
        )

    z_min, z_max = min(all_z), max(all_z)
    z_span = max(1e-4, z_max - z_min)
    y_min, y_max = min(all_y), max(all_y)
    y_mid = (y_min + y_max) * 0.5
    y_half = max(1e-4, (y_max - y_min) * 0.5)
    r_max = max(1e-4, max(all_r))

    for obj in mesh_list:
        mesh = obj.data
        uv_layer = mesh.uv_layers.active.data
        mat = obj.matrix_world
        # Sample polygon centroids + vertices for fast, clean UV coverage
        for poly in mesh.polygons:
            li_list = poly.loop_indices
            if len(li_list) < 3:
                continue
            us = [float(uv_layer[li].uv.x) % 1.0 for li in li_list]
            vs = [float(uv_layer[li].uv.y) % 1.0 for li in li_list]
            ws = [mat @ mesh.vertices[mesh.loops[li].vertex_index].co for li in li_list]
            # Average centroid
            uc = sum(us) / len(us)
            vc = sum(vs) / len(vs)
            wc = sum(ws, ws[0].copy() * 0.0) / len(ws)
            zn = (wc.z - z_min) / z_span
            yn = (wc.y - y_mid) / y_half
            rn = math.hypot(wc.x, wc.y) / r_max

            px = min(res - 1, max(0, int(uc * res)))
            py = min(res - 1, max(0, int(vc * res)))
            z_sum[py, px] += zn
            y_sum[py, px] += yn
            r_sum[py, px] += rn
            w_sum[py, px] += 1.0

            # Also stamp vertices
            for u, v, w in zip(us, vs, ws):
                vx = min(res - 1, max(0, int(u * res)))
                vy = min(res - 1, max(0, int(v * res)))
                z_sum[vy, vx] += (w.z - z_min) / z_span
                y_sum[vy, vx] += (w.y - y_mid) / y_half
                r_sum[vy, vx] += math.hypot(w.x, w.y) / r_max
                w_sum[vy, vx] += 1.0

    # Iterative neighbor dilation to fill small empty UV gutters smoothly
    has = w_sum > 0
    z_map = np.where(has, z_sum / np.maximum(w_sum, 1.0), 0.5)
    y_map = np.where(has, y_sum / np.maximum(w_sum, 1.0), 0.0)
    r_map = np.where(has, r_sum / np.maximum(w_sum, 1.0), 0.3)

    for _ in range(10):
        if np.all(has):
            break
        hz = np.pad(np.where(has, z_map, 0.0), 1, mode="edge")
        hy = np.pad(np.where(has, y_map, 0.0), 1, mode="edge")
        hr = np.pad(np.where(has, r_map, 0.0), 1, mode="edge")
        hm = np.pad(has.astype(np.float32), 1, mode="constant", constant_values=0.0)

        cnt = (
            hm[:-2, 1:-1] + hm[2:, 1:-1] + hm[1:-1, :-2] + hm[1:-1, 2:]
        )
        fill = (~has) & (cnt > 0)
        z_map = np.where(fill, (hz[:-2, 1:-1] + hz[2:, 1:-1] + hz[1:-1, :-2] + hz[1:-1, 2:]) / np.maximum(cnt, 1.0), z_map)
        y_map = np.where(fill, (hy[:-2, 1:-1] + hy[2:, 1:-1] + hy[1:-1, :-2] + hy[1:-1, 2:]) / np.maximum(cnt, 1.0), y_map)
        r_map = np.where(fill, (hr[:-2, 1:-1] + hr[2:, 1:-1] + hr[1:-1, :-2] + hr[1:-1, 2:]) / np.maximum(cnt, 1.0), r_map)
        has = has | fill

    return z_map, y_map, r_map


def _upsample_nn(arr: np.ndarray, h: int, w: int) -> np.ndarray:
    sh, sw = arr.shape
    yi = np.clip((np.arange(h) * sh) // h, 0, sh - 1)
    xi = np.clip((np.arange(w) * sw) // w, 0, sw - 1)
    return arr[yi[:, None], xi[None, :]]


def _transform_skin_pixels(
    skin_id: str,
    rgba: np.ndarray,
    z_norm: np.ndarray,
    y_norm: np.ndarray,
    r_xy: np.ndarray,
) -> Tuple[np.ndarray, Optional[np.ndarray], float, Optional[float], Optional[float]]:
    """
    Return (new_rgba, emission_rgb_or_None, emission_strength, metallic_override, roughness_override).
    Input/output arrays are in Blender bottom-to-top image order.
    """
    h_img, w_img, _ = rgba.shape
    rgb = np.clip(rgba[..., :3], 0.0, 1.0).astype(np.float32)
    alpha = rgba[..., 3:4]
    h, s, v = _rgb_to_hsv_np(rgb)
    lum = (0.299 * rgb[..., 0] + 0.587 * rgb[..., 1] + 0.114 * rgb[..., 2])[..., None]

    # Warm flesh/skin detector (works across Mixamo stylized characters)
    skin_hue = (h >= 0.01) & (h <= 0.115)
    is_skin = skin_hue & (s >= 0.16) & (s <= 0.68) & (v >= 0.30)

    yy, xx = np.mgrid[0:h_img, 0:w_img].astype(np.float32)
    un = xx / max(1.0, float(w_img))
    vn = yy / max(1.0, float(h_img))

    out = rgb.copy()
    emissive: Optional[np.ndarray] = None
    em_strength = 0.0
    metallic_ov: Optional[float] = None
    roughness_ov: Optional[float] = None

    if skin_id == "aleix_dark_arc":
        # Pale gothic ashen-slate skin + obsidian hair/pants/bracers + razor-thin crimson rune tattoos
        hair_or_gear = (~is_skin) | (z_norm > 0.87)
        pale_skin = np.stack([
            lum[..., 0] * 0.66 + 0.05,
            lum[..., 0] * 0.64 + 0.05,
            lum[..., 0] * 0.72 + 0.06,
        ], axis=-1)
        out = np.where(is_skin[..., None], pale_skin, out)
        # Dark obsidian charcoal hair/boots/belt/bracers
        dark_gear = np.stack([
            rgb[..., 0] * 0.24 + 0.02,
            rgb[..., 1] * 0.22 + 0.02,
            rgb[..., 2] * 0.26 + 0.03,
        ], axis=-1)
        out = np.where(hair_or_gear[..., None], dark_gear, out)
        # Razor-thin dark crimson rune lines across upper torso/arms (no pink wash!)
        rune_zone = is_skin & (z_norm > 0.40) & (z_norm < 0.82)
        wave1 = np.sin(un * 48.0 + np.sin(vn * 24.0) * 1.8)
        wave2 = np.sin(vn * 42.0 - np.cos(un * 30.0) * 1.6)
        vein_mask = rune_zone & ((np.abs(wave1) > 0.985) | (np.abs(wave2) > 0.988))
        crimson = np.array([0.82, 0.05, 0.14], dtype=np.float32)
        out = np.where(vein_mask[..., None], crimson, out)
        emissive = np.zeros_like(out)
        emissive = np.where(vein_mask[..., None], crimson, emissive)
        em_strength = 1.15

    elif skin_id == "viktor_unhooded":
        # Rich dark slate-indigo & violet cloak + smooth chestnut-brown hair with subtle honey-blonde streaks
        head_w = _smoothstep(0.76, 0.83, z_norm)[..., None]
        face_front = (z_norm > 0.77) & (z_norm < 0.88) & (y_norm < -0.10) & (r_xy < 0.30)
        outfit = z_norm <= 0.80

        # Dark slate-violet assassin outfit with subtle purple edge tint
        slate_outfit = np.stack([
            lum[..., 0] * 0.56 + 0.06,
            lum[..., 0] * 0.50 + 0.05,
            lum[..., 0] * 0.92 + 0.12,
        ], axis=-1)
        out = np.where((outfit & (~is_skin))[..., None], slate_outfit, out)
        # Smooth chestnut brown hair on head dome with fine natural honey-blonde streaks
        chestnut = np.stack([
            0.18 + lum[..., 0] * 0.32,
            0.11 + lum[..., 0] * 0.20,
            0.06 + lum[..., 0] * 0.10,
        ], axis=-1)
        fine_streak = ((np.sin(un * 90.0 + vn * 14.0) > 0.80) & (z_norm > 0.81)).astype(np.float32)[..., None] * 0.45
        blonde_tint = np.array([0.58, 0.45, 0.24], dtype=np.float32)
        hair_col = chestnut * (1.0 - fine_streak) + blonde_tint * fine_streak
        out = out * (1.0 - head_w) + hair_col * head_w
        # Warm fair skin on face front window
        warm_face = np.stack([
            np.clip(0.62 + lum[..., 0] * 0.28, 0.0, 1.0),
            np.clip(0.45 + lum[..., 0] * 0.24, 0.0, 1.0),
            np.clip(0.35 + lum[..., 0] * 0.20, 0.0, 1.0),
        ], axis=-1)
        out = np.where(face_front[..., None], warm_face, out)
        # Slight violet emissive accent along bright trim
        trim = outfit & (s > 0.45) & (v > 0.35)
        emissive = np.where(trim[..., None], np.array([0.66, 0.33, 0.97], dtype=np.float32), 0.0)
        em_strength = 0.65

    elif skin_id == "elza_silver_frost":
        # Strictly exclude saturated ginger hair (s > 0.40) and orange/brown boots (z_norm <= 0.25) from fair skin
        fair_skin = skin_hue & (s >= 0.12) & (s <= 0.40) & (v >= 0.56) & (z_norm > 0.25)
        is_hair = (z_norm > 0.62) & (~fair_skin)
        is_dress_or_boots = (z_norm <= 0.62) & (~fair_skin)
        # Luminous platinum-silver hair (capped at 0.86 so AgX preserves sculpted strands)
        silver_hair = np.stack([
            np.clip(0.50 + lum[..., 0] * 0.36, 0.0, 0.86),
            np.clip(0.52 + lum[..., 0] * 0.37, 0.0, 0.86),
            np.clip(0.58 + lum[..., 0] * 0.38, 0.0, 0.88),
        ], axis=-1)
        # Snow-white & pearl-silver embroidered gown and boots
        silver_dress = np.stack([
            np.clip(0.36 + lum[..., 0] * 0.48, 0.0, 0.84),
            np.clip(0.39 + lum[..., 0] * 0.49, 0.0, 0.84),
            np.clip(0.46 + lum[..., 0] * 0.50, 0.0, 0.86),
        ], axis=-1)
        out = np.where(is_hair[..., None], silver_hair, out)
        out = np.where(is_dress_or_boots[..., None], silver_dress, out)
        out = np.where(fair_skin[..., None], rgb * np.array([1.03, 0.98, 0.96], dtype=np.float32), out)
        frost_trim = is_dress_or_boots & (lum[..., 0] > 0.62)
        emissive = np.where(frost_trim[..., None], np.array([0.82, 0.90, 0.98], dtype=np.float32), 0.0)
        em_strength = 0.25

    elif skin_id == "saasha_scarlet":
        # Preserve fair skin; vivid scarlet-crimson hair + obsidian-black leather outfit with crimson trim
        is_hair = (z_norm > 0.70) & (~is_skin)
        is_outfit = (z_norm <= 0.74) & (~is_skin)
        # Vivid crimson-scarlet hair
        scarlet_hair = np.stack([
            np.clip(0.42 + lum[..., 0] * 0.58, 0.0, 0.94),
            np.clip(0.03 + lum[..., 0] * 0.14, 0.0, 0.20),
            np.clip(0.05 + lum[..., 0] * 0.16, 0.0, 0.22),
        ], axis=-1)
        # Obsidian-black archer outfit with crimson straps/trim on brighter/saturated accents
        is_trim = is_outfit & ((s > 0.36) | (lum[..., 0] > 0.52))
        obsidian = np.stack([
            lum[..., 0] * 0.24 + 0.03,
            lum[..., 0] * 0.20 + 0.025,
            lum[..., 0] * 0.26 + 0.035,
        ], axis=-1)
        crimson_trim = np.stack([
            np.clip(0.45 + lum[..., 0] * 0.45, 0.0, 0.88),
            np.clip(0.04 + lum[..., 0] * 0.12, 0.0, 0.18),
            np.clip(0.07 + lum[..., 0] * 0.16, 0.0, 0.22),
        ], axis=-1)
        out = np.where(is_hair[..., None], scarlet_hair, out)
        out = np.where((is_outfit & (~is_trim))[..., None], obsidian, out)
        out = np.where(is_trim[..., None], crimson_trim, out)
        emissive = np.where(is_trim[..., None], np.array([0.85, 0.10, 0.16], dtype=np.float32), 0.0)
        em_strength = 0.28

    elif skin_id == "pauwl_abyssal_pirate":
        # Jet-black hair + rich mahogany-brown leather pirate coat + gold trim + glowing cyan chest jewel
        is_hair = (z_norm > 0.78) & (~is_skin)
        is_outfit = (z_norm <= 0.78) & (~is_skin)
        jet_hair = rgb * 0.18 + np.array([0.02, 0.02, 0.03], dtype=np.float32)
        is_gold_trim = is_outfit & (lum[..., 0] > 0.46)
        mahogany = np.stack([
            np.clip(0.14 + lum[..., 0] * 0.48, 0.0, 0.56),
            np.clip(0.07 + lum[..., 0] * 0.25, 0.0, 0.30),
            np.clip(0.03 + lum[..., 0] * 0.12, 0.0, 0.16),
        ], axis=-1)
        gold_trim = np.stack([
            np.clip(0.48 + lum[..., 0] * 0.42, 0.0, 0.90),
            np.clip(0.32 + lum[..., 0] * 0.34, 0.0, 0.68),
            np.clip(0.06 + lum[..., 0] * 0.14, 0.0, 0.22),
        ], axis=-1)
        out = np.where(is_hair[..., None], jet_hair, out)
        out = np.where((is_outfit & (~is_gold_trim))[..., None], mahogany, out)
        out = np.where(is_gold_trim[..., None], gold_trim, out)
        # Cyan glowing pirate amulet / energy accent near center chest
        jewel = (z_norm > 0.54) & (z_norm < 0.65) & (y_norm < -0.25) & (r_xy < 0.18)
        cyan = np.array([0.22, 0.78, 0.98], dtype=np.float32)
        out = np.where(jewel[..., None], cyan, out)
        emissive = np.where(jewel[..., None], cyan, 0.0)
        em_strength = 1.6

    elif skin_id == "al_homeland_bastion":
        # Faithful Paladin / Bastion look matching card-al-homeland-bastion.png:
        # Smoothly segmented (zero speckled noise!) silver-steel armor, forged-gold straps/rivets,
        # rich royal sapphire-blue surcoat & under-tunic, warm natural flesh & chestnut hair.
        # Restrict head mask strictly to the central head column (r_xy < 0.34) so raised pauldrons stay 100% silver-steel!
        head_col = 1.0 - _smoothstep(0.24, 0.34, r_xy)
        head_w = _smoothstep(0.76, 0.82, z_norm) * head_col

        # Warm flesh detector (face & muscular bare biceps) with smooth feathering
        warm_hue_w = _smoothstep(0.015, 0.035, h) * (1.0 - _smoothstep(0.095, 0.125, h))
        skin_sat_w = _smoothstep(0.24, 0.36, s) * (1.0 - _smoothstep(0.68, 0.78, s))
        skin_val_w = _smoothstep(0.32, 0.44, v)
        skin_w = np.clip(warm_hue_w * skin_sat_w * skin_val_w, 0.0, 1.0)

        # Base AL steel armor (pauldrons, gauntlets, greaves, belt buckle): low saturation cool grey
        steel_sat_w = 1.0 - _smoothstep(0.11, 0.21, s)
        steel_val_w = _smoothstep(0.18, 0.30, v)
        steel_w = np.clip(steel_sat_w * steel_val_w * (1.0 - head_w) * (1.0 - skin_w), 0.0, 1.0)

        # Leather cross-straps & belt (warm orange-brown on torso/waist) -> Forged Royal Gold trim!
        strap_hue_w = _smoothstep(0.015, 0.04, h) * (1.0 - _smoothstep(0.095, 0.12, h))
        strap_sat_w = _smoothstep(0.30, 0.44, s)
        strap_val_w = _smoothstep(0.14, 0.24, v) * (1.0 - _smoothstep(0.46, 0.58, v))
        strap_zone = _smoothstep(0.34, 0.42, z_norm) * (1.0 - _smoothstep(0.72, 0.78, z_norm))
        gold_strap_w = np.clip(strap_hue_w * strap_sat_w * strap_val_w * strap_zone * (1.0 - skin_w) * (1.0 - steel_w), 0.0, 1.0)

        # Raised bright steel studs / bevel edges -> subtle forged gold rivets
        gold_rivet_w = np.clip(steel_w * _smoothstep(0.60, 0.72, lum[..., 0]) * _smoothstep(0.42, 0.56, z_norm), 0.0, 1.0) * 0.75

        # Remaining body fabric (dark olive tunic, pants, loincloth) -> Deep Royal Sapphire Blue!
        tunic_w = np.clip((1.0 - head_w) * (1.0 - skin_w) * (1.0 - steel_w) * (1.0 - gold_strap_w), 0.0, 1.0)

        # Preserve sculpted AO/crevices via smooth contrast curve on original luminance
        l0 = lum[..., 0]
        l_steel = np.clip(np.power(np.clip(l0, 0.0, 1.0), 0.82), 0.0, 1.0)
        l_cloth = np.clip(np.power(np.clip(l0 * 1.35 + 0.06, 0.0, 1.0), 0.88), 0.0, 1.0)

        # 1. Polished Paladin Silver-Steel (bright crisp cool silver with slate-blue shadow recesses)
        paladin_silver = np.stack([
            np.clip(0.24 + l_steel * 0.62, 0.0, 0.88),
            np.clip(0.30 + l_steel * 0.62, 0.0, 0.91),
            np.clip(0.40 + l_steel * 0.58, 0.0, 0.96),
        ], axis=-1)

        # 2. Rich Royal Sapphire-Cobalt Paladin Surcoat & Trousers (deep navy shadows, vibrant cobalt midtones)
        paladin_blue = np.stack([
            np.clip(0.04 + l_cloth * 0.16, 0.0, 0.26),
            np.clip(0.14 + l_cloth * 0.34, 0.0, 0.54),
            np.clip(0.38 + l_cloth * 0.54, 0.0, 0.92),
        ], axis=-1)

        # 3. Forged Royal Gold (harness straps, belt trim & pauldron studs)
        paladin_gold = np.stack([
            np.clip(0.48 + l_cloth * 0.44, 0.0, 0.92),
            np.clip(0.34 + l_cloth * 0.34, 0.0, 0.72),
            np.clip(0.08 + l_cloth * 0.14, 0.0, 0.24),
        ], axis=-1)

        # 4. Enriched warm chestnut hair on top of head (fixes flat grey hair sheen on base AL)
        hair_mask = head_w * (1.0 - skin_w) * _smoothstep(0.80, 0.86, z_norm)
        warm_hair = np.stack([
            np.clip(0.18 + l0 * 0.36, 0.0, 0.52),
            np.clip(0.10 + l0 * 0.22, 0.0, 0.32),
            np.clip(0.05 + l0 * 0.11, 0.0, 0.17),
        ], axis=-1)

        # Compose smoothly with zero hard noisy borders
        out = rgb.copy()
        out = out * (1.0 - tunic_w[..., None]) + paladin_blue * tunic_w[..., None]
        out = out * (1.0 - steel_w[..., None]) + paladin_silver * steel_w[..., None]
        gold_total = np.clip(gold_strap_w + gold_rivet_w, 0.0, 1.0)
        out = out * (1.0 - gold_total[..., None]) + paladin_gold * gold_total[..., None]
        out = out * (1.0 - hair_mask[..., None]) + warm_hair * hair_mask[..., None]

        # Subtle luminous Hextech sky-blue Bastion emblem glow on front chest plate
        crest_w = (
            _smoothstep(0.53, 0.58, z_norm)
            * (1.0 - _smoothstep(0.64, 0.69, z_norm))
            * (1.0 - _smoothstep(-0.26, -0.14, y_norm))
            * (1.0 - _smoothstep(0.10, 0.19, r_xy))
            * (1.0 - skin_w)
        )
        crest_cyan = np.array([0.28, 0.82, 1.0], dtype=np.float32)
        out = out * (1.0 - crest_w[..., None] * 0.72) + crest_cyan * (crest_w[..., None] * 0.72)
        emissive = crest_cyan * crest_w[..., None]
        em_strength = 0.85
        metallic_ov = 0.26
        roughness_ov = 0.44

    elif skin_id == "yso_shadow_panther":
        # Sleek obsidian-black shadow panther with glowing amethyst-purple stripes & eyes
        # Detect darker fur markings from original coat OR procedural tiger-wave stripes
        dark_mark = lum[..., 0] < 0.28
        wave_stripe = np.sin(un * 44.0 + np.sin(vn * 18.0) * 1.4) > 0.82
        stripe_mask = (dark_mark & (s > 0.12)) | (wave_stripe & (z_norm > 0.18))
        # Black/deep violet-charcoal fur coat
        coat = np.stack([
            lum[..., 0] * 0.16 + 0.035,
            lum[..., 0] * 0.12 + 0.025,
            lum[..., 0] * 0.22 + 0.055,
        ], axis=-1)
        amethyst = np.array([0.72, 0.28, 0.98], dtype=np.float32)
        orchid = np.array([0.91, 0.48, 0.99], dtype=np.float32)
        stripe_col = np.where((lum > 0.16), amethyst, orchid)
        out = np.where(stripe_mask[..., None], stripe_col, coat)
        # Bright glowing eyes on front head
        eyes = (z_norm > 0.68) & (z_norm < 0.86) & (y_norm < -0.35) & (lum[..., 0] > 0.50)
        out = np.where(eyes[..., None], orchid, out)
        emissive = np.where((stripe_mask | eyes)[..., None], stripe_col, 0.0)
        em_strength = 1.65

    out_rgba = np.ascontiguousarray(
        np.concatenate([np.clip(out, 0.0, 1.0), alpha], axis=-1),
        dtype=np.float32,
    )
    return out_rgba, emissive, em_strength, metallic_ov, roughness_ov


def apply_skin_materials(objects: List[bpy.types.Object], skin_id: str) -> None:
    """Apply procedural skin retexturing & emissive accents directly to character mesh materials."""
    if not skin_id:
        return

    z_small, y_small, r_small = _rasterize_uv_spatial_maps(objects, res=128)
    seen_mats = set()

    for obj in objects:
        if obj.type != "MESH" or not obj.data or obj.hide_render or obj.hide_viewport:
            continue
        cols = list(obj.users_collection)
        if cols and all(c.name == "glTF_not_exported" for c in cols):
            continue
        for mat in obj.data.materials:
            if not mat or mat.name in seen_mats or not mat.node_tree:
                continue
            seen_mats.add(mat.name)
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            base_inp = bsdf.inputs.get("Base Color")
            if not base_inp or not base_inp.is_linked:
                continue
            tex_node = base_inp.links[0].from_node
            if tex_node.type != "TEX_IMAGE" or not tex_node.image or tex_node.image.size[0] <= 0:
                continue

            src_img = tex_node.image
            w, h = src_img.size[0], src_img.size[1]
            arr = np.empty(w * h * 4, dtype=np.float32)
            src_img.pixels.foreach_get(arr)
            rgba = arr.reshape((h, w, 4))

            z_full = _upsample_nn(z_small, h, w)
            y_full = _upsample_nn(y_small, h, w)
            r_full = _upsample_nn(r_small, h, w)

            new_rgba, emissive_rgb, em_strength, metal_ov, rough_ov = _transform_skin_pixels(
                skin_id, rgba, z_full, y_full, r_full
            )

            # Create dedicated modified albedo image (never mutate original cached image)
            new_img = bpy.data.images.new(name=f"{skin_id}_{mat.name}_albedo", width=w, height=h, alpha=True)
            try:
                new_img.colorspace_settings.name = "sRGB"
            except Exception:
                pass
            new_buf = np.ascontiguousarray(new_rgba, dtype=np.float32).ravel()
            new_img.pixels.foreach_set(new_buf)
            new_img.update()
            try:
                new_img.pack()
            except Exception:
                pass
            tex_node.image = new_img

            if emissive_rgb is not None and em_strength > 0.0:
                em_rgba = np.ascontiguousarray(
                    np.concatenate(
                        [np.clip(emissive_rgb, 0.0, 1.0), np.ones((h, w, 1), dtype=np.float32)],
                        axis=-1,
                    ),
                    dtype=np.float32,
                )
                em_img = bpy.data.images.new(name=f"{skin_id}_{mat.name}_emissive", width=w, height=h, alpha=True)
                try:
                    em_img.colorspace_settings.name = "sRGB"
                except Exception:
                    pass
                em_img.pixels.foreach_set(em_rgba.ravel())
                em_img.update()
                try:
                    em_img.pack()
                except Exception:
                    pass
                em_node = mat.node_tree.nodes.new("ShaderNodeTexImage")
                em_node.image = em_img
                em_inp = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
                if em_inp:
                    for lk in list(em_inp.links):
                        mat.node_tree.links.remove(lk)
                    mat.node_tree.links.new(em_node.outputs["Color"], em_inp)
                em_str_inp = bsdf.inputs.get("Emission Strength")
                if em_str_inp:
                    em_str_inp.default_value = em_strength

            if metal_ov is not None:
                m_inp = bsdf.inputs.get("Metallic")
                if m_inp and not m_inp.is_linked:
                    m_inp.default_value = metal_ov
            if rough_ov is not None:
                r_inp = bsdf.inputs.get("Roughness")
                if r_inp and not r_inp.is_linked:
                    r_inp.default_value = rough_ov

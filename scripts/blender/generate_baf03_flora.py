#!/usr/bin/env python3
"""
BAF-03 — Refined Vegetation Variants (Method B: bpy 4.2.23 + Geometry Nodes + Procedural PBR).

Builds on BAF-02 without replacing or modifying BAF-00 (`banana-tree/`) or BAF-02 (`baf02-benchmark/`).
Introduces reusable deterministic parameters to generate natural variety across the compound:
  - matooke-clump-a        (Hero mature fruiting Ugandan matooke clump w/ 2 suckers & full bunch)
  - matooke-clump-b        (Secondary leaning wind-swept matooke variant w/ distinct bunch & crown)
  - broadleaf-shade-a      (Spreading layered East African shade tree w/ GN foliage clusters)
  - tropical-grass-cluster (Dense varied emerald/olive grass & weed tuft cluster for edges/walls)

Outputs strictly to `assets-src/blender-prototype/baf03-compound/`.

Usage:
  LD_LIBRARY_PATH=/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu \
  PYTHONPATH=/tmp/sonko-bpy-env/site-packages \
  python3 scripts/blender/generate_baf03_flora.py
"""

from __future__ import annotations

import json
import math
import os
import random
import sys
import time
from pathlib import Path

import bpy  # type: ignore
import bmesh  # type: ignore
import numpy as np  # type: ignore
from mathutils import Euler, Matrix, Vector  # type: ignore

OUT_ROOT = Path("assets-src/blender-prototype/baf03-compound").resolve()


# ---------------------------------------------------------------------------
# Procedural PBR Helpers
# ---------------------------------------------------------------------------

def create_image_rgba(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> bpy.types.Image:
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    flipped = np.flipud(np.clip(rgba, 0.0, 1.0)).astype(np.float32).ravel()
    img.pixels.foreach_set(flipped)
    img.pack()
    return img


def height_to_normal_rgba(height: np.ndarray, strength: float = 2.4) -> np.ndarray:
    dy, dx = np.gradient(height.astype(np.float32))
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height, dtype=np.float32)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    rgba = np.ones((height.shape[0], height.shape[1], 4), dtype=np.float32)
    rgba[..., 0] = nx * inv_len * 0.5 + 0.5
    rgba[..., 1] = ny * inv_len * 0.5 + 0.5
    rgba[..., 2] = nz * inv_len * 0.5 + 0.5
    return rgba


def make_pbr_material(
    name: str,
    albedo: bpy.types.Image,
    rough_img: bpy.types.Image | None = None,
    normal_img: bpy.types.Image | None = None,
    alpha_cutout: bool = False,
    roughness_val: float = 0.68,
    normal_strength: float = 0.85,
    double_sided: bool | None = None,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = roughness_val
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = albedo
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if alpha_cutout:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        if hasattr(mat, "blend_method"):
            mat.blend_method = "CLIP"
        if hasattr(mat, "alpha_threshold"):
            mat.alpha_threshold = 0.36
        mat.use_backface_culling = False
    else:
        mat.use_backface_culling = not bool(double_sided) if double_sided is not None else True

    if rough_img is not None:
        rtex = nt.nodes.new("ShaderNodeTexImage")
        rtex.image = rough_img
        nt.links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])

    if normal_img is not None:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = normal_img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_solid_mat(
    name: str,
    rgba: tuple[float, float, float, float],
    roughness: float = 0.65,
    double_sided: bool = False,
) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = 0.0
    return mat


# ---------------------------------------------------------------------------
# Refined Ugandan Flora Textures
# ---------------------------------------------------------------------------

def create_matooke_stem_textures(size: int = 512, seed: int = 42, warmth: float = 0.0):
    """Overlapping dried-to-fresh banana pseudostem sheath wraps with organic fiber ridges."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)

    # Multi-frequency vertical fibrous bundles + faint diagonal sheath overlaps
    fiber = (
        0.5
        + 0.24 * np.sin(x * math.tau * 28.0 + 0.55 * np.sin(y * 15.0 + seed * 0.1))
        + 0.14 * np.sin(x * math.tau * 67.0 + y * 11.0)
        + 0.11 * rng.normal(0.0, 0.35, (size, size))
    )
    fiber = np.clip(fiber, 0.0, 1.0)

    # Diagonal overlapping leaf-sheath scar bands
    wrap_a = np.sin((y * 7.5 + 0.16 * np.sin(x * math.tau * 2.0 + seed * 0.4)) * math.tau)
    wrap_b = np.sin((y * 11.0 - 0.12 * np.cos(x * math.tau * 3.0)) * math.tau)
    scar_edge = np.clip(1.0 - np.abs(wrap_a) * 10.0, 0.0, 1.0) * 0.72 + np.clip(1.0 - np.abs(wrap_b) * 14.0, 0.0, 1.0) * 0.28
    scar_edge = np.clip(scar_edge, 0.0, 1.0)

    # Base corm soil staining + weathered amber-brown dry outer bark transitioning to green crown
    dry_mask = np.clip(1.02 - y * 1.92 + 0.16 * np.sin(x * math.tau * 5.0 + seed) + 0.09 * np.cos(x * math.tau * 9.0), 0.0, 1.0)
    crown_g = np.clip((y - 0.36) * 1.65, 0.0, 1.0)
    soil_ao = np.clip(y / 0.14, 0.56, 1.0)

    br = (0.28 + warmth * 0.04) * (1 - crown_g) + 0.22 * crown_g
    bg = 0.36 * (1 - crown_g) + 0.44 * crown_g
    bb = 0.14 * (1 - crown_g) + 0.11 * crown_g

    # Rich sun-dried banana fibre umber (not flat tan)
    dry_r, dry_g, dry_b = 0.29 + warmth * 0.04, 0.18, 0.10
    edg_r, edg_g, edg_b = 0.13, 0.09, 0.05

    r = br * (1 - dry_mask * 0.82) + dry_r * (dry_mask * 0.82)
    g = bg * (1 - dry_mask * 0.82) + dry_g * (dry_mask * 0.82)
    b = bb * (1 - dry_mask * 0.82) + dry_b * (dry_mask * 0.82)

    r = r * (1 - scar_edge * 0.65) + edg_r * (scar_edge * 0.65)
    g = g * (1 - scar_edge * 0.65) + edg_g * (scar_edge * 0.65)
    b = b * (1 - scar_edge * 0.65) + edg_b * (scar_edge * 0.65)

    shade = (0.76 + 0.38 * fiber) * soil_ao
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = r * shade
    rgba[..., 1] = g * shade
    rgba[..., 2] = b * shade

    rough = np.clip(0.76 + 0.15 * dry_mask + 0.08 * (1 - fiber), 0.62, 0.96)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]

    height = np.clip(fiber * 0.58 + (1 - scar_edge) * 0.42, 0.0, 1.0)
    return (
        create_image_rgba("MatookeStemAlbedo", rgba, "sRGB"),
        create_image_rgba("MatookeStemRough", r_rgba, "Non-Color"),
        create_image_rgba("MatookeStemNormal", height_to_normal_rgba(height, 14.0), "Non-Color"),
    )


def create_matooke_leaf_textures(size: int = 512, seed: int = 1, tint_shift: float = 0.0):
    """Natural matte-waxy East African banana blade with varied wind splits & sunlit edge toning."""
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = random.Random(seed)
    dist_c = np.abs(u - 0.5) * 2.0

    blade_w = np.sin(np.clip(v, 0.0, 1.0) ** 0.66 * math.pi)
    blade_w = np.clip(blade_w * 1.05, 0.0, 1.0)
    alpha = (dist_c <= blade_w).astype(np.float32)

    # Seeded asymmetric wind tears (authentic outdoor banana foliage)
    n_splits = 7 if seed % 2 == 1 else 6
    for i in range(n_splits):
        tv = 0.18 + (i / n_splits) * 0.68 + rng.uniform(-0.03, 0.03)
        side = 1.0 if (i % 2 == 0) else -1.0
        min_d = rng.uniform(0.20, 0.38)
        half_w = rng.uniform(0.011, 0.019)
        on_side = ((u - 0.5) * side) > 0
        skew_v = tv + (dist_c - 0.22) * 0.072
        band = np.abs(v - skew_v) < (half_w * (0.52 + dist_c))
        alpha = np.where(on_side & band & (dist_c > min_d), 0.0, alpha)

    vein = np.sin((v * 44.0 - dist_c * 4.5) * math.pi)
    vein_hi = np.clip((vein - 0.45) / 0.55, 0.0, 1.0)
    midrib = np.clip(1.0 - dist_c * (9.2 + v * 7.8), 0.0, 1.0)

    # Grounded natural olive-emerald (less neon/washed-out under Kampala Morning / Sunlit Courtyard)
    lr = 0.11 + tint_shift * 0.03 + 0.12 * v + 0.03 * vein_hi + 0.19 * midrib
    lg = 0.30 + tint_shift * 0.02 + 0.14 * (1.0 - dist_c * 0.32) + 0.05 * vein_hi + 0.16 * midrib
    lb = 0.06 + 0.025 * (1.0 - v) + 0.04 * midrib

    # Subtle weathered sunlit ochre leaf margin & tip dryness
    edge_y = np.clip((dist_c - blade_w + 0.15) / 0.15, 0.0, 1.0) * 0.42
    tip_y = np.clip((v - 0.78) / 0.22, 0.0, 1.0) * 0.38
    sun_t = np.clip(edge_y + tip_y, 0.0, 0.55)
    r = lr * (1 - sun_t) + 0.44 * sun_t
    g = lg * (1 - sun_t) + 0.40 * sun_t
    b = lb * (1 - sun_t) + 0.11 * sun_t

    base_ao = 0.70 + 0.30 * np.clip(v / 0.28, 0.0, 1.0)
    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 0] = r * base_ao
    rgba[..., 1] = g * base_ao
    rgba[..., 2] = b * base_ao
    rgba[..., 3] = alpha

    rough = np.clip(0.58 + 0.16 * dist_c + 0.14 * sun_t - 0.06 * midrib, 0.52, 0.86)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]

    height = np.clip(0.45 + 0.30 * midrib + 0.22 * vein_hi, 0.0, 1.0)
    return (
        create_image_rgba("MatookeLeafAlbedo", rgba, "sRGB"),
        create_image_rgba("MatookeLeafRough", r_rgba, "Non-Color"),
        create_image_rgba("MatookeLeafNormal", height_to_normal_rgba(height, 10.0), "Non-Color"),
    )


def create_bark_textures(size: int = 512, seed: int = 77):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    ridge = (
        0.5
        + 0.28 * np.sin(x * math.tau * 15.0 + 0.8 * np.sin(y * math.tau * 3.0))
        + 0.18 * np.sin(x * math.tau * 34.0 - 0.6 * np.sin(y * math.tau * 7.0))
        + 0.13 * rng.normal(0.0, 0.38, (size, size))
    )
    ridge = np.clip(ridge, 0.0, 1.0)
    moss = np.clip((0.38 - y) * 1.6, 0.0, 1.0) * np.clip(ridge - 0.4, 0.0, 1.0) * 0.55

    r = 0.17 + 0.14 * ridge
    g = 0.125 + 0.10 * ridge + 0.12 * moss
    b = 0.085 + 0.055 * ridge

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = r
    rgba[..., 1] = g
    rgba[..., 2] = b

    rough = np.clip(0.86 + 0.10 * (1 - ridge), 0.76, 0.98)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]

    return (
        create_image_rgba("BroadleafBarkAlbedo", rgba, "sRGB"),
        create_image_rgba("BroadleafBarkRough", r_rgba, "Non-Color"),
        create_image_rgba("BroadleafBarkNormal", height_to_normal_rgba(ridge, 16.0), "Non-Color"),
    )


def create_broadleaf_sprig_atlas(size: int = 512, seed: int = 2026):
    """Layered East African mango/fig sprig card with deep cool emerald shadows & warm olive tips."""
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = random.Random(seed)

    alpha = np.zeros((size, size), dtype=np.float32)
    col_r = np.full((size, size), 0.08, dtype=np.float32)
    col_g = np.full((size, size), 0.21, dtype=np.float32)
    col_b = np.full((size, size), 0.05, dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)

    stem_mask = (np.abs(u - 0.5 - 0.03 * np.sin(v * 5.0)) < 0.011) & (v > 0.04) & (v < 0.86)
    alpha = np.where(stem_mask, 1.0, alpha)
    col_r = np.where(stem_mask, 0.19, col_r)
    col_g = np.where(stem_mask, 0.14, col_g)
    col_b = np.where(stem_mask, 0.08, col_b)

    for i in range(38):
        ring_t = i / 37.0
        ang = rng.uniform(-math.pi * 0.98, math.pi * 0.98)
        dist = 0.02 + rng.uniform(0.05, 0.36) * (1.0 - 0.20 * (ring_t ** 2))
        cx = 0.5 + math.sin(ang) * dist
        cy = 0.15 + ring_t * 0.72 + rng.uniform(-0.04, 0.04)
        rot = math.atan2(cx - 0.5, cy - 0.12) + rng.uniform(-0.68, 0.68)
        length = rng.uniform(0.14, 0.24)
        width = length * rng.uniform(0.44, 0.60)
        sun = float(np.clip(0.28 + ring_t * 0.56 + rng.uniform(-0.18, 0.18), 0.10, 0.98))

        du = u - cx
        dv = v - cy
        ca, sa = math.cos(-rot), math.sin(-rot)
        lu = du * ca - dv * sa
        lv = du * sa + dv * ca
        t = lv / max(1e-4, length)
        in_len = (t >= 0.0) & (t <= 1.0)
        profile = np.sin(np.clip(t, 0.0, 1.0) ** 0.72 * math.pi) * (width * 0.5)
        in_leaf = in_len & (np.abs(lu) <= profile)

        rib = np.clip(1.0 - np.abs(lu) / (width * 0.08 + 1e-4), 0.0, 1.0)
        shade = 0.62 + 0.42 * np.clip(t, 0.0, 1.0)
        lr = (0.09 + 0.17 * sun + 0.08 * rib) * shade
        lg = (0.22 + 0.22 * sun + 0.08 * rib) * shade
        lb = (0.04 + 0.045 * sun + 0.02 * rib) * shade

        alpha = np.where(in_leaf, 1.0, alpha)
        col_r = np.where(in_leaf, lr, col_r)
        col_g = np.where(in_leaf, lg, col_g)
        col_b = np.where(in_leaf, lb, col_b)
        height = np.where(in_leaf, 0.42 + 0.35 * rib + 0.23 * np.clip(t, 0.0, 1.0), height)

    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 0] = col_r
    rgba[..., 1] = col_g
    rgba[..., 2] = col_b
    rgba[..., 3] = alpha

    rough = np.clip(0.62 + 0.16 * (1.0 - height), 0.54, 0.86)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]

    return (
        create_image_rgba("BroadleafSprigAlbedo", rgba, "sRGB"),
        create_image_rgba("BroadleafSprigRough", r_rgba, "Non-Color"),
        create_image_rgba("BroadleafSprigNormal", height_to_normal_rgba(height, 6.0), "Non-Color"),
    )


def create_grass_blade_texture(size: int = 256):
    """Rich Ugandan courtyard grass tuft texture: red-murram root base -> olive -> sunlit emerald tip."""
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    mid = np.clip(1.0 - np.abs(u - 0.5) * 3.8, 0.0, 1.0)
    veins = 0.5 + 0.5 * np.sin(u * math.tau * 9.0)

    r = 0.14 + 0.19 * (v ** 1.15) + 0.03 * mid
    g = 0.23 + 0.30 * (v ** 0.90) + 0.04 * mid + 0.025 * veins
    b = 0.06 + 0.05 * (v ** 0.95)

    # Subtle red-murram soil dust at root collar (ties tufts seamlessly into ground!)
    base_d = np.clip((0.24 - v) / 0.24, 0.0, 1.0)
    r = r * (1 - base_d * 0.65) + 0.32 * (base_d * 0.65)
    g = g * (1 - base_d * 0.65) + 0.19 * (base_d * 0.65)
    b = b * (1 - base_d * 0.65) + 0.11 * (base_d * 0.65)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = r
    rgba[..., 1] = g
    rgba[..., 2] = b

    rough = np.clip(0.66 - 0.10 * v + 0.06 * (1 - veins), 0.54, 0.84)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba("GrassBladeAlbedo", rgba, "sRGB"),
        create_image_rgba("GrassBladeRough", r_rgba, "Non-Color"),
    )


# ---------------------------------------------------------------------------
# Geometry Helpers
# ---------------------------------------------------------------------------

def add_tapered_tube(bm, uv_layer, points, radii, radial_segs=8, cap_end=True, smooth=True):
    rings = []
    n = len(points)
    prev_side = Vector((1.0, 0.0, 0.0))
    for i in range(n):
        if i == 0:
            tangent = (points[1] - points[0]).normalized()
        elif i == n - 1:
            tangent = (points[-1] - points[-2]).normalized()
        else:
            tangent = (points[i + 1] - points[i - 1]).normalized()
        if tangent.length < 1e-5:
            tangent = Vector((0.0, 0.0, 1.0))
        ref = Vector((0.0, 0.0, 1.0)) if abs(tangent.z) < 0.92 else Vector((1.0, 0.0, 0.0))
        side = tangent.cross(ref)
        side = prev_side if side.length < 1e-5 else side.normalized()
        up = side.cross(tangent).normalized()
        prev_side = side

        r = radii[i]
        ring = []
        for s in range(radial_segs):
            a = (s / radial_segs) * math.tau
            p = points[i] + (side * math.cos(a) + up * math.sin(a)) * r
            ring.append(bm.verts.new(p))
        rings.append((ring, i / max(1, n - 1)))

    for i in range(n - 1):
        r0, t0 = rings[i]
        r1, t1 = rings[i + 1]
        for s in range(radial_segs):
            sn = (s + 1) % radial_segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            u0, u1 = s / radial_segs, (s + 1) / radial_segs
            for loop, uv in zip(f.loops, [(u0, t0), (u1, t0), (u1, t1), (u0, t1)]):
                loop[uv_layer].uv = uv
            f.smooth = smooth

    if cap_end:
        f_top = bm.faces.new(rings[-1][0])
        for loop in f_top.loops:
            loop[uv_layer].uv = (0.5, 1.0)
        f_top.smooth = smooth


def add_banana_blade(bm_blade, blade_uv, bm_stalk, stalk_uv, origin, yaw, pitch_start, length, width, droop, wave_phase, len_segs, wid_segs, petiole_len, petiole_r):
    dir_xy = Vector((math.cos(yaw), math.sin(yaw), 0.0))
    side_xy = Vector((-dir_xy.y, dir_xy.x, 0.0))

    p_pts, p_rads = [], []
    for k in range(5):
        tk = k / 4.0
        dist = tk * petiole_len
        z_off = dist * math.tan(pitch_start) - droop * 0.14 * (tk ** 2)
        p_pts.append(origin + dir_xy * dist + Vector((0, 0, z_off)))
        p_rads.append(petiole_r * (1.0 - 0.34 * tk))
    add_tapered_tube(bm_stalk, stalk_uv, p_pts, p_rads, radial_segs=6, cap_end=False)

    blade_start = p_pts[-1]
    rows = []
    for il in range(len_segs + 1):
        t = il / len_segs
        dist = t * length
        z_curve = dist * math.sin(pitch_start) * (1.0 - 0.44 * t) - droop * (t ** 2.08)
        horiz = dist * math.cos(pitch_start * (1.0 - 0.36 * t))
        center = blade_start + dir_xy * horiz + Vector((0.0, 0.0, z_curve))
        row = []
        trough = (0.14 + 0.08 * (1.0 - t)) * width
        row_twist = 0.095 * math.sin(t * math.pi * 1.35 + wave_phase)
        for iw in range(wid_segs + 1):
            u = iw / wid_segs
            off = (u - 0.5) * width
            abs_u = abs(u - 0.5) * 2.0
            z_fold = trough * abs_u * (1.0 - 0.62 * abs_u) + 0.032 * math.sin(t * 7.2 + wave_phase + u * 2.6)
            p = center + side_xy * off + Vector((0.0, 0.0, z_fold + off * row_twist))
            row.append((bm_blade.verts.new(p), u, t))
        rows.append(row)

    for il in range(len_segs):
        r0, r1 = rows[il], rows[il + 1]
        for iw in range(wid_segs):
            v00, u00, t00 = r0[iw]
            v10, u10, t10 = r0[iw + 1]
            v11, u11, t11 = r1[iw + 1]
            v01, u01, t01 = r1[iw]
            f = bm_blade.faces.new((v00, v10, v11, v01))
            for loop, uv in zip(f.loops, [(u00, t00), (u10, t10), (u11, t11), (u01, t01)]):
                loop[blade_uv].uv = uv
            f.smooth = True


def build_pseudostem_with_sheaths(name, mat_stem, mat_dry, height, base_r, top_r, lean, radial_segs, height_segs, include_collars, offset_xy=(0.0, 0.0)):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    pts, rads = [], []
    ox, oy = offset_xy
    for i in range(height_segs + 1):
        t = i / height_segs
        z = t * height
        bulge = 1.0 + 0.052 * math.sin(t * math.pi * 6.5)
        r = (base_r * ((1 - t) ** 1.52) + top_r * t) * bulge
        if t < 0.09:
            r *= 1.15 - t * 1.65
        pts.append(Vector((ox + lean[0] * (t ** 1.5), oy + lean[1] * (t ** 1.5), z)))
        rads.append(r)
    add_tapered_tube(bm, uv, pts, rads, radial_segs=radial_segs, cap_end=True)

    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat_stem)
    bpy.context.collection.objects.link(obj)

    if include_collars:
        # Overlapping curved dry-leaf sheath strips hugging the stem naturally
        bm_d = bmesh.new()
        thick = 0.008
        for i in range(7):
            ang = i * 0.94 + 0.35
            t = 0.16 + i * 0.11
            z_top = t * height
            cx = ox + lean[0] * (t ** 1.5)
            cy = oy + lean[1] * (t ** 1.5)
            rb = (base_r * ((1 - t) ** 1.52) + top_r * t) + 0.004
            dx, dy = math.cos(ang), math.sin(ang)
            tx, ty = -dy, dx
            out_n = Vector((dx, dy, 0.0)) * thick
            w = 0.036 + 0.015 * (i % 2)
            h = 0.36 + 0.12 * (i % 3)
            o0 = Vector((cx + dx * rb - tx * w, cy + dy * rb - ty * w, z_top))
            o1 = Vector((cx + dx * rb + tx * w, cy + dy * rb + ty * w, z_top))
            o2 = Vector((cx + dx * (rb + 0.032) + tx * w * 0.24, cy + dy * (rb + 0.032) + ty * w * 0.24, z_top - h))
            o3 = Vector((cx + dx * (rb + 0.032) - tx * w * 0.24, cy + dy * (rb + 0.032) - ty * w * 0.24, z_top - h))
            vo = [bm_d.verts.new(p) for p in (o0, o1, o2, o3)]
            vi = [bm_d.verts.new(p - out_n) for p in (o0, o1, o2, o3)]
            bm_d.faces.new((vo[0], vo[1], vo[2], vo[3]))
            bm_d.faces.new((vi[3], vi[2], vi[1], vi[0]))
            for k in range(4):
                kn = (k + 1) % 4
                bm_d.faces.new((vo[k], vi[k], vi[kn], vo[kn]))
        bmesh.ops.recalc_face_normals(bm_d, faces=bm_d.faces)
        dm = bpy.data.meshes.new(f"{name}CollarsMesh")
        bm_d.to_mesh(dm)
        bm_d.free()
        d_obj = bpy.data.objects.new(f"{name}Collars", dm)
        d_obj.data.materials.append(mat_dry)
        bpy.context.collection.objects.link(d_obj)


def build_matooke_bunch_full(crown: Vector, mat_stalk, mat_fruit, mat_bud, hands: int, fingers: int, bunch_yaw: float):
    """Full, plump overlapping Ugandan matooke bunch curving organically out from crown."""
    bm_st = bmesh.new()
    st_uv = bm_st.loops.layers.uv.new("UVMap")
    dir_f = Vector((math.cos(bunch_yaw), math.sin(bunch_yaw), 0.0)).normalized()
    pts = [
        crown + dir_f * 0.05 + Vector((0, 0, -0.04)),
        crown + dir_f * 0.34 + Vector((0, 0, 0.16)),
        crown + dir_f * 0.56 + Vector((0, 0, -0.14)),
        crown + dir_f * 0.58 + Vector((0, 0, -0.68)),
        crown + dir_f * 0.56 + Vector((0, 0, -1.22)),
        crown + dir_f * 0.54 + Vector((0, 0, -1.56)),
    ]
    rads = [0.055, 0.046, 0.038, 0.030, 0.022, 0.016]
    add_tapered_tube(bm_st, st_uv, pts, rads, radial_segs=7, cap_end=True)
    sm = bpy.data.meshes.new("RachisStalkMesh")
    bm_st.to_mesh(sm)
    bm_st.free()
    s_obj = bpy.data.objects.new("RachisStalk", sm)
    s_obj.data.materials.append(mat_stalk)
    bpy.context.collection.objects.link(s_obj)

    bm_f = bmesh.new()
    f_uv = bm_f.loops.layers.uv.new("UVMap")
    for h_idx in range(hands):
        ht = h_idx / max(1, hands - 1)
        z_hand = crown.z - 0.28 - ht * 0.80
        hc = Vector((crown.x + dir_f.x * 0.565, crown.y + dir_f.y * 0.565, z_hand))
        yaw_base = h_idx * 0.86
        # Dense overlapping curved banana fingers tapering subtly toward lower hands
        f_len = 0.29 - ht * 0.06
        rad_thick = 0.034 - ht * 0.005
        for f_idx in range(fingers):
            a = yaw_base + (f_idx / fingers) * math.tau
            rad_dir = Vector((math.cos(a), math.sin(a), 0.0))
            fp = [
                hc + rad_dir * 0.028,
                hc + rad_dir * (0.028 + f_len * 0.44) + Vector((0, 0, -0.042)),
                hc + rad_dir * (0.028 + f_len * 0.86) + Vector((0, 0, 0.032)),
                hc + rad_dir * (0.028 + f_len) + Vector((0, 0, 0.088)),
            ]
            fr = [rad_thick * 0.72, rad_thick, rad_thick * 0.90, rad_thick * 0.36]
            add_tapered_tube(bm_f, f_uv, fp, fr, radial_segs=5, cap_end=True)

    fm = bpy.data.meshes.new("MatookeBananasMesh")
    bm_f.to_mesh(fm)
    bm_f.free()
    f_obj = bpy.data.objects.new("MatookeBananas", fm)
    f_obj.data.materials.append(mat_fruit)
    bpy.context.collection.objects.link(f_obj)

    bm_b = bmesh.new()
    b_uv = bm_b.loops.layers.uv.new("UVMap")
    bud_top = pts[-1] + Vector((0, 0, 0.04))
    b_pts = [bud_top + Vector((0, 0, -0.056 * k)) for k in range(6)]
    b_rads = [0.034, 0.072, 0.076, 0.058, 0.032, 0.008]
    add_tapered_tube(bm_b, b_uv, b_pts, b_rads, radial_segs=8, cap_end=True)
    bm_mesh = bpy.data.meshes.new("BananaFlowerBudMesh")
    bm_b.to_mesh(bm_mesh)
    bm_b.free()
    b_obj = bpy.data.objects.new("BananaFlowerBud", bm_mesh)
    b_obj.data.materials.append(mat_bud)
    bpy.context.collection.objects.link(b_obj)


# ---------------------------------------------------------------------------
# Builders (reusable deterministic seeds for compound variety)
# ---------------------------------------------------------------------------

def build_matooke_clump(cfg: dict) -> None:
    stem_alb, stem_rgh, stem_nrm = create_matooke_stem_textures(cfg["texSize"], seed=cfg["seed"], warmth=cfg["warmth"])
    leaf_alb, leaf_rgh, leaf_nrm = create_matooke_leaf_textures(cfg["texSize"], seed=cfg["seed"], tint_shift=cfg["tintShift"])

    mat_stem = make_pbr_material("MatookePseudostem", stem_alb, stem_rgh, stem_nrm, normal_strength=0.92)
    mat_leaf = make_pbr_material("MatookeLeafFoliage", leaf_alb, leaf_rgh, leaf_nrm, alpha_cutout=True, normal_strength=0.72)
    mat_stalk = make_solid_mat("MatookePetioleStalk", (0.21, 0.36, 0.11, 1.0), 0.64)
    mat_dry = make_solid_mat("MatookeDrySheath", (0.26, 0.15, 0.08, 1.0), 0.90)
    mat_fruit = make_solid_mat("MatookeGreenFruit", (0.43, 0.56, 0.14, 1.0), 0.62)
    mat_bud = make_solid_mat("MatookeFlowerHeart", (0.40, 0.08, 0.19, 1.0), 0.65)

    lean = cfg["lean"]
    h = cfg["height"]
    build_pseudostem_with_sheaths(
        "Pseudostem", mat_stem, mat_dry, height=h, base_r=cfg["baseR"], top_r=cfg["topR"],
        lean=lean, radial_segs=cfg["stemRadial"], height_segs=cfg["stemHeight"],
        include_collars=cfg["includeCollars"],
    )

    bm_blade = bmesh.new()
    blade_uv = bm_blade.loops.layers.uv.new("UVMap")
    bm_stalk = bmesh.new()
    stalk_uv = bm_stalk.loops.layers.uv.new("UVMap")

    crown = Vector((lean[0], lean[1], h - 0.12))
    rng = random.Random(cfg["seed"] * 17)
    golden = math.radians(137.5)
    for i in range(cfg["leaves"]):
        tf = i / max(1, cfg["leaves"] - 1)
        yaw = i * golden + rng.uniform(-0.18, 0.18) + cfg["yawOffset"]
        pitch = math.radians(15.0 + tf * 52.0 + rng.uniform(-4.0, 4.0))
        length = cfg["leafScale"] * (1.64 + 0.56 * math.sin(tf * math.pi * 0.9) + rng.uniform(-0.12, 0.12))
        width = cfg["leafScale"] * (0.56 + 0.16 * (1.0 - abs(tf - 0.45)) + rng.uniform(-0.04, 0.04))
        droop = (0.98 - 0.50 * tf + rng.uniform(-0.08, 0.08)) * cfg["leafScale"]
        z_off = -0.22 + tf * 0.28
        origin = crown + Vector((math.cos(yaw) * 0.07, math.sin(yaw) * 0.07, z_off))
        add_banana_blade(
            bm_blade, blade_uv, bm_stalk, stalk_uv, origin, yaw, pitch,
            length, width, droop, wave_phase=i * 0.9 + cfg["seed"],
            len_segs=cfg["leafLen"], wid_segs=cfg["leafWid"],
            petiole_len=0.38 + 0.06 * tf, petiole_r=0.036,
        )

    cigar_pts = [crown + Vector((0, 0, 0.14 + k * 0.24)) for k in range(5)]
    cigar_rads = [0.042, 0.038, 0.028, 0.018, 0.006]
    add_tapered_tube(bm_stalk, stalk_uv, cigar_pts, cigar_rads, radial_segs=6, cap_end=True)

    # Space base suckers clear of the hanging bunch
    sucker_specs = cfg["suckers"]
    for s_idx, (sx, sy, sh) in enumerate(sucker_specs):
        build_pseudostem_with_sheaths(
            f"BaseSucker{s_idx+1}", mat_stem, mat_dry, height=sh, base_r=0.086, top_r=0.042,
            lean=(sx * 0.22, sy * 0.22), radial_segs=7, height_segs=4,
            include_collars=False, offset_xy=(sx, sy),
        )
        sc = Vector((sx * 1.22, sy * 1.22, sh - 0.05))
        for j in range(4):
            jy = s_idx * 1.6 + j * math.radians(94)
            add_banana_blade(
                bm_blade, blade_uv, bm_stalk, stalk_uv, sc, jy,
                math.radians(38 + j * 10), 0.72 + 0.08 * j, 0.25, 0.18, j + s_idx,
                len_segs=5, wid_segs=2, petiole_len=0.18, petiole_r=0.016,
            )

    lm = bpy.data.meshes.new("MatookeLeavesMesh")
    bm_blade.to_mesh(lm)
    bm_blade.free()
    l_obj = bpy.data.objects.new("MatookeLeaves", lm)
    l_obj.data.materials.append(mat_leaf)
    bpy.context.collection.objects.link(l_obj)

    pm = bpy.data.meshes.new("MatookePetiolesMesh")
    bm_stalk.to_mesh(pm)
    bm_stalk.free()
    p_obj = bpy.data.objects.new("MatookePetioles", pm)
    p_obj.data.materials.append(mat_stalk)
    bpy.context.collection.objects.link(p_obj)

    if cfg["hands"] > 0:
        build_matooke_bunch_full(crown, mat_stalk, mat_fruit, mat_bud, hands=cfg["hands"], fingers=cfg["fingers"], bunch_yaw=cfg["bunchYaw"])


def build_broadleaf_shade(cfg: dict) -> None:
    bark_alb, bark_rgh, bark_nrm = create_bark_textures(cfg["texSize"], seed=cfg["seed"])
    sprig_alb, sprig_rgh, sprig_nrm = create_broadleaf_sprig_atlas(cfg["texSize"], seed=cfg["seed"] * 9)

    mat_bark = make_pbr_material("BroadleafBark", bark_alb, bark_rgh, bark_nrm, normal_strength=0.95)
    mat_foliage = make_pbr_material("BroadleafFoliage", sprig_alb, sprig_rgh, sprig_nrm, alpha_cutout=True, normal_strength=0.62)

    rng = random.Random(cfg["seed"])
    bm_wood = bmesh.new()
    wood_uv = bm_wood.loops.layers.uv.new("UVMap")

    trunk_pts = [
        Vector((0.0, 0.0, 0.0)),
        Vector((0.08, -0.05, 0.90)),
        Vector((0.16, 0.05, 1.95)),
        Vector((0.09, 0.14, 2.85)),
        Vector((0.02, 0.06, 3.60)),
    ]
    trunk_rads = [0.50, 0.32, 0.27, 0.23, 0.17]
    add_tapered_tube(bm_wood, wood_uv, trunk_pts, trunk_rads, radial_segs=cfg["trunkSegs"], cap_end=True)

    for r_idx in range(cfg["roots"]):
        ang = (r_idx / cfg["roots"]) * math.tau + rng.uniform(-0.22, 0.22)
        dx, dy = math.cos(ang), math.sin(ang)
        rp = [
            Vector((dx * 0.18, dy * 0.18, 0.78)),
            Vector((dx * 0.42, dy * 0.42, 0.28)),
            Vector((dx * 0.84, dy * 0.84, 0.04)),
            Vector((dx * 1.12, dy * 1.12, 0.0)),
        ]
        rr = [0.17, 0.13, 0.07, 0.028]
        add_tapered_tube(bm_wood, wood_uv, rp, rr, radial_segs=6, cap_end=True)

    canopy_anchors: list[Vector] = []
    fork = trunk_pts[-1]
    for b_idx in range(cfg["primaryBranches"]):
        ang = (b_idx / cfg["primaryBranches"]) * math.tau + rng.uniform(-0.26, 0.26)
        elev = rng.uniform(0.32, 0.68)
        b_len = rng.uniform(2.5, 3.35)
        b_dir = Vector((math.cos(ang) * math.cos(elev), math.sin(ang) * math.cos(elev), math.sin(elev))).normalized()
        mid = fork + b_dir * (b_len * 0.52) + Vector((0, 0, 0.24))
        tip = fork + b_dir * b_len + Vector((rng.uniform(-0.25, 0.25), rng.uniform(-0.25, 0.25), 0.14))
        add_tapered_tube(bm_wood, wood_uv, [fork + Vector((0, 0, -0.25)), mid, tip], [0.155, 0.10, 0.056], radial_segs=cfg["limbSegs"], cap_end=True)
        canopy_anchors.append(tip)

        for s_idx in range(cfg["secondaryPerBranch"]):
            sang = ang + (s_idx - (cfg["secondaryPerBranch"] - 1) * 0.5) * 0.72 + rng.uniform(-0.2, 0.2)
            selev = rng.uniform(0.14, 0.58)
            s_len = rng.uniform(1.25, 1.95)
            s_origin = mid.lerp(tip, rng.uniform(0.42, 0.98))
            s_dir = Vector((math.cos(sang) * math.cos(selev), math.sin(sang) * math.cos(selev), math.sin(selev))).normalized()
            s_mid = s_origin + s_dir * (s_len * 0.5) + Vector((0, 0, 0.16))
            s_tip = s_origin + s_dir * s_len
            add_tapered_tube(bm_wood, wood_uv, [s_origin, s_mid, s_tip], [0.062, 0.038, 0.019], radial_segs=5, cap_end=True)
            canopy_anchors.append(s_tip)
            canopy_anchors.append(s_mid + Vector((0, 0, 0.34)))

    wm = bpy.data.meshes.new("BroadleafWoodMesh")
    bm_wood.to_mesh(wm)
    bm_wood.free()
    wood_obj = bpy.data.objects.new("BroadleafTrunkBranches", wm)
    wood_obj.data.materials.append(mat_bark)
    bpy.context.collection.objects.link(wood_obj)

    bm_sprig = bmesh.new()
    suv = bm_sprig.loops.layers.uv.new("UVMap")
    s_half = 0.94
    g_rows = []
    for ir in range(3):
        tv = ir / 2.0
        row = []
        for ic in range(3):
            tu = ic / 2.0
            px = (tu - 0.5) * (s_half * 2.0)
            py = (tv - 0.5) * (s_half * 2.0)
            pz = -0.22 * ((tu - 0.5) ** 2 + (tv - 0.5) ** 2) * 4.0
            row.append((bm_sprig.verts.new((px, py, pz)), tu, tv))
        g_rows.append(row)
    for ir in range(2):
        for ic in range(2):
            v00, u00, t00 = g_rows[ir][ic]
            v10, u10, t10 = g_rows[ir][ic + 1]
            v11, u11, t11 = g_rows[ir + 1][ic + 1]
            v01, u01, t01 = g_rows[ir + 1][ic]
            f = bm_sprig.faces.new((v00, v10, v11, v01))
            for loop, uv in zip(f.loops, [(u00, t00), (u10, t10), (u11, t11), (u01, t01)]):
                loop[suv].uv = uv
            f.smooth = True
    sprig_mesh = bpy.data.meshes.new("SprigCardProtoMesh")
    bm_sprig.to_mesh(sprig_mesh)
    bm_sprig.free()
    sprig_proto = bpy.data.objects.new("SprigCardProto", sprig_mesh)
    sprig_proto.data.materials.append(mat_foliage)
    bpy.context.collection.objects.link(sprig_proto)

    pts_data = []
    for anchor in canopy_anchors:
        for _ in range(cfg["cardsPerAnchor"]):
            pts_data.append(anchor + Vector((rng.uniform(-0.92, 0.92), rng.uniform(-0.92, 0.92), rng.uniform(-0.36, 0.58))))
    pc_mesh = bpy.data.meshes.new("CanopyPointsMesh")
    pc_mesh.from_pydata([tuple(p) for p in pts_data], [], [])
    pc_obj = bpy.data.objects.new("BroadleafCanopy", pc_mesh)
    pc_obj.data.materials.append(mat_foliage)
    bpy.context.collection.objects.link(pc_obj)

    mod = pc_obj.modifiers.new(name="GN_FoliageCanopy", type="NODES")
    ng = bpy.data.node_groups.new(name="GN_BroadleafCanopy", type="GeometryNodeTree")
    mod.node_group = ng
    ng.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")

    n_in = ng.nodes.new("NodeGroupInput")
    n_out = ng.nodes.new("NodeGroupOutput")
    n_obj = ng.nodes.new("GeometryNodeObjectInfo")
    n_obj.inputs["Object"].default_value = sprig_proto
    n_rand_rot = ng.nodes.new("FunctionNodeRandomValue")
    n_rand_rot.data_type = "FLOAT_VECTOR"
    n_rand_rot.inputs["Min"].default_value = (-0.78, -0.78, 0.0)
    n_rand_rot.inputs["Max"].default_value = (0.78, 0.78, math.tau)
    n_rand_scl = ng.nodes.new("FunctionNodeRandomValue")
    n_rand_scl.data_type = "FLOAT"
    n_rand_scl.inputs["Min"].default_value = 0.76
    n_rand_scl.inputs["Max"].default_value = 1.32
    n_inst = ng.nodes.new("GeometryNodeInstanceOnPoints")
    n_real = ng.nodes.new("GeometryNodeRealizeInstances")
    n_mat = ng.nodes.new("GeometryNodeSetMaterial")
    n_mat.inputs["Material"].default_value = mat_foliage

    ng.links.new(n_in.outputs["Geometry"], n_inst.inputs["Points"])
    ng.links.new(n_obj.outputs["Geometry"], n_inst.inputs["Instance"])
    ng.links.new(n_rand_rot.outputs["Value"], n_inst.inputs["Rotation"])
    ng.links.new(n_rand_scl.outputs["Value"], n_inst.inputs["Scale"])
    ng.links.new(n_inst.outputs["Instances"], n_real.inputs["Geometry"])
    ng.links.new(n_real.outputs["Geometry"], n_mat.inputs["Geometry"])
    ng.links.new(n_mat.outputs["Geometry"], n_out.inputs["Geometry"])

    depsgraph = bpy.context.evaluated_depsgraph_get()
    ev = pc_obj.evaluated_get(depsgraph)
    realized = bpy.data.meshes.new_from_object(ev)
    realized.materials.clear()
    realized.materials.append(mat_foliage)
    pc_obj.modifiers.remove(mod)
    pc_obj.data = realized
    bpy.data.objects.remove(sprig_proto, do_unlink=True)


def build_grass_cluster(cfg: dict) -> None:
    """Dense multi-tuft arched Ugandan edge grass & wild weed cluster for compound walls/fences."""
    g_alb, g_rgh = create_grass_blade_texture(cfg["texSize"])
    mat_grass = make_pbr_material("CompoundGrassBlade", g_alb, g_rgh, alpha_cutout=False, roughness_val=0.68, double_sided=True)
    mat_herb = make_solid_mat("CompoundWeedStem", (0.14, 0.34, 0.09, 1.0), 0.68, double_sided=True)
    mat_bloom = make_solid_mat("CompoundWildFlower", (0.48, 0.28, 0.68, 1.0), 0.62, double_sided=True)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rng = random.Random(cfg["seed"])

    sub_centers = [(0.0, 0.0), (0.38, 0.14), (-0.34, 0.20), (0.12, -0.34), (-0.22, -0.26)]
    blades_per_sub = max(4, cfg["blades"] // len(sub_centers))
    for cx, cy in sub_centers:
        for bi in range(blades_per_sub):
            a = (bi / blades_per_sub) * math.tau + rng.uniform(-0.35, 0.35)
            rad = rng.uniform(0.02, 0.22)
            bx = cx + math.cos(a) * rad
            by = cy + math.sin(a) * rad
            h = rng.uniform(0.32, 0.78)
            w_base = rng.uniform(0.036, 0.060)
            arch = rng.uniform(0.22, 0.56)
            dx, dy = math.cos(a), math.sin(a)
            tx, ty = -dy, dx
            segs = cfg["bladeSegs"]
            prev_l = prev_r = None
            for s in range(segs + 1):
                t = s / segs
                w = w_base * (1.0 - t ** 1.35)
                out = arch * (t ** 1.65)
                z = h * t * (1.0 - 0.34 * (t ** 2.2))
                px, py = bx + dx * out, by + dy * out
                vl = bm.verts.new((px - tx * w, py - ty * w, z))
                vr = bm.verts.new((px + tx * w, py + ty * w, z))
                if s == segs:
                    vt = bm.verts.new((px, py, z + 0.015))
                    f = bm.faces.new((prev_l, prev_r, vt))
                    for loop, uv_c in zip(f.loops, [(0.0, (s - 1) / segs), (1.0, (s - 1) / segs), (0.5, 1.0)]):
                        loop[uv].uv = uv_c
                    f.smooth = True
                elif prev_l is not None:
                    f = bm.faces.new((prev_l, prev_r, vr, vl))
                    t0 = (s - 1) / segs
                    for loop, uv_c in zip(f.loops, [(0.0, t0), (1.0, t0), (1.0, t), (0.0, t)]):
                        loop[uv].uv = uv_c
                    f.smooth = True
                prev_l, prev_r = vl, vr

    gm = bpy.data.meshes.new("GrassClusterMesh")
    bm.to_mesh(gm)
    bm.free()
    g_obj = bpy.data.objects.new("GrassCluster", gm)
    g_obj.data.materials.append(mat_grass)
    bpy.context.collection.objects.link(g_obj)

    if cfg["blooms"] > 0:
        bm_st = bmesh.new()
        st_uv = bm_st.loops.layers.uv.new("UVMap")
        bm_fl = bmesh.new()
        for i in range(cfg["blooms"]):
            ang = (i / cfg["blooms"]) * math.tau + rng.uniform(-0.35, 0.35)
            dist = rng.uniform(0.16, 0.52)
            fz = rng.uniform(0.28, 0.48)
            fx, fy = math.cos(ang) * dist, math.sin(ang) * dist
            bx, by = fx * 0.55, fy * 0.55
            add_tapered_tube(bm_st, st_uv, [Vector((bx, by, 0.0)), Vector(((bx + fx) * 0.5, (by + fy) * 0.5, fz * 0.6)), Vector((fx, fy, fz))], [0.010, 0.007, 0.005], radial_segs=4, cap_end=False)
            center = Vector((fx, fy, fz))
            tilt = Euler((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(0, math.tau))).to_matrix()
            p_len = rng.uniform(0.052, 0.072)
            p_wid = p_len * 0.46
            for p_idx in range(5):
                pa = (p_idx / 5.0) * math.tau
                d_vec = tilt @ Vector((math.cos(pa), math.sin(pa), 0.14))
                s_vec = tilt @ Vector((-math.sin(pa), math.cos(pa), 0.0))
                f = bm_fl.faces.new((
                    bm_fl.verts.new(center),
                    bm_fl.verts.new(center + d_vec * (p_len * 0.58) - s_vec * p_wid),
                    bm_fl.verts.new(center + d_vec * p_len + tilt @ Vector((0, 0, -0.01))),
                    bm_fl.verts.new(center + d_vec * (p_len * 0.58) + s_vec * p_wid),
                ))
                f.smooth = True
        sm = bpy.data.meshes.new("GrassWeedStemsMesh")
        bm_st.to_mesh(sm)
        bm_st.free()
        s_obj = bpy.data.objects.new("GrassWeedStems", sm)
        s_obj.data.materials.append(mat_herb)
        bpy.context.collection.objects.link(s_obj)

        fm = bpy.data.meshes.new("GrassWildFlowersMesh")
        bm_fl.to_mesh(fm)
        bm_fl.free()
        f_obj = bpy.data.objects.new("GrassWildFlowers", fm)
        f_obj.data.materials.append(mat_bloom)
        bpy.context.collection.objects.link(f_obj)


# ---------------------------------------------------------------------------
# Measurement, Thumbnail & Export
# ---------------------------------------------------------------------------

def measure_stats() -> dict:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total_tris = 0
    total_verts = 0
    meshes = []
    min_pt = Vector((1e9, 1e9, 1e9))
    max_pt = Vector((-1e9, -1e9, -1e9))
    for obj in bpy.context.scene.objects:
        if obj.type != "MESH":
            continue
        ev = obj.evaluated_get(depsgraph)
        me = ev.to_mesh()
        me.calc_loop_triangles()
        tris = len(me.loop_triangles)
        verts = len(me.vertices)
        total_tris += tris
        total_verts += verts
        meshes.append({"name": obj.name, "triangles": tris, "vertices": verts})
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            min_pt.x, min_pt.y, min_pt.z = min(min_pt.x, wc.x), min(min_pt.y, wc.y), min(min_pt.z, wc.z)
            max_pt.x, max_pt.y, max_pt.z = max(max_pt.x, wc.x), max(max_pt.y, wc.y), max(max_pt.z, wc.z)
        ev.to_mesh_clear()
    return {
        "totalTriangles": total_tris,
        "totalVertices": total_verts,
        "meshCount": len(meshes),
        "meshes": meshes,
        "materialCount": len(bpy.data.materials),
        "materials": [m.name for m in bpy.data.materials],
        "blenderZUpBoundsMeters": {
            "min": [round(min_pt.x, 3), round(min_pt.y, 3), round(min_pt.z, 3)],
            "max": [round(max_pt.x, 3), round(max_pt.y, 3), round(max_pt.z, 3)],
            "height": round(max_pt.z - min_pt.z, 3),
            "width": round(max_pt.x - min_pt.x, 3),
            "depth": round(max_pt.y - min_pt.y, 3),
        },
    }


def render_thumbnail_cycles(out_png: Path, bounds_min: Vector, bounds_max: Vector, res: int = 384, samples: int = 16):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.04
    scene.cycles.sample_clamp_indirect = 2.0
    scene.cycles.sample_clamp_direct = 5.0
    scene.cycles.use_denoising = False
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Standard"

    world = bpy.data.worlds.new("ThumbWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.042, 0.046, 0.052, 1.0)
        bg.inputs["Strength"].default_value = 0.90

    center = (bounds_min + bounds_max) * 0.5
    size = bounds_max - bounds_min
    radius = max(0.32, size.length * 0.5)
    disc_r = max(0.75, max(size.x, size.y) * 0.58)
    bpy.ops.mesh.primitive_cylinder_add(radius=disc_r, depth=0.03, location=(center.x, center.y, -0.015))
    floor = bpy.context.active_object
    floor.data.materials.append(make_solid_mat("ThumbFloor", (0.046, 0.048, 0.052, 1.0), 0.96))

    cam_data = bpy.data.cameras.new("ThumbCam")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("ThumbCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = radius * 2.25
    cam_pos = center + Vector((dist * 0.72, -dist * 0.90, dist * 0.25))
    cam_obj.location = cam_pos
    cam_obj.rotation_euler = (center - cam_pos).normalized().to_track_quat("-Z", "Y").to_euler()

    def add_area(name, loc, energy, color, size_a):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size_a
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (center - loc).to_track_quat("-Z", "Y").to_euler()

    scale_e = max(14.0, radius * radius * 44.0)
    add_area("Key", center + Vector((radius * 2.2, -radius * 1.8, radius * 2.0)), scale_e, (1.0, 0.94, 0.85), radius * 2.3)
    add_area("Fill", center + Vector((-radius * 2.4, -radius * 1.2, radius * 1.0)), scale_e * 0.52, (0.78, 0.88, 1.0), radius * 2.6)
    add_area("Rim", center + Vector((-radius * 0.9, radius * 2.2, radius * 1.9)), scale_e * 0.70, (1.0, 0.90, 0.74), radius * 1.8)

    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)


def run_asset(asset_id: str, dir_name: str, display_name: str, builder, tiers: dict):
    asset_dir = OUT_ROOT / dir_name
    asset_dir.mkdir(parents=True, exist_ok=True)
    results = {}
    t_all = time.time()

    for tier_name, cfg in tiers.items():
        t0 = time.time()
        bpy.ops.wm.read_factory_settings(use_empty=True)
        builder(cfg)
        bpy.context.view_layer.update()
        stats = measure_stats()

        out_glb = asset_dir / f"{dir_name}_{tier_name}_raw.glb"
        bpy.ops.export_scene.gltf(
            filepath=str(out_glb),
            export_format="GLB",
            export_yup=True,
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_image_format="AUTO",
        )
        gen_ms = round((time.time() - t0) * 1000.0, 1)
        results[tier_name] = {
            "tier": tier_name,
            "outputPath": str(out_glb),
            "bytes": out_glb.stat().st_size,
            "kb": round(out_glb.stat().st_size / 1024.0, 1),
            "generationMs": gen_ms,
            "textureSize": cfg["texSize"],
            **stats,
        }
        print(f"[BAF-03 FLORA] {dir_name}/{tier_name}: {results[tier_name]['kb']} KB, {stats['totalTriangles']} tris, h={stats['blenderZUpBoundsMeters']['height']}m ({gen_ms} ms)")

        if tier_name == "lod0":
            render_thumbnail_cycles(asset_dir / "thumb.png", Vector(stats["blenderZUpBoundsMeters"]["min"]), Vector(stats["blenderZUpBoundsMeters"]["max"]))

    report = {
        "milestone": "BAF-03",
        "method": "Method B — bpy 4.2.23 LTS + Geometry Nodes + Procedural PBR (BAF-03 Refined)",
        "asset": asset_id,
        "displayName": display_name,
        "blenderVersion": bpy.app.version_string,
        "buildHash": bpy.app.build_hash.decode(),
        "totalRunMs": round((time.time() - t_all) * 1000.0, 1),
        "thumbnail": "thumb.png",
        "tiers": results,
    }
    (asset_dir / "generation_report.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


def main() -> int:
    OUT_ROOT.mkdir(parents=True, exist_ok=True)

    run_asset(
        "baf03_matooke_clump_a",
        "matooke-clump-a",
        "Matooke Clump A — Hero Fruiting (BAF-03)",
        build_matooke_clump,
        {
            "lod0": {
                "texSize": 512, "seed": 41, "warmth": 0.0, "tintShift": 0.0, "height": 3.25, "baseR": 0.26, "topR": 0.12,
                "lean": (0.20, -0.09), "stemRadial": 14, "stemHeight": 9, "includeCollars": True,
                "leaves": 15, "leafLen": 10, "leafWid": 4, "leafScale": 1.02, "yawOffset": 0.0,
                "hands": 7, "fingers": 8, "bunchYaw": 0.50,
                "suckers": [(-0.48, 0.22, 1.24), (-0.18, -0.46, 0.86)],
            },
            "lod1": {
                "texSize": 256, "seed": 41, "warmth": 0.0, "tintShift": 0.0, "height": 3.25, "baseR": 0.26, "topR": 0.12,
                "lean": (0.20, -0.09), "stemRadial": 8, "stemHeight": 5, "includeCollars": False,
                "leaves": 9, "leafLen": 6, "leafWid": 2, "leafScale": 1.02, "yawOffset": 0.0,
                "hands": 4, "fingers": 5, "bunchYaw": 0.50, "suckers": [],
            },
        },
    )

    run_asset(
        "baf03_matooke_clump_b",
        "matooke-clump-b",
        "Matooke Clump B — Wind-Swept Variant (BAF-03)",
        build_matooke_clump,
        {
            "lod0": {
                "texSize": 512, "seed": 88, "warmth": 0.6, "tintShift": 0.6, "height": 2.75, "baseR": 0.22, "topR": 0.10,
                "lean": (-0.24, 0.16), "stemRadial": 12, "stemHeight": 8, "includeCollars": True,
                "leaves": 12, "leafLen": 9, "leafWid": 3, "leafScale": 0.88, "yawOffset": 0.95,
                "hands": 5, "fingers": 7, "bunchYaw": 2.15,
                "suckers": [(0.44, -0.26, 1.48)],
            },
            "lod1": {
                "texSize": 256, "seed": 88, "warmth": 0.6, "tintShift": 0.6, "height": 2.75, "baseR": 0.22, "topR": 0.10,
                "lean": (-0.24, 0.16), "stemRadial": 8, "stemHeight": 5, "includeCollars": False,
                "leaves": 8, "leafLen": 5, "leafWid": 2, "leafScale": 0.88, "yawOffset": 0.95,
                "hands": 3, "fingers": 5, "bunchYaw": 2.15, "suckers": [],
            },
        },
    )

    run_asset(
        "baf03_broadleaf_shade_a",
        "broadleaf-shade-a",
        "Broadleaf Shade Tree (BAF-03)",
        build_broadleaf_shade,
        {
            "lod0": {"texSize": 512, "seed": 707, "trunkSegs": 10, "limbSegs": 6, "roots": 5, "primaryBranches": 5, "secondaryPerBranch": 3, "cardsPerAnchor": 5},
            "lod1": {"texSize": 256, "seed": 707, "trunkSegs": 7, "limbSegs": 5, "roots": 4, "primaryBranches": 4, "secondaryPerBranch": 2, "cardsPerAnchor": 3},
        },
    )

    run_asset(
        "baf03_tropical_grass_cluster",
        "tropical-grass-cluster",
        "Compound Grass & Weed Cluster (BAF-03)",
        build_grass_cluster,
        {
            "lod0": {"texSize": 256, "seed": 913, "blades": 80, "bladeSegs": 4, "blooms": 7},
            "lod1": {"texSize": 128, "seed": 913, "blades": 35, "bladeSegs": 3, "blooms": 0},
        },
    )

    return 0


if __name__ == "__main__":
    code = main()
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(code)

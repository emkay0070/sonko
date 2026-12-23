#!/usr/bin/env python3
"""
BAF-00 — Experimental Stylized Ugandan Banana Tree (`matooke`) Generator.

Isolated build-time prototype using headless Blender Python (`bpy 4.2.23 LTS`).
Produces TWO clean, game-ready LOD tiers exported as glTF 2.0 binary (`.glb`)
with embedded procedural PBR textures (albedo + roughness + cutout leaf alpha)
outside `public/` and `dist/`:

  assets-src/blender-prototype/banana-tree/
    - banana_tree_lod0_raw.glb  (Hero / near courtyard LOD0)
    - banana_tree_lod1_raw.glb  (Mid / far courtyard LOD1)
    - generation_report.json    (Exact counts, timings, bounds, textures)

Zero runtime Blender dependency; zero modification to existing SONKO assets.

Usage:
  LD_LIBRARY_PATH=/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu \\
  PYTHONPATH=/tmp/sonko-bpy-env/site-packages \\
  python3 scripts/blender/generate_banana_tree.py
"""

from __future__ import annotations

import json
import math
import os
import random
import time
from pathlib import Path

import bpy  # type: ignore
import bmesh  # type: ignore
import numpy as np  # type: ignore
from mathutils import Euler, Matrix, Vector  # type: ignore

OUT_DIR = Path("assets-src/blender-prototype/banana-tree").resolve()


# ---------------------------------------------------------------------------
# Procedural PBR Textures (deterministic NumPy -> packed Blender Images)
# ---------------------------------------------------------------------------

def create_image_from_rgba(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> bpy.types.Image:
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    # Blender expects bottom-up flattened float32 RGBA
    flipped = np.flipud(rgba).astype(np.float32).ravel()
    img.pixels.foreach_set(flipped)
    img.pack()
    return img


def generate_stem_textures(size: int = 512) -> tuple[bpy.types.Image, bpy.types.Image]:
    """Layered green-tan fibrous pseudostem sheaths with dried lower-collar streaks."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(42)

    # Vertical fiber ridges
    fiber = (
        0.5
        + 0.25 * np.sin(x * 2 * math.pi * 22.0 + 0.4 * np.sin(y * 14.0))
        + 0.15 * np.sin(x * 2 * math.pi * 53.0 + y * 6.0)
        + 0.10 * rng.normal(0, 0.35, (size, size))
    )
    fiber = np.clip(fiber, 0.0, 1.0)

    # Overlapping diagonal sheath band transitions
    sheath = 0.5 + 0.5 * np.sin((y * 5.2 + 0.14 * np.sin(x * 2 * math.pi * 2.0)) * 2 * math.pi)
    sheath_edge = np.clip(1.0 - np.abs(sheath - 0.5) * 14.0, 0.0, 1.0)

    # Lower corm soil/dried-brown gradient (y=0 base -> y=1 crown)
    dry_mask = np.clip(1.0 - y * 2.6 + 0.12 * np.sin(x * 2 * math.pi * 5.0), 0.0, 1.0)
    crown_green = np.clip((y - 0.35) * 1.65, 0.0, 1.0)

    # Base olive-green pseudostem -> warm weathered tan -> dark earthy brown at base
    base_r = 0.30 * (1 - crown_green) + 0.24 * crown_green
    base_g = 0.40 * (1 - crown_green) + 0.46 * crown_green
    base_b = 0.17 * (1 - crown_green) + 0.15 * crown_green

    dry_r, dry_g, dry_b = 0.29, 0.20, 0.12
    edge_r, edge_g, edge_b = 0.19, 0.15, 0.09

    r = base_r * (1 - dry_mask * 0.82) + dry_r * (dry_mask * 0.82)
    g = base_g * (1 - dry_mask * 0.82) + dry_g * (dry_mask * 0.82)
    b = base_b * (1 - dry_mask * 0.82) + dry_b * (dry_mask * 0.82)

    r = r * (1 - sheath_edge * 0.55) + edge_r * (sheath_edge * 0.55)
    g = g * (1 - sheath_edge * 0.55) + edge_g * (sheath_edge * 0.55)
    b = b * (1 - sheath_edge * 0.55) + edge_b * (sheath_edge * 0.55)

    shade = 0.82 + 0.32 * fiber
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = np.clip(r * shade, 0.0, 1.0)
    rgba[..., 1] = np.clip(g * shade, 0.0, 1.0)
    rgba[..., 2] = np.clip(b * shade, 0.0, 1.0)

    rough = np.clip(0.76 + 0.14 * dry_mask + 0.10 * (1 - fiber), 0.58, 0.96)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., 0] = rough
    r_rgba[..., 1] = rough
    r_rgba[..., 2] = rough

    return (
        create_image_from_rgba("BananaStemAlbedo", rgba, "sRGB"),
        create_image_from_rgba("BananaStemRoughness", r_rgba, "Non-Color"),
    )


def generate_leaf_textures(size: int = 512) -> tuple[bpy.types.Image, bpy.types.Image]:
    """Rich stylized Ugandan banana leaf with central midrib, lateral veins, and natural wind splits."""
    # v = 0 (petiole base) -> 1 (leaf tip), u = 0..1 across width (0.5 = midrib)
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    dist_c = np.abs(u - 0.5) * 2.0  # 0 at midrib, 1 at edge

    # Crisp botanical banana-leaf blade outline
    blade_width = np.sin(np.clip(v, 0.0, 1.0) ** 0.72 * math.pi)
    blade_width = np.clip(blade_width * 1.06, 0.0, 1.0)

    # Subtle authentic longitudinal wind-split notches (keep outer silhouette graceful)
    alpha = (dist_c <= blade_width).astype(np.float32)
    tear_positions = [0.28, 0.44, 0.61, 0.76]
    for idx, tv in enumerate(tear_positions):
        side = 1.0 if idx % 2 == 0 else -1.0
        on_side = ((u - 0.5) * side) > 0
        skew_v = tv + (dist_c - 0.25) * 0.055
        band = np.abs(v - skew_v) < (0.010 + 0.010 * dist_c)
        deep_enough = dist_c > (0.34 if idx % 2 == 0 else 0.42)
        alpha = np.where(on_side & band & deep_enough, 0.0, alpha)

    # Parallel pinnate lateral veins curving gently toward tip
    vein_wave = np.sin((v * 34.0 - dist_c * 3.8) * math.pi)
    vein_line = np.clip((vein_wave - 0.62) / 0.38, 0.0, 1.0)
    midrib = np.clip(1.0 - dist_c * (10.0 + v * 6.0), 0.0, 1.0)

    # Color palette: deep lush Ugandan emerald -> warm sunlit lime -> weathered amber tips/tears
    leaf_r = 0.14 + 0.12 * v + 0.05 * vein_line + 0.22 * midrib
    leaf_g = 0.42 + 0.16 * (1.0 - dist_c * 0.35) + 0.07 * vein_line + 0.20 * midrib
    leaf_b = 0.09 + 0.04 * (1.0 - v) + 0.09 * midrib

    # Subtle yellowing along outer edges and tip
    edge_yellow = np.clip((dist_c - blade_width + 0.14) / 0.14, 0.0, 1.0) * 0.38
    tip_yellow = np.clip((v - 0.80) / 0.20, 0.0, 1.0) * 0.34
    sun_tint = np.clip(edge_yellow + tip_yellow, 0.0, 0.52)

    r = leaf_r * (1 - sun_tint) + 0.56 * sun_tint
    g = leaf_g * (1 - sun_tint) + 0.54 * sun_tint
    b = leaf_b * (1 - sun_tint) + 0.16 * sun_tint

    # Darken slightly along blade base shadow
    base_ao = 0.78 + 0.22 * np.clip(v / 0.22, 0.0, 1.0)
    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 0] = np.clip(r * base_ao, 0.0, 1.0)
    rgba[..., 1] = np.clip(g * base_ao, 0.0, 1.0)
    rgba[..., 2] = np.clip(b * base_ao, 0.0, 1.0)
    rgba[..., 3] = alpha

    # Satin-waxy banana leaf roughness (bright midrib slightly smoother than weathered margin)
    rough = np.clip(0.46 + 0.16 * dist_c + 0.14 * sun_tint - 0.08 * midrib, 0.36, 0.78)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., 0] = rough
    r_rgba[..., 1] = rough
    r_rgba[..., 2] = rough

    return (
        create_image_from_rgba("BananaLeafAlbedo", rgba, "sRGB"),
        create_image_from_rgba("BananaLeafRoughness", r_rgba, "Non-Color"),
    )


def make_textured_material(
    name: str,
    albedo_img: bpy.types.Image,
    rough_img: bpy.types.Image | None = None,
    use_alpha_cutout: bool = False,
    roughness_val: float = 0.7,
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
    tex.image = albedo_img
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if use_alpha_cutout:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        # Blender 4.2 glTF exporter writes MASK when alpha is linked and surface method uses dither/clip
        if hasattr(mat, "blend_method"):
            mat.blend_method = "CLIP"
        if hasattr(mat, "alpha_threshold"):
            mat.alpha_threshold = 0.35
        mat.use_backface_culling = False
    else:
        # Opaque surfaces must cull backfaces to avoid unnecessary double-sided rendering
        mat.use_backface_culling = True

    if rough_img is not None:
        rtex = nt.nodes.new("ShaderNodeTexImage")
        rtex.image = rough_img
        nt.links.new(rtex.outputs["Color"], bsdf.inputs["Roughness"])

    return mat


def make_solid_material(name: str, rgba: tuple[float, float, float, float], roughness: float) -> bpy.types.Material:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = 0.0
    return mat


# ---------------------------------------------------------------------------
# Procedural Geometry Builders (Blender Z-up; exporter converts -> glTF Y-up)
# ---------------------------------------------------------------------------

def build_pseudostem(
    mat_stem: bpy.types.Material,
    mat_dry: bpy.types.Material,
    radial_segs: int,
    height_segs: int,
    include_collars: bool,
) -> list[bpy.types.Object]:
    objs: list[bpy.types.Object] = []
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    height = 3.15
    lean_x = 0.14
    lean_y = -0.09
    rings = []
    for iz in range(height_segs + 1):
        t = iz / height_segs
        z = t * height
        # Swollen corm base tapering gracefully toward crown
        r = 0.255 * ((1 - t) ** 1.65) * 0.42 + 0.145 * (1 - 0.30 * t)
        if t > 0.88:
            r *= 0.92 + 0.10 * ((t - 0.88) / 0.12)
        cx = lean_x * (t ** 1.5)
        cy = lean_y * (t ** 1.5)
        ring = []
        for ir in range(radial_segs):
            ang = (ir / radial_segs) * math.tau
            # Subtle organic lobed sheath cross-section
            rib = 1.0 + 0.035 * math.sin(ang * 5.0 + t * 3.5)
            v = bm.verts.new((cx + math.cos(ang) * r * rib, cy + math.sin(ang) * r * rib, z))
            ring.append(v)
        rings.append((ring, t))

    for iz in range(height_segs):
        r0, t0 = rings[iz]
        r1, t1 = rings[iz + 1]
        for ir in range(radial_segs):
            jn = (ir + 1) % radial_segs
            f = bm.faces.new((r0[ir], r0[jn], r1[jn], r1[ir]))
            u0 = ir / radial_segs
            u1 = (ir + 1) / radial_segs
            uvs = [(u0, t0), (u1, t0), (u1, t1), (u0, t1)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv
            f.smooth = True

    # Cap top softly
    top_ring = rings[-1][0]
    f_top = bm.faces.new(top_ring)
    for loop in f_top.loops:
        loop[uv_layer].uv = (0.5, 1.0)

    mesh = bpy.data.meshes.new("PseudostemMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Pseudostem", mesh)
    obj.data.materials.append(mat_stem)
    bpy.context.collection.objects.link(obj)
    objs.append(obj)

    # Small hanging dried dark-brown sheath collars (LOD0 only, closed thin wedges so single-sided culling stays solid)
    if include_collars:
        bm_d = bmesh.new()
        thickness = 0.012
        for i in range(4):
            ang = i * (math.tau / 4.0) + 0.35
            z_top = 0.72 + i * 0.42
            t = z_top / height
            cx = lean_x * (t ** 1.5)
            cy = lean_y * (t ** 1.5)
            r_base = 0.165 - t * 0.04
            w = 0.09
            h = 0.34
            dx, dy = math.cos(ang), math.sin(ang)
            tx, ty = -dy, dx
            out_n = Vector((dx, dy, 0.0)) * thickness
            o0 = Vector((cx + dx * r_base - tx * w, cy + dy * r_base - ty * w, z_top))
            o1 = Vector((cx + dx * r_base + tx * w, cy + dy * r_base + ty * w, z_top))
            o2 = Vector((cx + dx * (r_base + 0.06) + tx * w * 0.65, cy + dy * (r_base + 0.06) + ty * w * 0.65, z_top - h))
            o3 = Vector((cx + dx * (r_base + 0.06) - tx * w * 0.65, cy + dy * (r_base + 0.06) - ty * w * 0.65, z_top - h))
            vo = [bm_d.verts.new(p) for p in (o0, o1, o2, o3)]
            vi = [bm_d.verts.new(p - out_n) for p in (o0, o1, o2, o3)]
            bm_d.faces.new((vo[0], vo[1], vo[2], vo[3]))
            bm_d.faces.new((vi[3], vi[2], vi[1], vi[0]))
            for k in range(4):
                kn = (k + 1) % 4
                bm_d.faces.new((vo[k], vi[k], vi[kn], vo[kn]))
        bmesh.ops.recalc_face_normals(bm_d, faces=bm_d.faces)
        dm = bpy.data.meshes.new("DrySheathCollarsMesh")
        bm_d.to_mesh(dm)
        bm_d.free()
        d_obj = bpy.data.objects.new("DrySheathCollars", dm)
        d_obj.data.materials.append(mat_dry)
        bpy.context.collection.objects.link(d_obj)
        objs.append(d_obj)

    return objs


def build_banana_leaves(
    mat_leaf: bpy.types.Material,
    mat_stalk: bpy.types.Material,
    leaf_count: int,
    length_segs: int,
    width_segs: int,
) -> list[bpy.types.Object]:
    rng = random.Random(108)
    crown_origin = Vector((0.14, -0.09, 2.98))

    bm_blade = bmesh.new()
    uv_layer = bm_blade.loops.layers.uv.new("UVMap")
    bm_stalk = bmesh.new()

    golden_angle = math.radians(137.5)
    for i in range(leaf_count):
        tier_frac = i / max(1, leaf_count - 1)  # 0 = older lower drooping, 1 = younger upper upright
        yaw = i * golden_angle + rng.uniform(-0.18, 0.18)
        dir_xy = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        side_xy = Vector((-dir_xy.y, dir_xy.x, 0.0))

        base_z = crown_origin.z - 0.18 + tier_frac * 0.24
        origin = Vector((crown_origin.x, crown_origin.y, base_z)) + dir_xy * 0.08

        leaf_len = (2.35 + rng.uniform(-0.22, 0.25)) * (1.0 - 0.12 * tier_frac)
        max_half_w = (0.37 + rng.uniform(-0.04, 0.05)) * (1.0 - 0.08 * tier_frac)
        # Pitch rises steeply near crown and gracefully arches outward and down
        pitch_start = math.radians(24.0 + tier_frac * 36.0 + rng.uniform(-5.0, 5.0))
        droop_amount = (1.65 - 0.58 * tier_frac) * rng.uniform(0.92, 1.08)
        petiole_len = 0.42 + rng.uniform(-0.04, 0.06)

        # Build curved stalk (petiole) as a sleek 4-sided tapered prism
        stalk_pts = []
        stalk_segs = 3
        for s_idx in range(stalk_segs + 1):
            st = s_idx / stalk_segs
            dist = st * (petiole_len + 0.12)
            pz = math.sin(pitch_start) * dist - 0.12 * (st ** 2)
            stalk_pts.append(origin + dir_xy * (math.cos(pitch_start) * dist) + Vector((0, 0, pz)))

        s_rings = []
        for s_idx, pt in enumerate(stalk_pts):
            st = s_idx / stalk_segs
            rad = 0.036 * (1 - 0.45 * st)
            ring = []
            for k in range(4):
                ka = k * (math.tau / 4.0) + math.pi * 0.25
                off = side_xy * (math.cos(ka) * rad) + Vector((0, 0, math.sin(ka) * rad))
                ring.append(bm_stalk.verts.new(pt + off))
            s_rings.append(ring)
        for s_idx in range(stalk_segs):
            for k in range(4):
                kn = (k + 1) % 4
                f = bm_stalk.faces.new((s_rings[s_idx][k], s_rings[s_idx][kn], s_rings[s_idx + 1][kn], s_rings[s_idx + 1][k]))
                f.smooth = True

        # Build gracefully arched V-trough banana leaf blade starting from petiole end
        blade_origin = stalk_pts[-1]
        grid = []
        roll = rng.uniform(-0.16, 0.16)
        for il in range(length_segs + 1):
            v = il / length_segs
            # Smooth arching banana leaf curve
            fwd = math.cos(pitch_start) * (v * leaf_len) + 0.12 * math.sin(v * math.pi)
            elev = math.sin(pitch_start) * (v * leaf_len) - droop_amount * (v ** 1.95)
            spine = blade_origin + dir_xy * fwd + Vector((0, 0, elev))

            # Gentle organic wind twist along blade length
            twist = roll * v
            local_side = side_xy * math.cos(twist) + Vector((0, 0, math.sin(twist)))
            local_up = Vector((0, 0, 1)) * math.cos(twist) - side_xy * math.sin(twist)

            row = []
            for iw in range(width_segs + 1):
                u = iw / width_segs
                u_centered = (u - 0.5) * 2.0  # -1..+1
                # Authentic inverted-V slight droop / fold across midrib
                fold_z = -0.055 * (abs(u_centered) ** 1.25) * math.sin(v * math.pi)
                # Subtle organic ripple along margins
                ripple = 0.022 * math.sin(v * 11.0 + i * 1.7) * abs(u_centered)
                pos = spine + local_side * (u_centered * max_half_w) + local_up * (fold_z + ripple)
                row.append((bm_blade.verts.new(pos), u, v))
            grid.append(row)

        for il in range(length_segs):
            for iw in range(width_segs):
                a, ua, va = grid[il][iw]
                b, ub, vb = grid[il][iw + 1]
                c, uc, vc = grid[il + 1][iw + 1]
                d, ud, vd = grid[il + 1][iw]
                f = bm_blade.faces.new((a, b, c, d))
                for loop, uv in zip(f.loops, [(ua, va), (ub, vb), (uc, vc), (ud, vd)]):
                    loop[uv_layer].uv = uv
                f.smooth = True

    # Central unfurling young bright chartreuse "cigar" shoot leaf
    cigar_h = 1.15
    cigar_r0 = 0.042
    c_segs = 5
    c_rings = []
    for k in range(c_segs + 1):
        t = k / c_segs
        r = cigar_r0 * (1.0 - 0.85 * (t ** 1.3))
        z = crown_origin.z + 0.05 + t * cigar_h
        ox = crown_origin.x + 0.08 * (t ** 1.6)
        oy = crown_origin.y + 0.05 * (t ** 1.6)
        ring = []
        for s in range(5):
            sa = s * (math.tau / 5.0)
            ring.append((bm_blade.verts.new((ox + math.cos(sa) * r, oy + math.sin(sa) * r, z)), 0.5, 0.1 + 0.4 * t))
        c_rings.append(ring)
    for k in range(c_segs):
        for s in range(5):
            sn = (s + 1) % 5
            a, ua, va = c_rings[k][s]
            b, ub, vb = c_rings[k][sn]
            c, uc, vc = c_rings[k + 1][sn]
            d, ud, vd = c_rings[k + 1][s]
            f = bm_blade.faces.new((a, b, c, d))
            for loop, uv in zip(f.loops, [(ua, va), (ub, vb), (uc, vc), (ud, vd)]):
                loop[uv_layer].uv = uv
            f.smooth = True

    m_blade = bpy.data.meshes.new("BananaLeavesMesh")
    bm_blade.to_mesh(m_blade)
    bm_blade.free()
    o_blade = bpy.data.objects.new("BananaLeaves", m_blade)
    o_blade.data.materials.append(mat_leaf)
    bpy.context.collection.objects.link(o_blade)

    m_stalk = bpy.data.meshes.new("BananaPetiolesMesh")
    bm_stalk.to_mesh(m_stalk)
    bm_stalk.free()
    o_stalk = bpy.data.objects.new("BananaPetioles", m_stalk)
    o_stalk.data.materials.append(mat_stalk)
    bpy.context.collection.objects.link(o_stalk)

    return [o_blade, o_stalk]


def build_matooke_bunch(
    mat_fruit: bpy.types.Material,
    mat_bud: bpy.types.Material,
    mat_stalk: bpy.types.Material,
    hands: int,
    fingers_per_hand: int,
) -> list[bpy.types.Object]:
    """Iconic hanging Ugandan matooke cooking banana bunch + purple flower bud."""
    origin = Vector((0.20, -0.02, 2.86))
    arch_dir = Vector((0.88, 0.47, 0.0)).normalized()
    side_dir = Vector((-arch_dir.y, arch_dir.x, 0.0))

    # Curved rachis stalk
    bm_stalk = bmesh.new()
    pts = [
        origin,
        origin + arch_dir * 0.24 + Vector((0, 0, 0.14)),
        origin + arch_dir * 0.42 + Vector((0, 0, -0.18)),
        origin + arch_dir * 0.44 + Vector((0, 0, -0.78)),
        origin + arch_dir * 0.45 + Vector((0, 0, -1.10)),
    ]
    rings = []
    for i, pt in enumerate(pts):
        rad = 0.028 * (1 - 0.35 * (i / (len(pts) - 1)))
        ring = [
            bm_stalk.verts.new(
                pt + side_dir * (math.cos(k * math.tau / 5) * rad) + arch_dir * (math.sin(k * math.tau / 5) * rad)
            )
            for k in range(5)
        ]
        rings.append(ring)
    for i in range(len(pts) - 1):
        for k in range(5):
            kn = (k + 1) % 5
            f = bm_stalk.faces.new((rings[i][k], rings[i][kn], rings[i + 1][kn], rings[i + 1][k]))
            f.smooth = True
    m_st = bpy.data.meshes.new("RachisStalkMesh")
    bm_stalk.to_mesh(m_st)
    bm_stalk.free()
    o_st = bpy.data.objects.new("RachisStalk", m_st)
    o_st.data.materials.append(mat_stalk)
    bpy.context.collection.objects.link(o_st)

    # Hands of green matooke bananas (curved sleek 5-sided prisms)
    bm_f = bmesh.new()
    for h in range(hands):
        z_hand = origin.z - 0.24 - h * 0.145
        hand_center = origin + arch_dir * 0.43
        hand_center.z = z_hand
        scale_f = 1.0 - h * 0.08
        for k in range(fingers_per_hand):
            ang = math.radians(-115 + (k / max(1, fingers_per_hand - 1)) * 230)
            rad_dir = (arch_dir * math.cos(ang) + side_dir * math.sin(ang)).normalized()
            f_base = hand_center + rad_dir * 0.045
            f_mid = hand_center + rad_dir * (0.145 * scale_f) + Vector((0, 0, -0.025))
            f_tip = hand_center + rad_dir * (0.165 * scale_f) + Vector((0, 0, 0.085 * scale_f))
            # 3-station tapered curved finger
            f_rings = []
            for p_idx, (pos, r) in enumerate([(f_base, 0.021 * scale_f), (f_mid, 0.025 * scale_f), (f_tip, 0.008 * scale_f)]):
                up_approx = Vector((0, 0, 1)) if p_idx < 2 else rad_dir
                lat = rad_dir.cross(Vector((0, 0, 1))).normalized()
                if lat.length < 0.1:
                    lat = side_dir
                ortho = lat.cross(up_approx).normalized()
                ring = [
                    bm_f.verts.new(pos + lat * (math.cos(s * math.tau / 4) * r) + ortho * (math.sin(s * math.tau / 4) * r))
                    for s in range(4)
                ]
                f_rings.append(ring)
            for s in range(4):
                sn = (s + 1) % 4
                fc1 = bm_f.faces.new((f_rings[0][s], f_rings[0][sn], f_rings[1][sn], f_rings[1][s]))
                fc2 = bm_f.faces.new((f_rings[1][s], f_rings[1][sn], f_rings[2][sn], f_rings[2][s]))
                fc1.smooth = True
                fc2.smooth = True
            bm_f.faces.new(f_rings[2])

    m_f = bpy.data.meshes.new("MatookeBananasMesh")
    bm_f.to_mesh(m_f)
    bm_f.free()
    o_f = bpy.data.objects.new("MatookeBananas", m_f)
    o_f.data.materials.append(mat_fruit)
    bpy.context.collection.objects.link(o_f)

    # Signature deep plum-magenta drooping flower heart ("empumumpu")
    bm_b = bmesh.new()
    bmesh.ops.create_uvsphere(bm_b, u_segments=8, v_segments=6, radius=0.078)
    for v in bm_b.verts:
        # Taper into pointed teardrop heart
        t = (v.co.z / 0.078)  # -1 bottom .. +1 top
        scale_xy = 0.45 + 0.55 * (1.0 - max(0.0, -t) * 0.85)
        v.co.x *= scale_xy
        v.co.y *= scale_xy
        v.co.z *= 1.65
    for f in bm_b.faces:
        f.smooth = True
    bmesh.ops.translate(bm_b, verts=bm_b.verts, vec=pts[-1] + Vector((0, 0, -0.06)))
    m_b = bpy.data.meshes.new("BananaFlowerBudMesh")
    bm_b.to_mesh(m_b)
    bm_b.free()
    o_b = bpy.data.objects.new("BananaFlowerBud", m_b)
    o_b.data.materials.append(mat_bud)
    bpy.context.collection.objects.link(o_b)

    return [o_st, o_f, o_b]


def measure_scene_stats() -> dict:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    total_tris = 0
    total_verts = 0
    meshes = []
    min_pt = Vector((1e9, 1e9, 1e9))
    max_pt = Vector((-1e9, -1e9, -1e9))
    for obj in bpy.data.objects:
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
            min_pt.x = min(min_pt.x, wc.x)
            min_pt.y = min(min_pt.y, wc.y)
            min_pt.z = min(min_pt.z, wc.z)
            max_pt.x = max(max_pt.x, wc.x)
            max_pt.y = max(max_pt.y, wc.y)
            max_pt.z = max(max_pt.z, wc.z)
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
        },
    }


def generate_tier(tier_name: str, cfg: dict) -> dict:
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)

    stem_alb, stem_rgh = generate_stem_textures(cfg["texSize"])
    leaf_alb, leaf_rgh = generate_leaf_textures(cfg["texSize"])

    mat_stem = make_textured_material("BananaPseudostem", stem_alb, stem_rgh, use_alpha_cutout=False)
    mat_leaf = make_textured_material("BananaLeafFoliage", leaf_alb, leaf_rgh, use_alpha_cutout=True)
    mat_stalk = make_solid_material("BananaStalk", (0.28, 0.44, 0.16, 1.0), 0.62)
    mat_dry = make_solid_material("BananaDrySheath", (0.26, 0.17, 0.10, 1.0), 0.88)
    mat_fruit = make_solid_material("MatookeGreenFruit", (0.42, 0.56, 0.14, 1.0), 0.52)
    mat_bud = make_solid_material("BananaFlowerHeart", (0.36, 0.08, 0.18, 1.0), 0.58)

    build_pseudostem(
        mat_stem,
        mat_dry,
        radial_segs=cfg["stemRadial"],
        height_segs=cfg["stemHeight"],
        include_collars=cfg["includeCollars"],
    )
    build_banana_leaves(
        mat_leaf,
        mat_stalk,
        leaf_count=cfg["leaves"],
        length_segs=cfg["leafLenSegs"],
        width_segs=cfg["leafWidthSegs"],
    )
    build_matooke_bunch(
        mat_fruit,
        mat_bud,
        mat_stalk,
        hands=cfg["hands"],
        fingers_per_hand=cfg["fingers"],
    )

    bpy.context.view_layer.update()
    stats = measure_scene_stats()

    out_glb = OUT_DIR / f"banana_tree_{tier_name}_raw.glb"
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
    size_bytes = out_glb.stat().st_size

    return {
        "tier": tier_name,
        "outputPath": str(out_glb),
        "bytes": size_bytes,
        "kb": round(size_bytes / 1024.0, 1),
        "generationMs": gen_ms,
        "textureSize": cfg["texSize"],
        **stats,
    }


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    t_all = time.time()

    tiers = [
        (
            "lod0",
            {
                "texSize": 512,
                "stemRadial": 12,
                "stemHeight": 8,
                "includeCollars": True,
                "leaves": 10,
                "leafLenSegs": 9,
                "leafWidthSegs": 4,
                "hands": 4,
                "fingers": 6,
            },
        ),
        (
            "lod1",
            {
                "texSize": 256,
                "stemRadial": 8,
                "stemHeight": 5,
                "includeCollars": False,
                "leaves": 7,
                "leafLenSegs": 5,
                "leafWidthSegs": 2,
                "hands": 2,
                "fingers": 4,
            },
        ),
    ]

    results = {}
    for tier_name, cfg in tiers:
        print(f"[BAF-00] Generating stylized Ugandan banana tree ({tier_name})...")
        results[tier_name] = generate_tier(tier_name, cfg)
        r = results[tier_name]
        print(
            f"[BAF-00] {tier_name}: {r['kb']} KB, {r['totalTriangles']} tris, "
            f"{r['meshCount']} meshes, {r['materialCount']} mats, "
            f"tex={r['textureSize']}px, height={r['blenderZUpBoundsMeters']['height']}m, "
            f"time={r['generationMs']} ms"
        )

    report = {
        "milestone": "BAF-00",
        "asset": "ugandan_banana_tree_matooke",
        "blenderVersion": bpy.app.version_string,
        "buildHash": bpy.app.build_hash.decode(),
        "totalRunMs": round((time.time() - t_all) * 1000.0, 1),
        "tiers": results,
    }
    report_path = OUT_DIR / "generation_report.json"
    report_path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(f"[BAF-00] Report written -> {report_path}")
    return 0


if __name__ == "__main__":
    import sys
    code = main()
    # Avoid known bpy-wheel C++ destructor segfault during Python finalization on gVisor/Linux
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(code)

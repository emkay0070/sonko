#!/usr/bin/env python3
"""
WEF-02 / WEF-05 — Modular World Asset Kit Generator (bpy 4.2.23 LTS + Procedural PBR).

Produces lightweight, culturally authentic, grounded (`minZ=0`), single-sided-opaque
(ALPHA CLIP only for foliage) GLB assets at LOD0/LOD1/LOD2 into `assets-src/worlds/<placeId>/raw/`:

1. kampala_compound (Living Ugandan Village Zones 1-3, expanding around immutable BAF-03 Zone 0):
   - village-homestead-b    (Ochre limewash country home + terracotta brick plinth + red mabati roof)
   - village-homestead-c    (L-wing rural family home + charcoal mabati roof + kitchen annex)
   - village-trading-kiosk  (Roadside Ugandan timber duka kiosk w/ painted awning & soda crates)
   - community-borehole     (Concrete apron + red/blue village hand-pump standpipe)
   - lusuku-grove-patch     (Multi-stem banana plantation patch for lush Zone 1-2 shambas)
   - cassava-shamba-patch   (Red-soil ridge bed w/ leafy tropical cassava stems)
   - papaya-pawpaw-tree     (Ringed pawpaw trunk w/ palmate leaf crown & hanging fruit)
   - broadleaf-canopy-b     (Spreading East African shade canopy tree w/ flared roots)
   - chicken-coop-shed      (Raised timber & mabati compound poultry coop)

2. primary_schoolyard:
   - school-bell-stand      (Iron/timber gable assembly bell frame w/ bronze bell)
   - school-veranda-bench   (Hardwood UPE school courtyard bench)

3. entebbe_lakeside:
   - lakeside-fishing-canoe (Traditional Lake Victoria painted plank ssezzibwa canoe & oars)
   - papyrus-reed-clump     (Fanning Lake Victoria papyrus wetland clump)

4. trading_centre:
   - market-awning-stall    (Striped market canvas stall w/ woven ekibbo baskets)
   - boda-shade-shelter     (Roadside timber & mabati boda stage shelter w/ waiting bench)

5. ndere_festival:
   - ndere-thatch-rondavel  (Circular limewash & stepped grass-thatch Ugandan pavilion hut)
   - ngoma-drum-set         (Triad of traditional laced Buganda Ngoma & Engalabi drums on reed mat)

Usage:
  LD_LIBRARY_PATH=/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu \
  PYTHONPATH=/tmp/sonko-bpy-env/site-packages \
  python3 scripts/blender/generate_wef_world_kits.py
"""

from __future__ import annotations

import json
import math
import random
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wef_asset_pipeline import (  # noqa: E402
    build_lod_variants_and_export,
    enforce_material_culling,
    ground_and_center_objects,
    try_import_bpy,
)

bpy = try_import_bpy("/tmp/sonko-bpy-env")
import bmesh  # type: ignore
import numpy as np  # type: ignore
from mathutils import Euler, Matrix, Vector  # type: ignore

OUT_ROOT = Path("assets-src/worlds").resolve()


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def create_image_rgba(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> Any:
    h, w, _ = rgba.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    flipped = np.flipud(np.clip(rgba, 0.0, 1.0)).astype(np.float32).ravel()
    img.pixels.foreach_set(flipped)
    img.pack()
    return img


def height_to_normal_rgba(height: np.ndarray, strength: float = 4.0) -> np.ndarray:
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


def make_pbr_mat(
    name: str,
    albedo: Any,
    rough_img: Any = None,
    normal_img: Any = None,
    metallic: float = 0.0,
    roughness: float = 0.78,
    normal_strength: float = 0.85,
    alpha_cutout: bool = False,
    double_sided: bool = False,
) -> Any:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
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
        mat.use_backface_culling = not double_sided

    if rough_img is not None:
        rt = nt.nodes.new("ShaderNodeTexImage")
        rt.image = rough_img
        nt.links.new(rt.outputs["Color"], bsdf.inputs["Roughness"])

    if normal_img is not None:
        ntx = nt.nodes.new("ShaderNodeTexImage")
        ntx.image = normal_img
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = normal_strength
        nt.links.new(ntx.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_solid_mat(
    name: str,
    rgba: Tuple[float, float, float, float],
    roughness: float = 0.72,
    metallic: float = 0.0,
) -> Any:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


# ---------------------------------------------------------------------------
# Procedural Texture Generators (256px compact, compressed to WebP later)
# ---------------------------------------------------------------------------

def tex_limewash_variant(tint_rgb: Tuple[float, float, float], seed: int, size: int = 256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    trowel = np.clip(
        0.5
        + 0.16 * np.sin(x * math.tau * 3.0 + y * 5.0)
        + 0.11 * rng.normal(0.0, 0.35, (size, size)),
        0.0,
        1.0,
    )
    splash = np.clip((0.26 - y) / 0.26, 0.0, 1.0) ** 1.4
    r = (tint_rgb[0] + 0.08 * (trowel - 0.5)) * (1 - splash * 0.28) + 0.44 * (splash * 0.28)
    g = (tint_rgb[1] + 0.07 * (trowel - 0.5)) * (1 - splash * 0.36) + 0.25 * (splash * 0.36)
    b = (tint_rgb[2] + 0.06 * (trowel - 0.5)) * (1 - splash * 0.42) + 0.16 * (splash * 0.42)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b
    return create_image_rgba(f"Limewash_{seed}", rgba, "sRGB")


def tex_mabati_variant(base_rgb: Tuple[float, float, float], rust_amt: float, seed: int, size: int = 256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    rib = 0.5 + 0.5 * np.sin(x * math.tau * 18.0)
    rust_noise = 0.5 + 0.3 * np.sin(x * 17.0 + y * 9.0) + 0.2 * rng.normal(0.0, 0.35, (size, size))
    rust = np.clip((rust_noise - (0.62 - rust_amt * 0.2)) * 2.3, 0.0, 0.8)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = (base_rgb[0] + 0.09 * rib) * (1 - rust) + 0.42 * rust
    rgba[..., 1] = (base_rgb[1] + 0.09 * rib) * (1 - rust) + 0.22 * rust
    rgba[..., 2] = (base_rgb[2] + 0.09 * rib) * (1 - rust) + 0.13 * rust
    nrm = height_to_normal_rgba(rib, 12.0)
    return (
        create_image_rgba(f"Mabati_{seed}", rgba, "sRGB"),
        create_image_rgba(f"MabatiNrm_{seed}", nrm, "Non-Color"),
    )


def tex_brick(seed: int = 202, size: int = 256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    rows, cols = 10.0, 5.0
    row_idx = np.floor(y * rows)
    x_shift = x * cols + 0.5 * (row_idx % 2)
    u_b = x_shift - np.floor(x_shift)
    v_b = (y * rows) - row_idx
    mortar = (u_b < 0.08) | (u_b > 0.92) | (v_b < 0.12) | (v_b > 0.88)
    cell_var = (np.sin(row_idx * 12.9898 + np.floor(x_shift) * 78.233) * 43758.5453) % 1.0
    grit = np.clip(0.5 + 0.2 * rng.normal(0.0, 0.4, (size, size)), 0.0, 1.0)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = np.where(mortar, 0.52, 0.46 + 0.17 * cell_var + 0.05 * grit)
    rgba[..., 1] = np.where(mortar, 0.46, 0.21 + 0.09 * cell_var + 0.04 * grit)
    rgba[..., 2] = np.where(mortar, 0.39, 0.13 + 0.05 * cell_var + 0.02 * grit)
    return create_image_rgba(f"Brick_{seed}", rgba, "sRGB")


def tex_timber(seed: int = 404, size: int = 256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    grain = np.clip(0.5 + 0.22 * np.sin(x * math.tau * 11.0 + np.sin(y * math.tau * 2.0)), 0.0, 1.0)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = 0.32 + 0.15 * grain
    rgba[..., 1] = 0.21 + 0.10 * grain
    rgba[..., 2] = 0.12 + 0.06 * grain
    return create_image_rgba(f"Timber_{seed}", rgba, "sRGB")


def tex_banana_leaf(seed: int = 11, size: int = 256):
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = random.Random(seed)
    dist_c = np.abs(u - 0.5) * 2.0
    blade_w = np.clip(np.sin(np.clip(v, 0.0, 1.0) ** 0.68 * math.pi) * 1.04, 0.0, 1.0)
    alpha = (dist_c <= blade_w).astype(np.float32)
    for i in range(6):
        tv = 0.20 + (i / 6.0) * 0.65 + rng.uniform(-0.02, 0.02)
        side = 1.0 if i % 2 == 0 else -1.0
        min_d = rng.uniform(0.24, 0.42)
        on_side = ((u - 0.5) * side) > 0
        band = np.abs(v - (tv + (dist_c - 0.22) * 0.07)) < (0.015 * (0.55 + dist_c))
        alpha = np.where(on_side & band & (dist_c > min_d), 0.0, alpha)
    vein = np.clip((np.sin((v * 38.0 - dist_c * 4.0) * math.pi) - 0.3) / 0.7, 0.0, 1.0)
    midrib = np.clip(1.0 - dist_c * 9.0, 0.0, 1.0)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = 0.16 + 0.10 * vein + 0.14 * midrib
    rgba[..., 1] = 0.38 + 0.14 * vein + 0.14 * midrib
    rgba[..., 2] = 0.07 + 0.04 * vein + 0.05 * midrib
    rgba[..., 3] = alpha
    return create_image_rgba(f"BananaLeaf_{seed}", rgba, "sRGB")


def tex_broadleaf_sprig(seed: int = 77, size: int = 256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = random.Random(seed)
    alpha = np.zeros((size, size), dtype=np.float32)
    r = np.full((size, size), 0.14, dtype=np.float32)
    g = np.full((size, size), 0.32, dtype=np.float32)
    b = np.full((size, size), 0.09, dtype=np.float32)
    for _ in range(34):
        cx = rng.uniform(0.18, 0.82)
        cy = rng.uniform(0.18, 0.82)
        ang = rng.uniform(0, math.pi)
        lx = rng.uniform(0.09, 0.16)
        ly = lx * rng.uniform(0.45, 0.65)
        dx, dy = x - cx, y - cy
        rx = dx * math.cos(ang) + dy * math.sin(ang)
        ry = -dx * math.sin(ang) + dy * math.cos(ang)
        mask = ((rx / lx) ** 2 + (ry / ly) ** 2) <= 1.0
        alpha = np.where(mask, 1.0, alpha)
        tint = rng.uniform(-0.04, 0.07)
        r = np.where(mask, 0.16 + tint * 0.8, r)
        g = np.where(mask, 0.34 + tint * 1.4, g)
        b = np.where(mask, 0.08 + tint * 0.3, b)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2], rgba[..., 3] = r, g, b, alpha
    return create_image_rgba(f"BroadleafSprig_{seed}", rgba, "sRGB")


def tex_thatch(seed: int = 91, size: int = 256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    straw = np.clip(
        0.5
        + 0.25 * np.sin(x * math.tau * 34.0 + np.sin(y * 9.0) * 1.8)
        + 0.15 * rng.normal(0.0, 0.4, (size, size)),
        0.0,
        1.0,
    )
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = 0.45 + 0.22 * straw
    rgba[..., 1] = 0.36 + 0.18 * straw
    rgba[..., 2] = 0.19 + 0.10 * straw
    return create_image_rgba(f"Thatch_{seed}", rgba, "sRGB")


def tex_striped_awning(size: int = 256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    stripe = (np.floor(x * 8.0) % 2) == 0
    weave = 0.94 + 0.06 * np.sin(x * 90.0) * np.sin(y * 90.0)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = np.where(stripe, 0.78, 0.12) * weave
    rgba[..., 1] = np.where(stripe, 0.52, 0.40) * weave
    rgba[..., 2] = np.where(stripe, 0.12, 0.24) * weave
    return create_image_rgba("MarketStripedCanvas", rgba, "sRGB")


# ---------------------------------------------------------------------------
# Mesh Building Helpers
# ---------------------------------------------------------------------------

def add_uv_box(bm: Any, size_xyz: Tuple[float, float, float], loc_xyz: Tuple[float, float, float],
               rot_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0), uv_scale: float = 0.5) -> None:
    sx, sy, sz = size_xyz
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    mat_t = (
        Matrix.Translation(loc_xyz)
        @ Matrix.Rotation(rot_xyz[2], 4, "Z")
        @ Matrix.Rotation(rot_xyz[1], 4, "Y")
        @ Matrix.Rotation(rot_xyz[0], 4, "X")
        @ Matrix.Diagonal((sx, sy, sz, 1.0))
    )
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=mat_t)
    verts = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            n = f.normal
            for loop in f.loops:
                co = loop.vert.co
                if abs(n.x) > 0.7:
                    loop[uv].uv = (co.y * uv_scale, co.z * uv_scale)
                elif abs(n.y) > 0.7:
                    loop[uv].uv = (co.x * uv_scale, co.z * uv_scale)
                else:
                    loop[uv].uv = (co.x * uv_scale, co.y * uv_scale)


def add_cylinder_bm(bm: Any, r1: float, r2: float, depth: float, segs: int,
                    loc_xyz: Tuple[float, float, float], rot_xyz: Tuple[float, float, float] = (0.0, 0.0, 0.0)) -> None:
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    mat_t = (
        Matrix.Translation(loc_xyz)
        @ Matrix.Rotation(rot_xyz[2], 4, "Z")
        @ Matrix.Rotation(rot_xyz[1], 4, "Y")
        @ Matrix.Rotation(rot_xyz[0], 4, "X")
    )
    ret = bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=mat_t
    )
    verts = set(ret["verts"])
    for f in bm.faces:
        if all(v in verts for v in f.verts):
            for loop in f.loops:
                co = loop.vert.co
                loop[uv].uv = (math.atan2(co.y, co.x) * 0.3 + 0.5, co.z * 0.6)


def commit_bm(name: str, bm: Any, mat: Any) -> Any:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# KAMPALA ZONE 1-3 ASSETS
# ---------------------------------------------------------------------------

def build_village_homestead(variant: str) -> List[Any]:
    is_c = variant == "c"
    plaster_rgb = (0.80, 0.72, 0.60) if is_c else (0.86, 0.75, 0.59)
    roof_rgb = (0.28, 0.31, 0.34) if is_c else (0.50, 0.22, 0.16)
    p_tex = tex_limewash_variant(plaster_rgb, 311 if is_c else 211)
    m_alb, m_nrm = tex_mabati_variant(roof_rgb, 0.35 if is_c else 0.55, 312 if is_c else 212)
    b_tex = tex_brick(313 if is_c else 213)
    t_tex = tex_timber(314 if is_c else 214)

    mat_plaster = make_pbr_mat("VillagePlaster", p_tex, roughness=0.88)
    mat_brick = make_pbr_mat("VillageBrick", b_tex, roughness=0.85)
    mat_mabati = make_pbr_mat("VillageMabati", m_alb, normal_img=m_nrm, metallic=0.20, roughness=0.58)
    mat_timber = make_pbr_mat("VillageTimber", t_tex, roughness=0.76)
    mat_concrete = make_solid_mat("VillageConcrete", (0.44, 0.40, 0.36, 1.0), 0.90)
    mat_window = make_solid_mat("VillageWindow", (0.10, 0.15, 0.19, 1.0), 0.22, 0.18)

    objs: List[Any] = []
    w = 3.2 if not is_c else 3.5
    d = 6.2 if not is_c else 5.8

    bm_c = bmesh.new()
    add_uv_box(bm_c, (w + 1.5, d + 0.6, 0.24), (0.55, 0.0, 0.12))
    add_uv_box(bm_c, (0.50, 1.60, 0.12), (w * 0.5 + 1.4, 0.0, 0.06))
    objs.append(commit_bm("HomesteadConcrete", bm_c, mat_concrete))

    bm_p = bmesh.new()
    add_uv_box(bm_p, (w, d, 2.75), (-0.15, 0.0, 0.24 + 1.375), uv_scale=0.35)
    if is_c:
        add_uv_box(bm_p, (2.4, 2.2, 2.25), (-1.4, d * 0.5 + 0.85, 0.22 + 1.125), uv_scale=0.35)
    objs.append(commit_bm("HomesteadPlaster", bm_p, mat_plaster))

    bm_b = bmesh.new()
    add_uv_box(bm_b, (w + 0.06, d + 0.06, 0.40), (-0.15, 0.0, 0.24 + 0.20), uv_scale=0.7)
    for py in (-d * 0.42, 0.0, d * 0.42):
        add_uv_box(bm_b, (0.28, 0.28, 0.36), (w * 0.5 + 1.05, py, 0.24 + 0.18), uv_scale=0.8)
    objs.append(commit_bm("HomesteadBrick", bm_b, mat_brick))

    bm_t = bmesh.new()
    # Veranda posts & timber door/shutters
    for py in (-d * 0.42, 0.0, d * 0.42):
        add_uv_box(bm_t, (0.13, 0.13, 2.22), (w * 0.5 + 1.05, py, 0.60 + 1.11))
    add_uv_box(bm_t, (0.08, 0.92, 2.02), (w * 0.5 - 0.15, 0.0, 0.24 + 1.01))
    for wy in (-1.75, 1.75):
        add_uv_box(bm_t, (0.08, 1.06, 0.98), (w * 0.5 - 0.15, wy, 1.48))
    objs.append(commit_bm("HomesteadTimber", bm_t, mat_timber))

    bm_w = bmesh.new()
    for wy in (-1.75, 1.75):
        add_uv_box(bm_w, (0.09, 0.88, 0.80), (w * 0.5 - 0.14, wy, 1.48))
    objs.append(commit_bm("HomesteadWindows", bm_w, mat_window))

    bm_m = bmesh.new()
    # Sloped gable roof + veranda lean-to
    add_uv_box(bm_m, (2.35, d + 0.75, 0.07), (-1.15, 0.0, 3.22), rot_xyz=(0.0, -0.34, 0.0), uv_scale=0.4)
    add_uv_box(bm_m, (2.85, d + 0.75, 0.07), (1.15, 0.0, 3.10), rot_xyz=(0.0, 0.34, 0.0), uv_scale=0.4)
    add_uv_box(bm_m, (2.25, d + 0.65, 0.06), (w * 0.5 + 0.55, 0.0, 2.66), rot_xyz=(0.0, 0.16, 0.0), uv_scale=0.4)
    if is_c:
        add_uv_box(bm_m, (2.75, 2.55, 0.06), (-1.4, d * 0.5 + 0.85, 2.58), rot_xyz=(0.0, -0.18, 0.0), uv_scale=0.4)
    objs.append(commit_bm("HomesteadMabati", bm_m, mat_mabati))

    return objs


def build_village_trading_kiosk() -> List[Any]:
    t_tex = tex_timber(421)
    m_alb, m_nrm = tex_mabati_variant((0.20, 0.44, 0.28), 0.28, 422)
    mat_timber = make_pbr_mat("KioskTimber", t_tex, roughness=0.78)
    mat_mabati = make_pbr_mat("KioskMabati", m_alb, normal_img=m_nrm, metallic=0.22, roughness=0.55)
    mat_paint = make_solid_mat("KioskBlueWall", (0.16, 0.36, 0.46, 1.0), 0.78)
    mat_sign = make_solid_mat("KioskGoldSign", (0.86, 0.64, 0.16, 1.0), 0.64)
    mat_crate_r = make_solid_mat("SodaCrateRed", (0.68, 0.15, 0.14, 1.0), 0.58)
    mat_crate_y = make_solid_mat("SodaCrateYellow", (0.85, 0.68, 0.14, 1.0), 0.58)

    bm_wall = bmesh.new()
    add_uv_box(bm_wall, (2.1, 2.9, 2.25), (0.0, 0.0, 1.125))
    o_wall = commit_bm("KioskBody", bm_wall, mat_paint)

    bm_t = bmesh.new()
    # Counter ledge + awning posts + bench
    add_uv_box(bm_t, (0.55, 2.35, 0.08), (1.15, 0.0, 1.02))
    add_uv_box(bm_t, (0.40, 2.0, 0.06), (1.75, -0.35, 0.44))
    for lx in (1.58, 1.92):
        for ly in (-1.2, 0.5):
            add_uv_box(bm_t, (0.07, 0.07, 0.44), (lx, ly, 0.22))
    for py in (-1.35, 1.35):
        add_uv_box(bm_t, (0.10, 0.10, 2.15), (1.65, py, 1.075))
    o_timb = commit_bm("KioskTimber", bm_t, mat_timber)

    bm_m = bmesh.new()
    add_uv_box(bm_m, (2.9, 3.35, 0.06), (0.55, 0.0, 2.42), rot_xyz=(0.0, 0.14, 0.0))
    o_roof = commit_bm("KioskRoof", bm_m, mat_mabati)

    bm_s = bmesh.new()
    add_uv_box(bm_s, (0.08, 2.65, 0.46), (1.72, 0.0, 2.02))
    o_sign = commit_bm("KioskSign", bm_s, mat_sign)

    bm_cr = bmesh.new()
    add_uv_box(bm_cr, (0.36, 0.44, 0.28), (1.28, 0.95, 0.14))
    add_uv_box(bm_cr, (0.36, 0.44, 0.28), (1.28, 0.95, 0.42))
    o_cr = commit_bm("KioskCratesR", bm_cr, mat_crate_r)

    bm_cy = bmesh.new()
    add_uv_box(bm_cy, (0.34, 0.42, 0.26), (1.18, 0.48, 1.19))
    o_cy = commit_bm("KioskCratesY", bm_cy, mat_crate_y)

    return [o_wall, o_timb, o_roof, o_sign, o_cr, o_cy]


def build_community_borehole() -> List[Any]:
    mat_concrete = make_solid_mat("BoreholeApron", (0.48, 0.45, 0.42, 1.0), 0.88)
    mat_pump_r = make_solid_mat("BoreholeRedIron", (0.68, 0.16, 0.14, 1.0), 0.42, 0.65)
    mat_pump_b = make_solid_mat("BoreholeBlueIron", (0.14, 0.34, 0.62, 1.0), 0.42, 0.65)
    mat_steel = make_solid_mat("BoreholeSteel", (0.36, 0.38, 0.40, 1.0), 0.36, 0.82)

    bm_c = bmesh.new()
    add_cylinder_bm(bm_c, 1.25, 1.20, 0.14, 18, (0.0, 0.0, 0.07))
    add_cylinder_bm(bm_c, 0.34, 0.32, 0.26, 12, (0.0, 0.0, 0.22))
    add_uv_box(bm_c, (1.15, 0.42, 0.09), (1.45, 0.0, 0.045))
    o_c = commit_bm("BoreholeConcrete", bm_c, mat_concrete)

    bm_b = bmesh.new()
    add_cylinder_bm(bm_b, 0.11, 0.10, 0.82, 12, (0.0, 0.0, 0.72))
    o_b = commit_bm("BoreholeStand", bm_b, mat_pump_b)

    bm_r = bmesh.new()
    add_cylinder_bm(bm_r, 0.14, 0.14, 0.24, 12, (0.0, 0.0, 1.22))
    add_uv_box(bm_r, (0.36, 0.08, 0.08), (0.20, 0.0, 0.92), rot_xyz=(0.0, 0.35, 0.0))
    o_r = commit_bm("BoreholeHead", bm_r, mat_pump_r)

    bm_s = bmesh.new()
    add_uv_box(bm_s, (1.05, 0.05, 0.05), (-0.45, 0.0, 1.28), rot_xyz=(0.0, -0.22, 0.0))
    add_cylinder_bm(bm_s, 0.04, 0.04, 0.20, 8, (-0.95, 0.0, 1.38))
    o_s = commit_bm("BoreholeHandle", bm_s, mat_steel)

    return [o_c, o_b, o_r, o_s]


def build_lusuku_grove_patch() -> List[Any]:
    leaf_tex = tex_banana_leaf(501)
    mat_stem = make_solid_mat("LusukuPseudostem", (0.28, 0.33, 0.15, 1.0), 0.82)
    mat_leaf = make_pbr_mat("LusukuLeafFoliage", leaf_tex, roughness=0.58, alpha_cutout=True, double_sided=True)
    mat_fruit = make_solid_mat("LusukuGreenFruit", (0.42, 0.56, 0.16, 1.0), 0.56)

    bm_stems = bmesh.new()
    bm_leaves = bmesh.new()
    bm_fruit = bmesh.new()
    uv_l = bm_leaves.loops.layers.uv.new("UVMap")

    stems = [
        (0.0, 0.0, 3.6, 0.13, 0.06),
        (-1.15, 0.75, 2.9, 0.11, -0.09),
        (1.05, -0.68, 3.2, 0.12, 0.08),
    ]
    rng = random.Random(502)
    for sx, sy, sh, sr, lean in stems:
        add_cylinder_bm(bm_stems, sr * 1.35, sr * 0.68, sh, 7, (sx, sy, sh * 0.5), (lean, lean * 0.7, 0.0))
        if sh > 3.1:
            add_cylinder_bm(bm_fruit, 0.22, 0.12, 0.55, 7, (sx + 0.32, sy, sh - 0.55), (0.0, 0.25, 0.0))
        n_leaves = 8
        for li in range(n_leaves):
            az = (li / n_leaves) * math.tau + rng.uniform(-0.22, 0.22)
            pitch = rng.uniform(0.22, 0.65)
            leaf_len = rng.uniform(1.65, 2.25)
            leaf_w = 0.42
            root = Vector((sx, sy, sh - 0.15 + (li % 3) * 0.12))
            dir_v = Vector((math.cos(az), math.sin(az), math.sin(pitch))).normalized()
            side_v = Vector((-math.sin(az), math.cos(az), 0.0))
            segs = 4
            rows_v = []
            for k in range(segs + 1):
                t = k / segs
                droop = -0.58 * (t * t)
                center = root + dir_v * (leaf_len * t) + Vector((0, 0, droop))
                v0 = bm_leaves.verts.new(center - side_v * (leaf_w * 0.5))
                v1 = bm_leaves.verts.new(center + side_v * (leaf_w * 0.5))
                rows_v.append((v0, v1, t))
            for k in range(segs):
                a0, a1, t0 = rows_v[k]
                b0, b1, t1 = rows_v[k + 1]
                f = bm_leaves.faces.new((a0, a1, b1, b0))
                uvs = [(0.0, t0), (1.0, t0), (1.0, t1), (0.0, t1)]
                for loop, uvc in zip(f.loops, uvs):
                    loop[uv_l].uv = uvc

    return [
        commit_bm("LusukuStems", bm_stems, mat_stem),
        commit_bm("LusukuLeaves", bm_leaves, mat_leaf),
        commit_bm("LusukuFruit", bm_fruit, mat_fruit),
    ]


def build_cassava_shamba_patch() -> List[Any]:
    sprig_tex = tex_broadleaf_sprig(601)
    mat_soil = make_solid_mat("ShambaRedSoil", (0.48, 0.24, 0.15, 1.0), 0.94)
    mat_stem = make_solid_mat("CassavaWoodStem", (0.46, 0.42, 0.28, 1.0), 0.85)
    mat_leaf = make_pbr_mat("CassavaLeafFoliage", sprig_tex, roughness=0.62, alpha_cutout=True, double_sided=True)

    bm_soil = bmesh.new()
    for rx in (-0.8, 0.8):
        add_uv_box(bm_soil, (0.95, 3.2, 0.22), (rx, 0.0, 0.11))
    bm_stem = bmesh.new()
    bm_leaf = bmesh.new()
    uv_l = bm_leaf.loops.layers.uv.new("UVMap")
    rng = random.Random(602)

    for rx in (-0.8, 0.8):
        for sy in (-1.1, -0.35, 0.45, 1.15):
            px = rx + rng.uniform(-0.12, 0.12)
            py = sy + rng.uniform(-0.1, 0.1)
            h = rng.uniform(1.05, 1.48)
            add_cylinder_bm(bm_stem, 0.025, 0.015, h, 5, (px, py, 0.18 + h * 0.5), (rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), 0.0))
            for k in range(3):
                ang = k * (math.tau / 3.0) + rng.uniform(0, 0.5)
                cx = px + math.cos(ang) * 0.28
                cy = py + math.sin(ang) * 0.28
                cz = 0.18 + h * rng.uniform(0.75, 1.0)
                v0 = bm_leaf.verts.new((cx - 0.34, cy - 0.34, cz - 0.06))
                v1 = bm_leaf.verts.new((cx + 0.34, cy - 0.34, cz + 0.04))
                v2 = bm_leaf.verts.new((cx + 0.34, cy + 0.34, cz + 0.08))
                v3 = bm_leaf.verts.new((cx - 0.34, cy + 0.34, cz - 0.02))
                f = bm_leaf.faces.new((v0, v1, v2, v3))
                for loop, uvc in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
                    loop[uv_l].uv = uvc

    return [
        commit_bm("CassavaSoil", bm_soil, mat_soil),
        commit_bm("CassavaStems", bm_stem, mat_stem),
        commit_bm("CassavaLeaves", bm_leaf, mat_leaf),
    ]


def build_papaya_pawpaw_tree() -> List[Any]:
    leaf_tex = tex_broadleaf_sprig(701)
    mat_trunk = make_solid_mat("PawpawRingedTrunk", (0.44, 0.42, 0.30, 1.0), 0.86)
    mat_fruit = make_solid_mat("PawpawFruit", (0.64, 0.62, 0.16, 1.0), 0.52)
    mat_leaf = make_pbr_mat("PawpawLeafFoliage", leaf_tex, roughness=0.60, alpha_cutout=True, double_sided=True)

    bm_t = bmesh.new()
    add_cylinder_bm(bm_t, 0.16, 0.09, 3.85, 8, (0.0, 0.0, 1.925))
    bm_f = bmesh.new()
    for i in range(5):
        a = (i / 5.0) * math.tau
        add_cylinder_bm(bm_f, 0.09, 0.07, 0.22, 6, (math.cos(a) * 0.16, math.sin(a) * 0.16, 3.35))
    bm_l = bmesh.new()
    uv_l = bm_l.loops.layers.uv.new("UVMap")
    for i in range(9):
        a = (i / 9.0) * math.tau
        p0 = Vector((0.0, 0.0, 3.72))
        p1 = Vector((math.cos(a) * 1.15, math.sin(a) * 1.15, 3.92 if i % 2 == 0 else 3.55))
        side = Vector((-math.sin(a), math.cos(a), 0.0)) * 0.42
        v0 = bm_l.verts.new(p0 - side * 0.3)
        v1 = bm_l.verts.new(p0 + side * 0.3)
        v2 = bm_l.verts.new(p1 + side)
        v3 = bm_l.verts.new(p1 - side)
        f = bm_l.faces.new((v0, v1, v2, v3))
        for loop, uvc in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop[uv_l].uv = uvc

    return [
        commit_bm("PawpawTrunk", bm_t, mat_trunk),
        commit_bm("PawpawFruit", bm_f, mat_fruit),
        commit_bm("PawpawFoliage", bm_l, mat_leaf),
    ]


def build_broadleaf_canopy_b() -> List[Any]:
    sprig_tex = tex_broadleaf_sprig(742)
    mat_bark = make_solid_mat("BroadleafBarkB", (0.28, 0.20, 0.14, 1.0), 0.90)
    mat_fol = make_pbr_mat("BroadleafFoliageB", sprig_tex, roughness=0.66, alpha_cutout=True, double_sided=True)

    bm_t = bmesh.new()
    add_cylinder_bm(bm_t, 0.36, 0.20, 3.1, 8, (0.0, 0.0, 1.55))
    add_cylinder_bm(bm_t, 0.16, 0.08, 2.2, 6, (0.55, 0.35, 3.5), (0.3, -0.45, 0.0))
    add_cylinder_bm(bm_t, 0.15, 0.08, 2.1, 6, (-0.55, -0.35, 3.4), (-0.3, 0.45, 0.0))

    bm_f = bmesh.new()
    uv_l = bm_f.loops.layers.uv.new("UVMap")
    rng = random.Random(743)
    for _ in range(36):
        ang = rng.uniform(0, math.tau)
        rad = rng.uniform(0.6, 3.2)
        cx = math.cos(ang) * rad
        cy = math.sin(ang) * rad
        cz = 3.8 + math.cos(rad * 0.4) * 1.45 + rng.uniform(-0.35, 0.55)
        r = rng.uniform(0.85, 1.25)
        rx = rng.uniform(-0.5, 0.5)
        ry = rng.uniform(-0.5, 0.5)
        rot = Euler((rx, ry, ang), "XYZ").to_matrix()
        pts = [Vector((-r, -r, 0)), Vector((r, -r, 0)), Vector((r, r, 0)), Vector((-r, r, 0))]
        verts = [bm_f.verts.new(Vector((cx, cy, cz)) + rot @ p) for p in pts]
        f = bm_f.faces.new(verts)
        for loop, uvc in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop[uv_l].uv = uvc

    return [commit_bm("BroadleafBarkB", bm_t, mat_bark), commit_bm("BroadleafCrownB", bm_f, mat_fol)]


def build_chicken_coop_shed() -> List[Any]:
    t_tex = tex_timber(801)
    m_alb, m_nrm = tex_mabati_variant((0.46, 0.25, 0.18), 0.55, 802)
    mat_timber = make_pbr_mat("CoopTimber", t_tex, roughness=0.84)
    mat_mabati = make_pbr_mat("CoopMabati", m_alb, normal_img=m_nrm, metallic=0.25, roughness=0.58)
    mat_wire = make_solid_mat("CoopMeshDark", (0.18, 0.19, 0.20, 1.0), 0.62, 0.5)

    bm_t = bmesh.new()
    for px in (-0.75, 0.75):
        for py in (-0.50, 0.50):
            add_uv_box(bm_t, (0.08, 0.08, 1.28), (px, py, 0.64))
    add_uv_box(bm_t, (1.56, 1.04, 0.48), (0.0, 0.0, 0.28))
    add_uv_box(bm_t, (0.68, 1.02, 0.60), (-0.42, 0.0, 0.84))
    add_uv_box(bm_t, (0.28, 0.72, 0.04), (0.38, 0.76, 0.18), rot_xyz=(0.44, 0.0, 0.0))
    bm_m = bmesh.new()
    add_uv_box(bm_m, (1.84, 1.32, 0.05), (0.0, 0.0, 1.30), rot_xyz=(0.14, 0.0, 0.0))
    bm_w = bmesh.new()
    for rz in (0.72, 0.94, 1.14):
        add_uv_box(bm_w, (0.82, 0.03, 0.03), (0.36, 0.50, rz))
        add_uv_box(bm_w, (0.82, 0.03, 0.03), (0.36, -0.50, rz))
    return [
        commit_bm("CoopTimber", bm_t, mat_timber),
        commit_bm("CoopRoof", bm_m, mat_mabati),
        commit_bm("CoopWire", bm_w, mat_wire),
    ]


# ---------------------------------------------------------------------------
# OTHER 4 WORLD HERO ASSETS (WEF-05)
# ---------------------------------------------------------------------------

def build_school_bell_stand() -> List[Any]:
    mat_iron = make_solid_mat("SchoolBellIron", (0.14, 0.18, 0.22, 1.0), 0.48, 0.78)
    mat_bell = make_solid_mat("SchoolBellBronze", (0.68, 0.52, 0.20, 1.0), 0.34, 0.86)
    mat_wood = make_solid_mat("SchoolBellPlinth", (0.44, 0.40, 0.36, 1.0), 0.88)

    bm_i = bmesh.new()
    add_uv_box(bm_i, (1.15, 0.38, 0.12), (0.0, 0.0, 0.06))
    bm_s = bmesh.new()
    for sx in (-0.42, 0.42):
        add_cylinder_bm(bm_s, 0.04, 0.04, 2.35, 8, (sx, 0.0, 1.24))
    add_uv_box(bm_s, (1.02, 0.08, 0.08), (0.0, 0.0, 2.40))
    bm_b = bmesh.new()
    add_cylinder_bm(bm_b, 0.18, 0.10, 0.30, 12, (0.0, 0.0, 2.08))
    return [
        commit_bm("SchoolBellBase", bm_i, mat_wood),
        commit_bm("SchoolBellFrame", bm_s, mat_iron),
        commit_bm("SchoolBellBrass", bm_b, mat_bell),
    ]


def build_school_veranda_bench() -> List[Any]:
    t_tex = tex_timber(901)
    mat_wood = make_pbr_mat("SchoolBenchTimber", t_tex, roughness=0.76)
    mat_iron = make_solid_mat("SchoolBenchFrame", (0.16, 0.18, 0.20, 1.0), 0.50, 0.72)

    bm_w = bmesh.new()
    add_uv_box(bm_w, (1.85, 0.42, 0.05), (0.0, 0.0, 0.45))
    add_uv_box(bm_w, (1.85, 0.05, 0.26), (0.0, -0.20, 0.74))
    bm_i = bmesh.new()
    for lx in (-0.78, 0.78):
        for ly in (-0.17, 0.17):
            add_uv_box(bm_i, (0.045, 0.045, 0.44), (lx, ly, 0.22))
        add_uv_box(bm_i, (0.045, 0.045, 0.46), (lx, -0.20, 0.66))
    return [commit_bm("SchoolBenchWood", bm_w, mat_wood), commit_bm("SchoolBenchIron", bm_i, mat_iron)]


def build_lakeside_fishing_canoe() -> List[Any]:
    t_tex = tex_timber(910)
    mat_hull = make_solid_mat("CanoePaintedHull", (0.86, 0.78, 0.62, 1.0), 0.72)
    mat_band = make_solid_mat("CanoeCobaltBand", (0.13, 0.34, 0.62, 1.0), 0.64)
    mat_wood = make_pbr_mat("CanoeTimber", t_tex, roughness=0.80)

    bm_h = bmesh.new()
    # Tapered sewn-plank Uganda ssezzibwa hull
    rings = [
        (-2.2, 0.05, 0.26, 0.28),
        (-1.4, 0.42, 0.40, 0.04),
        (0.0, 0.56, 0.44, 0.00),
        (1.4, 0.42, 0.40, 0.04),
        (2.3, 0.05, 0.32, 0.36),
    ]
    uv = bm_h.loops.layers.uv.new("UVMap")
    prof_pts = []
    for x, w, h, z_off in rings:
        pts = [
            Vector((x, -w, z_off + h)),
            Vector((x, -w * 0.72, z_off + 0.04)),
            Vector((x, w * 0.72, z_off + 0.04)),
            Vector((x, w, z_off + h)),
        ]
        prof_pts.append([bm_h.verts.new(p) for p in pts])
    for i in range(len(prof_pts) - 1):
        r0, r1 = prof_pts[i], prof_pts[i + 1]
        for k in range(3):
            f = bm_h.faces.new((r0[k], r0[k + 1], r1[k + 1], r1[k]))
            for loop in f.loops:
                loop[uv].uv = (loop.vert.co.x * 0.25 + 0.5, loop.vert.co.z)
    # Close hull exterior depth thickness using thwarts & keel timber
    bm_b = bmesh.new()
    add_uv_box(bm_b, (4.3, 0.09, 0.09), (0.0, 0.0, 0.38))
    bm_w = bmesh.new()
    for tx in (-0.85, 0.0, 0.85):
        add_uv_box(bm_w, (0.22, 0.84, 0.04), (tx, 0.0, 0.32))
    # Oars
    add_cylinder_bm(bm_w, 0.02, 0.02, 2.4, 6, (0.15, 0.16, 0.38), (0.0, math.pi / 2, 0.12))
    o_hull = commit_bm("CanoeHull", bm_h, mat_hull)
    sol = o_hull.modifiers.new(name="HullThickness", type="SOLIDIFY")
    sol.thickness = 0.04
    sol.offset = 0.0
    bpy.context.view_layer.objects.active = o_hull
    bpy.ops.object.modifier_apply(modifier=sol.name)

    return [
        o_hull,
        commit_bm("CanoeTrim", bm_b, mat_band),
        commit_bm("CanoeThwartsOar", bm_w, mat_wood),
    ]


def build_papyrus_reed_clump() -> List[Any]:
    sprig_tex = tex_broadleaf_sprig(920)
    mat_stalk = make_solid_mat("PapyrusStalk", (0.26, 0.44, 0.18, 1.0), 0.72)
    mat_umbel = make_pbr_mat("PapyrusLeafUmbel", sprig_tex, roughness=0.66, alpha_cutout=True, double_sided=True)

    bm_s = bmesh.new()
    bm_u = bmesh.new()
    uv_l = bm_u.loops.layers.uv.new("UVMap")
    rng = random.Random(921)
    for _ in range(14):
        ox = rng.uniform(-0.35, 0.35)
        oy = rng.uniform(-0.35, 0.35)
        h = rng.uniform(1.45, 2.35)
        tilt_x = rng.uniform(-0.22, 0.22)
        tilt_y = rng.uniform(-0.22, 0.22)
        top = Vector((ox + tilt_x * h * 0.4, oy + tilt_y * h * 0.4, h))
        add_cylinder_bm(bm_s, 0.018, 0.010, h, 5, (ox * 0.6 + top.x * 0.4, oy * 0.6 + top.y * 0.4, h * 0.5), (tilt_y, -tilt_x, 0.0))
        r = 0.28
        verts = [
            bm_u.verts.new(top + Vector((-r, -r, 0.04))),
            bm_u.verts.new(top + Vector((r, -r, -0.02))),
            bm_u.verts.new(top + Vector((r, r, 0.04))),
            bm_u.verts.new(top + Vector((-r, r, -0.02))),
        ]
        f = bm_u.faces.new(verts)
        for loop, uvc in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            loop[uv_l].uv = uvc
    return [commit_bm("PapyrusStalks", bm_s, mat_stalk), commit_bm("PapyrusUmbels", bm_u, mat_umbel)]


def build_market_awning_stall() -> List[Any]:
    t_tex = tex_timber(930)
    a_tex = tex_striped_awning()
    mat_timber = make_pbr_mat("MarketStallTimber", t_tex, roughness=0.80)
    mat_awning = make_pbr_mat("MarketStallCanvas", a_tex, roughness=0.84)
    mat_basket = make_solid_mat("MarketEkibboBasket", (0.72, 0.56, 0.30, 1.0), 0.86)

    bm_t = bmesh.new()
    for px in (-1.15, 1.15):
        for py in (-0.65, 0.65):
            add_uv_box(bm_t, (0.08, 0.08, 2.25 if py < 0 else 2.05), (px, py, 1.12 if py < 0 else 1.02))
    add_uv_box(bm_t, (2.45, 1.05, 0.06), (0.0, 0.0, 0.82))
    bm_a = bmesh.new()
    add_uv_box(bm_a, (2.75, 1.75, 0.05), (0.0, 0.05, 2.22), rot_xyz=(0.18, 0.0, 0.0))
    bm_b = bmesh.new()
    for bx in (-0.65, 0.0, 0.65):
        add_cylinder_bm(bm_b, 0.14, 0.24, 0.18, 10, (bx, 0.0, 0.94))
    return [
        commit_bm("StallTimber", bm_t, mat_timber),
        commit_bm("StallAwning", bm_a, mat_awning),
        commit_bm("StallBaskets", bm_b, mat_basket),
    ]


def build_boda_shade_shelter() -> List[Any]:
    t_tex = tex_timber(940)
    m_alb, m_nrm = tex_mabati_variant((0.42, 0.44, 0.47), 0.35, 941)
    mat_timber = make_pbr_mat("BodaShelterTimber", t_tex, roughness=0.82)
    mat_mabati = make_pbr_mat("BodaShelterMabati", m_alb, normal_img=m_nrm, metallic=0.28, roughness=0.52)
    mat_stripe = make_solid_mat("BodaYellowSign", (0.88, 0.68, 0.14, 1.0), 0.62)

    bm_t = bmesh.new()
    for px in (-1.45, 1.45):
        for py in (-0.85, 0.85):
            add_uv_box(bm_t, (0.11, 0.11, 2.25 if py < 0 else 2.05), (px, py, 1.12 if py < 0 else 1.02))
    add_uv_box(bm_t, (2.6, 0.42, 0.06), (0.0, -0.52, 0.46))
    bm_m = bmesh.new()
    add_uv_box(bm_m, (3.45, 2.25, 0.06), (0.0, 0.0, 2.26), rot_xyz=(0.14, 0.0, 0.0))
    bm_s = bmesh.new()
    add_uv_box(bm_s, (3.1, 0.08, 0.34), (0.0, 0.88, 1.94))
    return [
        commit_bm("BodaTimber", bm_t, mat_timber),
        commit_bm("BodaMabati", bm_m, mat_mabati),
        commit_bm("BodaStageSign", bm_s, mat_stripe),
    ]


def build_ndere_thatch_rondavel() -> List[Any]:
    p_tex = tex_limewash_variant((0.84, 0.77, 0.66), 950)
    th_tex = tex_thatch(951)
    t_tex = tex_timber(952)
    mat_wall = make_pbr_mat("RondavelPlaster", p_tex, roughness=0.88)
    mat_thatch = make_pbr_mat("RondavelStrawRoof", th_tex, roughness=0.92)
    mat_timber = make_pbr_mat("RondavelTimber", t_tex, roughness=0.78)
    mat_plinth = make_solid_mat("RondavelPlinth", (0.42, 0.36, 0.30, 1.0), 0.90)

    bm_p = bmesh.new()
    add_cylinder_bm(bm_p, 2.45, 2.42, 0.24, 16, (0.0, 0.0, 0.12))
    bm_w = bmesh.new()
    add_cylinder_bm(bm_w, 2.15, 2.12, 2.35, 16, (0.0, 0.0, 0.24 + 1.175))
    bm_t = bmesh.new()
    add_uv_box(bm_t, (0.14, 0.96, 1.92), (2.12, 0.0, 0.24 + 0.96))
    bm_th = bmesh.new()
    # Stepped triple-tier Buganda reed thatch cone
    add_cylinder_bm(bm_th, 2.92, 2.15, 0.85, 16, (0.0, 0.0, 2.55))
    add_cylinder_bm(bm_th, 2.35, 1.25, 0.95, 16, (0.0, 0.0, 3.30))
    add_cylinder_bm(bm_th, 1.45, 0.08, 1.15, 16, (0.0, 0.0, 4.18))
    add_cylinder_bm(bm_th, 0.06, 0.02, 0.45, 8, (0.0, 0.0, 4.85))
    return [
        commit_bm("RondavelPlinth", bm_p, mat_plinth),
        commit_bm("RondavelWall", bm_w, mat_wall),
        commit_bm("RondavelDoor", bm_t, mat_timber),
        commit_bm("RondavelThatchRoof", bm_th, mat_thatch),
    ]


def build_ngoma_drum_set() -> List[Any]:
    th_tex = tex_thatch(960)
    t_tex = tex_timber(961)
    mat_mat = make_pbr_mat("NgomaReedMat", th_tex, roughness=0.90)
    mat_wood = make_pbr_mat("NgomaCarvedWood", t_tex, roughness=0.72)
    mat_hide = make_solid_mat("NgomaCowHide", (0.86, 0.78, 0.64, 1.0), 0.78)
    mat_lace = make_solid_mat("NgomaHideLacing", (0.28, 0.16, 0.10, 1.0), 0.85)

    bm_m = bmesh.new()
    add_cylinder_bm(bm_m, 1.18, 1.18, 0.04, 16, (0.0, 0.0, 0.02))
    bm_w = bmesh.new()
    bm_h = bmesh.new()
    bm_l = bmesh.new()
    drums = [
        (0.0, 0.0, 0.24, 0.15, 0.62),
        (-0.54, 0.35, 0.20, 0.12, 0.50),
        (0.54, 0.30, 0.18, 0.10, 0.82),
    ]
    for dx, dy, r_top, r_bot, h in drums:
        add_cylinder_bm(bm_w, r_bot, r_top, h, 12, (dx, dy, 0.04 + h * 0.5))
        add_cylinder_bm(bm_h, r_top * 0.96, r_top * 0.96, 0.03, 12, (dx, dy, 0.04 + h + 0.01))
        for k in range(6):
            a = (k / 6.0) * math.tau
            mx = dx + math.cos(a) * ((r_top + r_bot) * 0.5 + 0.01)
            my = dy + math.sin(a) * ((r_top + r_bot) * 0.5 + 0.01)
            add_uv_box(bm_l, (0.02, 0.02, h * 0.88), (mx, my, 0.04 + h * 0.5))
    return [
        commit_bm("NgomaMat", bm_m, mat_mat),
        commit_bm("NgomaShells", bm_w, mat_wood),
        commit_bm("NgomaHeads", bm_h, mat_hide),
        commit_bm("NgomaLacing", bm_l, mat_lace),
    ]


ASSETS_SPEC: List[Tuple[str, str, Callable[[], List[Any]]]] = [
    ("kampala_compound", "village-homestead-b", lambda: build_village_homestead("b")),
    ("kampala_compound", "village-homestead-c", lambda: build_village_homestead("c")),
    ("kampala_compound", "village-trading-kiosk", build_village_trading_kiosk),
    ("kampala_compound", "community-borehole", build_community_borehole),
    ("kampala_compound", "lusuku-grove-patch", build_lusuku_grove_patch),
    ("kampala_compound", "cassava-shamba-patch", build_cassava_shamba_patch),
    ("kampala_compound", "papaya-pawpaw-tree", build_papaya_pawpaw_tree),
    ("kampala_compound", "broadleaf-canopy-b", build_broadleaf_canopy_b),
    ("kampala_compound", "chicken-coop-shed", build_chicken_coop_shed),
    ("primary_schoolyard", "school-bell-stand", build_school_bell_stand),
    ("primary_schoolyard", "school-veranda-bench", build_school_veranda_bench),
    ("entebbe_lakeside", "lakeside-fishing-canoe", build_lakeside_fishing_canoe),
    ("entebbe_lakeside", "papyrus-reed-clump", build_papyrus_reed_clump),
    ("trading_centre", "market-awning-stall", build_market_awning_stall),
    ("trading_centre", "boda-shade-shelter", build_boda_shade_shelter),
    ("ndere_festival", "ndere-thatch-rondavel", build_ndere_thatch_rondavel),
    ("ndere_festival", "ngoma-drum-set", build_ngoma_drum_set),
]


def main() -> int:
    t0 = time.time()
    summary: List[Dict[str, Any]] = []

    for place_id, asset_id, builder in ASSETS_SPEC:
        clear_scene()
        objs = builder()
        bounds = ground_and_center_objects(bpy, objs, center_xy=True)
        enforce_material_culling(bpy)
        raw_dir = OUT_ROOT / place_id / "raw"
        report = build_lod_variants_and_export(bpy, objs, raw_dir, asset_id)
        report["placeId"] = place_id
        report["bounds"] = bounds
        summary.append(report)
        print(
            f"[generate_wef_world_kits] {place_id}/{asset_id}: "
            f"lod0={report['tiers']['lod0']['triangles']}t "
            f"lod1={report['tiers']['lod1']['triangles']}t "
            f"lod2={report['tiers']['lod2']['triangles']}t "
            f"h={bounds['height']}m"
        )

    OUT_ROOT.mkdir(parents=True, exist_ok=True)
    (OUT_ROOT / "raw_generation_report.json").write_text(
        json.dumps(summary, indent=2) + "\n", encoding="utf-8"
    )
    print(f"[generate_wef_world_kits] Generated {len(summary)} assets in {time.time() - t0:.2f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""
BAF-03 — Modular Ugandan Architecture & Household Props (bpy 4.2.23 LTS + Procedural PBR).

Produces 6 isolated, culturally authentic Village Compound assets matching SONKO's
reference homestead dimensions & identity (`src/scene3d/compoundArchitecture.ts`):
  - homestead-house      (Cream limewash plastered block + terracotta brick dado/pilasters
                          + corrugated iron mabati gable & veranda roof + gutter/downpipe
                          + recessed timber door + iron-barred windows + concrete veranda & steps)
  - timber-fence-module  (Reusable 3.2m eucalyptus paling fence section w/ rails & brick curb)
  - water-tank-polytank  (Ribbed 1,000L green Polytank on brick masonry stand w/ cap & brass tap)
  - jerrycan-pair        (Iconic yellow 20L Ugandan jerrycans w/ dust ring, molded ribs, handle & cap)
  - wooden-bench         (Hand-joined 3-plank courtyard timber bench w/ splayed braced legs)
  - clay-water-pot       (Ensuwa terracotta drinking pot w/ incised soot band, stand & wooden lid)

Outputs strictly to `assets-src/blender-prototype/baf03-compound/`.

Usage:
  LD_LIBRARY_PATH=/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu \
  PYTHONPATH=/tmp/sonko-bpy-env/site-packages \
  python3 scripts/blender/generate_baf03_arch_props.py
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
from mathutils import Matrix, Vector  # type: ignore

OUT_ROOT = Path("assets-src/blender-prototype/baf03-compound").resolve()


# ---------------------------------------------------------------------------
# Procedural PBR Material Helpers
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


def make_pbr_mat(name, albedo, rough_img=None, normal_img=None, metallic=0.0, roughness=0.72, normal_strength=0.9):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = True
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


def make_solid_mat(name, rgba, roughness=0.65, metallic=0.0):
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
# Architectural PBR Texture Generators
# ---------------------------------------------------------------------------

def create_plaster_textures(size: int = 512):
    """Warm East African cream limewash plaster with subtle red-murram splash staining near base."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(101)
    trowel = (
        0.5
        + 0.16 * np.sin(x * math.tau * 3.0 + 0.8 * np.cos(y * math.tau * 4.0))
        + 0.12 * np.cos(y * math.tau * 7.0 + x * math.tau * 2.0)
        + 0.10 * rng.normal(0.0, 0.35, (size, size))
    )
    trowel = np.clip(trowel, 0.0, 1.0)
    # Warm red-dust rain splash darkening near bottom UV (y < 0.25)
    splash = np.clip((0.28 - y) / 0.28, 0.0, 1.0) ** 1.4
    r = (0.83 + 0.08 * trowel) * (1 - splash * 0.28) + 0.44 * (splash * 0.28)
    g = (0.76 + 0.07 * trowel) * (1 - splash * 0.38) + 0.25 * (splash * 0.38)
    b = (0.64 + 0.06 * trowel) * (1 - splash * 0.46) + 0.16 * (splash * 0.46)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b
    rough = np.clip(0.84 + 0.12 * (1 - trowel), 0.72, 0.98)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba("LimewashPlasterAlbedo", rgba, "sRGB"),
        create_image_rgba("LimewashPlasterRough", r_rgba, "Non-Color"),
        create_image_rgba("LimewashPlasterNormal", height_to_normal_rgba(trowel, 6.0), "Non-Color"),
    )


def create_brick_textures(size: int = 512):
    """Kiln-fired Ugandan terracotta brickwork with recessed warm grey-brown mortar joints."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(202)
    rows, cols = 12.0, 6.0
    row_idx = np.floor(y * rows)
    x_shift = x * cols + 0.5 * (row_idx % 2)
    u_b = x_shift - np.floor(x_shift)
    v_b = (y * rows) - row_idx

    mortar = (u_b < 0.07) | (u_b > 0.93) | (v_b < 0.12) | (v_b > 0.88)
    col_id = np.floor(x_shift)
    cell_var = (np.sin(row_idx * 12.9898 + col_id * 78.233) * 43758.5453) % 1.0
    grit = np.clip(0.5 + 0.25 * rng.normal(0.0, 0.45, (size, size)), 0.0, 1.0)

    br = 0.46 + 0.18 * cell_var + 0.06 * grit
    bg = 0.21 + 0.09 * cell_var + 0.04 * grit
    bb = 0.13 + 0.05 * cell_var + 0.03 * grit

    mr, mg, mb = 0.50 + 0.08 * grit, 0.44 + 0.07 * grit, 0.37 + 0.06 * grit
    r = np.where(mortar, mr, br)
    g = np.where(mortar, mg, bg)
    b = np.where(mortar, mb, bb)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b

    rough = np.where(mortar, 0.95, np.clip(0.78 + 0.14 * (1 - grit), 0.72, 0.96))
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]

    height = np.where(mortar, 0.18 + 0.08 * grit, 0.78 + 0.22 * grit)
    return (
        create_image_rgba("TerracottaBrickAlbedo", rgba, "sRGB"),
        create_image_rgba("TerracottaBrickRough", r_rgba, "Non-Color"),
        create_image_rgba("TerracottaBrickNormal", height_to_normal_rgba(height, 14.0), "Non-Color"),
    )


def create_mabati_textures(size: int = 512):
    """Weathered Ugandan corrugated iron roofing (`mabati`) with crisp rib normals & warm rust tint."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(303)
    rib = 0.5 + 0.5 * np.sin(x * math.tau * 22.0)
    seam = np.clip(1.0 - np.abs(((y * 3.0) % 1.0) - 0.5) * 45.0, 0.0, 1.0)
    rust_noise = (
        0.5 + 0.3 * np.sin(x * 19.0 + y * 9.0) * np.cos(y * 13.0 - x * 7.0)
        + 0.2 * rng.normal(0.0, 0.35, (size, size))
    )
    rust = np.clip((rust_noise - 0.56) * 2.4 + seam * 0.55, 0.0, 0.85)

    # Muted galvanized blue-grey iron weathered with warm Kampala terracotta dust & rust edges
    sr = 0.44 + 0.10 * rib
    sg = 0.46 + 0.10 * rib
    sb = 0.49 + 0.10 * rib
    rr, rg, rb = 0.42, 0.22, 0.13

    r = sr * (1 - rust) + rr * rust
    g = sg * (1 - rust) + rg * rust
    b = sb * (1 - rust) + rb * rust

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b

    rough = np.clip(0.40 + 0.44 * rust, 0.34, 0.90)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]

    height = np.clip(rib * 0.88 - seam * 0.14, 0.0, 1.0)
    return (
        create_image_rgba("MabatiRoofAlbedo", rgba, "sRGB"),
        create_image_rgba("MabatiRoofRough", r_rgba, "Non-Color"),
        create_image_rgba("MabatiRoofNormal", height_to_normal_rgba(height, 18.0), "Non-Color"),
    )


def create_timber_textures(size: int = 512, seed: int = 404, darker: bool = False):
    """Warm East African hardwood / eucalyptus weathered vertical timber grain."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    grain = (
        0.5
        + 0.16 * np.sin(x * math.tau * 11.0 + 0.8 * np.sin(y * math.tau * 2.0))
        + 0.08 * np.sin(x * math.tau * 29.0 + y * 3.0)
        + 0.07 * rng.normal(0.0, 0.25, (size, size))
    )
    grain = np.clip(grain, 0.0, 1.0)
    k = 0.78 if darker else 1.0
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = (0.34 + 0.15 * grain) * k
    rgba[..., 1] = (0.22 + 0.10 * grain) * k
    rgba[..., 2] = (0.12 + 0.06 * grain) * k

    rough = np.clip(0.74 + 0.14 * (1 - grain), 0.64, 0.92)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba("TimberAlbedo", rgba, "sRGB"),
        create_image_rgba("TimberRough", r_rgba, "Non-Color"),
        create_image_rgba("TimberNormal", height_to_normal_rgba(grain, 5.0), "Non-Color"),
    )


def create_clay_pot_textures(size: int = 256):
    """Burnished terracotta clay with traditional dark soot belly band (`ensuwa`)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(505)
    wheel = 0.5 + 0.20 * np.sin(y * math.tau * 34.0) + 0.14 * rng.normal(0.0, 0.35, (size, size))
    wheel = np.clip(wheel, 0.0, 1.0)
    # Incised geometric triangle motif soot band around mid-belly
    band = (y > 0.36) & (y < 0.52)
    zig = (np.abs(((x * 16.0) % 1.0) - 0.5) * 2.0) < ((y - 0.36) / 0.16)
    soot = np.where(band & zig, 0.72, np.where(band, 0.32, 0.0))

    r = (0.50 + 0.16 * wheel) * (1 - soot * 0.72) + 0.14 * (soot * 0.72)
    g = (0.24 + 0.09 * wheel) * (1 - soot * 0.72) + 0.09 * (soot * 0.72)
    b = (0.14 + 0.05 * wheel) * (1 - soot * 0.72) + 0.07 * (soot * 0.72)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b
    rough = np.clip(0.76 + 0.12 * soot - 0.06 * wheel, 0.64, 0.94)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba("EnsuwaClayAlbedo", rgba, "sRGB"),
        create_image_rgba("EnsuwaClayRough", r_rgba, "Non-Color"),
    )


# ---------------------------------------------------------------------------
# Box/Cylinder Mesh Helpers (clean world-scale box UVs!)
# ---------------------------------------------------------------------------

def add_uv_box(name, size_xyz, loc_xyz, mat, rot_xyz=(0.0, 0.0, 0.0), uv_scale=0.5, bm_target=None):
    sx, sy, sz = size_xyz
    bm = bm_target if bm_target is not None else bmesh.new()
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
    if bm_target is not None:
        return None
    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def add_lathe_object(name, profile_rz, segs, mat, loc=(0.0, 0.0, 0.0)):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rings = []
    n = len(profile_rz)
    for i, (r, z) in enumerate(profile_rz):
        v_coord = i / max(1, n - 1)
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            p = Vector((loc[0] + math.cos(a) * r, loc[1] + math.sin(a) * r, loc[2] + z))
            ring.append(bm.verts.new(p))
        rings.append((ring, v_coord))

    for i in range(n - 1):
        r0, v0 = rings[i]
        r1, v1 = rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            u0, u1 = s / segs, (s + 1) / segs
            for loop, uvc in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv].uv = uvc
            f.smooth = True

    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


# ---------------------------------------------------------------------------
# 1. Modular Ugandan Homestead House & Veranda (matches compoundArchitecture.ts!)
#    Local coords: Z-up, front veranda faces +X (East), centered at X=0, Y=0.
# ---------------------------------------------------------------------------

def build_homestead_house(cfg: dict) -> None:
    ts = cfg["texSize"]
    p_alb, p_rgh, p_nrm = create_plaster_textures(ts)
    b_alb, b_rgh, b_nrm = create_brick_textures(ts)
    m_alb, m_rgh, m_nrm = create_mabati_textures(ts)
    t_alb, t_rgh, t_nrm = create_timber_textures(ts, seed=404, darker=False)

    mat_plaster = make_pbr_mat("HouseLimewashPlaster", p_alb, p_rgh, p_nrm, roughness=0.88, normal_strength=0.65)
    mat_brick = make_pbr_mat("HouseTerracottaBrick", b_alb, b_rgh, b_nrm, roughness=0.84, normal_strength=1.0)
    mat_mabati = make_pbr_mat("HouseMabatiRoof", m_alb, m_rgh, m_nrm, metallic=0.22, roughness=0.58, normal_strength=0.85)
    mat_timber = make_pbr_mat("HouseTimberTrim", t_alb, t_rgh, t_nrm, roughness=0.72, normal_strength=0.75)
    mat_concrete = make_solid_mat("HouseConcreteScreed", (0.42, 0.39, 0.36, 1.0), 0.90)
    mat_iron = make_solid_mat("HouseSecurityIron", (0.12, 0.13, 0.14, 1.0), 0.48, metallic=0.75)
    mat_glass = make_solid_mat("HouseWindowGlass", (0.09, 0.14, 0.18, 1.0), 0.18, metallic=0.22)

    # Raised concrete veranda deck (5.2m x 8.0m) + broad steps facing +X
    bm_c = bmesh.new()
    add_uv_box("VerandaDeck", (5.2, 8.0, 0.30), (0.0, 0.0, 0.15), mat_concrete, bm_target=bm_c)
    add_uv_box("VerandaApron", (5.30, 8.10, 0.08), (0.0, 0.0, 0.04), mat_concrete, bm_target=bm_c)
    add_uv_box("Step1", (0.44, 2.20, 0.16), (2.78, 0.20, 0.08), mat_concrete, bm_target=bm_c)
    add_uv_box("Step2", (0.34, 2.34, 0.09), (3.12, 0.20, 0.045), mat_concrete, bm_target=bm_c)
    # Concrete window sills & column caps
    for wy in (-2.0, 2.0):
        add_uv_box("SillE", (0.18, 1.18, 0.07), (0.86, wy, 1.24), mat_concrete, bm_target=bm_c)
    cm = bpy.data.meshes.new("HouseConcreteMesh")
    bm_c.to_mesh(cm)
    bm_c.free()
    c_obj = bpy.data.objects.new("HouseConcrete", cm)
    c_obj.data.materials.append(mat_concrete)
    bpy.context.collection.objects.link(c_obj)

    # Main plastered block (3.4m x 7.6m x 2.95m) shifted West inside deck footprint
    bm_p = bmesh.new()
    add_uv_box("MainBlock", (3.40, 7.60, 2.95), (-0.90, 0.0, 0.30 + 1.475), mat_plaster, uv_scale=0.32, bm_target=bm_p)
    # Attached North-West kitchen wing silhouette (Blender +Y -> Three.js -Z North)
    add_uv_box("KitchenWing", (3.10, 2.35, 2.36), (-1.45, 4.95, 0.22 + 1.18), mat_plaster, uv_scale=0.35, bm_target=bm_p)
    pm = bpy.data.meshes.new("HousePlasterMesh")
    bm_p.to_mesh(pm)
    bm_p.free()
    p_obj = bpy.data.objects.new("HousePlasterWalls", pm)
    p_obj.data.materials.append(mat_plaster)
    bpy.context.collection.objects.link(p_obj)

    # Terracotta brick dado wainscot, corner pilasters, veranda plinths & triangular gables
    bm_b = bmesh.new()
    add_uv_box("BrickDado", (3.46, 7.66, 0.42), (-0.90, 0.0, 0.30 + 0.21), mat_brick, uv_scale=0.65, bm_target=bm_b)
    add_uv_box("KitchenDado", (3.16, 2.41, 0.36), (-1.45, 4.95, 0.22 + 0.18), mat_brick, uv_scale=0.65, bm_target=bm_b)
    for px in (-2.60, 0.80):
        for py in (-3.78, 3.78):
            add_uv_box("Pilaster", (0.24, 0.24, 2.98), (px, py, 0.30 + 1.49), mat_brick, uv_scale=0.75, bm_target=bm_b)
    # 4 veranda brick column plinths facing +X
    veranda_ys = (-3.55, -1.20, 1.20, 3.55)
    for py in veranda_ys:
        add_uv_box("ColPlinth", (0.34, 0.34, 0.42), (2.34, py, 0.30 + 0.21), mat_brick, uv_scale=0.8, bm_target=bm_b)

    # Triangular brick gable ends supporting main roof
    for gy in (-3.70, 3.70):
        v0 = bm_b.verts.new((-2.62, gy, 3.25))
        v1 = bm_b.verts.new((0.82, gy, 3.25))
        v2 = bm_b.verts.new((-0.90, gy, 4.48))
        v3 = bm_b.verts.new((-2.62, gy + (0.20 if gy < 0 else -0.20), 3.25))
        v4 = bm_b.verts.new((0.82, gy + (0.20 if gy < 0 else -0.20), 3.25))
        v5 = bm_b.verts.new((-0.90, gy + (0.20 if gy < 0 else -0.20), 4.48))
        for fverts in [(v0, v1, v2), (v5, v4, v3), (v0, v3, v5, v2), (v1, v2, v5, v4)]:
            bm_b.faces.new(fverts)
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    uv_b = bm_b.loops.layers.uv.get("UVMap") or bm_b.loops.layers.uv.new("UVMap")
    for f in bm_b.faces:
        if all(l[uv_b].uv.length == 0 for l in f.loops):
            for l in f.loops:
                l[uv_b].uv = (l.vert.co.x * 0.65, l.vert.co.z * 0.65)
    brm = bpy.data.meshes.new("HouseBrickMesh")
    bm_b.to_mesh(brm)
    bm_b.free()
    b_obj = bpy.data.objects.new("HouseBrickWork", brm)
    b_obj.data.materials.append(mat_brick)
    bpy.context.collection.objects.link(b_obj)

    # Timber columns, header beam, door, window frames, fascia & rafters
    bm_t = bmesh.new()
    for py in veranda_ys:
        add_uv_box("ColPost", (0.14, 0.14, 1.82), (2.34, py, 0.72 + 0.91), mat_timber, bm_target=bm_t)
    # Positioned cleanly beneath the sloped veranda mabati roof (VerandaRoof z≈2.74 at x=2.34)
    add_uv_box("HeaderBeam", (0.15, 7.60, 0.15), (2.34, 0.0, 2.55), mat_timber, bm_target=bm_t)
    # Recessed paneled front door + transom frame
    add_uv_box("DoorFrame", (0.14, 1.08, 2.26), (0.81, 0.20, 0.30 + 1.13), mat_timber, bm_target=bm_t)
    add_uv_box("DoorLeaf", (0.08, 0.94, 1.88), (0.83, 0.20, 0.30 + 0.94), mat_timber, bm_target=bm_t)
    # East facade fascia & exposed rafters
    add_uv_box("EastFascia", (0.06, 8.56, 0.20), (3.08, 0.0, 2.48), mat_timber, bm_target=bm_t)
    if cfg["detail"]:
        for ry in np.linspace(-3.9, 3.9, 9):
            add_uv_box("Rafter", (2.25, 0.07, 0.08), (1.88, float(ry), 2.71), mat_timber, rot_xyz=(0.0, 0.24, 0.0), bm_target=bm_t)
    tm = bpy.data.meshes.new("HouseTimberMesh")
    bm_t.to_mesh(tm)
    bm_t.free()
    t_obj = bpy.data.objects.new("HouseTimber", tm)
    t_obj.data.materials.append(mat_timber)
    bpy.context.collection.objects.link(t_obj)

    # Recessed dark glass windows + wrought-iron burglar bars (iconic Ugandan home detail!)
    bm_g = bmesh.new()
    bm_i = bmesh.new()
    for wy in (-2.0, 2.0):
        add_uv_box("WinGlassE", (0.06, 1.02, 1.00), (0.82, wy, 1.78), mat_glass, bm_target=bm_g)
        add_uv_box("WinFrameTop", (0.10, 1.12, 0.06), (0.84, wy, 2.30), mat_iron, bm_target=bm_i)
        add_uv_box("WinFrameBot", (0.10, 1.12, 0.06), (0.84, wy, 1.28), mat_iron, bm_target=bm_i)
        for bx in np.linspace(-0.42, 0.42, 4):
            add_uv_box("BurglarBarV", (0.025, 0.025, 1.02), (0.86, wy + float(bx), 1.78), mat_iron, bm_target=bm_i)
        for bz in (1.56, 1.98):
            add_uv_box("BurglarBarH", (0.025, 1.02, 0.025), (0.86, wy, bz), mat_iron, bm_target=bm_i)
    # South gable window (Blender -Y -> Three.js +Z South)
    add_uv_box("WinGlassS", (1.02, 0.06, 0.96), (-0.90, -3.81, 1.78), mat_glass, bm_target=bm_g)
    # Rainwater gutter & downpipe leading toward South water tank corner (Blender -Y -> Three.js +Z)
    add_uv_box("Gutter", (0.12, 8.60, 0.11), (3.16, 0.0, 2.46), mat_iron, bm_target=bm_i)
    add_uv_box("Downpipe", (0.08, 0.08, 1.05), (3.08, -4.18, 1.96), mat_iron, bm_target=bm_i)
    gm = bpy.data.meshes.new("HouseGlassMesh")
    bm_g.to_mesh(gm)
    bm_g.free()
    g_obj = bpy.data.objects.new("HouseWindowsGlass", gm)
    g_obj.data.materials.append(mat_glass)
    bpy.context.collection.objects.link(g_obj)
    im = bpy.data.meshes.new("HouseIronMesh")
    bm_i.to_mesh(im)
    bm_i.free()
    i_obj = bpy.data.objects.new("HouseIronGutter", im)
    i_obj.data.materials.append(mat_iron)
    bpy.context.collection.objects.link(i_obj)

    # Corrugated Iron (`mabati`) Gable Roof + Veranda Lean-to + Kitchen Shed Roof
    bm_m = bmesh.new()
    # Main gable slopes (West & East)
    add_uv_box("RoofWest", (2.46, 8.62, 0.05), (-1.94, 0.0, 3.82), mat_mabati, rot_xyz=(0.0, -0.58, 0.0), uv_scale=0.65, bm_target=bm_m)
    add_uv_box("RoofEast", (2.46, 8.62, 0.05), (0.14, 0.0, 3.82), mat_mabati, rot_xyz=(0.0, 0.58, 0.0), uv_scale=0.65, bm_target=bm_m)
    add_uv_box("RidgeCap", (0.28, 8.66, 0.08), (-0.90, 0.0, 4.52), mat_mabati, uv_scale=0.5, bm_target=bm_m)
    # Veranda front slope (+X), lifted cleanly above header beam & rafters
    add_uv_box("VerandaRoof", (2.68, 8.54, 0.048), (1.84, 0.0, 2.86), mat_mabati, rot_xyz=(0.0, 0.24, 0.0), uv_scale=0.65, bm_target=bm_m)
    # Kitchen lean-to roof sloping downward to North (Blender +Y)
    add_uv_box("KitchenRoof", (3.56, 2.84, 0.048), (-1.45, 4.95, 2.66), mat_mabati, rot_xyz=(-0.14, 0.0, 0.0), uv_scale=0.65, bm_target=bm_m)
    mm = bpy.data.meshes.new("HouseMabatiMesh")
    bm_m.to_mesh(mm)
    bm_m.free()
    m_obj = bpy.data.objects.new("HouseMabatiRoof", mm)
    m_obj.data.materials.append(mat_mabati)
    bpy.context.collection.objects.link(m_obj)


# ---------------------------------------------------------------------------
# 2. Reusable Timber Fence Module (3.2m section)
# ---------------------------------------------------------------------------

def build_timber_fence(cfg: dict) -> None:
    ts = cfg["texSize"]
    t_alb, t_rgh, t_nrm = create_timber_textures(ts, seed=606, darker=True)
    b_alb, b_rgh, b_nrm = create_brick_textures(ts)
    mat_timber = make_pbr_mat("FenceTimber", t_alb, t_rgh, t_nrm, roughness=0.84, normal_strength=0.95)
    mat_brick = make_pbr_mat("FenceBrickCurb", b_alb, b_rgh, b_nrm, roughness=0.88, normal_strength=0.9)

    bm_t = bmesh.new()
    rng = random.Random(612)
    # Low weathered brick foundation curb
    add_uv_box("FenceCurb", (3.20, 0.22, 0.20), (0.0, 0.0, 0.10), mat_brick, uv_scale=0.9)
    # Main stout corner posts
    for px in (-1.52, 0.0, 1.52):
        add_uv_box("Post", (0.11, 0.11, 1.48), (px, 0.0, 0.74), mat_timber, bm_target=bm_t)
    # Two horizontal rails
    for rz in (0.56, 1.12):
        add_uv_box("Rail", (3.14, 0.05, 0.08), (0.0, 0.04, rz), mat_timber, bm_target=bm_t)
    # Irregular vertical eucalyptus palings (hand-built rural Ugandan feel!)
    n_palings = cfg["palings"]
    for i in range(n_palings):
        px = -1.42 + (i / max(1, n_palings - 1)) * 2.84
        ph = rng.uniform(1.06, 1.24)
        tilt = rng.uniform(-0.025, 0.025)
        add_uv_box("Paling", (0.095, 0.028, ph), (px, -0.02, 0.20 + ph * 0.5), mat_timber, rot_xyz=(0.0, tilt, 0.0), bm_target=bm_t)
    tm = bpy.data.meshes.new("FenceTimberMesh")
    bm_t.to_mesh(tm)
    bm_t.free()
    t_obj = bpy.data.objects.new("TimberFencePalings", tm)
    t_obj.data.materials.append(mat_timber)
    bpy.context.collection.objects.link(t_obj)


# ---------------------------------------------------------------------------
# 3. 1,000L Ribbed Green Polytank Water Tank on Brick Masonry Stand
# ---------------------------------------------------------------------------

def build_water_tank(cfg: dict) -> None:
    b_alb, b_rgh, b_nrm = create_brick_textures(cfg["texSize"])
    mat_brick = make_pbr_mat("TankBrickStand", b_alb, b_rgh, b_nrm, roughness=0.88, normal_strength=0.9)
    mat_slab = make_solid_mat("TankConcreteCap", (0.45, 0.42, 0.39, 1.0), 0.90)
    mat_poly = make_solid_mat("PolytankGreen", (0.10, 0.28, 0.17, 1.0), 0.46, metallic=0.04)
    mat_lid = make_solid_mat("PolytankLidDark", (0.07, 0.13, 0.09, 1.0), 0.52)
    mat_brass = make_solid_mat("TankBrassTap", (0.72, 0.54, 0.22, 1.0), 0.34, metallic=0.82)

    add_uv_box("BrickStand", (1.20, 1.20, 0.44), (0.0, 0.0, 0.22), mat_brick, uv_scale=0.85)
    add_uv_box("ConcreteCap", (1.28, 1.28, 0.07), (0.0, 0.0, 0.475), mat_slab)

    # Ribbed cylindrical drum profile
    profile = [
        (0.0, 0.51),
        (0.51, 0.51),
        (0.53, 0.62),
        (0.505, 0.68),
        (0.535, 0.72),
        (0.505, 0.92),
        (0.535, 0.96),
        (0.505, 1.18),
        (0.535, 1.22),
        (0.505, 1.48),
        (0.42, 1.62),
        (0.24, 1.68),
        (0.20, 1.72),
        (0.0, 1.72),
    ]
    add_lathe_object("PolytankDrum", profile, segs=cfg["segs"], mat=mat_poly)
    add_lathe_object("PolytankLid", [(0.0, 1.71), (0.23, 1.71), (0.23, 1.80), (0.19, 1.82), (0.0, 1.82)], segs=18, mat=mat_lid)
    add_uv_box("BrassSpigot", (0.14, 0.04, 0.04), (0.58, 0.0, 0.59), mat_brass)
    add_uv_box("BrassSpout", (0.04, 0.04, 0.07), (0.64, 0.0, 0.56), mat_brass)


# ---------------------------------------------------------------------------
# 4. Pair of Yellow 20L Ugandan Jerrycans
# ---------------------------------------------------------------------------

def build_jerrycan_pair(cfg: dict) -> None:
    mat_y1 = make_solid_mat("JerrycanYellowClean", (0.86, 0.64, 0.11, 1.0), 0.44)
    mat_y2 = make_solid_mat("JerrycanYellowWeathered", (0.76, 0.52, 0.12, 1.0), 0.56)
    mat_cap = make_solid_mat("JerrycanCapBlack", (0.09, 0.09, 0.09, 1.0), 0.52)

    def add_can(prefix, ox, oy, yaw, mat_body):
        bm = bmesh.new()
        add_uv_box(f"{prefix}Body", (0.26, 0.20, 0.36), (0.0, 0.0, 0.18), mat_body, bm_target=bm)
        add_uv_box(f"{prefix}Rib1", (0.28, 0.22, 0.018), (0.0, 0.0, 0.12), mat_body, bm_target=bm)
        add_uv_box(f"{prefix}Rib2", (0.28, 0.22, 0.018), (0.0, 0.0, 0.24), mat_body, bm_target=bm)
        add_uv_box(f"{prefix}Shoulder", (0.15, 0.14, 0.06), (-0.04, 0.0, 0.38), mat_body, bm_target=bm)
        add_uv_box(f"{prefix}Handle", (0.135, 0.036, 0.032), (0.055, 0.0, 0.405), mat_body, bm_target=bm)
        add_uv_box(f"{prefix}HandlePost", (0.036, 0.036, 0.065), (0.105, 0.0, 0.375), mat_body, bm_target=bm)
        if cfg["bevel"]:
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.010, segments=1, affect="EDGES", clamp_overlap=True)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((ox, oy, 0.0)) @ Matrix.Rotation(yaw, 4, "Z"), verts=bm.verts)
        mesh = bpy.data.meshes.new(f"{prefix}Mesh")
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(prefix, mesh)
        obj.data.materials.append(mat_body)
        bpy.context.collection.objects.link(obj)
        # Black cap
        cap_p = Vector((ox, oy, 0.0)) + Matrix.Rotation(yaw, 3, "Z") @ Vector((-0.065, 0.0, 0.425))
        add_uv_box(f"{prefix}Cap", (0.058, 0.058, 0.038), tuple(cap_p), mat_cap, rot_xyz=(0.0, 0.0, yaw))

    add_can("JerrycanA", -0.17, 0.0, 0.18, mat_y1)
    add_can("JerrycanB", 0.16, 0.10, -0.52, mat_y2)


# ---------------------------------------------------------------------------
# 5. Courtyard Timber Bench
# ---------------------------------------------------------------------------

def build_wooden_bench(cfg: dict) -> None:
    t_alb, t_rgh, t_nrm = create_timber_textures(cfg["texSize"], seed=707, darker=False)
    mat_wood = make_pbr_mat("BenchTimber", t_alb, t_rgh, t_nrm, roughness=0.76, normal_strength=0.8)

    bm = bmesh.new()
    # 3 beveled seat planks
    for sy in (-0.125, 0.0, 0.125):
        add_uv_box("SeatPlank", (1.42, 0.11, 0.042), (0.0, sy, 0.44), mat_wood, bm_target=bm)
    # 4 slightly splayed sturdy legs + side aprons + lower stretcher
    for lx in (-0.54, 0.54):
        add_uv_box("Apron", (0.06, 0.34, 0.08), (lx, 0.0, 0.385), mat_wood, bm_target=bm)
        for ly, sgn in ((-0.135, -1.0), (0.135, 1.0)):
            add_uv_box("Leg", (0.065, 0.065, 0.42), (lx, ly, 0.21), mat_wood, rot_xyz=(sgn * 0.06, 0.0, 0.0), bm_target=bm)
    add_uv_box("Stretcher", (1.08, 0.055, 0.055), (0.0, 0.0, 0.16), mat_wood, bm_target=bm)
    if cfg["bevel"]:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.005, segments=1, affect="EDGES", clamp_overlap=True)
    mesh = bpy.data.meshes.new("WoodenBenchMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("CourtyardWoodenBench", mesh)
    obj.data.materials.append(mat_wood)
    bpy.context.collection.objects.link(obj)


# ---------------------------------------------------------------------------
# 6. Traditional Ugandan Clay Water Pot (`Ensuwa`)
# ---------------------------------------------------------------------------

def build_clay_pot(cfg: dict) -> None:
    c_alb, c_rgh = create_clay_pot_textures(cfg["texSize"])
    mat_clay = make_pbr_mat("EnsuwaTerracotta", c_alb, c_rgh, roughness=0.78)
    mat_lid = make_solid_mat("EnsuwaWoodLid", (0.38, 0.26, 0.15, 1.0), 0.84)
    mat_ring = make_solid_mat("EnsuwaStrawRing", (0.48, 0.37, 0.20, 1.0), 0.92)

    # Woven straw base stabilizer ring
    add_lathe_object("StrawBaseRing", [(0.11, 0.0), (0.16, 0.0), (0.17, 0.03), (0.15, 0.055), (0.10, 0.045)], segs=cfg["segs"], mat=mat_ring)
    # Smooth hand-thrown round-bellied clay pot
    pot_profile = [
        (0.0, 0.03),
        (0.11, 0.04),
        (0.165, 0.085),
        (0.215, 0.145),
        (0.248, 0.21),
        (0.262, 0.275),
        (0.254, 0.34),
        (0.228, 0.40),
        (0.185, 0.452),
        (0.140, 0.495),
        (0.126, 0.538),
        (0.145, 0.568),
        (0.158, 0.588),
        (0.145, 0.602),
        (0.118, 0.565),
        (0.112, 0.44),
    ]
    add_lathe_object("EnsuwaClayPot", pot_profile, segs=cfg["segs"], mat=mat_clay)
    add_lathe_object("WoodenCoverLid", [(0.0, 0.602), (0.165, 0.602), (0.155, 0.625), (0.04, 0.635), (0.035, 0.665), (0.0, 0.665)], segs=16, mat=mat_lid)


# ---------------------------------------------------------------------------
# Stats, Thumbnail Renderer & Export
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


def render_thumbnail_cycles(out_png: Path, bounds_min: Vector, bounds_max: Vector, front_x: bool = False, res: int = 384, samples: int = 16):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.04
    scene.cycles.sample_clamp_indirect = 2.0
    scene.cycles.use_denoising = False
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Standard"

    world = bpy.data.worlds.new("ThumbWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.045, 0.048, 0.054, 1.0)
        bg.inputs["Strength"].default_value = 0.90

    center = (bounds_min + bounds_max) * 0.5
    size = bounds_max - bounds_min
    radius = max(0.32, size.length * 0.5)
    disc_r = max(0.55, max(size.x, size.y) * 0.62)
    bpy.ops.mesh.primitive_cylinder_add(radius=disc_r, depth=0.025, location=(center.x, center.y, -0.0125))
    floor = bpy.context.active_object
    floor.data.materials.append(make_solid_mat("ThumbFloor", (0.052, 0.050, 0.048, 1.0), 0.96))

    cam_data = bpy.data.cameras.new("ThumbCam")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new("ThumbCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = radius * 2.35
    if front_x:
        cam_pos = center + Vector((dist * 0.92, -dist * 0.68, dist * 0.28))
    else:
        cam_pos = center + Vector((dist * 0.68, -dist * 0.92, dist * 0.30))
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

    scale_e = max(12.0, radius * radius * 44.0)
    add_area("Key", center + Vector((radius * 2.4, -radius * 1.6, radius * 2.2)), scale_e, (1.0, 0.93, 0.82), radius * 2.2)
    add_area("Fill", center + Vector((-radius * 2.0, -radius * 1.4, radius * 1.2)), scale_e * 0.48, (0.78, 0.88, 1.0), radius * 2.4)
    add_area("Rim", center + Vector((-radius * 1.0, radius * 2.2, radius * 1.8)), scale_e * 0.65, (1.0, 0.88, 0.72), radius * 1.8)

    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)


def run_asset(asset_id, dir_name, display_name, builder, tiers, front_x=False):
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
        print(f"[BAF-03 ARCH/PROP] {dir_name}/{tier_name}: {results[tier_name]['kb']} KB, {stats['totalTriangles']} tris, h={stats['blenderZUpBoundsMeters']['height']}m ({gen_ms} ms)")

        if tier_name == "lod0":
            render_thumbnail_cycles(asset_dir / "thumb.png", Vector(stats["blenderZUpBoundsMeters"]["min"]), Vector(stats["blenderZUpBoundsMeters"]["max"]), front_x=front_x)

    report = {
        "milestone": "BAF-03",
        "method": "Modular bpy 4.2.23 LTS + Procedural PBR (BAF-03 Architecture & Props)",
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
        "baf03_homestead_house", "homestead-house", "Ugandan Homestead House & Veranda (BAF-03)", build_homestead_house,
        {"lod0": {"texSize": 512, "detail": True}, "lod1": {"texSize": 256, "detail": False}},
        front_x=True,
    )
    run_asset(
        "baf03_timber_fence_module", "timber-fence-module", "Timber Paling Fence Module (BAF-03)", build_timber_fence,
        {"lod0": {"texSize": 256, "palings": 20}, "lod1": {"texSize": 128, "palings": 12}},
    )
    run_asset(
        "baf03_water_tank_polytank", "water-tank-polytank", "Polytank 1,000L Water Tank & Stand (BAF-03)", build_water_tank,
        {"lod0": {"texSize": 256, "segs": 24}, "lod1": {"texSize": 128, "segs": 14}},
    )
    run_asset(
        "baf03_jerrycan_pair", "jerrycan-pair", "20L Yellow Jerrycan Pair (BAF-03)", build_jerrycan_pair,
        {"lod0": {"texSize": 128, "bevel": True}, "lod1": {"texSize": 128, "bevel": False}},
    )
    run_asset(
        "baf03_wooden_bench", "wooden-bench", "Courtyard Timber Bench (BAF-03)", build_wooden_bench,
        {"lod0": {"texSize": 256, "bevel": True}, "lod1": {"texSize": 128, "bevel": False}},
    )
    run_asset(
        "baf03_clay_water_pot", "clay-water-pot", "Ensuwa Clay Water Pot (BAF-03)", build_clay_pot,
        {"lod0": {"texSize": 256, "segs": 24}, "lod1": {"texSize": 128, "segs": 14}},
    )
    return 0


if __name__ == "__main__":
    code = main()
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(code)

#!/usr/bin/env python3
"""
BAF-03 Extension — Professional Living Ugandan Village Asset Suite
(Blender bpy 4.2.23 LTS + Geometry Nodes + 512px Procedural PBR).

Directly extends the visual grammar, textures, proportions, roughness response,
and organic craft of the accepted BAF-03 reference prototypes:
  - scripts/blender/generate_baf03_arch_props.py
  - scripts/blender/generate_baf03_flora.py

All assets are strictly grounded (minZ = 0), single-sided opaque except alpha-clipped
foliage cards, UV-mapped at consistent world scale, and exported across LOD0/LOD1/LOD2
into `assets-src/worlds/kampala_compound/raw/`.

Assets generated:
  1. village-homestead-b    — Neighbor family home (warm ochre-cream limewash + brick dado/pilasters
                              + terracotta-rust weathered mabati gable/veranda roof + gutter/downpipe
                              + iron-barred windows + exposed rafters + recessed paneled door)
  2. village-homestead-c    — L-wing rural family home (sandstone-cream plaster + brick dado/gables
                              + slate-charcoal mabati gable & kitchen wing + veranda columns & steps)
  3. village-trading-kiosk  — Roadside Ugandan timber/brick `duka` kiosk (corrugated awning,
                              slatted counter, shuttered window, painted geometric band, soda crates,
                              grain sacks, woven ekibbo basket)
  4. community-borehole     — Octagonal concrete apron w/ brick curb, drainage trough & iconic
                              red/blue enameled cast-iron hand-pump standpipe
  5. chicken-coop-shed      — Raised timber & mabati poultry house on brick footing pads w/ ramp,
                              nest box wing, wire opening, feed trough & rafters
  6. granary-crib           — Raised Ugandan timber/thatch maize & millet granary store on forked posts
  7. lusuku-grove-patch     — Multi-stem mature + sucker Ugandan matooke plantation clump using
                              BAF-03 fibrous pseudostems, torn arched blades, hanging bunches & buds
  8. broadleaf-canopy-b     — Spreading East African mango/fig shade tree using BAF-03 flared roots,
                              branching tubes & Geometry Nodes layered sprig cards (warm olive tint)
  9. papaya-pawpaw-tree     — Ringed tapered pawpaw trunk, clustered green/amber fruit & arching
                              palmate cutout leaf crown
 10. cassava-shamba-patch   — Furrowed red-murram soil ridges planted w/ branched woody cassava stems
                              & fanned palmate foliage clusters
 11. village-boundary-hedge — Natural East African live ficus/hibiscus compound hedge on mulched earth
 12. village-hen            — Organic sculpted Ugandan village chicken (body, folded wings, neck, comb,
                              beak, tail, legs) w/ speckled plumage texture

Usage:
  LD_LIBRARY_PATH=/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu \
  PYTHONPATH=/tmp/sonko-bpy-env/site-packages \
  python3 scripts/blender/generate_living_village_baf03.py [--thumbs]
"""

from __future__ import annotations

import argparse
import json
import math
import random
import sys
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from wef_asset_pipeline import (  # noqa: E402
    DEFAULT_LOD_RATIOS,
    build_lod_variants_and_export,
    enforce_material_culling,
    ground_and_center_objects,
    try_import_bpy,
)

bpy = try_import_bpy("/tmp/sonko-bpy-env")
import bmesh  # type: ignore
import numpy as np  # type: ignore
from mathutils import Euler, Matrix, Vector  # type: ignore

OUT_DIR = Path("assets-src/worlds/kampala_compound/raw").resolve()
PREVIEW_DIR = Path("assets-src/worlds/kampala_compound/previews").resolve()


def clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


# ---------------------------------------------------------------------------
# Shared BAF-03 Image / Material Helpers
# ---------------------------------------------------------------------------

def create_image_rgba(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> Any:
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
    double_sided: bool = False,
) -> Any:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


# ---------------------------------------------------------------------------
# BAF-03 Exact Procedural PBR Texture Suite (512px fidelity!)
# ---------------------------------------------------------------------------

def create_plaster_textures(
    tint_rgb: Tuple[float, float, float] = (0.83, 0.76, 0.64),
    size: int = 512,
    seed: int = 101,
    tag: str = "Plaster",
):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    trowel = (
        0.5
        + 0.16 * np.sin(x * math.tau * 3.0 + 0.8 * np.cos(y * math.tau * 4.0))
        + 0.12 * np.cos(y * math.tau * 7.0 + x * math.tau * 2.0)
        + 0.10 * rng.normal(0.0, 0.35, (size, size))
    )
    trowel = np.clip(trowel, 0.0, 1.0)
    splash = np.clip((0.28 - y) / 0.28, 0.0, 1.0) ** 1.4
    r = (tint_rgb[0] + 0.08 * trowel) * (1 - splash * 0.28) + 0.44 * (splash * 0.28)
    g = (tint_rgb[1] + 0.07 * trowel) * (1 - splash * 0.38) + 0.25 * (splash * 0.38)
    b = (tint_rgb[2] + 0.06 * trowel) * (1 - splash * 0.46) + 0.16 * (splash * 0.46)

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b
    rough = np.clip(0.84 + 0.12 * (1 - trowel), 0.72, 0.98)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba(f"{tag}Albedo", rgba, "sRGB"),
        create_image_rgba(f"{tag}Rough", r_rgba, "Non-Color"),
        create_image_rgba(f"{tag}Normal", height_to_normal_rgba(trowel, 6.0), "Non-Color"),
    )


def create_brick_textures(size: int = 512, seed: int = 202, warmth: float = 0.0):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    rows, cols = 12.0, 6.0
    row_idx = np.floor(y * rows)
    x_shift = x * cols + 0.5 * (row_idx % 2)
    u_b = x_shift - np.floor(x_shift)
    v_b = (y * rows) - row_idx
    mortar = (u_b < 0.07) | (u_b > 0.93) | (v_b < 0.12) | (v_b > 0.88)
    col_id = np.floor(x_shift)
    cell_var = (np.sin(row_idx * 12.9898 + col_id * 78.233) * 43758.5453) % 1.0
    grit = np.clip(0.5 + 0.25 * rng.normal(0.0, 0.45, (size, size)), 0.0, 1.0)

    br = 0.46 + warmth * 0.04 + 0.18 * cell_var + 0.06 * grit
    bg = 0.21 + warmth * 0.02 + 0.09 * cell_var + 0.04 * grit
    bb = 0.13 + 0.05 * cell_var + 0.03 * grit
    mr, mg, mb = 0.50 + 0.08 * grit, 0.44 + 0.07 * grit, 0.37 + 0.06 * grit

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = np.where(mortar, mr, br)
    rgba[..., 1] = np.where(mortar, mg, bg)
    rgba[..., 2] = np.where(mortar, mb, bb)

    rough = np.where(mortar, 0.95, np.clip(0.78 + 0.14 * (1 - grit), 0.72, 0.96))
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    height = np.where(mortar, 0.18 + 0.08 * grit, 0.78 + 0.22 * grit)
    return (
        create_image_rgba(f"Brick{seed}Albedo", rgba, "sRGB"),
        create_image_rgba(f"Brick{seed}Rough", r_rgba, "Non-Color"),
        create_image_rgba(f"Brick{seed}Normal", height_to_normal_rgba(height, 14.0), "Non-Color"),
    )


def create_mabati_textures(
    base_rgb: Tuple[float, float, float] = (0.44, 0.46, 0.49),
    rust_rgb: Tuple[float, float, float] = (0.42, 0.22, 0.13),
    rust_bias: float = 0.56,
    size: int = 512,
    seed: int = 303,
    tag: str = "Mabati",
):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    rib = 0.5 + 0.5 * np.sin(x * math.tau * 22.0)
    seam = np.clip(1.0 - np.abs(((y * 3.0) % 1.0) - 0.5) * 45.0, 0.0, 1.0)
    rust_noise = (
        0.5
        + 0.3 * np.sin(x * 19.0 + y * 9.0) * np.cos(y * 13.0 - x * 7.0)
        + 0.2 * rng.normal(0.0, 0.35, (size, size))
    )
    rust = np.clip((rust_noise - rust_bias) * 2.4 + seam * 0.55, 0.0, 0.85)

    r = (base_rgb[0] + 0.10 * rib) * (1 - rust) + rust_rgb[0] * rust
    g = (base_rgb[1] + 0.10 * rib) * (1 - rust) + rust_rgb[1] * rust
    b = (base_rgb[2] + 0.10 * rib) * (1 - rust) + rust_rgb[2] * rust

    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b
    rough = np.clip(0.40 + 0.44 * rust, 0.34, 0.90)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    height = np.clip(rib * 0.88 - seam * 0.14, 0.0, 1.0)
    return (
        create_image_rgba(f"{tag}Albedo", rgba, "sRGB"),
        create_image_rgba(f"{tag}Rough", r_rgba, "Non-Color"),
        create_image_rgba(f"{tag}Normal", height_to_normal_rgba(height, 18.0), "Non-Color"),
    )


def create_timber_textures(size: int = 512, seed: int = 404, darker: bool = False):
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
        create_image_rgba(f"Timber{seed}Albedo", rgba, "sRGB"),
        create_image_rgba(f"Timber{seed}Rough", r_rgba, "Non-Color"),
        create_image_rgba(f"Timber{seed}Normal", height_to_normal_rgba(grain, 5.0), "Non-Color"),
    )


def create_thatch_textures(size: int = 512, seed: int = 91):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    straw = (
        0.5
        + 0.24 * np.sin(x * math.tau * 38.0 + np.sin(y * 12.0) * 1.4)
        + 0.14 * np.sin(x * math.tau * 83.0 + y * 7.0)
        + 0.12 * rng.normal(0.0, 0.4, (size, size))
    )
    straw = np.clip(straw, 0.0, 1.0)
    band = 0.86 + 0.14 * np.clip(np.sin(y * math.tau * 6.0), -1.0, 1.0)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = (0.40 + 0.21 * straw) * band
    rgba[..., 1] = (0.31 + 0.16 * straw) * band
    rgba[..., 2] = (0.16 + 0.08 * straw) * band
    rough = np.clip(0.84 + 0.12 * (1 - straw), 0.74, 0.97)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba("ThatchAlbedo", rgba, "sRGB"),
        create_image_rgba("ThatchRough", r_rgba, "Non-Color"),
        create_image_rgba("ThatchNormal", height_to_normal_rgba(straw, 11.0), "Non-Color"),
    )


def create_murram_soil_textures(size: int = 256, seed: int = 612):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    noise = (
        0.5
        + 0.18 * np.sin(x * 13.0 + y * 7.0)
        + 0.14 * np.cos(y * 19.0 - x * 11.0)
        + 0.16 * rng.normal(0.0, 0.4, (size, size))
    )
    noise = np.clip(noise, 0.0, 1.0)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = 0.42 + 0.16 * noise
    rgba[..., 1] = 0.21 + 0.09 * noise
    rgba[..., 2] = 0.13 + 0.05 * noise
    rough = np.clip(0.88 + 0.09 * (1 - noise), 0.80, 0.98)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba("MurramSoilAlbedo", rgba, "sRGB"),
        create_image_rgba("MurramSoilRough", r_rgba, "Non-Color"),
        create_image_rgba("MurramSoilNormal", height_to_normal_rgba(noise, 8.0), "Non-Color"),
    )


def create_kiosk_band_texture(size: int = 256):
    """Painted Ugandan duka shopfront teal/ochre geometric fascia band (zero garbled text)."""
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rgba = np.ones((size, size, 4), dtype=np.float32)
    # Warm ochre-yellow base with deep forest-teal upper stripe and diamond motif
    r = np.full((size, size), 0.78, dtype=np.float32)
    g = np.full((size, size), 0.56, dtype=np.float32)
    b = np.full((size, size), 0.16, dtype=np.float32)
    top_band = y > 0.62
    bot_band = y < 0.22
    r = np.where(top_band, 0.09, np.where(bot_band, 0.56, r))
    g = np.where(top_band, 0.34, np.where(bot_band, 0.21, g))
    b = np.where(top_band, 0.26, np.where(bot_band, 0.12, b))
    cx = (x * 8.0) % 1.0 - 0.5
    cy = (y - 0.42) / 0.16
    diamond = (np.abs(cx) * 2.4 + np.abs(cy)) < 0.9
    r = np.where(diamond, 0.92, r)
    g = np.where(diamond, 0.87, g)
    b = np.where(diamond, 0.76, b)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r, g, b
    return create_image_rgba("KioskSignBand", rgba, "sRGB")


def create_matooke_stem_textures(size: int = 512, seed: int = 42, warmth: float = 0.0):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    fiber = (
        0.5
        + 0.24 * np.sin(x * math.tau * 28.0 + 0.55 * np.sin(y * 15.0 + seed * 0.1))
        + 0.14 * np.sin(x * math.tau * 67.0 + y * 11.0)
        + 0.11 * rng.normal(0.0, 0.35, (size, size))
    )
    fiber = np.clip(fiber, 0.0, 1.0)
    wrap_a = np.sin((y * 7.5 + 0.16 * np.sin(x * math.tau * 2.0 + seed * 0.4)) * math.tau)
    wrap_b = np.sin((y * 11.0 - 0.12 * np.cos(x * math.tau * 3.0)) * math.tau)
    scar_edge = np.clip(1.0 - np.abs(wrap_a) * 10.0, 0.0, 1.0) * 0.72 + np.clip(
        1.0 - np.abs(wrap_b) * 14.0, 0.0, 1.0
    ) * 0.28
    scar_edge = np.clip(scar_edge, 0.0, 1.0)
    dry_mask = np.clip(
        1.02 - y * 1.92 + 0.16 * np.sin(x * math.tau * 5.0 + seed) + 0.09 * np.cos(x * math.tau * 9.0),
        0.0,
        1.0,
    )
    crown_g = np.clip((y - 0.36) * 1.65, 0.0, 1.0)
    soil_ao = np.clip(y / 0.14, 0.56, 1.0)
    br = (0.28 + warmth * 0.04) * (1 - crown_g) + 0.22 * crown_g
    bg = 0.36 * (1 - crown_g) + 0.44 * crown_g
    bb = 0.14 * (1 - crown_g) + 0.11 * crown_g
    dry_r, dry_g, dry_b = 0.29 + warmth * 0.04, 0.18, 0.10
    r = br * (1 - dry_mask * 0.82) + dry_r * (dry_mask * 0.82)
    g = bg * (1 - dry_mask * 0.82) + dry_g * (dry_mask * 0.82)
    b = bb * (1 - dry_mask * 0.82) + dry_b * (dry_mask * 0.82)
    r = r * (1 - scar_edge * 0.65) + 0.13 * (scar_edge * 0.65)
    g = g * (1 - scar_edge * 0.65) + 0.09 * (scar_edge * 0.65)
    b = b * (1 - scar_edge * 0.65) + 0.05 * (scar_edge * 0.65)
    shade = (0.76 + 0.38 * fiber) * soil_ao
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2] = r * shade, g * shade, b * shade
    rough = np.clip(0.76 + 0.15 * dry_mask + 0.08 * (1 - fiber), 0.62, 0.96)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    height = np.clip(fiber * 0.58 + (1 - scar_edge) * 0.42, 0.0, 1.0)
    return (
        create_image_rgba(f"MatookeStem{seed}Albedo", rgba, "sRGB"),
        create_image_rgba(f"MatookeStem{seed}Rough", r_rgba, "Non-Color"),
        create_image_rgba(f"MatookeStem{seed}Normal", height_to_normal_rgba(height, 14.0), "Non-Color"),
    )


def create_matooke_leaf_textures(size: int = 512, seed: int = 1, tint_shift: float = 0.0):
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = random.Random(seed)
    dist_c = np.abs(u - 0.5) * 2.0
    blade_w = np.clip(np.sin(np.clip(v, 0.0, 1.0) ** 0.66 * math.pi) * 1.05, 0.0, 1.0)
    alpha = (dist_c <= blade_w).astype(np.float32)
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
    lr = 0.11 + tint_shift * 0.03 + 0.12 * v + 0.03 * vein_hi + 0.19 * midrib
    lg = 0.30 + tint_shift * 0.02 + 0.14 * (1.0 - dist_c * 0.32) + 0.05 * vein_hi + 0.16 * midrib
    lb = 0.06 + 0.025 * (1.0 - v) + 0.04 * midrib
    edge_y = np.clip((dist_c - blade_w + 0.15) / 0.15, 0.0, 1.0) * 0.42
    tip_y = np.clip((v - 0.78) / 0.22, 0.0, 1.0) * 0.38
    sun_t = np.clip(edge_y + tip_y, 0.0, 0.55)
    base_ao = 0.70 + 0.30 * np.clip(v / 0.28, 0.0, 1.0)
    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 0] = (lr * (1 - sun_t) + 0.44 * sun_t) * base_ao
    rgba[..., 1] = (lg * (1 - sun_t) + 0.40 * sun_t) * base_ao
    rgba[..., 2] = (lb * (1 - sun_t) + 0.11 * sun_t) * base_ao
    rgba[..., 3] = alpha
    rough = np.clip(0.58 + 0.16 * dist_c + 0.14 * sun_t - 0.06 * midrib, 0.52, 0.86)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    height = np.clip(0.45 + 0.30 * midrib + 0.22 * vein_hi, 0.0, 1.0)
    return (
        create_image_rgba(f"MatookeLeaf{seed}Albedo", rgba, "sRGB"),
        create_image_rgba(f"MatookeLeaf{seed}Rough", r_rgba, "Non-Color"),
        create_image_rgba(f"MatookeLeaf{seed}Normal", height_to_normal_rgba(height, 10.0), "Non-Color"),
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
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = 0.17 + 0.14 * ridge
    rgba[..., 1] = 0.125 + 0.10 * ridge + 0.12 * moss
    rgba[..., 2] = 0.085 + 0.055 * ridge
    rough = np.clip(0.86 + 0.10 * (1 - ridge), 0.76, 0.98)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba(f"Bark{seed}Albedo", rgba, "sRGB"),
        create_image_rgba(f"Bark{seed}Rough", r_rgba, "Non-Color"),
        create_image_rgba(f"Bark{seed}Normal", height_to_normal_rgba(ridge, 16.0), "Non-Color"),
    )


def create_broadleaf_sprig_atlas(
    size: int = 512,
    seed: int = 2026,
    warm_olive: float = 0.0,
    tag: str = "BroadleafSprig",
):
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = random.Random(seed)
    alpha = np.zeros((size, size), dtype=np.float32)
    col_r = np.full((size, size), 0.09, dtype=np.float32)
    col_g = np.full((size, size), 0.22, dtype=np.float32)
    col_b = np.full((size, size), 0.05, dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)

    stem_mask = (np.abs(u - 0.5 - 0.03 * np.sin(v * 5.0)) < 0.011) & (v > 0.04) & (v < 0.86)
    alpha = np.where(stem_mask, 1.0, alpha)
    col_r = np.where(stem_mask, 0.19, col_r)
    col_g = np.where(stem_mask, 0.14, col_g)
    col_b = np.where(stem_mask, 0.08, col_b)

    for i in range(40):
        ring_t = i / 39.0
        ang = rng.uniform(-math.pi * 0.98, math.pi * 0.98)
        dist = 0.02 + rng.uniform(0.05, 0.37) * (1.0 - 0.20 * (ring_t ** 2))
        cx = 0.5 + math.sin(ang) * dist
        cy = 0.14 + ring_t * 0.74 + rng.uniform(-0.04, 0.04)
        rot = math.atan2(cx - 0.5, cy - 0.12) + rng.uniform(-0.68, 0.68)
        length = rng.uniform(0.14, 0.24)
        width = length * rng.uniform(0.44, 0.62)
        sun = float(np.clip(0.28 + ring_t * 0.56 + rng.uniform(-0.18, 0.18), 0.10, 0.98))
        du, dv = u - cx, v - cy
        ca, sa = math.cos(-rot), math.sin(-rot)
        lu = du * ca - dv * sa
        lv = du * sa + dv * ca
        t = lv / max(1e-4, length)
        profile = np.sin(np.clip(t, 0.0, 1.0) ** 0.72 * math.pi) * (width * 0.5)
        in_leaf = (t >= 0.0) & (t <= 1.0) & (np.abs(lu) <= profile)
        rib = np.clip(1.0 - np.abs(lu) / (width * 0.08 + 1e-4), 0.0, 1.0)
        shade = 0.62 + 0.42 * np.clip(t, 0.0, 1.0)
        lr = (0.10 + warm_olive * 0.05 + 0.17 * sun + 0.08 * rib) * shade
        lg = (0.23 + warm_olive * 0.02 + 0.22 * sun + 0.08 * rib) * shade
        lb = (0.04 + 0.045 * sun + 0.02 * rib) * shade
        alpha = np.where(in_leaf, 1.0, alpha)
        col_r = np.where(in_leaf, lr, col_r)
        col_g = np.where(in_leaf, lg, col_g)
        col_b = np.where(in_leaf, lb, col_b)
        height = np.where(in_leaf, 0.42 + 0.35 * rib + 0.23 * np.clip(t, 0.0, 1.0), height)

    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2], rgba[..., 3] = col_r, col_g, col_b, alpha
    rough = np.clip(0.62 + 0.16 * (1.0 - height), 0.54, 0.86)
    r_rgba = np.ones((size, size, 4), dtype=np.float32)
    r_rgba[..., :3] = rough[..., None]
    return (
        create_image_rgba(f"{tag}Albedo", rgba, "sRGB"),
        create_image_rgba(f"{tag}Rough", r_rgba, "Non-Color"),
        create_image_rgba(f"{tag}Normal", height_to_normal_rgba(height, 6.0), "Non-Color"),
    )


def create_palmate_leaf_atlas(size: int = 256, lobes: int = 7, dark_cassava: bool = False, tag: str = "PalmateLeaf"):
    """Cutout palmate leaf card for authentic pawpaw (papaya) & cassava crowns."""
    v, u = np.mgrid[0:size, 0:size].astype(np.float32) / size
    du = (u - 0.5) * 2.0
    dv = (v - 0.42) * 2.0
    rad = np.sqrt(du * du + dv * dv) + 1e-6
    ang = np.arctan2(dv, du)
    alpha = np.zeros((size, size), dtype=np.float32)
    height = np.zeros((size, size), dtype=np.float32)
    r = np.full((size, size), 0.12, dtype=np.float32)
    g = np.full((size, size), 0.28, dtype=np.float32)
    b = np.full((size, size), 0.06, dtype=np.float32)

    spread = 2.4 if dark_cassava else 2.65
    for li in range(lobes):
        frac = (li / max(1, lobes - 1)) - 0.5
        lobe_ang = math.pi * 0.5 + frac * spread
        l_len = (0.86 - abs(frac) * 0.42) * (0.94 if dark_cassava else 0.96)
        l_wid = 0.135 if dark_cassava else 0.21
        ca, sa = math.cos(-lobe_ang), math.sin(-lobe_ang)
        lx = du * ca - dv * sa
        ly = du * sa + dv * ca
        t = np.clip(lx / max(1e-4, l_len), 0.0, 1.0)
        in_l = (lx >= 0.02) & (lx <= l_len)
        serrate = 1.0 + (0.08 * np.sin(t * math.pi * 6.0) if not dark_cassava else 0.0)
        w = np.sin(t ** 0.7 * math.pi) * l_wid * serrate
        mask = in_l & (np.abs(ly) <= w)
        vein = np.clip(1.0 - np.abs(ly) / (0.025 + 1e-4), 0.0, 1.0)
        alpha = np.where(mask, 1.0, alpha)
        if dark_cassava:
            lr = 0.12 + 0.08 * t + 0.09 * vein
            lg = 0.27 + 0.12 * t + 0.09 * vein
            lb = 0.07 + 0.03 * t + 0.02 * vein
        else:
            lr = 0.14 + 0.12 * t + 0.11 * vein
            lg = 0.34 + 0.15 * t + 0.11 * vein
            lb = 0.06 + 0.03 * t + 0.02 * vein
        r = np.where(mask, lr, r)
        g = np.where(mask, lg, g)
        b = np.where(mask, lb, b)
        height = np.where(mask, 0.4 + 0.4 * vein + 0.2 * t, height)

    rgba = np.zeros((size, size, 4), dtype=np.float32)
    rgba[..., 0], rgba[..., 1], rgba[..., 2], rgba[..., 3] = r, g, b, alpha
    return (
        create_image_rgba(f"{tag}Albedo", rgba, "sRGB"),
        create_image_rgba(f"{tag}Normal", height_to_normal_rgba(height, 6.0), "Non-Color"),
    )


def create_pawpaw_trunk_texture(size: int = 256):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    ring = 0.5 + 0.5 * np.sin(y * math.tau * 22.0 + 0.4 * np.sin(x * math.tau * 4.0))
    scar = np.clip(ring - 0.58, 0.0, 1.0) * 2.2
    crown_g = np.clip((y - 0.72) * 3.5, 0.0, 1.0)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = (0.39 - 0.10 * scar) * (1 - crown_g * 0.45) + 0.22 * (crown_g * 0.45)
    rgba[..., 1] = (0.35 - 0.09 * scar) * (1 - crown_g * 0.25) + 0.36 * (crown_g * 0.25)
    rgba[..., 2] = (0.25 - 0.07 * scar) * (1 - crown_g * 0.45) + 0.14 * (crown_g * 0.45)
    return (
        create_image_rgba("PawpawTrunkAlbedo", rgba, "sRGB"),
        create_image_rgba("PawpawTrunkNormal", height_to_normal_rgba(ring, 8.0), "Non-Color"),
    )


def create_hen_plumage_texture(size: int = 128):
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(777)
    speck = np.clip(0.5 + 0.35 * np.sin(x * 46.0 + np.sin(y * 22.0) * 2.0) + 0.25 * rng.normal(0.0, 0.4, (size, size)), 0.0, 1.0)
    rgba = np.ones((size, size, 4), dtype=np.float32)
    rgba[..., 0] = 0.46 + 0.28 * speck
    rgba[..., 1] = 0.22 + 0.16 * speck
    rgba[..., 2] = 0.11 + 0.09 * speck
    return create_image_rgba("HenPlumageAlbedo", rgba, "sRGB")


# ---------------------------------------------------------------------------
# Geometry Helpers
# ---------------------------------------------------------------------------

def add_uv_box(bm: Any, size_xyz, loc_xyz, rot_xyz=(0.0, 0.0, 0.0), uv_scale: float = 0.5) -> None:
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


def add_cylinder_bm(bm: Any, r1: float, r2: float, depth: float, segs: int, loc_xyz, rot_xyz=(0.0, 0.0, 0.0)) -> None:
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
            f.smooth = True


def add_tapered_tube(bm: Any, uv_layer: Any, points: List[Vector], radii: List[float], radial_segs: int = 8, cap_end: bool = True, smooth: bool = True) -> None:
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


def commit_bm(name: str, bm: Any, mat: Any) -> Any:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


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


def add_triangle_gable(bm: Any, x0: float, x1: float, y: float, thick_dir: float, z_base: float, z_peak: float, uv_scale: float = 0.65) -> None:
    xm = 0.5 * (x0 + x1)
    y2 = y + thick_dir
    v0 = bm.verts.new((x0, y, z_base))
    v1 = bm.verts.new((x1, y, z_base))
    v2 = bm.verts.new((xm, y, z_peak))
    v3 = bm.verts.new((x0, y2, z_base))
    v4 = bm.verts.new((x1, y2, z_base))
    v5 = bm.verts.new((xm, y2, z_peak))
    faces = [(v0, v1, v2), (v5, v4, v3), (v0, v3, v5, v2), (v1, v2, v5, v4)]
    uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
    for fv in faces:
        f = bm.faces.new(fv)
        for l in f.loops:
            l[uv].uv = (l.vert.co.x * uv_scale, l.vert.co.z * uv_scale)


# ---------------------------------------------------------------------------
# 1. Village Homestead B (Warm Ochre-Cream + Terracotta Rust Mabati)
# ---------------------------------------------------------------------------

def build_village_homestead_b() -> List[Any]:
    p_alb, p_rgh, p_nrm = create_plaster_textures((0.85, 0.75, 0.58), 512, 111, "HomeBPlaster")
    b_alb, b_rgh, b_nrm = create_brick_textures(512, 211, warmth=0.04)
    m_alb, m_rgh, m_nrm = create_mabati_textures((0.52, 0.28, 0.21), (0.36, 0.17, 0.10), 0.52, 512, 311, "HomeBMabati")
    t_alb, t_rgh, t_nrm = create_timber_textures(512, 411, darker=False)

    mat_plaster = make_pbr_mat("HomeBLimewashPlaster", p_alb, p_rgh, p_nrm, roughness=0.88, normal_strength=0.65)
    mat_brick = make_pbr_mat("HomeBTerracottaBrick", b_alb, b_rgh, b_nrm, roughness=0.84, normal_strength=1.0)
    mat_mabati = make_pbr_mat("HomeBMabatiRoof", m_alb, m_rgh, m_nrm, metallic=0.20, roughness=0.58, normal_strength=0.88)
    mat_timber = make_pbr_mat("HomeBTimber", t_alb, t_rgh, t_nrm, roughness=0.72, normal_strength=0.75)
    mat_concrete = make_solid_mat("HomeBConcrete", (0.43, 0.40, 0.36, 1.0), 0.90)
    mat_iron = make_solid_mat("HomeBIron", (0.12, 0.13, 0.14, 1.0), 0.48, metallic=0.75)
    mat_glass = make_solid_mat("HomeBGlass", (0.09, 0.14, 0.18, 1.0), 0.18, metallic=0.22)

    bm_c, bm_p, bm_b, bm_t, bm_g, bm_i, bm_m = [bmesh.new() for _ in range(7)]

    # Concrete plinth, veranda deck, apron & steps (+X front)
    add_uv_box(bm_c, (5.2, 6.8, 0.28), (0.0, 0.0, 0.14))
    add_uv_box(bm_c, (5.34, 6.94, 0.08), (0.0, 0.0, 0.04))
    add_uv_box(bm_c, (0.44, 1.95, 0.15), (2.78, 0.0, 0.075))
    add_uv_box(bm_c, (0.34, 2.08, 0.08), (3.12, 0.0, 0.04))
    for wy in (-1.85, 1.85):
        add_uv_box(bm_c, (0.18, 1.08, 0.07), (0.88, wy, 1.22))

    # Main plastered walls + rear small store room
    add_uv_box(bm_p, (3.60, 6.40, 2.86), (-0.90, 0.0, 0.28 + 1.43), uv_scale=0.32)
    add_uv_box(bm_p, (2.20, 2.30, 2.15), (-3.20, -1.65, 0.20 + 1.075), uv_scale=0.36)

    # Brick dado, pilasters, veranda column bases & gables
    add_uv_box(bm_b, (3.66, 6.46, 0.42), (-0.90, 0.0, 0.28 + 0.21), uv_scale=0.65)
    add_uv_box(bm_b, (2.26, 2.36, 0.34), (-3.20, -1.65, 0.20 + 0.17), uv_scale=0.65)
    for px in (-2.70, 0.90):
        for py in (-3.18, 3.18):
            add_uv_box(bm_b, (0.24, 0.24, 2.88), (px, py, 0.28 + 1.44), uv_scale=0.75)
    for py in (-2.95, -0.98, 0.98, 2.95):
        add_uv_box(bm_b, (0.34, 0.34, 0.42), (2.34, py, 0.28 + 0.21), uv_scale=0.80)
    add_triangle_gable(bm_b, -2.72, 0.92, -3.12, 0.20, 3.14, 4.30)
    add_triangle_gable(bm_b, -2.72, 0.92, 3.12, -0.20, 3.14, 4.30)

    # Timber columns, header beam, door, fascia, exposed rafters
    for py in (-2.95, -0.98, 0.98, 2.95):
        add_uv_box(bm_t, (0.14, 0.14, 1.80), (2.34, py, 0.70 + 0.90))
    add_uv_box(bm_t, (0.15, 6.48, 0.15), (2.34, 0.0, 2.52))
    add_uv_box(bm_t, (0.14, 1.04, 2.22), (0.91, 0.0, 0.28 + 1.11))
    add_uv_box(bm_t, (0.08, 0.90, 1.86), (0.93, 0.0, 0.28 + 0.93))
    add_uv_box(bm_t, (0.06, 7.38, 0.19), (3.08, 0.0, 2.45))
    for ry in np.linspace(-3.3, 3.3, 8):
        add_uv_box(bm_t, (2.25, 0.07, 0.08), (1.88, float(ry), 2.68), rot_xyz=(0.0, 0.24, 0.0))

    # Windows + burglar bars + rainwater gutter & downpipe
    for wy in (-1.85, 1.85):
        add_uv_box(bm_g, (0.06, 0.96, 0.96), (0.92, wy, 1.74))
        add_uv_box(bm_i, (0.10, 1.06, 0.06), (0.94, wy, 2.24))
        add_uv_box(bm_i, (0.10, 1.06, 0.06), (0.94, wy, 1.24))
        for bx in np.linspace(-0.38, 0.38, 4):
            add_uv_box(bm_i, (0.025, 0.025, 0.98), (0.96, wy + float(bx), 1.74))
        for bz in (1.52, 1.94):
            add_uv_box(bm_i, (0.025, 0.96, 0.025), (0.96, wy, bz))
    add_uv_box(bm_g, (0.96, 0.06, 0.94), (-0.90, -3.21, 1.74))
    add_uv_box(bm_g, (0.96, 0.06, 0.94), (-0.90, 3.21, 1.74))
    add_uv_box(bm_i, (0.12, 7.42, 0.11), (3.16, 0.0, 2.43))
    add_uv_box(bm_i, (0.08, 0.08, 1.98), (3.08, -3.62, 1.44))

    # Corrugated mabati gable roof, ridge cap, veranda lean-to & rear store shed roof
    add_uv_box(bm_m, (2.48, 7.42, 0.05), (-1.94, 0.0, 3.68), rot_xyz=(0.0, -0.56, 0.0), uv_scale=0.65)
    add_uv_box(bm_m, (2.48, 7.42, 0.05), (0.14, 0.0, 3.68), rot_xyz=(0.0, 0.56, 0.0), uv_scale=0.65)
    add_uv_box(bm_m, (0.28, 7.46, 0.08), (-0.90, 0.0, 4.35), uv_scale=0.50)
    add_uv_box(bm_m, (2.68, 7.38, 0.048), (1.84, 0.0, 2.83), rot_xyz=(0.0, 0.24, 0.0), uv_scale=0.65)
    add_uv_box(bm_m, (2.72, 2.84, 0.048), (-3.32, -1.65, 2.46), rot_xyz=(0.0, -0.18, 0.0), uv_scale=0.65)

    return [
        commit_bm("HomeBConcrete", bm_c, mat_concrete),
        commit_bm("HomeBPlaster", bm_p, mat_plaster),
        commit_bm("HomeBBrick", bm_b, mat_brick),
        commit_bm("HomeBTimber", bm_t, mat_timber),
        commit_bm("HomeBGlass", bm_g, mat_glass),
        commit_bm("HomeBIron", bm_i, mat_iron),
        commit_bm("HomeBMabati", bm_m, mat_mabati),
    ]


# ---------------------------------------------------------------------------
# 2. Village Homestead C (L-Wing Family Home + Slate Charcoal Mabati)
# ---------------------------------------------------------------------------

def build_village_homestead_c() -> List[Any]:
    p_alb, p_rgh, p_nrm = create_plaster_textures((0.80, 0.77, 0.71), 512, 122, "HomeCPlaster")
    b_alb, b_rgh, b_nrm = create_brick_textures(512, 222, warmth=-0.02)
    m_alb, m_rgh, m_nrm = create_mabati_textures((0.30, 0.34, 0.38), (0.40, 0.20, 0.12), 0.62, 512, 322, "HomeCMabati")
    t_alb, t_rgh, t_nrm = create_timber_textures(512, 422, darker=True)

    mat_plaster = make_pbr_mat("HomeCLimewashPlaster", p_alb, p_rgh, p_nrm, roughness=0.88, normal_strength=0.65)
    mat_brick = make_pbr_mat("HomeCTerracottaBrick", b_alb, b_rgh, b_nrm, roughness=0.84, normal_strength=1.0)
    mat_mabati = make_pbr_mat("HomeCMabatiRoof", m_alb, m_rgh, m_nrm, metallic=0.25, roughness=0.55, normal_strength=0.88)
    mat_timber = make_pbr_mat("HomeCTimber", t_alb, t_rgh, t_nrm, roughness=0.72, normal_strength=0.75)
    mat_concrete = make_solid_mat("HomeCConcrete", (0.42, 0.39, 0.36, 1.0), 0.90)
    mat_iron = make_solid_mat("HomeCIron", (0.11, 0.12, 0.13, 1.0), 0.48, metallic=0.75)
    mat_glass = make_solid_mat("HomeCGlass", (0.08, 0.13, 0.17, 1.0), 0.18, metallic=0.22)

    bm_c, bm_p, bm_b, bm_t, bm_g, bm_i, bm_m = [bmesh.new() for _ in range(7)]

    # Main wing + perpendicular L-wing veranda concrete plinth
    add_uv_box(bm_c, (5.2, 6.2, 0.28), (0.0, -0.4, 0.14))
    add_uv_box(bm_c, (3.4, 3.6, 0.28), (1.1, 3.2, 0.14))
    add_uv_box(bm_c, (0.46, 1.80, 0.15), (2.78, -0.4, 0.075))
    add_uv_box(bm_c, (0.34, 1.94, 0.08), (3.12, -0.4, 0.04))

    add_uv_box(bm_p, (3.5, 5.8, 2.90), (-0.85, -0.4, 0.28 + 1.45), uv_scale=0.32)
    add_uv_box(bm_p, (3.1, 3.1, 2.42), (0.95, 3.2, 0.28 + 1.21), uv_scale=0.32)

    # Brick dado, pilasters, veranda plinths & gables
    add_uv_box(bm_b, (3.56, 5.86, 0.42), (-0.85, -0.4, 0.28 + 0.21), uv_scale=0.65)
    add_uv_box(bm_b, (3.16, 3.16, 0.42), (0.95, 3.2, 0.28 + 0.21), uv_scale=0.65)
    for px in (-2.60, 0.90):
        for py in (-3.28, 2.48):
            add_uv_box(bm_b, (0.24, 0.24, 2.92), (px, py, 0.28 + 1.46), uv_scale=0.75)
    for py in (-3.1, -1.2, 0.8):
        add_uv_box(bm_b, (0.34, 0.34, 0.42), (2.34, py, 0.28 + 0.21), uv_scale=0.80)
    add_triangle_gable(bm_b, -2.62, 0.92, -3.22, 0.20, 3.18, 4.34)
    add_triangle_gable(bm_b, -2.62, 0.92, 2.42, -0.20, 3.18, 4.34)

    # Timber columns, beams, door & exposed rafters
    for py in (-3.1, -1.2, 0.8):
        add_uv_box(bm_t, (0.14, 0.14, 1.82), (2.34, py, 0.70 + 0.91))
    add_uv_box(bm_t, (0.15, 5.20, 0.15), (2.34, -0.8, 2.54))
    add_uv_box(bm_t, (0.14, 1.02, 2.22), (0.91, -0.4, 0.28 + 1.11))
    add_uv_box(bm_t, (0.08, 0.88, 1.86), (0.93, -0.4, 0.28 + 0.93))
    add_uv_box(bm_t, (0.06, 6.80, 0.19), (3.08, -0.4, 2.46))
    for ry in np.linspace(-3.3, 1.8, 7):
        add_uv_box(bm_t, (2.25, 0.07, 0.08), (1.88, float(ry), 2.70), rot_xyz=(0.0, 0.24, 0.0))

    # Windows + burglar bars + gutter
    for wy in (-2.05, 1.15):
        add_uv_box(bm_g, (0.06, 0.96, 0.96), (0.92, wy, 1.78))
        add_uv_box(bm_i, (0.10, 1.06, 0.06), (0.94, wy, 2.28))
        add_uv_box(bm_i, (0.10, 1.06, 0.06), (0.94, wy, 1.28))
        for bx in np.linspace(-0.38, 0.38, 4):
            add_uv_box(bm_i, (0.025, 0.025, 0.98), (0.96, wy + float(bx), 1.78))
    add_uv_box(bm_g, (0.96, 0.06, 0.94), (0.95, 4.76, 1.65))
    add_uv_box(bm_i, (0.12, 6.84, 0.11), (3.16, -0.4, 2.44))
    add_uv_box(bm_i, (0.08, 0.08, 1.98), (3.08, -3.72, 1.44))

    # Slate charcoal mabati roofs (porch terminates cleanly at L-wing wall)
    add_uv_box(bm_m, (2.48, 6.88, 0.05), (-1.90, -0.4, 3.74), rot_xyz=(0.0, -0.56, 0.0), uv_scale=0.65)
    add_uv_box(bm_m, (2.48, 6.88, 0.05), (0.20, -0.4, 3.74), rot_xyz=(0.0, 0.56, 0.0), uv_scale=0.65)
    add_uv_box(bm_m, (0.28, 6.92, 0.08), (-0.85, -0.4, 4.39), uv_scale=0.50)
    add_uv_box(bm_m, (2.68, 5.10, 0.048), (1.84, -1.05, 2.86), rot_xyz=(0.0, 0.24, 0.0), uv_scale=0.65)
    # L-wing cross roof seated cleanly under main eave with zero poke-through
    add_uv_box(bm_m, (3.72, 3.68, 0.055), (0.95, 3.22, 2.98), rot_xyz=(0.14, 0.0, 0.0), uv_scale=0.65)

    return [
        commit_bm("HomeCConcrete", bm_c, mat_concrete),
        commit_bm("HomeCPlaster", bm_p, mat_plaster),
        commit_bm("HomeCBrick", bm_b, mat_brick),
        commit_bm("HomeCTimber", bm_t, mat_timber),
        commit_bm("HomeCGlass", bm_g, mat_glass),
        commit_bm("HomeCIron", bm_i, mat_iron),
        commit_bm("HomeCMabati", bm_m, mat_mabati),
    ]


# ---------------------------------------------------------------------------
# 3. Roadside Village Trading Kiosk (`Duka`) — Hero Community Landmark
# ---------------------------------------------------------------------------

def build_village_trading_kiosk() -> List[Any]:
    p_alb, p_rgh, p_nrm = create_plaster_textures((0.83, 0.77, 0.65), 512, 133, "KioskPlaster")
    b_alb, b_rgh, b_nrm = create_brick_textures(512, 233)
    m_alb, m_rgh, m_nrm = create_mabati_textures((0.36, 0.44, 0.42), (0.44, 0.22, 0.13), 0.56, 512, 333, "KioskMabati")
    t_alb, t_rgh, t_nrm = create_timber_textures(512, 433)
    band_alb = create_kiosk_band_texture(256)

    mat_plaster = make_pbr_mat("KioskPlaster", p_alb, p_rgh, p_nrm, roughness=0.88, normal_strength=0.6)
    mat_brick = make_pbr_mat("KioskBrick", b_alb, b_rgh, b_nrm, roughness=0.84, normal_strength=1.0)
    mat_mabati = make_pbr_mat("KioskMabati", m_alb, m_rgh, m_nrm, metallic=0.22, roughness=0.56, normal_strength=0.85)
    mat_timber = make_pbr_mat("KioskTimber", t_alb, t_rgh, t_nrm, roughness=0.72, normal_strength=0.75)
    mat_band = make_pbr_mat("KioskSignBand", band_alb, roughness=0.62)
    mat_concrete = make_solid_mat("KioskConcrete", (0.44, 0.41, 0.37, 1.0), 0.90)
    mat_dark = make_solid_mat("KioskInterior", (0.09, 0.08, 0.07, 1.0), 0.94)
    mat_crate_r = make_solid_mat("KioskCrateRed", (0.62, 0.16, 0.12, 1.0), 0.55)
    mat_crate_b = make_solid_mat("KioskCrateBlue", (0.14, 0.32, 0.58, 1.0), 0.55)
    mat_sack = make_solid_mat("KioskGrainSack", (0.66, 0.56, 0.39, 1.0), 0.92)
    mat_iron = make_solid_mat("KioskIron", (0.12, 0.13, 0.14, 1.0), 0.48, metallic=0.72)

    bm_c, bm_p, bm_b, bm_t, bm_m, bm_d, bm_cr, bm_cb, bm_s, bm_i = [bmesh.new() for _ in range(10)]

    # Concrete plinth + customer step apron (+X faces lane)
    add_uv_box(bm_c, (3.4, 3.6, 0.24), (0.0, 0.0, 0.12))
    add_uv_box(bm_c, (1.4, 3.5, 0.14), (1.9, 0.0, 0.07))
    # Main duka kiosk body + dark recessed window interior
    add_uv_box(bm_p, (2.4, 3.2, 2.35), (-0.35, 0.0, 0.24 + 1.175), uv_scale=0.45)
    add_uv_box(bm_d, (0.16, 2.15, 0.98), (0.82, 0.0, 1.66))
    # Terracotta brick dado & corner pilasters
    add_uv_box(bm_b, (2.46, 3.26, 0.44), (-0.35, 0.0, 0.24 + 0.22), uv_scale=0.70)
    for px in (-1.55, 0.85):
        for py in (-1.58, 1.58):
            add_uv_box(bm_b, (0.20, 0.20, 2.36), (px, py, 0.24 + 1.18), uv_scale=0.80)
    # Brick front awning pier bases
    for py in (-1.55, 1.55):
        add_uv_box(bm_b, (0.26, 0.26, 0.36), (2.25, py, 0.14 + 0.18), uv_scale=0.85)
        add_uv_box(bm_t, (0.12, 0.12, 1.82), (2.25, py, 0.50 + 0.91))
    # Service counter, hinged shutter awning, header beam & rafters
    add_uv_box(bm_t, (0.48, 2.38, 0.07), (1.02, 0.0, 1.16))
    add_uv_box(bm_t, (0.14, 2.26, 0.96), (0.98, 0.0, 0.72))
    add_uv_box(bm_t, (0.82, 2.18, 0.045), (1.28, 0.0, 2.16), rot_xyz=(0.0, -0.35, 0.0))
    add_uv_box(bm_t, (0.14, 3.45, 0.14), (2.25, 0.0, 2.36))
    for ry in np.linspace(-1.6, 1.6, 5):
        add_uv_box(bm_t, (2.2, 0.06, 0.07), (1.45, float(ry), 2.48), rot_xyz=(0.0, 0.18, 0.0))
    # Security grille on counter opening
    for by in np.linspace(-0.85, 0.85, 6):
        add_uv_box(bm_i, (0.02, 0.02, 0.94), (0.86, float(by), 1.66))
    # Sloping corrugated mabati roof + wide front overhang
    add_uv_box(bm_m, (4.45, 3.92, 0.05), (0.55, 0.0, 2.74), rot_xyz=(0.0, 0.18, 0.0), uv_scale=0.68)
    add_uv_box(bm_i, (0.10, 3.94, 0.10), (2.74, 0.0, 2.34))

    # Painted geometric fascia signboard strip mounted cleanly on front vertical eave
    bm_sb = bmesh.new()
    uv_sb = bm_sb.loops.layers.uv.new("UVMap")
    v0 = bm_sb.verts.new((2.76, -1.78, 2.02))
    v1 = bm_sb.verts.new((2.76, 1.78, 2.02))
    v2 = bm_sb.verts.new((2.76, 1.78, 2.32))
    v3 = bm_sb.verts.new((2.76, -1.78, 2.32))
    fsb = bm_sb.faces.new((v0, v1, v2, v3))
    for l, uvc in zip(fsb.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
        l[uv_sb].uv = uvc

    # Storytelling Ugandan roadside props: soda crates & posho/bean sacks!
    add_uv_box(bm_cr, (0.36, 0.44, 0.28), (1.42, -1.18, 0.14 + 0.14))
    add_uv_box(bm_cr, (0.36, 0.44, 0.28), (1.42, -1.18, 0.42 + 0.14))
    add_uv_box(bm_cb, (0.36, 0.44, 0.28), (1.84, -1.18, 0.14 + 0.14))
    for sx, sy, sh in [(1.48, 1.05, 0.62), (1.86, 1.18, 0.48)]:
        add_cylinder_bm(bm_s, 0.20, 0.16, sh, 10, (sx, sy, 0.14 + sh * 0.5))

    return [
        commit_bm("KioskConcrete", bm_c, mat_concrete),
        commit_bm("KioskPlaster", bm_p, mat_plaster),
        commit_bm("KioskBrick", bm_b, mat_brick),
        commit_bm("KioskTimber", bm_t, mat_timber),
        commit_bm("KioskMabati", bm_m, mat_mabati),
        commit_bm("KioskInterior", bm_d, mat_dark),
        commit_bm("KioskSignBandObj", bm_sb, mat_band),
        commit_bm("KioskCrateRed", bm_cr, mat_crate_r),
        commit_bm("KioskCrateBlue", bm_cb, mat_crate_b),
        commit_bm("KioskSacks", bm_s, mat_sack),
        commit_bm("KioskIron", bm_i, mat_iron),
    ]


# ---------------------------------------------------------------------------
# 4. Community Borehole Standpipe (India Mk II iconic silhouette)
# ---------------------------------------------------------------------------

def build_community_borehole() -> List[Any]:
    b_alb, b_rgh, b_nrm = create_brick_textures(256, 244)
    mat_brick = make_pbr_mat("BoreholeBrick", b_alb, b_rgh, b_nrm, roughness=0.86, normal_strength=0.9)
    mat_conc = make_solid_mat("BoreholeConcrete", (0.49, 0.46, 0.42, 1.0), 0.90)
    mat_red = make_solid_mat("BoreholePumpRed", (0.64, 0.15, 0.12, 1.0), 0.44, metallic=0.35)
    mat_blue = make_solid_mat("BoreholePumpBlue", (0.12, 0.31, 0.54, 1.0), 0.42, metallic=0.38)
    mat_steel = make_solid_mat("BoreholeSteel", (0.58, 0.60, 0.62, 1.0), 0.34, metallic=0.86)

    bm_c, bm_b, bm_r, bm_bl, bm_st = [bmesh.new() for _ in range(5)]

    # Compact octagonal apron slab + raised drainage brick curb
    add_cylinder_bm(bm_c, 1.24, 1.20, 0.14, 12, (0.0, 0.0, 0.07))
    add_cylinder_bm(bm_b, 1.32, 1.29, 0.09, 12, (0.0, 0.0, 0.045))
    # Pedestal & recessed spout runnel
    add_cylinder_bm(bm_c, 0.30, 0.24, 0.24, 10, (0.0, 0.0, 0.25))
    add_uv_box(bm_c, (0.98, 0.30, 0.10), (0.72, 0.0, 0.16))
    # Pump column, flange collar, spout, head, pivot bracket & connected handle
    add_cylinder_bm(bm_bl, 0.13, 0.13, 0.06, 10, (0.0, 0.0, 0.40))
    add_cylinder_bm(bm_bl, 0.072, 0.068, 0.88, 10, (0.0, 0.0, 0.84))
    add_cylinder_bm(bm_r, 0.115, 0.105, 0.12, 10, (0.0, 0.0, 1.30))
    add_cylinder_bm(bm_r, 0.092, 0.082, 0.30, 10, (0.0, 0.0, 1.48))
    add_cylinder_bm(bm_r, 0.108, 0.056, 0.09, 10, (0.0, 0.0, 1.66))
    # Side pivot clevis bracket for handle
    add_uv_box(bm_r, (0.14, 0.11, 0.09), (-0.09, 0.0, 1.46))
    # Water spout pointing +X (cleanly downward arc)
    add_cylinder_bm(bm_st, 0.036, 0.030, 0.42, 8, (0.24, 0.0, 1.18), rot_xyz=(0.0, 1.72, 0.0))
    add_cylinder_bm(bm_st, 0.030, 0.026, 0.12, 8, (0.44, 0.0, 1.11), rot_xyz=(0.0, 2.55, 0.0))
    # Connected downward-angled handle rod + red counterweight grip seated RIGHT on end
    h_pitch = -0.34
    h_len = 0.86
    hx0, hz0 = -0.10, 1.46
    h_cx = hx0 - math.cos(h_pitch) * (h_len * 0.5)
    h_cz = hz0 + math.sin(h_pitch) * (h_len * 0.5)
    h_ex = hx0 - math.cos(h_pitch) * h_len
    h_ez = hz0 + math.sin(h_pitch) * h_len
    add_uv_box(bm_st, (h_len, 0.036, 0.046), (h_cx, 0.0, h_cz), rot_xyz=(0.0, h_pitch, 0.0))
    add_cylinder_bm(bm_r, 0.044, 0.044, 0.18, 10, (h_ex, 0.0, h_ez), rot_xyz=(0.0, math.pi * 0.5 + h_pitch, 0.0))

    return [
        commit_bm("BoreholeConcrete", bm_c, mat_conc),
        commit_bm("BoreholeBrick", bm_b, mat_brick),
        commit_bm("BoreholePumpRed", bm_r, mat_red),
        commit_bm("BoreholePumpBlue", bm_bl, mat_blue),
        commit_bm("BoreholeSteel", bm_st, mat_steel),
    ]


# ---------------------------------------------------------------------------
# 5. Raised Chicken Coop Shed (BAF-03 Timber + Brick Pads + Mabati)
# ---------------------------------------------------------------------------

def build_chicken_coop_shed() -> List[Any]:
    b_alb, b_rgh, b_nrm = create_brick_textures(256, 255)
    t_alb, t_rgh, t_nrm = create_timber_textures(512, 455)
    m_alb, m_rgh, m_nrm = create_mabati_textures((0.46, 0.30, 0.22), (0.38, 0.18, 0.10), 0.50, 256, 355, "CoopMabati")

    mat_brick = make_pbr_mat("CoopBrick", b_alb, b_rgh, b_nrm, roughness=0.86, normal_strength=0.9)
    mat_timber = make_pbr_mat("CoopTimber", t_alb, t_rgh, t_nrm, roughness=0.76, normal_strength=0.75)
    mat_mabati = make_pbr_mat("CoopMabati", m_alb, m_rgh, m_nrm, metallic=0.22, roughness=0.58, normal_strength=0.88)
    mat_wire = make_solid_mat("CoopWireMesh", (0.20, 0.22, 0.24, 1.0), 0.48, metallic=0.75)
    mat_straw = make_solid_mat("CoopStraw", (0.58, 0.46, 0.24, 1.0), 0.94)

    bm_b, bm_t, bm_m, bm_w, bm_s = [bmesh.new() for _ in range(5)]

    # Brick corner footing pads & tapered-height posts tucked cleanly beneath sloped roof
    for px in (-0.90, 0.90):
        for py in (-0.60, 0.60):
            add_uv_box(bm_b, (0.24, 0.24, 0.16), (px, py, 0.08), uv_scale=0.9)
            post_h = 1.22 if py < 0 else 1.42
            add_uv_box(bm_t, (0.09, 0.09, post_h), (px, py, 0.16 + post_h * 0.5))
    # Raised coop floor + timber plank enclosure + side nest box
    add_uv_box(bm_t, (1.88, 1.28, 0.08), (0.0, 0.0, 0.48))
    add_uv_box(bm_t, (1.84, 0.05, 0.88), (0.0, -0.60, 0.96))
    for sz in (0.64, 0.84, 1.04, 1.24):
        add_uv_box(bm_t, (0.04, 1.24, 0.12), (-0.90, 0.0, sz))
        add_uv_box(bm_t, (0.04, 1.24, 0.12), (0.90, 0.0, sz))
    # Nest box wing + straw peeking out
    add_uv_box(bm_t, (0.52, 0.72, 0.44), (-1.18, 0.0, 0.78))
    add_uv_box(bm_s, (1.72, 1.12, 0.06), (0.0, 0.0, 0.54))
    # Slatted front ramp ladder
    add_uv_box(bm_t, (0.34, 0.86, 0.04), (0.35, 0.96, 0.26), rot_xyz=(-0.56, 0.0, 0.0))
    for ri in range(5):
        t = ri / 4.0
        add_uv_box(bm_t, (0.34, 0.04, 0.03), (0.35, 0.62 + t * 0.68, 0.46 - t * 0.40))
    # Wire grille front rails
    for wx in np.linspace(-0.75, 0.75, 7):
        add_uv_box(bm_w, (0.018, 0.018, 0.82), (float(wx), 0.60, 0.96))
    # Rafters & sloping mabati roof
    for rx in (-0.75, 0.0, 0.75):
        add_uv_box(bm_t, (0.06, 1.62, 0.06), (rx, 0.0, 1.50), rot_xyz=(0.18, 0.0, 0.0))
    add_uv_box(bm_m, (2.28, 1.72, 0.04), (0.0, 0.0, 1.56), rot_xyz=(0.18, 0.0, 0.0), uv_scale=0.80)

    return [
        commit_bm("CoopBrick", bm_b, mat_brick),
        commit_bm("CoopTimber", bm_t, mat_timber),
        commit_bm("CoopMabati", bm_m, mat_mabati),
        commit_bm("CoopWire", bm_w, mat_wire),
        commit_bm("CoopStraw", bm_s, mat_straw),
    ]


# ---------------------------------------------------------------------------
# 6. Traditional Raised Ugandan Granary Crib (Thatch Roof + Woven Basket)
# ---------------------------------------------------------------------------

def build_granary_crib() -> List[Any]:
    t_alb, t_rgh, t_nrm = create_timber_textures(256, 466)
    th_alb, th_rgh, th_nrm = create_thatch_textures(512, 92)
    mat_timber = make_pbr_mat("GranaryTimber", t_alb, t_rgh, t_nrm, roughness=0.78, normal_strength=0.8)
    mat_thatch = make_pbr_mat("GranaryThatchRoof", th_alb, th_rgh, th_nrm, roughness=0.92, normal_strength=1.0, double_sided=True)
    mat_wicker = make_solid_mat("GranaryWickerBody", (0.48, 0.34, 0.19, 1.0), 0.90)

    bm_t, bm_w, bm_th = [bmesh.new() for _ in range(3)]
    for i in range(6):
        a = (i / 6.0) * math.tau
        px, py = math.cos(a) * 0.85, math.sin(a) * 0.85
        add_cylinder_bm(bm_t, 0.075, 0.065, 1.05, 7, (px, py, 0.52))
    add_cylinder_bm(bm_t, 1.02, 1.02, 0.08, 12, (0.0, 0.0, 1.04))
    # Woven barrel basket body
    add_cylinder_bm(bm_w, 0.82, 0.92, 1.24, 14, (0.0, 0.0, 1.66))
    # Conical stepped Ugandan grass-thatch roof
    add_cylinder_bm(bm_th, 1.56, 0.86, 0.52, 16, (0.0, 0.0, 2.48))
    add_cylinder_bm(bm_th, 1.06, 0.42, 0.48, 16, (0.0, 0.0, 2.86))
    add_cylinder_bm(bm_th, 0.56, 0.04, 0.42, 14, (0.0, 0.0, 3.22))

    return [
        commit_bm("GranaryTimber", bm_t, mat_timber),
        commit_bm("GranaryWicker", bm_w, mat_wicker),
        commit_bm("GranaryThatch", bm_th, mat_thatch),
    ]


# ---------------------------------------------------------------------------
# 7. Lusuku Banana Plantation Grove (TRUE BAF-03 Multi-Stem Matooke Craft!)
# ---------------------------------------------------------------------------

def build_lusuku_grove_patch() -> List[Any]:
    st_alb, st_rgh, st_nrm = create_matooke_stem_textures(512, seed=55, warmth=0.02)
    lf_alb, lf_rgh, lf_nrm = create_matooke_leaf_textures(512, seed=13, tint_shift=0.03)
    mat_stem = make_pbr_mat("LusukuStem", st_alb, st_rgh, st_nrm, roughness=0.76, normal_strength=0.95)
    mat_leaf = make_pbr_mat("LusukuBananaLeaf", lf_alb, lf_rgh, lf_nrm, alpha_cutout=True, roughness=0.62, normal_strength=0.75)
    mat_bunch = make_solid_mat("LusukuGreenFruit", (0.28, 0.44, 0.12, 1.0), 0.64)
    mat_bud = make_solid_mat("LusukuPurpleBud", (0.36, 0.11, 0.18, 1.0), 0.56)

    bm_stem = bmesh.new()
    stem_uv = bm_stem.loops.layers.uv.new("UVMap")
    bm_blade = bmesh.new()
    blade_uv = bm_blade.loops.layers.uv.new("UVMap")
    bm_stalk = bmesh.new()
    stalk_uv = bm_stalk.loops.layers.uv.new("UVMap")
    bm_bunch = bmesh.new()
    bunch_uv = bm_bunch.loops.layers.uv.new("UVMap")
    bm_bud = bmesh.new()
    bud_uv = bm_bud.loops.layers.uv.new("UVMap")

    rng = random.Random(808)
    clump_specs = [
        # (ox, oy, height, base_r, top_r, lean_x, lean_y, n_leaves, has_bunch)
        (0.0, 0.0, 3.65, 0.17, 0.09, 0.18, 0.08, 10, True),
        (1.65, -0.75, 3.15, 0.15, 0.08, -0.22, 0.16, 9, True),
        (-1.45, -1.05, 2.75, 0.14, 0.075, 0.16, -0.18, 8, False),
        (-0.85, 1.35, 3.35, 0.15, 0.082, -0.14, 0.22, 9, True),
        (1.10, 1.15, 1.85, 0.10, 0.055, 0.12, 0.10, 6, False),
        (-0.35, -0.45, 1.45, 0.08, 0.046, -0.08, -0.10, 5, False),
    ]

    for idx, (ox, oy, h, br, tr, lx, ly, n_leaves, has_bunch) in enumerate(clump_specs):
        pts, rads = [], []
        for i in range(8):
            t = i / 7.0
            r = br * ((1 - t) ** 1.45) + tr * t
            if t < 0.12:
                r *= 1.14 - t
            pts.append(Vector((ox + lx * (t ** 1.5), oy + ly * (t ** 1.5), t * h)))
            rads.append(r)
        add_tapered_tube(bm_stem, stem_uv, pts, rads, radial_segs=8, cap_end=True)

        crown = pts[-1]
        for li in range(n_leaves):
            yaw = (li / n_leaves) * math.tau + idx * 0.7 + rng.uniform(-0.22, 0.22)
            pitch = rng.uniform(0.28, 0.78) if li % 3 != 0 else rng.uniform(0.82, 1.12)
            b_len = h * rng.uniform(0.56, 0.76)
            b_wid = b_len * rng.uniform(0.25, 0.30)
            droop = b_len * rng.uniform(0.46, 0.72)
            add_banana_blade(
                bm_blade, blade_uv, bm_stalk, stalk_uv,
                crown + Vector((0, 0, -0.08)),
                yaw, pitch, b_len, b_wid, droop,
                li * 1.1 + idx, len_segs=5, wid_segs=2,
                petiole_len=0.34, petiole_r=0.026,
            )

        if has_bunch:
            b_ang = idx * 1.9 + 0.4
            b_dir = Vector((math.cos(b_ang), math.sin(b_ang), 0.0))
            b_origin = crown + b_dir * 0.32 + Vector((0, 0, -0.35))
            add_tapered_tube(
                bm_stalk, stalk_uv,
                [crown + Vector((0, 0, -0.10)), crown + b_dir * 0.24 + Vector((0, 0, 0.08)), b_origin + Vector((0, 0, -0.46))],
                [0.032, 0.024, 0.015], radial_segs=6, cap_end=True,
            )
            add_cylinder_bm(bm_bunch, 0.14, 0.19, 0.56, 8, (b_origin.x, b_origin.y, b_origin.z - 0.18))
            add_cylinder_bm(bm_bud, 0.008, 0.068, 0.22, 8, (b_origin.x, b_origin.y, b_origin.z - 0.62))

    return [
        commit_bm("LusukuStems", bm_stem, mat_stem),
        commit_bm("LusukuPetioleStalks", bm_stalk, mat_stem),
        commit_bm("LusukuBlades", bm_blade, mat_leaf),
        commit_bm("LusukuBunches", bm_bunch, mat_bunch),
        commit_bm("LusukuBuds", bm_bud, mat_bud),
    ]


# ---------------------------------------------------------------------------
# 8. Broadleaf Canopy B (TRUE BAF-03 Geometry Nodes Layered Shade Tree!)
# ---------------------------------------------------------------------------

def build_broadleaf_canopy_b() -> List[Any]:
    bk_alb, bk_rgh, bk_nrm = create_bark_textures(512, seed=89)
    sp_alb, sp_rgh, sp_nrm = create_broadleaf_sprig_atlas(512, seed=3033, warm_olive=0.35, tag="BroadleafBSprig")
    mat_bark = make_pbr_mat("BroadleafBBark", bk_alb, bk_rgh, bk_nrm, roughness=0.90, normal_strength=1.0)
    mat_leaf = make_pbr_mat("BroadleafBCanopyLeaf", sp_alb, sp_rgh, sp_nrm, alpha_cutout=True, roughness=0.64, normal_strength=0.65)

    rng = random.Random(3033)
    bm_wood = bmesh.new()
    wood_uv = bm_wood.loops.layers.uv.new("UVMap")

    # Trunk + organic slight curve
    trunk_pts = [
        Vector((0.0, 0.0, 0.0)),
        Vector((0.08, -0.04, 1.1)),
        Vector((0.14, 0.05, 2.35)),
        Vector((0.06, 0.08, 3.25)),
    ]
    add_tapered_tube(bm_wood, wood_uv, trunk_pts, [0.34, 0.25, 0.21, 0.18], radial_segs=8, cap_end=True)

    # Flared buttress roots
    for r_idx in range(5):
        ra = (r_idx / 5.0) * math.tau + rng.uniform(-0.2, 0.2)
        rd = Vector((math.cos(ra), math.sin(ra), 0.0))
        add_tapered_tube(
            bm_wood, wood_uv,
            [Vector((0, 0, 0.72)) + rd * 0.18, rd * 0.48 + Vector((0, 0, 0.22)), rd * 0.92],
            [0.14, 0.095, 0.042], radial_segs=5, cap_end=True,
        )

    canopy_anchors: List[Vector] = []
    fork = trunk_pts[-1]
    for b_idx in range(5):
        ang = (b_idx / 5.0) * math.tau + rng.uniform(-0.25, 0.25)
        elev = rng.uniform(0.32, 0.65)
        b_len = rng.uniform(2.6, 3.65)
        b_dir = Vector((math.cos(ang) * math.cos(elev), math.sin(ang) * math.cos(elev), math.sin(elev))).normalized()
        mid = fork + b_dir * (b_len * 0.52) + Vector((0, 0, 0.24))
        tip = fork + b_dir * b_len + Vector((rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2), 0.16))
        add_tapered_tube(bm_wood, wood_uv, [fork + Vector((0, 0, -0.25)), mid, tip], [0.16, 0.10, 0.056], radial_segs=6, cap_end=True)
        canopy_anchors.append(tip)
        for s_idx in range(2):
            sang = ang + (s_idx - 0.5) * 0.85 + rng.uniform(-0.2, 0.2)
            selev = rng.uniform(0.14, 0.54)
            s_len = rng.uniform(1.3, 2.0)
            s_origin = mid.lerp(tip, rng.uniform(0.45, 0.95))
            s_dir = Vector((math.cos(sang) * math.cos(selev), math.sin(sang) * math.cos(selev), math.sin(selev))).normalized()
            s_mid = s_origin + s_dir * (s_len * 0.5) + Vector((0, 0, 0.16))
            s_tip = s_origin + s_dir * s_len
            add_tapered_tube(bm_wood, wood_uv, [s_origin, s_mid, s_tip], [0.064, 0.038, 0.019], radial_segs=5, cap_end=True)
            canopy_anchors.append(s_tip)
            canopy_anchors.append(s_mid + Vector((0, 0, 0.34)))

    wood_obj = commit_bm("BroadleafBWood", bm_wood, mat_bark)

    # Geometry Nodes instanced curved sprig cards (identical craft to BAF-03 broadleaf-shade-a!)
    bm_sprig = bmesh.new()
    suv = bm_sprig.loops.layers.uv.new("UVMap")
    s_half = 0.98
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
    sprig_mesh = bpy.data.meshes.new("BroadleafBSprigProtoMesh")
    bm_sprig.to_mesh(sprig_mesh)
    bm_sprig.free()
    sprig_proto = bpy.data.objects.new("BroadleafBSprigProto", sprig_mesh)
    sprig_proto.data.materials.append(mat_leaf)
    bpy.context.collection.objects.link(sprig_proto)

    pts_data = []
    for anchor in canopy_anchors:
        for _ in range(3):
            pts_data.append(anchor + Vector((rng.uniform(-0.96, 0.96), rng.uniform(-0.96, 0.96), rng.uniform(-0.36, 0.62))))
    pc_mesh = bpy.data.meshes.new("BroadleafBCanopyPointsMesh")
    pc_mesh.from_pydata([tuple(p) for p in pts_data], [], [])
    pc_obj = bpy.data.objects.new("BroadleafBCanopy", pc_mesh)
    pc_obj.data.materials.append(mat_leaf)
    bpy.context.collection.objects.link(pc_obj)

    mod = pc_obj.modifiers.new(name="GN_FoliageCanopy", type="NODES")
    ng = bpy.data.node_groups.new(name="GN_BroadleafBCanopy", type="GeometryNodeTree")
    mod.node_group = ng
    ng.interface.new_socket(name="Geometry", in_out="INPUT", socket_type="NodeSocketGeometry")
    ng.interface.new_socket(name="Geometry", in_out="OUTPUT", socket_type="NodeSocketGeometry")
    n_in = ng.nodes.new("NodeGroupInput")
    n_out = ng.nodes.new("NodeGroupOutput")
    n_obj = ng.nodes.new("GeometryNodeObjectInfo")
    n_obj.inputs["Object"].default_value = sprig_proto
    n_rand_rot = ng.nodes.new("FunctionNodeRandomValue")
    n_rand_rot.data_type = "FLOAT_VECTOR"
    n_rand_rot.inputs["Min"].default_value = (-0.75, -0.75, 0.0)
    n_rand_rot.inputs["Max"].default_value = (0.75, 0.75, math.tau)
    n_rand_scl = ng.nodes.new("FunctionNodeRandomValue")
    n_rand_scl.data_type = "FLOAT"
    n_rand_scl.inputs["Min"].default_value = 0.80
    n_rand_scl.inputs["Max"].default_value = 1.38
    n_inst = ng.nodes.new("GeometryNodeInstanceOnPoints")
    n_real = ng.nodes.new("GeometryNodeRealizeInstances")
    n_mat = ng.nodes.new("GeometryNodeSetMaterial")
    n_mat.inputs["Material"].default_value = mat_leaf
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
    realized.materials.append(mat_leaf)
    pc_obj.modifiers.remove(mod)
    pc_obj.data = realized
    bpy.data.objects.remove(sprig_proto, do_unlink=True)

    return [wood_obj, pc_obj]


# ---------------------------------------------------------------------------
# 9. Papaya / Pawpaw Tree (Ringed Trunk + Fruit Cluster + Palmate Leaf Crown)
# ---------------------------------------------------------------------------

def build_papaya_pawpaw_tree() -> List[Any]:
    tr_alb, tr_nrm = create_pawpaw_trunk_texture(256)
    lf_alb, lf_nrm = create_palmate_leaf_atlas(256, lobes=7, dark_cassava=False, tag="PawpawLeaf")
    mat_trunk = make_pbr_mat("PawpawTrunk", tr_alb, normal_img=tr_nrm, roughness=0.80, normal_strength=0.9)
    mat_leaf = make_pbr_mat("PawpawLeaf", lf_alb, normal_img=lf_nrm, alpha_cutout=True, roughness=0.60)
    mat_fruit_g = make_solid_mat("PawpawFruitGreen", (0.24, 0.42, 0.12, 1.0), 0.56)
    mat_fruit_a = make_solid_mat("PawpawFruitAmber", (0.64, 0.42, 0.10, 1.0), 0.52)

    bm_t, bm_p, bm_l, bm_fg, bm_fa = [bmesh.new() for _ in range(5)]
    t_uv = bm_t.loops.layers.uv.new("UVMap")
    p_uv = bm_p.loops.layers.uv.new("UVMap")
    l_uv = bm_l.loops.layers.uv.new("UVMap")
    rng = random.Random(414)

    pts = [Vector((0.0, 0.0, 0.0)), Vector((0.04, 0.02, 1.2)), Vector((0.08, -0.02, 2.5)), Vector((0.05, 0.03, 3.65))]
    add_tapered_tube(bm_t, t_uv, pts, [0.16, 0.12, 0.095, 0.075], radial_segs=9, cap_end=True)
    crown = pts[-1]

    # Clustered rounded pawpaws beneath the crown
    for fi in range(8):
        fa = (fi / 8.0) * math.tau + 0.2
        fx = crown.x + math.cos(fa) * 0.15
        fy = crown.y + math.sin(fa) * 0.15
        fz = crown.z - 0.22 - (fi % 3) * 0.15
        target_bm = bm_fa if fi % 3 == 0 else bm_fg
        ret = bmesh.ops.create_uvsphere(
            target_bm, u_segments=8, v_segments=6, radius=0.075,
            matrix=Matrix.Translation((fx, fy, fz)) @ Matrix.Diagonal((0.88, 0.88, 1.38, 1.0)),
        )
        for f in target_bm.faces:
            if all(v in ret["verts"] for v in f.verts):
                f.smooth = True

    # Lush two-tier arching petioles + larger curved palmate cutout blades
    for li in range(15):
        yaw = (li / 15.0) * math.tau + rng.uniform(-0.14, 0.14)
        upper = li < 6
        pitch = 0.62 if upper else 0.14
        plen = 0.72 if upper else 1.06
        d = Vector((math.cos(yaw), math.sin(yaw), 0.0))
        p_end = crown + d * plen + Vector((0, 0, plen * math.sin(pitch) - (0.08 if upper else 0.30)))
        add_tapered_tube(
            bm_p, p_uv,
            [crown + Vector((0, 0, -0.06)), crown.lerp(p_end, 0.5) + Vector((0, 0, 0.16)), p_end],
            [0.021, 0.015, 0.010], radial_segs=5, cap_end=False,
        )
        side = Vector((-d.y, d.x, 0.0))
        b_len = 0.96 if upper else 1.12
        b_wid = b_len * 0.98
        p_start = p_end - d * 0.10
        p_mid = p_end + d * (b_len * 0.42) + Vector((0, 0, 0.10 if upper else -0.06))
        p_tip = p_end + d * b_len + Vector((0, 0, -0.18 if upper else -0.44))
        v0 = bm_l.verts.new(p_start - side * (b_wid * 0.48))
        v1 = bm_l.verts.new(p_start + side * (b_wid * 0.48))
        v2 = bm_l.verts.new(p_mid + side * (b_wid * 0.56))
        v3 = bm_l.verts.new(p_mid - side * (b_wid * 0.56))
        v4 = bm_l.verts.new(p_tip + side * (b_wid * 0.46))
        v5 = bm_l.verts.new(p_tip - side * (b_wid * 0.46))
        for fv, uvs in [
            ((v0, v1, v2, v3), [(0, 0), (1, 0), (1, 0.5), (0, 0.5)]),
            ((v3, v2, v4, v5), [(0, 0.5), (1, 0.5), (1, 1), (0, 1)]),
        ]:
            f = bm_l.faces.new(fv)
            for l, uvc in zip(f.loops, uvs):
                l[l_uv].uv = uvc
            f.smooth = True

    return [
        commit_bm("PawpawTrunkObj", bm_t, mat_trunk),
        commit_bm("PawpawPetiolesObj", bm_p, mat_trunk),
        commit_bm("PawpawLeafCrown", bm_l, mat_leaf),
        commit_bm("PawpawFruitG", bm_fg, mat_fruit_g),
        commit_bm("PawpawFruitA", bm_fa, mat_fruit_a),
    ]


# ---------------------------------------------------------------------------
# 10. Cassava Shamba Crop Patch (Furrowed Red Earth Ridges + Palmate Foliage)
# ---------------------------------------------------------------------------

def build_cassava_shamba_patch() -> List[Any]:
    s_alb, s_rgh, s_nrm = create_murram_soil_textures(256, 615)
    lf_alb, lf_nrm = create_palmate_leaf_atlas(256, lobes=5, dark_cassava=True, tag="CassavaLeaf")
    mat_soil = make_pbr_mat("CassavaRidgeSoil", s_alb, s_rgh, s_nrm, roughness=0.92, normal_strength=0.9)
    mat_stem = make_solid_mat("CassavaWoodyStem", (0.31, 0.25, 0.16, 1.0), 0.86)
    mat_leaf = make_pbr_mat("CassavaLeaf", lf_alb, normal_img=lf_nrm, alpha_cutout=True, roughness=0.64)

    bm_soil, bm_st, bm_lf = [bmesh.new() for _ in range(3)]
    st_uv = bm_st.loops.layers.uv.new("UVMap")
    lf_uv = bm_lf.loops.layers.uv.new("UVMap")
    rng = random.Random(616)

    s_uv = bm_soil.loops.layers.uv.new("UVMap")
    for ry in (-1.15, 0.0, 1.15):
        # Soft rounded trapezoidal red-murram earth ridge mound (never boxy bricks!)
        add_tapered_tube(
            bm_soil, s_uv,
            [Vector((-1.95, ry, 0.04)), Vector((-1.55, ry, 0.10)), Vector((0.0, ry, 0.11)), Vector((1.55, ry, 0.10)), Vector((1.95, ry, 0.04))],
            [0.24, 0.42, 0.44, 0.42, 0.24], radial_segs=7, cap_end=True,
        )
        for rx in (-1.40, -0.45, 0.50, 1.40):
            px = rx + rng.uniform(-0.12, 0.12)
            py = ry + rng.uniform(-0.08, 0.08)
            h = rng.uniform(1.02, 1.48)
            dx1, dy1 = rng.uniform(-0.06, 0.06), rng.uniform(-0.06, 0.06)
            dx2, dy2 = rng.uniform(-0.10, 0.10), rng.uniform(-0.10, 0.10)
            p_base = Vector((px, py, 0.18))
            p_mid = Vector((px + dx1, py + dy1, h * 0.58))
            p_top = Vector((px + dx2, py + dy2, h))
            add_tapered_tube(bm_st, st_uv, [p_base, p_mid, p_top], [0.030, 0.021, 0.013], radial_segs=5, cap_end=True)
            # Attach lush fanned palmate leaf cluster directly to stem crown & upper nodes
            for tier_p, n_cards, card_s in [(p_top, 5, 0.46), (p_mid.lerp(p_top, 0.65), 3, 0.36)]:
                for li in range(n_cards):
                    yaw = (li / n_cards) * math.tau + rng.uniform(-0.35, 0.35)
                    d = Vector((math.cos(yaw), math.sin(yaw), 0.0))
                    s = Vector((-d.y, d.x, 0.0))
                    base = tier_p - d * 0.05
                    tip = tier_p + d * (card_s * 1.45) + Vector((0, 0, rng.uniform(-0.22, -0.02)))
                    v0 = bm_lf.verts.new(base - s * (card_s * 0.72))
                    v1 = bm_lf.verts.new(base + s * (card_s * 0.72))
                    v2 = bm_lf.verts.new(tip + s * (card_s * 0.72))
                    v3 = bm_lf.verts.new(tip - s * (card_s * 0.72))
                    f = bm_lf.faces.new((v0, v1, v2, v3))
                    for l, uvc in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
                        l[lf_uv].uv = uvc
                    f.smooth = True

    return [
        commit_bm("CassavaSoilRidges", bm_soil, mat_soil),
        commit_bm("CassavaStems", bm_st, mat_stem),
        commit_bm("CassavaFoliage", bm_lf, mat_leaf),
    ]


# ---------------------------------------------------------------------------
# 11. Village Boundary Live Hedge (Natural Ficus/Hibiscus Border)
# ---------------------------------------------------------------------------

def build_village_boundary_hedge() -> List[Any]:
    sp_alb, sp_rgh, sp_nrm = create_broadleaf_sprig_atlas(256, seed=909, warm_olive=0.18, tag="HedgeSprig")
    bk_alb, bk_rgh, bk_nrm = create_bark_textures(256, seed=910)
    mat_leaf = make_pbr_mat("HedgeFoliageLeaf", sp_alb, sp_rgh, sp_nrm, alpha_cutout=True, roughness=0.66)
    mat_wood = make_pbr_mat("HedgeStems", bk_alb, bk_rgh, bk_nrm, roughness=0.90)

    bm_w, bm_l = bmesh.new(), bmesh.new()
    w_uv = bm_w.loops.layers.uv.new("UVMap")
    l_uv = bm_l.loops.layers.uv.new("UVMap")
    rng = random.Random(911)

    for sx in np.linspace(-1.35, 1.35, 6):
        add_tapered_tube(
            bm_w, w_uv,
            [Vector((float(sx), rng.uniform(-0.1, 0.1), 0.0)), Vector((float(sx) + rng.uniform(-0.12, 0.12), rng.uniform(-0.14, 0.14), 0.95))],
            [0.036, 0.018], radial_segs=5, cap_end=True,
        )

    for i in range(44):
        cx = rng.uniform(-1.55, 1.55)
        cy = rng.uniform(-0.36, 0.36)
        cz = rng.uniform(0.28, 1.38)
        rot = Euler((rng.uniform(-0.7, 0.7), rng.uniform(-0.7, 0.7), rng.uniform(0, math.tau))).to_matrix()
        s = rng.uniform(0.46, 0.72)
        v0 = bm_l.verts.new(Vector((cx, cy, cz)) + rot @ Vector((-s, -s, 0.0)))
        v1 = bm_l.verts.new(Vector((cx, cy, cz)) + rot @ Vector((s, -s, 0.0)))
        v2 = bm_l.verts.new(Vector((cx, cy, cz)) + rot @ Vector((s, s, 0.08)))
        v3 = bm_l.verts.new(Vector((cx, cy, cz)) + rot @ Vector((-s, s, 0.08)))
        f = bm_l.faces.new((v0, v1, v2, v3))
        for l, uvc in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
            l[l_uv].uv = uvc
        f.smooth = True

    return [
        commit_bm("HedgeWoodStems", bm_w, mat_wood),
        commit_bm("HedgeLeafCards", bm_l, mat_leaf),
    ]


# ---------------------------------------------------------------------------
# 12. Sculpted Ugandan Village Hen (Replaces ugly primitive cones!)
# ---------------------------------------------------------------------------

def build_village_hen() -> List[Any]:
    pl_alb = create_hen_plumage_texture(128)
    mat_plumage = make_pbr_mat("HenPlumage", pl_alb, roughness=0.86)
    mat_comb = make_solid_mat("HenComb", (0.72, 0.12, 0.10, 1.0), 0.52)
    mat_beak = make_solid_mat("HenBeakLegs", (0.76, 0.54, 0.18, 1.0), 0.58)

    bm_b, bm_c, bm_k = bmesh.new(), bmesh.new(), bmesh.new()
    b_uv = bm_b.loops.layers.uv.new("UVMap")

    def add_smooth_ellipsoid(bm: Any, loc: Tuple[float, float, float], scl: Tuple[float, float, float], rot_x: float = 0.0, u_seg: int = 10, v_seg: int = 8):
        mat_e = Matrix.Translation(loc) @ Matrix.Rotation(rot_x, 4, "X") @ Matrix.Diagonal((scl[0], scl[1], scl[2], 1.0))
        ret = bmesh.ops.create_uvsphere(bm, u_segments=u_seg, v_segments=v_seg, radius=1.0, matrix=mat_e)
        uv = bm.loops.layers.uv.get("UVMap") or bm.loops.layers.uv.new("UVMap")
        vs = set(ret["verts"])
        for f in bm.faces:
            if all(v in vs for v in f.verts):
                for loop in f.loops:
                    co = loop.vert.co
                    loop[uv].uv = (co.y * 2.5 + 0.5, co.z * 2.5)
                f.smooth = True

    # Smooth plump Ugandan village hen torso, breast, rounded head & tapered folded wings
    add_smooth_ellipsoid(bm_b, (0.0, -0.01, 0.215), (0.088, 0.135, 0.092), rot_x=-0.10)
    add_smooth_ellipsoid(bm_b, (0.0, 0.092, 0.268), (0.064, 0.064, 0.072), rot_x=0.22)
    add_smooth_ellipsoid(bm_b, (0.0, 0.128, 0.348), (0.048, 0.056, 0.048))
    add_smooth_ellipsoid(bm_b, (0.076, -0.015, 0.222), (0.026, 0.102, 0.064), rot_x=0.12)
    add_smooth_ellipsoid(bm_b, (-0.076, -0.015, 0.222), (0.026, 0.102, 0.064), rot_x=0.12)
    # Soft curved feathered tail fan (3 overlapping tapered plumes)
    for ox, oy, oz, rx in [(0.0, -0.158, 0.295, -0.52), (-0.024, -0.148, 0.285, -0.60), (0.024, -0.148, 0.285, -0.60)]:
        add_smooth_ellipsoid(bm_b, (ox, oy, oz), (0.022, 0.045, 0.092), rot_x=rx, u_seg=7, v_seg=6)

    # Seated scalloped red comb (3 rounded bumps) & teardrop wattle
    for cy, cz, cr in [(0.118, 0.394, 0.017), (0.138, 0.402, 0.020), (0.156, 0.392, 0.015)]:
        add_smooth_ellipsoid(bm_c, (0.0, cy, cz), (0.009, cr, cr * 1.15), u_seg=7, v_seg=5)
    add_smooth_ellipsoid(bm_c, (0.0, 0.168, 0.322), (0.009, 0.013, 0.019), u_seg=7, v_seg=5)

    # Beak + slender legs + spread toes resting flat at z=0
    add_cylinder_bm(bm_k, 0.018, 0.002, 0.046, 6, (0.0, 0.194, 0.344), rot_xyz=(-math.pi * 0.5, 0.0, 0.0))
    for lx in (-0.036, 0.036):
        add_cylinder_bm(bm_k, 0.010, 0.008, 0.155, 6, (lx, 0.0, 0.078))
        add_uv_box(bm_k, (0.016, 0.056, 0.010), (lx, 0.020, 0.005))
        add_uv_box(bm_k, (0.013, 0.044, 0.010), (lx + 0.016, 0.016, 0.005), rot_xyz=(0.0, 0.0, -0.45))
        add_uv_box(bm_k, (0.013, 0.044, 0.010), (lx - 0.016, 0.016, 0.005), rot_xyz=(0.0, 0.0, 0.45))

    return [
        commit_bm("VillageHenBody", bm_b, mat_plumage),
        commit_bm("VillageHenComb", bm_c, mat_comb),
        commit_bm("VillageHenBeakLegs", bm_k, mat_beak),
    ]


# ---------------------------------------------------------------------------
# Headless Thumbnail Renderer (for visual verification!)
# ---------------------------------------------------------------------------

def render_preview_thumb(asset_id: str, objs: List[Any], out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    # Compute bounding sphere
    bpy.context.view_layer.update()
    xs, ys, zs = [], [], []
    for o in objs:
        if o.type != "MESH":
            continue
        mw = o.matrix_world
        for c in o.bound_box:
            wc = mw @ Vector(c)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)
    if not xs:
        return
    cx, cy, cz = 0.5 * (min(xs) + max(xs)), 0.5 * (min(ys) + max(ys)), 0.5 * (min(zs) + max(zs))
    span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 0.5)
    dist = span * 1.48

    # Soft studio floor disk
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=span * 0.72, depth=0.02, location=(cx, cy, -0.015))
    floor = bpy.context.active_object
    fmat = make_solid_mat("PreviewFloor", (0.58, 0.29, 0.18, 1.0), 0.94)
    floor.data.materials.append(fmat)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 14
    scene.cycles.use_denoising = False
    scene.render.resolution_x = 320
    scene.render.resolution_y = 240
    scene.render.image_settings.file_format = "PNG"

    world = bpy.data.worlds.new("PrevWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.72, 0.82, 0.91, 1.0)
        bg.inputs["Strength"].default_value = 0.85
    scene.world = world

    # Warm Kampala morning sun
    sun_d = bpy.data.lights.new("PrevSun", type="SUN")
    sun_d.energy = 3.2
    sun_d.color = (1.0, 0.93, 0.82)
    sun = bpy.data.objects.new("PrevSun", sun_d)
    sun.rotation_euler = (math.radians(52), 0.0, math.radians(-38))
    scene.collection.objects.link(sun)

    cam_d = bpy.data.cameras.new("PrevCam")
    cam_d.lens = 38.0
    cam = bpy.data.objects.new("PrevCam", cam_d)
    cam.location = (cx + dist * 0.78, cy - dist * 0.72, cz + dist * 0.42)
    direction = Vector((cx, cy, cz)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(cam)
    scene.camera = cam

    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)


# ---------------------------------------------------------------------------
# Registry & Main Runner
# ---------------------------------------------------------------------------

ASSET_BUILDERS: List[Tuple[str, Callable[[], List[Any]], Dict[str, float]]] = [
    ("village-homestead-b", build_village_homestead_b, {"lod0": 1.0, "lod1": 0.56, "lod2": 0.30}),
    ("village-homestead-c", build_village_homestead_c, {"lod0": 1.0, "lod1": 0.56, "lod2": 0.30}),
    ("village-trading-kiosk", build_village_trading_kiosk, {"lod0": 1.0, "lod1": 0.58, "lod2": 0.32}),
    ("community-borehole", build_community_borehole, {"lod0": 1.0, "lod1": 0.55, "lod2": 0.30}),
    ("chicken-coop-shed", build_chicken_coop_shed, {"lod0": 1.0, "lod1": 0.58, "lod2": 0.32}),
    ("granary-crib", build_granary_crib, {"lod0": 1.0, "lod1": 0.55, "lod2": 0.30}),
    ("lusuku-grove-patch", build_lusuku_grove_patch, {"lod0": 1.0, "lod1": 0.50, "lod2": 0.24}),
    ("broadleaf-canopy-b", build_broadleaf_canopy_b, {"lod0": 1.0, "lod1": 0.50, "lod2": 0.24}),
    ("papaya-pawpaw-tree", build_papaya_pawpaw_tree, {"lod0": 1.0, "lod1": 0.65, "lod2": 0.45}),
    ("cassava-shamba-patch", build_cassava_shamba_patch, {"lod0": 1.0, "lod1": 0.52, "lod2": 0.26}),
    ("village-boundary-hedge", build_village_boundary_hedge, {"lod0": 1.0, "lod1": 0.55, "lod2": 0.28}),
    ("village-hen", build_village_hen, {"lod0": 1.0, "lod1": 0.55, "lod2": 0.32}),
]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--thumbs", action="store_true", help="Render CPU Cycles verification thumbnails")
    parser.add_argument("--only", type=str, default="", help="Comma-separated asset IDs to build")
    args = parser.parse_args()

    only_set = {s.strip() for s in args.only.split(",") if s.strip()}
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    report: Dict[str, Any] = {}
    t_total = time.time()

    for asset_id, builder, ratios in ASSET_BUILDERS:
        if only_set and asset_id not in only_set:
            continue
        t0 = time.time()
        clear_scene()
        objs = builder()
        bounds = ground_and_center_objects(bpy, objs, center_xy=True)
        enforce_material_culling(bpy, allow_double_sided_names=[
            "LusukuBananaLeaf",
            "BroadleafBCanopyLeaf",
            "PawpawLeaf",
            "CassavaLeaf",
            "HedgeFoliageLeaf",
            "GranaryThatchRoof",
        ])
        res = build_lod_variants_and_export(bpy, objs, OUT_DIR, asset_id, ratios=ratios)
        if args.thumbs:
            render_preview_thumb(asset_id, objs, PREVIEW_DIR / f"{asset_id}.png")
        dt = time.time() - t0
        report[asset_id] = {"bounds": bounds, "tiers": res["tiers"], "seconds": round(dt, 2)}
        t0_tris = res["tiers"].get("lod0", {}).get("triangles", 0)
        t1_tris = res["tiers"].get("lod1", {}).get("triangles", 0)
        t2_tris = res["tiers"].get("lod2", {}).get("triangles", 0)
        print(f"[BAF03-VILLAGE] {asset_id}: lod0={t0_tris}t lod1={t1_tris}t lod2={t2_tris}t h={bounds['height']:.2f}m ({dt:.1f}s)")

    (OUT_DIR.parent / "village_generation_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"[BAF03-VILLAGE] Done in {time.time() - t_total:.1f}s -> {OUT_DIR}")


if __name__ == "__main__":
    main()

"""
BCF-01 — Shared Character Anatomical Foundation (CC0 1.0 MakeHuman hm08 -> Blender 4.2).

Reads the verified CC0 1.0 Public Domain MakeHuman anatomical base mesh
(`base.pack`: 13,378 clean quads / 19,158 verts incl. helpers), parametric
morph targets (`targets.pack`: 1,037 targets — NO ageYears >= 12 CLI cap!),
and barycentric proxy assets (`eyes_high-poly`, `eyebrows_eyebrow002`,
`eyelashes_eyelashes01`, `teeth_teeth_base`, `hair_afro01` curl texture)
DIRECTLY into Blender 4.2 Python — completely decoupled from `ara3d` CLI.

Outputs (isolated under assets-src/blender-character-foundation/bcf01/):
  - bcf01_namukasa_foundation.blend     (editable Blender authoring source)
  - bcf01_namukasa_raw.glb              (Y-up, embedded textures, 29-bone rig)
  - metrics.json                        (real topology, morph, rig, hair stats)
  - bcf01_portrait_front.png            (neutral front portrait)
  - bcf01_portrait_three_quarter.png    (three-quarter portrait)
  - bcf01_portrait_side.png             (side profile)
  - bcf01_closeup_face.png              (macro facial anatomy close-up)
  - bcf01_fullbody_front.png            (full-body front)
  - bcf01_fullbody_side.png             (full-body side)
  - bcf01_lighting_neutral.png          (neutral studio softbox 3-point)
  - bcf01_lighting_baf03.png            (warm East African BAF-03 courtyard rig)
  - bcf01_wireframe_face.png            (actual quad topology wireframe render)
  - bcf01_wireframe_fullbody.png        (full-body topology render)
  - bcf01_identity_compare_male.png     (male youth morph proof on SAME topology)

Run:
  LD_LIBRARY_PATH="/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu" \\
  PYTHONPATH="/tmp/sonko-bpy-env/site-packages" \\
  python3 scripts/blender/generate_bcf01_foundation.py
"""

from __future__ import annotations

import gzip
import json
import math
import struct
import time
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_ROOT = REPO_ROOT / "assets-src" / "makehuman-cc0"
OUT_DIR = REPO_ROOT / "assets-src" / "blender-character-foundation" / "bcf01"
OUT_DIR.mkdir(parents=True, exist_ok=True)

BODY_VERT_COUNT = 13380
SCALE_TO_METERS = 0.1  # MakeHuman uses decimeters (1 unit = 0.1 m)


# ---------------------------------------------------------------------------
# Minimal MHP1 Binary Pack Reader (CC0 1.0 local data, zero CLI needed)
# ---------------------------------------------------------------------------
def read_mhp1(path: Path) -> Tuple[dict, Dict[str, np.ndarray]]:
    raw = gzip.open(path, "rb").read()
    if raw[:4] != b"MHP1":
        raise ValueError(f"Invalid MHP1 magic in {path}")
    hlen = struct.unpack("<I", raw[4:8])[0]
    hdr = json.loads(raw[8 : 8 + hlen].decode("utf-8"))
    base_off = 8 + hlen
    base_off += (4 - (base_off % 4)) % 4

    dtype_map = {
        "Uint8Array": "u1",
        "Uint16Array": "<u2",
        "Uint32Array": "<u4",
        "Float32Array": "<f4",
    }
    arrays: Dict[str, np.ndarray] = {}
    for entry in hdr["arrays"]:
        dt = dtype_map[entry["type"]]
        arrays[entry["name"]] = np.frombuffer(
            raw, dtype=dt, count=entry["length"], offset=base_off + entry["offset"]
        )
    return hdr["meta"], arrays


def apply_targets(
    base_pos: np.ndarray,
    t_meta: dict,
    t_arr: Dict[str, np.ndarray],
    recipe: Dict[str, float],
) -> Tuple[np.ndarray, List[str]]:
    pos = base_pos.copy()
    applied: List[str] = []
    targets = t_meta["targets"]
    idx_all = t_arr["idx"]
    xlo_all, xhi_all = t_arr["xlo"], t_arr["xhi"]
    ylo_all, yhi_all = t_arr["ylo"], t_arr["yhi"]
    zlo_all, zhi_all = t_arr["zlo"], t_arr["zhi"]

    for name, weight in recipe.items():
        if abs(weight) < 1e-5 or name not in targets:
            continue
        start, count, scale = targets[name]
        sl = slice(start, start + count)
        # MHP1 format=2: BOTH `idx` (additive uint16 delta) AND `dx/dy/dz` (modulo-65536 int16 delta) are delta-encoded!
        idxs = np.cumsum(idx_all[sl], dtype=np.int64)
        dx_u = np.cumsum(xlo_all[sl].astype(np.uint32) | (xhi_all[sl].astype(np.uint32) << 8)) & 0xFFFF
        dy_u = np.cumsum(ylo_all[sl].astype(np.uint32) | (yhi_all[sl].astype(np.uint32) << 8)) & 0xFFFF
        dz_u = np.cumsum(zlo_all[sl].astype(np.uint32) | (zhi_all[sl].astype(np.uint32) << 8)) & 0xFFFF
        dx = dx_u.astype(np.uint16).view(np.int16).astype(np.float32) * scale
        dy = dy_u.astype(np.uint16).view(np.int16).astype(np.float32) * scale
        dz = dz_u.astype(np.uint16).view(np.int16).astype(np.float32) * scale
        pos[idxs, 0] += dx * weight
        pos[idxs, 1] += dy * weight
        pos[idxs, 2] += dz * weight
        applied.append(f"{name}:{weight:.2f}")
    return pos, applied


def mh_to_blender(pts: np.ndarray, floor_y: float = 0.0, scale: float = 1.0) -> np.ndarray:
    """Convert MakeHuman (X-left, Y-up, Z-front decimeters) -> Blender (X-left, -Y-front, Z-up meters)."""
    out = np.empty_like(pts, dtype=np.float32)
    s = SCALE_TO_METERS * scale
    out[:, 0] = pts[:, 0] * s
    out[:, 1] = -pts[:, 2] * s
    out[:, 2] = (pts[:, 1] - floor_y) * s
    return out


def compute_proxy_positions(body_pos_mh: np.ndarray, p_meta: dict, p_arr: Dict[str, np.ndarray]) -> np.ndarray:
    """Exact MakeHuman barycentric proxy fitting (refs[3], weights[3], offsets[3])."""
    n_v = p_meta["vertexCount"]
    refs = p_arr["refs"].reshape(n_v, 3)
    w = p_arr["weights"].reshape(n_v, 3, 1)
    off = p_arr["offsets"].reshape(n_v, 3)
    # Compute scale multipliers along proxy's 3 reference axes (handle null axes cleanly!)
    scale_spec = p_meta.get("scale")
    if scale_spec and len(scale_spec) == 3:
        mult = [
            abs(body_pos_mh[scale_spec[ax][0], ax] - body_pos_mh[scale_spec[ax][1], ax]) / max(1e-5, scale_spec[ax][2])
            if scale_spec[ax]
            else 1.0
            for ax in range(3)
        ]
        scaled_off = off * np.array(mult, dtype=np.float32)
    else:
        scaled_off = off
    return (body_pos_mh[refs] * w).sum(axis=1) + scaled_off


def _build_blender_mesh(
    name: str,
    verts_bl: np.ndarray,
    face_verts: np.ndarray,
    uvs: np.ndarray,
    face_uvs: np.ndarray,
    mat: bpy.types.Material | None = None,
    face_sizes: np.ndarray | None = None,
    skip_cornea_uv: bool = False,
) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    uv_2d = uvs.reshape(-1, 2)
    # Support both pure quads (base mesh) and mixed tris/quads (proxies)
    faces: List[List[int]] = []
    fuvs: List[List[int]] = []
    if face_sizes is None:
        faces = face_verts.reshape(-1, 4).tolist()
        fuvs = face_uvs.reshape(-1, 4).tolist()
    else:
        cur = 0
        for sz in face_sizes:
            s = int(sz)
            fv_i = face_verts[cur : cur + s].tolist()
            fu_i = face_uvs[cur : cur + s].tolist()
            cur += s
            if skip_cornea_uv:
                # Filter out eyes_high-poly's opaque white cornea overlay patch (u>0.76, v<0.24)
                # so the glossy Coat-enabled iris + sclera sphere renders crisp dark-brown eyes!
                u_pts = uv_2d[fu_i]
                if np.all((u_pts[:, 0] > 0.76) & (u_pts[:, 1] < 0.24)):
                    continue
            faces.append(fv_i)
            fuvs.append(fu_i)

    mesh.from_pydata(verts_bl.tolist(), [], faces)
    mesh.update()

    # Smooth shade every polygon
    n_p = len(mesh.polygons)
    if n_p > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * n_p)

    # Assign exact per-loop UVs (MHP1/MakeHuman UVs are ALREADY Blender bottom-left origin!)
    uv_layer = mesh.uv_layers.new(name="UVMap")
    uv_data = uv_layer.data
    loop_idx = 0
    for f_uv in fuvs:
        for ui in f_uv:
            u, v = float(uv_2d[ui, 0]), float(uv_2d[ui, 1])
            uv_data[loop_idx].uv = (u, v)
            loop_idx += 1

    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


# ---------------------------------------------------------------------------
# Reference-Matched Textures (Skin grading, eye polish, wispy coily hair card!)
# ---------------------------------------------------------------------------
def _load_image_np(path: Path) -> np.ndarray:
    img = bpy.data.images.load(str(path), check_existing=False)
    w, h = img.size[0], img.size[1]
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)


def _save_np_png(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> bpy.types.Image:
    h, w, _ = rgba.shape
    out = OUT_DIR / f"{name}.png"
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.filepath_raw = str(out)
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


def _grade_reference_skin(is_male: bool = False) -> Tuple[bpy.types.Image, bpy.types.Image]:
    """
    Load CC0 MakeHuman African skin albedo (with natural palms/soles/lips/AO)
    and grade it toward the Creative Director's reference portrait:
      - Rich deep warm chestnut-espresso melanin (never flat orange or plastic brown!)
      - Soft warm cheek & nose-bridge glow
      - Delicate youthful freckles across nose bridge & cheeks (subtle character detail)
      - Matte-satin roughness map (0.48 subtle lip sheen -> 0.56 T-zone -> 0.78 cheeks/body)
    """
    src_name = "skin_young_african_male_bare.jpg" if is_male else "skin_young_african_female_bare.jpg"
    rgba = _load_image_np(DATA_ROOT / "textures" / src_name)
    h, w, _ = rgba.shape
    rgb = rgba[..., :3].copy()

    # Grade into rich deep warm chestnut-espresso melanin matching the Creative Director reference
    rgb = np.power(np.clip(rgb, 1e-4, 1.0), 1.42)
    rgb[..., 0] *= 0.94
    rgb[..., 1] *= 0.74
    rgb[..., 2] *= 0.62

    # Subtle warm nose-bridge/cheek glow & youthful freckles centered on REAL face UV (nose = 0.873, 0.483)!
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]

    face_zone = np.exp(-0.5 * (((u - 0.875) / 0.044) ** 2 + ((v - 0.483) / 0.082) ** 2))
    rgb[..., 0] += 0.048 * face_zone
    rgb[..., 1] += 0.014 * face_zone

    if not is_male:
        rng = np.random.default_rng(2026)
        freckle_mask = np.zeros((h, w), dtype=np.float32)
        for _ in range(110):
            fu = float(rng.normal(0.876, 0.016))
            fv = float(rng.normal(0.483, 0.036))
            rad = float(rng.uniform(0.0009, 0.0019))
            strength = float(rng.uniform(0.18, 0.40))
            d2 = (u - fu) ** 2 + (v - fv) ** 2
            freckle_mask += strength * np.exp(-d2 / (2.0 * rad * rad))
        freckle_mask = np.clip(freckle_mask, 0.0, 0.42) * np.clip(face_zone * 1.6, 0.0, 1.0)
        rgb *= 1.0 - 0.36 * freckle_mask[..., None]

    # Convert back to sRGB-like display values cleanly
    rgb_out = np.power(np.clip(rgb, 0.0, 1.0), 1.0 / 1.06)
    alpha = np.ones((h, w, 1), dtype=np.float32)

    # Matching matte-satin roughness map (avoid plastic gloss!)
    rough = np.full((h, w), 0.72, dtype=np.float32)
    t_zone = np.exp(-0.5 * (((u - 0.880) / 0.025) ** 2 + ((v - 0.483) / 0.056) ** 2))
    rough -= 0.14 * t_zone  # subtle natural satin on nose/forehead/cheekbone
    rough_rgb = np.repeat(np.clip(rough, 0.48, 0.82)[..., None], 3, axis=-1)

    tag = "male" if is_male else "female"
    alb_img = _save_np_png(f"tex_bcf01_skin_{tag}_albedo", np.concatenate([rgb_out, alpha], axis=-1), "sRGB")
    rgh_img = _save_np_png(f"tex_bcf01_skin_{tag}_rough", np.concatenate([rough_rgb, alpha], axis=-1), "Non-Color")
    return alb_img, rgh_img


def _prepare_coily_hair_card_texture() -> bpy.types.Image:
    """
    Extract the REAL wispy coily African curl strand band from CC0 `hair_afro01.png`
    and grade to deep velvety espresso-black (#160D09) — NO chalky grey washout!
    """
    full = _load_image_np(DATA_ROOT / "textures" / "hair_afro01.png")
    h, w, _ = full.shape
    # Blender bottom-left origin: rows 0.195..0.322 hold pure lacy individual curls cleanly above opaque bands!
    strip = full[int(h * 0.195) : int(h * 0.322), :, :].copy()
    rgb = strip[..., :3]
    a = strip[..., 3:4]
    # Rich deep warm espresso-black curl fibers (preserving subtle warm brown backlight tint)
    rgb = np.clip(rgb * 0.40 + np.array([0.008, 0.004, 0.003], dtype=np.float32), 0.0, 1.0)
    sh, sw, _ = strip.shape
    uu = np.linspace(0.0, 1.0, sw, dtype=np.float32)[None, :]
    edge_fade = np.clip(np.minimum(uu / 0.18, (1.0 - uu) / 0.18), 0.0, 1.0)
    a = np.clip(a * edge_fade[..., None] * 1.25, 0.0, 1.0)
    vv = np.linspace(0.0, 1.0, sh, dtype=np.float32)[:, None]
    root_fade = np.clip(vv / 0.36, 0.0, 1.0) ** 1.5
    tip_fade = np.clip((1.0 - vv) / 0.10, 0.0, 1.0)
    a = np.clip(a * root_fade[..., None] * tip_fade[..., None], 0.0, 1.0)

    return _save_np_png("tex_bcf01_coily_card", np.concatenate([rgb, a], axis=-1), "sRGB")


def _prepare_eyes_texture() -> bpy.types.Image:
    rgba = _load_image_np(DATA_ROOT / "textures" / "eyes_darkbrown.png")
    rgb = rgba[..., :3].copy()
    # Clean warm ivory sclera + rich deep dark espresso-brown iris with crisp black pupil
    luma = rgb.mean(axis=-1, keepdims=True)
    sclera_mask = np.clip((luma - 0.35) / 0.25, 0.0, 1.0)
    rgb = rgb * (1.0 - sclera_mask) + np.clip(rgb * 1.15 + np.array([0.02, 0.015, 0.01], dtype=np.float32), 0.0, 0.94) * sclera_mask
    iris_mask = np.clip((0.28 - luma) / 0.16, 0.0, 1.0) * (1.0 - np.clip((0.035 - luma) / 0.025, 0.0, 1.0))
    rgb = np.where(iris_mask > 0.05, rgb * 0.42 * np.array([1.10, 0.92, 0.78], dtype=np.float32), rgb)
    return _save_np_png("tex_bcf01_eyes", np.concatenate([np.clip(rgb, 0.0, 1.0), np.ones_like(rgb[..., :1])], axis=-1), "sRGB")


def _make_materials(
    skin_alb: bpy.types.Image,
    skin_rgh: bpy.types.Image,
    eye_alb: bpy.types.Image,
    hair_card_tex: bpy.types.Image,
) -> Dict[str, bpy.types.Material]:
    mats: Dict[str, bpy.types.Material] = {}

    # 1. Calibrated African Youth Skin (SSS warmth + satin-matte roughness, zero plastic shine!)
    m_skin = bpy.data.materials.new("Mat_BCF01_Skin")
    m_skin.use_nodes = True
    nt = m_skin.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    n_alb = nt.nodes.new("ShaderNodeTexImage")
    n_alb.image = skin_alb
    nt.links.new(n_alb.outputs["Color"], bsdf.inputs["Base Color"])
    n_rgh = nt.nodes.new("ShaderNodeTexImage")
    n_rgh.image = skin_rgh
    nt.links.new(n_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.36
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.14
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.42, 0.20)
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = 0.011
    mats["skin"] = m_skin

    # 2. Eyes (subtle wet cornea coat + deep dark-brown iris!)
    m_eye = bpy.data.materials.new("Mat_BCF01_Eyes")
    m_eye.use_nodes = True
    nt = m_eye.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    n_e = nt.nodes.new("ShaderNodeTexImage")
    n_e.image = eye_alb
    nt.links.new(n_e.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.06
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.28
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.03
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.42
    mats["eyes"] = m_eye

    # 3. Eyebrows (CC0 alpha hair-stroke card — rich dark espresso-black!)
    m_brow = bpy.data.materials.new("Mat_BCF01_Eyebrows")
    m_brow.use_nodes = True
    nt = m_brow.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    b_img = bpy.data.images.load(str(DATA_ROOT / "textures" / "eyebrows_eyebrow002.png"), check_existing=False)
    b_img.pack()
    n_b = nt.nodes.new("ShaderNodeTexImage")
    n_b.image = b_img
    bsdf.inputs["Base Color"].default_value = (0.015, 0.009, 0.006, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.15
    nt.links.new(n_b.outputs["Alpha"], bsdf.inputs["Alpha"])
    m_brow.blend_method = "CLIP" if hasattr(m_brow, "blend_method") else "HASHED"
    mats["brows"] = m_brow

    # 4. Eyelashes (CC0 curled alpha cards!)
    m_lash = bpy.data.materials.new("Mat_BCF01_Eyelashes")
    m_lash.use_nodes = True
    nt = m_lash.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    l_img = bpy.data.images.load(str(DATA_ROOT / "textures" / "eyelashes_eyelashes01.png"), check_existing=False)
    l_img.pack()
    n_l = nt.nodes.new("ShaderNodeTexImage")
    n_l.image = l_img
    bsdf.inputs["Base Color"].default_value = (0.025, 0.016, 0.012, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.78
    nt.links.new(n_l.outputs["Alpha"], bsdf.inputs["Alpha"])
    mats["lashes"] = m_lash

    # 5. Teeth (subtle warm natural ivory — never nuclear #FFFFFF!)
    m_teeth = bpy.data.materials.new("Mat_BCF01_Teeth")
    m_teeth.use_nodes = True
    nt = m_teeth.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    t_img = bpy.data.images.load(str(DATA_ROOT / "textures" / "teeth_teeth_base.png"), check_existing=False)
    t_img.pack()
    n_t = nt.nodes.new("ShaderNodeTexImage")
    n_t.image = t_img
    nt.links.new(n_t.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.24
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.45
    mats["teeth"] = m_teeth

    # 6. Layered Wispy Coily African Hair Cards (deep velvety espresso-black, ZERO chalk-grey sheen!)
    m_hair = bpy.data.materials.new("Mat_BCF01_HairCards")
    m_hair.use_nodes = True
    nt = m_hair.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    n_h = nt.nodes.new("ShaderNodeTexImage")
    n_h.image = hair_card_tex
    nt.links.new(n_h.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(n_h.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.84
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.20
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.04
    if "Sheen Tint" in bsdf.inputs:
        bsdf.inputs["Sheen Tint"].default_value = (0.14, 0.075, 0.045, 1.0)
    mats["hair_cards"] = m_hair

    # 7. Deep Espresso Inner Scalp Hair Shadow Core (blends seamlessly with curl cards!)
    m_scalp = bpy.data.materials.new("Mat_BCF01_HairCore")
    m_scalp.use_nodes = True
    bsdf = m_scalp.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.012, 0.007, 0.005, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.94
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.12
    mats["hair_core"] = m_scalp

    # 8. Simple Neutral Studio Cotton Top (warm amber-terracotta echoing reference & BAF-03!)
    m_top = bpy.data.materials.new("Mat_BCF01_CottonTop")
    m_top.use_nodes = True
    nt = m_top.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 28.0
    noise.inputs["Detail"].default_value = 6.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (0.36, 0.105, 0.025, 1.0)  # deep warm burnt-sienna
    ramp.color_ramp.elements[1].color = (0.72, 0.255, 0.062, 1.0)  # warm ochre-amber
    nt.links.new(tex_coord.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.25
    mats["top"] = m_top

    # 9. Simple Deep Slate-Indigo Shorts (neutral focus on anatomy!)
    m_shorts = bpy.data.materials.new("Mat_BCF01_Shorts")
    m_shorts.use_nodes = True
    bsdf = m_shorts.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.045, 0.068, 0.125, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.90
    mats["shorts"] = m_shorts

    return mats


# ---------------------------------------------------------------------------
# Organic Layered Alpha-Cutout Coily African Hair (Reference-Matched Halo!)
# ---------------------------------------------------------------------------
def _build_coily_afro_hair_cards(
    body_verts_bl: np.ndarray,
    head_center: Vector,
    head_rx: float,
    head_ry: float,
    head_rz: float,
    mats: Dict[str, bpy.types.Material],
    is_male: bool = False,
) -> Tuple[bpy.types.Object, bpy.types.Object]:
    """
    Construct a natural, airy coily African halo (female) or short coily fade (male)
    anchored directly onto each character's REAL skull surface vertices so zero
    cranium ever pokes through across child, female, or male body proportions!
    """
    rng = np.random.default_rng(77 if not is_male else 133)

    # Extract exact skull vertices above ear/eye region & build directional radial surface lookup!
    skull_pts = body_verts_bl[body_verts_bl[:, 2] >= (head_center.z - head_rz * 0.75)]
    cx = float((skull_pts[:, 0].min() + skull_pts[:, 0].max()) * 0.5)
    cy = float((skull_pts[:, 1].min() + skull_pts[:, 1].max()) * 0.5)
    cz = float(head_center.z)
    origin = np.array([cx, cy, cz], dtype=np.float32)
    rel = skull_pts - origin
    rel_len = np.linalg.norm(rel, axis=1, keepdims=True)
    rel_dir = rel / np.maximum(rel_len, 1e-5)

    def skull_surface_point(dir_vec: Vector, offset: float) -> Vector:
        dv = np.array([dir_vec.x, dir_vec.y, dir_vec.z], dtype=np.float32)
        dots = rel_dir @ dv
        # Blend top-6 most-aligned skull vertices for a smooth, bump-free cranium radius!
        top_idx = np.argpartition(dots, -6)[-6:]
        w = np.maximum(dots[top_idx] - dots[top_idx].min() + 1e-4, 1e-4)
        r_surf = float((rel_len[top_idx, 0] * w).sum() / w.sum())
        return Vector(origin) + dir_vec * (r_surf + offset)

    # 1. Soft inner scalp volume (tucked flush under skin at hairline, rising smoothly over crown!)
    bm_core = bmesh.new()
    n_lon, n_lat = 40, 18
    rings = []
    for ri in range(n_lat):
        t = ri / (n_lat - 1)
        ring = []
        for il in range(n_lon):
            th = (2.0 * math.pi * il) / n_lon  # 0 front (-Y), pi back (+Y)
            ct, st = math.cos(th), math.sin(th)
            back_t = (1.0 - ct) * 0.5
            # Balanced natural African hairline: gentle arch mid-forehead (0.41), above ears, into nape (-0.28)
            phi_min = 0.44 - 0.12 * (abs(st) ** 1.4) - 0.66 * (back_t ** 1.35)
            phi = phi_min + t * (0.48 * math.pi - phi_min)
            cph, sph = math.cos(phi), math.sin(phi)
            out_dir = Vector((cph * st, -cph * ct, sph)).normalized()
            base_loft = 0.0055 if is_male else 0.016
            loft = (0.0025 + base_loft * (t ** 0.7)) if is_male else (-0.002 + (base_loft + 0.002) * (t ** 1.05))
            wob = (0.0008 if is_male else 0.0025) * math.sin(th * 4.0 + phi * 5.0) + (0.0006 if is_male else 0.002) * math.cos(th * 7.0 - phi * 6.0)
            p = skull_surface_point(out_dir, loft + wob)
            ring.append(bm_core.verts.new(p))
        rings.append(ring)
    for ri in range(n_lat - 1):
        for il in range(n_lon):
            jn = (il + 1) % n_lon
            bm_core.faces.new((rings[ri][il], rings[ri][jn], rings[ri + 1][jn], rings[ri + 1][il]))
    vt = bm_core.verts.new(skull_surface_point(Vector((0.0, 0.0, 1.0)), 0.017 if not is_male else 0.006))
    for il in range(n_lon):
        jn = (il + 1) % n_lon
        bm_core.faces.new((rings[-1][il], rings[-1][jn], vt))

    core_mesh = bpy.data.meshes.new("BCF01_HairCore")
    bm_core.normal_update()
    bm_core.to_mesh(core_mesh)
    bm_core.free()
    core_mesh.polygons.foreach_set("use_smooth", [True] * len(core_mesh.polygons))
    core_obj = bpy.data.objects.new("BCF01_HairCore", core_mesh)
    bpy.context.collection.objects.link(core_obj)
    core_obj.data.materials.append(mats["hair_core"])

    # 2. Dense layered lacy coily curl cards (NO opaque rectangular card strips!)
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    layers = (
        [(100, (0.026, 0.042), (0.042, 0.056), -0.004),
         (110, (0.040, 0.060), (0.038, 0.052),  0.004),
         (90,  (0.052, 0.076), (0.032, 0.046),  0.010)]
        if not is_male
        else
        [(90,  (0.009, 0.014), (0.018, 0.024), -0.001),
         (90,  (0.012, 0.018), (0.016, 0.022),  0.002)]
    )

    for _layer_idx, (count, len_rng, w_rng, lift) in enumerate(layers):
        for _ci in range(count):
            th = float(rng.uniform(-math.pi, math.pi))
            ct, st = math.cos(th), math.sin(th)
            back_t = (1.0 - ct) * 0.5
            phi_min = 0.43 - 0.12 * (abs(st) ** 1.4) - 0.64 * (back_t ** 1.35)
            u_lat = float(rng.random()) ** 0.78
            phi = phi_min + u_lat * (0.48 * math.pi - phi_min)
            cph, sph = math.cos(phi), math.sin(phi)

            out_dir = Vector((cph * st, -cph * ct, sph)).normalized()
            crown_boost = (0.012 if not is_male else 0.003) * max(0.0, sph)
            root_pos = skull_surface_point(out_dir, lift)

            front_bias = max(0.0, ct) * (1.0 - max(0.0, sph))
            curl_dir = (out_dir + Vector((
                float(rng.uniform(-0.22, 0.22)),
                float(rng.uniform(-0.14, 0.24)) + 0.34 * front_bias,
                float(rng.uniform(0.10, 0.34)) - 0.10 * (1.0 - max(0.0, sph)),
            ))).normalized()

            ref = Vector((0, 0, 1)) if abs(curl_dir.z) < 0.85 else Vector((1, 0, 0))
            side_a = curl_dir.cross(ref).normalized()
            roll = float(rng.uniform(0.0, math.pi))
            side_b = curl_dir.cross(side_a).normalized()
            tan_w = (side_a * math.cos(roll) + side_b * math.sin(roll)).normalized()
            curve_n = curl_dir.cross(tan_w).normalized()

            front_scale = 1.0 - 0.35 * front_bias
            card_len = (float(rng.uniform(*len_rng)) + crown_boost) * front_scale
            card_w = float(rng.uniform(*w_rng)) * 0.5 * (0.85 + 0.15 * front_scale)
            bend = float(rng.uniform(-0.020, 0.020))

            u0 = float(rng.uniform(0.18, 0.62))
            u1 = u0 + float(rng.uniform(0.24, 0.34))
            rows = []
            for tv in (0.0, 0.50, 1.0):
                p_c = root_pos + curl_dir * (card_len * tv) + curve_n * (bend * tv * tv)
                hw = card_w * (1.0 + 0.16 * tv)
                rows.append((bm.verts.new(p_c - tan_w * hw), bm.verts.new(p_c + tan_w * hw), tv))
            for si in range(2):
                a0, b0, tv0 = rows[si]
                a1, b1, tv1 = rows[si + 1]
                f = bm.faces.new((a0, b0, b1, a1))
                f.loops[0][uv_layer].uv = (u0, tv0)
                f.loops[1][uv_layer].uv = (u1, tv0)
                f.loops[2][uv_layer].uv = (u1, tv1)
                f.loops[3][uv_layer].uv = (u0, tv1)

    hair_mesh = bpy.data.meshes.new("BCF01_HairCards")
    bm.normal_update()
    bm.to_mesh(hair_mesh)
    bm.free()
    hair_mesh.polygons.foreach_set("use_smooth", [True] * len(hair_mesh.polygons))
    hair_obj = bpy.data.objects.new("BCF01_HairCards", hair_mesh)
    bpy.context.collection.objects.link(hair_obj)
    hair_obj.data.materials.append(mats["hair_cards"])
    return core_obj, hair_obj


# ---------------------------------------------------------------------------
# Clean Tailored Studio Cotton Top & Indigo Shorts (Fitted to Body Bounds!)
# ---------------------------------------------------------------------------
def _build_tailored_studio_outfit(
    body_bl: np.ndarray,
    j: dict,
    full_bl: np.ndarray,
    mats: Dict[str, bpy.types.Material],
    is_male: bool = False,
) -> Tuple[bpy.types.Object, bpy.types.Object]:
    """
    Build clean, breathable tailored studio cotton top + courtyard skirt (female)
    or fitted indigo shorts (male) measured directly from the morphed character's
    real torso/arm/thigh cross-sections with seamless shoulder yokes & zero gaps.
    """
    neck_z = float(_joint_pos(j, full_bl, "neck01____head").z)
    chest_z = float(_joint_pos(j, full_bl, "spine01____head").z)
    waist_z = float(_joint_pos(j, full_bl, "spine04____head").z)
    hip_z = float(_joint_pos(j, full_bl, "root____head").z)
    sh_l = _joint_pos(j, full_bl, "upperarm01.L____head")
    el_l = _joint_pos(j, full_bl, "lowerarm01.L____head")
    knee_z = float(_joint_pos(j, full_bl, "lowerleg01.L____head").z)
    hip_l_x = float(_joint_pos(j, full_bl, "upperleg01.L____head").x)

    def torso_radii(z_val: float, max_x: float = 0.16, pad_x: float = 0.011, pad_y: float = 0.013) -> Tuple[float, float, float]:
        mask = (np.abs(body_bl[:, 2] - z_val) < 0.030) & (np.abs(body_bl[:, 0]) < max_x)
        pts = body_bl[mask]
        if len(pts) < 6:
            return 0.11, 0.085, 0.0
        rx = float(np.abs(pts[:, 0]).max()) + pad_x
        cy = float((pts[:, 1].min() + pts[:, 1].max()) * 0.5)
        ry = float((pts[:, 1].max() - pts[:, 1].min()) * 0.5) + pad_y
        return rx, ry, cy

    # 1. Cotton T-Shirt (smooth shoulder yoke + seated short sleeves — zero protruding wings!)
    bm_top = bmesh.new()
    uv_t = bm_top.loops.layers.uv.new("UVMap")
    z_bot = hip_z - 0.025
    z_top_collar = neck_z - 0.002
    z_levels = np.linspace(z_bot, z_top_collar, 12)
    n_seg = 40
    sh_top_z = float(sh_l.z) + 0.055
    rings = []
    for iz, zv in enumerate(z_levels):
        t = iz / (len(z_levels) - 1)
        max_x_win = (float(abs(sh_l.x)) + 0.020) if 0.52 <= t <= 0.90 else 0.155
        rx, ry, cy = torso_radii(float(zv), max_x=max_x_win, pad_x=0.013, pad_y=0.016)
        if 0.65 <= t <= 0.92:
            rx = max(rx, float(abs(sh_l.x)) + 0.015 * (1.0 - (t - 0.65) / 0.35))
        if t > 0.88:
            s_t = (t - 0.88) / 0.12
            rx = rx * (1.0 - s_t) + 0.060 * s_t
            ry = ry * (1.0 - s_t) + 0.056 * s_t
        ring = []
        for s in range(n_seg):
            a = (2.0 * math.pi * s) / n_seg
            ct, st = math.cos(a), math.sin(a)
            sh_drop = max(0.0, float(zv) - sh_top_z) * (abs(st) ** 1.5) * max(0.0, (t - 0.65) / 0.35)
            scoop = -0.020 * (t ** 4) * max(0.0, ct)
            ring.append(bm_top.verts.new(Vector((rx * st, cy - ry * ct, float(zv) - sh_drop + scoop))))
        rings.append(ring)
    for r in range(len(rings) - 1):
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            f = bm_top.faces.new((rings[r][s], rings[r][sn], rings[r + 1][sn], rings[r + 1][s]))
            for l in f.loops:
                l[uv_t].uv = (s / n_seg, r / len(rings))

    # Smooth short sleeves seated cleanly inside the shoulder yoke!
    for side in (-1.0, 1.0):
        sh_p = Vector((side * sh_l.x, sh_l.y, sh_l.z - 0.004))
        el_p = Vector((side * el_l.x, el_l.y, el_l.z))
        arm_dir = (el_p - sh_p).normalized()
        sa = arm_dir.cross(Vector((0, 1, 0))).normalized()
        sb = arm_dir.cross(sa).normalized()
        sl_rings = []
        for u_s, r_s in ((-0.048, 0.030), (-0.015, 0.041), (0.028, 0.043), (0.078, 0.041)):
            c = sh_p + arm_dir * u_s
            ring = []
            for s in range(20):
                ang = (2.0 * math.pi * s) / 20.0
                ring.append(bm_top.verts.new(c + (sa * math.cos(ang) + sb * math.sin(ang)) * r_s))
            sl_rings.append(ring)
        for r in range(len(sl_rings) - 1):
            for s in range(20):
                sn = (s + 1) % 20
                bm_top.faces.new((sl_rings[r][s], sl_rings[r][sn], sl_rings[r + 1][sn], sl_rings[r + 1][s]))

    top_mesh = bpy.data.meshes.new("BCF01_CottonTop")
    bm_top.normal_update()
    bm_top.to_mesh(top_mesh)
    bm_top.free()
    top_mesh.polygons.foreach_set("use_smooth", [True] * len(top_mesh.polygons))
    top_obj = bpy.data.objects.new("BCF01_CottonTop", top_mesh)
    bpy.context.collection.objects.link(top_obj)
    top_obj.data.materials.append(mats["top"])
    sol_t = top_obj.modifiers.new("Solidify", "SOLIDIFY")
    sol_t.thickness = 0.0032
    sol_t.offset = 1.0

    # 2. Lower Garment: Indigo A-line Courtyard Skirt (Female) / Thigh-Fitted Shorts (Male)
    bm_sh = bmesh.new()
    if not is_male:
        z_skirt_top = waist_z - 0.012
        z_skirt_bot = knee_z + 0.075
        sk_rings = []
        w_rx, w_ry, w_cy = torso_radii(z_skirt_top, pad_x=0.015, pad_y=0.017)
        h_rx, h_ry, h_cy = torso_radii(hip_z - 0.02, pad_x=0.022, pad_y=0.024)
        z_seq = np.linspace(z_skirt_bot, z_skirt_top, 9)
        for iz, zv in enumerate(z_seq):
            t_up = iz / (len(z_seq) - 1)  # 0 hem -> 1 waist
            if zv >= hip_z - 0.02:
                s_h = (zv - (hip_z - 0.02)) / max(1e-4, z_skirt_top - (hip_z - 0.02))
                rx = h_rx * (1.0 - s_h) + w_rx * s_h
                ry = h_ry * (1.0 - s_h) + w_ry * s_h
                cy = h_cy * (1.0 - s_h) + w_cy * s_h
            else:
                s_down = ((hip_z - 0.02) - zv) / max(1e-4, (hip_z - 0.02) - z_skirt_bot)
                rx = h_rx * (1.0 + 0.24 * s_down)
                ry = h_ry * (1.0 + 0.22 * s_down)
                cy = h_cy
            ring = []
            for s in range(36):
                a = (2.0 * math.pi * s) / 36.0
                # Soft gentle courtyard skirt pleats near the hem
                pleat = 0.005 * (1.0 - t_up) * math.cos(a * 12.0)
                ring.append(bm_sh.verts.new(Vector(((rx + pleat) * math.sin(a), cy - (ry + pleat) * math.cos(a), float(zv)))))
            sk_rings.append(ring)
        for r in range(len(sk_rings) - 1):
            for s in range(36):
                sn = (s + 1) % 36
                bm_sh.faces.new((sk_rings[r][s], sk_rings[r][sn], sk_rings[r + 1][sn], sk_rings[r + 1][s]))
    else:
        pel_rings = []
        for zv in np.linspace(hip_z - 0.045, waist_z - 0.015, 6):
            rx, ry, cy = torso_radii(float(zv), pad_x=0.016, pad_y=0.018)
            ring = []
            for s in range(32):
                a = (2.0 * math.pi * s) / 32.0
                ring.append(bm_sh.verts.new(Vector((rx * math.sin(a), cy - ry * math.cos(a), float(zv)))))
            pel_rings.append(ring)
        for r in range(len(pel_rings) - 1):
            for s in range(32):
                sn = (s + 1) % 32
                bm_sh.faces.new((pel_rings[r][s], pel_rings[r][sn], pel_rings[r + 1][sn], pel_rings[r + 1][s]))

        z_leg_bot = knee_z + 0.08
        for side in (-1.0, 1.0):
            leg_rings = []
            for zv in np.linspace(z_leg_bot, hip_z - 0.015, 4):
                mask = (np.abs(body_bl[:, 2] - zv) < 0.030) & (body_bl[:, 0] * side > 0.005)
                pts = body_bl[mask]
                if len(pts) >= 4:
                    cx = float((pts[:, 0].min() + pts[:, 0].max()) * 0.5)
                    cy = float((pts[:, 1].min() + pts[:, 1].max()) * 0.5)
                    rx = float((pts[:, 0].max() - pts[:, 0].min()) * 0.5) + 0.014
                    ry = float((pts[:, 1].max() - pts[:, 1].min()) * 0.5) + 0.016
                else:
                    cx, cy, rx, ry = side * abs(hip_l_x), 0.0, 0.075, 0.075
                ring = []
                for s in range(22):
                    a = (2.0 * math.pi * s) / 22.0
                    ring.append(bm_sh.verts.new(Vector((cx + rx * math.sin(a), cy - ry * math.cos(a), float(zv)))))
                leg_rings.append(ring)
            for r in range(len(leg_rings) - 1):
                for s in range(22):
                    sn = (s + 1) % 22
                    bm_sh.faces.new((leg_rings[r][s], leg_rings[r][sn], leg_rings[r + 1][sn], leg_rings[r + 1][s]))

    sh_mesh = bpy.data.meshes.new("BCF01_Shorts")
    bm_sh.normal_update()
    bm_sh.to_mesh(sh_mesh)
    bm_sh.free()
    sh_mesh.polygons.foreach_set("use_smooth", [True] * len(sh_mesh.polygons))
    shorts_obj = bpy.data.objects.new("BCF01_Shorts", sh_mesh)
    bpy.context.collection.objects.link(shorts_obj)
    shorts_obj.data.materials.append(mats["shorts"])
    sol_s = shorts_obj.modifiers.new("Solidify", "SOLIDIFY")
    sol_s.thickness = 0.0040
    sol_s.offset = 1.0
    return top_obj, shorts_obj


# ---------------------------------------------------------------------------
# Shared 29-Bone Neutral Humanoid Armature (SONKO_Rig_v1 from exact MH joints!)
# ---------------------------------------------------------------------------
def _joint_pos(jmap: dict, pos_bl: np.ndarray, key: str, fallback=(0.0, 0.0, 0.0)) -> Vector:
    idxs = jmap.get(key)
    if not idxs:
        return Vector(fallback)
    p = pos_bl[idxs].mean(axis=0)
    return Vector((float(p[0]), float(p[1]), float(p[2])))


def _build_sonko_rig(b_meta: dict, full_pos_bl: np.ndarray) -> bpy.types.Object:
    j = b_meta["joints"]
    jp = lambda k: _joint_pos(j, full_pos_bl, k)

    hips_h = jp("root____head")
    spine_h = jp("spine05____head")
    spine1_h = jp("spine03____head")
    spine2_h = jp("spine01____head")
    neck_h = jp("neck01____head")
    head_h = jp("head____head")
    head_t = jp("head____tail")
    jaw_h = jp("jaw____head")
    jaw_t = jp("jaw____tail")
    eye_l_h, eye_l_t = jp("eye.L____head"), jp("eye.L____tail")
    eye_r_h, eye_r_t = jp("eye.R____head"), jp("eye.R____tail")

    def side_arm(s: str):
        return (
            (jp(f"clavicle.{s}____head"), jp(f"clavicle.{s}____tail")),
            (jp(f"upperarm01.{s}____head"), jp(f"lowerarm01.{s}____head")),
            (jp(f"lowerarm01.{s}____head"), jp(f"wrist.{s}____head")),
            (jp(f"wrist.{s}____head"), jp(f"finger3-1.{s}____head")),
        )

    def side_leg(s: str):
        return (
            (jp(f"upperleg01.{s}____head"), jp(f"lowerleg01.{s}____head")),
            (jp(f"lowerleg01.{s}____head"), jp(f"foot.{s}____head")),
            (jp(f"foot.{s}____head"), jp(f"toe2-1.{s}____head")),
            (jp(f"toe2-1.{s}____head"), jp(f"toe2-3.{s}____tail")),
        )

    cl_l, ua_l, la_l, hd_l = side_arm("L")
    cl_r, ua_r, la_r, hd_r = side_arm("R")
    ul_l, ll_l, ft_l, to_l = side_leg("L")
    ul_r, ll_r, ft_r, to_r = side_leg("R")

    bone_defs = [
        ("Hips", None, hips_h, spine_h),
        ("Spine", "Hips", spine_h, spine1_h),
        ("Spine1", "Spine", spine1_h, spine2_h),
        ("Spine2", "Spine1", spine2_h, neck_h),
        ("Neck", "Spine2", neck_h, head_h),
        ("Head", "Neck", head_h, head_t),
        ("HeadTop_End", "Head", head_t, head_t + Vector((0.0, 0.0, 0.03))),
        ("Jaw", "Head", jaw_h, jaw_t),
        ("LeftEye", "Head", eye_l_h, eye_l_t),
        ("RightEye", "Head", eye_r_h, eye_r_t),
        ("LeftShoulder", "Spine2", cl_l[0], cl_l[1]),
        ("LeftArm", "LeftShoulder", ua_l[0], ua_l[1]),
        ("LeftForeArm", "LeftArm", la_l[0], la_l[1]),
        ("LeftHand", "LeftForeArm", hd_l[0], hd_l[1]),
        ("RightShoulder", "Spine2", cl_r[0], cl_r[1]),
        ("RightArm", "RightShoulder", ua_r[0], ua_r[1]),
        ("RightForeArm", "RightArm", la_r[0], la_r[1]),
        ("RightHand", "RightForeArm", hd_r[0], hd_r[1]),
        ("WeaponR", "RightHand", hd_r[1], hd_r[1] + Vector((0.0, -0.06, 0.0))),
        ("LeftUpLeg", "Hips", ul_l[0], ul_l[1]),
        ("LeftLeg", "LeftUpLeg", ll_l[0], ll_l[1]),
        ("LeftFoot", "LeftLeg", ft_l[0], ft_l[1]),
        ("LeftToeBase", "LeftFoot", to_l[0], to_l[1]),
        ("LeftToe_End", "LeftToeBase", to_l[1], to_l[1] + Vector((0.0, -0.02, 0.0))),
        ("RightUpLeg", "Hips", ul_r[0], ul_r[1]),
        ("RightLeg", "RightUpLeg", ll_r[0], ll_r[1]),
        ("RightFoot", "RightLeg", ft_r[0], ft_r[1]),
        ("RightToeBase", "RightFoot", to_r[0], to_r[1]),
        ("RightToe_End", "RightToeBase", to_r[1], to_r[1] + Vector((0.0, -0.02, 0.0))),
    ]

    arm_data = bpy.data.armatures.new("SONKO_Rig_v1_Data")
    arm_obj = bpy.data.objects.new("SONKO_Rig_v1", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    created = {}
    for name, parent, h, t in bone_defs:
        eb = arm_data.edit_bones.new(name)
        eb.head = h
        eb.tail = t if (t - h).length > 0.005 else h + Vector((0.0, 0.0, 0.03))
        if parent and parent in created:
            eb.parent = created[parent]
        created[name] = eb
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


# ---------------------------------------------------------------------------
# Cycles Lighting Rigs & Rendering
# ---------------------------------------------------------------------------
def _setup_lighting(mode: str) -> List[bpy.types.Object]:
    objs: List[bpy.types.Object] = []
    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("World")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")

    def add_area(name: str, loc, target, energy: float, color, size: float):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector(target) - lo.location).to_track_quat("-Z", "Y").to_euler()
        objs.append(lo)

    def add_sun(name: str, rot_deg, energy: float, color, angle_deg: float = 3.5):
        ld = bpy.data.lights.new(name, type="SUN")
        ld.energy = energy
        ld.color = color
        ld.angle = math.radians(angle_deg)
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.rotation_euler = Euler([math.radians(a) for a in rot_deg], "XYZ")
        objs.append(lo)

    if mode == "neutral":
        # Clean light-neutral studio portrait backdrop (matches reference readability!)
        bg.inputs["Color"].default_value = (0.72, 0.73, 0.76, 1.0)
        bg.inputs["Strength"].default_value = 0.55
        add_area("Key", (1.25, -1.75, 1.65), (0.0, 0.0, 1.15), 75.0, (1.0, 0.96, 0.92), 1.15)
        add_area("Fill", (-1.45, -1.45, 1.25), (0.0, 0.0, 1.10), 28.0, (0.88, 0.93, 1.0), 1.55)
        add_area("Rim", (-0.65, 1.55, 1.68), (0.0, 0.0, 1.18), 55.0, (1.0, 0.95, 0.88), 0.95)
        # Tiny crisp pinpoint eye catchlight (never washes out dark-brown iris!)
        add_area("EyeCatch", (0.26, -1.15, 1.30), (0.0, -0.05, 1.17), 3.5, (1.0, 0.98, 0.95), 0.08)
    else:
        # Warm East African BAF-03 sunlit courtyard rig + reddish murram bounce!
        bg.inputs["Color"].default_value = (0.44, 0.62, 0.86, 1.0)
        bg.inputs["Strength"].default_value = 0.68
        add_sun("SunBAF03", (50.0, 6.0, -38.0), 3.4, (1.0, 0.85, 0.64), angle_deg=3.5)
        add_area("SkyFill", (-1.6, -1.5, 2.0), (0.0, 0.0, 1.08), 24.0, (0.76, 0.88, 1.0), 2.1)
        add_area("MurramBounce", (0.15, -0.95, 0.22), (0.0, -0.05, 1.15), 18.0, (0.88, 0.44, 0.22), 1.6)
        add_area("RimGold", (0.95, 1.75, 1.62), (0.0, 0.0, 1.18), 62.0, (1.0, 0.82, 0.54), 1.05)

    # Studio/Murram ground plane
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, radius=4.0, segments=32)
    gm = bpy.data.meshes.new("_Ground")
    bm.to_mesh(gm)
    bm.free()
    go = bpy.data.objects.new("_Ground", gm)
    bpy.context.collection.objects.link(go)
    go.location.z = -0.001
    mat_g = bpy.data.materials.new("_GroundMat")
    mat_g.use_nodes = True
    bsdf = mat_g.node_tree.nodes["Principled BSDF"]
    if mode == "neutral":
        bsdf.inputs["Base Color"].default_value = (0.42, 0.43, 0.46, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.90
    else:
        bsdf.inputs["Base Color"].default_value = (0.38, 0.16, 0.085, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.95
    go.data.materials.append(mat_g)
    objs.append(go)
    return objs


def _clear_temp(objs: List[bpy.types.Object]) -> None:
    for o in objs:
        d = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if d and d.users == 0:
            if isinstance(d, bpy.types.Light):
                bpy.data.lights.remove(d)
            elif isinstance(d, bpy.types.Mesh):
                bpy.data.meshes.remove(d)


def _render(filename: str, cam_loc, target, lens_mm: float = 65.0, res=(720, 864), samples: int = 28, exposure: float = 0.15) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transparent_max_bounces = 24  # prevent black-cutoff rectangles across layered alpha curls!
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    scene.view_settings.exposure = exposure

    cd = bpy.data.cameras.new("_Cam")
    cd.lens = lens_mm
    cam = bpy.data.objects.new("_Cam", cd)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector(cam_loc)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    t0 = time.time()
    scene.render.filepath = str(OUT_DIR / filename)
    bpy.ops.render.render(write_still=True)
    print(f"[BCF-01] Rendered {filename} ({res[0]}x{res[1]}, {samples} spp) in {time.time() - t0:.2f}s")

    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.cameras.remove(cd)


def _render_wireframe_views(body_obj: bpy.types.Object, head_z: float, mid_z: float) -> None:
    """Render actual crisp quad-topology wireframe overlays over neutral clay shading."""
    # Swap temporarily to clean matte clay + Wireframe modifier copy!
    clay_mat = bpy.data.materials.new("_Clay")
    clay_mat.use_nodes = True
    bsdf = clay_mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (0.72, 0.70, 0.68, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.85

    wire_mat = bpy.data.materials.new("_Wire")
    wire_mat.use_nodes = True
    wbsdf = wire_mat.node_tree.nodes["Principled BSDF"]
    wbsdf.inputs["Base Color"].default_value = (0.04, 0.14, 0.28, 1.0)
    wbsdf.inputs["Roughness"].default_value = 0.6

    orig_mats = list(body_obj.data.materials)
    body_obj.data.materials.clear()
    body_obj.data.materials.append(clay_mat)

    wire_copy = body_obj.copy()
    wire_copy.data = body_obj.data.copy()
    bpy.context.collection.objects.link(wire_copy)
    wire_copy.data.materials.clear()
    wire_copy.data.materials.append(wire_mat)
    wm = wire_copy.modifiers.new("Wireframe", "WIREFRAME")
    wm.thickness = 0.00055
    wm.use_replace = True
    wm.use_even_offset = True

    # Hide hair/garments briefly to inspect PURE anatomical quad loops cleanly!
    hidden = []
    for o in bpy.context.scene.objects:
        if o.type == "MESH" and o not in (body_obj, wire_copy) and o.name not in ("_Ground", "BCF01_Eyes"):
            if not o.hide_render:
                o.hide_render = True
                hidden.append(o)

    _render("bcf01_wireframe_face.png", (0.20, -0.56, head_z + 0.01), (0.0, -0.02, head_z - 0.005), lens_mm=85.0, res=(576, 576), samples=10, exposure=0.05)
    _render("bcf01_wireframe_fullbody.png", (0.0, -2.55, mid_z + 0.02), (0.0, 0.0, mid_z), lens_mm=50.0, res=(512, 688), samples=10, exposure=0.05)

    for o in hidden:
        o.hide_render = False
    wire_mesh = wire_copy.data
    bpy.data.objects.remove(wire_copy, do_unlink=True)
    bpy.data.meshes.remove(wire_mesh)
    body_obj.data.materials.clear()
    for m in orig_mats:
        body_obj.data.materials.append(m)
    bpy.data.materials.remove(clay_mat)
    bpy.data.materials.remove(wire_mat)


def _assemble_character(
    is_male: bool,
    b_meta: dict,
    b_arr: Dict[str, np.ndarray],
    t_meta: dict,
    t_arr: Dict[str, np.ndarray],
    hair_card_tex: bpy.types.Image,
    eye_alb: bpy.types.Image,
) -> Dict:
    base_pos = b_arr["positions"].reshape(-1, 3)

    if not is_male:
        # NAMUKASA — authentic ~9–10 yr old Ugandan girl (NO ara3d ageYears >= 12 limit!)
        recipe = {
            "macrodetails/african-female-child": 0.78,
            "macrodetails/african-female-young": 0.22,
            "head/head-age-decr": 0.14,
            # Warm expressive eyes
            "eyes/l-eye-scale-incr": 0.22,
            "eyes/r-eye-scale-incr": 0.22,
            "eyes/l-eye-bag-decr": 0.30,
            "eyes/r-eye-bag-decr": 0.30,
            # Healthy youthful rounded cheeks & graceful heart-shaped jaw
            "cheek/l-cheek-volume-incr": 0.28,
            "cheek/r-cheek-volume-incr": 0.28,
            "cheek/l-cheek-bones-incr": 0.18,
            "cheek/r-cheek-bones-incr": 0.18,
            "chin/chin-bones-decr": 0.18,
            "chin/chin-prominent-decr": 0.12,
            # Refined East African youthful nose (soft bridge, rounded tip, natural alae)
            "nose/nose-width2-incr": 0.16,
            "nose/nose-nostrils-width-incr": 0.18,
            "nose/nose-point-width-incr": 0.14,
            "nose/nose-curve-concave": 0.18,
            # Defined sculpted upper/lower lips & gentle philtrum
            "mouth/mouth-lowerlip-volume-incr": 0.28,
            "mouth/mouth-upperlip-volume-incr": 0.20,
            "mouth/mouth-cupidsbow-incr": 0.18,
            "mouth/mouth-philtrum-volume-incr": 0.20,
            # Warm subtle ASYMMETRIC youthful smile revealing delicate glint of upper teeth!
            "mouth/mouth-angles-up": 0.32,
            "expression/units/african/mouth-corner-puller": 0.22,
            "expression/units/african/mouth-open": 0.10,
            "expression/units/african/eyebrows-left-inner-up": 0.10,
            "expression/units/african/eyebrows-right-extern-up": 0.08,
        }
        target_height = 1.310
    else:
        # MALE YOUTH IDENTITY PROOF on the exact same 13,378-quad topology!
        recipe = {
            "macrodetails/african-male-child": 0.72,
            "macrodetails/african-male-young": 0.28,
            "head/head-age-decr": 0.12,
            "eyes/l-eye-scale-incr": 0.14,
            "eyes/r-eye-scale-incr": 0.14,
            "cheek/l-cheek-bones-incr": 0.26,
            "cheek/r-cheek-bones-incr": 0.26,
            "chin/chin-bones-incr": 0.32,
            "chin/chin-prominent-incr": 0.18,
            "neck/neck-scale-horiz-incr": 0.22,
            "nose/nose-width2-incr": 0.24,
            "nose/nose-nostrils-width-incr": 0.24,
            "mouth/mouth-angles-up": 0.18,
            "expression/units/african/mouth-corner-puller": 0.16,
            "expression/units/african/eyebrows-left-down": 0.08,
            "expression/units/african/eyebrows-right-down": 0.08,
        }
        target_height = 1.340

    posed_mh, applied_targets = apply_targets(base_pos, t_meta, t_arr, recipe)

    body_mh = posed_mh[:BODY_VERT_COUNT]
    floor_y = float(body_mh[:, 1].min())
    raw_h = float(body_mh[:, 1].max() - floor_y) * SCALE_TO_METERS
    height_scale = target_height / raw_h

    full_bl = mh_to_blender(posed_mh, floor_y=floor_y, scale=height_scale)
    body_bl = full_bl[:BODY_VERT_COUNT]

    skin_alb, skin_rgh = _grade_reference_skin(is_male=is_male)
    mats = _make_materials(skin_alb, skin_rgh, eye_alb, hair_card_tex)

    # 1. Real CC0 hm08 body (13,378 clean quads!)
    body_obj = _build_blender_mesh(
        "BCF01_Body",
        body_bl,
        b_arr["faceVerts"],
        b_arr["uvs"],
        b_arr["faceUVs"],
        mat=mats["skin"],
    )

    # 2. Fit CC0 anatomical proxy meshes verbatim via barycentric refs/weights/offsets!
    def add_proxy(pack_name: str, obj_name: str, mat_key: str, skip_cornea_uv: bool = False) -> bpy.types.Object:
        pm, pa = read_mhp1(DATA_ROOT / "proxies" / f"{pack_name}.pack")
        pm_mh = compute_proxy_positions(posed_mh, pm, pa)
        pm_bl = mh_to_blender(pm_mh, floor_y=floor_y, scale=height_scale)
        return _build_blender_mesh(
            obj_name,
            pm_bl,
            pa["faceVerts"],
            pa["uvs"],
            pa["faceUVs"],
            mat=mats[mat_key],
            face_sizes=pa["faceSizes"],
            skip_cornea_uv=skip_cornea_uv,
        )

    eyes_obj = add_proxy("eyes_high-poly", "BCF01_Eyes", "eyes", skip_cornea_uv=True)
    brows_obj = add_proxy("eyebrows_eyebrow002", "BCF01_Eyebrows", "brows")
    lashes_obj = add_proxy("eyelashes_eyelashes01", "BCF01_Eyelashes", "lashes")
    teeth_obj = add_proxy("teeth_teeth_base", "BCF01_Teeth", "teeth")

    # 3. Measure exact anatomical head landmarks directly from MH joint centroids!
    j = b_meta["joints"]
    eye_l = _joint_pos(j, full_bl, "eye.L____head")
    eye_r = _joint_pos(j, full_bl, "eye.R____head")
    head_base = _joint_pos(j, full_bl, "head____head")
    head_top = _joint_pos(j, full_bl, "head____tail")
    head_center = Vector((0.0, (eye_l.y + head_base.y) * 0.42 + 0.042, (eye_l.z + head_top.z) * 0.48))
    head_rx = float(abs(body_bl[body_bl[:, 2] > head_base.z, 0]).max()) * 0.90
    head_rz = float(head_top.z - head_base.z) * 0.56
    head_ry = head_rz * 0.95
    eye_z = float((eye_l.z + eye_r.z) * 0.5)

    # 4. Organic wispy alpha-cutout coily African hair cards (NO solid balls / NO rubber tubes!)
    hair_core, hair_cards = _build_coily_afro_hair_cards(
        body_bl, head_center, head_rx, head_ry, head_rz, mats, is_male=is_male
    )

    # 5. Clean breathable tailored cotton t-shirt + indigo courtyard skirt/shorts!
    top_obj, shorts_obj = _build_tailored_studio_outfit(body_bl, j, full_bl, mats, is_male=is_male)

    # 6. Shared 29-bone neutral SONKO_Rig_v1 armature!
    arm_obj = _build_sonko_rig(b_meta, full_bl)

    return {
        "body_obj": body_obj,
        "eyes_obj": eyes_obj,
        "brows_obj": brows_obj,
        "lashes_obj": lashes_obj,
        "teeth_obj": teeth_obj,
        "hair_core": hair_core,
        "hair_cards": hair_cards,
        "top_obj": top_obj,
        "shorts_obj": shorts_obj,
        "arm_obj": arm_obj,
        "eye_z": eye_z,
        "head_top_z": float(head_top.z),
        "target_height": target_height,
        "applied_targets": applied_targets,
        "body_min_z": float(body_bl[:, 2].min()),
        "body_max_z": float(body_bl[:, 2].max()),
    }


def main() -> None:
    import sys

    part = "all"
    for arg in sys.argv[1:]:
        if arg.startswith("--part="):
            part = arg.split("=", 1)[1].strip()

    t0 = time.time()
    print(f"[BCF-01] Reading CC0 1.0 MakeHuman base.pack & targets.pack (part={part})...")
    b_meta, b_arr = read_mhp1(DATA_ROOT / "base.pack")
    t_meta, t_arr = read_mhp1(DATA_ROOT / "targets.pack")

    # Pre-build shared textures once
    bpy.ops.wm.read_factory_settings(use_empty=True)
    hair_card_tex = _prepare_coily_hair_card_texture()
    eye_alb = _prepare_eyes_texture()
    hair_card_path = OUT_DIR / "tex_bcf01_coily_card.png"
    eye_path = OUT_DIR / "tex_bcf01_eyes.png"

    def reload_shared():
        hc = bpy.data.images.load(str(hair_card_path), check_existing=False)
        hc.pack()
        ey = bpy.data.images.load(str(eye_path), check_existing=False)
        ey.pack()
        return hc, ey

    # ---------------- 1. NAMUKASA (Female Youth Foundation) ----------------
    if part in ("all", "1", "2"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        hc_img, ey_img = reload_shared()
        ctx = _assemble_character(False, b_meta, b_arr, t_meta, t_arr, hc_img, ey_img)
        eye_z = ctx["eye_z"]
        mid_z = ctx["target_height"] * 0.52

        if part in ("all", "1"):
            blend_path = OUT_DIR / "bcf01_namukasa_foundation.blend"
            bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

            mesh_objs = [
                ctx["body_obj"], ctx["eyes_obj"], ctx["brows_obj"], ctx["lashes_obj"],
                ctx["teeth_obj"], ctx["hair_core"], ctx["hair_cards"], ctx["top_obj"], ctx["shorts_obj"],
            ]
            bpy.ops.object.select_all(action="DESELECT")
            ctx["arm_obj"].select_set(True)
            for o in mesh_objs:
                o.select_set(True)
            bpy.context.view_layer.objects.active = ctx["arm_obj"]
            raw_glb = OUT_DIR / "bcf01_namukasa_raw.glb"
            bpy.ops.export_scene.gltf(
                filepath=str(raw_glb),
                export_format="GLB",
                use_selection=True,
                export_yup=True,
                export_apply=True,
                export_texcoords=True,
                export_normals=True,
                export_materials="EXPORT",
            )

            per_mesh = {}
            total_verts = 0
            total_tris = 0
            for o in mesh_objs:
                v_cnt = len(o.data.vertices)
                t_cnt = sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
                total_verts += v_cnt
                total_tris += t_cnt
                per_mesh[o.name] = {
                    "verts": v_cnt,
                    "faces": len(o.data.polygons),
                    "tris": t_cnt,
                    "material": o.data.materials[0].name if o.data.materials else None,
                }
            metrics = {
                "milestone": "BCF-01",
                "license": "CC0 1.0 Universal (MakeHuman hm08 base topology & targets; derived assets owned in Blender)",
                "blenderVersion": bpy.app.version_string,
                "heightMeters": round(ctx["body_max_z"] - ctx["body_min_z"], 4),
                "boundsMinZMeters": round(ctx["body_min_z"], 5),
                "boneCount": len(ctx["arm_obj"].data.bones),
                "totalAuthoringVerts": total_verts,
                "totalAuthoringTris": total_tris,
                "rawGlbBytes": raw_glb.stat().st_size,
                "appliedTargets": ctx["applied_targets"],
                "meshes": per_mesh,
            }
            (OUT_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
            print(f"[BCF-01] Saved .blend & raw GLB ({raw_glb.stat().st_size:,} B) | {total_tris:,} tris | {len(ctx['arm_obj'].data.bones)} bones")

            neut = _setup_lighting("neutral")
            _render("bcf01_portrait_front.png", (0.0, -0.68, eye_z + 0.015), (0.0, -0.02, eye_z + 0.005), lens_mm=72.0, res=(544, 616), samples=14)
            _render("bcf01_portrait_three_quarter.png", (0.38, -0.58, eye_z + 0.025), (0.0, -0.02, eye_z + 0.005), lens_mm=72.0, res=(544, 616), samples=14)
            _render("bcf01_portrait_side.png", (0.72, -0.02, eye_z + 0.01), (0.0, -0.01, eye_z + 0.005), lens_mm=72.0, res=(544, 616), samples=12)
            _render("bcf01_closeup_face.png", (0.05, -0.44, eye_z - 0.015), (0.0, -0.05, eye_z - 0.018), lens_mm=85.0, res=(544, 544), samples=14)
            _render("bcf01_fullbody_front.png", (0.0, -2.55, mid_z + 0.04), (0.0, 0.0, mid_z + 0.02), lens_mm=50.0, res=(480, 640), samples=12)
            _clear_temp(neut)

        if part in ("all", "2"):
            neut = _setup_lighting("neutral")
            _render("bcf01_fullbody_side.png", (2.55, -0.02, mid_z + 0.04), (0.0, 0.0, mid_z + 0.02), lens_mm=50.0, res=(480, 640), samples=12)
            _render("bcf01_lighting_neutral.png", (0.58, -1.55, eye_z - 0.14), (0.0, -0.02, eye_z - 0.14), lens_mm=60.0, res=(544, 616), samples=14)
            _render_wireframe_views(ctx["body_obj"], eye_z, mid_z)
            _clear_temp(neut)

            baf = _setup_lighting("baf03")
            _render("bcf01_lighting_baf03.png", (0.58, -1.55, eye_z - 0.14), (0.0, -0.02, eye_z - 0.14), lens_mm=60.0, res=(544, 616), samples=14, exposure=0.10)
            _clear_temp(baf)

    # ---------------- 2. MALE YOUTH IDENTITY PROOF (SAME 13,378-quad topology!) ----------------
    if part in ("all", "2"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        hc_img2, ey_img2 = reload_shared()
        mctx = _assemble_character(True, b_meta, b_arr, t_meta, t_arr, hc_img2, ey_img2)
        m_neut = _setup_lighting("neutral")
        _render("bcf01_identity_compare_male.png", (0.30, -0.64, mctx["eye_z"] + 0.015), (0.0, -0.02, mctx["eye_z"] + 0.005), lens_mm=72.0, res=(544, 616), samples=14)
        _clear_temp(m_neut)

    print(f"[BCF-01] Complete (part={part}) in {time.time() - t0:.2f}s!")


if __name__ == "__main__":
    main()

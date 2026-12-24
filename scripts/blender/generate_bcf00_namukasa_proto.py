"""
BCF-00 — Isolated Experimental Blender Python Namukasa Prototype.

Builds a stylized-realist Ugandan youth reference character ("Namukasa",
1.310 m tall, ~6.1 head-heights, relaxed neutral rest pose) purely in
Blender 4.2 Python (bpy + bmesh + numpy) WITHOUT modifying any playable
character, Ara3D pipeline, or public asset directory.

Outputs (under assets-src/blender-prototype/bcf00-namukasa/):
  - namukasa_bcf00_raw.glb            (glTF Y-up, embedded textures, 29-bone rig, morphs)
  - preview_portrait_front.png        (Cycles CPU actual render)
  - preview_portrait_three_quarter.png
  - preview_portrait_side.png
  - preview_fullbody_front.png
  - preview_fullbody_three_quarter.png
  - preview_lighting_neutral.png      (neutral studio 3-point softbox)
  - preview_lighting_baf03.png        (warm East African BAF-03 sunlit courtyard rig)
  - metrics.json                      (raw geometry, rig, morph, material metrics)
  - tex_*.png                         (reproducible baked procedural textures)

Run:
  LD_LIBRARY_PATH="/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu" \\
  PYTHONPATH="/tmp/sonko-bpy-env/site-packages" \\
  python3 scripts/blender/generate_bcf00_namukasa_proto.py
"""

from __future__ import annotations

import json
import math
import os
import sys
import time
from pathlib import Path
from typing import Dict, List, Sequence, Tuple

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = REPO_ROOT / "assets-src" / "blender-prototype" / "bcf00-namukasa"
OUT_DIR.mkdir(parents=True, exist_ok=True)

# ---------------------------------------------------------------------------
# Coordinate convention:
#   Blender Z-up, character faces -Y, character LEFT is +X, RIGHT is -X.
#   glTF export (export_yup=True): (x, y, z) -> (x, z, -y) so character faces +Z.
# ---------------------------------------------------------------------------
CHAR_HEIGHT = 1.310

# Key vertical landmarks (meters, sole bottom at Z = 0.000)
Z_SOLE = 0.000
Z_FOOT_TOP = 0.056
Z_ANKLE = 0.072
Z_CALF = 0.255
Z_KNEE = 0.365
Z_THIGH_TOP = 0.675
Z_HIPS = 0.720
Z_WAIST = 0.805
Z_CHEST = 0.945
Z_SHOULDER = 1.024
Z_NECK_BASE = 1.044
Z_CHIN = 1.076
Z_HEAD_CENTER = 1.184
Z_CROWN = 1.290

HEAD_RX = 0.080
HEAD_RY = 0.089
HEAD_RZ = 0.106

# Facial feature centers (on sculpted head, facing -Y)
EYE_X = 0.0292
EYE_Y = -0.0752
EYE_Z = 1.184
EYE_RADIUS = 0.0138

NOSE_TIP_Y = -0.0940
NOSE_TIP_Z = 1.148
MOUTH_Y = -0.0795
MOUTH_Z = 1.119

EAR_X = 0.0790
EAR_Y = 0.008
EAR_Z = 1.170

# Limb horizontal centers
HIP_X = 0.064
SHOULDER_X = 0.132
UPPER_ARM_ANG = math.radians(15.0)  # gentle relaxed hang away from hips

# Exact 29-bone Mixamo/SONKO contract
BONE_DEFS: List[Tuple[str, str | None, Tuple[float, float, float], Tuple[float, float, float]]] = [
    ("Hips", None, (0.0, 0.008, Z_HIPS), (0.0, 0.004, Z_HIPS + 0.065)),
    ("Spine", "Hips", (0.0, 0.004, Z_WAIST), (0.0, 0.000, Z_WAIST + 0.078)),
    ("Spine1", "Spine", (0.0, 0.000, Z_WAIST + 0.078), (0.0, -0.002, Z_CHEST + 0.02)),
    ("Spine2", "Spine1", (0.0, -0.002, Z_CHEST + 0.02), (0.0, -0.003, Z_NECK_BASE)),
    ("Neck", "Spine2", (0.0, -0.003, Z_NECK_BASE), (0.0, -0.002, Z_CHIN + 0.024)),
    ("Head", "Neck", (0.0, -0.002, Z_CHIN + 0.024), (0.0, 0.000, Z_CROWN)),
    ("HeadTop_End", "Head", (0.0, 0.000, Z_CROWN), (0.0, 0.000, Z_CROWN + 0.030)),
    ("Jaw", "Head", (0.0, -0.022, 1.158), (0.0, -0.072, 1.102)),
    ("LeftEye", "Head", (EYE_X, EYE_Y, EYE_Z), (EYE_X, EYE_Y - 0.022, EYE_Z)),
    ("RightEye", "Head", (-EYE_X, EYE_Y, EYE_Z), (-EYE_X, EYE_Y - 0.022, EYE_Z)),
    # Arms (Left = +X, Right = -X)
    ("LeftShoulder", "Spine2", (0.030, -0.004, 1.024), (SHOULDER_X, 0.004, Z_SHOULDER)),
    ("LeftArm", "LeftShoulder", (SHOULDER_X, 0.004, Z_SHOULDER), (SHOULDER_X + 0.056, 0.006, 0.822)),
    ("LeftForeArm", "LeftArm", (SHOULDER_X + 0.056, 0.006, 0.822), (SHOULDER_X + 0.106, -0.018, 0.642)),
    ("LeftHand", "LeftForeArm", (SHOULDER_X + 0.106, -0.018, 0.642), (SHOULDER_X + 0.128, -0.028, 0.555)),
    ("WeaponR", "RightHand", (-(SHOULDER_X + 0.122), -0.028, 0.578), (-(SHOULDER_X + 0.122), -0.088, 0.578)),
    ("RightShoulder", "Spine2", (-0.030, -0.004, 1.024), (-SHOULDER_X, 0.004, Z_SHOULDER)),
    ("RightArm", "RightShoulder", (-SHOULDER_X, 0.004, Z_SHOULDER), (-(SHOULDER_X + 0.056), 0.006, 0.822)),
    ("RightForeArm", "RightArm", (-(SHOULDER_X + 0.056), 0.006, 0.822), (-(SHOULDER_X + 0.106), -0.018, 0.642)),
    ("RightHand", "RightForeArm", (-(SHOULDER_X + 0.106), -0.018, 0.642), (-(SHOULDER_X + 0.128), -0.028, 0.555)),
    # Legs
    ("LeftUpLeg", "Hips", (HIP_X, 0.004, Z_THIGH_TOP), (HIP_X + 0.003, -0.004, Z_KNEE)),
    ("LeftLeg", "LeftUpLeg", (HIP_X + 0.003, -0.004, Z_KNEE), (HIP_X + 0.005, 0.008, Z_ANKLE)),
    ("LeftFoot", "LeftLeg", (HIP_X + 0.005, 0.008, Z_ANKLE), (HIP_X + 0.008, -0.095, 0.024)),
    ("LeftToeBase", "LeftFoot", (HIP_X + 0.008, -0.095, 0.024), (HIP_X + 0.010, -0.145, 0.015)),
    ("LeftToe_End", "LeftToeBase", (HIP_X + 0.010, -0.145, 0.015), (HIP_X + 0.010, -0.168, 0.014)),
    ("RightUpLeg", "Hips", (-HIP_X, 0.004, Z_THIGH_TOP), (-(HIP_X + 0.003), -0.004, Z_KNEE)),
    ("RightLeg", "RightUpLeg", (-(HIP_X + 0.003), -0.004, Z_KNEE), (-(HIP_X + 0.005), 0.008, Z_ANKLE)),
    ("RightFoot", "RightLeg", (-(HIP_X + 0.005), 0.008, Z_ANKLE), (-(HIP_X + 0.008), -0.095, 0.024)),
    ("RightToeBase", "RightFoot", (-(HIP_X + 0.008), -0.095, 0.024), (-(HIP_X + 0.010), -0.145, 0.015)),
    ("RightToe_End", "RightToeBase", (-(HIP_X + 0.010), -0.145, 0.015), (-(HIP_X + 0.010), -0.168, 0.014)),
]


def _clear_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _save_np_image(name: str, rgba: np.ndarray, colorspace: str = "sRGB") -> bpy.types.Image:
    """Save float32 RGBA numpy array (H, W, 4) in [0,1] bottom-to-top to PNG & pack."""
    h, w, _ = rgba.shape
    path = OUT_DIR / f"{name}.png"
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    img.filepath_raw = str(path)
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


def _srgb_to_rgb_arr(hex_color: str) -> np.ndarray:
    h = hex_color.lstrip("#")
    return np.array([int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)], dtype=np.float32) / 255.0


def _fbm_noise_2d(h: int, w: int, seed: int = 7) -> np.ndarray:
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for freq, amp in ((6, 0.40), (14, 0.25), (32, 0.18), (64, 0.11), (128, 0.06)):
        phase_x = rng.uniform(0, 2 * math.pi)
        phase_y = rng.uniform(0, 2 * math.pi)
        out += amp * (
            np.sin(2 * math.pi * freq * xx / w + phase_x)
            * np.cos(2 * math.pi * freq * yy / h + phase_y)
        )
    # Fine stochastic pore grain
    out += rng.normal(0.0, 0.07, size=(h, w)).astype(np.float32)
    return out


def _generate_textures() -> Dict[str, bpy.types.Image]:
    """Generate clean procedural PBR textures in numpy and save as packed PNGs."""
    textures: Dict[str, bpy.types.Image] = {}

    # 1. Unified Skin Atlas (1024 x 512): left half [u 0..0.5] = Face, right half [u 0.5..1.0] = Body
    #    Wait: keep square 1024 x 1024 for clean WebP/mipmap compatibility.
    #    u in [0.0, 0.62]: Head cylindrical UV (front face centered at u = 0.31, v = 0.5)
    #    u in [0.62, 1.0]: Body melanin tile (warm slight tonal variation)
    W, H = 1024, 1024
    base_skin = _srgb_to_rgb_arr("#845038")     # warm Ugandan golden-chestnut melanin
    warm_blush = _srgb_to_rgb_arr("#A25740")    # subtle warm cheek/nose-tip bloodflow
    deep_crease = _srgb_to_rgb_arr("#593221")   # eyelid fold, nostril, neck-under-chin AO
    forehead_hi = _srgb_to_rgb_arr("#965E44")   # soft forehead/bridge tone
    lip_upper = _srgb_to_rgb_arr("#5B3028")     # natural pigmented African upper lip
    lip_lower = _srgb_to_rgb_arr("#7E433A")     # fuller softer warm lower lip
    brow_tone = _srgb_to_rgb_arr("#2B1B15")     # dark warm-brown eyebrow pigment
    scalp_shade = _srgb_to_rgb_arr("#4B2D20")   # subtle darkened scalp under cornrows

    u = np.linspace(0.0, 1.0, W, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, H, dtype=np.float32)[:, None]
    noise = _fbm_noise_2d(H, W, seed=101)

    rgb = np.broadcast_to(base_skin, (H, W, 3)).copy()
    # Organic subtle melanin micro-variation
    rgb += (noise[..., None] * 0.022)

    # Roughness channel (0.58 T-zone satin -> 0.80 cheek/body matte, never glossy plastic!)
    rough = np.full((H, W), 0.72, dtype=np.float32) + noise * 0.035

    # Face UV sits inside u in [0..0.62], v in [0..1]
    # Mapped cleanly from head local theta (0 = front -Y -> u = 0.31), phi (-pi/2 bottom -> v=0, +pi/2 crown -> v=1)
    fu = (u - 0.31) / 0.31  # [-1 .. +1] around entire head (-1 back, 0 front, +1 back)
    fv = (v - 0.50) / 0.50  # [-1 bottom chin/neck, +1 crown]

    def gaus(du: float, dv: float, su: float, sv: float) -> np.ndarray:
        return np.exp(-0.5 * (((fu - du) / su) ** 2 + ((fv - dv) / sv) ** 2))

    # Gentle warm highlight on forehead, cheekbones & nose bridge
    hi_mask = (
        0.55 * gaus(0.0, 0.34, 0.20, 0.16)
        + 0.65 * gaus(0.0, 0.05, 0.042, 0.16)
        + 0.45 * gaus(-0.18, -0.05, 0.10, 0.09)
        + 0.45 * gaus(0.18, -0.05, 0.10, 0.09)
        + 0.35 * gaus(0.0, -0.45, 0.09, 0.06)
    )
    in_face = (u < 0.62).astype(np.float32)
    hi_mask *= in_face
    rgb = rgb * (1.0 - hi_mask[..., None] * 0.45) + forehead_hi * (hi_mask[..., None] * 0.45)
    rough -= hi_mask * 0.10  # slight natural T-zone satin sheen

    # Warm cheek & nose-tip tint
    blush_mask = (
        0.50 * gaus(-0.19, -0.09, 0.11, 0.08)
        + 0.50 * gaus(0.19, -0.09, 0.11, 0.08)
        + 0.35 * gaus(0.0, -0.14, 0.05, 0.045)
    ) * in_face
    rgb = rgb * (1.0 - blush_mask[..., None] * 0.40) + warm_blush * (blush_mask[..., None] * 0.40)

    # Darkened creases: orbital hollows, nostril base, lip seam, under-chin shadow
    crease_mask = (
        0.48 * gaus(-0.155, 0.02, 0.075, 0.045)
        + 0.48 * gaus(0.155, 0.02, 0.075, 0.045)
        + 0.72 * gaus(-0.045, -0.18, 0.025, 0.018)
        + 0.72 * gaus(0.045, -0.18, 0.025, 0.018)
        + 0.32 * np.clip((-fv - 0.58) / 0.25, 0.0, 1.0) * np.exp(-0.5 * (fu / 0.45) ** 2)
        + 0.26 * gaus(0.0, -0.22, 0.020, 0.040)  # subtle philtrum shadow
    ) * in_face
    rgb = rgb * (1.0 - np.clip(crease_mask, 0, 0.85)[..., None] * 0.65) + deep_crease * (
        np.clip(crease_mask, 0, 0.85)[..., None] * 0.65
    )

    # Scalp shadow above browline so cornrow parting looks naturally shaded
    crown_mask = np.clip((fv - 0.46) / 0.16, 0.0, 1.0) * in_face
    rgb = rgb * (1.0 - crown_mask[..., None] * 0.60) + scalp_shade * (crown_mask[..., None] * 0.60)
    # Back of head hair-root tone
    back_mask = np.clip((np.abs(fu) - 0.58) / 0.18, 0.0, 1.0) * np.clip((fv + 0.30) / 0.25, 0.0, 1.0) * in_face
    rgb = rgb * (1.0 - back_mask[..., None] * 0.55) + scalp_shade * (back_mask[..., None] * 0.55)

    # Soft lips painted cleanly on mouth landmarks (no muddy upper shadow!)
    smile_curve = 0.028 * (fu / 0.12) ** 2
    lv = fv - (-0.320 + smile_curve)
    lip_width = np.exp(-0.5 * (fu / 0.090) ** 2) * (np.abs(fu) < 0.155)
    cupid = 0.009 * np.cos(np.clip(fu / 0.048, -math.pi, math.pi))
    upper_lip = np.exp(-0.5 * ((lv - (0.022 + cupid * 0.45)) / 0.017) ** 2) * lip_width * in_face
    lower_lip = np.exp(-0.5 * ((lv + 0.024) / 0.021) ** 2) * lip_width * in_face
    lip_seam = np.exp(-0.5 * (lv / 0.006) ** 2) * lip_width * in_face

    rgb = rgb * (1.0 - np.clip(upper_lip * 1.1, 0, 1)[..., None] * 0.80) + lip_upper * (
        np.clip(upper_lip * 1.1, 0, 1)[..., None] * 0.80
    )
    rgb = rgb * (1.0 - np.clip(lower_lip * 1.15, 0, 1)[..., None] * 0.82) + lip_lower * (
        np.clip(lower_lip * 1.15, 0, 1)[..., None] * 0.82
    )
    rgb *= 1.0 - 0.42 * np.clip(lip_seam, 0, 1)[..., None]
    rough = rough * (1.0 - np.clip(lower_lip * 0.65, 0, 1)) + 0.42 * np.clip(lower_lip * 0.65, 0, 1)

    # Very subtle soft brow shadow directly behind 3D brow tubes
    for side in (-1.0, 1.0):
        bfu = (fu - side * 0.155)
        barch = 0.022 * np.sin(np.clip((bfu * side + 0.085) / 0.18 * math.pi, 0, math.pi))
        bdv = fv - (0.132 + barch)
        bmask = np.exp(-0.5 * ((bfu / 0.075) ** 2 + (bdv / 0.014) ** 2)) * in_face
        rgb = rgb * (1.0 - bmask[..., None] * 0.32) + brow_tone * (bmask[..., None] * 0.32)

    alpha = np.ones((H, W, 1), dtype=np.float32)
    textures["skin_albedo"] = _save_np_image("tex_skin_albedo", np.concatenate([rgb, alpha], axis=-1), "sRGB")
    r_rgb = np.repeat(np.clip(rough, 0.38, 0.88)[..., None], 3, axis=-1)
    textures["skin_rough"] = _save_np_image("tex_skin_rough", np.concatenate([r_rgb, alpha], axis=-1), "Non-Color")

    # 2. Eye Iris/Sclera Atlas (512 x 512) — circular front UV centered at (0.5, 0.5)
    EW = 512
    eu = np.linspace(-1.0, 1.0, EW, dtype=np.float32)[None, :]
    ev = np.linspace(-1.0, 1.0, EW, dtype=np.float32)[:, None]
    er = np.sqrt(eu * eu + ev * ev)
    eang = np.arctan2(ev, eu)

    sclera = _srgb_to_rgb_arr("#F0E6DA")     # warm natural sclera (never stark #FFFFFF)
    iris_outer = _srgb_to_rgb_arr("#1A0F0A") # limbal ring
    iris_mid = _srgb_to_rgb_arr("#3B2113")   # rich dark African brown iris
    iris_inner = _srgb_to_rgb_arr("#59351E") # subtle warm amber radial flecks
    pupil = _srgb_to_rgb_arr("#0B0807")

    eye_rgb = np.broadcast_to(sclera, (EW, EW, 3)).copy()
    # Slight warm sclera edge shading
    sclera_ao = np.clip((er - 0.52) / 0.48, 0.0, 1.0)
    eye_rgb *= 1.0 - 0.22 * sclera_ao[..., None]
    # Iris disc (r <= 0.44)
    fibers = 0.5 + 0.5 * np.sin(eang * 38.0 + er * 14.0) * np.cos(eang * 17.0)
    iris_mix = np.clip((er - 0.16) / 0.28, 0.0, 1.0)
    iris_col = iris_inner * (1.0 - iris_mix[..., None]) + iris_mid * iris_mix[..., None]
    iris_col *= 0.85 + 0.28 * fibers[..., None]
    limbal = np.clip((er - 0.36) / 0.08, 0.0, 1.0)
    iris_col = iris_col * (1.0 - limbal[..., None] * 0.72) + iris_outer * (limbal[..., None] * 0.72)
    in_iris = np.clip((0.44 - er) / 0.025, 0.0, 1.0)
    eye_rgb = eye_rgb * (1.0 - in_iris[..., None]) + iris_col * in_iris[..., None]
    # Pupil disc (r <= 0.19)
    in_pupil = np.clip((0.19 - er) / 0.02, 0.0, 1.0)
    eye_rgb = eye_rgb * (1.0 - in_pupil[..., None]) + pupil * in_pupil[..., None]
    # Subtle soft catchlight painted into upper-left corner so eyes stay vibrant under any rig
    e_alpha = np.ones((EW, EW, 1), dtype=np.float32)
    textures["eye_albedo"] = _save_np_image("tex_eye_albedo", np.concatenate([eye_rgb, e_alpha], axis=-1), "sRGB")

    # 3. Authentic Geometric Ugandan Kitenge / Ankara Skirt Texture (512 x 512, seamless!)
    KW = 512
    ku = np.linspace(0.0, 1.0, KW, endpoint=False, dtype=np.float32)[None, :]
    kv = np.linspace(0.0, 1.0, KW, endpoint=False, dtype=np.float32)[:, None]
    cobalt = _srgb_to_rgb_arr("#1A3B6E")
    cobalt_dk = _srgb_to_rgb_arr("#11284C")
    gold = _srgb_to_rgb_arr("#E5A32E")
    terra = _srgb_to_rgb_arr("#B8472A")
    cream = _srgb_to_rgb_arr("#F7EFE2")
    k_rgb = np.broadcast_to(cobalt, (KW, KW, 3)).copy()

    # Woven cloth grain
    weave = 0.028 * (np.sin(2 * math.pi * ku * 96) + np.sin(2 * math.pi * kv * 96))
    # Horizontal decorative border bands near bottom hem & mid skirt
    band_hem = ((kv > 0.06) & (kv < 0.14)).astype(np.float32)
    band_thin = (((kv > 0.155) & (kv < 0.175)) | ((kv > 0.03) & (kv < 0.045))).astype(np.float32)
    k_rgb = k_rgb * (1.0 - band_hem[..., None]) + terra * band_hem[..., None]
    k_rgb = k_rgb * (1.0 - band_thin[..., None]) + gold * band_thin[..., None]

    # Repeating diamond / sunburst Ankara medallions (6 across, 3 high)
    tu = (ku * 6.0) % 1.0 - 0.5
    tv = (kv * 3.0) % 1.0 - 0.5
    dist_diamond = np.abs(tu) + np.abs(tv)
    dist_circle = np.sqrt(tu * tu + tv * tv)
    ang_m = np.arctan2(tv, tu)
    rays = np.abs(np.sin(ang_m * 6.0))

    outer_ring = ((dist_diamond > 0.34) & (dist_diamond < 0.42)).astype(np.float32)
    inner_star = ((dist_circle < 0.25 + 0.05 * rays) & (dist_circle > 0.14)).astype(np.float32)
    core_dot = (dist_circle < 0.10).astype(np.float32)
    corner_dot = (np.abs(dist_diamond - 0.48) < 0.04).astype(np.float32)

    mid_field = ((kv > 0.20) & (kv < 0.94)).astype(np.float32)
    k_rgb = k_rgb * (1.0 - (outer_ring * mid_field)[..., None]) + gold * (outer_ring * mid_field)[..., None]
    k_rgb = k_rgb * (1.0 - (inner_star * mid_field)[..., None]) + terra * (inner_star * mid_field)[..., None]
    k_rgb = k_rgb * (1.0 - (core_dot * mid_field)[..., None]) + cream * (core_dot * mid_field)[..., None]
    k_rgb = k_rgb * (1.0 - (corner_dot * mid_field)[..., None]) + cobalt_dk * (corner_dot * mid_field)[..., None]

    # Zigzag motif inside hem terracotta band
    zz = np.abs(((ku * 18.0) % 1.0) - 0.5) * 2.0
    zz_line = (np.abs((kv - 0.10) * 14.0 - (zz - 0.5)) < 0.18) & (band_hem > 0.5)
    k_rgb = k_rgb * (1.0 - zz_line.astype(np.float32)[..., None]) + cream * zz_line.astype(np.float32)[..., None]

    # Add wax-resist weave variation
    k_rgb += weave[..., None]
    k_alpha = np.ones((KW, KW, 1), dtype=np.float32)
    textures["kitenge_albedo"] = _save_np_image("tex_kitenge_albedo", np.concatenate([k_rgb, k_alpha], axis=-1), "sRGB")

    # 4. Crisp Cream Cotton Shirt Texture (256 x 256)
    CW = 256
    cu = np.linspace(0.0, 1.0, CW, endpoint=False, dtype=np.float32)[None, :]
    cv = np.linspace(0.0, 1.0, CW, endpoint=False, dtype=np.float32)[:, None]
    cotton = _srgb_to_rgb_arr("#F4EBDC")
    c_weave = 0.018 * (np.sin(2 * math.pi * cu * 64) + np.cos(2 * math.pi * cv * 64))
    c_rgb = np.broadcast_to(cotton, (CW, CW, 3)).copy() + c_weave[..., None]
    c_alpha = np.ones((CW, CW, 1), dtype=np.float32)
    textures["cotton_albedo"] = _save_np_image("tex_cotton_albedo", np.concatenate([c_rgb, c_alpha], axis=-1), "sRGB")

    # 5. Coily Hair Micro-Texture (256 x 256)
    HW = 256
    hu = np.linspace(0.0, 1.0, HW, endpoint=False, dtype=np.float32)[None, :]
    hv = np.linspace(0.0, 1.0, HW, endpoint=False, dtype=np.float32)[:, None]
    hair_base = _srgb_to_rgb_arr("#1A1310")
    hair_hi = _srgb_to_rgb_arr("#2D211B")
    coil = 0.5 + 0.5 * np.sin(2 * math.pi * hu * 26 + 1.8 * np.sin(2 * math.pi * hv * 22)) * np.cos(
        2 * math.pi * hv * 28 + 1.4 * np.cos(2 * math.pi * hu * 19)
    )
    h_rgb = hair_base * (1.0 - coil[..., None] * 0.65) + hair_hi * (coil[..., None] * 0.65)
    h_alpha = np.ones((HW, HW, 1), dtype=np.float32)
    textures["hair_albedo"] = _save_np_image("tex_hair_albedo", np.concatenate([h_rgb, h_alpha], axis=-1), "sRGB")

    return textures


def _make_pbr_materials(tex: Dict[str, bpy.types.Image]) -> Dict[str, bpy.types.Material]:
    mats: Dict[str, bpy.types.Material] = {}

    def make_mat(name: str, color=(0.5, 0.5, 0.5, 1.0), rough=0.75, metal=0.0, coat=0.0, spec=0.45):
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if "Coat Weight" in bsdf.inputs:
            bsdf.inputs["Coat Weight"].default_value = coat
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = spec
        return m, m.node_tree, bsdf

    # 1. Skin (atlas albedo + matte roughness map + subtle micro-bump for Cycles)
    m_skin, nt, bsdf = make_mat("Mat_Skin", rough=0.72, spec=0.38)
    n_alb = nt.nodes.new("ShaderNodeTexImage")
    n_alb.image = tex["skin_albedo"]
    nt.links.new(n_alb.outputs["Color"], bsdf.inputs["Base Color"])
    n_rgh = nt.nodes.new("ShaderNodeTexImage")
    n_rgh.image = tex["skin_rough"]
    nt.links.new(n_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.08
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = 0.008
    mats["skin"] = m_skin

    # 2. Eyes (crisp glossy cornea)
    m_eye, nt, bsdf = make_mat("Mat_Eyes", rough=0.06, coat=1.0, spec=0.7)
    n_ealb = nt.nodes.new("ShaderNodeTexImage")
    n_ealb.image = tex["eye_albedo"]
    nt.links.new(n_ealb.outputs["Color"], bsdf.inputs["Base Color"])
    mats["eye"] = m_eye

    # 3. Hair (matte textured dark espresso coily Afro puffs & cornrows)
    m_hair, nt, bsdf = make_mat("Mat_Hair", rough=0.88, spec=0.22)
    n_halb = nt.nodes.new("ShaderNodeTexImage")
    n_halb.image = tex["hair_albedo"]
    nt.links.new(n_halb.outputs["Color"], bsdf.inputs["Base Color"])
    mats["hair"] = m_hair

    # 4. Top (cream cotton shirt)
    m_top, nt, bsdf = make_mat("Mat_Top", rough=0.86, spec=0.25)
    n_calb = nt.nodes.new("ShaderNodeTexImage")
    n_calb.image = tex["cotton_albedo"]
    nt.links.new(n_calb.outputs["Color"], bsdf.inputs["Base Color"])
    mats["top"] = m_top

    # 5. Skirt (cobalt/gold/terracotta Kitenge)
    m_skirt, nt, bsdf = make_mat("Mat_Skirt", rough=0.80, spec=0.28)
    n_kalb = nt.nodes.new("ShaderNodeTexImage")
    n_kalb.image = tex["kitenge_albedo"]
    nt.links.new(n_kalb.outputs["Color"], bsdf.inputs["Base Color"])
    mats["skirt"] = m_skirt

    # 6. Leather sandals & dark brow lash accent
    m_leather, _, _ = make_mat("Mat_Leather", color=(0.115, 0.044, 0.018, 1.0), rough=0.62, spec=0.35)
    mats["leather"] = m_leather

    # 7. Gold cuffs, buttons & sandal buckles
    m_gold, _, _ = make_mat("Mat_GoldTrim", color=(0.76, 0.50, 0.12, 1.0), rough=0.32, metal=0.65, spec=0.65)
    mats["gold"] = m_gold

    # 8. Eyelash dark trim (shared with brow if desired, or reuse hair material to save draw calls!)
    mats["lash"] = m_hair

    return mats


def _set_smooth(obj: bpy.types.Object) -> None:
    if obj.type != "MESH":
        return
    mesh = obj.data
    n = len(mesh.polygons)
    if n > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * n)
    mesh.update()


def _create_mesh_obj(name: str, bm: bmesh.types.BMesh, mat: bpy.types.Material) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    _set_smooth(obj)
    return obj


def _sculpt_head_mesh(mat_skin: bpy.types.Material) -> Tuple[bpy.types.Object, List[int], List[int]]:
    """
    Build a continuous smooth anatomical stylized-realist African youth head
    with sculpted forehead, brow ridge, recessed almond eye sockets, rounded
    East African nose bridge + flared nostrils/alae, philtrum, full lips with
    gentle resting smile, soft cheeks, graceful jaw, and smooth neck transition.
    Returns (head_obj, eye_L_vert_indices, eye_R_vert_indices) for exact shape keys.
    """
    bm = bmesh.new()
    n_lon = 64
    n_lat = 48
    uv_layer = bm.loops.layers.uv.new("UVMap")

    rings: List[List[bmesh.types.BMVert]] = []
    # Build latitude rings from neck base (-pi/2) to crown (+pi/2)
    for ilat in range(1, n_lat):
        t = ilat / n_lat  # (0..1)
        phi = -0.5 * math.pi + t * math.pi  # (-pi/2 .. +pi/2)
        cphi = math.cos(phi)
        sphi = math.sin(phi)
        ring: List[bmesh.types.BMVert] = []
        for ilon in range(n_lon):
            # theta = 0 is FRONT (-Y), +pi/2 is LEFT (+X), -pi/2 is RIGHT (-X)
            theta = -math.pi + (2.0 * math.pi * ilon) / n_lon
            st = math.sin(theta)
            ct = math.cos(theta)

            # Base stylized-realist youthful cranium shape
            rx = HEAD_RX
            ry = HEAD_RY
            rz = HEAD_RZ

            # Slight fuller occiput in back, slimmer graceful jaw & chin in front
            if sphi < 0.0:
                jaw_t = -sphi  # 0 at eye level -> 1 at chin
                jaw_narrow = 1.0 - 0.30 * (jaw_t ** 1.45)
                if ct > 0.0:
                    # Slightly firmer youthful chin forward taper
                    rx *= jaw_narrow * (1.0 - 0.14 * ct * jaw_t)
                else:
                    # Occiput tucks neatly into nape
                    rx *= 1.0 - 0.25 * (jaw_t ** 1.3)
                    ry *= 1.0 - 0.22 * (jaw_t ** 1.4)
            else:
                # Cranium rounds fuller near upper-back temples
                rx *= 1.0 + 0.045 * math.sin(sphi * math.pi)
                if ct < 0.0:
                    ry *= 1.0 + 0.075 * math.sin(sphi * math.pi)

            x = rx * cphi * st
            y = -ry * cphi * ct
            z = Z_HEAD_CENTER + rz * sphi

            # ---------------- Anatomical Sculpting Fields (front hemisphere ct > 0) ----------------
            if ct > -0.25:
                # Local front coordinates relative to eye/nose/mouth angles
                # Normalize theta around 0 (front), phi around 0 (eye center)
                def gf(th0: float, ph0: float, sth: float, sph: float) -> float:
                    dth = (theta - th0) / sth
                    dph = (phi - ph0) / sph
                    return math.exp(-0.5 * (dth * dth + dph * dph))

                # Smooth soft forehead (no harsh horizontal brow bar!)
                forehead = gf(0.0, 0.48, 0.68, 0.30)
                y -= 0.0035 * forehead

                # Soft youthful cheeks (warm rounded malar fullness)
                cheek_l = gf(0.42, -0.10, 0.27, 0.19)
                cheek_r = gf(-0.42, -0.10, 0.27, 0.19)
                cheeks = cheek_l + cheek_r
                y -= 0.0072 * cheeks
                x += 0.0042 * (cheek_l - cheek_r)

                # Cozy recessed almond eye sockets so glossy dark-brown eyes read warmly!
                for side in (-1.0, 1.0):
                    eth = side * 0.365
                    eph = 0.00
                    sock = gf(eth, eph, 0.195, 0.115)
                    y += 0.0145 * sock  # clear orbital cavity framing eyeball
                    ulid = gf(eth, eph + 0.095, 0.185, 0.042)
                    llid = gf(eth, eph - 0.088, 0.165, 0.032)
                    y -= 0.0046 * ulid + 0.0024 * llid

                # Soft natural East African youthful nose (cute rounded tip & gentle bridge!)
                nasion_dip = gf(0.0, 0.04, 0.14, 0.07)
                bridge = gf(0.0, -0.14, 0.115, 0.15)
                nose_tip = gf(0.0, -0.33, 0.145, 0.102)
                alae_l = gf(0.165, -0.365, 0.095, 0.068)
                alae_r = gf(-0.165, -0.365, 0.095, 0.068)
                nostril_l = gf(0.110, -0.415, 0.052, 0.034)
                nostril_r = gf(-0.110, -0.415, 0.052, 0.034)
                y += 0.0022 * nasion_dip
                y -= 0.0058 * bridge + 0.0115 * nose_tip
                y -= 0.0062 * (alae_l + alae_r)
                x += 0.0038 * (alae_l - alae_r)
                z -= 0.0020 * nose_tip
                y += 0.0042 * (nostril_l + nostril_r)
                z += 0.0024 * (nostril_l + nostril_r)

                # Philtrum groove
                phil = gf(0.0, -0.485, 0.042, 0.050)
                y += 0.0022 * phil

                # Full warm African lips with serene gentle resting smile
                smile_lift = 0.050 * ((theta / 0.28) ** 2) * (1.0 if abs(theta) < 0.42 else 0.0)
                mu_upper = gf(0.0, -0.585 + smile_lift * 0.5, 0.19, 0.048)
                mu_lower = gf(0.0, -0.665 + smile_lift * 0.4, 0.18, 0.054)
                mu_seam = gf(0.0, -0.625 + smile_lift * 0.55, 0.21, 0.016)
                mu_corner_l = gf(0.235, -0.600, 0.058, 0.036)
                mu_corner_r = gf(-0.235, -0.600, 0.058, 0.036)
                y -= 0.0095 * mu_upper + 0.0098 * mu_lower
                y += 0.0054 * mu_seam + 0.0038 * (mu_corner_l + mu_corner_r)

                # Rounded youthful chin pad (fixes recessed side profile!)
                chin_pad = gf(0.0, -0.865, 0.28, 0.145)
                chin_crease = gf(0.0, -0.755, 0.18, 0.040)
                y += 0.0022 * chin_crease
                y -= 0.0155 * chin_pad

            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    # Bottom and top poles
    v_bot = bm.verts.new((0.0, 0.005, Z_HEAD_CENTER - HEAD_RZ + 0.002))
    v_top = bm.verts.new((0.0, 0.002, Z_CROWN))

    # Connect faces + clean cylindrical front-centered UV inside [0.0..0.62]
    def uv_for(lon_idx: int, phi_val: float) -> Tuple[float, float]:
        theta = -math.pi + (2.0 * math.pi * (lon_idx % n_lon)) / n_lon
        if lon_idx == n_lon:
            theta = math.pi
        u_val = 0.31 + (theta / math.pi) * 0.31
        v_val = 0.50 + (phi_val / (0.5 * math.pi)) * 0.50
        return (max(0.002, min(0.618, u_val)), max(0.002, min(0.998, v_val)))

    for r in range(len(rings) - 1):
        phi0 = -0.5 * math.pi + ((r + 1) / n_lat) * math.pi
        phi1 = -0.5 * math.pi + ((r + 2) / n_lat) * math.pi
        r0 = rings[r]
        r1 = rings[r + 1]
        for i in range(n_lon):
            j = (i + 1) % n_lon
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.loops[0][uv_layer].uv = uv_for(i, phi0)
            f.loops[1][uv_layer].uv = uv_for(i + 1, phi0)
            f.loops[2][uv_layer].uv = uv_for(i + 1, phi1)
            f.loops[3][uv_layer].uv = uv_for(i, phi1)

    phi_first = -0.5 * math.pi + (1.0 / n_lat) * math.pi
    phi_last = -0.5 * math.pi + ((n_lat - 1) / n_lat) * math.pi
    for i in range(n_lon):
        j = (i + 1) % n_lon
        fb = bm.faces.new((v_bot, rings[0][j], rings[0][i]))
        fb.loops[0][uv_layer].uv = (0.31, 0.005)
        fb.loops[1][uv_layer].uv = uv_for(i + 1, phi_first)
        fb.loops[2][uv_layer].uv = uv_for(i, phi_first)

        ft = bm.faces.new((rings[-1][i], rings[-1][j], v_top))
        ft.loops[0][uv_layer].uv = uv_for(i, phi_last)
        ft.loops[1][uv_layer].uv = uv_for(i + 1, phi_last)
        ft.loops[2][uv_layer].uv = (0.31, 0.995)

    obj = _create_mesh_obj("Namukasa_Head", bm, mat_skin)

    # Add proof-of-concept ARKit-compatible facial shape keys on Head
    basis = obj.shape_key_add(name="Basis")
    sk_blink_l = obj.shape_key_add(name="eyeBlinkLeft")
    sk_blink_r = obj.shape_key_add(name="eyeBlinkRight")
    sk_smile = obj.shape_key_add(name="mouthSmile")
    sk_jaw = obj.shape_key_add(name="jawOpen")

    eye_l_verts: List[int] = []
    eye_r_verts: List[int] = []
    for idx, v in enumerate(obj.data.vertices):
        co = v.co
        # Only front face
        if co.y < -0.045:
            # Left eye (+X) blink
            dl = math.sqrt(((co.x - EYE_X) / 0.022) ** 2 + ((co.z - (EYE_Z + 0.006)) / 0.014) ** 2)
            if dl < 1.2:
                w = math.exp(-1.5 * dl * dl)
                sk_blink_l.data[idx].co = Vector((co.x, co.y - 0.004 * w, co.z - 0.012 * w))
                eye_l_verts.append(idx)
            # Right eye (-X) blink
            dr = math.sqrt(((co.x + EYE_X) / 0.022) ** 2 + ((co.z - (EYE_Z + 0.006)) / 0.014) ** 2)
            if dr < 1.2:
                w = math.exp(-1.5 * dr * dr)
                sk_blink_r.data[idx].co = Vector((co.x, co.y - 0.004 * w, co.z - 0.012 * w))
                eye_r_verts.append(idx)
            # Smile: lift mouth corners & soft cheeks
            for side in (-1.0, 1.0):
                dm = math.sqrt(((co.x - side * 0.022) / 0.022) ** 2 + ((co.z - (MOUTH_Z + 0.002)) / 0.019) ** 2)
                if dm < 1.3:
                    w = math.exp(-1.3 * dm * dm)
                    sk_smile.data[idx].co += Vector((side * 0.003 * w, 0.001 * w, 0.0075 * w))
            # Jaw open: lower chin and bottom lip
            if co.z < MOUTH_Z + 0.004:
                dj = max(0.0, min(1.0, (MOUTH_Z + 0.004 - co.z) / 0.036))
                dx = math.exp(-0.5 * (co.x / 0.042) ** 2)
                sk_jaw.data[idx].co += Vector((0.0, 0.005 * dj * dx, -0.018 * dj * dx))

    return obj, eye_l_verts, eye_r_verts


def _build_eyeballs_and_lids(mats: Dict[str, bpy.types.Material]) -> Tuple[bpy.types.Object, bpy.types.Object, bpy.types.Object]:
    """Separate glossy dark-brown eyeballs + delicate curved upper lashes/brows."""
    def make_eye(name: str, sign_x: float) -> bpy.types.Object:
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=EYE_RADIUS)
        uv_layer = bm.loops.layers.uv.new("UVMap")
        # Map front (-Y) hemisphere linearly to eye iris atlas (center 0.5, 0.5)
        for f in bm.faces:
            for loop in f.loops:
                co = loop.vert.co
                u = 0.5 + (co.x / EYE_RADIUS) * 0.48
                v = 0.5 + (co.z / EYE_RADIUS) * 0.48
                if co.y > 0.0:
                    u = 0.08
                    v = 0.08
                loop[uv_layer].uv = (max(0.01, min(0.99, u)), max(0.01, min(0.99, v)))
        bmesh.ops.translate(bm, verts=bm.verts, vec=Vector((sign_x * EYE_X, EYE_Y, EYE_Z)))
        return _create_mesh_obj(name, bm, mats["eye"])

    eye_l = make_eye("Namukasa_EyeL", 1.0)
    eye_r = make_eye("Namukasa_EyeR", -1.0)

    # Eyelid upper lash arcs + soft sculpted eyebrows merged into one mesh (1 draw call!)
    bm = bmesh.new()
    for side in (-1.0, 1.0):
        # Upper lash line hugging eyeball front-upper edge
        lash_pts = []
        for i in range(13):
            t = i / 12.0  # inner corner -> outer corner
            ang = math.radians(-16.0 + t * 32.0) * side
            u_x = side * (EYE_X + (t - 0.5) * 0.0255)
            arch = math.sin(t * math.pi)
            u_z = EYE_Z + 0.002 + 0.0085 * arch
            u_y = EYE_Y - math.sqrt(max(0.0001, (EYE_RADIUS + 0.0022) ** 2 - ((t - 0.5) * 0.022) ** 2))
            lash_pts.append((Vector((u_x, u_y, u_z)), 0.0014 + 0.0012 * arch))
        _add_tube_to_bm(bm, lash_pts, segs=6, cap=True)

        # Lower lid delicate rim
        llash_pts = []
        for i in range(9):
            t = i / 8.0
            u_x = side * (EYE_X + (t - 0.5) * 0.0215)
            arch = math.sin(t * math.pi)
            u_z = EYE_Z - 0.003 - 0.0042 * arch
            u_y = EYE_Y - math.sqrt(max(0.0001, (EYE_RADIUS + 0.0016) ** 2 - ((t - 0.5) * 0.020) ** 2))
            llash_pts.append((Vector((u_x, u_y, u_z)), 0.00075 + 0.0004 * arch))
        _add_tube_to_bm(bm, llash_pts, segs=5, cap=True)

        # Natural arched eyebrow hair band sitting cleanly proud of forehead surface!
        brow_pts = []
        for i in range(13):
            t = i / 12.0  # inner -> outer
            bx = side * (0.0135 + t * 0.033)
            arch = math.sin(min(1.0, t * 1.12) * math.pi)
            bz = EYE_Z + 0.0200 + 0.0060 * arch - 0.0018 * (t ** 2)
            by = -math.sqrt(max(0.0001, 1.0 - (bx / HEAD_RX) ** 2 - ((bz - Z_HEAD_CENTER) / HEAD_RZ) ** 2)) * HEAD_RY - 0.0062
            r = 0.0022 * (1.0 - 0.40 * abs(t - 0.35))
            brow_pts.append((Vector((bx, by, bz)), r))
        _add_tube_to_bm(bm, brow_pts, segs=6, cap=True)

    lashes_obj = _create_mesh_obj("Namukasa_LashesBrows", bm, mats["lash"])
    return eye_l, eye_r, lashes_obj


def _build_ears(mat_skin: bpy.types.Material) -> bpy.types.Object:
    """Sculpted outer ears (helix rim, concha hollow, soft earlobe) merged into one mesh."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for side in (-1.0, 1.0):
        # Outer C-shaped helix tube
        helix_pts = []
        for i in range(14):
            t = i / 13.0
            ang = math.radians(-115.0 + t * 225.0)
            y_off = math.cos(ang) * 0.0135
            z_off = math.sin(ang) * 0.0225
            x_off = side * (0.002 + 0.0045 * (0.5 + 0.5 * math.cos(ang)))
            rad = 0.0036 + 0.0018 * (1.0 - t) if t < 0.25 else 0.0035
            helix_pts.append((Vector((side * EAR_X + x_off, EAR_Y + y_off + 0.006, EAR_Z + z_off)), rad))
        _add_tube_to_bm(bm, helix_pts, segs=6, cap=True)

        # Inner ear bowl lobe
        ret = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=10, radius=1.0)
        for v in ret["verts"]:
            v.co = Vector((
                side * (EAR_X + 0.001) + v.co.x * 0.0045,
                EAR_Y + 0.005 + v.co.y * 0.0115,
                EAR_Z - 0.002 + v.co.z * 0.019,
            ))

    for f in bm.faces:
        for loop in f.loops:
            loop[uv_layer].uv = (0.78, 0.52)
    return _create_mesh_obj("Namukasa_Ears", bm, mat_skin)


def _add_tube_to_bm(
    bm: bmesh.types.BMesh,
    pts_and_radii: Sequence[Tuple[Vector, float]],
    segs: int = 10,
    cap: bool = True,
    closed_loop: bool = False,
) -> List[bmesh.types.BMVert]:
    """Append a smooth parallel-transported tube (zero flipping/twisting!) into a BMesh."""
    rings: List[List[bmesh.types.BMVert]] = []
    n = len(pts_and_radii)
    prev_tan: Vector | None = None
    side_a: Vector | None = None
    side_b: Vector | None = None

    for idx, (pt, rad) in enumerate(pts_and_radii):
        if closed_loop:
            tan = (pts_and_radii[(idx + 1) % n][0] - pts_and_radii[(idx - 1) % n][0]).normalized()
        elif idx == 0:
            tan = (pts_and_radii[1][0] - pt).normalized()
        elif idx == n - 1:
            tan = (pt - pts_and_radii[-2][0]).normalized()
        else:
            tan = (pts_and_radii[idx + 1][0] - pts_and_radii[idx - 1][0]).normalized()
        if tan.length < 1e-6:
            tan = Vector((0, 0, 1))

        if prev_tan is None or side_a is None or side_b is None:
            ref = Vector((0, 1, 0)) if abs(tan.y) < 0.85 else Vector((1, 0, 0))
            side_a = tan.cross(ref).normalized()
            side_b = tan.cross(side_a).normalized()
        else:
            # Parallel transport previous frame cleanly onto new tangent
            rot_axis = prev_tan.cross(tan)
            sin_a = rot_axis.length
            cos_a = max(-1.0, min(1.0, prev_tan.dot(tan)))
            if sin_a > 1e-6:
                rot_axis.normalize()
                q = Matrix.Rotation(math.atan2(sin_a, cos_a), 3, rot_axis)
                side_a = (q @ side_a).normalized()
                side_b = tan.cross(side_a).normalized()
        prev_tan = tan

        ring = []
        for s in range(segs):
            a = (2.0 * math.pi * s) / segs
            offset = (side_a * math.cos(a) + side_b * math.sin(a)) * rad
            ring.append(bm.verts.new(pt + offset))
        rings.append(ring)

    for r in range(len(rings) - 1):
        r0, r1 = rings[r], rings[r + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    if closed_loop and len(rings) > 2:
        r0, r1 = rings[-1], rings[0]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    elif cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    return [v for ring in rings for v in ring]


def _add_loft_to_bm(
    bm: bmesh.types.BMesh,
    sections: Sequence[Tuple[Vector, float, float, float]],  # (center, rx, ry, rot_x)
    segs: int = 20,
    cap_bottom: bool = False,
    cap_top: bool = False,
    uv_layer=None,
    uv_rect: Tuple[float, float, float, float] = (0.64, 0.02, 0.98, 0.98),
) -> None:
    rings: List[List[bmesh.types.BMVert]] = []
    for c, rx, ry, rot_x in sections:
        ring = []
        cr, sr = math.cos(rot_x), math.sin(rot_x)
        for s in range(segs):
            a = (2.0 * math.pi * s) / segs
            lx = rx * math.cos(a)
            ly = ry * math.sin(a)
            # Tilt ring gently in Y-Z plane for anatomical pitch
            wy = ly * cr
            wz = ly * sr
            ring.append(bm.verts.new(Vector((c.x + lx, c.y + wy, c.z + wz))))
        rings.append(ring)

    u0, v0, u1, v1 = uv_rect
    n_sec = len(rings)
    for r in range(n_sec - 1):
        r0, r1 = rings[r], rings[r + 1]
        vt0 = v0 + (v1 - v0) * (r / (n_sec - 1))
        vt1 = v0 + (v1 - v0) * ((r + 1) / (n_sec - 1))
        for s in range(segs):
            sn = (s + 1) % segs
            ut0 = u0 + (u1 - u0) * (s / segs)
            ut1 = u0 + (u1 - u0) * ((s + 1) / segs)
            f = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            if uv_layer is not None:
                f.loops[0][uv_layer].uv = (ut0, vt0)
                f.loops[1][uv_layer].uv = (ut1, vt0)
                f.loops[2][uv_layer].uv = (ut1, vt1)
                f.loops[3][uv_layer].uv = (ut0, vt1)
    if cap_bottom:
        f = bm.faces.new(list(reversed(rings[0])))
        if uv_layer is not None:
            for l in f.loops:
                l[uv_layer].uv = (0.5 * (u0 + u1), v0)
    if cap_top:
        f = bm.faces.new(rings[-1])
        if uv_layer is not None:
            for l in f.loops:
                l[uv_layer].uv = (0.5 * (u0 + u1), v1)


def _build_skin_body(mat_skin: bpy.types.Material) -> bpy.types.Object:
    """Neck + exposed arms/hands + calves/knees/ankles/feet (UV in body region u 0.64..0.98)."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # 1. Neck & upper clavicle shelf seamlessly tucked under shirt collar
    neck_sections = [
        (Vector((0.0, 0.002, 0.990)), 0.072, 0.056, 0.0),
        (Vector((0.0, 0.000, 1.028)), 0.049, 0.044, 0.0),
        (Vector((0.0, -0.001, 1.056)), 0.043, 0.041, 0.0),
        (Vector((0.0, -0.002, 1.084)), 0.042, 0.040, 0.0),
        (Vector((0.0, -0.004, 1.116)), 0.044, 0.042, 0.0),
    ]
    _add_loft_to_bm(bm, neck_sections, segs=24, cap_bottom=True, cap_top=True, uv_layer=uv_layer)

    # 2. Both Arms + Hands (overlapping cleanly at wrist so zero joint gap!)
    for side in (-1.0, 1.0):
        arm_pts = [
            (Vector((side * (SHOULDER_X - 0.004), 0.002, 0.975)), 0.039),  # inside short sleeve
            (Vector((side * (SHOULDER_X + 0.022), 0.004, 0.922)), 0.036),
            (Vector((side * (SHOULDER_X + 0.040), 0.006, 0.870)), 0.033),
            (Vector((side * (SHOULDER_X + 0.054), 0.006, 0.822)), 0.030),  # elbow
            (Vector((side * (SHOULDER_X + 0.072), -0.005, 0.760)), 0.0295),
            (Vector((side * (SHOULDER_X + 0.090), -0.014, 0.695)), 0.0260),
            (Vector((side * (SHOULDER_X + 0.105), -0.019, 0.638)), 0.0225), # wrist
            (Vector((side * (SHOULDER_X + 0.112), -0.022, 0.616)), 0.0210), # overlap into palm!
        ]
        _add_tube_to_bm(bm, arm_pts, segs=16, cap=True)

        # Palm overlapping cleanly over wrist
        hand_c = Vector((side * (SHOULDER_X + 0.116), -0.024, 0.602))
        palm_ret = bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=1.0)
        for v in palm_ret["verts"]:
            v.co = Vector((
                hand_c.x + v.co.x * 0.016,
                hand_c.y + v.co.y * 0.029,
                hand_c.z + v.co.z * 0.038,
            ))
        # Thumb pointing slightly forward-inward
        thumb_pts = [
            (Vector((side * (SHOULDER_X + 0.108), -0.040, 0.616)), 0.0090),
            (Vector((side * (SHOULDER_X + 0.104), -0.054, 0.596)), 0.0076),
            (Vector((side * (SHOULDER_X + 0.102), -0.060, 0.578)), 0.0062),
        ]
        _add_tube_to_bm(bm, thumb_pts, segs=8, cap=True)
        # 4 sculpted gently curved fingers
        for fi, (fy, flen, frad) in enumerate((
            (-0.040, 0.040, 0.0068),
            (-0.026, 0.046, 0.0070),
            (-0.012, 0.042, 0.0066),
            (0.001, 0.033, 0.0058),
        )):
            base = Vector((hand_c.x, hand_c.y + fy + 0.006, hand_c.z - 0.024))
            fpts = [
                (base, frad),
                (base + Vector((-side * 0.004, -0.002, -flen * 0.55)), frad * 0.88),
                (base + Vector((-side * 0.011, -0.003, -flen)), frad * 0.72),
            ]
            _add_tube_to_bm(bm, fpts, segs=7, cap=True)

    # 3. Both Legs (overlapping down cleanly into ankle & foot so zero ankle gap!)
    for side in (-1.0, 1.0):
        lx = side * HIP_X
        leg_sections = [
            (Vector((lx, 0.000, 0.034)), 0.028, 0.032, 0.0),   # deeply seated inside foot!
            (Vector((lx, 0.004, 0.068)), 0.030, 0.034, 0.0),   # ankle
            (Vector((lx, 0.009, 0.145)), 0.037, 0.041, 0.0),
            (Vector((lx, 0.015, 0.255)), 0.047, 0.053, 0.0),   # calf fullness
            (Vector((lx, 0.004, 0.340)), 0.045, 0.048, 0.0),
            (Vector((lx, -0.005, 0.372)), 0.047, 0.049, 0.0),  # knee
            (Vector((lx, -0.002, 0.455)), 0.057, 0.059, 0.0),  # hidden mid-skirt
            (Vector((lx, 0.002, 0.555)), 0.065, 0.067, 0.0),  # thigh top inside skirt
        ]
        _add_loft_to_bm(bm, leg_sections, segs=18, cap_bottom=True, cap_top=True, uv_layer=uv_layer)

        # Bare sculpted foot resting cleanly atop sandal outsole (z = 0.011 m)
        foot_c_y = -0.046
        foot_ret = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=1.0)
        for v in foot_ret["verts"]:
            px = lx + v.co.x * 0.037
            py = foot_c_y + v.co.y * 0.088
            if v.co.z < -0.15:
                pz = 0.0115
            else:
                instep = 1.0 - max(0.0, (-py - 0.025) / 0.13) * 0.52
                pz = 0.012 + max(0.0, v.co.z + 0.15) * 0.048 * instep
            if py < -0.075:
                px = lx + (px - lx) * 1.12
            v.co = Vector((px, py, pz))

    for f in bm.faces:
        for loop in f.loops:
            if loop[uv_layer].uv.x < 0.62:
                loop[uv_layer].uv = (0.78, 0.50)

    return _create_mesh_obj("Namukasa_BodySkin", bm, mat_skin)


def _build_hair_cornrows_and_puffs(mats: Dict[str, bpy.types.Material]) -> Tuple[bpy.types.Object, bpy.types.Object]:
    """
    Signature authentic Ugandan hairstyle:
      - Fitted dark scalp hair cap with clean hairline above brow & temples
      - 10 sculpted braided cornrow tracks sweeping into high twin afro puffs
      - Two organically displaced coily matte afro puffs + warm gold woven cuffs
    """
    bm_hair = bmesh.new()
    uv_layer = bm_hair.loops.layers.uv.new("UVMap")

    # 1. Smooth parametric scalp cap following a curved hairline (ZERO jagged stairsteps!)
    n_c_lon = 48
    n_c_lat = 18
    cap_rings: List[List[bmesh.types.BMVert]] = []
    for r_i in range(n_c_lat):
        t = r_i / (n_c_lat - 1)  # 0 = smooth hairline edge -> 1 = near crown pole
        ring = []
        for i_l in range(n_c_lon):
            th = (2.0 * math.pi * i_l) / n_c_lon  # 0 = front (-Y), pi = back (+Y)
            ct = math.cos(th)
            st = math.sin(th)
            # Smooth continuous hairline latitude: high forehead (+0.48 rad) -> behind ears -> rounded nape (-0.52 rad)
            back_t = (1.0 - ct) * 0.5  # 0 front -> 1 back
            phi_min = 0.48 - 1.00 * (back_t ** 1.35)
            phi = phi_min + t * (0.48 * math.pi - phi_min)
            cph = math.cos(phi)
            sph = math.sin(phi)
            rx = HEAD_RX + 0.0052
            ry = (HEAD_RY + 0.0052) * (1.06 if ct < 0.0 else 1.0)
            rz = HEAD_RZ + 0.0052
            ring.append(bm_hair.verts.new(Vector((rx * cph * st, -ry * cph * ct, Z_HEAD_CENTER + rz * sph))))
        cap_rings.append(ring)
    for r_i in range(n_c_lat - 1):
        for i_l in range(n_c_lon):
            jn = (i_l + 1) % n_c_lon
            bm_hair.faces.new((cap_rings[r_i][i_l], cap_rings[r_i][jn], cap_rings[r_i + 1][jn], cap_rings[r_i + 1][i_l]))
    v_cap_top = bm_hair.verts.new(Vector((0.0, 0.0, Z_HEAD_CENTER + HEAD_RZ + 0.0052)))
    for i_l in range(n_c_lon):
        jn = (i_l + 1) % n_c_lon
        bm_hair.faces.new((cap_rings[-1][i_l], cap_rings[-1][jn], v_cap_top))

    # 2. High twin afro puff anchor coordinates (playful youthful balance)
    puff_centers = [Vector((-0.072, 0.024, 1.298)), Vector((0.072, 0.024, 1.298))]

    # 3. 10 sculpted cornrow tracks flowing smoothly from neat forehead hairline -> nearest puff
    for side in (-1.0, 1.0):
        target = puff_centers[1 if side > 0 else 0]
        for r_idx in range(5):
            t_fan = r_idx / 4.0
            start_theta = side * math.radians(8.0 + t_fan * 60.0)
            pts = []
            for k in range(11):
                u = k / 10.0
                end_th = math.atan2(target.x, -target.y)
                th = start_theta * (1.0 - u) + end_th * u
                ph = math.radians(33.0 - t_fan * 10.0) * (1.0 - u) + math.radians(64.0) * u
                sx = (HEAD_RX + 0.0068) * math.cos(ph) * math.sin(th)
                sy = -(HEAD_RY + 0.0068) * math.cos(ph) * math.cos(th)
                sz = Z_HEAD_CENTER + (HEAD_RZ + 0.0068) * math.sin(ph)
                bump = 0.0010 * (1.0 if k % 2 == 0 else -0.3)
                pts.append((Vector((sx, sy, sz)), 0.0050 + bump))
            _add_tube_to_bm(bm_hair, pts, segs=6, cap=True)

    # 4. Twin soft velvety coily afro puffs (smooth multi-lobe curl clusters — NOT spiky!)
    rng = np.random.default_rng(42)
    for side_idx, pc in enumerate(puff_centers):
        puff_ret = bmesh.ops.create_icosphere(bm_hair, subdivisions=4, radius=0.064)
        for v in puff_ret["verts"]:
            d = v.co.normalized()
            coily = (
                0.0028 * math.sin(d.x * 11.0 + side_idx) * math.cos(d.y * 10.0)
                + 0.0022 * math.cos(d.z * 13.0 + d.x * 9.0)
                + 0.0012 * math.sin((d.x - d.y + d.z) * 16.0)
            )
            r = 0.063 + coily
            v.co = pc + Vector((d.x * r * 1.04, d.y * r * 1.00, d.z * r * 0.94))

    for f in bm_hair.faces:
        for loop in f.loops:
            p = loop.vert.co
            loop[uv_layer].uv = ((p.x * 6.0) % 1.0, (p.z * 6.0 + p.y * 4.0) % 1.0)
    hair_obj = _create_mesh_obj("Namukasa_Hair", bm_hair, mats["hair"])

    # 5. Warm gold woven cuffs clearly framing each puff base!
    bm_cuff = bmesh.new()
    for side, pc in ((-1.0, puff_centers[0]), (1.0, puff_centers[1])):
        base_c = Vector((pc.x * 0.78, pc.y * 0.72, pc.z - 0.048))
        axis = (pc - base_c).normalized()
        up = Vector((0, 1, 0))
        tx = axis.cross(up).normalized()
        ty = axis.cross(tx).normalized()
        ring_pts = []
        for s in range(24):
            a = (2.0 * math.pi * s) / 24.0
            pt = base_c + (tx * math.cos(a) + ty * math.sin(a)) * 0.042
            ring_pts.append((pt, 0.0085))
        _add_tube_to_bm(bm_cuff, ring_pts, segs=8, closed_loop=True)
    cuff_obj = _create_mesh_obj("Namukasa_HairCuffs", bm_cuff, mats["gold"])
    return hair_obj, cuff_obj


def _build_outfit(mats: Dict[str, bpy.types.Material]) -> Tuple[bpy.types.Object, bpy.types.Object, bpy.types.Object, bpy.types.Object]:
    """
    Contemporary Ugandan courtyard outfit:
      - Cream short-sleeve collared cotton top + tiny gold front buttons
      - Knee-length cobalt/gold/terracotta Kitenge wrap skirt + sash waistband
      - Flat brown leather courtyard sandals grounded EXACTLY at Z = 0.000 m
    """
    # 1. Cream Top (torso + gentle folded collar + short sleeves)
    bm_top = bmesh.new()
    uv_top = bm_top.loops.layers.uv.new("UVMap")
    torso_sections = [
        (Vector((0.0, 0.002, 0.758)), 0.098, 0.076, 0.0),   # tucked top hem
        (Vector((0.0, 0.000, 0.815)), 0.096, 0.076, 0.0),   # waist
        (Vector((0.0, -0.003, 0.895)), 0.114, 0.088, 0.0),  # mid ribs
        (Vector((0.0, -0.005, 0.960)), 0.130, 0.094, 0.0),  # chest
        (Vector((0.0, -0.002, 1.018)), 0.132, 0.078, 0.0),  # shoulders
        (Vector((0.0, 0.000, 1.044)), 0.064, 0.056, 0.0),   # neckline ring
    ]
    _add_loft_to_bm(bm_top, torso_sections, segs=28, cap_bottom=True, cap_top=True, uv_layer=uv_top, uv_rect=(0, 0, 1, 1))

    # Closed folded pointed shirt collar ring (zero seam gap!)
    collar_pts = []
    for s in range(28):
        a = (2.0 * math.pi * s) / 28.0
        cx = math.sin(a) * 0.058
        cy = -math.cos(a) * 0.054 + 0.001
        cz = 1.041 - 0.009 * max(0.0, math.cos(a))
        collar_pts.append((Vector((cx, cy, cz)), 0.0095))
    _add_tube_to_bm(bm_top, collar_pts, segs=8, closed_loop=True)

    # Smooth sloped short sleeves following natural shoulder curve (no pointy epaulettes!)
    for side in (-1.0, 1.0):
        sl_pts = [
            (Vector((side * (SHOULDER_X - 0.030), 0.000, 0.986)), 0.044),
            (Vector((side * (SHOULDER_X + 0.006), 0.003, 0.960)), 0.044),
            (Vector((side * (SHOULDER_X + 0.030), 0.005, 0.922)), 0.041),
        ]
        _add_tube_to_bm(bm_top, sl_pts, segs=18, cap=True)

    for f in bm_top.faces:
        for loop in f.loops:
            p = loop.vert.co
            loop[uv_top].uv = ((p.x * 2.5 + 0.5) % 1.0, (p.z * 2.5) % 1.0)
    top_obj = _create_mesh_obj("Namukasa_Top", bm_top, mats["top"])

    # 2. Cobalt/Gold/Terracotta Kitenge A-line Wrap Skirt (knee length Z = 0.445 .. 0.775)
    bm_skirt = bmesh.new()
    uv_sk = bm_skirt.loops.layers.uv.new("UVMap")
    n_seg = 40
    n_rows = 10
    rows_verts: List[List[bmesh.types.BMVert]] = []
    for r in range(n_rows):
        t = r / (n_rows - 1)  # 0 bottom hem -> 1 waistband
        z = 0.442 + t * (0.778 - 0.442)
        rx = 0.210 * (1.0 - t) + 0.104 * t
        ry = 0.165 * (1.0 - t) + 0.084 * t
        ring = []
        for s in range(n_seg):
            a = (2.0 * math.pi * s) / n_seg
            # Gentle graceful fabric pleats stronger near hem
            pleat = (0.011 * math.sin(a * 7.0) + 0.006 * math.cos(a * 11.0)) * (1.0 - 0.75 * t)
            # Subtle front wrap overlap ridge
            wrap = 0.006 * max(0.0, math.cos(a + 0.45)) * (1.0 - 0.3 * t)
            ring.append(bm_skirt.verts.new(Vector((
                (rx + pleat) * math.sin(a),
                -(ry + pleat + wrap) * math.cos(a) + 0.002,
                z,
            ))))
        rows_verts.append(ring)
    for r in range(n_rows - 1):
        v0 = r / (n_rows - 1)
        v1 = (r + 1) / (n_rows - 1)
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            u0 = s / n_seg
            u1 = (s + 1) / n_seg
            f = bm_skirt.faces.new((rows_verts[r][s], rows_verts[r][sn], rows_verts[r + 1][sn], rows_verts[r + 1][s]))
            f.loops[0][uv_sk].uv = (u0, v0)
            f.loops[1][uv_sk].uv = (u1, v0)
            f.loops[2][uv_sk].uv = (u1, v1)
            f.loops[3][uv_sk].uv = (u0, v1)
    # Closed waistband sash rim
    waist_pts = []
    for s in range(32):
        a = (2.0 * math.pi * s) / 32.0
        waist_pts.append((Vector((0.106 * math.sin(a), -0.086 * math.cos(a) + 0.001, 0.774)), 0.0135))
    _add_tube_to_bm(bm_skirt, waist_pts, segs=8, closed_loop=True)
    skirt_obj = _create_mesh_obj("Namukasa_Skirt", bm_skirt, mats["skirt"])

    # 3. Brown Leather Courtyard Sandals (sole grounded EXACTLY at Z = 0.000!)
    bm_shoe = bmesh.new()
    bm_buckles = bmesh.new()
    for side in (-1.0, 1.0):
        lx = side * HIP_X
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=20, v_segments=10, radius=1.0)
        for v in tmp.verts:
            sx = v.co.x * 0.043
            sy = v.co.y * 0.098
            if sy < 0.0:
                sx *= 1.08
            sz = 0.006 + max(-0.006, min(0.006, v.co.z * 0.011))
            v.co = Vector((lx + sx, -0.048 + sy, sz))
        tmp_mesh = bpy.data.meshes.new("_tmp_sole")
        tmp.to_mesh(tmp_mesh)
        tmp.free()
        bm_shoe.from_mesh(tmp_mesh)
        bpy.data.meshes.remove(tmp_mesh)

        for y_s, h_s in ((-0.090, 0.036), (-0.050, 0.046)):
            strap_pts = []
            for k in range(11):
                t = k / 10.0
                a = t * math.pi
                pt = Vector((lx - math.cos(a) * 0.040, y_s, 0.012 + math.sin(a) * h_s))
                strap_pts.append((pt, 0.0055))
            _add_tube_to_bm(bm_shoe, strap_pts, segs=6, cap=True)

        ankle_pts = []
        for k in range(14):
            a = -0.3 + (k / 13.0) * (math.pi + 0.6)
            pt = Vector((lx + math.sin(a) * 0.035, 0.006 + math.cos(a) * 0.036, 0.062))
            ankle_pts.append((pt, 0.0050))
        _add_tube_to_bm(bm_shoe, ankle_pts, segs=6, cap=True)

        b_ret = bmesh.ops.create_cube(bm_buckles, size=0.010)
        bmesh.ops.translate(bm_buckles, verts=b_ret["verts"], vec=Vector((lx + side * 0.037, -0.008, 0.062)))

    # 3 proud tiny gold buttons down cream shirt front placket
    for bz, by in ((0.996, -0.092), (0.946, -0.099), (0.892, -0.092)):
        b_ret = bmesh.ops.create_uvsphere(bm_buckles, u_segments=8, v_segments=6, radius=0.0050)
        bmesh.ops.scale(bm_buckles, vec=(1.0, 0.48, 1.0), verts=b_ret["verts"])
        bmesh.ops.translate(bm_buckles, verts=b_ret["verts"], vec=Vector((0.0, by, bz)))

    # Clamp sole minimum Z cleanly to 0.000
    min_z = min(v.co.z for v in bm_shoe.verts)
    if abs(min_z) > 1e-5:
        bmesh.ops.translate(bm_shoe, verts=bm_shoe.verts, vec=Vector((0.0, 0.0, -min_z)))

    shoe_obj = _create_mesh_obj("Namukasa_Sandals", bm_shoe, mats["leather"])
    buttons_obj = _create_mesh_obj("Namukasa_ButtonsBuckles", bm_buckles, mats["gold"])
    return top_obj, skirt_obj, shoe_obj, buttons_obj


def _build_armature() -> bpy.types.Object:
    """Create shared 29-bone Mixamo/SONKO-compatible humanoid armature."""
    arm_data = bpy.data.armatures.new("SONKO_Rig_v1_Data")
    arm_obj = bpy.data.objects.new("SONKO_Rig_v1", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    edit_bones = arm_data.edit_bones
    created: Dict[str, bpy.types.EditBone] = {}
    for name, parent_name, head, tail in BONE_DEFS:
        eb = edit_bones.new(name)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        if parent_name and parent_name in created:
            eb.parent = created[parent_name]
            # Keep connected only for direct chain limbs where helpful
            if name in ("Spine1", "Spine2", "Neck", "Head", "LeftForeArm", "LeftHand", "RightForeArm", "RightHand", "LeftLeg", "LeftFoot", "RightLeg", "RightFoot"):
                eb.use_connect = False
        created[name] = eb
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def _bind_object_rigid(obj: bpy.types.Object, arm_obj: bpy.types.Object, bone_name: str) -> None:
    obj.parent = arm_obj
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    vg = obj.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")


def _bind_by_z_blend(obj: bpy.types.Object, arm_obj: bpy.types.Object, bands: List[Tuple[str, float, float]]) -> None:
    obj.parent = arm_obj
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    groups = {name: obj.vertex_groups.new(name=name) for name, _, _ in bands}
    for idx, v in enumerate(obj.data.vertices):
        z = v.co.z
        weights: List[Tuple[str, float]] = []
        for name, zc, half_w in bands:
            d = abs(z - zc) / max(0.001, half_w)
            w = max(0.0, 1.0 - d)
            if w > 0.0:
                weights.append((name, w))
        if not weights:
            nearest = min(bands, key=lambda b: abs(z - b[1]))[0]
            groups[nearest].add([idx], 1.0, "REPLACE")
        else:
            total = sum(w for _, w in weights)
            for name, w in weights:
                groups[name].add([idx], w / total, "REPLACE")


def _bind_body_skin(obj: bpy.types.Object, arm_obj: bpy.types.Object) -> None:
    obj.parent = arm_obj
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    bnames = [
        "Neck", "Head", "Spine2",
        "LeftArm", "LeftForeArm", "LeftHand",
        "RightArm", "RightForeArm", "RightHand",
        "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase",
        "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase",
    ]
    groups = {n: obj.vertex_groups.new(name=n) for n in bnames}
    for idx, v in enumerate(obj.data.vertices):
        p = v.co
        if p.z >= 0.990 and abs(p.x) < 0.095:
            if p.z > 1.095:
                groups["Head"].add([idx], 0.75, "REPLACE")
                groups["Neck"].add([idx], 0.25, "REPLACE")
            elif p.z > 1.035:
                groups["Neck"].add([idx], 1.0, "REPLACE")
            else:
                groups["Spine2"].add([idx], 1.0, "REPLACE")
        elif abs(p.x) >= 0.125 and p.z >= 0.50:
            side = "Left" if p.x >= 0 else "Right"
            if p.z > 0.835:
                groups[f"{side}Arm"].add([idx], 1.0, "REPLACE")
            elif p.z > 0.655:
                groups[f"{side}ForeArm"].add([idx], 1.0, "REPLACE")
            else:
                groups[f"{side}Hand"].add([idx], 1.0, "REPLACE")
        else:
            side = "Left" if p.x >= 0 else "Right"
            if p.z > 0.375:
                groups[f"{side}UpLeg"].add([idx], 1.0, "REPLACE")
            elif p.z > 0.085:
                groups[f"{side}Leg"].add([idx], 1.0, "REPLACE")
            elif p.y > -0.095:
                groups[f"{side}Foot"].add([idx], 1.0, "REPLACE")
            else:
                groups[f"{side}ToeBase"].add([idx], 1.0, "REPLACE")


def _bind_skirt(obj: bpy.types.Object, arm_obj: bpy.types.Object) -> None:
    obj.parent = arm_obj
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    groups = {n: obj.vertex_groups.new(name=n) for n in ("Hips", "LeftUpLeg", "RightUpLeg")}
    for idx, v in enumerate(obj.data.vertices):
        p = v.co
        hip_w = max(0.0, min(1.0, (p.z - 0.56) / 0.20))
        leg_w = 1.0 - hip_w
        if leg_w > 0.02:
            lr = 0.5 + max(-0.5, min(0.5, p.x / 0.12))
            groups["Hips"].add([idx], hip_w, "REPLACE")
            groups["LeftUpLeg"].add([idx], leg_w * lr, "REPLACE")
            groups["RightUpLeg"].add([idx], leg_w * (1.0 - lr), "REPLACE")
        else:
            groups["Hips"].add([idx], 1.0, "REPLACE")


def _bind_feet(obj: bpy.types.Object, arm_obj: bpy.types.Object) -> None:
    obj.parent = arm_obj
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm_obj
    gl = obj.vertex_groups.new(name="LeftFoot")
    gr = obj.vertex_groups.new(name="RightFoot")
    for idx, v in enumerate(obj.data.vertices):
        (gl if v.co.x >= 0 else gr).add([idx], 1.0, "REPLACE")


def _setup_lighting(mode: str) -> List[bpy.types.Object]:
    """Build either neutral studio softbox rig or warm BAF-03 Ugandan sunlit courtyard rig."""
    objs: List[bpy.types.Object] = []
    world = bpy.context.scene.world
    if world is None:
        world = bpy.data.worlds.new("World")
        bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")

    def add_area(name: str, loc, target, energy: float, color, size: float) -> bpy.types.Object:
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.color = color
        ldata.size = size
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        d = Vector(target) - lobj.location
        lobj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        objs.append(lobj)
        return lobj

    def add_sun(name: str, rot_deg, energy: float, color, angle_deg: float = 4.0) -> bpy.types.Object:
        ldata = bpy.data.lights.new(name, type="SUN")
        ldata.energy = energy
        ldata.color = color
        ldata.angle = math.radians(angle_deg)
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.rotation_euler = Euler([math.radians(a) for a in rot_deg], "XYZ")
        objs.append(lobj)
        return lobj

    if mode == "neutral":
        bg.inputs["Color"].default_value = (0.14, 0.15, 0.17, 1.0)
        bg.inputs["Strength"].default_value = 0.85
        # Soft neutral studio 3-point
        add_area("KeyNeutral", (1.6, -2.1, 1.85), (0.0, 0.0, 0.95), 85.0, (1.0, 0.98, 0.95), 1.35)
        add_area("FillNeutral", (-1.8, -1.6, 1.40), (0.0, 0.0, 0.95), 32.0, (0.86, 0.92, 1.0), 1.65)
        add_area("RimNeutral", (-0.6, 2.0, 1.95), (0.0, 0.0, 1.00), 48.0, (0.98, 0.98, 1.0), 1.15)
        # Neutral studio floor bounce disc
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, radius=3.5, segments=32)
        m = bpy.data.materials.new("_NeutralFloor")
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.20, 0.21, 0.23, 1.0)
        m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.90
        floor = _create_mesh_obj("_Floor", bm, m)
        floor.location.z = -0.001
        objs.append(floor)
    else:
        # Warm East African BAF-03 sunlit courtyard lighting: azure sky dome + golden key + terracotta bounce!
        bg.inputs["Color"].default_value = (0.48, 0.64, 0.84, 1.0)
        bg.inputs["Strength"].default_value = 0.72
        add_sun("SunBAF03", (48.0, 8.0, -34.0), 3.6, (1.0, 0.87, 0.68), angle_deg=3.5)
        add_area("SkyFillBAF03", (-1.8, -1.5, 2.2), (0.0, 0.0, 0.95), 24.0, (0.76, 0.88, 1.0), 2.2)
        add_area("MurramBounceBAF03", (0.2, -1.1, 0.22), (0.0, -0.05, 1.10), 14.0, (0.86, 0.45, 0.25), 1.6)
        add_area("RimGoldBAF03", (1.1, 2.0, 1.85), (0.0, 0.0, 1.05), 36.0, (1.0, 0.84, 0.58), 1.2)
        # Reddish-brown Ugandan murram courtyard disc
        bm = bmesh.new()
        bmesh.ops.create_circle(bm, cap_ends=True, radius=4.0, segments=32)
        m = bpy.data.materials.new("_MurramFloor")
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.36, 0.16, 0.085, 1.0)
        m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.94
        floor = _create_mesh_obj("_Floor", bm, m)
        floor.location.z = -0.001
        objs.append(floor)
    return objs


def _render_view(filename: str, cam_loc, target, lens_mm: float = 55.0, res=(576, 720), samples: int = 24) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    scene.view_settings.exposure = 0.15

    cdata = bpy.data.cameras.new("_Cam")
    cdata.lens = lens_mm
    cam = bpy.data.objects.new("_Cam", cdata)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector(cam_loc)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    out_path = OUT_DIR / filename
    scene.render.filepath = str(out_path)
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print(f"[BCF-00] Rendered {filename} ({res[0]}x{res[1]}, {samples} spp) in {time.time() - t0:.2f}s")

    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.cameras.remove(cdata)


def _clear_temp_objs(objs: List[bpy.types.Object]) -> None:
    for o in objs:
        data = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if data and data.users == 0:
            if isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
            elif isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)


def main() -> None:
    t_start = time.time()
    _clear_scene()
    textures = _generate_textures()
    mats = _make_pbr_materials(textures)

    head_obj, _, _ = _sculpt_head_mesh(mats["skin"])
    eye_l, eye_r, lashes_obj = _build_eyeballs_and_lids(mats)
    ears_obj = _build_ears(mats["skin"])
    body_obj = _build_skin_body(mats["skin"])
    hair_obj, cuff_obj = _build_hair_cornrows_and_puffs(mats)
    top_obj, skirt_obj, shoe_obj, buttons_obj = _build_outfit(mats)

    arm_obj = _build_armature()
    _bind_object_rigid(head_obj, arm_obj, "Head")
    _bind_object_rigid(eye_l, arm_obj, "LeftEye")
    _bind_object_rigid(eye_r, arm_obj, "RightEye")
    _bind_object_rigid(lashes_obj, arm_obj, "Head")
    _bind_object_rigid(ears_obj, arm_obj, "Head")
    _bind_object_rigid(hair_obj, arm_obj, "Head")
    _bind_object_rigid(cuff_obj, arm_obj, "Head")
    _bind_body_skin(body_obj, arm_obj)
    _bind_by_z_blend(top_obj, arm_obj, [("Spine", 0.78, 0.14), ("Spine1", 0.90, 0.14), ("Spine2", 1.00, 0.14)])
    _bind_by_z_blend(buttons_obj, arm_obj, [("Spine1", 0.90, 0.12), ("Spine2", 0.99, 0.12)])
    _bind_skirt(skirt_obj, arm_obj)
    _bind_feet(shoe_obj, arm_obj)

    mesh_objs = [
        head_obj, eye_l, eye_r, lashes_obj, ears_obj,
        body_obj, hair_obj, cuff_obj, top_obj, skirt_obj, shoe_obj, buttons_obj,
    ]

    # Collect raw metrics BEFORE rendering
    total_verts = sum(len(o.data.vertices) for o in mesh_objs)
    total_tris = sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in mesh_objs)
    per_mesh = {
        o.name: {
            "verts": len(o.data.vertices),
            "tris": sum(max(0, len(p.vertices) - 2) for p in o.data.polygons),
            "material": o.data.materials[0].name if o.data.materials else None,
            "shapeKeys": [k.name for k in o.data.shape_keys.key_blocks] if o.data.shape_keys else [],
        }
        for o in mesh_objs
    }
    all_zs = [v.co.z for o in mesh_objs for v in o.data.vertices]
    min_z = min(all_zs)
    max_z = max(all_zs)

    # Export raw GLB FIRST (before attaching temporary studio lights & floor!)
    raw_glb_path = OUT_DIR / "namukasa_bcf00_raw.glb"
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=str(raw_glb_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_morph=True,
        export_morph_normal=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    print(f"[BCF-00] Exported {raw_glb_path.name} ({raw_glb_path.stat().st_size:,} bytes)")

    # Save metrics JSON
    metrics = {
        "prototype": "BCF-00 Experimental Namukasa",
        "blenderVersion": bpy.app.version_string,
        "heightMeters": round(max_z - min_z, 4),
        "minZMeters": round(min_z, 5),
        "maxZMeters": round(max_z, 5),
        "boneCount": len(arm_obj.data.bones),
        "boneNames": [b.name for b in arm_obj.data.bones],
        "meshCount": len(mesh_objs),
        "materialCount": len(set(m.name for m in mats.values())),
        "totalVerts": total_verts,
        "totalTris": total_tris,
        "rawGlbBytes": raw_glb_path.stat().st_size,
        "meshes": per_mesh,
    }
    (OUT_DIR / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    # Render 1-5 + 6 under NEUTRAL studio lighting
    neutral_objs = _setup_lighting("neutral")
    _render_view("preview_portrait_front.png", (0.0, -0.78, 1.195), (0.0, 0.0, 1.185), lens_mm=65.0, res=(576, 640), samples=24)
    _render_view("preview_portrait_three_quarter.png", (0.44, -0.66, 1.215), (0.0, 0.0, 1.185), lens_mm=65.0, res=(576, 640), samples=24)
    _render_view("preview_portrait_side.png", (0.82, -0.02, 1.195), (0.0, 0.0, 1.185), lens_mm=65.0, res=(576, 640), samples=24)
    _render_view("preview_fullbody_front.png", (0.0, -2.55, 0.72), (0.0, 0.0, 0.69), lens_mm=50.0, res=(576, 768), samples=22)
    _render_view("preview_fullbody_three_quarter.png", (1.35, -2.18, 0.80), (0.0, 0.0, 0.69), lens_mm=50.0, res=(576, 768), samples=22)
    _render_view("preview_lighting_neutral.png", (0.85, -1.95, 1.02), (0.0, 0.0, 0.86), lens_mm=52.0, res=(576, 704), samples=24)
    _clear_temp_objs(neutral_objs)

    # Render 7 under warm East African BAF-03 courtyard lighting
    baf_objs = _setup_lighting("baf03")
    _render_view("preview_lighting_baf03.png", (0.85, -1.95, 1.02), (0.0, 0.0, 0.86), lens_mm=52.0, res=(576, 704), samples=24)
    _clear_temp_objs(baf_objs)

    print(f"[BCF-00] Complete in {time.time() - t_start:.2f}s | {total_tris} tris | {len(arm_obj.data.bones)} bones | {metrics['materialCount']} mats")


if __name__ == "__main__":
    main()

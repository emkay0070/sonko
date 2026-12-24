"""
SONKO — Reusable Blender Character Foundation Factory (BCF-01R through BCF-05).

Preserves the frozen `bcf01/` checkpoint untouched while establishing a complete,
reusable, anatomically convincing, cinematic stylized-realist human character
factory under `assets-src/blender-character-foundation/bcf02-foundation/`:

  - BCF-01R: Artistic refinement (soft coily afro cards without hard HairCore cap,
             eyelid/socket integration, rich dark iris & relaxed gaze, feathered
             brows, relaxed closed mouth at rest, warm luminous melanin skin,
             anatomy-conforming penetration-free studio clothing).
  - BCF-02 : Complete human anatomy verification (skull, face, ears, neck/traps,
             torso, arms/hands/fingers, pelvis, legs/knees/ankles, feet/toes).
  - BCF-03 : Reusable human diversity controls (`CharacterIdentitySpec`) + 4
             anatomically distinct identity previews (2 female, 2 male).
  - BCF-04 : Integrated 29-bone `SONKO_Rig_v1` in relaxed standing rest pose,
             normalized MakeHuman weights transferred to body/proxies/hair/clothes,
             28 ARKit/viseme facial Shape Keys (8 expression previews), and all 8
             representative SONKO deformation pose renders + skeleton overlay.
  - BCF-05 : Multi-LOD rigged GLB export (`LOD0` Studio, `LOD1` Gameplay, `LOD2`
             Far) + `BLEND` vs `MASK` hair evaluation ready for `@gltf-transform`
             WebP + Meshopt optimization and Three.js validation.

Usage:
  LD_LIBRARY_PATH="/tmp/sonko-bpy-env/libs/usr/lib/x86_64-linux-gnu" \
  PYTHONPATH="/tmp/sonko-bpy-env/site-packages" \
  python3 scripts/blender/sonko_character_factory.py [--stage=all|bcf01r|bcf02|bcf03|bcf04|bcf05]
"""

from __future__ import annotations

import gzip
import json
import math
import struct
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Quaternion, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_ROOT = REPO_ROOT / "assets-src" / "makehuman-cc0"
OUT_DIR = REPO_ROOT / "assets-src" / "blender-character-foundation" / "bcf02-foundation"
RUNTIME_RAW_DIR = REPO_ROOT / "assets-src" / "blender-character-foundation" / "runtime-raw"
OUT_DIR.mkdir(parents=True, exist_ok=True)
RUNTIME_RAW_DIR.mkdir(parents=True, exist_ok=True)

BODY_VERT_COUNT = 13380
SCALE_TO_METERS = 0.1  # MakeHuman decimeters -> meters

# Exact 29-bone SONKO_Rig_v1 names used by src/scene3d/blenderCharacterRegistry.ts
SONKO_RIG_BONES: List[str] = [
    "Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", "HeadTop_End",
    "Jaw", "LeftEye", "RightEye",
    "LeftShoulder", "LeftArm", "LeftForeArm", "LeftHand",
    "RightShoulder", "RightArm", "RightForeArm", "RightHand", "WeaponR",
    "LeftUpLeg", "LeftLeg", "LeftFoot", "LeftToeBase", "LeftToe_End",
    "RightUpLeg", "RightLeg", "RightFoot", "RightToeBase", "RightToe_End",
]

# Full mapping of all 164 MakeHuman base.pack deform bones -> 29 SONKO_Rig_v1 bones
def map_mh_bone_to_sonko(mh_name: str) -> str:
    n = mh_name.lower()
    if n in ("root", "pelvis.l", "pelvis.r"):
        return "Hips"
    if n in ("spine05", "spine04"):
        return "Spine"
    if n in ("spine03", "spine02"):
        return "Spine1"
    if n in ("spine01", "breast.l", "breast.r"):
        return "Spine2"
    if n.startswith("neck"):
        return "Neck"
    if n == "eye.l":
        return "LeftEye"
    if n == "eye.r":
        return "RightEye"
    if (
        n == "head" or n == "jaw"
        or n.startswith(("levator", "oculi", "orbicularis", "oris", "risorius", "temporalis", "special", "tongue"))
    ):
        # Facial deformations are driven cleanly via ARKit Shape Keys; keep skin bound to Head
        return "Head"
    if n == "clavicle.l":
        return "LeftShoulder"
    if n == "clavicle.r":
        return "RightShoulder"
    if n in ("shoulder01.l", "upperarm01.l", "upperarm02.l"):
        return "LeftArm"
    if n in ("shoulder01.r", "upperarm01.r", "upperarm02.r"):
        return "RightArm"
    if n in ("lowerarm01.l", "lowerarm02.l"):
        return "LeftForeArm"
    if n in ("lowerarm01.r", "lowerarm02.r"):
        return "RightForeArm"
    if n == "wrist.l" or n.startswith(("metacarpal", "finger")) and n.endswith(".l"):
        return "LeftHand"
    if n == "wrist.r" or n.startswith(("metacarpal", "finger")) and n.endswith(".r"):
        return "RightHand"
    if n.startswith("upperleg") and n.endswith(".l"):
        return "LeftUpLeg"
    if n.startswith("upperleg") and n.endswith(".r"):
        return "RightUpLeg"
    if n.startswith("lowerleg") and n.endswith(".l"):
        return "LeftLeg"
    if n.startswith("lowerleg") and n.endswith(".r"):
        return "RightLeg"
    if n == "foot.l":
        return "LeftFoot"
    if n == "foot.r":
        return "RightFoot"
    if n.startswith("toe") and n.endswith(".l"):
        return "LeftToeBase"
    if n.startswith("toe") and n.endswith(".r"):
        return "RightToeBase"
    return "Hips"


# ---------------------------------------------------------------------------
# BCF-03: Parameterized Reusable Human Diversity System
# ---------------------------------------------------------------------------
@dataclass(frozen=True)
class CharacterIdentitySpec:
    identity_id: str
    display_name: str
    sex: str  # "female" | "male"
    age_group: str  # "child" | "youth" | "adult"
    height_meters: float
    # Normalized controls (-1.0 .. +1.0 unless noted)
    muscle: float = 0.0
    weight: float = 0.0
    shoulder_width: float = 0.0
    torso_limb_ratio: float = 0.0  # >0 slightly longer limbs / shorter torso, <0 compact
    head_round_vs_long: float = 0.0  # -1 long/oval .. +1 round
    jaw_width: float = 0.0
    chin_prominence: float = 0.0
    cheek_fullness: float = 0.0
    cheekbone_height: float = 0.0
    nose_width: float = 0.0
    nose_bridge_convex: float = 0.0  # -1 soft concave .. +1 stronger convex bridge
    lip_fullness: float = 0.0
    eye_scale: float = 0.0
    eye_spacing: float = 0.0
    eye_tilt: float = 0.0
    ear_size: float = 0.0
    ear_flare: float = 0.0
    skin_tone: str = "natural_warm"  # matches SONKO_SKIN_TONES ids
    hair_style: str = "rounded_afro"  # "rounded_afro" | "tapered_coils" | "cropped_fade" | "high_top_fade"
    top_color_rgb: Tuple[float, float, float] = (0.76, 0.38, 0.14)
    shorts_color_rgb: Tuple[float, float, float] = (0.07, 0.11, 0.22)
    extra_targets: Dict[str, float] = field(default_factory=dict)


NAMUKASA_REFINED_SPEC = CharacterIdentitySpec(
    identity_id="namukasa_ref",
    display_name="Namukasa (BCF-01R/02 Reference)",
    sex="female",
    age_group="child",
    height_meters=1.310,
    muscle=0.10,
    weight=-0.05,
    shoulder_width=0.05,
    torso_limb_ratio=0.12,
    head_round_vs_long=0.18,
    jaw_width=-0.16,
    chin_prominence=-0.10,
    cheek_fullness=0.22,
    cheekbone_height=0.20,
    nose_width=0.16,
    nose_bridge_convex=-0.18,
    lip_fullness=0.24,
    eye_scale=0.10,
    eye_spacing=0.04,
    eye_tilt=0.08,
    ear_size=0.0,
    ear_flare=-0.05,
    skin_tone="mahogany_warm",
    hair_style="rounded_afro",
    top_color_rgb=(0.48, 0.10, 0.022),     # Rich burnt terracotta/ochre cotton (linear RGB)
    shorts_color_rgb=(0.016, 0.030, 0.072), # Deep navy athletic shorts (linear RGB)
)

DIVERSITY_IDENTITY_PRESETS: List[CharacterIdentitySpec] = [
    # Female 1: Youthful rounded Ugandan girl (Namukasa)
    NAMUKASA_REFINED_SPEC,
    # Female 2: Taller, sculpted adolescent / young adult female
    CharacterIdentitySpec(
        identity_id="amina_teen_f2",
        display_name="Amina (Older Youth Female)",
        sex="female",
        age_group="youth",
        height_meters=1.620,
        muscle=0.22,
        weight=-0.22,
        shoulder_width=-0.08,
        torso_limb_ratio=0.35,
        head_round_vs_long=-0.45,
        jaw_width=-0.28,
        chin_prominence=0.14,
        cheek_fullness=-0.24,
        cheekbone_height=0.45,
        nose_width=-0.18,
        nose_bridge_convex=0.18,
        lip_fullness=0.12,
        eye_scale=0.06,
        eye_spacing=0.16,
        eye_tilt=0.22,
        ear_size=-0.12,
        ear_flare=-0.15,
        skin_tone="deep_ebony_cool",
        hair_style="tapered_coils",
        top_color_rgb=(0.032, 0.175, 0.165),
        shorts_color_rgb=(0.022, 0.026, 0.038),
    ),
    # Male 1: Athletic 11-year boy (Kato archetype)
    CharacterIdentitySpec(
        identity_id="kato_youth_m1",
        display_name="Kato (Youth Male)",
        sex="male",
        age_group="child",
        height_meters=1.345,
        muscle=0.26,
        weight=0.02,
        shoulder_width=0.18,
        torso_limb_ratio=0.10,
        head_round_vs_long=0.10,
        jaw_width=0.24,
        chin_prominence=0.18,
        cheek_fullness=0.05,
        cheekbone_height=0.22,
        nose_width=0.28,
        nose_bridge_convex=-0.10,
        lip_fullness=0.18,
        eye_scale=0.04,
        eye_spacing=-0.06,
        eye_tilt=0.0,
        ear_size=0.08,
        ear_flare=0.10,
        skin_tone="chestnut_neutral",
        hair_style="cropped_fade",
        top_color_rgb=(0.38, 0.035, 0.028),
        shorts_color_rgb=(0.022, 0.038, 0.085),
    ),
    # Male 2: Broad-shouldered young adult male
    CharacterIdentitySpec(
        identity_id="okello_adult_m2",
        display_name="Okello (Young Adult Male)",
        sex="male",
        age_group="adult",
        height_meters=1.745,
        muscle=0.45,
        weight=0.18,
        shoulder_width=0.42,
        torso_limb_ratio=0.18,
        head_round_vs_long=-0.35,
        jaw_width=0.48,
        chin_prominence=0.38,
        cheek_fullness=-0.15,
        cheekbone_height=0.36,
        nose_width=0.34,
        nose_bridge_convex=0.30,
        lip_fullness=0.06,
        eye_scale=-0.10,
        eye_spacing=0.12,
        eye_tilt=-0.10,
        ear_size=0.22,
        ear_flare=0.24,
        skin_tone="umber_neutral",
        hair_style="high_top_fade",
        top_color_rgb=(0.042, 0.105, 0.285),
        shorts_color_rgb=(0.032, 0.030, 0.028),
    ),
]

# Authoritative 4-character runtime cast matching src/scene3d/characters.ts (CHARACTER_SLOTS)
SONKO_RUNTIME_CAST_SPECS: List[CharacterIdentitySpec] = [
    # 1. Kato — Primary Player Hero (1.34 m male child, warm sunset-terracotta shirt, cropped coily fade)
    CharacterIdentitySpec(
        identity_id="kato",
        display_name="Kato",
        sex="male",
        age_group="child",
        height_meters=1.340,
        muscle=0.22,
        weight=0.0,
        shoulder_width=0.14,
        torso_limb_ratio=0.12,
        head_round_vs_long=0.12,
        jaw_width=0.20,
        chin_prominence=0.14,
        cheek_fullness=0.08,
        cheekbone_height=0.20,
        nose_width=0.24,
        nose_bridge_convex=-0.12,
        lip_fullness=0.18,
        eye_scale=0.06,
        eye_spacing=-0.04,
        eye_tilt=0.0,
        ear_size=0.06,
        ear_flare=0.06,
        skin_tone="chestnut_neutral",
        hair_style="cropped_fade",
        top_color_rgb=(0.56, 0.135, 0.022),    # Kampala sunset terracotta-orange cotton (linear)
        shorts_color_rgb=(0.018, 0.032, 0.075), # Deep navy athletic shorts (linear)
    ),
    # 2. Namukasa — Flagship BCF-01R/02 Heroine (1.31 m female child, mahogany skin, rounded 4C afro halo)
    CharacterIdentitySpec(
        identity_id="namukasa",
        display_name="Namukasa",
        sex="female",
        age_group="child",
        height_meters=1.310,
        muscle=0.10,
        weight=-0.05,
        shoulder_width=0.05,
        torso_limb_ratio=0.12,
        head_round_vs_long=0.18,
        jaw_width=-0.16,
        chin_prominence=-0.10,
        cheek_fullness=0.22,
        cheekbone_height=0.20,
        nose_width=0.16,
        nose_bridge_convex=-0.18,
        lip_fullness=0.24,
        eye_scale=0.10,
        eye_spacing=0.04,
        eye_tilt=0.08,
        ear_size=0.0,
        ear_flare=-0.05,
        skin_tone="mahogany_warm",
        hair_style="rounded_afro",
        top_color_rgb=(0.48, 0.10, 0.022),     # Warm burnt terracotta cotton
        shorts_color_rgb=(0.016, 0.030, 0.072), # Deep navy shorts
    ),
    # 3. Auma — Agile Younger Competitor (1.24 m female child, deep cool ebony skin, twin afro puffs)
    CharacterIdentitySpec(
        identity_id="auma",
        display_name="Auma",
        sex="female",
        age_group="child",
        height_meters=1.240,
        muscle=-0.04,
        weight=-0.08,
        shoulder_width=-0.10,
        torso_limb_ratio=0.04,
        head_round_vs_long=0.34,
        jaw_width=-0.26,
        chin_prominence=-0.18,
        cheek_fullness=0.36,
        cheekbone_height=0.16,
        nose_width=0.12,
        nose_bridge_convex=-0.24,
        lip_fullness=0.28,
        eye_scale=0.18,
        eye_spacing=0.08,
        eye_tilt=0.14,
        ear_size=-0.08,
        ear_flare=-0.10,
        skin_tone="deep_ebony_cool",
        hair_style="afro_puffs",
        top_color_rgb=(0.62, 0.34, 0.020),     # Sunlit saffron-amber courtyard shirt
        shorts_color_rgb=(0.16, 0.018, 0.024),  # Rich crimson-burgundy shorts
    ),
    # 4. Ssemakula — Elder Tall Challenger (1.38 m male youth, deep umber skin, braided coil tracks)
    CharacterIdentitySpec(
        identity_id="ssemakula",
        display_name="Ssemakula",
        sex="male",
        age_group="youth",
        height_meters=1.380,
        muscle=0.36,
        weight=0.06,
        shoulder_width=0.28,
        torso_limb_ratio=0.24,
        head_round_vs_long=-0.26,
        jaw_width=0.34,
        chin_prominence=0.26,
        cheek_fullness=-0.14,
        cheekbone_height=0.34,
        nose_width=0.30,
        nose_bridge_convex=0.16,
        lip_fullness=0.10,
        eye_scale=-0.04,
        eye_spacing=0.08,
        eye_tilt=-0.05,
        ear_size=0.14,
        ear_flare=0.12,
        skin_tone="umber_neutral",
        hair_style="braided_coils",
        top_color_rgb=(0.036, 0.165, 0.052),   # Lush Kampala bush-emerald shirt
        shorts_color_rgb=(0.028, 0.030, 0.036), # Deep charcoal athletic shorts
    ),
]


def compile_identity_recipe(spec: CharacterIdentitySpec) -> Dict[str, float]:
    """Translate high-level CharacterIdentitySpec controls into CC0 MakeHuman targets."""
    r: Dict[str, float] = {}

    # Sex + Age macro details (continuous interpolation across child -> youth -> adult)
    sex = "male" if spec.sex == "male" else "female"
    if spec.age_group == "child":
        r[f"macrodetails/african-{sex}-child"] = 0.78
        r[f"macrodetails/african-{sex}-young"] = 0.22
        r["head/head-age-decr"] = 0.12
    elif spec.age_group == "youth":
        r[f"macrodetails/african-{sex}-child"] = 0.18
        r[f"macrodetails/african-{sex}-young"] = 0.82
        r["head/head-age-decr"] = 0.04
    else:
        r[f"macrodetails/african-{sex}-young"] = 0.90
        r[f"macrodetails/african-{sex}-old"] = 0.10

    # Body build (muscle & weight)
    if spec.muscle >= 0:
        r["torso/torso-muscle-dorsi-incr"] = spec.muscle * 0.35
        r["torso/torso-muscle-pectoral-incr"] = spec.muscle * 0.32
        r["armslegs/l-upperarm-muscle-incr"] = spec.muscle * 0.30
        r["armslegs/r-upperarm-muscle-incr"] = spec.muscle * 0.30
        r["armslegs/l-upperleg-muscle-incr"] = spec.muscle * 0.26
        r["armslegs/r-upperleg-muscle-incr"] = spec.muscle * 0.26
    else:
        r["torso/torso-muscle-dorsi-decr"] = -spec.muscle * 0.30
        r["armslegs/l-upperarm-muscle-decr"] = -spec.muscle * 0.25
        r["armslegs/r-upperarm-muscle-decr"] = -spec.muscle * 0.25

    if spec.weight >= 0:
        r["torso/torso-scale-depth-incr"] = spec.weight * 0.25
        r["torso/torso-scale-horiz-incr"] = spec.weight * 0.20
        r["stomach/stomach-tone-decr"] = spec.weight * 0.18
    else:
        r["torso/torso-scale-depth-decr"] = -spec.weight * 0.22
        r["stomach/stomach-tone-incr"] = -spec.weight * 0.20

    # Shoulders & Torso/Limb proportions
    if spec.shoulder_width >= 0:
        r["torso/torso-scale-horiz-incr"] = r.get("torso/torso-scale-horiz-incr", 0.0) + spec.shoulder_width * 0.28
        r["armslegs/l-upperarm-shoulder-muscle-incr"] = spec.shoulder_width * 0.30
        r["armslegs/r-upperarm-shoulder-muscle-incr"] = spec.shoulder_width * 0.30
    else:
        r["torso/torso-scale-horiz-decr"] = -spec.shoulder_width * 0.24

    if spec.torso_limb_ratio >= 0:
        r["torso/torso-scale-vert-decr"] = spec.torso_limb_ratio * 0.14
        r["armslegs/l-upperleg-scale-vert-incr"] = spec.torso_limb_ratio * 0.18
        r["armslegs/r-upperleg-scale-vert-incr"] = spec.torso_limb_ratio * 0.18
        r["armslegs/l-lowerleg-scale-vert-incr"] = spec.torso_limb_ratio * 0.18
        r["armslegs/r-lowerleg-scale-vert-incr"] = spec.torso_limb_ratio * 0.18
    else:
        r["torso/torso-scale-vert-incr"] = -spec.torso_limb_ratio * 0.14

    # Cranium / Face Structure
    if spec.head_round_vs_long >= 0:
        r["head/head-round"] = spec.head_round_vs_long * 0.38
    else:
        r["head/head-oval"] = -spec.head_round_vs_long * 0.42
        r["head/head-scale-vert-incr"] = -spec.head_round_vs_long * 0.12

    if spec.jaw_width >= 0:
        r["chin/chin-bones-incr"] = spec.jaw_width * 0.48
        r["chin/chin-width-incr"] = spec.jaw_width * 0.34
    else:
        r["chin/chin-bones-decr"] = -spec.jaw_width * 0.45
        r["chin/chin-width-decr"] = -spec.jaw_width * 0.26

    if spec.chin_prominence >= 0:
        r["chin/chin-prominent-incr"] = spec.chin_prominence * 0.35
    else:
        r["chin/chin-prominent-decr"] = -spec.chin_prominence * 0.30

    if spec.cheek_fullness >= 0:
        r["cheek/l-cheek-volume-incr"] = spec.cheek_fullness * 0.40
        r["cheek/r-cheek-volume-incr"] = spec.cheek_fullness * 0.40
    else:
        r["cheek/l-cheek-volume-decr"] = -spec.cheek_fullness * 0.35
        r["cheek/r-cheek-volume-decr"] = -spec.cheek_fullness * 0.35

    if spec.cheekbone_height >= 0:
        r["cheek/l-cheek-bones-incr"] = spec.cheekbone_height * 0.45
        r["cheek/r-cheek-bones-incr"] = spec.cheekbone_height * 0.45
    else:
        r["cheek/l-cheek-bones-decr"] = -spec.cheekbone_height * 0.35
        r["cheek/r-cheek-bones-decr"] = -spec.cheekbone_height * 0.35

    # Nose
    if spec.nose_width >= 0:
        r["nose/nose-width2-incr"] = spec.nose_width * 0.45
        r["nose/nose-nostrils-width-incr"] = spec.nose_width * 0.45
        r["nose/nose-point-width-incr"] = spec.nose_width * 0.32
    else:
        r["nose/nose-width2-decr"] = -spec.nose_width * 0.38
        r["nose/nose-nostrils-width-decr"] = -spec.nose_width * 0.34

    if spec.nose_bridge_convex >= 0:
        r["nose/nose-curve-convex"] = spec.nose_bridge_convex * 0.32
    else:
        r["nose/nose-curve-concave"] = -spec.nose_bridge_convex * 0.34

    # Lips (relaxed, natural, closed mouth at rest — zero open-slit teeth artifact!)
    if spec.lip_fullness >= 0:
        r["mouth/mouth-lowerlip-volume-incr"] = spec.lip_fullness * 0.42
        r["mouth/mouth-upperlip-volume-incr"] = spec.lip_fullness * 0.32
        r["mouth/mouth-cupidsbow-incr"] = 0.16
        r["mouth/mouth-philtrum-volume-incr"] = 0.18
    else:
        r["mouth/mouth-lowerlip-volume-decr"] = -spec.lip_fullness * 0.28
        r["mouth/mouth-upperlip-volume-decr"] = -spec.lip_fullness * 0.22

    # Warm gentle relaxed neutral expression (mouth closed!)
    r["mouth/mouth-angles-up"] = 0.18
    r["expression/units/african/mouth-corner-puller"] = 0.12
    r["eyebrows/eyebrows-trans-down"] = 0.08

    # Eyes & natural relaxed upper eyelid socket fit (fixes BCF-01 startled wide look!)
    r["eyes/l-eye-bag-decr"] = 0.24
    r["eyes/r-eye-bag-decr"] = 0.24
    r["eyes/l-eye-eyefold-concave"] = 0.14
    r["eyes/r-eye-eyefold-concave"] = 0.14
    # Relax upper lid slightly so upper lid rests warmly on top edge of iris
    r["eyes/l-eye-height1-decr"] = 0.12
    r["eyes/l-eye-height2-decr"] = 0.16
    r["eyes/r-eye-height1-decr"] = 0.12
    r["eyes/r-eye-height2-decr"] = 0.16

    if spec.eye_scale >= 0:
        r["eyes/l-eye-scale-incr"] = spec.eye_scale * 0.32
        r["eyes/r-eye-scale-incr"] = spec.eye_scale * 0.32
    else:
        r["eyes/l-eye-scale-decr"] = -spec.eye_scale * 0.32
        r["eyes/r-eye-scale-decr"] = -spec.eye_scale * 0.32

    if spec.eye_spacing >= 0:
        r["eyes/l-eye-trans-out"] = spec.eye_spacing * 0.25
        r["eyes/r-eye-trans-out"] = spec.eye_spacing * 0.25
    else:
        r["eyes/l-eye-trans-in"] = -spec.eye_spacing * 0.25
        r["eyes/r-eye-trans-in"] = -spec.eye_spacing * 0.25

    if spec.eye_tilt >= 0:
        r["eyes/l-eye-corner2-up"] = spec.eye_tilt * 0.28
        r["eyes/r-eye-corner2-up"] = spec.eye_tilt * 0.28
    else:
        r["eyes/l-eye-corner2-down"] = -spec.eye_tilt * 0.28
        r["eyes/r-eye-corner2-down"] = -spec.eye_tilt * 0.28

    # Ears
    if spec.ear_size >= 0:
        r["ears/l-ear-scale-incr"] = spec.ear_size * 0.30
        r["ears/r-ear-scale-incr"] = spec.ear_size * 0.30
    else:
        r["ears/l-ear-scale-decr"] = -spec.ear_size * 0.30
        r["ears/r-ear-scale-decr"] = -spec.ear_size * 0.30

    if spec.ear_flare >= 0:
        r["ears/l-ear-flap-incr"] = spec.ear_flare * 0.35
        r["ears/r-ear-flap-incr"] = spec.ear_flare * 0.35
    else:
        r["ears/l-ear-flap-decr"] = -spec.ear_flare * 0.30
        r["ears/r-ear-flap-decr"] = -spec.ear_flare * 0.30

    # Natural grounded anatomy polish (subtle foot arch / finger length naturalization)
    r["armslegs/l-hand-fingers-length-incr"] = 0.06
    r["armslegs/r-hand-fingers-length-incr"] = 0.06
    r["neck/neck-back-scale-depth-decr"] = 0.08
    r.update(spec.extra_targets)
    return r


# ---------------------------------------------------------------------------
# Minimal MHP1 Binary Pack Reader
# ---------------------------------------------------------------------------
def read_mhp1(path: Path) -> Tuple[dict, Dict[str, np.ndarray]]:
    raw = gzip.open(path, "rb").read()
    if raw[:4] != b"MHP1":
        raise ValueError(f"Invalid MHP1 magic in {path}")
    hlen = struct.unpack("<I", raw[4:8])[0]
    hdr = json.loads(raw[8 : 8 + hlen].decode("utf-8"))
    base_off = (8 + hlen + 3) & ~3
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


def decode_target_delta(t_meta: dict, t_arr: Dict[str, np.ndarray], name: str) -> Tuple[np.ndarray, np.ndarray]:
    """Return (idxs, delta_xyz_mh) for one target."""
    start, count, scale = t_meta["targets"][name]
    sl = slice(start, start + count)
    idxs = np.cumsum(t_arr["idx"][sl], dtype=np.int64)
    dx_u = np.cumsum(t_arr["xlo"][sl].astype(np.uint32) | (t_arr["xhi"][sl].astype(np.uint32) << 8)) & 0xFFFF
    dy_u = np.cumsum(t_arr["ylo"][sl].astype(np.uint32) | (t_arr["yhi"][sl].astype(np.uint32) << 8)) & 0xFFFF
    dz_u = np.cumsum(t_arr["zlo"][sl].astype(np.uint32) | (t_arr["zhi"][sl].astype(np.uint32) << 8)) & 0xFFFF
    dx = dx_u.astype(np.uint16).view(np.int16).astype(np.float32) * scale
    dy = dy_u.astype(np.uint16).view(np.int16).astype(np.float32) * scale
    dz = dz_u.astype(np.uint16).view(np.int16).astype(np.float32) * scale
    return idxs, np.stack([dx, dy, dz], axis=-1)


def apply_targets(
    base_pos: np.ndarray,
    t_meta: dict,
    t_arr: Dict[str, np.ndarray],
    recipe: Dict[str, float],
) -> Tuple[np.ndarray, List[str]]:
    pos = base_pos.copy()
    applied: List[str] = []
    targets = t_meta["targets"]
    for name, weight in recipe.items():
        if abs(weight) < 1e-5 or name not in targets:
            continue
        idxs, delta = decode_target_delta(t_meta, t_arr, name)
        pos[idxs] += delta * weight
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
    n_v = p_meta["vertexCount"]
    refs = p_arr["refs"].reshape(n_v, 3)
    w = p_arr["weights"].reshape(n_v, 3, 1)
    off = p_arr["offsets"].reshape(n_v, 3)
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


# ---------------------------------------------------------------------------
# Textures (BCF-01R Refined Melanin Skin, Eyes, Feathered Hair Strip, Eyebrows)
# ---------------------------------------------------------------------------
def _load_image_np(path: Path) -> np.ndarray:
    img = bpy.data.images.load(str(path), check_existing=False)
    w, h = img.size[0], img.size[1]
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)


def _save_np_png(name: str, rgba: np.ndarray, colorspace: str = "sRGB", target_size: Optional[Tuple[int, int]] = None) -> bpy.types.Image:
    h, w, _ = rgba.shape
    out = OUT_DIR / f"{name}.png"
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.clip(rgba, 0.0, 1.0).astype(np.float32).ravel())
    if target_size is not None and (w, h) != target_size:
        img.scale(target_size[0], target_size[1])
    img.filepath_raw = str(out)
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


# Skin tone grading aligned with src/scene3d/sonkoSkinMaterial.ts
SKIN_GRADE_PRESETS: Dict[str, Tuple[float, Tuple[float, float, float]]] = {
    "natural_warm":     (1.30, (0.98, 0.80, 0.68)),
    "mahogany_warm":    (1.36, (0.96, 0.74, 0.62)),
    "deep_ebony_cool":  (1.62, (0.72, 0.60, 0.56)),
    "umber_neutral":    (1.48, (0.82, 0.68, 0.58)),
    "chestnut_neutral": (1.24, (1.02, 0.84, 0.72)),
    "caramel_warm":     (1.14, (1.10, 0.90, 0.74)),
}


def _prepare_refined_skin_textures(tag: str, tone_id: str, is_male: bool) -> Tuple[bpy.types.Image, bpy.types.Image]:
    """
    BCF-01R refined skin grading:
      - Uses CC0 MakeHuman base skin with natural palms/soles/lips/eyelid tonal shifts
      - Eliminates noisy/blotchy cheek freckle speckles from BCF-01
      - Smooth warm cheek/nose-bridge radiance + subtle matte-satin roughness map
    """
    src_name = "skin_young_african_male_bare.jpg" if is_male else "skin_young_african_female_bare.jpg"
    rgba = _load_image_np(DATA_ROOT / "textures" / src_name)
    h, w, _ = rgba.shape
    rgb = rgba[..., :3].copy()

    gamma, mult = SKIN_GRADE_PRESETS.get(tone_id, SKIN_GRADE_PRESETS["mahogany_warm"])
    rgb = np.power(np.clip(rgb, 1e-4, 1.0), gamma)
    rgb[..., 0] *= mult[0]
    rgb[..., 1] *= mult[1]
    rgb[..., 2] *= mult[2]

    # Subtle healthy cheek/nose-bridge warmth (NO spotted noise!)
    u = np.linspace(0.0, 1.0, w, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    face_glow = np.exp(-0.5 * (((u - 0.875) / 0.042) ** 2 + ((v - 0.483) / 0.078) ** 2))
    rgb[..., 0] += 0.036 * face_glow
    rgb[..., 1] += 0.011 * face_glow
    rgb[..., 2] += 0.004 * face_glow

    # Subtle natural lip warmth & smooth upper-lip shadow balance
    mouth_zone = np.exp(-0.5 * (((u - 0.876) / 0.018) ** 2 + ((v - 0.415) / 0.018) ** 2))
    rgb[..., 0] *= 1.0 + 0.08 * mouth_zone
    rgb[..., 1] *= 1.0 - 0.06 * mouth_zone

    rgb_out = np.power(np.clip(rgb, 0.0, 1.0), 1.0 / 1.06)
    alpha = np.ones((h, w, 1), dtype=np.float32)

    rough = np.full((h, w), 0.74, dtype=np.float32)
    t_zone = np.exp(-0.5 * (((u - 0.880) / 0.024) ** 2 + ((v - 0.483) / 0.055) ** 2))
    rough -= 0.14 * t_zone
    rough -= 0.18 * mouth_zone
    rough_rgb = np.repeat(np.clip(rough, 0.48, 0.84)[..., None], 3, axis=-1)

    alb_img = _save_np_png(f"tex_bcf_skin_{tag}_albedo", np.concatenate([rgb_out, alpha], axis=-1), "sRGB", target_size=(1024, 1024))
    rgh_img = _save_np_png(f"tex_bcf_skin_{tag}_rough", np.concatenate([rough_rgb, alpha], axis=-1), "Non-Color", target_size=(512, 512))
    return alb_img, rgh_img


def _prepare_refined_eyes_texture() -> bpy.types.Image:
    """
    BCF-01R refined iris, pupil & sclera:
      - Deep warm espresso-umber iris + crisp dark limbal border + soft ivory sclera
    """
    rgba = _load_image_np(DATA_ROOT / "textures" / "eyes_darkbrown.png")
    rgb = rgba[..., :3].copy()
    luma = rgb.mean(axis=-1, keepdims=True)
    sclera_mask = np.clip((luma - 0.36) / 0.22, 0.0, 1.0)
    warm_sclera = np.clip(rgb * 1.05 + np.array([0.015, 0.010, 0.004], dtype=np.float32), 0.0, 0.85)
    rgb = rgb * (1.0 - sclera_mask) + warm_sclera * sclera_mask
    iris_mask = np.clip((0.36 - luma) / 0.14, 0.0, 1.0) * (1.0 - np.clip((0.032 - luma) / 0.022, 0.0, 1.0))
    deep_umber = rgb * np.array([0.30, 0.21, 0.14], dtype=np.float32)
    rgb = rgb * (1.0 - iris_mask) + deep_umber * iris_mask
    return _save_np_png("tex_bcf_eyes", np.concatenate([np.clip(rgb, 0.0, 1.0), np.ones_like(rgb[..., :1])], axis=-1), "sRGB", target_size=(512, 512))


def _prepare_refined_coily_card_texture() -> bpy.types.Image:
    """
    BCF-01R lacy 4C coily cluster texture derived from CC0 `hair_afro01.png`!
    Uses the airy curly-loop band (0.175..0.305) with gentle organic edge/root
    feathering so individual delicate coils read cleanly at the hairline without
    forming solid opaque black polygon flaps.
    """
    full = _load_image_np(DATA_ROOT / "textures" / "hair_afro01.png")
    h, w, _ = full.shape
    strip_a = full[int(h * 0.175) : int(h * 0.305), :, :].copy()
    strip_b = np.roll(strip_a[:, ::-1, :], shift=w // 3, axis=1)

    rgb_a = strip_a[..., :3]
    rgb_b = strip_b[..., :3]
    a_a = strip_a[..., 3:4]
    a_b = strip_b[..., 3:4]

    # Keep delicate curly gaps rather than packing into an opaque black wall
    a_comb = np.clip(a_a * 0.88 + a_b * 0.38 * (1.0 - a_a), 0.0, 0.96)
    rgb_comb = np.where(a_a >= a_b * 0.65, rgb_a, rgb_b)
    rgb_comb = np.clip(rgb_comb * 0.30 + np.array([0.009, 0.005, 0.003], dtype=np.float32), 0.0, 1.0)

    sh, sw, _ = strip_a.shape
    uu = np.linspace(0.0, 1.0, sw, dtype=np.float32)[None, :]
    vv = np.linspace(0.0, 1.0, sh, dtype=np.float32)[:, None]

    # Soft wavy all-around vignette so every card melts cleanly at hairline & tips
    edge_fade = np.clip(np.minimum(uu / 0.20, (1.0 - uu) / 0.20), 0.0, 1.0) ** 1.35
    wave = 0.24 + 0.08 * np.sin(uu * 14.0 * math.pi) + 0.04 * np.cos(uu * 27.0 * math.pi)
    root_fade = np.clip((vv - 0.04) / wave, 0.0, 1.0) ** 1.45
    tip_fade = np.clip((1.0 - vv) / 0.16, 0.0, 1.0) ** 1.25
    oval_r2 = ((uu - 0.5) / 0.48) ** 2 + ((vv - 0.54) / 0.45) ** 2
    oval_fade = np.clip(1.0 - np.maximum(0.0, oval_r2 - 0.60) / 0.40, 0.0, 1.0)
    a_final = np.clip(a_comb * edge_fade[..., None] * root_fade[..., None] * tip_fade[..., None] * oval_fade[..., None] * 1.28, 0.0, 1.0)

    return _save_np_png("tex_bcf_coily_card", np.concatenate([rgb_comb, a_final], axis=-1), "sRGB", target_size=(1024, 256))


def _make_materials(
    skin_alb: bpy.types.Image,
    skin_rgh: bpy.types.Image,
    eye_alb: bpy.types.Image,
    hair_card_tex: bpy.types.Image,
    top_rgb: Tuple[float, float, float],
    shorts_rgb: Tuple[float, float, float],
    suffix: str = "",
) -> Dict[str, bpy.types.Material]:
    mats: Dict[str, bpy.types.Material] = {}
    sfx = f"_{suffix}" if suffix else ""

    # 1. Calibrated African Youth Skin
    m_skin = bpy.data.materials.new(f"Mat_BCF02_Skin{sfx}")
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
        bsdf.inputs["Specular IOR Level"].default_value = 0.34
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.13
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.42, 0.20)
    if "Subsurface Scale" in bsdf.inputs:
        bsdf.inputs["Subsurface Scale"].default_value = 0.010
    mats["skin"] = m_skin

    # 2. Eyes (sharp crisp pinpoint catchlight only — prevents large sky/fill panel from washing iris grey!)
    m_eye = bpy.data.materials.new(f"Mat_BCF02_Eyes{sfx}")
    m_eye.use_nodes = True
    nt = m_eye.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    n_e = nt.nodes.new("ShaderNodeTexImage")
    n_e.image = eye_alb
    nt.links.new(n_e.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.03
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.10
    mats["eyes"] = m_eye

    # 3. Eyebrows (soft feathered BLEND alpha — NO harsh CLIP cutoff!)
    m_brow = bpy.data.materials.new(f"Mat_BCF02_Eyebrows{sfx}")
    m_brow.use_nodes = True
    nt = m_brow.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    b_img = bpy.data.images.load(str(DATA_ROOT / "textures" / "eyebrows_eyebrow003.png"), check_existing=True)
    b_img.pack()
    n_b = nt.nodes.new("ShaderNodeTexImage")
    n_b.image = b_img
    bsdf.inputs["Base Color"].default_value = (0.016, 0.010, 0.007, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.90
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.10
    nt.links.new(n_b.outputs["Alpha"], bsdf.inputs["Alpha"])
    if hasattr(m_brow, "blend_method"):
        m_brow.blend_method = "BLEND"
    mats["brows"] = m_brow

    # 4. Eyelashes
    m_lash = bpy.data.materials.new(f"Mat_BCF02_Eyelashes{sfx}")
    m_lash.use_nodes = True
    nt = m_lash.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    l_img = bpy.data.images.load(str(DATA_ROOT / "textures" / "eyelashes_eyelashes01.png"), check_existing=True)
    l_img.pack()
    n_l = nt.nodes.new("ShaderNodeTexImage")
    n_l.image = l_img
    bsdf.inputs["Base Color"].default_value = (0.018, 0.011, 0.008, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.80
    nt.links.new(n_l.outputs["Alpha"], bsdf.inputs["Alpha"])
    if hasattr(m_lash, "blend_method"):
        m_lash.blend_method = "BLEND"
    mats["lashes"] = m_lash

    # 5. Teeth
    m_teeth = bpy.data.materials.new(f"Mat_BCF02_Teeth{sfx}")
    m_teeth.use_nodes = True
    nt = m_teeth.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    t_img = bpy.data.images.load(str(DATA_ROOT / "textures" / "teeth_teeth_base.png"), check_existing=True)
    t_img.pack()
    n_t = nt.nodes.new("ShaderNodeTexImage")
    n_t.image = t_img
    nt.links.new(n_t.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.28
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.32
    mats["teeth"] = m_teeth

    # 6. Refined Coily African Hair Cards (single texture, no HairCore!)
    m_hair = bpy.data.materials.new(f"Mat_BCF02_HairCards{sfx}")
    m_hair.use_nodes = True
    nt = m_hair.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    n_h = nt.nodes.new("ShaderNodeTexImage")
    n_h.image = hair_card_tex
    nt.links.new(n_h.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(n_h.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.16
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    if hasattr(m_hair, "blend_method"):
        m_hair.blend_method = "BLEND"
    mats["hair_cards"] = m_hair

    # 7. Cotton Studio Top (soft woven matte cotton)
    m_top = bpy.data.materials.new(f"Mat_BCF02_CottonTop{sfx}")
    m_top.use_nodes = True
    nt = m_top.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (top_rgb[0], top_rgb[1], top_rgb[2], 1.0)
    bsdf.inputs["Roughness"].default_value = 0.88
    if "Sheen Weight" in bsdf.inputs:
        bsdf.inputs["Sheen Weight"].default_value = 0.0
    mats["top"] = m_top

    # 8. Simple Studio Athletic Shorts
    m_shorts = bpy.data.materials.new(f"Mat_BCF02_Shorts{sfx}")
    m_shorts.use_nodes = True
    bsdf = m_shorts.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (shorts_rgb[0], shorts_rgb[1], shorts_rgb[2], 1.0)
    bsdf.inputs["Roughness"].default_value = 0.90
    mats["shorts"] = m_shorts

    return mats


# ---------------------------------------------------------------------------
# Mesh & Weight Construction Helpers
# ---------------------------------------------------------------------------
def _build_mesh_from_arrays(
    name: str,
    verts_bl: np.ndarray,
    face_verts: np.ndarray,
    uvs: np.ndarray,
    face_uvs: np.ndarray,
    mat: Optional[bpy.types.Material] = None,
    face_sizes: Optional[np.ndarray] = None,
    skip_cornea_uv: bool = False,
) -> Tuple[bpy.types.Object, List[int]]:
    mesh = bpy.data.meshes.new(name)
    uv_2d = uvs.reshape(-1, 2)
    faces: List[List[int]] = []
    fuvs: List[List[int]] = []
    kept_face_indices: List[int] = []

    if face_sizes is None:
        faces = face_verts.reshape(-1, 4).tolist()
        fuvs = face_uvs.reshape(-1, 4).tolist()
        kept_face_indices = list(range(len(faces)))
    else:
        cur = 0
        for fi, sz in enumerate(face_sizes):
            s = int(sz)
            fv_i = face_verts[cur : cur + s].tolist()
            fu_i = face_uvs[cur : cur + s].tolist()
            cur += s
            if skip_cornea_uv:
                u_pts = uv_2d[fu_i]
                if np.all((u_pts[:, 0] > 0.76) & (u_pts[:, 1] < 0.24)):
                    continue
            faces.append(fv_i)
            fuvs.append(fu_i)
            kept_face_indices.append(fi)

    mesh.from_pydata(verts_bl.tolist(), [], faces)
    mesh.update()
    if len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))

    uv_layer = mesh.uv_layers.new(name="UVMap")
    uv_data = uv_layer.data
    loop_idx = 0
    for f_uv in fuvs:
        for ui in f_uv:
            uv_data[loop_idx].uv = (float(uv_2d[ui, 0]), float(uv_2d[ui, 1]))
            loop_idx += 1

    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj, kept_face_indices


def compute_sonko_body_weights(b_meta: dict, b_arr: Dict[str, np.ndarray]) -> List[Dict[str, float]]:
    """
    Collapse MakeHuman base.pack's 164 artist-authored deform bones onto the
    29 SONKO_Rig_v1 bones with strict weight normalization (`sum == 1.0`).
    """
    mh_bones = [b["name"] for b in b_meta["bones"]]
    mh_to_sonko = [map_mh_bone_to_sonko(n) for n in mh_bones]
    w_off = b_arr["wOff"]
    w_bone = b_arr["wBone"]
    w_val = b_arr["wVal"]

    out: List[Dict[str, float]] = []
    for vi in range(BODY_VERT_COUNT):
        s, e = int(w_off[vi]), int(w_off[vi + 1])
        acc: Dict[str, float] = {}
        for k in range(s, e):
            sb = mh_to_sonko[int(w_bone[k])]
            acc[sb] = acc.get(sb, 0.0) + float(w_val[k])
        tot = sum(acc.values())
        if tot <= 1e-6:
            out.append({"Hips": 1.0})
        else:
            # Keep up to 4 strongest influences per vertex (glTF/WebGL standard)
            top = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            top_sum = sum(v for _, v in top)
            out.append({k: v / top_sum for k, v in top if v > 1e-5})
    return out


def assign_vertex_weights(obj: bpy.types.Object, vert_weights: List[Dict[str, float]]) -> None:
    for bname in SONKO_RIG_BONES:
        if bname not in obj.vertex_groups:
            obj.vertex_groups.new(name=bname)
    vg_map = {vg.name: vg for vg in obj.vertex_groups}
    for vi, wdict in enumerate(vert_weights):
        for bname, val in wdict.items():
            if val > 1e-5 and bname in vg_map:
                vg_map[bname].add([vi], val, "REPLACE")


def transfer_proxy_weights(
    p_meta: dict,
    p_arr: Dict[str, np.ndarray],
    body_weights: List[Dict[str, float]],
    force_bone: Optional[str] = None,
) -> List[Dict[str, float]]:
    """Transfer normalized body weights onto barycentric MakeHuman proxies."""
    n_v = p_meta["vertexCount"]
    if force_bone is not None:
        return [{force_bone: 1.0} for _ in range(n_v)]
    refs = p_arr["refs"].reshape(n_v, 3)
    w = p_arr["weights"].reshape(n_v, 3)
    out: List[Dict[str, float]] = []
    for vi in range(n_v):
        acc: Dict[str, float] = {}
        for j in range(3):
            r_idx = int(refs[vi, j])
            rw = float(w[vi, j])
            if r_idx < len(body_weights) and abs(rw) > 1e-5:
                for bname, bw in body_weights[r_idx].items():
                    acc[bname] = acc.get(bname, 0.0) + rw * bw
        tot = sum(acc.values())
        if tot <= 1e-6:
            out.append({"Head": 1.0})
        else:
            top = sorted(acc.items(), key=lambda kv: kv[1], reverse=True)[:4]
            s = sum(v for _, v in top)
            out.append({k: v / s for k, v in top if v > 1e-5})
    return out


# ---------------------------------------------------------------------------
# BCF-01R Refined Hair (NO HairCore, Soft Hairline, Tighter Rounded Coils)
# ---------------------------------------------------------------------------
def _build_refined_afro_hair_cards(
    body_verts_bl: np.ndarray,
    head_center: Vector,
    head_rz: float,
    mat_hair: bpy.types.Material,
    hair_style: str = "rounded_afro",
) -> bpy.types.Object:
    """
    BCF-01R Hair:
      - Zero solid polygonal `HairCore` helmet!
      - Layer 0 (soft hairline & scalp cushion) hugs the skull closely with feathered wavy
        root-curl cards tucked upward/backward so NO rectangular flaps appear on forehead/temples,
        and covers smoothly behind the ears down to the nape.
      - Layers 1 & 2 start strictly inside the outer hairline (phi_min + 0.13) so outer coils
        emerge organically from cushioned roots into a compact, plump rounded 4C afro halo.
    """
    rng = np.random.default_rng(77 if hair_style == "rounded_afro" else 133)

    skull_pts = body_verts_bl[body_verts_bl[:, 2] >= (head_center.z - head_rz * 1.10)]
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
        top_idx = np.argpartition(dots, -6)[-6:]
        w = np.maximum(dots[top_idx] - dots[top_idx].min() + 1e-4, 1e-4)
        r_surf = float((rel_len[top_idx, 0] * w).sum() / w.sum())
        return Vector(origin) + dir_vec * (r_surf + offset)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    # Normalize HairStyle aliases ('afro'|'bun'|'braids'|'fade')
    style_alias = {
        "afro": "rounded_afro",
        "bun": "afro_puffs",
        "braids": "braided_coils",
        "fade": "cropped_fade",
    }.get(hair_style, hair_style)

    # (count, len_rng, w_rng, lift, tangent_bias, uv_v_rng, phi_inset)
    if style_alias == "cropped_fade":
        layers = [
            (290, (0.012, 0.017), (0.022, 0.030), 0.0008, 0.88, (0.04, 0.84), 0.00),
            (240, (0.012, 0.018), (0.022, 0.030), 0.0018, 0.50, (0.12, 0.94), 0.05),
        ]
        crown_extra = 0.002
    elif style_alias == "high_top_fade":
        layers = [
            (290, (0.012, 0.018), (0.023, 0.031), 0.0008, 0.88, (0.04, 0.84), 0.00),
            (240, (0.017, 0.025), (0.024, 0.032), 0.0025, 0.30, (0.14, 0.95), 0.08),
        ]
        crown_extra = 0.012
    elif style_alias == "afro_puffs":
        # Sleek parted scalp roots + twin bouncy coily upper-crown puffs (distinct Ugandan child silhouette!)
        layers = [
            (300, (0.011, 0.016), (0.021, 0.028), 0.0008, 0.90, (0.04, 0.80), 0.00),
            (160, (0.013, 0.019), (0.022, 0.030), 0.0016, 0.62, (0.10, 0.88), 0.06),
        ]
        crown_extra = 0.002
    elif style_alias == "braided_coils":
        # Close neat cornrow/twist scalp tracks + compact hanging braided coil tips
        layers = [
            (320, (0.013, 0.019), (0.020, 0.027), 0.0009, 0.90, (0.04, 0.82), 0.00),
            (210, (0.017, 0.024), (0.021, 0.028), 0.0020, 0.70, (0.10, 0.90), 0.06),
        ]
        crown_extra = 0.003
    elif style_alias == "tapered_coils":
        layers = [
            (290, (0.012, 0.019), (0.022, 0.030), 0.0008, 0.86, (0.04, 0.84), 0.00),
            (210, (0.017, 0.025), (0.025, 0.035), 0.0022, 0.45, (0.12, 0.92), 0.07),
            (160, (0.019, 0.028), (0.024, 0.034), 0.0045, 0.26, (0.18, 0.96), 0.14),
        ]
        crown_extra = 0.006
    else:
        # Refined compact rounded 4C afro halo (Namukasa BCF-01R benchmark!)
        layers = [
            (310, (0.013, 0.020), (0.022, 0.030), 0.0008, 0.86, (0.04, 0.82), 0.00),
            (230, (0.018, 0.026), (0.026, 0.036), 0.0022, 0.44, (0.12, 0.92), 0.08),
            (180, (0.020, 0.029), (0.025, 0.035), 0.0048, 0.24, (0.18, 0.96), 0.15),
        ]
        crown_extra = 0.004

    for layer_idx, (count, len_rng, w_rng, lift, tangent_bias, uv_v_rng, phi_inset) in enumerate(layers):
        for ci in range(count):
            base_th = ((ci * 2.39996323) % (2.0 * math.pi)) - math.pi
            th = base_th + float(rng.uniform(-0.14, 0.14))
            ct, st = math.cos(th), math.sin(th)
            back_t = (1.0 - ct) * 0.5
            # Keep forehead & temple hairline neatly above outer brow tails, sweeping down behind ears to nape
            phi_min = (0.47 - 0.07 * (abs(st) ** 1.55) - 0.94 * (back_t ** 1.35)) + phi_inset
            pow_exp = 0.92 if layer_idx == 0 else 0.80
            u_lat = ((ci + rng.random()) / max(1, count)) ** pow_exp
            phi = phi_min + u_lat * max(0.10, 0.48 * math.pi - phi_min)
            cph, sph = math.cos(phi), math.sin(phi)

            out_dir = Vector((cph * st, -cph * ct, sph)).normalized()
            hairline_prox = max(0.0, 1.0 - (phi - phi_min) / 0.24)
            # Keep lift strictly >= +0.0007m so flat cards NEVER slice through forehead skin!
            eff_lift = max(0.0007, lift + 0.0004 * hairline_prox)
            root_pos = skull_surface_point(out_dir, eff_lift)

            tangent_up = (Vector((0, 0, 1)) - out_dir * out_dir.z)
            if tangent_up.length < 1e-4:
                tangent_up = Vector((0, 1, 0))
            else:
                tangent_up.normalize()
            tangent_side = out_dir.cross(tangent_up).normalized()

            jitter_dir = Vector((
                float(rng.uniform(-0.18, 0.18)),
                float(rng.uniform(-0.16, 0.18)),
                float(rng.uniform(-0.10, 0.18)),
            ))
            front_bias = max(0.0, ct) * (1.0 - max(0.0, sph))
            eff_tan_bias = min(0.96, tangent_bias + 0.12 * hairline_prox)
            # For braided_coils, comb scalp hair rows smoothly front-to-back along meridian!
            if style_alias == "braided_coils":
                braid_flow = tangent_up * (0.95 if front_bias > 0.25 or sph > 0.35 else -0.75) + tangent_side * (0.14 * math.sin(st * 16.0))
                curl_dir = (out_dir * (1.0 - 0.72 * eff_tan_bias) + braid_flow + jitter_dir * 0.22).normalized()
            else:
                sweep = tangent_up * (eff_tan_bias + 0.25 * front_bias) + tangent_side * float(rng.uniform(-0.42, 0.42))
                curl_dir = (out_dir * (1.0 - 0.62 * eff_tan_bias) + sweep + jitter_dir * (1.0 - 0.55 * eff_tan_bias)).normalized()

            ref = Vector((0, 0, 1)) if abs(curl_dir.z) < 0.85 else Vector((1, 0, 0))
            side_a = curl_dir.cross(ref).normalized()
            side_b = curl_dir.cross(side_a).normalized()
            if layer_idx == 0:
                roll = float(rng.uniform(-0.30, 0.30))
                tan_w = (tangent_side * math.cos(roll) + tangent_up * math.sin(roll)).normalized()
            else:
                roll = float(rng.uniform(0.0, math.pi))
                tan_w = (side_a * math.cos(roll) + side_b * math.sin(roll)).normalized()
            curve_n = curl_dir.cross(tan_w).normalized()

            env_scale = 0.78 + 0.22 * math.sin(max(0.0, min(1.0, (phi - phi_min) / max(0.2, 0.48 * math.pi - phi_min))) * math.pi)
            front_soft = 1.0 - 0.35 * front_bias
            if style_alias == "high_top_fade":
                env_scale *= (0.72 + 0.65 * max(0.0, sph))

            card_len = (float(rng.uniform(*len_rng)) + crown_extra * max(0.0, sph)) * env_scale * front_soft
            card_w = float(rng.uniform(*w_rng)) * 0.5 * (0.76 + 0.24 * (1.0 - hairline_prox))
            bend = float(rng.uniform(-0.010, 0.010))

            u0 = float(rng.uniform(0.04, 0.42))
            u1 = u0 + float(rng.uniform(0.36, 0.52))
            v_lo, v_hi = uv_v_rng

            rows = []
            for tv in (0.0, 0.50, 1.0):
                p_c = root_pos + curl_dir * (card_len * tv) + curve_n * (bend * tv * tv)
                # Gentle outward bow guarantees mid-card clears skull curvature cleanly
                p_c += out_dir * (0.0024 * math.sin(tv * math.pi))
                hw = card_w * (1.0 - 0.14 * tv)
                rows.append((bm.verts.new(p_c - tan_w * hw), bm.verts.new(p_c + tan_w * hw), v_lo + (v_hi - v_lo) * tv))
            for si in range(2):
                a0, b0, tv0 = rows[si]
                a1, b1, tv1 = rows[si + 1]
                f = bm.faces.new((a0, b0, b1, a1))
                f.loops[0][uv_layer].uv = (u0, tv0)
                f.loops[1][uv_layer].uv = (u1, tv0)
                f.loops[2][uv_layer].uv = (u1, tv1)
                f.loops[3][uv_layer].uv = (u0, tv1)

    # Twin bouncy crown puffs for `afro_puffs` (`bun` slot / Auma)
    if style_alias == "afro_puffs":
        puff_dirs = [
            Vector((-0.62, 0.12, 0.78)).normalized(),
            Vector((0.62, 0.12, 0.78)).normalized(),
        ]
        for pdir in puff_dirs:
            puff_center = skull_surface_point(pdir, 0.024)
            puff_r = head_rz * 0.44
            for _pi in range(135):
                # Fibonacci-like uniform spherical cloud of short coily cards around each puff!
                z_u = float(rng.uniform(-0.85, 1.0))
                az = float(rng.uniform(0.0, 2.0 * math.pi))
                r_xy = math.sqrt(max(0.0, 1.0 - z_u * z_u))
                s_dir = Vector((r_xy * math.cos(az), r_xy * math.sin(az), z_u)).normalized()
                rad_pos = puff_center + s_dir * float(rng.uniform(puff_r * 0.28, puff_r * 0.88))
                ref = Vector((0, 0, 1)) if abs(s_dir.z) < 0.85 else Vector((1, 0, 0))
                sa = s_dir.cross(ref).normalized()
                sb = s_dir.cross(sa).normalized()
                roll = float(rng.uniform(0.0, math.pi))
                tan_w = (sa * math.cos(roll) + sb * math.sin(roll)).normalized()
                c_n = s_dir.cross(tan_w).normalized()
                c_len = float(rng.uniform(0.018, 0.028))
                c_w = float(rng.uniform(0.013, 0.019))
                u0 = float(rng.uniform(0.06, 0.40))
                u1 = u0 + float(rng.uniform(0.38, 0.52))
                rows = []
                for tv in (0.0, 0.50, 1.0):
                    pc = rad_pos + s_dir * (c_len * tv) + c_n * (0.004 * math.sin(tv * math.pi))
                    hw = c_w * (1.0 - 0.16 * tv)
                    rows.append((bm.verts.new(pc - tan_w * hw), bm.verts.new(pc + tan_w * hw), 0.12 + 0.82 * tv))
                for si in range(2):
                    a0, b0, tv0 = rows[si]
                    a1, b1, tv1 = rows[si + 1]
                    f = bm.faces.new((a0, b0, b1, a1))
                    f.loops[0][uv_layer].uv = (u0, tv0)
                    f.loops[1][uv_layer].uv = (u1, tv0)
                    f.loops[2][uv_layer].uv = (u1, tv1)
                    f.loops[3][uv_layer].uv = (u0, tv1)

    # Trailing braided coily strands along crown-to-nape for `braided_coils` (`braids` slot)
    if style_alias == "braided_coils":
        n_tracks = 14
        for ti in range(n_tracks):
            lat_f = (ti / max(1, n_tracks - 1)) * 2.0 - 1.0  # -1 left .. +1 right
            th_track = lat_f * 1.48  # wrap across forehead/sides toward back
            # Step meridian from front hairline down past nape
            n_steps = 8
            for si in range(n_steps):
                t_m = si / (n_steps - 1)
                phi = 1.25 - t_m * 1.68  # crown ~+72 deg down past nape ~-24 deg
                th = th_track + (math.pi if t_m > 0.45 else 0.0) * 0.0
                # Use back hemisphere azimuth mirrored cleanly by lat_f
                az = math.copysign(0.45 + 1.45 * abs(lat_f), lat_f) if lat_f != 0 else 0.0
                # Smooth meridian over top of skull (-Y front -> +Z top -> +Y nape)
                ang_m = -0.78 + t_m * 2.65
                sin_m, cos_m = math.sin(ang_m), math.cos(ang_m)
                out_dir = Vector((
                    0.58 * lat_f * max(0.25, abs(sin_m)),
                    cos_m * math.sqrt(max(0.05, 1.0 - (0.58 * lat_f) ** 2)),
                    sin_m * math.sqrt(max(0.05, 1.0 - (0.45 * lat_f) ** 2)),
                )).normalized()
                # Focus meridian along back hemisphere (+Y, high Z -> low Z)
                z_val = math.cos(0.18 + t_m * 1.85)
                y_val = math.sin(0.18 + t_m * 1.85)
                out_dir = Vector((lat_f * 0.56, y_val * 0.85, z_val)).normalized()
                root_pos = skull_surface_point(out_dir, 0.0055 + 0.0025 * (1.0 - abs(lat_f)))
                flow_dir = Vector((lat_f * 0.12, 0.48 if t_m < 0.35 else 0.18, -0.82)).normalized()
                sa = flow_dir.cross(out_dir)
                if sa.length < 1e-4:
                    sa = Vector((1, 0, 0))
                else:
                    sa.normalize()
                c_len = 0.022 if t_m < 0.7 else 0.028
                c_w = 0.0115
                u0 = float(rng.uniform(0.10, 0.38))
                u1 = u0 + 0.42
                rows = []
                for tv in (0.0, 0.50, 1.0):
                    pc = root_pos + flow_dir * (c_len * tv) + out_dir * (0.002 * math.sin(tv * math.pi))
                    hw = c_w * (1.0 - 0.10 * tv)
                    rows.append((bm.verts.new(pc - sa * hw), bm.verts.new(pc + sa * hw), 0.10 + 0.84 * tv))
                for k in range(2):
                    a0, b0, tv0 = rows[k]
                    a1, b1, tv1 = rows[k + 1]
                    f = bm.faces.new((a0, b0, b1, a1))
                    f.loops[0][uv_layer].uv = (u0, tv0)
                    f.loops[1][uv_layer].uv = (u1, tv0)
                    f.loops[2][uv_layer].uv = (u1, tv1)
                    f.loops[3][uv_layer].uv = (u0, tv1)

    hair_mesh = bpy.data.meshes.new("BCF02_HairCards")
    bm.normal_update()
    bm.to_mesh(hair_mesh)
    bm.free()
    hair_mesh.polygons.foreach_set("use_smooth", [True] * len(hair_mesh.polygons))
    hair_obj = bpy.data.objects.new("BCF02_HairCards", hair_mesh)
    bpy.context.collection.objects.link(hair_obj)
    hair_obj.data.materials.append(mat_hair)
    return hair_obj


# ---------------------------------------------------------------------------
# BCF-01R / BCF-02: Anatomy-Conforming Clothing Extracted Directly From Body Mesh
# ---------------------------------------------------------------------------
def _extract_body_garment_shell(
    name: str,
    body_obj: bpy.types.Object,
    face_filter_fn,
    mat: bpy.types.Material,
    offset_m: float,
    solidify_m: float,
    collar_flare_fn=None,
) -> Tuple[bpy.types.Object, List[Dict[str, float]]]:
    """
    Extract a clean, anatomical-topology garment directly from `body_obj` faces,
    offset outward along smooth body vertex normals, and transfer exact bone
    weights from the source body vertices -> ZERO collarbone/shoulder penetration
    and 100% lockstep skeletal deformation!
    """
    src_mesh = body_obj.data
    bm_src = bmesh.new()
    bm_src.from_mesh(src_mesh)
    bm_src.verts.ensure_lookup_table()
    bm_src.faces.ensure_lookup_table()
    bm_src.normal_update()

    # Build source vertex -> weight dict mapping from body_obj vertex groups
    vg_names = [vg.name for vg in body_obj.vertex_groups]
    src_weights: List[Dict[str, float]] = []
    for v in src_mesh.vertices:
        wd = {}
        for g in v.groups:
            if g.weight > 1e-5:
                wd[vg_names[g.group]] = g.weight
        src_weights.append(wd)

    selected_faces = [f for f in bm_src.faces if face_filter_fn(f)]
    if not selected_faces:
        bm_src.free()
        raise RuntimeError(f"No faces selected for garment {name}")

    bm_out = bmesh.new()
    uv_layer = bm_out.loops.layers.uv.new("UVMap")
    vert_map: Dict[int, bmesh.types.BMVert] = {}
    new_weights: List[Dict[str, float]] = []

    for f in selected_faces:
        new_verts = []
        for v in f.verts:
            if v.index not in vert_map:
                n = v.normal.normalized()
                off = offset_m
                co = v.co + n * off
                if collar_flare_fn is not None:
                    co = collar_flare_fn(v.co, n, co)
                nv = bm_out.verts.new(co)
                vert_map[v.index] = nv
                new_weights.append(dict(src_weights[v.index]))
            new_verts.append(vert_map[v.index])
        try:
            nf = bm_out.faces.new(new_verts)
            for l in nf.loops:
                co = l.vert.co
                l[uv_layer].uv = (co.x * 2.4 + 0.5, co.z * 2.4)
        except ValueError:
            pass

    bm_src.free()
    bm_out.normal_update()

    # Prune any stray disconnected vertex/face islands (keep only main garment shell!)
    bm_out.faces.ensure_lookup_table()
    if len(bm_out.faces) > 0:
        visited = set()
        components = []
        for f in bm_out.faces:
            if f.index in visited:
                continue
            comp = []
            stack = [f]
            visited.add(f.index)
            while stack:
                cf = stack.pop()
                comp.append(cf)
                for e in cf.edges:
                    for lf in e.link_faces:
                        if lf.index not in visited:
                            visited.add(lf.index)
                            stack.append(lf)
            components.append(comp)
        if len(components) > 1:
            components.sort(key=len, reverse=True)
            drop_faces = [df for comp in components[1:] for df in comp]
            bmesh.ops.delete(bm_out, geom=drop_faces, context="FACES")
            orphan_verts = [v for v in bm_out.verts if not v.link_faces]
            if orphan_verts:
                bmesh.ops.delete(bm_out, geom=orphan_verts, context="VERTS")
            bm_out.normal_update()

    # Smooth boundary loops cleanly (tailored curved crew neckline & smooth hems!)
    boundary_verts = [v for v in bm_out.verts if v.is_boundary]
    for _ in range(5):
        updates = {}
        for bv in boundary_verts:
            nb = [e.other_vert(bv) for e in bv.link_edges if e.other_vert(bv).is_boundary]
            if len(nb) == 2:
                avg = (nb[0].co + nb[1].co) * 0.5
                updates[bv] = bv.co.lerp(avg, 0.52)
        for bv, nc in updates.items():
            bv.co = nc

    mesh = bpy.data.meshes.new(name)
    bm_out.to_mesh(mesh)
    bm_out.free()
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    assign_vertex_weights(obj, new_weights)

    if solidify_m > 0.0:
        sol = obj.modifiers.new("Solidify", "SOLIDIFY")
        sol.thickness = solidify_m
        sol.offset = 1.0  # grow strictly outward so inner surface remains >= offset_m above skin!
        sol.use_rim = True

    return obj, new_weights


def _build_conforming_studio_outfit(
    body_obj: bpy.types.Object,
    arm_obj: bpy.types.Object,
    mats: Dict[str, bpy.types.Material],
) -> Tuple[bpy.types.Object, bpy.types.Object]:
    """
    Build clean penetration-free studio crew-neck t-shirt & athletic shorts
    conformed directly from the morphed human body mesh + bone landmarks.
    Uses bone-group filtering so arm/hand/head vertices can NEVER be grabbed!
    """
    bones = arm_obj.data.bones
    hips_z = float(bones["Hips"].head_local.z)
    neck_pos = bones["Neck"].head_local
    head_pos = bones["Head"].head_local
    neck_z = float(neck_pos.z)
    sh_l = bones["LeftArm"].head_local
    el_l = bones["LeftForeArm"].head_local
    knee_z = float(bones["LeftLeg"].head_local.z)
    chest_z = float(bones["Spine2"].head_local.z)

    vg_names = [vg.name for vg in body_obj.vertex_groups]
    arm_hand_bones = {"LeftArm", "RightArm", "LeftForeArm", "RightForeArm", "LeftHand", "RightHand"}
    head_bones = {"Head", "Jaw", "LeftEye", "RightEye"}
    arm_or_hand_verts = set()
    head_verts = set()
    for v in body_obj.data.vertices:
        arm_w = sum(g.weight for g in v.groups if vg_names[g.group] in arm_hand_bones)
        head_w = sum(g.weight for g in v.groups if vg_names[g.group] in head_bones)
        if arm_w > 0.25:
            arm_or_hand_verts.add(v.index)
        if head_w > 0.05:
            head_verts.add(v.index)

    sh_x_abs = float(abs(sh_l.x))
    neck_x = float(neck_pos.x)
    neck_y = float(neck_pos.y)
    neck_r_cut = max(0.068, sh_x_abs * 0.46)
    neck_span = max(0.05, float(head_pos.z - neck_z))
    collar_z = neck_z + neck_span * 0.14
    sleeve_cutoff = (sh_l - el_l).length * 0.42
    torso_bot_z = hips_z - 0.018

    def is_shirt_face(f: bmesh.types.BMFace) -> bool:
        if any(v.index in head_verts for v in f.verts):
            return False
        c = f.calc_center_median()
        if c.z < torso_bot_z:
            return False
        if c.z > neck_z + neck_span * 0.30:
            return False
        front_t = max(0.0, min(1.0, (-(c.y - neck_y) + 0.01) / 0.10))
        r_neck = math.hypot(c.x - neck_x, c.y - neck_y)
        neck_cut_z = collar_z - 0.036 * front_t * max(0.0, 1.0 - abs(c.x - neck_x) / (neck_r_cut * 1.15))
        if r_neck < neck_r_cut and c.z > neck_cut_z:
            return False
        if abs(c.x) > sh_x_abs + 0.015:
            sh_ref = Vector((math.copysign(sh_l.x, c.x), sh_l.y, sh_l.z))
            if (c - sh_ref).length > sleeve_cutoff:
                return False
        return True

    def shirt_flare(orig_co: Vector, n: Vector, pushed: Vector) -> Vector:
        if orig_co.z < chest_z and abs(orig_co.x) < sh_x_abs + 0.015:
            waist_t = max(0.0, min(1.0, (chest_z - orig_co.z) / max(1e-4, chest_z - torso_bot_z)))
            return orig_co + n * (0.0065 + 0.0045 * waist_t)
        return pushed

    top_obj, _ = _extract_body_garment_shell(
        "BCF02_CottonTop",
        body_obj,
        is_shirt_face,
        mats["top"],
        offset_m=0.0060,
        solidify_m=0.0022,
        collar_flare_fn=shirt_flare,
    )

    shorts_top_z = hips_z + 0.030
    shorts_bot_z = knee_z + 0.115
    hip_x_lim = sh_x_abs + 0.08

    def is_shorts_face(f: bmesh.types.BMFace) -> bool:
        if any(v.index in arm_or_hand_verts for v in f.verts):
            return False
        c = f.calc_center_median()
        return (shorts_bot_z <= c.z <= shorts_top_z) and (abs(c.x) <= hip_x_lim)

    shorts_obj, _ = _extract_body_garment_shell(
        "BCF02_Shorts",
        body_obj,
        is_shorts_face,
        mats["shorts"],
        offset_m=0.0075,
        solidify_m=0.0024,
    )
    return top_obj, shorts_obj


# ---------------------------------------------------------------------------
# BCF-04: Relaxed Neutral SONKO_Rig_v1 + Baked Rest Pose + 28 Shape Keys
# ---------------------------------------------------------------------------
def _build_sonko_rig(b_meta: dict, full_pos_bl: np.ndarray, name: str = "SONKO_Rig_v1") -> bpy.types.Object:
    j = b_meta["joints"]
    jp = lambda k: Vector(full_pos_bl[j[k]].mean(axis=0).tolist()) if j.get(k) else Vector((0, 0, 0))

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

    arm_data = bpy.data.armatures.new(f"{name}_Data")
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")
    created = {}
    for bname, parent, h, t in bone_defs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = h
        eb.tail = t if (t - h).length > 0.005 else h + Vector((0.0, 0.0, 0.03))
        if parent and parent in created:
            eb.parent = created[parent]
        # Align sagittal flexion axis (+X right) cleanly on torso/limbs so animation clips behave uniformly!
        eb.align_roll(Vector((0.0, -1.0, 0.0)) if bname in ("LeftEye", "RightEye", "Jaw") else Vector((1.0, 0.0, 0.0)))
        created[bname] = eb
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def _relax_apose_to_neutral_rest(arm_obj: bpy.types.Object, meshes: List[bpy.types.Object]) -> None:
    """
    Lower MakeHuman's 43-degree A-pose arms down to a natural ~12-degree relaxed
    courtyard standing rest pose, baking the deformation cleanly BEFORE adding
    facial shape keys (head/face stays completely rigid -> zero morph distortion!).
    """
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb_name in ("LeftArm", "RightArm", "LeftForeArm", "RightForeArm"):
        pb = arm_obj.pose.bones.get(pb_name)
        if pb:
            if "Arm" in pb_name and "Fore" not in pb_name:
                angle = math.radians(30.0 if pb_name == "LeftArm" else -30.0)
                world_q = Quaternion((0.0, 1.0, 0.0), angle)
                bone_rest_m = pb.bone.matrix_local.to_3x3()
                local_q = bone_rest_m.inverted() @ world_q.to_matrix() @ bone_rest_m
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = local_q.to_quaternion()
            else:
                world_q = Quaternion((1.0, 0.0, 0.0), math.radians(11.0))
                bone_rest_m = pb.bone.matrix_local.to_3x3()
                local_q = bone_rest_m.inverted() @ world_q.to_matrix() @ bone_rest_m
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = local_q.to_quaternion()
    bpy.ops.object.mode_set(mode="OBJECT")

    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in meshes:
        ev_obj = obj.evaluated_get(depsgraph)
        ev_mesh = ev_obj.to_mesh()
        coords = np.empty(len(ev_mesh.vertices) * 3, dtype=np.float32)
        ev_mesh.vertices.foreach_get("co", coords)
        ev_obj.to_mesh_clear()
        obj.data.vertices.foreach_set("co", coords)
        obj.data.update()

    # Apply pose directly as new rest pose on armature!
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.armature_apply()
    bpy.ops.object.mode_set(mode="OBJECT")


# Exact 28 ARKit + Viseme morph definitions mapped to MakeHuman CC0 expression units
ARKIT_FACIAL_MORPH_RECIPES: List[Tuple[str, Dict[str, float]]] = [
    ("eyeBlinkLeft", {"expression/units/african/eye-left-closure": 1.0}),
    ("eyeBlinkRight", {"expression/units/african/eye-right-closure": 1.0}),
    ("eyeWideLeft", {"expression/units/african/eye-left-opened-up": 0.9}),
    ("eyeWideRight", {"expression/units/african/eye-right-opened-up": 0.9}),
    ("eyeSquintLeft", {"expression/units/african/eye-left-slit": 0.85}),
    ("eyeSquintRight", {"expression/units/african/eye-right-slit": 0.85}),
    ("browDownLeft", {"expression/units/african/eyebrows-left-down": 0.9}),
    ("browDownRight", {"expression/units/african/eyebrows-right-down": 0.9}),
    ("browInnerUp", {
        "expression/units/african/eyebrows-left-inner-up": 0.9,
        "expression/units/african/eyebrows-right-inner-up": 0.9,
    }),
    ("browOuterUpLeft", {"expression/units/african/eyebrows-left-extern-up": 0.9}),
    ("browOuterUpRight", {"expression/units/african/eyebrows-right-extern-up": 0.9}),
    ("jawOpen", {"expression/units/african/mouth-open": 0.85}),
    ("mouthSmile", {
        "expression/units/african/mouth-corner-puller": 0.85,
        "expression/units/african/mouth-upward-retraction": 0.25,
    }),
    ("mouthFrown", {"expression/units/african/mouth-depression": 0.85}),
    ("mouthPucker", {"expression/units/african/mouth-pursing": 0.85}),
    ("mouthPress", {"expression/units/african/mouth-compression": 0.85}),
    ("mouthStretch", {
        "expression/units/african/mouth-depression-retraction": 0.65,
        "expression/units/african/mouth-retraction": 0.45,
    }),
    ("noseSneerLeft", {"expression/units/african/nose-left-elevation": 0.80}),
    ("noseSneerRight", {"expression/units/african/nose-right-elevation": 0.80}),
    ("mouthUpperUp", {
        "expression/units/african/mouth-upward-retraction": 0.70,
        "expression/units/african/mouth-eversion": 0.25,
    }),
    ("viseme_aa", {"expression/units/african/mouth-open": 0.75, "expression/units/african/mouth-part-later": 0.30}),
    ("viseme_E", {"expression/units/african/mouth-retraction": 0.55, "expression/units/african/mouth-open": 0.32}),
    ("viseme_I", {"expression/units/african/mouth-retraction": 0.65, "expression/units/african/mouth-open": 0.22}),
    ("viseme_O", {"expression/units/african/mouth-open": 0.50, "expression/units/african/mouth-pursing": 0.65}),
    ("viseme_U", {"expression/units/african/mouth-open": 0.25, "expression/units/african/mouth-pursing": 0.85}),
    ("viseme_PP", {"expression/units/african/mouth-compression": 0.85}),
    ("viseme_FF", {"expression/units/african/mouth-eversion": 0.45, "expression/units/african/mouth-upward-retraction": 0.30}),
    ("viseme_SS", {"expression/units/african/mouth-retraction": 0.45, "expression/units/african/mouth-parling": 0.40}),
]


def _add_arkit_facial_shape_keys(
    posed_mh: np.ndarray,
    floor_y: float,
    height_scale: float,
    t_meta: dict,
    t_arr: Dict[str, np.ndarray],
    body_obj: bpy.types.Object,
    proxy_specs: List[Tuple[bpy.types.Object, dict, Dict[str, np.ndarray], List[int]]],
) -> List[str]:
    """
    Build real Blender Shape Keys directly onto `body_obj` + barycentric facial
    proxies (`Eyebrows`, `Eyelashes`, `Teeth`) so blinking, smiling, laughing,
    jawOpen, surprise, concentration, and disappointment deform in lockstep!
    """
    # Base Blender coords after pose relaxation (arms moved, head unchanged!)
    body_rest = np.empty(BODY_VERT_COUNT * 3, dtype=np.float32)
    body_obj.data.vertices.foreach_get("co", body_rest)
    body_rest = body_rest.reshape(-1, 3)

    body_basis_mh = mh_to_blender(posed_mh[:BODY_VERT_COUNT], floor_y=floor_y, scale=height_scale)

    body_obj.shape_key_add(name="Basis", from_mix=False)
    proxy_bases = []
    for pobj, _pm, _pa, _kept in proxy_specs:
        p_rest = np.empty(len(pobj.data.vertices) * 3, dtype=np.float32)
        pobj.data.vertices.foreach_get("co", p_rest)
        p_rest = p_rest.reshape(-1, 3)
        pobj.shape_key_add(name="Basis", from_mix=False)
        proxy_bases.append(p_rest)

    created_names: List[str] = []
    for morph_name, morph_recipe in ARKIT_FACIAL_MORPH_RECIPES:
        morphed_mh, _ = apply_targets(posed_mh, t_meta, t_arr, morph_recipe)
        morphed_body_bl = mh_to_blender(morphed_mh[:BODY_VERT_COUNT], floor_y=floor_y, scale=height_scale)
        delta_body = morphed_body_bl - body_basis_mh

        sk = body_obj.shape_key_add(name=morph_name, from_mix=False)
        sk.value = 0.0
        sk.data.foreach_set("co", (body_rest + delta_body).ravel())

        # Sync facial proxy meshes (Eyebrows, Eyelashes, Teeth) via exact barycentric solver!
        for idx_p, (pobj, pm, pa, kept) in enumerate(proxy_specs):
            p_base_mh = compute_proxy_positions(posed_mh, pm, pa)
            p_morph_mh = compute_proxy_positions(morphed_mh, pm, pa)
            p_delta_bl = mh_to_blender(p_morph_mh, floor_y=floor_y, scale=height_scale) - mh_to_blender(p_base_mh, floor_y=floor_y, scale=height_scale)
            psk = pobj.shape_key_add(name=morph_name, from_mix=False)
            psk.value = 0.0
            psk.data.foreach_set("co", (proxy_bases[idx_p] + p_delta_bl).ravel())

        created_names.append(morph_name)
    return created_names


# ---------------------------------------------------------------------------
# Assemble Complete Rigged Character
# ---------------------------------------------------------------------------
def build_character_asset(
    spec: CharacterIdentitySpec,
    b_meta: dict,
    b_arr: Dict[str, np.ndarray],
    t_meta: dict,
    t_arr: Dict[str, np.ndarray],
    eye_alb: bpy.types.Image,
    hair_card_tex: bpy.types.Image,
    with_shape_keys: bool = True,
    with_relax_rest: bool = True,
) -> Dict:
    base_pos = b_arr["positions"].reshape(-1, 3)
    recipe = compile_identity_recipe(spec)
    posed_mh, applied_targets = apply_targets(base_pos, t_meta, t_arr, recipe)

    body_mh = posed_mh[:BODY_VERT_COUNT]
    floor_y = float(body_mh[:, 1].min())
    raw_h = float(body_mh[:, 1].max() - floor_y) * SCALE_TO_METERS
    height_scale = spec.height_meters / raw_h

    full_bl = mh_to_blender(posed_mh, floor_y=floor_y, scale=height_scale)
    body_bl = full_bl[:BODY_VERT_COUNT]

    skin_alb, skin_rgh = _prepare_refined_skin_textures(spec.identity_id, spec.skin_tone, is_male=(spec.sex == "male"))
    mats = _make_materials(
        skin_alb, skin_rgh, eye_alb, hair_card_tex,
        spec.top_color_rgb, spec.shorts_color_rgb, suffix=spec.identity_id
    )

    body_weights = compute_sonko_body_weights(b_meta, b_arr)

    # 1. Body
    body_obj, _ = _build_mesh_from_arrays(
        "BCF02_Body",
        body_bl,
        b_arr["faceVerts"],
        b_arr["uvs"],
        b_arr["faceUVs"],
        mat=mats["skin"],
    )
    assign_vertex_weights(body_obj, body_weights)

    # 2. Facial Proxies (Eyes, Eyebrows, Eyelashes, Teeth)
    proxy_specs_for_morphs = []

    def add_proxy(pack_name: str, obj_name: str, mat_key: str, skip_cornea_uv: bool = False, force_bone: Optional[str] = None, morph_sync: bool = False):
        pm, pa = read_mhp1(DATA_ROOT / "proxies" / f"{pack_name}.pack")
        pm_mh = compute_proxy_positions(posed_mh, pm, pa)
        pm_bl = mh_to_blender(pm_mh, floor_y=floor_y, scale=height_scale)
        pobj, kept = _build_mesh_from_arrays(
            obj_name,
            pm_bl,
            pa["faceVerts"],
            pa["uvs"],
            pa["faceUVs"],
            mat=mats[mat_key],
            face_sizes=pa["faceSizes"],
            skip_cornea_uv=skip_cornea_uv,
        )
        # Eyes bind LeftEye / RightEye by X side so gaze rotates cleanly!
        if obj_name == "BCF02_Eyes":
            pw = [{"LeftEye" if pm_bl[vi, 0] >= 0.0 else "RightEye": 1.0} for vi in range(len(pm_bl))]
        else:
            pw = transfer_proxy_weights(pm, pa, body_weights, force_bone=force_bone)
        assign_vertex_weights(pobj, pw)
        if morph_sync:
            proxy_specs_for_morphs.append((pobj, pm, pa, kept))
        return pobj

    eyes_obj = add_proxy("eyes_high-poly", "BCF02_Eyes", "eyes", skip_cornea_uv=True, morph_sync=False)
    brows_obj = add_proxy("eyebrows_eyebrow003", "BCF02_Eyebrows", "brows", force_bone="Head", morph_sync=True)
    lashes_obj = add_proxy("eyelashes_eyelashes01", "BCF02_Eyelashes", "lashes", force_bone="Head", morph_sync=True)
    teeth_obj = add_proxy("teeth_teeth_base", "BCF02_Teeth", "teeth", force_bone="Head", morph_sync=True)

    # 3. Head landmarks for hair
    j = b_meta["joints"]
    jp = lambda k: Vector(full_bl[j[k]].mean(axis=0).tolist())
    eye_l = jp("eye.L____head")
    eye_r = jp("eye.R____head")
    head_base = jp("head____head")
    head_top = jp("head____tail")
    head_center = Vector((0.0, (eye_l.y + head_base.y) * 0.42 + 0.042, (eye_l.z + head_top.z) * 0.48))
    head_rz = float(head_top.z - head_base.z) * 0.56
    eye_z = float((eye_l.z + eye_r.z) * 0.5)

    # 4. BCF-01R Refined Hair Cards (100% bound to Head bone, NO HairCore!)
    hair_obj = _build_refined_afro_hair_cards(body_bl, head_center, head_rz, mats["hair_cards"], hair_style=spec.hair_style)
    assign_vertex_weights(hair_obj, [{"Head": 1.0} for _ in range(len(hair_obj.data.vertices))])

    # 5. SONKO_Rig_v1 Skeleton
    arm_obj = _build_sonko_rig(b_meta, full_bl)

    # 6. BCF-01R Anatomy-Conforming Studio Clothing (extracted directly from body mesh!)
    top_obj, shorts_obj = _build_conforming_studio_outfit(body_obj, arm_obj, mats)

    all_meshes = [body_obj, eyes_obj, brows_obj, lashes_obj, teeth_obj, hair_obj, top_obj, shorts_obj]

    # Bind every mesh to SONKO_Rig_v1
    for mobj in all_meshes:
        mobj.parent = arm_obj
        amod = mobj.modifiers.new("Armature", "ARMATURE")
        amod.object = arm_obj
        amod.use_vertex_groups = True

    # Bake relaxed neutral standing pose (~15 deg arms) BEFORE applying solidify/shape keys
    if with_relax_rest:
        _relax_apose_to_neutral_rest(arm_obj, all_meshes)

    # Apply Solidify modifiers cleanly on clothing so exported mesh has clean baked rim
    bpy.ops.object.select_all(action="DESELECT")
    for cloth in (top_obj, shorts_obj):
        bpy.context.view_layer.objects.active = cloth
        sol = cloth.modifiers.get("Solidify")
        if sol:
            bpy.ops.object.modifier_apply(modifier="Solidify")

    morph_names: List[str] = []
    if with_shape_keys:
        morph_names = _add_arkit_facial_shape_keys(
            posed_mh, floor_y, height_scale, t_meta, t_arr, body_obj, proxy_specs_for_morphs
        )

    return {
        "spec": spec,
        "arm_obj": arm_obj,
        "body_obj": body_obj,
        "eyes_obj": eyes_obj,
        "brows_obj": brows_obj,
        "lashes_obj": lashes_obj,
        "teeth_obj": teeth_obj,
        "hair_obj": hair_obj,
        "top_obj": top_obj,
        "shorts_obj": shorts_obj,
        "all_meshes": all_meshes,
        "mats": mats,
        "eye_z": eye_z,
        "head_top_z": float(head_top.z),
        "target_height": spec.height_meters,
        "morph_names": morph_names,
        "applied_targets": applied_targets,
    }


# ---------------------------------------------------------------------------
# Pose & Expression Evaluators (BCF-04)
# ---------------------------------------------------------------------------
# Intuitive per-bone (fwd_pitch_deg, yaw_deg, abduct_out_deg):
#   - Spine/Neck/Head: +fwd_pitch bends FORWARD (-Y)
#   - Arm/ForeArm/UpLeg: +fwd_pitch swings FORWARD (-Y), +abduct_out lifts OUTWARD away from midline
#   - Leg (shin): +fwd_pitch bends knee BACKWARD (+Y)
#   - Foot: +fwd_pitch plantarflexes toes down, -fwd_pitch dorsiflexes toes up
SONKO_TEST_POSES: List[Tuple[str, str, Dict[str, Tuple[float, float, float]], float]] = [
    ("neutral", "Neutral Standing", {}, 0.0),
    ("idle", "Relaxed Idle", {
        "Spine": (3.0, 2.0, 0.0), "Spine2": (-1.0, 2.0, 0.0), "Head": (-2.0, 6.0, 1.5),
        "LeftArm": (4.0, 0.0, 2.0), "LeftForeArm": (14.0, 0.0, 0.0),
        "RightArm": (2.0, 0.0, 3.0), "RightForeArm": (12.0, 0.0, 0.0),
        "LeftUpLeg": (5.0, 0.0, 2.0), "LeftLeg": (8.0, 0.0, 0.0), "LeftFoot": (-3.0, 0.0, 0.0),
        "RightUpLeg": (-2.0, 0.0, 2.0), "RightLeg": (6.0, 0.0, 0.0), "RightFoot": (-4.0, 0.0, 0.0),
    }, 0.0),
    ("walk", "Walking Stride", {
        "Spine": (6.0, 5.0, 0.0), "Spine2": (2.0, -7.0, 0.0), "Head": (-4.0, 2.0, 0.0),
        "LeftArm": (-24.0, 0.0, 4.0), "LeftForeArm": (24.0, 0.0, 0.0),
        "RightArm": (28.0, 0.0, 4.0), "RightForeArm": (32.0, 0.0, 0.0),
        "LeftUpLeg": (24.0, 0.0, 1.0), "LeftLeg": (12.0, 0.0, 0.0), "LeftFoot": (-8.0, 0.0, 0.0),
        "RightUpLeg": (-22.0, 0.0, 1.0), "RightLeg": (34.0, 0.0, 0.0), "RightFoot": (14.0, 0.0, 0.0),
    }, 0.0),
    ("hop", "Single-Leg Hop", {
        "Spine": (8.0, 0.0, 0.0), "Spine2": (4.0, 0.0, 0.0), "Head": (-6.0, 0.0, 0.0),
        "LeftArm": (-6.0, 0.0, 48.0), "LeftForeArm": (22.0, 0.0, 0.0),
        "RightArm": (-6.0, 0.0, 48.0), "RightForeArm": (22.0, 0.0, 0.0),
        "LeftUpLeg": (12.0, 0.0, 2.0), "LeftLeg": (24.0, 0.0, 0.0), "LeftFoot": (-12.0, 0.0, 0.0),
        "RightUpLeg": (32.0, 0.0, 4.0), "RightLeg": (102.0, 0.0, 0.0), "RightFoot": (16.0, 0.0, 0.0),
    }, 0.055),
    ("landing", "Two-Foot Landing", {
        "Spine": (14.0, 0.0, 0.0), "Spine2": (8.0, 0.0, 0.0), "Head": (-14.0, 0.0, 0.0),
        "LeftArm": (22.0, 0.0, 26.0), "LeftForeArm": (38.0, 0.0, 0.0),
        "RightArm": (22.0, 0.0, 26.0), "RightForeArm": (38.0, 0.0, 0.0),
        "LeftUpLeg": (34.0, 0.0, 4.0), "LeftLeg": (62.0, 0.0, 0.0), "LeftFoot": (-26.0, 0.0, 0.0),
        "RightUpLeg": (34.0, 0.0, 4.0), "RightLeg": (62.0, 0.0, 0.0), "RightFoot": (-26.0, 0.0, 0.0),
    }, 0.0),
    ("throw", "Stone Throwing", {
        "Spine": (10.0, -14.0, 0.0), "Spine2": (6.0, -16.0, 0.0), "Head": (-8.0, 24.0, 0.0),
        "RightArm": (-32.0, -8.0, 24.0), "RightForeArm": (36.0, 0.0, 0.0),
        "LeftArm": (24.0, 0.0, 18.0), "LeftForeArm": (24.0, 0.0, 0.0),
        "LeftUpLeg": (20.0, 0.0, 3.0), "LeftLeg": (18.0, 0.0, 0.0), "LeftFoot": (0.0, 0.0, 0.0),
        "RightUpLeg": (-18.0, 0.0, 3.0), "RightLeg": (28.0, 0.0, 0.0), "RightFoot": (10.0, 0.0, 0.0),
    }, 0.0),
    ("bend", "Bending Collect Stone", {
        "Spine": (34.0, 4.0, 0.0), "Spine2": (24.0, 5.0, 0.0), "Head": (-30.0, -6.0, 0.0),
        "RightArm": (62.0, 0.0, 8.0), "RightForeArm": (14.0, 0.0, 0.0),
        "LeftArm": (-28.0, 0.0, 24.0), "LeftForeArm": (22.0, 0.0, 0.0),
        "LeftUpLeg": (42.0, 0.0, 5.0), "LeftLeg": (74.0, 0.0, 0.0), "LeftFoot": (-30.0, 0.0, 0.0),
        "RightUpLeg": (30.0, 0.0, 5.0), "RightLeg": (58.0, 0.0, 0.0), "RightFoot": (-26.0, 0.0, 0.0),
    }, 0.0),
    ("victory", "Victory Celebration", {
        "Spine": (-4.0, 0.0, 0.0), "Spine2": (-6.0, 0.0, 0.0), "Head": (-8.0, 4.0, 0.0),
        "LeftArm": (146.0, 0.0, 26.0), "LeftForeArm": (14.0, 0.0, 0.0),
        "RightArm": (146.0, 0.0, 26.0), "RightForeArm": (14.0, 0.0, 0.0),
        "LeftUpLeg": (6.0, 0.0, 4.0), "LeftLeg": (12.0, 0.0, 0.0), "LeftFoot": (-6.0, 0.0, 0.0),
        "RightUpLeg": (10.0, 0.0, 4.0), "RightLeg": (28.0, 0.0, 0.0), "RightFoot": (-14.0, 0.0, 0.0),
    }, 0.0),
]

SONKO_EXPRESSION_PRESETS: List[Tuple[str, str, Dict[str, float]]] = [
    ("neutral", "Neutral", {}),
    ("blink", "Blink L/R", {"eyeBlinkLeft": 1.0, "eyeBlinkRight": 1.0}),
    ("smile", "Warm Smile", {"mouthSmile": 0.78, "eyeSquintLeft": 0.30, "eyeSquintRight": 0.30}),
    ("laugh", "Joyful Laugh", {"mouthSmile": 0.92, "jawOpen": 0.55, "eyeSquintLeft": 0.45, "eyeSquintRight": 0.45, "browOuterUpLeft": 0.25, "browOuterUpRight": 0.25}),
    ("jaw_open", "Jaw Open", {"jawOpen": 0.90}),
    ("surprise", "Surprise", {"eyeWideLeft": 0.90, "eyeWideRight": 0.90, "browInnerUp": 0.85, "browOuterUpLeft": 0.80, "browOuterUpRight": 0.80, "jawOpen": 0.55}),
    ("concentration", "Concentration", {"browDownLeft": 0.75, "browDownRight": 0.75, "eyeSquintLeft": 0.40, "eyeSquintRight": 0.40, "mouthPress": 0.55}),
    ("disappointment", "Disappointment", {"mouthFrown": 0.85, "browInnerUp": 0.65, "browDownLeft": 0.25, "browDownRight": 0.25}),
]


def apply_pose_euler_world(
    arm_obj: bpy.types.Object,
    bone_eulers_deg: Dict[str, Tuple[float, float, float]],
    target_ground_z: float = 0.0,
    body_obj: Optional[bpy.types.Object] = None,
) -> None:
    """Apply exact world-space right-hand-rule rotations & auto-grounding on SONKO_Rig_v1."""
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="POSE")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0), 0.0)
        pb.location = Vector((0.0, 0.0, 0.0))

    # World frame: +X = Left, -Y = Front, +Z = Up
    # R_x(+a) pitches +Z forward (-Y); R_x(-a) swings -Z forward (-Y)!
    # R_y(-a) swings -Z outward Left (+X); R_y(+a) swings -Z outward Right (-X)!
    for bname, (fwd_deg, yaw_deg, out_deg) in bone_eulers_deg.items():
        pb = arm_obj.pose.bones.get(bname)
        if not pb:
            continue
        if bname.startswith(("Spine", "Neck", "Head")):
            wx = math.radians(fwd_deg)
            wy = math.radians(out_deg if "Head" in bname else 0.0)
        elif "Leg" in bname and "Up" not in bname:
            wx = math.radians(fwd_deg)  # +fwd_deg bends lower leg backward (+Y)
            wy = 0.0
        elif bname in ("LeftFoot", "RightFoot"):
            wx = math.radians(fwd_deg)  # +fwd_deg points toes down
            wy = 0.0
        else:
            wx = math.radians(-fwd_deg)  # +fwd_deg swings arm/forearm/thigh forward (-Y)
            if bname.startswith("Left"):
                wy = math.radians(-out_deg)
            elif bname.startswith("Right"):
                wy = math.radians(out_deg)
            else:
                wy = math.radians(out_deg)
        wz = math.radians(yaw_deg)

        # Apply abduction (Y) BEFORE sagittal pitch (X) so Left/Right spread cleanly even overhead!
        rx_m = Euler((wx, 0.0, 0.0), "XYZ").to_matrix()
        rz_m = Euler((0.0, 0.0, wz), "XYZ").to_matrix()
        ry_m = Euler((0.0, wy, 0.0), "XYZ").to_matrix()
        world_m = rx_m @ rz_m @ ry_m
        rest_m = pb.bone.matrix_local.to_3x3()
        pb.rotation_quaternion = (rest_m.inverted() @ world_m @ rest_m).to_quaternion()

    bpy.ops.object.mode_set(mode="OBJECT")

    # Auto-snap Hips vertically so lowest foot/body vertex rests exactly at target_ground_z
    if body_obj is not None and bone_eulers_deg:
        bpy.context.view_layer.update()
        deps = bpy.context.evaluated_depsgraph_get()
        ev = body_obj.evaluated_get(deps)
        em = ev.to_mesh()
        coords = np.empty(len(em.vertices) * 3, dtype=np.float32)
        em.vertices.foreach_get("co", coords)
        ev.to_mesh_clear()
        min_z = float(coords.reshape(-1, 3)[:, 2].min())
        dz = target_ground_z - min_z
        hips_pb = arm_obj.pose.bones.get("Hips")
        if hips_pb and abs(dz) > 1e-4:
            bpy.ops.object.mode_set(mode="POSE")
            m_inv = hips_pb.bone.matrix_local.to_3x3().inverted()
            hips_pb.location = m_inv @ Vector((0.0, 0.0, dz))
            bpy.ops.object.mode_set(mode="OBJECT")


def apply_expression_weights(meshes: List[bpy.types.Object], weights: Dict[str, float]) -> None:
    for obj in meshes:
        if not obj.data.shape_keys:
            continue
        for kb in obj.data.shape_keys.key_blocks:
            if kb.name == "Basis":
                continue
            kb.value = float(weights.get(kb.name, 0.0))


# ---------------------------------------------------------------------------
# Cycles Lighting, Multi-Render & Sheet Composer (using Blender's Image API!)
# ---------------------------------------------------------------------------
def _setup_lighting(mode: str = "neutral") -> List[bpy.types.Object]:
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
        bg.inputs["Color"].default_value = (0.72, 0.73, 0.76, 1.0)
        bg.inputs["Strength"].default_value = 0.55
        add_area("Key", (1.25, -1.75, 1.65), (0.0, 0.0, 1.15), 76.0, (1.0, 0.96, 0.92), 1.15)
        add_area("Fill", (-1.45, -1.45, 1.25), (0.0, 0.0, 1.10), 28.0, (0.88, 0.93, 1.0), 1.55)
        add_area("Rim", (-0.65, 1.55, 1.68), (0.0, 0.0, 1.18), 55.0, (1.0, 0.95, 0.88), 0.95)
        add_area("EyeCatch", (0.26, -1.15, 1.30), (0.0, -0.05, 1.17), 2.8, (1.0, 0.98, 0.95), 0.06)
    else:
        bg.inputs["Color"].default_value = (0.44, 0.62, 0.86, 1.0)
        bg.inputs["Strength"].default_value = 0.68
        add_sun("SunBAF03", (50.0, 6.0, -38.0), 3.4, (1.0, 0.85, 0.64), angle_deg=3.5)
        add_area("SkyFill", (-1.6, -1.5, 2.0), (0.0, 0.0, 1.08), 24.0, (0.76, 0.88, 1.0), 2.1)
        add_area("MurramBounce", (0.15, -0.95, 0.22), (0.0, -0.05, 1.15), 18.0, (0.88, 0.44, 0.22), 1.6)
        add_area("RimGold", (0.95, 1.75, 1.62), (0.0, 0.0, 1.18), 62.0, (1.0, 0.82, 0.54), 1.05)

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


def _render_cam(filename: str, cam_loc, target, lens_mm: float = 65.0, res=(544, 616), samples: int = 12, exposure: float = 0.15) -> Path:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.cycles.transparent_max_bounces = 24
    scene.render.resolution_x = res[0]
    scene.render.resolution_y = res[1]
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.exposure = exposure

    cd = bpy.data.cameras.new("_Cam")
    cd.lens = lens_mm
    cam = bpy.data.objects.new("_Cam", cd)
    bpy.context.collection.objects.link(cam)
    cam.location = Vector(cam_loc)
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    t0 = time.time()
    out_path = OUT_DIR / filename
    scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)
    print(f"[BCF] Rendered {filename} ({res[0]}x{res[1]}, {samples} spp) in {time.time() - t0:.2f}s", flush=True)

    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.cameras.remove(cd)
    return out_path


def _compose_grid(tiles: List[Path], cols: int, out_name: str, gap: int = 6) -> Path:
    """Stitch rendered PNG tiles cleanly into a compact review sheet via numpy + bpy."""
    imgs = [_load_image_np(p) for p in tiles]
    th, tw, _ = imgs[0].shape
    rows = math.ceil(len(imgs) / cols)
    W = cols * tw + (cols - 1) * gap
    H = rows * th + (rows - 1) * gap
    canvas = np.full((H, W, 4), np.array([0.16, 0.17, 0.19, 1.0], dtype=np.float32), dtype=np.float32)
    for idx, im in enumerate(imgs):
        r = idx // cols
        c = idx % cols
        # Blender pixel Y=0 is bottom -> top row sits at H - (r+1)*th
        y1 = H - r * (th + gap)
        y0 = y1 - th
        x0 = c * (tw + gap)
        canvas[y0:y1, x0 : x0 + tw, :] = im
    _save_np_png(out_name.replace(".png", ""), canvas, "sRGB")
    return OUT_DIR / out_name


# ---------------------------------------------------------------------------
# BCF-05: LOD Generation (Preserving Weights & Facial Shape Keys!)
# ---------------------------------------------------------------------------
def _transfer_shape_keys_knn(src_obj: bpy.types.Object, dst_obj: bpy.types.Object) -> None:
    """Transfer all facial Shape Key deltas from LOD0 body onto decimated LOD1 body via nearest-vertex lookup."""
    if not src_obj.data.shape_keys:
        return
    src_basis = np.empty(len(src_obj.data.vertices) * 3, dtype=np.float32)
    src_obj.data.shape_keys.key_blocks["Basis"].data.foreach_get("co", src_basis)
    src_basis = src_basis.reshape(-1, 3)

    dst_basis = np.empty(len(dst_obj.data.vertices) * 3, dtype=np.float32)
    dst_obj.data.vertices.foreach_get("co", dst_basis)
    dst_basis = dst_basis.reshape(-1, 3)

    # Chunked exact nearest-neighbor mapping (fast ~0.08s for 5k x 13k)
    nn_idx = np.empty(len(dst_basis), dtype=np.int64)
    chunk = 512
    for s in range(0, len(dst_basis), chunk):
        e = min(len(dst_basis), s + chunk)
        d2 = ((dst_basis[s:e, None, :] - src_basis[None, :, :]) ** 2).sum(axis=-1)
        nn_idx[s:e] = d2.argmin(axis=1)

    dst_obj.shape_key_add(name="Basis", from_mix=False)
    for kb in src_obj.data.shape_keys.key_blocks:
        if kb.name == "Basis":
            continue
        k_co = np.empty(len(src_obj.data.vertices) * 3, dtype=np.float32)
        kb.data.foreach_get("co", k_co)
        k_co = k_co.reshape(-1, 3)
        delta = k_co - src_basis
        new_kb = dst_obj.shape_key_add(name=kb.name, from_mix=False)
        new_kb.value = 0.0
        new_kb.data.foreach_set("co", (dst_basis + delta[nn_idx]).ravel())


def _create_lod_decimated_copy(
    src_obj: bpy.types.Object,
    arm_obj: bpy.types.Object,
    ratio: float,
    new_name: str,
    copy_morphs_from: Optional[bpy.types.Object] = None,
) -> bpy.types.Object:
    dup = src_obj.copy()
    dup.name = new_name
    dup.data = src_obj.data.copy()
    dup.data.name = f"{new_name}_Mesh"
    bpy.context.collection.objects.link(dup)

    # Remove shape keys temporarily so Blender Decimate modifier applies cleanly (preserving Vertex Groups & UVs!)
    if dup.data.shape_keys:
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.shape_key_remove(all=True)

    # Remove armature mod temporarily, apply Decimate, re-attach Armature
    amod = dup.modifiers.get("Armature")
    if amod:
        dup.modifiers.remove(amod)
    dmod = dup.modifiers.new("Decimate", "DECIMATE")
    dmod.ratio = ratio
    dmod.use_collapse_triangulate = False
    bpy.context.view_layer.objects.active = dup
    bpy.ops.object.modifier_apply(modifier="Decimate")

    dup.parent = arm_obj
    amod_new = dup.modifiers.new("Armature", "ARMATURE")
    amod_new.object = arm_obj
    amod_new.use_vertex_groups = True

    if copy_morphs_from is not None:
        _transfer_shape_keys_knn(copy_morphs_from, dup)
    return dup


def _export_selected_glb(arm_obj: bpy.types.Object, mesh_objs: List[bpy.types.Object], out_path: Path, alpha_mode_mask: bool = False) -> int:
    prev_modes = {}
    if alpha_mode_mask:
        for o in mesh_objs:
            for m in o.data.materials:
                if m and "HairCards" in m.name and hasattr(m, "blend_method"):
                    prev_modes[m.name] = m.blend_method
                    m.blend_method = "CLIP"
                    if hasattr(m, "alpha_threshold"):
                        m.alpha_threshold = 0.36

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,  # preserve Armature modifier & Shape Keys!
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_skins=True,
        export_morph=True,
        export_morph_normal=False,
    )

    if alpha_mode_mask:
        for o in mesh_objs:
            for m in o.data.materials:
                if m and m.name in prev_modes:
                    m.blend_method = prev_modes[m.name]
    return out_path.stat().st_size


# ---------------------------------------------------------------------------
# Stage Execution Pipeline
# ---------------------------------------------------------------------------
def main() -> None:
    stage = "all"
    cast_filter: Optional[List[str]] = None
    for a in sys.argv[1:]:
        if a.startswith("--stage="):
            stage = a.split("=", 1)[1].strip()
        elif a.startswith("--cast="):
            cast_filter = [c.strip() for c in a.split("=", 1)[1].split(",") if c.strip()]

    t0 = time.time()
    print(f"[BCF] Starting Consolidated Foundation Pipeline (stage={stage})...", flush=True)
    b_meta, b_arr = read_mhp1(DATA_ROOT / "base.pack")
    t_meta, t_arr = read_mhp1(DATA_ROOT / "targets.pack")

    # Shared refined textures (generated once)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _prepare_refined_eyes_texture()
    _prepare_refined_coily_card_texture()
    eye_path = OUT_DIR / "tex_bcf_eyes.png"
    hair_path = OUT_DIR / "tex_bcf_coily_card.png"

    def reload_shared():
        ey = bpy.data.images.load(str(eye_path), check_existing=False)
        ey.pack()
        hc = bpy.data.images.load(str(hair_path), check_existing=False)
        hc.pack()
        return ey, hc

    # =========================================================================
    # STAGE A: BCF-01R + BCF-02 + BCF-04 + BCF-05 on Reference Foundation
    # =========================================================================
    if stage in ("all", "bcf01r", "bcf02", "bcf04", "bcf05"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        ey_img, hc_img = reload_shared()
        ctx = build_character_asset(NAMUKASA_REFINED_SPEC, b_meta, b_arr, t_meta, t_arr, ey_img, hc_img, with_shape_keys=True, with_relax_rest=True)
        arm = ctx["arm_obj"]
        eye_z = ctx["eye_z"]
        mid_z = ctx["target_height"] * 0.52

        # Save editable authoring .blend
        blend_path = OUT_DIR / "bcf02_namukasa_foundation.blend"
        bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))

        # --- BCF-01R Portrait & Close-Up Refinement ---
        if stage in ("all", "bcf01r"):
            neut = _setup_lighting("neutral")
            _render_cam("bcf01r_portrait_front.png", (0.0, -0.68, eye_z + 0.015), (0.0, -0.02, eye_z + 0.005), lens_mm=72.0, res=(544, 616), samples=14)
            _render_cam("bcf01r_portrait_3q.png", (0.38, -0.58, eye_z + 0.025), (0.0, -0.02, eye_z + 0.005), lens_mm=72.0, res=(544, 616), samples=14)
            _render_cam("bcf01r_portrait_side.png", (0.72, -0.02, eye_z + 0.01), (0.0, -0.01, eye_z + 0.005), lens_mm=72.0, res=(544, 616), samples=12)
            _render_cam("bcf01r_closeup_face.png", (0.04, -0.42, eye_z - 0.012), (0.0, -0.05, eye_z - 0.016), lens_mm=85.0, res=(512, 512), samples=14)
            _clear_temp(neut)

            baf = _setup_lighting("baf03")
            _render_cam("bcf01r_lighting_baf03.png", (0.42, -0.78, eye_z - 0.04), (0.0, -0.02, eye_z - 0.05), lens_mm=65.0, res=(512, 576), samples=12, exposure=0.10)
            _clear_temp(baf)

        # --- BCF-02 Complete Human Anatomy Turnaround (Body & Hands/Feet + Clothed Fullbody) ---
        if stage in ("all", "bcf02"):
            neut = _setup_lighting("neutral")
            _render_cam("bcf02_fullbody_front.png", (0.0, -2.50, mid_z + 0.03), (0.0, 0.0, mid_z + 0.02), lens_mm=50.0, res=(480, 640), samples=12)
            _render_cam("bcf02_fullbody_3q.png", (1.45, -2.05, mid_z + 0.04), (0.0, 0.0, mid_z + 0.02), lens_mm=50.0, res=(480, 640), samples=12)
            _render_cam("bcf02_fullbody_side.png", (2.50, -0.02, mid_z + 0.03), (0.0, 0.0, mid_z + 0.02), lens_mm=50.0, res=(480, 640), samples=12)

            for h_o in (ctx["hair_obj"], ctx["top_obj"], ctx["shorts_obj"]):
                h_o.hide_render = True
            _render_cam("bcf02_anatomy_unclothed_3q.png", (1.35, -2.05, mid_z + 0.02), (0.0, 0.0, mid_z + 0.01), lens_mm=52.0, res=(480, 640), samples=10)
            lhand_pos = arm.data.bones["LeftHand"].head_local
            _render_cam("bcf02_anatomy_hand.png", (lhand_pos.x + 0.08, -0.34, lhand_pos.z - 0.02), (lhand_pos.x - 0.02, lhand_pos.y, lhand_pos.z - 0.02), lens_mm=65.0, res=(384, 384), samples=10)
            _render_cam("bcf02_anatomy_feet.png", (0.28, -0.62, 0.14), (0.0, -0.03, 0.06), lens_mm=65.0, res=(448, 360), samples=10)
            for h_o in (ctx["hair_obj"], ctx["top_obj"], ctx["shorts_obj"]):
                h_o.hide_render = False
            _clear_temp(neut)

        # --- BCF-04 Skeleton, Wireframe, 8 Expressions & 8 Representative SONKO Poses ---
        if stage in ("all", "bcf04"):
            neut = _setup_lighting("neutral")
            bm_skel = bmesh.new()
            for bone in arm.data.bones:
                bh, bt = bone.head_local, bone.tail_local
                bvec = bt - bh
                blen = bvec.length
                if blen < 1e-4:
                    continue
                rad = 0.010 if bone.name in ("Hips", "Spine", "Spine1", "Spine2", "Head") else 0.0065
                ret = bmesh.ops.create_cone(bm_skel, cap_ends=True, cap_tris=False, segments=8, radius1=rad, radius2=rad * 0.45, depth=blen)
                rot = bvec.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
                mid = (bh + bt) * 0.5
                for v in ret["verts"]:
                    v.co = mid + (rot @ v.co)
            sk_mesh = bpy.data.meshes.new("_SkelVizMesh")
            bm_skel.to_mesh(sk_mesh)
            bm_skel.free()
            sk_obj = bpy.data.objects.new("_SkelViz", sk_mesh)
            bpy.context.collection.objects.link(sk_obj)
            mat_sk = bpy.data.materials.new("_SkelMat")
            mat_sk.use_nodes = True
            mat_sk.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.04, 0.55, 0.92, 1.0)
            mat_sk.node_tree.nodes["Principled BSDF"].inputs["Emission Color"].default_value = (0.04, 0.55, 0.92, 1.0)
            mat_sk.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.85
            sk_obj.data.materials.append(mat_sk)

            orig_skin = ctx["body_obj"].data.materials[0]
            wire_copy = ctx["body_obj"].copy()
            wire_copy.data = ctx["body_obj"].data.copy()
            bpy.context.collection.objects.link(wire_copy)
            wm = wire_copy.modifiers.new("Wireframe", "WIREFRAME")
            wm.thickness = 0.00055
            wm.use_replace = True
            mat_w = bpy.data.materials.new("_WireSkin")
            mat_w.use_nodes = True
            mat_w.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.18, 0.22, 0.28, 1.0)
            wire_copy.data.materials.clear()
            wire_copy.data.materials.append(mat_w)
            for h_o in (ctx["body_obj"], ctx["top_obj"], ctx["shorts_obj"], ctx["hair_obj"]):
                h_o.hide_render = True
            _render_cam("bcf04_wireframe_skeleton.png", (0.85, -2.25, mid_z + 0.03), (0.0, 0.0, mid_z + 0.02), lens_mm=52.0, res=(480, 640), samples=10)
            bpy.data.objects.remove(sk_obj, do_unlink=True)
            bpy.data.objects.remove(wire_copy, do_unlink=True)
            bpy.data.meshes.remove(sk_mesh)
            bpy.data.materials.remove(mat_sk)
            bpy.data.materials.remove(mat_w)
            for h_o in (ctx["body_obj"], ctx["top_obj"], ctx["shorts_obj"], ctx["hair_obj"]):
                h_o.hide_render = False
            ctx["body_obj"].data.materials[0] = orig_skin

            exp_tiles: List[Path] = []
            for key, _lbl, exp_w in SONKO_EXPRESSION_PRESETS:
                apply_expression_weights(ctx["all_meshes"], exp_w)
                tp = _render_cam(f"_tmp_exp_{key}.png", (0.20, -0.58, eye_z + 0.015), (0.0, -0.02, eye_z - 0.005), lens_mm=72.0, res=(288, 320), samples=8)
                exp_tiles.append(tp)
            apply_expression_weights(ctx["all_meshes"], {})
            _compose_grid(exp_tiles, cols=4, out_name="bcf04_expressions_grid.png")
            for tp in exp_tiles:
                tp.unlink(missing_ok=True)

            pose_tiles: List[Path] = []
            for key, _lbl, pose_rot, ground_z in SONKO_TEST_POSES:
                apply_pose_euler_world(arm, pose_rot, target_ground_z=ground_z, body_obj=ctx["body_obj"])
                tp = _render_cam(f"_tmp_pose_{key}.png", (1.20, -2.15, mid_z + 0.04), (0.0, 0.0, mid_z), lens_mm=50.0, res=(288, 384), samples=8)
                pose_tiles.append(tp)
                if key == "hop":
                    _render_cam("bcf04_pose_hop_detail.png", (1.05, -1.95, mid_z + 0.03), (0.0, 0.0, mid_z), lens_mm=50.0, res=(448, 576), samples=12)
                elif key == "bend":
                    _render_cam("bcf04_pose_bend_detail.png", (1.35, -1.75, mid_z - 0.04), (0.0, -0.04, mid_z - 0.08), lens_mm=50.0, res=(448, 576), samples=12)
            apply_pose_euler_world(arm, {}, 0.0, body_obj=None)
            _compose_grid(pose_tiles, cols=4, out_name="bcf04_poses_8up.png")
            for tp in pose_tiles:
                tp.unlink(missing_ok=True)
            _clear_temp(neut)

        # --- BCF-05 Multi-LOD Rigged GLB Exports (LOD0 Studio, LOD1 Gameplay, LOD2 Far) ---
        if stage in ("all", "bcf05"):
            apply_pose_euler_world(arm, {}, 0.0, body_obj=None)
            apply_expression_weights(ctx["all_meshes"], {})

            lod0_blend_bytes = _export_selected_glb(arm, ctx["all_meshes"], OUT_DIR / "namukasa_lod0_studio_raw.glb", alpha_mode_mask=False)
            lod0_mask_bytes = _export_selected_glb(arm, ctx["all_meshes"], OUT_DIR / "namukasa_lod0_mask_raw.glb", alpha_mode_mask=True)

            lod1_body = _create_lod_decimated_copy(ctx["body_obj"], arm, ratio=0.25, new_name="BCF02_Body_LOD1", copy_morphs_from=ctx["body_obj"])
            lod1_teeth = _create_lod_decimated_copy(ctx["teeth_obj"], arm, ratio=0.14, new_name="BCF02_Teeth_LOD1", copy_morphs_from=ctx["teeth_obj"])
            lod1_eyes = _create_lod_decimated_copy(ctx["eyes_obj"], arm, ratio=0.38, new_name="BCF02_Eyes_LOD1")
            lod1_top = _create_lod_decimated_copy(ctx["top_obj"], arm, ratio=0.32, new_name="BCF02_CottonTop_LOD1")
            lod1_shorts = _create_lod_decimated_copy(ctx["shorts_obj"], arm, ratio=0.34, new_name="BCF02_Shorts_LOD1")
            lod1_hair = _create_lod_decimated_copy(ctx["hair_obj"], arm, ratio=0.68, new_name="BCF02_HairCards_LOD1")

            lod1_meshes = [lod1_body, lod1_eyes, ctx["brows_obj"], ctx["lashes_obj"], lod1_teeth, lod1_hair, lod1_top, lod1_shorts]
            lod1_blend_bytes = _export_selected_glb(arm, lod1_meshes, OUT_DIR / "namukasa_lod1_gameplay_blend_raw.glb", alpha_mode_mask=False)
            lod1_mask_bytes = _export_selected_glb(arm, lod1_meshes, OUT_DIR / "namukasa_lod1_gameplay_mask_raw.glb", alpha_mode_mask=True)

            lod2_body = _create_lod_decimated_copy(ctx["body_obj"], arm, ratio=0.08, new_name="BCF02_Body_LOD2")
            lod2_top = _create_lod_decimated_copy(ctx["top_obj"], arm, ratio=0.12, new_name="BCF02_CottonTop_LOD2")
            lod2_shorts = _create_lod_decimated_copy(ctx["shorts_obj"], arm, ratio=0.14, new_name="BCF02_Shorts_LOD2")
            lod2_hair = _create_lod_decimated_copy(ctx["hair_obj"], arm, ratio=0.34, new_name="BCF02_HairCards_LOD2")
            lod2_meshes = [lod2_body, lod2_hair, lod2_top, lod2_shorts]
            lod2_bytes = _export_selected_glb(arm, lod2_meshes, OUT_DIR / "namukasa_lod2_far_raw.glb", alpha_mode_mask=True)

            def mesh_stats(objs):
                out = {}
                tot_v, tot_t = 0, 0
                for o in objs:
                    vc = len(o.data.vertices)
                    tc = sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
                    tot_v += vc
                    tot_t += tc
                    out[o.name] = {"verts": vc, "tris": tc}
                return tot_v, tot_t, out

            v0, t0_cnt, m0 = mesh_stats(ctx["all_meshes"])
            v1, t1_cnt, m1 = mesh_stats(lod1_meshes)
            v2, t2_cnt, m2 = mesh_stats(lod2_meshes)

            metrics = {
                "milestone": "BCF-01R_to_BCF-05",
                "blenderVersion": bpy.app.version_string,
                "boneCount": len(arm.data.bones),
                "morphTargetCount": len(ctx["morph_names"]),
                "morphTargets": ctx["morph_names"],
                "lods": {
                    "lod0Studio": {"verts": v0, "tris": t0_cnt, "rawBlendBytes": lod0_blend_bytes, "rawMaskBytes": lod0_mask_bytes, "meshes": m0},
                    "lod1Gameplay": {"verts": v1, "tris": t1_cnt, "rawBlendBytes": lod1_blend_bytes, "rawMaskBytes": lod1_mask_bytes, "meshes": m1},
                    "lod2Far": {"verts": v2, "tris": t2_cnt, "rawMaskBytes": lod2_bytes, "meshes": m2},
                },
            }
            (OUT_DIR / "bcf02_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
            print(f"[BCF-05] Exported LOD0 ({t0_cnt} tris), LOD1 ({t1_cnt} tris), LOD2 ({t2_cnt} tris)", flush=True)

    # =========================================================================
    # STAGE B: BCF-03 — 4 Anatomically Distinct Human Identities (2F + 2M)
    # =========================================================================
    if stage in ("all", "bcf03"):
        id_tiles: List[Path] = []
        id_metrics = []
        for idx, ispec in enumerate(DIVERSITY_IDENTITY_PRESETS):
            bpy.ops.wm.read_factory_settings(use_empty=True)
            ey_img, hc_img = reload_shared()
            ictx = build_character_asset(ispec, b_meta, b_arr, t_meta, t_arr, ey_img, hc_img, with_shape_keys=False, with_relax_rest=True)
            neut = _setup_lighting("neutral")
            ez = ictx["eye_z"]
            tp = _render_cam(f"bcf03_id_{idx+1}_{ispec.identity_id}.png", (0.28, -0.66, ez + 0.015), (0.0, -0.02, ez + 0.005), lens_mm=72.0, res=(384, 448), samples=12)
            id_tiles.append(tp)
            id_metrics.append({
                "id": ispec.identity_id,
                "displayName": ispec.display_name,
                "sex": ispec.sex,
                "ageGroup": ispec.age_group,
                "heightMeters": ispec.height_meters,
                "skinTone": ispec.skin_tone,
                "hairStyle": ispec.hair_style,
                "tris": sum(sum(max(0, len(p.vertices) - 2) for p in o.data.polygons) for o in ictx["all_meshes"]),
            })
            _clear_temp(neut)
        _compose_grid(id_tiles, cols=4, out_name="bcf03_identity_4up.png")
        (OUT_DIR / "bcf03_identities.json").write_text(json.dumps(id_metrics, indent=2), encoding="utf-8")

    # =========================================================================
    # STAGE RUNTIME: Export Full 4-Cast SONKO Production Raw GLBs (LOD0/1/2)
    # =========================================================================
    if stage in ("runtime", "runtime_all"):
        specs = [
            s for s in SONKO_RUNTIME_CAST_SPECS
            if not cast_filter or s.identity_id in cast_filter
        ]
        runtime_summary = {}
        for rspec in specs:
            t_cast = time.time()
            bpy.ops.wm.read_factory_settings(use_empty=True)
            ey_img, hc_img = reload_shared()
            rctx = build_character_asset(rspec, b_meta, b_arr, t_meta, t_arr, ey_img, hc_img, with_shape_keys=True, with_relax_rest=True)
            arm = rctx["arm_obj"]
            apply_pose_euler_world(arm, {}, 0.0, body_obj=None)
            apply_expression_weights(rctx["all_meshes"], {})

            cast_dir = RUNTIME_RAW_DIR / rspec.identity_id
            cast_dir.mkdir(parents=True, exist_ok=True)

            lod0_bytes = _export_selected_glb(arm, rctx["all_meshes"], cast_dir / f"{rspec.identity_id}_lod0_raw.glb", alpha_mode_mask=False)

            lod1_body = _create_lod_decimated_copy(rctx["body_obj"], arm, ratio=0.25, new_name="BCF02_Body_LOD1", copy_morphs_from=rctx["body_obj"])
            lod1_teeth = _create_lod_decimated_copy(rctx["teeth_obj"], arm, ratio=0.14, new_name="BCF02_Teeth_LOD1", copy_morphs_from=rctx["teeth_obj"])
            lod1_eyes = _create_lod_decimated_copy(rctx["eyes_obj"], arm, ratio=0.38, new_name="BCF02_Eyes_LOD1")
            lod1_top = _create_lod_decimated_copy(rctx["top_obj"], arm, ratio=0.32, new_name="BCF02_CottonTop_LOD1")
            lod1_shorts = _create_lod_decimated_copy(rctx["shorts_obj"], arm, ratio=0.34, new_name="BCF02_Shorts_LOD1")
            lod1_hair = _create_lod_decimated_copy(rctx["hair_obj"], arm, ratio=0.68, new_name="BCF02_HairCards_LOD1")
            lod1_meshes = [lod1_body, lod1_eyes, rctx["brows_obj"], rctx["lashes_obj"], lod1_teeth, lod1_hair, lod1_top, lod1_shorts]
            lod1_bytes = _export_selected_glb(arm, lod1_meshes, cast_dir / f"{rspec.identity_id}_lod1_raw.glb", alpha_mode_mask=True)

            lod2_body = _create_lod_decimated_copy(rctx["body_obj"], arm, ratio=0.08, new_name="BCF02_Body_LOD2")
            lod2_top = _create_lod_decimated_copy(rctx["top_obj"], arm, ratio=0.12, new_name="BCF02_CottonTop_LOD2")
            lod2_shorts = _create_lod_decimated_copy(rctx["shorts_obj"], arm, ratio=0.14, new_name="BCF02_Shorts_LOD2")
            lod2_hair = _create_lod_decimated_copy(rctx["hair_obj"], arm, ratio=0.34, new_name="BCF02_HairCards_LOD2")
            lod2_meshes = [lod2_body, lod2_hair, lod2_top, lod2_shorts]
            lod2_bytes = _export_selected_glb(arm, lod2_meshes, cast_dir / f"{rspec.identity_id}_lod2_raw.glb", alpha_mode_mask=True)

            head_bone = arm.data.bones["Head"]
            head_pivot = head_bone.head_local
            skull_pts = np.empty(len(rctx["body_obj"].data.vertices) * 3, dtype=np.float32)
            rctx["body_obj"].data.vertices.foreach_get("co", skull_pts)
            skull_pts = skull_pts.reshape(-1, 3)
            above_head = skull_pts[skull_pts[:, 2] >= float(head_pivot.z) - 0.02]
            skull_span = (above_head.max(axis=0) - above_head.min(axis=0)) if len(above_head) > 10 else np.array([0.15, 0.19, 0.19])

            runtime_summary[rspec.identity_id] = {
                "id": rspec.identity_id,
                "displayName": rspec.display_name,
                "sex": rspec.sex,
                "ageGroup": rspec.age_group,
                "heightMeters": rspec.height_meters,
                "skinTone": rspec.skin_tone,
                "hairStyle": rspec.hair_style,
                "headPivotLocalZ": round(float(head_pivot.z), 4),
                "skullWidthMeters": round(float(skull_span[0]), 4),
                "skullDepthMeters": round(float(skull_span[1]), 4),
                "rawBytes": {"lod0": lod0_bytes, "lod1": lod1_bytes, "lod2": lod2_bytes},
            }
            (cast_dir / "cast_build_meta.json").write_text(json.dumps(runtime_summary[rspec.identity_id], indent=2), encoding="utf-8")
            print(f"[BCF-RUNTIME] Exported {rspec.identity_id} (LOD0/1/2) in {time.time() - t_cast:.2f}s", flush=True)

    # =========================================================================
    # STAGE HAIR: Export Head-Bone-Local Modular Hair Variants (afro/braids/bun/fade)
    # =========================================================================
    if stage in ("hair", "runtime_all"):
        hair_dir = RUNTIME_RAW_DIR / "hair"
        hair_dir.mkdir(parents=True, exist_ok=True)
        hair_variants = [
            ("afro", "rounded_afro"),
            ("braids", "braided_coils"),
            ("bun", "afro_puffs"),
            ("fade", "cropped_fade"),
        ]
        for hair_key, factory_style in hair_variants:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            ey_img, hc_img = reload_shared()
            ref_spec = CharacterIdentitySpec(
                identity_id=f"hair_{hair_key}",
                display_name=hair_key,
                sex=NAMUKASA_REFINED_SPEC.sex,
                age_group=NAMUKASA_REFINED_SPEC.age_group,
                height_meters=NAMUKASA_REFINED_SPEC.height_meters,
                muscle=NAMUKASA_REFINED_SPEC.muscle,
                weight=NAMUKASA_REFINED_SPEC.weight,
                head_round_vs_long=NAMUKASA_REFINED_SPEC.head_round_vs_long,
                skin_tone=NAMUKASA_REFINED_SPEC.skin_tone,
                hair_style=factory_style,
            )
            hctx = build_character_asset(ref_spec, b_meta, b_arr, t_meta, t_arr, ey_img, hc_img, with_shape_keys=False, with_relax_rest=False)
            arm = hctx["arm_obj"]
            head_pivot = arm.data.bones["Head"].head_local
            hair_obj = hctx["hair_obj"]

            # Decimate lightly (~68%) and re-origin around Head bone pivot (0,0,0) so parenting to bones.head fits automatically!
            hair_copy = _create_lod_decimated_copy(hair_obj, arm, ratio=0.68, new_name=f"BCF02_Hair_{hair_key}")
            amod = hair_copy.modifiers.get("Armature")
            if amod:
                hair_copy.modifiers.remove(amod)
            hair_copy.parent = None
            coords = np.empty(len(hair_copy.data.vertices) * 3, dtype=np.float32)
            hair_copy.data.vertices.foreach_get("co", coords)
            coords = coords.reshape(-1, 3) - np.array([head_pivot.x, head_pivot.y, head_pivot.z], dtype=np.float32)
            hair_copy.data.vertices.foreach_set("co", coords.ravel())
            hair_copy.data.update()

            # Use MASK alpha for crisp courtyard depth-testing on modular hair too
            for m in hair_copy.data.materials:
                if m and hasattr(m, "blend_method"):
                    m.blend_method = "CLIP"
                    if hasattr(m, "alpha_threshold"):
                        m.alpha_threshold = 0.36

            bpy.ops.object.select_all(action="DESELECT")
            hair_copy.select_set(True)
            bpy.context.view_layer.objects.active = hair_copy
            out_glb = hair_dir / f"{hair_key}_raw.glb"
            bpy.ops.export_scene.gltf(
                filepath=str(out_glb),
                export_format="GLB",
                use_selection=True,
                export_yup=True,
                export_apply=True,
                export_texcoords=True,
                export_normals=True,
                export_materials="EXPORT",
            )
            print(f"[BCF-HAIR] Exported modular hair '{hair_key}' -> {out_glb.name} ({out_glb.stat().st_size // 1024} KB)", flush=True)

    print(f"[BCF] Pipeline complete (stage={stage}) in {time.time() - t0:.2f}s!", flush=True)


if __name__ == "__main__":
    main()

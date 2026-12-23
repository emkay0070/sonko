#!/usr/bin/env python3
"""
WEF-01 — Repeatable Blender Python (`bpy`) World Asset Pipeline Utility.

Provides shared build-time geometry normalization, grounded-origin validation,
material backface-culling compliance, LOD0/LOD1/LOD2 generation, and glTF/GLB
export helpers for WEF-02 through WEF-05 world environment asset production.

Isolated to build-time dev tooling (never shipped in frontend runtime).
"""

from __future__ import annotations

import argparse
import json
import math
import os
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_LOD_RATIOS: Dict[str, float] = {
    "lod0": 1.0,
    "lod1": 0.52,
    "lod2": 0.24,
}

DEFAULT_FOLIAGE_KEYWORDS = ("leaf", "foliage", "grass", "blade", "weed", "flower", "frond")


def is_foliage_material_name(name: str) -> bool:
    low = (name or "").lower()
    return any(k in low for k in DEFAULT_FOLIAGE_KEYWORDS)


def try_import_bpy(env_prefix: Optional[str] = None):
    if env_prefix:
        site_dir = Path(env_prefix).resolve() / "site-packages"
        if site_dir.exists() and str(site_dir) not in sys.path:
            sys.path.insert(0, str(site_dir))
    import bpy  # type: ignore
    return bpy


def ground_and_center_objects(bpy_mod: Any, objects: List[Any], center_xy: bool = True) -> Dict[str, float]:
    """Computes world AABB across `objects`, translates them so minZ_blender(up)=0, optionally centers XY."""
    from mathutils import Vector  # type: ignore

    bpy_mod.context.view_layer.update()
    xs: List[float] = []
    ys: List[float] = []
    zs: List[float] = []
    for obj in objects:
        if obj.type != "MESH":
            continue
        mw = obj.matrix_world
        for corner in obj.bound_box:
            wc = mw @ Vector(corner)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)

    if not xs:
        return {"minZ": 0.0, "maxZ": 0.0, "width": 0.0, "depth": 0.0, "height": 0.0}

    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)

    dx = -0.5 * (min_x + max_x) if center_xy else 0.0
    dy = -0.5 * (min_y + max_y) if center_xy else 0.0
    dz = -min_z

    for obj in objects:
        if obj.parent is None:
            obj.location.x += dx
            obj.location.y += dy
            obj.location.z += dz

    bpy_mod.context.view_layer.update()
    return {
        "minZ": 0.0,
        "maxZ": round(max_z - min_z, 4),
        "width": round(max_x - min_x, 4),
        "depth": round(max_y - min_y, 4),
        "height": round(max_z - min_z, 4),
    }


def enforce_material_culling(bpy_mod: Any, allow_double_sided_names: Optional[List[str]] = None) -> List[str]:
    """Enforces single-sided backface culling on opaque architectural/prop materials."""
    allowed = set(allow_double_sided_names or [])
    flagged: List[str] = []
    for mat in bpy_mod.data.materials:
        is_foliage = mat.name in allowed or is_foliage_material_name(mat.name)
        mat.use_backface_culling = not is_foliage
        if not is_foliage and hasattr(mat, "blend_method"):
            flagged.append(mat.name)
    return flagged


def count_mesh_triangles(objects: List[Any]) -> int:
    total = 0
    for obj in objects:
        if obj.type != "MESH" or obj.data is None:
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
    return total


def build_lod_variants_and_export(
    bpy_mod: Any,
    source_objects: List[Any],
    out_dir: Path,
    asset_id: str,
    ratios: Dict[str, float] = DEFAULT_LOD_RATIOS,
) -> Dict[str, Any]:
    """Exports lod0/lod1/lod2 raw GLBs using Decimate modifier without altering scene permanently."""
    out_dir.mkdir(parents=True, exist_ok=True)
    report: Dict[str, Any] = {"assetId": asset_id, "tiers": {}}

    for tier, ratio in ratios.items():
        bpy_mod.ops.object.select_all(action="DESELECT")
        mods_added = []
        for obj in source_objects:
            obj.select_set(True)
            if ratio < 0.999 and obj.type == "MESH" and len(obj.data.polygons) > 24:
                mod = obj.modifiers.new(name=f"WEF_LOD_{tier}", type="DECIMATE")
                mod.decimate_type = "COLLAPSE"
                mod.ratio = max(0.08, min(1.0, ratio))
                mod.use_collapse_triangulate = True
                mods_added.append((obj, mod))

        bpy_mod.context.view_layer.update()
        deps = bpy_mod.context.evaluated_depsgraph_get()
        tris = 0
        for obj in source_objects:
            if obj.type == "MESH":
                ev = obj.evaluated_get(deps)
                mesh = ev.to_mesh()
                mesh.calc_loop_triangles()
                tris += len(mesh.loop_triangles)
                ev.to_mesh_clear()

        raw_path = out_dir / f"{asset_id}_{tier}_raw.glb"
        bpy_mod.ops.export_scene.gltf(
            filepath=str(raw_path),
            use_selection=True,
            export_format="GLB",
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_materials="EXPORT",
            export_yup=True,
        )

        for obj, mod in mods_added:
            obj.modifiers.remove(mod)

        report["tiers"][tier] = {
            "rawFile": raw_path.name,
            "rawBytes": raw_path.stat().st_size,
            "triangles": tris,
            "decimateRatio": ratio,
        }

    return report


def validate_manifest_schema(manifest_path: Path) -> Dict[str, Any]:
    data = json.loads(manifest_path.read_text(encoding="utf-8"))
    required_keys = ["schemaVersion", "packageId", "version", "storageTier", "generatedAt", "assets"]
    missing = [k for k in required_keys if k not in data]
    if missing:
        raise ValueError(f"Manifest {manifest_path} missing keys: {missing}")
    return {
        "packageId": data["packageId"],
        "storageTier": data["storageTier"],
        "assetCount": len(data["assets"]),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="WEF-01 Blender asset pipeline tool")
    parser.add_argument("--env-prefix", default="/tmp/sonko-bpy-env", help="Isolated bpy prefix")
    parser.add_argument("--validate-manifest", type=str, help="Validate a generated world manifest JSON")
    parser.add_argument("--check-bpy", action="store_true", help="Verify headless bpy import & glTF export")
    args = parser.parse_args()

    if args.validate_manifest:
        summary = validate_manifest_schema(Path(args.validate_manifest))
        print(f"[wef_asset_pipeline] Valid manifest: {summary}")
        return 0

    if args.check_bpy:
        try:
            bpy_mod = try_import_bpy(args.env_prefix)
            print(
                f"[wef_asset_pipeline] bpy ready: {bpy_mod.app.version_string} "
                f"(gltf={hasattr(bpy_mod.ops.export_scene, 'gltf')})"
            )
            return 0
        except Exception as exc:
            print(f"[wef_asset_pipeline] bpy unavailable in current env: {exc}", file=sys.stderr)
            return 1

    print("[wef_asset_pipeline] Pipeline module loaded cleanly. Pass --check-bpy or --validate-manifest <path>.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""
BAF-00 — Reproducible, zero-root installer for an isolated Blender `bpy`
development environment (never added to frontend runtime, public/, or dist/).

Downloads pinned official Blender Foundation `bpy==4.2.23` LTS wheel (plus
`numpy` for glTF export if missing) from PyPI, verifies SHA256 digest, and
extracts purely via Python stdlib `zipfile` into an isolated target prefix.

Usage:
  python3 scripts/blender/setup_bpy.py [--prefix /tmp/sonko-bpy-env]
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

BPY_VERSION = "4.2.23"
BPY_WHEEL_URL = (
    "https://files.pythonhosted.org/packages/c9/54/"
    "d7837d18a3df42e539d695d3780865d007600c8b8dba5313bbf031789dd0/"
    "bpy-4.2.23-cp311-cp311-manylinux_2_28_x86_64.whl"
)
BPY_WHEEL_SHA256 = "9670c0c10b0307e518d4a6b015365a7d7adbfddf99f28889634fe12623ec95ff"

# Pinned numpy fallback wheel for Python 3.11 manylinux x86_64 (only if bpy lacks bundled numpy)
NUMPY_VERSION = "1.26.4"


def download_with_progress(url: str, dest: Path, expected_sha256: str | None = None) -> float:
    t0 = time.time()
    req = urllib.request.Request(url, headers={"User-Agent": "sonko-baf-setup/1.0"})
    h = hashlib.sha256()
    total = 0
    with urllib.request.urlopen(req, timeout=180) as resp, dest.open("wb") as out:
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)
            h.update(chunk)
            total += len(chunk)
    elapsed = time.time() - t0
    digest = h.hexdigest()
    print(f"[setup_bpy] Downloaded {dest.name}: {total / (1024*1024):.1f} MB in {elapsed:.1f}s (sha256={digest[:16]}...)")
    if expected_sha256 and digest != expected_sha256:
        dest.unlink(missing_ok=True)
        raise RuntimeError(f"SHA256 mismatch for {dest.name}: expected {expected_sha256}, got {digest}")
    return elapsed


def fetch_pypi_wheel_url(pkg: str, version: str) -> tuple[str, str, str]:
    api = f"https://pypi.org/pypi/{pkg}/{version}/json"
    with urllib.request.urlopen(api, timeout=20) as r:
        data = json.loads(r.read().decode())
    for item in data["urls"]:
        fn = item["filename"]
        if fn.endswith(".whl") and "cp311" in fn and "manylinux" in fn and "x86_64" in fn:
            return item["url"], fn, item["digests"]["sha256"]
    raise RuntimeError(f"No compatible cp311 manylinux x86_64 wheel found for {pkg}=={version}")


def extract_wheel(whl: Path, site_dir: Path) -> None:
    t0 = time.time()
    with zipfile.ZipFile(whl, "r") as zf:
        zf.extractall(site_dir)
    # Ensure shared libraries and binaries inside the wheel retain execute permissions
    for root, _dirs, files in os.walk(site_dir):
        for name in files:
            if name.endswith(".so") or ".so." in name:
                p = Path(root) / name
                try:
                    os.chmod(p, 0o755)
                except OSError:
                    pass
    print(f"[setup_bpy] Extracted {whl.name} -> {site_dir} in {time.time() - t0:.1f}s")


import tarfile
import io

DEBIAN_RUNTIME_LIBS = [
    (
        "libsm6_1.2.3-1_amd64.deb",
        "https://deb.debian.org/debian/pool/main/libs/libsm/libsm6_1.2.3-1_amd64.deb",
    ),
    (
        "libice6_1.0.10-1_amd64.deb",
        "https://deb.debian.org/debian/pool/main/libi/libice/libice6_1.0.10-1_amd64.deb",
    ),
]


def unpack_deb_data_tar(deb_path: Path, dest: Path) -> None:
    """Pure-stdlib ar + tar extractor (no root, no dpkg, no system xz binary needed)."""
    data = deb_path.read_bytes()
    if data[:8] != b"!<arch>\n":
        raise RuntimeError(f"Not a valid .deb archive: {deb_path}")
    pos = 8
    while pos < len(data):
        hdr = data[pos : pos + 60]
        pos += 60
        name = hdr[:16].decode("ascii").strip().rstrip("/")
        size = int(hdr[48:58].decode("ascii").strip())
        body = data[pos : pos + size]
        pos += size + (size % 2)
        if name.startswith("data.tar"):
            mode = "r:xz" if name.endswith(".xz") else "r:gz" if name.endswith(".gz") else "r:*"
            with tarfile.open(fileobj=io.BytesIO(body), mode=mode) as tf:
                tf.extractall(dest)
            print(f"[setup_bpy] Extracted {name} from {deb_path.name} -> {dest}")
            return
    raise RuntimeError(f"data.tar not found inside {deb_path}")


def ensure_isolated_x11_libs(prefix: Path, dl_dir: Path) -> Path:
    lib_root = prefix / "libs"
    lib_dir = lib_root / "usr" / "lib" / "x86_64-linux-gnu"
    if (lib_dir / "libSM.so.6").exists() and (lib_dir / "libICE.so.6").exists():
        return lib_dir
    lib_root.mkdir(parents=True, exist_ok=True)
    for fn, url in DEBIAN_RUNTIME_LIBS:
        deb = dl_dir / fn
        download_with_progress(url, deb)
        unpack_deb_data_tar(deb, lib_root)
        deb.unlink(missing_ok=True)
    return lib_dir


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--prefix", default="/tmp/sonko-bpy-env", help="Isolated install directory")
    parser.add_argument("--keep-wheels", action="store_true", help="Keep downloaded .whl files")
    args = parser.parse_args()

    if sys.version_info[:2] != (3, 11):
        print(f"[setup_bpy] WARNING: pinned wheel targets Python 3.11; detected {sys.version.split()[0]}")

    prefix = Path(args.prefix).resolve()
    site_dir = prefix / "site-packages"
    dl_dir = prefix / "downloads"
    site_dir.mkdir(parents=True, exist_ok=True)
    dl_dir.mkdir(parents=True, exist_ok=True)

    lib_dir = ensure_isolated_x11_libs(prefix, dl_dir)

    bpy_marker = site_dir / "bpy" / "__init__.py"
    if not bpy_marker.exists():
        whl = dl_dir / f"bpy-{BPY_VERSION}-cp311-cp311-manylinux_2_28_x86_64.whl"
        if not whl.exists():
            download_with_progress(BPY_WHEEL_URL, whl, BPY_WHEEL_SHA256)
        extract_wheel(whl, site_dir)
        if not args.keep_wheels:
            whl.unlink(missing_ok=True)
    else:
        print(f"[setup_bpy] bpy already extracted at {site_dir / 'bpy'}")

    sys.path.insert(0, str(site_dir))
    try:
        import numpy  # type: ignore  # noqa: F401
        print(f"[setup_bpy] numpy already available ({numpy.__version__})")
    except ImportError:
        url, fn, sha = fetch_pypi_wheel_url("numpy", NUMPY_VERSION)
        whl = dl_dir / fn
        download_with_progress(url, whl, sha)
        extract_wheel(whl, site_dir)
        if not args.keep_wheels:
            whl.unlink(missing_ok=True)

    # Note: LD_LIBRARY_PATH must be set before process start so dynamic loader resolves libSM/libICE
    cur_ld = os.environ.get("LD_LIBRARY_PATH", "")
    if str(lib_dir) not in cur_ld:
        print(
            f"[setup_bpy] Ready. Run scripts with:\n"
            f'  LD_LIBRARY_PATH="{lib_dir}" PYTHONPATH="{site_dir}" python3 <script.py>'
        )
        return 0

    import bpy  # type: ignore
    print(f"[setup_bpy] SUCCESS: bpy {bpy.app.version_string} (glTF op={hasattr(bpy.ops.export_scene, 'gltf')})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

# -*- mode: python ; coding: utf-8 -*-
"""Spécification PyInstaller de l'installateur Reliure.

Produit dist/ReliureSetup.exe, qui embarque dist/Reliure.exe et l'installe pour
l'utilisateur courant. Construire d'abord l'application : build_installer.bat
s'en charge dans l'ordre.
"""

from pathlib import Path

ROOT = Path(SPECPATH).resolve()
PAYLOAD = ROOT / "dist" / "Reliure.exe"

if not PAYLOAD.is_file():
    raise SystemExit(
        "dist/Reliure.exe est absent : construisez d'abord l'application "
        "(`.venv/Scripts/python.exe -m PyInstaller --noconfirm Reliure.spec`)."
    )

a = Analysis(
    [str(ROOT / "installer.py")],
    pathex=[str(ROOT)],
    binaries=[],
    datas=[
        (str(PAYLOAD), "payload"),
        (str(ROOT / "assets" / "Reliure.ico"), "assets"),
    ],
    hiddenimports=[],
    excludes=["weasyprint", "pypdf", "PIL", "lxml", "ebooklib", "flask"],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="ReliureSetup",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    runtime_tmpdir=None,
    console=False,
    disable_windowed_traceback=False,
    icon=str(ROOT / "assets" / "Reliure.ico"),
)

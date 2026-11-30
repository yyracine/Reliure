# -*- mode: python ; coding: utf-8 -*-
"""Spécification PyInstaller de Reliure : exécutable Windows autonome.

Embarque l'interface (templates, static), la configuration fontconfig et la
fermeture des dépendances Pango/Cairo prélevées dans MSYS2 UCRT64. Aucune
bibliothèque native n'est alors nécessaire sur la machine cible.

Construction : build_exe.bat (ou `.venv/Scripts/python.exe -m PyInstaller Reliure.spec`).
"""

import os
from pathlib import Path

import pefile

ROOT = Path(SPECPATH).resolve()
MSYS2_BIN = Path(os.environ.get("RELIURE_MSYS2_BIN", r"C:\msys64\ucrt64\bin"))
MSYS2_FONTS = MSYS2_BIN.parent / "etc" / "fonts"

# Point d'entrée de la fermeture : WeasyPrint charge Pango via cffi.
SEED_DLLS = (
    "libpango-1.0-0.dll",
    "libpangocairo-1.0-0.dll",
    "libpangoft2-1.0-0.dll",
    "libgobject-2.0-0.dll",
    "libharfbuzz-subset-0.dll",
    "libfontconfig-1.dll",
)


def _imports(path: Path) -> set[str]:
    """Noms (minuscules) des DLL importées par un binaire PE."""
    try:
        pe = pefile.PE(str(path), fast_load=True)
    except pefile.PEFormatError:
        return set()
    try:
        pe.parse_data_directories(
            directories=[
                pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_IMPORT"],
                pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_DELAY_IMPORT"],
            ]
        )
        names = set()
        for attribute in ("DIRECTORY_ENTRY_IMPORT", "DIRECTORY_ENTRY_DELAY_IMPORT"):
            for entry in getattr(pe, attribute, []):
                names.add(entry.dll.decode("ascii", "ignore").lower())
        return names
    finally:
        pe.close()


if not MSYS2_BIN.is_dir():
    raise SystemExit(
        f"Bibliothèques Pango introuvables : {MSYS2_BIN}. "
        "Installez MSYS2 puis mingw-w64-ucrt-x86_64-pango, ou définissez RELIURE_MSYS2_BIN."
    )

# Index des DLL disponibles, en minuscules (Windows ne distingue pas la casse).
available: dict[str, Path] = {}
for candidate in MSYS2_BIN.iterdir():
    if candidate.suffix.lower() == ".dll":
        available.setdefault(candidate.name.lower(), candidate)

# Fermeture transitive : seules les DLL de MSYS2 sont retenues, les DLL système
# (kernel32, api-ms-win-*, …) sont laissées au système.
selected: dict[str, Path] = {}
queue = []
for name in SEED_DLLS:
    resolved = available.get(name.lower())
    if resolved is None:
        raise SystemExit(f"DLL Pango manquante dans {MSYS2_BIN} : {name}")
    queue.append(resolved)

while queue:
    current = queue.pop()
    key = current.name.lower()
    if key in selected:
        continue
    selected[key] = current
    for dependency in _imports(current):
        if dependency not in selected:
            candidate = available.get(dependency)
            if candidate is not None:
                queue.append(candidate)

binaries = [(str(path), ".") for path in sorted(selected.values())]

datas = [
    (str(ROOT / "templates"), "templates"),
    (str(ROOT / "static"), "static"),
    (str(ROOT / "converter" / "print.css"), "converter"),
]
if MSYS2_FONTS.is_dir():
    datas.append((str(MSYS2_FONTS), "etc/fonts"))

# Aide PyInstaller à résoudre les dépendances natives pendant l'analyse.
os.environ["PATH"] = str(MSYS2_BIN) + os.pathsep + os.environ.get("PATH", "")

a = Analysis(
    [str(ROOT / "app.py")],
    pathex=[str(ROOT)],
    binaries=binaries,
    datas=datas,
    hiddenimports=["weasyprint.text.ffi"],
    excludes=["tkinter"],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="Reliure",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    runtime_tmpdir=None,
    # Application de bureau : pas de console ; les messages vont dans output/reliure.log.
    console=False,
    disable_windowed_traceback=False,
    icon=str(ROOT / "assets" / "Reliure.ico"),
)

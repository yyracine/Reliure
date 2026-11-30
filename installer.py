"""Installateur Windows de Reliure.

Installation par utilisateur, sans droits administrateur : copie l'application
dans le dossier choisi (par défaut %LOCALAPPDATA%\\Programs\\Reliure), crée les
raccourcis du menu Démarrer et du Bureau, et inscrit Reliure dans
« Applications et fonctionnalités ».
La désinstallation est prise en charge par `Reliure.exe --uninstall`.

Construction : build_installer.bat (PyInstaller, installer.spec).
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
import time
import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, ttk

APP_NAME = "Reliure"
APP_EXE = "Reliure.exe"
APP_VERSION = "1.1.0"
APP_DESCRIPTION = "Convertisseur EPUB vers PDF de qualité livre"
UNINSTALL_KEY = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Reliure"
CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


# --------------------------------------------------------------------------- #
# Chemins
# --------------------------------------------------------------------------- #


def payload_path() -> Path:
    """Emplacement de Reliure.exe à installer."""
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS")) / "payload" / APP_EXE
    return Path(__file__).resolve().parent / "dist" / APP_EXE


def icon_path() -> Path:
    """Icône de la fenêtre de l'installateur (ressource embarquée en exécutable)."""
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS")) / "assets" / "Reliure.ico"
    return Path(__file__).resolve().parent / "assets" / "Reliure.ico"


def default_install_directory() -> Path:
    local = os.environ.get("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
    return Path(local) / "Programs" / APP_NAME


def resolve_install_directory(chosen: Path) -> Path:
    """Dossier final : celui choisi s'il s'appelle déjà Reliure, sinon un sous-dossier Reliure.

    Choisir `D:\\` installe donc dans `D:\\Reliure` plutôt que d'écrire à la racine
    du disque ; l'utilisateur peut saisir un chemin complet pour forcer un autre nom.
    """
    chosen = Path(str(chosen).strip())
    if chosen.name.casefold() == APP_NAME.casefold():
        return chosen
    return chosen / APP_NAME


def ensure_writable(folder: Path) -> None:
    """Vérifie tôt que le dossier peut recevoir l'application, avec un message clair."""
    try:
        folder.mkdir(parents=True, exist_ok=True)
        probe = folder / ".reliure-ecriture"
        probe.write_text("", encoding="utf-8")
        probe.unlink()
    except OSError as exc:
        raise RuntimeError(
            f"Le dossier « {folder} » n'est pas accessible en écriture ({exc}).\n"
            "Choisissez un autre disque ou dossier, par exemple D:\\Reliure, "
            "ou lancez l'installateur en administrateur."
        ) from exc


def start_menu_shortcut() -> Path:
    appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
    return Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / f"{APP_NAME}.lnk"


def desktop_shortcut() -> Path:
    profile = os.environ.get("USERPROFILE") or str(Path.home())
    return Path(profile) / "Desktop" / f"{APP_NAME}.lnk"


# --------------------------------------------------------------------------- #
# Installation
# --------------------------------------------------------------------------- #


def _ps_quote(value: Path | str) -> str:
    return "'" + str(value).replace("'", "''") + "'"


def create_shortcut(link: Path, target: Path) -> None:
    link.parent.mkdir(parents=True, exist_ok=True)
    script = "\n".join(
        [
            "$shell = New-Object -ComObject WScript.Shell",
            f"$shortcut = $shell.CreateShortcut({_ps_quote(link)})",
            f"$shortcut.TargetPath = {_ps_quote(target)}",
            f"$shortcut.WorkingDirectory = {_ps_quote(target.parent)}",
            f"$shortcut.IconLocation = {_ps_quote(str(target) + ',0')}",
            f"$shortcut.Description = {_ps_quote(APP_DESCRIPTION)}",
            "$shortcut.Save()",
        ]
    )
    subprocess.run(
        ["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
        check=True,
        creationflags=CREATE_NO_WINDOW,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def register_uninstall(target: Path) -> None:
    import winreg

    size_kb = 0
    try:
        size_kb = max(1, target.stat().st_size // 1024)
    except OSError:
        pass

    with winreg.CreateKeyEx(
        winreg.HKEY_CURRENT_USER, UNINSTALL_KEY, 0, winreg.KEY_WRITE
    ) as key:
        values = (
            ("DisplayName", f"{APP_NAME} — {APP_DESCRIPTION}"),
            ("DisplayVersion", APP_VERSION),
            ("Publisher", APP_NAME),
            ("InstallLocation", str(target.parent)),
            ("DisplayIcon", str(target)),
            ("UninstallString", f'"{target}" --uninstall'),
        )
        for name, value in values:
            winreg.SetValueEx(key, name, 0, winreg.REG_SZ, value)
        winreg.SetValueEx(key, "NoModify", 0, winreg.REG_DWORD, 1)
        winreg.SetValueEx(key, "NoRepair", 0, winreg.REG_DWORD, 1)
        winreg.SetValueEx(key, "EstimatedSize", 0, winreg.REG_DWORD, size_kb)


def _copy_payload(source: Path, target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    try:
        shutil.copy2(source, target)
    except PermissionError:
        # Mise à jour alors que Reliure tourne : on ferme l'instance avant de copier.
        subprocess.run(
            ["taskkill", "/IM", APP_EXE, "/F"],
            creationflags=CREATE_NO_WINDOW,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        time.sleep(1.5)
        shutil.copy2(source, target)


def install(desktop: bool, destination: Path | None = None) -> Path:
    source = payload_path()
    if not source.is_file():
        raise FileNotFoundError(
            f"{APP_EXE} est introuvable ({source}). Reconstruisez l'application avec build_exe.bat."
        )

    folder = resolve_install_directory(destination or default_install_directory())
    ensure_writable(folder)
    target = folder / APP_EXE
    _copy_payload(source, target)
    create_shortcut(start_menu_shortcut(), target)
    if desktop:
        create_shortcut(desktop_shortcut(), target)
    else:
        try:
            desktop_shortcut().unlink(missing_ok=True)
        except OSError:
            pass
    register_uninstall(target)
    return target


def launch(target: Path) -> None:
    subprocess.Popen([str(target)], cwd=str(target.parent), creationflags=CREATE_NO_WINDOW)


# --------------------------------------------------------------------------- #
# Fenêtre
# --------------------------------------------------------------------------- #


class InstallerWindow:
    def __init__(self, root: tk.Tk) -> None:
        self.root = root
        self.installed: Path | None = None

        root.title(f"Installation de {APP_NAME}")
        root.configure(bg="#f6f1e8")
        root.resizable(False, False)

        frame = tk.Frame(root, bg="#f6f1e8", padx=30, pady=26)
        frame.pack(fill="both", expand=True)

        tk.Label(
            frame,
            text=APP_NAME,
            font=("Georgia", 25, "bold"),
            fg="#97402a",
            bg="#f6f1e8",
            anchor="w",
        ).pack(fill="x")
        tk.Label(
            frame,
            text="EPUB → PDF",
            font=("Segoe UI", 9),
            fg="#857b6b",
            bg="#f6f1e8",
            anchor="w",
        ).pack(fill="x", pady=(0, 16))
        tk.Label(
            frame,
            text=f"Installation de l'application ({APP_VERSION}).\n"
            "Aucun droit administrateur n'est nécessaire : Reliure s'installe pour "
            "votre compte et ouvre son interface dans le navigateur.",
            font=("Segoe UI", 10),
            justify="left",
            wraplength=470,
            fg="#4b4338",
            bg="#f6f1e8",
            anchor="w",
        ).pack(fill="x")

        destination = tk.Frame(frame, bg="#fffdf8", highlightbackground="#e4dbca", highlightthickness=1)
        destination.pack(fill="x", pady=(18, 12))
        tk.Label(
            destination,
            text="Dossier d'installation",
            font=("Segoe UI", 8),
            fg="#857b6b",
            bg="#fffdf8",
            anchor="w",
        ).pack(fill="x", padx=12, pady=(9, 2))
        self.destination = tk.StringVar(value=str(default_install_directory()))
        row = tk.Frame(destination, bg="#fffdf8")
        row.pack(fill="x", padx=12)
        tk.Entry(
            row,
            textvariable=self.destination,
            font=("Consolas", 9),
            fg="#201c17",
            bg="#fffdf8",
            relief="flat",
            highlightthickness=1,
            highlightbackground="#ddd2be",
            highlightcolor="#97402a",
            insertbackground="#201c17",
        ).pack(side="left", fill="x", expand=True, ipady=3)
        ttk.Button(row, text="Choisir…", command=self.choose_directory).pack(
            side="left", padx=(8, 0)
        )
        tk.Label(
            destination,
            text="Reliure.exe y sera copié ; vous pouvez installer sur un autre disque "
            "(par exemple D:\\Reliure).",
            font=("Segoe UI", 8),
            fg="#857b6b",
            bg="#fffdf8",
            anchor="w",
            justify="left",
            wraplength=450,
        ).pack(fill="x", padx=12, pady=(5, 9))

        self.desktop = tk.BooleanVar(value=True)
        tk.Checkbutton(
            frame,
            text="Créer un raccourci sur le Bureau",
            variable=self.desktop,
            font=("Segoe UI", 9),
            fg="#4b4338",
            bg="#f6f1e8",
            activebackground="#f6f1e8",
            selectcolor="#fffdf8",
            anchor="w",
        ).pack(fill="x")

        self.status = tk.Label(
            frame,
            text="Prêt à installer.",
            font=("Segoe UI", 9),
            fg="#857b6b",
            bg="#f6f1e8",
            anchor="w",
            wraplength=470,
        )
        self.status.pack(fill="x", pady=(10, 8))

        style = ttk.Style(root)
        style.configure("Reliure.TButton", font=("Segoe UI", 10, "bold"), padding=(16, 9))
        buttons = tk.Frame(frame, bg="#f6f1e8")
        buttons.pack(fill="x", pady=(4, 0))

        self.install_button = ttk.Button(
            buttons, text="Installer", style="Reliure.TButton", command=self.run_install
        )
        self.install_button.pack(side="left")
        self.launch_button = ttk.Button(
            buttons, text="Lancer Reliure", style="Reliure.TButton", command=self.run_launch
        )
        self.launch_button.pack(side="left", padx=(8, 0))
        self.launch_button.state(["disabled"])
        ttk.Button(buttons, text="Fermer", command=root.destroy).pack(side="right")

        root.update_idletasks()
        width, height = root.winfo_width(), root.winfo_height()
        x = (root.winfo_screenwidth() - width) // 2
        y = (root.winfo_screenheight() - height) // 3
        root.geometry(f"+{x}+{y}")

    def choose_directory(self) -> None:
        current = Path(self.destination.get().strip() or default_install_directory())
        start = current if current.is_dir() else current.parent
        chosen = filedialog.askdirectory(
            parent=self.root,
            title="Choisir le dossier d'installation",
            initialdir=str(start if start.is_dir() else Path.home()),
            mustexist=False,
        )
        if chosen:
            self.destination.set(str(resolve_install_directory(Path(chosen))))

    def run_install(self) -> None:
        self.install_button.state(["disabled"])
        self.status.configure(text="Installation en cours…", fg="#4b4338")
        self.root.update_idletasks()
        raw = self.destination.get().strip()
        if not raw:
            raw = str(default_install_directory())
        try:
            self.installed = install(self.desktop.get(), Path(raw))
        except Exception as exc:  # l'utilisateur doit voir la cause
            self.install_button.state(["!disabled"])
            self.status.configure(text="L'installation a échoué.", fg="#a33322")
            messagebox.showerror(
                "Installation impossible",
                f"Reliure n'a pas pu être installé.\n\n{exc}",
                parent=self.root,
            )
            return

        self.status.configure(
            text=f"Reliure est installé dans {self.installed.parent}."
            " Vous pouvez le lancer depuis le menu Démarrer.",
            fg="#3f6b50",
        )
        self.destination.set(str(self.installed.parent))
        self.install_button.configure(text="Réinstaller")
        self.install_button.state(["!disabled"])
        self.launch_button.state(["!disabled"])

    def run_launch(self) -> None:
        if self.installed is not None:
            launch(self.installed)
            self.root.after(400, self.root.destroy)


def main() -> None:
    if not sys.platform.startswith("win"):
        raise SystemExit("L'installateur de Reliure est réservé à Windows.")
    root = tk.Tk()
    try:
        root.iconbitmap(default=str(icon_path()))
    except tk.TclError:
        pass
    try:
        root.iconname(APP_NAME)
    except tk.TclError:
        pass
    InstallerWindow(root)
    root.mainloop()


if __name__ == "__main__":
    main()

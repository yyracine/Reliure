@echo off
setlocal
cd /d "%~dp0"
title Reliure - Construction de l'executable

if not exist ".venv\Scripts\python.exe" (
    echo [Reliure] Creation de l'environnement Python...
    python -m venv .venv
    if errorlevel 1 goto :python_error
)

echo [Reliure] Verification des dependances...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check --quiet --requirement requirements.txt
if errorlevel 1 goto :install_error

echo [Reliure] Installation de PyInstaller...
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check --quiet pyinstaller
if errorlevel 1 goto :install_error

echo [Reliure] Construction de dist\Reliure.exe...
".venv\Scripts\python.exe" -m PyInstaller --noconfirm --clean Reliure.spec
if errorlevel 1 goto :build_error

echo.
echo [Reliure] Termine : dist\Reliure.exe
echo [Reliure] Ce fichier unique contient Python, Pango et l'interface.
pause
goto :end

:python_error
echo.
echo Python est introuvable. Installez Python 3.10 ou plus recent depuis https://www.python.org/downloads/
pause
goto :end

:install_error
echo.
echo L'installation des dependances a echoue. Verifiez votre connexion reseau puis relancez.
pause
goto :end

:build_error
echo.
echo La construction a echoue : consultez les messages ci-dessus.
pause

:end
endlocal

@echo off
setlocal
cd /d "%~dp0"
title Reliure - Construction de l'installateur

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

echo [Reliure] Construction de dist\ReliureSetup.exe...
".venv\Scripts\python.exe" -m PyInstaller --noconfirm --clean installer.spec
if errorlevel 1 goto :build_error

echo.
echo [Reliure] Termine : dist\ReliureSetup.exe
echo [Reliure] Ce programme installe Reliure pour l'utilisateur courant,
echo [Reliure] avec raccourcis et desinstallation dans Applications et fonctionnalites.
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

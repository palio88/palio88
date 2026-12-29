@echo off
rem Installs Rough Cut for this user. No admin rights needed.
cd /d "%~dp0"
set "UV_INSTALL_DIR=%LOCALAPPDATA%\Rough Cut\uv"
set "UV_NO_MODIFY_PATH=1"
set "UV=%UV_INSTALL_DIR%\uv.exe"
if not exist "%UV%" powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://astral.sh/uv/install.ps1 | iex"
"%UV%" run --no-project --python 3.12 install.py %*
pause

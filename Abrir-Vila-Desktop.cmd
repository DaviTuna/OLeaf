@echo off
cd /d "%~dp0"
powershell -NoProfile -File "%~dp0scripts\Start-Desktop-Preview.ps1"
if errorlevel 1 pause

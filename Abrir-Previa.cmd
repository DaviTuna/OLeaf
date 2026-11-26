@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Start-Preview.ps1"
echo.
echo Abra http://127.0.0.1:1470/preview.html no navegador.
pause

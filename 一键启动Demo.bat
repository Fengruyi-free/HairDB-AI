@echo off
chcp 65001 >nul
echo Starting HairDB-AI Full-Stack Demo and 3D Showcase...
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-all-demo.ps1" -OpenBrowser
pause

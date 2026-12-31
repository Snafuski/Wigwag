@echo off
rem Puts the Wigwag button in the MSFS 2024 toolbar. See README.txt here.
title Wigwag toolbar button for MSFS 2024
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-toolbar.ps1"
if errorlevel 1 (
  echo.
  echo It did not finish. The message above says why.
)
echo.
pause

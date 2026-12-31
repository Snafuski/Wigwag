@echo off
rem Builds Wigwag for Windows in this folder. See README.txt.
title Building Wigwag
echo Building Wigwag. This downloads about 520 MB the first time.
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-windows.ps1"
if errorlevel 1 (
  echo.
  echo The build did not finish. The message above says why.
)
echo.
pause

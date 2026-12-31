@echo off
rem Runs the self test of the built program and writes a report. See README.txt.
if not exist "%~dp0Wigwag\Wigwag.exe" (
  echo Build the program first: run build-windows.cmd.
  pause
  exit /b 1
)
echo Running the self test. It takes a minute or two. You should hear three pilots.
set ASDEX_SELFTEST=1
set ASDEX_SELFTEST_OUT=%~dp0selftest
"%~dp0Wigwag\Wigwag.exe"
echo The report and a picture of the window are in the selftest folder here.
pause

@echo off
title Remove the phone remote without internet
cd /d "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0remote-setup.ps1" remove
if errorlevel 1 echo NOT FINISHED. Open this file again and choose Yes when Windows asks.
echo.
echo The phone remote still works by internet.
echo.
pause

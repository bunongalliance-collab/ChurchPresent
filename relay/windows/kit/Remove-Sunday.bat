@echo off
title Remove the Sunday agent
cd /d "%~dp0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0sunday-setup.ps1" remove
if errorlevel 1 echo NOT FINISHED. Open this file again and choose Yes when Windows asks.
echo.
echo Also turn the switch off on the Live page: Settings, Sunday agent.
echo.
pause

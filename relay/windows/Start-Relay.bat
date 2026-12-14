@echo off
REM Double-click this file to set up and start the ChurchPresent live relay on Windows.
REM Keep this window open during the service.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-windows.ps1"
pause

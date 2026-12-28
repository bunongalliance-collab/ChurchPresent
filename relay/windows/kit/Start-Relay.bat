@echo off
title ChurchLive Relay
cd /d "%~dp0"
REM Opened from inside the zip, or files removed: say so in plain words instead of failing below
if not exist "%~dp0node.exe" goto missing
if not exist "%~dp0ffmpeg.exe" goto missing
if not exist "%~dp0ffmpeg-post.exe" goto missing
if not exist "%~dp0relay\server.mjs" goto missing
if not exist "%~dp0relay\.env" goto missing
"%~dp0node.exe" --version >nul 2>nul
if errorlevel 1 goto blocked
echo Starting the ChurchLive relay...
REM Stop an old relay that is still holding the port
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -Command "Get-NetTCPConnection -LocalPort 8787 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
set "FFMPEG_PATH=%~dp0ffmpeg.exe"
set "POST_FFMPEG_PATH=%~dp0ffmpeg-post.exe"
set "RELAY_CONFIG=%APPDATA%\ChurchLive\stream-config.json"
cd /d "%~dp0relay"
echo Keep this window open during the service.
"%~dp0node.exe" --env-file=.env server.mjs
echo.
echo The relay has stopped. Double-click Start-Relay.bat to start it again.
echo If it stops every time, take a photo of this window and send it for help.
goto end

:missing
echo.
echo THE HELPER CANNOT START: some of its files are not here.
echo.
echo This happens when Start-Relay.bat is opened from inside the zip file.
echo.
echo   1. Close this window.
echo   2. Right-click ChurchLive-Windows-Setup.zip and choose Extract All.
echo   3. Open the new ChurchLive folder and double-click Start-Relay.bat there.
echo.
echo Already extracted? Then antivirus may have removed a file. Extract the zip again.
goto end

:blocked
echo.
echo THE HELPER CANNOT START: Windows did not let node.exe run.
echo.
echo It needs 64-bit Windows 10 or newer. If you have that, antivirus may be
echo blocking node.exe in this folder: allow it, then try again.

:end
echo.
pause

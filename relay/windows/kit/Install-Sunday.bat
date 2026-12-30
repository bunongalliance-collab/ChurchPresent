@echo off
title Sunday agent setup
cd /d "%~dp0"
if not exist "%~dp0sunday-setup.ps1" goto missing
if not exist "%~dp0Start-Relay.bat" goto missing
echo This lets the church computer get itself ready for the service:
echo.
echo   1. The helper starts when you sign in to Windows.
echo   2. Chrome may open the church app's windows, place them on the projector
echo      and fill it, without a click. This is for the church app only.
echo.
echo Windows will ask for administrator permission for step 2.
echo Remove-Sunday.bat undoes both.
echo.
pause
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0sunday-setup.ps1" install
if errorlevel 1 goto failed
echo.
echo Done. Close Chrome and open it again. Then, on the Live page:
echo Settings, Sunday agent, turn on "Get this computer ready by itself".
goto end

:missing
echo Some files are not here. Right-click the zip, choose Extract All, and
echo open this file from the new ChurchLive folder.
goto end

:failed
echo.
echo NOT FINISHED. If you chose No when Windows asked, open this file again.
echo The app still works, but the projector needs one click to fill.

:end
echo.
pause

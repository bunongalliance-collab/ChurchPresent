@echo off
title Phone remote without internet
cd /d "%~dp0"
if not exist "%~dp0remote-setup.ps1" goto missing
if not exist "%~dp0Start-Relay.bat" goto missing
if not exist "%~dp0node.exe" goto missing
echo This lets phones and other computers on the church's Wi-Fi control the
echo slides, with no internet:
echo.
echo   1. Windows lets devices on the same network reach the helper's remote
echo      page (port 8788). Nothing else on this computer is opened.
echo   2. Chrome may connect the church app to the helper. This is for the
echo      church app only.
echo   3. The helper starts when you sign in to Windows.
echo.
echo Windows will ask for administrator permission for steps 1 and 2.
echo Remove-Remote.bat undoes them.
echo.
pause
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0remote-setup.ps1" install
if errorlevel 1 goto failed
echo.
echo Done. Now:
echo   1. If the helper's window is not open, double-click Start-Relay.bat.
echo   2. Close Chrome and open it again.
echo   3. Open the slides, then in the Presenter view press Phone remote.
goto end

:missing
echo Some files are not here. Right-click the zip, choose Extract All, and
echo open this file from the new ChurchLive folder.
goto end

:failed
echo.
echo NOT FINISHED. If you chose No when Windows asked, open this file again.
echo The phone remote still works by internet.

:end
echo.
pause

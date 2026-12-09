@echo off
rem LearnLoop - stop starting LearnLoop at login. Double-click this file.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0learnloop-brain\install-autostart.ps1" -Uninstall
pause

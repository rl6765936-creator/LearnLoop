@echo off
rem LearnLoop - one-time setup: start at every login + Desktop icon. Double-click this file.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0learnloop-brain\install-autostart.ps1"
pause

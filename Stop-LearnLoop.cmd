@echo off
rem LearnLoop - stop the brain and the Collector running in the background.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0learnloop-brain\stop-learnloop.ps1"
pause

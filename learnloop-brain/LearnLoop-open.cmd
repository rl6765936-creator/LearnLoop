@echo off
rem LearnLoop - Desktop icon: checks the brain, starts it (and the Collector) if needed, opens the site.
rem If PowerShell cannot run on this computer, falls back to the normal start (LearnLoop.cmd).
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0background-start.ps1" -Open
if errorlevel 1 call "%~dp0LearnLoop.cmd"

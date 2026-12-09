@echo off
rem LearnLoop - started at Windows login (Startup folder). Starts the brain and the Collector
rem in the background. Works wherever the LearnLoop folder is: %~dp0 = the folder of this file.
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0background-start.ps1"

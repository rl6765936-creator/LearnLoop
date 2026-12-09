@echo off
chcp 65001 >nul
rem LearnLoop - one click (desktop shortcut, 27.11): starts the brain and the Collector if they are
rem not running yet, each in its own window, then opens LearnLoop in the browser.
cd /d "%~dp0"
curl.exe -s -o nul --max-time 2 http://127.0.0.1:8765/api/system
if %errorlevel%==0 goto open
start "LearnLoop - brain" "%~dp01-start-brain.cmd"
echo Starting LearnLoop...
for /l %%i in (1,1,60) do (
  timeout /t 2 /nobreak >nul
  curl.exe -s -o nul --max-time 2 http://127.0.0.1:8765/api/system && goto collector
)
echo The brain did not answer yet - look at the "LearnLoop - brain" window.
pause
exit /b 1
:collector
start "LearnLoop - Collector" "%~dp02-start-collector.cmd"
:open
start "" http://127.0.0.1:8765

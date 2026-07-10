@echo off
cd /d %~dp0

rem ---- server (minimized window) ----
start "SPANDITUR SERVER" /min cmd /c "node server.js"
timeout /t 1 /nobreak >nul

rem ---- browser with background-throttling disabled ----
rem these flags keep rendering alive when the window is occluded / unfocused
set FLAGS=--disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required

set BROWSER="%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist %BROWSER% set BROWSER="%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist %BROWSER% set BROWSER="%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist %BROWSER% set BROWSER="%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if exist %BROWSER% (
  start "" %BROWSER% %FLAGS% http://localhost:8420
) else (
  start "" http://localhost:8420
)

@echo off
rem ---------------------------------------------------------------------------
rem  Moonlight Web Bridge - start
rem
rem  Everything it needs is next to this file: node.exe, ffmpeg.exe, bridge\ and
rem  web\. FFMPEG_PATH wins over the bundled npm build inside the bridge, which
rem  is what makes NVENC work on a current NVIDIA driver.
rem ---------------------------------------------------------------------------
title Moonlight Web Bridge
setlocal

cd /d "%~dp0"

if not exist "%~dp0node.exe" (
  echo.
  echo   node.exe is missing next to this file.
  echo   Reinstall Moonlight Web Bridge, or start it from the repository with "npm start".
  echo.
  pause
  exit /b 1
)

if not exist "%~dp0bridge\bin\moonlight-web.js" (
  echo.
  echo   bridge\bin\moonlight-web.js is missing next to this file.
  echo   Reinstall Moonlight Web Bridge.
  echo.
  pause
  exit /b 1
)

set "FFMPEG_PATH=%~dp0ffmpeg.exe"

"%~dp0node.exe" "%~dp0bridge\bin\moonlight-web.js" %*

rem Keep the window up when the bridge stops or fails, so the last lines stay
rem readable instead of the console vanishing.
echo.
pause

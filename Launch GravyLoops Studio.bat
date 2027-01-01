@echo off
title GravyLoops Studio
cd /d "%~dp0"

echo ==========================================
echo   Starting GravyLoops Studio...
echo ==========================================
echo.
echo   Editor URL:  http://localhost:4321
echo   MCP HTTP:    http://localhost:4321/mcp
echo.
echo   Keep this window open while using GravyLoops Studio.
echo.

:: Build dist if missing
if not exist "dist\index.html" (
  echo Building GravyLoops Studio UI...
  call npm.cmd run build
)

:: Open browser after 2 seconds in background
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:4321"

:: Run GravyLoops Studio server (serves UI + Live Sync + MCP + SoundFonts on port 4321)
node .\node_modules\tsx\dist\cli.mjs src\server\index.ts
pause

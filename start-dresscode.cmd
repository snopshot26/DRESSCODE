@echo off
setlocal
cd /d "%~dp0"
set "DRESSCODE_HOST=127.0.0.1"
if not defined PORT set "PORT=4173"
if exist "runtime\node.exe" (
  echo Open http://localhost:%PORT%/ for passkeys. Press Ctrl+C to stop.
  echo Existing 127.0.0.1 users should keep that address for their local wardrobe.
  "runtime\node.exe" --env-file-if-exists=.env runtime/start.mjs
  if errorlevel 1 pause
  exit /b
)
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 24 with npm, or use the Windows portable package.
  pause
  exit /b 1
)
if not exist node_modules\.bin\tsx.cmd call npm.cmd ci --include=dev --no-fund --no-audit
if errorlevel 1 exit /b 1
call npm.cmd run build
if errorlevel 1 exit /b 1
call npm.cmd run start

@echo off
setlocal EnableExtensions EnableDelayedExpansion
cd /d "%~dp0"
title BusPop Level Data Studio

echo ============================================================
echo   BusPop Level Data Studio - Launcher
echo ============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    if exist "%ProgramFiles%\nodejs\node.exe" (
        set "PATH=%ProgramFiles%\nodejs;!PATH!"
    )
)

where node >nul 2>&1
if errorlevel 1 (
    echo [INFO] Node.js was not found on this machine.
    where winget >nul 2>&1
    if not errorlevel 1 (
        echo [INFO] Installing Node.js LTS via winget...
        winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
        if exist "%ProgramFiles%\nodejs\node.exe" (
            set "PATH=%ProgramFiles%\nodejs;!PATH!"
        )
    )
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Could not automatically install Node.js.
    start "" "https://nodejs.org/"
    pause
    exit /b 1
)

for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo [OK] Node.js detected: %NODE_VER%

if not exist "node_modules\.bin\vite.cmd" (
    echo.
    echo [INFO] Installing dependencies ^(first run^)...
    call npm.cmd install
    if errorlevel 1 (
        echo [ERROR] npm install failed. Check your network connection and try again.
        pause
        exit /b 1
    )
)

echo.
echo [INFO] Starting BusPop Level Data Studio...
echo        Keep this window open while using the tool. Press Ctrl+C to stop.
echo.
call npm.cmd run dev -- --open

if errorlevel 1 (
    echo.
    echo [ERROR] Dev server exited with an error.
    pause
)
endlocal

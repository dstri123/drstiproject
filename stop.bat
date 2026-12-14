@echo off
title Dstri - Stop
cd /d "%~dp0"

echo Stopping the app...
docker compose down
if errorlevel 1 (
    echo.
    echo [ERROR] Could not stop the app. Is Docker Desktop running?
    pause
    exit /b 1
)
echo.
echo App stopped. Your data is kept - double-click start.bat to run it again.
timeout /t 5 >nul

@echo off
title Dstri - Start
cd /d "%~dp0"

echo ============================================
echo   Dstri - starting the app with Docker
echo ============================================
echo.

REM ---- 1. Make sure Docker is running (start Docker Desktop if needed) ----
docker info >nul 2>&1
if not errorlevel 1 goto docker_ready

echo Docker is not running. Starting Docker Desktop...
if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
    start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
) else if exist "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe" (
    start "" "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
) else (
    echo.
    echo [ERROR] Docker Desktop is not installed.
    echo Install it from https://www.docker.com/products/docker-desktop/ and run this again.
    pause
    exit /b 1
)

set /a tries=0
:wait_docker
set /a tries+=1
if %tries% gtr 60 (
    echo.
    echo [ERROR] Docker did not start within 3 minutes. Open Docker Desktop, wait for
    echo "Engine running", then double-click start.bat again.
    pause
    exit /b 1
)
timeout /t 3 /nobreak >nul
docker info >nul 2>&1
if errorlevel 1 goto wait_docker

:docker_ready
echo Docker is running.
echo.

REM ---- 2. Build (only what changed) and start the containers ----
echo Starting the app... (the first time takes 10-20 minutes)
docker compose up -d --build
if errorlevel 1 (
    echo.
    echo [ERROR] Could not start the app. See the messages above.
    pause
    exit /b 1
)

REM ---- 3. Wait until the backend and frontend answer ----
echo.
echo Waiting for the app to be ready...
set /a tries=0
:wait_app
set /a tries+=1
if %tries% gtr 60 (
    echo.
    echo [WARNING] The app is taking long to start. Opening the browser anyway.
    echo If the page does not load, check the logs:  docker compose logs backend
    goto open_browser
)
timeout /t 2 /nobreak >nul
curl.exe -s -f -o nul http://localhost:8000/api/v1/check-admin/ || goto wait_app
curl.exe -s -f -o nul http://localhost:3000/ || goto wait_app

:open_browser
echo.
echo App is running:  http://localhost:3000
start "" http://localhost:3000
echo.
echo You can close this window. The app keeps running until you run stop.bat.
timeout /t 10 >nul

@echo off
setlocal
cd /d "%~dp0"
docker info >nul 2>&1
if errorlevel 1 (
    echo Start Docker Desktop and wait for it to be ready.
    pause
    exit /b 1
)
pushd backend
docker compose up -d --build --wait
if errorlevel 1 (
    popd
    echo Backend failed. Check whether port 8020 is already in use.
    pause
    exit /b 1
)
popd
pushd frontend
if not exist node_modules\.bin\vite.cmd (
    call npm ci
    if errorlevel 1 (
        popd
        echo Could not install frontend dependencies.
        pause
        exit /b 1
    )
)
call npm run dev
set "RESULT=%ERRORLEVEL%"
popd
exit /b %RESULT%

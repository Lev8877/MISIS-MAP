@echo off
setlocal
pushd "%~dp0"
if not exist "compose.yaml" goto missing
docker info >nul 2>&1
if errorlevel 1 goto docker_error
docker compose up --build -d --wait
if errorlevel 1 goto failed
for /f "delims=" %%A in ('docker compose port app 8001') do set "SITE_URL=http://%%A/"
echo %SITE_URL%
start "" "%SITE_URL%"
popd
pause
exit /b 0
:missing
echo Extract the complete ZIP before starting.
goto failed
:docker_error
echo Install Docker Desktop, start it and wait until Docker is ready.
goto failed
:failed
echo Could not start. See README.md and run: docker compose logs
popd
pause
exit /b 1

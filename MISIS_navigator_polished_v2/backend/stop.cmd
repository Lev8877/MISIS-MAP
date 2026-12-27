@echo off
pushd "%~dp0"
docker compose stop
popd
pause

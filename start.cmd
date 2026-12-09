@echo off
setlocal
cd /d "%~dp0"
if not defined IKUN_PORT set "IKUN_PORT=5178"
if not defined IKUN_HOME set "IKUN_HOME=%~dp0dist"
if not defined IKUN_NODE_EXE if exist "%~dp0dist\ikun-node-path.txt" set /p IKUN_NODE_EXE=<"%~dp0dist\ikun-node-path.txt"
if not defined IKUN_NODE_EXE set "IKUN_NODE_EXE=node.exe"
if "%IKUN_NO_OPEN%"=="1" goto serve
powershell.exe -NoProfile -Command "try { $url = 'http://127.0.0.1:' + $env:IKUN_PORT; if ((Invoke-RestMethod -Uri ($url + '/api/health') -TimeoutSec 1).app -eq 'ikun-studio') { Start-Process $url; exit 0 } } catch {}; exit 1"
if not errorlevel 1 exit /b 0
start "ikun - browser" /min powershell.exe -NoProfile -Command "$url = 'http://127.0.0.1:' + $env:IKUN_PORT; for ($i = 0; $i -lt 20; $i++) { try { if ((Invoke-RestMethod -Uri ($url + '/api/health') -TimeoutSec 1).app -eq 'ikun-studio') { Start-Process $url; exit 0 } } catch {}; Start-Sleep -Milliseconds 250 }"
:serve
"%IKUN_NODE_EXE%" "%~dp0server.mjs"
if errorlevel 1 if not "%IKUN_NO_OPEN%"=="1" pause

@echo off
rem IKUN Studio: close old background processes, delete old backups, open the new version.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build\cleanup.ps1"
if errorlevel 1 pause

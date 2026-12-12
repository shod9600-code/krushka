@echo off
chcp 65001 > nul
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 1 /nobreak > nul & start http://localhost:8080/"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
pause

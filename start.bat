@echo off
chcp 65001 > nul
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 1 /nobreak > nul & start http://localhost:8080/"
where node > nul 2>&1
if %errorlevel%==0 (
  rem Node.js bor: arizalar SQLite bazasiga (arizalar.db) yoziladi
  node local-server.js
) else (
  echo Node.js topilmadi - eski PowerShell server ishga tushadi, arizalar leads.csv ga yoziladi.
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1"
)
pause

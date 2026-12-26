@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Install Node.js LTS from nodejs.org first. & pause & exit /b)
start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:4300"
node --disable-warning=ExperimentalWarning backend\server.js
pause

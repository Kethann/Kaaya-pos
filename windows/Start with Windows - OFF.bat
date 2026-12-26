@echo off
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v CafePOS /f >nul 2>nul
echo.
echo   Done. The POS no longer starts by itself. Start it with CafePOS.exe.
echo.
pause

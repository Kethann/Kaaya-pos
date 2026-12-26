@echo off
cd /d "%~dp0.."
if not exist "CafePOS.exe" (echo CafePOS.exe is not in the cafe-pos folder. Build it first: see docs\EXE.md & pause & exit /b 1)
reg add "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v CafePOS /t REG_SZ /d "\"%CD%\CafePOS.exe\"" /f >nul || (echo Could not switch it on. & pause & exit /b 1)
echo.
echo   Done. The POS starts by itself when this computer is switched on and Windows signs in.
echo   To stop that, double-click "Start with Windows - OFF.bat" in the windows folder.
echo.
pause

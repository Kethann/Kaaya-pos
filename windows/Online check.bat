@echo off
cd /d "%~dp0.."
if exist "CafePOS.exe" (CafePOS.exe --cloud-check) else (node backend\cloud.js --check & pause)

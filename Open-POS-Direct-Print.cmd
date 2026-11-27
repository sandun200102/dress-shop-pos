@echo off
cd /d "%~dp0"
node --env-file-if-exists=.env print-kiosk.cjs
if errorlevel 1 pause

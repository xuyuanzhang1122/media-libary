@echo off
cd /d "%~dp0"

if exist "%~dp0start.ps1" (
  powershell -ExecutionPolicy Bypass -File "%~dp0start.ps1"
  exit /b %ERRORLEVEL%
)

echo Starting application...
where npm >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo npm not found. Please run install.bat first.
	exit /b 1
)

call npm start

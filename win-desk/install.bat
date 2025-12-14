@echo off
cd /d "%~dp0"

if exist "%~dp0install.ps1" (
  powershell -ExecutionPolicy Bypass -File "%~dp0install.ps1"
  exit /b %ERRORLEVEL%
)

echo Installing dependencies...
powershell -ExecutionPolicy Bypass -File "%~dp0win-install-deps.ps1"
if %ERRORLEVEL% NEQ 0 (
  echo Failed to install Node.js/FFmpeg. Try running as Administrator.
  pause
  exit /b 1
)

where npm >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo npm not found. Please restart terminal or install Node.js manually.
  pause
  exit /b 1
)

echo Installing npm packages...
call npm install
if %ERRORLEVEL% NEQ 0 (
  echo npm install failed.
  pause
  exit /b 1
)

pushd backend
call npm install
if %ERRORLEVEL% NEQ 0 (
  echo Backend npm install failed.
  popd
  pause
  exit /b 1
)
popd

echo Installation complete.

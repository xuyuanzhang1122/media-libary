@echo off
cd /d "%~dp0"

if exist "%~dp0build.ps1" (
  powershell -ExecutionPolicy Bypass -File "%~dp0build.ps1"
  exit /b %ERRORLEVEL%
)

echo Building application...
where npm >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo npm not found. Please run install.bat first.
  pause
  exit /b 1
)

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

call npm run build
if %ERRORLEVEL% NEQ 0 (
  echo Build failed.
  pause
  exit /b 1
)

echo Build complete. Check dist folder.

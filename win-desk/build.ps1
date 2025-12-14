# build.ps1 - Windows Build Script
# Run: powershell -ExecutionPolicy Bypass -File build.ps1

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Media Library - Windows Builder" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Refresh PATH
$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
$env:Path += ";C:\Program Files\nodejs;C:\ffmpeg\bin"

# Check npm
Write-Host "[1/4] Checking npm..." -ForegroundColor Yellow
try {
    $npmPath = Get-Command npm -ErrorAction Stop
    Write-Host "npm found: $($npmPath.Source)" -ForegroundColor Green
} catch {
    Write-Host "npm not found. Run install.ps1 first." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

# Install dependencies
Write-Host ""
Write-Host "[2/4] Installing dependencies..." -ForegroundColor Yellow
& npm install
if ($LASTEXITCODE -ne 0) {
    Write-Host "npm install failed." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Host "Installing backend dependencies..."
Push-Location backend
& npm install
if ($LASTEXITCODE -ne 0) {
    Write-Host "Backend npm install failed." -ForegroundColor Red
    Pop-Location
    Read-Host "Press Enter to exit"
    exit 1
}
Pop-Location

# Build
Write-Host ""
Write-Host "[3/4] Building Windows application..." -ForegroundColor Yellow
Write-Host "This may take several minutes..." -ForegroundColor Yellow
& npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "Build failed. Common causes:" -ForegroundColor Red
    Write-Host "  - Network issues downloading electron" -ForegroundColor Red
    Write-Host "  - Antivirus blocking files" -ForegroundColor Red
    Write-Host "  - Insufficient disk space" -ForegroundColor Red
    Write-Host ""
    Read-Host "Press Enter to exit"
    exit 1
}

# Done
Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host " Build Successful!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Installer location: dist\" -ForegroundColor Cyan
Write-Host ""

# Open dist folder
if (Test-Path "dist") {
    explorer.exe dist
}

Read-Host "Press Enter to exit"

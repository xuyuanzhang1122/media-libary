# install.ps1 - Windows One-Click Install Script
# Run: powershell -ExecutionPolicy Bypass -File install.ps1

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "========================================" -ForegroundColor Cyan
Write-Host " Media Library - Windows Installer" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Step 1: Install Node.js and FFmpeg
Write-Host "[1/3] Installing Node.js and FFmpeg..." -ForegroundColor Yellow
& powershell -ExecutionPolicy Bypass -File "$PSScriptRoot\win-install-deps.ps1"
if ($LASTEXITCODE -ne 0) {
    Write-Host "Dependency installation failed." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

# Refresh PATH
$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
$env:Path += ";C:\Program Files\nodejs;C:\ffmpeg\bin"

# Step 2: Check npm
Write-Host ""
Write-Host "[2/3] Checking npm..." -ForegroundColor Yellow
try {
    $npmPath = Get-Command npm -ErrorAction Stop
    Write-Host "npm found: $($npmPath.Source)" -ForegroundColor Green
} catch {
    Write-Host "npm not found. Please install Node.js manually: https://nodejs.org/" -ForegroundColor Red
    Write-Host "After installation, restart this script." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

# Step 3: Install project dependencies
Write-Host ""
Write-Host "[3/3] Installing project dependencies..." -ForegroundColor Yellow

Write-Host "Installing root dependencies..."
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

Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host " Installation Complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:"
Write-Host "  - Run app:    .\start.ps1"
Write-Host "  - Build exe:  .\build.ps1"
Write-Host ""
Read-Host "Press Enter to exit"

# start.ps1 - Run the app in dev mode
# Run: powershell -ExecutionPolicy Bypass -File start.ps1

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "Starting Media Library..." -ForegroundColor Cyan

# Refresh PATH
$env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
$env:Path += ";C:\Program Files\nodejs;C:\ffmpeg\bin"

& npm start

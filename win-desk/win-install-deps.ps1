#requires -version 5.1
Param(
    [string]$NodeVersion = "22.11.0",
    [string]$FfmpegUrl = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-git-essentials.zip"
)

$ErrorActionPreference = "Stop"

function Write-Info($msg) { Write-Host "[INFO] $msg" -ForegroundColor Cyan }
function Write-Warn($msg) { Write-Host "[WARN] $msg" -ForegroundColor Yellow }
function Write-Err($msg)  { Write-Host "[ERROR] $msg" -ForegroundColor Red }

# Elevation check
if (-not ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole] "Administrator")) {
    Write-Warn "Recommend running as Administrator to avoid permission issues."
}

# Ensure TLS12
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# Check npm/node
function Ensure-Node {
    try {
        $npm = Get-Command npm -ErrorAction Stop
        Write-Info "npm detected: $($npm.Source)"
        return
    } catch {
        Write-Warn "npm not found. Installing Node.js..."
    }

    $arch = (Get-CimInstance Win32_OperatingSystem).OSArchitecture
    $nodeMsi = if ($arch -like "*64*") { "node-v$NodeVersion-x64.msi" } else { "node-v$NodeVersion-x86.msi" }
    $nodeUrl = "https://nodejs.org/dist/v$NodeVersion/$nodeMsi"
    $tmp = Join-Path $env:TEMP $nodeMsi
    Write-Info "Downloading Node.js: $nodeUrl"
    Invoke-WebRequest -Uri $nodeUrl -OutFile $tmp
    Write-Info "Installing Node.js..."
    Start-Process msiexec.exe -Wait -ArgumentList "/i `"$tmp`" /qn /norestart"
    Remove-Item $tmp -Force

    try {
        $npm = Get-Command npm -ErrorAction Stop
        Write-Info "Node.js/npm installed: $($npm.Source)"
    } catch {
        Write-Err "npm not found in PATH. Restart terminal or check environment variables."
        throw
    }
}

# Check ffmpeg
function Ensure-Ffmpeg {
    $targets = @(
        "C:\\ffmpeg\\bin\\ffmpeg.exe",
        "C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe"
    )
    foreach ($t in $targets) {
        if (Test-Path $t) { Write-Info "ffmpeg detected: $t"; return }
    }
    try {
        $ff = Get-Command ffmpeg -ErrorAction Stop
        Write-Info "ffmpeg detected in PATH: $($ff.Source)"
        return
    } catch {}

    Write-Warn "ffmpeg not found. Downloading..."
    $sevenZip = Get-Command 7z -ErrorAction SilentlyContinue
    $useExpand = $false
    if (-not $sevenZip) {
        Write-Warn "7z not found. Using built-in Expand-Archive (requires .zip)"
        $useExpand = $true
        $FfmpegUrl = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-git-essentials.zip"
    }

    $fileName = Split-Path $FfmpegUrl -Leaf
    $tmpFile = Join-Path $env:TEMP $fileName
    Write-Info "Downloading FFmpeg: $FfmpegUrl"
    Invoke-WebRequest -Uri $FfmpegUrl -OutFile $tmpFile

    $installDir = "C:\\ffmpeg"
    New-Item -ItemType Directory -Force -Path $installDir | Out-Null

    if ($useExpand) {
        Write-Info "Extracting (Expand-Archive)..."
        Expand-Archive -LiteralPath $tmpFile -DestinationPath $installDir -Force
        $sub = Get-ChildItem $installDir | Where-Object { $_.PSIsContainer } | Select-Object -First 1
        if ($sub) {
            $binSrc = Join-Path $sub.FullName "bin"
            $binDest = Join-Path $installDir "bin"
            New-Item -ItemType Directory -Force -Path $binDest | Out-Null
            Copy-Item -Recurse -Force "$binSrc\*" $binDest
        }
    } else {
        Write-Info "Extracting (7z)..."
        & 7z x "$tmpFile" -o"$installDir" -y | Out-Null
        $sub = Get-ChildItem $installDir | Where-Object { $_.PSIsContainer } | Select-Object -First 1
        if ($sub) {
            $binSrc = Join-Path $sub.FullName "bin"
            $binDest = Join-Path $installDir "bin"
            New-Item -ItemType Directory -Force -Path $binDest | Out-Null
            Copy-Item -Recurse -Force "$binSrc\*" $binDest
        }
    }

    Remove-Item $tmpFile -Force
    $ffPath = "C:\\ffmpeg\\bin"
    Write-Info "FFmpeg installed: $ffPath"

    $currentPath = [Environment]::GetEnvironmentVariable("Path", "User")
    if ($currentPath -notlike "*C:\\ffmpeg\\bin*") {
        [Environment]::SetEnvironmentVariable("Path", ($currentPath + ";$ffPath"), "User")
        Write-Info "Added FFmpeg to user PATH (restart terminal to take effect)"
    }
}

# NVIDIA check (optional)
function Check-Nvidia {
    try {
        $out = & nvidia-smi -L 2>$null
        if ($LASTEXITCODE -eq 0 -and $out) {
            Write-Info "NVIDIA GPU detected: $out"
        } else {
            Write-Warn "NVIDIA GPU not detected or nvidia-smi unavailable."
        }
    } catch {
        Write-Warn "nvidia-smi unavailable. Install NVIDIA drivers for hardware acceleration."
    }
}

Write-Info "Checking and installing dependencies..."
Ensure-Node
Ensure-Ffmpeg
Check-Nvidia
Write-Info "Dependency check/install complete."

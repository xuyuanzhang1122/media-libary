#!/bin/bash
set -e

# Build Go backend for multiple targets
# Usage: ./build.sh [linux-amd64 | linux-arm64 | local]

TARGET=${1:-linux-amd64}
BINARY=media-server

case $TARGET in
  linux-amd64)
    echo "Building for Linux x86_64 (most NAS / VPS)..."
    GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o "dist/${BINARY}-linux-amd64" .
    ;;
  linux-arm64)
    echo "Building for Linux ARM64..."
    GOOS=linux GOARCH=arm64 go build -ldflags="-s -w" -o "dist/${BINARY}-linux-arm64" .
    ;;
  linux-arm)
    echo "Building for Linux ARMv7..."
    GOOS=linux GOARCH=arm GOARM=7 go build -ldflags="-s -w" -o "dist/${BINARY}-linux-arm" .
    ;;
  migrate-linux-amd64)
    echo "Building migration tool for Linux x86_64..."
    GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o "dist/migrate-linux-amd64" ./cmd/migrate/
    ;;
  local)
    echo "Building for local machine..."
    go build -o "dist/${BINARY}" .
    ;;
  all)
    $0 linux-amd64
    $0 linux-arm64
    $0 migrate-linux-amd64
    ;;
  *)
    echo "Usage: $0 [linux-amd64|linux-arm64|linux-arm|migrate-linux-amd64|local|all]"
    exit 1
    ;;
esac

mkdir -p dist
echo "Done. Binary in dist/"
ls -lh dist/

param(
  [string]$SourceDir = (Resolve-Path (Join-Path $PSScriptRoot "..\..\..\..")).Path,
  [string]$DropboxDir = (Join-Path $env:USERPROFILE "Dropbox\資料分類\Project\音樂 - 簡易樂器練習工具")
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $SourceDir)) {
  Write-Error "Source directory not found: $SourceDir"
  exit 1
}

if (-not (Test-Path (Join-Path $SourceDir "dist"))) {
  Write-Warning "dist/ not found in $SourceDir. Run 'npm run build' first if you want runnable output included."
}

New-Item -ItemType Directory -Force -Path $DropboxDir | Out-Null

Write-Host "Syncing clean handover snapshot..."
Write-Host "  From: $SourceDir"
Write-Host "  To:   $DropboxDir"

# Mirror only core source files + runnable dist/, strictly excluding dev/VCS bloat
$robocopyArgs = @(
  $SourceDir,
  $DropboxDir,
  "/MIR",
  "/XD", "node_modules", ".git", ".vite", ".tmp",
  "/XF", "*.log", ".DS_Store", "Thumbs.db",
  "/NFL", "/NDL", "/NJH", "/NP"
)

& robocopy @robocopyArgs
$rc = $LASTEXITCODE

# Robocopy exit codes 0-7 indicate success (8+ indicates failure)
if ($rc -ge 8) {
  Write-Error "Robocopy failed with exit code $rc"
  exit $rc
}

# Safety check: ensure excluded dev directories do not linger in Dropbox
foreach ($forbidden in @("node_modules", ".git")) {
  $forbiddenPath = Join-Path $DropboxDir $forbidden
  if (Test-Path $forbiddenPath) {
    Write-Warning "Found lingering '$forbidden' inside Dropbox handover directory: $forbiddenPath"
  }
}

$fileCount = (Get-ChildItem -Path $DropboxDir -Recurse -File -Force).Count
Write-Host "Done! Dropbox handover archive now contains $fileCount clean files (no node_modules / no .git)."
exit 0

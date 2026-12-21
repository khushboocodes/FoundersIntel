param(
  [string]$BackupDir = ".\backups"
)

$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $BackupDir "foundersintel-$timestamp.sql"

docker exec foundersintel-postgres pg_dump -U foundersintel -d foundersintel --no-owner --no-privileges --clean --if-exists | Out-File -FilePath $outFile -Encoding utf8
Write-Host "Backup written to $outFile"

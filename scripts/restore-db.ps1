param(
  [Parameter(Mandatory = $true)]
  [string]$BackupFile
)

$ErrorActionPreference = "Stop"
if (-not (Test-Path $BackupFile)) {
  throw "Backup file not found: $BackupFile"
}

Get-Content $BackupFile -Raw | docker exec -i foundersintel-postgres psql -U foundersintel -d foundersintel
Write-Host "Restore completed from $BackupFile"
